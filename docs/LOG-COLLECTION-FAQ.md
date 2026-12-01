# UIKit 日志收集与导出使用指南（客服 FAQ）

本文用于解答 `@easemob-community/uikit-im` 的日志配置、控制台输出、IndexedDB 持久化、导出与清理问题。

## 一句话结论

**控制台输出和 IndexedDB 落库是两条并行通道。`enabled` 只控制是否将新日志写入 IndexedDB，不是控制台开关；它默认就是 `true`。未配置 `logger` 时，UIKit 的 `info`、`warn`、`error` 日志仍会输出到控制台，也会写入 IndexedDB。**

## 截图问题的标准回复

### Q1：这里配置的日志是输出在控制台的吧？

不完全是。`logger` 主要用于配置 **IndexedDB 本地持久化**，但其中的 `uikitLevel` 也会同时控制 UIKit 日志的控制台输出级别。

- 控制台：用于开发时实时查看，刷新或关闭页面后不能作为历史日志导出。
- IndexedDB：用于保留日志，之后可通过 `exportPersistedLogs()` 导出 `.log` 文件，提供给技术支持排查。

### Q2：`enabled = true` 才进 IndexedDB，不设置就不会输出控制台？

两点都需要纠正：

1. `enabled` 默认就是 `true`，所以即使不设置，UIKit 日志也会按默认级别写入 IndexedDB。
2. 不设置 `enabled` 或将其设为 `false`，都不会关闭控制台输出。控制台级别由 `uikitLevel` 控制，默认是 `info`。

可直接回复用户：

> `enabled` 只控制 UIKit 日志是否继续写入 IndexedDB，默认值为 `true`，不影响控制台。未配置 `logger` 时，UIKit 的 `info` 及以上日志默认仍会显示在控制台并写入 IndexedDB；如果不需要本地持久化，可以显式设置 `enabled: false`。

## 两条日志通道的区别

| 项目 | 浏览器控制台 | IndexedDB 持久化日志 |
| --- | --- | --- |
| 默认行为 | 输出 UIKit `info` 及以上日志 | 保存 UIKit `info` 及以上日志 |
| 主要配置 | `uikitLevel` | `enabled`、`uikitLevel`、`sdkLevel`、`collectSdkLog`、保留策略 |
| 是否受 `enabled` 控制 | 否 | 是，只控制新增日志是否落库 |
| 如何查看 | 浏览器 DevTools 的 Console | 调用 `exportPersistedLogs()` 导出，或在 DevTools 中查看 IndexedDB |
| 主要用途 | 开发调试、实时观察 | 问题复现、保留现场、提交技术支持分析 |
| 是否自动上传 | 否 | 否 |

注意：通过 `EmUIKitProvider` 配置时，`uikitLevel` **同时**控制 UIKit 日志在控制台和 IndexedDB 中的最低级别。例如设为 `warn` 后，两边都只保留 `warn` 和 `error`。

## 默认配置与行为

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | 是否将新日志持久化到 IndexedDB；不影响控制台，也不清空已有日志 |
| `collectSdkLog` | `boolean` | `false` | 是否额外收集环信 SDK 日志；不是 UIKit 控制台开关 |
| `uikitLevel` | `'debug' \| 'info' \| 'warn' \| 'error'` | `'info'` | UIKit 控制台输出与 IndexedDB 落库的最低级别 |
| `sdkLevel` | `'debug' \| 'warn' \| 'error'` | `'warn'` | SDK 日志落库的最低级别，SDK 没有 `info` 级 |
| `maxEntries` | `number` | `5000` | 最大保留条数，超出后删除最旧日志 |
| `retentionDays` | `number` | `7` | 日志保留天数，过期日志在清理流程中删除 |

### 常见配置结果

