// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONVERSATION_TYPE, MESSAGE_STATUS, MESSAGE_TYPE } from '@easemob-community/uikit-core'
import type { ConversationTypeValue, MessageStatusValue, UiMessage } from '@easemob-community/uikit-core'
import MessageBubbleWrapper from './message-bubble-wrapper.vue'

vi.mock('@easemob-community/uikit-core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@easemob-community/uikit-core')>(),
  useLocale: () => ({ t: (key: string) => key }),
  usePresence: () => ({ get: () => ref() }),
}))

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({ capabilities: {}, features: {} }),
}))

vi.mock('../../../composables/use-user-info', () => ({
  useUserInfo: () => ({ displayName: ref('sender'), avatarUrl: ref() }),
}))

vi.mock('./message-interactive.vue', () => ({
  default: { render: () => null },
}))

let app: ReturnType<typeof createApp> | undefined

afterEach(() => app?.unmount())

function mountBubble(conversationType: ConversationTypeValue, initialStatus: MessageStatusValue) {
  const status = ref(initialStatus)
  const showReadStatus = ref<boolean>()
  const host = document.createElement('div')
  app = createApp({
    render: () => h(MessageBubbleWrapper, {
      message: {
        conversationId: 'chat',
        conversationType,
        type: MESSAGE_TYPE.TEXT,
        isSelf: true,
        from: 'sender',
        body: { content: 'Hello' },
        status: status.value,
        groupReadCount: 2,
        groupMemberCount: 5,
      } as UiMessage,
      isLatestReadSelf: true,
      config: { showAvatar: false, messageStatus: { showText: true, showReadStatus: showReadStatus.value } },
    }),
  })
  app.use(createPinia())
  app.mount(host)
  return { host, showReadStatus, status }
}

describe('showReadStatus', () => {
  it('keeps the visible single-chat status stable as delivery and read receipts arrive', async () => {
    const { host, showReadStatus, status } = mountBubble(CONVERSATION_TYPE.SINGLECHAT, MESSAGE_STATUS.READ)
    const statusText = () => host.querySelector('.message-bubble-wrapper__status-text')?.textContent?.trim()
    expect(statusText()).toBe('message.status.read')

    showReadStatus.value = false
    for (const nextStatus of [MESSAGE_STATUS.SENT, MESSAGE_STATUS.DELIVERED, MESSAGE_STATUS.READ]) {
      status.value = nextStatus
      await nextTick()
      expect(statusText()).toBe('message.status.sent')
    }

    status.value = MESSAGE_STATUS.FAILED
    await nextTick()
    expect(statusText()).toBe('message.status.failed')
  })

  it('hides and restores the group read count without changing the message data', async () => {
    const { host, showReadStatus } = mountBubble(CONVERSATION_TYPE.GROUPCHAT, MESSAGE_STATUS.SENT)
    const readButton = () => host.querySelector('.message-bubble-wrapper__group-read')
    expect(readButton()?.textContent?.trim()).toBe('2')

    showReadStatus.value = false
    await nextTick()
    expect(readButton()).toBeNull()

    showReadStatus.value = true
    await nextTick()
    expect(readButton()?.textContent?.trim()).toBe('2')
  })
})
