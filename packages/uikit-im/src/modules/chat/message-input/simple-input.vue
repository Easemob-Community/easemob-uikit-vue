<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { MESSAGE_TYPE, useLocale, useToast } from '@easemob-community/uikit-core'
import { useResizable, useViewport } from '@easemob-community/uikit-core'
import { filterActiveMentions } from '../../../utils/mention'
import { EmInput as Input } from '@easemob-community/uikit-core'
import { EmButton as Button } from '@easemob-community/uikit-core'
import { EmIcon as Icon } from '@easemob-community/uikit-core'
import type { MultiBodySegmentInput } from '@easemob-community/uikit-core'
import { isDraftPreviewUrlRetained } from '../../../composables/use-conversation'
import type { ChatConfig, MentionContact } from '../types'
import VoicePanel from './components/voice-panel.vue'
import AttachmentDraftList from './components/attachment-draft-list.vue'
import type { MultiBodyAttachmentDraftItem } from './multi-body-draft'
import { buildMultiBodyInputs, createAttachmentDraft, rebaseAttachmentPositions, resolveSimpleInputHeightChange, revokeDraftPreviewUrls, shouldApplyAttachmentMetadata } from './multi-body-draft'
import { getClipboardAttachmentFiles, readVideoMetadata } from './attachment-draft'
import type { ClearInputDraftOptions, SimpleInputDraftSnapshot } from './input-draft'
import { cloneMessageInputDraftSnapshot } from './input-draft'

export interface SimpleInputProps {
  config?: ChatConfig['input']
  /** 是否启用 @提及 */
  enableMention?: boolean
  /** @提及选择弹层是否打开（打开时 Enter 优先用于选择联系人，不发送消息） */
  mentionOpen?: boolean
  /** 是否启用整框复合消息模式 */
  enableMultiBody?: boolean
  sending?: boolean
}

const props = withDefaults(defineProps<SimpleInputProps>(), {
  enableMultiBody: false,
  sending: false,
})

const emit = defineEmits<{
  (e: 'send', text: string, mentionList?: MentionContact[], bodies?: readonly MultiBodySegmentInput[]): void
  (e: 'send-file', type: 'image' | 'file' | 'video', files: FileList): void
  /** 粘贴剪贴板图片（截图/复制的图片），交由上层弹窗预览后发送 */
  (e: 'image-paste', files: File[]): void
  (e: 'emoji-click', anchor: HTMLElement): void
  (e: 'voice-start'): void
  (e: 'voice-end', duration: number): void
  (e: 'voice-cancel'): void
  (e: 'mention-trigger', anchor: HTMLElement, keyword: string): void
  (e: 'mention-close'): void
  (e: 'typing'): void
  (e: 'focus'): void
  /** 手动展开视觉态变化（拖拽/展开高度达到或低于 212px；供上层切换角标图标、关闭锚点弹层） */
  (e: 'expand-change', expanded: boolean): void
  /** 手动高度变化（null 表示退出拖拽/展开，恢复默认或内容自适应高度） */
  (e: 'height-change', height: number | null): void
  /** PC 录音模式开关变化（供上层隐藏卡片右上角展开角标等不相容 UI） */
  (e: 'voice-mode-change', active: boolean): void
  /** 点击工具栏翻译按钮（业务链路交由宿主接入） */
  (e: 'translation-click'): void
  /** 点击工具栏名片按钮（业务链路交由宿主接入） */
  (e: 'contact-card-click'): void
}>()

const { t } = useLocale()
const { show: showToast } = useToast()
const { isMobile } = useViewport()

/** 输入文本 */
const text = ref('')
const attachments = ref<MultiBodyAttachmentDraftItem[]>([])
const draftVersion = ref(0)
const attachmentGeneration = ref(0)
const pendingVideoMetadata = ref(0)
watch(text, (nextText, previousText) => {
  rebaseAttachmentPositions(attachments.value, previousText, nextText)
}, { flush: 'sync' })
watch([text, attachments], () => {
  draftVersion.value += 1
}, { deep: true })
const hasContent = computed(() => Boolean(text.value.trim()) || (props.enableMultiBody && attachments.value.length > 0))

/** 输入框风格 */
const style = computed(() => props.config?.style ?? 'toolbar-top')

