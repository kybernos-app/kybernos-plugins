// « Mon GPU »: the text models of the person's (or the team's) GPUs, in the composer's own model picker, with nothing stored on the GPU side.
//
// The GPU is a provider route of the engine (`llm-pi-ai.providers.kybernos-gpu`, OpenAI chat), whose address is THIS DSH: a local route
// (`/kybernos-cloud/gpu/v1/chat/completions`) that, for every call,
//   1. asks the server to open one task (POST /v1/gpu/jobs): where the GPU is and a token signed for this task only, or a place in line;
//   2. sends the request the engine built to that GPU, as it is: the system prompt (Kaby's memory, the active skills, the context), the
//      messages and the tools. The server never sees it; this file never writes it down nor logs it;
//   3. hands the GPU's answer back to the engine as it streams, and tells the server the task is over (POST /v1/gpu/jobs/<id>/end).
// The gateway keeps nothing either: it checks the token, runs the model, reports its seconds (signed), and forgets.
//
// The route is guarded by a key of its own, made on this computer and kept in the engine's credentials (`KYBERNOS_GPU_LOCAL_KEY`): DSH serves
// plugin routes before its own sign-in, so without it any local program could spend the workspace's GPU credits.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const GPU_ROUTE = 'kybernos-gpu'
export const GPU_KEY_REF = 'KYBERNOS_GPU_LOCAL_KEY'
export const GPU_PATH = '/kybernos-cloud/gpu/v1'
/** The context a GPU model is declared with when the server does not say it (`context: null`, a workspace's own gateway): a cautious size,
 *  so the engine compacts a long chat before the gateway refuses it. The server says it for the Kybernos GPU (`context` in /v1/gpu/models). */
export const GPU_CONTEXT = 32768
export const GPU_MAX_TOKENS = 8192
/** The context and the longest answer of one model: the answer takes at most a quarter of the context, the rest is for the request. */
export const sizesOf = (m) => {
  const context = Number.isInteger(m.context) && m.context >= 2048 && m.context <= 4194304 ? m.context : GPU_CONTEXT
  return { contextWindow: context, maxTokens: Math.min(GPU_MAX_TOKENS, Math.floor(context / 4)) }
}
/** The longest a call waits for its GPU's line, and the longest one request body may be. */
export const WAIT_MAX_MS = 15 * 60 * 1000
/** How long the GPU may stay silent before the chat is told it is starting: a warm GPU answers in about a second, one waking from zero in about 3 minutes. */
export const WAKE_NOTE_MS = 10 * 1000
/** How often the note says how long it has waited. */
export const WAKE_TICK_MS = 30 * 1000
/** The note's lines start with this mark: they are the chat's « thinking », and are taken out of the messages sent back to the GPU. */
export const WAKE_MARK = '⏳'
const WAKE_WORDS = { start: ['Le GPU démarre (≈ 3 min la première fois)…', 'The GPU is starting up (≈ 3 min the first time)…'], waited: ['attendu', 'waited'] }
/** « 1 min 30 s », « 45 s ». */
export const waitedText = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); const m = Math.floor(t / 60); const r = t % 60; return m === 0 ? r + ' s' : m + ' min' + (r === 0 ? '' : ' ' + r + ' s') }
/** The messages as the GPU must see them: the wake note's lines (replayed by the engine as the assistant's reasoning) taken out. */
export const withoutWakeNotes = (messages) => (Array.isArray(messages) ? messages : []).map((m) => {
  if (m === null || typeof m !== 'object' || typeof m.reasoning_content !== 'string' || !m.reasoning_content.includes(WAKE_MARK)) return m
  const kept = m.reasoning_content.split('\n').filter((l) => !l.startsWith(WAKE_MARK)).join('\n').trim()
  const out = { ...m }
  if (kept === '') delete out.reasoning_content
  else out.reasoning_content = kept
  return out
})
const BODY_MAX = 16 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The id a model has in the route: the bare model on the Kybernos GPU, `<model>@<instance id>` on one of the workspace's instances. */
export const modelIdOf = (m) => (m.source === 'instance' && UUID.test(String(m.instance_id)) ? m.id + '@' + m.instance_id : m.id)
/** The other way: `{ model, instance_id }` of a route id. */
export const splitModelId = (raw) => {
  const s = String(raw === undefined || raw === null ? '' : raw)
  const at = s.lastIndexOf('@')
  if (at > 0 && UUID.test(s.slice(at + 1))) return { model: s.slice(0, at), instance_id: s.slice(at + 1) }
  return { model: s, instance_id: undefined }
}

