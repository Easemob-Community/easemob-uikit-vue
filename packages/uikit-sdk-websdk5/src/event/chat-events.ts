import type { ChatEventHandlerMap } from 'easemob-websdk'
import {
  CONVERSATION_TYPE,
  MESSAGE_STATUS,
  MESSAGE_TYPE,
  createLogger,
  formatConversationPreview,
  isMentionAllValue,
  isStreamActive,
  toConversationRecord,
  toMessageRecord,
} from '@easemob-community/uikit-sdk-contract'
import type { ConversationTypeValue, LastMessageTextResolver, SdkPersistenceHooks, UIKitFeatures } from '@easemob-community/uikit-sdk-contract'
import { normalizeUserId, toUiMessage } from '../adapter/message-adapter'
import { toUiConversations } from '../adapter/conversation-adapter'
import { toUiContacts } from '../adapter/contact-adapter'
import { toUiGroups } from '../adapter/group-adapter'
import { markReadReceiptSent } from '../domain/message-domain'
import { formatSdkError } from '../utils/sdk-error'
import { notifyOnNewMessage } from '../notification-engine'
import { setSyncStatus } from '../use-sync-status'
import type { ManagerHost } from '../client'
import { logConversationSnapshot } from '../utils/conversation-log'
import { getEventHandlerDeps } from './deps'
import { resolveSenderDisplayName, resolveUserDisplayName } from './resolve-display-name'
import type { EventStores } from './types'
import { isConversationMuteRuleActive, syncConversationMuteStates } from './conversation-mute'
import type { ConversationMuteRule } from './conversation-mute'

const chatLog = createLogger('UIKit:ChatEvents')

/** 正在主动拉取群名称的 ID 集合，避免并发重复请求 */
const fetchingGroupNames = new Set<string>()

/** 已主动拉取过群名称的 ID 集合（本次事件注册周期内），避免 SDK 定时同步会话列表时重复请求 */
const fetchedGroupNameIds = new Set<string>()

/** 已成功查询过免打扰规则的会话 key（按事件注册周期维护，避免每次会话同步全量重查） */
const muteQueriedKeys = new Set<string>()
/** 免打扰同步进行中 / 期间又触发同步，结束后补跑一轮 */
let mutePatchRunning = false
let mutePatchQueued = false

/** 待发送已读回执的单聊消息 ID 队列（按会话分组，同一 microtask 内合并为一次请求） */
const pendingReadReceipts = new Map<string, string[]>()
let readReceiptFlushScheduled = false

/** 清空 chat-events 模块级缓存状态，登出或重新注册事件时调用 */
export function resetChatEventState() {
  fetchingGroupNames.clear()
  fetchedGroupNameIds.clear()
  muteQueriedKeys.clear()
  mutePatchRunning = false
  mutePatchQueued = false
  pendingReadReceipts.clear()
  readReceiptFlushScheduled = false
}

/**
 * 单聊/群聊消息已读回执入队：同一 microtask 内到达的多条消息合并为一次
 * sendMessageReadReceipts 请求（SDK 限制单次最多 50 条，超出自动分批），
 * 避免逐条消息各发一次回执请求。
 */
function queueMessageReadReceipt(
  client: ManagerHost,
  conversationType: ConversationTypeValue,
  conversationId: string,
  messageId: string,
) {
  if (!messageId)
    return
  const queueKey = `${conversationType}:${conversationId}`
  const list = pendingReadReceipts.get(queueKey) || []
  list.push(messageId)
  pendingReadReceipts.set(queueKey, list)
  if (readReceiptFlushScheduled)
    return
  readReceiptFlushScheduled = true
  void Promise.resolve().then(async () => {
    readReceiptFlushScheduled = false
    // flush 期间可能又有新消息入队，逐轮清空直至队列耗尽
    while (pendingReadReceipts.size > 0) {
      const entries = Array.from(pendingReadReceipts.entries())
      pendingReadReceipts.clear()
      for (const [queueKey, messageIds] of entries) {
        const [conversationType, conversationId] = queueKey.split(':') as [ConversationTypeValue, string]
        for (let i = 0; i < messageIds.length; i += 50) {
          const batch = messageIds.slice(i, i + 50)
          chatLog.info('[queueMessageReadReceipt] 批量发送已读回执', { conversationType, conversationId, batchSize: batch.length, messageIds: batch })
          try {
            await client.chatManager.sendMessageReadReceipts({
              conversationId,
              conversationType,
              messageIds: batch,
            })
            // 发送成功记录去重，进入会话时不再重复补发该批消息
            markReadReceiptSent(batch)
            chatLog.info('[queueMessageReadReceipt] 已读回执发送成功', { conversationType, conversationId, messageIds: batch })
          }
          catch (err) {
            chatLog.warn('[queueMessageReadReceipt] sendMessageReadReceipts failed:', { conversationType, conversationId, messageIds: batch, err })
          }
        }
      }
    }
  })
}

/**
 * 将免打扰规则应用到会话 store（全量回显 patch 与多端同步事件共用同一判定口径）。
 * 仅在免打扰状态变化时写入，避免会话列表无效重渲染。
 */
