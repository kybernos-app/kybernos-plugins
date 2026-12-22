// « Comment » on a screen that is not a table: a dashboard, the CRM, a pinned app, a mock-up. One gesture everywhere, the one of the HTML pages: press Comment, click what should change,
// write it, send it to Kaby or keep it for later. The tables have their own (kybernos-db, useComments), with the same words: there Kaby answers on the row itself.
//
//   commentAgent     what runs beside the things to click: it outlines them, names the one that was clicked, and draws the numbers. It is a function without imports, because it also runs
//                    inside a frame that has no origin (FRAME_AGENT, added to the document of the frame) and talks to the page with messages.
//   mountComments    the button, the line under the header, the bubble. A frame of another origin (an app on its own server) has no agent: the place is then where the person clicked.
//
// Remarks are kept in this browser, by screen. « Send » opens a chat with the remarks written in it: the person reads them and sends.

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
    pins = next.pins || []
    if (next.on !== on) { on = next.on; hot = null; listen(on); if (on) (doc.body || root).append(layer); else layer.remove(); root.style.cursor = on ? 'crosshair' : '' }
    later()
  }
}

/** Added at the end of the document of a frame we write ourselves (`srcdoc`). It obeys the page that holds it and nobody else. */
export const FRAME_AGENT = '<script>(function(){if(parent===window)return;var set=(' + commentAgent.toString() + ')(document.documentElement,function(m){parent.postMessage({kbComment:m},"*")});addEventListener("message",function(e){var m=e.data&&e.data.kbCommentSet;if(e.source!==parent||!m)return;if(m.accent)document.documentElement.style.setProperty("--kb-comment-accent",m.accent);if(m.ink)document.documentElement.style.setProperty("--kb-comment-ink",m.ink);set({on:m.on===true,pins:Array.isArray(m.pins)?m.pins:[]});parent.postMessage({kbComment:{ready:true}},"*")});parent.postMessage({kbComment:{ready:true}},"*")})()<\/script>'

const CHAT_MAX = 4000
const KEEP = 100

/** The remarks as Kaby reads them; the ones that fit in one message. */
export function compose (title, notes, kbe) {
  let text = kbe('My remarks on the screen “' + title + '”:', 'Mes remarques sur l’écran « ' + title + ' » :')
  const taken = []
  for (const n of notes) {
    const where = [n.within, n.label].filter(Boolean).join(' › ')
    const line = '\n' + (taken.length + 1) + '. ' + (where ? '[' + where + '] ' : '') + n.text
    if (text.length + line.length > CHAT_MAX) break
    text += line
    taken.push(n)
  }
  return { text, taken }
}

const CSS = `
.kbrq-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 36px; padding: 0 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; font-weight: 550; white-space: nowrap; cursor: pointer; }
.kbrq-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.kbrq-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.kbrq-btn:disabled { opacity: .5; cursor: default; }
.kbrq-btn.on { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.kbrq-btn.main { border-color: transparent; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); }
.kbrq-n { min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); font-size: 11px; line-height: 18px; text-align: center; }
.kbrq-strip { flex: none; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; margin: 8px 0; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.45; }
.kbrq-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.kbrq-row > b { flex: 1 1 240px; }
.kbrq-strip ol { display: flex; flex-direction: column; gap: 4px; max-height: 26vh; margin: 0; padding: 0; overflow: auto; list-style: none; }
.kbrq-strip li { display: flex; align-items: flex-start; gap: 9px; padding: 6px 0; border-top: 1px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); }
.kbrq-strip li > span:nth-child(2) { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.kbrq-strip small, .kbrq-pop small { display: block; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.kbrq-strip .kbrq-x { min-height: 30px; padding: 0 10px; }
.kbrq-pop { position: fixed; z-index: 2147483100; box-sizing: border-box; width: min(340px, calc(100vw - 16px)); display: flex; flex-direction: column; gap: 9px; padding: 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; background: var(--dsw-alias-bg-layer-1, Canvas); color: var(--dsw-alias-label-primary); box-shadow: 0 16px 40px color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent); font-size: 13px; }
.kbrq-pop b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kbrq-pop textarea { box-sizing: border-box; width: 100%; min-height: 76px; padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-base); color: inherit; font: inherit; resize: vertical; }
.kbrq-pop textarea:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.kbrq-shield { position: fixed; z-index: 2147482000; cursor: crosshair; box-shadow: inset 0 0 0 2px var(--dsw-alias-brand-primary); }
@media (max-width: 640px) { .kbrq-btn { min-height: 40px; } .kbrq-pop textarea { font-size: 16px; } .kbrq-host .kbrq-w { display: none; } .kbrq-host .kbrq-btn { position: relative; width: 44px; height: 44px; padding: 0; border-color: transparent; } .kbrq-host .kbrq-n { position: absolute; top: -5px; inset-inline-end: -5px; } .kbrq-strip { margin-inline: 8px; } }
`
const BUBBLE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>'

/**
 * Puts « Comment » in `host`. `target()` is what the person comments on: an element, or the frame of an app; without it, the page whose header (`.kb6-headrow`) holds the button. `send(text)` opens the chat and answers false when it could not.
 * Returns what takes everything away.
 */
