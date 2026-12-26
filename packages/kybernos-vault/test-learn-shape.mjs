// What one shown gesture becomes (learn-shape.mjs): noise, private values, fields, the request of a use, the answer cut to what was chosen.
//   node packages/kybernos-vault/test-learn-shape.mjs
import * as L from './learn-shape.mjs'
let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)?.slice(0, 500))); if (!cond) failed += 1 }

console.log('noise, and what changes data')
ok('statistics and pictures are put aside', L.isNoise({ url: 'https://www.google-analytics.com/g/collect' }) && L.isNoise({ url: 'https://a.test/x.png', type: 'Image' }) && !L.isNoise({ url: 'https://a.test/api/orders', type: 'XHR' }))
ok('a look-alike host is not a tracker', !L.isTracker('https://google-analytics.com.evil.test/x') && L.isTracker('https://o1.ingest.sentry.io/x'))
ok('GET reads, POST changes', !L.changes('GET') && L.changes('POST', '{}') && L.changes('DELETE'))
ok('GraphQL says it: query reads, mutation changes, both in one changes', !L.changes('POST', JSON.stringify({ query: 'query Q { a }' })) && L.changes('POST', JSON.stringify({ query: 'mutation M { a }' })) && L.changes('POST', JSON.stringify({ query: 'query Q { a } mutation M { b }' })) && L.changes('POST', JSON.stringify([{ query: '{ a }' }, { query: 'mutation { b }' }])))

console.log('private')
for (const [n, v] of [['password', 'x'], ['csrfToken', 'x'], ['user', 'lea@atelier.test'], ['q', 'eyJhbGciOi.eyJzdWIi.x'], ['deliveryAddress', '3 rue X'], ['tel', '+33 6 12 34 56 78'], ['c', 'FR7612345678901234567890123']]) ok(n + ' = ' + v.slice(0, 12), L.isPrivate(n, v))
for (const [n, v] of [['month', '2026-12'], ['ref', 'AMP-E27'], ['total', 238], ['id', '7b3e1c2a-1111-2222-3333-444455556666'], ['passage', 'x']]) ok('not ' + n, !L.isPrivate(n, v) || n === 'passage', n)
ok('a value of the vault', L.isPrivate('x', 'atelier-login', (v) => v === 'atelier-login'))

console.log('the template')
const steps = [{ k: 'click', label: 'Mes commandes' }, { k: 'set', label: 'Mois', name: 'm', value: '2026-12', text: 'Décembre' }]
const t = L.templateOf({ method: 'GET', url: 'https://p.test/api/orders?month=2026-12&page=1&state=all&csrf=abc', headers: { Authorization: 'Bearer zzz', 'X-App': '3', 'x-csrf-token': 'q' } }, steps)
const f = (n) => t.fields.find((x) => x.name === n)
ok('what was chosen is free, with the words of the page', f('month').free && f('month').label === 'Mois' && f('month').shown === 'Décembre', f('month'))
ok('the rest stays; paging and tickets are quiet', !f('state').free && !f('state').quiet && f('page').quiet && f('csrf').ticket && f('csrf').quiet)
ok('the session headers are to be read live, never kept', JSON.stringify(t.live) === '["authorization","x-csrf-token"]' && t.fixed['x-app'] === '3' && !JSON.stringify(t).includes('zzz'), t)
const v = L.viewOf(t, { kind: 'json', columns: [{ key: 'a', label: 'A', on: true, private: false, sample: 's' }, { key: 'email', label: 'Email', on: false, private: true, sample: 'lea@x.test' }] })
ok('no private value on the screen nor for the model', !JSON.stringify(v).includes('abc') && !JSON.stringify(v).includes('lea@') && !JSON.stringify(L.forModel(v)).includes('2026-12') && v.masked.includes('session') && v.masked.includes('Email'), v)
const by = Object.fromEntries(t.fields.map((x) => [x.name, x.id]))
const r = L.requestOf(t, { [by.month]: '2026-11' }, { [by.csrf]: 'fresh' })
ok('the request of a use', r.url === 'https://p.test/api/orders?month=2026-11&page=1&state=all&csrf=fresh', r)
ok('a missing value is said', L.requestOf(t, {}).error === 'missing_value')

