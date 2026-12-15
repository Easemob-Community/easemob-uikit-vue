# Vue3 UIKit 打包发布与构建契约（build / SDK 引入模式 / 产物结构）

> 命中本 skill 时，先说一句：**本次命中 skill: uikit-release-build**。

## 触发词

- `构建` / `build` / `vite build` / `vue-tsc` / `类型检查`
- `发布` / `npm publish` / `beta 发布` / `预发布` / `dist-tag` / `打包` / `产物` / `dist`
- `SDK 引入` / `sdk:use-tgz` / `sdk:use-npm` / `sdk:up` / `pnpm overrides`
- `resolver` / `auto-imports` / `按需引入` / `unplugin`
- `版本注入` / `__EASEMOB_UIKIT_VERSION__` / `__EASEMOB_SDK_VERSION__`

## 目标

仓库的构建/发布硬事实：**验证门禁**（类型检查 + 构建，不是 lint 全绿）、**产物结构**
（ES + UMD + 类型 + theme.css + resolver/auto-imports 轻量子包）、**SDK 双引入模式**
（npm 生产 / tgz 联调）、**构建期图标引用校验**与**版本注入**。避免五类翻车：

1. 只跑 lint 就当验证通过；
2. 改公开 API 后不重建 dist，demo 的 vue-tsc 还在读旧类型；
3. `sdk:use-tgz` 联调后把 `pnpm.overrides` 误提交；
4. 发布前不 build，或把 dev 产物/本地 tgz 打进发布包；
5. 手动改 dist 产物文件。

## 1. 验证门禁（提交前必做，AGENTS 规则）

- 类型检查：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit`（0 错误）；
- 构建：`pnpm -F @easemob-community/uikit-im build`（约 9s，链路见 §2）；
- demo 类型检查：`cd apps/demo && pnpm exec vue-tsc --noEmit`；
- **demo 运行时走 vite alias 直连 `packages/uikit-im/src` 源码**（改 src 刷新即生效），
  但 demo 的 `vue-tsc` 解析的是**已构建的 dist 类型**——改公开 API（props/emits/导出）后
  必须先重建 dist，否则 demo 类型检查与运行时不一致。
- **版本号同步**：发版改版本号时，`packages/uikit-im/package.json` 的 `version` 必须与根
  `CHANGELOG.md` 最新版本段（正式版 `## x.y.z (日期)` / beta `## x.y.z-beta.N (日期)`）一致；
  提交前跑 `pnpm changelog:check`（`scripts/check-version-sync.mjs`：校验 package.json 与根
  CHANGELOG 一致、版本段按 SemVer 降序无重复，支持 prerelease；文档站 `apps/docs/guide/changelog.md`
  无手写版本段）。根 CHANGELOG 是唯一版本数据源，文档站通过 `@include` 引用，禁止再单独维护文档站版本段。

## 2. 构建链路与产物结构（`packages/uikit-im`）

### 2.1 build 脚本

`node ../uikit-core/scripts/check-icon-refs.mjs . ../uikit-core/src/assets/icons`（P1 Step 4 起
图标库与脚本归 core，uikit-im 参数化复用同一脚本）→
`node ../uikit-core/scripts/gen-aux-entries.mjs . --check`（P1 Step 7 起 resolver/auto-imports
由该共享脚本参数化生成，各包一份 `aux-entries.config.mjs` 配置 + `src/resolver.ts` /
`src/auto-imports.ts` 产物，--check 校验漂移；改动 composables 导出后跑 `aux:gen` 重新生成）→
`vite build`（主库）→ `vite build --config vite.aux.config.ts`
（轻量子包）→ `vue-tsc --emitDeclarationOnly --project tsconfig.build.json`（类型产物）。
d.ts 对 core 的引用保持裸包名 `@easemob-community/uikit-core`（vite-plugin-dts `aliasesExclude`，
防止 tsconfig paths 把它展开成 `../../uikit-core/src` 相对路径）。

### 2.2 主构建（vite.config.ts）

- lib entry `src/index.ts`，formats `['es', 'umd']`，fileName `easemob-uikit-im.js` /
  `easemob-uikit-im.umd.cjs`，全局名 `EasemobUIKit`；
- `external: ['vue', 'pinia', 'easemob-websdk', '@easemob-community/uikit-core']`（配合 peerDependencies /
  core 基座外置，P1 Step 4 起原子组件/theme/图标库均在 core）；
- `output.exports: 'named'`（同时有命名导出与 default 导出时显式声明，避免 Rollup 警告
  "Consumers will have to use EasemobUIKit.default"；`install` 是命名导出，UMD 用户可直接
  `app.use(EasemobUIKit)`）；globals：`Vue` / `Pinia` / `Easemob`（SDK）；
