import type {
  DownloadBlockedConfig,
  EmojiStickerItem,
  EmojiStickerPack,
  EmojiTabsPosition,
  MessageStatusValue,
  UiConversation as Conversation,
  UiGroup,
  UiGroupMember,
  UiMessage,
} from '@easemob-community/uikit-core'
import type { LastMessageTextResolver } from '../../utils/resolve-last-message-text'
import type { ConversationInputRestriction } from '../../composables/conversation-send-policy'

/** 消息气泡布局模式 */
export type MessageLayout = 'left' | 'conversation'

/** 消息气泡形状 */
export type BubbleShape = 'round' | 'square'

/** Header 对齐方式 */
export type HeaderAlign = 'left' | 'center' | 'right'

/** 输入框模式 */
export type InputMode = 'simple' | 'rich'

/** 输入框工具栏位置（方向性语义，脱离厂牌话术） */
export type InputStyle = 'toolbar-top' | 'toolbar-bottom'

/** 加载历史消息模式 */
export type LoadHistoryMode = 'pull-down' | 'scroll-top' | 'auto'

/** 时间显示策略 */
export type TimeDisplayStrategy = boolean | 'always' | 'hover'

/** 消息状态展示风格 */
export type MessageStatusStyle = 'classic' | 'capsule'

export type { DownloadBlockedConfig, DownloadBlockedEnvironment, DownloadBlockedEnvironmentMatcher, DownloadBlockedHandler, DownloadBlockedMode } from '@easemob-community/uikit-core'

/** 消息状态展示配置 */
export interface MessageStatusConfig {
  /** 是否显示状态文本，默认 false（仅展示 icon） */
  showText?: boolean
  /** 状态文本映射，未指定时从 locale 读取默认文案 */
  textMap?: Partial<Record<MessageStatusValue, string>>
  /** 状态图标映射，未指定时使用默认图标 */
  iconMap?: Partial<Record<MessageStatusValue, string>>
  /** 文本与图标的排列方向，默认 'horizontal' */
  direction?: 'horizontal' | 'vertical'
  /** 状态相对消息气泡的位置，默认 'inline'（气泡末尾、与气泡底部对齐）；'below' 为气泡下方 / Position relative to the bubble, default 'inline' (at bubble end, bottom-aligned) */
  position?: 'below' | 'inline'
  /**
   * 消息状态图标风格。
   * - classic（默认）：沿用 check / doneAll 经典双勾映射；
   * - capsule：数字胶囊风格，未读=空心圆/实心圆点，已读=圆+对勾。
   */
  style?: MessageStatusStyle
  /**
   * 单聊己方「已读」状态图标的展示策略，默认 'latest'；仅单聊生效。
   * - latest：连续已读只在最新一条已读消息上展示已读 icon（仿抖音移动端）；
   * - all：每条已读消息都展示已读 icon。
   * Display strategy for the read icon on self messages in single chats. Default 'latest'.
   */
  readIconDisplay?: 'latest' | 'all'
}

/**
 * 消息发送拦截钩子
 * - beforeSend: 返回 false 阻止发送，返回 Promise<false> 异步阻止
 * - afterSend: 发送成功后的回调
 */
export interface ChatSendHooks {
  /** 发送前拦截，返回 false 则阻止发送 */
  beforeSend?: (message: Partial<UiMessage>) => boolean | Promise<boolean>
  /** 发送成功后的回调 */
  afterSend?: (message: UiMessage) => void
}

/** 业务扩展 sticker 图片消息 ext；编码及含义由接入方决定 / Resolve business-specific sticker message ext */
export type StickerExtResolver = (
  sticker: EmojiStickerItem,
  packId: string,
) => Record<string, unknown>

export interface ConversationRestrictionContext {
  /** 当前会话 ID / Current conversation ID */
  conversationId: string
  /** 当前限制类型与原因 / Current restriction kind and reason */
  restriction: ConversationInputRestriction
}

export interface ConversationRestrictionConfig {
  /** 是否显示限制提示，默认 true；隐藏后发送限制仍然生效 / Whether to show the restriction message; hiding it does not bypass the send policy */
  show?: boolean
  /** 自定义限制文案；返回空值时回落内置文案 / Custom restriction copy; empty results fall back to the built-in copy */
  renderText?: (context: ConversationRestrictionContext) => string | null | undefined
}

