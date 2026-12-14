// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { CORE_UIKIT_CONTEXT_KEY } from '@easemob-community/uikit-core'
import type { CoreUIKitContext } from '@easemob-community/uikit-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SimpleInput from './simple-input.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (URL as any).createObjectURL
  delete (URL as any).revokeObjectURL
})

function mountInput(config: { autoGrow?: boolean, maxHeight?: number } = {}, props: Record<string, unknown> = {}) {
  const inputRef = ref<InstanceType<typeof SimpleInput>>()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(SimpleInput, {
      ref: inputRef,
      config: { autoFocus: false, ...config },
      ...props,
    }),
  })
  app.use(createPinia())
  app.provide(CORE_UIKIT_CONTEXT_KEY, {
    h5: {
      viewport: { width: ref(1024), height: ref(768) },
      visibleHeight: ref(768),
      viewportOffsetTop: ref(0),
      isMobile: ref(false),
      keyboardHeight: ref(0),
      isKeyboardOpen: ref(false),
      safeAreaInsets: ref({ top: 0, right: 0, bottom: 0, left: 0 }),
    },
  } as unknown as CoreUIKitContext)
  app.mount(host)
  const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!
  const root = host.querySelector<HTMLElement>('.simple-input')!
  return { inputRef, root, textarea }
}

async function inputWithHeight(textarea: HTMLTextAreaElement, value: string, scrollHeight: number) {
  Object.defineProperty(textarea, 'scrollHeight', { configurable: true, value: scrollHeight })
  textarea.value = value
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
  await nextTick()
}

describe('simple input auto grow', () => {
  it('超过三行时按内容增高，整个输入根节点同步跟随', async () => {
    const { root, textarea } = mountInput({ autoGrow: true })

    await inputWithHeight(textarea, '第一行\n第二行\n第三行\n第四行', 120)

    expect(textarea.style.height).toBe('120px')
    expect(textarea.style.overflowY).toBe('hidden')
    expect(root.style.height).toBe('156px')
  })

  it('达到最大高度后停止增高并开启内部滚动', async () => {
    const { root, textarea } = mountInput({ autoGrow: true })

    await inputWithHeight(textarea, '超长文本', 220)

    expect(textarea.style.height).toBe('150px')
    expect(textarea.style.overflowY).toBe('auto')
    expect(root.style.height).toBe('186px')
  })

  it('清空内容后回缩到单行最小高度', async () => {
    const { inputRef, root, textarea } = mountInput({ autoGrow: true })
    await inputWithHeight(textarea, '超长文本', 220)
    Object.defineProperty(textarea, 'scrollHeight', { configurable: true, value: 0 })

    inputRef.value?.clearDraft()
    await nextTick()
    await nextTick()
    await nextTick()

    expect(textarea.style.height).toBe('24px')
    expect(textarea.style.flex).toBe('0 0 auto')
    expect(textarea.style.overflowY).toBe('hidden')
    expect(root.style.height).toBe('60px')
  })

  it('支持自定义最大高度并兜底非法配置', async () => {
    const custom = mountInput({ autoGrow: true, maxHeight: 100 })
    await inputWithHeight(custom.textarea, '自定义上限', 160)
    expect(custom.textarea.style.height).toBe('100px')

    custom.inputRef.value?.setText('')
    app?.unmount()
    host?.remove()
    app = undefined
    host = undefined

    const fallback = mountInput({ autoGrow: true, maxHeight: -1 })
    await inputWithHeight(fallback.textarea, '非法上限', 160)
    expect(fallback.textarea.style.height).toBe('150px')
  })

  it('关闭 autoGrow 时保留固定高度模式', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(108)
    const { root, textarea } = mountInput({ autoGrow: false })

    await inputWithHeight(textarea, '固定高度', 220)

    expect(textarea.style.height).toBe('')
    expect(textarea.style.overflowY).toBe('')
    expect(root.style.height).toBe('108px')
  })

  it('内容自动增高不会进入手动展开状态', async () => {
    const { inputRef, textarea } = mountInput({ autoGrow: true, maxHeight: 200 })

    await inputWithHeight(textarea, '长草稿', 240)

    expect(textarea.style.height).toBe('200px')
    expect(inputRef.value?.expanded).toBe(false)
  })

  it('拖拽或展开收起后恢复当前内容的自适应高度', async () => {
    const { inputRef, root, textarea } = mountInput({ autoGrow: true })
    await inputWithHeight(textarea, '多行内容', 120)

    inputRef.value?.toggleExpand()
    await nextTick()
    await nextTick()
    expect(root.style.height).toBe('194px')
    expect(textarea.style.height).toBe('')
    expect(textarea.style.flex).toBe('')
    expect(inputRef.value?.expanded).toBe(true)

    inputRef.value?.toggleExpand()
    await nextTick()
    await nextTick()
    expect(root.style.height).toBe('156px')
    expect(textarea.style.height).toBe('120px')
    expect(inputRef.value?.expanded).toBe(false)
  })

  it('输入区宽度变化导致重新换行时重新计算高度', async () => {
    let observerCallback: ResizeObserverCallback | undefined
    class ResizeObserverMock {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock)
    const { textarea } = mountInput({ autoGrow: true })
    await inputWithHeight(textarea, '初始内容', 120)

    Object.defineProperty(textarea, 'scrollHeight', { configurable: true, value: 180 })
    observerCallback?.([{ contentRect: { width: 320 } } as ResizeObserverEntry], {} as ResizeObserver)
    await nextTick()

    expect(textarea.style.height).toBe('150px')
  })
})

describe('simple input send draft URL lifecycle', () => {
  it('发送清空保留附件预览 URL，恢复后普通清空仍可回收', async () => {
    const createObjectURL = vi.fn(() => 'blob:simple-photo')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
    const { inputRef, root } = mountInput({}, { enableMultiBody: true })
    const file = new File(['image'], 'photo.png', { type: 'image/png' })
    const paste = new Event('paste', { bubbles: true })
    Object.defineProperty(paste, 'clipboardData', {
      value: {
        items: [{ kind: 'file', type: file.type, getAsFile: () => file }],
        getData: () => '',
      },
    })
    root.dispatchEvent(paste)
    await nextTick()
    const snapshot = inputRef.value!.getDraftSnapshot()!
    expect(snapshot.attachments).toHaveLength(1)

    inputRef.value!.clearDraft({ preservePreviewUrls: true })

    expect(revokeObjectURL).not.toHaveBeenCalled()
    inputRef.value!.restoreDraftSnapshot(snapshot)
    expect(inputRef.value!.hasPreviewUrl('blob:simple-photo')).toBe(true)

    inputRef.value!.clearDraft()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:simple-photo')
  })
})
