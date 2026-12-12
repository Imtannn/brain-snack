import {
  MAX_SECONDS,
  MIN_SECONDS,
  PASTE_HINT,
  PASTE_PLACEHOLDER,
} from '../../lib/vocabulary/constants'
import { isSpeechLang, SPEECH_LANGS, type SpeechLang } from '../../lib/speech/speechLang'
import { Button, Stack, Switch, TextArea, TextField } from '@shared/ui'

export function PackChoiceFields({
  packs,
  packIds,
  onTogglePack,
  makingPack,
  onMakingPack,
  newPackTitle,
  onNewPackTitle,
  disabled = false,
}: {
  packs: readonly { id: string; title: string }[]
  packIds: readonly string[]
  onTogglePack: (id: string) => void
  makingPack: boolean
  onMakingPack: (value: boolean) => void
  newPackTitle: string
  onNewPackTitle: (value: string) => void
  disabled?: boolean
}) {
  const picked = packIds.length + (makingPack ? 1 : 0)
  return (
    <>
      <fieldset className="vocab-pack-picks vocab-save-packs" disabled={disabled}>
        <legend className="ds-field__label">Add to packs</legend>
        {picked > 0 ? <p className="ds-subtitle">{picked} selected</p> : null}
        {packs.map((pack) => (
          <label key={pack.id} className="vocab-pack-pick">
            <input
              type="checkbox"
              checked={packIds.includes(pack.id)}
              disabled={disabled}
              onChange={() => onTogglePack(pack.id)}
            />
            <span>
              <span className="vocab-pack-pick__title">{pack.title}</span>
            </span>
          </label>
        ))}
        <label className="vocab-pack-pick">
          <input
            type="checkbox"
            checked={makingPack}
            disabled={disabled}
            onChange={(event) => onMakingPack(event.target.checked)}
          />
          <span>
            <span className="vocab-pack-pick__title">New pack</span>
          </span>
        </label>
      </fieldset>
      {makingPack ? (
        <TextField
          label="Pack name"
          value={newPackTitle}
          placeholder="French verbs"
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => onNewPackTitle(event.target.value)}
        />
      ) : null}
    </>
  )
}

const SAMPLE_SNACK = [
  "l'éclair: flash of lightning (literally lightning speed, like the pastry)",
  'le papillon: butterfly fluttering in the garden',
  "l'étoile: star shining in the night sky",
  'le coucher de soleil: sunset over the evening ocean',
  'la vague: ocean wave crashing onto the shore',
  'le vent: gentle breeze blowing through trees',
].join('\n')