/** H5 媒体选择入口 / H5 media picker entry */
export type ChatMediaPickerSource = 'album' | 'camera' | 'video' | 'file'

/** H5 媒体选择上下文 / H5 media picker context */
export interface ChatMediaPickerContext {
  /** 被点击的内置入口 / Built-in entry that was clicked */
  source: ChatMediaPickerSource
  /** 与默认 input accept 一致的提示 / Same hint as the default input accept */
  accept: string
  /** 是否允许多选 / Whether multiple files may be selected */
  multiple: boolean
  /** 默认采集倾向，仅拍摄/视频入口为 environment / Preferred live capture device */
  capture?: 'environment'
}

/** 外部接管返回的文件集合；空集合表示取消 / Files returned by an external picker; an empty collection means cancellation */
export type ChatMediaPickerResult = File[] | FileList

/** 外部媒体选择函数 / External media picker handler */
export type ChatMediaPickerHandler = (
  context: ChatMediaPickerContext,
) => ChatMediaPickerResult | Promise<ChatMediaPickerResult>

/** 按入口配置外部接管；未配置的入口保持原生行为 / Per-entry external handlers; unconfigured entries keep native behavior */
export type ChatMediaPickerConfig = Partial<Record<ChatMediaPickerSource, ChatMediaPickerHandler>>

