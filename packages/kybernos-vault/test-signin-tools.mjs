// The two sign-in tools of lot 4 (`vault_signin`, `vault_owner_signin`) and the host side of the dedicated browser, over a FAKE Hands and a FAKE profile: the real browser, the real fill
// and the real relay are proven by test-browser-ops.mjs, test-browser-fill.mjs and test-browser-relay.mjs. What this holds:
//   · the approval card (engine `ask`): worded, bilingual, naming the entry and the site, mentioning the browser tools only when they are off; asked once per task and site;
//   · the grant: no card, no sign-in (`not_approved`); a grant is for one call, one entry, one site;
//   · refusals before any card: unknown entry, not a login, a card, another site, several sites with no address, a held scheduled run, « never ask » chats;
//   · the result: no value, no page dump, only the verdict; Hands' failures read as refused / error / uncertain / locked;
//   · the owner's window: held for a run nobody answers, `ownerIsSigningIn`, the model told to stop;
//   · host-browser.mjs: connect (mode kept, relay address written, Browser Use on), disconnect, forget, status; a Browser Use that cannot be wired does not stop the browser.
//   node packages/kybernos-vault/test-signin-tools.mjs
import { createBrowserHost } from './host-browser.mjs'
import { approvalText, createVaultTools, TOOLS } from './vault-tools.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400))); if (!cond) failed += 1 }

const PW = 'Never-Seen-Pa55word-QQ'
const entries = [
  { id: 'e-shop', kind: 'login', name: 'Shop account', origins: ['https://shop.example.com'], status: 'ok' },
  { id: 'e-two', kind: 'login', name: 'Two sites', origins: ['https://a.example.com', 'https://b.example.com'], status: 'ok' },
  { id: 'e-key', kind: 'apikey', name: 'A key', origins: ['https://shop.example.com'], status: 'ok' },
  { id: 'e-card', kind: 'card', name: 'Visa', origins: [], status: 'ok', hint: '•••• 4242' },
  { id: 'e-bare', kind: 'login', name: 'No site', origins: [], status: 'ok' },
  { id: 'e-lost', kind: 'login', name: 'Lost', origins: ['https://lost.example.com'], status: 'cannot_be_opened' },
  { id: 'e-twin-1', kind: 'login', name: 'Twin', origins: ['https://twin.example.com'], status: 'ok' },
  { id: 'e-twin-2', kind: 'login', name: 'twin ', origins: ['https://twin2.example.com'], status: 'ok' },
  { id: 'e-local', kind: 'login', name: 'My own app', origins: ['http://127.0.0.1:3098'], status: 'ok' },
  { id: 'e-lan', kind: 'login', name: 'Router', origins: ['https://192.168.1.1'], status: 'ok' },
  { id: 'e-shop-key', kind: 'apikey', name: 'Shop account', origins: ['https://shop.example.com'], status: 'ok' }
]

// ── a fake Hands: records every call, answers what the real one answers ───────────────────────────────
const calls = []
let handsFails = null
const fakeHands = {
  async call (op, params) {
    calls.push({ op, params })
    if (handsFails !== null) { const e = Object.assign(new Error(handsFails.message ?? 'x'), { code: handsFails.code }); throw e }
    if (op === 'list') return entries
    if (op === 'browserSignin') return { stage: 'both', navigated: true, finalOrigin: 'https://shop.example.com', documentChanged: true, note: 'sent' }
    if (op === 'browserOwnerOpen') return { opened: true, origin: new URL(params.url).origin }
    if (op === 'browserStatus') return { state: 'running', headed: true, chrome: { found: true } }
    if (op === 'browserStart') return { state: 'running', headed: params.headed, relayUrl: 'ws://127.0.0.1:41234/' + 'T'.repeat(24) }
    if (op === 'browserForget') return { forgotten: true }
    throw Object.assign(new Error('unexpected ' + op), { code: 'not_allowed' })
  }
}