export function VocabularyInput({
  paste,
  secondsText,
  error,
  onPaste,
  onSeconds,
  onProceed,
  busy = false,
  proceedLabel = 'Proceed',
  banner = '',
  smartAnswers = false,
  onSmartAnswers,
  canUseSmartAnswers = false,
  canSave = false,
  saveTitle = '',
  onSaveTitle,
  saveOpen = false,
  onOpenSave,
  onSave,
  saving = false,
  saved = false,
  saveError = '',
  speechLang,
  onSpeechLang,
  packs = [],
  packIds = [],
  onTogglePack,
  makingPack = false,
  onMakingPack,
  newPackTitle = '',
  onNewPackTitle,
}: {
  paste: string
  secondsText: string
  error: string
  onPaste: (value: string) => void
  onSeconds: (value: string) => void
  onProceed: () => void
  busy?: boolean
  proceedLabel?: string
  banner?: string
  smartAnswers?: boolean
  onSmartAnswers?: (value: boolean) => void
  canUseSmartAnswers?: boolean
  canSave?: boolean
  saveTitle?: string
  onSaveTitle?: (value: string) => void
  saveOpen?: boolean
  onOpenSave?: () => void
  onSave?: () => void
  saving?: boolean
  saved?: boolean
  saveError?: string
  speechLang: SpeechLang
  onSpeechLang: (lang: SpeechLang) => void
  packs?: readonly { id: string; title: string }[]
  packIds?: readonly string[]
  onTogglePack?: (id: string) => void
  makingPack?: boolean
  onMakingPack?: (value: boolean) => void
  newPackTitle?: string
  onNewPackTitle?: (value: string) => void
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (busy) return
        onProceed()
      }}
    >
      <Stack gap="4">
        {banner ? <p className="vocab-pro-banner">{banner}</p> : null}

        <div className="vocab-sample-row">
          <h5 className="vocab-section-heading">Dump your snacks</h5>
          <button
            type="button"
            className="vocab-quick-btn"
            onClick={() => {
              onPaste(SAMPLE_SNACK)
              onSpeechLang('fr-FR')
            }}
            disabled={busy}
          >
            ⚡️ Load sample snack bite
          </button>
        </div>

        <TextArea
          label="Paste anything"
          hint={PASTE_HINT}
          error={error || undefined}
          rows={12}
          value={paste}
          placeholder={PASTE_PLACEHOLDER}
          controlClassName="vocab-paste"
          onChange={(event) => onPaste(event.target.value)}
        />

        <label className="ds-field vocab-lang-field">
          <span className="ds-field__label">This list is in</span>
          <span className="ds-field__box">
            <select
              aria-label="This list is in"
              className="ds-field__control"
              value={speechLang}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value
                if (isSpeechLang(next)) onSpeechLang(next)
              }}
            >
              {SPEECH_LANGS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </span>
        </label>

        <div className="vocab-sample-row">
          <h5 className="vocab-section-heading">Crunch Timer</h5>
          <div className="vocab-timer-presets">
            <button type="button" className="vocab-quick-btn" onClick={() => onSeconds('8')} disabled={busy}>
              8s (Speed)
            </button>
            <button type="button" className="vocab-quick-btn" onClick={() => onSeconds('12')} disabled={busy}>
              12s (Normal)
            </button>
            <button type="button" className="vocab-quick-btn" onClick={() => onSeconds('20')} disabled={busy}>
              20s (Chill)
            </button>
          </div>
        </div>

        <TextField
          label="Seconds per question"
          type="number"
          inputMode="numeric"
          min={MIN_SECONDS}
          max={MAX_SECONDS}
          value={secondsText}
          hint={`From ${MIN_SECONDS} to ${MAX_SECONDS} seconds. A wrong answer or a timeout shows the English meaning.`}
          onChange={(event) => onSeconds(event.target.value)}
        />

        {canUseSmartAnswers && onSmartAnswers ? (
          <div className="vocab-smart">
            <div className="vocab-smart__copy">
              <p className="vocab-smart__label">Brainy: Smart Answers</p>
              <p className="ds-subtitle vocab-smart__hint">
                {smartAnswers
                  ? 'On — Brainy keeps every word you pasted and writes trickier wrong answers (uses your key).'
                  : 'Off — free & fast. Parses word lists locally with random distractors (no API tokens).'}
              </p>
            </div>
            <Switch
              checked={smartAnswers}
              onChange={onSmartAnswers}
              label="Brainy: Smart Answers"
              disabled={busy}
            />
          </div>
        ) : null}

        {canSave ? (
          <div className="vocab-save-inline">
            <PackChoiceFields
              packs={packs}
              packIds={packIds}
              onTogglePack={(id) => onTogglePack?.(id)}
              makingPack={makingPack}
              onMakingPack={(value) => onMakingPack?.(value)}
              newPackTitle={newPackTitle}
              onNewPackTitle={(value) => onNewPackTitle?.(value)}
              disabled={busy || saving || saved}
            />
            {saveOpen ? (
              <TextField
                label="Snack name"
                value={saveTitle}
                placeholder="French Café Words"
                disabled={busy || saving || saved}
                onChange={(event) => onSaveTitle?.(event.target.value)}
              />
            ) : null}
            <div className="vocab-proceed-row">
              <Button
                type="button"
                size="lg"
                variant="quiet"
                className="btn-pop"
                disabled={busy || saving || saved}
                aria-busy={saving || undefined}
                onClick={() => (saveOpen ? onSave?.() : onOpenSave?.())}
              >
                {saved ? 'Saved' : saving ? 'Saving…' : 'Save Snack'}
              </Button>
              <Button type="submit" size="lg" block className="btn-pop vocab-proceed-row__go" disabled={busy} aria-busy={busy || undefined}>
                {proceedLabel}
              </Button>
            </div>
            {saved ? (
              <p className="vocab-save-toast" role="status">
                Snack saved. Crunch Again plays this list from Your Snack Vault.
              </p>
            ) : null}
            {saveError ? (
              <p className="vocab-auth-error" role="alert">
                {saveError}
              </p>
            ) : null}
          </div>
        ) : (
          <Button type="submit" block size="lg" className="btn-pop" disabled={busy} aria-busy={busy || undefined}>
            {proceedLabel}
          </Button>
        )}
      </Stack>
    </form>
  )
}
