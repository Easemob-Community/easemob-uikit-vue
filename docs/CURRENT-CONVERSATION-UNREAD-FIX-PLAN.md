# 当前会话未读不累加（D161）修复执行计划

> 版本：2026-12-01（基于当日工作区未提交基线）
> 状态：**已部分实施并完成验收**
> 实施结果：T2/T3/T4/T7 已落地；T4 恢复可见实际使用 `markRead`，避免 `sendChannelAck` 节流漏清；T5/T6 经审查未采纳；T1/T8/T9 未纳入本轮。正式修复提交为 `ad14e23b`，日志注册修复提交为 `b619708f`。以下保留原始审查计划供追溯，任务编号不再代表待执行要求。
> 影响包：`@easemob-community/uikit-im`、`@easemob-community/uikit-sdk-contract`、`@easemob-community/uikit-sdk-websdk5`、`@easemob-community/uikit-sdk-webim4`
> 关联：[AGENTS.md](../AGENTS.md)、[TECH-DEBT.md](../TECH-DEBT.md)、[use-conversation 文档](../apps/docs/api/composables/use-conversation.md)
> 关联 skill：`uikit-provider-config` / `uikit-store-composable` / `uikit-sdk-adapter-architecture` / `uikit-h5-adaptation` / `uikit-release-build`

---

## 0. 给执行 AI 的硬约束（先读）

1. **先读**根 `AGENTS.md` 与文件头部列出的 skill，再动代码；沟通、注释、commit message 一律中文。
2. 本文件是**执行计划**，不是建议清单：T1–T5、T7 为必做；T6 建议本轮做；T8/T9 可延后。
3. **不要回滚当前未提交的修复基线**（见 §3.1），在它之上增量修改。
4. 工作区里有与本 bug 无关的改动（见 §3.3），**不要修改、暂存或提交**它们。
5. 本轮涉及契约包的**可选方法新增**（T3/T5），属于向后兼容的公开 API 变更；最终汇报里要单列影响面。
6. 验证门禁是**类型检查 + 构建 + demo 类型检查**，不是 lint 全绿；命令见 §7。
7. 不主动 `git push`；不执行 reset / rebase / force / checkout 覆盖他人改动。
8. **默认不自动 commit**。完成后汇报：改动文件、关键 diff、验证输出、未完成项。用户明确要求提交时，按 §9 拆分。

## 0.1 一页速览（给执行 AI）

**改动顺序**：`T1 测试门禁 → T2 readiness → T3 clearCurrent → T4 可见性 → T5 getCurrent → T7 文档 →（T6 active）`。

| 任务 | 一句话 | 主要文件 |
| --- | --- | --- |
| T1 | 让 Provider 生命周期 4 个用例真正跑起来 | 新增根 `vitest.config.ts` |
| T2 | readiness = adapterReady && isLoggedIn；ready 变化使去重失效 | `use-uikit.ts`、reconciler、lifecycle test |
| T3 | 契约新增 `clearCurrent()`：只清 SDK、**绝不清 store** | contract、双 adapter、reconciler |
| T4 | 隐藏时 `clearCurrent`，恢复时 `enter` + `sendChannelAck` | `use-uikit.ts`、reconciler、lifecycle test |
| T5 | 契约新增 `getCurrent()`：读回去重 + SDK 漂移自愈 | contract、websdk5、reconciler |
| T7 | 文档写死「离开聊天页必须清 `currentConversationId`」+ D161 | `apps/docs/**`、`TECH-DEBT.md` |
| T6 | Chat 卸载/失活只清 SDK 浏览态，保留 store 选择 | 新增 `chat-activity.ts`、`chat.vue` |

**最容易修错的一点**：`ConversationDomain.leave()` 会清 store。
页面隐藏 / Chat 卸载只能调 `clearCurrent()`；调 `leave()` 会把 `currentConversationId` 一起清掉，恢复后聊天页直接丢会话。

---

## 1. 一句话问题

用户在会话列表点进聊天页后，返回列表（或页面隐藏）再收到该会话的新消息，**会话未读数不累加**；根因是 SDK 侧「当前浏览会话」与 UIKit store `currentConversationId` 漂移。

---

## 2. 根因（必须理解，否则会修错方向）

### 2.1 SDK 的未读抑制规则

websdk5 的未读累加逻辑（参考 SDK 源码 `src/cache/cache-manager.ts` 的
`resolveSessionListUnreadCount` / `shouldIncreaseUnreadForMessage`）：

```ts
// 伪代码
if (message.direct !== 'RECEIVE' || message.isOnline === false) return false
const cvs = resolveConversationFromMessage(message)
if (!cvs || !this.currentConversation) return true
return this.currentConversation.conversationId !== cvs.conversationId
  || this.currentConversation.type !== cvs.type
```

即：只要 SDK 的 `currentConversation` 与消息会话一致，**该消息不累加本地未读**。SDK 自身不会因为页面切换自动重置；只有显式调用 `chatManager.resetCurrentConversation()` 才会清空。

### 2.2 UIKit 侧的漂移点

`selectConversation()` / `leaveConversation()` 会同步 SDK，但以下路径只写 Pinia store、不碰 SDK：

- H5 返回列表：`stores.conversation.setCurrentConversationId(null)`；
- 宿主路由离开聊天页、但保留 `currentConversationId`（最危险，UIKit 完全无感知）；
- 页面隐藏（切 tab / 切后台）：store 不变，SDK 仍认为在看；
- 删除当前会话、通知跳转等其它直写 store 的路径。

当前基线中的 `current-conversation-reconciler.ts` 用「watch store → 补调 domain.enter/leave」修掉了第一条（store 被置 null 的路径），但没有覆盖隐藏、登录态、宿主不清 id、SDK 侧被外部重置等场景。

### 2.3 一个关键实现陷阱（本计划的核心设计约束）

`SdkConversationDomain.leave()` 在 websdk5 中**同时做两件事**：

```ts
leave() {
  this.client.chatManager.resetCurrentConversation()
  this.store.setCurrentConversationId(null)   // ← 会清掉业务 store
}
```

因此：**reconciler 绝不能为了「临时不看」去调用 `leave()`**。否则页面隐藏 / Chat 卸载时会把 store 的 `currentConversationId` 一起清掉，恢复可见后无法重新进入，聊天页直接丢当前会话。

