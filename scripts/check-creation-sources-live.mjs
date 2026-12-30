// Dashboards and Apps in Creations, on a real GUI. READ-ONLY (it clicks the menu, the tiles and the cards; it writes nothing): safe on the real :3080.
//
// Plays: the menu has no Dashboards and no Creations row, and keeps its Applications row; Creations is opened from the Applications page (tile « Creations »).
// Two renderings: the kybernos-db Creations module screen in an iframe (the normal case) or the older deliverables page when Tables is off.
// Legacy page: it draws a tile for each source, with the count its source reports; selecting a tile draws one card per item and the way into the plugin's own page.
// Module screen: the apps source is listed as cards (one per app) and a card opens the app in the Apps page; the Dashboards view opens with its own count.
//
// Named check-* on purpose: it needs a running DSH and Chrome, so CI must not run it.
//   node scripts/check-creation-sources-live.mjs     (KB_HOST=127.0.0.1:3080 by default; KB_SHOT_DIR=/some/dir keeps screenshots)
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLivePage, waitFor } from './live-page.mjs'
import { frozenOff } from './lib-live-bundles.mjs'
import { openCreations, creationsMode, CREATIONS_FRAME } from './lib-open-creations-live.mjs'

// --frozen: Apps (kybernos-db) is off in the soft-takeoff freeze, so it has no tile: only the Dashboards source is played.
const appsOff = frozenOff().has('kybernos-db')

const authority = process.env.KB_HOST || '127.0.0.1:3080'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (label, ok, detail) => { if (!ok) fails += 1; console.log((ok ? 'ok   ' : 'FAIL ') + label + (detail !== undefined && !ok ? ' | ' + detail : '')) }
const shotDir = process.env.KB_SHOT_DIR || join(tmpdir(), 'kb-creation-sources-live')
mkdirSync(shotDir, { recursive: true })

const live = await openLivePage({ width: 1360, height: 1000 })
const { page } = live
const q = async (js, ms = 20000) => { const r = await page.evalJs(js, ms); return r.err ? { __err: r.err } : r.val }
const tile = (name) => `[...document.querySelectorAll('[data-kb="type-tiles"] .kb-type')].find((x) => (x.querySelector('.kb-type-lab') || {}).textContent === ${JSON.stringify(name)})`
const tileCount = (name) => q(`(() => { const t = ${tile(name)}; return t ? Number((t.querySelector('.kb-type-cnt') || {}).textContent) : null })()`)
// What tells each plugin's own page from the Creations page: a hook only that page draws. `item` = an item is open (not the gallery / the home of the plugin).
const pageHook = (id, item) => q(id === 'dashboards'
  ? `(() => { const e = document.querySelector('[data-kb="dashboards-page"]'); return e ? (${item} ? e.getAttribute('data-screen') === 'dash' : true) : false })()`
  : `(() => ${item} ? !!document.querySelector('[data-kb="apps-back"]') : !!(document.querySelector('[data-kb="apps-gallery"]') || document.querySelector('[data-kb="apps-back"]')))()`)
