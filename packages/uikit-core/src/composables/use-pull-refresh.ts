import { type MaybeRef, type Ref, onScopeDispose, ref, toValue, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { createLogger } from '../utils/logger'

const logger = createLogger('UIKit:UsePullRefresh')

export interface UsePullRefreshOptions {
  /** 触发刷新的下拉距离阈值（px），默认 80 */
  threshold?: number
  /**
   * 是否启用下拉手势，默认 true。
   * 为 false 时手势不触发刷新、不产生拉动状态（指示器也不应渲染）。
   */
  enabled?: MaybeRef<boolean>
  /** 刷新回调 */
  onRefresh: () => Promise<void>
}

export function usePullRefresh(
  target: Ref<HTMLElement | undefined>,
  options: UsePullRefreshOptions,
) {
  const threshold = options.threshold ?? 80
  const activationThreshold = 8
  const isPulling = ref(false)
  const isRefreshing = ref(false)
  const pullDistance = ref(0)

  let tracking = false
  let pullFromTouchStart = false
  let direction: 'undecided' | 'vertical' | 'horizontal' = 'undecided'
  let startX = 0
  let startY = 0
  let lastY = 0
  let pullStartY = 0
  let latestPullDistance = 0
  let rafId: number | null = null

  function atTop() {
    return (target.value?.scrollTop ?? 1) <= 1
  }

  function cancelPendingFrame() {
    if (rafId !== null)
      cancelAnimationFrame(rafId)
    rafId = null
  }

  function reset() {
    cancelPendingFrame()
    tracking = false
    direction = 'undecided'
    latestPullDistance = 0
    isPulling.value = false
    pullDistance.value = 0
  }

  function publishDistance(distance: number) {
    latestPullDistance = distance
    if (rafId !== null)
      return
    rafId = requestAnimationFrame(() => {
      rafId = null
      pullDistance.value = latestPullDistance
    })
  }

  function onTouchStart(event: TouchEvent) {
    if (isRefreshing.value)
      return
    if (event.touches.length !== 1) {
      reset()
      return
    }
    if (!toValue(options.enabled ?? true))
      return
    const { clientX, clientY } = event.touches[0]
    cancelPendingFrame()
    tracking = true
    pullFromTouchStart = atTop()
    direction = 'undecided'
    latestPullDistance = 0
    isPulling.value = false
    pullDistance.value = 0
    startX = clientX
    startY = clientY
    lastY = clientY
  }

  function onTouchMove(event: TouchEvent) {
    if (!tracking || isRefreshing.value)
      return
    if (event.touches.length !== 1) {
      reset()
      return
    }

    const { clientX, clientY } = event.touches[0]
    const deltaX = clientX - startX
    const deltaY = clientY - startY
    const stepY = clientY - lastY
    lastY = clientY

    if (direction === 'undecided') {
      if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < activationThreshold)
        return
      direction = Math.abs(deltaX) > Math.abs(deltaY) ? 'horizontal' : 'vertical'
      if (direction === 'horizontal') {
        reset()
        return
      }
    }

    const arming = !isPulling.value
    // 非顶部起手时等待原生滚动触顶，再以当前触点为零点；顶部起手仍从 touchstart 计距。
    if (arming) {
      if (!atTop()) {
        pullFromTouchStart = false
        return
      }
      if (stepY <= 0)
        return
      pullStartY = pullFromTouchStart ? startY : clientY
      latestPullDistance = 0
      isPulling.value = true
    }

    const distance = Math.max(0, clientY - pullStartY)
    if (!atTop()) {
      reset()
      return
    }
    if (distance <= 0) {
      if (arming)
        return
      cancelPendingFrame()
      latestPullDistance = 0
      isPulling.value = false
      pullDistance.value = 0
      return
    }
    event.preventDefault()
    publishDistance(distance)
  }

  async function onTouchEnd(event: TouchEvent) {
    if (isRefreshing.value)
      return
    if (event.touches.length !== 0) {
      reset()
      return
    }
    if (tracking && isPulling.value && latestPullDistance >= threshold) {
      cancelPendingFrame()
      tracking = false
      latestPullDistance = threshold
      isPulling.value = false
      pullDistance.value = threshold
      isRefreshing.value = true
      try {
        await options.onRefresh()
      }
      catch (error) {
        logger.warn('下拉刷新回调执行失败:', error)
      }
      finally {
        isRefreshing.value = false
        reset()
      }
      return
    }
    reset()
  }

  watch(() => toValue(options.enabled ?? true), (enabled) => {
    if (!enabled)
      reset()
  }, { flush: 'sync' })
  watch(target, reset, { flush: 'sync' })
  onScopeDispose(reset)

  useEventListener(target, 'touchstart', onTouchStart)
  useEventListener(target, 'touchmove', onTouchMove, { passive: false })
  useEventListener(target, 'touchend', onTouchEnd)
  useEventListener(target, 'touchcancel', () => {
    if (!isRefreshing.value)
      reset()
  })

  return {
    isPulling,
    isRefreshing,
    pullDistance,
  }
}
