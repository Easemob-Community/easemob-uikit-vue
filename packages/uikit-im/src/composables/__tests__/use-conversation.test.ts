import type { EffectScope } from 'vue'
import type { UiConversation } from '@easemob-community/uikit-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive } from 'vue'

type ConversationApi = ReturnType<typeof import('../use-conversation').useConversation>

interface MockContext {
  store: {
    currentConversationId: string | null
    conversationList: UiConversation[]
  }
  client: {
    appKey: string
    currentUser: string
    client: object | null
    sdkGeneration: number
    pageVisible: boolean
  }
  enter: ReturnType<typeof vi.fn<[id: string, type: UiConversation['type']], void>>
  leave: ReturnType<typeof vi.fn<[], void>>
  clearCurrent?: ReturnType<typeof vi.fn<[], void>>
}

const mockState = vi.hoisted(() => ({
  current: null as MockContext | null,
}))

vi.mock('../use-uikit', () => ({
  useUIKit: () => {
    const context = mockState.current!
    return {
      domains: {
        conversation: {
          enter: context.enter,
          leave: context.leave,
        },
      },
      stores: {
        conversation: context.store,
        client: context.client,
      },
      features: {},
    }
  },
}))

const scopes: EffectScope[] = []

function makeConversation(id: string, type: UiConversation['type'] = 'singleChat'): UiConversation {
  return {
    id,
    type,
    name: id,
    avatar: '',
    unreadCount: 0,
    lastMessageText: '',
    isPinned: false,
    isMuted: false,
    marks: [],
  }
}

function createContext(): MockContext {
  const store = reactive({
    currentConversationId: null as string | null,
    conversationList: [] as UiConversation[],
  })
  return {
    store,
    client: reactive({
      appKey: 'appkey',
      currentUser: 'u1',
      client: {} as object | null,
      sdkGeneration: 0,
      pageVisible: true,
    }),
    enter: vi.fn((id: string, _type: UiConversation['type']) => {
      store.currentConversationId = id
    }),
    leave: vi.fn(() => {
      store.currentConversationId = null
    }),
  }
}

async function mountConversation(context: MockContext): Promise<{ api: ConversationApi, scope: EffectScope }> {
  mockState.current = context
  const { installCurrentConversationReconciler } = await import('../current-conversation-reconciler')
  const { useConversation } = await import('../use-conversation')
  const scope = effectScope()
  const api = scope.run(() => {
    installCurrentConversationReconciler(context.store, {
      conversation: {
        enter: context.enter,
        leave: context.leave,
        clearCurrent: context.clearCurrent,
      },
    }, {
      isSdkReady: () => context.client.client !== null,
      getSdkGeneration: () => context.client.sdkGeneration,
      isPageVisible: () => context.client.pageVisible,
    })
    return useConversation()
  })!
  scopes.push(scope)
  return { api, scope }
}

beforeEach(() => {
  vi.resetModules()
  mockState.current = null
})

afterEach(() => {
  for (const scope of scopes.splice(0))
    scope.stop()
  vi.clearAllMocks()
})