本计划为此新增**只清 SDK、不动 store** 的契约方法 `clearCurrent()`（T3），
reconciler 对「临时不可见」只用 `clearCurrent()`；`leave()` 只保留给
`useConversation().leaveConversation()`（它本来就该同时清 store 和 SDK），
以及「store 已为 null、且 adapter 未实现 `clearCurrent`」时的旧 adapter 兜底。

---

## 3. 当前基线（不要重做，也不要回滚）

### 3.1 本 bug 相关、已存在于工作区的基线

| 文件 | 作用 | 状态 |
| --- | --- | --- |
| `packages/uikit-im/src/composables/current-conversation-reconciler.ts` | store → SDK 的 reconcile 状态机 | 新增未提交 |
| `packages/uikit-im/src/composables/use-uikit.ts` | 安装 reconciler、`sdkReady`/generation | 已修改未提交 |
| `packages/uikit-im/src/composables/use-conversation.ts` | `select/leave` 后写同步记账 | 已修改未提交 |
| `packages/uikit-im/src/composables/__tests__/use-conversation.test.ts` | reconciler 状态机单测（10 项） | 新增未提交 |
| `packages/uikit-im/src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts` | Provider 生命周期单测（4 项，当前红） | 新增未提交 |
| `packages/uikit-sdk-websdk5/src/domain/conversation-domain.ts` | enter/leave/markRead 诊断日志 | 已修改未提交 |
| `packages/uikit-sdk-websdk5/src/event/chat-events.ts` | onMessage / list update 诊断日志 | 已修改未提交 |
| `apps/docs/api/stores/use-conversation-store.md` | store 直写会自动同步 SDK 的说明 | 已修改未提交（T7 继续完善） |
| `packages/uikit-im/package.json`、`scripts/__tests__/uikit-logging-side-effects.test.ts` | sideEffects 日志注册，**与本 bug 无关** | 见 §3.3 |

开工前先执行并确认这些文件存在：

```bash
git status --short
git diff -- packages/uikit-im/src/composables/use-uikit.ts
```

### 3.2 基线已解决 / 未解决

- ✅ store 被置 null（H5 返回、删除当前会话）时补齐 SDK `resetCurrentConversation`
- ✅ 先有 id、后加载会话列表时，列表就绪后再 enter
- ✅ Provider 卸载后重新安装时能重新 reconcile
- ❌ Provider 生命周期测试因缺少 `__EASEMOB_UIKIT_VERSION__` define 全部失败
- ❌ readiness 只等于「adapter init」，不等于「已登录」
- ❌ 页面隐藏 / Chat 卸载 / 宿主不清 id 未覆盖
- ❌ 直接调 `domain.enter`（通知点击）会重复 enter，记账被绕过
- ❌ SDK 侧被外部 `resetCurrentConversation` 后无法自愈

### 3.3 工作区中与本 bug 无关、不要碰的改动

截至 2026-12-01，工作区还包含以下其它工作的改动，**不要修改/暂存/提交**：

- `apps/demo/src/components/settings/demo-sdk-panel.vue`
- `apps/demo/src/composables/use-demo-settings.ts`
- `apps/demo/src/login-page.vue`
- `integrations/skills/reference/troubleshooting.md`
- `docs/GROUP-CONVERSATION-CROSS-USER-DELETION-ANALYSIS.md`（untracked）
- `docs/LOG-COLLECTION-FAQ.md`（untracked）
- `packages/uikit-im/package.json` 的 `sideEffects` 段、`scripts/__tests__/uikit-logging-side-effects.test.ts`（日志注册链路，单独决策；发版版本号另行处理）

> 注意：`apps/docs/api/stores/use-conversation-store.md` 属于本 bug 基线，T7 需要继续编辑它。

---

## 4. 复现路径与验收矩阵

### 4.1 复现 A：返回列表后未读不累加（当前基线已修）

1. 账号 A 从会话列表点进与 B 的会话；
2. A 返回列表（demo H5 的 `h5BackToList` 只写 store null）；
3. B 连发 3 条；
4. 修复前：A 的会话列表未读 = 0；修复后 = 3。

### 4.2 复现 B：页面隐藏期间未读不累加（当前基线未修）

1. A 进入与 B 的会话；
2. A 切到另一个浏览器 tab（`visibilityState = hidden`）；
3. B 连发 3 条；
4. 回到 A 的 tab：SDK 已把 3 条计入未读；T4 在恢复可见时先重新 enter、再 ack 清零（若列表同时可见，会看到 3 → 0 的短暂变化）。

### 4.3 复现 C：登录前写入被静默吞掉（当前基线未修）

1. `autoInit=true`，但 adapter `init` 完成、尚未 `login`；
2. 宿主通过 `dataSource`/repositories 预填会话列表，并写入 `currentConversationId`；
3. 基线：reconciler 调 `enter()` → SDK `cacheManager` 尚为 `null` → 静默 no-op，且被记为「已同步」；
4. 登录后不再重放，进入聊天页后未读先增后清。

### 4.4 复现 D：注入模式重登后同步失效（当前基线未修）

1. 宿主以 `adapter` prop 注入模式使用 UIKit；
2. 业务调 `useClient().logout()`（UIKit 会 dispose `onAdapterReady`）；
3. 业务直接 `adapter.login()`（core `login` 在注入模式下 early return，不会重挂 hook）；
4. `sdkReady` 永久为 false，reconciler 不再工作。

### 4.5 复现 E：宿主路由离开但不清 `currentConversationId`（当前基线未修，T6 兜底）

1. 宿主用路由切换聊天页，离开时不写 store；
2. `currentConversationId` 仍是旧会话；
3. SDK 一直认为在看该会话，同时 UIKit `onMessage` 按 store id 判定已读并 clear；
4. 未读永久为 0。

### 4.6 验收矩阵

| # | 场景 | 期望 | 覆盖任务 |
| --- | --- | --- | --- |
| 1 | 复现 A（store 置 null） | 未读 +1 正常累加 | 基线 + T5 回归 |
| 2 | 复现 B（页面隐藏） | 隐藏期间累加，恢复可见后当前会话清零 | T3/T4 |
| 3 | 复现 C（登录前写入） | 登录前不同步，登录后补同步 | T2 |
| 4 | 复现 D（注入模式重登） | 重新登录后恢复同步 | T2 |
| 5 | 复现 E（路由不清 id） | Chat 卸载即清 SDK 浏览态，未读可累加 | T6 |
| 6 | 通知点击进会话 | `domain.enter` 只调用 1 次 | T5 |
| 7 | 业务直接 reset SDK | 下一次 reconcile 触发时自愈（文档注明限制） | T5 |
| 8 | 删除当前会话 | store 置 null → SDK 清空 | 基线 |
| 9 | 两个 Provider 共享同一 pinia | 不出现第二个 Provider 永不同步（至少 warn） | T9（可延后） |

