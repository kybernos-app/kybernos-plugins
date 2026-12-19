// @local/kybernos-pii — host: personal data is hidden before a message leaves this computer, and put back in the answer.
// The finding: plain rules (rules.mjs), and PII-Tracer for the names, run by the Ollama of this computer (tracer.mjs, ollama-engine.mjs).
// Without Ollama the rules work alone, and the page says so. No value is written to disk, logged, or answered by a route.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createProtection } from './protect.mjs'
import { providerReader, staysHere } from './local-route.mjs'
import { findByTracer, loadHeads } from './tracer.mjs'
import { MODEL, createEngine, findEngine, findModel } from './ollama-engine.mjs'
import { dshHome, writeGuard } from './session-guard.mjs'

export const name = 'kybernos-pii'
/** Offered to the other plugins: `(text) => Promise<text>` with the personal data hidden. */
export const MASK_SEAM = Symbol.for('kybernos.pii.mask')
/** Published by kybernos-modeles-locaux: what is installed, and an installation the person asked for. */
const MODELS_SEAM = Symbol.for('kybernos.localModels')
const RETRY_MS = 60 * 1000

const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs): a page that rebinds its own name to this machine is turned away.
const hostOk = (req) => { try { const host = String((req && req.headers && req.headers.host) || '').toLowerCase(); return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) || kbTrusted(host) } catch (e) { return false } }
const send = (res, status, body) => { try { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) } catch (e) { /* closed */ } }

const language = () => {
  try { const l = String(JSON.parse(readFileSync(join(dshHome(), 'kybernos', 'settings.json'), 'utf8')).uiLanguage || ''); return l === 'kybernos' || /^fr/i.test(l) ? 'fr' : 'en' } catch (e) { return 'en' }
}

/** PII-Tracer, or the reason it does not run. After a failure it is tried again a minute later: meanwhile the rules work alone. */
export function createNames ({ engine = createEngine(), heads = null, locate = findEngine, model = findModel, now = Date.now, log = () => {} } = {}) {
  let layer = heads
  let failed = null // { code, at }
  const fail = (e) => { const code = e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code : 'ENGINE_CHANGED'; failed = { code, at: now() }; log('names are not read: ' + code + ' ' + String(e && e.message)) }
  return {
    find: async (text, signal) => {
      if (failed !== null && now() - failed.at < RETRY_MS) throw new Error(failed.code)
      try {
        if (layer === null) layer = loadHeads()
        const r = await findByTracer(text, (t) => engine.read(t, signal), layer)
        failed = null
        return r
      } catch (e) { if (signal === undefined || !signal.aborted) fail(e); throw e }
    },
    /** 'READY', or why not: OLLAMA_ABSENT, OLLAMA_STOPPED, MODEL_ABSENT, or a code of ollama-engine.mjs when Ollama changed inside. */
    state: async () => {
      try { locate(); await model() } catch (e) { return e && e.code ? e.code : 'ENGINE_CHANGED' }
      return failed !== null && !/^OLLAMA_|^MODEL_ABSENT$/.test(failed.code) ? failed.code : 'READY'
    },
    retry: () => { failed = null },
    stop: () => engine.stop()
  }
}

const localModels = () => { const s = globalThis[MODELS_SEAM]; return s !== null && typeof s === 'object' && typeof s.install === 'function' ? s : null }

export function mountRoutes (web, { names, protection }) {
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
    // Downloads 1.2 GB, and Ollama itself when it is absent: the person's click, with their signed session.
    route('/kybernos-pii/install', async (req, res) => {
      if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method' })
      const refused = writeGuard(req)
      if (refused !== null) return send(res, refused.status, { ok: false, error: refused.error })
      const seam = localModels()
      if (seam === null) return send(res, 409, { ok: false, error: 'local-models-off' })
      names.retry()
      const r = await seam.install({ model: MODEL, engine: true, by: name })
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
    const protection = createProtection({ names, lang: language, log, isLocal: async (o) => staysHere(o, await providers()) })
    ctx.effect(() => ctx.on('llm/stream', (options, next) => protection.onStream(options, next, (o) => service('llm').stream(o))), 'kybernos-pii: hide before sending')
    ctx.effect(() => {
      const mask = (text) => protection.maskText(String(text))
      globalThis[MASK_SEAM] = mask
      return () => { if (globalThis[MASK_SEAM] === mask) delete globalThis[MASK_SEAM]; names.stop() }
    }, 'kybernos-pii: the seam, the engine')
    const quit = () => names.stop()
    ctx.effect(() => { process.once('exit', quit); return () => process.off('exit', quit) }, 'kybernos-pii: the engine stops with the app')
    ctx.inject(['webServer'], (h) => { h.effect(() => mountRoutes(h.get('webServer'), { names, protection }), 'kybernos-pii: routes') })
  } catch (e) {
    console.error('[kybernos-pii] disabled: ' + String(e && e.message ? e.message : e))
  }
}
