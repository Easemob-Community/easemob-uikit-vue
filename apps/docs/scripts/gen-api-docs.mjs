/**
 * UIKit API 文档自动生成脚本
 *
 * 解析组件 <script setup> 中的：
 * - `export interface XxxProps`（属性 + JSDoc 注释），支持同目录 types.ts 声明
 *   （如 chatroom-container 的 ChatroomContainerProps）与内联 `defineProps<{...}>()`
 * - `withDefaults(defineProps<XxxProps>(), {...})` 默认值
 * - `export interface XxxEmits` / `defineEmits<{...}>()` 事件（含 types.ts 声明兜底）
 * - 模板中的 <slot name="..."> 插槽
 *
 * 多包参数化（P5）：PACKAGES 配置表驱动，每个包独立声明源根目录与白名单，
 * 输出隔离到 .vitepress/gen/<pkg>/ 子目录（uikit-im 保持根目录零漂移）。
 * 原子组件（components）生成 markdown 表格片段；业务模块容器（modules）与
 * 顶级容器（containers）额外递归展开嵌套配置类型（如 ChatConfig）为子小节。
 * 页面通过 `<!-- @include: ../.vitepress/gen/<pkg>/<x>.md -->` 引用。
 *
 * 用法：pnpm gen:api（全量遍历 PACKAGES，支持增量重跑，重复执行覆盖生成）
 */
