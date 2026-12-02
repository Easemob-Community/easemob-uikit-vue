# H5 下拉加载历史消息修复设计（兼容性优先 + 多层兜底）

> 状态：实现与自动验证完成，待企业微信真机验收（2026-12-01）；独立复审结论、实测与遗留项见 §10
> 关联：`packages/uikit-core/src/composables/use-pull-refresh.ts`、`packages/uikit-im/src/modules/chat/message-list/message-list.vue`、`packages/uikit-im/src/composables/use-message-history.ts`、`packages/uikit-im/src/composables/message-history-requests.ts`
> 技能：uikit-h5-adaptation（实现要点已补第 9 节）；技术债：TECH-DEBT D162（原误用 D161，与「当前会话未读」条目撞号）

## 1. 背景与问题现象

同一账号、同一会话（群 `331660169117697`，服务端漫游共 64 条历史），PC 端可以一直翻到最早一条，H5（企业微信 webview）最多拉到第二页末尾（"222" 附近）就再也拉不动。

### 1.1 日志对账（2026-12-01 双端导出）

| 端 | 环境 | messageroaming 请求序列 | 结果 |
| --- | --- | --- | --- |
| PC | demo localhost:5173 | cursor `''`→`…709`→`…865`→`…833` 共 4 页（20+20+20+4） | `hasMore=false`，全部拉完 |
| H5 | 企业微信消费者 App | cursor `''`×2（并行）+ `…709` 共 2 页（20+20） | 之后 25 秒内用户反复下拉，**零网络请求** |

H5 日志中第 2 页返回 `hasMore=true`、`cursorReturned=…865`，游标与状态完全健康——**不是服务端/游标问题，是第 3 页请求从未发出**。

### 1.2 视频佐证（同群，早些时候录制）

- 每次"加载中…"都出现在**进入会话后约 1 秒**（`ensureHistoryFill` 自动补拉），会话进行中下拉从未触发加载；
- 下拉时无指示器、整页橡皮筋回弹（手势穿透到 webview body）；
- 同设备**会话列表**的下拉刷新正常（出现"刷新中…"）——同一 `usePullRefresh` composable，排除全局开关与设备能力问题。

### 1.3 结论

H5 消息列表的**下拉手势链路失效**；每次进会话靠 `ensureHistoryFill` 自动补一页，造成"第二次进入又能多拉"的假象。消费者日志与当前源码能够互相印证，但是否还存在企业微信特有的额外行为，仍需真机埋点复测，不能用桌面仿真替代全部结论。

## 2. 根因分析（已对照当前源码与 vueuse 14.4.0）

现实现 `use-pull-refresh.ts` = `useScroll(throttle: 50)` 的 `arrivedState.top` + `useSwipe` 的 `onSwipeStart/onSwipe/onSwipeEnd`，存在三处结构性弱点。

### 2.1 确定主因：补偿后不在顶部，且整次手势不能重新武装

`message-list.vue` 加载历史后的滚动补偿为：

```ts
container.scrollTop = Math.max(targetScrollTop, 60)
```

每次加载后列表停在 60px+。现有 `useSwipe.onSwipeStart` 只在 **touchstart 瞬间**检查一次 `arrivedState.top`；若此时为 false，本次手势后续即使自然滚动到顶，也不会再次置 `isPulling=true`。这构成确定性的"加载一次后，下一次下拉不触发"链路，不依赖任何 webview 异常即可成立。

会话列表刷新后停留在顶部，因此同一个 composable 在会话列表表现正常，掩盖了消息列表特有的起始位置问题。

### 2.2 放大因素：`arrivedState.top` 是节流快照，不是实时位置

vueuse 14.4.0 的 `useScroll(throttle: 50)` 通过 `useThrottleFn(onScrollHandler, throttle, true, false)` 更新状态，trailing 明确关闭；快速滚动或程序补偿后的最后一次位置可能尚未反映到 `arrivedState.top`。因此 touchstart 读取它既有时序窗口，也无法表达手势中触顶。

