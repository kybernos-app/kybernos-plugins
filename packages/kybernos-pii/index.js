// @local/kybernos-pii — host: personal data is hidden before a message leaves this computer, and put back in the answer.
// The finding: plain rules (rules.mjs), the names of the contacts (known.mjs), and a small model for the other names. The model is whichever « Local
// models » has for `pii.detect`; this plugin adds PII-Tracer to it, for whoever already has it in Ollama (tracer.mjs, ollama-engine.mjs).
// Without a model the rules and the contacts work alone, and the page says so. The pictures a person attaches are read here too, and leave covered
// (pictures.mjs). No value is written to disk or logged. One route answers values,
// « what was hidden in this chat », read from memory: it wants the person's signed session, and the first letters are all it says of a key.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createProtection } from './protect.mjs'
import { providerReader, staysHere } from './local-route.mjs'
import { createKnown, readPeople } from './known.mjs'
import { createPictures } from './pictures.mjs'
import { findByTracer, loadHeads } from './tracer.mjs'
import { createEngine, findEngine, findModel } from './ollama-engine.mjs'
import { dshHome, writeGuard } from './session-guard.mjs'

export const name = 'kybernos-pii'
/** Offered to the other plugins: `(text) => Promise<text>` with the personal data hidden. */
export const MASK_SEAM = Symbol.for('kybernos.pii.mask')
/** Published by kybernos-modeles-locaux: what is installed, and an installation the person asked for. */
const MODELS_SEAM = Symbol.for('kybernos.localModels')
const RETRY_MS = 60 * 1000
/** The model the page offers: measured better than PII-Tracer on 2026-12-19 (README), four times smaller, and it needs no Ollama. */
export const MODEL = 'pii-redactor-small'

const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs): a page that rebinds its own name to this machine is turned away.
const hostOk = (req) => { try { const host = String((req && req.headers && req.headers.host) || '').toLowerCase(); return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) || kbTrusted(host) } catch (e) { return false } }
const send = (res, status, body) => { try { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) } catch (e) { /* closed */ } }

/** The language of the app, for the words of the tags: DSH's own setting, kept in the profile (it used to be read from a file nobody writes, so a French person got English tags). */
export const language = (home = dshHome()) => {
  try {
    const patch = readFileSync(join(home, 'profiles', 'web', 'cordis.patch.yml'), 'utf8')
    const at = patch.indexOf('dsh-client-locale')
    if (at < 0) return 'en'
    return /^[^\n]*(?:\n(?!- )[^\n]*)*?\n\s+preference:\s*["']?(?:fr\b|kybernos\b)/i.test(patch.slice(at)) ? 'fr' : 'en'
  } catch (e) { return 'en' }
}

/** The model that reads names, or the reason there is none. After a failure it is tried again a minute later: meanwhile the rules work alone. */
export function createNames ({ capabilities = () => localModels()?.capabilities ?? null, engine = createEngine(), heads = null, locate = findEngine, model = findModel, now = Date.now, log = () => {} } = {}) {
  let layer = heads
  let failed = null // { code, at }
  const fail = (e) => { const code = e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code : 'ENGINE_CHANGED'; failed = { code, at: now() }; log('names are not read: ' + code + ' ' + String(e && e.message)) }
  const tracer = async (text, signal) => {
    if (layer === null) layer = loadHeads()
    return findByTracer(text, (t) => engine.read(t, signal), layer)
  }
  const tracerReady = async () => { locate(); await model(); return true }
  // PII-Tracer joins the providers the first time they are there: « Local models » may start after this plugin, or be switched on later.
  let joined = null
  let leave = () => {}
  const providers = () => {
    const c = capabilities()
    if (c !== joined) { leave(); leave = () => {}; joined = c; if (c !== null) leave = c.provide({ capability: 'pii.detect', id: 'PII-Tracer', engine: 'ollama', rank: 10, ready: tracerReady, run: (text, { signal }) => tracer(text, signal) }) }
    return c
  }
  const read = async (text, signal) => {
    const c = providers()
    if (c === null) return tracer(text, signal)
    const r = await c.run('pii.detect', text, { signal })
    if (!r.ok) throw Object.assign(new Error('pii.detect'), { code: r.error === 'none' ? 'MODEL_ABSENT' : r.error })
    return r.result
  }
  return {
    find: async (text, signal) => {
      if (failed !== null && now() - failed.at < RETRY_MS) throw new Error(failed.code)
      try { const r = await read(text, signal); failed = null; return r } catch (e) { if (signal === undefined || !signal.aborted) fail(e); throw e }
    },
    /** 'READY', or why not: MODEL_ABSENT, or the code of the last failure. */
    state: async () => {
      const c = providers()
      const there = c === null ? await tracerReady().catch(() => false) : await c.best('pii.detect') !== null
      if (!there) return 'MODEL_ABSENT'
      return failed !== null && failed.code !== 'MODEL_ABSENT' ? failed.code : 'READY'
    },
    retry: () => { failed = null },
    stop: () => { leave(); leave = () => {}; joined = null; engine.stop() }
  }
}

const localModels = () => { const s = globalThis[MODELS_SEAM]; return s !== null && typeof s === 'object' && typeof s.install === 'function' ? s : null }

const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_PICTURE = 32 * 1024 * 1024
const bodyOf = async (req, max) => { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) return null; parts.push(c) } return Buffer.concat(parts) }

