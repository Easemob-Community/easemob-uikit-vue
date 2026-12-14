import { GROUP_MEMBER_ROLE, setLogCollector } from '@easemob-community/uikit-sdk-contract'
import { describe, expect, it, vi } from 'vitest'
import { createGroupStore } from '../../adapter/internal-stores/group'
import { GroupDomain } from '../group-domain'

function makeStore() {
  const store = createGroupStore(() => undefined)
  store.setList([{ groupId: 'g1', groupName: 'Group 1', owner: 'owner' }])
  store.setGroupMembers('g1', [
    { userId: 'owner', role: GROUP_MEMBER_ROLE.OWNER },
    { userId: 'admin-user', role: GROUP_MEMBER_ROLE.MEMBER },
    { userId: 'previous-page-user', role: GROUP_MEMBER_ROLE.MEMBER },
  ])
  store.markGroupAdminSynced?.('g1')
  return store
}

describe('5.x 群成员分页返回值', () => {
  it('登出前发起的首页请求不能覆盖新会话的成员', async () => {
    const store = makeStore()
    const domain = new GroupDomain({ groupManager: { getGroupMemberList: async () => ({ items: [] }) } } as never, store)
    const pending = domain.fetchGroupMembers('g1')
    domain.invalidateMemberRequests()
    store.setGroupMembers('g1', [{ userId: 'new-user', role: GROUP_MEMBER_ROLE.MEMBER }])

    expect(await pending).toEqual({ list: [], hasMore: false })
    expect(store.getGroupMembers('g1').map(member => member.userId)).toEqual(['new-user'])
  })

  it('设置管理员后重新拉取首页，返回当前页合并后的角色', async () => {
    const store = makeStore()
    const client = {
      groupManager: {
        addGroupAdmin: vi.fn().mockResolvedValue(undefined),
        getGroupMemberList: vi.fn().mockResolvedValue({
          items: [
            { user: { userId: 'owner' }, role: GROUP_MEMBER_ROLE.OWNER },
            { user: { userId: 'admin-user' }, role: GROUP_MEMBER_ROLE.MEMBER },
          ],
          cursor: 'next-cursor',
          hasMore: true,
        }),
      },
    }
    const domain = new GroupDomain(client as never, store)

    await domain.addGroupAdmin('g1', 'admin-user')
    const result = await domain.fetchGroupMembers('g1', '', 50)

    expect(result.list.map(member => member.userId)).toEqual(['owner', 'admin-user'])
    expect(result.list.find(member => member.userId === 'admin-user')?.role).toBe(GROUP_MEMBER_ROLE.ADMIN)
    expect(result.cursor).toBe('next-cursor')
    expect(result.hasMore).toBe(true)
  })

  it('追加分页时保留缓存中的管理员角色', async () => {
    const store = makeStore()
    store.updateGroupMemberRole('g1', 'admin-user', GROUP_MEMBER_ROLE.ADMIN)
    const client = {
      groupManager: {
        getGroupMemberList: vi.fn().mockResolvedValue({
          items: [
            { user: { userId: 'admin-user' }, role: GROUP_MEMBER_ROLE.MEMBER },
            { user: { userId: 'next-page-user' }, role: GROUP_MEMBER_ROLE.MEMBER },
          ],
          cursor: undefined,
          hasMore: false,
        }),
      },
    }
    const domain = new GroupDomain(client as never, store)

    const result = await domain.fetchGroupMembers('g1', 'next-cursor', 50)

    expect(result.list.find(member => member.userId === 'admin-user')?.role).toBe(GROUP_MEMBER_ROLE.ADMIN)
    expect(result.list.map(member => member.userId)).toEqual(['admin-user', 'next-page-user'])
  })

  it('21 人群原始角色均为 member 时应按详情与管理员列表返回角色并继续翻页', async () => {
    const store = createGroupStore(() => undefined)
    store.setList([{ groupId: 'g1', groupName: 'Group 1' }])
    const rawMembers = Array.from({ length: 20 }, (_, index) => ({
      user: { userId: index === 0 ? 'owner' : index === 1 ? 'admin-user' : `member-${index}` },
      role: GROUP_MEMBER_ROLE.MEMBER,
    }))
    const client = {
      groupManager: {
        getGroupMemberList: vi.fn()
          .mockResolvedValueOnce({ items: rawMembers, cursor: 'next-cursor', hasMore: true })
          .mockResolvedValueOnce({
            items: [{ user: { userId: 'last-member' }, role: GROUP_MEMBER_ROLE.MEMBER }],
            cursor: '',
            hasMore: false,
          }),
        getGroup: vi.fn().mockReturnValue({
          getAdmins: vi.fn().mockResolvedValue([{ userId: 'admin-user' }]),
        }),
        getGroupInfo: vi.fn().mockResolvedValue({
          groupId: 'g1',
          name: 'Group 1',
          owner: { userId: 'owner' },
        }),
      },
    }
    const domain = new GroupDomain(client as never, store)

    const firstPage = await domain.fetchGroupMembers('g1', '', 20)

    expect(firstPage.list).toHaveLength(20)
    expect(firstPage.list.find(member => member.userId === 'owner')?.role).toBe(GROUP_MEMBER_ROLE.OWNER)
    expect(firstPage.list.find(member => member.userId === 'admin-user')?.role).toBe(GROUP_MEMBER_ROLE.ADMIN)
    expect(firstPage.cursor).toBe('next-cursor')

    const secondPage = await domain.fetchGroupMembers('g1', firstPage.cursor, 20)

    expect(secondPage.list).toEqual([{ userId: 'last-member', role: GROUP_MEMBER_ROLE.MEMBER }])
    expect(secondPage.cursor).toBe('')
    expect(secondPage.hasMore).toBe(false)
    expect(store.getGroupMembers('g1')).toHaveLength(21)
    expect(store.getGroupMembers('g1').find(member => member.userId === 'owner')?.role).toBe(GROUP_MEMBER_ROLE.OWNER)
  })

  it('v3 仅返回普通成员时重复首查仍保留管理员并补齐群主', async () => {
    const store = createGroupStore(() => undefined)
    store.setList([{ groupId: 'g1', groupName: 'Group 1', owner: 'owner' }])
    const getAdmins = vi.fn().mockResolvedValue([{ userId: 'admin-user' }])
    const client = {
      groupManager: {
        getGroupMemberList: vi.fn().mockResolvedValue({
          items: [
            { user: { userId: 'member-1' }, role: GROUP_MEMBER_ROLE.MEMBER },
            { user: { userId: 'member-2' }, role: GROUP_MEMBER_ROLE.MEMBER },
            { user: { userId: 'member-3' }, role: GROUP_MEMBER_ROLE.MEMBER },
          ],
          cursor: undefined,
          hasMore: false,
        }),
        getGroup: vi.fn().mockReturnValue({ getAdmins }),
      },
    }
    const domain = new GroupDomain(client as never, store)

    await domain.fetchGroupMembers('g1')
    await domain.fetchGroupMembers('g1')

    const members = store.getGroupMembers('g1')
    expect(members).toHaveLength(5)
    expect(members.find(member => member.userId === 'owner')?.role).toBe(GROUP_MEMBER_ROLE.OWNER)
    expect(members.find(member => member.userId === 'admin-user')?.role).toBe(GROUP_MEMBER_ROLE.ADMIN)
    expect(getAdmins).toHaveBeenCalledTimes(1)
  })

  it('管理员同步失败应保留成员结果并记录带群 ID 的警告', async () => {
    const warnings: Array<{ ns: string, args: unknown[] }> = []
    setLogCollector((entry) => {
      if (entry.level === 'warn')
        warnings.push(entry)
    })
    const store = createGroupStore(() => undefined)
    store.setList([{ groupId: 'g1', groupName: 'Group 1', owner: 'owner' }])
    const client = {
      groupManager: {
        getGroupMemberList: vi.fn().mockResolvedValue({
          items: [{ user: { userId: 'member' }, role: GROUP_MEMBER_ROLE.MEMBER }],
        }),
        getGroup: vi.fn().mockReturnValue({
          getAdmins: vi.fn().mockRejectedValue(new Error('denied')),
        }),
      },
    }
    const domain = new GroupDomain(client as never, store)

    try {
      const result = await domain.fetchGroupMembers('g1')

      expect(result.list.map(member => member.userId)).toEqual(['member'])
      expect(warnings).toHaveLength(1)
      expect(warnings[0].ns).toBe('UIKit:GroupDomain')
      expect(warnings[0].args[0]).toMatchObject({ groupId: 'g1' })
    }
    finally {
      setLogCollector(null)
    }
  })
})
