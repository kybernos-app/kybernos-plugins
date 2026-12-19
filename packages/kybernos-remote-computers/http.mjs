// What the two connectors share: one HTTP call that never hangs, never follows a redirect (the key would travel with it) and fails with a code the page has words for.

export class RemoteError extends Error {
  /** `code` is one of ERR in client.js; `detail` is what the server itself said (short, never the key). */
  constructor (code, detail = '', status = 0) { super(code + (detail === '' ? '' : ': ' + detail)); this.code = code; this.detail = detail; this.status = status }
}

const PRIVATE_V4 = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./]
const V4 = /^\d{1,3}(\.\d{1,3}){3}$/

/** A host of the company's own network: plain http is accepted there only (a VPN or a local network), never over the Internet. */
export const isPrivateHost = (hostname) => {
  const h = String(hostname).toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h === '::1') return true
  if (V4.test(h)) return PRIVATE_V4.some((re) => re.test(h))
  if (h.includes(':')) return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h)
  return !h.includes('.') || /\.(local|lan|internal|intranet|home\.arpa|localhost|ts\.net)$/.test(h)
}
export const isLoopback = (hostname) => { const h = String(hostname).toLowerCase().replace(/^\[|\]$/g, ''); return h === 'localhost' || h === '::1' || (V4.test(h) && h.startsWith('127.')) }

/** The address a person typed → `http(s)://host[:port][/path]` with no trailing slash. No scheme: https, or http for a private host. Throws bad_address / insecure_address. */
export const cleanAddress = (typed) => {
  const raw = String(typed ?? '').trim()
  if (raw === '' || raw.length > 300 || /\s/.test(raw)) throw new RemoteError('bad_address')
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw)
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && isPrivateHost(url.hostname)) url = new URL('http://' + raw)
  } catch (e) { throw new RemoteError('bad_address') }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') throw new RemoteError('bad_address')
  if (url.protocol === 'http:' && !isPrivateHost(url.hostname)) throw new RemoteError('insecure_address')
  return url.origin + url.pathname.replace(/\/+$/, '')
}

const short = (text, secrets) => {
  let out = String(text ?? '').replace(/\s+/g, ' ').trim()
  for (const s of secrets) if (typeof s === 'string' && s.length >= 4) out = out.split(s).join('…')
  return out.slice(0, 300)
}

/** The message of an error body, whatever its shape (E2B `{ code, message }`, OpenSandbox `{ code, message }` or `{ detail }`). */
const messageOf = (text) => {
  try {
    const j = JSON.parse(text)
    const d = j !== null && typeof j === 'object' ? (j.message ?? (j.detail !== null && typeof j.detail === 'object' ? j.detail.message : j.detail)) : null
    if (typeof d === 'string') return d
  } catch (e) { /* not JSON */ }
  return /<html|<!doctype/i.test(text) ? '' : text
}

/**
 * One call. Answers the Response when its status is in `okStatus` (default: any 2xx); throws a RemoteError otherwise.
 * `timeoutMs` covers the headers; with `whole: true` it covers the body too (the caller calls `done()` on the answer once it has read it).
 */
export const call = async (fetchImpl, url, { method = 'GET', headers = {}, body, timeoutMs = 30000, whole = false, secrets = [], signal } = {}) => {
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeoutMs)
  const onAbort = () => ctl.abort()
  if (signal !== undefined && signal !== null) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }) }
  const done = () => { clearTimeout(timer); if (signal !== undefined && signal !== null) signal.removeEventListener('abort', onAbort) }
  let res
  try {
    res = await fetchImpl(url, { method, headers, body, redirect: 'manual', signal: ctl.signal })
  } catch (e) {
    done()
    if (signal !== undefined && signal !== null && signal.aborted) throw new RemoteError('stopped')
    throw new RemoteError(timedOut ? 'timeout' : 'unreachable', short((e && e.cause && (e.cause.code || e.cause.message)) || '', secrets))
  }
  if (res.ok) {
    if (whole) res.done = done; else done()
    res.timedOut = () => timedOut
    return res
  }
  const text = await res.text().catch(() => '')
  done()
  const detail = short(messageOf(text), secrets)
  if (res.status >= 300 && res.status < 400) throw new RemoteError('redirect', '', res.status)
  if (res.status === 401 || res.status === 403) throw new RemoteError('bad_key', detail, res.status)
  if (res.status === 404 || res.status === 410) throw new RemoteError('not_found', detail, res.status)
  if (res.status === 429) throw new RemoteError('busy', detail, res.status)
  if (res.status >= 502 && res.status <= 504) throw new RemoteError('unavailable', detail, res.status)
  throw new RemoteError('refused', detail === '' ? 'HTTP ' + res.status : detail, res.status)
}

/** The JSON object of an answer, or `not_this_service` (a web page, another program on that address). */
export const jsonOf = async (res) => {
  const text = await res.text()
  try { const j = JSON.parse(text); if (j !== null && typeof j === 'object') return j } catch (e) { /* below */ }
  throw new RemoteError('not_this_service')
}

/** Text with a ceiling: keeps the last `max` characters. */
export const tail = (max) => {
  let text = ''
  return { push: (s) => { text += s; if (text.length > max * 2) text = text.slice(-max) }, get: () => text.slice(-max) }
}
