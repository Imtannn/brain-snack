import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPool, hashPin, migrate as migratePostgres, newUserId, pinMatches } from './db.mjs'

const empty = () => ({
  users: [],
  sessions: [],
  snacks: [],
  packs: [],
  settings: [],
})

const dataDir =
  process.env.VAULT_DATA_DIR?.trim() ||
  process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim() ||
  join(dirname(fileURLToPath(import.meta.url)), '..', 'data')
const dataFile = join(dataDir, 'vault.json')

let fileCache = null
let fileQueue = Promise.resolve()

function usePostgres() {
  return Boolean(getPool())
}

async function withFile(mutator, write = true) {
  const run = async () => {
    if (!fileCache) {
      await mkdir(dataDir, { recursive: true })
      try {
        fileCache = JSON.parse(await readFile(dataFile, 'utf8'))
      } catch {
        fileCache = empty()
      }
      fileCache.users ||= []
      fileCache.sessions ||= []
      fileCache.snacks ||= []
      fileCache.packs ||= []
      fileCache.settings ||= []
    }
    const result = await mutator(fileCache)
    if (write) {
      const tmp = `${dataFile}.tmp`
      await writeFile(tmp, JSON.stringify(fileCache))
      await rename(tmp, dataFile)
    }
    return result
  }
  const next = fileQueue.then(run, run)
  fileQueue = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

export async function bootVault() {
  if (usePostgres()) {
    await migratePostgres()
    return { driver: 'postgres' }
  }
  await withFile(() => null, true)
  return { driver: 'file' }
}

export async function vaultHealth() {
  if (usePostgres()) {
    try {
      await getPool().query('select 1')
      return { ok: true, db: true, driver: 'postgres' }
    } catch {
      return { ok: true, db: false, driver: 'postgres' }
    }
  }
  try {
    await withFile(() => null, false)
    return { ok: true, db: true, driver: 'file' }
  } catch {
    return { ok: false, db: false, driver: 'file' }
  }
}

export async function claimAccount(email, pin) {
  if (usePostgres()) {
    const { rows } = await getPool().query('select id, email, pin_hash from users where email = $1', [email])
    let user = rows[0]
    if (!user) {
      const id = newUserId()
      const pin_hash = await hashPin(pin)
      await getPool().query('insert into users (id, email, pin_hash, created_at) values ($1, $2, $3, $4)', [
        id,
        email,
        pin_hash,
        Date.now(),
      ])
      return { id, email }
    }
    if (!(await pinMatches(pin, user.pin_hash))) {
      const err = new Error('Wrong PIN for that email.')
      err.status = 401
      throw err
    }
    return { id: user.id, email: user.email }
  }
  const existing = await withFile((data) => data.users.find((item) => item.email === email) || null, false)
  if (existing) {
    if (!(await pinMatches(pin, existing.pin_hash))) {
      const err = new Error('Wrong PIN for that email.')
      err.status = 401
      throw err
    }
    return { id: existing.id, email: existing.email }
  }
  return withFile(async (data) => {
    let user = data.users.find((item) => item.email === email)
    if (!user) {
      user = { id: newUserId(), email, pin_hash: await hashPin(pin), created_at: Date.now() }
      data.users.push(user)
    } else if (!(await pinMatches(pin, user.pin_hash))) {
      const err = new Error('Wrong PIN for that email.')
      err.status = 401
      throw err
    }
    return { id: user.id, email: user.email }
  })
}

export async function userFromTokenHash(hash, now) {
  if (usePostgres()) {
    const { rows } = await getPool().query(
      'select u.id, u.email from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > $2',
      [hash, now],
    )
    return rows[0] ? { id: rows[0].id, email: rows[0].email } : null
  }
  return withFile((data) => {
    const session = data.sessions.find((item) => item.token_hash === hash && item.expires_at > now)
    if (!session) return null
    const user = data.users.find((item) => item.id === session.user_id)
    return user ? { id: user.id, email: user.email } : null
  }, false)
}

export async function createSession(session) {
  if (usePostgres()) {
    await getPool().query('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [
      session.token_hash,
      session.user_id,
      session.expires_at,
    ])
    return
  }
  await withFile((data) => {
    const now = Date.now()
    data.sessions = data.sessions.filter((item) => item.expires_at > now)
    data.sessions.push(session)
  })
}

export async function deleteSession(hash) {
  if (usePostgres()) {
    await getPool().query('delete from sessions where token_hash = $1', [hash])
    return
  }
  await withFile((data) => {
    data.sessions = data.sessions.filter((item) => item.token_hash !== hash)
  })
}

function ownerIds(data, ownerId, email) {
  const ids = new Set(
    data.users.filter((item) => item.id === ownerId || item.email === email).map((item) => item.id),
  )
  ids.add(ownerId)
  return ids
}

