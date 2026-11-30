// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLogCollector } from '@easemob-community/uikit-core'
import MessageVirtualList from './message-virtual-list.vue'

interface TestItem {
  id: string
}

interface ObserverRecord {
  callback: ResizeObserverCallback
  targets: Set<Element>
  disconnected: boolean
}

const observers: ObserverRecord[] = []
let rafId = 0
let rafQueue = new Map<number, FrameRequestCallback>()

function makeItems(count: number): TestItem[] {
  return Array.from({ length: count }, (_, index) => ({ id: String.fromCharCode(97 + index) }))
}

function flushRaf() {
  const queue = rafQueue
  rafQueue = new Map()
  for (const callback of queue.values())
    callback(performance.now())
}

async function flushWork() {
  await nextTick()
  await nextTick()
  flushRaf()
  await nextTick()
  await nextTick()
  flushRaf()
  await nextTick()
}

function triggerResize(target: Element) {
  for (const observer of observers) {
    if (!observer.disconnected && observer.targets.has(target)) {
      const entry = { target } as ResizeObserverEntry
      observer.callback([entry], observer as unknown as ResizeObserver)
    }
  }
}

function visibleIndexes(host: HTMLElement): number[] {
  return Array.from(host.querySelectorAll<HTMLElement>('[data-virtual-index]'))
    .map(element => Number(element.dataset.virtualIndex))
}

beforeEach(() => {
  observers.length = 0
  rafQueue = new Map()
  vi.stubGlobal('ResizeObserver', class {
    record: ObserverRecord

    constructor(callback: ResizeObserverCallback) {
      this.record = { callback, targets: new Set(), disconnected: false }
      observers.push(this.record)
    }

    observe(target: Element) {
      this.record.targets.add(target)
    }

    unobserve(target: Element) {
      this.record.targets.delete(target)
    }

    disconnect() {
      this.record.disconnected = true
      this.record.targets.clear()
    }
  })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    rafId += 1
    rafQueue.set(rafId, callback)
    return rafId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafQueue.delete(id)
  })
})

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  setLogCollector(null)
})

function mountList(options: {
  count?: number
  items?: TestItem[]
  estimateHeight?: number
  buffer?: number
  viewportHeight: number
  heights?: Record<string, number>
  fixedScrollHeight?: number
  initialScrollTop?: number
  padding?: number
}) {
  const items = ref<TestItem[]>(options.items ?? makeItems(options.count ?? 20))
  const heights = options.heights ?? Object.fromEntries(items.value.map(item => [item.id, 100]))
  const componentRef = ref<InstanceType<typeof MessageVirtualList>>()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MessageVirtualList, {
      ref: componentRef,
      items: items.value,
      estimateHeight: options.estimateHeight ?? 100,
      buffer: options.buffer ?? 0,
      gap: 0,
      padding: options.padding ?? 0,
      keyField: 'id',
    }, {
      default: ({ item }: { item: TestItem }) => h('div', item.id),
    }),
  })
  app.mount(host)

  const list = host.querySelector<HTMLElement>('.message-virtual-list')!
  const state = {
    viewportHeight: options.viewportHeight,
    scrollTop: options.initialScrollTop ?? 0,
    writes: 0,
  }
  const scrollHeight = () => options.fixedScrollHeight
    ?? items.value.reduce((sum, item) => sum + (heights[item.id] ?? options.estimateHeight ?? 100), 0)
  Object.defineProperties(list, {
    clientHeight: { configurable: true, get: () => state.viewportHeight },
    scrollHeight: { configurable: true, get: scrollHeight },
    scrollTop: {
      configurable: true,
      get: () => state.scrollTop,
      set: (value: number) => {
        state.writes += 1
        state.scrollTop = Math.min(Math.max(value, 0), Math.max(0, scrollHeight() - state.viewportHeight))
      },
    },
  })
  const measureSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const key = this.dataset.virtualKey
    const height = key ? heights[key] ?? 100 : 0
    return { x: 0, y: 0, top: 0, right: 0, bottom: height, left: 0, width: 0, height, toJSON: () => ({}) } as DOMRect
  })
  list.dispatchEvent(new Event('scroll'))

  return { items, heights, componentRef, list, state, measureSpy }
}

