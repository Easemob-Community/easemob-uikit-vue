## @easemob-community/uikit-sdk-webim4 1.6.0 (2026-12-07)


### 新增

- **提及协议映射**：与 websdk5 对齐 `@所有人` 和 `em_at_mentions` 的接收及持久化记录转换，保留提及展示名与用户 ID 的对应关系。
- **当前会话清理能力**：实现可选 `clearCurrent`，页面隐藏时仅清 SDK 当前浏览会话，保留 UIKit store 选择供恢复可见后重新进入。

### 修复

- **历史消息提交边界**：`fetchHistory` 支持并透传 `shouldCommit`，失效请求不写入 store 或持久化，避免 Provider 卸载、登出后的旧响应污染新会话。
- **群成员角色与资料**：分页重查保留已同步管理员并按群详情校正 owner；群信息变更同步会话名称和头像，与 websdk5 的群会话资料补全行为对齐。
- **群事件保留会话**：与 websdk5 对齐，退群、被移出及群解散事件默认保留会话和历史消息，由上层按群生命周期展示只读终态。

---

## @easemob-community/uikit-sdk-webim4 1.6.0-beta.2 (2026-12-04)


### 修复

- **群事件保留会话**：与 websdk5 对齐，退群、被移出及群解散事件默认保留会话和历史消息，由上层按群生命周期展示只读终态。

---

## @easemob-community/uikit-sdk-webim4 1.6.0-beta.1 (2026-12-02)


### 新增

- **提及协议映射**：与 websdk5 对齐 `@所有人` 和 `em_at_mentions` 的接收及持久化记录转换，保留提及展示名与用户 ID 的对应关系。
- **当前会话清理能力**：实现可选 `clearCurrent`，页面隐藏时仅清 SDK 当前浏览会话，保留 UIKit store 选择供恢复可见后重新进入。

### 修复

- **历史消息提交边界**：`fetchHistory` 支持并透传 `shouldCommit`，失效请求不写入 store 或持久化，避免 Provider 卸载、登出后的旧响应污染新会话。
- **群成员角色与资料**：分页重查保留已同步管理员并按群详情校正 owner；群信息变更同步会话名称和头像，与 websdk5 的群会话资料补全行为对齐。

---

## @easemob-community/uikit-sdk-webim4 1.5.0 (2026-11-26)


### 新增

- **用户资料与摘要契约对齐**：支持自身资料独立拉取、请求来源标签及会话摘要 `lastMessageSenderName` 同步，与 websdk5 adapter 的中立契约保持一致。

### 修复

- **批量请求失败隔离**：用户资料拉取与 Presence 订阅、退订、查询按 100 人分片，单片失败不阻断其他分片；资料拉取失败可在重连后清理并由 composable 补拉。

---

## @easemob-community/uikit-sdk-webim4 1.4.3 (2026-11-10)


### 修复

- **群成员角色缓存一致性**：`fetchGroupMembers` 按当前页合并缓存成员角色，首页重查与游标追加均保留已同步的 `admin`，避免设置管理员后仍返回 `member`；分页顺序、`cursor` 与 `hasMore` 语义不变。

---

## @easemob-community/uikit-sdk-webim4 1.4.2 (2026-11-10)


### 修复

- **群扩展信息同步**：将 4.x 群资料 `custom` 映射为中立字段 `ext`，并在创建快照、更新回写及群资料事件中保留 `ext` 与 `inviteNeedConfirm`。

---

## @easemob-community/uikit-sdk-webim4 1.4.1 (2026-11-06)


### 变更

- **明确复合消息能力边界**：上报 `multiBodyMessage: false` 及原因，保留中立 domain 契约兼容占位；websdk 4.x 不提供复合发送、接收转换、转发、下载或兼容渲染。

---

## @easemob-community/uikit-sdk-webim4 1.4.0 (2026-10-09)


### 新增

- **消费 4.24.3 群事件 `userId` 字段（D145）**：`changeOwner` 直接以 `payload.userId` 定位新群主（不再依赖 pending 转让标记/本地启发式，旧包无该字段时自动回落）；`removeMember` 可区分「自己被移出」（移除群+删会话）与「其他成员被移出」（仅减成员数+通知）；`removeAdmin` 角色更新在 4.24.3 下生效（此前载荷无 userId 只能跳过）；`unblockMember` 日志补 userId。

### 变更

