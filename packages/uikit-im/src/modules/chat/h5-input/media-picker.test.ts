import { describe, expect, it, vi } from 'vitest'
import { resolveAlbumMessageType, sendMediaBatch } from './media-picker'

const MP4_MIME = ['video', 'mp4'].join('/')

describe('resolveAlbumMessageType', () => {
  it.each([
    ['photo.jpg', 'image/jpeg', 'image'],
    ['clip.mp4', MP4_MIME, 'video'],
    ['clip.mov', '', 'video'],
    ['photo.png', '', 'image'],
    ['notes.txt', '', 'file'],
    ['unknown', '', 'file'],
  ] as const)('%s + MIME %s 应识别为 %s', (name, mime, expected) => {
    const file = new File(['content'], name, { type: mime })

    expect(resolveAlbumMessageType(file)).toBe(expected)
  })
})

describe('sendMediaBatch', () => {
  it('混合批次按选择顺序等待上一个文件完成后再发送', async () => {
    const files = [
      new File(['image-a'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['video'], 'b.mp4', { type: MP4_MIME }),
      new File(['image-b'], 'c.jpg', { type: 'image/jpeg' }),
    ]
    const calls: string[] = []
    const resolvers: Array<() => void> = []
    const createSender = (type: string) => (file: File) => new Promise<File>((resolve) => {
      calls.push(`${type}:${file.name}`)
      resolvers.push(() => resolve(file))
    })
    const sending = sendMediaBatch(files, ['image', 'video', 'image'], {
      image: createSender('image'),
      video: createSender('video'),
      file: createSender('file'),
    })

    expect(calls).toEqual(['image:a.jpg'])
    resolvers[0]()
    await Promise.resolve()
    await Promise.resolve()
    expect(calls).toEqual(['image:a.jpg', 'video:b.mp4'])
    resolvers[1]()
    await Promise.resolve()
    await Promise.resolve()
    expect(calls).toEqual(['image:a.jpg', 'video:b.mp4', 'image:c.jpg'])
    resolvers[2]()
    await expect(sending).resolves.toBe(files[2])
  })

  it('任一文件失败后不再发送后续文件', async () => {
    const files = [
      new File(['image'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['video'], 'b.mp4', { type: MP4_MIME }),
      new File(['file'], 'c.txt', { type: 'text/plain' }),
    ]
    const image = vi.fn(async (file: File) => file)
    const video = vi.fn(async (_file: File) => {
      throw new Error('upload failed')
    })
    const file = vi.fn(async (item: File) => item)

    await expect(sendMediaBatch(files, ['image', 'video', 'file'], { image, video, file }))
      .rejects.toThrow('upload failed')
    expect(image).toHaveBeenCalledOnce()
    expect(video).toHaveBeenCalledOnce()
    expect(file).not.toHaveBeenCalled()
  })

  it('stops before the next file when the captured conversation is no longer current', async () => {
    const files = [
      new File(['image-a'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['image-b'], 'b.jpg', { type: 'image/jpeg' }),
    ]
    let current = true
    const image = vi.fn(async (file: File) => {
      current = false
      return file
    })

    await sendMediaBatch(files, 'image', { image, video: image, file: image }, () => current)

    expect(image).toHaveBeenCalledTimes(1)
    expect(image).toHaveBeenCalledWith(files[0])
  })
})