/** 聊天页面全局配置 */
export interface ChatConfig {
  /** 是否启用草稿功能（切换会话时自动保存/恢复输入内容），默认 true；PC 复合模式在页面内保留图文/视频/文件快照 / Whether drafts are saved and restored on conversation switch; PC multi-body drafts retain attachments for the page lifetime */
  enableDraft?: boolean
  /** 消息发送拦截钩子 */
  hooks?: ChatSendHooks
  /** Header 配置 */
  header?: {
    /** 是否显示 header，默认 true */
    visible?: boolean
    /** 标题对齐方式，默认 'center'；对单聊/群聊同时生效 */
    align?: HeaderAlign
    /** 是否显示头像，默认 false */
    showAvatar?: boolean
    /** 是否显示群成员数后缀，默认 true；仅群聊生效 */
    showMemberCount?: boolean
    /** 是否显示抽屉入口按钮（聊天信息），默认 true */
    showDrawerEntry?: boolean
    /**
     * 点击 header（标题/副标题区域）是否展开会话详情抽屉，默认 true；
     * 头像（名片弹窗）与右侧按钮（搜索/抽屉入口）的点击不受影响。
     * Whether clicking the header (title/subtitle area) opens the conversation-details
     * drawer. Default true. Avatar (profile card) and action buttons are not affected.
     */
    clickOpenDrawer?: boolean
    /**
     * 是否显示 header 搜索消息按钮，默认 false（搜索入口归口会话详情抽屉的 Message Search 行；
     * 仅在 messageList.search.enabled 为 true 时生效，开启后 header 恢复显示搜索按钮）。
     * Whether to show the message-search button in the header. Default false — the search entry
     * lives in the conversation-details drawer; takes effect only when message search is enabled.
     */
    showSearchEntry?: boolean
    /**
     * 单聊副标题档位（标题下方区域），默认 'auto'；仅单聊生效：
     * auto（在线状态 + 个性签名，缺哪个显示哪个）/ presence（仅在线状态）/ sign（仅签名）/
     * none（整个副标题区连同「正在输入」提示一起关闭）。
     * 对方正在输入时优先占据此区域；可被 #header-subtitle 插槽整体接管。
     * Subtitle level under the title for single chats. Default 'auto'.
     */
    subtitle?: 'auto' | 'presence' | 'sign' | 'none'
  }
  /** 抽屉配置 / Drawer configuration */
  drawer?: {
    /**
     * 展示模式，默认 'push'：'push' 占位挤压聊天区，抽屉以独立平面区域参与布局
     *（圆角跟随 --uikit-components-radius）；'overlay' 完全遮挡聊天区。
     * 移动端（viewport < 768）两种模式一律回落为满铺全屏（独立页面观感）。
     * Display mode. Default 'push' (takes layout space and squeezes the chat area as an
     * independent flat region); 'overlay' covers the chat area. On mobile (<768px) both fall back to fullscreen.
     */
    mode?: 'overlay' | 'push'
    /** 抽屉宽度（px），默认 320；push 与 overlay 模式均生效，全屏模式忽略 / Drawer width in px. Default 320; ignored in fullscreen */
    width?: number
    /**
     * 是否点击抽屉外部（聊天区 / 其他空白处）自动关闭，默认 true；仅 push 模式生效
     *（overlay 模式由遮罩点击关闭，语义归口 closeOnClickOverlay），全屏模式忽略。
     * Whether clicking outside the drawer (chat area / blank areas) closes it. Default true;
     * only applies in 'push' mode (overlay mode closes via the mask click), ignored in fullscreen.
     */
    closeOnClickOutside?: boolean
    /**
     * 抽屉预览区点击头像是否打开用户名片（单聊对方头像 / 群聊成员宫格头像），默认 true；
     * 关闭后群聊宫格头像点击回落为「查看全部成员」。
     * Whether clicking an avatar in the drawer preview area (peer avatar in single chats,
     * member grid avatars in group chats) opens the user profile card. Default true;
     * when false, group grid avatar clicks fall back to "view all members".
     */
    avatarClickViewProfile?: boolean
  }
  /** 用户名片配置 / User card configuration */
  userCard?: {
    /** 是否展示备注编辑区，默认 true / Whether to show the alias section. Default true. */
    showAlias?: boolean
    /** 是否展示删除联系人操作，默认 true；仍受 Provider enableContact 控制 / Whether to show the delete-contact action. Default true; still gated by Provider enableContact. */
    showDeleteAction?: boolean
    /** 是否展示拉黑/取消拉黑操作，默认 true；仍受 Provider enableBlocklist 控制 / Whether to show the block/unblock action. Default true; still gated by Provider enableBlocklist. */
    showBlockAction?: boolean
    /** 是否展示陌生人名片的加好友操作，默认 true；群聊成员名片同样生效，仍受 Provider enableContact 控制 / Whether to show the add-contact action for strangers, including group member cards. Default true; still gated by Provider enableContact. */
    showAddContactAction?: boolean
  }
  /** 消息列表配置 */
  messageList?: {
    /** 消息布局模式，默认 'conversation' */
    layout?: MessageLayout
    /** 是否显示头像（自己与对方的统一开关），默认 true */
    showAvatar?: boolean
    /**
     * 是否显示「自己」的头像，默认 true；仅在 showAvatar 为 true 时生效。
     * 设为 false 可隐藏自己的头像而对方头像照常显示（微信/QQ 式「隐藏我的头像」）。
     */
    showSelfAvatar?: boolean
    /** 时间显示策略，默认 false（不显示），可设置为 true / 'always' / 'hover' */
    showTime?: TimeDisplayStrategy
    /** 气泡形状（圆角档位：'round' = 16px / 'square' = 8px），默认 'round' / Bubble corner preset, default 'round' (16px); 'square' is 8px */
    bubbleShape?: BubbleShape
    /**
     * 中性气泡（对方）样式：'filled' 带底色（默认）/ 'plain' 无底色纯文字。
     * Neutral bubble (peer side) style: 'filled' with background (default) or 'plain' text-only without background.
     */
    bubbleStyle?: 'filled' | 'plain'
    /**
     * 对方语音消息未播放红点：默认 true（本会话实时收到的语音未点击时，气泡外侧垂直居中显示红点，点击后隐藏；
     * 历史/漫游消息无播放状态，永不显示，刷新页面即复位）。
     * 单条消息级覆盖：在消息项插槽（如 #message-voice）内对 INJECTION_KEY.VOICE_UNREAD_DOT 深一层 provide。
     * Whether to show an unread red dot on peer voice messages (default true; runtime-only, resets on refresh).
     * Per-message override: provide INJECTION_KEY.VOICE_UNREAD_DOT one level deeper inside item slots.
     */
    voiceUnreadDot?: boolean
    /** 头像尺寸（px），默认 36 */
    avatarSize?: number
    /**
     * 消息头像在线状态点：默认 false（不展示；微信/QQ 式消息流头像不带状态点）。
     * 开启后仅对方头像展示状态点，且需 Provider 全局 enablePresence 链路可用。
     * Whether to show presence dots on message avatars. Default false; only peer
     * avatars show the dot, gated by the global enablePresence feature.
     */
    presence?: boolean
    /** 左键点击消息头像是否打开用户名片，默认 true；右键菜单（查看资料/@提及）不受此开关影响 */
    avatarClickViewProfile?: boolean
    /** 消息项之间的间距（px），默认 12 */
    messageGap?: number
    /** 消息列表内边距（px），默认 16 */
    messagePadding?: number
    /** 时间分组间隔（毫秒），默认 5 分钟 */
    groupInterval?: number
    /** 虚拟滚动阈值，超过该消息数启用虚拟滚动，默认 100 */
    virtualScrollThreshold?: number
    /** 加载历史消息配置 */
    loadHistory?: {
      /** 是否启用历史消息加载，默认 true */
      enable?: boolean
      /** 加载模式，默认 'auto'（自动适配端型） */
      mode?: LoadHistoryMode
    }
    /** 单个会话最大消息存储数，超出时从旧消息开始裁剪，默认 300 */
    maxMessageCount?: number
    /** 置顶横幅配置 */
    pinnedBar?: {
      /** 是否显示顶部置顶条，默认 true */
      visible?: boolean
      /** 预览文本最大长度，默认 30 */
      maxPreviewLength?: number
    }
    /** 群公告横幅配置 / Group announcement banner configuration */
    groupAnnouncementBar?: {
      /** 是否显示聊天页顶部群公告横幅，默认 true；不影响抽屉中的群公告 / Whether to show the announcement banner at the top of the chat page. Default true; does not affect the drawer announcement */
      visible?: boolean
    }
    /** 消息搜索配置（居中 Modal 形态，支持关键词高亮与消息类型筛选） */
    search?: {
      /** 是否启用消息搜索入口，默认 false */
      enabled?: boolean
      /** 是否启用 SDK 服务端消息搜索（websdk2 searchMessages），默认 false（仅搜索本地已加载消息）；开启后出现「当前会话/全部会话」作用域切换 */
      enableServerSearch?: boolean
      /** 每页条数，默认 20 */
      pageSize?: number
    }
    /**
     * 切换会话时是否自动定位到首条已加载的@我的消息，默认 true；未加载时不额外拉取漫游历史。
     * Whether to locate the first loaded @me message when switching conversations. Default true;
     * no roaming history is fetched when the message is not loaded.
     */
    autoLocateAtMe?: boolean
    /** 消息发送状态展示配置 */
    messageStatus?: MessageStatusConfig
    /** 引用展示配置 */
    quote?: {
      /**
       * 引用卡片是否展示原消息发送人头像，默认 false。
       * Whether the quote card shows the original sender's avatar. Default false.
       */
      showAvatar?: boolean
    }
  }
  /** 「有人@我」指示器配置（点击定位到首条已加载的@我消息） */
  atMeIndicator?: {
    /**
     * 是否启用 @我 指示器，默认 false；受全局 features.enableAtMe 开关制约。
     * 启用后进会话不再自动定位到首条@我的消息（保留给胶囊点击定位），
     * 关闭时回落 messageList.autoLocateAtMe 的自动定位行为。
     * 仅查找已加载消息，未命中时不额外拉取漫游历史。
     * Whether to show the @me indicator pill for locating the first loaded mention. Default false.
     * Only loaded messages are used; no roaming history is fetched for locating.
     * When enabled, entering a conversation no longer auto-locates the first @me
     * message — locating happens on pill click instead.
     */
    enabled?: boolean
    /**
     * 胶囊落点：'floating'（默认，悬浮在消息列表区域右上角）/ 'header'（放在 header 标题行尾）。
     * Pill placement: 'floating' (default, top-right over the message area) or 'header'.
     */
    placement?: 'floating' | 'header'
  }
  /** 消息操作配置 */
  messageAction?: {
    /** 启用引用，默认 true */
    enableQuote?: boolean
    /** 启用复制，默认 true（文本消息与含文本段的复合消息生效） */
    enableCopy?: boolean
    /** 启用下载，默认 true（仅文件消息生效） */
    enableDownload?: boolean
    /** 启用删除，默认 true */
    enableDelete?: boolean
    /** 启用撤回，默认 true */
    enableRecall?: boolean
    /** 启用撤回他人消息，默认 true（仅群主/管理员在群聊中生效） */
    enableRecallOther?: boolean
    /** 启用编辑，默认 true（仅 isSelf 且文本消息生效） */
    enableEdit?: boolean
    /** 启用转发，默认 true */
    enableForward?: boolean
    /** 启用多选，默认 true */
    enableMultiSelect?: boolean
    /** 启用翻译，默认 true（仅文本消息生效） */
    enableTranslate?: boolean
    /** 启用语音转文字，默认 true（仅带 url 的语音消息生效） */
    enableVoiceToText?: boolean
    /** 启用置顶/取消置顶，默认 true */
    enablePin?: boolean
    /** 撤回禁用时长（毫秒），超过该时长后无法撤回，默认 2 分钟（120000） */
    recallDisableDuration?: number
    /** 翻译目标语言，例如 'zh-Hans'、'en'。不设置时根据 UIKIT 当前 locale 自动选择（zh-CN→zh-Hans，en→en，其他默认 en） */
    translateTargetLang?: string
    /**
     * H5 长按操作面板（ActionSheet）的高频操作集合：命中的操作类型收拢到顶部图标网格区，
     * 其余保持整行列表；默认 ['quote', 'copy', 'forward', 'download']。传 [] 关闭网格分区。
     */
    gridActionTypes?: MessageActionType[]
    /**
     * 通用下载策略：handler 在所有环境前置执行，true 接管、false 回落；
     * mode 配置内置 guide/toast，environments 配置触发内置提示的环境（默认微信）。
     * / Unified download strategy: handler runs before UIKit in every environment;
     * true takes over and false falls back. mode selects guide/toast and environments
     * selects where built-in blocked-download feedback is shown (default WeChat).
     */
    downloadBlocked?: DownloadBlockedConfig
  }
  /** 群已读回执配置 */
  groupReadReceipt?: {
    /** 是否启用群已读回执，默认 false */
    enabled?: boolean
    /** 群人数上限，默认 200（超过此人数不发已读回执） */
    maxGroupSize?: number
  }
  /** 群成员列表配置 */
  groupMember?: {
    /** 是否允许对成员发起单聊，默认 'all' */
    allowChat?: 'all' | 'contact' | 'none'
  }
  /** 群管理功能配置 */
  groupManagement?: {
    /** 二级页面展示方式：drawer（抽屉）或 modal（居中弹窗），默认 drawer */
    displayMode?: 'drawer' | 'modal'
    /** 是否展示全员禁言开关，默认 true */
    showMuteAll?: boolean
    /** 是否展示禁言列表入口，默认 true */
    showMuteList?: boolean
    /** 是否展示黑名单入口，默认 true */
    showBlocklist?: boolean
    /** 是否展示白名单入口，默认 true */
    showAllowlist?: boolean
    /** 是否展示共享文件入口，默认 true */
    showSharedFiles?: boolean
    /** 是否展示入群申请入口，默认 true */
    showJoinRequests?: boolean
  }
  /** 输入框配置 */
  input?: {
    /** 群终态/非好友限制提示配置 / Group-terminal and non-contact restriction presentation */
    restriction?: ConversationRestrictionConfig
    /** 输入框模式，默认 'simple' */
    mode?: InputMode
    /** 输入框工具栏位置，默认 'toolbar-top'（工具栏在上、输入框在下）；'toolbar-bottom' 为工具栏在下、输入框在上 */
    style?: InputStyle
    /** 功能开关 */
    features?: {
      /** Emoji，默认 true */
      emoji?: boolean
      /** 图片，默认 true */
      image?: boolean
      /** 文件，默认 true */
      file?: boolean
      /** 语音，默认 true */
      voice?: boolean
      /** 视频，默认 true */
      video?: boolean
      /** PC simple/rich 整框复合消息（multi_body）模式，默认 false；还需 adapter 上报 multiBodyMessage 能力，H5 不提供复合编辑入口 / PC simple/rich integrated multi-body mode, default false; also requires adapter capability; H5 has no composite editor */
      multiBody?: boolean
      /** 翻译入口，默认 false；仅渲染按钮，点击经 `translation-click` 事件交由宿主接入 / Translation entry, default false; only renders the button, click is surfaced via the `translation-click` event for the host to handle */
      translation?: boolean
      /** 名片发送入口，默认 false；仅渲染按钮，点击经 `contact-card-click` 事件交由宿主接入 / Contact card entry, default false; only renders the button, click is surfaced via the `contact-card-click` event for the host to handle */
      contactCard?: boolean
      /** 提及功能（@），默认 true */
      mention?: boolean
    }
    /** H5 媒体选择外部接管；按入口配置，未配置入口保持原生行为 / External H5 media picker handlers; unconfigured entries keep native behavior */
    mediaPicker?: ChatMediaPickerConfig
    /** 是否自动聚焦输入框，默认 false */
    autoFocus?: boolean
    /** 聚焦边框色。默认保持容器边框色（聚焦高亮由主色 20% 外环 --uikit-input-focus-ring 承担）；显式传入时聚焦态边框改用该色 */
    focusBorderColor?: string
    /** 光标颜色，不设置则跟随主题色（--uikit-primary） / Caret color, defaults to the theme primary color */
    caretColor?: string
    /** 文本选中背景色，不设置则使用主题选中色（--uikit-selection-bg，跟随主题色） */
    selectionColor?: string
    /** 最大输入长度，0 或不设置表示无限制 */
    maxLength?: number
    /** PC simple 是否随内容自动增高，默认 true；false 恢复固定高度 / Whether PC simple input grows with content, default true; false restores fixed height */
    autoGrow?: boolean
    /** autoGrow 时 textarea 内容区最大高度（px），默认 150；不含工具栏、引用与附件 / Maximum textarea content height in pixels when autoGrow is enabled, default 150; excludes toolbar, quote and attachments */
    maxHeight?: number
    /** 提及配置（@） */
    mention?: {
      /** 补充联系人列表；与群成员合并，同 ID 时外部项优先 / Extra contacts merged with group members; external items win on duplicate IDs */
      contacts?: MentionContact[]
      /** 是否仅在群聊中启用，默认 true */
      onlyInGroup?: boolean
      /** @所有人 配置 / Mention-all options */
      all?: {
        /** 是否在群聊选择器中显示全员项，默认 true / Whether to show mention-all in group chats, default true */
        enabled?: boolean
        /** 全员项展示与插入文案，默认跟随 locale / Display and insertion label, defaults to the active locale */
        label?: string
      }
    }
    /** 是否启用输入状态提示（对方正在输入...），默认 true */
    enableTyping?: boolean
    /** 是否显示发送按钮。显式 true/false 优先；未配置（undefined）时按端型取默认：
     * PC 隐藏（回车发送，对齐桌面 IM 形态），移动端显示（触屏无回车键）。
     * Whether to show the send button. Explicit true/false wins; when unset,
     * defaults by device type — hidden on PC (Enter to send), shown on mobile. */
    showSendButton?: boolean
    /** 是否允许拖拽调整输入区高度（仅 PC，手柄在输入卡片上缘；simple 模式默认高 132px），默认 true / Whether the input area height can be resized by dragging (PC only), default true */
    resizable?: boolean
    /** 是否显示「展开输入框」角标（仅 PC，卡片右上角；点击后输入区升至 212px，再次点击或 Esc 恢复默认；拖拽超过 212px 时角标自动呈现恢复态），默认 true / Whether to show the expand-input corner toggle (PC only), default true */
    expandable?: boolean
    /** PC simple 粘贴图片预览，默认 true；非复合模式弹确认窗，复合模式加入文字下方待发送区；false 禁止粘贴图片但不影响主动选图 / PC simple pasted-image preview, default true; uses a modal in normal mode or the attachment tray in multi-body mode; false disables pasted images but not image picking */
    pasteImagePreview?: boolean
    /** 表情包（sticker/GIF）配置，默认 [] 不展示表情包 tab；以图片消息发送并打 ext.isSticker 标记，按表情渲染、不启用图片预览 / Sticker packs shown as extra tabs in the emoji picker */
    stickerPacks?: EmojiStickerPack[]
    /** 追加业务 sticker ext；UIKit 不约定业务编码或文案 / Append business-specific sticker ext without defining codes or labels */
    stickerExt?: StickerExtResolver
    /** Emoji 面板配置 / Emoji picker config */
    emoji?: {
      /** 是否启用「常用」最近使用区（置于表情视图顶部），默认 true；关闭后不展示常用区也不再记录 / Whether to enable the recent-emoji section at the top of the emoji view, default true */
      recent?: boolean
      /** 常用列表长度（保留最近使用个数），默认 5 / Number of recently-used emojis kept, default 5 */
      recentCount?: number
      /** tab 位置：顶部/底部/左侧/右侧，默认 'bottom' / Tabs position: top/bottom/left/right, default 'bottom' */
      tabsPosition?: EmojiTabsPosition
      /** sticker 悬停时切换展示 gif（需提供 thumbUrl 预览图），默认 true / Swap to the gif on hover when thumbUrl is present, default true */
      stickerHover?: boolean
      /** 「Emoji」视图 tab 预览小图 URL（可选，展示图片而非文字）/ Optional icon for the "Emoji" view tab, shown as an image preview instead of text */
      emojiIcon?: string
    }
  }
  /** 会话列表最新一条消息文案解析器；custom 消息等场景可由业务自定义预览内容 */
  lastMessageTextResolver?: LastMessageTextResolver
  /** 文本消息配置 */
  textMessage?: {
    /** 是否启用 URL 识别为可点击链接，默认 true */
    enableLinkify?: boolean
    /**
     * 链接点击拦截器
     * - 返回 false：阻止跳转
     * - 返回 string：跳转到返回值指定的地址
     * - 返回 void / undefined / true：默认行为（跳转原始 URL）
     */
    onLinkClick?: (url: string) => boolean | string | void
    /** 是否启用 @提及高亮识别，默认 true */
    enableMentionHighlight?: boolean
    /** 提及点击回调，参数优先为真实用户 ID；无法唯一还原映射时回落展示名（@） */
    onMentionClick?: (userId: string) => void
  }
}

