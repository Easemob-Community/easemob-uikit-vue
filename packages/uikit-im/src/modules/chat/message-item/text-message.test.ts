// @vitest-environment jsdom
import { createApp, h, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TextMessageType } from '../../../store/message'
import TextMessage from './text-message.vue'
import textMessageStyles from './text-message.vue?vue&type=style&index=0&scoped=true&lang.css?inline'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  vi.restoreAllMocks()
})

function makeMessage(
  content: string,
  emAtList: unknown,
  emAtMentions?: Array<{ userId: string, name: string }>,
): TextMessageType {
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
    ext: {
      em_at_list: emAtList,
      ...(emAtMentions ? { em_at_mentions: emAtMentions } : {}),
    },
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

  it('旧单成员消息点击时回落到 em_at_list 中的真实用户 ID', async () => {
    const { mentionClick } = mountText(makeMessage('@Alice 请查收', ['alice']))
    await nextTick()

    const mention = host!.querySelector<HTMLElement>('.text-message__mention')
    expect(mention?.textContent).toBe('@Alice')
    mention!.click()

    expect(mentionClick).toHaveBeenCalledWith('alice')
  })

  it('新消息按展示名映射真实用户 ID，不依赖正文和列表顺序一致', async () => {
    const mentions = [
      { userId: 'alice', name: 'Alice' },
      { userId: 'bob', name: 'Bob' },
    ]
    const { mentionClick } = mountText(makeMessage('@Bob 和 @Alice 请查收', ['alice', 'bob'], mentions))
    await nextTick()

    const elements = host!.querySelectorAll<HTMLElement>('.text-message__mention')
    expect(Array.from(elements, el => el.textContent)).toEqual(['@Bob', '@Alice'])
    elements[0]!.click()
    elements[1]!.click()

    expect(mentionClick).toHaveBeenNthCalledWith(1, 'bob')
    expect(mentionClick).toHaveBeenNthCalledWith(2, 'alice')
  })

  it('新消息中未匹配的 @ 保持普通文本，也不借用唯一成员 ID', async () => {
    const mentions = [{ userId: 'alice', name: 'Alice' }]
    const { mentionClick } = mountText(makeMessage('@Alice 联系 @Bob', ['alice'], mentions))
    await nextTick()

    const elements = host!.querySelectorAll<HTMLElement>('.text-message__mention')
    expect(Array.from(elements, el => el.textContent)).toEqual(['@Alice'])
    expect(host!.textContent).toContain('@Bob')
    elements[0]!.click()
    expect(mentionClick).toHaveBeenCalledWith('alice')
  })

  it('新消息支持含空格昵称和尾随标点', async () => {
    const mentions = [
      { userId: 'alice', name: 'Alice Smith' },
      { userId: 'bob', name: 'Bob' },
    ]
    const { mentionClick } = mountText(makeMessage('@Alice Smith, 和 @Bob', ['alice', 'bob'], mentions))
    await nextTick()

    const elements = host!.querySelectorAll<HTMLElement>('.text-message__mention')
    expect(Array.from(elements, el => el.textContent)).toEqual(['@Alice Smith', '@Bob'])
    elements[0]!.click()
    elements[1]!.click()
    expect(mentionClick).toHaveBeenNthCalledWith(1, 'alice')
    expect(mentionClick).toHaveBeenNthCalledWith(2, 'bob')
  })

  it('展示名互为前缀时按最长名称匹配', async () => {
    const mentions = [
      { userId: 'alice', name: 'Alice' },
      { userId: 'alice-2', name: 'Alice Smith' },
    ]
    const { mentionClick } = mountText(makeMessage('@Alice Smith 请查收', ['alice', 'alice-2'], mentions))
    await nextTick()

    const mention = host!.querySelector<HTMLElement>('.text-message__mention')
    expect(mention?.textContent).toBe('@Alice Smith')
    mention!.click()
    expect(mentionClick).toHaveBeenCalledWith('alice-2')
  })

  it('重复提及同一展示名时每次都回调同一个真实用户 ID', async () => {
    const mentions = [{ userId: 'alice', name: 'Alice' }]
    const { mentionClick } = mountText(makeMessage('@Alice 再 @Alice', ['alice'], mentions))
    await nextTick()

    const elements = host!.querySelectorAll<HTMLElement>('.text-message__mention')
    elements.forEach(el => el.click())

    expect(mentionClick).toHaveBeenCalledTimes(2)
    expect(mentionClick).toHaveBeenNthCalledWith(1, 'alice')
    expect(mentionClick).toHaveBeenNthCalledWith(2, 'alice')
  })

  it('相同展示名对应不同用户 ID 时不猜测身份', async () => {
    const mentions = [
      { userId: 'alice', name: 'Alice' },
      { userId: 'alice-2', name: 'Alice' },
    ]
    const { mentionClick } = mountText(makeMessage('@Alice 请查收', ['alice', 'alice-2'], mentions))
    await nextTick()

    host!.querySelector<HTMLElement>('.text-message__mention')!.click()

    expect(mentionClick).toHaveBeenCalledWith('Alice')
  })

  it('旧多成员消息缺少身份映射时保留展示名回调，不猜测用户 ID', async () => {
    const { mentionClick } = mountText(makeMessage('@Bob 和 @Alice 请查收', ['alice', 'bob']))
    await nextTick()

    const elements = host!.querySelectorAll<HTMLElement>('.text-message__mention')
    elements[0]!.click()
    elements[1]!.click()

    expect(mentionClick).toHaveBeenNthCalledWith(1, 'Bob')
    expect(mentionClick).toHaveBeenNthCalledWith(2, 'Alice')
  })

  it('mention 消息中的链接仍按链接分片渲染', async () => {
    mountText(makeMessage('@所有人 查看 https://example.com', 'ALL'))
    await nextTick()

    const link = host!.querySelector<HTMLAnchorElement>('a.text-message__link')
    expect(link?.textContent).toBe('https://example.com')
    expect(link?.href).toBe('https://example.com/')
  })
})

describe('text message line breaks', () => {
  it('普通文本保留消息中的换行展示', async () => {
    const style = document.createElement('style')
    expect(textMessageStyles.length).toBeGreaterThan(0)
    style.textContent = textMessageStyles
    document.head.appendChild(style)
    try {
      mountText(makeMessage('青浦区\n浦东新区\n闵行区', []))
      await nextTick()

      const content = host!.querySelector<HTMLElement>('.text-message__content')
      expect(content?.textContent).toBe('青浦区\n浦东新区\n闵行区')
      expect(window.getComputedStyle(content!).whiteSpace).toBe('pre-wrap')
    }
    finally {
      style.remove()
    }
  })
})
