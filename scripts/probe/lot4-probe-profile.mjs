// Lot 4 probe, Browser Use and the shared dedicated profile. One JSON line per test.
//   node scripts/probe/lot4-probe-profile.mjs     (source scripts/sandbox/env.sh first: the engine's profile holds @playwright/mcp)
import { execSync } from 'node:child_process'
import { startFixtures, launchChrome, tmpDir, rmDir, sleep, CHROME_STABLE, wsTransport, Cdp } from './lot4-lib.mjs'
import { openPage, goto, secureFill, mainEval } from './lot4-fill.mjs'
import { mcpSpawn, refOf } from './lot4-mcp.mjs'
import { join } from 'node:path'

const exe = process.env.KB_PROBE_CHROME || CHROME_STABLE
const nm = process.env.KB_PROBE_NODE_MODULES || (process.env.DSH_HOME + '/profiles/web/node_modules')
const cli = nm + '/@playwright/mcp/cli.js'
const rec = (id, pass, detail = {}) => console.log(JSON.stringify({ id, pass, ...detail }))
const SECRET = 'S3cr3t-' + Math.random().toString(36).slice(2, 8)
const fx = await startFixtures()
const cleanups = []
const lsofListen = (pid) => { try { return execSync(`lsof -nP -a -p ${pid} -iTCP -sTCP:LISTEN 2>/dev/null || true`).toString().trim().split('\n').slice(1).map((l) => l.split(/\s+/).slice(8).join(' ')) } catch { return [] } }
const kids = (pid) => { try { return execSync(`pgrep -P ${pid} || true`).toString().trim().split('\n').filter(Boolean) } catch { return [] } }
const cookieNames = async (cdp) => (await cdp.send('Storage.getCookies')).cookies.filter((c) => c.domain.includes('127.0.0.1')).map((c) => c.name + (c.expires > 0 ? '(persistent)' : '(session)') + (c.httpOnly ? '(httpOnly)' : ''))

