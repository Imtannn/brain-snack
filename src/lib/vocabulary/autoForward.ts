import {
  AUTO_FORWARD_DEFAULT_SECONDS,
  AUTO_FORWARD_MAX_SECONDS,
  AUTO_FORWARD_MIN_SECONDS,
} from './constants'

const STORAGE_KEY = 'brain-snack.autoForward'
const SECONDS_KEY = 'brain-snack.autoForwardSeconds'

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

export function clampAutoForwardSeconds(value: number): number {
  if (!Number.isFinite(value)) return AUTO_FORWARD_DEFAULT_SECONDS
  return Math.min(AUTO_FORWARD_MAX_SECONDS, Math.max(AUTO_FORWARD_MIN_SECONDS, Math.round(value)))
}

export function readAutoForwardSeconds(): number {
  try {
    const raw = Number(localStorage.getItem(SECONDS_KEY))
    if (!Number.isFinite(raw) || localStorage.getItem(SECONDS_KEY) == null) return AUTO_FORWARD_DEFAULT_SECONDS
    return clampAutoForwardSeconds(raw)
  } catch {
    return AUTO_FORWARD_DEFAULT_SECONDS
  }
}

export function writeAutoForwardSeconds(seconds: number): void {
  try {
    localStorage.setItem(SECONDS_KEY, String(clampAutoForwardSeconds(seconds)))
  } catch {
    // The in-memory wait still applies for this visit.
  }
}
