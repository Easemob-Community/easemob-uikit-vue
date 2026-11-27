// @vitest-environment jsdom
import { createApp, h, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TextMessageType } from '../../../store/message'
import TextMessage from './text-message.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.restoreAllMocks()
})

function makeMessage(content: string, emAtList: unknown): TextMessageType {
  return {
    msgServerId: 'server-1',
    msgLocalId: 'local-1',
    from: 'alice',
    to: 'group-1',
    sender: { userId: 'alice', nickname: 'Alice' },
    conversationId: 'group-1',
    conversationType: 'groupChat',
    type: 'text',
    sendStatus: 'sent',
    ext: { em_at_list: emAtList },
    timestamp: 1,
    body: { content },
    isSelf: false,
    status: 'sent',
  }
}

function mountText(message: TextMessageType) {
  const mentionClick = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(TextMessage, { message, onMentionClick: mentionClick }),
  })
  app.use(createPinia())
  app.mount(host)
  return { mentionClick }
}

describe('text message mentions', () => {
  it('全员字符串 ext 生成高亮并在点击时传出 All', async () => {
    const { mentionClick } = mountText(makeMessage('@所有人 请查收', 'All'))
    await nextTick()

    const mention = host!.querySelector<HTMLElement>('.text-message__mention')
    expect(mention?.textContent).toBe('@所有人')
    mention!.click()

    expect(mentionClick).toHaveBeenCalledWith('All')
  })

  it('普通成员数组保留既有高亮和点击参数', async () => {
    const { mentionClick } = mountText(makeMessage('@Alice 请查收', ['alice']))
    await nextTick()

    const mention = host!.querySelector<HTMLElement>('.text-message__mention')
    expect(mention?.textContent).toBe('@Alice')
    mention!.click()

    expect(mentionClick).toHaveBeenCalledWith('Alice')
  })

  it('mention 消息中的链接仍按链接分片渲染', async () => {
    mountText(makeMessage('@所有人 查看 https://example.com', 'ALL'))
    await nextTick()

    const link = host!.querySelector<HTMLAnchorElement>('a.text-message__link')
    expect(link?.textContent).toBe('https://example.com')
    expect(link?.href).toBe('https://example.com/')
  })
})
