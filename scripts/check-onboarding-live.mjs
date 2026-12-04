// The first run on a real GUI: the conversation with Kaby, on a computer and as the phone app shows it. It plays the opening picture, the sign-in
// turn, the ten fields of work, the person's own field (with a model, with a model that is too slow, without a model), a failing install and its retry, the cards after the first answer, a replay, an own key, the chat with no model, light and
// dark, three sizes, Arabic (right to left), reduced motion and the phone's marks. It keeps a screenshot of every screen it looks at.
//
// SANDBOX ONLY (`source scripts/sandbox/env.sh`): it rewrites the first-run state and the model settings of the instance it runs against, so the
// user's own `dsh web` must never be the target (exit 3). Nothing leaves the machine: a model that runs inside this script (an OpenAI-shaped server
// on 127.0.0.1) answers the chat and the suggestion; the account, skills, teams, automations and memory routes are answered here over
// CDP. What it reads and writes for real: the host's onboarding and suggestion routes, the domain packs, the chat, and the key seam.
//
// Named check-* on purpose: it needs a running sandbox and Chrome, so CI must not run it.
//   KBFAKE_API_KEY=any bash scripts/sandbox/start.sh && source scripts/sandbox/env.sh && node scripts/check-onboarding-live.mjs
// The sandbox needs that variable (this run's own model asks for a key), no account signed in (else the chat refuses the turn), and the whole run takes
// about 12 minutes: give it a long enough KB_SANDBOX_TTL.
//   KB_SHOT_DIR=/some/dir keeps the screenshots · KB_OB_ONLY=phone (or a list: first,fields,own,install,replay,key,nomodel,look,arabic,motion,phone)
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLivePage, waitFor } from './live-page.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const authority = process.env.KB_HOST || '127.0.0.1:3080'
if (authority === '127.0.0.1:3080') { console.error('refusing to run against :3080: this check rewrites the first run and the model settings. Use the sandbox (source scripts/sandbox/env.sh).'); process.exit(3) }
const dshHome = process.env.DSH_HOME
if (!dshHome) { console.error('DSH_HOME is not set: source scripts/sandbox/env.sh'); process.exit(3) }

let fails = 0
let passes = 0
const check = (label, ok, detail) => {
  if (ok) passes += 1
  else fails += 1
  console.log((ok ? 'ok   ' : 'FAIL ') + label + (detail !== undefined && !ok ? ' | ' + detail : ''))
}
const shotDir = process.env.KB_SHOT_DIR || join(tmpdir(), 'kb-onboarding-live')
mkdirSync(shotDir, { recursive: true })
const only = (process.env.KB_OB_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean)
const wanted = (name) => only.length === 0 || only.includes(name)
const read = (rel) => { try { return readFileSync(join(dshHome, rel), 'utf8') } catch (e) { return '' } }
const keep = (f) => { try { return readFileSync(f, 'utf8') } catch (e) { return null } }
const credsFile = join(dshHome, '.credentials.yaml')
const patchFile = join(dshHome, 'profiles/web/cordis.patch.yml')
const credsBackup = keep(credsFile)
const patchBackup = keep(patchFile)
if (patchBackup === null) { console.error('no profile settings in ' + dshHome + ': run scripts/sandbox/setup.sh first'); process.exit(3) }

// What the sandbox is put back to is a FINISHED first run: its own file when that one says so, else the state the sandbox's setup writes. A run that was killed hard
// leaves the first run open (completed:false) behind it; the next run must not take THAT for « what the sandbox had » (R-A6-03).
const FINISHED_FIRST_RUN = JSON.stringify({ version: 1, completed: true, installedAt: '2026-01-01T00:00:00.000Z', completedAt: '2026-01-01T00:00:00.000Z', profil: 'produit', uiMode: null }) + '\n'
const onboardingBackup = (() => {
  const had = read('kybernos/onboarding.json')
  try { return JSON.parse(had).completed === true ? had : FINISHED_FIRST_RUN } catch (e) { return FINISHED_FIRST_RUN }
})()
const freshState = () => writeFileSync(join(dshHome, 'kybernos/onboarding.json'), JSON.stringify({ version: 1, completed: false, installedAt: '2026-01-01T00:00:00.000Z', completedAt: null, profil: null, uiMode: null }) + '\n')
const savedState = () => { try { return JSON.parse(read('kybernos/onboarding.json')) } catch (e) { return {} } }

/* ── the model of this run: an OpenAI-shaped server on this machine ── */
const modelAsked = []
const CHAT_ANSWER = 'Here is a first draft.\n\n1. Say what you want to get done.\n2. I prepare it.\n3. You adjust.\n\nWhat should I change?'
const modelServer = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    let body = {}
    try { body = JSON.parse(raw || '{}') } catch (e) { body = {} }
    if (!/chat\/completions$/.test(req.url || '')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ object: 'list', data: [{ id: 'kb-fake-1', object: 'model' }] })); return }
    const text = JSON.stringify(body.messages || [])
    const suggestion = text.includes('setting up a work assistant')
    const said = suggestion ? text.slice(text.indexOf('What the person said')) : ''
    modelAsked.push(suggestion ? 'suggest' : 'chat')
    const answer = !suggestion ? CHAT_ANSWER : (/physio/i.test(said) ? JSON.stringify({ field: 'sante', goals: [], task: 'Draft a follow-up note for a physiotherapy patient' }) : JSON.stringify({ field: 'general', goals: [], task: 'Plan my week' }))
    const delay = suggestion && /slow/i.test(said) ? 11000 : 150
    setTimeout(() => {
      try {
        if (body.stream !== true) {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ id: 'kb1', object: 'chat.completion', created: 1, model: 'kb-fake-1', choices: [{ index: 0, message: { role: 'assistant', content: answer }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }))
          return
        }
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
        const chunk = (delta, finish, usage) => res.write('data: ' + JSON.stringify({ id: 'kb1', object: 'chat.completion.chunk', created: 1, model: 'kb-fake-1', choices: usage !== undefined ? [] : [{ index: 0, delta, finish_reason: finish }], ...(usage !== undefined ? { usage } : {}) }) + '\n\n')
        chunk({ role: 'assistant', content: '' }, null)
        chunk({ content: answer }, null)
        chunk({}, 'stop')
        chunk({}, null, { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 })
        res.end('data: [DONE]\n\n')
      } catch (e) { /* the caller gave up */ }
    }, delay)
  })
})
await new Promise((resolve) => modelServer.listen(0, '127.0.0.1', resolve))
const modelPort = modelServer.address().port

