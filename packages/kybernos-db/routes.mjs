// kybernos-db — the routes of the Tables page.
//
//   GET  /kybernos-db/state                         the dbs, their tables, fields and views, the template each came from (or null), and a fingerprint per db to poll
//   GET  /kybernos-db/records?db=&object=&deleted=  the records of one table
//   GET  /kybernos-db/links?db=&object=&id=         what points at a record, from the other tables (the first 50 of each link field, and how many there are)
//   POST /kybernos-db/write                         { db, object, op: create | update | delete | restore, id?, values? }
//   POST /kybernos-db/view                          { db, object, op: save | remove, view?, id? }
//   POST /kybernos-db/app                           { db, object?, op: archive | restore | delete, confirm? }: put an app or one of its tables away, bring it back, or delete it for good (archived only, name typed back)
//   GET  /kybernos-db/impact?db=&object=            what deleting that app or table would take (tables, rows, links cut, files)
//   GET  /kybernos-db/till?db=&archive=               whether each ticket of the till is still the one that was paid; with archive=1, everything a control asks for
//   GET  /kybernos-db/cards                           the readers of the company and the payments no ticket holds; POST /kybernos-db/card { op, … }: a gesture on them (pay/cards.mjs)
//   POST /kybernos-db/upload?db=&object=&field=&name=&type=   the bytes of one file (application/octet-stream, 25 MB at most): { ok, file } to write into the field
//   GET  /kybernos-db/file?db=&object=&id=&field=&hash=   a file a row holds: a picture is shown, anything else is handed over as a download (type from the bytes, closed CSP)
//   GET  /kybernos-db/publish-check?db=             the facts of the Publish card for an app, the person's cloud computers (read now, never on a state read), and whether it can be published (remote/publisher.mjs)
//   POST /kybernos-db/publish                       { db, host, confirm: true }: put the app on the cloud computer `host` (the confirm button; nothing happens without it; a computer that is not listed now is refused)
//   POST /kybernos-db/unpublish                     { db } brings the app back to this computer; { db, forget: true, confirm: <name> } keeps the local copy and forgets the hosted one
//   POST /kybernos-db/open-web                      { db } -> { url }: the one-time link that signs the owner in to the web app (ten minutes, once); the page opens it in a new tab
//   POST /kybernos-db/refresh                       { db } brings the read-only copy up to date with the web app now
//   POST /kybernos-db/team {db, op, …}             a gesture of the team modules that writes several rows: a month of pay, the days earned (modules/team-acts.mjs)
//   POST /kybernos-db/contract {db, op, id, …}     a contract made into a PDF and prepared for signature, or the letter that ends it (modules/contract-door.mjs)
//   GET  /kybernos-db/pages?db=                     the pages of a published app that are online, for everybody or for the team, each with its recipe and its address
//   POST /kybernos-db/page                          { db, page, recipe } puts a page online for everybody, or replaces it; { db, page, recipe: null } takes it off
//   GET  /kybernos-db/core/<file>.mjs               the pure rules of core/, so the browser runs the very code the agent runs
//   GET  /kybernos-db/layouts?db=                   what the screens of an app show, when it is not the standard screen (screen-layouts.mjs)
//   POST /kybernos-db/layout                        { db, screen, value }: one of them, whole; an empty value is the standard screen again
//   POST /kybernos-db/ticket-chat                   { db, id, op: open | new | ask, lang? }: the DSH session of a ticket, made the first time (modules/ticket-chat.mjs); only `ask` runs Kaby
//   POST /kybernos-db/record-chat {db, object, id, op: open | new | report}  the DSH session of a channel or of a call (modules/record-chat.mjs); only `report` runs Kaby
//   GET  /kybernos-db/site?db=                      what of an app is published, and the state of each record (web/register.mjs)
//   POST /kybernos-db/site-act                      { db, op, ... }: publish, schedule, take off, the name of the site, the files for Kaby
//   GET  /kybernos-db/site-view?db=&path= | &object=&id=&edit=   one page of the site, whole, for a frame without origin
//   POST /kybernos-db/site-visit                    { db, form, answers } | { db, book } | { db, slots, date }: what a visitor of the trial does
//   GET  /kybernos-db/screens/<file>                the page of the ALM and its scripts (screens/), shown in a frame of the Applications page; the same guards as the data
//   GET  /kybernos-db/vendor/maplibre-gl.js|.css    the map library the Map view loads, and only when the person opens that view (vendor/NOTICES.md)
//
// EVERY data route, reads included, needs DSH's signed session (session-guard.mjs): the records are personal data and DSH before 0.2.3 serves plugin routes before its own
// sign-in. The actor of a write is `person`, never read from the request. The core files are public (they are this repository's own open code and hold no data),
// but only the files that sit in core/, by name, and only to a request whose Host is this listener's.
//
// For a PUBLISHED app the page's `write` and `upload` are forwarded to the web app (remote/publisher.mjs) and answer in the very same shape, with the status of the same code; the
// copy on this computer is refreshed before the answer goes back. `file` and every read are served from that copy. The publish routes are mounted only when the host has a
// publisher, and each is the same guarded POST as a write (or GET, for the card's facts): a link that signs the owner in is a POST so that nothing can prefetch it.

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_ATTACHMENT_BYTES, isUlid } from './core/index.mjs'
import { pagePerson, PERSON_HEADER, readPersonHeader } from './page-person.mjs'
import { readProjects } from './modules/project-read.mjs'
import { doorShape } from './remote/facade.mjs'
import { sendUserFile } from './serve-user-file.mjs'
import { sessionSource, writeGuard } from './session-guard.mjs'

