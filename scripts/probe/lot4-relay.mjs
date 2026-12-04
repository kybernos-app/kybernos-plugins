// Lot 4 probe: a token-guarded CDP relay. Hands owns Chrome through a PIPE (no TCP port exists); the model's Browser Use
// attaches to this relay with a WebSocket URL that carries a token. The relay forwards everything except a deny-list and
// can hold the model's traffic while Hands runs a private step. Needs the `ws` package: taken from playwright-core's bundle
// of the engine profile for the probe (a real build would depend on `ws` or write the 60 lines of RFC 6455 itself).
import http from 'node:http'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'

export const DENY = new Set(['Storage.getCookies', 'Network.getCookies', 'Network.getAllCookies', 'Storage.getStorageKeyForFrame',
  'Browser.setDownloadBehavior', 'Target.exposeDevToolsProtocol', 'Browser.grantPermissions', 'Storage.clearCookies', 'Storage.setCookies', 'Network.setCookie', 'Network.setCookies', 'Network.deleteCookies'])

export async function startRelay (handsCdp, { deny = DENY } = {}) {
  const nm = process.env.KB_PROBE_NODE_MODULES || (process.env.DSH_HOME + '/profiles/web/node_modules')
  const { wsServer: WSS } = createRequire(nm + '/x.js')('playwright-core/lib/utilsBundle')
  const token = randomBytes(18).toString('base64url')
  const server = http.createServer((q, r) => { r.writeHead(404); r.end() })
  const wss = new WSS({ server, path: '/' + token })
  const state = { held: false, queue: [], denied: [], forwarded: 0, clients: 0 }
  const mine = new Set() // sessions the model's client owns
  const exclude = new Set() // sessions Hands opened for itself: never shown to the client
  let nextId = 1_000_000; const map = new Map() // relayId -> { client, id }
  let client = null
  const raw = handsCdp.t.onmessage
  handsCdp.t.onmessage = (txt) => {
    raw(txt)
    let m; try { m = JSON.parse(txt) } catch { return }
    if (m.id !== undefined) {
      const e = map.get(m.id); if (!e) return; map.delete(m.id)
      if (m.result && m.result.sessionId && e.attach) mine.add(m.result.sessionId)
      e.client.send(JSON.stringify({ ...m, id: e.id })); return
    }
    if (m.method === 'Target.attachedToTarget') {
      const parentMine = m.sessionId ? mine.has(m.sessionId) : !exclude.has(m.params.sessionId)
      if (parentMine) mine.add(m.params.sessionId)
    }
    const isMine = m.sessionId ? mine.has(m.sessionId) : (m.method !== 'Target.attachedToTarget' || mine.has(m.params.sessionId))
    if (client && isMine) client.send(txt)
  }
  const forward = (c, msg) => {
    if (DENY_CHECK(msg)) { c.send(JSON.stringify({ id: msg.id, error: { code: -32601, message: 'blocked by Hands' }, ...(msg.sessionId ? { sessionId: msg.sessionId } : {}) })); state.denied.push(msg.method); return }
    const rid = nextId++; map.set(rid, { client: c, id: msg.id, attach: msg.method === 'Target.attachToTarget' })
    state.forwarded++
    handsCdp.t.send(JSON.stringify({ ...msg, id: rid }))
  }
  const DENY_CHECK = (msg) => deny.has(msg.method)
  wss.on('connection', (ws) => {
    client = ws; state.clients++
    ws.on('message', (d) => {
      const msg = JSON.parse(String(d))
      if (state.held) state.queue.push(() => forward(ws, msg)); else forward(ws, msg)
    })
    ws.on('close', () => { if (client === ws) client = null })
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const port = server.address().port
  return {
    url: `ws://127.0.0.1:${port}/${token}`, port, state,
    exclude: (sid) => exclude.add(sid),
    hold: () => { state.held = true }, release: () => { state.held = false; const q = state.queue.splice(0); for (const f of q) f() },
    close: () => { try { wss.close() } catch {} ; server.close(); server.closeAllConnections?.() }
  }
}
