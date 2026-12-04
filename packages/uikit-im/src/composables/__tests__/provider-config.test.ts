import { describe, expect, it } from 'vitest'
import { resolveSdkConfig } from '../provider-config'

describe('iM SDK group destruction defaults', () => {
  it('keeps conversations by default when a group is destroyed', () => {
    const config = resolveSdkConfig({ appKey: 'org#app' })

    expect(config.adapterConfig?.deleteConversationOnGroupDestroyed).toBe(false)
  })

  it('preserves an explicit legacy auto-delete opt-in', () => {
    const config = resolveSdkConfig({
      appKey: 'org#app',
      adapterConfig: { deleteConversationOnGroupDestroyed: true },
    })

    expect(config.adapterConfig?.deleteConversationOnGroupDestroyed).toBe(true)
  })
})
