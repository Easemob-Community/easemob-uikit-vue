import { MENTION_ALL } from '@easemob-community/uikit-sdk-contract'
import type { MentionContact } from '../modules/chat/types'

/**
 * 创建可注入选择器或 appendMention 的全员 mention 项。
 * Create a mention-all item for the picker or appendMention injection.
 */
export function createMentionAllContact(name: string): MentionContact {
  return { userId: MENTION_ALL, name, isAll: true }
}

/**
 * 将仍有效的 mention 项映射为 em_at_list；全员优先，空列表返回 undefined。
 * Map active mentions to em_at_list; mention-all takes precedence and an empty list returns undefined.
 */
export function resolveMentionAtList(mentions: readonly MentionContact[]): string[] | typeof MENTION_ALL | undefined {
  if (mentions.length === 0)
    return undefined
  if (mentions.some(m => m.isAll))
    return MENTION_ALL
  return mentions.map(m => m.userId)
}

/** 生成普通成员展示名与用户 ID 的映射；全员或空列表不生成 */
export function resolveMentionMetadata(mentions: readonly MentionContact[]): Array<Pick<MentionContact, 'userId' | 'name'>> | undefined {
  if (mentions.length === 0 || mentions.some(m => m.isAll))
    return undefined
  return mentions.map(({ userId, name }) => ({ userId, name }))
}

/** @名字组成部分：字母/数字/下划线/中文/@ */
const NAME_CHAR = /[\w@\u4E00-\u9FA5]/

/**
 * 过滤出仍真实出现在文本中的 @提及（发送前兜底，防止已删除的 @ 进入 ext.em_at_list）。
 *
 * mentionList 与输入文本是解耦维护的：用户删除/修改 @ 文本后列表不会同步清理。
 * 发送前用本函数做精确匹配 —— `@name` 后必须是行尾或非名字字符，
 * 避免 `@张三` 误匹配到 `@张三丰`（前缀误判）；前面也不能是 `@`（避免 `@@张三`）。
 */
export function filterActiveMentions(text: string, mentionList: MentionContact[]): MentionContact[] {
  if (!text || !mentionList || mentionList.length === 0)
    return []
  return mentionList.filter((m) => {
    if (!m.name)
      return false
    const at = `@${m.name}`
    let idx = text.indexOf(at)
    while (idx >= 0) {
      const before = idx > 0 ? text[idx - 1] : ''
      const after = text[idx + at.length]
      if (before !== '@' && (after === undefined || !NAME_CHAR.test(after)))
        return true
      idx = text.indexOf(at, idx + 1)
    }
    return false
  })
}
