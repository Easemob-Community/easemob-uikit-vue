// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import type { App } from 'vue'
import { createPinia } from 'pinia'
import { CONVERSATION_TYPE, CORE_UIKIT_CONTEXT_KEY, MESSAGE_TYPE } from '@easemob-community/uikit-core'
import type { CoreUIKitContext, UiMessage } from '@easemob-community/uikit-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MessageInput from './index.vue'
import type { ChatConfig } from '../types'

const state = vi.hoisted(() => ({
  mobile: false,
  currentConversation: undefined as any,
  quotedMessage: undefined as any,
  editingMessage: undefined as any,
  inputEmit: undefined as undefined | ((event: any, ...args: any[]) => void),
  mentionPickerProps: undefined as any,
  mentionLoadMore: undefined as undefined | (() => void),
  modalConfirm: undefined as undefined | (() => void),
  emojiStickerSelect: undefined as undefined | ((sticker: { key: string, url: string }, packId: string) => void),
  errorHandler: vi.fn(),
  sendSuccess: vi.fn(),
  clearDraft: vi.fn(),
  restoreDraft: vi.fn(),
  recoverDraft: vi.fn(),
  draftSnapshot: null as any,
  multiBodyCapability: false,
  sendTextMessage: vi.fn(),
  sendImageMessage: vi.fn(),
  sendFileMessage: vi.fn(),
  sendAudioMessage: vi.fn(),
  sendVideoMessage: vi.fn(),
  sendCmdMessage: vi.fn(),
  sendMultiBodyMessage: vi.fn(),
  modifyTextMessage: vi.fn(),
  exitEditMode: vi.fn(),
  clearQuote: vi.fn(),
  showToast: vi.fn(),
  resolveSdkErrorMessage: vi.fn(),
  decodeAudioData: vi.fn(),
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
  },
  recorders: [] as any[],
  streams: [] as any[],
}))

vi.mock('../../../composables/use-chat', () => ({
  useChat: () => ({
    currentConversation: state.currentConversation,
    editingMessage: state.editingMessage,
    sendTextMessage: state.sendTextMessage,
    sendImageMessage: state.sendImageMessage,
    sendFileMessage: state.sendFileMessage,
    sendAudioMessage: state.sendAudioMessage,
    sendVideoMessage: state.sendVideoMessage,
    sendCmdMessage: state.sendCmdMessage,
    sendMultiBodyMessage: state.sendMultiBodyMessage,
    modifyTextMessage: state.modifyTextMessage,
    exitEditMode: state.exitEditMode,
  }),
}))

vi.mock('../../../composables/use-conversation', () => ({
  useConversation: () => ({ loadInputDraft: vi.fn(() => undefined) }),
  useInputDraftRecovery: () => (conversationId: string, draft: unknown) => ({
    isCurrent: () => true,
    recover: () => state.recoverDraft(conversationId, draft),
    release: () => {},
  }),
  isDraftPreviewUrlRetained: () => false,
}))

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({
    features: { enableTyping: false },
    capabilities: { groupReadReceipt: false, multiBodyMessage: state.multiBodyCapability },
  }),
}))

vi.mock('../../../composables/use-quote', () => ({
  useQuote: () => ({
    quotedMessage: state.quotedMessage,
    clearQuote: state.clearQuote,
    buildQuoteExt: (message: UiMessage) => ({ msgQuote: { msgID: message.msgServerId || message.msgLocalId } }),
  }),
}))

vi.mock('../../../composables/use-chat-plugin', () => ({
  provideMessageInputPluginContext: vi.fn(),
}))

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  const { defineComponent } = await import('vue')
  return {
    ...actual,
    EmModal: defineComponent({
      emits: ['confirm', 'cancel', 'update:show'],
      setup(_, { emit }) {
        state.modalConfirm = () => emit('confirm')
        return () => null
      },
    }),
    EmPopup: defineComponent({
      inheritAttrs: false,
      setup(_, { slots }) {
        return () => slots.default?.()
      },
    }),
    EmEmojiPicker: defineComponent({
      emits: ['select-sticker'],
      setup(_, { emit }) {
        state.emojiStickerSelect = (sticker, packId) => emit('select-sticker', sticker, packId)
        return () => null
      },
    }),
    createLogger: () => state.logger,
    useViewport: () => ({ isMobile: ref(state.mobile) }),
    useToast: () => ({ show: state.showToast }),
    useLocale: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
    resolveSdkErrorMessage: (error: unknown, fallback: string, t: unknown) => state.resolveSdkErrorMessage(error, fallback, t),
  }
})

