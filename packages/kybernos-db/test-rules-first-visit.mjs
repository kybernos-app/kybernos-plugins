// A title alone cannot distinguish the loaded Rules page from a failed first visit.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import vm from 'node:vm'

const source = readFileSync(new URL('./screens/rules.js', import.meta.url), 'utf8')

function screen(lang, replies) {
  const calls = [], timers = [], renders = []
  const PARTS = { after: [], tail: {} }, S = { page: 'home', dt: 'Bug' }
  const visit = async page => {
    S.page = page
    PARTS.after.forEach(fn => fn())
    await setImmediate()
  }
  vm.runInNewContext(source, {
    PARTS, S, APP: { id: 'alm', rules: ['bug'] }, LANG: lang, DB: 'fixture',
    QS: new URLSearchParams(), A: {}, document: { addEventListener() {} }, openDock() {},
    // Keep the delayed preload and poll from racing the first assertion.
    setTimeout: fn => timers.push(fn), setInterval: fn => timers.push(fn), typing: () => false,
    kt: (fr, en) => lang === 'fr' ? fr : en, why: () => 'offline',
    norm: String, h: String, numF: String, ic: () => '', btnS: () => '',
    moduleHeader: ({ title, actions }) => `<header>${title}${actions}</header>`,
    draw: () => renders.push(PARTS.pages.rules()),
    api: async (method, path, body) => {
      calls.push([method, path, { ...body }])
      return replies.shift()
    }
  }, { filename: 'screens/rules.js' })
  return { calls, visit, renders, timers }
}

const ready = html => /id="rq"/.test(html) && /data-a="radd"[^>]*>/.test(html) &&
  !/data-a="radd"[^>]*disabled|role="status"/.test(html)
const empty = () => ({ ok: true, runs: [], rules: [] })

for (const lang of ['en', 'fr']) {
  test(`Rules ${lang}: first visit and return render their own responses`, async () => {
    const draft = { id: 'qa', title: 'Review', status: 'draft', card: { phrase: 'Check the file', spec: { eff: 'guide' } } }
    const ui = screen(lang, [empty(), { ...empty(), rules: [draft] }])
    const request = op => ['POST', '/rules', { op, app: 'alm', lang }]
    await ui.visit('rules')
    assert.deepEqual(ui.calls, [request('open')])
    assert.ok(ready(ui.renders[0]))
    assert.match(ui.renders[0], lang === 'fr' ? /Aucune règle/ : /No rule yet/)
    await ui.visit('home')
    await ui.visit('rules')
    assert.deepEqual(ui.calls, [request('open'), request('list')])
    assert.ok(ready(ui.renders[1]))
    assert.match(ui.renders[1], /data-a="rule:qa"/)
    assert.match(ui.renders[1], /Check the file/)
  })

  test(`Rules ${lang}: a failed first render is not a loaded empty page`, async () => {
    const ui = screen(lang, [{ ok: false }, empty()])
    await ui.visit('rules')
    const first = ui.renders[0]
    assert.match(first, /offline/)
    assert.match(first, /data-a="radd"[^>]*disabled/)
    assert.equal(ready(first), false)
    // A later successful background read must not be used as first-visit proof.
    await ui.timers[0]()
    assert.equal(ui.calls[1][2].op, 'list')
    assert.equal(ui.renders.every(ready), false)
  })
}
