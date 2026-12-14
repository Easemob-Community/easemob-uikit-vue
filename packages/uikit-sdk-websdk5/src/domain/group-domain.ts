import type { GroupUserInfo } from 'easemob-websdk'
import type { CreateGroupParams, GroupMemberPage, GroupPage, GroupRepository, UiGroup, UiGroupMember } from '@easemob-community/uikit-sdk-contract'
import { GROUP_MEMBER_ROLE, createLogger } from '@easemob-community/uikit-sdk-contract'
import { toUiGroup, toUiGroupMembers, toUiGroups } from '../adapter/group-adapter'
import type { ManagerHost } from '../client'

const groupDomainLog = createLogger('UIKit:GroupDomain')

// 每次登录独享去重表，旧 Promise 的 finally 只能清理旧表。
function createGroupRequests() {
  return {
    info: new Map<string, Promise<UiGroup>>(),
    admins: new Map<string, Promise<void>>(),
  }
}

/** 飞行中的 fetchGroupAnnouncement Promise，避免多个组件并发请求同一群公告 */
const pendingGroupAnnouncementRequests = new Map<string, Promise<string>>()

/**
 * GroupStore 需要暴露给 Domain 的最小接口。
 */
export interface GroupStoreLike {
  setList: (list: UiGroup[]) => void
  addGroup: (group: UiGroup) => void
  removeGroup: (groupId: string) => void
  updateGroup: (groupId: string, patch: Partial<UiGroup>) => void
  getGroupById: (groupId: string) => UiGroup | undefined
  markPreCountedMembers?: (groupId: string, userIds: readonly string[]) => void
  setGroupMembers: (groupId: string, members: UiGroupMember[]) => void
  appendGroupMembers: (groupId: string, members: UiGroupMember[]) => void
  getGroupMembers: (groupId: string) => UiGroupMember[]
  removeGroupMembers: (groupId: string, userIds: string[]) => void
  updateGroupMemberRole: (groupId: string, userId: string, role: UiGroupMember['role']) => void
  setGroupAnnouncement: (groupId: string, announcement: string) => void
  isGroupAdminSynced?: (groupId: string) => boolean
  markGroupAdminSynced?: (groupId: string) => void
  setGroupMuteList: (groupId: string, members: UiGroupMember[]) => void
  addGroupMuteMembers: (groupId: string, userIds: string[]) => void
  removeGroupMuteMembers: (groupId: string, userIds: string[]) => void
  setGroupBlocklist: (groupId: string, members: UiGroupMember[]) => void
  addGroupBlocklistMembers: (groupId: string, userIds: string[]) => void
  removeGroupBlocklistMembers: (groupId: string, userIds: string[]) => void
  setGroupAllowlist: (groupId: string, members: UiGroupMember[]) => void
  addGroupAllowlistMembers: (groupId: string, userIds: string[]) => void
  removeGroupAllowlistMembers: (groupId: string, userIds: string[]) => void
}

/**
 * GroupDomain 装配选项
 */
export interface GroupDomainOptions {
  /**
   * 群组数据入口接管注入：消费 `fetchGroups`（fetchGroups 分页读委托）、
   * `createGroup`（创建群组动作接管，兼容旧 dataSource 语义——委托后不再调 SDK
   * 创建、也不写本地群缓存/拉权威详情）；其余群管理写操作保持 SDK 直连。
   * 未注入时全部走 SDK 默认路径（行为零变化）。
   */
  groupRepository?: Partial<GroupRepository>
}

/**
 * 群组业务域：封装 SDK GroupManager 的群组能力。
 */
export class GroupDomain {
  private requests = createGroupRequests()

  /** @internal 使登出前的成员、管理员及群详情请求失效。 */
  invalidateMemberRequests() {
    this.requests = createGroupRequests()
  }

  constructor(
    private client: ManagerHost,
    private store: GroupStoreLike,
    private options: GroupDomainOptions = {},
  ) {}

  /** 获取已加入群组本地列表 */
  syncLocal(): UiGroup[] {
    const items = this.client.groupManager.getJoinedGroupList()
    const list = toUiGroups(items)
    this.store.setList(list)
    return list
  }

  /**
   * 分页拉取已加入群组列表（数据入口读路径）。
   * 注入 fetchGroups 时委托注入实现，store 写入由消费方（UI 层）按分页语义负责；
   * 未注入时回落 SDK 本地全量（syncLocal 内部写 store，SDK 无游标分页）。
   */
  async fetchGroups(cursor?: string, pageSize?: number): Promise<GroupPage> {
    const repo = this.options.groupRepository?.fetchGroups
    if (repo)
      return repo(cursor, pageSize)
    return { list: this.syncLocal(), cursor: undefined, hasMore: false }
  }

