// ── The status dots of the rows (the same dots as DSH's own session row)
// A native row says what the chat is doing: a spinner while it runs, an amber dot while it waits for an approval, an answer or a plan review, a green one once it
// has finished. The rows of this section are drawn by hand and used to say nothing, so a running chat looked idle there. The facts are DSH's own: `uiSession.sessionStatus`
// (a Map of session id → `{ running, pendingInteraction: { kind }, completionUnread }`), the sessions store for the running flag the Map may lack, and the sub-agents' catalogue.
// <pins-status:begin> the choice of the dot, pure (test-pinned-rows.mjs plays this block on its own)
/** An entry of `map` (a Map or a plain object) under the id as written, bare, or with the `session-` prefix: the stores hold both forms. */
const kbPinsPick = (map, id) => {
  const bare = String(id).replace(/^session-/, '')
  for (const key of [id, bare, 'session-' + bare]) {
    const v = map !== null && typeof map === 'object' ? (typeof map.get === 'function' ? map.get(key) : map[key]) : undefined
    if (v !== undefined) return v
  }
  return undefined
}
/** How many sub-agents of session `id` are running: its catalogue's children, each by DSH's status Map, else by the sessions store. */
const kbPinsSubagentsRunning = (list, statuses, id) => {
  try {
    const bare = String(id).replace(/^session-/, '')
    const proj = kbPinsPick(list.projectionsBySession, id)
    const catalog = proj !== undefined && proj !== null && proj.values !== undefined && proj.values !== null ? proj.values.subagentCatalog : undefined
    let children = null
    if (Array.isArray(catalog) === true && catalog.length > 0) {
      children = catalog
    } else {
      // OWN-261230-01: the projections store is cleared on reconnect and rebuilt asynchronously; while the catalogue is missing or
      // empty the child rows of `sessions.list.byId` still prove activity, so the spinner does not silently vanish.
      children = []
      const byId = list.byId !== null && typeof list.byId === 'object' ? list.byId : null
      if (byId !== null) {
        for (const key of Object.keys(byId)) {
          const row = byId[key]
          if (row === null || typeof row !== 'object') continue
          const parent = typeof row.parentId === 'string' ? row.parentId.replace(/^session-/, '') : ''
          if (parent !== bare) continue
          if (row.mode === 'external' || row.origin === 'external') continue
          children.push({ id: typeof row.id === 'string' && row.id !== '' ? row.id : key })
        }
      }
    }
    let n = 0
    const seen = new Set()
    for (const child of children) {
      if (child === null || typeof child !== 'object' || typeof child.id !== 'string') continue
      if (seen.has(child.id)) continue
      seen.add(child.id)
      // External subagents are never running on this host (same rule as dsh-client-ui-subagent, V10-B1).
      if (child.mode === 'external') continue
      const st = kbPinsPick(statuses, child.id)
      const own = kbPinsPick(list.byId, child.id)
      const run = st !== undefined && st !== null && st.running !== undefined ? st.running : (own !== undefined && own !== null ? own.running : undefined)
      if (run === true) n += 1
    }
    return n
  } catch (e) { return 0 }
}
/** What the native row shows, in DSH's own order: a pending interaction first, then activity (the chat running, or one of its sub-agents), then a completion
 *  reminder; an idle chat shows nothing (null). `status` is its entry of DSH's status Map, `running` the sessions store's flag for when the Map has none. */
const kbPinsStateOf = (status, running, subagents) => {
  const s = status !== null && typeof status === 'object' ? status : {}
  const kind = s.pendingInteraction !== null && typeof s.pendingInteraction === 'object' ? s.pendingInteraction.kind : undefined
  if (kind === 'approval') return { state: 'warning', label: 'Waiting for approval' }
  if (kind === 'plan-review') return { state: 'warning', label: 'Plan awaiting review' }
  if (kind === 'question') return { state: 'warning', label: 'Waiting for answer' }
  if (s.running !== undefined ? s.running === true : running === true) return { state: 'ongoing', label: 'Running' }
  if (subagents > 0) return { state: 'ongoing', label: 'Subagents running' }
  if (s.completionUnread === true) return { state: 'done', label: 'Completed' }
  return null
}
/** The most pressing dot among the chats of each workspace, for its folder row: a Map workspaceId → 'warning' | 'ongoing' | 'done'. `items` are the
 *  workspaces (`workspaceId`, `sessionIds`), `statuses` DSH's status Map, `list` the sessions store, `archived` the bare ids that are out of the menu.
 *  Same choice as the native row (`kbPinsStateOf`); an idle chat costs a few hash lookups, so a workspace with hundreds of them stays cheap. */
const kbPinsWorkspaceStates = (items, statuses, list, archived) => {
  const rank = { warning: 3, ongoing: 2, done: 1 }
  const out = new Map()
  for (const it of Array.isArray(items) ? items : []) {
    if (it === null || typeof it !== 'object' || typeof it.workspaceId !== 'string' || Array.isArray(it.sessionIds) !== true) continue
    let best = null
    for (const sid of it.sessionIds) {
      if (archived !== null && archived !== undefined && archived.has(String(sid).replace(/^session-/, '')) === true) continue
      const entry = kbPinsPick(statuses, sid)
      const own = list !== null && typeof list === 'object' ? kbPinsPick(list.byId, sid) : undefined
      const st = kbPinsStateOf(entry, own !== undefined && own !== null ? own.running : undefined, list !== null && typeof list === 'object' ? kbPinsSubagentsRunning(list, statuses, sid) : 0)
      if (st !== null && (best === null || rank[st.state] > rank[best])) best = st.state
    }
    if (best !== null) out.set(it.workspaceId, best)
  }
  return out
}
// <pins-status:end>
/** The status source as DSH's session-status service gives it (`getSnapshot` + `subscribe`), or null when it is not one. */
const kbPinsStatusUsable = (src) => (src !== null && src !== undefined && typeof src.getSnapshot === 'function' && typeof src.subscribe === 'function' ? src : null)
/** Since engine 0.2.2-rc.2 the status is a service of its own, `uiSession.sessionStatus`, and a plugin that reads it without declaring it gets « cannot get property "uiSession.sessionStatus" without inject »:
 *  that read was swallowed here, so no dot and no spinner ever showed on the Pinned rows, the folder rows or the board. `kbPinsStatusAdopt` takes the handle `ctx.inject` gives (see `apply`). */
let kbPinsStatusInjected = null
/** DSH's session-status source (`getSnapshot` + `subscribe`), or null while the service is not there yet or this engine has none.
 *  The injected handle first; the plain read stays for an engine older than 0.2.2-rc.2, where the status is a property of `uiSession`. */
const kbPinsStatusSource = () => {
  if (kbPinsStatusInjected !== null) return kbPinsStatusInjected
  try {
    if (kbPinsCtx === null) return null
    const svc = kbPinsCtx.get('uiSession')
    return kbPinsStatusUsable(svc !== null && svc !== undefined ? svc.sessionStatus : null)
  } catch (e) { return null }
}
/** The dot of each workspace folder row of the menu (a Map workspaceId → state); empty while DSH's services are not there, and on any failure. */
const kbLiveWorkspaces = () => {
  try {
    const src = kbPinsStatusSource()
    if (src === null) return new Map()
    const { items, archived } = kbPinsSnapshots()
    const svc = kbPinsSvc()
    const list = svc !== null && svc !== undefined && svc.sessions !== undefined && svc.sessions !== null ? svc.sessions.list.getSnapshot() : null
    return kbPinsWorkspaceStates(items, src.getSnapshot(), list, new Set(archived.map((id) => String(id).replace(/^session-/, ''))))
  } catch (e) { return new Map() }
}
/** The dot as the native row draws it: a 14 px spinner while the chat runs, otherwise a 10 px dot (amber waiting, green done), with the state said to a screen reader. */
const kbPinsDot = (st) => {
  const box = document.createElement('span')
  box.className = 'kbpin_state'
  box.setAttribute('data-state', st.state)
  box.setAttribute('role', 'img')
  const label = kbe(st.label)
  box.setAttribute('aria-label', label)
  box.title = label
  if (st.state === 'ongoing') {
    const NS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('class', 'kbm-dot-spinner')
    svg.setAttribute('width', '14')
    svg.setAttribute('height', '14')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const g = document.createElementNS(NS, 'g')
    g.setAttribute('class', 'kbm-dot-spinnerMotion')
    for (const cls of ['kbm-dot-spinnerTrack', 'kbm-dot-spinnerArc']) {
      const c = document.createElementNS(NS, 'circle')
      c.setAttribute('class', cls)
      c.setAttribute('cx', '12')
      c.setAttribute('cy', '12')
      c.setAttribute('r', '9.5')
      g.appendChild(c)
    }
    svg.appendChild(g)
    box.appendChild(svg)
  } else {
    const dot = document.createElement('span')
    dot.className = 'kbm-dot'
    dot.setAttribute('data-state', st.state)
    dot.setAttribute('aria-hidden', 'true')
    dot.style.width = '10px'
    dot.style.height = '10px'
    box.appendChild(dot)
  }
  return box
}
/** Puts each session row's dot in step with DSH's status, in place: the section is not rebuilt for it (a rebuild under the user's fingers loses clicks). */
const kbPinsStatusApply = (section) => {
  const src = kbPinsStatusSource()
  const svc = kbPinsSvc()
  let statuses = null
  let list = null
  try {
    statuses = src !== null ? src.getSnapshot() : null
    list = svc !== null && svc !== undefined && svc.sessions !== undefined && svc.sessions !== null ? svc.sessions.list.getSnapshot() : null
  } catch (e) { statuses = null }
  for (const row of Array.from(section.querySelectorAll('.kbpin_row[data-kbpin-kind="session"]'))) {
    const old = row.querySelector(':scope > .kbpin_state')
    let st = null
    if (statuses !== null) {
      const id = row.getAttribute('data-kbpin-id') || ''
      const own = list !== null && list.byId !== undefined && list.byId !== null ? kbPinsPick(list.byId, id) : undefined
      st = kbPinsStateOf(kbPinsPick(statuses, id), own !== undefined && own !== null ? own.running : undefined, list !== null ? kbPinsSubagentsRunning(list, statuses, id) : 0)
    }
    if (st === null) { if (old !== null) old.remove(); continue }
    if (old !== null && old.getAttribute('data-state') === st.state && old.getAttribute('aria-label') === kbe(st.label)) continue
    if (old !== null) old.remove()
    row.appendChild(kbPinsDot(st))
  }
}

