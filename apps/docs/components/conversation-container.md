# 会话模块

`EmConversationContainer` 显示当前用户的单聊和群聊会话。用户可以搜索、查看未读消息数、置顶会话或设为免打扰。选中会话后，由[聊天页](./chat-container)显示对应的聊天记录和输入区。

![会话列表、未读徽标与空聊天区](../guide/images/overview/conversation-main.png)

## 使用方式

组件以 `EmConversationContainer` 为名导出。容器依赖 `EmUIKitProvider` 提供 SDK 实例，需将两者组合使用：

```vue
<script setup lang="ts">
import { EmUIKitProvider } from '@easemob-community/uikit-im'

function onSelect() {
  // 切换到聊天页，例如把 conversation.id 写入路由
}
</script>

<template>
  <EmUIKitProvider
    app-key="your-app-key"
    :auto-init="true"
    enable-presence
  >
    <div style="height: 100vh; width: 320px;">
      <em-conversation-container
        title="消息"
        unread-mode="count"
        @conversation-select="onSelect"
      />
    </div>
  </EmUIKitProvider>
</template>
```

> 会话列表在 SDK 5.x 下由 WebSocket 自动同步：登录成功后会监听 `onConversationListSyncDidFinish` 并自动填充列表，无需手动拉取。

## 调整列表上的提示 {#会话列表提示}

