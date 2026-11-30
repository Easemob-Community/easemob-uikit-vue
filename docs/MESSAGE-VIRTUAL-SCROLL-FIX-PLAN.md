# 大量消息虚拟滚动修复设计执行计划

> 状态：**复审修复与自动验证完成；真实压测进入会话时上滑空白仍待定位**（2026-11-30）。初次实现后，独立 review 发现的锚点生命周期、密度间距、阈值切换保位、trim/跨会话与测量边界问题已修复；消息目录 55 项测试通过。满额 prepend 策略独立为 D160，chatroom gap 问题不在本轮。用户真实反馈明确了“后台持续收消息时进入会话再上滑”的未通过场景，D157 保持未关项；不能因本地压力采样未复现就宣称空白已解决。
> 对应技术债：TECH-DEBT D157。
> 关联 skill：`uikit-message-rendering` / `uikit-component-authoring` / `uikit-h5-adaptation` / `uikit-release-build`。
> 推荐路线：现有 `EmMessageVirtualList` 原生重构，不新增运行时依赖，不改变公开 API。

---

## 一、背景与结论

当前大量群消息下出现两类高频问题：

1. 自己发送消息后，列表不能自动置底。
2. 点击输入框或程序置底后，消息区域出现断档/空白；用户手动滚动一下，消息立即恢复。

只读排查确认，问题不是 SDK 发送失败，而是消息追加判定、虚拟列表滚动坐标和变高测量三组缺陷叠加：

- `packages/uikit-im/src/modules/chat/message-list/message-list.vue:214` 只监听 `messages.length`；store 默认最多保留 300 条，满额后新增一条、裁掉一条，长度不变，发送置底和接收未读统计都不再触发。
- `packages/uikit-im/src/modules/chat/message-list/message-virtual-list.vue:189` 把内部滚动位置写成 `scrollHeight`，而浏览器真实最大 `scrollTop` 是 `scrollHeight-clientHeight`。DOM 已在底部时，赋值后真实位置不变，可能没有新 `scroll` 事件，错误内部坐标会一直保持到用户手动滚动。
- `message-virtual-list.vue:59-125` 的偏移和占位没有统一计入 `gap`；`:153-166` 的实测高度又包含随当前渲染末项变化的 padding。大量、变高消息下，可见区和占位误差持续累积。
- 普通列表已有内容尺寸补偿，但 `message-list.vue:301-303` 在虚拟模式下直接跳过；虚拟列表又直接读取非响应式 `clientHeight`，输入区、键盘、窗口或字体变化后不会自动重算。

**结论：分别修复“新消息识别”和“虚拟列表几何/滚动状态”，不能只在发送成功后补一次 `scrollToBottom()`，也不能靠加大 buffer 掩盖。**

---

## 二、目标、非目标与约束

### 2.1 目标

- 默认 300 条封顶后，自己发送仍始终置底；他人消息仍遵循“底部跟随、上翻累计未读”。
- 程序置底、输入框聚焦、输入区高度变化后，内部滚动坐标始终与真实 DOM 一致。
- 消息高度、间距、容器 padding 只计算一次，不再出现随消息数累积的几何漂移。
- 图片、视频、流式文本、编辑、字体缩放和文本换行导致同 key 变高时，可见区和底部跟随能自动修正。
- 历史前置、引用定位、普通/虚拟模式切换、卸载和切会话不发生旧任务写回或 observer 泄漏。
- 滚动期避免每次全量扫描，保持 DOM 数量只与视口和 buffer 有关。

### 2.2 非目标

- 不改变 `virtualScrollThreshold`、`maxMessageCount`、默认 buffer、消息布局和插槽行为。
- 不替换消息 store，不改变 SDK 发送/接收链路，不引入新的消息事件类型。
- 不通过调大 `maxMessageCount` 规避长度不变问题。
- 不处理虚拟列表固有的“离屏内容不在 DOM”限制，例如浏览器全文查找和辅助技术无法访问全部历史消息。
- 不在本轮发布版本或修改 CHANGELOG；实施完成且验证通过后再单独决定发版。