vi.mock('./simple-input.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      emits: [
        'send',
        'send-file',
        'image-paste',
        'emoji-click',
        'voice-start',
        'voice-end',
        'voice-cancel',
        'mention-trigger',
        'mention-close',
        'expand-change',
        'height-change',
        'voice-mode-change',
        'translation-click',
        'contact-card-click',
        'focus',
        'typing',
        'sticker-select',
      ],
      setup(_, { emit, expose }) {
        state.inputEmit = emit
        expose({
          getDraftVersion: () => 0,
          getDraftSnapshot: () => state.draftSnapshot,
          getDraftPreviewUrls: () => [],
          clearDraft: state.clearDraft,
          restoreDraftSnapshot: state.restoreDraft,
          hasPreviewUrl: () => false,
        })
        return () => h('div')
      },
    }),
  }
})

vi.mock('./rich-input.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      emits: ['send', 'send-file', 'emoji-click', 'mention-trigger', 'mention-close', 'expand-change', 'focus', 'typing'],
      setup(_, { emit, expose }) {
        state.inputEmit = emit
        expose({
          getDraftVersion: () => 0,
          getDraftSnapshot: () => state.draftSnapshot,
          getDraftPreviewUrls: () => [],
          clearDraft: state.clearDraft,
          restoreDraftSnapshot: state.restoreDraft,
          hasPreviewUrl: () => false,
        })
        return () => h('div')
      },
    }),
  }
})

vi.mock('../quote/quote-bar.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ setup: () => () => null }) }
})

vi.mock('../mention/mention-picker.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: ['virtual', 'hasMore', 'loadingMore'],
      emits: ['load-more'],
      setup(props, { emit }) {
        state.mentionPickerProps = props
        state.mentionLoadMore = () => emit('load-more')
        return () => null
      },
    }),
  }
})

let app: App | undefined
let host: HTMLDivElement | undefined

function audioBuffer() {
  return {
    numberOfChannels: 1,
    sampleRate: 8000,
    length: 1,
    getChannelData: () => new Float32Array([0]),
  }
}

function quote(id: string): UiMessage {
  return {
    msgServerId: id,
    msgLocalId: id,
    type: MESSAGE_TYPE.TEXT,
    body: { content: id },
    from: 'user-a',
  } as unknown as UiMessage
}

function inputSnapshot(mode: 'simple' | 'rich', text = 'hello') {
  if (mode === 'simple') {
    return { mode, text, attachments: [], mentionList: [] }
  }
  return {
    mode,
    document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
    inlineImageFiles: new Map(),
    inlineImageBlobUrls: new Set(),
    attachments: [],
    copiedAttachmentInputs: new Map(),
    mentionList: [],
  }
}

async function flushAsync() {
  for (let index = 0; index < 10; index++) {
    await Promise.resolve()
    await nextTick()
  }
}

function mountInput(config: ChatConfig = {}, extraProps: Record<string, unknown> = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MessageInput, { config, ...extraProps, onSendSuccess: state.sendSuccess }),
  })
  app.use(createPinia())
  app.config.errorHandler = state.errorHandler
  app.provide(CORE_UIKIT_CONTEXT_KEY, {
    h5: {
      viewport: { width: ref(1024), height: ref(768) },
      visibleHeight: ref(768),
      viewportOffsetTop: ref(0),
      isMobile: ref(state.mobile),
      keyboardHeight: ref(0),
      isKeyboardOpen: ref(false),
      safeAreaInsets: ref({ top: 0, right: 0, bottom: 0, left: 0 }),
    },
  } as unknown as CoreUIKitContext)
  app.mount(host)
}

async function startVoice(count = 1) {
  state.inputEmit?.('voice-start')
  await vi.waitFor(() => expect(state.recorders).toHaveLength(count))
}

async function endVoice() {
  state.inputEmit?.('voice-end', 1)
  await vi.waitFor(() => expect(state.decodeAudioData).toHaveBeenCalledOnce())
}

