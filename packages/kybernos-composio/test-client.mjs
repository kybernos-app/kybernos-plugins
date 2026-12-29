// ═══════════════════════════════════════════════════════════════════════════
// Tests for kybernos-composio/client.js, outside a browser.
//
//   node test-client.mjs
//
// The client is a file in the DSH module-loader format (`window.__ModuleLoader__.load`).
// We give it a fake loader and a fake `react`, then reach its two PURE parts through
// the `composio` export:
//   - webUrl     : the one URL rule (absolute http(s) only);
//   - carteHtml  : the HTML of a chat card, built from `kybernos-carte` JSON that is
//                  MODEL OUTPUT, so every value in it is untrusted.
// Also covered: the stored authorization link (localStorage is not trusted either)
// and the embedded catalog logos, which are injected as raw HTML.
// ═══════════════════════════════════════════════════════════════════════════

let echecs = 0
const ok = (label, cond, detail) => {
  if (cond) console.log(`✓ ${label}`)
  else { console.error(`✗ ${label}${detail === undefined ? '' : ` — ${detail}`}`); echecs += 1 }
}

// ── load the client with a fake loader ──────────────────────────────────────
let definition = null
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } } }
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
}
await import(new URL('./client.js', import.meta.url).href)
ok('the client loads in the module-loader format', definition !== null && definition.id === '@local/kybernos-composio')
const fakeReact = { createElement: () => null }
const plugin = definition.factory((name) => { if (name === 'react') return fakeReact; throw new Error('unexpected require ' + name) })
const { webUrl, carteHtml, getLink, saveLink } = plugin.composio
ok('the pure URL rule and the card renderer are reachable', typeof webUrl === 'function' && typeof carteHtml === 'function')
if (typeof webUrl !== 'function' || typeof carteHtml !== 'function') { console.error('\n✗ cannot continue'); process.exit(1) }

// A card's action is the only `<a class="kbcp-carte-action"`; the optional
// "all connectors" link has its own class and is not part of these checks.
const ACTION_LINK = /<a class="kbcp-carte-action"/
const carte = (actionUrl, extra) => carteHtml(Object.assign({ titre: 'T', actionLabel: 'Open it', actionUrl: actionUrl }, extra || {}))
const hrefOf = (html) => { const m = /<a class="kbcp-carte-action" href="([^"]*)"/.exec(html); return m === null ? null : m[1] }