| 配置方式 | UIKit 控制台 | IndexedDB 新日志 |
| --- | --- | --- |
| 完全不传 `logger` | `info`、`warn`、`error` | 默认保存 UIKit `info` 及以上日志，不额外收集 SDK 日志 |
| `enabled: false` | 仍按 `uikitLevel` 输出 | 不再写入；已有历史日志仍保留 |
| `uikitLevel: 'debug'` | UIKit `debug` 及以上 | UIKit `debug` 及以上 |
| `uikitLevel: 'warn'` | 仅 UIKit `warn`、`error` | 仅 UIKit `warn`、`error` |
| `collectSdkLog: true` | UIKit 行为不变 | `enabled: true` 时，按 `sdkLevel` 额外保存 SDK 日志 |

`collectSdkLog` 不应理解为 SDK 原生控制台输出的统一开关；不同 SDK 版本采用的日志捕获机制不同。排查完成后建议恢复生产配置，避免高频调试日志快速达到保留上限。

## 推荐配置

### 日常生产环境

以下值均为默认值，可以省略整个 `logger`；显式写出便于团队维护：

```vue
<EmUIKitProvider
  app-key="your-app-key"
  :logger="{
    enabled: true,
    collectSdkLog: false,
    uikitLevel: 'info',
    sdkLevel: 'warn',
    maxEntries: 5000,
    retentionDays: 7,
  }"
>
  <EmChatContainer />
</EmUIKitProvider>
```

### 临时排查问题

```vue
<EmUIKitProvider
  app-key="your-app-key"
  :logger="{
    enabled: true,
    collectSdkLog: true,
    uikitLevel: 'debug',
    sdkLevel: 'debug',
    maxEntries: 5000,
    retentionDays: 7,
  }"
>
  <EmChatContainer />
</EmUIKitProvider>
```

`debug` 可能包含心跳、同步队列等高频日志。建议只在复现期间临时开启，导出后恢复 `uikitLevel: 'info'`、`sdkLevel: 'warn'`；如不需要 SDK 日志，同时将 `collectSdkLog` 改回 `false`。

### 关闭本地持久化

```vue
<EmUIKitProvider
  app-key="your-app-key"
  :logger="{ enabled: false }"
>
  <EmChatContainer />
</EmUIKitProvider>
```

这只会停止新日志落库：

- 不会关闭 UIKit 控制台日志；
- 不会删除此前已经保存的日志；
- 如需清理历史日志，请另外调用 `clearPersistedLogs()`。

当前 `logger` 配置没有单独的“完全关闭控制台”开关，最低只能将 `uikitLevel` 调整为 `error`。

## 如何导出日志

`@easemob-community/uikit-im` 提供 `exportPersistedLogs()`。业务方可以将它接到“下载日志”按钮或调试面板中：

```ts
import { exportPersistedLogs } from '@easemob-community/uikit-im'

async function downloadLogs() {
  const count = await exportPersistedLogs()

  if (count === 0) {
    // 提示用户当前没有可导出的持久化日志
    return
  }

  // 浏览器会下载 easemob-uikit-im-logs-<时间戳>.log
}
```

返回值为本次导出的日志条数。导出的是当前浏览器、当前站点 IndexedDB 中已写入的日志，不是控制台内容的副本。

日志先进入内存缓冲，再批量写入 IndexedDB：通常在累计 20 条或约 2 秒时落库，页面隐藏或离开时也会触发写入。**复现结束后建议稍等约 2 秒再导出**，避免最后几条日志仍在缓冲中。

## 如何清空日志

```ts
import { clearPersistedLogs } from '@easemob-community/uikit-im'

async function clearLogs() {
  await clearPersistedLogs()
}
```

`clearPersistedLogs()` 会清空已持久化日志和当前内存缓冲。重新登录不等于清空日志；如果不用 API，也可以在浏览器 DevTools 中清除对应站点的数据。

## 如何在浏览器中直接查看

以 Chrome / Edge 为例：

1. 打开 DevTools，进入 **Application（应用）**。
2. 展开 **IndexedDB**。
3. 找到数据库 `easemob_uikit_logs`。
4. 打开对象仓库 `entries`，查看已落库的日志。