  /**
   * 只读：获取当前本地已加入群组数量（不写 store、不锁定 loaded）。
   * 供「轻量计数」场景使用，避免在群组同步完成前抢跑锁定 loaded
   * 导致 onSyncDataFinished 的回填被跳过（群组列表永久为空）。
   */
  getLocalCount(): number {
    return this.client.groupManager.getJoinedGroupList().length
  }

  /** 获取单个群详情 */
  async fetchGroupInfo(groupId: string): Promise<UiGroup> {
    const requests = this.requests
    const existing = requests.info.get(groupId)
    if (existing)
      return existing

    const promise = (async () => {
      const detail = await this.client.groupManager.getGroupInfo({ groupId })
      const group = toUiGroup(detail)
      if (requests === this.requests)
        this.store.updateGroup(groupId, group)
      return group
    })()

    requests.info.set(groupId, promise)
    try {
      return await promise
    }
    finally {
      requests.info.delete(groupId)
    }
  }

  /** 批量获取群详情 */
  async fetchGroupInfoList(groupIds: string[]): Promise<UiGroup[]> {
    const result = await this.client.groupManager.getGroupInfoList({ groupIds })
    const groups = toUiGroups(result)
    groups.forEach(g => this.store.updateGroup(g.groupId, g))
    return groups
  }

  /** 创建群组（注入 createGroup 时整体委托业务接管：不调 SDK、不写本地缓存，权威数据由业务源负责） */
  async createGroup(params: CreateGroupParams) {
    const repo = this.options.groupRepository?.createGroup
    if (repo)
      return repo(params)
    const result = await this.client.groupManager.createGroup({
      name: params.name,
      description: params.description ?? '',
      memberIds: params.memberIds,
      public: params.public ?? false,
      joinApprovalRequired: params.joinApprovalRequired ?? false,
      allowInvites: params.allowInvites ?? false,
      inviteNeedConfirm: params.inviteNeedConfirm ?? false,
      maxMembers: params.maxMembers,
    })
    // 创建者即群主：立即写入本地群组缓存，保证抽屉/群管理/共享文件的权限判定不依赖后续同步
    this.store.addGroup({
      groupId: result.groupId,
      groupName: params.name,
      description: params.description,
      role: GROUP_MEMBER_ROLE.OWNER,
      memberCount: (params.memberIds?.length ?? 0) + 1,
      maxUsers: params.maxMembers,
      public: params.public ?? false,
      allowInvites: params.allowInvites ?? false,
      approval: params.joinApprovalRequired ?? false,
      inviteNeedConfirm: params.inviteNeedConfirm ?? false,
    })
    const preCountedMemberIds = [this.client.currentUserId, ...(params.memberIds ?? [])]
      .filter((userId): userId is string => Boolean(userId))
    this.store.markPreCountedMembers?.(result.groupId, preCountedMemberIds)
    // 拉取权威详情（群主、角色、成员数等），失败不阻塞创建流程
    try {
      await this.fetchGroupInfo(result.groupId)
      // 创建群后用本地已知的创建成员数兜底校准，避免服务端/事件导致的短暂计数偏差。
      const expectedCount = (params.memberIds?.length ?? 0) + 1
      const currentGroup = this.store.getGroupById(result.groupId)
      if (currentGroup && (currentGroup.memberCount ?? 0) !== expectedCount) {
        this.store.updateGroup(result.groupId, { memberCount: expectedCount })
      }
    }
    catch {
      // 忽略：进入群聊后抽屉会按需重新拉取
    }
    return result
  }

  /** 加入群组 */
  async joinGroup(groupId: string, message?: string) {
    await this.client.groupManager.joinGroup({ groupId, message })
  }

  /** 离开群组 */
  async leaveGroup(groupId: string) {
    await this.client.groupManager.leaveGroup({ groupId })
  }

  /** 解散群组 */
  async destroyGroup(groupId: string) {
    await this.client.groupManager.destroyGroup({ groupId })
  }

