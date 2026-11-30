# 消息虚拟滚动优化实现评审（MESSAGE-VIRTUAL-SCROLL-REVIEW）

> 评审日期：2026-11-30。评审对象：工作区未提交的 D157 虚拟滚动重构（`packages/uikit-im/src/modules/chat/message-list/*`）。
> 关联计划：[MESSAGE-VIRTUAL-SCROLL-FIX-PLAN.md](MESSAGE-VIRTUAL-SCROLL-FIX-PLAN.md)；关联技术债：TECH-DEBT **D157**（未关项）。
> 方法：读实现 → 对齐计划验收矩阵 → 用现有组件测试的 jsdom harness 补临时用例复现（跑完已删除，未改实现）。
> 状态：**复审修复已落地，但真实压测空白仍未关闭**。R1–R3、R5–R8 已补实现与回归测试；R4 转独立技术债 **D160**，R9 留待 chatroom/公共组件处理。用户随后按“持续收消息时进入会话再上滑”的真实压测流程仍观察到区域空白，根因尚未定位；另补了虚拟容器水平 padding 回归。D157 保持未关项。

---

## 结论先行

几何模型与滚动状态这条主线是**对的**：

- `offsets[0] = padding`、gap 只在相邻项之间计一次、`totalHeight = offsets[n] + padding`，任意范围满足 `paddingTop + 渲染项几何 + paddingBottom = totalHeight`；
- 行高按「全局末项」剥 gap，不再依赖随渲染窗口变化的 `:last-child`；
- 程序滚动写 DOM 后统一 `syncFromDom()` 读回真实值，`scrollTop` 不再写成未钳制的 `scrollHeight`；
- 行 / 视口两个 ResizeObserver + rAF 批量任务 + 0.5px 容差 + `overflow-anchor: none`，卸载清理完整；
- 追加识别改成「会话 + 尾部身份快照」，覆盖 300 条封顶后增一删一。

**但 prepend 锚点的生命周期有问题**：`anchorActive` 一旦置真，除了 wheel/touchmove 没有可靠的释放路径，而 `measureRows()` 会在任何一次测量里无条件优先执行锚点恢复并提前 return（连 `shouldFollow` 置底都被跳过）。结果就是「加载过一次历史」之后，程序置底 / 用户滚动 / 引用定位都会被拽回锚点。

| 编号 | 级别 | 问题 | 影响 |
| --- | --- | --- | --- |
| R1 | **P1** | prepend 锚点不释放，覆盖程序置底/用户滚动/定位 | D157 原始症状可复现 |
| R2 | P2 | 虚拟模式写死 gap/padding，密度主题变量失效 | 跨 100 条阈值视觉跳变 |
| R3 | P2 | 跨阈值切换不保滚动位置 | 阅读位置跳回顶部 |
| R4 | P2 | 300 条封顶后 prepend 历史被整体裁掉（store 层） | 触顶加载历史空转 |
| R5 | P3 | trim 头部裁剪无位置补偿 | 上翻阅读时内容逐条上移 |
| R6 | P3 | 锚点跨会话残留，阻断新会话首次抓取 | 新会话历史恢复退化为差值兜底 |
| R7 | P3 | 测量冗余 / 变短后未显式同步 scrollTop / 双 atBottom 事实源 / 容器样式不一致 | 性能与边界健壮性 |
| R8 | P3 | `pendingIntent` 单槽、dev 重复 key 告警刷屏 | 可维护性 |
| R9 | — | chatroom `virtual-list.vue` gap 计两次（非本次改动） | 后续抽公共组件前需校准 |

### 修复落地回写（2026-11-30）