export const ROUTE = '/kybernos-db/'
export const CORE_ROUTE = ROUTE + 'core/'
export const SCREENS_ROUTE = ROUTE + 'screens/'
export const BODY_MAX = 64 * 1024
export const UPLOAD_MAX = MAX_ATTACHMENT_BYTES
const CORE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'core')
const SCREENS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'screens')
const VENDOR_DIR = join(dirname(fileURLToPath(import.meta.url)), 'vendor')
const CORE_FILE = /^[a-z]+\.mjs$/

// Hosted instance: also accept the authorities declared to DSH with --trusted-host (published by the core bundle); absent or failing, loopback only.
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs): DSH before 0.2.3 serves plugin routes BEFORE its own sign-in, and a page that rebinds its own name to this machine reaches
// them with its own name as Host. Every route refuses a Host that is not this listener's before its own guard runs. A request with no socket (a test) is not judged.
export const hostOk = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch (e) { return false }
}

const STATUS = {
  'too-big': 413, 'too-large': 413, unknown_db: 404, unknown_object: 404, no_db: 404, which_db: 400, missing: 404, deleted: 409, exists: 409, archived: 409, 'not-archived': 409, published: 409, confirm: 400, forbidden: 403,
  // kept for an approval: understood, not done yet
  waiting: 202, needs_approval: 403, needs_person: 403,
  sqlite_unavailable: 503, db_newer: 503, not_a_db: 503, failed: 500,
  // the web app and the hosting behind Publish
  unreachable: 503, unavailable: 503, refused: 502, space: 502, mismatch: 502, 'hosting-failed': 502, 'rate-limited': 429, budget: 402, sensitive: 409, busy: 409, changed: 409, 'not-published': 409, 'db-exists': 409, registry: 500, 'old-web-app': 409, 'page-fields': 409, 'too-many-pages': 409,
  no_chat: 503,
  'unknown-host': 409, 'host-gone': 409, 'host-unavailable': 503, 'hosts-unreachable': 503,
}
const statusOf = (answer) => (answer.ok === true ? 200 : (STATUS[answer.error] || 400))

const sendJson = (res, status, payload) => {
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(payload))
  } catch (e) { try { res.end() } catch (e2) { /* socket closed */ } }
}
const refuse = (res, status, error) => sendJson(res, status, { ok: false, error })

/** The JSON body of a POST, or null once the answer (413, 400) has been sent. */
const readBody = (req, res, max = BODY_MAX) => new Promise((resolve) => {
  const chunks = []
  let size = 0
  let done = false
  const finish = (v) => { if (done) return; done = true; chunks.length = 0; resolve(v) }
  req.on('data', (d) => {
    if (done) return
    const part = typeof d === 'string' ? Buffer.from(d) : d
    size += part.length
    if (size > max) { refuse(res, 413, 'request body too large'); finish(null); return }
    chunks.push(part)
  })
  req.on('end', () => {
    if (done) return
    const raw = chunks.length === 0 ? '' : Buffer.concat(chunks).toString('utf8')
    try {
      const parsed = raw === '' ? {} : JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) { refuse(res, 400, 'the body is a JSON object'); finish(null); return }
      finish(parsed)
    } catch (e) { refuse(res, 400, 'body is not JSON'); finish(null) }
  })
  req.on('error', () => finish(null))
})
const jsonContent = (req) => { const t = req.headers !== null && req.headers !== undefined && typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase() : ''; return t.indexOf('application/json') === 0 }
/** The raw bytes of an upload, or null once the answer (413, 400) has been sent. Past the cap the rest of the body is read and dropped, so the answer reaches the page. */
const readBytes = (req, res, max) => new Promise((resolve) => {
  const chunks = []
  let size = 0
  let done = false
  const finish = (v) => { if (done) return; done = true; chunks.length = 0; resolve(v) }
  req.on('data', (d) => {
    if (done) return
    const part = typeof d === 'string' ? Buffer.from(d) : d
    size += part.length
    if (size > max) { refuse(res, 413, 'too-big'); finish(null); return }
    chunks.push(part)
  })
  req.on('end', () => { if (!done) finish(Buffer.concat(chunks)) })
  req.on('error', () => finish(null))
})
const queryOf = (req) => { try { return Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams) } catch (e) { return {} } }