  /** 拉取群成员列表 */
  async fetchGroupMembers(
    groupId: string,
    cursor?: string,
    pageSize = 20,
  ): Promise<GroupMemberPage> {
    const requests = this.requests
    const result = await this.client.groupManager.getGroupMemberList({ groupId, cursor, pageSize })
    if (requests !== this.requests)
      return { list: [], hasMore: false }
    const members = toUiGroupMembers(result.items)
    if (cursor) {
      this.store.appendGroupMembers(groupId, members)
    }
    else {
      this.store.setGroupMembers(groupId, members)
      // 成员列表不再返回 admin 角色，首屏必须单独拉取管理员列表并合并角色
      try {
        await this.syncGroupAdmins(groupId)
      }
      catch (error) {
        // 管理员列表失败不应阻塞成员列表展示
        groupDomainLog.warn('fetchGroupMembers 同步管理员失败', { groupId, error })
      }
    }
    if (requests !== this.requests)
      return { list: [], hasMore: false }
    if (!this.store.getGroupById(groupId)?.owner) {
      try {
        await this.fetchGroupInfo(groupId)
      }
      catch (error) {
        groupDomainLog.warn('fetchGroupMembers 获取群主详情失败', { groupId, error })
      }
    }
    if (requests !== this.requests)
      return { list: [], hasMore: false }
    const ownerId = this.store.getGroupById(groupId)?.owner
    if (ownerId) {
      if (!this.store.getGroupMembers(groupId).some(member => member.userId === ownerId)) {
        this.store.appendGroupMembers(groupId, [{ userId: ownerId, role: GROUP_MEMBER_ROLE.OWNER }])
      }
      for (const member of this.store.getGroupMembers(groupId)) {
        if (member.userId === ownerId && member.role !== GROUP_MEMBER_ROLE.OWNER)
          this.store.updateGroupMemberRole(groupId, member.userId, GROUP_MEMBER_ROLE.OWNER)
        else if (member.userId !== ownerId && member.role === GROUP_MEMBER_ROLE.OWNER)
          this.store.updateGroupMemberRole(groupId, member.userId, GROUP_MEMBER_ROLE.MEMBER)
      }
    }
    const cachedById = new Map(this.store.getGroupMembers(groupId).map(member => [member.userId, member]))
    const list = members.map(member => cachedById.get(member.userId) ?? member)
    return { list, cursor: result.cursor, hasMore: result.hasMore ?? false }
  }

  /** 拉取并合并群管理员到成员缓存 */
  private async syncGroupAdmins(groupId: string) {
    const requests = this.requests
    const existing = requests.admins.get(groupId)
    if (existing)
      return existing

    // 已同步过管理员列表的群不再重复拉取；增删管理员事件会增量更新角色。
    if (this.store.isGroupAdminSynced?.(groupId))
      return

    const promise = (async () => {
      const admins: readonly GroupUserInfo[] = await this.client.groupManager.getGroup(groupId).getAdmins()
      const adminMembers = toUiGroupMembers(
        (admins || []).map(admin => ({ user: admin, role: GROUP_MEMBER_ROLE.ADMIN })),
      )
      if (requests !== this.requests)
        return
      // 先追加缺失的管理员，再统一把角色置为 admin（已存在时仅更新角色）
      this.store.appendGroupMembers(groupId, adminMembers)
      for (const admin of adminMembers) {
        this.store.updateGroupMemberRole(groupId, admin.userId, GROUP_MEMBER_ROLE.ADMIN)
      }
      this.store.markGroupAdminSynced?.(groupId)
    })()

    requests.admins.set(groupId, promise)
    try {
      return await promise
    }
    finally {
      requests.admins.delete(groupId)
    }
  }

  /** 拉取群公告 */
  async fetchGroupAnnouncement(groupId: string): Promise<string> {
    const existing = pendingGroupAnnouncementRequests.get(groupId)
    if (existing)
      return existing

    const promise = (async () => {
      const result = await this.client.groupManager.getGroupAnnouncement({ groupId })
      const announcement = result.announcement ?? ''
      this.store.setGroupAnnouncement(groupId, announcement)
      return announcement
    })()

    pendingGroupAnnouncementRequests.set(groupId, promise)
    try {
      return await promise
    }
    finally {
      pendingGroupAnnouncementRequests.delete(groupId)
    }
  }

  /** 更新群公告 */
  async updateGroupAnnouncement(groupId: string, announcement: string) {
    await this.client.groupManager.updateGroupAnnouncement({ groupId, announcement })
    this.store.setGroupAnnouncement(groupId, announcement)
  }

  /** 转让群主 */
  async changeGroupOwner(groupId: string, newOwnerId: string) {
    await this.client.groupManager.changeGroupOwner({ groupId, newOwner: newOwnerId })
  }

  /** 移除群成员 */
  async removeGroupMembers(groupId: string, userIds: string[]) {
    await this.client.groupManager.removeGroupMembers({ groupId, userIds })
    this.store.removeGroupMembers(groupId, userIds)
  }

