// Live feeds from a custom MCP connector (Adaptive UI 1.2), end to end but for the screen: the real tool, the real Hands on its pipes, a real connector over HTTP on this computer.
//   node packages/kybernos-vault/test-feeds-mcp.mjs
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { createHandsClient } from './hands-client.mjs'
import { createHandsServer, serveStream } from './hands-server.mjs'
import { liveFeeds } from './index.js'
import { fileKeyStore } from './key-store.mjs'
import { answerTo, ARGS_MAX, parseMcp, valueOf } from './vault-feed-mcp.mjs'
import { parseFeed } from './vault-feeds.mjs'
import { createVaultTools, TOOLS } from './vault-tools.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500))); if (!cond) failed += 1 }
const KEY = 'mcp-key-Zx81-Qp47'

// ── a connector ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const seen = []
let level = 40
let session = 'sess-1'
let sse = false
const TOOLS_THERE = [
  ...Array.from({ length: 300 }, (_, i) => ({ name: 'filler_' + i, description: 'x'.repeat(300), annotations: { readOnlyHint: true } })), // about 100 KB: more than the model's own cap
  { name: 'set_stock', annotations: { readOnlyHint: false } },
  { name: 'silent', description: 'says nothing of what it does' },
  { name: 'get_stock', annotations: { readOnlyHint: true } },
  { name: 'get_text', annotations: { readOnlyHint: true } }
]
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    const m = raw === '' ? {} : JSON.parse(raw)
    seen.push({ verb: req.method, rpc: m.method, params: m.params, key: req.headers['x-api-key'], session: req.headers['mcp-session-id'] })
    if (req.headers['x-api-key'] !== KEY) { res.writeHead(401); res.end(); return }
    if (m.method !== 'initialize' && req.headers['mcp-session-id'] !== session) { res.writeHead(404); res.end(); return }
    if (m.id === undefined) { res.writeHead(202); res.end(); return }
    const result = m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'stock', version: '1' } }
      : m.method === 'tools/list' ? { tools: TOOLS_THERE }
        : m.params.name === 'get_stock' ? { content: [{ type: 'text', text: 'ok' }], structuredContent: { warehouse: { level }, echo: KEY } }
          : { content: [{ type: 'text', text: JSON.stringify({ level: level * 2 }) }] }
    const answer = JSON.stringify({ jsonrpc: '2.0', id: m.id, result })
    res.writeHead(200, { 'content-type': sse ? 'text/event-stream' : 'application/json', ...(m.method === 'initialize' ? { 'mcp-session-id': session } : {}) })
    res.end(sse ? 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: ' + answer + '\n\n' : answer)
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = 'http://127.0.0.1:' + server.address().port + '/mcp'

// ── the vault ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const root = mkdtempSync(join(tmpdir(), 'kb-feed-mcp-'))
const dir = join(root, 'vault')
mkdirSync(dir, { recursive: true })
const toServer = new PassThrough()
const toClient = new PassThrough()
const served = serveStream(toServer, toClient, createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')) }), 'owner')
const client = createHandsClient(toClient, toServer, { timeoutMs: 20_000 })
const entry = await client.call('add', { kind: 'apikey', name: 'Stock connector', origin: new URL(url).origin, secret: { value: KEY } })
let t = Date.now()
const logs = []
const feeds = liveFeeds({ hands: async () => client, log: (l) => logs.push(l), now: () => t })
const asked = []
let decision = 'allowed-once'
const tools = createVaultTools({ hands: async () => client, requestHttpApproval: async (r) => { asked.push(r); return decision }, chatOf: () => 'chat', feeds })
let n = 0
const run = (over) => tools.definitions[TOOLS.feed].execute({ entry: entry.id, url, inject: { where: 'header', name: 'X-API-Key' }, mcp: { tool: 'get_stock', arguments: { sku: 'A42' } }, path: 'warehouse.level', every: 15, label: 'Stock', ...over }, { callId: 'c' + (++n), agent: { id: 'chat' }, name: TOOLS.feed })

console.log('what may be asked')
{
  ok('a tool and its arguments', parseMcp({ tool: 'a.b-c', arguments: { x: 1 } }).tool === 'a.b-c' && parseMcp({ tool: 'x' }).args !== undefined)
  ok('refused: no name, odd name, arguments that are not an object, too long, an unknown key', [{}, { tool: 'a b' }, { tool: 'a', arguments: [] }, { tool: 'a', arguments: { x: 'y'.repeat(ARGS_MAX) } }, { tool: 'a', headers: {} }, null].every((m) => parseMcp(m) === null))
  const base = { inject: { where: 'header', name: 'X-API-Key' }, path: 'a', every: 15, label: 'x' }
  ok('http only for a connector on this computer', parseFeed({ ...base, url, mcp: { tool: 'a' } }).ok === true && parseFeed({ ...base, url }).ok === false && parseFeed({ ...base, url: 'http://example.com/mcp', mcp: { tool: 'a' } }).ok === false)
  ok('the answer is found in JSON, in an event stream, and not under another id', answerTo('{"id":1,"result":{}}', 1) !== null && answerTo('data: {"id":2,"result":{}}\n\n', 2) !== null && answerTo('{"id":1,"result":{}}', 2) === null && answerTo('<html>', 1) === null)
  ok('the value: structured, else JSON text, else the text', valueOf({ structuredContent: { a: 1 }, content: [] }).a === 1 && valueOf({ content: [{ type: 'text', text: '{"a":2}' }] }).a === 2 && valueOf({ content: [{ type: 'text', text: '12' }] }).text === '12')
}

console.log('refused')
{
  decision = 'rejected'
  ok('declined: the connector never hears of it', (await run()).status === 'not_approved' && seen.length === 0)
  decision = 'allowed-once'
  const w = await run({ mcp: { tool: 'set_stock', arguments: { level: 0 } } })
  ok('a tool that writes: no grant, and it was never called', w.code === 'tool_not_read_only' && feeds.list().length === 0 && !seen.some((s) => s.rpc === 'tools/call'), w)
  ok('a tool that does not say: no grant either', (await run({ mcp: { tool: 'silent' } })).code === 'tool_not_read_only')
  ok('an unknown tool: no grant', (await run({ mcp: { tool: 'nope' } })).code === 'no_such_tool' && !seen.some((s) => s.rpc === 'tools/call'))
}

console.log('a live card')
{
  asked.length = 0
  const r = await run()
  ok('approved: the grant and the card', r.ok === true && r.card.node.grant === r.feed.id, r)
  ok('the owner saw the tool, its exact arguments and the address', asked.length === 1 && ['get_stock', '{"sku":"A42"}', url].every((x) => asked[0].displayReason.fr.includes(x) && asked[0].displayReason.en.includes(x)), asked[0]?.displayReason)
  const a = await feeds.read(r.feed.id)
  ok('the number', a.points?.[0]?.v === 40, a)
  ok('the arguments sent are the ones approved', JSON.stringify(seen.at(-1).params) === '{"name":"get_stock","arguments":{"sku":"A42"}}')
  level = 41
  sse = true
  t += 15_000
  const before = seen.length
  ok('the next reading is one single call, in the same session (an event stream this time)', (await feeds.read(r.feed.id)).points.at(-1).v === 41 && seen.length === before + 1 && seen.at(-1).session === 'sess-1')
  session = 'sess-2'
  level = 42
  t += 15_000
  ok('the connector dropped the session: opened again once', (await feeds.read(r.feed.id)).points.at(-1).v === 42 && seen.at(-1).session === 'sess-2')
  ok('the key went to the connector and nowhere else', seen.every((s) => s.key === KEY) && !JSON.stringify([a, r, logs, asked.map((x) => x.displayReason), feeds.list()]).includes(KEY))
  const x = await run({ mcp: { tool: 'get_text' }, path: 'level' })
  ok('a tool that answers JSON as text', (await feeds.read(x.feed.id)).points[0].v === 84)
  const uses = await client.call('usesList', {})
  ok('every request is in the vault\'s ledger', JSON.stringify(uses).includes('live feed: Stock'))
  ok('Stop ends them', feeds.revokeChat('chat') === 2 && (await feeds.read(r.feed.id)).ended === 'unknown')
}

client.close()
served.close()
server.close()
rmSync(root, { recursive: true, force: true })
console.log(failed === 0 ? 'ALL GOOD' : failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