function applyConversationMuteRule(stores: EventStores, conversationId: string, rule: ConversationMuteRule) {
  const muted = isConversationMuteRuleActive(rule)
  const existing = stores.conversation.conversationList.find(c => c.id === conversationId)
  if (existing && existing.isMuted !== muted) {
    stores.conversation.updateConversation(conversationId, {
      isMuted: muted,
      remindType: rule.remindType ?? (muted ? 'NONE' : 'DEFAULT'),
    })
  }
}

/**
 * 批量回显会话免打扰状态。
 * 会话列表同步协议不携带免打扰字段（SDK 侧恒为 DEFAULT，
 * 群会话仅有 joined-group 同步可能带入），必须走 PushManager
 * getConversationSilentModes 批量查询（单次最多 20 条，自动分批）。
 * DURATION/INTERVAL 规则无 remindType，用 expireTimestamp 未过期判定免打扰中。
 */
async function patchConversationMuteStates(stores: EventStores, client: ManagerHost) {
  // 同步事件可能连续触发（重登 / 刷新 / 定时同步）：运行中只记一次待跑，避免并发全量查询
  if (mutePatchRunning) {
    mutePatchQueued = true
    return
  }
  mutePatchRunning = true
  try {
    do {
      mutePatchQueued = false
      const startedAt = Date.now()
      // PushManager 只接受单聊/群聊；IM 会话列表已过滤 chatRoom，这里再显式收敛类型
      const targets: Array<{
        conversationId: string
        conversationType: typeof CONVERSATION_TYPE.SINGLECHAT | typeof CONVERSATION_TYPE.GROUPCHAT
      }> = []
      for (const conversation of stores.conversation.conversationList) {
        if (conversation.type === CONVERSATION_TYPE.SINGLECHAT)
          targets.push({ conversationId: conversation.id, conversationType: CONVERSATION_TYPE.SINGLECHAT })
        else if (conversation.type === CONVERSATION_TYPE.GROUPCHAT)
          targets.push({ conversationId: conversation.id, conversationType: CONVERSATION_TYPE.GROUPCHAT })
      }
      const { queriedCount, batchCount, failedBatchCount } = await syncConversationMuteStates({
        targets,
        queried: muteQueriedKeys,
        query: async batch => (await client.pushManager.getConversationSilentModes({ conversationList: batch })).conversations,
        apply: item => applyConversationMuteRule(stores, item.conversationId, item.rule),
        onError: err => chatLog.warn('patch conversation mute states failed:', err),
      })
      if (batchCount > 0) {
        chatLog.info('patch conversation mute states', {
          conversations: targets.length,
          queried: queriedCount,
          batches: batchCount,
          failedBatches: failedBatchCount,
          durationMs: Date.now() - startedAt,
        })
      }
    } while (mutePatchQueued)
  }
  finally {
    mutePatchRunning = false
  }
}

/**
 * 用联系人 / 用户资料 / 群组信息补全会话名称。
 * websdk2 本地会话缓存中的 conversationName 在部分场景（如群聊）可能为空，
 * 导致会话列表只显示 ID，因此需要二次补全。
 * 若本地群组列表没有对应群，还会通过 getGroupInfoList 主动拉取一次群详情。
 */
async function patchConversationNames(stores: EventStores, client: ManagerHost) {
  const groupMap = new Map(stores.group.groupList.map(g => [g.groupId, g.groupName]))
  const missingGroupIds: string[] = []
  for (const cvs of stores.conversation.conversationList) {
    // 已经主动拉取过群名称的会话不再重复请求（无论之前成功或失败），
    // 避免 SDK 定时同步会话列表时批量触发 getGroupInfoList。
    const needsPatch = (!cvs.name || cvs.name === cvs.id) && !fetchedGroupNameIds.has(cvs.id)
    if (!needsPatch)
      continue
    if (cvs.type === CONVERSATION_TYPE.GROUPCHAT) {
      const groupName = groupMap.get(cvs.id)
      // 本地群组列表中已有有效名称时直接补全，不再走网络请求。
      if (groupName && groupName !== cvs.id) {
        stores.conversation.updateConversation(cvs.id, { name: groupName })
      }
      else if (!fetchingGroupNames.has(cvs.id)) {
        missingGroupIds.push(cvs.id)
      }
    }
    else if (cvs.type === CONVERSATION_TYPE.SINGLECHAT) {
      const contact = stores.contact.getContact(cvs.id)
      const userInfo = stores.userInfo.getUserInfo(cvs.id)
      const name = contact?.remark || contact?.name || userInfo?.nickname
      if (name) {
        stores.conversation.updateConversation(cvs.id, { name })
      }
    }
  }

  if (missingGroupIds.length === 0)
    return

  for (const id of missingGroupIds) {
    fetchingGroupNames.add(id)
    fetchedGroupNameIds.add(id)
  }
  try {
    const details = await client.groupManager.getGroupInfoList({ groupIds: missingGroupIds })
    const groups = toUiGroups(details)
    for (const group of groups) {
      stores.group.updateGroup(group.groupId, group)
      // 群名有效时才更新会话名称；空名称回退到 groupId 会让 needsPatch 永远成立，导致无限循环请求。
      if (group.groupName && group.groupName !== group.groupId) {
        stores.conversation.updateConversation(group.groupId, { name: group.groupName })
      }
    }
  }
  catch (err) {
    chatLog.warn('fetch missing group names failed:', err)
  }
  finally {
    for (const id of missingGroupIds) fetchingGroupNames.delete(id)
  }
}

