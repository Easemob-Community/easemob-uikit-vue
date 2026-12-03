// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DownloadBlockedConfig } from '../../../utils/download'
import ImageViewer from '../image-viewer.vue'

const mocks = vi.hoisted(() => ({ showToast: vi.fn() }))

vi.mock('../../../composables/use-toast', () => ({
  useToast: () => ({ show: mocks.showToast }),
}))

vi.mock('../../download-guide/download-guide-dialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { show: { type: Boolean, default: false } },
      setup(props) {
        return () => h('div', { class: 'download-guide-dialog-stub' }, props.show ? '请在浏览器中下载' : '')
      },
    }),
  }
})

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  mocks.showToast.mockClear()
})

describe('imageViewer', () => {
  it('提供可访问的关闭按钮，点击后同步关闭状态', async () => {
    const show = ref(true)
    const close = vi.fn()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(ImageViewer, {
        'show': show.value,
        'onUpdate:show': (value: boolean) => show.value = value,
        'onClose': close,
        'srcs': ['/image.jpg'],
      }),
    })
    app.mount(host)
    await nextTick()

    const button = document.body.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')
    expect(button).not.toBeNull()

    button!.click()
    await nextTick()

    expect(show.value).toBe(false)
    expect(close).toHaveBeenCalledOnce()
    expect(document.body.querySelector('.image-viewer')).toBeNull()
  })

  it('关闭按钮颜色与圆角使用主题 token', async () => {
    const source = await readFile(resolve(__dirname, '../image-viewer.vue'), 'utf8')

    expect(source).toContain('border-radius: var(--uikit-image-viewer-control-radius);')
    expect(source).toContain('background-color: var(--uikit-image-viewer-control-bg);')
    expect(source).toContain('background-color: var(--uikit-image-viewer-control-bg-hover);')
  })

  it('h5 预览层跟随可视视口并约束图片高度', async () => {
    const source = await readFile(resolve(__dirname, '../image-viewer.vue'), 'utf8')

    expect(source).toContain('top: var(--uikit-viewport-offset-top, 0px);')
    expect(source).toContain('height: var(--uikit-visible-height, 100dvh);')
    expect(source).toContain('max-height: 90%;')
  })

  it('预览层挂载到 body，脱离宿主裁剪与层叠上下文', async () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(ImageViewer, {
        show: true,
        srcs: ['/image.jpg'],
      }),
    })
    app.mount(host)
    await nextTick()

    const viewer = document.body.querySelector('.image-viewer')
    expect(viewer?.parentElement).toBe(document.body)
    expect(host.querySelector('.image-viewer')).toBeNull()
    expect(viewer?.querySelector('.image-viewer__toolbar')).not.toBeNull()
  })

  it('teleport 后仍响应 Provider 的可视视口高度与偏移', async () => {
    const { CORE_UIKIT_CONTEXT_KEY } = await import('../../../composables/use-uikit')
    const visibleHeight = ref(500)
    const viewportOffsetTop = ref(24)
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(ImageViewer, {
        show: true,
        srcs: ['/image.jpg'],
      }),
    })
    app.provide(CORE_UIKIT_CONTEXT_KEY, {
      h5: {
        viewport: { width: ref(393), height: ref(852) },
        visibleHeight,
        viewportOffsetTop,
        isMobile: ref(true),
        keyboardHeight: ref(0),
        isKeyboardOpen: ref(false),
        safeAreaInsets: ref({ top: 0, right: 0, bottom: 0, left: 0 }),
      },
    } as unknown as import('../../../composables/use-uikit').CoreUIKitContext)
    app.mount(host)
    await nextTick()

    const viewer = document.body.querySelector<HTMLElement>('.image-viewer')!
    expect(viewer.style.getPropertyValue('--uikit-visible-height')).toBe('500px')
    expect(viewer.style.getPropertyValue('--uikit-viewport-offset-top')).toBe('24px')

    visibleHeight.value = 420
    viewportOffsetTop.value = 12
    await nextTick()
    expect(viewer.style.getPropertyValue('--uikit-visible-height')).toBe('420px')
    expect(viewer.style.getPropertyValue('--uikit-viewport-offset-top')).toBe('12px')
  })

  it('provider 外打开预览不警告缺少上下文', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    host = document.createElement('div')
    document.body.appendChild(host)
    try {
      app = createApp({
        render: () => h(ImageViewer, {
          show: true,
          srcs: ['/image.jpg'],
        }),
      })
      app.mount(host)
      await nextTick()

      expect(warn).not.toHaveBeenCalled()
    }
    finally {
      warn.mockRestore()
    }
  })

  async function mountDownloadViewer(downloadBlocked?: DownloadBlockedConfig, ua = 'Android AppWebView') {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(window, 'open').mockImplementation(() => null)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () => h(ImageViewer, {
        show: true,
        srcs: ['https://example.com/photo.png'],
        downloadBlocked,
      }),
    })
    app.mount(host)
    await nextTick()

    document.body.querySelector<HTMLButtonElement>('button[title="下载"]')!.click()
  }

  it.each([
    ['Android AppWebView', 'isAndroid'],
    ['iPhone AppWebView', 'isIOS'],
  ] as const)('app WebView 原生保存先于并替代浏览器下载：%s', async (ua, environmentKey) => {
    const saveFile = vi.fn(async (_payload: { url: string, filename: string }) => {})
    const handler = vi.fn(async ({ url, filename }: { url: string, filename: string }) => {
      await saveFile({ url, filename })
      return true
    })

    await mountDownloadViewer({ handler }, ua)
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce())

    expect(saveFile).toHaveBeenCalledWith({
      url: 'https://example.com/photo.png',
      filename: 'photo.png',
    })
    expect(handler.mock.calls[0][0]).toMatchObject({ env: { [environmentKey]: true } })
    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled()
  })

  it('handler 返回 false 时按环境和 mode 展示内置提示', async () => {
    const handler = vi.fn(async () => false)

    await mountDownloadViewer({ handler, environments: ['android'], mode: 'toast' })
    await vi.waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('请在浏览器中打开以下载文件', 'warning'))

    expect(handler).toHaveBeenCalledOnce()
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.showToast).toHaveBeenCalledOnce()
  })

  it('handler 失败时提示且不自动回落浏览器下载', async () => {
    const handler = vi.fn(async () => {
      throw new Error('native save failed')
    })

    await mountDownloadViewer({ handler, environments: [] })
    await vi.waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('下载失败', 'error'))

    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
  })

  it('未配置时默认微信展示 guide', async () => {
    await mountDownloadViewer(undefined, 'MicroMessenger')

    await vi.waitFor(() => expect(document.body.textContent).toContain('请在浏览器中下载'))
    expect(fetch).not.toHaveBeenCalled()
  })
})
