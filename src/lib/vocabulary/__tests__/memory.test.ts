import { describe, expect, it } from 'vitest'
import type { SavedSnack } from '../../snacks/snackRecord'
import { countDue, dueQuestions, memoryKey, rememberAnswers, scheduleReview } from '../memory'
import type { QuizQuestion } from '../types'

const now = Date.parse('2026-12-11T00:00:00Z')
const day = 24 * 60 * 60 * 1000

function question(prompt: string, answer: string): QuizQuestion {
  return {
    id: `q-${prompt}`,
    noteId: `n-${prompt}`,
    promptLabel: 'Word',
    prompt,
    correctLabel: answer,
    choices: [{ id: 'c', label: answer, correct: true }],
    explanation: { summary: `${prompt} means ${answer}.`, usage: '', contrasts: [] },
  }
}

describe('spaced review', () => {
  it('brings a miss back in minutes and stretches a remembered word', () => {
    const missed = scheduleReview(null, 'bonjour\nhello', false, now)
    expect(missed.reps).toBe(0)
    expect(missed.dueAt - now).toBe(10 * 60 * 1000)

    const first = scheduleReview(null, 'merci\nthanks', true, now)
    expect(first.intervalDays).toBe(1)
    expect(first.dueAt - now).toBe(day)

    const slow = scheduleReview(null, 'chat\ncat', true, now, false)
    expect(slow.dueAt - now).toBeLessThan(first.dueAt - now)

    const second = scheduleReview(first, first.key, true, now + day)
    expect(second.intervalDays).toBe(3)
    expect(second.reps).toBe(2)

    const third = scheduleReview(second, second.key, true, now + 4 * day)
    expect(third.intervalDays).toBeGreaterThan(3)
    expect(third.dueAt).toBeGreaterThan(now + 4 * day)
  })

  it('keeps only words that are due and still saved', () => {
    localStorage.clear()
    const hello = question('bonjour', 'hello')
    const thanks = question('merci', 'thanks')
    const snack: SavedSnack = {
      id: 'fr',
      ownerId: 'user-a',
      title: 'French',
      rawText: 'bonjour: hello',
      seconds: 12,
      createdAt: 1,
      questions: [hello, thanks],
      model: null,
      smartAnswers: false,
    }
    rememberAnswers(
      'user-a',
      [hello, thanks],
      [
        { questionId: hello.id, correct: false, reason: 'wrong', selectedLabel: 'no' },
        { questionId: thanks.id, correct: true, reason: 'correct', selectedLabel: 'thanks' },
      ],
      now,
    )
    const dueNow = dueQuestions([snack], rememberAnswers('user-a', [], [], now), now + 11 * 60 * 1000)
    expect(dueNow.map((item) => item.prompt)).toEqual(['bonjour'])
    expect(countDue([snack], rememberAnswers('user-a', [], [], now), now + 2 * day)).toBe(2)
    expect(memoryKey('Bonjour', 'Hello')).toBe('bonjour\nhello')
  })
})
