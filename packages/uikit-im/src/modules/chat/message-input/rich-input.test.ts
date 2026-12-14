// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { CORE_UIKIT_CONTEXT_KEY } from '@easemob-community/uikit-core'
import type { CoreUIKitContext } from '@easemob-community/uikit-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RichInput from './rich-input.vue'

vi.mock('./attachment-draft', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./attachment-draft')>()
  return { ...actual, readVideoMetadata: vi.fn(async () => ({ duration: 1 })) }
})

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

function pasteFiles(files: File[]) {
  const editor = host!.querySelector<HTMLElement>('[contenteditable="true"]')
  expect(editor, host!.innerHTML).not.toBeNull()
  const paste = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(paste, 'clipboardData', {
    value: {
      items: files.map(file => ({ kind: 'file', type: file.type, getAsFile: () => file })),
      getData: () => '',
    },
  })
  editor!.dispatchEvent(paste)
}

describe('rich input send draft URL lifecycle', () => {
  it('发送清空保留内联图片和附件 URL，恢复后普通清空仍可回收', async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    const createObjectURL = vi.fn((file: File) => `blob:${file.name}`)
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
    const inputRef = ref<InstanceType<typeof RichInput>>()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(RichInput, {
        ref: inputRef,
        config: { autoFocus: false },
        enableMultiBody: true,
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
    await new Promise(resolve => setTimeout(resolve, 0))
    await nextTick()

    pasteFiles([
      new File(['video'], 'rich-video.mp4', { type: ['video', 'mp4'].join('/') }),
      new File(['image'], 'rich-photo.png', { type: 'image/png' }),
    ])
    await nextTick()
    const snapshot = inputRef.value!.getDraftSnapshot()!
    expect(snapshot?.inlineImageFiles.size).toBe(1)
    expect(snapshot?.attachments.map(item => item.previewUrl)).toEqual(['blob:rich-video.mp4'])

    inputRef.value!.clearDraft({ preservePreviewUrls: true })

    expect(revokeObjectURL).not.toHaveBeenCalled()
    inputRef.value!.restoreDraftSnapshot(snapshot)
    await nextTick()
    expect(inputRef.value!.hasPreviewUrl('blob:rich-photo.png')).toBe(true)
    expect(inputRef.value!.getDraftSnapshot()?.attachments.map(item => item.previewUrl)).toEqual(['blob:rich-video.mp4'])
    expect(inputRef.value!.hasPreviewUrl('blob:rich-video.mp4')).toBe(true)

    inputRef.value!.clearDraft()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:rich-photo.png')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:rich-video.mp4')
  })
})
