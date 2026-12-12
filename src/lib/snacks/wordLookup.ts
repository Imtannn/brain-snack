import type { SavedPack } from './packRecord'
import type { SavedSnack, SnackRecall } from './snackRecord'

export type WordHome = {
  snackId: string
  snackTitle: string
  packTitles: string[]
  prompt: string
  correctLabel: string
}

/** Where a pasted word already lives: the snack, and every pack that snack is in. */
export function findWordHomes(
  snacks: readonly SavedSnack[],
  packs: readonly SavedPack[],
  query: string,
): WordHome[] {
  const needle = fold(query)
  if (!needle) return []
  const homes: WordHome[] = []
  const seen = new Set<string>()
  for (const snack of snacks) {
    const packTitles = packs.filter((pack) => pack.snackIds.includes(snack.id)).map((pack) => pack.title)
    for (const card of cardsOf(snack)) {
      if (!cardHits(card, needle)) continue
      const key = `${snack.id}\n${fold(card.prompt)}\n${fold(card.correctLabel)}`
      if (seen.has(key)) continue
      seen.add(key)
      homes.push({
        snackId: snack.id,
        snackTitle: snack.title,
        packTitles,
        prompt: card.prompt,
        correctLabel: card.correctLabel,
      })
    }
  }
  return homes
}

function cardsOf(snack: SavedSnack): SnackRecall[] {
  if (snack.questions.length > 0) {
    return snack.questions.map((question) => ({
      prompt: question.prompt,
      correctLabel: question.correctLabel,
    }))
  }
  if (snack.recall?.length) return snack.recall
  return cardsFromPaste(snack.rawText)
}

function cardsFromPaste(raw: string): SnackRecall[] {
  const cards: SnackRecall[] = []
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const parts = trimmed.split(/[:：]/)
    if (parts.length < 2) continue
    const prompt = parts[0]?.trim() ?? ''
    const correctLabel = parts.slice(1).join(':').trim()
    if (!prompt || !correctLabel) continue
    cards.push({ prompt, correctLabel })
  }
  return cards
}

function cardHits(card: SnackRecall, needle: string): boolean {
  const prompt = fold(card.prompt)
  const meaning = fold(card.correctLabel)
  const reading = readings(card.prompt)
  if (prompt === needle || meaning === needle || reading === needle) return true
  if (needle.length < 2) return false
  return prompt.includes(needle) || meaning.includes(needle) || reading.includes(needle)
}

function readings(text: string): string {
  return [...text.matchAll(/\/([^/\n]*)\//g)]
    .map((match) => match[1]?.trim().toLowerCase() ?? '')
    .filter(Boolean)
    .join(' ')
}

function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/\/[^/\n]*\//g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
