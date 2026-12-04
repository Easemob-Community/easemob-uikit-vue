import { CONVERSATION_TYPE, GROUP_CONVERSATION_STATUS } from '@easemob-community/uikit-core'
import type { GroupConversationStatusValue, UIKitFeatures, UiConversation } from '@easemob-community/uikit-core'
import type { RootStores } from '../sdk/types'

export type ConversationInputRestriction =
  | { kind: 'group', status: GroupConversationStatusValue }
  | { kind: 'contact', userId: string }

type SendPolicyConversation = Pick<UiConversation, 'id' | 'type'>
type SendPolicyFeatures = Partial<Pick<UIKitFeatures, 'enableContact' | 'enableContactRelationshipCheck'>>
type SendPolicyStores = Pick<RootStores, 'conversation' | 'contact'>

export class ConversationSendBlockedError extends Error {
  readonly code = 'CONVERSATION_SEND_BLOCKED'

  constructor(readonly restriction: ConversationInputRestriction) {
    super('Message sending is restricted for this conversation')
    this.name = 'ConversationSendBlockedError'
  }
}

export function isTerminalGroupConversation(
  groupId: string,
  stores: Pick<RootStores, 'conversation'>,
): boolean {
  return Boolean(stores.conversation.getGroupConversationLifecycle(groupId))
}

export function resolveConversationInputRestriction(
  conversation: SendPolicyConversation,
  stores: SendPolicyStores,
  features: SendPolicyFeatures,
): ConversationInputRestriction | undefined {
  if (conversation.type === CONVERSATION_TYPE.GROUPCHAT) {
    const lifecycle = stores.conversation.getGroupConversationLifecycle(conversation.id)
    return lifecycle ? { kind: 'group', status: lifecycle.status } : undefined
  }
  if (conversation.type !== CONVERSATION_TYPE.SINGLECHAT)
    return undefined
  if (!features.enableContactRelationshipCheck || features.enableContact === false || !stores.contact.loaded)
    return undefined
  return stores.contact.getContact(conversation.id)
    ? undefined
    : { kind: 'contact', userId: conversation.id }
}

export function assertConversationSendAllowed(
  conversation: SendPolicyConversation,
  stores: SendPolicyStores,
  features: SendPolicyFeatures,
): void {
  const restriction = resolveConversationInputRestriction(conversation, stores, features)
  if (restriction)
    throw new ConversationSendBlockedError(restriction)
}

function readErrorCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object')
    return undefined
  const value = (error as { code?: unknown, type?: unknown }).code ?? (error as { type?: unknown }).type
  const code = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof code === 'number' && Number.isFinite(code) ? code : undefined
}

export function applyMessageSendFailure(
  conversation: SendPolicyConversation,
  error: unknown,
  stores: SendPolicyStores,
): GroupConversationStatusValue | 'contact-required' | null {
  const code = readErrorCode(error)
  if (conversation.type === CONVERSATION_TYPE.SINGLECHAT)
    return code === 221 ? 'contact-required' : null
  if (conversation.type !== CONVERSATION_TYPE.GROUPCHAT)
    return null
  if (code === 602) {
    stores.conversation.setGroupConversationLifecycle(conversation.id, GROUP_CONVERSATION_STATUS.NOT_MEMBER, 'send-error')
    return GROUP_CONVERSATION_STATUS.NOT_MEMBER
  }
  if (code === 606) {
    stores.conversation.setGroupConversationLifecycle(conversation.id, GROUP_CONVERSATION_STATUS.DESTROYED, 'send-error')
    return GROUP_CONVERSATION_STATUS.DESTROYED
  }
  return null
}