---

## 5. 任务

> 依赖顺序：`T1 → T2 → T3 → T4 → T5 → T7 →（T6）→ T8/T9`。
> 其中 T3（`clearCurrent`）是 T4/T6 的前置；T4 引入 `effectiveId`，T5 再在其上叠加读回判断。

### T1 [P0] 修复测试门禁：Provider 生命周期用例必须真正跑起来

**现状**

```bash
pnpm exec vitest run packages/uikit-im/src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts
# 4 failed:
# ReferenceError: __EASEMOB_UIKIT_VERSION__ is not defined
#   at useUIKitProvider (packages/uikit-im/src/composables/use-uikit.ts:170)
```

`__EASEMOB_UIKIT_VERSION__` 是 `packages/uikit-im/vite.config.ts` 的 build define；仓库根没有 vitest 配置，所以测试环境没有该变量。当前这 4 个用例等于**没有回归保护**。

**改法（推荐）：新增根 `vitest.config.ts`**

```ts
// vitest.config.ts
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  // 对齐 packages/uikit-im/vite.config.ts 的 build define；测试只要求可运行
  define: {
    __EASEMOB_UIKIT_VERSION__: JSON.stringify('0.0.0-test'),
  },
  test: {
    // tmp/ 是本地 SDK 源码参考目录（symlink），不属于本仓库测试面
    exclude: [...configDefaults.exclude, 'tmp/**'],
  },
})
```

备选（不推荐）：在该测试文件顶部 `vi.stubGlobal('__EASEMOB_UIKIT_VERSION__', '0.0.0-test')`。
配置方案能同时消掉 `tmp/sdk-ref` 带来的 300+ 存量噪声，且不用给每个 Provider 测试加样板。

**验收**

```bash
pnpm exec vitest run packages/uikit-im/src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts
# 4 passed / 0 failed
pnpm exec vitest run packages/uikit-im/src/composables/__tests__/use-conversation.test.ts
# 10 passed / 0 failed
```

**注意**

- 不要设置 `test.include`，避免改变现有测试发现规则；只 `exclude` `tmp/**`。
- `pnpm test` 仍有 11 个**存量**组件测试文件失败（根缺 `@vitejs/plugin-vue`），不是本次引入；不要顺手修，最终汇报里注明即可。
- 不要删除或跳过任何现有测试。

---

### T2 [P1] 同步 readiness 改为「adapter 已 init 且已登录」，并让 ready 变化使去重失效

**现状**

`use-uikit.ts` 的 `sdkReady`：

- 在 `onAdapterReady`（adapter.init 完成）时置 true；
- 在 onAdapterReady 返回的 cleanup（core logout / scope dispose）中置 false；
- 首次 `login` 不会重新触发 `onAdapterReady`（core 的 `login` 只在 `!disposeAdapterReady` 时重挂），因此 **init 后、登录前的写入永远丢失**；
- 注入模式下 `useClient().logout()` 会 dispose hook，而 core `login` 又 early return，**ready 永久 false**。

**目标语义**

```
isSdkReady = adapterReady && clientStore.isLoggedIn
```

- `adapterReady`：adapter 已完成 init（domains 可用）；
- `isLoggedIn`：core client store 的 `connected && currentUser`（由 adapter 事件层/登录链路写入）。

**改法**

1. `packages/uikit-im/src/composables/use-uikit.ts`

```ts
const adapterReady = ref(false)
const adapterGeneration = ref(0)

function markAdapterReady(): void {
  adapterReady.value = true
  adapterGeneration.value += 1
}
```

- `onAdapterReady` 只保留 `markAdapterReady()`；**删除** cleanup 里的 `sdkReady.value = false`
  （adapter 在 logout 后仍保持 init 状态，domains 仍可用；登录态由 `isLoggedIn` 负责）。
- `useCoreUIKitProvider` 的 `onAdapterReady` 返回空实现或不返回均可；注意 core 把 `void` 归一为 `null`，会在每次 `login` 时再次调用 `onAdapterReady`（generation 多 bump 一次，无害）。不要依赖这个回调判断登录态，登录态只看 `isLoggedIn`。
- `installCurrentConversationReconciler` 的 options 改为：

```ts
installCurrentConversationReconciler(stores.conversation, domains, {
  isSdkReady: () => adapterReady.value && coreCtx.stores.client.isLoggedIn,
  getSdkGeneration: () => adapterGeneration.value,
  // T3/T4 再追加 isPageVisible / isChatActive
})
```

- `logout()` 里删除 `sdkReady.value = false`（retired 变量一并删除）。

2. `packages/uikit-im/src/composables/current-conversation-reconciler.ts`

在 `if (!isSdkReady) return` 分支加上**去重失效**：

```ts
if (!isSdkReady) {
  // 登出/未登录/重连中：不操作 SDK，但让下一次 ready 一定重新同步
  state.syncedGeneration = -1
  return
}
```

- **不要**在这里清 `syncedId`：保留它才能让「ready 恢复 + store id 已为 null」时补 `leave/clear`（现有测试 `sdk 未初始化时允许 mock 注入…` 依赖该行为）。
- `syncedGeneration = -1` 与任何真实 generation 都不相等，ready 恢复后必然重放。

**为什么不能只用 `isLoggedIn`**

`useClientStore` 是公开 store，宿主/mock 可以写入 `connected` + `currentUser`。必须保留 `adapterReady` 门闩，避免在 adapter 尚未 init 时访问 domains 抛错。现有用例「autoInit=false 时注入 mock currentUser 不会误标 ready」要保留，并建议加强为同时写入 `connected=true` 仍不同步。

**测试**

修改 `uikit-provider-conversation-lifecycle.test.ts`：

- `createAdapter()` 的 `login` 同时写入 `setConnected(true)`（fake adapter 的 `providedStores.client` 类型补 `setConnected`）；
- `mountProvider` 支持传入 `adapter`（为复现 D 的注入模式）；
- 原 4 个用例在 `init` 后补 `await context.login({ user: 'u1' })`（或 `client.login`），再断言 enter/leave；
- 新增：
  1. 「登录前写入 currentConversationId 不同步；登录后补同步」；
  2. 「注入模式：`context.logout()` 后业务侧 adapter.login（只写 connected/currentUser）仍会重新 enter」；
  3. 「adapter 未 init、但 store 注入 connected+currentUser 时不同步」。

