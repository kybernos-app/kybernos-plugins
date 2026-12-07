// Lot 4, sub-step 2: the PRIVATE FILL on a real Chrome (the probe's tables S3-S10 as permanent tests), over two local fixture sites.
// A listener the « model » installs in the main world (an init script that logs to sessionStorage) is the spy; a control with the ordinary typing path shows the spy works.
//   node packages/kybernos-vault/test-browser-fill.mjs
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSupervisor, findChrome } from './browser-chrome.mjs'
import { acceptableOrigins, frames, navigate, openPage, pickPage, privateFill } from './browser-fill.mjs'

// Reload a page after a form was posted: a navigation to the current entry, never Page.reload (which posts again). Only this test reloads.
async function reloadByNavigation (pg) {
  const hist = await pg.cdp.send('Page.getNavigationHistory', {}, pg.sessionId)
  await navigate(pg, hist.entries[hist.currentIndex].url)
}
import { startFixtures } from './lib-browser-fixtures.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400)))
  if (!cond) failed += 1
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log('which origins a page may have')
{
  const o = acceptableOrigins(['https://example.com'])
  ok('a site and its www twin are one; nothing else', o.length === 2 && o.includes('https://example.com') && o.includes('https://www.example.com'))
  ok('from the www form too, keeping protocol and port', acceptableOrigins(['https://www.example.com:8443']).sort().join() === 'https://example.com:8443,https://www.example.com:8443')
  ok('an address, localhost and a bare name have no twin', acceptableOrigins(['http://127.0.0.1:3000', 'http://localhost:4000', 'https://intranet']).length === 3)
  ok('junk is ignored', acceptableOrigins(['nope', 3, null]).length === 0)
}

const chrome = findChrome()
if (chrome === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-browser-fill.mjs did not run')
  process.exit(failed === 0 ? 0 : 1)
}