beforeEach(() => {
  state.mobile = false
  state.currentConversation = ref({ id: 'conversation-a', type: CONVERSATION_TYPE.SINGLECHAT })
  state.quotedMessage = ref<UiMessage | null>(null)
  state.editingMessage = ref(null)
  state.inputEmit = undefined
  state.mentionPickerProps = undefined
  state.mentionLoadMore = undefined
  state.modalConfirm = undefined
  state.emojiStickerSelect = undefined
  state.errorHandler = vi.fn()
  state.sendSuccess = vi.fn()
  state.draftSnapshot = null
  state.recoverDraft.mockClear()
  state.clearDraft = vi.fn(() => {
    state.draftSnapshot = null
  })
  state.restoreDraft = vi.fn((snapshot) => {
    state.draftSnapshot = snapshot
  })
  state.multiBodyCapability = false
  state.recorders = []
  state.streams = []
  state.clearQuote = vi.fn(() => {
    state.quotedMessage.value = null
  })
  state.sendTextMessage = vi.fn(async () => ({ id: 'text-message' }))
  state.sendMultiBodyMessage = vi.fn(async () => ({ id: 'multi-body-message' }))
  state.sendImageMessage = vi.fn(async (file: File | string) => ({ id: typeof file === 'string' ? file : file.name }))
  state.sendVideoMessage = vi.fn(async (file: File) => ({ id: file.name }))
  state.sendFileMessage = vi.fn(async (file: File) => ({ id: file.name }))
  state.sendAudioMessage = vi.fn(async () => ({ id: 'voice-message' }))
  state.resolveSdkErrorMessage = vi.fn((error: unknown) => `resolved: ${(error as Error).message}`)
  state.decodeAudioData = vi.fn(async () => audioBuffer())

  class FakeMediaRecorder {
    state = 'inactive'
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null

    constructor() {
      state.recorders.push(this)
    }

    start() {
      this.state = 'recording'
      this.ondataavailable?.({ data: new Blob(['voice'], { type: 'audio/webm' }) })
    }

    stop() {
      this.state = 'inactive'
      void this.onstop?.()
    }
  }

  class FakeAudioContext {
    decodeAudioData() {
      return state.decodeAudioData()
    }

    close() {
      return Promise.resolve()
    }
  }

  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('AudioContext', FakeAudioContext)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        const track = { stop: vi.fn() }
        const stream = { track, getTracks: () => [track] }
        state.streams.push(stream)
        return stream
      }),
    },
  })
  Object.defineProperty(Blob.prototype, 'arrayBuffer', {
    configurable: true,
    value: vi.fn(async () => new ArrayBuffer(8)),
  })
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn((file: File) => `blob:${file.name}`),
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  delete (URL as any).createObjectURL
  delete (URL as any).revokeObjectURL
})

async function expectResolverFailure(options: {
  config?: ChatConfig
  mode: 'sync' | 'async'
  trigger: () => void
  getSendMock: () => ReturnType<typeof vi.fn>
  usesInputDraft?: boolean
}) {
  const error = new Error(`${options.mode} extension failed`)
  const resolveExt = vi.fn(options.mode === 'sync'
    ? () => { throw error }
    : () => Promise.reject(error))
  const beforeSend = vi.fn(() => true)
  const afterSend = vi.fn()
  mountInput({
    ...options.config,
    hooks: { ...options.config?.hooks, resolveExt, beforeSend, afterSend },
  })
  const originalQuote = quote('quote-a')
  state.quotedMessage.value = originalQuote

  options.trigger()
  await flushAsync()

  expect(options.getSendMock()).not.toHaveBeenCalled()
  expect(beforeSend).not.toHaveBeenCalled()
  expect(afterSend).not.toHaveBeenCalled()
  if (options.usesInputDraft === false) {
    expect(state.clearDraft).not.toHaveBeenCalled()
    expect(state.restoreDraft).not.toHaveBeenCalled()
  }
  else {
    expect(state.clearDraft).toHaveBeenCalledOnce()
    expect(state.restoreDraft).toHaveBeenCalledWith(null)
  }
  expect(state.quotedMessage.value).toEqual(originalQuote)
  expect(state.errorHandler).not.toHaveBeenCalled()
  expect(state.resolveSdkErrorMessage).toHaveBeenCalledWith(error, 'message.send.failed', expect.any(Function))
  expect(state.showToast).toHaveBeenCalledOnce()
  expect(state.showToast).toHaveBeenCalledWith(`resolved: ${error.message}`, 'error')
}

async function confirmPastedFiles(files: File[]) {
  state.inputEmit?.('image-paste', files)
  await nextTick()
  expect(state.modalConfirm).toBeTypeOf('function')
  state.modalConfirm?.()
  await flushAsync()
}

