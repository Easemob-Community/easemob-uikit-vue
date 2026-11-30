import { ref } from 'vue'
import { MESSAGE_EXT_KEY, MESSAGE_TYPE } from '@easemob-community/uikit-core'
import type { CustomMessageBody, FileMessageBody, ImageMessageBody, TextMessageBody, UiMessage, VoiceMessageBody } from '@easemob-community/uikit-core'
import { chineseMessagePreviewLabels, resolveMultiBodyPreview } from '../utils/resolve-last-message-text'

/** 语音时长格式化：12'28''（分'秒''），与设计师引用样式稿一致 */
function formatVoiceQuoteDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0)
    return ''
  const total = Math.round(seconds)
  const m = Math.floor(total / 60)
  const s = String(total % 60).padStart(2, '0')
  return `${m}'${s}''`
}

/** 引用消息协议类型（ext.msgQuote） */
export interface MsgQuotePayload {
  /** 原消息 ID（优先 mid，其次 id） */
  msgID: string
  /** 预览文本 */
  msgPreview: string
  /** 发送人显示名 / ID */
  msgSender: string
  /** 原消息类型 */
  msgType: 'text' | 'image' | 'video' | 'file' | 'voice' | 'custom' | 'location' | 'cmd' | 'multi_body'
  /** 图片/视频类消息的缩略图 URL，用于在引用卡片中直接展示原图/缩略图 */
  msgThumbUrl?: string
}

/** 模块级单例：当前输入框中正在引用的消息 */
const quotedMessage = ref<UiMessage | null>(null)

/** 模块级单例：当前需要闪烁高亮的消息 ID（mid 或 id 任一即可） */
const highlightedMessageId = ref<string>('')

/** 模块级单例：定位请求 token —— 列表端 watch 该值进行滚动定位与未找到提示 */
const locateRequest = ref<{ msgID: string, block: ScrollLogicalPosition, token: number } | null>(null)

/** 生成引用预览文本（使用 [] 兜底标签，去掉 emoji/icon 前缀） */
export function getQuotePreview(message: UiMessage): string {
  switch (message.type) {
    case MESSAGE_TYPE.TEXT:
      return (message.body as TextMessageBody).content || ''
    case MESSAGE_TYPE.IMAGE:
      // 表情包（sticker/GIF，ext.isSticker 标记）按表情预览，与普通图片区分
      return message.ext?.[MESSAGE_EXT_KEY.IS_STICKER] === true ? '[表情]' : '[图片]'
    case MESSAGE_TYPE.VOICE: {
      // 带上时长：[语音]12'28''；时长缺失时退化为 [语音]
      const duration = formatVoiceQuoteDuration((message.body as VoiceMessageBody).duration)
      return duration ? `[语音]${duration}` : '[语音]'
    }
    case MESSAGE_TYPE.VIDEO:
      return '[视频]'
    case MESSAGE_TYPE.FILE: {
      const filename = (message.body as FileMessageBody).filename
      return filename ? `[文件]${filename}` : '[文件]'
    }
    case MESSAGE_TYPE.LOCATION:
      return '[位置]'
    case MESSAGE_TYPE.CUSTOM: {
      // 按 event 查共享映射（与会话列表摘要一致，如名片 userCard → [名片]）
      const event = (message.body as CustomMessageBody).event || ''
      return chineseMessagePreviewLabels.custom[event] || chineseMessagePreviewLabels.customFallback
    }
    case MESSAGE_TYPE.CMD:
      return '[指令]'
    case MESSAGE_TYPE.MULTI_BODY:
      return resolveMultiBodyPreview(message, chineseMessagePreviewLabels)
    default:
      return '[消息]'
  }
}

/** 构造 ext.msgQuote（仅返回 { msgQuote } 片段，调用方可与其他 ext 合并） */
export function buildQuoteExt(message: UiMessage): { msgQuote: MsgQuotePayload } {
  const msgID = message.msgServerId || message.msgLocalId
  const payload: MsgQuotePayload = {
    msgID,
    msgPreview: getQuotePreview(message),
    msgSender: message.from || '',
    msgType: message.type as MsgQuotePayload['msgType'],
  }

  // 图片/视频消息：把可展示的原图/缩略图 URL 带入引用卡片，接收方无需加载原消息也能看到缩略图
  if (message.type === MESSAGE_TYPE.IMAGE) {
    const body = message.body as ImageMessageBody
    payload.msgThumbUrl = body.originalImageUrl || body.thumbnailUrl || body.localUrl || ''
  }
  else if (message.type === MESSAGE_TYPE.VIDEO) {
    const body = message.body as { thumbnailUrl?: string }
    payload.msgThumbUrl = body.thumbnailUrl || ''
  }

  return { msgQuote: payload }
}

/**
 * 消息引用全局状态 hook
 * - 列表端通过 setQuote 写入待引用消息
 * - 输入框端通过 quotedMessage 读取并展示 QuoteBar
 * - 发送后调用 clearQuote 清空状态
 * - 气泡内引用卡片点击通过 requestLocate 触发定位/闪烁，列表端 watch locateRequest 处理
 */
export function useQuote() {
  function setQuote(message: UiMessage) {
    quotedMessage.value = message
  }

  function clearQuote() {
    quotedMessage.value = null
  }

  /** 触发一次定位请求：携带递增 token 让列表端 watch 即使相同 msgID 也能触发；block 默认居中 */
  function requestLocate(msgID: string, block: ScrollLogicalPosition = 'center') {
    if (!msgID)
      return
    locateRequest.value = { msgID, block, token: Date.now() }
  }

  /** 设置闪烁的消息 ID；传空字符串则取消闪烁 */
  function setHighlight(msgID: string) {
    highlightedMessageId.value = msgID
  }

  return {
    quotedMessage,
    highlightedMessageId,
    locateRequest,
    setQuote,
    clearQuote,
    requestLocate,
    setHighlight,
    buildQuoteExt,
    getQuotePreview,
  }
}
