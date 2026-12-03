// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DownloadEnvironment } from './download'
import { downloadFile } from './download'

function makeEnv(overrides: Partial<DownloadEnvironment> = {}): DownloadEnvironment {
  return {
    isWechat: false,
    isWeCom: false,
    isIOS: false,
    isAndroid: false,
    isPC: true,
    isMobile: false,
    ...overrides,
  }
}

const options = {
  url: 'https://example.com/report.pdf',
  filename: 'report.pdf',
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    blob: async () => new Blob(['file']),
  }))
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.spyOn(window, 'open').mockImplementation(() => null)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('downloadFile blocked environments', () => {
  it('缺省仅拦截微信并保留旧错误名', async () => {
    const onError = vi.fn()
    const env = makeEnv({ isWechat: true })

    await expect(downloadFile({ ...options, env, onError })).rejects.toMatchObject({
      name: 'WechatNotSupported',
      env,
    })
    expect(onError).toHaveBeenCalledOnce()
    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
  })

  it.each([
    ['wecom', makeEnv({ isWeCom: true })],
    ['ios', makeEnv({ isIOS: true, isPC: false, isMobile: true })],
    ['android', makeEnv({ isAndroid: true, isPC: false, isMobile: true })],
    ['mobile', makeEnv({ isAndroid: true, isPC: false, isMobile: true })],
  ] as const)('数组环境 %s 在浏览器下载前拦截', async (environment, env) => {
    await expect(downloadFile({
      ...options,
      env,
      blockedEnvironments: [environment],
    })).rejects.toMatchObject({ name: 'WechatNotSupported' })

    expect(fetch).not.toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled()
  })

  it('空数组不主动拦截微信', async () => {
    const onSuccess = vi.fn()
    const env = makeEnv({ isWechat: true })

    await downloadFile({ ...options, env, blockedEnvironments: [], onSuccess })

    expect(fetch).toHaveBeenCalledWith(options.url, { mode: 'cors' })
    expect(onSuccess).toHaveBeenCalledOnce()
  })

  it('自定义 matcher 可拦截 App WebView 环境', async () => {
    const env = makeEnv({ isAndroid: true, isPC: false, isMobile: true })
    const matcher = vi.fn((current: DownloadEnvironment) => current.isMobile)

    await expect(downloadFile({
      ...options,
      env,
      blockedEnvironments: matcher,
    })).rejects.toMatchObject({ name: 'WechatNotSupported' })

    expect(matcher).toHaveBeenCalledWith(env)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('未命中自定义环境时继续 iOS 预览', async () => {
    const onSuccess = vi.fn()
    const env = makeEnv({ isIOS: true, isPC: false, isMobile: true })

    await downloadFile({
      ...options,
      env,
      blockedEnvironments: ['android'],
      onSuccess,
    })

    expect(window.open).toHaveBeenCalledWith(options.url, '_blank')
    expect(fetch).not.toHaveBeenCalled()
    expect(onSuccess).toHaveBeenCalledOnce()
  })
})