### 2.3 公开契约约束

`EmMessageVirtualList` 已由 `packages/uikit-im/src/modules/chat/index.ts:8` 公开导出，不能只按聊天页内部组件处理。

必须保持兼容：

- 现有 props：`items / estimateHeight / buffer / keyField / gap / padding`。
- 现有事件：`scroll / reach-top / reach-bottom`。
- 默认插槽的 `{ item, index }` scope。
- 暴露方法：`scrollToBottom / scrollToIndex / preserveScrollPosition` 和 `listRef`。
- `EmMessageList`、`EmChat` 的 props/emits/slots 不变。

新增的追加判定和几何函数均为模块私有，不进入 barrel、resolver 或 auto-imports。

---

## 三、路线比较与选择

### 3.1 路线 A：现有组件原生重构（采用）

将修复拆成消息追加判定、虚拟几何纯函数、滚动状态同步、批量尺寸测量四层。

优点：

- 无新增依赖和包体成本。
- 公开 API 不变，修改范围集中在现有消息列表模块。
- 默认 300 条下主要解决正确性，自定义数千条时也能降低滚动 CPU 开销。
- 可保留现有消息插槽、时间分割线、历史提示和定位行为。

成本：需要自行覆盖变高、prepend、底部跟随、定位等边界，测试量中等。

### 3.2 路线 B：成熟虚拟列表库替换（暂不采用）

先用独立 spike 验证候选库，再决定是否替换。候选库必须实测：

- Vue 插槽和稳定 key。
- 动态高度与 ResizeObserver。
- prepend 后的滚动锚定。
- 程序置底和 `scrollToIndex`。
- 卸载清理、H5 和大量消息性能。

不直接采用的原因：新增依赖并不能自动解决聊天的底部跟随、历史前置和公开组件适配，主要测试成本仍在；同时会增加包体和长期依赖治理成本。

---

## 四、总体设计

```text
store 消息数组变化
  └─ 追加判定（会话 + 尾部身份，不再只看 length）
      ├─ 真正尾部追加：自己发送置底 / 底部跟随 / 上翻未读
      └─ prepend、状态替换、流式更新：不进入新消息置底

虚拟列表
  ├─ key → 内容行高 Map（非响应式存储，批次版本触发）
  ├─ items + 行高 + gap + padding → offsets / totalHeight
  ├─ 真实 scrollTop + viewportHeight → 二分可见范围
  ├─ 行 ResizeObserver / 容器 ResizeObserver → rAF 批量测量
  └─ 程序滚动 → 写 DOM 后重新读取真实 scrollTop
```

核心原则：

1. **真实 DOM 是滚动位置的唯一事实来源。**
2. **消息 key 是行高缓存和历史锚点的唯一身份。**
3. **offsets 只在数据或行高批次变化时重算，不随每次滚动重算。**
4. **所有异步测量、置底和恢复任务都可取消，卸载后不得写回。**

---

## 五、消息追加判定设计

### 5.1 私有接口

建议新增 `packages/uikit-im/src/modules/chat/message-list/message-append.utils.ts`：

```ts
interface MessageAppendSnapshot {
  conversationId: string
  firstId: string
  lastId: string
  lastTimestamp: number
  previousIds: ReadonlySet<string>
}

interface MessageAppendResult {
  appended: UiMessage[]
  nextSnapshot: MessageAppendSnapshot
}

function resolveMessageAppend(
  previous: MessageAppendSnapshot | undefined,
  currentMessages: readonly UiMessage[],
  currentConversationId: string,
): MessageAppendResult
```

消息身份继续复用 `msgLocalId || msgServerId` 的稳定口径，避免发送成功替换后身份翻转。

### 5.2 判定规则

