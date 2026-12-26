// kybernos-vault — the RELAY: the one door through which the model's Browser Use reaches the dedicated Chrome (lot 4, probe R1-R4).
//
// Hands owns Chrome through a pipe (no TCP port exists). The model's driver (`@playwright/mcp`, started by DSH's Browser Use) is given `mode: attach` and the URL of this relay:
// a loopback WebSocket whose path is a random token, new for each start of the browser. The relay is a small CDP MULTIPLEXER: Hands' own protocol client is one client of it, the
// model's driver the other, and every session (a flat CDP session on a page) belongs to exactly one of them. For the model's side it
//   · refuses a deny-list of methods (cookies and storage export, response of a POST, closing the browser, TLS errors, file: and chrome: pages, our isolated world, script pausing);
//   · refuses to talk on a session that is not its own, and on an execution context of Hands (the isolated world the private fill writes in is hidden from it: its creation is not told);
//   · scrubs events: no POST body, no cookie, no authorization header in what the network domain reports (a login's POST body goes through the page the model also watches);
//   · can be HELD (`hold()`): while Hands runs a private step the model's requests wait (the ones already sent are waited for, up to `holdWaitMs`), and are sent after `release()`;
//   · never tells it of the pages the PERSON opened in the right pane (`hide()`, `createHidden()`): they are left out of every announcement and every list, and a call that names one
//     is answered as if it did not exist, the pages such a page opens included;
//   · waits a moment (`yieldTo()`) while the person clicks or types in a page of its own, so the two never act at once;
//   · rewrites `Page.reload` into a navigation to the same address (a reload after a POST would send the form again: probe S9).
// Everything else is forwarded as it is, so Playwright works unchanged.
import http from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { serveWebSocket } from './browser-ws.mjs'
import { HANDS_WORLD_PREFIX } from './browser-fill.mjs'

export const DENY = Object.freeze(new Set([
  // the cookies and what is stored for the signed-in sites never leave the browser
  'Storage.getCookies', 'Storage.setCookies', 'Storage.clearCookies', 'Network.getCookies', 'Network.getAllCookies', 'Network.setCookie', 'Network.setCookies', 'Network.deleteCookies', 'Network.clearBrowserCookies',
  'Storage.getStorageKeyForFrame', 'Network.getRequestPostData', 'Network.getResponseBodyForInterception', 'Page.getCookies', 'Page.deleteCookie',
  // the same methods, sent as text to a session the relay cannot read: only flat sessions exist
  'Target.sendMessageToTarget',
  // the browser is Hands'
  'Browser.close', 'Browser.crash', 'Browser.crashGpuProcess', 'Browser.setDownloadBehavior', 'Page.setDownloadBehavior', 'Browser.grantPermissions', 'Target.exposeDevToolsProtocol', 'Security.setIgnoreCertificateErrors',
  // a pause the model could lift during a private step
  'Emulation.setScriptExecutionDisabled'
]))
const BLOCKED = 'blocked by Hands'
const URL_METHODS = new Set(['Page.navigate', 'Target.createTarget'])
const SCHEMES = new Set(['http:', 'https:', 'about:', 'data:'])
const MAX_QUEUE = 2000
const SENSITIVE_HEADER = /^(cookie|set-cookie|authorization|proxy-authorization)$/i

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const eq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }

/** May the model's browser be sent to this address? Only web pages (and about:blank, data:): no file:, chrome:, view-source:, devtools:, javascript:. */
export function urlAllowed (url) {
  if (typeof url !== 'string' || url === '') return true
  let u
  try { u = new URL(url) } catch (e) { return false }
  if (u.protocol === 'about:') return u.href === 'about:blank'
  return SCHEMES.has(u.protocol)
}

function stripHeaders (h) { if (isObj(h)) for (const k of Object.keys(h)) if (SENSITIVE_HEADER.test(k)) delete h[k] }

