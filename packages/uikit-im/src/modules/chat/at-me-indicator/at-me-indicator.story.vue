<script setup lang="ts">
import { ref } from 'vue'
import { CONVERSATION_TYPE, GROUP_MEMBER_ROLE } from '@easemob-community/uikit-core'
import { useConversationStore } from '../../../store/conversation'
import { useGroupStore } from '../../../store/group'
import { useMessageStore } from '../../../store/message'
import UIKitProvider from '../../../containers/uikit-provider/uikit-provider.vue'
import AtMeIndicator from './at-me-indicator.vue'

const logs: string[] = []
const logText = ref('')

function log(event: string, payload?: string) {
  logs.unshift(`${event}${payload ? `: ${payload}` : ''}`)
  // story 环境直接刷新日志展示
  logText.value = [...logs].slice(0, 8).join('\n')
}

/** 注入 mock 数据：群会话 + @我记录 + 群成员 */
function injectMockData() {
  const cvsStore = useConversationStore()
  const msgStore = useMessageStore()
  const groupStore = useGroupStore()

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

  // 登记两条未处理的@我消息，胶囊显示计数 2
  msgStore.addAtMeMessage(groupId, 'msg_atme_1')
  msgStore.addAtMeMessage(groupId, 'msg_atme_2')

  groupStore.setGroupMembers(groupId, [
    { userId: 'u_liubing', nickname: '刘斌', role: GROUP_MEMBER_ROLE.OWNER } as any,
    { userId: 'u_gonglongfei', nickname: '龚龙飞', avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=GLF' } as any,
    { userId: 'u_zanghao', nickname: '臧昊' } as any,
    { userId: 'u_zouliang', nickname: '邹亮', avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=ZL' } as any,
  ])
}

injectMockData()
</script>

<template>
  <Story title="Modules/AtMeIndicator">
    <Variant title="默认（悬停展开成员面板）">
      <div style="position: relative; height: 320px; padding: 16px; background: var(--uikit-bg-secondary, #f5f6f7);">
        <UIKitProvider :auto-init="false">
          <div style="position: absolute; top: 16px; right: 16px;">
            <AtMeIndicator
              @locate="() => log('locate')"
              @member-click="m => log('member-click', m.userId)"
              @view-all-members="() => log('view-all-members')"
            />
          </div>
          <p style="color: var(--uikit-text-secondary); font-size: var(--uikit-font-size-12);">
            PC 悬停胶囊展开面板；点击胶囊触发 locate 定位。
          </p>
        </UIKitProvider>
      </div>
    </Variant>

    <Variant title="含群看板插槽（#board）">
      <div style="position: relative; height: 320px; padding: 16px; background: var(--uikit-bg-secondary, #f5f6f7);">
        <UIKitProvider :auto-init="false">
          <div style="position: absolute; top: 16px; right: 16px;">
            <AtMeIndicator @locate="() => log('locate')">
              <template #board>
                <button
                  type="button"
                  style="display: flex; width: 100%; gap: 6px; align-items: center; padding: 8px; border: none; border-radius: 8px; background: none; font-size: var(--uikit-font-size-12); color: var(--uikit-text-primary); cursor: pointer; text-align: left;"
                  @click="log('board-click')"
                >
                  <span style="font-weight: var(--uikit-font-weight-medium);">群看板</span>
                  <span style="color: var(--uikit-text-secondary);">边聊边看工作进展</span>
                </button>
              </template>
            </AtMeIndicator>
          </div>
        </UIKitProvider>
      </div>
    </Variant>

    <Variant title="限制成员预览条数（max = 2）">
      <div style="position: relative; height: 320px; padding: 16px; background: var(--uikit-bg-secondary, #f5f6f7);">
        <UIKitProvider :auto-init="false">
          <div style="position: absolute; top: 16px; right: 16px;">
            <AtMeIndicator :max-member-preview="2" @locate="() => log('locate')" />
          </div>
        </UIKitProvider>
      </div>
    </Variant>
  </Story>
</template>