// The settings of the sandbox: this run's model, as the chat's default; the theme can be switched for the light pass.
const writeSettings = async (theme) => {
  const provider = ['      kbfake:', '        api: openai-completions', '        baseURL: http://127.0.0.1:' + modelPort + '/v1', '        apiKeyEnv: KBFAKE_API_KEY', '        models:', '          - id: kb-fake-1', '            name: kb-fake-1', '            contextWindow: 32768', '            input:', '              - text', ''].join('\n')
  let text = patchBackup.replace(/(- id: llm-pi-ai\n\s+config:\n\s+providers:\n)/, (all) => all + provider)
  text = text.replace(/(- id: agent-default-model[\s\S]*?config:\s*\n\s*provider: )([^\n]+)(\n\s*model: )([^\n]+)/, (all, a, p0, b) => a + 'kbfake' + b + 'kb-fake-1')
  text = text.replace(/(- id: ui-theme[\s\S]*?preference: )([a-z]+)/, (all, a) => a + theme)
  // This check reads English. A sandbox on another engine language reloads the page about 5 s after each load to follow it, in the middle of a turn.
  text = text.replace(/(- id: locale\n[\s\S]*?preference: )([A-Za-z-]+)/, (all, a) => a + 'en')
  writeFileSync(patchFile, text)
  await sleep(8000)
}

mkdirSync(join(dshHome, 'kybernos'), { recursive: true })
await writeSettings('dark')
check('this run\'s own model is the sandbox\'s default', read('profiles/web/cordis.patch.yml').includes('provider: kbfake'))

const live = await openLivePage({ width: 1280, height: 800 })
const page = live.page
const restoreSandbox = () => {
  try { if (credsBackup !== null) writeFileSync(credsFile, credsBackup) } catch (e) { /* the sandbox is nobody's */ }
  try { writeFileSync(patchFile, patchBackup) } catch (e) { /* the sandbox is nobody's */ }
  try { writeFileSync(join(dshHome, 'kybernos/onboarding.json'), onboardingBackup) } catch (e) { /* the sandbox is nobody's */ }
}
const verdict = () => console.log(fails === 0 ? '\nall checks passed (' + passes + ')' : '\n' + fails + ' check(s) FAILED, ' + passes + ' passed')
// A run that is cut (Ctrl-C, a kill, an error nobody caught) still puts the sandbox back and still says how it ended.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { fails += 1; console.log('FAIL the run was interrupted (' + sig + ')'); try { await live.close() } catch (e) { /* gone */ } restoreSandbox(); verdict(); process.exit(130) })
process.on('unhandledRejection', (e) => { fails += 1; console.log('FAIL an error nobody caught: ' + String(e && e.message ? e.message : e).slice(0, 200)) })
process.on('uncaughtException', (e) => { fails += 1; console.log('FAIL an exception nobody caught: ' + String(e && e.message ? e.message : e).slice(0, 200)); try { restoreSandbox() } catch (e2) { /* gone */ } verdict(); process.exit(1) })

/* ── what this run answers itself (nothing leaves the machine) ── */
const world = {}
const resetWorld = (more) => Object.assign(world, { account: false, localModel: false, fail: [], skills: [], teams: null, tasks: [], calls: [], installs: [] }, more || {})
resetWorld()
const answers = (url, method, postData) => {
  const path = new URL(url).pathname
  let body = {}
  try { body = JSON.parse(postData || '{}') || {} } catch (e) { body = {} }
  const said = (name, extra) => world.calls.push({ name, ...(extra || {}) })
  if (path === '/kybernos-cloud/status') return world.account ? { ok: true, connected: true, state: { connected: true, user: { email: 'amina@example.test', plan: 'free' }, models: { count: 14 } } } : { ok: true, connected: false }
  if (path === '/kybernos-cloud/sign-in-options') return { ok: true, google: false, apple: false }
  if (path === '/kybernos-cloud/start') { said('cloud-start'); return { ok: true, connected: false, status: 'pending', pairing: { user_code: 'KB4-7QX2', activation_url: 'https://server.example.test/activate', expires_at: '2099-01-01T00:00:00Z' } } }
  if (path === '/kybernos-cloud/poll') return { ok: true, connected: false, status: 'pending' }
  if (path === '/kybernos-cloud/disconnect') { said('cloud-disconnect'); return { ok: true } }
  if (path.startsWith('/kybernos-cloud/memory/')) { said('memory', { body }); return { ok: true, memory: { id: 'mem_1', content: body.content } } }
  if (path === '/modeles-locaux/machine') return { ok: true, machine: { platform: 'darwin', ramGo: 16, ollama: { present: world.localModel, models: world.localModel ? ['qwen3.5:9b'] : [] } } }
  if (path === '/kybernos/model/auto') { said('model-auto', { body }); return { ok: true, switched: false, reason: 'already-usable' } }
  if (path === '/kybernos-models/key/check') { said('key-check'); return { ok: true, result: 'ok' } }
  if (path === '/kybernos-skills/skills' && method === 'GET') return { ok: true, skills: world.skills.map((name) => ({ name })) }
  if (path === '/kybernos-skills/install' || path === '/kybernos/domain/skill') {
    world.installs.push('skill:' + body.name)
    if (world.fail.includes(body.name)) return { ok: false, error: 'download failed' }
    world.skills.push(body.name)
    return { ok: true, files: 3 }
  }
  if (path === '/kybernos/create') { world.installs.push('team:' + body.id); if (world.teams !== null) world.teams.push(body.id); return { ok: true, id: body.id } }
  if (path === '/kybernos/load' && world.teams !== null) return { ok: true, roots: [{ kybers: world.teams.map((id) => ({ id, name: id })) }] }
  if (path === '/kybernos/tasks' && method === 'POST') {
    if (body.action === 'list') return { ok: true, tasks: world.tasks.map((name, i) => ({ id: 't' + i, name })) }
    if (body.action === 'create') { world.installs.push('auto:' + (body.task || {}).name); world.tasks.push((body.task || {}).name); return { ok: true, task: { id: 't_new' } } }
    return { ok: true, existed: true, task: { id: 't_learn' } }
  }
  return null
}
page.on('Fetch.requestPaused', async (p) => {
  let out = null
  try { out = answers(p.request.url, p.request.method, p.request.postData) } catch (e) { out = null }
  try {
    if (out === null) await page.send('Fetch.continueRequest', { requestId: p.requestId })
    else await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify(out), 'utf8').toString('base64') })
  } catch (e) { /* the page moved on */ }
})

