import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { DownloadBlockedConfig, DownloadBlockedContext } from '@easemob-community/uikit-core'
import { useDownloadBlocked } from './use-download-blocked'

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  openDownloadGuide: vi.fn(),
}))

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    useLocale: () => ({ t: (_key: string, fallback: string) => fallback }),
    useToast: () => ({ show: mocks.showToast }),
  }
})

vi.mock('./download-guide-state', () => ({
  openDownloadGuide: mocks.openDownloadGuide,
}))

const ctx: DownloadBlockedContext = {
  url: 'https://example.com/report.pdf',
  filename: 'report.pdf',
  env: {
    isWechat: false,
    isWeCom: false,
    isIOS: false,
    isAndroid: true,
    isPC: false,
    isMobile: true,
  },
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useDownloadBlocked', () => {
  it('未配置时继续默认链路并使用 core 默认环境', async () => {
    const { runDownloadHandler, getBlockedEnvironments } = useDownloadBlocked(ref<DownloadBlockedConfig>())

    await expect(runDownloadHandler(ctx)).resolves.toBe(false)
    expect(getBlockedEnvironments()).toBeUndefined()
  })

  it('同步或异步返回 true 时由业务接管', async () => {
    const syncHandler = vi.fn(() => true)
    const asyncHandler = vi.fn(async () => true)
    const sync = useDownloadBlocked(ref<DownloadBlockedConfig>({ handler: syncHandler }))
    const async = useDownloadBlocked(ref<DownloadBlockedConfig>({ handler: asyncHandler }))

    await expect(sync.runDownloadHandler(ctx)).resolves.toBe(true)
    await expect(async.runDownloadHandler(ctx)).resolves.toBe(true)
    expect(syncHandler).toHaveBeenCalledWith(ctx)
    expect(asyncHandler).toHaveBeenCalledWith(ctx)
  })

  it('返回 false 时回落并透出环境配置', async () => {
    const handler = vi.fn(async () => false)
    const environments: DownloadBlockedConfig['environments'] = ['ios', 'android']
    const { runDownloadHandler, getBlockedEnvironments } = useDownloadBlocked(ref<DownloadBlockedConfig>({
      handler,
      environments,
    }))

    await expect(runDownloadHandler(ctx)).resolves.toBe(false)
    expect(getBlockedEnvironments()).toEqual(environments)
  })

  it('handler 失败时提示并停止默认下载', async () => {
    const handler = vi.fn(async () => {
      throw new Error('native save failed')
    })
    const { runDownloadHandler } = useDownloadBlocked(ref<DownloadBlockedConfig>({ handler }))

    await expect(runDownloadHandler(ctx)).resolves.toBe(true)
    expect(mocks.showToast).toHaveBeenCalledWith('下载失败', 'error')
  })

  it('按 mode 展示内置提示且不重复调用 handler', () => {
    const handler = vi.fn(() => false)
    const toast = useDownloadBlocked(ref<DownloadBlockedConfig>({ mode: 'toast', handler }))
    toast.resolveBlocked(ctx)

    expect(mocks.showToast).toHaveBeenCalledWith('请在浏览器中打开以下载文件', 'warning')
    expect(mocks.openDownloadGuide).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()

    const guide = useDownloadBlocked(ref<DownloadBlockedConfig>({ handler }))
    guide.resolveBlocked(ctx)
    expect(mocks.openDownloadGuide).toHaveBeenCalledWith(ctx)
    expect(handler).not.toHaveBeenCalled()
  })
})
