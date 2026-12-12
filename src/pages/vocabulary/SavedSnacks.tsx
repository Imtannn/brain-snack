import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Menu, MenuItem, Modal, Stack, TextField } from '@shared/ui'
import {
  dropSnackFromPacks,
  packMembers,
  secondsForPack,
  snackFromPack,
  snackFromSelection,
  unfiledSnacks,
  type SavedPack,
} from '../../lib/snacks/packRecord'
import { questionTotal, snackWithRecall, type SavedSnack } from '../../lib/snacks/snackRecord'
import { findWordHomes, type WordHome } from '../../lib/snacks/wordLookup'
import { SPEECH_LANGS, type SpeechLang } from '../../lib/speech/speechLang'
import { MAX_SECONDS, MIN_SECONDS } from '../../lib/vocabulary/constants'
import { countDue, readMemory, snackFromDue } from '../../lib/vocabulary/memory'
import { clampQuizSeconds } from '../../lib/vocabulary/quiz'
import {
  deletePack,
  deleteSnack,
  ensureSnack,
  findSavedWords,
  listPacks,
  listSnackRecall,
  listSnacks,
  readCachedPacks,
  readCachedSnacks,
  savePack,
  snackErrorMessage,
  updatePack,
  updateSnack,
} from '../../lib/snacks/store'