/** What the model may be told of an event, or null to tell it nothing. `hidden`: the Set of `session:context` ids of Hands' world. Mutates a copy, never the original. */
export function scrubEvent (m, hidden) {
  const p = m.params
  switch (m.method) {
    case 'Runtime.executionContextCreated': {
      const c = p?.context
      if (typeof c?.name === 'string' && c.name.startsWith(HANDS_WORLD_PREFIX)) { hidden.add((m.sessionId ?? '') + ':' + c.id); return null }
      return m
    }
    case 'Runtime.executionContextDestroyed': return hidden.delete((m.sessionId ?? '') + ':' + p?.executionContextId) ? null : m
    case 'Runtime.executionContextsCleared': return m
    case 'Network.requestWillBeSent': case 'Network.requestWillBeSentExtraInfo': case 'Network.responseReceived': case 'Network.responseReceivedExtraInfo': case 'Fetch.requestPaused': case 'Network.webSocketHandshakeResponseReceived': case 'Network.webSocketWillSendHandshakeRequest': {
      const c = structuredClone(m)
      const q = c.params ?? {}
      if (isObj(q.request)) { delete q.request.postData; delete q.request.postDataEntries; stripHeaders(q.request.headers) }
      if (isObj(q.response)) { stripHeaders(q.response.headers); stripHeaders(q.response.requestHeaders) }
      stripHeaders(q.headers); stripHeaders(q.requestHeaders); stripHeaders(q.responseHeaders)
      delete q.associatedCookies; delete q.blockedCookies; delete q.cookiePartitionKey; delete q.headersText // the raw header text carries the cookies as well
      if (isObj(q.response)) { delete q.response.headersText; delete q.response.requestHeadersText }
      if (Array.isArray(q.responseHeaders)) q.responseHeaders = q.responseHeaders.filter((h) => !SENSITIVE_HEADER.test(String(h?.name)))
      if (isObj(q.request) && Array.isArray(q.request.headers)) q.request.headers = q.request.headers.filter((h) => !SENSITIVE_HEADER.test(String(h?.name)))
      return c
    }
    default: return m
  }
}

/**
 * `holdWaitMs`: how long `hold()` waits for the model's calls that are already in flight. `log(line)`: one line, never a value.
 * Returns `{ connectPipe(transport) -> transport, pipeGone(), listen() -> { url, port }, rotate() -> url, hold(maxMs?), release(), url, state, close() }`.
 */
