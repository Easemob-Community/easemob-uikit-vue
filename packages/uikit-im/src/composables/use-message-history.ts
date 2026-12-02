import { computed, ref } from 'vue'
import { MESSAGE_TYPE } from '@easemob-community/uikit-core'
import { useUIKit } from './use-uikit'
// 游标存储抽为独立模块：message store 的会话淘汰需直接清游标，
// 经 use-message-history 引用会形成 store → composable → use-uikit → store 循环
import { clearHistoryCursor, getHistoryCursor, setHistoryCursor } from './message-history-cursor'
import { requestMessageHistory } from './message-history-requests'

export type { MessageHistoryResult } from './message-history-requests'

export function useMessageHistory() {
  const context = useUIKit()
  const { domains, stores } = context
  const conversationStore = stores.conversation
  const messageStore = stores.message

  const loading = ref(false)
  let pendingRequests = 0

  const messages = computed(() => {
    const cvsId = conversationStore.currentConversationId
    const list = cvsId ? messageStore.getMessages(cvsId) : []
    // CMD 透传消息不做 UI 渲染，即使因异常进入 store 也在展示层兜底过滤
    return list.filter(msg => msg.type !== MESSAGE_TYPE.CMD)
  })

  /** 拉取历史消息 */
  async function fetchHistoryMessages(cursor?: string) {
    const cvs = conversationStore.currentConversation
    if (!cvs)
      return { messages: [], cursor: '', isLast: true }

    const cached = getHistoryCursor(cvs.id)
    const actualCursor = cursor ?? cached.cursor
    const domain = domains.message
    const request = requestMessageHistory(domain, context, cvs.id, cvs.type, actualCursor, async (shouldCommit) => {
      const result = await domain.fetchHistory(cvs.id, cvs.type, actualCursor, undefined, shouldCommit)
      return {
        messages: result.list,
        cursor: result.cursor || '',
        isLast: !result.hasMore,
      }
    })

    pendingRequests += 1
    loading.value = true
    try {
      const result = await request.promise
      if (!request.isCurrent())
        return undefined
      setHistoryCursor(cvs.id, result.cursor, result.isLast)
      return result
    }
    catch (error) {
      if (!request.isCurrent())
        return undefined
      throw error
    }
    finally {
      pendingRequests -= 1
      loading.value = pendingRequests > 0
    }
  }

  return {
    messages,
    loading,
    fetchHistoryMessages,
    getHistoryCursor,
    setHistoryCursor,
    clearHistoryCursor,
  }
}
