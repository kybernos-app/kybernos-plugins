// « Ask Kaby » on a screen: one button and one mode everywhere, the one of the HTML pages (kybernos-maquettes). Press it (or C): a panel opens beside the page. Write there for the whole page, or
// click something and say it there. Kaby's answers come back in the threads of the panel.
//
//   commentAgent     what runs beside the things to click: it outlines them, names the one that was clicked, and draws the numbers. It is a function without imports, because it also runs
//                    inside a frame that has no origin (FRAME_AGENT, added to the document of the frame) and talks to the page with messages.
//   listenTo         puts the agent on a page or in a frame. A frame of another origin (an app on its own server) has none: the place is then where the person clicked.
//   makeKabyMode     the button, the panel, the box where the person clicked. The box and the threads are those of kybernos-maquettes (`window.__KB_KABY_MODE__`); while that plugin is off,
//                    the words open a chat instead.

/** Watches `root` while on: `tell({ pick })` for a click, `tell({ out: true })` for Escape. Returns `set({ on, pins })`. */
export function commentAgent (root, tell) {
  const doc = root.ownerDocument
  const view = doc.defaultView
  let on = false
  let pins = []
  let hot = null
  let frame = 0
  const layer = doc.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000'
  const accent = 'var(--kb-comment-accent,var(--dsw-alias-brand-primary,var(--accent,Highlight)))'
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80)
  const solid = (el) => { let e = el; while (e && (e.ownerSVGElement || /^(path|use|br)$/i.test(e.tagName))) e = e.ownerSVGElement || e.parentElement; return e && root.contains(e) && e !== root ? e : null }
  const pathOf = (el) => { const out = []; for (let e = el; e && e !== root; e = e.parentElement) out.unshift(Array.prototype.indexOf.call(e.parentElement.children, e)); return out.join('.') }
  const at = (path) => { let e = root; for (const i of String(path).split('.')) { e = e && e.children[Number(i)]; if (!e) return null } return e }
  const nameOf = (el) => clean(el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('placeholder') || el.innerText || el.getAttribute('title')) || el.tagName.toLowerCase()
  // the nearest title above it: « Total » says little, « Sales › Total » says where
  const within = (el) => { for (let e = el; e && e !== root.parentElement; e = e.parentElement) { const t = e.querySelector('h1,h2,h3,h4,[role=heading]'); if (t && t !== el && !el.contains(t)) return clean(t.innerText) } return '' }
  const box = (r, css, text) => { const d = doc.createElement('div'); d.style.cssText = 'all:initial;pointer-events:none;position:fixed;box-sizing:border-box;' + css; d.textContent = text || ''; if (r) { d.style.left = r.left + 'px'; d.style.top = r.top + 'px' } layer.append(d); return d }
  const draw = () => {
    frame = 0
    layer.replaceChildren()
    if (!on) return
    if (hot && hot.isConnected) { const r = hot.getBoundingClientRect(); box(r, 'width:' + r.width + 'px;height:' + r.height + 'px;border:2px dashed ' + accent + ';border-radius:6px') }
    const seen = new Map()
    for (const p of pins) {
      const el = at(p.path)
      if (!el || clean(nameOf(el)) !== p.label) continue // the screen shows something else there now
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.bottom < 0 || r.top > view.innerHeight) continue
      const n = seen.get(el) || 0
      seen.set(el, n + 1)
      box({ left: Math.max(2, Math.min(view.innerWidth - 24, r.right - 14 - n * 22)), top: Math.max(2, r.top - 8) }, 'min-width:20px;height:20px;padding:0 5px;border-radius:10px 10px 3px 10px;background:' + accent + ';color:var(--kb-comment-ink,var(--dsw-alias-label-primary-foreground,Canvas));font:650 11px/20px system-ui;text-align:center', String(p.n))
    }
  }
  const later = () => { if (frame === 0) frame = view.requestAnimationFrame(draw) }
  // the header of the page (its way home, « Done » itself) and the line of the remarks keep working while the person comments
  const free = (e) => e.target.closest?.('[data-kb-uncommented]') != null
  const over = (e) => { const el = free(e) ? null : solid(e.target); if (el !== hot) { hot = el; later() } }
  const hold = (e) => { if (free(e)) return; e.preventDefault(); e.stopImmediatePropagation() }
  const click = (e) => {
    if (free(e)) return
    hold(e)
    const el = solid(e.target)
    if (el === null) return
    const r = el.getBoundingClientRect()
    tell({ pick: { path: pathOf(el), label: nameOf(el), within: within(el), rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, x: e.clientX, y: e.clientY } })
  }
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); tell({ out: true }) } }
  const HELD = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'submit']
  const listen = (yes) => {
    const go = yes ? 'addEventListener' : 'removeEventListener'
    root[go]('pointerover', over, true)
    root[go]('click', click, true)
    for (const n of HELD) root[go](n, hold, true)
    doc[go]('keydown', key, true)
    view[go]('scroll', later, true)
    view[go]('resize', later)
  }
  return (next) => {
    if (next.show !== undefined) { const el = at(next.show); if (el !== null) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); hot = el; later() } return }
    pins = next.pins || []
    if (next.on !== on) { on = next.on; hot = null; listen(on); if (on) (doc.body || root).append(layer); else layer.remove(); root.style.cursor = on ? 'crosshair' : '' }
    later()
  }
}

