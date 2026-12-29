// The screens of Products, Sales and Real estate and the HelpDesk (screens/smart.js, dash.js, commerce.js, ideas.js, estate.js, helpdesk-smart.js): what they name exists, a sentence becomes the right filter,
// the page of one app alone may ask for a map, and the other apps get none of it.
//
//   node packages/kybernos-db/test-commerce-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-commerce-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { makeService } = await import('./agent/service.mjs')
const { PROPERTIES, SALES } = await import('./modules/commerce.mjs')
const { SHOP, installShipped } = await import('./modules/shipped.mjs')
const { pathsOf } = await import('./modules/host.mjs')
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { cleanLayout } = await import('./screen-layouts.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const src = (f) => readFileSync(new URL('./screens/' + f, import.meta.url), 'utf8')
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const FILES = ['smart.js', 'dash.js', 'commerce.js', 'ideas.js', 'estate.js', 'helpdesk-smart.js']
const objectsOf = (id) => {
  const service = makeService({ dir: join(home, id) })
  const r = installShipped(service, { id, snapshots: pathsOf(service.dir).snapshots })
  assert.equal(r.ok, true, JSON.stringify(r))
  const objects = Object.fromEntries(service.byId(r.db).db.objects().map((o) => [o.key, o]))
  service.close()
  return objects
}
const csp = async (query) => {
  const out = {}
  await screensHandler()({ url: SCREENS_ROUTE + query, method: 'GET', headers: { host: AUTHORITY, ...browserHeaders() }, socket: { localPort: 3080 } }, { writeHead (s, h) { out.status = s; out.headers = h }, setHeader () {}, end () {} })
  assert.equal(out.status, 200)
  return out.headers['content-security-policy']
}

test('the screens name tables, fields and steps that the modules have', () => {
  const CALC = {}; const PARTS = { moved: {} }
  const read = (code) => { const LAY = {}; runInNewContext(code, { LAY, CALC, FR: {}, PARTS, Object, ckt: (fr, en) => en, ekt: (fr, en) => en }); return LAY }
  const shop = read(between(src('commerce.js'), '  Object.assign(LAY', '\n}\n'))
  const estate = read(between(src('estate.js'), "  const deal = {", '\n}\n'))
  for (const [lay, objects] of [[shop, objectsOf(SHOP)], [estate, objectsOf(PROPERTIES)]]) {
    for (const [key, l] of Object.entries(lay)) {
      assert.ok(objects[key], key)
      const fields = objects[key].fields
      const has = [...fields.map((f) => f.key), ...(CALC[key] ?? []).map(([k]) => '%' + k)]
      const named = [...(l.main ?? []).flat(), ...(l.secs ?? []).flatMap((s) => s[2].flat()), ...(l.cols ?? []), ...(l.std ?? []), ...(l.status ? [l.status] : []), ...(l.by ? [l.by] : [])]
      assert.deepEqual(named.filter((k) => !has.includes(k)), [], key)
      if (l.done === undefined) continue
      const status = l.status ?? 'status'
      const states = status[0] === '%' ? CALC[key].find(([k]) => '%' + k === status)[4].map(([k]) => k) : fields.find((f) => f.key === status)?.options.map((o) => o.key) ?? []
      assert.deepEqual([...l.done].filter((k) => !states.includes(k)), [], key)
    }
  }
  const objects = objectsOf(SALES)
  for (const [k, l] of Object.entries(PARTS.moved)) assert.deepEqual([k, ...l].filter((x) => !objects[x]), [], 'the tables read again after a movement')
})

test('each icon exists, each block of a home page is drawn, and the files load in order', () => {
  const icons = runInNewContext(src('icons.js') + '; ICONS')
  const code = FILES.map(src).join('\n')
  const used = [...code.matchAll(/\bic\('([a-z0-9-]+)'|\bbtnS\((?:`[^`]*`|[^,]+), [a-z]?kt\([^)]*\), '[a-z]*', '([a-z0-9-]+)'|\['[a-z]+', '([a-z0-9-]+)', (?:[a-z]*kt\(|plu\(|l \? [a-z]*kt|rent \? [a-z]*kt|m < 50)/g)].map((m) => m[1] ?? m[2] ?? m[3])
  assert.ok(used.length > 40, String(used.length))
  assert.deepEqual([...new Set(used)].filter((n) => !Object.hasOwn(icons, n)), [])

  const apps = between(src('model.js'), 'const SCREEN_APPS', '\n};')
  const blocks = [...apps.matchAll(/panelOf\('([a-z_]+)'\)/g)].map((m) => m[1])
  assert.ok(blocks.length > 10)
  assert.deepEqual([...new Set(blocks)].filter((k) => !new RegExp(`\\b${k}: (figure\\(|\\[)|PANELS\\.${k} = `).test(code)), [])

  const html = src('index.html')
  const at = [...FILES, 'comment.js'].map((f) => html.indexOf(`<script src="${f}"></script>`))
  assert.deepEqual(at, [...at].sort((a, b) => a - b)); assert.ok(at[0] > 0)
  assert.ok(html.indexOf('smart.css') > html.indexOf('screens.css'), 'one look for every app, laid over the base')
})

test('only the page of Real estate may ask the map for its tiles', async () => {
  for (const app of ['', '&app=products', '&app=sales', '&app=creative', '&app=helpdesk']) assert.doesNotMatch(await csp('?db=x' + app), /https?:/, app)
  const map = await csp('?db=x&app=properties')
  assert.match(map, /connect-src 'self' https:\/\/tiles\.openfreemap\.org;/)
  assert.deepEqual(map.match(/https?:[^ ;]*/g), ['https://tiles.openfreemap.org'])
  assert.doesNotMatch(map.match(/script-src[^;]*/)[0], /unsafe|https?:/)
})

test('a sentence becomes conditions, in French and in English', () => {
  const smart = between(src('smart.js'), 'const EMPTY_W', '/* ---------- the row on top')
  const F = (n, l, t, extra = {}) => ({ n, l, t, ...extra })
  const D = { key: 'property', name: 'Property', plural: 'Properties', f: [F('kind', 'Kind', 'Select', { o: ['Maison', 'Appartement'] }), F('status', 'Status', 'Select', { o: ['À vendre', 'À louer'] }), F('price', 'Price', 'Int', { money: 'EUR' }), F('surface', 'Surface', 'Int'), F('rooms', 'Rooms', 'Int'), F('ordered', 'Ordered', 'Date')] }
  const say = (q, LANG = 'fr') => {
    const r = runInNewContext(smart + ';understand(q)', {
      q, LANG, skt: (a, b) => (LANG === 'fr' ? a : b), D: () => D, vf: (d) => d.f, fld: (d, n) => d.f.find((f) => f.n === n), smart: () => ({ dates: { ordered: 'past' }, flags: [['late', 'Late', /en retard|\blate\b/, () => true, 1]] }),
      flat: (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
    })
    return JSON.parse(JSON.stringify(r.f))
  }
  assert.deepEqual(say('maisons à vendre à moins de 500 000 €'), [['price', 'range', [null, 500000]], ['status', '=', 'À vendre'], ['kind', '=', 'Maison']])
  assert.deepEqual(say('plus de 100 m²'), [['surface', 'range', [100, null]]])
  assert.deepEqual(say('entre 20 et 40 €'), [['price', 'range', [20, 40, 1]]])
  assert.deepEqual(say('4 pièces'), [['rooms', 'range', [4, 4, 1]]])
  assert.deepEqual(say('en retard'), [['!late', 'flag', '']])
  assert.deepEqual(say('février 2024'), [['ordered', 'range', ['2024-02-01', '2024-02-29', 1]]])
  assert.deepEqual(say('under €1,500', 'en'), [['price', 'range', [null, 1500]]])
  assert.deepEqual(say('jardin'), [['*', 'word', ['jardin']]])
  assert.equal(say('remise de moins de 40 %').some(([n]) => n === 'price'), false, 'a share is not a price')
})

test('expanded choices replace only represented chips, keeping removal indexes and the full count', () => {
  const state = { flt: [['price', 'range', [99, null]], ['status', '=', 'Active']] }, pins = []
  const bar = runInNewContext(between(src('smart.js'), 'function smartBar(', 'function smartTools(') + '\nsmartBar', {
    S: { view: 'gallery' }, D: () => ({}), vst: () => state, pinsOf: () => pins, pinnedF: () => false, isTyped: () => false,
    smart: () => ({}), saying: () => '', PARTS: {}, ic: () => '', T: s => s, h: s => s, skt: (fr, en) => en,
    segBar: () => '', pill: (d, key) => `<pin>${key}</pin>`, chipT: (d, f) => f[0],
  })
  const inline = pressed => bar(['price'], [{ f: { n: 'price' }, v: [['€99 and over', 3, 'rng:price|99|', pressed]] }])
  assert.doesNotMatch(inline(true), /chip:0/)
  assert.match(inline(true), /chip:1[\s\S]*fclear/)
  assert.match(bar(), /chip:0/)
  pins.push('price')
  assert.doesNotMatch(inline(true), /<pin>|chip:0/)
  assert.match(bar(), /<pin>price/)
  state.flt[0][2] = [10, 73]
  assert.match(inline(false), /chip:0/)
  assert.match(inline(false), /chip:1/)
})

test('Products shortcut preferences are independent of saved summaries and other tables', () => {
  const home = { to: 'home' }, table = { key: 'product' }, KEPT = { sum: { product: 'stock' } }
  const PARTS = { after: [], sums: () => '<summary>' }
  runInNewContext(between(src('commerce.js'), 'const ckt =', 'if (COMMERCE)'), {
    APP: { id: 'products' }, APPS: { Products: { side: [home] } }, S: { app: 'Products' }, D: () => table,
    document: { documentElement: { classList: { add () {} } } }, A: {}, PARTS, KEPT, kt: (fr, en) => en, ic: () => '',
  })
  assert.equal(PARTS.sums(), '')
  KEPT.productShortcuts = { addHome: true, summary: false }
  assert.match(PARTS.sums(), /^<button.*productHome/)
  KEPT.productShortcuts.summary = true
  assert.match(PARTS.sums(), /^<summary><button.*productHome/)
  home.off = true
  assert.equal(PARTS.sums(), '<summary>')
  KEPT.productShortcuts.summary = false
  assert.equal(PARTS.sums(), '')
  table.key = 'product_variant'
  assert.equal(PARTS.sums(), '<summary>')
  assert.deepEqual(KEPT.sum, { product: 'stock' })
})

test('Products routes around a hidden Home and prepares a block request without sending or replacing a draft', () => {
  const A = { close () {} }, PARTS = { after: [] }, home = { to: 'home', off: false }, requests = []
  const field = { value: '  Compare stock  ' }, KW = {}, hint = {}
  runInNewContext(between(src('commerce.js'), 'const ckt =', 'if (COMMERCE)'), {
    APP: { id: 'products' }, APPS: { Products: { side: [home] } }, S: { app: 'Products', page: 'home' }, BYKEY: { product: { name: 'Product' } },
    document: { documentElement: { classList: { add () {} } } }, A, PARTS, KW, BR: null, BE: {}, kt: (fr, en) => en, T: s => s,
    $: s => s === '#productBlockRequest' ? field : hint, kaby: draft => requests.push(draft),
  })
  assert.equal(PARTS.homeRoute(), null)
  home.off = true
  assert.equal(PARTS.homeRoute().dt, 'Product')
  home.off = false
  KW.ask = { q: 'Existing question' }
  A.productBlockReview()
  assert.equal(requests.length, 0)
  assert.match(hint.textContent, /current request/)
  KW.ask = null
  A.productBlockReview()
  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [{ at: { object: 'product' }, label: 'Products Home', text: '[Products Home › Add Block] Compare stock', send: false }])
})

test('only Products Home keeps the native product selection and view, with bounded values', () => {
  const objects = [{ key: 'product', fields: [{ key: 'status' }, { key: 'price' }] }]
  const f = [['status', 'in', ['draft', 'live']], ['price', 'range', [20, 40, 1]], ['!restock', 'flag', ''], ['*', 'word', ['lamp']]]
  const invalid = [['!other', 'flag', ''], ['price', 'range', [null, 'all']], ['status', 'in', ['x'.repeat(81)]], ['unknown', 'in', ['yes']]]
  const keep = screen => cleanLayout(objects, screen, { blocks: [{ t: 'list', dt: 'product', f: [...f, ...invalid], productView: 'gallery' }] }).blocks[0]
  assert.deepEqual(keep('home:products').f, f)
  assert.equal(keep('home:products').productView, 'gallery')
  assert.deepEqual(keep('home:sales').f, [])
  assert.equal(keep('product').productView, undefined)
})

test('a block drawn by the app keeps its name in a layout, and only a plain name', () => {
  const objects = Object.values(objectsOf(SALES))
  const keep = (k) => JSON.stringify(cleanLayout(objects, 'home:sales', { blocks: [{ t: 'panel', l: 'Ideas', w: 2, k }] }) ?? {})
  assert.match(keep('ideas'), /"panel"/)
  assert.doesNotMatch(keep('<b>'), /panel/)
})

test('the reason of a request starts with a capital when it is a rule of the person, and only then', () => {
  const whyOf = runInNewContext(between(src('ideas.js'), 'const whyOf', '\n') + '; whyOf', { inLang: (l) => l?.fr })
  assert.equal(whyOf({ rules: ['r1'], why: { fr: 'ta règle : « demander mon accord. »' } }), 'Ta règle : « demander mon accord. »')
  assert.equal(whyOf({ rules: [], why: { fr: 'un prix baisse de 10 % ou plus.' } }), 'un prix baisse de 10 % ou plus.', 'the wordings of Products stay')
  assert.equal(whyOf({ why: undefined }), '')
})

test('one look for every page: the same bar, and the theme of the person (colours, corners, text) followed in all of them', () => {
  for (const page of ['index.html', 'rights.html', 'memory.html', 'skills.html', 'approvals.html', 'notes.html']) {
    const html = src(page)
    assert.ok(html.includes('smart.css') && html.includes('<script src="smart.js"></script>'), page)
  }
  for (const f of ['rights.js', 'memory.js', 'skills.js', 'approvals.js']) assert.match(src(f), /watchDocTheme\(\)/, f)
  for (const f of readdirSync(new URL('./screens/', import.meta.url)).filter((n) => n.endsWith('.css'))) assert.doesNotMatch(src(f), /font-size:(?!16px)[\d.]+px|border-radius:([5-9]|\d\d)px/, f + ': a size that ignores the theme')
  const put = {}, css = (md, text) => ({ getPropertyValue: (k) => (k === '--dsw-radius-md' ? md : text) })
  const shape = new Function('document', between(src('comment.js'), 'function applyShape', '\n}') + '\n}; return applyShape')({ documentElement: { style: { setProperty: (k, v) => { put[k] = Number(v) } } } })
  shape(css('', '')); assert.deepEqual(put, { '--rk': 1, '--tk': 1 })
  shape(css('3px', '17px')); assert.deepEqual(put, { '--rk': 0.25, '--tk': 1.133 })
  shape(css('18px', '40px')); assert.deepEqual(put, { '--rk': 1.5, '--tk': 1.2 })
})

test('the summary action becomes an accessible icon on narrow screens instead of being clipped', () => {
  assert.match(src('dash.js'), /class="sadd" data-a="sumadd" aria-label="\$\{dkt\('Ajouter un résumé', 'Add a summary'\)\}"/)
  const css = src('smart.css')
  assert.ok(css.includes('@media(max-width:760px){'))
  assert.ok(css.includes('.sadd{width:36px;justify-content:center;padding:0}.sadd span{display:none}'))
})