export async function listSnacks(user) {
  const ownerId = user.id
  const email = user.email
  if (usePostgres()) {
    const { rows } = await getPool().query(
      `select s.id, s.owner_id, s.title, s.seconds, s.created_at, s.model, s.smart_answers, s.speech_lang,
              coalesce(jsonb_array_length(s.questions), 0)::int as question_count,
              (char_length(s.raw_text) > 0) as has_raw_text
       from snacks s
       join users u on u.id = s.owner_id
       where u.email = $1 or s.owner_id = $2
       order by s.created_at desc`,
      [email, ownerId],
    )
    return rows
  }
  return withFile((data) => {
    const ids = ownerIds(data, ownerId, email)
    return data.snacks
      .filter((snack) => ids.has(snack.owner_id))
      .sort((a, b) => Number(b.created_at) - Number(a.created_at))
      .map(summarizeStoredSnack)
  }, false)
}

function likePattern(value) {
  return `%${String(value).replace(/[\\%_]/g, (char) => `\\${char}`)}%`
}

function matchingCard(rawText, needle) {
  const folded = needle.trim().toLowerCase()
  if (!folded || typeof rawText !== 'string') return null
  const line = rawText.split('\n').find((item) => item.toLowerCase().includes(folded))
  if (!line) return null
  const parts = line.trim().split(/[:：]/)
  if (parts.length < 2) return { prompt: line.trim().slice(0, 180), correctLabel: '' }
  const prompt = parts[0]?.trim() ?? ''
  const correctLabel = parts.slice(1).join(':').trim()
  if (!prompt) return null
  return { prompt, correctLabel }
}

function cardsFromStored(row, needle) {
  const hits = Array.isArray(row.hits) ? row.hits : []
  const cards = []
  for (const hit of hits) {
    const prompt = typeof hit?.prompt === 'string' ? hit.prompt : ''
    const correctLabel = typeof hit?.correctLabel === 'string' ? hit.correctLabel : ''
    if (!prompt && !correctLabel) continue
    cards.push({ id: row.id, title: row.title, prompt, correctLabel })
  }
  if (cards.length === 0) {
    const card = matchingCard(row.raw_text, needle)
    if (card) cards.push({ id: row.id, title: row.title, ...card })
  }
  return cards.slice(0, 5)
}

export async function findSnackWords(user, query) {
  const needle = String(query || '').trim()
  if (!needle) return []
  const ownerId = user.id
  const email = user.email
  const pattern = likePattern(needle)
  if (usePostgres()) {
    const { rows } = await getPool().query(
      `select s.id, s.title, s.raw_text,
              coalesce((
                select jsonb_agg(jsonb_build_object(
                  'prompt', item->>'prompt',
                  'correctLabel', item->>'correctLabel'
                ))
                from jsonb_array_elements(s.questions) item
                where coalesce(item->>'prompt', '') ilike $3 escape '\\'
                   or coalesce(item->>'correctLabel', '') ilike $3 escape '\\'
              ), '[]'::jsonb) as hits
       from snacks s
       join users u on u.id = s.owner_id
       where (u.email = $1 or s.owner_id = $2)
         and (
           s.raw_text ilike $3 escape '\\'
           or exists (
             select 1 from jsonb_array_elements(s.questions) item
             where coalesce(item->>'prompt', '') ilike $3 escape '\\'
                or coalesce(item->>'correctLabel', '') ilike $3 escape '\\'
           )
         )
       order by s.created_at desc
       limit 20`,
      [email, ownerId, pattern],
    )
    return rows.flatMap((row) => cardsFromStored(row, needle))
  }
  return withFile((data) => {
    const ids = ownerIds(data, ownerId, email)
    const folded = needle.toLowerCase()
    return data.snacks
      .filter((snack) => ids.has(snack.owner_id))
      .filter((snack) => {
        const raw = typeof snack.raw_text === 'string' ? snack.raw_text.toLowerCase() : ''
        if (raw.includes(folded)) return true
        const questions = Array.isArray(snack.questions) ? snack.questions : []
        return questions.some((item) => {
          const prompt = typeof item?.prompt === 'string' ? item.prompt.toLowerCase() : ''
          const correctLabel = typeof item?.correctLabel === 'string' ? item.correctLabel.toLowerCase() : ''
          return prompt.includes(folded) || correctLabel.includes(folded)
        })
      })
      .slice(0, 20)
      .flatMap((snack) =>
        cardsFromStored(
          {
            id: snack.id,
            title: snack.title,
            raw_text: snack.raw_text,
            hits: (Array.isArray(snack.questions) ? snack.questions : [])
              .filter((item) => {
                const prompt = typeof item?.prompt === 'string' ? item.prompt.toLowerCase() : ''
                const correctLabel = typeof item?.correctLabel === 'string' ? item.correctLabel.toLowerCase() : ''
                return prompt.includes(folded) || correctLabel.includes(folded)
              })
              .map((item) => ({
                prompt: typeof item?.prompt === 'string' ? item.prompt : '',
                correctLabel: typeof item?.correctLabel === 'string' ? item.correctLabel : '',
              })),
          },
          needle,
        ),
      )
  }, false)
}

