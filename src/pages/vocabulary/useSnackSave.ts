import { useEffect, useState } from 'react'
import type { AuthUser } from '../../lib/auth/AuthProvider'
import type { SavedPack } from '../../lib/snacks/packRecord'
import { listPacks, savePack, saveSnack, snackErrorMessage, updatePack, updateSnack } from '../../lib/snacks/store'
import { snackTitle, type SavedSnack } from '../../lib/snacks/snackRecord'
import { useSpeechLang } from '../../lib/speech/SpeechLangProvider'
import { clampQuizSeconds } from '../../lib/vocabulary/quiz'
import type { QuizQuestion } from '../../lib/vocabulary/types'
import type { VocabPhase } from './quizPhase'

const recentRawStart = new Map<string, number>()

/** One claim per snack so Strict Mode cannot ask Brainy twice for the same list. */
export function claimRawStart(id: string): boolean {
  const now = Date.now()
  const previous = recentRawStart.get(id) ?? 0
  if (now - previous < 1500) return false
  recentRawStart.set(id, now)
  return true
}

export function useSnackSave({
  user,
  restudySnack,
  paste,
  secondsText,
  smartAnswers,
  canUseSmartAnswers,
  phase,
  setError,
}: {
  user: AuthUser | null
  restudySnack: SavedSnack | null
  paste: string
  secondsText: string
  smartAnswers: boolean
  canUseSmartAnswers: boolean
  phase: VocabPhase
  setError: (value: string) => void
}) {
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(Boolean(restudySnack))
  const [saveTitle, setSaveTitle] = useState(restudySnack?.title ?? '')
  const [saveError, setSaveError] = useState('')
  const [saveOpen, setSaveOpen] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(restudySnack?.id ?? null)
  const [attachQuestions, setAttachQuestions] = useState(
    Boolean(restudySnack && restudySnack.questions.length === 0),
  )
  const [packs, setPacks] = useState<SavedPack[]>([])
  const [packIds, setPackIds] = useState<string[]>([])
  const [makingPack, setMakingPack] = useState(false)
  const [newPackTitle, setNewPackTitle] = useState('')
  const { lang } = useSpeechLang()

  useEffect(() => {
    if (!user) return
    let active = true
    void listPacks(user.uid)
      .then((next) => {
        if (active) setPacks(next)
      })
      .catch(() => {
        // Saving still works. The pack list stays empty until the next open.
      })
    return () => {
      active = false
    }
  }, [user])

  function rememberQuestions(questions: readonly QuizQuestion[], model: string | null) {
    if (!user || !savedId || !attachQuestions || questions.length === 0) return
    setAttachQuestions(false)
    void updateSnack(user.uid, savedId, {
      questions: questions.slice(),
      model,
      smartAnswers: false,
    }).catch(() => {
      // The current run still uses these questions. The next Crunch Again retries the save.
      setAttachQuestions(true)
    })
  }

  function detach() {
    setSaved(false)
    setSavedId(null)
    setAttachQuestions(false)
    setSaveOpen(false)
  }

  function openSave() {
    if (!paste.trim()) {
      setError('Paste a list, notes, or a topic before saving.')
      return
    }
    setSaveTitle((current) => current.trim() || snackTitle(paste))
    setSaveOpen(true)
    setSaveError('')
    setError('')
    if (user) {
      void listPacks(user.uid)
        .then(setPacks)
        .catch(() => {
          // The last list stays on screen.
        })
    }
  }

  function togglePack(id: string) {
    setPackIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  function packReady(): boolean {
    if (makingPack && !newPackTitle.trim()) {
      setSaveError('Name the pack before saving.')
      return false
    }
    if (packIds.some((id) => !packs.some((pack) => pack.id === id))) {
      setSaveError('That pack is no longer in your vault.')
      return false
    }
    return true
  }

  async function fileSnack(userId: string, snackId: string): Promise<void> {
    const chosen = packs.filter((pack) => packIds.includes(pack.id))
    for (const pack of chosen) {
      if (pack.snackIds.includes(snackId)) continue
      const snackIds = [...pack.snackIds, snackId]
      await updatePack(userId, pack.id, { snackIds })
      setPacks((current) => current.map((item) => (item.id === pack.id ? { ...item, snackIds } : item)))
    }
    if (!makingPack) return
    const title = newPackTitle.trim()
    const id = await savePack(userId, title, [snackId])
    setPacks((current) => [
      { id, ownerId: userId, title, snackIds: [snackId], createdAt: Date.now() },
      ...current.filter((pack) => pack.id !== id),
    ])
    setPackIds((current) => (current.includes(id) ? current : [...current, id]))
    setMakingPack(false)
    setNewPackTitle('')
  }

  async function storeSnack(draft: Parameters<typeof saveSnack>[1], attach: boolean) {
    if (!user || saving || saved) return
    if (!packReady()) return
    setSaving(true)
    setSaveError('')
    try {
      const id = savedId ?? (await saveSnack(user.uid, draft))
      setSavedId(id)
      if (attach) setAttachQuestions(true)
      try {
        await fileSnack(user.uid, id)
      } catch (err) {
        throw new Error(`The snack is saved. ${snackErrorMessage(err)}`)
      }
      setSaved(true)
      setSaveOpen(false)
    } catch (err) {
      setSaveError(snackErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function saveList() {
    const text = paste.trim()
    if (!text) {
      setError('Paste a list, notes, or a topic before saving.')
      return
    }
    const title = saveTitle.trim() || snackTitle(text)
    setSaveTitle(title)
    await storeSnack(
      {
        title,
        rawText: text,
        seconds: clampQuizSeconds(Number(secondsText)),
        questions: [],
        model: null,
        smartAnswers: Boolean(canUseSmartAnswers && smartAnswers),
        speechLang: lang,
      },
      true,
    )
  }

  async function saveCurrent() {
    if (phase.kind !== 'done') return
    const title = saveTitle.trim()
    if (!title) {
      setSaveError('Name this snack before saving.')
      return
    }
    await storeSnack(
      {
        title,
        rawText: phase.rawText,
        seconds: phase.seconds,
        questions: phase.questions,
        model: phase.model,
        smartAnswers: false,
        speechLang: lang,
      },
      false,
    )
  }

  return {
    saving,
    saved,
    saveTitle,
    saveError,
    saveOpen,
    packs,
    packIds,
    makingPack,
    newPackTitle,
    setSaveTitle,
    setSaveError,
    togglePack,
    setMakingPack,
    setNewPackTitle,
    rememberQuestions,
    detach,
    openSave,
    saveList,
    saveCurrent,
  }
}