- **appKey 缺失时明确报错**：4.x 仅支持 appKey 初始化，仅传 `appId`（SDK 5.1+ 能力）且非注入模式时 init 抛出清晰错误。

---

## @easemob-community/uikit-sdk-webim4 1.3.4 (2026-10-09)


### 变更

- 4.x SDK 依赖由 `easemob-websdk@4.24.2` 升至 `4.24.3`（群事件 payload 新增 `userId` 字段，本包暂不消费）。

---

## @easemob-community/uikit-sdk-webim4 1.3.3 (2026-09-21)


### 修复

- **`currentUser` 记账提前到 login 发起前**：同 websdk5 1.3.4，4.x 线对称修复。

---

## @easemob-community/uikit-sdk-webim4 1.3.2 (2026-09-20)


### 新增

- **联系人关系变更全局通知**：与 websdk5 1.3.2 对齐，`onContactRefuse` / `onContactDeleted` 同步投递全局通知。

---

## @easemob-community/uikit-sdk-webim4 1.3.1 (2026-09-18)


### 新增

- **实现契约 `removeMessages`**：4.x SDK 无单条删除服务端漫游历史的公开 API，降级为本地删除语义（仅落删除墓碑），UI 本地移除行为与旧版一致。

### 修复

- **`onContactRefuse` 补「我发出的申请被对方拒绝」通知**：与 websdk5 1.3.1 对齐。

---

## @easemob-community/uikit-sdk-webim4 1.3.0 (2026-09-16)


### 变更

- **同 websdk5 1.3.0**：`getDefaultFeatures()` 的 `enablePresence` 默认由 `false` 改为 `true`。

---

## @easemob-community/uikit-sdk-webim4 1.2.2 (2026-09-03)


### 新增

- **语音未播放打标（与 websdk5 同口径）**：`onMessage` 实时收到对方语音消息时调用 `stores.message.markVoiceUnplayed?.(msgId)`（`MessageStoreLike` 新增可选方法）。

### 修复

- **被踢误报网络异常（与 websdk5 同口径）**：`onDisconnected` 按 `error.type` 识别被踢/账号失效并 `client.setKicked(code)`；内置 client store 的 `EventStores` 结构补 `setKicked`；新增 `connection-events` 回归测试。

---

## @easemob-community/uikit-sdk-webim4 1.2.1 (2026-09-02)


### 修复

- **免打扰状态被会话回填冲掉**：`mergeIncomingConversations` 同 websdk5 1.2.1 口径，共有项保留本地 `isMuted`（回填项恒 false 不携带）；权威同步通道（`setMuted` 回写 / `patchMuteStates`）语义不变，回归测试同步补断言。

---

## @easemob-community/uikit-sdk-webim4 1.2.0 (2026-09-02)


### 新增

- **旁路写库钩子接线（与 websdk5 同构对齐）**：同一套 `persistence` 语义点按 4.x 事件模型接入（含 4.x 特有的 `onModifiedMessage` 编辑、`deleteRoaming` 多设备删除按会话粒度展开为消息 ID 集）。

### 修复

- **会话回填并集合并**：`applyServerItems`/注入路径 `refresh` 不再冲掉本地独有会话，共有项继承本地 `draft`/`draftTime`/`remindType`；顺带修复 4.x 收到 `deleteRoaming` 多设备删除事件时本地 store 未清理的问题。

---

## @easemob-community/uikit-sdk-webim4 1.1.0 (2026-09-02)


### 性能

- **用户资料拉取合批**：同 websdk5 1.1.0，4.x 侧同构对齐（底层走 `fetchUserInfoById`，attributes 经 wire 映射）。

### 破坏性行为变更

- **presence 独立运行默认关闭**：同 websdk5 1.1.0。

---

## @easemob-community/uikit-sdk-webim4 1.0.0 (2026-09-02)


### 新增

- **首次发布**：easemob-websdk 4.x（4.24.2）适配器——`Webim4Adapter`（内置 / 注入双模式）+ 六域 Domain + 单 `addEventHandler` 事件层归一化（批量 onMessage 逐条展开、read/delivery/channel 回执归一、流式增量、群事件 operation 分发）+ 字段/API 映射（合并/置顶/流式/已读回执全支持）+ 登录预取（对齐 5.x 同步体感）+ 漫游 pb 容错（坏消息跳过不拖垮整页）。4.x SDK 经 npm alias `easemob-websdk-4` 引入，与 5.x 同工程共存互不干扰。
