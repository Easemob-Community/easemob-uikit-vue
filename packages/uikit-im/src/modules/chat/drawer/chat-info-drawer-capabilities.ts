export function resolveConversationDrawerCapabilities(isTerminalGroup: boolean) {
  return {
    showMute: !isTerminalGroup,
    showPin: !isTerminalGroup,
    showMessageSearch: true,
    showDeleteConversation: true,
  }
}
