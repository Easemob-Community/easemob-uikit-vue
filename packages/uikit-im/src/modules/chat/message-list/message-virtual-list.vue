<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { createLogger } from '@easemob-community/uikit-core'
import { buildVirtualOffsets, findVirtualRange, pruneHeightCache } from './virtual-list.utils'

export interface MessageVirtualListProps<T> {
  /** 数据列表 */
  items: T[]
  /** 每项预估高度（px），默认 60 */
  estimateHeight?: number
  /** 上下缓冲区数量，默认 5 */
  buffer?: number
  /** 列表唯一标识字段 */
  keyField?: keyof T
  /** 消息项之间的间距（px），默认 12 */
  gap?: number
  /** 列表内边距（px），默认 16 */
  padding?: number
}

const props = withDefaults(defineProps<MessageVirtualListProps<any>>(), {
  estimateHeight: 60,
  buffer: 5,
  keyField: 'id' as any,
  gap: 12,
  padding: 16,
})

const emit = defineEmits<{
  (e: 'scroll', event: Event): void
  (e: 'reach-top'): void
  (e: 'reach-bottom'): void
}>()

const logger = createLogger('UIKit:MessageVirtualList')
const listRef = ref<HTMLElement>()
const scrollTop = ref(0)
const viewportHeight = ref(0)
const arrivedState = ref({ top: true, bottom: false })
let anchorCandidates: Array<{ key: string, offset: number }> = []
let anchorActive = false
let programmaticScrollTop: number | null = null

function releaseAnchor() {
  anchorActive = false
  anchorCandidates = []
}

const heightByKey = new Map<string, number>()
const heightVersion = ref(0)
const keys = computed(() => props.items.map(item => String(item[props.keyField])))
const geometry = computed(() => {
  void heightVersion.value
  return buildVirtualOffsets(keys.value, heightByKey, {
    estimateHeight: props.estimateHeight,
    gap: props.gap,
    padding: props.padding,
  })
})
const virtualState = computed(() => findVirtualRange({
  ...geometry.value,
  scrollTop: scrollTop.value,
  viewportHeight: viewportHeight.value,
  buffer: props.buffer,
}))
const visibleItems = computed(() => {
  const { start, end } = virtualState.value
  return props.items.slice(start, end).map((item, index) => ({
    item,
    index: start + index,
  }))
})
const paddingTop = computed(() => virtualState.value.paddingTop)
const paddingBottom = computed(() => virtualState.value.paddingBottom)

function syncFromDom() {
  const el = listRef.value
  if (!el)
    return
  scrollTop.value = el.scrollTop
  viewportHeight.value = el.clientHeight
  const top = el.scrollTop <= 2
  const bottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
  if (top !== arrivedState.value.top || bottom !== arrivedState.value.bottom)
    arrivedState.value = { top, bottom }
}

function writeScrollTop(el: HTMLElement, value: number) {
  el.scrollTop = value
  syncFromDom()
  programmaticScrollTop = el.scrollTop
}

function onScroll(event: Event) {
  syncFromDom()
  const el = listRef.value
  if (anchorActive && el && (programmaticScrollTop === null || Math.abs(el.scrollTop - programmaticScrollTop) > 1))
    releaseAnchor()
  programmaticScrollTop = null
  emit('scroll', event)
}

watch(() => arrivedState.value.top, (isTop) => {
  if (isTop)
    emit('reach-top')
})
watch(() => arrivedState.value.bottom, (isBottom) => {
  if (isBottom)
    emit('reach-bottom')
})

type FrameTask = 'measure' | 'viewport' | 'bottom' | 'index' | 'preserve'
const frameTasks = new Set<FrameTask>()
let frameId: number | null = null
let destroyed = false
let pendingIntent: 'bottom' | 'index' | 'preserve' | null = null
let pendingBottom = false
let pendingIndex: number | null = null
let pendingPreserve: { scrollTop: number, scrollHeight: number } | null = null

function isAtBottomOrPending() {
  return pendingIntent ? pendingIntent === 'bottom' : arrivedState.value.bottom
}

function captureAnchor(items: any[]): boolean {
  if (!items.length)
    return false
  const oldFirstKey = String(items[0][props.keyField])
  const firstOldIndex = keys.value.indexOf(oldFirstKey)
  if (anchorActive && firstOldIndex === 0)
    releaseAnchor()
  if (anchorCandidates.length > 0 || firstOldIndex === 0)
    return false
  const oldKeys = items.map(item => String(item[props.keyField]))
  const oldGeometry = buildVirtualOffsets(oldKeys, heightByKey, {
    estimateHeight: props.estimateHeight,
    gap: props.gap,
    padding: props.padding,
  })
  const range = findVirtualRange({
    ...oldGeometry,
    scrollTop: scrollTop.value,
    viewportHeight: viewportHeight.value,
    buffer: 0,
  })
  const candidateEnd = Math.min(range.end, range.start + 3)
  for (let index = range.start; index < candidateEnd; index++) {
    anchorCandidates.push({
      key: oldKeys[index]!,
      offset: scrollTop.value - oldGeometry.offsets[index]!,
    })
  }
  return anchorCandidates.length > 0
}

