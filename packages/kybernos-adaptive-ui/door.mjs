// A door of this computer only: the signed session of the page, JSON in, JSON out. `ops` holds what may be asked; each answers `{ ok, … }`.
import { hostOK, readBody } from './record-host.mjs'
import { writeGuard } from './session-guard.mjs'

export const door = (ops, { guard = writeGuard, limit } = {}) => async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  try {
    if (!hostOK(req)) return send(403, { ok: false, error: 'refused' })
    const refusal = guard(req)
    if (refusal !== null) return send(refusal.status, { ok: false, error: refusal.error === 'refused_on_phone' ? refusal.error : 'refused' })
    if (req.method !== 'POST') return send(405, { ok: false, error: 'method' })
    if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return send(400, { ok: false, error: 'json_required' })
    let body
    try { body = JSON.parse(await readBody(req, limit)) } catch (e) { if (e?.code === 'too_large') return send(413, { ok: false, error: 'too_large' }) }
    if (!Object.hasOwn(ops, body?.op)) return send(400, { ok: false, error: 'bad_request' })
    const r = await ops[body.op](body)
    return send(r.ok || r.offered === false ? 200 : 502, r) // « not offered here » is an answer, not a failure
  } catch (e) { return send(500, { ok: false, error: 'error' }) }
}
