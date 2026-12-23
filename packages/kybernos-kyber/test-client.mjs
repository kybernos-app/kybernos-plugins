// The browser half: contract (plugin object, slots, strings in both languages, tokens not colours) and the pure model behind
// the two cards. Runs without DSH and without a browser: client.js is evaluated against a stub loader.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

let fail = 0
const ok = (name, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')

let captured = null
globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, __KB_LANG_RESOLVE__: () => 'fr' }
globalThis.document = { documentElement: { lang: 'fr' }, visibilityState: 'visible', getElementById: () => null, head: { appendChild () {} }, createElement: () => ({ setAttribute () {}, remove () {} }) }
const React = { Fragment: 'fragment', createElement: (type, props, ...kids) => ({ type, props, kids }), useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useRef: (v) => ({ current: v }), useEffect: () => {} }
// eslint-disable-next-line no-new-func
new Function(src)()
ok('registers one module with the loader', captured !== null && captured.id === '@local/kybernos-kyber')
const plugin = captured.factory((n) => (n === 'react' ? React : undefined))
ok('factory returns a plugin object with apply and the two services', plugin !== undefined && typeof plugin.apply === 'function' && plugin.inject.includes('slots') && plugin.inject.includes('sidebarRightTabs'))
const T = plugin.__test

// ── slots and tab type ───────────────────────────────────────────────
{
  const regs = []
  const types = []
  const ctx = {
    effect: (fn) => fn(),
    get: (n) => (n === 'sidebarRightTabs' ? { register: (d) => { types.push(d); return () => {} } } : undefined),
    slots: { inject: (n, fn) => fn(), register: (meta, comp) => { regs.push({ meta, comp }) } },
  }
  plugin.apply(ctx)
  const pane = regs.find((r) => r.meta.name === 'sidebar.right.pane.tab')
  ok('the tab body is registered under the tab type id', pane !== undefined && pane.meta.key === T.TYPE_ID)
  ok('one tab type, hidden from Start pane guide shortcuts', types.length === 1 && types[0].id === T.TYPE_ID && types[0].kind === T.KIND && types[0].guide.length === 0)
  ok('the tab title is Kaby', types[0].title() === 'Kaby')
  ok('the pane never throws before anything was read', (() => { try { return pane.comp() !== undefined } catch (e) { return false } })())
  ok('apply tolerates a missing registry', (() => {
    try { plugin.apply({ effect: (fn) => fn(), get () { throw new Error('absent') }, slots: { inject: (n, fn) => fn(), register () {} } }); return true } catch (e) { return false }
  })())
}

// ── the phone's Kaby app: only a frame of /__kb/kaby/ opens Kaby's chat ──────────────────────────────
{
  const realParent = globalThis.window.parent
  ok('outside any frame it is not the Kaby app', T.inKabyApp() === false)
  globalThis.window.parent = { location: { pathname: T.KABY_APP_PATH } }
  ok('a frame of /__kb/kaby/ is the Kaby app', T.inKabyApp() === true)
  globalThis.window.parent = { location: { pathname: '/__kb/' } }
  ok('a frame of the remote page is not', T.inKabyApp() === false)
  globalThis.window.parent = { get location () { throw new Error('cross-origin') } }
  ok('a frame that may not be read is not (and does not throw)', T.inKabyApp() === false)
  globalThis.window.parent = globalThis.window
  ok('a page that is its own parent is not', T.inKabyApp() === false)
  if (realParent === undefined) delete globalThis.window.parent; else globalThis.window.parent = realParent
  // Kaby mode: the phone app's switch is the user agent (kybernos-mobile/kaby-mode.mjs); then Kaby's chat opens wherever DSH runs
  const realNav = globalThis.window.navigator
  const withUa = (ua) => { globalThis.window.navigator = { userAgent: ua } }
  withUa('Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) Mobile/15E148 KybernosHost/0.1.0 (ios) KabyMode/1')
  ok('the phone app\'s Kaby mode (iOS) opens Kaby\'s chat, with no frame at all', T.inKabyMode() === true && T.inKabyApp() === true)
  withUa('Mozilla/5.0 (Linux; Android 16) KybernosHost/1.2.3-beta.4 (android) KabyMode/7')
  ok('on Android, with a higher contract version, it is the same switch', T.inKabyMode() === true)
  ok('the full app (no token), a browser, KabyMode/0 (off) and a made-up platform are not Kaby mode', ['Mozilla/5.0 (iPhone) KybernosHost/0.1.0 (ios)', 'Mozilla/5.0 (Macintosh) Safari/605 KabyMode/1', 'KybernosHost/0.1.0 (windows) KabyMode/1', 'KybernosHost/0.1.0 (ios) KabyMode/', 'KybernosHost/0.1.0 (ios) KabyMode/x', 'KybernosHost/0.1.0 (ios) KabyMode/0', ''].every((ua) => { withUa(ua); return T.inKabyMode() === false && T.inKabyApp() === false }))
  globalThis.window.navigator = { get userAgent () { throw new Error('no agent') } }
  ok('a page that cannot read its user agent is not Kaby mode (and does not throw)', T.inKabyMode() === false)
  if (realNav === undefined) delete globalThis.window.navigator; else globalThis.window.navigator = realNav
  ok('the bridge is one effect of apply, and opens the chat with the sidebar row\'s own call', /ctx\.effect\(\(\) => openKabyApp\(\)/.test(src) && /if \(!\(await openChat\(\)\)\)/.test(src))
  ok('the bridge waits for the shell, then lets DSH\'s restoration go first', /shellReady\(\)/.test(src) && /await pause\(600\)/.test(src))
}

// ── strings: both languages, same placeholders ───────────────────────────────
{
  const keys = Object.keys(T.S)
  const holes = (t) => (t.match(/\{\w+\}/g) || []).sort().join()
  const bad = keys.filter((k) => !Array.isArray(T.S[k]) || T.S[k].length !== 2 || T.S[k][0].trim() === '' || T.S[k][1].trim() === '' || holes(T.S[k][0]) !== holes(T.S[k][1]))
  ok('every string has a French and an English side with the same holes', keys.length > 15 && bad.length === 0, bad.join())
  ok('a hole is filled', T.L('linked', { name: 'Amina' }) === 'Connecté : Amina')
}

// ── no hard-coded theme colour outside a var() fallback ──────────────────────
{
  const stripped = T.CSS.replace(/var\([^)]*\)/g, '')
  ok('colours come from DSH tokens', !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(stripped), (stripped.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) || []).join())
}

// ── the model ────────────────────────────────────────────────────────────
const server = { ok: true, server: { api: 'https://server-dev-7831.up.railway.app/', web: 'https://dev.kybernos.app' } }
{
  const linked = T.derive({
    ok: true,
    connected: true,
    telegram: { configured: true, enabled: true, bot: 'kybernos_bot', linked: { display: 'Amina @alex', linked_at: '2026-10-14T20:34:35.000Z', paused: false, blocked: false } },
    home: { state: 'suspended', desired: 'suspended', mode: 'sleep', region: 'ams', last_active_at: '2026-10-14T22:50:00.000Z', version: 'p12', network: 'public' },
  }, server)
  ok('connected: the name, the date, the bot and the account page', linked.kind === 'ok' && linked.telegram.state === 'linked' && linked.telegram.name === 'Amina @alex' && linked.telegram.botUrl === 'https://t.me/kybernos_bot' && linked.accountUrl === 'https://server-dev-7831.up.railway.app/account', JSON.stringify(linked))
  ok('the home computer: state, image and network as the server said them', linked.home.state === 'suspended' && linked.home.version === 'p12' && linked.home.network === 'public')
}
{
  const none = T.derive({ ok: true, connected: true, telegram: { configured: true, enabled: true, bot: 'kybernos_bot', linked: null }, home: null }, server)
  ok('not connected yet: the bot is offered, no computer is said to exist', none.telegram.state === 'unlinked' && none.home === null)
  const off = T.derive({ ok: true, connected: true, telegram: { configured: false, enabled: false, bot: null, linked: null }, home: null }, server)
  ok('a door that is not set up says so and offers no bot', off.telegram.state === 'off' && off.telegram.botUrl === undefined)
  // the page must not draw a button for it: a link with no address is a dead button
  ok('the bot button is drawn only for an address', /typeof tg\.botUrl === 'string' && tg\.botUrl !== ''/.test(src))
  ok('signed out and unreadable are their own states', T.derive({ ok: true, connected: false }, server).kind === 'signedOut' && T.derive(null, server).kind === 'failed' && T.derive({ ok: false }, server).kind === 'failed')
}
{
  // What a hostile or odd answer cannot do: a bot name that is not a handle makes no link; an address that is not http(s) makes no account link.
  const odd = T.derive({ ok: true, connected: true, telegram: { configured: true, enabled: true, bot: 'x" onclick="y', linked: null }, home: null }, { ok: true, server: { api: 'javascript:alert(1)' } })
  ok('an odd bot name or address makes no link', odd.telegram.botUrl === '' && odd.accountUrl === '')
  ok('a network word that is not one is dropped', T.derive({ ok: true, connected: true, telegram: null, home: { state: 'running', network: '<b>' } }, server).home.network === '')
}