| 编号 | 状态 | 实现与验证证据 |
| --- | --- | --- |
| R1 | 已修 | 统一程序写入并记录真实钳制坐标；外部滚动释放锚点，bottom/index 入口释放旧锚点，测量不覆盖待执行意图。组件测试覆盖 prepend 后外部滚动、置底、定位、pending index 期间头部 trim 及二次变高校正。 |
| R2 | 已修 | 父组件按 `themeStore.density` 重读容器真实 CSS 变量，显式 `messageGap/messagePadding` 仍优先；容器测试验证 8px gap / 20px padding 传入虚拟几何。 |
| R3 | 已修 | 新增模块私有 DOM 锚点工具，普通↔虚拟切换按首个可见消息和相对偏移恢复；待执行虚拟置底跨模式重新投递并在真实底部/两帧后结算。容器测试覆盖 100→101、101→100、反向切换 pending bottom 及自己发送跨阈值置底。 |
| R4 | 转出 | 未改变 store 上限语义，登记为 TECH-DEBT D160，需先确定满额历史保留策略。 |
| R5 | 已修 | 非底部头部 trim 自动按存活 key 补偿，底部 trim+append 保持跟随；组件测试覆盖两种路径。 |
| R6 | 已修 | items 无重叠或清空时释放旧锚点，新会话首次 prepend 可重新捕获；历史恢复增加会话/滚动代次，慢请求返回不得写回新会话。组件与容器测试覆盖两类路径。 |
| R7 | 已修 | items 更新后同步真实 DOM；RO 按 key 精准重测、范围变化只补缺失高度；`reach-bottom` 同步父组件底部状态；虚拟容器补 `overscroll-behavior-y: contain`。 |
| R8 | 已修 | bottom/index 优先于 preserve；重复 key 告警移到 items 生命周期，不随高度版本刷屏。 |
| R9 | 未改 | 保持 chatroom 后续项，本次未修改该包。 |

验证：`message-list` 目录 **6 files / 54 tests**、im 全量 **33 files / 217 tests** 全绿，im 类型检查/构建和 demo 类型检查通过；直接组件 story 桌面完成 prepend→外部滚动→程序置底→定位，无旧锚点回拉或空白；iPhone 14 Pro 仿真下消息与控件真实渲染。完整 H5 键盘/触摸、真实 SDK 聊天页和性能对照仍待验收。

### 独立复核补充（2026-11-30）

复审方另用临时用例（跑完删除，未改实现）独立验证，不依赖新增用例本身：

| 场景 | 结果 |
| --- | --- |
| trim 锚点激活后拖动滚动条，再来一次行高变化 | 停在用户位置，不被旧锚点拉回 |
| trim 锚点激活后 `scrollToBottom()` | 落到真实底部（内容 1900 / 视口 400 → 1500） |
| 历史请求飞行中用户滚动 + wheel，prepend 后 preserve | 按滚动后的新位置捕获锚点，原可见消息保持屏幕位置 |
| prepend 恢复后浏览器补发 1 次 scroll 事件，再触发变高 | 仍按同一锚点二次校正（860） |
| 同上但补发 2 次 scroll 事件 | 锚点被释放，二次校正丢失（停在 800） |

独立复跑门禁：`message-list` 6 files / 54 tests、im 全量 33 files / 217 tests、im `vue-tsc --noEmit`、`pnpm -F @easemob-community/uikit-im build`、demo `vue-tsc --noEmit` 全部通过，与实现方记录一致。

**残余观察（P3，非阻塞，不推翻上述修复）**：

