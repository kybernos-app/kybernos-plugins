#!/usr/bin/env node
// What the Automations page gained after its board, in a real GUI: Discover (the templates and the chat they open), the Cards view, the
// Workflow canvas (cards that move, nine styles, the webhook as a card), the lessons of the runs and the two settings that write a stable
// automation down as a skill.
//
//   source scripts/sandbox/env.sh && node scripts/check-automations-discover-live.mjs [--shots <dir>]
//
// Needs a DSH that serves this checkout (scripts/sandbox/start.sh) and that was started AFTER the host routes it uses (automation-skills,
// automation-settings). Refuses :3080 and any DSH home that is not a sandbox's. It WRITES the sandbox's kybernos/tasks.json (three
// automations: a stable one, one that failed, a young one), automation-settings.json, automation-skills.json and one skill folder, and puts
// them all back as they were. No model is called and nothing leaves the machine: the runs of the seeded automations point at no session,
// so the journals are « not read » (that state is part of what is checked); the graph of a real journal is proved by the unit tests.
//
// What it proves:
//   - Discover: twelve cards in four families, the filter, the logos of the apps (the connectors catalogue's own), the page of a template (cover
//     drawn in code, an Integrations list with the logos, four sections), no image file anywhere, and « Use this template » opening a NEW chat
//     whose draft starts with « Follow this conversation in my language: <the page's language> », then names the skill, carries the questions
//     and asks for an automation left OFF;
//   - Cards: the fourth view, one card per automation, the failed one outlined and « To review », figures that claim nothing unread;
//   - List: the success column, a percentage and the last ten runs as bars, from the history alone;
//   - Workflow: two tabs (no Webhook tab, no Journal tab), the cards, a card's title stays inside it, a click opens the panel with the whole
//     instruction, the guard mark and Previous / Next; Flow, Text and Code as quiet icons;
//   - Canvas: nine styles in a menu and one choice for the page, a card dragged with a real mouse and kept per automation, « Tidy up »; the
//     webhook added from the schedule's panel, drawn as a card, its address hidden until revealed, then revoked;
//   - Lessons (in Sessions, under the run): how far an automation is, and for a stable one the button that writes the skill (the file is on disk, readable by
//     the person only, with the steps and none of the automation's secrets); the same click twice writes nothing more;
//   - Workspace of the runs: the form offers the dedicated « Automations » workspace and the person's own, the choice is saved as an id and
//     named on the page, and a real « Run now » lands the session in the chosen workspace, else in the dedicated one (a folder the host
//     made under the DSH home);
//   - Settings › Automations: the switch and the choice are saved in the file the host reads;
//   - a phone width (390 px): no horizontal scroll on Discover, a template, the Cards.
// Exit code 0 / 1 / 3 (3 = inconclusive: no sandbox).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, clickText, openSettings, goToSettingsPage } from './live-page.mjs'
import { openAutomationsPage, showAutomationsSection } from './lib-open-automations-live.mjs'

const args = process.argv.slice(2)
const shotDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => { if (ok) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) } }

const host = process.env.KB_HOST || '127.0.0.1:3080'
const home = process.env.DSH_HOME || ''
if (host === '127.0.0.1:3080') { console.error('○ inconclusive: this check needs a DSH that serves this checkout (a sandbox instance), not the one on :3080. Set KB_HOST, DSH_HOME and HOME (source scripts/sandbox/env.sh).'); process.exit(3) }
if (home === '' || home.indexOf('.kybernos-sandbox') < 0) { console.error('○ inconclusive: DSH_HOME is not a sandbox home (' + (home === '' ? 'unset' : 'not under .kybernos-sandbox') + '): this check writes tasks.json and refuses to.'); process.exit(3) }

const kyb = join(home, 'kybernos')
const files = { tasks: join(kyb, 'tasks.json'), settings: join(kyb, 'automation-settings.json'), records: join(kyb, 'automation-skills.json') }
const skillDir = join(home, 'skills', 'check-stable-report')
const originals = {}
for (const k of Object.keys(files)) originals[k] = existsSync(files[k]) ? readFileSync(files[k], 'utf8') : null
const writeAtomic = (file, text) => { mkdirSync(kyb, { recursive: true }); const tmp = file + '.tmp-discover-check'; writeFileSync(tmp, text, { mode: 0o600 }); renameSync(tmp, file) }
const restore = () => {
  for (const k of Object.keys(files)) { try { if (originals[k] === null) rmSync(files[k], { force: true }); else writeAtomic(files[k], originals[k]) } catch (e) { /* the sandbox is disposable */ } }
  try { rmSync(skillDir, { recursive: true, force: true }) } catch (e) { /* nothing to remove */ }
}

