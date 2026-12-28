// The screens of « To approve » (screens/approvals.html, approvals.js): served by the same rule as the others, what they name exists, and what protects an answer holds: a real click, the value of the text that was
// drawn, one request at a time. The page of kybernos-cloud shows them, and keeps its own when this bundle is not there.
//
//   node packages/kybernos-db/test-approvals-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-approvals-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { ALONE } = await import('./screen-comments.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('approvals.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const ours = src('approvals.js')

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'approvals.html?app=approvals&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-3), ['approvals.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'approvals.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'approvals.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, every icon and every action exists', () => {
  assert.doesNotThrow(() => new Script(scripts.map(src).join('\n;\n')))
  const all = scripts.map(src).join('\n')
  const icons = new Set([...all.matchAll(/["']([a-z0-9-]+)["']: ?["']</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\bic\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g)].map((m) => m[1]))
  assert.ok(asked.size > 5)
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
  const named = new Set([...ours.matchAll(/data-a="(ap[a-z0-9]+)[:"]/g), ...ours.matchAll(/btnS\('(ap[a-z0-9]+):/g)].map((m) => m[1]))
  assert.deepEqual([...named].sort(), ['apchat', 'apno', 'apno2', 'aprule', 'apseen', 'apstop', 'apturn', 'apyes'])
  assert.deepEqual([...named].filter((a) => !new RegExp('\\bA\\.' + a + ' =|[\\s{]' + a + ': ').test(ours)), [])
})

test('it asks only for the routes of the one thread, and every refusal of it has a sentence', () => {
  const host = read('../kybernos-cloud/index.js')
  for (const p of ['', '/answer', '/stop', '/rules']) assert.ok(host.includes("'/kybernos-cloud/approvals" + p + "'"), p)
  assert.deepEqual([...new Set([...ours.matchAll(/apAct\('([^']+)'/g)].map((m) => m[1]))].sort(), ['/answer', '/rules', '/stop'])
  assert.equal([...ours.matchAll(/\bfetch\(/g)].length, 1)
  const have = between(ours, 'const apFailed', '}[code]')
  for (const code of ['late', 'changed', 'not_from_page', 'unreachable', 'forbidden']) assert.match(have, new RegExp(code + ': fe\\('))
})

test('an approval needs a real click, not one meant for the request before, and carries the value drawn with the text', async () => {
  const sent = []; const next = []
  const AP = { moved: { at: Date.now() - 5000 } }
  const approve = runInNewContext(between(ours, 'const AP_STILL', ';') + ';' + between(ours, 'const apApprove', '\n') + ';apApprove', { AP, Date, apRow: (k) => (k === 'sends:1' ? {} : undefined), apAct: async (path, body) => { sent.push([path, body.decision, body.nonce]); return {} }, apNext: (k) => next.push(k) })
  const el = { dataset: { n: 'read-this' } }
  await approve('sends:1', 'allowed', el, { isTrusted: false })
  await approve('sends:1', 'allowed', el, undefined)
  await approve('sends:gone', 'allowed', el, { isTrusted: true })
  AP.moved.at = Date.now()
  await approve('sends:1', 'allowed', el, { isTrusted: true })
  assert.deepEqual(sent, [])
  AP.moved.at = Date.now() - 5000
  await approve('sends:1', 'allowed_turn', el, { isTrusted: true })
  assert.deepEqual([sent, next], [[['/answer', 'allowed_turn', 'read-this']], ['sends:1']])
  assert.equal(ours.split('data-n="${h(i.nonce)}"').length, 3, 'both buttons hold the value of what is on screen')
})

test('no gesture answers several requests: no selection, no board to drag on, no status to change', () => {
  assert.match(ours, /d\.off = \['dashboard', 'kanban'\]/)
  assert.match(ours, /f\.ro = true/)
  assert.match(ours, /bulk = \(\) => \{ S\.sel\.clear\(\); draw\(\); \}/)
  assert.match(between(ours, 'function apTidy', '\n}'), /\.lr \.cb input/)
})

test('its chat tells Kaby that only the person answers', () => {
  assert.match(ALONE.approvals('To approve'), /never approve, refuse or stop a request/)
})

test('the page of kybernos-cloud shows these screens, waits a second for them, and keeps its own without them', () => {
  const client = read('../kybernos-cloud/client.js')
  const block = client.slice(client.indexOf("const APPROVALS_ID = 'approvals'"), client.indexOf('// <join-link:begin>'))
  const h = (type, props, ...kids) => ({ type, props, kids })
  const run = (window, tries) => {
    const React = { useState: (v) => [tries === undefined ? (typeof v === 'function' ? v() : v) : { ...v(), tries }, () => {}], useEffect () {}, useRef: (v) => ({ current: v }), useCallback: (f) => f }
    const got = new Function('React', 'h', 'pageHead', 'window', block + '\nreturn makeApprovals')(React, h, () => null, window)({ lang: () => 'en', call: async () => ({}) })
    return { got, el: got.Page({ chat: 'kit' }) }
  }
  const Approvals = () => null; const dots = []
  const there = run({ __KB_TABLES__: { Approvals }, __KB_MENU_STATE__: { set: (...a) => dots.push(a) } }).el
  assert.deepEqual([there.type, there.props.chat], [Approvals, 'kit'])
  there.props.onWaiting(3)
  assert.deepEqual(dots, [['approvals', { need: 3 }]])
  assert.equal(run({}).el.type, 'p')
  const alone = run({}, 10)
  assert.equal(alone.el.type, alone.got.Plain)
  const db = read('./client.js')
  assert.match(db, /openRow: openRowOf, modules: moduleSeam, Approvals: Page\.Approvals, Agents: Page\.Agents, Skills: Page\.Skills \}\)/)
  assert.match(db, /onWaiting !== null && Number\.isInteger\(e\.data\.kbScreenWaiting\)/)
})