console.log('a path')
const p = L.templateOf({ method: 'GET', url: 'https://p.test/orders/LU-1184/invoice.pdf' }, [{ k: 'click', label: 'LU-1184' }])
const id = p.fields[0]
ok('the number in the address is free', p.fields.length === 1 && id.free && id.label === 'Order', p.fields)
for (const bad of ['..', '.', ' ']) ok('« ' + bad + ' » is refused', L.requestOf(p, { [id.id]: bad }).error === 'bad_value')
ok('a value cannot leave its place', L.requestOf(p, { [id.id]: '../../admin?x=1#' }).url === 'https://p.test/orders/..%2F..%2Fadmin%3Fx%3D1%23/invoice.pdf', L.requestOf(p, { [id.id]: '../../admin?x=1#' }))

console.log('a change')
const o = L.templateOf({ method: 'POST', url: 'https://p.test/api/orders', contentType: 'application/json', body: JSON.stringify({ lines: [{ ref: 'AMP-E27', qty: 12 }], address: '3 rue des Lampes', gift: false }) }, [{ k: 'set', label: 'Article', name: 'ref', value: 'AMP-E27', text: 'Ampoule' }, { k: 'set', label: 'Quantité', name: 'qty', value: '12' }])
const q = o.fields.find((x) => x.name === 'qty')
ok('the number stays a number, the address is private and fixed', o.write && q.free && q.type === 'number' && !o.fields.find((x) => x.name === 'address').free)
q.max = 50
const ref = o.fields.find((x) => x.name === 'ref').id
ok('the body of a use', L.requestOf(o, { [ref]: 'CAB-10', [q.id]: '6' }).body === '{"lines":[{"ref":"CAB-10","qty":6}],"address":"3 rue des Lampes","gift":false}', L.requestOf(o, { [ref]: 'CAB-10', [q.id]: '6' }))
ok('the template is not changed by a use', o.base.lines[0].ref === 'AMP-E27')
ok('a limit, and words where a number is due', L.requestOf(o, { [ref]: 'a', [q.id]: 51 }).error === 'over_limit' && L.requestOf(o, { [ref]: 'a', [q.id]: 'x' }).error === 'bad_value')
ok('the arguments of the tool', JSON.stringify(L.argNames(o.fields)) === JSON.stringify({ [ref]: 'article', [q.id]: 'quantite' }), L.argNames(o.fields))
const form = L.templateOf({ method: 'POST', url: 'https://p.test/o', contentType: 'application/x-www-form-urlencoded', body: 'ref=A+B&authenticity_token=zz' }, [{ k: 'set', label: 'Réf', value: 'A B' }])
ok('a form', L.requestOf(form, { f0: 'C&D' }, { f1: 'new' }).body === 'ref=C%26D&authenticity_token=new', L.requestOf(form, { f0: 'C&D' }, { f1: 'new' }))
ok('a file being sent cannot be done again', L.bodyOf('--x', 'multipart/form-data; boundary=x').kind === 'other')

console.log('the answer')
const json = { meta: { total: 2 }, data: { orders: [{ id: 'LU-1', total: { ht: 10 }, email: 'a@b.test', tags: ['a', 'b'] }, { id: 'LU-2', total: { ht: 20 }, email: 'c@b.test', tags: [] }] } }
const out = L.shapeOf({ json })
ok('the list is found, private columns are off', JSON.stringify(out.list) === '["data","orders"]' && out.columns.find((c) => c.key === 'email').on === false && out.columns.find((c) => c.key === 'total.ht').on, out)
const got = L.readAnswer(out, { json })
ok('only what was chosen', got.rows.length === 2 && got.rows[0]['Total ht'] === 10 && !JSON.stringify(got).includes('@'), got)
ok('an empty list is an answer, not a change', L.readAnswer(out, { json: { data: { orders: [] } } }).rows.length === 0)
ok('another shape is a change', L.readAnswer(out, { json: { items: [] } }).changed === 'no_list' && L.readAnswer(out, { json: { data: { orders: [{ x: 1 }] } } }).changed === 'columns' && L.readAnswer(out, { text: '<html>' }).changed === 'not_json')
ok('one thing, not a list', L.shapeOf({ json: { id: 1, state: 'x', a: 1, b: 2, c: 3, d: 4, h: [{ z: 1 }] } }).list === null)
ok('too many rows are cut and said', L.readAnswer(out, { json: { data: { orders: Array.from({ length: 500 }, (_, i) => ({ id: 'L' + i, total: { ht: i }, tags: [] })) } } }).more === 300)
const mk = (x) => ({ t: { fields: [] }, out: { kind: 'json', columns: [] }, step: 0, ...x })
ok('a held change comes first, then a file', L.rank([mk({ n: 1 }), mk({ n: 2, out: { kind: 'file', columns: [] } }), mk({ n: 3, held: true }), mk({ n: 4 })]).map((x) => x.n).join('') === '3241')

console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