// ── Three automations: stable (six runs, no failure), failed (the newest run wrote a failure note), young (one run) ────────────────
const day = (d, h) => new Date(Date.UTC(2026, 8, d, h, 0, 0)).toISOString()
const stamp = new Date().toISOString()
const mk = (id, name, prompt, history) => ({ id, createdAt: stamp, updatedAt: stamp, name, prompt, schedule: { mode: 'cron', cron: '0 8 * * 1', tz: 'UTC' }, runsOn: 'local', active: false, approvals: 'ask', notify: [], history, lastRun: history.length > 0 ? history[history.length - 1].at : null, nextRun: null })
const fired = (d, n) => ({ at: day(d, 8), sessionId: 'seed-session-' + n, status: 'fired' })
const SEED = [
  mk('chk-stable', 'Check stable report', 'Write the weekly report.\n1. PREFLIGHT (required): check that the shared folder is reachable before anything else; stop with a clear reason if it is not.\n2. Read the numbers of the week from the sheet and write the report in two paragraphs.\n3. Save the report in the reports folder.', [1, 2, 3, 4, 5, 6].map((d) => fired(d, d))),
  mk('chk-failed', 'Check failed report', '1. Fetch the numbers.\n2. Write the report.', [fired(1, 11), fired(2, 12), { at: new Date(Date.UTC(2026, 8, 2, 8, 3, 0)).toISOString(), sessionId: null, status: 'error', error: 'the shared folder was not reachable' }]),
  mk('chk-young', 'Check young report', '1. Reply with the single word OK.', [fired(3, 21)]),
]
writeAtomic(files.tasks, JSON.stringify(SEED, null, 2))
rmSync(files.records, { force: true })
writeAtomic(files.settings, JSON.stringify({ version: 1, showNativeTasks: false, paused: false, autoSkill: false, stableAfter: 5 }, null, 2))
rmSync(skillDir, { recursive: true, force: true })

