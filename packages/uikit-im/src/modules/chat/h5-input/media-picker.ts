import { MESSAGE_TYPE } from '@easemob-community/uikit-core'
import type { ChatMediaPickerSource } from '../types'

export type MediaMessageType = typeof MESSAGE_TYPE.IMAGE | typeof MESSAGE_TYPE.VIDEO | typeof MESSAGE_TYPE.FILE

const IMAGE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'heic', 'heif', 'jpeg', 'jpg', 'png', 'svg', 'webp'])
const VIDEO_EXTENSIONS = new Set(['3g2', '3gp', 'avi', 'm4v', 'mkv', 'mov', 'mp4', 'ogg', 'ogv', 'webm'])

export function resolveAlbumMessageType(file: File): MediaMessageType {
  if (file.type.startsWith('image/'))
    return MESSAGE_TYPE.IMAGE
  if (file.type.startsWith('video/'))
    return MESSAGE_TYPE.VIDEO
  if (file.type)
    return MESSAGE_TYPE.FILE

  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension && IMAGE_EXTENSIONS.has(extension))
    return MESSAGE_TYPE.IMAGE
  if (extension && VIDEO_EXTENSIONS.has(extension))
    return MESSAGE_TYPE.VIDEO
  return MESSAGE_TYPE.FILE
}

export function resolveMediaMessageType(source: ChatMediaPickerSource, file: File): MediaMessageType {
  if (source === 'album')
    return resolveAlbumMessageType(file)
  if (source === 'camera')
    return MESSAGE_TYPE.IMAGE
  return source
}

export async function sendMediaBatch(
  files: readonly File[],
  types: MediaMessageType | MediaMessageType[],
  senders: Record<MediaMessageType, (file: File) => Promise<unknown>>,
  canSend: () => boolean = () => true,
): Promise<unknown> {
  const fileTypes = typeof types === 'string' ? files.map(() => types) : types
  if (fileTypes.length !== files.length)
    throw new Error('Media batch types must match files')

  let lastMessage: unknown
  for (const [index, file] of files.entries()) {
    if (!canSend())
      break
    lastMessage = await senders[fileTypes[index]](file)
  }
  return lastMessage
}
