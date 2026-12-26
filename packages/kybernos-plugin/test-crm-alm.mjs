// The lists of the CRM (apps/crm/index.html): a sentence becomes criteria, the total follows the filter, and nothing drawn or proposed is invented.
// Run: node --test packages/kybernos-plugin/test-crm-alm.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('./apps/crm/index.html', import.meta.url), 'utf8')
const between = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i > 0 && j > i, a); return html.slice(i, j) }
const block = between('  const word =', '  function activityTypeMeta(type) {')
const at = (days, hour = 9) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.toISOString() }
const db = {
  companies: [{ id: 'a', name: 'Atelier <b>', industry: 'Design', location: 'Lyon', arr: 80000 }, { id: 'b', name: 'Banque Morel', industry: 'Banque', location: 'Paris', arr: 0 }],
  contacts: [
    { id: 'c1', name: 'Claire Bennett', role: 'Achats', companyId: 'a', email: 'c@x.example', phone: '', stage: 'Customer', dealValue: 100, source: 'Salon', needsAction: false },
    { id: 'c2', name: 'Marc Oliveira', role: '', companyId: 'b', email: '', phone: '', stage: 'Proposal', dealValue: 200, source: 'Salon', needsAction: true }
  ],
  deals: [
    { id: 'd1', title: 'Refonte', amount: 1200, stage: 'Qualified', odds: 40, contactId: 'c1', companyId: 'a' },
    { id: 'd2', title: 'Audit', amount: 9000, stage: 'Won', odds: 100, contactId: 'c1', companyId: 'a' },
    { id: 'd3', title: 'Coffre', amount: 5000, stage: 'Lost', odds: 0, contactId: '', companyId: 'b' }
  ],
  activities: [
    { id: 't1', type: 'call', contactId: 'c1', companyId: 'a', createdAt: at(-45), body: 'x', agentId: 'kaby' },
    { id: 't2', type: 'email', contactId: 'c2', companyId: 'b', createdAt: at(-1), body: 'y', unhandled: true, direction: 'Inbound' },
    { id: 'p1', type: 'task', source: 'plan_call', status: 'planned', contactId: 'c2', companyId: 'b', time: at(-2), createdAt: at(-9), body: 'Rappeler' }
  ]
}
function load (FR = true, page = 'contacts', data = db) {
  const ui = { page, recordType: null }, opened = [], asked = []
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
  const make = new Function('ui', 'FR', 'db', 'esc', 'openWork', 'askKaby', `
    const DAY_MS = 86400000, LOCALE = FR ? 'fr-FR' : 'en-GB', STAGES = ['Lead','Qualified','Proposal','Customer'], bizState = {}, samples = {}
    const contactById = id => db.contacts.find(c => c.id === id), companyById = id => db.companies.find(c => c.id === id)
    const fmtMoney = n => Math.round(Number(n || 0)) + ' EUR', ic = () => '', inFrench = s => s, agentLabel = a => a.agentId === 'kaby' ? 'Kaby' : '', render = () => {}
    const who = c => c.name
    ${block}
    return { TABLES, understand, fitting, listState, showOnly, totalOf, shownRows, ideasOf, criteria, stagesRing, DO, forecastOf, condText, saySearch, FILTER_OF, sumBand, trying }`)
  return { ui, opened, asked, ...make(ui, FR, data, esc, (...a) => opened.push(a), (t) => asked.push(t)) }
}
const found = (m, page, q) => { m.ui.page = page; const t = m.TABLES[page]; return m.fitting(t, m.understand(t, q).f).map((r) => r.id).join() }

test('a sentence is understood in French and in English, and an unknown word is looked for', () => {
  const m = load()
  assert.equal(found(m, 'deals', 'ouvertes de plus de 1 000 €'), 'd1')
  assert.equal(found(m, 'deals', 'entre 4k et 10k'), 'd2,d3')
  assert.equal(found(m, 'deals', 'signature plus de 30 %'), 'd1,d2')
  assert.equal(found(m, 'contacts', 'clients sans nouvelles depuis 30 jours'), 'c1')
  assert.equal(found(m, 'contacts', 'à relancer'), 'c2')
  assert.equal(found(m, 'contacts', 'oliveira'), 'c2')
  assert.equal(found(m, 'companies', 'Paris, sans affaire ouverte'), 'b')
  assert.equal(found(m, 'activities', 'appels de Kaby'), 't1')
  assert.deepEqual(m.understand(m.TABLES.deals, 'les plus grosses affaires').sort, ['amount', -1])
  const en = load(false)
  assert.equal(found(en, 'deals', 'open over 1,000 €'), 'd1')
  assert.equal(found(en, 'activities', 'calls'), 't1')
})

test('the total follows the filter: open deals, then what was won or lost', () => {
  const m = load(true, 'deals'), t = m.TABLES.deals
  const total = () => { const l = m.shownRows(t), x = m.totalOf(t, l); return [x[0], x[2](l)].join() }
  assert.equal(total(), 'open,1200 EUR')
  m.showOnly('deals', [['stage', 'in', ['Won']]])
  assert.equal(total(), 'won,9000 EUR')
  m.showOnly('deals', [['stage', 'in', ['Lost']]])
  assert.equal(total(), 'lost,5000 EUR')
  assert.equal(m.forecastOf(db.deals), 480, 'closed deals are out of the forecast')
})