修复应直接读取 `target.scrollTop`，不再把节流状态作为手势判定依据；是否还存在企业微信特有的事件时序问题，以真机埋点为准，不预先写成确定事实。

### 2.3 自定义手势与原生滚动竞争

- vueuse `useSwipe` 默认 `passive: true`，且只在非 passive + capture 模式下对**横向占优**的滑动调用 `preventDefault`；当前竖直下拉完全不干预；
- 自定义指示器与原生橡皮筋/滚动链互相竞争，视频中可见整页回弹；
- `overscroll-behavior-y: contain` 已存在于 `.message-list__scroll` 和 `.conversation-list__items`（TECH-DEBT D53 已修复），但旧 iOS 等不支持环境仍需要条件 `preventDefault` 兜底。

### 2.4 独立问题：首屏重复请求（双端日志实证）

`ensureHistoryFill`（进会话自动补拉）与 useChat 首屏加载竞争，两者都以 `cursor=''` 并行请求首页（日志中 2ms 间隔的两个 POST）。store 去重使消息列表通常不出现重复项，但请求浪费和游标写入竞争仍然存在。

该问题与"第 3 页请求未发出"不是同一个根因，作为独立阶段修复，不阻塞手势主修复。

## 3. 修复目标与设计原则

1. **兼容性优先**：目标覆盖 iOS WKWebView（Safari / 企业微信 / 微信）、Android Chrome/WebView 与桌面鼠标；未经对应真机验证不宣称全版本可靠。
2. **不干预原生**：只在"容器到顶、纵向向下手势成立"时接管，其余情况不调用 `preventDefault`，不改变滚动模型。
3. **多层兜底**：手势失效时存在可用的点击加载路径，任何怪异 webview 都不会把用户卡死。
4. **契约不变**：`usePullRefresh` 的 `enabled / onRefresh / isPulling / isRefreshing / pullDistance` 对外契约不变，会话列表等调用方零改动受益。
5. **既有插槽兼容**：不改变 `historyTipState` 的状态联合、history-tip 列表项生成条件及 `#history-tip` 的触发时机。
6. **分阶段落地**：手势主修复、点击兜底、首屏请求去重分别可测试、可回滚。

## 4. 详细设计

### 4.1 重写 `use-pull-refresh.ts` 手势内核（core 包，核心修复）

弃用 `useSwipe`，改为受控触摸链路。内部状态与公开响应式状态分离：

- `tracking`：本次单指触摸仍在跟踪；**起始不在顶部也要跟踪**，这是手势中武装的前提；
- `armed`：当前已触顶且允许从当前触点累计下拉距离；
- `pulling`：已通过方向锁和启动阈值，对应公开 `isPulling`；
- `refreshing`：对应公开 `isRefreshing`，期间忽略新手势并保持阈值高度。

状态迁移：

```text
idle ──单指 touchstart 且 enabled──▶ tracking
tracking ──到顶 + 当前向下 + 纵向占优 + 越过启动阈值──▶ pulling
tracking ──横向占优 / 多指 / cancel──▶ idle（不触发刷新）
pulling ──release 且最新距离 ≥ threshold──▶ refreshing ──settle──▶ idle
pulling ──release 未达阈值 / cancel──▶ idle（回弹，不触发刷新）
```

#### A. 实时位置与手势中武装

1. `touchstart` 记录 `startX/startY/lastX/lastY`，直接读取 `target.scrollTop <= 1`，不读取节流状态。
2. 起始不在顶部时仍进入 `tracking`，让原生滚动先执行；后续 `touchmove` 发现容器到顶且 `clientY - lastY > 0`，进入可武装状态。
3. 起始就在顶部时从 touchstart 触点计距，首个有效长 move 即进入受控拦截；手势中触顶时才以**当前触点**作为 `pullOriginX/pullOriginY` 重零点，之前用于滚动到顶的位移不计入下拉距离，避免指示器跳变。
4. 反向移动时依据最新触点重算并钳制距离；释放时未达阈值不得刷新。方向判断不能只看相对最初 startY 的总位移，否则先上后下或先下后上的反转会误判。

