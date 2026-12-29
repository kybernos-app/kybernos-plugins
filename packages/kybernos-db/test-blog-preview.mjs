// The small preview of a published page or article (screens/publish.js, publish.css): a thumbnail stays an inert snapshot,
// while « Open the page » gives the reader an interactive frame where the whole article can be scrolled.
//
//   node packages/kybernos-db/test-blog-preview.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8')
const source = read('screens/publish.js')
const css = read('screens/publish.css')
const block = source.slice(source.indexOf('/* ---------- a page in small:'), source.indexOf('/* ---------- the visit:'))
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** The preview helpers alone, with what the page around them gives them (no DOM, no network). */
function preview(nodes = [], html = '<p>An article long enough to scroll</p>') {
  const box = {
    SITE: { site: { color: 'blue' } }, BYKEY: { blog_post: { icon: 'note' }, site_page: { icon: 'globe' } },
    h: esc, ic: () => '<svg/>', real: (v) => v, recs: () => [], siteUrl: ({ object, id }) => '/site-view?object=' + object + '&id=' + id,
    LINE: Promise.resolve(), fetch: async () => ({ ok: true, text: async () => html }), $$: () => nodes,
  }
  vm.createContext(box)
  vm.runInContext(block + '\nthis.pv = { pageV, pvFrame, pvFill, PV }', box)
  return box.pv
}

test('a thumbnail stays an inert, untitled snapshot', () => {
  const pv = preview()
  const span = pv.pageV('blog_post', { name: 'p1', _m: 1, title: 'Mon article' })
  assert.match(span, /class="pbv "/)
  assert.match(span, /aria-hidden="true"/)
  assert.doesNotMatch(span, /data-read/)
  const frame = pv.pvFrame('<p>x</p>')
  assert.match(frame, /^<iframe inert tabindex="-1" sandbox srcdoc="/)
  assert.doesNotMatch(frame, /title=/)
})

test('the reading frame is titled, never inert, and keeps the no-script sandbox', () => {
  const pv = preview()
  const span = pv.pageV('blog_post', { name: 'p1', _m: 1, title: 'Le <titre>' }, '', 'Le <titre>')
  assert.match(span, /class="pbv  read"/)
  assert.match(span, /data-read="Le &lt;titre&gt;"/)
  assert.doesNotMatch(span, /aria-hidden/)
  const frame = pv.pvFrame('<p>x</p>', 'Le <titre>')
  assert.match(frame, /^<iframe title="Le &lt;titre&gt;" sandbox srcdoc="/)
  assert.doesNotMatch(frame, /inert|pointer-events/)
  pv.PV.set('blog_post|p1|1||blue', '<p>déjà chargé</p>')
  const withHtml = pv.pageV('blog_post', { name: 'p1', _m: 1, title: 'Le <titre>' }, '', 'Le <titre>')
  assert.match(withHtml, /<iframe title="Le &lt;titre&gt;" sandbox srcdoc="/)
  assert.doesNotMatch(withHtml, /inert/)
  assert.match(withHtml, /déjà chargé/)
})

test('loaded previews keep thumbnails inert and fill a reader with the element title', async () => {
  const nodes = [
    { dataset: { pv: 'blog_post|p1|1||blue' }, style: { setProperty () {} }, clientWidth: 860, firstChild: null, innerHTML: '' },
    { dataset: { pv: 'blog_post|p2|1||blue', read: 'Deuxième' }, style: { setProperty () {} }, clientWidth: 860, firstChild: null, innerHTML: '' },
  ]
  const pv = preview(nodes)
  pv.pvFill()
  await new Promise((res) => setTimeout(res, 10))
  assert.match(nodes[0].innerHTML, /^<iframe inert tabindex="-1" sandbox srcdoc="/)
  assert.match(nodes[1].innerHTML, /^<iframe title="Deuxième" sandbox srcdoc="/)
  assert.doesNotMatch(nodes[1].innerHTML, /inert/)
})

test('the reader overrides the thumbnail ratio, scale and overlay so wheel and keys reach the frame', () => {
  const rule = (sel) => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i + sel.length + 1, css.indexOf('}', i)) }
  const box = rule('.pbz .pbv')
  assert.match(box, /aspect-ratio:auto/)
  assert.match(box, /height:min\(72vh,calc\(100dvh - 140px\)\)/)
  assert.match(rule('.pbz .pbv:after'), /pointer-events:none/)
  const frame = rule('.pbz .pbv iframe')
  for (const decl of ['position:static', 'width:100%', 'height:100%', 'transform:none', 'pointer-events:auto']) assert.ok(frame.includes(decl), decl)
})

test('Open the page hands its title to the reader variant, and the scripts still parse', () => {
  assert.doesNotThrow(() => new vm.Script(source))
  const open = source.split('\n').find((line) => line.trim().startsWith('pbsee:'))
  assert.ok(open, 'pbsee action')
  assert.match(open, /dlg\(h\(r\.title\), `<div class="pbz">\$\{pageV\(k, r, '', r\.title\)\}<\/div>`/)
})