const live = await openLivePage({ width: 1500, height: 1000 }).catch((e) => { restore(); console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (expr, ms) => (await page.evalJs(expr, ms)).val
const poll = async (fn, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(250) } }
const shot = async (name) => { if (shotDir !== null) { try { mkdirSync(shotDir, { recursive: true }); await page.shot(join(shotDir, name + '.png')) } catch (e) { /* no screenshot */ } } }
const q = (sel) => val(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
const click = (sel) => val(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b || b.disabled) return false; b.click(); return true })()`)
// Really on screen: it has a size and it is what a finger would touch at its centre (a page hidden behind the Settings overlay is not).
const shown = (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const t = document.elementFromPoint(Math.min(innerWidth - 2, r.left + Math.min(r.width, 40) / 2), Math.min(innerHeight - 2, Math.max(2, r.top + Math.min(r.height, 20) / 2))); return !!t && e.contains(t) })()`)
const text = (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : '' })()`)
const exceptions = []
page.on('Runtime.exceptionThrown', (p) => { exceptions.push(String((p.exceptionDetails && (p.exceptionDetails.text + ' ' + ((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || ''))) || '').slice(0, 200)) })

const openAutomations = async () => {
  await sleep(1500)
  if ((await val(`/Add an API key to get started/.test(document.body.innerText)`)) === true) await clickText(page, 'Configure later')
  for (let i = 0; i < 4; i += 1) {
    if (await openAutomationsPage(page, 8000)) {
      // The module lands on its Home when Tables is on: show the Automations section (rail or tabs).
      await showAutomationsSection(page, 'yours')
      await poll(async () => (await q('.kba-lcard, [data-kb="auto-card"], [data-kb^="view-"]')) > 0 || (await q('[data-kb="automations-onboarding"]')) > 0, 4000)
      return true
    }
  }
  return false
}
const openTask = async (name) => {
  await poll(async () => (await val(`document.body.innerText.indexOf(${JSON.stringify(name)}) >= 0`)) === true, 15000)
  return val(`(() => { const el = Array.from(document.querySelectorAll('*')).find((e) => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(name)}); if (!el) return false; el.click(); return true })()`)
}
const backToList = async () => { await click('.kba-crumb'); await poll(() => q('[data-kb="page-automations"]'), 6000) }
const tab = (label) => val(`(() => { const b = Array.from(document.querySelectorAll('[data-kb^="tab-"]')).find((x) => ${label instanceof RegExp ? label + '.test(x.textContent)' : 'x.textContent === ' + JSON.stringify(label)}); if (!b) return false; b.click(); return true })()`)

try {
  console.log('Automations — Discover, Cards, Flow, Journal lessons, settings (live GUI, sandbox)')
  check('the Automations page opens', await openAutomations())
  await poll(() => q('.kba-lcard'), 15000)

  console.log('\n── List ──')
  check('every row has a success cell: a percentage and the last ten runs as bars', (await poll(async () => (await q('[data-kb="row-success"]')) === 3, 6000)) === true)
  const succOf = (name) => val(`(() => { const row = Array.from(document.querySelectorAll('.kba-rowline')).find((r) => r.innerText.indexOf(${JSON.stringify(name)}) >= 0); const c = row && row.querySelector('[data-kb="row-success"]'); return c ? c.innerText.replace(/\\s+/g, ' ').trim() + '|' + c.querySelectorAll('.kba-bars i').length + '|' + c.querySelectorAll('.kba-bars i.x').length : '' })()`)
  check('...a stable automation reads 100 % with six ok bars, the one that failed reads 50 % with a bad bar, from the history alone', (await succOf('Check stable report')) === '100%|6|0' && (await succOf('Check failed report')) === '50%|2|1', { stable: await succOf('Check stable report'), failed: await succOf('Check failed report') })

  console.log('\n── Discover ──')
  // The Team tab comes third (shown locked while the sandbox is signed out); it is absent only when the person has no team feature at all.
  check('the Discover section opens from its entry', (await click('[data-kb="section-discover"]')) === true || (await click('[data-kb="tpl-discover"] button')) === true || (await q('[data-kb="tpl-discover"]')) === 1, await val(`Array.from(document.querySelectorAll('[data-kb^="section-"]')).map((b) => b.dataset.kb).join()`))
  await poll(() => q('[data-kb="tpl-card"]'), 6000)
  check('Discover lists twelve templates', (await poll(() => q('[data-kb="tpl-card"]'), 5000)) === 12)
  check('...in four families (4 + 3 + 4 + 1) that the chips filter', await (async () => {
    const out = []
    for (const c of ['social', 'prospecting', 'support', 'skills', 'all']) { await click('[data-kb="tpl-cat-' + c + '"]'); await sleep(200); out.push(await q('[data-kb="tpl-card"]')) }
    return out.join() === '4,3,4,1,12'
  })())
  await val(`(() => { const i = document.querySelector('.kbtd-search'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'whatsapp'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  check('...and the search finds a word in the title, the text, the tags or the apps', (await poll(async () => (await q('[data-kb="tpl-card"]')) === 2, 4000)) === true)
  await val(`(() => { const i = document.querySelector('.kbtd-search'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await poll(async () => (await q('[data-kb="tpl-card"]')) === 12, 3000)
  check('a card is compact: no image, no cover, an « Import » button', (await q('[data-kb="tpl-card"] img, [data-kb="tpl-card"] svg.kbtd-cover-svg')) === 0 && (await q('[data-kb="tpl-card"] [data-kb="tpl-import"]')) === 12)
  check('the apps of a card show the real logos of the connectors catalogue, and the initial of the one it does not know', (await poll(async () => (await q('[data-tpl="prosp-calls"] .kbtd-app.logo svg')) === 2, 8000)) === true && (await q('[data-tpl="prosp-calls"] .kbtd-app:not(.logo)')) === 1)
  check('...on a white tile, whatever the theme', (await val(`getComputedStyle(document.querySelector('[data-tpl="prosp-calls"] .kbtd-app.logo')).backgroundColor`)) === 'rgb(255, 255, 255)')
  await shot('discover')
  await click('[data-tpl="social-daily"]')
  check('a card opens the page of its template: a cover drawn in code, an Integrations list and four sections, no image file', (await poll(() => q('[data-kb="tpl-detail"]'), 4000)) === 1 && (await q('.kbtd-cover svg')) === 1 && (await q('.kbtd-sec')) === 5 && (await q('[data-kb="tpl-detail"] img')) === 0)
  check('...the Integrations list names each app with its logo (Instagram, TikTok, Google Drive)', /Instagram/.test(await text('[data-kb="tpl-apps"]')) && (await q('[data-kb="tpl-apps"] .kbtd-app.logo svg')) === 3)
  check('...whose steps are the model steps and the tool steps, the first being the memory check', /PREFLIGHT/.test(await text('.kbtd-step')) && (await val(`document.querySelectorAll('.kbtd-step .kba-cc.cc-ai').length`)) >= 2)
  await shot('discover-detail')
  await click('[data-kb="tpl-use"]')
  const draft = await poll(async () => { const t = await val(`(() => { const e = document.querySelector('[contenteditable="true"]'); return e ? e.innerText : '' })()`); return /automation-creator/.test(t) ? t.replace(/\n+/g, '\n') : '' }, 20000)
  const draftLines = typeof draft === 'string' ? draft.split('\n') : []
  check('« Use this template » opens a NEW chat whose draft starts with « Follow this conversation in my language: <the page\'s language> »', /^Follow this conversation in my language: [A-Za-z]+ \([a-z-]+\)$/.test(draftLines[0] || ''), draftLines[0])
  check('...then the skill and the template', (draftLines[1] || '').startsWith('Skill automation-creator') && /Daily post pack/.test(draft), String(draft).slice(0, 160))
  check('...carrying the steps, the questions with their options, what to connect and the rules', /1\. PREFLIGHT/.test(draft) && /Where should the posts go\? Options: Instagram/.test(draft) && /What I will need to connect/.test(draft) && /Rules to keep in the steps/.test(draft))
  check('...and asking for an automation that stays OFF (nothing is created by the click)', /active: false/.test(draft) && (await val(`document.body.innerText.indexOf('Daily post pack') >= 0`)) === true)
  check('the Automations page comes back', await openAutomations())
  await poll(() => q('.kba-lcard'), 15000)

  console.log('\n── Cards ──')
  const views = await poll(() => val(`Array.from(document.querySelectorAll('[data-kb^="view-"]')).map((b) => b.dataset.kb.slice(5)).join()`), 15000)
  check('the toolbar offers four views: Columns, Calendar, Cards, List', views === 'columns,calendar,cards,list', views)
  await click('[data-kb="view-cards"]')
  check('Cards draws one card per automation', (await poll(async () => (await q('[data-kb="auto-card"]')) === 3, 8000)) === true, { cards: await q('[data-kb="auto-card"]'), page: (await text('[data-kb="page-automations"]')).slice(0, 160) })
  const cardOf = (id) => `document.querySelector('[data-kb="auto-card"][data-id="${id}"]')`
  check('the card whose last run failed is outlined and says « To review »; the others are not', (await val(`${cardOf('chk-failed')}.classList.contains('attn') && /To review/.test(${cardOf('chk-failed')}.innerText)`)) === true && (await val(`!${cardOf('chk-stable')}.classList.contains('attn') && !${cardOf('chk-young')}.classList.contains('attn')`)) === true)
  check('the figures come from the history: success 100 % / 67 %, runs 6 / 2', await (async () => {
    const t = (id) => val(`${cardOf(id)}.innerText.replace(/\\s+/g, ' ')`)
    const a = await t('chk-stable'); const b = await t('chk-failed')
    return /SUCCESS 100 %/i.test(a) && /RUNS 6/i.test(a) && /SUCCESS 50 %/i.test(b) && /RUNS 2/i.test(b)
  })())
  check('a journal that was not read claims nothing: no duration and no tool', /DURATION —/i.test(await val(`${cardOf('chk-stable')}.innerText.replace(/\\s+/g, ' ')`)) && /TOOLS —/i.test(await val(`${cardOf('chk-stable')}.innerText.replace(/\\s+/g, ' ')`)))
  check('the switch of a card changes nothing by a click on the card itself, and opening a card opens its page', (await val(`${cardOf('chk-young')}.querySelector('[role="switch"]').getAttribute('aria-checked')`)) === 'false' && (await click('[data-kb="auto-card"][data-id="chk-stable"]')) === true && (await poll(() => q('[data-kb="tab-flow"]'), 5000)) === 1)
  await shot('cards')

  console.log('\n── Workflow ──')
  check('the detail has its tabs, Overview, Workflow, Sessions and Versions in the module: no Webhook tab, no Journal tab, and it opens on the Overview', /^Overview\|Workflow\|Sessions · 6(\|Versions)?$/.test(await val(`Array.from(document.querySelectorAll('[data-kb="detail-tabs"] [role="tab"]')).map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).join('|')`)) && (await q('[data-kb="automation-sheet"]')) === 1)
  await click('[data-kb="tab-flow"]')
  check('the Workflow opens on the cards: the trigger, the three steps and the record of the run', (await poll(async () => (await q('[data-kb="flow-card"]')) === 5, 5000)) === true)
  check('Flow, Text and Code are three quiet icons in the toolbar of the canvas, Flow first and chosen', (await val(`Array.from(document.querySelectorAll('[data-kb="flow-canvas"] [data-kb^="view-"]')).map((b) => b.dataset.kb + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join()`)) === 'view-flow*,view-text,view-code')
  check('the title of every card stays inside it (two lines at most, nothing spills)', await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"]')).every((n) => { const r = n.getBoundingClientRect(); return Array.from(n.querySelectorAll('.kbfc-tt b, .kbfc-ft')).every((c) => c.getBoundingClientRect().bottom <= r.bottom + 1 && c.getBoundingClientRect().right <= r.right + 1) })`))
  await val(`document.querySelectorAll('[data-kb="flow-card"]')[1].click()`)
  check('a click opens the panel: type, whole instruction, how it runs, the guard mark', (await poll(() => q('[data-kb="flow-node-panel"]'), 3000)) === 1 && /PREFLIGHT \(required\): check that the shared folder is reachable before anything else; stop with a clear reason if it is not\./.test(await text('[data-kb="flow-node-panel"]')) && /Guard/.test(await text('[data-kb="flow-node-panel"] .kba-nc-head')) && /How it runs/i.test(await text('[data-kb="flow-node-panel"]')))
  await click('[data-kb="flow-next"]')
  check('Next walks to the following step, Previous back', /Read the numbers of the week/.test(await text('[data-kb="flow-node-panel"]')) && (await click('[data-kb="flow-prev"]')) === true && /PREFLIGHT/.test(await text('[data-kb="flow-node-panel"]')))
  await shot('flow')
  await val(`document.querySelector('.kba-nc-x').click()`)
  check('the panel closes', (await q('[data-kb="flow-node-panel"]')) === 0)

  console.log('\n── Canvas: styles, cards that move, the webhook ──')
  check('a button names the style in use, and it follows the app by default', /Kybernos/.test(await text('[data-kb="flow-style"]')) && (await val(`document.querySelector('[data-kb="flow-canvas"]').dataset.style`)) === 'auto')
  await click('[data-kb="flow-style"]')
  check('the style menu offers nine styles', (await poll(() => q('[data-kb="flow-style-menu"] [data-style]'), 3000)) === 9)
  await val(`document.querySelector('[data-kb="flow-style-menu"] [data-style="lg"]').click()`)
  check('picking Ledger restyles the canvas and the choice is remembered', (await poll(async () => (await val(`document.querySelector('[data-kb="flow-canvas"]').dataset.style`)) === 'lg', 3000)) === true && (await val(`localStorage.getItem('kybernos.flowstyle')`)) === 'lg')
  await shot('style-ledger')
  const centre = async (id) => JSON.parse(await val(`(() => { const r = document.querySelector('[data-kb="flow-card"][data-id="${id}"]').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }) })()`))
  const inCanvas = async (id) => JSON.parse(await val(`(() => { const vp = document.querySelector('.kbfc-vp'); const v = vp.getBoundingClientRect(); const k = v.width / vp.offsetWidth; const r = document.querySelector('[data-kb="flow-card"][data-id="${id}"]').getBoundingClientRect(); return JSON.stringify({ x: Math.round((r.left + r.width / 2 - v.left) / k), y: Math.round((r.top + r.height / 2 - v.top) / k) }) })()`))
  const mouse = (type, x, y) => page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  const before = await centre('s2')
  const beforeC = await inCanvas('s2')
  await mouse('mouseMoved', before.x, before.y)
  await mouse('mousePressed', before.x, before.y)
  for (let i = 1; i <= 6; i += 1) await mouse('mouseMoved', before.x + i * 6, before.y + i * 8)
  await mouse('mouseReleased', before.x + 36, before.y + 48)
  await sleep(300)
  const after = await centre('s2')
  check('a card follows the mouse when it is dragged, and the drop opens no panel', after.x > before.x + 20 && after.y > before.y + 30 && (await q('[data-kb="flow-node-panel"]')) === 0, { before, after })
  check('the arrangement is kept for this automation, in this browser', /"s2":\{"dx":-?\d+,"dy":-?\d+\}/.test((await val(`localStorage.getItem('kybernos.flowpos2.wf.chk-stable')`)) || ''))
  await shot('moved')
  const tidied = (await click('[data-kb="flow-reset"]')) === true
  const back = await poll(async () => { const c = await inCanvas('s2'); return Math.abs(c.x - beforeC.x) < 3 && Math.abs(c.y - beforeC.y) < 3 }, 4000)
  check('« Tidy up » appears and puts the cards back, and the kept arrangement goes', tidied === true && back === true && (await val(`localStorage.getItem('kybernos.flowpos2.wf.chk-stable')`)) === null, { tidied, back, beforeC, nowC: await inCanvas('s2'), stored: await val(`localStorage.getItem('kybernos.flowpos2.wf.chk-stable')`) })
  await val(`(() => { document.querySelector('[data-kb="flow-style"]').click() })()`)
  await val(`document.querySelector('[data-kb="flow-style-menu"] [data-style="auto"]').click()`)
  await val(`document.querySelector('[data-kb="flow-card"][data-id="schedule"]').click()`)
  check('a workflow with no webhook offers to add one in the schedule\'s panel', (await poll(() => q('[data-kb="hook-add"]'), 3000)) === 1 && (await q('[data-kb="flow-card"][data-id="hook"]')) === 0)
  await click('[data-kb="hook-add"]')
  check('adding it draws a Webhook card, opens its settings and keeps the address hidden', (await poll(() => q('[data-kb="flow-card"][data-id="hook"]'), 8000)) === 1 && (await poll(() => q('[data-kb="hook-panel"]'), 4000)) === 1 && /secret=•+$/.test(await text('[data-kb="hook-url"]')))
  await click('[data-kb="hook-reveal"]')
  check('Reveal shows the address, Hide hides it again', /secret=[A-Za-z0-9_-]{8,}$/.test(await text('[data-kb="hook-url"]')) && (await click('[data-kb="hook-reveal"]')) === true && /secret=•+$/.test(await text('[data-kb="hook-url"]')))
  await shot('webhook')
  await click('[data-kb="hook-revoke"]')
  await click('.kb-task-btn.danger')
  check('revoking removes the card and the settings', (await poll(async () => (await q('[data-kb="flow-card"][data-id="hook"]')) === 0 && (await q('[data-kb="hook-panel"]')) === 0, 8000)) === true)

  console.log('\n── What the runs used: the model, the skills, the connectors, the Agent Team ──')
  check('with no journal read, the strip says what it will show and the cards carry no model', /show here once the last runs have been read/.test(await text('[data-kb="uses-strip"]')) && (await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"] .kbfc-ch')).every((c) => !/alpha-1/.test(c.textContent))`)) === true)
  // The seeded runs point at no session, so the host has no journal to read: the answer of the route is made up here, in the page, to prove
  // how it is drawn. What a real journal gives is proved by the unit tests of the host and, on real runs, by the probe of the sandbox.
  await val(`(() => { const of = window.fetch; window.__kbFetch0 = of; window.fetch = async (...a) => { if (String(a[0]).indexOf('/tasks/runs') < 0) return of(...a); const ids = decodeURIComponent(String(a[0]).split('ids=')[1] || '').split('&')[0].split(',').filter(Boolean); const runs = {}; for (const id of ids) runs[id] = { startedAt: '2026-09-06T08:00:00.000Z', endedAt: '2026-09-06T08:00:20.000Z', durationMs: 20000, outcome: { state: 'completed' }, models: [{ provider: 'acme', model: 'alpha-1' }], selected: false, turns: 1, steps: 3, toolCalls: 3, nodeCount: 3, final: { thinkMs: 900 }, approvals: [], uses: { skills: [{ name: 'numbers', count: 2 }], apps: [{ name: 'gmail', count: 3 }, { name: 'notion', count: 1 }], agents: [{ name: 'researcher', model: 'beta-2' }, { name: 'checker' }], tools: [{ name: 'bash', count: 4 }] }, nodes: [{ kind: 'bash', label: 'List the folder', ref: { type: 'tool', name: 'bash' }, thinkMs: 1000, runMs: 500, outBytes: 120, ok: true }, { kind: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', label: 'Send the report', ref: { type: 'app', name: 'gmail', apps: ['gmail'] }, thinkMs: 800, runMs: 900, outBytes: 300, ok: true }, { kind: 'spawn_teammate', label: 'Ask a teammate', ref: { type: 'agent', name: 'researcher' }, thinkMs: 700, runMs: 4000, outBytes: 90, ok: true }] }; return new Response(JSON.stringify({ ok: true, runs }), { status: 200, headers: { 'content-type': 'application/json' } }) } })()`)
  await backToList()
  await openTask('Check stable report')
  await click('[data-kb="tab-flow"]') // the page opens on Overview since the sheet came (d0f0d19c): this part reads the Workflow tab
  check('the strip lists, from the runs read, the model, the Agent Team with its models, the skills, the connectors with their logos and the tools', (await poll(async () => /Model\s+alpha-1/.test(await text('[data-kb="uses-strip"]')), 8000)) === true && /Agent team\s+researcher · beta-2\s+checker/.test(await text('[data-kb="uses-strip"]')) && /Skills\s+numbers/.test(await text('[data-kb="uses-strip"]')) && /Connectors\s+gmail.*notion/.test(await text('[data-kb="uses-strip"]')) && /Tools\s+bash/.test(await text('[data-kb="uses-strip"]')) && (await q('[data-kb="uses-strip"] .kba-appuse svg')) >= 1, await text('[data-kb="uses-strip"]'))
  check('a step card carries the model, and the skill its text names', (await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"]')).filter((c) => /alpha-1/.test(c.textContent)).length`)) === 3 && (await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"]')).some((c) => /step 2/.test(c.textContent) && /numbers/.test(c.querySelector('.kbfc-ft').textContent))`)) === true)
  await val(`document.querySelectorAll('[data-kb="flow-card"]')[2].click()`)
  check('the panel of a step says what it uses: the model (and whose), the Agent Team, what the step names', (await poll(() => q('[data-kb="step-uses"]'), 3000)) === 1 && /alpha-1 \(acme\) · the profile's default/.test(await text('[data-kb="step-uses"]')) && /researcher · beta-2, checker/.test(await text('[data-kb="step-uses"]')) && /Named in this step\s+numbers/.test(await text('[data-kb="step-uses"]')), await text('[data-kb="step-uses"]'))
  await shot('uses')
  await click('[data-kb="tab-sessions"]')
  // A run with a readable chat opens as the Journal (Story first); « Advanced » is the view of this pane that this check reads.
  await poll(() => val(`(() => { if (document.querySelector('[data-kb="run-about"]')) return 1; const b = [...document.querySelectorAll('[data-kb="runs-sessions"] .wvs-seg button')].find((x) => x.textContent.trim() === 'Advanced'); if (b) { b.click(); return 1 } return 0 })()`), 6000)
  check('in Sessions, Who ran adds the Agent Team, the skills, the connectors and the tools of that run', (await poll(() => q('[data-kb="run-about"]'), 6000)) === 1 && /Agent team\s+researcher · beta-2, checker/.test(await text('[data-kb="run-about"]')) && /Connectors\s+gmail ×3, notion/.test(await text('[data-kb="run-about"]')) && /Skills\s+numbers ×2/.test(await text('[data-kb="run-about"]')), (await text('[data-kb="run-about"]')).slice(0, 200))
  check('...and the graph says what each call stands for: a tool, a connector, a teammate', (await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"]')).map((c) => c.textContent).join('|')`)).replace(/\s+/g, ' ').match(/Connector/g) !== null && /· researcher/.test(await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"]')).map((c) => c.textContent).join('|')`)) && /· gmail/.test(await val(`Array.from(document.querySelectorAll('[data-kb="flow-card"]')).map((c) => c.textContent).join('|')`)))
  await val(`window.fetch = window.__kbFetch0`)
  await click('[data-kb="tab-flow"]')

  console.log('\n── Lessons, in Sessions ──')
  await click('[data-kb="tab-sessions"]')
  check('the stable automation says it is stable and offers « Create skill »', (await poll(() => q('[data-kb="lesson-create"]'), 6000)) === 1 && /6 times in a row without a failure: stable enough/.test(await text('[data-kb="journal-lesson"]')))
  await shot('lesson')
  await click('[data-kb="lesson-create"]')
  check('the click writes the skill and the card says so', (await poll(async () => /created from this page/.test(await text('[data-kb="journal-lesson"]')), 6000)) === true && (await q('[data-kb="lesson-create"]')) === 0)
  const skillFile = join(skillDir, 'SKILL.md')
  const body = existsSync(skillFile) ? readFileSync(skillFile, 'utf8') : ''
  check('...the file is in the skills folder, for the person only, with the steps and nothing else of the automation', body.startsWith('---\nname: check-stable-report\n') && body.includes('2. Read the numbers of the week') && (statSync(skillFile).mode & 0o777) === 0o600 && !/seed-session|chk-stable|cron/.test(body))
  check('...and what was written is recorded once', existsSync(files.records) && Object.keys(JSON.parse(readFileSync(files.records, 'utf8')).skills).join() === 'chk-stable' && readdirSync(join(home, 'skills')).filter((n) => n.startsWith('check-stable-report')).length === 1)
  await backToList()
  await openTask('Check failed report')
  await click('[data-kb="tab-sessions"]')
  check('an automation that failed says how far it is from stable (none in a row)', (await poll(() => q('[data-kb="journal-lesson"]'), 6000)) === 1 && /0 times in a row without a failure\. At 5 it can become/.test(await text('[data-kb="journal-lesson"]')) && (await q('[data-kb="lesson-create"]')) === 0)
  check('...and the Sessions tab says the journals were not read rather than inventing a duration', await (async () => { await tab(/^Sessions/); await sleep(800); return /not be read/.test(await text('[data-kb="runs-sessions"]')) || /Not read/.test(await text('[data-kb="runs-sessions"]')) })())
  await backToList()

  console.log('\n── Workspace of the runs ──')
  const sessionDirOf = (sid) => { const root = join(home, 'sessions'); try { for (const d of readdirSync(root)) if (existsSync(join(root, d, sid))) return d } catch (e) { /* no sessions yet */ } return null }
  const lastSession = () => { try { const t = JSON.parse(readFileSync(files.tasks, 'utf8')).find((x) => x.id === 'chk-young'); const h = t.history.filter((x) => typeof x.sessionId === 'string' && !x.sessionId.startsWith('seed-')); return { task: t, sid: h.length > 0 ? h[h.length - 1].sessionId : null, n: h.length } } catch (e) { return { task: null, sid: null, n: 0 } } }
  const setSelect = (v) => val(`(() => { const e = document.querySelector('[data-kb="task-workspace"]'); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  // « Run now » is on the page; Schedule, Edit in chat and Delete are in its « more » menu.
  const pressInHead = async (label) => {
    if (label === 'Run now') return val(`(() => { const b = Array.from(document.querySelectorAll('.kba-dhead .kba-btn')).find((x) => x.innerText.trim() === 'Run now'); if (!b) return false; b.click(); return true })()`)
    await click('[data-kb="detail-more"]')
    await poll(() => q('[data-kb="detail-schedule"]'), 3000)
    return click(label === 'Schedule' ? '[data-kb="detail-schedule"]' : '[data-kb="detail-edit-chat"]')
  }
  const waitRun = async (before) => { await pressInHead('Run now'); return poll(() => { const l = lastSession(); return l.n > before ? l : null }, 20000) }
  await openAutomations()
  await poll(() => q('.kba-lcard, [data-kb="auto-card"]'), 10000)
  await openTask('Check young report')
  check('the detail says where the runs land: the dedicated workspace when nothing is chosen', (await poll(async () => /Workspace: Automations/.test(await text('.kba-dmeta')), 5000)) === true, await text('.kba-dmeta'))
  await pressInHead('Schedule')
  check('the form has a Workspace field: the dedicated workspace first, then the person\'s own', (await poll(() => q('[data-kb="task-workspace"]'), 4000)) === 1 && /^Automations \(dedicated workspace\)/.test((await val(`Array.from(document.querySelectorAll('[data-kb="task-workspace"] option')).map((o) => o.textContent).join('|')`)) || '') && (await q('[data-kb="task-workspace"] option')) >= 2)
  const mine = await val(`(() => { const o = Array.from(document.querySelectorAll('[data-kb="task-workspace"] option')).filter((x) => x.value !== ''); return o.length > 0 ? JSON.stringify({ id: o[0].value, name: o[0].textContent }) : null })()`)
  const pickedWs = mine === null ? null : JSON.parse(mine)
  check('...with at least one workspace of the person to choose', pickedWs !== null, mine)
  if (pickedWs !== null) {
    await setSelect(pickedWs.id)
    await click('[data-kb="task-save"]')
    check('saving stores the id of the workspace and nothing else of it', (await poll(() => { try { return JSON.parse(readFileSync(files.tasks, 'utf8')).find((x) => x.id === 'chk-young').workspaceHint === pickedWs.id } catch (e) { return false } }, 6000)) === true)
    check('the detail names the workspace', (await poll(async () => (await text('.kba-dmeta')).indexOf('Workspace: ' + pickedWs.name) >= 0, 5000)) === true, await text('.kba-dmeta'))
    const r1 = await waitRun(lastSession().n)
    const dir1 = r1 ? sessionDirOf(r1.sid) : null
    check('« Run now » starts a real session in the chosen workspace (not in the dedicated folder)', r1 !== null && dir1 !== null && dir1.indexOf('kybernos-automations') < 0, { dir1 })
    await pressInHead('Schedule')
    await poll(() => q('[data-kb="task-workspace"]'), 4000)
    await setSelect('')
    await click('[data-kb="task-save"]')
    check('choosing the dedicated workspace again clears the choice', (await poll(() => { try { return JSON.parse(readFileSync(files.tasks, 'utf8')).find((x) => x.id === 'chk-young').workspaceHint === null } catch (e) { return false } }, 6000)) === true)
  }
  const n0 = lastSession().n
  const r2 = await waitRun(n0)
  const dir2 = r2 ? sessionDirOf(r2.sid) : null
  check('with no choice a real run lands in the dedicated « Automations » workspace', r2 !== null && dir2 !== null && /kybernos-automations--$/.test(dir2), { dir2 })
  check('...a folder the host made under the DSH home, which the engine adopted as a workspace', existsSync(join(home, 'kybernos', 'automations')) && statSync(join(home, 'kybernos', 'automations')).isDirectory())
  await backToList()

  console.log('\n── Settings › Automations ──')
  check('Settings opens', await openSettings(page))
  check('the Automations page of the settings has the switch and the four choices', (await goToSettingsPage(page, /^Automations$/, { marker: `!!document.querySelector('[data-kb="automation-setting-autoSkill"]')` })) === true && (await q('.kbac-segb')) === 4)
  await val(`document.querySelector('[data-kb="automation-setting-autoSkill"] [role="switch"]').click()`)
  await sleep(700)
  await click('[data-kb="stable-10"]')
  await sleep(900)
  const saved = JSON.parse(readFileSync(files.settings, 'utf8'))
  check('a switch and a choice are saved in the file the host reads', saved.autoSkill === true && saved.stableAfter === 10, saved)
  await shot('settings')
  await val(`document.querySelector('[data-kb="automation-setting-autoSkill"] [role="switch"]').click()`)
  await sleep(600)
  await click('[data-kb="stable-5"]')
  await sleep(700)
  check('...and put back', (() => { const s = JSON.parse(readFileSync(files.settings, 'utf8')); return s.autoSkill === false && s.stableAfter === 5 })())

  console.log('\n── Phone width ──')
  // The page is not reloaded: at 390 px the sidebar is folded away, so the menu is no way back to a page the reload would have lost.
  await val(`(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => /Back to workspace/.test(x.innerText)); if (b) b.click() })()`)
  await poll(async () => (await q('button[class*="navCell"]')) === 0, 8000)
  check('the Settings are closed and the Automations page is open again', (await openAutomations()) && (await poll(() => shown('[data-kb="page-automations"]'), 8000)) === true)
  await poll(() => q('.kba-lcard, [data-kb="auto-card"]'), 10000)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(1000)
  const overflow = () => val(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`)
  check('...and is still there at 390 px, as wide as the phone', (await val(`(() => { const e = document.querySelector('[data-kb="page-automations"]'); const r = e ? e.getBoundingClientRect() : null; return !!r && r.width > 300 && r.width <= innerWidth })()`)) === true)
  await click('[data-kb="section-discover"]')
  check('Discover shows its twelve templates at 390 px without scrolling sideways', (await poll(async () => (await q('[data-kb="tpl-card"]')) === 12, 5000)) === true && (await shown('[data-kb="tpl-card"]')) === true && (await overflow()) === false)
  await click('[data-tpl="cs-calls"]')
  check('a template page does not scroll sideways', (await poll(() => q('[data-kb="tpl-detail"]'), 4000)) === 1 && (await q('.kbtd-sec')) === 5 && (await shown('[data-kb="tpl-use"]')) === true && (await overflow()) === false)
  await shot('phone-template')
  await click('[data-kb="tpl-back"]')
  await click('[data-kb="section-yours"]')
  await sleep(400)
  await click('[data-kb="view-cards"]')
  check('the Cards do not scroll sideways', (await poll(async () => (await q('[data-kb="auto-card"]')) === 3, 6000)) === true && (await shown('[data-kb="auto-card"]')) === true && (await overflow()) === false)
  await shot('phone-cards')
  await click('[data-kb="auto-card"][data-id="chk-stable"]')
  await click('[data-kb="tab-flow"]') // it opens on Overview (the sheet); the Workflow is one tab away
  // UJ-119: at 390 px the fourth tab (« Where it runs ») sat beyond the pill and « Sessions · 6 » wrapped onto two lines; the strip now stays inside the screen, its tabs on one line, and scrolls.
  check('the four tabs of an automation stay on one line inside the screen at 390 px (the strip scrolls rather than cutting a tab)', (await val(`(() => { const s = document.querySelector('[data-kb="detail-tabs"]'); if (!s) return false; const r = s.getBoundingClientRect(); const bs = Array.from(s.querySelectorAll('button')); return bs.length === 4 && r.right <= window.innerWidth + 0.5 && bs.every((b) => b.getBoundingClientRect().height <= 40) && (s.scrollWidth <= s.clientWidth + 1 || ['auto', 'scroll'].includes(getComputedStyle(s).overflowX)) })()`)) === true)
  check('an automation shows its Workflow at 390 px: the canvas is there and the page does not scroll sideways', (await poll(() => shown('[data-kb="flow-canvas"]'), 6000)) === true && (await overflow()) === false)
  await val(`document.querySelectorAll('[data-kb="flow-card"]')[1].click()`)
  await val(`(() => { const p = document.querySelector('[data-kb="flow-node-panel"]'); if (p) p.scrollIntoView() })()`)
  check('...a card opens its panel under the canvas, still without scrolling sideways', (await poll(() => shown('[data-kb="flow-node-panel"]'), 4000)) === true && (await overflow()) === false)
  await shot('phone-workflow')
  await click('[data-kb="tab-sessions"]')
  check('...and so does Sessions (the runs, their graph and the logs)', (await poll(() => shown('[data-kb="runs-sessions"]'), 6000)) === true && (await overflow()) === false)
  await shot('phone-sessions')
  check('no script error from the page', exceptions.length === 0, exceptions.slice(0, 3))
} catch (e) {
  fail += 1
  console.log('  ✗ the check stopped: ' + (e && e.message ? e.message : String(e)))
} finally {
  try { await page.send('Emulation.clearDeviceMetricsOverride') } catch (e) { /* the page went away */ }
  await live.close()
  restore()
}
console.log('\n' + pass + ' passed, ' + fail + ' failed')
process.exit(fail > 0 ? 1 : 0)
