// kybernos-db — live links, the running part: every link reads the other app on its own clock through a connector, writes what changed into its table, and calls the other app
// back when a rule of `back` is met here. No model runs: Kaby set the link up once (the `live-link` skill), the host does the rest.
//
// The links live in `<DSH home>/kybernos/kybernos-db/live-links.json` (mode 0600, written whole or not at all). They hold no secret: the connection is the connector's (Composio).
// The connector is reached through `call(tool, args)` → `{ ok, data, error }`, the seam the Composio bundle publishes (`Symbol.for('kybernos.connectorCall')`); without it a link
// waits and says why. Rows are written by `link:<id>`, so a call back never answers a change the link made itself.

import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathsOf } from '../modules/host.mjs'
import { LINK_ID, ROWS_PER_READ, changed, checkLink, fill, listOf, rowOf } from './links-core.mjs'

export const LINKS_FILE = 'live-links.json'
export const CONNECTOR_SEAM = Symbol.for('kybernos.connectorCall')
const EVENTS_KEPT = 30
const BACKOFF_MAX_S = 3600
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (error, detail) => ({ ok: false, error, detail })
const newId = () => { const a = 'abcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; for (const b of randomBytes(20)) s += a[b % 36]; return 'ln_' + s }
const short = (e) => String((e && (e.message || e.error)) || e || 'error').slice(0, 160)

/** The connector seam, when a bundle published it. */
export const seamCall = () => { try { const f = globalThis[CONNECTOR_SEAM]; return typeof f === 'function' ? f : null } catch (e) { return null } }

/** What the page and Kaby may see of a link (everything: it holds no secret), with its state. */
export const publicLink = (l) => ({
  id: l.id, db: l.db, object: l.object, app: l.app, label: l.label, read: l.read, key: l.key, map: l.map, defaults: l.defaults || {}, every: l.every, back: l.back,
  paused: l.paused === true, createdAt: l.createdAt, lastRunAt: l.lastRunAt || null, lastOk: l.lastOk === true, lastError: l.lastError || null, failures: l.failures || 0,
  events: (l.events || []).slice(-EVENTS_KEPT).reverse(),
})

/** `{ service, call?, now?, log? }`: `call` defaults to the seam, looked up at each read (the Composio bundle may start after this one). */
export function makeLinks ({ service, call = null, now = Date.now, log = () => {} }) {
  const file = () => join(pathsOf(service.dir).root, LINKS_FILE)
  const read = () => { try { const d = JSON.parse(readFileSync(file(), 'utf8')); return plain(d) && Array.isArray(d.links) ? d.links.filter((l) => plain(l) && LINK_ID.test(l.id)) : [] } catch (e) { return [] } }
  const write = (links) => {
    const f = file()
    mkdirSync(dirname(f), { recursive: true, mode: 0o700 })
    const tmp = f + '.' + process.pid + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, links }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, f)
  }
  const change = (id, fn) => { const all = read(); const l = all.find((x) => x.id === id); if (l === undefined) return null; fn(l); write(all); return l }
  const note = (l, event) => { l.events = (l.events || []).concat([{ at: new Date(now()).toISOString(), ...event }]).slice(-EVENTS_KEPT) }
  const connector = () => call || seamCall()
  const running = new Set()
  const inFlight = new Set()

  const tableOf = (dbId, objectKey) => {
    const r = service.byId(dbId)
    if (!r.ok) return { err: fail(r.code || 'missing', r.message || 'no such database') }
    if (r.db.published === true) return { err: fail('published', 'a published app is fed by its own server, not by a link on this computer') }
    const obj = r.db.objects().find((o) => o.key === objectKey)
    if (obj === undefined) return { err: fail('missing', 'no such table: ' + objectKey) }
    return { db: r.db, obj }
  }

  const lastSeq = (db, object) => { let seq = 0; let page = db.journal({ after: 0, object, limit: 10000 }); while (page.length > 0) { seq = page[page.length - 1].seq; page = db.journal({ after: seq, object, limit: 10000 }) } return seq }

  /** Reads the other app once. Answers `{ ok, rows }` (the raw rows, at most ROWS_PER_READ) or a failure. */
  const readOther = async (link) => {
    const c = connector()
    if (c === null) return fail('no_connector', 'the connectors (Composio) are not available on this computer')
    let r
    try { r = await c(link.read.tool, link.read.args) } catch (e) { return fail('call_failed', short(e)) }
    if (!plain(r) || r.ok !== true) return fail('call_failed', plain(r) ? short(r.error || 'the app refused') : 'no answer')
    const rows = listOf(r.data, link.read.list)
    if (rows === null) return fail('no_list', link.read.list ? 'no list at ' + link.read.list : 'the answer holds no single list: give read.list')
    return { ok: true, rows: rows.slice(0, ROWS_PER_READ), total: rows.length }
  }

  const links = {
    list (filter = {}) { return { ok: true, links: read().filter((l) => (!filter.db || l.db === filter.db)).map(publicLink), connector: connector() !== null } },

    /** Checks a link and reads the other app once, writing nothing: what the first rows would look like. */
    async test (body) {
      const a = plain(body) ? body : {}
      const t = tableOf(a.db, a.object)
      if (t.err) return t.err
      const c = checkLink(a, t.obj)
      if (!c.ok) return fail('invalid', c.error)
      const got = await readOther(c.link)
      if (!got.ok) return got
      const preview = got.rows.slice(0, 5).map((item) => rowOf(item, c.link, t.obj))
      const noKey = got.rows.filter((item) => rowOf(item, c.link, t.obj).key === null).length
      return { ok: true, count: got.rows.length, total: got.total, noKey, preview: preview.map((p) => p.values), sample: got.rows[0] === undefined ? null : JSON.stringify(got.rows[0]).slice(0, 1500) }
    },

    /** Saves a new link (no id) or changes one; the first read happens at the next tick. */
    save (body) {
      const a = plain(body) ? body : {}
      const t = tableOf(a.db, a.object)
      if (t.err) return t.err
      const c = checkLink(a, t.obj)
      if (!c.ok) return fail('invalid', c.error)
      const all = read()
      if (a.id !== undefined) {
        const l = all.find((x) => x.id === a.id)
        if (l === undefined) return fail('missing', 'no such link')
        Object.assign(l, c.link, { db: a.db, object: a.object, nextAt: 0, failures: 0 })
        note(l, { ok: true, kind: 'changed' })
        write(all)
        return { ok: true, link: publicLink(l) }
      }
      if (all.some((x) => x.db === a.db && x.object === a.object && x.app === c.link.app && x.read.tool === c.link.read.tool)) return fail('exists', 'this table already reads this tool: change that link instead')
      const l = { id: newId(), db: a.db, object: a.object, ...c.link, paused: false, createdAt: new Date(now()).toISOString(), nextAt: 0, failures: 0, lastSeq: lastSeq(t.db, a.object), events: [] }
      note(l, { ok: true, kind: 'created' })
      all.push(l)
      write(all)
      return { ok: true, link: publicLink(l) }
    },

    remove (body) {
      const id = plain(body) ? body.id : ''
      const all = read()
      if (!all.some((x) => x.id === id)) return fail('missing', 'no such link')
      write(all.filter((x) => x.id !== id))
      return { ok: true }
    },

    pause (body) {
      const a = plain(body) ? body : {}
      const l = change(a.id, (x) => { x.paused = a.paused === true; if (!x.paused) { x.nextAt = 0; x.failures = 0 } })
      return l === null ? fail('missing', 'no such link') : { ok: true, link: publicLink(l) }
    },

    /** Reads now, whatever the clock says. */
    async runNow (body) {
      const l = read().find((x) => x.id === (plain(body) ? body.id : ''))
      if (l === undefined) return fail('missing', 'no such link')
      return links.run(l)
    },

    /** One read: writes the new rows and the changed ones. */
    async run (link) {
      if (running.has(link.id)) return { ok: true, busy: true }
      running.add(link.id)
      try {
        const t = tableOf(link.db, link.object)
        const got = t.err ? t.err : await readOther(link)
        if (!got.ok) {
          change(link.id, (x) => {
            x.failures = (x.failures || 0) + 1
            x.lastRunAt = new Date(now()).toISOString(); x.lastOk = false; x.lastError = got.detail || got.error
            x.nextAt = now() + Math.min(x.every * 2 ** Math.min(x.failures, 8), BACKOFF_MAX_S) * 1000
            const prev = (x.events || [])[x.events.length - 1]
            if (!prev || prev.ok !== false || prev.error !== x.lastError) note(x, { ok: false, kind: 'read', error: x.lastError })
          })
          return got
        }
        const by = 'link:' + link.id
        const known = new Map()
        for (const r of t.db.list(link.object)) { const k = r.values[link.key.to]; if (k !== undefined && k !== null) known.set(String(k), r) }
        let created = 0; let updated = 0; let refused = 0; let firstError = ''
        for (const item of got.rows) {
          const { key, values } = rowOf(item, link, t.obj)
          if (key === null) continue
          const cur = known.get(String(key))
          if (cur === undefined) {
            const w = t.db.create(link.object, { ...(plain(link.defaults) ? link.defaults : {}), ...values }, by)
            if (w.ok) { created += 1; known.set(String(key), w.record) } else { refused += 1; firstError = firstError || w.message || w.code }
          } else {
            const diff = changed(values, cur.values)
            if (Object.keys(diff).length === 0) continue
            const w = t.db.update(link.object, cur.id, diff, by)
            if (w.ok) updated += 1; else { refused += 1; firstError = firstError || w.message || w.code }
          }
        }
        change(link.id, (x) => {
          x.failures = 0; x.lastRunAt = new Date(now()).toISOString(); x.lastOk = refused === 0; x.lastError = refused === 0 ? null : String(firstError).slice(0, 160)
          x.nextAt = now() + x.every * 1000
          if (created + updated + refused > 0 || (x.events || []).length === 0 || x.events[x.events.length - 1].ok === false) note(x, { ok: refused === 0, kind: 'read', created, updated, refused, ...(refused ? { error: x.lastError } : {}) })
        })
        return { ok: true, read: got.rows.length, created, updated, refused }
      } finally { running.delete(link.id) }
    },

    /** Calls the other app back for each change here that meets a rule of `back`. */
    async callBack (link, db, op, rule) {
      const rec = db.get(link.object, op.record)
      if (rec === null) return null
      const args = fill(rule.args, rec.values)
      const c = connector()
      let ok = false; let detail = ''
      if (c === null) detail = 'the connectors are not available'
      else {
        try { const r = await c(rule.tool, args); ok = plain(r) && r.ok === true; detail = ok ? 'ok' : short(plain(r) ? r.error : 'no answer') } catch (e) { detail = short(e) }
      }
      const keyVal = rec.values[link.key.to]
      change(link.id, (x) => note(x, { ok, kind: 'back', tool: rule.tool, field: rule.field, to: rule.to, key: keyVal === undefined ? null : keyVal, detail }))
      if (!ok) log('link ' + link.id + ' call back failed: ' + detail)
      return { ok, detail }
    },

    /** Starts the reads that are due and the call backs the journal asks for. Answers the promises started (a test awaits them). */
    tick () {
      const started = []
      const t0 = now()
      for (const link of read()) {
        if (link.paused === true) continue
        if (!(link.nextAt > t0) && !running.has(link.id)) started.push(links.run(link).catch((e) => log('link ' + link.id + ' failed: ' + short(e))))
        if (!Array.isArray(link.back) || link.back.length === 0) continue
        const r = service.byId(link.db)
        if (!r.ok || r.db.published === true) continue
        let ops = []
        try { ops = r.db.journal({ after: Number.isInteger(link.lastSeq) ? link.lastSeq : 0, object: link.object, limit: 500 }) } catch (e) { continue }
        if (ops.length === 0) continue
        change(link.id, (x) => { x.lastSeq = ops[ops.length - 1].seq })
        for (const op of ops) {
          if ((op.kind !== 'update' && op.kind !== 'create') || !plain(op.set) || String(op.by).startsWith('link:')) continue
          for (const rule of link.back) {
            if (op.set[rule.field] !== rule.to || (plain(op.prev) && op.prev[rule.field] === rule.to)) continue
            const k = link.id + ':' + op.record + ':' + op.seq + ':' + rule.field
            if (inFlight.has(k)) continue
            inFlight.add(k)
            started.push(links.callBack(link, r.db, op, rule).finally(() => inFlight.delete(k)))
          }
        }
      }
      return started
    },
  }
  return links
}
