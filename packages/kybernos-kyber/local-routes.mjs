// The Kaby Connect page's routes for the person's own Telegram bot on this computer:
//
//   GET  /kybernos-kyber/local/telegram    where the bot stands: { state, error, bot, owner, father, fatherQr, botUrl, botQr } (never the token)
//   POST /kybernos-kyber/local/telegram    { token } checks it with Telegram, keeps it and starts the bot; { off: true } stops the bot and forgets the token
//   GET  /kybernos-kyber/local/whatsapp    where the person's own WhatsApp stands: { state, error, qr, code, me }
//   POST /kybernos-kyber/local/whatsapp    { on: true } installs what is missing and links (the answer does not wait for it); { off: true } unlinks and erases the link's keys
//
// Both need this listener's own Host, the right Origin and DSH's signed browser session (session-guard.mjs, the rule of every write in this repository), and a change never
// comes through the phone link. Nothing here can throw out to DSH.
import { writeGuard } from './session-guard.mjs'
import { TOKEN_RE } from './local-store.mjs'
import { encodeQr } from './qr.mjs'

export const LOCAL_ROUTE = '/kybernos-kyber/local/telegram'
export const WA_ROUTE = '/kybernos-kyber/local/whatsapp'
const BODY_MAX = 4 * 1024

const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
/** Host fence: a Host that is not this listener's is refused before anything else runs. A request with no socket (a test) is not judged. */
export const hostOk = (req) => {
  try {
    const host = typeof (req.headers && req.headers.host) === 'string' ? req.headers.host : null
    const sock = req.socket
    if (host === null || sock === null || sock === undefined || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].includes(host) || kbTrusted(host)
  } catch (e) { return false }
}
const send = (res, code, obj) => {
  try {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(obj))
  } catch (e) { /* the page left */ }
}
async function readJson (req) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > BODY_MAX) throw Object.assign(new Error('too large'), { code: 413 })
    chunks.push(c)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  const body = text.trim() === '' ? {} : JSON.parse(text)
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('not an object'), { code: 400 })
  return body
}

/** BotFather's address, and the person's own bot's: a click on the computer, a scan with the phone (the QR codes are drawn by the page). `?start=` makes « Start » send /start. */
export const FATHER_URL = 'https://t.me/BotFather'
const BOT_NAME = /^[A-Za-z0-9_]{5,32}$/
let fatherQr = null
const botQrs = new Map()
const qrOf = (url) => { try { return encodeQr(url, { ecc: 'M' }) } catch (e) { return null } }
export function withLinks (status) {
  if (fatherQr === null) fatherQr = qrOf(FATHER_URL)
  const out = { ...status, father: FATHER_URL, fatherQr }
  if (typeof status.bot === 'string' && BOT_NAME.test(status.bot)) {
    const url = 'https://t.me/' + status.bot + '?start=kaby'
    if (!botQrs.has(url)) { if (botQrs.size > 8) botQrs.clear(); botQrs.set(url, qrOf(url)) }
    out.botUrl = url
    out.botQr = botQrs.get(url)
  }
  return out
}

/** The route's handler; `bot` is local-telegram.mjs's, `store` local-store.mjs's. */
export function createLocalHandler ({ bot, store, log = () => {} }) {
  return async (req, res) => {
    try {
      if (!hostOk(req)) { send(res, 403, { ok: false, error: 'origin refused' }); return }
      const refusal = writeGuard(req)
      if (refusal !== null) { send(res, refusal.status, { ok: false, error: refusal.error }); return }
      const method = String(req.method || 'GET').toUpperCase()
      if (method === 'GET') { send(res, 200, withLinks({ ok: true, ...bot.status() })); return }
      if (method !== 'POST') { send(res, 405, { ok: false, error: 'method' }); return }
      if (!String((req.headers && req.headers['content-type']) || '').toLowerCase().startsWith('application/json')) { send(res, 415, { ok: false, error: 'json_only' }); return }
      const body = await readJson(req)
      if (body.off === true) {
        await bot.stop()
        store.clear()
        log('own bot forgotten')
        send(res, 200, withLinks({ ok: true, ...bot.status() }))
        return
      }
      const token = typeof body.token === 'string' ? body.token.trim() : ''
      if (!TOKEN_RE.test(token)) { send(res, 400, { ok: false, error: 'bad_token' }); return }
      const checked = await bot.check(token)
      if (!checked.ok) { send(res, 400, { ok: false, error: checked.error }); return }
      await bot.stop()
      store.setBot(token, checked.bot)
      bot.start()
      log('own bot linked: @' + checked.bot.username)
      send(res, 200, withLinks({ ok: true, ...bot.status() }))
    } catch (e) {
      const code = e && Number.isInteger(e.code) && e.code >= 400 && e.code < 500 ? e.code : (e instanceof SyntaxError ? 400 : 500)
      if (code === 500) log('route failed: ' + String((e && e.message) || e).slice(0, 200))
      send(res, code, { ok: false, error: code === 413 ? 'too_big' : code === 400 ? 'bad_json' : 'error' })
    }
  }
}

/** The WhatsApp route's handler; `wa` is local-whatsapp.mjs's. */
export function createWaHandler ({ wa, log = () => {} }) {
  return async (req, res) => {
    try {
      if (!hostOk(req)) { send(res, 403, { ok: false, error: 'origin refused' }); return }
      const refusal = writeGuard(req)
      if (refusal !== null) { send(res, refusal.status, { ok: false, error: refusal.error }); return }
      const method = String(req.method || 'GET').toUpperCase()
      if (method === 'GET') { send(res, 200, { ok: true, ...wa.status() }); return }
      if (method !== 'POST') { send(res, 405, { ok: false, error: 'method' }); return }
      if (!String((req.headers && req.headers['content-type']) || '').toLowerCase().startsWith('application/json')) { send(res, 415, { ok: false, error: 'json_only' }); return }
      const body = await readJson(req)
      if (body.off === true) { await wa.forget(); log('own WhatsApp unlinked'); send(res, 200, { ok: true, ...wa.status() }); return }
      if (body.on === true) { wa.start().catch((e) => log('own WhatsApp not started: ' + String(e?.message ?? e).slice(0, 160))); send(res, 200, { ok: true, ...wa.status() }); return }
      send(res, 400, { ok: false, error: 'bad_request' })
    } catch (e) {
      const code = e && Number.isInteger(e.code) && e.code >= 400 && e.code < 500 ? e.code : (e instanceof SyntaxError ? 400 : 500)
      if (code === 500) log('route failed: ' + String((e && e.message) || e).slice(0, 200))
      send(res, code, { ok: false, error: code === 413 ? 'too_big' : code === 400 ? 'bad_json' : 'error' })
    }
  }
}
