import { describe, expect, it } from 'vitest'
import type { MentionContact } from '../../modules/chat/types'
import { createMentionAllContact, filterActiveMentions, resolveMentionAtList } from '../mention'

const alice: MentionContact = { userId: 'alice', name: 'Alice' }
const bob: MentionContact = { userId: 'bob', name: 'Bob' }

describe('createMentionAllContact', () => {
  it('创建带显式全员标记的 mention 项', () => {
    expect(createMentionAllContact('所有人')).toEqual({
      userId: 'All',
      name: '所有人',
      isAll: true,
    })
  })
})

describe('resolveMentionAtList', () => {
  it('普通成员映射为用户 ID 数组', () => {
    expect(resolveMentionAtList([alice, bob])).toEqual(['alice', 'bob'])
  })

  it('空列表不生成 em_at_list', () => {
    expect(resolveMentionAtList([])).toBeUndefined()
  })

  it('全员项映射为 All 字符串并优先于普通成员', () => {
    const all = { ...createMentionAllContact('所有人') }
    expect(resolveMentionAtList([all])).toBe('All')
    expect(resolveMentionAtList([alice, all, bob])).toBe('All')
  })
})

describe('filterActiveMentions - mention all', () => {
  it('保留文本中仍存在的全员项', () => {
    const all = createMentionAllContact('所有人')
    expect(filterActiveMentions('@所有人 请查收', [all])).toEqual([all])
  })

  it('过滤已从文本删除的全员项', () => {
    const all = createMentionAllContact('所有人')
    expect(filterActiveMentions('请查收', [all, alice])).toEqual([])
    expect(filterActiveMentions('@Alice 请查收', [all, alice])).toEqual([alice])
  })
})
