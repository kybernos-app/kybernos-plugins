#!/usr/bin/env node
// The phone layer's frame, in a real GUI at the size of a phone, in the four ways DSH reaches a phone. The regression this guards: on 2026-11-07 the phone look
// shrank the shell grid to three tracks (0 / 1fr / 0) and the Android app showed every screen BLANK, because there the engine's own `grid-area` of the centre and
// right columns was not in force: the page was auto-placed in the 0 px track and the empty right bar covered the screen. The browser sandbox could not show it.
//
//   source scripts/sandbox/env.sh && node scripts/check-phone-frame-live.mjs
//
// For each way, on Home and on two global pages (Apps: narrow content; Skills: wide content), it measures the centre column, the page and what a tap at
// the middle of the screen would hit:
//   browser   a phone browser (no shell token)
//   app       the Android app (`KybernosHost/…`: <html class="kb-app kb-app-android">, NOT kb-kaby)
//   app-auto  the app with the engine's `grid-area` of the three columns switched off (the placement measured in the real app)
//   app-top   the app with the engine's top clearance at 60 px (the engine then pads a global page by nothing: what the real app showed, the first row
//             of every page under the fixed title band)
//   app-old   an engine that places nothing and pads nothing, as the real app seemed to be: the engine's placement of the frame and of the Settings
//             boxes switched off, the `data-global-panel` mark taken off the pages (the 0.2.1 look: no mark, no `grid-area`)
//   kaby      Kaby mode (`… KabyMode/1`, <html class="kb-kaby">): Home only, there is no drawer
// Passes when the centre column is the whole width, the page is not squeezed, the right bar is not what a tap hits and no control of a global page sits
// under the title band. In the app ways it also taps the drawer's « Settings » row and expects DSH's Settings to open; with a Settings page open, the
// close cross sits on the « Settings » bar and the page starts right under it (no row of its own for the cross). On Home, a composer that takes the
// focus by itself lets go of it (no keyboard) and a tap in it focuses it.
// In the app-old way every global page is swept for the three things the real phone showed: text under the 56 px title band, a tab label broken on two lines (the
// real font is wider than the sandbox's: the tabs are checked with a bigger one), the floating button over the last content (checked at the end of the scroll); and
// Connectors' secondary button has a fill and its add menu has icons. In a browser the maintenance pages show their engine audit; in the app they do not.
// An isolated DSH only (the sandbox: it refuses :3080 and any DSH home that is not a sandbox's). Exit code 0: all good, 1: a check failed, 3: it cannot start.
import { openGui, sleep } from './lib-e2e-gui.mjs'

const host = process.env.KB_HOST || '127.0.0.1:3080'
const home = process.env.DSH_HOME || ''
if (/:3080$/.test(host) || !home.includes('.kybernos-sandbox')) { console.error('○ inconclusive: needs a sandbox DSH (source scripts/sandbox/env.sh), not :3080.'); process.exit(3) }

const W = 406
const H = 757
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; 23127PN0CC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
const APP_TOKEN = ' KybernosHost/0.1.0 (android) KybernosCaps/where,account,plans'
const WAYS = [
  { id: 'browser', ua: ANDROID, shell: false, auto: false, pages: [null, 'Apps', 'Automations'] },
  { id: 'app', ua: ANDROID + APP_TOKEN, shell: true, auto: false, pages: [null, 'Apps', 'Skills'] },
  // a signed-in account (the status of the cloud plugin answered by the page itself): the real footer card and its real menu are drawn, inside the real drawer's boxes
  { id: 'app-signed', ua: ANDROID + APP_TOKEN + ',referral,signout', shell: true, auto: false, account: true, pages: [null] },
  { id: 'app-auto', ua: ANDROID + APP_TOKEN, shell: true, auto: true, pages: [null, 'Apps', 'Skills'] },
  { id: 'app-top', ua: ANDROID + APP_TOKEN, shell: true, auto: false, top: true, pages: [null, 'Creations', 'Skills'] },
  { id: 'app-old', ua: ANDROID + APP_TOKEN, shell: true, auto: true, bare: true, top: true, sweep: true, pages: [null, 'Apps', 'Automations', 'AI Agent Teams', 'Skills', 'Creations'] },
  { id: 'kaby', ua: ANDROID + APP_TOKEN + ' KabyMode/1', shell: true, auto: false, pages: [null] },
]
const SIGNED_IN = { ok: true, connected: true, state: { user: { name: 'milou7', email: 'milou7@example.test', plan: 'free' }, workspaces: [{ id: 'ws-1', name: 'Personal', personal: true }], active_workspace_id: 'ws-1', space_plan: { key: 'free', label: 'Free', workspace_id: 'ws-1' } } }
const AUTO_CSS = '[class*="_centerCol"], [class*="_rightbarCol"], [class*="_sidebarCol"], [data-shortcut-modal="settings"] > * { grid-area: auto !important }'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (!ok && detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 300) : ''))
}

const MEASURE = `(() => {
  const f = document.querySelector('[data-slot="root"] > div:has(> [data-shell-overlay])')
  if (!f) return JSON.stringify({ noFrame: true })
  const centre = Array.from(f.children).find((c) => c.matches('div:not([data-sidebar-mask], [data-rightbar-col], [data-shell-bottom], [data-shell-overlay], [data-shell-leading])') && !c.querySelector(':scope > [data-slot="sidebar"]'))
  const bar = f.querySelector(':scope > [data-rightbar-col]')
  const at = document.elementFromPoint(${Math.round(W / 2)}, ${Math.round(H / 2)})
  const band = document.querySelector('.kb6-titlerow')
  // the page region as the engine draws it (\`data-slot="main"\`), not the \`data-global-panel\` mark the real app's engine does not put on the page
  const tops = Array.from(document.querySelectorAll('[data-slot="main"] button, [data-slot="main"] input, [data-slot="main"] a[href]'))
    .filter((e) => !(band && band.contains(e)) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).position !== 'fixed')
    .map((e) => Math.round(e.getBoundingClientRect().top))
  return JSON.stringify({
    firstTop: tops.length > 0 ? Math.min(...tops) : null,
    bandBottom: band ? Math.round(band.getBoundingClientRect().bottom) : null,
    centre: centre ? Math.round(centre.getBoundingClientRect().width) : 0,
    centreX: centre ? Math.round(centre.getBoundingClientRect().x) : null,
    hitsBar: !!(bar && at && (bar === at || bar.contains(at))),
    html: document.documentElement.className,
  })
})()`

