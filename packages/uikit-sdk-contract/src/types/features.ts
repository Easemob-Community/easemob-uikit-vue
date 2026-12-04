/** 联系人拉取模式 */
export type ContactFetchMode = 'page' | 'all'

/**
 * Provider 下发的全局能力开关。
 * 定义在中立契约包，供 adapter 与 UIKit 共享。
 */
export interface UIKitFeatures {
  enableContact: boolean
  /** 是否在单聊发送前校验好友关系；默认 false，与环信控制台默认策略一致 / Whether to require a contact relationship before sending single-chat messages; default false */
  enableContactRelationshipCheck?: boolean
  enableBlocklist: boolean
  /** 是否启用在线状态；默认 true（低频场景可显式关闭） */
  enablePresence: boolean
  /** 陌生人 Presence 策略：'none' 不获取；'query-on-visible' 可见时查询 */
  presenceStrangerMode?: 'none' | 'query-on-visible'
  /** 是否在群成员列表可见时主动查询 Presence，默认 true */
  fetchGroupMemberPresenceOnVisible?: boolean
  contactFetchMode: ContactFetchMode
  enableGroup: boolean
  /** 是否启用自动拉取/展示用户资料（昵称/头像），默认 true */
  enableUserInfo?: boolean
  /** 是否启用用户资料变更订阅；默认 true，服务端返回无权限时自动熔断 */
  enableUserInfoSubscription?: boolean
  /** 是否持久化好友申请/群邀请记录到 localStorage，默认 true */
  enableInvitePersistence?: boolean
  /** 是否启用会话列表草稿显示，默认 true */
  enableDraft?: boolean
  /** 是否启用 @我 提示，默认 true */
  enableAtMe?: boolean
  /** 是否启用对方正在输入提示（typing CMD），默认 true */
  enableTyping?: boolean
  /**
   * 是否启用消息已读回执，默认 true。
   * 关闭后接收方不再发送消息级已读回执（单聊/群聊均不发送），
   * UIKit 也不展示已读状态（单聊已读 icon、群已读数/已读详情）；
   * 不影响本机未读数同步（clearConversationUnreadMessageCount）。
   * 群聊发送方的回执请求仍由 ChatConfig.groupReadReceipt 独立控制。
   * Whether to enable message read receipts, default true.
   */
  enableReadReceipt?: boolean
  /** 好友列表是否过滤掉已拉黑用户，默认 true（仅联系人子视图/好友列表生效，选人弹窗不受影响） */
  filterBlockedContacts?: boolean
  /** 单聊消息列表是否展示对方昵称，默认 false（微信风格默认隐藏，可显式开启） */
  showNicknameInSingleChat?: boolean
  /** 群聊消息列表是否展示发送者昵称，默认 true（可显式关闭） */
  showNicknameInGroupChat?: boolean
}