/** `stays(provider, model)`: does this model run on this computer? Its pictures are then neither read nor covered. */
export function mountRoutes (web, { names, protection, pictures = null, stays = async () => false }) {
  const route = (path, handler) => web.register({ kind: 'exact', path, handler: async (req, res) => {
    if (!hostOk(req)) return send(res, 403, { ok: false, error: 'origin refused' })
    try { await handler(req, res) } catch (e) { send(res, 500, { ok: false, error: 'failed' }) }
  } })
  const view = async (chat) => {
    const state = await names.state()
    const seam = localModels()
    const job = seam === null ? null : seam.job()
    return { ok: true, mode: state === 'READY' ? 'names' : 'rules', reason: state === 'READY' ? null : state, model: MODEL, canInstall: seam !== null, job: job !== null && job.target === MODEL ? job : null, stats: protection.stats(), ...(chat ? { chat: protection.chat(chat) } : {}) }
  }
  const offs = [
    route('/kybernos-pii/state', async (req, res) => {
      if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'method' })
      send(res, 200, await view(new URL(req.url, 'http://x').searchParams.get('chat')))
    }),
    // How many values each message of a chat left with hidden; with `values=1`, which ones. Nothing for a chat this run of the app did not send.
    route('/kybernos-pii/masked', async (req, res) => {
      if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'method' })
      const refused = writeGuard(req)
      if (refused !== null) return send(res, refused.status, { ok: false, error: refused.error })
      const q = new URL(req.url, 'http://x').searchParams
      const c = protection.hidden(q.get('chat'))
      if (c === null) return send(res, 200, { ok: true, total: null, messages: {} })
      const show = q.get('values') === '1' ? (items) => items.map((x) => (x.kind === 'secret' ? { ...x, value: x.value.slice(0, 4) + '…' } : x)) : (items) => items.length
      const messages = Object.fromEntries(Object.entries(c.messages).map(([id, m]) => [id, { ...m, items: show(m.items) }]))
      const unread = Object.values(c.messages).flatMap((m) => m.pictures ?? []).filter((p) => p.state === 'unread' || p.state === 'none').length
      send(res, 200, { ok: true, total: c.all.length, unread, partial: c.partial, model: c.model, messages, ...(q.get('values') === '1' ? { all: show(c.all) } : {}) })
    }),
    // A picture the person is attaching, before it is sent: the boxes it would leave with. The body is the picture; the app's own store keeps it, as it
    // does for the attachment itself. No value is answered, only places and kinds.
    route('/kybernos-pii/picture', async (req, res) => {
      if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method' })
      const refused = writeGuard(req)
      if (refused !== null) return send(res, refused.status, { ok: false, error: refused.error })
      const q = new URL(req.url, 'http://x').searchParams
      const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      if (pictures === null || !q.get('chat') || !PICTURE_TYPES.includes(type)) return send(res, 400, { ok: false, error: 'bad-request' })
      if (await stays(q.get('provider'), q.get('model'))) return send(res, 200, { ok: true, state: 'local', boxes: [] })
      const data = await bodyOf(req, MAX_PICTURE)
      if (data === null) return send(res, 413, { ok: false, error: 'too-big' })
      const ref = await pictures.admit(new Uint8Array(data), type)
      send(res, 200, { ok: true, id: ref.attachmentId, ...await protection.preview(q.get('chat'), ref) })
    }),
    // The boxes the person took off this picture, for this chat: the whole list, each time.
    route('/kybernos-pii/picture/open', async (req, res) => {
      if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method' })
      const refused = writeGuard(req)
      if (refused !== null) return send(res, refused.status, { ok: false, error: refused.error })
      const raw = await bodyOf(req, 64 * 1024)
      let b = null
      try { b = JSON.parse(String(raw)) } catch (e) { /* refused below */ }
      if (pictures === null || b === null || typeof b !== 'object' || typeof b.chat !== 'string' || typeof b.id !== 'string' || !Array.isArray(b.keys) || !b.keys.every((k) => typeof k === 'string')) return send(res, 400, { ok: false, error: 'bad-request' })
      pictures.choose(b.chat, b.id, b.keys)
      send(res, 200, { ok: true })
    }),
    // Downloads 0.3 GB: the person's click, with their signed session.
    route('/kybernos-pii/install', async (req, res) => {
      if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method' })
      const refused = writeGuard(req)
      if (refused !== null) return send(res, refused.status, { ok: false, error: refused.error })
      const seam = localModels()
      if (seam === null) return send(res, 409, { ok: false, error: 'local-models-off' })
      names.retry()
      const r = await seam.install({ model: MODEL, by: name })
      send(res, r.ok ? 200 : 409, r)
    })
  ]
  return () => { for (const off of offs) if (typeof off === 'function') off() }
}

