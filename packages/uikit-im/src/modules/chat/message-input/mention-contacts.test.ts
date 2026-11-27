import { describe, expect, it } from 'vitest'
import type { MentionContact } from '../types'
import { mergeMentionContacts, resolveMentionContacts } from './mention-contacts'

const alice: MentionContact = { userId: 'alice', name: '群昵称 Alice' }
const bob: MentionContact = { userId: 'bob', name: 'Bob' }

function resolve(options: {
  contacts?: MentionContact[]
  isGroup?: boolean
  all?: { enabled?: boolean, label?: string }
} = {}) {
  return resolveMentionContacts({
    contacts: options.contacts ?? [alice, bob],
    isGroup: options.isGroup ?? true,
    all: options.all,
    defaultAllLabel: '所有人',
  })
}

describe('resolveMentionContacts', () => {
  it('群聊默认将所有人置顶', () => {
    expect(resolve().map(contact => contact.name)).toEqual(['所有人', '群昵称 Alice', 'Bob'])
    expect(resolve()[0]).toMatchObject({ userId: 'All', isAll: true })
  })

  it('支持自定义全员文案', () => {
    expect(resolve({ all: { label: '全体成员' } })[0]).toMatchObject({
      name: '全体成员',
      isAll: true,
    })
  })

  it('关闭配置时不提供全员项，包括外部注入的全员项', () => {
    const externalAll: MentionContact = { userId: 'custom-all', name: '自定义全员', isAll: true }
    const result = resolve({ contacts: [externalAll, alice], all: { enabled: false } })
    expect(result).toEqual([alice])
  })

  it('单聊不注入全员项', () => {
    expect(resolve({ isGroup: false })).toEqual([alice, bob])
  })

  it('外部全员项优先于内置项并置顶', () => {
    const externalAll: MentionContact = { userId: 'custom-all', name: '业务全员', isAll: true }
    const result = resolve({ contacts: [alice, externalAll, bob] })
    expect(result[0]).toBe(externalAll)
    expect(result.filter(contact => contact.isAll)).toHaveLength(1)
  })
})

describe('mergeMentionContacts', () => {
  it('外部联系人覆盖同 ID 群成员且保持不重复', () => {
    const externalAlice: MentionContact = { userId: 'alice', name: '业务 Alice', remark: '产品同学' }
    const result = mergeMentionContacts([externalAlice], [alice, bob])
    expect(result).toEqual([externalAlice, bob])
  })

  it('普通成员与全员项使用独立去重身份', () => {
    const all: MentionContact = { userId: 'alice', name: '所有人', isAll: true }
    expect(mergeMentionContacts([all], [alice])).toEqual([all, alice])
  })
})
