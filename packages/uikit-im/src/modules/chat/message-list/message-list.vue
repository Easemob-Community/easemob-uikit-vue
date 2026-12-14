<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useSlots, watch } from 'vue'
import { useClipboard, useScroll } from '@vueuse/core'
import { formatSdkError, resolveSdkErrorMessage } from '@easemob-community/uikit-core'
import { useChat } from '../../../composables/use-chat'
import { useQuote } from '../../../composables/use-quote'
import { useGroup } from '../../../composables/use-group'
import { isTerminalGroupConversation } from '../../../composables/conversation-send-policy'
import { useUIKit } from '../../../composables/use-uikit'
import { useThemeStore, useViewport } from '@easemob-community/uikit-core'
import { usePullRefresh } from '@easemob-community/uikit-core'
import { useLocale } from '@easemob-community/uikit-core'
import { CONVERSATION_TYPE, MESSAGE_STATUS, MESSAGE_TYPE } from '@easemob-community/uikit-core'
import MessageBubbleWrapper from '../message-item/message-bubble-wrapper.vue'
import GroupReadReceiptModal from '../group-read-receipt-modal/group-read-receipt-modal.vue'
import { EmModal as Modal } from '@easemob-community/uikit-core'
import type { FileMessageBody, LocationMessageBody, TextMessageBody, UiMessage } from '@easemob-community/uikit-core'
import type { ChatConfig, MessageActionEvent } from '../types'
import { useToast } from '@easemob-community/uikit-core'
import { resolveVoiceToTextErrorMessage } from '../../../composables/use-message-actions'
import { detectEnvironment, downloadFile, isDownloadBlockedError } from '@easemob-community/uikit-core'
import { EmIcon as Icon } from '@easemob-community/uikit-core'
import { createLogger } from '@easemob-community/uikit-core'
import { createMultiBodyClipboardData } from '../../../composables/multi-body.utils'
import { useDownloadBlocked } from '../download-guide/use-download-blocked'
import MessageVirtualList from './message-virtual-list.vue'
import { resolveMessageAppend } from './message-append.utils'
import type { MessageAppendSnapshot } from './message-append.utils'
import { captureVisibleMessageAnchor, readMessageSpacing, restoreVisibleMessageAnchor } from './message-list-dom.utils'
import type { VisibleMessageAnchor } from './message-list-dom.utils'

const props = defineProps<MessageListProps>()

const emit = defineEmits<MessageListEmits>()

const logger = createLogger('UIKit:MessageList')

export interface MessageListProps {
  /** 消息列表配置（仅消费 config.messageList 子树：布局 / 头像 / 时间戳 / 气泡形状 / 消息状态等） */
  config?: ChatConfig
}

export interface MessageListEmits {
  /** 点击自己撤回消息上的"重新编辑"按钮时触发，参数为目标消息 / Emitted when the "re-edit" button of a self-recalled message is clicked, with the target message */
  (e: 'reedit', message: UiMessage): void
  /** 消息撤回失败时触发，参数为错误对象与目标消息 / Emitted when recalling a message fails, with the error and the target message */
  (e: 'recall-failed', error: any, message: UiMessage): void
  /** 点击消息操作菜单中的"编辑"时触发（仅文本且未撤回的消息），参数为目标消息 / Emitted when "Edit" in the message action menu is clicked (text, non-recalled only), with the target message */
  (e: 'edit', message: UiMessage): void
  /** 点击消息操作菜单中的"转发"时触发，参数为待转发的消息数组（当前为单条）/ Emitted when "Forward" in the message action menu is clicked, with the messages to forward (currently a single item) */
  (e: 'forward', messages: UiMessage[]): void
  /** 点击消息中的 @提及时触发；优先传真实用户 ID，无法唯一还原映射时回落展示名 / Emitted on mention click; prefers the real user ID and falls back to the display name when the mapping is ambiguous */
  (e: 'mention-click', userId: string): void
  /** 点击位置（location）消息时触发，参数为位置消息体与对应消息 / Emitted when a location message is clicked, with the location body and the message */
  (e: 'location-click', body: LocationMessageBody, message: UiMessage): void
  /** 点击自定义消息（custom）上的操作按钮时触发，参数为操作标识、载荷与对应消息 / Emitted when an action button on a custom message is clicked, with the action key, payload and the message */
  (e: 'custom-message-action', action: string, payload: any, message: UiMessage): void
  /** 右键消息头像选择"查看资料"时触发，参数为消息发送者 ID 与头像锚点元素 / Emitted when "View profile" is chosen from the avatar context menu, with the sender ID and avatar anchor element */
  (e: 'avatar-view-profile', userId: string, anchor?: HTMLElement): void
  /** 左键点击消息头像时触发，参数为消息发送者 ID 与头像锚点元素 / Emitted when a message avatar is left-clicked, with the sender ID and avatar anchor element */
  (e: 'avatar-click', userId: string, anchor?: HTMLElement): void
  /** 右键消息头像选择"@提及"时触发，参数为发送者 ID 与展示名 / Emitted when "@mention" is chosen from the avatar context menu, with the sender ID and display name */
  (e: 'avatar-mention', payload: { userId: string, name: string }): void
}

const { messages, currentConversation, isMultiSelectMode, toggleMessageSelection, isMessageSelected, enterMultiSelectMode, fetchHistoryMessages, fetchGroupReadDetail, recallMessage, deleteMessage, pinMessage, unpinMessage, translateTextMessage, transcribeVoiceMessage, resendMessage, getHistoryCursor } = useChat()
const { setQuote, locateRequest, setHighlight } = useQuote()
const { isMobile } = useViewport()
const { features, h5, stores } = useUIKit()
const themeStore = useThemeStore()
const { fetchGroupMembers } = useGroup()
const { t } = useLocale()
const { show: showToast } = useToast()

/** 剪贴板能力：优先使用 navigator.clipboard，不可用时自动降级 execCommand */
const { copy: copyToClipboard, isSupported: isClipboardSupported } = useClipboard({ legacy: true })

/** 消息列表根容器引用 */
const messageListRef = ref<HTMLElement>()
/** 消息列表容器引用 */
const listRef = ref<HTMLElement>()
/** 内容层（普通滚动模式）：ResizeObserver 观测对象，尺寸即列表内容高度 */
const contentRef = ref<HTMLElement>()
/** 虚拟列表引用 */
const virtualListRef = ref<InstanceType<typeof MessageVirtualList>>()

/** 消息列表配置 */
const messageListConfig = computed(() => props.config?.messageList)

/** 通用下载策略：config.messageAction.downloadBlocked */
const { runDownloadHandler, getBlockedEnvironments, resolveBlocked } = useDownloadBlocked(computed(() => props.config?.messageAction?.downloadBlocked))