| 想看到的效果 | 如何配置 |
| --- | --- |
| 在会话旁显示未读数量 | `unread-mode="count"`，默认显示数字 |
| 只提示有未读消息 | `unread-mode="dot"`，用红点代替数字 |
| 隐藏搜索框 | 传入 `:show-search="false"` |
| 单独隐藏会话头像旁的在线状态点 | 在会话列表组件传入 `:enable-presence="false"`。省略时跟随 [Provider 的设置](./provider#在线状态) |

## 会话操作

PC 端右键会话项、H5 端长按会话项，即可打开内置操作菜单，执行标记已读、置顶、免打扰或删除会话：

![会话置顶、免打扰与删除操作菜单](../guide/images/overview/conversation-actions.png)

## 会话列表项

`EmConversationItem` 是会话列表的基础展示单元，支持单聊 / 群聊、未读徽标、置顶、免打扰与红点模式：

<demo src="./demo/item.vue" title="会话列表项" desc="静态展示单聊、群聊置顶、免打扰与未读红点（dot）四种形态；实际业务中长按（H5）/ 右键（PC）可唤起操作菜单。" />

## API

<!-- @include: ../.vitepress/gen/conversation-container.md -->

## 插槽说明

- `header`：自定义头部内容（替代默认标题）
- `empty`：空列表状态，接收 `keyword` 等插槽属性
- `body`：列表顶部附加内容，可通过 `body-sticky` 固定
- `footer`：列表底部附加内容，可通过 `footer-sticky` 固定
- `tabs`：完全接管分栏 tab 栏渲染，作用域提供 `{ tabs, activeTab, selectTab }`（`ConversationTabsSlotScope`）
- `status-banner`：自定义连接/同步状态横幅，作用域提供当前横幅状态（`{ visible, type, loading, title, description, clickable }`）
- `item`：完全接管会话项渲染，作用域提供 `{ conversation, active, keyboardFocus, select, pin, mute, delete, read, customAction }`（`ConversationItemSlotScope`）；不传时默认渲染内置 `EmConversationItem`
- `header-menu`：完全接管 Header `+` 菜单区域（触发按钮 + 弹出层），作用域提供 `{ menuItems, open, close }`；不传时默认渲染内置菜单
- `new-chat` / `add-contact` / `create-group`：分别接管「新建会话 / 添加联系人 / 创建群组」弹窗渲染，作用域提供 `{ show, open, close }`；不传时默认渲染内置弹窗

## 会话项完全接管

会话列表支持 `#item` 插槽完全接管会话项渲染（与联系人/群组列表的 `#item` 惯例一致），作用域提供会话数据、选中/高亮态与内置动作句柄：

```vue
<template>
  <em-conversation-container>
    <template #item="{ conversation, active, keyboardFocus, select }">
      <div
        class="my-conv-item"
        :class="{ active }"
        @click="select"
      >
        <span>{{ conversation.name }}</span>
        <span v-if="conversation.unreadCount" class="badge">{{ conversation.unreadCount }}</span>
      </div>
    </template>
  </em-conversation-container>
</template>
```

## Header 菜单定制

Header `+` 菜单默认提供「新建会话 / 添加联系人 / 创建群组」三项，通过 `menu-items` prop 注入自定义项（`ConversationHeaderMenuItem[]`），或 `#header-menu` 插槽整体接管：

```vue
<script setup lang="ts">
import type { ConversationHeaderMenuItem } from '@easemob-community/uikit-im'

// 自定义菜单项：未提供 handler 的项点击触发 header-menu-action 事件
const menuItems: ConversationHeaderMenuItem[] = [
  { key: 'newChat', label: '新建会话', icon: 'bubble/rect/empty' },
  { key: 'joinGroup', label: '加入群组', icon: 'person/plus', handler: (key) => openMyJoinGroup() },
]
</script>

<template>
  <em-conversation-container :menu-items="menuItems" @header-menu-action="onHeaderMenuAction" />
</template>
```

- 不传 `menu-items`：使用内置三项
- 传空数组：隐藏菜单入口
- 自定义项命中内置 key（`newChat` / `addContact` / `createGroup`）且未提供 handler 时，仍走内置弹窗
- 传 `#header-menu` 插槽：整个菜单区域（触发按钮 + 弹出层）由业务方渲染，作用域提供 `{ menuItems, open, close }`

## 弹窗接管

接入方接自己的选人器 / 好友体系 / 企业通讯录时，可通过 `#new-chat` / `#add-contact` / `#create-group` 插槽分别接管三个弹窗：

```vue
<template>
  <em-conversation-container>
    <!-- 接管「新建会话」弹窗：点击 + 菜单的新建会话时打开业务自己的选人器 -->
    <template #new-chat="{ show, open, close }">
      <MyPicker v-model:show="show" @confirm="onPick">…</MyPicker>
    </template>
  </em-conversation-container>
</template>
```

作用域提供 `show`（当前是否显示）、`open`（打开）、`close`（关闭）三个句柄，业务可完全控制弹窗渲染与开关。

## 会话分栏

会话列表内置「全部 / 未读 / @我 / 单聊 / 群组」五种分栏 tab，按需展示会话。

### 半接管：通过 props 控制

把 `tabs` / `active-tab` 绑定到组件上，tab 栏渲染走内置样式：

```vue
<script setup lang="ts">
import { useConversationTabs } from '@easemob-community/uikit-im'

// 业务只有单聊/群聊，不区分更多类型
const { tabs, activeTab } = useConversationTabs({ tabs: ['single', 'group'] })
</script>

<template>
  <em-conversation-container v-model:active-tab="activeTab" :tabs="tabs" />
</template>
```

- `tabs` 为空数组时隐藏 tab 栏
- 顺序即渲染优先级，例如 `['group', 'single']` 会把群组排到前面
- `activeTab` 支持 `v-model:active-tab` 双向绑定，可在业务侧同步切换状态

### 完全接管：通过 #tabs 插槽自绘

传入 `#tabs` 插槽后，tab 栏完全由业务方渲染，作用域提供 `tabs` / `activeTab` / `selectTab`：

```vue
<template>
  <em-conversation-container
    v-model:active-tab="activeTab"
    :tabs="tabs"
  >
    <template #tabs="{ tabs: tabList, activeTab: current, selectTab }">
      <div class="my-tabs">
        <button
          v-for="tab in tabList"
          :key="tab"
          :class="{ active: tab === current }"
          @click="selectTab(tab)"
        >
          {{ tabLabel(tab) }}
        </button>
      </div>
    </template>
  </em-conversation-container>
</template>
```

### 类型与常量

- `ConversationTabKey`：`'all' | 'unread' | 'atMe' | 'single' | 'group'`
- `DEFAULT_CONVERSATION_TABS`：默认 tab 集合常量（顺序即渲染优先级）
- `ConversationTabsSlotScope`：`#tabs` 插槽作用域类型 `{ tabs, activeTab, selectTab }`
- `useConversationTabs(options)`：分栏状态 hook，返回 `{ tabs, activeTab, selectTab, isActive }`

## 状态横幅

断网、连接中或同步中时，搜索栏下方会展示内置状态横幅（默认开启，`show-status-banner` 可关闭），优先级从高到低为：**被踢下线 > 断网 > 连接中 > 会话同步 > 消息同步**：

- 被踢下线：error 样式，**不可点击重连**——账号被踢 / 失效是账号态终态（SDK 不再自动重连），点击不会触发 `reconnect` 事件；文案按被踢错误码差异化（`@easemob-community/uikit-sdk-contract` 的 `KICK_ERROR_CODE`）：
  - `206` 多端互踢：「当前账号已在其他设备登录」
  - `214` 设备超限：「登录设备数超过限制，当前设备已下线」
  - `216` 修改密码：「账号密码已修改，请重新登录」
  - 其他（如 `207` 注销 / `217` 被踢）：「当前账号已被迫下线，请重新登录」
- 断网：error 样式，可点击，点击触发 `reconnect` 事件，由业务方决定重连策略
- 连接中：warning 样式 + loading 图标（曾连接过则展示「重连中」）
- 会话/消息同步中：info 样式

需要自定义横幅时使用 `#status-banner` 插槽，接收当前状态（`visible` / `type` / `loading` / `title` / `description` / `clickable`）自行渲染；内置横幅基于 [StatusBanner 组件](./status-banner) 实现。

## 进阶

- 会话项右侧操作（置顶 / 免打扰 / 删除）通过长按（H5）或右键（PC）触发，菜单行为由组件内置。
- 草稿功能开启后，重新进入会话会自动恢复输入框内容。
- PC 复合消息模式在页面内保留图文/视频/文件及顺序，并在会话列表显示 `[图片]文字` 等有序摘要。
- `draftStorage=local/session` 在刷新页面后仍只恢复文本；本地 File、编辑器快照和附件摘要不跨刷新持久化。