describe('resolveExt send error boundary', () => {
  it.each(['sync', 'async'] as const)('text %s resolver failure stays inside the send boundary', async (mode) => {
    await expectResolverFailure({
      mode,
      trigger: () => state.inputEmit?.('send', 'hello'),
      getSendMock: () => state.sendTextMessage,
    })
  })

  it.each(['sync', 'async'] as const)('multi-body %s resolver failure stays inside the send boundary', async (mode) => {
    state.multiBodyCapability = true
    await expectResolverFailure({
      mode,
      config: { input: { features: { multiBody: true } } },
      trigger: () => state.inputEmit?.('send', 'hello', undefined, [
        { type: MESSAGE_TYPE.TEXT, content: 'hello' },
        { type: MESSAGE_TYPE.TEXT, content: 'world' },
      ]),
      getSendMock: () => state.sendMultiBodyMessage,
    })
  })

  it.each(['sync', 'async'] as const)('remote image %s resolver failure stays inside the send boundary', async (mode) => {
    state.multiBodyCapability = true
    await expectResolverFailure({
      mode,
      config: { input: { features: { multiBody: true } } },
      trigger: () => state.inputEmit?.('send', '', undefined, [
        { type: MESSAGE_TYPE.IMAGE, originalUrl: 'https://example.com/image.png' },
      ]),
      getSendMock: () => state.sendImageMessage,
    })
  })

  it('表情上传完成时仍通知原会话', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    let finish!: (message: { id: string }) => void
    state.sendImageMessage = vi.fn(() => new Promise<{ id: string }>((resolve) => { finish = resolve }))
    mountInput()
    state.emojiStickerSelect?.({ key: 'sticker-a', url: 'https://example.com/a.png' }, 'pack-a')
    await vi.waitFor(() => expect(state.sendImageMessage).toHaveBeenCalledOnce())
    state.currentConversation.value = { id: 'conversation-b', type: CONVERSATION_TYPE.SINGLECHAT }
    finish({ id: 'sticker-message' })
    await flushAsync()
    expect(state.sendSuccess).toHaveBeenCalledWith('conversation-a')
  })

  it.each(['sync', 'async'] as const)('sticker %s resolver failure stays inside the send boundary', async (mode) => {
    await expectResolverFailure({
      mode,
      trigger: () => state.emojiStickerSelect?.({ key: 'sticker-a', url: 'https://example.com/sticker.png' }, 'pack-a'),
      getSendMock: () => state.sendImageMessage,
      usesInputDraft: false,
    })
  })
})

describe('H5 文本发送', () => {
  it('切换会话导致发送取消时保留 H5 原文草稿', async () => {
    state.mobile = true
    let finish!: (allow: boolean) => void
    const beforeSend = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve }))
    mountInput({ hooks: { beforeSend } })
    const textarea = host!.querySelector('textarea')!
    textarea.value = '  hello  '
    textarea.dispatchEvent(new Event('input'))
    await nextTick()
    host!.querySelector<HTMLButtonElement>('.h5-input__icon-btn--send')!.click()
    await vi.waitFor(() => expect(beforeSend).toHaveBeenCalledOnce())

    state.currentConversation.value = { id: 'conversation-b', type: CONVERSATION_TYPE.SINGLECHAT }
    await nextTick()
    textarea.value = 'new draft'
    textarea.dispatchEvent(new Event('input'))
    finish(true)
    await flushAsync()

    expect(state.sendTextMessage).not.toHaveBeenCalled()
    expect(textarea.value).toBe('new draft')
    expect(state.recoverDraft).toHaveBeenCalledWith('conversation-a', { text: '  hello  ', preview: '  hello  ', h5Mentions: [] })
  })

  it.each(['', 'new draft'])('异步拦截后仅回填空输入，后续输入为 %s', async (nextText) => {
    state.mobile = true
    let finish!: (allow: boolean) => void
    const pending = new Promise<boolean>((resolve) => { finish = resolve })
    mountInput({ hooks: { beforeSend: () => pending } })
    const textarea = host!.querySelector('textarea')!
    textarea.value = '  hello  '
    textarea.dispatchEvent(new Event('input'))
    await nextTick()
    host!.querySelector<HTMLButtonElement>('.h5-input__icon-btn--send')!.click()
    await nextTick()
    expect(textarea.value).toBe('')
    textarea.value = nextText
    textarea.dispatchEvent(new Event('input'))
    finish(false)
    await flushAsync()
    expect(textarea.value).toBe(nextText || '  hello  ')
    expect(state.sendTextMessage).not.toHaveBeenCalled()
    expect(state.errorHandler).not.toHaveBeenCalled()
  })
})

