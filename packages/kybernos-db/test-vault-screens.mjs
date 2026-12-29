// Run with node packages/kybernos-db/test-vault-screens.mjs. No owner profile or real secret.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-vault-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
test.after(() => { if (home.startsWith(join(tmpdir(), 'kb-vault-screens-'))) rmSync(home, { recursive: true, force: true }) })
const read = f => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = f => read('./screens/' + f)
const page = src('vault.html')
const assets = Array.from(page.matchAll(/(?:src|href)="([\w.-]+)"/g), m => m[1])
const scripts = assets.filter(f => f.endsWith('.js'))
const own = scripts.filter(f => f.startsWith('vault')).map(src).join('\n')
const get = async (file, headers = browserHeaders()) => {
  let status = 200, body
  const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }
  await screensHandler()({ method: 'GET', url: SCREENS_ROUTE + file, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res)
  return { status, body }
}

test('Vault and all dependencies are served only behind the browser session', async () => {
  for (const f of ['vault.html?app=vault&lang=fr', ...assets]) {
    assert.equal((await get(f, {})).status, 401, f)
    const r = await get(f)
    assert.equal(r.status, 200, f)
    assert.ok(r.body.length, f)
  }
  assert.equal((await get('vault-private.js')).status, 404)
})
test('the same kit runs as one document with no duplicate globals, remote code or fixtures', () => {
  assert.ok(scripts.includes('kit.js') && assets.includes('kit.css'))
  assert.deepEqual(scripts.slice(-2), ['kaby.js', 'comment.js'])
  assert.doesNotMatch(page, /<script>|https?:|\son[a-z]+=/)
  new Script(scripts.map(src).join('\n;\n'))
  assert.doesNotMatch(own, /localStorage|sessionStorage|console\.|pay\/(?:approve|cancel)|\bausize\b|\binnerHTML\s*=.*\.(?:value|kit|code)\b/)
})
test('the launcher opens a dedicated screen only with both plugins and otherwise keeps Settings', () => {
  const core = read('../../sources/kybernos-plugin-client/13-team-skills.js')
  const window = {}, selected = []
  const open = runInNewContext(core.slice(core.indexOf('const kbVaultScreens ='), core.indexOf('ctx.effect', core.indexOf('const kbVaultScreens ='))) + ';kbOpenVault', { window, document: { querySelector: () => null }, set: s => selected.push(s.view) })
  assert.equal(open(), false)
  window.__KB_TABLES__ = { Vault () {} }
  assert.equal(open(), false)
  window[Symbol.for('kybernos.vaultScope')] = () => {}
  assert.equal(open(), true)
  assert.deepEqual(selected, ['vault'])
  assert.match(read('client.js'), /Vault: Page\.Vault/)
  assert.match(core, /s\.view === 'vault'\) return h\(KbVaultView/)
})
test('read-only clients never issue a POST and errors do not echo private content', async () => {
  const core = src('vault.js'), VLT = { readonly: true }, calls = []
  const call = runInNewContext(core.slice(core.indexOf('const vCall ='), core.indexOf('const vUnavailable =')) + '; vCall', { VLT, fetch: async (url, opts) => { calls.push([url, opts.method]); return { ok: false, json: async () => ({ error: 'refused', message: 'not for display' }) } } })
  for (const action of ['add', 'reveal', 'kit', 'recover', 'remove', 'grant', 'import', 'automation-access']) assert.equal((await call(action, {})).error, 'refused_on_phone')
  assert.equal(calls.length, 0)
  VLT.readonly = false
  const r = await call('update', { name: 'example' })
  assert.deepEqual(calls, [['/kybernos-vault/update', 'POST']])
  assert.equal(r.message, undefined)
})

test('clipboard cleanup waits 30 seconds, respects newer text and handles write-only browsers', async () => {
  const forms = src('vault-forms.js')
  const expire = runInNewContext(forms.slice(forms.indexOf('const vExpireCopy ='), forms.indexOf('const vConfirmField =')) + '; vExpireCopy')
  for (const [current, expected] of [['original', ['']], ['newer', []], [null, ['']]]) {
    const writes = []
    await expire({ readText: async () => { if (!current) throw Error('denied'); return current }, writeText: async value => writes.push(value) }, 'original', (f, delay) => { assert.equal(delay, 30000); return f() })
    assert.deepEqual(writes, expected)
  }
})

test('a legacy limit is visible and can only be removed after confirming; no payment is executed', async () => {
  const items = src('vault-items.js'), A = {}, VLT = { readonly: false }, card = { kind: 'card', name: 'Example', id: 'one', updatedAt: 42, payMode: 'auto', autoLimit: 20, currency: 'EUR' }
  let confirm, write
  const render = runInNewContext(items.slice(items.indexOf('const vPaymentPage ='), items.indexOf('PARTS.page.sec =')) + '; vPaymentPage', {
    A, VLT, vItem: () => card, h: s => s, vItemsText: (_, en) => en, it: (...a) => a.join(' '), sec: (_, rows) => rows.join(' '), vSecButton: s => s,
    sure: (_t, _body, _yes, f) => { confirm = f }, vChangeAccess: (path, data) => { write = [path, data] }
  })
  assert.match(render(card), /20 EUR does not bypass chat approval vaask:one/)
  assert.match(render(card), /vacode:one/)
  assert.doesNotMatch(render({ ...card, hasCvv: true }), /vacode:one/)
  A.vaask('one'); assert.equal(write, undefined); await confirm()
  assert.deepEqual(JSON.parse(JSON.stringify(write)), ['update', { id: 'one', updatedAt: 42, secret: { payMode: 'ask', autoLimit: null, currency: null } }])
})
test('attempts are not successful sessions, edits are not displays and only uses count', () => {
  const core = src('vault.js')
  const api = runInNewContext(core.slice(core.indexOf('const vUsed ='), core.indexOf('const vRead =')) + core.slice(core.indexOf('const vLabels ='), core.indexOf('const vEventLine =')) + ';({vBy,vWhat,vState,vUsed,vSite})', { vt: (_, en) => en, URL })
  assert.equal(api.vWhat({ action: 'signin' }), 'Sign-in attempted')
  assert.equal(api.vWhat({ action: 'signin_self' }), 'Personal window opened')
  assert.equal(api.vWhat({ action: 'reveal', reason: 'owner:edit' }), 'Opened for editing')
  assert.equal(api.vState({ action: 'reveal', reason: 'owner:edit' }), 'Change')
  assert.equal(api.vBy({ action: 'use', task: 'scheduled: example' }), 'An automation')
  assert.equal(api.vSite({ action: 'use', origin: 'https://other.example', purpose: 'http GET https://api.example' }), 'api.example')
  assert.equal(api.vSite({ action: 'use', purpose: 'http GET https://api.example/path?private=1' }), '')
  assert.equal(api.vWhat({ action: 'pay', reason: 'approved · 2 EUR · stayed' }), 'Submission attempted, outcome unknown')
  assert.equal(['use','pay_prepared','pay','use','signin'].filter(action => api.vUsed({ action })).length, 2)
})
