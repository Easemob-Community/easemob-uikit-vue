import type { GroupMemberPage } from '@easemob-community/uikit-core'
import type { GroupMemberPagination } from '../store/group'

interface GroupMemberDomain {
  fetchGroupMembers: (groupId: string, cursor?: string, pageSize?: number) => Promise<GroupMemberPage>
}

interface GroupMemberPaginationStore {
  getGroupMemberPagination: (groupId: string) => GroupMemberPagination
  setGroupMemberPagination: (
    groupId: string,
    pagination: Omit<GroupMemberPagination, 'initialized'>,
  ) => void
}

const queuesByStore = new WeakMap<GroupMemberPaginationStore, Map<string, Promise<unknown>>>()

export async function fetchGroupMembersQueued(
  domain: GroupMemberDomain,
  store: GroupMemberPaginationStore,
  groupId: string,
  cursor?: string,
  pageSize = 20,
): Promise<GroupMemberPage> {
  let requestQueues = queuesByStore.get(store)
  if (!requestQueues) {
    requestQueues = new Map()
    queuesByStore.set(store, requestQueues)
  }
  const isCurrent = () => queuesByStore.get(store) === requestQueues
  const previous = requestQueues.get(groupId)
  const executeRequest = async () => {
    if (!isCurrent())
      return { list: [], hasMore: false }
    let effectiveCursor = cursor
    if (cursor) {
      const current = store.getGroupMemberPagination(groupId)
      if (current.initialized) {
        if (!current.hasMore) {
          return {
            list: [],
            cursor: current.cursor,
            hasMore: false,
          }
        }
        // 首页或其他调用方可能已推进/重置分页，必须使用执行时的最新游标。
        effectiveCursor = current.cursor
      }
    }

    const result = await domain.fetchGroupMembers(groupId, effectiveCursor, pageSize)
    if (!isCurrent())
      return { list: [], hasMore: false }
    store.setGroupMemberPagination(groupId, {
      cursor: result.cursor,
      hasMore: result.hasMore,
    })
    return result
  }

  const request = previous
    ? previous.catch(() => undefined).then(executeRequest)
    : executeRequest()

  requestQueues.set(groupId, request)
  try {
    return await request
  }
  finally {
    if (requestQueues.get(groupId) === request)
      requestQueues.delete(groupId)
  }
}

export function clearGroupMemberRequestQueues(store: GroupMemberPaginationStore) {
  queuesByStore.delete(store)
}
