import { describe, expect, it } from 'vitest'
import { shouldSaveDraftForRestrictionTransition } from './draft-restriction'

describe('draft restriction transitions', () => {
  it('saves when the same conversation becomes restricted', () => {
    expect(shouldSaveDraftForRestrictionTransition('a', 'a', true, false)).toBe(true)
  })

  it('never saves the previous conversation snapshot into a different terminal conversation', () => {
    expect(shouldSaveDraftForRestrictionTransition('b', 'a', true, false)).toBe(false)
  })

  it('does not duplicate saves while staying restricted', () => {
    expect(shouldSaveDraftForRestrictionTransition('a', 'a', true, true)).toBe(false)
  })
})
