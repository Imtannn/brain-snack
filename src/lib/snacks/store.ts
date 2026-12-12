import { uid } from '../core/uid'
import {
  apiDeletePack,
  apiDeleteSnack,
  apiGetSnack,
  apiListPacks,
  apiListSnacks,
  apiPatchSnack,
  apiPutPack,
  apiPutSnack,
  vaultToken,
} from '../api/client'
import { accountId } from '../auth/localAccounts'
import { dropSnackFromPacks, toSavedPack, type SavedPack } from './packRecord'
import { toSavedSnack, type SavedSnack } from './snackRecord'
import type { SnackDraft } from './types'

const storageKey = (userId: string) => `brain-snack.snacks.${userId}`
const packStorageKey = (userId: string) => `brain-snack.packs.${userId}`

export function readCachedSnacks(userId: string): SavedSnack[] {
  return readAllLocal(userId)
}

function readAllLocal(userId: string): SavedSnack[] {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const snacks: SavedSnack[] = []
    for (const item of parsed) {
      const id = item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' ? item.id : ''
      const snack = toSavedSnack(id, item)
      if (snack) snacks.push(snack)
    }
    return snacks
  } catch {
    return []
  }
}

function writeAllLocal(userId: string, snacks: readonly SavedSnack[]) {
  localStorage.setItem(storageKey(userId), JSON.stringify(snacks))
}

function cacheLocal(userId: string, snacks: readonly SavedSnack[]) {
  try {
    writeAllLocal(userId, snacks)
  } catch {
    // Private mode can block storage. Cloud is the source of truth.
  }
}

function cloudSession(): boolean {
  return Boolean(vaultToken())
}

async function upsertCloud(snack: SavedSnack): Promise<void> {
  if (!cloudSession()) return
  await apiPutSnack(snack)
}

export async function saveSnack(userId: string, draft: SnackDraft): Promise<string> {
  const id = uid('snack')
  const snack = toSavedSnack(id, {
    ownerId: userId,
    title: draft.title,
    rawText: draft.rawText,
    seconds: draft.seconds,
    questions: draft.questions,
    model: draft.model,
    smartAnswers: draft.smartAnswers === true,
    speechLang: draft.speechLang,
    createdAt: Date.now(),
  })
  if (!snack) throw new Error('Could not save that snack.')
  await upsertCloud(snack)
  const stored = cloudSession() ? stripSnack(snack) : snack
  cacheLocal(userId, [stored, ...readAllLocal(userId).filter((item) => item.id !== id)])
  return id
}

export async function updateSnack(
  userId: string,
  id: string,
  patch: Partial<Pick<SavedSnack, 'questions' | 'model' | 'smartAnswers' | 'rawText' | 'seconds' | 'title' | 'speechLang'>>,
): Promise<void> {
  if (cloudSession() && patch.questions === undefined) {
    const body: Record<string, unknown> = {}
    if (patch.title !== undefined) body.title = patch.title
    if (patch.rawText !== undefined) body.rawText = patch.rawText
    if (patch.seconds !== undefined) body.seconds = patch.seconds
    if (patch.model !== undefined) body.model = patch.model
    if (patch.smartAnswers !== undefined) body.smartAnswers = patch.smartAnswers
    if (patch.speechLang !== undefined) body.speechLang = patch.speechLang
    await apiPatchSnack(id, body)
    cacheLocal(
      userId,
      readAllLocal(userId).map((snack) => (snack.id === id ? { ...snack, ...patch } : snack)),
    )
    return
  }
  const listed = await listSnacks(userId)
  const current = listed.find((snack) => snack.id === id)
  if (!current) return
  const next = toSavedSnack(id, { ...current, ...patch, ownerId: userId })
  if (!next) throw new Error('Could not save that snack.')
  await upsertCloud(next)
  cacheLocal(
    userId,
    listed.map((snack) => {
      const chosen = snack.id === id ? next : snack
      return cloudSession() ? stripSnack(chosen) : chosen
    }),
  )
}

export async function listSnacks(userId: string): Promise<SavedSnack[]> {
  if (cloudSession()) {
    const previous = new Map(readAllLocal(userId).map((snack) => [snack.id, snack]))
    const rows = await apiListSnacks()
    const snacks: SavedSnack[] = []
    for (const row of rows) {
      const summary = toSavedSnack(row.id, row)
      if (!summary) continue
      const cached = previous.get(row.id)
      snacks.push(
        cached && cached.questions.length > 0
          ? { ...summary, questions: cached.questions, rawText: cached.rawText || summary.rawText }
          : summary,
      )
    }
    cacheLocal(userId, snacks.map(stripSnack))
    return snacks
  }
  return readAllLocal(userId).sort((a, b) => b.createdAt - a.createdAt)
}

export async function ensureSnack(userId: string, snack: SavedSnack): Promise<SavedSnack> {
  if (snack.questions.length > 0 || !cloudSession()) return snack
  const row = await apiGetSnack(snack.id)
  const full = toSavedSnack(row.id, { ...row, ownerId: row.ownerId || userId })
  if (!full || full.questions.length === 0) throw new Error('Could not open that snack.')
  return full
}

function stripSnack(snack: SavedSnack): SavedSnack {
  if (snack.questions.length === 0) return snack
  return {
    ...snack,
    rawText: '',
    questions: [],
    questionCount: snack.questions.length,
    recall: snack.recall?.length
      ? snack.recall
      : snack.questions.map((question) => ({ prompt: question.prompt, correctLabel: question.correctLabel })),
  }
}

