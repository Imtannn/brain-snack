const STORAGE_KEY = 'brain-snack.autoForward'

export function readAutoForward(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeAutoForward(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0')
  } catch {
    // The in-memory switch still applies for this visit.
  }
}
