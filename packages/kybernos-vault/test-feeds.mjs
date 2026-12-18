// Live feeds (Adaptive UI 1.2): one approval, one address, one rhythm, while the card stays open, 2 hours at most. Over fakes: no Hands, no network.
//   node packages/kybernos-vault/test-feeds.mjs
import { createFeeds, FEED_FAILURES, FEED_MAX_MS, FEED_START_MS, idleMs, parseFeed, pick } from './vault-feeds.mjs'
import { createVaultRoutes } from './vault-routes.mjs'
import { createVaultTools, feedApprovalText, TOOLS } from './vault-tools.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400))); if (!cond) failed += 1 }

const GOOD = { url: 'https://api.example.com/v1/stock?sku=42', inject: { where: 'header', name: 'X-API-Key' }, path: 'data.level', every: 30, label: 'Stock entrepôt', unit: 'unités' }

console.log('what a feed may ask')
{
  ok('a plain GET with a key header, a path, a rhythm and a label is accepted', parseFeed(GOOD).ok === true)
  const refused = {
    'a POST': { ...GOOD, method: 'POST' },
    'an extra header': { ...GOOD, headers: { 'x-a': '1' } },
    'a body': { ...GOOD, body: '{}' },
    'http': { ...GOOD, url: 'http://api.example.com/v1/stock' },
    'a user in the address': { ...GOOD, url: 'https://u:p@api.example.com/x' },
    'an action parameter': { ...GOOD, url: 'https://api.example.com/x?action=delete' },
    'a header that is not an authorization header': { ...GOOD, inject: { where: 'header', name: 'Cookie' } },
    'a body injection': { ...GOOD, inject: { where: 'body' } },
    'a query name that is not a key': { ...GOOD, inject: { where: 'query', name: 'redirect' } },
    'a template without the secret': { ...GOOD, inject: { where: 'header', name: 'Authorization', template: 'Bearer x' } },
    'a rhythm of 1 s': { ...GOOD, every: 1 },
    'no label': { ...GOOD, label: '  ' },
    'a path that is code': { ...GOOD, path: 'data[0]' },
    'an unknown inject key': { ...GOOD, inject: { where: 'header', name: 'Authorization', url: 'x' } }
  }
  for (const [what, a] of Object.entries(refused)) ok('refused: ' + what, parseFeed(a).ok === false, parseFeed(a))
  ok('a key parameter of the address is accepted', parseFeed({ ...GOOD, inject: { where: 'query', name: 'api_key' } }).ok === true)
  ok('a label and a unit are clipped', parseFeed({ ...GOOD, label: 'x'.repeat(300), unit: 'y'.repeat(50) }).feed.label.length === 80 && parseFeed({ ...GOOD, unit: 'y'.repeat(50) }).feed.unit.length === 12)
}

console.log('the number in the answer')
{
  ok('a nested number', pick({ data: { level: 12 } }, 'data.level') === 12)
  ok('an index in a list', pick({ rates: [{ value: 1.08 }] }, 'rates.0.value') === 1.08)
  ok('a numeric text', pick({ p: ' 1.0842 ' }, 'p') === 1.0842)
  ok('not a number: null', pick({ p: 'abc' }, 'p') === null && pick({ p: { v: 1 } }, 'p') === null && pick({ p: Infinity }, 'p') === null)
  ok('a missing key: null', pick({ a: 1 }, 'b') === null && pick(null, 'a') === null)
  ok('no prototype walk', pick({}, 'constructor') === null && pick({}, '__proto__') === null)
}

