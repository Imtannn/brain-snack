import { describe, expect, it } from 'vitest'
import type { SavedPack } from '../packRecord'
import type { SavedSnack } from '../snackRecord'
import { findWordHomes } from '../wordLookup'

const question = (prompt: string, correctLabel: string) => ({
  id: prompt,
  noteId: prompt,
  promptLabel: 'Word',
  prompt,
  correctLabel,
  choices: [{ id: `${prompt}-c`, label: correctLabel, correct: true }],
  explanation: { summary: `${prompt} means ${correctLabel}.`, usage: '', contrasts: [] },
})

function snack(id: string, title: string, prompt: string, correctLabel: string): SavedSnack {
  return {
    id,
    ownerId: 'user-a',
    title,
    rawText: '',
    seconds: 12,
    createdAt: 1,
    questions: [question(prompt, correctLabel)],
    model: null,
    smartAnswers: false,
  }
}

const packs: SavedPack[] = [
  { id: 'de', ownerId: 'user-a', title: 'DE', snackIds: ['cafe'], createdAt: 1 },
  { id: 'travel', ownerId: 'user-a', title: 'Travel', snackIds: ['cafe'], createdAt: 2 },
]

describe('findWordHomes', () => {
  const snacks = [
    snack('cafe', 'Café', 'bonjour', 'hello'),
    snack('kanji', 'Coming', '来られる /こられる/', 'can come'),
  ]

  it('names the snack and every pack that already has the word', () => {
    const homes = findWordHomes(snacks, packs, 'bonjour')
    expect(homes).toEqual([
      {
        snackId: 'cafe',
        snackTitle: 'Café',
        packTitles: ['DE', 'Travel'],
        prompt: 'bonjour',
        correctLabel: 'hello',
      },
    ])
  })

  it('matches a meaning and a reading hidden in slashes', () => {
    expect(findWordHomes(snacks, packs, 'hello')).toHaveLength(1)
    expect(findWordHomes(snacks, packs, '来られる')[0]?.snackTitle).toBe('Coming')
    expect(findWordHomes(snacks, packs, 'こられる')[0]?.snackTitle).toBe('Coming')
  })

  it('says nothing when the word is new', () => {
    expect(findWordHomes(snacks, packs, 'papillon')).toEqual([])
  })
})
