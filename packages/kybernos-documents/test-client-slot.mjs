// Exercise the real Documents registration, not a direct call to __test.build
// or the unrelated Creations tile. Inert DOM, synthetic reads, no host profile.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const listing = {
  ok: true, exists: true, truncated: false, folders: [{ name: 'Atelier', path: 'Atelier', parent: '' }],
  files: [{ name: 'brief.md', path: 'Atelier/brief.md', parent: 'Atelier', kind: 'text', size: 42, mtime: 1767000000000 }],
  order: { '': ['Atelier'] }
}
const replies = new Map([
  ['/kybernos-documents/list', listing], ['/kybernos-documents/trash-list', { ok: true, items: [] }],
  ['/kybernos-documents/index-state', { ok: true, available: false, linked: false }]
])
const nodes = function * (view) {
  if (!view || typeof view !== 'object') return
  yield view
  for (const child of view.children) yield * nodes(child)
}
const byId = (view, id) => [...nodes(view)].find(n => n.props['data-kb'] === id)

for (const language of ['fr', 'en']) {
  let definition, row, page, index
  const reads = [], effects = [], state = []
  const react = {
    Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) }),
    useRef: current => ({ current }), useCallback: fn => fn, useEffect: fn => effects.push(fn),
    useState (initial) {
      const i = index++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], v => { state[i] = typeof v === 'function' ? v(state[i]) : v }]
    }
  }
  const window = {
    __ModuleLoader__: { load: d => { definition = d } }, __KB_LANG_RESOLVE__: () => language,
    __KB_MENU__: { register: r => { row = r } }, matchMedia: () => ({ matches: true }),
    addEventListener () {}, removeEventListener () {}
  }
  vm.runInNewContext(source, {
    window, console, clearTimeout () {}, localStorage: { getItem: () => null },
    fetch: async (route, init) => {
      reads.push([route, init.method])
      return { json: async () => replies.get(route) }
    }
  })
  const plugin = definition.factory(spec => { assert.equal(spec, 'react'); return react })
  plugin.apply({ effect: fn => fn(), slots: {
    inject: (name, make) => { assert.equal(name, 'main.kybernos-business'); make() },
    register: (desc, component) => { page = { ...desc, component } }
  } })
  assert.equal(row.id, 'kaby-docs')
  assert.equal(row.group, 'business')
  assert.equal(row.label[language], 'Documents')
  assert.equal(page.name, 'main.kybernos-business')
  assert.equal(page.key, row.id)
  const render = () => { index = 0; effects.length = 0; return page.component() }
  assert.ok(byId(render(), 'documents-page'))
  const cleanup = effects.map(fn => fn())
  await new Promise(resolve => setImmediate(resolve))
  const folder = byId(render(), 'documents-folder')
  assert.equal(folder.props['data-path'], 'Atelier')
  assert.equal(folder.props.role, 'button')
  let prevented = false
  folder.props.onKeyDown({ key: 'Enter', preventDefault () { prevented = true } })
  assert.ok(prevented)
  const selected = render()
  assert.match(byId(selected, 'documents-folder').props.className, /\bon\b/)
  const file = byId(selected, 'documents-file')
  assert.ok([...nodes(file)].some(n => n.children.includes('brief.md')))
  assert.equal(file.children.filter(n => n?.type === 'button' && n.props.className.includes('kbdoc-oc')).length, 2)
  assert.equal(byId(selected, 'documents-new-folder').props['aria-label'], language === 'fr' ? 'Nouveau dossier' : 'New folder')
  assert.ok(byId(selected, 'documents-add'))
  const list = [...nodes(selected)].find(n => n.props.title === (language === 'fr' ? 'Liste' : 'List'))
  list.props.onClick()
  const listFile = byId(render(), 'documents-file')
  assert.match(listFile.props.className, /\bkbdoc-row\b/)
  const actions = listFile.children.find(n => n?.props?.className === 'kbdoc-rowact')
  assert.equal(actions.children.filter(n => n.type === 'button').length, 2)
  listFile.props.onClick()
  const peek = byId(render(), 'documents-peek')
  assert.equal(peek.props['aria-label'], 'brief.md')
  const close = [...nodes(peek)].find(n => n.props.title === (language === 'fr' ? 'Fermer' : 'Close'))
  close.props.onClick()
  assert.equal(byId(render(), 'documents-peek'), undefined)
  assert.deepEqual(reads, [...replies.keys()].map(route => [route, 'GET']))
  for (const off of cleanup) if (typeof off === 'function') off()
  console.log(language, 'Documents: registered menu and slot, keyboard selection, grid, list, preview and close, three mock reads')
}
