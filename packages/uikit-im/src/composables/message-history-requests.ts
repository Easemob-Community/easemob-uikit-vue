import type { ConversationTypeValue, UiMessage } from '@easemob-community/uikit-core'
import type { SdkMessageDomain } from '@easemob-community/uikit-sdk-contract'

export interface MessageHistoryResult {
  messages: UiMessage[]
  cursor: string
  isLast: boolean
}

interface RequestState {
  epoch: number
  inflight: Map<string, Promise<MessageHistoryResult>>
  tails: Map<string, Promise<void>>
}

interface DomainState {
  epoch: number
  owners: Map<object, RequestState>
}

const states = new WeakMap<SdkMessageDomain, DomainState>()

function getOwnerState(domain: SdkMessageDomain, owner: object) {
  let domainState = states.get(domain)
  if (!domainState) {
    domainState = { epoch: 0, owners: new Map() }
    states.set(domain, domainState)
  }
  let state = domainState.owners.get(owner)
  if (!state) {
    state = { epoch: 0, inflight: new Map(), tails: new Map() }
    domainState.owners.set(owner, state)
  }
  return { domainState, state }
}

function clearState(state: RequestState) {
  state.epoch += 1
  state.inflight.clear()
  state.tails.clear()
}

export function requestMessageHistory(
  domain: SdkMessageDomain,
  owner: object,
  conversationId: string,
  conversationType: ConversationTypeValue,
  cursor: string,
  task: (shouldCommit: () => boolean) => Promise<MessageHistoryResult>,
) {
  const { domainState, state } = getOwnerState(domain, owner)
  const conversationKey = JSON.stringify([conversationId, conversationType])
  const requestKey = JSON.stringify([conversationId, conversationType, cursor])
  const domainEpoch = domainState.epoch
  const ownerEpoch = state.epoch
  const isCurrent = () => states.get(domain) === domainState
    && domainState.epoch === domainEpoch
    && domainState.owners.get(owner) === state
    && state.epoch === ownerEpoch
  const existing = state.inflight.get(requestKey)
  if (existing) {
    return { promise: existing, isCurrent }
  }

  const previous = state.tails.get(conversationKey)
  const runTask = () => isCurrent()
    ? task(isCurrent)
    : Promise.resolve({ messages: [], cursor: '', isLast: false })
  const promise = previous ? previous.then(runTask) : runTask()
  const tail = promise.then(() => undefined, () => undefined)
  state.inflight.set(requestKey, promise)
  state.tails.set(conversationKey, tail)

  const cleanup = () => {
    if (state.inflight.get(requestKey) === promise)
      state.inflight.delete(requestKey)
    if (state.tails.get(conversationKey) === tail)
      state.tails.delete(conversationKey)
  }
  void promise.then(cleanup, cleanup)

  return { promise, isCurrent }
}

export function clearMessageHistoryRequests(domain: SdkMessageDomain, owner?: object) {
  const domainState = states.get(domain)
  if (!domainState)
    return
  if (owner) {
    const state = domainState.owners.get(owner)
    if (!state)
      return
    clearState(state)
    domainState.owners.delete(owner)
    if (domainState.owners.size === 0)
      states.delete(domain)
    return
  }

  domainState.epoch += 1
  for (const state of domainState.owners.values())
    clearState(state)
  domainState.owners.clear()
  states.delete(domain)
}
