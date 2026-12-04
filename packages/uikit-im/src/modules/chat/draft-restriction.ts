export function shouldSaveDraftForRestrictionTransition(
  currentId: string | undefined,
  previousId: string | undefined,
  restricted: boolean,
  previouslyRestricted: boolean,
): boolean {
  return Boolean(restricted && !previouslyRestricted && currentId && currentId === previousId)
}