describe('useConversation 当前会话 SDK reconcile', () => {
  it('宿主裸调 setCurrentConversationId(null)（H5 返回列表）时补调 domain.leave()', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1', 'groupChat')]
    const { api } = await mountConversation(context)
    api.selectConversation('cvs-1')
    await nextTick()
    expect(context.enter).toHaveBeenCalledTimes(1)

    context.store.currentConversationId = null
    await nextTick()

    expect(context.leave).toHaveBeenCalledTimes(1)
  })

  it('宿主裸切会话 id（不经 selectConversation）时补调 domain.enter(id, type)', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-2', 'groupChat')]
    await mountConversation(context)
    context.store.currentConversationId = 'cvs-2'
    await nextTick()

    expect(context.enter).toHaveBeenCalledTimes(1)
    expect(context.enter).toHaveBeenCalledWith('cvs-2', 'groupChat')
    expect(context.leave).not.toHaveBeenCalled()
  })

  it('selectConversation 经 domain.enter 触发的变更不重复 enter', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1', 'groupChat')]
    const { api } = await mountConversation(context)
    api.selectConversation('cvs-1')
    await nextTick()

    expect(context.enter).toHaveBeenCalledTimes(1)
  })

  it('leaveConversation 与随后的裸置空幂等，不重复 leave', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1', 'groupChat')]
    const { api } = await mountConversation(context)
    api.selectConversation('cvs-1')
    await nextTick()
    api.leaveConversation()
    context.store.currentConversationId = null
    await nextTick()

    expect(context.leave).toHaveBeenCalledTimes(1)
  })

  it('首个 scope 卸载后，新 scope 仍能 reconcile 裸置空', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1')]
    const first = await mountConversation(context)
    context.store.currentConversationId = 'cvs-1'
    await nextTick()
    expect(context.enter).toHaveBeenCalledTimes(1)
    first.scope.stop()

    await mountConversation(context)
    context.store.currentConversationId = null
    await nextTick()

    expect(context.leave).toHaveBeenCalledTimes(1)
  })

  it('两个 Provider 上下文分别同步自己的 store 和 domain', async () => {
    const first = createContext()
    const second = createContext()
    first.store.conversationList = [makeConversation('cvs-1')]
    second.store.conversationList = [makeConversation('cvs-2', 'groupChat')]
    await mountConversation(first)
    await mountConversation(second)

    second.store.currentConversationId = 'cvs-2'
    await nextTick()
    expect(second.enter).toHaveBeenCalledWith('cvs-2', 'groupChat')
    expect(first.enter).not.toHaveBeenCalled()

    second.store.currentConversationId = null
    await nextTick()
    expect(second.leave).toHaveBeenCalledTimes(1)
    expect(first.leave).not.toHaveBeenCalled()
  })

  it('当前 ID 先于会话列表出现时，列表就绪后补调 enter', async () => {
    const context = createContext()
    await mountConversation(context)
    context.store.currentConversationId = 'cvs-1'
    await nextTick()
    expect(context.enter).not.toHaveBeenCalled()

    context.store.conversationList = [makeConversation('cvs-1')]
    await nextTick()

    expect(context.enter).toHaveBeenCalledTimes(1)
    expect(context.enter).toHaveBeenCalledWith('cvs-1', 'singleChat')
  })

  it('安装前已有完整当前会话时立即同步', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1', 'groupChat')]
    context.store.currentConversationId = 'cvs-1'
    await mountConversation(context)
    await nextTick()

    expect(context.enter).toHaveBeenCalledTimes(1)
    expect(context.enter).toHaveBeenCalledWith('cvs-1', 'groupChat')
  })

  it('sdk ready 恢复后，同一当前会话也会重新同步', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1')]
    await mountConversation(context)
    context.store.currentConversationId = 'cvs-1'
    await nextTick()
    expect(context.enter).toHaveBeenCalledTimes(1)

    context.client.client = null
    await nextTick()
    context.client.client = {}
    context.client.sdkGeneration += 1
    await nextTick()

    expect(context.enter).toHaveBeenCalledTimes(2)
    expect(context.enter).toHaveBeenLastCalledWith('cvs-1', 'singleChat')
  })

  it('sdk 未初始化时允许 mock 注入，ready 后补齐同步与清理', async () => {
    const context = createContext()
    context.client.client = null
    await mountConversation(context)
    context.store.conversationList = [makeConversation('cvs-1')]
    context.store.currentConversationId = 'cvs-1'
    await nextTick()
    expect(context.enter).not.toHaveBeenCalled()

    context.client.client = {}
    context.client.sdkGeneration += 1
    await nextTick()
    expect(context.enter).toHaveBeenCalledTimes(1)

    context.client.client = null
    context.store.currentConversationId = null
    await nextTick()
    expect(context.leave).not.toHaveBeenCalled()

    context.client.client = {}
    context.client.sdkGeneration += 1
    await nextTick()
    expect(context.leave).toHaveBeenCalledTimes(1)
  })

  it('adapter 支持 clearCurrent 时，置空只清 SDK 而不重复清 store', async () => {
    const context = createContext()
    context.clearCurrent = vi.fn()
    context.store.conversationList = [makeConversation('cvs-1')]
    const { api } = await mountConversation(context)
    api.selectConversation('cvs-1')
    await nextTick()

    context.store.currentConversationId = null
    await nextTick()

    expect(context.clearCurrent).toHaveBeenCalledTimes(1)
    expect(context.leave).not.toHaveBeenCalled()
  })

  it('页面隐藏时旧 adapter 不通过 leave 误清 store，恢复可见后重新进入', async () => {
    const context = createContext()
    context.store.conversationList = [makeConversation('cvs-1')]
    const { api } = await mountConversation(context)
    api.selectConversation('cvs-1')
    await nextTick()

    context.client.pageVisible = false
    await nextTick()

    expect(context.leave).not.toHaveBeenCalled()
    expect(context.store.currentConversationId).toBe('cvs-1')

    context.client.pageVisible = true
    await nextTick()

    expect(context.enter).toHaveBeenCalledTimes(2)
  })
})