/** 功能开关（translation/contactCard 默认关闭：仅渲染按钮，业务链路交由宿主接入） */
const features = computed(() => ({
  emoji: props.config?.features?.emoji !== false,
  image: props.config?.features?.image !== false,
  file: props.config?.features?.file !== false,
  voice: props.config?.features?.voice !== false,
  video: props.config?.features?.video !== false,
  translation: props.config?.features?.translation === true,
  contactCard: props.config?.features?.contactCard === true,
}))

/** 是否显示发送按钮：显式配置优先；未配置时 PC 隐藏（回车发送）、移动端显示 */
const showSendButton = computed(() => props.config?.showSendButton ?? !isMobile.value)

/** 组件根元素 ref（拖拽尺寸同步用） */
const rootRef = ref<HTMLElement>()

/**
 * 卡片 chrome 高度换算：root 内容高度 → 卡片总高度
 * （卡片 padding 上下各 var(--uikit-input-padding-y, 8px) + 1px border × 2，按 normal 密度档取值）
 */
const CARD_CHROME_PX = 18

/** 展开态卡片目标高度（设计稿 msg_input action=none 展开态 220px 框高 − 外层间距 8 = 212px） */
const EXPAND_CARD_HEIGHT = 212

/** 是否显示拖拽手柄（PC 且未通过 config 关闭；展开态也可拖拽，高度语义见 expandedVisual） */
const showResizeHandle = computed(() => !isMobile.value && props.config?.resizable !== false)

/** 输入区内容总高度（拖拽/展开后设置，null 表示默认或内容自适应高度） */
const customHeight = ref<number | null>(null)

const AUTO_GROW_MIN_HEIGHT = 24
const AUTO_GROW_DEFAULT_MAX_HEIGHT = 150
const INPUT_CHROME_HEIGHT = 36

/** 默认内容高度（卡片 126px 时的 root 高度初值 108 = 126 - 18 chrome：工具栏 28 + 间距 8 + 三行文本区 72，挂载后按实际测量值校准） */
const defaultContentHeight = ref(108)
const autoTextareaHeight = ref(AUTO_GROW_MIN_HEIGHT)
const autoContentHeight = computed(() => autoTextareaHeight.value + INPUT_CHROME_HEIGHT)
const autoGrowEnabled = computed(() => !isMobile.value && props.config?.autoGrow !== false)
const autoGrowMaxHeight = computed(() => {
  const configured = props.config?.maxHeight
  const maxHeight = typeof configured === 'number' && Number.isFinite(configured) && configured > 0
    ? configured
    : AUTO_GROW_DEFAULT_MAX_HEIGHT
  return Math.max(AUTO_GROW_MIN_HEIGHT, maxHeight)
})
const baseEffectiveHeight = computed(() => customHeight.value ?? (autoGrowEnabled.value ? autoContentHeight.value : defaultContentHeight.value))
const attachmentExtraHeight = computed(() => props.enableMultiBody && attachments.value.length > 0 ? 88 : 0)
const effectiveHeight = computed(() => baseEffectiveHeight.value + attachmentExtraHeight.value)

/**
 * 展开视觉态（仅拖拽与手动展开）：手动高度达到展开高度即视为「已展开」，
 * 内容自动增高不参与；角标据此切换 topright/spread（可放大）与 topright/singularity（可恢复）。
 */
const expandedVisual = computed(() => customHeight.value !== null && customHeight.value + CARD_CHROME_PX >= EXPAND_CARD_HEIGHT)

/** 拖拽手柄 ref */
const resizeHandleRef = ref<HTMLElement>()

const { size: resizeSize, isResizing } = useResizable(resizeHandleRef, {
  axis: 'vertical',
  min: 72,
  max: 480,
  // 手柄在输入卡片上缘：向上拖动增高（反向增量）
  invert: true,
  disabled: () => !showResizeHandle.value,
  onChange: (h) => {
    customHeight.value = Math.max(72, h - attachmentExtraHeight.value)
    emit('height-change', h)
    emit('expand-change', expandedVisual.value)
  },
})

watch(attachmentExtraHeight, (extraHeight) => {
  emit('height-change', resolveSimpleInputHeightChange(customHeight.value, extraHeight, effectiveHeight.value))
})

/** 根元素样式：内联 height 作为 flex-basis（flex: 1 1 auto 保留收缩能力，引用条在场时输入区可被挤压；过渡动画作用于 height） */
const rootStyle = computed<Record<string, string>>(() => ({
  height: `${effectiveHeight.value}px`,
}))

