// kybernos-vault — Hands operations of the LEARNED APPS: an app without an API, shown once by the person in the dedicated browser, done again by the assistant.
//
//   a lesson (one at a time), on a page of the person's own (hands-ops-view.mjs):
//     learnLook   { url }                        -> what the site says of itself: { title, host, api, terms: { found, url, forbids, quote } }
//     learnStart  { url, right, width, height, scale, appId?, actionId? } -> { lesson, view }
//     learnState  {}                             -> the lesson as the person sees it (never a private value)
//     learnRecord { on }                         -> starts, pauses, goes on. While it is on, a request that changes data is HELD in the browser
//     learnHeld   { keep }                       -> keep: the held request is the gesture, it is dropped and never sent. else: it only searches, it goes on
//     learnFill   { entryId }                    -> signs in with a login of the vault (browser-fill.mjs), before the recording
//     learnDone   {}  ·  learnPick { index }     -> the draft: the exchange that is the gesture, or another one
//     learnEdit   { name?, description?, fields?, columns? }  ·  learnTry { values }  ·  learnKeep {}  ·  learnStop {}
//   the kept apps:
//     learnedList {}  ·  learnedSet { app, action?, … }  ·  learnedRemove { app, action? }  ·  learnedUses { app }
//     learnedRun  { app, action, values, useId, by, dry? }  -> one use, from a hidden page of the same browser, with its session
//     learnedRepair { app, action }              -> looks for the same list in what the page asks for by itself: a draft to compare, or `not_found`
//
// What stays here. A kept action is SEALED with the vault's key (what was private in the shown request is in it); in clear there are only names. No cookie and no session header is kept at
// all: the request leaves from a page of the site, and the headers the site adds itself are read again from what that page sends. The model gets the answer cut to the chosen columns.
// A change of data: during a lesson it never leaves (it is stopped in the browser before it is sent); afterwards the host asks the person each time, and a use is claimed once in the ledger
// of private operations, so a lost answer is never sent again.
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { HANDS_WORLD, evalIn, isolatedWorld, openPage, privateFill, sleep } from './browser-fill.mjs'
import { binding, openValue, sealValue } from './vault-crypto.mjs'
import { entryOrigins, originOfUrl } from './vault-checker.mjs'
import { DEFAULT_ACCESS, normalizeAccess } from './vault-access.mjs'
import { UseError } from './vault-uses.mjs'
import * as L from './learn-shape.mjs'
import * as P from './learn-page.mjs'

export const LEARN_OPS = ['learnLook', 'learnStart', 'learnState', 'learnRecord', 'learnHeld', 'learnFill', 'learnDone', 'learnPick', 'learnEdit', 'learnTry', 'learnKeep', 'learnStop',
  'learnedList', 'learnedSet', 'learnedRemove', 'learnedUses', 'learnedRun', 'learnedRepair']

const MAX_BODY = 3 * 1024 * 1024
const MAX_EXCHANGES = 200
const MAX_STEPS = 60
const MAX_APPS = 60
const MAX_ACTIONS = 30
const PAGE_MS = 90_000
const BACKGROUND_MS = 10_000
const fail = (code, message) => Object.assign(new Error(message), { code })
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '')
const FORBIDS = /(?=[^.;]*(automati[sz]|robots?\b|\bbots?\b|scrap|crawl|ing[ée]nierie inverse|reverse.engineer|extraction de donn))(?=[^.;]*(interdi|s.engage à ne|ne (doit|peut|pourra)|n.est pas autoris|prohibit|forbid|not (be )?(use|permitted|allowed|access)|may not|must not|shall not|agree not))/i