/** 虚拟滚动阈值 */
const virtualThreshold = computed(() => messageListConfig.value?.virtualScrollThreshold ?? 100)

/** 是否启用虚拟滚动 */
const enableVirtual = computed(() => messages.value.length > virtualThreshold.value)

/** 消息项间距（未配置时跟随全局密度变量） */
const messageGap = computed(() => messageListConfig.value?.messageGap)

/** 消息列表内边距（未配置时跟随全局密度变量） */
const messagePadding = computed(() => messageListConfig.value?.messagePadding)

const themedMessageGap = ref(16)
const themedMessagePadding = ref(12)

function syncMessageSpacing() {
  const root = messageListRef.value
  if (!root)
    return
  const spacing = readMessageSpacing(root)
  if (messageGap.value === undefined)
    themedMessageGap.value = spacing.gap
  if (messagePadding.value === undefined)
    themedMessagePadding.value = spacing.padding
}

/** 普通滚动模式样式：显式配置优先，否则走 --uikit-message-gap / --uikit-message-padding */
const nativeScrollStyle = computed(() => {
  if (messagePadding.value !== undefined) {
    return { padding: `${messagePadding.value}px` }
  }
  return { padding: 'var(--uikit-message-padding, 12px)' }
})

/** 内容层样式（gap 挂内容层，padding 留滚动容器，内容层尺寸即列表内容高度，供 ResizeObserver 观测） */
const nativeContentStyle = computed(() => {
  if (messageGap.value !== undefined) {
    return { gap: `${messageGap.value}px` }
  }
  return { gap: 'var(--uikit-message-gap, 16px)' }
})

/** 时间分组间隔 */
const groupInterval = computed(() => messageListConfig.value?.groupInterval ?? 5 * 60 * 1000)

/** 历史消息加载配置 */
const loadHistoryConfig = computed(() => messageListConfig.value?.loadHistory)

/** 是否启用历史加载 */
const enableLoadHistory = computed(() => loadHistoryConfig.value?.enable !== false)

/** 历史加载模式 */
const historyMode = computed(() => {
  const mode = loadHistoryConfig.value?.mode ?? 'auto'
  if (mode !== 'auto')
    return mode
  // PC 端（非触摸设备）强制使用 scroll-top，移动端使用 pull-down
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0
  if (!isTouchDevice)
    return 'scroll-top'
  return isMobile.value ? 'pull-down' : 'scroll-top'
})

/** 历史消息分页游标 */
const historyCursor = ref('')

/** 加载历史消息中 */
const loadingHistory = ref(false)
let historyGeneration = 0

/** 是否还有更多历史消息 */
const hasMoreHistory = ref(true)

/** 历史消息加载失败（网络错误等）：保留 hasMoreHistory，顶部显示重试入口 */
const historyLoadFailed = ref(false)

/** 是否在底部 */
const isAtBottom = ref(true)

/**
 * 进入会话后的强制吸底窗口截止时间戳（媒体加载补偿用，见下方 ResizeObserver 块）。
 * 注意：必须声明在「会话切换 watch」之前——该 watch immediate 触发时会写这个变量。
 */
let stickToBottomUntil = 0
let contentResizeObserver: ResizeObserver | null = null
let nativeScrollContainer: HTMLElement | undefined

/** 未读新消息数 */
const unreadNewCount = ref(0)

/** 消息追加快照：稳定 localId 身份 + 既有 ID 集合，兼容满额增一删一 */
let appendSnapshot: MessageAppendSnapshot | undefined

/** 滚动状态 —— 仅普通滚动模式使用 */
const { arrivedState } = useScroll(listRef, { throttle: 100 })

/** 监听滚动到底部状态（普通滚动模式） */
watch(() => arrivedState.bottom, (bottom) => {
  if (!enableVirtual.value) {
    isAtBottom.value = bottom
    if (bottom && unreadNewCount.value > 0) {
      unreadNewCount.value = 0
    }
  }
})

/** 虚拟列表滚动事件处理 */
function onVirtualScroll(event: Event) {
  const el = event.target as HTMLElement
  if (!el)
    return
  const threshold = 2
  const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - threshold
  isAtBottom.value = atBottom
  if (atBottom && unreadNewCount.value > 0) {
    unreadNewCount.value = 0
  }
}

let modeSwitchGeneration = 0
let bottomRequestGeneration = 0
let bottomRequestPending = false
let bottomSettleFrame: number | null = null

function onVirtualReachBottom() {
  isAtBottom.value = true
  unreadNewCount.value = 0
  bottomRequestPending = false
  if (bottomSettleFrame !== null)
    cancelAnimationFrame(bottomSettleFrame)
  bottomSettleFrame = null
}

function getVirtualScrollContainer(): HTMLElement | undefined {
  return (virtualListRef.value as unknown as { listRef?: HTMLElement } | undefined)?.listRef
}

watch(enableVirtual, (useVirtual) => {
  const generation = ++modeSwitchGeneration
  if (bottomRequestPending) {
    void nextTick(() => {
      if (generation === modeSwitchGeneration && bottomRequestPending)
        scrollToBottom()
    })
    return
  }
  if (isAtBottom.value) {
    void nextTick(() => {
      if (generation === modeSwitchGeneration)
        scrollToBottom()
    })
    return
  }
  const previousContainer = useVirtual ? listRef.value : getVirtualScrollContainer()
  const anchor = previousContainer ? captureVisibleMessageAnchor(previousContainer) : null
  if (anchor)
    void restoreModeSwitchAnchor(anchor, useVirtual, generation)
})

/**
 * 监听当前会话切换，重置状态并滚动到底部
 *  ⚠️ 切勿改回监听 messages.value 引用：prependMessages 加载历史时也会替换数组引用，
 *     会被误判为切换会话从而把列表强制滚到底部，导致触顶加载只能触发一次。
 */
watch(
  () => currentConversation.value?.id,
  (cvsId) => {
    historyGeneration += 1
    if (!cvsId)
      return
    unreadNewCount.value = 0
    isAtBottom.value = true
    appendSnapshot = resolveMessageAppend(undefined, messages.value, cvsId).nextSnapshot
    // 同步 cursor 状态：如果 useChat 已经加载过历史，使用缓存
    const cached = getHistoryCursor(cvsId)
    historyCursor.value = cached.cursor
    hasMoreHistory.value = !cached.isLast
    loadingHistory.value = false
    scrollToBottom()
    // 进入会话后开启短暂吸底窗口：首屏媒体（图片/视频）加载撑高列表时自动贴底，
    // 用户一旦有滚动意图即取消（见 cancelStickWindow）
    stickToBottomUntil = Date.now() + 1500
    // 如果消息不足以撑满视口，自动加载历史，直到可滚动或没有更多
    void ensureHistoryFill()
  },
  { flush: 'post', immediate: true },
)