describe('optimistic input draft send', () => {
  it.each(['simple', 'rich'] as const)('clears the %s draft before a pending text send settles', async (mode) => {
    let finishSend: ((message: { id: string }) => void) | undefined
    state.sendTextMessage = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      finishSend = resolve
    }))
    state.draftSnapshot = inputSnapshot(mode)
    mountInput({ input: { mode } })

    state.inputEmit?.('send', 'hello')
    expect(state.clearDraft).toHaveBeenCalledOnce()
    expect(state.clearDraft).toHaveBeenCalledWith({ preservePreviewUrls: true })
    expect(state.draftSnapshot).toBeNull()
    await vi.waitFor(() => expect(state.sendTextMessage).toHaveBeenCalledOnce())

    finishSend?.({ id: 'text-message' })
    await flushAsync()
    expect(state.restoreDraft).not.toHaveBeenCalled()
    expect(state.sendSuccess).toHaveBeenCalledWith('conversation-a')
  })

  it.each(['simple', 'rich'] as const)('restores the captured %s snapshot when sending fails', async (mode) => {
    const snapshot = inputSnapshot(mode)
    state.draftSnapshot = snapshot
    state.sendTextMessage = vi.fn(async () => {
      throw new Error('network failed')
    })
    mountInput({ input: { mode } })

    state.inputEmit?.('send', 'hello')
    await flushAsync()

    expect(state.clearDraft).toHaveBeenCalledOnce()
    expect(state.restoreDraft).toHaveBeenCalledWith(snapshot)
    expect(state.draftSnapshot).toEqual(snapshot)
    expect(state.sendSuccess).not.toHaveBeenCalled()
  })

  it('restores the draft when beforeSend blocks the message', async () => {
    const snapshot = inputSnapshot('simple')
    state.draftSnapshot = snapshot
    mountInput({ hooks: { beforeSend: () => false } })

    state.inputEmit?.('send', 'hello')
    await flushAsync()

    expect(state.sendTextMessage).not.toHaveBeenCalled()
    expect(state.clearDraft).toHaveBeenCalledOnce()
    expect(state.restoreDraft).toHaveBeenCalledWith(snapshot)
  })

  it('does not restore a failed send over a replacement draft', async () => {
    let failSend: ((error: Error) => void) | undefined
    state.sendTextMessage = vi.fn(() => new Promise<{ id: string }>((_resolve, reject) => {
      failSend = reject
    }))
    state.draftSnapshot = inputSnapshot('simple')
    mountInput()
    state.inputEmit?.('send', 'hello')
    await vi.waitFor(() => expect(state.sendTextMessage).toHaveBeenCalledOnce())
    expect(state.clearDraft).toHaveBeenCalledOnce()

    const replacement = inputSnapshot('simple', 'next message')
    state.draftSnapshot = replacement
    failSend?.(new Error('network failed'))
    await flushAsync()

    expect(state.restoreDraft).not.toHaveBeenCalled()
    expect(state.draftSnapshot).toBe(replacement)
  })

  it('does not clear a replacement draft from the success callback', async () => {
    let finishSend: ((message: { id: string }) => void) | undefined
    state.sendTextMessage = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      finishSend = resolve
    }))
    state.draftSnapshot = inputSnapshot('simple')
    mountInput()
    state.inputEmit?.('send', 'hello')
    await vi.waitFor(() => expect(state.sendTextMessage).toHaveBeenCalledOnce())
    expect(state.clearDraft).toHaveBeenCalledOnce()

    const replacement = inputSnapshot('simple', 'next message')
    state.draftSnapshot = replacement
    finishSend?.({ id: 'text-message' })
    await flushAsync()

    expect(state.clearDraft).toHaveBeenCalledOnce()
    expect(state.draftSnapshot).toBe(replacement)
    expect(state.sendSuccess).not.toHaveBeenCalled()
  })

  it.each(['simple', 'rich'] as const)('saves the failed %s draft to its source conversation', async (mode) => {
    let failSend: ((error: Error) => void) | undefined
    state.sendTextMessage = vi.fn(() => new Promise<{ id: string }>((_resolve, reject) => {
      failSend = reject
    }))
    const snapshot = inputSnapshot(mode)
    state.draftSnapshot = snapshot
    mountInput({ input: { mode } })
    if (mode === 'rich')
      state.inputEmit?.('send', '<p>hello</p>', 'hello')
    else
      state.inputEmit?.('send', 'hello')
    await vi.waitFor(() => expect(state.sendTextMessage).toHaveBeenCalledOnce())
    expect(state.clearDraft).toHaveBeenCalledOnce()

    state.currentConversation.value = { id: 'conversation-b', type: CONVERSATION_TYPE.SINGLECHAT }
    failSend?.(new Error('network failed'))
    await flushAsync()

    expect(state.restoreDraft).not.toHaveBeenCalled()
    expect(state.recoverDraft).toHaveBeenCalledWith('conversation-a', { text: 'hello', preview: 'hello', snapshot })
  })

  it('does not send the same snapshot twice while the first send is pending', async () => {
    let finishSend: ((message: { id: string }) => void) | undefined
    state.sendTextMessage = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      finishSend = resolve
    }))
    state.draftSnapshot = inputSnapshot('simple')
    mountInput()
    state.inputEmit?.('send', 'hello')
    await vi.waitFor(() => expect(state.sendTextMessage).toHaveBeenCalledOnce())
    expect(state.clearDraft).toHaveBeenCalledOnce()

    state.draftSnapshot = inputSnapshot('simple', 'next message')
    state.inputEmit?.('send', 'next message')
    await flushAsync()

    expect(state.sendTextMessage).toHaveBeenCalledOnce()
    expect(state.clearDraft).toHaveBeenCalledOnce()
    finishSend?.({ id: 'text-message' })
    await flushAsync()
  })
})