1. **会话变化**：`appended=[]` 并重建快照。首屏置底仍由现有会话 watch 负责，避免重复滚动。
2. **尾 ID 不变**：不进入新消息置底。
   - 首 ID、尾 ID 和长度均未变时复用快照，`O(1)` 早退，覆盖发送状态、上传进度和流式更新。
   - 首 ID 或长度变化时，可能为 prepend/delete/trim，重建 ID 快照但不触发追加滚动。
3. **尾 ID 变化，前次尾 ID 仍存在**：从后向前找到前次尾 ID，取其后缀。批量追加可精确得到 `appended.length`。
4. **前次尾 ID 已被 trim**：使用 `previousIds` 和 `lastTimestamp` 过滤新尾部，避免把同时前置的历史计入未读。
   - 无法可靠判断时，自己发送的最后一条仍必须保留置底语义。
   - 他人消息未读数使用保守值；该场景必须有专门测试，不能悄悄按 0 处理。
5. **滚动行为保持现有产品语义**：
   - 最后一条追加消息是己方消息：始终置底。
   - 他人消息且用户原在底部：置底。
   - 他人消息且用户已上翻：`unreadNewCount += appended.length`。

### 5.3 接入方式

- `message-list.vue` 不再以 `watch(() => messages.value.length)` 作为新消息入口。
- watch 消息数组引用/尾部身份，并调用纯函数；纯函数之外不另存一套追加判定逻辑。
- 前置历史仍由 `loadMoreHistory()` 自己恢复滚动位置，不依赖新消息 watch。
- 流式 `fullText` watch 可以保留，但程序置底统一走虚拟列表合并后的调度，避免重复读写布局。

---

## 六、虚拟几何模型设计

### 6.1 私有接口

建议新增 `packages/uikit-im/src/modules/chat/message-list/virtual-list.utils.ts`：

```ts
interface VirtualGeometry {
  offsets: number[]
  totalHeight: number
}

interface VirtualRange {
  start: number
  end: number
  paddingTop: number
  paddingBottom: number
}

function buildVirtualOffsets(
  keys: readonly string[],
  heightByKey: ReadonlyMap<string, number>,
  options: { estimateHeight: number, gap: number, padding: number },
): VirtualGeometry

function findVirtualRange(input: {
  offsets: readonly number[]
  totalHeight: number
  scrollTop: number
  viewportHeight: number
  buffer: number
}): VirtualRange
```

`start` 为包含索引，`end` 为排他索引。

### 6.2 统一计算规则

- `offsets[0] = padding`。
- 第 `i` 项使用 `heightByKey.get(key) ?? estimateHeight`。
- 第 `i` 项仅在 `i < items.length-1` 时追加一次 `gap`。
- `totalHeight = offsets[items.length] + padding`。
- `paddingTop = offsets[start]`。
- `paddingBottom = totalHeight - offsets[end]`。
- 时间分割线、历史提示和消息气泡统一按 key 计算，不写特殊分支。
- 原滚动容器 CSS padding 移入该几何模型，不能一边保留 CSS padding、一边再计入 offsets。

任意范围必须满足：

```text
paddingTop
+ 渲染项几何高度（每项实测或估算，并按全局位置计算 gap）
+ paddingBottom
= totalHeight
```

### 6.3 查找规则

- 对 iOS 橡皮筋或异常程序值，几何计算使用钳制后的滚动坐标；真实状态仍按 DOM 记录。
- 起点：二分找到 `scrollTop` 所在项，再向前扩 `buffer`。
- 终点：只扫描视口覆盖项，再向后扩 `buffer`。
- 空列表、单项、总高不足一屏、scrollTop 超出总高都必须返回合法范围。

### 6.4 key 约束

重复 key 会同时破坏 Vue 复用、行高缓存和历史锚定：

- 开发环境通过 `logger.warn` 告警，不抛错中断生产消息流。
- 发送中到发送成功继续保证 localId 优先，防止 key 翻转。
- 不通过自动拼索引掩盖重复 key，因为这会在 prepend 后再次错位。

