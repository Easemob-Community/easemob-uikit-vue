import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearGroupMemberRequestQueues } from './group-member-request-queue'
import { useGroupStore } from '../store/group'

const fetchGroupMembers = vi.fn()

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    useLocale: () => ({ t: (key: string) => key }),
  }
})

vi.mock('./use-uikit', () => ({
  useUIKit: () => ({
    domains: {
      group: {
        fetchGroupMembers,
      },
    },
    stores: {
      group: useGroupStore(),
    },
  }),
}))

import { useGroup } from './use-group'

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function membersFrom(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => ({
    userId: `u${start + index}`,
  }))
}

describe('useGroup 群成员分页', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    fetchGroupMembers.mockReset()
  })

  it('登出使在途响应和排队任务失效，重新登录同群不等待旧请求', async () => {
    const store = useGroupStore()
    const first = createDeferred<any>()
    fetchGroupMembers.mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ list: [], cursor: 'new', hasMore: true })
    const { fetchGroupMembers: fetchMembers } = useGroup()
    const pending = fetchMembers('g1')
    const queued = fetchMembers('g1', 'old')
    clearGroupMemberRequestQueues(store)
    await fetchMembers('g1')
    first.resolve({ list: membersFrom(1, 2), cursor: 'old', hasMore: true })
    for (const result of await Promise.all([pending, queued]))
      expect(result).toEqual({ list: [], hasMore: false })
    expect(fetchGroupMembers).toHaveBeenCalledTimes(2)
    expect(store.getGroupMemberPagination('g1').cursor).toBe('new')
  })

  it('成员请求成功后记录对应群的游标和 hasMore', async () => {
    fetchGroupMembers.mockResolvedValue({
      list: [{ userId: 'u1' }],
      cursor: 'next-cursor',
      hasMore: true,
    })
    const store = useGroupStore()
    const { fetchGroupMembers: fetchMembers } = useGroup()

    await fetchMembers('g1', undefined, 50)

    expect(fetchGroupMembers).toHaveBeenCalledWith('g1', undefined, 50)
    expect(store.getGroupMemberPagination('g1')).toEqual({
      cursor: 'next-cursor',
      hasMore: true,
      initialized: true,
    })
  })

  it('成员请求失败时保留既有分页元数据', async () => {
    const store = useGroupStore()
    store.setGroupMemberPagination('g1', { cursor: 'existing', hasMore: true })
    fetchGroupMembers.mockRejectedValue(new Error('network failed'))
    const { fetchGroupMembers: fetchMembers } = useGroup()

    await expect(fetchMembers('g1')).rejects.toThrow('network failed')

    expect(store.getGroupMemberPagination('g1')).toEqual({
      cursor: 'existing',
      hasMore: true,
      initialized: true,
    })
  })

  it('首页在途时后续分页排队执行', async () => {
    const store = useGroupStore()
    store.setGroupMembers('g-race', membersFrom(1, 50))
    store.setGroupMemberPagination('g-race', { cursor: 'c50', hasMore: true })
    const firstPage = createDeferred<any>()
    const nextPage = createDeferred<any>()
    fetchGroupMembers
      .mockReturnValueOnce(firstPage.promise)
      .mockReturnValueOnce(nextPage.promise)
    const { fetchGroupMembers: fetchMembers } = useGroup()

    const initialRequest = fetchMembers('g-race')
    const nextRequest = fetchMembers('g-race', 'c50', 50)

    expect(fetchGroupMembers).toHaveBeenCalledTimes(1)

    store.setGroupMembers('g-race', membersFrom(1, 20))
    firstPage.resolve({ list: membersFrom(1, 20), cursor: 'c20', hasMore: true })
    await initialRequest
    await Promise.resolve()

    expect(fetchGroupMembers).toHaveBeenCalledTimes(2)
    expect(fetchGroupMembers.mock.calls[1]?.[1]).toBe('c20')

    store.appendGroupMembers('g-race', membersFrom(21, 40))
    nextPage.resolve({ list: membersFrom(21, 40), cursor: 'c40', hasMore: true })
    await nextRequest

    expect(store.getGroupMembers('g-race')).toHaveLength(40)
    expect(store.getGroupMemberPagination('g-race').cursor).toBe('c40')
  })

  it('分页先于首页发起时首页等待分页完成后再刷新', async () => {
    const store = useGroupStore()
    store.setGroupMembers('g-order', membersFrom(1, 50))
    store.setGroupMemberPagination('g-order', { cursor: 'c50', hasMore: true })
    const nextPage = createDeferred<any>()
    const firstPage = createDeferred<any>()
    fetchGroupMembers
      .mockReturnValueOnce(nextPage.promise)
      .mockReturnValueOnce(firstPage.promise)
    const { fetchGroupMembers: fetchMembers } = useGroup()

    const nextRequest = fetchMembers('g-order', 'c50', 50)
    const initialRequest = fetchMembers('g-order')

    expect(fetchGroupMembers).toHaveBeenCalledTimes(1)

    store.appendGroupMembers('g-order', membersFrom(51, 100))
    nextPage.resolve({ list: membersFrom(51, 100), cursor: 'c100', hasMore: true })
    await nextRequest
    await Promise.resolve()

    expect(fetchGroupMembers).toHaveBeenCalledTimes(2)
    store.setGroupMembers('g-order', membersFrom(1, 20))
    firstPage.resolve({ list: membersFrom(1, 20), cursor: 'c20', hasMore: true })
    await initialRequest

    expect(store.getGroupMembers('g-order')).toHaveLength(20)
    expect(store.getGroupMemberPagination('g-order').cursor).toBe('c20')
  })
})
