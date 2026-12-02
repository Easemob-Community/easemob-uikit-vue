import type { SdkMessageDomain } from '@easemob-community/uikit-sdk-contract'
import { CONVERSATION_TYPE } from '@easemob-community/uikit-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearHistoryCursor, getHistoryCursor, setHistoryCursor } from '../message-history-cursor'
import { clearMessageHistoryRequests } from '../message-history-requests'
import { useMessageHistory } from '../use-message-history'

interface MockContext {
  domain: SdkMessageDomain
  conversation: {
    id: string
    type: typeof CONVERSATION_TYPE.GROUPCHAT
  }
  owner: object
}

const mockState = vi.hoisted(() => ({
  current: null as MockContext | null,
}))

vi.mock('../use-uikit', () => ({
  useUIKit: () => mockState.current!.owner,
}))

function createContext(id = 'group-1', sharedDomain?: SdkMessageDomain) {
  const domain = sharedDomain ?? {
    fetchHistory: vi.fn(),
  } as unknown as SdkMessageDomain
  const context = {
    domain,
    conversation: { id, type: CONVERSATION_TYPE.GROUPCHAT },
    owner: {},
  } satisfies MockContext
  context.owner = {
    domains: { message: domain },
    stores: {
      conversation: {
        get currentConversation() {
          return context.conversation
        },
        get currentConversationId() {
          return context.conversation.id
        },
      },
      message: { getMessages: () => [] },
    },
  }
  return context
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function page(cursor: string, hasMore = true) {
  return { list: [], cursor, hasMore }
}

beforeEach(() => {
  mockState.current = null
  clearHistoryCursor('group-1')
  clearHistoryCursor('group-2')
  vi.clearAllMocks()
})

describe('useMessageHistory 请求协调', () => {
  it('同 Domain 的不同实例复用同 cursor 请求，settle 后允许重新请求', async () => {
    const context = createContext()
    mockState.current = context
    const pending = deferred<ReturnType<typeof page>>()
    vi.mocked(context.domain.fetchHistory).mockReturnValue(pending.promise)
    const first = useMessageHistory()
    const second = useMessageHistory()

    const firstRequest = first.fetchHistoryMessages()
    const secondRequest = second.fetchHistoryMessages()
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(1)

    pending.resolve(page('cursor-1'))
    await expect(firstRequest).resolves.toMatchObject({ cursor: 'cursor-1' })
    await expect(secondRequest).resolves.toMatchObject({ cursor: 'cursor-1' })
    expect(getHistoryCursor('group-1').cursor).toBe('cursor-1')
    expect(first.loading.value).toBe(false)
    expect(second.loading.value).toBe(false)

    await second.fetchHistoryMessages('')
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(2)
  })

  it('共享请求失败后清理 in-flight，后续可以重试', async () => {
    const context = createContext()
    mockState.current = context
    const error = new Error('network failed')
    vi.mocked(context.domain.fetchHistory)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(page('cursor-retry'))
    const first = useMessageHistory()
    const second = useMessageHistory()

    const firstRequest = first.fetchHistoryMessages()
    const secondRequest = second.fetchHistoryMessages()
    await expect(firstRequest).rejects.toBe(error)
    await expect(secondRequest).rejects.toBe(error)
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(1)

    await expect(second.fetchHistoryMessages()).resolves.toMatchObject({ cursor: 'cursor-retry' })
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(2)
  })

  it('同会话异 cursor 串行执行，较早请求 settle 不提前关闭 loading', async () => {
    const context = createContext()
    mockState.current = context
    const firstPage = deferred<ReturnType<typeof page>>()
    const secondPage = deferred<ReturnType<typeof page>>()
    vi.mocked(context.domain.fetchHistory)
      .mockReturnValueOnce(firstPage.promise)
      .mockReturnValueOnce(secondPage.promise)
    const api = useMessageHistory()

    const firstRequest = api.fetchHistoryMessages('cursor-1')
    const secondRequest = api.fetchHistoryMessages('cursor-2')
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(1)

    firstPage.resolve(page('cursor-1'))
    await firstRequest
    await Promise.resolve()
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(2)
    expect(api.loading.value).toBe(true)

    secondPage.resolve(page('cursor-2', false))
    await secondRequest
    expect(api.loading.value).toBe(false)
    expect(getHistoryCursor('group-1')).toEqual({ cursor: 'cursor-2', isLast: true })
  })

  it('清理后旧请求晚到不会覆盖新游标或清理新请求', async () => {
    const context = createContext()
    mockState.current = context
    const oldPage = deferred<ReturnType<typeof page>>()
    const newPage = deferred<ReturnType<typeof page>>()
    vi.mocked(context.domain.fetchHistory)
      .mockResolvedValue(page('cursor-latest'))
      .mockReturnValueOnce(oldPage.promise)
      .mockReturnValueOnce(newPage.promise)
    const api = useMessageHistory()

    const oldRequest = api.fetchHistoryMessages()
    clearMessageHistoryRequests(context.domain)
    const newRequest = api.fetchHistoryMessages()
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(2)

    newPage.resolve(page('cursor-new'))
    await newRequest
    oldPage.resolve(page('cursor-old'))
    await oldRequest

    expect(getHistoryCursor('group-1').cursor).toBe('cursor-new')
    await api.fetchHistoryMessages()
    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(3)
  })

  it('清理后排队任务不再调用 Domain', async () => {
    const context = createContext()
    mockState.current = context
    const firstPage = deferred<ReturnType<typeof page>>()
    const secondPage = deferred<ReturnType<typeof page>>()
    vi.mocked(context.domain.fetchHistory)
      .mockReturnValueOnce(firstPage.promise)
      .mockReturnValueOnce(secondPage.promise)
    const api = useMessageHistory()

    const firstRequest = api.fetchHistoryMessages('cursor-1')
    const secondRequest = api.fetchHistoryMessages('cursor-2')
    clearMessageHistoryRequests(context.domain)
    firstPage.resolve(page('cursor-1'))
    await firstRequest
    await Promise.resolve()

    expect(context.domain.fetchHistory).toHaveBeenCalledTimes(1)
    await expect(secondRequest).resolves.toBeUndefined()
    expect(getHistoryCursor('group-1')).toEqual({ cursor: '', isLast: false })
  })

  it('请求失效后返回 undefined 且不写历史游标', async () => {
    const context = createContext()
    mockState.current = context
    const pending = deferred<ReturnType<typeof page>>()
    vi.mocked(context.domain.fetchHistory).mockReturnValue(pending.promise)
    const api = useMessageHistory()

    const request = api.fetchHistoryMessages()
    clearMessageHistoryRequests(context.domain)
    pending.resolve(page('cursor-stale'))

    await expect(request).resolves.toBeUndefined()
    expect(getHistoryCursor('group-1')).toEqual({ cursor: '', isLast: false })
  })

  it('请求失效后最终 reject 也返回 undefined', async () => {
    const context = createContext()
    mockState.current = context
    const pending = deferred<ReturnType<typeof page>>()
    vi.mocked(context.domain.fetchHistory).mockReturnValue(pending.promise)
    const api = useMessageHistory()

    const request = api.fetchHistoryMessages()
    clearMessageHistoryRequests(context.domain)
    pending.reject(new Error('logout rejected request'))

    await expect(request).resolves.toBeUndefined()
    expect(getHistoryCursor('group-1')).toEqual({ cursor: '', isLast: false })
  })

  it('全量清理历史游标避免同 ID 会话沿用旧分页', async () => {
    setHistoryCursor('group-1', 'cursor-old-account', true)
    const cursorModule = await import('../message-history-cursor')

    expect(cursorModule.clearAllHistoryCursors).toBeTypeOf('function')
    cursorModule.clearAllHistoryCursors()

    expect(getHistoryCursor('group-1')).toEqual({ cursor: '', isLast: false })
  })

  it('共享 Domain 的不同 Provider 只失效各自的请求', async () => {
    const firstContext = createContext()
    const secondContext = createContext('group-1', firstContext.domain)
    const firstPage = deferred<ReturnType<typeof page>>()
    const secondPage = deferred<ReturnType<typeof page>>()
    vi.mocked(firstContext.domain.fetchHistory)
      .mockReturnValueOnce(firstPage.promise)
      .mockReturnValueOnce(secondPage.promise)

    mockState.current = firstContext
    const first = useMessageHistory()
    mockState.current = secondContext
    const second = useMessageHistory()
    const firstRequest = first.fetchHistoryMessages()
    const secondRequest = second.fetchHistoryMessages()
    expect(firstContext.domain.fetchHistory).toHaveBeenCalledTimes(2)

    clearMessageHistoryRequests(firstContext.domain, firstContext.owner)
    secondPage.resolve(page('cursor-second'))
    firstPage.resolve(page('cursor-first'))

    await expect(firstRequest).resolves.toBeUndefined()
    await expect(secondRequest).resolves.toMatchObject({ cursor: 'cursor-second' })
  })

  it('不同 Domain 不共享进行中请求', async () => {
    const firstContext = createContext()
    const secondContext = createContext()
    vi.mocked(firstContext.domain.fetchHistory).mockResolvedValue(page('first'))
    vi.mocked(secondContext.domain.fetchHistory).mockResolvedValue(page('second'))

    mockState.current = firstContext
    const first = useMessageHistory()
    mockState.current = secondContext
    const second = useMessageHistory()
    await Promise.all([first.fetchHistoryMessages(), second.fetchHistoryMessages()])

    expect(firstContext.domain.fetchHistory).toHaveBeenCalledTimes(1)
    expect(secondContext.domain.fetchHistory).toHaveBeenCalledTimes(1)
  })
})