/** Added at the end of the document of a frame we write ourselves (`srcdoc`). It obeys the page that holds it and nobody else. */
export const FRAME_AGENT = '<script>(function(){if(parent===window)return;var set=(' + commentAgent.toString() + ')(document.documentElement,function(m){parent.postMessage({kbComment:m},"*")});addEventListener("message",function(e){var m=e.data&&e.data.kbCommentSet;if(e.source!==parent||!m)return;if(m.accent)document.documentElement.style.setProperty("--kb-comment-accent",m.accent);if(m.show!==undefined){set({show:m.show});return}if(m.ink)document.documentElement.style.setProperty("--kb-comment-ink",m.ink);set({on:m.on===true,pins:Array.isArray(m.pins)?m.pins:[]});parent.postMessage({kbComment:{ready:true}},"*")});parent.postMessage({kbComment:{ready:true}},"*")})()<\/script>'

const SHEET = '(max-width: 900px)' // under this width the panel is a sheet at the bottom, not a column beside the page
const CSS = `
.kbrq-main.on { box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2) !important; color: var(--dsw-alias-label-primary) !important; }
.kbrq-n { min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); color: var(--dsw-alias-brand-primary); font-size: 11px; line-height: 18px; text-align: center; }
.kbrq-main.on .kbrq-n { background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); }
.kbrq-side { position: fixed; z-index: 60; top: 0; right: 0; bottom: 0; box-sizing: border-box; width: 340px; display: flex; flex-direction: column; overflow: auto; overscroll-behavior: contain; border-left: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.45; }
.kbrq-pop { position: fixed; z-index: 2147483100; box-sizing: border-box; width: min(340px, calc(100vw - 16px)); display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; background: var(--dsw-alias-bg-layer-1, Canvas); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.45; box-shadow: 0 16px 44px var(--dsw-alias-bg-mask-1, rgb(0 0 0 / .3)); }
.kbrq-pop > b { padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kbrq-plain { display: flex; flex-direction: column; gap: 8px; }
.kbrq-side > .kbrq-plain { padding: 14px; }
.kbrq-plain textarea { box-sizing: border-box; width: 100%; min-height: 76px; padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-base); color: inherit; font: inherit; resize: vertical; }
.kbrq-plain small { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.kbrq-plain button { align-self: flex-start; }
.kbrq-shield { position: fixed; z-index: 55; cursor: crosshair; box-shadow: inset 0 0 0 2px var(--dsw-alias-brand-primary); }
@media ${SHEET} { .kbrq-side { top: auto; left: 0; width: auto; height: 44dvh; border-left: 0; border-top: 1px solid var(--dsw-alias-border-l2); border-radius: 16px 16px 0 0; box-shadow: 0 -12px 32px var(--dsw-alias-bg-mask-1, rgb(0 0 0 / .3)); padding-bottom: env(safe-area-inset-bottom, 0px); } .kbrq-side[data-kbmob-lift] { z-index: 1001 !important; } .kbrq-side :is(textarea, input), .kbrq-pop textarea { font-size: 16px !important; } }
@media (max-width: 600px) { .kbrq-main { position: relative; } .kbrq-main .kbrq-n { position: absolute; top: 0; right: 0; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); } }
`
const SPARK = 'M12 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z'

/**
 * Listens to the clicks on what the person asks about, while on. `target()`: an element, or the frame of an app. `tell({ pick })` with a click in the coordinates of this window, `tell({ out: true })`
 * for Escape. Returns `{ set({ on, pins }), show(path), stop() }`.
 */