// ── the store: names in clear, the rest sealed ──────────────────────────────────────────────────────────────
export const storeFile = (dir) => join(dir, 'learned-apps.json')
/** The kept apps as they are on disk, for the host too (it registers the tools from the names, without starting Hands). A damaged file throws: it is never written over. */
export function readApps (dir) {
  const file = storeFile(dir)
  if (!existsSync(file)) return { v: 1, apps: {} }
  let s
  try { s = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { throw fail('damaged', 'The list of learned apps cannot be read.') }
  if (!isObj(s) || !isObj(s.apps)) throw fail('damaged', 'The list of learned apps cannot be read.')
  return s
}
const PUBLIC_ACTION = ['id', 'slug', 'name', 'description', 'write', 'on', 'state', 'stateAt', 'args', 'gives', 'learnedAt', 'version', 'lastAt', 'steps']
export const publicApp = (a) => ({ id: a.id, slug: a.slug, name: a.name, url: a.url, host: a.host, createdAt: a.createdAt, right: a.right, access: a.access, unattended: a.unattended !== false, actions: Object.values(a.actions).map((x) => ({ ...Object.fromEntries(PUBLIC_ACTION.map((k) => [k, x[k]])), hasPrevious: x.previous !== undefined })) })

export function makeLearnOps (ctx, ops) {
  const dir = ctx.dir
  const now = ctx.now
  let lesson = null
  const pages = new Map() // app id -> the hidden page its uses leave from
  const chains = new Map() // app id -> one use at a time
  let sweeper = null
  const internals = () => ctx.browserInternals

  const write = (s) => { mkdirSync(dir, { recursive: true, mode: 0o700 }); const tmp = storeFile(dir) + '.tmp-' + process.pid; writeFileSync(tmp, JSON.stringify(s, null, 1) + '\n', { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, storeFile(dir)) }
  const appOf = (s, id) => { const a = typeof id === 'string' && Object.hasOwn(s.apps, id) ? s.apps[id] : undefined; if (a === undefined) throw fail('not_found', 'No such app.'); return a }
  const actionOf = (a, id) => { const x = typeof id === 'string' && Object.hasOwn(a.actions, id) ? a.actions[id] : undefined; if (x === undefined) throw fail('not_found', 'No such action.'); return x }
  const seal = async (id, v) => sealValue(await ctx.key(), binding('learned', id), JSON.stringify(v))
  const open = async (id, sealed) => JSON.parse(openValue(await ctx.key(), binding('learned', id), sealed))
  const known = async () => { const mask = (await ctx.vault()).masker(); return (v) => typeof v === 'string' && v.length >= 4 && mask(v) !== v }
  const usesFile = join(dir, 'learned-uses.jsonl')
  function noteUse (row) {
    try {
      appendFileSync(usesFile, JSON.stringify(row) + '\n', { mode: 0o600 })
      const lines = readFileSync(usesFile, 'utf8').split('\n')
      if (lines.length > 3000) { writeFileSync(usesFile + '.tmp', lines.slice(-2000).join('\n'), { mode: 0o600 }); renameSync(usesFile + '.tmp', usesFile) }
    } catch (e) { /* the log is never worth a use */ }
  }

  // ── in a page ─────────────────────────────────────────────────────────────────────────────────────────────
  const inPage = async (v, expression, ms = 30_000) => {
    const contextId = await isolatedWorld(v, { id: v.targetId, sessionId: v.sessionId })
    const r = await v.cdp.send('Runtime.evaluate', { contextId, expression, returnByValue: true, awaitPromise: true }, v.sessionId, ms)
    if (r.exceptionDetails) throw fail('page_error', 'The page could not be read.')
    return r.result.value
  }

  // ── the lesson: what is recorded ──────────────────────────────────────────────────────────────────────────
  const need = () => { if (lesson === null) throw fail('no_lesson', 'Nothing is being shown now.'); return lesson }
  const viewNow = (l) => { const v = ctx.viewInternals.view(l.view); if (v === null) throw fail('view_gone', 'This page is no longer open.'); return v }

  /** Listens to one session: the page, or a frame or a worker of another site inside it. A request that changes data is stopped before it leaves. */
  async function watch (l, cdp, sessionId, child) {
    if (l.sessions.has(sessionId)) return
    l.sessions.add(sessionId)
    const send = (m, p = {}) => cdp.send(m, p, sessionId)
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }).catch(() => {})
    await send('Network.enable', { maxPostDataSize: MAX_BODY, maxResourceBufferSize: MAX_BODY, maxTotalBufferSize: 30 * 1024 * 1024 }).catch(() => {})
    await send('Network.setBypassServiceWorker', { bypass: true }).catch(() => {})
    if (l.recording) await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }).catch(() => {})
    if (!child.worker) {
      await send('Runtime.enable').catch(() => {})
      await send('Runtime.addBinding', { name: P.BINDING, executionContextName: HANDS_WORLD }).catch(() => {})
      await send('Page.enable').catch(() => {})
      await send('Page.addScriptToEvaluateOnNewDocument', { source: P.LISTEN, worldName: HANDS_WORLD, runImmediately: true }).catch(() => {})
    }
  }
  const mainOf = (l) => ctx.viewInternals.view(l.view)?.targetId
  const quietWrite = (l, url, method) => { const seen = l.background.get(method + ' ' + url.split('?')[0]); return seen !== undefined && Date.now() - l.lastAct > BACKGROUND_MS }

  function onEvent (l, cdp, m) {
    if (lesson !== l) return
    const s = m.sessionId
    if (!l.sessions.has(s)) return
    const p = m.params ?? {}
    switch (m.method) {
      case 'Target.attachedToTarget': {
        const child = p.sessionId
        const type = p.targetInfo.type
        const go = () => cdp.send('Runtime.runIfWaitingForDebugger', {}, child).catch(() => {})
        watch(l, cdp, child, { worker: type !== 'iframe' && type !== 'page' }).then(go, go)
        return
      }
      case 'Target.detachedFromTarget': l.sessions.delete(p.sessionId); return
      case 'Runtime.bindingCalled': {
        if (p.name !== P.BINDING) return
        l.lastAct = Date.now()
        if (!l.recording) return
        let e
        try { e = JSON.parse(p.payload) } catch (x) { return }
        if (!isObj(e) || (e.k !== 'click' && e.k !== 'set')) return
        const step = { k: e.k, label: text(e.label, 80), name: text(e.name, 80), value: typeof e.value === 'string' ? e.value.slice(0, 2000) : '', at: Number(e.at) || Date.now(), ...(typeof e.text === 'string' ? { text: text(e.text, 80) } : {}), ...(e.secret === true ? { secret: true } : {}) }
        const last = l.steps.at(-1)
        if (last !== undefined && last.k === 'set' && step.k === 'set' && last.name === step.name && last.label === step.label) l.steps[l.steps.length - 1] = step
        else if (l.steps.length < MAX_STEPS && !(step.k === 'click' && step.label === '')) l.steps.push(step)
        return
      }
      case 'Page.frameNavigated': if (p.frame.id === mainOf(l)) l.here = p.frame.url
        return
      case 'Page.navigatedWithinDocument': if (p.frameId === mainOf(l)) l.here = p.url
        return
      case 'Fetch.requestPaused': return void paused(l, cdp, s, p)
      case 'Network.requestWillBeSent': {
        const r = p.request
        if (L.isNoise({ url: r.url, type: p.type })) return
        if (!l.recording) { if (L.changes(r.method, r.postData)) l.background.set(r.method + ' ' + r.url.split('?')[0], Date.now()); return }
        if (r.method === 'OPTIONS') return
        if (l.exchanges.length >= MAX_EXCHANGES) l.exchanges.shift()
        l.exchanges.push({ id: s + p.requestId, at: Math.round(p.wallTime * 1000), method: r.method, url: r.url, body: r.postData, headers: { ...r.headers }, type: p.type, page: p.type === 'Document' ? l.here : p.documentURL, done: false })
        return
      }
      case 'Network.requestWillBeSentExtraInfo': { const x = l.exchanges.findLast((e) => e.id === s + p.requestId); if (x !== undefined) for (const [k, v] of Object.entries(p.headers)) if (/^(authorization|x-)/i.test(k)) x.headers[k.toLowerCase()] = v; return }
      case 'Network.responseReceived': {
        const x = l.exchanges.findLast((e) => e.id === s + p.requestId)
        if (x === undefined) return
        const h = Object.fromEntries(Object.entries(p.response.headers).map(([k, v]) => [k.toLowerCase(), v]))
        Object.assign(x, { status: p.response.status, mime: String(p.response.mimeType ?? '').toLowerCase(), cors: h['access-control-allow-credentials'], origin: h['access-control-allow-origin'] })
        const disp = String(h['content-disposition'] ?? '')
        if (/attachment/i.test(disp) || /pdf|zip|spreadsheet|ms-excel|octet-stream|text\/csv/.test(x.mime)) { x.out = L.shapeOf({ file: { mime: x.mime, name: '' } }); x.done = true }
        return
      }
      case 'Network.loadingFinished': {
        const x = l.exchanges.findLast((e) => e.id === s + p.requestId)
        if (x === undefined || x.done || x.status === undefined || x.status >= 400) return
        if (!/json|html|text\/plain/.test(x.mime) || p.encodedDataLength > MAX_BODY) return
        const work = (async () => {
          try {
            const b = await cdp.send('Network.getResponseBody', { requestId: p.requestId }, s)
            const raw = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body
            let json
            if (!/html/.test(x.mime)) { try { json = JSON.parse(raw) } catch (e) { return } }
            const data = json !== undefined ? { json } : await inPage(viewNow(l), P.READ_HTML(raw))
            x.out = L.shapeOf(data, await known())
            x.done = true
          } catch (e) { /* the page left before its answer was read */ }
        })()
        l.reading.add(work)
        work.finally(() => l.reading.delete(work))
        return
      }
      case 'Network.webSocketFrameSent': if (l.recording && Date.now() - l.lastAct < 2000) l.socket = true
        break
      default:
    }
  }

  async function paused (l, cdp, sessionId, p) {
    const r = p.request
    const go = () => cdp.send('Fetch.continueRequest', { requestId: p.requestId }, sessionId).catch(() => {})
    if (!l.recording || !L.changes(r.method, r.postData) || L.isTracker(r.url) || quietWrite(l, r.url, r.method) || l.reads.has(r.method + ' ' + r.url.split('?')[0])) return go()
    const drop = () => cdp.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }, sessionId).catch(() => {})
    const hold = { at: Date.now(), method: r.method, url: r.url, body: r.postData, headers: r.headers, sent: r.hasPostData === true && r.postData === undefined, networkId: sessionId + p.networkId, go, drop }
    if (l.held.length >= 8) return drop() // more than anyone can answer: stopped, not sent
    l.held.push(hold)
  }

  async function record (l, on) {
    l.recording = on
    const v = viewNow(l)
    for (const s of l.sessions) await v.cdp.send(on ? 'Fetch.enable' : 'Fetch.disable', on ? { patterns: [{ urlPattern: '*', requestStage: 'Request' }] } : {}, s).catch(() => {})
  }

  async function attached (l, v) {
    if (l.off !== null) l.off()
    l.sessions = new Set()
    l.off = v.cdp.on((m) => onEvent(l, v.cdp, m))
    const h = await v.cdp.send('Page.getNavigationHistory', {}, v.sessionId).catch(() => null)
    if (h !== null) l.here = h.entries[h.currentIndex].url
    await watch(l, v.cdp, v.sessionId, {})
  }

  async function endLesson (l = lesson) {
    if (l === null) return
    if (lesson === l) lesson = null
    for (const h of l.held.splice(0)) await h.drop()
    if (l.off !== null) l.off()
    await ops().viewClose({ id: l.view }).catch(() => {})
  }

  const stepView = (s) => ({ k: s.k, label: s.label, ...(s.k === 'set' ? { value: s.secret || L.isPrivate(s.name, s.value) || L.isPrivate(s.label, '') ? '•••' : (s.text ?? s.value).slice(0, 80) } : {}) })
  const draftView = (l) => {
    const d = l.draft
    if (d === null) return null
    return { index: d.index, others: l.found.length, name: d.name, description: d.description, tried: d.tried, screen: d.screen === true, ...(d.screen ? {} : L.viewOf(d.t, d.out)), args: d.screen ? {} : L.argNames(d.t.fields), ...(d.compare ? { compare: d.compare } : {}) }
  }
  function stateOf () {
    const l = lesson
    if (l === null) return { lesson: null }
    const alive = ctx.viewInternals.view(l.view) !== null
    return {
      lesson: l.id, view: l.view, alive, app: { id: l.app.id, name: l.app.name, host: l.app.host }, action: l.action, stage: l.stage, recording: l.recording,
      steps: l.steps.map(stepView), held: l.held[0] === undefined ? null : { host: new URL(l.held[0].url).host, method: l.held[0].method, count: l.held.length },
      socket: l.socket, draft: draftView(l), ...(l.draft === null || l.draft.screen ? {} : { model: L.forModel(draftView(l)) })
    }
  }

  function setDraft (l, index) {
    const x = l.found[index]
    if (x === undefined) throw fail('not_found', 'No such exchange.')
    const before = l.steps.filter((s) => s.at <= x.at + 200)
    const click = before.filter((s) => s.k === 'click').at(-1)
    l.draft = { index, t: x.t, out: x.out, page: x.page, credentials: x.credentials, name: l.draft?.named ? l.draft.name : (l.goal || (click ? click.label : '') || 'Lire ' + l.app.name).slice(0, 60), description: '', named: l.draft?.named === true, tried: false }
  }

  // ── a use ─────────────────────────────────────────────────────────────────────────────────────────────────
  const dropPage = async (id) => { const p = pages.get(id); if (p === undefined) return; pages.delete(id); p.off(); await p.cdp.send('Target.closeTarget', { targetId: p.targetId }).catch(() => {}) }
  function sweep () {
    if (sweeper !== null) return
    sweeper = setInterval(() => { for (const [id, p] of [...pages]) if (!p.busy && Date.now() - p.at > PAGE_MS) dropPage(id); if (pages.size === 0) { clearInterval(sweeper); sweeper = null } }, 5000)
    sweeper.unref?.()
  }
  /** A page of the site, hidden from everyone, with the session of the dedicated browser. Kept a moment for the next use. */
  async function pageFor (key, url, watchFor = null) {
    const old = pages.get(key)
    if (old !== undefined && old.cdp === internals().cdp() && !old.cdp.closed && old.url === url && watchFor === null) { old.at = Date.now(); old.busy = true; return old }
    if (old !== undefined) await dropPage(key)
    await internals().ensure({ headed: internals().headed() })
    const cdp = internals().cdp()
    if (cdp === null || cdp.closed) throw fail('browser_unavailable', 'The browser is not running.')
    const targetId = await internals().relay().createHidden({ url: 'about:blank', newWindow: true, background: true, width: 1280, height: 900 })
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
    const p = { cdp, targetId, sessionId, url, headers: new Map(), at: Date.now(), busy: true, seen: [] }
    const urls = new Map()
    let loaded = false
    p.off = cdp.on((m) => {
      if (m.sessionId !== sessionId) return
      const q = m.params ?? {}
      const take = (u, h) => { let o; try { o = new URL(u).origin } catch (e) { return } for (const [k, v] of Object.entries(h)) if (/^(authorization|x-)|csrf|xsrf|token|api-?key/i.test(k)) p.headers.set(o + ' ' + k.toLowerCase(), String(v)) }
      if (m.method === 'Network.requestWillBeSent') { urls.set(q.requestId, q.request.url); take(q.request.url, q.request.headers); watchFor?.request(q) }
      if (m.method === 'Network.requestWillBeSentExtraInfo' && urls.has(q.requestId)) take(urls.get(q.requestId), q.headers)
      if (m.method === 'Network.responseReceived') watchFor?.response(q)
      if (m.method === 'Network.loadingFinished') watchFor?.finished(q, p)
      if (m.method === 'Page.loadEventFired') loaded = true
      if (m.method === 'Page.javascriptDialogOpening') cdp.send('Page.handleJavaScriptDialog', { accept: false }, sessionId).catch(() => {})
    })
    pages.set(key, p)
    sweep()
    await cdp.send('Page.enable', {}, sessionId)
    await cdp.send('Network.enable', { maxResourceBufferSize: MAX_BODY, maxTotalBufferSize: 20 * 1024 * 1024 }, sessionId)
    const nav = await cdp.send('Page.navigate', { url }, sessionId, 25_000).catch(() => ({ errorText: 'timeout' }))
    if (nav.errorText && nav.errorText !== 'net::ERR_ABORTED') { await dropPage(key); throw fail('site_unreachable', 'The site did not answer.') }
    for (let i = 0; i < 100 && !loaded; i++) await sleep(100)
    return p
  }
  const where = async (p) => { const h = await p.cdp.send('Page.getNavigationHistory', {}, p.sessionId); return h.entries[h.currentIndex].url }

  /** The request of a use, sent from a page of the site. `dry`: everything but the sending. Throws `needs_signin`, `changed`, `site_unreachable`, `site_error`, `uncertain`. */
  async function perform (key, a, values, options = {}) {
    if (a.t.write) await dropPage(key) // what a change needs is read in a page of now
    const kept = pages.has(key)
    try { return await once(key, a, values, options) } catch (e) {
      // A page kept from a moment ago may hold what the site has renewed since: a reading is asked again from a new page, once.
      if (a.t.write || !kept || !['changed', 'site_error', 'needs_signin'].includes(e.code)) throw e
      await dropPage(key)
      return once(key, a, values, options)
    }
  }
  async function once (key, a, values, { dry = false, onSend = () => {} }) {
    const p = await pageFor(key, a.page)
    try {
      const at = new URL(await where(p))
      if (at.origin !== new URL(a.page).origin || await inPage(p, P.SIGNIN_SHOWN)) { await dropPage(key); throw fail('needs_signin', 'The session on this site has ended.') }
      const missing = () => a.t.live.filter((k) => !p.headers.has(a.t.origin + ' ' + k))
      const ticketsNow = async () => { const wanted = [...a.t.fields.filter((f) => f.ticket).map((f) => ({ id: f.id, name: f.name })), ...missing().map((k) => ({ id: 'h:' + k, name: k }))]; return wanted.length > 0 ? inPage(p, P.TICKETS(wanted)) : {} }
      let tickets = await ticketsNow()
      const lacking = () => missing().filter((k) => tickets['h:' + k] === undefined)
      // What the page has not said yet comes with its own requests, in a moment; the sign-in of a slow app is waited for longer.
      const since = Date.now()
      while (lacking().length > 0 && Date.now() - since < (lacking().includes('authorization') ? 6000 : 2000)) await sleep(100)
      if (missing().length > 0) tickets = await ticketsNow()
      const r = L.requestOf(a.t, values, tickets)
      if (r.error !== undefined) throw Object.assign(fail(r.error, r.error === 'missing_value' ? 'A value is missing: ' + r.field + '.' : r.error === 'over_limit' ? r.field + ' is over the limit the owner set (' + r.max + ').' : 'This value does not fit: ' + r.field + '.'), { early: true })
      for (const k of a.t.live) { const v = p.headers.get(a.t.origin + ' ' + k) ?? tickets['h:' + k]; if (v === undefined) throw fail(k === 'authorization' ? 'needs_signin' : 'changed', k === 'authorization' ? 'The session on this site has ended.' : 'The site no longer gives what this action needs.'); r.headers[k] = v }
      if (dry) return { dry: true }
      onSend()
      const got = await inPage(p, P.SEND(r, { credentials: a.credentials ?? 'include' }), 40_000)
      if (got.error === 'too_large') throw fail('too_large', 'The file is too large.')
      if (got.error !== undefined) throw fail('site_unreachable', 'The site did not answer.')
      if (got.status === 401 || got.status === 403 || (got.signin === true && a.out.kind !== 'any')) { await dropPage(key); throw fail('needs_signin', 'The session on this site has ended.') }
      if ([400, 404, 405, 410, 415, 422].includes(got.status)) throw Object.assign(fail('changed', 'The site no longer takes this request.'), { status: got.status })
      if (got.status >= 400) throw fail('site_error', 'The site answered with an error (' + got.status + ').')
      const data = got.kind === 'json' ? { json: got.json } : got.kind === 'html' ? { rows: got.rows, text: got.text } : got.kind === 'text' ? { text: got.text } : { file: { mime: got.type, name: got.name, bytes: got.bytes, data: got.data } }
      const out = a.out.kind === 'any' ? L.shapeOf(data, await known()) : a.out
      const read = L.readAnswer(out, data)
      if (read.changed !== undefined) throw Object.assign(fail('changed', 'The answer of the site no longer looks like what was learned.'), { why: read.changed })
      return a.out.kind === 'any' && read.text !== undefined ? { text: read.text.slice(0, 2000) } : read
    } finally { p.at = Date.now(); p.busy = false; if (a.t.write && !dry) await dropPage(key) } // a form's ticket is good for one sending
  }
  const inTurn = (key, work) => { const next = (chains.get(key) ?? Promise.resolve()).then(work, work); chains.set(key, next); next.catch(() => {}).finally(() => { if (chains.get(key) === next) chains.delete(key) }); return next }

  /** A file goes to a folder of its own, never over another one. */
  function keepFile (app, f) {
    const folder = join(dir, '..', 'app-files', app.slug)
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    let name = f.name
    try { name = decodeURIComponent(name) } catch (e) { /* as it is */ }
    name = basename(name.replace(/\\/g, '/')).replace(/[^\p{L}\p{N} ._()-]/gu, '_').replace(/^\.+/, '').slice(0, 100)
    const ext = { pdf: '.pdf', zip: '.zip', csv: '.csv', sheet: '.xlsx', excel: '.xls', png: '.png', jpeg: '.jpg' }[Object.keys({ pdf: 1, zip: 1, csv: 1, sheet: 1, excel: 1, png: 1, jpeg: 1 }).find((k) => String(f.mime).includes(k))] ?? ''
    if (name === '') name = 'fichier' + ext
    const dot = name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length
    for (let i = 1; i < 1000; i++) {
      const path = join(folder, i === 1 ? name : name.slice(0, dot) + ' (' + i + ')' + name.slice(dot))
      try { writeFileSync(path, Buffer.from(f.data, 'base64'), { flag: 'wx', mode: 0o600 }); return { path, name: basename(path), bytes: f.bytes } } catch (e) { if (e.code !== 'EEXIST') throw e }
    }
    throw fail('error', 'The file could not be kept.')
  }

  const valuesFrom = (t, args) => { const names = L.argNames(t.fields); const out = {}; for (const [id, n] of Object.entries(names)) if (isObj(args) && args[n] !== undefined) out[id] = args[n]; return out }
  const likeOf = (f) => f.like ?? (f.private || f.type === 'number' || f.type === 'boolean' ? '' : L.formOf(f.value))
  const publicArgs = (t) => { const names = L.argNames(t.fields); return t.fields.filter((f) => f.free).map((f) => ({ name: names[f.id], label: f.label, type: f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : 'string', ...(likeOf(f) !== '' ? { like: likeOf(f) } : {}), ...(f.max !== undefined && f.max !== null ? { max: f.max } : {}) })) }
  const givesOf = (out) => (out.kind === 'file' ? 'file' : out.kind === 'json' || out.kind === 'table' ? out.columns.filter((c) => c.on).map((c) => c.label) : 'text')

  const api = {
    async learnLook ({ url } = {}) {
      const o = originOfUrl(url)
      if (o.ok !== true) throw fail('bad_url', o.reason.en)
      const key = 'look:' + o.origin
      const seen = { title: '', host: new URL(o.origin).host, url: o.url, api: null, terms: { found: false, url: null, forbids: false, quote: '' } }
      try {
        const p = await pageFor(key, o.url)
        await sleep(400)
        let k = await inPage(p, P.LINKS)
        if (k.terms.length === 0 && new URL(o.url).pathname !== '/') { const home = await pageFor(key, o.origin + '/').catch(() => null); if (home !== null) { await sleep(400); const h = await inPage(home, P.LINKS); k = { ...h, title: k.title || h.title } } }
        Object.assign(seen, { title: text(k.site || k.title.split(/ [|–—-] /).at(-1) || '', 60), api: k.api })
        for (const u of k.terms) {
          if (originOfUrl(u).ok !== true) continue
          const t = await pageFor(key, u).catch(() => null)
          if (t === null) continue
          await sleep(300)
          const body = await inPage(t, `(document.body ? document.body.innerText : '').slice(0, 400000)`)
          if (body.length < 400) continue
          const hit = body.split(/(?<=[.;:])\s+|\n+/).find((s) => s.length < 900 && FORBIDS.test(s))
          seen.terms = { found: true, url: u, forbids: hit !== undefined, quote: hit === undefined ? '' : text(hit, 300) }
          if (hit !== undefined) break
        }
      } finally { await dropPage(key) }
      return seen
    },

    async learnStart (params = {}) {
      const o = originOfUrl(params.url)
      if (o.ok !== true) throw fail('bad_url', o.reason.en)
      if (params.right !== 'own' && params.right !== 'risk') throw fail('right_needed', 'Say first that you may use this account this way.')
      const s = readApps(dir)
      const host = new URL(o.origin).host
      const kept = params.appId !== undefined ? appOf(s, params.appId) : Object.values(s.apps).find((a) => a.host === host)
      if (params.actionId !== undefined) actionOf(kept ?? { actions: {} }, params.actionId)
      await endLesson()
      const { id } = await ops().viewOpen({ url: o.url, width: params.width, height: params.height, scale: params.scale })
      const l = { id: 'l' + randomBytes(6).toString('hex'), view: id, url: o.url, app: { id: kept?.id ?? null, name: kept?.name ?? (text(params.name, 40) || host.replace(/^www\./, '')), host }, right: { kind: params.right, at: now() }, action: params.actionId ?? null, goal: text(params.goal, 60), stage: 'open', recording: false, steps: [], exchanges: [], held: [], background: new Map(), reads: new Set(), reading: new Set(), sessions: new Set(), lastAct: 0, socket: false, found: [], draft: null, off: null, here: o.url }
      lesson = l
      const v = viewNow(l)
      v.attached = (x) => attached(l, x)
      await attached(l, v)
      return stateOf()
    },

    async learnState () { return stateOf() },

    async learnRecord ({ on, goal } = {}) {
      const l = need()
      if (on === true && l.stage !== 'record') { l.stage = 'record'; l.steps = []; l.exchanges = []; l.draft = null; l.found = []; l.socket = false }
      if (typeof goal === 'string') l.goal = text(goal, 60)
      await record(l, on === true)
      return stateOf()
    },

    async learnHeld ({ keep } = {}) {
      const l = need()
      const h = l.held.shift()
      if (h === undefined) return stateOf()
      if (keep !== true) { l.reads.add(h.method + ' ' + h.url.split('?')[0]); await h.go(); return stateOf() }
      const x = l.exchanges.findLast((e) => e.id === h.networkId) ?? { at: h.at, page: l.here, type: 'Fetch', headers: h.headers }
      if (!l.exchanges.includes(x)) l.exchanges.push(x)
      Object.assign(x, { method: h.method, url: h.url, body: h.body ?? x.body, held: true, unread: h.sent && x.body === undefined, headers: { ...h.headers, ...x.headers }, out: { kind: 'any', list: null, columns: [] }, done: true })
      await h.drop()
      for (const other of l.held.splice(0)) await other.drop()
      return stateOf()
    },

    async learnFill ({ entryId } = {}) {
      const l = need()
      if (l.recording) throw fail('private_step', 'Stop the recording before signing in.')
      const v = viewNow(l)
      const vault = await ctx.vault()
      const entry = vault.list().find((e) => e.id === entryId && e.kind === 'login')
      if (entry === undefined) throw fail('not_found', 'No such login.')
      const pg = await openPage(v.cdp, v.targetId)
      try {
        const r = await privateFill(pg, { origins: entryOrigins(entry), values: () => vault.withSecret(entry.id, { purpose: 'sign in to ' + l.app.host, task: null, by: 'owner' }, (x) => ({ username: x.username, password: x.password })) })
        if (r.ok !== true) throw fail(r.reason, r.message)
        vault.record('signin', { item: entry, origin: r.finalOrigin, task: null, reason: r.navigated ? 'navigated' : 'stayed' })
        // The scripts were stopped while the values were in the page, and the page that came next began without them: it is asked again (an address, never the form).
        if (r.navigated) await ops().viewAct({ id: l.view, acts: [{ do: 'go', to: 'reload' }] }).catch(() => {})
        return { stage: r.stage, navigated: r.navigated }
      } finally { await pg.detach().catch(() => {}) }
    },

    async learnDone () {
      const l = need()
      if (l.held.length > 0) throw fail('held', 'Answer first: the site wants to send something.')
      if (l.steps.length === 0 && !l.exchanges.some((x) => x.held)) throw fail('nothing_seen', 'Nothing was done in the page yet.')
      await sleep(300)
      await Promise.race([Promise.all([...l.reading]), sleep(4000)])
      const isKnown = await known()
      const found = []
      for (const x of l.exchanges) {
        if (!x.done || (x.status >= 400 && !x.held) || x.unread || (!x.held && L.changes(x.method, x.body) && !l.reads.has(x.method + ' ' + x.url.split('?')[0]))) continue
        const type = Object.entries(x.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1]
        if (L.bodyOf(x.body, type).kind === 'other') continue
        const before = l.steps.filter((s) => s.at <= x.at + 200)
        const step = before.findLastIndex((s) => x.at - s.at < L.LINK_MS)
        if (before.length === 0 && !x.held) continue // it came by itself, before the gesture
        let t
        try { t = L.templateOf({ method: x.method, url: x.url, body: x.body, contentType: type, headers: x.headers }, before, isKnown) } catch (e) { continue }
        t.write = x.held === true
        // The page a use leaves from: the one the request was made in. A request of a frame leaves from a page of the site too, when the lesson's own page is of another one.
        const page = typeof x.page === 'string' && /^https?:/.test(x.page) ? x.page : t.origin + '/'
        const same = new URL(page).origin === t.origin
        found.push({ at: x.at, t, out: x.out, held: x.held === true, step: step < 0 ? null : step, page, credentials: same || x.cors === 'true' || (x.held && x.origin === undefined) ? 'include' : 'omit' })
      }
      l.found = L.rank(found).slice(0, 8)
      await record(l, false)
      l.stage = 'review'
      if (l.found.length === 0) {
        l.draft = { index: -1, screen: true, name: (l.goal || l.steps.filter((s) => s.k === 'click').at(-1)?.label || l.app.name).slice(0, 60), description: '', tried: true, out: { kind: 'text', columns: [] }, page: l.url }
      } else setDraft(l, 0)
      return stateOf()
    },

    async learnPick ({ index } = {}) { const l = need(); if (l.stage !== 'review') throw fail('no_draft', 'There is nothing to read yet.'); setDraft(l, index); return stateOf() },

    async learnEdit ({ name, description, fields, columns } = {}) {
      const l = need()
      const d = l.draft
      if (d === null) throw fail('no_draft', 'There is nothing to read yet.')
      if (typeof name === 'string') { if (text(name, 60) === '') throw fail('bad_name', 'Give a name.'); d.name = text(name, 60); d.named = true }
      if (typeof description === 'string') d.description = text(description, 300)
      if (Array.isArray(fields) && !d.screen) for (const e of fields) {
        const f = isObj(e) ? d.t.fields.find((x) => x.id === e.id) : undefined
        if (f === undefined || f.ticket) continue
        if (typeof e.free === 'boolean' && e.free !== f.free) { f.free = e.free; d.tried = false }
        if (typeof e.label === 'string' && text(e.label, 60) !== '') f.label = text(e.label, 60)
        if (e.max === null) delete f.max; else if (typeof e.max === 'number' && Number.isFinite(e.max)) f.max = e.max
      }
      if (Array.isArray(columns) && !d.screen) for (const e of columns) { const c = isObj(e) ? d.out.columns.find((x) => x.key === e.key) : undefined; if (c === undefined) continue; if (typeof e.on === 'boolean') c.on = e.on; if (typeof e.label === 'string' && text(e.label, 60) !== '') c.label = text(e.label, 60) }
      return stateOf()
    },

    async learnTry ({ values } = {}) {
      const l = need()
      const d = l.draft
      if (d === null || d.screen) throw fail('no_draft', 'There is nothing to try yet.')
      const given = Object.fromEntries(d.t.fields.filter((f) => f.free).map((f) => [f.id, isObj(values) && values[f.id] !== undefined && values[f.id] !== '' ? values[f.id] : f.value]))
      const r = await inTurn('lesson', () => perform('lesson', d, given, { dry: d.t.write }))
      d.tried = true
      const res = r.file !== undefined ? { file: { name: r.file.name, bytes: r.file.bytes } } : r.dry ? { dry: true } : { rows: r.rows?.slice(0, 20), total: r.rows === undefined ? undefined : r.rows.length + r.more, text: r.text?.slice(0, 1500) }
      return { result: res, ...stateOf() }
    },

    async learnKeep () {
      const l = need()
      const d = l.draft
      if (d === null) throw fail('no_draft', 'There is nothing to keep yet.')
      if (d.tried !== true) throw fail('not_tried', 'Try it before keeping it.')
      const s = readApps(dir)
      let app = l.app.id !== null && Object.hasOwn(s.apps, l.app.id) ? s.apps[l.app.id] : Object.values(s.apps).find((a) => a.host === l.app.host)
      if (app === undefined) {
        if (Object.keys(s.apps).length >= MAX_APPS) throw fail('too_many', 'Too many learned apps.')
        const id = 'a' + randomBytes(6).toString('hex')
        const base = L.slug(l.app.name, 18) || 'app'
        let slug = base
        for (let i = 2; Object.values(s.apps).some((a) => a.slug === slug); i++) slug = base + i
        app = s.apps[id] = { id, slug, name: l.app.name, url: l.url, host: l.app.host, createdAt: now(), access: [...DEFAULT_ACCESS], unattended: true, actions: {} }
      }
      app.right = l.right
      const old = l.action !== null ? app.actions[l.action] : undefined
      if (old === undefined && Object.keys(app.actions).length >= MAX_ACTIONS) throw fail('too_many', 'Too many actions for one app.')
      const id = old?.id ?? 'x' + randomBytes(6).toString('hex')
      let slug = old?.slug
      if (slug === undefined) { const base = L.slug(d.name, 30) || 'action'; slug = base; for (let i = 2; Object.values(app.actions).some((x) => x.slug === slug); i++) slug = base + i }
      const steps = l.steps.length > 0 ? l.steps.map((x) => (x.k === 'click' ? 'Cliquer sur « ' + x.label + ' »' : 'Remplir « ' + (x.label || x.name) + ' »')).slice(0, 30) : old?.steps ?? []
      app.actions[id] = {
        id, slug, name: d.name, description: d.description, write: d.screen ? false : d.t.write, screen: d.screen === true, on: true, state: d.screen ? 'screen' : 'ok', args: d.screen ? [] : publicArgs(d.t), gives: givesOf(d.out), learnedAt: now(), version: (old?.version ?? 0) + 1, lastAt: old?.lastAt ?? null, steps,
        sealed: await seal(id, d.screen ? { screen: true, page: d.page } : { t: d.t, out: d.out, page: d.page, credentials: d.credentials }),
        ...(old !== undefined && old.sealed !== undefined ? { previous: { sealed: old.sealed, args: old.args, gives: old.gives, learnedAt: old.learnedAt, version: old.version } } : {})
      }
      write(s)
      await dropPage('lesson')
      if (l.view === null) lesson = null
      else Object.assign(l, { stage: 'open', draft: null, found: [], steps: [], exchanges: [], goal: '', action: null, app: { ...l.app, id: app.id } })
      return { kept: { app: app.id, action: id }, app: publicApp(app) }
    },

    async learnStop () { await endLesson(); await dropPage('lesson'); return { stopped: true } },

    async learnedList () { return { apps: Object.values(readApps(dir).apps).map(publicApp) } },

    async learnedSet ({ app: appId, action, name, on, access, unattended, limits, restore } = {}) {
      const s = readApps(dir)
      const a = appOf(s, appId)
      if (action === undefined) {
        if (typeof name === 'string') { if (text(name, 40) === '') throw fail('bad_name', 'Give a name.'); a.name = text(name, 40) }
        if (access !== undefined) a.access = normalizeAccess(access)
        if (typeof unattended === 'boolean') a.unattended = unattended
      } else {
        const x = actionOf(a, action)
        if (typeof name === 'string') { if (text(name, 60) === '') throw fail('bad_name', 'Give a name.'); x.name = text(name, 60) }
        if (typeof on === 'boolean') x.on = on
        if (restore === true && x.previous !== undefined) { const p = x.previous; x.previous = { sealed: x.sealed, args: x.args, gives: x.gives, learnedAt: x.learnedAt, version: x.version }; Object.assign(x, p, { state: 'ok' }) }
        if (isObj(limits)) { // { <argument>: a number, or null }
          const v = await open(x.id, x.sealed)
          const names = L.argNames(v.t?.fields ?? [])
          for (const f of v.t?.fields ?? []) { if (!Object.hasOwn(limits, names[f.id]) || f.type !== 'number') continue; const m = limits[names[f.id]]; if (m === null) delete f.max; else if (typeof m === 'number' && Number.isFinite(m)) f.max = m }
          x.sealed = await seal(x.id, v)
          x.args = publicArgs(v.t)
        }
      }
      write(s)
      return { app: publicApp(a) }
    },

    async learnedRemove ({ app, action } = {}) {
      const s = readApps(dir)
      const a = appOf(s, app)
      if (action !== undefined) { actionOf(a, action); delete a.actions[action] } else delete s.apps[app]
      write(s)
      await dropPage(app)
      return { removed: true }
    },

    async learnedUses ({ app } = {}) {
      let lines = []
      try { lines = readFileSync(usesFile, 'utf8').split('\n') } catch (e) { return { uses: [] } }
      const out = []
      for (let i = lines.length - 1; i >= 0 && out.length < 50; i--) { try { const r = JSON.parse(lines[i]); if (r.app === app) out.push(r) } catch (e) { /* a cut line */ } }
      return { uses: out }
    },

    async learnedRun ({ app: appId, action, args, useId, by, dry, trial } = {}) {
      const s = readApps(dir)
      const a = appOf(s, appId)
      const x = actionOf(a, action)
      if (trial === true) dry = x.write === true // a try from the app's sheet: a change of data stops just before it is sent
      if (x.on !== true && trial !== true) throw fail('switched_off', 'The owner switched this action off.')
      const kept = await open(x.id, x.sealed)
      if (kept.screen === true) return { screen: true, page: kept.page, steps: x.steps }
      const started = Date.now()
      const values = valuesFrom(kept.t, args)
      const end = (result, code) => { noteUse({ at: now(), app: a.id, action: x.id, name: x.name, by: text(by, 80), result, ms: Date.now() - started, ...(code ? { code } : {}), ...(dry ? { dry: true } : {}) }) }
      const mark = (state) => { try { const s2 = readApps(dir); const y = s2.apps[a.id]?.actions[x.id]; if (y === undefined) return; if (state !== undefined) { y.state = state; y.stateAt = now() } y.lastAt = now(); write(s2) } catch (e) { /* the answer matters more */ } }
      const run = () => inTurn(a.id, async () => {
        let sent = false
        try { return await perform(a.id, kept, values, { dry: dry === true, onSend: () => { sent = true } }) } catch (e) {
          if (kept.t.write && !sent) throw new UseError(e.message, e.code ?? 'error', true)
          if (kept.t.write && (e.code === 'needs_signin' || (e.code === 'changed' && e.status !== undefined))) throw new UseError(e.message, e.code, true) // the site refused it, in so many words
          throw e
        }
      })
      try {
        let r
        if (kept.t.write && dry !== true) {
          if (typeof useId !== 'string' || useId.length < 8 || useId.length > 200) throw fail('bad_request', 'A use id is required.')
          r = await (await ctx.uses()).run({ id: useId, kind: 'learned', origin: kept.t.origin, itemId: x.id, task: null }, run)
        } else r = await run()
        mark(x.state === 'changed' ? 'ok' : undefined)
        end('ok')
        return r.file !== undefined ? { file: keepFile(a, r.file) } : r
      } catch (e) {
        const code = e.code ?? 'error'
        if (code === 'changed') mark('changed')
        end(code === 'uncertain' ? 'uncertain' : 'failed', code)
        if (code === 'changed') throw Object.assign(fail('changed', e.message), {})
        throw e
      }
    },

    async learnedRepair ({ app: appId, action } = {}) {
      const s = readApps(dir)
      const a = appOf(s, appId)
      const x = actionOf(a, action)
      const kept = await open(x.id, x.sealed)
      if (kept.screen === true || kept.t.write || (kept.out.kind !== 'json' && kept.out.kind !== 'table')) throw fail('not_found', 'This one has to be shown again.')
      await endLesson()
      const isKnown = await known()
      const list = []
      const work = []
      const spy = {
        request: (q) => { if (!L.isNoise({ url: q.request.url, type: q.type }) && !L.changes(q.request.method, q.request.postData)) list.push({ id: q.requestId, method: q.request.method, url: q.request.url, body: q.request.postData, headers: q.request.headers, type: q.type }) },
        response: (q) => { const e = list.findLast((i) => i.id === q.requestId); if (e !== undefined) Object.assign(e, { status: q.response.status, mime: String(q.response.mimeType).toLowerCase() }) },
        finished: (q, p) => { const e = list.findLast((i) => i.id === q.requestId); if (e === undefined || e.status >= 400 || !/json|html/.test(e.mime)) return
          work.push((async () => { try { const b = await p.cdp.send('Network.getResponseBody', { requestId: q.requestId }, p.sessionId); const raw = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body; e.data = /html/.test(e.mime) ? await inPage(p, P.READ_HTML(raw)) : { json: JSON.parse(raw) } } catch (x) { /* not read */ } })()) }
      }
      const p = await pageFor('repair', kept.page, spy)
      let best = null
      try {
        if (await inPage(p, P.SIGNIN_SHOWN)) throw fail('needs_signin', 'The session on this site has ended.')
        await sleep(1500)
        await Promise.all(work)
        const on = kept.out.columns.filter((c) => c.on)
        const plain = (k) => k.split('.').at(-1).toLowerCase().replace(/[^a-z0-9]/g, '')
        for (const e of list) {
          if (e.data === undefined) continue
          const out = L.shapeOf(e.data, isKnown)
          const hits = on.filter((c) => out.columns.some((n) => plain(n.key) === plain(c.key))).length
          if (on.length === 0 || hits * 2 < on.length || (best !== null && hits <= best.hits)) continue
          best = { e, out, hits }
        }
        if (best === null) throw fail('not_found', 'The same list was not found in the page. Show the gesture again.')
      } finally { p.busy = false; await dropPage('repair') }
      const plain = (k) => k.split('.').at(-1).toLowerCase().replace(/[^a-z0-9]/g, '')
      const type = Object.entries(best.e.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1]
      const t = L.templateOf({ method: best.e.method, url: best.e.url, body: best.e.body, contentType: type, headers: best.e.headers }, [], isKnown)
      t.write = false
      // What Kaby chose before, it goes on choosing, when the new request still has it.
      const freeBefore = kept.t.fields.filter((f) => f.free)
      const lost = freeBefore.filter((f) => { const n = t.fields.find((g) => plain(g.name) === plain(f.name)); if (n === undefined) return true; Object.assign(n, { free: true, quiet: false, label: f.label, ...(likeOf(f) !== '' ? { like: likeOf(f) } : {}), ...(f.max !== undefined ? { max: f.max } : {}) }); return false })
      if (lost.length > 0) throw fail('not_found', 'The new page no longer asks for « ' + lost[0].label + ' » the same way. Show the gesture again.')
      const before = kept.out.columns
      for (const c of best.out.columns) { const b = before.find((y) => plain(y.key) === plain(c.key)); c.isNew = b === undefined; if (b !== undefined) { c.on = b.on; c.label = b.label } else c.on = false }
      const compare = { same: best.out.columns.filter((c) => !c.isNew && c.on).map((c) => c.label), added: best.out.columns.filter((c) => c.isNew && !c.private).map((c) => c.label), lost: before.filter((c) => c.on && !best.out.columns.some((y) => plain(y.key) === plain(c.key))).map((c) => c.label) }
      for (const c of best.out.columns) delete c.isNew
      lesson = { id: 'l' + randomBytes(6).toString('hex'), view: null, url: a.url, app: { id: a.id, name: a.name, host: a.host }, right: a.right, action: x.id, goal: x.name, stage: 'review', recording: false, steps: [], exchanges: [], held: [], background: new Map(), reads: new Set(), reading: new Set(), sessions: new Set(), lastAct: 0, socket: false, found: [], off: null, draft: { index: 0, t, out: best.out, page: kept.page, credentials: kept.credentials, name: x.name, description: x.description, named: true, tried: false, compare } }
      return stateOf()
    }
  }
  return api
}
