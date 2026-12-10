import { describe, expect, it } from 'vitest'
import { CONVERSATION_TYPE, MESSAGE_TYPE } from '@easemob-community/uikit-core'
import { resolveMessageExt } from './send-ext'

const context = {
  conversationId: 'group-1',
  conversationType: CONVERSATION_TYPE.GROUPCHAT,
  messageType: MESSAGE_TYPE.TEXT,
} as const

describe('resolveMessageExt', () => {
  it('keeps the original extension when no resolver is configured', async () => {
    const ext = { msgQuote: { messageId: 'quote-1' } }

    await expect(resolveMessageExt(ext, context, undefined)).resolves.toBe(ext)
  })

  it('merges async business extensions while preserving UIKit fields', async () => {
    const ext = { msgQuote: { messageId: 'quote-1' }, em_at_list: ['agent-1'] }

    const resolved = resolveMessageExt(ext, context, async (received) => {
      expect(received).toEqual({
        ...context,
        ext: {
          msgQuote: { messageId: 'quote-1' },
          em_at_list: ['agent-1'],
        },
      })
      return {
        sessionId: 'session-1',
        msgQuote: { messageId: 'overridden' },
        em_at_list: 'All',
      }
    })

    await expect(resolved).resolves.toEqual({
      sessionId: 'session-1',
      msgQuote: { messageId: 'quote-1' },
      em_at_list: ['agent-1'],
    })
  })

  it('passes nested business objects through for receiver-side interpretation', async () => {
    const test = {
      session: {
        id: 'session-nested',
        metadata: {
          scene: 'customer-service',
          tags: ['priority', 'web'],
        },
      },
    }

    const resolved = resolveMessageExt(undefined, context, () => ({ test }))

    await expect(resolved).resolves.toEqual({ test })
    expect((await resolved)?.test).toBe(test)
  })

  it('propagates resolver failures so a message without required business fields is not sent', async () => {
    const resolved = resolveMessageExt(undefined, context, () => {
      throw new Error('sessionId is required')
    })

    await expect(resolved).rejects.toThrow('sessionId is required')
  })
})
