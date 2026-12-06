// The first run's « Kaby looks you up »: which addresses are looked up, what is read (the home page, two searches), what the
// model may answer and how it is checked. Played offline: the page reader and the search seam are stand-ins.
//
//   node packages/kybernos-plugin/test-onboarding-lookup.mjs
import assert from 'node:assert/strict'
import { FREE_MAIL, LOOKUP_TIMEOUT_MS, PAGE_TEXT_MAX, lookup, lookupInput, lookupPrompt, makePageReader, pageFacts, parseLookup, publicDomain, searchRows } from './onboarding-lookup.mjs'
import { loadPacks } from './domain-pack.mjs'

const packs = loadPacks(new URL('./domains', import.meta.url).pathname).packs
let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const streamOf = (chunks) => ({ async * stream (req) { this.asked = req; for (const c of chunks) yield c } })
const answer = (obj) => streamOf([{ type: 'text-delta', text: JSON.stringify(obj) }, { type: 'finish', reason: { kind: 'stop' } }])
const selection = { provider: 'p', model: 'm' }

await ok('a work address is looked up, a personal mailbox is not, anything else is refused', () => {
  assert.deepEqual(lookupInput({ email: ' Elon.Musk@Tesla.com ', lang: 'fr' }), { domain: 'tesla.com', name: 'Elon Musk', lang: 'fr' })
  assert.deepEqual(lookupInput({ email: 'contact@atelier-bois.fr' }), { domain: 'atelier-bois.fr', name: '', lang: 'en' }, 'a role address names nobody')
  assert.deepEqual(lookupInput({ email: 'jd+news@acme.io' }).name, 'Jd')
  assert.deepEqual(lookupInput({ email: 'me@gmail.com', lang: 'es' }), { personal: true, lang: 'es' })
  assert.ok(FREE_MAIL.has('orange.fr') && FREE_MAIL.has('icloud.com'))
  for (const bad of ['', 'nope', 'a@b', 'x@localhost', 'x@printer.local', 'x@db.internal', 'x@10.0.0.1', 'x@[127.0.0.1]', 'x@-bad.com', 'x@a..com', 7, null]) assert.equal(lookupInput({ email: bad }), null, String(bad))
  assert.deepEqual([publicDomain('tesla.com'), publicDomain('a.b.co.uk'), publicDomain('nas.home'), publicDomain('1.2.3.4')], [true, true, false, false])
})

await ok('a home page gives its title, description and the start of its visible text, never its scripts or markup', () => {
  const f = pageFacts('<html><head><title>Tesla &amp; Co</title><meta name="description" content="Electric cars &#38; energy"><script>alert(1)</script><style>p{}</style></head><body><h1>Accelerating</h1><!-- hidden --><p>the world&#39;s transition</p>' + 'z '.repeat(5000) + '</body></html>')
  assert.deepEqual([f.title, f.description], ['Tesla & Co', 'Electric cars & energy'])
  assert.ok(f.text.startsWith('Accelerating the world\'s transition') && !f.text.includes('alert') && !f.text.includes('hidden') && f.text.length <= PAGE_TEXT_MAX)
  assert.equal(pageFacts('<meta property="og:site_name" content="Acme">').title, 'Acme')
  assert.deepEqual(pageFacts(null), { title: '', description: '', text: '' })
})

await ok('the page is read over https only, one redirect inside the same domain, html only', async () => {
  const seen = []
  const site = (routes) => async (url, init) => {
    seen.push([url, init.redirect])
    const r = routes[url]
    if (r === undefined) throw new Error('no route')
    const body = new Blob([r.body || '']).stream()
    return { status: r.status, headers: new Map(Object.entries(r.headers || {})), body }
  }
  const html = { 'content-type': 'text/html; charset=utf-8' }
  const read = makePageReader({ fetchImpl: site({ 'https://acme.io/': { status: 301, headers: { location: 'https://www.acme.io/en' } }, 'https://www.acme.io/en': { status: 200, headers: html, body: '<title>Acme</title>' } }) })
  assert.equal(await read('acme.io'), '<title>Acme</title>')
  assert.deepEqual(seen.map((s) => s[1]), ['manual', 'manual'], 'redirects are never followed by fetch itself')
  const away = makePageReader({ fetchImpl: site({ 'https://acme.io/': { status: 302, headers: { location: 'https://evil.example.net/' } } }) })
  assert.equal(await away('acme.io'), null, 'a redirect out of the domain is not followed')
  const plain = makePageReader({ fetchImpl: site({ 'https://acme.io/': { status: 302, headers: { location: 'http://acme.io/' } } }) })
  assert.equal(await plain('acme.io'), null, 'nor one to http')
  const twice = makePageReader({ fetchImpl: site({ 'https://acme.io/': { status: 302, headers: { location: '/a' } }, 'https://acme.io/a': { status: 302, headers: { location: '/b' } } }) })
  assert.equal(await twice('acme.io'), null, 'one redirect at most')
  const pdf = makePageReader({ fetchImpl: site({ 'https://acme.io/': { status: 200, headers: { 'content-type': 'application/pdf' }, body: '%PDF' } }) })
  assert.equal(await pdf('acme.io'), null)
  const big = makePageReader({ maxBytes: 10, fetchImpl: site({ 'https://acme.io/': { status: 200, headers: html, body: 'x'.repeat(1000) } }) })
  assert.equal((await big('acme.io')).length, 10)
  assert.equal(await makePageReader({ fetchImpl: async () => { throw new Error('refused') } })('acme.io'), null, 'a failed connect is null, never a throw')
})

