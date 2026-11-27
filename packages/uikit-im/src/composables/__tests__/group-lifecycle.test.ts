import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGroup } from '../use-group'

const mocks = vi.hoisted(() => ({
  leaveGroup: vi.fn(),
  destroyGroup: vi.fn(),
  deleteConversation: vi.fn(),
  clearConversationMessages: vi.fn(),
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
      },
      message: {
        clearConversationMessages: mocks.clearConversationMessages,
      },
      group: {},
    },
  }),
}))

function expectCleanup() {
  expect(mocks.deleteConversation).toHaveBeenCalledOnce()
  expect(mocks.deleteConversation).toHaveBeenCalledWith('g1')
  expect(mocks.clearConversationMessages).toHaveBeenCalledOnce()
  expect(mocks.clearConversationMessages).toHaveBeenCalledWith('g1')
  expect(mocks.deleteConversation.mock.invocationCallOrder[0])
    .toBeLessThan(mocks.clearConversationMessages.mock.invocationCallOrder[0]!)
}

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

describe('useGroup 群生命周期会话清理', () => {
  it('退群成功后只清理目标群，不读取或清理其他当前会话', async () => {
    await useGroup().leaveGroup('g1')

    expect(mocks.leaveGroup).toHaveBeenCalledWith('g1')
    expectCleanup()
    expect(mocks.leaveGroup.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.deleteConversation.mock.invocationCallOrder[0]!)
  })

  it.each([true, undefined])('解散配置为 %s 时清理目标群会话', async (deleteConversationOnGroupDestroyed) => {
    mocks.client.client = { deleteConversationOnGroupDestroyed }

    await useGroup().destroyGroup('g1')

    expect(mocks.destroyGroup).toHaveBeenCalledWith('g1')
    expectCleanup()
    expect(mocks.destroyGroup.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.deleteConversation.mock.invocationCallOrder[0]!)
  })

  it('显式配置解散后保留会话时不清理', async () => {
    mocks.client.client = { deleteConversationOnGroupDestroyed: false }

    await useGroup().destroyGroup('g1')

    expect(mocks.destroyGroup).toHaveBeenCalledWith('g1')
    expectNoCleanup()
  })

  it.each(['leaveGroup', 'destroyGroup'] as const)('%s 失败时保留会话并向外抛错', async (method) => {
    mocks[method].mockRejectedValueOnce(new Error('network failed'))

    await expect(useGroup()[method]('g1')).rejects.toThrow('network failed')
    expectNoCleanup()
  })
})