/** 监听消息数组与尾部身份，处理新消息到达时的智能滚动 */
watch(messages, async (currentMessages) => {
  const cvsId = currentConversation.value?.id || ''
  const previousSnapshot = appendSnapshot
  const result = resolveMessageAppend(previousSnapshot, currentMessages, cvsId)
  appendSnapshot = result.nextSnapshot
  if (result.nextSnapshot === previousSnapshot)
    return

  const appended = result.appended
  if (appended.length > 0) {
    const lastMsg = appended[appended.length - 1]
    if (lastMsg?.isSelf) {
      scrollToBottom()
    }
    else if (isAtBottom.value) {
      scrollToBottom()
    }
    else {
      unreadNewCount.value += appended.length
    }
  }
  await ensureHistoryFill()
})

/**
 * 流式消息内容增长时跟随滚动：分片更新只改最后一条消息的内容、不改消息数量，
 * 上述 length watch 不会触发，需单独监听最后一条的 stream.fullText。
 * 仅在用户已位于底部时跟随，不打扰上翻阅读；终态后 fullText 不再变化，自动停止。
 */
watch(
  () => {
    const lastMsg = messages.value[messages.value.length - 1]
    return lastMsg?.stream?.fullText || ''
  },
  () => {
    if (isAtBottom.value && currentConversation.value?.id) {
      scrollToBottom()
    }
  },
)

function scheduleVirtualBottomSettle(request: number) {
  if (bottomSettleFrame !== null)
    cancelAnimationFrame(bottomSettleFrame)
  bottomSettleFrame = requestAnimationFrame(() => {
    bottomSettleFrame = requestAnimationFrame(() => {
      bottomSettleFrame = null
      if (request === bottomRequestGeneration)
        bottomRequestPending = false
    })
  })
}

/** 滚动到底部 */
function scrollToBottom() {
  const request = ++bottomRequestGeneration
  bottomRequestPending = true
  modeSwitchGeneration += 1
  if (bottomSettleFrame !== null)
    cancelAnimationFrame(bottomSettleFrame)
  bottomSettleFrame = null
  nextTick(() => {
    if (enableVirtual.value) {
      virtualListRef.value?.scrollToBottom()
      scheduleVirtualBottomSettle(request)
    }
    else {
      if (listRef.value)
        listRef.value.scrollTop = listRef.value.scrollHeight
      if (request === bottomRequestGeneration)
        bottomRequestPending = false
    }
  })
}

/**
 * 媒体消息（图片/视频）加载完成后高度变化会导致「进入会话没滚到底 / 在底部被顶上去」。
 * 补偿策略（仅普通滚动模式）：ResizeObserver 观测内容层尺寸，变化时
 * - 用户在底部（isAtBottom）：直接重新贴底；
 * - 进入会话后的短暂吸底窗口内（首屏媒体加载属于首屏渲染的一部分）：强制贴底，
 *   用户一有明显滚动意图（wheel/touchmove）即取消窗口，不打扰上翻。
 */

/** 用户主动滚动脉冲：取消吸底窗口 */
function cancelStickWindow() {
  stickToBottomUntil = 0
}

function bindNativeScrollContainer(container: HTMLElement | undefined) {
  if (nativeScrollContainer === container)
    return
  nativeScrollContainer?.removeEventListener('wheel', cancelStickWindow)
  nativeScrollContainer?.removeEventListener('touchmove', cancelStickWindow)
  nativeScrollContainer = container
  container?.addEventListener('wheel', cancelStickWindow, { passive: true })
  container?.addEventListener('touchmove', cancelStickWindow, { passive: true })
}

function bindContentResizeObserver(content: HTMLElement | undefined) {
  contentResizeObserver?.disconnect()
  contentResizeObserver = null
  if (!content || enableVirtual.value || typeof ResizeObserver === 'undefined')
    return
  contentResizeObserver = new ResizeObserver(() => {
    if (enableVirtual.value)
      return
    const el = listRef.value
    if (!el)
      return
    if (isAtBottom.value || Date.now() < stickToBottomUntil)
      el.scrollTop = el.scrollHeight
  })
  contentResizeObserver.observe(content)
}

watch(listRef, bindNativeScrollContainer, { flush: 'post' })
watch(contentRef, bindContentResizeObserver, { flush: 'post' })
watch([() => themeStore.density, messageGap, messagePadding], () => {
  void nextTick(syncMessageSpacing)
}, { flush: 'post' })

onMounted(() => {
  syncMessageSpacing()
  bindNativeScrollContainer(listRef.value)
  bindContentResizeObserver(contentRef.value)
})

onUnmounted(() => {
  historyGeneration += 1
  groupReadDetailRequest += 1
  contentResizeObserver?.disconnect()
  contentResizeObserver = null
  bindNativeScrollContainer(undefined)
  if (bottomSettleFrame !== null)
    cancelAnimationFrame(bottomSettleFrame)
  bottomSettleFrame = null
})

defineExpose({
  scrollToBottom,
})

/** 点击新消息提示 */
function onNewMessageTipClick() {
  unreadNewCount.value = 0
  scrollToBottom()
}

/** 加载历史消息 */
async function loadMoreHistory() {
  if (loadingHistory.value || !hasMoreHistory.value)
    return
  loadingHistory.value = true
  const requestGeneration = historyGeneration
  const requestModeGeneration = modeSwitchGeneration

  // 根据当前模式选择正确的容器和恢复方式
  const isVirtual = enableVirtual.value
  const container = isVirtual
    ? (virtualListRef.value as unknown as { listRef?: HTMLElement } | undefined)?.listRef
    : listRef.value

  const prevScrollHeight = container?.scrollHeight ?? 0
  const prevScrollTop = container?.scrollTop ?? 0

  try {
    // fetchHistoryMessages 内部会自动管理 cursor，无需传入
    const result = await fetchHistoryMessages()
    if (requestGeneration !== historyGeneration || !result)
      return
    historyLoadFailed.value = false
    historyCursor.value = result.cursor
    // SDK 返回 isLast 表示是否为最后一页
    if (result.isLast || result.messages.length === 0) {
      hasMoreHistory.value = false
    }
  }
  catch (e) {
    if (requestGeneration !== historyGeneration)
      return
    logger.error('[MessageList] loadMoreHistory failed:', formatSdkError(e))
    // 加载失败不视为"没有更多"：保留 hasMoreHistory，给出重试入口
    historyLoadFailed.value = true
  }
  finally {
    if (requestGeneration === historyGeneration)
      loadingHistory.value = false
  }
  if (requestGeneration !== historyGeneration)
    return

  // 恢复滚动位置：加载后 scrollHeight 变化了，需要补偿 scrollTop
  if (requestModeGeneration !== modeSwitchGeneration)
    return
  if (isVirtual && virtualListRef.value) {
    // 虚拟列表模式：通过组件方法恢复
    (virtualListRef.value as unknown as { preserveScrollPosition?: (t: number, h: number) => void })?.preserveScrollPosition?.(prevScrollTop, prevScrollHeight)
  }
  else if (container && prevScrollHeight > 0) {
    // 普通滚动模式：直接操作 DOM，确保恢复后 scrollTop > threshold 避免立即再次触发
    await nextTick()
    if (requestGeneration !== historyGeneration || requestModeGeneration !== modeSwitchGeneration)
      return
    const newScrollHeight = container.scrollHeight
    const targetScrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight)
    container.scrollTop = Math.max(targetScrollTop, 60)
  }
}

