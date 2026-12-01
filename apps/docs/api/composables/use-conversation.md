# useConversation

管理会话选择、同步、分页、置顶、免打扰、已读、删除和草稿。

## 导入与签名

```ts
import { useConversation } from '@easemob-community/uikit-im'

const conversation = useConversation()
```

## 返回值

- **状态**：`conversationList`、`currentConversation`、`isSyncing`、`hasMore`、`loadingMore`。
- **会话操作**：`selectConversation`、`leaveConversation`、`refreshConversations`、`loadMoreConversations`、`pinConversation`、`muteConversation`、`markConversationRead`、`deleteConversation` 等。
- **本地数据**：`syncLocalConversations`、`setLocalConversationList`。
- **文本草稿**：`saveDraft(conversationId, text)`、`loadDraft(conversationId)`、`clearDraft(conversationId)`。
- **完整输入快照**：`saveInputDraft(conversationId, draft)`、`loadInputDraft(conversationId)`，主要由 Chat 在切换会话时自动调用；快照包含有序摘要，PC 复合模式还包含编辑器与附件状态。

## 最小用法

```ts
const { conversationList, selectConversation, saveDraft } = useConversation()

selectConversation('user-b')
saveDraft('user-b', '待发送内容')
```

草稿功能受 `features.enableDraft` 控制；持久化方式由会话容器的 `draftStorage` 配置决定。完整附件快照仅在当前页面生命周期内有效，`local/session` 刷新后只恢复文本，旧字符串 API 行为不变。

## 当前会话与未读

`currentConversationId` 表示当前选中的会话。SDK 初始化完成且已登录、页面可见时，UIKit 会把它同步为 SDK 的当前浏览会话；该会话收到新消息时不累加未读，并按配置自动发送已读回执。

离开聊天页时必须清除当前会话，否则 SDK 和消息事件仍可能把它视为正在浏览：

```ts
const { leaveConversation } = useConversation()

// H5 返回列表、路由离开聊天页时调用
leaveConversation()

// 自定义数据源也可以直接写 store
// stores.conversation.setCurrentConversationId(null)
```

页面切到后台或其他浏览器标签页时，UIKit 只清 SDK 浏览态并保留 store 中的选择；恢复可见后会重新进入当前会话并清理此期间产生的未读。该行为不等同于路由卸载：宿主卸载聊天页但仍保留 `currentConversationId` 时，仍应显式调用 `leaveConversation()` 或将 ID 置为 `null`。