1. 间距读取只做 `parseFloat`（`message-list-dom.utils.ts:6-14`），主题若用 `rem/em` 覆写 `--uikit-message-gap/-padding` 会被当成 1–2px；且只在 `themeStore.density` / 显式配置变化时重读，媒体查询或运行时注入的变量变化不会刷新虚拟几何。
2. 锚点释放依赖「程序写入值 + 首个匹配 scroll 事件」这一时序假设（`message-virtual-list.vue:88-101`）：程序写入后若浏览器补发第二个 scroll 事件，锚点被提前释放，后续图片加载引起的二次校正丢失（见上表）。可改为按帧/代次记账，或保留最近一次写入直到被下一次写入覆盖。
3. 普通↔虚拟切换的恢复是「4 次 nextTick+rAF 直接写 scrollTop」（`message-list.vue:924-954`），不享受 prepend 锚点的持续校正；切换后图片/字体继续撑高时仍可能二次漂移。
4. `measureRows` 仍优先锚点、其次 `shouldFollow`（`message-virtual-list.vue:237-244`）；若锚点与底部状态漂移（如内容缩短后被动到达底部），测量会把列表拉离底部。可考虑 `shouldFollow` 优先或到达底部时释放锚点。
5. 阈值切换判定用的是 throttle 100ms 的 `isAtBottom`（`message-list.vue:229-251`）；快速滚动后 100ms 内跨阈值可能误判「在底部」而强制置底。切换时可用 DOM 实时值二次确认（现有测试 `setTimeout(150)` 正说明该依赖）。
6. `preserveScrollPosition` 在存在 bottom/index 意图时会静默 no-op（`message-virtual-list.vue:327-338`），属公开暴露方法的语义收窄，建议在 JSDoc 中写明。

> 范围说明：本次复审只覆盖 D157 虚拟滚动相关文件。工作区同时存在与虚拟滚动无关的并行改动（@我 指示器重构、用户名片配置、Popup 遮罩、双 adapter 持久化测试等），未纳入本评审；其中 `atMeIndicator.enabled` 默认值由 true 改为 false、`maxMemberPreview` / `member-click` / `view-all-members` / `#at-me-board` 被移除属公开行为变更，需按独立任务另行确认。

---

## 一、验证方式与基线

```bash
# 现有相关测试（评审基线，全绿）
cd packages/uikit-im && pnpm exec vitest run src/modules/chat/message-list
# → 3 files / 30 tests passed（初审基线；复审后为 6 files / 54 tests，见上方复核补充）
```

复现 P1 的方式（以下为初审时的失败断言，修复后这些断言已全部通过，保留作为回归口径）：复制 [message-virtual-list.test.ts](../packages/uikit-im/src/modules/chat/message-list/message-virtual-list.test.ts) 顶部的 `mountList / flushWork / triggerResize` harness（L20-L156），追加下列 3 条用例即可（临时文件跑完即删）：

```ts
// 前置：20 行 × 100px、视口 400、initialScrollTop 800、fixedScrollHeight 1800
// prepend 5 行后 preserveScrollPosition(800, 1800) → 锚点恢复到 1300

// R1-a 外部滚动（不触发 wheel/touchmove，例如拖滚动条 / 键盘）
mounted.state.scrollTop = 500
mounted.list.dispatchEvent(new Event('scroll'))
await flushWork()
expect(mounted.state.scrollTop).toBe(500)   // 实际 1300

// R1-b 程序置底（点击输入框 / 发送消息后的路径）
mounted.componentRef.value?.scrollToBottom()
await flushWork()
expect(mounted.state.scrollTop).toBe(1400)  // 实际 1300

// R1-c 引用定位
mounted.componentRef.value?.scrollToIndex(2)
await flushWork()
expect(mounted.state.scrollTop).toBe(200)   // 实际 1300
```

> 说明：jsdom 不做真实布局，但 R1 的释放逻辑不依赖布局，结论是确定的；R2/R3 建议在 demo 里用 compact 密度 + 101 条会话手测确认。

---

## 二、P1 · prepend 锚点没有释放生命周期（R1）

### 2.1 现象

一次历史加载成功后（`preserveScrollPosition` 帧把 `anchorActive = true`），只要没有新的 items 变化、也没有 wheel/touchmove：

1. 用户拖滚动条或键盘翻页 → 下一次 `measure` 把位置拽回锚点；
2. 点击输入框 / 发送消息 / 点「新消息」条触发 `scrollToBottom()` → 写完底部后被下一次 `measure` 回退；
3. 引用定位 `scrollToIndex()` → 同样被回退。

