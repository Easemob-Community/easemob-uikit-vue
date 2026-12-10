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
  currentConversation: undefined as any,
  quotedMessage: undefined as any,
  editingMessage: undefined as any,
  inputEmit: undefined as undefined | ((event: any, ...args: any[]) => void),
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
  isDraftPreviewUrlRetained: () => false,
}))

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({
    features: { enableTyping: false },
    capabilities: { groupReadReceipt: false, multiBodyMessage: false },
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
  return {
    ...actual,
    createLogger: () => state.logger,
    useViewport: () => ({ isMobile: ref(false) }),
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
      ],
      setup(_, { emit }) {
        state.inputEmit = emit
        return () => h('div')
      },
    }),
  }
})

vi.mock('../quote/quote-bar.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ setup: () => () => null }) }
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

async function flushAsync() {
  for (let index = 0; index < 10; index++) {
    await Promise.resolve()
    await nextTick()
  }
}

function mountInput(config: ChatConfig = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MessageInput, { config }),
  })
  app.use(createPinia())
  app.provide(CORE_UIKIT_CONTEXT_KEY, {
    h5: {
      viewport: { width: ref(1024), height: ref(768) },
      visibleHeight: ref(768),
      viewportOffsetTop: ref(0),
      isMobile: ref(false),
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
  state.currentConversation = ref({ id: 'conversation-a', type: CONVERSATION_TYPE.SINGLECHAT })
  state.quotedMessage = ref<UiMessage | null>(null)
  state.editingMessage = ref(null)
  state.inputEmit = undefined
  state.recorders = []
  state.streams = []
  state.clearQuote = vi.fn(() => {
    state.quotedMessage.value = null
  })
  state.sendImageMessage = vi.fn(async (file: File) => ({ id: file.name }))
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
})

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.unstubAllGlobals()
  vi.clearAllMocks()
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
    finishSend?.({ id: 'voice-message' })
    await flushAsync()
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
    mountInput({ hooks: { resolveExt, beforeSend } })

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
  })

  it('stops the remaining batch when one message is blocked', async () => {
    const beforeSend = vi.fn(message => message.type !== MESSAGE_TYPE.VIDEO)
    mountInput({ hooks: { beforeSend } })

    state.inputEmit?.('send-file', [...types], files, undefined, 3)
    await flushAsync()

    expect(state.sendImageMessage).toHaveBeenCalledOnce()
    expect(state.sendVideoMessage).not.toHaveBeenCalled()
    expect(state.sendFileMessage).not.toHaveBeenCalled()
  })
})