/** The db id a publish request names, or the answer that refuses it: nothing but a ULID is ever looked up. */
const dbOf = (input) => (isUlid(input.db) ? { id: input.db } : { err: { ok: false, error: 'unknown_db', message: 'no such database' } })
const through = (publisher, input, fn) => { const t = dbOf(input); return t.err ? t.err : Promise.resolve(fn(t.id)).then(doorShape) }

/**
 * One row per route: the method, and what it does with the parsed query (GET) or body (POST); `run` may answer with a Promise. `publisher` (remote/publisher.mjs) is optional: without
 * it a write is always the local door's and the publish routes do not exist.
 */
export const routeTable = (api, publisher, comments, layouts, tickets, rules, site, contracts, talks, cards, documents, services, knowledge) => ({
  state: { method: 'GET', run: (q) => api.state(q) },
  'alm-live': { method: 'GET', run: (q) => api.almLive(q) },
  recette: { method: 'GET', run: (q) => api.recette(q) },
  records: { method: 'GET', run: (q) => api.records(q) },
  links: { method: 'GET', run: (q) => api.links(q) },
  write: { method: 'POST', run: (b, req) => { const forwarded = publisher ? publisher.forwardWrite(b) : null; return forwarded !== null ? forwarded : api.write(b, { via: 'page', person: pagePerson(req) }) } },
  products: { method: 'GET', run: (q) => api.products(q) },
  slots: { method: 'GET', run: (q) => api.slots(q) },
  stock: { method: 'POST', run: (b, req) => api.stock(b, { via: 'page', person: pagePerson(req) }) },
  team: { method: 'POST', run: (b, req) => api.team(b, { via: 'page', person: pagePerson(req) }) },
  supply: { method: 'POST', run: (b, req) => api.supply(b, { via: 'page', person: pagePerson(req) }) },
  till: { method: 'GET', run: (q) => api.till(q) },
  journal: { method: 'GET', run: (q) => api.journal(q) },
  undo: { method: 'POST', run: (b, req) => api.undo(b, { via: 'page', person: pagePerson(req) }) },
  view: { method: 'POST', run: (b) => api.view(b) },
  app: { method: 'POST', run: (b) => api.app(b) },
  module: { method: 'POST', run: (b) => api.module(b) },
  impact: { method: 'GET', run: (q) => api.impact(q) },
  ...(comments ? {
    comments: { method: 'GET', run: (q) => comments.read(q) },
    comment: { method: 'POST', run: (b, req) => comments.act(b, pagePerson(req)) },
  } : {}),
  ...(layouts ? {
    layouts: { method: 'GET', run: (q) => layouts.read(q) },
    layout: { method: 'POST', run: (b) => layouts.act(b) },
  } : {}),
  ...(rules ? { rules: { method: 'POST', run: (b, req) => rules.tell(b, pagePerson(req)) } } : {}),
  ...(knowledge ? { 'module-knowledge': { method: 'POST', run: (b, req) => knowledge(b, req) } } : {}),
  ...(documents ? { scan: { method: 'POST', run: (b) => documents.scan(b) } } : {}),
  // the e-invoicing platform and the card payments (connect/service.mjs), for an administrator (access/index.mjs)
  ...(services ? { services: { method: 'POST', run: (b, req) => services.run(b, { via: 'page', person: pagePerson(req) }) } } : {}),
  ...(site ? {
    site: { method: 'GET', run: (q) => site.read(q) },
    'site-act': { method: 'POST', run: (b, req) => site.act(b, { via: 'page', person: pagePerson(req) }) },
    'site-visit': { method: 'POST', run: (b, req) => site.visit(b, { via: 'page', person: pagePerson(req) }) },
  } : {}),
  ...(contracts ? { contract: { method: 'POST', run: (b, req) => contracts.act(b, { via: 'page', person: pagePerson(req) }) } } : {}),
  ...(talks ? { 'record-chat': { method: 'POST', run: (b, req) => talks.act(b, pagePerson(req)) } } : {}),
  ...(cards ? {
    cards: { method: 'GET', run: () => cards.read() },
    card: { method: 'POST', run: (b) => cards.act(b) },
  } : {}),
  ...(tickets ? { 'ticket-chat': { method: 'POST', run: (b, req) => tickets.act(b, pagePerson(req)) } } : {}),
  ...(publisher ? {
    'publish-check': { method: 'GET', run: (q) => through(publisher, q, (id) => publisher.check(id)) },
    publish: { method: 'POST', run: (b) => through(publisher, b, (id) => publisher.publish(id, { confirm: b.confirm === true, host: typeof b.host === 'string' ? b.host : undefined })) },
    unpublish: { method: 'POST', run: (b) => through(publisher, b, (id) => publisher.unpublish(id, { forget: b.forget === true, confirm: typeof b.confirm === 'string' ? b.confirm : undefined })) },
    'open-web': { method: 'POST', run: (b) => through(publisher, b, (id) => publisher.openWeb(id)) },
    pages: { method: 'GET', run: (q) => through(publisher, q, (id) => publisher.pages(id)) },
    page: { method: 'POST', run: (b) => through(publisher, b, (id) => publisher.pages(id, typeof b.page === 'string' ? b.page : '', b.recipe !== null && typeof b.recipe === 'object' ? b.recipe : null)) },
    refresh: { method: 'POST', run: (b) => through(publisher, b, (id) => publisher.refresh(id)) },
  } : {}),
})