function scheduleFrame(task: FrameTask) {
  if (destroyed)
    return
  frameTasks.add(task)
  if (frameId !== null)
    return
  frameId = requestAnimationFrame(() => {
    frameId = null
    if (destroyed)
      return
    const tasks = [...frameTasks]
    frameTasks.clear()
    for (const task of tasks)
      runFrameTask(task)
  })
}

let rowObserver: ResizeObserver | null = null
let viewportObserver: ResizeObserver | null = null
const observedRows = new Set<HTMLElement>()
const pendingMeasureKeys = new Set<string>()

function warnDuplicateKeys() {
  if (import.meta.env.DEV && new Set(keys.value).size !== keys.value.length)
    logger.warn('检测到重复 key，虚拟列表行高和滚动锚点可能失效', { keys: keys.value })
}

function syncRowObserver() {
  if (!rowObserver || !listRef.value)
    return
  const rows = new Set(listRef.value.querySelectorAll<HTMLElement>('[data-virtual-key]'))
  for (const row of observedRows) {
    if (!rows.has(row)) {
      rowObserver.unobserve(row)
      observedRows.delete(row)
    }
  }
  for (const row of rows) {
    if (!observedRows.has(row)) {
      rowObserver.observe(row)
      observedRows.add(row)
    }
  }
}

function restoreAnchor(): boolean {
  const el = listRef.value
  if (!el)
    return false
  for (const candidate of anchorCandidates) {
    const index = keys.value.indexOf(candidate.key)
    if (index >= 0) {
      writeScrollTop(el, geometry.value.offsets[index]! + candidate.offset)
      return true
    }
  }
  return false
}

function measureRows() {
  const shouldFollow = isAtBottomOrPending()
  let changed = false
  const rows = listRef.value?.querySelectorAll<HTMLElement>('[data-virtual-key]') || []
  for (const row of rows) {
    const key = row.dataset.virtualKey
    const index = Number(row.dataset.virtualIndex)
    if (!key || !Number.isInteger(index))
      continue
    const gap = index < props.items.length - 1 ? props.gap : 0
    const previous = heightByKey.get(key)
    if (previous !== undefined && rowObserver && !pendingMeasureKeys.has(key))
      continue
    pendingMeasureKeys.delete(key)
    const height = row.getBoundingClientRect().height - gap
    if (previous === undefined || Math.abs(previous - height) > 0.5) {
      heightByKey.set(key, height)
      changed = true
    }
  }
  if (changed)
    heightVersion.value += 1
  if (pendingIntent)
    return
  if (anchorActive && restoreAnchor()) {
    syncFromDom()
    return
  }
  if (shouldFollow)
    scrollToBottom()
}

function measureViewport() {
  const shouldFollow = isAtBottomOrPending()
  syncFromDom()
  if (shouldFollow)
    scrollToBottom()
}

function runFrameTask(task: FrameTask) {
  const el = listRef.value
  if (!el)
    return
  if (task === 'measure') {
    measureRows()
    return
  }
  if (task === 'viewport') {
    measureViewport()
    return
  }
  if (task === 'bottom') {
    if (pendingIntent !== 'bottom' || !pendingBottom)
      return
    pendingIntent = null
    pendingBottom = false
    writeScrollTop(el, el.scrollHeight)
    return
  }
  if (task === 'index') {
    if (pendingIntent !== 'index' || pendingIndex === null)
      return
    pendingIntent = null
    const index = pendingIndex
    pendingIndex = null
    const target = geometry.value.offsets[index]
    if (target !== undefined)
      writeScrollTop(el, target)
    return
  }
  if (pendingIntent === 'preserve' && pendingPreserve) {
    const previous = pendingPreserve
    pendingIntent = null
    pendingPreserve = null
    const restored = restoreAnchor()
    anchorActive = restored
    if (!restored) {
      writeScrollTop(el, previous.scrollTop + (el.scrollHeight - previous.scrollHeight))
      anchorCandidates = []
    }
    syncFromDom()
  }
}

function scrollToBottom() {
  if (destroyed)
    return
  releaseAnchor()
  pendingIntent = 'bottom'
  pendingBottom = true
  pendingIndex = null
  pendingPreserve = null
  nextTick(() => {
    if (pendingIntent === 'bottom' && pendingBottom)
      scheduleFrame('bottom')
  })
}

