export interface VirtualGeometry {
  offsets: number[]
  totalHeight: number
}

export interface VirtualRange {
  start: number
  end: number
  paddingTop: number
  paddingBottom: number
}

export function pruneHeightCache(cache: Map<string, number>, keys: ReadonlySet<string>): void {
  for (const key of cache.keys()) {
    if (!keys.has(key))
      cache.delete(key)
  }
}

export function buildVirtualOffsets(
  keys: readonly string[],
  heightByKey: ReadonlyMap<string, number>,
  options: { estimateHeight: number, gap: number, padding: number },
): VirtualGeometry {
  const offsets = [options.padding]
  keys.forEach((key, index) => {
    const height = heightByKey.get(key) ?? options.estimateHeight
    const gap = index < keys.length - 1 ? options.gap : 0
    offsets.push(offsets[index]! + height + gap)
  })
  return {
    offsets,
    totalHeight: offsets[keys.length]! + options.padding,
  }
}

function upperBound(values: readonly number[], target: number): number {
  let low = 0
  let high = values.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (values[middle]! <= target)
      low = middle + 1
    else
      high = middle
  }
  return low
}

function lowerBound(values: readonly number[], target: number): number {
  let low = 0
  let high = values.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (values[middle]! < target)
      low = middle + 1
    else
      high = middle
  }
  return low
}

export function findVirtualRange(input: {
  offsets: readonly number[]
  totalHeight: number
  scrollTop: number
  viewportHeight: number
  buffer: number
}): VirtualRange {
  const itemCount = Math.max(0, input.offsets.length - 1)
  if (itemCount === 0) {
    return {
      start: 0,
      end: 0,
      paddingTop: input.offsets[0] ?? 0,
      paddingBottom: input.totalHeight - (input.offsets[0] ?? 0),
    }
  }

  const scrollTop = Math.min(Math.max(input.scrollTop, 0), input.totalHeight)
  const viewportHeight = Math.max(0, input.viewportHeight)
  const firstVisible = Math.min(itemCount - 1, Math.max(0, upperBound(input.offsets, scrollTop) - 1))
  const visibleBottom = Math.min(input.totalHeight, scrollTop + viewportHeight)
  const endVisible = Math.min(
    itemCount,
    Math.max(firstVisible + 1, lowerBound(input.offsets, visibleBottom)),
  )
  const start = Math.max(0, firstVisible - input.buffer)
  const end = Math.min(itemCount, endVisible + input.buffer)

  return {
    start,
    end,
    paddingTop: input.offsets[start]!,
    paddingBottom: input.totalHeight - input.offsets[end]!,
  }
}