const handlerFor = (route) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    if (String(req.method || 'GET').toUpperCase() !== route.method) { res.setHeader && res.setHeader('allow', route.method); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    let input = {}
    if (route.method === 'POST') {
      if (!jsonContent(req)) return refuse(res, 415, 'application/json content-type expected')
      input = await readBody(req, res, route.bodyMax)
      if (input === null) return undefined
    } else input = queryOf(req)
    const answer = await route.run(input, req, res)
    if (res.destroyed) return
    return sendJson(res, statusOf(answer), answer)
  } catch (e) {
    console.log('[kybernos-db] route failed: ' + String((e && e.message) || e).slice(0, 200))
    return refuse(res, 500, 'failed')
  }
}

// Static shell only. The data endpoint separately authenticates the person on every read.
export function projectViewRoutes (enabled) {
  const core = ['rules', 'types', 'text', 'dates', 'project-summary'].map(name => [`/project-core/${name}.mjs`, `core/${name}.mjs`, 'text/javascript'])
  return [['/projects', 'project-view.html', 'text/html'], ['/project-view.css', 'project-view.css', 'text/css'], ['/project-view.mjs', 'project-view.mjs', 'text/javascript'], ...core].map(([path, file, type]) => ({
    kind: 'exact', path,
    handler (req, res) {
      if (!enabled() || !hostOk(req)) return refuse(res, 403, 'forbidden')
      if (req.method !== 'GET') return refuse(res, 405, 'method not allowed')
      const denied = writeGuard(req)
      if (denied) return refuse(res, denied.status, 'forbidden')
      let bytes
      try { bytes = readFileSync(new URL('./' + file, import.meta.url)) } catch { return refuse(res, 503, 'unavailable') }
      res.writeHead(200, {
        'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
        'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      })
      res.end(bytes)
    },
  }))
}

// Opt-in only. A trusted host must bind this handler to one database and supply
// its current application grants. A workspace role is not a database profile.
// Neither the machine account nor a browser parameter establishes ownership.
export const projectReadHandler = ({ service, api, db, lookupGrant, changes = {} }) => handlerFor({
  method: 'GET',
  async run (query, req) {
    const denied = { ok: false, error: 'forbidden' }
    if (Object.keys(query).length || !isUlid(db) || typeof lookupGrant !== 'function') return denied
    try {
      const id = readPersonHeader(req.headers[PERSON_HEADER], sessionSource.secret(), sessionSource.now())
      if (!id) return denied
      const grant = await lookupGrant({ db, id })
      if (grant?.db !== db || grant.id !== id || grant.status !== 'active') return denied
      const { kind, role } = grant
      const result = readProjects({ service, api, db, actor: { id, kind, role } })
      if (!result.ok || result.published) return result
      const assignments = changes.assignment?.options(id)
      const views = changes.views?.capabilities(id)
      const preferences = changes.preferences?.capabilities({ id, kind, role }, result, views?.savedViews)
      const activity = changes.activity?.capabilities({ id, kind, role })
      const discussion = changes.discussion?.capabilities({ id, kind, role })
      return { ...result, ...(assignments ? { assignments } : {}), ...changes.edit?.capabilities(id), ...views, ...preferences, ...activity, ...discussion }
    } catch { return denied }
  },
})

export const projectChangeHandler = (key, door, enabled) => handlerFor({
  method: 'POST',
  async run (input, req, res) {
    const actor = readPersonHeader(req.headers[PERSON_HEADER], sessionSource.secret(), sessionSource.now())
    if (!actor || !enabled() || req.url !== ROUTE + 'project-' + key || !req.headers.origin) return { ok: false, error: 'forbidden' }
    if (req.headers['content-type'].split(';')[0].trim().toLowerCase() !== 'application/json') return { ok: false, error: 'invalid' }
    const exact = (...keys) => Object.keys(input).length === keys.length + 1 && keys.every(k => Object.hasOwn(input, k))
    const { action, field, id, person, token, confirm, object, op, values } = input
    if (key === 'activity') return action === 'read' && exact('object', 'id') ? door.read(actor, object, id) : { ok: false, error: 'invalid' }
    if (key === 'discussion') {
      if ((action === 'read' && exact('object', 'id')) || (action === 'post' && exact('object', 'id', 'audience', 'text', 'nonce'))) return door.exchange(actor, input)
      return { ok: false, error: 'invalid' }
    }
    if (key === 'preferences') {
      if ((action === 'favorite' && exact('id', 'value', 'revision')) || (action === 'start' && exact('value', 'revision'))) return door.change(actor, input)
      return { ok: false, error: 'invalid' }
    }
    if (key === 'views' && action === 'open' && exact('id')) return door.open({ actor, id })
    if (key === 'views' && action === 'manage') {
      const named = op === 'rename' || op === 'duplicate'
      if (!(named || op === 'pin' || op === 'unpin') || !exact('id', 'revision', 'op', ...(named ? ['name'] : []))) return { ok: false, error: 'invalid' }
      return door.manage({ actor, id, op, revision: input.revision, name: input.name })
    }
    if (key === 'views' && action === 'preview' && exact('text')) {
      const controller = new AbortController()
      const stop = () => controller.abort()
      if (res.destroyed) return { ok: false, error: 'aborted' }
      res.once('close', stop)
      try { return await door.preview({ actor, text: input.text, signal: controller.signal }) }
      finally { res.off('close', stop) }
    }
    if (action === 'preview' && key === 'assignment' && exact('field', 'id', 'person')) return door.preview({ actor, field, id, person })
    if (action === 'preview' && key === 'edit') {
      if (op === 'create' && exact('object', 'op', 'values')) return door.preview({ actor, object, op, values })
      if (op === 'update' && exact('object', 'op', 'id', 'values')) return door.preview({ actor, object, op, id, values })
    }
    if (action === 'confirm' && exact('token', 'confirm')) return door.confirm({ actor, token, confirm })
    if (action === 'cancel' && exact('token')) return door.cancel({ actor, token })
    return { ok: false, error: 'invalid' }
  },
})

/** `POST /kybernos-db/upload`: one file, as raw bytes, behind the same guards as a write. For a published app it goes to the web app (`publisher`), which answers with the value to write. */
export const uploadHandler = (api, publisher) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    if (String(req.method || 'GET').toUpperCase() !== 'POST') { res.setHeader && res.setHeader('allow', 'POST'); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    const kind = req.headers !== null && req.headers !== undefined && typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase().split(';')[0].trim() : ''
    if (kind !== 'application/octet-stream') return refuse(res, 415, 'application/octet-stream content-type expected')
    const length = Number(req.headers['content-length'])
    if (Number.isFinite(length) && length > UPLOAD_MAX) return refuse(res, 413, 'too-big')
    const bytes = await readBytes(req, res, UPLOAD_MAX)
    if (bytes === null) return undefined
    const q = queryOf(req)
    const args = { db: q.db, object: q.object, field: q.field, name: q.name, type: q.type === undefined || q.type === '' ? 'application/octet-stream' : q.type, bytes }
    const forwarded = publisher ? publisher.forwardUpload(args) : null
    const answer = forwarded !== null ? await forwarded : api.upload(args)
    return sendJson(res, statusOf(answer), answer)
  } catch (e) {
    console.log('[kybernos-db] upload failed: ' + String((e && e.message) || e).slice(0, 200))
    return refuse(res, 500, 'failed')
  }
}

/**
 * `GET /kybernos-db/file`: a file a row holds, if the row says so (a hash alone opens nothing). A person's file is never shown as a document in DSH's origin
 * (DL-04, serve-user-file.mjs): its type comes from its first bytes and never from what was said at upload, a picture is shown in place and everything else (a PDF, an SVG,
 * a page) is a download, always with `nosniff` and a closed content-security-policy. The name a download is saved under is the page's (the link's `download`).
 */
export const fileHandler = (api) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    if (String(req.method || 'GET').toUpperCase() !== 'GET') { res.setHeader && res.setHeader('allow', 'GET'); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    const answer = api.file(queryOf(req))
    if (answer.ok !== true) return sendJson(res, statusOf(answer), answer)
    return sendUserFile(res, Buffer.from(answer.bytes))
  } catch (e) {
    console.log('[kybernos-db] file failed: ' + String((e && e.message) || e).slice(0, 200))
    return refuse(res, 500, 'failed')
  }
}

