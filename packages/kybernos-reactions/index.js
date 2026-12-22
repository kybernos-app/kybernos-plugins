// kybernos-reactions — host half.
//
// Routes (same-machine browser only, writes need DSH's signed session, see session-guard.mjs):
//   GET  /kybernos-reactions/list?sessionId=…      the reactions of one chat (the person's and the agent's)
//   POST /kybernos-reactions/react                 { sessionId, messageId, emoji, name, excerpt } — stores it, and sends the agent the
//                                                  reaction as a short message (queued if the agent is busy). The same emoji again removes it.
//   POST /kybernos-reactions/bind                  { sessionId, id, messageId } — the chat ties an agent reaction to one of the person's messages
//   GET  /kybernos-reactions/emojis                the emoji list of the picker (names in French), loaded on first open
// Tool `react` (the agent puts an emoji on one of the person's messages) and one sentence of context for every session.
// Every part is guarded: a missing service leaves the rest working, and nothing here can stop DSH from starting.

import { readFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dshHome, writeGuard } from './session-guard.mjs'
import { CONTEXT_TEXT, announce, clean, compose, createStore, excerpt, isEmoji } from './reactions.mjs'

export const name = 'kybernos-reactions'
export const OUTIL = 'react'
const BODY_MAX = 8 * 1024
const HERE = fileURLToPath(new URL('.', import.meta.url))

const dir = (msg) => { try { console.log(`[kybernos-reactions] ${msg}`) } catch (e) { /* console gone */ } }
const errText = (e) => (e !== null && e !== undefined && typeof e.message === 'string' ? e.message : String(e))
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }

/** DSH before 0.2.3 serves plugin routes before its own auth: a rebound Host is refused here too. */
// A cloud computer is reached under its own name, declared to the engine with --trusted-host: the same rule as session-guard.mjs (R22-06).
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
export function hostOK (req) {
  const host = String((req !== null && req.headers !== null && req.headers.host) || '')
  return ['127.0.0.1', 'localhost', '[::1]'].indexOf(host.replace(/:\d+$/, '')) >= 0 || kbTrusted(host)
}

function readBody (req, max = BODY_MAX) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > max) { reject(Object.assign(new Error('body too large'), { status: 413 })); try { req.destroy() } catch (e) { /* gone */ } return }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', (e) => reject(Object.assign(e, { status: 400 })))
  })
}

async function readJson (req, res) {
  let body
  try { body = JSON.parse(await readBody(req)) } catch (e) {
    const tooBig = e !== null && e !== undefined && e.status === 413
    json(res, tooBig ? 413 : 400, { ok: false, error: tooBig ? 'body too large' : 'invalid JSON body' })
    return null
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) { json(res, 400, { ok: false, error: 'invalid body' }); return null }
  return body
}

/** A service from the plugin's context, its injected properties or the root; `undefined` when absent, never a throw. */
const service = (ctx, nom) => {
  try { const d = ctx !== null && ctx !== undefined && typeof ctx.get === 'function' ? ctx.get(nom) : undefined; if (d !== undefined && d !== null) return d } catch (e) { /* not declared here */ }
  try { const p = ctx !== null && ctx !== undefined ? ctx[nom] : undefined; if (p !== undefined && p !== null) return p } catch (e) { /* throwing getter */ }
  try { const r = ctx !== null && ctx !== undefined ? ctx.root : undefined; if (r !== null && r !== undefined && typeof r.get === 'function') return r.get(nom) } catch (e) { /* none */ }
  return undefined
}

const str = (body, key, max) => (typeof body[key] === 'string' ? clean(body[key]).trim().slice(0, max) : '')
const SESSION_RE = /^[A-Za-z0-9_-]{1,120}$/

