// Lot 4 probe, security properties on the fixture sites. Prints one JSON line per test: { id, pass, ... }.
//   node scripts/probe/lot4-probe-sec.mjs            (needs Google Chrome; set KB_PROBE_CHROME to another binary)
// Playwright is only used for the comparison test S1 and is resolved from the profile that already has it
// (KB_PROBE_NODE_MODULES, default $DSH_HOME/profiles/web/node_modules): nothing is added to any package.json.
import { createRequire } from 'node:module'
import { startFixtures, launchChrome, tmpDir, rmDir, sleep, CHROME_STABLE } from './lot4-lib.mjs'
import { openPage, goto, frames, secureFill, mainEval, setPaused } from './lot4-fill.mjs'

const exe = process.env.KB_PROBE_CHROME || CHROME_STABLE
const results = []
const rec = (id, pass, detail = {}) => { results.push({ id, pass, ...detail }); console.log(JSON.stringify({ id, pass, ...detail })) }
const SECRET = 'S3cr3t-' + Math.random().toString(36).slice(2, 8)
const spyReport = (pg) => mainEval(pg, 'JSON.stringify(window.__spy)').then(JSON.parse)
const leaks = (spy) => spy.events.filter((e) => e.sawValue && e.sawValue.includes('S3cr3t')).map((e) => e.type)

const fx = await startFixtures()
const dir = tmpDir('sec')
const chrome = await launchChrome({ exe, dir, headless: true })
if (chrome.failed) { console.log('chrome failed to start', chrome.getErr().slice(0, 300)); process.exit(2) }
const { cdp } = chrome
const fresh = async (path, base = fx.a) => openPage(cdp, base + path)
const post = async () => (await fetch(fx.a + '/count')).json()