/** 同步拖拽起始尺寸为当前根元素实际高度（避免首次拖拽从 initial 跳变；过渡动画中调用取到中间值，恰好是继续拖拽的正确起点） */
function syncResizeSize() {
  nextTick(() => {
    if (rootRef.value)
      resizeSize.value = rootRef.value.clientHeight
  })
}

/** 角标点击：未展开 → 升到 212px；已展开（含拖拽超过 212）→ 恢复默认或内容自适应高度。内容与光标保留 */
function toggleExpand() {
  customHeight.value = expandedVisual.value ? null : EXPAND_CARD_HEIGHT - CARD_CHROME_PX
  emit('height-change', resolveSimpleInputHeightChange(customHeight.value, attachmentExtraHeight.value, effectiveHeight.value))
  emit('expand-change', expandedVisual.value)
  syncResizeSize()
  getInputEl()?.focus()
}

/** 是否使用多行文本 */
const isMultiline = computed(() => !isMobile.value)

/** 光标颜色：默认跟随主题色 */
const caretColorVar = computed(() => props.config?.caretColor || 'var(--uikit-primary)')

/** 文本选中背景色：未配置时使用主题选中色 token，跟随主题色 */
const selectionColorVar = computed(() => props.config?.selectionColor || 'var(--uikit-selection-bg)')

/** 最大输入长度 */
const maxLengthValue = computed(() => {
  const len = props.config?.maxLength
  return len && len > 0 ? len : undefined
})

/** 移动端是否正在录音（保持原有行为） */
const isMobileRecording = ref(false)

/** 是否处于录音模式（PC 端点击麦克风后进入） */
const isVoiceMode = ref(false)

// 录音模式变化同步给上层（卡片层右上角展开角标需随之隐藏/恢复）
watch(isVoiceMode, val => emit('voice-mode-change', val))

/** 已插入的 @提及列表 */
const mentionList = ref<MentionContact[]>([])

function getMultiBodyInputs(): readonly MultiBodySegmentInput[] {
  return buildMultiBodyInputs(text.value, attachments.value)
}

/** 发送消息 */
function handleSend() {
  if (props.mentionOpen || props.sending || !hasContent.value)
    return
  if (pendingVideoMetadata.value > 0) {
    showToast(t('message.multiBody.preparing', '正在读取视频信息，请稍后发送'), 'warning')
    return
  }
  const trimmed = text.value.trim()
  const activeMentions = filterActiveMentions(trimmed, mentionList.value)
  const bodies = props.enableMultiBody ? getMultiBodyInputs() : undefined
  emit('send', trimmed, activeMentions.length > 0 ? activeMentions : undefined, bodies)
}

/** 输入状态提示节流 */
let isTypingThrottled = false

/** 触发输入状态 */
function triggerTyping() {
  if (isTypingThrottled) {
    return
  }
  isTypingThrottled = true
  emit('typing')
  setTimeout(() => {
    isTypingThrottled = false
  }, 5000)
}

/** 输入事件处理 */
function onInput() {
  detectMention()
  triggerTyping()
}

/** 键盘事件 */
function onKeydown(e: KeyboardEvent) {
  // 手动展开视觉态（含拖拽超过 212px）下 Esc 恢复默认或内容自适应高度（mention 弹层打开时让弹层先处理 Esc）
  if (e.key === 'Escape' && expandedVisual.value && !props.mentionOpen) {
    e.preventDefault()
    toggleExpand()
    return
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (e.isComposing || e.keyCode === 229)
      return
    handleSend()
  }
}

/** 触发文件选择 */
const imageInputRef = ref<HTMLInputElement>()
const fileInputRef = ref<HTMLInputElement>()
const videoInputRef = ref<HTMLInputElement>()

function triggerFileInput(type: 'image' | 'file' | 'video') {
  const ref = type === 'image' ? imageInputRef : type === 'video' ? videoInputRef : fileInputRef
  ref.value?.click()
}

async function hydrateVideoMetadata(item: MultiBodyAttachmentDraftItem, generation: number) {
  pendingVideoMetadata.value += 1
  try {
    const metadata = await readVideoMetadata(item.file)
    if (shouldApplyAttachmentMetadata(item, attachments.value, generation, attachmentGeneration.value))
      Object.assign(item, metadata)
  }
  finally {
    pendingVideoMetadata.value -= 1
  }
}

