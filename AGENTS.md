# AGENTS 规则（easemob-uikit-vue）

本文件是仓库协作规则与 skill 路由入口。`easemob-uikit-vue` 是基于 `easemob-websdk`(websdk2 / SDK5) 的 Vue3 UIKit（pnpm workspace，核心包 `@easemob-community/uikit-im`）。

## 高优先级规则

- 协作沟通、计划、变更说明默认**中文**；对外组件 API / props / emits 的注释与文档尽量中英双语。
- 修改后**必须先验证再提交**：验证门禁是**类型检查 + 构建**，不是 lint 全绿。
  - 类型检查：`pnpm -F @easemob-community/uikit-im exec vue-tsc --noEmit`（0 错误）
  - 构建：`pnpm -F @easemob-community/uikit-im build`（= `vite build && vue-tsc --emitDeclarationOnly`，约 9s）
  - demo 类型检查：`cd apps/demo && pnpm exec vue-tsc --noEmit`
- **版本号同步**：`packages/uikit-im/package.json` 的 `version` 必须与根 `CHANGELOG.md` 最新版本段一致；正式版使用 `x.y.z`，beta 使用 `x.y.z-beta.N`，均按 SemVer 降序。发版/改版本号后提交前跑 `pnpm changelog:check`（唯一版本数据源是根 CHANGELOG，文档站 changelog 页通过 tabs 引入按包自动拆分的生成文件，禁止手写版本段）。
- **UIKit 发布必须留下真实 Git 标签**：涉及 im 的真实发布要求工作区干净，npm 发布成功后自动创建 `v<im版本>` annotated tag 并推送 origin；dry-run 或非 im 单包发布不打签。推签失败时核对原发布提交后跑 `pnpm release:tag -- <version> <commit> --push` 恢复，禁止把已发布版本擅自绑到新 HEAD。
- **beta 发布走独立 dist-tag**：`pnpm release:beta` 为 dry-run，`pnpm release:beta:publish` 为真实发布（用户 TTY 2FA）；仅接受 `x.y.z-beta.N` 并显式使用 `npm publish --tag beta`，latest 只接受正式版。多包 beta 保持拓扑序，发布后回读 `@beta` 并确认 `@latest` 未移动；im beta 同样自动创建 `v<im版本>` 标签。
- 每次 `git commit` 的 message 用**中文**；**不主动 `git push`**，不做其它 git 变更（reset/rebase/force 等），除非用户明确要求，且每次都需再确认。
- 暂存后确认没混入产物/依赖：`git diff --cached --name-only | grep -E 'dist/|node_modules/|\.tgz$'` 应为空（`dist/` 已 gitignore）。
- 大改动先写计划、等确认再编码；涉及公开 API（组件名 / props / emits / 导出）改动先说明影响面。
- 发现的技术债记进根 `TECH-DEBT.md`，逐条修复并勾选归档；不要为了「好看」大面积 `--fix` 未改动文件。
- **Avatar 形状统一走主题**：`Avatar` 组件默认读取 `themeStore.avatarShape`（`props.shape` 为 `undefined` 时回落）。业务组件/列表项/卡片中复用 `Avatar` 时，默认不要硬编码 `shape`；只有明确需要覆盖主题时才传入。已修复历史硬编码点：`UserCard`、`GroupCard`、`ContactItem*`、`GroupItem*`、`ContactList`、`GroupList`。
- **Avatar 徽标走内置 `badge*` props**：头像角标（未读数/红点）一律用 Avatar 内置 `badge` / `badgeDot` / `badgeMax` / `badgePlacement` / `badgeColor`（尺寸随头像按标准比例换算，基准 48px → 数字徽标 20 / 红点 9，内缩按形状分档）；**不要再用 `EmBadge` 包裹 `Avatar` 并自行覆写位置**。presence 指示器规格独立（Figma 1994:26192：固定 8px 核心 + 1.5px 分界环 = 总 11px，不随头像缩放），与徽标比例不混用。比例口径见 `docs/DESIGN-TOKEN-MAPPING.md` 第四节。
- **Header 底部分隔线统一走主题**：宽度 token `--uikit-header-border-width`（默认 `0px` 关闭）由 `themeStore.headerBorder` 驱动，`UIKitProvider :theme="{ headerBorder }"` / `useTheme().setHeaderBorder()` 一键开关（会话/通讯录/聊天/抽屉/EmModal header 全覆盖）。新增 header 不写死 `1px`，一律 `border-bottom: var(--uikit-header-border-width, 0px) solid <颜色 token>`；`EmModal` 的 `showHeaderDivider` prop 不传时回落全局开关，显式传入优先。
- **枚举字符串统一走 `src/constants/index.ts`**：会话类型/消息类型/消息状态/群成员角色/转发模式等枚举字符串（`CONVERSATION_TYPE`/`MESSAGE_TYPE`/`MESSAGE_STATUS`/`GROUP_MEMBER_ROLE`/`FORWARD_MODE`/`ACK_TYPE` 等）**禁止在业务代码（composables/sdk/modules/containers/story）硬编码字面量**，类型联合用导出的类型别名（`ConversationTypeValue` 等）；仅定义处（constants 自身、sdk 契约类型）与 SDK wire 协议字段（`'img'`/`'audio'`/`'txt'`）保留字面量。详见 skill `uikit-component-authoring` 第 8 节。

