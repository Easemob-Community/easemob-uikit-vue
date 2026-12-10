import type { ChatSendHooks, ResolveMessageExtContext } from '../types'

export async function resolveMessageExt(
  ext: Record<string, unknown> | undefined,
  context: Omit<ResolveMessageExtContext, 'ext'>,
  resolver: ChatSendHooks['resolveExt'],
): Promise<Record<string, unknown> | undefined> {
  if (!resolver)
    return ext

  const builtInExt = ext ?? {}
  const businessExt = await resolver({ ...context, ext: { ...builtInExt } })
  return { ...businessExt, ...builtInExt }
}
