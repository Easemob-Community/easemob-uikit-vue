import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GroupDomain } from '../../../../uikit-sdk-websdk5/src/domain/group-domain'
import { ensureEventHandlerDeps, getEventHandlerDeps, setEventHandlerDeps } from '../../../../uikit-sdk-websdk5/src/event/deps'
import type { EventHandlerDeps } from '../../../../uikit-sdk-websdk5/src/event/deps'
import { createGroupHandlers } from '../../../../uikit-sdk-websdk5/src/event/group-events'
import { useGroupStore } from '../group'

function member(userId: string) {
  return { userId, nickname: userId }
}

describe('建群成员数与入群事件去重', () => {
  let previousDeps: EventHandlerDeps
  let insertChatNotice: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setActivePinia(createPinia())
    ensureEventHandlerDeps()
    previousDeps = getEventHandlerDeps()
    insertChatNotice = vi.fn()
    setEventHandlerDeps({
      ...previousDeps,
      insertChatNotice,
      resolveNoticeUserName: user => user?.nickname || user?.userId || '',
    })
  })

  afterEach(() => {
    setEventHandlerDeps(previousDeps)
  })

  async function setupGroup(memberIds: string[]) {
    const store = useGroupStore()
    const client = {
      currentUserId: 'owner',
      groupManager: {
        createGroup: vi.fn().mockResolvedValue({ groupId: 'g1' }),
        getGroupInfo: vi.fn().mockResolvedValue({
          groupId: 'g1',
          name: '新群',
          memberCount: memberIds.length + 1,
          owner: { userId: 'owner' },
        }),
      },
    }
    const domain = new GroupDomain(client as never, store)
    const handlers = createGroupHandlers({
      client: { currentUser: 'owner' },
      contact: { getInvite: vi.fn() },
      group: store,
    } as never)

    await domain.createGroup({ name: '新群', memberIds })
    return { store, handlers }
  }

  it('建群已计入邀请成员时同一入群事件不重复加人但仍插入通知', async () => {
    const { store, handlers } = await setupGroup(['hfp'])

    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('hfp')] } as never)

    expect(store.getGroupById('g1')?.memberCount).toBe(2)
    expect(insertChatNotice).toHaveBeenCalledTimes(1)
  })

  it('分批到达的建群成员只跳过预计数部分，普通新成员正常累加', async () => {
    const { store, handlers } = await setupGroup(['u1', 'u2'])

    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('u1')] } as never)
    expect(store.getGroupById('g1')?.memberCount).toBe(3)
    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('u2')] } as never)
    expect(store.getGroupById('g1')?.memberCount).toBe(3)
    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('u3')] } as never)

    expect(store.getGroupById('g1')?.memberCount).toBe(4)
    expect(insertChatNotice).toHaveBeenCalledTimes(3)
  })

  it('无邀请建群后的普通入群事件保持原计数行为', async () => {
    const { store, handlers } = await setupGroup([])

    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('u1')] } as never)

    expect(store.getGroupById('g1')?.memberCount).toBe(2)
  })

  it('预计数成员出群后重新入群仍正常累加', async () => {
    const { store, handlers } = await setupGroup(['hfp'])
    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('hfp')] } as never)

    handlers.onMembersExited?.({ groupId: 'g1', groupName: '新群', members: [member('hfp')] } as never)
    expect(store.getGroupById('g1')?.memberCount).toBe(1)
    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('hfp')] } as never)

    expect(store.getGroupById('g1')?.memberCount).toBe(2)
  })

  it('首次入群事件未到达时出群也会清除预计数标记', async () => {
    const { store, handlers } = await setupGroup(['hfp'])

    handlers.onMembersExited?.({ groupId: 'g1', groupName: '新群', members: [member('hfp')] } as never)
    expect(store.getGroupById('g1')?.memberCount).toBe(1)
    handlers.onMembersJoined?.({ groupId: 'g1', groupName: '新群', members: [member('hfp')] } as never)

    expect(store.getGroupById('g1')?.memberCount).toBe(2)
  })
})