/** The core files the browser may import: the `.mjs` files that sit in core/, read when asked (so an edit shows at once in a test). */
export const coreFiles = (dir = CORE_DIR) => { try { return readdirSync(dir).filter((f) => CORE_FILE.test(f)).sort() } catch (e) { return [] } }

/** Serves `/kybernos-db/core/<file>.mjs`: a GET of a file that is in core/, nothing else. */
export const coreHandler = (dir = CORE_DIR) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    const method = String(req.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') { res.setHeader && res.setHeader('allow', 'GET, HEAD'); return refuse(res, 405, 'method not allowed') }
    let name = ''
    try { name = new URL(req.url, 'http://127.0.0.1').pathname.slice(CORE_ROUTE.length) } catch (e) { name = '' }
    if (!CORE_FILE.test(name) || coreFiles(dir).indexOf(name) < 0) return refuse(res, 404, 'not found')
    const text = readFileSync(join(dir, name), 'utf8')
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' })
    return res.end(method === 'HEAD' ? undefined : text)
  } catch (e) {
    return refuse(res, 500, 'failed')
  }
}

/** The map library, its stylesheet and pdf.js: the files of vendor/ the page asks for, by route name. Nothing else of that folder is served. */
export const VENDOR_ROUTES = {
  'vendor/maplibre-gl.js': ['maplibre-gl.js', 'text/javascript; charset=utf-8'],
  'vendor/maplibre-gl.css': ['maplibre-gl.css', 'text/css; charset=utf-8'],
  // the owner's side of the e-signature (esign/page/owner.mjs) shows the document where the signers' places are put
  'vendor/pdf.min.mjs': ['pdf.min.mjs', 'text/javascript; charset=utf-8'],
  'vendor/pdf.worker.min.mjs': ['pdf.worker.min.mjs', 'text/javascript; charset=utf-8'],
  // the drawings in three dimensions of Manufacturing (screens/view3d.js)
  'vendor/three-kit.min.mjs': ['three-kit.min.mjs', 'text/javascript; charset=utf-8'],
}
/**
 * Serves one file of vendor/ (GET and HEAD). It carries the same guards as the data routes (this listener's Host, DSH's signed session: the page's own <script> and <link> send
 * the cookie), so that no route of this bundle answers without the person. The files are public code that never change between releases (the page names the version in the
 * query), so the browser may keep them for a day.
 */
