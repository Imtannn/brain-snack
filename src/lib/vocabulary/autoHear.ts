const STORAGE_KEY = 'brain-snack.autoHear'

export function readAutoHear(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeAutoHear(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0')
  } catch {
    // The in-memory switch still applies for this visit.
  }
}
