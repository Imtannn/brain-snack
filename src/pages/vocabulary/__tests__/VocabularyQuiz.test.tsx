import { fireEvent, render, screen } from '@testing-library/react'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { QuizQuestion } from '../../../lib/vocabulary/types'
import { resetSpeechEngineForTests } from '../../../lib/speech/speak'
import { VocabularyQuiz } from '../VocabularyQuiz'

const questions: QuizQuestion[] = [
  {
    id: 'q1',
    noteId: 'a',
    promptLabel: 'Word',
    prompt: 'ephemeral',
    correctLabel: 'lasting briefly',
    choices: [
      { id: 'wrong', label: 'sensible and realistic', correct: false },
      { id: 'right', label: 'lasting briefly', correct: true },
    ],
    explanation: {
      summary: 'ephemeral means lasting briefly.',
      usage: 'In context: The joy was ephemeral.',
      contrasts: [
        {
          word: 'pragmatic',
          definition: 'pragmatic means sensible and realistic. That is different from ephemeral.',
        },
      ],
    },
  },
  {
    id: 'q2',
    noteId: 'b',
    promptLabel: 'Word',
    prompt: 'pragmatic',
    correctLabel: 'sensible and realistic',
    choices: [
      { id: 'wrong2', label: 'lasting briefly', correct: false },
      { id: 'right2', label: 'sensible and realistic', correct: true },
    ],
    explanation: {
      summary: 'pragmatic means sensible and realistic.',
      usage: 'In context: A pragmatic fix.',
      contrasts: [],
    },
  },
]

