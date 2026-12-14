import { describe, expect, it, vi } from 'vitest'
import { MESSAGE_TYPE } from '@easemob-community/uikit-core'
import type { MultiBodySegmentInput } from '@easemob-community/uikit-core'
import { canSettleInputDraft, canUseConversationForSend, resolveMultiBodySendPlan, sendWithConversationGuard, settleInputDraftSend } from './multi-body-send-plan'

const text: MultiBodySegmentInput = { type: MESSAGE_TYPE.TEXT, content: 'hello' }
const image: MultiBodySegmentInput = { type: MESSAGE_TYPE.IMAGE, originalUrl: 'https://example.com/a.png' }
const video: MultiBodySegmentInput = { type: MESSAGE_TYPE.VIDEO, originalUrl: 'https://example.com/a.mp4', duration: 3 }
const file: MultiBodySegmentInput = { type: MESSAGE_TYPE.FILE, originalUrl: 'https://example.com/a.pdf' }

describe('resolveMultiBodySendPlan', () => {
  it('rejects an empty draft', () => {
    expect(resolveMultiBodySendPlan([])).toEqual({ kind: 'empty' })
  })

  it('keeps single content as its original message type', () => {
    expect(resolveMultiBodySendPlan([text])).toEqual({ kind: 'text', body: text })
    expect(resolveMultiBodySendPlan([image])).toEqual({ kind: 'image', body: image })
    expect(resolveMultiBodySendPlan([video])).toEqual({ kind: 'video', body: video })
    expect(resolveMultiBodySendPlan([file])).toEqual({ kind: 'file', body: file })
  })

  it('combines text with one attachment and combines attachments without text', () => {
    expect(resolveMultiBodySendPlan([text, image])).toEqual({ kind: 'multiBody', bodies: [text, image] })
    expect(resolveMultiBodySendPlan([image, video])).toEqual({ kind: 'multiBody', bodies: [image, video] })
  })

  it('accepts twenty segments and rejects twenty-one without truncation', () => {
    const twenty = Array.from({ length: 20 }, () => text)
    const twentyOne = Array.from({ length: 21 }, () => text)

    expect(resolveMultiBodySendPlan(twenty)).toEqual({ kind: 'multiBody', bodies: twenty })
    expect(resolveMultiBodySendPlan(twentyOne)).toEqual({ kind: 'tooMany', count: 21 })
  })
})

describe('settleInputDraftSend', () => {
  it('clears the draft before a pending send settles and keeps it cleared on success', async () => {
    const snapshot = { text: 'hello' }
    const clearDraft = vi.fn()
    const restoreDraft = vi.fn()
    let finishSend: ((succeeded: boolean) => void) | undefined
    const send = vi.fn(() => new Promise<boolean>((resolve) => {
      finishSend = resolve
    }))

    const result = settleInputDraftSend(snapshot, send, clearDraft, restoreDraft)
    result.catch(() => {})

    expect(clearDraft).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledOnce()
    expect(restoreDraft).not.toHaveBeenCalled()

    finishSend?.(true)
    await expect(result).resolves.toBe(true)
    expect(restoreDraft).not.toHaveBeenCalled()
  })

  it('restores the captured snapshot when sending is blocked', async () => {
    const snapshot = { text: 'hello' }
    const clearDraft = vi.fn()
    const restoreDraft = vi.fn()

    await expect(settleInputDraftSend(snapshot, () => Promise.resolve(false), clearDraft, restoreDraft)).resolves.toBe(false)

    expect(clearDraft).toHaveBeenCalledOnce()
    expect(restoreDraft).toHaveBeenCalledWith(snapshot)
  })

  it('restores the captured snapshot and rethrows when sending fails', async () => {
    const snapshot = { text: 'hello' }
    const clearDraft = vi.fn()
    const restoreDraft = vi.fn()

    await expect(settleInputDraftSend(snapshot, () => Promise.reject(new Error('upload failed')), clearDraft, restoreDraft)).rejects.toThrow('upload failed')

    expect(clearDraft).toHaveBeenCalledOnce()
    expect(restoreDraft).toHaveBeenCalledWith(snapshot)
  })

  it('does not restore over a newer draft or a draft from another conversation', async () => {
    const clearDraft = vi.fn()
    const restoreDraft = vi.fn()

    await expect(settleInputDraftSend({ text: 'hello' }, () => Promise.resolve(false), clearDraft, restoreDraft, () => false)).resolves.toBe(false)

    expect(clearDraft).toHaveBeenCalledOnce()
    expect(restoreDraft).not.toHaveBeenCalled()
  })
})

describe('canSettleInputDraft', () => {
  it('requires the original input instance, current conversation and an empty draft', () => {
    const originalInput: { getDraftSnapshot: () => unknown } = { getDraftSnapshot: () => null }
    const replacementInput: { getDraftSnapshot: () => unknown } = { getDraftSnapshot: () => null }

    expect(canSettleInputDraft('conversation-a', 'conversation-a', originalInput, originalInput)).toBe(true)
    expect(canSettleInputDraft('conversation-a', 'conversation-a', originalInput, replacementInput)).toBe(false)
    expect(canSettleInputDraft('conversation-a', 'conversation-b', originalInput, originalInput)).toBe(false)
    expect(canSettleInputDraft('conversation-a', 'conversation-a', originalInput, { getDraftSnapshot: () => ({ text: 'next' }) })).toBe(false)
  })
})

describe('canUseConversationForSend', () => {
  it('allows only the original non-empty conversation', () => {
    expect(canUseConversationForSend('conversation-a', 'conversation-a')).toBe(true)
    expect(canUseConversationForSend('conversation-a', 'conversation-b')).toBe(false)
    expect(canUseConversationForSend('', 'conversation-a')).toBe(false)
  })
})

describe('sendWithConversationGuard', () => {
  it('does not send when the conversation changes during asynchronous preparation', async () => {
    let currentId = 'conversation-a'
    const send = vi.fn()

    const result = await sendWithConversationGuard(
      'conversation-a',
      () => currentId,
      async () => {
        currentId = 'conversation-b'
        return 'prepared-file'
      },
      send,
    )

    expect(result).toBeUndefined()
    expect(send).not.toHaveBeenCalled()
  })

  it('sends the prepared value when the captured conversation is still current', async () => {
    const send = vi.fn(async (value: string) => value)

    await expect(sendWithConversationGuard(
      'conversation-a',
      () => 'conversation-a',
      async () => 'prepared-file',
      send,
    )).resolves.toBe('prepared-file')
    expect(send).toHaveBeenCalledWith('prepared-file')
  })
})
