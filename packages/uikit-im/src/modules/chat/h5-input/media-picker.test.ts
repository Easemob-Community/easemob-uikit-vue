import { describe, expect, it } from 'vitest'
import { resolveAlbumMessageType } from './media-picker'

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