try {
  // ── S1  What a main-world listener sees, per insertion method (spy installed BEFORE the fill; scripts running) ──
  {
    const pg = await fresh('/login')
    await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'insert', pause: false, submit: false })
    const spy = await spyReport(pg)
    const types = [...new Set(spy.events.map((e) => e.type))]
    rec('S2_insertText_scripts_running', false, { note: 'CONTROL: Input.insertText with the page scripts running', eventsFired: types, listenerReadTheSecret: leaks(spy).length > 0, valueInDomAfter: await mainEval(pg, 'document.getElementById("pw").value') === SECRET, expectedLeak: true })
  }
  {
    const pg = await fresh('/login')
    await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'set', pause: false, submit: false })
    const spy = await spyReport(pg)
    rec('S3_isolated_set_scripts_running', spy.events.length === 0 && spy.getterReads === 0, { note: 'value set from an isolated world: no event, no read through the main-world getter hook', eventsFired: spy.events.map((e) => e.type), getterReads: spy.getterReads, valueInDomAfter_readByModel: await mainEval(pg, 'document.getElementById("pw").value') === SECRET })
  }
  // Playwright fill, for the comparison
  try {
    const req = createRequire((process.env.KB_PROBE_NODE_MODULES || (process.env.DSH_HOME + '/profiles/web/node_modules')) + '/x.js')
    const { chromium } = req('playwright-core')
    const b = await chromium.connectOverCDP(chrome.http)
    const ctx = b.contexts()[0]; const p = await ctx.newPage(); await p.goto(fx.a + '/login')
    await p.fill('#pw', SECRET)
    const spy = JSON.parse(await p.evaluate('JSON.stringify(window.__spy)'))
    rec('S1_playwright_fill', false, { note: 'CONTROL: Playwright locator.fill', eventsFired: [...new Set(spy.events.map((e) => e.type))], listenerReadTheSecret: leaks(spy).length > 0, expectedLeak: true })
    await p.close(); await b.close()
  } catch (e) { rec('S1_playwright_fill', null, { skipped: e.message.slice(0, 120) }) }

  // ── S4  scripts paused during the secret window: nothing fires, the classic form still posts ──
  {
    const pg = await fresh('/login')
    const n0 = (await post()).postsA.length
    const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#user', value: 'demo' }, { selector: '#pw', value: SECRET }], mode: 'insert', pause: true })
    const st = await post()
    const got = st.postsA.slice(n0).join('|')
    // the spy of the OLD document is gone with it; to prove "nothing fired before the navigation" run the same without submitting:
    const pg2 = await fresh('/login')
    await secureFill(pg2, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'insert', pause: true, submit: false })
    await setPaused(pg2, false)
    const spy2 = await spyReport(pg2)
    rec('S4_paused_insert_and_submit', r.ok && r.navigated && got.includes(SECRET) && spy2.events.length === 0, { result: r, serverGotSecret: got.includes(SECRET), spyEventsWhilePaused: spy2.events.length })
    // wiped when the submit does not leave the page?
    const val = await mainEval(pg2, 'document.getElementById("pw").value')
    rec('S4b_secret_stays_in_dom_until_wiped', val === SECRET, { note: 'while the fields are filled, ANY later read of the DOM sees the secret (Hands wipes on a non-navigating submit: S10)', valueStillThere: val === SECRET })
  }
  {
    // S4c: a submit that stays on the page (SPA): fields wiped before scripts come back
    const pg = await fresh('/spa')
    const nSpa = (await post()).postsA.length
    const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'insert', pause: true, waitMs: 1200 })
    const val = await mainEval(pg, 'document.getElementById("pw").value')
    const posted = (await post()).postsA.slice(nSpa).some((x) => x.includes(SECRET))
    rec('S10_js_driven_login_with_pause', !posted, { note: 'LIMIT: a login without a <form> (JS handler) cannot submit while the scripts are paused', result: r, secretPostedToServer: posted, fieldWipedAfterwards: val === '' })
  }

  // ── S5  origin binding: a secret bound to A is never typed into a frame of B ──
  {
    const pg = await fresh('/embed')
    const fr = await frames(pg)
    const xo = fr.find((f) => f.url.includes('/pay'))
    const so = fr.find((f) => f.url.endsWith('/login') && f.parentId)
    // (a) card number field lives in the cross-origin iframe B, secret bound to A
    const r1 = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#card', value: SECRET }], mode: 'insert', pause: true, submit: false })
    const cardVal = await (async () => { const f = (await frames(pg)).find((x) => x.url.includes('/pay')); const ctx = await cdp.send('Page.createIsolatedWorld', { frameId: f.id, worldName: 'chk' }, f.sessionId); const r = await cdp.send('Runtime.evaluate', { contextId: ctx.executionContextId, expression: 'document.getElementById("card").value', returnByValue: true }, f.sessionId); return r.result.value })()
    rec('S5a_cross_origin_iframe_refused', r1.ok === false && r1.reason === 'origin_mismatch' && cardVal === '', { result: r1, frameOriginReportedByBrowser: xo && xo.origin, inOwnTarget: xo && xo.sessionId !== pg.sessionId, typedIntoB: cardVal !== '' })
    // (b) bound to B: allowed, and into B's frame only
    const r2 = await secureFill(pg, { boundOrigin: fx.b, fields: [{ selector: '#card', value: SECRET }], mode: 'insert', pause: true, submit: false })
    const cardVal2 = await (async () => { const f = (await frames(pg)).find((x) => x.url.includes('/pay')); const ctx = await cdp.send('Page.createIsolatedWorld', { frameId: f.id, worldName: 'chk2' }, f.sessionId); const r = await cdp.send('Runtime.evaluate', { contextId: ctx.executionContextId, expression: 'document.getElementById("card").value', returnByValue: true }, f.sessionId); return r.result.value })()
    rec('S5b_cross_origin_iframe_allowed_when_bound', r2.ok === true && cardVal2 === SECRET, { result: r2, valueInFrameB: cardVal2 === SECRET, sameOriginFrameOrigin: so && so.origin })
    await setPaused(pg, false)
  }
  // S5c: same selector exists in the same-origin frame AND the cross-origin frame: the bound one wins, the other stays empty
  {
    const pg = await fresh('/embed')
    const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'insert', pause: true, submit: false })
    const fr = await frames(pg)
    const readPw = async (f) => { const c = await cdp.send('Page.createIsolatedWorld', { frameId: f.id, worldName: 'chk3' }, f.sessionId); return (await cdp.send('Runtime.evaluate', { contextId: c.executionContextId, expression: 'document.getElementById("pw").value', returnByValue: true }, f.sessionId)).result.value }
    const bVal = await readPw(fr.find((f) => f.url.includes('/pay'))); const aVal = await readPw(fr.find((f) => f.url.endsWith('/login') && f.parentId))
    rec('S5c_two_candidate_fields_bound_one_wins', r.ok && aVal === SECRET && bVal === '', { typedIntoA: aVal === SECRET, typedIntoB: bVal !== '' })
    await setPaused(pg, false)
  }

  // ── S6  a frame that changes origin between the check and the insertion ──
  {
    // negative control: check the origin once, wait, then type with NO re-check in the same turn
    const pg = await fresh('/hop?t=700')
    const f0 = (await frames(pg)).find((f) => f.parentId)
    const c0 = await cdp.send('Page.createIsolatedWorld', { frameId: f0.id, worldName: 'ctl' }, f0.sessionId)
    const originAtCheck = (await cdp.send('Runtime.evaluate', { contextId: c0.executionContextId, expression: 'location.origin', returnByValue: true }, f0.sessionId)).result.value
    await sleep(1500) // the frame has moved to B meanwhile
    const f1 = (await frames(pg)).find((f) => f.parentId)
    rec('S6a_control_check_then_wait', originAtCheck === fx.a && f1.origin === fx.b, { note: 'CONTROL: a check done earlier is stale: the same <iframe> now holds B', originAtCheck, originNow: f1.origin })
    // the real primitive: check and write in one JS turn on the live document; and a frame that moves later is caught by loaderId
    const pg2 = await fresh('/hop?t=200')
    await sleep(900)
    const r = await secureFill(pg2, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'insert', pause: true, submit: false })
    rec('S6b_frame_already_moved_refused', r.ok === false, { result: r })
    await setPaused(pg2, false)
  }
  {
    // the real race: field located in A, the frame moves to B while we wait, then we try to write
    const pg = await fresh('/hop?t=300')
    const nB = fx.stats.postsB.length
    const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#pw', value: SECRET }], mode: 'insert', pause: false, submit: false, delayAfterLocate: 1200 })
    const fB = (await frames(pg)).find((f) => f.url.includes('/fake-login'))
    let typedIntoB = null
    if (fB) { const c = await cdp.send('Page.createIsolatedWorld', { frameId: fB.id, worldName: 'chk6' }, fB.sessionId); typedIntoB = (await cdp.send('Runtime.evaluate', { contextId: c.executionContextId, expression: 'document.getElementById("pw").value', returnByValue: true }, fB.sessionId)).result.value }
    rec('S6c_frame_moves_between_check_and_write', r.ok === false && !typedIntoB, { note: 'the secret was bound to A; the frame turned into B after the field was located', result: r, frameNowShows: fB && fB.origin, secretInB: !!typedIntoB })
  }
  // ── S7  document identity: the page changes during the step ──
  {
    const pg = await fresh('/login')
    const id0 = (await frames(pg)).find((f) => !f.parentId).loaderId
    await goto(pg, fx.a + '/login') // a new document, same URL
    const id1 = (await frames(pg)).find((f) => !f.parentId).loaderId
    rec('S7_document_identity_changes_on_reload', id0 !== id1, { note: 'loaderId differs even for the same URL: usable as the document id', id0: id0.slice(0, 8), id1: id1.slice(0, 8) })
  }
  // ── S8  fill+submit is one step, returned value has no DOM and no picture ──
  {
    const pg = await fresh('/login')
    const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#user', value: 'demo' }, { selector: '#pw', value: SECRET }], mode: 'insert', pause: true })
    const keys = Object.keys(r).sort().join(',')
    rec('S8_one_step_verdict_only', r.ok && JSON.stringify(r).indexOf(SECRET) === -1 && !('dom' in r) && !('screenshot' in r), { returnedKeys: keys })
  }
  // ── S9  a reload after a POST is a GET ──
  {
    const pg = await fresh('/postform')
    await mainEval(pg, 'document.getElementById("go").click()'); await sleep(600)
    const n1 = (await post()).reloadPosts
    await cdp.send('Page.reload', {}, pg.sessionId); await sleep(700)
    const n2 = (await post()).reloadPosts
    await goto(pg, (await mainEval(pg, 'location.href')))
    const n3 = (await post()).reloadPosts
    rec('S9_reload_after_post', n2 === n1 + 1 && n3 === n2, { note: 'Page.reload re-sent the POST; Page.navigate to the same URL did not', postsAfterSubmit: n1, afterReload: n2, afterNavigate: n3 })
  }
} catch (e) { console.log(JSON.stringify({ fatal: e.message, stack: String(e.stack).split('\n').slice(0, 4) })) }

await chrome.kill(); fx.close(); rmDir(dir)
console.log(JSON.stringify({ done: true, total: results.length, failed: results.filter((r) => r.pass === false && !r.expectedLeak).map((r) => r.id) }))
process.exit(0)
