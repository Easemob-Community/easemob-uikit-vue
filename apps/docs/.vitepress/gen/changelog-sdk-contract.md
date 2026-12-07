## @easemob-community/uikit-sdk-contract 1.7.0 (2026-12-07)


### 新增

- **群组提及契约**：新增 `MENTION_ALL`、`MESSAGE_EXT_KEY.MENTIONS` 与 `isMentionAllValue`，统一全员 wire 值、展示名与用户 ID 映射键及全员标记判断。
- **历史提交边界契约**：`SdkMessageDomain.fetchHistory` 新增可选 `shouldCommit`，自定义 adapter 可透传到 store/持久化提交边界，阻止卸载或登出后的旧响应落库；既有调用保持兼容。
- **当前会话可选能力**：`SdkConversationDomain` 新增可选 `clearCurrent`，支持仅清 SDK 浏览态而保留业务 store，旧 adapter 可继续通过既有回退路径工作。
- **群生命周期契约**：新增 `GROUP_CONVERSATION_STATUS`、群终态原因及 `profileSnapshot` 类型，统一 `left` / `removed` / `destroyed` / `notMember` 状态与群资料快照。
- **好友校验配置契约**：特性配置新增 `enableContactRelationshipCheck`，供 Provider 与发送策略统一判定，默认保持关闭。

---

## @easemob-community/uikit-sdk-contract 1.7.0-beta.2 (2026-12-04)


### 新增

- **群生命周期契约**：新增 `GROUP_CONVERSATION_STATUS`、群终态原因及 `profileSnapshot` 类型，统一 `left` / `removed` / `destroyed` / `notMember` 状态与群资料快照。
- **好友校验配置契约**：特性配置新增 `enableContactRelationshipCheck`，供 Provider 与发送策略统一判定，默认保持关闭。

---

## @easemob-community/uikit-sdk-contract 1.7.0-beta.1 (2026-12-02)


### 新增

- **群组提及契约**：新增 `MENTION_ALL`、`MESSAGE_EXT_KEY.MENTIONS` 与 `isMentionAllValue`，统一全员 wire 值、展示名/用户 ID 映射键及全员标记判断。
- **历史提交边界契约**：`SdkMessageDomain.fetchHistory` 新增可选 `shouldCommit`，自定义 adapter 可透传到 store/持久化提交边界，阻止卸载或登出后的旧响应落库；既有调用保持兼容。
- **当前会话可选能力**：`SdkConversationDomain` 新增可选 `clearCurrent`，支持仅清 SDK 浏览态而保留业务 store，旧 adapter 可继续通过既有回退路径工作。

---

## @easemob-community/uikit-sdk-contract 1.6.0 (2026-11-26)


### 新增

- **用户资料可选能力**：新增 `UserInfoRequestOptions` / `UseUserInfoOptions`，`SdkUserInfoDomain` 支持可选 `fetchOwnInfo`，`UserInfoRepository` 支持可选本地缓存读取。
- **结构化会话摘要**：`UiConversation` 新增可选 `lastMessageSenderName`，解耦发送者显示名与摘要文本格式；新增字段和方法均为可选，既有自定义 adapter 保持兼容。

---

## @easemob-community/uikit-sdk-contract 1.5.1 (2026-11-10)


### 修复

- **群资料中立字段补齐**：`UiGroup` 新增可选 `ext`、`inviteNeedConfirm` 与 `joinedAt`，统一群扩展信息、邀请确认配置及入群时间的跨 SDK 数据契约。

---

## @easemob-community/uikit-sdk-contract 1.5.0 (2026-11-06)


### 新增

- **复合消息中立契约**：新增 `multi_body` 类型、七类分段输入与 body、类型守卫、附件下载结果、发送/重试/下载 domain 接口及 `multiBodyMessage` 能力位；发送创建限制 2～20 段，接收侧不截断历史消息。
- **共享摘要与记录工具**：`resolveMultiBodyPreview` 统一会话、引用、置顶和搜索摘要，记录工具支持复合消息数组安全读写。

---

## @easemob-community/uikit-sdk-contract 1.4.0 (2026-10-09)


### 新增

- **`SdkConfig` 新增 `appId` 与 `loginTimeoutMs`（D143/D144）**：`appKey` 由必填放宽为与 `appId` 二选一（类型层保持双可选、由 adapter 运行时校验，向后兼容既有 appKey 调用方）；`loginTimeoutMs` 仅 websdk5（SDK 5.1.2+）生效，webim4 忽略。

---

## @easemob-community/uikit-sdk-contract 1.3.1 (2026-09-21)


### 新增

- **`UIKitFeatures` 新增 `enableReadReceipt?: boolean`**：是否启用消息已读回执，默认 true；类型面供 core / adapter / uikit-im 共享。

---

## @easemob-community/uikit-sdk-contract 1.3.0 (2026-09-18)


### 新增

- **`SdkMessageDomain` 新增 `removeMessages`**：删除当前用户的服务端漫游历史（本账号各端同步生效），补齐消息删除的契约面（双 adapter 实现见 websdk5 1.3.1 / webim4 1.3.1）。
- **`UiContactInvite` 新增 `outgoing` 字段**：标记「我发出的申请被对方拒绝」的通知方向，用于通知列表展示。

---

## @easemob-community/uikit-sdk-contract 1.2.1 (2026-09-17)


### 新增

- **`UIKitFeatures` 新增两个可选开关**：`showNicknameInSingleChat`（单聊消息列表是否展示对方昵称，默认 false）、`showNicknameInGroupChat`（群聊消息列表是否展示发送者昵称，默认 true）。

---

## @easemob-community/uikit-sdk-contract 1.2.0 (2026-09-03)


### 新增

- **被踢错误码契约**：`KICK_ERROR_CODE`（206 多端互踢 / 207 账号注销 / 214 设备数超限 / 216 修改密码 / 217 被其他设备踢下线，websdk 两代同码）与类型守卫 `isKickErrorCode()`。

---

## @easemob-community/uikit-sdk-contract 1.1.0 (2026-09-02)


### 新增

- **旁路持久化契约（D122 Phase 3.2/3.4 前置）**：新增入库 DTO `MessageRecord`（`SdkMessage` + 墓碑字段 `recalled`/`deleted`/`tombstoneTime`）与 `ConversationRecord`；新增清洗函数 `toMessageRecord`/`toConversationRecord`（纯 TS，剥离 File/Blob/函数、combine `messageList` 递归、`ext` 限深防循环引用）；新增 `SdkPersistenceHooks`（`message`/`conversation` 两域钩子，全部可选、fire-and-forget 语义）；`SdkConfig` 新增 `persistence` 槽（旁路写库，与 `repositories` 数据入口接管语义分立）。

---

## @easemob-community/uikit-sdk-contract 1.0.0 (2026-09-02)


### 新增

- **首次发布**：SDK 中立契约包——中立 wire 类型（`SdkMessage` / `UiMessage` / `UiConversation` / `UiGroup` / `UserInfo` 等）、常量、事件集、repository 数据入口接口、domains 业务域接口（Domain Port）、`SdkCapabilities` 能力矩阵（boolean 能力位 + `contractVersion` / `meta.reason` / `minContractVersion` 协商机制）、`SdkAdapter` 组合接口与初始化配置，及少量中立纯工具（logger / normalizeUserId / message-preview / stream-message）。零 SDK、零 UI 框架依赖。