console.log('a grant, read by a card')
{
  let t = 1_000_000
  const sent = []
  let answer = { status: 200, body: JSON.stringify({ data: { level: 10 } }) }
  const feeds = createFeeds({ now: () => t, random: () => 'A'.repeat(22), call: async (g, useId) => { sent.push(useId); return typeof answer === 'function' ? answer() : answer } })
  const g = feeds.grant({ chat: 'chat-1', entry: { id: 'e1', name: 'Stock API' }, caller: null, feed: parseFeed(GOOD).feed })
  ok('the grant has an id, the rhythm and a 2-hour end', g.id === 'kvf_' + 'A'.repeat(22) && g.every === 30 && g.expiresAt === t + FEED_MAX_MS)
  const r1 = await feeds.read(g.id)
  ok('the first read asks the site once and returns the number', r1.ok === true && r1.points.length === 1 && r1.points[0].v === 10 && sent.length === 1, r1)
  ok('the card gets no address, no entry and no answer text', !JSON.stringify(r1).includes('example.com') && !JSON.stringify(r1).includes('e1') && !('body' in r1))
  t += 5_000
  const r2 = await feeds.read(g.id)
  ok('a read sooner than the rhythm sends nothing and repeats the number', r2.cached === true && sent.length === 1 && r2.points.length === 1)
  t += 30_000
  answer = { status: 200, body: JSON.stringify({ data: { level: '11' } }) }
  const [a, b] = await Promise.all([feeds.read(g.id), feeds.read(g.id)])
  ok('two tabs at the same moment make one request', sent.length === 2 && a.points.length === 2 && b.points.length === 2)
  t += 30_000
  answer = { status: 500, body: 'oops' }
  const r3 = await feeds.read(g.id)
  ok('a failure keeps the points and says why', r3.ok === true && r3.error === 'site_status_500' && r3.points.length === 2, r3)
  t += 30_000
  answer = { status: 200, body: JSON.stringify({ data: {} }) }
  ok('no number at the path is a failure', (await feeds.read(g.id)).error === 'no_number_at_path')
  t += 30_000
  answer = { status: 200, body: 'not json' }
  ok('an answer that is not JSON is a failure', (await feeds.read(g.id)).error === 'not_json')
  t += 30_000
  answer = { status: 200, body: '{}', truncated: true }
  ok('a cut answer is a failure', (await feeds.read(g.id)).error === 'answer_too_large')
  t += 30_000
  answer = () => { const e = new Error('x'); e.code = 'locked'; throw e }
  const r5 = await feeds.read(g.id)
  ok('after ' + FEED_FAILURES + ' failures in a row the feed ends', r5.ok === false && r5.ended === 'failing', r5)
  ok('… and stays ended', (await feeds.read(g.id)).ended === 'unknown')
}

console.log('when it ends')
{
  let t = 0
  let n = 0
  const feeds = createFeeds({ now: () => t, random: () => String(n++).padStart(22, 'B'), call: async () => ({ status: 200, body: '{"v":1}' }) })
  const feed = { ...parseFeed(GOOD).feed, path: 'v' }
  const g1 = feeds.grant({ chat: 'c', entry: { id: 'e', name: 'n' }, feed })
  t += FEED_START_MS + 1
  ok('a card that never read within 5 minutes: ended (closed)', (await feeds.read(g1.id)).ended === 'closed')
  const g2 = feeds.grant({ chat: 'c', entry: { id: 'e', name: 'n' }, feed })
  await feeds.read(g2.id)
  t += idleMs(30) + 1
  ok('a card not read for three rhythms: ended (closed)', (await feeds.read(g2.id)).ended === 'closed')
  const g3 = feeds.grant({ chat: 'c', entry: { id: 'e', name: 'n' }, feed })
  let first = null
  for (let i = 0; i < 300 && first === null; i++) { t += 30_000; const r = await feeds.read(g3.id); if (r.ok !== true) first = { r, t } }
  ok('2 hours after the yes: ended (expired), however often it is read', first?.r.ended === 'expired' && first.t >= g3.expiresAt && first.t - g3.expiresAt < 30_000, first)
  const g4 = feeds.grant({ chat: 'c', entry: { id: 'e', name: 'n' }, feed })
  const g5 = feeds.grant({ chat: 'c', entry: { id: 'e', name: 'n' }, feed })
  ok('a new grant for the same card replaces the old one', (await feeds.read(g4.id)).ended === 'unknown' && (await feeds.read(g5.id)).ok === true)
  feeds.grant({ chat: 'other', entry: { id: 'e', name: 'n' }, feed })
  ok('Stop or « Revoke vault » ends the feeds of that chat only', feeds.revokeChat('c') === 1 && (await feeds.read(g5.id)).ended === 'unknown' && feeds.list().length === 1)
  ok('a made-up id is unknown, nothing sent', (await feeds.read('kvf_' + 'Z'.repeat(22))).ended === 'unknown' && (await feeds.read('../x')).ended === 'unknown')
}

