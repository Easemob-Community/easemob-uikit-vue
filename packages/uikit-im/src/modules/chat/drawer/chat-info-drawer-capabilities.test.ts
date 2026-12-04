import { describe, expect, it } from 'vitest'
import { resolveConversationDrawerCapabilities } from './chat-info-drawer-capabilities'

describe('terminal group drawer capabilities', () => {
  it('hides remote conversation settings for terminal groups', () => {
    expect(resolveConversationDrawerCapabilities(true)).toMatchObject({
      showMute: false,
      showPin: false,
      showMessageSearch: true,
      showDeleteConversation: true,
    })
  })

  it('keeps conversation settings available for active conversations', () => {
    expect(resolveConversationDrawerCapabilities(false)).toMatchObject({
      showMute: true,
      showPin: true,
    })
  })
})
