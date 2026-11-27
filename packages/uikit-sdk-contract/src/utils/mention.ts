import { MENTION_ALL } from '../constants'

/**
 * 判断 em_at_list 是否为全员标记，兼容 All/ALL/all；数组不属于全员标记。
 * Check whether em_at_list is the mention-all marker, accepting All/ALL/all; arrays are excluded.
 */
export function isMentionAllValue(value: unknown): boolean {
  return typeof value === 'string' && value.toLowerCase() === MENTION_ALL.toLowerCase()
}