/** The route's models, from `GET /v1/gpu/models` (one entry per model and place; the same model twice is kept once). */
export const routeEntries = (models) => {
  const out = []
  const seen = new Set()
  for (const m of Array.isArray(models) ? models : []) {
    if (m === null || typeof m !== 'object' || typeof m.id !== 'string' || m.id === '' || m.id.length > 120) continue
    const id = modelIdOf(m)
    if (seen.has(id)) continue
    seen.add(id)
    const name = typeof m.name === 'string' && m.name !== '' ? m.name : m.id
    const where = m.source === 'instance' ? (typeof m.instance_name === 'string' && m.instance_name !== '' ? m.instance_name : 'GPU') : 'GPU Kybernos'
    out.push({ id, name: name + ' · ' + where, ...sizesOf(m) })
  }
  return out
}

/** The provider route as the engine reads it: OpenAI chat at this DSH's own address, the key a REFERENCE to the credentials store. */
/** French when this computer speaks French, else English: the route's name is written once in the engine's settings, not per page. */
export const localeFr = () => { try { return /^fr\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) } catch (e) { return false } }
const ROUTE_NAME = { team: ['GPU de l’équipe', 'Team GPU'], me: ['Mon GPU', 'My GPU'] }
export const routeValue = ({ team, port, entries, fr = localeFr() }) => ({
  displayName: ROUTE_NAME[team === true ? 'team' : 'me'][fr === true ? 0 : 1],
  api: 'openai-completions',
  baseURL: 'http://127.0.0.1:' + port + GPU_PATH,
  apiKeyEnv: GPU_KEY_REF,
  models: entries,
})

/** This computer's key for the route: read from its file, made (32 random bytes, 0600) the first time. */
export const localKey = (file) => {
  try {
    const v = readFileSync(file, 'utf8').trim()
    if (/^[0-9a-f]{64}$/.test(v)) return v
  } catch (e) { /* made below */ }
  const v = randomBytes(32).toString('hex')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, v + '\n', { mode: 0o600 })
  try { chmodSync(file, 0o600) } catch (e) { /* the mode was given at creation */ }
  return v
}

const sameKey = (given, key) => {
  const a = Buffer.from(String(given))
  const b = Buffer.from(String(key))
  return a.length === b.length && timingSafeEqual(a, b)
}

/** An error the engine reads as OpenAI's: `{ error: { message, type, code } }`. */
const failure = (res, status, code, message) => {
  if (res.headersSent) { try { res.end() } catch (e) { /* gone */ } return }
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify({ error: { message, type: 'kybernos_gpu', code } }))
}