/* ── the page ── */
const q = async (expr, ms = 8000) => { const r = await page.evalJs(expr, ms); if (r.err !== undefined) console.log('     eval: ' + String(r.err).slice(0, 200)); return r.val }
const ob = (js) => q(`(() => { const r = document.querySelector('.kb-ob'); if (!r) return null; ${js} })()`)
const lastTurn = `(() => { const t = [...document.querySelectorAll('.kb-ob .kb-ob-turn')]; return t.length > 0 ? t[t.length - 1] : null })()`
const turn = () => q(`(() => { const t = ${lastTurn}; return t === null ? null : t.getAttribute('data-turn') })()`)
const onTurn = async (id, ms = 15000) => {
  const got = await waitFor(page, `(() => { const t = ${lastTurn}; return t !== null && t.getAttribute('data-turn') === ${JSON.stringify(id)} && t.querySelector('.kb-ob-choices') !== null })()`, ms)
  if (got !== null) await sleep(350)
  return got !== null
}
/** Presses the first enabled element of the first run that matches `selector` (and shows `text`, when given). */
const press = async (selector, text) => {
  const ok = await ob(`const want = ${JSON.stringify(text === undefined ? null : text)}; const all = [...r.querySelectorAll(${JSON.stringify(selector)})].filter((e) => !e.disabled); const el = want === null ? all[0] : (all.find((e) => e.textContent.trim() === want) || all.find((e) => e.textContent.trim().indexOf(want) === 0)); if (!el) return false; el.click(); return true`)
  await sleep(350)
  return ok === true
}
const say = (text) => press('button', text)
const type = async (selector, value) => ob(`const i = r.querySelector(${JSON.stringify(selector)}); if (!i) return false; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true`)
const submit = async (selector) => { await ob(`const i = r.querySelector(${JSON.stringify(selector)}); if (i && i.form) i.form.requestSubmit(); return true`); await sleep(350) }
const text = () => ob(`return r.innerText`)
const size = async (width, height, mobile) => { await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: mobile === true }); await sleep(450) }
const motion = async (reduce) => { await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] }) }
const shot = async (name) => { await sleep(250); await page.shot(join(shotDir, name + '.png')) }
/** The screen at both widths asked for (1280 and 406), back to 1280 afterwards. */
const shotBoth = async (name) => { await shot(name + '-1280'); await size(406, 880, true); await shot(name + '-406'); await size(1280, 800) }
/** What a screen must hold at any size: no sideways scroll, nothing wider than the window, and every choice at least reachable by scrolling. */
const fits = async (label) => {
  const m = await ob(`const main = r.querySelector('.kb-ob-main') || r; const vw = innerWidth; const wide = [...r.querySelectorAll('button, input, select, .kb-ob-bub, .kb-ob-kit, .kb-ob-where')].filter((e) => { const b = e.getBoundingClientRect(); if (b.width === 0) return false; if (e.closest('.kb-ob-slider, .kb-ob-scene, .kb-ob-sr')) return false; return b.left < -1 || b.right > vw + 1 }).map((e) => (e.className && e.className.baseVal === undefined ? e.className : e.tagName) + ':' + e.textContent.trim().slice(0, 24)); const small = [...r.querySelectorAll('.kb-ob-choices button, .kb-ob-top button, .kb-ob-top select, .kb-ob-reply')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height < 40 }).map((e) => e.textContent.trim().slice(0, 24) + ' ' + Math.round(e.getBoundingClientRect().height)); return { side: main.scrollWidth - main.clientWidth, root: r.scrollWidth - r.clientWidth, wide: wide.slice(0, 4), small: small.slice(0, 4), reach: getComputedStyle(main).overflowY }`)
  check(label + ': nothing runs sideways', m !== null && m.side <= 1 && m.root <= 1 && m.wide.length === 0, JSON.stringify(m))
  if (m !== null && innerPhoneWidth) check(label + ': touch targets of at least 40 px', m.small.length === 0, JSON.stringify(m.small))
}
let innerPhoneWidth = false

