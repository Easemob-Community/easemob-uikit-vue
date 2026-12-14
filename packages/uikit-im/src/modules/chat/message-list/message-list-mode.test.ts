// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MessageList from './message-list.vue'

const messages = ref<any[]>([])
const enablePullRefresh = ref(false)
const pullRefresh = {
  isPulling: ref(false),
  isRefreshing: ref(false),
  pullDistance: ref(0),
}
const historyTipStates: string[] = []

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  const { reactive, watch } = await import('vue')
  return {
    ...actual,
    useScroll: (target: any) => {
      const arrivedState = reactive({ top: true, bottom: false })
      const handlers = new WeakMap<HTMLElement, () => void>()
      const update = (el: HTMLElement) => {
        arrivedState.top = el.scrollTop <= 2
        arrivedState.bottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
      }
      watch(target, (el: HTMLElement | undefined, old: HTMLElement | undefined) => {
        const oldHandler = old ? handlers.get(old) : undefined
        if (old && oldHandler)
          old.removeEventListener('scroll', oldHandler)
        if (el) {
          const handler = () => update(el)
          handlers.set(el, handler)
          el.addEventListener('scroll', handler, { passive: true })
          update(el)
        }
      }, { flush: 'post' })
      return { arrivedState }
    },
  }
})

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  const { ref } = await import('vue')
  return {
    ...actual,
    EmModal: { render: () => null },
    useLocale: () => ({ t: (key: string) => key }),
    useToast: () => ({ show: vi.fn() }),
    useViewport: () => ({ isMobile: ref(false) }),
    usePullRefresh: () => pullRefresh,
  }
})

vi.mock('../../../composables/use-chat', async () => {
  const { ref } = await import('vue')
  return {
    useChat: () => ({
      messages,
      currentConversation,
      isMultiSelectMode: ref(false),
      toggleMessageSelection: vi.fn(),
      isMessageSelected: () => false,
      enterMultiSelectMode: vi.fn(),
      fetchHistoryMessages,
      fetchGroupReadDetail,
      recallMessage: vi.fn(),
      deleteMessage: vi.fn(),
      pinMessage: vi.fn(),
      unpinMessage: vi.fn(),
      translateTextMessage: vi.fn(),
      transcribeVoiceMessage: vi.fn(),
      resendMessage: vi.fn(),
      getHistoryCursor: () => ({ cursor: '', isLast: false }),
    }),
  }
})

vi.mock('../../../composables/use-group', () => ({
  useGroup: () => ({ fetchGroupMembers: vi.fn() }),
}))

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({
    h5: { enablePullRefresh },
    features: { enableUserInfo: false, enablePresence: false },
    stores: {
      message: {
        getGroupMessageReadUsers: () => [],
        setGroupMessageReadUsers: vi.fn(),
        updateMessageById: vi.fn(),
      },
      group: { getGroupMembers: () => [{ userId: 'alice' }] },
    },
  }),
}))

vi.mock('../message-item/message-bubble-wrapper.vue', async () => {
  const { h } = await import('vue')
  return {
    default: {
      props: ['message'],
      emits: ['group-read-click'],
      setup(props: any, { emit }: { emit: (event: string, msgId: string, groupId: string) => void }) {
        return () => h('div', {
          'class': 'mock-message',
          'data-msg-id': props.message.msgServerId || props.message.msgLocalId,
          'onClick': () => emit('group-read-click', props.message.msgServerId, props.message.conversationId),
        }, props.message.body?.content)
      },
    },
  }
})

vi.mock('../group-read-receipt-modal/group-read-receipt-modal.vue', async () => {
  const { h } = await import('vue')
  return {
    default: {
      props: ['show', 'readList', 'unreadList'],
      setup: (props: { show: boolean, readList: string[] }) => () => props.show
        ? h('div', { class: 'mock-group-read-detail' }, props.readList.join(','))
        : null,
    },
  }
})

