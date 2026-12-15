# H5 适配指南

在移动网页使用 Vue UIKit 时，可通过 Provider 的 `h5` 配置，让聊天页避开屏幕边缘和软键盘，并为触屏设备启用下拉刷新。下面先给一套常用设置，再说明每个选项会改变哪里。

| 移动端会话列表 | 移动端聊天页 |
| --- | --- |
| ![移动端会话列表](./images/h5/conversations.png) | ![移动端聊天页](./images/h5/chat.png) |

## 开启适配

```vue
<script setup lang="ts">
import { UIKitProvider } from '@easemob-community/uikit-im'
</script>

<template>
  <UIKitProvider
    :h5="{
      safeArea: true,
      keyboardAdapt: true,
      pullRefresh: 'auto',
    }"
  >
    <EmChatContainer />
  </UIKitProvider>
</template>
```

## 按界面效果选择设置 {#配置项}

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `safeArea` | `boolean` | `false` | 是否为刘海屏/灵动岛等设备启用安全区内边距。开启后顶部 header、底部 footer、popup 等会自动避开非安全区域。 |
| `keyboardAdapt` | `boolean` | `false` | 是否在软键盘弹起时把键盘高度同步给输入组件，并自动滚动消息列表到底部。 |
| `pullRefresh` | `boolean \| 'auto'` | `false` | 是否开启列表下拉刷新。`'auto'` 表示在触屏设备上自动开启。 |
| `fontScale` | `number` | `1` | 整体字号缩放系数（已由主题字号体系接管，建议使用 `theme.fontSize` 或 `setFontSize`） |

## 避开刘海和底部手势区 {#安全区}

安全区通过 CSS 变量 `--uikit-safe-*` 透传给组件。开启 `safeArea: true` 后，以下区域会自动增加内边距：

- `chat-container` 顶部与底部
- `chat` 页面 header
- `address-book-container` header / footer
- `popup` 底部弹出层
- `scroll-to-top` 按钮
- `conversation-list` header / footer

如果你的项目不需要安全区（例如纯 PC 网页），保持 `safeArea: false` 即可，组件会按 `0px` 处理。

## 键盘弹出时保持输入区可见 {#键盘适配}

开启 `keyboardAdapt: true` 后：

1. UIKit 统一监听 `window.visualViewport` 的 `resize` / `scroll`，得到真实可视高度与软键盘状态。
2. Provider 向子树提供 `--uikit-visible-height` 和 `--uikit-viewport-offset-top`；全屏宿主页面使用可视高度，原生底栏或键盘变化时不需要另行估算高度。
3. 输入区不再把 `keyboardHeight` 转成底部 padding；该值只用于表情/更多面板高度对齐。
4. 输入框获得焦点及键盘状态变化时，消息列表自动滚动到最底部，避免最新消息被遮挡。

```css
.full-screen-h5-page {
  height: 100vh;
  height: var(--uikit-visible-height, 100dvh);
}
```

> 不需要在业务组件里手动监听 `resize` 或 `visualViewport`。自定义全屏壳只需消费 Provider 提供的变量；UIKit 不会修改宿主的 `html`、`body` 或 `#app` 高度。

## 输入框模式

移动端（触屏设备）输入框**固定使用 H5 形态**（单行起步、随内容自动增高至最多 5 行 + 语音 + 表情 + 长按交互），不渲染 tiptap 富文本编辑器；此时配置 `mode: 'rich'` 会被忽略，控制台会输出一条 warn 提示（`[MessageInput] 移动端已强制使用 H5Input，mode=rich 配置被忽略`）。

> [!WARNING]
> 需要富文本 / 多行长文本编辑能力的场景请使用桌面端；若 H5 业务必须支持多行输入，可自行通过 `#message-input` 插槽接管输入区（见组件文档），或改用原生 `textarea` 方案。

## 输入区布局规范

H5 输入区布局遵循以下原则，避免键盘弹起时页面抖动或按钮被遮挡：

- **跟随可视底部**：全屏宿主容器跟随 `visualViewport.height`，输入区位于容器底部，不再通过键盘高度 padding 二次顶起。
- **工具栏一行展示**：语音、表情、更多、发送等操作按钮在一行内完成，不拆成多行；语音/表情/更多互斥切换（选中态唯一），有文本时「+」自动切换为 plane 发送图标按钮。
- **点击空白收起**：点击消息列表/聊天内容区空白处自动失焦输入框，收起软键盘与表情/更多面板。
- **表情/更多面板高度对齐键盘**：面板展开高度与当前键盘高度保持一致，切换时无跳变；表情网格在全宽面板内均匀铺满。
- **安全区只计算一次**：`safeArea: true` 时由聊天容器统一添加 `--uikit-safe-bottom`，输入区和面板不重复添加；键盘打开时不再保留该底部安全区。
- **避免输入框被键盘遮挡**：`chat.vue` 在键盘高度变化后二次调用 `scrollToBottom()`，确保最新消息可见。
- **iOS 自动缩放规避**：H5 输入框字体固定 `16px`，防止 focus 时 Safari 自动放大页面。

## 下拉刷新列表和加载更早消息 {#下拉刷新}

`pullRefresh: 'auto'` 会在触屏设备上为会话列表等可滚动区域启用下拉刷新；PC 环境下保持原有滚动行为。

消息列表使用「下拉加载」模式时，用户也可以点击顶部的「加载更早消息」。

