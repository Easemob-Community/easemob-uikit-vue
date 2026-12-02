import type { EffectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'

let scope: EffectScope | undefined
let rafId = 0
let rafCallbacks: Map<number, FrameRequestCallback>

function installDom() {
  const documentMock = new EventTarget()
  const windowMock = Object.assign(new EventTarget(), {
    document: documentMock,
    getComputedStyle: () => ({
      display: 'block',
      flexDirection: 'column',
      direction: 'ltr',
    }),
  })
  vi.stubGlobal('document', documentMock)
  vi.stubGlobal('window', windowMock)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = ++rafId
    rafCallbacks.set(id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafCallbacks.delete(id)
  })
}

function dispatchTouch(target: EventTarget, type: string, points: Array<[number, number]>) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'touches', {
    value: points.map(([clientX, clientY]) => ({ clientX, clientY })),
  })
  target.dispatchEvent(event)
  return event
}

function flushRaf() {
  const callbacks = [...rafCallbacks.values()]
  rafCallbacks.clear()
  callbacks.forEach(callback => callback(0))
}

async function settleAsync() {
  for (let index = 0; index < 5; index++)
    await Promise.resolve()
}

async function mountPullRefresh(scrollTop = 0, refreshImpl?: () => Promise<void>) {
  installDom()
  const { usePullRefresh } = await import('../use-pull-refresh')
  const element = Object.assign(new EventTarget(), {
    scrollTop,
    scrollLeft: 0,
    clientHeight: 400,
    scrollHeight: 1000,
    clientWidth: 300,
    scrollWidth: 300,
  }) as HTMLElement
  const target = ref(element)
  const enabled = ref(true)
  const onRefresh = vi.fn(refreshImpl ?? (async () => {}))
  scope = effectScope()
  const api = scope.run(() => usePullRefresh(target, {
    enabled,
    onRefresh,
  }))!
  return { api, target, element, enabled, onRefresh }
}

beforeEach(() => {
  vi.resetModules()
  rafId = 0
  rafCallbacks = new Map()
})