describe('voice send regression', () => {
  it('keeps the conversation captured at voice end when WAV conversion finishes elsewhere', async () => {
    let finishDecode: ((value: ReturnType<typeof audioBuffer>) => void) | undefined
    state.decodeAudioData = vi.fn(() => new Promise<ReturnType<typeof audioBuffer>>((resolve) => {
      finishDecode = resolve
    }))
    const resolveExt = vi.fn(() => ({ biz: true }))
    mountInput({ hooks: { resolveExt } })
    await startVoice()
    await endVoice()

    state.currentConversation.value = { id: 'conversation-b', type: CONVERSATION_TYPE.SINGLECHAT }
    finishDecode?.(audioBuffer())
    await flushAsync()

    expect(resolveExt).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'conversation-a' }))
    expect(state.sendAudioMessage).not.toHaveBeenCalled()
  })

  it('clears the captured quote when the SDK send starts', async () => {
    let finishSend: ((value: { id: string }) => void) | undefined
    state.sendAudioMessage = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      finishSend = resolve
    }))
    mountInput()
    state.quotedMessage.value = quote('quote-a')
    await startVoice()
    await endVoice()
    await vi.waitFor(() => expect(state.sendAudioMessage).toHaveBeenCalledOnce())

    expect(state.quotedMessage.value).toBeNull()
    state.currentConversation.value = { id: 'conversation-b', type: CONVERSATION_TYPE.SINGLECHAT }
    finishSend?.({ id: 'voice-message' })
    await flushAsync()
    expect(state.sendSuccess).toHaveBeenCalledWith('conversation-a')
  })

  it('does not clear a new quote selected while upload is pending', async () => {
    let finishSend: ((value: { id: string }) => void) | undefined
    state.sendAudioMessage = vi.fn(() => new Promise<{ id: string }>((resolve) => {
      finishSend = resolve
    }))
    mountInput()
    state.quotedMessage.value = quote('quote-a')
    await startVoice()
    await endVoice()
    await vi.waitFor(() => expect(state.sendAudioMessage).toHaveBeenCalledOnce())

    state.quotedMessage.value = quote('quote-b')
    finishSend?.({ id: 'voice-message' })
    await flushAsync()

    expect(state.quotedMessage.value?.msgLocalId).toBe('quote-b')
  })

  it('does not let a pending first upload clear the next recording', async () => {
    let finishFirstSend: ((value: { id: string }) => void) | undefined
    state.sendAudioMessage = vi.fn()
      .mockImplementationOnce(() => new Promise<{ id: string }>((resolve) => {
        finishFirstSend = resolve
      }))
      .mockResolvedValueOnce({ id: 'voice-2' })
    mountInput()
    await startVoice()
    await endVoice()
    await vi.waitFor(() => expect(state.sendAudioMessage).toHaveBeenCalledOnce())

    await startVoice(2)
    expect(state.recorders).toHaveLength(2)
    finishFirstSend?.({ id: 'voice-1' })
    await flushAsync()
    state.inputEmit?.('voice-end', 1)
    await flushAsync()

    expect(state.sendAudioMessage).toHaveBeenCalledTimes(2)
    expect(state.streams[0].track.stop).toHaveBeenCalledOnce()
    expect(state.streams[1].track.stop).toHaveBeenCalledOnce()
  })

  it('keeps a new conversation quote when the voice guard cancels sending', async () => {
    let finishResolve: ((value: Record<string, unknown>) => void) | undefined
    const resolveExt = vi.fn(() => new Promise<Record<string, unknown>>((resolve) => {
      finishResolve = resolve
    }))
    mountInput({ hooks: { resolveExt } })
    await startVoice()
    await endVoice()
    await vi.waitFor(() => expect(resolveExt).toHaveBeenCalledOnce())

    state.currentConversation.value = { id: 'conversation-b', type: CONVERSATION_TYPE.SINGLECHAT }
    state.quotedMessage.value = quote('quote-b')
    finishResolve?.({ biz: true })
    await flushAsync()

    expect(state.sendAudioMessage).not.toHaveBeenCalled()
    expect(state.quotedMessage.value?.msgLocalId).toBe('quote-b')
  })

  it('uses the send error boundary when the SDK rejects', async () => {
    state.sendAudioMessage = vi.fn(async () => {
      throw new Error('upload failed')
    })
    mountInput()
    await startVoice()
    await endVoice()
    await flushAsync()

    expect(state.logger.error).toHaveBeenCalledWith('[MessageInput] sendAudioMessage failed:', expect.anything())
    expect(state.resolveSdkErrorMessage).toHaveBeenCalledWith(expect.any(Error), 'message.send.failed', expect.any(Function))
    expect(state.showToast).toHaveBeenCalledWith('resolved: upload failed', 'error')
  })

  it.each(['sync', 'async'] as const)('reports %s resolver failures as send failures', async (mode) => {
    const error = new Error(`${mode} voice extension failed`)
    const resolveExt = vi.fn(mode === 'sync'
      ? () => { throw error }
      : () => Promise.reject(error))
    const afterSend = vi.fn()
    mountInput({ hooks: { resolveExt, afterSend } })
    const originalQuote = quote('quote-a')
    state.quotedMessage.value = originalQuote
    await startVoice()
    await endVoice()
    await flushAsync()

    expect(state.sendAudioMessage).not.toHaveBeenCalled()
    expect(afterSend).not.toHaveBeenCalled()
    expect(state.quotedMessage.value).toEqual(originalQuote)
    expect(state.errorHandler).not.toHaveBeenCalled()
    expect(state.showToast).toHaveBeenCalledOnce()
    expect(state.showToast).toHaveBeenCalledWith(`resolved: ${error.message}`, 'error')
    expect(state.showToast).not.toHaveBeenCalledWith('语音处理失败，请重试', 'error')
  })

  it('keeps conversion failures separate from send failures', async () => {
    state.decodeAudioData = vi.fn(async () => {
      throw new Error('decode failed')
    })
    mountInput()
    await startVoice()
    await endVoice()
    await flushAsync()

    expect(state.sendAudioMessage).not.toHaveBeenCalled()
    expect(state.showToast).toHaveBeenCalledWith('语音处理失败，请重试', 'error')
  })
})

