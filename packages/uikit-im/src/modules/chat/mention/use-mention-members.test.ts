import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGroupStore } from '../../../store/group'

const fetchGroupMembers = vi.fn()

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    useLocale: () => ({ t: (key: string) => key }),
  }
})

vi.mock('../../../composables/use-uikit', () => ({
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

import { useMentionMembers } from './use-mention-members'

interface PageFixture {
  userIds: string[]
  cursor?: string
  hasMore: boolean
}

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

describe('useMentionMembers', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    fetchGroupMembers.mockReset()
  })

  function mockPage(fixture: PageFixture) {
    fetchGroupMembers.mockImplementationOnce(async (
      groupId: string,
      cursor: string | undefined,
    ) => {
      const store = useGroupStore()
      const members = fixture.userIds.map(userId => ({ userId }))
      if (cursor)
        store.appendGroupMembers(groupId, members)
      else
        store.setGroupMembers(groupId, members)
      return {
        list: members,
        cursor: fixture.cursor,
        hasMore: fixture.hasMore,
      }
    })
  }

  it('首查按群去重并使用 50 人页大小', async () => {
    const deferred = createDeferred<PageFixture>()
    fetchGroupMembers.mockReturnValueOnce(deferred.promise)
    const { ensureInitial } = useMentionMembers(() => 'g1')

    const first = ensureInitial()
    const second = ensureInitial()

    expect(fetchGroupMembers).toHaveBeenCalledTimes(1)
    expect(fetchGroupMembers).toHaveBeenCalledWith('g1', undefined, 50)

    useGroupStore().setGroupMembers('g1', [{ userId: 'u1' }])
    deferred.resolve({ userIds: ['u1'], cursor: undefined, hasMore: false })
    await Promise.all([first, second])
    expect(useGroupStore().getGroupMembers('g1')).toHaveLength(1)
  })

  it('已有成员和初始化分页时不重复首查', async () => {
    const store = useGroupStore()
    store.setGroupMembers('g1', [{ userId: 'cached' }])
    store.setGroupMemberPagination('g1', { cursor: 'next', hasMore: true })
    const { ensureInitial } = useMentionMembers(() => 'g1')

    await ensureInitial()

    expect(fetchGroupMembers).not.toHaveBeenCalled()
  })

  it('触底时追加下一页并合并并发调用', async () => {
    const store = useGroupStore()
    store.setGroupMembers('g1', [{ userId: 'u1' }])
    store.setGroupMemberPagination('g1', { cursor: 'next', hasMore: true })
    const deferred = createDeferred<PageFixture>()
    fetchGroupMembers.mockReturnValueOnce(deferred.promise)
    const { loadMore, hasMore, loadingMore } = useMentionMembers(() => 'g1')

    const first = loadMore()
    const second = loadMore()

    expect(loadingMore.value).toBe(true)
    expect(fetchGroupMembers).toHaveBeenCalledTimes(1)
    expect(fetchGroupMembers).toHaveBeenCalledWith('g1', 'next', 50)

    store.appendGroupMembers('g1', [{ userId: 'u2' }])
    deferred.resolve({ userIds: ['u2'], cursor: undefined, hasMore: false })
    await Promise.all([first, second])

    expect(store.getGroupMembers('g1').map(member => member.userId)).toEqual(['u1', 'u2'])
    expect(hasMore.value).toBe(false)
    expect(loadingMore.value).toBe(false)
  })

  it('hasMore 为 true 但缺少 cursor 时阻断后续请求', async () => {
    useGroupStore().setGroupMemberPagination('g1', { cursor: undefined, hasMore: true })
    const { loadMore, hasMore } = useMentionMembers(() => 'g1')

    await loadMore()
    await loadMore()

    expect(fetchGroupMembers).not.toHaveBeenCalled()
    expect(hasMore.value).toBe(false)
  })

  it('下一页重复 cursor 时阻断后续请求', async () => {
    const store = useGroupStore()
    store.setGroupMemberPagination('g1', { cursor: 'same', hasMore: true })
    mockPage({ userIds: ['u2'], cursor: 'same', hasMore: true })
    const { loadMore, hasMore } = useMentionMembers(() => 'g1')

    await loadMore()
    await loadMore()

    expect(fetchGroupMembers).toHaveBeenCalledTimes(1)
    expect(hasMore.value).toBe(false)
  })

  it('异常空页仍声称有下一页时阻断后续请求', async () => {
    useGroupStore().setGroupMemberPagination('g1', { cursor: 'next', hasMore: true })
    mockPage({ userIds: [], cursor: 'later', hasMore: true })
    const { loadMore, hasMore } = useMentionMembers(() => 'g1')

    await loadMore()
    await loadMore()

    expect(fetchGroupMembers).toHaveBeenCalledTimes(1)
    expect(hasMore.value).toBe(false)
  })

  it('切群后按当前群读取分页且数据互不影响', async () => {
    const groupId = ref('g1')
    mockPage({ userIds: ['u1'], cursor: 'g1-next', hasMore: true })
    const { ensureInitial, hasMore } = useMentionMembers(groupId)
    await ensureInitial()

    groupId.value = 'g2'
    mockPage({ userIds: ['u2'], cursor: undefined, hasMore: false })
    await ensureInitial()

    expect(useGroupStore().getGroupMembers('g1').map(member => member.userId)).toEqual(['u1'])
    expect(useGroupStore().getGroupMembers('g2').map(member => member.userId)).toEqual(['u2'])
    expect(hasMore.value).toBe(false)
  })

  it('上一群分页在途时当前群仍可独立加载下一页', async () => {
    const store = useGroupStore()
    store.setGroupMemberPagination('g1', { cursor: 'g1-next', hasMore: true })
    store.setGroupMemberPagination('g2', { cursor: 'g2-next', hasMore: true })
    const g1Page = createDeferred<PageFixture>()
    fetchGroupMembers.mockImplementationOnce(() => g1Page.promise)
    const groupId = ref('g1')
    const { loadMore, loadingMore } = useMentionMembers(groupId)

    const g1Request = loadMore()
    groupId.value = 'g2'
    mockPage({ userIds: ['g2-user'], cursor: undefined, hasMore: false })
    const g2Request = loadMore()

    expect(fetchGroupMembers).toHaveBeenCalledWith('g2', 'g2-next', 50)
    expect(loadingMore.value).toBe(true)
    await g2Request
    expect(loadingMore.value).toBe(false)

    g1Page.resolve({ userIds: ['g1-user'], cursor: undefined, hasMore: false })
    await g1Request
    expect(loadingMore.value).toBe(false)
  })
})
