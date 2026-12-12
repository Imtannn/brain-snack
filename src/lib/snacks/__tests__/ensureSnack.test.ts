import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuizQuestion } from '../../vocabulary/types'

const apiGetSnack = vi.fn()

vi.mock('../../api/client', () => ({
  vaultToken: () => 'token',
  apiGetSnack: (...args: unknown[]) => apiGetSnack(...args),
  apiListSnacks: vi.fn(),
  apiListSnackRecall: vi.fn(),
  apiListPacks: vi.fn(),
  apiPutSnack: vi.fn(),
  apiPatchSnack: vi.fn(),
  apiPutPack: vi.fn(),
  apiDeleteSnack: vi.fn(),
  apiDeletePack: vi.fn(),
}))

const question: QuizQuestion = {
  id: 'q1',
  noteId: 'n1',
  promptLabel: 'Word',
  prompt: 'bonjour',
  correctLabel: 'hello',
  choices: [{ id: 'c1', label: 'hello', correct: true }],
  explanation: { summary: 'bonjour means hello.', usage: '', contrasts: [] },
}

describe('ensureSnack', () => {
  beforeEach(() => {
    apiGetSnack.mockReset()
  })

  it('opens a saved list from the paste when the quiz was not stored yet', async () => {
    apiGetSnack.mockResolvedValue({
      id: 'snack-1',
      ownerId: 'user-a',
      title: 'Café',
      rawText: 'bonjour: hello',
      seconds: 12,
      createdAt: 1,
      questions: [],
      model: null,
      smartAnswers: false,
    })
    const { ensureSnack } = await import('../store')
    const opened = await ensureSnack('user-a', {
      id: 'snack-1',
      ownerId: 'user-a',
      title: 'Café',
      rawText: '',
      seconds: 12,
      createdAt: 1,
      questions: [],
      hasRawText: true,
      questionCount: 0,
      model: null,
      smartAnswers: false,
    })
    expect(opened.rawText).toBe('bonjour: hello')
    expect(opened.questions).toEqual([])
  })

  it('keeps the stored quiz when the snack already has questions', async () => {
    apiGetSnack.mockResolvedValue({
      id: 'snack-1',
      ownerId: 'user-a',
      title: 'Café',
      rawText: 'bonjour: hello',
      seconds: 12,
      createdAt: 1,
      questions: [question],
      model: null,
      smartAnswers: false,
    })
    const { ensureSnack } = await import('../store')
    const opened = await ensureSnack('user-a', {
      id: 'snack-1',
      ownerId: 'user-a',
      title: 'Café',
      rawText: '',
      seconds: 12,
      createdAt: 1,
      questions: [],
      questionCount: 1,
      model: null,
      smartAnswers: false,
    })
    expect(opened.questions).toHaveLength(1)
    expect(opened.questions[0]?.prompt).toBe('bonjour')
  })
})
