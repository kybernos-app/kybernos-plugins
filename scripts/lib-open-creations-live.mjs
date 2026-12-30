// Opens the Creations page in the real GUI the way it is reached now: the « Applications » row of the menu, then the
// « Creations » tile of the Applications page. Creations has no row of its own in the menu since its tile moved under
// Applications (docs/dev/business-menu.md).
//
// Two renderings exist: the kybernos-db module screen `screens/made.html` in an iframe when Tables is on (the normal
// case), and the older deliverables page ([data-kb="type-tiles"]) when it is not. The helpers below stop at the page in
// either case; callers branch on `creationsMode(page)` instead of assuming the old page's DOM.
import { waitFor } from './live-page.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// The Applications row carries the menu's stable hook; the Creations tile is the core tile 18 (`core:18` on the
// Applications home, `18` in the older fallback list), with the visible label as a last resort.
const APPLICATIONS_ROW = '.kb4-menu [data-kb-row="applications"]'
export const CREATIONS_FRAME = '[data-kb="tables-page"][data-screen="made"] iframe[data-kb="alm-screens"]'
const LEGACY_PAGE = '[data-kb="type-tiles"], [data-kb="type-customize"], .kb-crea-split'

const inPage = (page, js, ms = 5000) => page.evalJs(`(() => { try { ${js} } catch (e) { return null } })()`, ms).then((r) => r.val)
const click = (page, sel, ms = 5000) => inPage(page, `const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true`, ms)
const legacyReady = `(${JSON.stringify(LEGACY_PAGE)} !== null && !!document.querySelector(${JSON.stringify(LEGACY_PAGE)}))`
const iframeReady = `(() => { const f = document.querySelector(${JSON.stringify(CREATIONS_FRAME)}); try { const d = f && f.contentDocument; return !!(d && d.querySelector('#main') && (d.querySelector('#main').innerText || '').trim() !== '') } catch (e) { return false } })()`

/** Makes sure the menu is drawn (a narrow window keeps it in a drawer opened by its own button). */
const revealMenu = async (page, ms) => {
  if (await waitFor(page, `!!document.querySelector(${JSON.stringify(APPLICATIONS_ROW)})`, Math.min(ms, 10000)) !== null) return true
  await inPage(page, `const b = document.querySelector('[data-kb="mobile-menu"]') || [...document.querySelectorAll('button')].find((x) => /sidebar/i.test(x.getAttribute('aria-label') || '')); if (b) b.click(); return !!b`)
  await sleep(500)
  return (await waitFor(page, `!!document.querySelector(${JSON.stringify(APPLICATIONS_ROW)})`, Math.min(ms, 10000))) !== null
}

const clickCreationsTile = (page) => inPage(page, `
  const label = (e) => (e.innerText || e.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase()
  const all = [...document.querySelectorAll('[data-kh-app], .khh-app, .khla-open, .khla-tile button')]
  const hit = all.find((e) => {
    const id = e.getAttribute('data-kh-app')
    if (id === 'core:18' || id === '18') return true
    const words = [label(e), e.getAttribute('title') || '', e.getAttribute('aria-label') || ''].map((x) => x.trim().toLowerCase())
    return words.some((x) => /^(creations|cr[eé]ations)$/.test(x) || /^(creations|cr[eé]ations)(\\s|\\b)/.test(x) && x.length < 30)
  })
  if (!hit) return { clicked: false, ids: [...new Set([...document.querySelectorAll('[data-kh-app]')].map((e) => e.getAttribute('data-kh-app')))].slice(0, 16), labels: all.slice(0, 16).map(label) }
  hit.click()
  return { clicked: true, id: hit.getAttribute('data-kh-app'), label: label(hit) }
`, 5000)

/**
 * Opens Creations on `page`: Applications row → Applications page → Creations tile → either rendering drawn.
 * Returns `true` when the Creations page (legacy deliverables or kybernos-db made screen) is on screen.
 */
export async function openCreations(page, ms = 25000) {
  if (!(await revealMenu(page, ms))) return false
  if (!(await click(page, APPLICATIONS_ROW))) return false
  // The Applications page loads its launcher module on demand; a saved layout can also fold the tile into a folder or
  // put it on another page, so fall back to the page's « All » view, which lists every app as a card whatever the layout.
  await waitFor(page, `!!document.querySelector('.khh, .khla, [data-kb="apps-search"], [data-kh-app]')`, Math.min(ms, 12000))
  let tile = null
  const tileDeadline = Date.now() + Math.min(ms, 15000)
  while (Date.now() < tileDeadline) {
    tile = await clickCreationsTile(page)
    if (tile && tile.clicked) break
    // maybe the launcher is still drawing: wait a beat, or open the flat « All / Toutes » list once
    const allBtn = await inPage(page, `const b = [...document.querySelectorAll('.khh-seg button')].find((x) => /^(All|Toutes)$/.test((x.innerText || '').trim())); if (b) { b.click(); return true } return false`)
    if (allBtn === true) await sleep(700); else await sleep(400)
    if (await waitFor(page, `${legacyReady} || ${iframeReady}`, 500)) return true
  }
  if (!tile || !tile.clicked) return false
  return (await waitFor(page, `${legacyReady} || ${iframeReady}`, ms)) !== null
}

/** Which rendering of Creations is on screen: 'legacy' (deliverables page) | 'iframe' (kybernos-db made screen) | null. */
export async function creationsMode(page) {
  return inPage(page, `
    if (document.querySelector(${JSON.stringify(LEGACY_PAGE)})) return 'legacy'
    if (${iframeReady}) return 'iframe'
    return null
  `, 5000)
}

export { sleep }
