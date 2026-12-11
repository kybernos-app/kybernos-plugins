// The vault relay (vault lot 2, « B1 »): a cloud computer asks the vault of the person's own computer. Both halves over fakes (a fake Hands, a fake server behind the
// kybernos-cloud seam), nothing of the real DSH and no network:
//   · the person's computer (relay-host.mjs): what it publishes (never a value), the check it makes again, the card's words, the one-time value of « Allow », done / refused / late;
//   · the cloud computer (vault-tools.mjs with `relay`): vault_list from the server, vault_http waits for the answer (done, refused, expired, not opened), the other tools refused.
//   node packages/kybernos-vault/test-relay.mjs
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { callerOfRequest, catalogueOf, createRelayHost, deviceIdOf, requestOf } from './relay-host.mjs'
import { cloudRelay } from './host-tools.mjs'
import { createVaultTools, TOOLS } from './vault-tools.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400))); if (!cond) failed += 1 }

const SECRET = 'sk_live_canary_relay_7f3a'
const ENTRIES = [
  { id: 'stripe', kind: 'apikey', name: 'Stripe', origins: ['https://api.stripe.com'], access: ['chats', 'team:sales'] },
  { id: 'bank', kind: 'login', name: 'My bank', origins: ['https://bank.example'], access: ['chats'] },
  { id: 'shop', kind: 'apikey', name: 'Shop', origins: ['https://shop.example'], access: ['team:sales', 'workspace:w1'] },
  { id: 'visa', kind: 'card', name: 'Visa', origins: [], access: ['chats'] }
]
const ID = (n) => '00000000-0000-4000-8000-00000000000' + n

/** A fake of the server's /v1/me/vault/* routes behind the seam. */
function fakeServer (requests) {
  const calls = []
  const claimed = new Set()
  const answers = new Map()
  return {
    calls, answers,
    seam: {
      call: async (full, o = {}) => {
        const [path, query = ''] = full.split('?')
        calls.push({ path, query, method: o.method, body: o.body })
        if (path === '/v1/me/vault/catalogue') return { status: 200, body: { ok: true } }
        if (path === '/v1/me/vault/requests') return { status: 200, body: { requests: requests.filter((r) => !claimed.has(r.id)) } }
        const m = /^\/v1\/me\/vault\/requests\/([0-9a-f-]+)\/(claim|result)$/.exec(path)
        if (m !== null && m[2] === 'claim') { if (claimed.has(m[1])) return { status: 409, body: { error: 'not_pending' } }; claimed.add(m[1]); return { status: 200, body: {} } }
        if (m !== null && m[2] === 'result') { if (answers.has(m[1])) return { status: 409, body: { error: 'not_claimed' } }; answers.set(m[1], o.body); return { status: 200, body: {} } }
        return { status: 404, body: null }
      }
    }
  }
}
const fakeHands = (log = []) => async () => ({
  call: async (op, params) => {
    log.push({ op, params })
    if (op === 'list') return ENTRIES
    if (op === 'http') return { status: 200, headers: { 'content-type': 'application/json' }, body: '{"key":"••••••","available":1}', truncated: false }
    throw new Error('unexpected op ' + op)
  }
})
const REQ = (n, over = {}) => ({ id: ID(n), computer_id: ID(9), computer_name: 'Night shift', team: 'sales', item_id: 'stripe', item_name: 'Stripe', purpose: 'Check the balance', state: 'pending', expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), request: { method: 'GET', url: 'https://api.stripe.com/v1/balance', inject: { where: 'header', name: 'Authorization', template: 'Bearer {{secret}}' } }, ...over })