export function createRelay ({ holdWaitMs = 2000, log = () => {}, deny = DENY } = {}) {
  let pipe = null // the transport to Chrome
  let handsT = null // the transport Hands' own client uses
  let nextId = 1
  const calls = new Map() // relay id -> { who, id, method, sessionId, targetId }
  const owner = new Map() // session id -> 'hands' | the model's connection
  const parked = new Map() // session id -> { event, targetId }: an announcement that came before the answer of the attachToTarget it belongs to
  const hidden = new Set()
  let model = null // the model's connection (one at a time)
  let autoAttachOwner = null
  let held = false
  let heldTimer = null
  let yielding = null // the timer of the person's turn (yieldTo)
  const hiddenTargets = new Set() // the pages of the person: the model is never told of them
  let creating = 0 // hidden pages being created: until their ids are known, the browser-level announcements wait in `backlog`
  let backlog = []
  let queue = []
  const state = { clients: 0, denied: [], forwarded: 0, scrubbed: 0, rewritten: 0 }
  let server = null
  let token = null
  let port = null

  const deliver = (who, obj) => {
    const text = typeof obj === 'string' ? obj : JSON.stringify(obj)
    if (who === 'hands') { try { handsT?.onmessage?.(text) } catch (e) { /* a client's handler never breaks the relay */ } } else if (who !== null && who !== undefined) { try { who.send(text) } catch (e) { /* closed */ } }
  }
  const reject = (who, msg, code, message) => deliver(who, { id: msg.id, error: { code, message }, ...(msg.sessionId ? { sessionId: msg.sessionId } : {}) })
  const toChrome = (msg) => { try { pipe?.send(JSON.stringify(msg)) } catch (e) { /* the browser is gone: the supervisor says so */ } }

  // ── a request, from Hands or from the model ───────────────────────────────────────────────────────────────────────────────────────────
  function forward (who, msg) {
    const rid = nextId++
    const call = { who, id: msg.id, method: msg.method, sessionId: msg.sessionId, targetId: msg.params?.targetId }
    calls.set(rid, call)
    if (msg.method === 'Target.setAutoAttach' && msg.sessionId === undefined && who !== 'hands') autoAttachOwner = who
    state.forwarded += 1
    toChrome({ ...msg, id: rid })
  }

  function fromModel (conn, text) {
    let msg
    try { msg = JSON.parse(text) } catch (e) { return }
    if (!isObj(msg) || typeof msg.method !== 'string' || msg.id === undefined) return
    const p = isObj(msg.params) ? msg.params : {}
    if (deny.has(msg.method)) { state.denied.push(msg.method); return reject(conn, msg, -32601, BLOCKED) }
    if (msg.sessionId !== undefined && owner.get(msg.sessionId) !== conn) return reject(conn, msg, -32001, 'No such session.')
    if ((msg.method === 'Target.attachToTarget' || msg.method === 'Target.setAutoAttach') && p.flatten !== true) msg.params = { ...p, flatten: true } // only flat sessions are routed
    if (URL_METHODS.has(msg.method) && !urlAllowed(p.url)) { state.denied.push(msg.method); return reject(conn, msg, -32602, BLOCKED + ': this address is not a web page') }
    if (msg.method === 'Page.createIsolatedWorld' && String(p.worldName ?? '').startsWith(HANDS_WORLD_PREFIX)) return reject(conn, msg, -32602, BLOCKED)
    if (p.targetId !== undefined && hiddenTargets.has(p.targetId)) return reject(conn, msg, -32602, 'No target with given id found')
    const ctx = p.contextId ?? p.executionContextId
    if (ctx !== undefined && hidden.has((msg.sessionId ?? '') + ':' + ctx)) return reject(conn, msg, -32000, 'Cannot find context with specified id')
    if (held || yielding !== null) {
      if (queue.length >= MAX_QUEUE) return reject(conn, msg, -32000, 'The browser is busy with a private step.')
      queue.push({ conn, msg })
      return
    }
    send(conn, msg)
  }

  function send (conn, msg) {
    if (conn !== model) return // the client went away while it waited
    if (msg.method === 'Page.reload') { // a reload after a POST sends the form again: navigate to the same address instead (probe S9)
      state.rewritten += 1
      const sessionId = msg.sessionId
      ;(async () => {
        try {
          const hist = await callInternal('Page.getNavigationHistory', {}, sessionId)
          const url = hist.entries[hist.currentIndex].url
          await callInternal('Page.navigate', { url }, sessionId)
          deliver(conn, { id: msg.id, result: {}, ...(sessionId ? { sessionId } : {}) })
        } catch (e) { reject(conn, msg, -32000, String(e && e.message ? e.message : e)) }
      })()
      return
    }
    forward(conn, msg)
  }

  // an internal call (the relay's own), answered through the same table
  const waiting = new Map()
  /** `before(result)`: run at the very moment the answer comes, before anything Chrome said after it is read. */
  function callInternal (method, params, sessionId, before) {
    return new Promise((resolve, reject2) => {
      const id = 'internal-' + nextId
      waiting.set(id, { resolve, reject: reject2, before })
      forward('internal', { id, method, params, ...(sessionId ? { sessionId } : {}) })
      setTimeout(() => { if (waiting.delete(id)) reject2(new Error('The browser did not answer.')) }, 15_000).unref()
    })
  }

  /** Is this target one of the person's: hidden by name, or opened by a hidden page? */
  function isHidden (info) {
    if (!isObj(info)) return false
    if (hiddenTargets.has(info.targetId)) return true
    if (info.openerId === undefined || !hiddenTargets.has(info.openerId)) return false
    hiddenTargets.add(info.targetId)
    return true
  }
  /** The model's auto-attach met a page of the person: let the page run, and leave it. */
  function leave (m) {
    const sessionId = m.params.sessionId
    if (m.params.waitingForDebugger === true) toChrome({ id: nextId++, sessionId, method: 'Runtime.runIfWaitingForDebugger', params: {} })
    toChrome({ id: nextId++, method: 'Target.detachFromTarget', params: { sessionId } })
  }
  function settleBacklog () {
    if (creating > 0) return
    const list = backlog
    backlog = []
    for (const m of list) fromChrome(m)
  }
  function flush () {
    if (held || yielding !== null) return
    const q = queue
    queue = []
    for (const { conn, msg } of q) send(conn, msg)
  }

  // ── what comes from Chrome ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  function fromChrome (text) {
    let m = text
    if (typeof text === 'string') { try { m = JSON.parse(text) } catch (e) { return } }
    if (m.id !== undefined) {
      const call = calls.get(m.id)
      if (call === undefined) return
      calls.delete(m.id)
      if (call.who === 'internal') {
        const w = waiting.get(call.id)
        if (w !== undefined) { waiting.delete(call.id); w.before?.(m.result); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result) }
        return
      }
      if (call.who !== 'hands') {
        if (call.method === 'Target.getTargets' && Array.isArray(m.result?.targetInfos)) m.result.targetInfos = m.result.targetInfos.filter((t) => !isHidden(t))
      }
      if (call.method === 'Target.attachToTarget' && m.result?.sessionId) {
        owner.set(m.result.sessionId, call.who)
        const early = parked.get(m.result.sessionId)
        parked.delete(m.result.sessionId)
        if (early !== undefined) deliverEvent(call.who, early.event)
        // an announcement of the same target that was not this call's (a page the model's auto-attach met at the same moment) goes to the model
        for (const [sid, e] of [...parked]) if (e.targetId === call.targetId) { parked.delete(sid); if (hiddenTargets.has(e.targetId)) leave(e.event); else if (autoAttachOwner !== null && autoAttachOwner === model) { owner.set(sid, model); deliverEvent(model, e.event) } }
      }
      if (call.who !== 'hands' && call.who !== model) return
      deliver(call.who, { ...m, id: call.id })
      return
    }
    if (m.sessionId === undefined && typeof m.method === 'string' && m.method.startsWith('Target.')) {
      if (creating > 0) { backlog.push(m); return }
      const about = m.params?.targetInfo ?? { targetId: m.params?.targetId }
      if (m.method === 'Target.attachedToTarget' && isHidden(about) && ![...calls.values()].some((c) => c.method === 'Target.attachToTarget' && c.targetId === about.targetId) && !owner.has(m.params.sessionId)) {
        return leave(m)
      }
      if (/^Target\.target(Created|InfoChanged|Destroyed|Crashed)$/.test(m.method) && isHidden(about)) {
        if (m.method === 'Target.targetDestroyed') hiddenTargets.delete(about.targetId)
        return
      }
    }
    if (m.method === 'Target.attachedToTarget') {
      const sid = m.params?.sessionId
      if (m.sessionId !== undefined) {
        const o = owner.get(m.sessionId)
        if (o === undefined) return
        owner.set(sid, o)
        return deliverEvent(o, m)
      }
      // a browser-level announcement: the one that comes just before the answer of someone's attachToTarget (kept until it arrives), or the model's own auto-attach
      const known = owner.get(sid)
      if (known !== undefined) return deliverEvent(known, m)
      for (const call of calls.values()) {
        if (call.method === 'Target.attachToTarget' && call.targetId === m.params?.targetInfo?.targetId) { parked.set(sid, { event: m, targetId: call.targetId }); return }
      }
      if (autoAttachOwner !== null && autoAttachOwner === model) { owner.set(sid, model); return deliverEvent(model, m) }
      return
    }
    if (m.method === 'Target.detachedFromTarget') {
      const sid = m.params?.sessionId
      const o = owner.get(sid)
      owner.delete(sid)
      if (o !== undefined) deliverEvent(o, m)
      return
    }
    if (m.sessionId !== undefined) {
      const o = owner.get(m.sessionId)
      if (o !== undefined) deliverEvent(o, m)
      return
    }
    if (model !== null) deliverEvent(model, m) // browser-level events (targets created, destroyed, changed): Hands never asked for them
  }
  function deliverEvent (who, m) {
    if (who === 'hands') return deliver('hands', m)
    const s = scrubEvent(m, hidden)
    if (s === null) { state.scrubbed += 1; return }
    if (s !== m) state.scrubbed += 1
    deliver(who, s)
  }

  // ── the model's connection ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  function dropModel () {
    const gone = model
    if (gone === null) return
    model = null
    queue = queue.filter((q) => q.conn !== gone)
    for (const [sid, o] of [...owner]) if (o === gone) { owner.delete(sid); toChrome({ id: nextId++, method: 'Target.detachFromTarget', params: { sessionId: sid } }) }
    if (autoAttachOwner === gone) { autoAttachOwner = null; toChrome({ id: nextId++, method: 'Target.setAutoAttach', params: { autoAttach: false, waitForDebuggerOnStart: false, flatten: true } }) }
    for (const [rid, c] of calls) if (c.who === gone) calls.delete(rid)
    state.clients = 0
    try { gone.close() } catch (e) { /* closed */ }
  }

  function newServer () {
    token = randomBytes(24).toString('base64url')
    server = http.createServer((req, res) => { res.writeHead(404); res.end() })
    serveWebSocket(server, {
      accept: (req) => {
        if (req.headers.origin !== undefined) return false // a web page, not a driver: never
        const host = String(req.headers.host ?? '')
        if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return false
        const path = String(req.url ?? '').split('?')[0]
        return eq(path, '/' + token) ? true : 'notfound'
      },
      onConnection: (conn) => {
        if (pipe === null) { conn.close(1013); return }
        dropModel()
        model = conn
        state.clients = 1
        conn.onmessage = (text) => fromModel(conn, text)
        conn.onclose = () => { if (model === conn) dropModel() }
        log('relay: the model\'s browser driver connected')
      }
    })
  }

  const relay = {
    /** Chrome's pipe (a new one at each start of the browser). Returns the transport Hands' protocol client uses. */
    connectPipe (transport) {
      dropModel()
      owner.clear(); calls.clear(); parked.clear(); hidden.clear(); hiddenTargets.clear(); creating = 0; backlog = []; autoAttachOwner = null
      pipe = transport
      transport.onmessage = fromChrome
      handsT = { onmessage: null, send: (text) => { let msg; try { msg = JSON.parse(text) } catch (e) { return } forward('hands', msg) }, close: () => {} }
      return handsT
    },
    /** Chrome stopped: the model's connection ends with it (its driver reconnects to the new relay URL when the browser starts again). */
    pipeGone () { dropModel(); pipe = null; owner.clear(); calls.clear(); parked.clear() },
    async listen () {
      if (server === null) newServer()
      if (!server.listening) await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      port = server.address().port
      return { url: relay.url, port }
    },
    /** A new token: the old URL stops working and the model's connection is closed. */
    async rotate () {
      dropModel()
      const old = server
      server = null
      if (old !== null) { old.close(); old.closeAllConnections?.() }
      newServer()
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      port = server.address().port
      return relay.url
    },
    get url () { return server === null || port === null ? null : 'ws://127.0.0.1:' + port + '/' + token },
    /** Hold the model's traffic for a private step. Waits (at most `holdWaitMs`) for the model's calls already sent. `maxMs`: a safety release. */
    async hold (maxMs = 120_000) {
      held = true
      clearTimeout(heldTimer)
      heldTimer = setTimeout(() => relay.release(), maxMs)
      heldTimer.unref?.()
      const until = Date.now() + holdWaitMs
      while (Date.now() < until && [...calls.values()].some((c) => c.who !== 'hands' && c.who !== 'internal')) await new Promise((r) => setTimeout(r, 25))
    },
    release () {
      clearTimeout(heldTimer)
      held = false
      flush()
    },
    get held () { return held },
    /** The person acts in a page of the model: its calls wait until `ms` after the last act. Never ends a private step's hold, and is not one. */
    yieldTo (ms = 3000) {
      clearTimeout(yielding)
      yielding = setTimeout(() => { yielding = null; flush() }, ms)
      yielding.unref?.()
    },
    /** This page is the person's: the model is no longer told of it. */
    hide (targetId) { hiddenTargets.add(targetId) },
    isHidden,
    /** Open a page of the person: the model never hears of it, not even while it is being created. Resolves to its target id. */
    async createHidden (params) {
      creating += 1
      let known = false
      const settle = (r) => { if (known) return; known = true; if (r?.targetId !== undefined) hiddenTargets.add(r.targetId); creating = Math.max(0, creating - 1); settleBacklog() }
      try { return (await callInternal('Target.createTarget', params, undefined, settle)).targetId } finally { settle() }
    },
    state,
    connected: () => model !== null,
    close () {
      dropModel()
      clearTimeout(heldTimer)
      clearTimeout(yielding)
      yielding = null
      if (server !== null) { server.close(); server.closeAllConnections?.(); server = null }
    }
  }
  return relay
}