  /** 邀请用户入群 */
  async inviteUsersToGroup(groupId: string, userIds: string[]) {
    await this.client.groupManager.inviteUsersToGroup({ groupId, userIds })
  }

  /** 设置群管理员 */
  async addGroupAdmin(groupId: string, userId: string) {
    await this.client.groupManager.addGroupAdmin({ groupId, userId })
    this.store.updateGroupMemberRole(groupId, userId, GROUP_MEMBER_ROLE.ADMIN)
  }

  /** 取消群管理员 */
  async removeGroupAdmin(groupId: string, userId: string) {
    await this.client.groupManager.removeGroupAdmin({ groupId, userId })
    this.store.updateGroupMemberRole(groupId, userId, GROUP_MEMBER_ROLE.MEMBER)
  }

  /** 接受群邀请 */
  async acceptGroupInvitation(groupId: string) {
    await this.client.groupManager.acceptInvitation({ groupId })
  }

  /** 更新群基础资料（名称/描述/头像/扩展字段） */
  async updateGroupInfo(
    groupId: string,
    input: { name?: string, description?: string, avatar?: string, ext?: string },
  ) {
    await this.client.groupManager.getGroup(groupId).updateInfo(input)
    // SDK 字段名映射到 UiGroup 字段名
    const patch: Partial<UiGroup> = {}
    if (input.name !== undefined)
      patch.groupName = input.name
    if (input.description !== undefined)
      patch.description = input.description
    if (input.avatar !== undefined)
      patch.avatar = input.avatar
    if (input.ext !== undefined)
      patch.ext = input.ext
    this.store.updateGroup(groupId, patch)
  }

  /** 更新群配置（公开/审批/邀请/最大人数等） */
  async updateGroupConfigs(
    groupId: string,
    input: {
      public?: boolean
      joinApprovalRequired?: boolean
      allowInvites?: boolean
      inviteNeedConfirm?: boolean
      maxMembers?: number
    },
  ) {
    await this.client.groupManager.getGroup(groupId).updateConfigs(input)
    // SDK 字段名映射到 UiGroup 字段名
    const patch: Partial<UiGroup> = {}
    if (input.public !== undefined)
      patch.public = input.public
    if (input.joinApprovalRequired !== undefined)
      patch.approval = input.joinApprovalRequired
    if (input.allowInvites !== undefined)
      patch.allowInvites = input.allowInvites
    if (input.inviteNeedConfirm !== undefined)
      patch.inviteNeedConfirm = input.inviteNeedConfirm
    if (input.maxMembers !== undefined)
      patch.maxUsers = input.maxMembers
    this.store.updateGroup(groupId, patch)
  }

  /** 开启全员禁言 */
  async muteAllGroupMembers(groupId: string) {
    await this.client.groupManager.getGroup(groupId).muteAllMembers()
    this.store.updateGroup(groupId, { mute: true })
  }

  /** 关闭全员禁言 */
  async unmuteAllGroupMembers(groupId: string) {
    await this.client.groupManager.getGroup(groupId).unmuteAllMembers()
    this.store.updateGroup(groupId, { mute: false })
  }

  /**
   * 禁言指定成员。
   * @param muteDuration 禁言时长，单位为毫秒；传 -1 表示永久禁言（SDK 5.0.0+ 语义）。
   */
  async muteGroupMembers(groupId: string, userIds: string[], muteDuration: number) {
    groupDomainLog.info('muteGroupMembers request raw', { groupId, userIds, muteDuration })
    const result = await this.client.groupManager.getGroup(groupId).muteMembers({ userIds, muteDuration })
    groupDomainLog.info('muteGroupMembers response raw', result)
    this.store.addGroupMuteMembers(groupId, userIds)
  }

  /** 解除指定成员禁言 */
  async unmuteGroupMembers(groupId: string, userIds: string[]) {
    groupDomainLog.info('unmuteGroupMembers request raw', { groupId, userIds })
    const result = await this.client.groupManager.getGroup(groupId).unmuteMembers({ userIds })
    groupDomainLog.info('unmuteGroupMembers response raw', result)
    this.store.removeGroupMuteMembers(groupId, userIds)
  }

  /** 获取群禁言列表 */
  async getGroupMuteList(groupId: string, pageNum?: number, pageSize?: number) {
    const result = await this.client.groupManager.getGroup(groupId).getMuteList({ pageNum, pageSize })
    // 同步 store 缓存，确保管理入口的计数 badge 正确显示
    const members = Array.isArray(result) ? result : (result as any)?.data ?? []
    this.store.setGroupMuteList(groupId, toUiGroupMembers(members))
    return result
  }

