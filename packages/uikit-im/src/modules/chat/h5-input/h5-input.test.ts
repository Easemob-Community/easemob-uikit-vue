// @vitest-environment jsdom
import { createApp, h, nextTick, ref } from 'vue'
import { useToast } from '@easemob-community/uikit-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../../locale'
import type { ChatConfig } from '../types'
import H5Input from './h5-input.vue'

const MP4_MIME = ['video', 'mp4'].join('/')

let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement | undefined

afterEach(() => {
  app?.unmount()
  host?.remove()
  app = undefined
  host = undefined
  useToast().hide()
  vi.restoreAllMocks()
})

function mountInput(props: { keyboardHeight?: number } = {}) {
  const inputRef = ref<InstanceType<typeof H5Input>>()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(H5Input, {
      ...props,
      ref: inputRef,
      config: { autoFocus: false },
    }),
  })
  app.mount(host)
  return inputRef
}

describe('h5 input focus', () => {
  it('恢复草稿时只设置文本，不聚焦输入框', async () => {
    const inputRef = mountInput()
    const textarea = host!.querySelector<HTMLTextAreaElement>('textarea')!
    const focus = vi.spyOn(textarea, 'focus')

    inputRef.value?.setText('已有草稿', false)
    await nextTick()

    expect(textarea.value).toBe('已有草稿')
    expect(focus).not.toHaveBeenCalled()
  })

  it('主动设置文本时保持聚焦行为', async () => {
    const inputRef = mountInput()
    const textarea = host!.querySelector<HTMLTextAreaElement>('textarea')!
    const focus = vi.spyOn(textarea, 'focus')

    inputRef.value?.setText('重新编辑')
    await nextTick()

    expect(focus).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(textarea)
  })

  it('语音模式下主动设置文本时切回文本输入框', async () => {
    const inputRef = mountInput()
    host!.querySelector<HTMLButtonElement>('.h5-input__icon-btn')!.click()
    await nextTick()

    expect(host!.querySelector('textarea')).toBeNull()
    expect(host!.querySelector('.h5-input__voice-btn')).not.toBeNull()

    inputRef.value?.setText('重新编辑')
    await nextTick()

    const textarea = host!.querySelector<HTMLTextAreaElement>('textarea')!
    expect(textarea.value).toBe('重新编辑')
    expect(document.activeElement).toBe(textarea)
    expect(host!.querySelector('.h5-input__voice-btn')).toBeNull()
  })

  it('语音模式下恢复草稿时不主动切换输入模式', async () => {
    const inputRef = mountInput()
    host!.querySelector<HTMLButtonElement>('.h5-input__icon-btn')!.click()
    await nextTick()

    inputRef.value?.setText('已有草稿', false)
    await nextTick()

    expect(host!.querySelector('textarea')).toBeNull()
    expect(host!.querySelector('.h5-input__voice-btn')).not.toBeNull()
    expect(inputRef.value?.getText()).toBe('已有草稿')
  })
})

describe('h5 input bottom spacing', () => {
  it('键盘高度不转换成输入根节点的底部 padding', () => {
    mountInput({ keyboardHeight: 320 })
    const root = host!.querySelector<HTMLElement>('.h5-input')!

    expect(root.style.paddingBottom).toBe('')
  })
})

interface SendFileCall {
  type: 'image' | 'file' | 'video' | Array<'image' | 'file' | 'video'>
  files: FileList | File[]
}

function mountMediaInput(config: ChatConfig['input'] = {}, initialConversationId?: string) {
  const sendFileCalls: SendFileCall[] = []
  const conversationId = ref(initialConversationId)
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(H5Input, {
      config: { autoFocus: false, ...config },
      conversationId: conversationId.value,
      onSendFile: (type: SendFileCall['type'], files: SendFileCall['files']) => {
        sendFileCalls.push({ type, files })
      },
    }),
  })
  app.mount(host)
  return {
    sendFileCalls,
    setConversationId: (value: string) => {
      conversationId.value = value
    },
  }
}

async function openMorePanel() {
  const buttons = Array.from(host!.querySelectorAll<HTMLButtonElement>('.h5-input__icon-btn'))
  buttons[buttons.length - 1].click()
  await nextTick()
  return Array.from(host!.querySelectorAll<HTMLElement>('.h5-input__more-item'))
}

