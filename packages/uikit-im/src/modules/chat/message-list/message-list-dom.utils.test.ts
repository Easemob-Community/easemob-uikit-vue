// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { captureVisibleMessageAnchor, readMessageSpacing, restoreVisibleMessageAnchor } from './message-list-dom.utils'

function mockRect(element: HTMLElement, top: number, bottom: number) {
  element.getBoundingClientRect = () => ({
    x: 0,
    y: top,
    top,
    right: 0,
    bottom,
    left: 0,
    width: 0,
    height: bottom - top,
    toJSON: () => ({}),
  }) as DOMRect
}

function makeMessage(id: string, top: number, bottom: number) {
  const element = document.createElement('div')
  element.dataset.msgId = id
  mockRect(element, top, bottom)
  return element
}

describe('message list DOM anchors', () => {
  it('捕获首个与视口相交的消息及相对偏移', () => {
    const container = document.createElement('div')
    mockRect(container, 100, 500)
    container.append(
      makeMessage('above', 0, 80),
      makeMessage('visible', 120, 220),
      makeMessage('later', 300, 400),
    )

    expect(captureVisibleMessageAnchor(container)).toEqual({ messageId: 'visible', offsetTop: 20 })
  })

  it('恢复相同消息的相对视口位置', () => {
    const container = document.createElement('div')
    mockRect(container, 100, 500)
    container.scrollTop = 200
    container.append(makeMessage('target', 150, 250))

    expect(restoreVisibleMessageAnchor(container, { messageId: 'target', offsetTop: 20 })).toBe(true)
    expect(container.scrollTop).toBe(230)
  })

  it('目标消息消失时不修改滚动位置', () => {
    const container = document.createElement('div')
    mockRect(container, 100, 500)
    container.scrollTop = 200
    container.append(makeMessage('other', 150, 250))

    expect(restoreVisibleMessageAnchor(container, { messageId: 'missing', offsetTop: 20 })).toBe(false)
    expect(container.scrollTop).toBe(200)
  })
})

describe('message list spacing', () => {
  it('读取容器实际消息间距变量', () => {
    const container = document.createElement('div')
    container.style.setProperty('--uikit-message-gap', '8px')
    container.style.setProperty('--uikit-message-padding', '20px')

    expect(readMessageSpacing(container)).toEqual({ gap: 8, padding: 20 })
  })

  it('变量缺失或无效时使用既有回退值', () => {
    const container = document.createElement('div')
    container.style.setProperty('--uikit-message-gap', 'invalid')

    expect(readMessageSpacing(container)).toEqual({ gap: 16, padding: 12 })
  })
})