function addAttachments(files: readonly File[]) {
  const generation = attachmentGeneration.value
  const position = getInputEl()?.selectionStart ?? text.value.length
  for (const file of files) {
    if (props.sending)
      return
    const type = file.type.startsWith('image/')
      ? MESSAGE_TYPE.IMAGE
      : file.type.startsWith('video/')
        ? MESSAGE_TYPE.VIDEO
        : MESSAGE_TYPE.FILE
    const item = createAttachmentDraft(file, type, {}, position)
    attachments.value.push(item)
    if (type === MESSAGE_TYPE.VIDEO)
      void hydrateVideoMetadata(item, generation)
  }
}

function removeAttachment(id: string) {
  if (props.sending)
    return
  const item = attachments.value.find(item => item.id === id)
  if (item && !isDraftPreviewUrlRetained(item.previewUrl))
    revokeDraftPreviewUrls([item])
  attachments.value = attachments.value.filter(item => item.id !== id)
}

let preservingSendPreviewUrls = false

function clearAttachments() {
  attachmentGeneration.value += 1
  if (!props.sending && !preservingSendPreviewUrls) {
    for (const url of getDraftPreviewUrls()) {
      if (!isDraftPreviewUrlRetained(url))
        URL.revokeObjectURL(url)
    }
  }
  attachments.value = []
}

async function onFileSelected(type: 'image' | 'file' | 'video', event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files
  if (!files || files.length === 0)
    return
  emit('send-file', type, files)
  input.value = ''
}

function onPaste(e: ClipboardEvent) {
  const data = e.clipboardData
  if (!data)
    return
  if (props.enableMultiBody) {
    const files = getClipboardAttachmentFiles(data, {
      image: features.value.image && props.config?.pasteImagePreview !== false,
      video: features.value.video,
      file: features.value.file,
    })
    if (files.length === 0)
      return
    if (!data.getData('text/plain'))
      e.preventDefault()
    void addAttachments(files)
    return
  }
  const files: File[] = []
  for (const item of Array.from(data.items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file)
        files.push(file)
    }
  }
  if (files.length === 0)
    return
  if (!features.value.image || props.config?.pasteImagePreview === false) {
    if (!data.getData('text/plain'))
      e.preventDefault()
    return
  }
  e.preventDefault()
  emit('image-paste', files)
}

/** 移动端语音录制（保持原有点击切换行为） */
function toggleMobileVoice() {
  if (isMobileRecording.value) {
    isMobileRecording.value = false
    emit('voice-end', 0)
  }
  else {
    isMobileRecording.value = true
    emit('voice-start')
  }
}

/** 统一的麦克风按钮点击处理 */
function onMicClick() {
  if (isMobile.value) {
    toggleMobileVoice()
  }
  else {
    isVoiceMode.value = true
  }
}

/** 表情按钮 ref */
const emojiBtnRef = ref<HTMLElement>()

/** 是否展开自定义面板（由 #input-panel 插槽使用） */
const showPanel = ref(false)

/** 切换自定义面板 */
function togglePanel() {
  showPanel.value = !showPanel.value
}

/** 关闭自定义面板 */
function closePanel() {
  showPanel.value = false
}

/** 输入框元素引用（textarea 或 Input 组件实例） */
const textareaRef = ref<HTMLTextAreaElement>()
const inputComponentRef = ref<InstanceType<typeof Input>>()

function clearAutoGrowStyles() {
  const el = textareaRef.value
  if (!el)
    return
  el.style.height = ''
  el.style.overflowY = ''
  el.style.flex = ''
}

function syncAutoGrowHeight() {
  const el = textareaRef.value
  if (!el || !autoGrowEnabled.value || customHeight.value !== null)
    return
  // 自适应态禁止 flex 拉伸；否则 height:auto 仍保持旧高度，scrollHeight 会被可视高度污染，清空后无法回缩。
  el.style.flex = '0 0 auto'
  el.style.height = 'auto'
  const contentHeight = el.scrollHeight
  const targetHeight = Math.min(Math.max(contentHeight, AUTO_GROW_MIN_HEIGHT), autoGrowMaxHeight.value)
  autoTextareaHeight.value = targetHeight
  el.style.height = `${targetHeight}px`
  el.style.overflowY = contentHeight > autoGrowMaxHeight.value ? 'auto' : 'hidden'
}

watch([text, autoGrowEnabled, autoGrowMaxHeight, customHeight], () => {
  if (autoGrowEnabled.value && customHeight.value === null)
    nextTick(syncAutoGrowHeight)
  else
    clearAutoGrowStyles()
})

