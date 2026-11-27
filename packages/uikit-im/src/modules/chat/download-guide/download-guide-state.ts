import { reactive } from 'vue'
import type { DownloadBlockedContext } from '@easemob-community/uikit-core'

/**
 * 「浏览器打开下载引导」弹层的模块级单例状态。
 *
 * 弹层组件本体（EmDownloadGuideDialog）在 core，此处仅维护一份跨组件共享的开关状态：
 * file-message / video-message / message-list 等任意深度的调用点都可以 openDownloadGuide(ctx)，
 * 由 uikit-provider 内挂载一次的 DownloadGuideHost 统一渲染（保证 locale / theme 上下文可用）。
 * 注意：单例为包级共享，同一页面多个 UIKit 实例会共享同一弹层状态。
 */
export const downloadGuideState = reactive({
  visible: false,
  url: '',
  filename: '',
})

/** 打开下载引导弹层 / Open the open-in-browser download guide dialog */
export function openDownloadGuide(ctx: DownloadBlockedContext) {
  downloadGuideState.url = ctx.url
  downloadGuideState.filename = ctx.filename
  downloadGuideState.visible = true
}

/** 关闭下载引导弹层 / Close the download guide dialog */
export function closeDownloadGuide() {
  downloadGuideState.visible = false
}
