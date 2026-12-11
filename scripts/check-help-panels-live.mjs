#!/usr/bin/env node
// Every help card of Settings, measured on a desktop window (recette 2026-12-11, « transverse »: 21 of 26 cards were taller than their
// 560 px box and hid up to 266 px of text behind a scrollbar of their own). For every Settings page that the menu shows, it presses each
// « ? » / « How it works » of the page and measures the card that opens:
//   - the card is whole on screen (top >= 0, bottom <= the window), and
//   - no text inside it is hidden behind an inner scrollbar (nothing in it whose content is taller than its box), unless the card is as tall
//     as the window lets it be (then a scrollbar is the only way and the check says so as a note, not a defect).
// It also reads, per page: the title and its top (a page whose title sits lower than its siblings), whether the page has a help button at all,
// and which menu cell is lit (it must be the page's own). With `--lang fr` the page body is searched for English words that a French
// interface must not show (a short list, see ENGLISH below), and the menu labels are read back.
//
//   source scripts/sandbox/env.sh && node scripts/check-help-panels-live.mjs [--lang en|fr] [--scheme light|dark] [--shots <dir>] [--prefix <name>]
//                                                                            [--only <text>] [--width 1400] [--height 900] [--browser-lang fr-FR]
//
// Sandbox only (refuses :3080, exit 3). `--lang fr` makes the throw-away browser's Kybernos French; Kybernos then puts DSH on its own French,
// which DSH keeps in THIS sandbox's profile: the check refuses to start unless the stored language is English, and puts English back at the
// end (DSH's own General › Language row), then reads it back (exit 1 if it is not English). `--scheme` is the
// browser's light / dark (DSH follows it when its own choice is « System »). Screenshots (`--shots`) are for the reader, never committed (no media in git).
// `--restore` only puts English back (after a run cut short). Exit 0: nothing found, 1: a defect, 3: not run.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor, clickText } from './live-page.mjs'
import { storedLocale } from './lib-language-flow.mjs'

const args = process.argv.slice(2)
const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt }
// `--restore`: only put the sandbox back on English (after a run that was cut short), nothing measured.
const RESTORE = args.includes('--restore')
const LANG = RESTORE ? 'fr' : arg('--lang', 'en')
const SCHEME = arg('--scheme', null)
const shotDir = arg('--shots', null)
const PREFIX = arg('--prefix', 'help')
const ONLY = arg('--only', null)
const W = Number(arg('--width', '1400'))
const H = Number(arg('--height', '900'))
const BROWSER_LANG = arg('--browser-lang', '')
if (shotDir !== null) mkdirSync(shotDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const host = process.env.KB_HOST || '127.0.0.1:3080'
if (/:3080$/.test(host)) { console.error('○ not run: this check switches languages and the light / dark choice. Run it on a sandbox: source scripts/sandbox/env.sh && node scripts/check-help-panels-live.mjs'); process.exit(3) }
if (LANG === 'fr' && !RESTORE) {
  const stored = storedLocale()
  if (stored !== null && stored !== 'en') { console.error('○ not run: the sandbox\'s stored language is « ' + stored + ' », not « en »; this run would overwrite it.'); process.exit(3) }
}

const defects = []
const notes = []
const found = (where, what, detail) => { defects.push({ where, what, detail }); console.log('  ✗ ' + where + ': ' + what + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))) }
const note = (where, what, detail) => { notes.push({ where, what, detail }); console.log('  · ' + where + ': ' + what + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))) }

const live = await openLivePage({ width: W, height: H, lang: BROWSER_LANG }).catch((e) => { console.error('○ not run: ' + e.message); process.exit(3) })
const { page } = live
const ev = async (js, ms = 12000) => { const r = await page.evalJs(js, ms); return r.err !== undefined ? { err: r.err } : r.val }
const shot = async (name) => { if (shotDir === null) return; try { await page.shot(join(shotDir, PREFIX + '-' + name + '.png')) } catch (e) { /* no screenshot */ } }
const slug = (s) => String(s).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
const mouse = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) }
const reload = async () => {
  await page.send('Page.reload', { ignoreCache: true })
  await sleep(3000)
  await waitFor(page, `document.readyState === 'complete' && document.querySelector('[class*="settingsArea"] button[class*="trigger"]') !== null`, 30000)
  await sleep(LANG === 'fr' ? 6000 : 1500)
}

// The light / dark scheme: DSH follows the system's when its own choice is « System » (the sandbox's), so the browser is told which one it is.
const isDark = () => ev(`document.body.hasAttribute('data-ds-dark-theme')`)
const setScheme = async (scheme) => {
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] })
  await sleep(800)
  return (await isDark()) === (scheme === 'dark')
}

// English words a French Settings page must not show (DSH's and Kybernos' own, met in the recette of 2026-12-11). Whole words, case kept.
const ENGLISH = ['Preferences', 'Chat experience', 'Default session permission', 'Work details', 'Agent presets', 'Mode details', 'How to use', 'Add model provider', 'Add plugin', 'Built-in plugin settings', 'Experimental plugins', 'Refresh', 'Enter your API keys']