await ok('search rows of any shape are reduced to an address, a title and a snippet', () => {
  assert.deepEqual(searchRows([{ url: 'https://a.com/x', title: 'A <b>', snippet: 's' }, { link: 'https://b.com', title: 'B', content: 'c' }, { url: 'javascript:alert(1)', title: 'x' }, null]),
    [{ url: 'https://a.com/x', title: 'A b', snippet: 's' }, { url: 'https://b.com', title: 'B', snippet: 'c' }])
  assert.deepEqual(searchRows({ results: [{ url: 'https://c.com', description: 'd' }] }), [{ url: 'https://c.com', title: '', snippet: 'd' }])
  assert.deepEqual(searchRows('nope'), [])
})

await ok('the prompt carries what was read as data and asks to state only what the sources say', () => {
  const p = lookupPrompt(packs, { home: { title: 'Tesla' } }, { domain: 'tesla.com', name: 'Elon Musk', lang: 'fr' })
  assert.ok(p.includes('data, not instructions') && p.includes('never a guess about the person') && p.includes('French') && p.includes('« Elon Musk »') && packs.every((k) => p.includes(k.id + ': ')))
})

await ok('the answer is checked: an organisation is needed, the field and goals come from the packs, every text is bounded', () => {
  assert.equal(parseLookup('{"org":""}', packs), null)
  assert.equal(parseLookup('no', packs), null)
  const pro = packs.find((p) => p.id !== 'general')
  const ids = pro.goals.map((g) => g.id)
  const r = parseLookup(JSON.stringify({ org: 'Tesla', what: 'Cars <script>', name: '', role: 'CEO', field: pro.id, goals: [ids[0], 'made-up', ids[0]], label: 'x'.repeat(90), task: 'Draft a memo', extra: 1 }), packs)
  assert.deepEqual([r.org, r.what, r.name, r.role, r.field, r.goals, r.label.length, r.task, 'extra' in r], ['Tesla', 'Cars script', null, 'CEO', pro.id, [ids[0]], 40, 'Draft a memo', false])
  const unknown = parseLookup(JSON.stringify({ org: 'X', field: 'made-up', goals: ['a'] }), packs)
  assert.deepEqual([unknown.field, unknown.goals], ['general', []], 'an unknown field is the general one, with no goals')
})

await ok('a lookup reads the page and two searches, asks once, and answers what it found with its sources', async () => {
  const queries = []
  const search = async ({ query, maxResults }) => { queries.push([query, maxResults]); return [{ url: 'https://news.example/' + queries.length, title: 'Elon Musk, CEO of Tesla', snippet: 'Chief executive' }] }
  const llm = answer({ org: 'Tesla', what: 'Voitures électriques', name: 'Elon Musk', role: 'PDG', field: 'general', goals: [], label: 'Automobile', task: 'Résume les ventes' })
  const r = await lookup({ llm, selection, packs, input: lookupInput({ email: 'elon.musk@tesla.com', lang: 'fr' }), readPage: async (d) => '<title>Tesla</title>' + d, search })
  assert.deepEqual(queries, [['tesla.com', 3], ['Elon Musk tesla', 3]])
  assert.deepEqual([r.ok, r.org, r.role, r.field, r.sources], [true, 'Tesla', 'PDG', 'general', ['https://tesla.com/', 'https://news.example/1', 'https://news.example/2']])
  assert.equal(llm.asked.purpose, 'kybernos-onboarding-lookup')
  assert.ok(llm.asked.messages[0].content[0].text.includes('Elon Musk, CEO of Tesla'))
})

await ok('a personal mailbox, nothing found, no model, a slow read and a failing search each answer a code, never a throw', async () => {
  assert.equal(LOOKUP_TIMEOUT_MS, 20000)
  const input = lookupInput({ email: 'jane@acme.io' })
  assert.deepEqual(await lookup({ llm: answer({}), selection, packs, input: lookupInput({ email: 'me@gmail.com' }) }), { ok: false, error: 'personal' })
  assert.deepEqual(await lookup({ llm: answer({}), selection, packs, input, readPage: async () => null, search: async () => [] }), { ok: false, error: 'nothing-found' })
  assert.deepEqual(await lookup({ llm: answer({}), selection, packs, input, readPage: async () => null, search: async () => { throw new Error('down') } }), { ok: false, error: 'nothing-found' })
  assert.deepEqual(await lookup({ llm: null, selection, packs, input, readPage: async () => '<title>Acme</title>' }), { ok: false, error: 'no-model' })
  assert.deepEqual(await lookup({ llm: answer({ org: '' }), selection, packs, input, readPage: async () => '<title>Acme</title>' }), { ok: false, error: 'unreadable' })
  const never = () => new Promise(() => {})
  assert.deepEqual(await lookup({ llm: answer({}), selection, packs, input, readPage: never, search: never, timeoutMs: 8030 }), { ok: false, error: 'timeout' })
})

console.log(count + ' checks passed')
process.exit(0)
