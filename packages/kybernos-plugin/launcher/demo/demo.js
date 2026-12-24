// The runtime of the mock-ups the Applications page shows for modules that are not built yet. It runs inside a sandboxed frame with no origin and no network:
// nothing here can read or change anything of the person's. A mock-up is a template (`{{ name }}`, <sc-if value>, <sc-for list as>) and a class with `state`,
// `setState` and `renderVals()`; the page is redrawn in place at each change.
class DCLogic {
  state = {}
  props = { theme: document.documentElement.dataset.theme === 'dark' ? 'Sombre' : 'Clair' }
  setState (patch) {
    this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }
    if (!this.due) { this.due = true; queueMicrotask(() => { this.due = false; this.draw() }) }
  }
}
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'path', 'circle', 'rect', 'line'].slice(0, 6))
const decode = (() => { const t = document.createElement('textarea'); return (s) => { if (!s.includes('&')) return s; t.innerHTML = s; return t.value } })()

/** The template as a tree. Written by hand because the HTML parser drops <sc-for> inside a table or a list of options. */
function parse (src) {
  const root = { kids: [] }; const stack = [root]
  const re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w:.-]+(?:="[^"]*"|='[^']*')?)*)\s*(\/?)>|([^<]+)/g
  for (let m; (m = re.exec(src));) {
    if (m[1]) { while (stack.length > 1 && stack.pop().tag !== m[1]); continue }
    if (m[5] !== undefined) { stack.at(-1).kids.push({ text: decode(m[5]) }); continue }
    if (!m[2]) continue
    const node = { tag: m[2], attrs: [], kids: [] }
    for (const a of m[3].matchAll(/([\w:.-]+)(?:="([^"]*)"|='([^']*)')?/g)) node.attrs.push([a[1], decode(a[2] ?? a[3] ?? '')])
    stack.at(-1).kids.push(node)
    if (!m[4] && !VOID.has(m[2])) stack.push(node)
  }
  return root.kids
}
const look = (path, env) => (path === 'true' ? true : path === 'false' ? false : path.split('.').reduce((v, k) => v?.[k], env))
const value = (s, env) => { const one = /^\{\{\s*([\w.$]+)\s*\}\}$/.exec(s); return one ? look(one[1], env) : s.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, (_, p) => { const v = look(p, env); return v === undefined || v === null || v === false ? '' : v }) }