test('typing replaces what the last sentence said, never what the panel holds; each page keeps its own state', () => {
  const m = load()
  m.showOnly('contacts', m.FILTER_OF.Customer)
  m.saySearch('salon')
  m.saySearch('sal')
  assert.deepEqual(m.listState().flt.map((f) => f[0]), ['stage', '*'])
  m.saySearch('')
  assert.deepEqual(m.listState().flt.map((f) => f[0]), ['stage'])
  assert.deepEqual(m.FILTER_OF.Customer, [['stage', 'in', ['Customer']]])
  m.ui.page = 'deals'
  assert.deepEqual(m.listState().flt, [])
})

test('the panel only offers criteria that tell the records apart, and what a record holds is never markup', () => {
  const m = load()
  assert.deepEqual(m.criteria(m.TABLES.contacts).map((x) => x.f.n), ['stage', 'last'], 'one contact per company, the same source: no use here')
  m.ui.page = 'companies'
  m.trying.companies = 'worth'
  const band = m.sumBand(m.TABLES.companies, m.shownRows(m.TABLES.companies))
  assert.doesNotMatch(band, /<b>"|Atelier <b>/)
  assert.match(band, /Atelier &#60;b&#62;/)
  m.ui.page = 'contacts'
  const ring = m.stagesRing(m.TABLES.contacts, [...db.contacts, { stage: '<unknown>' }], '33 %', '')
  assert.doesNotMatch(ring, /unknown/)
})

test('an idea comes from the record: a message left without an answer first, a late step next, and nothing is sent without an agreement', () => {
  const m = load()
  const ideas = m.ideasOf('contacts', db.contacts[1])
  assert.deepEqual(ideas.slice(0, 3).map((x) => x[0]), ['reply', 'late', 'deal'])
  assert.match(ideas[0][5], /sans mon accord/)
  assert.ok(!ideas.some((x) => x[0] === 'plan'), 'a step is already planned')
  m.DO.idea('contacts|c2|reply')
  assert.equal(m.asked.length, 1)
  m.DO.idea('contacts|c2|deal')
  assert.deepEqual(m.opened[0], [false, '', { contactId: 'c2', companyId: 'b', stage: 'Proposal', amount: 200 }])
  assert.deepEqual(m.ideasOf('deals', db.deals[2]).map((x) => x[0]), ['why'])
})

test('the CRM wears the theme as Products does: the same greys, the same surfaces from the colour behind the frame, told to the built-in CRM alone', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  const vars = (t) => Object.fromEntries([...t.matchAll(/--([a-z0-9-]+):\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()]))
  const smart = read('../kybernos-db/screens/screens.css'), NAMES = { bg: 'side', surface: 'bg', 'surface-2': 'soft', 'surface-hover': 'soft2', border: 'line', 'border-strong': 'line2', ink: 'ink', 'ink-2': 'ink2', 'ink-3': 'ink3', accent: 'dark', 'accent-soft': 'tint', 'accent-text': 'tink', 'accent-ink': 'on' }
  for (const [mine, theirs] of [['light', ':root{--bg'], ['dark', ':root[data-theme=dark]{']]) {
    const a = vars(html.match(new RegExp('\\nhtml\\.embed\\[data-theme=' + mine + '\\] \\{([^}]+)\\}'))[1]), i = smart.lastIndexOf('\n' + theirs), b = vars(smart.slice(i, smart.indexOf('}', i)))
    for (const [x, y] of Object.entries(NAMES)) assert.equal(a[x], b[y], mine + ' ' + x)
  }
  const pairs = (t) => Object.fromEntries([...t.match(/const SURFACES = \{([^}]+)\}/)[1].matchAll(/'?-{0,2}([a-z0-9-]+)'?: (\[[^\]]+\])/g)].map((m) => [m[1], m[2]]))
  const mine = pairs(html), theirs = pairs(read('../kybernos-db/screens/comment.js'))
  for (const k of Object.keys(mine)) assert.equal(mine[k], theirs[NAMES[k]], k)
  const client = read('./client.js')
  assert.match(client, /look: safeUrl === '\/kybernos\/apps\/crm' \? kbPinLook\(frame\) : undefined/)
  // the class of its frame is its own: `.kb-pin-card` is the small card of a project, which lifts and darkens under the pointer
  const css = read('./pinned-apps.css')
  assert.match(client, /safeUrl === '\/kybernos\/apps\/crm' \? ' kb-pin-stand' : ''/)
  assert.equal((css.match(/^\.kb-pin-stand\{/gm) || []).length, 1)
  assert.equal((css.match(/^\s*\.kb-pin-card\{/gm) || []).length, 1)
  assert.match(client, /if \(action === 'crm:font'\) \{[^]{0,160}if \(crmFrameRef\.current !== true\) \{ reply\(false, null, 'unknown_action'\); return \}/)
})
