import { describe, expect, it, vi } from 'vitest'
import { preloadGroupConversationData } from './group-conversation-preload'

function makeDeps(initialTerminal = false) {
  let terminal = initialTerminal
  return {
    isTerminal: () => terminal,
    markTerminal: () => { terminal = true },
    getGroup: vi.fn(() => undefined),
    getMembers: vi.fn(() => []),
    getAnnouncement: vi.fn(() => undefined),
    fetchGroupInfo: vi.fn(async (): Promise<unknown> => undefined),
    fetchGroupMembers: vi.fn(async (): Promise<unknown> => undefined),
    fetchGroupAnnouncement: vi.fn(async (): Promise<unknown> => undefined),
    onError: vi.fn(),
  }
}

describe('terminal group resource preloading', () => {
  it('does not request group resources for a known terminal group', async () => {
    const deps = makeDeps(true)

    await preloadGroupConversationData('g1', deps)

    expect(deps.fetchGroupInfo).not.toHaveBeenCalled()
    expect(deps.fetchGroupMembers).not.toHaveBeenCalled()
    expect(deps.fetchGroupAnnouncement).not.toHaveBeenCalled()
  })

  it('stops subsequent requests when a terminal event arrives in flight', async () => {
    const deps = makeDeps()
    let resolveInfo!: () => void
    deps.fetchGroupInfo.mockImplementationOnce(() => new Promise<void>((resolve) => {
      resolveInfo = resolve
    }))
    const pending = preloadGroupConversationData('g1', deps)

    deps.markTerminal()
    resolveInfo()
    await pending

    expect(deps.fetchGroupMembers).not.toHaveBeenCalled()
    expect(deps.fetchGroupAnnouncement).not.toHaveBeenCalled()
  })
})