/**
 * 自动填充历史消息：当消息列表不足以撑满视口且还有历史消息时，
 * 自动继续加载，避免登录后只有几条新消息时无法触发滚动加载。
 */
async function ensureHistoryFill() {
  if (!enableLoadHistory.value || !hasMoreHistory.value || loadingHistory.value)
    return
  if (enableVirtual.value)
    return

  await nextTick()
  const container = listRef.value
  if (!container)
    return

  let attempts = 0
  const maxAttempts = 5
  while (
    container.scrollHeight <= container.clientHeight + 1
    && hasMoreHistory.value
    && !loadingHistory.value
    && attempts < maxAttempts
  ) {
    attempts++
    await loadMoreHistory()
    await nextTick()
  }
}

/** PC 端：滚动到顶部加载（自定义实现，避免 useInfiniteScroll 空容器疯狂触发） */
function onNativeScroll(event: Event) {
  const el = event.target as HTMLElement
  if (!el)
    return
  if (historyMode.value !== 'scroll-top' || !enableLoadHistory.value)
    return
  if (loadingHistory.value || !hasMoreHistory.value)
    return
  if (messages.value.length === 0)
    return

  const threshold = 0
  if (el.scrollTop <= threshold) {
    loadMoreHistory()
  }
}

/** H5 端：下拉加载。手势开关统一走 Provider h5 配置；虚拟列表模式下禁用（由 reach-top 兜底） */
const pullRefreshEnabled = computed(() =>
  historyMode.value === 'pull-down'
  && enableLoadHistory.value
  && !enableVirtual.value
  && h5.enablePullRefresh.value,
)
const showLoadMoreHistory = computed(() =>
  historyMode.value === 'pull-down'
  && enableLoadHistory.value
  && !enableVirtual.value
  && hasMoreHistory.value
  && !historyLoadFailed.value,
)
const { isPulling, isRefreshing, pullDistance } = usePullRefresh(listRef, {
  enabled: pullRefreshEnabled,
  onRefresh: async () => {
    if (historyMode.value === 'pull-down' && enableLoadHistory.value) {
      await loadMoreHistory()
    }
  },
})

/** 历史加载失败后点击重试 */
function retryLoadHistory() {
  historyLoadFailed.value = false
  loadMoreHistory()
}

/** 群已读弹窗状态 */
const showGroupReadModal = ref(false)
const groupReadDetailGroupId = computed(() => {
  const conversation = currentConversation.value
  if (conversation?.type !== CONVERSATION_TYPE.GROUPCHAT || messageListConfig.value?.messageStatus?.showReadStatus === false)
    return undefined
  if (features.enableReadReceipt === false || props.config?.groupReadReceipt?.enabled === false)
    return undefined
  return conversation.id
})
let groupReadDetailRequest = 0
const modalReadList = ref<string[]>([])
const modalUnreadList = ref<string[]>([])
watch(groupReadDetailGroupId, () => {
  groupReadDetailRequest++
  showGroupReadModal.value = false
  modalReadList.value = []
  modalUnreadList.value = []
}, { flush: 'sync' })

/** 删除确认弹窗状态 */
const showDeleteConfirm = ref(false)
const pendingDeleteMessage = ref<UiMessage | null>(null)

/** 确认删除：失败时 toast 已由 useMessageActions 给出，这里仅吞掉 rejection */
async function onConfirmDeleteMessage() {
  const msg = pendingDeleteMessage.value
  pendingDeleteMessage.value = null
  if (!msg)
    return
  try {
    await deleteMessage(msg.msgServerId || msg.msgLocalId)
  }
  catch {
    // 删除失败：消息保留在列表，错误提示见 toast
  }
}

/** 处理消息操作 */
async function onMessageAction(event: MessageActionEvent) {
  if (event.action === 'multiSelect') {
    enterMultiSelectMode()
    toggleMessageSelection(event.message.msgServerId || event.message.msgLocalId)
    return
  }
  if (event.action === 'recall' || event.action === 'recallOther') {
    try {
      await recallMessage(event.message.msgServerId || event.message.msgLocalId)
    }
    catch (e) {
      emit('recall-failed', e, event.message)
    }
    return
  }
  if (event.action === 'copy') {
    await handleCopyMessage(event.message)
    return
  }
  if (event.action === 'download') {
    await handleDownloadMessage(event.message)
    return
  }
  if (event.action === 'quote') {
    setQuote(event.message)
    return
  }
  if (event.action === 'delete') {
    pendingDeleteMessage.value = event.message
    showDeleteConfirm.value = true
    return
  }
  if (event.action === 'forward') {
    emit('forward', [event.message])
    return
  }
  if (event.action === 'edit') {
    // 编辑：向上层 emit 'edit'，chat.vue 负责进入编辑模式并回填输入框
    if (event.message.type === MESSAGE_TYPE.TEXT && !event.message.recalled) {
      emit('edit', event.message)
    }
    return
  }
  if (event.action === 'pin') {
    try {
      await pinMessage(event.message)
    }
    catch (e: unknown) {
      logger.warn('[MessageList] pinMessage failed:', formatSdkError(e))
      showToast(e instanceof Error ? e.message : String(e) || t('message.action.pin', '置顶失败'), 'error')
    }
    return
  }
  if (event.action === 'unpin') {
    try {
      await unpinMessage(event.message)
    }
    catch (e: unknown) {
      logger.warn('[MessageList] unpinMessage failed:', formatSdkError(e))
      showToast(e instanceof Error ? e.message : String(e) || t('message.action.unpin', '取消置顶失败'), 'error')
    }
    return
  }
  if (event.action === 'translate') {
    if (event.message.type !== MESSAGE_TYPE.TEXT)
      return
    try {
      await translateTextMessage(event.message, props.config?.messageAction?.translateTargetLang)
    }
    catch (e: unknown) {
      logger.warn('[MessageList] translateTextMessage failed:', formatSdkError(e))
      showToast(resolveTranslateErrorMessage(e), 'error')
    }
    return
  }
  if (event.action === 'voiceToText') {
    if (event.message.type !== MESSAGE_TYPE.VOICE)
      return
    try {
      await transcribeVoiceMessage(event.message)
    }
    catch (e: unknown) {
      logger.warn('[MessageList] transcribeVoiceMessage failed:', {
        code: (e as { code?: number | string }).code,
        message: e instanceof Error ? e.message : String(e),
        details: (e as { details?: unknown }).details,
        raw: formatSdkError(e),
      })
      showToast(resolveVoiceToTextErrorMessage(e, t), 'error')
    }
  }
}