/* eslint-disable no-console -- CLI 脚本日志输出 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

const __dirname = dirname(fileURLToPath(import.meta.url))

/** 各包 API 生成配置：包名 → 源根目录 + 白名单 + 输出目录（.vitepress/gen/<pkg>/） */
const PACKAGES = [
  {
    name: 'uikit-im',
    // 原子组件 P1 抽核后位于 core 包（uikit-im 全量 re-export，文档页归属不变）
    componentsRoot: join(__dirname, '../../../packages/uikit-core/src/components'),
    modulesRoot: join(__dirname, '../../../packages/uikit-im/src/modules'),
    containersRoot: join(__dirname, '../../../packages/uikit-im/src/containers'),
    outputDir: join(__dirname, '../.vitepress/gen'),
    /**
     * 27 个原子组件（P1 抽核后大部分位于 core 包，uikit-im 全量 re-export，
     * 文档页归属不变）：字符串 = 当前包 componentsRoot 下；对象 = 显式指定根目录
     * （root）与文件路径（file，当 .vue 文件名与组件名不一致时，如 xxx-modal
     * 形态与基础组件同目录）。
     */
    components: [
      'action-sheet',
      'avatar',
      'badge',
      'button',
      'cell',
      'checkbox',
      'copyable-text',
      'empty',
      'emoji-picker',
      // group-card 仍在 uikit-im 包内（未迁 core），显式指向本包组件根
      { name: 'group-card', root: join(__dirname, '../../../packages/uikit-im/src/components') },
      // 弹窗形态与基础卡片同目录（group-card/group-card-modal.vue），用 file 显式指定
      { name: 'group-card-modal', root: join(__dirname, '../../../packages/uikit-im/src/components'), file: 'group-card/group-card-modal.vue' },
      'icon',
      'icon-button',
      'image-viewer',
      'input',
      'modal',
      'notification',
      'popup',
      'presence-avatar',
      'presence-selector',
      // 业务封装形态（实现在 core，经 uikit-im re-export，文档页归属不变；
      // 与 presence-selector.vue 同目录，用 file 显式指定）
      { name: 'presence-selector-modal', file: 'presence-selector/presence-selector-modal.vue' },
      { name: 'presence-selector-popup', file: 'presence-selector/presence-selector-popup.vue' },
      'resizable',
      'scroll-to-top',
      'skeleton',
      'status-banner',
      'switch',
      'text',
      'toast',
      'user-card',
      // 同 group-card-modal：弹窗形态与 user-card.vue 同目录
      { name: 'user-card-modal', root: join(__dirname, '../../../packages/uikit-im/src/components'), file: 'user-card/user-card-modal.vue' },
    ],
    /**
     * 业务模块容器白名单：输出名 → 组件相对 modules 的文件路径。
     * Props 接口按「首个 *Props 结尾的 interface」宽松匹配（如 ChatProps /
     * ConversationListProps），emits 按「首个 *Emits 结尾的 interface」匹配。
     * nestedOnly：仅展开这些嵌套路径（其余成员显示类型原文）；不配置则全量展开。
     */
    modules: [
      { name: 'chat-container', file: 'chat/chat.vue' },
      { name: 'conversation-container', file: 'conversation/conversation-list.vue' },
      // contact-container（containers/contact-container.vue）虽有 Props 接口，但大量成员
      // 缺 JSDoc（Contact/Group 子列表配置段），gen 表会大片空白，页面维持手写不接入；
      // 同理不要错接 contact-list.vue（联系人列表，与页面内容不符）
      { name: 'group-container', file: 'group/group-list.vue' },
      // message-list：config 为完整 ChatConfig，本组件只消费 messageList 子树；
      // 但为保持与 chat-container 一致的配置全景展示，仍全量展开（父表每项均可锚点跳转）
      { name: 'message-list', file: 'chat/message-list/message-list.vue' },
      { name: 'multi-body-message', file: 'chat/message-item/multi-body-message.vue' },
      // ---- 群管理模块（group-management.md / chat-container.md）----
      { name: 'group-management-section', file: 'group/group-management-section.vue' },
      { name: 'group-announcement', file: 'group/group-announcement.vue' },
      { name: 'group-member-list', file: 'group/group-member-list.vue' },
      { name: 'group-detail', file: 'group/group-detail.vue' },
      // 群管理二级页（group-management/ 子组件）；输出名加 group- 前缀避免与
      // contact 模块 block-list 撞名，Props 按宽松 *Props 后缀匹配（如 MuteListProps）
      { name: 'group-mute-list', file: 'group/group-management/mute-list.vue' },
      { name: 'group-blocklist', file: 'group/group-management/block-list.vue' },
      { name: 'group-allowlist', file: 'group/group-management/allow-list.vue' },
      { name: 'group-shared-file-list', file: 'group/group-management/shared-file-list.vue' },
      { name: 'group-join-request-list', file: 'group/group-management/join-request-list.vue' },
      // 入群邀请弹窗（chat-container.md「弹窗接管」独立使用小节）
      { name: 'invite-member-modal', file: 'group/invite-member-modal.vue' },
      // ---- 黑名单模块（block-list.md）----
      { name: 'block-list', file: 'contact/block-list.vue' },
      { name: 'block-list-add-modal', file: 'contact/block-list-add-modal.vue' },
      // ---- 通讯录模块（contact-container.md）----
      { name: 'contact-detail', file: 'contact/contact-detail.vue' },
      { name: 'contact-notice-list', file: 'contact/contact-notice-list.vue' },
      // 穿梭框（modal.md）
      { name: 'contact-transfer-modal', file: 'contact/contact-transfer-modal.vue' },
      // ---- 聊天模块（chat-container.md）----
      { name: 'group-read-receipt-modal', file: 'chat/group-read-receipt-modal/group-read-receipt-modal.vue' },
      { name: 'chat-info-drawer', file: 'chat/drawer/chat-info-drawer.vue' },
    ],
    /**
     * 顶级容器白名单：相对 containers 的 .vue 路径，复用 MODULES 的生成逻辑
     * （接口名不匹配 ${pascal}Props 时按首个 *Props 后缀宽松匹配，如 ProviderProps）。
     * nestedOnly：仅展开这些嵌套路径（theme / notification / logger 为内联对象类型，
     * dataSource / noticeConfig / sdkConfig / h5 等为外部类型，显示类型原文即可）。
     */
    containers: [
      {
        name: 'uikit-provider',
        file: 'uikit-provider/uikit-provider.vue',
        nestedOnly: ['theme', 'notification', 'logger'],
      },
      // 黑名单 / 联系人列表独立容器（block-list.md），无嵌套配置类型
      { name: 'block-list-container', file: 'block-list-container/block-list-container.vue' },
      { name: 'contact-list-container', file: 'contact-list-container/contact-list-container.vue' },
      // 地址簿聚合容器（address-book-container.md）；entries 为数组类型不展开，
      // AddressBookContainerEntry 字段说明保留在页面 prose 注记
      { name: 'address-book-container', file: 'address-book-container/address-book-container.vue' },
    ],
  },
  {
    name: 'chatroom',
    modulesRoot: join(__dirname, '../../../packages/uikit-chatroom/src/modules'),
    containersRoot: join(__dirname, '../../../packages/uikit-chatroom/src/containers'),
    outputDir: join(__dirname, '../.vitepress/gen/chatroom'),
    /**
     * 聊天室场景包业务组件白名单（相对 modules 的文件路径，输出名即文档页引用名）。
     * Props 查找顺序：scriptSetup 内精确 ${pascal}Props → 宽松 *Props 后缀 →
     * 同目录 types.ts 精确（如 ChatroomContainerProps）→ 内联 defineProps<{...}>()。
     * 无 props/emits/slots 的内部件（mic-queue / lottery-entry / virtual-list）不进白名单。
     */
    modules: [
      // 直播组件集（P4 review 自绘弹幕/横幅/商品卡/输入区）
      { name: 'chatroom-live-danmaku-stream', file: 'chatroom/live/chatroom-live-danmaku-stream.vue' },
      { name: 'chatroom-live-top-bar', file: 'chatroom/live/chatroom-live-top-bar.vue' },
      { name: 'chatroom-live-input-bar', file: 'chatroom/live/chatroom-live-input-bar.vue' },
      { name: 'chatroom-gift-bar', file: 'chatroom/live/chatroom-gift-bar.vue' },
      { name: 'chatroom-live-welcome-banner', file: 'chatroom/live/chatroom-live-welcome-banner.vue' },
      { name: 'chatroom-live-interactive-card', file: 'chatroom/live/chatroom-live-interactive-card.vue' },
      { name: 'chatroom-live-overlay-manager', file: 'chatroom/live/chatroom-live-overlay-manager.vue' },
      { name: 'chatroom-live-fullscreen-effect', file: 'chatroom/live/chatroom-live-fullscreen-effect.vue' },
      // PC 模式（P5）：split 分栏 / 成员常驻侧栏 / 右键菜单
      { name: 'chatroom-split-layout', file: 'chatroom/pc/chatroom-split-layout.vue' },
      { name: 'chatroom-member-sidebar', file: 'chatroom/pc/chatroom-member-sidebar.vue' },
      { name: 'chatroom-context-menu', file: 'chatroom/pc/chatroom-context-menu.vue' },
    ],
    /**
     * 顶级容器：EmChatroomContainer。Props/Emits 声明在 types.ts
     * （ChatroomContainerProps / ChatroomContainerEmits，脚本经 typeIndex 兜底查找）；
     * ChatroomSceneConfig 定义在 composables，不在类型索引内，显示类型原文。
     */
    containers: [
      { name: 'chatroom-container', file: 'chatroom-container/chatroom-container.vue' },
    ],
  },
]

