// @vitest-environment jsdom
import type { SdkAdapter } from '@easemob-community/uikit-sdk-contract'
import type { UiConversation } from '@easemob-community/uikit-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { registerDefaultSdkAdapterFactory, useClient, useClientStore } from '@easemob-community/uikit-core'
import type { UIKitContext } from '../use-uikit'
import { useConversationStore } from '../../store/conversation'
import { useUIKitProvider } from '../use-uikit'
import { useMessageHistory } from '../use-message-history'

const adapterState: { current: SdkAdapter | null } = { current: null }
registerDefaultSdkAdapterFactory(() => adapterState.current!)

function makeConversation(): UiConversation {
  return {
    id: 'cvs-1',
    type: 'singleChat',
    name: 'cvs-1',
    avatar: '',
    unreadCount: 0,
    lastMessageText: '',
    isPinned: false,
    isMuted: false,
    marks: [],
  }
}

function createAdapter() {
  let initialized = false
  let providedStores: {
    client: {
      setCurrentUser: (id: string) => void
      setConnected: (connected: boolean) => void
    }
    conversation: { setCurrentConversationId: (id: string | null) => void }
  } | null = null
  const enter = vi.fn((id: string) => {
    providedStores?.conversation.setCurrentConversationId(id)
  })
  const leave = vi.fn(() => {
    providedStores?.conversation.setCurrentConversationId(null)
  })
  const clearCurrent = vi.fn()
  const markRead = vi.fn(async () => {})
  const fetchHistory = vi.fn()
  const messageDomain = { fetchHistory }
  const adapter = {
    capabilities: {},
    client: {},
    get domains() {
      if (!initialized)
        throw new Error('adapter 尚未初始化')
      return {
        conversation: { enter, leave, clearCurrent, markRead },
        message: messageDomain,
        contact: {},
        group: {},
        presence: {},
        userInfo: {},
      }
    },
    init: vi.fn(async (config: { adapterConfig?: { stores?: typeof providedStores } }) => {
      providedStores = config.adapterConfig?.stores ?? null
      initialized = true
    }),
    login: vi.fn(async (userId: string) => {
      providedStores?.client.setCurrentUser(userId)
      providedStores?.client.setConnected(true)
    }),
    logout: vi.fn(async () => {
      providedStores?.client.setConnected(false)
    }),
    subscribe: vi.fn(() => () => {}),
  } as unknown as SdkAdapter
  return { adapter, enter, leave, clearCurrent, markRead, fetchHistory }
}

function mountProvider(adapter: SdkAdapter, pinia = createPinia(), injected = false) {
  adapterState.current = adapter
  let context!: UIKitContext
  let client!: ReturnType<typeof useClient>
  let history!: ReturnType<typeof useMessageHistory>
  const app = createApp(defineComponent({
    setup() {
      context = useUIKitProvider({ appKey: 'app-key' }, {
        autoInit: false,
        ...(injected ? { adapter } : {}),
      })
      return () => h(defineComponent({
        setup() {
          client = useClient()
          history = useMessageHistory()
          return () => null
        },
      }))
    },
  }))
  app.use(pinia)
  app.mount(document.createElement('div'))
  return { app, context, pinia, client, history }
}

const mountedApps: Array<ReturnType<typeof createApp>> = []
afterEach(() => {
  for (const app of mountedApps.splice(0))
    app.unmount()
  adapterState.current = null
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  vi.clearAllMocks()
})

