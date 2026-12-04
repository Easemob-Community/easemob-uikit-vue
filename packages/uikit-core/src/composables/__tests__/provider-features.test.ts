// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CoreUIKitProvider from '../../containers/uikit-provider/uikit-provider.vue'

const mocks = vi.hoisted(() => ({
  features: null as { value: Record<string, unknown> } | null,
}))

vi.mock('../../composables/use-uikit', () => ({
  useCoreUIKitProvider: (_config: unknown, options: { features: { value: Record<string, unknown> } }) => {
    mocks.features = options.features
    return {
      h5: {
        visibleHeight: ref(0),
        viewportOffsetTop: ref(0),
      },
    }
  },
}))

vi.mock('../../composables/use-provider-side-effects', () => ({
  createUserInfoSubscriptionErrorHandler: vi.fn(),
  useProviderSideEffects: () => ({
    toastProps: {},
    enableNotification: false,
    notificationState: { list: [] },
    closeNotification: vi.fn(),
    handleNotificationClick: vi.fn(),
  }),
}))

function mountProvider(props: Record<string, unknown> = {}) {
  const host = document.createElement('div')
  const app = createApp({
    render: () => h(CoreUIKitProvider, { enableToast: false, ...props }),
  })
  app.mount(host)
  return app
}

describe('provider contact relationship policy', () => {
  beforeEach(() => {
    mocks.features = null
  })

  it('defaults to allowing non-contact single-chat messages', () => {
    const app = mountProvider()

    expect(mocks.features?.value.enableContactRelationshipCheck).toBe(false)
    app.unmount()
  })

  it('reactively enables contact relationship checks', async () => {
    const enabled = ref(false)
    const host = document.createElement('div')
    const app = createApp({
      setup: () => () => h(CoreUIKitProvider, {
        enableToast: false,
        enableContactRelationshipCheck: enabled.value,
      }),
    })
    app.mount(host)

    enabled.value = true
    await nextTick()

    expect(mocks.features?.value.enableContactRelationshipCheck).toBe(true)
    app.unmount()
  })
})
