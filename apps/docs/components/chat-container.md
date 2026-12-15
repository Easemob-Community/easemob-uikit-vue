# 聊天页

`EmChatContainer` 显示当前选中的单聊或群聊，提供消息列表、输入区和消息操作菜单。想改头像、气泡或发送时间，见[自定义消息列表](./message-list#配置项速览)。想按业务场景找配置，见[单聊与群聊功能指南](../guide/chat-features)。

![聊天页消息流与输入区](../guide/images/overview/chat-main.png)

## 使用方式

组件以 `EmChatContainer` 为名导出。需与 `EmConversationContainer` 配合 `EmUIKitProvider` 使用：

```vue
<script setup lang="ts">
import { EmUIKitProvider } from '@easemob-community/uikit-im'
</script>

<template>
  <EmUIKitProvider
    app-key="your-app-key"
    :auto-init="true"
  >
    <div style="display: flex; height: 100vh;">
      <div style="width: 320px; flex-shrink: 0;">
        <em-conversation-container />
      </div>
      <div style="flex: 1;">
        <em-chat-container />
      </div>
    </div>
  </EmUIKitProvider>
</template>
```

> 聊天容器会跟随 `useConversation()` 中的当前会话自动切换：点击左侧会话列表（`conversation-select`）后，聊天页即开始加载对应会话的消息。

## 群组 @提及与 @所有人

群聊的 @选择器默认将“所有人”置顶。指定单个或多个成员时发送 `ext.em_at_list: string[]`，并附加 `ext.em_at_mentions: [{ userId, name }]` 保存真实用户 ID 与展示名的映射；选择所有人时只发送 `ext.em_at_list: 'All'`。接收端兼容 `All`、`ALL`、`all` 三种写法。

```ts
import type { ChatConfig } from '@easemob-community/uikit-im'

const chatConfig: ChatConfig = {
  input: {
    mention: {
      // 大群可选：虚拟滚动 + 游标分页 + 可视成员资料补拉；默认 false 保持原列表
      virtual: true,
      all: {
        enabled: true, // 默认 true；false 时隐藏全员项
        label: '所有人', // 可自定义展示与插入文案，默认跟随 locale
      },
      contacts: [
        { userId: 'ops-bot', name: '运营助手' },
      ],
    },
  },
}
```

- **外部联系人**：`contacts` 与真实群成员合并，同 ID 时外部项优先，可用于补充机器人或业务联系人。
- **大群虚拟列表**：`virtual: true` 时启用可选虚拟滚动路径，成员按游标每页 50 人加载，昵称和头像仅在成员行进入可视区域后通过 `useUserInfo` 补拉；未配置或设为 `false` 时保持原有列表行为。滚动到末尾自动加载下一页，搜索期间不自动翻页，当前搜索范围仍为已加载成员，不代表全群搜索结果。
- **全员优先**：文本中同时存在全员与普通 mention 时，`em_at_list` 使用 `'All'`，不生成混合数组。
- **点击行为**：蓝色高亮用于标识 @提及；点击只触发 `textMessage.onMentionClick` 或 `at-me-click`，不内置“定位该用户最近发言”的跳转。查看资料、进入单聊等行为由业务回调决定；引用卡、置顶、搜索和 @我指示器的消息定位互不影响。
- **回调参数**：新消息按 `em_at_mentions` 的完整展示名做最长匹配并返回真实用户 ID，支持含空格昵称和尾随标点，未匹配的 @ 保持普通文本；旧消息只有一个 `em_at_list` ID 时安全回落到该 ID。旧多人消息缺少映射，或同一展示名对应多个 ID 时，无法可靠还原身份，保留展示名作为兼容值，不会猜测用户 ID。
- **全员回调**：`textMessage.onMentionClick` 与 `at-me-click` 在全员消息中收到 `'All'`。
- **动态权限**：`all.enabled` 可放入响应式 config，按当前会话或成员角色动态关闭。

插件或组件 ref 调用 `appendMention` 时，可用工厂创建特殊项；`MENTION_ALL` 可用于业务点击分支：

```ts
import { MENTION_ALL, createMentionAllContact } from '@easemob-community/uikit-im'

appendMention(createMentionAllContact('所有人'))
console.log(MENTION_ALL) // 'All'
```

## 复合消息（图文混排）

`multi_body` 把 2～20 个有序内容段作为一条消息发送。与 `combine` 的多条历史消息合并转发不同，复合消息只有一个消息 ID 和一套发送状态。

```ts
const chatConfig = {
  input: {
    mode: 'rich', // rich：inline 图文；simple：文字 + 底部附件区
    features: {
      multiBody: true,
    },
  },
}
```

- **PC rich**：图片、视频和文件都在光标处内联，可继续编辑前后文字；图片等比缩小，视频/文件显示附件卡片，发送顺序与文档顺序一致。
- **PC simple**：图片、视频和文件在文字下方的待发送区预览，可删除后继续编辑并一次发送。
- **复合草稿**：开启草稿后，simple/rich 在页面内切换会话会保留文字、图片、视频、文件、@提及及内容顺序；会话列表按顺序显示 `[图片]文字` 等摘要，只有附件时也会保留草稿。
- **发送判定**：单附件无文字仍发普通消息；文字 + 附件或两个及以上附件发一条 `multi_body`，最多 20 段。
- **H5**：不提供复合编辑/发送入口，附件仍分开发送；可接收展示复合消息并逐段下载附件。
- **其他分段**：语音、位置和 custom 可通过 `useChat().sendMultiBodyMessage` 发送，七类分段均可接收展示。
- **能力限制**：默认关闭，还需 adapter 上报 `multiBodyMessage !== false`；依赖 `easemob-websdk` 5.2.0 起的 SDK 能力，websdk4 完全不支持。复合消息不可编辑或翻译。

完整发送示例见 [`useMessageSend`](../api/composables/use-message-send)，单条渲染见 [MultiBodyMessage](./multi-body-message)。

## 顶部横幅显示控制

`messageList.pinnedBar.visible` 和 `messageList.groupAnnouncementBar.visible` 分别控制顶部置顶消息与群公告横幅，默认均为 `true`，可独立配置：

```vue
<EmChatContainer
  :config="{
    messageList: {
      pinnedBar: { visible: false },
      groupAnnouncementBar: { visible: false },
    },
  }"
/>
```

传入响应式配置即可在运行时动态切换：

```vue
<script setup lang="ts">
import { reactive } from 'vue'
import { EmChatContainer } from '@easemob-community/uikit-im'
import type { ChatConfig } from '@easemob-community/uikit-im'

const chatConfig = reactive<ChatConfig>({
  messageList: {
    pinnedBar: { visible: true },
    groupAnnouncementBar: { visible: true },
  },
})

function togglePinnedBar() {
  const config = chatConfig.messageList?.pinnedBar
  if (config)
    config.visible = !config.visible
}

function toggleGroupAnnouncementBar() {
  const config = chatConfig.messageList?.groupAnnouncementBar
  if (config)
    config.visible = !config.visible
}
</script>

<template>
  <button type="button" @click="togglePinnedBar">切换置顶消息横幅</button>
  <button type="button" @click="toggleGroupAnnouncementBar">切换群公告横幅</button>
  <EmChatContainer :config="chatConfig" />
</template>
```

这些开关仅控制顶部横幅：置顶/取消置顶操作仍由 `messageAction.enablePin` 控制；隐藏群公告横幅不会停止公告预拉，也不影响会话详情抽屉中的公告查看与编辑。

## PC simple 多行输入自适应

PC 端 `simple` 输入框默认从单行内容高度起步，随内容自动撑高整张输入卡片；textarea 达到 `maxHeight` 后停止增高并转为内部滚动。删除内容、发送清空或切换草稿后，高度会随当前内容重新计算，清空后回落到单行。

```ts
const chatConfig = {
  input: {
    mode: 'simple',
    autoGrow: true,
    maxHeight: 150,
  },
}
```

- **`autoGrow`**：默认 `true`；设为 `false` 可恢复固定 126px 卡片的旧行为。
- **`maxHeight`**：默认 `150`，仅限制 textarea 内容区高度，不包含工具栏、引用条、附件区和卡片边框。
- **手动调整**：拖拽或展开后优先使用手动高度，收起后恢复当前内容的自适应高度；普通输入增高不会触发展开状态。

## 退群后还能查看聊天记录吗？ {#群终态与历史查看}

退群、被移出或群解散后，UIKit 默认保留该会话和历史消息，并用一条提示替换输入区。用户仍可查看历史消息，也可通过原来的会话菜单或聊天详情删除会话。重新加入群后可以继续发送消息。

UIKit 按 `appKey` 和用户 ID 保存这项状态，刷新后会恢复；仅删除会话也会保留这项状态。进入只读状态后，UIKit 停止获取群详情、成员和公告，但仍可从服务端加载历史消息和历史发送者资料。

如果被移出群时没有收到通知，UIKit 可以在发送返回「不在群内」错误后切入只读状态。网络出错时，输入区按原方式处理发送失败。用户一直未发送时，UIKit 可能暂时无法发现这次变更。

### 删除好友后还能发消息吗？

删除好友后，单聊会话和历史消息仍保留。UIKit 默认允许非好友尝试发送；要在输入区提示先加好友，请在 Provider 开启[单聊发送校验好友关系](./provider#单聊发送校验好友关系-enablecontactrelationshipcheck)。

### 自定义无法发送时的提示

通过 `chatConfig.input.restriction` 修改提示文字。设为 `show: false` 后界面隐藏提示，发送限制仍然生效。`renderText` 返回空值时，UIKit 使用内置文案。

```ts
const chatConfig = {
  input: {
    restriction: {
      show: true,
      renderText: ({ conversationId, restriction }) => {
        if (restriction.kind === 'group' && restriction.status === 'removed')
          return '你已不在该群，可继续查看聊天记录'
        return undefined
      },
    },
  },
}
```

## H5 媒体选择与外部接管

H5 的相册、拍摄、视频、文件默认使用标准 `<input type="file">`，行为由当前浏览器或 WebView 决定：

| 入口 | 默认声明 | 默认行为 |
| --- | --- | --- |
| 相册 | `accept="image/*,video/*" multiple` | 多选图片和视频，按真实文件类型与选择顺序逐条发送，任一失败即中断 |
| 拍摄 | `accept="image/*" capture="environment"` | 优先调用后置相机拍照 |
| 视频 | `accept="video/*" capture="environment"` | 优先调用后置相机录像 |
| 文件 | 不限 `accept` | 选择通用文件 |

部分宿主 WebView 可能忽略 `accept` 或 `capture`，导致不同入口打开相同选择器。接入方可以按入口配置 `input.mediaPicker` 自行接管；UIKit 不识别平台，也不内置企业微信、飞书或其他平台 SDK。未配置的入口保持原生行为。

```ts
import type {
  ChatConfig,
  ChatMediaPickerContext,
  ChatMediaPickerResult,
} from '@easemob-community/uikit-im'

const chatConfig: ChatConfig = {
  input: {
    mediaPicker: {
      // 只接管视频入口，相册、拍摄、文件仍走系统默认选择器
      video: async (_context: ChatMediaPickerContext): Promise<ChatMediaPickerResult> => {
        // 在首个 await 前调用宿主选择 API，以保留用户激活。
        // chooseVideoFiles 由接入方实现，负责平台鉴权和临时文件读取。
        const files = await chooseVideoFiles()
        return files.map((file, index) => {
          if (file instanceof File)
            return file
          return new File([file], `video-${Date.now()}-${index}.mp4`, {
            type: file.type || 'video/mp4',
          })
        })
      },
    },
  },
}
```

`mediaPicker` 支持 `album`、`camera`、`video`、`file` 四个 key，handler 接收以下上下文：

```ts
interface ChatMediaPickerContext {
  source: 'album' | 'camera' | 'video' | 'file'
  accept: string
  multiple: boolean
  capture?: 'environment'
}
```

- **返回值**：支持 `File[] | FileList`；空数组或空 FileList 表示用户取消，不发送消息，也不再打开原生选择器。
- **异常**：handler 抛错或 Promise reject 时显示“选择失败，请重试”，不会异步回落原生选择器。平台取消请返回空集合，不要以 reject 表示取消。
- **用户激活**：是否接管在点击时同步决定。handler 会在点击调用栈中立即执行，应在首个 `await` 前调用宿主选择 API。
- **会话安全**：点击时绑定来源会话；等待返回期间切换会话或输入组件卸载后，本次结果会被丢弃，不会发送到切换后的会话。
- **文件转换**：平台返回的 localId、`ttfile://` 等临时路径不能直接作为 UIKit 上传结果；接入方需读取内容并转换成带可靠 `name`、`type` 的 File。
- **视频格式**：建议选择或生成接收端普遍可播放的 MP4（H.264/AAC）；UIKit 不做录制或转码。

## 业务扩展字段（resolveExt）

`config.hooks.resolveExt` 在内置引用、`@提及` 等扩展生成后执行，用于为文本、复合、图片、文件、视频、语音和表情消息追加业务字段。`beforeSend` 会收到包含最终 `ext` 的消息预览；`resolveExt` 抛错时阻止发送，避免缺少必需业务字段的消息上行。

```ts
const chatConfig: ChatConfig = {
  hooks: {
    resolveExt: ({ conversationId, conversationType, messageType }) => ({
      biz: {
        session: {
          id: 'session-123',
          scene: 'customer-service',
        },
        conversationId,
        conversationType,
        messageType,
      },
    }),
    beforeSend: (message) => {
      return Boolean(message.ext?.biz)
    },
  },
}
```

- **顶层合并**：业务字段与 UIKit 内置字段按顶层 key 合并；`msgQuote`、`em_at_list` 等内置字段最后写入，不能被同名业务字段覆盖。
- **嵌套透传**：业务字段可以是任意多级合法 JSON 对象或数组，UIKit 不做深合并或结构改写，接收方按自己的业务协议解析，例如 `ext.biz.session.id`。
- **发送范围**：该钩子作用于 `EmMessageInput` / `EmChatContainer` 的内置发送链路；直接调用 `useChat().sendTextMessage()` 时仍通过方法自身的 `ext` 参数传入。

## API

<!-- @include: ../.vitepress/gen/chat-container.md -->

### 容器级 Props（仅 `EmChatContainer`）

上表由 `EmChat` 模块生成；`EmChatContainer` 另提供容器外壳档位：

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| variant | `'compact' \| 'card'` | `'compact'` | 容器风格：`compact` 平铺无圆角（背景 `--uikit-chat-bg` 铺满，适合自行排版）；`card` 圆角卡片（圆角跟随 `--uikit-components-radius`，细边框 `--uikit-border-light`，灰底与间距由宿主布局提供），与 `EmConversationContainer` 的 `variant` 同口径 |

## 插槽说明

- `empty`：无会话时展示的空状态
- `loading`：全局加载状态
- `error`：错误边界，接收插槽属性 `{ error, retry }`
- `header` / `header-avatar` / `header-title` / `header-extra`：会话头部区域自定义
- `drawer`：整块接管聊天信息抽屉，作用域见下方「抽屉接管」
- `drawer-*`：部分接管 `ChatInfoDrawer` 内部区块，如 `#drawer-header`、`#drawer-members`、`#drawer-footer` 等，作用域见下方「抽屉接管」
- `message-*`：消息类型级插槽，如 `#message-txt`、`#message-footer-txt`，可自定义各类消息的渲染
- `toolbar-extra` / `input-panel`：输入区扩展（AI 助手入口、快捷回复面板等，作用域见 `useChatPlugin`）
- `message-action-extra`：消息操作菜单底部扩展
- `message-action-menu`：完全接管消息操作菜单内容（PC 右键 Popup 与 H5 长按 ActionSheet 双端生效），作用域提供 `{ message, actions, select, close }`（见下方「消息操作菜单接管」）
- `user-card` / `group-card`：分别接管用户 / 群名片弹窗渲染，作用域提供 `{ show, open, close, userId/groupId }`（见下方「弹窗接管」）
- `invite-member`：接管入群邀请弹窗渲染，作用域提供 `{ show, groupId, existingMemberIds, open, close }`
- `forward`：接管转发弹窗渲染，作用域提供 `{ show, messages, mode, open, close }`；`open(messages, mode?)` 需传入待转发的消息数组（单条默认逐条转发，多条默认合并转发）
- `message-search`：接管消息搜索弹窗渲染，作用域提供 `{ show, config, locate, open, close }`
- `multi-select-bar`：接管多选操作栏渲染，作用域提供 `{ visible, selectedMessages, totalMessages, selectAll, deselectAll, forwardOneByOne, forwardCombine, delete, close }`
- `watermark`：水印覆盖层，铺满聊天内容区（header / 通知条 / 消息列表，不含输入框与多选操作栏；无会话空状态不渲染），`pointer-events: none` 不响应交互，作用域提供 `{ conversation }`；内容由用户注入（文字平铺 / canvas / 图片均可）

水印注入示例（UIKit 只提供铺满、穿透的覆盖层壳，平铺与样式由业务实现）：

```vue
<EmChatContainer>
  <template #watermark="{ conversation }">
    <div class="my-watermark">
      {{ userName }} {{ conversation?.conversationId }}
    </div>
  </template>
</EmChatContainer>

<style>
.my-watermark {
  width: 100%;
  height: 100%;
  /* 业务自行实现平铺：repeating background / canvas / flex 平铺均可 */
  opacity: 0.08;
}
</style>
```

## 消息操作菜单接管

![消息引用、复制、转发与撤回操作菜单](../guide/images/overview/chat-actions.png)

消息右键（PC）/ 长按（H5）菜单默认由内置动作集合（引用/复制/转发/多选/翻译/置顶/撤回/编辑/删除等）按消息类型裁剪生成。通过 `#message-action-menu` 插槽可完全接管菜单内容——例如插入自定义主菜单项（举报/收藏/业务菜单）或整体改分组/顺序：

```vue
<template>
  <em-chat-container>
    <!-- actions：内置动作列表；select：触发内置动作（含关闭菜单）；close：关闭菜单 -->
    <template #message-action-menu="{ message, actions, select, close }">
      <div class="my-action-menu">
        <button v-for="action in actions" :key="action.type" @click="select(action.type, action)">
          {{ action.label }}
        </button>
        <button @click="report(message)">举报</button>
      </div>
    </template>
  </em-chat-container>
</template>
```

- `select(actionType, action?)`：触发内置动作（内部自动关闭菜单并执行引用/转发/置顶等逻辑）
- `close()`：关闭菜单
- 插槽提供时，PC Popup 与 H5 ActionSheet 双端均接管；H5 端默认 actions 列表自动隐藏

> H5 长按弹出的 ActionSheet 面板默认把高频操作（引用/复制/转发/下载）收拢为顶部图标网格区，其余操作保持整行列表；面板带 drag handle，可在半屏（50dvh）与展开（78dvh）两档间拖拽或轻点切换，展开后列表区纵向滚动。高频集合可通过 `config.messageAction.gridActionTypes` 自定义（传 `[]` 关闭网格分区），PC 右键菜单不受网格分区影响。

## 下载接管与受限环境

`config.messageAction.downloadBlocked` 统一配置文件、视频、图片预览及文件操作菜单的下载策略。`handler` 在所有环境下先于浏览器下载执行，返回 `true` 表示业务已接管，返回 `false` 表示继续 UIKit 默认链路，支持同步或异步函数。

App WebView 可在 handler 中调用原生保存能力：

```ts
const chatConfig: ChatConfig = {
  messageAction: {
    downloadBlocked: {
      mode: 'guide',
      environments: ['wechat', 'wecom', 'ios', 'android'],
      handler: async ({ url, filename }) => {
        const appBridge = (window as any).AppBridge
        if (!appBridge?.saveFile)
          return false

        await appBridge.saveFile({ url, filename })
        return true
      },
    },
  },
}
```

- `handler`：原生保存成功后返回 `true`，不会再执行 `fetch`、`window.open` 或锚点下载，也不显示 UIKit 成功提示；保存失败应抛错，UIKit 显示下载失败且不会自动重试浏览器下载。
- `mode`：内置提示方式，`'guide'`（默认）为浏览器打开引导，`'toast'` 为轻提示。
- `environments`：阻止浏览器下载并进入内置提示的环境，默认 `['wechat']`。可选 `'wechat' | 'wecom' | 'ios' | 'android' | 'pc' | 'mobile'`，传 `[]` 表示不主动拦截任何环境。
- 自定义 App 宿主可传 matcher，例如 `environments: () => Boolean((window as any).AppBridge)`；优先检测原生桥能力，无需依赖 UIKit 内置 UA 名单。

### 旧 beta 配置迁移

`downloadBlocked` 已统一为对象形式，不再支持字符串或直接函数配置：`'guide'` 改为 `{ mode: 'guide' }`，`'toast'` 改为 `{ mode: 'toast' }`，直接函数改为 `{ handler: fn }`。

handler 必须显式返回 `true` 或 `false`，不再支持 `void`。同时，handler 从“仅微信拦截后执行”变为“所有环境下前置执行”；如果原逻辑只适用于微信，需要保留环境判断：

```ts
downloadBlocked: {
  handler: ({ url, env }) => {
    if (!env.isWechat)
      return false
    openCustomGuide(url)
    return true
  },
}
```

底层 `downloadFile()` 未传 `blockedEnvironments` 时仍保持原微信默认行为，无需迁移。

## 用户名片操作显隐

通过 `config.userCard` 可单独控制内置用户名片中的备注、删除、拉黑与加好友入口，无需使用 `#user-card` 插槽重写弹窗。以下配置让好友名片只保留「发消息」，并隐藏群聊陌生人名片中的「加好友」：

```ts
const chatConfig: ChatConfig = {
  userCard: {
    showAlias: false,
    showDeleteAction: false,
    showBlockAction: false,
    showAddContactAction: false,
  },
}
```

```vue
<EmChatContainer :config="chatConfig" />
```

四项均默认 `true`，不改变既有 UI。`showBlockAction` 同时控制「拉黑」和「取消拉黑」；`showAddContactAction` 对所有陌生人名片生效，包括从群聊成员打开的名片。局部开关只控制入口显隐，仍受 Provider 全局 `enableContact` / `enableBlocklist` 约束，局部 `true` 不能重新开启全局已关闭的能力。

内置「发消息」及进入对应单聊的逻辑保持不变。只有需要完全替换名片 UI 时，才需要使用下方的 `#user-card` 接管。

## 弹窗接管

聊天页内置的名片、邀请、转发、搜索、多选栏等子界面均支持接管（默认内容 = 内置实现，不传插槽行为不变）：

```vue
<template>
  <em-chat-container>
    <!-- 名片弹窗：点头像/右键头像时打开资料卡，关闭时通过 close 同步容器状态 -->
    <template #user-card="{ show, userId, anchor, close }">
      <em-user-card-modal
        :show="show"
        :user-id="userId"
        :anchor="anchor"
        @update:show="value => !value && close()"
        @send-message="onSend"
        @close="onUserCardClose"
      />
    </template>
    <!-- 多选栏：自定义多选底部操作 -->
    <template #multi-select-bar="{ visible, selectedMessages, forwardOneByOne, delete, close }">
      <div v-if="visible" class="my-select-bar">
        <span>已选 {{ selectedMessages.length }} 条</span>
        <button @click="forwardOneByOne">转发</button>
        <button @click="delete(selectedMessages)">删除</button>
        <button @click="close">取消</button>
      </div>
    </template>
    <!-- 转发弹窗：open(messages, mode?) 必须传入消息数组 -->
    <template #forward="{ show, messages, mode, open, close }">
      <MyForwardModal v-if="show" :messages="messages" :mode="mode" @forward="open($event.messages, $event.mode); close()" @cancel="close" />
    </template>
  </em-chat-container>
</template>
```

`#user-card` 接管后，自定义弹窗关闭时需要调用作用域中的 `close()` 同步容器内部状态。上面示例中，H5 点击遮罩或按 ESC 会触发 `EmUserCardModal` 的 `update:show(false)`，从而调用 `close()`；`close` 事件则用于业务侧感知关闭。

### 入群邀请弹窗独立使用 `EmInviteMemberModal`

`#invite-member` 插槽的默认内容即内置的 `EmInviteMemberModal`（已导出）。若需在容器外自行触发邀请（如群管理页），可独立引用：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { EmInviteMemberModal, useGroup } from '@easemob-community/uikit-im'

const show = ref(false)
const groupId = 'your-group-id'
const { inviteUsersToGroup } = useGroup()

async function onInvited(userIds: string[]) {
  await inviteUsersToGroup(groupId, userIds)
  show.value = false
}
</script>

<template>
  <EmInviteMemberModal v-model:show="show" :group-id="groupId" :existing-member-ids="[]" @invited="onInvited" />
</template>
```

<!-- @include: ../.vitepress/gen/invite-member-modal.md -->

> `invited` 在确认邀请时触发（负载 `userIds: string[]`），实际入群调用由业务侧完成（如 `useGroup().inviteUsersToGroup`）。

## 抽屉展示模式

通过 `config.drawer` 控制聊天信息抽屉的展示方式：

```vue
<EmChatContainer :config="{ drawer: { mode: 'push', width: 320 } }" />
```

| 配置项         | 类型                    | 默认值    | 说明                                                                                       |
| -------------- | ----------------------- | --------- | ------------------------------------------------------------------------------------------ |
| `drawer.mode`  | `'overlay' \| 'push'`   | `'push'`  | `push` 占位挤压聊天区，抽屉为与聊天区平级的独立平面区域（带动画）；`overlay` 完全遮挡聊天区 |
| `drawer.width` | `number`                | `320`     | 抽屉宽度（px），两种模式均生效                                                             |

说明：

- `push` 模式下抽屉圆角跟随 `--uikit-components-radius`（与 ChatContainer 边角一致），与主区间隔 `--uikit-container-gap` 透出宿主底色；抽屉整页背景与聊天容器统一为 `--uikit-chat-bg`（header/body/各 section 均拉平，无分层色块）；此模式无遮罩、点击外部不关闭，`offsetTop` 语义失效（抽屉全高）。
- 移动端（viewport < 768px）两种模式一律回落为满铺全屏（盖住 header、圆角归零、返回箭头替代关闭按钮），呈独立页面观感。
- 自绘壳 `EmChatDrawer` 同样支持 `mode` / `fullscreen` props（见下方抽屉接管）。

## 抽屉接管

`EmChatContainer` / `EmChat` 提供三种抽屉接管能力，满足从「整体替换」到「局部定制」的不同需求。

### 1. 整块接管 `#drawer`

完全替换默认的聊天信息抽屉，自己控制开合与内容。常用于需要自绘资料卡/业务信息的场景。

```vue
<script setup lang="ts">
import { EmChatContainer, EmChatDrawer } from '@easemob-community/uikit-im'
</script>

<template>
  <EmChatContainer>
    <template #drawer="{ conversation, isGroup, show, close, offsetTop }">
      <EmChatDrawer :show="show" :overlay="false" :offset-top="offsetTop" @update:show="close">
        <div style="padding: 16px;">
          <h3>{{ conversation?.name }}</h3>
          <p>{{ isGroup ? '群聊' : '单聊' }} ID: {{ conversation?.id }}</p>
          <button @click="close">
            关闭
          </button>
        </div>
      </EmChatDrawer>
    </template>
  </EmChatContainer>
</template>
```

**作用域：**

| 属性           | 类型                                  | 说明                                |
| -------------- | ------------------------------------- | ----------------------------------- |
| `conversation` | `UiConversation \| null \| undefined` | 当前会话                            |
| `isGroup`      | `boolean`                             | 是否群聊                            |
| `show`         | `boolean`                             | 抽屉是否打开                        |
| `open`         | `() => void`                          | 打开抽屉                            |
| `close`        | `() => void`                          | 关闭抽屉                            |
| `offsetTop`    | `number`                              | 抽屉顶部偏移（header 实际高度，px；push/全屏模式忽略） |
| `mode`         | `'overlay' \| 'push'`                 | 抽屉展示模式（来自 `config.drawer.mode`）              |
| `fullscreen`   | `boolean`                             | 是否全屏模式（移动端窄屏自动为 true）                  |

### 2. 部分接管 `drawer-*`

只重写抽屉内单个区块（如成员列表、群管理、footer），其余保持默认。

```vue
<EmChatContainer>
  <template #drawer-footer="{ conversation, isGroup, close }">
    <div style="padding: 16px;">
      <button @click="close">返回聊天</button>
    </div>
  </template>
</EmChatContainer>
```

可用 section 插槽：

| 插槽名                 | 覆盖区块                    | 显示条件               |
| ---------------------- | --------------------------- | ---------------------- |
| `drawer-header`        | 标题栏（返回/关闭）         | 一级页（非成员列表等二级页） |
| `drawer-members`       | 群成员九宫格 + 查看全部     | 仅群聊                 |
| `drawer-settings`      | 消息搜索/免打扰/置顶/群文件等设置行  | 恒显示                 |
| `drawer-actions`       | 通用操作接管位（默认无内容；群聊清空/删除已移至 footer 胶囊按钮组） | 恒显示 |
| `drawer-member-detail` | 群成员列表二级页            | 二级页打开时           |
| `drawer-footer`        | 清空聊天记录/删除会话（单群一致，胶囊按钮组） | 一级页 |

> 说明：2.2.0 曾声明的 `drawer-profile` / `drawer-remark` / `drawer-announcement` / `drawer-admin-actions` / `drawer-management` 区块已合并进默认 UI（群资料卡、公告、群主/管理员操作、群管理入口均不再单独暴露插槽），实际可接管区块以上表为准。

Section 插槽统一作用域：

| 属性            | 类型                                  | 说明                        |
| --------------- | ------------------------------------- | --------------------------- |
| `conversation`  | `UiConversation \| null \| undefined` | 当前会话                    |
| `isGroup`       | `boolean`                             | 是否群聊                    |
| `groupId`       | `string`                              | 群 ID（非群聊时为空字符串） |
| `group`         | `UiGroup \| undefined`                | 当前群信息                  |
| `members`       | `UiGroupMember[]`                     | 群成员列表                  |
| `memberCount`   | `number`                              | 群成员数                    |
| `currentUserId` | `string`                              | 当前登录用户 ID             |
| `isOwner`       | `boolean`                             | 当前用户是否为群主          |
| `isAdmin`       | `boolean`                             | 当前用户是否为管理员        |
| `canAddMember`  | `boolean`                             | 当前用户是否可添加成员      |
| `loadingGroup`  | `boolean`                             | 群信息加载中                |
| `activePage`    | `'members' \| 'member-search' \| 'files' \| null` | 当前激活的二级页（`null` 为一级页） |
| `closeMemberList` | `() => void`                        | 关闭当前二级页（返回一级页） |
| `close`         | `() => void`                          | 关闭抽屉                    |

### 3. 自绘壳 `EmChatDrawer`

若只想使用通用抽屉壳（overlay / 偏移 / header/body/footer 插槽），可直接引入 `EmChatDrawer`：

```vue
<script setup lang="ts">
import { EmChatDrawer } from '@easemob-community/uikit-im'
</script>

<template>
  <EmChatDrawer :show="true" :overlay="true" :width="360" :offset-top="56">
    <template #header>
      自定义标题
    </template>
    <div>自定义内容</div>
    <template #footer>
      自定义底部
    </template>
  </EmChatDrawer>
</template>
```

> 注意：section 插槽被接管后，对应内置交互不再触发（如接管 `drawer-members` 后，成员事件需由用户自行处理）。

### 4. 独立使用 `EmChatInfoDrawer`

不需要接管容器插槽、想在自己的布局里直接挂载完整聊天信息抽屉时，可单独引入 `EmChatInfoDrawer`（依赖 `EmUIKitProvider` 上下文，会话 / 群 / 用户资料数据均走 store）：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { EmChatInfoDrawer, useConversation } from '@easemob-community/uikit-im'

const show = ref(false)
const { currentConversation } = useConversation()
</script>

<template>
  <EmChatInfoDrawer
    v-model:show="show"
    :conversation="currentConversation"
    :is-group="currentConversation?.type === 'groupChat'"
    mode="overlay"
    :width="360"
    @leave-group="onLeaveGroup"
  />
</template>
```

**Props（`ChatInfoDrawerProps` 全量）：**

<!-- @include: ../.vitepress/gen/chat-info-drawer.md -->

> 七项 deprecated props：`groupManagementDisplayMode` / `showMuteAll` / `showMuteList` / `showBlocklist` / `showAllowlist` / `showSharedFiles` / `showJoinRequests` 已废弃（源码标注 `@deprecated`），默认 UI 不再消费，仅为兼容保留。

**Events 说明：** `clear-history`（清空聊天记录，含删除会话漫游选项）/ `block-changed`（单聊拉黑状态变更，默认 UI 无入口，供 `drawer-actions` 接管使用）/ `search-message`（打开消息搜索，需宿主接管搜索弹窗）；其余成员操作类（`chat-member` / `remove-member` / `set-admin` / `remove-admin`）与群管理类（`leave-group` / `destroy-group` / `add-member` / `group-operation` / `create-group`）事件负载见上表。

## 查看群成员的已读情况 {#群已读回执}

在 `EmChatContainer` 的 `config` 中传入 `{ groupReadReceipt: { enabled: true } }`。开启后，点击自己发出的群消息旁的已读入口，可以查看已读和未读的成员。

群已读回执默认关闭。`maxGroupSize` 默认是 200，人数超过上限的群不发送已读回执。只想隐藏界面上的已读人数和入口时，使用[消息列表的已读显示设置](./message-list#已读状态可见性)。

如需在业务页面独立展示已读详情（如自建的消息统计页），可直接引用已导出的 `EmGroupReadReceiptModal`：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { EmGroupReadReceiptModal } from '@easemob-community/uikit-im'

const show = ref(false)
const readList = ref(['userA', 'userB'])
const unreadList = ref(['userC'])
</script>

<template>
  <EmGroupReadReceiptModal v-model:show="show" :read-list="readList" :unread-list="unreadList" />
</template>
```

<!-- @include: ../.vitepress/gen/group-read-receipt-modal.md -->

## 流式消息（AI）

内核已内置流式消息（Stream Message）的**数据链路与纯文本流式状态**，开箱即用：

- `onStreamMessage` 分片按 `msgServerId` 合并到同一条气泡，`body.content` 以 `fullText` 幂等覆盖，不产生新气泡；
- `customType='text'`（或缺省）：传输中尾部打字机光标、完成态收敛、异常态提示；
- 流式内容增长时消息列表自动跟随滚动（仅位于底部时）。

`customType='markdown'` 等富格式流式内容由插件通过 `#message-txt` 插槽接管渲染（内核无感，不引入 markdown 依赖）：

```vue
<em-chat-container :config="chatConfig">
  <template #message-txt="{ message }">
    <MyMarkdownMessage :message="message" />
  </template>
</em-chat-container>
```

完整的插件气泡参考实现与 AI 接入三模式（Mock / 直连 / 业务代理）见 [AI 流式消息](../guide/ai-stream-message)。

## 实例方法

- `setText(text)`：设置输入框内容
- `getText()`：读取输入框当前内容

## 进阶

- 消息列表为虚拟滚动，长会话列表性能有保障；切换会话自动重置滚动位置与多选状态。
- 引用、翻译、语音转文字、消息定位（搜索跳转）等能力由 `useChat()` 等组合式函数暴露，可在业务代码中直接调用。
- 可以在[消息列表](./message-list#配置项速览)查看布局、头像和发送时间的配置，也可以在[发送状态演示](./message-list#单条气泡能力演练场)中切换状态及其显示方式。

## 插件机制

`EmChatContainer` 提供了**插槽 + `useChatPlugin()`** 组合的插件体系，允许开发者在聊天输入区、消息列表区中注入自定义 UI 与交互逻辑，扩展出新的消息类型或功能面板。Demo 工程中的「快捷回复面板」与「用户名片发送」就是基于这套体系实现的。

### 扩展点概览

```
┌─ EmChatContainer ────────────────────────────────────────────────┐
│  ┌─ header 区域 ──────────────────────────────────────────────┐  │
│  │  #header / #header-avatar / #header-title / #header-extra  │  │
│  └────────────────────────────────────────────────────────────┘  │
│  ┌─ 消息列表 ─────────────────────────────────────────────────┐  │
│  │  #message-*（类型级插槽，如 #message-custom）               │  │
│  └────────────────────────────────────────────────────────────┘  │
│  ┌─ 消息输入区 ───────────────────────────────────────────────┐  │
│  │  #toolbar-extra ─→ 扩展工具栏按钮（如快捷回复、名片入口）   │  │
│  │  #input-panel   ─→ 自定义面板（如快捷回复面板）             │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

### useChatPlugin()

`useChatPlugin()` 是插件组件与 UIKit 聊天的桥梁。在 `EmChatContainer` 的插槽内调用它即可获取当前会话上下文、消息发送能力与输入框操作方法。

| 属性 / 方法                | 类型                                           | 说明                           |
| -------------------------- | ---------------------------------------------- | ------------------------------ |
| `currentConversation`      | `ComputedRef<UiConversation \| null>`          | 当前正在聊天的会话对象         |
| `currentUserId`            | `ComputedRef<string \| null>`                  | 当前登录用户 ID                |
| `send.sendTextMessage`     | `(text, ext?) => Promise<any>`                 | 发送文本消息                   |
| `send.sendCustomMessage`   | `(event, params?, ext?) => Promise<any>`       | 发送自定义消息（核心扩展能力） |
| `send.sendImageMessage`    | `(data: File \| string, ext?) => Promise<any>` | 发送图片消息                   |
| `send.sendFileMessage`     | `(file: File, ext?) => Promise<any>`           | 发送文件消息                   |
| `send.sendAudioMessage`    | `(file, duration, ext?) => Promise<any>`       | 发送语音消息                   |
| `send.sendVideoMessage`    | `(file, duration, ext?) => Promise<any>`       | 发送视频消息                   |
| `send.sendLocationMessage` | `(body, ext?) => Promise<any>`                 | 发送位置消息                   |
| `getUserDisplayName`       | `(userId: string) => string`                   | 解析用户展示名称               |
| `getUserAvatar`            | `(userId: string) => string \| undefined`      | 获取用户头像 URL               |
| `setText`                  | `(text: string) => void`                       | 设置输入框文本                 |
| `getText`                  | `() => string`                                 | 读取输入框当前文本             |
| `focus`                    | `() => void`                                   | 聚焦输入框                     |

```ts
import { useChatPlugin } from '@easemob-community/uikit-im'

const { currentConversation, send, setText } = useChatPlugin()
```

### 插槽 API

#### #toolbar-extra

在输入框工具栏中追加自定义按钮。适用于快捷回复入口、名片发送入口等触发器。

**插槽 Props：**

| 属性          | 类型         | 说明                                      |
| ------------- | ------------ | ----------------------------------------- |
| `togglePanel` | `() => void` | 切换自定义面板（#input-panel）的展开/收起 |
| `showPanel`   | `boolean`    | 当前面板是否展开                          |
| `closePanel`  | `() => void` | 关闭自定义面板                            |

#### #input-panel

在输入框下方渲染自定义面板。面板由 `#toolbar-extra` 中的按钮触发（调用 `togglePanel`），也可通过组件内部逻辑控制。

**插槽 Props：**

| 属性         | 类型         | 说明         |
| ------------ | ------------ | ------------ |
| `showPanel`  | `boolean`    | 面板是否可见 |
| `closePanel` | `() => void` | 关闭面板     |

#### #message-custom

自定义消息类型的渲染映射。当消息列表中遇到 `type === 'custom'` 的消息时，UIKIT 会将渲染委托给此插槽，开发者可在此根据 `body.event` 将不同类型的自定义消息映射到不同的展示组件。

**插槽 Props：**

| 属性      | 类型        | 说明                                                        |
| --------- | ----------- | ----------------------------------------------------------- |
| `message` | `UiMessage` | 当前自定义消息对象（`message.body` 为 `CustomMessageBody`） |

### 完整示例：快捷回复面板

以下示例展示了如何利用 `#toolbar-extra` + `#input-panel` 实现一个客服常用的快捷回复面板。

**Step 1 — 在 chat-container 上注册 slot：**

```vue
<script setup lang="ts">
import { EmChatContainer } from '@easemob-community/uikit-im'
import DemoQuickReplyPanel from './demo-quick-reply-panel.vue'

const chatContainerRef = ref<InstanceType<typeof EmChatContainer>>()
</script>

<template>
  <EmChatContainer ref="chatContainerRef">
    <!-- 工具栏：追加快捷回复按钮 -->
    <template #toolbar-extra="{ togglePanel }">
      <button title="快捷回复" @click="togglePanel">
        <EmIcon name="chat/3lines_n_arrow" :size="22" />
      </button>
    </template>

    <!-- 面板：快捷回复内容 -->
    <template #input-panel="{ showPanel, closePanel }">
      <DemoQuickReplyPanel
        v-if="showPanel"
        @select="(text) => { chatContainerRef?.setText?.(text); closePanel() }"
      />
    </template>
  </EmChatContainer>
</template>
```

**Step 2 — 实现面板组件（demo-quick-reply-panel.vue）：**

```vue
<script setup lang="ts">
import { useChatPlugin } from '@easemob-community/uikit-im'

const emit = defineEmits<{ (e: 'select', text: string): void }>()

// 通过 useChatPlugin 获取会话信息
const { currentConversation } = useChatPlugin()

const quickReplies = [
  { label: '您好，请问有什么可以帮您？', text: '您好，请问有什么可以帮您？' },
  { label: '感谢您的咨询，祝您生活愉快！', text: '感谢您的咨询，祝您生活愉快！' },
]

function onSelect(item) {
  emit('select', item.text)
}
</script>

<template>
  <div class="quick-reply-panel">
    <div v-if="!currentConversation" class="empty">
      请先选择一个会话
    </div>
    <div v-else class="reply-list">
      <button
        v-for="item in quickReplies"
        :key="item.label"
        class="reply-item"
        @click="onSelect(item)"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>
```

### 完整示例：用户名片消息

名片是自定义消息类型的典型场景 —— 需要同时定义「发送端」（如何选名片并发送）和「展示端」（如何渲染名片气泡）。

**Step 1 — 在 chat-container 上注册 slot：**

```vue
<template>
  <EmChatContainer>
    <!-- 工具栏：追加名片发送按钮 -->
    <template #toolbar-extra>
      <button title="发送名片" @click="showCardPicker = true">
        <EmIcon name="people/person_single" :size="22" />
      </button>
    </template>

    <!-- 展示：自定义消息气泡 -->
    <template #message-custom="{ message }">
      <DemoCardMessage
        v-if="message.body?.event === 'send_card'"
        :message="message"
        @card-click="(uid) => showCardModal(uid)"
      />
    </template>
  </EmChatContainer>
</template>
```

**Step 2 — 发送名片（在工具栏按钮的点击回调中）：**

```ts
import { useChatPlugin } from '@easemob-community/uikit-im'

const { send } = useChatPlugin()

function sendCard(userId: string) {
  send.sendCustomMessage('send_card', {
    uid: userId,
    nickname: '张三',
    avatar: 'https://...',
  })
}
```

**Step 3 — 渲染名片气泡（DemoCardMessage.vue）：**

```vue
<script setup lang="ts">
import { useUserInfo } from '@easemob-community/uikit-im'
import type { CustomMessageBody, UiMessage } from '@easemob-community/uikit-im'

const props = defineProps<{ message: UiMessage }>()
const emit = defineEmits<{ (e: 'card-click', userId: string): void }>()

const body = computed(() => props.message.body as CustomMessageBody)
const uid = computed(() => body.value.params?.uid || '')

// 用 useUserInfo 拉取用户资料
const { displayName, avatarUrl } = useUserInfo(uid)
</script>

<template>
  <div class="card-bubble" @click="emit('card-click', uid)">
    <EmAvatar :src="avatarUrl" :name="displayName" :size="40" />
    <span>{{ displayName || uid }}</span>
    <div class="footer">
      名片
    </div>
  </div>
</template>
```

### 消息类型扩展原理

1. 业务代码通过 `send.sendCustomMessage(event, params, ext)` 发送一条 `type: 'custom'` 的消息，其中 `event` 为自定义类型标识（如 `'send_card'`、`'order_share'`）。
2. 消息列表渲染到该消息时，匹配 `#message-custom` 插槽，将 `UiMessage` 传入。
3. 业务组件在插槽内根据 `message.body.event` 分发到不同的渲染组件（`v-if="event === 'send_card'"`）。

通过这套机制，开发者可以在不修改 UIKIT 源码的前提下，为聊天页面扩展任意自定义消息类型与交互面板。

> **参考 Demo**：`apps/demo/src/components/demo-quick-reply-panel.vue`、`apps/demo/src/components/demo-card-message.vue`、`apps/demo/src/components/demo-card-picker-modal.vue`。