export function listenTo ({ target, tell, kbe, view = window }) {
  const doc = view.document
  let state = { on: false, pins: [] }
  let where = null // what is listened to now
  let agent = null
  let aside = null // the agent of what we draw over a frame (the dashboard the CRM keeps a place for)
  let shield = null
  let ready = false
  let timer = 0
  const isFrame = () => where !== null && where.tagName === 'IFRAME'
  const colour = (name) => view.getComputedStyle(doc.body).getPropertyValue(name).trim()
  const say = (m) => { if (isFrame() && where.contentWindow) where.contentWindow.postMessage({ kbCommentSet: { ...m, accent: colour('--dsw-alias-brand-primary'), ink: colour('--dsw-alias-label-primary-foreground') } }, '*') }
  const lay = () => {
    const root = isFrame() ? where.parentElement?.querySelector(':scope > .kb-pin-dash') : null
    if (!root) return
    if (aside === null || aside.root !== root) { aside = commentAgent(root, tell); aside.root = root }
    aside(state)
  }
  // An app on its own server: nothing of ours runs in it, a sheet over it takes the click.
  const cover = () => {
    const place = () => { const r = where.getBoundingClientRect(); Object.assign(shield.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }) }
    shield = doc.createElement('div')
    shield.className = 'kbrq-shield'
    shield.onclick = (e) => {
      const r = where.getBoundingClientRect()
      tell({ pick: { within: '', x: e.clientX, y: e.clientY, label: kbe('At ', 'À ') + Math.round((e.clientX - r.left) * 100 / r.width) + kbe('% from the left, ', ' % de la gauche, ') + Math.round((e.clientY - r.top) * 100 / r.height) + kbe('% from the top', ' % du haut') } })
    }
    doc.body.append(shield)
    shield.seen = new view.ResizeObserver(place)
    shield.seen.observe(where)
    place()
  }
  const uncover = () => { if (shield !== null) { shield.seen.disconnect(); shield.remove() } shield = null }
  const message = (e) => {
    const f = target()
    const m = e.data?.kbComment
    if (!f || f.tagName !== 'IFRAME' || e.source !== f.contentWindow || typeof m !== 'object' || m === null) return
    if (m.ready) { if (!ready) { ready = true; uncover(); if (state.on) { where = f; say(state) } } return }
    if (m.pick) { const b = f.getBoundingClientRect(); const r = m.pick.rect; tell({ pick: { ...m.pick, x: m.pick.x + b.left, y: m.pick.y + b.top, rect: r && { left: r.left + b.left, right: r.right + b.left, top: r.top + b.top, bottom: r.bottom + b.top } } }) } else tell(m)
  }
  view.addEventListener('message', message)
  const set = (next) => {
    const was = state.on
    state = next
    if (next.on && !was) where = target()
    if (!where) return
    if (isFrame()) {
      say(state); lay()
      if (next.on && !was) timer = view.setTimeout(() => { if (state.on && !ready && shield === null) cover() }, 250)
    } else {
      if (agent === null || agent.root !== where) { agent = commentAgent(where, tell); agent.root = where }
      agent(state)
    }
    if (!next.on) uncover()
  }
  return {
    set,
    show: (path) => { if (!path) return; if (isFrame()) say({ show: path }); else if (agent !== null) agent({ show: path }) },
    stop: () => { view.clearTimeout(timer); if (state.on) set({ on: false, pins: [] }); uncover(); view.removeEventListener('message', message) },
  }
}

/** The kit of the HTML pages (kybernos-maquettes): its box to write in, its threads. Null while that plugin is off. */
const kitNow = () => (window.__KB_KABY_MODE__?.v === 1 ? window.__KB_KABY_MODE__ : null)

/**
 * `{ Mode, Button, Side, Bubble }`. `Mode({ id, title, target })` is all of it for a screen that is not a table; the tables use the parts, with threads of their own (kybernos-db).
 * `portal(element)` draws in the body; `chat(text)` opens a chat with the text written in it, the only way left when the kit is off.
 */