/**
 * 消息被撤回时，若被撤回的是会话最后一条消息，同步更新会话列表摘要。
 * 当前会话由 chat.vue 的 lastMessageSummary watch 自动刷新；
 * 非当前会话需依赖此方法主动 patch，避免列表仍显示原消息内容。
 */
function patchConversationLastMessageOnRecall(
  stores: EventStores,
  conversationId: string,
  conversationType: ConversationTypeValue,
  messageId: string,
) {
  const msgs = stores.message.getMessages(conversationId)
  const index = msgs.findIndex(
    m => m.msgServerId === messageId || m.msgLocalId === messageId,
  )
  if (index === -1)
    return
  // 仅当被撤回消息是会话已加载消息中的最后一条时才更新摘要
  if (index !== msgs.length - 1)
    return

  const recalledMsg = msgs[index]
  const cvs = stores.conversation.conversationList.find(c => c.id === conversationId)
  if (!cvs)
    return
  // 若会话有更新的最后消息时间（存在未加载的新消息），则不覆盖
  if (cvs.lastMessageTime && recalledMsg.timestamp < cvs.lastMessageTime - 1000)
    return

  const isGroup = conversationType === CONVERSATION_TYPE.GROUPCHAT
  // 与 toUiConversation 对齐：发送者 ID 归一化后再解析名称，结构化字段与摘要文本一起写
  const senderId = isGroup ? normalizeUserId(recalledMsg.from || '') : ''
  const senderName = senderId
    ? resolveSenderDisplayName(stores, { ...recalledMsg, from: senderId })
    : undefined
  const { t } = getEventHandlerDeps()
  stores.conversation.updateConversation(conversationId, {
    lastMessageText: formatConversationPreview(
      conversationType,
      senderName,
      t('message.recalledPreview'),
    ),
    ...(senderId
      ? { lastMessageFrom: senderId, lastMessageSenderName: senderName }
      : {}),
  })
}

/**
 * 旁路持久化统一调用：fire-and-forget，钩子同步抛错 / Promise 拒绝
 * 只告警，不阻塞消息链路（契约语义见 SdkPersistenceHooks）。
 */
function firePersist(run: () => void | Promise<void>) {
  void Promise.resolve()
    .then(run)
    .catch(err => chatLog.warn('persistence 钩子执行失败（已忽略）:', err))
}

/**
 * 与会话列表中已有的 UI 数据合并（并集语义，防 SDK 快照覆盖竞争）：
 * - 重叠会话：SDK 字段覆盖，优先保留已补全的名称/头像；
 *   SDK 快照不携带的本地字段（draft / draftTime / remindType）保留；
 * - 本地独有会话（现有列表有、SDK 快照未提及且未被显式删除，如 DB 预填）保留，
 *   排在 SDK 快照会话之后（按 lastMessageTime 倒序）；
 * - 删除通道不受影响：patch.removed / CONVERSATION_DELETED 由调用方另行剔除。
 */
function mergeWithExistingConversations(stores: EventStores, incoming: ReturnType<typeof toUiConversations>) {
  const existingList = stores.conversation.conversationList
  const incomingIds = new Set(incoming.map(item => item.id))
  const merged = incoming.map((item) => {
    const existing = existingList.find(c => c.id === item.id)
    if (!existing)
      return item
    const keepName = (!item.name || item.name === item.id) && existing.name && existing.name !== existing.id
    const keepAvatar = !item.avatar && existing.avatar
    return {
      ...item,
      name: keepName ? existing.name : item.name,
      avatar: keepAvatar ? existing.avatar : item.avatar,
      // SDK 快照不携带的本地字段保留（草稿）
      draft: item.draft ?? existing.draft,
      draftTime: item.draftTime ?? existing.draftTime,
      // 免打扰状态以本地为准：SDK 会话快照恒为 DEFAULT 不携带该状态（见文件头注释），
      // 本地由 setMuted 回写 / CONVERSATION_MUTE_INFO_CHANGED / patchConversationMuteStates 权威维护
      isMuted: existing.isMuted,
      remindType: existing.remindType ?? item.remindType,
    }
  })
  // 本地独有会话：排在 SDK 快照会话之后（按 lastMessageTime 倒序）
  const localOnly = existingList
    .filter(c => !incomingIds.has(c.id))
    .sort((a, b) => (b.lastMessageTime ?? 0) - (a.lastMessageTime ?? 0))
  return [...merged, ...localOnly]
}

/**
 * 创建 ChatManager 事件处理器。
 * 注册到 client.chatManager.addEventHandler。
 */
