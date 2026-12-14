// @vitest-environment jsdom
import { createApp, h, nextTick, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MentionContact } from '../types'

vi.mock('../../../composables/use-user-info', () => ({
  useUserInfo: (getUserId: () => string | undefined) => ({
    displayName: ref(getUserId() || ''),
    avatarUrl: ref(undefined),
  }),
}))

import MentionVirtualList from './mention-virtual-list.vue'

interface ObserverRecord {
  callback: ResizeObserverCallback
  targets: Set<Element>
  disconnected: boolean
}

const observers: ObserverRecord[] = []
let rafId = 0
let rafQueue = new Map<number, FrameRequestCallback>()
let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

function makeContacts(count: number): MentionContact[] {
  return Array.from({ length: count }, (_, index) => ({
    userId: `user-${index}`,
    name: `user-${index}`,
  }))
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

function visibleIndexes() {
  return Array.from(host?.querySelectorAll<HTMLElement>('[data-virtual-index]') || [])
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

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function mountList(options: {
  contacts?: MentionContact[]
  hasMore?: boolean
  loadingMore?: boolean
  initialScrollTop?: number
}) {
  const state = reactive({
    contacts: options.contacts ?? makeContacts(1000),
    hasMore: options.hasMore ?? true,
    loadingMore: options.loadingMore ?? false,
  })
  const componentRef = ref<InstanceType<typeof MentionVirtualList>>()
  const onSelect = vi.fn()
  const onLoadMore = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MentionVirtualList, {
      ref: componentRef,
      contacts: state.contacts,
      activeIndex: 0,
      hasMore: state.hasMore,
      loadingMore: state.loadingMore,
      onSelect,
      onLoadMore,
    }),
  })
  app.use(createPinia())
  app.mount(host)

  const list = host.querySelector<HTMLElement>('.message-virtual-list')!
  const viewportHeight = 200
  const scrollState = { scrollTop: options.initialScrollTop ?? 0 }
  const scrollHeight = () => state.contacts.length * 60
  Object.defineProperties(list, {
    clientHeight: { configurable: true, get: () => viewportHeight },
    scrollHeight: { configurable: true, get: scrollHeight },
    scrollTop: {
      configurable: true,
      get: () => scrollState.scrollTop,
      set: (value: number) => {
        scrollState.scrollTop = Math.min(
          Math.max(value, 0),
          Math.max(0, scrollHeight() - viewportHeight),
        )
      },
    },
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
    x: 0,
    y: 0,
    top: 0,
    right: 0,
    bottom: 60,
    left: 0,
    width: 0,
    height: 60,
    toJSON: () => ({}),
  }) as DOMRect)
  list.dispatchEvent(new Event('scroll'))

  return { state, componentRef, list, onSelect, onLoadMore, scrollState }
}

describe('MentionVirtualList', () => {
  it('1000 条候选只挂载可视区域及缓冲区成员', async () => {
    mountList({})
    await flushWork()

    const indexes = visibleIndexes()
    expect(indexes.length).toBeLessThan(30)
    expect(indexes[0]).toBe(0)
    expect(indexes.at(-1)!).toBeLessThan(20)
  })

  it('不提前读取屏幕外成员的昵称和头像', async () => {
    const contacts = makeContacts(10000)
    const read = vi.fn(() => 'offscreen')
    Object.defineProperties(contacts[9999]!, {
      name: { enumerable: true, get: read },
      avatar: { enumerable: true, get: read },
    })
    mountList({ contacts })
    await flushWork()
    expect(read).not.toHaveBeenCalled()
  })

  it('全员特殊项与同 ID 普通成员使用不同虚拟 key', async () => {
    mountList({
      contacts: [
        { userId: 'All', name: '所有人', isAll: true },
        { userId: 'All', name: '普通成员' },
      ],
    })
    await flushWork()

    const keys = Array.from(host?.querySelectorAll<HTMLElement>('[data-virtual-key]') || [])
      .map(element => element.dataset.virtualKey)
    expect(keys).toEqual(['all:All', 'user:All'])
  })

  it('滚动定位能挂载远离当前视口的键盘目标行', async () => {
    const { componentRef } = mountList({})
    await flushWork()

    componentRef.value?.scrollToIndex(500)
    await flushWork()

    expect(visibleIndexes()).toContain(500)
  })

  it('触底且有下一页时发出一次加载事件', async () => {
    const { onLoadMore } = mountList({ initialScrollTop: 59800 })
    await flushWork()

    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('正在加载或没有下一页时触底不重复发出加载事件', async () => {
    const { onLoadMore } = mountList({ initialScrollTop: 59800, loadingMore: true })
    await flushWork()

    expect(onLoadMore).not.toHaveBeenCalled()
  })

  it('点击可视成员时向外传递原联系人', async () => {
    const { onSelect } = mountList({})
    await flushWork()

    host?.querySelector<HTMLElement>('.uikit-cell')?.click()

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-0' }))
  })
})