export async function deleteSnack(userId: string, id: string): Promise<void> {
  if (cloudSession()) await apiDeleteSnack(id)
  cacheLocal(userId, readAllLocal(userId).filter((snack) => snack.id !== id))
  cacheLocalPacks(userId, dropSnackFromPacks(readAllLocalPacks(userId), id))
}

export function readCachedPacks(userId: string): SavedPack[] {
  return readAllLocalPacks(userId)
}

function readAllLocalPacks(userId: string): SavedPack[] {
  try {
    const raw = localStorage.getItem(packStorageKey(userId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const packs: SavedPack[] = []
    for (const item of parsed) {
      const id = item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' ? item.id : ''
      const pack = toSavedPack(id, item)
      if (pack) packs.push(pack)
    }
    return packs
  } catch {
    return []
  }
}

function writeAllLocalPacks(userId: string, packs: readonly SavedPack[]) {
  localStorage.setItem(packStorageKey(userId), JSON.stringify(packs))
}

function cacheLocalPacks(userId: string, packs: readonly SavedPack[]) {
  try {
    writeAllLocalPacks(userId, packs)
  } catch {
    // Private mode can block storage. Cloud is the source of truth.
  }
}

async function upsertCloudPack(pack: SavedPack): Promise<void> {
  if (!cloudSession()) return
  await apiPutPack(pack)
}

export async function savePack(userId: string, title: string, snackIds: readonly string[] = []): Promise<string> {
  const id = uid('pack')
  const pack = toSavedPack(id, {
    ownerId: userId,
    title,
    snackIds: snackIds.slice(),
    createdAt: Date.now(),
  })
  if (!pack) throw new Error('Name this pack before saving.')
  await upsertCloudPack(pack)
  cacheLocalPacks(userId, [pack, ...readAllLocalPacks(userId).filter((item) => item.id !== id)])
  return id
}

export async function updatePack(
  userId: string,
  id: string,
  patch: Partial<Pick<SavedPack, 'title' | 'snackIds'>>,
): Promise<void> {
  const listed = await listPacks(userId)
  const current = listed.find((pack) => pack.id === id)
  if (!current) return
  const next = toSavedPack(id, { ...current, ...patch, ownerId: userId })
  if (!next) throw new Error('Could not save that pack.')
  await upsertCloudPack(next)
  cacheLocalPacks(
    userId,
    listed.map((pack) => (pack.id === id ? next : pack)),
  )
}

export async function listPacks(userId: string): Promise<SavedPack[]> {
  if (cloudSession()) {
    const rows = await apiListPacks()
    const packs: SavedPack[] = []
    for (const row of rows) {
      const pack = toSavedPack(row.id, row)
      if (pack) packs.push(pack)
    }
    cacheLocalPacks(userId, packs)
    return packs
  }
  return readAllLocalPacks(userId).sort((a, b) => b.createdAt - a.createdAt)
}

export async function deletePack(userId: string, id: string): Promise<void> {
  if (cloudSession()) await apiDeletePack(id)
  cacheLocalPacks(userId, readAllLocalPacks(userId).filter((pack) => pack.id !== id))
}

function readEveryLocalBag(): SavedSnack[] {
  const bags: SavedSnack[] = []
  const seen = new Set<string>()
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (!key?.startsWith('brain-snack.snacks.')) continue
      for (const snack of readAllLocal(key.slice('brain-snack.snacks.'.length))) {
        if (seen.has(snack.id)) continue
        seen.add(snack.id)
        bags.push(snack)
      }
    }
  } catch {
    // Private mode can block storage. Cloud is the source of truth.
  }
  return bags
}

export async function migrateLocalSnacks(userId: string, email: string): Promise<void> {
  if (!cloudSession()) return
  try {
    const remote = await apiListSnacks()
    if (remote.length > 0) return
  } catch {
    return
  }
  const seen = new Set<string>()
  const bags = [...readAllLocal(accountId(email)), ...readEveryLocalBag()]
  for (const snack of bags) {
    if (seen.has(snack.id)) continue
    seen.add(snack.id)
    const next = toSavedSnack(snack.id, { ...snack, ownerId: userId })
    if (!next) continue
    try {
      await apiPutSnack(next)
    } catch {
      // Keep going so one bad row does not block the rest of the vault.
    }
  }
}

function readEveryLocalPackBag(): SavedPack[] {
  const bags: SavedPack[] = []
  const seen = new Set<string>()
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (!key?.startsWith('brain-snack.packs.')) continue
      for (const pack of readAllLocalPacks(key.slice('brain-snack.packs.'.length))) {
        if (seen.has(pack.id)) continue
        seen.add(pack.id)
        bags.push(pack)
      }
    }
  } catch {
    // Private mode can block storage. Cloud is the source of truth.
  }
  return bags
}

export async function migrateLocalPacks(userId: string, email: string): Promise<void> {
  if (!cloudSession()) return
  try {
    const remote = await apiListPacks()
    if (remote.length > 0) return
  } catch {
    return
  }
  const seen = new Set<string>()
  const bags = [...readAllLocalPacks(accountId(email)), ...readEveryLocalPackBag()]
  for (const pack of bags) {
    if (seen.has(pack.id)) continue
    seen.add(pack.id)
    const next = toSavedPack(pack.id, { ...pack, ownerId: userId })
    if (!next) continue
    try {
      await apiPutPack(next)
    } catch {
      // Keep going so one bad row does not block the rest of the vault.
    }
  }
}

export function snackErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Could not save that snack on this browser.'
}