第 2 条正是 D157 现象里的「点击输入框或程序置底后断档」，只是在「先上翻加载过历史」之后才出现，所以容易在直接组件 story 里漏测。

### 2.2 证据（当前工作区行号）

- 锚点状态与释放路径：`message-virtual-list.vue:96-101`（状态）、`:107-137`（capture，L116 早退守卫）、`:311-318`（`cancelPendingBottom` 是唯一常规释放入口）；
- 置真点：`:260-271`，只有 `pendingIntent === 'preserve'` 且 `restoreAnchor()` 成功时 `anchorActive = true`；
- 无条件优先恢复：`:211-216`

  ```ts
  if (anchorActive && restoreAnchor()) {
    syncFromDom()
    return          // ← 跳过下面的 shouldFollow 置底
  }
  if (shouldFollow)
    scrollToBottom()
  ```

- `scrollToBottom()`（`:274-285`）与 `scrollToIndex()`（`:287-298`）都**不释放**锚点；
- items watcher 的释放条件过窄（`:107-116`）：只有「旧首项仍在新列表 index 0」才释放，prepend 之后该条件不再成立。

### 2.3 额外放大项

- `loadMoreHistory()` 在**失败 / 空结果**时也会调用 `preserveScrollPosition`（`message-list.vue:374-378`）；若已有存活候选，这会延续旧锚点。没有已捕获候选时 `restoreAnchor()` 返回 false，不会单独把锚点点亮。
- 候选只在第一次 prepend 时抓取（`anchorCandidates.length > 0` 早退），后续 prepend 不刷新，锚点偏移可能越拖越远。

### 2.4 修复方案草案（保持公开 API 不变）

```ts
function releaseAnchor() {
  anchorActive = false
  anchorCandidates = []
}

// 1) 新滚动意图优先，入口即释放
function scrollToBottom() { releaseAnchor(); /* ... */ }
function scrollToIndex(index) { releaseAnchor(); /* ... */ }

// 2) 程序写入记账，滚动事件里区分「外部滚动」
let programmaticScrollTop = Number.NaN

function writeScrollTop(el: HTMLElement, value: number) {
  programmaticScrollTop = value
  el.scrollTop = value
  syncFromDom()
}

function onScroll(event: Event) {
  syncFromDom()
  const el = listRef.value
  if (anchorActive && el && Math.abs(el.scrollTop - programmaticScrollTop) > 1)
    releaseAnchor()
  emit('scroll', event)
}

// 3) 测量优先级：置底/定位意图 > 锚点恢复
if (shouldFollow)
  scrollToBottom()
else if (anchorActive && restoreAnchor())
  syncFromDom()
```

注意两点，别把已有能力修没了：

1. **不要 restore 完立刻清锚点**——现有用例「prepend 新行在恢复后实测变高时按同一锚点再次校正」（`message-virtual-list.test.ts:274-293`）依赖同一锚点在后续测量里继续校正；建议按「外部滚动 / 新意图 / 稳定 N 帧」释放，或只在 restore 结果与上次一致时开始计帧。
2. `cancelPendingBottom` 现在同时承担「取消吸底」和「释放锚点」两个职责，建议拆成两个函数，避免语义耦合。

### 2.5 必须补的回归用例

| 用例 | 断言 |
| --- | --- |
| 锚点激活后外部滚动（scroll 事件，无 wheel/touchmove） | 停在用户位置，不被拽回 |
| 锚点激活后 `scrollToBottom()` | 落到真实底部 |
| 锚点激活后 `scrollToIndex(n)` | 落到目标偏移 |
| 锚点激活后实测变高二次校正（已有） | 仍按同一锚点校正 |
| wheel/touchmove 取消吸底（已有语义） | 锚点同步释放，不重复回滚 |

---

## 三、P2 · 其他功能性问题

### 3.1 虚拟模式写死 gap/padding，密度主题失效（R2）

