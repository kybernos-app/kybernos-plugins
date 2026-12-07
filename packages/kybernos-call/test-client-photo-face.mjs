// kybernos-call: the photo face panel an agent's Face page draws (PhotoFacePanel, window.__KB_CALL_PHOTO_FACE__), run in a fake browser
// with a small hook harness, so its states, its consent and its two actions are really played. A fake fetch stands for the host:
// nothing reaches Anam, and the real creation at Anam is NOT tested here.
//
//   node packages/kybernos-call/test-client-photo-face.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')

const requests = []
let answers = []
const fetchFake = async (url, init) => {
  requests.push({ url: String(url), init })
  if (String(url) === '/portrait.png') return { status: 200, blob: async () => ({ fake: 'png' }) }
  const next = answers.length > 0 ? answers.shift() : { ok: true }
  return { status: 200, json: async () => next }
}
class FileReader { readAsDataURL () { this.result = 'data:image/png;base64,AAAA'; setImmediate(() => this.onload()) } }

// The hook harness: state cells by call order, effects collected, re-render by calling the component again.
const cells = []
let idx = 0
const React = {
  createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(9) }),
  useState: (init) => { const i = idx; idx += 1; if (!(i in cells)) cells[i] = init; return [cells[i], (v) => { cells[i] = typeof v === 'function' ? v(cells[i]) : v }] },
  useEffect: () => {},
  useReducer: () => [0, () => {}],
  useRef: () => ({ current: null })
}
const loaded = []
const win = { __KB_LANG_RESOLVE__: () => 'fr', __ModuleLoader__: { load: (def) => { loaded.push(def) } }, sessionStorage: { setItem () {} }, dispatchEvent () {} }
const doc = { documentElement: { lang: 'fr' }, body: {}, head: { appendChild () {} }, createElement: () => ({ setAttribute () {}, remove () {} }) }
const ctx = vm.createContext({ window: win, document: doc, fetch: fetchFake, FileReader, CustomEvent: class { constructor (t, o) { this.type = t; this.detail = o && o.detail } }, console, setInterval, clearInterval, setImmediate, Date, Promise, String, Number, Math, JSON, Object, Array, Set, Error, undefined })
vm.runInContext(source, ctx)
const plugin = loaded[0].factory((name) => { if (name === 'react') return React; throw new Error('no ' + name) })
const Panel = plugin.__test.PhotoFacePanel

const flush = () => new Promise((resolve) => setImmediate(resolve))
const render = (props, preset) => { if (preset !== undefined) { cells.length = 0; preset.forEach((v, i) => { cells[i] = v }) } idx = 0; return Panel(props) }
const walk = (n, out = []) => { if (n === null || n === undefined || n === false) return out; if (Array.isArray(n)) { n.forEach((k) => walk(k, out)); return out } if (typeof n === 'object' && n.type !== undefined) { out.push(n); walk(n.kids, out) } return out }
const textOf = (n) => walk(n).flatMap((x) => x.kids).filter((k) => typeof k === 'string').join(' ')
const by = (tree, attr, v) => walk(tree).find((n) => n.props[attr] === v)
const PRICE = { fr: '0,16 $ la minute d’appel, 30 minutes gratuites par mois', en: '$0.16 per minute of call, 30 free minutes a month' }
const FACE = { provider: 'anam', avatarId: '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a6b', name: 'Kaby', createdAt: '2026-12-07T12:00:00.000Z' }
const props = { agent: 'kaby', name: 'Kaby', portrait: '/portrait.png' }