---

## 七、滚动状态与程序置底设计

### 7.1 单一同步入口

组件内部统一实现 `syncFromDom()`：

1. 如需程序滚动，先写 `el.scrollTop`。
2. 立即重新读取浏览器钳制后的 `el.scrollTop`。
3. 用真实值更新响应式 `scrollTop`。
4. 用真实 `scrollTop/clientHeight/scrollHeight` 推导 top/bottom。

禁止再出现：

```ts
scrollTop.value = listRef.value.scrollHeight
arrivedState.value.bottom = true
```

`reach-top/reach-bottom` 继续只在真实状态变化时上报。

### 7.2 置底调度

- `scrollToBottom()` 保持公开签名不变。
- 在 `nextTick + requestAnimationFrame` 后执行，连续调用合并到同一帧。
- 每帧重新读取最新 `scrollHeight`，不缓存上一次目标。
- 写入后通过 `syncFromDom()` 读取真实位置，解决“真实位置没变、没有 scroll 事件”的持久空白。
- 快速连续发送只执行最后一帧的置底，不为每条中间状态重复滚动。
- 卸载或会话代次变化时取消未执行任务。

### 7.3 定位与普通滚动

- `scrollToIndex(index)` 使用 offsets 计算目标，调用后同样 `syncFromDom()`。
- 父组件执行引用定位时，必须等待可见项实际渲染后再查询 `data-msg-id`，不能假设一次 nextTick 已完成虚拟范围更新。
- 原生 `onScroll` 只读取真实状态并 emit，不直接执行全量 offsets 重算。

### 7.4 用户阅读意图

- `wheel/touchmove` 取消尚未执行的自动吸底任务。
- 行高或视口变化后，只在“原位于底部”或“存在有效待吸底请求”时重新贴底。
- 用户已上翻阅读时，媒体加载不得把他强制拉回底部。
- 自己发送仍保持始终置底，这是现有产品语义，不因用户上翻而悄悄改变。

### 7.5 原生滚动锚定

虚拟容器评估使用 `overflow-anchor: none`，避免浏览器原生 scroll anchoring 与手动 prepend 补偿叠加。

- 支持该属性的浏览器：手动锚点恢复是唯一补偿来源。
- 不支持的浏览器：属性自然忽略，不引入 polyfill。
- 必须通过 prepend 对照测试确认没有双重补偿或位置跳变。

---

## 八、行高与视口测量设计

### 8.1 缓存结构

- 使用非响应式 `Map<string, number>` 保存 key→内容高度。
- 使用独立响应式 `heightVersion`；一批测量只在确有变化时递增一次。
- 只有高度差 `>0.5px` 才写入，避免亚像素抖动造成无限重算。
- items 更新时修剪不存在的 key，防止跨会话和长期运行缓存增长。

offsets computed 依赖 items、`heightVersion`、gap、padding、estimateHeight，不依赖 scrollTop。

### 8.2 行高测量

- 单个 ResizeObserver 观察当前渲染行；可见范围变化时重绑。
- 行是否包含 gap 由全局 `index===items.length-1` 决定，不再使用依赖当前渲染末项的 `:last-child`。
- `getBoundingClientRect()` 测得的高度必须剥离已知 gap，缓存只保存内容高度。
- 使用 `data-virtual-key` 关联测量结果，不能在 rAF 后继续用旧 index 查 items，避免数据移位后把高度写给错误消息。
- 不在每行测量时调用 `getComputedStyle()`；gap 是组件已掌握的值，避免额外样式计算。

### 8.3 视口测量

另一个 ResizeObserver 观察滚动容器：

- 更新响应式 `viewportHeight`。
- 覆盖输入框 autoGrow、H5 键盘、窗口 resize、字体缩放和侧栏宽度变化。
- 原在底部时，视口缩矮/增高后重新计算并跟随。
- 用户上翻时只更新可见范围，不改变阅读位置。