- `cssCodeSplit: false` + `assetFileNames`：`style.css` 重命名为 `theme/index.css`（导出路径
  `@easemob-community/uikit-im/theme` 指向它）；
- 版本注入：`define` 注入 `__EASEMOB_SDK_VERSION__` / `__EASEMOB_UIKIT_VERSION__`
  （构建期读 sdk 与 uikit 的 package.json，向上查找兼容 SDK 新旧入口）；
- `vite-plugin-dts`：`insertTypesEntry: true` 生成 `dist/index.d.ts`，
  `exclude: ['*.config.ts', 'src/histoire-setup.ts']`。

### 2.3 轻量子包（vite.aux.config.ts）

- `@easemob-community/uikit-im/resolver`（EasemobUIKitResolver，unplugin-vue-components）与
  `@easemob-community/uikit-im/auto-imports`（EasemobUIKitImports，unplugin-auto-import）单独打包，
  避免混进全量 bundle 导致 tree-shaking 不友好；
- P1 Step 7 起 `@easemob-community/uikit-core` 有平行入口 `./resolver`（EasemobUIKitCoreResolver）/
  `./auto-imports`（EasemobUIKitCoreImports，17 个 core 共享 hook），chatroom 等场景包直接复用；
  两包的 `src/resolver.ts` / `src/auto-imports.ts` 均由
  `packages/uikit-core/scripts/gen-aux-entries.mjs` 按各包 `aux-entries.config.mjs` 参数化生成，
  勿手改（build 前置 `--check` 卡漂移）；
- `emptyOutDir: false`——**必须保留主构建产物**，不能清空 dist。

### 2.4 package.json 契约

- `main` = umd.cjs / `module` = es / `types` = index.d.ts；`exports` 含 `.` / `./resolver` /
  `./auto-imports` / `./theme`（`./theme` 直接指向 `dist/theme/index.css`）；
- `files: ["dist"]`——发布只带 dist；
- `peerDependencies`: `pinia ^2.1.0`、`vue ^3.3.0`；`dependencies`:
  `@tiptap/* ^3.30.0`、`@vueuse/core ^14.4.0`、`easemob-websdk ^5.0.0`；
- `tsconfig.build.json`：extends 主 tsconfig，exclude `node_modules` / `dist` / `*.config.ts`。

## 3. 构建期图标引用校验（`packages/uikit-core/scripts/check-icon-refs.mjs`）

- P1 Step 4 起：图标库（`src/assets/icons`）与 EmIcon 组件迁入 `@easemob-community/uikit-core`，
  校验脚本随迁 core 并参数化为 `node check-icon-refs.mjs [scanPkgRoot] [iconsDir]`；
  core 构建前置默认校验自身；uikit-im 构建前置以
  `node ../uikit-core/scripts/check-icon-refs.mjs . ../uikit-core/src/assets/icons`
  复用同一脚本扫描自身 src（工具链防复制，禁止拷贝脚本）；
- 扫描 `src` 下所有 `.vue` / `.ts`（**含 `*.story.vue`，它们也真实渲染**），
  提取 `EmIcon` 的 name 引用（`name="分类/图标名"`、`:name="'...'"`、TS 里 `icon: '...'`），
  与 icons 目录下实际 SVG 比对；
- 缺失引用**非零码退出**，避免图标拼错/删漏后静默不渲染；
- 识别方式：匹配形如 `'分类/图标名'` 的字符串字面量，且分类必须是 assets/icons 下真实
  存在的目录（不会误报 `'text/plain'` 等无关字符串）；
- **已知局限**：动态拼接的 name（如 `icon: 'actions/' + type`）无法静态扫描，依赖 code
  review 与运行期 EmIcon 的 miss warn 兜底；
- 独立运行：`pnpm -F @easemob-community/uikit-core icons:check` 或 `pnpm -F @easemob-community/uikit-im icons:check`。

## 4. SDK 双引入模式（根 `scripts/switch-sdk.mjs`）

- **npm 模式（默认/生产）**：`easemob-websdk` 子包依赖声明恒为 `^5.0.0`（跟随 5.x 正式版
  与 beta 线），发布与构建使用 npm registry 包；
- **tgz 模式（dev 联调）**：根 `package.json` 的 `pnpm.overrides` 指向
  `file:./easemob-websdk-5.0.0.tgz`，本地安装/构建全部使用 tgz 内容，**不改子包依赖声明**；
