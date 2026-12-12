import { useRef, useState } from 'react'
import { Button, Switch, TextField } from '@shared/ui'
import { useAuth } from '../../lib/auth/AuthProvider'
import { useGeminiKey } from '../../lib/auth/GeminiKeyProvider'
import { modelNotice } from '../../lib/gemini/client'
import type { AnswerRecord, QuizQuestion } from '../../lib/vocabulary/types'
import { snackTitle } from '../../lib/snacks/snackRecord'
import type { SavedSnack } from '../../lib/snacks/snackRecord'
import { markBiteSpoken } from '../../lib/speech/biteSpeech'
import { speakWord, stopSpeaking } from '../../lib/speech/speak'
import { useSpeechLang } from '../../lib/speech/SpeechLangProvider'
import {
  clampAutoForwardSeconds,
  readAutoForward,
  readAutoForwardSeconds,
  writeAutoForward,
  writeAutoForwardSeconds,
} from '../../lib/vocabulary/autoForward'
import { AUTO_FORWARD_MAX_SECONDS, AUTO_FORWARD_MIN_SECONDS, MISTAKE_LIMIT } from '../../lib/vocabulary/constants'
import { readAutoHear, writeAutoHear } from '../../lib/vocabulary/autoHear'
import { rememberAnswers } from '../../lib/vocabulary/memory'
import { completeSnack } from '../../lib/vocabulary/streak'
import { readThreeChances, writeThreeChances } from '../../lib/vocabulary/threeChances'
import { VocabChrome } from './VocabChrome'
import { PackChoiceFields, VocabularyInput } from './VocabularyInput'
import { VocabularyQuiz } from './VocabularyQuiz'
import { useQuizRun } from './useQuizRun'
import { useSnackSave } from './useSnackSave'

