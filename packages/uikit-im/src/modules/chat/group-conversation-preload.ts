export interface GroupConversationPreloadDeps {
  isTerminal: () => boolean
  isCurrent?: () => boolean
  getGroup: () => { memberCount?: number } | undefined
  getMembers: () => readonly unknown[]
  getAnnouncement: () => string | undefined
  fetchGroupInfo: () => Promise<unknown>
  fetchGroupMembers: () => Promise<unknown>
  fetchGroupAnnouncement: () => Promise<unknown>
  onError?: (stage: 'info' | 'members' | 'announcement', error: unknown) => void
}

export async function preloadGroupConversationData(
  _groupId: string,
  deps: GroupConversationPreloadDeps,
): Promise<void> {
  const shouldStop = () => deps.isTerminal() || deps.isCurrent?.() === false
  if (shouldStop())
    return

  if (!deps.getGroup()?.memberCount) {
    try {
      await deps.fetchGroupInfo()
    }
    catch (error) {
      deps.onError?.('info', error)
    }
  }
  if (shouldStop())
    return

  if (deps.getMembers().length === 0) {
    try {
      await deps.fetchGroupMembers()
    }
    catch (error) {
      deps.onError?.('members', error)
    }
  }
  if (shouldStop())
    return

  if (deps.getAnnouncement() === undefined) {
    try {
      await deps.fetchGroupAnnouncement()
    }
    catch (error) {
      deps.onError?.('announcement', error)
    }
  }
}