**验收**

```bash
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit
pnpm exec vitest run packages/uikit-im/src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts
# 全部通过（含新增用例）
```

**注意**

- `isLoggedIn` 依赖 `connected && currentUser`；fake adapter 必须两个都写，否则测试永远 false。
- 网络重连会让 `isLoggedIn` false→true，触发一次冗余 enter（SDK 回执有去重），可接受；不要为此加特判。
- 旧变量名 `sdkReady` 不要留在注释/日志里，避免误导。
- 本方案仍要求 UIKit 执行过 `init` 接线（`autoInit` 或 `ctx.init`）；业务完全绕过 core 自行 `adapter.init` 的形态不在支持范围，`adapterReady` 不会置位。

---

### T3 [P1] 契约新增 `clearCurrent()`：只清 SDK 浏览态，不动 store

**现状**

`leave()` 会同时清 store（见 §2.3），reconciler 不能复用它做临时挂起。当前 reconciler 在 store 已为 null 时调 `leave()` 没出问题，只是因为 store 本来就是 null。

**改法**

1. 契约 `packages/uikit-sdk-contract/src/domains.ts` 的 `SdkConversationDomain` 增加可选方法：

```ts
/**
 * 仅清空 SDK 侧“当前浏览会话”，不修改业务 store。
 * 用于页面隐藏、聊天视图卸载等临时不可见场景。
 * 未实现时 UIKit 不得为此调用 leave()，以避免误清 store.currentConversationId。
 */
clearCurrent?: () => void
```

2. websdk5 `packages/uikit-sdk-websdk5/src/domain/conversation-domain.ts`：

```ts
clearCurrent() {
  this.client.chatManager.resetCurrentConversation()
  conversationLogger.debug('SDK resetCurrentConversation 完成', {
    sdkCurrentConversation: this.client.chatManager.getCurrentConversation?.(),
  })
}

leave() {
  this.clearCurrent()
  this.store.setCurrentConversationId(null)
}
```

- `enter/leave` 的现有日志保留/降级见 T8。

3. webim4 `packages/uikit-sdk-webim4/src/domain/conversation-domain.ts`：

```ts
/** 4.x 无 SDK 当前会话概念，无需通知 SDK */
clearCurrent() {
  // no-op
}
```

4. reconciler 的「当前会话为空」分支改成只清 SDK。**T3 阶段先按 store id 判断**：

```ts
// T3 阶段：effectiveId 暂时等于 store 的 id；T4/T6 再扩展为 visible/active 组合
if (!id) {
  if (state.syncedId !== null) {
    if (domains.conversation.clearCurrent) {
      domains.conversation.clearCurrent()
    }
    else {
      // store 已经是 null，调用 leave 不会误清业务状态；兼容旧 adapter
      domains.conversation.leave()
    }
  }
  state.syncedId = null
  state.syncedGeneration = generation
  return
}
```

T4 把 `!id` 替换成 `!effectiveId`；T5 再把「是否还有 SDK 浏览态」的判断改为
优先读 `getCurrent()` 的返回值，`getCurrent` 缺失时回落 `state.syncedId !== null`。
**临时挂起（隐藏/失活）时 store id 非空，因此这里只能调 `clearCurrent`，绝不能调 `leave`。**

**测试**

- websdk5 domain 单测（可放 `packages/uikit-sdk-websdk5/src/__tests__/`）：
  - `clearCurrent()` 调 `resetCurrentConversation`，**不调** `setCurrentConversationId`；
  - `leave()` 同时调两者。
- reconciler 单测：
  - `currentConversationId` 从 `A` 变为 `null` → 调用 `clearCurrent`，且不调用 `enter`；
  - `clearCurrent` 缺失时，store 已 null → 回落 `leave`；若 store id 非空则跳过并 warn（不能误清 store）。

**验收**

```bash
pnpm -F @easemob-community/uikit-sdk-contract build
pnpm -F @easemob-community/uikit-sdk-websdk5 build
pnpm -F @easemob-community/uikit-sdk-webim4 build
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit
```

**注意**

- `clearCurrent` 必须**幂等**且不抛错（未登录时 cacheManager 为 null，SDK 的 `?.` 本身就是安全的）。
- 不要给 `leave()` 增减语义，避免影响公开 `leaveConversation()` 和宿主直接调用。
- 契约版本号本轮不手改，发版时按 release skill 统一 bump（见 §10）。

---

### T4 [P1] 页面可见性：隐藏时清 SDK 浏览态，恢复时重进并清未读

**前置**：T3（`clearCurrent`）。

**现状**

`chat-events.ts` 的 onMessage 明确「页面隐藏时用户实际未看到，保持未读」：

```ts
const isPageVisible = typeof document === 'undefined' || document.visibilityState === 'visible'
if (currentCvsId && ... && isPageVisible) {
  // clearConversationUnreadMessageCount + 已读回执
}
```

但 SDK 的 `currentConversation` 不区分可见性：隐藏期间仍不累加未读，UIKit 又不 clear，导致**未读永久丢失**。webim4 反而用 `readOnArrive = current && visible` 本地累加，两个 adapter 行为不一致。

**改法**

1. `packages/uikit-im/src/composables/use-uikit.ts`（同时把 `watch` 加入 `vue` 的 import 列表）

```ts
import { useDocumentVisibility } from '@vueuse/core'

const pageVisibility = useDocumentVisibility()

// 注意：这里用 !== 'hidden' 而不是 === 'visible'。
// - SSR / 非浏览器：vueuse 默认 'visible'
// - jsdom：默认 'prerender'，若用 === 'visible' 会让所有 Provider 测试被当成隐藏
const isPageVisible = () => pageVisibility.value !== 'hidden'
```

把 `isPageVisible` 传入 reconciler options（同时保留 T2 的 `isSdkReady`）。

2. reconciler 增加 `isPageVisible?: () => boolean`，并计算有效 id：

```ts
const visible = options.isPageVisible?.() ?? true
const effectiveId = visible ? id : null
```

把它加入 watch 依赖数组（与 ready / generation / id / type 并列），后续所有分支都用 `effectiveId`。
隐藏 → `effectiveId = null` → T3 的 `clearCurrent()`；恢复可见 → `effectiveId = id` → 重新 `enter`。

3. 恢复可见时补清未读（Provider 内，**放在 `install...` 之后**）：

