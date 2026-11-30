import { setLogCollector } from '@easemob-community/uikit-core'
import type { LogLevel } from '@easemob-community/uikit-core'
import { afterEach, describe, expect, it } from 'vitest'
import { buildVirtualOffsets, findVirtualRange, pruneHeightCache } from './virtual-list.utils'

afterEach(() => {
  setLogCollector(null)
})

describe('buildVirtualOffsets', () => {
  it('空列表只保留首尾 padding', () => {
    expect(buildVirtualOffsets([], new Map(), { estimateHeight: 60, gap: 12, padding: 16 }))
      .toEqual({ offsets: [16], totalHeight: 32 })
    expect(findVirtualRange({ offsets: [16], totalHeight: 32, scrollTop: 0, viewportHeight: 400, buffer: 5 }))
      .toEqual({ start: 0, end: 0, paddingTop: 16, paddingBottom: 16 })
  })

  it('单项不追加 gap，首尾 padding 各计算一次', () => {
    const geometry = buildVirtualOffsets(['a'], new Map([['a', 80]]), { estimateHeight: 60, gap: 12, padding: 16 })

    expect(geometry).toEqual({ offsets: [16, 96], totalHeight: 112 })
    expect(findVirtualRange({ ...geometry, scrollTop: 0, viewportHeight: 400, buffer: 0 }))
      .toEqual({ start: 0, end: 1, paddingTop: 16, paddingBottom: 16 })
  })

  it('多项只在相邻项之间计算一次 gap', () => {
    const geometry = buildVirtualOffsets(
      ['a', 'b', 'c'],
      new Map([['a', 80], ['b', 100], ['c', 60]]),
      { estimateHeight: 60, gap: 12, padding: 16 },
    )

    expect(geometry).toEqual({ offsets: [16, 108, 220, 280], totalHeight: 296 })
  })

  it('支持未测估算高度与已测高度混合', () => {
    const geometry = buildVirtualOffsets(
      ['a', 'b', 'c'],
      new Map([['b', 100]]),
      { estimateHeight: 60, gap: 10, padding: 8 },
    )

    expect(geometry).toEqual({ offsets: [8, 78, 188, 248], totalHeight: 256 })
  })

  it('几何计算本身不输出重复 key 告警', () => {
    const levels: LogLevel[] = []
    setLogCollector(entry => levels.push(entry.level))

    buildVirtualOffsets(['a', 'a'], new Map(), { estimateHeight: 60, gap: 12, padding: 16 })
    buildVirtualOffsets(['a', 'a'], new Map([['a', 80]]), { estimateHeight: 60, gap: 12, padding: 16 })

    expect(levels).toEqual([])
  })
})

describe('pruneHeightCache', () => {
  it('移除已经不在当前 items 中的 key', () => {
    const cache = new Map([['a', 80], ['b', 100], ['c', 60]])

    pruneHeightCache(cache, new Set(['b']))

    expect([...cache.entries()]).toEqual([['b', 100]])
  })
})

describe('findVirtualRange', () => {
  const geometry = buildVirtualOffsets(
    ['a', 'b', 'c'],
    new Map([['a', 80], ['b', 100], ['c', 60]]),
    { estimateHeight: 60, gap: 12, padding: 16 },
  )

  it('首屏不足一屏时返回全部项目', () => {
    expect(findVirtualRange({ ...geometry, scrollTop: 0, viewportHeight: 400, buffer: 0 }))
      .toEqual({ start: 0, end: 3, paddingTop: 16, paddingBottom: 16 })
  })

  it('底部范围包含与视口相交的项目', () => {
    expect(findVirtualRange({ ...geometry, scrollTop: 196, viewportHeight: 100, buffer: 0 }))
      .toEqual({ start: 1, end: 3, paddingTop: 108, paddingBottom: 16 })
  })

  it('scrollTop 超出总高时钳制到最后一项', () => {
    expect(findVirtualRange({ ...geometry, scrollTop: 1000, viewportHeight: 100, buffer: 0 }))
      .toEqual({ start: 2, end: 3, paddingTop: 220, paddingBottom: 16 })
  })

  it('start 包含、end 排他，并向两侧扩展 buffer', () => {
    expect(findVirtualRange({ ...geometry, scrollTop: 108, viewportHeight: 60, buffer: 1 }))
      .toEqual({ start: 0, end: 3, paddingTop: 16, paddingBottom: 16 })
  })

  it('任意范围的占位和渲染区高度之和等于总高度', () => {
    for (const scrollTop of [0, 50, 108, 196, 500]) {
      const range = findVirtualRange({ ...geometry, scrollTop, viewportHeight: 100, buffer: 1 })
      const renderedHeight = geometry.offsets[range.end]! - geometry.offsets[range.start]!
      expect(range.paddingTop + renderedHeight + range.paddingBottom).toBe(geometry.totalHeight)
    }
  })
})