/** Collapse chevron: a real path (the span was empty — nothing showed that the
 *  section collapses). Rotates -90° when collapsed (see `.kbpin_chevron`). */
const kbPinsChevron = () => {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of [['width', '12'], ['height', '12'], ['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2.5'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) svg.setAttribute(k, v)
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('d', 'm6 9 6 6 6-6')
  svg.appendChild(path)
  return svg
}

/** Re-renders the section from the current state — unless nothing changed. */
const kbPinsSectionRender = (section) => {
  // No rebuild under the user's fingers: a title edit or a drag in progress
  // (the last `emit` catches up at the end of the gesture).
  // Still refresh the dots: the status must follow a running chat even while the rows stay frozen.
  if (kbPinsEditing !== null || kbPinsDragActive() === true) { kbPinsStatusApply(section); return }
  const replie = kbPinsReplie()
  const groups = kbPinsModel()
  const total = kbPinsState.workspaces.length + kbPinsState.sessions.length
  const sig = JSON.stringify([replie, kbe('Pinned'), groups])
  // A stable hook for the phone look (kybernos-mobile hides an empty Pinned block below 600 px): CSS must not read the signature's format.
  if (total === 0) section.setAttribute('data-kbpin-empty', ''); else section.removeAttribute('data-kbpin-empty')
  if (section.getAttribute('data-kbpin-sig') === sig) { kbPinsStatusApply(section); return }
  section.setAttribute('data-kbpin-sig', sig)
  section.replaceChildren()
  const head = document.createElement('button')
  head.type = 'button'
  head.className = 'kbpin_header'
  head.setAttribute('aria-expanded', String(replie !== true))
  head.setAttribute('aria-label', replie === true ? kbe('Expand Pinned') : kbe('Collapse Pinned'))
  head.addEventListener('click', () => { kbPinsSetReplie(!kbPinsReplie()); kbPinsSectionRender(section) })
  const chevron = document.createElement('span')
  chevron.className = 'kbpin_chevron'
  chevron.setAttribute('data-kbpin-replie', String(replie === true))
  chevron.appendChild(kbPinsChevron())
  const label = document.createElement('span')
  label.className = 'kbpin_label'
  label.textContent = kbe('Pinned')
  head.appendChild(chevron)
  head.appendChild(label)
  section.appendChild(head)
  if (replie === true) return
  const rows = document.createElement('div')
  rows.className = 'kbpin_rows'
  rows.setAttribute('aria-label', kbe('Pinned'))
  for (const g of groups) {
    const grp = document.createElement('div')
    grp.className = 'kbpin_group'
    let hote = grp
    if (g.title !== null) {
      const fold = document.createElement('button')
      fold.type = 'button'
      fold.className = 'kbpin_folder'
      fold.textContent = g.title
      grp.appendChild(fold)
      hote = document.createElement('div')
      hote.className = 'kbpin_threads'
      grp.appendChild(hote)
    }
    for (const r of g.rows) {
      hote.appendChild(kbPinsRow('session', r.id, r.titre))
      // A refused rename says why, under its row (the old title is back): never only in the console.
      if (typeof r.notice === 'string' && r.notice !== '') {
        const note = document.createElement('div')
        note.className = 'kbpin_notice'
        note.setAttribute('role', 'alert')
        note.textContent = r.notice
        hote.appendChild(note)
      }
    }
    rows.appendChild(grp)
  }
  if (total === 0) {
    const vide = document.createElement('div')
    vide.className = 'kbpin_empty'
    vide.textContent = kbe('No pins yet — pin a chat from its “…” menu.')
    rows.appendChild(vide)
  }
  section.appendChild(rows)
  kbPinsStatusApply(section)
}

/* Workspaces collapse, persisted. */
const KB_WS_COLLAPSE_KEY = 'dsh.kyber.sidebar.workspaces.collapsed.v1'
let kbWsColCache = null
const kbWsCollapsedRead = () => { if (kbWsColCache === null) { try { kbWsColCache = window.localStorage.getItem(KB_WS_COLLAPSE_KEY) === '1' } catch (e) { kbWsColCache = false } } return kbWsColCache }
let kbWsCollapseWired = null
let kbWsCollapseOutTimer = null
const kbWsCollapseClearOut = () => { if (kbWsCollapseOutTimer !== null) { clearTimeout(kbWsCollapseOutTimer); kbWsCollapseOutTimer = null } }
/* Re-applies the collapse on focus/blur of the header search; one wired header at a time (React recreates it). A blur waits
   before collapsing: a click on a workspace row fires focusout on mousedown, and hiding the list before mouseup swallowed it. */
const kbWsCollapseWire = (header) => {
  if (kbWsCollapseWired !== null && kbWsCollapseWired.header === header) return
  if (kbWsCollapseWired !== null) { try { kbWsCollapseWired.off() } catch (e) { /* gone */ } kbWsCollapseWired = null }
  if (header === null) return
  const onFocusIn = () => { kbWsCollapseClearOut(); kbWsCollapseApply() }
  const onFocusOut = () => {
    kbWsCollapseClearOut()
    kbWsCollapseOutTimer = setTimeout(() => { kbWsCollapseOutTimer = null; try { kbWsCollapseApply() } catch (e) { /* gone */ } }, 180)
  }
  header.addEventListener('focusin', onFocusIn)
  header.addEventListener('focusout', onFocusOut)
  kbWsCollapseWired = { header, off: () => { kbWsCollapseClearOut(); header.removeEventListener('focusin', onFocusIn); header.removeEventListener('focusout', onFocusOut) } }
}
/* Applies collapse; a focused header search keeps the list open. */
const kbWsCollapseApply = () => { try {
  const header = document.querySelector('[data-sidebar-workspace-header]')
  const ae = document.activeElement
  const searching = header !== null && header.contains(ae) === true && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')
  const collapsed = kbWsCollapsedRead() === true && searching !== true
  let areas = Array.from(document.querySelectorAll('[data-sidebar-list-area]'))
  if (areas.length === 0) areas = Array.from(document.querySelectorAll('[class*="_listArea"]')).filter((n) => /(^|\s)\S+_listArea(\s|$)/.test(n.className || '') === true)
  for (const el of areas) { if (collapsed === true) el.style.setProperty('display', 'none', 'important'); else el.style.removeProperty('display') }
  const btn = header !== null ? header.querySelector('[data-kb-ws-collapse]') : null
  if (btn !== null) {
    const expanded = collapsed === true ? 'false' : 'true'
    if (btn.getAttribute('aria-expanded') !== expanded) btn.setAttribute('aria-expanded', expanded)
  }
} catch (e) { /* untouched */ } }
/* Toggle in the native header; re-run each scan (React recreates it). */
const kbWsCollapseEnsure = () => { try {
  const header = document.querySelector('[data-sidebar-workspace-header]')
  if (header === null) { kbWsCollapseWire(null); return }
  kbWsCollapseWire(header)
  if (header.querySelector('[data-kb-ws-collapse]') !== null) { kbWsCollapseApply(); return }
  const col = kbWsCollapsedRead() === true
  const btn = document.createElement('button'); btn.type = 'button'
  btn.setAttribute('data-kb-ws-collapse', ''); btn.setAttribute('aria-label', 'Workspaces'); btn.setAttribute('aria-expanded', col === true ? 'false' : 'true')
  // Drawn over the folder icon: the pointer on the row turns the icon into the arrow, as on each workspace row (rules beside the icon's, piece 05).
  btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
  btn.addEventListener('click', (ev) => { try { ev.stopPropagation() } catch (e) {} kbWsColCache = kbWsCollapsedRead() !== true; try { window.localStorage.setItem(KB_WS_COLLAPSE_KEY, kbWsColCache === true ? '1' : '0') } catch (e) {} kbWsCollapseApply() })
  header.insertBefore(btn, header.firstChild); kbWsCollapseApply()
} catch (e) { /* no toggle this pass */ } }

/* Mounts Pinned before the Workspaces header (fallback: list head). Rescanned: React recreates nodes. */
const kbPinsScan = () => {
  if (typeof document === 'undefined' || document.body === null) return
  kbPinsWatchNative()
  kbPinsWatchStatus()
  kbWsCollapseEnsure()
  for (const el of Array.from(document.querySelectorAll('[class*="_listArea"]'))) {
    if (/(^|\s)[A-Za-z0-9_-]+_listArea(\s|$)/.test(el.className || '') !== true) continue
    if (el.getAttribute(KB_PINS_ATTR) === 'done') {
      // Served container: refresh (row titles arrive after mount). Section is before the header, outside the list area.
      const section = el.querySelector('.kbpin_section[data-kbpin-owner="kybernos-plugin"]') || document.querySelector('.kbpin_section[data-kbpin-owner="kybernos-plugin"]')
      if (section !== null) kbPinsSectionRender(section)
      continue
    }
    el.setAttribute(KB_PINS_ATTR, 'done')
    const section = document.createElement('div')
    section.className = 'kbpin_section'
    section.setAttribute('data-kbpin-owner', 'kybernos-plugin')
    const header = document.querySelector('[data-sidebar-workspace-header]')
    if (header !== null && header.parentNode !== null && header.parentNode !== undefined) header.parentNode.insertBefore(section, header)
    else el.insertBefore(section, el.firstChild)
    kbPinsWireDrop(section)
    kbPinsSectionRender(section)
    const fn = () => {
      // container recreated by React: this section is detached, we step away
      if (section.isConnected !== true) { kbPinsListeners.delete(fn); return }
      kbPinsSectionRender(section)
    }
    kbPinsListeners.add(fn)
  }
}

/** Subscription to the native workspaces store (the service may arrive after
 *  boot: we retry on every scan until `subscribe` exists). */
let kbPinsNativeWatched = false
const kbPinsWatchNative = () => {
  if (kbPinsNativeWatched === true) return
  const svc = kbPinsSvc()
  const list = (svc !== null && svc !== undefined && svc.workspaces !== undefined && svc.workspaces !== null) ? svc.workspaces.list : null
  if (list === null || list === undefined || typeof list.subscribe !== 'function') return
  try {
    // Pinned / archived: membership follows DSH, the section refreshes.
    list.subscribe(() => { kbPinsAdoptNative(); kbPinsEmit() })
    // Titles: a rename (here or elsewhere) changes `displayTitle` in this store.
    // It changes often (running sessions): we batch the refreshes.
    const sl = (svc.sessions !== undefined && svc.sessions !== null) ? svc.sessions.list : null
    if (sl !== null && sl !== undefined && typeof sl.subscribe === 'function') {
      let pendu = null
      sl.subscribe(() => { if (pendu !== null) return; pendu = setTimeout(() => { pendu = null; kbPinsEmit() }, 250) })
    }
    kbPinsNativeWatched = true
    kbPinsAdoptNative()
  } catch (e) { /* retried on the next scan */ }
}
// KB-BUSY-BEGIN
// Is a chat working? `window.__KB_BUSY__()` says true, false, or undefined when nobody knows (R22-24). What a bundle asks its host for (a deck, a scene, a capture, a meeting) only
// ever comes from a working chat: while none works, the pages that ask again and again ask five times less, and « kybernos:busy » on the window wakes them when one starts or ends.
// Ten seconds of grace after the end: what a chat wrote last still arrives at the quick pace.
const KB_BUSY_GRACE_MS = 10000
const kbBusyState = { value: undefined, timer: 0 }
const kbBusyAny = (map) => {
  if (map === null || map === undefined || typeof map !== 'object') return undefined
  const all = typeof map.values === 'function' ? Array.from(map.values()) : Object.values(map)
  return all.some((s) => s !== null && typeof s === 'object' && s.running === true)
}
const kbBusySay = (value) => {
  if (kbBusyState.value === value) return
  kbBusyState.value = value
  try { window.__KB_BUSY__ = () => kbBusyState.value; window.dispatchEvent(new Event('kybernos:busy')) } catch (e) { /* no window */ }
}
const kbBusyLook = (src) => {
  let now
  try { now = src === null ? undefined : kbBusyAny(src.getSnapshot()) } catch (e) { now = undefined }
  if (now === false && kbBusyState.value === true) {
    if (kbBusyState.timer === 0) kbBusyState.timer = setTimeout(() => { kbBusyState.timer = 0; kbBusySay(false) }, KB_BUSY_GRACE_MS)
    return
  }
  if (kbBusyState.timer !== 0) { clearTimeout(kbBusyState.timer); kbBusyState.timer = 0 }
  kbBusySay(now)
}
// KB-BUSY-END
/** The dots follow DSH's session status (a chat starts, stops, asks, finishes): one subscription, retried on each scan until the service is there. */
let kbPinsStatusWatched = false
let kbPinsStatusOff = null
const kbPinsWatchStatus = () => {
  if (kbPinsStatusWatched === true) return
  const src = kbPinsStatusSource()
  if (src === null) return
  try {
    const off = src.subscribe(() => { kbBusyLook(src); kbPinsEmit() })
    kbPinsStatusOff = typeof off === 'function' ? off : null
    kbPinsStatusWatched = true
    kbBusyLook(src)
  } catch (e) { /* retried on the next scan */ }
}
/** The injected status service arrives (or goes: `null`): the old subscription is dropped, the new one taken, and the dots are drawn again at once. */
const kbPinsStatusAdopt = (src) => {
  if (kbPinsStatusOff !== null) { try { kbPinsStatusOff() } catch (e) { /* already gone */ } kbPinsStatusOff = null }
  kbPinsStatusWatched = false
  kbPinsStatusInjected = kbPinsStatusUsable(src)
  if (kbPinsStatusInjected === null) kbBusyLook(null)
  kbPinsWatchStatus()
  kbPinsEmit()
}

/** A mutation made inside OUR section must not trigger a scan: the
 *  render mutated itself and rebuilt ~3 times per second. */
const kbPinsInside = (node) => {
  const el = (node !== null && node.nodeType === 1) ? node : (node !== null ? node.parentElement : null)
  return el !== null && typeof el.closest === 'function' && el.closest('.kbpin_section, .kbpin_menu') !== null
}

const kbPinsEnsureCss = () => {
  if (typeof document === 'undefined' || document.head === null) return
  if (document.querySelector('style[data-kybernos="kybernos-pins-css"]') !== null) return
  const style = document.createElement('style')
  style.dataset.kybernos = 'kybernos-pins-css'
  style.textContent = [
    '.kbpin_section{display:flex;flex-direction:column;min-width:0;margin-bottom:6px;padding-bottom:6px;border-bottom:0.5px solid var(--dsw-alias-border-l2)}',
    '.kbpin_header{box-sizing:border-box;display:flex;align-items:center;gap:4px;width:calc(100% - 18px);height:calc(var(--dsh-content-font-size,13px)*1.9);padding:0 8px;color:var(--dsw-alias-label-tertiary);background:0 0;border:none;border-radius:6px;cursor:pointer;text-align:left;font-size:calc(var(--dsh-content-font-size,13px)*.92);line-height:1.4;font-family:inherit}',
    '.kbpin_header:hover{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover)}',
    '.kbpin_chevron{display:flex;flex:0 0 auto;align-items:center;transition:transform .12s ease}',
    '.kbpin_chevron[data-kbpin-replie=true]{transform:rotate(-90deg)}',
    '.kbpin_label{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
    '.kbpin_rows{display:flex;flex-direction:column;margin-inline-end:18px}',
    '.kbpin_rows>*+*{margin-top:2px}',
    '.kbpin_group{display:flex;flex-direction:column}',
    '.kbpin_group+.kbpin_group{margin-top:4px}',
    '.kbpin_group>.kbpin_row+.kbpin_row{margin-top:2px}',
    '.kbpin_threads{display:flex;flex-direction:column}',
    '.kbpin_threads>*+*{margin-top:2px}',
    '.kbpin_folder{display:flex;width:100%;height:calc(var(--dsh-content-font-size,13px)*1.9);align-items:center;padding:0 8px;border:none;background:0 0;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);font-size:calc(var(--dsh-content-font-size,13px)*.95);text-align:start;border-radius:6px;cursor:default;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
    '.kbpin_row{position:relative;display:flex;align-items:center;min-width:0;border-radius:12px}',
    '.kbpin_row.kbpin_dragging{opacity:.4}',
    '.kbpin_row[data-kbpin-drop=before]::before,.kbpin_row[data-kbpin-drop=after]::after{content:"";position:absolute;left:8px;right:8px;height:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#6b8cff);pointer-events:none;z-index:1}',
    '.kbpin_row[data-kbpin-drop=before]::before{top:-2px}',
    '.kbpin_row[data-kbpin-drop=after]::after{bottom:-2px}',
    '.kbpin_section[data-kbpin-drop=empty]{outline:1px dashed var(--dsw-alias-state-business-primary,#6b8cff);outline-offset:-2px;border-radius:8px}',
    '.kbpin_row:hover{background:var(--dsw-alias-interactive-bg-hover)}',
    '.kbpin_state{position:absolute;inset-inline-start:8px;top:50%;width:14px;height:14px;margin-top:-7px;display:inline-flex;align-items:center;justify-content:center;pointer-events:none}',
    '.kbpin_open{flex:1 1 auto;min-width:0;display:block;box-sizing:border-box;height:calc(var(--dsh-content-font-size,13px)*2.2);padding:0 8px 0 28px;border:none;background:0 0;color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);font-size:var(--dsh-content-font-size,13px);line-height:calc(var(--dsh-content-font-size,13px)*2.2);text-align:start;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-radius:12px}',
    '@media (pointer:coarse){.kbpin_open{height:44px;line-height:44px}}',
    '.kbpin_row:hover .kbpin_open,.kbpin_row:focus-within .kbpin_open,.kbpin_row[data-kbpin-menu=true] .kbpin_open{padding-inline-end:84px}',
    '.kbpin_open:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#6b8cff));outline-offset:-2px}',
    '.kbpin_edit{flex:1 1 auto;min-width:0;box-sizing:border-box;height:calc(var(--dsh-content-font-size,13px)*2.1);margin:0 4px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:8px;background:0 0;color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);font-size:var(--dsh-content-font-size,13px);outline:none}',
    '.kbpin_actions{position:absolute;inset-inline-end:6px;display:none;align-items:center;gap:2px}',
    '.kbpin_row:hover .kbpin_actions,.kbpin_row:focus-within .kbpin_actions,.kbpin_row[data-kbpin-menu=true] .kbpin_actions{display:flex}',
    '.kbpin_act{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:none;border-radius:6px;background:0 0;color:var(--dsw-alias-label-tertiary);cursor:pointer}',
    '.kbpin_act:hover,.kbpin_act:focus-visible{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}',
    '.kbpin_menu{position:fixed;z-index:2147483000;min-width:200px;box-sizing:border-box;padding:4px;border-radius:16px;background:var(--dsw-alias-bg-layer-2,#2b2b2d);box-shadow:0 0 0 .5px rgba(255,255,255,.16),0 3px 8px rgba(0,0,0,.25),0 0 20px rgba(0,0,0,.2)}',
    '.kbpin_mi{display:flex;align-items:center;gap:6px;width:100%;height:34px;padding:6px 8px;border:none;border-radius:12px;background:0 0;color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);text-align:start;cursor:pointer}',
    '.kbpin_mi_ico{display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary)}',
    '.kbpin_mi:hover,.kbpin_mi:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}',
    '.kbpin_empty{padding:4px 12px;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12)}',
    '.kbpin_notice{padding:2px 12px 6px 40px;color:var(--dsw-alias-state-error-primary);font:var(--dsw-font-xxs-12);overflow-wrap:anywhere}',
    '[class*="collapsed"] .kbpin_notice{display:none}',
    // R-A5-02: in the 44 px icon rail the hint wrapped one word per line under the page icons.
    '[class*="collapsed"] .kbpin_empty{display:none}',
    // The same rail used to clip the rows (padding for a 280 px column in a 56 px one): only fragments of the session icons showed. A row is a 36 px tile now.
    '[class*="collapsed"] .kbpin_section{align-items:center}',
    '[class*="collapsed"] .kbpin_header{width:36px;padding:0;justify-content:center}',
    '[class*="collapsed"] .kbpin_label{display:none}',
    '[class*="collapsed"] .kbpin_rows{margin-inline-end:0;align-items:center}',
    '[class*="collapsed"] .kbpin_group{align-items:center}',
    '[class*="collapsed"] .kbpin_row{width:36px}',
    '[class*="collapsed"] .kbpin_open{display:flex;align-items:center;justify-content:center;width:36px;padding:0;font-size:0;line-height:0}',
    '[class*="collapsed"] .kbpin_open::before{content:attr(data-kbpin-initial);display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:8px;font-size:var(--dsh-content-font-size,13px);font-weight:600;line-height:1;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}',
    '[class*="collapsed"] .kbpin_open>*,[class*="collapsed"] .kbpin_actions{display:none!important}',
    '.kbpin_menuitem{display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;border:none;background:0 0;color:inherit;font:inherit;text-align:start;cursor:pointer;border-radius:6px}',
    '.kbpin_menuitem:hover{background:var(--dsw-alias-interactive-bg-hover)}',
  ].join('')
  document.head.appendChild(style)
}

/** Le chef d'orchestre : CSS, état, scan + observation, rafraîchi par les toggles. */
const kbPinsBoot = () => {
  if (typeof document === 'undefined') return
  kbPinsEnsureCss()
  kbPinsFetch()
  kbPinsScan()
  // Source of a drag coming from the native tree: the row carries `data-row-key="session:<id>"`.
  try {
    document.addEventListener('dragstart', (e) => {
      const t = e.target
      const row = (t !== null && t.nodeType === 1 && typeof t.closest === 'function') ? t.closest('[data-row-key^="session:"]') : null
      kbPinsNativeDrag = (row !== null && row.closest('.kbpin_section') === null) ? row.getAttribute('data-row-key').slice('session:'.length) : null
    }, true)
    document.addEventListener('dragend', () => {
      const actif = kbPinsDragActive()
      kbPinsNativeDrag = null
      kbPinsDragId = null
      if (actif === true) kbPinsEmit()
    }, true)
  } catch (e) { /* listeners best effort */ }
  // Une épingle posée ailleurs (autre onglet, autre session) doit rejoindre la
  // section au retour sur cet onglet : re-fetch léger au focus.
  try {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kbPinsFetch() })
  } catch (e) { /* listener best effort */ }
  let pendu = null
  const relance = () => {
    if (pendu !== null) return
    pendu = setTimeout(() => { pendu = null; kbPinsScan() }, 300)
  }
  const obs = new MutationObserver((records) => {
    if (records.every((m) => kbPinsInside(m.target) === true)) return
    relance()
  })
  obs.observe(document.body, { childList: true, subtree: true })
}