#### B. 启动阈值与方向锁

1. 启动阈值取 8px（允许实现时在 5～10px 内微调并记录最终值），未越过前不进入 `pulling`。
2. 越过阈值时比较总位移：`abs(deltaX) > abs(deltaY)` 判为横向并不再武装，其余（含 45° 等位移）按纵向处理，且仅当前向下才允许接管。
3. 拉动中的小幅横向抖动不改变既有纵向锁；多指出现即取消本次自定义拉动并复位，不能仅 return 后留下中间态。
4. 点击、长按和横向手势不调用 `preventDefault`，重点回归会话项点击/长按与消息操作。

#### C. 受控 `preventDefault`

- `touchmove` 通过 `useEventListener` 以 `{ passive: false }` 绑定到滚动容器；
- 仅在「enabled、单指、纵向向下锁成立、容器实时到顶、已具备有效下拉位移」时调用 `preventDefault()`；
- 其他路径不拦截原生滚动。`overscroll-behavior` 与事件拦截是互补关系，不声称其中任意一个能覆盖全部 webview。

#### D. rAF 合帧与释放竞态

1. 普通变量 `latestPullDistance` 在每次 `touchmove` **同步更新**，它是释放阈值判断的唯一数据源。
2. rAF 只负责把最新值发布到响应式 `pullDistance`，合并同帧多次移动；不得在回调里重新读取已失效的触摸事件。
3. `touchend` 直接使用 `latestPullDistance` 判定，不等待 rAF；随后取消 pending rAF 并复位同步值和渲染值。
4. `touchcancel`、多指取消、`enabled` 变 false、target 变化、组件卸载都走同一清理函数，防止尾帧在清零后重新写回非零距离。
5. `touchcancel` 只复位，不触发 `onRefresh`。

#### E. 指示器、监听与清理

- 拉动中禁用 height transition，避免每一帧都追赶动画；释放回弹时启用 `var(--uikit-anim-duration)` / `var(--uikit-anim-easing)`；
- 达到阈值并释放后，刷新期间将指示器固定在阈值高度，`onRefresh` settle 后再回 0；
- target ref 变化时通过 `useEventListener` 自动重绑，同时清理旧手势和 pending rAF；
- `enabled=false` 时不产生拉动状态；若运行中关闭，立即按取消路径复位；
- 保持公开返回值和调用签名不变。

### 4.2 CSS 现状与回归（不新增重复任务）

以下样式当前已经存在：

```css
.message-list__scroll,
.conversation-list__items {
  overscroll-behavior-y: contain;
}
```

本阶段只验证其在支持环境中的表现，不再把"新增 CSS"列入实施项。旧 iOS 等不支持环境由 §4.1 的条件拦截与 §4.3 的点击入口兜底。

### 4.3 非手势兜底：独立点击加载入口

在**普通列表 + pull-down 模式**下增加独立的「加载更早消息」原生 `<button type="button">`，调用 `loadMoreHistory()`：

- 渲染条件：`enableLoadHistory && !enableVirtual && hasMoreHistory && !historyLoadFailed`；失败时继续由既有失败重试入口接管；
- 不受 `h5.enablePullRefresh` 限制——该开关只控制手势，不应顺带禁用显式点击加载；
- `loadingHistory` 时按钮保留但禁用，文案切换为既有 `conversation.loadingMore`，避免点击后按钮消失且没有任何加载反馈；
- 新增 `conversation.loadMoreHistory` 中英双语文案；采用透明背景、次要文字色的轻量按钮，不复用 `history-tip-chip` 胶囊；使用原生 button、可见 focus 样式，并通过 `::after` 扩展至少 44px 触摸热区，避免把热区尺寸转成臃肿的视觉尺寸；
- 入口独立于 `messagesWithDividers` 的 history-tip 项，**不新增 `load-more` 状态，不改变既有 `#history-tip` 插槽的触发时机**；
- 虚拟列表仍走既有 reach-top，不新增第二套加载入口。

### 4.4 独立阶段：消除首屏重复请求

