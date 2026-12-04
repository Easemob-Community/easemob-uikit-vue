import { computed, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import { GROUP_CONVERSATION_STATUS, createUIKitStorageKey, getStorageBackend } from '@easemob-community/uikit-core'
import type { GroupConversationLifecycleSource, GroupConversationLifecycleState } from '@easemob-community/uikit-core'
import type { RootStores } from '../sdk/types'

const STORAGE_SUFFIX = 'group_conversation_lifecycle'
const statuses = new Set<string>(Object.values(GROUP_CONVERSATION_STATUS))
const sources = new Set<GroupConversationLifecycleSource>(['event', 'local-action', 'send-error', 'batch-api'])

function sanitizeLifecycleMap(value: unknown): Record<string, GroupConversationLifecycleState> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return {}
  const result: Record<string, GroupConversationLifecycleState> = {}
  for (const [groupId, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object')
      continue
    const candidate = entry as Partial<GroupConversationLifecycleState>
    if (
      typeof candidate.status !== 'string'
      || !statuses.has(candidate.status)
      || !candidate.source
      || !sources.has(candidate.source)
      || typeof candidate.updatedAt !== 'number'
      || !Number.isFinite(candidate.updatedAt)
    ) {
      continue
    }
    result[groupId] = {
      status: candidate.status as GroupConversationLifecycleState['status'],
      source: candidate.source,
      updatedAt: candidate.updatedAt,
      ...(candidate.profileSnapshot && typeof candidate.profileSnapshot === 'object'
        ? {
          profileSnapshot: {
            ...(typeof candidate.profileSnapshot.name === 'string' ? { name: candidate.profileSnapshot.name } : {}),
            ...(typeof candidate.profileSnapshot.avatar === 'string' ? { avatar: candidate.profileSnapshot.avatar } : {}),
          },
        }
        : {}),
    }
  }
  return result
}

function isLifecycleMapEqual(
  left: Record<string, GroupConversationLifecycleState>,
  right: unknown,
): boolean {
  const normalizedRight = sanitizeLifecycleMap(right)
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(normalizedRight)
  if (leftKeys.length !== rightKeys.length)
    return false
  return leftKeys.every((key) => {
    const a = left[key]
    const b = normalizedRight[key]
    return a.status === b?.status && a.source === b.source && a.updatedAt === b.updatedAt
  })
}

export function useGroupLifecyclePersistenceInternal(stores: RootStores) {
  const storageKey = computed(() =>
    createUIKitStorageKey(stores.client.appKey, stores.client.currentUser, STORAGE_SUFFIX),
  )
  const enabled = computed(() => Boolean(stores.client.appKey && stores.client.currentUser))
  const storageRef = useStorage<Record<string, GroupConversationLifecycleState>>(
    storageKey,
    {},
    getStorageBackend('local'),
  )
  let restoring = false

  function restore() {
    restoring = true
    const next = enabled.value ? sanitizeLifecycleMap(storageRef.value) : {}
    if (!isLifecycleMapEqual(stores.conversation.groupLifecycleMap, next))
      stores.conversation.replaceGroupConversationLifecycles(next)
    restoring = false
  }

  watch(storageKey, restore, { immediate: true })
  watch(storageRef, () => {
    if (enabled.value)
      restore()
  })
  watch(
    () => stores.group.groupList,
    (joinedGroups) => {
      let changed = false
      restoring = true
      for (const group of joinedGroups) {
        if (!stores.conversation.getGroupConversationLifecycle(group.groupId))
          continue
        stores.conversation.clearGroupConversationLifecycle(group.groupId)
        changed = true
      }
      if (changed && enabled.value)
        storageRef.value = { ...stores.conversation.groupLifecycleMap }
      restoring = false
    },
    { immediate: true, deep: true },
  )
  watch(
    () => stores.conversation.groupLifecycleMap,
    (map) => {
      if (!enabled.value || restoring || isLifecycleMapEqual(storageRef.value, map))
        return
      storageRef.value = { ...map }
    },
    { deep: true },
  )

  return { restore, storageRef }
}