export function VocabularyPage({
  restudySnack = null,
  onHome,
}: {
  restudySnack?: SavedSnack | null
  onHome?: () => void
} = {}) {
  const { user } = useAuth()
  const { key: geminiKey } = useGeminiKey()
  const { lang, setLang } = useSpeechLang()
  const canUseSmartAnswers = Boolean(user && geminiKey)
  const rememberRef = useRef<(questions: readonly QuizQuestion[], model: string | null) => void>(() => {})
  const readyRef = useRef<() => void>(() => {})
  const autoHearRef = useRef(false)
  const quiz = useQuizRun(
    restudySnack,
    geminiKey,
    canUseSmartAnswers,
    (questions, model) => rememberRef.current(questions, model),
    () => readyRef.current(),
    (prompt, biteLang) => {
      if (!autoHearRef.current) return
      markBiteSpoken()
      try {
        speakWord(prompt, { lang: biteLang || lang })
      } catch {
        // The bite still starts when this browser cannot speak.
      }
    },
  )
  const save = useSnackSave({
    user,
    restudySnack,
    paste: quiz.paste,
    secondsText: quiz.secondsText,
    smartAnswers: quiz.smartAnswers,
    canUseSmartAnswers,
    phase: quiz.phase,
    setError: quiz.setError,
  })
  rememberRef.current = save.rememberQuestions
  readyRef.current = () => save.setSaveError('')

  const { phase } = quiz
  const [autoForward, setAutoForwardState] = useState(readAutoForward)
  const [autoForwardSeconds, setAutoForwardSecondsState] = useState(readAutoForwardSeconds)
  const [autoHear, setAutoHearState] = useState(readAutoHear)
  const [threeChances, setThreeChancesState] = useState(readThreeChances)
  const [doneAnswers, setDoneAnswers] = useState<readonly AnswerRecord[]>([])
  autoHearRef.current = autoHear
  function setAutoForward(on: boolean) {
    setAutoForwardState(on)
    writeAutoForward(on)
  }
  function setAutoForwardSeconds(seconds: number) {
    const next = clampAutoForwardSeconds(seconds)
    setAutoForwardSecondsState(next)
    writeAutoForwardSeconds(next)
  }
  function setAutoHear(on: boolean) {
    setAutoHearState(on)
    writeAutoHear(on)
  }
  function setThreeChances(on: boolean) {
    setThreeChancesState(on)
    writeThreeChances(on)
  }
  function finishDrill(answers: readonly AnswerRecord[], reason?: 'stop') {
    if (phase.kind !== 'quiz') return
    const reviewed =
      reason === 'stop'
        ? phase.questions.filter((question) => answers.some((answer) => answer.questionId === question.id))
        : phase.questions
    if (answers.length > 0) completeSnack(user?.uid ?? 'local')
    if (user) rememberAnswers(user.uid, reviewed, answers)
    save.setSaveError('')
    if (!save.saved) save.setSaveTitle(snackTitle(phase.rawText))
    quiz.setPhase({
      kind: 'done',
      questions: reviewed,
      answers: answers.slice(),
      seconds: phase.seconds,
      rawText: phase.rawText,
      pro: phase.pro,
      model: phase.model,
    })
  }
  const banner =
    user && !geminiKey ? 'Add a Brainy key in Settings to unlock Smart Answers and the tutor.' : ''

  return (
    <div className="vocab-wrap">
      {phase.kind === 'input' ? (
        <>
          <VocabChrome
            title="Brain Snack"
            subtitle="Paste text — a list, notes, or a topic — then crunch the meanings."
          />
          <VocabularyInput
            paste={quiz.paste}
            secondsText={quiz.secondsText}
            error={quiz.error}
            banner={banner}
            busy={quiz.generating}
            proceedLabel={quiz.generating ? 'Crunching with Brainy…' : 'Proceed'}
            smartAnswers={quiz.smartAnswers}
            canUseSmartAnswers={canUseSmartAnswers}
            onSmartAnswers={quiz.setSmartAnswers}
            canSave={Boolean(user)}
            saveTitle={save.saveTitle}
            saveOpen={save.saveOpen}
            saving={save.saving}
            saved={save.saved}
            saveError={save.saveError}
            onSaveTitle={(value) => {
              save.setSaveTitle(value)
              save.setSaveError('')
            }}
            onOpenSave={save.openSave}
            onSave={() => void save.saveList()}
            packs={save.packs}
            packIds={save.packIds}
            makingPack={save.makingPack}
            newPackTitle={save.newPackTitle}
            onTogglePack={(id) => {
              save.togglePack(id)
              save.setSaveError('')
            }}
            onMakingPack={(value) => {
              save.setMakingPack(value)
              save.setSaveError('')
            }}
            onNewPackTitle={(value) => {
              save.setNewPackTitle(value)
              save.setSaveError('')
            }}
            onPaste={(value) => {
              quiz.setPaste(value)
              quiz.setError('')
              save.detach()
            }}
            onSeconds={(value) => {
              quiz.setSecondsText(value)
              quiz.setError('')
            }}
            speechLang={lang}
            onSpeechLang={setLang}
            onProceed={quiz.startQuiz}
          />
        </>
      ) : null}

      {phase.kind === 'quiz' ? (
        <>
          <VocabChrome
            eyebrow="Quick Drill"
            title="Brain Snack"
            actions={
              <div className="vocab-quiz-tools">
                <div className="vocab-auto">
                  <span>Auto</span>
                  <Switch
                    size="sm"
                    checked={autoForward}
                    onChange={setAutoForward}
                    label={`Auto forward. The next bite starts ${autoForwardSeconds} ${autoForwardSeconds === 1 ? 'second' : 'seconds'} after an answer.`}
                  />
                  {autoForward ? (
                    <span className="vocab-auto__wait" role="group" aria-label="Seconds before the next bite">
                      <button
                        type="button"
                        className="vocab-auto__step"
                        aria-label="Wait one second less"
                        disabled={autoForwardSeconds <= AUTO_FORWARD_MIN_SECONDS}
                        onClick={() => setAutoForwardSeconds(autoForwardSeconds - 1)}
                      >
                        −
                      </button>
                      <span className="vocab-auto__seconds">{autoForwardSeconds}s</span>
                      <button
                        type="button"
                        className="vocab-auto__step"
                        aria-label="Wait one second more"
                        disabled={autoForwardSeconds >= AUTO_FORWARD_MAX_SECONDS}
                        onClick={() => setAutoForwardSeconds(autoForwardSeconds + 1)}
                      >
                        +
                      </button>
                    </span>
                  ) : null}
                </div>
                <div className="vocab-auto">
                  <span>3 chances</span>
                  <Switch
                    size="sm"
                    checked={threeChances}
                    onChange={setThreeChances}
                    label="3 chances. On stops the drill after three misses. Off runs the whole list, and you can stop anytime to review what you have done."
                  />
                </div>
                <div className="vocab-auto">
                  <span>Hear</span>
                  <Switch
                    size="sm"
                    checked={autoHear}
                    onChange={setAutoHear}
                    label="Auto hear. Each new bite speaks as it appears."
                  />
                </div>
                <button
                  type="button"
                  className="vocab-quick-btn"
                  disabled={doneAnswers.length === 0}
                  title={doneAnswers.length === 0 ? 'Answer one bite, then stop to review it' : 'Stop and review the bites you already answered'}
                  onClick={() => {
                    const done = doneAnswers.length
                    if (done === 0) return
                    const label = `${done} bite${done === 1 ? '' : 's'}`
                    if (!window.confirm(`Stop and review ${label}?`)) return
                    stopSpeaking()
                    finishDrill(doneAnswers, 'stop')
                  }}
                >
                  {doneAnswers.length === 0 ? 'Stop' : `Stop · ${doneAnswers.length}`}
                </button>
                <Button variant="quiet" onClick={() => quiz.setPhase({ kind: 'input' })}>
                  Edit bites
                </Button>
              </div>
            }
          />
          <VocabularyQuiz
            key={phase.runId}
            questions={phase.questions}
            seconds={phase.seconds}
            lang={lang}
            autoForward={autoForward}
            autoForwardSeconds={autoForwardSeconds}
            autoHear={autoHear}
            mistakeLimit={threeChances ? MISTAKE_LIMIT : null}
            modelNotice={phase.pro && phase.model ? modelNotice() : ''}
            tutor={phase.pro && geminiKey ? { apiKey: geminiKey } : null}
            onProgress={setDoneAnswers}
            onFinish={finishDrill}
          />
        </>
      ) : null}

      {phase.kind === 'done' ? (
        <>
          <VocabChrome
            eyebrow="Results"
            title="Brain Snack"
            subtitle="Bite-sized session complete"
            actions={
              <Button variant="quiet" onClick={() => quiz.setPhase({ kind: 'input' })}>
                Edit list
              </Button>
            }
          />
          <Finished
            questions={phase.questions}
            answers={phase.answers}
            speechLang={lang}
            correct={phase.answers.filter((answer) => answer.correct).length}
            total={phase.answers.length}
            onAgain={() => {
              stopSpeaking()
              quiz.startQuiz()
            }}
            onMissed={(questions) => quiz.practice(questions)}
            onHome={
              onHome
                ? () => {
                    stopSpeaking()
                    onHome()
                  }
                : undefined
            }
            canSave={Boolean(user) && !save.saved}
            title={save.saveTitle}
            onTitle={(value) => {
              save.setSaveTitle(value)
              save.setSaveError('')
            }}
            saving={save.saving}
            saved={save.saved}
            saveError={save.saveError}
            onSave={() => void save.saveCurrent()}
            packs={save.packs}
            packIds={save.packIds}
            makingPack={save.makingPack}
            newPackTitle={save.newPackTitle}
            onTogglePack={(id) => {
              save.togglePack(id)
              save.setSaveError('')
            }}
            onMakingPack={(value) => {
              save.setMakingPack(value)
              save.setSaveError('')
            }}
            onNewPackTitle={(value) => {
              save.setNewPackTitle(value)
              save.setSaveError('')
            }}
          />
        </>
      ) : null}
    </div>
  )
}