### 8.4 调度与清理

- 行和容器 observer 回调都通过同一 rAF 队列批量处理。
- 禁止在 observer 回调中同步写布局并立即再次测量，规避 `ResizeObserver loop limit exceeded`。
- 卸载时断开两个 observer、取消全部 rAF、移除 wheel/touchmove 监听。
- 普通模式的 content observer 改为随 `contentRef` 重绑，覆盖跨越 100 条阈值后 DOM 重建，不再只在父组件 onMounted 绑定一次。

---

## 九、历史前置与滚动锚点

### 9.1 为什么不能只用 scrollHeight 差值

当前 `preserveScrollPosition(prevScrollTop,prevScrollHeight)` 按新增 scrollHeight 补偿。前置项刚从估算高度变为实测高度时，总高会再次变化，仍可能出现二次跳动。

### 9.2 key 锚点设计

不新增公开方法，组件内部在 items 更新前记录：

- 首个实际可见项及后续少量候选 key。
- `anchorOffset = scrollTop - offsets[anchorIndex]`。

现有 `preserveScrollPosition()` 被调用时：

1. 优先找到第一个仍存活的候选 key。
2. 使用 `offsets[newIndex] + anchorOffset` 恢复。
3. 写 DOM 后调用 `syncFromDom()`。
4. 所有候选 key 都被 trim 时，才回退到 scrollHeight 差值。

候选 key 不能只取 buffer 起点，应取真实视口中的首个可见项，避免缓冲区变化影响恢复。

### 9.3 满额 prepend

300 条满额时 prepend 会裁掉部分旧消息，原锚点可能不存在：

- 使用首个仍存活的候选 key。
- 全部不存在时回退 scrollHeight 差值，并用测试固定结果。
- 文档和验收不能声称“任何 trim 情况下都能像素级不变”。

---

## 十、性能评估

### 10.1 复杂度对比

以下 `n` 为包含时间分割线/历史提示的总项数，`k` 为视口和 buffer 实际渲染项数。

| 路径 | 当前实现 | 推荐实现 |
| --- | --- | --- |
| 普通滚动 | 可见区累加 + paddingBottom 累加，约 `O(n)` | offsets 不重算；二分起点 + 有限终点，约 `O(log n + k)` |
| 数据变化 | 可见区和占位多次全量累加 | offsets 重算 `O(n)`；典型追加可从尾部快速定位前次尾 ID |
| 行高批次变化 | 多个响应式 key 写入，可能重复触发计算 | 可见行测量 `O(k)`，每批一次版本更新，offsets `O(n)` |
| 连续程序置底 | 多层 nextTick，可能重复读写布局 | 每帧合并一次，读取真实 DOM |
| DOM 数量 | `O(k)` | 保持 `O(k)` |
| 内存 | items + 高度缓存 | offsets、key Map、追加 ID 快照均 `O(n)`，缓存随数据修剪 |

### 10.2 实际收益判断

- 默认 300 条时，当前每次几百次累加通常不是首要瓶颈；**本轮首要收益是消除空白和不置底，其次才是减少滚动 CPU。**
- 自定义 `maxMessageCount` 到数千条后，滚动期从全量扫描降为二分和有限项计算，收益才会明显。
- offsets 和 ID 快照会增加线性内存，但默认 300 条很小；大量配置下仍需评估，不能宣称零成本。
- ResizeObserver 会增加可见行观察成本，但它替换了不完整的被动测量；通过单 observer、批量回调和 0.5px 容差控制开销。
- 连续图片加载或流式增高时，offsets 仍可能达到每帧 `O(n)`。首版通过 rAF 合并限制频率；若 2000 条压测超预算，再评估分块前缀和或 Fenwick 树，不在首版提前引入复杂数据结构。

### 10.3 性能验收目标（不是当前实测结果）

