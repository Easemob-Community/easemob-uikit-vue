import { describe, expect, it, vi } from 'vitest'
import { CONVERSATION_TYPE } from '@easemob-community/uikit-core'
import type { UiConversation, UiGroup } from '@easemob-community/uikit-core'
import { backfillGroupConversationProfiles } from './group-profile-backfill'
import type { GroupProfileBackfillDeps } from './group-profile-backfill'

function makeConversation(patch: Partial<UiConversation>): UiConversation {
  return {
    id: 'g1',
    name: 'g1',
    type: CONVERSATION_TYPE.GROUPCHAT,
    unreadCount: 0,
    lastMessageText: '',
    isPinned: false,
    isMuted: false,
    marks: [],
    ...patch,
  }
}

function makeDeps(overrides: Partial<GroupProfileBackfillDeps> = {}) {
  const conversations = new Map<string, UiConversation>()
  const groups = new Map<string, UiGroup>()
  const deps: GroupProfileBackfillDeps = {
    getConversation: id => conversations.get(id),
    getGroupById: id => groups.get(id),
    addGroup: vi.fn((group) => {
      if (!groups.has(group.groupId))
        groups.set(group.groupId, group)
    }),
    updateConversation: (id, patch) => {
      const current = conversations.get(id)
      if (current)
        conversations.set(id, { ...current, ...patch })
    },
    fetchGroupInfo: vi.fn(async (groupId: string) => {
      const info: UiGroup = { groupId, groupName: '详情群名', avatar: 'detail-avatar.png' }
      return info
    }),
    requested: new Set<string>(),

    shouldSkipGroup: undefined as ((groupId: string) => boolean) | undefined,
    ...overrides,
  }
  return { deps, conversations, groups }
}

/** 等待 fetchGroupInfo 的 then/catch 链执行完 */
async function flushMicrotasks() {
  for (let i = 0; i < 4; i++)
    await Promise.resolve()
}

describe('群会话资料补全', () => {
  it('群 store 已有资料时直接回写会话，不发起请求', async () => {
    const { deps, conversations, groups } = makeDeps()
    conversations.set('g1', makeConversation({}))
    groups.set('g1', { groupId: 'g1', groupName: '群 store 群名', avatar: 'store-avatar.png' })

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    await flushMicrotasks()

    expect(conversations.get('g1')).toMatchObject({ name: '群 store 群名', avatar: 'store-avatar.png' })
    expect(deps.fetchGroupInfo).not.toHaveBeenCalled()
  })

  it('群 store 无资料时拉群详情并回写会话 name/avatar', async () => {
    const { deps, conversations } = makeDeps()
    conversations.set('g1', makeConversation({}))

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfo).toHaveBeenCalledWith('g1')
    expect(conversations.get('g1')).toMatchObject({ name: '详情群名', avatar: 'detail-avatar.png' })
  })

  it('拉取成功后群 store 缺失该群时补插（fetchGroupInfo 只 update 不 insert）', async () => {
    const { deps, conversations, groups } = makeDeps()
    conversations.set('g1', makeConversation({}))

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    await flushMicrotasks()

    expect(groups.get('g1')).toMatchObject({ groupId: 'g1', avatar: 'detail-avatar.png' })
  })

  it('资料齐全或非群会话不处理', async () => {
    const { deps, conversations } = makeDeps()
    conversations.set('g1', makeConversation({ name: '正常群', avatar: 'a.png' }))
    conversations.set('u1', makeConversation({ id: 'u1', type: CONVERSATION_TYPE.SINGLECHAT }))

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfo).not.toHaveBeenCalled()
    expect(deps.requested.size).toBe(0)
  })

  it('同一会话不重复发起请求（requested 去重）', async () => {
    const { deps, conversations } = makeDeps()
    conversations.set('g1', makeConversation({}))

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfo).toHaveBeenCalledTimes(1)
  })

  it('拉取失败时移出已请求集合并回调 onError，允许重试', async () => {
    const onError = vi.fn()
    const { deps, conversations } = makeDeps({
      fetchGroupInfo: vi.fn(async () => {
        throw new Error('network')
      }),
      onError,
    })
    conversations.set('g1', makeConversation({}))

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    await flushMicrotasks()

    expect(deps.requested.has('g1')).toBe(false)
    expect(onError).toHaveBeenCalledWith(['g1'], expect.any(Error))

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    expect(deps.fetchGroupInfo).toHaveBeenCalledTimes(2)
  })

  it('会话已被删除时拉取结果不回写', async () => {
    const { deps, conversations } = makeDeps()
    conversations.set('g1', makeConversation({}))

    backfillGroupConversationProfiles([conversations.get('g1')!], deps)
    conversations.delete('g1')
    await flushMicrotasks()

    expect(deps.updateConversation).toBeDefined()
    expect(conversations.has('g1')).toBe(false)
  })
})