const dir = mkdtempSync(join(tmpdir(), 'kbf-'))
const sup = createSupervisor({ dir: join(dir, 'p') })
const fx = await startFixtures()
const SECRET = 'Zq9-Correct-Horse-' + Math.random().toString(36).slice(2, 8)
const USER = 'ada.lovelace'
try {
  const cdp = await sup.start()

  // A tab the way the model's browser would have opened it, plus a second session that stands for the model: it installs a spy in the main world, before the page loads.
  const SPY_INIT = `(() => { const log = (e) => { try { const l = JSON.parse(sessionStorage.__spy || '[]'); l.push({ t: e.type, trusted: e.isTrusted, saw: e.target && 'value' in e.target ? e.target.value : null }); sessionStorage.__spy = JSON.stringify(l) } catch (x) {} };
    for (const t of ['keydown','keypress','keyup','beforeinput','input','change','focus','submit']) document.addEventListener(t, log, true);
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, get () { sessionStorage.__reads = String(+(sessionStorage.__reads || 0) + 1); return d.get.call(this) }, set (v) { d.set.call(this, v) } }) })()`
  const open = async (url, { spy = false } = {}) => {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
    let model = null
    if (spy) {
      model = (await cdp.send('Target.attachToTarget', { targetId, flatten: true })).sessionId
      await cdp.send('Page.enable', {}, model)
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY_INIT }, model)
    }
    const pg = await openPage(cdp, targetId)
    await navigate(pg, url)
    const ev = async (expr, sid = model ?? pg.sessionId) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sid)
      return r.result.value
    }
    return { pg, targetId, ev, close: async () => { await pg.detach(); await cdp.send('Target.closeTarget', { targetId }).catch(() => {}) } }
  }
  const ORIGIN_A = fx.a
  const posted = () => fx.stats.postsA.map((p) => p.body)

  console.log('control: the ordinary typing path leaks (so the spy means something)')
  {
    const t = await open(fx.a + '/login', { spy: true })
    await t.ev(`document.getElementById('pw').focus()`)
    await cdp.send('Input.insertText', { text: SECRET }, t.pg.sessionId)
    const spy = JSON.parse(await t.ev(`sessionStorage.__spy || '[]'`))
    ok('CDP insertText fires input events that a main-world listener reads', spy.some((e) => e.t === 'input' && e.saw === SECRET), spy)
    await t.close()
  }

  console.log('S3/S4/S8 a classic form: no event, no read, posted natively, one verdict')
  {
    const t = await open(fx.a + '/login', { spy: true })
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('the answer is only { ok, stage, navigated, finalOrigin, documentChanged }', r.ok === true && Object.keys(r).sort().join() === 'documentChanged,finalOrigin,navigated,ok,stage', r)
    ok('it left the page and says where it is', r.navigated === true && r.documentChanged === true && r.finalOrigin === ORIGIN_A && r.stage === 'login')
    ok('the answer holds neither value', !JSON.stringify(r).includes(SECRET) && !JSON.stringify(r).includes(USER))
    const last = posted().at(-1) ?? ''
    ok('the site received the user name and the password (a native POST)', last.includes('user=' + USER) && last.includes('pw=' + encodeURIComponent(SECRET)), last)
    const spy = JSON.parse(await t.ev(`sessionStorage.__spy || '[]'`))
    ok('S4: the main-world listener saw 0 events (not even the submit)', spy.length === 0, spy)
    ok('S3: no main-world read of an input value happened', Number(await t.ev(`sessionStorage.__reads || 0`)) === 0)
    ok('the browser is signed in afterwards (the cookie is in the dedicated profile)', (await t.ev(`document.getElementById('who') && document.getElementById('who').textContent`)) === 'Signed in as demo')
    await t.close()
  }

  console.log('S10 a login with no form (a click handler): refused, nothing typed or posted')
  {
    const n = posted().length
    const t = await open(fx.a + '/spa', { spy: true })
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('refused with no_form and a plain sentence', r.ok === false && r.reason === 'no_form' && /own scripts/.test(r.message), r)
    ok('the field is empty and nothing was posted', (await t.ev(`document.getElementById('pw').value`)) === '' && posted().length === n)
    await t.close()
  }

  console.log('the form itself is judged: method, target, destination, count of password fields')
  {
    const cases = [['/login-get', 'form_not_post'], ['/login-xorigin', 'action_origin'], ['/two-pw', 'several_password_fields']]
    for (const [path, reason] of cases) {
      const t = await open(fx.a + path)
      const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
      ok(path + ' -> ' + reason, r.ok === false && r.reason === reason, r)
      ok('  nothing was typed', (await t.ev(`document.querySelector('[type=password]').value`)) === '')
      await t.close()
    }
    const n = fx.stats.postsB.length
    ok('a form that points at another site never sent anything there', fx.stats.postsB.length === n)
    const t = await open(fx.a + '/login-shadowed-names')
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('inputs named action / method / target do not fool the check (the attributes are read, not the form\'s properties)', r.ok === true && r.navigated === true, r)
    await t.close()
  }

  console.log('shadow DOM')
  {
    const t = await open(fx.a + '/shadow')
    const n = posted().length
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('a form inside an open shadow root is found and posted', r.ok === true && r.navigated === true && posted().length === n + 1 && posted().at(-1).includes('pw=' + encodeURIComponent(SECRET)), r)
    await t.close()
  }

  console.log('two steps: the user name first, then the password')
  {
    const t = await open(fx.a + '/step1-page')
    const r1 = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('step 1 is filled with the user name only', r1.ok === true && r1.stage === 'username' && r1.navigated === true && posted().at(-1) === 'user=' + USER, r1)
    ok('and the secret did not go with it', !posted().at(-1).includes(SECRET))
    const r2 = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('step 2 is the password', r2.ok === true && r2.stage === 'login' && posted().at(-1).includes('pw=' + encodeURIComponent(SECRET)), r2)
    const r3 = await privateFill(t.pg, { origins: [ORIGIN_A], password: SECRET })
    ok('a page with no field left says so', r3.ok === false && ['no_field', 'nothing_to_fill'].includes(r3.reason), r3)
    await t.close()
  }

  console.log('a disabled submit: waited for, never forced')
  {
    const t = await open(fx.a + '/delayed?t=700')
    const started = Date.now()
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('a button the page enables by itself is waited for', r.ok === true && r.navigated === true && Date.now() - started >= 600, r)
    await t.close()
    const t2 = await open(fx.a + '/disabled')
    const s2 = Date.now()
    const n = posted().length
    const r2 = await privateFill(t2.pg, { origins: [ORIGIN_A], username: USER, password: SECRET, submitWaitMs: 900 })
    ok('a button that stays disabled stops after the wait: submit_disabled, not forced', r2.ok === false && r2.reason === 'submit_disabled' && Date.now() - s2 >= 850, r2)
    ok('nothing was typed or posted', (await t2.ev(`document.querySelector('[type=password]').value`)) === '' && posted().length === n)
    await t2.close()
  }

  console.log('a submit that does not leave the page: the fields are wiped, the scripts run again')
  {
    const t = await open(fx.a + '/invalid')
    const n = posted().length
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET, navWaitMs: 800 })
    ok('it says it stayed on the page', r.ok === true && r.navigated === false && r.documentChanged === false, r)
    ok('both fields are empty again', (await t.ev(`document.querySelector('[name=pw]').value + '|' + document.querySelector('[name=user]').value`)) === '|')
    ok('nothing was posted', posted().length === n)
    const a = await t.ev('window.tick')
    await sleep(400)
    ok('the page\'s own scripts are running again', (await t.ev('window.tick')) > a)
    await t.close()
  }

  console.log('S5 frame origin comes from the browser, per frame')
  {
    const t = await open(fx.a + '/embed')
    const fr = await frames(t.pg)
    ok('the cross-origin payment frame is seen with its own origin', fr.some((f) => f.origin === fx.b) && fr.filter((f) => f.origin === fx.a).length >= 2, fr.map((f) => f.origin))
    const nb = fx.stats.postsB.length
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET })
    ok('S5c: bound to A, the field of A\'s frame is filled and the same-looking field of B\'s frame is not', r.ok === true && fx.stats.postsB.length === nb && (await frames(t.pg)).length >= 3, r)
    await t.close()
    const t2 = await open(fx.a + '/embed')
    const na = posted().length
    const r2 = await privateFill(t2.pg, { origins: [fx.b], username: undefined, password: SECRET })
    ok('S5b: bound to B, B\'s frame (its own target) is filled and A\'s frames are not', r2.ok === true && fx.stats.postsB.at(-1)?.includes('pw=' + encodeURIComponent(SECRET)) && posted().length === na, { r2, b: fx.stats.postsB.at(-1) })
    await t2.close()
    const t3 = await open(fx.a + '/embed')
    const nb3 = fx.stats.postsB.length
    const na3 = posted().length
    const r3 = await privateFill(t3.pg, { origins: ['https://elsewhere.example'], username: USER, password: SECRET })
    ok('S5a: bound to a third site, nothing is typed anywhere (origin_mismatch)', r3.ok === false && r3.reason === 'origin_mismatch' && fx.stats.postsB.length === nb3 && posted().length === na3, r3)
    await t3.close()
  }

  console.log('S6 a frame that changes origin between the check and the write')
  {
    const t = await open(fx.a + '/hop?t=250')
    const nb = fx.stats.postsB.length
    const r = await privateFill(t.pg, { origins: [ORIGIN_A], username: USER, password: SECRET, _afterLocate: () => sleep(900) })
    ok('refused: the frame is another document by then', r.ok === false && ['document_changed', 'origin_changed', 'origin_mismatch', 'no_field'].includes(r.reason), r)
    ok('nothing reached B (nothing posted, field empty)', fx.stats.postsB.length === nb)
    const fr = await frames(t.pg)
    const hop = fr.find((f) => f.origin === fx.b)
    ok('(the frame did become B\'s, so the race was real)', hop !== undefined, fr.map((f) => f.origin))
    await t.close()
  }

  console.log('S7 a document identity that moves on a reload of the same address; S9 a reload after a POST is a navigation')
  {
    const t = await open(fx.a + '/blank')
    const id1 = (await frames(t.pg))[0].loaderId
    await reloadByNavigation(t.pg)
    ok('the loaderId changed although the address did not', (await frames(t.pg))[0].loaderId !== id1)
    await t.close()
    const c = await open(fx.a + '/postform')
    await c.ev(`document.querySelector('form').submit()`)
    await sleep(500)
    const c0 = fx.stats.reloadPosts
    await cdp.send('Page.reload', {}, c.pg.sessionId)
    await sleep(700)
    ok('(control) Page.reload sends the POST again', fx.stats.reloadPosts === c0 + 1, { c0, now: fx.stats.reloadPosts })
    await c.close()
    const p = await open(fx.a + '/postform')
    await p.ev(`document.querySelector('form').submit()`)
    await sleep(500)
    const before = fx.stats.reloadPosts
    await reloadByNavigation(p.pg)
    await sleep(700)
    ok('a reload by navigation does not send the POST again', fx.stats.reloadPosts === before, { before, now: fx.stats.reloadPosts })
    await p.close()
  }

  console.log('choosing the page')
  {
    const a = await open(fx.a + '/blank')
    const b = await open(fx.b + '/x')
    const pick = await pickPage(cdp, { origins: [ORIGIN_A] })
    ok('the open page of the entry\'s site is chosen, not the other site\'s', pick.targetId === a.targetId && pick.navigated === false, pick)
    const none = await pickPage(cdp, { origins: ['https://nowhere.example'] })
    ok('no open page of the site: no_page', none.reason === 'no_page')
    const withUrl = await pickPage(cdp, { origins: [ORIGIN_A], url: fx.a + '/login' })
    ok('with an address, an open page of the site is navigated to it', withUrl.targetId === a.targetId && withUrl.navigated === true && withUrl.url === fx.a + '/login', withUrl)
    await a.close(); await b.close()
  }

  console.log('choosing the page: the blank tab first (the model\'s current tab is the first page it saw)')
  {
    const pagesNow = async () => (await cdp.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page')
    // closeTarget answers before the page is gone: wait until it is no longer listed, or a loaded machine hands a dying tab to the next check
    const closeAndWait = async (targetId) => { await cdp.send('Target.closeTarget', { targetId }); for (let i = 0; i < 100 && (await pagesNow()).some((t) => t.targetId === targetId); i++) await sleep(50) }
    for (const t of await pagesNow()) if (t.url === 'about:blank') await closeAndWait(t.targetId)
    const blank = (await cdp.send('Target.createTarget', { url: 'about:blank' })).targetId
    const count = (await pagesNow()).length
    const pick = await pickPage(cdp, { origins: ['https://nowhere.example'], url: fx.a + '/login' })
    ok('an address that no open page shows goes to the blank tab, so the signed-in page is the tab the model already looks at', pick.targetId === blank && pick.navigated === true && pick.url === fx.a + '/login', pick)
    ok('no new tab was opened for it', (await pagesNow()).length === count)
    await closeAndWait(blank)
    const fresh = await pickPage(cdp, { origins: ['https://nowhere.example'], url: fx.a + '/login' })
    ok('with no blank tab left, a new one is opened', typeof fresh.targetId === 'string' && fresh.navigated === true && (await pagesNow()).some((t) => t.targetId === fresh.targetId))
    await closeAndWait(fresh.targetId)
    await cdp.send('Target.createTarget', { url: 'about:blank' }) // leave a page open for what follows
  }
} catch (e) {
  ok('the browser part ran without an error', false, String(e && e.stack ? e.stack : e))
} finally {
  fx.close()
  await sup.stop().catch(() => {})
  rmSync(dir, { recursive: true, force: true })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
