<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { ComputedRef } from 'vue'
import { useThemeStore } from '@easemob-community/uikit-core'
import { CORE_UIKIT_CONTEXT_KEY, INJECTION_KEY, MESSAGE_STATUS } from '@easemob-community/uikit-core'
import { useLocale } from '@easemob-community/uikit-core'
import { useKeyBindings, useToast } from '@easemob-community/uikit-core'
import { EmIcon as Icon } from '@easemob-community/uikit-core'
import { detectEnvironment, downloadFile, isDownloadBlockedError } from '@easemob-community/uikit-core'
import type { DownloadBlockedConfig, UiMessage, VideoMessageBody } from '@easemob-community/uikit-core'
import type { BubbleShape } from '../types'
import { resolveVideoPlaybackUrl } from './video-message.utils'
import { useDownloadBlocked } from '../download-guide/use-download-blocked'

export interface VideoMessageProps {
  message: UiMessage
}

const props = defineProps<VideoMessageProps>()

const themeStore = useThemeStore()
const { t } = useLocale()
const { show: showToast } = useToast()
/** 圆角 class：config.messageList.bubbleShape 优先，未配置回落主题全局 bubbleShape（message-bubble-wrapper provide） */
const injectedBubbleShape = inject<ComputedRef<BubbleShape | undefined>>(INJECTION_KEY.BUBBLE_SHAPE, computed(() => undefined))
const videoClass = computed(() =>
  (injectedBubbleShape.value ?? themeStore.bubbleShape) === 'square'
    ? 'video-message__video--square'
    : '',
)

/** 通用下载策略（config.messageAction.downloadBlocked），message-bubble-wrapper provide */
const downloadBlocked = inject(INJECTION_KEY.DOWNLOAD_BLOCKED, computed<DownloadBlockedConfig | undefined>(() => undefined))
const { runDownloadHandler, getBlockedEnvironments, resolveBlocked } = useDownloadBlocked(downloadBlocked)

const body = computed(() => props.message.body as VideoMessageBody)
const playbackUrl = computed(() => {
  const url = body.value.url
  return url ? resolveVideoPlaybackUrl(url) : ''
})

/** 发送中（status=sending）：播放按钮替换为居中 loading，蒙层保留压暗 */
const isSending = computed(() => props.message.status === MESSAGE_STATUS.SENDING)

/** 视频展示最大约束（与图片消息对齐） */
const MAX_WIDTH = 240
const MAX_HEIGHT = 240

/**
 * 根据消息体 width/height 等比预留展示尺寸：气泡一渲染就占位，
 * 避免 metadata 加载前 <video> 默认 300×150 → 加载后突变撑高列表（滚动位置被顶飞）。
 * 无元数据时回落 16:9 默认占位（240×135）。
 */
const displaySize = computed(() => {
  const w = body.value.width
  const h = body.value.height
  if (!w || !h || w <= 0 || h <= 0) {
    return { width: MAX_WIDTH, height: 135 }
  }
  const ratio = Math.min(MAX_WIDTH / w, MAX_HEIGHT / h, 1)
  return {
    width: Math.round(w * ratio),
    height: Math.round(h * ratio),
  }
})

/** 是否正在预览 */
const isPreviewing = ref(false)

/** H5 可视高度上下文（对齐 EmImageViewer：键盘弹出/浏览器工具栏时预览层跟随可视区域） */
const h5 = inject(CORE_UIKIT_CONTEXT_KEY, undefined)?.h5

/** 预览层样式：H5 可视高度变量（无可视高度信息时回落 100dvh） */
const viewerStyle = computed(() =>
  (h5?.visibleHeight.value ?? 0) > 0
    ? {
      '--uikit-visible-height': `${h5!.visibleHeight.value}px`,
      '--uikit-viewport-offset-top': `${h5!.viewportOffsetTop.value}px`,
    }
    : {},
)

function openPreview() {
  isPreviewing.value = true
}

function closePreview() {
  isPreviewing.value = false
}

/** ESC 关闭预览（仅预览中监听） */
useKeyBindings({ Escape: closePreview }, { active: isPreviewing })

/** 下载视频 */
async function handleDownload(event: MouseEvent) {
  event.stopPropagation()
  const url = body.value.url
  if (!url) {
    showToast(t('message.download.failed', '下载失败'), 'error')
    return
  }

  const env = detectEnvironment()
  const filename = body.value.filename || 'video.mp4'
  const ctx = { url, filename, env }

  if (await runDownloadHandler(ctx))
    return

  try {
    await downloadFile({
      ...ctx,
      blockedEnvironments: getBlockedEnvironments(),
      onSuccess: () => {
        showToast(t('message.download.success', '下载成功'), 'success')
      },
      onError: (err) => {
        if (isDownloadBlockedError(err)) {
          resolveBlocked({ url, filename, env })
        }
        else {
          showToast(t('message.download.failed', '下载失败'), 'error')
        }
      },
    })
  }
  catch {
    // 错误已在 onError 回调中处理
  }
}
</script>