export const vendorHandler = (file, type, dir = VENDOR_DIR) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    const method = String(req.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') { res.setHeader && res.setHeader('allow', 'GET, HEAD'); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    const bytes = readFileSync(join(dir, file))
    res.writeHead(200, { 'content-type': type, 'cache-control': 'private, max-age=86400', 'content-length': String(bytes.length), 'x-content-type-options': 'nosniff' })
    return res.end(method === 'HEAD' ? undefined : bytes)
  } catch (e) {
    return refuse(res, 404, 'not found')
  }
}

/** The rights of the people and agents of this Kybernos (access/): read by whoever is there, an administrator getting them whole, and written by an administrator. */
export function mountRightsRoutes (webServer, access) {
  return [
    ['rights', { method: 'GET', run: (q, req) => access.view(req) }],
    ['rights-log', { method: 'GET', run: (q, req) => access.history(req, q) }],
    ['rights-save', { method: 'POST', bodyMax: 2 * 1024 * 1024, run: (b, req) => access.save(req, b) }],
  ].map(([name, route]) => webServer.register({ kind: 'exact', path: ROUTE + name, handler: handlerFor(route) })).filter((off) => typeof off === 'function')
}

/**
 * `GET /kybernos-db/site-view`: a page a person or Kaby wrote, scripts included, so it is served without an origin (`sandbox`): it has no cookie and calls nothing here, and its forms go nowhere (`form-action`). It only speaks to the
 * frame around it, which must be one of ours. Pictures of the web may load; nothing else does.
 */