let autoGrowObservedWidth: number | undefined
useResizeObserver(textareaRef, (entries) => {
  const width = entries[0]?.contentRect.width
  if (width === undefined || width === autoGrowObservedWidth)
    return
  autoGrowObservedWidth = width
  syncAutoGrowHeight()
})

/** 获取底层 input/textarea 元素 */
function getInputEl(): HTMLInputElement | HTMLTextAreaElement | undefined {
  return textareaRef.value || inputComponentRef.value?.inputRef || undefined
}

/** 获取 textarea/input 光标像素坐标 */
function getCaretCoordinates(el: HTMLInputElement | HTMLTextAreaElement, position: number) {
  const div = document.createElement('div')
  const style = getComputedStyle(el)
  const elRect = el.getBoundingClientRect()
  const props = ['fontSize', 'fontFamily', 'fontWeight', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'boxSizing', 'whiteSpace', 'wordWrap', 'width']
  props.forEach((p) => {
    div.style.setProperty(p, style.getPropertyValue(p))
  })
  // 将镜像 div 定位到输入框的视口位置，确保坐标计算正确
  div.style.position = 'fixed'
  div.style.left = `${elRect.left}px`
  div.style.top = `${elRect.top}px`
  div.style.visibility = 'hidden'
  div.style.height = 'auto'
  div.style.zIndex = '-9999'
  div.style.pointerEvents = 'none'
  div.textContent = el.value.substring(0, position)
  const span = document.createElement('span')
  span.textContent = el.value.substring(position) || '​'
  div.appendChild(span)
  document.body.appendChild(div)
  const rect = span.getBoundingClientRect()
  document.body.removeChild(div)
  return { left: rect.left, top: rect.top + rect.height }
}

/** 检测是否触发了 @提及 */
function detectMention() {
  if (!props.enableMention) {
    return
  }
  const el = getInputEl()
  if (!el) {
    return
  }
  const pos = el.selectionStart || 0
  const value = el.value

  // 从光标位置往前找 @ 符号
  let atPos = -1
  for (let i = pos - 1; i >= 0; i--) {
    if (value[i] === '@') {
      atPos = i
      break
    }
    // 遇到空格/换行说明前面没有 @ 了
    if (value[i] === ' ' || value[i] === '\n') {
      break
    }
  }

  // 没找到 @，关闭提及弹窗
  if (atPos === -1) {
    emit('mention-close')
    return
  }

  const keyword = value.substring(atPos + 1, pos)

  // 计算光标坐标并创建锚点
  const coords = getCaretCoordinates(el, pos)
  const anchor = document.createElement('div')
  anchor.style.position = 'fixed'
  anchor.style.left = `${coords.left}px`
  anchor.style.top = `${coords.top}px`
  anchor.style.width = '1px'
  anchor.style.height = '1px'
  anchor.style.pointerEvents = 'none'
  document.body.appendChild(anchor)

  emit('mention-trigger', anchor, keyword)
}

/** 在光标位置插入 @提及文本（替换已有的 @keyword） */
function insertMention(contact: MentionContact) {
  const el = getInputEl()
  if (!el) {
    return
  }

  const pos = el.selectionStart || 0
  const value = el.value

  // 往前找到 @ 的位置
  let atPos = pos - 1
  while (atPos >= 0 && value[atPos] !== '@') {
    atPos--
  }
  if (atPos < 0) {
    return
  }

  const before = value.substring(0, atPos)
  const after = value.substring(pos)
  text.value = `${before}@${contact.name} ${after}`

  // 记录 mention
  if (!mentionList.value.find(m => m.userId === contact.userId)) {
    mentionList.value.push(contact)
  }

  // 恢复光标位置
  nextTick(() => {
    const newPos = before.length + contact.name.length + 2 // @name + 空格
    el.setSelectionRange(newPos, newPos)
    el.focus()
  })
}

/** 在末尾追加 @提及 */
function appendMention(contact: MentionContact) {
  const el = getInputEl()
  if (!el)
    return
  const prefix = text.value.length > 0 && !text.value.endsWith(' ') ? ' ' : ''
  text.value = `${text.value}${prefix}@${contact.name} `
  if (!mentionList.value.find(m => m.userId === contact.userId)) {
    mentionList.value.push(contact)
  }
  nextTick(() => {
    el.focus()
    const newPos = text.value.length
    el.setSelectionRange(newPos, newPos)
  })
}

