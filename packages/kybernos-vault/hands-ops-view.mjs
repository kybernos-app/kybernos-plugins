// kybernos-vault — Hands operations of the LIVE VIEW: the dedicated Chrome shown in the right pane, as pictures, with the person's mouse and keyboard sent back.
// Most websites refuse to be shown inside another page (`X-Frame-Options`, `frame-ancestors`), so the pane's own frame stays empty for them; here the page is open in a real browser.
//
//   viewList   {}                                      -> { state, pages: [{ targetId, title, url }] }     the assistant's pages. Starts nothing.
//   viewOpen   { url | targetId, width, height, scale } -> { id, own }                                      `url`: a page of the PERSON's own (starts the browser if needed), `targetId`: one of
//                                                          the assistant's pages, to watch and take over
//   viewFrame  { id, after?, waitMs? }                 -> { seq, data?, url, title, loading, back, forward, dialog, notice, error, held, width, height } | { gone: true }
//                                                          waits until something changed after `after`; `data` is a JPEG in base64, only when the picture is newer than `after`
//   viewAct    { id, acts: [act] }                     -> { select?, file?, copied?, under? }               at most 64 acts, done in order:
//                { do: 'mouse', type: 'down'|'up'|'move'|'wheel', x, y, button?, clicks?, mods?, dx?, dy? }  x and y from 0 to 1 of the picture
//                { do: 'key', type: 'down'|'up', key, code, keyCode, mods?, text?, command? } · { do: 'text', text } · { do: 'choose', index }  the entry of the list `select` told
//                { do: 'go', to: 'back'|'forward'|'reload'|'stop' } · { do: 'open', url } · { do: 'size', width, height, scale } · { do: 'dialog', accept, text? }
//                { do: 'copy' } the selected text (never a password field's) · { do: 'under', x, y } what is under this point, for a comment
//   viewClose  { id }                                  -> { closed: true }
//
// Two kinds of page. The person's own (`own`) opens in the same browser, so their signed-in sessions are there, but the relay hides it from the assistant (browser-relay.mjs), and the pane
// gives it its size. The assistant's is only looked at: its size is left alone, no picture of it leaves while Hands runs a private step on the browser (a sign-in, a payment: the values
// are in the page at that moment), and when the person acts in it the assistant's own calls wait a few seconds.
// Nobody asked for a picture for a while: the pictures stop (6 s), then the page is closed or let go (5 min).
import { sleep, evalIn, isolatedWorld } from './browser-fill.mjs'
import { urlAllowed } from './browser-relay.mjs'

export const VIEW_OPS = ['viewList', 'viewOpen', 'viewFrame', 'viewAct', 'viewClose']

const MAX_VIEWS = 6
const MAX_ACTS = 64
const QUIET_MS = 6_000
const FORGET_MS = 5 * 60_000
const YIELD_MS = 3_000
const SLOW_MS = 150
const fail = (code, message) => Object.assign(new Error(message), { code })
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const num = (v, min, max, or) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or)
const clip = (v, n) => String(v ?? '').slice(0, n)
const webPage = (url) => typeof url === 'string' && url.length <= 4000 && /^https?:\/\//i.test(url) && urlAllowed(url)

// ── what runs inside the page, in Hands' isolated world ─────────────────────────────────────────────────────────────────────────────────
const PAGE_LIB = `
  const hit = (doc, x, y) => { let e = doc.elementFromPoint(x, y);
    for (let i = 0; e && i < 12; i++) {
      if (e.shadowRoot) { const n = e.shadowRoot.elementFromPoint(x, y); if (n && n !== e) { e = n; continue } }
      if (e.tagName === 'IFRAME') { let d = null; try { d = e.contentDocument } catch (x) {} if (d) { const r = e.getBoundingClientRect(); x -= r.left + e.clientLeft; y -= r.top + e.clientTop; const n = d.elementFromPoint(x, y); if (n) { e = n; continue } } }
      break
    } return e };`
