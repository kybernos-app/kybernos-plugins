// The first run, played end to end on a real DOM against a stand-in host: the KB-OB-CORE and KB-OB-UI blocks of
// packages/kybernos-plugin/client.js run as they are. It holds the promises the screen makes: nothing is installed before the first request is
// sent (or « Continue »), the kit is added without being shown and never holds an automation, what fails to install does not stop the run, a replay installs nothing twice, a model is never faked, and the first screen signs a person in without a code to
// copy. Needs jsdom (KYBERNOS_JSDOM=<path of its entry> when it is not resolvable); SKIPPED otherwise.
// Usage: node scripts/test-onboarding-flow.mjs   (exit 0 = everything passes)
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadPacks } from '../packages/kybernos-plugin/domain-pack.mjs'

let JSDOM
let VirtualConsole
for (const entry of [process.env.KYBERNOS_JSDOM, 'jsdom', join(homedir(), 'kybernos-projects/kybernos-server/node_modules/jsdom/lib/api.js')]) {
  if (typeof entry !== 'string' || entry === '' || (entry.startsWith('/') && !existsSync(entry))) continue
  try { const m = await import(entry.startsWith('/') ? pathToFileURL(entry).href : entry); JSDOM = m.JSDOM || (m.default && m.default.JSDOM); VirtualConsole = m.VirtualConsole || (m.default && m.default.VirtualConsole) } catch (e) { JSDOM = undefined }
  if (JSDOM !== undefined) break
}
if (JSDOM === undefined) { console.log('SKIPPED: the first run on a DOM — jsdom not found (KYBERNOS_JSDOM=<path of its entry> plays it)'); process.exit(0) }

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(root + 'packages/kybernos-plugin/client.js', 'utf8')
const block = (name) => { const m = src.match(new RegExp('// ' + name + '-BEGIN([\\s\\S]*?)// ' + name + '-END')); if (m === null) { console.error('BLOCK ' + name + ' NOT FOUND'); process.exit(1) } return m[1] }
const body = block('KB-OB-CORE') + block('KB-OB-UI') + '\nreturn { kbObMount, kbObProbe, kbObLoadPacks, kbObText, kbObAfterRead, kbObPackText }'
const build = new Function('host', 'KB_BRAND_VIEWBOX', 'KB_BRAND_INNER', 'KB_MARKET_TEAMS', body)
const PACKS = loadPacks(root + 'packages/kybernos-plugin/domains').packs
const TEAMS = ['studencik', 'research-desk', 'inbound-closer'].map((id) => ({ id, name: id, mission: 'm', topology: 'lead', roles: [], skills: [], stages: [], icon: 'i', color: '#000000', category: 'c', tags: [] }))

let fails = 0
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) { fails++; console.log('FAIL', label, '| got', JSON.stringify(got), '| want', JSON.stringify(want)) } else console.log('ok  ', label)
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 15))
// What a person reads for a skill (« draft-outreach » → « Draft outreach »): the switches are labelled with it, the install calls carry the raw name.
const readable = (name) => { const s = String(name || '').replace(/[-_]+/g, ' ').trim(); return s === '' ? '' : s.charAt(0).toUpperCase() + s.slice(1) }
const rawName = (c) => c.body.name || (c.body.task && c.body.task.name) || c.body.id