/** 消息操作类型 */
export type MessageActionType =
  | 'quote'
  | 'copy'
  | 'download'
  | 'delete'
  | 'recall'
  | 'recallOther'
  | 'edit'
  | 'forward'
  | 'multiSelect'
  | 'translate'
  | 'voiceToText'
  | 'pin'
  | 'unpin'

/** 消息操作菜单项 */
export interface MessageActionItem {
  /** 操作类型 */
  type: MessageActionType
  /** 显示文本 */
  label: string
  /** 图标名称 */
  icon?: string
  /** 是否危险操作（红色高亮） */
  danger?: boolean
  /** 是否禁用 */
  disabled?: boolean
  /** 禁用时的提示文本 */
  disabledTip?: string
}

/** 消息操作事件 */
export interface MessageActionEvent {
  /** 操作类型 */
  action: MessageActionType
  /** 目标消息 */
  message: UiMessage
}

/** 联系人（用于 @提及） */
export interface MentionContact {
  /** 用户 ID（@提及的实际目标） */
  userId: string
  /** 展示名称（昵称，无昵称时回落到 userId） */
  name: string
  /** 头像地址（可选） */
  avatar?: string
  /** 备注名（可选，优先于 name 展示） */
  remark?: string
  /** 是否为 @所有人 特殊项；普通联系人不传 / Whether this is the special mention-all item; omit for regular contacts */
  isAll?: boolean
}