/** 点击表情按钮 */
function onEmojiClick() {
  if (emojiBtnRef.value) {
    emit('emoji-click', emojiBtnRef.value)
  }
}

/** 在光标位置插入 Emoji */
function insertEmoji(emoji: string) {
  const el = getInputEl()
  if (!el) {
    return
  }

  const start = el.selectionStart || 0
  const end = el.selectionEnd || 0
  const value = el.value

  text.value = value.substring(0, start) + emoji + value.substring(end)

  nextTick(() => {
    const newPos = start + emoji.length
    el.setSelectionRange(newPos, newPos)
    el.focus()
  })
}

/** 自动聚焦 + 拖拽起始尺寸同步 */
onMounted(() => {
  syncResizeSize()
  // 默认内容高度仅在挂载时校准一次（过渡动画中测量会拿到中间值，污染默认高度）
  nextTick(() => {
    if (rootRef.value && customHeight.value === null)
      defaultContentHeight.value = rootRef.value.clientHeight
    syncAutoGrowHeight()
  })
  if (props.config?.autoFocus) {
    const el = getInputEl()
    el?.focus()
  }
})

watch(() => props.enableMultiBody, (enabled) => {
  if (!enabled)
    clearAttachments()
})

/** 组件卸载时退出录音模式 */
onBeforeUnmount(() => {
  isVoiceMode.value = false
  attachmentGeneration.value += 1
  for (const url of getDraftPreviewUrls()) {
    if (!isDraftPreviewUrlRetained(url))
      URL.revokeObjectURL(url)
  }
  attachments.value = []
})

/** 设置输入文本 */
function setText(value: string) {
  text.value = value
  mentionList.value = []
  nextTick(() => {
    const el = getInputEl()
    el?.focus()
  })
}

/** 获取当前输入文本 */
function getText(): string {
  return text.value
}

function getDraftSnapshot(): SimpleInputDraftSnapshot | null {
  if (!hasContent.value)
    return null
  return cloneMessageInputDraftSnapshot({
    mode: 'simple',
    text: text.value,
    attachments: attachments.value,
    mentionList: mentionList.value,
  })
}

function restoreDraftSnapshot(snapshot: SimpleInputDraftSnapshot | null): void {
  attachmentGeneration.value += 1
  text.value = snapshot?.text || ''
  if (!snapshot) {
    attachments.value = []
    mentionList.value = []
    return
  }
  const restored = cloneMessageInputDraftSnapshot(snapshot)
  attachments.value = restored.attachments
  mentionList.value = restored.mentionList
  const generation = attachmentGeneration.value
  for (const item of attachments.value) {
    if (item.type === MESSAGE_TYPE.VIDEO && item.duration === undefined)
      void hydrateVideoMetadata(item, generation)
  }
}

function getDraftVersion() {
  return draftVersion.value
}

function getDraftPreviewUrls() {
  return attachments.value.map(item => item.previewUrl).filter(url => url.startsWith('blob:'))
}

function hasPreviewUrl(url: string) {
  return attachments.value.some(item => item.previewUrl === url)
}

function clearDraft(options: ClearInputDraftOptions = {}) {
  preservingSendPreviewUrls = options.preservePreviewUrls === true
  try {
    text.value = ''
    mentionList.value = []
    clearAttachments()
  }
  finally {
    preservingSendPreviewUrls = false
  }
}

/** 暴露方法（toggleExpand/expanded 供上层在卡片层渲染右上角展开角标） */
defineExpose({
  insertMention,
  appendMention,
  insertEmoji,
  setText,
  getText,
  getDraftSnapshot,
  restoreDraftSnapshot,
  getMultiBodyInputs,
  clearDraft,
  clearAttachments,
  getDraftVersion,
  getDraftPreviewUrls,
  hasPreviewUrl,
  toggleExpand,
  expanded: expandedVisual,
})
</script>