function scrollToIndex(index: number) {
  if (destroyed)
    return
  releaseAnchor()
  pendingIntent = 'index'
  pendingIndex = Math.max(0, Math.min(index, props.items.length - 1))
  pendingBottom = false
  pendingPreserve = null
  nextTick(() => {
    if (pendingIntent === 'index' && pendingIndex !== null)
      scheduleFrame('index')
  })
}

function preserveScrollPosition(prevScrollTop: number, prevScrollHeight: number) {
  if (pendingIntent === 'bottom' || pendingIntent === 'index')
    return
  pendingIntent = 'preserve'
  pendingPreserve = { scrollTop: prevScrollTop, scrollHeight: prevScrollHeight }
  pendingBottom = false
  pendingIndex = null
  nextTick(() => {
    if (pendingIntent === 'preserve' && pendingPreserve)
      scheduleFrame('preserve')
  })
}

function cancelPendingBottom() {
  if (pendingIntent === 'bottom')
    pendingIntent = null
  pendingBottom = false
  releaseAnchor()
  frameTasks.delete('bottom')
}

watch(() => props.items, (_, oldItems) => {
  const newKeys = new Set(keys.value)
  const disjoint = oldItems.length > 0
    && !oldItems.some(item => newKeys.has(String(item[props.keyField])))
  if (!oldItems.length || disjoint)
    releaseAnchor()
  const firstOldIndex = oldItems.length ? keys.value.indexOf(String(oldItems[0][props.keyField])) : 0
  const shouldAnchorTrim = firstOldIndex < 0 && !pendingIntent && !isAtBottomOrPending()
  const shouldCapture = oldItems.length > 0 && !disjoint
    && (firstOldIndex >= 0 || shouldAnchorTrim)
  const captured = shouldCapture ? captureAnchor(oldItems) : false
  if (captured && shouldAnchorTrim)
    anchorActive = true
  pendingMeasureKeys.clear()
  pruneHeightCache(heightByKey, newKeys)
  warnDuplicateKeys()
  heightVersion.value += 1
  nextTick(() => {
    if (destroyed)
      return
    syncFromDom()
    syncRowObserver()
    scheduleFrame('measure')
  })
}, { flush: 'sync' })

watch(visibleItems, () => {
  nextTick(() => {
    if (destroyed)
      return
    syncRowObserver()
    scheduleFrame('measure')
  })
}, { flush: 'post' })

onMounted(() => {
  const el = listRef.value
  if (!el)
    return
  syncFromDom()
  warnDuplicateKeys()
  el.addEventListener('wheel', cancelPendingBottom, { passive: true })
  el.addEventListener('touchmove', cancelPendingBottom, { passive: true })
  if (typeof ResizeObserver !== 'undefined') {
    rowObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const key = (entry.target as HTMLElement).dataset.virtualKey
        if (key)
          pendingMeasureKeys.add(key)
      }
      scheduleFrame('measure')
    })
    viewportObserver = new ResizeObserver(() => scheduleFrame('viewport'))
    viewportObserver.observe(el)
    syncRowObserver()
  }
  scheduleFrame('measure')
})

onUnmounted(() => {
  destroyed = true
  pendingIntent = null
  pendingBottom = false
  pendingIndex = null
  pendingPreserve = null
  anchorActive = false
  anchorCandidates = []
  frameTasks.clear()
  if (frameId !== null)
    cancelAnimationFrame(frameId)
  frameId = null
  rowObserver?.disconnect()
  viewportObserver?.disconnect()
  rowObserver = null
  viewportObserver = null
  observedRows.clear()
  pendingMeasureKeys.clear()
  listRef.value?.removeEventListener('wheel', cancelPendingBottom)
  listRef.value?.removeEventListener('touchmove', cancelPendingBottom)
})

defineExpose({
  scrollToBottom,
  scrollToIndex,
  preserveScrollPosition,
  listRef,
})
</script>

<template>
  <div
    ref="listRef"
    class="message-virtual-list"
    :style="{ '--vl-gap': `${props.gap}px`, paddingInline: `${props.padding}px` }"
    @scroll="onScroll"
  >
    <div class="message-virtual-list__spacer" :style="{ paddingTop: `${paddingTop}px`, paddingBottom: `${paddingBottom}px` }">
      <div
        v-for="{ item, index } in visibleItems"
        :key="String(item[keyField])"
        :data-virtual-index="index"
        :data-virtual-key="String(item[keyField])"
        class="message-virtual-list__item"
        :class="{ 'message-virtual-list__item--last': index === items.length - 1 }"
      >
        <slot :item="item" :index="index" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.message-virtual-list {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  overflow-anchor: none;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}

.message-virtual-list__spacer {
  display: flex;
  flex-direction: column;
}

.message-virtual-list__item {
  flex-shrink: 0;
  padding-bottom: var(--vl-gap, 12px);
}

.message-virtual-list__item--last {
  padding-bottom: 0;
}
</style>