export function SavedSnacks({
  uid,
  onRestudy,
}: {
  uid: string
  onRestudy: (snack: SavedSnack) => void
}) {
  const [snacks, setSnacks] = useState<SavedSnack[]>(() => readCachedSnacks(uid))
  const [packs, setPacks] = useState<SavedPack[]>(() => readCachedPacks(uid))
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(
    () => readCachedSnacks(uid).length === 0 && readCachedPacks(uid).length === 0,
  )
  const [editing, setEditing] = useState<{ kind: 'snack' | 'pack'; id: string } | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)
  const [renameError, setRenameError] = useState('')
  const [editor, setEditor] = useState<PackEditor | null>(null)
  const [query, setQuery] = useState('')
  const [checkingWords, setCheckingWords] = useState(false)
  const [remoteHomes, setRemoteHomes] = useState<WordHome[]>([])
  const [lang, setLang] = useState<'all' | SpeechLang>('all')
  const [openIds, setOpenIds] = useState<string[]>([])
  const [menuKey, setMenuKey] = useState<string | null>(null)
  const [lastCrunch, setLastCrunch] = useState<LastCrunch | null>(() => readLastCrunch())
  const [packSecondsText, setPackSecondsText] = useState<Record<string, string>>(readPackSeconds)
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [dueCount, setDueCount] = useState(() =>
    countDue(readCachedSnacks(uid).map(snackWithRecall), readMemory(uid), Date.now()),
  )
  const [opening, setOpening] = useState(false)
  const editingRef = useRef(editing)
  const editorRef = useRef(editor)
  editingRef.current = editing
  editorRef.current = editor

  useEffect(() => {
    let active = true

    async function load(showLoading: boolean) {
      if (showLoading) setLoading(true)
      try {
        const nextSnacks = await listSnacks(uid)
        const nextPacks = await listPacks(uid).catch(() => null)
        if (!active) return
        setSnacks(nextSnacks)
        if (nextPacks) setPacks(nextPacks)
        setDueCount(countDue(nextSnacks.map(snackWithRecall), readMemory(uid), Date.now()))
        setError('')
      } catch (err: unknown) {
        if (!active) return
        if (showLoading) setError(snackErrorMessage(err))
      } finally {
        if (active && showLoading) setLoading(false)
      }
    }

    void load(readCachedSnacks(uid).length === 0)
    const refresh = () => {
      if (document.visibilityState === 'visible' && !editingRef.current && !editorRef.current) void load(false)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [uid])

  const loose = unfiledSnacks(snacks, packs)

  function startRename(kind: 'snack' | 'pack', id: string, title: string) {
    setEditing({ kind, id })
    setDraftTitle(title)
    setRenameError('')
    setError('')
  }

  function cancelRename() {
    setEditing(null)
    setRenameError('')
  }

  async function saveRename(kind: 'snack' | 'pack', id: string, previous: string) {
    const title = draftTitle.trim()
    if (!title) {
      setRenameError(kind === 'pack' ? 'Name this pack before saving.' : 'Name this snack before saving.')
      return
    }
    if (title === previous) {
      cancelRename()
      return
    }
    setSavingId(id)
    try {
      if (kind === 'pack') {
        await updatePack(uid, id, { title })
        setPacks((current) => current.map((item) => (item.id === id ? { ...item, title } : item)))
      } else {
        await updateSnack(uid, id, { title })
        setSnacks((current) => current.map((item) => (item.id === id ? { ...item, title } : item)))
      }
      cancelRename()
      setError('')
    } catch (err) {
      setRenameError(snackErrorMessage(err))
    } finally {
      setSavingId(null)
    }
  }

  async function removeSnack(snack: SavedSnack) {
    if (!window.confirm(`Delete “${snack.title}”?`)) return
    try {
      await deleteSnack(uid, snack.id)
      setSnacks((current) => current.filter((item) => item.id !== snack.id))
      setPacks((current) => dropSnackFromPacks(current, snack.id))
      if (editing?.kind === 'snack' && editing.id === snack.id) setEditing(null)
      setError('')
    } catch (err) {
      setError(snackErrorMessage(err))
    }
  }

  async function removePack(pack: SavedPack) {
    if (!window.confirm(`Delete pack “${pack.title}”? Snacks stay in your vault.`)) return
    try {
      await deletePack(uid, pack.id)
      setPacks((current) => current.filter((item) => item.id !== pack.id))
      if (editing?.kind === 'pack' && editing.id === pack.id) setEditing(null)
      setError('')
    } catch (err) {
      setError(snackErrorMessage(err))
    }
  }

  async function takeOut(pack: SavedPack, snackId: string) {
    const snackIds = pack.snackIds.filter((id) => id !== snackId)
    try {
      await updatePack(uid, pack.id, { snackIds })
      setPacks((current) => current.map((item) => (item.id === pack.id ? { ...item, snackIds } : item)))
      setError('')
    } catch (err) {
      setError(snackErrorMessage(err))
    }
  }

  function togglePick(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  function togglePack(ids: readonly string[]) {
    setPicked((current) => {
      const allOn = ids.length > 0 && ids.every((id) => current.includes(id))
      if (allOn) return current.filter((id) => !ids.includes(id))
      return uniqueIds([...current, ...ids])
    })
  }

  async function hydrate(list: readonly SavedSnack[]): Promise<SavedSnack[]> {
    const full = await Promise.all(list.map((snack) => ensureSnack(uid, snack)))
    setSnacks((current) => {
      const byId = new Map(full.map((snack) => [snack.id, snack]))
      return current.map((snack) => byId.get(snack.id) ?? snack)
    })
    return full
  }

  async function crunchPicked() {
    const byId = new Map(snacks.map((snack) => [snack.id, snack]))
    const chosen = picked.flatMap((id) => {
      const snack = byId.get(id)
      return snack ? [snack] : []
    })
    setOpening(true)
    try {
      const full = await hydrate(chosen)
      const play = snackFromSelection(full)
      if (!play) {
        setError('Pick a snack that already has questions.')
        return
      }
      setError('')
      onRestudy(play)
    } catch (err) {
      setError(snackErrorMessage(err))
    } finally {
      setOpening(false)
    }
  }

  async function deletePicked() {
    if (picked.length === 0) return
    const label = `${picked.length} snack${picked.length === 1 ? '' : 's'}`
    if (!window.confirm(`Delete ${label}?`)) return
    const ids = picked.slice()
    try {
      for (const id of ids) await deleteSnack(uid, id)
      setSnacks((current) => current.filter((snack) => !ids.includes(snack.id)))
      setPacks((current) => ids.reduce((next, id) => dropSnackFromPacks(next, id), current))
      setPicked([])
      setError('')
    } catch (err) {
      setError(snackErrorMessage(err))
    }
  }

  async function crunchDue() {
    setOpening(true)
    try {
      const recalled = await listSnackRecall().catch(() => null)
      const source = recalled
        ? snacks.map((snack) => {
            const recall = recalled.find((row) => row.id === snack.id)?.recall
            return recall && recall.length > 0 ? { ...snack, recall } : snack
          })
        : snacks
      if (recalled) {
        setSnacks(source)
        setDueCount(countDue(source.map(snackWithRecall), readMemory(uid), Date.now()))
      }
      const preview = snackFromDue(uid, source.map(snackWithRecall))
      if (!preview) {
        setError('Nothing is about to slip. Finish a list and those words come back when you are close to forgetting them.')
        return
      }
      const ids = new Set(preview.questions.map((question) => question.mixKey).filter((id): id is string => Boolean(id)))
      const full = await hydrate(snacks.filter((snack) => ids.has(snack.id)))
      const play = snackFromDue(uid, full)
      if (!play) {
        setError('Nothing is about to slip. Finish a list and those words come back when you are close to forgetting them.')
        return
      }
      setError('')
      onRestudy(play)
    } catch (err) {
      setError(snackErrorMessage(err))
    } finally {
      setOpening(false)
    }
  }

  async function playSnack(snack: SavedSnack) {
    setOpening(true)
    try {
      const full = await ensureSnack(uid, snack)
      setSnacks((current) => current.map((item) => (item.id === full.id ? full : item)))
      const next = { kind: 'snack' as const, id: snack.id }
      setLastCrunch(next)
      writeLastCrunch(next)
      setError('')
      onRestudy(full)
    } catch (err) {
      setError(snackErrorMessage(err))
    } finally {
      setOpening(false)
    }
  }

  function setPackTime(id: string, value: string) {
    setPackSecondsText((current) => {
      const next = { ...current, [id]: value }
      writePackSeconds(next)
      return next
    })
  }

  async function crunchPack(pack: SavedPack) {
    const members = packMembers(pack, snacks)
    setOpening(true)
    try {
      const full = await hydrate(members)
      const typed = packSecondsText[pack.id]?.trim() ?? ''
      const parsed = Number(typed)
      const seconds =
        typed === '' || !Number.isFinite(parsed) ? secondsForPack(full) : clampQuizSeconds(parsed)
      setPackTime(pack.id, String(seconds))
      const play = snackFromPack(pack, full, seconds)
      if (!play) {
        setError('Add a snack with questions before crunching this pack.')
        return
      }
      const next = { kind: 'pack' as const, id: pack.id }
      setLastCrunch(next)
      writeLastCrunch(next)
      setError('')
      onRestudy(play)
    } catch (err) {
      setError(snackErrorMessage(err))
    } finally {
      setOpening(false)
    }
  }

  async function commitEditor() {
    if (!editor) return
    const title = editor.title.trim()
    if (!title) {
      setEditor({ ...editor, error: 'Name this pack before saving.' })
      return
    }
    setEditor({ ...editor, saving: true, error: '' })
    try {
      if (editor.mode === 'create') {
        const id = await savePack(uid, title, editor.selected)
        const pack = {
          id,
          ownerId: uid,
          title,
          snackIds: editor.selected.slice(),
          createdAt: Date.now(),
        }
        setPacks((current) => [pack, ...current.filter((item) => item.id !== id)])
      } else {
        const snackIds = uniqueIds([...editor.existingIds, ...editor.selected])
        await updatePack(uid, editor.packId, { snackIds })
        setPacks((current) =>
          current.map((item) => (item.id === editor.packId ? { ...item, snackIds } : item)),
        )
      }
      setEditor(null)
      setError('')
    } catch (err) {
      setEditor({ ...editor, saving: false, error: snackErrorMessage(err) })
    }
  }

  useEffect(() => {
    const typed = query.trim()
    if (!typed) {
      setRemoteHomes([])
      setCheckingWords(false)
      return
    }
    let active = true
    setCheckingWords(true)
    const timer = window.setTimeout(() => {
      void findSavedWords(typed)
        .then((hits) => {
          if (!active) return
          setRemoteHomes(
            hits.map((hit) => ({
              snackId: hit.id,
              snackTitle: hit.title,
              packTitles: packs.filter((pack) => pack.snackIds.includes(hit.id)).map((pack) => pack.title),
              prompt: hit.prompt,
              correctLabel: hit.correctLabel,
            })),
          )
        })
        .catch(() => {
          if (active) setRemoteHomes([])
        })
        .finally(() => {
          if (active) setCheckingWords(false)
        })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [query, packs])

  const needle = query.trim().toLowerCase()
  const homes = mergeHomes(findWordHomes(snacks, packs, query), remoteHomes)
  const wordIds = new Set(homes.map((home) => home.snackId))
  const shownHomes = homes.slice(0, 20)
  const languages = SPEECH_LANGS.filter((item) => snacks.some((snack) => snack.speechLang === item.id))
  const continueTarget = resolveContinue(lastCrunch, snacks, packs, playSnack, crunchPack)

  return (
    <section className="vocab-snacks" aria-label="Your Snack Vault">
      <div className="vocab-sample-row">
        <h2 className="vocab-section-heading">Your Snack Vault</h2>
        <button
          type="button"
          className="vocab-quick-btn"
          onClick={() =>
            setEditor({
              mode: 'create',
              title: '',
              selected: [],
              existingIds: [],
              choices: snacks,
              saving: false,
              error: '',
            })
          }
        >
          New pack
        </button>
        <button
          type="button"
          className={picking ? 'vocab-quick-btn is-on' : 'vocab-quick-btn'}
          aria-pressed={picking}
          onClick={() => {
            setPicking((on) => !on)
            setPicked([])
          }}
        >
          {picking ? 'Done' : 'Select'}
        </button>
        <button type="button" className="vocab-quick-btn" onClick={crunchDue}>
          {dueCount > 0 ? `Due · ${dueCount}` : 'Due'}
        </button>
      </div>
      <input
        type="search"
        className="vocab-vault-search"
        placeholder="Paste a word to see where it’s saved"
        aria-label="Find a saved word"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {needle ? (
        <div className="vocab-word-hits" aria-live="polite">
          {checkingWords && homes.length === 0 ? <p className="ds-subtitle">Checking saved words…</p> : null}
          {!checkingWords && homes.length === 0 && !titleMatches(snacks, packs, needle) ? (
            <p className="ds-subtitle">That word isn’t saved in a snack yet.</p>
          ) : null}
          {shownHomes.map((home) => (
            <article key={`${home.snackId}:${home.prompt}:${home.correctLabel}`} className="vocab-word-hit">
              <p className="vocab-snack__title">{home.prompt}</p>
              <p className="ds-subtitle">{home.correctLabel}</p>
              <p className="ds-subtitle">Snack · {home.snackTitle}</p>
              <p className="ds-subtitle">
                {home.packTitles.length > 0 ? `Pack · ${home.packTitles.join(', ')}` : 'Not in a pack'}
              </p>
            </article>
          ))}
          {homes.length > shownHomes.length ? (
            <p className="ds-subtitle">Showing {shownHomes.length} of {homes.length} matches.</p>
          ) : null}
        </div>
      ) : null}
      {languages.length > 1 ? (
        <div className="vocab-vault-filters" role="group" aria-label="Language">
          <button
            type="button"
            className={lang === 'all' ? 'vocab-vault-chip is-on' : 'vocab-vault-chip'}
            aria-pressed={lang === 'all'}
            onClick={() => setLang('all')}
          >
            All
          </button>
          {languages.map((item) => (
            <button
              key={item.id}
              type="button"
              className={lang === item.id ? 'vocab-vault-chip is-on' : 'vocab-vault-chip'}
              aria-pressed={lang === item.id}
              onClick={() => setLang(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
      {continueTarget ? (
        <div className="vocab-continue">
          <div className="vocab-snack__copy">
            <p className="vocab-snack__title">{continueTarget.title}</p>
            <p className="ds-subtitle">{continueTarget.detail}</p>
          </div>
          <Button size="sm" className="btn-pop" onClick={continueTarget.play}>
            Crunch
          </Button>
        </div>
      ) : null}
      {loading ? <p className="ds-subtitle">Loading your snacks…</p> : null}
      {opening ? <p className="ds-subtitle">Opening that snack…</p> : null}
      {error ? (
        <p className="vocab-auth-error" role="alert">
          {error}
        </p>
      ) : null}
      {!loading && snacks.length === 0 && packs.length === 0 && !error ? (
        <p className="ds-subtitle">Save a snack, then crunch it again here.</p>
      ) : null}

      <Stack gap="3">
        {packs.map((pack) => {
          const members = packMembers(pack, snacks)
          const shown = visibleSnacks(members, pack.title, needle, lang, wordIds)
          const titleHit = needle.length > 0 && pack.title.toLowerCase().includes(needle)
          const langHit = lang === 'all' || members.length === 0 || members.some((snack) => snack.speechLang === lang)
          if (shown.length === 0 && !(titleHit && langHit) && needle.length > 0) return null
          if (shown.length === 0 && !langHit) return null
          const open = picking || needle.length > 0 || openIds.includes(pack.id)
          const memberIds = members.map((snack) => snack.id)
          const renaming = editing?.kind === 'pack' && editing.id === pack.id
          return (
            <article key={pack.id} className="vocab-pack">
              {renaming ? (
                <RenameForm
                  label="Pack name"
                  value={draftTitle}
                  error={renameError}
                  busy={savingId === pack.id}
                  onChange={setDraftTitle}
                  onSave={() => void saveRename('pack', pack.id, pack.title)}
                  onCancel={cancelRename}
                />
              ) : (
                <div className="vocab-pack__head">
                  {picking ? (
                    <input
                      type="checkbox"
                      className="vocab-pick"
                      checked={memberIds.length > 0 && memberIds.every((id) => picked.includes(id))}
                      aria-label={`Select all snacks in ${pack.title}`}
                      onChange={() => togglePack(memberIds)}
                    />
                  ) : null}
                  <div className="vocab-snack__copy">
                    <p className="vocab-snack__title">{pack.title}</p>
                    <p className="ds-subtitle">{packMeta(members)}</p>
                  </div>
                  <div className="vocab-snack__actions">
                    <Button size="sm" className="btn-pop" onClick={() => crunchPack(pack)}>
                      Crunch pack
                    </Button>
                    <Button
                      size="sm"
                      variant="quiet"
                      aria-expanded={open}
                      aria-label={open ? `Hide ${pack.title}` : `Open ${pack.title}`}
                      onClick={() =>
                        setOpenIds((current) =>
                          current.includes(pack.id) ? current.filter((id) => id !== pack.id) : [...current, pack.id],
                        )
                      }
                    >
                      {open ? 'Hide' : 'Open'}
                    </Button>
                    <MoreMenu
                      label={`More actions for ${pack.title}`}
                      open={menuKey === `pack:${pack.id}`}
                      onToggle={() => setMenuKey((current) => (current === `pack:${pack.id}` ? null : `pack:${pack.id}`))}
                    >
                      <MenuItem
                        onClick={() => {
                          setMenuKey(null)
                          startRename('pack', pack.id, pack.title)
                        }}
                      >
                        Rename
                      </MenuItem>
                      <MenuItem
                        onClick={() => {
                          setMenuKey(null)
                          setEditor({
                            mode: 'add',
                            packId: pack.id,
                            title: pack.title,
                            selected: [],
                            existingIds: pack.snackIds,
                            choices: snacks.filter((snack) => !pack.snackIds.includes(snack.id)),
                            saving: false,
                            error: '',
                          })
                        }}
                      >
                        Add snacks
                      </MenuItem>
                      <MenuItem
                        danger
                        onClick={() => {
                          setMenuKey(null)
                          void removePack(pack)
                        }}
                      >
                        Delete pack
                      </MenuItem>
                    </MoreMenu>
                  </div>
                </div>
              )}
              <PackTime
                title={pack.title}
                value={packSecondsText[pack.id] ?? String(secondsForPack(members))}
                onChange={(value) => setPackTime(pack.id, value)}
              />
              {open ? (
                <ul className="vocab-pack__snacks">
                  {shown.map((snack) => (
                    <li key={snack.id}>
                      <SnackRow
                        snack={snack}
                        editing={editing?.kind === 'snack' && editing.id === snack.id}
                        draftTitle={draftTitle}
                        renameError={renameError}
                        saving={savingId === snack.id}
                        menuOpen={menuKey === `snack:${snack.id}`}
                        onToggleMenu={() =>
                          setMenuKey((current) => (current === `snack:${snack.id}` ? null : `snack:${snack.id}`))
                        }
                        onDraftTitle={setDraftTitle}
                        onStartRename={() => startRename('snack', snack.id, snack.title)}
                        onSaveRename={() => void saveRename('snack', snack.id, snack.title)}
                        onCancelRename={cancelRename}
                        onRestudy={() => playSnack(snack)}
                        onDelete={() => void removeSnack(snack)}
                        picked={picking ? picked.includes(snack.id) : undefined}
                        onPick={picking ? () => togglePick(snack.id) : undefined}
                        extraAction={{
                          title: 'Remove from pack',
                          onClick: () => void takeOut(pack, snack.id),
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          )
        })}

        {visibleSnacks(loose, '', needle, lang, wordIds).length > 0 ? (
          <LooseSnacks
            snacks={visibleSnacks(loose, '', needle, lang, wordIds)}
            grouped={packs.length > 0}
            open={picking || packs.length === 0 || needle.length > 0 || openIds.includes('loose')}
            picking={picking}
            picked={picked}
            onPick={togglePick}
            onToggle={() =>
              setOpenIds((current) =>
                current.includes('loose') ? current.filter((id) => id !== 'loose') : [...current, 'loose'],
              )
            }
            editing={editing}
            draftTitle={draftTitle}
            renameError={renameError}
            savingId={savingId}
            menuKey={menuKey}
            onToggleMenu={(id) => setMenuKey((current) => (current === `snack:${id}` ? null : `snack:${id}`))}
            onDraftTitle={setDraftTitle}
            onStartRename={(snack) => startRename('snack', snack.id, snack.title)}
            onSaveRename={(snack) => void saveRename('snack', snack.id, snack.title)}
            onCancelRename={cancelRename}
            onRestudy={playSnack}
            onDelete={(snack) => void removeSnack(snack)}
          />
        ) : null}
      </Stack>

      {picking ? (
        <div className="vocab-basket">
          <p className="vocab-basket__count">{picked.length} selected</p>
          <Button size="sm" className="btn-pop" aria-label="Crunch selected" disabled={picked.length === 0} onClick={crunchPicked}>
            Crunch
          </Button>
          <Button size="sm" variant="quiet" aria-label="Delete selected" disabled={picked.length === 0} onClick={() => void deletePicked()}>
            Delete
          </Button>
        </div>
      ) : null}

      <PackEditorModal
        editor={editor}
        onClose={() => setEditor(null)}
        onTitle={(title) => editor && setEditor({ ...editor, title, error: '' })}
        onToggle={(id) => editor && setEditor({ ...editor, selected: toggleId(editor.selected, id) })}
        onSave={() => void commitEditor()}
      />
    </section>
  )
}

type PackEditor = {
  title: string
  selected: string[]
  existingIds: string[]
  choices: SavedSnack[]
  saving: boolean
  error: string
} & ({ mode: 'create' } | { mode: 'add'; packId: string })

function PackEditorModal({
  editor,
  onClose,
  onTitle,
  onToggle,
  onSave,
}: {
  editor: PackEditor | null
  onClose: () => void
  onTitle: (value: string) => void
  onToggle: (id: string) => void
  onSave: () => void
}) {
  const openId = editor ? (editor.mode === 'add' ? `add:${editor.packId}` : 'create') : ''
  const [snackQuery, setSnackQuery] = useState('')
  const [seen, setSeen] = useState(openId)
  if (seen !== openId) {
    setSeen(openId)
    setSnackQuery('')
  }
  if (!editor) return null
  const creating = editor.mode === 'create'
  const needle = snackQuery.trim().toLowerCase()
  const shown = needle
    ? editor.choices.filter((snack) => snack.title.toLowerCase().includes(needle))
    : editor.choices
  return (
    <Modal
      open
      title={creating ? 'New pack' : `Add snacks to ${editor.title}`}
      onClose={onClose}
      busy={editor.saving}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave()
        }}
      >
        <Stack gap="4">
          {creating ? (
            <TextField
              label="Pack name"
              value={editor.title}
              placeholder="French verbs"
              autoComplete="off"
              autoFocus
              disabled={editor.saving}
              onChange={(event) => onTitle(event.target.value)}
            />
          ) : null}
          {editor.choices.length > 0 ? (
            <fieldset className="vocab-pack-picks">
              <legend className="ds-field__label">Snacks</legend>
              <input
                type="search"
                className="vocab-vault-search"
                placeholder="Search snacks"
                aria-label="Search snacks to add"
                value={snackQuery}
                onChange={(event) => setSnackQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault()
                }}
              />
              {editor.selected.length > 0 ? (
                <p className="ds-subtitle">
                  {editor.selected.length} selected
                </p>
              ) : null}
              {shown.length === 0 ? <p className="ds-subtitle">No snacks match that search.</p> : null}
              {shown.map((snack) => (
                <label key={snack.id} className="vocab-pack-pick">
                  <input
                    type="checkbox"
                    checked={editor.selected.includes(snack.id)}
                    disabled={editor.saving}
                    onChange={() => onToggle(snack.id)}
                  />
                  <span>
                    <span className="vocab-pack-pick__title">{snack.title}</span>
                    <span className="ds-subtitle">{snackMeta(snack)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="ds-subtitle">
              {creating ? 'You can add snacks after you create the pack.' : 'Every snack is already in this pack.'}
            </p>
          )}
          {editor.error ? (
            <p className="vocab-auth-error" role="alert">
              {editor.error}
            </p>
          ) : null}
          <Button type="submit" block className="btn-pop" disabled={editor.saving}>
            {editor.saving ? 'Saving…' : creating ? 'Create pack' : 'Add to pack'}
          </Button>
        </Stack>
      </form>
    </Modal>
  )
}

function PackTime({
  title,
  value,
  onChange,
}: {
  title: string
  value: string
  onChange: (value: string) => void
}) {
  const current = Number(value)
  return (
    <div className="vocab-pack-time">
      <span className="vocab-pack-time__label">Per word</span>
      <div className="vocab-timer-presets">
        {['8', '12', '20'].map((preset) => (
          <button
            key={preset}
            type="button"
            className={current === Number(preset) ? 'vocab-quick-btn is-on' : 'vocab-quick-btn'}
            onClick={() => onChange(preset)}
          >
            {preset}s
          </button>
        ))}
      </div>
      <input
        type="number"
        inputMode="numeric"
        className="vocab-pack-time__input"
        aria-label={`Seconds per word in ${title}`}
        min={MIN_SECONDS}
        max={MAX_SECONDS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

function LooseSnacks({
  snacks,
  grouped,
  open,
  picking,
  picked,
  onPick,
  onToggle,
  editing,
  draftTitle,
  renameError,
  savingId,
  menuKey,
  onToggleMenu,
  onDraftTitle,
  onStartRename,
  onSaveRename,
  onCancelRename,
  onRestudy,
  onDelete,
}: {
  snacks: SavedSnack[]
  grouped: boolean
  open: boolean
  picking: boolean
  picked: string[]
  onPick: (id: string) => void
  onToggle: () => void
  editing: { kind: 'snack' | 'pack'; id: string } | null
  draftTitle: string
  renameError: string
  savingId: string | null
  menuKey: string | null
  onToggleMenu: (id: string) => void
  onDraftTitle: (value: string) => void
  onStartRename: (snack: SavedSnack) => void
  onSaveRename: (snack: SavedSnack) => void
  onCancelRename: () => void
  onRestudy: (snack: SavedSnack) => void
  onDelete: (snack: SavedSnack) => void
}) {
  return (
    <div className="vocab-loose">
      {grouped ? (
        <div className="vocab-pack__head">
          <Button size="sm" variant="quiet" aria-expanded={open} onClick={onToggle}>
            {open ? 'Hide loose snacks' : 'Open loose snacks'}
          </Button>
          <p className="ds-subtitle">
            {snacks.length} snack{snacks.length === 1 ? '' : 's'} not in a pack
          </p>
        </div>
      ) : null}
      {open ? (
        <Stack gap="2">
          {snacks.map((snack) => (
            <SnackRow
              key={snack.id}
              snack={snack}
              editing={editing?.kind === 'snack' && editing.id === snack.id}
              draftTitle={draftTitle}
              renameError={renameError}
              saving={savingId === snack.id}
              menuOpen={menuKey === `snack:${snack.id}`}
              onToggleMenu={() => onToggleMenu(snack.id)}
              onDraftTitle={onDraftTitle}
              onStartRename={() => onStartRename(snack)}
              onSaveRename={() => onSaveRename(snack)}
              onCancelRename={onCancelRename}
              onRestudy={() => onRestudy(snack)}
              onDelete={() => onDelete(snack)}
              picked={picking ? picked.includes(snack.id) : undefined}
              onPick={picking ? () => onPick(snack.id) : undefined}
            />
          ))}
        </Stack>
      ) : null}
    </div>
  )
}

function MoreMenu({
  label,
  open,
  onToggle,
  children,
}: {
  label: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className="vocab-more">
      <Button size="sm" variant="quiet" aria-label={label} aria-expanded={open} aria-haspopup="menu" onClick={onToggle}>
        More
      </Button>
      {open ? <Menu>{children}</Menu> : null}
    </div>
  )
}

function SnackRow({
  snack,
  editing,
  draftTitle,
  renameError,
  saving,
  menuOpen,
  onToggleMenu,
  onDraftTitle,
  onStartRename,
  onSaveRename,
  onCancelRename,
  onRestudy,
  onDelete,
  extraAction,
  picked,
  onPick,
}: {
  snack: SavedSnack
  editing: boolean
  draftTitle: string
  renameError: string
  saving: boolean
  menuOpen: boolean
  onToggleMenu: () => void
  onDraftTitle: (value: string) => void
  onStartRename: () => void
  onSaveRename: () => void
  onCancelRename: () => void
  onRestudy: () => void
  onDelete?: () => void
  extraAction?: { title: string; onClick: () => void }
  picked?: boolean
  onPick?: () => void
}) {
  const count = questionTotal(snack)
  return (
    <article className="vocab-snack vocab-line">
      {editing ? (
        <RenameForm
          label="Snack name"
          value={draftTitle}
          error={renameError}
          busy={saving}
          onChange={onDraftTitle}
          onSave={onSaveRename}
          onCancel={onCancelRename}
        />
      ) : (
        <>
          <div className="vocab-line__lead">
            {onPick ? (
              <input
                type="checkbox"
                className="vocab-pick"
                checked={picked === true}
                aria-label={`Select ${snack.title}`}
                onChange={onPick}
              />
            ) : null}
            <button type="button" className="vocab-snack__title vocab-line__title vocab-line__open" onClick={onRestudy}>
              {snack.title}
            </button>
          </div>
          <div className="vocab-line__meta">
          <p className="ds-subtitle vocab-line__count">
            {count === 0 ? 'Saved list' : `${count} question${count === 1 ? '' : 's'}`}
          </p>
          <div className="vocab-snack__actions">
            <Button size="sm" className="btn-pop" onClick={onRestudy}>
              Crunch
            </Button>
            <MoreMenu label={`More actions for ${snack.title}`} open={menuOpen} onToggle={onToggleMenu}>
              <MenuItem
                onClick={() => {
                  onToggleMenu()
                  onStartRename()
                }}
              >
                Rename
              </MenuItem>
              {extraAction ? (
                <MenuItem
                  onClick={() => {
                    onToggleMenu()
                    extraAction.onClick()
                  }}
                >
                  {extraAction.title}
                </MenuItem>
              ) : null}
              {onDelete ? (
                <MenuItem
                  danger
                  onClick={() => {
                    onToggleMenu()
                    onDelete()
                  }}
                >
                  Delete
                </MenuItem>
              ) : null}
            </MoreMenu>
          </div>
          </div>
        </>
      )}
    </article>
  )
}

function RenameForm({
  label,
  value,
  error,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  label: string
  value: string
  error: string
  busy: boolean
  onChange: (value: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <form
      className="vocab-snack__rename"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <TextField
        label={label}
        size="sm"
        value={value}
        error={error || undefined}
        disabled={busy}
        autoComplete="off"
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onCancel()
          }
        }}
      />
      <div className="vocab-snack__actions">
        <Button type="submit" size="sm" className="btn-pop" disabled={busy}>
          {busy ? 'Saving…' : 'Save name'}
        </Button>
        <Button type="button" size="sm" variant="quiet" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

type LastCrunch = { kind: 'snack' | 'pack'; id: string }

const LAST_CRUNCH_KEY = 'brain-snack.lastCrunch'
const PACK_SECONDS_KEY = 'brain-snack.packSeconds'

function readPackSeconds(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PACK_SECONDS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const next: Record<string, string> = {}
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'string' || typeof value === 'number') next[id] = String(value)
    }
    return next
  } catch {
    return {}
  }
}

function writePackSeconds(value: Record<string, string>): void {
  try {
    localStorage.setItem(PACK_SECONDS_KEY, JSON.stringify(value))
  } catch {
    // The time still applies to this crunch.
  }
}

function readLastCrunch(): LastCrunch | null {
  try {
    const raw = localStorage.getItem(LAST_CRUNCH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LastCrunch>
    if ((parsed.kind === 'snack' || parsed.kind === 'pack') && typeof parsed.id === 'string') {
      return { kind: parsed.kind, id: parsed.id }
    }
  } catch {
    // A missing memory just falls back to the newest snack.
  }
  return null
}

function writeLastCrunch(value: LastCrunch): void {
  try {
    localStorage.setItem(LAST_CRUNCH_KEY, JSON.stringify(value))
  } catch {
    // The continue row still updates for this visit.
  }
}

function mergeHomes(local: readonly WordHome[], remote: readonly WordHome[]): WordHome[] {
  const seen = new Set(local.map((home) => `${home.snackId}\n${home.prompt}\n${home.correctLabel}`))
  const homes = [...local]
  for (const home of remote) {
    const key = `${home.snackId}\n${home.prompt}\n${home.correctLabel}`
    if (seen.has(key)) continue
    seen.add(key)
    homes.push(home)
  }
  return homes
}

function visibleSnacks(
  snacks: readonly SavedSnack[],
  groupTitle: string,
  needle: string,
  lang: 'all' | SpeechLang,
  wordIds: ReadonlySet<string>,
): SavedSnack[] {
  const titleHit = needle.length > 0 && groupTitle.toLowerCase().includes(needle)
  return snacks.filter((snack) => {
    if (lang !== 'all' && snack.speechLang !== lang) return false
    if (!needle || titleHit) return true
    if (wordIds.has(snack.id)) return true
    return snack.title.toLowerCase().includes(needle)
  })
}

function titleMatches(snacks: readonly SavedSnack[], packs: readonly SavedPack[], needle: string): boolean {
  if (!needle) return false
  return (
    snacks.some((snack) => snack.title.toLowerCase().includes(needle)) ||
    packs.some((pack) => pack.title.toLowerCase().includes(needle))
  )
}

function resolveContinue(
  last: LastCrunch | null,
  snacks: readonly SavedSnack[],
  packs: readonly SavedPack[],
  playSnack: (snack: SavedSnack) => void,
  crunchPack: (pack: SavedPack) => void,
): { title: string; detail: string; play: () => void } | null {
  if (last?.kind === 'pack') {
    const pack = packs.find((item) => item.id === last.id)
    if (pack) return { title: pack.title, detail: 'Last pack you opened', play: () => crunchPack(pack) }
  }
  if (last?.kind === 'snack') {
    const snack = snacks.find((item) => item.id === last.id)
    if (snack) return { title: snack.title, detail: 'Last list you opened', play: () => playSnack(snack) }
  }
  const newest = snacks.reduce<SavedSnack | null>((best, snack) => {
    if (!best || snack.createdAt > best.createdAt) return snack
    return best
  }, null)
  if (!newest) return null
  return { title: newest.title, detail: 'Most recent snack', play: () => playSnack(newest) }
}

function snackMeta(snack: SavedSnack): string {
  const total = questionTotal(snack)
  const count = total === 0 ? 'Saved list' : `${total} questions`
  if (!snack.createdAt) return count
  const date = new Date(snack.createdAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${count} · ${date}`
}

function packMeta(members: readonly SavedSnack[]): string {
  const snacks = `${members.length} snack${members.length === 1 ? '' : 's'}`
  const questions = members.reduce((total, snack) => total + questionTotal(snack), 0)
  if (questions === 0) return snacks
  return `${snacks} · ${questions} questions`
}

function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    next.push(id)
  }
  return next
}