describe('message virtual list scrolling and measurement', () => {
  it('padding 保留容器水平内边距且纵向仍由虚拟几何计算', async () => {
    const mounted = mountList({ viewportHeight: 400, padding: 20 })
    await flushWork()

    expect(mounted.list.style.paddingInline).toBe('20px')
    expect(mounted.componentRef.value?.listRef?.style.paddingTop).toBe('')
  })

  it('程序置底被浏览器钳制且无 scroll 事件时仍使用真实 DOM 坐标', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1200, initialScrollTop: 800 })
    await flushWork()

    mounted.componentRef.value?.scrollToBottom()
    await flushWork()

    expect(mounted.state.scrollTop).toBe(800)
    expect(visibleIndexes(host!)).toEqual([8, 9, 10, 11])
  })

  it('同 key 增高和缩矮后重新计算可见范围', async () => {
    const mounted = mountList({
      count: 10,
      viewportHeight: 230,
      heights: Object.fromEntries(makeItems(10).map(item => [item.id, 80])),
    })
    await flushWork()
    expect(visibleIndexes(host!)).toEqual([0, 1, 2])

    mounted.heights.a = 160
    triggerResize(host!.querySelector('[data-virtual-key="a"]')!)
    await flushWork()
    expect(visibleIndexes(host!)).toEqual([0, 1])

    mounted.heights.a = 60
    triggerResize(host!.querySelector('[data-virtual-key="a"]')!)
    await flushWork()
    expect(visibleIndexes(host!)).toEqual([0, 1, 2, 3])
  })

  it('底部行变高或缩矮后保持真实底部跟随', async () => {
    const mounted = mountList({
      count: 10,
      viewportHeight: 250,
      heights: Object.fromEntries(makeItems(10).map(item => [item.id, 80])),
      initialScrollTop: 550,
    })
    await flushWork()

    mounted.heights.j = 160
    triggerResize(host!.querySelector('[data-virtual-key="j"]')!)
    await flushWork()
    expect(mounted.state.scrollTop).toBe(630)

    mounted.heights.j = 60
    triggerResize(host!.querySelector('[data-virtual-key="j"]')!)
    await flushWork()
    expect(mounted.state.scrollTop).toBe(530)
  })

  it('视口从 400 缩到 300 后重算可见范围', async () => {
    const mounted = mountList({ viewportHeight: 400, initialScrollTop: 400 })
    await flushWork()
    expect(visibleIndexes(host!)).toEqual([4, 5, 6, 7])

    mounted.state.viewportHeight = 300
    triggerResize(mounted.list)
    await flushWork()

    expect(visibleIndexes(host!)).toEqual([4, 5, 6])
  })

  it('同一帧连续两次置底只写一次 DOM', async () => {
    const mounted = mountList({ viewportHeight: 400 })
    await flushWork()
    mounted.state.writes = 0

    mounted.componentRef.value?.scrollToBottom()
    mounted.componentRef.value?.scrollToBottom()
    await flushWork()

    expect(mounted.state.writes).toBe(1)
  })

  it('prepend 后优先按首个存活的可见 key 恢复滚动位置', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    const previousItems = mounted.items.value
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `new-${index}` }))

    mounted.items.value = [...prepended, ...previousItems]
    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(1300)
    expect(visibleIndexes(host!)).toEqual([13, 14, 15, 16])
  })

  it('prepend 锚点激活后，外部滚动不被旧锚点拉回', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `external-${index}` }))
    mounted.items.value = [...prepended, ...mounted.items.value]
    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()
    expect(mounted.state.scrollTop).toBe(1300)

    mounted.state.scrollTop = 500
    mounted.list.dispatchEvent(new Event('scroll'))
    await flushWork()

    expect(mounted.state.scrollTop).toBe(500)
  })

  it('prepend 锚点激活后，程序置底优先于旧锚点', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `bottom-${index}` }))
    mounted.items.value = [...prepended, ...mounted.items.value]
    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()

    mounted.componentRef.value?.scrollToBottom()
    await flushWork()

    expect(mounted.state.scrollTop).toBe(1400)
  })

  it('prepend 锚点激活后，定位优先于旧锚点', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `index-${index}` }))
    mounted.items.value = [...prepended, ...mounted.items.value]
    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()

    mounted.componentRef.value?.scrollToIndex(2)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(200)
  })

  it.each(['preserve-first', 'bottom-first'])('底部意图不被历史恢复覆盖：%s', async (order) => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `intent-${index}` }))
    mounted.items.value = [...prepended, ...mounted.items.value]
    const preserve = () => mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    const bottom = () => mounted.componentRef.value?.scrollToBottom()
    if (order === 'preserve-first') {
      preserve()
      bottom()
    }
    else {
      bottom()
      preserve()
    }
    await flushWork()

    expect(mounted.state.scrollTop).toBe(1400)
  })

  it('prepend 后原锚点全部被裁时回退到 scrollHeight 差值', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    mounted.items.value = Array.from({ length: 25 }, (_, index) => ({ id: `replacement-${index}` }))

    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(800)
  })

  it('真实历史加载中间的 history-tip 变化不会覆盖加载前锚点', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 800 })
    await flushWork()
    const originalItems = mounted.items.value

    mounted.items.value = [{ id: 'history-tip' }, ...originalItems]
    await nextTick()
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `frozen-${index}` }))
    mounted.items.value = [...prepended, ...originalItems]
    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(1300)
  })

  it('prepend 新行在恢复后实测变高时按同一锚点再次校正', async () => {
    const mounted = mountList({
      viewportHeight: 400,
      fixedScrollHeight: 1800,
      initialScrollTop: 300,
      buffer: 5,
    })
    await flushWork()
    const prepended = Array.from({ length: 5 }, (_, index) => ({ id: `measured-${index}` }))
    mounted.items.value = [...prepended, ...mounted.items.value]
    mounted.componentRef.value?.preserveScrollPosition(300, 1800)
    await flushWork()
    expect(mounted.state.scrollTop).toBe(800)

    mounted.heights['measured-4'] = 160
    triggerResize(host!.querySelector('[data-virtual-key="measured-4"]')!)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(860)
  })

  it('底部发起定位时，同帧测量不得用旧底部状态覆盖定位', async () => {
    const mounted = mountList({ viewportHeight: 400, initialScrollTop: 1600 })
    await flushWork()

    mounted.componentRef.value?.scrollToIndex(2)
    triggerResize(mounted.list)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(200)
    expect(visibleIndexes(host!)).toEqual([2, 3, 4, 5])
  })

  it('非底部头部 trim 后保持首个可见项的相对位置', async () => {
    const mounted = mountList({ viewportHeight: 400, initialScrollTop: 800 })
    await flushWork()
    expect(visibleIndexes(host!)).toEqual([8, 9, 10, 11])

    mounted.items.value = mounted.items.value.slice(1)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(700)
    expect(visibleIndexes(host!)).toEqual([7, 8, 9, 10])
  })

  it('底部头部 trim 并追加后仍保持底部跟随', async () => {
    const mounted = mountList({ viewportHeight: 400, initialScrollTop: 1600 })
    await flushWork()

    mounted.items.value = [...mounted.items.value.slice(1), { id: 'tail' }]
    await flushWork()

    expect(mounted.state.scrollTop).toBe(1600)
    expect(visibleIndexes(host!)).toEqual([16, 17, 18, 19])
  })

  it('切到无重叠会话后，首次 prepend 重新捕获新锚点', async () => {
    const mounted = mountList({ viewportHeight: 400, fixedScrollHeight: 1800, initialScrollTop: 300 })
    await flushWork()
    mounted.items.value = [...Array.from({ length: 5 }, (_, index) => ({ id: `old-history-${index}` })), ...mounted.items.value]
    mounted.componentRef.value?.preserveScrollPosition(300, 1800)
    await flushWork()
    expect(mounted.state.scrollTop).toBe(800)

    mounted.items.value = Array.from({ length: 20 }, (_, index) => ({ id: `session-${index}` }))
    await flushWork()
    mounted.items.value = [...Array.from({ length: 5 }, (_, index) => ({ id: `new-history-${index}` })), ...mounted.items.value]
    mounted.componentRef.value?.preserveScrollPosition(800, 1800)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(1300)
  })

  it('内容变短且浏览器钳制后无 scroll 事件时仍同步可见范围', async () => {
    const mounted = mountList({ viewportHeight: 400, initialScrollTop: 800 })
    await flushWork()

    mounted.items.value = mounted.items.value.slice(0, 5)
    mounted.state.scrollTop = 100
    await flushWork()

    expect(visibleIndexes(host!)).toEqual([1, 2, 3, 4])
  })

  it('范围变化只补测新行，RO 仍重测已知变高行', async () => {
    const mounted = mountList({ viewportHeight: 400 })
    await flushWork()
    mounted.measureSpy.mockClear()

    mounted.state.scrollTop = 100
    mounted.list.dispatchEvent(new Event('scroll'))
    await flushWork()
    expect(mounted.measureSpy).toHaveBeenCalledTimes(1)

    mounted.measureSpy.mockClear()
    mounted.heights.b = 160
    triggerResize(host!.querySelector('[data-virtual-key="b"]')!)
    await flushWork()
    expect(mounted.measureSpy).toHaveBeenCalledTimes(1)
  })

  it('重复 key 告警不随高度重算重复输出', async () => {
    const levels: string[] = []
    setLogCollector(entry => levels.push(entry.level))
    const mounted = mountList({
      items: [{ id: 'a' }, { id: 'a' }, { id: 'b' }],
      viewportHeight: 400,
    })
    await flushWork()
    expect(levels).toEqual(['warn'])

    mounted.heights.a = 160
    triggerResize(host!.querySelector('[data-virtual-key="a"]')!)
    await flushWork()
    expect(levels).toEqual(['warn'])
  })

  it('定位等待期间发生头部 trim 时不得重新激活旧锚点', async () => {
    const mounted = mountList({ viewportHeight: 400, initialScrollTop: 800 })
    await flushWork()

    mounted.componentRef.value?.scrollToIndex(2)
    mounted.items.value = mounted.items.value.slice(1)
    await flushWork()

    expect(mounted.state.scrollTop).toBe(200)
  })

  it('卸载后取消待执行置底并断开 observer', async () => {
    const mounted = mountList({ viewportHeight: 400 })
    await flushWork()
    mounted.state.writes = 0

    mounted.componentRef.value?.scrollToBottom()
    app?.unmount()
    app = undefined
    flushRaf()

    expect(mounted.state.writes).toBe(0)
    expect(observers.every(observer => observer.disconnected)).toBe(true)
  })
})