describe('mixed media send regression', () => {
  const files = [
    new File(['image'], 'a.jpg', { type: 'image/jpeg' }),
    new File(['video'], 'b.mp4', { type: ['video', 'mp4'].join('/') }),
    new File(['file'], 'c.pdf', { type: 'application/pdf' }),
  ]
  const types = [MESSAGE_TYPE.IMAGE, MESSAGE_TYPE.VIDEO, MESSAGE_TYPE.FILE] as const

  it('resolves and inspects each message with its actual type and ext', async () => {
    const resolveExt = vi.fn(({ messageType }) => ({ bizType: messageType }))
    const beforeSend = vi.fn((_message: Partial<UiMessage>) => true)
    const afterSend = vi.fn()
    mountInput({ hooks: { resolveExt, beforeSend, afterSend } })

    state.inputEmit?.('send-file', [...types], files, undefined, 3)
    await vi.waitFor(() => expect(resolveExt).toHaveBeenCalledTimes(3))
    await flushAsync()

    expect(resolveExt.mock.calls.map(call => call[0].messageType)).toEqual([...types])
    expect(beforeSend.mock.calls.map(call => call[0])).toEqual([
      expect.objectContaining({ type: MESSAGE_TYPE.IMAGE, ext: { bizType: MESSAGE_TYPE.IMAGE } }),
      expect.objectContaining({ type: MESSAGE_TYPE.VIDEO, ext: { bizType: MESSAGE_TYPE.VIDEO } }),
      expect.objectContaining({ type: MESSAGE_TYPE.FILE, ext: { bizType: MESSAGE_TYPE.FILE } }),
    ])
    expect(state.sendImageMessage).toHaveBeenCalledWith(files[0], undefined, { bizType: MESSAGE_TYPE.IMAGE })
    expect(state.sendVideoMessage).toHaveBeenCalledWith(files[1], 3, undefined, { bizType: MESSAGE_TYPE.VIDEO })
    expect(state.sendFileMessage).toHaveBeenCalledWith(files[2], undefined, { bizType: MESSAGE_TYPE.FILE })
    expect(afterSend).toHaveBeenCalledTimes(3)
    expect(afterSend.mock.calls.map(call => call[0])).toEqual([{ id: 'a.jpg' }, { id: 'b.mp4' }, { id: 'c.pdf' }])
    expect(state.sendSuccess).toHaveBeenCalledTimes(3)
    expect(state.sendSuccess).toHaveBeenCalledWith('conversation-a')
  })

  it('stops the remaining batch when one message is blocked', async () => {
    const beforeSend = vi.fn(message => message.type !== MESSAGE_TYPE.VIDEO)
    const afterSend = vi.fn()
    mountInput({ hooks: { beforeSend, afterSend } })

    state.inputEmit?.('send-file', [...types], files, undefined, 3)
    await flushAsync()

    expect(state.sendImageMessage).toHaveBeenCalledOnce()
    expect(state.sendVideoMessage).not.toHaveBeenCalled()
    expect(state.sendFileMessage).not.toHaveBeenCalled()
    expect(afterSend).toHaveBeenCalledOnce()
    expect(afterSend).toHaveBeenCalledWith({ id: 'a.jpg' })
    expect(state.sendSuccess).toHaveBeenCalledOnce()
  })

  it('reports the first success when a later resolver fails', async () => {
    const resolveExt = vi.fn(({ messageType }) => {
      if (messageType === MESSAGE_TYPE.VIDEO)
        throw new Error('video extension failed')
      return { bizType: messageType }
    })
    const afterSend = vi.fn()
    mountInput({ hooks: { resolveExt, afterSend } })

    state.inputEmit?.('send-file', [...types], files, undefined, 3)
    await flushAsync()

    expect(state.sendImageMessage).toHaveBeenCalledOnce()
    expect(state.sendVideoMessage).not.toHaveBeenCalled()
    expect(state.sendFileMessage).not.toHaveBeenCalled()
    expect(afterSend).toHaveBeenCalledOnce()
    expect(afterSend).toHaveBeenCalledWith({ id: 'a.jpg' })
    expect(state.sendSuccess).toHaveBeenCalledOnce()
  })

  it('reports the first success when a later upload fails', async () => {
    state.sendVideoMessage = vi.fn(async () => {
      throw new Error('video upload failed')
    })
    const afterSend = vi.fn()
    mountInput({ hooks: { afterSend } })

    state.inputEmit?.('send-file', [...types], files, undefined, 3)
    await flushAsync()

    expect(state.sendImageMessage).toHaveBeenCalledOnce()
    expect(state.sendVideoMessage).toHaveBeenCalledOnce()
    expect(state.sendFileMessage).not.toHaveBeenCalled()
    expect(afterSend).toHaveBeenCalledOnce()
    expect(afterSend).toHaveBeenCalledWith({ id: 'a.jpg' })
    expect(state.sendSuccess).toHaveBeenCalledOnce()
  })
})