`useMessageHistory()` 会在不同 `useChat()` 调用中创建多个实例，因此在单个 composable 实例内新增 Map 无法消除 `chat.vue` 与 `message-list.vue` 之间的首页双发。

采用 **Provider/Domain 实例作用域** 的请求协调：

```text
WeakMap<SdkMessageDomain, Map<UIKitContext, {
  epoch,
  inflight: Map<conversationId|conversationType|cursor, Promise<HistoryResult>>,
  tails: Map<conversationId|conversationType, Promise<void>>
}>>
```

- 相同 Domain、相同 Provider context 下，同会话、同类型、同 cursor 的进行中请求复用同一个 Promise；SDK 请求与 store 写入只执行一次；不同 Provider 不共享 Promise，避免共享 adapter 时生命周期互相影响；
- Promise settle 后删除对应项，且仅当 Map 中仍保存当前 Promise 时才删除，避免旧请求清掉新请求；
- Domain 替换自然隔离新旧请求；logout 全局失效、清理协调状态和全量历史游标，Provider scope dispose 只增加本 context 的 epoch，排队 task 在执行前再次检查有效性，失效后不再调用 Domain；
- `fetchHistory` 契约增加可选 `shouldCommit` 并同步双 adapter：失效请求不写消息 store、持久化或群已读补全；`fetchHistoryMessages` 对调用方返回 `undefined`，组件早退且不把空结果解释为「没有更多」；
- 同会话不同 cursor 不并行写游标：通过会话级串行或等价的顺序保护，保证旧响应不能覆盖新游标；
- 若同一 composable 实例允许多个等待者，`loading` 使用 pending 计数或等价保护，避免其中一个 settle 就提前置 false；
- 请求失败后清理 in-flight，后续重试可正常发起；不同会话互不影响。

该阶段只解决**并发双发与顺序竞争**。已有本地消息的顺序二次进入不请求，由 `chat.vue` 的本地消息判断和游标缓存负责，不能写成 in-flight 去重的附带效果。

### 4.5 加载后补偿的 60px 下限（保留）

`Math.max(targetScrollTop, 60)` 的语义是"加载后让历史 tip 露出来"。手势中武装落地后，60px 不再阻塞下拉，**本方案保留该补偿**，不为绕过手势缺陷而破坏既有阅读锚点。回归时重点确认从 60px 自然滚到 0 后可以再次加载。

## 5. 兼容性目标矩阵

| 环境 | 主要手段 | 验收口径 |
| --- | --- | --- |
| iOS Safari / 企业微信 / 微信 WKWebView | 非 passive touchmove + 条件 preventDefault | 真机验证指示器、翻页与整页回弹，不提前宣称全版本可靠 |
| Android Chrome / WebView | preventDefault + 既有 `overscroll-behavior-y: contain` | 真机或等效 WebView 验证，不触发浏览器原生下拉刷新 |
| 旧 iOS（不支持 overscroll-behavior） | 条件 preventDefault + 点击加载 | 手势异常时仍有显式加载路径 |
| 桌面鼠标 | 不新增鼠标行为 | 既有 scroll-top 模式不变 |
| 虚拟列表（>100 条） | 既有 reach-top | 维持现状，验证模式切换与锚点恢复 |

通用守卫：方向锁、多指取消、`touchcancel` 复位、pending rAF 清理、target 重绑、组件卸载清理、`enabled=false` 复位。

## 6. 验证方案

### 6.1 修复前：用确定性用例确认边界

1. 为 `usePullRefresh` 先写失败测试：起始 `scrollTop=60`，touchstart 后向下移动到 `scrollTop=0`，继续下拉超过阈值并释放，应调用一次 `onRefresh`；当前实现应失败。
2. demo / LAN 真机用于补充观察，不作为是否修复的唯一门槛。即使 Chrome 仿真未复现，也不能据此把确定性的"无手势中武装"缺陷归因给消费者配置。
3. 若目标环境仍不复现或行为不一致，记录 touchstart/move 的实时 `scrollTop`、方向、`enabled`、`loadingHistory`、`hasMoreHistory` 和 `onRefresh` 调用，不用网络日志单独推断手势根因。

