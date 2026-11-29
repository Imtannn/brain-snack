let skipAutoHearOnce = false

/** The click that opened this bite already started the voice. */
export function markBiteSpoken(): void {
  skipAutoHearOnce = true
}

export function takeBiteSpoken(): boolean {
  const skip = skipAutoHearOnce
  skipAutoHearOnce = false
  return skip
}