/** What a refusal of the server means for the person, in their words. */
const SAID = {
  gpu_balance_too_low: ['Mon GPU : le solde est trop bas pour démarrer une tâche. Recharge-le dans Mon compte.', 'My GPU: the balance is too low to start a task. Top it up in My account.'],
  gpu_activation_credit: ['Mon GPU : la première tâche demande un solde de départ. Recharge-le dans Mon compte.', 'My GPU: the first task needs a starting balance. Top it up in My account.'],
  gpu_not_allowed: ['Mon GPU : les règles de l’équipe ne te permettent pas ce GPU.', 'My GPU: the team’s rules do not allow you this GPU.'],
  gpu_model_not_allowed: ['Mon GPU : les règles de l’équipe ne permettent pas ce modèle.', 'My GPU: the team’s rules do not allow this model.'],
  gpu_daily_cap: ['Mon GPU : la limite du jour est atteinte.', 'My GPU: today’s limit is reached.'],
  gpu_credit_exhausted: ['Mon GPU : le solde est épuisé. Recharge-le dans Mon compte.', 'My GPU: the balance is used up. Top it up in My account.'],
  gpu_kybernos_not_allowed: ['Mon GPU : l’équipe ne permet pas le GPU Kybernos à ses membres.', 'My GPU: the team does not allow the Kybernos GPU to its members.'],
  gpu_off_for_computer: ['Mon GPU : cet ordinateur cloud n’a pas le droit d’utiliser les GPU de l’équipe.', 'My GPU: this cloud computer may not use the team’s GPUs.'],
  gpu_no_card: ['Mon GPU : aucune carte libre pour ce modèle en ce moment.', 'My GPU: no free card for this model right now.'],
  gpu_wait_expired: ['Mon GPU : la place dans la file a expiré, réessaie.', 'My GPU: the place in line expired, try again.'],
  extra_cap_exhausted: ['Mon GPU : ton budget dans l’équipe est épuisé.', 'My GPU: your budget in the team is used up.'],
  not_configured: ['Mon GPU : le GPU Kybernos n’est pas disponible pour l’instant.', 'My GPU: the Kybernos GPU is not available for now.'],
}
const WORDS = {
  refused: ['Mon GPU : le serveur a refusé la tâche', 'My GPU: the server refused the task'],
  wait: ['Mon GPU : la file d’attente est trop longue, réessaie dans un moment.', 'My GPU: the line is too long, try again in a moment.'],
  server: ['Mon GPU : le serveur Kybernos ne répond pas.', 'My GPU: the Kybernos server does not answer.'],
  key: ['Mon GPU : clé locale refusée.', 'My GPU: local key refused.'],
  body: ['Mon GPU : requête illisible.', 'My GPU: unreadable request.'],
  model: ['Mon GPU : modèle absent.', 'My GPU: no model.'],
  disabled: ['Ce modèle GPU est désactivé ou indisponible dans cet espace.', 'This GPU model is disabled or unavailable in this workspace.'],
  gpu: ['Mon GPU : le GPU ne répond pas.', 'My GPU: the GPU does not answer.'],
}
const pick = (pair, fr) => pair[fr === true ? 0 : 1]
const said = (body, status, fr) => {
  const code = body !== null && typeof body === 'object' && typeof body.error === 'string' ? body.error : 'gpu_refused'
  return { code, message: SAID[code] ? pick(SAID[code], fr) : pick(WORDS.refused, fr) + ' (' + code + ', ' + status + ').' }
}

const readBody = (req, max) => new Promise((resolve, reject) => {
  const chunks = []
  let size = 0
  req.on('data', (c) => {
    size += c.length
    if (size > max) { reject(new Error('too_large')); try { req.destroy() } catch (e) { /* gone */ } return }
    chunks.push(c)
  })
  req.on('end', () => resolve(Buffer.concat(chunks)))
  req.on('error', reject)
})

/**
 * @param {object} io
 * @param {() => string} io.keyFile where this computer's route key lives
 * @param {() => boolean} io.connected signed in to a server
 * @param {() => string|null} [io.scope] stable opaque server/account/workspace identity
 * @param {(scope:string) => string} [io.preferenceFile] local provider settings, separate from the session
 * @param {(scope:string, prefs:object) => void} [io.writePreference] synchronous atomic writer
 * @param {() => boolean} io.team the active space is a team's
 * @param {() => number} io.port the port this DSH answers on
 * @param {() => object|null} io.settings the engine's settings service
 * @param {() => object|null} io.credentials the engine's credentials service
 * @param {() => Promise<{status:number, body:any}>} io.listModels GET /v1/gpu/models (the active space named)
 * @param {(body:object) => Promise<{status:number, body:any}>} io.openJob POST /v1/gpu/jobs
 * @param {(id:string, failed:boolean) => Promise<any>} io.endJob POST /v1/gpu/jobs/<id>/end
 * @param {(waitId:string) => Promise<any>} io.leaveLine DELETE /v1/gpu/waits/<id>
 * @param {() => object} io.readMark / io.writeMark what this file last wrote (`{ written, fp }`), kept beside the cloud state
 */
