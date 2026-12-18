// The kept widgets on the person's phone. This computer seals what the widgets show and leaves it with the account's server (`kybernos.snapshots`, the seam of
// kybernos-cloud), which cannot open it: the key is made here and goes to the phone by a code the person scans or types, never by the server.
import { createCipheriv, randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { encodeQr, toSvg } from './qr.mjs'
import { hostOK, readBody } from './record-host.mjs'
import { writeGuard } from './session-guard.mjs'

export const ROUTE = '/kybernos-adaptive-ui/phone'
const KIND = 'kybernos-snapshot' // the envelope the server knows; its content is ours
export const AAD = KIND + '/1'
const ID = /^[a-z2-7]{16}$/
const KEY = /^[A-Za-z0-9_-]{43}$/
export const EVERY = 5 * 60e3
export const AT_MOST = 60 * 60e3 // unchanged figures are sent again after this, so that the phone says when they were last read
const b64 = (b) => b.toString('base64url')

/**
 * `kdf` is what the server asks of an envelope. The key is 32 random bytes, not a password, so nothing is derived: the salt is random and says nothing.
 * A new iv every time: the same key seals many times.
 */
export function seal (key, text) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), iv)
  c.setAAD(Buffer.from(AAD))
  const data = Buffer.concat([c.update(text, 'utf8'), c.final(), c.getAuthTag()])
  return JSON.stringify({ kind: KIND, version: 1, sealed: true, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: b64(randomBytes(16)) }, cipher: { name: 'AES-GCM', iv: b64(iv) }, data: b64(data) })
}

/** What the phone gets: the faces and nothing the screen does not show. A widget that could not be read keeps its name and says so. */
export const forPhone = (widgets) => ({ v: 1, widgets: widgets.slice(0, 24).map(({ id, title, size, at, status, examples, incomplete, face }) => ({ id, title, size, at, status, ...(face && { face, examples, incomplete }) })) })

/** `dir` holds one private file: the link, its key and the day it was made. Without it nothing is read, sent or kept. */
export function openPhone ({ dir, widgets, seam = () => globalThis[Symbol.for('kybernos.snapshots')], now = Date.now }) {
  const file = join(dir, 'phone.json')
  let state = null
  try {
    const s = JSON.parse(readFileSync(file, 'utf8'))
    if (ID.test(s?.id) && KEY.test(s.key) && typeof s.host === 'string') state = s
  } catch (e) { /* no phone */ }
  let last = { words: null, at: 0 }
  let error = null
  let busy = Promise.resolve()
  const keep = (s) => {
    state = s
    if (s === null) return rmSync(file, { force: true })
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const part = file + '.' + process.pid
    writeFileSync(part, JSON.stringify(s), { mode: 0o600 })
    chmodSync(part, 0o600)
    renameSync(part, file)
  }
  const put = (id, key, what) => {
    const door = seam()
    if (door?.version !== 1) return { ok: false, error: 'not_connected' }
    return door.put({ ...(id && { id }), sealed: true, doc: 'dashboard', text: seal(key, JSON.stringify(what)) })
  }
  const one = (work) => { const p = busy.then(work, work); busy = p.catch(() => {}); return p }
  const say = () => (state === null ? { on: false } : { on: true, code: `kybernos://widgets/${state.host}/${state.id}/${state.key}`, since: state.since, sent: last.at || null, error })

  return {
    state: say,
    /** A new link and a new key each time: a code shown before stops working. */
    connect: () => one(async () => {
      const key = b64(randomBytes(32))
      const what = forPhone(widgets())
      const r = await put(null, key, what)
      if (r.ok !== true) return { ok: false, error: r.error }
      let host
      try { host = new URL(r.url).host } catch (e) { return { ok: false, error: 'invalid_response' } }
      const old = state?.id
      keep({ v: 1, id: r.id, host, key, since: now() })
      if (old) await seam()?.remove(old)
      error = null
      last = { words: words(what), at: now() }
      return { ok: true, ...say() }
    }),
    /** The copy on the server goes first: if it cannot be taken down, the person is told and the phone stays connected. */
    disconnect: () => one(async () => {
      if (state === null) return { ok: true, on: false }
      const r = await (seam()?.remove(state.id) ?? { ok: false, error: 'not_connected' })
      if (r.ok !== true && r.error !== 'not_found') return { ok: false, error: r.error }
      keep(null)
      error = null
      last = { words: null, at: 0 }
      return { ok: true, on: false }
    }),
    /** Sends when what the widgets show changed, or an hour after the last time. */
    tick: () => one(async () => {
      if (state === null) return false
      const what = forPhone(widgets())
      if (words(what) === last.words && now() - last.at < AT_MOST) return false
      const r = await put(state.id, state.key, what)
      error = r.ok === true ? null : r.error
      if (r.ok !== true) return false
      last = { words: words(what), at: now() }
      return true
    })
  }
}
/** Two readings that show the same thing are the same, whatever the hour. */
const words = (what) => JSON.stringify(what.widgets.map(({ at, ...w }) => w))

/** Off until the phone app that reads the code is out: `phone: true` in the module's settings, or this variable, shows it. */
export const offered = (config) => config?.phone === true || process.env.KYBERNOS_WIDGETS_PHONE === '1'

/** `{ op: 'state' | 'connect' | 'disconnect' }`. Even reading is behind the signed session: the answer holds the code. */
export const phoneHandler = ({ phone, guard = writeGuard, qr = (t) => toSvg(encodeQr(t)) }) => async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  try {
    if (!hostOK(req)) return send(403, { ok: false, error: 'refused' })
    const refusal = guard(req)
    if (refusal !== null) return send(refusal.status, { ok: false, error: refusal.error === 'refused_on_phone' ? refusal.error : 'refused' })
    if (req.method !== 'POST') return send(405, { ok: false, error: 'method' })
    if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return send(400, { ok: false, error: 'json_required' })
    let op
    try { op = JSON.parse(await readBody(req))?.op } catch (e) { if (e?.code === 'too_large') return send(413, { ok: false, error: 'too_large' }) }
    if (!['state', 'connect', 'disconnect'].includes(op)) return send(400, { ok: false, error: 'bad_request' })
    const r = op === 'state' ? { ok: true, ...phone.state() } : await phone[op]()
    return send(r.ok ? 200 : 502, r.on ? { ...r, qr: qr(r.code) } : r)
  } catch (e) { return send(500, { ok: false, error: 'error' }) }
}