```ts
import { createLogger } from '@easemob-community/uikit-core'

const conversationSyncLogger = createLogger('ConversationSync')

watch(pageVisibility, (next, prev) => {
  // 只在 hidden → 可见 的边沿触发
  if (next === 'hidden' || prev !== 'hidden')
    return
  const id = stores.conversation.currentConversationId
  const cvs = id ? stores.conversation.conversationList.find(c => c.id === id) : undefined
  if (!id || !cvs)
    return
  // sendChannelAck 内部有 unreadCount > 0 守卫 + 1s 节流；失败只告警
  void domains.conversation.sendChannelAck(id, cvs.type).catch((err) => {
    conversationSyncLogger.warn('恢复可见后清理未读失败:', err)
  })
}, { flush: 'post' })
```

说明：

- 隐藏期间 reconciler 已 `clearCurrent`，SDK 会把消息计入未读并回填 store；
- 恢复可见时先重新 `enter`（pre watcher），再 ack（post watcher）清掉当前会话未读；
- 如果 store id 已被宿主清空或会话不在列表，ack 直接跳过，不报错。

**测试**

Provider 生命周期测试（jsdom）：

```ts
// 模拟隐藏
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
document.dispatchEvent(new Event('visibilitychange'))
await nextTick()
expect(clearCurrent).toHaveBeenCalled()
expect(store.currentConversationId).toBe('cvs-1')  // 隐藏不能清 store

// 模拟恢复
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
document.dispatchEvent(new Event('visibilitychange'))
await nextTick()
expect(enter).toHaveBeenCalled()
expect(sendChannelAck).toHaveBeenCalledWith('cvs-1', 'singleChat')
```

- fake adapter 增加 `sendChannelAck: vi.fn(async () => {})` 与 `clearCurrent: vi.fn()`；
- 若 `useDocumentVisibility` 的初始值影响断言，在用例内显式 set 后再 dispatch；
- 参考现有写法：`packages/uikit-sdk-websdk5/src/__tests__/contact-notification.test.ts` 对 `visibilityState` 的覆盖方式。

**验收**

- 隐藏：`clearCurrent` 被调用，store `currentConversationId` **保持不变**；
- 恢复：`enter` 被调用，`sendChannelAck` 被调用 1 次；
- `use-conversation.test.ts` 原有 10 项不回归；
- SSR/非浏览器环境不抛错（`useDocumentVisibility` 自带 `defaultDocument` 保护）。

**注意**

- 不要把 `=== 'visible'` 写进 reconciler；jsdom `prerender` 会让全部用例误判隐藏。
- 不要在隐藏时调用 `leave()`（见 §2.3）。
- 宿主把 Chat 挂在隐藏抽屉里时 `visibilityState` 仍是 visible，本任务不覆盖；记录为已知限制。
- `pageVisibility` 变化会触发 reconciler 的 watch，必须把 `visible` 放进依赖数组，否则隐藏后不会执行。

---

### T5 [P1] 契约新增 `getCurrent()` 读回：消除重复 enter 并支持 SDK 侧漂移自愈

**前置**：T3（`clearCurrent`）与 T4（`effectiveId`）；建议在 T4 之后实施，复用同一份 reconcile 结构。

**现状**

- `markCurrentConversationSynced` 只在 `useConversation` 中调用；
- Provider 通知点击直接 `ctx.domains.conversation.enter()`（`uikit-provider.vue` 的 `navigateToConversation`），不记账；
- 评审实测：直接 `domain.enter` 后 reconciler 会再 enter 一次（2 次调用）；
- SDK 侧被外部 `resetCurrentConversation()` 后，store 不变，reconciler 无感知。

**改法**

1. 契约 `packages/uikit-sdk-contract/src/domains.ts`：

```ts
/**
 * SDK 侧当前“正在浏览”的会话；未设置返回 null。
 * 可选：不具备该概念的 adapter 可省略，UIKit 回落到本地记账。
 */
getCurrent?: () => { conversationId: string; conversationType: ConversationTypeValue } | null
```

2. websdk5 `conversation-domain.ts`：

```ts
getCurrent() {
  const current = this.client.chatManager.getCurrentConversation?.()
  return current
    ? { conversationId: current.conversationId, conversationType: current.conversationType }
    : null
}
```

3. webim4：**不实现**（4.x 无 SDK 当前会话概念）。reconciler 自动回落本地记账；不要为了「对齐」返回 store 值，否则会跳过 `enter()` 里的 `sendPendingReadReceipts`。

4. reconciler 进入分支：

```ts
if (!type)
  return

const sdkCurrent = domains.conversation.getCurrent?.() ?? null
const synced = sdkCurrent
  ? sdkCurrent.conversationId === effectiveId && sdkCurrent.conversationType === type
  : state.syncedId === effectiveId && state.syncedGeneration === generation

if (!synced)
  domains.conversation.enter(effectiveId, type)

state.syncedId = effectiveId
state.syncedGeneration = generation
```

- 同时更新「有效当前会话为空」分支：`hasSdkCurrent` 优先用 `getCurrent()` 判断，缺失时回落 `state.syncedId !== null`；不要再用裸 `syncedId` 作为唯一依据。
- `markCurrentConversationSynced` **保留**：它是没有 `getCurrent` 的第三方 adapter 的兜底；不要删除该导出，避免破坏现有测试/兼容。
- Provider 的 `navigateToConversation` 不需要改；读回会跳过重复 enter。
- `state.syncedId` 仍要更新，否则后续 `clearCurrent` 守卫会误判。

**测试**

- `use-conversation.test.ts` 新增：
  1. 「宿主直接调 `domain.enter` 后，reconciler 不再重复 enter」（复现评审实测的 2 次问题）；
  2. 「store id 为 null 但 `getCurrent` 返回会话时，调用 `clearCurrent`」；
  3. 「`getCurrent` 返回 null、store id 不变时，下一次触发（改 generation / 可见性）会重新 enter」。
- 现有 10 项用例保持通过（fallback 分支不能回归）。

**验收**

```bash
pnpm -F @easemob-community/uikit-sdk-contract build
pnpm -F @easemob-community/uikit-sdk-websdk5 build
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit
pnpm exec vitest run packages/uikit-im/src/composables/__tests__/use-conversation.test.ts
```

**注意**

