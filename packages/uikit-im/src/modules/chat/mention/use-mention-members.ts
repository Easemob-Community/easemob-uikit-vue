import { computed, ref, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { createLogger } from '@easemob-community/uikit-core'
import { useGroup } from '../../../composables/use-group'
import { useUIKit } from '../../../composables/use-uikit'

const logger = createLogger('UIKit:MentionMembers')
const MENTION_MEMBER_PAGE_SIZE = 50

export function useMentionMembers(groupId: MaybeRefOrGetter<string>) {
  const { fetchGroupMembers } = useGroup()
  const { stores } = useUIKit()
  const currentGroupId = computed(() => toValue(groupId))
  const loadingMoreGroupIds = ref<Set<string>>(new Set())
  const blockedGroupIds = ref<Set<string>>(new Set())
  const initialRequests = new Map<string, Promise<void>>()
  const moreRequests = new Map<string, Promise<void>>()
  const loadingMore = computed(() =>
    currentGroupId.value ? loadingMoreGroupIds.value.has(currentGroupId.value) : false,
  )

  const hasMore = computed(() => {
    const id = currentGroupId.value
    if (!id || blockedGroupIds.value.has(id))
      return false
    const pagination = stores.group.getGroupMemberPagination(id)
    return pagination.initialized && pagination.hasMore
  })

  function blockPagination(id: string, reason: string, details: Record<string, unknown>) {
    blockedGroupIds.value = new Set([...blockedGroupIds.value, id])
    logger.warn(`[MentionMembers] pagination blocked: ${reason}`, { groupId: id, ...details })
  }

  async function ensureInitial(id = currentGroupId.value): Promise<void> {
    if (!id)
      return
    const pagination = stores.group.getGroupMemberPagination(id)
    if (stores.group.getGroupMembers(id).length > 0 && pagination.initialized)
      return

    const existing = initialRequests.get(id)
    if (existing)
      return existing

    const request = (async () => {
      await fetchGroupMembers(id, undefined, MENTION_MEMBER_PAGE_SIZE)
    })()
    initialRequests.set(id, request)
    try {
      await request
    }
    finally {
      initialRequests.delete(id)
    }
  }

  async function loadMore(id = currentGroupId.value): Promise<void> {
    if (!id || blockedGroupIds.value.has(id))
      return
    const existing = moreRequests.get(id)
    if (existing)
      return existing

    const pagination = stores.group.getGroupMemberPagination(id)
    if (!pagination.initialized || !pagination.hasMore)
      return
    if (!pagination.cursor) {
      blockPagination(id, 'missing cursor', { pagination })
      return
    }

    const request = (async () => {
      const result = await fetchGroupMembers(id, pagination.cursor, MENTION_MEMBER_PAGE_SIZE)
      if (result.hasMore && !result.cursor) {
        blockPagination(id, 'next cursor missing', { previousCursor: pagination.cursor })
      }
      else if (result.hasMore && result.cursor === pagination.cursor) {
        blockPagination(id, 'cursor repeated', { cursor: pagination.cursor })
      }
      else if (result.hasMore && result.list.length === 0) {
        blockPagination(id, 'empty page with hasMore', { cursor: result.cursor })
      }
    })()

    moreRequests.set(id, request)
    loadingMoreGroupIds.value = new Set([...loadingMoreGroupIds.value, id])
    try {
      await request
    }
    finally {
      moreRequests.delete(id)
      const next = new Set(loadingMoreGroupIds.value)
      next.delete(id)
      loadingMoreGroupIds.value = next
    }
  }

  return {
    hasMore,
    loadingMore,
    ensureInitial,
    loadMore,
  }
}
