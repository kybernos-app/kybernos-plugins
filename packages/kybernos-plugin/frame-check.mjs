// May this website be shown inside another page? The Browser tab of the right pane draws a page in a frame, and most websites refuse that (`X-Frame-Options`, `frame-ancestors`): the frame then
// stays grey, and the page around it is never told. So the host asks the site for its headers, once per address, and says yes or no.
//
//   await frameCheck('https://example.com/', { appOrigin: 'http://127.0.0.1:3080' })  ->  { frame: true | false, why }
//
// Only a clear refusal is a « no »: an address of this computer or of its network is never asked (the frame shows it), and a site that does not answer is left to the frame.
// Fences: http and https, no credentials, every address the name resolves to must be public and the connection goes to the checked one, at most 5 redirections each checked again, headers only (the
// body is never read), 6 seconds in all, no cookie. The answer holds no header and no address: it is one word, so the route cannot be used to read a site through this computer.
import { isIP } from 'node:net'
import { lookup as dnsLookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isPublicAddress } from './workspace-feed-read.mjs'

export const TIMEOUT_MS = 6000
const MAX_HOPS = 5
const USER_AGENT = 'Mozilla/5.0 (compatible; KybernosFrameCheck/1.0)'

/** One source of `frame-ancestors` against the origin of the app (CSP's host-source rules, as far as an ancestor needs them). */
function sourceAllows (source, app, site) {
  const s = source.toLowerCase()
  if (s === "'self'") return app.origin === site.origin
  if (s === '*') return true
  if (/^[a-z][a-z0-9+.-]*:$/.test(s)) return app.protocol === s || (s === 'http:' && app.protocol === 'https:')
  const m = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|(?:\*\.)?[^/:*]+)(?::(\d+|\*))?(?:\/.*)?$/.exec(s)
  if (m === null) return false
  const scheme = (m[1] ?? site.protocol.slice(0, -1)) + ':'
  if (app.protocol !== scheme && !(scheme === 'http:' && app.protocol === 'https:')) return false
  if (m[2] !== '*' && !(m[2].startsWith('*.') ? app.hostname.endsWith(m[2].slice(1)) : app.hostname === m[2])) return false
  const portOf = (u) => u.port || (u.protocol === 'https:' ? '443' : '80')
  return m[3] === '*' || (m[3] ?? (app.protocol === 'https:' ? '443' : '80')) === portOf(app)
}

/** `headers`: the ones of Node's http (a repeated header is one text joined with commas). `frame-ancestors` wins over `X-Frame-Options`, as in the browsers. */
export function framable (headers, appOrigin, siteUrl) {
  const app = new URL(appOrigin)
  const site = new URL(siteUrl)
  const policies = String(headers['content-security-policy'] ?? '').split(',').map((policy) => policy.split(';').map((d) => d.trim().split(/\s+/)).find((d) => d[0].toLowerCase() === 'frame-ancestors')).filter((d) => d !== undefined)
  if (policies.length > 0) return policies.every((d) => d.slice(1).some((source) => sourceAllows(source, app, site)))
  const old = String(headers['x-frame-options'] ?? '').split(',').map((x) => x.trim().toLowerCase())
  if (old.includes('deny')) return false
  return !old.includes('sameorigin') || app.origin === site.origin
}

const askHeaders = ({ url, address, family, timeoutMs }) => new Promise((resolve, reject) => {
  const req = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
    method: 'GET', agent: false, timeout: timeoutMs,
    headers: { 'user-agent': USER_AGENT, accept: 'text/html,*/*;q=0.8' },
    lookup: (host, options, done) => (options?.all === true ? done(null, [{ address, family }]) : done(null, address, family))
  }, (res) => { resolve({ status: res.statusCode, headers: res.headers }); res.destroy() })
  const timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs)
  req.on('close', () => clearTimeout(timer))
  req.on('timeout', () => req.destroy(new Error('timeout')))
  req.on('error', reject)
  req.end()
})

/** `lookup`, `ask`: for the tests. */
export async function frameCheck (address, { appOrigin, lookup = (host) => dnsLookup(host, { all: true }), ask = askHeaders, timeoutMs = TIMEOUT_MS } = {}) {
  const until = Date.now() + timeoutMs
  let url
  try { url = new URL(address) } catch (e) { return { frame: true, why: 'not-an-address' } }
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '') return { frame: true, why: 'not-asked' }
    const host = url.hostname.replace(/^\[|\]$/g, '')
    let list
    try { list = isIP(host) !== 0 ? [{ address: host, family: isIP(host) }] : await lookup(host) } catch (e) { return { frame: true, why: 'no-answer' } }
    if (!Array.isArray(list) || list.length === 0) return { frame: true, why: 'no-answer' }
    if (!list.every((x) => isPublicAddress(x.address))) return { frame: true, why: 'local' }
    let answer
    try { answer = await ask({ url, address: list[0].address, family: list[0].family, timeoutMs: Math.max(1, until - Date.now()) }) } catch (e) { return { frame: true, why: 'no-answer' } }
    if (answer.status >= 300 && answer.status < 400 && typeof answer.headers.location === 'string') {
      try { url = new URL(answer.headers.location, url) } catch (e) { return { frame: true, why: 'no-answer' } }
      if (Date.now() >= until) break
      continue
    }
    return framable(answer.headers, appOrigin, url.href) ? { frame: true, why: 'accepts' } : { frame: false, why: 'refuses' }
  }
  return { frame: true, why: 'no-answer' }
}
