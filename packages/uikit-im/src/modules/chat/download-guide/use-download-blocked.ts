import type { Ref } from 'vue'
import { useLocale, useToast } from '@easemob-community/uikit-core'
import type { DownloadBlockedContext } from '@easemob-community/uikit-core'
import type { DownloadBlockedHandler } from '../types'
import { openDownloadGuide } from './download-guide-state'

export type DownloadBlockedStrategy = 'guide' | 'toast' | DownloadBlockedHandler

/**
 * 统一的「下载被环境拦截」处理器：按 config.messageAction.downloadBlocked 策略分发。
 * - 'guide'（默认）：弹内置「浏览器打开下载引导」弹层（自动复制链接 + 分端指引）
 * - 'toast'：toast 提示「请在浏览器中打开以下载文件」（旧行为）
 * - 函数：交给接入方完全接管（自绘引导弹层 / 跳转自有引导页）
 *
 * @param handler 策略来源（props / inject 的 ComputedRef），undefined 回落默认 'guide'
 */
export function useDownloadBlocked(handler: Ref<DownloadBlockedStrategy | undefined>) {
  const { t } = useLocale()
  const { show: showToast } = useToast()

  function resolveBlocked(ctx: DownloadBlockedContext) {
    const strategy = handler.value
    if (typeof strategy === 'function') {
      strategy(ctx)
      return
    }
    if (strategy === 'toast') {
      showToast(t('message.download.wechatHint', '请在浏览器中打开以下载文件'), 'warning')
      return
    }
    openDownloadGuide(ctx)
  }

  return { resolveBlocked }
}
