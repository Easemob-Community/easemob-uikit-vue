# 技术债 / 待修清单（easemob-uikit-vue）

> 来源：2026-07 两次全量源码 review——第一次围绕「依赖库使用 + 编码规范」，第二次围绕「功能完整性 + 正确性 + 影响面」。
> 用法：逐条修复，改完把 `[ ]` 勾成 `[x]` 并在条目后补一句「已于 <commit> 修复」。
> 每条都注明 **现象 / 证据 / 建议修法 / 关联 skill**。证据里的行号可能随改动漂移，以文件+特征定位为准。

规则约束见根 `AGENTS.md` 与 `.agent/skills/*`。修复默认先验证（`vue-tsc --noEmit` + `build`）再提交，commit message 用中文，不主动 push。

---

## P0 · 结构性 / 会误导后人

### [x] D13. `useLongPress` 组件卸载时未清理定时器和 body 滚动锁

- **现象**：`useLongPress` 创建 `setTimeout` 并设置 `document.body.style.overflow = 'hidden'`，但没有 `onScopeDispose` / `onUnmounted` 清理。组件在长按过程中卸载时 `cleanup()` 不会被调用，导致页面永久无法滚动。
- **证据**：`composables/use-long-press.ts` L28-L113，`cleanup()` 仅在 `end()`/`cancel()`/定时器回调中调用，无生命周期清理。该问题由 D8 修复引入（D8 增加了 `setBodyScroll(false)` 但未配套清理）。
- **建议修法**：在 return 前添加 `onScopeDispose(() => cleanup())`。
- **修复**：已于 2026-07-28 修复。`use-long-press.ts` return 前补 `onScopeDispose(() => cleanup())`；`cleanup()` 幂等（内部判空），会恢复 `body.style.overflow` 并清定时器。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-store-composable`

### [x] D14. `GroupMemberList` 未清理 IntersectionObserver 和定时器

- **现象**：组件创建了 `IntersectionObserver`（`presenceObserver`）和 `setTimeout`（`presenceFetchTimer`），但无 `onBeforeUnmount` 钩子清理。卸载后 observer 继续观察已移除 DOM，定时器在已销毁组件上下文中执行 `fetchPresence`，造成内存泄漏和潜在报错。
- **证据**：`modules/group/group-member-list.vue` L92-L93 创建，全文件无 `onBeforeUnmount`。
- **建议修法**：添加 `onBeforeUnmount(() => { presenceObserver?.disconnect(); presenceObserver = null; if (presenceFetchTimer) { clearTimeout(presenceFetchTimer); presenceFetchTimer = null } })`。
- **修复**：已于 2026-07-28 修复。`group-member-list.vue` 补 `onBeforeUnmount` 钩子：`presenceObserver.disconnect()` 置 null、`clearTimeout(presenceFetchTimer)` 置 null。
- **关联 skill**：`uikit-component-authoring`

### [x] D15. 多选状态在会话切换时泄漏

- **现象**：`isMultiSelectMode` 和 `selectedMessageIds` 是模块级 `ref` 单例。`exitMultiSelectMode()` 仅在 `onUnmounted` 调用，不在 `watch(currentConversation)` 会话切换时调用。用户在会话 A 进入多选后切换到会话 B，多选栏仍可见且状态为空。
- **证据**：`composables/use-message-actions.ts` L8-L10 模块级单例；`modules/chat/chat.vue` L398-L440 `watch(currentConversation)` 未调用 `exitMultiSelectMode()`。
- **建议修法**：在 `chat.vue` 的 `watch(currentConversation, ...)` 回调开头调用 `exitMultiSelectMode()`。
- **修复**：已于 2026-07-28 修复。`chat.vue` 的 `watch(currentConversation, ...)` 回调在保存草稿之前（守卫判断之后）新增 `exitMultiSelectMode()` 调用，与既有 `clearQuote()`/`exitEditMode()` 清理并列。logout/切账号不重置的残留见 D84。
- **关联 skill**：`uikit-store-composable`

### [x] D16. UserInfoDomain 事件监听在 Provider 卸载时未清理

- **现象**：`onScopeDispose` 仅调用 `disposeEvents?.()`，未调用 `disposeUserInfoDomain?.()`。Provider 组件卸载但不 logout 时（路由切换/条件渲染），`UserInfoDomain.listen()` 注册的 SDK 事件处理器泄漏，重新挂载时注册重复处理器导致事件双次处理。
- **证据**：`composables/use-uikit.ts` L227-L229，仅 `disposeEvents?.()`；`setupClient` 中 `domains.userInfo.listen()` 注册了 `addEventHandler`。
- **建议修法**：`onScopeDispose(() => { disposeEvents?.(); disposeUserInfoDomain?.(); disposeUserInfoDomain = null })`。
- **修复**：已于 2026-07-28 修复。`use-uikit.ts` 的 `onScopeDispose` 在 `disposeEvents` 之外补 `disposeUserInfoDomain?.()`，两者均置 null，声明方式沿用文件内现有 `let disposeX: (() => void) | null = null` 风格。
- **关联 skill**：`uikit-store-composable`

---

## P1 · 一致性 / 契约漂移

### [x] D171. 异步发送取消后来源会话的草稿丢失

- **现象**：发送清空输入后，异步校验或发送尚未完成时切走会话，原草稿只在发送闭包中；取消或失败后切回会话无法恢复。
- **修复（2026-12-15）**：发送失败后向原会话的空缺补存草稿，保留后续编辑、附件预览和 H5 提及，账号切换或会话删除后跳过回写。
- **回归**：覆盖 H5 异步校验取消、simple/rich 发送失败、已有新草稿、已删除会话及登出后旧回调。

### [x] D172. 干净检出执行发布演练时缺少工作区依赖声明

- **修复（2026-12-15）**：先构建所选包的工作区依赖，已发布依赖仍参与本地构建；发布顺序按实际依赖把 Web SDK 5 适配器排在 core 前面。

### [x] D167. 登出后群成员请求仍可能回写成员和分页状态

- **证据**：清空请求 Map 后，已经串联的 Promise 仍发起下一页请求，两个 SDK Domain 也会在网络返回时直接写 Store。
- **修复（2026-12-14，工作区）**：按 Store 隔离队列，执行前和返回后检查队列身份。两个内置适配器在登出时替换群请求表，阻止过期成员、管理员和群详情写回。注入模式仍由接入方负责 adapter.logout()。
- **验证**：use-group 和双适配器 group-members 回归用例覆盖旧响应、排队任务、同群重新请求及旧首页覆盖新成员。

### [x] D168. 异步发送回调误清草稿，H5 发送失败丢失输入

- **修复（2026-12-14，工作区）**：语音、表情包、编辑完成携带发起会话 ID，Chat 仅在来源会话仍打开且输入为空时清草稿。H5 暂存原文与提及，发送失败时仅向原会话未被替代的空输入回填。
- **验证**：message-input 测试覆盖语音与表情上传期间切换会话、H5 异步拦截后回填及新输入保护。

### [x] D169. 虚拟提及列表提前读取全量资料，显示名与插入名可能不同

- **修复（2026-12-14，工作区）**：按需读取群成员资料，联系人按 ID 索引。虚拟行保留联系人引用，搜索、渲染和选中共用候选名称，选中时保存快照。
- **验证**：万条候选测试验证未提前读取末行昵称和头像，另有外部名称、搜索及键盘选择后改名回归用例。未测真机帧率和峰值内存，搜索仍遍历已加载成员。

### [ ] D166. PC 输入框等待 SDK 成功才清空，快速 Enter 发送有明显文字滞留

- **现象**：PC simple/rich 快速输入并按 Enter 后，消息已乐观上屏，输入框旧文字仍停留约 1 秒才消失，容易被感知为发送卡顿。
- **根因**：D149 复合草稿改造将原先 `emit('send')` 后同步清空改为 `settleInputDraftSend` 等待完整发送成功才调用 `clearDraft()`；SDK Domain 在请求前先 `addSendingMessage`，因此气泡与输入框清空之间存在网络耗时差。
- **修复（2026-12-11，文本链路已验收）**：统一发送漏斗改为“捕获完整草稿快照 → 发送开始同步清空 → 失败/拦截时条件回填”。仅在原会话仍当前、原输入实例未重建且没有替代草稿时恢复，避免覆盖发送期间的新输入或切会话后的内容；成功回调同样不清理替代草稿。`clearDraft` 增加内部可选的预览 URL 保留参数，以同步局部标记覆盖 Tiptap `onUpdate` 全过程，避免父组件 `sending` prop 尚未更新时提前 revoke；恢复后仍按 settle 引用回收。保留单 in-flight 防重入、编辑消息时序和 IME 判断，既有无参清空调用不变。
- **自动验证**：helper 与 simple/rich deferred Promise 用例覆盖 pending 同步清空、失败/拦截恢复、新草稿/切会话/实例重建保护、连续 Enter；真实 simple/rich 子组件覆盖附件与内联媒体 URL“发送清空不回收 → 恢复仍有效 → 普通清空可回收”。相关 5 个测试文件 64/64，uikit-im 全量 58 个测试文件 419/419，im 类型检查/构建及 demo 类型检查通过。
- **页面验证**：demo simple/rich 真实 Enter 均立即清空且气泡仅上屏一次，simple `Shift+Enter` 换行通过；独立审查发现的 URL 提前回收与输入实例竞态已修复并回归。
- **待补充验收**：真实中文 IME 候选键行为，以及复合附件在线上传失败后的预览/重试链路；这些路径不得以 mock 或离线单元测试冒充已实测。
- **关联 skill**：`uikit-tiptap-editor` / `uikit-chat-interactions`

### [x] D158. 新入群会话缺群头像/群名：入群事件不拉群详情，群资料也从不回写会话

- **现象**：用户在线被拉入已设置群头像的群，会话列表仍显示默认"群"字头像；点开群聊天（触发 `fetchGroupInfo`）也不恢复，需刷新/重登（服务端会话同步带回头像）才正常。
- **证据**：会话头像唯一来源是 SDK 会话快照 `conversationAvatar`（`uikit-sdk-websdk5/src/adapter/conversation-adapter.ts` `toUiConversation`），conversation store 不维护该字段；双 adapter 自己入群分支（websdk5 `onMembersJoined` / webim4 `handleSelfJoined`）只写 `{ groupId, groupName }`，不拉详情；`fetchGroupInfo` 只回写群 store；`onGroupInfoChanged` 只同步群名到会话。SDK（websdk2）侧佐证：消息驱动会话 upsert `buildGroupSessionDisplayFields` 不查群仓库（avatar 恒 undefined），事件入群 enrich 带 `onlyWhenNameMissing: true` 且常先于会话创建执行（`cache-manager.ts` / `group-manager.ts`）。
- **修复（2026-11-27）**：uikit-im provider 新增群会话资料补全 watch——群会话缺头像/群名时先查群 store 直接回写，miss 时经 `domains.group.fetchGroupInfo`（in-flight 去重）拉详情后回写会话 name/avatar，并把群补进群 store（domain `updateGroup` 只 update 不 insert，不补插时会话重建后兜底失效）；失败允许随下次列表变化重试，登出清理，受 `enableGroup` 开关控制。**同轮多个缺失群经 `fetchGroupInfoList` 合并批量请求并按 50 分片**（对齐 SDK 会话同步群详情兜底口径），避免批量入群/首屏同步时逐个单拉形成请求风暴（服务端未下发入群事件、仅靠消息/会话同步带出会话的场景同样覆盖——补全挂在会话列表而非入群事件上）。补全逻辑抽为可测纯函数 `uikit-provider/group-profile-backfill.ts`（12 条单测）；双 adapter 群信息变更事件补 `conversation.avatar` 同步（websdk5 `onGroupInfoChanged` / webim4 `updateInfo`，各配测试）；`conversation-item.vue` 群头像回落链插入群 store 一层兜底。
- **遗留（SDK 上游）**：websdk2 事件入群 enrich 的 `onlyWhenNameMissing` 会把头像一并跳过、消息驱动 upsert 不查群仓库，属 SDK 侧缺陷，需向 SDK 团队反馈；UIKit 侧已兜底，SDK 修复后可评估移除补全 watch。
- **遗留（既有问题放大）**：双 adapter `domain/group-domain.ts` 的 `pendingGroupInfoRequests` 为模块级 Map，微前端多 adapter 实例场景下跨实例共享 in-flight Promise，后到实例复用前一实例的 Promise 而自己的 store 不被回写；本次补全 watch 新增了调用方放大了触发面，后续随微前端治理（D125）一并处理。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-contact-group-capabilities`

### [x] D154. 千级会话下 Presence 订阅/查询未分片，且失败后每次列表变化全量重试

- **现象**：会话列表 `visibleUserIds` 实际取全部单聊会话（非“可见”），1000+ 条时一次性 `subscribePresence` / `getPresenceStatus` 直接 400 `illegal_argument`；订阅失败后失败 id 从已订阅集合移除，每次列表更新都把历史失败集合+新增会话一起重发，形成重试风暴；订阅失败后的 `fetchPresence` 兜底同样一次性超限。
- **证据**：`easemob-uikit-im-logs-2026-11-18T09-54-39.log`（1360 条会话，3 分钟内 62 次订阅 400 + 62 次查询 400）；`easemob-uikit-im-logs-2026-11-18T09-14-48.log`（1004 条会话，重登后 8 次订阅 400）。`presence-domain.ts` 三个批量方法均单次透传；`use-presence.ts` 失败分支 `current = current.filter(...)` 后无退避。
- **修复（2026-11-18）**：双 adapter `presence-domain` 的 `subscribe` / `unsubscribe` / `fetchStatus` 按 100 分片（`PRESENCE_REQUEST_BATCH_SIZE`），单片失败不阻断其余分片，逐片记账；core `usePresence.watch` 订阅失败改为 5s→10s→…→60s 指数退避合并重试，失败 id 保留在已订阅集合内，列表变化只订阅真正新增的 id，作用域销毁清理定时器；会话列表只订阅前 100 个单聊（`PRESENCE_SUBSCRIBE_LIMIT`）。
- **边界**：首屏 100 个之后的会话暂不订阅 presence（列表未虚拟化，可见性感知待后续）；100 的口径见 SDK 文档 `docs/integration/presence.md`——`subscribePresence` 单次最多 100 人、总订阅上限 3000 人，`getPresenceStatus` 单次最多 100 人。
- **关联 skill**：`uikit-user-attribute-extraction` / `uikit-log-analysis`

### [x] D155. 会话免打扰状态每次同步都全量重查，千级会话形成 20 条/批的请求风暴

- **现象**：`patchConversationMuteStates` 在每次会话同步完成后，对 `conversationList` **全量**会话按 20 条/次串行调用 `pushManager.getConversationSilentModes`，无已查询去重、无并发、无事件合并。1360 条会话 ≈ 68 次请求/轮，连续同步会重复整轮。
- **证据**：`easemob-uikit-im-logs-2026-11-18T09-54-39.log` 2 分钟内 204 次 `Call getConversationSilentModes`（每次 count=20）；`easemob-uikit-im-logs-2026-11-18T09-14-48.log` 218 次。SDK 文档与实现均标注单次最多 20 条（`push-manager.ts`），无法靠加大批量解决。
- **修复（2026-11-18）**：抽出 `event/conversation-mute.ts#syncConversationMuteStates`——按事件注册周期维护已查询 key 去重、20 条/批、并发 2、失败批次不记账（下次同步重试）、同步事件运行中只合并补跑一轮；日志输出 `{ conversations, queried, batches, failedBatches, durationMs }`。首轮之后仅查询新增会话。
- **边界**：首轮仍需 `会话数/20` 次请求；若还要再降，可评估改用 `getConversationListByRemindType` 只拉非默认项（需先确认服务端语义与 DURATION/INTERVAL 规则覆盖）。
- **关联 skill**：`uikit-log-analysis` / `uikit-sdk-adapter-architecture`

### [ ] D162. H5 下拉历史修复待企业微信真机验收，并保留复审遗留项

- **已实施（2026-12-01）**：`usePullRefresh` 改为实时顶部判定、手势中重武装、方向锁、受控非 passive 拦截与 rAF 收尾；消息列表增加独立点击加载及 i18n；历史请求按 Domain 去重、同会话异 cursor 串行，logout 通过 epoch + `shouldCommit` 阻断旧请求写 store/持久化并清空全量游标。独立审查发现的单长 move、多指 touchstart、刷新中二次 end/cancel、Domain 晚到回写均已补测试修复。
- **自动验证**：手势 19 项、历史协调 10 项、message-list 模式 10 项、Provider 生命周期 8 项通过；im 全量 37 文件 262/262；双 adapter 相关 18/11 项通过；`uikit-im` 类型检查 0 错误，contract/core/im/demo 构建通过。除 `message-list.vue` 的存量 import/order、import/no-duplicates、hex 大小写和 `message-list-mode.test.ts` 两处存量 no-use-before-define 外，本次改动文件 lint 干净。产物 `apps/demo/dist`。
- **复审（2026-12-01，独立 agent）结论**：主链路修法合理——实时 `scrollTop` 取代节流快照、起始不在顶部也跟踪并在触顶时以当前触点重武装、只在纵向向下且到顶时 `preventDefault`、rAF 只发布渲染值而 `touchend` 读同步距离；点击兜底不污染 `historyTipState` / `#history-tip` 契约；请求协调的 Domain 作用域去重、同会话串行、epoch 失效与 adapter 提交边界（store + 持久化 + 群已读补全）均成立。**无阻塞级问题**。后续 P1/P2 处理结果见下。
- **复审 P1/P2 处理（2026-12-01，代码与自动测试已完成）**：
  1. loading 反馈统一由当前可见入口承担，按钮、手势指示器与 history-tip 不再重复；透明文字按钮和 44px 伪元素热区保留。
  2. `onRefresh` 异常已捕获并记录；回零后同指可重新下拉；连续两页、非顶部不拦截、45° 纵向锁均有测试。
  3. 失效请求对调用方返回 `undefined`，组件早退，不误判「没有更多」；`MessageHistoryResult` 已公共导出，自定义 adapter 的 `shouldCommit` 责任已写入 JSDoc。
  4. 请求协调改为 Domain + Provider context 分桶：同 Provider 内去重和串行，scope dispose 只失效本 Provider，logout 全局失效；共享 adapter 的不同 Provider 已验证互不误清。`adapterReady` 访问守卫保留，因为未初始化 Domain 会抛错且此时不可能已有请求。
  5. 自定义 `#history-tip` 失败→重试→末页序列、settle 后原 cursor 重请求已覆盖；测试残留 scroll 事件已删除。位置参数契约保持不变，未扩大为 options 对象或状态机重写。
- **待真机验收**：企业微信 WKWebView 连续拉完 64 条、60px 再次下拉、点击兜底、会话列表回归；另加**低端 Android 滚动基线**（非 passive `touchmove` 挂在消息列表上会关闭滚动快路径，是本次唯一有全局代价的设计）。未完成前不得关闭本条。
- **关联**：[H5-PULL-REFRESH-FIX-PLAN.md](docs/H5-PULL-REFRESH-FIX-PLAN.md)。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-sdk-adapter-architecture` / `uikit-component-authoring`

### [ ] D165. 独立消费者关闭 `skipLibCheck` 时依赖声明检查失败

- **现象**：2026-12-08 从官方 registry 安装 `uikit-im@3.16.0`、`uikit-sdk-websdk5@1.8.0` 后，严格 `vue-tsc --noEmit` 出现三类错误：多个 container 生成声明的 `$emit` 交叉类型重复 `event` 参数；`@vueuse/core` 缺少 Web Bluetooth 类型；`easemob-websdk@5.2.1` 引用 `protobufjs/light` 但其依赖声明未包含 `protobufjs`。
- **影响与边界**：仓库及本次独立工程的标准配置均为 `skipLibCheck: true`，该配置下类型检查、Vite 构建和首屏渲染通过；关闭后会影响严格检查依赖声明的消费者，不能只用仓库内类型检查判定此项已修复。
- **建议修法**：分别确认 Vue 声明生成器对多事件 `$emit` 交叉类型的兼容方案、VueUse 所需 DOM 类型版本，以及上游 SDK 的 `protobufjs` 运行时/类型依赖归属；在独立工程中保留 `skipLibCheck: false` 的回归入口。
- **关联 skill**：`uikit-release-build` / `uikit-sdk-adapter-architecture`

### [ ] D164. H5 相册/拍摄/视频/文件入口趋同，视频不可见且不能直接录像

- **现象**：企业微信等 Android WebView 中四个入口可能都打开同一个“安全访问”选择器；相册看不到已拍视频，视频入口不能直接录像。标准 H5 声明本身也存在缺口：相册只接受图片，视频没有 capture。
- **根因与边界**：`h5-input.vue` 相册为 `accept="image/*"` 且整批按图片发送，拍摄只有布尔 capture，视频为 `accept="video/*"` 无 capture。Android `WebChromeClient.FileChooserParams` 将 accept/capture 交给宿主处理，宿主可以不支持实时采集，因此纯前端无法保证所有 WebView 行为一致。
- **修复（2026-12-08，待真机验收）**：默认相册改为 `image/*,video/*` 多选并按 MIME/扩展名分流图片、视频、普通文件；拍摄与视频补 `capture="environment"`。`ChatConfig.input.mediaPicker` 新增按入口可选外部 hook，接入方自行决定是否接管并返回 `File[] | FileList`，未配置入口同步打开原生选择器；取消不回退、失败提示、混合相册分流均复用既有发送链路。点击时绑定来源会话，切换会话或组件卸载后丢弃 pending 结果，避免异步返回误发新会话。不识别 UA、不内置厂牌 SDK、不引入 MediaRecorder。
- **自动验证**：H5 input 与 media-picker 共 23 项测试通过，覆盖默认声明、混合类型、同步原生回落、指定入口接管、空结果、异常、重复选择、跨会话往返与卸载丢弃，以及混合批次串行发送和失败中断。2026-12-08 发布前复验通过，im 全量 343 项测试、类型检查与构建、demo 类型检查、docs API 引用检查均通过。
- **待真机验收**：Android Chrome、iOS Safari、企业微信 Android/iOS WebView 及接入方目标宿主；验证相册视频可见、直接拍照/录像、外部接管不双弹窗和上传成功。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-component-authoring`

### [ ] D163. 群缓存缺失时 `fetchGroupMembers` 的 owner 校正不会生效

- **现象**：直接拉取尚未进入群缓存的群成员列表时，即使群详情请求成功返回 owner，成员角色仍可能保持 `member`，影响群主展示与管理权限判断。
- **证据**：双 adapter `domain/group-domain.ts` 在缓存缺 owner 时调用 `fetchGroupInfo` 后重新读取 `getGroupById()?.owner`；但 `fetchGroupInfo` 只走 `updateGroup`，内部 store（websdk5 `adapter/internal-stores/group.ts:68`，webim4 同构）对不存在的群直接返回，不插入记录。现有测试预先 `setList`，未覆盖缓存完全缺失路径。该问题由 H5 修复最终独立审查发现，与 D162 无因果关系，未混入本批修复。
- **建议修法**：保留 `fetchGroupInfo` 返回值并用其 owner 完成校正，或让详情成功路径通过 `addGroup` 插入/更新缓存；双 adapter 同步修改，并增加从不调用 `setList` 的回归测试。
- **关联 skill**：`uikit-contact-group-capabilities` / `uikit-sdk-adapter-architecture`

### [ ] D160. 单会话满 300 条后 prepend 历史被整体裁剪，游标前进但界面无新内容

- **现象**：消息数达到 `maxMessageCount`（默认 300）后继续触顶加载，更老的一页历史合并排序后经 `slice(-maxMessageCount)` 被整体裁掉；界面仍显示原 300 条，历史游标却已前进，`hasMoreHistory` 可能继续为 true，反复触顶产生无可见结果的请求。
- **证据**：`store/message.ts` 的 `trim()` 固定保留最新 N 条，`prependMessages()` 对合并后的历史同样调用该裁剪；双 adapter 的 `fetchHistory` 都先写 store 再返回新游标。现有 `prependMessages 触发 trim 时被裁掉的新消息不登记索引` 测试也固定了新历史可能被裁的行为。
- **候选策略（需先定产品语义）**：① 历史翻页期间允许临时超出上限；② 保留可视窗口上下各 N 条而非全局只留最新；③ 满额后停止继续翻页并明确提示。不能用单纯调大默认上限掩盖。
- **关联**：D157 / [MESSAGE-VIRTUAL-SCROLL-REVIEW.md](docs/MESSAGE-VIRTUAL-SCROLL-REVIEW.md) R4。
- **关联 skill**：`uikit-message-rendering` / `uikit-store-composable`

### [ ] D157. 大量消息虚拟滚动：封顶后发送不置底、程序置底坐标失真与高度模型漂移

- **现象**：消息数超过 100 进入 `MessageVirtualList` 后，自己发送消息可能不自动置底；点击输入框或程序置底后出现断档/大面积空白，手动滚动一下又恢复。达到默认 300 条上限后，发送不置底成为确定性问题。
- **证据**：`modules/chat/message-list/message-list.vue` 仅以 `messages.length` 识别新消息，而 `store/message.ts` 满 300 条后增一删一，长度不变；`message-virtual-list.vue` 的 `scrollToBottom()` 将内部坐标写成未钳制的 `scrollHeight`，与真实 DOM `scrollTop` 不一致；可见区/padding 累加漏算 `gap`，实测行高却包含随当前末项变化的 padding，且虚拟模式无视口与行高 ResizeObserver 补偿。
- **方案**：见 [MESSAGE-VIRTUAL-SCROLL-FIX-PLAN.md](docs/MESSAGE-VIRTUAL-SCROLL-FIX-PLAN.md)。采用无依赖原生重构：尾部身份追加快照、统一 key/offsets 几何模型、真实 DOM 滚动状态、行与视口批量测量、prepend key 锚点；保持公开 props/emits/expose 契约，滚动期复杂度由约 `O(n)` 降为 `O(log n+k)`。
- **风险**：重点覆盖变高测量循环、满额批量追加未读、prepend 二次跳动、快速滚动 buffer 不足、模式切换 observer 重绑、rAF 卸载竞争与原生 scroll anchoring 双重补偿；性能指标须浏览器实测，不以复杂度分析代替。
- **实施进展（2026-11-30，尚未关项）**：已按方案完成追加识别、几何纯函数、真实 DOM 滚动同步、行/视口测量、prepend 锚点与滚动意图互斥；独立审查发现的 history-tip 锚点覆盖、实测二次跳动和定位竞争均已补测试修复。包内 184 项测试、im 类型检查/构建、demo 类型检查通过；直接组件 story 的桌面/移动视口追加置底、prepend、动态变高与 300 条 trim 通过。真实聊天页 SDK 收发、输入框、键盘、完整 H5 矩阵和性能对照尚未验证，因此保持未勾选。
- **复审修复（2026-11-30）**：修复 prepend 锚点不释放导致的外部滚动/程序置底/定位回拉，明确 bottom/index 优先于 preserve；补非底部头部 trim 保位、跨会话锚点清理、无 scroll 事件 DOM 同步、RO 按 key 精准重测、重复 key 告警降频和虚拟容器 overscroll 约束。普通↔虚拟切换按首个可见消息恢复，虚拟间距跟随真实密度变量，程序置底通过既有 `reach-bottom` 同步父组件。消息目录 6 个测试文件 / 54 项、im 全量 33 个测试文件 / 217 项通过，im 类型检查/构建和 demo 类型检查通过；桌面 story 完成 prepend→外部滚动→置底→定位，移动仿真有真实内容无空白。R4 独立为 D160，chatroom R9 未纳入；真实聊天页、完整 H5 与性能矩阵仍待验收。
- **真实 Demo 反馈（2026-11-30，仍未关项）**：用户按“压测脚本持续向指定群灌入 1000 条（5 条/秒）→ 客户端持续收消息时点击进入会话 → 上滑”仍观察到区域空白；说明已有组件与本地压力采样不能替代该真实时序验收，空白根因尚未定位，不能据此宣称 D157 已解决。另确认虚拟容器四向 padding 被移除时带走了左右内边距，已补 `padding-inline` 并增加回归测试，纵向仍由 spacer 几何计算。用户决定暂不新增压测，后续重新验收时需优先采集空白当帧的 DOM/滚动状态。
- **关联 skill**：`uikit-message-rendering` / `uikit-component-authoring` / `uikit-h5-adaptation` / `uikit-release-build`

### [ ] D156. 会话列表全量挂载，规划独立的虚拟滚动组件逐步替换

- **现状**：`conversation-list.vue` 对 `filteredConversationList` 直接 `v-for` 全量挂载并实例化 `ConversationItem`（含长按/弹层等）。压测实测：1004 条从列表更新到首个分片请求约 **0.7s**，1360 条约 **1.5s**（`easemob-uikit-im-logs-2026-11-18T09-14-48.log` 17:13:55.313→56.016；`09-54-39.log` 17:52:22.587→24.115），首屏挂载已是资料拉取之后的下一瓶颈。
- **为什么不能直接改**：`#item` 插槽允许业务接管任意高度内容，默认项又是 `Cell auto-height`；`useArrowNavigation` 按索引遍历 DOM、`useInfiniteScroll` 与 `usePullRefresh` 绑定滚动容器、`scrollIntoView`（置顶/搜索定位）依赖目标项在 DOM 中，sticky body/footer 槽也基于当前滚动结构。直接虚拟化是公共组件契约级改动，回归面大。
- **临时口径（不是最终设计）**：`PRESENCE_SUBSCRIBE_LIMIT = 100`（只订首屏前 100 个单聊 presence）与 `syncConversationMuteStates` 首轮 `会话数/20` 次请求，都是“全量挂载”前提下的收敛手段；虚拟化落地后应改为“按可见范围订阅/查询”，届时同步下调/移除这两个上限。
- **计划**：新开发并列组件（如 `EmConversationListVirtual`），**复用**现有 props/emits/slots 契约与 `useConversation`、`domains.userInfo|presence`、`syncConversationMuteStates` 等数据层能力，不复制分片/退避/去重逻辑；与旧组件并存、业务按需替换，旧组件保留到新组件验收完成。
- **前置决策**：`#item` 高度契约三选一——① 固定高度；② 业务必须自报高度；③ ResizeObserver 动态测量。该决策直接影响工期、是否引入虚拟滚动依赖，以及是否属于公开 API 变更，需先出设计文档。
- **备选（若新组件排期前仍需优化）**：首屏只挂前 50 条 + 底部 IntersectionObserver 增量（保留 DOM 顺序与插槽契约，约 1–2 天）；或先加 `content-visibility: auto` + `contain-intrinsic-size` 兜底（约 0.5 小时，只省布局/绘制，不省挂载与请求）。
- **验收口径**：2000 条会话首屏挂载 < 100ms；滚动无明显白屏/掉帧；切 tab、搜索、置顶、键盘导航、下拉刷新、`scrollIntoView` 全回归通过；仅可见项触发 userInfo/presence/mute 请求；新旧组件对业务暴露的 API 契约一致；`PRESENCE_SUBSCRIBE_LIMIT` 的临时上限有明确去留结论。
- **关联 skill**：`uikit-component-authoring` / `uikit-h5-adaptation` / `uikit-store-composable` / `uikit-sdk-adapter-architecture`

### [ ] D153. 根 vitest 配置缺 `@vitejs/plugin-vue`，3 个 `.vue` 测试套件无法收集

- **现象**：从仓库根执行 `pnpm exec vitest run packages/...` 时，`uikit-provider.test.ts` / `image-viewer.test.ts` / `h5-input.test.ts` 三个套件收集失败：`Failed to parse source for import analysis ... Install @vitejs/plugin-vue to handle .vue files`。根目录没有 vite/vitest 配置加载 Vue 插件；按包/目录单独跑时由包内 vite 配置接管才正常。
- **影响**：全量测试命令不能作为门禁，`.vue` 组件相关断言默认被跳过；本轮用户资料加固只能在「按目录 run」下证明 390 条可运行用例通过。
- **建议修法**：根新增 `vitest.config.ts`（`@vitejs/plugin-vue` + workspace include，或改用 vitest projects 配置），使 `pnpm test` 能收集 `.vue`；在此之前门禁命令显式写「按包/目录 run」并在计划里注明。
- **关联 skill**：`uikit-lint-governance` / `uikit-release-build`

### [x] D152. 用户资料回退触发过宽且合批缺少 100 人分片

- **现象**：群会话摘要已由 SDK 填入发送者昵称时，会话项仍对 `lastMessageFrom` 主动拉取并订阅资料；全量会话项在同一 tick 合批后未按服务端 100 人上限拆分。线上样本中 `getUserInfoByAttribute` 截断前已有 204 个不重复 userId，随后 `/metadata/user/get` 返回 400（既有截图为 `exceed allowed batch size 100`）。
- **证据**：`conversation-item.vue` 原先把所有群会话 `lastMessageFrom` 直接交给 `useUserInfo`，只有原始 `${lastMessageFrom}: ` 前缀才真正消费异步昵称；单聊已有 `sdkNameSufficient`，群聊缺少同等判断。websdk5/webim4 `UserInfoDomain.flushFetchQueue()` 只合批不分片，websdk5 订阅/退订存在同类上限风险。204 的主来源高概率为群会话发送者，但 SDK 日志没有调用方标签，仍需在同场景用 store 集合对账，不能当作已完全直证。
- **修复（2026-11-18，基线 `79cc4c31`）**：群会话仅在摘要仍展示原始 userId 且需要展示发送者时回退，草稿/已有昵称/单聊/`showSenderName=false` 不触发；双 adapter 拉取与 websdk5 订阅/退订按 100 顺序分片并隔离失败；`enableUserInfo=false` 在 websdk5 初始化时硬关闭自动同步，保留 `enableUserInfoSync` 子开关。
- **加固（2026-11-18）**：own 经真实 `fetchOwnInfo` 独立链路拉取（adapter 可选能力，缺省回退单 ID `fetchUserInfos`）；**仅 websdk5** 对网络/超时与 429/5xx 退避重试一次（4.x 无自动同步且错误码/缓存能力不同，不重试，只做单片失败标记；4.x 唯一资料 REST 入口已保证 100 分片）；离线发起的拉取标记失败、重连清理后由响应式 composable 补拉；1600 会话级熔断、1601 仅当前分片失败；日志增加 source、code/httpStatus/reason/message；会话/联系人/群成员（含抽屉宫格、群管理 5 类名单）与消息气泡/引用/置顶/合并消息不订阅陌生人资料；websdk5 优先复用 runtime/summary 缓存并按实际字段标记；`UiConversation` 新增可选 `lastMessageSenderName` 解耦摘要格式，摘要就地更新路径同步写 sender 字段。
- **边界**：SDK 缓存命中属性视为本地展示权威，缺失属性仍 REST；运行期 Provider 开关不会重建 SDK 单例或修改既有自动同步配置；联系人全量预取与列表虚拟化不在本轮扩大修改。
- **UIKit 侧收口版本**：`contract 1.6.0` / `core 2.14.0` / `websdk5 1.7.0` / `webim4 1.5.0` / `im 3.14.0`。
- **关联 skill**：`uikit-user-attribute-extraction` / `uikit-provider-config` / `uikit-sdk-adapter-architecture`

### [ ] D151. 双 adapter `fetchGroupMembers` 返回管理员角色合并前数组

- **现象**：`addGroupAdmin()` 成功后重新调用 `fetchGroupMembers()`，业务读取 `result.list` 仍看到目标成员为 `member`，但 store 中已合并为 `admin`。
- **证据**：websdk5 / webim4 的 `GroupDomain.fetchGroupMembers()` 均在 `setGroupMembers` 与首屏 `syncGroupAdmins` 后返回 SDK 原始 `members` 局部数组，未读取合并后的缓存；adapter 内置 store 的首屏覆盖与分页追加还会先把已缓存 `admin` 冲回 `member`。
- **修复**：已于 2026-11-10 修复。双 adapter 的内部 store 补齐 `getGroupMembers()` 并在写入时保留已缓存管理员角色，Domain 按 `userId` 将缓存角色合并到当前 SDK 页后返回；公开 `GroupMemberPage` 签名、当前页成员顺序和分页元数据不变，不新增 SDK 请求。新增双端 `domain/__tests__/group-members.test.ts`，使用真实内部 store 覆盖 `addGroupAdmin → 首页重查`、游标追加及不混入其他分页缓存，均已验证 RED → GREEN。
- **复发复核与追加修复（2026-12-01）**：用户导出日志确认 21+ 人场景反复请求成员首页且均 HTTP 200，但日志无响应 body；截图直接显示 20 条、`hasMore=true`、`cursor=undefined`。根因是 websdk 5.2.1 的 `normalizeGroupMemberListResult` 未透传服务端 cursor，且仅用 `count >= pageSize` 推导 hasMore；SDK 归一化现保留空/非空 cursor，有 cursor 时以其判断 hasMore，并补 REST/manager 回归及 E2E 强断言。角色侧新增 21 人（首页 20 条原始 member）双 adapter 回归，确认 admin 合并有效、owner 在详情未缓存时仍为 member；Domain 现复用去重后的群详情请求补齐 owner 并校正缓存，im store 在详情晚到时同步新旧群主且不影响 admin，管理员同步失败增加带 groupId 的 warn。公开签名与分页返回结构不变；owner 缺失时允许新增一次去重详情请求，替代上轮“不新增请求”的局部约束。
- **真实协议复核与二次追加修复（2026-12-02）**：真实 22 人群 `331660169117697` 证明上轮只覆盖了「响应带 cursor」的情况，并非完整根因。旧 `pagesize` 请求返回混合角色对象但不返回 cursor，导致第二页重复首页；v3 正确游标协议为 `limit + cursor`，其响应为仅含普通成员的字符串数组，owner/admin 需单独合并。SDK 现按 v3 发送 `limit`，兼容字符串成员并以 `limit` 判断末页，同时保留旧对象条目和空/非空 cursor。另发现重复首查会被普通成员结果覆盖掉已合并的 owner/admin：websdk5 Domain 在权威 owner 不在结果中时显式补齐，adapter 内部 store 与生产 Pinia store 均保留未出现在当前页的已同步 admin。真实页面最终显示 1 群主 + 4 管理员 + 17 普通成员（含旧请求漏掉的 `lp1`/`hfp`），不再错误展示「加载更多」。
- **待办（2026-12-02，等待 SDK 发布）**：SDK 与 UIKit 源码修复及本地验证已完成，但 demo 当前使用 npm `easemob-websdk@5.2.1`，核心修复需等待包含该改动的 SDK 正式版本发布后再接入联调，故重新打开本项。发布后需运行 UIKit 类型检查、构建与相关回归，并使用**普通成员超过 20 人**（不含 owner/admin）的群补做真实非空 cursor 下一页验收；现有 22 人测试群仅含 17 个普通成员，只能验证末页，不能覆盖真实翻页。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-contact-group-capabilities`

### [ ] D133. 存量业务弹窗（14 个）自绘壳未收敛到升级后的 `EmModal` / `EmContactTransferModal`

- **现象**：2026-09-14 前基础 `EmModal`（core）能力太薄（居中标题、无 ×、无分割线、无 footer slot、等宽铺满按钮），导致 14 个业务弹窗全部基于 `EmPopup` 自绘壳，header/footer/关闭按钮/移动端 bottom 回落 CSS 在 6+ 文件逐字重复，4 处（`block-list-add-modal`、`mute-list`、`block-list`、`presence-selector`）甚至用原生 `<button>` 手写按钮样式绕开 `EmButton`。
- **现状**：`EmModal` 已按设计稿升级（左对齐标题 + 右上 × + header 分割线 + 右对齐 pill 按钮[确认左/取消右] + `footerAlign="stretch"` 兼容旧布局 + 内置移动端 bottom 回落 + `title/icon/footer` 插槽 + `width`）；`EmButton` 新增 `type="outline"` 与 `pill`；新增穿梭框弹窗 `EmContactTransferModal`（`modules/contact/contact-transfer-modal.vue`）收编左右双栏 + 字母索引条 + 已选 × 移除结构。
- **待收敛清单**：
  - 二次确认类（10 处 EmModal 旧用法）：视觉自动跟随新默认，需逐个目视回归确认；
  - 自绘壳弹窗：`forward-modal` / `message-search-modal` / `group-read-receipt-modal` / `combine-message-modal` / `new-chat-modal` / `block-list-add-modal` / `chat-info-drawer-member-remove-modal` / `group-management-section` 二级面板 / `presence-selector-modal` 迁到 `EmModal`（`show-footer=false` + 自绘内容或标准 footer）；
  - 穿梭结构：`create-group-modal` 已迁到 `EmContactTransferModal`（见 2026-09-28 进度 2）；`invite-member-modal` 暂不迁移——其 PC 形态为单栏列表（无右栏已选区），迁入双栏穿梭框会改变 PC 交互与视觉，违反「迁移不改 PC 端现状」约束，留待产品确认 PC 形态后再议；
  - 原生 `<button>` 手写按钮 4 处全部换 `EmButton`。
- **进度（2026-09-14）**：`new-chat-modal` / `block-list-add-modal` / `add-contact-modal` 已迁 `EmModal`；`EmModal` 新增 `confirmDisabled` / `confirmLoading` / `confirmAutoClose` / `bodyFlush` props 承接异步表单与列表贴边场景，`block-list-add-modal` 原生 button 已清除。
- **进度（2026-09-16）**：`EmModal` 外壳/header/body/footer 度量按「新-Demo」Figma pop 组件（6 节点、统一宽 719）精确校准——header 60px/标题 18·500、body 56·48+18px、图标 72、footer 80·右 22·gap 12、去外壳描边；story 四设计变体宽度 920→719，Form 变体改 `bodyFlush` + 自绘表单项 padding；11 处二次确认弹窗宽度 540→719（core 2.7.1 / im 3.6.1）。
- **进度（2026-09-28）**：`chat-info-drawer-field-edit-modal` 已迁 `EmModal`（`bodyFlush` + 标准 footer，`confirmAutoClose=false` 由父组件保存成功后关闭，对外 props/emits 不变；自绘壳/title/footer 样式删除，白得移动端 bottom sheet 回落与 safe-bottom）。同期 `EmModal` 移动端口径修正：footer 强制 `stretch` 等宽铺满且按钮翻转为「取消在左、确认在右」（PC 保持确认左/取消右右对齐不变），布局决策抽出为纯函数 `components/modal/modal-layout.ts`（含单测）；确认/通知类（`type` 非 `default`）H5 不再回落 bottom sheet、保持居中（`shell` 相应为 false，宽度按视口留边收敛）；`EmPopup` bottom 形态与 `create-group-modal` / `invite-member-modal` / `chat-info-drawer-member-remove-modal` / `forward-modal` 移动端 sheet 高度补 `dvh` 兜底。
- **进度（2026-09-28，其二）**：`create-group-modal` 已迁到 `EmContactTransferModal`（穿梭结构项核销），对外 props/emits/slots（`show`/`config`/`createFn`、`update:show`/`created`、`#body`/`#footer`）全部保持兼容；群名称/描述表单与群设置区经新增的 `#panel-top` 插槽注入，错误提示走 `#notice` 插槽。`EmContactTransferModal` 自身 H5 重构：移动端（isMobile 768px 单一口径，消除原 640px media query 双轨）改全屏单栏范式——`EmModal` 新增 opt-in `mobileFullscreen` prop、`EmPopup` 新增 opt-in `fullscreen` prop（仅 bottom 形态生效，100dvh + safe-top，突破默认 80dvh 上限，不改全局默认）；已选区改为顶部横向头像条（点击移除），已选搜索框移动端移除（PC 保留并用专 key「搜索已选成员」），footer 移动端只留通栏主按钮「确认 (n)」（0 人禁用），键盘弹起时容器按 `keyboardHeight` 加底部 padding 保证完成键可见；字母索引条支持按住滑动连续定位（触摸映射纯函数 `alphabet-nav.utils.ts` + 单测，滑动时瞬时滚动避免平滑滚动排队），触摸热区由 16px 加宽到 24px（视觉保持纤细）。原「内容 85dvh 超过外壳 80dvh 导致确认按钮被裁」的确定性 bug 随全屏化自然消除。
- **关联**：`uikit-component-authoring` / `uikit-styling-theming`；设计稿 Modal 五形态（Shuttle/Form/Text/Text-Icon 左/Text-Icon 居中）已落到 `modal.story.vue` 与 `contact-transfer-modal.story.vue`。

### [ ] D134. `chat.vue` 单聊抽屉「添加 → 发起群聊」弹窗硬编码，宿主无法接管（D120 同类缺口）

- **现象**：`modules/chat/chat.vue` 硬编码渲染 `<CreateGroupModal v-model:show :config="{ initialSelectedIds }" />`（约 L1504），未像 `#invite-member` / `#forward` 那样包插槽，也不透传 `createFn`。宿主只能通过两条旁路接管创建动作：会话列表 `#create-group` 插槽（ConversationList → ConversationContainer 已透传）或 `EmContactContainer` 的 `@create-group` 事件自绘弹窗；单聊抽屉这条入口无任何 demo/业务层接管点。demo 为实现「群名 = 群组 + 创建日期时间」在 `demo-page.vue` 用 `create-fn` 委托 `useGroup().createGroup` 覆盖了会话列表/通讯录入口，抽屉入口仍走默认自动群名。
- **建议修法**：`chat.vue` 该弹窗补 `#create-group` 插槽（scope 提供 `show` / `initialSelectedIds` / `close`，仿 `#invite-member`），`EmChatContainer` 透传；或把 `createFn` 下沉为 Provider/chat 级配置一次性覆盖所有入口。
- **附带观察**：`create-group-modal.vue` 的 `createFn` 接管后，弹窗仍用 `finalName`（自动群名）写本地会话（`stores.conversation.addConversation`），与服务端实际群名不一致，需等会话同步纠正；若 `createFn` 成为公开推荐路径，弹窗应改用 `params.name` 或回调结果回填。
- **关联**：D120（插槽/Props 可控性矩阵）/ D133（`create-group-modal` 壳收敛）；demo 侧实现见 `apps/demo/src/demo-page.vue` `demoCreateGroup`。

### [ ] D150. 后端大小写混写 userId 的登录兼容（临时）

- **现象**：后端整改期允许注册大小写混写的 userId；使用原始 ID 登录后，发送消息可能报 `serverCode: 7 / payload from must same as message from`。
- **证据**：`uikit-sdk-websdk5/src/adapter.ts` 与 `uikit-sdk-webim4/src/adapter.ts` 的 `login()` 原先均把业务传入的 userId 原样交给 SDK 并写入当前用户 store，登录态与消息发送者可能出现大小写不一致。
- **兼容落地（2026-11-05）**：契约包新增 `normalizeLoginUserId()`，双 adapter 在登录边界统一转为纯小写并输出包含原值/归一化值的 warn；SDK 登录参数与当前用户提前记账均使用归一化值，token 和其他场景用户 ID 不变。定向测试覆盖混写、全大写、纯小写及失败清理。
- **后续**：这是后端账号规范整改期的临时兼容，不是后端根因修复；后端统一账号规范后评估保留或移除，若业务允许仅大小写不同的独立账号则不应使用该策略。
- **关联 skill**：`uikit-sdk-adapter-architecture`

### [ ] D149. SDK 5.2 `multi_body` 复合消息接入与双端在线验收

- **目标**：支持 2～20 个有序 text/image/file/voice/video/location/custom 分段的一条消息；与 combine 合并转发保持独立。
- **实现（2026-11-06）**：SDK lockfile 升至 5.2.0；中立类型/guard/capability/domain 已落地，websdk5 支持七类发送、下载和原对象重试，websdk4 完全不支持。新增共享摘要、逐段搜索、数组持久化、`EmMultiBodyMessage` 与公开文档。发送端收敛为 PC-only：`rich` 支持多图 inline 混排，图片最大 240×160px 等比展示，视频/文件以带名称、大小与删除按钮的 inline atom 卡片插入光标并按文档顺序发送；`simple` 在文字下方提供图片/视频/文件待发送区，并按附件粘贴/选择时的文本光标位置拆分前后文本，增删文字后同步修正顺序；单附件无文字仍发普通消息，多内容走统一 `multi_body` 漏斗。复合复制同时写 `text/plain` 与带 UIKit 标记的 `text/html`，rich 粘贴可还原文本/图片/视频/文件及顺序，远端资源直接复用 `originalUrl`，其他类型或异常数据走纯文本兜底。发送绑定原会话/草稿版本/引用，成功且版本未变才清草稿，预览 URL 在发送 settle 后按引用回收；视频先占位后补元数据并做代际校验。旧 PC/H5 分段弹窗已删除，H5 不提供复合编辑/发送入口但保留接收渲染与逐段下载；复合媒体按可用宽度等比收缩，内层媒体圆角为外层气泡的一半。
- **复合草稿（2026-11-06）**：PC simple/rich 在页面内切换会话可保存并恢复文字、图片、视频、文件、@提及及顺序；会话列表按分段顺序展示 `[图片]文字` 等摘要，附件-only 草稿有效。完整快照使用独立内存缓存，`UiConversation.draft` 仍只保存字符串摘要；旧 `saveDraft/loadDraft` API 不变，`draftStorage=local/session` 刷新后仍只恢复文本。恢复与发送 settle 的 Blob URL 回收会检查缓存引用，模式不匹配时降级恢复文本。
- **本轮验证**：uikit-im 13 个测试文件 96/96 通过（含快照、摘要、缓存替换/清理与 storage 降级），uikit-im 类型检查与构建、demo 类型检查、API 生成 69/69 与引用校验通过。demo 未发送消息，已实测 simple `[草稿][图片]哇达哇` 与 rich `[草稿]图前[图片]图后`，两种模式切回后均恢复图片和文字；其余页面级边界矩阵由用户自行验收。`packages/` 全量测试另有既有 `uikit-core/image-viewer.test.ts` 缺少 Vue 插件的解析失败，与本轮改动无关。
- **验证**：uikit-im 包级测试及 websdk5 multi_body domain 测试合计 76/76 通过；新增 simple 分段保序、文字插入/删除后的锚点修正、rich 内联附件顺序与原始 File 缺失保护、结构化剪贴板 round-trip/异常降级与远端图片输入回归。UIKit 类型检查与构建、demo 类型检查、API 文档生成与校验通过。独立代码审查发现的跨会话误发/清草稿、上传中新输入误清、视频元数据晚到、附件态高度和 URL 提前回收问题已修复并回归。demo 已实测 simple 图片 + 文字只产生一条复合气泡、单文件无文字发普通文件消息；rich 编辑器内已确认图前文字、inline 图片、图后文字顺序。
- **待完成**：rich 在线发送在浏览器自动化中持续 pending，未确认成功；视频缺少本机可用素材，未做真实上传。本轮 H5 出界、半半径圆角、simple 粘贴顺序、rich 图片缩放与内联附件卡片、复合复制粘贴只完成代码和自动检查，未做修复后的在线/触屏视觉及真实系统剪贴板验收。PC/H5 双账号在线发送、漫游回归、上传失败重试、simple 多附件/视频在线发送与真实触屏键盘验收尚未完成，不能据此关闭本条。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-message-rendering` / `uikit-tiptap-editor` / `uikit-h5-adaptation`

### [x] D148. 双 adapter 组合根超过 1600 行，职责混杂难以维护

- **现象**：`uikit-sdk-websdk5/src/adapter.ts` 与 `uikit-sdk-webim4/src/adapter.ts` 同时承载内部 store、repository 转发、配置兼容、Domain 装配和连接生命周期，分别约 1633 / 1669 行。
- **修复（2026-11-06）**：按方案 B 纯结构拆分，双包同构新增 `adapter/internal-stores/`、`adapter/repositories/`、`adapter/config.ts`，事件依赖兜底归入 `event/deps.ts`；组合根保留初始化守卫和生命周期，分别降至 460 / 490 行。公开 API 与 SDK 差异不变，未做跨 SDK store 抽象。
- **约束**：根 `eslint.config.js` 对组合根及上述新增模块启用 `max-lines=500`（空行/注释同计）；501 行 stdin 反例已验证会报错。架构 skill 同步登记目录职责与行数约定。
- **验证**：三包 25 个测试文件 208/208 通过；contract / websdk5 构建与 adapter 隔离通过。webim4 当前构建受并行 multi_body 预览标签缺失阻塞，与本次拆分无关；未借重构修改该功能。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-lint-governance`

### [x] D20. `Avatar` shape 在卡片与列表项中被硬编码，未遵循主题 `avatarShape`

- **现象**：`UserCard` 硬编码 `shape="circle"`、`GroupCard` 硬编码 `shape="square"`，`ContactItem*` / `GroupItem*` / `ContactList` / `GroupList` 的 `avatarShape` 默认值也硬编码为 `'circle'` / `'rounded'`。当用户通过主题设置把头像改成方形/圆角时，名片和列表项不会跟随变化。
- **证据**：`components/user-card/user-card.vue` L99 `shape="circle"`；`components/group-card/group-card.vue` L64 `shape="square"`；`modules/contact/contact-list.vue` L112 `avatarShape: 'circle'`；`modules/contact/contact-item.vue` L31 `avatarShape: 'circle'`；`modules/contact/contact-item-default.vue` L38 `avatarShape: 'circle'`；`modules/group/group-list.vue` L106 `avatarShape: 'rounded'`；`modules/group/group-item.vue` L32 `avatarShape: 'rounded'`；`modules/group/group-item-default.vue` L38 `avatarShape: 'rounded'`。
- **建议修法**：移除上述硬编码，默认值改为 `undefined`；`Avatar` 组件在 `props.shape` 为 `undefined` 时会自动读取 `themeStore.avatarShape`。`contact-item-default` / `group-item-default` 内部把 `rounded` 映射为 `square` 的逻辑保留，但 `undefined` 时返回 `undefined` 交给 `Avatar` 处理。
- **修复**：已于 2026-07-29 修复。涉及文件：`user-card.vue`、`group-card.vue`、`contact-list.vue`、`contact-item.vue`、`contact-item-default.vue`、`group-list.vue`、`group-item.vue`、`group-item-default.vue`。
- **关联 skill**：`uikit-styling-theming` / `uikit-component-authoring`

### [x] D3. 主题 token 漂移：大量硬编码颜色 / 圆角 / 动效时长

- **现象**：库的样式契约是「只用 `var(--uikit-*)` token」，但组件 `<style>` 里散落 **140 处 hex + 51 处 rgba** 字面量，还有 ~50 处硬编码 `transition` 时长绕过动画开关。
- **证据（worst offenders）**：`modules/chat/multi-select-bar/multi-select-bar.vue`(16 hex)、`modules/chat/message-item/message-bubble-wrapper.vue`(10)、`components/input/input.vue`(10)、`modules/conversation/conversation-item.vue`(7)、`modules/chat/drawer/chat-info-drawer.vue`(7)、`components/avatar/avatar.vue`(6)、`components/button/button.vue`(5)。多处手抄 theme 值（`#e5e7eb`≈border ×20、`#f3f4f6`≈bg-secondary ×16、`#fff` ×28），还引入了不在色板里的 `#5f6df3/#3b82f6/#007aff/#155eef/#ef4444/#ff4d4f`。2026-07-28 复核补充（暗色必现）：`components/user-card/user-card.vue:281,287` 与 `components/group-card/group-card.vue:185,191` action 按钮 `#f3f4f6`/hover `#e5e7eb`；`components/action-sheet/action-sheet.vue:84,99,109` 分隔线与按下态 `#f3f4f6`；`components/user-card/user-card-modal.vue:226`、`components/group-card/group-card-modal.vue:144` loading 遮罩 `rgba(255,255,255,0.7)`（暗色下盖白幕）；名片 banner 渐变 `#4f8cff/#2b6bf3/#7a5cff`（`user-card.vue:179`、`group-card.vue:128`）不跟随 primary token。
- **建议修法**：批量把颜色/圆角/时长替换为已存在的 `--uikit-*` token（缺 token 先加进 `src/theme/index.css`）；动效改用 `var(--uikit-anim-duration/easing)`。可分模块逐个清。
- **进展**：2026-08-05 主题 Phase 1 已清理 worst offenders（multi-select-bar / message-bubble-wrapper / input / conversation-item / chat-info-drawer / avatar / button / action-sheet / emoji-picker / user-card / group-card / presence-selector / icon-button）中的裸 hex、硬编码圆角与 transition，新增 `--uikit-shadow-sm` token。剩余非高频文件中的散落 hex 仍待继续清理。
- **进展 2（2026-08-15）**：精确统计裸 hex（排除 var fallback 后）约 82 处，本轮清理两块：
  1. **白色文字/背景**（41 处 `#fff`/`#ffffff`）：新增语义 token `--uikit-text-inverse: #ffffff`（浅色+暗色均恒白，强调色/彩色背景上的文字：按钮/badge/toast/播放按钮/头像等 21 个文件）；`background-color: #fff`（4 处）→ `var(--uikit-bg-elevated)`；模板内 `color="#fff"` prop（video-message）保留。
  2. **危险色**（9 处裸 `#ef4444`）→ `var(--uikit-danger-color)`（含 3 处 JS 动态样式 `color: 'var(--uikit-danger-color)'`，Vue 内联 style 支持 CSS 变量）；同时清理了 fallback 形式被全局替换误产生的自引用嵌套 `var(--uikit-danger-color, var(--uikit-danger-color))`。
  - **剩余约 33 处**：状态标签浅色（`#fef2f2`/`#dbeafe`/`#d1fae5`/`#fecaca` 等 role/status 徽章）、名片 banner 渐变（`#4f8cff`/`#2b6bf3`/`#7a5cff`，D3 证据提及不跟随 primary）、`#2563eb` 等——需新增状态/渐变 token 或按语义决策，留待 D3 收尾续做。
- **修复（2026-08-15 收尾完成）**：第三轮清理剩余状态色——**零新增 token 方案**：role/status 徽章（owner/admin/muted/blocked/allowlist、declined/accepted 状态、danger/accept/reject 按钮）全部改用已有 `--uikit-*-rgb` 派生 rgba 浅色背景/边框（`rgba(var(--uikit-warning-rgb), 0.12)` 等）+ `var(--uikit-*-color)` 文字，**自动跟随主题色、暗色自然适配**；涉及 `group-member-list-item.vue`（13 处）、`chat-info-drawer-member-cell.vue`（owner/admin）、`join-request-list-item.vue`（状态+按钮）、`allow-list-item.vue`（danger 按钮）、`group-management-section.vue`（toggle 开关灰 → `--uikit-border-color`）、`voice-panel.vue`（border → `--uikit-border-color`）。
  - **有意保留（全仓最后 4 处裸 hex）**：名片 banner 渐变 `#4f8cff/#2b6bf3/#7a5cff`（user-card/group-card，品牌渐变视觉，不跟随主题为设计选择）、avatar 无头像随机占位色板（5 色，加 token 无意义）、video-message 模板 Icon prop `color="#fff"`（非 CSS）。
- **关联 skill**：`uikit-styling-theming`

### [x] D4. 组件引用了「未定义」的 `--uikit-*` 变量，永远走 fallback 且 fallback 互相不一致

- **现象**：组件里引用了 `theme/index.css` 与 `store/theme.ts` **都没有定义**的变量名，只能永远渲染 inline fallback；而不同文件对同一变量给的 fallback 还不一样。
- **证据**：`--uikit-text-tertiary` / `--uikit-bg-tertiary` / `--uikit-bg-active` / `--uikit-primary` / `--uikit-primary-hover` / `--uikit-primary-rgb` / `--uikit-danger-rgb` / `--uikit-border` 均未定义。例：
  - `var(--uikit-bg-tertiary, #f0f0f0)`（combine-message）vs `var(--uikit-bg-tertiary, #e8e8e8)`（multi-select-bar）。
  - `var(--uikit-primary-rgb, 59,130,246)`（conversation-item）——这是蓝色，和真实 primary `hsl(203,100%,60%)` 色相都不符，焦点色调永远是错的。
  - `var(--uikit-text-tertiary, #c0c4cc)` vs `var(--uikit-text-tertiary, var(--uikit-text-secondary))` 两种 fallback 策略并存。
  - 2026-07-28 复核：`--uikit-text-tertiary` / `--uikit-bg-tertiary` 已在 `theme/index.css:11,16` 定义（本条部分描述已过时）；`--uikit-primary-rgb` 已在 `theme/index.css:23` 定义但固定 `59, 130, 246`（蓝），既不等于默认 primary `hsl(203,100%,60%)`，且 `store/theme.ts:111` 改主题色时不同步重算 → cell 契约 pinned 态 `rgba(var(--uikit-primary-rgb), 0.04)` 永远是错误的蓝。
- **建议修法**：确定这些语义 token 是否该存在——该存在的补进 `theme/index.css`（含暗色），不该存在的替换为既有 token；统一 fallback。
- **修复**：2026-08-05 主题 Phase 1 完成：`theme/index.css` 已统一定义上述变量（含暗色）；`store/theme.ts` 新增 `--uikit-primary-hover` 运行时同步，确保改主题色后别名与 `rgba(var(--uikit-primary-rgb), α)` 同步；worst offenders 中的不一致 fallback 已统一或移除。
- **追记**：2026-09-14 核销同类复发——`--uikit-drawer-close-color` / `--uikit-drawer-action-btn-color` / `--uikit-drawer-field-action-color` / `--uikit-member-name-color` 四个变量只在组件侧引用、从未定义，暗色下抽屉图标与群成员名恒黑不可读；已补进 core `theme/index.css`（`:root` + 暗色段），并将成员状态标签硬编码色（禁言 `#A9AEB2` / 拉黑 `#484D51`）一并 token 化（`--uikit-member-tag-muted/blocked-color`，底色改 color-mix 派生）。
- **关联 skill**：`uikit-styling-theming`

### [x] D5. `loaded + explicitCount` 计数模式只落地了一半

- **现象**：contact/group store 已用「加载后 count 派生自 list.length，未加载用轻量 explicitCount」（本轮刚修的响应式 bug），但 conversation/message store 没有等价物；`conversation` 的 `hasMoreConversations` 甚至恒为 `false`。
- **证据**：`explicit*Count` 仅存在于 `store/contact.ts`、`store/group.ts`；`store/conversation.ts` 有 `conversationsLoaded` 但无 count，`hasMoreConversations = computed(() => false)`。
- **建议修法**：确认 conversation/message 是否也需要对外总数；需要则对齐同一模式；`hasMoreConversations` 恒 false 若是占位要么接真值要么标 TODO。
- **修复**：已于 2026-07-28 修复。分页断裂部分已修：`fetchContacts/fetchGroups` 把 dataSource 返回的 `hasMore/cursor` 落 store，`loadMore` 传 cursor 并改用 `appendContactList/appendGroupList`（详见 D43）；conversation-container 死 props 与 contact-container 废弃 props 兼容同步修复（见 D65/D66）。`hasMoreConversations` 恒 false 为**有意保留**——SDK 无服务端会话分页能力，会话列表本就全量在本地，代码中已加注释说明该取舍。
- **关联 skill**：`uikit-store-composable`

### [x] D6. composable 绕过 `useUIKit()` 直接取 store

- **现象**：feature composable 约定通过 `useUIKit().stores` 拿 store，但个别直接 `useXxxStore()`，造成状态来源不统一。
- **证据**：`composables/use-blocklist.ts` 直接 `useContactStore()`，同时又从 `useUIKit()` 取 `client/dataSource/features`，重复了 contact composable 已暴露的状态。（`use-theme.ts`/`use-ripple.ts` 直接 `useThemeStore()` 属可接受，因为 theme 是单独 provide 的。）
- **建议修法**：`useBlocklist` 改为经 `useUIKit().stores.contact`；或明确 theme 之外一律走 context。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`composables/use-blocklist.ts:16-17` 已 `const { client, dataSource, features, stores } = useUIKit()` + `const contactStore = stores.contact`，黑名单读写全部走 context，无直接 `useContactStore()`。
- **关联 skill**：`uikit-store-composable`

### [x] D7. `auto-imports.ts` 与实际导出漂移，无守卫

- **现象**：`src/auto-imports.ts` 是手工维护的 13 个「主 hook」白名单，与 `composables/index.ts` 的 28 个导出没有任何同步机制，已经漂移。
- **证据**：`usePresence`、`useBlocklist` 是完整 feature composable 却未登记；另有 `useMessageSend/History/Actions`、`useContactFilter/Sort/Group`、`useGroupFilter/Sort`、`useQuote`、`usePullRefresh`、`useRipple`、`usePinyin`、`useUIKitStorage` 未登记（部分是刻意，部分是漏）。
- **建议修法**：决定哪些属「对外主 hook」并补齐；理想加一个生成/校验脚本从 `index.ts` 派生 auto-imports 列表，杜绝再漂移。
- **修复**：已于 2026-08-15 修复。
  1. **白名单补齐**：`src/auto-imports.ts` 扩到 **34 个业务主 hook**（新增 `useMessageSend/useMessageHistory/useMessageActions`、`useContactFilter/useContactGroup/useContactSort`、`useGroupFilter/useGroupSort`、`usePullRefresh`、`useChatPlugin`、`useResizable`，补全 `usePresence`/`useBlocklist`），排序归一；排除名单明确为内部实现细节（`usePinyin`/`useRipple`/`useQuote`/`useUIKitStorage` 及附属工具函数等 23 个，业务侧显式 import）。
  2. **校验脚本防漂移**：新增 `packages/uikit-im/scripts/check-auto-imports.mjs`——从 `composables/index.ts` 派生导出并剔除排除名单，与白名单比对，**漏登记硬失败**（`extra` 仅提示，允许 locale 等其他模块的合法登记）；已挂载到 `build` 前置（与 `check-icon-refs` 并列），也可单独跑 `pnpm -F @easemob-community/uikit-im auto-imports:check`。
- **关联 skill**：`uikit-store-composable`

### [x] D17. `updateUploadProgress` 未实际更新上传进度值

- **现象**：`updateUploadProgress` 接收了 `_percent` 参数（前缀 `_` 表示未使用），只做了 `{ ...msg }` 展开，没有将 `percent` 赋值到消息的 `progress` 字段。上传进度永远不会反映到 UI。
- **证据**：`store/message.ts` L156-L158，`_updateMessageById(localId, msg => ({ ...msg }))` 未写入 `progress`。
- **建议修法**：`function updateUploadProgress(localId: string, percent: number) { _updateMessageById(localId, msg => ({ ...msg, progress: percent })) }`。
- **修复**：已于 2026-07-28 修复。`store/message.ts` 的 `updateUploadProgress` 改为 `{ ...msg, progress: percent }`，percent 实际写入消息的 `progress` 字段，上传进度可反映到 UI。
- **关联 skill**：`uikit-store-composable`

### [x] D18. `onMembersExited` 事件缺少 `members` 空值检查

- **现象**：`onMembersExited` 直接访问 `(p.members as unknown[]).length`，而同文件的 `onMembersJoined` 使用了 `payload.members || []` 安全降级。SDK payload 的 `members` 为 `undefined` 时会抛 `TypeError`。
- **证据**：`sdk/event/group-events.ts` L56-L59，对比 L43 `const members = payload.members || []`。
- **建议修法**：`const members = (p.members as unknown[]) || []; stores.group.decrementMemberCount(p.groupId, members.length)`。
- **修复**：已于 2026-07-28 修复。`sdk/event/group-events.ts` 的 `onMembersExited` 增加空值守卫 `(p.members as unknown[]) || []`，与同文件 `onMembersJoined` 的降级方式对齐。
- **关联 skill**：`uikit-sdk-adapter-architecture`

### [x] D19. `resendMessage` 对媒体消息先删除后不重发，导致消息丢失

- **现象**：`resendMessage` 先执行 `deleteMessage` 删除旧消息，然后对 `image`/`voice`/`video`/`file` 类型仅打印 `console.warn` 并 `return`。失败的媒体消息被永久删除且无法恢复。
- **证据**：`composables/use-message-send.ts` L131 先 `deleteMessage`，L144-L149 媒体类型仅 warn+return。
- **建议修法**：将 `deleteMessage` 移到确认可重发之后；对媒体类型提前 return 不删除：`if (['image','voice','video','file'].includes(message.type)) { console.warn(...); return }` 然后再 `deleteMessage` + 重发文本/自定义消息。
- **修复**：已于 2026-07-28 修复。`resendMessage` 重构：`messageStore.deleteMessage` 从 switch 之前移入 `text`/`custom` 分支内部（确认可重发后才删）；`image/voice/video/file` 分支在删除之前直接 warn + return，失败的媒体消息保留在本地。媒体重发仍无实际重发能力且无 toast 提示，残留见 D84。
- **关联 skill**：`uikit-store-composable`

### [x] D20. `uploadGroupSharedFile` 存在回调与 Promise 竞态条件

- **现象**：通过 `onFileUploadComplete` 回调赋值 `response` 变量，然后 `await` 上传 Promise。如果 Promise 在回调触发之前 resolve，`response` 仍为 `undefined`。
- **证据**：`sdk/domain/group-domain.ts` L275-L284，`let response: unknown` + `await ...uploadSharedFile({...})` + `return response`。
- **建议修法**：用 Promise 包装回调：`return new Promise((resolve, reject) => { ...uploadSharedFile({ file, onFileUploadComplete: resolve, onFileUploadError: reject }) })`。
- **修复**：已于 2026-07-28 修复。`sdk/domain/group-domain.ts` 的 `uploadGroupSharedFile` 改为 Promise 包装 `onFileUploadComplete`/`onFileUploadError` 回调，`response` 不再依赖回调与 Promise 的先后时序。
- **关联 skill**：`uikit-sdk-adapter-architecture`

### [x] D21. ThemeStore 和 `useH5Adaptation` 直接访问 `document`/`window` 无 SSR 保护

- **现象**：Store setup 中直接调用 `document.documentElement.style.setProperty(...)`；`useH5Adaptation` 的 `updateViewportAndSafeArea()` 直接访问 `window.innerWidth` 等。SSR 环境下会 `ReferenceError` 崩溃。且 ThemeStore L111-122 的初始化与下方 `watchEffect` 重复。
- **证据**：`store/theme.ts` L111-L122 无 `typeof document` 守卫；`composables/use-h5-adaptation.ts` L57-L79 `updateViewportAndSafeArea()` 内无 `typeof window` 守卫（ref 初始值 L46-47 有守卫但函数内没有）。
- **建议修法**：ThemeStore 移除 L111-122 直接调用（`watchEffect` 已覆盖）或加 `if (typeof document === 'undefined') return`；`useH5Adaptation` 函数开头加 `if (typeof window === 'undefined') return`。
- **修复**：已于 2026-07-28 修复。两部分均已修：`store/theme.ts` 删除 setup 中重复直写 `document.documentElement` 的初始化代码（`watchEffect` 首次同步执行已覆盖，行为不变）；`composables/use-h5-adaptation.ts` 的 `updateViewportAndSafeArea()` 开头补 `if (typeof window === 'undefined') return` 守卫。
- **残留（2026-08-03 文档站建设时发现）**：`composables/use-h5-adaptation.ts` 的 `useEventListener(window, 'resize', ...)` 与 `if (window.visualViewport)`（约 L94-L97）仍无 `typeof window` 守卫，SSR 环境（如 VitePress 预渲染）setup 阶段直接 `ReferenceError: window is not defined`。文档站目前以 `ClientOnly` 包裹 demo 规避（`apps/docs/.vitepress/theme/DemoBlock.vue`），库本体仍需补守卫。
- **关联 skill**：`uikit-styling-theming` / `uikit-h5-adaptation`

### [x] D22. 自动重连后未恢复 `currentUser`，`isLoggedIn` 永远为 false

- **现象**：`onDisconnected` 清空 `currentUser`，`onConnected`（自动重连）设置 `connected = true` 但不恢复 `currentUser`。重连后 `isLoggedIn = connected && !!currentUser` 仍为 `false`，`watch(isLoggedIn)` 不触发，黑名单/联系人不重新拉取。`chat-events.ts` 的 `onMessage` 用 `currentUser` 判断 `isSelf`，重连后全部失效。
- **证据**：`sdk/event/connection-events.ts` L17-L21 `onDisconnected` 清空 `currentUser`；L13-L16 `onConnected` 不恢复。
- **建议修法**：不在 `onDisconnected` 时清空 `currentUser`（仅 `logout()` 时清空），或在 `onConnected` 中从 SDK 恢复：`const uid = (stores.client as any).client?.getCurrentUserId?.(); if (uid) stores.client.setCurrentUser(uid)`。
- **修复**：已于 2026-07-28 修复。`connection-events.ts` 的 `onDisconnected` 删除 `setCurrentUser('')`，保留 `setConnected(false)`/`setConnecting(false)`，并加注释说明 currentUser 仅 logout 时清除；`store/client.ts` 的 `clearClient` 补上漏清的 `connecting.value = false`。
- **关联 skill**：`uikit-sdk-adapter-architecture`

### [x] D23. Group store 直接对象修改绕过 `computed` 响应式

- **现象**：`updateGroup`、`updateGroupJoinRequest`、`updateGroupMemberRole` 通过 `Object.assign(g, patch)` / `item.status = status` / `member.role = role` 原地修改对象，不替换数组引用。`computed(() => groupMembersMap.value)` 依赖 ref 值身份，内部属性变更不触发 computed 重算。组件通过 computed 读取时不收到更新。
- **证据**：`store/group.ts` L89-L93 `Object.assign(g, patch)`；L229-L235 `item.status = status`；L274-L279 `member.role = role`。
- **建议修法**：用新数组引用替换：`groupMembersMap.value = { ...groupMembersMap.value, [groupId]: list.map(m => m.userId === userId ? { ...m, role } : m) }`。对 `updateGroup` 和 `updateGroupJoinRequest` 同理。
- **修复**：已于 2026-07-28 修复。`store/group.ts` 五处原地修改全部改不可变更新：`updateGroup`/`incrementMemberCount`/`decrementMemberCount` 用 `groupList.value = map(...)` 替换数组引用；`updateGroupJoinRequest`/`updateGroupMemberRole` 用 `{ ...map, [groupId]: list.map(...) }` 替换 map 与数组引用。
- **关联 skill**：`uikit-store-composable`

### [x] D24. `useChat().setTyping()` / `sendTypingCmd()` 为空实现 — 打字指示器功能无效

- **现象**：`setTyping()` 和 `sendTypingCmd()` 均为空占位函数。UI 已完整接线（`TypingIndicator` 组件已渲染、`@typing` 事件已绑定、`enableTyping` 默认 `true`），但 `typingMap` 永远为空，`isTyping` 永远为 `false`，打字指示器永远不显示。属于功能死端。
- **证据**：`composables/use-chat.ts` L44-L46 `sendTypingCmd` 空函数 + L146-L148 `setTyping` 空函数；`modules/chat/chat.vue` L313-L357 已接线 `isTyping` computed 和 `setTyping()` 调用。2026-07-28 复核新证据：`store/conversation.ts:101` 的 `setTyping` 全工程无任何调用方；`chat.vue:341-345,362` 依赖空 `setTyping()` 在 5 秒后清除 typing 状态——即便未来有地方写入 `typingMap=true`，也永远无法被清除（卡死在「正在输入」）。另外 `onMessage` 现已过滤 cmd 消息（2026-07-28 修复），收到 typing cmd 也不会转成 typingMap 状态。
- **建议修法**：实现 CMD 消息发送 + store 更新，或如本期不实现则移除 UI 绑定以避免混淆。
- **修复**：已于 2026-07-28 修复。按「本期不实现则移除」方案整链下掉死代码：`use-chat.ts` 删除 `sendTypingCmd`/`setTyping` 空函数与 `TYPING_DURATION`；`chat.vue` 删除 `TypingIndicator` 接线、typing 相关 computed/watch/定时器；`typing-indicator/` 目录整体删除；`store/conversation.ts` 的 `typingMap`/`setTyping` 残留清零（全工程已无消费方）；`message-input/index.vue` 的 `@typing` 绑定同步移除。死代码已移除，真正实现待后续单独立项（当前 TECH-DEBT 未登记 typing 实现条目）。
- **关联 skill**：`uikit-store-composable`

### [x] D25. 转让群主功能方法已实现但无 UI 入口

- **现象**：`changeGroupOwner` 方法已在 `use-group.ts` 和 `group-domain.ts` 中实现，但没有任何 UI 组件调用。`group-member-list.vue` 的 `getMoreActions()` 不包含转让群主操作项。
- **证据**：`composables/use-group.ts` L119-L122 定义 `changeGroupOwner`；`modules/group/group-member-list.vue` L387-L403 `getMoreActions()` 缺少 `transferOwner` 操作项；`chat.vue` 未导入 `changeGroupOwner`。
- **建议修法**：在 `getMoreActions()` 中为群主添加「转让群主」操作项（仅当前用户是群主且目标成员非自己时显示），并在 `chat.vue` 添加对应处理函数。
- **修复**：已于 2026-07-28 修复。`group-member-list.vue` 的 `getMoreActions()` 新增「转让群主」操作项（仅当前用户为群主且目标成员非自己时显示），上层接线调 `changeGroupOwner` 并 toast 成功/失败；locale 补 `group.memberList.transferOwner`、`chat.info.transferOwnerConfirm/Success/Failed` 四个 key（zh-CN/en 同步）。
- **关联 skill**：`uikit-contact-group-capabilities`

### [x] D26. 群信息编辑 UI 缺失（群名称/公告/描述）

- **现象**：`updateGroupInfo`（名称/描述/头像）和 `updateGroupAnnouncement` 方法已在 domain/composable 层完整实现，但 `chat-info-drawer.vue` 群信息面板中群名称仅展示不可编辑、群公告仅展示不可编辑、群描述仅当有值时才显示且不可编辑。群主/管理员无法通过 UI 修改群信息。
- **证据**：`composables/use-group.ts` L86-L88 定义 `updateGroupAnnouncement`，L165-L169 定义 `updateGroupInfo`；`modules/chat/drawer/chat-info-drawer.vue` L400-L410 仅展示群公告内容，L413-L421 群描述仅在有值时显示。
- **修复**：
  - 群名称：群主在 profile 区域可点击编辑按钮进行内联编辑，调用 `updateGroupInfo({ name })`；
  - 群公告：群主/管理员可点击编辑按钮进行内联编辑（textarea），调用 `updateGroupAnnouncement`；
  - 群描述：群主始终可见该区域（即使描述为空），可点击编辑按钮进行内联编辑（textarea），调用 `updateGroupInfo({ description })`；
  - 新增 i18n key：`chat.info.edit`、`chat.info.groupInfoUpdated`、`chat.info.groupInfoUpdateFailed`、`chat.info.noGroupDescription`。
- **关联 skill**：`uikit-contact-group-capabilities`

### [x] D38. `GroupDomain` 禁言/黑名单/白名单查询方法未同步 store 缓存

- **现象**：`getGroupMuteList()`、`getGroupBlocklist()`、`getGroupAllowlist()` 三个方法仅调用 SDK 并返回原始结果，未同步 `store.setGroupMuteList/setGroupBlocklist/setGroupAllowlist`。`group-management-section.vue` 使用 `stores.group.groupMuteListMap[id].length` 显示管理入口的计数 badge，永远为空（始终为 0）。同样，`blockGroupMembers()`、`unblockGroupMembers()`、`muteGroupMembers()`、`unmuteGroupMembers()` 写操作也未同步 store 缓存。
- **证据**：`sdk/domain/group-domain.ts` L220-L222 `getGroupMuteList` 仅 `return result`；L226-L228 `getGroupBlocklist` 仅 `return result`；L242-L244 `getGroupAllowlist` 仅 `return result`；`modules/group/group-management-section.vue` L96 使用 `stores.group.groupMuteListMap[id].length`。
- **修复**：
  - 扩展 `GroupStoreLike` 接口添加 `setGroupMuteList/addGroupMuteMembers/removeGroupMuteMembers/setGroupBlocklist/addGroupBlocklistMembers/removeGroupBlocklistMembers/setGroupAllowlist/addGroupAllowlistMembers/removeGroupAllowlistMembers` 方法；
  - 所有查询/写操作方法追加对应的 store 缓存同步调用。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-store-composable`

### [x] D39. `group-management-section` 全员禁言 Cell 与其他管理项字体不一致

- **现象**：群管理面板中「全员禁言」开关 Cell 使用 `#default` 插槽渲染标题文本，不经过 `.uikit-cell__title` 样式约束，继承外层更大的字号；而下方「禁言列表」「黑名单」等管理入口 Cell 通过 `:title` prop 渲染，正确应用了 `font-size: 14px; font-weight: 500;`。视觉上字体明显偏大。
- **证据**：`modules/group/group-management-section.vue` L190 `#default` 插槽输出文本 vs L209 `:title="entry.label"`；`components/cell/cell.vue` L85-L88 `#default` 插槽内的内容不经过 `.uikit-cell__title`（14px/500）。
- **修复**：将全员禁言 Cell 的 `#default` 插槽改为 `:title` prop，使其与下方入口 Cell 享用相同的 `.uikit-cell__title` 字体样式。
- **关联 skill**：`uikit-cell-contract`

### [x] D40. 单聊「已读回执」功能整体缺失：对方永远看不到「已读」

- **现象**：进入会话、收到当前会话消息只调 `sendChannelAck`（实际只是 `clearConversationUnreadMessageCount`，协议仅同步自己多设备、不发送给对方），从不调用 `sendMessageReadReceipts`。单聊场景对端消息永远停在 delivered，`onMessageReadReceipts` 单聊已读分支对本端阅读行为而言是死代码。
- **证据**：`composables/use-chat.ts:95-100`（`sendReadAckForMessage` 唯一定义，无任何组件调用）；`sdk/domain/conversation-domain.ts:126-129`；`modules/chat/chat.vue:401-419`、`modules/conversation/conversation-list.vue:206-208`（进入会话只调 sendChannelAck）；`sdk/event/chat-events.ts:204-207`。
- **建议修法**：在进入会话/收到当前会话单聊消息时，对未读消息批量调用 `domains.message.markMessagesRead`（注意与清未读节流合并）。
- **修复**：已于 2026-07-28 修复。`sdk/event/chat-events.ts` 在当前会话收到单聊消息时，经 `queueMessageReadReceipt` 批量发送已读回执，`onMessageReadReceipts` 单聊分支不再是无输入的死代码，对端可正常看到「已读」。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-store-composable`

### [x] D41. 群成员「禁言/取消禁言/拉黑/取消拉黑」菜单点击无任何效果

- **现象**：`group-member-list-item.vue` 菜单点击 emit `mute-member`/`unmute-member`/`block-member`/`unblock-member`，`group-member-list.vue` 原样向上 re-emit，但 `chat-info-drawer.vue` 挂载 `GroupMemberList` 时只监听 `chat-member`/`remove-member`/`set-admin`/`remove-admin`，四个事件无人接收；`useGroup().muteGroupMembers/blockGroupMembers` 已封装但没有任何 UI 接线。
- **证据**：`modules/group/group-member-list-item.vue:194-218`；`modules/group/group-member-list.vue:294-297`；`modules/chat/drawer/chat-info-drawer.vue:716-719`；`composables/use-group.ts:197,217`。
- **建议修法**：在 chat-info-drawer（或 chat.vue）补接四个事件，调对应 domain 并 toast；同步刷新 `groupMuteListMap/groupBlocklistMap`（可复用 D38 已补的 store 同步方法）。
- **修复**：已于 2026-07-28 修复。`chat-info-drawer.vue` 挂载 `GroupMemberList` 处补接 `mute-member`/`unmute-member`/`block-member`/`unblock-member` 四个事件，调 `useGroup()` 对应方法并 toast 结果，store 缓存同步复用 D38 补的 `groupMuteListMap/groupBlocklistMap` 同步链路。
- **关联 skill**：`uikit-contact-group-capabilities`

### [x] D42. 历史消息加载失败后永久显示「没有更多历史消息」，无重试入口

- **现象**：`loadMoreHistory` 的 `catch` 直接 `hasMoreHistory.value = false`，顶部指示器据此渲染「没有更多历史消息」，把一次瞬断网络错误呈现为历史已加载完；且不重进会话无法恢复。
- **证据**：`modules/chat/message-list/message-list.vue:236-239`（catch 置 false）、`:576-581`（顶部指示器渲染）。
- **建议修法**：catch 中保留 `hasMoreHistory`，显示「加载失败，点击重试」态。
- **修复**：已于 2026-07-28 修复。`message-list.vue` 历史加载失败不再把 `hasMoreHistory` 置 false，顶部指示器新增「加载失败，点击重试」态可重新触发加载；locale 补 `conversation.loadHistoryFailed` key（zh-CN/en 同步）。
- **关联 skill**：`uikit-store-composable`

### [x] D43. dataSource 分页（联系人/群组「加载更多」）整体断裂

- **现象**：`fetchContacts/fetchGroups` 拿到 dataSource 返回的 `hasMore/cursor` 后从不写入 store（store 的 `hasMore` 恒为初始 `false`）→ 列表永远显示「没有更多」或永不触发加载；即便手动把 `hasMore` 置 true，`loadMore()` 调 fetch 不传 cursor，且内部用 `setContactList` 整体替换 → 「加载更多」实际是「重新拉回第一页并覆盖列表」。
- **证据**：`composables/use-contact.ts:48-63,120-126`、`composables/use-group.ts:50-64,296-302`；`store/contact.ts:20`、`store/group.ts:35`（`hasMore` 恒 false）；已有的 `appendContactList/appendGroupList`（`store/contact.ts:34`、`store/group.ts:42`）未被使用。
- **建议修法**：fetch 时把 `result.hasMore/cursor` 落 store；loadMore 传 cursor 并改用 append 方法。
- **修复**：已于 2026-07-28 修复。`fetchContacts/fetchGroups` 将 dataSource 返回的 `hasMore/cursor` 写入 store；`loadMore()` 传 cursor 并改用已有的 `appendContactList/appendGroupList` 增量追加，联系人/群组「加载更多」真正翻页而非重拉第一页覆盖。
- **关联 skill**：`uikit-store-composable`

### [x] D44. 联系人/群组搜索词与选中态是全局单例，跨组件互相污染

- **现象**：`contact-list.vue` 搜索 keyword 直接读写 `contactStore.filterText`，选中态读写 `contactStore.selectedIds`；ContactList 被通讯录、`new-chat-modal`、`create-group-modal`、`invite-member-modal`、转发弹窗等多处复用——在「邀请成员」弹窗里搜过的词、A 弹窗的选中集合会残留到 B 处。group-list 同构。
- **证据**：`modules/contact/contact-list.vue:135,158-161`；`modules/contact/new-chat-modal.vue:104`、`modules/group/create-group-modal.vue:183`、`modules/group/invite-member-modal.vue:90`；`modules/group/group-list.vue:129,140`。
- **建议修法**：搜索词/选中态默认组件本地，仅显式需要共享时走 props。
- **修复**：已于 2026-07-28 修复。`contact-list.vue`/`group-list.vue` 的搜索 keyword 与选中态改为组件本地状态，不再读写 store 全局单例；组件卸载时清理选中态，通讯录与各弹窗实例之间不再互相污染。
- **关联 skill**：`uikit-store-composable` / `uikit-component-authoring`

### [x] D45. EmIcon 硬编码 viewBox，17+ 个非 24 画布图标渲染裁切/空白

- **现象**：`icon.vue` 固定 `viewBox="0 0 24 24"`，而 icon-map 生成时只提取 `<svg>` 内部、丢弃原始 viewBox。实测非 24 画布的图标：`actions/loading_circle`(1024)、`misc/logo`(1024)、`misc/empty`(91x93)、`actions/loading_2`(48)、`audio-video/camera_fill_arrows`(32) 等 17 个 → 渲染出来是裁切一角或近乎不可见。
- **证据**：`components/icon/icon.vue:33`；`components/icon/icon-map.ts:23`。
- **建议修法**：icon-map 解析时保留每个 svg 的 viewBox，EmIcon 使用该值。
- **修复**：已于 2026-07-28 修复。`icon-map.ts` 解析时保留每个 svg 的原始 viewBox（map 值由 `string` 改为 `{ body, viewBox }`，缺省回退 `0 0 24 24`）；`icon.vue` 模板改为 `:viewBox` 绑定 + `v-html` 渲染 `body`，非 24 画布图标（loading_circle/logo/empty 等 17 个）不再裁切。
- **关联 skill**：`uikit-component-authoring`

### [x] D46. EmCell hover/active 背景层圆角用错 token，违反 cell 契约

- **现象**：`:hover::before` / `.is-active::before` 背景层的 `border-radius` 用 `--uikit-components-radius`（按钮/卡片 token），而非契约要求的 `--uikit-item-hover-radius` / `--uikit-item-active-radius`（`store/theme.ts` 运行时按 hoverStyle 写入）。主题切换 rounded/square 时，cell 根节点圆角变了但背景高亮层不变，视觉错位。
- **证据**：`components/cell/cell.vue:157-158`；`store/theme.ts:114-117`。
- **建议修法**：`:hover::before` 用 `var(--uikit-item-hover-radius)`，`.is-active::before` 用 `var(--uikit-item-active-radius)`。
- **修复**：已于 2026-07-28 修复。`cell.vue` 的 `:hover::before` 圆角改为 `var(--uikit-item-hover-radius, 0px)`，`.is-active::before` 改为 `var(--uikit-item-active-radius, 0px)`，与 `store/theme.ts` 运行时按 hoverStyle 写入的 token 对齐，主题切换 rounded/square 不再错位。
- **关联 skill**：`uikit-cell-contract`

### [x] D47. action-sheet 直写 `env(safe-area-inset-bottom)`：与 popup 双重叠加且 safeArea 开关关不掉

- **现象**：`action-sheet.vue` 直接 `padding-bottom: env(safe-area-inset-bottom)`，违反「组件禁止直接 env()，须走 `--uikit-safe-bottom`」硬规则；它经 `Popup position="bottom"` 渲染，popup 已加 `var(--uikit-safe-bottom)` → 底部 ActionSheet 在刘海屏上安全区 padding 算两次；Provider `safeArea=false` 只覆写 CSS 变量，管不到直接写的 `env()`，即「safeArea=false 时关不掉 action-sheet」。
- **证据**：`components/action-sheet/action-sheet.vue:76`；`components/popup/popup.vue:296`；`containers/uikit-provider/uikit-provider.vue:202-208`。
- **建议修法**：`action-sheet.vue:76` 改为 `var(--uikit-safe-bottom, 0px)` 或直接删除该行复用 popup 的 safe-bottom，二者只留一份。
- **修复**：已于 2026-07-28 修复。`action-sheet.vue` 删除直写的 `padding-bottom: env(safe-area-inset-bottom)`（留注释说明），安全区 padding 统一复用 popup 已有的 `var(--uikit-safe-bottom)`；刘海屏双重叠加消除，Provider `safeArea=false` 也能正常关掉。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D48. 键盘高度公式漏算 `visualViewport.offsetTop`，iOS 上输入框与键盘之间出现空隙

- **现象**：`keyboardHeight = window.innerHeight - visualViewport.height` 未减 `offsetTop`；iOS Safari 键盘弹起时常偏移可视视口（`offsetTop > 0`），公式高估键盘高度，导致 message-input 的 `paddingBottom` 过大，输入框浮在键盘上方留出一条空带。另外 iOS < 13 无 `visualViewport`，`keyboardHeight` 恒 0，输入框被键盘完全盖住，无任何降级方案。
- **证据**：`composables/use-keyboard.ts:9-12`；`modules/chat/message-input/index.vue:517`。
- **建议修法**：公式补 `- (window.visualViewport?.offsetTop ?? 0)`；无 visualViewport 时降级用 `window.innerHeight` resize 差值。
- **修复**：已于 2026-07-28 修复。`use-keyboard.ts` 键盘高度公式补 `- (window.visualViewport?.offsetTop ?? 0)`；无 `visualViewport`（iOS < 13）时降级用 `window.innerHeight` resize 差值；另补 focusout 处理，避免部分 Android WebView 下 `keyboardHeight` 残留非 0。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D49. 键盘弹起时 safe-bottom 与 keyboardHeight 双重 padding，输入框被额外抬高 34px

- **现象**：chat-container 对整个聊天容器常驻 `padding-bottom: var(--uikit-safe-bottom, 0px)`（iPhone 刘海机 34px），message-input 又加 `paddingBottom: keyboardHeight px`；键盘弹起后键盘本身已覆盖 home 指示条区域，两份叠加使输入框最终停在键盘顶上方 34px 处，出现明显空隙。
- **证据**：`containers/chat-container/chat-container.vue:88`；`modules/chat/message-input/index.vue:517`。
- **建议修法**：键盘弹起（`isKeyboardOpen`）时移除/忽略 safe-bottom 那一份，二选一而非叠加。
- **修复**：已于 2026-07-28 修复。`chat-container.vue` 在键盘弹起态去掉 `padding-bottom: var(--uikit-safe-bottom)` 那一份，不再与 message-input 的 `keyboardHeight` padding 叠加，输入框贴合键盘顶。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D50. 键盘弹起后消息列表滚动有时序缺陷，最后几条消息仍被遮挡

- **现象**：`@focus` 瞬间立即 `scrollToBottom()`，滚的是键盘弹起前的旧布局；键盘高度计算延迟 300ms，输入框 padding 生效、消息列表收缩后未二次滚动，scrollTop 不变而 clientHeight 变小，最后几条消息被顶到输入框/键盘后面。SKILL 承诺的「保证键盘弹起后消息不被遮挡」达不到。
- **证据**：`modules/chat/chat.vue:845`（`@focus="messageListRef?.scrollToBottom()"`）；`composables/use-keyboard.ts:16`（300ms 延迟）；全仓无任何地方 watch `keyboardHeight` 后二次滚动。
- **建议修法**：chat.vue watch `h5.keyboardHeight`（或 `isKeyboardOpen`），变化后 nextTick 再调一次 `scrollToBottom()`。
- **修复**：已于 2026-07-28 修复。`chat.vue` 新增 `watch(h5.keyboardHeight)`，键盘高度变化后 nextTick 二次 `scrollToBottom()`，键盘弹起布局稳定后最后几条消息不再被遮挡。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D51. 弹层无背景滚动锁定，滚动穿透

- **现象**：Popup 全部代码无任何 body/容器滚动锁定（overlay 仅一张半透明 div），ActionSheet、Modal、转发弹窗、mention 半屏弹层打开时，手指在弹层上滑动会带动背后消息列表/会话列表滚动；iOS 上 `overflow:hidden` 锁 body 本身也防不住橡皮筋滚动。现有唯一的滚动锁在 use-long-press 且锁的是 body，对内部滚动容器无效。
- **证据**：`components/popup/popup.vue`（全文无滚动锁，overlay 见 `:221`）；`composables/use-long-press.ts:46-50`；`modules/chat/message-input/mention-picker.vue:127`。
- **建议修法**：Popup 在 `overlay && show` 时对背景滚动容器做锁定，或对 overlay/content 加 `touchmove` 拦截 + `overscroll-behavior: contain`。
- **修复**：已于 2026-07-28 修复。`popup.vue` 遮罩层加 `@touchmove.prevent`（声明式绑定，SSR 安全，内容区为遮罩兄弟节点、弹层内仍可滚动），`.uikit-popup__overlay` 与 `.uikit-popup__content` 均加 `overscroll-behavior: contain`；取「overlay 拦截 + overscroll contain」最简方案，未做 body 滚动锁以避免多弹层计数风险。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-component-authoring`

### [x] D52. `pullRefresh` 开关关不掉：手势始终生效，且消息列表完全绕过 Provider 配置

- **现象**：conversation-list 的 `effectivePullRefresh` 只用于控制指示器渲染，`usePullRefresh` 的 `onRefresh` 无条件调 `refreshConversations()`——用户传 `pullRefresh:false` 时下拉手势仍触发强制刷新，只是看不见提示；message-list 自己用 `'ontouchstart' in window || navigator.maxTouchPoints > 0` 判断触屏（正是 SKILL 禁止的「组件自己算」模式），`usePullRefresh` 也不读 `h5.enablePullRefresh`。
- **证据**：`modules/conversation/conversation-list.vue:78,96-104,295`；`modules/chat/message-list/message-list.vue:66-75,304-310`。
- **建议修法**：`usePullRefresh` 增加 `enabled` 参数；conversation-list 传 `effectivePullRefresh`，message-list 传 `h5.enablePullRefresh`。
- **修复**：已于 2026-07-28 修复。`usePullRefresh` 增加 `enabled` 参数；`conversation-list.vue` 传 `effectivePullRefresh`，`message-list.vue` 传 `h5.enablePullRefresh`，`pullRefresh:false` 时下拉手势不再触发刷新（两路均不再绕过 Provider 配置）。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D53. 滚动容器无 `overscroll-behavior`，自定义下拉刷新与浏览器原生手势冲突

- **现象**：库内 grep `overscroll-behavior|touch-action` 零命中；Android Chrome 在列表触顶继续下拉会触发浏览器原生下拉刷新/导航回弹（刷新的是整个页面），iOS 上触顶下拉带动整页橡皮筋，与自定义 pull-refresh 同时发生。
- **证据**：`modules/chat/message-list/message-list.vue:687-696`（`.message-list__scroll`）；`modules/conversation/conversation-list.vue:479-482`（`.conversation-list__items`）；`composables/use-pull-refresh.ts` 的 `useSwipe` 不做 `preventDefault`。
- **建议修法**：两个滚动容器加 `overscroll-behavior-y: contain`。
- **修复**：已于 2026-07-28 修复。`.message-list__scroll`（message-list.vue）与 `.conversation-list__items`（conversation-list.vue）均加 `overscroll-behavior-y: contain`，列表触顶下拉不再触发浏览器原生刷新/整页橡皮筋。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D54. 输入框 font-size 14px 触发 iOS 自动缩放，进一步打乱键盘计算

- **现象**：Input 组件 `font-size: 14px`，移动端单聊输入用的正是该组件；iOS Safari 对 font-size < 16px 的输入框 focus 时自动放大页面（宿主未禁缩放时），页面 zoom 后 `visualViewport.scale ≠ 1`，键盘高度差值在缩放坐标系下失真，键盘适配连带出错。demo 靠 `user-scalable=no` 压住，库消费者若不禁缩放必现。
- **证据**：`components/input/input.vue:134`；`modules/chat/message-input/simple-input.vue:54,382-392`；`composables/use-keyboard.ts:10`。
- **建议修法**：移动端（或全局）输入框 font-size ≥ 16px；或文档明确宿主需禁缩放（不推荐）。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`input.vue:200-204` 基础字号仍为 `--uikit-font-size-14`，但已加 `@media (hover: none), (max-width: 767px)` 移动端 16px 覆写（注释注明「移动端 iOS 对 <16px 输入框 focus 自动缩放，放大到 16px 规避」），宿主不禁缩放也不会被 iOS 放大。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D55. `100vh` 写死，移动浏览器地址栏场景高度错误

- **现象**：库内 popup/card-modal 用 `90vh`/`calc(100vh - 64px)`，demo 多处 `height: 100vh`，均无 `dvh`/`svh` 兜底；移动 Safari/Chrome 的 100vh 对应「地址栏隐藏后」的大视口，首屏（地址栏可见）时页面底部 ~60-80px 被裁到视口外，H5 单栏布局的底部 TabBar 直接被浏览器 chrome 挡住；横竖屏切换时 100vh 跳变亦无处理。
- **证据**：`components/popup/popup.vue:275`；`components/user-card/user-card-modal.vue:216`；`components/group-card/group-card-modal.vue:134`；apps/demo 内 `demo-page.vue:1141,1374`、`app.vue:163`、`login-page.vue:200`。
- **建议修法**：统一改 `100dvh`（或 `100vh` + `100dvh` 双声明兜底）。
- **修复**：已于 2026-07-28 修复。库内 `popup.vue`（`max-height: 90vh` 后追加 `90dvh`）与 `user-card-modal.vue`/`group-card-modal.vue`（`calc(100vh - 64px)` 后追加 `calc(100dvh - 64px)`）均改为 vh + dvh 双声明兜底；demo 侧多处 `100vh` 未在本期处理，后续随 demo 治理清理。
- **关联 skill**：`uikit-h5-adaptation`

---

## P2 · 局部 / 低风险

### [x] D170. H5 消息输入框多行时胶囊圆角挤压首尾文字

- **修复（2026-12-14，工作区）**：H5 文本框圆角由主题输入圆角与 `--uikit-h5-input-radius-max` 取小值，默认上限 18px。默认字号 16px、行高 24px，工具按钮热区 44px，中心对齐末行。
- **验证**：Chrome 380px 宽容器下单行、两行、五行高度分别为 40、64、136px，第六行内部滚动。自定义 6px 圆角仍生效。

### [x] D8. 两套长按实现并存（自写 vs vueuse）

- **现象**：`composables/use-long-press.ts` 是自写 `setTimeout` 实现，`modules/conversation/conversation-item.vue` 又直接用 vueuse 的 `onLongPress`，功能重复。
- **修复**：2026-07 H5 适配专项中统一为 `useLongPress`，内部改用 vueuse `onLongPress`，并增加 touchmove 阈值（超过阈值取消长按）与长按时临时禁止 body 滚动，解决 H5 长按与页面滚动冲突。
- **关联 skill**：`uikit-store-composable` / `uikit-h5-adaptation`
- **验证**：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + `cd apps/demo && pnpm exec vue-tsc --noEmit` 通过。

### [x] D9. i18n：一处硬编码中文漏翻 + `t()` 无插值

- **现象 1**：`modules/chat/message-input/rich-input.vue` 语音提示 `{{ isRecording ? '松开结束录音' : '按住说话' }}` 硬编码中文，英文环境不翻译；而 `simple-input.vue`/`voice-panel.vue` 同处正确用了 `t('chat.voice.releaseEnd')` 等已存在的 key。
- **现象 2**：`useLocale().t(key)` 只做 map 查找 + key 兜底，**不做 `{placeholder}` 插值**；`'chat.pinnedBar.count': '{count} 条置顶消息'` 这类 key 需调用方自己 replace，易漏。
- **现象 3**（2026-07-28 复核新增）：`locale/index.ts:21` 的 `t()` 缺 key 时返回 key 名本身（truthy），全仓 `t('x') || '中文'` 写法（`components/presence-selector/presence-selector.vue:39-46`、`components/user-card/user-card-modal.vue:93-162`、`components/group-card/group-card-modal.vue:67-84` 等）的中文兜底是死代码——一旦新增 key 漏配，用户直接看到 `userCard.message` 这样的 key 名（当前引用 key 均存在，属机制隐患）。
- **现象 4**（2026-07-28 复核新增）：`components/modal/modal.vue:23-24`（取消/确认）、`components/action-sheet/action-sheet.vue:27`（取消）、`components/emoji-picker/emoji-picker.vue:18`（常用）硬编码中文默认值，完全不走 locale（locale 里已有 `button.confirm`/`button.cancel`）。
- **建议修法**：rich-input 改用既有 key；评估是否给 `t()` 加最小插值能力（`t(key, params)`）与 fallback 参数（`t(key, fallback)`），或统一约定调用方替换并在 skill 里写死；modal/action-sheet/emoji-picker 默认值改从 locale 取。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认四个现象均已修复，TECH-DEBT 漏勾）。现象 1：`rich-input.vue` 语音提示已改用 `t('chat.voice.releaseEnd')` 等既有 key（全仓 grep 无硬编码「松开结束录音/按住说话」）；现象 2：`locale/index.ts:42-46` 已有 `interpolate()`，`t(key, fallback?, params?)` 签名支持 `{placeholder}` 插值（`'chat.pinnedBar.count': '{count} 条置顶消息'` 可直接插值）；现象 3：全仓已改为 `t('key', '中文')` fallback 形式（presence-selector.vue:72-81、user-card-modal、group-card-modal 等），无 `t('x') || '中文'` 死代码；现象 4：`modal.vue:33-34`（取消/确认）、`action-sheet.vue:35`（取消）、`emoji-picker.vue:33`（常用）默认值均已 `t('button.cancel', '取消')` 形式走 locale + fallback。
- **关联 skill**：`uikit-i18n-locale`

### [x] D10. 模块层约 30% 组件用内联 `defineProps<{}>` 字面量而非命名 interface

- **现象**：components/containers 层 100% 用命名 `XxxProps` interface，modules 层约 12/42 文件内联字面量（集中在 `modules/contact/*`、`modules/group/*`）。不影响功能，但不利于 props 复用与文档化，lint 也抓不到。
- **建议修法**：新写强制命名 interface（skill 已约定）；存量可逐步收敛，非紧急。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认存量已全部收敛，TECH-DEBT 漏勾）。全仓 `defineProps<{` 内联字面量为 **0**，107 处 `defineProps` 均为命名 `XxxProps` interface（components/containers/modules 三层统一），props 文档化（gen:api）与复用不受影响。
- **关联 skill**：`uikit-component-authoring`

### [x] D11. `chat/message-input.vue` 与 `chat/message-input/` 目录并存，结构歧义

- **现象**：`modules/chat/` 下同时有顶层 `message-input.vue` 和 `message-input/` 目录（内含 rich/simple input 等），命名易混。
- **建议修法**：厘清职责后合并到目录内，或重命名顶层文件（如 `message-input-bar.vue`）。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已清理，TECH-DEBT 漏勾）。`modules/chat/` 下顶层 `message-input.vue` 已移除，仅剩 `message-input/` 目录（index.vue 统一导出 rich/simple/h5-input 形态）与 `h5-input/` 目录；全仓无任何 `message-input.vue` 路径引用残留。
- **关联 skill**：`uikit-component-authoring`

### [x] D12. 动效未接入变量的比例偏高

- **现象**：主题里有完整 `--uikit-anim-*` 体系（含 subtle/expressive/关闭/reduced-motion 开关），但组件里约 50 处 `transition` 用字面时长/缓动，绕过开关（只有 ~8 处 duration + ~12 处 easing 真正用了变量）。2026-07-28 复核补充：`components/button/button.vue:71-72`（150ms×2）、`components/action-sheet/action-sheet.vue:98`、`components/emoji-picker/emoji-picker.vue:91,134`、`components/user-card/user-card.vue:283`、`components/group-card/group-card.vue:187`、`components/presence-selector/presence-selector.vue:216`，`data-uikit-anim-enabled="false"` 和 reduced-motion 对这些无效。
- **建议修法**：过渡统一改用 `var(--uikit-anim-duration/easing)`，让全局动画开关真正生效。可与 D3 一起清。
- **进展**：2026-08-05 主题 Phase 1 已把 worst offenders 中的 `transition` 字面时长/缓动替换为 `var(--uikit-anim-duration)` / `var(--uikit-anim-easing)`，全局动画开关和 reduced-motion 现在对这些组件生效。剩余非高频文件中的 ~30 处仍待继续清理。
- **修复**：已于 2026-08-15 完成收尾。脚本批量替换剩余 **27 个文件 37 处**字面时长/缓动（`0.15s`/`0.18s`/`0.2s`/`0.22s`、`ease`/`linear`）为 `var(--uikit-anim-duration) var(--uikit-anim-easing)`，含多属性 transition 列表（如 `address-book-container` 的 `transform, opacity` 双段）；复检确认全仓 transition 无字面时长残留。全局动画开关（`data-uikit-anim-enabled=false`）与 `prefers-reduced-motion` 现对全部组件生效。
- **关联 skill**：`uikit-styling-theming`

### [x] D27. `invite-member-modal.vue` 和会话弹窗组件未从 barrel 文件导出

- **现象**：`invite-member-modal.vue` 已实现且被 `chat.vue` 内部导入使用，但未从 `group/index.ts` 导出。`new-chat-modal.vue`、`add-contact-modal.vue`、`create-group-modal.vue` 同理，仅被 `conversation-list.vue` 内部使用但未从 `conversation/index.ts` 导出。外部消费者无法独立使用这些组件。
- **证据**：`modules/group/index.ts` 无 `EmInviteMemberModal` 导出；`modules/conversation/index.ts` 仅导出 List/Item。
- **建议修法**：在 barrel 文件中补充导出：`group/index.ts` 加 `export { default as EmInviteMemberModal } from './invite-member-modal.vue'`；`conversation/index.ts` 加 `EmNewChatModal`/`EmAddContactModal`/`EmCreateGroupModal`。
- **修复**：已于 2026-07-28 修复。`modules/group/index.ts` 补 `EmInviteMemberModal` 导出；`modules/conversation/index.ts` 补 `EmNewChatModal`/`EmAddContactModal`/`EmCreateGroupModal` 导出，风格跟随现有 `export { default as ... }`。
- **关联 skill**：`uikit-component-authoring`

### [x] D28. `useBlocklist` 的 `if (!client.value)` 守卫为死代码且无错误处理

- **现象**：`client` 是 `shallowRef(host)`，`host` 是始终 truthy 的代理对象，`if (!client.value) return` 永远不触发。SDK 未初始化时通过代理访问会抛错而非被守卫拦截，且 `refresh()`/`addBlock()`/`removeBlock()` 没有 try/catch，导致未捕获的 Promise 拒绝。
- **证据**：`composables/use-blocklist.ts` L30-L53，三方法均有 `if (!client.value) return` 但 `client` 始终为代理对象。
- **建议修法**：移除无效守卫并添加 try/catch 错误处理，或改为检查 SDK 是否已初始化的真实标志。
- **修复**：已于 2026-07-28 修复。`use-blocklist.ts` 移除 3 处 `if (!client.value) return` 死守卫（client 是始终 truthy 的代理）；`refresh`/`addBlock`/`removeBlock` 各加 try/catch，失败时 `console.warn` 并 rethrow 不吞错误，store 更新仍在 await 成功之后。
- **关联 skill**：`uikit-store-composable`

### [x] D29. `logout()` 未清理事件处理器（`disposeEvents`）

- **现象**：`logout()` 清理了 `disposeUserInfoDomain` 并清空了所有 store，但未调用 `disposeEvents?.()`。登出到重新登录之间若有 SDK 事件，会向已清空的 store 写入。
- **证据**：`composables/use-uikit.ts` L197-L210，`logout()` 调用 `disposeUserInfoDomain?.()` 但未调用 `disposeEvents?.()`。
- **建议修法**：在 `logout()` 中添加 `disposeEvents?.()`。
- **修复**：已于 2026-07-28 修复。`use-uikit.ts` 的 `logout()` 在 `disposeUserInfoDomain` 之外补 `disposeEvents?.()`，两个引用均置 null。
- **关联 skill**：`uikit-store-composable`

### [x] D30. GroupDomain 残留 debug `console.warn`

- **现象**：`getGroupSharedFileList` 中有一行 `console.warn('[GroupDomain] getGroupSharedFileList result:', result)` 残留，每次调用群共享文件列表都会输出到控制台。
- **证据**：`sdk/domain/group-domain.ts` L270。
- **建议修法**：删除该行。
- **修复**：已于 2026-07-28 修复。删除 `sdk/domain/group-domain.ts` 的 `getGroupSharedFileList` 中残留的 `console.warn('[GroupDomain] getGroupSharedFileList result:', result)` debug 行。
- **关联 skill**：`uikit-lint-governance`

### [x] D31. Provider `features` 对象非响应式，运行时切换 prop 无效

- **现象**：`features` 是 setup 时创建的静态对象（`{ ...defaultFeatures, ...options.features }`），运行时切换 `enableContact`/`enablePresence` 等 prop 无效。Demo 设置面板支持运行时切换，但实际不生效。
- **证据**：`containers/uikit-provider/uikit-provider.vue` L107-L131 静态对象；`watch(isLoggedIn)` 从 `ctx.stores.client.isLoggedIn` 读取但 `features` 是静态值。
- **建议修法**：在 watch 中直接读取 `props` 而非静态 `features` 对象，或将 `features` 改为 `computed`。
- **修复**：已于 2026-07-28 修复。`uikit-provider.vue` 的 `features` 改为 `computed`，运行时切换 `enableContact`/`enablePresence` 等 prop 即刻生效，demo 设置面板的运行时切换恢复可用。
- **关联 skill**：`uikit-store-composable`

### [x] D32. `useRipple` 永久修改目标元素样式

- **现象**：`pointerdown` 时设置 `overflow: hidden` 和可能的 `position: relative`，动画结束后不恢复。依赖 `overflow: visible` 的元素（下拉/tooltip/徽章溢出）会被永久裁剪。
- **证据**：`composables/use-ripple.ts` L56-L63 设置样式，L66-L68 `onEnd` 回调仅 `ripple.remove()` 不恢复样式。
- **建议修法**：保存原始 `overflow` 和 `position` 值，在 `animationend` 回调中恢复。
- **修复**：已于 2026-07-28 修复。`use-ripple.ts` 新增 `activeRipples` 计数与 `originalPosition`/`originalOverflow` 记录，最后一个波纹动画结束（计数归零）时恢复原始样式；计数方案避免连续点击时先结束的波纹提前恢复、影响仍在进行的波纹。
- **关联 skill**：`uikit-styling-theming`

### [x] D33. `translateTextMessage` 未对 `result.translations` 做空值检查

- **现象**：`const translation = result.translations[0]` 假设 `result.translations` 一定存在且为数组。SDK 返回结构不含 `translations` 字段时会抛 `TypeError`。
- **证据**：`composables/use-message-actions.ts` L104-L108。
- **建议修法**：`const translation = result?.translations?.[0]`。
- **修复**：已于 2026-07-28 修复。`use-message-actions.ts` 改为 `result?.translations?.[0]`，空值走已有 else 分支复位 `setTranslating(msgId, false)`，SDK 返回缺 `translations` 字段不再抛 TypeError。
- **关联 skill**：`uikit-store-composable`

### [x] D34. `message-list.vue` 存在遗留 TODO 注释

- **现象**：`// TODO: 处理其他操作（转发）` 但转发功能已在 `chat.vue` 中通过 `ForwardModal` 完整实现，该 TODO 可能是遗留。
- **证据**：`modules/chat/message-list/message-list.vue` L392。
- **建议修法**：清理该 TODO 注释。
- **修复**：已于 2026-07-28 修复。删除 `message-list.vue` 中遗留的 `// TODO: 处理其他操作（转发）` 注释（转发功能已在 `chat.vue` 通过 `ForwardModal` 完整实现）。
- **关联 skill**：`uikit-lint-governance`

### [x] D36. Cell 类组件视觉不一致 + 重复代码（EmCell 已建，存量已收敛）

- **现象**：会话列表项、联系人项、群组项、群管理导航项、操作行等 cell 类组件的 padding/margin/圆角/transition 各写一套，视觉不统一。`contact-item-default.vue` 与 `group-item-default.vue` 代码 ~90% 重复。`group-management-section` 和 `chat-info-drawer` 的操作行未走 `--uikit-item-hover-*` 体系。
- **证据**：
  - `conversation-item.vue`：`padding: 12px var(...)` + `transition: background-color 0.15s`（硬编码）
  - `contact-item-default.vue` / `group-item-default.vue`：几乎相同的 props/CSS/模板，仅数据源不同
  - `group-management-section.vue` 操作行：`padding: 10px 12px` 硬编码，未走 `--uikit-item-hover-*`
  - `chat-info-drawer.vue` 群主操作行：同上
- **修复**：
  - `contact-item-default.vue`、`group-item-default.vue` 已基于 `EmCell` 重构；
  - `group-member-list.vue` 成员项、`create-group-modal.vue` 已选联系人、`presence-selector.vue` 选项、`block-list.vue` 成员项、`pinned-bar.vue` 展开项、`combine-message-modal-item.vue` 消息摘要项均已改用 `EmCell`；
  - `group-management-section.vue`、`chat-info-drawer.vue` 群主操作行已改用 `EmCell`，通过 `:inset-hover="false"` + 局部 `--uikit-item-hover-padding-x: 12px` + `--uikit-cell-height-compact: 40px` 实现卡片内操作项的顶满 hover 效果，并沉淀为 `uikit-cell-contract` 的「卡片内操作项模式」；
  - `conversation-item.vue` 的 transition 已改用 `var(--uikit-anim-duration/easing)`，其 `padding` 因 `auto-height` 模式需要保持 `12px var(...)`；
  - 所有 cell 类组件统一使用 `--uikit-item-hover-*` / `--uikit-anim-*` 变量。
- **关联 skill**：`uikit-cell-contract` / `uikit-component-authoring` / `uikit-styling-theming`

---

### [x] D37. 统一 UIKit 日志体系，替换直接 console 输出

- **现象**：UIKit 已新建 `utils/logger.ts` 但能力较薄（仅提供原始 `log`）；代码中仍存在多处直接 `console.warn` 等原生输出，且各模块没有统一命名空间、级别控制和运行开关，不利于问题排查和生产环境管控。
- **证据**：`packages/uikit-im/src/utils/logger.ts` 目前只有 `log`；`sdk/domain/group-domain.ts` L270 等仍有 `console.warn`；多个模块错误处理仅 `console.warn` 或无日志。
- **建议修法**：
  1. 扩展 `utils/logger.ts`：增加 `debug/info/warn/error` 级别、`createLogger(namespace)` 命名空间、`setLogLevel/getLogLevel` 全局开关、基于级别的过滤；
  2. 在 `UIKitClient` / `UIKitProvider` 初始化时根据 `debug` 配置自动设置日志级别；
  3. 按模块为 `client.ts` 和各 `domain`/`composable` 创建 `createLogger('UIKit:xxx')`，替换所有 `console.warn`；
  4. 版本输出等需要自定义样式的地方仍保留 `log` 作为底层输出能力。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认建议 1/3/4 已落地，建议 2 本轮补接线，TECH-DEBT 漏勾）。现状：`utils/logger.ts` 已完整实现四级 `debug/info/warn/error` + `createLogger(namespace)` + `setLogLevel/getLogLevel` 全局开关 + `setLogCollector` sink（全量日志经 `logger-binding.ts` 接入 `log-store.ts` IndexedDB 持久化，超出原建议）；全仓 22 处 `createLogger('UIKit:xxx')` 命名空间（composables/sdk/domain/client），原生 `console.warn` 残留仅 `log-store.ts:148` 一处（独立通用内核，注释声明设计如此）；`log` 保留为底层自定义样式输出。**本轮补建议 2**：`uikit-provider.vue` 的 `logger.uikitLevel` prop 此前只控制持久化收集级别（`configureLogPersistence`），未控制 console 输出级别——已在同 watch 中接线 `setLogLevel(loggerConfig?.uikitLevel ?? 'info')`，生产 'info'、排查临时调 'debug' 即时生效（含运行期切换）。SDK 日志级别走 `sdk-log-capture.ts` 的 `setLogLevel('DEBUG')` 捕获链路，独立于 UIKit 层。
- **关联 skill**：`uikit-lint-governance` / `uikit-store-composable`

---

### [x] D35. H5 集成体验改进（demo 集成时反向发现）

- **现象 1**：`EmConversationContainer` 未暴露「用户点击某会话」事件供 H5 页面栈导航。内部 `conversation-list` emit 了 `@select`，容器层只 emit `conversation-select`，且选中后直接调 `selectConversation()` 设置 currentConversationId。H5 场景只能 watch `stores.conversation.currentConversationId` 间接实现推页面栈，不够直观。
- **现象 2**：`EmContactContainer` 的 `@contact-click` / `@group-click` 事件只告知「谁被点了」，不管导航。H5 业务需自己管页面跳转，缺少标准做法示例。
- **现象 3**：`EmPopup` `position="bottom"` 时无 `max-height` 约束，H5 弹出会占满全屏，需业务侧自行加 `max-height` + 圆角。
- **现象 4**：`h5.fontScale` 目前纯占位，设值后无组件消费 `--uikit-font-scale` 做字号缩放，文档应标注「暂未生效」避免误解。
- **现象 5**：缺乏官方 H5 集成示例 / guide 页面，业务方从零摸索成本高。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认四个现象均已修复，TECH-DEBT 漏勾）。现象 1：`conversation-container.vue:81,104-106` 已暴露 `conversation-select` 与 `conversation-click` 事件；现象 2：`contact-container.vue:220,226,378,447` 已暴露 `contact-click` / `group-click`；现象 3：`popup.vue:370-372` bottom 弹出层已加 `max-height: 80vh` + `padding-bottom: var(--uikit-safe-bottom)`；现象 4：`uikit-provider.vue:420-423` 已把 `h5.fontScale` 接线到 `themeStore.setFontSizeScale`（写入 `--uikit-font-scale` 驱动字号 token），`apps/docs/guide/h5-adaptation.md:32` 已更新为「已由主题字号体系接管，建议使用 theme.fontSize」；现象 5：官方 H5 适配指南页 `apps/docs/guide/h5-adaptation.md` 已存在（安全区/键盘/下拉刷新/长按）。
- **建议修法**：
  1. `EmConversationContainer` 增加 `@conversation-click` 事件或文档说明 H5 导航标准模式；
  2. `EmPopup` bottom 模式自动限制 `max-height: 85vh` + 顶部圆角；
  3. `h5.fontScale` 文档标注 P2 预留暂未生效；
  4. 补充 H5 集成 guide 或 demo 页面。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-component-authoring`

### [x] D56. 已读状态可被送达回执降级

- **现象**：`onMessageDelivered` 无条件 `updateMessageStatus(id, 'delivered')`，store 无状态机守卫。已读回执先到、送达回执后到时，消息从 `read` 退回 `delivered`。
- **证据**：`sdk/event/chat-events.ts:188-191`；`store/message.ts:194-197`。
- **建议修法**：加状态序（sending<sent<delivered<read）只升不降。
- **修复**：已于 2026-07-28 修复。`store/message.ts` 引入 `STATUS_ORDER`（sending < sent < delivered < read）状态机，`updateMessageStatus` 只升不降，后到的送达回执不再把已读消息降级回 delivered。
- **关联 skill**：`uikit-sdk-adapter-architecture`

### [x] D57. `clearConversationMessages` 清理键错位，合并消息缓存泄漏

- **现象**：用 `conversationId` 删 `parsedCombineMessageMap`，但该 map 以 **messageId** 为键。清会话/删会话后解析过的合并消息（含大 `messageList`）永远残留，且下次同 messageId 会读到陈旧数据。`pinnedMessageMap`、`atMeMessageMap` 按 conversationId 是对的，只有这处错。
- **证据**：`store/message.ts:289`（对比 `:27,46-52` 的键定义）。
- **建议修法**：清会话时遍历该会话消息 id 逐键删除，或将 `parsedCombineMessageMap` 改为按 conversationId 分组存储。
- **修复**：已于 2026-07-28 修复。`store/message.ts` 的 `clearConversationMessages` 改为按该会话消息的 messageId 逐键清理 `parsedCombineMessageMap`，清会话/删会话后合并消息缓存（含大 `messageList`）不再残留。
- **关联 skill**：`uikit-store-composable`

### [x] D58. `sendChannelAck` 无未读守卫、每次选会话调用两次且无节流

- **现象**：注释自称「内部已做未读数为 0 跳过」，实际 domain 直接调 SDK 无任何守卫；`conversation-list` 的 handleSelect 与 `chat.vue` 的 watch currentConversation 同一次点击各调一次 → 重复请求；当前会话每来一条消息就发一次 `clearConversationUnreadMessageCount`，无节流，高频群聊下是明显的协议请求放大。
- **证据**：`modules/chat/chat.vue:401,419`；`modules/conversation/conversation-list.vue:206-208`；`composables/use-conversation.ts:160-165` → `sdk/domain/conversation-domain.ts:126-129`；`sdk/event/chat-events.ts:159-171`。
- **建议修法**：补 `unreadCount === 0` 短路；去掉双调用中的一路；按会话做节流。
- **修复**：已于 2026-07-28 修复。`sdk/domain/conversation-domain.ts` 的 `sendChannelAck` 补 `unreadCount === 0` 短路，并按会话做 1s 节流；chat.vue 与 conversation-list 的双调用入口保留，但重复请求被 domain 层节流合并，高频群聊下的协议请求放大消除。
- **关联 skill**：`uikit-store-composable`

### [x] D59. UserInfoDomain 订阅队列可永久滞留

- **现象**：flush 进行中新 push 进 `subscribeQueue` 的 id，因 `subscribeFlushPromise` 非 null 直接返回，flush 结束后队列里的 id 没有任何后续触发，直到下一次外部调用 `subscribeUserInfos` 才会被捎带 flush。
- **证据**：`sdk/domain/user-info-domain.ts:115-121`。
- **建议修法**：flush 结束（finally）后检查队列非空再排一轮。
- **修复**：已于 2026-07-28 修复。`sdk/domain/user-info-domain.ts` 的 flush 结束后检查 `subscribeQueue` 非空则再排一轮，flush 进行中新 push 进来的 id 不再滞留到下一次外部调用。
- **关联 skill**：`uikit-store-composable`

### [x] D60. presence watch 订阅失败被静默且不重试

- **现象**：`void subscribePresence(...)` 无 catch（unhandled rejection）；`current` 乐观更新，订阅失败的 id 不会再补订阅，在线状态就此缺失且无感知。
- **证据**：`composables/use-presence.ts:85-87,91-95`。
- **建议修法**：补 catch，失败时回滚乐观更新并重试订阅。
- **修复**：已于 2026-07-28 修复。`composables/use-presence.ts` 的 `subscribePresence` 调用补 catch，订阅失败时移除失败 id（不再乐观保留），后续触发可重新订阅，在线状态不再静默缺失。
- **关联 skill**：`uikit-store-composable`

### [x] D61. 群已读回执链路断链：`needReadReceipt` 未接通 + 已读弹窗未读列表恒空

- **现象 1**：`_enableGroupAck` 算完即弃，发送时从不设置 `needReadReceipt`（注释自承「未接通」），对端收不到回执请求 → `onMessageReadReceipts` 群聊分支的 `groupReadCount` 永远是初始值。
- **现象 2**：群已读弹窗「未读列表」`modalUnreadList.value = []` 硬编码，未读 Tab 永远空（注释自承认未接群成员差集）。
- **证据**：`composables/use-message-send.ts:35-48`；`sdk/event/chat-events.ts:198-202`；`modules/chat/message-list/message-list.vue:449-458`。
- **建议修法**：发送时按开关设置 `needReadReceipt`，未读列表接群成员差集；或下掉 UI 上的已读人数/未读 Tab 展示。
- **修复**：现象 1 已于 2026-07-28 早些时候修复（`use-message-send.ts` 发送群消息按开关接通 `needReadReceipt`）。现象 2 已于 2026-07-28 修复：`message-list.vue` 的 `onGroupReadClick` 未读列表改为「群成员 − 已读 − 消息发送者」差集——成员优先取 `stores.group.getGroupMembers` 缓存，缺失时 `fetchGroupMembers` 拉取一页后重取；成员拉取失败降级为未读列表为空（不影响已读 Tab）。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-store-composable`

### [x] D62. 删除会话默认连漫游消息一起删

- **现象**：`deleteConversation(id, deleteRoamingMessages = true)` 且会话列表弹窗默认勾选删除历史。删除会话的默认行为是清掉服务端漫游消息（影响所有设备），与主流 IM「删除会话≠删历史」的默认相反。
- **证据**：`composables/use-conversation.ts:177`；`modules/conversation/conversation-list.vue:230-234`。
- **建议修法**：默认改 `false`，弹窗默认不勾选删除历史。
- **修复**：已于 2026-07-28 修复。`use-conversation.ts` 的 `deleteConversation` 默认 `deleteRoamingMessages` 改为 `false`（注释同步改为「默认保留漫游消息，删除会话≠删历史」）；`conversation-list.vue` 删除弹窗的 `deleteWithHistory` 初始值及 `handleDelete` 重置值均改为 `false`，默认不再勾选删除历史。
- **关联 skill**：`uikit-store-composable`

### [x] D63. 会话切换即已读，不判断页面可见性

- **现象**：当前会话收到消息立即清未读，不看 `document.visibilityState`。页面在后台标签时消息被标记已读，用户实际并未看到。
- **证据**：`sdk/event/chat-events.ts:159-171`。
- **建议修法**：清未读前判断页面可见性，不可见时保持未读。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`sdk/event/chat-events.ts:374-395` onMessage 清未读已加 `isPageVisible = document.visibilityState === 'visible'` 守卫（注释「仅在页面可见时标记已读；页面隐藏时用户实际未看到，保持未读」），后台标签收消息不再清未读。
- **关联 skill**：`uikit-store-composable`

### [x] D64. token 过期无对外回调

- **现象**：`onTokenWillExpire/onTokenExpired` 只打日志，UIKit 未向应用层暴露刷新 token 的钩子，过期后用户无感知地断链。
- **证据**：`sdk/event/connection-events.ts:33-40`。
- **建议修法**：通过 provider options 暴露 `onTokenWillExpire/onTokenExpired` 回调。
- **修复**：已于 2026-08-15 核销（2026-08-15 消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。链路完整：`EmUIKitProvider` props `onTokenWillExpire/onTokenExpired`（`uikit-provider.vue:139,141,243-246`）→ `useUIKit` options `connectionCallbacks`（`use-uikit.ts:114,245`）→ `registerEventHandlers`（`sdk/event/registry.ts:18-21`）→ `createConnectionHandlers` 触发 `callbacks.onTokenWillExpire?.()/onTokenExpired?.()`（`connection-events.ts:47-56`）。核销时补对外类型导出：`ConnectionEventCallbacks` 从 `sdk/index.ts` re-export（此前类型仅内部可见）。真实接入验证（业务侧刷新 token 后自动恢复）列入 docs/CONSUMER-VALIDATION-CHECKLIST.md 阶段 B3 首个验证项。
- **关联 skill**：`uikit-sdk-adapter-architecture`

### [x] D65. `conversation-container` 的 `pageSize`/`includeEmptyConversations` 是死 props

- **现象**：声明并设默认值，但模板与逻辑中从未使用；实际加载走 `refreshConversations()` 和 `useConversation().loadMoreConversations(pageSize=50)`，`ConversationDomain.loadMore` 本身还是无分页的重读本地列表。
- **证据**：`containers/conversation-container/conversation-container.vue:12-14,56-58,89`；`composables/use-conversation.ts:131`；`sdk/domain/conversation-domain.ts:132-136`。
- **建议修法**：接上真实分页或删除死 props。
- **修复**：已于 2026-07-28 修复。按「删除死 props」方案处理：`conversation-container.vue` 移除从未使用的 `pageSize`/`includeEmptyConversations` 两个公开 props（公开 props 变更），加载路径统一走 `refreshConversations()` / `loadMoreConversations()`。
- **关联 skill**：`uikit-component-authoring`

### [x] D66. `contact-container` 废弃 props 兼容层失效

- **现象**：`props.showNotice ?? props.showNewRequest` 等四处；因 `withDefaults` 已给 `showNotice: true`、`noticeCount: 0`，`??` 右侧的 `showNewRequest/newRequestCount/newRequestLabel/newRequestIcon` 永远取不到，标注 `@deprecated` 的旧 props 传了也被静默忽略。
- **证据**：`containers/contact-container/contact-container.vue:270,273,278,281`（默认值见 `:158,161`）。
- **建议修法**：兼容判断改为「显式传了新 prop 才优先」，或直接删除旧 props。
- **修复**：已于 2026-07-28 修复。`contact-container.vue` 的 `showNotice`/`noticeCount` 默认值从 `withDefaults` 移入 computed，`props.showNotice ?? props.showNewRequest` 等 `??` 兼容链恢复生效，显式传旧 props（`showNewRequest`/`newRequestCount` 等）时正确兜底。
- **关联 skill**：`uikit-component-authoring`

### [x] D67. 会话自定义操作 `custom-action` 事件被吞

- **现象**：conversation-item 对无 handler 的自定义 action emit `custom-action`；conversation-list 未监听、未声明、未向上 re-emit → 外层拿 `customActions` 不传 handler 时点击无反应。
- **证据**：`modules/conversation/conversation-item.vue:46,176-181`；`modules/conversation/conversation-list.vue:63-66,302-317`。
- **建议修法**：conversation-list 声明并 re-emit `custom-action`。
- **修复**：已于 2026-07-28 修复。`conversation-list.vue` 的 emits 声明新增 `(e: 'custom-action', key, conversation)`，新增 `handleCustomAction` 向上 re-emit，模板 `ConversationItem` 挂 `@custom-action`；外层不传 handler 的自定义操作点击可达。
- **关联 skill**：`uikit-component-authoring`

### [x] D68. 群成员列表双数据源、事件不刷新

- **现象**：`group-member-list.vue` 自建 `localMembers` 本地副本；`MEMBERS_JOINED/EXITED` 事件只更新 store，打开中的成员列表不刷新；chat.vue 邀请成功后 `chatInfoDrawerRef.value?.refreshMemberList()` 在二级页未打开时是 no-op，抽屉头像九宫格（读 store）与成员页（读 localMembers）可能不一致。
- **证据**：`modules/group/group-member-list.vue:80-81,171-174`；`sdk/event/group-events.ts:75-94`；`modules/chat/chat.vue:586`。
- **建议修法**：成员列表统一读 store，移除 `localMembers` 副本。
- **修复**：已于 2026-07-28 修复。`group-member-list.vue` 移除 `localMembers` 本地副本，成员列表统一读 store，`MEMBERS_JOINED/EXITED` 事件更新 store 后打开中的成员页即时刷新，与抽屉头像九宫格数据源一致。
- **关联 skill**：`uikit-store-composable`

### [x] D69. Popup 无键盘可访问性

- **现象**：全文无 ESC 关闭、无 focus trap、无 `role="dialog"`/`aria-modal`，键盘/读屏用户无法关闭弹层。
- **证据**：`components/popup/popup.vue`。
- **建议修法**：至少加 ESC → close（可配 prop），补 `role="dialog"`/`aria-modal`。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`popup.vue` 已有 `useEscToClose`（`closeOnEsc` prop 可配，L207）+ 模板 `role="dialog"`/`:aria-modal="props.overlay"`（L287-288）。focus trap 未实现（需引入 focus-trap 依赖，属增强项，可另立条目）。
- **关联 skill**：`uikit-component-authoring`

### [x] D70. 弹层关闭事件重复触发链

- **现象**：popup 遮罩点击同时 emit `update:show` + `close`；user-card-modal 两个 handler 各自再 emit `update:show(false)` → 消费者收两次；presence-selector-modal 更糟：setter 发 close，`@close→onCancel` 又走一次 setter → `close` 发两次，`onPresenceSelectorClose` 连带 `loadData()` 跑两遍。
- **证据**：`components/popup/popup.vue:159-162`；`components/user-card/user-card-modal.vue:170-175,183-184`；`components/presence-selector/presence-selector-modal.vue:26-33,46-48`。
- **建议修法**：Popup 只 emit `update:show`，`close` 由消费者自行推导；或 modal 层去掉重复转发。
- **修复**：已于 2026-08-15 核销 + 补修。`user-card-modal.vue` 已修（`onClose` 注释明确「Popup 的 close 事件已携带 update:show(false)，不再重复 emit」，只发 `close`）；**本轮补修 `presence-selector-modal.vue`**：移除 `showModel` computed setter 的重复转发（原 `@update:show → setter → 再 emit` 导致 `update:show` 双发），改为 Popup `@update:show` 直接转发 + `@close` 转发，`onCancel` 显式 `emit('update:show', false)` + `emit('close')` 各一次；消费者 `update:show`/`close` 均单发。
- **关联 skill**：`uikit-component-authoring`
- **关联 skill**：`uikit-component-authoring`

### [x] D71. Avatar 图片加载失败无占位

- **现象**：`img` 无 `@error` 处理，src 404 时显示破图图标而非回退到名字文字。
- **证据**：`components/avatar/avatar.vue:64`。
- **建议修法**：加 `imgError` ref，error 后切到文字分支。
- **修复**：已于 2026-07-28 修复。`avatar.vue` 新增 `imgError` ref，img 改 `v-if="props.src && !imgError"` + `@error="imgError = true"`，加载失败回退到文字头像分支；`watch(() => props.src)` 重置错误态。
- **关联 skill**：`uikit-component-authoring`

### [x] D72. user-card 点头像 `presence-click` 触发两次

- **现象**：`onAvatarClick`（editable 时 emit presence-click）与模板上的 `@presence-click` 转发（Avatar 内部点击也 emit）叠加 → 一次点击 emit 两次。
- **证据**：`components/user-card/user-card.vue:76-80,104`；`components/avatar/avatar.vue:51-54`。
- **建议修法**：只保留 Avatar 内部那一路。
- **修复**：已于 2026-07-28 修复。`user-card.vue` 的 `onAvatarClick` 不再 emit `presence-click`（Avatar 内部点击已 emit、经模板 `@presence-click` 转发一路），只保留 `avatar-click`，一次点击不再触发两次。
- **关联 skill**：`uikit-component-authoring`

### [x] D73. Input 死 prop `rows` 与变体无条件缩进

- **现象**：`rows` 声明后从未使用（无 textarea 分支）；search/filled/ghost/underline 变体无条件 `padding-left: 28px`，未传 `prefixIcon` 时文字莫名缩进。
- **证据**：`components/input/input.vue:12,154,172,191,211`。
- **建议修法**：删 `rows`；缩进只在有 prefix icon 时加。
- **修复**：已于 2026-07-28 修复。`input.vue` 删除从未使用的 `rows` prop（全仓无调用方）；search/filled/ghost/underline 四变体去掉无条件 `padding-left: 28px`，有 prefixIcon 时由 `.uikit-input--with-prefix`（优先级更高）接管缩进，渲染结果与改前一致。
- **关联 skill**：`uikit-component-authoring`

### [x] D74. emoji-picker 关闭能力薄弱

- **现象**：只能靠右上角 × 关闭，无遮罩、无外部点击关闭、select 后不收起（也不提供该选项）。
- **证据**：`components/emoji-picker/emoji-picker.vue:49`。
- **建议修法**：加 `closeOnSelect` / 外部点击关闭，或明确由 Popup 包裹使用。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`emoji-picker.vue` 已有 `closeOnSelect` prop（默认 false，select 后经 `emit('update:show', false)` 收起）+ 右上角关闭按钮；外部点击关闭由 Popup 包裹（`close-on-click-overlay`）提供，组件自身 `update:show` 受控。
- **关联 skill**：`uikit-component-authoring`
- **关联 skill**：`uikit-component-authoring`

### [x] D75. 弹层 z-index 体系单薄

- **现象**：所有弹层默认 zIndex 2000，toast 硬编码 9999。嵌套弹窗（user-card-modal → presence-selector-modal）同级靠 DOM 顺序取胜，非常规关闭顺序下有被压风险。
- **证据**：`components/popup/popup.vue:31`；`components/toast/toast.vue:45`。
- **建议修法**：引入递增 z-index 管理。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`utils/z-index.ts` 已实现全局递增分配器（`nextZIndex()` 从 2000 起每次 +1 不复用，`resetZIndex()` 供测试/登出），`popup.vue` 打开时经 `allocatedZIndex = nextZIndex()` 取递增 z-index，后开弹层必在上层；toast 9999 保持（Toast 独立于弹层体系，须恒高于所有弹层）。
- **关联 skill**：`uikit-component-authoring`
- **关联 skill**：`uikit-component-authoring`

### [x] D76. presence-selector 空自定义文本可提交

- **现象**：`onConfirmCustom` trim 后为空也 emit `select('custom', '')`。
- **证据**：`components/presence-selector/presence-selector.vue:79-82`。
- **建议修法**：空值禁用或回退。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`onConfirmCustom`（L123-129）已 `const text = customText.value.trim(); if (!text) return` 空值短路，不再提交空自定义文本。
- **关联 skill**：`uikit-component-authoring`
- **关联 skill**：`uikit-component-authoring`

### [x] D77. 移动端强制 simple 输入模式，tiptap 富文本配置被静默忽略

- **现象**：`isMobile` 时 `inputMode` 强制 `'simple'`，用户配 `mode:'rich'` 无任何警告地被丢弃；同时移动端只有单行 input，多行长文本输入体验差（tiptap 编辑器在移动端根本不会出现，属能力阉割）。
- **证据**：`modules/chat/message-input/index.vue:85-90`；`modules/chat/message-input/simple-input.vue:54`。
- **建议修法**：至少文档注明或在 rich 被丢弃时 warn；或提供 multi-line 移动端形态。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`modules/chat/message-input/index.vue:108-115` 移动端 + `mode:'rich'` 时已 `logger.warn('[MessageInput] 移动端已强制使用 H5Input，mode=rich 配置被忽略')`，不再是静默丢弃；「移动端固定渲染 H5Input，不走 simple/rich 分支」已有注释说明。文档标注本轮补充：`apps/docs/guide/h5-adaptation.md` 新增「输入框模式」小节。multi-line 移动端形态仍属能力缺口，如需支持另立新条目。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D78. 长按滚动锁对真实滚动容器无效，`preventScroll` 名不副实

- **现象**：`use-long-press.ts` 锁 `document.body.overflow`，而消息列表/会话列表是内部容器滚动，锁不住；实际防冲突只靠 10px `moveThreshold`。功能上可用，但 `preventScroll` 选项名不副实。
- **证据**：`composables/use-long-press.ts:42-52`。
- **建议修法**：锁定实际滚动容器，或文档/命名说明只锁 body。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`use-long-press.ts` JSDoc 已明确「`preventScroll` 仅锁 body，对内部滚动容器无效，防冲突主要依赖 `moveThreshold`」（L8-9），命名/文档说明已补，与实现一致。
- **关联 skill**：`uikit-h5-adaptation`
- **关联 skill**：`uikit-h5-adaptation`

### [x] D79. 虚拟滚动模式下拉加载静默失效

- **现象**：`usePullRefresh(listRef, ...)`，而消息数 > 100 时走 `MessageVirtualList`，`listRef` 不存在，下拉手势无目标；仅靠虚拟列表 `reach-top` 兜底，与 pull 指示器逻辑脱节。
- **证据**：`modules/chat/message-list/message-list.vue:304,565,584`。
- **建议修法**：虚拟滚动模式下禁用自定义下拉刷新指示，或把手势挂到虚拟列表容器。
- **修复**：已于 2026-07-28 修复。`message-list.vue` 在消息数走 `MessageVirtualList`（虚拟滚动）时禁用自定义下拉刷新手势与指示，仅保留虚拟列表 `reach-top` 加载兜底，两条加载路径不再脱节。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D80. popup 自监听 window resize，违反「统一从 useUIKit().h5 取」规则

- **现象**：`useEventListener(window, 'resize', ...)`（用于锚定重定位），与 SKILL「组件禁止自监听 resize/visualViewport」的硬规则冲突。
- **证据**：`components/popup/popup.vue:147-149`。
- **建议修法**：改为订阅 `h5.viewport`。
- **结论（2026-08-15 消费者验证准备时评估）**：**有意保留**。`Popup` 是完全独立的基础组件（仅依赖 vue/vueuse/locale/key-bindings/z-index，不依赖 UIKitContext，可脱离 provider 单独使用），锚定模式（传 `anchor`）下的 resize 监听是「锚点重定位跟随窗口变化」的组件级职责，与 H5 适配的全局 viewport 监听（安全区/键盘/尺寸）用途不同；`useEventListener` 由 vueuse 在作用域销毁时自动清理，无泄漏。SKILL「组件禁止自监听 resize/visualViewport」的规则适用范围应为**依赖 provider 的业务组件**（避免重复监听），不适用于自包含基础组件。维持现状，文档/skill 已注明边界。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D81. `safeArea` 开关非响应式，运行期改 `:h5` prop 不生效

- **现象**：`uikit-provider.vue` 只在 `onMounted` 覆写一次；`use-uikit.ts` 把 `options.h5` 快照传入 `useH5Adaptation`，运行期改 `:h5` prop 不生效（与 D31 features 静态快照同源）。
- **证据**：`containers/uikit-provider/uikit-provider.vue:202`；`composables/use-uikit.ts:106`。
- **建议修法**：watch `props.h5` 变更重新应用覆写，或与 D31 一并改 computed。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`uikit-provider.vue:427-447` 已 `watch(() => props.h5?.safeArea)`：`false` 时把 `--uikit-safe-*` 四个变量强制覆写为 `0px`，恢复时 removeProperty；组件消费的是 CSS 变量（h5-input.vue:102,807、chat.vue:1323、message-list.vue:966、conversation-list.vue:665,796），覆写链路生效，运行期切换 `:h5="{ safeArea }"` 即时生效。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D82. emoji 面板写死 320px，窄屏溢出宽屏留白

- **现象**：`.emoji-picker-wrapper` 与 emoji-picker 固定 `width: 320px`，≤320px 窄屏溢出、宽屏底部弹层两侧留白，移动端底部弹层内未做宽度适配。
- **证据**：`modules/chat/message-input/index.vue:624`；`components/emoji-picker/emoji-picker.vue:69`。
- **建议修法**：宽度改 `min(320px, 100vw)` 或弹层内自适应。
- **修复**：已于 2026-08-15 核销（消费者验证准备时核查确认已实现，TECH-DEBT 漏勾）。`components/emoji-picker/emoji-picker.vue:140-141` 与 `modules/chat/message-input/index.vue:830-832` 的 `.emoji-picker` / `.emoji-picker-wrapper` 均已有 `width: 320px; max-width: calc(100vw - 24px)`，窄屏（≤320px）由 max-width 兜底不溢出。
- **关联 skill**：`uikit-h5-adaptation`

### [x] D83. hover 态移动端残留

- **现象**：大量 `:hover` 样式未包 `@media (hover: hover)`，移动端 tap 后 hover 态粘住（均有 `:active` 部分兜底，影响有限）。
- **证据**：`modules/conversation/conversation-item.vue:444`；`modules/chat/message-input/simple-input.vue:499` 等。
- **建议修法**：`:hover` 规则统一包 `@media (hover: hover)`。
- **修复**：已于 2026-08-15 修复。缩进感知脚本检测全仓**未包裹的顶层 `:hover` 规则 39 处**（16 个文件：icon-button 16 / cell 4 / contact-notice-list 3 / chat-info-drawer 2 / multi-select-bar 2 / group-member-list 2 等），批量包进 `@media (hover: hover) { ... }`（仅动包裹结构，属性不变）；其余组合选择器（如 `message-bubble-wrapper` 状态图标 hover）核查确认已在 `@media (hover: hover)` 内。移动端 tap 不再粘住 hover 态（依赖 `:active` 兜底反馈），桌面悬停行为不变；构建无 CSS 警告、lint 清零。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-styling-theming`
- **关联 skill**：`uikit-h5-adaptation` / `uikit-styling-theming`

### [x] D84. 其他小项集合（2026-07-28 四路审查遗留）

- **现象/证据**：
  - `modules/chat/chat.vue:430` `fetchPinnedMessages()` 未 await 且无 catch，失败产生 unhandled rejection；
  - `composables/use-conversation.ts:8` 模块级 `draftCache` 只增不减（跨账号累积），logout 未调 `clearAllDrafts`；
  - `composables/use-message-actions.ts:9-10` 多选状态模块级单例，logout/切账号不重置（D15 只补了会话切换清理）；
  - `modules/chat/message-list/message-list.vue:149-183` 一批多条新消息到达时 `unreadNewCount` 只 +1（按 watch 次数而非条数）；
  - 媒体消息重发仍是 warn + 静默 return（D19 只修「先删后发」），`message-list.vue:438-446` 的 `onResend` 视为成功、无 toast，失败媒体消息的「重发」入口形同虚设；
  - `modules/chat/chat.vue:634-649` `onGroupCardSendMessage` 不校验是否已加入该群即建会话并跳转，发送必然失败且无前置提示；
  - `composables/use-keyboard.ts:15-17` 只在 focusin 后 300ms 重算，无 focusout 处理，部分 Android WebView 下 `keyboardHeight` 会残留非 0。
- **建议修法**：逐条小修（补 catch / logout 清理 / 入群校验 / focusout 重算），无架构改动。
- **修复**：已于 2026-08-15 逐条核销（消费者验证准备时核查 + 本轮补修，TECH-DEBT 漏勾/部分残留）：
  1. `fetchPinnedMessages` unhandled rejection——已修：`chat.vue` 会话进入处 `fetchPinnedMessages().catch(...)`（失败仅 warn 不阻断）。
  2. `draftCache` logout 清理——已修：`use-uikit.ts` logout 内调用 `clearAllDrafts()`（草稿 key 本身含 appKey+currentUser 维度，跨账号不串）。
  3. 多选状态 logout 重置——已修：`use-uikit.ts` logout 内调用 `resetMultiSelectState()`。
  4. `unreadNewCount` 按条数计数——已修：`message-list.vue:227` `+= newLen - (oldLen || 0)`。
  5. 媒体消息重发无反馈——**本轮修复**：`use-message-send.ts` `resendMessage` 媒体分支由静默 `return` 改为抛 `MEDIA_RESEND_UNSUPPORTED` 标识错误；`message-list.vue` `onResend` catch 识别后 toast「图片/语音/视频/文件消息暂不支持重发」（新增 locale key `message.resendMediaUnsupported`，zh/en 双语）。
  6. `onGroupCardSendMessage` 入群校验——已修：`chat.vue` 先 `stores.group.getGroupById(groupId)`，未加入则 toast「尚未加入该群」并 return。
  7. `useKeyboard` focusout 重算——已修：已有 `handleFocusOut`（300ms 延迟后归零/重算）。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-store-composable` / `uikit-message-rendering`
- **关联 skill**：`uikit-store-composable` / `uikit-lint-governance`

### [x] D85. 未来扩展：Electron + 本地数据库（SQLite）消息/会话持久化

- **背景**：未来 UIKit 有较大可能在 Electron 环境使用，消息/会话数据需外接本地 DB——登录后从库加载回流 UIKit（冷启动不依赖网络）、收发写库、翻页先读本地再漫游。
- **结论**：架构支持低侵入扩展（Domain 依赖注入 + store 已有 `setConversationList`/`prependMessages` 批量回流入口 + `toUiMessage` 形态对齐），缺持久化抽象接口、历史加载数据源分支、会话列表与 SDK 同步快照的覆盖竞争处理。**详细调研与落地建议见 [ELECTRON-PERSISTENCE-RESEARCH.md](docs/ELECTRON-PERSISTENCE-RESEARCH.md)（2026-08-05 预研）**。
- **核销（2026-08-15，转 roadmap）**：预研已完成且架构结论明确，实施需 Electron 项目场景（当前仓库无 Electron 验证环境，下周为 Web Demo）——待 Electron 项目立项后按预研步骤实施（持久化抽象接口 → dataSource 分支 → 覆盖竞争处理），非当前 Web UIKit 债务。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-store-composable`

### [x] D86. 主题能力扩展：字号体系 / 适老版 / 密度 / 气泡色等语义 token

- **背景**：主题机制（变量契约 + `data-uikit-*` 驱动）健康，但覆盖面不足：字号 token 空白（357 处硬编码 px、`--uikit-font-scale` 只写不读）、无全局密度、气泡颜色等高频定制点无独立 token、Provider `theme` prop 偏窄（无 auto、非响应式）。
- **进展**：2026-08-06 Phase 2 完成核心链路：`theme/index.css` 新增 `--uikit-font-size-*` token 与 `--uikit-font-scale` 联动；`store/theme.ts` / `use-theme.ts` 新增 `fontSizeScale`、`setFontSize`（normal/large/xlarge）；`uikit-provider.vue` 支持 `theme.fontSize` 与 `theme.mode: 'auto'` 并响应式应用；`use-h5-adaptation.ts` 停止重复写 `--uikit-font-scale`；demo 外观面板加 标准/大/特大 三档切换；高频组件（chat/conversation/原子组件，45 个文件 144 处）字号已 token 化。2026-08-06 Phase 2.5 完成剩余低频文件字号 token 化：新增 `--uikit-font-size-8` token，57 个文件 207 处硬编码替换为字号 token，仅剩 4 处 story 内装饰性 emoji 尺寸保持 px。字号体系（除装饰性 emoji）已全覆盖，适老版切换可正常缩放。2026-08-06 Phase 3 完成高频语义 token：`theme/index.css` 新增 `--uikit-bubble-bg-other/self`、`--uikit-bubble-text-other/self`、`--uikit-chat-bg`、`--uikit-input-bg`；store 与 Provider 新增对应配置入口；text/file/voice/video/image/location/combine/custom 消息组件、聊天容器、输入区、时间分隔线全部接入语义 token；`--uikit-chat-bg` 使用 `background` 简写，默认可支持颜色/渐变/`url(...)` 图片背景。2026-08-06 Phase 4 完成 Provider 密度扩展：新增 `Density = 'compact' | 'normal' | 'comfortable'`，`theme/index.css` 通过 `[data-uikit-density]` 覆盖 `--uikit-cell-height*` / `--uikit-cell-padding-y` / `--uikit-list-gap` / `--uikit-header-padding-y`；`Cell` 默认/紧凑/大尺寸高度与 `auto-height` 内边距、`chat.vue` 头部内边距已接入；demo 外观面板加 紧凑/标准/宽松 三档切换。**后续可选项**：把密度变量扩展到输入区、消息气泡间距、抽屉内边距等更多组件。
- **关联 skill**：`uikit-styling-theming`
- **核销（2026-08-15）**：Phase 2（字号 token + font-scale + 适老档位）、Phase 2.5（剩余低频字号 token 化全覆盖）、Phase 3（气泡/聊天背景/输入区语义 token）、Phase 4（密度 compact/normal/comfortable + Provider 接线）均已完成并验证；剩余「密度变量扩展到更多组件」为可选优化，非债务。

### [x] D87. Demo 开发者友好模式（Dev Hints）：悬停展示环信接口 + 实现思路

- **背景**：demo 登录后默认开启教学覆盖层——悬停会话项/气泡等区域，浮出该功能用到的环信接口 + 文档链接 + UIKit 实现思路；气泡悬停延时出"点子"角标，点击展开详情抽屉。
- **实施（2026-08-06，uikit 零侵入）**：`apps/demo/src/dev-hints/` 三件套已落地——`types.ts`（类型定义）+ `registry.ts`（13 条元数据：会话列表/7 种类型气泡/通用气泡/历史消息/输入框/聊天容器，每条含环信接口 + 实现思路 + 参考文件；两轮匹配：具体内容优先，`.chat` 等容器级兜底）+ `use-dev-hints.ts`（`.demo-layout` 事件委托引擎：L0 悬停 200ms 出提示卡、L1 气泡 2s 出 💡 角标、离开后 300ms 延迟隐藏 + 移入覆盖层取消隐藏、scroll/resize 隐藏）+ `demo-dev-hint-card.vue`（提示卡 + 💡 角标 + EmPopup 右侧详情抽屉）。开关挂 `useDemoSettings` 新增 `devHintsEnabled`（默认开 + localStorage 记忆），设置抽屉新增「开发者」分类面板，移动端自动禁用。**待办**：5.x 官方文档站上线后补录 `api.docUrl`；注册表条目随 uikit 迭代同步维护。
- **关联 skill**：`uikit-component-authoring` / `uikit-sdk-adapter-architecture`

### [x] D88. 群已读详情未按 userId 去重，多端登录记作不同人已读

- **现象**：`getGroupMessageReadUsers` 返回的已读用户列表直接展示，未按 userId 去重。同一账号多端登录时每个设备各上报一条已读记录，弹窗已读列表重复展示同一用户，已读 Tab 计数把设备数当人数（记作不同人已读）。
- **证据**：`modules/chat/message-list/message-list.vue` 的 `onGroupReadClick`（`modalReadList.value = readUsers` 直接赋值）；SDK 类型 `GroupMessageReadUsersResult.users: ReadonlyArray<GroupMessageReadUser>`。
- **建议修法**：展示前按 `userId` 去重；成员差集侧同步防御去重。
- **修复**：已于 2026-08-06 修复。`message-list.vue` 的 `onGroupReadClick` 已读列表改为 `[...new Set(...)]` 按 userId 去重后赋值；未读列表的群成员 userId 同样去重后再做差集，避免异常数据重复展示。气泡上的 `groupReadCount` 为服务端统计 count（无用户列表），UIKit 侧无法去重，服务端需保证按人统计。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-component-authoring`

### [x] D89. 多处 `@media (hover: hover)` 块内选择器无缩进，触发 lint 报错与构建 CSS 警告
- **现象**：`message-bubble-wrapper.vue`、`shared-file-list-item.vue`、`conversation-item.vue` 等多个文件存在 `@media (hover: hover) {` 块内选择器未缩进（与包裹语句同层级），lint 报 `Insert ··`，构建时 esbuild 报 `Unexpected "@media"` CSS 警告（不影响产物）。疑似历史 `wrap-hover` 脚本批量包裹 hover 样式时未补缩进。
- **建议修法**：对 `@media (hover: hover)` 块内选择器统一补缩进；或按文件逐个修复后跑 `pnpm exec eslint --fix <file>` 校验。
- **修复**：已于 2026-08-15 修复。三部分：
  1. **0 缩进选择器补缩进**：脚本检测全量 `@media (hover: hover) {` 块内 0 缩进选择器，**39 个文件 56 行**补 2 空格（仅动缩进，CSS 语义不变）；另修 `shared-file-list-item.vue` 选择器块内缩进。
  2. **构建警告真根因**（本条原归因于缩进，实际根因在 `copyable-text.vue`）：`@media` 前一行是逗号结尾的选择器列表（`.copyable-text:hover .copyable-text__btn,`），esbuild 解析错位报 `Unexpected "@media"` ——已把两个 hover 选择器合并进 `@media` 块修复，**build CSS 警告消除**（此前 1318/1321 行警告即此）。
  3. **顺带修复**：`input.vue` 的 `@media (hover: none), (max-width: 767px)` 原嵌套在 `.uikit-input__field` 规则块内（CSS nesting 写法，原生 CSS 下浏览器可能丢弃）——平铺到顶层后，D54 的移动端 16px 覆写确认真正生效（dist 中 `@media (hover:none),(max-width:767px){.uikit-input__field{font-size:16px}}` 存在）；并对 39 个文件跑 `eslint --fix` 清理格式错误。
  - **剩余**：这 39 个文件仍有 6 个**既有 JS 逻辑错误**（`chat.vue` 2 处 / `rich-input.vue` 2 处 / `simple-input.vue` 1 处 `no-use-before-define`、unused var），与 CSS 缩进无关、不可自动修，另立条目跟进。
- **关联 skill**：`uikit-lint-governance` / `uikit-styling-theming`

### [x] D90. 面性图标集接入：主题级 iconStyle 切换 + 组件选中态配对

- **背景**：设计师交付面性（filled）图标集 88 个（`面性/icon/filled/`），与线性集命名 1:1 对应；缺失的 32 个为箭头/对勾等纯线条图形（无面性隐喻，属正常）。面性在小尺寸状态图标与选中态辨识度更优（典型如 `pin`）。
- **结论**：技术可行性高（`icon-map`/`EmIcon` 已有填充/描边双渲染分支，加第二注册表 + 缺失回落即可）。推荐「主题级 `iconStyle` 开关（品牌定制）+ 组件选中态自动配对（默认体验）」组合，不做面向终端用户的全局面性开关。**详细盘点、方案权衡与落地步骤见 [ICON-STYLE-SYSTEM-RESEARCH.md](docs/ICON-STYLE-SYSTEM-RESEARCH.md)（2026-08-06 预研）**。
- **资产合并策略（2026-08-07 沉淀，原根 `ICON-ASSET-MERGE-STRATEGY.md` 已删除归档至本条目）**：`packages/uikit-im/src/assets/icons` 是运行时唯一权威图标库（`EmIcon`/`icon-map.ts` 只认这里）；候选素材库 `assets/icons-next` 已整目录删除（2026-08-07）；设计源目录（`线性/icon/stroked`、`面性/icon/filled`、`消息状态以及未读状态`）为设计师本地工作产物、gitignore 已排除，后续新素材统一放仓库外（设计稿/蓝湖/Figma），由负责工程师评估后复制/替换进 `assets/icons` 并在 `icon-map.ts` 注册；合并采用批次化 + 分类映射表 + 同名脚本对比，不整体覆盖，避免未经验证的视觉回归。
- **关联 skill**：`uikit-styling-theming` / `uikit-component-authoring`
- **核销（2026-08-15，转 roadmap）**：方案与落地步骤已定（见 [ICON-STYLE-SYSTEM-RESEARCH.md](docs/ICON-STYLE-SYSTEM-RESEARCH.md)：第二注册表 `assets/icons-filled/` + `getIconSvg(name, style?)` 回落线性版 + 主题级 `iconStyle` 开关 + 选中态配对）；**88 个面性 SVG 资产尚未提交进包**（设计师源目录 gitignore，规范化产物待工程师按资产合并策略评估后落地）——资产就绪后按预研步骤实施，非当前债务。

### [x] D91. 数字胶囊（Digital Capsule）消息状态与未读数设计落地

- **背景**：设计师交付「数字胶囊」规范（`消息状态以及未读状态/`），含消息状态（空心圆=未读 / 空心圆+对勾=已读）与未读数徽章（按 units/tens/hundreds 位数调整胶囊宽度）两套视觉；同时提供 filled/stroked 两种风格与 normal/small 两种尺寸。
- **现状**：`Badge` 组件尚未按位数规范宽度，无 `filled/stroked` 与 `small` 变体；消息状态仍使用通用 `check`/`doneAll` 图标，缺少 `status/circle`、`status/circle_check`、`status/dot`、`status/dot_check` 专用资源；`iconStyle` 主题切换（D90）尚未实施，无法一键联动。
- **修复（2026-08-06）**：
  1. 重构 `Badge`：按位数设定胶囊宽高（normal：24×24 / 32×24 / 42×24），增加 `size`/`variant` prop，默认继续使用 filled。
  2. 新增消息状态图标：`status/circle`、`status/circle_check`、`status/dot`、`status/dot_check`；`message-bubble-wrapper.vue` 提供可选的 `messageStatus.style: 'capsule'` 映射（未读=圆、已读=圆+对勾），默认保持 `classic` 不破坏既有行为。
  3. `badge.story.vue` / `message-list.story.vue` 增加数字胶囊展示变体。
- **修复（2026-08-07）**：修正 `Badge` small 尺寸与字号。原实现 small 高度仅 16px、字号 9px，与数字胶囊规范（18×18 / 24×18 / 32×18）不符，造成会话列表未读数显大、拥挤。已调整为 small 统一 18px 高，一位 18×18、两位 min-width 24px、三位 min-width 32px，字号降至 8px。
- **残留**：D90 `iconStyle` 实施后，需把 `Badge.variant` 与 `capsule` 消息状态默认绑定 `themeStore.iconStyle`，并补齐 `dot`/`dot_check` 在面性风格下的使用。
- **详细预研与落地记录见 [DIGITAL-CAPSULE-ICON-RESEARCH.md](docs/DIGITAL-CAPSULE-ICON-RESEARCH.md)**。
- **关联 skill**：`uikit-styling-theming` / `uikit-component-authoring`

### [x] D92. 群聊中己方消息偶现出现在左侧（isSelf 误判）

- **现象**：测试同事反馈群聊场景下，自己发送的消息偶尔显示在左侧（接收方气泡样式），刷新后可能又变回右侧；复现路径不稳定。
- **根因**：`isSelf` 仅在 `toUiMessage` 适配阶段通过 `sdkMsg.from === currentUserId` 计算一次。Easemob SDK 文档说明：自己其他设备发给当前设备时，`from` 格式为 `当前用户ID/来源设备ID`（如 `user1/deviceA`），直接字符串相等会把多端同步回来的己方消息误判为对方消息；此外登录时序、缓存/历史消息加载等场景下 `currentUserId` 可能为空，也会导致误判。
- **修复（2026-08-07）**：
  1. `sdk/adapter/message-adapter.ts`：新增 `normalizeUserId()`，剥离 `/deviceId`、`@appKey`、`#appKey` 等后缀；`toUiMessage` 与 `resolvePeerUserId` 改用归一化比较；对空 `currentUserId` 增加 warning。
  2. `modules/chat/message-item/message-bubble-wrapper.vue`：渲染层以 `clientStore.currentUser` 实时重新判定 `isSelf`，fallback 到消息对象存储的 `isSelf`，确保已入库的异常消息也能在渲染时纠正。
  3. `sdk/event/chat-events.ts` / `sdk/notification-engine.ts`：新消息去重、自动清未读、@我判定、通知过滤等依赖 `from === currentUser` 的逻辑统一走 `normalizeUserId`。
- **验证**：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build`。
- **关联 skill**：`uikit-component-authoring` / `uikit-sdk-adapter-architecture`

### [x] D93. 会话列表自定义消息（userCard）刷新后空白，群聊摘要发送者名点击后才出现

- **现象**：刷新页面后拉取会话列表，自定义消息（如名片 userCard）的最新一条消息在会话列表空白展示；点击会话加载历史消息后才会显示 `[名片]`。群聊场景下，最新一条消息的发送者名（前缀）也是点击会话后才出现/才变为昵称。
- **根因**：
  1. `sdk/adapter/message-adapter.ts` 的 `extractSnippetText` 仅在 `snippet.type === 'custom'` 时识别 `body.event`；SDK 在部分链路把自定义消息摘要归一为 `unknown` 类型，导致默认分支未命中 preview map，返回空串。
  2. `sdk/adapter/conversation-adapter.ts` 构造群聊摘要时仅使用 SDK `lastMessage.sender.nickname || from`，未利用 UIKit 已缓存的联系人备注 / 用户资料昵称；且未归一化多设备后缀 `userId/deviceId`，导致 resolver 无法命中、前缀显示为原始 `from`。
  3. 资料异步加载场景下，会话列表项不会随资料就绪自动刷新前缀，只有进入聊天页后 `chat.vue` 的 `lastMessageSummary` 才会重写摘要。
- **修复（2026-08-07）**：
  1. `extractSnippetText` 在 `custom` 分支与 `default/unknown` 分支均通过 `extractCustomEvent()` 识别 `body.event` / `body.params.event`，兜底 `[自定义]`，避免空白。
  2. `conversation-adapter.ts` 新增 `ToUiConversationOptions.resolveSenderName`，构造时优先用 UIKit 资料解析发送者名；`from` / `sender.userId` 统一 `normalizeUserId` 去掉多设备后缀；`UiConversation` 新增可选 `lastMessageFrom` 字段。
  3. `ConversationDomain` / `use-uikit.ts` / `chat-events.ts` 传入基于 `contact` / `userInfo` store 的 `resolveSenderName`。
  4. `modules/conversation/conversation-item.vue` 群聊场景下用 `useUserInfo(props.conversation.lastMessageFrom)` 监听资料变化，实时把 `userId: ` 前缀替换为备注/昵称。
- **验证**：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build`。
- **关联 skill**：`uikit-component-authoring` / `uikit-sdk-adapter-architecture`

### [x] D95. 流式消息（Stream Message）接入 UIKIT：内核薄 + 插件厚分层落地

- **背景**：环信 IM 支持流式消息（边生成边接收，典型 AI 对话），SDK 通过 `onStreamMessage` 按 `msgServerId` 排序合并分片，仅文本类型、客户端只收不发；消息体带 `stream`（`deltaText`/`fullText`/`status`/`customType`/`errorType`/`finishReason`）。
- **结论**：流式是 TEXT 消息的「接收状态」而非新类型 → 内核只内置「数据链路 + 纯文本流式状态」，markdown 渲染与 AI 集成（重依赖/可选能力）走插件（`#message-txt` / `#message-custom` 插槽 + `useChatPlugin` + `dataSource`）。
- **执行计划**（分层任务 / 里程碑 / 决策点 / 风险 / 验收）：见 [STREAMING-MESSAGE-PLAN.md](docs/STREAMING-MESSAGE-PLAN.md)。
- **进度（2026-08-14）**：M1（类型层 `STREAM_MESSAGE_STATUS` + `UiMessage.stream`、事件层 `onStreamMessage` 按 `msgServerId` 幂等合并 `fullText`、`onMessage` 丢片补偿）、M2（`text-message.vue` 纯文本流式光标 / 终态收敛 / 异常提示、message-list 流式滚动跟随）、M3（demo markdown 流式气泡 `#message-txt` 插件接管 + 打字机）已完成；M4 demo mock AI 会话已落地（toolbar 入口 + 设置面板 + 分片模拟器），真实模型对接（DeepSeek 直连 / 业务代理）待执行；M5（抽包 + 文档）待执行。文档新增 `guide/ai-stream-message.md` 独立章节。
- **关联 skill**：`uikit-message-rendering` / `uikit-chat-plugin-tabs` / `uikit-sdk-adapter-architecture` / `uikit-component-authoring`
- **核销（2026-08-15，转 roadmap）**：M1（内核数据链路）/ M2（纯文本流式渲染）/ M3（demo markdown 插件）+ M4 demo mock AI 会话均已落地验证，内核「薄 + 插件厚」能力完整；剩余 M4 真实模型对接（DeepSeek 直连/业务代理，需外部接入方式）与 M5 抽独立包（`@easemob-community/uikit-ai`）属发布后增强，按 [STREAMING-MESSAGE-PLAN.md](docs/STREAMING-MESSAGE-PLAN.md) 推进，非当前债务。

### [x] D96. D89 清理后遗留的 6 处既有 JS lint 错误（no-use-before-define / unused var）

- **现象**：2026-08-15 D89 修复后对这 39 个文件跑 eslint，仍剩 6 处**不可自动修复**的 JS 逻辑错误（非 CSS 缩进问题，均为既有代码）：
  - `modules/chat/chat.vue:178`（`'t' was used before it was defined`）、`:424`（`'isGroupChat' was used before it was defined`）；
  - `modules/chat/message-input/rich-input.vue:268-269`（`inlineImageBlobUrls` used before defined）；
  - `modules/chat/message-input/simple-input.vue:162`（`typingThrottleTimer` 赋值未使用）；
  - `modules/chat/message-item/message-bubble-wrapper.vue:165`（`messageStatus` used before defined）。
- **建议修法**：逐处人工判断——use-before-define 多为模板/计算属性引用顺序问题，需确认无运行时风险后调整声明位置或加类型标注；unused var 直接删除或补 `_` 前缀。修完跑 `pnpm exec eslint <file>` 确认清零。
- **修复**：已于 2026-08-15 修复（均为无运行时风险的声明位置调整/清理）：
  - `chat.vue`：`const { t } = useLocale()` 前移至 `lastMessageSummary` 之前；`conversationType` / `isGroupChat` 两个 computed 前移至 `isPeerTyping` 之前（依赖 `currentConversation` 均更早定义，computed 惰性求值无行为变化）。
  - `rich-input.vue`：`inlineImageBlobUrls` Set 定义前移至 `handleSend` 之前。
  - `simple-input.vue`：删除值从未被读取的 `typingThrottleTimer` 变量（保留 `isTypingThrottled` 节流语义，setTimeout 匿名化）。
  - `message-bubble-wrapper.vue`：`messageStatus` computed 前移至 `isGroupReadReceiptActive` 之前。
  - 验证：6 处 lint 错误清零（`pnpm exec eslint <file>`）。
- **关联 skill**：`uikit-lint-governance`

### [x] D97. 聊天室 UIKit（`@easemob-community/uikit-chatroom`）：独立场景包 + 抽 `@easemob-community/uikit-core` 设计规划

- **背景**：聊天室（直播/语聊房/小班课/私域直播，H5 居多）与单群聊场景几乎不重合（无离线/未读/回执/会话列表，消息为广播流），需独立场景包；但主题/i18n/sdk 抽象/原子组件必须单一维护，故抽共享基座。底层 `easemob-websdk@5.0.0` 已具备完整 `ChatRoomManager`（join/leave/成员/管理员/禁言/黑/白名单/公告/房间属性 KV），能力底座齐备。（2026-10-09 修订：底座已升 `easemob-websdk@5.1.2`——详情接口不再返回公告/`currentUserStatus`，公告改走独立查询接口、全员禁言初态改由详情新增 `muteAllMembers` 落地，见 uikit-chatroom 2.1.0 版本段。）
- **结论**：三包架构 `@easemob-community/uikit-core`（共享内核）+ `@easemob-community/uikit-im`（1v1/群聊场景，对外 API 零变化）+ `@easemob-community/uikit-chatroom`（聊天室场景）；变种靠「场景预设 config + 容器插槽」，不 fork、不拆子场景包；H5-first。
- **关键增量/修正（评审已核实）**：① 事件注册按场景分离（core 只留连接级 + notice，chatroom 自建 `registerChatroomEventHandlers`）；② `ManagerHost` 需新增 `chatRoomManager`（当前 `SdkChatClient.init` 未注册 ChatRoomManager）；③ 所有包 external `vue/pinia/easemob-websdk`，场景包再 external core（单 websdk 实例规则）；④ chatroom 合并 i18n keys 用既有 `mergeLocaleMessages`（P1 核实 core locale 已有合并 API，无需新增 extendLocale）；⑤ `useChatroomAttributes` 四层同步（本地缓存 + set + 变更事件 + 拉取兜底），属性 key 加场景前缀；⑥ `scripts/check-version-sync.mjs` 升级为双版本校验。
- **执行计划**（P0 决策 → P0.5 改名 → P1 抽核 → P2 包骨架 → P3 场景预设 → P4 H5 变种 demo → P5 文档/集成，每阶段门禁全绿）：见 [CHATROOM-UIKIT-DESIGN.md](docs/CHATROOM-UIKIT-DESIGN.md)。
- **进度（2026-08-15）**：P0 设计评审完成；P0.5 改名 `@easemob/uikit` → `@easemob-community/uikit-im` 完成；**P1 抽核完成**（core 含 sdk 基座 + ChatRoomManager 注册、core stores、共享 composables、24 原子组件、core 版 EmUIKitProvider、resolver/auto-imports 参数化，10 门禁全绿，逐层判定与实施注记见 [CORE-MIGRATION-CHECKLIST.md](docs/CORE-MIGRATION-CHECKLIST.md)）；**P1 评审修复（2026-08-15 独立复核后）**：⑥ 双版本校验已落地（`check-version-sync.mjs` 校验 im+core，根 CHANGELOG 增 `## @easemob-community/uikit-core 1.0.0` 段）；im vite `output.globals` 补 `@easemob-community/uikit-core → EasemobUIKitCore`（UMD 断链修复）；im 依赖 core 改 `workspace:^`；log-store 下载文件名前缀参数化（`setLogFilePrefix`，im 保持 `easemob-uikit-im` 语义）；core/im 新增文件 lint 清零；demo 的 core theme alias 统一指 src。
- **进度（2026-08-15，P2 完成）**：聊天室场景包 `@easemob-community/uikit-chatroom` 0.1.0 完整落地——P2-1 无头内核（sdk domain/adapter/event、store、6 composables、locale/theme/resolver/auto-imports、双版本 changelog 工具）+ P2-2 容器与 UI（`EmChatroomContainer` 外壳 + modules/chatroom 六个业务块 + H5 样式 + demo 验证页）；**store 按「房间注册表 Map + activeRoomId」两层建模**（设计文档 §5.9，消息流按 roomId 分桶，P3 多房间/信令房零返工）；**两包同装硬性验收项全部落地**（① core `sdk/client.ts` SDK 单例配置对齐——首次配置为基准、appKey 冲突抛错、managers 追加注册；② uikit-im `chat-events.ts` 忽略 `chatRoom` 消息；③ chatroom `enableUserInfoSync: false` 显式关闭，避免无 GroupManager 时 SDK 能力校验抛错；Provider 组合经 demo 嵌套实证：IM Provider 内嵌 chatroom Provider，`#/chatroom` hash 页验证通过）；门禁全绿（三包 vue-tsc + build + demo typecheck + changelog:check + core 隔离 + lint）。
- **两包同装待办（2026-08-15 架构核查，uikit-im + uikit-chatroom 同时被同一应用使用）**：设计文档 §7 已把「两包同装」列为边界场景（事件按 manager + chatType 过滤互不污染），SDK 底层机制也允许（`ChatClient.init` 单例 + 相同配置复用 + 追加注册 manager），但按当前已落地代码核查出 3 个缺口，**P2 实施时必须作为硬性验收项**：
  1. **SDK 配置一致性（硬约束）**：`ChatClient.init` 为单例，后续调用若 `isSameConfig` 逐字段比较不一致（appKey / `enableSyncData` 数组全等 / serviceConfig / enableUserInfoSync / deleteConversationOnGroupDestroyed / syncConversationListConfig / deviceId 等）**直接抛错** `ChatClient already initialized with different config`。两场景 Provider 各自调一次 init，而 IM 默认注入 `enableSyncData: ['conversation','contact','group']`、chatroom 按设计不做场景化同步——默认值天然不同，**当前无任何合并机制**。需统一有效 ClientConfig（manager 并集去重 + enableSyncData 对齐）。
  2. **IM 侧事件过滤缺失（另一半隔离）**：SDK ChatManager 不按 chatType 分流，聊天室广播消息经 chatManager 事件面到达；uikit-im 的 `chat-events.ts` 当前**无 `chatType` 过滤**（已核实），两包同装时聊天室广播会流入 IM 消息 store（按 conversationId 落库）与 SDK 会话列表。IM 侧 handler 需显式忽略 `chatType === 'chatroom'` 的消息（设计文档只写了 chatroom 侧过滤，IM 侧需配套补上）。
  3. **Provider 组合机制缺失**：每个场景包各自组合 core provider（`useCoreUIKitProvider` + 各自 `resolveClientConfig`/`onClientSetup`/场景 stores），两包同装 = 两个 UIKitClient 包装器 + 两套 core ctx，登录/登出/重连生命周期需协调，theme/locale/notice 重复安装（幂等未验证）。建议 core 提供组合原语（如多场景 options 合并的「组合 Provider」），而非让用户叠两个场景 Provider。
  - **连带注意（chatroom 包单跑即踩）**：SDK 在 `enableUserInfoSync: true` 时强制要求 `group:namecard` 能力（GroupManager），而 core `UIKitClient` 默认 `enableUserInfoSync ?? true`；chatroom 只注入 `[ChatManager, ChatRoomManager, UserInfoManager]`（无 GroupManager），必须显式 `enableUserInfoSync: false`。
- **多房间订阅（UI 房 + 信令房）设计决策（2026-08-15 补充评审，详见 docs/CHATROOM-UIKIT-DESIGN.md §5.9/§6-7/§9/§10）**：私域直播双聊天室/多聊天室（互动房 + 信令房）架构需求——SDK 已支持多房并行（`joinChatRoom({ leaveOtherRooms: false })` 已核实）；UIKit 按「1 个 UI 房 + N 个信令房」建模：`EmChatroomContainer` 主房保持单数 `room-id`，信令房经 `signal-rooms` 数组订阅（**不引入 `isMultiChatroom` 布尔**，数组存在即多房），信令消息透传 `signal-message` 回调（零渲染零假设、默认不拉历史），`useChatroomMessage().sendText(text, { roomId })` 支持按房发送、节流按房间独立；**`chatroom.ts` store 按「注册表 `Map<roomId, RoomState>` + `activeRoomId`」两层建模（P2 即按此写，单房为特例）**；信令房 join 失败降级不拖累 UI 房；跨房消息无全序（业务不得按全序消费）。
- **headless 弹幕模式（无 UI 接入）设计决策（2026-08-15 补充评审，详见 docs/CHATROOM-UIKIT-DESIGN.md §5.10/§6-8/§9）**：弹幕轨道/飘屏/礼物特效是强差异化 UI，业务需「连接 + 房间 + 消息流 + 发送」数据能力、渲染自管——**headless 为一等公民**（非新增模式，composable 层本就与容器解耦，信令房透传即先行实例）。关键契约：① store/composable 层零组件 import，**容器必须只消费公开 composable 契约**（防「第二 API 面」）；② `useChatroomMessage` 提供 `subscribe` 增量有序 + **批量消费 + 可丢弃中间帧策略**（headless 下节流/丢帧由业务决定，**无消费者时 UIKit 不得自行丢消息**，修正 5.3 渲染节流表述为「容器默认内置节流」）；③ 系统通知全部事件化出口（payload 为 domain 类型）；④ 发送限流反馈程序化（无输入框）；⑤ 与多房间订阅正交（容器+信令房 / headless+多房任意组合，同一 store 建模）。P3 交付 headless 契约，P4 demo-chatroom 增纯弹幕 headless 页作验收。
- **进度（2026-08-15，P3 场景预设系统完成）**：`@easemob-community/uikit-chatroom` P3 全量落地——**场景预设**（`LIVE_ROOM_SCENE`/`VOICE_ROOM_SCENE`/`CLASS_ROOM_SCENE` 三内置 preset 模块加载即注册，`scene='live'` 等直接生效；`themeOverrides` 容器根元素应用 + `i18nOverrides` 经 `mergeLocaleMessages` 并入；`gift-bar`/`mic-queue` 插槽开放）；**礼物**（`CHATROOM_GIFT_EVENT` custom 协议 + `ChatroomGiftBar` + 消息项礼物渲染，未识别 custom 仍兜底）；**麦位**（`ChatroomMicQueue` 8 麦位存 `voice:micQueue` 房间属性 JSON，四层同步实时可见，变种无需自建服务端）；**管理 UI**（公告编辑 Popup + 成员面板黑名单 tab + 全员禁言入口，`features.muteAll` 驱动）；**多房间订阅（§5.9）**（`signal-rooms` 数组即多房、无布尔开关；信令房 `leaveOtherRooms: false` 并行入房、默认不拉历史、消息只透传不出屏（`signal-message` 事件）、失败/被踢/解散降级 `signal-status` 不拖累 UI 房；断线重连按注册表全量重进，信令房按 `autoRejoin` 配置）；**headless 契约（§5.10）**（`useChatroomMessage().subscribe` 增量有序 + flush 批量回调，与渲染桶并行——封顶 trim 不影响订阅者、无消费者不丢消息；容器与纯 JS 消费同内核，demo 页 headless 订阅面板实证）；**模块按场景分目录**（`modules/chatroom/{common,live,voice}`）；**P3 验收达成**（demo 页场景切换按钮验证三变种仅靠 config+插槽；headless 面板验证订阅契约）；门禁全绿；**下一步 P4 变种 Demo**（`apps/demo-chatroom` 四页面 + 纯弹幕 headless 页）。
- **进度（2026-08-15，P4 变种 Demo 完成）**：新 app `apps/demo-chatroom`（H5-first，375px 移动视口居中壳，**纯 chatroom 单包形态**——不依赖 IM 包，补 P2 review 遗留 d 项）——登录页（纯 core useClient，复用 `uikit_demo_login_config` + hfp/pfh 预设账号）、首页五入口宫格、**基础聊天室页**（custom preset 三步接入）、**语聊房页**（voice preset + 麦位区，双账号联调）、**私域直播页**（live preset + 商品卡片 toolbar 插槽 + **signal-rooms 双房实证**：上架商品指令经 `sendCustom({ roomId })` 发信令房 → `signal-message` 回调解析 → 写 `live:product` 属性 → 商品卡全房间实时刷新；信令房 ID 可输入、留空退单房形态）、**小班课页**（class preset）、**纯弹幕 headless 页**（无容器：`useChatroom` + `useChatroomMessage` 驱动，自绘弹幕轨道/礼物飘屏/系统通知条，§5.10 一等公民实证）。**P4 前置补全（headless 事件化出口）**：`addMessage` 通知桶订阅者（系统通知/乐观上屏直通消息订阅者同样可见，此前 headless 收不到 notice）；index 补导出 `CHATROOM_GIFT_EVENT`/`CHATROOM_GIFT_ITEMS`/`CHATROOM_MIC_QUEUE_SEAT_COUNT`（P3 遗留）。门禁全绿（demo-chatroom vue-tsc/build/lint + apps/demo 复检 + changelog + core 隔离）；冒烟：dev server 200 + 三包源码直连生效。**下一步 P5 文档与集成**（docs 聊天室章节正式化 + gen:api 参数化 + 聊天室集成 skill + MCP 数据更新）。
- **P4 review 运行时 UI 适配（2026-08-15 起，用户 5 项需求逐条落地）**：
  1. **直播消息区形态**（需求 1）：scene config `features.messageArea { height, transparent }`——直播场景弹幕区只占底部 33% 且背景透明（画面透出），live preset 默认开启；demo 直播页两层布局（模拟画面层 + 容器叠加层，header/商品卡半透明浮层）；
  2. **join ext 透传**（需求 2）：容器 `joinExt` prop + `signalRooms[].ext` + `joinSignalRoom({ ext })` 接入 SDK `JoinChatRoomParams.ext`；接收侧 `onMembersJoined.payload.ext` → 事件层 `subscribeMemberJoined`（容器 `member-joined` 事件）+ Provider `chatroomCallbacks.onMemberJoined` 双出口；
  3. **消息 ext 昵称/头像下沉**（需求 3）：`config/message-user-info`（nicknameKey/avatarKey 可配），Provider 静态 `messageUserInfo` + hook 动态 `useChatroomMessageUserInfo().setConfig`；消息项渲染优先读 ext、缺失回落 useUserInfo——大体量直播间免 userInfo 查询；
  4. **礼物底部弹层**（需求 4）：常驻横条改「输入行 🎁 按钮 + 底部弹层面板」（选中即发并关闭），容器 `input-row` 布局；
  5. **虚拟滚动**（需求 5）：`components/virtual-list.vue` 轻量变高虚拟列表（可视区+缓冲渲染、行高实测缓存、prepend 后 resetHeights）接入容器消息流。
  - **im 反哺待办（2026-08-15 记录，P5 后评估）**：a. `virtual-list` 稳定后上提 core（`EmVirtualList`），im 大体量群聊/会话消息复用；b. `messageArea` 底部限高+透明形态能力 → im H5 弹层聊天场景（直播助手/客服浮层）参考；c. 消息 ext 昵称头像渲染策略 → im 大体量群聊复用（免 userInfo 查询）；d. join ext 回调能力 → 群聊 join ext（SDK 群组侧支持度待核实）。
- **P3 独立复核（2026-08-15 review）**：场景预设/礼物/麦位/管理 UI 合格；多房间与 headless 契约发现 5 处缺陷并已修复——
  - ① **`useChatroomMessage().subscribe` 一次性绑定调用时刻的活动房间**（§5.10 契约缺口）：进房前调用绑定空房永久失效；demo headless 面板在「已登录后进入页面」下 watch 不触发、触发也绑定空房——**P3 验收实证口径失效**。修复：subscribe 改 watch 活动房间自动重绑定（进房/换房/重进跟随），demo 改 setup 即订阅；
  - ② **UI 房换房 `join()` 调 `reset()` 清空整个注册表**：并行信令房被静默清除（消息丢弃、无 status 回调、服务端成员资格残留）。修复：换房只移除旧 UI 房（removeRoom + clearBucket），信令房保留；
  - ③ **UI 房 join 默认 `leaveOtherRooms: true`**：与 §5.9「并行 join 显式 false」矛盾，换房/重进会连带踢掉已并行加入的信令房。修复：UI 房 join 显式 `false` + 换房时显式 leave 旧 UI 房（best-effort）；
  - ④ **信令房 `pullHistory: true` 为死功能**：经 `loadHistory` 拉取被「活动房间守卫」丢弃（信令房永不等于活动房），且入桶无人消费。修复：joinSignalRoom 拉取后按序经 `dispatchSignalMessage` 透传（`signal-message` 契约复用）；
  - ⑤ **joinSignalRoom 超时失效误用活动房 joinToken**（与信令房令牌恒不等，失效逻辑空转）：store 增 `roomJoinToken(id)` 按房间校验；另 `setJoining`/`setSignalJoining` 显式声明 kind（防信令房被复用为 UI 房的歧义）；`loadBlocklist` 页码误用成员列表长度改按黑名单自身计数；重连信令房重进保留原 `autoRejoin` 配置；`onMessageRecalled` 信令房分支注释修正（撤回仅 messageId 无法构造透传 payload，忽略）。
  - **遗留观察（未修）**：a. 信令房消息/状态订阅器为模块级 Set——多容器并存时各容器收到全部信令房事件（payload 含 roomId 可过滤）；b. mic-queue 并发上麦为 last-write-wins（无锁，符合「无需自建服务端」简化定位，文档已声明）；c. demo 未演示 `signal-rooms`（需真实第二聊天室，P4 补）；d. `i18nOverrides` 为增量叠加不可撤销（切回 custom 场景残留 preset 文案覆盖，已注释声明设计取舍）。
- **P2 独立复核（2026-08-15 三路并行 review：内核层 / UI 层 / 跨包架构）**：内核 8.6/10、UI 合格、跨包中上；发现并修复——
  - **跨包**：① IM 会话列表面 chatRoom 隔离补全（`onConversationListUpdate`/`onSyncDataFinished` 过滤，此前聊天室会话会以单聊身份泄漏进 IM 会话列表）；② IM 消息事件面守卫补全（`onStreamMessage`/`onMessageUpdated`/`onPinnedMessageChanged` 早退）；③ `normalizeUserId` 上提 core（`utils/normalize-user-id.ts`，im/chatroom re-export，消除两包重复实现）；④ `_deleteConversationOnGroupDestroyed` 改从对齐后配置取值；⑤ 对齐告警文案补充「推荐先挂载 IM Provider」指引（chatroom 先 init 会把 IM 的 contact/group 同步与 enableUserInfoSync 对齐关闭——**顺序敏感能力降级，P3 文档需明确**）；⑥ core `CONVERSATION_TYPE` 扩 CHATROOM 曾尝试后回退（`ConversationTypeValue` 联合扩大破坏 im 12 处对 `MessageChatConversationType` 的类型收窄，维持 chatroom 包独立常量 + IM 字面量注释对齐）；
  - **内核**：⑦ join 失败语义修正（入房后历史拉取失败只 toast 降级不整体回滚，`join()` resolve = 已入房）；⑧ joinToken 改全局单调计数器（removeRoom 重建不撞号，陈旧 ACK 不被误接受）；⑨ 切房清理旧房消息桶（防桶与定时器泄漏）；⑩ maxMessages 改按房间生效（去掉模块级默认改写，防跨实例污染）；⑪ `useChatroom` 返回 `dispose()`（headless 释放断线重连 watcher）；⑫ `leave()` 在 JOINING 态直接取消不调服务端；⑬ 历史提示条数取实际拉取量；⑭ `loadMembers` 加 in-flight 守卫；⑮ `useChatroomMember` 新增 `isInAllowlist()`（全员禁言白名单豁免，UI 层接线）；⑯ 白名单/被踢事件日志降 debug（防刷屏）；
  - **UI**：⑰ 容器 kicked 事件透传真实 SDK 原因码（store 记录 kickReason）；⑱ 向上加载历史滚动位置补偿 + 换房重置滚底跟随；⑲ `features.messageFilter` 接线（渲染前过滤）；⑳ 发送失败回填输入框文本（输入条 expose setText）；㉑ 输入条禁用原因提示（全员禁言/被禁言小字）；㉒ 模块组件改消费公开 composable（message-item/member-item/member-panel 移除直取 store）；㉓ 模板消息类型字面量改 script 常量；㉔ 成员面板打开时并行刷新禁言名单、manageable 与 targetManageable 口径对齐（防空菜单）、selfId 统一 normalizeUserId；㉕ 成员面板安全区改 `--uikit-safe-bottom`；㉖ emoji 插入仅已有焦点时恢复光标（防 H5 键盘遮挡）；㉗ 容器卸载自动 leave（demo 页移除直调 store reset，改 @back 接线）。
  - **遗留记录（未修，P3 前评估）**：a. im `sdk/` 既有 lint 债（`conversation-adapter`/`contact-domain`/`conversation-domain`/`group-domain`/`message-domain` 的 core import 重复与顺序，P1 迁移遗留，非 P2 引入，按「不顺手改未动文件」原则记录）；b. `alignClientConfig` 用 JSON.stringify 比较原始配置（SDK 归一化后字段差异产生告警噪声、函数字段静默，行为安全）；c. 消息流「无消费者不丢消息」模式（headless 订阅层 P3 落地）；d. demo 仅覆盖「IM 前置登录 + chatroom 嵌套」形态，纯 chatroom 单包页待 P4。
- **进度（2026-08-15，P5 增量 PC 模式与角色能力完成）**：`@easemob-community/uikit-chatroom` 0.2.0——**角色不内置（用户评审定案，设计文档 §11）**：UIKit 权限面天花板 = SDK 原生权限（owner/admin/member/none），业务角色由应用层抽象；`canManageMember` 原语上提公开（成员面板改复用）；**split 分栏布局实现**（scene `layout: 'fullscreen'|'split'|'auto'`，`ChatroomSplitLayout` 三栏 + 成员栏拖拽 + 窄视口退化弹层）；**管理位**（容器 `manage-actions` 插槽按 `canManage` 门控 + `features.management` 开关组）；**PC 交互**（`ChatroomContextMenu` 右键菜单、`ChatroomMemberSidebar` 常驻侧栏（悬停快捷 + 右键 + 确认弹窗）、成员项 hover 插槽、`popupMode` 弹层退化、输入条多行、Esc 关闭）；新 composables `useChatroomLayout`/`useChatroomPopupMode`；demo `#/pc-live`/`#/pc-class` 宽屏验收页（`demo-role.ts` 角色抽象参考实现：主播=owner/场控=admin/观众=member；老师=owner/学生=member）+ docs「权限模型与业务角色」页。向后兼容：`layout` 缺省 fullscreen、`popupMode` 缺省 auto、新增 prop 全可选，五变种 demo 页零回归。门禁全绿。
- **进度（2026-08-15，P5 文档与集成完成，`@easemob-community/uikit-chatroom` 升 1.0.0）**：① **`gen:api` 参数化**（`PACKAGES` 配置表驱动 uikit-im + chatroom，输出隔离 `.vitepress/gen/chatroom/`，uikit-im 根目录零漂移）；props 查找新增同目录 `types.ts` 声明兜底（`ChatroomContainerProps/Emits`）与内联 `defineProps<{...}>()` 兜底；**顺带修正 P1 抽核遗留**：原子组件根目录迁移到 `@easemob-community/uikit-core`（此前指向 uikit-im 必 ENOENT）、插槽提取增强（`name` 属性不在 `<slot` 首位的多行写法漏提取，容器 19 插槽此前仅落 10 个）；② **docs 聊天室章节正式化**：**一组件一页**（按单群聊格式：「使用方式 → API → 插槽说明」+ sidebar 分组 容器/直播 8 项/PC 3 项，12 组件页全接入自动 API 表格；chatroom-container 场景配置独立成节、进阶章节收纳插槽组合/隐藏 header/消息列表替换）+ guide 四页（架构/快速开始/权限模型/更新日志）+ 直播组件页运行 demo 块（danmaku/top-bar/input-bar/interactive-card/fullscreen-effect 五个，纯 UI 模拟数据，docs 补 `@easemob-community/uikit-chatroom` workspace 依赖）；③ **聊天室集成 skill**（`integrations/skills/chatroom`：SKILL.md + quickstart/provider/components/danmaku/pc-mode/gotchas + api 自动同步；`gen-skill.mjs` 参数化双目标，一次同步 39 个 API）；④ **MCP 数据纳入聊天室**（`sync-docs.mjs` 增 chatroom guide/api/version，manifest 增 `chatroom` 段，`search_docs` 覆盖两包、`get_component_api`/`list_components` 兼容聊天室）。验收：docs build 全绿、MCP vue-tsc/build 通过、`changelog:check` 通过（1.0.0 版本段 + package.json 同步）。**至此 P0→P5 全阶段完成，D97 关项**。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-component-authoring` / `uikit-provider-config` / `uikit-h5-adaptation` / `uikit-release-build`

### [x] D99. 三包归属治理：新功能「放 core 还是场景包」无路由约束与硬门禁

- **背景**：P1 抽核后形成 `@easemob-community/uikit-core` + 场景包（`uikit-im` / 未来 `uikit-chatroom`）三包架构，但「新功能进 core 还是场景包」的约束仅散落在设计文档（静态）与一次性迁移清单（使命已完成），20 个既有 skill 全是「怎么写」没有「放哪」；「core 禁 import 场景包」零门禁。
- **落地（2026-08-15）**：
  1. 新增 skill `.agent/skills/uikit-package-boundary/SKILL.md`：四步判定决策树（功能类型 → 依赖面 → 复用性 → 解耦判断）、默认留场景包倾向、locale（场景文案经 `mergeLocaleMessages` 合入，不写 core locale 文件）与 constants 特例、进 core 自检清单、硬规则/软约定、反面清单；
  2. AGENTS.md 路由表登记（首位，触发词：`新功能放哪` / `进 core` / `core 还是 im` / `包边界` 等）；
  3. 硬门禁 `packages/uikit-core/scripts/check-core-isolation.mjs` 挂 core build 前置：扫描 core src/scripts 的 import（含动态 import 与相对越界），违规即非零退出（已双向验证：正常通过 / 注入违规文件报错）；
  4. `docs/CHATROOM-UIKIT-DESIGN.md` 第四节补引用（边界判定执行层以该 skill 为准）。
- **验证**：门禁脚本 pass/fail 双向通过；core build 前置挂载后重跑构建正常。
- **关联 skill**：`uikit-package-boundary` / `uikit-skill-authoring` / `uikit-lint-governance`

### [ ] D100. core 引擎层（sdk/constants/utils）保持纯 TS：门禁落地 + domain 类型接口化待办

- **背景**：评估 core 对未来跨端 uikit（uniapp / 微信小程序等）的可复用性后确认：组件层必然重写（渲染链不兼容）、composable 大半重写（DOM 类失效），可复用的是纯 TS 引擎层（sdk 基座 / domain / constants / utils / locale 纯逻辑）。但当时引擎层存在一条间接 vue 运行时依赖：`sdk/event/notice-utils.ts` 值 import `locale/index.ts`（后者 import vue），ESM 模块级依赖使「引擎层零 vue」承诺失效。
- **落地（2026-08-15）**：
  1. locale 拆层：`locale/messages.ts`（纯 TS：文案存储/`t`/`setLocale`/`mergeLocaleMessages`/`findLocaleKey`，零 vue）+ `locale/use-locale.ts`（Vue 响应式适配 `useLocale`，内部 ref + 订阅同步 + `onScopeDispose` 清理，行为与原实现一致）+ `locale/index.ts` 公共 API 面不变（`useLocale` / `t` / `createLocale` / `mergeLocaleMessages` / `findLocaleKey` / type / zh-CN / en）；
  2. `notice-utils.ts` 改从 `../../locale/messages` 引入 `t`（引擎层零 vue 达成）；
  3. 新增门禁 `packages/uikit-core/scripts/check-engine-isolation.mjs` 挂 core build 前置：扫描 `src/sdk` / `src/constants` / `src/utils`，禁值 import `vue`/`pinia`/`@vueuse/*` 及相对路径进入 Vue 层模块（store/composables/components/containers/locale 除 messages 外）；`import type` 放行（运行时擦除）；DOM API（download/log-store）属平台适配点不拦。
- **已知漂移（放行项，后续可接口化）**：`sdk/domain/user-info-domain.ts` / `presence-domain.ts` 对 Vue 层 store/composables 的类型级引用（`import type { UserInfoStore }` / `UIKitDataSource`）运行时零依赖，但 .d.ts 会带 vue/pinia 类型——若未来跨端直接依赖 core 类型，需改为纯 TS 接口（`UserInfoStoreLike` / `DataSourceLike`）。
- **验证**：门禁 pass/fail 双向通过（注入 `src/sdk/__probe_vue__.ts` 拦截、清理后恢复）；core build（门禁 + vite + vue-tsc）全绿；im / demo `vue-tsc --noEmit` 通过（`useLocale` 返回 `locale` 由 `ComputedRef` 变 `Ref`，无消费方显式标注类型，兼容）。
- **关联 skill**：`uikit-package-boundary` / `uikit-release-build`

### [ ] D101. chatroom 插槽/props 可控性缺口补全（header 隐藏开关 + 弹幕自定义插槽 + 容器消息区整体替换）

- **背景**：消费者视角反向评估 `@easemob-community/uikit-chatroom` 0.2.0 插槽与 props 可控性（详见 `docs/CHATROOM-CAPABILITY-REVIEW.md`）后确认三处硬缺口：① 无「隐藏内置 header」开关（uikit-im 系容器有 `showHeader` prop 惯例而 chatroom 缺失），demo 五页「DemoSceneHeader + 容器内置 ChatroomHeader」双层 header 重合；② 弹幕流 `ChatroomLiveDanmakuStream` 零插槽——无法在用户名旁插入 VIP 徽章/等级、无法整条自定义、`LiveDanmakuItem.kind` 封闭联合导致业务自定义消息语义进不了类型系统、分区常量封闭；③ 容器消息区不可整体替换（无 `message-list` 插槽），被踢/解散终态视图与公告编辑弹窗同样不可插槽覆盖。次要：`ChatroomLiveTopBar` 零插槽；docs `chatroom-container.md` 仍为「规划中」占位页（插槽列 11 < 实际 16）。
- **方案（P6，全部向后兼容）**：① scene `features.header?: boolean`（缺省 true，`header: false` 隐藏内置 header，`#header` 插槽提供时仍渲染=容器内接管）；② 弹幕流新增 `#badge`/`#item`/`#empty` 插槽，`LiveDanmakuKind` 加宽 `| (string & {})`，`LiveDanmakuItem` 增 `zone?: 'notice'|'chat'` 与 `meta?: Record<string, unknown>`，`isNotificationKind`/`isChatKind` 参数加宽；③ `ChatroomLiveTopBar` 增 `#extra` 插槽；④ 容器增 `#message-list`（替换加载更多+VirtualList+空态整块，滚动/加载职责转移业务）/`#terminal`/`#announcement-editor` 插槽；⑤ docs container 页重写 + 新增弹幕流组件页 + demo 改造（basic/voice/class 三页 `features.header:false` 消除双层 header，live 页弹幕 `#badge`/`#item` 演示）；⑥ 版本 0.3.0 + CHANGELOG 段。不做：消息项/成员项细粒度徽章插槽、`ChatroomHeader` 细粒度按钮开关、内置 live 顶部栏进容器。
- **验证**：chatroom `vue-tsc --noEmit` + build + demo-chatroom `vue-tsc --noEmit` + `changelog:check` + 涉及文件 lint；demo 双层 header 消失、弹幕插槽演示可跑；docs 插槽清单与实现一致。
- **关联 skill**：`uikit-chatroom-design` / `uikit-component-authoring` / `uikit-docs-authoring` / `uikit-release-build`

### [x] D104. UI/UX 验收：文档准确性修复（P1-1）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P1-1 / P0-8。
- **现象**：文档站首页写「18 个原子组件」，与实际 32 个组件页不符；QuickStart 头像示例使用 `:url`，但 `Avatar` 组件 prop 实为 `src`。
- **修复**：`apps/docs/index.md` 组件数量描述改为「30+ 组件页」并按功能分组；`apps/docs/guide/quickstart.md` 与 `integrations/skills/reference/quickstart.md` 的 `em-avatar` 示例改为 `:src`。
- **验证**：全站 grep 无 `<em-avatar[^>]*:url` 残留；docs build 通过。
- **关联 skill**：`uikit-docs-authoring`

### [x] D105. UI/UX 验收：全局 focus-visible 焦点环（P1-2）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P1-2 / P0-2。
- **现象**：全库无可交互元素的 `:focus-visible` 样式，键盘用户无法定位焦点（WCAG 2.4.7）。
- **修复**：`packages/uikit-core/src/theme/index.css` 新增 `--uikit-focus-ring-color` token 与全局 `:focus-visible { outline: 2px solid ... !important; outline-offset: 2px !important; }`，确保组件内 `outline: none` 不吞掉焦点环。
- **验证**：`vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` 通过。
- **关联 skill**：`uikit-styling-theming` / `uikit-component-authoring`
- **后续变更**：全局 `:focus-visible` 强制规则（含 `--uikit-focus-ring-color` token）已按产品决策移除——`!important` 全局 outline 会被业务容器 `overflow: hidden` 裁成残缺竖杠，视觉不可接受。组件级 `:focus-visible` 样式按需自行实现，不再有全局兜底。

### [x] D106. UI/UX 验收：IconButton 移动端触摸热区扩展（P1-3）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P1-3 / P0-1。
- **现象**：`IconButton` small=28×28 / medium=32×32，低于 HIG 44pt / MD 48dp。
- **修复**：`packages/uikit-core/src/components/icon-button/icon-button.vue` 在 `@media (hover: none)` 下通过 `::after` 扩展最小触摸区域至 44×44px，视觉尺寸保持不变。
- **验证**：`vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` 通过。
- **关联 skill**：`uikit-h5-adaptation` / `uikit-component-authoring`

### [x] D107. UI/UX 验收：Input error / readonly 态（P1-4）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P1-4 / P0-5。
- **现象**：`Input` 仅 default/focus/disabled/clearable 四态，表单校验失败无感知。
- **修复**：`packages/uikit-core/src/components/input/input.vue` 新增 `error` / `errorMessage` / `errorIcon` / `readonly` props：错误态显示红色边框 + 右侧错误图标 + 下方错误文案；只读态灰底但文字可选中。同步补全 `input.story.vue` 演示。
- **验证**：`vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` 通过。
- **关联 skill**：`uikit-component-authoring`

### [x] D116. UI/UX 验收：Type Scale 排版规范（P3-2）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P3-2 / P0-4。
- **现象**：主题无 line-height / font-weight token，无排版层级规范。
- **修复**：`packages/uikit-core/src/theme/index.css` 新增 `--uikit-font-weight-regular/medium/semibold/bold` 与 `--uikit-font-lineheight-tight/normal/relaxed`；字体族调整为中文优先栈；`apps/docs/guide/theme.md` 新增「字重与行高」「排版层级」两节，输出 Display/H1-H4/Body-L/M/S/Caption/Overline 十级排版表（字号/行高/字重/颜色/用途）。
- **验证**：core build + uikit-im build + docs build 通过。
- **关联 skill**：`uikit-styling-theming` / `uikit-docs-authoring`

### [x] D115. UI/UX 验收：间距阶梯（P3-1）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P3-1 / P0-9。
- **现象**：`theme/index.css` 仅 `--uikit-container-gap` 一个间距变量，缺规范阶梯。
- **修复**：`packages/uikit-core/src/theme/index.css` 新增 `--uikit-spacing-1~7`（4/8/12/16/24/32/48px）并标注用途；将 `--uikit-container-gap` / `--uikit-list-gap` / `--uikit-bubble-gap` / `--uikit-message-gap` / `--uikit-message-padding` / `--uikit-drawer-padding` / `--uikit-button-padding-y` / `--uikit-header-padding-y` / `--uikit-input-wrapper-spacing` / `--uikit-input-padding-*` / `--uikit-cell-padding-y` 等底层映射到间距阶梯；`Cell` 的 flex gap 改用 `--uikit-spacing-3`；`apps/docs/guide/theme.md` 补间距阶梯表。
- **验证**：core build + uikit-im build 通过。
- **关联 skill**：`uikit-styling-theming`

### [x] D115. UI/UX 验收（第二轮）：预设主题档位 Theme Presets（R2-2）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` R2-2。
- **现象**：主题机制只有「一套默认 `:root` 变量 + 单维度覆盖」（mode/density/primaryColor/shape/fontSize 等），无「多套成体系预设主题一键切换」，设计师评审提出该诉求。
- **修复**：
  - `packages/uikit-core/src/store/theme.ts` 新增 `ThemePreset` 类型（`'default' | 'business' | 'fresh'`）、`THEME_PRESETS` 预设表（主色相 / 圆角 / 间距 / 密度 / hover 风格）、`preset` 状态（含 localStorage 持久化与旧缓存回落）与 `setPreset()`（批量应用各维度，预设为基底、单项 setter 可再覆盖）。
  - `use-theme.ts` 转发 `preset` / `setPreset`。
  - `use-provider-side-effects.ts` 的 `ProviderThemeConfig` 新增 `preset`，`applyThemeConfig` 预设优先应用、后续单项覆盖。
  - `uikit-provider.vue` 的 `theme` prop 新增 `preset` 字段。
  - `apps/docs/guide/theme.md` 新增「预设主题」章节（三套预设对照表 + `setPreset` 示例 + Provider 声明式示例）。
- **验证**：core `vue-tsc --noEmit` + core build + uikit-im `vue-tsc --noEmit` + build + docs build + demo `vue-tsc --noEmit` 均通过。
- **关联 skill**：`uikit-styling-theming` / `uikit-store-composable` / `uikit-provider-config`

### [x] D116. UI/UX 验收（第二轮）：认知对齐表沉淀进 docs（R2-3）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` R2-3。
- **现象**：《UIKit认知对齐》术语对照表（Conversation/Contact/UserInfo/Presence/marks/remindType 防混淆）散落在 Excel，未沉淀进文档。
- **修复**：新增 `apps/docs/guide/data-model.md`「术语与数据模型」章节：术语对照表（十项概念定义 / 易混淆点 / 数据来源 / UIKit 表现）+ 三大列表项字段默认展示规则（默认 / 条件 / 不展示三档）+ Store/Composable 关系说明；`config.ts` 指南 sidebar「功能指南」分组登记。
- **验证**：docs build 通过。
- **关联 skill**：`uikit-docs-authoring`

### [x] D117. UI/UX 验收（第二轮）：docs 演练场隔离第一阶段（R2-1）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` R2-1。
- **现象**：docs 经 `app.use(UIKit)` 全局注册，uikit 全局非 scoped 样式（滚动条美化）污染文档站；demo 中展示型组件不跟随站点暗色。
- **修复（第一阶段）**：
  - `Layout.vue` 新增 `watch(isDark)` 同步 `data-uikit-theme`（含 SSR `document` 守卫），未挂 Provider 的展示型 demo 组件跟随站点暗色。
  - `style.css` 末尾中和 uikit 全局滚动条美化（`::-webkit-scrollbar` / `scrollbar-width` 恢复浏览器/VitePress 默认），在 UIKit CSS 之后加载、同特异性后者胜出。
- **残留**：完整 iframe 隔离（demo 编译产物独立运行 + 独立 Pinia 防 Provider 串扰）作为后续单独推进，见 D118。
- **验证**：docs build 通过。
- **关联 skill**：`uikit-docs-authoring`

### [ ] D118. docs 演练场完整 iframe 隔离（R2-1 第二阶段，待续）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` R2-1 残留。
- **现象**：demo 组件经 `vite-plugin-vitepress-demo` 的 AntdTheme `<component :is="demo">` 直接挂载主文档页，与 docs 共享同一 DOM/CSS/Pinia：容器 demo 挂 Provider 会污染全局 store，uikit 全局样式仍与文档站共用渲染树。
- **建议修法**：demo 块改为 iframe 隔离渲染（参考 `VuePlayground.vue` 的 iframe + dist CSS + 独立 pinia 思路），iframe 内独立引 uikit 样式与 Pinia、注入 `data-uikit-theme` 跟随暗色；复杂容器 demo 保持「真实组件 + mock 数据层」。**不采用纯 mock 组件**（漂移风险）。
- **关联 skill**：`uikit-docs-authoring`

### [x] D119. Chat 抽屉三种接管能力（整块 / 部分 / 自绘壳）：插槽与导出补全

- **背景**：`EmChatContainer` / `EmChat` 内聊天信息抽屉（`ChatInfoDrawer`）为硬编码渲染，业务方无法接管或重写：① `chat.vue` 中 `<ChatInfoDrawer>` 无插槽包裹，无法整体替换；② `ChatInfoDrawer` 内部各 section 写死、无 `<slot>` 透传，无法部分重写；③ 通用抽屉壳 `ChatDrawer` 未导出，无法自绘。当前仅能靠 `ChatConfig` 显隐开关裁剪，改不了布局/内容/自定义区块。
- **修复**：按 `docs/CHAT-DRAWER-EXTENSION-PLAN.md` 完成纯增量实现：① `EmChatContainer`/`EmChat` 新增 `#drawer` 插槽（scope：conversation/isGroup/show/open/close/offsetTop）；② `ChatInfoDrawer` 内部十处 section 新增 `drawer-*` 具名插槽（header/profile/remark/announcement/members/admin-actions/management/actions/footer/member-detail）并逐层透传；③ 导出 `EmChatDrawer` 通用抽屉壳与 `ChatDrawerProps` / `ChatDrawerSlotScope` / `ChatInfoDrawerSlotScope` 公开类型；④ `ChatConfig.header` 新增 `showDrawerEntry` 开关，清理 dead 字段 `customSlot`。
- **验证**：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + `cd apps/demo && pnpm exec vue-tsc --noEmit` + `pnpm changelog:check` 均通过；`chat-info-drawer.story.vue` 新增 Section Slots Takeover 示例；`apps/docs/components/chat-container.md` 补充抽屉接管文档。
- **关联 skill**：`uikit-chat-plugin-tabs` / `uikit-component-authoring` / `uikit-docs-authoring` / `uikit-release-build`

### [x] D120. uikit-im 组件插槽/Props 可控性缺口补全（会话列表弹窗、名片弹窗、消息操作菜单等）

- **背景**：Chat 抽屉「不支持自定义」被客户点名后（D119 已补三种接管），按同口径全面反向排查（详见 `docs/UIIM-CAPABILITY-REVIEW.md`），确认还有一批「组件内部硬编码渲染子界面、无接管点」的同类缺口，集中在：① 会话列表 `conversation-list`：Header `+` 菜单与「新建会话/添加联系人/创建群组」三弹窗硬编码，且**会话项无 `#item` 插槽**（contact/group 列表都有，唯 conversation 缺失）；② 聊天页 `chat`：名片弹窗（`UserCardModal`/`GroupCardModal`）点头像直接开内置、无对外 emit，邀请成员/转发/搜索/多选栏均硬编码；③ 消息操作菜单 `message-interactive`：菜单本体只能 config 裁剪 + `#message-action-extra` 底部追加，无法整体接管或插入主菜单项。次要：群管理五个二级页、群成员右键菜单、删除确认弹窗、群公告/置顶横幅。
- **方案（复用 D119 的「slot 默认内容 + scope」范式，纯增量向后兼容，按优先级排期）**：① CL-2 会话列表三弹窗接管（`#new-chat`/`#add-contact`/`#create-group`）；② CH-1 名片弹窗接管（`avatar-click` emit 或 `#user-card`/`#group-card` 插槽）；③ MS-1 消息操作菜单整体接管（`#message-action-menu` 或 `messageAction.customItems`）；④ CL-4 会话项 `#item` 插槽；⑤ CL-1 Header 菜单定制（`menuItems` props + `#header-menu`）；⑥ CH-2/3/4/5 + GM-1/GM-2（邀请/转发/搜索/多选栏 + 群管理二级页 + 成员菜单）。完整缺口矩阵与语义约定见 `docs/UIIM-CAPABILITY-REVIEW.md`。
- **修复**：已于 2026-08-20 按优先级全部落地（`docs/UIIM-CAPABILITY-REVIEW.md` 建议实施顺序 1-6 项）：
  1. **CL-2 三弹窗接管**：`conversation-list.vue` 新增 `#new-chat` / `#add-contact` / `#create-group` 插槽（scope `show/open/close`），`conversation-container` 透传；
  2. **CH-1 名片弹窗接管**：`chat.vue` 新增 `#user-card` / `#group-card` 插槽（scope `show/userId|groupId/open/close`），选用「插槽接管」而非 `avatar-click` emit（插槽覆盖点头像与右键头像两条路径，默认内容不变）；
  3. **MS-1 菜单整体接管**：`message-interactive.vue` 新增 `#message-action-menu` 插槽（scope `message/actions/select/close`），PC Popup 与 H5 ActionSheet 双端生效（H5 接管时隐藏默认 actions 列表），`message-bubble-wrapper` 两处挂载点透传；
  4. **CL-4 会话项 `#item`**：`conversation-list.vue` 新增 `#item` 插槽（scope `conversation/active/keyboardFocus` + `select/pin/mute/delete/read/customAction` 句柄），`conversation-container` 透传，对齐 contact/group 惯例；
  5. **CL-1 Header 菜单定制**：`menuItems` prop（`ConversationHeaderMenuItem[]`，空数组隐藏入口）+ `#header-menu` 插槽 + `header-menu-action` 事件（未提供 handler 且非内置 key 时触发）；
  6. **CH-2/3/4/5 + GM-1/GM-2**：`chat.vue` 新增 `#invite-member` / `#forward` / `#message-search` / `#multi-select-bar` 插槽；`group-management-section.vue` 五个二级页各新增 `#mute-list` / `#block-list` / `#allow-list` / `#shared-files` / `#join-requests` 插槽（drawer 与 modal 双模式均包插槽）；`group-member-list-item.vue` 新增 `#member-menu` 插槽（`group-member-list` 透传）。
  - 全部遵循「slot 默认内容 = 现有实现，不传插槽零变化」语义约定；新增公开类型 `ConversationHeaderMenuItem` / `ConversationItemSlotScope` / `GroupManagementKey` / `GroupManagementSectionSlotScope` / `GroupMemberMoreAction` 经模块 barrel 导出。
  - docs：`apps/docs/components/conversation-container.md`（会话项接管 / Header 菜单定制 / 弹窗接管）与 `chat-container.md`（消息操作菜单接管 / 弹窗接管）补充插槽清单与示例；story：`conversation-list.story.vue`（#item / 菜单定制 + 弹窗接管）、`chat-container.story.vue`（#message-action-menu / #group-card）补接管 Variant；demo：`demo-page.vue` + 设置面板加三个开关（自定义会话项 / 消息操作菜单 / 名片弹窗接管）。
- **验证**：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + `cd apps/demo && pnpm exec vue-tsc --noEmit` 均通过；lint 新引入错误清零（存量 import 重复/顺序、Popup unused、style 空行等未动）；CHANGELOG 2.3.0 版本段与 package.json 版本同步。
- **关联 skill**：`uikit-component-authoring` / `uikit-chat-plugin-tabs` / `uikit-chat-interactions` / `uikit-contact-group-capabilities` / `uikit-docs-authoring` / `uikit-release-build`

### [x] D121. 图标 V2 对齐收尾：业务代码不再引用旧库图标

- **背景**：设计师交付的线性图标集已大部分替换旧库，扫描源码发现仍有旧库图标在业务代码中被引用，且 V2 内部命名存在拼写错误、下划线/连字符/数字混用、根目录文件未分类等问题。
- **修复**：
  - 面性图标目录 `assets/icons-filled/` 并入 `assets/icons-v2/filled/`，name 仍带 `filled/` 前缀；
  - `check-icon-refs.mjs` 扩展为同时扫描旧库 + V2，构建期硬失败拦截缺失引用；
  - 修复 3 个未使用的拼写错误：`singal` → `signal`、`rect/personnclock` → `rect/person-clock`、`rectnarrowreturn` → `rect/narrow-return`；
  - 修复 docs 动画 demo 中 4 个过期 V1 name；
  - `chat-info-drawer.vue` 中缺失的 `rect/plus` 改为使用现有 `plus`；
  - `empty/mentions` → `at`、`files-media/doc_on_doc` → `rects`、`status/info` → `circle/bang`（demo 通知改用 `bell`）；
  - 9 个空状态插画用 V2 功能图标替换：`empty/contact`→`person/single`、`empty/chat`/`empty/conversation`→`bubble/rect/empty`、`empty/group`/`empty/members`→`person/double`、`empty/mutelist`→`bell/slash`、`empty/blocklist`→`circle/slash`、`empty/files`→`folder`、`empty/search`→`search`；
  - 删除整个旧库 `packages/uikit-core/src/assets/icons/` 目录。
- **残留**：V2 内部命名规范仍待统一（根目录未分类文件、下划线/连字符混用等），但不影响功能与构建，转日常维护。
- **验证**：`pnpm -F @easemob-community/uikit-im run icons:check` 扫描 200 个源文件、命中 77 个图标引用、166 个 V2 SVG，全部通过；core/uikit-im typecheck + build、demo typecheck、docs build、changelog:check 全绿。
- **关联 skill**：`uikit-component-authoring` / `uikit-docs-authoring`

### [x] D114. UI/UX 验收：z-index 设计层级表（P3-4）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P3-4 / P0-6。
- **现象**：技术层有全局分配器但缺设计规范文档。
- **修复**：`apps/docs/guide/theme.md` 新增 z-index 层级表，按实际组件（Toast/Notification 9999、Popup/Modal/ActionSheet/ImageViewer/Drawer 2000+、ScrollToTop 10、内容 1/0）梳理并说明 `nextZIndex()` 递增规则与显式 `z-index` prop。
- **验证**：docs build 通过。
- **关联 skill**：`uikit-docs-authoring`

### [x] D113. UI/UX 验收：空状态统一模板（P2-4）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P2-4 / P0-10 / I-09。
- **现象**：`Empty` 组件无插画/行动按钮，各容器空态文案不统一。
- **修复**：
  - `packages/uikit-core/src/components/empty/empty.vue` 新增 `illustration` prop 与 `#illustration` 插槽（默认线描插画），新增 `#action` 插槽；保持原有 icon/title/description 行为完全向后兼容。
  - 文档 demo 补全「联系人 / 聊天 / 群组 / 搜索无结果」四种 IM 场景模板与 action 按钮示例；story 同步更新。
- **验证**：core build + uikit-im build + docs build（含 gen:api）通过。
- **关联 skill**：`uikit-component-authoring`

### [x] D112. UI/UX 验收：Skeleton 骨架屏组件（P2-3）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P2-3 / P0-10。
- **现象**：列表首次加载仅 loading 转圈，无骨架屏。
- **修复**：
  - 新增 `packages/uikit-core/src/components/skeleton/skeleton.vue`：支持 avatar / text / paragraph / card 变体，可关闭动画，自动尊重 `prefers-reduced-motion`。
  - 接入 `packages/uikit-im/src/modules/conversation/conversation-list.vue`、`contact/contact-list.vue`、`group/group-list.vue` 首次加载占位。
  - 补 story、文档页 `apps/docs/components/skeleton.md`、demo、sidebar 登记与 `gen:api` 白名单；core/uikit-im 导出与 resolver/auto-imports 经 `aux:gen` 同步。
- **验证**：core build + uikit-im `vue-tsc --noEmit` + build + docs build（含 gen:api）通过。
- **关联 skill**：`uikit-component-authoring` / `uikit-release-build`

### [x] D111. UI/UX 验收：Toast 能力补全（P2-2）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P2-2 / I-06。
- **现象**：Toast 仅 type/duration 可配，不支持手动关闭、操作按钮、位置配置。
- **修复**：
  - `packages/uikit-core/src/components/toast/toast.vue` 新增 `closable` / `position` / `actionText` props 与 `#action` 插槽，支持 `duration=0` 不自动关闭；新增 `action` / `update:show` 事件。
  - `packages/uikit-core/src/composables/use-toast.ts` 单例状态扩展对应字段，`show` 方法通过 TypeScript 重载同时兼容旧签名 `(msg, type, duration)` 与新签名 `(msg, options)`。
  - `packages/uikit-core/src/composables/use-provider-side-effects.ts` 的 `toastProps` 同步透出新增字段。
  - story 补 closable / position / action 演示。
- **验证**：`vue-tsc --noEmit` + build + docs build 通过。
- **关联 skill**：`uikit-component-authoring` / `uikit-store-composable`

### [x] D112. UI/UX 验收：Design Tokens 总览页 + 图标总览（P3-3）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P3-3 / V-01 / V-15。
- **现象**：docs 缺少 Design Tokens 总览页与图标总览页，设计系统变量可发现性不足。
- **修复**：
  - 新增 `apps/docs/guide/design-tokens.md`：按 Color / Type / Spacing / Radius / Elevation / Motion / Z-Index 分类表格展示所有 `--uikit-*` 变量，含 light/dark 默认值与用途说明；颜色 token 以可视化色块渲染。
  - 扩展 `apps/docs/components/icon.md`：新增图标总览网格，支持分类筛选、搜索、点击复制图标 name；补充 color 行为说明与图标设计规范摘要。
  - 登记 sidebar：`apps/docs/.vitepress/config.ts` 将「Design Tokens」放入「设计规范」分组。
- **验证**：`pnpm gen:api` + docs build 通过；token 页与 `theme/index.css` 手动核对一致。
- **关联 skill**：`uikit-docs-authoring` / `uikit-styling-theming`

### [x] D113. UI/UX 验收：Phase 4 体验与文档完善（P4-1/2/3/4 文档项）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` Phase 4。
- **修复**：
  - `apps/docs/guide/demo/animation-playground.vue` 新增动效可视化面板，演示 fade-scale 过渡、四种 easing 曲线、Ripple 波纹与 scale-press；`apps/docs/guide/theme.md` 插入「动效演练场」小节。
  - `apps/docs/guide/h5-adaptation.md` 补充断点系统表（sm/md/lg/xl/2xl）、双栏布局规则、手势映射表、横屏/折叠屏适配说明、输入区布局规范。
  - `apps/docs/guide/theme.md` 扩展「设计原则」为 5 条核心决策依据。
  - `apps/docs/components/{button,input,icon-button,cell,modal}.md` 各新增「使用建议」Do/Don't 表格。
  - `apps/docs/guide/icons.md` 补充图标设计规范（画布/描边/端点/转角/着色/命名）。
  - `apps/docs/components/message-list.md` 补充时间戳策略建议。
- **验证**：docs build 通过。
- **关联 skill**：`uikit-docs-authoring` / `uikit-styling-theming` / `uikit-h5-adaptation`

### [x] D110. UI/UX 验收：Modal danger 变体（P2-1）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P2-1 / I-08。
- **现象**：`Modal` 确认按钮仅 `type="primary"`，删除等危险操作无红色确认。
- **修复**：`packages/uikit-core/src/components/modal/modal.vue` 新增 `type?: 'default' | 'danger'` prop，`danger` 时确认按钮自动切换为 `type="danger"`；调整 `.uikit-modal` 为 flex 纵向布局，限制最大宽度 `min(420px, 90vw - 40px)`、最大高度 `90vh - 40px`，正文区域支持溢出滚动；`apps/docs/guide/theme.md` 补 `--uikit-popup-padding` 说明。
- **验证**：story 补 danger 演示；`vue-tsc --noEmit` + build + docs build 通过。
- **关联 skill**：`uikit-component-authoring` / `uikit-docs-authoring`

### [x] D109. UI/UX 验收：图标 color 行为复核（P2-5）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P2-5 / P0-7。
- **现象**：验收报告提出「填充式图标 color prop 不生效，需 `:style` 传色」。
- **复核结论**：2.0.0 的 `packages/uikit-core/src/components/icon/icon.vue` 已统一处理：描边图标 `stroke="currentColor"` 时改绑 `props.color`，填充图标 `fill="currentColor"` 时改绑 `props.color`；实测 icons-v2 中 `trash.svg`（描边）与 `pin/fill.svg` / `archive.svg`（填充）均生效。无需代码改动。
- **动作**：`apps/docs/components/icon.md` 颜色小节补一句说明，明确描边/填充图标均可通过 `color` prop 改色。
- **验证**：docs build 通过。
- **关联 skill**：`uikit-component-authoring`

### [x] D108. UI/UX 验收：暗色模式对比度验证（P1-5）

- **来源**：`docs/UIUX-ACCEPTANCE-PLAN.md` P1-5 / P0-3。
- **现象**：暗色模式技术完整，但文字×背景组合对比度未经验证。
- **修复**：测算 9 组暗色对比度，将 `theme/index.css` 暗色段 `--uikit-text-tertiary` 由 `#6b7280` 提亮为 `#8a92a0`，确保在 secondary/elevated 背景上达到 WCAG AA 4.5:1；`apps/docs/guide/theme.md` 补对比度验证表。
- **验证**：9 组暗色组合全部 PASS AA（正文）；`vue-tsc --noEmit` + build + docs build 通过。
- **关联 skill**：`uikit-styling-theming` / `uikit-docs-authoring`

### [ ] D103. docs 站 vue 代码块 `{{ }}` 被 Vue 编译（VitePress 1.6.4 对 vue 语言 fence 不加 v-pre）

- **背景**：VitePress 1.6.4 的 fence 渲染对**非 vue 语言**代码块输出 `v-pre`，对 **vue 语言**不加（源码 `const vPre = vueRE.test(lang) ? "" : "v-pre"`），且 shiki 高亮把代码拆成 `<span>` 结构后，`{{ }}` 落在 span 文本节点 → **页面 md 编译为 Vue 组件模板时被当作插值** → dev 控制台「Property xx was accessed during render but is not defined」警告 + **渲染时示例文本被吞**（`{{word}}` 求值为空）。已核实构建产物：代码块容器无 v-pre、`{{word}}` 原样在 span 内。
- **修复（聊天室侧已完成，2026-08-15）**：含 `{{ }}` 的示例代码块用 VitePress 内置 **`::: v-pre` 容器**包裹（渲染 `<div v-pre>`，Vue 编译跳过）；正文中的 `{{word}}` 占位符改 **HTML 实体 `&#123;&#123;word&#125;&#125;`**。已修页面：live-input-bar（敏感词示例）/ live-danmaku（prefix/badge、item 自定义两示例）/ chatroom-container（插槽组合、消息列表替换两示例）。验证：docs build 产物出现 v-pre、示例文本完整。
- **待办**：**单群聊侧（apps/docs/components、guide）同样存在**——含 `{{ }}` 的 vue 代码块（如 button/chat-container 等页的模板示例）需同样包裹 `::: v-pre`；正文 `{{ }}` 需实体转义。修完勾选归档。
- **关联 skill**：`uikit-docs-authoring`

### [ ] D122. SDK 适配层 + 数据入口层抽象（双 adapter + 中立契约 + repository）落地计划：4.x SDK 低成本切换

- **背景**：公有云推荐 `easemob-websdk` 5.x（当前 UIKit 已开发接近尾声）；存量用户主力仍是 IM4.x；另有一个**仅支持 4.x SDK 的项目**（目标为 `easemob-websdk@4.24.2`：`connection.open()` 登录 + `connection.send()` 发消息 + `body` 判别联合），且**运行在 Electron 环境**，聊天消息/会话可能需外接本地库注入或新增数据入口层。目标：一套 UI 产物不重来，底层 SDK 可低成本切换、数据来源可插拔。
- **结论/方案**：采用「端口-适配器 + 中立契约」，**不做"4.x 单独再开发"**（两套 UI 双份维护违背"不重来"诉求）。当前架构"先进但未收口"：im 有约 23 处 `import ... from 'easemob-websdk'` + `composables/use-uikit.ts` 6 个 manager 构造器 value import + `package.json` 硬依赖 + `vite.config.ts` external/globals；`UiMessage = SdkMessage & UiMessageExtension` 直接 extend SDK5 `Message`（core `sdk/types.ts`）、`ManagerHost` 直接暴露 7 个 SDK5 `*Manager` 类型、body 类型守卫按 5.x wire 写死（core `sdk/types/message.ts`）。分三阶段：**Phase 1 防腐层收口**（契约包 `@easemob-community/uikit-sdk-contract` + 中立化 + SDK5 adapter 化 + uikit-im 剥干净，UI 零重写）；**Phase 2 新写 `webim4` adapter** + 语义归一化（**4.x 能力全支持**，合并/置顶/流式/回执均在，差异在字段/API/事件形状，尤其回执是"消息类型"vs"专用 API"，详见计划文档第八节）；**Phase 3 数据入口层 repository + Electron 持久化**（`MessageRepository`/`ConversationRepository` 接口 + 本地优先历史加载 + 会话覆盖竞争 + 序列化清洗 + SQLite 主进程/IPC）。
- **联动**：与 D85（`docs/ELECTRON-PERSISTENCE-RESEARCH.md`，Electron 持久化预研）同构合并——SDK 与本地库是两个数据来源，统一收敛到同一中立契约；`UIKitDataSource`（`composables/types.ts`）只覆盖联系人/群/presence，消息/会话的持久化抽象目前是空白，store 回流入口（`setConversationList`/`prependMessages`）与 `toUiMessage` adapter 已现成，属"中等规模、不动组件层"扩展。
- **建议修法**：见 `docs/SDK-ADAPTER-ABSTRACTION-PLAN.md`（含四层架构、包拆分、中立契约以 5.x 字段命名为基准、`SdkCapabilities` 能力矩阵、repository 接口、事件推法 + Provider 注入、三阶段里程碑、验证门禁、14 项已确认决策、归一化映射表）。
- **进度备忘（2026-08-29）**：
  - Phase 1 已落地：`@easemob-community/uikit-sdk-contract` 扩展 `SdkEventHandlers` / repository 接口；`Websdk5Adapter` 内部实例化 Domain 与轻量 store，`subscribe()` 复用现有 event handlers 并通过 store 写入派发中立事件，五个 repository 代理到 Domain。
  - Phase 1 收口（Provider 适配器化）：`SdkAdapter` 增补 `currentUserId` / `isConnected` / `userInfo` repository / `domains`（新增中立 domain port 接口 `SdkMessageDomain`/`SdkConversationDomain`/`SdkContactDomain`/`SdkGroupDomain`/`SdkPresenceDomain`/`SdkUserInfoDomain`，contract `domains.ts`）；`SdkConfig.userId/token` 改为可选（延迟初始化）；core `useCoreUIKitProvider` 重写为纯 adapter 驱动（init/login/logout/subscribe），`createClient`/`ManagerHost`/`registerEventHandlers` 老路移除；store 注入走 `adapterConfig.stores`（事件层/Domain 直写业务 Pinia store，行为与旧直连一致），事件依赖（i18n/通知/系统通知）经 `adapterConfig.eventDeps` 由 core 构建注入；`login` 等待进行中的 init（兼容旧「init 后不 await」时序）；`onAdapterReady` 替代旧 `onClientSetup`（场景事件注册挂钩，logout/重初始化/卸载三处 dispose）；`useSyncStatus` 下沉 core（onSyncStatus 桥接）；`formatSdkError`/`parsePresenceStatus`/`toUiMessage` 迁入 core 本地（`isSDKError` 改鸭子类型，去掉 websdk5 依赖）；im `EmUIKitProvider` 新增 `adapter` prop（未传走 `createDeferredSdkAdapter` 动态加载默认 websdk5，顶层无静态 import）；chatroom 解耦：`resolveClientConfig/onClientSetup` → `resolveSdkConfig/onAdapterReady`，manager 注入改 adapter 预设 `managerPreset: 'chatroom'`（新增 `WEBSDK5_CHATROOM_MANAGERS`），`ManagerHost` 改本包 `ChatroomSdkHost`（`sdk/host.ts`，惰性代理解析 adapter.client），chatroom 包去掉 `@easemob-community/uikit-sdk-websdk5` 依赖。
  - 验证：contract/websdk5/core/im/chatroom 的 `vue-tsc --noEmit` 与 `build`、demo 与 demo-chatroom 的 `vue-tsc --noEmit` 全绿（core/chatroom 已跑 `aux:gen` 同步派生入口）。
  - 残留（下一步）：① im `src/sdk/index.ts` 仍 `export * from '@easemob-community/uikit-sdk-websdk5'`（公开 API 兼容面，需评估收敛）；② core `utils/log-store.ts` SDK 日志捕获为动态 import（可保留）；③ 注入模式（业务传入 adapter）下 core `login/logout` 目前仍委托 adapter（决策 18 的「业务全权」尚未在 core 强制，后续按需收紧）；④ chatroom sdk 层仍有 `easemob-websdk` 的 type-only wire 类型导入（事件 map/房间属性等），chatroom 中立化留待其 adapter 变体落地时处理；⑤ `Websdk5Adapter` 注入 client 模式（`new Websdk5Adapter(injectedClient)`）尚未有真实消费者验证。
  - 下一步：webim4 adapter（Phase 2）+ repository 数据入口层补全（Phase 3）。
- **进度备忘（2026-08-29，Phase 1 评审收尾，决策修订与偏差处理）**：
  - **决策 22 按原设计落地**：新增子路径入口 `@easemob-community/uikit-im/websdk5`（`src/websdk5.ts`，aux 构建独立 ES 产物），import 即调 core `registerDefaultSdkAdapterFactory` 自注册默认适配器；删除 `createDeferredSdkAdapter` 动态 import 方案；core `useCoreUIKitProvider` 默认适配器解析顺序 `adapter prop → createDefaultAdapter → 注册表`；im `src/sdk/index.ts` 对 adapter 包改 `export type *`（主入口零 adapter 值级静态引用），SDK5 值级导出由子路径入口承接；core/im 的 `@easemob-community/uikit-sdk-websdk5` 降为 optional peer + devDep（workspace）；core 标 `sideEffects: ["*.css"]`、im 标 `["*.css", "./dist/websdk5.js"]`；core `log-store.ts` 动态 import 补 `.catch` 降级（4.x 下游未装 websdk5 时静默跳过）。
  - **决策 1 修订**（计划文档已同步）：事件流定为混合模型——adapter 事件层经 `adapterConfig.stores` 注入的 StoreLike 直写业务 store（行为不变），`subscribe()` 中立事件收敛为跨层通知（token/同步状态）+ 未注入域扇出；不做「纯推事件」重写（Phase 1 行为不变门禁下风险大于收益）。
  - **决策 18 在 core 强制**：注入模式（传 `adapter` prop）下 core `login/logout` 告警且不转发 adapter；core 仍负责 `adapter.init` 接线（stores/features/eventDeps 注入）。配套：`Websdk5Adapter.login` 成功后经注入 stores 记账 `setCurrentUser`（`ClientStoreLike.setCurrentUser?` 新增可选方法），业务直连 `adapter.login` 时 `isLoggedIn` 正常。
  - **决策 20 落地**：core 新增模块级 `getUIKitAdapter()`（`composables/default-adapter.ts`，主入口导出），Provider 装配登记、卸载清空。
  - **`UIKitDataSource` 标 `@deprecated`**（contract `types/data-source.ts` + core/im Provider 的 `dataSource` prop）；薄别名转发推迟到 Phase 3.1 随 repository 注入 Domain 一并收口（风险 10 注记已更新）。
  - **顺带修复**：demo-chatroom 此前未注入任何 adapter（core 无默认工厂后会在装配期抛错）——现经 `registerDefaultSdkAdapterFactory(() => new Websdk5Adapter())` 显式注册；demo 入口加 `import '@easemob-community/uikit-im/websdk5'`；两 demo 补 `@easemob-community/uikit-sdk-websdk5` 依赖。
  - **残留（下一步）**：① chatroom sdk 层仍有 `easemob-websdk` type-only wire 类型导入（chatroom 中立化留待其 adapter 变体）；② `Websdk5Adapter` 注入 client 模式（`new Websdk5Adapter(injectedClient)`）尚无真实消费者验证；③ `SdkCapabilities` 已定义并由 adapter 上报，uikit-im 侧分支消费推迟到 Phase 2（两代均 true，Phase 1 无差异可消费）；④ 摇树验收（决策 22 配套门禁，4.x/5.x 双消费者工程 bundle analyzer）待 Phase 2 执行；⑤ 发版时需补 CHANGELOG + 版本号（本分支未发版，`sdk/index.ts` 值级导出迁移属 breaking，主版本升级时随 `dataSource` 移除一并处理）。
- **进度备忘（2026-08-29，Phase 2 webim4 adapter 核心 IM 落地，静态门禁全绿）**：
  - `@easemob-community/uikit-sdk-webim4` 核心 IM 全量落地（镜像 websdk5 组合根结构）：`client.ts`（Webim4Client 包装 `new WebIM.connection({appKey})`）+ 六个 domain（message/conversation/contact/group/presence/userInfo，全部满足 contract `SdkDomainSet`）+ 四个字段映射 adapter + 事件层（4.x 单 `connection.addEventHandler` 模型，`registry.ts` 合并各域 Partial handler 一次注册；`onMessage` 批量数组逐条展开、read/delivery/channel 独立回调归一化、流式 `stream.text` 增量→`deltaText`/累计 `fullText`、群事件 `onGroupEvent` 按 operation 分发 30 项）+ 组合根 `adapter.ts`（内部 store 工厂 ×7 + `adapterConfig.stores` 注入覆盖 + subscribe Proxy 扇出 + 六 repository 代理 + login/logout 生命周期对齐 websdk5）。会话链路：`getServerConversations` 游标分页（refresh/loadMore + 置顶合并 + 排序稳定）、资料补全两级去重（`fetchConversationProfiles` 注入，单聊走 fetchUserInfos 批量、群聊走群信息）、清未读走 read/channel 回执消息（`mid` 由 `getLastMessageId`/`noteLastMessageId` 内部维护）。
  - **4.x 源码核对新事实（修正/补充计划文档）**：① 4.x **无用户资料订阅能力**（`subscribeUserInfos` 熔断降级 + `onSubscriptionPermissionError`）；② `updateGroupConfigs` 4.x 无 API（`modifyGroup` 仅 name/avatar/description/ext，告警跳过）；③ `getGroupMsgReadUser` **不分页**（源码 limit 固定 500，TODO 标注）；④ 群禁用事件（disable_group/able_group）4.24.2 源码为空实现、实际不可得；⑤ `removeAdmin` 事件载荷缺目标 userId；⑥ 共享文件 upload/delete 事件载荷无文件详情；⑦ 联系人拒绝事件叫 `onContactRefuse`、带备注联系人用 `getAllContacts()`（`getContacts()` 仅返回 ID）；⑧ `clearChatHistory` 参数名 `beforeTimeStamp`（大写 S）；⑨ `types/message.d.ts` 的 `CreateAudioMsgParameters.type` 误写 `'video'`（d.ts bug，以主入口 namespace 类型为准）；⑩ 会话免打扰经 `setSilentModeForConversation`/`getSilentModeForConversations`（20 条/批）维护，不在会话项里。
  - **验证**：webim4 整包 `vue-tsc --noEmit` 0 错误、`pnpm build` 通过（esm 113.6 kB / umd 78.6 kB）、message-adapter 映射单测 20/20（含风险 #8「中立 body 零 4.x 原始字段残留」断言）、eslint 0 错误、uikit-im `vue-tsc --noEmit` 0 错误 + `build` 通过（webim4 不在 im 依赖图，无回归面）。
  - **残留（下一步）**：① 核心 IM 手测矩阵（登录/会话/收发/回执/撤回/联系人/群）——本次仅静态门禁，需真实 4.x 环境手测；② 4.x 端到端验收（Phase 2.4）；③ 摇树验收（4.x 消费者工程产物搜不到 5.x 符号）；④ 二期能力：Reaction/Thread/翻译/语音转文字/chatroom 变体；⑤ websdk5 adapter.ts 有 13 个与 webim4 同源的 eslint 风格错误（复制方向相反带入），如需清零单独跟进；⑥ Phase 3 repository 数据入口层（SQLite/IPC）未启动。
- **进度备忘（2026-08-30，4.x 注入手测反馈两项修复，静态门禁全绿）**：
  - **会话群名不显示（只显示群 id）**：链路本身完整（dist + 模拟 connection 运行时复现通过），根因是三个静默脆弱点——① `conversation-domain.ts` `patchConversationProfiles` 先标记 `profileRequestedIds` 后请求，首次 `getGroupInfo` 失败/空名即终身不补 → 改为**成功拿到名称才永久标记**，失败/空名计 `profileAttemptCounts` 允许后续 refresh 重试、达 `MAX_PROFILE_ATTEMPTS=3` 放弃；② `group-adapter.ts` `toUiGroup` 仅靠 `affiliations_count/maxusers` 判别 `GroupDetailInfo`，4.x 服务裁剪字段时静默产出空 `groupName` → 判别补 `id` 字段（另两种形状无 `id`），兜底分支形状不匹配时显式 warn；③ `applyServerItems` 的 `'replace'` 模式用空 existing 重建列表，后续 refresh 把已补全群名冲回 id → 改为两种模式都从现有项继承 name/avatar（replace 仍控制成员去留，对齐 websdk5 `mergeWithExistingConversations`）。
  - **联系人/群组数需二次进入才显示**：5.x 靠 SDK 登录后 `enableSyncData` 自动同步 + `onSyncDataFinished` 回填 store（进页面前数据已备好）；4.x SDK 无此通道且 webim4 登录后零预取，首页计数 `getLocalCount()` 纯只读永远等不到数据 → `Webim4Adapter.login` 成功后按 `features.enableContact/enableGroup` 触发 `contactDomain.syncFromServer()`（改 public 并返回 boolean）+ `groupDomain.refreshJoinedGroups()`（改 public），并补发 `contact`/`group` 中立 `onSyncStatus` 事件（syncing→success/failed），对齐 5.x 体感；新增 `adapterConfig.prefetchOnLogin` 开关（默认 true，可关退回懒加载）。注入模式业务直连 `adapter.login` 同样生效。
  - **验证**：webim4 `vue-tsc --noEmit` 0 错误、`build` 通过（esm 117.9 kB）、vitest 28/28（新增 `group-adapter.test.ts` 5 例含裁剪字段判别回归）、改动文件 eslint 0 错误、demo `vue-tsc --noEmit` 0 错误。待用户真实 4.x 环境复测两个现象。
  - **群已读详情弹窗崩溃（`charCodeAt is not a function` + `metadata/user/get` 400）**：`getGroupMsgReadUser` 的 d.ts 标注 `userlist: string[]`（`UserId = string`），但实测服务端 wire 返回**对象数组** `{username, meta_id, timestamp, ack_content}`（d.ts 与 wire 不一致，该 API 源码是纯 GET 直通无转换）——adapter 原样透传导致对象被当 userId 流入 `fetchUserInfos`（targets 400）与 Avatar `name`（charCodeAt 崩溃）。修复：`message-domain.ts fetchGroupReadDetail` 兼容两种形状（对象取 `username` 为 userId、逐项 timestamp）、按 userId 去重（多端重复上报）、无法识别项告警丢弃、`count` 缺省回落去重后长度；UI 侧 `message-list.vue` readUsers filter 收紧为 `typeof id === 'string'` 防御。门禁：webim4 vue-tsc/build/vitest 28/28、uikit-im vue-tsc 全绿（message-list.vue 头部 import 区 18 个存量 import/order+no-duplicates 报错为 Phase 1 遗留，未 --fix）。
- **进度备忘（2026-08-30，契约层质量整改）**：
  - **结构治理**：`@easemob-community/uikit-sdk-contract` `src/types/message.ts`（462 行）拆分为 `src/types/message/{body,message,guards,index}.ts`；`ChatConversationType` 迁回 `src/types/conversation.ts`；`SdkAdapter` 拆分为 `SdkLifecycle`/`SdkConnectionState`/`SdkEventSource`/`SdkRepositories`/`SdkDomains` 组合接口（additive，保持 `SdkAdapter` 不变）。
  - **Repository 类型一致性**：`UserInfoRepository.fetchUserInfos` → `Promise<UserInfo[]>`；`PresenceRepository.fetchStatus` → `Promise<UiPresence[]>`；`UserInfoRepository.getSubscribedUsers` → `Promise<readonly UserInfo[]>`；新增 `GroupPage` 并收紧 `GroupRepository.fetchGroups` 返回类型；websdk5/webim4 adapter 同步修正 repository getter 实现。
  - **类型守卫强化**：`MessageBody` 无 discriminant 字段的现状下，将单字段存在性守卫增强为组合判定（如 `isImageBody` 要求 `localUrl` + 图片特有字段、`isFileBody` 排除 `duration`/`width`/`latitude` 等），降低不同 body 之间的误匹配风险；webim4 message-adapter 映射单测 20/20 保持通过。
  - **消息预览文案可注入**：`message-preview.ts` 新增 `MessagePreviewLabels` 与 `mergeMessagePreviewLabels`，`defaultLastMessageTextResolver`/`resolveLastMessageText` 支持注入标签；契约包默认英文标签，不再硬编码中文；`uikit-im` 提供 `chineseMessagePreviewLabels` 并在 `use-chat.ts`/`chat.vue`/`use-quote.ts` 注入；websdk5/webim4 adapter 内部保留中文默认标签（与历史 UI 一致）并支持通过参数覆盖。
  - **工程配置**：契约包新增 `README.md`；`package.json` build 脚本由 `vue-tsc` 改为 `tsc`（包内无 `.vue` 文件），移除 `vue-tsc` devDependency。
  - **顺带修复**：websdk5/webim4 两个未跟踪的 `src/domain/__tests__/repository-injection.test.ts` 相对导入路径错误（`../client` 应为 `../../client`）。
  - **验证**：contract/websdk5/webim4/core/im `vue-tsc --noEmit` 全绿、build 全绿、demo `vue-tsc --noEmit` 全绿；websdk5/webim4 vitest 全绿。
  - **残留债务**：① `repository.ts` 与 `domains.ts` 双线并存，签名风格（位置参数 vs 命名参数）与返回类型仍有差异，需规划收敛时间表；② `UIKitDataSource` 已标 `@deprecated`，需明确移除版本；③ `SdkCapabilities` 缺少版本/能力协商机制（`version`/`minSdkVersion`/`reason`）。
- **进度备忘（2026-08-31，契约层质量整改残留 ①③ 收口，门禁全绿）**：
  - **① 双线收敛（已闭环）**：统一为「位置参数 + 统一分页形状 `{ list, cursor?, hasMore }`（hasMore 必填）」，基准取 domains.ts——两文件约 120 个方法中命名参数对象仅 MessageRepository/ConversationRepository 14 个，且位置参数即 `SdkMessageDomain` 既有公开方法风格，im/core 112 处消费点零改动。具体：`MessageRepository` 13 个方法、`ConversationRepository.fetchConversations`、`ContactRepository.fetchContacts` 由命名参数对象改位置参数；`SdkMessageDomain.fetchHistory` 返回 `{items}` → `{list}`；`SdkGroupDomain.fetchGroupMembers` / `GroupRepository.fetchGroupMembers` 返回 `{members, hasMore?}` → 新增 `GroupMemberPage`（`{list, cursor?, hasMore}`）；两 adapter 的 domain 实现、repository getter 代理、注入委托调用点（`loadMessages`/`fetchConversations`）与 repository-injection 单测同步改；im 侧 `use-message-history.ts`、`use-group.ts`、`block-list.vue`/`mute-list.vue`/`group-member-list.vue` 同步；接口声明统一函数属性风格（`ts/method-signature-style`）。
  - **③ capabilities 协商机制（已闭环）**：契约包导出 `SDK_CONTRACT_VERSION = '1.0.0'` 常量（契约 breaking 变更时递增）；`SdkCapabilities` 拆出 `SdkCapabilityFlags`（boolean 能力位不动）+ `SdkCapabilityKey`，新增可选字段 `contractVersion?: string` 与 `meta?: Partial<Record<SdkCapabilityKey, SdkCapabilityMeta>>`（`SdkCapabilityMeta = { reason?, minContractVersion? }`）；两 adapter 能力位全 true 并上报 `contractVersion: SDK_CONTRACT_VERSION`，meta 留空；uikit-im 侧消费属另一任务，本次不碰。
  - **验证**：contract/websdk5/webim4/core/im `vue-tsc --noEmit` + build 全绿；websdk5 vitest 4/4、webim4 45/45；demo `vue-tsc` 全绿；全部改动文件 eslint 0 错误（顺带 --fix 清掉这批文件的存量风格错误：import/order、no-duplicates、method-signature-style、test 标题小写、websdk5 message-domain 一个未使用捕获组）。
  - **残留**：② `UIKitDataSource` 移除版本仍待明确（原样保留）。
- **进度备忘（2026-08-31，D122 收口第二波：webim4 入口/通知/注入验证/dataSource 收口/capabilities 消费/摇树验收，门禁全绿）**：
  - **`@easemob-community/uikit-im/webim4` 子路径入口落地（决策 22 补全）**：`src/webim4.ts` 镜像 websdk5 入口（import 即 `registerDefaultSdkAdapterFactory(() => new Webim4Adapter())` + `export *`）；`vite.aux.config.ts` 加 entry/external；`package.json` 加 `./webim4` exports、`sideEffects` 豁免、optional peer + devDep；`scripts/check-sdk-isolation.mjs` 白名单补 `src/webim4.ts`；产物确认 adapter/core 均 external。
  - **webim4 新消息通知补齐**：新增 `src/notification-engine.ts`（签名收中立 `UiMessage`，不碰 4.x SDK 类型；判定链五项 + browser 优先降级 in-app 与 websdk5 语义一致，整体静默失败仅 warn），`chat-events.ts` onMessage TODO 处接线（时机与 websdk5 对齐）；新增 9 个判定链单测。
  - **websdk5 `adapter.ts` 13 个 eslint 风格错误清零**（import 合并/排序、箭头括号、prefer-const、未使用 `blocklist` 改 `_blocklist`——`setBlocklist` 是 EventStores 接口必需方法，行为零变化）；webim4 同名文件实测 0 错误。
  - **Websdk5Adapter 注入 client 模式验证**：新增 `src/__tests__/adapter-injected-client.test.ts` 7 用例（注入后不自建 ChatClient、login 委托、logout 不销毁注入实例、事件注册/重登重建、capabilities 上报、对照组自建路径）。
  - **四域 repository 注入扩展**：`SdkRepositoryOverrides` 补 `contact/group/presence/userInfo`；两 adapter 对应 Domain 注入点同构落地，未注入路径零变化；两包 repository-injection 单测扩充（websdk5 24/24、webim4 58/58）。
  - **`UIKitDataSource` 薄别名收口（风险 10 落地）**：core 新增 `composables/data-source-repositories.ts`——`translateDataSourceToRepositories` 逐项翻译为 repository 覆盖项（惰性 getter 保持运行时切换语义），`mergeRepositoryOverrides` 保证显式 `repositories` 按域整体优先；`searchUsers` 无 repository 对应项，保留 UI 层单点消费；demo 同步迁移；`UIKitDataSource` 本体仍 `@deprecated`，移除版本随主版本。
  - **capabilities 消费接线**：core `use-uikit.ts` 暴露 `capabilities`（缺省全 true 行为零变化），im `use-uikit.ts` 透传；im 侧五处与 features 取交集（chat.vue / message-input / multi-select-bar / message-interactive / message-bubble-wrapper 的群已读回执判定）。
  - **摇树验收执行（决策 22 闭环）**：`tmp/tree-shaking-check/` 双消费者工程（vite vanilla-ts + pnpm pack 产物 + 5.0.0 tgz / npm `easemob-websdk@4.24.2`）：consumer4 产物 `ChatClient`/`Websdk5Adapter` 0 命中、consumer5 产物 `WebIM`/`Webim4Adapter` 0 命中（跨界命中仅 core 错误文案中的包名字符串）；反向确认各自 SDK/adapter 确实进包；结果已记入 `docs/CONSUMER-VALIDATION-CHECKLIST.md`。
  - **4.x `getGroupMsgReadUser` 分页核实**：SDK 4.24.2 源码 `apis/groupApi.ts:3394` 自带 `// TODO: 分页`，`limit` 固定 500、`key` 固定 undefined，无分页参数暴露——adapter 无法分页，webim4 `message-domain.ts` 既有注释已如实记录，不改代码。
  - **验证**：五包按依赖序 vue-tsc + build 全绿（contract → websdk5/webim4 → core → im）；websdk5 vitest 24/24、webim4 58/58；demo / demo-chatroom vue-tsc 0 错误；54 个改动文件 eslint 0 错误（--fix 清这批文件的存量风格错误；另修 demo app.vue `currentHash` 先用后定义）。
  - **残留（仅人工/发版项）**：① 核心 IM 手测矩阵（真实 4.x 环境，清单已交付）；② 4.x 端到端验收（Phase 2.4）；③ 发版 CHANGELOG + 版本号（`sdk/index.ts` 值级导出迁移 + `dataSource` 移除随主版本）；④ Phase 3.2~3.5 DB/Electron 专项未启动；⑤ 二期能力 Reaction/Thread/翻译/语音转文字。
- **进度备忘（2026-08-30，Phase 3.1 repository 注入留口子落地，门禁全绿）**：
  - **契约**：`SdkConfig` 新增 `repositories?: SdkRepositoryOverrides`（`{ message?: Partial<MessageRepository>, conversation?: Partial<ConversationRepository> }`，contract `repository.ts` + `config.ts`）；core `normalizeInitConfig` 零改动——平铺字段自动下沉 `adapterConfig`，两 adapter init 按 `config.repositories ?? adapterCfg.repositories` 读取。
  - **两 adapter 同构落地**：`MessageDomain` 构造新增 options（webim4 为 `messageRepository` 字段）——注入 `loadMessages` 时 `fetchHistory` 整体委托（store 写入语义与 SDK 路径一致）；`ConversationDomain` options/deps 新增 `conversationRepository`——注入 `fetchConversations` 时 `refresh` 游标翻页至 `hasMore=false` 合并全量、去重并继承已补全名称/头像后 `setList`，不触 SDK；未注入路径零变化。adapter 的 repository getter 不做注入合并（Domain 委托已覆盖，getter 处注释说明）。
  - **验证**：contract/websdk5/webim4 `vue-tsc --noEmit` + `build` 全绿；repository-injection 单测 websdk5 4/4、webim4 32/32 全绿；uikit-im `vue-tsc`+`build`、demo `vue-tsc` 全绿；本阶段改动引入的 2 个 eslint 新增错误（websdk5 message-domain 未使用 import）已清，存量风格错误不动。
  - **残留（下一步）**：① Phase 3.2~3.5（fetchHistory 本地优先分支、会话覆盖竞争、序列化清洗、Electron SQLite/IPC）待 DB 专项；② `UIKitDataSource` 薄别名转发待 contact/group/presence/userInfo 域 repository 注入落地后收口（计划文档风险 10 已同步）；③ `SdkRepositoryOverrides` 当前仅 `loadMessages`/`fetchConversations` 两方法生效，注入其余字段静默无效（类型已预留）。
- **进度备忘（2026-09-02，4.x 漫游容错 + webim4 包级 easemob-websdk-4 alias + 契约层残留 ② 收口）**：
  - **4.x 漫游「invalid wire type」容错**：① 修 webim4 `message-domain.ts` `cursor: cursor || ''` bug——4.x SDK `cursor=-1` 默认值仅在 undefined 时生效，空串原样发服务端导致漫游窗口异常，改 `cursor: cursor || -1`（repository-injection 单测断言同步）；② 漫游数据存在 SDK 4.24.2 无法解码的「毒消息」，SDK 侧零容错、一条坏消息 reject 整页 → 新增 `patch-pb-decode.ts`（`patchPbMetaDecode`：给 SDK 模块级 root 的 `easemob.pb.Meta` decode 包 try/catch，坏消息 warn（byteLength + 前 24 字节 hex 预览）并跳过，幂等；挂接 `client.ts` `new WebIM.connection(params)` 之后）。补丁置 adapter 层的依据：4.x 停更（4.24.2 末版），代际差异由 adapter 吸收是 D122 分层意义；pnpm patch node_modules 不随 dist 分发给消费者，已否决。毒消息根因待用户 4.x 环境复测取 warn 字节样本定位（合并消息 JSON 条目单向不兼容为最大嫌疑）；给 SDK 组的 4.24.2 成因反馈已交付用户。
  - **webim4 包级 `easemob-websdk-4` npm alias（双 SDK 共存根治）**：vite 预构建对裸说明符按名字注册唯一产物，双 adapter 同图时 webim4 的 `import 'easemob-websdk'` 会被 `tryOptimizedResolve` 劫持到 5.x 产物（不经 node 向上查找；实测 demo 4.x 模式一度加载 5.0.0）。包级根治：webim4 dependencies 改 `"easemob-websdk-4": "npm:easemob-websdk@4.24.2"`，src 21 个 import 说明符 + vite.config external/globals 同步（UMD 全局名仍为 `WebIM`）；demo 侧前一日的临时钉版插件 / `optimizeDeps.include` / `easemob-websdk-4` 直接依赖全部回收（scanner 已能自动发现 alias 依赖）。实测：`sdk:use-tgz` 的 pnpm.overrides（key `easemob-websdk`）按 alias 名匹配、不误伤 `easemob-websdk-4`，`switch-sdk.mjs` 无需改；demo dev 双产物分离正确（webim4→4.24.2、websdk5→5.0.0）。消费者提示：npm alias 是包管理器层机制，webpack/rollup 同样有效；UMD 直引场景宿主需把 `easemob-websdk-4` 映射到 `window.WebIM`（与原用法对称）。
  - **契约层残留收口**：② `UIKitDataSource` 移除版本先钉为 3.0.0、发版时调整为 **uikit-im 4.0.0**（3.0.0 的 breaking 已由 SDK 层值级导出迁移占满；`searchUsers` 等无 repository 对应项的接管面迁移目标尚未设计）——contract `types/data-source.ts` + contract README + core/im 两侧 Provider prop 与 use-uikit 共 6 处 JSDoc/文档同步。「运行时工具（logger/normalize-user-id）应迁 core 或拆共享包」评审项**决策为维持契约包**：两者均为纯函数零依赖，且 core/双 adapter/im 三方需共享同一 logger 实例（模块级级别与收集 sink 状态）；迁 core 会迫使 adapter 反向依赖 UI 侧基座（违背「adapter 只依赖 contract + SDK」方向），为两个文件单拆包只增发布矩阵成本。决策已录 contract README「设计原则」节。① 双签名收敛、③ capabilities 协商机制已于 2026-08-31 闭环（见前两条备忘），本次复核无残留。
  - **验证**：webim4 vue-tsc 0 错误 / vitest 59/59 / build 通过（ES 产物 external `easemob-websdk-4`，UMD 全局映射 `WebIM`）；demo vue-tsc 0 错误 + dev server 实测双 SDK 产物分离。
  - **残留**：① 漫游毒消息根因待用户复测取字节样本（warn 预览开头为 `7b` 即坐实 JSON 流入 protobuf）；② 合并转发消息附件条目格式单向不兼容（5.x 条目 JSON、4.x 条目 Meta protobuf；4.x→5.x 可读、反向不可读），webim4 `downloadAndParseCombineMessage` JSON 兜底方案待启动；③ Phase 3.2~3.5 DB/Electron 专项、二期能力（Reaction/Thread/翻译/语音转文字）照旧。
- **进度备忘（2026-09-02，Phase 3.2/3.3/3.4 UIKit 侧前置落地，门禁全绿）**：
  - **persistence 旁路写库槽落地**：契约包新增入库 DTO `MessageRecord`（墓碑字段 `recalled`/`deleted`/`tombstoneTime`）/`ConversationRecord` + 清洗函数 `toMessageRecord`/`toConversationRecord`（纯 TS、File/Blob/函数剥离、combine 递归、ext 限深防循环）+ `SdkPersistenceHooks`（message/conversation 两域，全可选、fire-and-forget）；`SdkConfig.persistence` 经 core 归一化下沉 adapterConfig（与 repositories 同路，`resolved.persistence ?? adapterConfig.persistence`）。与 repository「数据入口接管」语义分立：repository 替换 SDK 读路径，persistence 旁路写库不改 SDK 行为。
  - **双 adapter 逐点接线（同构对齐）**：发送成功 saveMessage（失败不入库）/ SDK 漫游回流 saveMessages（repository 注入路径不写回）/ 收消息 saveMessage / 撤回 markMessageRecalled（含本端主动 recall 成功后即落墓碑——两代 SDK 回推事件均仅在线通道派发）/ 编辑 updateMessageContent（4.x `onModifiedMessage` 有对应能力，非缺失）/ 送达与单聊已读 updateMessageStatus / 多设备删除 deleteMessages（4.x `deleteRoaming` 仅会话粒度，展开为本地已加载消息 ID 集）/ 会话回填 saveConversations。流式分片统一不落库（高频写库热点），完整消息经 onMessage 补偿/漫游路径落库；群已读数展示态不落库。
  - **会话覆盖竞争修复（3.3）**：websdk5 `mergeWithExistingConversations` 与 webim4 `mergeIncomingConversations` 升级并集合并——本地独有会话（DB 预填/onMessage 浮现）不再被 SDK 快照冲掉，重叠会话保留本地 `draft`/`draftTime`/`remindType`；显式 removed（5.x `patch.removed`、4.x remove 记账）不并入。顺带修复 webim4 收到 `deleteRoaming` 连本地 store 都不清的既有 bug。
  - **验证**：契约 7 例 + websdk5 20 例 + webim4 22 例新增单测；全仓 `vitest run packages/` 171 例全绿；四包 vue-tsc 0 错误、全量 build + demo vue-tsc 通过。
  - **版本**：contract 1.1.0 / core 2.2.0 / websdk5·webim4 1.2.0（im 3.1.0 本轮无改动未 bump）。
  - **残留**：Phase 3.5 Electron SQLite 实现包与登录 DB 预填时序拍板未启动；搜索接口（searchMessages/searchConversations）未进契约；`maxCachedConversations`（im 3.1.0 落地的会话 LRU 淘汰）未透出 Provider。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-package-boundary` / `uikit-release-build` / `uikit-provider-config`

### [x] D123. 登出后再登录，会话列表误展示「网络异常」横幅（事件处理器登出时 dispose、登录未重建）

- **现象**：点击退出登录后再次登录成功，会话列表顶部横幅显示 `status.networkError`（「请检查网络情况」），会话不加载；刷新页面（重建 Provider）后恢复正常。Demo `confirmLogout` → `useClient().logout()` 即复现；Provider 在 demo 中常驻（登出仅切到登录页），不涉及组件卸载重建。
- **根因**：D29 修复后 `logout()` 会把 UIKit 注册在 SDK 上的**全部事件处理器**移除（core `useCoreUIKitProvider` 的 `disposeClientSetup` 移除 `uikit-conn`/`uikit-chat`/`uikit-contact`/`uikit-group`/`uikit-presence`，`disposeUserInfoDomain` 移除 user-info 监听），并 `stores.client.clearClient()`（connected/connecting 置 false）。但 **`login()` 没有任何恢复注册的逻辑**——SDK `ChatClient` 是全局单例，logout 只断开连接（`this.core.destroy()`），事件注册表 `eventHub` 常驻，再次 `login()` 正常触发 `onConnecting`/`onConnected`，却**无人监听** → `stores.client.connected` 恒为 false、`connecting` 恒为 false → `conversation-list.vue` 的 `bannerState` 命中 `!connected && !connecting` 分支展示网络异常。生命周期不对称：登出时清理了监听，重新登录未重建。
- **修复**（已于 2026-07-28 之后的本轮修复）：`packages/uikit-core/src/composables/use-uikit.ts` 抽取 `registerClientSetup(instance)`（先 dispose 旧注册再重建 `onClientSetup` 场景挂钩 + `domains.userInfo.listen()`），`setupClient` 与 `login` 共用；`login()` 中 `disposeClientSetup` 为空（即登出后）时先恢复注册再 `await instance.login()`。uikit-chatroom 复用 core provider，自动同修；两条初始化路径（auto-init / 延迟 init）行为不变。
- **连带修复（API 语义分层）**：登出清理入口需分层——`useClient().logout()` 是 **SDK client 句柄**（只断开 SDK 连接 + core stores），UIKit 内部状态（场景 stores、多选、草稿）的完整重置属 **UIKit 层**，应由 `useUIKit().logout()` 负责。曾一度把 uikit-im 的 useClient 包装为完整清理版，后经评审否决（混淆边界）。最终：uikit-im 恢复 re-export core `useClient`（SDK 层语义）；`demo-sdk-panel.vue` 登出改用 `useUIKit().logout()`；`useClient`/`useUIKit` 的 logout 注释均明确分层（core `use-client.ts`、uikit-im `use-uikit.ts`）。
- **验证**：core `vue-tsc --noEmit` + uikit-im `vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build`（含 aux --check）+ demo `vue-tsc --noEmit` 全绿。
- **关联**：D29（logout 清理事件处理器）引入的副作用；`uikit-provider-config` / `uikit-sdk-adapter-architecture` / `uikit-store-composable`
- **遗留备忘**：`packages/uikit-im/src/sdk/domain/message-domain.ts` 模块级 `sentReadReceiptIds`（已回执消息 ID 去重集合）跨登录会话残留，logout 未清；不影响本现象（仅可能少发一次回执），后续随登出清理专项一并处理。

### [x] D124. 数据同步「有数据但 UI 空」：挂载/计数抢跑锁定 loaded 挡住回填；同步失败无感知、无补偿

- **现象**：SDK 自动同步完成（`onSyncDataFinished` contact/group 正常触发）后，好友/群组列表仍为空——日志呈现 `contact 回填 {loaded: true, sdkCount: 1, storeCount: 0}`（SDK 内存有数据，store 为空且 `loaded` 已被置 true）；「点击到通讯录/群组页面」或「刷新页面后快速进入」同样为空。同步失败（`payload.status === 'failed'`）时 UIKit 无感知、无重试、无提示。
- **根因**：
  - ① 抢跑锁定：`fetchContactCount()`/`fetchJoinedGroupCount()`（通讯录 home 挂载）与 `ContactListContainer`/`GroupListContainer` 的 `autoFetch`（子列表挂载 → `refreshContacts()`/`refreshGroups()`）都会在 SDK 同步完成**前**调 `syncLocal()` 读空内存并 `setList([])` 置 `loaded=true`；`onSyncDataFinished` 回填分支 `if (!loaded)` 因此被跳过 → 列表永久为空。`uikit-provider.vue` 对 dataSource 分支有防抢跑注释与保护，但计数/挂载路径漏了。
  - ② 忽略失败信号：`onSyncDataFinished` payload 自带 `status: 'success' | 'failed'` 与 `error.retryable`，UIKit 回填时完全未消费，失败时用不完整内存回填且无任何补偿。
  - ③ 无对外同步状态：业务方感知不到「同步进行中/完成/失败」，无法在失败后自行补偿。
- **修复**（本轮，2026-08）：四层配合——
  - **A 根因**：`contact-domain.ts`/`group-domain.ts` 新增只读 `getLocalCount()`（只读 `getContacts()`/`getJoinedGroupList()` 长度，不写 store 不置 loaded）；`use-contact.fetchContactCount` / `use-group.fetchJoinedGroupCount` 改用只读计数，不再抢跑锁定。
  - **B 兜底**：`chat-events.ts` `onSyncDataFinished` 回填条件放宽为「`loaded` 为 true **但列表为空**仍回填」（contact/group 两分支），任何入口抢跑锁定都无法再造成永久空列表。
  - **C 失败补偿**：`onSyncDataFinished` 检查 `payload.status`，`failed` 时记 warn（stage/retryable/message）+ 状态置 failed；conversation 且 `retryable` 时自动 `refreshSessionList()` 重试一次（contact/group 无 SDK 主动同步接口，只能等下次连接/登录自动同步）。
  - **D 对外 hook**：新增 `useSyncStatus()`（`packages/uikit-im/src/composables/use-sync-status.ts`），暴露 conversation/contact/group 三类同步阶段（idle/syncing/success/failed）+ `isSyncing`/`allFinished`，业务方可在同步完成/失败后自行补偿；内部 `setSyncStatus`/`resetSyncStatus` 已加入 aux exclude（不进 auto-imports 白名单），`resetSyncStatus` 在事件反注册时调用防跨登录残留。
- **能力边界备忘**：contact/group 的完整列表同步只能靠 SDK 登录时 `enableSyncData` 自动同步，SDK 未提供「主动重新同步 roster/群组」的公开接口（仅 conversation 有 `refreshSessionList()`）；故 contact/group 失败后的重试只能「等重连/重登自动同步」+ 业务方经 `useSyncStatus` 感知后补偿。
- **日志判据清单（复现「无法同步」时按此定位 UIKit / SDK）**：
  - `onSyncDataStart` 未出现 → SDK 未启动同步（`enableSyncData` 配置 / SDK 版本 / 服务端未开通能力）；
  - `onSyncDataFinished {status: 'success'}` 但 `XXX 同步回填 {count: 0}` → SDK 同步成功但内存为空（SDK/服务端数据问题）；
  - `onSyncDataFinished {status: 'failed'}` 且 `retryable: false`（或重试后仍 failed）→ SDK 侧同步失败（网络/权限/服务端），UIKit 已尽力；
  - `status: 'success'` 且 `回填 {count: N>0}` 但 UI 仍空 → 才需查 UIKit 展示层/业务方（回填日志会先暴露，此类已由 B 兜底杜绝）。
  - 分界结论：日志显示 `success` + `count>0` 则 UI 必有数据；count=0 或 start 未触发则属 SDK 层。
- **验证**：uikit-im `vue-tsc --noEmit` 0 错误 + `pnpm -F @easemob-community/uikit-im build`（含 aux --check）通过；新增文件 lint 干净（存量 import/no-duplicates 报错位于未改动区域，按规则未 --fix）。
- **关联 skill**：`uikit-store-composable` / `uikit-component-authoring` / `uikit-provider-config`

### [ ] D125. 微前端 OA 基座宿主兼容性：单例作用域 / 主题作用域 / window 副作用 / SDK 单例与卸载

- **背景**：4.x OA 项目提出「OA 基座 + 微前端」，IM 为核心协同能力，UIKIT 定位「未来包提供者 + IM 能力基座」。微前端与 SDK 适配（D122）是两个正交维度：D122 解决"切 4.x/5.x"，微前端解决"UIKIT 被宿主加载时的隔离/单例/生命周期"。当前 UIKIT 有几处"全局假设"在共享 document 的微前端宿主下会变成硬约束。
- **证据（代码级）**：
  1. **模块级单例**：`use-toast` / `use-notification`（顶层 `state = ref(...)`，`packages/uikit-core/src/composables/use-notification.ts:63`）、`use-quote`（顶层 `quotedMessage`，`packages/uikit-im/src/composables/use-quote.ts:21`）、`useMessageActions` 多选态、`useLocale` `currentLocale`、`useTheme` —— 多子应用/多实例并存时状态串扰。
  2. **主题作用域全局**：`packages/uikit-core/src/theme/index.css:1` 变量挂 `:root`，`:412` 暗色用 `[data-uikit-theme="dark"]` 属性选择器（非容器 class），兄弟子应用可互相污染 `--uikit-*`。
  3. **全局 window 副作用**：通知点击 `window.focus()`、键盘 `window` listener、`download` 走 `window.open`。
  4. **SDK 单例**：`ChatClient` 全局单例，子应用反复挂载/卸载 + 宿主也可能集成时存在"已初始化/配置冲突"（仓库已有 IM+chatroom 同装配置对齐案例）。
- **结论/方案**：不重写 UI，把"全局假设"变成"可作用域化/可清理"边界；推荐集成形态为**共享依赖包**（宿主与 IM 子应用共享同一份 Vue + UIKIT），非子应用内独立打包。落地时点：Phase 1 收口后、4.x OA 基座集成前做专项评估。
- **建议修法**：见 `docs/MICRO-FRONTEND-COMPATIBILITY.md`（集成形态选择 + 4 点风险清单 + 与 D122 决策 17–20 衔接 + 待确认问题）。
- **联动**：D122（SDK adapter 抽象，决策 17–20 即微前端催生的补充决策）/ D85（Electron 持久化，window.open/download 注入点同源）/ D123（生命周期对称：卸载清理事件监听）。
- **关联 skill**：`uikit-package-boundary` / `uikit-provider-config` / `uikit-styling-theming`

### [ ] D126. IM 职责边界与 OA↔UIKIT 接入契约（不做清单）

- **背景**：4.x OA 项目把 UIKIT 定位为「IM 能力基座 + 包提供者」。为避免 UIKIT 越界耦合、做无谓设计/开发，把"守好 IM 职责"落成可执行的边界清单与接入契约。
- **结论/方案**：架构五包封顶（core / sdk-contract / uikit-im / websdk5 adapter / webim4 adapter），不再新增 portal/集成/消息总线层；扩展点复用现有（`useChatPlugin`/插槽/`dataSource`→repository/adapter/`features`），不新造；定开两级接入（最小接入 + 源码直连）。
- **不做清单（守职责核心）**：① 不碰登录/认证（只接受 token）；② 不碰组织架构/用户主数据（走 `dataSource`/repository 注入）；③ 不建消息队列/缓存/权限中心；④ 不引入 Vuetify3/微前端框架/Electron 专属逻辑（只提供 D85 注入点）；⑤ 不改公开组件 API 迁就平台。
- **接入契约**：OA 底座管 token/用户数据/路由/权限；UIKIT 管拿到 token + appKey 后的一切 IM 行为（会话/消息/联系人/群/回执/通知）。
- **建议修法**：见 `docs/IM-RESPONSIBILITY-BOUNDARY.md`。
- **联动**：D122（SDK adapter 抽象）/ D125（微前端宿主兼容）/ D85（Electron 持久化注入点）。
- **关联 skill**：`uikit-package-boundary` / `uikit-provider-config` / `uikit-chat-plugin-tabs`

### [x] D127. `EmText` 排版原子组件缺失（设计 Typography 方案唯一未落地项）

- **背景**：2026-09 设计师整改意见提出 `BaseText`（`level/weight/color/ellipsis/tag` 五 props）。经评估其底层（字号/字重/行高 token、`--uikit-font-scale` 适老缩放）已全部具备，文档站 `theme#排版层级` 已有语义层级表，但层级仅停留在「文档约定」，没有组件级强制载体；单行截断 ellipsis 目前散在各组件里手写三件套。
- **建议修法**：在 `packages/uikit-core/src/components/text/` 新增 `EmText`：props 对齐设计师接口（`level` 映射语义层级 → 现有 `--uikit-font-size-*` token，**不写死 px**；`weight` 走 `--uikit-font-weight-*`；`ellipsis` 单行截断；`tag` 默认 `span`）；新增后**不全库回改**，新代码用、老代码渐进迁移；按 `uikit-component-authoring` 规范补 story 并跑 `aux:gen`。
- **修复**：已于 2026-09-03 修复。新增 `EmText`（core `components/text/text.vue` + story），`level` 对齐设计师 `Value.tokens.json` 9 档（h0/h1/h2/h3/body-lg/body/caption/small/mini）并补 `body-sm`（13px）；每档内置「字号 + 行高」配对（行高按稿值换算为 `calc(Npx × --uikit-font-scale)`），`weight`/`color` 走 `--uikit-font-weight-*` / `--uikit-text-*` token，`ellipsis` 单行截断（块级渲染），`tag` 默认 `span`；配套补 `--uikit-font-size-28` / `-34` 两档 token，`--uikit-font-family` 栈首声明 `'Inter'` / `'Noto Sans SC'`（不内置网络字体）；im 侧 barrel 同步 re-export。全库回改按「新代码用、老代码渐进迁移」执行。
- **关联 skill**：`uikit-component-authoring` / `uikit-styling-theming`

### [ ] D128. `avatar-only` 72px 折叠会话栏（设计师 mode 三形态剩余一种）

- **背景**：设计师会话列表规范含 `mode="avatar-only"`（72px 宽折叠侧边栏：只显头像列、未读挂头像角、隐藏搜索/信息区）。2026-09 已落地 `variant`（card/compact）与 `showAvatar=false`（info-only），唯独 avatar-only 未做——它是容器级布局能力（搜索栏隐藏、头像列居中、与展开态联动），不应糊在行/列表组件 props 上。
- **建议修法**：单独立项评估：作为 `ConversationList` 的布局模式或独立窄栏容器；未读角标可直接复用 `unreadPlacement="avatar"` + `EmBadge placement/bordered`。
- **关联 skill**：`uikit-component-authoring` / `uikit-cell-contract`

### [ ] D129. Badge s/m 档字号（8/10px）与设计师 12px 的偏差待设计确认

- **背景**：2026-09 Badge 六档落地时，设计师规范要求全档 caption 12px，但 s（10px 高）/ m（14px 高）档物理上塞不下 12px 字，实际用了 `--uikit-font-size-8` / `-10`（2026-09-18 字号整体降一档后代码为 `-7` / `-9`）。属务实偏差，需设计师确认：要么接受小档小字号，要么放大 s/m 档数字高度修订规格表。
- **建议修法**：设计确认后二选一——维持现状关闭本条，或按修订后规格表调整 `--uikit-badge-size` 档位值。
- **关联 skill**：`uikit-component-authoring`

### [ ] D130. compact 密度档下 16px 用户名 + 6px 行距可能偏挤

- **背景**：2026-09 会话项排版按设计规范调为「用户名 16px/600 + 预览 14px + 行 gap 6px」，在 normal 密度（64px 行高）下观感正常；但 compact 档行高 52px，两行 + 6px 间距会偏挤（当时已在变更说明中提示，未处理）。
- **建议修法**：demo 切 compact 档实际过目；若偏挤，把会话项行 gap 纳入密度变量（跟随 `--uikit-list-gap` 或新增项级变量），而非回退字号。
- **关联 skill**：`uikit-styling-theming` / `uikit-cell-contract`

### [ ] D131. 群聊会话详情抽屉改版（2026-09）遗留：发版 CHANGELOG breaking 待补录 + 三项能力入口从默认 UI 移除

- **背景**：2026-09-09 群抽屉按新设计稿整改（一级页：成员网格+假搜索框+字段行+导航行+开关+胶囊按钮；二级页：Members Search / Group Files / Group Management 新版；加减成员与字段编辑统一 modal）。遗留两项：
  1. **发版时 CHANGELOG 需记 breaking**：移除 `drawer-profile` / `drawer-announcement` / `drawer-admin-actions` / `drawer-management` 四个插槽；`drawerSlotScope.showMemberList` → `activePage`；`groupManagementDisplayMode` / `showMuteAll` / `showMuteList` / `showBlocklist` / `showAllowlist` / `showJoinRequests` props 保留声明（已标 `@deprecated`）但默认 UI 不再消费——全员禁言/禁言列表/黑名单/白名单/入群申请入口从抽屉默认 UI 移除（黑名单/禁言/白名单能力改由成员列表页 tabs 承载），`group-management-section.vue` 组件本体保留。当日后续迭代：群管理二级页已按产品要求从抽屉拿掉（`chat-info-drawer-group-management.vue` 等已删），退出/解散群聊入口落在一级页 footer 文字按钮；成员行 ⋮ 菜单默认无 icon（`menuWithIcon` prop 可开启）；聊天 header 搜索消息按钮默认隐藏（搜索归口抽屉 Message Search 行），新增 `chatConfig.header.showSearchEntry`（默认 `false`）显式开启才恢复 header 按钮，搜索总开关 `messageList.search.enabled` 语义不变。
     - **2026-09-16 追加（成员列表/搜索合并整改）**：成员列表页与成员搜索页合并为统一成员页（tabs all/admin/muted/blocked + 共享搜索框），`chat-info-drawer-member-search.vue` 删除，`ChatInfoDrawerPage` 收窄移除 `'member-search'`（breaking，需随上面条目一起进 CHANGELOG）；一级页假搜索框改为进 members 页并 autofocus 共享搜索框；抽屉内不再复用 `BlockList`/`MuteList`（两组件保留给群管理页）；`group-operation` 事件改由抽屉成员操作（mute/unmute/block/unblock）确认成功后统一补发；成员行角色/状态徽标改实底白字、⋮ 菜单容器 212px/带图标（`menuWithIcon` 默认值 false 不变）；`group.memberList.*` 与 `chat.info.*` 若干文案对齐设计稿（setAdmin/unmute/unblock/remove 等措辞全局生效，一级页宫格「−」单元格文案随之变为「从群组移除」，偏长待设计确认）。
  2. **「我的群昵称（My group alias）」能力暂缓**：设计稿有此字段行，实现链路已预研（两代 SDK 无专门 API，走群成员自定义属性 key `nickname`，contract→双 adapter→composable 路径已验证可行，约半天工作量），2026-09-09 按产品决定取消；如需恢复，照预研链路落地并在抽屉加第三个字段行（复用 `chat-info-drawer-field-edit-modal.vue`）。
- **建议修法**：发版时补 CHANGELOG 条目；群别名按上述链路实施。
- **关联 skill**：`uikit-contact-group-capabilities` / `uikit-sdk-adapter-architecture`

### [ ] D134. `filled/pin.svg` 设计源与 icons-v2 现行版本不一致

- **现象**：2026-09-14 将 `filled/circle/checked` / `filled/circle/xmark` 两个面性图标经 `prepare-icons-v2.mjs`（`面性/icon/filled → packages/uikit-core/src/assets/icons-v2/filled`）正式生成进 icons-v2 时，全量 regenerate 会把 `filled/pin.svg` 的 path 改写为设计源版本（定位柱尖端坐标不同：源版 `16.8359/18H` vs 现行 `17.8359/19H`），其余 8 个面性图标 regenerate 后与现行完全一致。已将 `icons-v2/filled/pin.svg` 恢复为现行版本，未跟随设计源。当日起根目录设计源暂存目录（`线性/`、`面性/`、`icon/`）已删除，icons-v2 为唯一在库版本。
- **建议修法**：与设计师确认 pin 图标准绳；若设计源新版为准，请设计师重新提供素材后跑 `prepare-icons-v2` 规范化覆盖。
- **关联 skill**：`uikit-release-build`

### [ ] D98（已归档，见「已修复」区）

### [ ] D135. 好友申请/群邀请「通过、拒绝」事件未从容器向上透传，业务只能整槽接管 `#notice`

- **现象**：`EmContactNoticeList` 已声明并触发 `accept` / `decline` 事件（`modules/contact/contact-notice-list.vue`），但 `EmContactContainer`（`containers/contact-container/contact-container.vue`）与 `EmAddressBookContainer` 默认渲染处只写 `<ContactNoticeList v-if="!$slots.notice" />`，未绑定也未 re-emit。业务方想感知「谁被通过了」（如通过后跳入单聊）只能整体接管 `#notice` 插槽重渲染列表，接入成本高。对外 demo（easemob-demo-vue3 通讯录页）2026-09-18 即以 `#notice` 插槽 + `@accept` 实现「好友申请通过后直接进入会话」，属绕过而非正路。
- **建议修法**：两容器给默认渲染的 `ContactNoticeList` 绑定 `@accept` / `@decline` 并以 kebab-case 事件 re-emit（如 `notice-accept` / `notice-decline`），纯增量向后兼容；默认行为（置灰/移除）不变，是否跳转会话由业务决定。
- **关联 skill**：`uikit-component-authoring` / `uikit-contact-group-capabilities`

### [ ] D136. `sendReadAckForMessage` 死导出：已读回执 UI 契约面冗余

- **现象**：`use-chat.ts` 导出的 `sendReadAckForMessage`（调 `domains.message.markRead`）在 uikit-im 全仓无调用方；契约 `SdkMessageDomain.markMessagesRead`（`packages/uikit-sdk-contract/src/domains.ts`）同样无 UI 层调用。已读回执实际链路在 adapter 事件层：websdk5 `chat-events.ts` 的 `queueMessageReadReceipt`（microtask 合并 50 条/批调 `sendMessageReadReceipts`）+ 进会话补发 `sendPendingReadReceipts`（conversation-domain enter hook），功能无断档，属冗余代码面。
- **建议修法**：评估后删除 `sendReadAckForMessage` 导出（或降级为不导出的内部辅助）；契约 `markRead` / `markMessagesRead` 保留（adapter 事件层内部消费）。删除时注意 use-chat 的公开导出面对外可见性（dist 类型），属潜在 breaking，需 changelog 说明。
- **关联 skill**：`uikit-chat-interactions` / `uikit-sdk-adapter-architecture`

### [ ] D137. 消息搜索绕过 domains 直调 SDK，webim4 下静默降级

- **现象**：`packages/uikit-im/src/composables/use-message-search.ts` 直接 `sdkClient.chatManager?.searchMessages(...)`，未经 domain 契约。webim4 adapter（4.x SDK 无 `searchMessages` API）下靠可选链静默降级为搜索不可用，且无日志无提示。读路径无状态断档，但违反「UI 只经 domains」分层约定，与 D122 adapter 抽象方向相悖。
- **建议修法**：把消息搜索收进 `SdkMessageDomain` 契约（如 `searchMessages(keyword, options)`），双 adapter 实现：websdk5 透传 `chatManager.searchMessages`；webim4 明确抛不支持错误（或经 capabilities 声明降级），UI 层按 capabilities 隐藏搜索入口。
- **关联 skill**：`uikit-sdk-adapter-architecture` / `uikit-chat-interactions`

- [ ] **D139. `enableReadReceipt` 全局开关仅在 websdk5 adapter 落地发送侧拦截，webim4 未实现**
  - **现象**：`UIKitFeatures.enableReadReceipt`（contract 1.3.1 / core 2.8.6 / websdk5 1.3.3 / uikit-im 3.7.8，2026-09-21）关闭后，websdk5 不再发送消息级已读回执（实时 `queueMessageReadReceipt` + 进入会话补发 `sendPendingReadReceipts`），UIKit 也不渲染任何已读未读状态指示（SENT / DELIVERED / READ 图标、群已读数）；但 webim4 adapter 两条发送路径均无门控，webim4 接入方设置 `enableReadReceipt: false` 只会隐藏 UI 已读状态，回执仍会发出。
  - **证据**：`packages/uikit-sdk-websdk5/src/event/chat-events.ts`（onMessage 回执分支有 `features?.enableReadReceipt !== false` 守卫）、`packages/uikit-sdk-websdk5/src/adapter.ts`（sendPendingReadReceipts 钩子守卫）；`packages/uikit-sdk-webim4/src` 对应路径无守卫。
  - **建议修法**：webim4 对齐 websdk5：chat-events onMessage 回执分支 + 补发钩子各加 `enableReadReceipt !== false` 守卫（默认值 true 行为零变化）。
  - **关联 skill**：`uikit-sdk-adapter-architecture`

- [ ] **D140. `conversation-item.story.vue` 缺 `<UIKitProvider>` 包裹，histoire 全部变体渲染崩溃**
  - **现象**：`conversation-item.vue` setup 中调用 `useUIKit()`（取 `features`/`theme`），而 `conversation-item.story.vue` 未用 `<UIKitProvider>` 包裹，sandbox 抛 `useUIKit() must be used within <UIKitProvider>`，10 个变体全部停在 Loading。同类依赖 `useUIKit`/`usePresence` 等注入的模块 story（如 `conversation-list.story.vue`）大概率同样崩溃（2026-09-21 排查会话列表行尾徽标对齐时发现）。
  - **建议修法**：story 侧统一包一层 `<UIKitProvider :auto-init="false">`（或在其 histoire-setup 提供 app 级 stub context），让模块级 story 不依赖真实 SDK 连接即可渲染。
  - **关联 skill**：`uikit-component-authoring` / `uikit-demo-development`

- [ ] **D141. 文档站在线代码演练场（VuePlayground）暂时整体下线，待效果达标后恢复**
  - **背景**：在线代码演练场（`@vue/repl`，页面内编辑 SFC 实时预览）上线后效果不佳（iframe 内偶发 `Failed to resolve module specifier` 报错白屏等），为保本次发布顺利，2026-09-22 起暂时全部去除，后续评估恢复。
  - **已移除**：10 个页面（guide/theme + components 下 button/cell/badge/avatar/input/conversation-container/chat-container/group-container/message-list）的「在线代码演练场」小节与 script 引入；`VuePlayground.vue` 全局组件注册与组件本体；`.vitepress/components/playground-files/theme.ts`；各页 `demo/playground/template.ts` 与 chat-container/group-container 的 `mock.ts`；`public/playground.html`；`public/vendor/` 全部产物；`scripts/sync-vendor.mjs` 与 package.json 的 `sync:vendor` script；`@vue/repl` 依赖（lockfile 已同步）。
  - **保留未动**：`<demo>` 块本地渲染的交互演示（message-list「单条气泡能力演练场」`demo/playground/bubble.vue` 及其依赖的同目录 `mock.ts`、theme「主题 token 演练场 / 动效可视化面板」）；`conversation-container/demo/mock-conversations.ts`（原 playground/mock.ts 改名，theme-playground.vue 复用）；changelog 历史记录中的演练场条目（历史事实不动）。
  - **恢复路径**：git 历史恢复上述文件 + 重加 `@vue/repl` 依赖 + 恢复 `sync:vendor` 前置；恢复前需先解决模块解析失败问题（import map 覆盖完整性 / vendor 产物同步时机），并升级各演练场 localStorage key 版本号（`<id>:v1`→`v2`）防旧缓存污染。skill `uikit-docs-authoring` §2 已加状态注记。
  - **关联 skill**：`uikit-docs-authoring`

---

## 已修复（归档）

- [x] **D142. H5 下钻容器全屏接管口径（模式 A：组件全屏接管）**
  - 已于 2026-09-28 修复并确立口径。
  - **现象**：H5 下 UIKit 的下钻子页（典型：聊天页打开会话信息抽屉「好友信息/群信息」）只满铺聊天容器（`position: absolute`），宿主 App 自身页面 header 仍可见，出现双层 header（宿主返回键 + 组件返回键）。
  - **口径**：移动端（`useViewport().isMobile`，768px）下钻子页一律整页接管——`position: fixed; inset: 0`、高度 `100vh`/`100dvh` 双声明、header 叠加 `safe-top`、z-index 1000（与 multi-select-bar 同档，高于宿主页面、低于 Popup 全局分配器基线 2000，保证层内打开的 Modal/Popup 仍在上层）；返回键语义归组件自身（点「<」只关闭该层）；PC 端零影响（fullscreen 在 PC 仍为容器内满铺）。
  - **落地**：修复收敛在共享壳 `chat-drawer.vue`（`fullscreen && isMobile` → 壳升 `.chat-drawer--fixed`），覆盖 `chat-info-drawer`（chat.vue 已传 `:fullscreen="isMobileView"`，零改动获益）与 `group-management-section` 二级抽屉（补传 `:fullscreen="isMobile"` + header safe-top padding）；未发明第二套全屏方案（与 EmPopup `fullscreen` / EmModal `mobileFullscreen` 档位同语义、按组件形态各自实现）。
  - **范围说明**：`message-search-modal` 等 EmPopup/EmModal 类弹层本就 teleport 到 body（fixed 全屏遮罩），不存在双层 header，不在本条范围；bottom sheet 类（操作菜单/选人弹窗）同理不在范围。
  - **关联 skill**：`uikit-h5-adaptation`

- [x] **D138. 好友列表搜索/字母分组不识别 userInfo 昵称（中文昵称搜不到、分组错位）**
  - 已于 2026-09-20 修复。
  - 根因：列表项展示名口径 `remark || userInfo昵称 || name || userId`，而搜索（`use-contact-filter`）与分组/排序（`use-contact-group` / `use-contact-sort`）只消费 `remark || name`；SDK5 好友列表只有 userId、昵称异步拉取在 userInfo store，按显示的中文昵称搜索永远落空。
  - 改动：新增 `packages/uikit-im/src/composables/contact-display.ts`（`resolveContactDisplayName(contact, nickname)`，备注 > userInfo 昵称 > name，纯函数）；三个 composable 改经 `useUserInfoStore` 消费同一口径（响应式，昵称回填自动重算）；`contact-list.vue` 增加可见联系人昵称批量预取（`domains.userInfo.fetchUserInfos`，含 loading/failed 去重）。
  - 验证：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit`（0 错误）+ `pnpm -F @easemob-community/uikit-im build`（顺带重建 `@easemob-community/uikit-sdk-contract` 消除其 dist 类型陈旧导致的存量 `unread` 报错）均通过；demo 实机回归：中文昵称「李四」可搜到、userId（wyq6）搜索无回归、拼音（lisi）/ 首字母（ls）命中、李四正确归入 L 组。
  - 关联 skill：`uikit-contact-group-capabilities` / `uikit-user-attribute-extraction`

- [x] **D132. 双 adapter `GroupDomain` 未实现契约 `SdkGroupDomain.fetchMyGroupAlias/updateMyGroupAlias`，两 adapter 包构建被类型检查阻断**
  - 已于 2026-09-11 核销：按「暂缓则在 contract 去掉声明」路径修复——群别名能力 2026-09-09 按产品决定暂缓（见 D131），契约中的 `fetchMyGroupAlias` / `updateMyGroupAlias` 声明已移除（该声明系预研期工作区临时加入，未进入任何 commit 历史，全仓已 grep 无残留）。
  - 验证：`pnpm -F @easemob-community/uikit-sdk-websdk5 build` 与 `pnpm -F @easemob-community/uikit-sdk-webim4 build`（含 `vue-tsc --emitDeclarationOnly`）均通过，两包 `vue-tsc --noEmit` 0 错误，TS2416 漂移消除。
  - 后续若恢复群别名能力：按 D131 预研链路（群成员自定义属性 key `nickname`，contract→双 adapter→composable）补齐契约声明与双 adapter 实现。

- [x] **D98. `use-user-info` / `use-own-user-info` 依赖场景 contact store，进 core 前需解耦**
  - 已于 2026-08-15 按方向①修复（P1 收尾清理项）。
  - 改动：core 新增 `composables/use-user-info.ts` / `use-own-user-info.ts`（注入 `useCoreUIKit()`，优先级「资料昵称/头像 > 用户 ID」，无 contact 耦合），core 桶显式导出、aux 白名单重生成（19 个 hook）；uikit-im 两文件改为薄包装——组合 core 版 + 叠加 `stores.contact` 备注/头像兜底，对外签名与优先级「备注 > 资料昵称 > 用户 ID」不变。
  - 验证：core/uikit-im vue-tsc + build、demo typecheck、changelog:check 全绿。

- [x] **D1. 移除未使用的 UnoCSS（含 demo 侧）**
  - 已于 <待填 commit> 修复。
  - 改动：删除 `packages/uikit-im/uno.config.ts`、`apps/demo/uno.config.ts`；从 `packages/uikit-im/package.json`、`apps/demo/package.json` 移除 `unocss` 及 `@unocss/*` 依赖；从 `packages/uikit-im/histoire.config.ts`、`apps/demo/vite.config.ts`、`packages/uikit-im/src/histoire-setup.ts` 移除 UnoCSS 插件/import。
  - 验证：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + `cd apps/demo && pnpm exec vue-tsc --noEmit` 均通过；产物 `dist/easemob-uikit-im.js` 不再包含 UnoCSS。

- [x] **D2. 修正库构建 external，把 `im-sdk-web` 改为 `easemob-websdk`**
  - 已于此前提交修复。
  - 改动：`packages/uikit-im/vite.config.ts` 的 `rollupOptions.external` 与 `output.globals` 中 `im-sdk-web` → `easemob-websdk`。
  - 验证：构建产物 `dist/easemob-uikit-im.js` 以 `import { ChatClient as H2, ... } from "easemob-websdk"` 引入 SDK；UMD 产物以 `require("easemob-websdk")` 引入；SDK 不再内联到 UIKit 包中。

- [x] **D8. 统一长按实现并修复 H5 长按与滚动冲突**
  - 已于 2026-07 H5 适配专项修复。
  - 改动：`composables/use-long-press.ts` 改用 vueuse `onLongPress`，增加 touchmove 阈值与长按时 `document.body.style.overflow='hidden'` 滚动抑制；`modules/conversation/conversation-item.vue`、`modules/chat/message-item/message-interactive.vue` 统一改用 `useLongPress`。
  - 验证：类型检查 + 构建 + demo 类型检查通过。

- [x] **H5 适配核心能力落地（2026-07 专项）**
  - 已于 `04e07ca` 修复。
  - 改动：
    - 新增 `packages/uikit-im/src/composables/use-h5-adaptation.ts`，集中管理 viewport/安全区/键盘高度/下拉刷新/字号缩放预留；
    - `theme/index.css` 新增 `--uikit-safe-*` 与 `--uikit-font-scale`；
    - `use-uikit.ts` 的 `UIKitContext` 注入 `h5` 单一实例；`use-viewport.ts` 优先从 context 读取；
    - `uikit-provider.vue` 新增 `h5?: H5AdaptationConfig` prop，`safeArea=false` 时覆写 CSS 变量为 `0px`；
    - 安全区接入：`chat-container`、`chat` header、`address-book-container` header/footer、`popup` bottom、`scroll-to-top`、`message-input` emoji sheet、`conversation-list` header/footer；
    - 键盘适配：`chat.vue` 读取 `h5.keyboardHeight` 传给 `MessageInput`，输入框 focus 触发 `message-list.scrollToBottom()`；
    - 动画修复：`message-input` emoji sheet 改用 `uikit-slide-up` Vue Transition，多处硬编码 `0.15s/0.2s` transition 改接 `--uikit-anim-*`；
    - 导出更新：`composables/index.ts`、`auto-imports.ts` 加入 `useH5Adaptation`。
  - 验证：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + `cd apps/demo && pnpm exec vue-tsc --noEmit` 均通过。

- [x] **H5 专用微信式输入区组件（h5-input）落地 + 键盘适配三件套**
  - 已于 2026-07-28 修复。
  - 改动：
    - 新建 `modules/chat/h5-input/h5-input.vue`：auto-grow textarea（font-size 16px，规避 iOS focus 自动缩放）、按住说话上滑取消、表情/更多面板与键盘三者互斥、面板高度对齐键盘高度；
    - `modules/chat/message-input/index.vue` 移动端接线 H5Input，卡片样式从输入组件剥离；
    - `composables/use-keyboard.ts`：键盘高度公式补 `visualViewport.offsetTop`、无 `visualViewport` 时降级 `window.innerHeight` resize 差值、补 focusout 处理（对应 D48）；
    - `containers/chat-container/chat-container.vue` 键盘弹起态去掉 safe-bottom 叠加（对应 D49）；
    - `modules/chat/chat.vue` watch `keyboardHeight` 变化后二次 `scrollToBottom()`（对应 D50）。

- [x] **D94. Domain/Store 层缺少网络请求去重与结果缓存，导致切换会话时重复拉取群详情/公告/管理员**
  - 已于 2026-08-07 修复。
  - 现象：
    - `MessageDomain.markMessagesRead` 未分批，离线消息超过 50 条时触发 SDK `ValidationError`；
    - `sdk/event/chat-events.ts` 的 `patchConversationNames` 无请求缓存，SDK 定时同步会话列表时反复批量拉取群详情；空群名 fallback 到 groupId 导致无限补全循环；
    - `message-interactive.vue` 每个消息气泡独立维护 `triedFetchRole`，进入群聊时 N 个气泡并发请求同一群详情；
    - `GroupDomain.fetchGroupInfo` / `syncGroupAdmins` / `fetchGroupAnnouncement` 只有业务层去重，缺少 Promise 级去重与结果缓存；
    - `store/group.ts` 的 `getGroupAnnouncement` 用 `|| ''` 兜底，无法区分"未获取"与"已获取但为空"，空公告每次切换会话都重复请求；
    - `syncGroupAdmins` 每次 `fetchGroupMembers` 首屏都重新请求管理员列表。
  - 改动：
    - `MessageDomain.markMessagesRead` 按 SDK 限制 50 条分批发送已读回执；
    - `chat-events.ts` 增加 `fetchedGroupNameIds` 缓存与 `resetChatEventState()`，空群名不再写入 conversation.name；
    - `GroupDomain` 增加 `pendingGroupInfoRequests` / `pendingGroupAdminRequests` / `pendingGroupAnnouncementRequests` 三套 Promise 去重；
    - `store/group.ts` 增加 `groupAdminSyncedIds` 标记，已同步管理员的群不再重复拉取；`getGroupAnnouncement` 返回 `string | undefined`；
    - `modules/chat/chat.vue` 预拉公告条件改为 `announcement === undefined`。
  - 验证：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + `cd apps/demo && pnpm exec vue-tsc --noEmit` 均通过。
  - 关联 skill：`uikit-store-composable` / `uikit-component-authoring` / `uikit-sdk-adapter-architecture`。

- [x] **D121. `@easemob-community/uikit-im/theme` 只内联 core 变量表、缺 core 组件样式，外部消费者 core 组件（Avatar/Icon/Popup 等）全失样式**
  - 已于 2026-08-25 修复（本次）。
  - 现象：把 `@easemob-community/uikit-im` 以 tgz 引入独立 Vue3 工程并只 `import '@easemob-community/uikit-im/theme'` 后，出现：① Avatar 完全失去样式能力、无法展示有效头像；② 右键会话列表的菜单弹层直接飞到屏幕左侧；③ 右键消息气泡的菜单同理飞到左侧。而 uikit 内 docs/demo 源码直连（apps/demo vite alias → src）无此问题。
  - 根因：`@easemob-community/uikit-core` 是 im 的**外置依赖**，其原子组件（Avatar/Icon/Popup/IconButton/Button…）的 scoped 样式只存在于 core 自己的 `dist/theme/index.css`（`cssCodeSplit:false` 把 core 全部组件样式抽进该文件）。而 `packages/uikit-im/vite.config.ts` 的 alias 把 `@easemob-community/uikit-core/theme` 指向 core 的 **src** `src/theme/index.css`（仅 `:root` 变量表，无组件 scoped 样式），于是 im 构建把该 @import 内联成"只有变量"的产物——`@easemob-community/uikit-im/theme` 丢失 core 组件样式。demo/docs 源码直连因为会直接编译 core 的 `.vue` SFC（demo 把 `@easemob-community/uikit-core` alias 到 src），core 组件样式由 demo 的 Vite 注入，所以 demo 正常、tgz 消费者异常。核心迁移设计（CORE-MIGRATION-CHECKLIST ⑤）假设"外部消费者走 package exports → core dist"，但被 im 构建的 @import 内联行为破坏，属设计意图与实际产物不一致。
  - 证据：对比 `packages/uikit-im/dist/theme/index.css`（仅 149KB，无 `.uikit-avatar[data-v-*]` / `.uikit-popup[data-v-*]`）与 `packages/uikit-core/dist/theme/index.css`（65.8KB，含上述组件 scoped 样式）；`conversation-item.vue` L403 / `message-bubble-wrapper.vue` 的右键菜单均经 `EmPopup`（core）锚定，而 popup 的 `position:fixed` scoped 规则缺失导致菜单飞到左上。
  - 建议修法：im 构建的 theme @import 指向 core 的 **dist** `dist/theme/index.css`（变量 + core 组件 scoped 样式一起内联），使 `@easemob-community/uikit-im/theme` 对外自包含；历史（histoire 预览）仍指向 core src（直接编译 SFC）。
  - 修复：`packages/uikit-im/vite.config.ts` 的 `@easemob-community/uikit-core/theme` alias 由 `../uikit-core/src/theme/index.css` 改为 `../uikit-core/dist/theme/index.css`；同步更新 `src/theme/index.css` 注释说明"内联 core dist（变量+组件样式）"与新构建顺序要求（core 先构建，`pnpm -r build` 按拓扑序自动满足）。重建后 `dist/theme/index.css` 由 149KB 增至 201KB，已确认内联 `.uikit-avatar` / `.uikit-popup` / `.uikit-icon-button` 等 core 组件 scoped 样式；重新 `pnpm pack` 生成的 tgz 已替换进复现工程并 `pnpm install`，`node_modules/@easemob-community/uikit-im/dist/theme/index.css` 现含 core 组件样式（`uikit-avatar[data-v-c6ed0614]`、`uikit-popup[data-v-45fed6cb]`）。
  - 验证：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit`（0 错误）+ `pnpm -F @easemob-community/uikit-im build`（成功）+ `cd apps/demo && pnpm exec vue-tsc --noEmit`（0 错误）均通过。
  - 关联 skill：`uikit-release-build` / `uikit-styling-theming` / `uikit-chat-interactions`。

- [x] **D135. 单群聊对外能力文档覆盖缺口走查与补齐（2026-09-15 全量盘点 + 当日修复完毕）**
  - 进度（2026-09-15 当日已补大部分，`cd apps/docs && pnpm build` 通过）：
    - 已修：theme.md `setHoverStyle` 过期错误（顺带修 business 预设 hover 列与 4 个 hover token）；chat-container.md 幽灵抽屉插槽（表收敛为源码实际 6 个 outlet + 2.2.0 合并说明，顺带修 footer 默认内容描述、补 ChatInfoDrawerSlotScope 缺失字段）；gen-api-docs.mjs JSDoc「@我」截断缺陷（非标准 tag 一律拼回，6 处说明恢复完整；gen:api 44/44）。
    - 已补指南：quickstart 全局注册补 `import '@easemob-community/uikit-im/websdk5'`；advanced 新增「SDK 适配器」章 + 3.0 迁移段；provider.md 补 adapter 注入 / repositories / capabilities 三小节；stores.md 补 useSyncStatus / setOptions(maxCachedConversations) / kicked·kickCode；conversation-container.md 状态横幅补被踢分支（含 206/214/216 差异化文案）；design-tokens.md 补 file-icon 9 token + badge-bg。
    - 已补组件页：新建 group-management.md（群管理整组：EmGroupManagementSection + 5 接管插槽 + 5 管理子组件 + GroupAnnouncement + GroupMemberList + GroupDetail）、block-list.md（黑名单整组 + ContactListContainer + 容器级黑名单配置）、text/checkbox/copyable-text.md（含真实 demo，进 gen 白名单）；既有页补节：chat-container（ChatInfoDrawer 独立 props 表 + GroupReadReceiptModal + InviteMemberModal）、user-card/group-card（弹窗形态）、modal（ContactTransferModal）、presence-selector（Modal/Popup 变体）、contact-container（ContactDetail / ContactNoticeList persist）、address-book-container（黑名单 props/事件/方法）。sidebar 已登记 5 个新页（基础 13 / 业务模块 10）。
    - 走查中发现的额外事实已按实际口径写入文档：ChatInfoDrawer 默认 UI 已无拉黑入口（block-changed 仅事件声明）；drawer-footer 为单群一致的「清空聊天记录 + 删除会话」；GroupManagement 部分管理子组件 emits 实际回传 `{ userId }` 而非声明的 `UiGroupMember`。
    - 顺带收敛：gen:api 重跑补齐 button/icon-button/input/modal 四张表的源码先行陈旧漂移。
  - 收尾（2026-09-15 当晚完成，`pnpm build` 通过）：
    - `sdkConfig.persistence` 指南已补：advanced.md「SDK 适配器」章新增「旁路持久化（sdkConfig.persistence）」小节（两域七钩子签名 + 触发时机表 + Electron/SQLite 示意接入 + 与 repositories 的读写边界），provider.md 互链；触发时机按双 adapter 实际行为写（如发送成功走 saveMessage 不走 updateMessageStatus、注入 repositories 后漫游不 write-back），类型从 `@easemob-community/uikit-sdk-contract` 导入；
    - 模块组件 API 表已转 gen 自动生成：白名单新增 25 项（components +4 / modules +18 / containers +3），gen:api 68/68 0 warn，24 个新产物，既有产物零漂移；group-management / block-list / chat-container（ChatInfoDrawer·InviteMemberModal·GroupReadReceiptModal）/ user-card / group-card / modal / presence-selector / contact-container（detail·notice-list 段）/ address-book-container 的手写表换为 `@include`，手写核实的语义注记（如「实际回传 { userId }」、deprecated 分组、默认 UI 已移除拉黑入口）保留为 prose；EmContactContainer 聚合容器因成员无 JSDoc + 废弃别名依赖 @deprecated 语义，评估后保留手写；
    - 顺带更新 `.agent/skills/uikit-docs-authoring/SKILL.md` §6 已知漂移（组件计数 基础 15 / 业务模块 10、contact-container「尚未实现」过时描述）。
  - 原始缺口清单（走查记录，供回溯）：
    - 背景：按 CHANGELOG 版本段 + 源码公开出口双路走查「已发布但 apps/docs 未覆盖」的单群聊能力，以下为确认缺口（均已 grep/read 核实）：
    - **接入指南类（优先级最高）**：
      - 3.0 adapter 架构对外接入未写进指南：子路径入口 `import '@easemob-community/uikit-im/websdk5'`（4.x 用 `/webim4`）、Provider `adapter` prop 注入模式、`sdkConfig.repositories`、`useUIKit().capabilities`、`getUIKitAdapter()`；quickstart.md 全局注册示例缺子路径 import；advanced.md 迁移指南停留在旧三条；
      - `guide/theme.md:312` `setHoverStyle('lift') // 'none' | 'light' | 'lift'` 与源码 `HoverStyle = 'default' | 'rounded' | 'square'`（core store/theme.ts:9）完全对不上，过期错误文档。
    - **组件页缺失（有独立配置面，无页无 API 表）**：`EmText` / `EmCheckbox` / `EmCopyableText`（core 原子）；`EmGroupMemberList`（allowChat 等）/ `EmGroupDetail` / `EmGroupManagementSection`（含 #mute-list/#block-list/#allow-list/#shared-files/#join-requests 五个接管插槽与 `GroupManagementSectionSlotScope`）/ `EmGroupAnnouncement` / `EmGroupMuteList` / `EmGroupBlocklist` / `EmGroupAllowlist` / `EmGroupSharedFileList` / `EmGroupJoinRequestList`（群管理五子页整组）；`EmContactDetail` / `EmContactNoticeList`（persist prop）/ `EmBlockList` / `EmBlockListAddModal` / `EmContactTransferModal`；`EmInviteMemberModal`；`EmPresenceSelectorModal`（+ Popup 变体）；`EmChatInfoDrawer` 组件本体 props（20+ 项）；`EmUserCardModal` / `EmGroupCardModal` 弹窗形态；`EmGroupReadReceiptModal`；容器 `EmContactListContainer` / `EmBlockListContainer`。黑名单系（2.4/2.5）`showBlocklist`/`blocklistLabel`/`goBlocklist()`/`block-changed` 等在 contact-container.md / address-book-container.md 也无记载。
    - **指南/状态类**：`useSyncStatus()`（2.8.6）未进 stores.md / advanced.md 组合式清单；`MessageStoreOptions.maxCachedConversations`（3.1.0）stores.md 未写；被踢下线 `kicked`/`kickCode`（core 2.4）未进 stores.md，`conversation-container.md` 状态横幅节无被踢分支；`--uikit-file-icon-*` 9 个 token（core 2.6）与 `--uikit-badge-bg`（core 2.3）未进 design-tokens.md；`sdkConfig.persistence`（Electron 持久化钩子）无指南。
    - **文档与源码不符（反向漂移，需先对齐实现对错边）**：chat-container.md:223-232 手写抽屉插槽表列了 `drawer-profile` / `drawer-announcement` / `drawer-admin-actions` / `drawer-management` 4 个源码不存在的插槽（chat-info-drawer.vue 实际仅 6 个 outlet：drawer-header/members/settings/actions/member-detail/footer；CHANGELOG 2.2.0 还声称 drawer-remark，亦不存在）；gen 脚本 JSDoc 解析把「@我」误判为 tag 导致 enableAtMe / enableMentionHighlight / locateOnMentionClick / at-me-click 等说明被截断（gen/uikit-provider.md:24、gen/chat-container.md:258/260/267、gen/conversation-container.md:39）。
    - 修复路径建议：先修 theme.md 错误与 chat-container.md 幽灵插槽（低成本高收益）；接入指南（3.0 adapter）补 quickstart/advanced/provider；组件页按「容器页补节 vs 独立页 + gen 白名单」逐个评估；gen 脚本 JSDoc 截断问题在 gen-api-docs.mjs 侧修。

- [x] **D143. SDK 5.1.2 自定义登录超时未透传（`login` 的 `timeoutMs`，默认 30s）**
  - 已于 2026-10-09 修复（uikit-sdk-contract 1.4.0 / uikit-sdk-websdk5 1.5.0 / uikit-core 2.11.0 / uikit-im 3.11.0）。
  - 背景：easemob-websdk 5.1.2 登录支持自定义超时（`login({ userId, token, timeoutMs })`，见 `types/chat-client.d.ts` LoginParams:148）。
  - 修复：契约 `SdkConfig` 新增可选 `loginTimeoutMs`；core `normalizeInitConfig` 纳入标准字段；websdk5 adapter init 记账、login 透传 `timeoutMs`（`UIKitClient.login` 加第三参）；webim4（4.x 无等价参数）按契约文档忽略。

- [x] **D144. SDK 5.1 App ID 初始化的契约层支持**
  - 已于 2026-10-09 修复（uikit-sdk-contract 1.4.0 / uikit-sdk-websdk5 1.5.0 / uikit-sdk-webim4 1.4.0 / uikit-core 2.11.0 / uikit-im 3.11.0 / uikit-chatroom 2.2.0）。
  - 背景：SDK 5.1 起 `InitConfig` 为 `appKey / appId` 二选一联合（App ID 模式经 DNSConfig 解析 AppKey，不能配固定 serverUrls）。
  - 修复：`SdkConfig.appKey` 放宽为与 `appId` 二选一（类型双可选、adapter 运行时校验缺失即抛错）；core `normalizeInitConfig` / auto-init 判定 / `setAppKey` 记账兼容 appId；websdk5 init 按 `appKey → appId` 选择身份分支并剥离透传槽身份字段；webim4 仅传 appId 时明确报错；`UIKitProvider` 新增 `appId` prop，im/chatroom Provider auto-init 判定同步放宽。

- [x] **D145. webim4 侧 4.24.3 群事件 `userId` 字段未消费**
  - 已于 2026-10-09 修复（uikit-sdk-webim4 1.4.0）。
  - 背景：easemob-websdk 4.24.3 群事件（removeAdmin/changeOwner/unblockMember/removeMember/inviteToJoin）payload 新增 `userId` 标识目标用户。
  - 修复（`packages/uikit-sdk-webim4/src/event/group-events.ts`）：`changeOwner` 优先用 `payload.userId` 定位新群主（旧包回落 pending 标记/本地启发式）；`removeMember` 按 userId 区分自己被移出（移除群+删会话+清消息）与其他成员被移出（仅减成员数+通知）；`removeAdmin` 角色更新在 4.24.3 下生效；`unblockMember` 日志补 userId。事件写注入 stores，无需契约 events 变更。

- [x] **D146. `pnpm sdk:up` 根脚本不递归 workspace，且 `pnpm up -r` 会改写子包声明**
  - 已于 2026-10-09 修复。
  - 现象（2026-10-09 实测）：根 `sdk:up` = `pnpm up easemob-websdk` 只作用于根 package.json（根无此依赖，输出 Already up to date，实际未升级）；改用 `pnpm up -r easemob-websdk` 能升级到 range 内最新，但会把各子包/应用的 `easemob-websdk: ^5.0.0` 声明改写成 `^5.1.2`（`--lockfile-only` 同样改写），违反「声明恒为 ^5.0.0」约定，需手工还原 5 处。
  - 修复：`scripts/switch-sdk.mjs` 新增 `up` 子命令——快照所有 workspace manifest 的 SDK 声明 → `pnpm up -r easemob-websdk` → 按原文恢复被改写的声明行 → `pnpm install`；根 `sdk:up` 脚本改为 `node scripts/switch-sdk.mjs up`。已实测：声明保持 `^5.0.0`，lockfile 解析 5.1.2。

- [x] **D147. ImageViewer 缺少明确退出入口，触屏场景难以关闭大图**
  - 已于 2026-10-27 修复。
  - 根因：组件仅支持遮罩点击与 ESC 关闭，没有可见关闭按钮；图片自身阻止点击冒泡，触屏用户缺少明确出口。
  - 修复：右上角新增带可访问名称的 44×44px 关闭按钮，复用既有 `close()` 与 `button.close` 文案，支持焦点态及顶部安全区；公开 props/emits 与遮罩配置语义不变。
  - 验证：新增 `image-viewer.test.ts`，先因关闭按钮不存在失败，再验证点击后 `show=false`、`close` 触发且浮层移除。


- [x] **D159. iOS 下 EmPopup 动态遮罩无法点击关闭**
  - 已于 2026-11-30 修复。
  - 现象：iOS Safari、微信、企微中，经「@我 → 群成员 → 联系人详情」打开底部名片后，点击遮罩无法关闭；Android 正常。
  - 根因：遮罩关闭仅依赖 VueUse `onClickOutside` 的 window `click` 委托。其 iOS workaround 只给首次执行时已有的 `body.children` 补监听，而 Popup 遮罩是后续 Teleport 动态挂载的普通 div，未被覆盖，导致全局 click 不触发。
  - 修复：`packages/uikit-core/src/components/popup/popup.vue` 改为有遮罩时由 overlay 自身 `@click` 发出一次 `update:show(false)` + `close`；无遮罩弹层继续走 `onClickOutside`，两条路径互斥避免双发。
  - 验证：新增 `components/popup/__tests__/popup.test.ts`，先验证 iOS 委托失效场景无法关闭，再确认修复后 iOS/常规路径均只关闭一次；core 与 im 类型检查、构建及 demo 构建通过，移动视口实测联系人详情遮罩可关闭。
  - 关联 skill：`uikit-h5-adaptation` / `uikit-component-authoring`。


### [x] D161. 当前会话未读不累加：SDK 当前会话与 UIKit store 漂移

- **现象**：进入会话清零后返回列表，或页面隐藏期间收到新消息，会话未读不累加；登录前写入当前会话、注入模式重登也可能让 SDK 浏览态与 store 漂移。
- **根因**：websdk5 对 SDK 当前浏览会话的在线消息抑制本地未读，且页面切换不会自动 reset；UIKit 原先只有显式 select/leave 同步 SDK，裸写 store、登录前写入、注入模式重登和页面隐藏均可能漂移。`ConversationDomain.leave()` 同时清 store，不能用于临时隐藏。
- **修复**：Provider 安装 store→SDK reconciler；readiness 统一为 adapter 已初始化且已登录，ready 失效后使去重记账失效；契约新增可选 `clearCurrent()`（只清 SDK），页面隐藏时清 SDK 浏览态、恢复可见后重新 enter 并直接 markRead，避免 channel ack 节流漏清；通知进入会话后复用同步记账，避免重复 enter。路由卸载 Chat 但保留 store ID 的宿主形态不自动兜底，文档明确要求离开时 leave 或置空。
- **验证**：登录前/登录后、注入模式重登、返回列表、页面隐藏/恢复、clearCurrent 不改 store 等回归用例已补；IM 35 文件 246 项、websdk5 19 文件 144 项、webim4 15 文件 131 项测试通过；相关 lint、契约/双 adapter/IM 构建、demo 类型检查与构建均通过。
- **关联 skill**：`uikit-provider-config` / `uikit-store-composable` / `uikit-sdk-adapter-architecture` / `uikit-h5-adaptation`。

### [ ] D162. websdk5 会话标记（mark）多端同步方向丢失且覆盖式写入

- **现象**：其他设备「取消会话标记」同步到本端会被错误当成「设置标记」；多标记槽位场景 `marks: [event.mark]` 覆盖式写入会丢掉会话已有的其它标记。
- **根因**：SDK（websdk2 `multi-device-normalizer.ts`）把 wire `mark` / `mark_delete` 归一为同一 `CONVERSATION_MARK` 事件且不携带方向（方向仅残留在 `event.raw`）；UIKit `packages/uikit-sdk-websdk5/src/event/chat-events.ts` 收到后无条件 `updateConversation(id, { marks: [event.mark] })`。另外本地 `ConversationDomain.addMark/removeMark` 只发 SDK 请求不回写 store（SDK 过滤本设备 echo，不会有事件回流），整条链路是半成品。
- **现状缓解**：`marks` 目前 UI 层未消费（仅 story/mock 数据出现），`addMark/removeMark` 在 uikit-im 无调用方，暂无用户影响；接会话标记 UI 前必须先修。
- **修复方向**：方向从 `event.raw.operation`（`mark`/`mark_delete`）恢复，或回源查询会话标记快照；store 更新改为增删单槽位而非整体覆盖；本地 addMark/removeMark 成功后同步回写 store。webim4 侧 `markConversation`/`unMarkConversation` 方向分开，无此问题。
- **关联**：2026-12-04 免打扰多端同步修复（`CONVERSATION_MUTE_INFO_CHANGED` remindType 缺失时回源查询）的同类排查发现；同批补齐 `onMultiDeviceContact` / `onMultiDeviceGroup` 消费。


### [x] D163. 群生命周期误删会话且刷新状态不一致；单聊好友校验缺少全局策略配置

- **现象**：本端/多设备退群、被移出和群解散路径直接删除 UIKit 会话并清消息，但 SDK 会话同步可能重新返回会话；刷新后无法恢复只读终态，终态群打开时还会重复请求群详情、成员和公告并产生 400/404。单聊删好友虽不删会话，但 UIKit 无法按应用“是否校验好友关系”策略主动控制非好友发送。
- **修复**：conversation store 增加独立群生命周期映射，按 appKey + userId 持久化 `left/removed/destroyed/notMember`；双 adapter 群事件和主动操作默认保留会话与历史，重新入群清终态，websdk5 显式 `deleteConversationOnGroupDestroyed: true` 保留旧行为。聊天输入区按终态展示只读条，群资源预拉、抽屉和资料补全统一跳过终态，历史消息保持加载；发送统一预检并以 602/606 兜底静默移出/解散。新增 `enableContactRelationshipCheck`（默认 `false`），开启且联系人快照已加载时限制非好友单聊并提供加好友入口，221 继续走错误提示。
- **验证**：core 73 项、IM 323 项、双 adapter 315 项测试通过（共 711 项）；contract/core/websdk5/webim4/im 构建、IM 与 demo 类型检查、demo 构建及版本同步通过。真实双账号按“建群→发送实际消息建立会话→移除成员”验证：pfh2 即时保留历史并切换被移出只读终态；刷新后会话以 groupId 展示且终态恢复，确认私有群详情缺失只导致名称回落而非会话消失。补做终态资料快照恢复、抽屉隐藏免打扰/置顶、终态提示 `show/renderText` 配置。静默移出和单聊开关双账号全链路仍需继续人工验收。
- **关联 skill**：`uikit-provider-config` / `uikit-store-composable` / `uikit-sdk-adapter-architecture` / `uikit-contact-group-capabilities`。