describe('pasted image batch regression', () => {
  const files = [
    new File(['image-a'], 'a.jpg', { type: 'image/jpeg' }),
    new File(['image-b'], 'b.jpg', { type: 'image/jpeg' }),
    new File(['image-c'], 'c.jpg', { type: 'image/jpeg' }),
  ]

  it('stops at the first blocked image without inspecting the remaining images', async () => {
    const resolveExt = vi.fn(() => ({ biz: true }))
    const beforeSend = vi.fn(() => false)
    const afterSend = vi.fn()
    mountInput({ hooks: { resolveExt, beforeSend, afterSend } })

    await confirmPastedFiles(files)

    expect(resolveExt).toHaveBeenCalledOnce()
    expect(beforeSend).toHaveBeenCalledOnce()
    expect(state.sendImageMessage).not.toHaveBeenCalled()
    expect(afterSend).not.toHaveBeenCalled()
  })

  it('stops after a middle image is blocked', async () => {
    const resolveExt = vi.fn(() => ({ biz: true }))
    const beforeSend = vi.fn()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    mountInput({ hooks: { resolveExt, beforeSend } })

    await confirmPastedFiles(files)

    expect(resolveExt).toHaveBeenCalledTimes(2)
    expect(beforeSend).toHaveBeenCalledTimes(2)
    expect(state.sendImageMessage).toHaveBeenCalledOnce()
    expect(state.sendImageMessage).toHaveBeenCalledWith(files[0], undefined, { biz: true })
  })

  it('stops after the first upload fails', async () => {
    const resolveExt = vi.fn(() => ({ biz: true }))
    const beforeSend = vi.fn(() => true)
    state.sendImageMessage = vi.fn(async () => {
      throw new Error('upload failed')
    })
    mountInput({ hooks: { resolveExt, beforeSend } })

    await confirmPastedFiles(files)

    expect(resolveExt).toHaveBeenCalledOnce()
    expect(beforeSend).toHaveBeenCalledOnce()
    expect(state.sendImageMessage).toHaveBeenCalledOnce()
    expect(state.showToast).toHaveBeenCalledWith('resolved: upload failed', 'error')
  })
})


describe('mention virtual list integration', () => {
  it('forwards virtual config, pagination props and load-more event', () => {
    state.currentConversation = ref({ id: 'group-a', type: CONVERSATION_TYPE.GROUPCHAT })
    const onMentionLoadMore = vi.fn()

    mountInput(
      { input: { mention: { virtual: true } } },
      {
        isGroup: true,
        mentionHasMore: true,
        mentionLoadingMore: true,
        onMentionLoadMore,
      },
    )

    expect(state.mentionPickerProps.virtual).toBe(true)
    expect(state.mentionPickerProps.hasMore).toBe(true)
    expect(state.mentionPickerProps.loadingMore).toBe(true)

    state.mentionLoadMore?.()
    expect(onMentionLoadMore).toHaveBeenCalledOnce()
  })
})
