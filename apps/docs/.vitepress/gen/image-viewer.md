<!-- 由 scripts/gen-api-docs.mjs 自动生成，请勿手动编辑 -->
## ImageViewer API

### Props

| 属性                  | 类型                      | 默认值          | 说明                                                                                                                                                                                                                                                                                                                                                    |
| --- | --- | --- | --- |
| srcs                | `string[]`              | —            | 图片 URL 列表（多图相册）                                                                                                                                                                                                                                                                                                                                       |
| index               | `number`                | `0`          | 当前展示索引（v-model:index）                                                                                                                                                                                                                                                                                                                                 |
| show                | `boolean`               | `false`      | 是否显示（v-model:show 受控）                                                                                                                                                                                                                                                                                                                                 |
| showToolbar         | `boolean`               | `true`       | 是否显示工具栏（缩放/旋转/适应屏/下载）                                                                                                                                                                                                                                                                                                                                 |
| showNavigator       | `boolean`               | `true`       | 是否显示多图切换箭头与索引指示                                                                                                                                                                                                                                                                                                                                       |
| closeOnClickOverlay | `boolean`               | `true`       | 点击遮罩是否关闭                                                                                                                                                                                                                                                                                                                                              |
| downloadFilename    | `string`                | —            | 下载时使用的文件名，默认从当前图片 URL 提取 / Filename to use for downloads, defaults to the current image URL's basename.                                                                                                                                                                                                                                               |
| downloadBlocked     | `DownloadBlockedConfig` | `() => ({})` | 通用下载策略：handler 在所有环境前置执行，true 接管、false 回落；<br>mode 配置内置 guide/toast，environments 配置触发内置提示的环境（默认微信）。<br>/ Unified download strategy: handler runs before UIKit in every environment;<br>true takes over and false falls back. mode selects guide/toast and environments<br>selects where built-in blocked-download feedback is shown (default WeChat). |

### Events

| 事件名            | 参数                         | 说明                                                     |
| --- | --- | --- |
| `update:show`  | value: boolean             | 关闭预览时触发（点击遮罩/右上角关闭按钮/ESC），负载 false，供 v-model:show 双向同步 |
| `update:index` | value: number              | 当前图片索引变化时触发（打开/切换上下一张），负载为新索引，供 v-model:index 双向同步     |
| `close`        | —                          | 预览关闭完成时触发，与 update:show(false) 同时发出，供业务侧感知关闭           |
| `load`         | index: number              | 当前图片加载完成                                               |
| `load-error`   | index: number              | 当前图片加载失败（业务侧可据此做降级切换）                                  |
| `download`     | url: string, index: number | 下载动作触发（含业务 handler 接管），事件供业务感知                         |

### Slots

| 插槽名      | 说明 |
| --- | --- |
| `footer` | —  |