function WordReview({
  questions,
  answers,
  speechLang,
}: {
  questions: readonly QuizQuestion[]
  answers: readonly AnswerRecord[]
  speechLang: string
}) {
  const [hearError, setHearError] = useState('')
  if (questions.length === 0) return null

  function hear(text: string, biteLang: string) {
    try {
      speakWord(text, {
        lang: biteLang,
        onError: (message) => setHearError(message),
      })
      setHearError('')
    } catch (err) {
      setHearError(err instanceof Error ? err.message : 'Could not play that word.')
    }
  }

  return (
    <section className="vocab-review" aria-labelledby="vocab-review-title">
      <h2 id="vocab-review-title" className="ds-eyebrow">
        Words you crunched
      </h2>
      <ul className="vocab-review__list">
        {questions.flatMap((question) => {
          const answer = answers.find((item) => item.questionId === question.id)
          if (!answer) return []
          const missed = !answer.correct
          return (
            <li key={question.id}>
              <button
                type="button"
                className="vocab-review__item"
                aria-label={`${question.prompt}. Hear word`}
                onClick={() => hear(question.prompt, question.speechLang || speechLang)}
              >
                <span className="vocab-review__word">{question.prompt}</span>
                <span className="vocab-review__meaning">{question.correctLabel}</span>
                <span className={missed ? 'vocab-review__mark is-missed' : 'vocab-review__mark'}>
                  {missed ? 'Missed' : 'Got it'}
                  <span className="vocab-review__hear">Hear</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {hearError ? (
        <p className="vocab-auth-error" role="alert">
          {hearError}
        </p>
      ) : null}
    </section>
  )
}

function Finished({
  questions,
  answers,
  speechLang,
  correct,
  total,
  onAgain,
  onMissed,
  onHome,
  canSave,
  title,
  onTitle,
  saving,
  saved,
  saveError,
  onSave,
  packs,
  packIds,
  makingPack,
  newPackTitle,
  onTogglePack,
  onMakingPack,
  onNewPackTitle,
}: {
  questions: readonly QuizQuestion[]
  answers: readonly AnswerRecord[]
  speechLang: string
  correct: number
  total: number
  onAgain: () => void
  onMissed: (questions: readonly QuizQuestion[]) => void
  onHome?: () => void
  canSave: boolean
  title: string
  onTitle: (value: string) => void
  saving: boolean
  saved: boolean
  saveError: string
  onSave: () => void
  packs: readonly { id: string; title: string }[]
  packIds: readonly string[]
  makingPack: boolean
  newPackTitle: string
  onTogglePack: (id: string) => void
  onMakingPack: (value: boolean) => void
  onNewPackTitle: (value: string) => void
}) {
  const missed = questions.filter((question) =>
    answers.some((answer) => answer.questionId === question.id && !answer.correct),
  )
  const ratio = total > 0 ? correct / total : 0
  const rankClass = ratio === 1 ? 'is-perfect' : ratio >= 0.7 ? 'is-great' : 'is-good'
  const rankLabel = ratio === 1 ? '🏆 Snack Master (100%)' : ratio >= 0.7 ? '⚡️ Brain Buffet' : '🍪 Quick Nibble'

  return (
    <div className="vocab-done">
      <div className={`vocab-rank-badge ${rankClass}`}>{rankLabel}</div>
      <p className="vocab-score">
        {correct}
        <span>/{total}</span>
      </p>
      <p className="ds-subtitle">
        {correct} of {total} correct.
      </p>
      <WordReview questions={questions} answers={answers} speechLang={speechLang} />
      {missed.length > 0 ? (
        <Button onClick={() => onMissed(missed)} size="lg" block className="btn-pop">
          Practice missed ({missed.length})
        </Button>
      ) : null}
      {saved ? (
        <p className="vocab-save-toast" role="status">
          Snack saved. It’s waiting in Your Snack Vault.
        </p>
      ) : null}
      {canSave ? (
        <div className="vocab-save">
          <TextField
            label="Snack name"
            value={title}
            placeholder="French Café Words"
            disabled={saving}
            onChange={(event) => onTitle(event.target.value)}
          />
          <PackChoiceFields
            packs={packs}
            packIds={packIds}
            onTogglePack={onTogglePack}
            makingPack={makingPack}
            onMakingPack={onMakingPack}
            newPackTitle={newPackTitle}
            onNewPackTitle={onNewPackTitle}
            disabled={saving}
          />
          <Button onClick={onSave} size="lg" block className="btn-pop" disabled={saving} aria-busy={saving || undefined}>
            {saving ? 'Saving…' : 'Save Snack'}
          </Button>
          {saveError ? <p className="vocab-auth-error" role="alert">{saveError}</p> : null}
        </div>
      ) : null}
      <div className="vocab-done__actions">
        <Button onClick={onAgain} size="lg" className="btn-pop" variant={canSave ? 'quiet' : undefined}>
          Practice again
        </Button>
        {onHome ? (
          <Button onClick={onHome} size="lg" variant="quiet" className="btn-pop">
            Home
          </Button>
        ) : null}
      </div>
    </div>
  )
}