// ── a fake profile wiring ───────────────────────────────────────────────────────────────────────
const wires = []
let wiringReply = { ok: true, changed: true }
let state = { ok: true, mounted: true, attached: false, disabled: true }
const wiring = {
  wireBrowserUse: (o) => { wires.push(['wire', o]); if (wiringReply.ok) state = { ok: true, mounted: true, attached: true, disabled: false }; return wiringReply },
  unwireBrowserUse: () => { wires.push(['unwire']); state = { ...state, disabled: true }; return { ok: true, changed: true } },
  wiringState: () => state
}
const browser = createBrowserHost({ hands: async () => fakeHands, wiring })

// ── the tools, with the engine's two steps (gate, then execute) ───────────────────────────────────
const world = { unattended: false, never: false }
const logs = []
const vault = createVaultTools({ hands: async () => fakeHands, browser, chatOf: (exec) => exec.agent.id, isUnattended: () => world.unattended, neverAsks: () => world.never, log: (l) => logs.push(l) })
let n = 0
const cards = []
const results = []
const callTool = async (name, args, { approve = true, chat = 'chat-1' } = {}) => {
  n += 1
  const exec = { name, arguments: args, callId: 'call-' + n + '-abcdef12', agent: { id: chat, session: { id: chat } } }
  const g = await vault.gate(exec)
  if (g !== null && g.kind === 'ask') { cards.push(g); if (!approve) return { denied: g } }
  if (g !== null && g.kind === 'deny') return { denied: g }
  const value = await vault.definitions[name].execute(args, exec)
  results.push(JSON.stringify(value))
  return { value, gate: g }
}
const since = (op) => calls.filter((c) => c.op === op)

console.log('the tools exist and say what they are')
ok('both are in the registry with a description and parameters', [TOOLS.signin, TOOLS.ownerSignin].every((t) => vault.definitions[t] !== undefined && vault.definitions[t].description.length > 100))
ok('vault_signin takes an entry id and an address, never a value', Object.keys(vault.definitions.vault_signin.parameters).sort().join() === 'entry,url')
ok('the description says the password is never seen and the page is not shown while it is typed', /ever seeing the password/i.test(vault.definitions.vault_signin.description) && /not shown to you/i.test(vault.definitions.vault_signin.description))
ok('the owner tool tells the model to stop and wait', /STOP/.test(vault.definitions.vault_owner_signin.description))

