import type { MultiDeviceEvent } from 'easemob-websdk'
import type { UiContactInvite, UiGroup } from '@easemob-community/uikit-sdk-contract'
import { describe, expect, it, vi } from 'vitest'
import { createMultiDeviceContactHandler } from '../contact-events'
import { createMultiDeviceGroupHandler } from '../group-events'
import type { EventStores } from '../types'

const SELF = 'me'

type ContactEvent = Extract<MultiDeviceEvent, { category: 'contact' }>
type GroupEvent = Extract<MultiDeviceEvent, { category: 'group' }>

function makeContactEvent(overrides: Partial<ContactEvent> = {}): ContactEvent {
  return {
    category: 'contact',
    operation: 'CONTACT_REMOVE',
    targetUserId: 'peer1',
    ...overrides,
  } as ContactEvent
}

function makeGroupEvent(overrides: Partial<GroupEvent> = {}): GroupEvent {
  return {
    category: 'group',
    operation: 'GROUP_JOIN',
    groupId: 'g1',
    ...overrides,
  } as GroupEvent
}

function makeStores(options: {
  contacts?: string[]
  invites?: UiContactInvite[]
  groups?: UiGroup[]
  deleteConversationOnGroupDestroyed?: boolean
} = {}) {
  const contactList = (options.contacts ?? []).map(userId => ({ userId, name: userId }))
  const invites = [...(options.invites ?? [])]
  const groupList = [...(options.groups ?? [])]
  const stores = {
    client: {
      currentUser: SELF,
      client: options.deleteConversationOnGroupDestroyed === undefined
        ? null
        : { deleteConversationOnGroupDestroyed: options.deleteConversationOnGroupDestroyed },
    },
    message: {
      clearConversationMessages: vi.fn(),
    },
    conversation: {
      conversationList: [],
      deleteConversation: vi.fn(),
      updateConversation: vi.fn(),
      setGroupConversationLifecycle: vi.fn(),
      clearGroupConversationLifecycle: vi.fn(),
    },
    contact: {
      contactList,
      getContact: vi.fn((userId: string) => contactList.find(c => c.userId === userId)),
      addContact: vi.fn((c: { userId: string, name: string }) => contactList.push(c)),
      removeContact: vi.fn((userId: string) => {
        const index = contactList.findIndex(c => c.userId === userId)
        if (index > -1)
          contactList.splice(index, 1)
      }),
      getInvite: vi.fn((id: string) => invites.find(i => i.id === id)),
      addInvite: vi.fn(),
      removeInvite: vi.fn((id: string) => {
        const index = invites.findIndex(i => i.id === id)
        if (index > -1)
          invites.splice(index, 1)
      }),
      updateInviteStatus: vi.fn((id: string, status: UiContactInvite['status']) => {
        const invite = invites.find(i => i.id === id)
        if (invite)
          invite.status = status
      }),
      addToBlackList: vi.fn(),
      removeFromBlackList: vi.fn(),
    },
    group: {
      groupList,
      getGroupById: vi.fn((groupId: string) => groupList.find(g => g.groupId === groupId)),
      addGroup: vi.fn((g: UiGroup) => groupList.push(g)),
      removeGroup: vi.fn((groupId: string) => {
        const index = groupList.findIndex(g => g.groupId === groupId)
        if (index > -1)
          groupList.splice(index, 1)
      }),
      updateGroup: vi.fn(),
      removeGroupMembers: vi.fn(),
      decrementMemberCount: vi.fn(),
      updateGroupMemberRole: vi.fn(),
      addGroupMuteMembers: vi.fn(),
      removeGroupMuteMembers: vi.fn(),
      addGroupBlocklistMembers: vi.fn(),
      removeGroupBlocklistMembers: vi.fn(),
      addGroupAllowlistMembers: vi.fn(),
      removeGroupAllowlistMembers: vi.fn(),
    },
  } as unknown as EventStores
  return { stores, contactList, invites, groupList }
}

function makeInvite(id: string, status: UiContactInvite['status'] = 'pending'): UiContactInvite {
  return { id, type: 'contact', userId: id, status, timestamp: 0 }
}

