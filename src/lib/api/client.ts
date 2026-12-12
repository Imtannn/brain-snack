export type ApiUser = {
  uid: string
  email: string | null
}

const TOKEN_KEY = 'brain-snack.vaultToken'
const USER_KEY = 'brain-snack.vaultUser'

export function vaultToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function cachedUser(): ApiUser | null {
  if (!vaultToken()) return null
  try {
    const raw = localStorage.getItem(USER_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const row = parsed as { uid?: unknown; email?: unknown }
    if (typeof row.uid !== 'string' || !row.uid) return null
    return { uid: row.uid, email: typeof row.email === 'string' ? row.email : null }
  } catch {
    return null
  }
}

function cacheUser(user: ApiUser | null) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify({ uid: user.uid, email: user.email }))
    else localStorage.removeItem(USER_KEY)
  } catch {
    // Private mode can still use the cookie when it is available.
  }
}

export function setVaultToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else {
      localStorage.removeItem(TOKEN_KEY)
      cacheUser(null)
    }
  } catch {
    if (!token) cacheUser(null)
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = vaultToken()
  let res: Response
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...init,
      headers: {
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    })
  } catch {
    throw new Error('Could not reach the vault. Try again in a moment.')
  }
  const type = res.headers.get('content-type') || ''
  if (type.includes('text/html')) {
    throw new Error('Could not reach the vault. Try again in a moment.')
  }
  const data: unknown = await res.json().catch(() => ({}))
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'Request failed'
    throw new Error(message)
  }
  return data as T
}

export async function apiMe(): Promise<ApiUser | null> {
  const data = await api<{ user: ApiUser | null }>('/api/auth/me')
  if (data.user) cacheUser(data.user)
  return data.user
}

export async function apiLogin(email: string, pin: string): Promise<ApiUser> {
  const data = await api<{ user: ApiUser; token?: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, pin }),
  })
  if (data.token) setVaultToken(data.token)
  cacheUser(data.user)
  return data.user
}

export async function apiLogout(): Promise<void> {
  try {
    await api('/api/auth/logout', { method: 'POST' })
  } finally {
    setVaultToken(null)
  }
}

export async function apiListSnacks() {
  const data = await api<{ snacks: CloudSnack[] }>('/api/snacks')
  return data.snacks
}

export async function apiListSnackRecall() {
  const data = await api<{ snacks: { id: string; recall: { prompt: string; correctLabel: string }[] }[] }>(
    '/api/snacks/recall',
  )
  return data.snacks
}

export async function apiFindSnackWords(query: string) {
  const data = await api<{ hits: { id: string; title: string; prompt: string; correctLabel: string }[] }>(
    `/api/snacks/find?q=${encodeURIComponent(query)}`,
  )
  return data.hits
}

export async function apiGetSnack(id: string): Promise<CloudSnack> {
  const data = await api<{ snack: CloudSnack }>(`/api/snacks/${encodeURIComponent(id)}`)
  return data.snack
}

export async function apiPutSnack(snack: CloudSnack): Promise<void> {
  await api(`/api/snacks/${encodeURIComponent(snack.id)}`, {
    method: 'PUT',
    body: JSON.stringify(snack),
  })
}

export async function apiPatchSnack(id: string, patch: Record<string, unknown>): Promise<void> {
  await api(`/api/snacks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  })
}

export async function apiDeleteSnack(id: string): Promise<void> {
  await api(`/api/snacks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function apiListPacks() {
  const data = await api<{ packs: CloudPack[] }>('/api/packs')
  return data.packs
}

export async function apiPutPack(pack: CloudPack): Promise<void> {
  await api(`/api/packs/${encodeURIComponent(pack.id)}`, {
    method: 'PUT',
    body: JSON.stringify(pack),
  })
}

export async function apiDeletePack(id: string): Promise<void> {
  await api(`/api/packs/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function apiLoadSettings(): Promise<{ geminiKeyEnc: string; geminiKeyIv: string }> {
  return api('/api/settings')
}

export async function apiSaveSettings(packed: { geminiKeyEnc: string; geminiKeyIv: string }): Promise<void> {
  await api('/api/settings', { method: 'PUT', body: JSON.stringify(packed) })
}

export type CloudSnack = {
  id: string
  ownerId: string
  title: string
  rawText: string
  seconds: number
  createdAt: number
  questions: unknown
  questionCount?: number
  hasRawText?: boolean
  recall?: { prompt: string; correctLabel: string }[]
  model: string | null
  smartAnswers: boolean
  speechLang?: string
}

export type CloudPack = {
  id: string
  ownerId: string
  title: string
  snackIds: string[]
  createdAt: number
}