<template>
  <div class="video-message" :class="{ 'video-message--self': props.message.isSelf }">
    <div
      class="video-message__container"
      :style="{ width: `${displaySize.width}px`, height: `${displaySize.height}px`, aspectRatio: `${displaySize.width} / ${displaySize.height}` }"
      @click="openPreview"
    >
      <video
        v-if="body.url"
        :src="playbackUrl"
        :poster="body.thumbnailUrl || undefined"
        class="video-message__video"
        :class="videoClass"
        preload="metadata"
      />
      <div v-else class="video-message__placeholder" :class="videoClass">
        {{ t('message.video', '[视频]') }}
      </div>
      <!-- 播放按钮覆盖层（发送中替换为居中 loading） -->
      <div class="video-message__overlay">
        <Icon v-if="isSending" name="loading/arc/big" :size="24" color="#fff" anim="spin" />
        <div v-else class="video-message__play-btn">
          <Icon name="triangle" :size="20" color="#fff" />
        </div>
      </div>
      <!-- 时长标签 -->
      <div v-if="body.duration" class="video-message__duration">
        {{ Math.floor(body.duration / 60) }}:{{ String(body.duration % 60).padStart(2, '0') }}
      </div>
    </div>

    <!-- 全屏预览（Teleport 到 body 避免被消息列表裁剪；关闭按钮/遮罩点击/ESC 均可退出） -->
    <Teleport to="body">
      <div
        v-if="isPreviewing && body.url"
        class="video-message__preview"
        :style="viewerStyle"
        @click="closePreview"
      >
        <button
          type="button"
          class="video-message__close"
          :aria-label="t('button.close', '关闭')"
          :title="t('button.close', '关闭')"
          @click.stop="closePreview"
        >
          <Icon name="xmark/bold" :size="24" />
        </button>
        <video
          :src="playbackUrl"
          class="video-message__preview-video"
          controls
          autoplay
          @click.stop
        />
        <!-- 下载按钮 -->
        <button
          class="video-message__download-btn"
          :title="t('message.download.success', '下载')"
          @click.stop="handleDownload"
        >
          <Icon name="arrow/down_tray" :size="20" />
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.video-message {
  display: flex;
  /* 不限定宽度：收缩包裹视频内容，状态列才能贴住气泡；
     曾用 max-width:60% 导致盒子比视频宽，己方消息的状态图标/头像侧出现大空隙 */
}

.video-message--self {
  /* 盒子本身推到行右边缘贴住头像（margin-left:auto 对块级/flex 容器都生效）；
     仅 justify-content 只能在盒子内部对齐 */
  margin-left: auto;
  justify-content: flex-end;
}

.video-message__container {
  position: relative;
  cursor: pointer;
  border-radius: var(--uikit-bubble-radius, 16px);
  overflow: hidden;
}

.video-message__video {
  /* 尺寸由容器按消息体 width/height 预留（displaySize），视频填满容器。
     固定过扫描放大：首帧缩略图（vframe）常带烤入画面的边缘黑边，整体放大裁掉；
     不需要可用 --uikit-video-overscan: 1 关闭 */
  width: 100%;
  height: 100%;
  border-radius: var(--uikit-bubble-radius, 16px);
  object-fit: cover;
  transform: scale(var(--uikit-video-overscan, 1.08));
  display: block;
}

.video-message__video--square {
  border-radius: var(--uikit-bubble-radius-square, 8px);
}

.video-message__placeholder {
  padding: 10px 14px;
  border-radius: var(--uikit-bubble-radius, 16px);
  background-color: var(--uikit-bubble-bg-other);
  font-size: var(--uikit-font-size-13);
  color: var(--uikit-bubble-text-other);
}

.video-message__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.2);
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
}


@media (hover: hover) {
  .video-message__container:hover .video-message__overlay {
    background-color: rgba(0, 0, 0, 0.35);
  }
}

.video-message__play-btn {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.6);
  color: var(--uikit-text-inverse);
  display: flex;
  align-items: center;
  justify-content: center;
}

.video-message__duration {
  position: absolute;
  bottom: 8px;
  right: 8px;
  padding: 2px 6px;
  border-radius: 4px;
  background-color: rgba(0, 0, 0, 0.6);
  color: var(--uikit-text-inverse);
  font-size: var(--uikit-font-size-11);
}

/* 全屏预览（高度跟随 H5 可视区域变量，无信息时回落 100dvh，对齐 EmImageViewer） */
.video-message__preview {
  position: fixed;
  top: var(--uikit-viewport-offset-top, 0px);
  right: 0;
  left: 0;
  height: var(--uikit-visible-height, 100dvh);
  z-index: 3000;
  background-color: rgba(0, 0, 0, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 关闭按钮（视觉对齐 EmImageViewer 的 __close） */
.video-message__close {
  position: absolute;
  top: calc(16px + var(--uikit-safe-top, 0px));
  right: 16px;
  z-index: 1;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: var(--uikit-image-viewer-control-radius);
  background-color: var(--uikit-image-viewer-control-bg);
  color: var(--uikit-text-inverse);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
}

.video-message__close:focus-visible {
  outline: 2px solid var(--uikit-text-inverse);
  outline-offset: 2px;
}

@media (hover: hover) {
  .video-message__close:hover {
    background-color: var(--uikit-image-viewer-control-bg-hover);
  }
}

.video-message__preview-video {
  max-width: 90vw;
  max-height: 90vh;
  border-radius: 8px;
}

/* 预览层下载按钮（safe-bottom 避开 iOS Home 指示条） */
.video-message__download-btn {
  position: absolute;
  bottom: calc(24px + var(--uikit-safe-bottom, 0px));
  right: 24px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background-color: rgba(0, 0, 0, 0.5);
  color: var(--uikit-text-inverse);
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
  z-index: 3001;
}

@media (hover: hover) {
  .video-message__download-btn:hover {
    background-color: rgba(0, 0, 0, 0.7);
  }
}
</style>