/** One run: a page, a host that records every call, and the controls a person has. */
const run = async (opts = {}) => {
  // `navigations` counts what jsdom refuses to follow: the app's own `kybernos://signin` asked by the page.
  const navigations = []
  const virtualConsole = new VirtualConsole()
  virtualConsole.on('jsdomError', (e) => { if (/navigation/i.test(String(e.message))) navigations.push(e.message) })
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1:3080/', pretendToBeVisual: true, virtualConsole })
  const win = dom.window
  if (opts.userAgent !== undefined) Object.defineProperty(win.navigator, 'userAgent', { value: opts.userAgent, configurable: true })
  win.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  const calls = []
  const sent = []
  const posted = []
  const failing = new Set(opts.failing || [])
  const answers = {
    '/kybernos-skills/skills': () => ({ ok: true, skills: (opts.installedSkills || []).map((name) => ({ name })) }),
    '/kybernos/tasks': (b) => (b.action === 'list' ? { ok: true, tasks: (opts.installedAutos || []).map((name) => ({ name })) } : { ok: !failing.has(b.task.name) }),
    '/kybernos-skills/install': (b) => ({ ok: !failing.has(b.name) }),
    '/kybernos/domain/skill': (b) => ({ ok: !failing.has(b.name) }),
    '/kybernos/model/auto': () => ({ ok: true, switched: true, provider: 'x', model: 'm', scope: 'new' }),
    '/kybernos/onboarding/suggest': () => (opts.suggest !== undefined ? opts.suggest : { ok: false, error: 'timeout' }),
    '/kybernos/onboarding/lookup': () => (opts.lookup !== undefined ? opts.lookup : { ok: false, error: 'no-model' }),
    '/kybernos-cloud/memory/add': () => ({ ok: true, memory: { id: 5 } }),
    '/kybernos-cloud/connections/apps': () => (opts.apps !== undefined ? opts.apps.catalogue : { ok: false, offered: false }),
    '/kybernos-cloud/connections': () => (opts.apps !== undefined ? opts.apps.mine : { ok: false, offered: false }),
    '/kybernos-cloud/connections/link': (b) => (opts.apps !== undefined ? opts.apps.link(b) : { ok: false }),
    '/kybernos-cloud/connections/item?id=c1': () => (opts.apps !== undefined ? opts.apps.item() : { ok: false }),
    '/kybernos-cloud/status': () => ({ ok: true, connected: opts.ready === 'cloud', state: { models: { count: 3, cheapest: 'small' } } }),
    ...(opts.server !== undefined ? { '/kybernos-cloud/server': () => opts.server } : {}),
    ...(opts.open !== undefined ? { '/kybernos-cloud/computer/open': opts.open } : {}),
  }
  const host = {
    call: async (name, args) => {
      if (name === 'kybers/load') return { ok: true, roots: [{ kybers: (opts.installedTeams || []).map((id) => ({ id })) }] }
      calls.push({ path: name, body: args })
      return { ok: !failing.has(args.id) }
    },
  }
  const env = {
    document: win.document,
    window: win,
    fetch: async (path, init) => {
      const b = init && init.body !== undefined ? JSON.parse(init.body) : undefined
      calls.push({ path, body: b })
      const f = answers[path]
      return { json: async () => (f !== undefined ? f(b || {}) : { ok: false }) }
    },
    open: () => {},
    post: (b) => { posted.push(b); return Promise.resolve({}) },
    openSettings: () => {},
  }
  win.__KB_SEND__ = (task, done) => { sent.push(task); done('s1') }
  const looks = []
  win.__KB_THEME_APPLY__ = async (id) => { looks.push(id); return { ok: true, id } }
  if (opts.themes !== undefined) win.__KB_THEMES__ = opts.themes(posted)
  const api = build(host, '0 0 10 10', '<circle r="1"/>', TEAMS)
  const wizard = api.kbObMount(env)
  wizard.open({ lang: opts.lang || 'en', dark: false, phone: false, ready: opts.ready !== undefined ? opts.ready : null, hasCloud: true, hasLocal: false, machine: null, social: { google: false, apple: false }, ...(opts.emailCode === true ? { emailCode: true, legal: opts.legal !== undefined ? opts.legal : null } : {}), appAccount: opts.appAccount === true, ...(opts.accountEmail !== undefined ? { accountEmail: opts.accountEmail } : {}), packs: PACKS, saved: { firstRun: true, ...(opts.saved || {}) }, standalone: opts.standalone === true, kitOnly: opts.kitOnly === true, ...(opts.kitDomain !== undefined ? { kitDomain: opts.kitDomain } : {}) })
  const S = wizard.state
  const $ = (sel) => win.document.querySelector(sel)
  const $$ = (sel) => Array.from(win.document.querySelectorAll(sel))
  const text = () => (win.document.body.textContent || '').replace(/\s+/g, ' ')
  const T = (key, vars) => api.kbObText(S.lang, key, vars)
  const click = async (el) => { if (el === null || el === undefined) throw new Error('nothing to click'); el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); await settle() }
  const byText = (label) => $$('button').find((b) => (b.textContent || '').trim() === label)
  const installs = () => calls.filter((c) => c.path === '/kybernos-skills/install' || c.path === '/kybernos/domain/skill' || c.path === 'kybers/create' || (c.path === '/kybernos/tasks' && c.body.action === 'create'))
  if (S.splash && opts.keepSplash !== true) { win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await settle() }
  await settle()
  // With a model the description comes first (the mockup, 2026-12-04): « I'd rather pick from a list » shows the fields.
  const list = async () => { if ($('.kb-ob-fields') === null && $('[data-ob-list]') !== null) await click($('[data-ob-list]')) }
  const field = async (id) => { await list(); await click($('button.kb-ob-field[data-pack="' + id + '"], .kb-ob-fields [data-pack="' + id + '"]')) }
  // Who it is for, one goal ticked, « Continue »; the tools and the notifications come after when they have something to offer, and the older sections pass them.
  const goal = async (stay) => {
    if ($('[data-ob-who="me"]') !== null) await click($('[data-ob-who="me"]'))
    await click($('button.kb-ob-goal')); await click($('[data-ob-foot="goal-next"]'))
    if (stay === true) return
    if (S.history[S.history.length - 1] === 'apps') await click($('[data-ob-foot="apps-skip"], [data-ob-foot="apps-next"]:not([disabled])'))
    if (S.history[S.history.length - 1] === 'notify') await click($('[data-ob-foot="notify-no"], [data-ob-foot="notify-next"]'))
  }
  // The first request: the first idea put in the free field, then sent.
  const first = async () => { await click($('[data-ob-idea]')); await click($('[data-ob-first="send"]')) }
  // « Write my answer » with a model: a few sentences in the description box, then sent.
  const describe = async (words) => {
    const box = $('textarea[data-ob-first="aboutDraft"]')
    box.value = words
    box.dispatchEvent(new win.Event('input', { bubbles: true }))
    await click($('[data-ob-first="about-send"]')); await settle()
  }
  return { win, S, $, $$, text, T, click, byText, calls, navigations, installs, posted, sent, api, list, field, goal, first, describe, looks, close: () => wizard.close() }
}

/* ── 1. A first run signed in: no kit on screen, a free first request, the skills and team added at the send, never an automation ── */
{
  const r = await run({ ready: 'cloud' })
  eq('someone already set up gets no splash and starts on the field', [r.S.splash, r.S.history], [false, ['field']])
  await r.list()
  eq('ten fields of work are offered, read from the packs', r.$$('.kb-ob-fields [data-pack]').length, 10)
  eq('on the first step the phone Back is not the first run’s', r.$('.kb-ob').hasAttribute('data-kb-ob-back'), false)
  await r.field('edu')
  await r.goal()
  eq('two taps reach the first request', r.S.history, ['field', 'goal', 'kit'])
  eq('further on it is, to step back', r.$('.kb-ob').hasAttribute('data-kb-ob-back'), true)
  eq('the kit is not shown: no card, no switch', [r.$('.kb-ob-kit'), r.$$('button[role="switch"]').length], [null, 0])
  eq('Kaby asks for the first request in the person’s own words', r.text().includes(r.T('task.t')), true)
  const field = r.$('textarea[data-ob-first="taskDraft"]')
  const ideas = r.$$('[data-ob-idea]').map((b) => b.textContent.trim())
  eq('a free field, empty, and one to three ideas, each once', [field !== null, field.value, ideas.length >= 1 && ideas.length <= 3, new Set(ideas).size === ideas.length], [true, '', true, true])
  eq('the send waits for words', r.$('[data-ob-first="send"]').disabled, true)
  eq('nothing is installed or saved before the send', [r.installs().length, r.posted.filter((p) => p.action === 'complete').length], [0, 0])
  await r.click(r.$('[data-ob-idea]'))
  eq('an idea only fills the field', [r.$('textarea[data-ob-first="taskDraft"]').value, r.sent.length, r.installs().length], [ideas[0], 0, 0])
  await r.click(r.$('[data-ob-first="send"]'))
  await settle(); await settle()
  const done = r.installs()
  eq('the send adds the field’s skills and team without a word', [done.length > 0, done.every((c) => c.path !== '/kybernos/tasks')], [true, true])
  eq('the first run is saved once, with the field', r.posted.filter((p) => p.action === 'complete').map((p) => p.profil), ['edu'])
  eq('a new person gets the low-cost starting model', r.calls.filter((c) => c.path === '/kybernos/model/auto').map((c) => c.body.starter === true), [true])
  eq('the request is sent once, as written', r.sent, [ideas[0]])
  eq('the cards that follow the first answer wait for that chat', (r.api.kbObAfterRead(r.win.localStorage) || {}).sid, 's1')
  const kept = r.api.kbObAfterRead(r.win.localStorage)
  eq('no automation was made at the send: the kit\'s first one is offered after the answer instead, off until yes', [r.calls.filter((c) => c.path === '/kybernos/tasks' && c.body.action === 'create').length, kept.step, typeof kept.auto.cron, typeof kept.auto.name], [0, 'auto', 'string', 'string'])
}

