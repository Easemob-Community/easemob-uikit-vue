import { describe, expect, it, vi } from 'vitest'
import type { ManagerHost } from '../client'
import { ConversationDomain, type ConversationStoreLike } from '../domain/conversation-domain'

function createConversationDomain() {
  const resetCurrentConversation = vi.fn()
  const setCurrentConversationId = vi.fn()
  const client = {
    chatManager: { resetCurrentConversation },
  } as unknown as ManagerHost
  const store: ConversationStoreLike = {
    setList: vi.fn(),
    setCurrentConversationId,
    setSyncing: vi.fn(),
    delete: vi.fn(),
    update: vi.fn(),
  }
  const domain = new ConversationDomain(client, store)
  return { domain, resetCurrentConversation, setCurrentConversationId }
}

describe('conversationDomain 当前会话清理', () => {
  it('clearCurrent 只清 SDK 浏览态，不修改 store', () => {
    const { domain, resetCurrentConversation, setCurrentConversationId } = createConversationDomain()

    domain.clearCurrent()

    expect(resetCurrentConversation).toHaveBeenCalledTimes(1)
    expect(setCurrentConversationId).not.toHaveBeenCalled()
  })

  it('leave 同时清 SDK 浏览态和 store 当前会话', () => {
    const { domain, resetCurrentConversation, setCurrentConversationId } = createConversationDomain()

    domain.leave()

    expect(resetCurrentConversation).toHaveBeenCalledTimes(1)
    expect(setCurrentConversationId).toHaveBeenCalledWith(null)
  })
})
