<script setup lang="ts">
import { computed } from 'vue'
import { CONVERSATION_TYPE, EmIcon as Icon, useLocale } from '@easemob-community/uikit-core'
import { useChat } from '../../../composables/use-chat'
import { useUIKit } from '../../../composables/use-uikit'

export interface AtMeIndicatorEmits {
  /** 定位到首条已加载的@我消息 / Locate the first loaded message that mentions me */
  (e: 'locate'): void
}

const emit = defineEmits<AtMeIndicatorEmits>()

const { stores } = useUIKit()
const { currentConversation } = useChat()
const { t } = useLocale()

/** 胶囊是否可见：群聊且存在未处理的@我消息 */
const visible = computed(() => {
  const cvs = currentConversation.value
  if (!cvs || cvs.type !== CONVERSATION_TYPE.GROUPCHAT)
    return false
  return stores.message.getAtMeMessages(cvs.id).length > 0
})

/** 未处理的@我消息数 */
const atMeCount = computed(() => {
  const cvs = currentConversation.value
  return cvs ? stores.message.getAtMeMessages(cvs.id).length : 0
})
</script>

<template>
  <div v-if="visible" class="at-me-indicator">
    <button
      type="button"
      class="at-me-indicator__pill"
      @click="emit('locate')"
    >
      <Icon name="at" :size="14" />
      <span class="at-me-indicator__pill-text">{{ t('chat.atMeIndicator.pill') }}</span>
      <span v-if="atMeCount > 1" class="at-me-indicator__pill-count">{{ atMeCount }}</span>
    </button>
  </div>
</template>

<style scoped>
.at-me-indicator {
  display: flex;
  justify-content: flex-end;
  pointer-events: none;
}

.at-me-indicator__pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: none;
  border-radius: var(--uikit-components-radius, 8px);
  background-color: var(--uikit-bg-base);
  box-shadow: var(--uikit-components-shadow, 0 2px 8px rgb(0 0 0 / 12%));
  font-size: var(--uikit-font-size-12);
  color: var(--uikit-primary-color, #5f6df3);
  cursor: pointer;
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
}

@media (hover: hover) {
  .at-me-indicator__pill:hover {
    background-color: var(--uikit-bg-secondary);
  }
}

.at-me-indicator__pill-text {
  font-weight: var(--uikit-font-weight-medium);
}

.at-me-indicator__pill-count {
  font-size: var(--uikit-font-size-11);
  color: var(--uikit-text-secondary);
}
</style>
