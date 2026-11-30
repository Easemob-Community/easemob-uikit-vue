<script setup lang="ts">
import { ref } from 'vue'
import { CONVERSATION_TYPE } from '@easemob-community/uikit-core'
import { useConversationStore } from '../../../store/conversation'
import { useMessageStore } from '../../../store/message'
import UIKitProvider from '../../../containers/uikit-provider/uikit-provider.vue'
import AtMeIndicator from './at-me-indicator.vue'

const logs: string[] = []
const logText = ref('')

function log(event: string) {
  logs.unshift(event)
  logText.value = [...logs].slice(0, 8).join('\n')
}

function injectMockData() {
  const cvsStore = useConversationStore()
  const msgStore = useMessageStore()
  const groupId = 'cvs_atme_group'

  cvsStore.setConversationList([{
    id: groupId,
    name: '测试群聊',
    type: CONVERSATION_TYPE.GROUPCHAT,
    avatar: '',
    unreadCount: 2,
    lastMessageText: '@我 看一下这个方案',
    marks: [],
    lastMessageTime: Date.now(),
    isPinned: false,
    isMuted: false,
  }])
  cvsStore.setCurrentConversationId(groupId)
  msgStore.addAtMeMessage(groupId, 'msg_atme_1')
  msgStore.addAtMeMessage(groupId, 'msg_atme_2')
}

injectMockData()
</script>

<template>
  <Story title="Modules/AtMeIndicator">
    <Variant title="默认（点击定位）">
      <div style="position: relative; height: 160px; padding: 16px; background: var(--uikit-bg-secondary, #f5f6f7);">
        <UIKitProvider :auto-init="false">
          <div style="position: absolute; top: 16px; right: 16px;">
            <AtMeIndicator @locate="() => log('locate')" />
          </div>
          <p style="color: var(--uikit-text-secondary); font-size: var(--uikit-font-size-12);">
            PC / H5 点击均直接触发 locate，不展开面板。
          </p>
          <pre>{{ logText }}</pre>
        </UIKitProvider>
      </div>
    </Variant>
  </Story>
</template>