const SITE_CSP = "sandbox allow-scripts allow-forms; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
export const siteHandler = (site) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    if (String(req.method || 'GET').toUpperCase() !== 'GET') { res.setHeader && res.setHeader('allow', 'GET'); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    const answer = site.view(queryOf(req))
    if (answer.ok !== true) return sendJson(res, statusOf(answer), answer)
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': SITE_CSP })
    return res.end(answer.html)
  } catch (e) {
    console.log('[kybernos-db] site page failed: ' + String((e && e.message) || e).slice(0, 200))
    return refuse(res, 500, 'failed')
  }
}

/** The files of screens/, by name: nothing else of that folder is served. */
export const SCREEN_FILES = {
  '': ['index.html', 'text/html; charset=utf-8'],
  ...Object.fromEntries(['icons', 'texts', 'model', 'display', 'app', 'search', 'board', 'comment', 'kaby', 'samples', 'rights', 'activity', 'knowledge', 'helpdesk', 'helpdesk-smart', 'creative', 'creative-tools', 'creative-image', 'creative-sound', 'creative-video', 'memory', 'smart', 'dash', 'commerce', 'ideas', 'estate', 'work', 'planning', 'team', 'projects', 'hours', 'leave', 'payroll', 'qr', 'contracts', 'recruiting', 'fleet', 'resources', 'events', 'courses', 'talks', 'publish', 'supply', 'goods', 'making', 'view3d', 'plant', 'care', 'till', 'money', 'money-invoice', 'money-services', 'money-expense', 'money-bank', 'money-books', 'rules', 'skills', 'skills-team', 'skills-kaby', 'approvals', 'agents', 'agents-pages', 'agents-trial', 'kit', 'apps', 'apps-pages', 'spaces', 'spaces-pages', 'made', 'made-pages', 'provs', 'provs-pages', 'notes', 'notes-editor', 'notes-graph', 'notes-board', 'notes-scene'].map((n) => [n + '.js', [n + '.js', 'text/javascript; charset=utf-8']])),
  'screens.css': ['screens.css', 'text/css; charset=utf-8'],
  'smart.css': ['smart.css', 'text/css; charset=utf-8'],
  'planning.css': ['planning.css', 'text/css; charset=utf-8'],
  'team.css': ['team.css', 'text/css; charset=utf-8'],
  'publish.css': ['publish.css', 'text/css; charset=utf-8'],
  'creative.css': ['creative.css', 'text/css; charset=utf-8'],
  'supply.css': ['supply.css', 'text/css; charset=utf-8'],
  'money.css': ['money.css', 'text/css; charset=utf-8'],
  'rights.html': ['rights.html', 'text/html; charset=utf-8'],
  'rights.css': ['rights.css', 'text/css; charset=utf-8'],
  'memory.html': ['memory.html', 'text/html; charset=utf-8'],
  'memory.css': ['memory.css', 'text/css; charset=utf-8'],
  'skills.html': ['skills.html', 'text/html; charset=utf-8'],
  'skills.css': ['skills.css', 'text/css; charset=utf-8'],
  'approvals.html': ['approvals.html', 'text/html; charset=utf-8'],
  'approvals.css': ['approvals.css', 'text/css; charset=utf-8'],
  'agents.html': ['agents.html', 'text/html; charset=utf-8'],
  'agents.css': ['agents.css', 'text/css; charset=utf-8'],
  'agent-bubble.js': ['agent-bubble.js', 'text/javascript; charset=utf-8'],
  'agent-bubble-demo.html': ['agent-bubble-demo.html', 'text/html; charset=utf-8'],
  'agent-bubble-demo.css': ['agent-bubble-demo.css', 'text/css; charset=utf-8'],
  'agent-bubble-demo.js': ['agent-bubble-demo.js', 'text/javascript; charset=utf-8'],
  'apps.html': ['apps.html', 'text/html; charset=utf-8'],
  'spaces.html': ['spaces.html', 'text/html; charset=utf-8'],
  'vault.html': ['vault.html', 'text/html; charset=utf-8'],
  'vault.css': ['vault.css', 'text/css; charset=utf-8'],
  ...Object.fromEntries(['vault', 'vault-items', 'vault-forms', 'vault-security', 'vault-start'].map(n => [n + '.js', [n + '.js', 'text/javascript; charset=utf-8']])),
  'computers.html': ['computers.html', 'text/html; charset=utf-8'],
  'computers-devices.js': ['computers-devices.js', 'text/javascript; charset=utf-8'],
  'computers-jobs.js': ['computers-jobs.js', 'text/javascript; charset=utf-8'],
  'computers-provision.js': ['computers-provision.js', 'text/javascript; charset=utf-8'],
  'computers-access.js': ['computers-access.js', 'text/javascript; charset=utf-8'],
  'computers-maintenance.js': ['computers-maintenance.js', 'text/javascript; charset=utf-8'],
  'computers-private.js': ['computers-private.js', 'text/javascript; charset=utf-8'],
  'computers-gpu.js': ['computers-gpu.js', 'text/javascript; charset=utf-8'],
  'computers-spending.js': ['computers-spending.js', 'text/javascript; charset=utf-8'],
  'computers.js': ['computers.js', 'text/javascript; charset=utf-8'],
  'computers.css': ['computers.css', 'text/css; charset=utf-8'],
  'made.html': ['made.html', 'text/html; charset=utf-8'],
  'models.html': ['models.html', 'text/html; charset=utf-8'],
  'kit.css': ['kit.css', 'text/css; charset=utf-8'],
  'notes.html': ['notes.html', 'text/html; charset=utf-8'],
  'notes.css': ['notes.css', 'text/css; charset=utf-8'],
}
// (a recording is read from this server, then played from memory: `blob:` lets no other address in)
const SCREEN_CSP = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
/** The app that shows a map also reads its tiles from OpenFreeMap, and MapLibre draws them in a worker it makes itself. No other app gets this. */
const MAP_CSP = SCREEN_CSP.replace("worker-src 'self'", "worker-src 'self' blob:").replace("connect-src 'self'", "connect-src 'self' https://tiles.openfreemap.org").replace("img-src 'self' data:", "img-src 'self' data: blob:")
/** The textures of a 3D file are read from the file itself, which the page holds in memory. */
const MODEL_CSP = SCREEN_CSP.replace("connect-src 'self'", "connect-src 'self' blob:").replace("img-src 'self' data:", "img-src 'self' data: blob:")
const APP_CSP = new Map([['properties', MAP_CSP], ['manufacturing', MODEL_CSP]])
const cspOf = (url) => APP_CSP.get(new URL(url, 'http://127.0.0.1').searchParams.get('app')) ?? SCREEN_CSP
/** Serves the page of the ALM: a GET with the person's session, shown only in a frame of this same origin. It may read this server and nothing else. */
export const screensHandler = (dir = SCREENS_DIR) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    const method = String(req.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') { res.setHeader && res.setHeader('allow', 'GET, HEAD'); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    let name = null
    try { const path = new URL(req.url, 'http://127.0.0.1').pathname; name = path.startsWith(SCREENS_ROUTE) ? path.slice(SCREENS_ROUTE.length) : null } catch (e) { name = null }
    if (name === null || !Object.hasOwn(SCREEN_FILES, name)) return refuse(res, 404, 'not found')
    const [file, type] = SCREEN_FILES[name]
    const bytes = readFileSync(join(dir, file))
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', 'content-length': String(bytes.length), 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'content-security-policy': cspOf(req.url) })
    return res.end(method === 'HEAD' ? undefined : bytes)
  } catch (e) {
    return refuse(res, 500, 'failed')
  }
}