export function createChatHandlers(
  client: ManagerHost,
  stores: EventStores,
  features?: UIKitFeatures,
  /** 旁路持久化钩子（只写不读，fire-and-forget）；未注入时全部同步跳过 */
  persistence?: SdkPersistenceHooks,
  /** 业务消息摘要解析器，会话快照回填时与本地消息共用 */
  lastMessageTextResolver?: LastMessageTextResolver,
): ChatEventHandlerMap {
  // 群聊会话摘要发送者显示名解析：优先联系人备注，其次用户资料昵称
  const resolveSenderName = (userId: string) => resolveUserDisplayName(stores, userId)

  // 旁路持久化钩子解包（全部可选，未注入的同步点直接跳过）
  const {
    saveMessage: persistSaveMessage,
    updateMessageStatus: persistUpdateStatus,
    markMessageRecalled: persistMarkRecalled,
    updateMessageContent: persistUpdateContent,
    deleteMessages: persistDeleteMessages,
  } = persistence?.message ?? {}
  const persistSaveConversations = persistence?.conversation?.saveConversations

  return {
    onSyncDataStart: (payload) => {
      chatLog.info('onSyncDataStart', { dataType: payload.dataType })
      setSyncStatus(payload.dataType, { status: 'syncing' })
      if (payload.dataType === 'conversation') {
        stores.conversation.setSyncingConversations(true)
      }
    },

    onSyncDataFinished: (payload) => {
      chatLog.info('onSyncDataFinished', { dataType: payload.dataType, status: payload.status })
      // 同步失败：记录状态并告警；conversation 支持主动刷新，失败且可重试时补一次。
      // contact/group 无「主动触发同步」的 SDK 公开接口，只能等待下次连接/登录的自动同步，
      // 业务方可通过 useSyncStatus() 感知失败并自行补偿。
      if (payload.status === 'failed') {
        const err = payload.error
        setSyncStatus(payload.dataType, {
          status: 'failed',
          finishedAt: Date.now(),
          error: {
            stage: err?.stage,
            retryable: err?.retryable,
            message: err?.message,
          },
        })
        chatLog.warn('[ChatEvents] 数据同步失败', {
          dataType: payload.dataType,
          stage: err?.stage,
          retryable: err?.retryable,
          message: err?.message,
        })
        if (payload.dataType === 'conversation') {
          stores.conversation.setSyncingConversations(false)
          if (err?.retryable) {
            void client.chatManager.refreshSessionList().catch((e: unknown) => {
              chatLog.warn('[ChatEvents] conversation 同步失败重试未成功:', formatSdkError(e))
            })
          }
        }
        return
      }

      setSyncStatus(payload.dataType, { status: 'success', finishedAt: Date.now() })
      // SDK 按数据类型分别触发同步完成（conversation / contact / group），逐类回填。
      switch (payload.dataType) {
        case 'conversation':
          stores.conversation.setSyncingConversations(false)
          {
            // 聊天室会话由 chatroom 场景包消费，过滤后回填 IM 会话列表
            // （两包同装隔离，TECH-DEBT D97；SDK 会话列表面会 upsert chatRoom 会话）
            const rawItems = client.chatManager.getConversationList()
              .filter(item => item.conversationType !== 'chatRoom')
            logConversationSnapshot(chatLog, 'onSyncDataFinished', rawItems)
            const incoming = toUiConversations(rawItems, { resolveSenderName, lastMessageTextResolver })
            const merged = mergeWithExistingConversations(stores, incoming)
            stores.conversation.setConversationList(merged)
            chatLog.info('conversation 同步回填', { count: merged.length })
            // 旁路持久化：会话快照整体落库（实现方按 id upsert）
            if (persistSaveConversations)
              firePersist(() => persistSaveConversations(merged.map(toConversationRecord)))
          }
          stores.conversation.setConversationsLoaded(true)
          void patchConversationNames(stores, client)
          void patchConversationMuteStates(stores, client)
          break
        case 'contact':
          // 已由自定义数据源填充（loaded 为真且列表非空）则跳过，避免覆盖业务数据；
          // loaded 为真但列表为空视为「同步完成前被抢跑锁定」，仍回填，避免列表永久为空。
          if (!stores.contact.loaded || stores.contact.contactList.length === 0) {
            const sdkContacts = client.contactManager.getContacts()
            stores.contact.setContactList(toUiContacts(sdkContacts))
            chatLog.info('contact 同步回填', { count: sdkContacts.length })
          }
          else {
            chatLog.info('contact 同步回填跳过（列表已由业务方填充）', { count: stores.contact.contactList.length })
          }
          void patchConversationNames(stores, client)
          break
        case 'group':
          // 同 contact：loaded 为真但列表为空时仍回填，防抢跑锁定
          if (!stores.group.loaded || stores.group.groupList.length === 0) {
            const sdkGroups = client.groupManager.getJoinedGroupList()
            stores.group.setGroupList(toUiGroups(sdkGroups))
            chatLog.info('group 同步回填', { count: sdkGroups.length })
          }
          else {
            chatLog.info('group 同步回填跳过（列表已由业务方填充）', { count: stores.group.groupList.length })
          }
          void patchConversationNames(stores, client)
          break
      }
    },

    onConversationListUpdate: (payload) => {
      // 过滤聊天室会话（两包同装隔离，同 onSyncDataFinished conversation 分支）
      const items = payload.items.filter(item => item.conversationType !== 'chatRoom')
      chatLog.info('onConversationListUpdate', {
        count: items.length,
        reset: payload.patch.reset,
        removed: payload.patch.removed.length,
        storeCurrentConversationId: stores.conversation.currentConversationId,
        sdkCurrentConversation: client.chatManager.getCurrentConversation?.(),
      })
      logConversationSnapshot(chatLog, 'onConversationListUpdate', items)
      // 诊断：打印 combine/unknown snippet 的 SDK 原始形态（定位合并消息预览空白）
      {
        const typeCount: Record<string, number> = {}
        const suspects: unknown[] = []
        for (const item of items) {
          const type = String(item.lastMessage?.type ?? '(null)')
          typeCount[type] = (typeCount[type] ?? 0) + 1
          if (type === MESSAGE_TYPE.COMBINE || type === 'unknown') {
            suspects.push({ conversationId: item.conversationId, lastMessage: item.lastMessage })
          }
        }
        if (suspects.length > 0) {
          chatLog.info('raw snippets (onConversationListUpdate)', { typeCount, suspects })
        }
      }
      // SDK5 payload.items 是当前完整快照；patch.removed 包含本次移除的会话。
      // 当有删除或整体重置时，直接以快照替换列表，避免已删除会话仍留在 UI 上。
      const incoming = toUiConversations(items, { resolveSenderName, lastMessageTextResolver })
      const merged = mergeWithExistingConversations(stores, incoming)
      // 显式删除通道不受并集保留影响：patch.removed 命中的会话必须从结果剔除
      const removedIds = new Set(payload.patch.removed.map(r => r.conversationId))
      const effective = removedIds.size > 0 ? merged.filter(c => !removedIds.has(c.id)) : merged

      if (payload.patch.reset || payload.patch.removed.length > 0) {
        // 先清空被删会话的当前选中态，避免 setConversationList 的保留当前会话逻辑将其补回
        for (const id of removedIds) {
          stores.conversation.deleteConversation(id)
        }
        stores.conversation.setConversationList(effective)
      }
      else {
        for (const item of effective) {
          const existing = stores.conversation.conversationList.find(c => c.id === item.id)
          if (existing) {
            // 并集保留的本地独有会话对象未变（引用相等），跳过重复写入
            if (existing !== item)
              stores.conversation.updateConversation(item.id, item)
          }
          else {
            stores.conversation.addConversation(item)
          }
        }
      }
      // 旁路持久化：合并后的全量列表整体落库（实现方按 id upsert）
      if (persistSaveConversations)
        firePersist(() => persistSaveConversations(effective.map(toConversationRecord)))
      void patchConversationNames(stores, client)
    },

    onMessage: (sdkMsg) => {
      // 聊天室广播消息由 @easemob-community/uikit-chatroom 场景包处理（两包同装隔离，TECH-DEBT D97）：
      // SDK ChatManager 不按 chatType 分流，若不在此忽略，聊天室消息会流入 IM 的
      // 会话/消息 store（按 conversationId 落库）与已读回执逻辑。
      // （wire 值经 core CONVERSATION_TYPE.CHATROOM 统一，P2 review 消除两包字面量漂移）
      if (sdkMsg.conversationType === 'chatRoom')
        return
      // cmd 透传消息不进消息流（否则会被渲染成 "[命令]" 气泡）；
      // 仅处理 typing 相关 cmd，其余忽略。
      if (sdkMsg.type === MESSAGE_TYPE.CMD) {
        const action = (sdkMsg.body as { action?: string }).action
        // 保留 CMD 接收日志，用于观察对端（如 iOS）频繁触发情况。
        chatLog.info('[CMD received]', {
          conversationId: sdkMsg.conversationId,
          from: sdkMsg.from,
          action,
          ext: sdkMsg.ext,
        })
        // 仅单聊处理对方正在输入；群聊 typing 二期再做。
        if (
          action === 'TypingBegin'
          && features?.enableTyping !== false
          && sdkMsg.conversationType === CONVERSATION_TYPE.SINGLECHAT
          && normalizeUserId(sdkMsg.from) !== normalizeUserId(stores.client.currentUser)
        ) {
          stores.conversation.setTyping(sdkMsg.conversationId, sdkMsg.from)
        }
        return
      }
      const currentCvsId = stores.conversation.currentConversationId
      chatLog.info('onMessage', {
        conversationId: sdkMsg.conversationId,
        from: sdkMsg.from,
        type: sdkMsg.type,
        storeCurrentConversationId: currentCvsId,
        sdkCurrentConversation: client.chatManager.getCurrentConversation?.(),
      })
      const uiMsg = toUiMessage(sdkMsg, stores.client.currentUser)
      // 流式丢片补偿：离线/断连期间错过分片后，服务端同步到达的完整消息
      // 覆盖 store 中未完成的流式副本（msgServerId 相同），避免气泡残留半截内容。
      const existingStreamMsg = stores.message.getMessages(sdkMsg.conversationId)
        .find(m => m.msgServerId === sdkMsg.msgServerId)
      if (existingStreamMsg?.stream && isStreamActive(existingStreamMsg.stream.status)) {
        stores.message.replaceMessageById(sdkMsg.msgServerId, uiMsg)
      }
      else {
        stores.message.addMessage(uiMsg)
      }

      // 语音未读红点：本会话实时收到的对方语音打标（历史/漫游消息无播放状态，不打标）
      if (uiMsg.type === MESSAGE_TYPE.VOICE && !uiMsg.isSelf) {
        stores.message.markVoiceUnplayed?.(uiMsg.msgServerId || uiMsg.msgLocalId)
      }

      // 旁路持久化：接收消息落库（chatRoom / CMD 早退分支不触发；实现方按 msgServerId upsert）
      if (persistSaveMessage)
        firePersist(() => persistSaveMessage(toMessageRecord(sdkMsg)))

      // 当前会话收到新消息时自动标记已读，避免刷新/重新同步后服务端未读数再次浮现。
      // 仅在页面可见时标记已读；页面隐藏时用户实际未看到，保持未读。
      const isPageVisible = typeof document === 'undefined' || document.visibilityState === 'visible'
      if (
        currentCvsId
        && sdkMsg.conversationId === currentCvsId
        && normalizeUserId(sdkMsg.from) !== normalizeUserId(stores.client.currentUser)
        && isPageVisible
      ) {
        void client.chatManager.clearConversationUnreadMessageCount({
          conversationId: sdkMsg.conversationId,
          conversationType: sdkMsg.conversationType as ConversationTypeValue,
        }).catch((err: unknown) => {
          chatLog.warn('[UIKit] auto clearConversationUnreadMessageCount failed:', formatSdkError(err))
        })
        // 单聊/群聊还需向对方发送消息已读回执（clearConversationUnreadMessageCount 仅同步自己多设备）；
        // 与清未读共用“当前会话”判定，回执按 microtask 合并批量发送；
        // enableReadReceipt 关闭时整体跳过（Prod 集群已读回执问题临时止血开关）
        if (
          features?.enableReadReceipt !== false
          && (sdkMsg.conversationType === CONVERSATION_TYPE.SINGLECHAT || sdkMsg.conversationType === CONVERSATION_TYPE.GROUPCHAT)
        ) {
          queueMessageReadReceipt(client, sdkMsg.conversationType, sdkMsg.conversationId, sdkMsg.msgServerId)
        }
      }

      // 更新@我状态（受全局 enableAtMe 开关控制）；当前会话已读，不再设置会话列表标记
      if (
        features?.enableAtMe !== false
        && sdkMsg.conversationType === CONVERSATION_TYPE.GROUPCHAT
        && normalizeUserId(sdkMsg.from) !== normalizeUserId(stores.client.currentUser)
      ) {
        const atList = sdkMsg.ext?.em_at_list
        if (isMentionAllValue(atList) || (Array.isArray(atList) && atList.includes(stores.client.currentUser))) {
          if (sdkMsg.conversationId !== currentCvsId)
            stores.conversation.setAtMe(sdkMsg.conversationId, true)
          stores.message.addAtMeMessage(sdkMsg.conversationId, uiMsg.msgServerId || uiMsg.msgLocalId)
        }
      }

      // 消息通知：非当前会话 + 页面隐藏（background 模式）时触发浏览器/页内通知
      notifyOnNewMessage(stores, sdkMsg)
    },

    /**
     * 流式消息（边生成边下发，典型 AI 对话）分片合并。
     * - 按 `msgServerId` 定位同一条 TEXT 消息，`body.content` 以 `stream.fullText`
     *   （服务端排序合并后的累计全文）幂等覆盖，不依赖分片到达顺序 / deltaText 增量；
     * - 先到（onMessage 全量或首个分片）则只覆盖更新，未到则插入新消息（首个分片建气泡）；
     * - `stream` 状态整体挂载到消息上，供渲染层展示传输中光标 / 终态收敛 / 异常提示，
     *   也供插件插槽按 `customType` 接管（markdown 等富类型）。
     */
    onStreamMessage: (sdkMsg) => {
      // 聊天室流式消息由 chatroom 场景包处理（两包同装隔离，同 onMessage 过滤）
      if (sdkMsg.conversationType === 'chatRoom')
        return
      const stream = sdkMsg.stream
      if (!stream)
        return
      chatLog.info('onStreamMessage', {
        conversationId: sdkMsg.conversationId,
        from: sdkMsg.from,
        msgServerId: sdkMsg.msgServerId,
        seq: stream.seq,
        status: stream.status,
        customType: stream.customType,
      })
      const msgId = sdkMsg.msgServerId || sdkMsg.msgLocalId
      if (!msgId)
        return

      // 旁路持久化：流式分片不落库（高频增量会造成写库热点）；
      // 完整消息经 onMessage 丢片补偿 / 漫游回流路径自然落库（与 webim4 对齐）。

      const exists = stores.message.getMessages(sdkMsg.conversationId).some(
        m =>
          m.msgServerId === sdkMsg.msgServerId
          || (sdkMsg.msgLocalId !== undefined && m.msgLocalId === sdkMsg.msgLocalId),
      )
      if (!exists) {
        // 首个分片（或先于 onMessage 到达）：创建气泡，stream 字段随 toUiMessage 展开保留
        stores.message.addMessage(toUiMessage(sdkMsg, stores.client.currentUser))
        return
      }

      // 已有同一条消息：幂等覆盖全文与流式状态，不产生新气泡
      stores.message.updateMessageById(msgId, {
        body: { ...sdkMsg.body, content: stream.fullText },
        stream: { ...stream },
      })
    },

    onMessageRecalled: (payload) => {
      // 聊天室消息撤回由 chatroom 场景包处理（两包同装隔离，同 onMessage 过滤）
      if (payload.conversationType === 'chatRoom')
        return
      chatLog.info('onMessageRecalled', { messageId: payload.messageId })
      stores.message.recallMessage(payload.messageId, stores.client.currentUser)
      // 旁路持久化：撤回墓碑（不物理删除）
      if (persistMarkRecalled)
        firePersist(() => persistMarkRecalled(payload.messageId, stores.client.currentUser))
      // 同步刷新会话列表最后一条消息摘要（当前会话由 chat.vue watch 处理，
      // 非当前会话需在这里主动 patch，避免列表仍显示被撤回的原消息内容）。
      patchConversationLastMessageOnRecall(
        stores,
        payload.conversationId,
        payload.conversationType as ConversationTypeValue,
        payload.messageId,
      )
    },

    onMessageDelivered: (payload) => {
      chatLog.info('onMessageDelivered', { messageId: payload.messageId })
      stores.message.updateMessageStatus(payload.messageId, MESSAGE_STATUS.DELIVERED)
      // 旁路持久化：送达状态回流
      if (persistUpdateStatus)
        firePersist(() => persistUpdateStatus(payload.messageId, MESSAGE_STATUS.DELIVERED))
    },

    onMessageReadReceipts: (payload) => {
      // 0.14.243 起事件更名为 onMessageReadReceipts；payload 按 conversationType 判别。
      // 单聊：messageIds 逐条标记已读；群聊：receiptDetails 携带按消息 ID 的累计已读人数。
      for (const receipt of payload) {
        if (receipt.conversationType === CONVERSATION_TYPE.GROUPCHAT) {
          chatLog.info('onMessageReadReceipts(group)', {
            conversationId: receipt.conversationId,
            details: receipt.receiptDetails.map(d => ({ messageId: d.messageId, count: d.count })),
          })
          for (const detail of receipt.receiptDetails) {
            stores.message.updateMessageById(detail.messageId, { groupReadCount: detail.count })
          }
        }
        else {
          chatLog.info('onMessageReadReceipts(single)', {
            conversationId: receipt.conversationId,
            total: receipt.messageIds.length,
            messageIds: receipt.messageIds.slice(0, 5),
          })
          for (const messageId of receipt.messageIds) {
            stores.message.updateMessageStatus(messageId, MESSAGE_STATUS.READ)
            // 旁路持久化：单聊已读状态回流（群已读数 groupReadCount 为展示态，不落库）
            if (persistUpdateStatus)
              firePersist(() => persistUpdateStatus(messageId, MESSAGE_STATUS.READ))
          }
        }
      }
    },

    onMessageUpdated: (payload) => {
      // 聊天室消息编辑由 chatroom 场景包处理（两包同装隔离，同 onMessage 过滤）
      if (payload.conversationType === 'chatRoom')
        return
      chatLog.info('onMessageUpdated', { messageId: payload.messageId })
      // payload.message 仅含 type/body/ext/modifiedInfo（无 msgServerId），
      // 必须用 payload.messageId 定位，只 patch 编辑相关字段并标记已编辑。
      stores.message.updateMessageById(payload.messageId, {
        body: payload.message.body,
        ext: payload.message.ext,
        modifiedInfo: payload.message.modifiedInfo,
        modified: true,
      })
      // 旁路持久化：消息编辑内容回流（body / ext / modifiedInfo）
      if (persistUpdateContent) {
        firePersist(() => persistUpdateContent(
          payload.messageId,
          payload.message.body,
          payload.message.ext,
          payload.message.modifiedInfo,
        ))
      }
    },

    onPinnedMessageChanged: async (payload) => {
      // 聊天室消息置顶由 chatroom 场景包处理（两包同装隔离，同 onMessage 过滤）
      if (payload.conversationType === 'chatRoom')
        return
      chatLog.info('onPinnedMessageChanged', { conversationId: payload.conversationId, operation: payload.operation })
      if (!payload.messageId)
        return
      if (payload.operation === 'pin') {
        stores.message.setMessagePinned(payload.messageId, {
          operatorId: payload.operatorId || '',
          pinTime: payload.pinTime || Date.now(),
        })
      }
      else if (payload.operation === 'unpin') {
        stores.message.setMessageUnpinned(payload.messageId)
      }

      // 同步置顶消息列表，保证顶部 PinnedBar 与消息气泡状态一致
      if (payload.conversationId && payload.conversationType) {
        try {
          const result = await client.chatManager.getPinnedMessageList({
            conversationId: payload.conversationId,
            conversationType: payload.conversationType,
          })
          const uiMsgs = result.items.map(item => toUiMessage(item.message, stores.client.currentUser))
          stores.message.setPinnedMessages(payload.conversationId, uiMsgs)
        }
        catch (err) {
          chatLog.warn('refresh pinned messages failed:', err)
        }
      }
    },

    onMultiDeviceConversation: (event) => {
      chatLog.info('onMultiDeviceConversation', { operation: event.operation })
      // 0.14.233 起未读清零事件统一通过 onMultiDeviceConversation 派发；
      // ALL 变体不携带 conversationId，先单独处理并完成类型收窄。
      if (event.operation === 'ALL_CONVERSATIONS_UNREAD_MESSAGE_COUNT_CLEARED') {
        for (const cvs of stores.conversation.conversationList) {
          stores.conversation.updateUnreadCount(cvs.id, 0)
        }
        return
      }

      const { operation, conversationId } = event
      switch (operation) {
        case 'CONVERSATION_DELETED':
          stores.conversation.deleteConversation(conversationId)
          break
        case 'CONVERSATION_PINNED':
          stores.conversation.updateConversation(conversationId, { isPinned: true })
          break
        case 'CONVERSATION_UNPINNED':
          stores.conversation.updateConversation(conversationId, { isPinned: false })
          break
        case 'CONVERSATION_UNREAD_MESSAGE_COUNT_CLEARED':
          // 多设备清空单会话未读数
          stores.conversation.updateUnreadCount(conversationId, 0)
          break
        case 'CONVERSATION_MARK':
          if (event.mark !== undefined) {
            stores.conversation.updateConversation(conversationId, { marks: [event.mark] })
          }
          break
        case 'CONVERSATION_MUTE_INFO_CHANGED': {
          chatLog.info('onMultiDeviceConversation mute info changed', {
            conversationId,
            conversationType: event.conversationType,
            remindType: event.remindType,
            silentMode: event.silentMode,
          })
          if (event.remindType) {
            // 快速路径：报文自带提醒类型，直接落库（DURATION/INTERVAL 规则无 remindType，走下方回源查询）
            applyConversationMuteRule(stores, conversationId, { remindType: event.remindType })
            break
          }
          // 取消免打扰的同步报文可能不携带 type 字段（remindType 缺失）：
          // 不能静默跳过，回源查询单会话规则并以服务端快照为准（绕过 muteQueriedKeys 缓存）
          const muteConversationType = event.conversationType
            ?? stores.conversation.conversationList.find(c => c.id === conversationId)?.type
          if (muteConversationType !== CONVERSATION_TYPE.SINGLECHAT && muteConversationType !== CONVERSATION_TYPE.GROUPCHAT) {
            chatLog.warn('onMultiDeviceConversation 免打扰事件缺少 remindType 且会话类型未知，无法回源查询', { conversationId, event })
            break
          }
          chatLog.warn('onMultiDeviceConversation 免打扰事件缺少 remindType，回源查询会话规则', { conversationId, conversationType: muteConversationType, silentMode: event.silentMode })
          client.pushManager.getConversationSilentMode({ conversationId, conversationType: muteConversationType })
            .then(res => applyConversationMuteRule(stores, conversationId, res.rule))
            .catch((err) => {
              chatLog.warn('onMultiDeviceConversation 免打扰状态回源查询失败:', formatSdkError(err))
            })
          break
        }
        default:
          chatLog.warn('onMultiDeviceConversation unhandled:', event)
      }
    },

    onMultiDeviceMessageRemoved: (event) => {
      chatLog.info('onMultiDeviceMessageRemoved', { conversationId: event.conversationId, operation: event.operation, messageIds: event.messageIds })
      const { operation, conversationId, messageIds, beforeTimestamp } = event
      if (!conversationId || operation !== 'MESSAGE_REMOVED')
        return

      if (messageIds && messageIds.length > 0) {
        stores.message.deleteMessages([...messageIds])
        // 旁路持久化：删除墓碑（不物理删除）
        if (persistDeleteMessages)
          firePersist(() => persistDeleteMessages([...messageIds]))
      }
      else if (beforeTimestamp) {
        const msgs = stores.message.getMessages(conversationId)
        const idsToDelete = msgs
          .filter(m => m.timestamp && m.timestamp < beforeTimestamp)
          .map(m => m.msgServerId || m.msgLocalId)
          .filter((id: string | undefined): id is string => !!id)
        if (idsToDelete.length > 0) {
          stores.message.deleteMessages(idsToDelete)
          // 旁路持久化：删除墓碑（不物理删除）
          if (persistDeleteMessages)
            firePersist(() => persistDeleteMessages(idsToDelete))
        }
      }
    },
  }
}
