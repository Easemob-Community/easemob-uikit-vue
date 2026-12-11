<script setup lang="ts">
import { computed } from 'vue'
import { EmAvatar as Avatar, EmCell as Cell } from '@easemob-community/uikit-core'
import { useUserInfo } from '../../../composables/use-user-info'
import type { MentionContact } from '../types'

export interface MentionPickerItemProps {
  contact: MentionContact
  active?: boolean
  mobile?: boolean
}

const props = withDefaults(defineProps<MentionPickerItemProps>(), {
  active: false,
  mobile: false,
})

const emit = defineEmits<{
  (e: 'select', contact: MentionContact): void
}>()

const { displayName, avatarUrl } = useUserInfo(
  () => props.contact.isAll ? undefined : props.contact.userId,
  ['nickname', 'avatarUrl'],
  { source: 'mention-picker', subscribe: false },
)

const resolvedName = computed(() => {
  if (props.contact.isAll)
    return props.contact.remark || props.contact.name
  if (props.contact.remark)
    return props.contact.remark
  return displayName.value !== props.contact.userId
    ? displayName.value
    : props.contact.name || displayName.value
})

const resolvedAvatar = computed(() => avatarUrl.value || props.contact.avatar)
const subtitle = computed(() =>
  props.contact.remark && props.contact.remark !== props.contact.name
    ? props.contact.name
    : undefined,
)
</script>

<template>
  <Cell
    class="mention-picker__cell"
    :active="props.active"
    :title="resolvedName"
    :subtitle="subtitle"
    :size="props.mobile ? 'large' : 'normal'"
    :border="false"
    :auto-height="true"
    @click="emit('select', props.contact)"
  >
    <template #leading>
      <Avatar
        :src="resolvedAvatar"
        :name="resolvedName"
        :size="props.mobile ? 40 : 36"
      />
    </template>
  </Cell>
</template>

<style scoped>
.mention-picker__cell {
  --uikit-item-hover-padding-x: 12px;
  --uikit-item-hover-margin-x: 0px;
  --uikit-item-hover-radius: 8px;
}
</style>
