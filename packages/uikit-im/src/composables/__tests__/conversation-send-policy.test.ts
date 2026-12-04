import { describe, expect, it, vi } from 'vitest'
import { CONVERSATION_TYPE } from '@easemob-community/uikit-core'
import type { RootStores } from '../../sdk/types'
import {
  applyMessageSendFailure,
  assertConversationSendAllowed,
  resolveConversationInputRestriction,
} from '../conversation-send-policy'

function makeStores(options: { loaded?: boolean, contact?: boolean } = {}) {
  return {
    conversation: {
      getGroupConversationLifecycle: vi.fn(() => undefined),
      setGroupConversationLifecycle: vi.fn(),
    },
    contact: {
      loaded: options.loaded ?? false,
      getContact: vi.fn(() => options.contact ? { userId: 'peer' } : undefined),
    },
  } as unknown as RootStores
}

const group = { id: 'g1', type: CONVERSATION_TYPE.GROUPCHAT } as never
const single = { id: 'peer', type: CONVERSATION_TYPE.SINGLECHAT } as never

describe('conversation send policy', () => {
  it('blocks known terminal groups', () => {
    const stores = makeStores()
    stores.conversation.getGroupConversationLifecycle = vi.fn(() => ({ status: 'removed', source: 'event', updatedAt: 1 }))

    expect(resolveConversationInputRestriction(group, stores, {})).toEqual({ kind: 'group', status: 'removed' })
    expect(() => assertConversationSendAllowed(group, stores, {})).toThrowError(expect.objectContaining({ code: 'CONVERSATION_SEND_BLOCKED' }))
  })

  it('allows non-contacts by default and while the contact snapshot is not loaded', () => {
    const stores = makeStores({ loaded: false })

    expect(resolveConversationInputRestriction(single, stores, {})).toBeUndefined()
    expect(resolveConversationInputRestriction(single, stores, { enableContactRelationshipCheck: true })).toBeUndefined()
  })

  it('blocks a known non-contact only when relationship checks are enabled', () => {
    const stores = makeStores({ loaded: true, contact: false })

    expect(resolveConversationInputRestriction(single, stores, {})).toBeUndefined()
    expect(resolveConversationInputRestriction(single, stores, { enableContactRelationshipCheck: true })).toEqual({ kind: 'contact', userId: 'peer' })
  })

  it('allows known contacts when relationship checks are enabled', () => {
    const stores = makeStores({ loaded: true, contact: true })

    expect(resolveConversationInputRestriction(single, stores, { enableContactRelationshipCheck: true })).toBeUndefined()
  })

  it('classifies only explicit group membership errors as terminal', () => {
    const stores = makeStores()

    expect(applyMessageSendFailure(group, { code: 602 }, stores)).toBe('notMember')
    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'notMember', 'send-error')
    expect(applyMessageSendFailure(group, { code: 606 }, stores)).toBe('destroyed')
    expect(stores.conversation.setGroupConversationLifecycle).toHaveBeenCalledWith('g1', 'destroyed', 'send-error')

    vi.mocked(stores.conversation.setGroupConversationLifecycle).mockClear()
    for (const error of [{ code: 221 }, { code: 222 }, { code: 301 }, { code: 400 }, new Error('network')]) {
      expect(applyMessageSendFailure(group, error, stores)).toBeNull()
    }
    expect(stores.conversation.setGroupConversationLifecycle).not.toHaveBeenCalled()
  })

  it('uses a neutral contact-required result for single-chat 221', () => {
    const stores = makeStores()

    expect(applyMessageSendFailure(single, { code: 221 }, stores)).toBe('contact-required')
    expect(stores.conversation.setGroupConversationLifecycle).not.toHaveBeenCalled()
  })
})
