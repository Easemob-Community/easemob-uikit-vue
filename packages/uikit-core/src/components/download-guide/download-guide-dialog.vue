<script setup lang="ts">
import { ref, watch } from 'vue'
import { useClipboard } from '@vueuse/core'
import Modal from '../modal/modal.vue'
import Button from '../button/button.vue'
import { useLocale } from '../../locale'

export interface DownloadGuideDialogProps {
  /** 是否显示弹窗（v-model:show 受控） */
  show: boolean
  /** 文件 URL（自动复制 / 手动复制链接用） */
  url: string
}

export interface DownloadGuideDialogEmits {
  /** 显示状态变化时触发，供 v-model:show 双向同步 */
  (e: 'update:show', value: boolean): void
}

const props = defineProps<DownloadGuideDialogProps>()
const emit = defineEmits<DownloadGuideDialogEmits>()

const { t } = useLocale()
const { copy, isSupported: isClipboardSupported } = useClipboard({ legacy: true })

/** 链接是否已复制（自动复制成功后置 true，弹层内给出反馈） */
const linkCopied = ref(false)

/** 复制文件链接；失败静默（legacy 降级仍不可用时用户可长按链接复制） */
async function copyLink() {
  if (!props.url || !isClipboardSupported.value)
    return
  try {
    await copy(props.url)
    linkCopied.value = true
  }
  catch {
    linkCopied.value = false
  }
}

/** 打开弹层时自动复制链接，减少用户操作步骤；失败静默降级为手动复制按钮 */
watch(() => props.show, (show) => {
  if (show) {
    linkCopied.value = false
    copyLink()
  }
})
</script>

<template>
  <Modal
    :show="props.show"
    :title="t('message.download.guideTitle', '请在浏览器中下载')"
    :show-footer="false"
    close-on-click-overlay
    :width="340"
    @update:show="emit('update:show', $event)"
  >
    <slot>
      <div class="download-guide">
        <p class="download-guide__desc">
          {{ t('message.download.guideDesc', '当前环境不支持直接下载，复制链接后在浏览器中打开即可下载。') }}
        </p>
        <div class="download-guide__actions">
          <Button
            type="outline"
            size="small"
            pill
            @click="copyLink"
          >
            {{ linkCopied
              ? t('message.download.linkCopied', '链接已复制')
              : t('message.download.copyLink', '复制链接') }}
          </Button>
        </div>
      </div>
    </slot>
  </Modal>
</template>

<style scoped>
.download-guide {
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-items: center;
}

.download-guide__desc {
  margin: 0;
  font-size: var(--uikit-font-size-14, 14px);
  color: var(--uikit-text-secondary, #5F6A72);
  line-height: 1.5;
  text-align: center;
}
</style>
