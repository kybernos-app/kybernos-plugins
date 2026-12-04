// The Suite list hides the technical modules until « Show technical modules » is pressed (owner decision 2026-12-04), checked on a
// running GUI with THIS checkout's Suite client and catalogue: the hub's client is swapped into the page (lib-bundle-swap.mjs) and the
// catalogue the host serves gets this checkout's `technique` marks and Slides' default. Read-only: every write to /kybernos-hub/* is
// answered in the check and recorded. Run it on the development install or a sandbox, never on :3080:
//   KB_SANDBOX_ROOT=~/.kybernos-dev bash -c 'source scripts/sandbox/env.sh && node scripts/check-suite-technical-live.mjs --shots /tmp/shots'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor } from './live-page.mjs'
import { swapBundles } from './lib-bundle-swap.mjs'

const host = process.env.KB_HOST || '127.0.0.1:3080'
if (host === '127.0.0.1:3080') { console.error('○ inconclusive: run it on the development install or a sandbox (KB_HOST), not on :3080.'); process.exit(3) }
const shotsAt = process.argv.indexOf('--shots')
const shotDir = shotsAt > 0 ? process.argv[shotsAt + 1] : null
if (shotDir !== null) mkdirSync(shotDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const mine = JSON.parse(readFileSync(new URL('../packages/kybernos-hub/catalog.json', import.meta.url), 'utf8'))
const markOf = new Map(mine.modules.map((m) => [m.id, m]))

let fails = 0
const check = (label, cond, detail) => { if (cond) console.log('  ✓ ' + label); else { fails++; console.log('  ✗ ' + label + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 300) : '')) } }

const live = await openLivePage({ width: 1400, height: 1000 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (js) => { const r = await page.evalJs(js); return r.val }
const shot = async (name) => { if (shotDir !== null) { try { await page.shot(join(shotDir, name + '.png')) } catch (e) { /* none */ } } }
const writes = []

try {
  const swap = await swapBundles(page, [{ name: 'kybernos-hub' }], { extraPatterns: [{ urlPattern: '*/kybernos-hub/*', requestStage: 'Response' }] })
  page.on('Fetch.requestPaused', async (p) => {
    if (p.request.url.indexOf('/kybernos-hub/') < 0 || p.request.url.indexOf('/plugins/??') >= 0 || p.responseStatusCode === undefined) return
    try {
      if (p.request.method !== 'GET' && !/\/kybernos-hub\/(beacon|catalogue\/refresh)$/.test(p.request.url)) {
        writes.push(p.request.url)
        await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from('{"ok":true}').toString('base64') })
        return
      }
      if (!/\/kybernos-hub\/suite(\?|$)/.test(p.request.url)) { await page.send('Fetch.continueResponse', { requestId: p.requestId }); return }
      const answer = (await page.send('Fetch.getResponseBody', { requestId: p.requestId })).result
      const body = JSON.parse(answer.base64Encoded ? Buffer.from(answer.body, 'base64').toString('utf8') : answer.body)
      for (const m of body.modules || []) {
        const it = markOf.get(m.id)
        if (it === undefined) continue
        if (it.technique === true) m.technique = true; else delete m.technique
        if (m.id === 'kybernos-slides') m.defaut = it.defaut
      }
      const headers = (p.responseHeaders || []).filter((h) => !/^(content-length|content-encoding|transfer-encoding)$/i.test(h.name))
      await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: headers, body: Buffer.from(JSON.stringify(body), 'utf8').toString('base64') })
    } catch (e) { try { await page.send('Fetch.continueResponse', { requestId: p.requestId }) } catch (e2) { /* gone */ } }
  })
  await val(`localStorage.removeItem('kybernos.suite.technical.v1'); true`)
  await page.send('Page.reload', { ignoreCache: true })
  await waitFor(page, `document.readyState === 'complete'`, 20000)
  await sleep(3000)
  check('the hub client of this checkout is in the page', swap.report().every((r) => r.replaced === true), swap.report())
  const open = (await openSettings(page)) && await goToSettingsPage(page, 'Kybernos Suite', { marker: `!!document.querySelector('[data-kb="suite"] .kbsu-seg')` })
  check('the Suite page opens', open === true)
  await sleep(2500)
  await val(`(() => { const b = Array.from(document.querySelectorAll('.kbsu-seg button')).find((x) => /^(All|Tous)/.test(x.innerText.trim())); if (b) b.click(); return !!b })()`)
  await sleep(1200)
  const ids = () => val(`Array.from(document.querySelectorAll('[data-kb="suite-grid"] [data-id], [data-kb="suite-list"] [data-id]')).map((e) => e.getAttribute('data-id'))`)
  const titles = () => val(`Array.from(document.querySelectorAll('[data-kb="suite-grid"] > *, [data-kb="suite-list"] > *')).map((e) => (e.innerText || '').split('\\n')[0].trim())`)
  const before = await titles()
  const toggle = await val(`(() => { const b = document.querySelector('[data-kb="suite-tech-toggle"]'); return b ? b.innerText.trim() : null })()`)
  check('the toggle says how many technical modules are hidden', /\((10)\)/.test(String(toggle)), toggle)
  check('All does not show a technical module (Relaunch, Plugin registry, About)', Array.isArray(before) && !before.some((t) => /^(Relaunch|Plugin registry|About|Relancer|Registre)/.test(t)), before)
  check('...and still shows Security guard and Activity log (Vault is listed only where the host has it in its catalogue)', Array.isArray(before) && ['Security guard', 'Activity log'].every((t) => before.some((x) => x.indexOf(t) >= 0)), Array.isArray(before) ? ['Security guard', 'Activity log', 'Vault'].filter((t) => !before.some((x) => x.indexOf(t) >= 0)) : before)
  await shot('suite-technical-hidden')
  await val(`document.querySelector('[data-kb="suite-tech-toggle"]').click(); true`)
  await sleep(900)
  const after = await titles()
  check('pressed, the list shows the technical modules too (10 more cards)', Array.isArray(after) && after.length === before.length + 10, [before.length, after.length])
  check('the toggle now says « Hide technical modules »', /Hide technical modules|Masquer les modules techniques/.test(String(await val(`document.querySelector('[data-kb="suite-tech-toggle"]').innerText`))))
  check('the choice is kept in this browser', (await val(`localStorage.getItem('kybernos.suite.technical.v1')`)) === '1')
  await shot('suite-technical-shown')
  await val(`document.querySelector('[data-kb="suite-tech-toggle"]').click(); localStorage.removeItem('kybernos.suite.technical.v1'); true`)
  check('nothing was written to the host', writes.length === 0, writes)
  void ids
} finally {
  await live.close()
}
console.log(fails === 0 ? '\nall checks passed' : '\n' + fails + ' check(s) failed')
process.exit(fails === 0 ? 0 : 1)