/** Mounts the routes on the web server service; answers what `register` gave back so the caller can take them off again. `publisher` is optional (see routeTable). */
export function mountRoutes (webServer, api, publisher, comments, layouts, tickets, rules, site, contracts, talks, cards, documents, services, knowledge) {
  const off = []
  for (const [name, route] of Object.entries(routeTable(api, publisher, comments, layouts, tickets, rules, site, contracts, talks, cards, documents, services, knowledge))) {
    const retrait = webServer.register({ kind: 'exact', path: ROUTE + name, handler: handlerFor(route) })
    if (typeof retrait === 'function') off.push(retrait)
  }
  for (const [name, handler] of [['upload', uploadHandler(api, publisher)], ['file', fileHandler(api)], ...(site ? [['site-view', siteHandler(site)]] : [])]) {
    const retrait = webServer.register({ kind: 'exact', path: ROUTE + name, handler })
    if (typeof retrait === 'function') off.push(retrait)
  }
  const retrait = webServer.register({ kind: 'prefix', path: CORE_ROUTE.slice(0, -1), handler: coreHandler() })
  if (typeof retrait === 'function') off.push(retrait)
  const screens = webServer.register({ kind: 'prefix', path: SCREENS_ROUTE.slice(0, -1), handler: screensHandler() })
  if (typeof screens === 'function') off.push(screens)
  for (const [name, [file, type]] of Object.entries(VENDOR_ROUTES)) {
    const gone = webServer.register({ kind: 'exact', path: ROUTE + name, handler: vendorHandler(file, type) })
    if (typeof gone === 'function') off.push(gone)
  }
  return off
}