/** 消息渲染器插槽名称映射 */
export type MessageSlotName = `message-${UiMessage['type']}`

/** 消息底部扩展插槽名称映射 */
export type MessageFooterSlotName = `message-footer-${UiMessage['type']}`

/** 通用抽屉壳 props / Props for the generic chat drawer shell */
export interface ChatDrawerProps {
  /** 是否显示抽屉 */
  show: boolean
  /** 是否显示遮罩层，默认 true */
  overlay?: boolean
  /** 点击遮罩层是否关闭抽屉，默认 true */
  closeOnClickOverlay?: boolean
  /** 抽屉宽度，默认 320（数字表示 px，字符串透传 CSS 值） */
  width?: string | number
  /** 抽屉顶部偏移，默认 0（数字表示 px，字符串透传 CSS 值）；push 与全屏模式下忽略 */
  offsetTop?: string | number
  /**
   * 展示模式，默认 'push'：'push' 作为静态 flex 项占位挤压聊天区（无遮罩，点击外部关闭需开启
   * closeOnClickOutside）/ 'overlay' 绝对定位覆盖聊天区（点击遮罩关闭由 closeOnClickOverlay 控制）。
   * Display mode. Default 'push' (static flex item that squeezes the chat area, no mask — outside-click
   * closing requires closeOnClickOutside); 'overlay' is an absolute overlay (mask-click closing via closeOnClickOverlay).
   */
  mode?: 'overlay' | 'push'
  /**
   * 全屏模式（移动端独立页面），默认 false：忽略 offsetTop 与宽度，满铺整个聊天容器且圆角归零；
   * 移动端（<768px）下进一步升级为视口级 fixed 全屏层（100dvh），盖住宿主页面 header，避免双层 header。
   * Fullscreen mode (mobile standalone page). Default false. Ignores offsetTop/width and
   * covers the whole chat container with no border radius. On mobile it further becomes a
   * viewport-fixed fullscreen layer (100dvh) that covers the host page header.
   */
  fullscreen?: boolean
  /**
   * 点击抽屉外部（如聊天区、其他空白处）是否关闭，默认 true；仅 push 模式生效
   *（overlay 模式由 closeOnClickOverlay 控制遮罩点击关闭），全屏模式忽略。
   * Whether clicking outside the drawer (chat area / blank areas) closes it. Default true;
   * only applies in 'push' mode (overlay mode relies on closeOnClickOverlay), ignored in fullscreen.
   */
  closeOnClickOutside?: boolean
}