describe('VocabularyQuiz', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    resetSpeechEngineForTests()
  })

  it('shows the correct answer and a detailed explanation when the choice is wrong', () => {
    render(<VocabularyQuiz questions={questions} seconds={30} lang="en-US" onFinish={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /sensible and realistic/i }))
    expect(screen.getByText('Not quite')).toBeTruthy()
    expect(screen.getByText(/The English meaning is “lasting briefly”/)).toBeTruthy()
    expect(screen.getByText('ephemeral means lasting briefly.')).toBeTruthy()
    expect(screen.queryByText('Next question')).toBeTruthy()
  })

  it('continues with Enter or Space once the next button is visible', () => {
    const onFinish = vi.fn()
    render(<VocabularyQuiz questions={questions} seconds={30} lang="en-US" onFinish={onFinish} />)
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.getByText('ephemeral')).toBeTruthy()
    expect(screen.queryByText('pragmatic')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /sensible and realistic/i }))
    expect(screen.getByRole('button', { name: 'Next question' })).toBeTruthy()
    const space = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true, repeat: true })
    act(() => {
      window.dispatchEvent(space)
    })
    expect(space.defaultPrevented).toBe(true)
    expect(screen.queryByText('pragmatic')).toBeNull()

    const next = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(next)
    })
    expect(next.defaultPrevented).toBe(true)
    expect(screen.getByText('pragmatic')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /lasting briefly/i }))
    expect(screen.getByRole('button', { name: 'See results' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it('moves to the next bite after the wait the learner chose', () => {
    vi.useFakeTimers()
    render(
      <VocabularyQuiz questions={questions} seconds={30} lang="en-US" autoForward autoForwardSeconds={2} onFinish={() => {}} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /sensible and realistic/i }))
    expect(screen.getByText(/Next bite in 2s/)).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(1999)
    })
    expect(screen.queryByText('pragmatic')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.getByText('pragmatic')).toBeTruthy()
  })

  it('moves to the next bite 5 seconds after an answer when auto forward is on', () => {
    vi.useFakeTimers()
    render(<VocabularyQuiz questions={questions} seconds={30} lang="en-US" autoForward onFinish={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /sensible and realistic/i }))
    expect(screen.getByText('Not quite')).toBeTruthy()
    expect(screen.getByText('ephemeral')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(4999)
    })
    expect(screen.queryByText('pragmatic')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.getByText('pragmatic')).toBeTruthy()
  })

  it('ends the session when the third brain is spent', () => {
    const onFinish = vi.fn()
    const bank = [0, 1, 2, 3].map((index) => ({
      ...questions[0]!,
      id: `life-${index}`,
      prompt: `word-${index}`,
      choices: [
        { id: `no-${index}`, label: 'nope', correct: false },
        { id: `yes-${index}`, label: 'yep', correct: true },
      ],
    }))
    render(<VocabularyQuiz questions={bank} seconds={30} lang="en-US" onFinish={onFinish} />)
    expect(screen.getByRole('img', { name: '3 of 3 chances left' })).toBeTruthy()

    for (let miss = 0; miss < 3; miss += 1) {
      fireEvent.click(screen.getByRole('button', { name: /nope/ }))
      expect(screen.getByRole('img', { name: `${2 - miss} of 3 chances left` })).toBeTruthy()
      if (miss < 2) fireEvent.click(screen.getByRole('button', { name: 'Next question' }))
    }

    expect(screen.getByRole('button', { name: 'See results' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'See results' }))
    expect(onFinish).toHaveBeenCalledOnce()
    expect(onFinish.mock.calls[0]?.[0]).toHaveLength(3)
  })

  it('finishes the whole list when the three-chance stop is off', () => {
    const onFinish = vi.fn()
    const bank = [0, 1, 2, 3].map((index) => ({
      ...questions[0]!,
      id: `open-${index}`,
      prompt: `word-${index}`,
      choices: [
        { id: `no-${index}`, label: 'nope', correct: false },
        { id: `yes-${index}`, label: 'yep', correct: true },
      ],
    }))
    render(<VocabularyQuiz questions={bank} seconds={30} lang="en-US" mistakeLimit={null} onFinish={onFinish} />)
    expect(screen.queryByRole('img', { name: /chances left/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Stop and review/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /nope/ }))
    expect(screen.getByRole('button', { name: 'Next question' })).toBeTruthy()
    const stop = screen.getByRole('button', { name: 'Stop and review · 1' })
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(stop)
    expect(onFinish).not.toHaveBeenCalled()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(stop)
    expect(onFinish).toHaveBeenCalledOnce()
    expect(onFinish.mock.calls[0]?.[0]).toHaveLength(1)
    expect(onFinish.mock.calls[0]?.[1]).toBe('stop')
  })

  it('hears a bite in that bite’s language', () => {
    const spoken: string[] = []
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string
        lang = ''
        rate = 1
        voice: { lang: string } | null = null
        onend: (() => void) | null = null
        onerror: (() => void) | null = null
        constructor(text: string) {
          this.text = text
        }
      },
    )
    vi.stubGlobal('speechSynthesis', {
      speaking: false,
      pending: false,
      getVoices: () => [
        { name: 'Google 日本語', lang: 'ja-JP', localService: false, voiceURI: 'ja' },
        { name: 'Google français', lang: 'fr-FR', localService: false, voiceURI: 'fr' },
      ],
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      speak: (utterance: { lang: string }) => {
        spoken.push(utterance.lang)
      },
    })
    const bank = [
      { ...questions[0]!, speechLang: 'ja-JP' as const },
      { ...questions[1]!, speechLang: 'fr-FR' as const },
    ]
    render(<VocabularyQuiz questions={bank} seconds={30} lang="en-US" onFinish={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hear word' }))
    expect(spoken).toEqual(['ja-JP'])
  })

  it('shows the explanation when the timer reaches zero', () => {
    vi.useFakeTimers()
    render(<VocabularyQuiz questions={questions} seconds={3} lang="en-US" onFinish={() => {}} />)
    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect(screen.getByText('Time is up')).toBeTruthy()
    expect(screen.getByText(/The timer ran out/)).toBeTruthy()
    expect(screen.getByText(/The English meaning is “lasting briefly”/)).toBeTruthy()
    expect(screen.getByText('ephemeral means lasting briefly.')).toBeTruthy()
  })
})
