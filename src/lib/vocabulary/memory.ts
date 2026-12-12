import type { SavedSnack } from '../snacks/snackRecord'
import { shuffleQuestions } from './quiz'
import { DEFAULT_SECONDS } from './constants'
import type { AnswerRecord, QuizQuestion } from './types'

const DAY_MS = 24 * 60 * 60 * 1000
const LAPSE_MS = 10 * 60 * 1000
const MIN_EASE = 1.3
const MAX_EASE = 3
const DUE_LIMIT = 40

export type MemoryCard = {
  key: string
  ease: number
  intervalDays: number
  reps: number
  lapses: number
  dueAt: number
  reviewedAt: number
}

const storageKey = (userId: string) => `brain-snack.memory.${userId}`

export function memoryKey(prompt: string, correctLabel: string): string {
  return `${prompt.trim().toLowerCase()}\n${correctLabel.trim().toLowerCase()}`
}

/** SM-2 ease step. Fast recall lifts ease, a slow recall dips it, a miss drops it. */
function nextEase(ease: number, quality: 1 | 3 | 5): number {
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)
  const next = ease + delta
  return Math.min(MAX_EASE, Math.max(MIN_EASE, Math.round(next * 100) / 100))
}

/**
 * Expanding retrieval: a miss is due again in minutes, the first success in a day,
 * the next in three days, then the gap grows with ease. That is the moment just
 * before the word would slip.
 */
export function scheduleReview(
  previous: MemoryCard | null,
  key: string,
  correct: boolean,
  now: number,
  fluent = true,
): MemoryCard {
  const quality = !correct ? 1 : fluent ? 5 : 3
  const ease = nextEase(previous?.ease ?? 2.5, quality)
  if (!correct) {
    return {
      key,
      ease,
      intervalDays: 0,
      reps: 0,
      lapses: (previous?.lapses ?? 0) + 1,
      dueAt: now + LAPSE_MS,
      reviewedAt: now,
    }
  }
  const reps = (previous?.reps ?? 0) + 1
  const base = reps === 1 ? 1 : reps === 2 ? 3 : Math.max(1, Math.round((previous?.intervalDays || 3) * ease))
  const intervalDays = fluent ? base : Math.max(0.5, Math.round(base * 0.5 * 10) / 10)
  return {
    key,
    ease,
    intervalDays,
    reps,
    lapses: previous?.lapses ?? 0,
    dueAt: now + intervalDays * DAY_MS,
    reviewedAt: now,
  }
}

export function readMemory(userId: string): MemoryCard[] {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const cards: MemoryCard[] = []
    for (const item of parsed) {
      const card = toCard(item)
      if (card) cards.push(card)
    }
    return cards
  } catch {
    return []
  }
}

export function writeMemory(userId: string, cards: readonly MemoryCard[]): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(cards))
  } catch {
    // The current session still used these answers. The next finish tries again.
  }
}

export function rememberAnswers(
  userId: string,
  questions: readonly QuizQuestion[],
  answers: readonly AnswerRecord[],
  now = Date.now(),
): MemoryCard[] {
  const byKey = new Map(readMemory(userId).map((card) => [card.key, card]))
  for (const answer of answers) {
    const question = questions.find((item) => item.id === answer.questionId)
    if (!question?.prompt.trim() || !question.correctLabel.trim()) continue
    const key = memoryKey(question.prompt, question.correctLabel)
    byKey.set(key, scheduleReview(byKey.get(key) ?? null, key, answer.correct, now, answer.fluent !== false))
  }
  const cards = [...byKey.values()]
  writeMemory(userId, cards)
  return cards
}

export function dueQuestions(
  snacks: readonly SavedSnack[],
  cards: readonly MemoryCard[],
  now: number,
  limit = DUE_LIMIT,
): QuizQuestion[] {
  const due = cards
    .filter((card) => card.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt)
    .slice(0, limit)
  const questions: QuizQuestion[] = []
  const seen = new Set<string>()
  for (const card of due) {
    const match = findQuestion(snacks, card.key)
    if (!match || seen.has(card.key)) continue
    seen.add(card.key)
    questions.push(match)
  }
  return questions
}

export function countDue(snacks: readonly SavedSnack[], cards: readonly MemoryCard[], now: number): number {
  return dueQuestions(snacks, cards, now, Number.POSITIVE_INFINITY).length
}

export function snackFromDue(ownerId: string, snacks: readonly SavedSnack[], now = Date.now()): SavedSnack | null {
  const questions = shuffleQuestions(dueQuestions(snacks, readMemory(ownerId), now))
  if (questions.length === 0) return null
  return {
    id: 'pack-play-due',
    ownerId,
    title: 'Due now',
    rawText: 'Words that are about to slip.',
    seconds: DEFAULT_SECONDS,
    createdAt: now,
    questions,
    model: null,
    smartAnswers: false,
  }
}

function findQuestion(snacks: readonly SavedSnack[], key: string): QuizQuestion | null {
  for (const snack of snacks) {
    for (const question of snack.questions) {
      if (memoryKey(question.prompt, question.correctLabel) === key) {
        return { ...question, mixKey: question.mixKey ?? snack.id }
      }
    }
  }
  return null
}

function toCard(value: unknown): MemoryCard | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.key !== 'string' || !record.key) return null
  const ease = numberOr(record.ease, 2.5)
  const intervalDays = numberOr(record.intervalDays, 0)
  const reps = numberOr(record.reps, 0)
  const lapses = numberOr(record.lapses, 0)
  const dueAt = numberOr(record.dueAt, 0)
  const reviewedAt = numberOr(record.reviewedAt, 0)
  return { key: record.key, ease, intervalDays, reps, lapses, dueAt, reviewedAt }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}