afterEach(() => {
  scope?.stop()
  scope = undefined
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('usePullRefresh', () => {
  it('从 60px 开始的手势在触顶后重新武装并加载', async () => {
    const { element, onRefresh } = await mountPullRefresh(60)

    dispatchTouch(element, 'touchstart', [[0, 0]])
    element.scrollTop = 0
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    dispatchTouch(element, 'touchend', [])
    await Promise.resolve()

    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('横向占优的手势不触发下拉刷新', async () => {
    const { element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[60, 20]])
    dispatchTouch(element, 'touchmove', [[120, 120]])
    dispatchTouch(element, 'touchend', [])
    await Promise.resolve()

    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('touchcancel 只复位而不触发刷新', async () => {
    const { element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    dispatchTouch(element, 'touchcancel', [])
    await Promise.resolve()

    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('下拉过程中关闭 enabled 会取消本次手势', async () => {
    const { api, element, enabled, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    enabled.value = false
    await Promise.resolve()
    dispatchTouch(element, 'touchend', [])
    await Promise.resolve()

    expect(onRefresh).not.toHaveBeenCalled()
    expect(api.pullDistance.value).toBe(0)
  })

  it('target 切换时清理旧手势距离', async () => {
    const { api, target, element } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    flushRaf()
    expect(api.pullDistance.value).toBe(120)

    target.value = Object.assign(new EventTarget(), { scrollTop: 0 }) as HTMLElement
    await Promise.resolve()

    expect(api.pullDistance.value).toBe(0)
    expect(api.isPulling.value).toBe(false)
  })

  it('rAF 只发布渲染值，touchend 使用最新距离并取消尾帧', async () => {
    const { api, element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    expect(api.pullDistance.value).toBe(0)

    dispatchTouch(element, 'touchmove', [[0, 130]])
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(rafCallbacks.size).toBe(0)
    expect(api.pullDistance.value).toBe(0)
  })

  it('刷新期间固定阈值高度并忽略新手势', async () => {
    let finishRefresh!: () => void
    const pending = new Promise<void>((resolve) => {
      finishRefresh = resolve
    })
    const { api, element, onRefresh } = await mountPullRefresh(0, () => pending)

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 140]])
    dispatchTouch(element, 'touchend', [])
    await Promise.resolve()

    expect(api.isRefreshing.value).toBe(true)
    expect(api.pullDistance.value).toBe(80)

    dispatchTouch(element, 'touchstart', [[0, 200]])
    dispatchTouch(element, 'touchmove', [[0, 300]])
    expect(api.pullDistance.value).toBe(80)
    expect(onRefresh).toHaveBeenCalledTimes(1)

    finishRefresh()
    await settleAsync()
    expect(api.isRefreshing.value).toBe(false)
    expect(api.pullDistance.value).toBe(0)
  })

  it('未达到刷新阈值时释放只回弹', async () => {
    const { api, element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 60]])
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).not.toHaveBeenCalled()
    expect(api.pullDistance.value).toBe(0)
  })

  it('拉动后反向回到零点不触发刷新', async () => {
    const { api, element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 140]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).not.toHaveBeenCalled()
    expect(api.isPulling.value).toBe(false)
    expect(api.pullDistance.value).toBe(0)
  })

  it('多指加入会取消本次下拉且不复用旧距离', async () => {
    const { api, element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 140]])
    dispatchTouch(element, 'touchmove', [[0, 140], [20, 140]])
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).not.toHaveBeenCalled()
    expect(api.isPulling.value).toBe(false)
    expect(api.pullDistance.value).toBe(0)
  })

  it('起始顶部时单个长 move 即进入受控下拉', async () => {
    const { element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    const move = dispatchTouch(element, 'touchmove', [[0, 120]])
    expect(move.defaultPrevented).toBe(true)
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('多指 touchstart 会取消旧距离，剩余手指 end 也不刷新', async () => {
    const { api, element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 140]])
    dispatchTouch(element, 'touchstart', [[0, 140], [20, 140]])
    dispatchTouch(element, 'touchend', [[0, 140]])
    await settleAsync()

    expect(onRefresh).not.toHaveBeenCalled()
    expect(api.pullDistance.value).toBe(0)
  })

  it('刷新中第二次触摸的 end/cancel 不清掉阈值高度', async () => {
    let finishRefresh!: () => void
    const pending = new Promise<void>((resolve) => {
      finishRefresh = resolve
    })
    const { api, element } = await mountPullRefresh(0, () => pending)

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 140]])
    dispatchTouch(element, 'touchend', [])
    await Promise.resolve()
    expect(api.isRefreshing.value).toBe(true)

    dispatchTouch(element, 'touchstart', [[0, 200]])
    dispatchTouch(element, 'touchend', [])
    dispatchTouch(element, 'touchcancel', [])
    expect(api.isRefreshing.value).toBe(true)
    expect(api.pullDistance.value).toBe(80)

    finishRefresh()
    await settleAsync()
  })

  it('组件卸载会复位手势并取消 pending rAF', async () => {
    const { api, element } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 20]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    scope?.stop()
    scope = undefined

    expect(api.isPulling.value).toBe(false)
    expect(api.pullDistance.value).toBe(0)
    expect(rafCallbacks.size).toBe(0)
  })

  it('刷新回调失败后复位且没有未处理拒绝', async () => {
    const { api, element, onRefresh } = await mountPullRefresh(0, async () => {
      throw new Error('refresh failed')
    })

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(api.isRefreshing.value).toBe(false)
    expect(api.pullDistance.value).toBe(0)
  })

  it('反向回到零点后同一根手指可以再次下拉刷新', async () => {
    const { element, onRefresh } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    dispatchTouch(element, 'touchmove', [[0, 0]])
    dispatchTouch(element, 'touchmove', [[0, 120]])
    dispatchTouch(element, 'touchend', [])
    await settleAsync()

    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('加载补偿到 60px 后可以连续完成两次下拉翻页', async () => {
    let element!: HTMLElement
    const mounted = await mountPullRefresh(60, async () => {
      element.scrollTop = 60
    })
    element = mounted.element

    async function pullNextPage() {
      dispatchTouch(element, 'touchstart', [[0, 0]])
      element.scrollTop = 0
      dispatchTouch(element, 'touchmove', [[0, 20]])
      dispatchTouch(element, 'touchmove', [[0, 120]])
      dispatchTouch(element, 'touchend', [])
      await settleAsync()
    }

    await pullNextPage()
    await pullNextPage()

    expect(mounted.onRefresh).toHaveBeenCalledTimes(2)
  })

  it('未到顶部的纵向 move 不拦截原生滚动', async () => {
    const { element } = await mountPullRefresh(60)

    dispatchTouch(element, 'touchstart', [[0, 0]])
    const move = dispatchTouch(element, 'touchmove', [[0, 20]])

    expect(move.defaultPrevented).toBe(false)
  })

  it('45 度等位移按纵向手势处理', async () => {
    const { element } = await mountPullRefresh()

    dispatchTouch(element, 'touchstart', [[0, 0]])
    const move = dispatchTouch(element, 'touchmove', [[60, 60]])

    expect(move.defaultPrevented).toBe(true)
  })
})