function kebabToPascal(name) {
  return name
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}

/** 嵌套小节锚点 id：路径点号转连字符（如 config.messageList → config-message-list） */
function anchorId(path) {
  return path.toLowerCase().replace(/\./g, '-')
}

/** 提取 JSDoc 全部非空行（不转义） */
function getDocLines(node) {
  const jsDocs = node.jsDoc
  if (!jsDocs || jsDocs.length === 0) {
    return []
  }
  const jsDoc = jsDocs[0]
  const comment = jsDoc.comment
  let text = ''
  if (comment) {
    text = Array.isArray(comment)
      ? comment.map(part => part.text ?? '').join('')
      : comment.text ?? String(comment)
  }
  if (jsDoc.tags && jsDoc.tags.length > 0) {
    // 说明文字中含「@我」「@提及（@mention）」等会被 TS 误判为 JSDoc tag
    // （以空格分隔的 @ 起头即解析为 tag，tag 名/说明吞掉原文），导致 @ 之后说明截断；
    // 非标准 tag 一律按原文拼回（@ + tag 名 + tag 说明），标准 tag（param/deprecated 等）跳过
    const STANDARD_TAGS = new Set(['param', 'returns', 'return', 'example', 'deprecated', 'throws', 'see', 'type', 'default'])
    const parts = []
    if (text) {
      parts.push(text)
    }
    for (const tag of jsDoc.tags) {
      const name = tag.tagName.getText()
      if (STANDARD_TAGS.has(name)) {
        continue
      }
      const tagComment = tag.comment
      const c = Array.isArray(tagComment)
        ? tagComment.map(part => part.text ?? '').join('')
        : tagComment ?? ''
      // tag 说明以英文/数字起头时补回 tag 名后的分隔空格（原文空格被 TS 当作 tag 名终止符吞掉）
      parts.push(c && /^[a-z0-9]/i.test(c) ? `@${name} ${c}` : `@${name}${c}`)
    }
    text = parts.join(' ')
  }
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
}

/**
 * 转义说明文本中的 `<`（避免 `Promise<false>` 之类被 markdown-it 误判为 HTML 标签），
 * 并转义双花括号占位符（{{word}} 等——页面处于 Vue 模板环境，见 escapeCell 注释）。
 */
function escapeDocHtml(text) {
  return text
    .replace(/</g, '&lt;')
    .replace(/\{\{/g, '&#123;&#123;')
    .replace(/\}\}/g, '&#125;&#125;')
}

/**
 * 成员说明：取完整 JSDoc（多行注释逐行合并，换行由 escapeCell 转 `<br>`）。
 * 只取第一行会丢失后续说明（如 conversation-list 的 tabs 三行注释）。
 */
function getDocText(node) {
  return getDocLines(node).map(escapeDocHtml).join('\n')
}