describe('uikitProvider 当前会话生命周期', () => {
  it('业务通过 useClient().init 初始化后，进入和离开会话均同步 SDK', async () => {
    const { adapter, enter, clearCurrent } = createAdapter()
    const { app, client, pinia } = mountProvider(adapter)
    mountedApps.push(app)
    await client.init({ appKey: 'app-key' })
    await client.login({ user: 'u1' })
    const conversationStore = useConversationStore(pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()
    expect(enter).toHaveBeenCalledTimes(1)

    conversationStore.setCurrentConversationId(null)
    await nextTick()

    expect(clearCurrent).toHaveBeenCalledTimes(1)
  })

  it('logout 后直接 login 会恢复当前会话同步', async () => {
    const { adapter, enter } = createAdapter()
    const { app, context, pinia } = mountProvider(adapter)
    mountedApps.push(app)
    await context.init({ appKey: 'app-key' })
    await context.login({ user: 'u1' })
    const conversationStore = useConversationStore(pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()
    expect(enter).toHaveBeenCalledTimes(1)

    await context.logout()
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await context.login({ user: 'u1' })
    await nextTick()

    expect(enter.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(enter).toHaveBeenLastCalledWith('cvs-1', 'singleChat')
  })

  it('同一 pinia 重建 Provider 时不读取旧 ready，初始化后同步到新 adapter', async () => {
    const first = createAdapter()
    const firstProvider = mountProvider(first.adapter)
    mountedApps.push(firstProvider.app)
    await firstProvider.context.init({ appKey: 'app-key' })
    await firstProvider.context.login({ user: 'u1' })
    const conversationStore = useConversationStore(firstProvider.pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()
    expect(first.enter).toHaveBeenCalledTimes(1)
    firstProvider.app.unmount()

    const second = createAdapter()
    const secondProvider = mountProvider(second.adapter, firstProvider.pinia)
    mountedApps.push(secondProvider.app)
    expect(second.enter).not.toHaveBeenCalled()
    await secondProvider.context.init({ appKey: 'app-key' })
    await secondProvider.context.login({ user: 'u1' })
    await nextTick()

    expect(second.enter).toHaveBeenCalledTimes(1)
    expect(second.enter).toHaveBeenCalledWith('cvs-1', 'singleChat')
  })

  it('autoInit=false 时注入 mock 登录态不会误标 ready', async () => {
    const { adapter, enter } = createAdapter()
    const { app, pinia } = mountProvider(adapter)
    mountedApps.push(app)
    useClientStore(pinia).setCurrentUser('mock-user')
    useClientStore(pinia).setConnected(true)
    const conversationStore = useConversationStore(pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()

    expect(enter).not.toHaveBeenCalled()
  })

  it('登录前写入 currentConversationId 不同步，登录后补同步', async () => {
    const { adapter, enter } = createAdapter()
    const { app, context, pinia } = mountProvider(adapter)
    mountedApps.push(app)
    await context.init({ appKey: 'app-key' })
    const conversationStore = useConversationStore(pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()
    expect(enter).not.toHaveBeenCalled()

    await context.login({ user: 'u1' })
    await nextTick()

    expect(enter).toHaveBeenCalledTimes(1)
    expect(enter).toHaveBeenCalledWith('cvs-1', 'singleChat')
  })

  it('注入模式 logout 后业务侧 adapter.login 仍恢复当前会话同步', async () => {
    const { adapter, enter } = createAdapter()
    const { app, context, pinia } = mountProvider(adapter, createPinia(), true)
    mountedApps.push(app)
    await context.init({ appKey: 'app-key' })
    await adapter.login('u1', 'token')
    const conversationStore = useConversationStore(pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()
    expect(enter).toHaveBeenCalledTimes(1)

    await context.logout()
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await adapter.login('u1', 'token')
    await nextTick()

    expect(enter).toHaveBeenCalledTimes(2)
    expect(enter).toHaveBeenLastCalledWith('cvs-1', 'singleChat')
  })

  it('provider 卸载后本实例的历史请求返回 undefined', async () => {
    const { adapter, fetchHistory } = createAdapter()
    let resolveHistory!: (value: { list: any[], cursor: string, hasMore: boolean }) => void
    fetchHistory.mockImplementation(() => new Promise((resolve) => {
      resolveHistory = resolve
    }))
    const provider = mountProvider(adapter)
    mountedApps.push(provider.app)
    await provider.context.init({ appKey: 'app-key' })
    const conversationStore = useConversationStore(provider.pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()

    const request = provider.history.fetchHistoryMessages()
    provider.app.unmount()
    resolveHistory({ list: [], cursor: 'cursor-late', hasMore: true })

    await expect(request).resolves.toBeUndefined()
  })

  it('页面隐藏保留 store 选择，恢复可见后重新进入并清理未读', async () => {
    const { adapter, enter, clearCurrent, markRead } = createAdapter()
    const { app, context, pinia } = mountProvider(adapter)
    mountedApps.push(app)
    await context.init({ appKey: 'app-key' })
    await context.login({ user: 'u1' })
    const conversationStore = useConversationStore(pinia)
    conversationStore.setConversationList([makeConversation()])
    conversationStore.setCurrentConversationId('cvs-1')
    await nextTick()
    expect(enter).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()

    expect(clearCurrent).toHaveBeenCalledTimes(1)
    expect(conversationStore.currentConversationId).toBe('cvs-1')

    conversationStore.updateConversation('cvs-1', { unreadCount: 2 })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()

    expect(enter).toHaveBeenCalledTimes(2)
    expect(markRead).toHaveBeenCalledTimes(1)
    expect(markRead).toHaveBeenCalledWith('cvs-1', 'singleChat')
  })
})