export function createGpuRoute (io) {
  // The words of its answers: French when this computer speaks French (`io.fr` overrides it, for a test).
  const fr = () => (typeof io.fr === 'function' ? io.fr() === true : localeFr())
  const say = (pair) => pick(pair, fr())
  // Read at each call: « 100 % privé » (kybernos-auto) may wrap the process's fetch after this route is made.
  const fetchImpl = (url, init) => (io.fetch || globalThis.fetch)(url, init)
  const sleep = io.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  const now = io.now || (() => Date.now())
  const log = io.log || (() => {})
  let entries = []
  let publishedScope = null
  let updating = false
  // Model imports, session changes and the provider form all mutate the same engine route.
  let pending = Promise.resolve()
  const serialize = (task) => {
    const result = pending.then(task)
    pending = result.catch(() => {})
    return result
  }
  const scope = () => io.connected() === true ? (io.scope ? io.scope() : 'default') : null
  const valid = (v) => typeof v?.enabled === 'boolean' && Array.isArray(v.selected) &&
    (!v.enabled || v.selected.length > 0) && v.selected.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 157) && new Set(v.selected).size === v.selected.length
  // Absence means legacy automatic discovery. A malformed or unreadable file never means allow all.
  function preference (id) {
    if (!io.preferenceFile) return null
    let text
    try { text = readFileSync(io.preferenceFile(id), 'utf8') } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
    const value = JSON.parse(text)
    if (!valid(value)) throw new Error('invalid GPU preference')
    return value
  }
  const filtered = (all, prefs) => !prefs ? all : prefs.enabled ? all.filter((m) => prefs.selected.includes(m.id)) : []
  function allowed (model, id) {
    try {
      if (!id || updating || id !== scope()) return false
      const prefs = preference(id)
      if (!prefs) return publishedScope === null || publishedScope === id
      return prefs.enabled && prefs.selected.includes(model) && publishedScope === id && entries.some((m) => m.id === model)
    } catch { return false }
  }

  const key = () => localKey(io.keyFile())

  async function remove () {
    entries = []
    publishedScope = null
    const mark = io.readMark() || {}
    if (mark.written !== true) return { removed: false }
    const svc = io.settings()
    if (svc !== null && svc !== undefined && typeof svc.mutate === 'function') {
      try { await svc.mutate('llm-pi-ai', [{ op: 'unset', path: ['providers', GPU_ROUTE] }], undefined) } catch { return { ok: false, removed: false, reason: 'removal_refused' } }
    } else return { ok: false, removed: false, reason: 'settings_absent' }
    const cred = io.credentials()
    if (cred !== null && cred !== undefined && typeof cred.unset === 'function') { try { await cred.unset(GPU_KEY_REF) } catch (e) { /* left behind, with no consumer */ } }
    io.writeMark({ written: false, fp: null })
    return { removed: true }
  }

  // A marker is only an optimisation, never proof that Apply succeeded. Require the live service on explicit writes.
  function live () {
    const forms = io.settings()?.describe?.()
    const providers = forms?.find((f) => f?.ns === 'llm-pi-ai')?.value?.providers
    if (!providers || typeof providers !== 'object') throw new Error('settings unavailable')
    return providers[GPU_ROUTE]
  }

  async function publish (id, next, force = false) {
    if (id !== scope()) throw new Error('scope changed')
    if (!next.length) {
      const result = await remove()
      if (result.ok === false || (force && live() != null)) throw new Error('removal failed')
      return { ok: true, models: 0, ...result }
    }
    const value = routeValue({ team: io.team() === true, port: io.port(), entries: next, fr: fr() })
    const fp = JSON.stringify(value)
    const mark = io.readMark() || {}
    const current = !force && mark.written === true && mark.fp === fp
    if (!current) {
      const svc = io.settings()
      const cred = io.credentials()
      if (typeof svc?.mutate !== 'function' || typeof cred?.set !== 'function') throw new Error('route services unavailable')
      await cred.set(GPU_KEY_REF, key())
      if (id !== scope()) throw new Error('scope changed')
      await svc.mutate('llm-pi-ai', [{ op: 'set', path: ['providers', GPU_ROUTE], value }], undefined)
      if (force) {
        const actual = live()
        if (actual?.baseURL !== value.baseURL || actual.apiKeyEnv !== GPU_KEY_REF ||
          JSON.stringify(actual.models?.map((m) => m.id).sort()) !== JSON.stringify(next.map((m) => m.id).sort())) throw new Error('route not applied')
      }
      io.writeMark({ written: true, fp })
      log('gpu route: ' + next.length + ' model(s) in « ' + value.displayName + ' »')
    }
    if (id !== scope()) throw new Error('scope changed')
    publishedScope = id
    entries = next
    return { ok: true, models: next.length, ...(current ? { current: true } : { wrote: true }) }
  }

  /** Brings the route in line with the server: the models the active space may use on its GPUs, or no route at all. Never throws. */
  async function sync () {
    try {
      const id = scope()
      if (!id) return await remove()
      const prefs = preference(id)
      if (prefs?.enabled === false) return await publish(id, [])
      const r = await io.listModels()
      // A server that does not answer (or has no GPU module) changes nothing: the route already written stays as it was.
      if (r?.status !== 200 || !Array.isArray(r.body?.models)) return { ok: false, status: r?.status || 0 }
      return await publish(id, filtered(routeEntries(r.body.models), prefs))
    } catch (e) {
      log('gpu route: sync failed: ' + String(e && e.message ? e.message : e))
      return { ok: false, reason: 'error' }
    }
  }

  function summary () {
    const id = scope()
    try {
      const prefs = id ? preference(id) : null
      return { ok: true, connected: !!id, configured: prefs !== null, selected: prefs?.selected ?? [], enabled: prefs?.enabled ?? !!id, scope: id }
    } catch { return { ok: false, error: 'settings_unavailable' } }
  }

  async function provider (body) {
    const fail = (error) => ({ ok: false, error })
    const save = body !== undefined
    const id = scope()
    if (!id) return save ? fail('not_connected') : { ok: true, connected: false, configured: false, models: [], selected: [], enabled: false, scope: null }
    if (save && body?.scope !== id) return fail('scope_changed')
    if (save && (!valid(body) || Object.keys(body).some((k) => !['scope', 'selected', 'enabled'].includes(k)))) return fail('invalid_selection')
    let r
    try { r = await io.listModels() } catch { return fail('catalog_unavailable') }
    if (scope() !== id) return fail('scope_changed')
    if (r?.status !== 200 || !Array.isArray(r.body?.models)) return fail('catalog_unavailable')
    const all = routeEntries(r.body.models)
    const models = all.map(({ id, name, contextWindow }) => ({ id, name, contextWindow }))
    const ids = models.map((m) => m.id)
    if (save && !body.selected.every((m) => ids.includes(m))) return fail('invalid_selection')
    let prefs
    try { prefs = preference(id) } catch { return fail('settings_unavailable') }
    if (save) {
      const requested = { selected: body.selected, enabled: body.enabled }
      let before
      try {
        const previous = live()
        if (previous && io.readMark()?.written !== true) return fail('apply_failed')
        before = previous?.models ?? []
      } catch { return fail('apply_failed') }
      updating = true
      try {
        await publish(id, filtered(all, requested), true)
        if (scope() !== id) return fail('scope_changed')
        io.writePreference(id, requested)
        prefs = preference(id)
        if (JSON.stringify(prefs) !== JSON.stringify(requested)) throw new Error('preference not saved')
      } catch {
        // A failed persistence or live check must not leave the proposed route installed.
        if (scope() === id) {
          try { await publish(id, before, true) } catch { entries = []; publishedScope = null }
        }
        return fail('apply_failed')
      } finally { updating = false }
    }
    return { ok: true, connected: true, configured: prefs !== null, models, selected: prefs ? prefs.selected.filter((m) => ids.includes(m)) : ids, enabled: prefs?.enabled ?? true, scope: id }
  }

  /** Opens the task, waiting in line when the GPU is full. Answers the task, or `{ fail: [status, code, message] }`. */
  async function open (want, gone, model, id) {
    const t0 = now()
    let waitId
    for (;;) {
      if (!allowed(model, id)) {
        if (waitId && id === scope()) { try { await io.leaveLine(waitId) } catch { /* short server expiry */ } }
        return { fail: [403, 'gpu_model_disabled', say(WORDS.disabled)] }
      }
      const r = await io.openJob({ capability: 'llm', model: want.model, ...(want.instance_id ? { instance_id: want.instance_id } : {}), ...(waitId ? { wait_id: waitId } : {}) })
      if (r.status === 200 && r.body && typeof r.body.url === 'string' && typeof r.body.token === 'string') {
        // The user can disable a model while the job is opening. Never send the chat in that case.
        if (allowed(model, id)) return r.body
        if (id === scope()) { try { await io.endJob(r.body.job_id, true) } catch { /* server expiry */ } }
        return { fail: [403, 'gpu_model_disabled', say(WORDS.disabled)] }
      }
      if (r.status === 202 && r.body && typeof r.body.wait_id === 'string') {
        waitId = r.body.wait_id
        if (gone() || now() - t0 > WAIT_MAX_MS) {
          try { await io.leaveLine(waitId) } catch (e) { /* the line forgets it after a minute anyway */ }
          return { fail: gone() ? [499, 'client_gone', 'gone'] : [504, 'gpu_wait_too_long', say(WORDS.wait)] }
        }
        const after = Number.isFinite(r.body.retry_after) ? r.body.retry_after : 3
        await sleep(Math.max(1, Math.min(10, after)) * 1000)
        continue
      }
      if (r.status === 0) return { fail: [502, 'server_unreachable', say(WORDS.server)] }
      const s = said(r.body, r.status, fr())
      return { fail: [r.status === 401 ? 401 : (r.status >= 400 && r.status < 600 ? r.status : 502), s.code, s.message] }
    }
  }

  /** The route the engine calls. */
  async function handle (req, res) {
    const path = new URL(req.url || '/', 'http://local').pathname
    const auth = String((req.headers && req.headers.authorization) || '')
    const given = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    if (given === '' || !sameKey(given, key())) return failure(res, 401, 'unauthorized', say(WORDS.key))
    if (path === GPU_PATH + '/models') {
      if (req.method !== 'GET') return failure(res, 405, 'method', 'GET expected')
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      return res.end(JSON.stringify({ object: 'list', data: visible().map((e) => ({ id: e.id, object: 'model', owned_by: GPU_ROUTE })) }))
    }
    if (path !== GPU_PATH + '/chat/completions') return failure(res, 404, 'not_found', 'not found')
    if (req.method !== 'POST') return failure(res, 405, 'method', 'POST expected')
    const id = scope()
    let body
    try { body = JSON.parse((await readBody(req, BODY_MAX)).toString('utf8')) } catch (e) { return failure(res, 400, 'bad_request', say(WORDS.body)) }
    if (body === null || typeof body !== 'object' || typeof body.model !== 'string') return failure(res, 400, 'bad_request', say(WORDS.model))
    const want = splitModelId(body.model)
    let gone = false
    res.on('close', () => { if (!res.writableFinished) gone = true })
    const job = await open(want, () => gone, body.model, id)
    if (job.fail !== undefined) return gone ? undefined : failure(res, job.fail[0], job.fail[1], job.fail[2])
    const ctrl = new AbortController()
    res.on('close', () => { if (!res.writableFinished) ctrl.abort() })
    let ok = false
    // A streamed call whose GPU stays silent is told, in the chat's « thinking », that the GPU is starting, then how long it has waited: a GPU
    // waking from zero takes about 3 minutes and the person saw nothing but a spinner (2026-12-11). The headers are then already sent, so a
    // failure after it is written as an OpenAI stream error (`data: {"error": …}`), which the engine reads as the call's failure.
    const streamed = body.stream === true
    let noted = false
    let tick = null
    let noteTimer = null
    const chunk = (delta) => 'data: ' + JSON.stringify({ id: 'kb-gpu-wake', object: 'chat.completion.chunk', created: Math.floor(now() / 1000), model: body.model, choices: [{ index: 0, delta, finish_reason: null }] }) + '\n\n'
    const t0 = now()
    const note = () => {
      if (noted || gone || res.headersSent) return
      noted = true
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      res.write(chunk({ role: 'assistant', reasoning_content: WAKE_MARK + ' ' + say(WAKE_WORDS.start) + '\n' }))
      tick = setInterval(() => { if (!gone) res.write(chunk({ reasoning_content: WAKE_MARK + ' ' + say(WAKE_WORDS.waited) + ' ' + waitedText(now() - t0) + '\n' })) }, io.wakeTickMs || WAKE_TICK_MS)
    }
    const stopNote = () => { if (noteTimer !== null) clearTimeout(noteTimer); if (tick !== null) clearInterval(tick); noteTimer = null; tick = null }
    const streamError = (code, message) => { stopNote(); if (!gone) { res.write('data: ' + JSON.stringify({ error: { message, type: 'kybernos_gpu', code } }) + '\n\n'); res.end() } }
    if (streamed) noteTimer = setTimeout(note, io.wakeNoteMs || WAKE_NOTE_MS)
    try {
      // The request as the engine built it, the route's own id put back to the model's: nothing added, nothing kept.
      // The GPU's gateway is one of the person's machines for « 100 % privé »: its origin passes that net (garde-prive.mjs in kybernos-auto).
      try { const allow = globalThis[Symbol.for('kybernos.private.allow')] instanceof Set ? globalThis[Symbol.for('kybernos.private.allow')] : (globalThis[Symbol.for('kybernos.private.allow')] = new Set()); allow.add(new URL(job.url).origin) } catch (e) { /* a frozen global: the net, if any, holds it */ }
      let up = await fetchImpl(job.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + job.token, accept: String((req.headers && req.headers.accept) || 'application/json') },
        body: JSON.stringify({ ...body, model: want.model, ...(Array.isArray(body.messages) ? { messages: withoutWakeNotes(body.messages) } : {}) }),
        redirect: 'manual',
        signal: ctrl.signal,
      })
      // Modal answers 303 to a request still running after 150 s (a GPU waking up from zero takes about 3 minutes): the answer is then read at the
      // address it gives, on the same gateway. Only the gateway's own origin is followed, so its token never goes anywhere else (first real start, 2026-12-11).
      for (let hops = 0; hops < 12 && up.status === 303; hops += 1) {
        let next
        try { next = new URL(String(up.headers.get('location') || ''), job.url) } catch (e) { break }
        if (next.origin !== new URL(job.url).origin) break
        try { await up.body?.cancel() } catch (e) { /* nothing to read */ }
        up = await fetchImpl(next.href, {
          method: 'GET',
          headers: { authorization: 'Bearer ' + job.token, accept: String((req.headers && req.headers.accept) || 'application/json') },
          redirect: 'manual',
          signal: ctrl.signal,
        })
      }
      if (up.status >= 300 && up.status < 400) {
        try { await up.body?.cancel() } catch (e) { /* nothing to read */ }
        throw new Error('gpu redirect')
      }
      ok = up.status >= 200 && up.status < 300
      stopNote()
      // One of two constant types: the GPU's own type is never passed on.
      const upStreamed = /^text\/event-stream/i.test(String(up.headers.get('content-type') || ''))
      if (noted) {
        // The note's headers are out: a stream goes on after it, anything else becomes the stream's error.
        if (!(ok && upStreamed)) {
          let message = say(WORDS.gpu)
          try { const j = JSON.parse(await up.text()); if (j && j.error && typeof j.error.message === 'string') message = j.error.message } catch (e) { /* the generic words */ }
          ok = false
          return streamError('gpu_failed', message)
        }
      } else res.writeHead(up.status, { 'content-type': upStreamed ? 'text/event-stream' : 'application/json', 'cache-control': 'no-store' })
      if (up.body !== null && up.body !== undefined) for await (const c of up.body) res.write(c)
      res.end()
    } catch (e) {
      stopNote()
      if (noted) streamError('gpu_unreachable', say(WORDS.gpu))
      else if (!gone) failure(res, 502, 'gpu_unreachable', say(WORDS.gpu))
    } finally {
      stopNote()
      try { await io.endJob(job.job_id, ok !== true) } catch (e) { /* the gateway's report settles it anyway */ }
    }
  }

  function visible () {
    const id = scope()
    if (!id || id !== publishedScope || updating) return []
    try { return filtered(entries, preference(id)).slice() } catch { return [] }
  }
  return { sync: () => serialize(sync), remove: () => serialize(remove), provider: (body) => serialize(() => provider(body)), summary, handle, entries: visible }
}
