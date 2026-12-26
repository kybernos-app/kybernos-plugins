// The screens of Invoicing, Expenses, Bank and VAT (screens/money*.js): what they name exists, what only the host writes is never typed, every button does something, and every refusal has its words.
//
//   node packages/kybernos-db/test-money-screens.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { makeService } from './agent/service.mjs'
import { pathsOf } from './modules/host.mjs'
import { MONEY, installShipped } from './modules/shipped.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-money-screens-'))
test.after(() => rmSync(home, { recursive: true, force: true }))
const src = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8')
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const FILES = ['money.js', 'money-invoice.js', 'money-services.js', 'money-expense.js', 'money-bank.js', 'money-books.js']
const code = FILES.map((f) => src('screens/' + f)).join('\n')
const objects = (() => {
  const service = makeService({ dir: join(home, 'dbs') })
  let on
  for (const id of MONEY) { on = installShipped(service, { id, snapshots: pathsOf(service.dir).snapshots }); assert.equal(on.ok, true, JSON.stringify(on)) }
  const all = Object.fromEntries(service.byId(on.db).db.objects().map((o) => [o.key, o]))
  service.close()
  return all
})()
const page = runInNewContext(between(src('screens/money.js'), '  Object.assign(FR', '  /* ---------- the core of the host') + ';({ LAY, CALC, REFUSALS })', { FR: {}, LAY: {}, CALC: {}, REFUSALS: {}, mkt: (fr) => fr, Object })
/** The name a screen gives to a field whose key is taken (model.js). */
const real = (k) => (k === 'name_' ? 'name' : k)

test('the screens name fields and states that the modules have', () => {
  for (const [key, l] of Object.entries(page.LAY)) {
    assert.ok(objects[key], key)
    const has = [...objects[key].fields.map((f) => f.key), ...(page.CALC[key] ?? []).map(([k]) => '%' + k), 'creation']
    const named = [...l.main?.flat() ?? [], ...(l.secs ?? []).flatMap((s) => s[2].flat()), ...l.cols ?? [], ...l.std ?? [], ...l.fixed ?? [], ...l.unseen ?? [], ...l.hide ?? [], ...[l.status, l.by, l.sort].filter(Boolean)].map(real)
    assert.deepEqual(named.filter((k) => !has.includes(k)), [], key)
    if (l.done === undefined) continue
    const status = l.status ?? 'status'
    const states = status[0] === '%' ? page.CALC[key].find(([k]) => '%' + k === status)[4].map(([k]) => k) : objects[key].fields.find((f) => f.key === status).options.map((o) => o.key)
    assert.deepEqual([...l.done].filter((k) => !states.includes(k)), [], key)
  }
})

test('what only a gesture writes is never a field to type in', () => {
  const guarded = runInNewContext('(' + /const GUARDED = Object\.freeze\((\{[\s\S]*?\n\})\)/.exec(src('modules/finance.mjs'))[1] + ')')
  for (const [key, fields] of Object.entries(guarded)) if (fields !== null) assert.deepEqual([...fields].filter((f) => !page.LAY[key].fixed.includes(f)), [], key)
})

test('each button does something', () => {
  const made = new Set([...[...code.matchAll(/\bA\.(\w+) = /g)].map((m) => m[1]), ...['app.js', 'model.js', 'board.js', 'smart.js', 'display.js', 'search.js', 'comment.js', 'kaby.js'].flatMap((f) => [...src('screens/' + f).matchAll(/\bA\.(\w+) = |^ {2}(\w+)(?::|\()/gm)].map((m) => m[1] ?? m[2]))])
  const used = new Set([...code.matchAll(/(?:\bbtn\(['`]|data-a="|', ['`]|\), ['`])(m[a-z0-9]{2,})(?=[:'"`])/g)].map((m) => m[1]).filter((k) => !/^(mail|main|month|mois|moment|money|maintenance|match|method|missing|min|made)$/.test(k)))
  assert.ok(used.size > 45, String(used.size))
  assert.deepEqual([...used].filter((k) => !made.has(k) && !Object.hasOwn(page.LAY, k)), [])
})

test('each refusal of the host is said in the words of the page', () => {
  const told = new Set([...code.matchAll(/\b(?:y|x)\.error === '(\w+)'/g)].map((m) => m[1]))
  const codes = new Set(['modules/finance-acts.mjs', 'modules/finance.mjs', 'connect/service.mjs', 'connect/billit.mjs'].flatMap((f) => [...src(f).matchAll(/\b(?:refuse|no|fail)\('([a-z_]+)'/g)].map((m) => m[1])))
  assert.ok(codes.size > 50, String(codes.size))
  // these are said by the engine for every app
  assert.deepEqual([...codes].filter((c) => !Object.hasOwn(page.REFUSALS, c) && !told.has(c) && !['forbidden', 'published'].includes(c)), [])
})

test('each icon exists, each block of a home page is drawn, and the files load in order', () => {
  const icons = runInNewContext(src('screens/icons.js') + '; ICONS')
  const used = [...code.matchAll(/\bic\('([a-z0-9-]+)'|\bmi\('([a-z0-9-]+)'|\bicon: '([a-z0-9-]+)'|\b(?:btn|note)\([^\n]{0,160}?, '(?:soft|dark|warn)', '([a-z0-9-]+)'/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4])
  assert.ok(used.length > 40, String(used.length))
  assert.deepEqual([...new Set(used)].filter((n) => !Object.hasOwn(icons, n)), [])
  const blocks = [...src('screens/model.js').matchAll(/'(mn_\w+)'/g)].map((m) => m[1])
  assert.ok(blocks.length > 15)
  assert.deepEqual([...new Set(blocks)].filter((k) => !new RegExp(`\\b${k}: (figure\\(|\\[)`).test(code)), [])
  const html = src('screens/index.html')
  const at = FILES.map((f) => html.indexOf(`<script src="${f}"></script>`))
  assert.ok(at.every((n) => n > 0)); assert.deepEqual(at, [...at].sort((a, b) => a - b))
  for (const f of FILES) assert.ok(src('routes.mjs').includes(`'${f.slice(0, -3)}'`), f)
})

test('a key is typed in a hidden field, and the page keeps none', () => {
  const s = src('screens/money-services.js')
  assert.equal((s.match(/id="msk" type="password" autocomplete="off"/g) ?? []).length, 2)
  assert.doesNotMatch(s, /localStorage|sessionStorage/)
})