describe('createMultiDeviceContactHandler', () => {
  it('联系人 REMOVE 移除联系人与邀请记录', () => {
    const { stores, contactList, invites } = makeStores({ contacts: ['peer1'], invites: [makeInvite('peer1')] })
    createMultiDeviceContactHandler(stores)(makeContactEvent({ operation: 'CONTACT_REMOVE' }))
    expect(contactList).toHaveLength(0)
    expect(invites).toHaveLength(0)
  })

  it('联系人 ACCEPT 加入联系人并清除邀请', () => {
    const { stores, contactList, invites } = makeStores({ invites: [makeInvite('peer1')] })
    createMultiDeviceContactHandler(stores)(makeContactEvent({ operation: 'CONTACT_ACCEPT' }))
    expect(contactList.map(c => c.userId)).toEqual(['peer1'])
    expect(invites).toHaveLength(0)
  })

  it('联系人 DECLINE 仅在有邀请记录时置为 declined', () => {
    const withInvite = makeStores({ invites: [makeInvite('peer1')] })
    createMultiDeviceContactHandler(withInvite.stores)(makeContactEvent({ operation: 'CONTACT_DECLINE' }))
    expect(withInvite.invites[0].status).toBe('declined')

    const withoutInvite = makeStores()
    createMultiDeviceContactHandler(withoutInvite.stores)(makeContactEvent({ operation: 'CONTACT_DECLINE' }))
    expect(withoutInvite.stores.contact.updateInviteStatus).not.toHaveBeenCalled()
  })

  it('联系人 BAN / ALLOW 同步黑名单', () => {
    const { stores } = makeStores()
    const handler = createMultiDeviceContactHandler(stores)
    handler(makeContactEvent({ operation: 'CONTACT_BAN' }))
    expect(stores.contact.addToBlackList).toHaveBeenCalledWith({ userId: 'peer1', name: 'peer1' })
    handler(makeContactEvent({ operation: 'CONTACT_ALLOW' }))
    expect(stores.contact.removeFromBlackList).toHaveBeenCalledWith('peer1')
  })

  it('缺少 targetUserId 时不做任何变更', () => {
    const { stores } = makeStores({ contacts: ['peer1'] })
    createMultiDeviceContactHandler(stores)(makeContactEvent({ targetUserId: '' }))
    expect(stores.contact.removeContact).not.toHaveBeenCalled()
  })
})

