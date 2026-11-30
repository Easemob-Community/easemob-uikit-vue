export interface VisibleMessageAnchor {
  messageId: string
  offsetTop: number
}

export function readMessageSpacing(container: HTMLElement): { gap: number, padding: number } {
  const style = getComputedStyle(container)
  const gap = Number.parseFloat(style.getPropertyValue('--uikit-message-gap'))
  const padding = Number.parseFloat(style.getPropertyValue('--uikit-message-padding'))
  return {
    gap: Number.isFinite(gap) ? gap : 16,
    padding: Number.isFinite(padding) ? padding : 12,
  }
}

export function captureVisibleMessageAnchor(container: HTMLElement): VisibleMessageAnchor | null {
  const containerRect = container.getBoundingClientRect()
  for (const element of container.querySelectorAll<HTMLElement>('[data-msg-id]')) {
    const rect = element.getBoundingClientRect()
    if (rect.bottom <= containerRect.top || rect.top >= containerRect.bottom)
      continue
    const messageId = element.dataset.msgId
    if (messageId) {
      return {
        messageId,
        offsetTop: rect.top - containerRect.top,
      }
    }
  }
  return null
}

export function restoreVisibleMessageAnchor(container: HTMLElement, anchor: VisibleMessageAnchor): boolean {
  const target = Array.from(container.querySelectorAll<HTMLElement>('[data-msg-id]'))
    .find(element => element.dataset.msgId === anchor.messageId)
  if (!target)
    return false
  const offsetTop = target.getBoundingClientRect().top - container.getBoundingClientRect().top
  container.scrollTop += offsetTop - anchor.offsetTop
  return true
}