- 300 条连续滚动 10 秒，无程序置底后的持久空白，无列表相关 `>50ms` Long Task。
- 2000 条压力场景只验证复杂度和 DOM 上限，不作为默认配置性能承诺。
- 滚动期间 offsets 不重算；DOM 数不随已经滚过的历史项数量持续增长。
- 同设备、同数据、同 buffer 对比修复前后，记录 p50/p95 脚本耗时和最长任务。
- Chrome Performance 分开记录：
  1. 纯滚动处理。
  2. ResizeObserver/rAF 测量。
  3. 首次进入会话与程序置底。
- 不用包含图片网络下载的总耗时评价虚拟列表算法。

---

## 十一、隐藏问题与处理矩阵

| 风险 | 可能表现 | 处理与验收 |
| --- | --- | --- |
| 图片、流式文本、编辑导致同 key 变高 | 缓存过期、空白或跳动 | 行 RO；测同 key 增高和缩矮 |
| ResizeObserver 写回循环 | 控制台警告、掉帧 | 0.5px 容差 + rAF 批处理 + 每批一次版本更新 |
| prepend 后估算变实测 | 视口二次跳动 | key 锚点优先，scrollHeight 差值仅兜底 |
| 满额时前次尾 ID 被裁 | 批量未读少计或误计 | previousIds/timestamp 测试；保守计数不影响己方置底 |
| 快速滚动或小消息远低于估算高度 | buffer 覆盖不足，短暂白帧 | 先保证坐标正确，再测 buffer=5； overscan 调整单独评估 |
| key 重复或发送替换 key 翻转 | 高度错配、气泡复用错误 | 开发告警；localId 身份保持稳定 |
| 普通/虚拟模式双向切换 | observer 和 DOM 引用失效 | 100 条阈值双向测试，ref 驱动重绑 |
| 用户上翻时媒体加载 | 被强制拉回底部 | 仅底部/待吸底跟随，用户手势取消 |
| rAF 与卸载/切会话竞争 | 旧会话写入新列表、泄漏 | 会话代次校验 + 卸载清理测试 |
| 原生锚定与手动补偿叠加 | prepend 后双倍位移 | overflow-anchor 对照测试 |
| scrollToIndex 后 DOM 尚未更新 | 引用定位找不到目标 | 等待可见范围实际渲染后再查询 |
| jsdom 不做真实布局 | 单测通过但浏览器仍错位 | 纯函数和 mock 之外必须浏览器手测 |
| 大 maxMessageCount | offsets/Map/ID 快照内存增加 | `O(n)` 有界缓存，2000 条压测，不承诺无限扩展 |
| 离屏内容不可搜索/读屏 | 既有可访问性限制 | 明示边界，不宣称本轮解决 |
| 并发图片加载持续变高 | 多次贴底、滚动帧抖动 | 每帧合并；只在底部跟随；用户可取消 |

---

## 十二、TDD 实施任务

### Task 1：消息追加判定

**文件：**

- 新建 `message-append.utils.ts` 和对应测试。
- 修改 `message-list.vue` 的新消息 watch。

先写失败测试：

1. 299→300 正常追加。
2. 300→300 trim 后己方发送仍识别追加。
3. 一次批量追加多条，未读数准确。
4. prepend 尾 ID 不变，不置底、不计未读。
5. 发送成功替换同 localId，不重复置底。
6. 前次尾 ID 被 trim 的兜底行为。
7. 首尾 ID 和长度不变时复用快照，不重建 ID Set。

实现后验证：自己发送必置底；他人消息只在底部跟随；prepend 不增加未读。

### Task 2：几何纯函数

**文件：**新建 `virtual-list.utils.ts` 和对应测试。

先写失败测试：

- 0/1/N 项。
- padding/gap 首尾只计一次。
- 未测和实测行高混合。
- 首屏不足一屏、底部、scrollTop 超总高。
- start/end 排他边界和 buffer。
- 重复 key 开发告警。