### 6.2 手势单元测试矩阵

新增 core composable 测试，使用可控触摸事件与 fake rAF 覆盖：

- 起始顶部，纵向下拉达/未达阈值；单个长 move 立即计距并受控拦截；
- 起始 60px，手势中触顶并重零点，可连续加载；
- 先上后下、先下后上，释放时不误触发；回到零点后同一根手指再次下拉可重新武装；
- `onRefresh` 抛错时记录 warning、正常复位且不产生未处理拒绝；非顶部纵向 move 不调用 `preventDefault`；
- 连续两页均在加载后补偿到 60px 的场景；45° 等位移按纵向锁处理；
- 横向占优、轻微抖动、点击/长按路径不被拦截；
- 多指 move 或多指 touchstart、`touchcancel`、enabled 中途关闭均正确复位且不触发刷新；
- 刷新中第二次触摸的 end/cancel 不清掉阈值高度；
- 最后一次 move 的 rAF 尚未执行就 touchend，仍按最新距离判断，且尾帧不会回写；
- target 重挂载和组件卸载后旧监听/rAF 不生效；
- 刷新期间忽略新手势，指示器保持阈值高度，settle 后复位。

### 6.3 功能验证（修复后）

1. 进群 → 下拉出指示器并翻页；连续下拉直至 `hasMore=false`，对齐 PC 的 64 条全量；
2. 加载后停在 60px，再继续下拉至触顶，仍能加载下一页；
3. 下拉中途反向后释放不加载，列表后续原生滚动正常；
4. 点击「加载更早消息」可翻页，加载中按钮禁用并显示加载文案；`h5.pullRefresh=false` 时仍可点击，且按钮与 history-tip 不重复显示 loading；
5. 自定义 `#history-tip` 的调用次数和 state 序列与修复前一致；
6. 首屏 `ensureHistoryFill` 与 useChat 并发时只发一次 `cursor=''` 请求；请求结束后相同 key 可重新请求，失败后可重试；
7. 已有本地消息的二次进入发 0 次首页请求；同会话不同 cursor 不错乱，不同会话可独立请求，登出后晚到响应不污染新会话。

### 6.4 回归

- 会话列表下拉刷新、会话项点击与长按；
- PC scroll-top 模式；
- 虚拟列表 reach-top、普通↔虚拟切换与锚点恢复；
- 键盘弹起、安全区、暗色主题、指示器拉动/回弹动画；
- 消息操作菜单与横向/斜向触摸路径。

### 6.5 自动门禁

```bash
# 新增/相关测试按实际文件路径执行
pnpm test packages/uikit-core/src/composables/__tests__/use-pull-refresh.test.ts
pnpm test packages/uikit-im/src/composables/__tests__/use-message-history.test.ts

pnpm -F @easemob-community/uikit-core build
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit
pnpm -F @easemob-community/uikit-im build
cd apps/demo && pnpm exec vue-tsc --noEmit
```

### 6.6 真机复测

本地桌面仿真不能覆盖企业微信 WKWebView。至少在企业微信真机完成"连续拉完 64 条、60px 再次下拉、点击兜底、会话列表回归"后，才能关闭兼容性问题；未覆盖的环境保留为待验收项。

## 7. 不做清单

- 虚拟列表（>100 条）不引入下拉手势，维持 reach-top 兜底设计；如需统一手势另立任务。
- 不改动 `usePullRefresh` 对外契约与 `h5.pullRefresh` Provider 配置语义。
- 不改变 `historyTipState` / `#history-tip` 既有公开行为，不为点击兜底新增强制插槽状态。
- 不处理会话列表以外的其他列表（通讯录等）下拉场景，本次只保证 composable 层修复对它们天然生效。
- 不把首屏请求去重与手势主修复捆成不可拆分的改动，不扩大为游标存储架构重构。

## 8. 风险与回滚