// ── routes ──────────────────────────────────────────────────────────────────
/** `opts` is for tests: `store`, `home`, `prompt` (stands for sessionController.prompt), `emojisFile`. */
export function monterRoutes (webServerSvc, opts = {}) {
  if (webServerSvc === null || webServerSvc === undefined || typeof webServerSvc.register !== 'function') return false
  const ctx = opts.ctx
  const store = opts.store || createStore({ home: opts.home || dshHome() })
  const guard = typeof opts.writeGuard === 'function' ? opts.writeGuard : writeGuard
  const promptOf = () => {
    if (typeof opts.prompt === 'function') return opts.prompt
    const sc = service(ctx, 'sessionController')
    return sc !== null && sc !== undefined && typeof sc.prompt === 'function' ? sc.prompt.bind(sc) : null
  }
  const exact = (path, method, handler) => webServerSvc.register({ kind: 'exact', path, handler: async (req, res) => {
    if (req.method !== method) { res.writeHead(405); res.end(method + ' only'); return }
    if (!hostOK(req)) return json(res, 403, { ok: false, error: 'origin refused' })
    if (method === 'POST') { const denial = guard(req); if (denial !== null && denial !== undefined) return json(res, denial.status || 403, { ok: false, error: denial.error || 'refused' }) }
    try { await handler(req, res) } catch (e) { json(res, 500, { ok: false, error: errText(e).slice(0, 160) }) }
  } })

  exact('/kybernos-reactions/list', 'GET', async (req, res) => {
    const sessionId = String(new URL(req.url, 'http://127.0.0.1').searchParams.get('sessionId') || '')
    if (!SESSION_RE.test(sessionId)) return json(res, 400, { ok: false, error: 'sessionId required' })
    json(res, 200, { ok: true, reactions: store.list(sessionId) })
  })

  exact('/kybernos-reactions/react', 'POST', async (req, res) => {
    const body = await readJson(req, res); if (body === null) return
    const sessionId = str(body, 'sessionId', 120)
    const messageId = str(body, 'messageId', 200)
    const emoji = typeof body.emoji === 'string' ? body.emoji.trim() : ''
    if (!SESSION_RE.test(sessionId) || messageId === '') return json(res, 400, { ok: false, error: 'sessionId and messageId required' })
    if (!isEmoji(emoji)) return json(res, 400, { ok: false, error: 'emoji must be one emoji' })
    const label = str(body, 'name', 80)
    const quote = excerpt(str(body, 'excerpt', 4000))
    const out = store.toggle(sessionId, { by: 'person', emoji, name: label, messageId, quote })
    if (out.removed !== undefined) return json(res, 200, { ok: true, removed: true, reaction: out.removed })
    // The agent hears about it: queued behind the current turn when it is working, a new turn when it is idle.
    const prompt = promptOf()
    let sent = false
    if (prompt !== null) {
      try {
        const ack = await prompt({ requestId: 'kb-react-' + out.added.id, sessionId, mode: 'queue', content: [{ type: 'text', text: compose({ emoji, name: label, excerptText: quote, messageId }) }] }, AbortSignal.timeout(15_000))
        sent = !(ack !== null && typeof ack === 'object' && ack.ok === false)
      } catch (e) { dir('reaction not delivered: ' + errText(e).slice(0, 160)) }
    }
    json(res, 200, { ok: true, reaction: out.added, delivered: sent })
  })

  exact('/kybernos-reactions/bind', 'POST', async (req, res) => {
    const body = await readJson(req, res); if (body === null) return
    const sessionId = str(body, 'sessionId', 120)
    const id = str(body, 'id', 60)
    const messageId = str(body, 'messageId', 200)
    if (!SESSION_RE.test(sessionId) || id === '' || messageId === '') return json(res, 400, { ok: false, error: 'sessionId, id and messageId required' })
    const row = store.bind(sessionId, id, messageId)
    if (row === null) return json(res, 404, { ok: false, error: 'unknown reaction' })
    json(res, 200, { ok: true, reaction: row })
  })

  exact('/kybernos-reactions/emojis', 'GET', async (req, res) => {
    const file = opts.emojisFile || join(HERE, 'emojis.json')
    if (!existsSync(file)) return json(res, 404, { ok: false, error: 'emoji list missing' })
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=86400' })
    res.end(readFileSync(file))
  })
  return true
}

// ── the agent's tool ────────────────────────────────────────────────────────
export function toolDefinition (ctx, opts = {}) {
  const store = opts.store || createStore({ home: opts.home || dshHome() })
  return {
    name: OUTIL,
    description:
      'Put an emoji reaction on one of the person\'s messages in this chat, as in a messaging app (👍 received, 👀 looking at it, ✅ done, ❤️ thanks). ' +
      'Use it for a short acknowledgement when words would add nothing; do not react to every message. ' +
      'By default it goes on the person\'s latest message; give `quote` (a few of their exact words) to react to an earlier one.',
    parameters: {
      emoji: { type: 'string', description: 'One emoji.' },
      quote: { type: 'string', description: 'Optional: a few exact words of the person\'s message to react to. Leave empty for their latest message.' },
    },
    render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    execute: async (args) => {
      const a = args !== null && typeof args === 'object' ? args : {}
      const emoji = typeof a.emoji === 'string' ? a.emoji.trim() : ''
      if (!isEmoji(emoji)) return { ok: false, error: 'emoji must be one emoji' }
      const sessionId = typeof opts.sessionIdOf === 'function' ? opts.sessionIdOf(a) : ''
      if (sessionId === '') return { ok: false, error: 'cannot identify the current chat (called outside a turn?)' }
      const quote = typeof a.quote === 'string' ? excerpt(a.quote, 200) : ''
      store.toggle(sessionId, { by: 'agent', emoji, messageId: '', quote })
      announce({ sessionId, emoji, quote, by: 'agent' })
      return { ok: true, reacted: emoji, note: 'The reaction shows under the person\'s message. Go on with your answer if one is needed.' }
    },
  }
}