let rafId = 0
let rafQueue = new Map<number, FrameRequestCallback>()
const containerTops = new WeakMap<HTMLElement, number>()
let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined
const messageListRef = ref<InstanceType<typeof MessageList>>()
const currentConversation = ref({ id: 'group-1', type: 'groupChat' })
const fetchHistoryMessages = vi.fn()
const fetchGroupReadDetail = vi.fn()
const showReadStatus = ref<boolean>()

function makeMessage(index: number, isSelf = false) {
  return {
    msgServerId: `msg-${index}`,
    from: isSelf ? 'self' : 'alice',
    to: 'group-1',
    conversationId: 'group-1',
    conversationType: 'groupChat',
    type: 'text',
    timestamp: 1_700_000_000_000 + index * 1000,
    body: { content: `message ${index}` },
    isSelf,
    status: 'sent',
  }
}

function makeMessages(count: number) {
  return Array.from({ length: count }, (_, index) => makeMessage(index))
}

function resolveScrollHeight(container: HTMLElement): number {
  if (container.classList.contains('message-virtual-list')) {
    const spacer = container.querySelector<HTMLElement>('.message-virtual-list__spacer')
    if (spacer) {
      const paddingTop = Number.parseFloat(spacer.style.paddingTop) || 0
      const paddingBottom = Number.parseFloat(spacer.style.paddingBottom) || 0
      const renderedHeight = Array.from(spacer.querySelectorAll<HTMLElement>('.message-virtual-list__item'))
        .reduce((sum, row) => sum + (row.classList.contains('message-virtual-list__item--last') ? 40 : 56), 0)
      return paddingTop + renderedHeight + paddingBottom
    }
  }
  return (messages.value.length + 1) * 56 + 24
}

function prepareContainer(container: HTMLElement) {
  if (Object.prototype.hasOwnProperty.call(container, '__testPrepared'))
    return
  Object.defineProperty(container, '__testPrepared', { value: true })
  const initialTop = container.scrollTop
  containerTops.set(container, initialTop)
  Object.defineProperties(container, {
    clientHeight: { configurable: true, get: () => 600 },
    scrollHeight: {
      configurable: true,
      get: () => resolveScrollHeight(container),
    },
    scrollTop: {
      configurable: true,
      get: () => containerTops.get(container) ?? 0,
      set: (value: number) => {
        const max = Math.max(0, resolveScrollHeight(container) - 600)
        containerTops.set(container, Math.min(Math.max(value, 0), max))
      },
    },
  })
}

function currentContainer(): HTMLElement {
  const container = host!.querySelector<HTMLElement>('.message-list__scroll, .message-virtual-list')!
  prepareContainer(container)
  return container
}

function flushRaf() {
  const queue = rafQueue
  rafQueue = new Map()
  for (const callback of queue.values())
    callback(performance.now())
}

async function flushWork() {
  for (let index = 0; index < 6; index++) {
    await nextTick()
    const container = host?.querySelector<HTMLElement>('.message-list__scroll, .message-virtual-list')
    if (container)
      prepareContainer(container)
    flushRaf()
  }
  await nextTick()
}

async function mountMessages(count: number, enableHistory = false, historyMode?: 'pull-down' | 'scroll-top', withHistoryTipSlot = false) {
  messages.value = makeMessages(count)
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MessageList, {
      ref: messageListRef,
      config: {
        messageList: {
          showAvatar: false,
          messageStatus: { showReadStatus: showReadStatus.value },
          virtualScrollThreshold: 100,
          loadHistory: { enable: enableHistory, mode: historyMode },
        },
      },
    }, withHistoryTipSlot
      ? {
        'history-tip': ({ state, retry }: { state: string, retry: () => void }) => {
          historyTipStates.push(state)
          return h('button', { class: 'custom-history-tip', onClick: retry }, state)
        },
      }
      : undefined),
  })
  app.use(createPinia())
  app.mount(host)
  await flushWork()
  currentContainer()
}

