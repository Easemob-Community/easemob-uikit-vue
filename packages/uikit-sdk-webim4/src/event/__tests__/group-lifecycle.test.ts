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

function makeStores() {
  const groupList = [{ groupId: 'g1', groupName: 'Group 1' }]
  return {
    client: { currentUser: 'me', client: null },
    conversation: {
      setGroupConversationLifecycle: vi.fn(),
      clearGroupConversationLifecycle: vi.fn(),
      deleteConversation: vi.fn(),
    },
    message: { clearConversationMessages: vi.fn() },
    group: {
      groupList,
      getGroupById: vi.fn((id: string) => groupList.find(group => group.groupId === id)),
      addGroup: vi.fn(),
      removeGroup: vi.fn(),
      decrementMemberCount: vi.fn(),
      incrementMemberCount: vi.fn(),
    },
    contact: {
      getInvite: vi.fn(() => undefined),
      updateInviteStatus: vi.fn(),
      addInvite: vi.fn(),
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('webim4 group lifecycle events', () => {
  it('marks only self removal and keeps conversation history', () => {
    const stores = makeStores()
    const handlers = createGroupHandlers(stores as never)
    handlers.onGroupEvent?.({ operation: 'removeMember', id: 'g1', userId: 'me' } as never)

    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'removed', 'event')
    expect(stores.conversation.deleteConversation).not.toHaveBeenCalled()
    expect(stores.message.clearConversationMessages).not.toHaveBeenCalled()

    stores.conversation.setGroupConversationLifecycle.mockClear()
    handlers.onGroupEvent?.({ operation: 'removeMember', id: 'g1', userId: 'other' } as never)
    expect(stores.conversation.setGroupConversationLifecycle).not.toHaveBeenCalled()
  })

  it('marks destruction without deleting conversation history', () => {
    const stores = makeStores()
    createGroupHandlers(stores as never).onGroupEvent?.({ operation: 'destroy', id: 'g1' } as never)

    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'destroyed', 'event')
    expect(stores.conversation.deleteConversation).not.toHaveBeenCalled()
    expect(stores.message.clearConversationMessages).not.toHaveBeenCalled()
  })

  it('clears terminal state after directly rejoining', () => {
    const stores = makeStores()
    createGroupHandlers(stores as never).onGroupEvent?.({ operation: 'directJoined', id: 'g1' } as never)

    expect(stores.conversation.clearGroupConversationLifecycle).toHaveBeenCalledWith('g1')
  })
})
