// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { GROUP_CONVERSATION_STATUS, createUIKitStorageKey } from '@easemob-community/uikit-core'
import type { EffectScope } from 'vue'
import { effectScope, nextTick, reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConversationStore } from '../../store/conversation'
import type { RootStores } from '../../sdk/types'
import { useGroupLifecyclePersistenceInternal } from '../use-group-lifecycle-persistence'

const scopes: EffectScope[] = []

class MemoryStorage implements Storage {
  private data = new Map<string, string>()

  get length() {
    return this.data.size
  }

  clear() {
    this.data.clear()
  }

  getItem(key: string) {
    return this.data.get(key) ?? null
  }

  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }

  removeItem(key: string) {
    this.data.delete(key)
  }

  setItem(key: string, value: string) {
    this.data.set(key, String(value))
  }
}

vi.stubGlobal('localStorage', new MemoryStorage())

function setupPersistence(appKey = 'org#app', currentUser = 'alice') {
  const conversation = useConversationStore()
  const client = reactive({ appKey, currentUser })
  const group = reactive({ groupList: [] as Array<{ groupId: string }> })
  const stores = { client, conversation, group } as unknown as RootStores
  const scope = effectScope()
  scope.run(() => useGroupLifecyclePersistenceInternal(stores))
  scopes.push(scope)
  return { client, conversation, group }
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

afterEach(() => {
  scopes.splice(0).forEach(scope => scope.stop())
})

describe('group conversation lifecycle store', () => {
  it('keeps lifecycle state when deleting only the conversation', () => {
    const conversation = useConversationStore()
    conversation.addConversation({ id: 'g1', type: 'groupChat', name: 'Group 1' } as never)
    conversation.setGroupConversationLifecycle('g1', GROUP_CONVERSATION_STATUS.REMOVED, 'event')

    conversation.deleteConversation('g1')

    expect(conversation.getGroupConversationLifecycle('g1')).toMatchObject({
      status: 'removed',
      source: 'event',
    })
    conversation.clearGroupConversationLifecycle('g1')
    expect(conversation.getGroupConversationLifecycle('g1')).toBeUndefined()
  })
})

describe('group conversation lifecycle persistence', () => {
  it('restores and writes the current account state', async () => {
    const key = createUIKitStorageKey('org#app', 'alice', 'group_conversation_lifecycle')
    localStorage.setItem(key, JSON.stringify({
      g1: { status: 'destroyed', source: 'event', updatedAt: 10 },
    }))
    const { conversation } = setupPersistence()

    expect(conversation.getGroupConversationLifecycle('g1')?.status).toBe('destroyed')

    conversation.setGroupConversationLifecycle('g2', GROUP_CONVERSATION_STATUS.LEFT, 'local-action')
    await nextTick()
    expect(JSON.parse(localStorage.getItem(key) || '{}').g2).toMatchObject({
      status: 'left',
      source: 'local-action',
    })
  })

  it('isolates accounts and does not erase persisted state during logout', async () => {
    const { client, conversation } = setupPersistence()
    const aliceKey = createUIKitStorageKey('org#app', 'alice', 'group_conversation_lifecycle')
    const bobKey = createUIKitStorageKey('org#app', 'bob', 'group_conversation_lifecycle')
    conversation.setGroupConversationLifecycle('g1', GROUP_CONVERSATION_STATUS.REMOVED, 'event')
    await nextTick()

    client.currentUser = 'bob'
    await nextTick()
    await nextTick()
    expect(conversation.getGroupConversationLifecycle('g1')).toBeUndefined()

    conversation.setGroupConversationLifecycle('g2', GROUP_CONVERSATION_STATUS.DESTROYED, 'event')
    await nextTick()
    expect(JSON.parse(localStorage.getItem(aliceKey) || '{}').g1.status).toBe('removed')
    expect(JSON.parse(localStorage.getItem(bobKey) || '{}').g2.status).toBe('destroyed')

    client.currentUser = ''
    await nextTick()
    conversation.clearConversations()
    await nextTick()
    expect(JSON.parse(localStorage.getItem(bobKey) || '{}').g2.status).toBe('destroyed')

    client.currentUser = 'alice'
    await nextTick()
    await nextTick()
    expect(conversation.getGroupConversationLifecycle('g1')?.status).toBe('removed')
  })

  it('restores the last known private-group profile for list display and search', () => {
    const key = createUIKitStorageKey('org#app', 'alice', 'group_conversation_lifecycle')
    localStorage.setItem(key, JSON.stringify({
      g1: {
        status: 'removed',
        source: 'event',
        updatedAt: 10,
        profileSnapshot: { name: 'Private Group', avatar: 'private.png' },
      },
    }))
    const { conversation } = setupPersistence()

    conversation.setConversationList([{ id: 'g1', name: 'g1', type: 'groupChat' } as never])

    expect(conversation.conversationList[0]).toMatchObject({
      name: 'Private Group',
      avatar: 'private.png',
    })
  })

  it('clears a stale terminal state when the joined-group snapshot contains the group again', async () => {
    const { conversation, group } = setupPersistence()
    const clear = vi.spyOn(conversation, 'clearGroupConversationLifecycle')
    conversation.setGroupConversationLifecycle('g1', GROUP_CONVERSATION_STATUS.REMOVED, 'event')

    group.groupList.push({ groupId: 'g1' })
    await nextTick()

    expect(clear).toHaveBeenCalledWith('g1')
    expect(conversation.getGroupConversationLifecycle('g1')).toBeUndefined()
  })

  it('falls back to an empty map for malformed persisted data', () => {
    const key = createUIKitStorageKey('org#app', 'alice', 'group_conversation_lifecycle')
    localStorage.setItem(key, JSON.stringify({
      g1: { status: 'not-a-status', source: 'event', updatedAt: 10 },
    }))
    const { conversation } = setupPersistence()

    expect(conversation.groupLifecycleMap).toEqual({})
  })
})