const PRESS = (x, y) => `(() => { ${PAGE_LIB} const e = hit(document, ${x}, ${y}); if (!e) return null;
  const s = e.closest && e.closest('select');
  if (s && !s.disabled && !s.multiple && !(s.size > 1)) { globalThis.__kbPick = s; s.focus();
    return { select: { index: s.selectedIndex, options: Array.from(s.options).slice(0, 400).map((o) => ({ text: String(o.label || o.text).slice(0, 200), off: o.disabled || (o.parentElement.tagName === 'OPTGROUP' && o.parentElement.disabled) })) } } }
  if (e.tagName === 'INPUT' && e.type === 'file') return { file: true };
  return null })()`
const CHOOSE = (index) => `(() => { const s = globalThis.__kbPick; globalThis.__kbPick = null; if (!s || !s.isConnected || !s.options[${index}] || s.options[${index}].disabled) return false;
  if (s.selectedIndex !== ${index}) { s.selectedIndex = ${index}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })) } return true })()`
const COPY = `(() => { let d = document, e = d.activeElement;
  for (let i = 0; e && i < 8; i++) { if (e.shadowRoot && e.shadowRoot.activeElement) { e = e.shadowRoot.activeElement; continue } if (e.tagName === 'IFRAME') { let n = null; try { n = e.contentDocument } catch (x) {} if (n) { d = n; e = d.activeElement; continue } } break }
  if (e && /^(INPUT|TEXTAREA)$/.test(e.tagName)) { if (e.type === 'password') return ''; try { return e.value.slice(e.selectionStart, e.selectionEnd) } catch (x) { return '' } }
  return String(d.getSelection() || '') })()`
const UNDER = (x, y) => `(() => { ${PAGE_LIB} const e = hit(document, ${x}, ${y}); if (!e) return null; const p = [];
  for (let n = e; n && n.nodeType === 1 && p.length < 4; n = n.parentElement) { let s = n.tagName.toLowerCase(); if (n.id) { p.unshift(s + '#' + n.id); break }
    const c = (typeof n.className === 'string' ? n.className : '').trim().split(/\\s+/).filter(Boolean)[0]; p.unshift(c ? s + '.' + c : s) }
  return { path: p.join(' > ').slice(0, 200), text: /^(INPUT|TEXTAREA)$/.test(e.tagName) ? '' : String(e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 80) } })()`

const BUTTONS = { left: 1, right: 2, middle: 4 }
/** The editing commands a key press may carry: a page gets the shortcuts of its fields from the browser's window, which the pictures do not have. */
const COMMANDS = new Set(['selectAll', 'undo', 'redo', 'cut', 'moveToBeginningOfLine', 'moveToEndOfLine', 'moveWordLeft', 'moveWordRight', 'deleteWordBackward', 'deleteToBeginningOfLine'])

