// @vitest-environment jsdom
import { createApp, h, nextTick, reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationInputRestriction } from '../../composables/conversation-send-policy'
import RestrictionBar from './conversation-restriction-bar.vue'

const mocks = vi.hoisted(() => ({
  deleteConversation: vi.fn(),
  addContact: vi.fn(),
  showToast: vi.fn(),
}))

vi.mock('../../composables/use-conversation', () => ({
  useConversation: () => ({ deleteConversation: mocks.deleteConversation }),
}))
vi.mock('../../composables/use-contact', () => ({
  useContact: () => ({ addContact: mocks.addContact }),
}))
vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    useLocale: () => ({ t: (key: string, fallback?: string) => fallback || key }),
    useToast: () => ({ show: mocks.showToast }),
    EmButton: {
      props: ['disabled'],
      emits: ['click'],
      template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>',
    },
    EmModal: {
      props: ['show'],
      emits: ['confirm'],
      template: '<div v-if="show" class="delete-confirm"><button class="confirm-delete" @click="$emit(\'confirm\')">Confirm</button></div>',
    },
  }
})

function mountBar(restriction: ConversationInputRestriction) {
  const host = document.createElement('div')
  const app = createApp({
    render: () => h('div', [
      h('div', { class: 'history' }, 'history messages'),
      h(RestrictionBar, { restriction, conversationId: 'target-1' }),
    ]),
  })
  app.mount(host)
  return { app, host }
}

async function flush() {
  await Promise.resolve()
  await nextTick()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.deleteConversation.mockResolvedValue(undefined)
  mocks.addContact.mockResolvedValue(undefined)
})

describe('conversation restriction bar', () => {
  it.each([
    ['left', '已退出群聊，仅可查看历史消息'],
    ['removed', '你已被移出群聊，仅可查看历史消息'],
    ['destroyed', '群聊已解散，仅可查看历史消息'],
    ['notMember', '你已不在该群聊，仅可查看历史消息'],
  ] as const)('shows the read-only explanation for %s', (status, text) => {
    const { app, host } = mountBar({ kind: 'group', status })

    expect(host.textContent).toContain(text)
    expect(host.querySelector('.history')).not.toBeNull()
    app.unmount()
  })

  it('sends a contact request without assuming friendship was established', async () => {
    const { app, host } = mountBar({ kind: 'contact', userId: 'peer-1' })
    const button = host.querySelector<HTMLButtonElement>('.restriction-bar__primary')!

    button.click()
    await flush()
    await vi.waitFor(() => {
      expect(host.textContent).toContain('好友申请已发送')
    })

    expect(mocks.addContact).toHaveBeenCalledWith('peer-1')
    expect(host.textContent).toContain('添加好友后才能发送消息')
    expect(host.querySelector<HTMLButtonElement>('.restriction-bar__primary')?.disabled).toBe(true)
    app.unmount()
  })

  it('resets request state when switching to another non-contact', async () => {
    const state = reactive({ userId: 'peer-a' })
    const host = document.createElement('div')
    const app = createApp({
      setup: () => () => h(RestrictionBar, {
        restriction: { kind: 'contact', userId: state.userId },
        conversationId: state.userId,
      }),
    })
    app.mount(host)
    host.querySelector<HTMLButtonElement>('.restriction-bar__primary')!.click()
    await vi.waitFor(() => expect(host.textContent).toContain('好友申请已发送'))

    state.userId = 'peer-b'
    await nextTick()

    expect(host.querySelector<HTMLButtonElement>('.restriction-bar__primary')?.disabled).toBe(false)
    expect(host.querySelector('.restriction-bar__primary')?.textContent).toContain('添加好友')
    app.unmount()
  })

  it('allows hiding the restriction content without changing the send policy', () => {
    const host = document.createElement('div')
    const app = createApp({
      render: () => h(RestrictionBar, {
        restriction: { kind: 'group', status: 'removed' },
        conversationId: 'target-1',
        config: { show: false },
      }),
    })
    app.mount(host)

    expect(host.querySelector('.conversation-restriction-bar')).toBeNull()
    app.unmount()
  })

  it('allows custom restriction copy', () => {
    const host = document.createElement('div')
    const app = createApp({
      render: () => h(RestrictionBar, {
        restriction: { kind: 'group', status: 'removed' },
        conversationId: 'target-1',
        config: {
          renderText: (context: { conversationId: string }) => `Custom copy for ${context.conversationId}`,
        },
      }),
    })
    app.mount(host)

    expect(host.textContent).toContain('Custom copy for target-1')
    expect(host.textContent).not.toContain('你已被移出群聊，仅可查看历史消息')
    app.unmount()
  })
})
