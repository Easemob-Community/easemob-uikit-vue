import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGroup } from '../use-group'

const mocks = vi.hoisted(() => ({
  leaveGroup: vi.fn(),
  destroyGroup: vi.fn(),
  deleteConversation: vi.fn(),
  clearConversationMessages: vi.fn(),
  setLifecycle: vi.fn(),
  client: {
    client: null as { deleteConversationOnGroupDestroyed?: boolean } | null,
  },
}))

vi.mock('@easemob-community/uikit-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@easemob-community/uikit-core')>()
  return {
    ...actual,
    useLocale: () => ({ t: (key: string) => key }),
  }
})

vi.mock('../use-uikit', () => ({
  useUIKit: () => ({
    domains: {
      group: {
        leaveGroup: mocks.leaveGroup,
        destroyGroup: mocks.destroyGroup,
      },
    },
    stores: {
      client: mocks.client,
      conversation: {
        currentConversationId: 'other-cvs',
        deleteConversation: mocks.deleteConversation,
        setGroupConversationLifecycle: mocks.setLifecycle,
      },
      message: {
        clearConversationMessages: mocks.clearConversationMessages,
      },
      group: {},
    },
  }),
}))

function expectNoCleanup() {
  expect(mocks.deleteConversation).not.toHaveBeenCalled()
  expect(mocks.clearConversationMessages).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leaveGroup.mockResolvedValue(undefined)
  mocks.destroyGroup.mockResolvedValue(undefined)
  mocks.client.client = null
})

describe('useGroup 群生命周期会话保留', () => {
  it('退群成功后写入 left 并保留会话与消息', async () => {
    await useGroup().leaveGroup('g1')

    expect(mocks.leaveGroup).toHaveBeenCalledWith('g1')
    expect(mocks.setLifecycle).toHaveBeenCalledWith('g1', 'left', 'local-action')
    expectNoCleanup()
  })

  it.each([false, undefined])('解散配置为 %s 时写入 destroyed 且保留会话', async (deleteConversationOnGroupDestroyed) => {
    mocks.client.client = { deleteConversationOnGroupDestroyed }

    await useGroup().destroyGroup('g1')

    expect(mocks.setLifecycle).toHaveBeenCalledWith('g1', 'destroyed', 'local-action')
    expectNoCleanup()
  })

  it('显式开启旧解散删除配置时仍执行兼容清理', async () => {
    mocks.client.client = { deleteConversationOnGroupDestroyed: true }

    await useGroup().destroyGroup('g1')

    expect(mocks.setLifecycle).toHaveBeenCalledWith('g1', 'destroyed', 'local-action')
    expect(mocks.deleteConversation).toHaveBeenCalledWith('g1')
    expect(mocks.clearConversationMessages).toHaveBeenCalledWith('g1')
  })

  it.each(['leaveGroup', 'destroyGroup'] as const)('%s 失败时不写终态且保留会话', async (method) => {
    mocks[method].mockRejectedValueOnce(new Error('network failed'))

    await expect(useGroup()[method]('g1')).rejects.toThrow('network failed')
    expect(mocks.setLifecycle).not.toHaveBeenCalled()
    expectNoCleanup()
  })
})
