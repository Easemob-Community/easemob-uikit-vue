import { MESSAGE_TYPE } from '@easemob-community/uikit-core'
import type { UiMessage } from '@easemob-community/uikit-core'
import { describe, expect, it } from 'vitest'
import { resolveMessageAppend } from './message-append.utils'

function makeMsg(id: string, timestamp: number, isSelf = false): UiMessage {
  return {
    msgLocalId: id,
    timestamp,
    isSelf,
    type: MESSAGE_TYPE.TEXT,
  } as UiMessage
}

function makeMessages(start: number, count: number): UiMessage[] {
  return Array.from({ length: count }, (_, index) => makeMsg(`m${start + index}`, start + index))
}

describe('resolveMessageAppend', () => {
  it('识别 299 到 300 条的正常追加', () => {
    const previousMessages = makeMessages(1, 299)
    const previous = resolveMessageAppend(undefined, previousMessages, 'c1').nextSnapshot
    const appended = makeMsg('m300', 300, true)

    const result = resolveMessageAppend(previous, [...previousMessages, appended], 'c1')

    expect(result.appended).toEqual([appended])
  })

  it('300 条封顶后增一删一时仍识别己方追加', () => {
    const previousMessages = makeMessages(1, 300)
    const previous = resolveMessageAppend(undefined, previousMessages, 'c1').nextSnapshot
    const appended = makeMsg('m301', 301, true)

    const result = resolveMessageAppend(previous, [...previousMessages.slice(1), appended], 'c1')

    expect(result.appended).toEqual([appended])
  })

  it('一次批量追加多条时完整返回新增消息', () => {
    const previousMessages = makeMessages(1, 20)
    const previous = resolveMessageAppend(undefined, previousMessages, 'c1').nextSnapshot
    const appended = makeMessages(21, 3)

    const result = resolveMessageAppend(previous, [...previousMessages, ...appended], 'c1')

    expect(result.appended).toEqual(appended)
  })

  it('prepend 历史消息且尾 ID 不变时不计入追加', () => {
    const previousMessages = makeMessages(101, 100)
    const previous = resolveMessageAppend(undefined, previousMessages, 'c1').nextSnapshot
    const history = makeMessages(1, 100)

    const result = resolveMessageAppend(previous, [...history, ...previousMessages], 'c1')

    expect(result.appended).toEqual([])
    expect(result.nextSnapshot.firstId).toBe('m1')
    expect(result.nextSnapshot.lastId).toBe('m200')
  })

  it('发送成功替换保留 localId 时不重复判定追加或重建快照', () => {
    const sending = makeMsg('local-1', 1, true)
    const previous = resolveMessageAppend(undefined, [sending], 'c1').nextSnapshot
    const sent = { ...sending, msgServerId: 'server-1' }

    const result = resolveMessageAppend(previous, [sent], 'c1')

    expect(result.appended).toEqual([])
    expect(result.nextSnapshot).toBe(previous)
  })

  it('前次尾 ID 被 trim 时按既有 ID 和时间戳识别新尾部', () => {
    const previousMessages = makeMessages(1, 300)
    const previous = resolveMessageAppend(undefined, previousMessages, 'c1').nextSnapshot
    const appended = makeMessages(301, 2)
    const current = [...previousMessages.slice(0, -2), ...appended]

    const result = resolveMessageAppend(previous, current, 'c1')

    expect(result.appended).toEqual(appended)
  })

  it('首尾 ID 和长度不变时复用原快照', () => {
    const previousMessages = makeMessages(1, 10)
    const previous = resolveMessageAppend(undefined, previousMessages, 'c1').nextSnapshot
    const current = previousMessages.map(message => ({ ...message }))

    const result = resolveMessageAppend(previous, current, 'c1')

    expect(result.nextSnapshot).toBe(previous)
  })

  it('切换会话时重建快照且不报告追加', () => {
    const previous = resolveMessageAppend(undefined, makeMessages(1, 10), 'c1').nextSnapshot
    const current = makeMessages(101, 10)

    const result = resolveMessageAppend(previous, current, 'c2')

    expect(result.appended).toEqual([])
    expect(result.nextSnapshot.conversationId).toBe('c2')
    expect(result.nextSnapshot.firstId).toBe('m101')
    expect(result.nextSnapshot.lastId).toBe('m110')
  })
})