## 工具链事实（省掉重复踩坑）

- pnpm 9 workspace；Vue3 + Pinia(setup-store) + Vite + TS strict。
- eslint 是 `@antfu/eslint-config` **flat config**（根 `eslint.config.js`）：**`--ext` 无效**，直接传文件/目录路径。
- `no-console` 允许 `warn`/`error`，只禁 `log/info/debug`；`**/*.story.vue` 已放开 console/alert。
- 公开事件统一 **kebab-case**，由 `vue/custom-event-name-casing: ['error','kebab-case']` 强制。
- **demo 运行时走 vite alias `@easemob-community/uikit-im` → `packages/uikit-im/src`**（源码），改 src 刷新即生效，无需重建 dist；但 demo 的 `vue-tsc` 解析的是已构建 dist 类型，改公开 API 后要重建 dist 才能让 demo 类型检查一致。demo 当前为 workspace 源码直连模式（tgz 验证模式已于 1.9.0 收回，切换细节见 skill `uikit-demo-development`）。
- **SDK 双引入模式**：`easemob-websdk` 子包依赖声明恒为 `^5.0.0`（生产/发布，跟随 5.x 正式版与 beta 线）；本地 tgz 联调用 `pnpm sdk:use-tgz` / `pnpm sdk:use-npm` 切换（根 `package.json` 的 `pnpm.overrides` 指向根目录 `easemob-websdk-5.0.0.tgz`，切换后需 `pnpm install`）；`pnpm sdk:up` 更新到 range 内最新 SDK，`pnpm sdk:status` 查看当前模式。详见根 README「SDK 引入模式」与 skill `uikit-release-build`。
- **resolver/auto-imports 参数化生成**：core 与 uikit-im 的 `src/resolver.ts` / `src/auto-imports.ts` 均由 `packages/uikit-core/scripts/gen-aux-entries.mjs` 按包根 `aux-entries.config.mjs` 生成，**勿手改**；改动 composables 导出后跑 `pnpm -F <pkg> aux:gen`，build 前置 `--check` 卡漂移。
- macOS 自带 bash 3.2 无 `mapfile`。

## Skill 路由表

