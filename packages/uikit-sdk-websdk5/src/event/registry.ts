import type { ChatEventHandlerMap } from 'easemob-websdk'
import type { LastMessageTextResolver, SdkPersistenceHooks, UIKitFeatures } from '@easemob-community/uikit-sdk-contract'
import type { ManagerHost } from '../client'
import { resetSyncStatus } from '../use-sync-status'
import type { ConnectionEventCallbacks } from './connection-events'
import { createConnectionHandlers } from './connection-events'
import type { EventStores } from './types'
import { createChatHandlers, resetChatEventState } from './chat-events'
import { createContactHandlers, createMultiDeviceContactHandler } from './contact-events'
import { createGroupHandlers, createMultiDeviceGroupHandler } from './group-events'
import { createPresenceHandlers } from './presence-events'

/**
 * 统一注册 UIKit 所需的所有 SDK 事件处理器。
 * 返回 dispose 函数，用于登出或组件卸载时清理。
 */
export function registerEventHandlers(
  client: ManagerHost,
  stores: EventStores,
  connectionCallbacks: ConnectionEventCallbacks = {},
  features?: UIKitFeatures,
  /** 旁路持久化钩子（只写不读，fire-and-forget），透传给 chat 事件套件 */
  persistence?: SdkPersistenceHooks,
  /** 业务消息摘要解析器，透传给 chat 事件套件 */
  lastMessageTextResolver?: LastMessageTextResolver,
) {
  const connHandlers = createConnectionHandlers(stores, connectionCallbacks)
  // 多设备联系人/群组事件同样派发在 chatManager 总线上（SDK message-receiver 统一分发），
  // 合并进 chat 事件注册，store 更新逻辑留在各自域的事件套件里
  const chatHandlers: ChatEventHandlerMap = {
    ...createChatHandlers(client, stores, features, persistence, lastMessageTextResolver),
    onMultiDeviceContact: createMultiDeviceContactHandler(stores),
    onMultiDeviceGroup: createMultiDeviceGroupHandler(stores),
  }
  const contactHandlers = createContactHandlers(stores)
  const groupHandlers = createGroupHandlers(stores)
  const presenceHandlers = createPresenceHandlers(stores)

  // 连接事件注册到 ChatClient
  client.addEventHandler('uikit-conn', connHandlers)

  // 各 manager 事件注册到对应 manager
  client.chatManager.addEventHandler('uikit-chat', chatHandlers)
  client.contactManager.addEventHandler('uikit-contact', contactHandlers)
  client.groupManager.addEventHandler('uikit-group', groupHandlers)
  client.presenceManager.addEventHandler('uikit-presence', presenceHandlers)

  return () => {
    client.removeEventHandler('uikit-conn')
    client.chatManager.removeEventHandler('uikit-chat')
    client.contactManager.removeEventHandler('uikit-contact')
    client.groupManager.removeEventHandler('uikit-group')
    client.presenceManager.removeEventHandler('uikit-presence')
    resetChatEventState()
    // 同步状态随事件注册周期归零，防止跨登录会话残留
    resetSyncStatus()
  }
}