const CANDIDATS_DSH_TOOLS = [
  join(dshHome(), 'profiles', 'web', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
  '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  // The engine of a cloud computer (packages/kybernos-gate/docker: from a lock, else a global install under ~/.npm-global).
  '/home/node/engine/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/home/node/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
]

async function chargerDefineTool () {
  for (const chemin of CANDIDATS_DSH_TOOLS) {
    if (!existsSync(chemin)) continue
    try { const m = await import(chemin); if (typeof m?.defineTool === 'function') return m.defineTool } catch (e) { dir(`defineTool unreadable from ${chemin}: ${errText(e)}`) }
  }
  return undefined
}

/** The exact shape `defineTool` produces, used when the engine's helper is not found. */
export function definitionLiteral (options) {
  return {
    name: options.name,
    description: options.description,
    parameters: { type: 'object', properties: options.parameters, required: ['emoji'] },
    output: { schema: {}, render: (args, value) => options.render(args, value) },
    execute: options.execute,
  }
}

/** The tool's `execute` receives the call; its `agent.id` is the chat. Wrapped here so the pure definition stays testable. */
export function withSession (definition) {
  const run = definition.execute
  return { ...definition, execute: async (args, exec) => run({ ...(args || {}), __session: exec !== null && exec !== undefined && exec.agent !== null && exec.agent !== undefined ? String(exec.agent.id || '') : '' }) }
}

async function enregistrerOutil (c) {
  const tools = c !== null && c !== undefined && typeof c.get === 'function' ? c.get('tools') : null
  if (tools === null || tools === undefined || typeof tools.register !== 'function') return
  const definition = withSession(toolDefinition(c, { sessionIdOf: (a) => (typeof a.__session === 'string' ? a.__session : '') }))
  const defineTool = await chargerDefineTool()
  let outil
  try { outil = typeof defineTool === 'function' ? defineTool(definition) : definitionLiteral(definition) } catch (e) { outil = definitionLiteral(definition) }
  tools.register(outil)
  dir(`tool “${OUTIL}” registered`)
}

const retraits = []
const retirerRoutes = () => { for (const r of retraits.splice(0).reverse()) { try { r() } catch (e) { /* already gone */ } } }
const suivi = (svc) => (svc === null || svc === undefined || typeof svc.register !== 'function'
  ? svc
  : { register: (route) => { const r = svc.register(route); if (typeof r === 'function') retraits.push(r); return r } })

// ── the plugin ──────────────────────────────────────────────────────────────
export function apply (ctx) {
  if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => retirerRoutes, 'kybernos-reactions: routes')
  try {
    const routes = (c) => { try { monterRoutes(suivi(c !== null && c !== undefined && typeof c.get === 'function' ? c.get('webServer') : undefined), { ctx }) } catch (e) { dir('routes not mounted: ' + errText(e)) } }
    if (ctx !== null && ctx !== undefined && typeof ctx.get === 'function' && ctx.get('webServer') !== undefined) routes(ctx)
    else if (ctx !== null && ctx !== undefined && typeof ctx.inject === 'function') ctx.inject(['webServer'], routes)
  } catch (e) { dir('routes disabled: ' + errText(e)) }
  try {
    const outil = (c) => { enregistrerOutil(c).catch((e) => dir('tool not registered: ' + errText(e))) }
    if (ctx !== null && ctx !== undefined && typeof ctx.get === 'function' && ctx.get('tools') !== undefined) outil(ctx)
    else if (ctx !== null && ctx !== undefined && typeof ctx.inject === 'function') ctx.inject(['tools'], outil)
  } catch (e) { dir('tool disabled: ' + errText(e)) }
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.inject === 'function') {
      const isChild = (agent) => {
        try {
          const h = agent?.session?.header
          if (h !== null && h !== undefined && ((typeof h.parentSession === 'string' && h.parentSession !== '') || (typeof h.delegationDepth === 'number' && h.delegationDepth > 0))) return true
        } catch (e) { /* unreadable header */ }
        return false
      }
      ctx.inject(['systemPrompt'], (scope) => {
        try { scope.systemPrompt.context({ name: 'kybernos:reactions', order: 9100, text: (context) => (isChild(context?.agent) ? '' : CONTEXT_TEXT) }) } catch (e) { dir('context not registered: ' + errText(e)) }
      })
    }
  } catch (e) { dir('context disabled: ' + errText(e)) }
}
