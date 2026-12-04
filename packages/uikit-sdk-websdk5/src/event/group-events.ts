import type {
  GroupAdminAddedEventPayload,
  GroupAdminRemovedEventPayload,
  GroupAllMemberMuteStateChangedEventPayload,
  GroupAllowListAddedEventPayload,
  GroupAllowListRemovedEventPayload,
  GroupAnnouncementChangedEventPayload,
  GroupAutoAcceptInvitationEventPayload,
  GroupDestroyedEventPayload,
  GroupDisabledChangedEventPayload,
  GroupEventHandlerMap,
  GroupInfoChangedEventPayload,
  GroupInvitationReceivedEventPayload,
  GroupMembersExitedEventPayload,
  GroupMembersJoinedEventPayload,
  GroupMuteListAddedEventPayload,
  GroupMuteListRemovedEventPayload,
  GroupOwnerChangedEventPayload,
  GroupRequestToJoinAcceptedEventPayload,
  GroupRequestToJoinDeclinedEventPayload,
  GroupRequestToJoinReceivedEventPayload,
  GroupSharedFileAddedEventPayload,
  GroupSharedFileDeletedEventPayload,
  GroupUserRemovedEventPayload,
  MultiDeviceEvent,
  UserInfo,
} from 'easemob-websdk'
import { CONVERSATION_TYPE, GROUP_CONVERSATION_STATUS, GROUP_MEMBER_ROLE, NOTICE_EVENT_TYPE, createLogger } from '@easemob-community/uikit-sdk-contract'
import type { UiContactInvite, UiGroup } from '@easemob-community/uikit-sdk-contract'
import { toUiGroup } from '../adapter/group-adapter'
import { getEventHandlerDeps } from './deps'
import type { EventStores } from './types'

const groupLog = createLogger('UIKit:GroupEvents')

function toUiGroupInvite(payload: GroupInvitationReceivedEventPayload | GroupAutoAcceptInvitationEventPayload, status: UiContactInvite['status'] = 'pending'): UiContactInvite {
  const groupId = payload.groupId
  const inviter = 'inviter' in payload ? payload.inviter : undefined
  const groupName = 'groupName' in payload ? payload.groupName : undefined
  return {
    id: groupId,
    type: 'group',
    groupId,
    groupName,
    inviterId: inviter?.userId,
    inviterName: inviter?.nickname,
    reason: 'reason' in payload ? payload.reason : undefined,
    status,
    timestamp: Date.now(),
  }
}

/** 解析成员变动通知中的展示名：单成员直接展示，多成员取首位非当前用户并带总数 */
function formatMemberNotice(
  members: ReadonlyArray<UserInfo>,
  currentUserId: string,
  singleKey: string,
  multipleKey: string,
): string {
  const { t, resolveNoticeUserName } = getEventHandlerDeps()
  if (members.length === 0)
    return ''
  const first = members[0]
  if (members.length === 1) {
    const name = first.userId === currentUserId ? t('chat.notice.you') : resolveNoticeUserName(first)
    return t(singleKey).replace('{name}', name)
  }
  const nonSelf = members.find(m => m.userId !== currentUserId)
  const name = nonSelf ? resolveNoticeUserName(nonSelf) : resolveNoticeUserName(first)
  return t(multipleKey).replace('{name}', name).replace('{count}', String(members.length))
}

/** 成员变动通知的结构化参数：展示名 + 数量 + 成员 ID 列表（供自定义文案/过滤使用） */
function buildMemberNoticeParams(
  members: ReadonlyArray<UserInfo>,
  currentUserId: string,
): Record<string, string | number | boolean> {
  const { t, resolveNoticeUserName } = getEventHandlerDeps()
  const nonSelf = members.find(m => m.userId !== currentUserId) ?? members[0]
  const name = nonSelf?.userId === currentUserId ? t('chat.notice.you') : resolveNoticeUserName(nonSelf)
  return {
    name,
    count: members.length,
    userIds: members.map(m => m.userId).join(','),
  }
}