/** 整块接管 `#drawer` 插槽的 scope / Slot scope for the whole-drawer takeover */
export interface ChatDrawerSlotScope {
  /** 当前会话 */
  conversation: Conversation | null | undefined
  /** 是否群聊 */
  isGroup: boolean
  /** 抽屉是否打开 */
  show: boolean
  /** 打开抽屉 */
  open: () => void
  /** 关闭抽屉 */
  close: () => void
  /** 抽屉顶部偏移（header 实际高度，单位 px） */
  offsetTop: number
  /** 抽屉展示模式（'overlay' / 'push'） */
  mode: 'overlay' | 'push'
  /** 是否全屏模式（移动端独立页面） */
  fullscreen: boolean
}

/** 会话详情抽屉二级页标识 / ChatInfoDrawer secondary page key */
export type ChatInfoDrawerPage = 'members' | 'files' | null

/** 部分接管 `ChatInfoDrawer` section 插槽的 scope / Slot scope for ChatInfoDrawer section takeovers */
export interface ChatInfoDrawerSlotScope {
  /** 当前会话 */
  conversation: Conversation | null | undefined
  /** 是否群聊 */
  isGroup: boolean
  /** 群 ID（非群聊时为空字符串） */
  groupId: string
  /** 当前群信息 */
  group?: UiGroup
  /** 群成员列表 */
  members: UiGroupMember[]
  /** 群成员数 */
  memberCount: number
  /** 当前登录用户 ID */
  currentUserId: string
  /** 当前用户是否为群主 */
  isOwner: boolean
  /** 当前用户是否为管理员 */
  isAdmin: boolean
  /** 当前用户是否可添加成员 */
  canAddMember: boolean
  /** 群信息加载中 */
  loadingGroup: boolean
  /** 当前激活的二级页（null 为一级页） */
  activePage: ChatInfoDrawerPage
  /** 关闭当前二级页（返回一级页） */
  closeMemberList: () => void
  /** 关闭抽屉 */
  close: () => void
}
