// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MentionContact } from '../types'

const useUserInfo = vi.fn()

vi.mock('../../../composables/use-user-info', () => ({
  useUserInfo: (...args: unknown[]) => useUserInfo(...args),
}))

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    EmPopup: { template: '<div><slot /></div>' },
    useViewport: () => ({ isMobile: ref(false) }),
  }
})

import MentionPicker from './mention-picker.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined
let rafId = 0
let rafQueue = new Map<number, FrameRequestCallback>()

const contacts: MentionContact[] = [
  { userId: 'user-1', name: 'user-1' },
  { userId: 'user-2', name: 'user-2' },
]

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

beforeEach(() => {
  useUserInfo.mockReset()
  useUserInfo.mockImplementation((getUserId: () => string | undefined) => ({
    displayName: ref(getUserId() || ''),
    avatarUrl: ref(undefined),
  }))
  rafQueue = new Map()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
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

function mountPicker(options: {
  contacts?: MentionContact[]
  virtual?: boolean
  keyword?: string
  hasMore?: boolean
} = {}) {
  const onSelect = vi.fn()
  const onLoadMore = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MentionPicker, {
      show: true,
      contacts: options.contacts ?? contacts,
      keyword: options.keyword ?? '',
      virtual: options.virtual ?? false,
      hasMore: options.hasMore ?? false,
      onSelect,
      onLoadMore,
    }),
  })
  app.use(createPinia())
  app.mount(host)

  const list = host.querySelector<HTMLElement>('.message-virtual-list')
  if (list) {
    Object.defineProperties(list, {
      clientHeight: { configurable: true, get: () => 200 },
      scrollHeight: { configurable: true, get: () => 120 },
      scrollTop: { configurable: true, get: () => 0, set: () => {} },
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
  }

  return { onSelect, onLoadMore }
}

describe('MentionPicker 虚拟路径', () => {
  it('未开启 virtual 时保留原列表且不主动调用用户资料', async () => {
    mountPicker()
    await flushWork()

    expect(host?.querySelector('.message-virtual-list')).toBeNull()
    expect(host?.querySelectorAll('.uikit-cell')).toHaveLength(2)
    expect(useUserInfo).not.toHaveBeenCalled()
  })

  it('开启 virtual 后使用虚拟列表并补接用户资料', async () => {
    mountPicker({ virtual: true })
    await flushWork()

    expect(host?.querySelector('.message-virtual-list')).not.toBeNull()
    expect(useUserInfo).toHaveBeenCalledTimes(2)
  })

  it('空白搜索时触底向外传递加载事件', async () => {
    const { onLoadMore } = mountPicker({ virtual: true, hasMore: true })
    await flushWork()

    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('搜索输入期间不自动加载下一页', async () => {
    const { onLoadMore } = mountPicker({ virtual: true, hasMore: true, keyword: 'user' })
    await flushWork()

    expect(onLoadMore).not.toHaveBeenCalled()
  })

  it('搜索和键盘选择使用同一名称，选中后资料变化不改变草稿', async () => {
    const name = ref('运营助手')
    useUserInfo.mockReturnValue({ displayName: ref('资料昵称'), avatarUrl: ref(undefined) })
    const { onSelect } = mountPicker({
      virtual: true,
      keyword: '运营',
      contacts: [{ userId: 'bot', get name() { return name.value } }],
    })
    await flushWork()
    expect(host?.textContent).toContain('运营助手')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    name.value = '已改名'
    await flushWork()
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ userId: 'bot', name: '运营助手' }))
  })

  it('虚拟路径仍支持方向键和 Enter 选择', async () => {
    const { onSelect } = mountPicker({ virtual: true })
    await flushWork()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await flushWork()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushWork()

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-2' }))
  })
})
