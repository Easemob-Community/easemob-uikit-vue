<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { EmAvatar as Avatar, CONVERSATION_TYPE, EmIcon as Icon, EmPopup as Popup, useLocale } from '@easemob-community/uikit-core'
import type { UiGroupMember } from '@easemob-community/uikit-core'
import { useChat } from '../../../composables/use-chat'
import { useUIKit } from '../../../composables/use-uikit'

export interface AtMeIndicatorProps {
  /** 悬停面板内群成员预览最大条数，默认 10 */
  maxMemberPreview?: number
  /** 面板内是否显示群成员预览，默认 true */
  showMemberPreview?: boolean
}

export interface AtMeIndicatorEmits {
  /** 定位到首条@我的消息（PC 点击胶囊 / H5 点击面板内定位入口） */
  (e: 'locate'): void
  /** 点击面板内成员 */
  (e: 'member-click', member: UiGroupMember): void
  /** 点击「查看全部成员」 */
  (e: 'view-all-members'): void
}

const props = withDefaults(defineProps<AtMeIndicatorProps>(), {
  maxMemberPreview: 10,
  showMemberPreview: true,
})
const emit = defineEmits<AtMeIndicatorEmits>()

const { stores } = useUIKit()
const { currentConversation } = useChat()
const { t } = useLocale()

/** 当前设备是否支持悬停（PC 鼠标）；H5/触屏降级为点击展开面板 */
const canHover = typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches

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

/** 群成员列表（进会话时已加载，与 header 成员数同源） */
const members = computed<UiGroupMember[]>(() => {
  const cvs = currentConversation.value
  if (!cvs)
    return []
  return stores.group.getGroupMembers(cvs.id) || []
})
const previewMembers = computed(() => members.value.slice(0, props.maxMemberPreview))
const memberTotal = computed(() => members.value.length)

const pillRef = ref<HTMLElement>()
const showPanel = ref(false)

let closeTimer: ReturnType<typeof setTimeout> | undefined
function clearCloseTimer() {
  if (closeTimer) {
    clearTimeout(closeTimer)
    closeTimer = undefined
  }
}
function openPanel() {
  clearCloseTimer()
  showPanel.value = true
}
/** 移出后延迟关闭，给鼠标移入面板留缓冲 */
function scheduleClose() {
  clearCloseTimer()
  closeTimer = setTimeout(() => {
    showPanel.value = false
  }, 150)
}
onUnmounted(clearCloseTimer)

function onPillMouseEnter() {
  if (canHover)
    openPanel()
}

function onPillMouseLeave() {
  if (canHover)
    scheduleClose()
}

function onPillClick() {
  // PC：点击直接定位（企微行为）；H5：点击展开/收起面板
  if (canHover) {
    showPanel.value = false
    emit('locate')
  }
  else {
    showPanel.value = !showPanel.value
  }
}

function onLocateClick() {
  showPanel.value = false
  emit('locate')
}

function onMemberClick(member: UiGroupMember) {
  showPanel.value = false
  emit('member-click', member)
}

function onViewAll() {
  showPanel.value = false
  emit('view-all-members')
}
</script>

<template>
  <div v-if="visible" class="at-me-indicator">
    <button
      ref="pillRef"
      type="button"
      class="at-me-indicator__pill"
      @click="onPillClick"
      @mouseenter="onPillMouseEnter"
      @mouseleave="onPillMouseLeave"
    >
      <Icon name="at" :size="14" />
      <span class="at-me-indicator__pill-text">{{ t('chat.atMeIndicator.pill') }}</span>
      <span v-if="atMeCount > 1" class="at-me-indicator__pill-count">{{ atMeCount }}</span>
      <Icon name="chevron/down" :size="12" />
    </button>
    <Popup
      v-model:show="showPanel"
      :anchor="pillRef"
      placement="bottom"
      align="end"
      :offset="6"
      :overlay="false"
      group="at-me-indicator"
      class="at-me-indicator__popup"
    >
      <div
        class="at-me-indicator__panel"
        @mouseenter="onPillMouseEnter"
        @mouseleave="scheduleClose"
      >
        <button type="button" class="at-me-indicator__locate" @click="onLocateClick">
          <Icon name="at" :size="14" />
          <span>{{ t('chat.atMeIndicator.locate') }}</span>
        </button>
        <!-- 业务自定义区（如企业微信「群看板」入口），默认不渲染 -->
        <slot name="board" :conversation="currentConversation" />
        <div v-if="props.showMemberPreview && memberTotal > 0" class="at-me-indicator__members">
          <div class="at-me-indicator__members-title">
            {{ t('chat.atMeIndicator.memberCount').replace('{count}', String(memberTotal)) }}
          </div>
          <button
            v-for="member in previewMembers"
            :key="member.userId"
            type="button"
            class="at-me-indicator__member"
            @click="onMemberClick(member)"
          >
            <Avatar :src="member.avatarUrl" :name="member.nickname || member.userId" :size="24" />
            <span class="at-me-indicator__member-name">{{ member.nickname || member.userId }}</span>
          </button>
          <button
            v-if="memberTotal > props.maxMemberPreview"
            type="button"
            class="at-me-indicator__view-all"
            @click="onViewAll"
          >
            {{ t('chat.atMeIndicator.viewAll') }}
          </button>
        </div>
      </div>
    </Popup>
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

.at-me-indicator__popup {
  pointer-events: auto;
}

.at-me-indicator__panel {
  width: 232px;
  padding: 4px;
}

.at-me-indicator__locate {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 8px;
  border: none;
  border-radius: var(--uikit-components-radius, 8px);
  background: none;
  font-size: var(--uikit-font-size-12);
  color: var(--uikit-primary-color, #5f6df3);
  cursor: pointer;
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
}

.at-me-indicator__members {
  margin-top: 4px;
  border-top: 1px solid var(--uikit-border-color, #e5e7eb);
  padding-top: 4px;
}

.at-me-indicator__members-title {
  padding: 6px 8px;
  font-size: var(--uikit-font-size-11);
  color: var(--uikit-text-secondary);
}

.at-me-indicator__member {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: var(--uikit-components-radius, 8px);
  background: none;
  font-size: var(--uikit-font-size-12);
  color: var(--uikit-text-primary);
  cursor: pointer;
  transition: background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
}

.at-me-indicator__member-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

@media (hover: hover) {
  .at-me-indicator__locate:hover,
  .at-me-indicator__member:hover {
    background-color: var(--uikit-bg-secondary);
  }
}

.at-me-indicator__view-all {
  display: block;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: var(--uikit-components-radius, 8px);
  background: none;
  font-size: var(--uikit-font-size-12);
  color: var(--uikit-text-secondary);
  text-align: center;
  cursor: pointer;
  transition:
    color var(--uikit-anim-duration) var(--uikit-anim-easing),
    background-color var(--uikit-anim-duration) var(--uikit-anim-easing);
}

@media (hover: hover) {
  .at-me-indicator__view-all:hover {
    color: var(--uikit-primary-color, #5f6df3);
    background-color: var(--uikit-bg-secondary);
  }
}
</style>
