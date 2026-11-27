# useGroup

管理群列表、当前群、成员、公告、群邀请和群生命周期操作。

## 导入与签名

```ts
import { useGroup } from '@easemob-community/uikit-im'

const group = useGroup()
```

## 返回值

- **状态**：`groupList`、`currentGroup`、`loaded`、`joinedGroupCount`、`loading`、`hasMore`。
- **筛选与选择**：`filterText`、`activeId`、`selectedIds` 及对应设置方法。
- **资料读取**：`fetchGroups`、`fetchGroupInfo`、`fetchGroupMembers`、`fetchGroupAnnouncement`。
- **群操作**：`createGroup`、`joinGroup`、`leaveGroup`、`destroyGroup`、`changeGroupOwner`、`inviteUsersToGroup`、`removeGroupMembers`。
- **管理与邀请**：`addGroupAdmin`、`removeGroupAdmin`、`acceptGroupInvitation`、`declineGroupInvitation`、`updateGroupInfo`、`updateGroupAnnouncement`。

## 最小用法

```ts
const { groupList, fetchGroupMembers, inviteUsersToGroup } = useGroup()
await inviteUsersToGroup('group-id', ['user-b'])
```

## 群生命周期与会话清理

- **退出群组**：`leaveGroup` 成功后删除对应的 UIKit 会话和本地消息缓存。
- **解散群组**：`destroyGroup` 默认执行相同清理；Provider/SDK 初始化显式设置 `deleteConversationOnGroupDestroyed: false` 时保留会话。
- **失败处理**：SDK Domain 调用失败时不执行本地清理，错误继续向调用方抛出。
- **自定义抽屉**：直接调用上述 composable 方法即可，无需再操作 UIKit 内部 conversation/message store。

可用操作仍受当前用户群角色和 SDK 权限约束。
