// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import type { Component } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INJECTION_KEY } from '@easemob-community/uikit-core'
import type { DownloadBlockedConfig, DownloadBlockedContext, UiMessage } from '@easemob-community/uikit-core'
import { downloadGuideState } from '../download-guide/download-guide-state'
import FileMessage from './file-message.vue'
import VideoMessage from './video-message.vue'
import ImageMessage from './image-message.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

function makeMessage(type: string, body: Record<string, unknown>): UiMessage {
  return {
    msgServerId: 'message-1',
    msgLocalId: 'local-1',
    from: 'alice',
    to: 'group-1',
    conversationId: 'group-1',
    conversationType: 'groupChat',
    type,
    timestamp: 1,
    body,
    isSelf: false,
    status: 'sent',
  } as unknown as UiMessage
}

function mountMessage(
  component: Component,
  message: UiMessage,
  config: DownloadBlockedConfig,
  ua: string,
) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({ render: () => h(component, { message }) })
  app.use(createPinia())
  app.provide(INJECTION_KEY.DOWNLOAD_BLOCKED, ref(config))
  app.mount(host)
}

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  document.body.innerHTML = ''
  downloadGuideState.visible = false
  downloadGuideState.url = ''
  downloadGuideState.filename = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('PC 图片预览下载', () => {
  it.each([
    [{ filename: '企业微信截图.v2.png', filetype: 'application/octet-stream' }, '企业微信截图.v2.png'],
    [{ filename: '截图', filetype: 'image/png' }, '截图.png'],
    [{ filetype: 'image/webp' }, 'image.webp'],
  ])('资源 URL 无后缀时仍保存为 %j 对应的文件名 %s', async (metadata, expectedFilename) => {
    const url = 'https://example.com/chatfiles/resource-id?size=large'
    const fetchImage = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['image'], { type: 'application/octet-stream' }),
    })
    vi.stubGlobal('fetch', fetchImage)
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => 'blob:download-image')
      static revokeObjectURL = vi.fn()
    })
    const saveFile = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saveFile(this.href, this.download)
    })
    mountMessage(ImageMessage, makeMessage('img', {
      localUrl: '',
      bigImageUrl: url,
      originalImageUrl: 'https://example.com/chatfiles/resource-id',
      ...metadata,
    }), {}, 'Chrome')

    host!.querySelector<HTMLElement>('.image-message__container')!.click()
    await nextTick()
    document.body.querySelector<HTMLButtonElement>('button[title="下载"]')!.click()

    await vi.waitFor(() => expect(saveFile).toHaveBeenCalledWith('blob:download-image', expectedFilename))
    expect(fetchImage).toHaveBeenCalledWith(url, { mode: 'cors' })
  })
})

describe('message downloadBlocked native takeover', () => {
  it.each([
    ['Android AppWebView', 'isAndroid'],
    ['iPhone AppWebView', 'isIOS'],
  ] as const)('文件消息在 %s 调用原生保存', async (ua, environmentKey) => {
    const saveFile = vi.fn(async (_payload: { url: string, filename: string }) => {})
    const handler = vi.fn(async ({ url, filename }: DownloadBlockedContext) => {
      await saveFile({ url, filename })
      return true
    })
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(window, 'open').mockImplementation(() => null)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    mountMessage(FileMessage, makeMessage('file', {
      url: 'https://example.com/report.pdf',
      filename: 'report.pdf',
    }), { handler }, ua)

    host!.querySelector<HTMLElement>('.file-message')!.click()
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce())

    expect(saveFile).toHaveBeenCalledWith({ url: 'https://example.com/report.pdf', filename: 'report.pdf' })
    expect(handler.mock.calls[0][0].env[environmentKey]).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled()
  })

  it.each([
    ['Android AppWebView', 'isAndroid'],
    ['iPhone AppWebView', 'isIOS'],
  ] as const)('视频消息在 %s 调用原生保存', async (ua, environmentKey) => {
    const saveFile = vi.fn(async (_payload: { url: string, filename: string }) => {})
    const handler = vi.fn(async ({ url, filename }: DownloadBlockedContext) => {
      await saveFile({ url, filename })
      return true
    })
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(window, 'open').mockImplementation(() => null)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    mountMessage(VideoMessage, makeMessage('video', {
      url: 'https://example.com/movie.mp4',
      filename: 'movie.mp4',
    }), { handler }, ua)

    host!.querySelector<HTMLElement>('.video-message__container')!.click()
    await nextTick()
    document.body.querySelector<HTMLButtonElement>('.video-message__download-btn')!.click()
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce())

    expect(saveFile).toHaveBeenCalledWith({ url: 'https://example.com/movie.mp4', filename: 'movie.mp4' })
    expect(handler.mock.calls[0][0].env[environmentKey]).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
  })

  it.each([
    ['Android AppWebView', 'isAndroid'],
    ['iPhone AppWebView', 'isIOS'],
  ] as const)('图片消息在 %s 调用原生保存', async (ua, environmentKey) => {
    const saveFile = vi.fn(async (_payload: { url: string, filename: string }) => {})
    const handler = vi.fn(async ({ url, filename }: DownloadBlockedContext) => {
      await saveFile({ url, filename })
      return true
    })
    vi.stubGlobal('fetch', vi.fn())
    vi.spyOn(window, 'open').mockImplementation(() => null)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    mountMessage(ImageMessage, makeMessage('img', {
      bigImageUrl: 'https://example.com/photo.png',
      originalImageUrl: 'https://example.com/photo.png',
      thumbnailUrl: 'https://example.com/photo.png',
      width: 100,
      height: 100,
    }), { handler }, ua)

    host!.querySelector<HTMLElement>('.image-message__container')!.click()
    await nextTick()
    await vi.waitFor(() => expect(document.body.querySelector('button[title="下载"]')).not.toBeNull())
    document.body.querySelector<HTMLButtonElement>('button[title="下载"]')!.click()
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce())

    expect(saveFile).toHaveBeenCalledWith({ url: 'https://example.com/photo.png', filename: 'photo.png' })
    expect(handler.mock.calls[0][0].env[environmentKey]).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
  })

  it('微信中返回 false 只打开一次 guide 且不重复调用 handler', async () => {
    const handler = vi.fn(async () => false)
    vi.stubGlobal('fetch', vi.fn())
    mountMessage(FileMessage, makeMessage('file', {
      url: 'https://example.com/report.pdf',
      filename: 'report.pdf',
    }), { handler }, 'MicroMessenger wxwork')

    host!.querySelector<HTMLElement>('.file-message')!.click()
    await vi.waitFor(() => expect(downloadGuideState.visible).toBe(true))

    expect(handler).toHaveBeenCalledOnce()
    expect(downloadGuideState.url).toBe('https://example.com/report.pdf')
    expect(fetch).not.toHaveBeenCalled()
  })
})