- 普通模式：`message-list.vue:100-113` 用 `var(--uikit-message-gap,16px)` / `var(--uikit-message-padding,12px)`；
- 虚拟模式：`message-list.vue:927-934` 传 `:gap="messageGap ?? 16"` / `:padding="messagePadding ?? 12"`；
- 主题密度会改写这两个变量：
  - `compact`：gap 8 / padding 12（`packages/uikit-core/src/theme/index.css:498-499`）；
  - `normal`：gap 16 / padding 12（`:518-519`）；
  - `comfortable`：gap 16 / padding 20（`:538-539`）。

后果：切换密度后跨 100 条阈值时消息间距/内边距跳变。虚拟列表内部几何与其硬编码 CSS 仍一致；这里确定的问题是**主题与普通/虚拟两种模式不一致**，不能仅据此推断内部几何误差累积。

建议：未显式配置时从容器 `getComputedStyle` 解析 `--uikit-message-gap/-padding`（mount + 密度/容器 resize 时重读），再传给虚拟列表；或把 padding/gap 改由 CSS 承载、组件只测一次实际占位。

### 3.2 跨 100 条阈值切换不保滚动位置（R3）

`enableVirtual`（`message-list.vue:88-91`）切换时只有 `scrollToBottom()` 一条通路：

- 用户在 100 条会话中上翻阅读，来一条消息变 101 → 虚拟列表以 `scrollTop = 0` 挂载，回到顶部（只有「在底部 / 自己发送」才触发置底）；
- 多选删除把 101 删到 100 → 普通列表挂载在顶部，阅读位置丢失。

建议：切换前记录首个可见项（key + 相对偏移），切换后按 `scrollToIndex` + 偏移恢复；计划 §13.2 的「100 条阈值双向切换」验收项补「保留阅读位置」。

### 3.3 300 条封顶后加载历史是空操作（R4，store 层）

- `prependMessages` 合并排序后 `trim = merged.slice(-maxMessageCount)`，保留**最新** 300 条（`packages/uikit-im/src/store/message.ts:105-109`、`:297-316`）；
- 已有 300 条时再前置更老的历史，被裁掉的恰好是刚拉回来的这一页（比现有最老消息更老）；
- 表现：触顶「加载中」但不出现内容，cursor 已推进、`hasMoreHistory` 仍为 true，可反复触顶形成空转请求。

这同时说明计划 §9.3 / story 里「满额 prepend 会裁掉旧消息、锚点可能不存在」的场景在真实 store 里不会发生（真实是「新历史全被裁」）。**这条不是本次重构引入的**，已独立登记为 TECH-DEBT **D160**；需先确定策略：满额时允许临时超出上限 / 保留可视窗口上下各 N 条 / 前端不再继续翻页并明确提示。

---

## 四、P3 · 健壮性与性能