export function apply (ctx) {
  try {
    const log = (line) => console.log('[kybernos-pii] ' + line)
    const names = createNames({ log })
    const service = (key) => { try { return ctx.get(key) } catch (e) { return undefined } }
    const providers = providerReader(() => service('settings'))
    const pictures = createPictures({
      log, store: () => service('attachments'),
      run: async (capability, input, o) => { const c = localModels()?.capabilities; return c ? c.run(capability, input, o) : { ok: false, error: 'none' } }
    })
    const protection = createProtection({ names, pictures, known: createKnown({ people: () => readPeople({ home: dshHome }) }), lang: () => language(), log, isLocal: async (o) => staysHere(o, await providers()) })
    ctx.effect(() => ctx.on('llm/stream', (options, next) => protection.onStream(options, next, (o) => service('llm').stream(o))), 'kybernos-pii: hide before sending')
    ctx.effect(() => {
      const mask = (text) => protection.maskText(String(text))
      globalThis[MASK_SEAM] = mask
      return () => { if (globalThis[MASK_SEAM] === mask) delete globalThis[MASK_SEAM]; names.stop() }
    }, 'kybernos-pii: the seam, the engine')
    const quit = () => names.stop()
    ctx.effect(() => { process.once('exit', quit); return () => process.off('exit', quit) }, 'kybernos-pii: the engine stops with the app')
    ctx.inject(['webServer'], (h) => { h.effect(() => mountRoutes(h.get('webServer'), { names, protection, pictures, stays: async (provider, model) => { const m = provider ? { provider, model } : await providers.first(); return m !== null && staysHere(m, await providers()) } }), 'kybernos-pii: routes') })
  } catch (e) {
    console.error('[kybernos-pii] disabled: ' + String(e && e.message ? e.message : e))
  }
}