/** 小节标题说明：只取 JSDoc 第一行（blockquote 应简短，多行内容留给成员表格） */
function getDocFirstLine(node) {
  const first = getDocLines(node)[0] ?? ''
  return escapeDocHtml(first)
}

/**
 * 转义 markdown 表格单元格内容。
 * 双花括号转义为 HTML 实体：gen 表格经页面 @include 后处于 Vue 模板环境，
 * JSDoc 占位符（如 {{remaining}} / {{word}} / {{seconds}}）若不转义会被当插值
 * 编译（渲染警告 + 文本被吞），实体在浏览器渲染回原文。
 */
function escapeCell(text) {
  return String(text)
    .replace(/\|/g, '\\|')
    .replace(/\n/g, '<br>')
    .replace(/\{\{/g, '&#123;&#123;')
    .replace(/\}\}/g, '&#125;&#125;')
}

/** 格式化类型文本：压缩多行、避免超长 */
function formatType(typeText) {
  return typeText
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\s*\{\s*/, '{ ')
    .replace(/\s*\}\s*$/, ' }')
}

/** 解析一组属性签名成员（interface 成员或嵌套对象字面量成员） */
function parseMemberSignatures(members, sourceFile) {
  const rows = []
  for (const member of members) {
    if (!ts.isPropertySignature(member)) {
      continue
    }
    const name = member.name.getText(sourceFile)
    // 内联对象类型（如 ProviderProps.theme）用 compactTypeText 去注释压缩，
    // 避免表格单元格内联整段 JSDoc；外部 interface 引用保持类型原文
    const type = member.type
      ? (ts.isTypeLiteralNode(member.type)
        ? compactTypeText(member.type, sourceFile)
        : formatType(member.type.getText(sourceFile)))
      : 'any'
    rows.push({ name, type, doc: getDocText(member) })
  }
  return rows
}

/** 解析 Props 接口成员 */
function parsePropsMembers(interfaceNode) {
  return parseMemberSignatures(interfaceNode.members, interfaceNode.getSourceFile())
}