// `--only app-old` runs one way (a quick look while working); without it every way runs
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null
for (const way of WAYS) {
  if (only !== null && way.id !== only) continue
  console.log('\n' + way.id)
  const g = await openGui(host, { width: 1400, height: 900 })
  const send = (m, p) => g.page.send(m, p)
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  // a headless page does not have the focus, so no focus event is fired (a page of a phone has it): without this the focus checks see nothing
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (way.account) await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const of = window.fetch; const FIX = ${JSON.stringify(SIGNED_IN)}; window.fetch = function (u, i) { const s = String((u && u.url) || u); if (/kybernos-cloud\\/status/.test(s)) return Promise.resolve(new Response(JSON.stringify(FIX), { status: 200, headers: { 'content-type': 'application/json' } })); return of.apply(this, arguments) } })()` })
  if (way.shell) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__posted=[];window.ReactNativeWebView={postMessage:function(m){window.__posted.push(m)}}' })
  await send('Emulation.setUserAgentOverride', { userAgent: way.ua, platform: 'Linux armv81', userAgentMetadata: { platform: 'Android', platformVersion: '14.0.0', architecture: '', model: '23127PN0CC', mobile: true, brands: [{ brand: 'Chromium', version: '130' }] } })
  // not g.reload(): it waits for the account card, which a phone layout (or the app's `account` capability) keeps out of the page
  await g.val('window.__kbStale = true')
  await send('Page.reload', { ignoreCache: true })
  await g.waitFor(`window.__kbStale === undefined && document.readyState === 'complete' && document.querySelector('[data-slot="root"] > div > [data-shell-overlay]') !== null`, 30000)
  await g.dismissGetStarted(); await sleep(2200)
  if (way.top) { await g.val(`document.querySelector('[data-sidebar-drawer]').style.setProperty('--dsh-frame-top-clearance', '60px')`); await sleep(500) }
  if (way.auto) { await g.val(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(AUTO_CSS)}; document.head.appendChild(s) })()`); await sleep(500) }
  const tap = async (js) => {
    const c = await g.val(`(() => { const e = ${js}; if (!e) return 'null'; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return JSON.stringify([Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]) })()`)
    const xy = typeof c === 'string' ? JSON.parse(c) : c
    if (xy === null) return false
    await g.mouse(xy[0], xy[1]); await sleep(1000); return true
  }
  const sweep = async (label) => {
    const r = JSON.parse(await g.val(`(() => {
      const main = document.querySelector('[data-slot="main"]'); const band = document.querySelector('.kb6-titlerow')
      let top = null, what = ''
      const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
      for (let n; (n = w.nextNode());) { if (!n.textContent.trim()) continue; const el = n.parentElement; if (!el || (band && band.contains(el)) || el.closest('.kbmob-menu')) continue; const cs = getComputedStyle(el); if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.display === 'none') continue
        const rg = document.createRange(); rg.selectNodeContents(n); const b = rg.getBoundingClientRect(); if (b.width > 0 && b.height > 0 && (top === null || b.top < top)) { top = b.top; what = n.textContent.trim().slice(0, 20) } }
      return JSON.stringify({ textTop: top === null ? null : Math.round(top), what, bandBottom: band ? Math.round(band.getBoundingClientRect().bottom) : null })
    })()`))
    if (r.textTop !== null) check(`${label}: no text sits under the title band (the first is « ${r.what} » at ${r.textTop}${r.bandBottom !== null ? ', the band ends at ' + r.bandBottom : ''})`, r.bandBottom === null || r.textTop >= r.bandBottom, r)
    // the tab rows, with a font wider than the sandbox's (the real phone broke « MCP servers » on two lines)
    await g.val(`(() => { const s = document.createElement('style'); s.id = 'kb-check-wide'; s.textContent = '[data-slot="main"] [role="tab"] { font-size: 21px !important }'; document.head.appendChild(s) })()`); await sleep(400)
    const tabs = JSON.parse(await g.val(`(() => JSON.stringify(Array.from(document.querySelectorAll('[data-slot="main"] [role="tablist"]')).filter((b) => b.getBoundingClientRect().width > 0).map((b) => ({ ovx: getComputedStyle(b).overflowX, wrap: getComputedStyle(b).flexWrap, tabs: Array.from(b.querySelectorAll('[role="tab"]')).map((t) => ({ ws: getComputedStyle(t).whiteSpace, shrink: getComputedStyle(t).flexShrink })) }))))()`))
    await g.val(`document.getElementById('kb-check-wide').remove()`)
    if (tabs.length > 0) check(`${label}: the tab row keeps one line per label and slides (${tabs.length} row${tabs.length > 1 ? 's' : ''})`, tabs.every((b) => b.ovx === 'auto' && b.wrap === 'nowrap' && b.tabs.every((t) => t.ws === 'nowrap' && t.shrink === '0')), tabs)
    // a floating button never stays over the last content once the page is scrolled to its end
    const fab = JSON.parse(await g.val(`(() => {
      const main = document.querySelector('[data-slot="main"]'); const fab = Array.from(main.querySelectorAll('.kb8-primary')).find((e) => getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().width > 0)
      if (!fab) return JSON.stringify(null)
      const sc = Array.from(main.querySelectorAll('*')).filter((e) => { const cs = getComputedStyle(e); return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 4 }).sort((a, b) => b.clientHeight - a.clientHeight)[0]
      if (sc) sc.scrollTop = sc.scrollHeight
      const fr = fab.getBoundingClientRect(); let bottom = 0
      for (const e of main.querySelectorAll('*')) { if (fab.contains(e) || e.contains(fab)) continue; const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue; if (e.children.length > 0 && !/^(P|SPAN|BUTTON|A|H1|H2|H3|SMALL|LABEL)$/.test(e.tagName) && !/card|item|row|box|empty/i.test(String(e.className))) continue; const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0 || r.top < 60 || r.top > innerHeight) continue; if (r.bottom > bottom) bottom = r.bottom }
      if (sc) sc.scrollTop = 0
      return JSON.stringify({ fabTop: Math.round(fr.top), lastBottom: Math.round(bottom) })
    })()`))
    if (fab !== null) check(`${label}: the floating button clears the last content at the end of the page (content ends at ${fab.lastBottom}, the button starts at ${fab.fabTop})`, fab.lastBottom <= fab.fabTop, fab)
    if (label === 'Apps') {
      // a secondary button (« Browse the catalog ») has a fill; its tone is the second card tone, never transparent
      await g.val(`(() => { const b = document.createElement('button'); b.type = 'button'; b.className = 'kbcp-btn'; b.id = 'kb-check-browse'; b.textContent = 'Browse the catalog'; document.querySelector('[data-slot="main"]').appendChild(b) })()`); await sleep(300)
      const br = JSON.parse(await g.val(`(() => { const b = document.getElementById('kb-check-browse'); const cs = getComputedStyle(b); const r = b.getBoundingClientRect(); const out = { bg: cs.backgroundColor, h: Math.round(r.height) }; b.remove(); return JSON.stringify(out) })()`))
      check(`Connectors: a secondary button has a fill (${br.bg}) and is 44 px high (${br.h})`, !/rgba\(0, 0, 0, 0\)|transparent/.test(br.bg) && br.h >= 44, br)
      // the add menu: every row has an icon, like the Agent Teams menu
      await g.val(`document.querySelector('[data-kb="connector-create"]').click()`); await sleep(900)
      const rows = JSON.parse(await g.val(`(() => JSON.stringify({ n: document.querySelectorAll('.kbcp-menu button').length, noIcon: Array.from(document.querySelectorAll('.kbcp-menu button')).filter((b) => !b.querySelector('svg')).length }))()`))
      check(`Connectors: every row of the « Add an MCP server » menu has an icon (${rows.n} rows)`, rows.n > 0 && rows.noIcon === 0, rows)
      // closed again by its own button (the sheet is a layer: Escape alone left it over the drawer's button)
      await g.val(`(() => { if (document.querySelector('.kbcp-menu')) document.querySelector('[data-kb="connector-create"]').click() })()`); await sleep(500)
      await g.key('Escape', 'Escape', 27); await sleep(600)
    }
  }
  for (const page of way.pages) {
    const label = page === null ? 'Home' : page
    if (page !== null) {
      await tap(`document.querySelector('.kbmob-menu')`)
      const ok = await tap(`Array.from(document.querySelectorAll('[data-slot="sidebar"] nav button')).find((x) => (x.innerText || '').trim().startsWith(${JSON.stringify(page)}))`)
      if (!ok) { check(`${label}: the page opens`, false, 'the drawer entry was not found'); continue }
      await sleep(1800)
    }
    if (way.bare) { await g.val(`document.querySelectorAll('[data-global-panel]').forEach((e) => e.removeAttribute('data-global-panel'))`); await sleep(300) }
    const raw = await g.val(MEASURE)
    const m = typeof raw === 'string' ? JSON.parse(raw) : raw
    check(`${label}: the centre column is the whole width (${m.centre} px of ${W})`, m.noFrame !== true && m.centre >= W - 2 && m.centreX === 0, m)
    check(`${label}: a tap in the middle of the screen does not hit the empty right bar`, m.noFrame !== true && m.hitsBar === false, m)
    if (page === null && way.id !== 'kaby') {
      await g.val(`document.querySelector('[data-composer-input]').focus()`); await sleep(300)
      check('Home: a composer that takes the focus by itself does not keep it (no keyboard)', (await g.val(`!(document.activeElement && document.activeElement.hasAttribute('data-composer-input'))`)) === true)
      const small = await g.val(`JSON.stringify(Array.from(document.querySelectorAll('[data-composer-card] button')).filter((b) => { const r = b.getBoundingClientRect(); if (!(r.width > 2 && r.height > 2) || getComputedStyle(b).visibility === 'hidden' || b.closest('[role="menu"]')) return false
        if (r.width >= 43.5 && r.height >= 43.5) return false
        // a smaller drawn button (40 px, with a transparent margin) passes when a finger still reaches it 21 px from its middle, on the four sides
        const cx = r.left + r.width / 2; const cy = r.top + r.height / 2; return ![[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]].every(([x, y]) => { const h = document.elementFromPoint(x, y); return !!h && b.contains(h) }) }).map((b) => (b.getAttribute('aria-label') || '') + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)))`)
      check('Home: every button of the composer card takes a finger on 44 x 44', small === '[]', small)
      // the Cloud Computer pill says its whole sentence (the core clamps it to two lines; the sentence needs three on a phone)
      const pill = await g.val(`(() => { const d = document.querySelector('.kb8-nc-d'); return d === null ? 'none' : JSON.stringify({ cut: d.scrollHeight > d.clientHeight + 1, clamp: getComputedStyle(d).webkitLineClamp }) })()`)
      check('Home: the Cloud Computer description is not cut', pill === 'none' || JSON.parse(pill).cut === false, pill)
      await tap(`document.querySelector('[data-composer-input]')`)
      check('Home: a tap in the composer focuses it', (await g.val(`!!(document.activeElement && document.activeElement.hasAttribute('data-composer-input'))`)) === true)
      await g.val(`document.activeElement && document.activeElement.blur()`)
    }
    if (page !== null && m.firstTop !== null && m.bandBottom !== null) check(`${label}: no control sits under the fixed title band (first one at ${m.firstTop}, band ends at ${m.bandBottom})`, m.firstTop >= m.bandBottom, m)
    if (page !== null && way.sweep === true) await sweep(label)
  }
  const settingsPage = async (label) => {
    await g.val(`(() => { const b = Array.from(document.querySelectorAll('[data-shortcut-modal="settings"] nav button')).find((x) => /^Auto Routing/.test((x.innerText || '').trim())); if (b) { b.scrollIntoView({ block: 'center' }); b.click() } })()`)
    await sleep(1800)
    const raw = await g.val(`(() => {
      const d = document.querySelector('[data-shortcut-modal="settings"]')
      if (!d) return JSON.stringify({ noDialog: true })
      const x = d.querySelector('button:has([data-slot="settings.close"])')
      const box = Array.from(d.querySelectorAll('*')).find((e) => /Automatic routing/.test(e.textContent || '') && e.children.length > 2 && e.getBoundingClientRect().width > 300)
      return JSON.stringify({ xBottom: x ? Math.round(x.getBoundingClientRect().bottom) : null, pageTop: box ? Math.round(box.getBoundingClientRect().top) : null })
    })()`)
    const m = typeof raw === 'string' ? JSON.parse(raw) : raw
    check(`${label}: on a Settings page the close cross sits on the « Settings » bar (bottom at ${m.xBottom}) and the page starts right under it (top at ${m.pageTop})`, m.noDialog !== true && m.xBottom !== null && m.xBottom <= 76 && m.pageTop !== null && m.pageTop <= 76, m)
  }
  // the maintenance pages: a browser shows the engine audit of the About page, the app does not (and neither shows its update parts)
  const aboutCheck = async (label, expectShown) => {
    for (let i = 0; i < 20 && (await g.val(`typeof window.__kbOpenDshSettings`)) !== 'function'; i += 1) await sleep(700)
    await g.val(`window.__kbOpenDshSettings && window.__kbOpenDshSettings()`); await sleep(2200)
    await g.val(`(() => { const b = Array.from(document.querySelectorAll('[data-shortcut-modal="settings"] nav button')).find((x) => /^About/.test((x.innerText || '').trim())); if (b) { b.scrollIntoView({ block: 'center' }); b.click() } })()`); await sleep(2200)
    // in Simple (a touch browser is Simple) the engine's cards, the version and « Check now » are under « Technical details », closed: open it, then measure
    const folded = await g.val(`(() => { const t = document.querySelector('[data-kb="maintenance-details-toggle"]'); if (!document.documentElement.classList.contains('kb-simple') || !t || t.getAttribute('aria-expanded') !== 'false') return false; const hidden = !document.querySelector('[data-kb="maintenance-tiles"]') || document.querySelector('[data-kb="maintenance-tiles"]').getBoundingClientRect().height === 0; t.click(); return hidden })()`); await sleep(800)
    if (expectShown && (await g.val(`document.documentElement.classList.contains('kb-simple')`)) === true) check(`${label}: in Simple the About page opens with its technical details closed`, folded === true, folded)
    const a = JSON.parse(await g.val(`(() => { const h = (k) => { const e = document.querySelector('[data-kb="' + k + '"]'); return e ? Math.round(e.getBoundingClientRect().height) : null }; return JSON.stringify({ tiles: h('maintenance-tiles'), auto: h('maintenance-auto-update'), refresh: h('maintenance-refresh'), version: h('maintenance-version') }) })()`))
    if (expectShown) check(`${label}: the About page shows its engine cards and the update check (a browser keeps them)`, a.tiles > 0 && a.auto > 0 && a.refresh > 0, a)
    else check(`${label}: the About page of the app has no « unknown » engine cards, no update check, and keeps its version line`, (a.tiles === null || a.tiles === 0) && (a.auto === null || a.auto === 0) && (a.refresh === null || a.refresh === 0) && a.version > 0, a)
    await g.val(`document.querySelector('[data-shortcut-modal="settings"] button:has([data-slot="settings.close"])') && document.querySelector('[data-shortcut-modal="settings"] button:has([data-slot="settings.close"])').click()`); await sleep(800)
  }
  if (way.id === 'browser') await aboutCheck(way.id, true)
  if (way.id === 'app-auto') await aboutCheck(way.id, false)
  if (way.id === 'app-old') {
    for (let i = 0; i < 20 && (await g.val(`typeof window.__kbOpenDshSettings`)) !== 'function'; i += 1) await sleep(700)
    await g.val(`window.__kbOpenDshSettings && window.__kbOpenDshSettings()`); await sleep(2200)
    await settingsPage(way.id)
  }
  if (way.id === 'app') {
    // the credit notice (kybernos-cloud's `shell.quota-notice`, drawn here from its own markup: the real one needs a refused call): text across the screen, button under it, cross in the corner
    await g.val(`(() => { const d = document.createElement('div'); d.className = 'kbqn'; d.id = 'kb-check-notice'; d.setAttribute('role', 'alert'); d.setAttribute('data-kb', 'quota-notice')
      d.innerHTML = '<span class="kbqn-text">Your credit is used up — this plan has no allowance of its own.</span><button type="button" class="kbqn-act" data-kb="quota-notice-open">Open Plan &amp; Credits</button><button type="button" class="kbqn-x" aria-label="Close">×</button>'; document.body.appendChild(d) })()`)
    await sleep(500)
    const qn = JSON.parse(await g.val(`(() => { const d = document.getElementById('kb-check-notice'); const r = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } }; return JSON.stringify({ box: r(d), text: r(d.children[0]), act: r(d.children[1]), x: r(d.children[2]) }) })()`))
    check(`the credit notice: its text has most of the width (${qn.text.w} of ${qn.box.w} px), not a column beside the button`, qn.text.w >= qn.box.w * 0.7, qn)
    check('the credit notice: the button sits under the text and is 44 px high', qn.act.t >= qn.text.t + qn.text.h - 1 && qn.act.h >= 44, qn)
    check('the credit notice: the cross is a 44 px target in the top right corner', qn.x.w >= 44 && qn.x.h >= 44 && qn.x.l + qn.x.w >= qn.box.l + qn.box.w - 6 && qn.x.t <= qn.box.t + 6, qn)
    await g.val(`document.getElementById('kb-check-notice').remove()`)
    // a chat row of the app's drawer is ONE line: no « … », no pin, no archive, in the sandbox engine's shape and in engine 0.2.1's (no context-menu mark on the button, a
    // wrapper span, a time label, Archive and Pin beside the « … »). Its menu comes with a long press, as on any phone.
    await tap(`document.querySelector('.kbmob-menu')`)
    const held = JSON.parse(await g.val(`(() => { const side = document.querySelector('[data-slot="sidebar"]'); const row = Array.from(side.querySelectorAll('[data-row-key^="session:"]:has([class*="_rowActions"])')).find((e) => e.getBoundingClientRect().height > 0); if (!row) return 'null'; row.scrollIntoView({ block: 'center' }); const r = row.getBoundingClientRect(); return JSON.stringify([Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]) })()`))
    if (held !== null) { await send('Input.synthesizeTapGesture', { x: held[0], y: held[1], duration: 900, gestureSourceType: 'touch' }); await sleep(900) }
    const sheet = JSON.parse(await g.val(`(() => { const m = Array.from(document.querySelectorAll('[role="menu"]')).filter((e) => e.getBoundingClientRect().height > 0).pop(); if (!m) return 'null'; const r = m.getBoundingClientRect(); const rows = Array.from(m.querySelectorAll('[role="menuitem"]')).filter((x) => x.getBoundingClientRect().height > 0); return JSON.stringify({ w: Math.round(r.width), b: Math.round(r.bottom), rows: rows.length, minH: rows.reduce((a, x) => Math.min(a, Math.round(x.getBoundingClientRect().height)), 999) }) })()`))
    check(`a long press on a chat row opens its menu as a sheet, the screen's width, rows of 46 px at least (${JSON.stringify(sheet)})`, sheet !== null && sheet.w === W && sheet.b >= H - 2 && sheet.rows >= 2 && sheet.minH >= 46)
    await g.val(`window.__KB_APP__.receive(JSON.stringify({ kybernos: 'close-layer', version: 1 }))`); await sleep(700)
    if ((await g.val(`!!document.querySelector('[data-slot="root"] > div').hasAttribute('data-sidebar-collapsed')`)) === true) { await tap(`document.querySelector('.kbmob-menu')`); await sleep(700) }
    await g.val(`(() => { document.querySelectorAll('[data-row-key^="session:"] button[data-context-menu-trigger]').forEach((b) => { b.removeAttribute('data-context-menu-trigger'); const w = document.createElement('span'); w.className = '_root_4ub78_1'; b.parentElement.insertBefore(w, b); w.appendChild(b) }) })()`)
    const ONE_LINE = `(() => { const rows = Array.from(document.querySelectorAll('[data-slot="sidebar"] [data-row-key^="session:"]')).filter((r) => r.getBoundingClientRect().height > 0); const bad = []
      for (const row of rows) { const rr = row.getBoundingClientRect(); const vis = Array.from(row.querySelectorAll('button')).filter((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(b).visibility !== 'hidden' })
        const time = row.querySelector('[data-kb-check="sim"].x_time'); const timeShown = !!time && getComputedStyle(time).display !== 'none' && time.getBoundingClientRect().width > 0
        if (vis.length !== 0 || timeShown || rr.height < 44 || rr.height > 64) bad.push({ buttons: vis.map((b) => b.getAttribute('aria-label')), h: Math.round(rr.height), timeShown }) }
      return JSON.stringify({ rows: rows.length, bad }) })()`
    const lined = JSON.parse(await g.val(ONE_LINE))
    check(`every chat row of the drawer is one line with no button on it (${lined.rows} rows)`, lined.rows > 0 && lined.bad.length === 0, lined)
    await g.val(`(() => { document.querySelectorAll('[data-row-key^="session:"]:has([class*="_rowActions"])').forEach((row) => { const box = row.querySelector('[class*="_rowActions"]'); const t = document.createElement('span'); t.className = 'x_time'; t.setAttribute('data-kb-check', 'sim'); t.textContent = '12min'; box.parentElement.insertBefore(t, box)
      const w = document.createElement('div'); w.setAttribute('data-slot', 'sidebar.workspaces.session.row.action'); w.setAttribute('data-kb-check', 'sim'); w.style.display = 'contents'
      for (const l of ['Archive session', 'Pin session']) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', l); b.className = 'x_iconButton'; b.style.cssText = 'width:36px;height:36px'; b.textContent = l[0]; w.appendChild(b) }
      box.appendChild(w) }) })()`)
    await sleep(300)
    const full = JSON.parse(await g.val(ONE_LINE))
    check(`… and in engine 0.2.1's full shape (time, « … », Archive, Pin): nothing of it is drawn (${full.rows} rows)`, full.rows > 0 && full.bad.length === 0, full)
    await g.val(`document.querySelectorAll('[data-kb-check="sim"]').forEach((e) => e.remove())`)
    // the Workspaces heading is level with the rows (its buttons are not drawn in the app's drawer; search is at the head)
    const head = JSON.parse(await g.val(`(() => { const side = document.querySelector('[data-slot="sidebar"]'); const h = side.querySelector('[data-slot="sidebar.workspaces"] > div > :first-child'); const lab = h && h.querySelector('[class*="sectionLabel"]'); const sc = Array.from(side.querySelectorAll('div')).find((e) => e.querySelector(':scope > [data-slot="sidebar.workspaces"]'))
      return JSON.stringify(lab ? { labelLeft: Math.round(lab.getBoundingClientRect().left - sc.getBoundingClientRect().left), buttons: Array.from(h.querySelectorAll('button')).filter((b) => b.getBoundingClientRect().width > 0 && getComputedStyle(b).visibility !== 'hidden').length } : null) })()`))
    check(`C2: the Workspaces heading is level with the rows, with no button on it (${head && head.labelLeft} px from the list's edge)`, head !== null && head.buttons === 0 && head.labelLeft >= 0 && head.labelLeft <= 32, head)
    // ── the app's drawer ── still open under the menu, or the menu's close took it along: open it if it is not
    const drawerShown = async () => (await g.val(`(() => { const d = document.querySelector('.kbmob-drawerclose'); return !!d && d.getBoundingClientRect().width > 0 })()`)) === true
    if (!(await drawerShown())) await tap(`document.querySelector('.kbmob-menu')`)
    await sleep(800)
    // a chat with an answer: its row is scrolled to the middle of the list first (the foot of the drawer covers the end of it)
    for (const title of ['Plan my week', 'Stub']) {
      if ((await g.val(`!!document.querySelector('[data-turn-tail]')`)) === true) break
      if (!(await drawerShown())) { await tap(`document.querySelector('.kbmob-menu')`); await sleep(500) }
      const row = `Array.from(document.querySelectorAll('[data-slot="sidebar"] [data-row-key^="session:"]')).filter((e) => e.innerText.includes(${JSON.stringify(title)}) && e.getBoundingClientRect().height > 0)[0]`
      await g.val(`(() => { const e = ${row}; if (e) e.scrollIntoView({ block: 'center' }) })()`); await sleep(400)
      await tap(row); await sleep(2500)
    }
    // « Where Kybernos runs »: with the engine on this phone there is no pill over the chat (owner, 2026-11-22); never tapped here (the link would leave the page)
    check('C2: in a chat on this phone, no « Where » pill is added over the page', (await g.val(`!document.querySelector('.kbmob-where')`)) === true)
    // the line under an answer (mock-up of 2026-11-26): not drawn until the answer is tapped, then one line of flat icons with the two thumbs
    const ACT = `(() => { const t = Array.from(document.querySelectorAll('[data-chat-flow-kind="turn-tail"]')).pop(); if (!t) return 'null'; const row = t.querySelector('[data-turn-tail] > [data-clock="end"]'); const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
      const btns = Array.from(t.querySelectorAll('button')).filter(shown).map((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return { n: (b.getAttribute('aria-label') || b.getAttribute('data-act') || '').slice(0, 24), l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), flat: cs.borderTopWidth === '0px' && /rgba\\(0, 0, 0, 0\\)|transparent/.test(cs.backgroundColor) } }).sort((a, b) => a.l - b.l)
      return JSON.stringify({ row: row ? getComputedStyle(row).visibility : null, btns, stars: Array.from(t.querySelectorAll('.kbq-rating-etoile')).filter(shown).length }) })()`
    const before = JSON.parse(await g.val(ACT))
    check('the line under an answer is not drawn until the answer is tapped', before !== null && before.row === 'hidden' && before.btns.length === 0, before)
    await tap(`Array.from(document.querySelectorAll('[data-chat-flow-kind="turn-tail"]')).pop()?.previousElementSibling`)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }); await sleep(300) // the pointer is taken away: a button drawn under it would be measured hovered
    const act = JSON.parse(await g.val(ACT))
    const names = act === null ? '' : act.btns.map((b) => b.n).join(' | ')
    check(`a tap on the answer shows ONE line of flat 44 px buttons inside the page, nothing overlapping (${act && act.btns.length} buttons)`, act !== null && act.btns.length >= 4 && act.btns.every((b) => b.w >= 43.5 && b.h >= 43.5 && b.flat && Math.abs(b.t - act.btns[0].t) <= 2 && b.l >= 0 && b.r <= W) && act.btns.every((b, i) => i === 0 || b.l >= act.btns[i - 1].r - 2), act)
    check(`that line has Copy, the two thumbs and Report; no stars, no branch, no usage mark (${names})`, act !== null && /Copy/.test(names) && /Good answer/.test(names) && /Not helpful/.test(names) && /report/i.test(names) && !/branch|usage/i.test(names) && act.stars === 0, act)
    // the model menu is drawn inside the composer's model slot: the chip's own rules (spans inline, `flex: 1`) must not reach its rows (round 5: the tick took half the row, the names looked centred)
    await tap(`document.querySelector('[data-slot="conversation.input.model"] button')`); await sleep(1200)
    const ms = JSON.parse(await g.val(`(() => { const menu = document.querySelector('.kbmsl-menu'); if (!menu) return JSON.stringify(null); const grp = document.createElement('div'); grp.className = 'kbmsl-group'; grp.id = 'kb-check-models'
      grp.innerHTML = '<div class="kbmsl-g"><span>Kybernos Cloud</span></div><button type="button" role="menuitemradio" aria-checked="false" class="kbmsl-row"><span class="kbmsl-tick"></span><span class="kbmsl-name">Claude Haiku 4.5</span></button>'; menu.appendChild(grp)
      const row = grp.querySelector('.kbmsl-row'); const tick = row.children[0]; const name = row.children[1]; const rr = row.getBoundingClientRect()
      return JSON.stringify({ tickW: Math.round(tick.getBoundingClientRect().width), nameFromRow: Math.round(name.getBoundingClientRect().left - rr.left), nameAlign: getComputedStyle(name).textAlign, nameDisplay: getComputedStyle(name).display }) })()`))
    check(`C2: in the model menu a row is a 14 px tick then the name from the left (tick ${ms && ms.tickW} px, name ${ms && ms.nameFromRow} px from the row's edge), not a tick that takes half the row`, ms !== null && ms.tickW <= 16 && ms.nameFromRow <= 40 && ms.nameAlign === 'left' && ms.nameDisplay !== 'inline', ms)
    await g.val(`(() => { const e = document.getElementById('kb-check-models'); if (e) e.remove() })()`)
    await g.key('Escape', 'Escape', 27); await sleep(700)
    await tap(`document.querySelector('.kbmob-menu')`); await sleep(900)
    const geo = JSON.parse(await g.val(`(() => { const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } }
      const side = document.querySelector('[data-slot="sidebar"]'); const items = Array.from(side.querySelectorAll('.kb4-item')).filter((e) => e.getBoundingClientRect().height > 0)
      const row = side.querySelector('[data-slot="sidebar.footer.action"] [data-kb="account-row"]') || side.querySelector('[data-kb="signin-card"] button')
      const nc = side.querySelector('.kb4-newchat'); const cross = document.querySelector('.kbmob-drawerclose')
      return JSON.stringify({ drawer: r(side.parentElement), account: r(row), cross: r(cross), nc: r(nc), ncText: nc ? nc.innerText.trim() : null,
        rows: items.filter((e) => !e.matches('.kb4-newchat')).map((e) => ({ t: (e.innerText || '').trim(), h: Math.round(e.getBoundingClientRect().height), top: Math.round(e.getBoundingClientRect().top) })), dock: !!document.querySelector('.kbmob-dock, .kbmob-modeseg, .kbmob-avatar'),
        settingsTrigger: (() => { const e = side.querySelector('[data-slot="sidebar.settings"]'); return e ? getComputedStyle(e).display : 'none' })(),
        collapse: r(side.querySelector('[data-sidebar-toggle]')), collapseOpacity: (side.querySelector('[data-sidebar-toggle]') ? getComputedStyle(side.querySelector('[data-sidebar-toggle]')).opacity : null),
        tree: (() => { const t = side.querySelector('[role="tree"]'); return t ? { recents: t.getAttribute('data-kbmob-recents'), display: getComputedStyle(t).display } : null })() }) })()`))
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: 430, deviceScaleFactor: 3, mobile: true }); await sleep(700)
    geo.scroller = JSON.parse(await g.val(`(() => { const side = document.querySelector('[data-slot="sidebar"]')
      const scrolls = Array.from(side.querySelectorAll('div, nav')).filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4); const scroller = scrolls.length === 1 && scrolls[0].querySelector('[data-slot="sidebar.workspaces"]') ? scrolls[0] : null
      return JSON.stringify(scroller ? { oy: getComputedStyle(scroller).overflowY } : { overflowing: scrolls.map((e) => String(e.className).slice(0, 40)) }) })()`))
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true }); await sleep(700)
    check(`C2: the drawer is the whole screen (${geo.drawer.w} of ${W} px), with a 44 px cross in its top right corner`, geo.drawer.w >= W - 2 && geo.cross !== null && geo.cross.w >= 44 && geo.cross.h >= 44 && geo.cross.l + geo.cross.w >= W - 16 && geo.cross.t <= 40, geo)
    check('C2: « New chat » is first, right under the logo, above every destination, 44 px at least', geo.nc !== null && geo.nc.h >= 44 && /new chat|nouveau/i.test(geo.ncText) && geo.rows.every((x) => x.top > geo.nc.t), geo)
    check('C2: the destination rows are at least 44 px, Creations last', geo.rows.length >= 3 && geo.rows.every((x) => x.h >= 44) && /^Creations/i.test(geo.rows[geo.rows.length - 1].t), geo.rows)
    check('C2: the account line (or the sign-in card) is at the foot of the drawer; no dock, no mode selector, no round avatar button, no engine Settings trigger', geo.account !== null && geo.account.t + geo.account.h >= H - 90 && geo.account.t + geo.account.h <= H + 1 && geo.dock === false && geo.settingsTrigger === 'none', geo)
    check('C2: ONE scrolling area under the rows (the engine\'s list is flattened), with a « Recents » label', geo.scroller.oy === 'auto' && geo.tree !== null && geo.tree.display === 'contents' && geo.tree.recents === 'Recents', geo)
    // the workspaces come first, then the chats; a tap on a workspace filters, a second one clears; the drawer stays open
    const order = JSON.parse(await g.val(`(() => { const keys = Array.from(document.querySelectorAll('[data-slot="sidebar"] [data-row-key]')).filter((e) => e.getBoundingClientRect().height > 0).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => e.getAttribute('data-row-key').split(':')[0]); return JSON.stringify(keys) })()`))
    const firstSession = order.indexOf('session'); const lastWorkspace = order.lastIndexOf('workspace')
    check('C2: every workspace row is drawn before the first chat', lastWorkspace >= 0 && firstSession > lastWorkspace, order)
    await tap(`Array.from(document.querySelectorAll('[data-slot="sidebar"] [data-row-key^="workspace:"]')).filter((e) => e.getBoundingClientRect().height > 0)[0]`)
    const f1 = JSON.parse(await g.val(`JSON.stringify({ filter: document.querySelector('[data-slot="sidebar"] [role="tree"]').getAttribute('data-kbmob-filter'), lit: document.querySelectorAll('[data-kbmob-on]').length, open: !document.querySelector('[data-slot="root"] > div').hasAttribute('data-sidebar-collapsed') })`))
    check('C2: a tap on a workspace lights it, filters the chats and keeps the drawer open', f1.filter === '1' && f1.lit === 1 && f1.open === true, f1)
    await tap(`document.querySelector('[data-slot="sidebar"] [data-row-key^="workspace:"][data-kbmob-on]')`)
    check('C2: a second tap clears the filter', (await g.val(`document.querySelector('[data-slot="sidebar"] [role="tree"]').getAttribute('data-kbmob-filter') === null && document.querySelectorAll('[data-kbmob-on]').length === 0`)) === true)
    // the last chat can be scrolled above the account line
    const clear = await g.val(`(() => { const side = document.querySelector('[data-slot="sidebar"]'); const sc = Array.from(side.querySelectorAll('div, nav')).find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4 && e.querySelector('[data-slot="sidebar.workspaces"]')); if (sc) sc.scrollTop = sc.scrollHeight; const rows = Array.from(side.querySelectorAll('[data-row-key]')).filter((e) => e.getBoundingClientRect().height > 0); const last = rows.reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0); const f = side.querySelector('[data-slot="sidebar.footer.action"]'); const fr = f ? f.getBoundingClientRect() : null; const foot = fr && fr.height > 0 ? fr.top : window.innerHeight; return last + ' <= ' + foot + ' ' + (last <= foot + 1) })()`)
    check(`C2: scrolled to the end, the last row clears the account line (${clear})`, /true$/.test(String(clear)), clear)
    // the account line opens the web's account menu (kybernos-cloud's own card and menu; on a phone the menu is a bottom sheet); signed out, the card offers to sign in
    const accountRow = await g.val(`!!document.querySelector('[data-slot="sidebar.footer.action"] [data-kb="account-row"]')`)
    if (accountRow !== true) console.log('  (signed out in this sandbox: the account menu is checked in the « app-signed » way)')
    else {
    await tap(`document.querySelector('[data-slot="sidebar.footer.action"] [data-kb="account-row"]')`)
    await sleep(900)
    const menuProbe = `(() => { const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom) } }
      const shown = Array.from(document.querySelectorAll('[role="menu"]')).filter((m) => { const b = m.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(m).visibility !== 'hidden' })
      const top = shown[shown.length - 1] || null
      const rows = top ? Array.from(top.querySelectorAll('[role="menuitem"]')).filter((x) => x.getBoundingClientRect().height > 0) : []
      return JSON.stringify({ n: shown.length, box: r(top), rows: rows.map((x) => ({ k: x.getAttribute('data-kb'), h: Math.round(x.getBoundingClientRect().height) })), scrim: !!document.querySelector('.kbmob-scrim[data-on]'), page: !!document.querySelector('.kbmob-settings') }) })()`
    const mn = JSON.parse(await g.val(menuProbe))
    check(`C2: the account line opens the account menu as a bottom sheet, the screen's width, resting on its bottom edge (${JSON.stringify(mn.box)})`, mn.n >= 1 && mn.box !== null && mn.box.w === W && mn.box.b >= H - 2 && mn.page === false, mn)
    check('C2: the sheet\'s rows are at least 46 px, and the page dims behind it', mn.rows.length >= 3 && mn.rows.every((x) => x.h >= 46) && mn.scrim === true, mn)
    // Back (the shell's close-layer) closes the sheet
    await g.val(`window.__posted.length = 0; window.__KB_APP__.receive(JSON.stringify({ kybernos: 'close-layer', version: 1 }))`); await sleep(700)
    check('C2: the shell\'s close-layer closes the sheet', JSON.parse(await g.val(menuProbe)).n === 0)
    }
    await g.val(`(() => { try { if (typeof window.__kbOpenDshSettings === 'function') window.__kbOpenDshSettings() } catch (e) { /* the seam is not there */ } })()`)
    await sleep(1500)
    check('C2: DSH\'s Settings opens (the seam of the Kybernos plugin, the web\'s « Settings » row calls it)', (await g.val(`!!document.querySelector('[data-shortcut-modal="settings"]')`)) === true)
    await settingsPage(way.id)
  }
  if (way.id === 'app-signed') {
    // The signed-in menu sits inside the drawer's own boxes (the sidebar column is a fixed box with a z-index of its own). On the real phone (2026-11-08) it stayed UNDER the page's dim and
    // the drawer vanished with it: a check that only looks at the menu's size passes there, so this one asks what a finger would hit.
    const probe = `(() => { const col = document.querySelector('[class*="sidebarCol"]')
      const m = Array.from(document.querySelectorAll('.kbfp-menu')).filter((x) => x.getBoundingClientRect().height > 0)[0] || null
      const rows = m ? Array.from(m.querySelectorAll('[role="menuitem"]')).filter((x) => x.getBoundingClientRect().height > 0) : []
      const hitOf = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(h && h.closest('.kbfp-menu')) }
      const b = m ? m.getBoundingClientRect() : null
      return JSON.stringify({ card: !!document.querySelector('[data-kb="workspace-card"]'), avatar: ((document.querySelector('[data-kb="account-avatar"]') || {}).textContent || '').trim() || null,
        menu: b ? { l: Math.round(b.left), w: Math.round(b.width), bottom: Math.round(b.bottom), inBody: m.parentElement === document.body, n: rows.length, minH: rows.reduce((a, x) => Math.min(a, Math.round(x.getBoundingClientRect().height)), 999) } : null,
        firstHit: hitOf(rows[0]), lastVisibleHit: hitOf(rows.filter((x) => x.getBoundingClientRect().bottom <= window.innerHeight).slice(-1)[0]),
        scrim: !!document.querySelector('.kbmob-scrim[data-on]'), drawerOpen: !document.querySelector('[data-slot="root"] > div').hasAttribute('data-sidebar-collapsed'),
        col: col ? { z: getComputedStyle(col).zIndex, lifted: col.hasAttribute('data-kbmob-lift') } : null }) })()`
    await tap(`document.querySelector('.kbmob-menu')`); await sleep(900)
    await tap(`document.querySelector('[data-slot="sidebar.footer.action"] [data-kb="account-row"]')`); await sleep(1300)
    const sg = JSON.parse(await g.val(probe))
    check('signed in: the drawer\'s account line carries the account\'s letter, in the web\'s own card', sg.card === true && sg.avatar === 'M', sg)
    check('signed in: the account line opens the account menu as a sheet, full width, on the bottom edge, in <body>', sg.menu !== null && sg.menu.w === W && sg.menu.bottom >= H - 2 && sg.menu.inBody === true && sg.menu.n >= 6, sg)
    check('signed in: a finger on a row hits the MENU, not the page\'s dim (elementFromPoint, first and last visible rows)', sg.firstHit === true && sg.lastVisibleHit === true && sg.scrim === true, sg)
    check('signed in: the rows are at least 46 px', sg.menu !== null && sg.menu.minH >= 46, sg)
    check('signed in: the drawer stays open behind the sheet (its column keeps its z-index)', sg.drawerOpen === true && sg.col !== null && sg.col.lifted === false && sg.col.z !== 'auto', sg)
    await g.val(`window.__posted.length = 0; window.__KB_APP__.receive(JSON.stringify({ kybernos: 'close-layer', version: 1 }))`); await sleep(800)
    const sc = JSON.parse(await g.val(probe))
    check('signed in: Back closes the sheet and the drawer is still there', sc.menu === null && sc.drawerOpen === true && sc.scrim === false, sc)
    // the app's menu (mock-up of 2026-11-26): the plan card, then Account and Referral (they open pages of the chat's Settings: no « leaves the app » arrow), the two settings as rows of
    // choices, Settings, Help (it does leave the app: arrow), Send feedback, Sign out. No web page row (Team settings, Website), nothing to create or join a team with.
    await tap(`document.querySelector('[data-slot="sidebar.footer.action"] [data-kb="account-row"]')`); await sleep(1300)
    const ar = JSON.parse(await g.val(`(() => { const shown = (sel) => Array.from(document.querySelectorAll(sel)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }); const w = (k) => shown('.kbfp-menu [data-kb="' + k + '"] > span[aria-hidden="true"]').length
      return JSON.stringify({ rows: shown('.kbfp-menu [data-kb^="menu-"], .kbfp-menu [data-kb^="space-"]').map((e) => e.getAttribute('data-kb')).filter((k) => !/block/.test(k)), account: w('menu-account'), referral: w('menu-referral'), help: w('menu-help'),
        choices: ['menu-appearance', 'menu-display'].map((k) => shown('.kbfp-menu [data-kb="' + k + '"] button').filter((b) => b.getBoundingClientRect().height >= 43.5).length) }) })()`))
    check(`signed in: the app's menu has the plan card, Account, Referral, Settings, Help, Send feedback and Sign out, and no web page row (${ar.rows.join(', ')})`, ['menu-plan-card', 'menu-account', 'menu-referral', 'menu-settings', 'menu-help', 'menu-feedback', 'menu-logout'].every((k) => ar.rows.includes(k)) && !ar.rows.some((k) => /website|space-settings|space-create|space-join|signup/.test(k)), ar)
    check('signed in: no « leaves the app » arrow on Account and Referral (they open here), one on Help', ar.account === 0 && ar.referral === 0 && ar.help > 0, ar)
    check(`signed in: Appearance and Display are rows of three choices, 44 px high (${ar.choices.join(', ')})`, ar.choices.every((n) => n === 3), ar)
    // Send feedback: the dialog's message box keeps its height (it was crushed to one line), whatever the keyboard
    await tap(`document.querySelector('.kbfp-menu [data-kb="menu-feedback"]')`); await sleep(1500)
    const fb = JSON.parse(await g.val(`(() => { const t = document.getElementById('kbfb-msg'); const c = t ? t.closest('[role="dialog"]') : null; return JSON.stringify({ open: !!t, h: t ? Math.round(t.getBoundingClientRect().height) : null, cardH: c ? Math.round(c.getBoundingClientRect().height) : null, drawerOpen: !document.querySelector('[data-slot="root"] > div').hasAttribute('data-sidebar-collapsed') }) })()`))
    check('signed in: the Send feedback message box is at least 100 px high and the row put the drawer away', fb.open === true && fb.h >= 100 && fb.drawerOpen === false, fb)
    await g.key('Escape', 'Escape', 27); await sleep(700)
    // a row that opens a page: Settings opens DSH's Settings and the drawer goes
    await tap(`document.querySelector('.kbmob-menu')`); await sleep(900)
    await tap(`document.querySelector('[data-slot="sidebar.footer.action"] [data-kb="account-row"]')`); await sleep(1300)
    await tap(`document.querySelector('.kbfp-menu [data-kb="menu-settings"]')`); await sleep(1700)
    check('signed in: the Settings row opens DSH\'s Settings and puts the drawer away', (await g.val(`!!document.querySelector('[data-shortcut-modal="settings"]') && document.querySelector('[data-slot="root"] > div').hasAttribute('data-sidebar-collapsed')`)) === true)
    const full = JSON.parse(await g.val(`(() => { const d = document.querySelector('[data-shortcut-modal="settings"]'); const b = d ? d.getBoundingClientRect() : null; return JSON.stringify({ l: b && Math.round(b.left), w: b && Math.round(b.width) }) })()`))
    check(`signed in: Settings is edge to edge (${full.w} of ${W} px)`, full.l === 0 && full.w === W, full)
    // a page of settings: a text and its control. A long text is not squeezed beside the control: it has 240 px at least, the control goes under it when it must
    await tap(`Array.from(document.querySelectorAll('[data-shortcut-modal="settings"] nav button')).find((x) => (x.innerText || '').trim() === 'General')`); await sleep(1500)
    const rows = JSON.parse(await g.val(`(() => { const d = document.querySelector('[data-shortcut-modal="settings"]'); const ctl = (e) => e.matches('button, select, input, [role="switch"], [role="radiogroup"], [role="group"]') || e.querySelector('button, input, select') !== null
      const rs = Array.from(d.querySelectorAll('div')).filter((e) => e.children.length === 2 && !e.children[0].matches('button, select, input, [role]') && ctl(e.children[1]) && (e.children[0].innerText || '').trim().length > 40 && e.getBoundingClientRect().width > 250)
      return JSON.stringify({ n: rs.length, min: rs.reduce((a, e) => Math.min(a, Math.round(e.children[0].getBoundingClientRect().width)), 999), under: rs.filter((e) => e.children[1].getBoundingClientRect().top >= e.children[0].getBoundingClientRect().bottom - 1).length }) })()`))
    check(`signed in: on General the text of ${rows.n} rows keeps 240 px at least (${rows.min}), ${rows.under} of them with the control under it`, rows.n >= 2 && rows.min >= 240, rows)
    // The « ‹ Settings » bar of a page is a real button over it (a pseudo-element is no control: no focus, no name): it has a name, a hit area of the bar, and a tap takes the list back.
    const bk = JSON.parse(await g.val(`(() => { const d = document.querySelector('[data-shortcut-modal="settings"]'); const b = d ? d.querySelector('[data-kbmob-backbtn]') : null; if (!b) return JSON.stringify({ btn: false })
      const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + 20, r.top + r.height / 2)
      return JSON.stringify({ btn: true, name: b.getAttribute('aria-label'), h: Math.round(r.height), w: Math.round(r.width), hit: hit === b, page: d.hasAttribute('data-kbmob-page') }) })()`))
    check('signed in: a Settings page has a real, named back button on its bar, 44 px high at least, which a finger hits', bk.btn === true && /Back to Settings/.test(String(bk.name)) && bk.h >= 44 && bk.hit === true && bk.page === true, bk)
    await tap(`document.querySelector('[data-shortcut-modal="settings"] [data-kbmob-backbtn]')`); await sleep(900)
    check('signed in: a tap on the back button shows the list of pages again (the button is not drawn there)', (await g.val(`(() => { const d = document.querySelector('[data-shortcut-modal="settings"]'); const b = d.querySelector('[data-kbmob-backbtn]'); return !d.hasAttribute('data-kbmob-page') && (!b || b.getBoundingClientRect().height === 0 || getComputedStyle(b).display === 'none') })()`)) === true)
  }
  await g.close()
}
console.log(failed === 0 ? '\nOK: the frame holds in every way.' : `\n${failed} check(s) failed.`)
process.exit(failed === 0 ? 0 : 1)