try {
  await page.send('Page.navigate', { url: 'http://' + authority + '/' })
  await waitFor(page, 'document.body && document.body.innerText.length > 40', 30000)
  await sleep(9000)
  const rows = await q(`[...document.querySelectorAll('.kb4-menu .kb4-item')].map((x) => x.textContent.trim().replace(/[0-9+]+$/, ''))`)
  // « Apps » (the kybernos-db tables row) is a row of its own now; Creations has no row (its tile is under Applications).
  check('the menu has no Dashboards row and no Creations row, and keeps its Applications row', Array.isArray(rows) && rows.indexOf('Dashboards') < 0 && rows.indexOf('Creations') < 0 && rows.indexOf('Applications') >= 0, JSON.stringify(rows))

  const opened = await openCreations(page)
  check('Applications → Creations opens the Creations page', opened === true)
  const mode = await creationsMode(page)
  const real = await q(`Promise.all([fetch('/kybernos-dashboards/list').then((r) => r.json()), ${appsOff} ? { dbs: [] } : fetch('/kybernos-db/state').then((r) => r.json())]).then(([d, a]) => ({ dashboards: (d.dashboards || []).length, apps: (a.dbs || []).length }))`)

  if (mode === 'legacy') {
    const dashCount = await tileCount('Dashboards')
    const appsCount = await tileCount('Apps')
    check(appsOff ? 'Creations draws a tile for the Dashboards, with a count (Apps is off in this frozen build)' : 'Creations draws a tile for the Dashboards and one for the Apps, with a count', dashCount !== null && (appsCount !== null || appsOff), JSON.stringify({ dashCount, appsCount }))
    check('the counts are what the two plugins report', real && real.dashboards === dashCount && (real.apps === appsCount || appsOff), JSON.stringify({ real, dashCount, appsCount }))
    await page.shot(join(shotDir, 'creations-tiles.png'))

    for (const [name, count] of [['Dashboards', dashCount], ['Apps', appsCount]].filter(([name]) => !(appsOff && name === 'Apps'))) {
      const id = name.toLowerCase()
      await q(`${tile(name)}.click()`)
      await sleep(1200)
      const cards = await q(`document.querySelectorAll('[data-kb="src-card"][data-src="${id}"]').length`)
      const home = await q(`(() => { const b = document.querySelector('[data-kb="src-home"][data-src="${id}"]'); return b ? b.textContent : null })()`)
      check(name + ': the tile shows one card per item and the way into the page', cards === Math.min(count, 200) && typeof home === 'string' && /Open the .* page/.test(home), JSON.stringify({ cards, count, home }))
      await page.shot(join(shotDir, 'creations-' + id + '.png'))
      if (cards > 0) {
        await q(`document.querySelector('[data-kb="src-card"][data-src="${id}"] [data-kb="src-prev"]').click()`)
        await sleep(3500)
        const openedItem = await pageHook(id, true)
        const lit = await q(`(() => { const e = document.querySelector('.kb4-menu .kb4-item.on'); return e ? e.textContent.trim().replace(/[0-9+]+$/, '') : null })()`)
        check(name + ': a card opens that item in the plugin\'s own page', openedItem === true, JSON.stringify(openedItem))
        // Creations is no longer a menu row (it is the core:18 tile of Applications): no other row claims the plugin's own page in its place.
        check(name + ': no menu row claims the page while the plugin\'s own page is open', lit === null || lit === 'Applications', JSON.stringify(lit))
        await page.shot(join(shotDir, 'opened-' + id + '.png'))
        await openCreations(page)
      }
      // the way in from the tile (the selection is kept when the page comes back)
      await q(`document.querySelector('[data-kb="src-home"][data-src="${id}"]').click()`)
      await sleep(3000)
      const home2 = await pageHook(id, false)
      check(name + ': the way in opens the plugin\'s page', home2 === true, JSON.stringify(home2))
      await openCreations(page)
      await q(`${tile(name)}.click()`)
      await sleep(800)
    }
  } else if (mode === 'iframe') {
    // kybernos-db Creations screen (screens/made.html): its own gallery and its own rail.
    const inMade = async (js, ms = 15000) => {
      const r = await page.evalJs(`(() => { try { const f = document.querySelector(${JSON.stringify(CREATIONS_FRAME)}); const D = f && f.contentDocument; if (!D) return null; ${js} } catch (e) { return { __err: String(e) } } })()`, ms)
      return r.err ? { __err: r.err } : r.val
    }
    const madeReady = `(() => { try { const f = document.querySelector(${JSON.stringify(CREATIONS_FRAME)}); const D = f && f.contentDocument; return !!(D && D.querySelector('#main .gl .gc, #main .em, #main .mfi, #main .fm')) } catch (e) { return false } })()`
    await waitFor(page, madeReady, 15000)

    // Apps are a source of Creations: one card per app, which opens the app in the Apps page.
    const wantApps = appsOff ? 0 : (real && real.apps) || 0
    // The apps are a source read after the made list first draws: wait for its cards (or for the empty made list when there are none).
    const appCardsReady = `(() => { try { const f = document.querySelector(${JSON.stringify(CREATIONS_FRAME)}); const D = f && f.contentDocument; if (!D) return false; if (${wantApps} === 0) return !!D.querySelector('#main .gl, #main .em, #main .mfi'); return [...D.querySelectorAll('#main .gl .gc')].filter((c) => /\\/src:apps\\//.test(c.getAttribute('data-a') || '')).length >= ${wantApps} } catch (e) { return false } })()`
    await waitFor(page, appCardsReady, 15000)
    const appCards = await inMade(`return [...D.querySelectorAll('#main .gl .gc')].filter((c) => /\\/src:apps\\//.test(c.getAttribute('data-a') || '')).map((c) => ({ a: c.getAttribute('data-a'), t: (c.innerText || '').replace(/\\s+/g, ' ').trim() }))`)
    check('Apps: Creations draws one card per app of the source', Array.isArray(appCards) && appCards.length === wantApps && appCards.every((c) => typeof c.t === 'string' && c.t !== ''), JSON.stringify({ appCards, wantApps }))
    await page.shot(join(shotDir, 'creations-made-list.png'))
    if (Array.isArray(appCards) && appCards.length > 0) {
      const clickedCard = await inMade(`const c = [...D.querySelectorAll('#main .gl .gc')].find((x) => /\\/src:apps\\//.test(x.getAttribute('data-a') || '')); if (!c) return false; c.click(); return true`)
      const arrived = await waitFor(page, `!!document.querySelector('[data-kb="apps-back"], [data-kb="apps-gallery"]')`, 15000)
      check('Apps: a card opens that item in the Apps page', clickedCard === true && arrived !== null && (await pageHook('apps', true)) === true, { clickedCard, arrived: arrived !== null })
      await page.shot(join(shotDir, 'creations-made-opened-app.png'))
      await openCreations(page)
      await waitFor(page, madeReady, 15000)
    }

    // Dashboards are a table of the same module screen, with their own count.
    const dashNav = await inMade(`const b = [...D.querySelectorAll('#side button[data-a^="nav:"]')].find((x) => /^(Dashboards|Tableaux de bord)\\b/i.test((x.innerText || '').trim())); if (!b) return null; b.click(); return (b.innerText || '').trim()`)
    await sleep(700)
    const dashView = await inMade(`return { table: D.body.dataset.t || '', cards: D.querySelectorAll('#main .gl .gc').length, text: (D.querySelector('#main') ? D.querySelector('#main').innerText : '').replace(/\\s+/g, ' ').slice(0, 160) }`)
    const wantDash = (real && real.dashboards) || 0
    check('Dashboards: the module screen opens its Dashboards view and draws what the source reports', typeof dashNav === 'string' && dashView !== null && dashView.table === 'dash' && dashView.cards === wantDash, JSON.stringify({ dashNav, dashView, wantDash }))
    await page.shot(join(shotDir, 'creations-made-dashboards.png'))
  } else {
    check('the Creations page is rendered (old deliverables page or kybernos-db module screen)', false, 'neither rendering was found')
  }
} catch (e) {
  fails += 1
  console.log('ERROR', String(e && e.message ? e.message : e))
} finally {
  await live.close()
}
console.log(fails === 0 ? '\nall ok (screenshots in ' + shotDir + ')' : '\n' + fails + ' failure(s)')
process.exit(fails === 0 ? 0 : 1)