- `getCurrent()` 必须不抛错（未登录/未 init 时返回 null）。
- SDK 返回字段是 `conversationId` + `conversationType`，不是 `type`。
- 外部直接 reset 且没有任何 store/可见性变化时，reconciler 不会自愈；在文档/TECH-DEBT 注明「下次触发时自愈」即可，不要加轮询/定时器。
- 契约新增可选方法 = 向后兼容；发版时 contract 走 minor，两个 adapter 视情况 minor/patch，最终以 release skill 为准。

---

### T6 [P2，建议本轮] Chat 生命周期 active 信号：宿主不清 id 时的兜底

**目的**：覆盖「路由卸载 ChatContainer、但宿主不写 `currentConversationId`」的宿主形态。
这不是替代宿主契约，只是兜底。

**改法**

1. 新增内部文件 `packages/uikit-im/src/composables/chat-activity.ts`：

```ts
import { type ComputedRef, type InjectionKey, computed, ref } from 'vue'

export interface ChatActivity {
  isActive: ComputedRef<boolean>
  retain: () => void
  release: () => void
}

export const CHAT_ACTIVITY_KEY: InjectionKey<ChatActivity> = Symbol('uikit-chat-activity')

export function createChatActivity(): ChatActivity {
  const count = ref(0)
  return {
    isActive: computed(() => count.value > 0),
    retain: () => { count.value += 1 },
    release: () => { count.value = Math.max(0, count.value - 1) },
  }
}
```

2. `use-uikit.ts`：

```ts
const chatActivity = createChatActivity()
provide(CHAT_ACTIVITY_KEY, chatActivity)

installCurrentConversationReconciler(stores.conversation, domains, {
  // ...T2/T4 options
  isChatActive: () => chatActivity.isActive.value,
})
```

3. `packages/uikit-im/src/modules/chat/chat.vue`：

```ts
import { inject, onActivated, onDeactivated, onMounted, onUnmounted } from 'vue'
import { CHAT_ACTIVITY_KEY } from '../../composables/chat-activity'

const chatActivity = inject(CHAT_ACTIVITY_KEY, null)
let retained = false
function retainActivity() {
  if (retained)
    return
  retained = true
  chatActivity?.retain()
}
function releaseActivity() {
  if (!retained)
    return
  retained = false
  chatActivity?.release()
}
onMounted(retainActivity)
onUnmounted(releaseActivity)
onActivated(retainActivity)
onDeactivated(releaseActivity)
```

4. reconciler 有效 id：

```ts
const active = options.isChatActive?.() ?? true
const effectiveId = visible && active ? id : null
```

**注意**

- **不要**在 release/卸载时清 store `currentConversationId`；否则宿主重新挂载时选择丢失。
- 只影响 SDK 浏览态；H5 `v-show` 布局下 Chat 不会卸载，仍依赖宿主清 id（demo 已清）。
- 计数器可处理多个 Chat 实例；`inject` 默认 null 以兼容 stories。
- `onActivated/onDeactivated` 只在 keep-alive 下生效，保留即可。
- 每个 Chat 实例用局部 `retained` 标记保证 retain/release 成对；避免 deactivated 后又 unmounted 时把其它实例的计数减掉。

**测试**

- `chat-activity` 计数单测（retain/release 幂等、计数不为负）；
- reconciler 单测：`isChatActive` false → `clearCurrent`；true → 重新 enter；
- 不需要在测试里挂完整 Chat SFC（根缺 vue plugin）。

---

### T7 [P1] 文档契约 + TECH-DEBT 登记

**1. `apps/docs/api/composables/use-conversation.md` 增加「当前会话与未读」章节**

建议文案（中英可简写）：

````md
## 当前会话与未读

`currentConversationId` 表示「用户当前正在观看的会话」，UIKit 会据此告知 SDK
当前浏览上下文：处在该会话时，新消息不累加会话未读。

因此离开聊天页时必须二选一：

- 调用 `useConversation().leaveConversation()`；
- 或把 `currentConversationId` 写回 `null`。

否则 SDK 仍认为用户在浏览该会话，之后收到的消息不会产生未读角标。

```ts
// H5 返回列表 / 路由离开
onBeforeUnmount(() => leaveConversation())

// 或路由守卫
router.afterEach((to) => {
  if (!to.name?.toString().startsWith('chat'))
    leaveConversation()
})
```

直接写 `currentConversationId` 也会自动同步 SDK 当前会话，但仍需在离开时清空。
````

**2. `apps/docs/api/stores/use-conversation-store.md`**

把现有段落（基线已加）补成「自动同步 + 离开必须清空 + 隐藏行为」三点，避免只描述同步不描述清空。

**3. TECH-DEBT**

按附录 A 新增 `D161` 条目（保持 `[ ]`，修复完成后勾选），并在完成后补一句 commit/验证结论。

**4. 不手改 CHANGELOG/版本号**

版本与 CHANGELOG 只在真实发版时按 `uikit-release-build` skill 统一处理；`pnpm changelog:check` 必须通过。

---

### T8 [P2，可延后] 诊断日志降级 / sideEffects 拆分

当前基线为定位问题新增了多条 `info` 日志；logger sink 是**无条件落库**（不跟 console 级别），高频消息下会造成日志与存储噪音。

- `packages/uikit-sdk-websdk5/src/domain/conversation-domain.ts`：
  - `enter` / `leave` / `markRead` 新增的 `info` 降为 `debug`；
  - `markRead` 里的 `getConversationList().find(...)` 改为仅 debug 时计算，或直接删除该字段（`getConversationList` 是 O(n)）。
- `packages/uikit-sdk-websdk5/src/event/chat-events.ts`：
  - `onMessage` 新增的 `storeCurrentConversationId/sdkCurrentConversation` 保留（排障价值高），但可只在两者不一致时打印，避免每条消息都多两条字段。
- `packages/uikit-im/package.json` 的 `sideEffects` 与 `scripts/__tests__/uikit-logging-side-effects.test.ts`：
  - 与未读 bug 无关；若需要保留，单独 commit 并说明「日志注册在打包后不被摇树」的验证方式；
  - 现有测试只断言 package.json 文本，不能证明运行时副作用保留；不要把它当作本 bug 的验收。

---

### T9 [P2，可延后] 多 Provider / 边界

- `installCurrentConversationReconciler` 目前对同一 store 的第二次安装直接返回首个 state（`WeakMap`）。若两个 Provider 共享同一 pinia：
  - 至少打一条 `warn`（含「第二个 Provider 不会同步自己的 adapter」）；
  - 或改为每个 Provider 独立 state（`WeakMap<store, Set<state>>`），并让 `markCurrentConversationSynced` 只更新本 Provider 的 state（需要把 mark 暴露到 ctx，改动较大，非本轮必须）。
