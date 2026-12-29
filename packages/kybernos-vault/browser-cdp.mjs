// kybernos-vault — a small Chrome DevTools Protocol client over the PIPE Chrome is started with (`--remote-debugging-pipe`): messages are JSON texts ended by a NUL byte,
// written on fd 3 and read on fd 4 of the child. No port exists, so no other process can connect to it. Node built-ins only.
//
//   const cdp = new Cdp(pipeTransport(child))
//   await cdp.send('Browser.getVersion')                      // browser level
//   await cdp.send('Page.enable', {}, sessionId)              // a flat session (Target.attachToTarget { flatten: true })
//   cdp.on((message) => …)  /  await cdp.waitFor((m) => …, ms)
//
// A transport is `{ send(text), onmessage, close() }`; the relay (browser-relay.mjs) reads the same transport through `tap`, so one pipe serves Hands and the model's side.
export const SEND_TIMEOUT_MS = 30_000

export class CdpError extends Error {
  constructor (message, code) { super(message); this.code = code }
}

export class Cdp {
  constructor (transport) {
    this.t = transport
    this.id = 0
    this.pending = new Map()
    this.handlers = []
    this.closed = false
    transport.onmessage = (text) => {
      let m
      try { m = JSON.parse(text) } catch (e) { return }
      if (m.id !== undefined) {
        const p = this.pending.get(m.id)
        if (p === undefined) return
        this.pending.delete(m.id)
        clearTimeout(p.timer)
        if (m.error) p.rej(new CdpError(m.error.message, m.error.code)); else p.ok(m.result)
      } else {
        if (m.method === 'Target.detachedFromTarget') this.#leave(m.params?.sessionId)
        for (const h of [...this.handlers]) { try { h(m) } catch (e) { /* idem */ } }
      }
    }
  }

  /** A session ended: Chrome answers nothing more on it, so its calls in flight fail now and not at the end of their time. */
  #leave (sessionId) {
    for (const [id, p] of this.pending) if (sessionId !== undefined && p.sessionId === sessionId) { this.pending.delete(id); clearTimeout(p.timer); p.rej(new CdpError('The page went away.', 'detached')) }
  }

  send (method, params = {}, sessionId, timeoutMs = SEND_TIMEOUT_MS) {
    if (this.closed) return Promise.reject(new CdpError('The browser is not running.', 'closed'))
    const id = ++this.id
    const msg = { id, method, params }
    if (sessionId !== undefined && sessionId !== null) msg.sessionId = sessionId
    return new Promise((ok, rej) => {
      const timer = setTimeout(() => { this.pending.delete(id); rej(new CdpError(method + ' did not answer in time.', 'timeout')) }, timeoutMs)
      this.pending.set(id, { ok, rej, timer, sessionId })
      try { this.t.send(JSON.stringify(msg)) } catch (e) { clearTimeout(timer); this.pending.delete(id); rej(new CdpError('The browser could not be reached.', 'closed')) }
    })
  }

  /** Listen to every event; returns the function that stops listening. */
  on (fn) { this.handlers.push(fn); return () => { this.handlers = this.handlers.filter((x) => x !== fn) } }

  waitFor (predicate, ms = 8000) {
    return new Promise((ok, rej) => {
      const timer = setTimeout(() => { off(); rej(new CdpError('Timed out waiting for the browser.', 'timeout')) }, ms)
      const off = this.on((m) => { if (predicate(m)) { clearTimeout(timer); off(); ok(m) } })
    })
  }

  /** The pipe ended or the browser went away: every call in flight fails, new ones are refused. */
  end () {
    this.closed = true
    for (const [, p] of this.pending) { clearTimeout(p.timer); p.rej(new CdpError('The browser stopped.', 'closed')) }
    this.pending.clear()
  }
}

/** The pipe of a child started with `stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe']`: write on stdio[3], read on stdio[4]. */
export function pipeTransport (child) {
  const t = { send: (text) => { child.stdio[3].write(text + '\0') }, onmessage: null, close: () => {} }
  let buf = ''
  child.stdio[4].on('data', (d) => {
    buf += d.toString('utf8')
    let i
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = buf.slice(0, i)
      buf = buf.slice(i + 1)
      if (t.onmessage !== null) t.onmessage(m)
    }
  })
  child.stdio[3].on('error', () => {}) // a closed pipe is the exit event's business
  return t
}