| Skill                              | 适用场景                                                                                              | 触发词示例                                                                                                                           | 文件                                                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `uikit-package-boundary`           | 三包归属判定：新功能（store/composable/组件/utils/domain/event/常量/文案）放 core 还是场景包；core 隔离规则与门禁                                                         | `新功能放哪`、`进 core`、`core 还是 im`、`包边界`、`加 store/组件 放哪个包`、`core 隔离`                                            | [.agent/skills/uikit-package-boundary/SKILL.md](.agent/skills/uikit-package-boundary/SKILL.md)                     |
| `uikit-component-authoring`        | 新增/修改组件、模块、容器；props/emits/导出/命名规范；枚举字符串常量规范                              | `写组件`、`加个组件`、`组件规范`、`emits 命名`、`Em 前缀`、`导出/resolver`、`常量`、`硬编码字符串`、`groupChat`                      | [.agent/skills/uikit-component-authoring/SKILL.md](.agent/skills/uikit-component-authoring/SKILL.md)               |
| `uikit-styling-theming`            | 改样式、主题、暗色、CSS 变量、颜色/圆角/动效 token                                                    | `改样式`、`主题`、`暗色`、`CSS 变量`、`颜色 token`、`unocss`                                                                         | [.agent/skills/uikit-styling-theming/SKILL.md](.agent/skills/uikit-styling-theming/SKILL.md)                       |
| `uikit-uiux-acceptance`            | UI/UX 验收规范：无障碍 / 热区 / 间距 / Type Scale / Do/Don't / 设计原则                               | `UIUX 验收`、`无障碍`、`focus-visible`、`44pt`、`Do/Don't`、`Design Tokens`、`对比度`                                                | [.agent/skills/uikit-uiux-acceptance/SKILL.md](.agent/skills/uikit-uiux-acceptance/SKILL.md)                       |
| `uikit-store-composable`           | 加/改 Pinia store、composable、状态管理、vueuse 用法                                                  | `加 store`、`写 composable`、`加 hook`、`状态管理`、`用 vueuse`                                                                      | [.agent/skills/uikit-store-composable/SKILL.md](.agent/skills/uikit-store-composable/SKILL.md)                     |
| `uikit-i18n-locale`                | 加/改文案、多语言、翻译 key                                                                           | `加文案`、`多语言`、`i18n`、`翻译`、`locale`                                                                                         | [.agent/skills/uikit-i18n-locale/SKILL.md](.agent/skills/uikit-i18n-locale/SKILL.md)                               |
| `uikit-tiptap-editor`              | 改消息输入框、富文本、@提及、编辑器行为                                                               | `改输入框`、`富文本`、`@提及`、`tiptap`、`编辑器`                                                                                    | [.agent/skills/uikit-tiptap-editor/SKILL.md](.agent/skills/uikit-tiptap-editor/SKILL.md)                           |
| `uikit-h5-adaptation`              | H5/移动端适配：安全区、键盘、下拉刷新、长按、viewport                                                 | `H5 适配`、`安全区`、`键盘`、`下拉刷新`、`长按`、`viewport`                                                                          | [.agent/skills/uikit-h5-adaptation/SKILL.md](.agent/skills/uikit-h5-adaptation/SKILL.md)                           |
| `uikit-contact-group-capabilities` | 单人与群组功能实现：联系人/好友/黑名单、群信息/成员/管理/公告/文件/名片                               | `单人功能`、`联系人功能`、`群组功能`、`群管理`、`通讯录功能`、`address book`                                                         | [.agent/skills/uikit-contact-group-capabilities/SKILL.md](.agent/skills/uikit-contact-group-capabilities/SKILL.md) |
| `uikit-user-attribute-extraction`  | 用户属性（昵称/头像/在线状态）提取：useUserInfo/useOwnUserInfo/usePresence、Avatar 复用、列表拆子组件 | `昵称`、`头像`、`用户属性`、`显示名`、`useUserInfo`、`头像不显示`、`sender name`                                                     | [.agent/skills/uikit-user-attribute-extraction/SKILL.md](.agent/skills/uikit-user-attribute-extraction/SKILL.md)   |
| `uikit-message-rendering`          | 消息渲染链路：气泡外壳/各类型气泡/图片三级展示/语音/合并消息/状态回执                                 | `改消息渲染`、`消息气泡`、`图片预览`、`语音消息`、`@提及高亮`、`消息翻译`、`合并消息`、`已读回执`                                    | [.agent/skills/uikit-message-rendering/SKILL.md](.agent/skills/uikit-message-rendering/SKILL.md)                   |
| `uikit-chat-interactions`          | 消息交互：操作菜单/引用/转发/多选/编辑/翻译/撤回/置顶/搜索/群已读                                     | `消息操作`、`长按菜单`、`右键菜单`、`引用`、`回复消息`、`转发`、`合并转发`、`多选`、`编辑消息`、`置顶消息`、`消息搜索`               | [.agent/skills/uikit-chat-interactions/SKILL.md](.agent/skills/uikit-chat-interactions/SKILL.md)                   |
| `uikit-chat-plugin-tabs`           | 插件机制与会话分栏：useChatPlugin 扩展点/插槽接管/tabs 定制                                           | `插件`、`useChatPlugin`、`扩展点`、`会话分栏`、`conversation-tabs`、`toolbar-extra`、`message-custom`、`自定义消息`、`插槽`          | [.agent/skills/uikit-chat-plugin-tabs/SKILL.md](.agent/skills/uikit-chat-plugin-tabs/SKILL.md)                     |
| `uikit-chatroom-design`            | 聊天室场景包设计约束：组件分层、通用壳子（InteractiveCard/OverlayManager/DanmakuStream）、属性 key 与弹幕类型契约 | `chatroom 设计`、`聊天室设计约束`、`live 组件分层`、`InteractiveCard`、`OverlayManager`、`商品卡/红包/优惠券`、`直播间 overlay`       | [.agent/skills/uikit-chatroom-design/SKILL.md](.agent/skills/uikit-chatroom-design/SKILL.md)                       |
| `uikit-provider-config`            | Provider 配置：features 开关/dataSource 接管/延迟初始化/token 过期/主题 prop                          | `provider`、`UIKitProvider`、`features`、`enableContact`、`enablePresence`、`dataSource`、`autoInit`、`onTokenExpired`、`theme prop` | [.agent/skills/uikit-provider-config/SKILL.md](.agent/skills/uikit-provider-config/SKILL.md)                       |
| `uikit-notification`               | 通知系统：页内弹窗/浏览器通知/免打扰/触发模式/权限申请                                                | `通知`、`useNotification`、`notifyBrowser`、`免打扰`、`triggerMode`、`通知权限`、`EmNotificationContainer`                           | [.agent/skills/uikit-notification/SKILL.md](.agent/skills/uikit-notification/SKILL.md)                             |
| `uikit-sdk-adapter-architecture`   | SDK 适配层维护：双 adapter / 中立契约 / repository / 生命周期 / 摇树隔离 / 加功能路径                  | `adapter 架构`、`双 adapter`、`SdkAdapter`、`改 domain`、`子路径入口`、`注入模式`、`4.x 适配`                                         | [.agent/skills/uikit-sdk-adapter-architecture/SKILL.md](.agent/skills/uikit-sdk-adapter-architecture/SKILL.md)   |
| `uikit-demo-development`           | demo 应用开发：源码直连/tgz 模式切换/登录/设置面板/演示数据注入/Dev Hints                             | `demo`、`apps/demo`、`登录页`、`自动登录`、`useDemoSettings`、`mock 数据`、`拼音 adapter`、`Dev Hints`、`chatConfig`、`tgz 联调`     | [.agent/skills/uikit-demo-development/SKILL.md](.agent/skills/uikit-demo-development/SKILL.md)                     |
| `uikit-docs-authoring`             | 文档站写作：VitePress 组件页/demo 块/gen:api API 表格/sidebar 登记                                    | `docs`、`文档站`、`vitepress`、`组件文档`、`demo 块`、`gen:api`、`@include`、`sidebar`                                               | [.agent/skills/uikit-docs-authoring/SKILL.md](.agent/skills/uikit-docs-authoring/SKILL.md)                         |
| `uikit-release-build`              | 打包发布：构建链路/产物结构/SDK 双引入模式/版本注入/图标引用校验                                      | `构建`、`vite build`、`vue-tsc`、`发布`、`打包`、`sdk:use-tgz`、`resolver`、`auto-imports`、`版本注入`                               | [.agent/skills/uikit-release-build/SKILL.md](.agent/skills/uikit-release-build/SKILL.md)                           |
| `uikit-lint-governance`            | 处理 eslint、lint 治理、非代码改动层决策、收尾提交                                                    | `跑 lint`、`清 lint`、`改 eslint 配置`、`提交前检查`                                                                                 | [.agent/skills/uikit-lint-governance/SKILL.md](.agent/skills/uikit-lint-governance/SKILL.md)                       |
| `uikit-cell-contract`              | Cell 类组件统一约束：列表项/导航项/操作行/信息行的视觉一致性 + EmCell 基础组件                        | `cell`、`cell 组件`、`cell 规范`、`列表项`、`list item`、`视觉统一`、`导航项`、`操作行`、`信息行`                                    | [.agent/skills/uikit-cell-contract/SKILL.md](.agent/skills/uikit-cell-contract/SKILL.md)                           |
| uikit-skill-authoring              | 新增/补录 skill：判定时机/结构/命名/格式约束/路由表登记/验证                                          | `新增 skill`、`加 skill`、`skill 规范`、`技能编写`、`什么时候加`、`路由表`、`SKILL.md`                                               | [.agent/skills/uikit-skill-authoring/SKILL.md](.agent/skills/uikit-skill-authoring/SKILL.md)                       |
| `uikit-log-analysis`               | 日志分析约定：log-store 导出格式 / ns 规律 / 链路对账 / 双环境 diff                                   | `日志分析`、`下载日志`、`.log`、`troubleshooting`、`环境问题对比`、`collectSdkLog`                                                   | [.agent/skills/uikit-log-analysis/SKILL.md](.agent/skills/uikit-log-analysis/SKILL.md)                             |

路由规则：

- 先按触发词匹配对应 skill；命中任意 `.agent/skills/*` 后，先用一句短话显式提示命中的 skill 名，例如：`本次命中 skill: uikit-styling-theming`。
- 多个命中时按「先理解层（component/store/styling/i18n/tiptap/h5 对应域）→ SDK 层（migration）→ 收尾（lint-governance）」组合。
- 涉及具体待修问题时，先查根 `TECH-DEBT.md` 是否已登记，避免重复排查。

## 上下文入口

- 依赖/规范体系：本文件「Skill 路由表」+ `.agent/skills/*`
- 技术债与待修：[TECH-DEBT.md](TECH-DEBT.md)
- Electron + 本地 DB 持久化预研：[ELECTRON-PERSISTENCE-RESEARCH.md](docs/ELECTRON-PERSISTENCE-RESEARCH.md)（对应 TECH-DEBT D85）
- 主题配置能力审查（字号/适老/密度）：[THEME-CAPABILITY-REVIEW.md](docs/THEME-CAPABILITY-REVIEW.md)（对应 TECH-DEBT D86，关联 D3/D4/D12）
- 设计稿 token 对照与落地口径（设计师 SCSS/Typography 方案 ↔ `--uikit-*` 映射、不引入项理由、规格校准清单、对接流程）：[DESIGN-TOKEN-MAPPING.md](docs/DESIGN-TOKEN-MAPPING.md)（关联 TECH-DEBT D127-D130）
- Demo 开发者友好模式预研：[DEMO-DEV-MODE-RESEARCH.md](docs/DEMO-DEV-MODE-RESEARCH.md)（对应 TECH-DEBT D87）
- 面性图标集接入方案预研（iconStyle 主题切换 + 选中态配对）：[ICON-STYLE-SYSTEM-RESEARCH.md](docs/ICON-STYLE-SYSTEM-RESEARCH.md)（对应 TECH-DEBT D90）
- 流式消息接入设计执行计划（内核薄 + 插件厚，AI/markdown 走插件）：[STREAMING-MESSAGE-PLAN.md](docs/STREAMING-MESSAGE-PLAN.md)（对应 TECH-DEBT D95）
- 聊天室 UIKit 设计规划（独立场景包 `@easemob-community/uikit-chatroom` + 抽共享基座 `@easemob-community/uikit-core` + 场景预设变种，H5-first）：[CHATROOM-UIKIT-DESIGN.md](docs/CHATROOM-UIKIT-DESIGN.md)（对应 TECH-DEBT D97，按时序 `@easemob-community/uikit-im` 1.x 开发完后启动）
- Chat 抽屉三种接管能力设计执行计划（整块 `#drawer` + 部分 `drawer-*` + 自绘壳 `EmChatDrawer`）：[CHAT-DRAWER-EXTENSION-PLAN.md](docs/CHAT-DRAWER-EXTENSION-PLAN.md)（对应 TECH-DEBT D119）
- uikit-im 组件插槽/Props 可控性反向评估（会话列表弹窗、名片弹窗、消息操作菜单等缺口矩阵）：[UIIM-CAPABILITY-REVIEW.md](docs/UIIM-CAPABILITY-REVIEW.md)（对应 TECH-DEBT D120）
- 用户资料拉取链路加固（100 分片 / websdk5 重试 / SDK 缓存预填 / 来源日志 / own 独立链路）：[USER-INFO-FETCH-RESILIENCE-PLAN.md](docs/USER-INFO-FETCH-RESILIENCE-PLAN.md)（对应 TECH-DEBT D152）
- 消费者验证清单（独立 Vue3 工程验证「好不好用」，发版前产物自检 + 下周 Demo 逐项打勾）：[CONSUMER-VALIDATION-CHECKLIST.md](docs/CONSUMER-VALIDATION-CHECKLIST.md)
- SDK 适配层 + 数据入口层抽象设计执行计划（双 adapter `websdk5`/`webim4` + 中立契约 `@easemob-community/uikit-sdk-contract` + repository 数据入口 + 能力映射/语义归一化，一套 UI 产物切 SDK 不重来、数据来源可插拔，对应 4.x SDK 低成本切换 + Electron 持久化）：[SDK-ADAPTER-ABSTRACTION-PLAN.md](docs/SDK-ADAPTER-ABSTRACTION-PLAN.md)（对应 TECH-DEBT D122，联动 D85）
- **SDK 源码参考（D122 双 adapter 专用，只读）**：4.x `easemob-websdk@4.24.2` 源码 `/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk/packages/IM/sdk`（入口 `src/entry.ts`）；5.x 源码 `/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk2`（入口 `src/index.ts`，git HEAD 对应 5.0.0 线）。仓库内软链锚点 `tmp/sdk-ref/websdk4|websdk5`（`tmp/` 已 gitignore，仅本机有效；rg/Grep 默认不跟随软链，搜索请直接用绝对路径）。核对两代 SDK 的 API/wire/事件行为时直接进对应源码核实，禁止凭记忆
- 微前端 OA 基座宿主兼容性预研（集成形态选择 + 单例作用域/主题作用域/window 副作用/SDK 单例与卸载 4 点风险清单 + 与 D122 决策 17–20 衔接）：[MICRO-FRONTEND-COMPATIBILITY.md](docs/MICRO-FRONTEND-COMPATIBILITY.md)（对应 TECH-DEBT D125）
- IM 职责边界与 OA↔UIKIT 接入契约（五包封顶 + 扩展点复用 + 不做清单 + 接入契约 + 按触发点落地）：[IM-RESPONSIBILITY-BOUNDARY.md](docs/IM-RESPONSIBILITY-BOUNDARY.md)（对应 TECH-DEBT D126）
- 核心包源码：`packages/uikit-im/src`（`components/` 原子、`modules/` 业务块、`containers/` 页面容器、`store/`、`composables/`、`sdk/`、`theme/`、`locale/`）
- 共享基座包源码：`packages/uikit-core/src`（`@easemob-community/uikit-core`，P1 Step 1 已迁入：sdk 基座层 client/wire 类型/user-info & presence domain/连接级事件/notice 工具、store client/theme/user-info/presence、composables/types、constants、locale、通用 utils logger/log-store/sdk-log-capture/sdk-error；core 内禁止 import uikit-im，uikit-im 侧一律经 `@easemob-community/uikit-core` 裸 specifier 引用；**core 引擎层 sdk/constants/utils 保持纯 TS**：禁 vue/pinia/@vueuse 值依赖（门禁 `packages/uikit-core/scripts/check-engine-isolation.mjs`），locale 纯逻辑在 `locale/messages.ts`，响应式 `useLocale` 在 `locale/use-locale.ts`）
- 示例工程：`apps/demo`（vite alias 直连源码）；文档内容源：`apps/docs`（Markdown/demo/API 生成脚本/`docs.manifest.mjs`），VitePress 站壳已拆到同级仓库 `../easemob-community-docs`（聚合 Vue / uniApp 文档，构建时同步 `.content/`）
- 组件 story：`packages/uikit-im/src/**/*.story.vue`（Histoire）
- 集成侧产物（面向下游接入者，与内部 `.agent/skills/*` 相互独立）：Skills 包 `integrations/skills/`（入口 `SKILL.md`，同步脚本 `scripts/gen-skill.mjs`）+ MCP 服务 `packages/mcp/`（`@easemob-community/uikit-mcp`，stdio 传输，数据源 `apps/docs`，构建前跑 `scripts/sync-docs.mjs`）