| 风险 | 缓解 |
| --- | --- |
| 自研手势与个别 webview 原生行为冲突 | 方向锁 + 条件 preventDefault；点击加载兜底；`h5.pullRefresh=false` 可关闭手势 |
| rAF 尾帧导致漏触发或指示器卡值 | 同步最新距离作为判定源；所有结束/取消路径统一清帧；专项单测 |
| 共享 composable 影响点击、长按或横向手势 | 启动阈值与方向锁；会话列表和消息操作专项回归 |
| 点击兜底破坏既有插槽 | 独立 button，不改 historyTipState 和插槽触发条件；插槽序列回归 |
| in-flight 去重跨账号复用或游标回退 | Domain 作用域、完整 key、会话顺序保护、登出隔离与失败清理测试 |
| 回滚 | 手势、点击入口、请求去重分阶段提交，可分别 revert |

## 9. 落地清单（实现时对照）

> 勾选状态更新于 2026-12-01 复审；`[x]` 仅代表代码/自动测试层完成，真机与待补测试见备注与 §10。

### 阶段 1：手势主修复

- [x] 先补 §6.1 的失败用例并确认当前实现失败（`use-pull-refresh.test.ts` 的「从 60px 起手 → 触顶重新武装」用例）
- [x] `packages/uikit-core/src/composables/use-pull-refresh.ts` 重写（§4.1）
- [x] 指示器拉动/回弹/刷新高度与 transition 调整（`.message-list__pull-indicator.is-pulling { transition: none }`）
- [x] §6.2 手势单测与 §6.4 会话列表回归（会话列表仅代码/单测层，真机待验收）
- [x] core 测试与 build 通过

### 阶段 2：点击加载兜底

- [x] 独立 button + 加载禁用态 + i18n key（§4.3）
- [x] 验证 `#history-tip` state/触发序列不变（实现未改状态联合与生成条件；完整序列测试缺口见 §10.4）
- [ ] 点击加载、手势关闭、失败重试与 44px 热区**真机**验收（44px/focus 已实现；`h5.pullRefresh=false` 场景待补测试，见 §10.3 P1-2）

### 阶段 3：首屏请求去重（独立交付）

- [x] Domain 作用域 in-flight 协调与同会话顺序保护（§4.4）
- [x] 同/异 cursor、失败重试、不同会话、登出晚到响应用例
- [x] 首屏并发单请求与已有消息二次进入零请求验证（并发去重由 composable 单测覆盖；「已有消息二次进入零请求」依赖 `chat.vue` 既有本地消息判断，真实聊天页待验收）

### 收尾

- [x] 保留 60px 补偿（§4.5）
- [ ] 连续翻页真机回归（含加载后停 60px 再次下拉）
- [x] `.agent/skills/uikit-h5-adaptation/SKILL.md` 补充实现要点（非 passive 监听、实时 scrollTop、手势中武装、方向锁、rAF 收尾）
- [ ] §6.3–6.6 验证通过；未真机覆盖项明确保留待验收

## 10. 独立复审（2026-12-01）

### 10.1 结论

主链路修法合理，**无阻塞级正确性问题**：

- 实时 `scrollTop` 取代 `useScroll` 节流快照，「起始不在顶部也跟踪 + 触顶以当前触点重武装」正好覆盖日志中「第 2 页后零请求」的确定性缺陷；
- 只在「到顶 + 纵向 + 有正向位移」时 `preventDefault`，横向/多指/cancel/未到顶都不干预原生滚动，点击与长按路径安全；
- 普通变量同步保存最新距离、rAF 只发布渲染值、`touchend` 直接读同步值，避免漏触发与尾帧回写；
- 点击兜底是独立原生 button，不改变 `historyTipState` / `#history-tip` 契约；
- 请求协调按 Domain 实例隔离、同会话串行、epoch 失效，且 `shouldCommit` 卡在 adapter 提交边界（store + 持久化 + 群已读补全），比只卡游标更完整。

### 10.2 复审实测

