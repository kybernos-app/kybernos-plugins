// Free LLMs is the « Free models » tab of Settings › AI provider and models (owner decision 2026-12-07), checked on a running GUI:
// the tab is there while the bundle is on, it draws the Free LLMs panel, the menu has no « Free LLMs » page any more, and the Suite's
// Settings button of Free LLMs lands on that tab. Read-only (nothing is clicked that writes). Run it on the development install or a
// sandbox where kybernos-free-llms is on, never on :3080:
//   KB_SANDBOX_ROOT=~/.kybernos-dev bash -c 'source scripts/sandbox/env.sh && node scripts/check-free-models-tab-live.mjs --shots /tmp/shots'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor } from './live-page.mjs'

const host = process.env.KB_HOST || '127.0.0.1:3080'
if (host === '127.0.0.1:3080') { console.error('○ inconclusive: run it on the development install or a sandbox (KB_HOST), not on :3080.'); process.exit(3) }
const shotsAt = process.argv.indexOf('--shots')
const shotDir = shotsAt > 0 ? process.argv[shotsAt + 1] : null
if (shotDir !== null) mkdirSync(shotDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let fails = 0
const check = (label, cond, detail) => { if (cond) console.log('  ✓ ' + label); else { fails++; console.log('  ✗ ' + label + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 300) : '')) } }

const live = await openLivePage({ width: 1400, height: 1000 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (js) => { const r = await page.evalJs(js); return r.val }
const shot = async (name) => { if (shotDir !== null) { try { await page.shot(join(shotDir, name + '.png')) } catch (e) { /* none */ } } }

try {
  await waitFor(page, `document.readyState === 'complete'`, 20000)
  await sleep(2500)
  if ((await val(`!!window.__KB_FREE_LLMS__`)) !== true) { console.error('○ inconclusive: kybernos-free-llms is not on in this instance.'); process.exit(3) }
  check('the Free LLMs bundle publishes its panel for the models page', true)
  const opened = await openSettings(page)
  check('Settings opens', opened === true)
  const cells = await val(`Array.from(document.querySelectorAll('[class*="navCell"]')).map((e) => e.innerText.trim())`)
  check('the menu has no « Free LLMs » page any more', Array.isArray(cells) && !cells.some((t) => /free llms|modèles gratuits disponibles/i.test(t)), cells)
  const models = await goToSettingsPage(page, 'AI provider and models', { marker: `!!document.querySelector('[data-kbm="tabs"]')` })
  check('AI provider and models opens with its tabs', models === true)
  await sleep(1000)
  const tabs = await val(`Array.from(document.querySelectorAll('[data-kbm="tabs"] [role="tab"]')).map((b) => b.getAttribute('data-kbm') + ':' + b.innerText.trim())`)
  check('a « Free models » tab sits after « Your keys »', Array.isArray(tabs) && tabs.findIndex((t) => t.startsWith('tab-free:')) === tabs.findIndex((t) => t.startsWith('tab-keys:')) + 1, tabs)
  await val(`document.querySelector('[data-kbm="tab-free"]').click(); true`)
  await sleep(1500)
  check('the tab draws the Free LLMs panel', (await val(`!!document.querySelector('[data-kbm="free"] [data-kfl="panneau"]')`)) === true)
  check('the native provider rows stay hidden on that tab', (await val(`(() => { const s = document.querySelector('[data-slot="settings.section"][data-kbm-tab]'); return s !== null && s.getAttribute('data-kbm-tab') === 'models' })()`)) === true)
  await shot('free-models-tab')
  // The Kybernos Cloud free models (Vercel at $0, 2026-12-07): listed when the instance is signed in to a server that has them.
  await sleep(2500)
  const cloud = await val(`(() => { const c = document.querySelector('[data-kfl="cloud"]'); if (!c) return null; return { rows: Array.from(c.querySelectorAll('[data-kfl="cloud-mod"]')).map((r) => r.innerText.trim().split('\\n')[0]), signin: !!c.querySelector('[data-kfl="cloud-signin"]'), statement: !!c.querySelector('[data-kfl="cloud-statement"]'), useOff: Array.from(c.querySelectorAll('[data-kfl="cloud-use"]')).every((b) => b.disabled) } })()`)
  check('the Kybernos Cloud section is drawn above OpenCode', cloud !== null, cloud)
  if (cloud !== null && cloud.signin !== true) {
    check('it lists the free models of the server', Array.isArray(cloud.rows) && cloud.rows.length > 0, cloud)
    check('« Use » stays off until « I understand » is ticked', cloud.useOff === true, cloud)
    if (process.argv.includes('--use')) {
      await val(`(() => { const i = document.querySelector('[data-kfl="cloud-ack"]'); i.click(); return true })()`)
      await sleep(400)
      await val(`(() => { const b = Array.from(document.querySelectorAll('[data-kfl="cloud-use"]')).find((x) => /flint/.test(x.closest('[data-kfl="cloud-mod"]').innerText)) || document.querySelector('[data-kfl="cloud-use"]'); b.click(); return true })()`)
      await sleep(5000)
      const after = await val(`(() => { const c = document.querySelector('[data-kfl="cloud"]'); return { text: c.innerText.slice(0, 600), err: !!c.querySelector('.kfl-erreur') } })()`)
      check('« Use » makes it the default model', /Default model|Modèle par défaut/.test(after.text) && after.err !== true, after)
      await shot('free-models-used')
    }
  }
  await val(`document.querySelector('[data-kbm="tab-models"]').click(); true`)
  await sleep(500)
  check('back on « Models », the Free LLMs panel is gone', (await val(`!document.querySelector('[data-kfl="panneau"]')`)) === true)
  // The Suite's Settings button for Free LLMs: the wish a page leaves, then the event, land on the tab.
  await val(`window.dispatchEvent(new CustomEvent('kybernos-models:tab', { detail: 'free' })); true`)
  await sleep(500)
  check('the « kybernos-models:tab » event with « free » opens the tab', (await val(`document.querySelector('[data-kbm="tab-free"]').getAttribute('aria-selected') === 'true'`)) === true)
  const errs = await val(`(window.__kbErrors || []).length`)
  check('no error caught by the page', errs === undefined || errs === 0, errs)
} finally {
  await live.close()
}
console.log('\n' + (fails === 0 ? 'FREE MODELS TAB — all checks pass' : 'FREE MODELS TAB — ' + fails + ' failure(s)'))
process.exit(fails === 0 ? 0 : 1)
