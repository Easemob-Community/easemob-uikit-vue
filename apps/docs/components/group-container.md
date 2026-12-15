# 我的群组列表

`EmGroupListContainer` 显示当前用户已加入的群。用户可以搜索群名、按首字母浏览列表，也可以在选择模式中选一个或多个群。点击群组后要进入群聊还是打开群详情，由应用通过 `click` 事件决定。

## 使用方式

组件以 `EmGroupListContainer` 为名导出。需在 `EmUIKitProvider` 内使用：

```vue
<script setup lang="ts">
import { EmUIKitProvider } from '@easemob-community/uikit-im'

function onGroupClick() {
  // 跳转群详情或进入群聊
}
</script>

<template>
  <EmUIKitProvider
    app-key="your-app-key"
    :auto-init="true"
  >
    <div style="height: 100vh; width: 360px;">
      <em-group-list-container
        title="我的群组"
        group-by="alphabet"
        @click="onGroupClick"
      />
    </div>
  </EmUIKitProvider>
</template>
```

> Provider 默认开启群组功能（`enable-group`），组件会自动加载已加入的群。用 `group-by="alphabet"` 将群名按拼音首字母分组。

## 群组列表项

`EmGroupItem` 是群组列表的基础展示单元，支持成员数、副标题、头像形状与选择模式：

<demo src="./demo/item.vue" title="群组列表项" desc="静态展示成员数、副标题（最近消息 / 未读）、头像形状与 large 尺寸形态。" />

## API

<!-- @include: ../.vitepress/gen/group-container.md -->

## 插槽说明

- `header`：自定义头部内容
- `body` / `footer`：列表顶部 / 底部附加内容
- `loading` / `loading-more` / `no-more`：加载中 / 加载更多 / 没有更多状态
- `empty`：空列表状态
- `group-header`：分组标题自定义
- `item`：群组列表项自定义
- `search`：搜索框区域自定义

## 实例方法

- `scrollToGroup(key)`：滚动到指定分组

## 相关链接

- [群管理](./group-management)：群管理入口、禁言 / 黑白名单 / 共享文件 / 入群申请、群公告、群成员列表与群详情卡片