const goToCell = async (t, label) => {
  const press = `(() => { const b = [...document.querySelectorAll('[class*="navList"] button[class*="navCell"]')].find((x) => getComputedStyle(x).display !== 'none' && x.getBoundingClientRect().height > 0 && (${JSON.stringify(t)} !== '' ? x.getAttribute('data-kb-t') === ${JSON.stringify(t)} : (x.innerText || '').trim().split('\\n')[0] === ${JSON.stringify(label)})); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true })()`
  if ((await waitFor(page, press, 10000)) === null) return false
  await sleep(2200)
  return true
}
const closeCards = async () => {
  for (let k = 0; k < 4; k += 1) {
    const b = await ev(`(() => { const b = [...document.querySelectorAll('[data-kb-help-probe][aria-expanded="true"]')][0]; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    if (b === null || b.err !== undefined) return
    await mouse(b.x, b.y); await sleep(350)
  }
}
let initialDark = null
let exitCode = 0
try {
  if (RESTORE) throw new Error('restore only')
  if (LANG === 'fr') {
    await ev(`localStorage.setItem('kybernos.theme.lang', 'kybernos')`)
    await reload()
    await reload() // Kybernos moves DSH to its own French a moment after the first load; the second load reads both in French
  }
  initialDark = await isDark()
  if (SCHEME !== null && (await setScheme(SCHEME)) !== true) note('scheme', 'could not switch to ' + SCHEME)
  if ((await openSettings(page, { tries: 4 })) !== true) throw new Error('Settings did not open')
  await sleep(2500)
  const cells = await ev(`[...document.querySelectorAll('[class*="navList"] button[class*="navCell"]')].filter((c) => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().height > 0).map((c) => ({ t: c.getAttribute('data-kb-t') || '', label: (c.innerText || '').trim().split('\\n')[0] }))`)
  const groups = await ev(`[...document.querySelectorAll('[class*="navList"] [data-kb="settings-group"]')].map((g) => (g.innerText || '').trim().split('\\n')[0])`)
  console.log('menu (' + LANG + '): ' + cells.map((c) => c.label).join(' · ') + ' || groups: ' + groups.join(' · '))
  if (LANG === 'en') {
    const fr = cells.map((c) => c.label).concat(groups).filter((l) => /[àâçéèêëîïôûùüÿœ]|^(Thème|Voix|Serveurs|Commandes|Automatisations|Outils|Système|Mémoire|Compétences|Appels)/.test(l))
    if (fr.length > 0) found('menu', 'French labels under an English interface', fr)
  }
  let pages = 0
  for (const cell of cells) {
    if (ONLY !== null && !cell.label.toLowerCase().includes(ONLY.toLowerCase()) && !cell.t.includes(ONLY.toLowerCase())) continue
    pages += 1
    const where = cell.label
    // The cell is pressed by its key, among the DRAWN cells: two cells may carry the same label (the engine's « Plugins », hidden, closes Settings).
    const ok = await goToCell(cell.t, cell.label)
    if (!ok) { note(where, 'page did not open'); continue }
    await ev(`(() => { const s = document.activeElement; if (s && s.blur) s.blur() })()`)
    const info = await ev(`(() => {
      const dlg = document.querySelector('[data-shortcut-modal="settings"]') || document
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
      const nav = dlg.querySelector('[class*="navList"]')
      const navRight = nav ? nav.getBoundingClientRect().right : 250
      const lit = [...dlg.querySelectorAll('[class*="navList"] button[class*="navCell"]')].filter((c) => /active/.test(c.className) && getComputedStyle(c).display !== 'none').map((c) => (c.innerText || '').trim().split('\\n')[0])
      const title = [...dlg.querySelectorAll('h1, h2, .kbhp-title')].find((e) => vis(e) && e.getBoundingClientRect().left > navRight)
      const helps = [...dlg.querySelectorAll('button')].filter((b) => vis(b) && b.getBoundingClientRect().left > navRight && (b.classList.contains('kbhp-btn') || /^(How it works|Comment ça marche|Comment ca marche)/i.test(b.getAttribute('aria-label') || '')))
      helps.forEach((b, i) => b.setAttribute('data-kb-help-probe', String(i)))
      const body = [...dlg.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().left > navRight).map((e) => e.innerText || '').sort((a, b) => b.length - a.length)[0] || ''
      return { lit, title: title ? { text: (title.innerText || '').trim().slice(0, 60), top: Math.round(title.getBoundingClientRect().top) } : null, helps: helps.length, body: body.slice(0, 20000) }
    })()`)
    if (info === null || info.err !== undefined) { note(where, 'could not read the page', info); continue }
    if (info.lit.length !== 1 || info.lit[0] !== cell.label) found(where, 'the menu lights another cell', info.lit)
    if (info.title !== null && info.title.top > 40) found(where, 'title sits low (top ' + info.title.top + ' px, siblings 12-30)', info.title)
    if (info.helps === 0) note(where, 'no help button')
    if (LANG === 'fr') {
      const eng = ENGLISH.filter((w) => new RegExp('(^|[^A-Za-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Za-z]|$)').test(info.body))
      if (eng.length > 0) found(where, 'English on a French page', eng)
    }
    await shot(slug(cell.t || cell.label))
    for (let i = 0; i < info.helps; i += 1) {
      // Close what a previous press left open (its own button again: Escape would close Settings), then press this one with a real mouse event.
      await closeCards()
      const before = await ev(`(() => { const s = new Set(); document.querySelectorAll('body *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) s.add(e) }); window.__kbHelpBefore = s; const b = document.querySelector('[data-kb-help-probe="${i}"]'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, open: b.getAttribute('aria-expanded') === 'true' } })()`)
      if (before === null || before.err !== undefined) continue
      if (before.open !== true) { await mouse(before.x, before.y); await sleep(700) }
      const card = await ev(`(() => {
        const before = window.__kbHelpBefore || new Set()
        const fresh = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 120 && r.height > 60 && !before.has(e) })
        // The card: the outermost new box (its parent was on screen before the press).
        const roots = fresh.filter((e) => !fresh.includes(e.parentElement))
        if (roots.length === 0) return null
        const card = roots.sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height))[0]
        const r = card.getBoundingClientRect()
        // Anything inside the card (the card included) whose text is cut by its own box behind a scrollbar.
        const inner = [card, ...card.querySelectorAll('*')].filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll|hidden)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2 && (e.innerText || '').trim().length > 0 && e.clientHeight > 40 })
          .map((e) => ({ cls: String(e.className).slice(0, 40), box: e.clientHeight, content: e.scrollHeight, hidden: e.scrollHeight - e.clientHeight, overflow: getComputedStyle(e).overflowY }))
        return { cls: String(card.className).slice(0, 60), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), height: Math.round(r.height), inner, vh: innerHeight, vw: innerWidth }
      })()`)
      if (card === null || card.err !== undefined) { note(where, 'help ' + (i + 1) + ': no card appeared', card); continue }
      const tag = where + ' · help ' + (i + 1)
      console.log('    ' + tag + ': card ' + card.cls + ' ' + card.height + ' px tall (top ' + card.top + ', bottom ' + card.bottom + ' of ' + card.vh + ')' + (card.inner.length ? ', inner overflow ' + JSON.stringify(card.inner) : ''))
      if (card.top < 0 || card.bottom > card.vh + 1) found(tag, 'the card leaves the window', { top: card.top, bottom: card.bottom, vh: card.vh })
      if (card.left < 0 || card.right > card.vw + 1) found(tag, 'the card leaves the window sideways', { left: card.left, right: card.right, vw: card.vw })
      const cut = card.inner.filter((x) => x.overflow === 'hidden' || x.hidden > 0)
      // A scrollbar is acceptable only when the card already takes the whole height the window gives it: it reaches the window's bottom (16 px margin).
      const full = card.bottom >= card.vh - 24
      if (cut.length > 0 && !full) found(tag, 'text hidden behind an inner scrollbar while the window has room', cut)
      else if (cut.length > 0) note(tag, 'the card fills the window and scrolls', cut)
      await shot(slug(cell.t || cell.label) + '-help' + (i + 1))
    }
    await closeCards()
  }
  console.log('\n' + pages + ' page(s), ' + defects.length + ' defect(s), ' + notes.length + ' note(s)')
  if (pages === 0) exitCode = 3
  else if (defects.length > 0) exitCode = 1
} catch (e) {
  if (!RESTORE) { console.error('○ not run: ' + e.message); exitCode = 3 }
} finally {
  // Put back what this run changed in the sandbox: the light / dark choice, then the language.
  if (LANG === 'fr') {
    try {
      // DSH first: on a stored « fr » Kybernos follows DSH back to French, so writing Kybernos's choice alone would not hold.
      await openSettings(page, { tries: 3 })
      await goToSettingsPage(page, /^(General|Général)$/, { settleMs: 1500 })
      // The Language row of General: its button shows the current language (« Français »), its menu lists DSH's languages.
      let btn = null
      for (let k = 0; k < 10 && (btn === null || btn.err !== undefined); k += 1) {
        btn = await ev(`(() => { const x = [...document.querySelectorAll('button')].find((e) => /^(Français|French)$/.test((e.innerText || '').trim()) && e.getBoundingClientRect().left > 600 && e.getBoundingClientRect().width > 0); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
        if (btn === null || btn.err !== undefined) await sleep(1000)
      }
      if (btn !== null && btn.err === undefined) { await mouse(btn.x, btn.y); await sleep(700); await clickText(page, 'English', { within: '[role="menu"]' }); await sleep(8000) }
      await ev(`localStorage.setItem('kybernos.theme.lang', 'en')`)
    } catch (e) { console.log('  ! putting English back failed: ' + e.message) }
    const back = storedLocale()
    if (back !== null && back !== 'en') { console.log('  ✗ NOT RESTORED: the sandbox\'s stored language is « ' + back + ' »'); exitCode = 1 } else console.log('  ✓ stored language back to English')
  }
  await live.close()
}
process.exit(exitCode)