const clearStore = () => q(`(() => { try { localStorage.removeItem('kybernos.ob.after'); localStorage.setItem('kybernos.theme.lang', 'en') } catch (e) {} return true })()`)
/** Reloads, and waits for the first run of the NEW document (never the one that was on screen before). */
const reload = async () => {
  await q('(() => { window.__kbOld = true; return true })()')
  await page.send('Page.reload', { ignoreCache: true })
  return (await waitFor(page, `window.__kbOld !== true && document.querySelector('.kb-ob') !== null`, 40000)) !== null
}
/** A first run from the start: the state says it was never done, the page reloads. `splash: 'keep'` leaves the opening picture on screen, else it is pressed away. */
const firstRun = async (more, opts = {}) => {
  resetWorld(more)
  freshState()
  await clearStore()
  if (!(await reload())) { check('the first run opens', false, 'no .kb-ob after reload'); return false }
  if (opts.splash !== 'keep') {
    await ob(`const s = r.querySelector('.kb-ob-splash [data-ob-first="start"]'); if (s) s.click(); return true`)
    await waitFor(page, `document.querySelector('.kb-ob .kb-ob-turn .kb-ob-choices') !== null`, 8000)
    await sleep(350)
  }
  return true
}
// « I'd rather pick from a list »: the fields, when the description is on screen.
const toList = async () => { const clicked = await ob(`const b = r.querySelector('[data-ob-list]'); if (!b) return false; b.click(); return true`); if (clicked === true) await sleep(400); return true }
// With a model the description comes first; « I'd rather pick from a list » shows the fields (the mockup, 2026-12-04).
const pickField = async (id) => { await toList(); return press('.kb-ob-fields [data-pack="' + id + '"]') }
// « Who is it for? », one goal ticked, « Continue »; the tools and the notifications come after when they have something to offer, passed from the foot.
const pickGoal = async () => {
  await press('[data-ob-who="me"]')
  await press('button.kb-ob-goal')
  await press('[data-ob-foot="goal-next"]')
  for (const step of ['apps', 'notify']) {
    await waitFor(page, `document.querySelector('.kb-ob [data-turn="${step}"], .kb-ob [data-turn="kit"]') !== null`, 8000)
    await ob(`const b = r.querySelector('[data-ob-foot="apps-next"]:not([disabled]), [data-ob-foot="apps-skip"], [data-ob-foot="notify-no"], [data-ob-foot="notify-next"]'); if (b) b.click(); return true`)
  }
}
const kitReady = async () => {
  if (!(await onTurn('kit'))) return false
  return (await waitFor(page, `document.querySelector('.kb-ob [data-ob-first="send"]:not([disabled]), .kb-ob [data-ob-idea], .kb-ob .kb-ob-lead') !== null`, 30000)) !== null
}
// The first request: the first idea put in the free field, then sent (the kit is added without being shown).
const sendFirst = async () => { await press('[data-ob-idea]'); await waitFor(page, `document.querySelector('.kb-ob [data-ob-first="send"]:not([disabled])') !== null`, 20000); await press('[data-ob-first="send"]') }