实现后验证所有范围的几何高度之和等于 totalHeight。

### Task 3：组件滚动与测量

**文件：**修改 `message-virtual-list.vue`，新增组件测试。

关键 jsdom 用例：

- 已位于 `scrollTop=800`、`scrollHeight=1200`、`clientHeight=400`，赋值为 1200 后仍保持 800 且不派发 scroll；组件仍按真实 800 计算可见区。
- 同 key 从 80→160、160→60，offsets 和底部跟随正确。
- 视口从 400→300 后可见范围重算。
- 同一帧连续两次置底只执行最后一次。
- 卸载后 observer/rAF 不再回调。
- key 被修剪后缓存不再保留。

### Task 4：历史、定位与模式切换

**文件：**修改 `message-virtual-list.vue`、`message-list.vue` 和现有 story。

- 接入内部 key 锚点恢复。
- 普通模式 observer 随 contentRef 重绑。
- 引用定位等待可见项真实渲染。
- 扩充 `message-virtual-list.story.vue`：真实文本、变高行、追加、prepend、程序置底、300 条 trim，不改变 story 的 props 契约。

### Task 5：门禁与技术债回收

只有全部测试、构建和浏览器手测通过后才勾选 D157。

---

## 十三、验证矩阵

### 13.1 自动验证命令

```bash
(cd packages/uikit-im && pnpm exec vitest run src/modules/chat/message-list)
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit
pnpm -F @easemob-community/uikit-im build
(cd apps/demo && pnpm exec vue-tsc --noEmit)
```

根级 vitest 对 `.vue` 套件存在 TECH-DEBT D153 的已知限制，组件测试按包目录运行，不用根级全量命令替代门禁。

### 13.2 浏览器功能矩阵

| 场景 | 预期 |
| --- | --- |
| 99→100→101 | 普通/虚拟切换无空白，置底正确 |
| 299→300→301 | 长度封顶后自己发送仍置底 |
| 底部点击输入框 | 无持久空白，无需手动滚动恢复 |
| 连续快速发送 | 最终只展示最新底部，无中间过期任务 |
| 他人消息，用户在底部 | 自动跟随 |
| 他人消息，用户上翻 | 不强制拉回，未读准确 |
| 多行输入 autoGrow/清空回缩 | 视口变化后可见区和底部正确 |
| 图片/视频延迟加载 | 高度修正，不出现断档 |
| 流式消息持续增高 | 底部跟随，上翻不打扰 |
| prepend 历史 | 当前阅读项尽量稳定，不触发新消息未读 |
| 满额 prepend 且锚点被裁 | 回退行为符合测试，不白屏 |
| 引用定位 | 目标渲染后居中并高亮 |
| 100 条阈值双向切换 | observer 和事件无失效、无泄漏 |
| H5 键盘弹起/收起 | 无空白，无最后消息遮挡 |
| 反复切会话/卸载 | 无旧 rAF 写回和 observer 泄漏 |

### 13.3 性能验证

- 同一组 300/2000 条变高文本分别跑修复前后 Performance 录制。
- 记录滚动脚本 p50/p95、Long Task、可见 DOM 峰值、observer/rAF 次数。
- 图片网络耗时单独标记，不混入算法对比。
- 性能数据未实测前，不将本文目标改写成“已优化多少百分比”。

---

## 十四、实施边界与回收标准

- 实施过程中若需要改变公开 props/emits/方法签名，必须先重新说明影响面，不能按本文直接实施。
- 若 key 锚点实现明显扩大范围，可拆成紧随其后的独立任务，但 prepend 二次跳动必须保留在技术债和验收记录中，不能静默删除。
- 不通过提高 buffer、关闭虚拟滚动或增大消息上限作为默认修复。
- 不顺手重构无关消息组件、输入框或 store。
- 完成后更新 D157 的修复提交和验证证据；未通过门禁不得标记完成。