try {
  // ── P1  Browser Use as DSH launches it today: `--isolated` (in-memory profile). Same arguments as the driver's apply() ──
  {
    const home = process.env.DSH_HOME
    const m = mcpSpawn(cli, ['--browser', 'chromium', '--isolated', '--headless', '--executable-path', exe], { PLAYWRIGHT_MCP_X: '' })
    const init = await m.init(); const tools = await m.tools()
    let ok = false; let seen = ''; let signed2 = null
    try {
      await m.call('browser_navigate', { url: fx.a + '/login' })
      const snap = await m.call('browser_snapshot')
      const u = refOf(snap, /textbox/i); const p = refOf(snap, /textbox.*|password/i)
      const refs = snap.split('\n').filter((l) => /textbox/.test(l)).map((l) => l.match(/\[ref=([^\]]+)\]/)?.[1])
      await m.call('browser_type', { element: 'user', target: refs[0], text: 'demo' })
      await m.call('browser_type', { element: 'password', target: refs[1], text: SECRET })
      const afterType = await m.call('browser_snapshot')
      seen = afterType.split('\n').filter((l) => /textbox/.test(l)).join(' | ')
      await m.call('browser_click', { element: 'Sign in', target: refOf(afterType, /button.*Sign in/) })
      ok = (await m.call('browser_snapshot')).includes('Signed in as demo')
    } catch (e) { seen = 'error: ' + e.message }
    const chromeArgs = (() => { try { return execSync(`ps -ax -o command | grep -- "--remote-debugging-pipe" | grep -v grep | head -1`).toString() } catch { return '' } })()
    const udd = (chromeArgs.match(/--user-data-dir=(\S+)/) || [])[1] || null
    m.close(); await sleep(800)
    const m2 = mcpSpawn(cli, ['--browser', 'chromium', '--isolated', '--headless', '--executable-path', exe]); await m2.init()
    await m2.call('browser_navigate', { url: fx.a + '/account' }); signed2 = (await m2.call('browser_snapshot')).includes('Signed in')
    m2.close(); await sleep(500)
    rec('P1_browser_use_launch_mode', ok && signed2 === false, {
      note: 'the model-facing tools open a page, fill a form and click on the fixture; the browser keeps NOTHING between runs (--isolated)',
      mcpServer: init.serverInfo, toolCount: tools.length, toolNames: tools.map((t) => t.name),
      loggedInInFirstRun: ok, signedInAfterRestart: signed2, userDataDirOfChrome: udd && udd.replace(/[^/]*$/, '<random>'),
      browserUseProfileDirCreated: (() => { try { execSync(`test -e "${home}/kybernos/browser-profile"`); return true } catch { return false } })(),
      modelSawPasswordInSnapshotAfterTyping: seen.includes(SECRET)
    })
  }

  // ── P2  Hands launches the dedicated Chrome, logs in privately; Browser Use ATTACHES to it and is signed in ──
  const dir = tmpDir('prof'); cleanups.push(() => rmDir(dir))
  let H = await launchChrome({ exe, dir, headless: true })
  {
    const pg = await openPage(H.cdp, fx.a + '/login')
    const n0 = (await (await fetch(fx.a + '/count')).json()).postsA.length
    const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#user', value: 'demo' }, { selector: '#pw', value: SECRET }], mode: 'insert', pause: true })
    const m = mcpSpawn(cli, ['--browser', 'chromium', '--cdp-endpoint', H.http]); await m.init()
    await m.call('browser_navigate', { url: fx.a + '/account' })
    const snap = await m.call('browser_snapshot')
    const cookieJs = await m.call('browser_evaluate', { function: '() => document.cookie' })
    const tools = (await m.tools()).map((t) => t.name)
    const runCode = await m.call('browser_run_code_unsafe', { code: 'async (page) => JSON.stringify((await page.context().cookies()).map(c => c.name + "=" + c.value + (c.httpOnly ? " httpOnly" : "")))' })
    const snapAll = snap + cookieJs
    rec('P2_login_by_hands_visible_to_browser_use', r.ok && snap.includes('Signed in as demo') && !snapAll.includes(SECRET), {
      note: 'login done by a plain Node process over CDP; the MCP server attached to the same Chrome with --cdp-endpoint is signed in; the page was reached without the secret',
      handsResult: r, browserUseSawSignedIn: snap.includes('Signed in as demo'), documentCookieFromModelEval: cookieJs.replace(/\s+/g, ' ').slice(0, 80),
      cookieToolsInDefaultToolSet: tools.filter((t) => /cookie|storage/i.test(t)), secretInAnyModelOutput: snapAll.includes(SECRET)
    })
    rec('P2b_model_tool_reads_session_cookie', false, { note: 'EXPOSURE: browser_run_code_unsafe (in the default 24 tools) returns the cookies of the attached profile, HttpOnly ones with their values', modelGotSessionCookieValue: /sid=S1/.test(runCode), excerpt: runCode.replace(/\s+/g, ' ').slice(0, 260) })
    m.close()
  }
  // ── P3  profile lock: a second Chrome on the same user data dir ──
  {
    const t0 = Date.now()
    const H2 = await launchChrome({ exe, dir, headless: true })
    const out = await Promise.race([H2.exited.then((x) => ({ exited: x })), sleep(6000).then(() => ({ exited: null }))])
    rec('P3_second_chrome_same_profile', H2.failed === true && out.exited !== null, {
      note: 'a second Chrome on a locked user data dir hands over to the first one and exits; it never serves a debugging port of its own',
      secondExit: out.exited, secondGotOwnDebugPort: H2.failed !== true, ms: Date.now() - t0, stderrHint: H2.getErr().replace(/\s+/g, ' ').slice(0, 160)
    })
    await H2.kill()
  }
  // ── P4  who can reach the debugging port? ──
  {
    const info = await (await fetch(H.http + '/json/version')).json()
    const t = await wsTransport(info.webSocketDebuggerUrl); const other = new Cdp(t)
    const cookies = (await other.send('Storage.getCookies')).cookies.filter((c) => c.domain.includes('127.0.0.1'))
    t.close()
    rec('P4a_open_port_is_a_vault_exposure', false, {
      note: 'EXPOSURE: with --remote-debugging-port any local process (the model\'s shell included) connects with no token and reads every cookie, HttpOnly ones too',
      listening: lsofListen(H.child.pid).concat(kids(H.child.pid).flatMap(lsofListen)), cookiesReadByUnrelatedProcess: cookies.map((c) => c.name + (c.httpOnly ? '(httpOnly)' : ''))
    })
  }
  {
    const d2 = tmpDir('pipe'); cleanups.push(() => rmDir(d2))
    const P = await launchChrome({ exe, dir: d2, headless: true, pipe: true })
    await sleep(1500)
    const ports = lsofListen(P.child.pid).concat(kids(P.child.pid).flatMap(lsofListen))
    const v = await P.cdp.send('Browser.getVersion')
    rec('P4b_pipe_mode_has_no_port', ports.length === 0 && /Chrome/.test(v.product), { note: '--remote-debugging-pipe: no TCP port exists; only the parent that holds the two pipes can talk to this Chrome', listeningSockets: ports, product: v.product })
    await P.kill()
  }
  // ── P5  restart: what survives a Chrome restart on the same dedicated profile (headless then headed) ──
  {
    const before = await cookieNames(H.cdp)
    await H.cdp.send('Browser.close').catch(() => {}); await Promise.race([H.exited, sleep(5000)])
    const H3 = await launchChrome({ exe, dir, headless: true })
    const after = await cookieNames(H3.cdp)
    const pg = await openPage(H3.cdp, fx.a + '/account'); const who = await mainEval(pg, 'document.getElementById("who").textContent')
    await H3.cdp.send('Browser.close').catch(() => {}); await Promise.race([H3.exited, sleep(5000)])
    const H4 = await launchChrome({ exe, dir, headless: false })
    const afterHeaded = H4.failed ? ['launch failed'] : await cookieNames(H4.cdp)
    const pg4 = H4.failed ? null : await openPage(H4.cdp, fx.a + '/account'); const who4 = pg4 ? await mainEval(pg4, 'document.getElementById("who").textContent') : null
    rec('P5_login_survives_restart_and_headed_headless_switch', who === 'Signed in as demo' && who4 === 'Signed in as demo', {
      note: 'a persistent cookie (Max-Age) survives; a session cookie (no expiry) does not: the owner must be told that some sites sign out when the dedicated browser restarts',
      cookiesBeforeRestart: before, cookiesAfterHeadlessRestart: after, cookiesAfterHeadedRestart: afterHeaded, accountPageHeadless: who, accountPageHeaded: who4
    })
    if (!H4.failed) { await H4.cdp.send('Browser.close').catch(() => {}); await Promise.race([H4.exited, sleep(5000)]) }
  }
  // ── P6  the owner's own Chrome is open (stand-in: a second instance on ANOTHER user data dir, headed) ──
  {
    const dO = tmpDir('owner'); const dD = tmpDir('dedic'); cleanups.push(() => rmDir(dO), () => rmDir(dD))
    const O = await launchChrome({ exe, dir: dO, headless: false })
    const D = await launchChrome({ exe, dir: dD, headless: true })
    const vo = O.failed ? null : (await O.cdp.send('Browser.getVersion')).product; const vd = D.failed ? null : (await D.cdp.send('Browser.getVersion')).product
    rec('P6_owner_chrome_open_at_the_same_time', !!vo && !!vd && O.child.pid !== D.child.pid, { note: 'two Chrome processes on two user data dirs run side by side; the dedicated one is not the owner\'s', ownerStandIn: vo, dedicated: vd, samePid: O.child.pid === D.child.pid })
    await O.cdp.send('Browser.close').catch(() => {}); await D.cdp.send('Browser.close').catch(() => {}); await sleep(1500)
  }
} catch (e) { console.log(JSON.stringify({ fatal: e.message, stack: String(e.stack).split('\n').slice(0, 5) })) }
try { execSync('pkill -f "kb-probe-" || true') } catch {}
fx.close(); for (const c of cleanups) c()
process.exit(0)