// ── Kaby: the plan, the setting, the pairing, the strip, the chat words ──────────────────────────
{
  const k = (home, tg) => T.derive({ ok: true, connected: true, telegram: Object.assign({ configured: true, enabled: true, bot: 'kybernos_bot', linked: null }, tg || {}), home }, server)
  ok('a server that does not know manual_control keeps the buttons', k({ state: 'suspended' }).home.manualControl === true)
  ok('manual_control false (the Free plan) is carried', k({ state: 'suspended', manual_control: false }).home.manualControl === false)
  ok('the paused reason is a word of ours, not the server\'s', k({ state: 'suspended', paused_reason: 'hours' }).home.paused === 'hours' && k({ state: 'suspended', paused_reason: 'DROP TABLE' }).home.paused === 'other' && k({ state: 'suspended' }).home.paused === '')
  ok('the computers of the account are listed, and the one linked to the assistant is the home', (() => { const v = T.derive({ ok: true, connected: true, telegram: null, computers: [{ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }, { id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running' }, { id: '../x', name: 'bad' }], home: { id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running' } }, server); return v.computers.length === 2 && v.home.id === 'bbbbbbbb-2222' && v.home.name === 'Atelier' })())
}
{
  const now = Date.parse('2026-10-15T10:00:00Z')
  const exp = '2026-10-15T10:04:00Z'
  const f = (p) => T.pairingFace(p, now)
  ok('no pairing yet', f(null).kind === 'none')
  ok('waiting: the seconds left, from the server\'s expiry', f({ id: 'x', state: 'waiting', expiresAt: exp }).kind === 'waiting' && f({ id: 'x', state: 'waiting', expiresAt: exp }).left === 240)
  ok('scanned: the sender is carried', f({ id: 'x', state: 'scanned', expiresAt: exp, sender: 'Amina (@alex)' }).sender === 'Amina (@alex)')
  ok('past its expiry it is expired, whatever the state said', f({ id: 'x', state: 'waiting', expiresAt: '2026-10-15T09:59:00Z' }).kind === 'expired' && f({ id: 'x', state: 'expired' }).kind === 'expired')
  ok('declined carries one of three reasons, anything else is « user »', f({ state: 'declined', reason: 'taken' }).reason === 'taken' && f({ state: 'declined', reason: 'botmade' }).reason === 'botmade' && f({ state: 'declined', reason: 'sql' }).reason === 'user')
  ok('done and an error are their own faces', f({ state: 'done' }).kind === 'done' && f({ error: 'rate_limited' }).code === 'rate_limited')
  ok('the clock reads m:ss', T.clock(0) === '0:00' && T.clock(65) === '1:05' && T.clock(299.9) === '4:59')
  // Measured on dev, 2026-10-20: two real phone rounds, the code stayed « waiting » and no Start ever reached the server. On a bot the person already used, the link only opens the
  // chat and the Start (or Restart) must be pressed, so a code that has waited a while with nothing says what to do instead of just counting down.
  const stuck = (p) => f(Object.assign({ id: 'x', state: 'waiting', expiresAt: exp }, p)).stuck
  // The page renews a lapsed code by itself within a poll (2 s): in between it must not flash « this code has expired » with a button; once it cannot renew any more, it says so.
  const lapsed = { id: 'x', state: 'waiting', expiresAt: '2026-10-15T09:59:00Z' }
  ok('a lapsed code that the page is about to renew still reads as waiting (0:00), not as expired', T.pairingFace(lapsed, now, true).kind === 'waiting' && T.pairingFace(lapsed, now, true).left === 0 && T.pairingFace(lapsed, now, false).kind === 'expired' && T.pairingFace(lapsed, now).kind === 'expired')
  ok('a scanned code that ran out is expired, renewable or not (it is never replaced under the person\'s hand)', T.pairingFace(Object.assign({}, lapsed, { state: 'scanned' }), now, true).kind === 'expired')
  ok('a code that a poll already marked expired shows as expired once there is no renewal left', T.pairingFace({ id: 'x', state: 'expired' }, now, false).kind === 'expired')
  ok('a code that has waited 20 s with no Start is stuck; younger, scanned, or of unknown age it is not', stuck({ startedAt: now - 25000 }) === true && stuck({ startedAt: now - 10000 }) === false && stuck({ startedAt: now - 25000, state: 'scanned' }) === false && stuck({}) === false)
}
{
  ok('WhatsApp and WeChat have a mark', typeof T.BRAND.whatsapp === 'function' && typeof T.BRAND.wechat === 'function' && typeof T.BRAND.telegram === 'function')
  ok('the assistant has one name, said through a token, in both languages, and no « Kyber » or « Kyby » is spelt out', T.NAME === 'Kaby' && T.L('title') === 'Kaby' && T.kt('{NAME}', '{NAME}') === '{NAME}' && !Object.values(T.S).some((p) => /\b(Kyber|Kyby|Kaby)\b/.test(p[0] + ' ' + p[1])) && /\{NAME\}/.test(JSON.stringify(T.S)))
  ok('the channels that are not there yet say « soon » in both languages', T.L('soon') === 'Bientôt' && T.kt('Bientôt', 'Soon') === 'Bientôt')
  ok('the apps that are not there yet are one « Soon » line of « New connection » (iMessage adds that it is for Macs), with nothing to press', /className: 'kbky-lcsoon' \}, L\('soon'\), h\('span', \{ 'data-kb': 'kybernos-kyber-lc-add-wechat' \}, BRAND\.wechat\(16\), 'WeChat'\), h\('span', \{ 'data-kb': 'kybernos-kyber-lc-add-imessage' \}, BRAND\.imessage\(16\), 'iMessage \(' \+ L\('imMac'\)/.test(src))
}

{
}

{
  // Kaby's chat is a native DSH conversation: the page owns no transcript and no composer, only the way in and the strip above it.
  ok('the page holds no chat of its own: no draft box, no send, no transcript', !/kybernos-kyber-draft|kybernos-kyber-send|kbky-msgs|kybernos-kyber\/kyby\/send|\/kybernos-cloud\/kyby['"]/.test(src.replace(/kyby\/native/g, '')))
  ok('the way in is the host\'s pointer and DSH\'s own sessions service', /\/kybernos-cloud\/kyby\/native/.test(src) && /uiSvc\.openSession\(sid\)/.test(src) && /wsSvc\.create\(\{ path: state\.kybyCwd \}\)/.test(src) && /sessionsSvc\.create\(workspaceId !== null \? \{ workspaceId \}/.test(src))
  ok('what is registered above a composer only keeps the Settings dot true: it draws nothing', /SLOT_DOCK = 'conversation\.input\.dock'/.test(src) && /'kybernos-kyby-watch'/.test(src) && !/'kybernos-kyber-dock'/.test(src))
  ok('the diagnostics hook can open the chat', /openChat \(\) \{ return openChat\(\) \}/.test(src))
  ok('the words for the way in exist in both languages', T.S.openChat !== undefined && T.S.openChatHint !== undefined && T.S.openChatFail !== undefined)
}

{
  // A sheet that was lost once (a cleanup of the debug code took the effect with it) and a re-applied plugin must both keep the page styled.
  ok('the plugin injects its sheet, replacing an older one, and removes only its own', /ctx\.effect\(\(\) => \{\s*const old = document\.getElementById\(STYLE_ID\)\s*if \(old\) old\.remove\(\)/.test(src))
  const made = []
  const doc = globalThis.document
  const store = new Map()
  globalThis.document = Object.assign({}, doc, {
    getElementById: (id) => store.get(id) || null,
    createElement: () => { const el = { setAttribute () {}, remove () { if (store.get(el.id) === el) store.delete(el.id); el.gone = true } }; made.push(el); return el },
    head: { appendChild: (el) => { store.set(el.id, el) } },
  })
  const ctx = { effect: (fn) => fn(), get: () => undefined, slots: { inject: (n, fn) => fn(), register () {} } }
  const first = plugin.apply(ctx)
  const second = plugin.apply(ctx)
  ok('applied twice, one sheet is in the page and it is the second', store.get('kybernos-kyber-styles') === made[1] && made[0].gone === true)
  globalThis.document = doc
}

{
  // Calm: what there is to DO, not everything there is.
  ok('Kaby\'s chat is made in a workspace of its own, already chosen, and a chat made without one is made again', /ws\.items\.some\(\(i\) => i !== null && Array\.isArray\(i\.sessionIds\) && i\.sessionIds\.includes\(sid\)\)/.test(src))
  ok('there is no strip (2026-11-27): no strip view, no dock, no strip style; the code panel lives under Telegram\'s row on Settings › Kybernos Connect, with the computer below', !/const Strip|KybyDock|kbky-strip|kbky-dock|kbky-pop\b|openKabySettings/.test(src) && /id: 'kybernos-kyber', order: 46, label: \(\) => L\('connectPage'\)/.test(src) && /h\(ComputerBlock, \{ view \}\)/.test(src))
  ok('the server the host names is kept, with whether another can be switched to', (() => { const v = T.derive({ ok: true, connected: true, telegram: null, home: null, server: { name: 'Kybernos (local)', host: 'localhost:8791', can_switch: true } }, server); return v.server.name === 'Kybernos (local)' && v.server.host === 'localhost:8791' && v.server.canSwitch === true })())
  ok('an odd or missing server is dropped, and then there is nothing to switch to', (() => { const a = T.derive({ ok: true, connected: true, telegram: null, home: null, server: { name: '<b>x</b>'.repeat(40), host: 7, can_switch: 'yes' } }, server); const b = T.derive({ ok: true, connected: true, telegram: null, home: null }, server); return a.server.canSwitch === false && a.server.name.length <= 60 && a.server.host === '' && b.server.canSwitch === false && b.server.name === '' })())
  ok('the diagnostics hook tells whether a chat is Kaby\'s (the new-chat cards stay out of it)', /isKybySession \(sid\)/.test(src))
}

{
  ok('a computer that does not exist yet is « made at your first request that needs one », not a missing thing', T.L('noHome').startsWith('Créé') && T.S.onRequest !== undefined)
  ok('the computer is always one group of radio rows (this computer and the cloud ones), and a cloud choice is sent to the host', /'data-kb': 'kybernos-kyber-pick'/.test(src) && /\/kybernos-cloud\/kyby\/computer/.test(src) && /whereOf\(state\.where, v\)/.test(src))
  ok('no setting of where a message runs is left in the page', !/telegram\/settings|home_target|homeTarget/.test(src))
}

// ═══ the views, rendered for real ═══════════════════════════════════════════════════════════════
// The factory's React is a stub that records elements; here function components are expanded (hooks stubbed) so that what a person
// would see and press is read from the real views: the tiles, the switch, the panel under them, the computer. fetch and timers are
// recorded, so what a press SENDS is asserted too.
{
  const expand = (n) => {
    if (n === null || n === undefined || n === false || n === true) return []
    if (Array.isArray(n)) return n.flatMap(expand)
    if (typeof n === 'string' || typeof n === 'number') return [String(n)]
    if (typeof n.type === 'function') return expand(n.type(Object.assign({}, n.props, { children: n.kids.length === 1 ? n.kids[0] : n.kids })))
    if (n.type === 'fragment') return n.kids.flatMap(expand)
    return [{ tag: n.type, props: n.props || {}, kids: n.kids.flatMap(expand) }]
  }
  const walk = (n, out = []) => { if (typeof n === 'string') return out; out.push(n); n.kids.forEach((k) => walk(k, out)); return out }
  const textOf = (n) => (typeof n === 'string' ? n : n.kids.map(textOf).join(' ')).replace(/\s+/g, ' ').trim()
  const ui = (component, props) => expand(component(props || {}))
  // Kybernos Connect shows one connection in its side panel: the account's Telegram or WhatsApp door, as if its row had just been pressed.
  const colOn = (panel) => { T.state.lc.panel = panel; try { return ui(T.views.ChannelsColumn) } finally { T.state.lc.panel = '' } }
  const colTg = () => colOn('k-telegram')
  const colWa = () => colOn('k-whatsapp')
  const nodes = (tree) => tree.flatMap((n) => walk(n))
  const byKb = (tree, kb) => nodes(tree).filter((n) => n.props['data-kb'] === kb)
  const one = (tree, kb) => byKb(tree, kb)[0]
  const said = (tree) => tree.map(textOf).join(' ')

  const calls = []
  let answer = () => ({ ok: true })
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), method: (opts && opts.method) || 'GET', body: opts && opts.body ? JSON.parse(opts.body) : null })
    const r = answer(String(url))
    return { ok: r !== null, json: async () => r }
  }
  const timers = []
  const realTimeout = globalThis.setTimeout
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length }
  const stored = new Map()
  globalThis.window.localStorage = { getItem: (k) => (stored.has(k) ? stored.get(k) : null), setItem: (k, v) => { stored.set(k, String(v)) }, removeItem: (k) => { stored.delete(k) } }
  const opened = []
  globalThis.window.open = (u) => { opened.push(u) }
  const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)) }
  const press = async (tree, kb, arg) => { const n = one(tree, kb); if (n === undefined) throw new Error('no ' + kb); await n.props.onClick(arg); await flush() }

  const reset = () => {
    Object.assign(T.state, { view: null, pairing: null, starting: false, confirmDisc: false, showCode: false, copied: false, busy: '', computerError: '', remote: null, kybySid: null, where: null })
    Object.assign(T.state.wa, { pairing: null, starting: false, confirmDisc: false, showCode: false, copied: false })
    calls.length = 0; timers.length = 0; stored.clear(); opened.length = 0; answer = () => ({ ok: true })
    T.listeners.clear()
  }
  const set = (o) => {
    T.state.view = T.derive({ ok: true, connected: true,
      telegram: Object.assign({ configured: true, enabled: true, bot: 'kybernos_bot', linked: null }, o.tg || {}), whatsapp: o.wa,
      home: o.home === undefined ? null : o.home, computers: o.computers || [] }, o.srv || server)
  }
  const setK = (telegram, extra) => {
    T.state.view = T.derive(Object.assign({ ok: true, connected: true, telegram, home: null, computers: [] }, extra || {}), server)
  }
  const LINKED = { linked: { display: 'Amina (@alex)', linked_at: '2026-10-14T20:34:35.000Z', paused: false, blocked: false } }
  const soonFromNow = (s) => new Date(Date.now() + s * 1000).toISOString()
  const WAITING = () => ({ id: '0f3b1b72-1111-4222-8333-444455556666', link: 'https://t.me/kybernos_bot?start=pair_abc', bot: 'kybernos_bot', qr: { size: 21, modules: Array.from({ length: 21 }, (_, y) => '10101010101010101010' + String(y % 2)) }, expiresAt: soonFromNow(240), state: 'waiting', reason: null, sender: '', error: '' })

  // ── the phone link's status: on the phone app's own engine the route is absent (404): asked once, not at every reload ──
  {
    reset()
    const realFetch = globalThis.fetch
    let remoteCalls = 0
    globalThis.fetch = async (url, opts) => {
      if (String(url).endsWith('/kybernos-mobile/remote/status')) { remoteCalls += 1; return { ok: false, status: 404, json: async () => { throw new SyntaxError('Unexpected token <') } } }
      return realFetch(url, opts)
    }
    await T.actions.load(); await T.actions.load(); await T.actions.load()
    ok('a 404 on the phone link\'s status is asked ONCE: the page reloads three times and the route is not asked again', remoteCalls === 1, remoteCalls)
    ok('...and the page then says nothing of the phone link', T.state.remote === null)
    // inside the phone app the route is cut on purpose: it is not asked at all (a fresh page)
    {
      const had = globalThis.window.navigator
      globalThis.window.navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36 KybernosHost/0.1.0 (android) KybernosCaps/where,account' }
      remoteCalls = 0
      const fresh = captured.factory((n) => (n === 'react' ? React : undefined)).__test
      await fresh.actions.load(); await fresh.actions.load()
      ok('inside the phone app the status of the phone link is not asked at all, whatever the number of reloads', remoteCalls === 0, remoteCalls)
      remoteCalls = 0
      globalThis.window.navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36' }
      const browser = captured.factory((n) => (n === 'react' ? React : undefined)).__test
      await browser.actions.load(); await browser.actions.load()
      ok('in a browser on a phone (no app marker) it is still asked, once', remoteCalls === 1, remoteCalls)
      if (had === undefined) delete globalThis.window.navigator; else globalThis.window.navigator = had
    }
    globalThis.fetch = realFetch
    reset()
  }

  // ── no strip: nothing above the composer; the states are said by the Kaby page's list, each line with one button to the page that sets it up ──
  const pageOpens = []
  globalThis.window.__KB_SETTINGS_PAGE__ = (names) => { pageOpens.push(names.join()) }
  const REMOTE_READY = { ok: true, available: true, enabled: true, configured: true, devices: [] }
  reset(); set({ home: { id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true } }); T.state.remote = REMOTE_READY
  {
    ok('there is no strip view, and what is registered above the composer draws nothing at all', T.views.Strip === undefined && T.views.KybyDock === undefined && ui(T.views.KybyWatch).length === 0)
    const remote = () => one(ui(T.views.StatusList), 'kybernos-kyber-row-remote')
    const states = [
      [REMOTE_READY, 'ready', 'rmSubReady'],
      [{ ...REMOTE_READY, devices: [{ id: 'a' }] }, 'linked', 'rmSub1'],
      [{ ...REMOTE_READY, enabled: false }, 'off', 'rmSubOff'],
      [{ ...REMOTE_READY, configured: false }, 'none', 'rmSubNone'],
      [{ ...REMOTE_READY, entitled: false }, 'locked', 'rmSubLocked'],
      [{ ...REMOTE_READY, entitled: false, devices: [{ id: 'a' }] }, 'locked', 'rmSubLocked'],
      [{ ...REMOTE_READY, entitled: false, enabled: false }, 'off', 'rmSubOff'],
      [{ ...REMOTE_READY, entitled: false, configured: false }, 'none', 'rmSubNone'],
      [{ ...REMOTE_READY, entitled: false, connected: false }, 'ready', 'rmSubReady'],
      [{ ...REMOTE_READY, entitled: null }, 'ready', 'rmSubReady']
    ]
    const wrong = states.filter(([r, key, sub]) => { T.state.remote = r; const row = remote(); return !(row.props['data-state'] === key && textOf(row).includes(T.L(sub, { n: 1 }))) })
    ok('the remote line keeps its order of truth: off, then not offered, then not in the plan, then linked, then ready (L1-104)', wrong.length === 0, wrong.map(([r]) => r))
    T.state.remote = { ...REMOTE_READY, devices: [{ id: 'a' }, { id: 'b' }] }
    ok('two phones are counted', textOf(remote()).includes(T.L('rmSubN', { n: 2 })))
    for (const none of [null, { ok: false }, { ok: true, available: false }]) {
      T.state.remote = none
      ok('no phone link on this DSH (' + JSON.stringify(none) + '): the list says nothing of it, and still says the rest', byKb(ui(T.views.StatusList), 'kybernos-kyber-row-remote').length === 0 && byKb(ui(T.views.StatusList), 'kybernos-kyber-row-computer').length === 1)
    }
    T.state.remote = REMOTE_READY
  }
  {
    // the name and the face the person gave Kaby (kybernos-kaby-customisation, through window.__KB_KABY__) head the Kaby page
    const had = { face: globalThis.window.__KB_KABY_FACE__, doc: globalThis.document }
    if (globalThis.document === undefined) globalThis.document = {}
    globalThis.window.__KB_KABY_FACE__ = { svg: (doc, who) => ({ outerHTML: '<svg data-w="' + who.face + '"></svg>' }) }
    globalThis.window.__KB_KABY__ = { profile: () => ({ name: 'Léa', character: 'sprout', portrait: null }), open () {} }
    const hero = one(ui(T.views.Page), 'kybernos-kyber-page')
    ok('the Kaby page heads with the face and the name the person chose', byKb([hero], 'kybernos-kyber-face').some((n) => n.props['data-face'] === 'sprout') && nodes([hero]).some((n) => n.tag === 'b' && textOf(n) === 'Léa'))
    delete globalThis.window.__KB_KABY__
    globalThis.window.__KB_KABY_FACE__ = had.face
    if (had.doc === undefined) delete globalThis.document
    ok('the page re-reads the profile when the bundle says it changed (window event kb-kaby-profile), and stops listening when it goes', /addEventListener\('kb-kaby-profile', again\)/.test(src) && /removeEventListener\('kb-kaby-profile', again\)/.test(src))
  }
  {
    // the orange dot of Settings › Kybernos Connect: only while a linked messaging app is broken
    const had = globalThis.document
    const attrs = new Map()
    globalThis.document = { documentElement: { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k) } }
    const effects = []
    const realEffect = React.useEffect
    React.useEffect = (fn) => { effects.push(fn) }
    const dot = () => { effects.length = 0; ui(T.views.KybyWatch); effects.forEach((fn) => { try { fn() } catch (e) { /* the other effects of the store */ } }); return attrs.get('data-kb-kaby-broken') === '1' }
    reset(); set({ home: null }); const off = dot()
    reset(); set({ tg: LINKED, home: null }); const fine = dot()
    reset(); set({ tg: Object.assign({}, LINKED, { linked: Object.assign({}, LINKED.linked, { blocked: true }) }), home: null }); const blocked = dot()
    const blockedRow = one(colTg(), 'kybernos-kyber-tg-row')
    const again = one(colTg(), 'kybernos-kyber-tg-reconnect')
    const part = one(colTg(), 'kybernos-kyber-tg-disconnect')
    reset(); set({ home: null, wa: { configured: true, enabled: true, available: false, linked: { display: 'Amina', linked_at: '2026-10-20T10:00:00.000Z', paused: false } } }); const closed = dot()
    reset(); set({ home: null, wa: { configured: true, enabled: true, available: false, linked: null } }); const unlinked = dot()
    ok('the dot is on for a blocked Telegram and for a linked WhatsApp whose bridge is closed, and off otherwise', !off && !fine && blocked && closed && !unlinked, [off, fine, blocked, closed, unlinked])
    ok('a blocked Telegram offers « Reconnect » (the bot\'s own link) and keeps « Disconnect », and says why', again !== undefined && again.props.href === 'https://t.me/kybernos_bot' && part !== undefined && textOf(blockedRow).includes(T.L('discSub').split('{')[0].trim()), textOf(blockedRow))
    ok('the style puts the dot on the Kybernos Connect row only', /html\[data-kb-kaby-broken\] \[class\*="navList"\] \[data-kb-t="kybernos connect"\]::after/.test(src))
    React.useEffect = realEffect
    globalThis.document = had
    if (had === undefined) delete globalThis.document
  }

  // ── the list of the Kaby page and of the tab: the same three lines in words, each with one button to the page that sets it up ──
  reset(); set({ home: null }); T.state.remote = REMOTE_READY
  {
    const tile = ui(T.views.StatusList)
    const row = one(tile, 'kybernos-kyber-tg-row')
    ok('the list says where Telegram stands (not connected), the remote control (ready) and the computer, in this order', row !== undefined && textOf(row).includes('Telegram') && textOf(row).includes('Pas connecté') && /Actif, prêt à relier un téléphone · aucun téléphone relié/.test(textOf(one(tile, 'kybernos-kyber-row-remote'))) && /Ordinateur de Kaby/.test(textOf(one(tile, 'kybernos-kyber-row-computer'))) && nodes(tile).map((n) => n.props['data-kb']).filter((k) => /^kybernos-kyber-(row-remote|tg-row|row-computer)$/.test(k)).join() === 'kybernos-kyber-row-remote,kybernos-kyber-tg-row,kybernos-kyber-row-computer')
    ok('it has no switch, no code, no link to the bot: the list shows states, it does not act', byKb(tile, 'kybernos-kyber-tg-switch').length === 0 && byKb(tile, 'kybernos-kyber-telegram').length === 0 && byKb(tile, 'kybernos-kyber-bot').length === 0 && byKb(tile, 'kybernos-kyber-tg-switch-server').length === 0)
    const buttons = nodes(tile).filter((n) => n.tag === 'button' || n.tag === 'a')
    ok('one button per line: Régler… (remote), Connecter (Telegram is not connected yet), Régler… (computer)', buttons.map((b) => textOf(b)).join() === 'Régler…,Connecter,Régler…', buttons.map((b) => textOf(b)))
    pageOpens.length = 0
    await press(tile, 'kybernos-kyber-set-remote'); await press(tile, 'kybernos-kyber-set-telegram'); await press(tile, 'kybernos-kyber-set-computer')
    ok('each opens Kybernos Connect (the phone link is « Your devices » there since 2026-12-08), calling no server', pageOpens.join('|') === 'kybernos-kyber|kybernos-kyber|kybernos-kyber' && calls.length === 0, pageOpens)
    const was = globalThis.window.__KB_SETTINGS_PAGE__
    delete globalThis.window.__KB_SETTINGS_PAGE__
    const bare = ui(T.views.StatusList)
    ok('without the seam that opens a page there is no button (never a dead one), the states are still said', byKb(bare, 'kybernos-kyber-set-telegram').length === 0 && textOf(one(bare, 'kybernos-kyber-tg-row')).includes('Pas connecté'))
    globalThis.window.__KB_SETTINGS_PAGE__ = was
    set({ tg: LINKED, home: null })
    ok('connected: the row says who (Connecté : …) and the button is « Gérer »', textOf(one(ui(T.views.StatusList), 'kybernos-kyber-tg-row')).includes('Connecté : Amina (@alex)') && textOf(one(ui(T.views.StatusList), 'kybernos-kyber-set-telegram')) === 'Gérer')
    T.state.remote = { ...REMOTE_READY, entitled: false }
    {
      const locked = ui(T.views.StatusList)
      const line = one(locked, 'kybernos-kyber-row-remote')
      ok('a plan without the phone link: the list says « Non inclus dans ton offre » and nothing of « Actif » or « prêt », and the row is marked locked', textOf(line) === 'Contrôle à distance Non inclus dans ton offre Régler…' && !/Actif|prêt/.test(textOf(line)) && line.props['data-state'] === 'locked', textOf(line))
      ok('the tab, which is this list, says the same', textOf(one(ui(T.views.Pane), 'kybernos-kyber-row-remote')).includes('Non inclus dans ton offre'))
      globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
      const en = textOf(one(ui(T.views.StatusList), 'kybernos-kyber-row-remote'))
      globalThis.window.__KB_LANG_RESOLVE__ = () => 'fr'
      ok('in English: « Not included in your plan » (the words of the window)', en.includes('Not included in your plan') && !/On, ready|Actif/.test(en), en)
      ok('the list has no switch for it (it shows states, it does not act)', byKb(locked, 'kybernos-kyber-remote-switch').length === 0 && nodes(locked).filter((n) => n.props !== undefined && n.props.role === 'switch').length === 0)
    }
    T.state.remote = null
    ok('with no phone link on this DSH the list has no remote line', byKb(ui(T.views.StatusList), 'kybernos-kyber-row-remote').length === 0)
    ok('the tab is this list under the assistant\'s name, with the refresh button', (() => { const pane = ui(T.views.Pane); return byKb(pane, 'kybernos-kyber-status-list').length === 1 && byKb(pane, 'kybernos-kyber-refresh').length === 1 })())
  }

  // ── the body of Settings › Kybernos Connect: the same doors, told honestly ──
  reset(); set({ home: null })
  {
    const col = colTg()
    const rowOf = (id) => one(col, 'kybernos-kyber-' + id)
    ok('the body opens on the tag « always asks first » and says in two lines what the messaging apps do (Kaby answers, computer off or not) and never do (control the computer)',
      textOf(one(col, 'kybernos-kyber-column-tag')) === 'Demande toujours d’abord' && /Ce que ça fait/.test(textOf(one(col, 'kybernos-kyber-column-rights'))) && /même quand cet ordinateur est éteint/.test(textOf(one(col, 'kybernos-kyber-column-rights'))) && /Jamais/.test(textOf(one(col, 'kybernos-kyber-column-rights'))))
    ok('the page carries the title « Kybernos Connect » and the one sentence about it', (() => { const page = ui(T.views.ConnectPage); return textOf(one(page, 'kybernos-kyber-connect')).startsWith('Kybernos Connect') && byKb(page, 'kybernos-kyber-column').length === 1 })())
    ok('the account\'s doors are not in the list before they are linked (they are in « New connection »); the panel shows the one that was opened',
      byKb(col, 'kybernos-kyber-lc-item').length === 0 && one(col, 'kybernos-kyber-lc-empty') !== undefined && one(col, 'kybernos-kyber-lc-panel').props['data-panel'] === 'k-telegram' && byKb(col, 'kybernos-kyber-tg-row').length === 1 && byKb(col, 'kybernos-kyber-chan-whatsapp').length === 0)
    set({ tg: LINKED, home: null })
    { const items = byKb(ui(T.views.ChannelsColumn), 'kybernos-kyber-lc-item'); ok('once linked it is a row: its name, Kaby, « Connectée », and it answers with this computer off', items.length === 1 && items[0].props['data-id'] === 'k-telegram' && textOf(items[0]) === 'Bot Telegram de Kaby Répond même quand cet ordinateur est éteint K Kaby Connectée', items.map(textOf)) }
    reset(); set({ home: null })
    ok('no separate « Messaging apps » block under the list any more, and Kaby\'s computer is folded at the bottom', byKb(col, 'kybernos-kyber-messaging').length === 0 && one(col, 'kybernos-kyber-computer-fold').tag === 'details' && byKb([one(col, 'kybernos-kyber-computer-fold')], 'kybernos-kyber-computer').length === 1)
    const colW = colWa()
    const rowOfW = (id) => one(colW, 'kybernos-kyber-' + id)
    ok('WhatsApp is a beta, and says it is not available on this server (no server announces it)', /WhatsApp/.test(textOf(rowOfW('chan-whatsapp'))) && /Bêta/.test(textOf(rowOfW('chan-whatsapp'))) && /Pas encore disponible sur ce serveur/.test(textOf(rowOfW('chan-whatsapp'))) && rowOfW('chan-whatsapp').props['data-state'] === 'off')
    ok('WhatsApp\'s row has a switch that is off, greyed and named', ['whatsapp'].every((id) => { const sw = one(colW, 'kybernos-kyber-' + id + '-switch'); return sw !== undefined && sw.props.role === 'switch' && sw.props['aria-checked'] === 'false' && sw.props.disabled === true && (id === 'whatsapp' || typeof sw.props.onClick !== 'function') }))
    calls.length = 0
    await press(colW, 'kybernos-kyber-whatsapp-switch')
    ok('and WhatsApp\'s greyed switch asks for nothing even if it is pressed', calls.length === 0 && T.state.wa.pairing === null && T.state.wa.starting === false)
    ok('and nothing to press or follow on that row: no button, no link', ['chan-whatsapp'].every((k) => walk(rowOfW(k)).every((n) => (n.tag !== 'a') && (n.tag !== 'button' || n.props.role === 'switch'))))
    ok('« It does » says that several apps share one conversation and one memory', /une seule conversation et une seule mémoire/.test(textOf(one(col, 'kybernos-kyber-column-rights'))))
    ok('Telegram has its row and its working switch', one(col, 'kybernos-kyber-tg-switch').props['aria-checked'] === 'false' && one(col, 'kybernos-kyber-tg-switch').props.disabled === false)
    // a server that has the door but whose bridge is not open: the row says so and stays greyed
    T.state.view = T.derive({ ok: true, connected: true, telegram: { configured: true, enabled: true, bot: 'kybernos_bot', linked: null }, whatsapp: { configured: true, enabled: true, available: false, linked: null }, home: null }, server)
    const ann = colWa()
    ok('a server whose WhatsApp bridge is not open: the row says the number is not reachable, and the switch stays greyed', /n’est pas joignable/.test(textOf(one(ann, 'kybernos-kyber-chan-whatsapp'))) && one(ann, 'kybernos-kyber-chan-whatsapp').props['data-state'] === 'closed' && one(ann, 'kybernos-kyber-whatsapp-switch').props.disabled === true)
    T.state.view = T.derive({ ok: true, connected: true, telegram: { configured: true, enabled: true, bot: 'kybernos_bot', linked: null }, whatsapp: { configured: true, enabled: true, available: true, linked: null }, home: null }, server)
    const idle = colWa()
    ok('with a bridge open the row is « Pas connecté » and the switch can be turned on', /Pas connecté/.test(textOf(one(idle, 'kybernos-kyber-chan-whatsapp'))) && one(idle, 'kybernos-kyber-chan-whatsapp').props['data-state'] === 'idle' && one(idle, 'kybernos-kyber-whatsapp-switch').props.disabled === false)
    T.state.view = T.derive({ ok: true, connected: true, telegram: { configured: true, enabled: true, bot: 'kybernos_bot', linked: null }, whatsapp: { configured: true, enabled: false }, home: null }, server)
    ok('a WhatsApp that is configured but not enabled is not announced', T.state.view.whatsapp.state === 'off')
  }
  reset(); set({ tg: { configured: false, enabled: false, bot: null }, home: null, srv: server })
  {
    const col = colTg()
    ok('on a server with no Telegram bot the column says why, on the row, and the switch is greyed', /n’a pas de bot Telegram/.test(textOf(one(col, 'kybernos-kyber-tg-row'))) && one(col, 'kybernos-kyber-tg-switch').props.disabled === true)
    T.state.view = T.derive({ ok: true, connected: false }, server)
    const out = colTg()
    ok('signed out: the page asks to sign in, with the button for it, and lists no channel', one(out, 'kybernos-kyber-lc-signin') !== undefined && /Connecte-toi pour plus de façons/.test(textOf(one(out, 'kybernos-kyber-column-note'))) && byKb(out, 'kybernos-kyber-tg-row').length === 0)
    T.state.view = null
    ok('before anything was read it says it is reading', /Lecture/.test(said(colTg())))
  }
  reset(); set({ home: null })
  answer = (u) => (u.endsWith('/telegram/pairing') ? { ok: true, id: '0f3b1b72-1111-4222-8333-444455556666', link: 'https://t.me/kybernos_bot?start=pair_abc', bot: 'kybernos_bot', expires_at: soonFromNow(300), qr: { size: 21, modules: Array.from({ length: 21 }, () => '101010101010101010101') } } : { ok: true })
  {
    await press(colTg(), 'kybernos-kyber-tg-switch')
    ok('the switch of the page asks the host for a code, one POST', calls.length === 1 && calls[0].method === 'POST' && calls[0].url === '/kybernos-cloud/telegram/pairing', JSON.stringify(calls))
    const col = colTg()
    const order = nodes(col).map((n) => n.props['data-kb'])
    ok('the code (QR, steps, the bot link) sits right under the Telegram row', byKb(col, 'kybernos-kyber-qr').length === 1 && one(col, 'kybernos-kyber-open').props.href === 'https://t.me/kybernos_bot?start=pair_abc' && order.indexOf('kybernos-kyber-telegram') > order.indexOf('kybernos-kyber-tg-row'))
    ok('the Kaby page\'s list says the same thing (one pairing, wherever it is looked at), and draws none of the code', /Code à scanner/.test(textOf(one(ui(T.views.StatusList), 'kybernos-kyber-tg-row'))) && byKb(ui(T.views.StatusList), 'kybernos-kyber-qr').length === 0)
    calls.length = 0
    await press(col, 'kybernos-kyber-tg-switch')
    ok('and the same switch cancels it', calls.length === 1 && calls[0].url === '/kybernos-cloud/telegram/pairing/cancel' && byKb(colTg(), 'kybernos-kyber-telegram').length === 0)
  }
  ok('the seam hands the column to the screen that draws it', /ChannelsColumn,\n/.test(src) && /window\.__KB_KYBER__ = \{/.test(src))
  reset(); set({ home: null })

  // ── turning Telegram on: the code is asked for now, shown under Telegram's row on the screen, polled, and cancelled by the same switch ──
  reset(); set({ home: null })
  answer = (u) => (u.endsWith('/telegram/pairing') ? { ok: true, id: '0f3b1b72-1111-4222-8333-444455556666', link: 'https://t.me/kybernos_bot?start=pair_abc', bot: 'kybernos_bot', expires_at: soonFromNow(300), qr: { size: 21, modules: Array.from({ length: 21 }, () => '101010101010101010101') } } : { ok: true })
  {
    await press(colTg(), 'kybernos-kyber-tg-switch')
    ok('the switch asks the host for a code (one POST), nothing else', calls.length === 1 && calls[0].method === 'POST' && calls[0].url === '/kybernos-cloud/telegram/pairing', JSON.stringify(calls))
    ok('and the pairing is then polled', T.state.pairing !== null && T.state.pairing.state === 'waiting' && timers.some((x) => x.ms === 2000))
    const strip = colTg()
    const panel = one(strip, 'kybernos-kyber-telegram')
    ok('the code is shown on the screen, under the Telegram row: QR, three steps, the bot\'s link, the time left', panel !== undefined && panel.props['data-state'] === 'waiting' && byKb(strip, 'kybernos-kyber-qr').length === 1 && nodes(strip).filter((n) => n.tag === 'ol').length === 2 && nodes(strip).filter((n) => n.tag === 'li').length === 6 && one(strip, 'kybernos-kyber-open').props.href === 'https://t.me/kybernos_bot?start=pair_abc' && /Expire dans \d:\d\d/.test(textOf(one(strip, 'kybernos-kyber-left'))))
    ok('the panel sits right under the Telegram row, and the list draws none of it', (() => { const order = nodes(strip).map((n) => n.props['data-kb']); return order.indexOf('kybernos-kyber-telegram') === order.indexOf('kybernos-kyber-tg-row') + order.slice(order.indexOf('kybernos-kyber-tg-row')).findIndex((k) => k === 'kybernos-kyber-telegram') && byKb(ui(T.views.StatusList), 'kybernos-kyber-telegram').length === 0 })())
    const sw = one(strip, 'kybernos-kyber-tg-switch')
    ok('the switch is on and the row says what is expected of the person', sw.props['aria-checked'] === 'true' && textOf(one(strip, 'kybernos-kyber-tg-row')).includes('Code à scanner'))
    calls.length = 0
    await press(strip, 'kybernos-kyber-tg-switch')
    ok('the same switch cancels the code: the host is told, the panel goes', calls.length === 1 && calls[0].url === '/kybernos-cloud/telegram/pairing/cancel' && calls[0].body.id === '0f3b1b72-1111-4222-8333-444455556666' && T.state.pairing === null && byKb(colTg(), 'kybernos-kyber-telegram').length === 0)
  }
  {
    // the person scanned: the panel names who and waits
    reset(); set({ home: null })
    T.state.pairing = Object.assign(WAITING(), { state: 'scanned', sender: 'Amina (@alex)' })
    const strip = colTg()
    ok('scanned: the sender is named, the person is asked to confirm in Telegram, and can say it is not them', one(strip, 'kybernos-kyber-telegram').props['data-state'] === 'scanned' && /Amina \(@alex\)/.test(said(strip)) && byKb(strip, 'kybernos-kyber-qr').length === 0 && one(strip, 'kybernos-kyber-cancel') !== undefined && textOf(one(strip, 'kybernos-kyber-tg-row')).includes('En attente de ton accord'))
  }
  for (const [name, pairing, state, retry, row] of [
    ['expired', { id: 'x', state: 'expired' }, 'expired', true, 'Code expiré'],
    ['refused in Telegram', { id: 'x', state: 'declined', reason: 'user' }, 'declined', true, 'Refusé dans Telegram'],
    ['taken by another account', { id: 'x', state: 'declined', reason: 'taken' }, 'taken', true, 'Déjà utilisé par un autre compte'],
    ['the bot already made the account', { id: 'x', state: 'declined', reason: 'botmade' }, 'botmade', false, 'Compte déjà créé par le bot'],
    ['too many tries', { error: 'rate_limited' }, 'error', true, 'Impossible de préparer le code'],
    ['the door is off on this server', { error: 'not_found' }, 'off', false, 'Ce serveur n’a pas de bot Telegram'],
    ['a server too old for the pairing routes', { error: 'unsupported' }, 'old', false, 'Ce serveur ne sait pas encore relier Telegram'],
  ]) {
    reset(); set({ home: null }); T.state.pairing = pairing
    const strip = colTg()
    const panel = one(strip, 'kybernos-kyber-telegram')
    ok('a code that ended: ' + name + ' → its own panel' + (retry ? ' with a new code' : ' without one') + ', and its row says it', panel !== undefined && panel.props['data-state'] === state && (one(strip, 'kybernos-kyber-retry') !== undefined) === retry && textOf(one(strip, 'kybernos-kyber-tg-row')).includes(row), textOf(one(strip, 'kybernos-kyber-tg-row')))
  }
  {
    reset(); set({ home: null }); T.state.pairing = { id: 'x', state: 'expired' }
    answer = () => ({ ok: true, id: '0f3b1b72-1111-4222-8333-444455556666', link: 'https://t.me/kybernos_bot?start=pair_new', bot: 'kybernos_bot', expires_at: soonFromNow(300), qr: { size: 21, modules: Array.from({ length: 21 }, () => '101010101010101010101') } })
    await press(colTg(), 'kybernos-kyber-tg-switch')
    ok('after an expiry the switch is off, and turning it on again makes a new code', calls.length === 1 && T.state.pairing !== null && T.state.pairing.state === 'waiting' && /pair_new/.test(T.state.pairing.link))
  }

  // ── nothing arrives: the page says what to do (Start, or Restart on a bot already used), shows the message to send, and renews the code by itself a few times ──
  {
    ok('the second step says Start, or Restart for a bot the person already used', /Démarrer/.test(T.L('s2')) && /Redémarrer/.test(T.L('s2')), T.L('s2'))
    reset(); set({ home: null })
    T.state.pairing = Object.assign(WAITING(), { startedAt: Date.now() - 2000 })
    const fresh = colTg()
    ok('a fresh code has no extra help and keeps the message to send folded', one(fresh, 'kybernos-kyber-stuck') === undefined && one(fresh, 'kybernos-kyber-code-box') === undefined)
    ok('the app link opens Telegram itself on this computer (tg://), the web link stays the main button', one(fresh, 'kybernos-kyber-open-app').props.href === 'tg://resolve?domain=kybernos_bot&start=pair_abc' && one(fresh, 'kybernos-kyber-open').props.href === 'https://t.me/kybernos_bot?start=pair_abc')
    T.state.pairing = Object.assign(WAITING(), { startedAt: Date.now() - 30000 })
    const late = colTg()
    const help = one(late, 'kybernos-kyber-stuck')
    ok('after 20 s with no Start the panel says what to do: tap Start or Restart in the chat, or send the message', help !== undefined && /Démarrer/.test(textOf(help)) && /Redémarrer/.test(textOf(help)) && /@kybernos_bot/.test(textOf(help)), help && textOf(help))
    ok('the fold button is gone while the help is there (the message sits right under it)', one(late, 'kybernos-kyber-code') === undefined && one(fresh, 'kybernos-kyber-code') !== undefined)
    ok('and the message to send is already shown, ready to copy, without a click', one(late, 'kybernos-kyber-code-box') !== undefined && textOf(one(late, 'kybernos-kyber-code-text')) === '/start pair_abc' && one(late, 'kybernos-kyber-code-copy') !== undefined)
    T.state.pairing = Object.assign(WAITING(), { startedAt: Date.now() - 30000, state: 'scanned', sender: 'Amina (@alex)' })
    ok('once scanned there is no stuck help (the person has pressed Start)', one(colTg(), 'kybernos-kyber-stuck') === undefined)

    // The code renews by itself, with the old one cancelled, while the page is open and in view; three times at most; never a scanned one.
    const NEW_ID = '9a8b7c6d-1111-4222-8333-444455556666'
    const QR = { size: 21, modules: Array.from({ length: 21 }, () => '101010101010101010101') }
    const expiredCode = (extra) => Object.assign(WAITING(), { expiresAt: new Date(Date.now() - 1000).toISOString(), startedAt: Date.now() - 301000 }, extra || {})
    const renewing = () => { answer = (u) => (u.includes('/pairing/state') ? { ok: true, state: 'waiting', reason: null, sender: '' } : u.endsWith('/telegram/pairing') ? { ok: true, id: NEW_ID, link: 'https://t.me/kybernos_bot?start=pair_new', bot: 'kybernos_bot', expires_at: soonFromNow(300), qr: QR } : { ok: true }) }
    reset(); set({ home: null }); renewing()
    T.listeners.add(() => {})
    T.state.pairing = expiredCode(); T.state.renewals = 0
    await T.actions.pairPoll('telegram'); await flush()
    ok('an expired code on an open page is cancelled and replaced, in that order', calls.map((c) => c.method + ' ' + c.url.replace('/kybernos-cloud/telegram', '')).join(' | ') === 'GET /pairing/state?id=0f3b1b72-1111-4222-8333-444455556666 | POST /pairing/cancel | POST /pairing' && calls[1].body.id === '0f3b1b72-1111-4222-8333-444455556666', calls.map((c) => c.method + c.url).join(' | '))
    ok('the new code is the one shown, polled again, and counted', T.state.pairing !== null && T.state.pairing.id === NEW_ID && T.state.pairing.state === 'waiting' && T.state.renewals === 1 && typeof T.state.pairing.startedAt === 'number' && timers.some((x) => x.ms === 2000))
    reset(); set({ home: null }); renewing()
    T.listeners.add(() => {})
    T.state.pairing = expiredCode(); T.state.renewals = 3
    await T.actions.pairPoll('telegram'); await flush()
    ok('after three renewals it stops: the code is shown as expired with the button for a new one, and nothing more is asked', calls.every((c) => c.method === 'GET') && T.state.pairing.state === 'expired' && one(colTg(), 'kybernos-kyber-retry') !== undefined && !timers.some((x) => x.ms === 2000), calls.map((c) => c.method + c.url).join(' | '))
    reset(); set({ home: null }); renewing()
    T.listeners.add(() => {})
    T.state.pairing = expiredCode({ state: 'scanned', sender: 'Amina (@alex)' }); T.state.renewals = 0
    answer = (u) => (u.includes('/pairing/state') ? { ok: true, state: 'scanned', reason: null, sender: 'Amina (@alex)' } : { ok: true })
    await T.actions.pairPoll('telegram'); await flush()
    ok('a code that was scanned is never replaced under the person\'s hand', !calls.some((c) => c.method === 'POST') && T.state.renewals === 0, calls.map((c) => c.method + c.url).join(' | '))
    reset(); set({ home: null }); renewing()
    T.listeners.add(() => {})
    T.state.pairing = expiredCode(); T.state.renewals = 0
    globalThis.document.visibilityState = 'hidden'
    await T.actions.pairPoll('telegram'); await flush()
    globalThis.document.visibilityState = 'visible'
    ok('a page that is not in view does not renew (it would make a code nobody sees)', !calls.some((c) => c.method === 'POST'), calls.map((c) => c.method + c.url).join(' | '))
    reset(); set({ home: null }); renewing()
    T.state.pairing = { id: 'x', state: 'expired' }; T.state.renewals = 3
    await press(colTg(), 'kybernos-kyber-tg-switch')
    ok('the person turning the switch on again starts the count over', T.state.renewals === 0 && T.state.pairing !== null && T.state.pairing.id === NEW_ID)
  }

  // ── WhatsApp: the same pairing as Telegram's, on its own routes and its own state; the code is the wa.me link with the message typed, and the last step is « answer 1 » ──
  {
    const WA_LINK = 'https://wa.me/33600000012?text=pair_abc'
    const WA_ID = '1a2b3c4d-1111-4222-8333-444455556666'
    const qr = { size: 21, modules: Array.from({ length: 21 }, () => '101010101010101010101') }
    const w = (o) => T.derive({ ok: true, connected: true, telegram: null, whatsapp: o, home: null }, server).whatsapp
    ok('WhatsApp in the model: no door, or a door off, is off', w(undefined).state === 'off' && w(null).state === 'off' && w({ configured: true, enabled: false, available: true, linked: null }).state === 'off' && w({ configured: false, enabled: true, available: true, linked: null }).state === 'off')
    ok('a door with no bridge open is closed, with one open it is unlinked', w({ configured: true, enabled: true, available: false, linked: null }).state === 'closed' && w({ configured: true, enabled: true, available: true, linked: null }).state === 'unlinked')
    ok('linked: the name and the pause are carried, and a link wins over a bridge that is down', (() => { const l = w({ configured: true, enabled: true, available: false, linked: { display: 'Amina', linked_at: '2026-10-20T10:00:00.000Z', paused: true } }); return l.state === 'linked' && l.name === 'Amina' && l.paused === true })())

    reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: null } })
    answer = (u) => (u.endsWith('/whatsapp/pairing') ? { ok: true, id: WA_ID, link: WA_LINK, number: '33600000012', expires_at: soonFromNow(300), qr } : { ok: true })
    await press(colWa(), 'kybernos-kyber-whatsapp-switch')
    ok('turning WhatsApp on asks the host for a code on WhatsApp\'s route, one POST, and Telegram is left alone', calls.length === 1 && calls[0].method === 'POST' && calls[0].url === '/kybernos-cloud/whatsapp/pairing' && T.state.pairing === null && T.state.starting === false, JSON.stringify(calls))
    ok('and that pairing is polled', T.state.wa.pairing !== null && T.state.wa.pairing.state === 'waiting' && timers.some((x) => x.ms === 2000))
    {
      const col = colWa()
      const panel = one(col, 'kybernos-kyber-whatsapp')
      ok('the code is shown under WhatsApp\'s row: QR, three steps, the wa.me link, the time left; none of it for Telegram', panel !== undefined && panel.props['data-state'] === 'waiting' && byKb(col, 'kybernos-kyber-qr').length === 1 && nodes(col).filter((n) => n.tag === 'ol').length === 2 && nodes(col).filter((n) => n.tag === 'li').length === 6 && one(col, 'kybernos-kyber-wa-open').props.href === WA_LINK && /Expire dans/.test(textOf(one(col, 'kybernos-kyber-wa-left'))) && byKb(col, 'kybernos-kyber-telegram').length === 0)
      ok('the steps say to send the typed message and to answer 1', /message déjà écrit/.test(textOf(panel)) && /Réponds 1/.test(textOf(panel)) && !/Telegram/.test(textOf(panel)))
      ok('the row says what is expected and the switch is on', textOf(one(col, 'kybernos-kyber-chan-whatsapp')).includes('Code à scanner') && one(col, 'kybernos-kyber-whatsapp-switch').props['aria-checked'] === 'true' && one(colTg(), 'kybernos-kyber-tg-switch').props['aria-checked'] === 'false')
      const order = nodes(col).map((n) => n.props['data-kb'])
      ok('the panel sits right under WhatsApp\'s row', order.indexOf('kybernos-kyber-whatsapp') > order.indexOf('kybernos-kyber-chan-whatsapp') && order.indexOf('kybernos-kyber-whatsapp') >= 0)
      // the poll reads WhatsApp's own state route (a poll runs only while a view listens)
      T.listeners.add(() => {})
      calls.length = 0
      answer = (u) => (u.includes('/whatsapp/pairing/state') ? { ok: true, state: 'scanned', reason: null, sender: 'Amina' } : { ok: true })
      timers.find((x) => x.ms === 2000).fn(); await flush()
      ok('the poll asks WhatsApp\'s state route with the pairing\'s id', calls.length === 1 && calls[0].method === 'GET' && calls[0].url === '/kybernos-cloud/whatsapp/pairing/state?id=' + WA_ID, JSON.stringify(calls))
      const sc = colWa()
      ok('scanned: the sender is named, the person is asked to answer in WhatsApp, the QR is gone', one(sc, 'kybernos-kyber-whatsapp').props['data-state'] === 'scanned' && /Amina/.test(textOf(one(sc, 'kybernos-kyber-whatsapp'))) && /Réponds 1/.test(textOf(one(sc, 'kybernos-kyber-whatsapp'))) && byKb(sc, 'kybernos-kyber-qr').length === 0 && /En attente de ta réponse/.test(textOf(one(sc, 'kybernos-kyber-chan-whatsapp'))))
      // done: the pairing is dropped and the state is read again
      calls.length = 0
      answer = (u) => (u.includes('/whatsapp/pairing/state') ? { ok: true, state: 'done', reason: null, sender: 'Amina' } : { ok: true })
      timers.filter((x) => x.ms === 2000 || x.ms === 6000).slice(-1)[0].fn(); await flush()
      ok('done: the pairing is dropped and the page reads the state again', T.state.wa.pairing === null && calls.some((c) => c.url === '/kybernos-cloud/kyber'), JSON.stringify(calls.map((c) => c.url)))
    }
    // the code written by hand: the message to the number, with the token of THIS pairing
    reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: null } })
    T.state.wa.pairing = { id: WA_ID, link: WA_LINK, number: '33600000012', qr, expiresAt: soonFromNow(240), state: 'waiting', reason: null, sender: '', error: '' }
    {
      const clip = []
      Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (v) => { clip.push(v) } } }, configurable: true, writable: true })
      const before = colWa()
      ok('a waiting WhatsApp code offers « write a code instead », closed at first', one(before, 'kybernos-kyber-wa-code').props['aria-expanded'] === 'false' && byKb(before, 'kybernos-kyber-wa-code-box').length === 0)
      await press(before, 'kybernos-kyber-wa-code')
      const opened = colWa()
      ok('opened: the number to write to and the message, with the token of THIS pairing', textOf(one(opened, 'kybernos-kyber-wa-code-box')).includes('+33600000012') && textOf(one(opened, 'kybernos-kyber-wa-code-text')) === 'pair_abc' && T.state.showCode === false && T.state.wa.showCode === true)
      await press(opened, 'kybernos-kyber-wa-code-copy')
      ok('copy puts the message on the clipboard and says so', clip.length === 1 && clip[0] === 'pair_abc' && textOf(one(colWa(), 'kybernos-kyber-wa-code-copy')) === 'Copié')
      T.state.wa.pairing = Object.assign({}, T.state.wa.pairing, { number: '' })
      ok('a pairing with no number offers no code (nothing invented)', byKb(colWa(), 'kybernos-kyber-wa-code').length === 0)
      T.state.wa.pairing = Object.assign({}, T.state.wa.pairing, { number: '33600000012' })
      calls.length = 0
      await press(colWa(), 'kybernos-kyber-wa-cancel')
      ok('cancelling tells the host on WhatsApp\'s route and closes the box with it', calls.length === 1 && calls[0].url === '/kybernos-cloud/whatsapp/pairing/cancel' && calls[0].body.id === WA_ID && T.state.wa.pairing === null && T.state.wa.showCode === false)
    }
    // what ended a code
    for (const [name, pairing, state, retry, row] of [
      ['expired', { id: 'x', state: 'expired' }, 'expired', true, 'Code expiré'],
      ['refused in WhatsApp', { id: 'x', state: 'declined', reason: 'user' }, 'declined', true, 'Refusé dans WhatsApp'],
      ['taken by another account', { id: 'x', state: 'declined', reason: 'taken' }, 'taken', true, 'Déjà utilisé par un autre compte'],
      ['too many tries', { error: 'rate_limited' }, 'error', true, 'Impossible de préparer le code'],
      ['no bridge is open any more', { error: 'not_found' }, 'closed', true, 'n’est pas joignable'],
    ]) {
      reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: null } }); T.state.wa.pairing = pairing
      const col = colWa()
      const panel = one(col, 'kybernos-kyber-whatsapp')
      ok('a WhatsApp code that ended: ' + name + ' → its own panel' + (retry ? ' with a new code' : '') + ', and its row says it', panel !== undefined && panel.props['data-state'] === state && (one(col, 'kybernos-kyber-wa-retry') !== undefined) === retry && textOf(one(col, 'kybernos-kyber-chan-whatsapp')).includes(row) && !/Telegram|bot/.test(textOf(panel)), textOf(panel))
    }
    {
      // the bridge was closed between the page and the click: the host answers not_found, and the page reads the state again (the row becomes « not reachable »)
      reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: null } })
      answer = (u) => (u.endsWith('/whatsapp/pairing') ? { ok: false, error: 'not_found' } : { ok: true, connected: true, telegram: null, whatsapp: { configured: true, enabled: true, available: false, linked: null } })
      await press(colWa(), 'kybernos-kyber-whatsapp-switch')
      ok('a refused start (no bridge) reads the state again and says why', calls.some((c) => c.url === '/kybernos-cloud/kyber') && T.state.wa.pairing !== null && T.state.wa.pairing.error === 'not_found')
    }
    // connected: the row says who and the 24-hour rule; the switch asks before it disconnects, on WhatsApp's route
    reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: { display: 'Amina', linked_at: '2026-10-20T10:00:00.000Z', paused: false } } })
    {
      const col = colWa()
      ok('connected: the row says who and that Kaby answers within 24 hours, and disconnecting is its own named button, not a switch (J.14)', /Connecté : Amina/.test(textOf(one(col, 'kybernos-kyber-chan-whatsapp'))) && /24 h/.test(textOf(one(col, 'kybernos-kyber-chan-whatsapp'))) && textOf(one(col, 'kybernos-kyber-wa-disconnect-btn')) === 'Déconnecter' && byKb(col, 'kybernos-kyber-whatsapp-switch').length === 0 && byKb(col, 'kybernos-kyber-whatsapp').length === 0)
      await press(col, 'kybernos-kyber-wa-disconnect-btn')
      const ask = colWa()
      ok('turning it off asks first: nothing is sent, and the question is about WhatsApp', calls.length === 0 && T.state.wa.confirmDisc === true && T.state.confirmDisc === false && /Déconnecter WhatsApp/.test(textOf(one(ask, 'kybernos-kyber-whatsapp'))))
      await press(ask, 'kybernos-kyber-wa-unlink-no')
      ok('« Annuler » leaves it connected and sends nothing', T.state.wa.confirmDisc === false && calls.length === 0 && byKb(colWa(), 'kybernos-kyber-whatsapp').length === 0)
      await press(colWa(), 'kybernos-kyber-wa-disconnect-btn')
      answer = (u) => (u.endsWith('/whatsapp/unlink') ? { ok: true } : { ok: true, connected: true, telegram: null, whatsapp: { configured: true, enabled: true, available: true, linked: null } })
      await press(colWa(), 'kybernos-kyber-wa-unlink-yes')
      ok('« Confirmer » disconnects on WhatsApp\'s route (one POST) and the state is read again', calls.filter((c) => c.method === 'POST').length === 1 && calls.find((c) => c.method === 'POST').url === '/kybernos-cloud/whatsapp/unlink' && calls.some((c) => c.url === '/kybernos-cloud/kyber'))
    }
    reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: { display: 'Amina', linked_at: '2026-10-20T10:00:00.000Z', paused: true } } })
    ok('paused: the « messages » row says how to resume, in WhatsApp\'s own words (J.14)', /resume/.test(textOf(one(colWa(), 'kybernos-kyber-wa-mute'))) && !/\/resume/.test(textOf(one(colWa(), 'kybernos-kyber-wa-mute'))) && one(colWa(), 'kybernos-kyber-wa-mute').props['data-state'] === 'muted')
    {
      // the two doors do not share a pairing: a Telegram code in flight does not show on WhatsApp's row, nor the other way round
      reset(); set({ home: null, wa: { configured: true, enabled: true, available: true, linked: null } })
      T.state.pairing = WAITING()
      const col = colWa()
      ok('a Telegram code in flight leaves WhatsApp\'s row idle and draws no WhatsApp panel', /Pas connecté/.test(textOf(one(col, 'kybernos-kyber-chan-whatsapp'))) && byKb(col, 'kybernos-kyber-whatsapp').length === 0 && one(colTg(), 'kybernos-kyber-telegram') !== undefined)
    }
    reset()
  }

  // ── a connected chat: the switch asks before it disconnects ──
  reset(); set({ tg: LINKED, home: null })
  {
    const strip = colTg()
    ok('connected: no switch that would cut everything, a named « Déconnecter » button instead; the row names the chat, the bot has its link (J.14)', byKb(strip, 'kybernos-kyber-tg-switch').length === 0 && textOf(one(strip, 'kybernos-kyber-tg-disconnect-btn')) === 'Déconnecter' && textOf(one(strip, 'kybernos-kyber-tg-row')).includes('Amina (@alex)') && one(strip, 'kybernos-kyber-bot').props.href === 'https://t.me/kybernos_bot' && byKb(strip, 'kybernos-kyber-telegram').length === 0)
    await press(strip, 'kybernos-kyber-tg-disconnect-btn')
    const asking = colTg()
    ok('turning it off does not disconnect: it asks first, and nothing is sent', calls.length === 0 && one(asking, 'kybernos-kyber-telegram').props['data-state'] === 'disconnect' && one(asking, 'kybernos-kyber-unlink-yes') !== undefined)
    await press(asking, 'kybernos-kyber-unlink-no')
    ok('cancelling closes the question and sends nothing', calls.length === 0 && T.state.confirmDisc === false && byKb(colTg(), 'kybernos-kyber-telegram').length === 0)
    await press(colTg(), 'kybernos-kyber-tg-disconnect-btn')
    await press(colTg(), 'kybernos-kyber-unlink-yes')
    ok('confirming disconnects, once, with the confirmation the host asks for', calls.some((c) => c.url === '/kybernos-cloud/telegram/unlink' && c.body.confirm === true) && calls.filter((c) => c.url === '/kybernos-cloud/telegram/unlink').length === 1 && T.state.confirmDisc === false)
  }
  {
    reset(); set({ tg: Object.assign({}, LINKED, { linked: Object.assign({}, LINKED.linked, { paused: true }) }), home: null })
    const row = one(colTg(), 'kybernos-kyber-tg-row')
    ok('a paused chat still reads « connected » on its row: the pause is said once, on the « messages » row (J.14)', textOf(row).includes('Amina (@alex)') && !textOf(row).includes('En pause'))
    const mute = one(colTg(), 'kybernos-kyber-tg-mute')
    ok('J.14: its own « messages » row says they are paused and how to resume, the chat a click away', mute !== undefined && mute.props['data-state'] === 'muted' && /\/resume/.test(textOf(mute)) && one(colTg(), 'kybernos-kyber-tg-mute-open').props.href === 'https://t.me/kybernos_bot')
  }
  {
    reset(); set({ tg: LINKED, home: null })
    const mute = one(colTg(), 'kybernos-kyber-tg-mute')
    ok('J.14: connected and not paused, the « messages » row says they are on and how to pause them without disconnecting', mute !== undefined && mute.props['data-state'] === 'on' && /\/pause/.test(textOf(mute)) && /sans te déconnecter/.test(textOf(mute)))
    reset(); set({ home: null })
    ok('J.14: no connected chat, no « messages » row', byKb(colTg(), 'kybernos-kyber-tg-mute').length === 0)
  }

  // ── the three states of the Telegram door: a bot, no bot on this server, a server too old for the pairing routes (the owner, 2026-10-16) ──
  {
    const BOT = { configured: true, enabled: true, bot: 'kybernos_bot', linked: null }
    const NOBOT = { configured: false, enabled: false, bot: null, linked: null }
    const SRV = { name: 'Kybernos (local)', host: 'localhost:8791', can_switch: true }
    const events = []
    globalThis.window.dispatchEvent = (e) => { events.push(e.type); return true }
    const stateOf = (view) => view.telegram.state
    // the model: three states, and which one wins
    ok('a bot there: the door is offered', (setK(BOT, { pairing: 'supported', server: SRV }), stateOf(T.state.view)) === 'unlinked')
    ok('no bot on this server: off', (setK(NOBOT, { pairing: 'supported', server: SRV }), stateOf(T.state.view)) === 'off')
    ok('a server too old for the pairing routes: old, whether or not its door answered', (setK(null, { pairing: 'unsupported', server: SRV }), stateOf(T.state.view)) === 'old' && (setK(BOT, { pairing: 'unsupported', server: SRV }), stateOf(T.state.view)) === 'old')
    ok('no bot AND too old reads « no bot »: the answer that tells where to go', (setK(NOBOT, { pairing: 'unsupported', server: SRV }), stateOf(T.state.view)) === 'off')
    ok('a host that says nothing (older host, unreadable): as before, nothing is claimed', (setK(BOT), stateOf(T.state.view)) === 'unlinked' && (setK(null), stateOf(T.state.view)) === 'off' && (setK(BOT, { pairing: 'unknown' }), stateOf(T.state.view)) === 'unlinked')

    // what each state shows
    const rowOf = () => { const t = colTg(); return { tile: t, row: one(t, 'kybernos-kyber-tg-row'), sw: one(t, 'kybernos-kyber-tg-switch'), btn: one(t, 'kybernos-kyber-tg-switch-server') } }
    reset(); setK(BOT, { pairing: 'supported', server: SRV })
    {
      const r = rowOf()
      ok('bot present: the switch works, and no explanation or server button is in the way', r.sw.props.disabled === false && r.btn === undefined && !/serveur/.test(textOf(r.row)))
    }
    reset(); setK(NOBOT, { pairing: 'supported', server: SRV })
    {
      const r = rowOf()
      ok('no bot: one sentence says why and what to do, the switch stays greyed', textOf(r.row).includes('Ce serveur n’a pas de bot Telegram. Passe sur un serveur qui en a un, comme Kybernos Cloud.') && r.sw.props.disabled === true && r.row.props['data-state'] === 'off')
      ok('no bot, another server registered: a « Changer de serveur » button', r.btn !== undefined && textOf(r.btn) === 'Changer de serveur')
      events.length = 0; calls.length = 0
      await r.btn.props.onClick()
      ok('and it asks for Settings › Servers (the footer\'s window event), calling no server', events.length === 1 && events[0] === 'kybernos-cloud:servers' && calls.length === 0, events)
      await r.sw.props.onClick()
      ok('the greyed switch asks for nothing even if it is pressed', calls.length === 0 && T.state.pairing === null && T.state.starting === false)
    }
    reset(); setK(NOBOT, { pairing: 'supported', server: Object.assign({}, SRV, { can_switch: false }) })
    ok('no bot and no other server registered: the sentence, no button (there is nowhere to go)', (() => { const r = rowOf(); return /pas de bot Telegram/.test(textOf(r.row)) && r.btn === undefined && r.sw.props.disabled === true })())
    reset(); setK(null, { pairing: 'unsupported', server: SRV })
    {
      const r = rowOf()
      ok('server too old: it says so, instead of failing silently', textOf(r.row).includes('Ce serveur ne sait pas encore relier Telegram.') && r.sw.props.disabled === true && r.row.props['data-state'] === 'old')
      ok('and offers the way out when another server is registered', r.btn !== undefined)
    }
    reset(); setK(BOT, { pairing: 'unsupported', server: Object.assign({}, SRV, { can_switch: false }) })
    ok('a bot on a server too old for the routes: still « old », still greyed, no button without another server', (() => { const r = rowOf(); return /ne sait pas encore relier/.test(textOf(r.row)) && r.sw.props.disabled === true && r.btn === undefined })())

    // in the Kaby page's list both states say Telegram is not available
    reset(); setK(NOBOT, { pairing: 'supported', server: SRV })
    ok('no bot: the list shows the row and offers no pairing there', byKb(ui(T.views.StatusList), 'kybernos-kyber-tg-row').length === 1 && byKb(ui(T.views.StatusList), 'kybernos-kyber-qr').length === 0)
    // T2-16: a person already on Kybernos Cloud is not told to switch to Kybernos Cloud
    {
      const CLOUD = { name: 'Kybernos Cloud', host: 'server.kybernos.app', can_switch: true }
      reset(); setK(NOBOT, { pairing: 'supported', server: CLOUD })
      const r = rowOf()
      ok('T2-16: no Telegram bot on Kybernos Cloud itself: the row says it is not switched on yet, and does not send the person to Kybernos Cloud', textOf(r.row).includes('Telegram n’est pas encore activé sur ce serveur.') && !/comme Kybernos Cloud/.test(textOf(r.row)) && r.row.props['data-state'] === 'off' && r.sw.props.disabled === true)
      reset(); setK(BOT, { pairing: 'unknown', server: CLOUD }); T.state.pairing = { error: 'not_found' }
      const p = rowOf()
      ok('T2-16: the same when the pairing answers « not found » (the second place the sentence was drawn)', textOf(p.row).includes('pas encore activé') && !/comme Kybernos Cloud/.test(textOf(p.row)) && p.row.props['data-state'] === 'off')
      reset(); setK(BOT, { pairing: 'unknown', server: SRV }); T.state.pairing = { error: 'not_found' }
      ok('T2-16: on any other server both places still say to switch to a server that has a bot', /comme Kybernos Cloud/.test(textOf(rowOf().row)) && (reset(), setK(NOBOT, { pairing: 'supported', server: SRV }), /comme Kybernos Cloud/.test(textOf(rowOf().row))))
      ok('T2-16: the new sentence has its English pair', T.S.offWhyHere[1] === 'Telegram is not switched on yet on this server.' && !/Kybernos Cloud/.test(T.S.offWhyHere[0] + T.S.offWhyHere[1]))
    }
    // the words, in both languages
    ok('the sentences are the coordinator\'s, in English', T.S.offWhy[1] === 'This server has no Telegram bot. Switch to a server that has one, such as Kybernos Cloud.' && T.S.oldWhy[1] === 'This server does not support linking Telegram yet.' && T.S.switchServer[1] === 'Switch server')
    // a pairing that the server answers « unsupported » to (a stale « supported ») is its own panel, never a silent failure
    reset(); setK(BOT, { pairing: 'unknown', server: SRV }); T.state.pairing = { error: 'unsupported' }
    {
      const p = one(colTg(), 'kybernos-kyber-telegram')
      ok('a pairing refused as unsupported says the server is too old', p !== undefined && p.props['data-state'] === 'old' && /ne sait pas encore relier/.test(textOf(p)))
    }
    // the computer choice on such a server is said in words too
    reset(); setK(BOT, { pairing: 'unknown', server: SRV })
    answer = (u) => (u.endsWith('/kyby/computer') ? { ok: false, error: 'unsupported' } : (u === '/kybernos-cloud/kyber' ? { ok: true, connected: true, telegram: null, home: null, computers: [] } : { ok: true }))
    await T.actions.setComputer('aaaaaaaa-1111'); await flush()
    ok('a computer choice that an old server cannot keep is said so', T.state.computerError === 'err_computer_old', T.state.computerError)
  }

  // ── the computer tile ──
  const checked = (t) => nodes(t).find((x) => x.props.role === 'radio' && x.props['aria-checked'] === 'true')
  const computer = (home, computers, o) => { reset(); set(Object.assign({ home, computers: computers || [] }, o || {})); return ui(T.views.ComputerBlock, { view: T.state.view }) }
  {
    const none = computer(null)
    ok('no cloud computer yet and no choice made: this computer, ready, no button', textOf(checked(none)).includes('Cet ordinateur') && textOf(one(none, 'kybernos-kyber-computer-state')) === 'Prêt' && byKb(none, 'kybernos-kyber-wake').length === 0 && byKb(none, 'kybernos-kyber-upsell').length === 0)
    T.state.where = 'cloud'
    const cloudNone = ui(T.views.ComputerBlock, { view: T.state.view })
    ok('the cloud one chosen before it exists: named Home, « on request », made at the first request that needs one, no button', textOf(checked(cloudNone)).includes('Home') && textOf(one(cloudNone, 'kybernos-kyber-computer-state')) === 'À la demande' && said(cloudNone).includes('Créé à ta première demande') && byKb(cloudNone, 'kybernos-kyber-wake').length === 0 && byKb(cloudNone, 'kybernos-kyber-upsell').length === 0)
    const asleep = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true })
    ok('asleep, on a paid plan: the chip says so and the person may wake it', textOf(one(asleep, 'kybernos-kyber-computer-state')) === 'En veille' && one(asleep, 'kybernos-kyber-wake') !== undefined && byKb(asleep, 'kybernos-kyber-sleep').length === 0)
    await press(asleep, 'kybernos-kyber-wake')
    ok('waking posts to the host, then reads the state again', calls[0].url === '/kybernos-cloud/computer/resume' && calls.some((c) => c.url === '/kybernos-cloud/kyber') && timers.some((x) => x.ms === 2500))
    const awake = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'running', manual_control: true })
    ok('awake: sleep and open, and a green chip', /ok/.test(one(awake, 'kybernos-kyber-computer-state').props.className) && one(awake, 'kybernos-kyber-sleep') !== undefined && one(awake, 'kybernos-kyber-pcopen') !== undefined && byKb(awake, 'kybernos-kyber-wake').length === 0)
    await press(awake, 'kybernos-kyber-sleep')
    ok('sleeping posts suspend', calls[0].url === '/kybernos-cloud/computer/suspend')
    await press(computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'running', manual_control: true }), 'kybernos-kyber-pcopen')
    ok('open asks the host for the address and opens it in a new tab', calls[0].url === '/kybernos-cloud/computer/open')
  }
  {
    const running = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'running', manual_control: true })
    answer = (u) => (u.endsWith('/computer/open') ? { ok: true, url: 'https://computer.example.test/x' } : { ok: true })
    await press(running, 'kybernos-kyber-pcopen')
    ok('the opened address is the one the host gave, opened outside the page', opened.length === 1 && opened[0] === 'https://computer.example.test/x')
    const free = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: false })
    ok('Free plan: no wake, no sleep; the short note and the upgrade button instead', byKb(free, 'kybernos-kyber-wake').length === 0 && byKb(free, 'kybernos-kyber-sleep').length === 0 && textOf(one(free, 'kybernos-kyber-upsell')) === 'Offre Free : réveil automatique seulement.' && one(free, 'kybernos-kyber-upgrade') !== undefined)
    const creating = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'creating', manual_control: true })
    ok('being set up: « Initialisation », a spinner and the sentence for a machine dedicated to the person', textOf(one(creating, 'kybernos-kyber-computer-state')) === 'Initialisation' && /warn/.test(one(creating, 'kybernos-kyber-computer-state').props.className) && nodes(creating).some((n) => /kbky-spin/.test(n.props.className || '')) && said(creating).includes('Initialisation d’une machine dédiée pour toi. Environ une minute.'))
    const failed = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'failed', manual_control: true })
    ok('a failure is a red chip, with its sentence', /err/.test(one(failed, 'kybernos-kyber-computer-state').props.className) && said(failed).includes('Il n’a pas démarré'))
    const paused = computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true, paused_reason: 'hours' })
    ok('hours used up is said as a warning', said(paused).includes('heures d’exécution du mois sont utilisées'))
  }
  {
    const many = computer({ id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running', manual_control: true },
      [{ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }, { id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running' }])
    const sel = one(many, 'kybernos-kyber-pick')
    const radios = (g) => nodes([g]).filter((n) => n.props.role === 'radio')
    const choose = async (g, value) => { radios(g).find((n) => n.props['data-value'] === value).props.onClick(); await flush() }
    ok('several computers: one radio group, this computer first, the linked cloud one checked, named for a screen reader', sel !== undefined && sel.props.role === 'radiogroup' && sel.props['data-value'] === 'bbbbbbbb-2222' && radios(sel).length === 3 && textOf(radios(sel)[0]).startsWith('Cet ordinateur') && textOf(radios(sel)[1]).startsWith('Home (cloud)') && radios(sel).filter((n) => n.props['aria-checked'] === 'true').length === 1 && /Ordinateur lié à Kaby/.test(sel.props['aria-label']))
    answer = (u) => (u.endsWith('/kyby/computer') ? { ok: true, computer_id: 'aaaaaaaa-1111' } : { ok: true })
    await choose(sel, 'aaaaaaaa-1111')
    ok('choosing sends the id to the host, then reads the state again', calls[0].url === '/kybernos-cloud/kyby/computer' && calls[0].body.computer_id === 'aaaaaaaa-1111' && calls.some((c) => c.url === '/kybernos-cloud/kyber'))
    const kyberAnswer = { ok: true, connected: true, telegram: null, home: { id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running' }, computers: [{ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }, { id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running' }] }
    answer = (u) => (u.endsWith('/kyby/computer') ? { ok: false, error: 'not_found' } : (u === '/kybernos-cloud/kyber' ? kyberAnswer : { ok: true }))
    await choose(sel, 'aaaaaaaa-1111')
    ok('an older server that cannot keep the choice says so, in words', T.state.computerError === 'err_computer_old' && said(ui(T.views.ComputerBlock, { view: T.state.view })).includes('Ce serveur ne sait pas encore enregistrer ce choix'))
    ok('one cloud computer: this computer and that one', (() => { const g = one(computer({ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true }, [{ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }]), 'kybernos-kyber-pick'); return radios(g).length === 2 && g.props['data-value'] === 'aaaaaaaa-1111' })())
  }

  // ── « this computer » (V-04): selectable next to the cloud one, remembered, and needing no server ──
  {
    const home = { id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true }
    const tile = computer(home, [{ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }])
    ok('with a cloud computer already made, it is the one shown until the person says otherwise', one(tile, 'kybernos-kyber-pick').props['data-value'] === 'aaaaaaaa-1111' && one(tile, 'kybernos-kyber-wake') !== undefined)
    calls.length = 0
    const pickRow = async (tree, value) => { nodes([one(tree, 'kybernos-kyber-pick')]).find((n) => n.props.role === 'radio' && n.props['data-value'] === value).props.onClick(); await flush() }
    await pickRow(tile, 'local')
    ok('choosing this computer calls no server at all', calls.length === 0 && timers.length === 0, JSON.stringify(calls))
    ok('and is remembered, in memory and on disk', T.state.where === 'local' && stored.get('kybernos-kyber.where') === 'local')
    const local = ui(T.views.ComputerBlock, { view: T.state.view })
    ok('the tile then names this computer, ready, with what it means and no wake / sleep / open', one(local, 'kybernos-kyber-pick').props['data-value'] === 'local' && textOf(one(local, 'kybernos-kyber-computer-state')) === 'Prêt' && /Kaby travaille sur cet ordinateur/.test(textOf(one(local, 'kybernos-kyber-local-line'))) && ['wake', 'sleep', 'pcopen', 'upgrade', 'upsell'].every((k) => byKb(local, 'kybernos-kyber-' + k).length === 0))
    const listComputer = () => textOf(one(ui(T.views.StatusList), 'kybernos-kyber-row-computer'))
    ok('the Kaby page\'s list says it too', /Cet ordinateur · Prêt/.test(listComputer()), listComputer())
    // inside the phone app the engine runs on the phone: the computer is « this phone » (the recette said « This computer » next to a chat header that said « On this phone »)
    {
      const had = globalThis.window.navigator
      globalThis.window.navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36 KybernosHost/0.1.0 (android) KybernosCaps/where' }
      const rowApp = listComputer()
      const pickApp = textOf(one(ui(T.views.ComputerBlock, { view: T.state.view }), 'kybernos-kyber-pick'))
      globalThis.window.navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36' }
      const rowWeb = listComputer()
      globalThis.window.navigator = had
      ok('in the phone app the list says « Ce téléphone · Prêt », and the choice offers « Ce téléphone »', /Ce téléphone · Prêt/.test(rowApp) && pickApp.includes('Ce téléphone') && !pickApp.includes('Cet ordinateur'), [rowApp, pickApp])
      ok('in a phone\'s browser (no app marker) it is still the computer', /Cet ordinateur · Prêt/.test(rowWeb), rowWeb)
    }
    await pickRow(local, 'aaaaaaaa-1111')
    ok('going back to the cloud computer asks the host and is remembered', T.state.where === 'cloud' && stored.get('kybernos-kyber.where') === 'cloud' && calls[0].url === '/kybernos-cloud/kyby/computer' && calls[0].body.computer_id === 'aaaaaaaa-1111')
    // remembered across a page load: a second copy of the bundle reads it back
    const saved = captured
    stored.set('kybernos-kyber.where', 'local')
    new Function(src)()
    const again = captured.factory((n) => (n === 'react' ? React : undefined))
    ok('a new page load starts from the remembered choice', again.__test.state.where === 'local')
    stored.set('kybernos-kyber.where', 'nonsense')
    new Function(src)()
    ok('a stored value that is not a choice is ignored', captured.factory((n) => (n === 'react' ? React : undefined)).__test.state.where === null)
    captured = saved
    // the pure rule
    const okView = { kind: 'ok', home: null }
    ok('no choice and no cloud computer: this computer; with one: that one; a choice wins', T.whereOf(null, okView) === 'local' && T.whereOf(null, { kind: 'ok', home: {} }) === 'cloud' && T.whereOf('local', { kind: 'ok', home: {} }) === 'local' && T.whereOf('cloud', okView) === 'cloud')
    ok('with no account or no readable server it can only be this computer, whatever was remembered', T.whereOf('cloud', { kind: 'signedOut' }) === 'local' && T.whereOf('cloud', { kind: 'failed' }) === 'local' && T.whereOf('cloud', null) === 'local')
  }
  {
    // no account, no server: Kaby's block still offers the one choice that needs neither, and calls nobody
    for (const kind of ['signedOut', 'failed']) {
      reset(); T.state.view = { kind }
      const ch = colWa()
      const sel = one(ch, 'kybernos-kyber-pick')
      ok(kind + ': the note, the computer sub-block with this computer only, and of the messaging apps only this computer\'s connections (they need no account)', byKb(ch, 'kybernos-kyber-column-note').length === 1 && byKb(ch, 'kybernos-kyber-messaging').length === 0 && byKb(ch, 'kybernos-kyber-local').length === 1 && byKb(ch, 'kybernos-kyber-tg-row').length === 0 && byKb(ch, 'kybernos-kyber-chan-whatsapp').length === 0 && sel !== undefined && nodes([sel]).filter((n) => n.props.role === 'radio').length === 1 && calls.length === 0)
    }
  }

  // ── where Kaby works, as data for Settings › Kaby: the same pick as the select, through the seam ──
  {
    reset()
    ok('nothing read yet: no answer, not a crash', T.whereView() === null)
    set({ home: { id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true }, computers: [{ id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }, { id: 'bbbbbbbb-2222', name: 'Atelier', state: 'running' }] })
    let w = T.whereView()
    ok('a cloud computer already made: it is the one picked, with both offered and its state', w.signedIn === true && w.local === false && w.picked === 'aaaaaaaa-1111' && w.computers.length === 2 && w.state === 'suspended')
    calls.length = 0
    T.pickWhere('local')
    w = T.whereView()
    ok('picking this computer through the seam is the select’s own pick: remembered, no call', w.local === true && w.picked === 'local' && stored.get('kybernos-kyber.where') === 'local' && calls.length === 0)
    let heard = 0
    const hear = () => { heard += 1 }
    T.listeners.add(hear)
    T.pickWhere('aaaaaaaa-1111'); await flush()
    ok('picking a cloud computer through the seam links it by the host, like the select', T.state.where === 'cloud' && calls[0].url === '/kybernos-cloud/kyby/computer' && calls[0].body.computer_id === 'aaaaaaaa-1111')
    ok('a listener hears the change', heard >= 1)
    T.listeners.delete(hear)
    reset(); T.state.view = { kind: 'signedOut' }
    w = T.whereView()
    ok('no account: this computer only, and nothing to pick but it', w.signedIn === false && w.local === true && w.picked === 'local' && w.computers.length === 0)
    reset(); set({ home: null })
    ok('signed in with no cloud computer yet: one entry stands for the Home made at the first request', T.whereView().computers.length === 1 && T.whereView().computers[0].id === 'cloud' && T.whereView().local === true)
    ok('the seam carries it: where, pickWhere and subscribe', /where \(\) \{ return whereView\(\) \}/.test(src) && /pickWhere \(value\)/.test(src) && /subscribe \(fn\)/.test(src))
  }

  // ── what Kaby is (the page's intro), and one short line under the computer sub-block's title (V-02, V-03) ──
  {
    reset(); set({ home: { id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended', manual_control: true } })
    const page = ui(T.views.Page)
    ok('the page says what Kaby is: a phone with a remote control, in French here', /téléphone avec télécommande/.test(said(page)) && /Kaby/.test(said(page)))
    ok('and in English: a phone with a remote control that works on the desktop', /phone with a remote control/.test(T.S.intro[1]) && /works on your desktop/.test(T.S.intro[1]))
    const col = colTg()
    ok('the computer sub-block is its title and its rows: no paragraph of help', byKb(col, 'kybernos-kyber-computer-help').length === 0 && textOf(one(col, 'kybernos-kyber-computer')).startsWith('Ordinateur de Kaby'))
    ok('in English too', T.S.lcWorksOn[1] === '{NAME} works on' && T.S.compH[1] === '{NAME}’s computer')
  }
  {
    // the « ? How it works » pill: the Suite's own, called by id, on the Kaby page; nothing where the Suite does not offer it
    reset(); set({ home: null })
    const had = globalThis.window.__KB_HELP__
    globalThis.window.__KB_HELP__ = { Help: (p) => React.createElement('span', { 'data-kb': 'help-stub', 'data-id': p.id }) }
    ok('the page carries it too', byKb(ui(T.views.Page), 'help-stub').length === 1)
    delete globalThis.window.__KB_HELP__
    ok('without the Suite\'s help nothing is drawn and nothing throws', byKb(ui(T.views.Page), 'help-stub').length === 0)
    if (had !== undefined) globalThis.window.__KB_HELP__ = had
  }

  // ── a computer that is being set up is read again until it has settled ──
  {
    reset(); T.listeners.add(() => {})
    answer = (u) => (u === '/kybernos-cloud/kyber' ? { ok: true, connected: true, telegram: null, home: { id: 'aaaaaaaa-1111', name: 'Home', state: 'creating' }, computers: [] } : { ok: true, server: { api: 'http://x' } })
    await T.actions.load(); await flush()
    ok('creating: the page reads again in three seconds by itself', T.state.view.home.state === 'creating' && timers.filter((x) => x.ms === 3000).length === 1)
    timers.length = 0
    answer = (u) => (u === '/kybernos-cloud/kyber' ? { ok: true, connected: true, telegram: null, home: { id: 'aaaaaaaa-1111', name: 'Home', state: 'suspended' }, computers: [] } : { ok: true, server: { api: 'http://x' } })
    await T.actions.load(); await flush()
    ok('once asleep, it stops reading faster', T.state.view.home.state === 'suspended' && timers.filter((x) => x.ms === 3000).length === 0)
    T.listeners.clear(); timers.length = 0
    answer = (u) => (u === '/kybernos-cloud/kyber' ? { ok: true, connected: true, telegram: null, home: { id: 'aaaaaaaa-1111', name: 'Home', state: 'creating' }, computers: [] } : { ok: true, server: { api: 'http://x' } })
    await T.actions.load(); await flush()
    ok('with nothing on screen it does not keep polling', timers.length === 0)
  }

  // ── « no camera or no app? »: the same token written by hand, in DSH, nothing sent anywhere ──
  {
    reset(); set({ home: null })
    T.state.pairing = WAITING()
    const clip = []
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (v) => { clip.push(v) } } }, configurable: true, writable: true })
    const before = colTg()
    const toggle = one(before, 'kybernos-kyber-code')
    ok('a waiting code offers « write a code instead », closed at first', toggle !== undefined && toggle.props['aria-expanded'] === 'false' && byKb(before, 'kybernos-kyber-code-box').length === 0)
    ok('and the panel says nothing of a console or an account page', !/console|account page|page du compte/i.test(textOf(one(before, 'kybernos-kyber-telegram'))))
    await press(before, 'kybernos-kyber-code')
    const opened = colTg()
    ok('opened: the bot\'s name and the command to write, with the token of THIS pairing', one(opened, 'kybernos-kyber-code').props['aria-expanded'] === 'true' && textOf(one(opened, 'kybernos-kyber-code-box')).includes('@kybernos_bot') && textOf(one(opened, 'kybernos-kyber-code-text')) === '/start pair_abc', textOf(one(opened, 'kybernos-kyber-code-box')))
    ok('pressing it asked nothing of the host: no console link, no request at all', calls.length === 0, calls)
    await press(opened, 'kybernos-kyber-code-copy')
    ok('copy puts the command on the clipboard and says so', clip.length === 1 && clip[0] === '/start pair_abc' && textOf(one(colTg(), 'kybernos-kyber-code-copy')) === 'Copié')
    await press(opened, 'kybernos-kyber-code')
    ok('pressed again it closes', byKb(colTg(), 'kybernos-kyber-code-box').length === 0)
    T.state.showCode = true
    answer = (u) => (u.endsWith('/telegram/pairing/cancel') ? { ok: true } : { ok: true })
    await T.actions.pairCancel(); await flush()
    ok('a cancelled code closes the box with it', T.state.showCode === false && T.state.pairing === null)
    T.state.pairing = Object.assign(WAITING(), { state: 'scanned', sender: 'Amina' })
    T.state.showCode = true
    ok('once scanned there is no code to write any more', byKb(colTg(), 'kybernos-kyber-code-box').length === 0 && byKb(colTg(), 'kybernos-kyber-code').length === 0)
    T.state.pairing = Object.assign(WAITING(), { link: 'https://t.me/kybernos_bot?start=nothing' })
    T.state.showCode = false
    ok('a link that carries no token offers no code (nothing invented)', byKb(colTg(), 'kybernos-kyber-code').length === 0)
  }

  // ── what the page is told about Kaby's chat ──
  {
    reset()
    const events = []
    const realDispatch = globalThis.window.dispatchEvent
    const realCustom = globalThis.CustomEvent
    globalThis.CustomEvent = class { constructor (type, init) { this.type = type; this.detail = init && init.detail } }
    globalThis.window.dispatchEvent = (e) => { events.push({ type: e.type, sid: e.detail && e.detail.sessionId }); return true }
    answer = (u) => (u === '/kybernos-cloud/kyby/native' ? { ok: true, sessionId: 'sid-kaby', cwd: '/home/x/kyby' } : { ok: true })
    await T.actions.readSessionPointer()
    ok('when Kaby\'s chat becomes known, the page is told by an event (the new-chat cards render before it is read on a load)', events.length === 1 && events[0].type === 'kb-kyby-session' && events[0].sid === 'sid-kaby', events)
    await T.actions.readSessionPointer()
    ok('read again, unchanged: no second event', events.length === 1)
    answer = (u) => (u === '/kybernos-cloud/kyby/native' ? { ok: true, sessionId: null } : { ok: true })
    await T.actions.readSessionPointer()
    ok('and told again when it is forgotten', events.length === 2 && events[1].sid === null)
    globalThis.window.dispatchEvent = realDispatch
    globalThis.CustomEvent = realCustom
    ok('a window with no dispatch does not break the read', await (async () => { try { globalThis.window.dispatchEvent = undefined; answer = (u) => (u === '/kybernos-cloud/kyby/native' ? { ok: true, sessionId: 'another' } : { ok: true }); await T.actions.readSessionPointer(); return T.state.kybySid === 'another' } finally { globalThis.window.dispatchEvent = realDispatch } })())
    const css = String(T.CSS)
    ok('the computer rows and the panel are drawn by their own classes', /\.kbky-radio\b/.test(css) && /\.kbky-panel\{/.test(css) && !/\.kbky-strip/.test(css))
  }

  globalThis.setTimeout = realTimeout
}

// ── a chat made for Kaby starts in DSH's ask mode, once (the person's own pick later is theirs) ──────────────
{
  ok('a chat is switched with DSH\'s own command, to the preset that asks', T.ASK_PRESET === 'workspace-write' && /\/permission '/.test(src))
  ok('it is applied only when the chat is made, never to an existing one', /made = true/.test(src) && /if \(made\) void askFirst\(sessionsSvc, sid\)/.test(src))
  const sent = []
  const live = { command: async (c) => { sent.push(c); return { ok: true, value: { matched: true } } } }
  ok('a materialized chat is switched and says so', (await T.askFirst({ binding: () => ({ session: live }) }, 'session-aaaaaaaa', 3, 1)) === true && sent.join() === '/permission workspace-write', sent)
  let n = 0
  ok('a chat that is not materialized yet is tried again, then switched', (await T.askFirst({ binding: () => (++n < 3 ? undefined : { session: live }) }, 'session-aaaaaaaa', 6, 1)) === true && n === 3, n)
  ok('a chat that never materializes ends false and throws nothing', (await T.askFirst({ binding: () => undefined }, 'session-aaaaaaaa', 3, 1)) === false)
  ok('a host with no such command (matched false) or a refusal ends false', (await T.askFirst({ binding: () => ({ session: { command: async () => ({ ok: true, value: { matched: false } }) } }) }, 's', 2, 1)) === false && (await T.askFirst({ binding: () => ({ session: { command: async () => ({ ok: false, error: { code: 'x' } }) } }) }, 's', 2, 1)) === false)
  ok('a service that throws is survived', (await T.askFirst({ binding: () => { throw new Error('boom') } }, 's', 2, 1)) === false)
}

// ── Kaby's chat is reopened, not made again: a list that has not arrived yet says nothing about which chats exist ──
{
  const realFetch = globalThis.fetch
  const realTimer = globalThis.setTimeout
  globalThis.setTimeout = (fn) => realTimer(fn, 0) // every wait passes at once
  const POINTED = 'session-kaby-known'
  const LOADING = { ids: [], byId: {}, phase: 'pending' }
  const listed = (...ids) => ({ ids, byId: Object.fromEntries(ids.map((id) => [id, { id }])), phase: 'ready' })
  const folders = (...ids) => ({ phase: 'ready', items: [{ workspaceId: 'ws-kaby', sessionIds: ids }] })
  const NO_FOLDERS = { phase: 'pending', items: [] }
  /** A store that shows `early` for its first `looks` reads, then `then`. */
  const late = (looks, early, then) => { let n = 0; return () => (n++ < looks ? early : then) }
  const always = (v) => () => v
  const KNOWN = { ok: true, sessionId: POINTED, cwd: '/home/x/kyby' }
  /** One page load: what the engine's two lists show, what the host says of the pointer (null: the read fails), and what openChat then does. */
  const pageLoad = async ({ sessions, workspaces, pointer = KNOWN }) => {
    const page = captured.factory((n) => (n === 'react' ? React : undefined))
    const made = []; const opened = []; const written = []
    globalThis.fetch = async (url, opts) => {
      if (opts && opts.method === 'POST') { written.push(JSON.parse(opts.body)); return { ok: true, json: async () => ({ ok: true }) } }
      return { ok: pointer !== null, json: async () => pointer }
    }
    const services = {
      sessions: { list: { getSnapshot: sessions }, create: async (o) => { made.push(o); return 'session-new' }, binding: () => ({ session: { command: async () => ({ ok: true, value: { matched: true } }) } }) },
      uiWorkspace: { openSession: (sid) => { opened.push(sid) }, workspaces: { list: { getSnapshot: workspaces } } },
      workspaces: { create: async () => ({ workspaceId: 'ws-kaby' }), rename: async () => {} },
    }
    page.apply({ effect: () => {}, get: (n) => services[n], slots: { inject: () => {}, register: () => {} } })
    const done = await globalThis.window.__KB_KYBER__.openChat()
    return { done, made, opened, written, page }
  }
  const reopened = (r) => r.done === true && r.made.length === 0 && r.written.length === 0 && r.opened.join() === POINTED
  const untouched = (r) => r.done === false && r.made.length === 0 && r.written.length === 0 && r.opened.length === 0
  const said = (r) => JSON.stringify({ done: r.done, made: r.made.length, written: r.written, opened: r.opened })

  let r = await pageLoad({ sessions: late(5, LOADING, listed(POINTED)), workspaces: always(folders(POINTED)) })
  ok('the chat list arrives late: Kaby\'s chat is waited for and reopened, none is made', reopened(r), said(r))
  r = await pageLoad({ sessions: always(listed(POINTED)), workspaces: late(5, NO_FOLDERS, folders(POINTED)) })
  ok('the workspace list arrives late: the same', reopened(r), said(r))
  r = await pageLoad({ sessions: always(LOADING), workspaces: always(folders()) })
  ok('a chat list that never arrives: the opening fails, no chat is made and the pointer is not moved', untouched(r), said(r))
  r = await pageLoad({ sessions: always(listed(POINTED)), workspaces: always(folders(POINTED)), pointer: null })
  ok('the pointer cannot be read (cut link): no chat is made and the pointer is not moved', untouched(r), said(r))
  r = await pageLoad({ sessions: always(listed(POINTED)), workspaces: always(folders(POINTED)), pointer: { ok: false, error: 'folder_failed' } })
  ok('the host cannot say which chat is Kaby\'s: the same', untouched(r), said(r))
  r = await pageLoad({ sessions: always(listed('session-other')), workspaces: always(folders('session-other')) })
  ok('the pointed chat is gone from a list that has arrived: one is made, remembered and opened', r.done === true && r.made.length === 1 && r.written.length === 1 && r.written[0].sessionId === 'session-new' && r.opened.join() === 'session-new', said(r))
  r = await pageLoad({ sessions: always(listed()), workspaces: always(folders()), pointer: { ok: true, sessionId: null, cwd: '/home/x/kyby' } })
  ok('the first time (no pointer yet): one is made in Kaby\'s workspace', r.done === true && r.made.length === 1 && r.made[0].workspaceId === 'ws-kaby', said(r))
  r = await pageLoad({ sessions: always({ byId: { [POINTED]: {} } }), workspaces: always({ items: [{ sessionIds: [POINTED] }] }) })
  ok('an engine whose lists say no phase is taken as loaded', reopened(r), said(r))

  const readyWith = async (sessions, workspaces) => (await pageLoad({ sessions: always(sessions), workspaces: always(workspaces) })).page.__test.shellReady()
  ok('the shell is not ready while either list is still on its way', (await readyWith(LOADING, folders())) === false && (await readyWith(listed(), NO_FOLDERS)) === false && (await readyWith(listed(), folders())) === true)

  r = await pageLoad({ sessions: always(listed(POINTED)), workspaces: always(folders(POINTED)) })
  globalThis.fetch = async () => ({ ok: false, json: async () => null })
  const answered = await r.page.__test.actions.readSessionPointer()
  ok('a read that fails keeps what was known, and says it could not tell', answered === undefined && r.page.__test.state.kybySid === POINTED && r.page.__test.state.kybyCwd === '/home/x/kyby', { answered, sid: r.page.__test.state.kybySid })

  globalThis.fetch = realFetch
  globalThis.setTimeout = realTimer
}

// the amber of a warning LINE must not win over the chip in the title (UJ-49: « Beta » read 2.44:1): the line is a direct child of the text block, the chip is not
ok('the warning line colour only reaches the line under the name, not a chip inside the title', /\.kbky-ta>span\.warn\{color:var\(--dsw-alias-state-warn-label/.test(src) && !/\.kbky-ta span\.warn\{/.test(src))

// ── Kybernos Connect, « on this computer »: a list by app on the left, the chosen one's settings on the right; BotFather a click or a scan away, a paste that links ──
{
  const expand = (n) => {
    if (n === null || n === undefined || n === false || n === true) return []
    if (Array.isArray(n)) return n.flatMap(expand)
    if (typeof n === 'string' || typeof n === 'number') return [String(n)]
    if (typeof n.type === 'function') return expand(n.type(Object.assign({}, n.props, { children: n.kids.length === 1 ? n.kids[0] : n.kids })))
    if (n.type === 'fragment') return n.kids.flatMap(expand)
    return [{ tag: n.type, props: n.props || {}, kids: n.kids.flatMap(expand) }]
  }
  const walk = (n, out = []) => { if (typeof n === 'string') return out; out.push(n); n.kids.forEach((k) => walk(k, out)); return out }
  const all = (tree) => tree.flatMap((n) => walk(n))
  const one = (tree, kb) => all(tree).find((n) => n.props['data-kb'] === kb)
  const textOf = (n) => (typeof n === 'string' ? n : n.kids.map(textOf).join(' ')).replace(/\s+/g, ' ').trim()
  const QR = { size: 21, modules: Array.from({ length: 21 }, () => '101010101010101010101') }
  // The page's state lives in the store (`state.lc`): each case sets what it needs and draws the page.
  const render = (o, view) => { Object.assign(T.state.lc, { list: [], agents: AGENTS }, T.lc0(), o); return expand(T.views.LocalConnect({ view: view === undefined ? null : view })) }
  const AGENTS = [{ id: 'support', name: 'Équipe Support', members: 3, color: '#1f7a6d' }, { id: 'sales', name: 'Vente', members: 1 }]
  const rowsOf = (tree) => all(tree).filter((n) => n.props['data-kb'] === 'kybernos-kyber-lc-item')
  /** Presses something and gives what was sent, the host answering with `list`. */
  const sentBy = async (fn, back) => {
    const out = []
    const real = globalThis.fetch
    globalThis.fetch = async (url, opts) => { const body = opts && opts.body ? JSON.parse(opts.body) : null; if (body !== null) out.push({ url: String(url), body }); return { ok: true, json: async () => Object.assign({ ok: true, opened: true }, back) } }
    try { await fn(); for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)) } finally { globalThis.fetch = real }
    return out
  }
  const TG_NEW = { id: 'tg-a', kind: 'telegram', agent: 'kaby', state: 'off', error: '', bot: null, owner: null, father: 'https://t.me/BotFather', fatherQr: QR }
  const TG_WAIT = { id: 'tg-b', kind: 'telegram', agent: 'support', agentName: 'Équipe Support', state: 'waiting_owner', error: '', bot: 'ShopBot', owner: null, father: 'https://t.me/BotFather', fatherQr: QR, botUrl: 'https://t.me/ShopBot?start=kaby', botQr: QR }
  const WA_READY = { id: 'wa-c', kind: 'whatsapp', agent: 'kaby', state: 'ready', error: '', me: '+33733333333', qr: null, code: null }

  const empty = render({})
  ok('no connection yet: one sentence and one button, « Nouvelle connexion »', /Aucune connexion pour l’instant/.test(textOf(one(empty, 'kybernos-kyber-lc-empty'))) && textOf(one(empty, 'kybernos-kyber-lc-new')) === 'Nouvelle connexion' && one(empty, 'kybernos-kyber-lc-panel') === undefined)
  await one(empty, 'kybernos-kyber-lc-new').props.onClick()
  ok('the button opens the side panel', T.state.lc.panel === 'new')
  const picking = render({ panel: 'new' })
  const pick = (k) => one(picking, 'kybernos-kyber-lc-add-' + k)
  ok('« New connection » offers each kind with its logo; WeChat and iMessage are words, not buttons', ['telegram', 'whatsapp', 'mail', 'phone'].every((k) => pick(k).tag === 'button' && all([pick(k)]).some((n) => n.tag === 'svg')) && pick('wechat').tag === 'span' && /iMessage \(Réservé aux Mac\)/.test(textOf(pick('imessage'))))
  ok('without kybernos-mobile and kybernos-door there is no phone, browser or Kaby MCP line', pick('kabyapp') === undefined && pick('browser') === undefined && pick('mcp') === undefined && one(picking, 'kybernos-kyber-lc-remote-tag') === undefined)
  pick('mail').props.onClick()
  ok('a line opens its own panel, and « back » returns to the choice', T.state.lc.panel === 'mail' && T.state.lc.via === 'new')
  const ordering = render({ panel: 'mail', via: 'new' })
  ok('E-mail says it is ordered in My account, with the button that goes there', /@kaby\.app/.test(textOf(one(ordering, 'kybernos-kyber-lc-order'))) && one(ordering, 'kybernos-kyber-lc-back') !== undefined)
  const posted = (await sentBy(() => one(ordering, 'kybernos-kyber-lc-order-go').props.onClick())).concat(await sentBy(() => one(render({ panel: 'phone' }), 'kybernos-kyber-lc-order-go').props.onClick()))
  ok('the button opens the account on its own page: E-mail on « email », Phone on « phone » (the server\'s sections)', posted.length === 2 && posted[0].url === '/kybernos-cloud/console/link' && posted[0].body.section === 'email' && posted[1].body.section === 'phone', JSON.stringify(posted))

  // Telegram or WhatsApp: Kaby's own, or one of the person's
  const which = render({ panel: 'tg', via: 'new' })
  ok('Telegram asks which bot: Kaby\'s (greyed until the account answers) or one of yours', one(which, 'kybernos-kyber-lc-kaby').props.disabled === true && one(which, 'kybernos-kyber-lc-own').props.disabled === false && /Un agent|un agent ou une équipe/.test(textOf(one(which, 'kybernos-kyber-lc-own'))))
  ok('signed out it says to sign in first, with the button', one(render({ panel: 'wa' }, { kind: 'signedOut' }), 'kybernos-kyber-lc-signin2') !== undefined)
  let sent = await sentBy(() => one(which, 'kybernos-kyber-lc-own').props.onClick(), { id: 'tg-new', list: [Object.assign({}, TG_NEW, { id: 'tg-new' })] })
  ok('« A bot of yours » asks the host for one and opens it', sent.length === 1 && sent[0].body.add === 'telegram' && T.state.lc.panel === 'tg-new' && T.state.lc.fresh === 'tg-new', JSON.stringify(sent))
  render({ panel: 'tg', list: [TG_NEW] })
  sent = await sentBy(() => one(render({ panel: 'tg', list: [TG_NEW] }), 'kybernos-kyber-lc-own').props.onClick())
  ok('a bot added before and never linked is taken back instead of a second one', sent.length === 0 && T.state.lc.panel === 'tg-a')
  sent = await sentBy(() => one(render({ panel: 'wa', from: 'support' }), 'kybernos-kyber-lc-own').props.onClick(), { id: 'wa-new', list: [Object.assign({}, WA_READY, { id: 'wa-new', state: 'off', me: null })] })
  ok('opened from an agent\'s page, the new connection is that agent\'s from the start', sent.length === 2 && sent[0].body.add === 'whatsapp' && sent[1].body.id === 'wa-new' && sent[1].body.agent === 'support', JSON.stringify(sent))
  const forTeam = render({ panel: 'new', from: 'support' })
  ok('there it only offers what a team can answer, under its name', /Nouvelle connexion pour Équipe Support/.test(textOf(one(forTeam, 'kybernos-kyber-lc-panel'))) && one(forTeam, 'kybernos-kyber-lc-add-telegram') !== undefined && one(forTeam, 'kybernos-kyber-lc-add-mail') === undefined && one(render({ panel: 'tg', from: 'support' }), 'kybernos-kyber-lc-kaby').props.disabled === true)

  // the list
  const list = [TG_NEW, TG_WAIT, WA_READY]
  const view = render({ list })
  const items = rowsOf(view)
  ok('one row a connection: its logo, its name, who answers, where it stands', items.length === 2 && textOf(items[0]).startsWith('@ShopBot') && /Équipe Support À régler$/.test(textOf(items[0])) && textOf(items[1]).startsWith('+33733333333') && /Kaby Connectée$/.test(textOf(items[1])) && items.every((b) => all([b]).some((n) => n.tag === 'svg')), items.map(textOf))
  ok('one never linked is not a row: a line above says so, to finish or remove it', /1 bot Telegram pas terminé/.test(textOf(one(view, 'kybernos-kyber-lc-drafts'))))
  one(view, 'kybernos-kyber-lc-drafts-go').props.onClick()
  ok('« Terminer » opens it on its steps', T.state.lc.panel === 'tg-a' && T.state.lc.fresh === 'tg-a')
  sent = await sentBy(() => one(view, 'kybernos-kyber-lc-drafts-remove').props.onClick(), { list: [TG_WAIT, WA_READY] })
  ok('« Supprimer » removes only those never linked', sent.length === 1 && sent[0].body.id === 'tg-a' && sent[0].body.remove === true, JSON.stringify(sent))
  ok('one that was linked keeps its row and its name once disconnected', textOf(rowsOf(render({ list: [Object.assign({}, TG_NEW, { was: '@OldBot' })] }))[0]).startsWith('@OldBot') && T.lcDraft(TG_NEW) === true && T.lcDraft(Object.assign({}, TG_NEW, { was: '@OldBot' })) === false)
  items[1].props.onClick()
  ok('a press on a row opens it in the side panel', T.state.lc.panel === 'wa-c' && one(render({ list, panel: 'wa-c' }), 'kybernos-kyber-lc-panel').props.role === 'dialog')
  ok('a panel whose connection is gone is not drawn', one(render({ list, panel: 'tg-gone' }), 'kybernos-kyber-lc-panel') === undefined)

  // a new bot
  const making = render({ list, panel: 'tg-a', fresh: 'tg-a' })
  const father = one(making, 'kybernos-kyber-own-father')
  ok('a new bot: BotFather is one click away (a link, in a new tab) and one scan away', father !== undefined && father.tag === 'a' && father.props.href === 'https://t.me/BotFather' && father.props.target === '_blank' && one(making, 'kybernos-kyber-qr') !== undefined)
  ok('it shows the step it is at, and nothing to settle yet', one(making, 'kybernos-kyber-lc-steps').props['aria-label'] === 'Étape 1 sur 3' && one(making, 'kybernos-kyber-lc-agent') === undefined)
  const field = one(making, 'kybernos-kyber-own-token')
  ok('the token field reads a paste before the field glues its lines together', field !== undefined && typeof field.props.onPaste === 'function')
  const TOK = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw1'
  const answer = 'Done! Congratulations on your new bot. You will find it at t.me/MonKabyBot.\nUse this token to access the HTTP API:\n' + TOK + '\nKeep your token secure and store it safely'
  ok('BotFather\'s whole answer gives its token', T.ownTokenIn(answer) === TOK)
  ok('the token alone too, and nothing from a text with no token', T.ownTokenIn(' ' + TOK + ' ') === TOK && T.ownTokenIn('hello t.me/MonKabyBot 12:ab') === '')
  let prevented = false
  sent = await sentBy(() => field.props.onPaste({ clipboardData: { getData: () => answer }, preventDefault: () => { prevented = true } }), { list })
  ok('pasting BotFather\'s answer links this bot at once, with the token only', prevented && sent.length === 1 && sent[0].url === '/kybernos-kyber/local/connections' && sent[0].body.token === TOK && sent[0].body.id === 'tg-a' && T.state.lc.token === '', JSON.stringify(sent.map((x) => Object.keys(x.body))))
  let kept = false
  sent = await sentBy(() => field.props.onPaste({ clipboardData: { getData: () => 'just some words' }, preventDefault: () => { kept = true } }), { list })
  ok('a paste with no token is left to the field, nothing sent', !kept && sent.length === 0)
  const waiting = render({ list, panel: 'tg-b' })
  const open = one(waiting, 'kybernos-kyber-own-open')
  ok('linked, waiting for its owner: the bot is one tap away, Start sends /start', open !== undefined && open.tag === 'a' && open.props.href === 'https://t.me/ShopBot?start=kaby')

  // who answers
  const wa = render({ list, panel: 'wa-c' })
  ok('a linked number says who it answers and can be disconnected', /répond, à toi seul/.test(textOf(one(wa, 'kybernos-kyber-lc-detail'))) && textOf(one(wa, 'kybernos-kyber-lc-off')) === 'Déconnecter')
  ok('it says who answers here, with « Changer »', /^Kaby répond ici/.test(textOf(one(wa, 'kybernos-kyber-lc-agent'))) && textOf(one(wa, 'kybernos-kyber-lc-agent-change')) === 'Changer')
  one(wa, 'kybernos-kyber-lc-agent-change').props.onClick()
  ok('« Changer » asks who', T.state.lc.who === true)
  const asking = render({ list, panel: 'wa-c', who: true, pick: 'support' })
  ok('Kaby, then every agent and team by its name; the pick is marked, one at a time', all([one(asking, 'kybernos-kyber-lc-who')]).filter((n) => n.props.role === 'radio').map((n) => textOf(n) + ' ' + n.props['aria-checked']).join('|') === 'K Kaby Ton assistant, par défaut false|É Équipe Support Équipe de 3 true|V Vente Un agent false', all([one(asking, 'kybernos-kyber-lc-who')]).filter((n) => n.props.role === 'radio').map(textOf))
  sent = await sentBy(() => one(asking, 'kybernos-kyber-lc-who-save').props.onClick(), { list })
  ok('« Enregistrer » gives the connection to it, and says so', sent.length === 1 && sent[0].body.id === 'wa-c' && sent[0].body.agent === 'support' && T.state.lc.who === false && T.state.lc.said === 'Équipe Support répond ici maintenant.', JSON.stringify([sent, T.state.lc.said]))
  sent = await sentBy(() => one(render({ list, panel: 'wa-c', who: true }), 'kybernos-kyber-lc-who-save').props.onClick(), { list })
  ok('saving the one already there sends nothing', sent.length === 0)
  const fresh = render({ list, panel: 'wa-c', fresh: 'wa-c' })
  ok('a connection just linked asks who answers as its last step', one(fresh, 'kybernos-kyber-lc-who') !== undefined && one(fresh, 'kybernos-kyber-lc-steps').props['aria-label'] === 'Étape 4 sur 4' && textOf(one(fresh, 'kybernos-kyber-lc-who-save')) === 'Terminer')
  const orphan = render({ list: [Object.assign({}, WA_READY, { agent: 'gone', agentGone: true })], panel: 'wa-c' })
  ok('an agent that was deleted: the row says Kaby, the panel says why', /Kaby Connectée$/.test(textOf(rowsOf(orphan)[0])) && /n’existe plus : Kaby répond à sa place/.test(textOf(one(orphan, 'kybernos-kyber-lc-agent'))))
  ok('with no agent made yet it says where they are made', /Crée un agent ou une équipe/.test(textOf(one(render({ list, agents: [], panel: 'wa-c', who: true }), 'kybernos-kyber-lc-panel'))))
  const adv = all([one(wa, 'kybernos-kyber-lc-detail')]).find((n) => n.tag === 'details')
  const fs = adv && all([adv]).find((n) => n.tag === 'fieldset')
  ok('« Where it runs » is folded, greyed, on « this computer »', adv !== undefined && fs.props.disabled === true && all([fs]).filter((n) => n.tag === 'input' && n.props.checked === true).length === 1 && /Sur cet ordinateur/.test(textOf(fs)))

  // pause, disconnect, remove
  const sw = one(wa, 'kybernos-kyber-lc-mute-switch')
  ok('J.14: a linked number has its own « messages » switch, on, apart from « Déconnecter »', sw !== undefined && sw.props['aria-checked'] === 'true' && /Actifs/.test(textOf(one(wa, 'kybernos-kyber-lc-mute'))))
  sent = await sentBy(() => sw.props.onClick(), { list })
  ok('J.14: turning it off pauses that connection only (one POST, muted: true), and does not unlink it', sent.length === 1 && sent[0].body.id === 'wa-c' && sent[0].body.muted === true && sent[0].body.off === undefined, JSON.stringify(sent))
  const mutedView = render({ list: [TG_WAIT, Object.assign({}, WA_READY, { muted: true })], panel: 'wa-c' })
  ok('J.14: a paused number says so in its panel (switch off, what it means) and in the list', one(mutedView, 'kybernos-kyber-lc-mute-switch').props['aria-checked'] === 'false' && /n’est pas lu/.test(textOf(one(mutedView, 'kybernos-kyber-lc-mute'))) && /En pause$/.test(textOf(rowsOf(mutedView)[1])))
  ok('J.14: a bot still waiting for its owner has no « messages » switch yet', one(waiting, 'kybernos-kyber-lc-mute') === undefined)
  sent = await sentBy(() => one(wa, 'kybernos-kyber-lc-off').props.onClick(), { list })
  ok('« Déconnecter » unlinks and says the connection stays in the list', sent.length === 1 && sent[0].body.off === true && /reste dans la liste/.test(T.state.lc.said))
  one(render({ list, panel: 'wa-c' }), 'kybernos-kyber-lc-remove').props.onClick()
  const confirming = render({ list, panel: 'wa-c', confirm: true })
  ok('removing asks first, saying what is erased, and can be cancelled', /effacés de cet ordinateur/.test(textOf(one(confirming, 'kybernos-kyber-lc-confirm'))) && one(confirming, 'kybernos-kyber-lc-remove-no') !== undefined)
  sent = await sentBy(() => one(confirming, 'kybernos-kyber-lc-remove-yes').props.onClick(), { list: [] })
  ok('« yes » removes it and closes the panel', sent.length === 1 && sent[0].body.remove === true && T.state.lc.panel === '')
  globalThis.fetch = async () => ({ ok: false, json: async () => ({ ok: false, error: 'already_linked' }) })
  render({ list, panel: 'tg-a', fresh: 'tg-a', token: TOK })
  await one(expand(T.views.LocalConnect({ view: null })), 'kybernos-kyber-own-link').props.onClick()
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r))
  ok('a refusal of the host is said in words, on the panel', T.state.lc.err === 'lcTwin' && one(expand(T.views.LocalConnect({ view: null })), 'kybernos-kyber-own-error') !== undefined, T.state.lc.err)
  ok('the row names: a bot by its @, a new one by what it will be', T.lcName(TG_NEW) === 'Nouveau bot Telegram' && T.lcName(TG_WAIT) === '@ShopBot' && T.lcName({ kind: 'whatsapp', me: null }) === 'Nouveau numéro WhatsApp')
  ok('the states: connected, paused, to set up, disconnected (by the person, or from the phone), offline, a problem', [WA_READY, Object.assign({}, WA_READY, { muted: true }), TG_WAIT, TG_NEW, Object.assign({}, TG_NEW, { was: '@x' }), { state: 'error', error: 'logged_out' }, { state: 'error', error: 'network' }, { state: 'error' }].map((c) => T.lcStatus(c).join(' ')).join('|') === 'ok Connectée|wait En pause|wait À régler|off À régler|off Déconnectée|err Déconnectée|off Hors ligne|err Problème', [WA_READY, TG_WAIT, TG_NEW].map((c) => T.lcStatus(c).join(' ')))

  // The activity fold: its sentence, the chart by day or week, by agent; then search, filters and « show more » once the list is long.
  const day = (k) => new Date(Date.now() - k * 86400000).toISOString().slice(0, 10)
  const counted = [
    Object.assign({}, WA_READY, { counts: { [day(0)]: 4, [day(1)]: 2, [day(10)]: 7 } }),
    Object.assign({}, TG_WAIT, { counts: { [day(0)]: 1, [day(6)]: 3 } }),
    Object.assign({}, TG_NEW, { counts: {} }),
  ]
  const week = T.lcSeries(counted, 'w', Date.now())
  ok('7 days: one bar a day, today last, stacked by app', week.length === 7 && week[6].total === 5 && week[6].parts.whatsapp === 4 && week[6].parts.telegram === 1 && week[5].total === 2 && week[0].total === 3, JSON.stringify(week.map((b) => b.total)))
  const month = T.lcSeries(counted, 'm', Date.now())
  ok('4 weeks: one bar a week, the newest ends today', month.length === 4 && month[3].total === 10 && month[2].total === 7 && month[0].total === 0, JSON.stringify(month.map((b) => b.total)))
  const by = T.lcByAgent(counted, 'w', Date.now())
  ok('by agent: who answered how much, biggest first, the silent ones left out', by.length === 2 && by[0].name === 'Kaby' && by[0].n === 6 && by[1].name === 'Équipe Support' && by[1].n === 4, JSON.stringify(by))
  const dash = render({ list: counted })
  ok('the fold says the 7 days and today without being opened; inside, the connections and who answers', one(dash, 'kybernos-kyber-lc-dash').tag === 'details' && textOf(one(dash, 'kybernos-kyber-lc-tile-msgs')) === '10 échanges en 7 jours · 5 aujourd’hui' && textOf(one(dash, 'kybernos-kyber-lc-tile-conn')) === '1 connectées · 1 à régler' && /Répondent : Kaby, Équipe Support$/.test(textOf(one(dash, 'kybernos-kyber-lc-tile-agents'))), ['msgs', 'conn', 'agents'].map((k) => textOf(one(dash, 'kybernos-kyber-lc-tile-' + k))))
  const bars = all(dash).filter((n) => n.props['data-kb'] === 'kybernos-kyber-lc-bar')
  ok('seven bars, each focusable and saying its total', bars.length === 7 && bars.every((b) => b.props.tabIndex === 0 && /échanges$/.test(b.props['aria-label'])))
  ok('no figure until the pointer is on a bar', one(dash, 'kybernos-kyber-lc-tip') === undefined && typeof bars[6].props.onMouseEnter === 'function')
  ok('days or weeks', one(dash, 'kybernos-kyber-lc-period-w').props['aria-pressed'] === 'true' && one(dash, 'kybernos-kyber-lc-period-m') !== undefined)
  {
    const real = React.useState
    React.useState = (v) => [v === -1 ? 6 : v, () => {}]
    const tip = one(render({ list: counted }), 'kybernos-kyber-lc-tip')
    React.useState = real
    ok('on a bar: its day, its total and each app\'s number', tip !== undefined && /5/.test(textOf(tip)) && /Telegram 1/.test(textOf(tip)) && /WhatsApp 4/.test(textOf(tip)), tip && textOf(tip))
  }
  const quiet = render({ list: [WA_READY] })
  ok('nothing counted yet: the chart says when it will fill', one(quiet, 'kybernos-kyber-lc-nomsg') !== undefined && one(quiet, 'kybernos-kyber-lc-agents') === undefined)
  ok('a short list has no search, filter or « more »', one(view, 'kybernos-kyber-lc-search') === undefined && one(view, 'kybernos-kyber-lc-more') === undefined)
  const many = Array.from({ length: 9 }, (_, i) => Object.assign({}, i % 3 === 0 ? WA_READY : TG_WAIT, { id: (i % 3 === 0 ? 'wa-' : 'tg-') + i, me: '+3361111111' + i, bot: 'Bot' + i, agent: i === 4 ? 'compta' : 'kaby', agentName: undefined }))
  const long = render({ list: many })
  ok('a long list: a search, a filter per app with its count, the first ' + T.LC_PER + ' and « Voir 3 de plus »', one(long, 'kybernos-kyber-lc-search') !== undefined && textOf(one(long, 'kybernos-kyber-lc-filter-whatsapp')) === 'WhatsApp 3' && textOf(one(long, 'kybernos-kyber-lc-filter-telegram')) === 'Telegram 6' && textOf(one(long, 'kybernos-kyber-lc-more')) === 'Voir 3 de plus' && rowsOf(long).length === 6)
  one(long, 'kybernos-kyber-lc-more').props.onClick()
  ok('« more » shows the rest', T.state.lc.all === true && rowsOf(render({ list: many, all: true })).length === 9)
  ok('the search reads names, numbers and agents', T.lcFilter(many, 'all', 'compta').length === 1 && T.lcFilter(many, 'all', 'bot1').length === 1 && T.lcFilter(many, 'whatsapp', '+33611').length === 3 && T.lcFilter(many, 'todo', '').length === 6)
  const nothing = render({ list: many, query: 'zzz' })
  ok('a search with no answer says so, and the search stays', one(nothing, 'kybernos-kyber-lc-none') !== undefined && one(nothing, 'kybernos-kyber-lc-search') !== undefined && one(nothing, 'kybernos-kyber-lc-more') === undefined)

  const keptRemote = T.state.remote
  // The devices that open this computer: lines of « New connection », drawn by kybernos-mobile's own cards (seam v3); a linked phone is a row of the list.
  const Phone = () => null
  const Browsers = () => null
  const PhoneState = () => null
  globalThis.window.__KB_REMOTE_UI__ = { version: 3, Devices: () => null, Phone, Browsers, PhoneState }
  T.state.remote = { ok: true, available: true, enabled: true, configured: true, entitled: true, pairing: null, devices: [] }
  const devs = render({ panel: 'new' })
  ok('with kybernos-mobile, the phone and another browser are offered; no phone linked, no row', one(devs, 'kybernos-kyber-lc-add-kabyapp') !== undefined && one(devs, 'kybernos-kyber-lc-add-browser') !== undefined && rowsOf(devs).length === 0)
  const word = (o) => { T.state.remote = Object.assign({}, T.state.remote, { enabled: true, entitled: true, devices: [{ id: 'd1', label: 'iPhone', online: true }] }, o); const row = rowsOf(render({}))[0]; return row.props['data-id'] + ' ' + textOf(row).split('Kaby ').pop() }
  ok('a linked phone is one row, with its state: connected, offline, off, not in the plan', [word({}), word({ devices: [{ id: 'd1', online: false }] }), word({ enabled: false }), word({ entitled: false })].join('|') === 'app Connectée|app Hors ligne|app Désactivé|app Hors de ton offre', [word({}), word({ entitled: false })])
  T.state.remote = keptRemote
  const opened = render({ panel: 'app', via: 'new' })
  ok('its panel is the phone link card of kybernos-mobile, with a way back and a way out', one(opened, 'kybernos-kyber-lc-panel').props['data-panel'] === 'app' && one(opened, 'kybernos-kyber-lc-panel-close') !== undefined && one(opened, 'kybernos-kyber-lc-back') !== undefined)
  ok('a panel whose bundle is not loaded says so', /n’est pas chargé ici/.test(textOf(one(render({ panel: 'mcp' }), 'kybernos-kyber-lc-panel'))))
  delete globalThis.window.__KB_REMOTE_UI__
  render({ list: null })
}

// The page was redrawn as a list and a side panel (2026-12-23): nothing one could press or read on the page before may be lost. These are the hooks of the last
// version with the tiles; its three pager hooks became « lc-more ».
{
  const BEFORE = `account bot cancel chan-whatsapp code code-box code-copy code-text column column-note column-rights column-tag computer computer-error computer-fold
    computer-state connect face lc-add lc-add- lc-agent lc-agents lc-bar lc-confirm lc-dash lc-detail lc-empty lc-filter- lc-item lc-mute lc-mute-switch
    lc-nomsg lc-none lc-off lc-order lc-order-go lc-panel lc-panel-close lc-period- lc-remote-tag lc-remove lc-remove-yes lc-search lc-tg-setup
    lc-tile-agents lc-tile-conn lc-tile-msgs lc-tip left local local-line open open-app openchat owa-code owa-code-value owa-go owa-panel owa-qr
    own-checking own-error own-father own-link own-open own-start own-token page pane pcopen pick portrait qr refresh retry row-computer row-remote
    set-computer set-remote set-telegram short-steps sleep status-list stuck styles telegram tg-disconnect tg-disconnect-btn tg-mute-open tg-reconnect
    tg-row tg-switch tg-switch-server unlink-no unlink-yes upgrade upsell wa- wa-disconnect-btn wake whatsapp whatsapp-switch`.split(/\s+/)
  const lost = BEFORE.filter((k) => !src.includes("'kybernos-kyber-" + k + "'"))
  ok('every button, switch and message of the page before is still there (' + BEFORE.length + ')', lost.length === 0, lost)
  ok('no string is left that nothing draws', Object.keys(T.S).filter((k) => /^lc/.test(k) && !/^lcDrafts/.test(k) && src.split(k).length < 3).length === 0, Object.keys(T.S).filter((k) => /^lc/.test(k) && src.split(k).length < 3))
}

{
  // Browser-side Connect seam (V6-B1): apply() publishes globalThis[Symbol.for('kybernos.connect')] backed by /kybernos-kyber/local/connections.
  const SEAM = Symbol.for('kybernos.connect')
  const prevSeam = globalThis[SEAM]
  const prevFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    if (init && init.method === 'POST') return { ok: true, status: 200, async json () { return { ok: true, list: [] } } }
    return { ok: true, status: 200, async json () { return { ok: true, list: [{ id: 'tg-1', kind: 'telegram', bot: 'mybot', agent: 'kaby' }, { id: 'wa-1', kind: 'whatsapp', me: '+3361234', agent: 'sales' }] } } }
  }
  const cleanups = []
  const fakeCtx = {
    slots: { inject: () => () => {}, register: () => () => {} },
    get: () => null,
    effect: (fn) => { const off = fn(); if (typeof off === 'function') cleanups.push(off) },
  }
  plugin.apply(fakeCtx)
  const seam = globalThis[SEAM]
  ok('V6-B1: apply() publishes globalThis[Symbol.for("kybernos.connect")] with list and setAgent', seam !== undefined && seam !== null && typeof seam.list === 'function' && typeof seam.setAgent === 'function')
  seam.add('sales')
  ok('add(agent) opens « New connection » for that agent', T.state.lc.panel === 'new' && T.state.lc.from === 'sales')
  const listed = await seam.list()
  ok('V6-B1: list() reads /kybernos-kyber/local/connections and formats telegram @bot and whatsapp labels', Array.isArray(listed) && listed.length === 2 && listed[0].label === '@mybot' && listed[0].agent === 'kaby' && listed[1].label === '+3361234' && listed[1].agent === 'sales', listed)
  const moved = await seam.setAgent('wa-1', 'kaby')
  const postCall = calls.find((c) => c.init && c.init.method === 'POST')
  ok('V6-B1: setAgent() posts { id, agent } to /kybernos-kyber/local/connections', moved.ok === true && postCall !== undefined && postCall.url === '/kybernos-kyber/local/connections' && JSON.parse(postCall.init.body).id === 'wa-1' && JSON.parse(postCall.init.body).agent === 'kaby', { moved, postCall })
  for (const off of cleanups) off()
  ok('V6-B1: effect cleanup removes the connect seam', globalThis[SEAM] === undefined)
  if (prevSeam !== undefined) globalThis[SEAM] = prevSeam
  globalThis.fetch = prevFetch
}

process.exit(fail > 0 ? 1 : 0)