console.log('the tool: one card, then a grant')
{
  const ENTRY = { id: 'e-stock', kind: 'apikey', name: 'Stock API', origins: ['https://api.example.com'], updatedAt: 5 }
  let entries = [ENTRY]
  const asked = []
  let decision = 'allowed-once'
  let t = 0
  const feeds = createFeeds({ now: () => t, call: async () => ({ status: 200, body: '{"data":{"level":3}}' }) })
  let callerNow = null
  let unattended = false
  const tools = createVaultTools({
    hands: async () => ({ call: async (op) => { if (op === 'list') return entries; throw new Error('only list') } }),
    requestHttpApproval: async (r) => { asked.push(r); return typeof decision === 'function' ? decision() : decision },
    chatOf: () => 'chat-9',
    callerOf: () => callerNow,
    isUnattended: () => unattended,
    feeds
  })
  const def = tools.definitions[TOOLS.feed]
  let k = 0
  const exec = () => ({ callId: 'call-' + (++k), agent: { id: 'chat-9', session: 'chat-9' }, name: TOOLS.feed })
  const r = await def.execute({ ...GOOD, entry: 'e-stock' }, exec())
  ok('approved: done, with the grant and the card to write', r.ok === true && r.status === 'done' && /^kvf_/.test(r.feed.id) && r.card.node.feed === 'vault' && r.card.node.grant === r.feed.id, r)
  ok('the owner saw one card naming the site, the rhythm, the number, the 2 hours', asked.length === 1 && asked[0].toolName === 'vault_feed' && /toutes les 30 s/.test(asked[0].displayReason.fr) && /2 h maximum/.test(asked[0].displayReason.fr) && /data\.level/.test(asked[0].displayReason.fr))
  ok('the result holds no address detail beyond what the model sent, and no value', !JSON.stringify(r).includes('secret'))
  ok('the grant is readable by the card', (await feeds.read(r.feed.id)).points[0].v === 3)
  decision = 'rejected'
  const no = await def.execute({ ...GOOD, entry: 'e-stock' }, exec())
  ok('declined: not_approved, no grant', no.status === 'not_approved' && no.code === 'approval_rejected' && feeds.list().length === 1)
  decision = 'allowed-once'
  callerNow = { via: 'messaging' }
  ok('not the owner\'s own chat: refused before any card', (await def.execute({ ...GOOD, entry: 'e-stock' }, exec())).code === 'own_chat_only' && asked.length === 2)
  callerNow = null
  unattended = true
  ok('a scheduled run: held, no card', (await def.execute({ ...GOOD, entry: 'e-stock' }, exec())).status === 'held' && asked.length === 2)
  unattended = false
  ok('another site than the entry\'s: refused, no card', (await def.execute({ ...GOOD, entry: 'e-stock', url: 'https://evil.example.org/x' }, exec())).status === 'refused' && asked.length === 2)
  ok('a POST: refused, no card', (await def.execute({ ...GOOD, entry: 'e-stock', method: 'POST' }, exec())).code === 'feed_get_only' && asked.length === 2)
  decision = () => { tools.tasks.revoke('chat-9'); return 'allowed-once' }
  ok('Stop while the card waits: the yes is not kept', (await def.execute({ ...GOOD, entry: 'e-stock' }, exec())).code === 'grant_invalidated')
  decision = () => { entries = [{ ...ENTRY, updatedAt: 6 }]; return 'allowed-once' }
  ok('the entry changed while the card waited: the yes is not kept', (await def.execute({ ...GOOD, entry: 'e-stock' }, exec())).code === 'grant_invalidated')
  decision = 'allowed-once'
  const e = exec()
  await def.execute({ ...GOOD, entry: 'e-stock' }, e)
  ok('one execution cannot be replayed', (await def.execute({ ...GOOD, entry: 'e-stock' }, e)).code === 'invalid_execution')
  const without = createVaultTools({ hands: async () => ({ call: async () => entries }), requestHttpApproval: async () => 'allowed-once', chatOf: () => 'c' })
  ok('without the feed store: a plain error, no card', (await without.definitions[TOOLS.feed].execute({ ...GOOD }, exec())).code === 'feeds_unavailable')
  const card = feedApprovalText({ entry: ENTRY, feed: { ...parseFeed(GOOD).feed, every: 300 } })
  ok('the card says « toutes les 5 min » for 300 s and names the header', /toutes les 5 min/.test(card.fr) && /X-API-Key/.test(card.fr) && /every 5 min/.test(card.en))
}

console.log('the route the card reads')
{
  const feeds = createFeeds({ call: async () => ({ status: 200, body: '{"v":7}' }) })
  const g = feeds.grant({ chat: 'c', entry: { id: 'e', name: 'n' }, feed: { ...parseFeed(GOOD).feed, path: 'v' } })
  const send = (routes, url, guard) => new Promise((resolve) => {
    const res = { status: 0, body: '', writeHead (s) { this.status = s }, setHeader () {}, end (b) { resolve({ status: this.status, json: JSON.parse(b) }) } }
    routes['/kybernos-vault/feed'].handle({ method: 'GET', url, headers: {} }, res)
  })
  const routes = createVaultRoutes({ seam: {}, guard: () => null, feeds })
  const r = await send(routes, '/kybernos-vault/feed?id=' + g.id)
  ok('a known grant: 200 with the points', r.status === 200 && r.json.feed.points[0].v === 7, r)
  const u = await send(routes, '/kybernos-vault/feed?id=kvf_nope')
  ok('an unknown id: 200 with ended unknown (the card stops)', u.status === 200 && u.json.feed.ended === 'unknown')
  const shut = createVaultRoutes({ seam: {}, guard: () => ({ status: 401, error: 'sign_in_required' }), feeds })
  ok('without the browser session: 401', (await send(shut, '/kybernos-vault/feed?id=' + g.id)).status === 401)
  const none = createVaultRoutes({ seam: {}, guard: () => null })
  ok('no feed store: 503', (await send(none, '/kybernos-vault/feed?id=' + g.id)).status === 503)
}

console.log(failed === 0 ? 'ALL GOOD' : failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