- 命令：`pnpm sdk:use-tgz` / `pnpm sdk:use-npm` / `pnpm sdk:status` / `pnpm sdk:up`
  （= `node scripts/switch-sdk.mjs up`：快照各包声明 → `pnpm up -r` 升级到 range 内最新 →
  按原文恢复声明行 → `pnpm install`；**不要直接跑 `pnpm up [-r] easemob-websdk`**，
  前者根级不生效，后者会把声明改写为最新版本号、违反「声明恒为 ^5.0.0」约定，D146）；
- **切换后必须重新 `pnpm install` 生效**（可加 `--install` 自动重装）；
- 检查当前模式：`pnpm sdk:status`；tgz 模式仅影响本地安装/构建，发布不受影响。

## 5. npm 发布编排（`scripts/publish.mjs`）

- **默认演练**：`pnpm release`（= `node scripts/publish.mjs`）跑门禁 + 构建 + `pnpm pack` +
  `npm publish --dry-run --tag latest`，不上传；**真实正式版发布**：`pnpm release:publish`（`--publish`），
  npm CLI 自动拉起浏览器完成 passkey 2FA（TOTP 已被 npm 弃用，浏览器 WebAuthn 是现行交互验证方式）。
- **发布通道与版本强绑定**：`latest` 只接受 `x.y.z`，`beta` 只接受 `x.y.z-beta.N`；
  `scripts/release-channel.mjs` 在构建/上传前拒绝通道不匹配，正式版与 beta 的 `npm publish`
  都显式传 `--tag`，禁止依赖 npm 默认 tag。beta 演练与真实发布：

  ```bash
  pnpm release:beta --only sdk-websdk5,im
  pnpm release:beta:publish --only sdk-websdk5,im
  ```

  多包 beta 必须沿用拓扑序；上例先发布 websdk5 adapter，再发布依赖它的 im。未变化的已发布
  正式版依赖会按 registry 版本检查跳过，不会重发。真实发布后脚本回读 `<包>@<通道>`，确认
  dist-tag 指向刚发布版本。
- **beta 安装与发布后核验**：消费者使用 `npm install @easemob-community/uikit-im@beta` 或
  `npm install @easemob-community/uikit-im@3.14.1-beta.1`；发布后分别用 `npm view <包>@beta version`
  和 `npm view <包>@latest version`（均带官方 `--registry`）确认 beta 已更新且 latest 未移动。
- **pnpm pack + npm publish 组合的原因**：子包间 `workspace:^` 互引只有 pnpm pack 会改写为真实
  版本号（npm publish 原样发出会让消费者解析失败）；浏览器 2FA 挑战是 npm CLI 能力（pnpm 9 不支持）。
  脚本打包后还会校验产物 manifest 不含 `workspace:`。
- 拓扑序固化在脚本 `PACKAGES`：sdk-contract → sdk-websdk5 / sdk-webim4 → core → im → chatroom → mcp；
  构建时先构建所选包的工作区依赖，即使依赖已发布或未选中上传。
  `npm view` 检查到版本已存在则自动跳过（幂等可重跑）；支持 `--only` / `--from` / `--skip-build`。
- **门禁**：根 `pnpm.overrides` 不得残留任何 `file:` 本地 tgz（会污染 pnpm pack 的 workspace 版本改写，
  曾实测改写出旧版 `core@^2.8.6`）；`changelog:check`；暂存区无 dist/node_modules/.tgz；
  真实发布要求已 `npm login --registry https://registry.npmjs.org`。
- **真实 UIKit tag 自动推送（含 beta）**：涉及 im 的真实发布先要求工作区干净，固定 HEAD 并校验该提交的 im 版本、
  CHANGELOG 与本地/远端 tag 无冲突；npm 实际发布 im 成功后立即创建 `v<im版本>` annotated tag 并推送
  origin（beta 示例：`v3.14.1-beta.1`）。dry-run、`--only core` 等不含 im 的发布不打签；registry 已存在而跳过 im 时也不把旧版本擅自
  绑定到当前 HEAD。推签失败或补签时核对原提交后执行 `pnpm release:tag -- <version> <commit> --push`；
  去掉 `--push` 可先 dry-run。脚本会拒绝覆盖同名不同 commit 的本地/远端标签。
- **registry 固定为 `https://registry.npmjs.org`**：本机全局 `~/.npmrc` 指向 npmmirror 只读镜像，
  脚本所有 npm 调用（whoami / view / publish）都显式带 `--registry`，登录也要对准官方源。
- 首次发布 scoped 包必须 `--access public`（脚本已内置）；发布后建议在 npm 网页端把包级
  Publishing access 设为「Require two-factor authentication and disallow tokens」。