export function mountComments ({ host, target: given, id, title, kbe: say, send }) {
  const kbe = (en, fr) => say(en, fr)
  const doc = host.ownerDocument
  const view = doc.defaultView
  if (!doc.getElementById('kbrq-css')) { const s = doc.createElement('style'); s.id = 'kbrq-css'; s.textContent = CSS; doc.head.append(s) }
  const head = given ? null : host.closest('.kb6-headrow')
  if (head !== null) head.dataset.kbUncommented = ''
  const target = given || (() => (head === null ? null : head.parentElement))
  const key = 'kb-app-review-v1:' + id
  let notes = []
  try { const v = JSON.parse(view.localStorage.getItem(key)); if (Array.isArray(v)) notes = v.filter((n) => n && typeof n.text === 'string').map((n) => ({ label: n.point || '', ...n })) } catch (e) { /* none kept */ }
  const save = () => { try { view.localStorage.setItem(key, JSON.stringify(notes.slice(-KEEP))) } catch (e) { /* private mode: kept until the page closes */ } }
  let on = false
  let pop = null
  let shield = null
  let set = null
  let aside = null // the agent of what we draw over a frame (the dashboard the CRM keeps a place for)
  let where = null // the element or frame being commented on
  let ready = false
  const el = (tag, cls, text) => { const x = doc.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x }
  const button = (text, run, cls) => { const b = el('button', 'kbrq-btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.onclick = run; return b }
  const strip = el('section', 'kbrq-strip')
  strip.dataset.kb = 'screen-comments'
  strip.dataset.kbUncommented = ''
  strip.setAttribute('aria-label', kbe('Comments', 'Commentaires'))
  const main = button('', () => toggle())
  main.dataset.kb = 'comments-mode'
  host.classList.add('kbrq-host')
  host.append(main)
  const kept = () => notes.filter((n) => !n.sent)
  const isFrame = () => where !== null && where.tagName === 'IFRAME'
  const colour = (name) => view.getComputedStyle(doc.body).getPropertyValue(name).trim()

  /** What stands over the frame is not in it: it is listened to from here. */
  const lay = (pins) => {
    const root = where.parentElement?.querySelector(':scope > .kb-pin-dash')
    if (!root) return
    if (aside === null || aside.root !== root) { aside = commentAgent(root, (m) => heard(m.pick ? { pick: { ...m.pick, local: true } } : m)); aside.root = root }
    aside({ on, pins })
  }
  const sync = () => {
    const pins = kept().map((n, i) => ({ path: n.path, label: n.label, n: i + 1 })).filter((p) => p.path !== undefined)
    if (isFrame()) { if (where.contentWindow) where.contentWindow.postMessage({ kbCommentSet: { on, pins, accent: colour('--dsw-alias-brand-primary'), ink: colour('--dsw-alias-label-primary-foreground') } }, '*'); lay(pins) } else if (set !== null) set({ on, pins })
  }
  const draw = () => {
    const list = kept()
    main.innerHTML = BUBBLE
    main.append(el('span', 'kbrq-w', on ? kbe('Done', 'Terminer') : kbe('Comment', 'Commenter')))
    if (list.length > 0) main.append(el('span', 'kbrq-n', String(list.length)))
    main.classList.toggle('on', on)
    main.setAttribute('aria-pressed', String(on))
    main.title = on ? kbe('Done (Esc)', 'Terminer (Échap)') : kbe('Comment (C)', 'Commenter (C)')
    main.setAttribute('aria-label', main.title)
    if (!on) { strip.remove(); return }
    strip.replaceChildren()
    const row = el('div', 'kbrq-row')
    row.append(el('b', '', kbe('Click something and say what to change.', 'Clique sur un élément et dis ce qu’il faut changer.')))
    if (list.length > 0) row.append(Object.assign(button(kbe('Send to Kaby (', 'Envoyer à Kaby (') + list.length + ')', () => deliver(list), 'main'), {}))
    strip.append(row)
    if (list.length > 0) {
      const ol = el('ol')
      list.forEach((n, i) => {
        const li = el('li')
        const t = el('span')
        t.append(el('small', '', [n.within, n.label].filter(Boolean).join(' › ')), doc.createTextNode(n.text))
        li.append(el('span', 'kbrq-n', String(i + 1)), t, button(kbe('Delete', 'Supprimer'), () => { notes = notes.filter((x) => x !== n); save(); draw(); sync() }, 'kbrq-x'))
        ol.append(li)
      })
      strip.append(ol)
    }
    const beside = target()
    if (beside && !strip.isConnected) { if (head !== null) head.after(strip); else (beside.closest('.kb-pin-framewrap') || beside).before(strip) } // what is laid over a frame moves with it
    if (shield !== null) shield.place() // the line grew or shrank: the frame moved
  }
  const deliver = (list) => {
    const { text, taken } = compose(title, list, kbe)
    if (send(text) === false) { bubbleSays(kbe('The chat could not open. Your remark is kept.', 'La conversation n’a pas pu s’ouvrir. Ta remarque est gardée.')); return }
    for (const n of taken) n.sent = true
    save()
    if (on) toggle(); else draw()
  }
  const bubbleSays = (text) => { const p = el('small', '', text); p.setAttribute('role', 'alert'); (pop || strip).append(p) }
  const shut = () => { if (pop !== null) pop.remove(); pop = null }
  const ask = (pick) => {
    shut()
    const f = isFrame() && !pick.local ? where.getBoundingClientRect() : { left: 0, top: 0 }
    pop = el('form', 'kbrq-pop')
    pop.setAttribute('role', 'dialog')
    pop.setAttribute('aria-label', kbe('Comment', 'Commentaire'))
    pop.dataset.kb = 'comment-box'
    const input = el('textarea')
    input.maxLength = 2000
    input.placeholder = kbe('What should change here?', 'Que faut-il changer ici ?')
    input.setAttribute('aria-label', input.placeholder)
    const row = el('div', 'kbrq-row')
    const go = button(kbe('Send to Kaby', 'Envoyer à Kaby'), null, 'main')
    go.type = 'submit'
    const later = button(kbe('Keep for later', 'Garder pour plus tard'), () => add(false))
    row.append(go, later)
    const add = (now) => {
      const text = input.value.trim()
      if (text === '') { input.focus(); return }
      const n = { id: String(Date.now()), text, label: pick.label, within: pick.within, ...(pick.path === undefined ? {} : { path: pick.path }) }
      notes.push(n)
      save()
      if (now) { deliver([n]); if (!n.sent) { draw(); sync() } else shut() } else { shut(); draw(); sync() }
    }
    pop.onsubmit = (e) => { e.preventDefault(); add(true) }
    input.onkeydown = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); shut() } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); add(true) }
    }
    const name = [pick.within, pick.label].filter(Boolean).join(' › ')
    pop.append(Object.assign(el('b', '', name), { title: name }), input, row, el('small', '', kbe('The chat opens with your remark written in it: read it, then send.', 'La conversation s’ouvre avec ta remarque écrite : relis, puis envoie.')))
    doc.body.append(pop)
    const w = pop.offsetWidth
    const h = pop.offsetHeight
    const x = f.left + (pick.rect ? Math.max(0, pick.rect.left) : pick.x)
    const y = f.top + (pick.rect ? Math.min(pick.rect.bottom, pick.y + 40) : pick.y)
    pop.style.left = Math.max(8, Math.min(view.innerWidth - w - 8, x)) + 'px'
    pop.style.top = Math.max(8, Math.min(view.innerHeight - h - 8, y + 8)) + 'px'
    input.focus()
  }
  // An app on its own server: nothing of ours runs in it, a sheet over it takes the click.
  const cover = () => {
    const place = () => { const r = where.getBoundingClientRect(); Object.assign(shield.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }) }
    shield = el('div', 'kbrq-shield')
    shield.onclick = (e) => {
      const r = where.getBoundingClientRect()
      ask({ local: true, within: '', x: e.clientX, y: e.clientY, label: kbe('At ', 'À ') + Math.round((e.clientX - r.left) * 100 / r.width) + kbe('% from the left, ', ' % de la gauche, ') + Math.round((e.clientY - r.top) * 100 / r.height) + kbe('% from the top', ' % du haut') })
    }
    doc.body.append(shield)
    place()
    shield.place = place
    view.addEventListener('resize', place)
  }
  const uncover = () => { if (shield !== null) { view.removeEventListener('resize', shield.place); shield.remove() } shield = null }
  const toggle = () => {
    shut()
    if (!on) {
      where = target()
      if (!where) return
      on = true
      draw()
      if (isFrame()) { sync(); view.setTimeout(() => { if (on && !ready && shield === null) cover() }, 250) } else { if (set === null || set.root !== where) { set = commentAgent(where, heard); set.root = where } sync() }
    } else { on = false; uncover(); sync(); draw() }
  }
  const heard = (m) => { if (m.pick && on) ask(m.pick); else if (m.out && on) { if (pop !== null) shut(); else toggle() } }
  const message = (e) => {
    const f = target()
    if (!f || f.tagName !== 'IFRAME' || e.source !== f.contentWindow || !e.data || typeof e.data.kbComment !== 'object' || e.data.kbComment === null) return
    if (e.data.kbComment.ready) { if (!ready) { ready = true; uncover(); if (on) { where = f; sync() } } } else heard(e.data.kbComment)
  }
  const typing = (n) => n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName))
  const keys = (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || !host.isConnected) return
    if ((e.key === 'c' || e.key === 'C') && host.offsetParent !== null) { e.preventDefault(); toggle() } else if (e.key === 'Escape' && on) { if (pop !== null) shut(); else toggle() }
  }
  view.addEventListener('message', message)
  doc.addEventListener('keydown', keys)
  draw()
  return () => {
    view.removeEventListener('message', message)
    doc.removeEventListener('keydown', keys)
    if (on) { on = false; try { sync() } catch (e) { /* the frame is gone */ } }
    shut(); uncover(); strip.remove(); main.remove()
  }
}