/** 创建 GroupManager 事件处理器。 */
export function createGroupHandlers(stores: EventStores): GroupEventHandlerMap {
  const { t, insertChatNotice, buildAnnouncementNoticeText, resolveNoticeUserName } = getEventHandlerDeps()

  function isJoinedGroup(groupId: string): boolean {
    return stores.group.groupList.some(g => g.groupId === groupId)
  }

  return {
    onInvitationReceived: (payload) => {
      groupLog.info('onInvitationReceived raw payload', payload)
      const invite = toUiGroupInvite(payload, isJoinedGroup(payload.groupId) ? 'accepted' : 'pending')
      stores.contact.addInvite(invite)
    },
    onInvitationAccepted: (payload) => {
      groupLog.info('onInvitationAccepted raw payload', payload)
      stores.contact.updateInviteStatus(payload.groupId, 'accepted')
    },
    onInvitationDeclined: (payload) => {
      groupLog.info('onInvitationDeclined raw payload', payload)
      stores.contact.updateInviteStatus(payload.groupId, 'declined')
    },
    onAutoAcceptInvitationFromGroup: (payload) => {
      groupLog.info('onAutoAcceptInvitationFromGroup raw payload', payload)
      stores.conversation.clearGroupConversationLifecycle(payload.groupId)
      if (!stores.group.getGroupById(payload.groupId))
        stores.group.addGroup({ groupId: payload.groupId, groupName: 'groupName' in payload && typeof payload.groupName === 'string' ? payload.groupName : undefined })
      stores.contact.addInvite(toUiGroupInvite(payload, 'accepted'))
    },
    onMembersJoined: (payload: GroupMembersJoinedEventPayload) => {
      groupLog.info('onMembersJoined raw payload', payload)
      const members = payload.members || []
      const currentUser = stores.client.currentUser
      const isSelfJoining = members.some(m => m.userId === currentUser)
      if (isSelfJoining) {
        stores.conversation.clearGroupConversationLifecycle(payload.groupId)
        if (stores.contact.getInvite(payload.groupId)) {
          stores.contact.updateInviteStatus(payload.groupId, 'accepted')
        }
        if (!stores.group.getGroupById(payload.groupId)) {
          stores.group.addGroup({ groupId: payload.groupId, groupName: payload.groupName })
        }
      }
      const preCounted = stores.group.consumePreCountedMembers?.(
        payload.groupId,
        members.map(member => member.userId),
      ) ?? 0
      const increment = members.length - preCounted
      if (increment > 0)
        stores.group.incrementMemberCount(payload.groupId, increment)
      // 插入系统通知到群聊（结构化上下文：自定义文案/过滤/禁用统一走管线）
      const noticeText = formatMemberNotice(
        members,
        currentUser || '',
        'chat.notice.memberJoined',
        'chat.notice.memberJoinedMultiple',
      )
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.MEMBER_JOINED,
        params: buildMemberNoticeParams(members, currentUser || ''),
        defaultText: noticeText,
      })
    },
    onMembersExited: (payload: GroupMembersExitedEventPayload) => {
      const members = payload.members || []
      groupLog.info('onMembersExited raw payload', payload)
      stores.group.consumePreCountedMembers?.(payload.groupId, members.map(member => member.userId))
      stores.group.decrementMemberCount(payload.groupId, members.length)
      // 插入系统通知到群聊
      const noticeText = formatMemberNotice(
        members,
        stores.client.currentUser || '',
        'chat.notice.memberExited',
        'chat.notice.memberExitedMultiple',
      )
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.MEMBER_EXITED,
        params: buildMemberNoticeParams(members, stores.client.currentUser || ''),
        defaultText: noticeText,
      })
    },
    onGroupInfoChanged: (payload: GroupInfoChangedEventPayload) => {
      groupLog.info('onGroupInfoChanged raw payload', payload)
      // 兼容两种载荷结构：SDK 5.0.0 为 { groupId, groupInfo: GroupDetail }，旧版本字段在顶层
      const info: any = (payload as any).groupInfo ?? payload
      const newName: string | undefined = info.name ?? info.groupName
      const prevGroup = stores.group.getGroupById(payload.groupId)
      const groupPatch = toUiGroup({
        ...info,
        groupId: payload.groupId,
        name: newName,
        avatarUrl: info.avatarUrl ?? info.avatar,
      })
      const isFullDetail = Boolean((payload as any).groupInfo)
      const normalizedPatch = isFullDetail
        ? groupPatch
        : Object.fromEntries(Object.entries(groupPatch).filter(([, value]) => value !== undefined)) as Partial<UiGroup>
      stores.group.updateGroup(payload.groupId, normalizedPatch)
      // 仅群名称实际变更时插入系统通知（描述/头像变更不提示，避免刷屏）
      if (newName && prevGroup?.groupName && newName !== prevGroup.groupName) {
        insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
          eventType: NOTICE_EVENT_TYPE.GROUP_NAME_CHANGED,
          params: { name: newName },
          defaultText: t('chat.notice.groupNameChanged').replace('{name}', newName),
        })
        // 同步会话名称：会话列表/聊天头部/详情抽屉均展示 conversation.name，
        // 否则需刷新（重新同步会话）才能看到新群名
        stores.conversation.updateConversation(payload.groupId, { name: newName })
      }
      // 同步会话头像：载荷携带头像时回写 conversation.avatar（对齐上方群名同步），
      // 否则会话列表/聊天头部需刷新才能看到新头像
      const newAvatar: string | undefined = info.avatarUrl ?? info.avatar
      if (newAvatar)
        stores.conversation.updateConversation(payload.groupId, { avatar: newAvatar })
    },
    onOwnerChanged: (payload: GroupOwnerChangedEventPayload) => {
      groupLog.info('onOwnerChanged raw payload', payload)
      const prevOwnerId = stores.group.getGroupById(payload.groupId)?.owner
      const pendingNewOwner = stores.group.getPendingOwnerTransfer?.(payload.groupId)
      const newOwnerId = pendingNewOwner || payload.newOwner?.userId || ''
      const patch: Partial<UiGroup> = { owner: newOwnerId }
      const currentUser = stores.client.currentUser || ''
      if (currentUser) {
        if (currentUser === newOwnerId)
          patch.role = GROUP_MEMBER_ROLE.OWNER
        else if (currentUser === prevOwnerId)
          patch.role = GROUP_MEMBER_ROLE.MEMBER
      }
      stores.group.updateGroup(payload.groupId, patch)
      if (newOwnerId)
        stores.group.updateGroupMemberRole(payload.groupId, newOwnerId, GROUP_MEMBER_ROLE.OWNER)
      // 旧群主降级为普通成员，避免视图权限残留
      if (prevOwnerId && prevOwnerId !== newOwnerId)
        stores.group.updateGroupMemberRole(payload.groupId, prevOwnerId, GROUP_MEMBER_ROLE.MEMBER)
      if (pendingNewOwner)
        stores.group.clearPendingOwnerTransfer?.(payload.groupId)
      // 插入系统通知到群聊
      const name = newOwnerId === currentUser ? t('chat.notice.you') : resolveNoticeUserName(payload.newOwner)
      const noticeText = t('chat.notice.ownerChanged').replace('{name}', name)
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.OWNER_CHANGED,
        params: { name, ownerId: newOwnerId },
        defaultText: noticeText,
      })
    },
    onAdminAdded: (payload: GroupAdminAddedEventPayload) => {
      groupLog.info('onAdminAdded raw payload', payload)
      const userId = payload.administrator?.userId
      if (userId)
        stores.group.updateGroupMemberRole(payload.groupId, userId, GROUP_MEMBER_ROLE.ADMIN)
      // 插入系统通知到群聊
      const currentUser = stores.client.currentUser || ''
      const name = userId === currentUser ? t('chat.notice.you') : resolveNoticeUserName(payload.administrator)
      const noticeText = t('chat.notice.adminAdded').replace('{name}', name)
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.ADMIN_ADDED,
        params: { name, userId: userId || '' },
        defaultText: noticeText,
      })
    },
    onAdminRemoved: (payload: GroupAdminRemovedEventPayload) => {
      groupLog.info('onAdminRemoved raw payload', payload)
      const userId = payload.administrator?.userId
      if (userId)
        stores.group.updateGroupMemberRole(payload.groupId, userId, GROUP_MEMBER_ROLE.MEMBER)
      // 插入系统通知到群聊
      const currentUser = stores.client.currentUser || ''
      const name = userId === currentUser ? t('chat.notice.you') : resolveNoticeUserName(payload.administrator)
      const noticeText = t('chat.notice.adminRemoved').replace('{name}', name)
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.ADMIN_REMOVED,
        params: { name, userId: userId || '' },
        defaultText: noticeText,
      })
    },
    onUserRemoved: (payload: GroupUserRemovedEventPayload) => {
      groupLog.info('onUserRemoved raw payload', payload)
      // SDK 5.0.0 起 onUserRemoved 仅携带 groupId/groupName，不携带被移出者 ID。
      // 该事件只会下发给被移出的当前登录用户，因此可判定为当前用户被移出。
      const name = t('chat.notice.you')
      stores.group.removeGroup(payload.groupId)
      // 自己被移出群：保留会话与历史，以持久化终态驱动只读 UI。
      stores.conversation.setGroupConversationLifecycle(payload.groupId, GROUP_CONVERSATION_STATUS.REMOVED, 'event')
      // 插入系统通知到群聊
      const noticeText = t('chat.notice.userRemoved').replace('{name}', name)
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.USER_REMOVED,
        params: { name },
        defaultText: noticeText,
      })
    },
    onGroupDestroyed: (payload: GroupDestroyedEventPayload) => {
      groupLog.info('onGroupDestroyed raw payload', payload)
      stores.group.removeGroup(payload.groupId)
      stores.conversation.setGroupConversationLifecycle(payload.groupId, GROUP_CONVERSATION_STATUS.DESTROYED, 'event')
      // 默认保留会话与历史；显式旧配置可恢复 SDK 时代的自动清理行为。
      if (stores.client.client?.deleteConversationOnGroupDestroyed === true) {
        stores.conversation.deleteConversation(payload.groupId)
        stores.message.clearConversationMessages(payload.groupId)
      }
      // 插入系统通知到群聊
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.GROUP_DESTROYED,
        params: {},
        defaultText: t('chat.notice.groupDestroyed'),
      })
    },
    onAnnouncementChanged: (payload: GroupAnnouncementChangedEventPayload) => {
      groupLog.info('onAnnouncementChanged raw payload', payload)
      stores.group.updateGroup(payload.groupId, { announcement: payload.announcement })
      // 同步到独立的公告缓存，保证聊天页顶部 group-announcement-banner 实时刷新
      stores.group.setGroupAnnouncement(payload.groupId, payload.announcement)
      // 插入系统通知到群聊（带上最新公告内容，SDK 事件不回推操作者本人）
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.ANNOUNCEMENT_CHANGED,
        params: { announcement: payload.announcement || '' },
        defaultText: buildAnnouncementNoticeText(payload.announcement),
      })
    },
    onMuteListAdded: (payload: GroupMuteListAddedEventPayload) => {
      groupLog.info('onMuteListAdded raw payload', payload)
      const members = (payload.mutes || []).map((u: any) => ({
        userId: u.userId,
        muteExpire: payload.muteExpire,
      }))
      stores.group.addGroupMuteMembers(payload.groupId, members)
      // 插入系统通知到群聊
      const muteNames = (payload.mutes || []).map((u: any) => u.nickname || u.userId || '')
      const muteNoticeText = muteNames.map(name => t('group.mutelist.muteNotice').replace('{name}', name)).join('、')
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.MUTE_ADDED,
        params: { names: muteNames.join('、'), count: muteNames.length },
        defaultText: muteNoticeText,
      })
    },
    onMuteListRemoved: (payload: GroupMuteListRemovedEventPayload) => {
      groupLog.info('onMuteListRemoved raw payload', payload)
      const userIds = (payload.mutes || []).map((u: any) => u.userId)
      stores.group.removeGroupMuteMembers(payload.groupId, userIds)
      // 插入系统通知到群聊
      const unmuteNames = (payload.mutes || []).map((u: any) => u.nickname || u.userId || '')
      const unmuteNoticeText = unmuteNames.map(name => t('group.mutelist.unmuteNotice').replace('{name}', name)).join('、')
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.MUTE_REMOVED,
        params: { names: unmuteNames.join('、'), count: unmuteNames.length },
        defaultText: unmuteNoticeText,
      })
    },
    onAllMemberMuteStateChanged: (payload: GroupAllMemberMuteStateChangedEventPayload) => {
      groupLog.info('onAllMemberMuteStateChanged raw payload', payload)
      stores.group.updateGroup(payload.groupId, { mute: payload.isMuted })
      // 插入系统通知到群聊
      const muteAllNotice = t(payload.isMuted ? 'group.mutelist.muteAllNotice' : 'group.mutelist.unmuteAllNotice')
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.ALL_MEMBER_MUTE_CHANGED,
        params: { muted: payload.isMuted },
        defaultText: muteAllNotice,
      })
    },
    onAllowListAdded: (payload: GroupAllowListAddedEventPayload) => {
      groupLog.info('onAllowListAdded raw payload', payload)
      const userIds = (payload.allowlist || []).map((u: any) => u.userId)
      stores.group.addGroupAllowlistMembers(payload.groupId, userIds)
      // 插入系统通知到群聊
      const noticeText = formatMemberNotice(
        payload.allowlist || [],
        stores.client.currentUser || '',
        'chat.notice.allowlistAdded',
        'chat.notice.allowlistAddedMultiple',
      )
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.ALLOWLIST_ADDED,
        params: buildMemberNoticeParams(payload.allowlist || [], stores.client.currentUser || ''),
        defaultText: noticeText,
      })
    },
    onAllowListRemoved: (payload: GroupAllowListRemovedEventPayload) => {
      groupLog.info('onAllowListRemoved raw payload', payload)
      const userIds = (payload.allowlist || []).map((u: any) => u.userId)
      stores.group.removeGroupAllowlistMembers(payload.groupId, userIds)
      // 插入系统通知到群聊
      const noticeText = formatMemberNotice(
        payload.allowlist || [],
        stores.client.currentUser || '',
        'chat.notice.allowlistRemoved',
        'chat.notice.allowlistRemovedMultiple',
      )
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.ALLOWLIST_REMOVED,
        params: buildMemberNoticeParams(payload.allowlist || [], stores.client.currentUser || ''),
        defaultText: noticeText,
      })
    },
    onGroupDisabledChanged: (payload: GroupDisabledChangedEventPayload) => {
      groupLog.info('onGroupDisabledChanged raw payload', payload)
      stores.group.updateGroup(payload.groupId, { disabled: payload.disabled })
      // 插入系统通知到群聊
      insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
        eventType: NOTICE_EVENT_TYPE.GROUP_DISABLED_CHANGED,
        params: { disabled: payload.disabled },
        defaultText: t(payload.disabled ? 'chat.notice.groupDisabled' : 'chat.notice.groupEnabled'),
      })
    },
    onSharedFileAdded: (payload: GroupSharedFileAddedEventPayload) => {
      groupLog.info('onSharedFileAdded raw payload', payload)
      if (payload.sharedFile) {
        stores.group.addGroupSharedFile(payload.groupId, payload.sharedFile)
        // 插入系统通知到群聊（带上传者与文件名；操作者本人收不到该事件，由上传处本地插入）
        const uploader = payload.sharedFile.fileOwner
        const name = uploader?.userId === stores.client.currentUser
          ? t('chat.notice.you')
          : resolveNoticeUserName(uploader)
        const noticeText = t('chat.notice.sharedFileAdded')
          .replace('{name}', name || uploader?.userId || '')
          .replace('{fileName}', payload.sharedFile.fileName)
        insertChatNotice(stores, payload.groupId, CONVERSATION_TYPE.GROUPCHAT, {
          eventType: NOTICE_EVENT_TYPE.SHARED_FILE_ADDED,
          params: { name: name || uploader?.userId || '', fileName: payload.sharedFile.fileName },
          defaultText: noticeText,
        })
      }
    },
    onSharedFileDeleted: (payload: GroupSharedFileDeletedEventPayload) => {
      groupLog.info('onSharedFileDeleted raw payload', payload)
      stores.group.removeGroupSharedFile(payload.groupId, payload.fileId)
    },
    onRequestToJoinReceived: (payload: GroupRequestToJoinReceivedEventPayload) => {
      groupLog.info('onRequestToJoinReceived raw payload', payload)
      const list = stores.group.getGroupJoinRequests(payload.groupId)
      stores.group.setGroupJoinRequests(payload.groupId, [
        ...list,
        {
          groupId: payload.groupId,
          groupName: payload.groupName,
          // 扁平化申请人 ID，供 accepted/declined 状态匹配使用
          applicantId: payload.applicant?.userId,
          applicant: payload.applicant,
          reason: payload.reason,
          status: 'pending',
          timestamp: Date.now(),
        },
      ])
    },
    onRequestToJoinAccepted: (payload: GroupRequestToJoinAcceptedEventPayload) => {
      groupLog.info('onRequestToJoinAccepted raw payload', payload)
      stores.conversation.clearGroupConversationLifecycle(payload.groupId)
      if (!stores.group.getGroupById(payload.groupId))
        stores.group.addGroup({ groupId: payload.groupId, groupName: payload.groupName })
      // 该事件载荷只有 accepter（同意申请的管理员），没有申请人字段。
      // 取舍：收到此事件意味着当前登录用户的申请被同意，因此清除本用户
      // 在该群的 pending 申请；其他申请人的记录等待下次拉取刷新。
      const currentUser = stores.client.currentUser
      const list = stores.group.getGroupJoinRequests(payload.groupId)
        .filter(r => !(r.status === 'pending' && (r.applicantId === currentUser || r.applicant?.userId === currentUser)))
      stores.group.setGroupJoinRequests(payload.groupId, list)
    },
    onRequestToJoinDeclined: (payload: GroupRequestToJoinDeclinedEventPayload) => {
      groupLog.info('onRequestToJoinDeclined raw payload', payload)
      stores.group.updateGroupJoinRequest(
        payload.groupId,
        payload.applicant?.userId || '',
        'declined',
      )
    },
  }
}