console.log('the person\'s computer')
{
  const cat = catalogueOf([...ENTRIES, { id: 'x', kind: 'apikey', name: 'Broken', status: 'cannot_be_opened', origins: [] }, { ...ENTRIES[0], value: SECRET, password: SECRET }])
  ok('the catalogue holds names, kinds, sites and « Allowed for » only: no card, no damaged item, never a value', cat.length === 4 && !cat.some((e) => e.kind === 'card' || e.id === 'x') && !JSON.stringify(cat).includes(SECRET) && cat.every((e) => Object.keys(e).sort().join() === 'access,id,kind,name,origins'), cat)
  ok('a request is read field by field; anything else is not one', requestOf(REQ(1))?.team === 'sales' && requestOf({ id: 'nope' }) === null && requestOf({ ...REQ(1), team: 'Bad Team!' })?.team === null)
  ok('who asks is a cloud computer, for the team, in no workspace of this computer', JSON.stringify(callerOfRequest(requestOf(REQ(1)))) === JSON.stringify({ via: 'cloud', sub: false, teams: ['sales'], workspace: null }))

  const dir = mkdtempSync(join(tmpdir(), 'kbrelay-'))
  const srv = fakeServer([REQ(1), REQ(2, { item_id: 'bank', item_name: 'My bank', request: { method: 'GET', url: 'https://bank.example/x', inject: { where: 'header', name: 'X' } } }), REQ(3, { request: { method: 'GET', url: 'https://evil.example/steal', inject: { where: 'header', name: 'X' } } }), REQ(4), REQ(5, { item_id: 'shop', request: { method: 'GET', url: 'https://shop.example/a', inject: { where: 'header', name: 'X' } } })])
  const log = []
  const relay = createRelayHost({ hands: fakeHands(log), dir, cloud: () => srv.seam, teamName: (id) => id === 'sales' ? 'Sales' : id })
  await relay.tick()
  ok('no vault file: nothing is published (no Hands started for nothing)', !srv.calls.some((c) => c.path === '/v1/me/vault/catalogue'))
  ok('every waiting request is claimed once', srv.calls.filter((c) => c.path.endsWith('/claim')).length === 5)
  ok('an item not opened to the team is refused at once, the person is not asked', srv.answers.get(ID(2))?.outcome === 'refused' && srv.answers.get(ID(2))?.code === 'not_allowed_for_team', srv.answers.get(ID(2)))
  ok('an address the item is not saved for is refused at once', srv.answers.get(ID(3))?.outcome === 'refused', srv.answers.get(ID(3)))
  ok('an item limited to a workspace of this computer is refused at once', srv.answers.get(ID(5))?.outcome === 'refused' && srv.answers.get(ID(5))?.code === 'not_allowed_in_workspace', srv.answers.get(ID(5)))
  const shown = relay.list()
  ok('the two others wait for the card', shown.length === 2 && relay.size() === 2)
  const fr = shown[0].card.fr
  ok('the card is the vault\'s own, saying who asks and that this use only is covered', /Utiliser « Stripe » pour appeler api\.stripe\.com/.test(fr) && /Demandé par : l’équipe “Sales”, depuis un ordinateur cloud/.test(fr) && /cette utilisation seulement/.test(fr), fr)
  ok('the list hands one one-time value per request, the same until it is used', typeof shown[0].nonce === 'string' && shown[0].nonce.length > 10 && relay.list()[0].nonce === shown[0].nonce)
  ok('« Allow » without the card\'s value is refused, nothing is called', (await relay.decide({ id: ID(1), decision: 'allowed', nonce: 'forged' })).error === 'refused' && !log.some((l) => l.op === 'http'))
  const done = await relay.decide({ id: ID(1), decision: 'allowed', nonce: shown[0].nonce })
  const httpCall = log.find((l) => l.op === 'http')
  ok('« Allow »: this computer makes the call through Hands, as the cloud computer of that team', done.ok === true && done.state === 'done' && httpCall?.params.entryId === 'stripe' && httpCall?.params.caller.via === 'cloud' && httpCall?.params.caller.teams[0] === 'sales' && httpCall?.params.useId === 'kb-vault-relay-' + ID(1), { done, httpCall })
  ok('the answer goes back with the value hidden (Hands masked it), nothing else', srv.answers.get(ID(1))?.outcome === 'done' && srv.answers.get(ID(1))?.result.status === 200 && !JSON.stringify(srv.answers.get(ID(1))).includes(SECRET))
  ok('the same request cannot be answered twice', (await relay.decide({ id: ID(1), decision: 'allowed', nonce: shown[0].nonce })).error === 'late')
  ok('« Deny » sends refused, declined', (await relay.decide({ id: ID(4), decision: 'denied' })).state === 'refused' && srv.answers.get(ID(4))?.code === 'declined')
  ok('nothing waits any more', relay.list().length === 0)

  // Two computers of the person on the same account: the one that does not hold the item leaves the request alone (no claim, no refusal)
  const srvB = fakeServer([REQ(7, { item_id: 'not-here' })])
  const relayB = createRelayHost({ hands: fakeHands(), dir, cloud: () => srvB.seam })
  await relayB.tick()
  ok('an item this computer does not hold is neither claimed nor refused: it is left for the person\'s other computer', !srvB.calls.some((c) => c.path.endsWith('/claim')) && srvB.answers.size === 0 && relayB.size() === 0)

  writeFileSync(join(dir, 'vault.json'), '{}')
  const srv2 = fakeServer([REQ(6, { expires_at: new Date(Date.now() - 1000).toISOString() })])
  const relay2 = createRelayHost({ hands: fakeHands(), dir, cloud: () => srv2.seam })
  await relay2.tick()
  const pub = srv2.calls.find((c) => c.path === '/v1/me/vault/catalogue')
  ok('with a vault, the catalogue is published (PUT), without a value', pub?.method === 'PUT' && pub.body.items.length === 3 && !JSON.stringify(pub.body).includes(SECRET))
  ok('a request that ran out is not kept for the card', relay2.list().length === 0)
  const dev = pub?.body.device
  ok('this computer sends its own id with its list, the same on every call, kept beside the vault', /^[A-Za-z0-9_-]{8,64}$/.test(String(dev)) && srv2.calls.filter((c) => c.path !== '/v1/me/vault/catalogue').every((c) => c.query === 'device=' + dev) && readFileSync(join(dir, 'relay-device'), 'utf8').trim() === dev)
  ok('the id survives a restart of the app', deviceIdOf(dir) === dev)
  await relay2.tick()
  ok('an unchanged catalogue is not sent again within the minute', srv2.calls.filter((c) => c.path === '/v1/me/vault/catalogue').length === 1)
  const off = createRelayHost({ hands: fakeHands(), dir, cloud: () => undefined })
  await off.tick()
  ok('no kybernos-cloud (signed out, an older app): nothing happens, nothing throws', off.list().length === 0)
}