console.log('vault_signin: the approval')
{
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' }, { approve: false })
  ok('the first use asks the owner with the engine\'s own card', r.denied?.kind === 'ask')
  ok('the card names the entry and the site, in English and in French', /Shop account/.test(r.denied.reason) && /shop\.example\.com/.test(r.denied.reason) && /Se connecter à shop\.example\.com/.test(r.denied.displayReason.fr))
  ok('the card says what it lasts and that the assistant never sees the password', /this task only/.test(r.denied.reason) && /never sees the password/.test(r.denied.reason) && /ne voit jamais le mot de passe/.test(r.denied.displayReason.fr))
  ok('with Browser Use off the card says the browser tools are switched on', /switches on the assistant's browser tools/.test(r.denied.reason) && /active les outils navigateur/.test(r.denied.displayReason.fr))
  ok('the card says the browser tools reach the next chats, not this one, in both languages', /chats you start afterwards, not this one/.test(r.denied.reason) && /pas dans celle-ci/.test(r.denied.displayReason.fr))
  ok('an owner who says no gets nothing: nothing was sent to Hands', since('browserSignin').length === 0 && since('browserStart').length === 0)
}
{
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' })
  ok('an approved call signs in and says done', r.value.ok === true && r.value.status === 'done' && r.value.signin.navigated === true && r.value.entry.id === 'e-shop')
  ok('a Browser Use just switched on is announced as reaching the next chat only, with what to do', r.value.browserTools === 'next_chat' && /open a new chat/.test(r.value.browserUseNote) && /not in this one/.test(r.value.browserUseNote))
  ok('Browser Use was connected first (relay address written, enabled), in the mode the browser had', wires[0]?.[0] === 'wire' && wires[0][1].enable === true && /^ws:\/\/127\.0\.0\.1:41234\//.test(wires[0][1].endpoint) && since('browserStart')[0].params.headed === true)
  ok('Hands got the entry id, a use id for the ledger and the task label, and no value', (() => { const c = since('browserSignin')[0].params; return c.entryId === 'e-shop' && /^kb-vault-call-/.test(c.useId) && /^chat-1/.test(c.task) && !JSON.stringify(c).includes(PW) })())
  ok('the result carries the verdict only', Object.keys(r.value).sort().join() === 'browserTools,browserUse,browserUseNote,entry,ok,signin,status' && r.value.browserUse === 'on')
}
{
  cards.length = 0
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' })
  ok('the second call in the same task for the same site asks nothing (a two-step login is two calls)', cards.length === 0 && r.value.status === 'done')
  const other = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-2', approve: false })
  ok('another chat asks again', other.denied?.kind === 'ask')
  vault.tasks.begin('chat-1')
  const again = await callTool(TOOLS.signin, { entry: 'e-shop' }, { approve: false })
  ok('a new message of the owner starts a new task: it asks again', again.denied?.kind === 'ask')
  ok('with Browser Use already on, the card does not talk about switching it on', !/switches on/.test(again.denied.reason))
}

console.log('vault_signin: the grant')
{
  const exec = { name: TOOLS.signin, arguments: { entry: 'e-shop' }, callId: 'call-forged-12345678', agent: { id: 'chat-9', session: { id: 'chat-9' } } }
  const r = await vault.definitions.vault_signin.execute({ entry: 'e-shop' }, exec)
  ok('without a card there is no sign-in: not_approved', r.status === 'not_approved')
  const before = calls.length
  const g = await vault.gate({ ...exec, callId: 'call-grant-A-12345678' })
  const used = await vault.definitions.vault_signin.execute({ entry: 'e-two', url: 'https://a.example.com/login' }, { ...exec, callId: 'call-grant-A-12345678' })
  ok('a grant for one entry does not cover another', g.kind === 'ask' && used.status === 'not_approved' && !calls.slice(before).some((c) => c.op === 'browserSignin'))
  const g2 = await vault.gate({ ...exec, callId: 'call-grant-B-12345678' })
  const first = await vault.definitions.vault_signin.execute({ entry: 'e-shop' }, { ...exec, callId: 'call-grant-B-12345678' })
  const replay = await vault.definitions.vault_signin.execute({ entry: 'e-shop' }, { ...exec, callId: 'call-grant-B-12345678' })
  ok('a grant is for one call: the same call id cannot be replayed', g2.kind === 'ask' && first.status === 'done' && replay.status === 'not_approved')
}

console.log('vault_signin: refusals come before any card')
{
  const before = cards.length
  const cases = [
    [{ entry: 'nope' }, 'no_entry'],
    [{ entry: 'e-key' }, 'not_a_login'],
    [{ entry: 'e-card' }, 'card_not_usable'],
    [{ entry: 'e-lost' }, 'cannot_be_opened'],
    [{ entry: 'e-bare' }, 'no_origin'],
    [{ entry: 'e-two' }, 'need_address'],
    [{ entry: 'e-shop', url: 'https://evil.example.net/login' }, 'origin_not_allowed'],
    [{ entry: 'e-shop', url: 'ftp://shop.example.com/' }, 'bad_url'],
    [{}, 'no_entry']
  ]
  for (const [args, code] of cases) {
    const r = await callTool(TOOLS.signin, args, { chat: 'chat-r' })
    ok('refused ' + code + ': no card, nothing typed, a reason', r.value?.ok === false && r.value.status === 'refused' && r.value.code === code && r.gate === null && typeof r.value.message === 'string', r.value ?? r)
  }
  ok('no card was shown for any of them', cards.length === before)
  const viaUrl = await callTool(TOOLS.signin, { url: 'https://shop.example.com/login' }, { chat: 'chat-r', approve: false })
  ok('an address alone picks the one login saved for that site', viaUrl.denied?.kind === 'ask' && /Shop account/.test(viaUrl.denied.reason))
  const several = await callTool(TOOLS.signin, { entry: 'e-two', url: 'https://b.example.com/login' }, { chat: 'chat-r', approve: false })
  ok('a login saved for several sites signs in to the one named by the address', several.denied?.kind === 'ask' && /b\.example\.com/.test(several.denied.reason))
}
{
  world.unattended = true
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-u' })
  ok('a scheduled run is held, not run: no card, nothing sent', r.value.status === 'held' && r.gate === null)
  world.unattended = false
  world.never = true
  const d = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-n' })
  ok('a chat set to never ask gets a clean refusal, nothing is used', d.denied?.kind === 'deny' && /never to ask|never ask/i.test(d.denied.reason))
  world.never = false
}

console.log('vault_signin: the entry may be named by its name')
{
  const before = cards.length
  const byName = await callTool(TOOLS.signin, { entry: 'shop ACCOUNT' }, { chat: 'chat-nm', approve: false })
  ok('the exact name (any case) is taken when only one login has it', byName.denied?.kind === 'ask' && /Shop account/.test(byName.denied.reason), byName.value ?? byName.denied)
  const done = await callTool(TOOLS.signin, { entry: '  Shop Account ' }, { chat: 'chat-nm' })
  ok('the sign-in goes on with the id, not the name', done.value?.status === 'done' && done.value.entry.id === 'e-shop' && since('browserSignin').at(-1).params.entryId === 'e-shop', done.value)
  const byId = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-nm' })
  ok('the id still works', byId.value?.status === 'done')
  const key = await callTool(TOOLS.signin, { entry: 'A key' }, { chat: 'chat-nm2' })
  ok('a name that is not a login is still « not a login »', key.value?.code === 'not_a_login' && key.gate === null, key.value)
  const twin = await callTool(TOOLS.signin, { entry: 'twin' }, { chat: 'chat-nm3' })
  ok('several logins with that name: a short list of names and ids, no card, nothing typed', twin.value?.status === 'refused' && twin.value.code === 'ambiguous' && twin.gate === null && /e-twin-1/.test(twin.value.message) && /e-twin-2/.test(twin.value.message), twin.value)
  ok('that list never holds a value', !/Pa55|password/i.test(JSON.stringify(twin.value)))
  const wrong = await callTool(TOOLS.signin, { entry: 'Shop' }, { chat: 'chat-nm4' })
  ok('a part of a name is not enough', wrong.value?.code === 'no_entry' && wrong.gate === null, wrong.value)
  ok('only the two approved calls showed a card', cards.length === before + 2)
  ok('the description and the parameter say the name works', /name/i.test(vault.definitions.vault_signin.parameters.entry.description) && /id/i.test(vault.definitions.vault_signin.parameters.entry.description))
}

console.log('vault_signin: a site on this computer or network is refused before the card')
{
  const before = cards.length
  const callsBefore = calls.length
  const cases = [
    [{ entry: 'e-local' }, 'entry saved for 127.0.0.1'],
    [{ entry: 'e-shop', url: 'https://127.0.0.1/login' }, 'loopback by address'],
    [{ url: 'http://localhost:3098/login' }, 'localhost'],
    [{ url: 'https://app.localhost/' }, 'a .localhost name'],
    [{ url: 'https://[::1]/' }, 'IPv6 loopback'],
    [{ url: 'https://[::ffff:127.0.0.1]/' }, 'IPv4-mapped loopback'],
    [{ url: 'https://2130706433/' }, 'decimal loopback'],
    [{ url: 'https://10.0.0.5/' }, '10/8'],
    [{ entry: 'e-lan' }, 'entry saved for 192.168.1.1'],
    [{ url: 'https://169.254.169.254/' }, 'cloud metadata']
  ]
  for (const [args, what] of cases) {
    const r = await callTool(TOOLS.signin, args, { chat: 'chat-loc' })
    ok('refused (' + what + '): plain words, no card, nothing sent', r.value?.status === 'refused' && r.value.code === 'local_site' && /on your own computer or network/.test(r.value.message) && /never signs in there/.test(r.value.message) && r.gate === null, r.value ?? r)
  }
  const owner = await callTool(TOOLS.ownerSignin, { url: 'http://127.0.0.1:3098/' }, { chat: 'chat-loc' })
  ok('the owner window is refused the same way (the browser could not open it)', owner.value?.status === 'refused' && owner.value.code === 'local_site' && owner.gate === null, owner.value)
  ok('no card, nothing opened, nothing sent to Hands but the vault list', cards.length === before && calls.slice(callsBefore).every((c) => c.op === 'list'), calls.slice(callsBefore).map((c) => c.op))
  const plain = await callTool(TOOLS.signin, { url: 'http://shop.example.com/' }, { chat: 'chat-loc' })
  ok('an http address elsewhere keeps its own message', plain.value?.code === 'bad_url' && /https/.test(plain.value.message), plain.value)
  const junk = await callTool(TOOLS.signin, { url: 'not a url' }, { chat: 'chat-loc' })
  ok('an address that does not parse keeps its own message', junk.value?.code === 'bad_url' && /not valid/.test(junk.value.message), junk.value)
  const pub = await callTool(TOOLS.signin, { entry: 'e-shop', url: 'https://shop.example.com/login' }, { chat: 'chat-loc', approve: false })
  ok('a public site still gets its card', pub.denied?.kind === 'ask')
}

console.log('vault_signin: what Hands can answer')
{
  const run = async (code, message) => { handsFails = { code, message }; const r = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-f' }); handsFails = null; return r.value }
  // the failure happens on the first browser call (connect): the fake throws for every op, so this is the « browser could not start » path
  const noChrome = await run('no_chrome', 'No Chrome was found on this computer.')
  ok('no Chrome: an error that names it, nothing was typed', noChrome.status === 'error' && noChrome.code === 'no_chrome')
  const inUse = await run('profile_in_use', 'The browser\'s folder is in use.')
  ok('profile in use: an error, not a refusal', inUse.status === 'error' && inUse.code === 'profile_in_use')
  const locked = await run('locked', 'locked')
  ok('a locked vault says so', locked.status === 'locked')
  const gone = await run('hands_gone', 'x')
  ok('a Hands that stopped is « uncertain »: look before trying again', gone.status === 'uncertain')
}
{
  const orig = fakeHands.call
  fakeHands.call = async (op, params) => {
    if (op === 'browserSignin') { calls.push({ op, params }); throw Object.assign(new Error('The sign-in may have been sent.'), { code: 'uncertain' }) }
    return orig(op, params)
  }
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-x' })
  ok('an uncertain sign-in is reported as uncertain, never replayed by the tool', r.value.status === 'uncertain' && since('browserSignin').filter((c) => c.params.useId === since('browserSignin').at(-1).params.useId).length === 1)
  fakeHands.call = async (op, params) => { if (op === 'browserSignin') { calls.push({ op, params }); throw Object.assign(new Error('There is no sign-in form.'), { code: 'no_form' }) } return orig(op, params) }
  const nf = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-y' })
  ok('a page with no form is refused with its reason', nf.value.status === 'refused' && nf.value.code === 'no_form')
  fakeHands.call = orig
}
{
  wiringReply = { ok: false, error: 'not_installed', message: 'Browser Use is not installed in this profile.' }
  state = { ok: true, mounted: false, attached: false, disabled: false }
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-z' })
  ok('a Browser Use that cannot be wired does not stop the sign-in; the result says so', r.value.status === 'done' && r.value.browserUse === 'unavailable' && /not installed/.test(r.value.browserUseNote))
  wiringReply = { ok: true, changed: true }
}
{
  wiringReply = { ok: true, changed: false }
  const r = await callTool(TOOLS.signin, { entry: 'e-shop' }, { chat: 'chat-y' })
  ok('a Browser Use that was already on says so, and what to do when this chat has no browser tools', r.value.browserTools === 'ready' && /already on/.test(r.value.browserUseNote) && /no browser_\* tools/.test(r.value.browserUseNote))
  wiringReply = { ok: true, changed: true }
}

console.log('vault_owner_signin')
{
  const r = await callTool(TOOLS.ownerSignin, { url: 'https://shop.example.com/login', reason: 'the shop asks for a code' }, { approve: false, chat: 'chat-o' })
  ok('asks the owner with a card that says what happens and how it ends', r.denied?.kind === 'ask' && /sign in yourself at shop\.example\.com/.test(r.denied.reason) && /I'm done/.test(r.denied.reason) && /15 minutes/.test(r.denied.reason) && /te connecter toi-même/.test(r.denied.displayReason.fr))
  ok('the card promises that the assistant never sees what is typed', /never sees what you type/.test(r.denied.reason))
  const go = await callTool(TOOLS.ownerSignin, { url: 'https://shop.example.com/login', reason: 'the shop asks for a code' }, { chat: 'chat-o' })
  ok('an approved call opens the window and tells the model to stop and wait', go.value.status === 'done' && go.value.ownerIsSigningIn === true && /STOP/.test(go.value.message))
  ok('Hands was asked to open that address, with the task and the reason', (() => { const c = since('browserOwnerOpen').at(-1).params; return c.url === 'https://shop.example.com/login' && /^chat-o/.test(c.task) && c.reason === 'the shop asks for a code' })())
  const bad = await callTool(TOOLS.ownerSignin, { url: 'javascript:alert(1)' }, { chat: 'chat-o' })
  ok('an address that is not http(s) is refused before a card', bad.value.status === 'refused' && bad.gate === null)
  world.unattended = true
  const held = await callTool(TOOLS.ownerSignin, { url: 'https://shop.example.com/' }, { chat: 'chat-p' })
  world.unattended = false
  ok('a scheduled run cannot ask the owner to sign in: held', held.value.status === 'held' && held.gate === null)
  const second = cards.length
  await callTool(TOOLS.ownerSignin, { url: 'https://shop.example.com/other' }, { chat: 'chat-o' })
  ok('the window is approved for the site for the rest of the task (no second card)', cards.length === second)
}

console.log('no browser on the seam')
{
  const bare = createVaultTools({ hands: async () => fakeHands, chatOf: (exec) => exec.agent.id })
  const exec = { name: TOOLS.signin, arguments: { entry: 'e-shop' }, callId: 'call-bare-12345678', agent: { id: 'c', session: { id: 'c' } } }
  const g = await bare.gate(exec)
  const r = await bare.definitions.vault_signin.execute({ entry: 'e-shop' }, exec)
  ok('both tools answer « not available » when the seam has no browser', g.kind === 'ask' && r.status === 'error' && r.code === 'browser_unavailable')
}

console.log('host-browser.mjs')
{
  calls.length = 0
  wires.length = 0
  state = { ok: true, mounted: true, attached: false, disabled: true }
  const c = await browser.connect()
  ok('connect starts the browser in the mode it already had and switches Browser Use on', c.browserUse === 'on' && c.changed === true && since('browserStart')[0].params.headed === true && wires[0][0] === 'wire')
  const st = await browser.status()
  ok('status gathers the browser and the profile, and never shows an address or a token', st.browser.state === 'running' && st.browserUse.attached === true && !/ws:\/\/|TTTT/.test(JSON.stringify(st)))
  const d = await browser.disconnect()
  ok('disconnect switches Browser Use off and leaves the browser alone', d.browserUse === 'off' && wires.at(-1)[0] === 'unwire' && !since('browserStop').length && !since('browserForget').length)
  wires.length = 0
  const f = await browser.forget()
  ok('forget switches Browser Use off, then deletes the browser\'s sessions', f.forgotten === true && wires[0][0] === 'unwire' && since('browserForget').length === 1)
  const off = createBrowserHost({ hands: async () => ({ call: async () => { throw Object.assign(new Error('gone'), { code: 'hands_gone' }) } }), wiring })
  const s2 = await off.status()
  ok('status with a Hands that does not answer still answers (unavailable), never throws', s2.browser.state === 'unavailable' && s2.ok === true)
}

console.log('no secret anywhere')
{
  const all = [...results, JSON.stringify(cards), JSON.stringify(logs), JSON.stringify(calls)].join('\n')
  ok('the password is in no result, no card, no log line, no call to Hands', !all.includes(PW))
}

console.log('')
if (failed > 0) { console.log(failed + ' check(s) failed'); process.exit(1) }
console.log('all green')
