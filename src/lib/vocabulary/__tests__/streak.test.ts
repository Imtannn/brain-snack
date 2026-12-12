import { beforeEach, describe, expect, it } from 'vitest'
import { completeSnack, formatCountdown, markStreak, msUntilMidnight, readStreak, shiftDay, viewStreak } from '../streak'

const night = new Date(2026, 11, 11, 23, 0, 0)
const nextMorning = new Date(2026, 11, 12, 0, 0, 1)
const twoDaysLater = new Date(2026, 11, 13, 12, 0, 0)

describe('streak', () => {
  beforeEach(() => localStorage.clear())

  it('checks in only after a finished snack, once per local day', () => {
    const first = markStreak(null, night)
    expect(first).toEqual({ count: 1, lastCompletedOn: '2026-12-11' })
    expect(markStreak(first, new Date(2026, 11, 11, 23, 40, 0))).toBe(first)

    const next = markStreak(first, nextMorning)
    expect(next.count).toBe(2)
    expect(next.lastCompletedOn).toBe('2026-12-12')
    expect(markStreak(first, twoDaysLater).count).toBe(1)
  })

  it('keeps yesterday’s streak until 00:00, then drops it', () => {
    const saved = { count: 4, lastCompletedOn: '2026-12-11' }
    const waiting = viewStreak(saved, nextMorning)
    expect(waiting.count).toBe(4)
    expect(waiting.checkedIn).toBe(false)
    expect(waiting.atRisk).toBe(true)

    const missed = viewStreak(saved, twoDaysLater)
    expect(missed.count).toBe(0)
    expect(missed.atRisk).toBe(false)
    expect(viewStreak(markStreak(saved, nextMorning), nextMorning).checkedIn).toBe(true)
  })

  it('counts down to local midnight and stores the check-in', () => {
    expect(msUntilMidnight(night)).toBe(60 * 60 * 1000)
    expect(formatCountdown(60 * 60 * 1000)).toBe('1:00:00')
    expect(formatCountdown(9 * 1000 + 1)).toBe('0:00:10')
    expect(shiftDay('2026-01-01', -1)).toBe('2025-12-31')

    completeSnack('user-a', night)
    expect(readStreak('user-a')?.count).toBe(1)
    completeSnack('user-a', night)
    expect(readStreak('user-a')?.count).toBe(1)
    expect(readStreak('user-b')).toBeNull()
    localStorage.setItem('brain-snack.streak.user-a', '{')
    expect(readStreak('user-a')).toBeNull()
  })
})
