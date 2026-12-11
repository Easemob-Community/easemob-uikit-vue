import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUP_MEMBER_ROLE } from '@easemob-community/uikit-core'
import { useGroupStore } from '../group'

describe('group store 成员角色', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('v3 普通成员结果替换首页时应保留已同步管理员', () => {
    const store = useGroupStore()
    store.setList([{ groupId: 'g1', groupName: 'Group 1', owner: 'owner' }])
    store.setGroupMembers('g1', [
      { userId: 'owner', role: GROUP_MEMBER_ROLE.OWNER },
      { userId: 'admin-user', role: GROUP_MEMBER_ROLE.ADMIN },
      { userId: 'member', role: GROUP_MEMBER_ROLE.MEMBER },
    ])
    store.markGroupAdminSynced('g1')

    store.setGroupMembers('g1', [
      { userId: 'member', role: GROUP_MEMBER_ROLE.MEMBER },
      { userId: 'another-member', role: GROUP_MEMBER_ROLE.MEMBER },
    ])

    expect(store.getGroupMembers('g1').find(member => member.userId === 'admin-user')?.role)
      .toBe(GROUP_MEMBER_ROLE.ADMIN)
    expect(store.getGroupMembers('g1')).toHaveLength(3)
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

  it('按群保存并清理成员分页元数据', () => {
    const store = useGroupStore()

    expect(store.getGroupMemberPagination('g1')).toEqual({
      cursor: undefined,
      hasMore: false,
      initialized: false,
    })

    store.setGroupMemberPagination('g1', { cursor: 'next-1', hasMore: true })
    store.setGroupMemberPagination('g2', { cursor: undefined, hasMore: false })

    expect(store.getGroupMemberPagination('g1')).toEqual({
      cursor: 'next-1',
      hasMore: true,
      initialized: true,
    })

    store.clearGroupMembers('g1')
    expect(store.getGroupMemberPagination('g1').initialized).toBe(false)
    expect(store.getGroupMemberPagination('g2').initialized).toBe(true)

    store.setGroupMemberPagination('g1', { cursor: 'next-2', hasMore: true })
    store.clearGroups()
    expect(store.getGroupMemberPagination('g1').initialized).toBe(false)
    expect(store.getGroupMemberPagination('g2').initialized).toBe(false)
  })
})