// ── card action: what must NOT become a link ────────────────────────────────
const refused = [
  ['javascript: URL', 'javascript:alert(1)'],
  ['JAVASCRIPT: in capitals', 'JAVASCRIPT:alert(document.cookie)'],
  ['javascript: after a leading space', '  javascript:alert(1)'],
  ['javascript: with a tab inside the scheme', 'java\tscript:alert(1)'],
  ['javascript: with a newline inside the scheme', 'java\nscript:alert(1)'],
  ['data: URL', 'data:text/html,<script>alert(1)</script>'],
  ['data: URL, base64', 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='],
  ['vbscript: URL', 'vbscript:msgbox(1)'],
  ['file: URL', 'file:///etc/passwd'],
  ['blob: URL', 'blob:https://example.com/1234'],
  ['ftp: URL', 'ftp://example.com/x'],
  ['relative path', '/settings/keys'],
  ['relative path without a slash', 'settings/keys'],
  ['protocol-relative URL', '//evil.example/x'],
  ['bare host', 'example.com'],
  ['malformed https URL', 'https://'],
  ['malformed https URL with a bad port', 'https://example.com:notaport/x'],
  ['malformed https URL with a space in the host', 'https://exa mple.com/x'],
  ['scheme only', 'https:'],
  ['upper-case KB: (the click listener matches lowercase only)', 'KB:accept:hello'],
  ['empty string', ''],
  ['a number', 123],
  ['an object', { href: 'https://example.com' }],
  ['an array', ['https://example.com']],
  ['null', null],
  ['undefined', undefined],
]
for (const [label, value] of refused) {
  const html = carte(value)
  ok(`card: ${label} is not an <a>`, ACTION_LINK.test(html) === false && /href="\s*(javascript|data|vbscript):/i.test(html) === false, html.slice(-120))
  ok(`card: ${label} still shows the label as plain text`, html.includes('<span class="kbcp-carte-ghost">Open it</span>'))
}

// ── card action: what must become a link ────────────────────────────────────
{
  const html = carte('https://example.com/connect?a=1&b=2')
  ok('card: an https URL is an <a>', ACTION_LINK.test(html))
  ok('card: the https link keeps the URL (HTML-escaped)', hrefOf(html) === 'https://example.com/connect?a=1&amp;b=2', String(hrefOf(html)))
  ok('card: the https link opens in a new tab with rel="noreferrer noopener"', html.includes('target="_blank" rel="noreferrer noopener"'))
  ok('card: the link text is the label', html.includes('>Open it</a>'))
}
ok('card: an http URL is an <a>', ACTION_LINK.test(carte('http://localhost:3080/x')))
ok('card: an upper-case HTTPS scheme is an <a>', ACTION_LINK.test(carte('HTTPS://example.com/x')))
ok('card: an https URL with surrounding whitespace is an <a>, normalised', hrefOf(carte('  https://example.com/x \n')) === 'https://example.com/x')

// ── card action: internal kb: commands keep working ─────────────────────────
{
  const html = carte('kb:accept:Yes%20please')
  ok('card: kb:accept:<text> stays an <a> (the bundle intercepts it)', ACTION_LINK.test(html) && hrefOf(html) === 'kb:accept:Yes%20please', String(hrefOf(html)))
  ok('card: a kb: action has no target="_blank"', html.includes('target=') === false)
  ok('card: kb:<tab> stays an <a>', hrefOf(carte('kb:composio')) === 'kb:composio')
}

// ── card: everything else stays escaped ─────────────────────────────────────
{
  const html = carte('javascript:alert(1)', { actionLabel: '<img src=x onerror=alert(1)>' })
  ok('card: a hostile label is escaped (refused URL)', html.includes('&lt;img src=x onerror=alert(1)&gt;') && html.includes('<img') === false)
}
{
  const html = carte('https://example.com/x', { actionLabel: '"><img src=x onerror=alert(1)>' })
  ok('card: a hostile label is escaped (allowed URL)', html.includes('<img') === false && html.includes('&quot;&gt;&lt;img'))
}
{
  const html = carte('https://example.com/"><img src=x onerror=alert(1)>')
  ok('card: a URL cannot break out of the href attribute', ACTION_LINK.test(html) && html.includes('<img') === false && hrefOf(html) !== null && hrefOf(html).includes('"') === false, String(hrefOf(html)))
}
{
  const html = carteHtml({ titre: '<b>x</b>', type: '<i>', desc: '<u>', note: '<s>', etatLabel: '<em>', icon: '<svg onload=alert(1)>' })
  ok('card: title, type, description, note, state label and icon are escaped', /<(b|i|u|s|em|svg)[ >]/.test(html) === false, html.slice(0, 160))
}

// ── the URL rule itself ─────────────────────────────────────────────────────
ok('webUrl: https passes', webUrl('https://app.composio.dev/auth?x=1') === 'https://app.composio.dev/auth?x=1')
ok('webUrl: http passes', webUrl('http://127.0.0.1:3080/') === 'http://127.0.0.1:3080/')
ok('webUrl: javascript: is refused', webUrl('javascript:alert(1)') === null)
ok('webUrl: data: is refused', webUrl('data:text/html,x') === null)
ok('webUrl: a relative URL is refused', webUrl('/a/b') === null)
ok('webUrl: a non-string is refused', webUrl(undefined) === null && webUrl(null) === null && webUrl(42) === null)

// ── the stored authorization link ───────────────────────────────────────────
// `connect` opens a redirect URL taken from the MCP server's reply, and a link is
// kept in localStorage for 10 minutes; both end in window.open or an <a href>.
{
  store.clear()
  saveLink('gmail', 'javascript:alert(1)')
  ok('saveLink: a javascript: link is not stored', store.size === 0)
  saveLink('gmail', 'data:text/html,x')
  ok('saveLink: a data: link is not stored', store.size === 0)
  saveLink('gmail', 'https://auth.example/oauth?s=1')
  ok('saveLink: an https link is stored and read back', getLink('gmail') === 'https://auth.example/oauth?s=1')
  store.set('composio.authLinks', JSON.stringify({ slack: { url: 'javascript:alert(1)', at: Date.now() }, notion: 'data:text/html,x' }))
  ok('getLink: a javascript: link already in localStorage is not returned', getLink('slack') === null)
  ok('getLink: a data: link already in localStorage (old string format) is not returned', getLink('notion') === null)
  store.set('composio.authLinks', JSON.stringify({ gmail: { url: 'https://auth.example/old', at: Date.now() - 11 * 60 * 1000 } }))
  ok('getLink: an expired link is still hidden', getLink('gmail') === null)
  store.clear()
}

// ── the embedded catalog logos are injected as raw HTML ─────────────────────
{
  const { CATALOG } = await import(new URL('./catalog.js', import.meta.url).href)
  const logos = CATALOG.filter((a) => typeof a.l === 'string' && a.l.length > 0)
  const active = logos.filter((a) => /<script|<foreignObject|<iframe|<object|<embed|\son\w+\s*=|javascript:/i.test(a.l)).map((a) => a.s)
  ok(`catalog: ${logos.length} logos carry no script, event handler, javascript: or embedded document`, logos.length > 0 && active.length === 0, active.join(','))
  // structural defects: a logo is raw HTML in the page, so mangled markup is not cosmetic
  const { svgProblems, repairSvg } = await import(new URL('./scripts/svg-check.mjs', import.meta.url).href)
  const broken = logos.map((a) => [a.s, svgProblems(a.l)]).filter(([, p]) => p.length > 0)
  ok(`catalog: ${logos.length} logos are well formed (known elements, no dangling url(#id) or href, no relative image URL)`, broken.length === 0, broken.slice(0, 3).map(([s, p]) => s + ': ' + p[0]).join(' | '))
  const gcal = CATALOG.find((a) => a.s === 'googlecalendar')
  ok('catalog: the Google Calendar logo has its gradients and filter (it had unknown <linearGradientid=...> elements)', gcal !== undefined && typeof gcal.l === 'string' && gcal.l.includes('<linearGradient id="lgb-googlecalendar-') && gcal.l.includes('<feFlood flood-opacity="0"') && gcal.l.includes('<linearGradientid') === false && /id="[^"]*""/.test(gcal.l) === false)
  ok('catalog: an app whose logo cannot be rebuilt has none (the page draws its initial), not a broken one', CATALOG.find((a) => a.s === 'airparser').l === null && CATALOG.every((a) => a.l === null || /href="(?!#|data:)/.test(a.l) === false))

  // the checker itself: each shape of the defects found in the data, and what must stay legal
  const svg = (inner, root) => '<svg viewBox="0 0 10 10"' + (root || '') + '>' + inner + '</svg>'
  const bad = [
    ['a tag name glued to its first attribute', svg('<defs><linearGradientid="a"x1="1"></linearGradientid></defs>')],
    ['an unknown element', svg('<blink/>')],
    ['a script element', svg('<script>alert(1)</script>')],
    ['a foreignObject', svg('<foreignObject><p>x</p></foreignObject>')],
    ['a split tag name', svg('<defs><line arGradient id="a"></line></defs>')],
    ['an attribute without a space before it', svg('<rect width="1"height="2"/>')],
    ['a doubled closing quote on the root', svg('<rect/>', ' id="a"" xmlns="http://www.w3.org/2000/svg"')],
    ['an attribute without a value', svg('<rect fill/>')],
    ['a url(#id) to a missing id', svg('<rect fill="url(#nope)"/>')],
    ['an href to a missing id', svg('<use href="#nope"/>')],
    ['a relative image href', svg('<image href="kyb-x-a-dataimagepng"/>')],
    ['a remote image href', svg('<image href="https://example.com/a.png"/>')],
    ['a javascript: href', svg('<image href="javascript:alert(1)"/>')],
    ['an unclosed element', svg('<g>')],
    ['a closing tag that does not match', svg('<g></defs>')],
    ['two roots', svg('') + svg('')],
    ['text outside the root', 'x' + svg('')],
    ['a repeated id', svg('<g id="a"/><g id="a"/>')],
  ]
  for (const [label, s] of bad) ok(`svg check: ${label} is a defect`, svgProblems(s).length > 0, JSON.stringify(svgProblems(s)))
  const good = [
    ['a plain shape', svg('<path d="M0 0h1z"/>')],
    ['a gradient used by a fill', svg('<defs><linearGradient id="a" x1="0"><stop offset="0"/></linearGradient></defs><rect fill="url(#a)"/>')],
    ['an href to an existing id', svg('<defs><path id="p" d="M0 0"/></defs><use href="#p"/><use xlink:href="#p"/>')],
    ['an inline PNG', svg('<image href="data:image/png;base64,iVBORw0KGgo+/AA=="/>')],
    ['an empty attribute value', svg('<rect fill=""/>')],
    ['single-quoted attributes', svg("<rect fill='#fff'/>")],
    ['a title', svg('<title>Name</title>')],
  ]
  for (const [label, s] of good) ok(`svg check: ${label} passes`, svgProblems(s).length === 0, JSON.stringify(svgProblems(s)))
  // the repair: the shapes found in the data are fixed, and a sound SVG is not touched
  const fixed = repairSvg('<svg viewBox="0 0 10 10" id="a"" xmlns="http://www.w3.org/2000/svg"><defs><linearGradientid="g"x1="1"x2="2" gradientUnits="userSpaceOnUse"><stop offset="0"/></linearGradient><filter id="f"><feFloodflood -opacity="0" result="r"/><feBlendi n="SourceGraphic"in2="r" mode="normal"/><feGaussianBlurresul t="e" stdDeviation="6"/></filter></defs><rect fill="url(#g)" filter="url(#f)"/></svg>')
  ok('svg repair: the mangled gradient, filter and root are repaired into a passing SVG', svgProblems(fixed).length === 0 && fixed.includes('<linearGradient id="g" x1="1" x2="2"') && fixed.includes('<feFlood flood-opacity="0"') && fixed.includes('<feBlend in="SourceGraphic" in2="r"') && fixed.includes('<feGaussianBlur result="e"'), JSON.stringify(svgProblems(fixed)))
  const sound = svg('<g id="a"><path d="M0 0" fill=""/></g><rect fill="url(#a)" id="b"/>')
  ok('svg repair: a sound SVG is returned unchanged (empty attribute values included)', repairSvg(sound) === sound)
  ok('svg repair: it is idempotent', repairSvg(repairSvg(fixed)) === repairSvg(fixed))
  ok('svg repair: what it cannot fix is still reported', svgProblems(repairSvg(svg('<rect fill="url(#nope)"/><image href="x"/>'))).length >= 2)
}

// ── what the page says: failures, the key, a server's state ────────────────
// The page holds no Composio key and makes no call to Composio: everything goes through the host
// (index.js), whose routes are tested in test-host.mjs, test-key.mjs and test-connecteurs.mjs.
{
  const { errText, carteAccepter, keyState, testErr, statusOf, targetOf } = plugin.composio
  ok('errText: 401 and 403 say the key was rejected', /401/.test(errText('401')) && errText('403') === errText('401'))
  ok('errText: 429, timeout and offline each have their own sentence', new Set([errText('429'), errText('timeout'), errText('offline'), errText('401')]).size === 4)
  ok('errText: a gateway error says it is passing and carries the code', /502/.test(errText('502')) && errText('502') !== errText('500') && errText('503') !== errText('401'))
  ok('errText: any other code is carried in the sentence', errText('bad-response').includes('bad-response') && errText(undefined).includes('?'))

  // the key panel
  ok('keyState: no answer from the host plugin is null', keyState(null, null) === null && keyState({ ok: false }, null) === null && keyState('x', null) === null)
  ok('keyState: no key', (() => { const k = keyState({ ok: true, configured: false }, null); return k.present === false && k.accepted === null && k.agents === null })())
  ok('keyState: a key Composio accepts, held by the agents', (() => { const k = keyState({ ok: true, configured: true, source: 'env-file', agents: 'same' }, { ok: true, configured: true, error: null }); return k.present === true && k.accepted === 'yes' && k.agents === 'same' && k.env === false })())
  ok('keyState: a key Composio rejects', keyState({ ok: true, configured: true, agents: 'none' }, { ok: true, configured: true, error: '401' }).accepted === 'no' && keyState({ ok: true, configured: true }, { ok: true, error: '403' }).accepted === 'no')
  ok('keyState: another failure, or no answer, is "not checked", never a green light', keyState({ ok: true, configured: true }, { ok: true, error: 'timeout' }).accepted === 'unchecked' && keyState({ ok: true, configured: true }, null).accepted === 'unchecked')
  ok('keyState: a key the agents do not hold yet is "later"; one from the launching environment is flagged', keyState({ ok: true, configured: true, agents: 'different' }, { ok: true, error: null }).agents === 'later' && keyState({ ok: true, configured: true, source: 'env', agents: 'same' }, { ok: true, error: null }).env === true)

  // a failed connector test
  ok('testErr: an OAuth challenge says OAuth, not "401"', /OAuth/.test(testErr({ code: '401', hint: 'oauth' })))
  ok('testErr: an /sse address says it is the old transport and what to look for, not « error 405 »', /SSE/.test(testErr({ code: '405', hint: 'sse' })) && /\/mcp/.test(testErr({ code: '405', hint: 'sse' })) && !/405/.test(testErr({ code: '405', hint: 'sse' })))
  ok('testErr: without the hint a 405 is still the generic sentence', /405/.test(testErr({ code: '405' })))
  ok('testErr: 401, 403, 404 and 429 each have their own sentence', new Set(['401', '403', '404', '429'].map((c) => testErr({ code: c }))).size === 4)
  ok('testErr: a command that cannot start says why in words', /introuvable|not found/.test(testErr({ code: 'spawn', message: 'ENOENT' })) && !/ENOENT/.test(testErr({ code: 'spawn', message: 'ENOENT' })))
  ok('testErr: a program that stopped carries its exit code', /exit code 3/.test(testErr({ code: 'exited', message: 'exit code 3' })))
  ok('testErr: an MCP error carries the server\'s own words', /boom/.test(testErr({ code: 'rpc-error', message: 'boom' })))
  ok('testErr: an unknown code is carried, none gives ?', /weird/.test(testErr({ code: 'weird' })) && /\?/.test(testErr({})))

  // the state of a server's row
  const live = (o) => Object.assign({ loaded: true, phase: 'active', enabled: true, tools: 3 }, o)
  ok('statusOf: no live state from DSH is "configured", not a claim', statusOf({ live: null }, false).key === 'kb.cp.st.nolive' && statusOf({}, false).key === 'kb.cp.st.nolive')
  ok('statusOf: loaded with tools is ok and counts them', (() => { const r = statusOf({ live: live() }, false); return r.kind === 'ok' && r.key === 'kb.cp.st.active' && r.n === 3 })())
  ok('statusOf: loaded with no tool is a warning with a hint (the server probably did not start)', (() => { const r = statusOf({ live: live({ tools: 0 }) }, false); return r.kind === 'warn' && r.key === 'kb.cp.st.noTools' && r.hint === 'kb.cp.st.hint.noTools' })())
  ok('statusOf: an entry that failed to load is bad', statusOf({ live: live({ phase: 'failed', tools: 0 }) }, false).kind === 'bad')
  ok('statusOf: still loading is a warning', statusOf({ live: live({ phase: 'loading', tools: 0 }) }, false).key === 'kb.cp.st.loading')
  ok('statusOf: not loaded just after a save is "loading"; later it says to restart DSH', statusOf({ live: { loaded: false, tools: 0 } }, true).key === 'kb.cp.st.loading' && statusOf({ live: { loaded: false, tools: 0 } }, false).key === 'kb.cp.st.stale' && statusOf({ live: { loaded: false, tools: 0 } }, false).hint === 'kb.cp.st.hint.stale')
  ok('statusOf: disabled, by the config or by DSH', statusOf({ disabled: true, live: live() }, false).key === 'kb.cp.st.off' && statusOf({ live: live({ enabled: false }) }, false).key === 'kb.cp.st.off')
  const { hostIsOld } = plugin.composio
  ok('hostIsOld: a host that does not say its version (an older one), or says another, is old', hostIsOld({ ok: true }) === true && hostIsOld({ ok: true, api: 1 }) === true && hostIsOld(null) === true && hostIsOld('x') === true)
  ok('hostIsOld: the version this page speaks is not', hostIsOld({ ok: true, api: 2 }) === false)
  ok('targetOf: an address for http, the command line for stdio', targetOf({ transport: 'streamable-http', url: 'https://x.test/mcp' }) === 'https://x.test/mcp' && targetOf({ transport: 'stdio', command: '/bin/node', args: ['a.mjs', '--x'] }) === '/bin/node a.mjs --x')

  // C-14: a card action that sends text into the conversation shows it first
  const envoi = []
  const enc = (s) => 'kb:accept:' + encodeURIComponent(s)
  ok('accept: a click that is not an accept action is not handled', carteAccepter('https://x.test/', () => true, (x) => envoi.push(x)) === false && carteAccepter('kb:composio', () => true, (x) => envoi.push(x)) === false && carteAccepter(undefined, () => true, (x) => envoi.push(x)) === false && envoi.length === 0)
  let montre = null
  ok('accept: the confirmation gets the exact decoded text', carteAccepter(enc('Oui, résilie le contrat 42 & envoie-le'), (x) => { montre = x; return false }, (x) => envoi.push(x)) === true && montre === 'Oui, résilie le contrat 42 & envoie-le')
  ok('accept: nothing is sent when the user declines', envoi.length === 0)
  carteAccepter(enc('Send it'), () => true, (x) => envoi.push(x))
  ok('accept: the confirmed text is sent, and only that', envoi.length === 1 && envoi[0] === 'Send it')
  carteAccepter(enc('Maybe'), () => undefined, (x) => envoi.push(x))
  carteAccepter(enc('Maybe'), () => 'yes', (x) => envoi.push(x))
  ok('accept: only a true answer counts as consent', envoi.length === 1)
  let confirme = false
  let refus = null
  const max = plugin.composio.carteAcceptMax
  const longTexte = 'x'.repeat(max + 1)
  ok('accept: a text over the limit is handled but refused, never confirmed nor sent', carteAccepter(enc(longTexte), () => { confirme = true; return true }, (x) => envoi.push(x), (x) => { refus = x.length }) === true && confirme === false && envoi.length === 1 && refus === max + 1)
  ok('accept: a text of exactly the limit is still allowed', carteAccepter(enc('y'.repeat(max)), () => true, (x) => envoi.push(x)) === true && envoi.length === 2)
  // The kybernos bundle's kb-accept-text listener drops a longer text without a word: a limit here above
  // its own would let the user confirm a message that is never sent. Drift check; skipped when that
  // bundle is not next to this one (a bundle's test must also run from its own archive).
  {
    const { existsSync, readFileSync } = await import('node:fs')
    const sibling = new URL('../kybernos-plugin/client.js', import.meta.url)
    if (existsSync(sibling)) {
      const src = readFileSync(sibling, 'utf8')
      const at = src.indexOf("addEventListener('kb-accept-text'")
      const m = at >= 0 ? /t\.length > (\d+)\) return/.exec(src.slice(at, at + 1200)) : null
      ok('accept: the card limit is not above the one the kybernos bundle enforces', m !== null && max <= Number(m[1]), m === null ? 'listener not found' : 'card ' + max + ' > listener ' + m[1])
    } else console.log('SKIPPED: the accept drift check — the kybernos bundle is not next to this one')
  }
  ok('accept: a malformed %-escape is passed on as it is (and shown as it is)', carteAccepter('kb:accept:100%', (x) => { montre = x; return true }, (x) => envoi.push(x)) === true && montre === '100%')
}

// ── C-16 / C-20: the form, the search, storage that throws, other locales ───
{
  const { joinArgs, match, t } = plugin.composio
  const { splitArgs } = await import(new URL('./index.js', import.meta.url).href)
  // the args field: what the form shows is read back by the host exactly
  ok('joinArgs: plain arguments are joined by a space', joinArgs(['--port', '3000']) === '--port 3000')
  ok('joinArgs: an argument with a space is quoted (a path with a space)', joinArgs(['/Users/me/Jane Doe/server.mjs', '--x']) === '"/Users/me/Jane Doe/server.mjs" --x')
  let seed = 7
  const rand = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n }
  const alphabet = ['a', 'b', '-', '/', ' ', ' ', '"', "'", '\\', '=', '$', '#', 'é', '.', '0']
  let ecarts = []
  for (let i = 0; i < 2000; i += 1) {
    const list = []
    for (let k = rand(4) + 1; k > 0; k -= 1) { let s = ''; for (let m = rand(8) + 1; m > 0; m -= 1) s += alphabet[rand(alphabet.length)]; list.push(s) }
    const wanted = list.filter((s) => s.length > 0)
    const back = splitArgs(joinArgs(wanted))
    if (back.args === undefined || JSON.stringify(back.args) !== JSON.stringify(wanted)) ecarts.push(JSON.stringify(wanted) + ' -> ' + joinArgs(wanted) + ' -> ' + JSON.stringify(back))
  }
  ok('joinArgs/splitArgs: 2000 random argument lists with spaces, quotes and backslashes survive the round trip', ecarts.length === 0, ecarts.slice(0, 2).join(' | '))
  // the search
  const { CATALOG } = await import(new URL('./catalog.js', import.meta.url).href)
  const named = (q) => CATALOG.filter((a) => match(a, q)).map((a) => a.s)
  ok('search: "billing", "invoice" and "facturation" find the accounting and payment apps (the placeholder promises it)', ['billing', 'invoice', 'facturation', 'Facture'].every((q) => ['quickbooks', 'stripe'].every((s) => named(q).includes(s))), JSON.stringify(named('billing')))
  ok('search: ...and not everything', named('billing').length < 10)
  ok('search: the slug without spaces finds the app (googlecalendar, google-calendar, google calendar)', ['googlecalendar', 'google-calendar', 'Google Calendar'].every((q) => named(q).includes('googlecalendar')))
  ok('search: a name still matches, case aside', named('SLACK').includes('slack'))
  ok('search: under 2 characters everything matches', CATALOG.every((a) => match(a, 'a')) && CATALOG.every((a) => match(a, '')))
  ok('search: nonsense matches nothing', named('zzzzqqqq').length === 0)
  ok('search: an alias needs 3 letters (a "bi" is not billing)', named('bi').every((s) => { const a = CATALOG.find((x) => x.s === s); return JSON.stringify(a).toLowerCase().includes('bi') }))
  // ── pasting the JSON a server's documentation gives ──
  const { importParse, importBody, safeName, formOf, bodyOf } = plugin.composio
  ok('safeName: lower case, dashes, a letter first, 31 characters at most, never empty', safeName('My Server_1') === 'my-server-1' && safeName('1password') === 'srv-1password' && safeName('x'.repeat(60)).length <= 31 && safeName('!!!') === 'srv')
  const DOC = JSON.stringify({ mcpServers: {
    github: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], env: { GITHUB_TOKEN: 'ghp_exemple', LOG_LEVEL: 'debug', ALREADY_TOKEN: '$ALREADY_TOKEN' } },
    context7: { url: 'https://mcp.context7.com/mcp', headers: { CONTEXT7_API_KEY: 'ctx7sk-exemple', 'x-client': 'kybernos' } },
    tavily: { url: 'https://mcp.tavily.com/mcp/', headers: { Authorization: 'Bearer tvly-exemple' } },
    old: { url: 'https://x.test/sse', type: 'sse' },
    'My Tool': { command: '/opt/homebrew/bin/node', args: ['s.mjs'] },
    junk: { nothing: true },
  } })
  const parsed = importParse(DOC)
  ok('import: every server with a url or a command is read, the rest is dropped', parsed.servers.map((x) => x.source).join() === 'github,context7,tavily,old,My Tool', JSON.stringify(parsed.servers && parsed.servers.map((x) => x.source)))
  ok('import: a type sse, or an address ending in /sse, is flagged', parsed.servers.find((x) => x.source === 'old').sse === true && parsed.servers.find((x) => x.source === 'github').sse === false)
  ok('import: a name the host would refuse is made acceptable', parsed.servers.find((x) => x.source === 'My Tool').name === 'my-tool')
  ok('import: the "servers" key and a bare map are understood as well', importParse('{"servers":{"a1":{"command":"/bin/x"}}}').servers.length === 1 && importParse('{"a1":{"command":"/bin/x"}}').servers.length === 1)
  ok('import: not JSON, and JSON with nothing to read, say so', importParse('{nope').error === 'json' && importParse('[]').error === 'nomap' && importParse('{"mcpServers":{}}').error === 'nomap' && importParse('{"command":"/bin/x"}').error === 'nomap')
  const gh = importBody(parsed.servers.find((x) => x.source === 'github'), '/opt/homebrew/bin/npx')
  ok('import: a token in an env variable becomes a secret and a $NAME reference', gh.body.secrets.length === 1 && gh.body.secrets[0].name === 'GITHUB_TOKEN' && gh.body.secrets[0].value === 'ghp_exemple' && gh.body.env.find((e) => e.name === 'GITHUB_TOKEN').value === '$GITHUB_TOKEN', JSON.stringify(gh.body))
  ok('import: a variable that is not secret-looking stays as it is, and a reference stays a reference', gh.body.env.find((e) => e.name === 'LOG_LEVEL').value === 'debug' && gh.body.env.find((e) => e.name === 'ALREADY_TOKEN').value === '$ALREADY_TOKEN')
  ok('import: the command the host chose replaces the pasted bare name', gh.body.command === '/opt/homebrew/bin/npx' && gh.body.transport === 'stdio' && gh.body.args.join(' ') === '-y @modelcontextprotocol/server-github')
  ok('import: nothing secret survives in the body outside the secrets list', !JSON.stringify(Object.assign({}, gh.body, { secrets: [] })).includes('ghp_exemple'))
  const c7 = importBody(parsed.servers.find((x) => x.source === 'context7'))
  ok('import: a key in a header becomes a secret named like the header', c7.body.secrets[0].name === 'CONTEXT7_API_KEY' && c7.body.headers.find((x) => x.name === 'CONTEXT7_API_KEY').value === '$CONTEXT7_API_KEY' && c7.body.headers.find((x) => x.name === 'x-client').value === 'kybernos')
  const tv = importBody(parsed.servers.find((x) => x.source === 'tavily'))
  ok('import: a Bearer token keeps its prefix and the secret is named after the server', tv.body.headers[0].value === 'Bearer $TAVILY_API_KEY' && tv.body.secrets[0].name === 'TAVILY_API_KEY' && tv.body.secrets[0].value === 'tvly-exemple' && tv.body.url === 'https://mcp.tavily.com/mcp/' && tv.body.command === undefined)
  ok('import: what was moved is listed for the page to say', tv.notes.length === 1 && tv.notes[0].name === 'TAVILY_API_KEY')

  // ── the form: from a server of the list to the body the host takes ──
  const item = { nom: 'zcode', transport: 'stdio', command: '/opt/homebrew/bin/node', args: ['/path with space/z.mjs', '--v'], cwd: '', env: [{ name: 'T', value: '$ZTOKEN' }], headers: [], secrets: ['OLD_SECRET'], secretsSet: { OLD_SECRET: true, ZTOKEN: false }, toolCallTimeoutMs: 600000, disabled: true, source: 'skill', editable: true }
  const f = formOf(item)
  ok('form: the arguments are shown so that the host reads them back as they were', f.args === '"/path with space/z.mjs" --v')
  ok('form: the secrets are the recorded ones plus the $NAME the rows use, with whether each has a value', f.secrets.map((x) => x.name + ':' + x.set).join() === 'OLD_SECRET:true,ZTOKEN:false')
  ok('form: the tool timeout is shown in seconds', f.timeoutS === '600')
  const body = bodyOf(f, item)
  ok('form: the body keeps the disabled flag and the timeout, and sends no secret value that was not typed', body.disabled === true && body.toolCallTimeoutMs === 600000 && body.secrets.length === 0)
  f.secrets[1].value = 'typed-value'; f.timeoutS = '90'
  const body2 = bodyOf(f, item)
  ok('form: a typed secret is sent with its name, and a new timeout wins', body2.secrets.length === 1 && body2.secrets[0].name === 'ZTOKEN' && body2.secrets[0].value === 'typed-value' && body2.toolCallTimeoutMs === 90000)
  ok('form: a new server starts empty, http', formOf(null).transport === 'streamable-http' && formOf(null).secrets.length === 0 && bodyOf(formOf(null), null).disabled === undefined)

  // locales (WP-07): the language is what Kybernos resolved: « kybernos » or fr* is French, every other language English, nothing resolved English
  const tin = (lang) => {
    globalThis.window.__KB_LANG_RESOLVE__ = typeof lang === 'function' ? lang : () => lang
    return t('kb.cp.chipall')
  }
  ok('i18n: fr gives French', tin('fr') === 'Toutes' && tin('fr-CA') === 'Toutes')
  ok('the French technical tab uses a plain label', t('kb.cp.tab.mcp') === 'Avancé')
  ok('i18n: en gives English', tin('en') === 'All')
  ok('the English technical tab uses a plain label', t('kb.cp.tab.mcp') === 'Advanced')
  ok('i18n: de and es give English, not French', tin('de') === 'All' && tin('es-MX') === 'All' && tin('ja') === 'All' && tin('ar') === 'All')
  ok('i18n: « kybernos » (the French of the product) gives French', tin('kybernos') === 'Toutes')
  ok('i18n: a resolver that throws, or none, gives English', tin(() => { throw new Error('not ready') }) === 'All' && (delete globalThis.window.__KB_LANG_RESOLVE__, t('kb.cp.chipall')) === 'All')
  ok('i18n: an unknown key is returned as it is', t('no.such.key') === 'no.such.key')

  // counts: « 1 tool », not « 1 tools » (A2-12)
  const { tN, importParse: ip, httpUrl, safeName: sn } = plugin.composio
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'
  ok('counts: one tool, several tools', tN('kb.cp.st.active', 1) === 'Active · 1 tool' && tN('kb.cp.st.active', 3) === 'Active · 3 tools' && tN('kb.cp.st.active', 0) === 'Active · 0 tools')
  ok('counts: one operation, one tool added', tN('kb.cp.api.ops', 1) === '1 operation' && tN('kb.cp.api.add', 1) === 'Add · 1 tool' && tN('kb.cp.api.tools', 1) === 'Active · 1 tool' && tN('kb.cp.api.added', 1).indexOf('1 tool available') > 0)
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'kybernos'
  ok('counts: the French has its singular too', tN('kb.cp.st.active', 1) === 'Actif · 1 outil' && tN('kb.cp.api.ops', 1) === '1 opération' && tN('kb.cp.api.ops', 2) === '2 opérations')
  globalThis.window.__KB_LANG_RESOLVE__ = () => 'en'

  // pasting JSON (A3-17): a neutral English name, the real reason for an empty block, the address checked in the analysis
  ok('paste: a one-letter name becomes « server » (it was « serveur »), one without letters « srv »', sn('a') === 'server' && sn('Z') === 'server' && sn('🙂') === 'srv' && sn('') === 'srv')
  ok('paste: a block with no command and no address says so (it is not « no block found »)', ip('{"mcpServers":{"a":{}}}').error === 'nocmd' && ip('{"mcpServers":{}}').error === 'nomap' && ip('{"x":1}').error === 'nomap')
  ok('paste: a good block still reads', ip('{"mcpServers":{"zed":{"url":"https://example.com/mcp"}}}').servers.length === 1)
  ok('paste: an address is http(s) or it is refused in the preview', httpUrl('https://example.com/mcp') === true && httpUrl('http://127.0.0.1:3000/x') === true && httpUrl('not a url') === false && httpUrl('ftp://example.com') === false && httpUrl('javascript:alert(1)') === false && httpUrl('') === false)
}

