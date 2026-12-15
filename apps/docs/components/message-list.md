# 消息列表 MessageList

消息列表显示聊天记录，包括各类消息气泡、发送者头像、发送时间和发送状态。聊天容器已内置消息列表，可以直接用 `config.messageList` 调整显示。自行搭建聊天页时，也可以单独使用 `EmMessageList`。

## 使用方式

组件以 `EmMessageList` 为名导出。需在 `EmUIKitProvider` 内使用（`useChat()` 依赖 Provider 上下文）：

```vue
<script setup lang="ts">
import { EmMessageList, EmUIKitProvider } from '@easemob-community/uikit-im'
</script>

<template>
  <EmUIKitProvider app-key="your-app-key" :auto-init="true">
    <div style="height: 600px; border: 1px solid #e5e7eb; border-radius: 8px;">
      <EmMessageList
        :config="{
          messageList: {
            showAvatar: true,
            showTime: 'hover',
            bubbleShape: 'round',
          },
        }"
      />
    </div>
  </EmUIKitProvider>
</template>
```

如果页面同时需要消息列表、输入区和消息操作菜单，可以直接使用[聊天容器](./chat-container)。下面的示例适合自行安排聊天页布局的场景，例如使用自定义输入区。

## 自定义消息列表 {#配置项速览}

使用聊天容器时，将下面的配置放在 `<EmChatContainer :config="chatConfig" />` 的 `chatConfig.messageList` 中。单独使用 `EmMessageList` 时，也通过 `:config` 传入同样的结构。

- [只隐藏自己的头像，或显示对方的在线状态](#头像与在线状态)
- [调整消息对齐、气泡和间距](#布局与气泡)
- [显示发送时间，或调整时间分隔线](#时间戳策略建议)
- [标记还没播放的语音](#语音播放提示)
- [隐藏已读提示，或调整发送状态的样式](#已读状态可见性)

### 头像与在线状态

默认显示双方的头像。将 `showSelfAvatar` 设为 `false` 可以只隐藏自己的头像。将 `showAvatar` 设为 `false` 会隐藏双方头像。用 `avatarSize` 设置头像尺寸，单位为像素。

默认隐藏消息头像旁的在线状态点。要在对方的头像旁显示状态点，将 `presence` 设为 `true`。同时需要显示头像、开启 Provider 的在线状态功能，并且 UIKit 已取得对方的状态数据。

```vue
<EmChatContainer
  :config="{ messageList: { showSelfAvatar: false, presence: true } }"
/>
```

[配置 Provider 的在线状态功能](./provider#在线状态)

### 布局与气泡

| 想看到的效果 | 如何配置 |
| --- | --- |
| 自己在右，对方在左 | `layout: 'conversation'`，默认布局 |
| 所有消息居左 | `layout: 'left'` |
| 气泡圆角更小 | `bubbleShape: 'square'`。想要更大的圆角，用 `'round'`。省略时使用主题设置 |
| 去掉对方气泡的底色 | `bubbleStyle: 'plain'`。默认 `'filled'`，保留底色 |
| 调整消息之间或列表四周的留白 | 分别设置 `messageGap`、`messagePadding`，单位为像素。省略时使用主题间距 |

### 标记还没播放的语音 {#语音播放提示}

默认情况下，当前会话实时收到对方的语音消息后，气泡旁会显示一个红点。点击播放后红点消失。重新加载的历史语音不显示红点。将 `voiceUnreadDot` 设为 `false` 可以关闭这个提示。

[查看消息列表完整配置](#config-messagelist)，包括历史加载、置顶横幅和消息搜索。

## 隐藏已读提示 {#已读状态可见性}

将 `messageStatus.showReadStatus` 设为 `false` 后，单聊隐藏已读标记和文字，群聊隐藏已读人数及详情入口，并关闭已经打开的已读详情。发送成功的消息统一显示为已发送，发送中和失败的提示照常显示。

```vue
<EmChatContainer
  :config="{ messageList: { messageStatus: { showReadStatus: false } } }"
/>
```

可以按登录用户的角色或当前群里的角色传入配置。UIKit 仍按原有设置收发已读回执。要开启群聊的已读统计，请参阅[查看群成员的已读情况](./chat-container#群已读回执)。

### 预览发送状态 {#单条气泡能力演练场}

在下面的演示中切换发送状态、图标位置和排列方式，也可以查看群聊已读人数的显示效果。

<demo src="./demo/playground/bubble.vue" title="消息气泡与发送状态" desc="切换发送中、已读或发送失败，观察图标和文字的位置。演示也包含引用卡片和多选操作。" />

[查看发送状态配置](#config-messagelist-messagestatus)

## 选择何时显示发送时间 {#时间戳策略建议}

| 想看到的效果 | 如何配置 |
| --- | --- |
| 在每条消息旁显示发送时间 | `showTime: 'always'`，也可以传 `true` |
| 鼠标移到消息上时显示 | `showTime: 'hover'`，适用于支持悬停的设备 |
| 隐藏气泡旁的发送时间 | `showTime: false`，默认值 |

列表中居中的时间分隔线由 `groupInterval` 单独控制，单位为毫秒。列表首条消息前会显示分隔线，相邻消息间隔超过设定值时会再显示一条。默认间隔为 5 分钟。

## API

<!-- @include: ../.vitepress/gen/message-list.md -->
