<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { EmButton as Button, GROUP_CONVERSATION_STATUS, useLocale, useToast } from '@easemob-community/uikit-core'
import type { ConversationInputRestriction } from '../../composables/conversation-send-policy'
import { useContact } from '../../composables/use-contact'
import type { ConversationRestrictionConfig } from './types'

const props = defineProps<{
  restriction: ConversationInputRestriction
  conversationId: string
  config?: ConversationRestrictionConfig
}>()

const { t } = useLocale()
const { show: showToast } = useToast()
const { addContact } = useContact()
const requestSent = ref(false)
const addingContact = ref(false)
let contactRequestVersion = 0

watch(() => props.conversationId, () => {
  contactRequestVersion += 1
  requestSent.value = false
  addingContact.value = false
})

const text = computed(() => {
  let defaultText: string
  if (props.restriction.kind === 'contact') {
    defaultText = t('chat.restriction.contactRequired', '你们当前不是好友，添加好友后才能发送消息')
  }
  else {
    switch (props.restriction.status) {
      case GROUP_CONVERSATION_STATUS.LEFT:
        defaultText = t('chat.restriction.groupLeft', '已退出群聊，仅可查看历史消息')
        break
      case GROUP_CONVERSATION_STATUS.REMOVED:
        defaultText = t('chat.restriction.groupRemoved', '你已被移出群聊，仅可查看历史消息')
        break
      case GROUP_CONVERSATION_STATUS.DESTROYED:
        defaultText = t('chat.restriction.groupDestroyed', '群聊已解散，仅可查看历史消息')
        break
      default:
        defaultText = t('chat.restriction.groupNotMember', '你已不在该群聊，仅可查看历史消息')
    }
  }
  const custom = props.config?.renderText?.({
    conversationId: props.conversationId,
    restriction: props.restriction,
  })
  return custom || defaultText
})

async function handleAddContact() {
  if (props.restriction.kind !== 'contact' || addingContact.value || requestSent.value)
    return
  addingContact.value = true
  const version = ++contactRequestVersion
  try {
    await addContact(props.restriction.userId)
    if (version !== contactRequestVersion)
      return
    requestSent.value = true
    showToast(t('chat.restriction.contactRequestSent', '好友申请已发送'), 'success')
  }
  catch {
    if (version === contactRequestVersion)
      showToast(t('chat.restriction.contactRequestFailed', '好友申请发送失败'), 'error')
  }
  finally {
    if (version === contactRequestVersion)
      addingContact.value = false
  }
}
</script>

<template>
  <div v-if="config?.show !== false" class="conversation-restriction-bar" role="status">
    <span class="conversation-restriction-bar__text">{{ text }}</span>
    <Button
      v-if="restriction.kind === 'contact'"
      class="restriction-bar__primary"
      type="primary"
      size="small"
      :disabled="requestSent"
      :loading="addingContact"
      @click="handleAddContact"
    >
      {{ requestSent ? t('chat.restriction.contactRequestSent', '好友申请已发送') : t('chat.restriction.addContact', '添加好友') }}
    </Button>
  </div>
</template>

<style scoped>
.conversation-restriction-bar {
  display: flex;
  min-height: 72px;
  padding: 16px;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--uikit-text-secondary);
  background: var(--uikit-input-bg, var(--uikit-bg-primary));
  font-size: 14px;
  line-height: 20px;
}

.conversation-restriction-bar__text {
  text-align: center;
}

@media (max-width: 480px) {
  .conversation-restriction-bar {
    min-height: 64px;
    padding: 12px;
    flex-direction: column;
    gap: 8px;
  }
}
</style>
