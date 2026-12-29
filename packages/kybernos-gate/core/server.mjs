// The gate: one HTTP server in front of DSH.
//
//   /__gate/*          the gate's own routes (sign-in page, login, logout, health)
//   <host>-808x.…      an application installed on this computer (apps.mjs), for a browser that is signed in to it
//   anything else      proxied to DSH once the browser carries a valid gate session, otherwise sent to the sign-in page
//
// Why it exists: DSH before 0.2.3 serves plugin routes BEFORE its own authentication, so a hosted instance must put a real
// login in front of everything, and DSH itself only knows a launch token. After a good password the gate also
// gives the browser DSH's own session cookie (see dsh-session.mjs): one sign-in.
import http from 'node:http'
import { isIPv4 } from 'node:net'
import { lstatSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { verifyPassword } from './password.mjs'
import { SESSION_COOKIE, clearCookie, readCookie, serializeCookie, sessionCookieName, signSession, verifySession } from './session.mjs'
import { createLimiter } from './limiter.mjs'
import { createProxy } from './proxy.mjs'
import { pageCsp, pickLanguage, renderLogin, renderStarting, safeNext } from './page.mjs'
import { dshCookieName, mintDshCookie, readDshSecret } from './dsh-session.mjs'
import { personHeader } from './person-header.mjs'
import { readPageToken } from './page-link.mjs'
import { createPeople } from './people.mjs'
import { createRevoked } from './revoked.mjs'
import { appHost, appOf, appPort, appSecret, makePass, readPass } from './apps.mjs'

const PREFIX = '/__gate/'
/** The reads whose answer follows the rights of the person: the apps, the widgets and the CRM made of them, and what waits for an approval. */
const RIGHTS_READ = /^\/(?:kybernos-db|kybernos\/crm|kybernos-adaptive-ui|kybernos-pulse)\/|^\/kybernos-cloud\/approvals$|^\/kybernos\/workspace-(?:documents|document-viewers|chat-policy)$/
// The person of a session made by a platform too old to say who came in.
const UNNAMED = '-'
const MAX_BODY = 4096
const MAX_CONCURRENT_LOGINS = 8
// The biggest page the gate hands out for a link (a Journal page with its logos is a few hundred kilobytes).
const MAX_PAGE_BYTES = 8 * 1024 * 1024
// How often the people with something open are asked about again.
const RECHECK_MS = 60000
const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest()

/**
 * @param {Awaited<ReturnType<import('./config.mjs').loadConfig>>} config
 * @param {{ shares?: Function, members?: Array<{person:string, port?:number, socketPath?:string, secret:Buffer, localHost?:string}>, ingress?: {host:string, peer:string}, limiter?: ReturnType<typeof createLimiter>, linkLimiter?: ReturnType<typeof createLimiter>, log?: (line: string) => void, now?: () => number, recheckMs?: number }} [deps]
 */
export function createGate (config, {
  members,
  ingress,
  shares,
  limiter = createLimiter(),
  // Links are 256 random bits: nobody guesses one, so this only slows a flood. It never locks everybody (a stranger's bad links must
  // not keep the owner out, SEC-17) and leaves room for someone behind the same address.
  linkLimiter = createLimiter({ maxTries: 30, maxLockMs: 45000, globalMax: Infinity }),
  log = (line) => console.log(line), now = () => Date.now(), recheckMs = RECHECK_MS
} = {}) {
  // Reads remain anonymous upstream except two opt-ins: the exact Project read route, and those the rights decide.
  const runtime = (target, secret) => ({ secret, proxy: createProxy(target, (session, method, url) => {
    if (!session?.p || session.p === UNNAMED) return null
    if (['/kybernos-db/project-assignment', '/kybernos-db/project-edit', '/kybernos-db/project-views', '/kybernos-db/project-preferences', '/kybernos-db/project-activity', '/kybernos-db/project-discussion'].includes(url) && config.projectRead !== true) return null
    // What a read shows depends on the rights of who reads (kybernos-db/access), so these are named too; the Projects routes keep their own switch.
    const path = url.split('?')[0]
    if (SAFE_METHODS.has(method) && !(path === '/kybernos-db/projects' ? config.projectRead === true && method === 'GET' && url === path : config.rightsRead === true && RIGHTS_READ.test(path) && !path.startsWith('/kybernos-db/project'))) return null
    return personHeader(session.p, secret(), now())
  }) })
  // Only a trusted supervisor may inject this snapshot. No browser input selects a port.
  // The supervisor must isolate the runtimes and keep the gate home outside their mounts.
  const business = members !== undefined
  const isolated = Array.isArray(members) && members.some(m => m.localHost !== undefined)
  // The one public name of a Business computer and the one proxy allowed to speak for it.
  const edge = ingress === undefined ? null : Object.freeze({ host: ingress?.host, peer: ingress?.peer })
  if (edge && !business) throw new Error('Ingress requires Business')
  const routes = new Map()
  if (business) {
    if (!Array.isArray(members) || !members.length || !config.ticket || config.verifier !== null || config.appsHost !== null || !config.dshSignIn) throw new Error('Business requires named ticket sessions without shared applications')
    if (!edge && (config.trustProxy || !['127.0.0.1', '::1', 'localhost'].includes(config.host))) throw new Error('Business behind a proxy requires an ingress')
    if (edge && (config.trustProxy !== true || members.length !== 3 || members.some(m => m.socketPath === undefined || m.localHost !== undefined) ||
        typeof edge.host !== 'string' || !/^(?![0-]{36}\.)[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.kim\.dev\.kybernos\.dev$/u.test(edge.host) ||
        typeof edge.peer !== 'string' || !isIPv4(edge.peer))) throw new Error('Invalid Business ingress')
    const ports = new Set([config.port, Number(config.upstream.port || 80)])
    const hosts = new Set()
    const privateSockets = members.some(m => m.socketPath !== undefined)
    let directory
    for (const { person, port, socketPath, secret, localHost } of members) {
      if (isolated) {
        if (config.host !== '127.0.0.1' || config.trustProxy || typeof localHost !== 'string' ||
            !/^[a-f0-9]{32}\.localhost$/u.test(localHost) || hosts.has(localHost)) throw new Error('Invalid local Business origin')
        hosts.add(localHost)
      }
      if (typeof person !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(person) || routes.has(person) ||
          !Buffer.isBuffer(secret) || secret.length !== 32 ||
          [...routes.values()].some((r) => r.secret().equals(secret))) throw new Error('Invalid or duplicate Business runtime')
      let target
      if (privateSockets) {
        if (port !== undefined || typeof socketPath !== 'string' || Buffer.byteLength(socketPath) > 103 ||
            socketPath !== resolve(dirname(socketPath), `${person}.sock`) || (directory && dirname(socketPath) !== directory)) throw new Error('Invalid or duplicate Business socket')
        directory = dirname(socketPath)
        const parent = lstatSync(directory)
        const endpoint = lstatSync(socketPath)
        if (!parent.isDirectory() || !endpoint.isSocket() || parent.uid !== process.geteuid() || endpoint.uid !== parent.uid ||
            (parent.mode & 0o777) !== 0o700 || (endpoint.mode & 0o777) !== 0o600) throw new Error('Unsafe Business socket')
        target = { socketPath }
      } else {
        if (!Number.isInteger(port) || port < 1024 || port > 65535 || ports.has(port)) throw new Error('Invalid or duplicate Business runtime')
        ports.add(port)
        target = new URL(`http://127.0.0.1:${port}`)
      }
      const key = Buffer.from(secret)
      routes.set(person, { ...runtime(target, () => key), generation: 1, localHost })
    }
    // A changed roster invalidates every old gate session, including legacy anonymous ones.
    config = { ...config, secret: randomBytes(32), pageKey: null }
  } else routes.set(null, runtime(config.upstream, () => readDshSecret(config.dshHome)))
  const routeFor = (person) => routes.get(business ? person : null)
  const ttlMs = config.sessionDays * 86400000
  const userDigest = sha256(config.user)
  const attemptsInFlight = new Set()
  const people = config.ticket === null ? null : createPeople(config.ticket, { now, log, strict: business })
  const revoked = createRevoked(join(config.dshHome, 'kybernos', 'gate-ended-sessions.json'), { now, log })
  let activeLogins = 0
  let warnedDsh = false

  const firstValue = (header) => String(header ?? '').split(',')[0].trim()
  const isSecure = (req) => Boolean(req.socket.encrypted) || (config.trustProxy && firstValue(req.headers['x-forwarded-proto']).toLowerCase() === 'https')
  // Behind a trusted proxy the client is the LAST address it appended; the first ones are whatever the client claimed.
  const clientIp = (req) => {
    if (config.trustProxy && typeof req.headers['x-forwarded-for'] === 'string') {
      const parts = req.headers['x-forwarded-for'].split(',').map((s) => s.trim()).filter(Boolean)
      if (parts.length > 0) return parts[parts.length - 1]
    }
    return req.socket.remoteAddress ?? 'unknown'
  }
  const publicHost = (req) => (config.trustProxy && req.headers['x-forwarded-host'] ? firstValue(req.headers['x-forwarded-host']) : String(req.headers.host ?? '')).toLowerCase()

  /** A state-changing request must come from this very site: an Origin whose host is ours. */
  const originOk = (req) => {
    if (req.headers['sec-fetch-site'] === 'cross-site') return false
    if (typeof req.headers.origin !== 'string') return false
    try {
      const o = new URL(req.headers.origin)
      return (o.protocol === 'http:' || o.protocol === 'https:') && o.host.toLowerCase() === publicHost(req)
    } catch (e) { return false }
  }
  // Sibling hosts of one site (`a.kybernos.dev` and `b.kybernos.dev`, a domain on no public-suffix list) are « same site » to a
  // browser: SameSite=Strict still sends our cookie with a request one of them makes to us. So a request that changes something,
  // and every WebSocket, is refused when the browser says it came from another host: `Sec-Fetch-Site` same-site or cross-site, or
  // an `Origin` that is not ours (`null` included). A client that sends neither (a script, curl) is not a browser being misused.
  const fromElsewhere = (req) => {
    const site = req.headers['sec-fetch-site']
    if (site === 'same-site' || site === 'cross-site') return true
    if (typeof req.headers.origin !== 'string') return false
    try {
      const o = new URL(req.headers.origin)
      return !((o.protocol === 'http:' || o.protocol === 'https:') && o.host.toLowerCase() === publicHost(req))
    } catch (e) { return true }
  }
  const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
  // Over HTTPS only the `__Host-` cookie counts: a plain-named copy may have been set by a sibling host of the same site, and one
  // signed in before the prefix existed is simply asked to sign in again (its next sign-in also deletes the old cookie).
  const matchesHost = (req, person) => {
    const host = routeFor(person)?.localHost
    return host === undefined || req.headers.host === `${host}:${req.socket.localPort}`
  }
  const sessionOf = (req, secret) => {
    const session = verifySession(secret, readCookie(req.headers.cookie, sessionCookieName(isSecure(req))), now())
    return session && matchesHost(req, session.p) ? session : null
  }
  /** Whether a well-signed session still stands: not signed out, and its person may still use this computer. */
  const stands = async (session, fresh = false) => {
    if (session === null || revoked.has(session.sid) || revoked.has(session.from)) return false
    const route = routeFor(session.p)
    if (!route) return false
    if (business) {
      if (route.retired || session.generation !== route.generation || session.exp <= now()) return false
      const allowed = await people.allowed(session.p, fresh)
      if (session.generation !== route.generation) return false
      if (!allowed) {
        // Forget all sessions for this person, even idle tabs, until a fresh ticket arrives.
        route.generation++
        closeFor((other) => other.p === session.p)
        return false
      }
      return !revoked.has(session.sid) && session.exp > now()
    }
    // A password's session names nobody. A cloud computer has no password: one that names nobody there is from before people were asked about, and « Open » makes a new one.
    if (session.p === undefined) return config.verifier !== null
    if (people === null) return false
    return session.p === UNNAMED || people.allowed(session.p)
  }
  const signedIn = async (req, secret = config.secret) => { const s = sessionOf(req, secret); return await stands(s) ? s : null }
  const proxies = new Map()
  const appProxy = (port) => {
    if (!proxies.has(port)) proxies.set(port, createProxy(new URL(`http://127.0.0.1:${port}`)))
    return proxies.get(port)
  }
  const allProxies = () => [...Array.from(routes.values(), (r) => r.proxy), ...proxies.values()]
  const closeFor = (match) => { for (const p of allProxies()) p.closeFor(match) }
  // Someone who only keeps a page open asks for nothing more: they are asked about here, and what they have open is closed.
  let rechecking = false
  const recheck = async () => {
    if (rechecking) return
    rechecking = true
    try {
      const sessions = new Set(allProxies().flatMap((p) => p.sessions()))
      const check = async (s) => { if (!await stands(s)) closeFor((o) => o === s) }
      if (business) await Promise.all(Array.from(sessions, check))
      else for (const s of sessions) await check(s)
    } finally { rechecking = false }
  }
  const recheckTimer = setInterval(() => { recheck().catch(() => {}) }, business ? Math.min(recheckMs, 10000) : recheckMs)
  recheckTimer.unref()
  const isNavigation = (req) => (req.method === 'GET' || req.method === 'HEAD') && String(req.headers.accept ?? '').includes('text/html')

  const baseHeaders = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }
  const sendJson = (res, status, payload, extra = {}) => {
    const body = JSON.stringify(payload)
    res.writeHead(status, { ...baseHeaders, 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), ...extra })
    res.end(body)
  }
  const sendHtml = (res, status, html, nonce, extra = {}) => {
    res.writeHead(status, { ...baseHeaders, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': pageCsp(nonce), 'x-frame-options': 'DENY', ...extra })
    res.end(html)
  }
  const sendText = (res, status, text, extra = {}) => {
    res.writeHead(status, { ...baseHeaders, 'content-type': 'text/plain; charset=utf-8', ...extra })
    res.end(text)
  }
  // A header value must be latin-1: a character above it (a hand-written `next`) is sent percent-encoded instead of throwing.
  const redirect = (res, location, extra = {}) => { res.writeHead(303, { ...baseHeaders, location: String(location).replace(/[^\x20-\x7e]/gu, (c) => encodeURIComponent(c)), ...extra }); res.end() }
  const nonce = () => randomBytes(16).toString('base64')
  // The sign-in page sends its own origin with the form post (no-referrer would make browsers send `Origin: null` there).
  const LOGIN_PAGE_HEADERS = { 'referrer-policy': 'same-origin' }

  const readBody = (req) => new Promise((resolve) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) { resolve(null); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => resolve(null))
  })
  const readJson = async (req) => {
    const raw = await readBody(req)
    try { const v = JSON.parse(raw); return v !== null && typeof v === 'object' ? v : null } catch (e) { return null }
  }
  /** A plain form post (no script): `user` (or `username`) and `password`, the same shape the script sends as JSON. */
  const readForm = async (req) => {
    const raw = await readBody(req)
    if (raw === null) return null
    const form = new URLSearchParams(raw)
    // Trimmed like the page's script does (a phone keyboard often adds a trailing space after a user name).
    const user = form.get('user') ?? form.get('username')
    return { user: typeof user === 'string' ? user.trim() : user, password: form.get('password') }
  }

  /** The cookies of a signed-in browser: the gate's own session and, once, DSH's (one sign-in). */
  const signedInCookies = (req, person) => {
    const secure = isSecure(req)
    const generation = routeFor(person).generation
    const cookies = [serializeCookie(sessionCookieName(secure), signSession(config.secret, { now: now(), ttlMs, person, generation }), { maxAgeSeconds: Math.floor(ttlMs / 1000), secure })]
    // The cookie of the old name, from before the `__Host-` prefix, is deleted (it is never read over HTTPS any more).
    if (secure) cookies.push(clearCookie(SESSION_COOKIE, { secure }))
    if (config.dshSignIn) {
      const dsh = mintDshCookie({ secret: routeFor(person).secret(), hostHeader: req.headers.host, now: now(), ttlMs, secure })
      if (dsh !== null) cookies.push(dsh.header)
      else if (business) throw new Error('Cannot establish Business session')
      else if (!warnedDsh) { warnedDsh = true; log('[gate] DSH session secret unreadable: the user will meet DSH\'s own sign-in page') }
    }
    return cookies
  }

  // Only for the loopback roster above. The common origin never sets cookies;
  // the private one never receives the platform ticket, even as a referrer.
  const transfers = new Map()
  const commonHost = req => `team.localhost:${req.socket.localPort}`
  function transfer (req, res, person) {
    const route = routeFor(person)
    const target = `http://${route.localHost}:${req.socket.localPort}`
    for (const [key, pass] of transfers) if (pass.exp <= now()) transfers.delete(key)
    if (transfers.size >= 128) return sendText(res, 503, 'busy')
    const code = randomBytes(32).toString('base64url')
    const sid = sha256(code).toString('hex')
    transfers.set(sid, { sid, p: person, generation: route.generation, exp: now() + 30000 })
    const n = nonce()
    const html = `<!doctype html><meta charset="utf-8"><title>Opening…</title>` +
      `<form method="post" action="${target}/__gate/transfer"><input type="hidden" name="pass" value="${code}"></form>` +
      `<script nonce="${n}">history.replaceState(null,'','/');document.forms[0].submit()</script>`
    return sendHtml(res, 200, html, n, {
      'referrer-policy': 'strict-origin',
      'content-security-policy': `default-src 'none'; script-src 'nonce-${n}'; form-action ${target}; frame-ancestors 'none'; base-uri 'none'`
    })
  }
  async function finishTransfer (req, res) {
    const deny = () => sendText(res, 403, 'invalid transfer')
    if (req.method !== 'POST' || req.headers.origin !== `http://${commonHost(req)}` ||
        req.headers['content-type'] !== 'application/x-www-form-urlencoded') return deny()
    const raw = await readBody(req)
    if (!raw || !/^pass=[A-Za-z0-9_-]{43}$/u.test(raw)) return deny()
    const sid = sha256(raw.slice(5)).toString('hex')
    const pass = transfers.get(sid)
    if (!pass || !matchesHost(req, pass.p)) return deny()
    transfers.delete(sid) // Claim before the membership round trip, even if it fails.
    if (!await stands(pass, true)) return deny()
    people.welcome(pass.p)
    return opened(req, res, pass.p, '/')
  }

  /**
   * `GET /__gate/ticket?t=<link>`: the way into a cloud computer. The platform made the link when a person who may open this computer
   * asked to; the gate asks the platform, with the computer's own token, whether it is good (once, within a minute), and only then signs
   * the browser in. The answer is a page that navigates by script, not a redirect: the cookies are SameSite=Strict, and a redirect that
   * continues a cross-site navigation would be sent without them.
   */
  async function ticket (req, res, url) {
    if (config.ticket === null) return sendText(res, 404, 'not found')
    if (req.method !== 'GET') return sendText(res, 405, 'method not allowed', { allow: 'GET' })
    const key = clientIp(req)
    const state = linkLimiter.check(key)
    if (state.locked) return sendText(res, 429, 'too many attempts', { 'retry-after': String(state.retryAfter) })
    const t = url.searchParams.get('t') ?? ''
    const refuse = () => {
      const after = linkLimiter.fail(key)
      log(`[gate] ticket refused from ${key}${after.locked ? ` (locked ${after.retryAfter}s)` : ''}`)
      return sendText(res, 403, 'This link is not valid any more: open the computer again from the Kybernos console.')
    }
    if (isolated && req.headers.host !== commonHost(req)) return refuse()
    if (!/^[A-Za-z0-9_-]{20,128}$/u.test(t)) return refuse()
    let answered
    let person = UNNAMED
    try {
      const r = await fetch(config.ticket.url, {
        method: 'POST',
        ...(business ? { redirect: 'error' } : {}),
        headers: { authorization: `Bearer ${config.ticket.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ticket: t }),
        signal: AbortSignal.timeout(8000)
      })
      answered = r.status
      const body = await r.json().catch(() => null)
      if (business && answered === 200 && body?.ok !== true) return refuse()
      if (typeof body?.person === 'string' && /^[A-Za-z0-9-]{8,64}$/u.test(body.person)) person = body.person
    } catch (e) {
      log('[gate] ticket service unreachable')
      return sendText(res, 502, 'The platform could not be reached: try again in a moment.', { 'retry-after': '3' })
    }
    if (answered === 429 || answered >= 500) return sendText(res, 503, 'The platform is busy: try again in a moment.', { 'retry-after': '3' })
    if (answered !== 200 || !routeFor(person) || routeFor(person).retired) return refuse()
    if (isolated) {
      linkLimiter.succeed(key)
      return transfer(req, res, person)
    }
    if (!matchesHost(req, person)) return refuse()
    linkLimiter.succeed(key)
    if (person !== UNNAMED) people.welcome(person)
    log(`[gate] ticket ok from ${key}`)
    return opened(req, res, person, safeNext(url.searchParams.get('next') ?? '/'))
  }
  function opened (req, res, person, next) {
    const n = nonce()
    const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Opening…</title>` +
      `<style nonce="${n}">p{font:16px system-ui;margin:3rem auto;max-width:28rem}</style><p>Opening your computer…</p>` +
      `<script nonce="${n}">location.replace(${JSON.stringify(next)})</script>`
    return sendHtml(res, 200, html, n, { 'set-cookie': signedInCookies(req, person) })
  }

  async function login (req, res, url) {
    if (config.verifier === null) return sendJson(res, 404, { ok: false, error: 'disabled' })
    if (!originOk(req)) return sendJson(res, 403, { ok: false, error: 'origin' })
    const contentType = String(req.headers['content-type'] ?? '')
    const asForm = /^application\/x-www-form-urlencoded\b/iu.test(contentType)
    if (!asForm && !/^application\/json\b/iu.test(contentType)) return sendJson(res, 415, { ok: false, error: 'content-type' })
    // The page's script sends JSON and reads the answer. A plain form post (no script, a policy that forbids it, a text-mode
    // reader) is answered like a page: a redirect when it worked, the sign-in page with the reason when it did not. Where it
    // goes next travels in the form's action, so even a refusal before the body is read can keep it.
    const next = asForm ? safeNext(url.searchParams.get('next') ?? '/') : '/'
    let typedUser = ''
    const reply = (status, payload, extra = {}) => {
      if (!asForm) return sendJson(res, status, payload, extra)
      const n = nonce()
      return sendHtml(res, status, renderLogin({ lang: pickLanguage(req.headers['accept-language']), nonce: n, next, sessionDays: config.sessionDays, user: typedUser, error: payload }), n, { ...LOGIN_PAGE_HEADERS, ...extra })
    }
    const key = clientIp(req)
    const state = limiter.check(key)
    if (state.locked) return reply(429, { ok: false, error: 'locked', retryAfter: state.retryAfter }, { 'retry-after': String(state.retryAfter) })
    // One guess at a time per client, and a cap overall: scrypt is deliberately expensive.
    if (attemptsInFlight.has(key)) return reply(429, { ok: false, error: 'busy', retryAfter: 1 }, { 'retry-after': '1' })
    if (activeLogins >= MAX_CONCURRENT_LOGINS) return reply(503, { ok: false, error: 'busy' }, { 'retry-after': '2' })
    attemptsInFlight.add(key)
    activeLogins += 1
    try {
      const body = asForm ? await readForm(req) : await readJson(req)
      if (body === null || typeof body.user !== 'string' || typeof body.password !== 'string' || body.user.length > 256 || body.password.length > 1024) {
        return reply(400, { ok: false, error: 'bad-request' })
      }
      if (asForm) {
        typedUser = body.user
        // Without the script nothing stops an empty form: say so, and do not spend one of the five tries on it.
        if (body.user.trim() === '' || body.password === '') return reply(400, { ok: false, error: 'empty' })
      }
      // Both checks always run, so the answer does not tell which of the two was wrong.
      const userOk = timingSafeEqual(sha256(body.user), userDigest)
      const passOk = await verifyPassword(body.password, config.verifier)
      if (userOk && passOk) {
        limiter.succeed(key)
        const cookies = signedInCookies(req)
        log(`[gate] login ok from ${key}`)
        if (asForm) return redirect(res, next, { 'set-cookie': cookies })
        return sendJson(res, 200, { ok: true, next: safeNext(body.next) }, { 'set-cookie': cookies })
      }
      const after = limiter.fail(key)
      log(`[gate] login failed from ${key}${after.locked ? ` (locked ${after.retryAfter}s)` : ''}`)
      if (after.locked) return reply(429, { ok: false, error: 'locked', retryAfter: after.retryAfter }, { 'retry-after': String(after.retryAfter) })
      return reply(401, { ok: false, error: 'invalid', triesLeft: after.triesLeft })
    } finally {
      attemptsInFlight.delete(key)
      activeLogins -= 1
    }
  }

  function logout (req, res) {
    if (!originOk(req)) return sendJson(res, 403, { ok: false, error: 'origin' })
    const secure = isSecure(req)
    const session = sessionOf(req, config.secret)
    if (session !== null) {
      revoked.add(session.sid, session.exp)
      closeFor((s) => s.sid === session.sid || s.from === session.sid)
    }
    const cookies = [clearCookie(sessionCookieName(secure), { secure })]
    if (secure) cookies.push(clearCookie(SESSION_COOKIE, { secure }))
    const dshName = dshCookieName(req.headers.host)
    if (dshName !== null) cookies.push(clearCookie(dshName, { secure }))
    return sendJson(res, 200, { ok: true }, { 'set-cookie': cookies })
  }

  /**
   * `GET /__gate/page/<token>`: one page the cloud plugin saved for a link that expires (page-link.mjs), shown with no sign-in and giving none. The token names the file and its end time and is
   * signed with a key made from the computer's token: a guess is refused like a bad ticket (the same limiter), a link past its end time says so, and nothing else of the computer is reachable by it.
   */
  function page (req, res, route) {
    if (config.pageKey === null) return sendText(res, 404, 'not found')
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'method not allowed', { allow: 'GET, HEAD' })
    const key = clientIp(req)
    const state = linkLimiter.check(key)
    if (state.locked) return sendText(res, 429, 'too many attempts', { 'retry-after': String(state.retryAfter) })
    const read = readPageToken(config.pageKey, route.slice('page/'.length), now())
    if (read === null) {
      const after = linkLimiter.fail(key)
      log(`[gate] page link refused from ${key}${after.locked ? ` (locked ${after.retryAfter}s)` : ''}`)
      return sendText(res, 404, 'not found')
    }
    if (read.expired) return sendText(res, 410, 'This link is over: ask for the page again.')
    const file = join(config.dshHome, 'kybernos', 'journal-pages', read.id + '.html')
    let body
    try {
      if (statSync(file).size > MAX_PAGE_BYTES) return sendText(res, 404, 'not found')
      body = readFileSync(file)
    } catch (e) { return sendText(res, 404, 'not found') }
    res.writeHead(200, {
      ...baseHeaders,
      'content-type': 'text/html; charset=utf-8',
      'content-length': body.byteLength,
      // The page carries its own policy (a hash for its one script, no network); this one adds what only a header can say, and keeps the page from being framed or indexed.
      'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'x-frame-options': 'DENY',
      'x-robots-tag': 'noindex, nofollow'
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  }

  async function gateRoute (req, res, url) {
    const route = url.pathname.slice(PREFIX.length)
    if (business && shares && (route === 'shares' || route.startsWith('shares/'))) {
      const session = sessionOf(req, config.secret)
      if (!await stands(session, req.method === 'POST')) return sendText(res, 401, 'unauthorized')
      return shares(req, res, session.p, () => stands(session, true))
    }
    if (route === 'health') return req.method === 'GET' || req.method === 'HEAD' ? sendText(res, 200, 'ok') : sendText(res, 405, 'method not allowed')
    if (route === 'ticket') return ticket(req, res, url)
    if (isolated && route === 'transfer') return finishTransfer(req, res)
    if (!business && route.startsWith('page/')) return page(req, res, route)
    if (route === 'login') {
      if (config.verifier === null) return toPlatform(req, res)
      if (req.method === 'POST') return login(req, res, url)
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'method not allowed', { allow: 'GET, HEAD, POST' })
      const next = safeNext(url.searchParams.get('next') ?? '/')
      if (await signedIn(req) !== null) return redirect(res, next)
      const n = nonce()
      return sendHtml(res, 200, renderLogin({ lang: pickLanguage(req.headers['accept-language']), nonce: n, next, sessionDays: config.sessionDays }), n, LOGIN_PAGE_HEADERS)
    }
    if (route === 'logout') return req.method === 'POST' ? logout(req, res) : sendText(res, 405, 'method not allowed', { allow: 'POST' })
    return sendText(res, 404, 'not found')
  }

  /**
   * A browser that arrives with no sign-in on a computer that is only opened from the platform (no password) is sent to the platform's
   * own opening page (`/opening` beside the ticket service): there the person signs in if they need to, and the page asks for a new
   * single-use link and comes back. Before, it read a sentence that told them to find an « Open » button somewhere else.
   */
  const openingUrl = config.ticket === null ? null : new URL('/opening', config.ticket.url).toString()
  function toPlatform (req, res) {
    if (openingUrl === null || (req.method !== 'GET' && req.method !== 'HEAD')) return sendText(res, 403, 'This computer is opened from the Kybernos console: use its Open button.')
    return redirect(res, openingUrl)
  }

  function unavailable (req, res) {
    if (!isNavigation(req)) return sendText(res, 502, 'bad gateway')
    const n = nonce()
    return sendHtml(res, 503, renderStarting({ lang: pickLanguage(req.headers['accept-language']), nonce: n }), n, { 'retry-after': '3' })
  }

  // A page that navigates by script, not a redirect: a link opened from another site would otherwise carry on as that site's navigation, without our SameSite=Strict cookie.
  const goTo = (res, address, extra = {}) => {
    const n = nonce()
    return sendHtml(res, 200, `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Opening…</title><script nonce="${n}">location.replace(${JSON.stringify(address)})</script>`, n, extra)
  }
  /** Everything asked of an application's address. */
  async function application (req, res, url, port) {
    const scheme = isSecure(req) ? 'https' : 'http'
    if (url.pathname === `${PREFIX}enter`) {
      if (req.method !== 'GET') return sendText(res, 405, 'method not allowed', { allow: 'GET' })
      const pass = readPass(config.secret, port, url.searchParams.get('t'), now())
      if (!await stands(pass)) return goTo(res, `${scheme}://${config.appsHost}${PREFIX}app/${port}`)
      const secure = isSecure(req)
      const cookie = serializeCookie(sessionCookieName(secure), signSession(appSecret(config.secret, port), { now: now(), ttlMs, person: pass.p, from: pass.from }), { maxAgeSeconds: Math.floor(ttlMs / 1000), secure })
      return goTo(res, '/', { 'set-cookie': cookie })
    }
    if (url.pathname.startsWith(PREFIX)) return sendText(res, 404, 'not found')
    const session = await signedIn(req, appSecret(config.secret, port))
    if (session === null) return isNavigation(req) ? goTo(res, `${scheme}://${config.appsHost}${PREFIX}app/${port}`) : sendJson(res, 401, { error: 'unauthorized' })
    if (!SAFE_METHODS.has(req.method) && fromElsewhere(req)) return sendJson(res, 403, { error: 'origin' })
    return appProxy(port).web(req, res, () => sendText(res, 502, 'This application is not running.'), session)
  }

  async function handle (req, res) {
    let url
    try { url = new URL(req.url ?? '/', 'http://gate.invalid') } catch (e) { return sendText(res, 400, 'bad request') }
    const app = config.appsHost === null ? null : appOf(config.appsHost, publicHost(req))
    if (app !== null) return application(req, res, url, app)
    // Asked once, and not for the gate's own pages that need no one signed in (health, a ticket).
    const asksForApp = config.appsHost !== null && url.pathname.startsWith(`${PREFIX}app/`)
    const session = asksForApp || !url.pathname.startsWith(PREFIX) ? await signedIn(req) : null
    if (asksForApp && session !== null) {
      const port = appPort(url.pathname.slice(`${PREFIX}app/`.length))
      if (port === null || req.method !== 'GET') return sendText(res, 404, 'not found')
      return redirect(res, `${isSecure(req) ? 'https' : 'http'}://${appHost(config.appsHost, port)}${PREFIX}enter?t=${makePass(config.secret, port, now(), session)}`)
    }
    if (asksForApp && isNavigation(req)) {
      return config.verifier === null ? toPlatform(req, res) : redirect(res, `${PREFIX}login?next=${encodeURIComponent(safeNext(url.pathname))}`)
    }
    if (url.pathname.startsWith(PREFIX)) return gateRoute(req, res, url)
    if (session !== null) {
      if (!SAFE_METHODS.has(req.method) && fromElsewhere(req)) return sendJson(res, 403, { error: 'origin' })
      return routeFor(session.p).proxy.web(req, res, () => unavailable(req, res), session)
    }
    // The query string is dropped on purpose: it may carry a token and has no business in the sign-in URL.
    if (isNavigation(req) && config.verifier === null) return toPlatform(req, res)
    if (isNavigation(req)) return redirect(res, `${PREFIX}login?next=${encodeURIComponent(safeNext(url.pathname))}`)
    return sendJson(res, 401, { error: 'unauthorized' })
  }

  /** With an ingress, only its proxy speaks here, for its one name over HTTPS. Repeated headers are refused, never merged. */
  const admitted = (req, needsOrigin = false) => {
    if (edge === null) return true
    const only = (name, value) => { const all = req.headersDistinct[name]; return all?.length === 1 && all[0] === value }
    return req.socket.remoteAddress === edge.peer && only('host', edge.host) && only('x-forwarded-host', edge.host) && only('x-forwarded-proto', 'https') &&
      ((!needsOrigin && req.headersDistinct.origin === undefined) || only('origin', `https://${edge.host}`))
  }
  const receive = (req, res) => {
    if (!admitted(req)) return sendText(res, 403, 'forbidden', { connection: 'close' })
    Promise.resolve().then(() => handle(req, res)).catch(() => { if (!res.headersSent) sendText(res, 500, 'internal error'); else res.destroy() })
  }
  const server = http.createServer(receive)
  // Node would otherwise invite the body of a request before it is admitted.
  if (edge) server.on('checkContinue', (req, res) => { if (admitted(req)) res.writeContinue(); receive(req, res) })
  const upgrade = async (req, socket, head) => {
    const refuse = (line) => socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    if (!admitted(req, true)) return refuse('403 Forbidden')
    if (String(req.url ?? '').startsWith(PREFIX)) return refuse('404 Not Found')
    const app = config.appsHost === null ? null : appOf(config.appsHost, publicHost(req))
    if (app !== null) {
      const session = await signedIn(req, appSecret(config.secret, app))
      if (session === null) return refuse('401 Unauthorized')
      if (fromElsewhere(req)) return refuse('403 Forbidden')
      return appProxy(app).upgrade(req, socket, head, session)
    }
    const session = await signedIn(req)
    if (session === null) return refuse('401 Unauthorized')
    if (fromElsewhere(req)) return refuse('403 Forbidden')
    return routeFor(session.p).proxy.upgrade(req, socket, head, session)
  }
  server.on('upgrade', (req, socket, head) => {
    // The browser may leave while the platform is asked: its error is nobody's crash.
    socket.on('error', () => socket.destroy())
    upgrade(req, socket, head).catch(() => socket.destroy())
  })
  server.keepAliveTimeout = 65000

  return {
    server,
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(config.port, config.host, () => { server.off('error', reject); resolve(server.address()) })
    }),
    recheck,
    // Supervisor-only, never an HTTP endpoint. Re-enrollment needs a fresh runtime snapshot.
    retire (person) {
      const route = business && routes.get(person)
      if (!route) throw new Error('Unknown Business member')
      if (route.retired) return
      route.retired = true
      route.generation++
      closeFor(s => s.p === person)
    },
    close: () => new Promise((resolve) => { clearInterval(recheckTimer); server.close(() => resolve()); server.closeAllConnections?.(); for (const p of allProxies()) p.closeTunnels() })
  }
}