export function makeViewOps (ctx) {
  const views = new Map()
  let nextId = 1
  let sweeper = null
  let front = null // the page that has the keyboard
  const internals = () => ctx.browserInternals
  const relay = () => internals().relay()

  const touch = (v) => { v.seq += 1; const list = v.waiters; v.waiters = []; for (const w of list) w() }
  const live = (v) => v !== undefined && !v.over && v.cdp === internals().cdp() && v.cdp.closed !== true
  /** The view goes to another page (a new tab, or back from it): one move at a time, and `v.sessionId` is null meanwhile. Whoever asks for the page waits for the end of it. */
  const move = (v, work) => { v.moves += 1; v.moving = v.moving.then(work).catch(() => {}).finally(() => { v.moves -= 1; touch(v) }); return v.moving }
  const settled = async (v) => { while (v.moves > 0) await v.moving }
  const need = (id) => { const v = views.get(id); if (!live(v)) { if (v !== undefined) views.delete(id); throw fail('view_gone', 'This page is no longer open.') } return v }
  const send = (v, method, params = {}, timeoutMs) => (v.sessionId === null ? Promise.reject(fail('page_changed', 'The page is changing.')) : v.cdp.send(method, params, v.sessionId, timeoutMs))
  /** No picture of the assistant's page leaves while a private step has values in it. */
  const secret = (v) => !v.own && relay()?.held === true

  function sweep () {
    if (sweeper !== null) return
    sweeper = setInterval(() => {
      for (const v of [...views.values()]) {
        const idle = Date.now() - v.asked
        if (!live(v)) views.delete(v.id)
        else if (idle > FORGET_MS) close(v).catch(() => {})
        else if (idle > QUIET_MS && v.casting) stopCast(v)
      }
      if (views.size === 0) { clearInterval(sweeper); sweeper = null }
    }, 2000)
    sweeper.unref?.()
  }

  const stopCast = (v) => { v.casting = false; send(v, 'Page.stopScreencast').catch(() => {}) }
  async function startCast (v) {
    if (v.casting) await send(v, 'Page.stopScreencast').catch(() => {})
    v.casting = true
    v.same.clear()
    await send(v, 'Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: Math.round(v.size.width * (v.own ? 1 : v.size.scale)), maxHeight: Math.round(v.size.height * (v.own ? 1 : v.size.scale)), everyNthFrame: 1 }).catch(() => { v.casting = false })
  }
  const fit = (v) => (v.own ? send(v, 'Emulation.setDeviceMetricsOverride', { width: v.size.width, height: v.size.height, deviceScaleFactor: v.size.scale, mobile: false }) : Promise.resolve())

  /** The address, the title and the two arrows, read again after something moved. One read at a time, and once more when something moved meanwhile. */
  async function refresh (v) {
    if (v.reading) { v.again = true; return }
    v.reading = true
    try {
      do {
        v.again = false
        const h = await send(v, 'Page.getNavigationHistory')
        const at = h.entries[h.currentIndex]
        const usable = (e) => e !== undefined && e.url !== 'about:blank'
        Object.assign(v.page, { url: clip(at?.url, 4000), title: v.page.url === at?.url && at?.title === '' ? v.page.title : clip(at?.title, 300), back: usable(h.entries[h.currentIndex - 1]) || v.stack.length > 0, forward: usable(h.entries[h.currentIndex + 1]) })
        touch(v)
      } while (v.again)
    } catch (e) { /* the page went away: its end says so */ } finally { v.reading = false }
  }

  function picture (v, data, width, height) { v.frame = { data, width, height }; touch(v); v.frameSeq = v.seq }
  /**
   * On a dense screen: Chrome's moving pictures have one point per CSS pixel, so each one only says that the page was painted, and a picture at the density of the screen is taken. Taking it makes
   * Chrome paint once more: `v.same` holds the moving pictures already known to show what is on screen, and one of those is not a change. When a picture takes long, the moving one is shown meanwhile.
   */
  async function painted (v, cast) {
    if (v.same.has(cast)) return
    v.next = cast
    if (v.taking) { if (v.took > SLOW_MS) picture(v, cast, v.size.width, v.size.height); return }
    v.taking = true
    try {
      while (v.next !== null && live(v) && v.casting) {
        const now = v.next
        const { width, height } = v.size
        v.next = null
        const t = Date.now()
        v.shot = send(v, 'Page.captureScreenshot', { format: 'jpeg', quality: 80, optimizeForSpeed: true }, 5000)
        const { data } = await v.shot
        if (v.resizing) continue
        v.took = Date.now() - t
        if (v.frame?.data !== data || v.frame.width !== width || v.frame.height !== height) { v.same.clear(); picture(v, data, width, height) }
        v.same.add(now)
        if (v.same.has(v.next)) v.next = null
      }
    } catch (e) { v.next = null /* the page left: the next one is painted too */ } finally { v.taking = false }
  }
  /** A page may change its title by itself: nothing announces it, so it is read again while somebody looks. */
  async function readTitle (v) {
    if (Date.now() - v.titled < 500) return
    v.titled = Date.now()
    try {
      const { targetInfo } = await v.cdp.send('Target.getTargetInfo', { targetId: v.targetId })
      if (targetInfo.targetId === v.targetId && targetInfo.url === v.page.url && clip(targetInfo.title, 300) !== v.page.title) { v.page.title = clip(targetInfo.title, 300); touch(v) }
    } catch (e) { /* the page left */ }
  }

  function onEvent (v, m) {
    if (m.method === 'Target.detachedFromTarget' && m.params?.sessionId === v.sessionId) {
      // The opener has no session yet. A frame poll must not retire the view in that gap.
      const returning = ended(v)
      v.returning = returning
      returning.finally(() => { if (v.returning === returning) v.returning = null })
      return
    }
    if (m.sessionId !== v.sessionId || v.sessionId === null) return
    const p = m.params ?? {}
    switch (m.method) {
      case 'Page.screencastFrame': {
        send(v, 'Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {})
        if (secret(v)) { v.stale = true; return }
        if (v.own && v.size.scale > 1) { painted(v, p.data); return }
        picture(v, p.data, p.metadata.deviceWidth, p.metadata.deviceHeight)
        return
      }
      case 'Page.frameStartedLoading': if (p.frameId === v.targetId) { v.page.loading = true; touch(v) } return
      case 'Page.frameStoppedLoading': if (p.frameId === v.targetId) { v.page.loading = false; refresh(v) } return
      case 'Page.frameNavigated': if (p.frame.parentId === undefined) { v.page.error = null; refresh(v) } return
      case 'Page.navigatedWithinDocument': if (p.frameId === v.targetId) refresh(v); return
      case 'Page.domContentEventFired': refresh(v); return
      case 'Page.javascriptDialogOpening': v.dialog = { type: p.type, message: clip(p.message, 2000), value: clip(p.defaultPrompt, 2000) }; touch(v); return
      case 'Page.javascriptDialogClosed': v.dialog = null; touch(v); return
      case 'Page.downloadWillBegin': v.notice = 'download'; touch(v); return
      case 'Page.windowOpen': if (v.own) follow(v); return
      case 'Inspector.targetCrashed': v.page.error = 'crashed'; touch(v); return
      default:
    }
  }

  async function attach (v, targetId) {
    const { sessionId } = await v.cdp.send('Target.attachToTarget', { targetId, flatten: true })
    Object.assign(v, { targetId, sessionId, casting: false, dialog: null, page: { url: '', title: '', loading: false, back: false, forward: false, error: null } })
    await send(v, 'Page.enable')
    if (v.own) { await fit(v); await send(v, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {}) }
    front = null
    await toFront(v)
    await refresh(v)
    if (typeof v.attached === 'function') await v.attached(v)
    await startCast(v)
  }

  /** A page of the person opened another one (a link in a new tab, a sign-in window): it takes its place, and the first comes back when it is closed. */
  async function follow (v) {
    const from = v.targetId
    const here = () => live(v) && v.moves === 0 && v.targetId === from
    for (let i = 0; i < 20 && here(); i++) {
      const found = (await v.cdp.send('Target.getTargets').catch(() => ({ targetInfos: [] }))).targetInfos.find((t) => t.type === 'page' && t.openerId === from && !v.stack.includes(t.targetId))
      if (found !== undefined) {
        relay()?.hide(found.targetId)
        if (here()) await move(v, async () => {
          const old = v.sessionId
          stopCast(v)
          v.sessionId = null
          // Left before the other is taken: the end of a session puts back the size of its page, which would undo the size given when the view returns to it.
          await v.cdp.send('Target.detachFromTarget', { sessionId: old }).catch(() => {})
          v.stack.push(from)
          try { await attach(v, found.targetId) } catch (e) { await previous(v) }
        })
        return
      }
      await sleep(100)
    }
  }
  /** The page of the view went away: the one that opened it comes back, and without one the view is over. */
  async function previous (v) {
    while (v.stack.length > 0 && !v.over) {
      v.sessionId = null
      try { await attach(v, v.stack.pop()); return } catch (e) { /* gone too: the one before it */ }
    }
    over(v)
  }
  function over (v) { v.over = true; v.sessionId = null; v.off(); views.delete(v.id); touch(v) }
  function ended (v) {
    v.sessionId = null
    move(v, () => (v.sessionId === null && !v.over ? previous(v) : undefined))
  }

  async function close (v) {
    views.delete(v.id)
    await settled(v)
    if (v.over) return
    const { sessionId } = v
    over(v)
    if (v.own) for (const targetId of [v.targetId, ...v.stack]) await v.cdp.send('Target.closeTarget', { targetId }).catch(() => {})
    else await v.cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {})
  }

  const inPage = async (v, expression) => {
    const frame = { id: v.targetId, sessionId: v.sessionId }
    return evalIn(v, frame, await isolatedWorld(v, frame), expression)
  }
  /** A click that opens a dialog is answered only when the dialog is closed: never wait for it longer than this. */
  const soon = (promise, ms = 500) => Promise.race([promise.catch(() => null), sleep(ms)])
  const navigate = (v, url) => {
    if (!webPage(url)) throw fail('bad_url', 'Only a web address (http or https) can be opened here.')
    v.page.loading = true
    v.page.error = null
    touch(v)
    // Answered once the site answered: the pictures and the state tell the rest.
    send(v, 'Page.navigate', { url }, 60_000).then((r) => { if (typeof r.errorText === 'string' && r.errorText !== '' && r.errorText !== 'net::ERR_ABORTED') { v.page.error = clip(r.errorText, 80); v.page.url = clip(url, 4000) } v.page.loading = false; refresh(v); touch(v) }, () => {})
  }
  const point = (v, a) => ({ x: Math.round(num(a.x, 0, 1, 0) * (v.frame?.width ?? v.size.width)), y: Math.round(num(a.y, 0, 1, 0) * (v.frame?.height ?? v.size.height)) })

  /** Chrome gives the keyboard to one window at a time: the one the person acts in. */
  async function toFront (v) {
    if (front === v.targetId) return
    front = v.targetId
    await soon(send(v, 'Page.bringToFront'))
  }

  async function act (v, a, out) {
    if (a.do === 'text' || a.do === 'key' || (a.do === 'mouse' && a.type === 'down')) await toFront(v)
    const modifiers = num(a.mods, 0, 15, 0)
    switch (a.do) {
      case 'mouse': {
        const at = point(v, a)
        if (a.type === 'move') return void send(v, 'Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, modifiers, button: v.down ?? 'none', buttons: BUTTONS[v.down] ?? 0 }).catch(() => {})
        if (a.type === 'wheel') return void send(v, 'Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, modifiers, deltaX: num(a.dx, -5000, 5000, 0), deltaY: num(a.dy, -5000, 5000, 0) }).catch(() => {})
        const button = a.button in BUTTONS ? a.button : 'left'
        const clickCount = num(a.clicks, 1, 3, 1)
        if (a.type === 'down') {
          if (button === 'left' && v.dialog === null) {
            const found = await soon(inPage(v, PRESS(at.x, at.y)))
            if (isObj(found)) { Object.assign(out, found); return } // a list opens outside of the page, where no picture shows it: the pane draws it; a file cannot be chosen from here
          }
          v.down = button
          return soon(send(v, 'Input.dispatchMouseEvent', { type: 'mousePressed', ...at, modifiers, button, buttons: BUTTONS[button], clickCount }))
        }
        if (a.type === 'up' && v.down !== null) { v.down = null; return soon(send(v, 'Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, modifiers, button, buttons: 0, clickCount })) }
        return
      }
      case 'key': {
        const base = { modifiers, key: clip(a.key, 40), code: clip(a.code, 40), windowsVirtualKeyCode: num(a.keyCode, 0, 255, 0) }
        if (a.type === 'up') return soon(send(v, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base }))
        const text = typeof a.text === 'string' ? a.text.slice(0, 4) : ''
        return soon(send(v, 'Input.dispatchKeyEvent', { type: text === '' ? 'rawKeyDown' : 'keyDown', ...base, ...(text === '' ? {} : { text, unmodifiedText: text }), ...(COMMANDS.has(a.command) ? { commands: [a.command] } : {}) }))
      }
      case 'text': return soon(send(v, 'Input.insertText', { text: clip(a.text, 100_000) }))
      case 'choose': return soon(inPage(v, CHOOSE(Math.round(num(a.index, 0, 100_000, 0)))))
      case 'copy': out.copied = clip(await soon(inPage(v, COPY), 2000) ?? '', 200_000); return
      case 'under': { const at = point(v, a); out.under = await soon(inPage(v, UNDER(at.x, at.y))) ?? null; return }
      case 'dialog': v.dialog = null; touch(v); return soon(send(v, 'Page.handleJavaScriptDialog', { accept: a.accept === true, ...(typeof a.text === 'string' ? { promptText: a.text.slice(0, 2000) } : {}) }))
      case 'open': return navigate(v, a.url)
      case 'size':
        // Taking a picture puts back the size the page had when it began: never a new size in the middle of one.
        v.resizing = true
        try { stopCast(v); await v.shot?.catch(() => {}); Object.assign(v.size, sizeOf(a)); await fit(v) } finally { v.resizing = false }
        return startCast(v)
      case 'go': {
        if (a.to === 'stop') { v.page.loading = false; touch(v); return send(v, 'Page.stopLoading') }
        const h = await send(v, 'Page.getNavigationHistory')
        if (a.to === 'reload') return navigate(v, h.entries[h.currentIndex].url) // a navigation, never `Page.reload`: that would send a posted form again
        const to = h.entries[h.currentIndex + (a.to === 'back' ? -1 : 1)]
        if (to !== undefined && to.url !== 'about:blank') await send(v, 'Page.navigateToHistoryEntry', { entryId: to.id })
        else if (a.to === 'back' && v.stack.length > 0) await v.cdp.send('Target.closeTarget', { targetId: v.targetId }) // a page opened in a new tab: back to the one that opened it
        return
      }
      default: throw fail('bad_request', 'Unknown act.')
    }
  }
  const sizeOf = (p) => ({ width: Math.round(num(p.width, 240, 2600, 900)), height: Math.round(num(p.height, 160, 2600, 700)), scale: num(p.scale, 1, 2, 1) })

  ctx.viewInternals = { view: (id) => { const v = views.get(id); return live(v) ? v : null } } // what a lesson (hands-ops-learn.mjs) needs of the page it is shown in

  return {
    async viewList () {
      const cdp = internals().cdp()
      if (cdp === null || cdp.closed === true) return { state: 'stopped', pages: [] }
      const { targetInfos } = await cdp.send('Target.getTargets')
      return { state: 'running', pages: targetInfos.filter((t) => t.type === 'page' && t.url !== 'about:blank' && relay()?.isHidden(t) !== true).slice(-20).map((t) => ({ targetId: t.targetId, title: clip(t.title, 200), url: clip(t.url, 2000) })) }
    },

    async viewOpen (params = {}) {
      const own = params.targetId === undefined
      if (own && !webPage(params.url)) throw fail('bad_url', 'Only a web address (http or https) can be opened here.')
      if (own) await internals().ensure({ headed: internals().headed() }) // never a change of mode: it would restart the browser under the assistant
      const cdp = internals().cdp()
      if (cdp === null || cdp.closed === true) throw fail('browser_unavailable', 'The browser is not running.')
      if (!own) {
        const t = (await cdp.send('Target.getTargets')).targetInfos.find((x) => x.type === 'page' && x.targetId === params.targetId)
        if (t === undefined || relay()?.isHidden(t) === true) throw fail('view_gone', 'This page is no longer open.')
      }
      while (views.size >= MAX_VIEWS) await close([...views.values()].sort((a, b) => a.asked - b.asked)[0])
      const v = { id: 'v' + nextId++ + '-' + Math.random().toString(36).slice(2, 10), cdp, own, targetId: null, sessionId: null, size: sizeOf(params), seq: 0, frameSeq: 0, frame: null, same: new Set(), next: null, taking: false, took: 0, shot: null, resizing: false, titled: 0, waiters: [], stack: [], asked: Date.now(), down: null, notice: null, dialog: null, chain: Promise.resolve(), moving: Promise.resolve(), moves: 0, over: false, off: () => {} }
      v.off = cdp.on((m) => onEvent(v, m))
      try {
        await attach(v, own ? await relay().createHidden({ url: 'about:blank', newWindow: true, background: true, width: v.size.width, height: v.size.height }) : params.targetId)
      } catch (e) { v.off(); throw e }
      views.set(v.id, v)
      sweep()
      if (own) navigate(v, params.url)
      return { id: v.id, own }
    },

    async viewFrame ({ id, after, waitMs } = {}) {
      const v = views.get(id)
      if (v !== undefined) await settled(v)
      if (!live(v) || views.get(id) !== v) { views.delete(id); return { gone: true } }
      const from = num(after, 0, Number.MAX_SAFE_INTEGER, 0)
      v.asked = Date.now()
      if (secret(v)) return { seq: from, held: true, own: false, ...v.page }
      if (v.stale === true || !v.casting) { v.stale = false; await startCast(v) }
      readTitle(v)
      if (v.seq <= from) {
        await new Promise((resolve) => {
          const done = () => { clearTimeout(timer); resolve() }
          const timer = setTimeout(() => { v.waiters = v.waiters.filter((w) => w !== done); resolve() }, num(waitMs, 0, 15_000, 8000))
          v.waiters.push(done)
        })
      }
      await settled(v)
      v.asked = Date.now()
      if (!live(v) || views.get(id) !== v) return { gone: true }
      if (secret(v)) return { seq: from, held: true, own: false, ...v.page }
      const notice = v.notice
      v.notice = null
      return {
        seq: v.seq, own: v.own, ...v.page, dialog: v.dialog, ...(notice !== null ? { notice } : {}), ...(v.frame !== null ? { width: v.frame.width, height: v.frame.height } : {}),
        ...(v.frame !== null && v.frameSeq > from ? { data: v.frame.data } : {})
      }
    },

    async viewAct ({ id, acts } = {}) {
      const v = need(id)
      if (!Array.isArray(acts) || acts.length === 0 || acts.length > MAX_ACTS || !acts.every(isObj)) throw fail('bad_request', 'Say what to do, at most ' + MAX_ACTS + ' at a time.')
      v.asked = Date.now()
      const out = {}
      const run = async () => {
        for (const a of acts) {
          await settled(v)
          need(id)
          if (secret(v)) throw fail('private_step', 'A sign-in or a payment is being done in this page. Wait a moment.')
          if (!v.own && !(a.do === 'mouse' && a.type === 'move') && !['size', 'copy', 'under'].includes(a.do)) relay()?.yieldTo(YIELD_MS)
          try { await act(v, a, out) } catch (e) { if (v.moves === 0) throw e /* else the page left under the act: the view is already going to the next one */ }
        }
      }
      v.chain = v.chain.then(run, run)
      await v.chain
      return out
    },

    async viewClose ({ id } = {}) {
      const v = views.get(id)
      if (v !== undefined) await close(v)
      return { closed: true }
    }
  }
}
