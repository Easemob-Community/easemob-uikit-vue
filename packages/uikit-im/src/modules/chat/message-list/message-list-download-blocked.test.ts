// @vitest-environment jsdom
import { createApp, h, nextTick, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DownloadBlockedContext, UiMessage } from '@easemob-community/uikit-core'
import MessageList from './message-list.vue'

const messages = ref<UiMessage[]>([])
const enablePullRefresh = ref(false)

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return {
    ...actual,
    useScroll: () => ({ arrivedState: reactive({ top: true, bottom: false }) }),
  }
})

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    EmModal: { render: () => null },
    useLocale: () => ({ t: (key: string) => key }),
    useToast: () => ({ show: vi.fn() }),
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
    messages,
    currentConversation: ref({ id: 'group-1', type: 'groupChat' }),
    isMultiSelectMode: ref(false),
    toggleMessageSelection: vi.fn(),
    isMessageSelected: () => false,
    enterMultiSelectMode: vi.fn(),
    fetchHistoryMessages: vi.fn(),
    fetchGroupReadDetail: vi.fn(),
    recallMessage: vi.fn(),
    deleteMessage: vi.fn(),
    pinMessage: vi.fn(),
    unpinMessage: vi.fn(),
    translateTextMessage: vi.fn(),
    transcribeVoiceMessage: vi.fn(),
    resendMessage: vi.fn(),
    getHistoryCursor: () => ({ cursor: '', isLast: false }),
  }),
}))

vi.mock('../../../composables/use-group', () => ({
  useGroup: () => ({ fetchGroupMembers: vi.fn() }),
}))

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({
    h5: { enablePullRefresh },
    features: { enableUserInfo: false, enablePresence: false },
    stores: {
      message: {
        getGroupMessageReadUsers: () => [],
        setGroupMessageReadUsers: vi.fn(),
        updateMessageById: vi.fn(),
      },
      group: { getGroupMembers: () => [] },
    },
  }),
}))

vi.mock('../message-item/message-bubble-wrapper.vue', async () => {
  const { h } = await import('vue')
  return {
    default: {
      props: ['message'],
      emits: ['action'],
      setup(props: { message: UiMessage }, { emit }: { emit: (event: 'action', payload: unknown) => void }) {
        return () => h('button', {
          class: 'mock-download-action',
          onClick: () => emit('action', { action: 'download', message: props.message }),
        }, 'download')
      },
    },
  }
})

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('message list download action', () => {
  it('文件操作菜单先调用 App 原生保存', async () => {
    const saveFile = vi.fn(async (_payload: { url: string, filename: string }) => {})
    const handler = vi.fn(async ({ url, filename }: DownloadBlockedContext) => {
      await saveFile({ url, filename })
      return true
    })
    messages.value = [{
      msgServerId: 'message-1',
      msgLocalId: 'local-1',
      from: 'alice',
      to: 'group-1',
      conversationId: 'group-1',
      conversationType: 'groupChat',
      type: 'file',
      timestamp: 1,
      body: { url: 'https://example.com/report.pdf', filename: 'report.pdf' },
      isSelf: false,
      status: 'sent',
    } as unknown as UiMessage]
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android AppWebView')
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(window, 'open').mockImplementation(() => null)
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(MessageList, {
        config: {
          messageList: { showAvatar: false, virtualScrollThreshold: 100 },
          messageAction: { downloadBlocked: { handler } },
        },
      }),
    })
    app.use(createPinia())
    app.mount(host)
    await nextTick()

    await vi.waitFor(() => expect(host!.querySelector('.mock-download-action')).not.toBeNull())
    host!.querySelector<HTMLButtonElement>('.mock-download-action')!.click()
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce())

    expect(saveFile).toHaveBeenCalledWith({ url: 'https://example.com/report.pdf', filename: 'report.pdf' })
    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
  })
})
