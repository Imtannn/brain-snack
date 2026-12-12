const STORAGE_KEY = 'brain-snack.threeChances'

/** On by default: three misses end the drill. Off finishes the whole list. */
export function readThreeChances(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

export function writeThreeChances(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0')
  } catch {
    // The switch still applies for this visit.
  }
}
