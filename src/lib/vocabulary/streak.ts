const STORAGE_PREFIX = 'brain-snack.streak.'
const DAY = /^\d{4}-\d{2}-\d{2}$/

export type StreakRecord = {
  count: number
  /** Local calendar day, YYYY-MM-DD. Midnight is 00:00 on this device. */
  lastCompletedOn: string
}

export type StreakView = {
  count: number
  checkedIn: boolean
  atRisk: boolean
  msLeft: number
}

export function dayKey(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number)
  const next = new Date(year || 1970, (month || 1) - 1, date || 1)
  next.setDate(next.getDate() + delta)
  return dayKey(next)
}

export function msUntilMidnight(now: Date): number {
  const next = new Date(now)
  next.setHours(24, 0, 0, 0)
  return Math.max(0, next.getTime() - now.getTime())
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** The streak still counts on the day after the last finished snack. The day after that, it is gone. */
export function viewStreak(record: StreakRecord | null, now: Date): StreakView {
  const today = dayKey(now)
  const yesterday = shiftDay(today, -1)
  const checkedIn = record?.lastCompletedOn === today
  const alive = checkedIn || record?.lastCompletedOn === yesterday
  const count = alive && record ? record.count : 0
  return {
    count,
    checkedIn,
    atRisk: count > 0 && !checkedIn,
    msLeft: msUntilMidnight(now),
  }
}

/** One finished snack checks in for the local day. A second snack the same day does not add another day. */
export function markStreak(record: StreakRecord | null, now: Date): StreakRecord {
  const today = dayKey(now)
  if (record?.lastCompletedOn === today) return record
  const yesterday = shiftDay(today, -1)
  const count = record?.lastCompletedOn === yesterday ? record.count + 1 : 1
  return { count, lastCompletedOn: today }
}

const storageKey = (userId: string) => `${STORAGE_PREFIX}${userId}`

export function readStreak(userId: string): StreakRecord | null {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return null
    return toRecord(JSON.parse(raw))
  } catch {
    return null
  }
}

export function writeStreak(userId: string, record: StreakRecord): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(record))
  } catch {
    // The bar still shows the check-in for this visit.
  }
}

export function completeSnack(userId: string, now = new Date()): StreakRecord {
  const next = markStreak(readStreak(userId), now)
  writeStreak(userId, next)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('brain-snack-streak'))
  return next
}

function toRecord(value: unknown): StreakRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.lastCompletedOn !== 'string' || !DAY.test(record.lastCompletedOn)) return null
  const count = typeof record.count === 'number' ? record.count : Number(record.count)
  if (!Number.isInteger(count) || count < 1) return null
  return { count, lastCompletedOn: record.lastCompletedOn }
}