```bash
pnpm -C packages/uikit-core exec vitest --config vite.config.ts run src/composables/__tests__/use-pull-refresh.test.ts  # 19 passed
pnpm -C packages/uikit-im exec vitest --config vite.config.ts run \
  src/modules/chat/message-list/message-list-mode.test.ts \
  src/composables/__tests__/use-message-history.test.ts \
  src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts                                               # 28 passed
cd packages/uikit-im && pnpm exec vitest --config vite.config.ts run                                                   # 37 files / 262 passed
cd packages/uikit-sdk-websdk5 && pnpm exec vitest run src/domain/__tests__/persistence-hooks.test.ts                    # 11 passed
cd packages/uikit-sdk-webim4 && pnpm exec vitest run src/domain/__tests__/persistence-hooks.test.ts                     # 18 passed
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit                                                              # 0 错误
pnpm -F @easemob-community/uikit-sdk-contract build                                                                     # 通过
pnpm -F @easemob-community/uikit-core build                                                                             # 通过
pnpm -F @easemob-community/uikit-im build                                                                               # 通过
pnpm -F @easemob/demo build                                                                                             # 通过
```

`message-list.vue` 的 lint 报错（import/order、import/no-duplicates、hex 大小写）和 `message-list-mode.test.ts` 的两处 `no-use-before-define` 均为存量，行号随本次插入偏移，非本次引入；其余本次改动文件 lint 干净。

### 10.3 复审 P1（已全部处理）

| # | 处理结果 |
| --- | --- |
| P1-1 | 技术债编号已改为 **D162**。 |
| P1-2 | loading 门统一使用 `showLoadMoreHistory`；按钮承担 loading 时 history-tip 不重复显示，下拉指示器刷新期间按钮保留禁用态但不重复 loading 文案。组件测试覆盖手势关闭、指示器刷新和自定义插槽序列。 |
| P1-3 | 点击入口已改为透明轻量文字按钮，不再复用 chip；伪元素扩展 44px 热区，覆盖与死声明移除。 |
| P1-4 | `onRefresh` 已补 `try/catch/finally`，失败记录 warning 并复位；异常测试确认无 unhandled rejection。 |
| P1-5 | 失效请求无论最终 fulfill 还是 reject 都由 `fetchHistoryMessages` 返回 `undefined`，不写游标或过期错误态；组件收到后早退，不再根据空数组关闭 `hasMoreHistory`。 |

### 10.4 复审 P2（处理结论）

1. **状态机命名**：`startedAtTop` 已改为表达零点评义的 `pullFromTouchStart`，触顶重新武装分支已补注释；不再扩大为状态机重写。
2. **反向恢复**：回零只清距离和 pulling、保留 tracking，同一根手指可再次下拉；补回零再拉与连续两页测试。
3. **契约可读性**：保留项目统一的位置参数，不改 options 对象；JSDoc 已注明自定义 adapter 必须把 `shouldCommit` 透传到提交边界。
4. **公共类型**：`MessageHistoryResult` 已从 `use-message-history.ts` 导出，并经既有 `export *` 进入公共 composables 入口。
5. **协调器生命周期**：按 Domain + Provider context 分桶；scope dispose 只失效本 Provider，logout 全局失效。共享 Domain 的不同 Provider 已验证互不误清。`adapterReady` 访问守卫保留，因为未初始化 Domain 会抛错且此时不可能已有请求。
6. **测试缺口**：连续两页、刷新抛错、非顶部不拦截、settle 后显式复用原 cursor、自定义 `#history-tip` 失败→重试→末页序列均已覆盖；遗留 scroll 事件已删除。
7. **方向锁**：45° 等位移明确按纵向处理，方案与表征测试已对齐。

### 10.5 真机验收补充项

- 企业微信 WKWebView：连续拉完 64 条、60px 再次下拉、点击兜底、会话列表回归；
- 兜底按钮在 `h5.pullRefresh=false` 下可点击并只有一处 loading（对应 P1-2）；
- **低端 Android 滚动基线**：非 passive `touchmove` 会让消息列表失去滚动快路径，这是本次唯一有全局代价的设计，桌面仿真不作为结论。