/** The tree with its values: elements and texts only. */
function fill (kids, env, out = []) {
  for (const n of kids) {
    if (n.text !== undefined) { const t = value(n.text, env); out.push({ text: t === undefined || t === null || t === false || t === true ? '' : String(t) }) } else if (n.tag === 'sc-if') { if (value(n.attrs.find(([k]) => k === 'value')[1], env)) fill(n.kids, env, out) } else if (n.tag === 'sc-for') {
      const at = Object.fromEntries(n.attrs)
      for (const item of value(at.list, env) ?? []) fill(n.kids, { ...env, [at.as]: item }, out)
    } else out.push({ tag: n.tag, from: n, attrs: n.attrs.map(([k, v]) => [k, value(v, env)]), kids: fill(n.kids, env) })
  }
  return out
}
const SVG = 'http://www.w3.org/2000/svg'
/** No picture is shipped: a soft tint stands for each photo. */
const photo = (src) => { const n = [...src].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="${SVG}" viewBox="0 0 40 30" preserveAspectRatio="none"><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${n} 46% 78%)"/><stop offset="1" stop-color="hsl(${(n + 40) % 360} 42% 58%)"/></linearGradient><path fill="url(#g)" d="M0 0h40v30H0z"/></svg>`) }
const refs = []
function put (el, attrs, fresh) {
  const on = {}; const keep = new Set()
  for (const [name, v] of attrs) {
    if (/^on[A-Z]/.test(name)) { const type = name === 'onChange' && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(checkbox|radio|file)$/.test(el.type) ? 'input' : name.slice(2).toLowerCase(); (on[type] ??= new Set()).add(v); continue }
    if (name === 'ref') { if (typeof v === 'function') refs.push([v, el]); continue }
    if (name === 'autoFocus') { if (fresh && v !== false) setTimeout(() => el.focus({ preventScroll: true })); continue }
    if (name === 'defaultValue') { if (fresh) queueMicrotask(() => { el.value = v ?? '' }); continue }
    if (name === 'value' && 'value' in el && el.tagName !== 'BUTTON' && el.tagName !== 'OPTION') { queueMicrotask(() => { if (el.value !== String(v ?? '')) el.value = v ?? '' }); continue }
    if (name === 'checked') { el.checked = !!v; continue }
    const aria = /^(aria-|data-)/.test(name)
    if (v === undefined || v === null || (v === false && !aria)) continue
    const low = el.namespaceURI === SVG ? name : name.toLowerCase()
    let t = v === true && !aria ? '' : String(v)
    if (low === 'src' && t.startsWith('./img/')) t = photo(t)
    keep.add(low)
    if (el.getAttribute(low) !== t) el.setAttribute(low, t)
  }
  for (const a of [...el.attributes]) if (!keep.has(a.name) && a.name !== 'data-kc' && !(a.name === 'type')) el.removeAttribute(a.name)
  el.__on = on
  for (const type of Object.keys(on)) if (!(el.__has ??= new Set()).has(type)) { el.__has.add(type); el.addEventListener(type, (e) => { for (const f of el.__on[type] ?? []) if (typeof f === 'function') f(e) }) }
}
function morph (parent, next, svg) {
  let at = parent.firstChild
  for (const n of next) {
    let el = at
    if (n.text !== undefined) { if (el?.nodeType !== 3) { el = document.createTextNode(n.text); parent.insertBefore(el, at) } else { if (el.data !== n.text) el.data = n.text; at = at.nextSibling } continue }
    // The same place of the template: the same element, so what is typed and where the focus is stay.
    while (el && el.__from !== n.from && next.length < parent.childNodes.length) { const gone = el; el = el.nextSibling; gone.remove() }
    const inSvg = svg || n.tag === 'svg'
    const fresh = !el || el.__from !== n.from
    if (fresh) { const made = inSvg ? document.createElementNS(SVG, n.tag) : document.createElement(n.tag); made.__from = n.from; parent.insertBefore(made, el); at = el; el = made } else at = el.nextSibling
    put(el, n.attrs, fresh)
    if (n.tag !== 'textarea') morph(el, n.kids, inSvg)
  }
  while (at) { const gone = at; at = at.nextSibling; gone.remove() }
}
/** Starts the mock-up of this page: `run(Component)`. */
function run (Component) { // eslint-disable-line no-unused-vars
  const tree = parse(document.getElementById('view').textContent); const host = document.getElementById('demo'); const c = new Component()
  let first = true
  c.draw = () => { morph(host, fill(tree, c.renderVals())); for (const [f, el] of refs.splice(0)) f(el); if (first) { first = false; c.componentDidMount?.() } else c.componentDidUpdate?.() }
  c.draw()
  if (c.stockItems) {
    let port, seq = 0, pending, timer
    const notice = document.createElement('p')
    notice.setAttribute('role', 'alert')
    const warn = () => {
      const messages = {
        fr: { sale: 'Vente à vérifier. Ne valide pas une deuxième fois.', stock: 'Stock de démonstration indisponible. Rouvre la maquette.' },
        en: { sale: 'Check the sale. Do not confirm it again.', stock: 'Demo stock is unavailable. Reopen the mock-up.' },
      }
      const words = document.documentElement.lang.toLowerCase().startsWith('fr') ? messages.fr : messages.en
      notice.textContent = seq > 1 ? words.sale : words.stock
      host.before(notice)
    }
    timer = setTimeout(warn, 4000)
    c.exchange = (op, lines, done) => {
      if (!port || pending) return
      pending = done
      host.inert = true
      clearTimeout(timer)
      timer = setTimeout(warn, 4000)
      port.postMessage({ op, seq: ++seq, lines, sale: c.lastSale })
    }
    host.inert = true
    addEventListener('message', e => {
      if (port || e.source !== parent || !e.data?.kbStock || !e.ports[0]) return
      port = e.ports[0]
      port.onmessage = ({ data }) => {
        if (!pending || data.seq !== seq) return
        clearTimeout(timer)
        if (seq === 1 && !data.ok) return warn()
        notice.remove()
        const complete = pending
        pending = null
        host.inert = false
        for (const item of c.stockItems()) item.q = data.stock[item.ref] ?? 0
        complete(data.ok, seq)
      }
      c.exchange('init', c.stockItems().map(({ ref, q }) => ({ ref, q })), () => c.draw())
    })
  }
  // The theme of the page around the frame, when it changes.
  addEventListener('message', (e) => {
    const w = e.data?.kbWear
    if (e.source !== parent || !w) return
    const root = document.documentElement
    root.dataset.theme = root.style.colorScheme = w.dark ? 'dark' : 'light'
    document.getElementById('worn').textContent = w.css
    c.props.theme = w.dark ? 'Sombre' : 'Clair'
    c.draw()
  })
  // A link of a mock-up goes to another one: the page around the frame decides.
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (!a) return; e.preventDefault(); const to = /([\w-]+)\.dc\.html/.exec(a.getAttribute('href')); if (to) parent.postMessage({ kbDemo: to[1] }, '*') })
  document.addEventListener('submit', (e) => e.preventDefault())
  // The frame allows no form, so the browser never says « submit »: the button and the Enter key say it.
  const submit = (e, form) => { e.preventDefault(); if (form.reportValidity()) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }
  document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b?.form && b.type === 'submit') submit(e, b.form) })
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.tagName === 'INPUT' && e.target.form) submit(e, e.target.form) })
}