export async function getSnack(user, id) {
  const ownerId = user.id
  const email = user.email
  if (usePostgres()) {
    const { rows } = await getPool().query(
      `select s.id, s.owner_id, s.title, s.raw_text, s.seconds, s.created_at, s.questions, s.model, s.smart_answers, s.speech_lang
       from snacks s
       join users u on u.id = s.owner_id
       where s.id = $1 and (u.email = $2 or s.owner_id = $3)`,
      [id, email, ownerId],
    )
    return rows[0] || null
  }
  return withFile((data) => {
    const ids = ownerIds(data, ownerId, email)
    return data.snacks.find((snack) => snack.id === id && ids.has(snack.owner_id)) || null
  }, false)
}

export async function patchSnack(ownerId, id, fields) {
  if (usePostgres()) {
    const sets = []
    const values = []
    const add = (column, value) => {
      values.push(value)
      sets.push(`${column} = $${values.length}`)
    }
    if (typeof fields.title === 'string') add('title', fields.title)
    if (typeof fields.seconds === 'number') add('seconds', fields.seconds)
    if (typeof fields.raw_text === 'string') add('raw_text', fields.raw_text)
    if (typeof fields.speech_lang === 'string') add('speech_lang', fields.speech_lang)
    if (Object.prototype.hasOwnProperty.call(fields, 'model')) add('model', fields.model)
    if (typeof fields.smart_answers === 'boolean') add('smart_answers', fields.smart_answers)
    if (sets.length === 0) return
    values.push(id, ownerId)
    await getPool().query(
      `update snacks set ${sets.join(', ')} where id = $${values.length - 1} and owner_id = $${values.length}`,
      values,
    )
    return
  }
  await withFile((data) => {
    const snack = data.snacks.find((item) => item.id === id && item.owner_id === ownerId)
    if (!snack) return
    if (typeof fields.title === 'string') snack.title = fields.title
    if (typeof fields.seconds === 'number') snack.seconds = fields.seconds
    if (typeof fields.raw_text === 'string') snack.raw_text = fields.raw_text
    if (typeof fields.speech_lang === 'string') snack.speech_lang = fields.speech_lang
    if (Object.prototype.hasOwnProperty.call(fields, 'model')) snack.model = fields.model
    if (typeof fields.smart_answers === 'boolean') snack.smart_answers = fields.smart_answers
  })
}

function summarizeStoredSnack(snack) {
  const questions = Array.isArray(snack.questions) ? snack.questions : []
  return {
    id: snack.id,
    owner_id: snack.owner_id,
    title: snack.title,
    seconds: snack.seconds,
    created_at: snack.created_at,
    model: snack.model,
    smart_answers: snack.smart_answers,
    speech_lang: snack.speech_lang,
    question_count: questions.length,
    has_raw_text: typeof snack.raw_text === 'string' && snack.raw_text.trim().length > 0,
  }
}

function recallFromQuestions(questions) {
  if (!Array.isArray(questions)) return []
  return questions
    .map((item) => ({
      prompt: typeof item?.prompt === 'string' ? item.prompt : '',
      correctLabel: typeof item?.correctLabel === 'string' ? item.correctLabel : '',
    }))
    .filter((item) => item.prompt && item.correctLabel)
}

export async function listSnackRecall(user) {
  const ownerId = user.id
  const email = user.email
  if (usePostgres()) {
    const { rows } = await getPool().query(
      `select s.id,
              coalesce((
                select jsonb_agg(jsonb_build_object(
                  'prompt', item->>'prompt',
                  'correctLabel', item->>'correctLabel'
                ))
                from jsonb_array_elements(s.questions) item
              ), '[]'::jsonb) as recall
       from snacks s
       join users u on u.id = s.owner_id
       where u.email = $1 or s.owner_id = $2`,
      [email, ownerId],
    )
    return rows
  }
  return withFile((data) => {
    const ids = ownerIds(data, ownerId, email)
    return data.snacks
      .filter((snack) => ids.has(snack.owner_id))
      .map((snack) => ({ id: snack.id, recall: recallFromQuestions(snack.questions) }))
  }, false)
}