- 列表顶部显示轻量文字按钮「加载更早消息」，加载中禁用并提示「加载中...」，失败时由「加载失败，点击重试」接管；同一时刻只展示一处加载反馈。
- `pullRefresh: false` 关闭下拉手势。仍可点击「加载更早消息」，适用于无法触发下拉手势的 WebView。
- 手势不要求按下瞬间列表已在顶部：容器到顶后继续下拉即可触发；加载完成后列表保持阅读锚点，不会跳回顶部。

## 长按交互

H5 下的长按菜单（消息长按、会话长按）已经统一封装在 `useLongPress` 中，内部处理了：

- touchmove 阈值：手指滑动超过阈值则取消长按，避免和页面滚动冲突。
- 长按时临时禁止 body 滚动，防止菜单弹出时页面跟随手指滑动。

业务层无需额外处理。

## H5 页面栈导航

移动端单栏栈式布局下，会话列表点击后需要跳转到聊天页。`EmConversationContainer` 提供 `conversation-click` 事件，在内部选中逻辑之前触发，便于业务做页面栈导航：

```vue
<EmConversationContainer
  @conversation-click="(cvs) => router.push(`/chat/${cvs.id}`)"
/>
```

## 断点系统

UIKit 采用移动端优先的断点定义，业务组件与 demo 共用同一套口径：

| 断点 | 宽度条件 | 用途 |
| --- | --- | --- |
| `sm` | `< 640px` | 小屏手机，单栏全屏布局 |
| `md` | `≥ 640px 且 < 768px` | 大屏手机 / 小屏平板，仍走单栏 |
| `lg` | `≥ 768px 且 < 1024px` | 平板竖屏 / 折叠屏展开，可启用双栏 |
| `xl` | `≥ 1024px 且 < 1280px` | 平板横屏 / 小尺寸桌面 |
| `2xl` | `≥ 1280px` | 桌面端，固定双栏布局 |

### 双栏布局规则

当视口宽度 `≥ 768px`（`lg` 及以上）时，建议将会话列表与聊天页并排展示：

- 左侧会话列表固定宽度 `320px`（可拖动或折叠），右侧聊天区自适应剩余宽度。
- 单群聊 UIKit 的容器组件本身不带响应式分栏，业务侧可用 `EmConversationContainer` + `EmChatContainer` 组合实现。
- 折叠屏展开态通常落入 `lg`/`xl` 区间，需监听 `resize` 并在折叠态（窄屏）切回单栏栈式导航。

## 手势映射表

移动端已统一封装的手势行为如下，业务侧无需自行实现：

| 手势 | 触发对象 | 行为 | 说明 |
| --- | --- | --- | --- |
| 长按 | 消息气泡 | 弹出 ActionSheet（回复 / 转发 / 多选 / 删除 / 撤回等） | `useLongPress` 统一处理，滚动阈值内触发 |
| 长按 | 会话列表项 | 弹出会话操作菜单（置顶 / 免打扰 / 删除） | 同 `useLongPress` |
| 单击 | 图片消息 | 进入 ImageViewer 全屏预览 | 桌面端同样支持 |
| 双指捏合 | ImageViewer 内图片 | 缩放查看 | 浏览器原生手势，ImageViewer 透传 |
| 单击 | ImageViewer 背景 | 关闭预览 | 与双指缩放不冲突 |
| 下拉 | 会话列表 | 刷新会话列表 | 触屏设备 `pullRefresh: 'auto'` 生效 |
| 下拉 | 消息列表 | 加载更早历史消息（分页） | 到顶后继续下拉即触发；`pullRefresh: false` 时改走顶部「加载更早消息」按钮 |
| 上滑 | 聊天消息列表 | 加载历史消息（分页） | 由 MessageList 内部滚动监听实现 |

> 大图手势缩放、bottom sheet 下滑关闭等能力已预留接入点，当前版本尚未完整实现，后续按优先级补齐。

## 横屏 / 折叠屏适配

- **横屏手机**：高度变窄，键盘弹起后可视区域极小。建议横屏时收起顶部 header 或改用全屏输入模式（业务侧按需）。
- **折叠屏展开态**：宽度常落入 `768px ~ 1024px`，按 `lg` 断点启用双栏；折叠态（外屏）宽度通常 `< 768px`，切回单栏。
- **安全区旋转**：`env(safe-area-inset-*)` 随设备方向自动更新，UIKit 的 `--uikit-safe-*` 变量会同步变化，无需业务处理。

## 注意事项

- H5 相关状态统一来自 `useUIKit().h5`，**不要**在业务组件里自己监听 `resize` / `visualViewport` / `keyboard` 事件。
- 安全区只通过 `--uikit-safe-*` CSS 变量传递，组件样式里不会直接写 `env(safe-area-inset-*)`。
- 如果你需要更细粒度的控制，可以直接读取 `useUIKit().h5`：

```ts
import { useUIKit } from '@easemob-community/uikit-im'

const { h5 } = useUIKit()

console.log(h5.isMobile.value)       // 当前是否移动端（width < 768）
console.log(h5.keyboardHeight.value) // 当前键盘高度
console.log(h5.safeAreaInsets.value) // { top, right, bottom, left }
```

## P2 预留能力

以下字段/变量已预留，当前版本未实现完整逻辑，但接口已稳定：

- 横屏响应式：`h5.viewport` 已包含 width/height，后续可扩展断点。
- 大图手势缩放、bottom sheet 下滑关闭：未实现，但组件预留了接入点。