<template>
  <div
    ref="rootRef"
    class="simple-input"
    :class="{
      'simple-input--toolbar-bottom': style === 'toolbar-bottom',
      'simple-input--toolbar-top': style === 'toolbar-top',
      'simple-input--resizing': isResizing,
    }"
    :style="rootStyle"
    @paste="onPaste"
  >
    <!-- 工具栏：表情 / 图片 / 视频 / 文件 / 翻译 / 名片 / 语音（设计稿 msg_input 顺序），图标视觉间距 16px -->
    <div class="simple-input__toolbar">
      <div v-if="features.emoji" ref="emojiBtnRef" class="simple-input__tool-btn" @click="onEmojiClick">
        <Icon name="circle/face" :size="20" />
      </div>
      <div v-if="features.image" class="simple-input__tool-btn" @click="triggerFileInput('image')">
        <Icon name="rect/img" :size="20" />
      </div>
      <div v-if="features.video" class="simple-input__tool-btn" @click="triggerFileInput('video')">
        <Icon name="rect/triangle" :size="20" />
      </div>
      <div v-if="features.file" class="simple-input__tool-btn" @click="triggerFileInput('file')">
        <Icon name="folder" :size="20" />
      </div>
      <div v-if="features.translation" class="simple-input__tool-btn" :title="t('chat.input.translate', '翻译')" @click="emit('translation-click')">
        <Icon name="dict" :size="20" />
      </div>
      <div v-if="features.contactCard" class="simple-input__tool-btn" :title="t('chat.input.contactCard', '发送名片')" @click="emit('contact-card-click')">
        <Icon name="person/card" :size="20" />
      </div>
      <div v-if="features.voice" class="simple-input__tool-btn" @click="onMicClick">
        <Icon name="mic/dot" :size="20" />
      </div>
      <slot name="toolbar-extra" :toggle-panel="togglePanel" :show-panel="showPanel" :close-panel="closePanel" />
    </div>

    <!-- 输入区域 -->
    <div class="simple-input__field-area">
      <!-- 正常输入（PC 端或移动端非录音模式） -->
      <template v-if="!isMobileRecording">
        <Input
          v-if="!isMultiline"
          ref="inputComponentRef"
          v-model="text"
          :placeholder="t('chat.placeholder')"
          :maxlength="maxLengthValue"
          class="simple-input__field"
          @submit="handleSend"
          @input="onInput"
          @focus="emit('focus')"
        />
        <textarea
          v-else
          ref="textareaRef"
          v-model="text"
          class="simple-input__textarea"
          :placeholder="t('chat.placeholder')"
          :maxlength="maxLengthValue"
          @keydown="onKeydown"
          @input="onInput"
          @focus="emit('focus')"
        />
        <AttachmentDraftList
          v-if="enableMultiBody"
          :items="attachments"
          :disabled="sending"
          @remove="removeAttachment"
        />
      </template>

      <!-- 移动端语音录制按钮 -->
      <div v-else class="simple-input__voice-btn-mobile">
        {{ t('chat.voice.releaseEnd') }}
      </div>
    </div>

    <!-- PC 端录音面板：覆盖整个输入区（含功能栏），与输入框等高 -->
    <VoicePanel
      v-if="isVoiceMode && !isMobile"
      class="simple-input__voice-overlay"
      :active="isVoiceMode"
      @update:active="isVoiceMode = $event"
      @start="emit('voice-start')"
      @end="(d) => emit('voice-end', d)"
      @cancel="emit('voice-cancel')"
    />

    <!-- 自定义面板：由 #input-panel 插槽填充 -->
    <div v-if="showPanel" class="simple-input__panel">
      <slot name="input-panel" :show-panel="showPanel" :close-panel="closePanel" />
    </div>

    <!-- 发送按钮 -->
    <div v-if="showSendButton" class="simple-input__actions">
      <Button
        type="primary"
        size="small"
        :loading="sending"
        :disabled="sending || pendingVideoMetadata > 0 || !hasContent"
        @click="handleSend"
      >
        {{ t('chat.send') }}
      </Button>
    </div>

    <!-- 拖拽手柄：输入卡片上缘拖动调整整体高度（仅 PC） -->
    <div
      v-if="showResizeHandle"
      ref="resizeHandleRef"
      class="simple-input__resize-handle"
    />

    <!-- 隐藏的文件输入 -->
    <input
      ref="imageInputRef"
      type="file"
      accept="image/*"
      :multiple="enableMultiBody"
      style="display: none"
      @change="onFileSelected('image', $event)"
    >
    <input
      ref="videoInputRef"
      type="file"
      accept="video/*"
      :multiple="enableMultiBody"
      style="display: none"
      @change="onFileSelected('video', $event)"
    >
    <input
      ref="fileInputRef"
      type="file"
      :multiple="enableMultiBody"
      style="display: none"
      @change="onFileSelected('file', $event)"
    >
  </div>