- 当前会话 id 大小写 / 同 id 不同类型（群与单聊 id 碰撞）时 `conversationList.find` 会取到错误 type；
  - 本轮至少加一条 warn 日志（`find` 不到时），便于线上定位；
  - 根治需要 store 以 `id+type` 为键，属独立技术债。

---

## 6. 测试计划汇总

| 文件 | 新增/修改用例 | 覆盖任务 |
| --- | --- | --- |
| `packages/uikit-im/src/composables/__tests__/use-conversation.test.ts` | 直接 domain.enter 不重复；getCurrent 漂移；clearCurrent 被调用 | T3/T5 |
| `packages/uikit-im/src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts` | 登录前不同步/登录后补；注入模式重登；隐藏→恢复 ack；active 卸载 | T2/T4/T6 |
| `packages/uikit-im/src/composables/__tests__/chat-activity.test.ts`（新增） | 计数、幂等 | T6 |
| `packages/uikit-sdk-websdk5/src/__tests__/conversation-current.test.ts`（新增或并入现有） | clearCurrent/getCurrent 语义；clearCurrent 不写 store | T3/T5 |
| `packages/uikit-sdk-webim4/src/__tests__/conversation-current.test.ts`（可选） | clearCurrent no-op | T3 |

**测试用例命名建议**（便于验收时搜）：

- `登录前写入 currentConversationId 不同步，登录后补同步`
- `注入模式 logout 后业务侧 login 仍恢复当前会话同步`
- `页面隐藏时清空 SDK 当前会话且不清 store`
- `恢复可见时重新 enter 并清理未读`
- `宿主直接调用 domain.enter 不产生重复 enter`
- `getCurrent 与 store 不一致时按 store 重新 enter`
- `clearCurrent 幂等且不调用 setCurrentConversationId`
- `Chat 卸载时仅清 SDK 浏览态，保留 currentConversationId`

---

## 7. 验证命令（按顺序）

```bash
# 0. 先确认没有把无关改动带进来
git status --short

# 1. 构建依赖链（契约 → adapters → im；改动契约后必须按此顺序）
pnpm -F @easemob-community/uikit-sdk-contract build
pnpm -F @easemob-community/uikit-sdk-websdk5 build
pnpm -F @easemob-community/uikit-sdk-webim4 build

# 2. 类型检查 + 构建（AGENTS 门禁）
pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit
pnpm -F @easemob-community/uikit-im build

# 3. 本轮相关测试
pnpm exec vitest run packages/uikit-im/src/composables/__tests__ \
  packages/uikit-sdk-websdk5/src \
  packages/uikit-sdk-webim4/src

# 4. demo 类型检查
cd apps/demo && pnpm exec vue-tsc --noEmit && cd ../..

# 5. 版本同步（发版前）
pnpm changelog:check
```

> `pnpm test` 全量仍会命中 11 个存量组件测试收集失败（根缺 `@vitejs/plugin-vue`）与历史测试；**本轮不以全量绿为门禁**，但必须做到「新增/修改用例全绿，且没有新增失败」。

---

## 8. 手动验收（需要两个账号）

> 单元测试只能覆盖状态机；以下 5 条必须在 demo 或宿主里实测，记录到最终汇报。

1. **PC 列表 → 聊天 → 返回 → 收消息**：未读 +3，点进去清零。
2. **H5（`v-show` 布局）**：同上，返回列表后未读 +3。
3. **页面隐藏**：进会话 → 切到别的 tab → 对方发 3 条 → 切回：当前会话未读短暂为 3，随后 T4 自动 ack 清零（列表可见时能观察 3 → 0）。
4. **注入模式**：登录 → 进会话 → 业务 `adapter.logout()` + `adapter.login()` → 再进会话 → 返回 → 收消息：未读 +1。
5. **通知点击**：点击会话通知进入聊天，日志中 `补调 domain.enter` 不出现第二次（或只调 `navigateToConversation` 一次）。

补充记录（本轮不阻塞）：

- 路由型宿主不清 id 时，T6 是否生效；
- 业务直接调用 `chatManager.resetCurrentConversation()` 后，下一次 store/可见性变化是否自愈。

---

## 9. 提交计划（仅在用户明确要求提交时执行）

| # | 文件范围 | 建议 commit message |
| --- | --- | --- |
| 1 | `vitest.config.ts` | `test: 补 vitest define 配置，恢复当前会话生命周期用例` |
| 2 | `use-uikit.ts`、`current-conversation-reconciler.ts`、lifecycle test | `fix: 当前会话同步以登录态为准并支持重登恢复` |
| 3 | `uikit-sdk-contract/domains.ts`、双 adapter、reconciler、domain test | `feat: 会话域新增 clearCurrent，只清 SDK 浏览态` |
| 4 | `use-uikit.ts`、reconciler、lifecycle test | `fix: 页面隐藏时保持未读累加，恢复可见后清理` |
| 5 | `uikit-sdk-contract/domains.ts`、websdk5、reconciler、test | `feat: 会话域新增 getCurrent 读回并消除重复 enter` |
| 6 | `chat-activity.ts`、`chat.vue`、`use-uikit.ts`、test | `feat: Chat 生命周期参与当前会话同步兜底` |
| 7 | `apps/docs/**`、`TECH-DEBT.md` | `docs: 明确当前会话生命周期与未读契约` |

提交前确认：

```bash
git diff --cached --name-only | grep -E 'dist/|node_modules/|\.tgz$'   # 必须为空
```

---

## 10. 发版约定

- 本轮实现完成后**不要**手改 CHANGELOG 版本段；发版时按 `uikit-release-build` skill 统一 bump：
  - `@easemob-community/uikit-sdk-contract`：新增可选方法 → minor；
  - `@easemob-community/uikit-sdk-websdk5`：实现新能力 → minor；`webim4` 仅补 `clearCurrent` 空实现 → patch（最终以 release skill 为准）；
  - `@easemob-community/uikit-im`：行为修复 + 新能力 → minor；
  - core 无改动，无需 bump。
- `packages/uikit-im/package.json` 的 version 必须与根 `CHANGELOG.md` 最新段一致；`pnpm changelog:check` 必须通过。
- 真实发布必须工作区干净，发布成功后按 release 流程打 `v<im版本>` tag；**不主动 push**。

---

## 11. 风险与回滚