try {
  // No window leaves for a real page, and the time the opening picture stays is noted.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.open = () => null; (() => { const s = { on: null, off: null }; window.__kbSplash = s; new MutationObserver(() => { const there = document.querySelector('.kb-ob-splash') !== null; if (there && s.on === null) s.on = performance.now(); if (!there && s.on !== null && s.off === null) s.off = performance.now() }).observe(document, { childList: true, subtree: true }) })()` })
  await page.send('Fetch.enable', { patterns: ['kybernos-cloud/', 'modeles-locaux/machine', 'kybernos/model/auto', 'kybernos-models/key/check', 'kybernos-skills/skills', 'kybernos-skills/install', 'kybernos/domain/skill', 'kybernos/create', 'kybernos/load', 'kybernos/tasks'].map((x) => ({ urlPattern: '*/' + x + '*', requestStage: 'Request' })) })
  await motion(false)
  await size(1280, 800)

  /* ── 1. the opening picture and the sign-in turn ── */
  if (wanted('first')) {
    console.log('\n# the opening picture and the sign-in turn (1280 x 800, dark)')
    await firstRun({}, { splash: 'keep' })
    check('a new person without a model sees the welcome: four promises and one button', (await ob(`return !!r.querySelector('.kb-ob-splash') && r.querySelectorAll('.kb-ob-promise').length === 4`)) === true)
    await shot('01-welcome-dark-1280')
    await sleep(2000)
    check('it waits for the person', (await ob(`return r.querySelector('.kb-ob-splash') !== null`)) === true)
    await press('.kb-ob-splash [data-ob-first="start"]')
    await waitFor(page, `document.querySelector('.kb-ob .kb-ob-splash') === null`, 4000)
    await onTurn('signin')
    await waitFor(page, `(() => { const h = document.querySelector('.kb-ob .kb-ob-bub b'); return !!h })()`, 5000)
    check('Kaby says hello and asks to sign in', (await ob(`return r.querySelector('.kb-ob-bub b').textContent`)) === 'Hi, I’m Kaby.' && String(await text()).includes('Sign in and we start.'))
    check('Google, Apple, e-mail and the other ways are drawn (a server without e-mail codes)', (await ob(`return ['Continue with Google','Continue with Apple','Continue with email','Other ways to start'].every((t) => [...r.querySelectorAll('button')].some((b) => b.textContent.trim() === t))`)) === true)
    check('the four languages are offered', (await ob(`return [...r.querySelectorAll('select.kb-ob-lang option')].map((o) => o.value).join()`)) === 'en,fr,es,ar')
    await fits('sign-in 1280')
    await shot('02-signin-dark-1280')
    await say('Continue with Google')
    check('a way the server does not offer says so and starts nothing', String(await text()).includes('Google sign-in isn’t offered by this server.') && !world.calls.some((c) => c.name === 'cloud-start'))
    await shotBoth('03-signin-google-not-offered-dark')
    await say('Continue with email')
    await waitFor(page, `((document.querySelector('.kb-ob-code b') || {}).textContent) === 'KB4-7QX2'`, 8000)
    check('an e-mail sign-in shows the pairing code for the browser', (await ob(`return (r.querySelector('.kb-ob-code b') || {}).textContent`)) === 'KB4-7QX2')
    await shotBoth('04-signin-code-dark')
    await say('Cancel')
    check('Cancel ends the pairing on the host', world.calls.some((c) => c.name === 'cloud-disconnect'))
    const escape = async () => { for (const t of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type: t, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(350) }
    await escape()
    check('Escape on the first step leaves the first run open and undone', (await ob(`return true`)) === true && savedState().completed === false)
    await say('Other ways to start')
    await shotBoth('05-no-account-dark')
    check('without an account: the key, and no free model', (await ob(`return r.querySelector('[data-ob-first="key"]') !== null && r.querySelector('[data-ob-first="free"]') === null`)) === true)
    await press('[data-ob-first="key"]')
    check('the key has its own page', (await ob(`return r.querySelector('.kb-ob-page h1') !== null && r.querySelector('.kb-ob-top') === null`)) === true)
    await shotBoth('06-key-page-dark')
    await press('.kb-ob-back'); await say('Skip for now')
    check('and the next question is the field of work', await onTurn('field'))
  }

  /* ── 2. the ten fields, with a model on this computer ── */
  if (wanted('fields')) {
    console.log('\n# the ten fields of work')
    await firstRun({ localModel: true })
    check('with a model already there, the first question is the field', await onTurn('field'))
    await toList()
    const ids = await ob(`return [...r.querySelectorAll('.kb-ob-fields [data-pack]')].map((e) => e.getAttribute('data-pack'))`)
    check('ten fields of work', Array.isArray(ids) && ids.length === 10, JSON.stringify(ids))
    await shot('10-fields-dark-1280')
    await size(406, 880, true); innerPhoneWidth = true; await fits('fields 406'); await shot('10-fields-dark-406'); await size(1280, 800); innerPhoneWidth = false
    for (const id of ids || []) {
      await pickField(id)
      check(id + ': the goals follow', await onTurn('goal'), String(await turn()))
      await pickGoal()
      const ready = await kitReady()
      await sleep(300)
      check(id + ': the first request is at the top of the reading column', (await ob(`const m = r.querySelector('.kb-ob-main'); const t = [...r.querySelectorAll('.kb-ob-turn')].pop(); const top = t.getBoundingClientRect().top - m.getBoundingClientRect().top; return top >= 0 && (top <= 16 || m.scrollTop + m.clientHeight >= m.scrollHeight - 2)`)) === true)
      const req = await ob(`return { kit: r.querySelector('.kb-ob-kit') !== null, field: r.querySelector('textarea[data-ob-first="taskDraft"]') !== null, ideas: [...r.querySelectorAll('[data-ob-idea]')].map((b) => b.textContent.trim()) }`)
      check(id + ': no kit on screen, a free field and one to three ideas', ready && req !== null && req.kit === false && req.field === true && req.ideas.length >= 1 && req.ideas.length <= 3, JSON.stringify(req))
      await shot('12-' + id + '-first-request-dark-1280')
      if (id === 'edu') { await size(406, 880, true); innerPhoneWidth = true; await fits('first request 406'); await shot('13-edu-first-request-dark-406'); await size(360, 740, true); await fits('first request 360'); await shot('13-edu-first-request-dark-360'); await size(1280, 800); innerPhoneWidth = false }
      check(id + ': nothing is installed before a tap', world.installs.length === 0, JSON.stringify(world.installs))
      // back to the field question with the foot's « Back » (the mockup shows the current question only, no reply pills)
      for (let i = 0; i < 6 && (await turn()) !== 'field'; i += 1) await press('[data-ob-foot="back"]')
      await onTurn('field')
    }
    check('editing a reply asks the later questions again', (await turn()) === 'field' && (await ob(`return r.querySelectorAll('.kb-ob-turn[data-turn="kit"]').length`)) === 0)
  }

  /* ── 3. the person's own field ── */
  if (wanted('own')) {
    console.log('\n# the own field: with a model, with a slow one, without one')
    await firstRun({ localModel: true })
    check('with a model already there, the first question is the field', await onTurn('field'))
    check('and no opening picture', (await ob(`return r.querySelector('.kb-ob-splash') === null`)) === true)
    const asked0 = modelAsked.filter((x) => x === 'suggest').length
    // With a model the field question is a description first (the mockup); Kaby says back what it understood, or offers a field.
    check('with a model, the field question is a description', (await ob(`return r.querySelector('textarea[data-ob-first="aboutDraft"]') !== null`)) === true)
    await type('textarea[data-ob-first="aboutDraft"]', 'physiotherapist in private practice'); await submit('textarea[data-ob-first="aboutDraft"]')
    await waitFor(page, `document.querySelector('.kb-ob [data-ob-first="offer"], .kb-ob [data-ob-first="about-yes"]') !== null`, 20000)
    const said = await ob(`const o = r.querySelector('[data-ob-first="offer"]'); return o !== null ? 'offer:' + o.textContent : r.querySelector('[data-ob-first="about-yes"]') !== null ? 'understood' : null`)
    check('with a model: the host asks it, and nothing is picked before the person says yes', modelAsked.filter((x) => x === 'suggest').length === asked0 + 1 && (said === 'offer:Use Health' || said === 'understood'), JSON.stringify([said, modelAsked.slice(-3), await turn(), String(await text()).slice(0, 300)]))
    await shotBoth('20-own-field-offer-dark')
    await press('[data-ob-first="offer"], [data-ob-first="about-yes"]')
    check('accepted with a tap', await onTurn('goal'))
    await firstRun({ localModel: true })
    await onTurn('field')
    await type('textarea[data-ob-first="aboutDraft"]', 'slow food workshop'); await submit('textarea[data-ob-first="aboutDraft"]')
    await sleep(700)
    check('while the model thinks, Kaby says so', String(await text()).includes('Kaby is looking…'))
    await shotBoth('21-own-field-thinking-dark')
    const t1 = Date.now()
    const went = await onTurn('goal', 16000)
    check('a model slower than 8 s: the conversation goes on with the general kit and the person\'s own words', went && Date.now() - t1 < 11000 && String(await text()).includes('slow food workshop'), String(Date.now() - t1))
    await shotBoth('22-own-field-timeout-dark')
    await firstRun()
    await say('Other ways to start'); await say('Skip for now'); await onTurn('field')
    const asked1 = modelAsked.length
    await say('Write my answer'); await type('input[data-ob-first="fieldDraft"]', 'physiotherapist'); await submit('input[data-ob-first="fieldDraft"]'); await sleep(600)
    check('without a model nothing is asked of any model', modelAsked.length === asked1)
    check('the words of the packs may still offer a field, or the general one is taken', (await ob(`return r.querySelector('[data-ob-first="offer"]') !== null`)) === true || (await turn()) === 'goal', String(await turn()))
    await shotBoth('23-own-field-no-model-dark')
  }

  /* ── 4. the first request, the kit added without a word, the first answer and the two cards ── */
  if (wanted('install')) {
    console.log('\n# the first request, the quiet kit, the cards after the answer')
    await firstRun({ account: true })
    await onTurn('field')
    await pickField('edu'); await onTurn('goal'); await pickGoal(); await kitReady()
    check('no kit on screen: a free field and its ideas', (await ob(`return r.querySelector('.kb-ob-kit') === null && r.querySelector('textarea[data-ob-first="taskDraft"]') !== null && r.querySelectorAll('[data-ob-idea]').length > 0`)) === true)
    await shotBoth('30-first-request-dark')
    await sendFirst()
    const closed = await waitFor(page, `document.querySelector('.kb-ob') === null`, 20000)
    check('then the first run ends on the chat', closed !== null)
    check('no automation was made at the start', !world.installs.some((x) => String(x).startsWith('auto:')), JSON.stringify(world.installs))
    check('the host recorded a finished first run with the field', savedState().completed === true && savedState().profil === 'edu', JSON.stringify({ c: savedState().completed, p: savedState().profil }))
    check('the starting model was asked for, as a new person\'s', world.calls.some((c) => c.name === 'model-auto' && c.body.starter === true))
    check('the account\'s memory got one line', world.calls.some((c) => c.name === 'memory'))
    // The kit's first automation is offered first, off until yes (owner, 2026-12-03): « No thanks » makes nothing.
    const offer = await waitFor(page, `document.querySelector('[data-kb="first-auto"], [data-kb="first-about"]') !== null`, 45000)
    if (offer !== null && (await q(`document.querySelector('[data-kb="first-auto"]') !== null`)) === true) {
      await shot('31-chat-auto-card-dark-1280')
      await q(`(() => { const b = document.querySelector('[data-kb="first-auto-no"]'); if (b) b.click(); return true })()`)
      check('« No thanks » made no automation', !world.installs.some((x) => String(x).startsWith('auto:')), JSON.stringify(world.installs))
    }
    const about = await waitFor(page, `document.querySelector('[data-kb="first-about"]') !== null`, 15000)
    check('the task was sent, the chat answered, and « Tell Kaby about you » waits above the box', about !== null && modelAsked.includes('chat'), JSON.stringify(modelAsked.slice(-4)) + ' ' + String(await q(`JSON.stringify({ after: localStorage.getItem('kybernos.ob.after'), dock: [...document.querySelectorAll('[data-kb]')].map((e) => e.getAttribute('data-kb')).filter((x) => /first|model/.test(x)), url: location.pathname + location.hash, dbg: window.__kbObDbg })`)))
    await shot('31-chat-about-card-dark-1280')
    await size(406, 880, true)
    check('the card fits a 406 px window', (await q(`(() => { const c = document.querySelector('[data-kb="first-about"]'); if (!c) return false; const b = c.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && b.height > 0 })()`)) === true)
    await shot('31-chat-about-card-dark-406')
    await size(1280, 800)
    await q(`(() => { const b = document.querySelector('[data-kb="first-about-no"]'); if (b) b.click(); return true })()`)
    const plan = await waitFor(page, `document.querySelector('[data-kb="first-plan"]') !== null`, 10000)
    check('« Not now » leaves one plan card, for an account', plan !== null)
    await shot('32-chat-plan-card-dark-1280')
    await size(406, 880, true)
    check('the card fits a 406 px window', (await q(`(() => { const c = document.querySelector('[data-kb="first-plan"]'); if (!c) return false; const b = c.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && b.height > 0 })()`)) === true)
    await shot('32-chat-plan-card-dark-406')
    await size(1280, 800)
    await q(`(() => { const b = document.querySelector('[data-kb="first-plan-no"]'); if (b) b.click(); return true })()`)
    await sleep(500)
    await page.send('Page.reload', { ignoreCache: true }); await sleep(4000)
    check('both cards are shown once: nothing after a reload', (await q(`document.querySelector('[data-kb="first-plan"], [data-kb="first-about"], [data-kb="first-auto"]') === null && document.querySelector('.kb-ob') === null`)) === true)
  }

  /* ── 5. a replay installs nothing twice ── */
  if (wanted('replay')) {
    console.log('\n# a replay')
    await firstRun({ account: true, teams: [] })
    await onTurn('field'); await pickField('edu'); await onTurn('goal'); await pickGoal(); await kitReady()
    await sendFirst(); await waitFor(page, `document.querySelector('.kb-ob') === null`, 20000)
    // The kit is added without a word, after the first request is sent: wait until its installs stop coming.
    for (let i = 0, n = -1; i < 60 && !(world.installs.length > 0 && world.installs.length === n); i += 1) { n = world.installs.length; await sleep(1000) }
    const made = { skills: world.skills.slice(), teams: world.teams.slice(), tasks: world.tasks.slice() }
    check('the first pass installed the kit', world.installs.length > 0, JSON.stringify(world.installs))
    await sleep(1500)
    world.installs = []; world.calls = []
    await q(`(() => { localStorage.removeItem('kybernos.ob.after'); window.dispatchEvent(new CustomEvent('kybernos:onboarding', { detail: { action: 'replay' } })); return true })()`)
    check('a replay opens on the field, with no opening picture', (await onTurn('field')) && (await ob(`return r.querySelector('.kb-ob-splash') === null`)) === true)
    await pickField('edu'); await onTurn('goal'); await pickGoal(); await kitReady()
    await shotBoth('40-replay-first-request-dark')
    await sendFirst(); await waitFor(page, `document.querySelector('.kb-ob') === null`, 20000)
    await sleep(8000)
    check('nothing is installed a second time', world.installs.length === 0, JSON.stringify(world.installs))
    check('and the starting model is left alone', !world.calls.some((c) => c.name === 'model-auto' && c.body.starter === true))
  }

  /* ── 6. an own key ── */
  if (wanted('key')) {
    console.log('\n# an own API key')
    await firstRun()
    await say('Other ways to start'); await press('[data-ob-first="key"]')
    check('the key field is there', (await ob(`return r.querySelector('input[data-ob-first="key"]') !== null`)) === true, String(await text()).slice(0, 200))
    await shotBoth('50-key-dark')
    await type('input[data-ob-first="key"]', 'sk-ant-api03-sandbox-only-not-a-real-key-0000000000000000000000000000'); await submit('input[data-ob-first="key"]')
    const field = await onTurn('field', 25000)
    check('a checked key is saved and the field follows', field && world.calls.some((c) => c.name === 'key-check'), String(await text()).slice(0, 200))
    check('the key reached the sandbox\'s credentials (by name only)', /ANTHROPIC|anthropic/.test(read('.credentials.yaml')))
    try { if (credsBackup !== null) writeFileSync(credsFile, credsBackup) } catch (e) { /* the sandbox is nobody's */ }
    await writeSettings('dark')
  }

  /* ── 7. no model at all ── */
  if (wanted('nomodel')) {
    console.log('\n# no model: the kit says so')
    await firstRun()
    await say('Other ways to start'); await say('Skip for now'); await onTurn('field')
    await pickField('fin'); await onTurn('goal'); await pickGoal(); await kitReady()
    check('without a model the kit offers the sign-in and « Continue », and no task to run', String(await text()).includes('This chat can’t answer yet.') && (await ob(`return r.querySelector('[data-ob-first="send"]') === null`)) === true)
    await shot('60-no-model-kit-dark-1280')
    await size(406, 880, true); innerPhoneWidth = true; await fits('no model 406'); await shot('60-no-model-kit-dark-406'); await size(1280, 800); innerPhoneWidth = false
    await press('[data-ob-foot="later"]')
    check('« Skip » ends the first run, and the host records it', (await waitFor(page, `document.querySelector('.kb-ob') === null`, 20000)) !== null && savedState().completed === true, JSON.stringify(savedState()))
  }

  /* ── 8. light and dark, three sizes ── */
  if (wanted('look')) {
    console.log('\n# light and dark, 360, 406 and 1280')
    for (const theme of ['dark', 'light']) {
      await writeSettings(theme)
      await firstRun({}, { splash: 'keep' })
      await size(406, 880, true); await shot('70-splash-' + theme + '-406'); await size(1280, 800)
      await ob(`const s = r.querySelector('.kb-ob-splash [data-ob-first="start"]'); if (s) s.click(); return true`)
      await onTurn('signin')
      const isDark = await ob(`return r.classList.contains('kb-ob-dark')`)
      check(theme + ': the first run follows the theme', isDark === (theme === 'dark'), String(isDark))
      const walk = async (name) => {
        for (const [w, h] of [[1280, 800], [406, 880], [360, 740]]) {
          await size(w, h, w < 700); innerPhoneWidth = w < 700
          await fits(theme + ' ' + name + ' ' + w)
          await shot('71-' + name + '-' + theme + '-' + w)
        }
        await size(1280, 800); innerPhoneWidth = false
      }
      await walk('signin')
      await say('Other ways to start'); await walk('other-ways'); await say('Skip for now'); await onTurn('field')
      await walk('field')
      await pickField('immo'); await onTurn('goal'); await walk('goal')
      await pickGoal(); await kitReady(); await walk('kit')
    }
    await writeSettings('dark')
  }

  /* ── 9. Arabic ── */
  if (wanted('arabic')) {
    console.log('\n# Arabic, right to left')
    await firstRun()
    await ob(`const s = r.querySelector('select.kb-ob-lang'); s.value = 'ar'; s.dispatchEvent(new Event('change', { bubbles: true })); return true`); await sleep(500)
    check('Arabic reads right to left', (await ob(`return r.getAttribute('dir') + ' ' + r.getAttribute('lang') + ' ' + r.querySelector('.kb-ob-bub b').textContent`)) === 'rtl ar مرحبًا، أنا Kaby.')
    const latin = () => ob(`const brand = /^(Kaby|Kybernos|Google|Apple|English|Français|Español|API|OpenAI|Anthropic|DeepSeek|Gemini)$/; const out = []; const walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode(); n; n = walk.nextNode()) { const t = n.textContent.trim(); const el = n.parentElement; if (!t || el.closest('style, option, .kb-ob-guid, .kb-ob-pill, .kb-ob-item')) continue; if (!/[\\u0600-\\u06FF]/.test(t) && /[A-Za-z]{3}/.test(t) && !t.split(/[^A-Za-z]+/).filter(Boolean).every((w) => brand.test(w))) out.push(t.slice(0, 60)) } return out`)
    const walk = async (name) => {
      const left = await latin()
      check('ar ' + name + ': no sentence left in English', Array.isArray(left) && left.length === 0, JSON.stringify(left))
      for (const [w, h] of [[1280, 800], [406, 880]]) { await size(w, h, w < 700); innerPhoneWidth = w < 700; await fits('ar ' + name + ' ' + w); await shot('80-' + name + '-ar-' + w) }
      await size(1280, 800); innerPhoneWidth = false
    }
    await walk('signin')
    await press('button.kb-ob-link'); await walk('other-ways')
    await ob(`const l = [...r.querySelectorAll('.kb-ob-choices button.kb-ob-link')]; l[l.length - 1].click(); return true`); await onTurn('field'); await walk('field')
    await pickField('mkt'); await onTurn('goal'); await walk('goal')
    await pickGoal(); await kitReady(); await walk('kit')
  }

  /* ── 10. reduced motion ── */
  if (wanted('motion')) {
    console.log('\n# reduced motion')
    await motion(true)
    await firstRun({}, { splash: 'keep' })
    const loops = () => ob(`return [...r.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && s.animationIterationCount.split(',').some((c) => c.trim() === 'infinite') }).map((e) => String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className)).slice(0, 5)`)
    check('reduced motion: nothing loops on the opening picture', ((await loops()) || ['?']).length === 0, JSON.stringify(await loops()))
    await shot('90-splash-reduced-motion')
    await ob(`const s = r.querySelector('.kb-ob-splash [data-ob-first="start"]'); if (s) s.click(); return true`)
    await onTurn('signin')
    check('reduced motion: nothing loops in the conversation', ((await loops()) || ['?']).length === 0, JSON.stringify(await loops()))
    await say('Other ways to start'); await say('Skip for now')
    check('and the next question comes at once, with no typing dots', (await ob(`return r.querySelector('.kb-ob-turn:last-of-type .kb-ob-choices') !== null`)) === true)
    await motion(false)
  }

  /* ── 11. as the phone app shows it ── */
  if (wanted('phone')) {
    console.log('\n# the phone app (html.kb-app), 406 x 880')
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const add = () => { if (document.documentElement) document.documentElement.classList.add('kb-app') }; add(); new MutationObserver(add).observe(document, { childList: true }); window.__KB_FIRST_LANG__ = 'fr' })()` })
    await size(406, 880, true); innerPhoneWidth = true
    resetWorld(); freshState()
    await q(`(() => { localStorage.removeItem('kybernos.ob.after'); localStorage.removeItem('kybernos.theme.lang'); return true })()`)
    check('the first run opens in the phone app', (await reload()) && (await waitFor(page, `document.querySelector('.kb-ob .kb-ob-choices') !== null`, 20000)) !== null)
    await sleep(500)
    check('no opening picture there (the app has its own)', (await ob(`return r.querySelector('.kb-ob-splash') === null && r.classList.contains('kb-ob-phone')`)) === true)
    check('the language picked on the app\'s first screen is kept', (await ob(`return r.getAttribute('lang') + ' ' + r.querySelector('.kb-ob-bub b').textContent`)) === 'fr Salut, moi c’est Kaby.')
    check('on the first step the phone Back stays the app\'s', (await ob(`return r.hasAttribute('data-kb-ob-back')`)) === false)
    check('the first run covers the whole window', (await ob(`const b = r.getBoundingClientRect(); return Math.round(b.width) === innerWidth && Math.round(b.height) >= innerHeight - 1`)) === true)
    await fits('phone signin'); await shot('95-phone-signin-406')
    await say('Autres façons de commencer'); await say('Passer pour l’instant'); await onTurn('field')
    check('further on, Back steps back', (await ob(`return r.hasAttribute('data-kb-ob-back')`)) === true)
    await fits('phone field'); await shot('96-phone-field-406')
    await say('Écrire mon domaine')
    check('a field to type in does not raise the keyboard by itself', (await q(`document.activeElement === null || document.activeElement.tagName !== 'INPUT'`)) === true)
    for (const t of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type: t, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(500)
    check('Back (Escape) returns to the question before', (await turn()) === 'signin', String(await turn()))
    await say('Autres façons de commencer'); await say('Passer pour l’instant'); await onTurn('field')
    await pickField('immo'); await onTurn('goal'); await pickGoal(); await kitReady(); await sleep(400)
    check('on a phone, the kit message comes to the top of the screen once the kit has loaded', (await ob(`const m = r.querySelector('.kb-ob-main'); const t = [...r.querySelectorAll('.kb-ob-turn')].pop(); const top = t.getBoundingClientRect().top - m.getBoundingClientRect().top; return top >= 0 && (top <= 16 || m.scrollTop + m.clientHeight >= m.scrollHeight - 2)`)) === true)
    await fits('phone kit'); await shot('97-phone-kit-406')
    innerPhoneWidth = false
  }

  const errs = (page.errs || []).filter((e) => /kb-ob|kbOb|onboarding/i.test(e))
  check('no page error from the first run', errs.length === 0, JSON.stringify(errs.slice(0, 3)))
} catch (e) {
  check('the run reached its end', false, String(e && e.stack ? e.stack : e).slice(0, 400))
} finally {
  try { await live.close() } catch (e) { /* gone */ }
  modelServer.close()
  restoreSandbox()
  console.log('\nscreenshots: ' + shotDir)
  verdict() // in the finally
  process.exit(fails === 0 ? 0 : 1)
}
