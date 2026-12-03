<script setup lang="ts">
import { computed, inject } from 'vue'
import { EmIcon as Icon, EmText } from '@easemob-community/uikit-core'
import { useLocale } from '@easemob-community/uikit-core'
import { useToast } from '@easemob-community/uikit-core'
import { detectEnvironment, downloadFile, INJECTION_KEY, isDownloadBlockedError } from '@easemob-community/uikit-core'
import type { DownloadBlockedConfig, FileMessageBody, UiMessage } from '@easemob-community/uikit-core'
import { resolveFileType } from '../file-type'
import { useDownloadBlocked } from '../download-guide/use-download-blocked'

export interface FileMessageProps {
  message: UiMessage
}

const props = defineProps<FileMessageProps>()
const { t } = useLocale()
const { show: showToast } = useToast()

/** 通用下载策略（config.messageAction.downloadBlocked），message-bubble-wrapper provide */
const downloadBlocked = inject(INJECTION_KEY.DOWNLOAD_BLOCKED, computed<DownloadBlockedConfig | undefined>(() => undefined))
const { runDownloadHandler, getBlockedEnvironments, resolveBlocked } = useDownloadBlocked(downloadBlocked)

const body = computed(() => props.message.body as FileMessageBody)

/** 文件名 */
const fileName = computed(() => body.value.filename || t('message.file', '未知文件'))

/** 文件大小格式化 */
const fileSize = computed(() => {
  const size = body.value.fileSize || body.value.fileLength || 0
  if (size === 0)
    return ''
  if (size < 1024)
    return `${size} B`
  if (size < 1024 * 1024)
    return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
})

const resolvedFileType = computed(() => resolveFileType(fileName.value))
const fileType = computed(() => resolvedFileType.value.key)
const fileIcon = computed(() => resolvedFileType.value.icon)

async function handleDownload() {
  const url = body.value.url
  if (!url) {
    showToast(t('message.download.failed', '下载失败'), 'error')
    return
  }

  const env = detectEnvironment()
  const ctx = { url, filename: fileName.value, env }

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
          resolveBlocked({ url, filename: fileName.value, env })
        }
        else {
          showToast(t('message.download.failed', '下载失败'), 'error')
        }
      },
    })
  }
  catch {
    // 错误已在 onError 回调中处理，此处静默捕获避免未处理的 Promise  rejection
  }
}
</script>

<template>
  <div
    class="file-message"
    :class="{ 'file-message--self': props.message.isSelf }"
    @click="handleDownload"
  >
    <div class="file-message__bubble">
      <div
        class="file-message__icon"
        :style="{ backgroundColor: `var(--uikit-file-icon-${fileType})` }"
      >
        <Icon :name="fileIcon" :size="20" />
      </div>
      <div class="file-message__info">
        <EmText
          level="body"
          weight="medium"
          ellipsis
          class="file-message__name"
          :title="fileName"
        >
          {{ fileName }}
        </EmText>
        <div v-if="fileSize" class="file-message__size">
          {{ fileSize }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.file-message {
  display: flex;
  max-width: 100%;
}

.file-message--self {
  justify-content: flex-end;
}

.file-message__bubble {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--uikit-file-card-radius, 12px);
  background-color: var(--uikit-bubble-bg-other);
  color: var(--uikit-bubble-text-other);
  cursor: pointer;
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
  min-width: 166px;
  max-width: 240px;
  box-sizing: border-box;
}

@media (hover: hover) {
  .file-message__bubble:hover {
    background-color: var(--uikit-bg-hover);
  }
}

/* 类型图标底色块：双方均固定在左侧，底色为类型品牌色 token，图标本体白色 */
.file-message__icon {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--uikit-components-radius, 8px);
  background-color: var(--uikit-file-icon-file);
  color: var(--uikit-text-inverse, #FFFFFF);
}

.file-message__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

/* 标题跟随气泡文字色（覆盖 EmText 默认 primary，与设计稿 #171A1C / 己方白字一致） */
.file-message__bubble .file-message__name {
  color: var(--uikit-bubble-text-other);
  font-size: var(--uikit-font-size-15);
  font-weight: var(--uikit-font-weight-medium, 500);
}

.file-message__size {
  font-size: var(--uikit-font-size-11);
  color: var(--uikit-text-tertiary, #919BA1);
}

/* 己方气泡保持主色调 */
.file-message--self .file-message__bubble {
  background-color: var(--uikit-bubble-bg-self);
  color: var(--uikit-bubble-text-self);
}


@media (hover: hover) {
  .file-message--self .file-message__bubble:hover {
    background-color: var(--uikit-bubble-bg-self);
    opacity: 0.9;
  }
}

.file-message--self .file-message__bubble .file-message__name {
  color: var(--uikit-bubble-text-self);
}

.file-message--self .file-message__size {
  color: var(--uikit-bubble-text-self-secondary, #EFEFEF);
}
</style>