1. **trim 无位置补偿（R5）**：`captureAnchor` 的 `firstOldIndex <= 0` 早退把「头部被裁」排除在锚定之外，加上 `overflow-anchor: none`（`message-virtual-list.vue:413`），满额后每来一条消息就裁一条旧消息，上翻阅读的用户会看到内容整体上移一格；且 `preserveScrollPosition` 只在历史加载后调用，trim 路径根本没有恢复入口。建议：头部裁剪（old first 消失但首个可见项仍存活）也纳入锚定，并在 items 变化后按「原在底部→置底，否则保持首个可见项」处理。
2. **锚点跨会话残留（R6）**：切会话时旧候选 key 不会失效（items 变化时旧首项 index 为 -1 走早退），`anchorCandidates` 非空会阻断新会话的首次抓取，新会话第一次历史加载退化为 scrollHeight 差值兜底。建议在会话切换（或 items 首项 ID 大范围变化）时 `releaseAnchor()`。
3. **内容变短后未显式同步 scrollTop**：`measureRows` 只在跟随/恢复时 `syncFromDom()`；trim/删除导致 `scrollTop > max` 时依赖浏览器自行钳制并发 scroll 事件，否则内部坐标停在越界值（可见范围/占位失真）。建议 items 变化后补一次 `syncFromDom()`。
4. **测量冗余**：`measureRows` 每次范围变化都用 `querySelectorAll` + 逐行 `getBoundingClientRect` 重测全部已渲染行（`message-virtual-list.vue:192-217`），而 RO 已覆盖「行变高」。滚动时等于每帧一次强制布局。建议只测 `heightByKey` 缺失的行，变化交给 RO。
5. **两个 atBottom 事实源**：父组件 `onVirtualScroll` 自算 `isAtBottom`（`message-list.vue:179-189`），子组件内部还有 `arrivedState.bottom`；程序滚动/测量跟随不保证同步 emit，未读累计依赖父组件那份副本。建议子组件暴露 `isAtBottom` 或 emit `bottom-change`，收敛成一个源。
6. **容器样式与普通模式不齐**：虚拟容器缺 `overscroll-behavior-y: contain`（普通容器见 `message-list.vue:1104-1113`），H5 触顶可能冒泡成页面原生刷新/橡皮筋。
7. **`pendingIntent` 单槽**：bottom / index / preserve 互相覆盖时静默丢弃前一个请求（如历史加载 in-flight 时发送消息）。概率低，但建议注释说明优先级或改成队列/代次。
8. **dev 重复 key 告警**跑在 `buildVirtualOffsets` 里（`virtual-list.utils.ts:29-30`），每次 `heightVersion` 变化都执行 `new Set(keys)` 并可能刷屏；建议只在 items 变化时检测一次。

---

## 五、附：chatroom 的 `virtual-list.vue`（R9，非本次改动）

`packages/uikit-chatroom/src/components/virtual-list.vue:47-55` 在 offset 里对 `i > 0` 加了一次 `gap`，而实测行高 `getBoundingClientRect().height` 已包含 CSS 的 `padding-bottom: gap`（`:178-180`），等于 **gap 计两次**。严格口径：offsets 总量为 `sum(实测行高) + (n-1)*gap`；相对“每行实测已含 gap”的全量 DOM 多 `(n-1)*gap`，不能把 `(2n-1)*gap` 笼统称为超出量。另外行高缓存按 index 存、靠调用方 `resetHeights()` 兜 prepend，头部 trim 时会错位。后续按 D156 抽公共虚拟列表组件前需要一起校准。

---

## 六、修复顺序建议

1. **R1 锚点释放**（P1）：加 `releaseAnchor()` + 程序写入记账 + 测量优先级 + 5 条回归，先恢复「程序置底/定位/用户滚动」的正确性；
2. **R2 密度变量**：虚拟模式改为读取真实主题值，消除跨阈值视觉跳变；
3. **R3 阈值切换保位**：切换前后记录/恢复首个可见项；
4. **R4 store 满额 prepend**：单独登记技术债，先定产品策略再改；
5. **R5/R6/R7/R8**：随下一轮虚拟列表打磨一起处理，R9 随 D156 公共组件处理。

## 七、验收补充（相对计划 §13.2）

- 上翻加载历史成功后：点击输入框、发送消息、引用定位、拖滚动条、键盘翻页，位置都要正确（R1）；
- compact / comfortable 两种密度下 99↔101 切换无间距跳变（R2）；
- 100↔101 双向切换保留阅读位置（R3）；
- 300 条满额时触顶加载历史有可见结果，且不产生空转请求（R4）；
- 满额持续收消息时，上翻阅读位置不随头部裁剪漂移（R5）。

## 八、评审边界

- 本次只做评审与复现，**未修改任何实现**；临时测试文件已删除，`git status` 与评审前一致。
- 未覆盖真实浏览器布局、H5 键盘/触屏矩阵和性能对照；R1 之外的结论仍以计划 §13.3 的浏览器实测为准。
