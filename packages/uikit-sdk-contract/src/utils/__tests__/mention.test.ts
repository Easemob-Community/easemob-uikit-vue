import { describe, expect, it } from 'vitest'
import { isMentionAllValue } from '../mention'

describe('isMentionAllValue', () => {
  it.each(['All', 'ALL', 'all'])('识别全员标记 %s', (value) => {
    expect(isMentionAllValue(value)).toBe(true)
  })

  it.each([
    ['用户 ID 数组', ['user1', 'user2']],
    ['普通字符串', 'user1'],
    ['带空白的字符串', ' all '],
    ['空值', undefined],
    ['非字符串对象', { value: 'All' }],
  ])('不把%s误判为全员标记', (_label, value) => {
    expect(isMentionAllValue(value)).toBe(false)
  })
})
