import type { ContactEventHandlerMap, ContactRosterEventPayload, MultiDeviceEvent } from 'easemob-websdk'
import { CONVERSATION_TYPE, NOTICE_EVENT_TYPE, createLogger } from '@easemob-community/uikit-sdk-contract'
import type { UiContactInvite } from '@easemob-community/uikit-sdk-contract'
import { notifyContactEvent } from '../notification-engine'
import { getEventHandlerDeps } from './deps'
import type { EventStores } from './types'

const contactLog = createLogger('UIKit:ContactEvents')

function toUiInvite(payload: ContactRosterEventPayload, status: UiContactInvite['status'] = 'pending'): UiContactInvite {
  const userInfo = payload.userInfo
  const userId = payload.from
  return {
    id: userId,
    type: 'contact',
    userId,
    nickname: userInfo?.nickname,
    avatarUrl: userInfo?.avatarUrl,
    // 0.16.0 起 payload.status 重命名为 payload.message
    reason: payload.message,
    status,
    timestamp: Date.now(),
  }
}

/**
 * 创建 ContactManager 事件处理器。
 */
export function createContactHandlers(stores: EventStores): ContactEventHandlerMap {
  const { t, insertChatNotice } = getEventHandlerDeps()
  return {
    onContactInvited: (payload) => {
      contactLog.info('onContactInvited', { from: payload.from })
      const userId = payload.from
      const alreadyContact = userId ? stores.contact.getContact(userId) : undefined
      stores.contact.addInvite(toUiInvite(payload, alreadyContact ? 'accepted' : 'pending'))
    },
    onContactAgreed: (payload) => {
      contactLog.info('onContactAgreed', { from: payload.from })
      const userId = payload.from
      if (!userId)
        return
      const invite = stores.contact.getInvite(userId)
      if (invite) {
        stores.contact.updateInviteStatus(userId, 'accepted')
      }
      stores.contact.addContact({ userId, name: userId })
    },
    onContactRefuse: (payload) => {
      contactLog.info('onContactRefuse', { from: payload.from })
      const userId = payload.from
      if (!userId)
        return
      if (stores.contact.getInvite(userId)) {
        stores.contact.updateInviteStatus(userId, 'declined')
      }
      else {
        // 我发出的好友申请被对方拒绝：落一条 outgoing 拒绝通知，UI 展示「拒绝了你的好友申请」；unread 驱动通知入口红点
        stores.contact.addInvite({ ...toUiInvite(payload, 'declined'), outgoing: true, unread: true })
      }
      // 全局通知：低频高优事件，前台也需可见
      notifyContactEvent(stores, userId, 'declined')
    },
    onContactDeleted: (payload) => {
      contactLog.info('onContactDeleted', { from: payload.from })
      const userId = payload.from
      if (userId) {
        stores.contact.removeContact(userId)
        stores.contact.removeInvite(userId)
        // 在单聊会话中插入好友关系删除通知
        insertChatNotice(stores, userId, CONVERSATION_TYPE.SINGLECHAT, {
          eventType: NOTICE_EVENT_TYPE.CONTACT_DELETED,
          params: {},
          defaultText: t('chat.notice.contactDeleted'),
        })
        // 全局通知：会话内通知仅打开该会话可见，此处保证用户即时感知
        notifyContactEvent(stores, userId, 'deleted')
      }
    },
    onContactAdded: (payload) => {
      contactLog.info('onContactAdded', { from: payload.from })
      const userId = payload.from
      if (!userId)
        return
      stores.contact.addContact({ userId, name: userId })
      stores.contact.removeInvite(userId)
      // 在单聊会话中插入好友关系建立通知
      insertChatNotice(stores, userId, CONVERSATION_TYPE.SINGLECHAT, {
        eventType: NOTICE_EVENT_TYPE.CONTACT_ADDED,
        params: {},
        defaultText: t('chat.notice.contactAdded'),
      })
    },
    onContactInfoUpdated: (msg) => {
      contactLog.info('onContactInfoUpdated', { userId: msg.contact?.userId })
      const contact = msg.contact
      if (contact?.userId && contact.remark !== undefined) {
        stores.contact.updateContactRemark(contact.userId, contact.remark)
        // 跨端同步备注变更时，同步刷新会话列表显示名称
        const name = contact.remark || msg.userInfo?.nickname || contact.userId
        stores.conversation.updateConversation(contact.userId, { name })
      }
    },
  }
}

/**
 * 创建联系人多设备事件处理器（事件派发在 chatManager 总线上，由 registry 合并注册）。
 * SDK 对本账号其他设备的 roster 操作做互斥分流：只派 onMultiDeviceContact，
 * 不再派 onContactAdded/onContactDeleted 等业务事件——不在此落 store 的话，
 * 其他设备的好友变更在本端不可见（要等刷新/重登）。
 * 事件语义均为「我在其他设备执行的操作」，对齐本端操作路径的 store 行为，
 * 不插会话内通知、不发全局通知（用户本人操作，无需告知）。
 */
export function createMultiDeviceContactHandler(stores: EventStores) {
  return (event: Extract<MultiDeviceEvent, { category: 'contact' }>) => {
    const userId = event.targetUserId
    contactLog.info('onMultiDeviceContact', { operation: event.operation, targetUserId: userId, deviceId: event.deviceId })
    if (!userId)
      return
    switch (event.operation) {
      case 'CONTACT_REMOVE':
        stores.contact.removeContact(userId)
        stores.contact.removeInvite(userId)
        break
      case 'CONTACT_ACCEPT':
        stores.contact.addContact({ userId, name: userId })
        stores.contact.removeInvite(userId)
        break
      case 'CONTACT_DECLINE':
        if (stores.contact.getInvite(userId))
          stores.contact.updateInviteStatus(userId, 'declined')
        break
      case 'CONTACT_BAN':
        // 对齐本地加黑流程（use-blocklist addBlock）：只入黑名单，不动好友关系
        stores.contact.addToBlackList?.({ userId, name: userId })
        break
      case 'CONTACT_ALLOW':
        stores.contact.removeFromBlackList?.(userId)
        break
      default:
        contactLog.warn('onMultiDeviceContact unhandled:', event)
    }
  }
}