beforeEach(() => {
  showReadStatus.value = undefined
  fetchGroupReadDetail.mockReset()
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
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    let top = 0
    let height = 40
    if (this.matches('.message-list__scroll, .message-virtual-list')) {
      height = 600
    }
    else if (this.matches('.message-virtual-list__item')) {
      height = 56
    }
    else if (this.matches('.mock-message')) {
      const container = this.closest<HTMLElement>('.message-list__scroll, .message-virtual-list')!
      prepareContainer(container)
      const virtualRow = this.closest<HTMLElement>('[data-virtual-index]')
      const messageIndex = messages.value.findIndex(message => message.msgServerId === this.dataset.msgId)
      const itemIndex = virtualRow ? Number(virtualRow.dataset.virtualIndex) : messageIndex + 1
      top = 12 + itemIndex * 56 - container.scrollTop
    }
    return {
      x: 0,
      y: top,
      top,
      right: 0,
      bottom: top + height,
      left: 0,
      width: 0,
      height,
      toJSON: () => ({}),
    } as DOMRect
  })
})

it('关闭已读展示会关闭群详情并使查询中的响应失效', async () => {
  let resolveDetail!: (detail: { users: { userId: string }[], count: number }) => void
  fetchGroupReadDetail
    .mockResolvedValueOnce({ users: [{ userId: 'alice' }], count: 1 })
    .mockReturnValueOnce(new Promise((resolve) => { resolveDetail = resolve }))
  await mountMessages(1)
  const row = host!.querySelector<HTMLElement>('.mock-message')!
  const modal = () => host!.querySelector('.mock-group-read-detail')

  row.click()
  await flushWork()
  expect(modal()?.textContent).toBe('alice')

  showReadStatus.value = false
  await flushWork()
  expect(modal()).toBeNull()
  row.click()
  expect(fetchGroupReadDetail).toHaveBeenCalledTimes(1)

  showReadStatus.value = true
  await flushWork()
  row.click()
  expect(fetchGroupReadDetail).toHaveBeenCalledTimes(2)
  showReadStatus.value = false
  await flushWork()
  resolveDetail({ users: [{ userId: 'alice' }], count: 1 })
  await flushWork()

  expect(modal()).toBeNull()
})

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  messages.value = []
  enablePullRefresh.value = false
  pullRefresh.isPulling.value = false
  pullRefresh.isRefreshing.value = false
  pullRefresh.pullDistance.value = 0
  historyTipStates.length = 0
  currentConversation.value = { id: 'group-1', type: 'groupChat' }
  fetchHistoryMessages.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('message list virtual threshold switching', () => {
  it('100 到 101 条他人追加时保留首个可见消息位置', async () => {
    await mountMessages(100)
    const native = currentContainer()
    native.scrollTop = 400
    native.dispatchEvent(new Event('scroll'))
    await new Promise(resolve => setTimeout(resolve, 150))

    messages.value = [...messages.value, makeMessage(100)]
    await flushWork()
    const virtual = currentContainer()

    expect(virtual.classList.contains('message-virtual-list')).toBe(true)
    expect(virtual.scrollTop).toBe(400)
    expect(host!.querySelector('[data-msg-id="msg-6"]')).not.toBeNull()
  })

  it('101 到 100 条删除时保留首个可见消息位置', async () => {
    await mountMessages(101)
    const virtual = currentContainer()
    virtual.scrollTop = 400
    virtual.dispatchEvent(new Event('scroll'))
    await flushWork()

    messages.value = messages.value.slice(0, 100)
    await flushWork()
    const native = currentContainer()

    expect(native.classList.contains('message-list__scroll')).toBe(true)
    expect(native.scrollTop).toBe(400)
    expect(host!.querySelector('[data-msg-id="msg-6"]')).not.toBeNull()
  })

  it('密度变化后虚拟列表使用容器实际 CSS 间距', async () => {
    await mountMessages(101)
    const initialVirtual = currentContainer()
    initialVirtual.scrollTop = 0
    initialVirtual.dispatchEvent(new Event('scroll'))
    await flushWork()
    const root = host!.querySelector<HTMLElement>('.message-list')!
    root.style.setProperty('--uikit-message-gap', '8px')
    root.style.setProperty('--uikit-message-padding', '20px')
    const { useThemeStore } = await import('@easemob-community/uikit-core')
    useThemeStore().setDensity('compact')
    await flushWork()

    const virtual = currentContainer()
    const spacer = virtual.querySelector<HTMLElement>('.message-virtual-list__spacer')!
    expect(spacer.style.paddingTop).toBe('20px')
    expect(virtual.style.getPropertyValue('--vl-gap')).toBe('8px')
  })

  it('虚拟置底等待执行时切回普通列表仍完成置底', async () => {
    await mountMessages(101)
    const virtual = currentContainer()
    virtual.scrollTop = 400
    virtual.dispatchEvent(new Event('scroll'))
    await flushWork()

    messageListRef.value?.scrollToBottom()
    await nextTick()
    await nextTick()
    messages.value = messages.value.slice(0, 100)
    await flushWork()
    const native = currentContainer()

    expect(native.classList.contains('message-list__scroll')).toBe(true)
    expect(native.scrollTop).toBe(native.scrollHeight - 600)
  })

  it('慢历史请求跨会话返回后不恢复旧滚动快照', async () => {
    let resolveHistory!: (value: { messages: any[], cursor: string, isLast: boolean }) => void
    fetchHistoryMessages.mockImplementation(() => new Promise((resolve) => {
      resolveHistory = resolve
    }))
    await mountMessages(101, true)
    const virtual = currentContainer()
    virtual.scrollTop = 400
    virtual.dispatchEvent(new Event('scroll'))
    await flushWork()
    virtual.scrollTop = 0
    virtual.dispatchEvent(new Event('scroll'))
    await flushWork()
    expect(fetchHistoryMessages).toHaveBeenCalledTimes(1)

    currentConversation.value = { id: 'group-2', type: 'groupChat' }
    messages.value = makeMessages(101).map((message, index) => ({
      ...message,
      msgServerId: `other-${index}`,
    }))
    await flushWork()
    const nextVirtual = currentContainer()
    nextVirtual.scrollTop = 500
    nextVirtual.dispatchEvent(new Event('scroll'))
    await flushWork()

    resolveHistory({ messages: [], cursor: 'old-cursor', isLast: false })
    await flushWork()

    expect(currentContainer().scrollTop).toBe(500)
  })

  it('pull-down 且手势关闭时提供独立点击加载并显示请求状态', async () => {
    fetchHistoryMessages.mockResolvedValue({
      messages: [makeMessage(-2)],
      cursor: 'initial-cursor',
      isLast: false,
    })
    await mountMessages(20, true, 'pull-down')

    let resolveHistory!: (value: { messages: any[], cursor: string, isLast: boolean }) => void
    fetchHistoryMessages.mockClear()
    fetchHistoryMessages.mockImplementation(() => new Promise((resolve) => {
      resolveHistory = resolve
    }))
    await flushWork()
    const button = host!.querySelector<HTMLButtonElement>('.message-list__load-more')
    expect(button).not.toBeNull()
    expect(button!.classList).not.toContain('message-list__history-tip-chip')
    expect(host!.querySelector('.message-list__history-tip')).toBeNull()

    button!.click()
    await flushWork()
    expect(fetchHistoryMessages).toHaveBeenCalledTimes(1)
    expect(button!.disabled).toBe(true)
    expect(button!.textContent).toContain('conversation.loadingMore')
    expect(host!.querySelector('.message-list__history-tip')).toBeNull()

    resolveHistory({ messages: [makeMessage(-1)], cursor: 'next-cursor', isLast: false })
    await flushWork()
    expect(button!.disabled).toBe(false)
    expect(button!.textContent).toContain('conversation.loadMoreHistory')
  })

  it('下拉指示器刷新期间按钮不重复显示加载文案', async () => {
    enablePullRefresh.value = true
    fetchHistoryMessages.mockResolvedValue({
      messages: [makeMessage(-2)],
      cursor: 'initial-cursor',
      isLast: false,
    })
    await mountMessages(20, true, 'pull-down')

    let resolveHistory!: (value: { messages: any[], cursor: string, isLast: boolean }) => void
    fetchHistoryMessages.mockClear()
    fetchHistoryMessages.mockImplementation(() => new Promise((resolve) => {
      resolveHistory = resolve
    }))
    const button = host!.querySelector<HTMLButtonElement>('.message-list__load-more')!
    button.click()
    await flushWork()
    pullRefresh.isRefreshing.value = true
    await flushWork()

    expect(button.disabled).toBe(true)
    expect(button.textContent).toContain('conversation.loadMoreHistory')
    expect(button.textContent).not.toContain('conversation.loadingMore')

    pullRefresh.isRefreshing.value = false
    resolveHistory({ messages: [makeMessage(-1)], cursor: 'next-cursor', isLast: false })
    await flushWork()
  })

  it('自定义 history-tip 只接收未被按钮接管的失败和末页状态', async () => {
    fetchHistoryMessages.mockResolvedValue({
      messages: [makeMessage(-2)],
      cursor: 'initial-cursor',
      isLast: false,
    })
    await mountMessages(20, true, 'pull-down', true)
    fetchHistoryMessages.mockClear()
    fetchHistoryMessages.mockRejectedValueOnce(new Error('load failed'))

    host!.querySelector<HTMLButtonElement>('.message-list__load-more')!.click()
    await flushWork()
    expect(historyTipStates).toEqual(['failed'])

    let resolveHistory!: (value: { messages: any[], cursor: string, isLast: boolean }) => void
    fetchHistoryMessages.mockImplementationOnce(() => new Promise((resolve) => {
      resolveHistory = resolve
    }))
    host!.querySelector<HTMLButtonElement>('.custom-history-tip')!.click()
    await flushWork()
    expect(historyTipStates).toEqual(['failed'])

    resolveHistory({ messages: [makeMessage(-1)], cursor: 'next-cursor', isLast: true })
    await flushWork()
    expect(historyTipStates).toEqual(['failed', 'no-more'])
  })

  it('失效请求返回 undefined 时不关闭后续历史加载', async () => {
    fetchHistoryMessages.mockResolvedValue({
      messages: [makeMessage(-2)],
      cursor: 'initial-cursor',
      isLast: false,
    })
    await mountMessages(20, true, 'pull-down')
    fetchHistoryMessages.mockClear()
    fetchHistoryMessages.mockResolvedValue(undefined)

    const button = host!.querySelector<HTMLButtonElement>('.message-list__load-more')!
    button.click()
    await flushWork()

    expect(host!.querySelector('.message-list__load-more')).not.toBeNull()
    expect(host!.querySelector('.message-list__history-tip')).toBeNull()
  })

  it('自己发送跨阈值时优先置底', async () => {
    await mountMessages(100)
    const native = currentContainer()
    native.scrollTop = 400
    native.dispatchEvent(new Event('scroll'))
    await new Promise(resolve => setTimeout(resolve, 150))

    messages.value = [...messages.value, makeMessage(100, true)]
    await flushWork()
    const virtual = currentContainer()

    expect(virtual.classList.contains('message-virtual-list')).toBe(true)
    expect(virtual.scrollTop).toBe(virtual.scrollHeight - 600)
    expect(host!.querySelector('[data-msg-id="msg-100"]')).not.toBeNull()
  })
})
