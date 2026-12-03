import type { Ref } from 'vue'
import { useLocale, useToast } from '@easemob-community/uikit-core'
import type { DownloadBlockedConfig, DownloadBlockedContext } from '@easemob-community/uikit-core'
import { openDownloadGuide } from './download-guide-state'

/**
 * 统一下载策略：handler 在所有环境前置执行，受限环境按 mode 展示内置提示。
 * / Unified download strategy: run handler before UIKit in every environment,
 * then show built-in feedback for blocked environments according to mode.
 */
export function useDownloadBlocked(config: Ref<DownloadBlockedConfig | undefined>) {
  const { t } = useLocale()
  const { show: showToast } = useToast()

  async function runDownloadHandler(ctx: DownloadBlockedContext): Promise<boolean> {
    const handler = config.value?.handler
    if (!handler)
      return false
    try {
      return await handler(ctx)
    }
    catch {
      showToast(t('message.download.failed', '下载失败'), 'error')
      return true
    }
  }

  function getBlockedEnvironments() {
    return config.value?.environments
  }

  function resolveBlocked(ctx: DownloadBlockedContext) {
    if (config.value?.mode === 'toast') {
      showToast(t('message.download.wechatHint', '请在浏览器中打开以下载文件'), 'warning')
      return
    }
    openDownloadGuide(ctx)
  }

  return { runDownloadHandler, getBlockedEnvironments, resolveBlocked }
}
