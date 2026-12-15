# 群管理

在群详情内使用这些组件，可以查看成员和公告，也可以处理禁言、黑名单、白名单和入群申请。组件从 `EmUIKitProvider` 获取已登录用户和当前群的信息，根据用户在群里的角色显示可用入口。

![群详情抽屉与群管理入口](../guide/images/overview/group-main.png)

## 使用方式

```vue
<script setup lang="ts">
import { EmUIKitProvider, EmGroupManagementSection } from '@easemob-community/uikit-im'
</script>

<template>
  <EmUIKitProvider
    app-key="your-app-key"
    :auto-init="true"
  >
    <div style="width: 360px;">
      <!-- 群管理入口 + 二级页（默认 drawer 抽屉形态） -->
      <em-group-management-section group-id="group-id" display-mode="drawer" />
    </div>
  </EmUIKitProvider>
</template>
```

## 哪些角色能看到管理入口？ {#群管理权限}

| 入口 | 群主 | 管理员 | 普通成员 |
| --- | --- | --- | --- |
| 全员禁言、禁言列表、黑名单、入群申请 | 可见 | 可见 | 隐藏 |
| 白名单 | 可见 | 隐藏 | 隐藏 |
| 共享文件 | 可见 | 可见 | 可见 |

表中说明的是 `EmGroupManagementSection` 的入口。应用可以通过组件的显示开关隐藏相应入口。共享文件中的具体操作还要看成员角色和文件归属。

## EmGroupManagementSection 群管理入口

点击管理入口即可打开对应列表。默认使用侧边抽屉（`display-mode="drawer"`），也可改用居中弹窗（`display-mode="modal"`）。

<!-- @include: ../.vitepress/gen/group-management-section.md -->

> `group-operation` 事件的 `type` 取值：`mute-all` / `unmute-all` / `mute-member` / `unmute-member` / `block-member` / `unblock-member` / `remove-allowlist-member` / `accept-join-request` / `reject-join-request`。

### 自定义管理列表页面 {#二级页接管插槽}

使用对应的插槽替换内置列表页面。每个插槽都可以读取 `GroupManagementSectionSlotScope` 提供的群 ID 和显示状态。

| 插槽名 | 说明 |
| --- | --- |
| `mute-list` | 接管禁言列表二级页 |
| `block-list` | 接管黑名单二级页 |
| `allow-list` | 接管白名单二级页 |
| `shared-files` | 接管共享文件二级页 |
| `join-requests` | 接管入群申请二级页 |

插槽作用域（`GroupManagementSectionSlotScope`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `show` | `boolean` | 该二级页当前是否激活 |
| `groupId` | `string` | 群 ID |
| `open` | `(key: GroupManagementKey) => void` | 打开指定二级页 |
| `close` | `() => void` | 关闭二级页 |

`GroupManagementKey` 类型：`'mute' | 'block' | 'allow' | 'files' | 'requests'`。

```vue
<template>
  <em-group-management-section group-id="group-id">
    <!-- 示例：接管禁言列表二级页 -->
    <template #mute-list="{ show, groupId, close }">
      <div v-if="show">
        <button @click="close">返回</button>
        <custom-mute-panel :group-id="groupId" />
      </div>
    </template>
  </em-group-management-section>
</template>
```

## EmGroupMuteList 禁言列表

禁言成员列表，内置加载、取消禁言二次确认与「添加禁言」弹窗。

<!-- @include: ../.vitepress/gen/group-mute-list.md -->

> `unmute` / `mute` 事件声明负载为 `UiGroupMember`，实际回传 `{ userId }`（`mute` 为批量操作，回传数组）。

### 实例方法

- `openAddMember()`：打开「添加禁言」成员选择弹窗

## EmGroupBlocklist 黑名单

群黑名单列表，内置加载、移出黑名单二次确认与「添加」弹窗。

<!-- @include: ../.vitepress/gen/group-blocklist.md -->

> `unblock` / `block` 事件声明负载为 `UiGroupMember`，实际回传 `{ userId }`（`block` 为批量操作，回传数组）。

### 实例方法

- `openAddMember()`：打开「添加黑名单」成员选择弹窗

## EmGroupAllowlist 白名单

群白名单（全员禁言时可发言成员）列表，内置加载与移除操作。

<!-- @include: ../.vitepress/gen/group-allowlist.md -->

> `remove` 事件声明负载为 `UiGroupMember`，实际回传 `{ userId }`。

## EmGroupSharedFileList 共享文件列表

群共享文件列表，内置加载、上传（移动端 ActionSheet / 桌面端右键菜单）、下载与删除（按角色与文件归属门控）。

<!-- @include: ../.vitepress/gen/group-shared-file-list.md -->

### 实例方法

- `triggerUpload()`：触发文件上传（供二级页头部「上传」按钮调用）

## EmGroupJoinRequestList 入群申请列表

入群申请列表，内置加载与同意 / 拒绝操作，数据源来自群组 store 的申请缓存。

<!-- @include: ../.vitepress/gen/group-join-request-list.md -->

## EmGroupAnnouncement 群公告

群公告展示与编辑组件：默认单行省略（仅超一行时提供展开 / 收起），群主 / 管理员可编辑，长度受 `GROUP_INFO_LIMIT.ANNOUNCEMENT_MAX_LENGTH` 限制。

<!-- @include: ../.vitepress/gen/group-announcement.md -->

## EmGroupMemberList 群成员列表

用户可以搜索群成员，滚动到底部时会加载更多。开启在线状态显示后，滚动到某位成员时才加载该成员的在线状态。点击成员右侧的 `⋮` 可以查看当前可用的操作，例如私聊、添加联系人、设为管理员或移除成员。可用操作取决于双方在群里的角色和好友关系。

<!-- @include: ../.vitepress/gen/group-member-list.md -->

### 插槽

- `member-menu`：接管成员行尾 `⋮` 操作菜单内容，作用域为 `{ member, actions, select, close }`：
  - `member`：当前成员（`UiGroupMember`）
  - `actions`：内置动作列表（`GroupMemberMoreAction[]`，元素含 `key` / `label` / `icon` / `danger`）
  - `select(key: string)`：触发指定内置动作（与点击内置菜单项一致）
  - `close()`：关闭菜单

### 实例方法

- `refresh()`：重新拉取成员列表
- `removeMember(userId)`：本地移除指定成员
- `setMemberRole(userId, role)`：本地更新成员角色

## EmGroupDetail 群详情卡片

群详情卡片，展示群头像、群名（群主可改名）、群 ID 与「发消息」胶囊按钮，底部为退出 / 解散群操作（含二次确认）。

<!-- @include: ../.vitepress/gen/group-detail.md -->

### 插槽

- `avatar`：接管群头像区，作用域 `{ groupId, avatar, displayName }`
- `header`：接管群名（含编辑）与群 ID 信息区，作用域 `{ groupId, displayName, isOwner, group }`
- `extra`：在头部与操作按钮之间插入自定义内容（如群介绍、成员数），作用域 `{ groupId, group }`
- `actions`：接管「发消息」胶囊按钮区，作用域 `{ groupId }`
- `footer`：接管退出 / 解散按钮区，作用域 `{ groupId, isOwner, group }`

## 相关链接

- [群组模块](./group-container)：群组列表容器 `EmGroupListContainer` 与在线演练场
