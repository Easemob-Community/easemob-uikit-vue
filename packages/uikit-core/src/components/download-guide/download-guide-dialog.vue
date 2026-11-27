<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useClipboard } from '@vueuse/core'
import Modal from '../modal/modal.vue'
import Button from '../button/button.vue'
import Icon from '../icon/icon.vue'
import EmText from '../text/text.vue'
import { useLocale } from '../../locale'
import { detectEnvironment } from '../../utils/download'
import type { DownloadEnvironment } from '../../utils/download'

export interface DownloadGuideDialogProps {
  /** 是否显示弹窗（v-model:show 受控） */
  show: boolean
  /** 文件 URL（自动复制 / 手动复制链接用） */
  url: string
  /** 文件名，展示在弹层中 */
  filename?: string
  /** 运行环境（不传自动检测；用于分端指引文案，如 iOS 显示 Safari 步骤） */
  env?: DownloadEnvironment
}

export interface DownloadGuideDialogEmits {
  /** 显示状态变化时触发，供 v-model:show 双向同步 */
  (e: 'update:show', value: boolean): void
}

const props = withDefaults(defineProps<DownloadGuideDialogProps>(), {
  filename: '',
  env: undefined,
})

const emit = defineEmits<DownloadGuideDialogEmits>()

const { t } = useLocale()
const { copy, isSupported: isClipboardSupported } = useClipboard({ legacy: true })

/** 实际环境：显式传入优先，否则自动检测 */
const effectiveEnv = computed(() => props.env ?? detectEnvironment())

/** iOS 微信/企微的「在浏览器中打开」菜单项为 Safari，单独文案 */
const openBrowserStep = computed(() =>
  effectiveEnv.value.isIOS
    ? t('message.download.guideStepOpenSafari', '选择「在 Safari 中打开」')
    : t('message.download.guideStepOpenBrowser', '选择「在浏览器中打开」'),
)

const steps = computed(() => [
  t('message.download.guideStepOpenMenu', '点击右上角「···」菜单'),
  openBrowserStep.value,
  t('message.download.guideStepPaste', '在浏览器中粘贴链接并下载'),
])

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
          {{ t('message.download.guideDesc', '当前环境不支持直接下载文件，请按以下步骤操作：') }}
        </p>

        <!-- 模拟浏览器导航栏 + 右上角「···」菜单的指引图形 -->
        <div class="download-guide__mock" aria-hidden="true">
          <span class="download-guide__mock-url" />
          <span class="download-guide__mock-menu">
            <Icon name="circle/ellipsis" :size="18" />
          </span>
          <span class="download-guide__mock-arrow">
            <Icon name="arrow/up_line" :size="20" />
          </span>
        </div>

        <ol class="download-guide__steps">
          <li v-for="(step, index) in steps" :key="index" class="download-guide__step">
            <span class="download-guide__step-index">{{ index + 1 }}</span>
            <span>{{ step }}</span>
          </li>
        </ol>

        <div v-if="props.filename" class="download-guide__file">
          <EmText level="body-sm" ellipsis :title="props.filename">
            {{ props.filename }}
          </EmText>
        </div>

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
  gap: 12px;
}

.download-guide__desc {
  margin: 0;
  font-size: var(--uikit-font-size-14, 14px);
  color: var(--uikit-text-secondary, #5F6A72);
  line-height: 1.5;
}

/* 模拟浏览器导航栏：右侧「···」菜单 + 左上引导箭头 */
.download-guide__mock {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  border-radius: var(--uikit-components-radius, 8px);
  background-color: var(--uikit-bg-hover, #F2F4F5);
}

.download-guide__mock-url {
  flex: 1;
  height: 16px;
  border-radius: 8px;
  background-color: var(--uikit-bg-tertiary, #E6E9EB);
}

.download-guide__mock-menu {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 24px;
  border-radius: 12px;
  background-color: var(--uikit-bg-tertiary, #E6E9EB);
  color: var(--uikit-text-secondary, #5F6A72);
}

.download-guide__mock-arrow {
  position: absolute;
  top: -18px;
  right: 18px;
  color: var(--uikit-text-secondary, #5F6A72);
  transform: rotate(45deg);
  animation: download-guide-arrow 1.2s ease-in-out infinite;
}

@keyframes download-guide-arrow {
  0%,
  100% {
    transform: rotate(45deg) translate(0, 0);
  }
  50% {
    transform: rotate(45deg) translate(-3px, 3px);
  }
}

.download-guide__steps {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.download-guide__step {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: var(--uikit-font-size-14, 14px);
  color: var(--uikit-text-primary, #171A1C);
  line-height: 20px;
}

.download-guide__step-index {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background-color: var(--uikit-primary-color, #007AFF);
  color: var(--uikit-text-inverse, #FFFFFF);
  font-size: var(--uikit-font-size-12, 12px);
}

.download-guide__file {
  padding: 8px 12px;
  border-radius: var(--uikit-components-radius, 8px);
  background-color: var(--uikit-bg-hover, #F2F4F5);
  max-width: 100%;
}

.download-guide__actions {
  display: flex;
  justify-content: center;
}
</style>