return {
  // `remote` seul : les sièges `remote.*` restent accessibles via ctx.remote
  // quand le service existe, mais ne bloquent plus le boot quand il est absent
  // (constaté 26/09 : `remote.agentTeams` manquant => `1 entry did not activate`).
  // Tous les accès sont déjà gardés (repli `absent`), comme kybernos-theme.
  // (29/09) 'remote.pluginInventory' déclaré finement : le garde du ctx
  // refuse ctx.remote.pluginInventory sans cette entrée (même déclaration que
  // le client officiel dsh-client-ui-settings-plugin-inventory) — la page
  // Plugins tombait en « Lecture de l'inventaire impossible ».
  // (30/09) 'uiWorkspace' déclaré : le plugin le lisait UNE fois au boot
  // (`ctx.get('uiWorkspace')`) alors que dsh-client-ui-workspace le fournit
  // plus tard dans le boot — const valait `undefined` pour toujours et
  // `startSession`/`openSession` ne faisaient RIEN, silencieusement (clic
  // « Nouvelle automation » sans effet). Déclaré, le runtime attend le
  // service avant d'activer l'entrée.
  inject: [kbTimerKey, 'slots', 'remote', 'remote.pluginInventory', 'remote.pluginManager', 'sessions', 'workspaces', 'uiWorkspace'],
  apply(ctx) {
    kbCtx = ctx
    // Shim `settingsScope` (posé le 28/09) : dsh-relay declare ce service dans
    try {
      if (typeof ctx.provide === 'function' && ctx.get('settingsScope') === undefined) {
        const kbSettingsScopeShim = function () {
          const scoped = function () { return { status: 'loading', value: null, writable: false } }
          scoped.set = function () { throw new Error('[kybers] settingsScope shim: writing is not supported on this host') }
          return scoped
        }
        ctx.provide('settingsScope', kbSettingsScopeShim)
      }
    } catch (e) { /* jamais bloquant */ }
    const slots = ctx.get('slots')
    const timerSvc = ctx.get(kbTimerKey)
    if (slots === undefined) {
      console.error('[kybers] slots service unavailable: no interface')
      return
    }
    const sidebarRight = ctx.get('sidebarRight')
    const sidebarTabs = ctx.get('sidebarRightTabs')
    const sessionsSvc = ctx.get('sessions')
    const layoutSvc = ctx.get('layout')
    const uiWorkspaceSvc = ctx.get('uiWorkspace')
    // ── Démarrage d'une session neuve par le shell (rc.2)
    // `startSession()` SANS argument peut ne rien faire : aucune session
    /** The workspace the host makes for the runs of the automations (automation-workspace.mjs), or the door for the missions given to Kaby: a chat the person starts never lands there by itself. */
    const kbIsRunsWorkspace = (ws) => ws !== null && typeof ws === 'object' && Object.values(ws).some((v) => typeof v === 'string' && /[\\/]kybernos[\\/](?:automations|door)(?:[\\/]|$)/.test(v))
    const kbCurrentWorkspaceId = () => {
      try {
        if (uiWorkspaceSvc === null || uiWorkspaceSvc === undefined) return null
        const wlist = (uiWorkspaceSvc.workspaces !== undefined && uiWorkspaceSvc.workspaces !== null && uiWorkspaceSvc.workspaces.list !== undefined) ? uiWorkspaceSvc.workspaces.list.getSnapshot() : null
        const items = (wlist !== null && wlist !== undefined && Array.isArray(wlist.items) === true) ? wlist.items : []
        const curSid = kbCurrentSessionId()
        if (curSid === null) return null
        const holder = items.find((it) => it !== null && typeof it === 'object' && typeof it.workspaceId === 'string' && it.workspaceId !== '' && Array.isArray(it.sessionIds) === true && it.sessionIds.indexOf(curSid) >= 0)
        return (holder !== undefined && holder !== null && typeof holder.workspaceId === 'string' && kbIsRunsWorkspace(holder) !== true) ? holder.workspaceId : null
      } catch (e) { return null }
    }
    const kbShellStartSession = () => {
      if (uiWorkspaceSvc === null || uiWorkspaceSvc === undefined || typeof uiWorkspaceSvc.startSession !== 'function') return false
      let cible = null
      try {
        const wlist = (uiWorkspaceSvc.workspaces !== undefined && uiWorkspaceSvc.workspaces !== null && uiWorkspaceSvc.workspaces.list !== undefined) ? uiWorkspaceSvc.workspaces.list.getSnapshot() : null
        const slist = (uiWorkspaceSvc.sessions !== undefined && uiWorkspaceSvc.sessions !== null && uiWorkspaceSvc.sessions.list !== undefined) ? uiWorkspaceSvc.sessions.list.getSnapshot() : null
        const items = (wlist !== null && wlist !== undefined && Array.isArray(wlist.items) === true) ? wlist.items : []
        const byId = (slist !== null && slist !== undefined && slist.byId !== null && slist.byId !== undefined && typeof slist.byId === 'object') ? slist.byId : {}
        let top = null
        let topT = -Infinity
        for (const it of items) {
          if (it === null || typeof it !== 'object' || typeof it.workspaceId !== 'string' || it.workspaceId.length === 0) continue
          if (kbIsRunsWorkspace(it) === true && items.length > 1) continue
          let latest = -Infinity
          const sids = Array.isArray(it.sessionIds) === true ? it.sessionIds : []
          for (const sid of sids) {
            const s = byId[sid]
            if (s !== null && s !== undefined && typeof s.updatedAt === 'number' && s.updatedAt > latest) latest = s.updatedAt
          }
          if (latest === -Infinity && typeof it.createdAt === 'string') {
            const t = Date.parse(it.createdAt)
            if (Number.isNaN(t) === false) latest = t
          }
          if (top === null || latest > topT) { top = it.workspaceId; topT = latest }
        }
        // The session on screen wins (same folder); « most recent » stays the fallback when none is open.
        cible = kbCurrentWorkspaceId()
        if (cible === null) cible = top
      } catch (e) { cible = null }
      if (typeof cible === 'string' && cible.length > 0) {
        try { uiWorkspaceSvc.startSession(cible); return true } catch (e) { /* on tente l'appel nu */ }
      }
      try { uiWorkspaceSvc.startSession(); return true } catch (e) { return false }
    }
    // At its start the engine opens an empty chat in the folder used last, and an automation that has just run makes that the runs' own folder: the empty chat moves, once, to the
    // person's last folder (R23-34). Never a chat that holds something, never after the start: a folder the person picks stays picked.
    ctx.effect(() => {
      let left = 480
      const look = () => {
        left -= 1
        try {
          const lists = uiWorkspaceSvc
          const items = lists?.workspaces?.list?.getSnapshot()?.items
          // Only the chat the engine has really opened: before that, kbCurrentSessionId() falls back to the latest known one, which would end the wait too early.
          const sid = lists?.mainReference?.sessionId ?? lists?.selection?.getSnapshot?.()?.sessionId
          if (Array.isArray(items) && typeof sid === 'string' && sid !== '') {
            const at = items.find((it) => Array.isArray(it?.sessionIds) && it.sessionIds.includes(sid))
            if (at !== undefined) {
              if (kbIsRunsWorkspace(at) !== true || items.every(kbIsRunsWorkspace)) { stop(); return }
              const box = document.querySelector('[data-phase="hero"] [contenteditable="true"]')
              if (box !== null) { stop(); if (box.textContent.trim() === '') kbShellStartSession(); return }
            }
          }
        } catch (e) { /* the engine's own choice stays */ }
        if (left <= 0) stop()
      }
      const timer = setInterval(look, 250)
      const stop = () => clearInterval(timer)
      return stop
    }, 'kybers: the first empty chat is not in the folder of the automations')
    // Attend que le composer d'une session tout juste ouverte soit monté avant
    // d'y déposer le texte (kbPrefillDraft vise le store de conversation : il
    // n'existe pas avant que le shell ait monté la session).
    const kbAttendPuisPrefill = (texte, sid) => {
      let i = 0
      const tick = () => {
        let pret = false
        try { pret = document.querySelector('[contenteditable="true"]') !== null } catch (e) { pret = false }
        if (pret === true || i >= 40) {
          try { kbPrefillDraft(texte, 0, sid) } catch (e) { /* best effort */ }
          return
        }
        i += 1
        setTimeout(tick, 200)
      }
      tick()
    }
    // Crée une session VIERGE par la voie la plus directe : d'abord le
    // contrôleur de sessions du shell (le même que `openWorkspace`), sinon la
    // voie hôte « start-chat » (même sessionController que « Lancer
    // maintenant »). Rend l'id de session ou null si les deux voies refusent.
    const kbCreerSessionVierge = async () => {
      // Same rule as kbShellStartSession: the folder on screen, sent to BOTH ways (the host's
      // start-chat now honours it too — bêta a1e9eec2, 28/10).
      const wsId = kbCurrentWorkspaceId()
      try {
        if (sessionsSvc !== null && sessionsSvc !== undefined && typeof sessionsSvc.create === 'function') {
          const r2 = await sessionsSvc.create(wsId === null ? {} : { workspaceId: wsId })
          const v2 = (r2 !== null && typeof r2 === 'object' && r2.ok === true && r2.value !== null && r2.value !== undefined) ? r2.value : r2
          if (v2 !== null && typeof v2 === 'object' && typeof v2.sessionId === 'string' && v2.sessionId.length > 0) return v2.sessionId
        }
      } catch (e) { /* voie shell refusée : on tente l'hôte */ }
      try {
        const r3 = await host.call('kybers/tasks', { action: 'start-chat', workspaceId: wsId })
        if (r3 !== null && r3 !== undefined && r3.ok === true && typeof r3.sessionId === 'string' && r3.sessionId.length > 0) return r3.sessionId
      } catch (e) { /* voie hôte absente */ }
      return null
    }
    // Barre « Ongoing Goal » : la surcharge CSS remplace la moitié « barre » de
    // la retouche moteur goal-affichage (plus besoin de re-patcher à chaque DSH).
    try { kbGoalBarCss() } catch (e) { /* cosmétique : jamais bloquant */ }
    // Carte « Continuing goal » — migration plugin de la retouche moteur
    // goal-affichage (04/10) : même garde, jamais bloquant.
    try { kbGoalCard() } catch (e) { /* cosmétique : jamais bloquant */ }
    // Épingles de la sidebar — migration plugin de la retouche moteur
    // workspace-pins (04/10) : section DOM en tête du navigateur + entrée
    // « Épingler » par le slot natif du menu de conversation. Jamais bloquant.
    try {
      kbPinsCtx = ctx
      kbPinsUiWorkspace = (uiWorkspaceSvc === undefined) ? null : uiWorkspaceSvc
      kbPinsBoot()
    } catch (e) { /* cosmétique : jamais bloquant */ }
    // The chats' running / waiting / done status (the Pinned dots, the folder dots, the board): a service of its own since engine 0.2.2-rc.2, so it
    // is injected by a sub-plugin that starts when the service is there. An engine without it never starts the sub-plugin, and this bundle is never held back (it stays out of the module's `inject`).
    try {
      if (typeof ctx.inject === 'function') {
        ctx.inject(['uiSession', 'uiSession.sessionStatus'], (scope) => {
          try {
            scope.effect(() => {
              const ui = scope.uiSession
              kbPinsStatusAdopt(ui !== undefined && ui !== null ? ui.sessionStatus : null)
              return () => { kbPinsStatusAdopt(null) }
            }, 'kybers: the chats\' status feeds the Pinned dots, the folder dots and the board')
          } catch (e) { /* cosmetic: the dots stay off */ }
        })
      }
    } catch (e) { /* cosmetic: never blocks */ }
    try {
      // L'entrée de menu : slot NATIF `sidebar.workspaces.session.menu.item`
      const KbPinsMenuPin = (props) => {
        const sid = (props !== null && props !== undefined && typeof props.sessionId === 'string') ? props.sessionId : null
        if (sid === null) return null
        // DSH 0.1.7+ already has its "Pin session" entry: ours would be a duplicate (measured
        // 04/10 — two entries in the "…" menu). Fallback only without native pinning.
        if (kbPinsSnapshots().pinned !== null) return null
        const epingle = kbPinsState.sessions.includes(sid)
        const fermer = () => {
          const useMenuOpenState = props !== null && props !== undefined ? props.useMenuOpenState : null
          try { if (typeof useMenuOpenState === 'function') useMenuOpenState(false) } catch (e) { /* best effort */ }
        }
        return h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'kbpin_menuitem',
          'data-kb-pin-entry': 'session',
          onClick: () => { kbPinsToggle('session', sid, epingle !== true); fermer() },
        }, h('span', { 'aria-hidden': 'true' }, epingle === true ? '★' : '☆'), kbe(epingle === true ? 'Unpin' : 'Pin'))
      }
      ctx.effect(() => slots.inject('sidebar.workspaces.session.menu.item', () => slots.register(
        { name: 'sidebar.workspaces.session.menu.item', id: 'kybernos-pin', order: 50 }, KbPinsMenuPin)), 'kybers: session menu pin entry')
    } catch (e) { /* slot absent : la section reste, seule l'entrée de menu manque */ }
    // Puts `text` in a composer through `shell.actions.setDraft`, which REPLACES the draft. A Session that DSH handed back as « blank » (`reused`) may hold the person's
    // unsent text: DSH 0.2.1-rc.3 reuses the first blank again, where rc.2 made a new Session every time. Ours then goes AFTER theirs, as DSH's own new-task request does
    // (`whenDraftExists: 'append'`), never over it. A draft that already is our text is set again as it was (a second click changes nothing).
    // A text of ours that is still in the composer, untouched, is replaced by the next one: two requests clicked one after the other are never sent as one message.
    const kbDraftOurs = new Set()
    const kbDraftPut = (shell, text, reused) => {
      kbDraftOurs.add(String(text).trim())
      if (reused === true) {
        let current = ''
        try { const d = shell.draftSnapshot; current = (d !== null && d !== undefined && typeof d.text === 'string') ? d.text : '' } catch (e) { current = '' }
        if (current.trim() !== '' && !kbDraftOurs.has(current.trim())) {
          // DSH's append is rc.3's; rc.2 has the request too but answers « preserved » (it keeps the draft and adds nothing) and rc.3 answers « blocked » while a message is going out.
          let answer = ''
          if (typeof shell.requestDraftInitialization === 'function') { try { answer = shell.requestDraftInitialization({ prompt: text, whenDraftExists: 'append' }) } catch (e) { answer = '' } }
          if (answer === 'applied' || answer === 'blocked') return
          shell.actions.setDraft(current + '\n\n' + text)
          return
        }
      }
      shell.actions.setDraft(text)
    }
    // Préremplit le composer du chat courant via l'API officielle
    // `conversation.input.shell(id).actions.setDraft(text)` ; repli DOM si absente.
    // `reused`: the Session is a blank chat DSH handed back instead of making a new one (see kbDraftPut); the person's draft is not overwritten.
    const kbPrefillDraft = (text, attempt, sidArg, reused) => {
      const n = typeof attempt === 'number' ? attempt : 0
      let sid = (typeof sidArg === 'string' && sidArg.length > 0) ? sidArg : null
      if (sid === null) {
        try {
          const snap = sessionsSvc !== undefined && sessionsSvc !== null ? sessionsSvc.list.getSnapshot() : null
          sid = snap !== null && snap !== undefined ? snap.current : null
        } catch (e) { sid = null }
      }
      const conv = ctx.get('conversation')
      if (typeof sid === 'string' && sid.length > 0 && conv !== null && conv !== undefined && conv.input !== null && conv.input !== undefined && typeof conv.input.shell === 'function') {
        try {
          const shell = conv.input.shell(sid)
          if (shell !== null && shell !== undefined && shell.actions !== null && shell.actions !== undefined && typeof shell.actions.setDraft === 'function') {
            kbDraftPut(shell, text, reused)
            return true
          }
        } catch (e) { /* on tente le repli DOM */ }
      }
      // Deuxieme voie : le service de conversation porte par la session elle-meme
      // (c'est ainsi que le dock de la file d'attente native le resout). Le
      // service racine n'est pas toujours injecte dans ce contexte.
      if (typeof sid === 'string' && sid.length > 0 && sessionsSvc !== undefined && sessionsSvc !== null && typeof sessionsSvc.scope === 'function') {
        try {
          const scope = sessionsSvc.scope(sid)
          const conv2 = (scope !== null && scope !== undefined && typeof scope.get === 'function') ? scope.get('conversation') : undefined
          if (conv2 !== null && conv2 !== undefined && conv2.input !== null && conv2.input !== undefined && typeof conv2.input.shell === 'function') {
            const shell2 = conv2.input.shell(sid)
            if (shell2 !== null && shell2 !== undefined && shell2.actions !== null && shell2.actions !== undefined && typeof shell2.actions.setDraft === 'function') {
              kbDraftPut(shell2, text, reused)
              return true
            }
          }
        } catch (e) { /* on tente le repli DOM */ }
      }
      const dom = document.querySelector('[contenteditable="true"]')
      if (dom !== null && dom !== undefined) {
        try {
          dom.focus()
          const ok = typeof document.execCommand === 'function' && document.execCommand('insertText', false, text)
          if (ok !== true) dom.textContent = text
          return true
        } catch (e) { /* repli impossible */ }
      }
      if (n < 20) { try { timerSvc.timeout(() => kbPrefillDraft(text, n + 1, sid, reused), 250) } catch (e) { /* timer */ } }
      return false
    }
    const kbStartChatText = (text) => {
      // La session neuve n'existe pas encore au moment du clic : viser
      // explicitement son id, sinon le texte partait dans le chat précédent.
      let before = []
      try {
        const snap = (sessionsSvc !== null && sessionsSvc !== undefined && sessionsSvc.list !== undefined) ? sessionsSvc.list.getSnapshot() : null
        before = (snap !== null && snap !== undefined && Array.isArray(snap.ids) === true) ? snap.ids.slice() : []
      } catch (e) { before = [] }
      try {
        if (kbShellStartSession() !== true) throw new Error('shell start unavailable')
      } catch (e) { /* session indisponible */ }
      kbAwaitNewSession(before, (sid, isNew) => {
        kbPrefillDraft(text, 0, sid, isNew === false)
        // Session vierge RÉUTILISÉE (isNew === false) : le shell n'a rien
        // révélé — révéler la conversation ici aussi, sinon le texte part
        // dans un chat jamais affiché (constaté : la page restait à l'écran).
        if (isNew === false) {
          try { set({ view: null }) } catch (e) { /* store indisponible */ }
          try { if (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined && typeof uiWorkspaceSvc.openSession === 'function') uiWorkspaceSvc.openSession(sid) } catch (e) { /* best effort */ }
        }
      }, () => {
        // Session non observée côté shell : on revient sur le chat, puis on
        // CRÉE la session par la voie directe (contrôleur sessions, sinon
        // hôte), on la révèle et on préremplit — déterministe quand
        // `startSession` du shell reste muet (constaté en GUI rc.2).
        try { set({ view: null }) } catch (e) { /* store indisponible */ }
        kbCreerSessionVierge().then((sid2) => {
          if (sid2 !== null) {
            try { if (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined && typeof uiWorkspaceSvc.openSession === 'function') uiWorkspaceSvc.openSession(sid2) } catch (e) { /* session déjà révélée */ }
            kbAttendPuisPrefill(text, sid2)
          } else {
            // Aucune voie de création : dernier repli sur la conversation
            // courante, plutôt que de perdre le texte.
            kbPrefillDraft(text, 0)
            try {
              const sid = kbCurrentSessionId()
              if (typeof sid === 'string' && sid.length > 0 && uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined && typeof uiWorkspaceSvc.openSession === 'function') uiWorkspaceSvc.openSession(sid)
            } catch (e) { /* best effort */ }
          }
        })
      })
    }
    // Exposé pour le bouton « Envoyer un retour » (barre d'outils de la
    // sidebar, autre composant, autre portée).
    kbOpenFeedbackChat = kbStartChatText
    // A page that wants Kaby to do something for the person (the Tables page: « Modify view ») opens a chat with the first message written, never sent: the
    // person reads it and sends it. One door, the same one the feedback button uses; a page checks that it is a function before calling it.
    try { if (typeof window !== 'undefined') window.__KB_ASK__ = kbStartChatText } catch (e) { /* outside a browser */ }
    // The composer of one chat, whichever service holds it; null while it is not on screen.
    const shellOf = (sid) => {
      const of = (conv) => ((conv !== null && conv !== undefined && conv.input !== null && conv.input !== undefined && typeof conv.input.shell === 'function') ? conv.input.shell(sid) : null)
      try {
        let shell = of(ctx.get('conversation'))
        if ((shell === null || shell === undefined) && sessionsSvc !== undefined && sessionsSvc !== null && typeof sessionsSvc.scope === 'function') {
          const scope = sessionsSvc.scope(sid)
          shell = of((scope !== null && scope !== undefined && typeof scope.get === 'function') ? scope.get('conversation') : null)
        }
        return shell !== null && shell !== undefined && shell.actions !== null && shell.actions !== undefined && typeof shell.actions.setDraft === 'function' && typeof shell.actions.submit === 'function' ? shell : null
      } catch (e) { return null }
    }
    // A text put in the composer of a chat that is already on screen (the chat of a ticket, HelpDesk): never sent, and after what the person was writing. True once it is there.
    const kbDraftIn = (sid, text) => {
      const shell = typeof sid === 'string' && sid !== '' && typeof text === 'string' ? shellOf(sid) : null
      if (shell === null) return false
      try { kbDraftPut(shell, text, true); return true } catch (e) { return false }
    }
    try { if (typeof window !== 'undefined') window.__KB_DRAFT__ = kbDraftIn } catch (e) { /* outside a browser */ }
    // The first task of the first run: the person's tap on it is the consent, so it is typed in a NEW chat and sent. `done(sid)` once it has gone,
    // `done(null)` when it could only be left as a draft (no composer to send from, or the person already had a draft there).
    const kbSendInNewChat = (text, done) => {
      const end = (sid) => { try { if (typeof done === 'function') done(sid) } catch (e) { /* the caller is gone */ } }
      const open = (sid) => {
        try { set({ view: null }) } catch (e) { /* store unavailable */ }
        try { if (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined && typeof uiWorkspaceSvc.openSession === 'function') uiWorkspaceSvc.openSession(sid) } catch (e) { /* already shown */ }
      }
      const send = (sid, reused, attempt) => {
        const shell = shellOf(sid)
        if (shell === null) {
          if (attempt < 40) { timerSvc.timeout(() => send(sid, reused, attempt + 1), 250); return }
          kbPrefillDraft(text, 0, sid, reused); end(null); return
        }
        let before = ''
        try { before = String((shell.draftSnapshot || {}).text || '') } catch (e) { before = '' }
        if (reused === true && before.trim() !== '' && before.trim() !== text.trim()) { kbDraftPut(shell, text, true); end(null); return }
        shell.actions.setDraft(text)
        timerSvc.timeout(() => { try { shell.actions.submit(); end(sid) } catch (e) { end(null) } }, 250)
      }
      let ids = []
      try { const snap = sessionsSvc.list.getSnapshot(); ids = Array.isArray(snap.ids) ? snap.ids.slice() : [] } catch (e) { ids = [] }
      try { kbShellStartSession() } catch (e) { /* the wait below creates one */ }
      kbAwaitNewSession(ids, (sid, isNew) => { if (isNew === false) open(sid); send(sid, isNew === false, 0) }, () => {
        try { set({ view: null }) } catch (e) { /* store unavailable */ }
        kbCreerSessionVierge().then((sid) => { if (sid === null) { kbPrefillDraft(text, 0); end(null); return } open(sid); send(sid, false, 0) })
      })
    }
    try { if (typeof window !== 'undefined') window.__KB_SEND__ = kbSendInNewChat } catch (e) { /* outside a browser */ }
    // A new chat with nothing in it, shown to the person: where a live conversation starts when no chat is open (kybernos-call `talk`). Gives its id, or null.
    const kbNewChat = async () => {
      const sid = await kbCreerSessionVierge()
      if (sid === null) return null
      try { set({ view: null }) } catch (e) { /* store unavailable */ }
      try { uiWorkspaceSvc.openSession(sid) } catch (e) { /* already shown */ }
      return sid
    }
    try { if (typeof window !== 'undefined') window.__KB_NEW_CHAT__ = kbNewChat } catch (e) { /* outside a browser */ }
    // « Let the agent help me create a preset » (Settings › Agent presets) opens a Creator-mode chat and nothing else: DSH
    try {
      const svc = uiWorkspaceSvc
      if (svc !== null && svc !== undefined && typeof svc.startSession === 'function') {
        const original = svc.startSession
        const wrapped = function (workspaceId, options) {
          let next = options
          try {
            if (options !== null && options !== undefined && typeof options === 'object' && options.agentPreset === 'cordis' && options.clearPreviousDraft === false && options.prompt === undefined) {
              next = Object.assign({}, options, { prompt: kbt('kbui.preset.creator.draft') })
            }
          } catch (e) { next = options }
          return original.call(this, workspaceId, next)
        }
        ctx.effect(() => {
          Object.defineProperty(svc, 'startSession', { value: wrapped, configurable: true, writable: true })
          return () => { try { Object.defineProperty(svc, 'startSession', { value: original, configurable: true, writable: true }) } catch (e) { /* frozen: nothing to give back */ } }
        }, 'kybers: creator preset draft')
      }
    } catch (e) { /* the service cannot be wrapped: the blank Creator chat stays */ }
    // Pont inter-bundles : un autre bundle client (ex. kybernos-composio, bouton
    // « Connecteur personnalisé » de l'onglet Connections) ouvre un chat neuf
    // prérempli sans dépendre de ce module. Même chemin que « Envoyer un
    // retour » : la skill visée mène l'entretien, rien ne part sans envoi.
    try {
      window.addEventListener('kb-open-chat-text', (ev) => {
        const t = (ev !== null && ev !== undefined && ev.detail !== null && ev.detail !== undefined && typeof ev.detail.text === 'string') ? ev.detail.text : ''
        if (t.length > 0) kbStartChatText(t)
      })
    } catch (e) { /* pas de window (hors navigateur) */ }
    // Cross-bundle bridge (continued): a chat card (kybernos-composio,
    // actionUrl "kb:<tab>") opens the requested page: Skills, Documents, otherwise
    // Connectors (the tab name from before the split: composio, connecteurs…).
    try {
      window.addEventListener('kb-open-resources', (ev) => {
        const d = (ev !== null && ev !== undefined) ? ev.detail : null
        const tab = (d !== null && d !== undefined && typeof d.tab === 'string' && d.tab.length > 0) ? d.tab : 'composio'
        const view = /^(skills?|comp[eé]tences)$/i.test(tab) ? 'skills' : (/^(docs?|documents?)$/i.test(tab) ? 'documents' : 'connectors')
        try { kbLeaveSettings() } catch (e2) { /* not ready: the page opens behind Settings, as before */ }
        try { set({ view }) } catch (e2) { /* store unavailable */ }
        try { if (layoutSvc !== undefined && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function') layoutSvc.selectPanel('kybers') } catch (e2) { /* panneau indisponible */ }
      })
    } catch (e) { /* pas de window (hors navigateur) */ }
    // Pont inter-bundles (fin) : une carte « Accepter » (actionUrl
    // « kb:accept:<texte> », detail.direct) envoie le texte DANS la
    // conversation courante par le vrai pipeline d'entrée — le clic vaut
    // consentement. Sans voie directe, repli : brouillon pré-rempli.
    try {
      window.addEventListener('kb-accept-text', (ev) => {
        const d = (ev !== null && ev !== undefined) ? ev.detail : null
        const t = (d !== null && d !== undefined && typeof d.text === 'string') ? d.text : ''
        if (t.length === 0 || t.length > 500) return
        const direct = (d !== null && d !== undefined && d.direct === true)
        try { kbPrefillDraft(t, 0) } catch (e2) { return }
        if (direct !== true) return
        try {
          let sid = null
          try {
            const snap = sessionsSvc !== undefined && sessionsSvc !== null ? sessionsSvc.list.getSnapshot() : null
            sid = snap !== null && snap !== undefined ? snap.current : null
          } catch (e2) { sid = null }
          if (typeof sid !== 'string' || sid.length === 0) return
          const coquille = (conv) => ((conv !== null && conv !== undefined && conv.input !== null && conv.input !== undefined && typeof conv.input.shell === 'function') ? conv.input.shell(sid) : null)
          let s = coquille(ctx.get('conversation'))
          if ((s === null || s === undefined) && sessionsSvc !== undefined && sessionsSvc !== null && typeof sessionsSvc.scope === 'function') {
            const scope = sessionsSvc.scope(sid)
            s = coquille((scope !== null && scope !== undefined && typeof scope.get === 'function') ? scope.get('conversation') : null)
          }
          if (s !== null && s !== undefined && s.actions !== null && s.actions !== undefined && typeof s.actions.submit === 'function') s.actions.submit()
        } catch (e2) { /* repli : le brouillon reste pré-rempli, l'utilisateur envoie */ }
      })
    } catch (e) { /* pas de window (hors navigateur) */ }
    const kbStartTeamChat = () => {
      const text = '/skill-ai-team-creator Help me create an AI Agent Team. First ask me what the team should do.'
      kbStartChatText(text)
    }
    ctx.effect(() => styles.insert(CSS), 'kybers: sidebar styles')
    // The Kybernos accent: ONE place for the brand orange (audit A1-01). The switches, kicker lines, active tabs, accent buttons and step discs of the
    // Suite, Workers, the core and the Composio filter pill read `--kybernos-accent` / `--kybernos-on-accent`, never the literal.
    //  - default: #ff7a1a with the dark ink #0f1115 (7.2:1). On the light schemes the orange is mixed 14 % toward black, because #ff7a1a is 2.6:1 on
    //    white and a switch or a tab underline must be 3:1 (the mix is 3.5:1; the ink on it 5.4:1);
    //  - a theme that sets its own brand colour (Neutral violet, Ember, a custom accent) says so on <html data-kbth-brand="light dark"> (the schemes
    //    that have one, written by kybernos-theme): the accent then IS the brand token and the on-accent text is DSH's label pair of it. In the dark scheme the
    //    brand token is only lifted to 3:1 on layer 1, so the accent is it mixed 10 % toward white (the ink on it 4.9:1 instead of 4.15:1 for Neutral violet).
    const KB_ACCENT_CSS = `
body{--kybernos-accent:#ff7a1a;--kybernos-on-accent:#0f1115}
body:not([data-ds-dark-theme]){--kybernos-accent:color-mix(in srgb,#ff7a1a 86%,#000)}
html[data-kbth-brand~="light"] body:not([data-ds-dark-theme]){--kybernos-accent:var(--dsw-alias-brand-primary);--kybernos-on-accent:var(--dsw-alias-label-primary-foreground)}
html[data-kbth-brand~="dark"] body[data-ds-dark-theme]{--kybernos-accent:color-mix(in srgb,var(--dsw-alias-brand-primary) 90%,#fff);--kybernos-on-accent:var(--dsw-alias-label-primary-foreground)}
`
    // The same two colours for a page that draws the app under another look (the Theme page's preview), where this page's own token would be the wrong one.
    try { window.__KB_ACCENT__ = Object.freeze({ accent: '#ff7a1a', onAccent: '#0f1115' }) } catch (e) { /* outside a browser */ }
    ctx.effect(() => styles.insert(KB_ACCENT_CSS), 'kybernos: accent token')
    // The Agent Team sheet of mockup v9, its own rules (taken from the mockup's stylesheet, scoped under .kb9m): the sheet, its menu and its pages.
    // Its rules live in agent-team-sheet.css, served by the host (client.js stays under the repository's 4 MB cap); fetched once at start, before anyone opens the sheet.
    const KB9M_CSS_ROUTE = '/kybernos-technique/agent-team-sheet.css'
    ctx.effect(() => {
      let off = null
      let gone = false
      fetch(KB9M_CSS_ROUTE, { credentials: 'same-origin' })
        .then((r) => (r.ok === true ? r.text() : ''))
        .then((css) => { if (gone === false && css !== '') off = styles.insert(css) })
        .catch(() => { /* host route missing until DSH restarts: the sheet stays unstyled, nothing breaks */ })
      return () => { gone = true; if (off !== null) off() }
    }, 'kybers: the Agent Team sheet (mockup v9)')
    // polish.css (the token layer) and the modern icons (localStorage `kybernos.icons` = `classic` keeps the old ones); frames hear the theme.
    ctx.effect(() => {
      let off = null
      let gone = false
      const get = (f, then) => fetch('/kybernos-technique/' + f, { credentials: 'same-origin' }).then((r) => (r.ok === true ? r.text() : '')).then((t) => { if (gone === false && t !== '') then(t) }).catch(() => {})
      get('polish.css', (css) => { off = styles.insert(css) })
      try { if (localStorage.getItem('kybernos.icons') !== 'classic') get('icons-modern.json', (t) => { Object.assign(LUCIDE, JSON.parse(t).icons); kbIconsModern = true; window.dispatchEvent(new Event('kb-icons-change')) }) } catch (e) { /* no storage */ }
      let last = kbThemeNow()
      const tell = (f) => { try { f.contentWindow.postMessage({ type: 'kb-theme', theme: kbThemeNow() }, '*') } catch (e) { /* gone */ } }
      const mo = new MutationObserver(() => { const t = kbThemeNow(); if (t !== last) { last = t; document.querySelectorAll('iframe').forEach(tell) } })
      mo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
      const onLoad = (e) => { if (e.target instanceof HTMLIFrameElement) tell(e.target) }
      document.addEventListener('load', onLoad, true)
      return () => { gone = true; if (off !== null) off(); mo.disconnect(); document.removeEventListener('load', onLoad, true) }
    }, 'kybernos: polish layer, modern icons, frames theme')
    // DSH's Settings from outside the sidebar + the guard on DSH's account launcher (see <kb-open-settings>).
    ctx.effect(() => kbInstallLauncherGuard(), 'kybernos: guard on the account launcher, Settings seam')
    // Style the actual track, not a row, a pill or a checkbox with the same role.
    // Keep each control's thumb travel, touch area, keyboard behavior and state owner.
    const swThemeRow = '[role=switch]:is([data-kb="theme-menu-switch"],[data-kb="theme-pres"])'
    const swRow = `:is([data-kb="team-chat-mode"],${swThemeRow},.kbmsl-v5 .sw,.kbmsl-v5 .advBox)`
    const swChild = `:is(.kbw-sw,.kbw-pop-sw,:is(button,span)[role=switch][aria-checked]:not(${swRow},.kb-ob-switch):has(>:is(span,i):only-child:empty))`
    const swPseudo = ':is(button[role=switch][aria-checked]:empty,input[role=switch][data-kb="run-on-details"],.kb8-sp-sw:empty)'
    const swTrack = `:is(${swChild},${swPseudo},${swRow}>i,input[role=switch]+i,.kb-menusw)`
    const swChecked = ':is([aria-checked="true"],[aria-checked="mixed"],.on:not([aria-checked]),:checked)'
    const KB_SWITCH_CSS = `
body {
  --kb-sw-check:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M1.5 6l3 3 6-6' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  --kb-sw-cross:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 2.5l7 7m0-7l-7 7' stroke='black' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E");
}
body :where(${swTrack},.kb-ob-switch) {
  --kb-sw-fill:color-mix(in srgb,var(--dsw-alias-label-primary) 50%,var(--dsw-alias-bg-layer-1));
  --kb-sw-ink:#fff;
  --kb-sw-mark:var(--kb-sw-cross);
  --kb-sw-x:calc(75% + 3px);
}
body :is(${swChild},${swPseudo},.kb-ob-switch)${swChecked},
body ${swRow}${swChecked}>i,body input[role=switch]:checked+i,body [aria-checked=true]>.kb-menusw {
  --kb-sw-fill:var(--kybernos-accent,var(--dsw-alias-brand-primary));
  --kb-sw-ink:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground));
  --kb-sw-mark:var(--kb-sw-check);
  --kb-sw-x:calc(25% - 3px);
}
body ${swChild}[aria-checked=mixed].part {--kb-sw-mark:linear-gradient(transparent 40%,black 40% 60%,transparent 60%)}
:where(${swChild},${swPseudo}) {position:relative}
body ${swTrack},body .kb-ob-switch::before {
  background-color:var(--kb-sw-fill)!important;
  border-color:transparent!important;
}
body ${swChild}>:is(i,span),body .kb-ob-switch>i,
body ${swPseudo}::after,body ${swRow}>i::after,body input[role=switch]+i::after,body .kb-menusw::after {
  background-color:var(--kb-sw-ink)!important;
}
/* A zero-specificity inset preserves controls that already expand the hit area. */
:where(${swChild})::after,:where(${swPseudo},${swRow}>i,input[role=switch]+i,.kb-menusw)::before,:where(.kb-ob-switch)::after {inset:0}
body ${swChild}::after,body ${swPseudo}::before,body .kb-ob-switch::after,
body ${swRow}>i::before,body input[role=switch]+i::before,body .kb-menusw::before {
  content:"";position:absolute;background-color:var(--kb-sw-ink);
  mask:var(--kb-sw-mark) var(--kb-sw-x) center / 12px 12px no-repeat;
}
body :is([aria-checked]>.kb-menusw,[data-kb="team-chat-mode"]>i)::before {mask-size:10px 10px}
body :is(input[role=switch]+i,${swThemeRow}>i,[data-kb^="pulse-sw-"],button[role=switch]:empty[class*="mem-"]):dir(rtl)::before,
body .kb-ob-switch:dir(rtl)::after {mask-position:calc(100% - var(--kb-sw-x)) center}
body :is(${swChild},${swPseudo},${swRow},.kb-ob-switch):is(:disabled,[aria-disabled=true]),body input[role=switch]:disabled+i {
  opacity:.5!important;cursor:not-allowed!important;filter:saturate(.35);
}
body :is(${swChild},${swPseudo},${swRow},.kb-ob-switch):focus-visible,body input[role=switch]:focus-visible+i {
  outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;
}
`
    // Design system partagé (généré par scripts/build-shared-ui.mjs) : les
    // contrôles kbm-* de DSH, disponibles dans le plugin. Le CSS est embarqué
    // ici (le plugin tourne dans le navigateur, pas dans Node — pas de fs).
    ctx.effect(() => styles.insert(SHARED_UI_CSS), 'shared-ui: design system Kybernos')
    ctx.effect(() => styles.insert(KB_SWITCH_CSS), 'kybernos: shared switch tracks')
    if (sidebarRight === undefined || sidebarTabs === undefined) {
      console.error('[kybers] right sidebar unavailable on this page: tab not registered')
    }
