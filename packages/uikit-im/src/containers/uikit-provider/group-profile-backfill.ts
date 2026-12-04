import { CONVERSATION_TYPE } from '@easemob-community/uikit-core'
import type { UiConversation, UiGroup } from '@easemob-community/uikit-core'

/** 群会话资料补全依赖（由 provider 注入 store/domain 能力，便于单测） */
export interface GroupProfileBackfillDeps {
  /** 按 id 取当前会话（拉取完成后重新读取，避免用到过期快照） */
  getConversation: (id: string) => UiConversation | undefined
  /** 按 id 取群 store 资料 */
  getGroupById: (groupId: string) => UiGroup | undefined
  /** 群 store 缺失该群时补插（domain fetchGroupInfo/fetchGroupInfoList 只 update 不 insert） */
  addGroup: (group: UiGroup) => void
  /** 回写会话字段 */
  updateConversation: (id: string, patch: Partial<UiConversation>) => void
  /** 拉取单个群详情（domain 层自带 in-flight 去重） */
  fetchGroupInfo: (groupId: string) => Promise<UiGroup>
  /**
   * 批量拉取群详情（可选）：提供时同一轮缺失的多个群合并为批量请求，
   * 避免大量群同时缺资料（如批量入群/首屏同步）时逐个单拉形成请求风暴
   */
  fetchGroupInfoList?: (groupIds: string[]) => Promise<UiGroup[]>
  /** 批量请求分片大小，默认 50（对齐 SDK 会话同步群详情兜底的批量口径） */
  batchSize?: number
  /** 是否跳过该群（已退出/被移出/解散等终态） */
  shouldSkipGroup?: (groupId: string) => boolean
  /** 已发起过拉取的群 id 集合：成功保留（避免对本无头像的群反复拉取）、失败移除（允许重试）、登出清空 */
  requested: Set<string>
  /** 拉取失败回调（告警日志等），参数为本次失败的群 id 列表 */
  onError?: (groupIds: readonly string[], err: unknown) => void
}

/** 批量分片默认大小：对齐 SDK 会话同步群详情兜底（websdk2 session-list-sync FALLBACK_GROUP_INFO_BATCH_SIZE） */
const DEFAULT_BATCH_SIZE = 50

/**
 * 群会话资料补全：新入群（事件入群 / 消息先建会话，或服务端未下发入群事件仅靠
 * 消息/会话同步带出会话）时 SDK 会话快照缺群头像/群名，且 SDK 后续不会自动补齐
 * （消息驱动的会话 upsert 不查群仓库，事件入群的 enrich 带 onlyWhenNameMissing
 * 且常先于会话创建执行，详见 TECH-DEBT D158）。
 * 对展示资料缺失的群会话先查群 store 直接回写；群 store 也没有时拉群详情——
 * 同一轮多个缺失群经 fetchGroupInfoList 合并批量请求（按 batchSize 分片），
 * 成功后回写会话 name/avatar，并把群补进群 store（否则会话重建后兜底失效）。
 */
export function backfillGroupConversationProfiles(
  conversations: readonly UiConversation[],
  deps: GroupProfileBackfillDeps,
): void {
  const pendingIds: string[] = []
  for (const cvs of conversations) {
    if (cvs.type !== CONVERSATION_TYPE.GROUPCHAT || deps.shouldSkipGroup?.(cvs.id))
      continue
    const nameMissing = !cvs.name || cvs.name === cvs.id
    if (cvs.avatar && !nameMissing)
      continue

    // 群 store 已有资料时直接回写会话，无需请求
    const group = deps.getGroupById(cvs.id)
    const localPatch: Partial<UiConversation> = {}
    if (!cvs.avatar && group?.avatar)
      localPatch.avatar = group.avatar
    if (nameMissing && group?.groupName)
      localPatch.name = group.groupName
    if (Object.keys(localPatch).length > 0)
      deps.updateConversation(cvs.id, localPatch)

    const stillMissing = (!cvs.avatar && !group?.avatar) || (nameMissing && !group?.groupName)
    if (!stillMissing || deps.requested.has(cvs.id))
      continue
    deps.requested.add(cvs.id)
    pendingIds.push(cvs.id)
  }

  if (pendingIds.length === 0)
    return

  // 单个缺失或未提供批量能力：走单拉接口（复用 domain 层 in-flight 去重）
  if (pendingIds.length === 1 || !deps.fetchGroupInfoList) {
    for (const groupId of pendingIds) {
      deps.fetchGroupInfo(groupId)
        .then((info) => {
          applyFetchedGroup(deps, groupId, info)
        })
        .catch((err) => {
          // 失败时移出已请求集合，允许随下次列表变化重试
          deps.requested.delete(groupId)
          deps.onError?.([groupId], err)
        })
    }
    return
  }

  // 同轮多个缺失群：合并批量请求，按 batchSize 顺序分片
  const batchSize = deps.batchSize ?? DEFAULT_BATCH_SIZE
  const fetchBatch = deps.fetchGroupInfoList
  const shards: string[][] = []
  for (let i = 0; i < pendingIds.length; i += batchSize)
    shards.push(pendingIds.slice(i, i + batchSize))
  void (async () => {
    for (const shard of shards) {
      const activeShard = shard.filter(groupId => !deps.shouldSkipGroup?.(groupId))
      if (activeShard.length === 0)
        continue
      try {
        const list = await fetchBatch(activeShard)
        for (const info of list)
          applyFetchedGroup(deps, info.groupId, info)
        // 服务端未返回的群（无权限/已解散等）保留已请求标记：不随下轮重试，也无需操作
      }
      catch (err) {
        // 整批失败：移出已请求集合，允许随下次列表变化重试
        for (const groupId of activeShard)
          deps.requested.delete(groupId)
        deps.onError?.(activeShard, err)
      }
    }
  })()
}

/** 拉取成功后统一落库：群 store 补插 + 回写会话缺失的 name/avatar */
function applyFetchedGroup(deps: GroupProfileBackfillDeps, groupId: string, info: UiGroup): void {
  if (deps.shouldSkipGroup?.(groupId))
    return
  // fetchGroupInfo/List 只 update 不 insert：群从未进过群 store 时补插，
  // 保证会话删除重建 / conversation-item 渲染兜底等路径也能命中群资料
  if (!deps.getGroupById(groupId))
    deps.addGroup(info)
  const current = deps.getConversation(groupId)
  if (!current)
    return
  const patch: Partial<UiConversation> = {}
  if (!current.avatar && info.avatar)
    patch.avatar = info.avatar
  if ((!current.name || current.name === current.id) && info.groupName)
    patch.name = info.groupName
  if (Object.keys(patch).length > 0)
    deps.updateConversation(groupId, patch)
}
