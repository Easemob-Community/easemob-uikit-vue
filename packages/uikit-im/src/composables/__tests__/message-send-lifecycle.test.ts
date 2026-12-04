import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MESSAGE_TYPE } from '@easemob-community/uikit-core'
import { useMessageSend } from '../use-message-send'

const mocks = vi.hoisted(() => ({
  sendText: vi.fn(),
  sendImage: vi.fn(),
  sendFile: vi.fn(),
  sendVoice: vi.fn(),
  sendVideo: vi.fn(),
  sendLocation: vi.fn(),
  sendCustom: vi.fn(),
  sendCmd: vi.fn(),
  sendMultiBody: vi.fn(),
  resendMultiBody: vi.fn(),
  deleteMessage: vi.fn(),
  addMessage: vi.fn(),
  setLifecycle: vi.fn(),
  currentConversation: { id: 'g1', type: 'groupChat' } as { id: string, type: string },
  lifecycle: undefined as { status: string, source: string, updatedAt: number } | undefined,
}))

vi.mock('../use-uikit', () => ({
  useUIKit: () => ({
    domains: {
      message: {
        sendText: mocks.sendText,
        sendImage: mocks.sendImage,
        sendFile: mocks.sendFile,
        sendVoice: mocks.sendVoice,
        sendVideo: mocks.sendVideo,
        sendLocation: mocks.sendLocation,
        sendCustom: mocks.sendCustom,
        sendCmd: mocks.sendCmd,
        sendMultiBody: mocks.sendMultiBody,
        resendMultiBody: mocks.resendMultiBody,
      },
    },
    stores: {
      conversation: {
        currentConversation: mocks.currentConversation,
        getGroupConversationLifecycle: () => mocks.lifecycle,
        setGroupConversationLifecycle: mocks.setLifecycle,
      },
      contact: { loaded: false, getContact: () => undefined },
      group: { getGroupById: () => undefined },
      message: { deleteMessage: mocks.deleteMessage, addMessage: mocks.addMessage },
    },
    capabilities: { multiBodyMessage: true },
    features: {},
  }),
}))

const sendCases = [
  ['sendTextMessage', ['hello']],
  ['sendImageMessage', ['https://example.com/image.png']],
  ['sendFileMessage', [{}]],
  ['sendAudioMessage', [{}, 1]],
  ['sendVideoMessage', [{}, 1]],
  ['sendLocationMessage', [1, 2]],
  ['sendCustomMessage', ['event']],
  ['sendCmdMessage', ['action']],
  ['sendMultiBodyMessage', [[]]],
] as const

beforeEach(() => {
  vi.clearAllMocks()
  mocks.lifecycle = undefined
  mocks.currentConversation = { id: 'g1', type: 'groupChat' }
  for (const fn of [mocks.sendText, mocks.sendImage, mocks.sendFile, mocks.sendVoice, mocks.sendVideo, mocks.sendLocation, mocks.sendCustom, mocks.sendCmd, mocks.sendMultiBody]) {
    fn.mockResolvedValue(undefined)
  }
})

describe('useMessageSend lifecycle enforcement', () => {
  it.each(sendCases)('%s cannot bypass a terminal group restriction', async (method, args) => {
    mocks.lifecycle = { status: 'removed', source: 'event', updatedAt: 1 }

    const sender = (useMessageSend() as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[method]
    await expect(sender(...args))
      .rejects.toMatchObject({ code: 'CONVERSATION_SEND_BLOCKED' })
  })

  it('records a silent group removal returned by the SDK', async () => {
    mocks.sendText.mockRejectedValueOnce({ code: 602 })

    await expect(useMessageSend().sendTextMessage('hello')).rejects.toEqual({ code: 602 })
    expect(mocks.setLifecycle).toHaveBeenCalledWith('g1', 'notMember', 'send-error')
  })

  it('checks resend permission before removing the failed bubble', async () => {
    mocks.lifecycle = { status: 'removed', source: 'event', updatedAt: 1 }
    const message = {
      msgServerId: 'server-1',
      type: MESSAGE_TYPE.TEXT,
      body: { content: 'hello' },
    } as never

    await expect(useMessageSend().resendMessage(message)).rejects.toMatchObject({ code: 'CONVERSATION_SEND_BLOCKED' })
    expect(mocks.deleteMessage).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
  })
})
