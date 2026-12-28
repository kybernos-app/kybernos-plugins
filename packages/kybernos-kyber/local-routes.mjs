// The Kybernos Connect page's route for the person's connections to messaging apps on this computer (local-connections.mjs):
//
//   GET  /kybernos-kyber/local/connections   every connection of this computer: { list: [{ id, kind, agent, state, … }] } (never a token), the agents
//                                            and teams one can be given to: { agents: [{ id, name, members }] }, and the opt-in incoming routes (inbound.mjs): { inbound: { channels: [...] } }
//   POST /kybernos-kyber/local/connections   { add: 'telegram' | 'whatsapp' } a new empty one; then, with its { id }: { token } links a Telegram bot, { on: true } links a
//                                            WhatsApp number (the answer does not wait), { off: true } unlinks, { remove: true } erases it, { agent } says who answers there,
//                                            { muted: true | false } pauses or resumes Kaby's messages there without unlinking
//                                            { inbound: { channel: 'email' | 'slack' | 'phone', agent, enabled: true } } chooses the agent, or { inbound: { channel, enabled: false } }
//
// It needs this listener's own Host, the right Origin and DSH's signed browser session (session-guard.mjs, the rule of every write in this repository), and a change never
// comes through the phone link. Nothing here can throw out to DSH.
import { writeGuard } from './session-guard.mjs'
import { TOKEN_RE } from './local-store.mjs'
import { ID_RE } from './local-connections.mjs'
import { encodeQr } from './qr.mjs'

export const CONNECT_ROUTE = '/kybernos-kyber/local/connections'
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

const withLinksIf = (st) => (st.kind === 'telegram' ? withLinks(st) : st)
const parse = (req) => String((req.headers && req.headers['content-type']) || '').toLowerCase().startsWith('application/json')

/** The route's handler; `conns` is local-connections.mjs's and `inbound` inbound.mjs's (optional for older callers). Every answer carries the whole list, so the page redraws from it. */
export function createConnectionsHandler ({ conns, inbound = null, log = () => {} }) {
  const all = () => ({ ok: true, list: conns.statuses().map(withLinksIf), agents: conns.agents(), ...(inbound !== null ? { inbound: inbound.view() } : {}) })
  return async (req, res) => {
    try {
      if (!hostOk(req)) { send(res, 403, { ok: false, error: 'origin refused' }); return }
      const refusal = writeGuard(req)
      if (refusal !== null) { send(res, refusal.status, { ok: false, error: refusal.error }); return }
      const method = String(req.method || 'GET').toUpperCase()
      if (method === 'GET') { send(res, 200, all()); return }
      if (method !== 'POST') { send(res, 405, { ok: false, error: 'method' }); return }
      if (!parse(req)) { send(res, 415, { ok: false, error: 'json_only' }); return }
      const body = await readJson(req)
      if (body.inbound !== undefined) {
        if (inbound === null) { send(res, 400, { ok: false, error: 'inbound_unavailable' }); return }
        const r = inbound.setRoute(body.inbound)
        if (r.ok !== true) { send(res, 400, { ok: false, error: r.error }); return }
        const b = body.inbound !== null && typeof body.inbound === 'object' ? body.inbound : {}
        log('inbound ' + String(b.channel) + (b.enabled === true ? ': routed to ' + String(b.agent) : ': off'))
        send(res, 200, { ...all(), inbound: r.inbound })
        return
      }
      if (typeof body.add === 'string') {
        const r = conns.add(body.add)
        if (!r.ok) { send(res, 400, { ok: false, error: r.error }); return }
        log('connection added: ' + r.id)
        send(res, 200, { ...all(), id: r.id })
        return
      }
      const c = typeof body.id === 'string' && ID_RE.test(body.id) ? conns.find(body.id) : null
      if (c === null) { send(res, 404, { ok: false, error: 'not_found' }); return }
      const r = conns.runner(c.id)
      if (body.remove === true) { await conns.remove(c.id); log('connection removed: ' + c.id); send(res, 200, all()); return }
      if (typeof body.agent === 'string') {
        const a = conns.setAgent(c.id, body.agent)
        if (!a.ok) { send(res, 400, { ok: false, error: a.error }); return }
        send(res, 200, all())
        return
      }
      if (typeof body.muted === 'boolean') {
        const m = conns.setMuted(c.id, body.muted)
        if (!m.ok) { send(res, 400, { ok: false, error: m.error }); return }
        log(c.id + (body.muted ? ': muted' : ': unmuted'))
        send(res, 200, all())
        return
      }
      if (body.off === true) {
        await conns.unlink(c.id)
        log(c.id + ': unlinked')
        send(res, 200, all())
        return
      }
      if (r.kind === 'whatsapp' && body.on === true) {
        r.wa.start().catch((e) => log(c.id + ': not started: ' + String(e?.message ?? e)))
        send(res, 200, all())
        return
      }
      if (r.kind === 'telegram' && typeof body.token === 'string') {
        const token = body.token.trim()
        if (!TOKEN_RE.test(token)) { send(res, 400, { ok: false, error: 'bad_token' }); return }
        // The same bot twice would read the same messages twice (Telegram answers « conflict »): one bot is one connection.
        const checked = await r.bot.check(token)
        if (!checked.ok) { send(res, 400, { ok: false, error: checked.error }); return }
        const twin = conns.statuses().find((x) => x.id !== c.id && x.kind === 'telegram' && x.bot === checked.bot.username && x.state !== 'off')
        if (twin !== undefined) { send(res, 409, { ok: false, error: 'already_linked' }); return }
        await r.bot.stop()
        r.store.setBot(token, checked.bot)
        r.bot.start()
        log(c.id + ': linked to @' + checked.bot.username)
        send(res, 200, all())
        return
      }
      send(res, 400, { ok: false, error: 'bad_request' })
    } catch (e) {
      const code = e && Number.isInteger(e.code) && e.code >= 400 && e.code < 500 ? e.code : (e instanceof SyntaxError ? 400 : 500)
      if (code === 500) log('route failed: ' + String((e && e.message) || e).slice(0, 200))
      send(res, code, { ok: false, error: code === 413 ? 'too_big' : code === 400 ? 'bad_json' : 'error' })
    }
  }
}
