// A public link to a file that looks like it holds a secret (recette SH-06): what the cloud host does with the server's warning.
//   node packages/kybernos-cloud/test-share-secrets.mjs
//
// A fake server that answers POST /v1/shares as the real one does since the fix: `409 share_has_secrets` with the `kinds` found (never the
// values) unless the request carries `acknowledge_secrets: true`. What is proven:
//   - the host hands the page the refusal and the kinds, so the sheet can say what it saw and offer « Share anyway »;
//   - `acknowledge_secrets` is sent only as the boolean true, and only when the page asked for it;
//   - the warnings of a link that was made (an e-mail address) reach the page.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asBrowser } from './lib-session-routes-test.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

const WS = '01a11cce-434d-7264-86d5-8335899c833f'
const TOKEN = 'kyd_' + 'n'.repeat(40)
const seen = []
const api = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    const body = raw === '' ? null : JSON.parse(raw)
    seen.push({ method: req.method, url: req.url, body })
    const send = (status, payload) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload)) }
    const url = req.url.split('?')[0]
    if (url === '/v1/models') return send(200, { data: [] })
    if (url === '/v1/shares' && req.method === 'POST') {
      if (body.resource_id === 'mail-only') return send(200, { ok: true, share: { slug: 'm'.repeat(22), audience: 'link' }, warnings: ['email_address'] })
      if (body.acknowledge_secrets !== true) return send(409, { error: 'share_has_secrets', message: 'This file looks like it holds a secret.', kinds: ['openai_key', 'github_pat', 'email_address'] })
      return send(200, { ok: true, share: { slug: 's'.repeat(22), audience: 'link' }, warnings: ['openai_key', 'github_pat', 'email_address'] })
    }
    return send(404, { error: 'not_found', message: 'No such route.' })
  })
})
await new Promise((r) => api.listen(0, '127.0.0.1', r))
const API = 'http://127.0.0.1:' + api.address().port

const home = mkdtempSync(join(tmpdir(), 'kb-share-secrets-'))
const stateFile = join(home, 'kybernos-cloud.json')
process.env.DSH_HOME = home
process.env.KYBERNOS_CLOUD_API = API
delete process.env.KYBERNOS_CLOUD_STATE
delete process.env.KYBERNOS_SERVERS_FILE
process.env.KYBERNOS_CLOUD_KYBERS = mkdtempSync(join(tmpdir(), 'kb-share-secrets-kybers-'))
writeFileSync(stateFile, JSON.stringify({ token: TOKEN, api: API, user: { id: 'u-1', plan: 'solo' }, workspaces: [{ id: WS, name: 'Mine' }], active_workspace_id: WS }), { mode: 0o600 })
const settingsStore = {}
const credentialStore = new Map()
const fakeSettings = { async mutate() { return { ok: true } } }
const fakeCredentials = { async set(ref, v) { credentialStore.set(ref, v) }, async unset(ref) { credentialStore.delete(ref) }, async resolve(ref) { return credentialStore.has(ref) ? { value: credentialStore.get(ref) } : undefined } }
const routes = new Map()
const fakeTools = { register: () => () => {} }
const fakePrompt = { context: () => {} }
const ctx = {
  systemPrompt: fakePrompt,
  tools: fakeTools,
  get: (name) => (name === 'webServer' ? { register: (r) => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } } : name === 'settings' ? fakeSettings : name === 'credentials' ? fakeCredentials : name === 'tools' ? fakeTools : name === 'systemPrompt' ? fakePrompt : undefined),
  inject: (_l, cb) => cb(ctx),
  effect: (fn) => { fn() },
  on: () => {},
}

const mod = await import('./index.js')
mod.MEMORY_TUNING.writeRefreshMs = -1
mod.MEMORY_TUNING.tickMs = 3600000
mod.apply(ctx)

const fakeRes = () => ({ status: 0, body: null, writeHead(s) { this.status = s }, end(p) { this.body = p === undefined || p === '' ? null : JSON.parse(p) } })
const hit = async (path, method, body) => {
  const handler = routes.get(path.split('?')[0])
  assert.ok(handler !== undefined, 'route missing: ' + path)
  const res = fakeRes()
  const req = asBrowser(path, { method, url: path, headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' }, socket: { localPort: 3080, remoteAddress: '127.0.0.1' }, async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) } })
  await handler(req, res)
  return res
}

const posted = () => seen.filter((c) => c.url === '/v1/shares' && c.method === 'POST')

console.log('a file that looks like it holds a secret')
{
  const r = await hit('/kybernos-cloud/shares/set', 'POST', { resource_type: 'artifact', resource_id: 'with-keys', audience: 'link' })
  check('the page gets the refusal by its name and the 409', r.body.ok === false && r.body.error === 'share_has_secrets' && r.body.status === 409, JSON.stringify(r.body))
  check('and the kinds found, to say them in plain words', JSON.stringify(r.body.kinds) === JSON.stringify(['openai_key', 'github_pat', 'email_address']), JSON.stringify(r.body))
  check('nothing was acknowledged for the person', posted().at(-1).body.acknowledge_secrets === undefined, JSON.stringify(posted().at(-1).body))
}

console.log('« Share anyway »')
{
  const odd = await hit('/kybernos-cloud/shares/set', 'POST', { resource_type: 'artifact', resource_id: 'with-keys', audience: 'link', acknowledge_secrets: 'yes' })
  check('a value that is not the boolean true acknowledges nothing', odd.body.ok === false && posted().at(-1).body.acknowledge_secrets === undefined, JSON.stringify(posted().at(-1).body))
  const r = await hit('/kybernos-cloud/shares/set', 'POST', { resource_type: 'artifact', resource_id: 'with-keys', audience: 'link', acknowledge_secrets: true })
  check('true is sent as true, and the link is made', r.body.ok === true && r.body.share.slug === 's'.repeat(22) && posted().at(-1).body.acknowledge_secrets === true, JSON.stringify(r.body))
  check('the warnings come with it', Array.isArray(r.body.warnings) && r.body.warnings.includes('openai_key'), JSON.stringify(r.body))
}

console.log('an e-mail address alone')
{
  const r = await hit('/kybernos-cloud/shares/set', 'POST', { resource_type: 'artifact', resource_id: 'mail-only', audience: 'link' })
  check('the link is made and the page is told what was seen', r.body.ok === true && JSON.stringify(r.body.warnings) === JSON.stringify(['email_address']), JSON.stringify(r.body))
}

await new Promise((r) => api.close(r))
rmSync(home, { recursive: true, force: true })
console.log('\n' + (failed === 0 ? 'all checks OK' : failed + ' check(s) failed'))
process.exit(failed === 0 ? 0 : 1)
