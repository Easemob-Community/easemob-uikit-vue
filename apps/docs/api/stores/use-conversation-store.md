# useConversationStore

管理会话列表、当前会话、同步状态、@我和正在输入状态。

## 导入与上下文

```ts
import { useConversationStore } from '@easemob-community/uikit-im'

const store = useConversationStore()
```

## State 与 Getters

| 成员 | 说明 |
| --- | --- |
| `conversationList` | 会话数组 |
| `currentConversationId` / `currentConversation` | 当前会话 ID 与对象 |
| `sortedConversationList` | 按置顶和时间排序的会话 |
| `conversationsLoaded` / `isSyncingConversations` | 加载与同步状态 |
| `atMeMap` / `typingMap` | @我与正在输入状态 |
| `hasMoreConversations` | 是否还有更多会话 |

## Actions 与用法

```ts
store.setConversationList(conversations)
store.setCurrentConversationId('user-b')
store.updateUnreadCount('user-b', 0)
store.setAtMe('user-b', true)
```

真实业务优先走 `dataSource` 和 SDK 事件管线；直接写入适用于 mock、演示或自定义数据源。

常规页面导航优先使用 `useConversation()` 的 `selectConversation(id)` / `leaveConversation()`。直接调用 `setCurrentConversationId()` 时，UIKit 会在 SDK 初始化完成、用户已登录且对应该会话进入列表后，自动同步 SDK 的当前会话状态，无需接入方额外调用 SDK 的 set/reset API；`autoInit=false` 下的纯 mock 注入不会触发 SDK 调用。

离开聊天页时必须调用 `leaveConversation()` 或把 `currentConversationId` 置为 `null`，否则新消息可能仍按“正在浏览”处理而不显示未读。页面隐藏时 UIKit 只清 SDK 浏览态并保留 store 选择，恢复可见后重新进入并清理此期间产生的未读；路由卸载聊天页不属于页面隐藏，宿主仍需显式清除当前会话。
