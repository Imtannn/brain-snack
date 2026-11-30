import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SpeechLangProvider } from '../../../lib/speech/SpeechLangProvider'
import { ThemeProvider } from '../../../theme/ThemeProvider'
import { VocabularyPage } from '../VocabularyPage'

function renderPage() {
  return render(
    <ThemeProvider>
      <SpeechLangProvider>
        <VocabularyPage />
      </SpeechLangProvider>
    </ThemeProvider>,
  )
}

const LIST = [
  'bonjour: hello',
  '',
  'merci',
  '',
  'thank you',
  '',
  'devant',
  '',
  "it's in front of you (plural, formal)",
  '',
  'chat: cat',
].join('\n')

describe('VocabularyPage', () => {
  beforeEach(() => localStorage.clear())

  it('turns a pasted word list into a meaning quiz', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText(/Paste anything/), { target: { value: LIST } })
    fireEvent.change(screen.getByLabelText('This list is in'), { target: { value: 'fr-FR' } })
    fireEvent.change(screen.getByLabelText(/Seconds per question/), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }))
    expect(screen.getByText('Choose the English meaning')).toBeTruthy()
    expect(screen.getByText("it's in front of you (plural, formal)")).toBeTruthy()
    expect(screen.queryByText("it's in front of you (plural")).toBeNull()
    expect(screen.queryByText('formal)')).toBeNull()
    const choices = document.querySelectorAll('.vocab-choice')
    expect(choices).toHaveLength(4)
    const choice = choices[0]
    if (!choice) throw new Error('expected a choice')
    fireEvent.click(choice)
    expect(screen.getByText(/The English meaning is/)).toBeTruthy()
    expect(screen.getByText(/means/)).toBeTruthy()
    const revealed = screen.queryByText('Not quite') || screen.queryByText('Correct')
    expect(revealed).toBeTruthy()
  })

  it('keeps auto forward off until the switch beside Edit bites is turned on', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText(/Paste anything/), { target: { value: LIST } })
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }))
    const auto = screen.getByRole('switch', { name: /auto forward/i })
    expect(auto.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('button', { name: 'Edit bites' })).toBeTruthy()
    fireEvent.click(auto)
    expect(auto.getAttribute('aria-checked')).toBe('true')
    expect(localStorage.getItem('brain-snack.autoForward')).toBe('1')
    expect(screen.getByText('5s')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Wait one second more' }))
    expect(screen.getByText('6s')).toBeTruthy()
    expect(localStorage.getItem('brain-snack.autoForwardSeconds')).toBe('6')
    fireEvent.click(screen.getByRole('button', { name: 'Wait one second less' }))
    expect(localStorage.getItem('brain-snack.autoForwardSeconds')).toBe('5')
  })

  it('lists every crunched word and plays it when the row is tapped', () => {
    const spoken: string[] = []
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string
        lang = ''
        rate = 1
        voice: SpeechSynthesisVoice | null = null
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
        { name: 'Google US English', lang: 'en-US', localService: false, voiceURI: 'google' },
      ],
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      speak: (utterance: { text: string }) => {
        spoken.push(utterance.text)
      },
      set onvoiceschanged(_fn: (() => void) | null) {},
    })

    renderPage()
    fireEvent.change(screen.getByLabelText(/Paste anything/), { target: { value: LIST } })
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }))

    const seen: string[] = []
    for (let step = 0; step < 8; step += 1) {
      const prompt = screen.getByRole('heading', { level: 2 }).textContent ?? ''
      seen.push(prompt)
      const choice = document.querySelector('.vocab-choice')
      if (!choice) throw new Error('expected a choice')
      fireEvent.click(choice)
      const results = screen.queryByRole('button', { name: 'See results' })
      if (results) {
        fireEvent.click(results)
        break
      }
      fireEvent.click(screen.getByRole('button', { name: 'Next question' }))
    }

    expect(screen.getByText('Words you crunched')).toBeTruthy()
    for (const word of seen) {
      expect(screen.getByRole('button', { name: `${word}. Hear word` })).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('button', { name: `${seen[0]}. Hear word` }))
    expect(spoken).toEqual([seen[0]])
  })

  it('stays on the list when there are not enough pairs', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText(/Paste anything/), {
      target: { value: 'bonjour - hello\nmerci - thank you\n' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }))
    expect(screen.getByText(/Need at least 4 word: meaning pairs/)).toBeTruthy()
    expect(screen.queryByText('Choose the English meaning')).toBeNull()
  })
})
