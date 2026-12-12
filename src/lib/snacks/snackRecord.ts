import { isSpeechLang, type SpeechLang } from '../speech/speechLang'
import type { QuizChoice, QuizQuestion } from '../vocabulary/types'

export type SnackRecall = {
  prompt: string
  correctLabel: string
}

export type SavedSnack = {
  id: string
  ownerId: string
  title: string
  rawText: string
  seconds: number
  createdAt: number
  questions: QuizQuestion[]
  /** How many bites are stored, even when the full quiz has not been downloaded. */
  questionCount?: number
  /** The paste is stored, even when this copy only has the title and the count. */
  hasRawText?: boolean
  /** Prompt and meaning only, so Due can count without downloading every choice. */
  recall?: SnackRecall[]
  model: string | null
  smartAnswers: boolean
  speechLang?: SpeechLang
}

export function questionTotal(snack: SavedSnack): number {
  if (snack.questions.length > 0) return snack.questions.length
  return snack.questionCount ?? snack.recall?.length ?? 0
}

/** Full bites when they are already here. Otherwise a light stand-in so Due can match words. */
export function snackWithRecall(snack: SavedSnack): SavedSnack {
  if (snack.questions.length > 0 || !snack.recall?.length) return snack
  return {
    ...snack,
    questions: snack.recall.map((card, index) => ({
      id: `${snack.id}:recall:${index}`,
      noteId: snack.id,
      promptLabel: 'Word',
      prompt: card.prompt,
      correctLabel: card.correctLabel,
      choices: [{ id: `${snack.id}:recall:${index}:c`, label: card.correctLabel, correct: true }],
      explanation: { summary: `${card.prompt} means ${card.correctLabel}.`, usage: '', contrasts: [] },
    })),
  }
}

export function snackTitle(rawText: string): string {
  const line = rawText
    .split('\n')
    .map((item) => item.trim())
    .find((item) => item.length > 0) ?? ''
  const head = line.split(/[:：]/)[0]?.trim() ?? ''
  const title = head || 'Untitled snack'
  return title.length > 80 ? `${title.slice(0, 77)}…` : title
}

export function toSavedSnack(id: string, data: unknown): SavedSnack | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const questions = questionsFrom(record.questions)
  const title = typeof record.title === 'string' ? record.title.trim() : ''
  const rawText = typeof record.rawText === 'string' ? record.rawText : ''
  const ownerId = typeof record.ownerId === 'string' ? record.ownerId : ''
  const seconds = typeof record.seconds === 'number' && Number.isFinite(record.seconds) ? record.seconds : 15
  const createdAt = typeof record.createdAt === 'number' && Number.isFinite(record.createdAt) ? record.createdAt : 0
  const model = typeof record.model === 'string' ? record.model : null
  const smartAnswers = record.smartAnswers === true
  const speechLang =
    typeof record.speechLang === 'string' && isSpeechLang(record.speechLang) ? record.speechLang : undefined
  const recall = recallFrom(record.recall)
  const questionCount =
    typeof record.questionCount === 'number' && Number.isFinite(record.questionCount)
      ? Math.max(0, Math.round(record.questionCount))
      : questions.length || recall.length
  const hasRawText = record.hasRawText === true || rawText.trim().length > 0
  if (!title || !ownerId) return null
  if (questions.length === 0 && !hasRawText && questionCount === 0) return null
  return {
    id,
    ownerId,
    title,
    rawText,
    seconds,
    createdAt,
    questions,
    questionCount,
    hasRawText,
    recall,
    model,
    smartAnswers,
    speechLang,
  }
}

function recallFrom(value: unknown): SnackRecall[] {
  if (!Array.isArray(value)) return []
  const cards: SnackRecall[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const card = item as { prompt?: unknown; correctLabel?: unknown }
    if (typeof card.prompt !== 'string' || typeof card.correctLabel !== 'string') continue
    if (!card.prompt.trim() || !card.correctLabel.trim()) continue
    cards.push({ prompt: card.prompt, correctLabel: card.correctLabel })
  }
  return cards
}

function questionsFrom(value: unknown): QuizQuestion[] {
  if (typeof value === 'string') {
    try {
      return questionsFrom(JSON.parse(value))
    } catch {
      return []
    }
  }
  if (!Array.isArray(value)) return []
  return value.filter(isQuestion)
}

function isQuestion(value: unknown): value is QuizQuestion {
  if (!value || typeof value !== 'object') return false
  const question = value as Partial<QuizQuestion>
  if (typeof question.id !== 'string' || typeof question.prompt !== 'string') return false
  if (typeof question.correctLabel !== 'string' || !Array.isArray(question.choices)) return false
  if (question.choices.length === 0 || question.choices.some((choice) => !isChoice(choice))) return false
  if (!question.explanation || typeof question.explanation !== 'object') return false
  return typeof question.explanation.summary === 'string'
}

function isChoice(value: unknown): value is QuizChoice {
  if (!value || typeof value !== 'object') return false
  const choice = value as Partial<QuizChoice>
  return typeof choice.id === 'string' && typeof choice.label === 'string' && typeof choice.correct === 'boolean'
}
