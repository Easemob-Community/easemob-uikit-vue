// @vitest-environment jsdom
import { createApp, h, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONVERSATION_TYPE } from '@easemob-community/uikit-core'
import AtMeIndicator from './at-me-indicator.vue'

vi.mock('../../../composables/use-chat', async () => {
  const { ref } = await import('vue')
  return {
    useChat: () => ({
      currentConversation: ref({ id: 'group-1', type: CONVERSATION_TYPE.GROUPCHAT }),
    }),
  }
})

vi.mock('../../../composables/use-uikit', () => ({
  useUIKit: () => ({
    stores: {
      message: {
        getAtMeMessages: () => ['msg-1'],
      },
      group: {
        getGroupMembers: () => [],
      },
    },
  }),
}))

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

function mountAtMeIndicator() {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
  const locate = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(AtMeIndicator, { onLocate: locate }),
  })
  app.mount(host)
  return { locate }
}

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.unstubAllGlobals()
})

describe('atMeIndicator', () => {
  it('触屏点击直接定位，不展开成员面板', async () => {
    const { locate } = mountAtMeIndicator()
    await nextTick()

    host!.querySelector<HTMLButtonElement>('.at-me-indicator__pill')!.click()
    await nextTick()

    expect(locate).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.at-me-indicator__panel')).toBeNull()
  })
})
