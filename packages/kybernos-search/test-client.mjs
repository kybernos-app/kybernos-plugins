// The browser half: the contract, the pure helpers (cut out and run), and — when jsdom is importable (KYBERNOS_JSDOM=<path to
// jsdom/lib/api.js>, as kybernos-flow and kybernos-refs do) — the dialog itself.   node packages/kybernos-search/test-client.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

let total = 0
let failed = 0
const ok = (name, cond, detail) => { total += 1; if (cond) console.log('  ✓ ' + name); else { failed += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 240))) } }
const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')

console.log('contract')
ok('the factory is wrapped: a load error returns a disabled plugin', /catch \(err\) \{[\s\S]*return \{ apply \(\) \{/.test(SRC))
ok('nothing is ever written to the page as HTML from a result', !/\.innerHTML\s*=\s*[^'`]*\b(r|m|it|hit|result|text|title|q)\b/.test(SRC) && (SRC.match(/\.innerHTML =/g) || []).length === 1)
ok('the only innerHTML is the static icon constants of this file', /s\.innerHTML = inner \/\/ static constants/.test(SRC))
ok('every network call is to this plugin, or to routes the page already uses', [...SRC.matchAll(/(?:post|getJson)\('([^']+)'/g)].map((m) => m[1]).every((u) => /^\/kybernos-search\/|^\/kybernos-cloud\/memory$|^\/kybernos\/load$|^\/kybernos-db\/(?:state\?lang=$|records\?)|^\/kybernos-documents\/list$/.test(u)))
ok('no engine patch, no eval, no remote script', !/\beval\(|new Function|importScripts|XMLHttpRequest|WebSocket/.test(SRC))
ok('the hooks of the live checks', ['search-dialog', 'search-input', 'search-top'].every((h) => SRC.includes("'" + h + "'")) && /data-act', 'scope'/.test(SRC) && /'data-act', 'result'/.test(SRC))
ok('the three ways in: the global opener, the shortcut, the icon at the top of the sidebar', SRC.includes('window.__KB_SEARCH__ = { open: openDialog') && /String\(e\.key\)\.toLowerCase\(\) === 'k'/.test(SRC) && SRC.includes("'search-top'"))
ok('a ✕ closes the dialog where there is no Esc key (a phone): drawn but hidden by default (`display:none`, shown by the Theme\'s touch rules), a button with an accessible name through kt, and it closes through the same function as the key', /\.kbsr-x\{display:none\}/.test(SRC) && /el\('button', 'kbsr-x'\)/.test(SRC) && /'data-kb', 'search-close'/.test(SRC) && /closeBtn\.setAttribute\('aria-label', kt\('Fermer', 'Close'\)\)/.test(SRC) && /closeBtn\.addEventListener\('click', closeDialog\)|closeBtn\.addEventListener\('click', \(\) => closeDialog\(\)\)/.test(SRC))
ok('no icon of ours in the Workspaces header any more (the top one is the way in), and the native search is not touched from here', !/sweepHeader|search-header|sectionHeader|searchButton/.test(SRC.replace(/\/\/.*$/gm, '')) && !/native\.remove|native\.style|native\.addEventListener/.test(SRC))
ok('tool outputs and archived chats are not offered (they are not built)', !/archiv|tool output|sorties d/i.test(SRC.replace(/\/\/.*$/gm, '')))
ok('every visible string goes through kt (fr, en)', !/\.textContent = '[A-Z][a-z]+ [a-z]/.test(SRC) && !/createTextNode\('[A-Za-z]{4,}/.test(SRC))

console.log('pure helpers')
const a = SRC.indexOf('// KB-SEARCH-PURE-BEGIN')
const b = SRC.indexOf('// KB-SEARCH-PURE-END')
const scopesSrc = SRC.slice(SRC.indexOf('const SCOPES = ['), SRC.indexOf('const KEY_SCOPES'))
const api = vm.runInNewContext(
  "const kt = (fr, en) => en\n" + scopesSrc + SRC.slice(a, b) +
  '\n;({ fold, queryTerms, marksOf, maskSecrets, localMatch, hostScopes, normalizeScopes, commandMatches, COMMAND_SCOPE, SCOPES, DEFAULT_SCOPES })', { String, Array, Set, Object, Math })
{
  ok('fold: accents and case, one character for one', api.fold('Thème ÉTÉ') === 'theme ete' && api.fold('İstanbul').length === 'İstanbul'.length)
  ok('terms: distinct, folded, at most 6', JSON.stringify(api.queryTerms(' Thème thème Docker ')) === '["theme","docker"]' && api.queryTerms('a b c d e f g h').length === 6)
  const items = [
    { id: 'm1', title: 'Préférence : réponses courtes', text: 'Amina préfère une réponse courte, le résultat d’abord.', pinned: true, meta: { where: 'Account memory' } },
    { id: 'm2', title: 'Thème Kybernos', text: 'Le thème par défaut est « Neutre violet ».', meta: {} },
    { id: 'm3', title: 'Clé', text: 'voici la clé ' + 'ab12'.repeat(10) + ' ne pas partager thème', meta: {} }
  ]
  const r = api.localMatch(items, 'theme', 'memory')
  ok('page-side scopes: every word, accent-insensitive', r.length === 2 && r.every((x) => x.scope === 'memory') && r[0].hits[0].marks.length > 0)
  ok('a secret-looking token is masked in a window', !r.some((x) => x.hits[0].text.includes('ab12ab12ab12')) && r.some((x) => x.hits[0].text.includes('•')))
  ok('a pinned memory ranks first among equal matches', api.localMatch(items, 'reponse', 'memory')[0].id === 'm1')
  ok('only the scopes the host knows are sent to it', JSON.stringify(api.hostScopes(['chat', 'memory', 'creation', 'team'])) === '["chat","team"]')
  ok('stored scopes are sanitised, an empty or broken value is the defaults', JSON.stringify(api.normalizeScopes(['chat', 'evil'])) === '["chat"]' && api.normalizeScopes([]).length === 9 && api.normalizeScopes(null).length === 9 && api.normalizeScopes('x').length === 9)
  ok('nine scopes, all with a colour', api.SCOPES.length === 9 && api.SCOPES.every((s) => /^#[0-9a-f]{6}$/i.test(s.hue)))
}

console.log('commands (the box also finds what other bundles register)')
{
  const run = () => {}
  const cmds = [
    { id: 'display-open', label: () => 'Display…', keywords: ['mode', 'affichage', 'view'], run },
    { id: 'display-simple', label: () => 'Display: Simple', keywords: ['mode', 'affichage'], hint: () => 'Short menu', run },
    { id: 'display-complete', label: () => 'Affichage : Complet', keywords: ['mode', 'display', 'complete'], run },
    { id: 'no-run', label: () => 'Display nothing', run: null },
    { id: 'no-label', run },
    { id: 'empty', label: () => '', run },
    { id: 'throws', label: () => { throw new Error('x') }, run },
    null, 'text', 7
  ]
  const hit = (q) => api.commandMatches(cmds, q).map((r) => r.id)
  ok('a word of the label finds it, folded: accents and case do not matter', JSON.stringify(hit('AFFICHAGE')) === '["display-complete","display-open","display-simple"]' || (hit('AFFICHAGE').length === 3 && hit('AFFICHAGE').every((x) => ['display-open', 'display-simple', 'display-complete'].includes(x))), hit('AFFICHAGE'))
  ok('every word has to be there (in the label or the keywords)', JSON.stringify(hit('display simple')) === '["display-simple"]' && hit('mode complete').join() === 'display-complete' && hit('zzz').length === 0, [hit('display simple'), hit('mode complete')])
  ok('an entry that is not a command is left out, and one that throws costs nothing', !hit('display').includes('no-run') && !hit('display').includes('no-label') && !hit('display').includes('empty') && !hit('display').includes('throws') && hit('display').length === 3)
  ok('nothing without a query, and nothing when the list is not a list', api.commandMatches(cmds, '').length === 0 && api.commandMatches(cmds, '   ').length === 0 && api.commandMatches(undefined, 'display').length === 0 && api.commandMatches({}, 'display').length === 0)
  const r = api.commandMatches(cmds, 'simple')[0]
  ok('a result is a row of the scope « command »: the title marked, the hint as where, an open that runs, no hit', r.scope === 'command' && r.title === 'Display: Simple' && r.titleMarks.length === 1 && r.meta.where === 'Short menu' && r.open.kind === 'command' && r.open.run === run && r.hits.length === 0, r)
  const many = Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, label: () => 'Display ' + i, run }))
  ok('at most six', api.commandMatches(many, 'display').length === 6)
  ok('the scope is a group of its own, not a chip: it is not one of the scopes the person turns on', api.COMMAND_SCOPE.id === 'command' && !api.SCOPES.some((x) => x.id === 'command') && !api.DEFAULT_SCOPES.includes('command') && api.normalizeScopes(['command']).join() === api.DEFAULT_SCOPES.join())
  ok('the dialog reads the registry at each query, shows the group first, and runs a command after the dialog closed (so a sheet it opens keeps the focus)', /window\.__KB_COMMANDS__/.test(SRC) && /cmds\.concat\(all\.filter/.test(SRC) && /\[COMMAND_SCOPE\]\.concat\(SCOPES\)/.test(SRC) && /r\.open\.kind === 'command'[^\n]*setTimeout/.test(SRC))
  ok('the button says « Run » for a command (kt)', /kt\('Lancer', 'Run'\)/.test(SRC))
}

console.log('the dialog')
let JSDOM = null
try { ({ JSDOM } = await import(process.env.KYBERNOS_JSDOM ?? 'jsdom')) } catch (e) { JSDOM = null }
if (JSDOM === null) {
  console.log('SKIPPED: the dialog of the search client — jsdom is not importable (set KYBERNOS_JSDOM=<path to jsdom/lib/api.js>)')
} else {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const dom = new JSDOM('<!doctype html><body><div class="x_brandRow"><span>Kybernos</span><button class="x_collapseBtn x_wide" aria-label="Collapse sidebar"></button></div><div class="x_sectionHeader"><span class="x_sectionLabel">Workspaces</span><div class="x_searchSlot"><button class="x_searchButton" aria-label="Search sessions"></button></div><div class="x_headerActions"><button class="x_iconButton x_wide" aria-label="View options"></button><button class="x_iconButton" aria-label="Add workspace"></button></div></div></body>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://127.0.0.1:3080/' })
  const w = dom.window
  // jsdom has no layout: the collapse button is given a place at the top of the sidebar, as the real one has
  w.document.querySelector('.x_collapseBtn').getBoundingClientRect = () => ({ top: 28, left: 240, width: 28, height: 28, right: 268, bottom: 56 })
  const calls = []
  const reply = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body })
  let statusAnswer = null
  let hostAnswer = { ok: true, state: 'ready', terms: ['theme'], indexed: 3, tookMs: 4, counts: { chat: 1 }, results: [{ scope: 'chat', id: 'session-1', title: 'Créer un <img src=x onerror=alert(1)> thème', titleMarks: [[28, 33]], meta: { where: 'proj', when: Date.now() - 86400000 }, open: { kind: 'session', id: 'session-1' }, hits: [{ r: 'u', ts: 1, text: 'un thème <script>alert(1)</script> sombre', marks: [[3, 8]], pre: true, post: false }] }] }
  w.fetch = (url, opts) => {
    calls.push([String(url), opts && opts.body ? JSON.parse(opts.body) : null])
    const u = String(url)
    if (u === '/kybernos-search/query') return reply(hostAnswer)
    if (u === '/kybernos-search/start') return reply({ ok: true, state: 'building', done: 1, total: 2, chats: 1 }, 202)
    if (u === '/kybernos-search/status') return reply(statusAnswer !== null ? statusAnswer : { ok: true, state: 'ready', done: 2, total: 2, chats: 2, updatedAt: Date.now(), errors: 0, sources: 0 })
    if (u === '/kybernos-cloud/memory') return reply({ ok: true, account: [{ id: 'm1', content: 'Le thème sombre est préféré', kind: 'preference', pinned: true }] })
    if (u === '/kybernos/load') return reply({ ok: true, artifacts: [{ path: '/w/p/slides-theme-de-marque.html', name: 'slides-theme-de-marque.html', mtimeMs: Date.now(), workspace: 'proj' }] })
    return reply({}, 404)
  }
  let def = null
  w.__ModuleLoader__ = { load (d) { def = d } }
  w.eval(SRC)
  const opened = []
  const plugin = def.factory()
  const effects = []
  plugin.apply({ get: (n) => (n === 'uiWorkspace' ? { openSession: (id) => opened.push(id) } : null), effect: (fn) => effects.push(fn()) })
  const doc = w.document
  ok('the plugin registers and exposes its opener', def.id === '@local/kybernos-search' && typeof w.__KB_SEARCH__.open === 'function')
  ok('the Workspaces header gets no search icon of ours: its native buttons and its icon group are as they were', doc.querySelector('[data-kb="search-header"]') === null && doc.querySelector('.x_headerActions').children.length === 2 && doc.querySelector('.x_searchSlot').children.length === 1)
  const top = doc.querySelector('[data-kb="search-top"]')
  ok('an icon sits at the very top of the sidebar, right before the collapse button, with its look (the « wide » modifier left out)', top !== null && top.nextElementSibling === doc.querySelector('[aria-label="Collapse sidebar"]') && /x_collapseBtn/.test(top.className) && !/x_wide/.test(top.className) && /Search everywhere|Rechercher partout/.test(top.getAttribute('aria-label')), top && [top.className, top.getAttribute('aria-label'), top.nextElementSibling && top.nextElementSibling.className])
  ok('and only one of it, however many times the page moves', doc.querySelectorAll('[data-kb="search-top"]').length === 1)
  // the sidebar folds: the same button becomes « Open sidebar » in a rail with room for one button — the icon must leave, and come back
  const colBtn = doc.querySelector('.x_collapseBtn.x_wide') || doc.querySelector('[aria-label="Collapse sidebar"]')
  colBtn.setAttribute('aria-label', 'Open sidebar')
  await sleep(400)
  ok('when the sidebar is folded the icon is taken away (it pushed « Open sidebar » out of the rail)', doc.querySelector('[data-kb="search-top"]') === null)
  colBtn.setAttribute('aria-label', 'Collapse sidebar')
  await sleep(400)
  const back = doc.querySelector('[data-kb="search-top"]')
  ok('and when it opens again the icon is back, right before the collapse button, once', back !== null && back.nextElementSibling === colBtn && doc.querySelectorAll('[data-kb="search-top"]').length === 1)
  // the page re-renders and puts the row's children in another order: the icon is not kept where it no longer belongs
  colBtn.parentNode.insertBefore(back, colBtn.parentNode.firstChild)
  await sleep(400)
  const again = doc.querySelector('[data-kb="search-top"]')
  ok('an icon that ended up elsewhere in the row (not beside the collapse button) is put back in its place', again !== null && again.nextElementSibling === colBtn && doc.querySelectorAll('[data-kb="search-top"]').length === 1)
  top.dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
  ok('the top icon opens the dialog too', doc.querySelector('[data-kb="search-dialog"]') !== null)
  w.__KB_SEARCH__.close()
  ok('the native search button and its slot are untouched', doc.querySelector('.x_searchButton').className === 'x_searchButton' && doc.querySelector('.x_searchSlot').children.length === 1)
  again.dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
  ok('the top icon opens the dialog and focuses the input', doc.querySelector('[data-kb="search-dialog"]') !== null && doc.activeElement === doc.querySelector('[data-kb="search-input"]'))
  await sleep(50)
  ok('the first open starts the index (it is built on the first click)', calls.some((c) => c[0] === '/kybernos-search/start'))
  const input = doc.querySelector('[data-kb="search-input"]')
  input.value = 'theme'
  input.dispatchEvent(new w.Event('input', { bubbles: true }))
  await sleep(400)
  const q = calls.filter((c) => c[0] === '/kybernos-search/query').pop()
  ok('a query asks the host for the host scopes only', q !== undefined && q[1].q === 'theme' && JSON.stringify(q[1].scopes) === '["chat","skill","lesson","automation","team"]', q)
  ok('memories and creations are read from the routes the page already uses', calls.some((c) => c[0] === '/kybernos-cloud/memory') && calls.some((c) => c[0] === '/kybernos/load'))
  const rows = [...doc.querySelectorAll('[data-act="result"]')]
  ok('results from all scopes are listed, grouped', rows.length === 3, rows.length)
  const html = doc.querySelector('.kbsr-list').innerHTML
  ok('a chat\'s text is shown as text: a tag in it is escaped, never an element', !doc.querySelector('.kbsr-list img') && !doc.querySelector('.kbsr-list script') && html.includes('&lt;img') && html.includes('&lt;script&gt;'))
  ok('the matches are <mark> elements', doc.querySelectorAll('.kbsr-list mark').length >= 2)
  doc.querySelector('[data-scope="memory"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
  await sleep(400)
  ok('a scope chip turns a scope off, and the results follow', doc.querySelector('[data-scope="memory"]').getAttribute('aria-pressed') === 'false' && [...doc.querySelectorAll('[data-act="result"]')].length === 2)
  const savedScopes = JSON.parse(w.localStorage.getItem('kybernos.search.scopes.v2'))
  ok('only memory is removed from the saved search scopes', JSON.stringify(savedScopes) === '["chat","skill","lesson","creation","record","document","automation","team"]', savedScopes)
  input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  ok('Enter opens the selected chat like a pinned one, and closes', JSON.stringify(opened) === '["session-1"]' && doc.querySelector('[data-kb="search-dialog"]') === null, { opened })
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))
  ok('Cmd+K opens it', doc.querySelector('[data-kb="search-dialog"]') !== null)
  ok('memory stays off after reopening the dialog', doc.querySelector('[data-scope="memory"]')?.getAttribute('aria-pressed') === 'false')
  ok('the dialog remembers nothing typed from last time: an empty box and the explanation', doc.querySelector('[data-kb="search-input"]').value === '' && /Rien ne quitte|Nothing leaves/.test(doc.querySelector('.kbsr-empty').textContent))
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  ok('Escape closes it and removes it from the page', doc.querySelector('[data-kb="search-dialog"]') === null)
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  ok('Ctrl+K again toggles it closed', doc.querySelector('[data-kb="search-dialog"]') === null)
  // L4-04: an index that missed some chats says so, with a way to try again (the host used to count `errors` and the page never read it)
  doc.querySelector('[data-kb="search-dialog"]') === null && w.__KB_SEARCH__.open()
  await sleep(100)
  ok('nothing missed: no notice is shown', doc.querySelector('[data-kb="search-partial"]').hidden === true)
  w.__KB_SEARCH__.close()
  statusAnswer = { ok: true, state: 'partial', done: 3, total: 3, chats: 2, updatedAt: Date.now(), errors: 2, failed: [{ id: 'a', code: 'no-frame' }, { id: 'b', code: 'EACCES' }], sources: 0 }
  w.__KB_SEARCH__.open()
  await sleep(100)
  const notice = doc.querySelector('[data-kb="search-partial"]')
  ok('chats the index could not read are announced in the dialog', notice !== null && notice.hidden === false && /2 chats could not be read|2 chats illisibles/.test(notice.textContent), notice && notice.textContent)
  const startsBefore = calls.filter((c) => c[0] === '/kybernos-search/start').length
  notice.querySelector('[data-act="retry"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
  await sleep(100)
  ok('Retry asks the host to build again (only what changed or failed is read)', calls.filter((c) => c[0] === '/kybernos-search/start').length === startsBefore + 1)
  statusAnswer = { ok: true, state: 'partial', done: 3, total: 3, chats: 2, updatedAt: Date.now(), errors: 1, failed: [{ id: 'a', code: 'no-frame' }], sources: 0 }
  w.__KB_SEARCH__.close()
  w.__KB_SEARCH__.open()
  await sleep(100)
  ok('one chat is said in the singular', /1 chat could not be read|1 chat illisible/.test(doc.querySelector('[data-kb="search-partial"]').textContent), doc.querySelector('[data-kb="search-partial"]').textContent)
  statusAnswer = null
  w.__KB_SEARCH__.close()

  // the host does not answer: the dialog says so, it does not break
  hostAnswer = null
  w.__KB_SEARCH__.open()
  const i2 = doc.querySelector('[data-kb="search-input"]')
  w.fetch = () => Promise.reject(new Error('offline'))
  i2.value = 'zzz'
  i2.dispatchEvent(new w.Event('input', { bubbles: true }))
  await sleep(400)
  ok('an unreachable host is said, not thrown', /did not answer|n’a pas répondu/.test(doc.querySelector('.kbsr-empty').textContent))
  w.__KB_SEARCH__.close()
  effects.forEach((c) => { try { c() } catch (e) { /* */ } })
  ok('cleanup removes the icon, the style and the opener', doc.querySelector('[data-kb="search-top"]') === null && doc.querySelector('style[data-plugin="@local/kybernos-search"]') === null && w.__KB_SEARCH__ === undefined)
  w.close()
}

console.log('\n' + (total - failed) + '/' + total + (failed === 0 ? ' ✓' : ' ✗ ' + failed + ' failure(s)'))
process.exit(failed === 0 ? 0 : 1)