/** 根据 SDK 翻译错误提取友好的提示文案 */
function resolveTranslateErrorMessage(e: unknown): string {
  const httpStatus = (e as { details?: { httpStatus?: number } })?.details?.httpStatus
  if (httpStatus === 403) {
    return t('message.translate.noPermission', '暂无翻译权限')
  }
  if (typeof httpStatus === 'number' && (httpStatus === 404 || httpStatus === 503 || httpStatus >= 500)) {
    return t('message.translate.serviceUnavailable', '翻译服务未开通，请联系商务经理开通')
  }
  return t('message.translate.failed', '翻译失败，请稍后重试')
}

/** 普通消息复制文本；复合消息额外写入供 rich 还原的有序 HTML 数据 */
async function handleCopyMessage(message: UiMessage) {
  const multiBodyData = message.type === MESSAGE_TYPE.MULTI_BODY
    ? createMultiBodyClipboardData(message)
    : null
  const text = message.type === MESSAGE_TYPE.TEXT
    ? (message.body as TextMessageBody).content || ''
    : multiBodyData?.text || ''
  if (!text) {
    showToast(t('message.copyFailed') ?? '复制失败', 'error')
    return
  }
  if (!isClipboardSupported.value) {
    showToast(t('message.copyFailed') ?? '复制失败', 'error')
    return
  }
  try {
    if (multiBodyData?.html && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([multiBodyData.html], { type: 'text/html' }),
        })])
      }
      catch {
        await copyToClipboard(text)
      }
    }
    else {
      await copyToClipboard(text)
    }
    showToast(t('message.copySuccess') ?? '已复制', 'success')
  }
  catch {
    showToast(t('message.copyFailed') ?? '复制失败', 'error')
  }
}

/** 下载文件消息附件 */
async function handleDownloadMessage(message: UiMessage) {
  if (message.type !== MESSAGE_TYPE.FILE)
    return
  const body = message.body as FileMessageBody
  const url = body.url
  const filename = body.filename || t('message.file', 'file')
  if (!url) {
    showToast(t('message.download.failed', '下载失败'), 'error')
    return
  }

  const env = detectEnvironment()
  const ctx = { url, filename, env }

  if (await runDownloadHandler(ctx))
    return

  try {
    await downloadFile({
      ...ctx,
      blockedEnvironments: getBlockedEnvironments(),
      onSuccess: () => {
        showToast(t('message.download.success', '下载成功'), 'success')
      },
      onError: (err) => {
        if (isDownloadBlockedError(err)) {
          resolveBlocked({ url, filename, env })
        }
        else {
          showToast(t('message.download.failed', '下载失败'), 'error')
        }
      },
    })
  }
  catch {
    // 错误已在 onError 回调中处理，此处静默捕获避免未处理的 Promise rejection
  }
}

/** 处理重新编辑 */
function onReedit(message: UiMessage) {
  emit('reedit', message)
}

/** 处理重发失败消息 */
async function onResend(message: UiMessage) {
  try {
    await resendMessage(message)
  }
  catch (e: unknown) {
    // 媒体消息重发需要原始 File，composable 层抛标识错误 → 专属提示
    if ((e as Error)?.message === 'MEDIA_RESEND_UNSUPPORTED') {
      showToast(t('message.resendMediaUnsupported'), 'warning')
      return
    }
    logger.warn('[MessageList] resend failed:', formatSdkError(e))
    showToast(resolveSdkErrorMessage(e, 'message.resend.failed', t), 'error')
  }
}

/** 处理群已读点击 */
async function onGroupReadClick(msgId: string, groupId: string) {
  if (!msgId || groupReadDetailGroupId.value !== groupId)
    return
  const request = ++groupReadDetailRequest
  const isCurrentRequest = () => request === groupReadDetailRequest && groupReadDetailGroupId.value === groupId
  try {
    // 优先使用 store 缓存，避免重复翻页拉取；缓存为空时一次性拉取全部已读成员
    let readUsers = stores.message.getGroupMessageReadUsers(groupId, msgId)
    if (readUsers.length === 0) {
      const result = await fetchGroupReadDetail(msgId, groupId)
      if (!isCurrentRequest())
        return
      readUsers = [...new Set(
        (result?.users || [])
          // typeof 守卫：adapter 异常返回非字符串 userId 时丢弃，避免污染 Avatar/userInfo 链路
          .map(u => u.userId)
          .filter((id): id is string => typeof id === 'string' && !!id),
      )]
      stores.message.setGroupMessageReadUsers(groupId, msgId, readUsers)
      // 用服务端权威 count 更新消息已读数，补齐离线消息/多端同步等场景下气泡数字缺失
      if (result && result.count > 0) {
        stores.message.updateMessageById(msgId, { groupReadCount: result.count })
      }
    }
    // SDK 返回 users 为已读用户列表，每个 GroupMessageReadUser 包含 userId；
    // 多端登录时同一账号会重复上报已读（每个设备一条记录），必须按 userId 去重后再展示，
    // 否则已读列表与已读计数会把设备数当成人数（记作不同人已读）。
    // 未读列表 = 群成员 − 已读 − 消息发送者；成员优先取 store 缓存，缺失时拉取一页
    let members = stores.group.getGroupMembers(groupId)
    if (members.length === 0 && !isTerminalGroupConversation(groupId, stores)) {
      try {
        await fetchGroupMembers(groupId)
        members = stores.group.getGroupMembers(groupId)
      }
      catch (e) {
        logger.warn('[MessageList] fetchGroupMembers for unread list failed:', formatSdkError(e))
      }
    }
    if (!isCurrentRequest())
      return
    const readSet = new Set(readUsers)
    const senderId = messages.value.find(m => (m.msgServerId || m.msgLocalId) === msgId)?.from
    // 成员列表同样按 userId 去重，避免异常数据导致未读列表重复展示
    const memberIds = [...new Set(
      members
        .map(m => m.userId)
        .filter((id): id is string => !!id),
    )]
    modalReadList.value = readUsers
    modalUnreadList.value = memberIds.filter(id => !readSet.has(id) && id !== senderId)
    showGroupReadModal.value = true
  }
  catch (e) {
    logger.warn('[MessageList] fetchGroupReadDetail failed:', formatSdkError(e))
  }
}

