import type { MentionContact } from '../types'
import { createMentionAllContact } from '../../../utils/mention'

interface MentionAllOptions {
  enabled?: boolean
  label?: string
}

interface ResolveMentionContactsOptions {
  contacts: readonly MentionContact[]
  isGroup: boolean
  all?: MentionAllOptions
  defaultAllLabel: string
}

export function mergeMentionContacts(...sources: readonly MentionContact[][]): MentionContact[] {
  const result: MentionContact[] = []
  const keys = new Set<string>()
  for (const source of sources) {
    for (const contact of source) {
      const key = `${contact.isAll ? 'all' : 'user'}:${contact.userId}`
      if (keys.has(key))
        continue
      keys.add(key)
      result.push(contact)
    }
  }
  return result
}

export function resolveMentionContacts(options: ResolveMentionContactsOptions): MentionContact[] {
  const contacts = options.contacts.filter(contact => !contact.isAll)
  if (!options.isGroup || options.all?.enabled === false)
    return mergeMentionContacts(contacts)

  const allContact = options.contacts.find(contact => contact.isAll)
    ?? createMentionAllContact(options.all?.label || options.defaultAllLabel)
  return [allContact, ...mergeMentionContacts(contacts)]
}