/**
 * 创建群组多设备事件处理器（事件派发在 chatManager 总线上，由 registry 合并注册）。
 * SDK 对本账号其他设备的 MUC 操作做互斥分流：只派 onMultiDeviceGroup，不派业务事件——
 * 不在此落 store 的话，其他设备的建群/退群/管理操作在本端不可见（要等刷新/重登）。
 *
 * 只处理语义确定的操作；申请/邀请类（GROUP_APPLY* / GROUP_INVITE*）无法区分
 * 「我审批他人」与「我的申请/邀请被处理」，GROUP_BLOCK/UNBLOCK、
 * GROUP_MEMBER_METADATA_CHANGED、GROUP_UPDATED 载荷不含变更详情，
 * 均只记录日志，不做猜测性更新。
 * 事件语义均为「我在其他设备执行的操作」，不插会话内通知（对齐本端操作路径）。
 */
export function createMultiDeviceGroupHandler(stores: EventStores) {
  return (event: Extract<MultiDeviceEvent, { category: 'group' }>) => {
    const { operation, groupId } = event
    const userIds = event.userIds ? [...event.userIds] : []
    groupLog.info('onMultiDeviceGroup', { operation, groupId, userIds, deviceId: event.deviceId })
    if (!groupId)
      return
    switch (operation) {
      case 'GROUP_CREATE':
      case 'GROUP_JOIN':
        stores.conversation.clearGroupConversationLifecycle(groupId)
        // 我在其他设备创建/加入群：群详情不全，先以 groupId/groupName 入列（对齐 onMembersJoined 自助入群路径）
        if (!stores.group.getGroupById(groupId))
          stores.group.addGroup({ groupId, groupName: event.groupName })
        if (stores.contact.getInvite(groupId))
          stores.contact.updateInviteStatus(groupId, 'accepted')
        break
      case 'GROUP_LEAVE':
        stores.group.removeGroup(groupId)
        stores.conversation.setGroupConversationLifecycle(groupId, GROUP_CONVERSATION_STATUS.LEFT, 'event')
        break
      case 'GROUP_DESTROY':
        stores.group.removeGroup(groupId)
        stores.conversation.setGroupConversationLifecycle(groupId, GROUP_CONVERSATION_STATUS.DESTROYED, 'event')
        if (stores.client.client?.deleteConversationOnGroupDestroyed === true) {
          stores.conversation.deleteConversation(groupId)
          stores.message.clearConversationMessages(groupId)
        }
        break
      case 'GROUP_KICK':
        if (userIds.length > 0) {
          stores.group.removeGroupMembers(groupId, userIds)
          stores.group.decrementMemberCount(groupId, userIds.length)
        }
        break
      case 'GROUP_ADD_ADMIN':
        for (const userId of userIds)
          stores.group.updateGroupMemberRole(groupId, userId, GROUP_MEMBER_ROLE.ADMIN)
        break
      case 'GROUP_REMOVE_ADMIN':
        for (const userId of userIds)
          stores.group.updateGroupMemberRole(groupId, userId, GROUP_MEMBER_ROLE.MEMBER)
        break
      case 'GROUP_ASSIGN_OWNER': {
        // 对齐 onOwnerChanged 的 store 语义（不插通知）：新旧群主角色互换
        const newOwnerId = userIds[0]
        if (newOwnerId) {
          const prevOwnerId = stores.group.getGroupById(groupId)?.owner
          const currentUser = stores.client.currentUser || ''
          const patch: Partial<UiGroup> = { owner: newOwnerId }
          if (currentUser === newOwnerId)
            patch.role = GROUP_MEMBER_ROLE.OWNER
          else if (currentUser && currentUser === prevOwnerId)
            patch.role = GROUP_MEMBER_ROLE.MEMBER
          stores.group.updateGroup(groupId, patch)
          stores.group.updateGroupMemberRole(groupId, newOwnerId, GROUP_MEMBER_ROLE.OWNER)
          if (prevOwnerId && prevOwnerId !== newOwnerId)
            stores.group.updateGroupMemberRole(groupId, prevOwnerId, GROUP_MEMBER_ROLE.MEMBER)
        }
        break
      }
      case 'GROUP_ADD_MUTE':
        if (userIds.length > 0)
          stores.group.addGroupMuteMembers(groupId, userIds)
        break
      case 'GROUP_REMOVE_MUTE':
        if (userIds.length > 0)
          stores.group.removeGroupMuteMembers(groupId, userIds)
        break
      case 'GROUP_BAN':
        if (userIds.length > 0)
          stores.group.addGroupBlocklistMembers(groupId, userIds)
        break
      case 'GROUP_ALLOW':
        if (userIds.length > 0)
          stores.group.removeGroupBlocklistMembers(groupId, userIds)
        break
      case 'GROUP_ADD_USER_WHITE_LIST':
        if (userIds.length > 0)
          stores.group.addGroupAllowlistMembers(groupId, userIds)
        break
      case 'GROUP_REMOVE_USER_WHITE_LIST':
        if (userIds.length > 0)
          stores.group.removeGroupAllowlistMembers(groupId, userIds)
        break
      case 'GROUP_ALL_BAN':
        stores.group.updateGroup(groupId, { mute: true })
        break
      case 'GROUP_REMOVE_ALL_BAN':
        stores.group.updateGroup(groupId, { mute: false })
        break
      case 'GROUP_APPLY':
      case 'GROUP_APPLY_ACCEPT':
      case 'GROUP_APPLY_DECLINE':
      case 'GROUP_INVITE':
      case 'GROUP_INVITE_ACCEPT':
      case 'GROUP_INVITE_DECLINE':
      case 'GROUP_BLOCK':
      case 'GROUP_UNBLOCK':
      case 'GROUP_MEMBER_METADATA_CHANGED':
      case 'GROUP_UPDATED':
        groupLog.info('onMultiDeviceGroup 暂不处理的操作（语义歧义或载荷不足）', { operation, groupId, userIds })
        break
      default:
        groupLog.warn('onMultiDeviceGroup unhandled:', event)
    }
  }
}
