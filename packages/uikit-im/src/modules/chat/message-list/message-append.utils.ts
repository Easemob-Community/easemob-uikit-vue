import type { UiMessage } from '@easemob-community/uikit-core'

export interface MessageAppendSnapshot {
  conversationId: string
  firstId: string
  lastId: string
  lastTimestamp: number
  previousIds: ReadonlySet<string>
}

export interface MessageAppendResult {
  appended: UiMessage[]
  nextSnapshot: MessageAppendSnapshot
}

function messageId(message: UiMessage | undefined): string {
  return message?.msgLocalId || message?.msgServerId || ''
}

function buildSnapshot(messages: readonly UiMessage[], conversationId: string): MessageAppendSnapshot {
  return {
    conversationId,
    firstId: messageId(messages[0]),
    lastId: messageId(messages[messages.length - 1]),
    lastTimestamp: messages[messages.length - 1]?.timestamp ?? 0,
    previousIds: new Set(messages.map(message => messageId(message)).filter(Boolean)),
  }
}

function canReuseSnapshot(
  previous: MessageAppendSnapshot,
  messages: readonly UiMessage[],
  firstId: string,
  lastId: string,
): boolean {
  return previous.firstId === firstId
    && previous.lastId === lastId
    && previous.previousIds.size === messages.length
}

function findPreviousTail(messages: readonly UiMessage[], previous: MessageAppendSnapshot): UiMessage[] {
  if (!previous.lastId)
    return [...messages]

  for (let index = messages.length - 1; index >= 0; index--) {
    if (messageId(messages[index]) === previous.lastId)
      return messages.slice(index + 1)
  }

  let lastKnownIndex = -1
  for (let index = messages.length - 1; index >= 0; index--) {
    const id = messageId(messages[index])
    if (id && previous.previousIds.has(id)) {
      lastKnownIndex = index
      break
    }
  }

  const candidates = lastKnownIndex >= 0 ? messages.slice(lastKnownIndex + 1) : [...messages]
  const appended = candidates.filter((message) => {
    const id = messageId(message)
    return Boolean(id) && !previous.previousIds.has(id) && message.timestamp >= previous.lastTimestamp
  })
  const lastMessage = messages[messages.length - 1]
  const lastId = messageId(lastMessage)
  if (appended.length === 0 && lastMessage?.isSelf && lastId && !previous.previousIds.has(lastId))
    return [lastMessage]
  return appended
}

export function resolveMessageAppend(
  previous: MessageAppendSnapshot | undefined,
  currentMessages: readonly UiMessage[],
  currentConversationId: string,
): MessageAppendResult {
  if (!previous || previous.conversationId !== currentConversationId) {
    return {
      appended: [],
      nextSnapshot: buildSnapshot(currentMessages, currentConversationId),
    }
  }

  const firstId = messageId(currentMessages[0])
  const lastId = messageId(currentMessages[currentMessages.length - 1])
  if (canReuseSnapshot(previous, currentMessages, firstId, lastId))
    return { appended: [], nextSnapshot: previous }

  const appended = lastId === previous.lastId ? [] : findPreviousTail(currentMessages, previous)
  return {
    appended,
    nextSnapshot: buildSnapshot(currentMessages, currentConversationId),
  }
}
