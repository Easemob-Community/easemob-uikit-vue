// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UiMessage } from '@easemob-community/uikit-core'
import { useQuote } from '../../../composables/use-quote'
import MessageList from './message-list.vue'

const state = vi.hoisted(() => ({
  message: {
    msgServerId: 'msg-1',
    msgLocalId: 'local-1',
    from: 'alice',
    to: 'group-1',
    sender: { userId: 'alice' },
    conversationId: 'group-1',
    conversationType: 'groupChat',
    type: 'text',
    sendStatus: 'sent',
    ext: {},
    timestamp: 1,
    body: { content: '@我 请查看' },
    isSelf: false,
    status: 'sent',
  },
  fetchHistoryMessages: vi.fn(),
}))

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  const { ref } = await import('vue')
  return {
    ...actual,
    EmModal: { render: () => null },
    useLocale: () => ({ t: (key: string) => key }),
    useToast: () => ({ show: vi.fn() }),
    usePresence: () => ({ get: () => ref(undefined) }),
    useViewport: () => ({ isMobile: ref(false) }),
    usePullRefresh: () => ({
      isPulling: ref(false),
      isRefreshing: ref(false),
      pullDistance: ref(0),
    }),
  }
})

vi.mock('../../../composables/use-chat', () => ({
  useChat: () => ({
    messages: ref([state.message]),
    currentConversation: ref({ id: 'group-1', type: 'groupChat' }),
    isMultiSelectMode: ref(false),
    toggleMessageSelection: vi.fn(),
    isMessageSelected: () => false,
    enterMultiSelectMode: vi.fn(),
    fetchHistoryMessages: state.fetchHistoryMessages,
    fetchGroupReadDetail: vi.fn(),
    recallMessage: vi.fn(),
    deleteMessage: vi.fn(),
    pinMessage: vi.fn(),
    unpinMessage: vi.fn(),
    translateTextMessage: vi.fn(),
    transcribeVoiceMessage: vi.fn(),
    resendMessage: vi.fn(),
    getHistoryCursor: () => ({ cursor: '', isLast: true }),
  }),
}))

vi.mock('../../../composables/use-group', () => ({
  useGroup: () => ({ fetchGroupMembers: vi.fn() }),
}))

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({
    h5: { enablePullRefresh: ref(false) },
    capabilities: {},
    features: { enablePresence: false },
    stores: {
      contact: { getContact: () => undefined },
      message: {
        getGroupMessageReadUsers: () => [],
        setGroupMessageReadUsers: vi.fn(),
        updateMessageById: vi.fn(),
      },
      group: { getGroupMembers: () => [] },
    },
  }),
}))

vi.mock('../../../composables/use-user-info', () => ({
  useUserInfo: () => ({
    displayName: ref('Alice'),
    avatarUrl: ref(''),
  }),
}))

vi.mock('../message-item/message-interactive.vue', () => ({
  default: { render: () => null },
}))

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  useQuote().setHighlight('')
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.restoreAllMocks()
})

describe('messageList 定位', () => {
  it('顶部定位请求滚动目标消息并触发真实气泡高亮', async () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(MessageList, {
        config: {
          messageList: {
            showAvatar: false,
            loadHistory: { enable: false },
          },
        },
      }),
    })
    app.use(createPinia())
    app.mount(host)
    await nextTick()

    const target = host.querySelector<HTMLElement>('[data-msg-id="msg-1"]')!
    const scrollIntoView = vi.fn()
    target.scrollIntoView = scrollIntoView

    useQuote().requestLocate((state.message as UiMessage).msgServerId, 'start')
    await nextTick()
    await nextTick()
    await nextTick()

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(target.classList.contains('message-bubble-wrapper--highlight')).toBe(true)
    expect(state.fetchHistoryMessages).not.toHaveBeenCalled()
  })
})
