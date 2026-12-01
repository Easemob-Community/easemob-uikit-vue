import { getCurrentScope, onScopeDispose, watch } from 'vue'
import { type UiConversation, createLogger } from '@easemob-community/uikit-core'

const reconcilerLogger = createLogger('ConversationReconciler')

interface ConversationStoreForReconciler {
  currentConversationId: string | null
  conversationList: UiConversation[]
}

interface ConversationDomainsForReconciler {
  conversation: {
    enter: (id: string, type: UiConversation['type']) => void
    leave: () => void
    clearCurrent?: () => void
  }
}

interface CurrentConversationReconcilerState {
  syncedId: string | null
  syncedGeneration: number
  getGeneration: () => number
  stop: () => void
}

const currentConversationReconcilers = new WeakMap<ConversationStoreForReconciler, CurrentConversationReconcilerState>()

/** domain 成功修改当前会话后同步记账，避免 reconcile watcher 重复调用。 */
export function markCurrentConversationSynced(
  conversationStore: ConversationStoreForReconciler,
  id: string | null,
): void {
  const state = currentConversationReconcilers.get(conversationStore)
  if (!state)
    return
  state.syncedId = id
  state.syncedGeneration = state.getGeneration()
  reconcilerLogger.debug('domain 成功，更新同步记账', {
    id,
    generation: state.syncedGeneration,
  })
}

/**
 * 让 SDK 侧「当前会话」跟随 Pinia 与页面可见性，同时兼容自定义数据源直接写 store。
 * SDK 未初始化或未登录时只保留 UI 状态；就绪且会话类型就绪后再同步。
 * 由 UIKitProvider 安装，watcher 生命周期跟随对应 Provider。
 */
export function installCurrentConversationReconciler(
  conversationStore: ConversationStoreForReconciler,
  domains: ConversationDomainsForReconciler,
  options: {
    isSdkReady?: () => boolean
    getSdkGeneration?: () => number
    isPageVisible?: () => boolean
  } = {},
): () => void {
  const existing = currentConversationReconcilers.get(conversationStore)
  if (existing)
    return existing.stop

  const getGeneration = options.getSdkGeneration ?? (() => 0)
  const state: CurrentConversationReconcilerState = {
    syncedId: null,
    syncedGeneration: getGeneration(),
    getGeneration,
    stop: () => {},
  }
  const stopWatch = watch(
    () => [
      options.isSdkReady?.() ?? true,
      getGeneration(),
      conversationStore.currentConversationId,
      conversationStore.conversationList.find(c => c.id === conversationStore.currentConversationId)?.type,
      options.isPageVisible?.() ?? true,
    ] as const,
    ([isSdkReady, generation, id, type, isPageVisible]) => {
      const effectiveId = isPageVisible ? id : null
      reconcilerLogger.debug('reconcile 触发', {
        isSdkReady,
        generation,
        id,
        effectiveId,
        type,
        syncedId: state.syncedId,
        syncedGeneration: state.syncedGeneration,
      })
      if (!isSdkReady) {
        state.syncedGeneration = -1
        return
      }
      if (!effectiveId) {
        if (state.syncedId !== null) {
          reconcilerLogger.info('补调清理 SDK 当前会话', {
            previousId: state.syncedId,
            generation,
            fallbackLeave: !domains.conversation.clearCurrent && !id,
          })
          if (domains.conversation.clearCurrent) {
            domains.conversation.clearCurrent()
          }
          else if (!id) {
            domains.conversation.leave()
          }
          else {
            reconcilerLogger.warn('页面隐藏时 adapter 未实现 clearCurrent，跳过 leave 以避免清空 store')
          }
          state.syncedId = null
        }
        state.syncedGeneration = generation
        return
      }
      if (!type || (state.syncedId === effectiveId && state.syncedGeneration === generation))
        return
      reconcilerLogger.info('补调 domain.enter', {
        id: effectiveId,
        type,
        generation,
        previousId: state.syncedId,
        previousGeneration: state.syncedGeneration,
      })
      domains.conversation.enter(effectiveId, type)
      state.syncedId = effectiveId
      state.syncedGeneration = generation
    },
    { immediate: true },
  )
  let disposed = false
  state.stop = () => {
    if (disposed)
      return
    disposed = true
    reconcilerLogger.debug('停止 reconcile watcher', {
      syncedId: state.syncedId,
      syncedGeneration: state.syncedGeneration,
    })
    stopWatch()
    if (currentConversationReconcilers.get(conversationStore) === state)
      currentConversationReconcilers.delete(conversationStore)
  }
  currentConversationReconcilers.set(conversationStore, state)
  if (getCurrentScope())
    onScopeDispose(state.stop)
  return state.stop
}