export async function upsertSnack(snack) {
  if (usePostgres()) {
    await getPool().query(
      `insert into snacks (id, owner_id, title, raw_text, seconds, created_at, questions, model, smart_answers, speech_lang)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
       on conflict (id) do update set
         title = excluded.title,
         raw_text = excluded.raw_text,
         seconds = excluded.seconds,
         questions = excluded.questions,
         model = excluded.model,
         smart_answers = excluded.smart_answers,
         speech_lang = excluded.speech_lang
       where snacks.owner_id = $2`,
      [
        snack.id,
        snack.owner_id,
        snack.title,
        snack.raw_text,
        snack.seconds,
        snack.created_at,
        JSON.stringify(snack.questions),
        snack.model,
        snack.smart_answers,
        snack.speech_lang || '',
      ],
    )
    return
  }
  await withFile((data) => {
    const index = data.snacks.findIndex((item) => item.id === snack.id && item.owner_id === snack.owner_id)
    if (index >= 0) data.snacks[index] = snack
    else data.snacks.push(snack)
  })
}

export async function deleteSnack(ownerId, id) {
  if (usePostgres()) {
    const db = getPool()
    await db.query('delete from snacks where id = $1 and owner_id = $2', [id, ownerId])
    const { rows } = await db.query('select id, snack_ids from packs where owner_id = $1', [ownerId])
    for (const row of rows) {
      const current = Array.isArray(row.snack_ids) ? row.snack_ids : []
      const next = current.filter((snackId) => snackId !== id)
      if (next.length === current.length) continue
      await db.query('update packs set snack_ids = $1::jsonb where id = $2 and owner_id = $3', [
        JSON.stringify(next),
        row.id,
        ownerId,
      ])
    }
    return
  }
  await withFile((data) => {
    data.snacks = data.snacks.filter((item) => !(item.id === id && item.owner_id === ownerId))
    for (const pack of data.packs || []) {
      if (pack.owner_id !== ownerId || !Array.isArray(pack.snack_ids)) continue
      pack.snack_ids = pack.snack_ids.filter((snackId) => snackId !== id)
    }
  })
}

export async function listPacks(user) {
  const ownerId = user.id
  const email = user.email
  if (usePostgres()) {
    const { rows } = await getPool().query(
      `select p.id, p.owner_id, p.title, p.snack_ids, p.created_at
       from packs p
       join users u on u.id = p.owner_id
       where u.email = $1 or p.owner_id = $2
       order by p.created_at desc`,
      [email, ownerId],
    )
    return rows
  }
  return withFile((data) => {
    const ids = new Set(
      data.users.filter((item) => item.id === ownerId || item.email === email).map((item) => item.id),
    )
    ids.add(ownerId)
    return (data.packs || [])
      .filter((pack) => ids.has(pack.owner_id))
      .sort((a, b) => Number(b.created_at) - Number(a.created_at))
  }, false)
}

export async function upsertPack(pack) {
  if (usePostgres()) {
    await getPool().query(
      `insert into packs (id, owner_id, title, snack_ids, created_at)
       values ($1, $2, $3, $4::jsonb, $5)
       on conflict (id) do update set
         title = excluded.title,
         snack_ids = excluded.snack_ids
       where packs.owner_id = $2`,
      [pack.id, pack.owner_id, pack.title, JSON.stringify(pack.snack_ids), pack.created_at],
    )
    return
  }
  await withFile((data) => {
    data.packs ||= []
    const index = data.packs.findIndex((item) => item.id === pack.id && item.owner_id === pack.owner_id)
    if (index >= 0) data.packs[index] = pack
    else data.packs.push(pack)
  })
}

export async function deletePack(ownerId, id) {
  if (usePostgres()) {
    await getPool().query('delete from packs where id = $1 and owner_id = $2', [id, ownerId])
    return
  }
  await withFile((data) => {
    data.packs = (data.packs || []).filter((item) => !(item.id === id && item.owner_id === ownerId))
  })
}

export async function getSettings(ownerId) {
  if (usePostgres()) {
    const { rows } = await getPool().query('select gemini_key_enc, gemini_key_iv from settings where owner_id = $1', [
      ownerId,
    ])
    return rows[0] || null
  }
  return withFile((data) => data.settings.find((item) => item.owner_id === ownerId) || null, false)
}

export async function putSettings(row) {
  if (usePostgres()) {
    await getPool().query(
      `insert into settings (owner_id, gemini_key_enc, gemini_key_iv, updated_at)
       values ($1, $2, $3, $4)
       on conflict (owner_id) do update set
         gemini_key_enc = excluded.gemini_key_enc,
         gemini_key_iv = excluded.gemini_key_iv,
         updated_at = excluded.updated_at`,
      [row.owner_id, row.gemini_key_enc, row.gemini_key_iv, row.updated_at],
    )
    return
  }
  await withFile((data) => {
    const index = data.settings.findIndex((item) => item.owner_id === row.owner_id)
    if (index >= 0) data.settings[index] = row
    else data.settings.push(row)
  })
}