export function makeKabyMode ({ React, portal, kbe: say, chat }) {
  const h = React.createElement
  const { useEffect, useRef, useState } = React
  const kbe = (en, fr) => say(en, fr)
  if (!document.getElementById('kbrq-css')) { const s = document.createElement('style'); s.id = 'kbrq-css'; s.textContent = CSS; document.head.append(s) }

  /** The one button of a header: « Ask Kaby », then « Done ». `count`: what is still open. */
  const Button = ({ on, count, onClick, refEl, hook = 'module-ask' }) => {
    const label = on ? kbe('Done', 'Terminer') : kbe('Ask Kaby', 'Demander à Kaby')
    return h('button', { ref: refEl, type: 'button', className: 'kb-ask kbrq-main' + (on ? ' on' : ''), 'data-kb': hook, 'aria-pressed': on, 'aria-label': label, title: on ? kbe('Done (Esc)', 'Terminer (Échap)') : kbe('Ask Kaby (C)', 'Demander à Kaby (C)'), onClick },
      h('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: SPARK })), h('span', null, label), count > 0 ? h('b', { className: 'kbrq-n' }, String(count)) : null)
  }

  /** Without the kit: the words go to a chat, written there for the person to read and send. */
  const Plain = ({ title, label, autoFocus, onDone }) => {
    const [text, setText] = useState('')
    const go = (e) => { e.preventDefault(); if (text.trim() === '') return; if (chat(kbe('About the screen “' + title + '”', 'À propos de l’écran « ' + title + ' »') + (label ? ' [' + label + ']' : '') + ' : ' + text.trim()) !== false) onDone() }
    return h('form', { className: 'kbrq-plain', onSubmit: go },
      h('textarea', { value: text, autoFocus, maxLength: 2000, 'data-kb': 'preview-comment-text', placeholder: kbe('What do you want to ask or change?', 'Que veux-tu demander ou changer ?'), 'aria-label': kbe('Your request to Kaby', 'Ta demande à Kaby'), onChange: (e) => setText(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) go(e) } }),
      h('small', null, kbe('A chat opens with your words in it: read, then send.', 'Une conversation s’ouvre avec tes mots : relis, puis envoie.')),
      h('button', { type: 'submit', className: 'kb-ask', disabled: text.trim() === '' }, kbe('Send to Kaby', 'Envoyer à Kaby')))
  }

  /** The panel, beside the page and never over it: the column that holds `beside` makes room. Under 900 px, a sheet at the bottom. */
  const Side = ({ beside, title, onClose, ...props }) => {
    const panel = useRef(null)
    useEffect(() => {
      // The drawer hides its launcher when the panel opens. Keep focus in the same module.
      const launcher = beside.current
      const drawer = launcher?.closest('[data-kb="module-side"]')
      const menu = drawer?.parentElement?.querySelector('[data-kb="module-menu"]')
      if (!menu || menu.getAttribute('aria-controls') !== drawer.id) return undefined
      panel.current?.focus({ preventScroll: true })
      return () => {
        const trigger = menu.offsetWidth ? menu : launcher
        if (trigger.isConnected) trigger.focus({ preventScroll: true })
      }
    }, [beside])
    useEffect(() => {
      const menu = document.querySelector('[data-kb-row="applications"]')
      let col = beside.current
      while (col?.parentElement && col.parentElement !== document.body && !(menu !== null && col.parentElement.contains(menu))) col = col.parentElement
      if (!col) return undefined
      const was = col.style.cssText
      const narrow = window.matchMedia(SHEET)
      const room = () => { col.style.cssText = was; if (narrow.matches) { col.style.marginBottom = '44dvh'; col.style.maxHeight = '56dvh' } else col.style.marginRight = '340px' }
      room()
      narrow.addEventListener('change', room)
      return () => { narrow.removeEventListener('change', room); col.style.cssText = was }
    }, [])
    const kit = kitNow()
    return portal(h('aside', { ref: panel, tabIndex: -1, className: 'kbrq-side', 'data-kb': 'kaby-panel', 'aria-label': kbe('Ask Kaby', 'Demander à Kaby') },
      kit !== null ? h(kit.Panel, { ...props, onClose, placeholder: kbe('Ask Kaby about this page…', 'Demande à Kaby sur cette page…'), hint: kbe('Write above for the whole page, or click an element to talk about it.', 'Écris ci-dessus pour toute la page, ou clique sur un élément pour en parler.') })
        : h(Plain, { title, onDone: onClose })))
  }

  /** The box where the person clicked. `pick`: `{ label, within, x, y, rect? }`, in this window. */
  const Bubble = ({ pick, title, onAdd, onClose }) => {
    const box = useRef(null)
    useEffect(() => {
      const el = box.current
      const x = pick.rect ? Math.max(0, pick.rect.left) : pick.x
      const y = pick.rect ? Math.min(pick.rect.bottom, pick.y + 40) : pick.y
      el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, x)) + 'px'
      el.style.top = Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 48, y + 8)) + 'px'
      el.querySelector('textarea')?.focus()
    }, [pick])
    const kit = kitNow()
    const label = [pick.within, pick.label].filter(Boolean).join(' › ')
    return portal(h('div', { ref: box, className: 'kbrq-pop', role: 'dialog', 'aria-label': kbe('Ask Kaby', 'Demander à Kaby'), 'data-kb': 'comment-box', onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } } },
      h('b', { title: label }, label),
      kit !== null ? h(kit.Box, { placeholder: kbe('What should change here?', 'Que faut-il changer ici ?'), onSend: async (c) => { const r = await onAdd(c); if (r && r.ok) onClose(); return r } })
        : h(Plain, { title, label, onDone: onClose })))
  }

  const Mode = ({ id, title, target, version }) => {
    const [on, setOn] = useState(false)
    const [data, setData] = useState({ folder: '', threads: [] })
    const [pick, setPick] = useState(null)
    const [focus, setFocus] = useState('')
    const [note, setNote] = useState('')
    const button = useRef(null)
    const ear = useRef(null)
    const kit = kitNow()
    const open = data.threads.filter((t) => t.status !== 'resolved')
    const waits = open.some((t) => t.status === 'sent')
    const read = async (keep) => { const k = kitNow(); if (k === null) return null; const r = await k.screen(id, title, keep); if (r.ok && button.current !== null) setData({ folder: r.folder, threads: r.threads }); return r }
    const now = useRef(null)
    now.current = { on, pick, toggle: () => { setPick(null); setNote(''); setOn(!on); if (!on) void read(false) } }
    useEffect(() => {
      void read(false)
      const head = button.current.closest('.kb6-headrow')
      if (head !== null) head.dataset.kbUncommented = ''
      ear.current = listenTo({ kbe, target: target ? () => target.current : () => (head === null ? null : head.parentElement), tell: (m) => { if (m.pick) { setNote(''); setPick(m.pick) } else if (now.current.pick !== null) setPick(null); else if (now.current.on) now.current.toggle() } })
      const keys = (e) => {
        const t = e.target
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return
        if (((e.key === 'c' || e.key === 'C') && button.current?.offsetParent != null) || (e.key === 'Escape' && now.current.on)) { e.preventDefault(); now.current.toggle() }
      }
      document.addEventListener('keydown', keys)
      return () => { document.removeEventListener('keydown', keys); ear.current.stop() }
    }, [id, version])
    const pins = open.map((t) => ({ path: t.anchor.selector, label: t.anchor.label, n: t.id.slice(1) })).filter((p) => p.path)
    useEffect(() => { ear.current.set({ on, pins }) }, [on, JSON.stringify(pins)])
    useEffect(() => {
      if (!waits) return undefined
      const t = setInterval(() => { if (document.visibilityState !== 'hidden') void read(false) }, 4000)
      return () => clearInterval(t)
    }, [waits, id])
    const add = async (anchor, c) => {
      const known = await read(true)
      if (known === null || !known.ok) return known
      const r = await kitNow().post(known.folder, { page: title, anchor, ...c })
      await read(false)
      return r
    }
    const act = async (path, body) => { const r = await kitNow().act(path, { folder: data.folder, ...body }); setNote(r.ok ? '' : kitNow().errorOf(r)); await read(false); return r }
    return h(React.Fragment, null, h(Button, { refEl: button, on, count: open.length, onClick: () => now.current.toggle() }),
      on ? h(Side, { beside: button, title, threads: data.threads, folder: data.folder, act, note, focus, setFocus: (t) => { setFocus(t); ear.current.show(data.threads.find((x) => x.id === t)?.anchor.selector) }, onNote: setNote, onAdd: (c) => add({ whole: true }, c), onClose: () => now.current.toggle() }) : null,
      on && pick !== null ? h(Bubble, { key: pick.x + '/' + pick.y, pick, title, onClose: () => setPick(null), onAdd: (c) => add({ selector: pick.path || 'at', label: pick.label.slice(0, 80), excerpt: pick.within }, c) }) : null)
  }
  return { Mode, Button, Side, Bubble }
}