describe('群会话资料批量聚合', () => {
  function seedGroups(count: number) {
    const ctx = makeDeps({
      fetchGroupInfoList: vi.fn(async (ids: string[]) =>
        ids.map(groupId => ({ groupId, groupName: `群名${groupId}`, avatar: `avatar-${groupId}.png` }))),
    })
    for (let i = 1; i <= count; i++) {
      const id = `g${i}`
      ctx.conversations.set(id, makeConversation({ id, name: id }))
    }
    return ctx
  }

  it('同轮多个缺失群合并为一次批量请求，不逐个单拉', async () => {
    const { deps, conversations, groups } = seedGroups(3)

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfoList).toHaveBeenCalledTimes(1)
    expect(deps.fetchGroupInfoList).toHaveBeenCalledWith(['g1', 'g2', 'g3'])
    expect(deps.fetchGroupInfo).not.toHaveBeenCalled()
    for (let i = 1; i <= 3; i++) {
      const id = `g${i}`
      expect(conversations.get(id)).toMatchObject({ name: `群名${id}`, avatar: `avatar-${id}.png` })
      expect(groups.get(id)).toMatchObject({ groupId: id })
    }
  })

  it('超过分片大小按 batchSize 分片请求', async () => {
    const { deps, conversations } = seedGroups(3)
    deps.batchSize = 2

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfoList).toHaveBeenCalledTimes(2)
    expect(deps.fetchGroupInfoList).toHaveBeenNthCalledWith(1, ['g1', 'g2'])
    expect(deps.fetchGroupInfoList).toHaveBeenNthCalledWith(2, ['g3'])
  })

  it('批量失败时整批移出已请求集合并回调 onError，允许重试', async () => {
    const onError = vi.fn()
    const { deps, conversations } = seedGroups(2)
    deps.fetchGroupInfoList = vi.fn(async () => {
      throw new Error('network')
    })
    deps.onError = onError

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.requested.size).toBe(0)
    expect(onError).toHaveBeenCalledWith(['g1', 'g2'], expect.any(Error))

    backfillGroupConversationProfiles([...conversations.values()], deps)
    expect(deps.fetchGroupInfoList).toHaveBeenCalledTimes(2)
  })

  it('批量返回中缺失的群保持已请求标记：不写会话、不随下轮重试', async () => {
    const { deps, conversations } = seedGroups(2)
    deps.fetchGroupInfoList = vi.fn(async (ids: string[]) =>
      ids.filter(id => id !== 'g2').map(groupId => ({ groupId, groupName: `群名${groupId}`, avatar: `avatar-${groupId}.png` })))

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(conversations.get('g1')?.avatar).toBe('avatar-g1.png')
    expect(conversations.get('g2')?.avatar).toBeUndefined()
    expect(deps.requested.has('g2')).toBe(true)

    backfillGroupConversationProfiles([...conversations.values()], deps)
    expect(deps.fetchGroupInfoList).toHaveBeenCalledTimes(1)
  })

  it('单个缺失群仍走单拉接口（复用 domain in-flight 去重）', async () => {
    const { deps, conversations } = seedGroups(1)

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfo).toHaveBeenCalledWith('g1')
    expect(deps.fetchGroupInfoList).not.toHaveBeenCalled()
  })

  it('终态群即使缺资料也不发起单拉或批量请求', async () => {
    const { deps, conversations } = seedGroups(2)
    deps.shouldSkipGroup = () => true

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.fetchGroupInfo).not.toHaveBeenCalled()
    expect(deps.fetchGroupInfoList).not.toHaveBeenCalled()
    expect(deps.requested.size).toBe(0)
  })

  it('请求途中转为终态时忽略晚到响应', async () => {
    const { deps, conversations } = seedGroups(1)
    let terminal = false
    deps.shouldSkipGroup = () => terminal
    deps.fetchGroupInfo = vi.fn(async () => {
      terminal = true
      return { groupId: 'g1', groupName: 'late-name', avatar: 'late-avatar' }
    })

    backfillGroupConversationProfiles([...conversations.values()], deps)
    await flushMicrotasks()

    expect(deps.addGroup).not.toHaveBeenCalled()
    expect(conversations.get('g1')?.name).not.toBe('late-name')
  })
})