- **真实发布必须在用户自己的终端（TTY）里跑 `pnpm release:publish` 或 `pnpm release:beta:publish`**：npm 的 2FA 交互
  （passkey 浏览器挑战 / TOTP 动态码提示）需要真实终端，在 agent 后台/非 TTY 环境会直接
  报 `EOTP` 失败（2026-09 首发实测）。演练（dry-run）无此限制，可在 agent 内跑。
- 账号 2FA 形态决定交互方式：TOTP（验证器 App）→ 终端提示 `Enter one-time password:`；
  passkey → 自动弹浏览器。npm 正在淘汰 TOTP，建议换 passkey。
- 单包补发：`pnpm release:publish --only <短名>`（如 `--only im`；pnpm run 会自动透传参数）。

## 6. 根 workspace 与常用脚本（pnpm 9 / pnpm-workspace.yaml）

- workspace：`packages/*`（@easemob-community/uikit-im）+ `apps/*`（demo / docs）；
- 根脚本：`build` = `pnpm -r build`；`dev` = `pnpm -F @easemob-community/uikit-im story:dev`（Histoire）；
  `test` = vitest；`lint` = `eslint .`；`format` = `prettier --write .`；
  `release` = 正式版发布演练（dry-run）、`release:publish` = 真实正式版发布、
  `release:beta` = beta 演练、`release:beta:publish` = 真实 beta 发布（见 §5）、`release:tag` = UIKit 打签/恢复；
- `packageManager: pnpm@9.12.3`；`engines.node >= 18`；
- **提交前检查**：`git diff --cached --name-only | grep -E 'dist/|node_modules/|\.tgz$'`
  应为空（`dist/` 已 gitignore，但 tgz 模式改动的根 package.json 是真实 diff）。

## 硬规则 vs 软约定

**硬规则：**

- 验证门禁是**类型检查 + 构建**（0 错误），不是 lint 全绿。
- 改公开 API 后必须重建 dist（demo 类型检查解析 dist 类型）；改 src 内部实现无需重建。
- 发布前必须 `pnpm -F @easemob-community/uikit-im build`，发布包只含 `dist`（files 白名单）。
- 构建失败（含图标引用缺失）不允许绕过/注释校验强行发布。
- 正式版只能走 `latest`，`x.y.z-beta.N` 只能走 `beta`；不得省略显式 `--tag` 或绕过 CHANGELOG prerelease 校验。
- beta 多包发布仍按拓扑序先发依赖；发布后必须核验 `beta` 与 `latest` 两个 dist-tag。
- 本地 tgz 联调后切回 npm 模式并 `pnpm install` 验证，禁止把 `pnpm.overrides` 提交上去。

**软约定：**

- 版本号只改 `packages/uikit-im/package.json` 的 `version`（构建期自动注入产物与类型）；
  根 package.json 的 version 是 workspace 私有的，不随包发布。
- `sdk:use-tgz` 前确认根目录存在对应 tgz（脚本会检查并提示）。

## 已知漂移（改到相关文件时注意）

- `easemob-websdk` 依赖声明是 `^5.0.0`（README 中写 `^5.0.0-beta.1` 的旧描述已过时），
  以 `packages/uikit-im/package.json` 为准。
- `contactFetchMode: 'page'` 目前 SDK 未暴露分页游标接口，实际按全量返回处理（与构建无关，
  但涉及发布文档措辞）。
- UMD 产物 `easemob-uikit-im.umd.cjs` 是 CJS 扩展名 + UMD 格式（Vite 命名约定），不要改成
  `.umd.js` 或 `.cjs` 单格式。

## 反面清单

- ❌ 只跑 `pnpm lint` 就提交——门禁是类型检查 + 构建。
- ❌ 改完 props/emits/导出不重建 dist——demo vue-tsc 报错或类型过期。
- ❌ `sdk:use-tgz --install` 后直接提交——根 package.json 带上了 overrides。
- ❌ 发布前不 build / 用 story 产物当库产物。
- ❌ prerelease 直接 `npm publish` 省略 `--tag beta`——可能把 beta 写到 `latest`，污染普通安装。
- ❌ beta 通道发布 stable 或 latest 通道发布 beta——通道语义混乱；必须让脚本报错后修正版本/命令。
- ❌ 为发 beta 绕过 `changelog:check`——版本同步与文档拆分会漂移，Git 标签预检也无法完整溯源。
- ❌ 手动改 dist 里任何文件——一律由 build 重新生成。
- ❌ 在 resolver/auto-imports 子包里塞组件本体——破坏轻量子包设计。
- ❌ `git add` 把 `easemob-websdk-*.tgz` / `easemob-uikit-im-*.tgz` 当发布源——仓库根 tgz 仅联调用。