如果数据库或数据不存在，请依次检查：是否访问了正确的站点和账号环境、`enabled` 是否被关闭、日志是否低于收集级别、浏览器是否禁用或限制了 IndexedDB，以及日志是否仍在内存缓冲中。

## 导出文件格式

导出的 `.log` 为纯文本，每行基本格式如下：

```text
[2026-08-13 11:14:32.249] [INFO] [uikit:UIKit:ChatEvents] onMessage {…json}
```

各段依次为：本地时间、级别、来源与命名空间、消息、可选的附加参数。

- `uikit`：UIKit 自身日志。
- `sdk`：额外收集的环信 SDK 日志。
- 长参数可能经过截断或安全序列化，导出文件不一定包含完整原始对象。

## 常见问题 FAQ

### 1. 没有配置 `logger`，为什么控制台还有日志？

这是默认行为。UIKit 控制台默认最低级别为 `info`，与 `enabled` 无关。浏览器 DevTools 的日志级别过滤器也会影响最终可见内容。

### 2. 没有配置 `logger`，为什么 IndexedDB 里也有日志？

因为 `enabled` 默认是 `true`。如不需要本地持久化，请显式设置 `:logger="{ enabled: false }"`。

### 3. 设置了 `enabled: false`，为什么控制台还有日志？

`enabled` 只控制持久化，不控制控制台。调整 `uikitLevel` 才能改变 UIKit 控制台输出级别。

### 4. 为什么控制台看不到 `debug` 日志？

默认 `uikitLevel` 是 `info`，低于 `info` 的 `debug` 日志不会输出。临时将其改为 `debug`，并确认 DevTools 没有通过级别或文本过滤器隐藏日志。

### 5. 为什么导出的日志是空的？

常见原因包括：

- 当前站点从未产生符合级别的持久化日志；
- `enabled` 被设为 `false`，且没有历史日志；
- 日志被 `uikitLevel` / `sdkLevel` 过滤；
- 日志仍在内存缓冲中，尚未落库；
- IndexedDB 在当前浏览器环境中不可用；
- 日志已被清空、过期清理或因超过 `maxEntries` 被淘汰；
- 查看或导出的不是产生问题时的同一个浏览器站点环境。

### 6. 为什么关闭 `enabled` 后还能导出日志？

关闭只停止新增写入，不会删除历史日志。需要清理时调用 `clearPersistedLogs()`。

### 7. 修改日志级别后，之前的 `debug` 日志会补回来吗？

不会。低于当时收集级别的日志在写入前就被丢弃，之后调低级别只影响新产生的日志。

### 8. 为什么日志里没有 `sdk` 来源？

先确认 `enabled: true` 且 `collectSdkLog: true`。当前 SDK 日志捕获仅 websdk5 适配生效；webim4（SDK 4.x）下导出文件只有 UIKit 自身日志，这不是 `collectSdkLog` 配置失效。

### 9. 日志会自动上传到环信服务器吗？

不会。日志只保存在当前浏览器站点的 IndexedDB 中，只有用户主动导出并提供文件，或业务方自行实现上传逻辑时才会离开本机。

### 10. 直接把日志发给技术支持安全吗？

日志可能包含用户 ID、会话 ID、消息元数据、错误信息或业务传入的附加参数。外发前应由用户检查并按业务安全要求脱敏，不要默认认为所有 UIKit 日志都已完全脱敏。

## 推荐的问题复现与提交步骤

1. 调用 `clearPersistedLogs()` 清理旧日志，减少无关内容。
2. 临时将 `uikitLevel` 调为 `debug`；确需 SDK 日志时开启 `collectSdkLog`，按需调整 `sdkLevel`。
3. 用最短操作路径复现问题，并记录问题发生的大致时间、操作步骤、用户 ID / 会话 ID。
4. 复现结束后稍等约 2 秒，调用 `exportPersistedLogs()` 导出 `.log`。
5. 恢复生产日志配置，检查日志内容后连同复现步骤和时间点一起提供给技术支持。

排查时应以导出的 `.log` 文件为准，控制台截图只能作为辅助信息。