describe('createMultiDeviceGroupHandler', () => {
  it('群组 CREATE / JOIN 入列新群且不重复添加', () => {
    const { stores, groupList } = makeStores({ groups: [{ groupId: 'g0', groupName: 'g0' } as UiGroup] })
    const handler = createMultiDeviceGroupHandler(stores)
    handler(makeGroupEvent({ operation: 'GROUP_CREATE', groupId: 'g1', groupName: '新群' }))
    expect(groupList.map(g => g.groupId)).toEqual(['g0', 'g1'])
    handler(makeGroupEvent({ operation: 'GROUP_JOIN', groupId: 'g1' }))
    expect(groupList).toHaveLength(2)
  })

  it('群组 JOIN 将对应群邀请置为 accepted', () => {
    const { stores } = makeStores({ invites: [{ ...makeInvite('g1'), type: 'group', groupId: 'g1' }] })
    createMultiDeviceGroupHandler(stores)(makeGroupEvent({ operation: 'GROUP_JOIN' }))
    expect(stores.contact.updateInviteStatus).toHaveBeenCalledWith('g1', 'accepted')
  })

  it('群组 LEAVE 写入 left 且保留会话与本地消息', () => {
    const { stores, groupList } = makeStores({ groups: [{ groupId: 'g1', groupName: 'g1' } as UiGroup] })
    createMultiDeviceGroupHandler(stores)(makeGroupEvent({ operation: 'GROUP_LEAVE' }))
    expect(groupList).toHaveLength(0)
    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'left', 'event')
    expect(stores.conversation.deleteConversation).not.toHaveBeenCalled()
    expect(stores.message.clearConversationMessages).not.toHaveBeenCalled()
  })

  it('群组 DESTROY 默认保留，显式旧配置才清理会话', () => {
    const keep = makeStores({ groups: [{ groupId: 'g1' } as UiGroup] })
    createMultiDeviceGroupHandler(keep.stores)(makeGroupEvent({ operation: 'GROUP_DESTROY' }))
    expect(keep.groupList).toHaveLength(0)
    expect(keep.stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'destroyed', 'event')
    expect(keep.stores.conversation.deleteConversation).not.toHaveBeenCalled()
    expect(keep.stores.message.clearConversationMessages).not.toHaveBeenCalled()

    const remove = makeStores({ groups: [{ groupId: 'g1' } as UiGroup], deleteConversationOnGroupDestroyed: true })
    createMultiDeviceGroupHandler(remove.stores)(makeGroupEvent({ operation: 'GROUP_DESTROY' }))
    expect(remove.stores.conversation.deleteConversation).toHaveBeenCalledWith('g1')
    expect(remove.stores.message.clearConversationMessages).toHaveBeenCalledWith('g1')
  })

  it('群组 JOIN 清除旧终态', () => {
    const { stores } = makeStores()
    createMultiDeviceGroupHandler(stores)(makeGroupEvent({ operation: 'GROUP_JOIN' }))
    expect(stores.conversation.clearGroupConversationLifecycle).toHaveBeenCalledWith('g1')
  })

  it('群组 KICK 移除成员并递减成员数', () => {
    const { stores } = makeStores({ groups: [{ groupId: 'g1' } as UiGroup] })
    createMultiDeviceGroupHandler(stores)(makeGroupEvent({ operation: 'GROUP_KICK', userIds: ['u1', 'u2'] }))
    expect(stores.group.removeGroupMembers).toHaveBeenCalledWith('g1', ['u1', 'u2'])
    expect(stores.group.decrementMemberCount).toHaveBeenCalledWith('g1', 2)
  })

  it('群组管理员增删 更新成员角色', () => {
    const { stores } = makeStores()
    const handler = createMultiDeviceGroupHandler(stores)
    handler(makeGroupEvent({ operation: 'GROUP_ADD_ADMIN', userIds: ['u1'] }))
    expect(stores.group.updateGroupMemberRole).toHaveBeenCalledWith('g1', 'u1', 'admin')
    handler(makeGroupEvent({ operation: 'GROUP_REMOVE_ADMIN', userIds: ['u1'] }))
    expect(stores.group.updateGroupMemberRole).toHaveBeenCalledWith('g1', 'u1', 'member')
  })

  it('群组群主转让 更新群主并互换新旧群主角色', () => {
    const { stores } = makeStores({
      groups: [{ groupId: 'g1', owner: SELF, role: 'owner' } as unknown as UiGroup],
    })
    createMultiDeviceGroupHandler(stores)(makeGroupEvent({ operation: 'GROUP_ASSIGN_OWNER', userIds: ['u9'] }))
    expect(stores.group.updateGroup).toHaveBeenCalledWith('g1', { owner: 'u9', role: 'member' })
    expect(stores.group.updateGroupMemberRole).toHaveBeenCalledWith('g1', 'u9', 'owner')
    expect(stores.group.updateGroupMemberRole).toHaveBeenCalledWith('g1', SELF, 'member')
  })

  it('全员禁言开关更新群 mute 标记', () => {
    const { stores } = makeStores()
    const handler = createMultiDeviceGroupHandler(stores)
    handler(makeGroupEvent({ operation: 'GROUP_ALL_BAN' }))
    expect(stores.group.updateGroup).toHaveBeenCalledWith('g1', { mute: true })
    handler(makeGroupEvent({ operation: 'GROUP_REMOVE_ALL_BAN' }))
    expect(stores.group.updateGroup).toHaveBeenCalledWith('g1', { mute: false })
  })

  it('语义歧义的操作（如 GROUP_APPLY）不做任何 store 变更', () => {
    const { stores, groupList } = makeStores({ groups: [{ groupId: 'g1' } as UiGroup] })
    createMultiDeviceGroupHandler(stores)(makeGroupEvent({ operation: 'GROUP_APPLY' }))
    expect(groupList).toHaveLength(1)
    expect(stores.group.updateGroup).not.toHaveBeenCalled()
    expect(stores.group.removeGroup).not.toHaveBeenCalled()
    expect(stores.contact.updateInviteStatus).not.toHaveBeenCalled()
  })
})
