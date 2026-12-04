import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createGroupHandlers } from '../group-events'

vi.mock('../deps', () => ({
  getEventHandlerDeps: () => ({
    t: (key: string) => key,
    insertChatNotice: vi.fn(),
    buildAnnouncementNoticeText: vi.fn(),
    resolveNoticeUserName: (user?: { userId?: string }) => user?.userId || '',
  }),
}))

function makeStores(deleteConversationOnGroupDestroyed?: boolean) {
  const groupList = [{ groupId: 'g1', groupName: 'Group 1' }]
  const stores = {
    client: {
      currentUser: 'me',
      client: deleteConversationOnGroupDestroyed === undefined ? null : { deleteConversationOnGroupDestroyed },
    },
    conversation: {
      setGroupConversationLifecycle: vi.fn(),
      clearGroupConversationLifecycle: vi.fn(),
      deleteConversation: vi.fn(),
    },
    message: { clearConversationMessages: vi.fn() },
    group: {
      groupList,
      getGroupById: vi.fn((id: string) => groupList.find(group => group.groupId === id)),
      addGroup: vi.fn((group: { groupId: string }) => groupList.push(group as never)),
      removeGroup: vi.fn(),
      incrementMemberCount: vi.fn(),
      consumePreCountedMembers: vi.fn(() => 0),
      getGroupJoinRequests: vi.fn(() => []),
      setGroupJoinRequests: vi.fn(),
    },
    contact: {
      getInvite: vi.fn(() => undefined),
      updateInviteStatus: vi.fn(),
      addInvite: vi.fn(),
    },
  }
  return stores
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('websdk5 group lifecycle events', () => {
  it('marks self removal without deleting conversation history', () => {
    const stores = makeStores()
    createGroupHandlers(stores as never).onUserRemoved?.({ groupId: 'g1', groupName: 'Group 1' } as never)

    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'removed', 'event')
    expect(stores.conversation.deleteConversation).not.toHaveBeenCalled()
    expect(stores.message.clearConversationMessages).not.toHaveBeenCalled()
  })

  it('keeps destroyed group conversations by default', () => {
    const stores = makeStores()
    createGroupHandlers(stores as never).onGroupDestroyed?.({ groupId: 'g1', groupName: 'Group 1' } as never)

    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'destroyed', 'event')
    expect(stores.conversation.deleteConversation).not.toHaveBeenCalled()
    expect(stores.message.clearConversationMessages).not.toHaveBeenCalled()
  })

  it('honors explicit legacy auto-delete configuration', () => {
    const stores = makeStores(true)
    createGroupHandlers(stores as never).onGroupDestroyed?.({ groupId: 'g1', groupName: 'Group 1' } as never)

    expect(stores.conversation.deleteConversation).toHaveBeenCalledWith('g1')
    expect(stores.message.clearConversationMessages).toHaveBeenCalledWith('g1')
  })

  it('clears terminal state when the current user rejoins', () => {
    const stores = makeStores()
    createGroupHandlers(stores as never).onMembersJoined?.({
      groupId: 'g1',
      groupName: 'Group 1',
      members: [{ userId: 'me' }],
    } as never)

    expect(stores.conversation.clearGroupConversationLifecycle).toHaveBeenCalledWith('g1')
  })

  it.each(['onAutoAcceptInvitationFromGroup', 'onRequestToJoinAccepted'] as const)('%s clears terminal state without requiring another event', (method) => {
    const stores = makeStores()
    const handlers = createGroupHandlers(stores as never)
    const payload = method === 'onAutoAcceptInvitationFromGroup'
      ? { groupId: 'g1', groupName: 'Group 1' }
      : { groupId: 'g1', groupName: 'Group 1', accepter: { userId: 'owner' } }

    handlers[method]?.(payload as never)

    expect(stores.conversation.clearGroupConversationLifecycle).toHaveBeenCalledWith('g1')
  })
})
