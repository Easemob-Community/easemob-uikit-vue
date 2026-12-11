// @vitest-environment jsdom
import { createApp, h, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MentionContact } from '../types'

const useUserInfo = vi.fn()

vi.mock('../../../composables/use-user-info', () => ({
  useUserInfo: (...args: unknown[]) => useUserInfo(...args),
}))

import MentionPickerItem from './mention-picker-item.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

beforeEach(() => {
  useUserInfo.mockReset()
})

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
})

function mountItem(contact: MentionContact) {
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(MentionPickerItem, { contact }),
  })
  app.use(createPinia())
  app.mount(host)
}

describe('MentionPickerItem', () => {
  it('普通成员使用 useUserInfo 返回的昵称和头像', () => {
    useUserInfo.mockReturnValue({
      displayName: ref('用户昵称'),
      avatarUrl: ref('https://example.com/avatar.png'),
    })

    mountItem({ userId: 'user-1', name: 'user-1' })

    expect(useUserInfo).toHaveBeenCalledWith(
      expect.any(Function),
      ['nickname', 'avatarUrl'],
      { source: 'mention-picker', subscribe: false },
    )
    expect(host?.textContent).toContain('用户昵称')
    expect(host?.querySelector('img')?.getAttribute('src')).toBe('https://example.com/avatar.png')
  })

  it('外部备注优先于用户资料昵称', () => {
    useUserInfo.mockReturnValue({
      displayName: ref('资料昵称'),
      avatarUrl: ref(undefined),
    })

    mountItem({ userId: 'user-1', name: '资料昵称', remark: '业务备注' })

    expect(host?.querySelector('.uikit-cell__title')?.textContent).toBe('业务备注')
  })

  it('资料缺失时回落到原联系人名称和头像', () => {
    useUserInfo.mockReturnValue({
      displayName: ref('user-1'),
      avatarUrl: ref(undefined),
    })

    mountItem({
      userId: 'user-1',
      name: '接口昵称',
      avatar: 'https://example.com/fallback.png',
    })

    expect(host?.textContent).toContain('接口昵称')
    expect(host?.querySelector('img')?.getAttribute('src')).toBe('https://example.com/fallback.png')
  })

  it('全员特殊项不请求用户资料并保留配置文案', () => {
    useUserInfo.mockReturnValue({
      displayName: ref(''),
      avatarUrl: ref(undefined),
    })

    mountItem({ userId: 'All', name: '所有人', isAll: true })

    const target = useUserInfo.mock.calls[0]?.[0] as () => string | undefined
    expect(target()).toBeUndefined()
    expect(host?.textContent).toContain('所有人')
  })
})