console.log('kybernos-call: the photo face panel')
{
  const t = render(props, [{ ok: true, hasKey: false, face: null, price: PRICE }, false, false, null, false])
  assert.ok(by(t, 'data-kb', 'call-photo-face-no-key') !== undefined)
  assert.ok(textOf(t).includes('Tes clés'))
  assert.equal(by(t, 'data-field', 'photo-face-consent'), undefined)
  assert.equal(by(t, 'data-act', 'photo-face-create'), undefined)
  assert.ok(by(t, 'data-act', 'photo-face-open-keys') !== undefined)
  ok('without the Anam key: a clear message and the way to Your keys; no consent box, no create button')
  const withFace = render(props, [{ ok: true, hasKey: false, face: FACE, price: PRICE }, false, false, null, false])
  assert.ok(textOf(withFace).includes('remets-la dans Tes clés') && by(withFace, 'data-act', 'photo-face-delete') === undefined)
  ok('...and a face made earlier says the key must come back before it can be deleted')
}
{
  const t = render(props, [{ ok: true, hasKey: true, face: null, price: PRICE }, false, false, null, false])
  assert.ok(textOf(t).includes('0,16 $ la minute') && textOf(t).includes('prix non publié par Anam'))
  assert.ok(textOf(t).includes('Les appels ne l’utilisent pas encore'))
  const box = by(t, 'data-field', 'photo-face-consent')
  const make = by(t, 'data-act', 'photo-face-create')
  assert.equal(box.props.checked, false)
  assert.equal(make.props.disabled, true)
  ok('with the key: Anam’s price (and that making the face has none published), the consent box unticked, « Create » greyed')
  requests.length = 0
  await make.props.onClick()
  await flush()
  assert.equal(requests.length, 0)
  const after = render(props)
  assert.match(textOf(by(after, 'data-kb', 'call-photo-face-msg')), /Coche d’abord ton accord/)
  ok('a click without the consent sends nothing, not even the portrait read, and says why')
  by(after, 'data-field', 'photo-face-consent').props.onChange({ target: { checked: true } })
  const ticked = render(props)
  assert.equal(by(ticked, 'data-act', 'photo-face-create').props.disabled, false)
  answers = [{ ok: true, hasKey: true, face: FACE, price: PRICE }]
  await by(ticked, 'data-act', 'photo-face-create').props.onClick()
  await flush()
  const sent = requests.find((r) => r.url === '/kybernos-call/photo-face')
  const body = JSON.parse(sent.init.body)
  assert.deepEqual([body.action, body.agent, body.consent, body.photo, body.name], ['create', 'kaby', true, 'data:image/png;base64,AAAA', 'Kaby'])
  const made = render(props)
  assert.ok(by(made, 'data-kb', 'call-photo-face-made') !== undefined && textOf(made).includes('Visage créé chez Anam'))
  ok('ticked, « Create » reads the portrait and sends it once with consent: true; the made face is shown')
}
{
  render(props, [{ ok: true, hasKey: true, face: FACE, price: PRICE }, false, false, null, false])
  const t = render(props)
  by(t, 'data-act', 'photo-face-delete').props.onClick()
  const confirm = render(props)
  assert.ok(by(confirm, 'data-kb', 'call-photo-face-delete-confirm') !== undefined && textOf(confirm).includes('pour de bon'))
  requests.length = 0
  answers = [{ ok: true, hasKey: true, face: null, price: PRICE }]
  await by(confirm, 'data-act', 'photo-face-delete-yes').props.onClick()
  const body = JSON.parse(requests.find((r) => r.url === '/kybernos-call/photo-face').init.body)
  assert.deepEqual([body.action, body.agent], ['delete', 'kaby'])
  const gone = render(props)
  assert.ok(textOf(gone).includes('Visage supprimé chez Anam') && by(gone, 'data-field', 'photo-face-consent') !== undefined)
  ok('« Delete this face » asks once (« for good, photo included »), then deletes it at Anam; the panel is back to the consent')
  render(props, [{ ok: true, hasKey: true, face: FACE, price: PRICE }, false, false, null, true])
  answers = [{ ok: false, code: 'provider', error: 'avatar is used by a persona' }]
  await by(render(props), 'data-act', 'photo-face-delete-yes').props.onClick()
  assert.match(textOf(by(render(props), 'data-kb', 'call-photo-face-msg')), /Anam a refusé : avatar is used by a persona/)
  ok('a deletion Anam refuses says so in the panel')
}
{
  const t = render({ agent: 'kaby', name: 'Kaby', portrait: '' }, [{ ok: true, hasKey: true, face: null, price: PRICE }, false, false, null, false])
  assert.ok(by(t, 'data-kb', 'call-photo-face-no-portrait') !== undefined && by(t, 'data-act', 'photo-face-create') === undefined)
  assert.equal(render(props, [{ ok: false, down: 'absent', error: 'x' }, false, false, null, false]), null)
  ok('no portrait: it says one is needed first; a Calls host without the route draws no panel')
}
assert.ok(source.includes('window.__KB_CALL_PHOTO_FACE__ = faceSeam'))
ok('the panel is published for the Face page (window.__KB_CALL_PHOTO_FACE__)')
console.log('\nkybernos-call photo face panel: ' + pass + ' checks (fake host: the real creation at Anam is not tested)')