  /** 获取群黑名单 */
  async getGroupBlocklist(groupId: string, pageNum?: number, pageSize?: number) {
    const result = await this.client.groupManager.getGroup(groupId).getBlocklist({ pageNum, pageSize })
    // 同步 store 缓存，确保管理入口的计数 badge 正确显示
    const members = Array.isArray(result) ? result : (result as any)?.data ?? []
    this.store.setGroupBlocklist(groupId, toUiGroupMembers(members))
    return result
  }

  /** 将成员加入群黑名单 */
  async blockGroupMembers(groupId: string, userIds: string[]) {
    await this.client.groupManager.getGroup(groupId).blockMembers({ userIds })
    this.store.addGroupBlocklistMembers(groupId, userIds)
  }

  /** 将成员移出群黑名单 */
  async unblockGroupMembers(groupId: string, userIds: string[]) {
    await this.client.groupManager.getGroup(groupId).unblockMembers({ userIds })
    this.store.removeGroupBlocklistMembers(groupId, userIds)
  }

  /** 获取群白名单 */
  async getGroupAllowlist(groupId: string) {
    const result = await this.client.groupManager.getGroup(groupId).getAllowlist()
    // 同步 store 缓存，确保管理入口的计数 badge 正确显示
    const members = Array.isArray(result) ? result : (result as any)?.data ?? []
    this.store.setGroupAllowlist(groupId, toUiGroupMembers(members))
    return result
  }

  /** 将成员加入群白名单 */
  async addUsersToGroupAllowlist(groupId: string, userIds: string[]) {
    await this.client.groupManager.getGroup(groupId).addUsersToAllowlist({ userIds })
  }

  /** 将成员移出群白名单 */
  async removeUsersFromGroupAllowlist(groupId: string, userIds: string[]) {
    await this.client.groupManager.getGroup(groupId).removeUsersFromAllowlist({ userIds })
  }

  /** 检查当前用户是否在群白名单中 */
  async checkIfInGroupAllowList(groupId: string) {
    return this.client.groupManager.getGroup(groupId).checkIfInAllowList()
  }

  /** 检查当前用户是否在群禁言列表中 */
  async checkIfInGroupMuteList(groupId: string) {
    return this.client.groupManager.getGroup(groupId).checkIfInMuteList()
  }

  /** 获取群共享文件列表 */
  async getGroupSharedFileList(groupId: string, pageNum?: number, pageSize?: number) {
    const result = await this.client.groupManager.getGroup(groupId).getSharedFileList({ pageNum, pageSize })
    return result
  }

  /** 上传群共享文件 */
  async uploadGroupSharedFile(groupId: string, file: File) {
    // 用 Promise 包装回调：uploadSharedFile 的 Promise 可能先于 onFileUploadComplete 回调 resolve，
    // 直接 await + 外赋变量会拿到 undefined
    return new Promise((resolve, reject) => {
      this.client.groupManager.getGroup(groupId).uploadSharedFile({
        file,
        onFileUploadComplete: (res: unknown) => {
          resolve(res)
        },
        onFileUploadError: (err: unknown) => {
          reject(err)
        },
      })
    })
  }

  /** 删除群共享文件 */
  async deleteGroupSharedFile(groupId: string, fileId: string) {
    await this.client.groupManager.getGroup(groupId).deleteSharedFile({ fileId })
  }

  /** 下载群共享文件（SDK 0.14.203+ 无 Blob 环境会返回 ArrayBuffer，统一转为 Blob） */
  async downloadGroupSharedFile(groupId: string, fileId: string): Promise<Blob> {
    return new Promise((resolve, reject) => {
      this.client.groupManager.getGroup(groupId).downloadSharedFile({
        fileId,
        onFileDownloadComplete: (data: Blob | ArrayBuffer) => {
          resolve(data instanceof Blob ? data : new Blob([data]))
        },
        onFileDownloadError: (error: unknown) => reject(error),
      })
    })
  }

  /** 同意入群申请 */
  async acceptGroupJoinRequest(groupId: string, userId: string) {
    await this.client.groupManager.acceptGroupJoinRequest({ groupId, userId })
  }

  /** 拒绝入群申请 */
  async rejectGroupJoinRequest(groupId: string, userId: string, reason: string) {
    await this.client.groupManager.rejectGroupJoinRequest({ groupId, userId, reason })
  }

  /** 拒绝群邀请 */
  async declineGroupInvitation(groupId: string) {
    await this.client.groupManager.rejectInvitation({ groupId })
  }
}