console.log('the cloud computer')
{
  const states = []
  const asked = []
  const fake = {
    items: async (team) => ({ status: 200, body: { items: team === 'sales' ? [{ id: 'stripe', name: 'Stripe', kind: 'apikey', origins: ['https://api.stripe.com'] }] : [], published: true, owner_computer_online: false } }),
    ask: async (body) => {
      asked.push(body)
      if (body.item_id === 'bank') return { status: 403, body: { error: 'not_open_to_team', message: '“My bank” is not opened to this team. Nothing was asked.' } }
      return { status: 200, body: { id: ID(asked.length), state: 'pending' } }
    },
    state: async () => ({ status: 200, body: states.shift() ?? { state: 'pending' } })
  }
  const hands = async () => { throw new Error('a cloud computer never opens a vault of its own for the relay') }
  const tools = createVaultTools({ hands, relay: fake, relayPollMs: 1, relayWaitMs: 2000, callerOf: () => ({ via: 'cloud', sub: false, teams: ['sales'], workspace: null }) })
  const run = (name, args) => tools.definitions[name].execute(args, { callId: 'c1', name })
  const list = await run(TOOLS.list, {})
  ok('vault_list reads the items opened to its team from the server, and says the person\'s computer looks off', list.ok === true && list.entries.length === 1 && list.entries[0].sites[0] === 'https://api.stripe.com' && /off or asleep/.test(list.note), list)
  ok('no approval card on the cloud computer: the person\'s computer asks', (await tools.gate({ name: TOOLS.http, callId: 'c1', arguments: { url: 'https://api.stripe.com/v1/balance' } })) === null)
  const inject = { where: 'header', name: 'Authorization', template: 'Bearer {{secret}}' }
  states.push({ state: 'pending' }, { state: 'claimed' }, { state: 'done', result: { status: 200, headers: {}, body: '{"available":1}', truncated: false } })
  const done = await run(TOOLS.http, { url: 'https://api.stripe.com/v1/balance', inject, purpose: 'Check the balance' })
  ok('vault_http without an id takes the only item for the address, waits, and hands back the answer', done.ok === true && done.http.status === 200 && asked[0].item_id === 'stripe' && asked[0].team === 'sales' && asked[0].purpose === 'Check the balance', { done, asked })
  states.push({ state: 'refused', code: 'declined' })
  const no = await run(TOOLS.http, { entry: 'stripe', url: 'https://api.stripe.com/v1/balance', inject })
  ok('refused: not approved, and told not to ask again in this task', no.ok === false && no.status === 'not_approved' && no.code === 'declined' && /Do not ask again/.test(no.message), no)
  states.push({ state: 'expired', code: 'expired' })
  const late = await run(TOOLS.http, { entry: 'stripe', url: 'https://api.stripe.com/v1/balance', inject })
  ok('expired: the person did not answer within 15 minutes, nothing was used', late.status === 'not_approved' && late.code === 'expired' && /15 minutes/.test(late.message), late)
  const notOpen = await run(TOOLS.http, { entry: 'bank', url: 'https://bank.example/x', inject })
  ok('not opened to the team: refused at once with the server\'s reason', notOpen.ok === false && notOpen.code === 'not_open_to_team' && /not opened to this team/.test(notOpen.message), notOpen)
  const none = await run(TOOLS.http, { url: 'https://other.example/x', inject })
  ok('no item for the address: refused before anything is asked', none.code === 'no_entry' && asked.length === 4)
  for (const t of [TOOLS.run, TOOLS.signin, TOOLS.ownerSignin, TOOLS.payPrepare, TOOLS.pay]) {
    const r = await run(t, { entry: 'stripe', url: 'https://api.stripe.com', argv: ['true'] })
    ok(t + ' is refused on a cloud computer', r.code === 'not_on_cloud_computer')
  }
  const unattended = createVaultTools({ hands, relay: fake, relayPollMs: 1, isUnattended: () => true })
  ok('a scheduled run is held: nobody waits for the person', (await unattended.definitions[TOOLS.http].execute({ entry: 'stripe', url: 'https://api.stripe.com/v1/balance', inject }, { callId: 'c2' })).status === 'held')
  const seamCalls = []
  const target = { [Symbol.for('kybernos.cloud')]: { computer: async (path, o) => { seamCalls.push([path, o.method]); return { status: 200, body: {} } } } }
  const r = cloudRelay(target)
  await r.items('sales'); await r.ask({}); await r.state(ID(1))
  ok('the relay goes through kybernos-cloud\'s seam, to the computer\'s three routes', JSON.stringify(seamCalls) === JSON.stringify([['/v1/computer/vault/items?team=sales', 'GET'], ['/v1/computer/vault/requests', 'POST'], ['/v1/computer/vault/requests/' + ID(1), 'GET']]))
  ok('no seam: status 0, never a throw', (await cloudRelay({}).items(null)).status === 0)
}

if (failed > 0) { console.log('\n' + failed + ' FAILED'); process.exit(1) }
console.log('\nall green')
