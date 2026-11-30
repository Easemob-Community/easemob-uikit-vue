// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Popup from '../popup.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  document.body.querySelectorAll('.uikit-popup').forEach(element => element.remove())
  vi.restoreAllMocks()
  app = undefined
  host = undefined
})

describe('popup overlay dismissal', () => {
  it('iOS 全局 click 委托不可用时，遮罩点击只触发一次完整关闭', async () => {
    const nativeAddEventListener = window.addEventListener
    vi.spyOn(window, 'addEventListener').mockImplementation((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (type !== 'click')
        nativeAddEventListener.call(window, type, listener, options)
    })

    const show = ref(true)
    const close = vi.fn()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(Popup, {
        'show': show.value,
        'position': 'bottom',
        'onUpdate:show': (value: boolean) => show.value = value,
        'onClose': close,
      }),
    })
    app.mount(host)
    await nextTick()

    const overlay = document.body.querySelector<HTMLElement>('.uikit-popup__overlay')!
    overlay.dispatchEvent(new MouseEvent('click'))
    await nextTick()

    expect(show.value).toBe(false)
    expect(close).toHaveBeenCalledOnce()
  })

  it('常规 click 委托可用时，遮罩点击不重复发出关闭事件', async () => {
    const show = ref(true)
    const close = vi.fn()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(Popup, {
        'show': show.value,
        'position': 'bottom',
        'onUpdate:show': (value: boolean) => show.value = value,
        'onClose': close,
      }),
    })
    app.mount(host)
    await nextTick()

    const overlay = document.body.querySelector<HTMLElement>('.uikit-popup__overlay')!
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()

    expect(show.value).toBe(false)
    expect(close).toHaveBeenCalledOnce()
  })
})
