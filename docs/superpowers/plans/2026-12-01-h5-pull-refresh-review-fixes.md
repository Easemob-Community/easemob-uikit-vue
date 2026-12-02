# H5 Pull Refresh Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 修复本地复审确认的 loading 重复、刷新异常、失效结果误判、反向手势和 Provider 生命周期问题，并补齐回归测试与公共类型说明。

**Architecture:** 手势修复留在 core 的 `usePullRefresh`；历史加载状态留在 uikit-im 组件与 composable；请求协调按 Domain + Provider context 双重隔离，登出仍可全局失效，Provider 卸载只失效自己的请求。双 adapter 的提交边界保持不变。

**Tech Stack:** Vue 3、Pinia、TypeScript、Vitest、Vite。

**Spec:** `docs/H5-PULL-REFRESH-FIX-PLAN.md` §10、`TECH-DEBT.md` D162。

## Global Constraints

- 不改 `usePullRefresh` 公开签名和返回值，不改 `fetchHistory` 的位置参数契约。
- 不改 `historyTipState` 状态联合与 `#history-tip` 插槽名称。
- 共享 adapter 下，一个 Provider 卸载不得失效其他 Provider 的请求。
- 失效请求不得写 store、持久化、群已读补全或历史游标，也不得让 UI 显示“没有更多”。
- 先写失败测试并确认失败原因，再写最小实现；不重写整个手势状态机。
- 不处理 45° 以外的方向策略 redesign，不改 options 对象，不提交 Git。

## Review Focus

- `onRefresh`  reject 后必须复位且不能产生未处理拒绝；由 Task 1 异常测试覆盖。
- 下拉回到零点后同一根手指再次下拉仍可刷新；由 Task 1 手势测试覆盖。
- 登出或卸载后的空结果不得关闭 `hasMoreHistory`；由 Task 2 测试覆盖。
- 共享 Domain 的两个 Provider 中一个卸载，另一个请求必须继续有效；由 Task 3 测试覆盖。
- 手势关闭时点击加载只出现一处 loading；由 Task 2 组件测试覆盖。

---

### Task 1: 手势异常与反向恢复

**Files:**
- Modify: `packages/uikit-core/src/composables/use-pull-refresh.ts`
- Test: `packages/uikit-core/src/composables/__tests__/use-pull-refresh.test.ts`

**Interfaces:**
- Consumes: `UsePullRefreshOptions.onRefresh: () => Promise<void>`。
- Produces: 公开 API 不变；刷新失败记录 warning 并复位。

- [x] 增加失败测试：`onRefresh` reject 后 `isRefreshing=false`、`pullDistance=0`，测试进程无未处理拒绝。
- [x] 增加失败测试：下拉超过阈值后回到零点，再下拉超过阈值并释放，应调用一次 `onRefresh`。
- [x] 运行 core 手势测试，确认新增用例分别因未捕获拒绝和 `reset()` 终止手势而失败。
- [x] 用 `try/catch/finally` 捕获刷新异常；回零时只清距离和 pulling，保留 tracking 以允许再次武装。
- [x] 将 `startedAtTop` 改成表达“以 touchstart 为零点”的名字，并补触顶重零点的短注释。
- [x] 补连续两页、非顶部纵向 move 不拦截、45° 等位移纵向锁的表征测试，删除遗留 scroll 事件。
- [x] 运行 `pnpm exec vitest --config vite.config.ts run src/composables/__tests__/use-pull-refresh.test.ts`（core 包目录），确认通过。

### Task 2: 加载反馈与失效结果语义

**Files:**
- Modify: `packages/uikit-im/src/modules/chat/message-list/message-list.vue`
- Modify: `packages/uikit-im/src/modules/chat/message-list/message-list-mode.test.ts`
- Modify: `packages/uikit-im/src/composables/use-message-history.ts`
- Test: `packages/uikit-im/src/composables/__tests__/use-message-history.test.ts`
- Modify: `packages/uikit-sdk-contract/src/domains.ts`

**Interfaces:**
- Produces: `fetchHistoryMessages(cursor?: string): Promise<MessageHistoryResult | undefined>`；`undefined` 仅表示请求已失效。
- Produces: 从 uikit-im 公共 composables 入口导出 `MessageHistoryResult` 类型。

- [x] 扩展现有点击加载测试：手势关闭点击后按钮显示 loading，但 history-tip 不得重复出现；先运行确认失败。
- [x] `historyTipState` 在独立按钮承担 loading 时返回空串；下拉指示器刷新期间按钮保留禁用态但不重复显示 loading 文案。
- [x] 增加失效结果测试：请求失效后 `fetchHistoryMessages` 返回 `undefined`，不写游标；先运行确认失败。
- [x] 组件收到 `undefined` 时直接结束，不修改 `hasMoreHistory`、failure 或滚动锚点。
- [x] 从公共入口导出 `MessageHistoryResult`，在 `fetchHistory` JSDoc 补自定义 adapter 必须透传 `shouldCommit` 的说明。
- [x] 将 settle 后重请求测试改为显式复用原 cursor，并补自定义 `#history-tip` 状态序列覆盖。
- [x] 运行 message-list 与 use-message-history 测试，确认通过。

### Task 3: Provider 级请求生命周期

**Files:**
- Modify: `packages/uikit-im/src/composables/message-history-requests.ts`
- Modify: `packages/uikit-im/src/composables/use-message-history.ts`
- Modify: `packages/uikit-im/src/composables/use-uikit.ts`
- Test: `packages/uikit-im/src/composables/__tests__/use-message-history.test.ts`
- Test: `packages/uikit-im/src/composables/__tests__/uikit-provider-conversation-lifecycle.test.ts`

**Interfaces:**
- Produces: `requestMessageHistory(domain, owner, conversationId, conversationType, cursor, task)`，`owner` 为 Provider context 对象。
- Produces: `clearMessageHistoryRequests(domain, owner?)`；传 owner 只失效该 Provider，省略则用于 logout 全局失效。

- [x] 增加失败测试：共享 Domain 的两个 Provider context 各自发起请求，清理其中一个 owner 后，其请求返回 `undefined`，另一个仍正常提交。
- [x] 增加 Provider 卸载接线测试：卸载只清理本 Provider context 的请求。
- [x] 运行测试确认当前实现不能表达 owner 隔离。
- [x] 将协调状态改为 Domain 下按 owner 分桶；每桶独立 epoch、in-flight 和会话 tail，跨 Provider 不去重。
- [x] `useMessageHistory` 以完整 `UIKitContext` 为 owner；`useUIKitProvider` 在 scope dispose 时只清理该 context，logout 无 ready 守卫地全局清理。
- [x] 运行 uikit-im 全量测试，确认无回归。

### Task 4: 文档与交付门禁

**Files:**
- Modify: `docs/H5-PULL-REFRESH-FIX-PLAN.md`
- Modify: `TECH-DEBT.md`
- Modify: `.agent/skills/uikit-h5-adaptation/SKILL.md`
- Modify: `docs/superpowers/plans/2026-12-01-h5-pull-refresh-review-fixes.md`

- [x] 更新审查条目状态、45° 规则、点击文案和 Provider 生命周期约定，保留真机待验收项。
- [x] 运行 `cd packages/uikit-im && pnpm exec vitest --config vite.config.ts run`。
- [x] 运行 `pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit`。
- [x] 依次构建 contract、core、uikit-im 和 demo：`pnpm -F <pkg> build`。
- [x] 运行改动文件定向 ESLint 与 `git diff --check`；存量错误单独报告。
- [x] 检查 `git status --short`，不删除用户文件，不提交 Git。
