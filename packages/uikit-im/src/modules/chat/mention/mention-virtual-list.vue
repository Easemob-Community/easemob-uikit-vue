<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLocale } from '@easemob-community/uikit-core'
import MessageVirtualList from '../message-list/message-virtual-list.vue'
import MentionPickerItem from './mention-picker-item.vue'
import type { MentionContact } from '../types'

export interface MentionVirtualListProps {
  contacts: MentionContact[]
  activeIndex?: number
  hasMore?: boolean
  loadingMore?: boolean
  mobile?: boolean
}

const props = withDefaults(defineProps<MentionVirtualListProps>(), {
  contacts: () => [],
  activeIndex: 0,
  hasMore: false,
  loadingMore: false,
  mobile: false,
})

const emit = defineEmits<{
  (e: 'select', contact: MentionContact): void
  (e: 'load-more'): void
}>()

const { t } = useLocale()
const virtualListRef = ref<InstanceType<typeof MessageVirtualList>>()

const rows = computed(() => props.contacts.map(contact => ({
  contact,
  __virtualKey: `${contact.isAll ? 'all' : 'user'}:${contact.userId}`,
})))

function onReachBottom() {
  if (props.hasMore && !props.loadingMore)
    emit('load-more')
}

function scrollToIndex(index: number) {
  virtualListRef.value?.scrollToIndex(index)
}

defineExpose({ scrollToIndex })
</script>

<template>
  <div class="mention-virtual-list">
    <MessageVirtualList
      ref="virtualListRef"
      :items="rows"
      :estimate-height="60"
      :buffer="5"
      key-field="__virtualKey"
      :gap="0"
      :padding="0"
      @reach-bottom="onReachBottom"
    >
      <template #default="{ item, index }">
        <MentionPickerItem
          :contact="item.contact"
          :active="props.activeIndex === index"
          :mobile="props.mobile"
          @select="emit('select', $event)"
        />
      </template>
    </MessageVirtualList>

    <div v-if="props.loadingMore" class="mention-virtual-list__loading">
      {{ t('common.loading') }}
    </div>
  </div>
</template>

<style scoped>
.mention-virtual-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  max-height: inherit;
}

.mention-virtual-list__loading {
  flex-shrink: 0;
  padding: 8px 12px;
  color: var(--uikit-text-secondary);
  font-size: var(--uikit-font-size-13);
  text-align: center;
}
</style>
