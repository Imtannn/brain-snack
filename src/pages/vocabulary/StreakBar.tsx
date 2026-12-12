import { useEffect, useState } from 'react'
import { formatCountdown, readStreak, viewStreak, type StreakRecord } from '../../lib/vocabulary/streak'

export function StreakBar({ userId }: { userId: string | null }) {
  const [now, setNow] = useState(() => new Date())
  const [record, setRecord] = useState<StreakRecord | null>(null)

  useEffect(() => {
    setRecord(userId ? readStreak(userId) : null)
  }, [userId])

  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(tick)
  }, [])

  useEffect(() => {
    if (!userId) return
    const refresh = () => setRecord(readStreak(userId))
    window.addEventListener('brain-snack-streak', refresh)
    return () => window.removeEventListener('brain-snack-streak', refresh)
  }, [userId])

  if (!userId) return null
  const view = viewStreak(record, now)
  const tone = view.checkedIn ? 'is-safe' : view.atRisk ? 'is-risk' : 'is-open'
  const countLabel = view.count === 1 ? '1 day streak' : view.count > 1 ? `${view.count} day streak` : 'No streak yet'
  const status = view.checkedIn ? 'Checked in' : 'Finish one snack'
  const clock = `${formatCountdown(view.msLeft)} to 00:00`

  return (
    <div className={`streak-bar ${tone}`} aria-label={`${countLabel}. ${status}. ${clock}.`}>
      <span className="streak-bar__flame" aria-hidden="true">
        🔥
      </span>
      <span className="streak-bar__count">{countLabel}</span>
      <span className="streak-bar__status">{status}</span>
      <span className="streak-bar__clock">{clock}</span>
    </div>
  )
}