/** 解析 withDefaults 默认值 */
function parseDefaults(sourceFile) {
  const defaults = {}
  function visit(node) {
    if (
      ts.isCallExpression(node)
      && node.expression.getText(sourceFile) === 'withDefaults'
      && node.arguments.length >= 2
      && ts.isObjectLiteralExpression(node.arguments[1])
    ) {
      for (const prop of node.arguments[1].properties) {
        if (ts.isPropertyAssignment(prop)) {
          const key = prop.name.getText(sourceFile).replace(/^["']|["']$/g, '')
          let value = prop.initializer.getText(sourceFile)
          value = value.replace(/\s+/g, ' ').trim()
          defaults[key] = value
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return defaults
}

/** 收集调用签名事件（defineEmits 内联 / interface 成员的公共提取） */
function collectFromCallSignatures(signatures, sourceFile) {
  const events = []
  for (const sig of signatures) {
    if (!ts.isCallSignatureDeclaration(sig)) {
      continue
    }
    const params = sig.parameters
    if (params.length === 0) {
      continue
    }
    // 第一个参数为事件名字面量
    const nameParam = params[0]
    const nameType = nameParam.type
    let eventName = ''
    if (nameType && ts.isLiteralTypeNode(nameType) && ts.isStringLiteral(nameType.literal)) {
      eventName = nameType.literal.text
    }
    if (!eventName) {
      continue
    }
    // 其余参数为事件负载
    const args = params.slice(1).map((p) => {
      const typeText = p.type ? formatType(p.type.getText(sourceFile)) : 'any'
      return `${p.name.getText(sourceFile)}: ${typeText}`
    })
    events.push({ name: eventName, args: args.join(', '), doc: getDocText(sig) })
  }
  return events
}

/** 查找首个名字以指定后缀结尾的 interface（如 *Props / *Emits） */
function findInterfaceBySuffix(sourceFile, suffix) {
  return sourceFile.statements.find(
    stmt => ts.isInterfaceDeclaration(stmt) && stmt.name.text.endsWith(suffix),
  )
}

/** 解析内联 `defineProps<{...}>()` 类型字面量成员（chatroom 部分组件无 interface 形态） */
function parseInlineDefineProps(sourceFile) {
  let members = null
  function visit(node) {
    if (
      ts.isCallExpression(node)
      && node.expression.getText(sourceFile) === 'defineProps'
      && node.typeArguments
      && node.typeArguments.length > 0
      && ts.isTypeLiteralNode(node.typeArguments[0])
    ) {
      members = node.typeArguments[0].members
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return members
}

/** 解析事件：兼容 interface XxxEmits 与 defineEmits<{...}> 两种写法 */
function parseEmits(sourceFile, componentName, typeIndex) {
  const events = []
  const pascal = kebabToPascal(componentName)
  const interfaceName = `${pascal}Emits`

  // 1) interface XxxEmits（精确匹配优先，失败后宽松匹配首个 *Emits；types.ts 声明经 typeIndex 兜底）
  let emitsInterface = sourceFile.statements.find(
    stmt => ts.isInterfaceDeclaration(stmt) && stmt.name.text === interfaceName,
  )
  if (!emitsInterface) {
    emitsInterface = findInterfaceBySuffix(sourceFile, 'Emits')
  }
  if (!emitsInterface && typeIndex) {
    const info = typeIndex.get(interfaceName)
    if (info) {
      // types.ts 声明的节点必须用其自身 sourceFile 取文本
      events.push(...collectFromCallSignatures(info.node.members, info.sourceFile))
    }
  }
  if (emitsInterface) {
    events.push(...collectFromCallSignatures(emitsInterface.members, sourceFile))
  }

  // 2) defineEmits<{...}>() 内联
  if (events.length === 0) {
    function visit(node) {
      if (
        ts.isCallExpression(node)
        && node.expression.getText(sourceFile) === 'defineEmits'
        && node.typeArguments
        && node.typeArguments.length > 0
      ) {
        const typeArg = node.typeArguments[0]
        if (ts.isTypeLiteralNode(typeArg)) {
          events.push(...collectFromCallSignatures(typeArg.members, sourceFile))
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }

  return events
}

/** 从模板中提取具名插槽（name 属性可能在 `<slot` 后任意位置，如多行 v-if 前置） */
function parseSlots(templateContent) {
  const slots = []
  // `\sname=` 前置空白要求排除动态绑定（`:name="x"`）；`[^>]*?` 非贪婪跨行
  const re = /<slot\b[^>]*?\sname=["']([^"']+)["']/g
  let match = re.exec(templateContent)
  while (match !== null) {
    if (!slots.includes(match[1])) {
      slots.push(match[1])
    }
    match = re.exec(templateContent)
  }
  return slots
}

/** markdown 表格对齐：按列宽 padEnd，每行 `| a | b |`；表头后插入 `| --- |` 分隔行（缺了它 markdown 不会解析为表格） */
function alignTable(rows) {
  const colCount = rows[0].length
  const widths = Array.from(
    { length: colCount },
    (_, i) => Math.max(...rows.map(r => escapeCell(r[i]).length)),
  )
  const formatRow = row =>
    `| ${row.map((cell, i) => escapeCell(cell).padEnd(widths[i])).join(' | ')} |`.trimEnd()
  const separator = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`
  return [
    formatRow(rows[0]),
    separator,
    ...rows.slice(1).map(formatRow),
  ].join('\n')
}

/** 追加 Events / Slots 段落（原子组件与业务模块共用） */
function appendEventAndSlotSections(lines, events, slots) {
  if (events.length > 0) {
    lines.push('### Events')
    lines.push('')
    const rows = [['事件名', '参数', '说明']]
    for (const event of events) {
      rows.push([
        `\`${event.name}\``,
        // 参数文本含 `{ type: string, ... }` 匿名对象时，裸写会被 markdown-it-attrs
        // 误判为元素属性块并注入相邻标签，导致编译期 Duplicate attribute；
        // 仅此时用反引号包裹（code_inline 内 attrs 插件不生效），其余保持裸文本
        event.args && event.args.includes('{') ? `\`${event.args}\`` : (event.args || '—'),
        event.doc || '—',
      ])
    }
    lines.push(alignTable(rows))
    lines.push('')
  }

  if (slots.length > 0) {
    lines.push('### Slots')
    lines.push('')
    const rows = [['插槽名', '说明']]
    for (const slot of slots) {
      rows.push([`\`${slot}\``, '—'])
    }
    lines.push(alignTable(rows))
    lines.push('')
  }
}

/** 嵌套类型最大展开深度（顶层 props 成员为第 1 层） */
const MAX_NESTED_DEPTH = 3

/** 收集源文件中所有 interface 声明：名称 → 节点 */
function collectInterfaces(sourceFile) {
  const map = new Map()
  for (const stmt of sourceFile.statements) {
    if (ts.isInterfaceDeclaration(stmt)) {
      map.set(stmt.name.text, stmt)
    }
  }
  return map
}

/**
 * 构建类型索引：组件 <script setup> 自身 + 同目录 types.ts + 父目录 types.ts。
 * 如 chat/message-list/message-list.vue 的 ChatConfig 定义在 chat/types.ts。
 */
function buildTypeIndex(componentPath, scriptSetupSf) {
  const sources = [scriptSetupSf]
  for (const candidate of [
    join(dirname(componentPath), 'types.ts'),
    join(dirname(dirname(componentPath)), 'types.ts'),
  ]) {
    try {
      const content = readFileSync(candidate, 'utf-8')
      sources.push(ts.createSourceFile(candidate, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS))
    }
    catch {
      // types.ts 不存在则跳过
    }
  }
  const index = new Map()
  for (const sourceFile of sources) {
    for (const [name, node] of collectInterfaces(sourceFile)) {
      if (!index.has(name)) {
        index.set(name, { node, sourceFile })
      }
    }
  }
  return index
}

/**
 * 解析嵌套类型成员：
 * - 匿名对象字面量（{ ... }）直接展开；
 * - 裸标识符引用（如 ChatConfig）在类型索引中查找同名 interface；
 * - 其余（函数 / 联合 / 泛型 / 数组等）返回 null，显示类型原文。
 */
function resolveNestedType(typeNode, typeIndex) {
  if (ts.isTypeLiteralNode(typeNode)) {
    const sourceFile = typeNode.getSourceFile()
    return { members: typeNode.members, sourceFile, doc: null, dedupeKey: null }
  }
  if (ts.isTypeReferenceNode(typeNode) && !typeNode.typeArguments) {
    const name = typeNode.typeName.getText(typeNode.getSourceFile())
    const info = typeIndex.get(name)
    if (info) {
      return {
        members: info.node.members,
        sourceFile: info.sourceFile,
        doc: getDocFirstLine(info.node),
        dedupeKey: name,
      }
    }
  }
  return null
}

/**
 * 紧凑化嵌套成员类型文本：匿名对象压缩为 `{ a?: boolean, b?: string }` 形式
 * （递归去注释，避免未展开成员的原始类型文本含 JSDoc 注释过于冗长）。
 */
function compactTypeText(typeNode, sourceFile) {
  if (ts.isTypeLiteralNode(typeNode)) {
    const parts = []
    for (const child of typeNode.members) {
      if (!ts.isPropertySignature(child)) {
        continue
      }
      const name = child.name.getText(sourceFile)
      const optional = child.questionToken ? '?' : ''
      const typeText = child.type ? compactTypeText(child.type, sourceFile) : 'any'
      parts.push(`${name}${optional}: ${typeText}`)
    }
    return `{ ${parts.join(', ')} }`
  }
  return formatType(typeNode.getText(sourceFile))
}

/**
 * 深度优先收集嵌套类型小节。
 * nestedOnly 为空 = 全量展开；否则仅展开目标路径及其祖先链
 * （如 ['config.messageList'] 会展开 config 与 config.messageList，其余成员显示类型原文）。
 */
function collectNestedSections(member, path, depth, ctx, out) {
  if (depth > MAX_NESTED_DEPTH) {
    return
  }
  if (ctx.nestedOnly && !ctx.nestedOnly.some(n => n === path || n.startsWith(`${path}.`))) {
    return
  }
  const resolved = resolveNestedType(member.type, ctx.typeIndex)
  if (!resolved) {
    return
  }
  if (resolved.dedupeKey) {
    if (ctx.seen.has(resolved.dedupeKey)) {
      return
    }
    ctx.seen.add(resolved.dedupeKey)
  }
  const members = []
  for (const child of resolved.members) {
    if (!ts.isPropertySignature(child)) {
      continue
    }
    const childName = child.name.getText(resolved.sourceFile)
    const childPath = `${path}.${childName}`
    // 子字段类型呈现策略（避免父表单元格内联整段匿名对象）：
    // - 具名 interface（如 MessageStatusConfig）：显示类型名
    // - 内联匿名对象且会展开为子小节：显示「见 <path>」引用（细节在下方子小节）
    // - 其余（叶子标量 / 未展开的内联对象）：紧凑文本兜底
    const childResolved = child.type ? resolveNestedType(child.type, ctx.typeIndex) : null
    const willExpand = childResolved !== null
      && (!ctx.nestedOnly || ctx.nestedOnly.some(n => n === childPath || n.startsWith(`${childPath}.`)))
    let type
    if (childResolved?.dedupeKey) {
      type = childResolved.dedupeKey
    }
    else if (willExpand) {
      // 加粗配置名（取字段说明首行作名字，如「消息列表配置」）+ 锚点跳转：
      // 默认非链接样式，hover 才显现链接感（见 style.css .config-ref）
      const label = (getDocText(child).split('\n')[0] || childName).trim()
      type = `<a class="config-ref" href="#${anchorId(childPath)}"><strong>${label}</strong></a>`
    }
    else {
      type = child.type ? compactTypeText(child.type, resolved.sourceFile) : 'any'
    }
    members.push({
      name: childName,
      type,
      defaultValue: ts.getJSDocTags(child).find(tag => tag.tagName.text === 'default')?.comment,
      doc: getDocText(child),
    })
  }
  const doc = resolved.doc ?? getDocFirstLine(member)
  out.push({ path, doc, members })
  for (const child of resolved.members) {
    if (!ts.isPropertySignature(child)) {
      continue
    }
    const childName = child.name.getText(resolved.sourceFile)
    collectNestedSections(child, `${path}.${childName}`, depth + 1, ctx, out)
  }
}

/** 生成业务模块容器 / 顶级容器 API 文档（顶层 Props 表格 + 嵌套类型递归展开子小节） */
function buildModuleMarkdown(entry, root) {
  const filePath = join(root, entry.file)
  const source = readFileSync(filePath, 'utf-8')
  const { descriptor, errors } = parse(source, { filename: filePath })
  if (errors.length > 0) {
    console.warn(`[skip] ${entry.name}: parse error -> ${errors[0].message}`)
    return null
  }
  const scriptSetup = descriptor.scriptSetup
  if (!scriptSetup) {
    console.warn(`[skip] ${entry.name}: no <script setup>`)
    return null
  }

  const sf = ts.createSourceFile(
    filePath,
    scriptSetup.content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )

  // 嵌套类型：索引组件自身 + types.ts，递归展开（先建索引——props 查找需其做 types.ts 兜底）
  const ctx = {
    typeIndex: buildTypeIndex(filePath, sf),
    nestedOnly: entry.nestedOnly ?? null,
    seen: new Set(),
  }

  // Props 查找顺序：scriptSetup 精确 ${pascal}Props → 宽松 *Props 后缀 →
  // types.ts 精确（如 ChatroomContainerProps）→ 内联 defineProps<{...}>()
  const pascal = kebabToPascal(entry.name)
  let propsInterface = sf.statements.find(
    stmt => ts.isInterfaceDeclaration(stmt) && stmt.name.text === `${pascal}Props`,
  )
  if (!propsInterface) {
    propsInterface = findInterfaceBySuffix(sf, 'Props')
  }
  const typeIndexProps = propsInterface ? null : (ctx.typeIndex.get(`${pascal}Props`) ?? null)
  const inlinePropsMembers = !propsInterface && !typeIndexProps ? parseInlineDefineProps(sf) : null
  // interface 形态（scriptSetup 或 types.ts）支持嵌套展开；内联形态仅顶层表格
  const propsSource = propsInterface ?? typeIndexProps?.node ?? null
  const propsMembers = propsSource
    ? parseMemberSignatures(propsSource.members, propsSource.getSourceFile())
    : (inlinePropsMembers ? parseMemberSignatures(inlinePropsMembers, sf) : [])
  const defaults = parseDefaults(sf)

  const nestedSections = []
  if (propsSource) {
    const propsSf = propsSource.getSourceFile()
    for (const member of propsSource.members) {
      if (!ts.isPropertySignature(member)) {
        continue
      }
      const name = member.name.getText(propsSf)
      collectNestedSections(member, name, 1, ctx, nestedSections)
    }
  }

  // Events / Slots
  const events = parseEmits(sf, entry.name, ctx.typeIndex)
  const slots = parseSlots(descriptor.template?.content ?? '')

  // ---- 生成 markdown ----
  const lines = []
  lines.push('<!-- 由 scripts/gen-api-docs.mjs 自动生成，请勿手动编辑 -->')
  lines.push(`## ${pascal} API`)
  lines.push('')

  if (propsMembers.length > 0) {
    lines.push('### Props')
    lines.push('')
    const rows = [['属性', '类型', '默认值', '说明']]
    for (const member of propsMembers) {
      rows.push([
        member.name,
        `\`${member.type}\``,
        member.name in defaults ? `\`${defaults[member.name]}\`` : '—',
        member.doc || '—',
      ])
    }
    lines.push(alignTable(rows))
    lines.push('')
  }

  for (const section of nestedSections) {
    // 子小节标题带自定义锚点（path 的点号转连字符），供父表「见 config.xxx」链接精确跳转
    lines.push(`#### ${section.path} {#${anchorId(section.path)}}`)
    lines.push('')
    if (section.doc) {
      lines.push(`> ${section.doc}`)
      lines.push('')
    }
    // 嵌套字段只有明确标注 @default 时才填默认值，避免从说明里猜测。
    // 配置名引用（<a class="config-ref">）为 HTML 链接，不包反引号保持可点击
    const rows = [['属性', '类型', '默认值', '说明']]
    for (const member of section.members) {
      const typeCell = member.type.includes('config-ref')
        ? member.type
        : `\`${member.type}\``
      const defaultCell = typeof member.defaultValue === 'string' ? `\`${member.defaultValue}\`` : '—'
      rows.push([member.name, typeCell, defaultCell, member.doc || '—'])
    }
    lines.push(alignTable(rows))
    lines.push('')
  }

  appendEventAndSlotSections(lines, events, slots)

  return lines.join('\n')
}

function buildMarkdown(componentName, pascal, root, file) {
  // 组件 .vue 路径：显式 file（对象形态，如 xxx-modal 与基础组件同目录）或 <name>/<name>.vue
  const filePath = file ? join(root, file) : join(root, componentName, `${componentName}.vue`)
  const source = readFileSync(filePath, 'utf-8')
  const { descriptor, errors } = parse(source, { filename: filePath })
  if (errors.length > 0) {
    console.warn(`[skip] ${componentName}: parse error -> ${errors[0].message}`)
    return null
  }
  const scriptSetup = descriptor.scriptSetup
  if (!scriptSetup) {
    console.warn(`[skip] ${componentName}: no <script setup>`)
    return null
  }

  const sf = ts.createSourceFile(
    `${componentName}.ts`,
    scriptSetup.content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )

  // Props
  const propsInterface = sf.statements.find(
    stmt => ts.isInterfaceDeclaration(stmt) && stmt.name.text === `${pascal}Props`,
  )
  const propsMembers = propsInterface ? parsePropsMembers(propsInterface) : []
  const defaults = parseDefaults(sf)

  // Events / Slots
  const events = parseEmits(sf, componentName)
  const slots = parseSlots(descriptor.template?.content ?? '')

  // ---- 生成 markdown ----
  const lines = []
  lines.push('<!-- 由 scripts/gen-api-docs.mjs 自动生成，请勿手动编辑 -->')
  lines.push(`## ${pascal} API`)
  lines.push('')

  if (propsMembers.length > 0) {
    lines.push('### Props')
    lines.push('')
    const rows = [['属性', '类型', '默认值', '说明']]
    for (const member of propsMembers) {
      rows.push([
        member.name,
        `\`${member.type}\``,
        member.name in defaults ? `\`${defaults[member.name]}\`` : '—',
        member.doc || '—',
      ])
    }
    lines.push(alignTable(rows))
    lines.push('')
  }

  appendEventAndSlotSections(lines, events, slots)

  return lines.join('\n')
}

// ---- 主流程（按 PACKAGES 参数化遍历，输出隔离到 .vitepress/gen/<pkg>/） ----
let success = 0
let total = 0
for (const pkg of PACKAGES) {
  mkdirSync(pkg.outputDir, { recursive: true })
  for (const item of pkg.components ?? []) {
    total++
    // 字符串 = 当前包 componentsRoot；对象 = 显式根目录（跨包组件，如 group-card）
    const componentName = typeof item === 'string' ? item : item.name
    const root = typeof item === 'string' ? pkg.componentsRoot : (item.root ?? pkg.componentsRoot)
    const pascal = kebabToPascal(componentName)
    const markdown = buildMarkdown(componentName, pascal, root, typeof item === 'string' ? undefined : item.file)
    if (!markdown) {
      continue
    }
    const outFile = join(pkg.outputDir, `${componentName}.md`)
    writeFileSync(outFile, markdown, 'utf-8')
    success++
    console.log(`[ok] ${pkg.name}/${componentName} -> .vitepress/gen/${pkg.name}/${componentName}.md`)
  }

  for (const entry of pkg.modules ?? []) {
    total++
    const markdown = buildModuleMarkdown(entry, pkg.modulesRoot)
    if (!markdown) {
      continue
    }
    const outFile = join(pkg.outputDir, `${entry.name}.md`)
    writeFileSync(outFile, markdown, 'utf-8')
    success++
    console.log(`[ok] ${pkg.name}/${entry.name} -> .vitepress/gen/${pkg.name}/${entry.name}.md`)
  }

  for (const entry of pkg.containers ?? []) {
    total++
    const markdown = buildModuleMarkdown(entry, pkg.containersRoot)
    if (!markdown) {
      continue
    }
    const outFile = join(pkg.outputDir, `${entry.name}.md`)
    writeFileSync(outFile, markdown, 'utf-8')
    success++
    console.log(`[ok] ${pkg.name}/${entry.name} -> .vitepress/gen/${pkg.name}/${entry.name}.md`)
  }
}

console.log(`\n完成：${success}/${total} 个 API 已生成（${PACKAGES.map(p => p.name).join(' / ')}）`)
