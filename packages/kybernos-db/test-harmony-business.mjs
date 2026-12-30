// Shared native template, typography ladder, mobile titles, toolbars and table geometry.
// Run alone: node packages/kybernos-db/test-harmony-business.mjs

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const screens = readFileSync(new URL('./screens/screens.css', import.meta.url), 'utf8')
const smart = readFileSync(new URL('./screens/smart.css', import.meta.url), 'utf8')
const block = (src, file) => {
  const start = '/* harmony-business:start */', end = '/* harmony-business:end */'
  const a = src.indexOf(start), b = src.indexOf(end)
  assert.ok(a >= 0 && b > a, `${file}: one marked harmony block`)
  assert.equal(src.indexOf(start, a + 1), -1, `${file}: start marker once`)
  assert.equal(src.indexOf(end, b + 1), -1, `${file}: end marker once`)
  return src.slice(a + start.length, b)
}
const flat = s => s.replace(/\s+/g, '')
const H = block(screens, 'screens.css'), S = block(smart, 'smart.css')
const h = flat(H), s = flat(S)

test('harmony blocks are shared-only and keep the size and accessibility contracts', () => {
  for (const [name, css] of [['screens.css', h], ['smart.css', s]]) {
    assert.doesNotMatch(css, /\.products-screen|#kw|\.kaby|\.kwdock|\.kwn|#kb1|#br[^a-z0-9-]/, `${name}: no product-scoped or Kaby selectors`)
    assert.doesNotMatch(css, /font-weight:(?:420|440|530|560|580|600|620|640|660)/, `${name}: 400/500 ladder only`)
    assert.doesNotMatch(css, /font-size:(?!16px)[\d.]+px|border-radius:([5-9]|\d\d)px/, `${name}: sizes follow --tk/--rk`)
    assert.doesNotMatch(css, /outline:0|outline:none|pointer-events:none/, `${name}: focus and controls stay usable`)
  }
  for (const line of ['--bar:#3364ea', '--bar:#7ea2ff', ':focus-visible', 'button{background:none;border:0;padding:0;cursor:pointer;text-align:left}']) {
    assert.ok(screens.includes(line), `screens.css keeps ${line}`)
  }
  for (const line of ['button.sw[role="switch"]::after', 'button:is(.msw,.sw,.swi,.apw)[role="switch"]', '.sw[aria-checked=true]{background:var(--dark)}']) {
    assert.ok(screens.includes(line) || smart.includes(line), `switch contract kept: ${line}`)
  }
})

test('screens.css carries the 400/500 type hierarchy and wrapping mobile titles', () => {
  assert.ok(h.includes('html.kbscbody{font-weight:400;font-synthesis:none'))
  assert.ok(h.includes('html.kbsc:is(.hdh1,.appsw,.gtb,.bt.dark,.si.on,dialogh2){font-weight:500'))
  assert.ok(h.includes('html.kbsc:is(.mi,.poph6,.gta,.gts,.gtsmall,.si,.swt,.pl1,.sadd,.bt,.vslabel,.fd>span,.lr.t,.totb){font-weight:400}'))
  const mobile = h.slice(h.indexOf('@media(max-width:760px)'))
  assert.ok(mobile.includes('html.kbsc.hd{height:auto;min-height:58px;flex-wrap:wrap;padding-block:6px;row-gap:4px}'))
  assert.ok(mobile.includes('html.kbsc.hdh1{flex:11auto;min-width:0;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere'))
  assert.ok(mobile.includes('html.kbsc.hdh1.w>span{min-width:0;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}'))
  assert.ok(!mobile.includes('flex:11100%'), 'mobile header does not force a second row')
  assert.match(H, /\.hd:has\(>\.seg\):has\(>\.bt\.dark\) h1\.w\{flex-basis:calc\(100% - 50px\)/, 'keep the picker and creation control together below the menu and title')
  assert.match(H, /\.hd:has\(\.split,>\.bt\.dark\) h1\.w\{flex-basis:calc\(100% - 50px\)/, 'narrow title leaves room for both the 44px menu and its gap')
  assert.match(H, /\.pk \.hd h1\{flex-basis:5em\}/, 'record titles can wrap without orphaning the Close button')
})

test('expanded phone summaries give every status the full row below the chart', () => {
  const phone = [...screens.matchAll(/@media\s*\(max-width:\s*480px\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
    .map(match => flat(match[1])).join('')
  const rule = selector => {
    const key = `:where(.kbsc).bn:not(.min)${selector}{`
    assert.ok(phone.includes(key), `missing phone rule for ${key}`)
    return phone.split(key).at(-1).split('}')[0]
  }
  assert.match(rule(''), /grid-template-columns:minmax\(0,1fr\)auto/)
  assert.match(rule('>.ib'), /grid-row:1/)
  assert.match(rule('.ld'), /grid-column:1\/-1;grid-row:2/)
  assert.match(rule('.ldbutton'), /height:auto;min-height:32px/)
  assert.match(rule('.ldbuttonspan'), /white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere/)
})

test('smart.css harmonizes toolbars and only constrains multi-column table geometry', () => {
  assert.ok(s.includes('html.kbsc:is(.lq,.pl1,.sadd,.pinr){font-weight:400}'))
  assert.ok(s.includes('html.kbsc:is(.pl1,.sadd){font-size:calc(14px*var(--tk))}'))
  assert.ok(s.includes('html.kbsc.pinr:empty{display:none}'))
  assert.ok(s.includes('html.kbsc.pinr:empty+*{margin-left:auto}'))
  assert.ok(s.includes('@media(max-width:760px){html.kbsc.pinr:not(:has(>:nth-child(5),.chip)){flex-wrap:wrap}'))
  assert.ok(s.includes('@media(min-width:761px){html.kbsc.lw>.lt.cs2{min-width:calc((314px+var(--c,1)*122px)*var(--tk))}}'))
  assert.ok(!s.includes('.lt{min-width'), 'no blanket min-width on all tables')
  assert.ok(screens.includes('body.kwdock{padding-left:calc(var(--kw-width) + 10px)}'))
  assert.ok(screens.includes('body.kwdock .prow{flex-wrap:wrap}'))
  assert.ok(smart.includes('.kabying{padding-right:400px}'))
})

test('multi-column Products headers wrap whole words inside bounded desktop cells', () => {
  assert.match(h, /@media\(max-width:360px\)\{html\.kbsc\.lt\.cs2:not\(\.alm-result-list\):is\(\.lh,\.lr\):has\(>\.st\)\{grid-template-columns:27pxminmax\(0,1fr\)auto;/)
  const desktop = h.slice(h.lastIndexOf('@media(min-width:761px)'))
  assert.match(desktop, /\.lt\.cs2\.lh\{height:auto;min-height:44px/)
  assert.match(desktop, /\.lt\.cs2\.lh>\.x\{padding-right:0/)
  assert.match(desktop, /\.lh\.hs\{[^}]*max-width:calc\(100%\+3px\)[^}]*font-weight:500/)
  assert.match(desktop, /\.lh\.hsspan\{[^}]*white-space:normal[^}]*overflow-wrap:break-word/)
  assert.doesNotMatch(desktop, /max-width:none|overflow:visible|break-all|overflow-wrap:anywhere|ellipsis/)
  assert.ok(screens.includes('.cs2 :is(.lh,.lr){grid-template-columns:30px minmax(150px,330fr) var(--tc) minmax(111px,154fr)}'))
  assert.ok(screens.includes('grid-template-columns:27px minmax(0,1fr) auto auto;padding-left:9px'))
})

test('Sales fallback keeps the renewal decision separate from the primary add action', () => {
  const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  assert.match(client, /'data-sales': inGrid && solo\?\.id === 'sales' \? '' : undefined/)
  const rules = client.split('\n').filter(line => line.includes('[data-sales]')).join('\n')
  assert.match(rules, /\.kbtb-tbl th\{[^}]*font-weight:500;white-space:normal/)
  assert.match(rules, /\[data-kb=tables-new\]\{background:var\(--kybernos-accent/)
  assert.match(rules, /pointer:coarse[^\n]*module-renew-go[^\n]*min-height:44px/)
  assert.doesNotMatch(rules, /display:none|pointer-events:none|visibility:hidden/)
  assert.ok(client.includes("'data-kb': 'tables-ask-kaby'"))
  assert.match(client, /h\(RenewStrip, \{ key: 'renew-' \+ solo.id, p \}\)/)
  assert.match(client, /await moduleSeam\.add\(p\.solo\.adds\)/)
})

// Execute the actual action declarations, not copies of the policies. No imports across frames.
test('native, standalone CRM and classic Sales keep named primary actions independent of empty and status slots', () => {
  const crm = readFileSync(new URL('../kybernos-plugin/apps/crm/index.html', import.meta.url), 'utf8')
  const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  const slice = (s, from, to) => {
    const a = s.indexOf(from), b = s.indexOf(to, a)
    assert.ok(a >= 0 && b > a, from)
    return s.slice(a, b)
  }
  const check = (action, id, label, disabled = false) => {
    assert.equal(action.id, id)
    assert.equal(action.label, label)
    assert.equal(action.disabled, disabled)
  }
  const { run } = nativeFrame()
  const add = run(`listAdd('Add a contact')`)
  const [, id, label] = add.match(/data-a="([^"]+)" aria-label="([^"]+)"/)
  check({ id, label, disabled: add.includes(' disabled') }, 'add', 'Add a contact')
  let french = false
  const kt = (fr, en) => french ? fr : en
  const crmChrome = vm.runInNewContext(slice(crm, 'function crmChrome(', 'function renderHead(') + 'crmChrome', { word: (en, fr) => kt(fr, en) })
  const contact = { page: 'contacts', listing: true, loaded: true, held: null }
  for (const [page, action, text] of [['contacts', 'new-contact', label], ['companies', 'new-company', 'Add a company'], ['deals', 'new-deal', 'Add a deal'], ['activities', 'plan', 'Schedule']]) {
    const slots = crmChrome({ ...contact, page })
    check(slots.primary, action, text)
    assert.equal(slots.emptyPrimary, null)
    check(crmChrome({ ...contact, page, held: 'base_archived' }).primary, action, text, true)
  }
  check(crmChrome({ ...contact, loaded: false }).primary, 'new-contact', label, true)
  check(crmChrome({ ...contact, listing: false, page: 'changes', held: 'base_off' }).primary, 'refresh-changes', 'Refresh')
  check(crmChrome({ ...contact, listing: false, page: 'companies', recordType: 'company' }).primary, 'new-contact', 'New contact')
  assert.equal(crmChrome({ ...contact, listing: false, page: 'rules' }).primary, null)

  // The actual eligibility matrix is tested in test-client; toggle its verdict separately here.
  const { tableChrome, actionProps } = vm.runInNewContext(slice(client, 'const ADD_WORDS =', 'const ADD_TYPES =') + ';({tableChrome, actionProps})', {
    kt, canRenew: (solo, db) => solo.id === 'sales' && db.eligible,
  })
  const p = { solo: { id: 'sales' }, db: { eligible: true }, obj: { key: 'orders' } }
  const sales = tableChrome(p, true)
  check(sales.primary, 'tables-new', 'New order')
  check(sales.emptyPrimary, 'tables-empty-ask', 'Ask Kaby')
  check(sales.renewal, 'module-renew-go', 'Installing…', true)
  check(tableChrome(p).renewal, 'module-renew-go', 'Use the new screen')
  for (const slot of [sales.primary, sales.emptyPrimary, sales.renewal]) {
    const props = actionProps(slot)
    check({ id: props['data-kb'], label: props['aria-label'], disabled: props.disabled }, slot.id, slot.label, slot.disabled)
  }
  for (const patch of [{ solo: null }, { db: { published: {} } }, { obj: { log: true } }]) assert.equal(tableChrome({ ...p, ...patch }).primary, null)
  const restricted = tableChrome({ ...p, db: { eligible: false } })
  assert.equal(restricted.renewal, null)
  check(restricted.primary, 'tables-new', 'New order')
  french = true
  check(crmChrome(contact).primary, 'new-contact', 'Ajouter un contact')
  check(tableChrome(p).primary, 'tables-new', 'Nouvelle commande')
  check(tableChrome({ ...p, obj: { key: 'product_promo' } }).primary, 'tables-new', 'Nouveau prix promotionnel')
})

test('mobile sidebar clamps to the frame width without changing desktop behavior', () => {
  assert.ok(screens.includes('@media(max-width:760px){body,body.mini{grid-template-columns:minmax(0,1fr)}#side{width:min(280px,100%)}'))
  assert.ok(screens.includes('body{font-size:calc(15px*var(--tk));line-height:1.35;grid-template-columns:248px minmax(0,1fr)}'))
  assert.ok(!screens.includes('#side{width:280px}'), 'mobile sidebar rule is clamped')
})

const standardHeader = /<header\b[^>]*class=["'][^"']*\bhd\b[^"']*["'][^>]*>[\s\S]*?<\/header>/gi
const legacyBrushRewrite = /#side\s*\[data-a=["']?(?:brush|kabyopen)["']?\]/
const listPatch = /["'`]\.(?:hd:not\(\.fm\)\s+(?:\.sp|h1|[^"'`\n]*\[data-a=)|split(?=["'`\s]))/i
// A lookup can also be a focus or insertion anchor (kit.js); flag direct mutations.
const actionMutation = /\.hd\s+\[data-a=["']?(?:add|addmore|refresh|more)["']?\][^;\n]*?\.(?:remove\(|replaceWith\(|(?:outerHTML|textContent)\s*=)/
const kabyFocusLookup = /const\s+trigger\s*=\s*\$\('#side \[data-a="kabyopen"\]'\)\s*\|\|\s*\$\('#side \[data-a="brush"\]'\);/
const copiedHeaderRewrite = (name, src) => {
  const found = []
  for (const match of src.matchAll(standardHeader)) {
    if (/<h1\b/i.test(match[0])) {
      found.push(`${name}: copied standard .hd title header`)
    }
  }
  const audited = name === 'kaby.js' ? src.replace(kabyFocusLookup, '') : src
  if (legacyBrushRewrite.test(audited)) found.push(`${name}: post-render sidebar brush rewrite`)
  if (listPatch.test(src) || actionMutation.test(src)) found.push(`${name}: use list action slots instead of patching the rendered toolbar`)
  return found
}

test('screen scripts reuse the module header and never rewrite the sidebar launcher', () => {
  const dir = new URL('./screens/', import.meta.url)
  const files = readdirSync(dir).filter(name => name.endsWith('.js') && name !== 'app.js')
  const sources = Object.fromEntries(files.map(name => [name, readFileSync(new URL(name, dir), 'utf8')]))
  const violations = Object.entries(sources).flatMap(([name, src]) => copiedHeaderRewrite(name, src))
  const clonedHeader = 'const pageH = (icon, t) => `<header class="hd"><h1 class="w"><i class="hi"></i><span>${t}</span></h1></header>`'
  assert.ok(copiedHeaderRewrite('clone.js', clonedHeader).length > 0, 'synthetic copied header must fail the guard')
  const clonedRewrite = "const patch = () => { $('#side [data-a=brush]')?.remove() }"
  assert.ok(copiedHeaderRewrite('clone.js', clonedRewrite).length > 0, 'synthetic brush rewrite must fail the guard')
  for (const patch of ["off(['.split'])", "$('.hd:not(.fm) .sp').insertAdjacentHTML('afterend', x)", "$('.hd [data-a=add]').remove()", "$('.hd:not(.fm) [data-a=more]').remove()"])
    assert.ok(copiedHeaderRewrite('clone.js', patch).length, patch)
  assert.deepEqual(copiedHeaderRewrite('focus.js', "$('.hd [data-a=refresh]')?.focus()"), [])
  assert.deepEqual(violations, [])
})

function extractBinding(src, name) {
  const m = new RegExp('\\b(?:const|let|var)\\s+' + name + '\\s*=\\s*[\\s\\S]*?;').exec(src)
  assert.ok(m, `${name} binding exists`)
  return m[0]
}

function exerciseAdapter(file, name, args) {
  const src = readFileSync(new URL('./screens/' + file, import.meta.url), 'utf8')
  const calls = []
  const moduleHeader = arg => { calls.push(arg); return '[[HEADER]]' }
  const declaration = extractBinding(src, name)
  const expression = declaration.replace(/^\s*(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*/, '').replace(/;\s*$/, '')
  const fn = vm.runInNewContext('(' + expression + ')', { moduleHeader })
  assert.equal(typeof fn, 'function', `${file}: ${name}`)
  assert.equal(fn(...args), '[[HEADER]]', `${file}: ${name} returns moduleHeader result`)
  assert.equal(calls.length, 1, `${file}: ${name} calls moduleHeader once`)
  return calls[0]
}
const noActions = call => call.actions === undefined || call.actions === '' || call.actions === null

test('domain header adapters keep positional APIs and delegate raw content to moduleHeader', () => {
  const team = exerciseAdapter('team.js', 'pageH', ['users', '<b>Équipe & co</b>', '<button data-x="1">Go</button>'])
  assert.equal(team.icon, 'users')
  assert.equal(team.title, '<b>Équipe & co</b>')
  assert.equal(team.actions, '<button data-x="1">Go</button>')
  assert.ok(noActions(exerciseAdapter('team.js', 'pageH', ['users', 'Équipe'])))

  const supply = exerciseAdapter('supply.js', 'pageH', ['package', '<span>Stock & co</span>', '<button>Add</button>'])
  assert.equal(supply.icon, 'package')
  assert.equal(supply.title, '<span>Stock & co</span>')
  assert.equal(supply.actions, '<button>Add</button>')
  assert.ok(noActions(exerciseAdapter('supply.js', 'pageH', ['package', 'Stock'])))

  const vault = exerciseAdapter('vault-security.js', 'vHeader', ['shield-check', '<em>Sécurité</em>', '<button>Lock</button>'])
  assert.equal(vault.icon, 'shield-check')
  assert.equal(vault.title, '<em>Sécurité</em>')
  assert.equal(vault.actions, '<button>Lock</button>')
  assert.ok(noActions(exerciseAdapter('vault-security.js', 'vHeader', ['shield-check', 'Sécurité'])))
})

// Run the actual frame, list, Home, record and sidebar renderers without a browser or database.
function nativeFrame() {
  const src = readFileSync(new URL('./screens/app.js', import.meta.url), 'utf8')
  const part = (from, to) => {
    const a = src.indexOf(from), b = src.indexOf(to, a)
    assert.ok(a >= 0 && b > a, from)
    return src.slice(a, b)
  }
  const S = { app: 'A&B', dt: 'A"&', draft: { name: '*', title: '<title>' } }
  const d = { icon: 'box', key: 'box', plural: 'Boxes & <text>', fields: [], title: 'title' }
  const PARTS = { page: { box: () => ({ bar: '', body: '<main/>' }) }, count: () => 0, bar: () => '<filters/>', tools: () => '<tools/>' }
  const context = vm.createContext({ S, PARTS, D: () => d, T: t => t, ICONS: {}, viewsOf: () => ['list'],
    APPS: { [S.app]: { icon: 'box', side: [] } }, boardHtml: () => '<blocks/>', LAY: {}, rows: () => [],
    oneOf: () => false, cOpen: () => [], BSEEN: true, stBtn: () => '', conns: () => [], vst: () => ({ flt: S.filters || [] }) })
  const run = text => vm.runInContext(text, context)
  run(part('const h = ', 'const S = ') + part('function kabyLaunch(', 'function drawSide(') +
    part('const burger =', 'A.refresh =') + part('const empty =', 'A.liked =') + part('function formBody()', '\n}') + '\n}\n' + part('const homeBody =', '/* ---------- draw'))
  return { run, PARTS, S, d, context }
}

// Exercise the actual startup declarations, without running the surrounding host calls.
function actionFrame(name, lang = 'en') {
  const { run, PARTS, S, d, context } = nativeFrame()
  const src = readFileSync(new URL(`./screens/${name}.js`, import.meta.url), 'utf8')
  const first = { notes: 'const label = d =>', skills: 'const helpBtn =', memory: 'PARTS.chrome =', rights: 'const invite =' }[name]
  const start = src.indexOf(first, src.indexOf('window.KB_START ='))
  const end = src.indexOf('};\n', src.indexOf('PARTS.chrome =', start))
  assert.ok(start >= 0 && end > start, `${name}: missing startup adapter`)
  const translate = (fr, en) => lang === 'fr' ? fr : en
  const SK = {}, MM = { me: false }
  Object.assign(context, { SK, MM, NB: 'note_board', fe: translate, nokt: translate, pill1: (tone, icon, text) => text })
  run(src.slice(start, end + 2))
  const render = (key, view = 'list') => {
    d.key = key; S.view = view
    const header = run('listHead()'), empty = run('empty()')
    const ids = html => [...html.matchAll(/data-a="([^"]+)"/g)].map(m => m[1]).join(' ')
    return { header, empty, actions: ids(header), blank: ids(empty) }
  }
  return { S, SK, MM, PARTS, render, run }
}

test('Notes redraws graph, board and bilingual creation labels without stale actions', () => {
  const { render, S } = actionFrame('notes', 'fr')
  const note = render('note')
  assert.equal(note.actions, 'menu refresh more add addmore')
  assert.match(note.header, /aria-label="Nouvelle note"/)
  assert.match(note.empty, />Nouvelle note<\/button>/)
  assert.equal(render('note', 'graph').actions, 'menu add addmore')
  S.filters = [['book']]
  const board = render('note_board')
  assert.equal(board.actions, 'menu refresh more add')
  assert.equal(board.blank, 'fclear add')
  assert.match(board.empty, />Nouveau tableau<\/button>/)
  assert.doesNotMatch(board.header, /class="split"/)
})

test('Skills keeps creation, title help, scanning and log controls on their own lists', () => {
  const { render, SK, S, run } = actionFrame('skills')
  assert.match(run('moduleLauncher(PARTS.chrome.kaby, true, false, false).row'), /data-a="kabyopen".*Ask Kaby/)
  assert.equal(run('moduleLauncher(PARTS.chrome.kaby, false, false, false).row'), '')
  assert.equal(run('moduleLauncher(PARTS.chrome.kaby, false, false, false).tool'), '')
  const skill = render('skill')
  assert.equal(skill.actions, 'menu help refresh add addmore')
  assert.match(skill.header, /data-a="help".*<\/h1>.*aria-label="Create with Kaby"/)
  assert.equal(skill.blank, '')
  assert.equal(render('catalog').actions, 'menu help kimp kscout refresh')
  SK.scanning = true
  assert.match(render('catalog').header, /data-a="kscout"[^>]+ disabled>/)
  assert.doesNotMatch(run('homeBody()'), /kimp|kscout|data-a="help"/)
  S.name = 'preview'
  assert.equal(render('catalog').actions, 'menu help refresh')
  SK.journal = { verified: true }
  assert.match(render('log').header, /Chain checked/)
  SK.journal.verified = false
  assert.match(render('log').header, /Chain broken/)
  for (const key of ['ask', 'settings', 'log']) assert.equal(render(key).actions, 'menu refresh')
})

test('Memory seat and Rights table govern both the header and empty list', () => {
  const memory = actionFrame('memory'), rights = actionFrame('rights')
  for (const frame of [memory, rights]) assert.equal(frame.PARTS.chrome.kaby, 'none')
  memory.MM.me = true
  assert.match(memory.render('memory').header, /aria-label="Add"/)
  assert.equal(memory.render('memory').blank, 'add')
  memory.MM.me = false
  assert.equal(memory.render('memory').actions, 'menu refresh more')
  assert.equal(memory.render('memory').blank, '')
  for (const key of ['request', 'activity', 'member', 'role', 'profile']) {
    const want = key === 'member' ? 'invite' : ['role', 'profile'].includes(key) ? 'add' : ''
    const row = rights.render(key)
    assert.equal(row.actions, `menu refresh more ${want}`.trim())
    assert.equal(row.blank, want)
    if (want === 'add') assert.match(row.header, /aria-label="Add A&quot;&amp;"/)
  }
  rights.S.filters = [['name']]
  assert.equal(rights.render('request').blank, 'fclear')
})

test('one frame renders Home, lists and records; slots do not alter escaped data or filters', () => {
  const { run, PARTS, S } = nativeFrame()
  const list = run('listHead()')
  assert.match(list, /Boxes &amp; &lt;text&gt;<\/span><small class="ct0">0<\/small>/)
  assert.match(list, /<tools\/>.*data-a="more".*data-a="addmore".*<\/header><filters\/>/)
  assert.match(run('homeBody()'), /A&amp;B.*<blocks\/>/)
  PARTS.chrome = { actions: kind => `<em>${kind}</em>`, primary: d => `<button>${d.key}</button>`, more: false }
  const custom = run('listHead()')
  assert.match(custom, /<em>list<\/em>.*data-a="refresh".*<button>box<\/button><\/header><filters\/>/)
  assert.doesNotMatch(custom, /data-a="(?:more|addmore|add)"/)
  PARTS.chrome.primary = () => ''
  assert.doesNotMatch(run('listHead()'), /class="split"/)
  assert.match(run('homeBody()'), /<em>home<\/em>/)
  assert.match(run('formBody()'), /class="hd fm".*data-a="menu".*nav:A&quot;&amp;.*id="hst".*<em>record<\/em>.*data-a="save"/)
  S.peek = true; S.draft.name = '1'
  const peek = run('formBody()')
  assert.doesNotMatch(peek, /data-a="(?:menu|nav:)/)
  assert.match(peek, /&lt;title&gt;.*data-a="full".*data-a="shut"/)
  assert.doesNotMatch(run('moduleHeader({ title: "Rules", menu: false, count: "" })'), /ct0|data-a="menu"/)
})

test('one sidebar decision separates embedded, standalone and hidden launchers', () => {
  const { run } = nativeFrame()
  const render = run('moduleLauncher')
  for (const [mode, host, chat, row, tool] of [
    [undefined, true, true, 'kabyopen', ''], [undefined, false, false, '', 'brush'],
    ['comments', false, false, 'brush', ''], ['comments', true, true, 'kabyopen', ''],
    ['host', true, false, 'kabyopen', ''], ['host', false, false, '', ''], ['none', true, true, '', ''],
  ]) {
    const result = render(mode, host, chat, true)
    for (const [html, expected] of [[result.row, row], [result.tool, tool]]) {
      assert.deepEqual([...html.matchAll(/data-a="(.*?)"/g)].map(m => m[1]), expected ? [expected] : [])
      if (expected) assert.match(html, /aria-pressed="true"/)
    }
  }
})
