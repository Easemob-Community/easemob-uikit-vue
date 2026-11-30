import { describe, expect, it } from 'vitest'
import { useQuote } from './use-quote'

describe('useQuote 消息定位', () => {
  it('默认居中定位，并支持显式顶部对齐', () => {
    const { locateRequest, requestLocate } = useQuote()

    requestLocate('msg-1')
    expect(locateRequest.value).toMatchObject({
      msgID: 'msg-1',
      block: 'center',
    })

    requestLocate('msg-2', 'start')
    expect(locateRequest.value).toMatchObject({
      msgID: 'msg-2',
      block: 'start',
    })
  })
})