| 风险 | 规避 |
| --- | --- |
| `clearCurrent` 误写 store | 单测断言不调用 `setCurrentConversationId`；reconciler 永不写 store |
| 可见性误判（jsdom prerender） | 用 `!== 'hidden'`；测试显式覆盖 hidden/visible |
| 登录态门闩过严导致 mock/单测全红 | 保留 `adapterReady` 门闩，fake adapter 同时写 connected/currentUser |
| `getCurrent` 在旧 adapter 上不存在 | 可选方法 + marker 回落；不删除 `markCurrentConversationSynced` |
| 恢复可见 ack 误清新消息 | `sendChannelAck` 有 unread 守卫 + 1s 节流；只对当前 store 会话调用 |
| 多 Provider 共享 pinia | 本轮至少 warn；功能改造独立技术债 |
| 与无关改动混入提交 | 按 §3.3 排除；`git diff --cached` 自查 |

回滚：T3/T5 的契约方法是**可选新增**，删除实现即可回到基线；T2/T4 的改动集中在 `use-uikit.ts` + reconciler 两个文件，可独立 revert。

---

## 12. 完成定义（DoD）

- [ ] T1：`uikit-provider-conversation-lifecycle.test.ts` 4 项全绿；`use-conversation.test.ts` 10 项全绿。
- [ ] T2：登录前不同步、登录后补同步；注入模式 logout→login 恢复；mock 注入不误同步。
- [ ] T3：`clearCurrent` 双 adapter 落地；reconciler 临时挂起不再调用 `leave()`。
- [ ] T4：隐藏时 `clearCurrent` 且 store 不变；恢复可见 `enter` + `sendChannelAck`。
- [ ] T5：直接 `domain.enter` 不再重复；`getCurrent` 漂移按 store 纠正。
- [ ] T6（如做）：Chat 卸载/失活仅清 SDK，保留 store 选择；重新挂载恢复。
- [ ] T7：composable + store 文档更新；TECH-DEBT D161 登记。
- [ ] 类型检查 / 构建 / demo 类型检查通过；没有把 §3.3 的无关文件带入 diff。
- [ ] 手动验收 §8 的 5 条完成并记录结果。
- [ ] 最终汇报包含：改动文件清单、`git diff --stat`、验证命令输出、未完成/已知限制。

---

## 附录 A：TECH-DEBT D161 条目（待粘贴）

```md
### [ ] D161. 当前会话未读不累加：SDK 当前会话与 UIKit store 漂移

- **现象**：从会话进入聊天页后返回列表（或页面隐藏）再收到消息，会话未读不累加；极端情况下 SDK 仍把旧会话当作「正在浏览」，新消息既不累加未读也不产生角标。
- **根因**：websdk5 的 `currentConversation` 与消息会话一致时抑制本地未读累加，且 SDK 不会因页面切换自动重置；UIKit 原先只有 `selectConversation` / `leaveConversation` 会同步 SDK，裸写 store、页面隐藏、登录前写入、注入模式重登均会漂移。`ConversationDomain.leave()` 还会同时清 store，不能用于临时挂起。
- **修复**：Provider 安装 store→SDK reconciler；readiness 改为「adapter 已 init 且已登录」，ready 变化使记账失效；契约新增可选 `clearCurrent()`（只清 SDK）与 `getCurrent()`（读回去重）；页面隐藏时清 SDK 浏览态、恢复可见时重进并清未读；Chat 生命周期 active 信号兜底路由卸载；文档明确「离开聊天页必须清 `currentConversationId`」。
- **验证**：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit` + `pnpm -F @easemob-community/uikit-im build` + demo 类型检查；新增 Provider/reconciler/domain 用例；手动验收 PC/H5/隐藏/注入模式/通知点击五条路径。
- **关联**：[CURRENT-CONVERSATION-UNREAD-FIX-PLAN.md](docs/CURRENT-CONVERSATION-UNREAD-FIX-PLAN.md)
- **关联 skill**：`uikit-provider-config` / `uikit-store-composable` / `uikit-sdk-adapter-architecture` / `uikit-h5-adaptation`
```

> 完成后把 `[ ]` 改 `[x]`，并补一句「已于 <commit> 修复」。

---

## 附录 B：关键文件索引

| 文件 | 关键点 |
| --- | --- |
| `packages/uikit-im/src/composables/current-conversation-reconciler.ts` | reconcile 状态机；`markCurrentConversationSynced`；WeakMap 单例 |
| `packages/uikit-im/src/composables/use-uikit.ts` | 安装 reconciler；readiness/generation；Provider options |
| `packages/uikit-im/src/composables/use-conversation.ts` | `selectConversation` / `leaveConversation`；`markCurrentConversationSynced` 调用点 |
| `packages/uikit-im/src/containers/uikit-provider/uikit-provider.vue` | 通知点击 `navigateToConversation` 直接 `domains.conversation.enter` |
| `packages/uikit-im/src/modules/chat/chat.vue` | `currentConversation` watch、`sendChannelAck`、`onUnmounted`（当前未 leave） |
| `packages/uikit-sdk-websdk5/src/domain/conversation-domain.ts` | `enter` / `leave` / `markRead`；leave 会写 store |
| `packages/uikit-sdk-websdk5/src/event/chat-events.ts` | `onMessage` 的可见性清未读；`onConversationListUpdate` |
| `packages/uikit-sdk-webim4/src/event/chat-events.ts` | `readOnArrive = current && visible` 的本地累加参考 |
| `packages/uikit-core/src/composables/use-uikit.ts` | `onAdapterReady` 调用时机；`login` 的 `!disposeAdapterReady` 重挂 |
| `packages/uikit-core/src/store/client.ts` | `isLoggedIn = connected && currentUser` |
| `packages/uikit-sdk-contract/src/domains.ts` | `SdkConversationDomain`（新增可选方法） |

---

## 附录 C：明确不做

- 不改 `easemob-websdk` SDK 源码（`/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk2` 只读参考）。
- 不加轮询 / 定时器 / `setInterval` 去「修复」SDK 外部漂移。
- 不重构 `useConversation` / store / Provider 架构。
- 不顺手修 11 个存量组件测试（根缺 vue plugin）。
- 不为了统一 webim4 而给 `getCurrent` 伪造 store 读回（会跳过 `sendPendingReadReceipts`）。
- 不把 `sideEffects` 改动和日志测试混进本修复的提交。
- 不对未改动的文件做全量 lint `--fix` / 格式化。
