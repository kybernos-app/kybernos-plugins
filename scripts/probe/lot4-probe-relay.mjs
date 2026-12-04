// Lot 4 probe: Chrome held through a pipe by Hands, Browser Use attached through a token-guarded relay with a deny-list.
import { startFixtures, launchChrome, tmpDir, rmDir, sleep, CHROME_STABLE } from './lot4-lib.mjs'
import { openPage, secureFill } from './lot4-fill.mjs'
import { startRelay } from './lot4-relay.mjs'
import { mcpSpawn } from './lot4-mcp.mjs'
import { wsTransport } from './lot4-lib.mjs'

const exe = process.env.KB_PROBE_CHROME || CHROME_STABLE
const cli = (process.env.KB_PROBE_NODE_MODULES || (process.env.DSH_HOME + '/profiles/web/node_modules')) + '/@playwright/mcp/cli.js'
const rec = (id, pass, detail = {}) => console.log(JSON.stringify({ id, pass, ...detail }))
const SECRET = 'S3cr3t-' + Math.random().toString(36).slice(2, 8)
const fx = await startFixtures(); const dir = tmpDir('relay')
const H = await launchChrome({ exe, dir, headless: true, pipe: true })
let relay
try {
  const pg = await openPage(H.cdp, fx.a + '/login')
  const r = await secureFill(pg, { boundOrigin: fx.a, fields: [{ selector: '#user', value: 'demo' }, { selector: '#pw', value: SECRET }], mode: 'insert', pause: true })
  relay = await startRelay(H.cdp); relay.exclude(pg.sessionId)
  // no token → refused; wrong path → refused
  const noTok = await new Promise((ok) => { const w = new WebSocket(`ws://127.0.0.1:${relay.port}/`); w.onopen = () => ok('connected'); w.onerror = () => ok('refused'); setTimeout(() => ok('timeout'), 3000) })
  const m = mcpSpawn(cli, ['--browser', 'chromium', '--cdp-endpoint', relay.url]); await m.init()
  await m.call('browser_navigate', { url: fx.a + '/account' })
  const snap = await m.call('browser_snapshot')
  const cookies = await m.call('browser_run_code_unsafe', { code: 'async (page) => JSON.stringify(await page.context().cookies())' }).catch((e) => 'ERR ' + e.message)
  const click = await m.call('browser_navigate', { url: fx.a + '/login' }); const s2 = await m.call('browser_snapshot')
  rec('R1_browser_use_through_relay', r.ok && snap.includes('Signed in as demo') && s2.includes('Sign in'), { note: 'Playwright MCP attached to ws://127.0.0.1:<port>/<token> (relay in front of a pipe-held Chrome): navigates, snapshots, is signed in', signedIn: snap.includes('Signed in as demo'), tokenlessConnect: noTok })
  rec('R2_cookie_read_blocked_by_relay', !/S1/.test(cookies), { note: 'the same browser_run_code_unsafe call that returned the cookies on a direct attach is refused by the deny-list', deniedMethods: [...new Set(relay.state.denied)], modelGot: cookies.replace(/\s+/g, ' ').slice(0, 220) })
  // hold: Hands' private step runs while the model's calls queue
  relay.hold(); const t0 = Date.now(); const p = m.call('browser_snapshot', {}, 15000); await sleep(1200); const queued = !(await Promise.race([p.then(() => true), sleep(100).then(() => false)])); relay.release(); await p
  rec('R3_model_traffic_can_be_held_during_a_private_step', queued, { note: 'while held, a model call does not reach Chrome; it completes after release', queuedWhileHeld: queued, ms: Date.now() - t0 })
  // the cookie also travels in the request headers the model can ask for
  await m.call('browser_navigate', { url: fx.a + '/account' })
  const list = await m.call('browser_network_requests', {})
  const lines = list.split('\n').filter((l) => /^\s*\d+\.|^- \[|GET|POST/.test(l)); const idx = lines.findIndex((l) => /\/account/.test(l))
  let hdr = ''
  for (const part of ['request-headers']) { hdr = await m.call('browser_network_request', { index: Math.max(idx + 1, 1), part }).catch((e) => 'ERR ' + e.message); if (!/isError|ERR/.test(hdr)) break }
  rec('R4_cookie_in_request_headers_tool', !/sid=S1/.test(hdr), { cookieHeaderShown: /cookie:/i.test(hdr), listExcerpt: list.replace(/\s+/g,' ').slice(0,200), note: 'browser_network_request returns request headers: does it carry the Cookie header?', headerNames: [...hdr.matchAll(/^([a-z-]+):/gim)].map((x) => x[1].toLowerCase()) })
  m.close()
} catch (e) { console.log(JSON.stringify({ fatal: e.message, stack: String(e.stack).split('\n').slice(0, 5) })) }
relay && relay.close(); await H.kill(); fx.close(); rmDir(dir); process.exit(0)
