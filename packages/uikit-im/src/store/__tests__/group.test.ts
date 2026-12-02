import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUP_MEMBER_ROLE } from '@easemob-community/uikit-core'
import { useGroupStore } from '../group'

describe('group store 成员角色', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('群详情晚到时应校正新旧群主且不影响管理员', () => {
    const store = useGroupStore()
    store.setList([{ groupId: 'g1', groupName: 'Group 1', owner: 'old-owner' }])
    store.setGroupMembers('g1', [
      { userId: 'old-owner', role: GROUP_MEMBER_ROLE.OWNER },
      { userId: 'new-owner', role: GROUP_MEMBER_ROLE.MEMBER },
      { userId: 'admin-user', role: GROUP_MEMBER_ROLE.ADMIN },
      { userId: 'member', role: GROUP_MEMBER_ROLE.MEMBER },
    ])

    store.updateGroup('g1', { owner: 'new-owner' })

    expect(store.getGroupMembers('g1').map(member => [member.userId, member.role])).toEqual([
      ['old-owner', GROUP_MEMBER_ROLE.MEMBER],
      ['new-owner', GROUP_MEMBER_ROLE.OWNER],
      ['admin-user', GROUP_MEMBER_ROLE.ADMIN],
      ['member', GROUP_MEMBER_ROLE.MEMBER],
    ])
  })
})
