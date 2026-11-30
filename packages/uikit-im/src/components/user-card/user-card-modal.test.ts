// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CORE_UIKIT_CONTEXT_KEY, useClientStore, usePresenceStore, useUserInfoStore } from '@easemob-community/uikit-core'
import type { CoreUIKitContext } from '@easemob-community/uikit-core'
import { UIKIT_CONTEXT_KEY } from '../../composables/use-uikit'
import type { UIKitContext } from '../../composables/use-uikit'
import { useContactStore } from '../../store/contact'
import UserCardModal from './user-card-modal.vue'

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  document.body.querySelectorAll('.uikit-popup').forEach(element => element.remove())
  app = undefined
  host = undefined
  vi.restoreAllMocks()
})

function actionLabels() {
  return Array.from(document.body.querySelectorAll('.user-card__action-label'))
    .map(element => element.textContent)
}

function mountUserCard(options: {
  contact?: boolean
  props?: Record<string, unknown>
  features?: Record<string, unknown>
} = {}) {
  const pinia = createPinia()
  const stores = {
    client: useClientStore(pinia),
    contact: useContactStore(pinia),
    presence: usePresenceStore(pinia),
    userInfo: useUserInfoStore(pinia),
  }
  stores.userInfo.setUserInfo({ userId: 'u_test', nickname: 'Test User' })
  if (options.contact !== false) {
    stores.contact.addContact({
      userId: 'u_test',
      name: 'Test User',
      remark: 'Test Remark',
    })
  }

  const features = {
    enableContact: true,
    enableBlocklist: true,
    enablePresence: false,
    enableUserInfo: false,
    enableUserInfoSubscription: false,
    ...options.features,
  }
  const client = ref(undefined)
  const h5 = {
    viewport: { width: ref(1024), height: ref(768) },
    visibleHeight: ref(768),
    viewportOffsetTop: ref(0),
    isMobile: ref(false),
    keyboardHeight: ref(0),
    isKeyboardOpen: ref(false),
    safeAreaInsets: ref({ top: 0, right: 0, bottom: 0, left: 0 }),
  }
  const show = ref(true)
  const sendMessage = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(UserCardModal, {
      'show': show.value,
      'userId': 'u_test',
      'onUpdate:show': (value: boolean) => show.value = value,
      'onSend-message': sendMessage,
      ...options.props,
    }),
  })
  app.use(pinia)
  app.provide(CORE_UIKIT_CONTEXT_KEY, {
    client,
    stores,
    features,
    h5,
  } as unknown as CoreUIKitContext)
  app.provide(UIKIT_CONTEXT_KEY, {
    client,
    stores,
    features,
    h5,
  } as unknown as UIKitContext)
  app.mount(host)
  return { sendMessage, show }
}

describe('user card modal action visibility', () => {
  it('默认保留好友名片的既有操作入口', async () => {
    mountUserCard()
    await nextTick()

    expect(document.body.querySelector('.user-card-modal__alias')).not.toBeNull()
    expect(actionLabels()).toEqual(['发消息', '拉黑联系人', '删除联系人'])
  })

  it('默认保留陌生人名片的加好友入口', async () => {
    mountUserCard({ contact: false })
    await nextTick()

    expect(actionLabels()).toEqual(['加好友', '拉黑'])
  })

  it('好友名片关闭备注、拉黑和删除后只保留发消息', async () => {
    const { sendMessage, show } = mountUserCard({
      props: {
        showAlias: false,
        showBlockAction: false,
        showDeleteAction: false,
      },
    })
    await nextTick()

    expect(document.body.querySelector('.user-card-modal__alias')).toBeNull()
    expect(actionLabels()).toEqual(['发消息'])

    document.body.querySelector<HTMLElement>('.user-card__action')!.click()
    expect(sendMessage).toHaveBeenCalledWith('u_test')
    expect(show.value).toBe(false)
  })

  it('陌生人名片可关闭加好友与拉黑入口', async () => {
    mountUserCard({
      contact: false,
      props: {
        showAddContactAction: false,
        showBlockAction: false,
      },
    })
    await nextTick()

    expect(actionLabels()).toEqual([])
  })

  it('局部开关不能绕过 Provider 全局能力开关', async () => {
    mountUserCard({
      props: {
        showBlockAction: true,
        showDeleteAction: true,
      },
      features: {
        enableBlocklist: false,
        enableContact: false,
      },
    })
    await nextTick()

    expect(actionLabels()).toEqual(['发消息'])
  })

  it('无好友与黑名单能力时陌生人不显示操作', async () => {
    mountUserCard({
      contact: false,
      features: {
        enableContact: false,
        enableBlocklist: false,
      },
    })
    await nextTick()

    expect(actionLabels()).toEqual([])
  })

  it('无好友体系时陌生人仍保留既有黑名单操作', async () => {
    mountUserCard({
      contact: false,
      features: {
        enableContact: false,
      },
    })
    await nextTick()

    expect(actionLabels()).toEqual(['拉黑'])
  })
})