/* ── 2. Something that cannot be added does not stop the run: it is left for the Skills page ── */
{
  const probe = await run({ ready: 'cloud' })
  await probe.field('edu'); await probe.goal(); await probe.first(); await settle(); await settle()
  const firstRaw = probe.installs().map(rawName)[0]
  eq('the first run adds something for that field', typeof firstRaw, 'string')
  const r = await run({ ready: 'cloud', failing: [firstRaw] })
  await r.field('edu'); await r.goal(); await r.first()
  await settle(); await settle()
  eq('no retry screen, the request goes out and the run is saved', [r.$('[data-ob-first="retry"]'), r.sent.length, r.posted.filter((p) => p.action === 'complete').length], [null, 1, 1])
}

/* ── 3. The computer's own sign-in: the address typed on the first screen, the code on the page above (no code to copy) ── */
{
  const legal = { terms: { version: '1', url: 'https://acme.test/terms' }, privacy: { version: '1', url: 'https://acme.test/privacy' } }
  const r = await run({ emailCode: true, legal })
  const asked = []
  r.win.__KB_SIGNIN__ = { v: 1, open: (a) => { asked.push(a) } }
  eq('the words of the first screen', [r.$('.kb-ob-bub b').textContent, r.$('.kb-ob-bub span').textContent.trim()], [r.T('hi.t'), r.T('hi.s.mail')])
  eq('Google and Apple are drawn greyed « Soon »', [...r.$$('button[data-ob-soon]')].map((b) => [b.getAttribute('data-ob-soon'), b.disabled, b.textContent.includes(r.T('si.soon'))]), [['google', true, true], ['apple', true, true]])
  eq('one field, one button, the sentence of the documents with its links, and one small link', [r.$('input[data-ob-first="mail"]') !== null, r.byText(r.T('si.go')) !== undefined, r.$$('.kb-ob-terms a').map((a) => a.getAttribute('href')), r.byText(r.T('si.key')) !== undefined], [true, true, ['https://acme.test/terms', 'https://acme.test/privacy'], true])
  eq('no drawing beside it, and no « in your browser »', [r.$$('.kb-ob-scene').length, r.text().includes(r.T('si.browser'))], [0, false])
  const send = async () => { const input = r.$('input[data-ob-first="mail"]'); input.form.dispatchEvent(new r.win.Event('submit', { bubbles: true, cancelable: true })); await settle() }
  await send()
  eq('an empty field opens nothing', asked.length, 0)
  const input = r.$('input[data-ob-first="mail"]')
  input.value = ' lea@example.test '
  input.dispatchEvent(new r.win.Event('input', { bubbles: true }))
  await send()
  eq('the page is asked for that address, the documents accepted, and no pairing is started', [asked.length, asked[0].email, asked[0].accepted, r.calls.filter((c) => c.path === '/kybernos-cloud/start').length], [1, 'lea@example.test', true, 0])
  r.win.document.dispatchEvent(new r.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle()
  eq('its keys are its own while it is open', [r.S.signing, r.S.history], [true, ['signin']])
  asked[0].onClose(); await settle()
  eq('closed: back on the first screen, the address kept', [r.S.signing, r.$('input[data-ob-first="mail"]').value.trim()], [false, 'lea@example.test'])
  await send()
  asked[1].onDone({ ok: true, connected: true, state: { user: { email: 'lea@example.test' } }, models: { count: 3 } }); await settle(); await settle()
  eq('signed in: the model is chosen and the account card says so, with the account (no way to a key without the models page)', [r.S.model, r.S.conn, r.S.history, r.$$('.kb-ob-ready').length, r.text().includes('lea@example.test'), r.text().includes(r.T('ready.key')), r.$('[data-ob-foot="later"]')], ['cloud', 'lea@example.test', ['signin'], 1, true, false, null])
  await r.click(r.$('[data-ob-foot="signed-next"]'))
  eq('« Continue » brings the first question', r.S.history, ['signin', 'field'])
  const browser = await run({ emailCode: true })
  const wants = []
  browser.win.__KB_SIGNIN__ = { v: 1, open: (a) => { wants.push(a) } }
  eq('no document published: no sentence', browser.$$('.kb-ob-terms').length, 0)
  const field = browser.$('input[data-ob-first="mail"]')
  field.value = 'a@example.test'
  field.dispatchEvent(new browser.win.Event('input', { bubbles: true }))
  field.form.dispatchEvent(new browser.win.Event('submit', { bubbles: true, cancelable: true })); await settle()
  eq('and nothing is accepted for the person', wants[0].accepted, false)
  wants[0].onBrowser(); await settle()
  eq('sent to the browser by the page: the pairing, as before', browser.calls.filter((c) => c.path === '/kybernos-cloud/start').length, 1)
  const old = await run({ emailCode: true })
  const i3 = old.$('input[data-ob-first="mail"]')
  i3.value = 'a@example.test'
  i3.dispatchEvent(new old.win.Event('input', { bubbles: true }))
  i3.form.dispatchEvent(new old.win.Event('submit', { bubbles: true, cancelable: true })); await settle()
  eq('without the page (an older Kybernos Cloud): the pairing', old.calls.filter((c) => c.path === '/kybernos-cloud/start').length, 1)
  const app = await run({ emailCode: true, userAgent: 'Mozilla/5.0 (iPhone) KybernosHost/0.1.0 (ios)' })
  eq('the phone app keeps its own doors', [app.$$('input[data-ob-first="mail"]').length, app.byText(app.T('si.email')) !== undefined], [0, true])
}

/* ── 4. Without an account: a key of one's own, no free model ── */
{
  const r = await run({ emailCode: true })
  r.win.__KB_MODELS__ = { saveKey: async () => ({ ok: true }) }
  await r.click(r.byText(r.T('si.key')))
  eq('the screen without an account offers the key, the way back and « later », nothing free', [r.text().includes(r.T('other.t')), r.text().includes(r.T('hi.s.key')), r.$$('button.kb-ob-row').map((b) => b.querySelector('b').textContent), r.byText(r.T('other.account')) !== undefined, r.byText(r.T('other.later')) !== undefined],
    [true, true, [r.T('other.key')], true, true])
  await r.click(r.$('[data-ob-first="key"]'))
  eq('the key has a page of its own: a way back, no header, no steps, no drawing', [r.$('.kb-ob-page h1').textContent, r.$$('.kb-ob-back').length, r.$$('.kb-ob-top, .kb-ob-side, .kb-ob-scene, .kb-ob-thread').length], [r.T('key.t'), 1, 0])
  eq('three services and « Other »', r.$$('.kb-ob-chip').map((c) => c.textContent.trim()), ['Anthropic', 'OpenAI', 'Google', r.T('key.more')])
  eq('it says what a key is, who charges for it and where it stays', ['key.what', 'key.pay', 'key.s'].map((k) => r.text().includes(r.T(k))), [true, true, true])
  eq('with where to find it, and the way back to the sign-in', [r.$('.kb-ob-links a') !== null, r.byText(r.T('key.signin')) !== undefined], [true, true])
  await r.click(r.$('.kb-ob-back'))
  eq('the arrow goes back one screen', [r.S.view, r.$$('.kb-ob-page').length], ['other', 0])
  await r.click(r.$('[data-ob-first="key"]'))
  await r.click(r.byText(r.T('key.signin')))
  eq('« Sign in instead » is the first screen again', [r.S.view, r.$('input[data-ob-first="mail"]') !== null], [null, true])
  await r.click(r.byText(r.T('si.key')))
  await r.click(r.byText(r.T('other.later')))
  await r.field('edu'); await r.goal()
  eq('skipped for now, the kit offers the sign-in and the other ways, no free model', [r.byText(r.T('nomodel.signin')) !== undefined, r.byText(r.T('nomodel.other')) !== undefined, r.text().includes(r.T('nomodel.free'))], [true, true, false])
  await r.click(r.byText(r.T('nomodel.signin')))
  eq('signing in from the kit stays on it', [r.S.view, r.S.history[r.S.history.length - 1], r.$('input[data-ob-first="mail"]') !== null], ['signin', 'kit', true])
}

/* ── 5. A replay installs nothing twice ── */
{
  const probe = await run({ ready: 'cloud' })
  await probe.field('edu'); await probe.goal(); await probe.first(); await settle(); await settle()
  const all = probe.installs()
  const r = await run({ ready: 'cloud', saved: { firstRun: false }, installedSkills: all.map((c) => c.body.name).filter(Boolean), installedTeams: all.filter((c) => c.path === 'kybers/create').map((c) => c.body.id), installedAutos: all.filter((c) => c.path === '/kybernos/tasks').map((c) => c.body.task.name) })
  await r.field('edu'); await r.goal(); await r.first(); await settle(); await settle()
  eq('replay: nothing is installed a second time', r.installs().length, 0)
  eq('replay: the starting model is left alone', r.calls.filter((c) => c.path === '/kybernos/model/auto').length, 0)
}

/* ── 6. The person's own field: never a faked answer ── */
{
  const none = await run()
  await none.click(none.byText(none.T('si.other')))
  await none.click(none.byText(none.T('other.later')))
  await none.click(none.byText(none.T('field.own')))
  const i0 = none.$('input[data-ob-first="fieldDraft"]')
  i0.value = 'kiné en libéral à Lyon'
  i0.dispatchEvent(new none.win.Event('input', { bubbles: true }))
  i0.form.dispatchEvent(new none.win.Event('submit', { bubbles: true, cancelable: true }))
  await settle()
  eq('without a model nothing asks the suggestion route; the packs\' keywords only offer a field', [none.calls.filter((c) => c.path === '/kybernos/onboarding/suggest').length, none.S.fieldAnswered, none.S.offer], [0, false, 'sante'])
  const slow = await run({ ready: 'cloud', suggest: { ok: false, error: 'timeout' } })
  if (slow.$('textarea[data-ob-first="aboutDraft"]') === null) await slow.click(slow.byText(slow.T('field.own')))
  eq('with a model, « Write my answer » asks for a description, not a few words', [slow.$('input[data-ob-first="fieldDraft"]'), slow.$('textarea[data-ob-first="aboutDraft"]') !== null, slow.text().includes(slow.T('desc.ask'))], [null, true, true])
  await slow.describe('Beekeeping')
  eq('model too slow: the general kit, and the person\'s words stay the label', [slow.S.field, slow.S.customField, slow.S.history[slow.S.history.length - 1]], ['general', 'Beekeeping', 'goal'])
  const yes = await run({ ready: 'cloud', suggest: { ok: true, field: 'edu', goals: [], task: null } })
  if (yes.$('textarea[data-ob-first="aboutDraft"]') === null) await yes.click(yes.byText(yes.T('field.own')))
  await yes.describe('Tutoring')
  eq('a suggested field is only offered, ON SCREEN (the description used to hide it): the person taps to accept it', [yes.S.fieldAnswered, yes.S.offer, yes.$('[data-ob-first="offer"]') !== null && yes.$('[data-ob-first="offer"]').getAttribute('data-pack')], [false, 'edu', 'edu'])
}

/* ── 6b. « Something else »: Kaby says back what it understood, and the person confirms or corrects ── */
{
  const words = 'I make solid wood furniture to order in Lyon and sell it on Etsy.'
  const r = await run({ ready: 'cloud', suggest: { ok: true, field: 'general', goals: [], task: 'Write a quote', summary: 'You make made-to-order wooden furniture and sell it online.', label: 'Furniture workshop' } })
  if (r.$('textarea[data-ob-first="aboutDraft"]') === null) await r.click(r.byText(r.T('field.own')))
  await r.describe(words)
  eq('the description is sent once, as the person wrote it', r.calls.filter((c) => c.path === '/kybernos/onboarding/suggest').map((c) => c.body.about), [words])
  eq('Kaby says back what it understood and asks, nothing picked yet', [r.text().includes('You make made-to-order wooden furniture'), r.text().includes(r.T('desc.right')), r.S.fieldAnswered], [true, true, false])
  await r.click(r.$('[data-ob-first="about-no"]'))
  eq('« Not quite » opens the description again, the words kept', [r.$('textarea[data-ob-first="aboutDraft"]').value, r.S.fieldAnswered], [words, false])
  await r.describe(words)
  await r.click(r.$('[data-ob-first="about-yes"]'))
  eq('« Yes, that’s it » picks the field with the short name Kaby gave it', [r.S.field, r.S.customField, r.S.history[r.S.history.length - 1]], ['general', 'Furniture workshop', 'goal'])
  const back = await run({ ready: 'cloud' })
  if (back.$('textarea[data-ob-first="aboutDraft"]') === null) await back.click(back.byText(back.T('field.own')))
  await back.click(back.byText(back.T('desc.list')))
  eq('« I’d rather pick from a list » brings the fields back', back.$$('.kb-ob-fields [data-pack]').length, 10)
}

/* ── 6c. A work address: Kaby reads what is public, fills it in, and keeps nothing until the person confirms ── */
{
  const found = { ok: true, org: 'Tesla', what: 'Electric cars and energy', name: 'Elon Musk', role: 'CEO', field: 'edu', goals: [], label: 'Automotive', task: 'Summarise the week', sources: ['https://tesla.com/', 'https://news.example/1'] }
  const r = await run({ ready: 'cloud', accountEmail: 'elon@tesla.com', lookup: found })
  await settle(); await settle()
  eq('the account\'s address is looked up once, on its own, with the language', r.calls.filter((c) => c.path === '/kybernos/onboarding/lookup').map((c) => c.body), [{ email: 'elon@tesla.com', lang: 'en' }])
  eq('what was found is shown with its sources and nothing is kept yet', [r.text().includes('Elon Musk'), r.text().includes('CEO'), r.text().includes('tesla.com, news.example'), r.posted.length, r.S.fieldAnswered], [true, true, true, 0, false])
  await r.click(r.$('[data-ob-first="lookup-ok"]'))
  eq('« Confirm » keeps it as what the person told about themselves, and picks the field', [r.posted.map((p) => p.action), r.posted[0].about.site, r.S.field, r.S.history[r.S.history.length - 1]], [['about'], 'tesla.com', 'edu', 'goal'])
  const no = await run({ ready: 'cloud', accountEmail: 'elon@tesla.com', lookup: found })
  await settle(); await settle()
  await no.click(no.$('[data-ob-first="lookup-no"]'))
  eq('« That’s not me » keeps nothing and asks for a description', [no.posted.length, no.$('textarea[data-ob-first="aboutDraft"]').value], [0, ''])
  const fix = await run({ ready: 'cloud', accountEmail: 'elon@tesla.com', lookup: found })
  await settle(); await settle()
  await fix.click(fix.$('[data-ob-first="lookup-fix"]'))
  eq('« Correct it » puts what was found in the description box, to edit', [fix.posted.length, fix.$('textarea[data-ob-first="aboutDraft"]').value.includes('Tesla')], [0, true])
  const perso = await run({ ready: 'cloud', accountEmail: 'me@gmail.com', lookup: { ok: false, error: 'personal' } })
  await settle(); await settle()
  eq('a personal mailbox: Kaby asks what the person does', [perso.$('textarea[data-ob-first="aboutDraft"]') !== null, perso.text().includes(perso.T('desc.ask'))], [true, true])
  const none = await run({ ready: 'cloud', accountEmail: 'jane@acme.io', lookup: { ok: false, error: 'nothing-found' } })
  await settle(); await settle()
  eq('nothing found: Kaby says so and asks', none.text().includes(none.T('look.none', { domain: 'acme.io' })), true)
  const off = await run({ ready: 'cloud', accountEmail: 'elon@tesla.com' })
  await settle(); await settle()
  eq('nothing to read it with: the description first, as for a personal mailbox', off.$('textarea[data-ob-first="aboutDraft"]') !== null, true)
  await off.list()
  eq('and the fields one tap away', off.$$('.kb-ob-fields [data-pack]').length, 10)
  const mute = await run({ accountEmail: 'elon@tesla.com' })
  eq('nothing is looked up before there is a model', mute.calls.filter((c) => c.path === '/kybernos/onboarding/lookup').length, 0)
}

/* ── 7. Arabic is right to left; Google and Apple are always drawn, and say when they are not offered ── */
{
  const r = await run({ lang: 'ar' })
  eq('Arabic reads right to left', r.$('.kb-ob').getAttribute('dir'), 'rtl')
  eq('Google and Apple are drawn', [r.text().includes(r.T('si.google')), r.text().includes(r.T('si.apple'))], [true, true])
  await r.click(r.byText(r.T('si.google')))
  eq('a way the server does not offer says so and starts nothing', [r.text().includes(r.T('si.na', { name: 'Google' })), r.calls.filter((c) => c.path === '/kybernos-cloud/start').length], [true, 0])
}

/* ── 8. The phone app already holds the account: one approval is asked, not a second sign-in with three doors ── */
{
  const r = await run({ appAccount: true })
  eq('one button, in the person\'s words, and the line that says why', [r.text().includes(r.T('si.approve')), r.text().includes(r.T('si.step')), r.text().includes(r.T('hi.step'))], [true, true, true])
  eq('no Google, Apple or e-mail door, and no « Sign in and we start »', [r.text().includes(r.T('si.google')), r.text().includes(r.T('si.apple')), r.text().includes(r.T('si.email')), r.text().includes(r.T('hi.s'))], [false, false, false, false])
  eq('the other ways stay', r.byText(r.T('si.other')) !== undefined, true)
  await r.click(r.$('[data-ob-first="approve"]'))
  eq('the button starts the pairing', r.calls.filter((c) => c.path === '/kybernos-cloud/start').length, 1)
}

/* ── 8b. The phone app with its own sign-in screen (`signin` in KybernosCaps): nothing is finished in a browser, no code is started ── */
{
  const app = 'Mozilla/5.0 (Linux; Android 14) KybernosHost/0.1.0 (android) KybernosCaps/where,signin'
  const starts = (r) => r.calls.filter((c) => c.path === '/kybernos-cloud/start').length
  const web = await run({})
  eq('in a browser the line says where the sign-in finishes', web.text().includes(web.T('si.browser')), true)
  const r = await run({ userAgent: app, server: { ok: true, source: 'env', server: { id: 'test' } } })
  eq('in the app there is no « in your browser » line', r.text().includes(r.T('si.browser')), false)
  await r.click(r.byText(r.T('si.email'))); await settle()
  eq('on the app\'s server the app\'s screen is asked, and no code is started', [r.navigations.length, starts(r)], [1, 0])
  const other = await run({ userAgent: app, server: { ok: true, source: 'registry', server: { id: 'acme' } } })
  await other.click(other.byText(other.T('si.email'))); await settle()
  eq('on another server the code stays', [other.navigations.length, starts(other)], [0, 1])
}

/* ── 9. One « Not now » a screen, at the foot, with Back once there is a question to go back to; « Who is it for? » ── */
{
  const r = await run({ ready: 'cloud' })
  eq('the question about the field draws one « Not now », at the foot, and no Back', [r.$$('button').filter((b) => (b.textContent || '').trim() === r.T('foot.later')).map((b) => b.getAttribute('data-ob-foot')), r.$('[data-ob-foot="back"]'), r.$$('button').filter((b) => (b.textContent || '').trim() === r.T('skip')).length], [['later'], null, 0])
  eq('the dots say where the person is: five steps, the questions about the person the second', [r.$('.kb-ob-progress').getAttribute('aria-label'), r.$$('.kb-ob-progress i').length], [r.T('dots', { n: '2', all: '5' }), 5])
  await r.field('edu')
  eq('on the goal, the dots move on', [r.$$('.kb-ob-progress i.kb-ob-done').length, r.$$('.kb-ob-progress i.kb-ob-now').length], [1, 1])
  await r.click(r.$('[data-ob-who="team"]'))
  eq('« For my team » is the person\'s reply; Kaby says how a team works, then asks for the goals', [r.S.audience, r.$('.kb-ob-out .kb-ob-reply').textContent, r.text().includes(r.T('who.team.s')), r.S.history[r.S.history.length - 1], r.$$('button.kb-ob-goal').length > 0], ['team', r.T('who.team'), true, 'goal', true])
  eq('« Continue » waits for a goal ticked', r.$('[data-ob-foot="goal-next"]').disabled, true)
  await r.click(r.$('button.kb-ob-goal'))
  await r.click(r.$$('button.kb-ob-goal')[1])
  eq('goals are ticked as many as wanted', [r.$$('button.kb-ob-goal[aria-pressed="true"]').length, r.S.goals.length, r.$('[data-ob-foot="goal-next"]').disabled], [2, 2, false])
  await r.click(r.$('button.kb-ob-goal'))
  eq('and unticked', r.S.goals.length, 1)
  await r.click(r.$('[data-ob-foot="back"]'))
  eq('Back goes to the previous question', [r.S.history[r.S.history.length - 1], r.$('.kb-ob-fields') !== null], ['field', true])
  await r.field('edu'); await r.goal(); await r.first(); await settle(); await settle()
  const saved = r.posted.find((p) => p.action === 'complete')
  eq('the answer is saved with the run, and the field\'s memory says it', [saved.audience, r.calls.filter((c) => c.path === '/kybernos-cloud/memory/add').some((c) => JSON.stringify(c.body).includes(r.T('mem.team')))], ['team', true])
}

/* ── 9c. Your tools: e-mail, calendar and the field's apps through the account, then « Shall I tell you? » on a step of its own ── */
{
  const ok = (x) => ({ ok: true, offered: true, connected: true, ...x })
  let status = 'pending'
  const apps = {
    catalogue: ok({ apps: [{ slug: 'gmail', name: 'Gmail', logo: true }, { slug: 'slack', name: 'Slack' }, { slug: 'googlecalendar', name: 'Google Calendar' }, { slug: 'calendly', name: 'Calendly' }, { slug: 'notion', name: 'Notion' }, { slug: 'outlook', name: 'Outlook', needsApiKey: true }] }),
    mine: ok({ connections: [{ id: 'c0', toolkit: 'googlecalendar', status: 'active' }], entitled: true }),
    link: (b) => ok({ connection: { id: 'c1', status: 'pending' }, redirectUrl: 'https://connect.example/' + b.toolkit }),
    item: () => ok({ connection: { id: 'c1', status } }),
  }
  const r = await run({ ready: 'cloud', apps })
  const opened = []
  r.win.open = (url) => { opened.push(url); return null }
  let asked = 0
  r.win.Notification = function () {}
  r.win.Notification.permission = 'default'
  r.win.Notification.requestPermission = async () => { asked++; return 'granted' }
  await r.field('edu'); await r.goal(true)
  eq('after the goal, Kaby offers the tools: e-mail, calendar, then the field\'s own apps the server lists; none that needs a key typed here', [r.S.history[r.S.history.length - 1], r.$$('[data-ob-app]').map((c) => c.getAttribute('data-ob-app')), r.$$('.kb-ob-sub').length], ['apps', ['gmail', 'googlecalendar', 'calendly', 'notion'], 3])
  eq('mail and calendar say what they are for', r.$('[data-ob-app="gmail"] small').textContent, r.T('apps.sub.gmail'))
  eq('one already connected says so', r.$('[data-ob-app="googlecalendar"]').getAttribute('data-state'), 'active')
  eq('a logo is the machine\'s own address', r.$('[data-ob-app="gmail"] img').getAttribute('src'), '/kybernos-cloud/connections/logo?slug=gmail')
  eq('it is a step of its own among the dots', [r.$$('.kb-ob-progress i').length, r.$$('.kb-ob-progress i.kb-ob-now').length, r.$$('.kb-ob-progress i.kb-ob-done').length], [5, 1, 2])
  eq('no key and no notification on this step: they have their own places', [r.$$('[data-ob-addkey]').length, r.$$('[data-ob-notify]').length], [0, 0])
  eq('one app connected: the foot says « Continue (1) » and no « without apps »', [r.$('[data-ob-foot="apps-next"]').textContent, r.$('[data-ob-foot="apps-skip"]')], [r.T('apps.n', { n: '1' }), null])
  await r.click(r.$('[data-ob-connect="gmail"]'))
  eq('« Connect » starts it at the server and opens the page it names', [r.calls.filter((c) => c.path === '/kybernos-cloud/connections/link').map((c) => c.body), opened, r.$('[data-ob-app="gmail"]').getAttribute('data-state')], [[{ toolkit: 'gmail' }], ['https://connect.example/gmail'], 'pending'])
  status = 'active'
  await new Promise((resolve) => setTimeout(resolve, 5100)); await settle()
  eq('and it says « Connected » once the server does', [r.$('[data-ob-app="gmail"]').getAttribute('data-state'), r.$('[data-ob-foot="apps-next"]').textContent], ['active', r.T('apps.n', { n: '2' })])
  await r.click(r.$('[data-ob-foot="apps-next"]'))
  eq('« Continue » goes to the notifications, with what was connected kept as the answer', [r.S.history[r.S.history.length - 1], r.S.appsAnswered, r.$$('.kb-ob-notif').length], ['notify', true, 1])
  eq('the notifications are asked from the foot, nothing before the tap', [asked, r.$('[data-ob-foot="notify-no"]') !== null], [0, true])
  await r.click(r.$('[data-ob-notify]'))
  eq('the browser is asked at the tap, and the step says so', [asked, r.text().includes(r.T('apps.notify.ok')), r.$('[data-ob-foot="notify-next"]') !== null], [1, true, true])
  await r.click(r.$('[data-ob-foot="notify-next"]'))
  eq('« Continue » goes to the first request', r.S.history[r.S.history.length - 1], 'kit')
  await r.click(r.$('[data-ob-foot="back"]'))
  eq('Back from the first request is the notifications step again', r.S.history[r.S.history.length - 1], 'notify')
  await r.click(r.$('[data-ob-foot="back"]'))
  eq('and Back again the tools', r.S.history[r.S.history.length - 1], 'apps')
}
{
  const r = await run({ ready: 'cloud', apps: { catalogue: { ok: true, offered: true, connected: true, apps: [{ slug: 'gmail', name: 'Gmail' }] }, mine: { ok: true, offered: true, connected: true, connections: [], entitled: true } } })
  await r.field('edu'); await r.goal(true)
  eq('nothing connected: « Continue without apps » beside a « Continue » that waits', [r.$('[data-ob-foot="apps-skip"]').textContent, r.$('[data-ob-foot="apps-next"]').disabled], [r.T('apps.none'), true])
  await r.click(r.$('[data-ob-foot="apps-skip"]'))
  eq('« Continue without apps » goes on', r.S.history[r.S.history.length - 1], 'kit')
}
{
  const r = await run({ ready: 'cloud', apps: { catalogue: { ok: true, offered: true, connected: true, apps: [{ slug: 'gmail', name: 'Gmail' }] }, mine: { ok: true, offered: true, connected: true, connections: [], entitled: false } } })
  await r.field('edu'); await r.goal(true)
  eq('a plan without connected apps says so and offers no button that would be refused', [r.S.history[r.S.history.length - 1], r.$$('[data-ob-connect]').length, r.text().includes(r.T('apps.plan'))], ['apps', 0, true])
}
{
  const r = await run({ ready: 'cloud' })
  await r.field('edu'); await r.goal(true)
  eq('with nothing to offer (no apps, no key page, no notifications), the step is not asked', r.S.history[r.S.history.length - 1], 'kit')
}

/* ── 10. The starter kit asked for one field by name (the Theme page): the kit is installed, the look and the saved field stay ── */
{
  const edu = PACKS.find((p) => p.id === 'edu')
  const saved = { firstRun: false, domain: 'edu', goals: [edu.goals[0].id] }
  const own = await run({ ready: 'cloud', standalone: true, kitOnly: true, saved })
  await own.click(own.$('[data-ob-first="add"]')); await settle()
  eq('on its own, the kit of the saved field still sets its look and saves it', [own.installs().length > 0, own.looks.length, own.posted.map((p) => p.action)], [true, 1, ['domain']])
  const other = await run({ ready: 'cloud', standalone: true, kitOnly: true, kitDomain: 'droit', saved })
  eq('another field: its goal is asked first, with none of the saved ones', [other.S.field, other.S.goals, other.S.history], ['droit', [], ['field', 'goal']])
  await other.goal()
  await other.click(other.$('[data-ob-first="add"]')); await settle()
  eq('it installs that kit, and neither the look nor the saved field moves', [other.installs().length > 0, other.looks, other.posted], [true, [], []])
  const same = await run({ ready: 'cloud', standalone: true, kitOnly: true, kitDomain: 'edu', saved })
  eq('the saved field asked by name goes straight to its kit', [same.S.goals, same.S.history], [[edu.goals[0].id], ['field', 'goal', 'kit']])
  await same.click(same.$('[data-ob-first="add"]')); await settle()
  eq('and leaves look and field alone too', [same.looks, same.posted], [[], []])
  const bare = await run({ ready: 'cloud', standalone: true, kitOnly: true, kitDomain: 'edu', saved: { ...saved, goals: [] } })
  eq('with no goal saved, a kit asked by name asks for it first (never an unanswered question above the kit)', [bare.S.field, bare.S.history, bare.S.goalAnswered], ['edu', ['field', 'goal'], false])
}

/* ── 11. The first question: one photograph a field, all on one screen ── */
{
  const r = await run({ ready: 'cloud' })
  await r.list()
  const cards = r.$$('.kb-ob-fields button.kb-ob-field')
  eq('each field is a photograph of its theme; « Something else » shows the one of Assistant', cards.map((c) => c.querySelector('img').getAttribute('src')), PACKS.map((p) => '/kybernos-theme/covers/' + (p.id === 'general' ? 'assistant' : p.id) + '.jpg'))
  eq('with its name and one line, and no drawing beside or above them', [cards.every((c) => c.querySelector('b').textContent !== '' && c.querySelector('small').textContent !== ''), r.$$('.kb-ob-scene').length, r.$('.kb-ob').getAttribute('data-step')], [true, 0, 'field'])
  const said = r.$$('.kb-ob-turn[data-turn="field"] > .kb-ob-says .kb-ob-bub')
  eq('Kaby first says why it asks, in its own bubble', [said.length, said[0].textContent], [2, r.T('about.hi') + ' ' + r.T('about.hi.s')])
  eq('the words of the screen', [said[1].querySelector('b').textContent, said[1].querySelector('span').textContent.trim(), r.byText('Write my answer') !== undefined, r.$('.kb-ob-field[data-pack="general"] small').textContent], ['What do you do?', 'Choose your theme. You can change it any time.', true, 'The basic theme'])
  cards[0].querySelector('img').dispatchEvent(new r.win.Event('error'))
  eq('a picture that cannot be loaded leaves the drawing of the field', [cards[0].querySelector('img'), cards[0].querySelector('.kb-ob-shot svg') !== null], [null, true])
  await r.field('edu')
  eq('further on there is no drawing either', [r.$$('.kb-ob-scene, .kb-ob-side, .kb-ob-hero').length, r.$('.kb-ob').getAttribute('data-step')], [0, 'goal'])
}

/* ── 12. The answer is taken as a theme where that keeps the page ── */
{
  const themed = async (field, over = {}) => {
    const used = []
    const r = await run({
      ready: 'cloud',
      themes: (posted) => ({
        v: 1,
        list: () => [{ id: 'assistant', kind: 'general' }, { id: 'cowork', kind: 'general' }].concat(PACKS.filter((p) => p.id !== 'general').map((p) => ({ id: p.id, kind: 'trade' }))),
        reloads: () => over.reloads === true,
        use: async (id) => { used.push([id, posted.filter((p) => p.action === 'complete').length]); return { ok: over.refused !== true } },
      }),
    })
    if (field === null) await r.click(r.$('[data-ob-foot="later"]'))
    else { await r.field(field); await r.goal(); await r.first() }
    await settle(); await settle()
    const saved = r.posted.filter((p) => p.action === 'complete')
    return [used, r.looks, saved.map((p) => p.theme)]
  }
  const edu = PACKS.find((p) => p.id === 'edu').theme
  eq('a trade is taken as its theme, before the answers are saved, with no second look on top', await themed('edu'), [[['edu', 0]], [], [edu]])
  eq('« Something else » takes Assistant', await themed('general'), [[['assistant', 0]], [], [null]])
  eq('where taking it would draw the page again, only the colours of the field are worn, as before', await themed('edu', { reloads: true }), [[], [edu], [edu]])
  eq('and the same when the theme is refused', await themed('edu', { refused: true }), [[['edu', 0]], [edu], [edu]])
  eq('« Skip » takes nothing', await themed(null), [[], [], [null]])
}

/* ── 20. The welcome's other ways: « I already have Kybernos online » and « Report a problem » (the mockup, 2026-12-04) ── */
{
  let r = await run({ keepSplash: true, lang: 'fr', open: () => ({ ok: false, error: 'not_connected' }) })
  eq('the welcome waits, with its second way', [r.S.splash, r.$('[data-ob-first="start"]') !== null, r.$('[data-ob-first="online"]') !== null && r.$('[data-ob-first="online"]').textContent.trim()], [true, true, r.T('online.link')])
  eq('no app form on this page: no « Report a problem »', r.$$('.kb-ob-top-btn').filter((b) => b.textContent.includes(r.T('report'))).length, 0)
  r.$('[data-ob-first="online"]').dispatchEvent(new r.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await new Promise((res) => setTimeout(res, 15))
  eq('Enter on the link is the link\'s, never « Start »', r.S.splash, true)
  const tabs = []
  r.win.open = () => { const tab = { location: { href: '' }, opener: 1, close() { tab.closed = true } }; tabs.push(tab); return tab }
  await r.click(r.$('[data-ob-first="online"]'))
  eq('the online page: what runs where, the button, nothing leaves this computer', [r.$('.kb-ob-online h2').textContent, r.$$('.kb-ob-online-card b').map((b) => b.textContent), r.$('[data-ob-first="online-open"]') !== null, r.text().includes(r.T('online.keep'))], [r.T('online.t'), [r.T('online.here'), r.T('online.there')], true, true])
  await r.click(r.$('[data-ob-first="online-open"]'))
  await new Promise((res) => setTimeout(res, 15))
  eq('signed out: the tab taken at the click is closed and the way is the sign-in', [tabs.length, tabs[0].closed === true, r.$('[data-ob-first="online-signin"]') !== null, r.text().includes(r.T('online.signedout'))], [1, true, true, true])
  await r.click(r.$('[data-ob-first="online-signin"]'))
  eq('« Sign in to open it » leads to the sign-in turn', [r.S.splash, r.S.online, r.S.history[0]], [false, false, 'signin'])
  r.close()

  r = await run({ keepSplash: true, open: () => ({ ok: true, url: 'https://computer.example/open?t=1' }) })
  r.win.open = () => { const tab = { location: { href: '' }, opener: 1, close() {} }; r.tabs = tab; return tab }
  await r.click(r.$('[data-ob-first="online"]'))
  await r.click(r.$('[data-ob-first="online-open"]'))
  await new Promise((res) => setTimeout(res, 15))
  eq('signed in with a computer: the single-use address goes in the tab, without an opener', [r.tabs.location.href, r.tabs.opener, r.text().includes(r.T('online.opened')), r.calls.filter((c) => c.path === '/kybernos-cloud/computer/open').length], ['https://computer.example/open?t=1', null, true, 1])
  r.close()

  r = await run({ keepSplash: true, open: () => ({ ok: false, error: 'no_computer' }) })
  r.win.open = () => null
  await r.click(r.$('[data-ob-first="online"]'))
  await r.click(r.$('[data-ob-first="online-open"]'))
  await new Promise((res) => setTimeout(res, 15))
  eq('no computer: said so, and the button stays « Open »', [r.text().includes(r.T('online.none')), r.$('[data-ob-first="online-open"]') !== null], [true, true])
  r.$('.kb-ob').dispatchEvent(new r.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await new Promise((res) => setTimeout(res, 15))
  eq('Escape goes back to the welcome', [r.S.splash, r.S.online, r.$('.kb-ob-splash') !== null], [true, false, true])
  await r.click(r.$('[data-ob-first="online"]'))
  await r.click(r.$('[data-ob-foot="online-back"]'))
  eq('« Back » too', [r.S.online, r.$('.kb-ob-splash') !== null], [false, true])
  r.close()

  // With the app's form listening, the top bar has « Report a problem », and it opens that form.
  r = await run({ keepSplash: true })
  let opened = 0
  r.win.addEventListener('kybernos:menu:feedback', (ev) => { ev.preventDefault(); if (!(ev.detail && ev.detail.probe === true)) opened += 1 })
  r.win.document.dispatchEvent(new r.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await new Promise((res) => setTimeout(res, 15))
  const bug = r.$$('.kb-ob-top-btn').find((b) => b.textContent.includes(r.T('report')))
  eq('the form is there: « Report a problem » in the top bar', bug !== undefined, true)
  await r.click(bug)
  eq('it opens the app\'s form, once', opened, 1)
  r.close()
}

console.log(fails === 0 ? '\nall checks passed' : '\n' + fails + ' check(s) FAILED')
process.exit(fails === 0 ? 0 : 1)