// ── the client keeps the catalog out of its bundle (replaces scripts/inject-catalog.mjs) ──
{
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  ok('client.js carries no inline catalog and no generation marker', src.indexOf('const CATALOG = [') < 0 && src.indexOf('CATALOG-START') < 0 && src.indexOf('KBCP-CATALOG-PLACEHOLDER') < 0)
  ok('client.js loads the catalog from the host route', src.indexOf("const CATALOG_URL = '/kybernos/composio/catalog'") >= 0)
  // The page used to keep the key in localStorage and call connect.composio.dev itself, with a copy of the MCP
  // client in this bundle and another in kybernos-plugin. The host does it now, once.
  ok('client.js never talks to Composio itself: no MCP address, no key header', !/connect\.composio\.dev|x-consumer-api-key|mcp-session-id/i.test(src.replace(/https:\/\/dashboard\.composio\.dev/g, '')))
  ok('client.js never stores the key: it only reads (and then forgets) the copy an old version left', !/localStorage\.setItem\(\s*KB_CP_OLD_KEY|setItem\('composio\.apiKey'/.test(src))
  // The panel used to offer a "Cloud" mode that stored a flag nothing read, and promised that connectors
  // would work from cloud agents. Composio's For You and Platform are separate projects (a ck_ key's
  // accounts do not exist on Platform), so nothing here could keep that promise.
  ok('client.js has none of the old fake Cloud mode left (its flag, its strings)', !/'composio\.mode'|modecloud|modelocal|modelier/.test(src))
  // The mode that exists now is another thing: « Kybernos connections » (ADR 0008 of the server), shown only when the server offers it,
  // and the flag it stores is READ by the page (the old one was written and never read).
  ok('the new mode stores a flag the page reads, and only through try/catch', /localStorage\.getItem\(KB_CP_MODE\)/.test(src) && /localStorage\.setItem\(KB_CP_MODE/.test(src) && /const kbCpModeSet = \(m\) => \{ try/.test(src))
  // Both rules were measured on the real page (dark theme): the brand colour is near white, so a
  // fixed white label on it is invisible; and a banner built from kb7-err is painted by the kybernos
  // bundle's sheet of the same name with the same red for fill and text.
  const css = src.slice(src.indexOf('const CSS = `'), src.indexOf('// ── Key config'))
  // (the meter's segments of « Kybernos connections » are bars with no label: they take the brand fill and need no ink)
  const onRules = css.split('\n').filter((l) => /\.on\{/.test(l) && /background:var\(--dsw-alias-brand-primary\)/.test(l) && !/^\.kbcp-kcbar i\.on\{/.test(l))
  ok('the "on" states that use the brand colour take the theme\'s foreground token, not a fixed white', onRules.length >= 2 && onRules.every((l) => /color:var\(--dsw-alias-label-primary-foreground/.test(l)), onRules.join(' | '))
  ok('the page does not use a class that the kybernos bundle also styles for its error banner', src.indexOf("className: 'kb7-err'") < 0 && src.indexOf("className: 'kbcp-err'") >= 0)
}

// ── Kybernos connections, the second mode of « Yours » (ADR 0008 of the server) ─────────────────────────────────
// The page asks the cloud half of this machine (/kybernos-cloud/connections*) and shows the answer. What is pinned here is what
// the page decides on its own: when the mode exists at all, what a failed call does to a list it already had, which words become
// which sentences, and that an API key has nowhere to go but the one call that sends it.
{
  const { cloudView, cloudMerge, cloudErr, connState, connActions, failedText, appsMatch, modeGet, modeSet, modeEffective, providerEffective, t } = plugin.composio
  const C1 = '0b1c2d3e-aaaa-4bbb-8ccc-1234567890ab'
  const row = (extra) => Object.assign({ id: C1, toolkit: 'gmail', status: 'active', accountType: 'oauth', alias: null, isDefault: true, createdAt: 't', failure: null }, extra || {})
  const view = (status, json) => cloudView({ status: status, json: json })

  // when the mode exists
  ok('an older cloud half, no cloud plugin, a network error or any answer of another shape: no mode (null)', [
    cloudView(null), cloudView({ status: 0, json: null }), cloudView({ status: 404, json: null }), cloudView({ status: 404, json: { ok: false, error: 'x' } }),
    cloudView({ status: 200, json: null }), cloudView({ status: 200, json: {} }), cloudView({ status: 200, json: { ok: true } }), cloudView({ status: 200, json: { offered: true } }),
    cloudView({ status: 200, json: 'text' }), cloudView({ status: 500, json: { ok: true, offered: true, connections: [] } }),
  ].every((v) => v === null))
  ok('a server that does not offer connections: { offered: false }, and whether the person is signed in', JSON.stringify(view(200, { ok: true, offered: false, connected: true })) === '{"offered":false,"connected":true}' && JSON.stringify(view(200, { ok: true, offered: false })) === '{"offered":false}')
  const listed = view(200, { ok: true, offered: true, connected: true, limit: 3, count: 2, stale: true, connections: [row(), { nope: 1 }, null, row({ id: 'c2', status: 'pending' })] })
  ok('a list: the rows that are rows, the limit, the count and the stale flag', listed.offered === true && listed.connected === true && listed.connections.length === 2 && listed.limit === 3 && listed.count === 2 && listed.stale === true && listed.error === null)
  const bare = view(200, { ok: true, offered: true, connected: true, connections: [row()] })
  ok('without a limit or a count: no limit, and the count is what was read', bare.limit === null && bare.count === 1 && bare.stale === false)
  // V1-13 (video review): « Connected · 0 of 3 » next to four connections — the answer carried count 0 AND four rows.
  const menteur = view(200, { ok: true, offered: true, connected: true, limit: 3, count: 0, connections: [row(), row({ id: 'c2' }), row({ id: 'c3' }), row({ id: 'c4' })] })
  ok('V1-13: a server count BELOW the list it just sent is the list that wins (0 + 4 rows → 4)', menteur.count === 4, menteur.count)
  const pagine = view(200, { ok: true, offered: true, connected: true, limit: 9, count: 7, connections: [row()] })
  ok('V1-13: a count ABOVE the list (a server that pages) is kept as is', pagine.count === 7, pagine.count)
  // V1-12 (video review): card and row descriptions are clamped by CSS (2 lines / ellipsis) — without a title the rest was
  // unreachable. Read the file the way this harness already does elsewhere (`await import('node:fs')`).
  {
    const { readFileSync } = await import('node:fs')
    const SRC12 = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
    ok('V1-12: the connector descriptions carry their full text in a title (card and row)',
      /className: 'kb7-desc', title: a\.d \|\| undefined/.test(SRC12) && /className: 'kb7-rowdesc', title: a\.d \|\| undefined/.test(SRC12))
  }
  // `entitled`: whether the plan includes connecting apps. Only a boolean counts; an older server says nothing and a limit is then only a limit.
  ok('entitled: false and true are kept, anything else (or nothing) is null', [false, true].every((b) => view(200, { ok: true, offered: true, connected: true, entitled: b, limit: 0, connections: [] }).entitled === b) && [undefined, null, 'false', 0, 1].every((x) => view(200, { ok: true, offered: true, connected: true, entitled: x, limit: 0, connections: [] }).entitled === null))
  ok('web: the address the cloud half gave, or null (an empty or non-text one is not an address)', view(200, { ok: true, offered: true, connected: true, web: 'https://kb.example', connections: [] }).web === 'https://kb.example' && [undefined, null, '', 5].every((x) => view(200, { ok: true, offered: true, connected: true, web: x, connections: [] }).web === null))
  const signed = view(200, { ok: false, offered: true, connected: false, error: 'non connecte' })
  ok('the account is not connected: the mode is offered, the person is asked to sign in, and that is not an error', signed.offered === true && signed.connected === false && signed.error === null && signed.connections.length === 0)
  const failed = view(200, { ok: false, offered: true, connected: true, error: 'upstream_unavailable', checkFirst: true, limit: 3, count: 3, existing: { id: C1, toolkit: 'slack', status: 'pending' } })
  ok('a refusal keeps its word and the details the page acts on', failed.error === 'upstream_unavailable' && failed.details.checkFirst === true && failed.details.limit === 3 && failed.details.existing.toolkit === 'slack')
  ok('a refusal with no word is "other", never undefined', view(200, { ok: false, offered: true, connected: true }).error === 'other')
  ok('a refusal carries `entitled` among its details, so the sentence can say the plan is why', view(200, { ok: false, offered: true, connected: true, error: 'connection_limit', limit: 0, count: 0, entitled: false }).details.entitled === false)

  // what a failed call does to a list we already had
  const had = cloudView({ status: 200, json: { ok: true, offered: true, connected: true, limit: 3, count: 1, connections: [row()] } })
  const net = cloudMerge(had, null)
  ok('the cloud half stops answering: the mode stays, the list stays, and the page says "network"', net.offered === true && net.connections.length === 1 && net.error === 'network')
  ok('it never answered: no mode', JSON.stringify(cloudMerge(null, null)) === '{"offered":false}' && JSON.stringify(cloudMerge({ offered: false }, null)) === '{"offered":false}')
  const refusal = cloudMerge(had, view(200, { ok: false, offered: true, connected: true, error: 'too_many_requests' }))
  ok('a refusal does not empty the list: the rows stay, marked stale, with the refusal', refusal.connections.length === 1 && refusal.limit === 3 && refusal.stale === true && refusal.error === 'too_many_requests')
  ok('a good answer replaces the list and clears the error', cloudMerge(refusal, cloudView({ status: 200, json: { ok: true, offered: true, connected: true, limit: 3, count: 0, connections: [] } })).connections.length === 0)
  const lockedHad = cloudView({ status: 200, json: { ok: true, offered: true, connected: true, limit: 0, entitled: false, web: 'https://kb.example', count: 0, connections: [] } })
  const lockedKept = cloudMerge(lockedHad, view(200, { ok: false, offered: true, connected: true, error: 'too_many_requests' }))
  ok('a refusal keeps what the plan said and where the plans are: the locked state does not flicker', lockedKept.entitled === false && lockedKept.web === 'https://kb.example' && lockedKept.error === 'too_many_requests')
  ok('signing out empties the list (it is another account\'s apps no more)', cloudMerge(had, signed).connections.length === 0 && cloudMerge(had, signed).connected === false)
  ok('the server stops offering connections: the mode goes', JSON.stringify(cloudMerge(had, { offered: false })) === '{"offered":false}')

  // states and actions
  ok('every status has a chip family and words, and an unknown one is plain', connState('active').kind === 'ok' && connState('pending').kind === 'warn' && connState('failed').kind === 'bad' && connState('expired').kind === 'warn' && connState('disabled').kind === 'plain' && connState('a-new-word').kind === 'plain' && connState('a-new-word').key === 'kb.cp.kc.st.unknown')
  ok('what can be done: cancel a pending one, remove an active one, retry a failed one, reconnect an expired or disabled one', JSON.stringify([connActions('pending'), connActions('active'), connActions('failed'), connActions('expired'), connActions('disabled'), connActions('x')]) === '[["cancel"],["remove"],["retry","remove"],["reconnect","remove"],["reconnect","remove"],["reconnect","remove"]]')
  ok('the line of a failed connection comes from the stable code, and an odd one is "unknown"', failedText('refused', 'Gmail').indexOf('Gmail') >= 0 && failedText('upstream', 'Gmail').indexOf('Gmail') >= 0 && failedText('Composio said: boom', 'Gmail') === t('kb.cp.kc.failed.unknown') && failedText(null, 'Gmail') === t('kb.cp.kc.failed.unknown'))

  // words → sentences
  const WORDS = ['reconnect_required', 'network', 'connection_limit', 'pending_exists', 'needs_api_key', 'upstream_unavailable', 'connections_disabled', 'not_found', 'too_many_requests', 'bad_request', 'forbidden', 'signin_failed', 'connection_failed', 'app_not_found', 'too_large', 'not_on_this_server', 'conflict', 'invalid_response']
  ok('every word the cloud half sends has its own sentence', WORDS.every((w) => cloudErr(w, {}) !== cloudErr('something_else', {}) && cloudErr(w, {}).indexOf('kb.cp') < 0))
  ok('an add that may have gone through does not say "try again": it says it may exist', cloudErr('upstream_unavailable', { checkFirst: true }) !== cloudErr('upstream_unavailable', {}) && cloudErr('upstream_unavailable', { checkFirst: false }) === cloudErr('upstream_unavailable', {}))
  ok('the limit and the count are filled in, not left as braces', cloudErr('connection_limit', { limit: 3, count: 3 }).indexOf('3') >= 0 && !/[{}]/.test(cloudErr('connection_limit', { limit: 3, count: 3 })) && !/[{}]/.test(cloudErr('connection_limit', {})))
  ok('a limit refused because of the plan says so, in words other than the plain limit', cloudErr('connection_limit', { limit: 0, count: 0, entitled: false }) !== cloudErr('connection_limit', { limit: 0, count: 0 }) && cloudErr('connection_limit', { limit: 0, count: 0, entitled: false }).indexOf('kb.cp') < 0 && cloudErr('connection_limit', { limit: 2, count: 2, entitled: true }) === cloudErr('connection_limit', { limit: 2, count: 2 }))
  ok('the app of the request that is already waiting is named', cloudErr('pending_exists', { existing: { id: C1, toolkit: 'gmail', status: 'pending' } }).toLowerCase().indexOf('gmail') >= 0)
  // T2-28: the four words connections.mjs sends for a 413, a 404 on a server with no connections, a 409 with no code of its own and an unreadable answer
  ok('T2-28: too_large, not_on_this_server, conflict and invalid_response read as sentences, not as "Unexpected answer from the server (word)"', ['too_large', 'not_on_this_server', 'conflict', 'invalid_response'].every((w) => !/Unexpected answer|unexpected/i.test(cloudErr(w, {})) && cloudErr(w, {}).indexOf(w) < 0 && cloudErr(w, {}).indexOf('kb.cp') < 0))
  ok('an unknown word or a refused_500 is "unexpected answer" with its code, never a raw object', cloudErr('refused_500', {}).indexOf('refused_500') >= 0 && cloudErr(undefined).indexOf('?') >= 0)
  ok('what the server said in its own words never reaches the sentence', cloudErr('forbidden', { message: 'SECRET server wording', error: 'SECRET' }).indexOf('SECRET') < 0)

  // the catalogue search
  const apps = [{ slug: 'github', name: 'GitHub', categories: ['developer tools'] }, { slug: 'gitlab', name: 'GitLab', categories: ['developer tools'] }, { slug: 'gmail', name: 'Gmail', categories: ['email'] }, { slug: 'zohomail', name: 'Zoho Mail', categories: ['email'] }, { slug: 'mailchimp', name: 'Mailchimp', categories: ['marketing'] }]
  ok('search: no query gives the first ones, a query matches name, slug and category', appsMatch(apps, '', 2).length === 2 && appsMatch(apps, 'git', 10).map((a) => a.slug).join() === 'github,gitlab' && appsMatch(apps, 'marketing', 10).length === 1)
  ok('search: with no limit every match comes back, in the server\'s order (the window pages them itself)', appsMatch(apps, '', Infinity).length === 5 && appsMatch(apps, 'mail', Infinity).length === 3)
  const mixed = [{ slug: 'airtable', name: 'Airtable', needsApiKey: true }, { slug: 'asana', name: 'Asana', needsApiKey: false }, { slug: 'ahrefs', name: 'Ahrefs', needsApiKey: true }, { slug: 'github', name: 'GitHub', needsApiKey: false }]
  ok('search: with no query the apps that connect in one click come first, each group in the server\'s order', appsMatch(mixed, '', 10).map((a) => a.slug).join() === 'asana,github,airtable,ahrefs')
  ok('search: a name that starts with the query beats the one-click rule, which then orders the rest', appsMatch(mixed.concat([{ slug: 'bagel', name: 'Bagel', needsApiKey: false }]), 'a', 10).map((a) => a.slug).join() === 'asana,airtable,ahrefs,bagel')
  ok('search: the page of 48 is cut after that order', appsMatch(mixed, '', 2).map((a) => a.slug).join() === 'asana,github')
  ok('search: the apps whose name starts with it come before the others', appsMatch(apps, 'mail', 10).map((a) => a.slug).join() === 'mailchimp,gmail,zohomail')
  ok('search: accents, case and punctuation do not matter; a bad list does not throw', appsMatch(apps, ' GIT-hub ', 10).length === 1 && appsMatch(null, 'x', 5).length === 0 && appsMatch(undefined, '', 5).length === 0 && appsMatch(apps, 'zzz', 5).length === 0)

  // Discover: the server's whole catalogue as rows, and its facets
  {
    const { fullRows, topCats, logoUrl } = plugin.composio
    const rows = fullRows([
      { slug: 'zeta', name: 'Zeta', categories: ['tools', 'data', 7], description: 'Does zeta.', needsApiKey: true, logo: true },
      { slug: 'plain', categories: [], description: 12 },
      null, 'text', { slug: '' }, { name: 'no slug' },
    ])
    ok('Discover rows: a bad entry is skipped, a good one keeps its slug, name, categories (strings only) and description', rows.length === 2 && rows[0].s === 'zeta' && rows[0].n === 'Zeta' && rows[0].c.join() === 'tools,data' && rows[0].d === 'Does zeta.')
    ok('Discover rows: an app that needs its own API key says so, and a missing name is the slug', rows[0].k === true && rows[1].k === false && rows[1].n === 'plain' && rows[1].d === '')
    ok('Discover rows: a list that is not a list is no rows', fullRows(null).length === 0 && fullRows({}).length === 0)
    const sample = [{ c: ['a', 'b'] }, { c: ['b'] }, { c: ['c', 'b'] }, { c: ['a'] }, {}]
    ok('facets: the most used category first, the first seen first among equals', topCats(sample).join() === 'b,a,c')
    ok('the logo address is this machine\'s own route, with the slug encoded', logoUrl('a b&c') === '/kybernos-cloud/connections/logo?slug=a%20b%26c')
  }

  // the person's choice of mode
  store.clear()
  ok('nothing is chosen until the person chooses: the stored mode is null, and the page takes its default (V-34)', modeGet() === null)
  modeSet('kybernos')
  ok('the choice is kept, and read back', modeGet() === 'kybernos')
  modeSet('anything else')
  ok('anything but "kybernos" is the personal key', modeGet() === 'personal')
  store.set('kbcp.mode', '<script>')
  ok('a stored value that is not ours counts as no choice', modeGet() === null)
  const realLs = globalThis.localStorage
  globalThis.localStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  let storageThrew = null
  try { ok('with storage blocked the mode still reads and writes without a throw', modeGet() === null && modeSet('kybernos') === undefined) } catch (e) { storageThrew = e }
  globalThis.localStorage = realLs
  ok('(storage blocked) nothing escaped', storageThrew === null)

  // the default mode (V-34): Kybernos Cloud, enabled from the start, for someone who has no key of their own
  ok('V-34: where the server offers Kybernos connections and no personal key is saved, they are the mode in force until the person chooses', modeEffective(null, true, false) === 'kybernos')
  ok('someone who already saved a Composio key stays on it (nothing changes under their feet), and so does a key not known yet', modeEffective(null, true, true) === 'personal' && modeEffective(null, true, null) === 'personal')
  ok('the person\'s choice always wins, in both directions', modeEffective('personal', true, false) === 'personal' && modeEffective('kybernos', true, true) === 'kybernos')
  ok('a server that does not offer Kybernos connections is always the personal key, whatever was stored', modeEffective(null, false, false) === 'personal' && modeEffective('kybernos', false, false) === 'personal' && modeEffective(null, undefined, false) === 'personal')
  ok('Settings › Connectors shows the same default selected, and a saved choice as it is', providerEffective(null, true, false) === 'kybernos' && providerEffective(null, true, true) === 'composio' && providerEffective(null, false, false) === 'composio' && providerEffective('composio', true, false) === 'composio' && providerEffective('kybernos', true, true) === 'kybernos' && providerEffective(undefined, true, null) === 'composio')

  // strings: every new key in both languages, with the same placeholders
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  const rows = [...src.matchAll(/'(kb\.cp\.kc\.[a-z_.]+)': \{ fr: '((?:[^'\\]|\\.)*)', en: '((?:[^'\\]|\\.)*)' \}/g)]
  const holes = (x) => (x.match(/\{[a-z]+\}/g) || []).sort().join()
  ok('the new strings exist (more than 60)', rows.length > 60, String(rows.length))
  ok('every new string is in French and in English, none empty, with the same placeholders', rows.every((r) => r[2].length > 0 && r[3].length > 0 && holes(r[2]) === holes(r[3])), rows.filter((r) => holes(r[2]) !== holes(r[3])).map((r) => r[1]).join())
  const used = new Set([...src.matchAll(/kbt\('(kb\.cp\.kc\.[a-z_.]+)'\)/g)].map((m) => m[1]))
  const defined = new Set(rows.map((r) => r[1]))
  ok('every new string the page asks for is defined', [...used].every((k) => defined.has(k)), [...used].filter((k) => !defined.has(k)).join())
  ok('every refusal word has its sentence', ['reconnect_required', 'network', 'connection_limit', 'pending_exists', 'needs_api_key', 'upstream_unavailable', 'connections_disabled', 'not_found', 'too_many_requests', 'bad_request', 'forbidden', 'signin_failed', 'connection_failed', 'app_not_found', 'too_large', 'not_on_this_server', 'conflict', 'invalid_response', 'other'].every((w) => defined.has('kb.cp.kc.err.' + w)))

  // what the page never does with the key
  const kcSrc = src.slice(src.indexOf('const KcAddModal'), src.indexOf('// ── page Connections'))
  // « Connect an app » (owner, 2026-11-27): a name only tells two accounts of one app apart
  {
    const lines = ['const second = ', 'const askName = '].map((x) => { const at = kcSrc.indexOf(x); return kcSrc.slice(at, kcSrc.indexOf('\n', at)) })
    const ask = (app, connections, preset) => new Function('app', 'props', 'preset', lines.join('\n') + '\nreturn askName')(app === null ? null : { slug: app }, { connections }, preset === undefined ? null : preset)
    const of = (toolkit, status) => [{ id: 'c', toolkit, status }]
    ok('the connection name is asked only when an account of that app is already there (not for another app, nor a request still pending or failed), or when a name is being kept', ask('gmail', of('gmail', 'active')) === true && ask('gmail', of('gmail', 'expired')) === true && ask('gmail', of('slack', 'active')) === false && ask('gmail', []) === false && ask('gmail', of('gmail', 'pending')) === false && ask('gmail', of('gmail', 'failed')) === false && ask('gmail', undefined) === false && ask(null, of('gmail', 'active')) === false && ask('gmail', [], { alias: 'work' }) === true && ask('gmail', [], { alias: '' }) === false)
    ok('a name that is not asked is not sent, the two ways in say which accounts there are, and its hint is in the interface\'s language', /askName \? h\('div', null,/.test(kcSrc) && /if \(askName && alias\.trim\(\)\.length > 0\) body\.alias/.test(kcSrc) && (src.match(/count: kc\.count, connections: kc\.connections,/g) || []).length === 2 && /placeholder: kbt\('kb\.cp\.kc\.m\.alias\.ph'\)/.test(kcSrc) && /'kb\.cp\.kc\.m\.alias\.ph': \{ fr: 'pro, perso…', en: 'work, personal…' \}/.test(src))
    const phone = [...src.matchAll(/'(kb\.cp\.[a-z0-9_.]+)\.phone': \{ fr: '((?:[^'\\]|\\.)*)', en: '((?:[^'\\]|\\.)*)' \}/g)]
    ok('on a phone the sentences name the browser, never a tab', phone.length === 9 && phone.every((r) => /navigateur/i.test(r[2]) && /browser/i.test(r[3]) && !/onglet/i.test(r[2]) && !/\btab\b/i.test(r[3])), phone.map((r) => r[1]).join())
    ok('every sentence that has a phone wording is read through the one that picks it, and every one it asks for has both', phone.every((r) => src.indexOf("kbtOpen('" + r[1] + "')") >= 0 && src.indexOf("kbt('" + r[1] + "')") < 0) && [...src.matchAll(/kbtOpen\('(kb\.cp\.[a-z0-9_.]+)'\)/g)].every((m) => phone.some((r) => r[1] === m[1])))
    const at = src.indexOf('const kind = (a) => ')
    const kindLine = src.slice(at, src.indexOf('\n', at))
    const kindOf = (a, assistant) => new Function('kbt', 'kbCpAssistant', kindLine + '\nreturn kind')((k) => k, () => assistant)(a)
    ok('in the Assistant display « OAuth » is not written under an app, nor on a connected account; an API key still says so', kindOf({}, true) === null && kindOf({}, false) === 'OAuth' && kindOf({ needsApiKey: true }, true) === 'kb.cp.kc.type.api_key' && /c\.accountType === 'api_key' \? h\([^\n]*: \(kbCpAssistant\(\) \? null : h\('span', \{ className: 'kb7-cxtype' \}, 'OAuth'\)\)/.test(src) && (src.match(/'OAuth'/g) || []).length === 3)
  }
  ok('an API key is held in the add window only, sent in the one link call, and cleared once sent', /body\.api_key = apiKey/.test(kcSrc) && /setApiKey\(''\)/.test(kcSrc) && (kcSrc.match(/apiKey/g) || []).length < 20)
  ok('the key is never stored, logged or put in an address', !/localStorage[^\n]*(apiKey|api_key)|console\.[a-z]+\([^)]*(apiKey|api_key)|encodeURIComponent\(apiKey|\?[^'"\n]*apiKey/.test(src))
  ok('the key field is a password field that the browser does not remember', /type: 'password', value: apiKey, autoComplete: 'off'/.test(kcSrc))
  ok('the page asks no redirect address and no user id: the server decides both', !/redirect_uri|user_id|redirectUri/.test(kcSrc.replace(/res\.redirectUrl|j\.redirectUrl|r\.json\.redirectUrl|redirectUrl/g, '')))
  ok('everything the page asks for goes to the cloud half of this machine, never to Kybernos or Composio directly', !/fetch\(\s*['"`]https?:/.test(kcSrc) && /kbCpCloud\('\/connections/.test(kcSrc))
  ok('the full app catalogue is read through the cloud half of this machine (which asks the server\'s public route): no address of a deployed service is written in the page', /kbCpCloud\('\/connections\/apps'\)/.test(src.slice(src.indexOf('const loadAll'), src.indexOf('const connect = async'))) && !/railway\.app|fetch\(\s*['"`]https?:/.test(src.slice(src.indexOf('const loadAll'), src.indexOf('const connect = async'))))
  ok('the address the person is sent to goes through the one URL rule', /kbCpWebUrl\(res\.redirectUrl\)/.test(kcSrc) && /rel: 'noopener noreferrer'/.test(kcSrc))
  // Discover: the whole catalogue is open to everyone, connecting is not
  {
    const loadSrc = src.slice(src.indexOf('const loadAll'), src.indexOf('const reloadAll'))
    ok('Discover loads the whole catalogue by itself when it opens, quietly: nobody is told off for not being signed in', /Promise\.all\(\[refresh\(list\), loadAll\(true\)\]\)/.test(src) && /if \(quiet !== true\) setErr/.test(loadSrc))
    ok('the local catalogue stays when the server\'s list is not bigger than it', /rows\.length <= CATALOG\.length/.test(loadSrc))
    ok('the button to load the catalogue by hand only shows after a try that failed', (src.match(/apps\.length <= CATALOG\.length && fullTried === true/g) || []).length === 2)
    ok('a person with no key on this machine does not ask the host about 1,600 apps in 40 batches', /if \(configured === false\) break/.test(src))
    ok('a logo comes from the cloud half of this machine, never from a third party, and a picture that fails leaves the letter tile', /CLOUD \+ '\/connections\/logo\?slug='/.test(src) && /onError: \(\) => setBad\(true\)/.test(src) && !/logos\.composio\.dev|<img[^\n]*src: ['"`]https?:/.test(src))
    const gateSrc = src.slice(src.indexOf('const ConnectGate'), src.indexOf('// ── page Connections'))
    ok('the gate has two ways: the account (recommended) and the key (smaller, folded when there is an account)', /gate-account/.test(gateSrc) && /gate-key/.test(gateSrc) && /small \? ' sm' : ''/.test(gateSrc) && /useState\(props\.account !== true\)/.test(gateSrc))
    ok('the account way pairs in the page through the cloud half and asks about it every 3 s; nothing is sent to Kybernos from the browser', /kbCpCloud\('\/start', 'POST'\)/.test(gateSrc) && /kbCpCloud\('\/poll', 'POST'\)/.test(gateSrc) && /3000\)/.test(gateSrc) && !/fetch\(/.test(gateSrc))
    ok('the key way sends the key to the host once, in a password field the browser does not remember, and keeps no copy', /kbCpHost\('\/key', 'POST', \{ key: value \}\)/.test(gateSrc) && /type: 'password', value: key, placeholder: 'ck_…', autoComplete: 'off'/.test(gateSrc) && /setKey\(''\)/.test(gateSrc) && !/localStorage|sessionStorage/.test(gateSrc))
    ok('the key way takes the same host sentences as the key panel for a refused key', /composio\.err\.invalid/.test(gateSrc) && /composio\.err\.rejected/.test(gateSrc) && /composio\.err\.inherited/.test(gateSrc))
    ok('the gate shows instead of the add button only when nothing lets the person connect', /const needGate = kcMode === true \? \(kcReady === false \|\| kc\.entitled === false\) : hostCfg === false/.test(src))
    ok('after signing in from the gate the page carries on with that app, in the Kybernos add window opened for it alone', /fixed: true, apps: \[kcAdd\.app\]/.test(src) && /props\.fixed === true \? \(app === null/.test(src))
    ok('the account\'s connections are managed in Yours: Discover shows them without a remove button', /kcMode === true \? null : h\('button'[^\n]*removeAccount/.test(src))
  }
  ok('an add that failed in a way that may have gone through offers to check the list, and never retries by itself', /checkFirst === true/.test(kcSrc) && !/setTimeout\([^)]*submit/.test(kcSrc))
}

// ── The apps the automations ask for: what the menu row and the page put first ───────────────────────────────────────────
{
  const { needView } = plugin.composio
  const by = { gmail: ['New enquiry summary'], googlecalendar: ['Deadline reminders'] }
  const none = needView({}, null, [])
  ok('nothing is asked: nothing to connect', none.need === 0 && none.slugs.length === 0)
  const all = needView(by, null, [])
  ok('connections not read yet: every asked app counts as to connect', all.need === 2 && all.slugs.join() === 'gmail,googlecalendar' && all.by === by)
  const some = needView(by, new Set(['gmail']), [])
  ok('a connected app is not to connect any more', some.need === 1 && some.slugs.join() === 'googlecalendar')
  const quiet = needView(by, new Set(), ['googlecalendar'])
  ok('a refused app leaves the card and the pulse (list item 03), and is told apart in `refused`', quiet.need === 1 && quiet.slugs.join() === 'gmail' && quiet.refused.join() === 'googlecalendar')
  const { needOffMap, needWho, needLossKey, needDismiss, needOff } = plugin.composio
  const DAY = 24 * 3600 * 1000
  const now = 1_800_000_000_000
  ok('the old list of slugs becomes a 7-day refusal from now', JSON.stringify(needOffMap(['gmail', '', 7, 'slack'], now)) === JSON.stringify({ gmail: now + 7 * DAY, slack: now + 7 * DAY }))
  ok('a refusal lasts until its time; « never » never ends; junk is dropped', JSON.stringify(needOffMap({ a: now + 1, b: now - 1, c: 'never', d: 'x', e: null }, now)) === JSON.stringify({ a: now + 1, c: 'never' }) && Object.keys(needOffMap(null, now)).length === 0 && Object.keys(needOffMap('x', now)).length === 0)
  const t = (k) => ({ 'kb.cp.needMore': '{who} and {n} more' })[k]
  ok('who asks: up to two names as they are, then « and n more »', needWho(['A', 'B'], t) === 'A, B' && needWho(['A', 'B', 'C', 'D'], t) === 'A, B and 2 more' && needWho(undefined, t) === '' && needWho([], t) === '' && needWho(['A', 3, ''], t) === 'A')
  ok('what a refusal costs: on = stays stopped, suggestion = cannot be set up; one or many; unknown reads as a suggestion', needLossKey('run', 1) === 'kb.cp.needLoss.run.1' && needLossKey('run', 3) === 'kb.cp.needLoss.run.n' && needLossKey('set', 2) === 'kb.cp.needLoss.set.n' && needLossKey(undefined, 1) === 'kb.cp.needLoss.set.1')
  localStorage.removeItem('kybernos.composio.needDismissed')
  const before = Date.now()
  needDismiss('gmail', 'later'); needDismiss('slack', 'never')
  const kept = needOff()
  ok('« Not now » keeps the app out for 7 days, « Don\u2019t suggest again » for good, on this device', kept.gmail >= before + 7 * DAY && kept.gmail <= Date.now() + 7 * DAY && kept.slack === 'never')
  localStorage.setItem('kybernos.composio.needDismissed', JSON.stringify(['notion']))
  ok('an old list in the storage is read as a refusal and rewritten in the new shape', Object.keys(needOff()).join() === 'notion' && !Array.isArray(JSON.parse(localStorage.getItem('kybernos.composio.needDismissed'))))
  localStorage.removeItem('kybernos.composio.needDismissed')
  const cardSrc = (await import('node:fs')).readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  ok('the card has the app, who asks, what a refusal costs, and Connect / Not now / Don\u2019t suggest again', ['need-by', 'need-loss', 'need-connect', 'need-later', 'need-never'].every((k) => cardSrc.indexOf("'data-kb': '" + k + "'") > 0))
  const dict = [...cardSrc.matchAll(/'(kb\.cp\.need(?:Later|Never|Connect|More|Loss\.\w+\.\w))': \{ fr: '([^']|\\')+', en: '([^']|\\')+' \}/g)].map((m) => m[1])
  ok('every new sentence has a French and an English text', dict.length === 8, dict.join())
}

// ── The last list of « Yours », kept in this browser: drawn at once, refreshed behind ──────────────────────────────────
{
  const { yoursClean, yoursSnap, yoursApps } = plugin.composio
  ok('the kept-list helpers are reachable', typeof yoursClean === 'function' && typeof yoursSnap === 'function' && typeof yoursApps === 'function')
  const conns = { gmail: { status: 'active', accounts: [{ id: 'a1', label: 'me@example.test', status: 'ACTIVE' }] }, slack: { status: 'initiated', accounts: [] } }
  const kc = { offered: true, connected: true, connections: [{ id: 'c1', toolkit: 'notion', status: 'active' }], limit: 5, entitled: true, web: null, count: 1, stale: true, error: 'network', details: { x: 1 } }
  const apps = [{ s: 'gmail', n: 'Gmail', c: ['mail'], d: 'Mail', l: '<svg/>' }, { s: 'notion', n: 'Notion', c: [], d: '' }, { s: 'slack', n: 'Slack', c: [], d: '' }]
  const snap = yoursSnap(apps, conns, true, kc)
  ok('only the apps that have a connection are kept as rows, without their inline logo', snap.rows.map((r) => r.s).sort().join() === 'gmail,notion' && snap.rows.every((r) => r.l === undefined))
  const back = yoursClean(JSON.parse(JSON.stringify(snap)))
  ok('a kept list comes back as it was (connections, key flag, Kybernos view, rows)', back !== null && back.conns.gmail.accounts[0].id === 'a1' && back.hostCfg === true && back.kc.offered === true && back.kc.connections.length === 1 && back.rows.length === 2)
  ok('what was an error or a stale mark when it was kept is not drawn as one next time', back.kc.stale === false && back.kc.error === null && JSON.stringify(back.kc.details) === '{}')
  ok('a Kybernos view that said « not offered » is kept as that', yoursClean({ v: 1, conns: {}, kc: { offered: false } }).kc.offered === false)
  ok('nothing usable (wrong version, not an object, junk) is no list at all', yoursClean(null) === null && yoursClean('x') === null && yoursClean({ v: 2, conns: {} }) === null && yoursClean([]) === null)
  const junk = yoursClean({ v: 1, conns: { a: 5, b: { accounts: 'no' }, c: { status: 7, accounts: [null, { id: 3 }] } }, hostCfg: 'yes', kc: { offered: true, connections: [{ id: 9 }, null] }, rows: [null, { s: '' }, { s: 'ok', n: 4, c: 'x' }] })
  ok('junk inside a kept list is dropped, never drawn', Object.keys(junk.conns).join() === 'c' && junk.conns.c.accounts.length === 1 && junk.hostCfg === null && junk.kc.connections.length === 0 && junk.rows.length === 1 && junk.rows[0].c.length === 0)
  const list = [{ s: 'gmail', n: 'Gmail' }]
  ok('the kept rows only fill what the catalogue does not hold yet', yoursApps(list, { rows: [{ s: 'gmail', n: 'x' }, { s: 'notion', n: 'Notion' }] }).map((a) => a.s).join() === 'gmail,notion' && yoursApps(list, null) === list && yoursApps(list, { rows: [] }) === list)
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  ok('the page starts from the kept list and a first visit shows skeleton cards, never « nothing connected » before the answers', /kbCpYoursRead\(\)/.test(src) && /const \[connsLoaded, setConnsLoaded\] = React\.useState\(kept !== null\)/.test(src) && /ready === true && yoursReady === true \? h\('div', \{ className: 'kb7-emptybox' \}/.test(src))
  ok('a read that failed and brought nothing keeps the list on screen', /setConns\(\(prev\) => \(failure !== null && Object\.keys\(acc\)\.length === 0 \? prev : acc\)\)/.test(src) && !/setErr\(kbt\('kb\.cp\.err\.catalog'\)[^\n]*\n[^\n]*\n\s*setConns\(\{\}\)/.test(src))
  ok('the list is kept only once something real is on screen (a read, or a kept list) and the cloud half has answered', /if \(connsLoaded !== true \|\| kc === null\) return\n\s*kbCpYoursWrite\(/.test(src))
  // List item 26: Discover first, Yours opens by default only when it holds something.
  const { yoursHas, firstTab } = plugin.composio
  ok('yoursHas: an own account, or a Kybernos connection, is something; an empty list or an app without an account is not', yoursHas({ gmail: { accounts: [{ id: 'a' }] } }, null) === true && yoursHas({}, { offered: true, count: 2, connections: [] }) === true && yoursHas({}, null) === false && yoursHas({ gmail: { accounts: [] } }, { offered: false, count: 5 }) === false && yoursHas(null, undefined) === false)
  ok('firstTab: always opens on Discover by default', firstTab(false) === 'discover' && firstTab(true) === 'discover' && firstTab(undefined) === 'discover')
  const order = [...src.matchAll(/'data-kb': 'subtab-(\w+)'/g)].map((m) => m[1])
  ok('the tabs are Discover, Yours, then the MCP servers', order.join() === 'discover,yours,mcp', order.join())
  ok('the page stays on Discover by default without auto-switching to Yours', /React\.useState\(kbCpFirstTab\(/.test(src) && !/setVtabRaw\(\(t\) => \(t === 'discover' \? 'yours' : t\)\)/.test(src))
  ok('search avoids mid-word description false positives ("sage" does not match "usage" or "Messages")', plugin.composio.match({ s: 'sage_intacct', n: 'Sage Intacct', c: ['Accounting'], d: 'Accounting' }, 'sage') === true && plugin.composio.match({ s: 'open_exchange_rates', n: 'Open Exchange Rates', c: ['Analytics'], d: 'currency conversion, usage data' }, 'sage') === false && plugin.composio.match({ s: 'openai', n: 'OpenAI', c: ['AI'], d: 'manage Assistants, Threads/Messages' }, 'sage') === false)
}

// ── AGENTS.md rule 2: apply() cannot stop DSH from starting ─────────────────
{
  const errors = console.error
  console.error = () => {}
  let thrown = null
  try { plugin.apply({}); plugin.apply({ get: () => { throw new Error('no such service') }, effect: () => { throw new Error('boom') } }) } catch (e) { thrown = e } finally { console.error = errors }
  ok('client apply(): a missing service or a throwing host context does not throw', thrown === null, String(thrown && thrown.message))
}

console.log(echecs === 0 ? '\nClient: all green.' : `\n✗ ${echecs} failure(s)`)
process.exit(echecs === 0 ? 0 : 1)