</template>

<style scoped>
.simple-input {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--uikit-container-gap, 8px);
  background-color: transparent;
  /* basis 取内联 height（固定模式 108 / 内容自适应 60 起 / 展开 194 / 拖拽值），shrink 保留：引用条在场时输入区可被挤压 */
  flex: 1 1 auto;
  min-height: 0;
  /* 展开/收起（角标点击、Esc）平滑过渡；拖拽跟手时经 --resizing 关闭 */
  transition: height var(--uikit-anim-duration) var(--uikit-anim-easing);
}

.simple-input--resizing {
  transition: none;
}

/* 工具栏在下：输入框在上 */
.simple-input--toolbar-bottom {
  flex-direction: column-reverse;
}

/* 工具栏在上：输入框在下 */
.simple-input--toolbar-top {
  flex-direction: column;
}

.simple-input__toolbar {
  display: flex;
  align-items: center;
  /* 28px 热区 + 8px 间距 = 图标视觉间距 16px（设计稿 msg_input actions 行：20px 图标 + 16px 间距） */
  gap: 8px;
  flex-shrink: 0;
}

.simple-input__tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--uikit-components-radius, 6px);
  cursor: pointer;
  color: var(--uikit-text-secondary);
  transition:
    background-color var(--uikit-anim-duration) var(--uikit-anim-easing),
    color var(--uikit-anim-duration) var(--uikit-anim-easing);
  flex-shrink: 0;
}

@media (hover: hover) {
  .simple-input__tool-btn:hover {
    background-color: var(--uikit-bg-hover);
    color: var(--uikit-text-primary);
  }
}

.simple-input__field-area {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--uikit-container-gap, 8px);
  position: relative;
}

/* 拖拽手柄：输入卡片上边缘命中区（仅光标提示，不画视觉线）；上探过卡片 padding-top 与 1px border */
.simple-input__resize-handle {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(-1 * var(--uikit-input-padding-y, 8px) - 1px);
  height: 8px;
  z-index: 2;
  cursor: row-resize;
  touch-action: none;
}

.simple-input__field {
  flex: 1;
}

.simple-input__textarea {
  flex: 1;
  width: 100%;
  box-sizing: border-box;
  min-height: 0;
  /* 内边距由卡片层提供（--uikit-input-padding-y/x），文本与工具栏图标共用卡片左缘（设计稿 px-12 py-8） */
  padding: 0;
  border: none;
  border-radius: var(--uikit-components-radius, 8px);
  font-size: var(--uikit-font-size-15);
  outline: none;
  background-color: transparent;
  color: var(--uikit-text-primary);
  resize: none;
  font-family: inherit;
  line-height: 1.5;
}

.simple-input__textarea::placeholder {
  /* 占位文字比正文（15px）小一档，对齐抽屉假搜索框 13px 的观感 */
  font-size: var(--uikit-font-size-13);
  color: var(--uikit-text-tertiary, #919BA1);
}

.simple-input__textarea {
  caret-color: v-bind(caretColorVar);
}

.simple-input__textarea::selection {
  background-color: v-bind(selectionColorVar);
}

/* 覆盖 Input 组件的样式：融入 card 容器，去掉内边框 */
:deep(.uikit-input__field) {
  caret-color: v-bind(caretColorVar);
  border: none;
  background-color: transparent;
}

:deep(.uikit-input__field:focus) {
  border-color: transparent;
}

:deep(.uikit-input__field::selection) {
  background-color: v-bind(selectionColorVar);
}

/* PC 录音面板：绝对覆盖整个输入区（含功能栏），与输入框等高 */
.simple-input__voice-overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  min-height: 0;
  border: none;
}

.simple-input__voice-btn-mobile {
  flex: 1;
  padding: 10px 16px;
  border-radius: var(--uikit-input-radius, 999px);
  background-color: var(--uikit-input-bg);
  border: 1px solid var(--uikit-border-color);
  text-align: center;
  font-size: var(--uikit-font-size-13);
  color: var(--uikit-text-primary);
  cursor: pointer;
  user-select: none;
}

.simple-input__voice-btn-mobile:active {
  background-color: var(--uikit-bg-hover);
}

.simple-input__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 8px 4px 4px 0;
  flex-shrink: 0;
}

.simple-input__panel {
  border-top: 1px solid var(--uikit-border-color);
  padding-top: 8px;
}
</style>