describe('h5 input media selection', () => {
  it('声明混合相册、后置拍摄、后置录像和通用文件选择', () => {
    mountMediaInput()
    const [album, camera, video, file] = Array.from(host!.querySelectorAll<HTMLInputElement>('input[type="file"]'))

    expect(album.getAttribute('accept')).toBe('image/*,video/*')
    expect(album.multiple).toBe(true)
    expect(album.hasAttribute('capture')).toBe(false)
    expect(camera.getAttribute('accept')).toBe('image/*')
    expect(camera.getAttribute('capture')).toBe('environment')
    expect(camera.multiple).toBe(false)
    expect(video.getAttribute('accept')).toBe('video/*')
    expect(video.getAttribute('capture')).toBe('environment')
    expect(video.multiple).toBe(false)
    expect(file.hasAttribute('accept')).toBe(false)
    expect(file.hasAttribute('capture')).toBe(false)
    expect(file.multiple).toBe(false)
  })

  it('混合相册按选择顺序发出单个带逐文件类型的批次', async () => {
    const { sendFileCalls } = mountMediaInput()
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!
    const image = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
    const video = new File(['video'], 'clip.mp4', { type: MP4_MIME })
    const document = new File(['document'], 'notes.txt', { type: 'text/plain' })
    Object.defineProperty(input, 'files', { value: [image, video, document], configurable: true })

    input.dispatchEvent(new Event('change'))
    await nextTick()

    expect(sendFileCalls).toHaveLength(1)
    expect(sendFileCalls[0].type).toEqual(['image', 'video', 'file'])
    expect(Array.from(sendFileCalls[0].files)).toEqual([image, video, document])
  })

  it('未配置接管时四个入口在原点击调用栈中打开原生选择器', async () => {
    mountMediaInput()
    const inputs = Array.from(host!.querySelectorAll<HTMLInputElement>('input[type="file"]'))
    const clickSpies = inputs.map(input => vi.spyOn(input, 'click').mockImplementation(() => {}))
    const items = await openMorePanel()

    items.forEach((item, index) => {
      item.dispatchEvent(new MouseEvent('click'))
      expect(clickSpies[index]).toHaveBeenCalledTimes(1)
    })
  })

  it('只接管视频入口，其他入口仍同步使用原生选择器', async () => {
    const handler = vi.fn(async () => [])
    const { sendFileCalls } = mountMediaInput({ mediaPicker: { video: handler } })
    const inputs = Array.from(host!.querySelectorAll<HTMLInputElement>('input[type="file"]'))
    const clickSpies = inputs.map(input => vi.spyOn(input, 'click').mockImplementation(() => {}))
    let items = await openMorePanel()

    items[2].dispatchEvent(new MouseEvent('click'))
    expect(handler).toHaveBeenCalledWith({
      source: 'video',
      accept: 'video/*',
      multiple: false,
      capture: 'environment',
    })
    expect(clickSpies[2]).not.toHaveBeenCalled()
    await nextTick()
    await Promise.resolve()

    expect(sendFileCalls).toEqual([])
    expect(useToast().state.value.visible).toBe(false)
    expect(host!.querySelector('.h5-input__more-grid')).toBeNull()

    items = await openMorePanel()
    for (const index of [0, 1, 3]) {
      items[index].dispatchEvent(new MouseEvent('click'))
      expect(clickSpies[index]).toHaveBeenCalledTimes(1)
    }
  })

  it('接管函数返回文件时按入口类型发送并关闭更多面板', async () => {
    const file = new File(['video'], 'recorded.mp4', { type: MP4_MIME })
    const handler = vi.fn(async () => [file])
    const { sendFileCalls } = mountMediaInput({ mediaPicker: { video: handler } })
    const videoInput = host!.querySelectorAll<HTMLInputElement>('input[type="file"]')[2]
    const nativeClick = vi.spyOn(videoInput, 'click').mockImplementation(() => {})
    const items = await openMorePanel()

    items[2].dispatchEvent(new MouseEvent('click'))
    await nextTick()
    await Promise.resolve()

    expect(nativeClick).not.toHaveBeenCalled()
    expect(sendFileCalls).toHaveLength(1)
    expect(sendFileCalls[0].type).toBe('video')
    expect(Array.from(sendFileCalls[0].files)).toEqual([file])
    expect(host!.querySelector('.h5-input__more-grid')).toBeNull()
  })

  it('接管失败时不发送、不回落原生选择器并提示选择失败', async () => {
    const handler = vi.fn(async () => {
      throw new Error('permission denied')
    })
    const { sendFileCalls } = mountMediaInput({ mediaPicker: { video: handler } })
    const videoInput = host!.querySelectorAll<HTMLInputElement>('input[type="file"]')[2]
    const nativeClick = vi.spyOn(videoInput, 'click').mockImplementation(() => {})
    const items = await openMorePanel()

    items[2].dispatchEvent(new MouseEvent('click'))
    await nextTick()
    await Promise.resolve()
    await Promise.resolve()

    expect(nativeClick).not.toHaveBeenCalled()
    expect(sendFileCalls).toEqual([])
    expect(useToast().state.value.visible).toBe(true)
    expect(useToast().state.value.message).toBe('选择失败，请重试')
  })

  it('原生选择完成后清空 input value 以允许重复选择同一文件', async () => {
    mountMediaInput()
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!
    const file = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    Object.defineProperty(input, 'value', { value: 'C:\\fakepath\\photo.jpg', writable: true, configurable: true })

    input.dispatchEvent(new Event('change'))
    await nextTick()

    expect(input.value).toBe('')
  })

  it('异步接管返回前切换会话时丢弃来源会话的选择结果', async () => {
    let resolvePicker!: (files: File[]) => void
    const handler = vi.fn(() => new Promise<File[]>((resolve) => {
      resolvePicker = resolve
    }))
    const { sendFileCalls, setConversationId } = mountMediaInput(
      { mediaPicker: { video: handler } },
      'conversation-a',
    )
    const items = await openMorePanel()
    items[2].dispatchEvent(new MouseEvent('click'))
    expect(handler).toHaveBeenCalledOnce()

    setConversationId('conversation-b')
    await nextTick()
    resolvePicker([new File(['video'], 'recorded.mp4', { type: MP4_MIME })])
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(sendFileCalls).toEqual([])
  })

  it('组件卸载后丢弃仍在等待的接管结果', async () => {
    let resolvePicker!: (files: File[]) => void
    const handler = vi.fn(() => new Promise<File[]>((resolve) => {
      resolvePicker = resolve
    }))
    const { sendFileCalls } = mountMediaInput(
      { mediaPicker: { video: handler } },
      'conversation-a',
    )
    const items = await openMorePanel()
    items[2].dispatchEvent(new MouseEvent('click'))
    expect(handler).toHaveBeenCalledOnce()

    app!.unmount()
    resolvePicker([new File(['video'], 'recorded.mp4', { type: MP4_MIME })])
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(sendFileCalls).toEqual([])
  })

  it('外部接管等待期间从 A 切到 B 再切回 A 仍丢弃旧结果', async () => {
    let resolvePicker!: (files: File[]) => void
    const handler = vi.fn(() => new Promise<File[]>((resolve) => {
      resolvePicker = resolve
    }))
    const { sendFileCalls, setConversationId } = mountMediaInput(
      { mediaPicker: { video: handler } },
      'conversation-a',
    )
    const items = await openMorePanel()
    items[2].dispatchEvent(new MouseEvent('click'))

    setConversationId('conversation-b')
    await nextTick()
    setConversationId('conversation-a')
    await nextTick()
    resolvePicker([new File(['video'], 'recorded.mp4', { type: MP4_MIME })])
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(sendFileCalls).toEqual([])
  })

  it('外部接管等待期间切换会话后不在新会话显示旧请求错误', async () => {
    let rejectPicker!: (error: Error) => void
    const handler = vi.fn(() => new Promise<File[]>((_, reject) => {
      rejectPicker = reject
    }))
    const { sendFileCalls, setConversationId } = mountMediaInput(
      { mediaPicker: { video: handler } },
      'conversation-a',
    )
    const items = await openMorePanel()
    items[2].dispatchEvent(new MouseEvent('click'))

    setConversationId('conversation-b')
    await nextTick()
    rejectPicker(new Error('permission denied'))
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(sendFileCalls).toEqual([])
    expect(useToast().state.value.visible).toBe(false)
  })

  it('原生选择等待期间从 A 切到 B 再切回 A 仍丢弃旧结果', async () => {
    const { sendFileCalls, setConversationId } = mountMediaInput({}, 'conversation-a')
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!
    vi.spyOn(input, 'click').mockImplementation(() => {})
    const items = await openMorePanel()
    items[0].dispatchEvent(new MouseEvent('click'))
    Object.defineProperty(input, 'files', {
      value: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })],
      configurable: true,
    })

    setConversationId('conversation-b')
    await nextTick()
    setConversationId('conversation-a')
    await nextTick()
    input.dispatchEvent(new Event('change'))
    await nextTick()

    expect(sendFileCalls).toEqual([])
  })
})