/** 处理多选切换 */
function onToggleSelect(msgId: string) {
  if (isMultiSelectMode.value) {
    toggleMessageSelection(msgId)
  }
}

/** 是否需要显示时间分割线 */
function shouldShowTimeDivider(current: UiMessage, previous: UiMessage | null): boolean {
  if (!previous)
    return true
  return current.timestamp - previous.timestamp > groupInterval.value
}

/** 格式化时间分割线：今天只显示时间，昨天/前天显示语义化文案，其余显示日期+时间 */
function formatDividerTime(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const timeStr = `${hours}:${minutes}`

  // 使用本地零点的 Date 对象计算自然日差，避免跨时区/夏令时误差
  const nowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const targetDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffDays = Math.round((nowDate.getTime() - targetDate.getTime()) / (24 * 60 * 60 * 1000))

  if (diffDays === 0)
    return timeStr
  if (diffDays === 1)
    return `${t('time.yesterday')} ${timeStr}`
  if (diffDays === 2)
    return `${t('time.beforeYesterday')} ${timeStr}`

  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const isSameYear = date.getFullYear() === now.getFullYear()
  const dateStr = isSameYear ? `${month}-${day}` : `${date.getFullYear()}-${month}-${day}`
  return `${dateStr} ${timeStr}`
}

/**
 * 历史加载状态（作为列表首项随消息流滚动）：'loading' 加载中 / 'failed' 失败可重试 / 'no-more' 没有更多；空串不显示。
 * 下拉刷新模式下加载中由下拉指示器呈现，首项不再重复显示 loading。
 */
const historyTipState = computed<'loading' | 'failed' | 'no-more' | ''>(() => {
  if (!enableLoadHistory.value || messages.value.length === 0)
    return ''
  if (historyLoadFailed.value)
    return 'failed'
  if (loadingHistory.value)
    return showLoadMoreHistory.value ? '' : 'loading'
  if (!hasMoreHistory.value)
    return 'no-more'
  return ''
})

/**
 * 消息渲染身份：优先本地 ID（发送前生成、replaceWithSent 后保持不变），
 * 无本地 ID（历史/接收消息）再用服务端 ID。
 * 保证乐观插入的 sending 消息在发送成功被整体替换后 :key 不翻转，
 * 避免整条气泡子树（含已加载的 <img>）被销毁重建造成闪烁。
 */
function messageIdentity(msg: UiMessage): string {
  return msg.msgLocalId || msg.msgServerId
}

/** 带时间分割线的消息列表 */
const messagesWithDividers = computed(() => {
  const result: Array<{ key: string, type: 'message' | 'divider' | 'history-tip', data: UiMessage | string | null, index: number }> = []
  if (historyTipState.value) {
    result.push({ key: '__history-tip__', type: 'history-tip', data: null, index: -1 })
  }
  let lastMsg: UiMessage | null = null
  messages.value.forEach((msg, index) => {
    if (shouldShowTimeDivider(msg, lastMsg)) {
      result.push({ key: `divider-${msg.timestamp}`, type: 'divider', data: formatDividerTime(msg.timestamp), index: -1 })
    }
    result.push({ key: messageIdentity(msg), type: 'message', data: msg, index })
    lastMsg = msg
  })
  return result
})

async function restoreModeSwitchAnchor(
  anchor: VisibleMessageAnchor,
  useVirtual: boolean,
  generation: number,
) {
  await nextTick()
  if (generation !== modeSwitchGeneration)
    return
  if (useVirtual) {
    const itemIndex = messagesWithDividers.value.findIndex((item) => {
      if (item.type !== 'message')
        return false
      const message = item.data as UiMessage
      return (message.msgServerId || message.msgLocalId) === anchor.messageId
    })
    if (itemIndex < 0)
      return
    virtualListRef.value?.scrollToIndex(itemIndex)
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    if (useVirtual) {
      await nextTick()
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    }
    if (generation !== modeSwitchGeneration)
      return
    const container = useVirtual ? getVirtualScrollContainer() : listRef.value
    if (container && restoreVisibleMessageAnchor(container, anchor))
      return
  }
}

const slots = useSlots()
/** 透传给气泡包装器的类型级插槽名（排除列表级插槽 history-tip，避免透传到每条消息气泡） */
const bubbleSlotNames = computed(() => Object.keys(slots).filter(name => name !== 'history-tip'))

/**
 * 单聊最新一条己方已读消息的 key（与列表 :key 同源 messageIdentity）。
 * 供气泡包装器实现「连续已读只在最新一条展示已读 icon」（readIconDisplay: 'latest'）。
 */
const latestReadSelfMsgKey = computed(() => {
  if (currentConversation.value?.type !== CONVERSATION_TYPE.SINGLECHAT)
    return ''
  for (let i = messages.value.length - 1; i >= 0; i--) {
    const msg = messages.value[i]
    if (msg.isSelf && msg.status === MESSAGE_STATUS.READ)
      return messageIdentity(msg)
  }
  return ''
})

/** 闪烁高亮计时器，避免连续点击多个计时器堆积 */
let highlightTimer: ReturnType<typeof setTimeout> | null = null

/** 卸载兜底：清除未触发的高亮计时器 */
onUnmounted(() => {
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
})

async function scrollToRenderedMessage(targetMsgID: string, useVirtual: boolean, block: ScrollLogicalPosition) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await nextTick()
    if (useVirtual) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    }
    const root = useVirtual
      ? (virtualListRef.value as unknown as { listRef?: HTMLElement } | undefined)?.listRef
      : listRef.value
    const el = root?.querySelector<HTMLElement>(`[data-msg-id="${targetMsgID}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block })
      return
    }
  }
}

/** 定位并闪烁原消息；优先匹配 msgServerId，其次 msgLocalId；未找到返回 false */
function locateAndFlash(targetMsgID: string, block: ScrollLogicalPosition = 'center'): boolean {
  if (!targetMsgID)
    return false
  const targetIndex = messages.value.findIndex(m => m.msgServerId === targetMsgID || m.msgLocalId === targetMsgID)
  if (targetIndex === -1)
    return false
  // 虚拟列表：先通过索引滚动使原消息被渲染，再在下一帧查找 DOM 平滑滚动到指定位置
  const useVirtual = enableVirtual.value
  if (useVirtual) {
    // 虚拟列表中消息项位于 messagesWithDividers，需定位到包含该消息的项索引
    const targetMsg = messages.value[targetIndex]
    const itemIndex = messagesWithDividers.value.findIndex(
      it => it.type === 'message'
        && ((it.data as UiMessage).msgServerId === targetMsg.msgServerId
          || (it.data as UiMessage).msgLocalId === targetMsg.msgLocalId),
    )
    if (itemIndex !== -1)
      virtualListRef.value?.scrollToIndex(itemIndex)
  }
  void scrollToRenderedMessage(targetMsgID, useVirtual, block)
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
  // 先清空再在下一帧重设：重复定位同一消息时强制移除/重加高亮类，让 CSS 动画重新触发
  setHighlight('')
  nextTick(() => {
    setHighlight(targetMsgID)
    // 与 message-bubble-wrapper 的高亮动画总时长（2.8s）对齐，动画结束后清除高亮态
    highlightTimer = setTimeout(() => {
      setHighlight('')
      highlightTimer = null
    }, 3000)
  })
  return true
}

/** watch 消息定位请求 */
watch(locateRequest, (req) => {
  if (!req)
    return
  const ok = locateAndFlash(req.msgID, req.block)
  if (!ok) {
    showToast(t('message.quote.notFound') ?? '原消息已删除或未加载', 'warning')
  }
})
</script>

<template>
  <div ref="messageListRef" class="message-list" :class="{ 'message-list--bubble-plain': messageListConfig?.bubbleStyle === 'plain' }">
    <!-- H5 下拉刷新指示器 -->
    <div
      v-if="historyMode === 'pull-down' && enableLoadHistory"
      class="message-list__pull-indicator"
      :class="{ 'is-pulling': isPulling }"
      :style="{ height: `${pullDistance}px` }"
    >
      <span v-if="isRefreshing">{{ t('conversation.loadingMore') }}</span>
      <span v-else-if="isPulling">{{ t('conversation.pullRefresh') }}</span>
    </div>

    <!-- 虚拟滚动模式 -->
    <MessageVirtualList
      v-if="enableVirtual"
      ref="virtualListRef"
      :items="messagesWithDividers"
      key-field="key"
      :estimate-height="80"
      :gap="messageGap ?? themedMessageGap"
      :padding="messagePadding ?? themedMessagePadding"
      @reach-top="loadMoreHistory"
      @reach-bottom="onVirtualReachBottom"
      @scroll="onVirtualScroll"
    >
      <template #default="{ item }">
        <!-- 历史加载状态（列表首项，随消息流滚动；可通过 #history-tip 插槽接管） -->
        <div v-if="item.type === 'history-tip'" class="message-list__history-tip">
          <slot name="history-tip" :state="historyTipState" :retry="retryLoadHistory">
            <span v-if="historyTipState === 'loading'">{{ t('conversation.loadingMore') }}</span>
            <span v-else-if="historyTipState === 'failed'" class="message-list__history-retry" @click="retryLoadHistory">
              {{ t('conversation.loadHistoryFailed', '加载失败，点击重试') }}
            </span>
            <span v-else class="message-list__history-tip-chip">{{ t('conversation.noMoreHistory', '没有更多历史消息') }}</span>
          </slot>
        </div>
        <!-- 时间分割线 -->
        <div v-else-if="item.type === 'divider'" class="message-list__divider">
          <span>{{ item.data }}</span>
        </div>
        <!-- 消息气泡 -->
        <MessageBubbleWrapper
          v-else
          :message="item.data as UiMessage"
          :config="messageListConfig"
          :action-config="config?.messageAction"
          :group-read-receipt-config="config?.groupReadReceipt"
          :is-multi-select-mode="isMultiSelectMode"
          :is-selected="isMessageSelected((item.data as UiMessage).msgServerId || (item.data as UiMessage).msgLocalId)"
          :is-latest-read-self="messageIdentity(item.data as UiMessage) === latestReadSelfMsgKey"
          @toggle-select="onToggleSelect"
          @action="onMessageAction"
          @group-read-click="onGroupReadClick"
          @reedit="onReedit"
          @resend="onResend"
          @mention-click="emit('mention-click', $event)"
          @location-click="emit('location-click', $event, item.data as UiMessage)"
          @custom-message-action="(action, payload) => emit('custom-message-action', action, payload, item.data as UiMessage)"
          @avatar-view-profile="(userId, anchor) => emit('avatar-view-profile', userId, anchor)"
          @avatar-click="(userId, anchor) => emit('avatar-click', userId, anchor)"
          @avatar-mention="emit('avatar-mention', $event)"
        >
          <!-- 透传消息类型级插槽到气泡包装器（排除列表级 history-tip） -->
          <template
            v-for="name in bubbleSlotNames"
            :key="name"
            #[name]="slotProps"
          >
            <slot :name="name" v-bind="slotProps" />
          </template>
        </MessageBubbleWrapper>
      </template>
    </MessageVirtualList>

    <!-- 普通滚动模式 -->
    <div
      v-else
      ref="listRef"
      class="message-list__scroll"
      :style="nativeScrollStyle"
      @scroll="onNativeScroll"
    >
      <!-- 内容层：尺寸即列表内容高度，ResizeObserver 观测它以补偿媒体加载导致的高度变化 -->
      <div
        ref="contentRef"
        class="message-list__content"
        :style="nativeContentStyle"
      >
        <div v-if="showLoadMoreHistory" class="message-list__load-more-container">
          <button
            type="button"
            class="message-list__load-more"
            :disabled="loadingHistory"
            @click="loadMoreHistory"
          >
            {{ loadingHistory && !isRefreshing ? t('conversation.loadingMore') : t('conversation.loadMoreHistory') }}
          </button>
        </div>
        <div
          v-for="item in messagesWithDividers"
          :key="item.key"
          class="message-list__item"
        >
          <!-- 历史加载状态（列表首项，随消息流滚动；可通过 #history-tip 插槽接管） -->
          <div v-if="item.type === 'history-tip'" class="message-list__history-tip">
            <slot name="history-tip" :state="historyTipState" :retry="retryLoadHistory">
              <span v-if="historyTipState === 'loading'">{{ t('conversation.loadingMore') }}</span>
              <span v-else-if="historyTipState === 'failed'" class="message-list__history-retry" @click="retryLoadHistory">
                {{ t('conversation.loadHistoryFailed', '加载失败，点击重试') }}
              </span>
              <span v-else class="message-list__history-tip-chip">{{ t('conversation.noMoreHistory', '没有更多历史消息') }}</span>
            </slot>
          </div>
          <!-- 时间分割线 -->
          <div v-else-if="item.type === 'divider'" class="message-list__divider">
            <span>{{ item.data }}</span>
          </div>
          <!-- 消息气泡 -->
          <MessageBubbleWrapper
            v-else
            :message="item.data as UiMessage"
            :config="messageListConfig"
            :action-config="config?.messageAction"
            :group-read-receipt-config="config?.groupReadReceipt"
            :is-multi-select-mode="isMultiSelectMode"
            :is-selected="isMessageSelected((item.data as UiMessage).msgServerId || (item.data as UiMessage).msgLocalId)"
            :is-latest-read-self="messageIdentity(item.data as UiMessage) === latestReadSelfMsgKey"
            @toggle-select="onToggleSelect"
            @action="onMessageAction"
            @group-read-click="onGroupReadClick"
            @reedit="onReedit"
            @resend="onResend"
            @mention-click="emit('mention-click', $event)"
            @location-click="emit('location-click', $event, item.data as UiMessage)"
            @custom-message-action="(action, payload) => emit('custom-message-action', action, payload, item.data as UiMessage)"
            @avatar-view-profile="(userId, anchor) => emit('avatar-view-profile', userId, anchor)"
            @avatar-click="(userId, anchor) => emit('avatar-click', userId, anchor)"
            @avatar-mention="emit('avatar-mention', $event)"
          >
            <!-- 透传消息类型级插槽到气泡包装器（排除列表级 history-tip） -->
            <template
              v-for="name in bubbleSlotNames"
              :key="name"
              #[name]="slotProps"
            >
              <slot :name="name" v-bind="slotProps" />
            </template>
          </MessageBubbleWrapper>
        </div>
      </div>
    </div>

    <!-- 新消息提示 -->
    <div
      v-if="unreadNewCount > 0"
      class="message-list__new-tip"
      @click="onNewMessageTipClick"
    >
      <span>{{ unreadNewCount }} 条新消息</span>
      <Icon name="arrow/down" :size="12" class="message-list__new-tip-arrow" />
    </div>

    <!-- 群已读详情弹窗 -->
    <GroupReadReceiptModal
      v-model:show="showGroupReadModal"
      :read-list="modalReadList"
      :unread-list="modalUnreadList"
    />

    <!-- 删除确认弹窗 -->
    <Modal
      v-model:show="showDeleteConfirm"
      :title="t('message.action.delete')"
      :width="719"
      type="warning"
      :confirm-text="t('button.confirm')"
      :cancel-text="t('button.cancel')"
      @confirm="onConfirmDeleteMessage"
      @cancel="pendingDeleteMessage = null"
    >
      {{ t('message.delete.confirm') }}
    </Modal>
  </div>
</template>

<style scoped>
.message-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}

/* 中性气泡 plain 模式：对方气泡去底色、仅保留文字（容器根作用域覆写变量，组件级变体范式）；
   chip 同步去底，保持与去底色风格一致 */
.message-list--bubble-plain {
  --uikit-bubble-bg-other: transparent;
  --uikit-message-chip-bg: transparent;
}

.message-list__scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  /* 阻止触顶下拉冒泡成浏览器原生刷新/橡皮筋（与自定义下拉刷新共存） */
  overscroll-behavior-y: contain;
  display: flex;
  flex-direction: column;
  -webkit-overflow-scrolling: touch;
}

.message-list__item {
  display: flex;
  flex-direction: column;
}

/* 内容层：承载 gap（原在滚动容器上），供 ResizeObserver 观测内容高度变化 */
.message-list__content {
  display: flex;
  flex-direction: column;
}

.message-list__divider {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 0;
}

.message-list__divider span {
  padding: 2px 8px;
  border-radius: var(--uikit-components-radius, 8px);
  /* 时间分割线 chip：气泡底（默认跟随 --uikit-message-chip-bg，可由 themeStore.messageChipBg 一键关闭） */
  background-color: var(--uikit-message-chip-bg, var(--uikit-bubble-bg-other, #E4E6E7));
  color: var(--uikit-text-secondary, #5E686E);
  font-size: var(--uikit-font-size-11);
  line-height: 16px;
}

/* 下拉刷新指示器 */
.message-list__pull-indicator {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  transition: height var(--uikit-anim-duration) var(--uikit-anim-easing);
  color: var(--uikit-text-secondary);
  font-size: var(--uikit-font-size-12);
}

.message-list__pull-indicator.is-pulling {
  transition: none;
}

/* 历史加载状态提示：作为列表首项随消息流滚动，仅上翻到顶/下拉到底时可见 */
.message-list__history-tip {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  color: var(--uikit-text-secondary);
  font-size: var(--uikit-font-size-12);
}

.message-list__load-more-container {
  display: flex;
  justify-content: center;
  padding: var(--uikit-spacing-3);
}

.message-list__load-more {
  position: relative;
  padding: 0 var(--uikit-spacing-1);
  border: none;
  background: transparent;
  color: var(--uikit-text-secondary);
  font-family: inherit;
  font-size: var(--uikit-font-size-12);
  line-height: 20px;
  cursor: pointer;
}

.message-list__load-more::after {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--uikit-spacing-3)) calc(-1 * var(--uikit-spacing-2));
}

.message-list__load-more:focus-visible {
  outline: 2px solid var(--uikit-primary-color);
  outline-offset: 2px;
}

.message-list__load-more:disabled {
  cursor: default;
  opacity: 0.6;
}

@media (hover: hover) {
  .message-list__load-more:hover:not(:disabled) {
    color: var(--uikit-primary-color);
  }
}

/* 历史加载失败重试入口 */
.message-list__history-retry {
  color: var(--uikit-primary-color);
  cursor: pointer;
}

/* 「没有更多历史消息」chip：与时间分割线同规格（气泡底 + 圆角胶囊） */
.message-list__history-tip-chip {
  padding: 2px 8px;
  border-radius: var(--uikit-components-radius, 8px);
  background-color: var(--uikit-message-chip-bg, var(--uikit-bubble-bg-other, #E4E6E7));
  color: var(--uikit-text-secondary, #5E686E);
  font-size: var(--uikit-font-size-11);
  line-height: 16px;
}

/* 新消息提示 */
.message-list__new-tip {
  position: absolute;
  bottom: calc(16px + var(--uikit-safe-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 16px;
  border-radius: 20px;
  background-color: var(--uikit-primary-color);
  color: var(--uikit-text-inverse);
  font-size: var(--uikit-font-size-12);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  transition:
    transform var(--uikit-anim-duration) var(--uikit-anim-easing),
    opacity var(--uikit-anim-duration) var(--uikit-anim-easing);
  z-index: 10;
}

@media (hover: hover) {
  .message-list__new-tip:hover {
    transform: translateX(-50%) translateY(-2px);
  }
}

.message-list__new-tip-arrow {
  display: inline-flex;
  flex-shrink: 0;
}
</style>
