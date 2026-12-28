// The Applications page arranged like a phone: icons, folders and widgets where the person puts them, several pages, a bar at the bottom.
// Served by the host at /kybernos-technique/launcher/home.js and imported when the page opens (client.js is at its 4 MB cap). The arithmetic is in
// layout.mjs, shared with the host; the arrangement is kept by the host (store.mjs), so every browser on this computer shows the same page.
import * as L from './layout.mjs'

const ROUTE = '/kybernos/launcher'
const FACES = '/kybernos-adaptive-ui/faces'
const NARROW = 730 // px: under it, the page has the phone's four columns
const FRESH = 30000 // ms between two readings of the widgets and of what Kaby may have moved, while the page is in front
const plain = (v) => String(v === null || v === undefined ? '' : v).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'")

// Match what someone wants to do as well as the tile's title. Never index a pinned URL or a record.
const uses = {
  'core:4': ['Follow up with customers, contacts and leads', 'Relancer les clients, contacts et prospects'],
  'core:7': ['Track marketing campaigns and acquisition', 'Suivre les campagnes marketing et l’acquisition'],
  'core:9': ['Create images and videos', 'Créer des images et des vidéos'],
  'core:12': ['Delegate work to a team of agents', 'Déléguer une mission à une équipe d’agents'],
  'core:13': ['Schedule recurring tasks', 'Planifier des tâches récurrentes'],
  'core:14': ['Find a skill for Kaby', 'Trouver une compétence pour Kaby'],
  'core:15': ['Browse apps built on your tables', 'Parcourir les applications de tes tables'],
  'core:16': ['Build an app or a view', 'Créer une application ou une vue'],
  'core:17': ['Find files and folders', 'Retrouver des fichiers et des dossiers'],
  'core:18': ['Browse your creations', 'Retrouver tes créations'],
  products: ['Manage stock, inventory and prices', 'Gérer le stock, l’inventaire et les prix'],
  orders: ['Pack and ship orders', 'Préparer les colis et expédier les commandes'],
  contacts: ['Find customers and suppliers', 'Retrouver les clients et les fournisseurs'],
  invoicing: ['Issue invoices and track payments', 'Émettre des factures et suivre les paiements'],
  expenses: ['Track receipts and expenses', 'Suivre les reçus et les notes de frais'],
  appointments: ['Manage bookings and calendars', 'Gérer les réservations et le calendrier'],
  purchases: ['Order from suppliers', 'Commander aux fournisseurs'],
  projects: ['Plan tasks and deadlines', 'Planifier les tâches et les échéances'],
  quotes: ['Prepare a sales proposal', 'Préparer une offre commerciale'],
  website: ['Build a web page', 'Créer une page web'],
}
const purpose = (a) => a.extra ? [] : uses[a.id.replace(/^(tile|demo):/, '')] ?? []
/** The applications that answer every word of a query, by name, label or task, ignoring accents and case. */
export function findApps (apps, query) {
  const words = plain(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (!words.length) return String(query === null || query === undefined ? '' : query).trim() ? [] : apps
  return apps.filter((a) => {
    const text = plain([a.name, a.label, ...purpose(a)].join(' '))
    return words.every((w) => text.includes(w))
  })
}

// The catalogue's top search, shared by the arranged page and the plain list. It never changes the layout, folders, favourites or mock-ups.
export function searchView ({ React, kbe }, apps, query, change) {
  const h = React.createElement
  const label = kbe('Search by name or task', 'Rechercher par nom ou par usage')
  const clearLabel = kbe('Clear search', 'Effacer la recherche')
  const field = h('div', { className: 'kh-find', role: 'search', 'aria-label': kbe('Search the catalogue', 'Rechercher dans le catalogue') },
    h('svg', { viewBox: '0 0 24 24', width: 17, height: 17, fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true }, h('circle', { cx: 10, cy: 10, r: 7 }), h('path', { d: 'M15 15l6 6' })),
    h('input', {
      type: 'search', value: query, autoComplete: 'off', maxLength: 100, spellCheck: false, enterKeyHint: 'search',
      'data-kb': 'apps-search', 'aria-label': label, placeholder: label, 'aria-controls': String(query || '').trim() === '' ? undefined : 'kh-search-results',
      onChange: (e) => change(e.target.value),
      onKeyDown: (e) => { if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); change(''); try { e.currentTarget.focus() } catch (err) { /* focus is a courtesy */ } } },
    }),
    query ? h('button', {
      type: 'button', className: 'kh-find-x', 'data-kb': 'apps-search-clear', 'aria-label': clearLabel, title: clearLabel,
      onMouseDown: (e) => e.preventDefault(),
      onClick: (e) => {
        const box = e.currentTarget.parentElement
        const input = box ? box.querySelector('input[type="search"]') : null
        change('')
        try { if (input !== null) input.focus() } catch (err) { /* focus is a courtesy */ }
      },
    }, h('span', { 'aria-hidden': 'true' }, '×')) : null)
  if (String(query || '').trim() === '') return { field, results: null }
  const hits = findApps(apps, query)
  const status = hits.length === 0
    ? kbe('No match. Try “stock” or “contacts”.', 'Aucun résultat. Essaie « stock » ou « contacts ».')
    : hits.length === 1 ? kbe('1 application', '1 application') : hits.length + kbe(' applications', ' applications')
  const results = h('div', { id: 'kh-search-results', className: 'kh-hits', 'data-kb': 'apps-search-results', 'data-empty': hits.length === 0 ? 'true' : 'false' },
    h('p', { role: 'status', 'aria-live': 'polite', 'data-kb': 'apps-search-status' }, status),
    hits.map((a) => {
      const [en, fr] = purpose(a)
      return h('button', { key: a.id, type: 'button', 'data-kh-app': a.id, 'data-kb': 'apps-search-result', onClick: a.open },
        a.src ? h('img', { src: a.src, alt: '' }) : h('span', { style: { color: a.tint } }, a.icon),
        h('span', null, h('strong', null, a.name), en ? h('small', null, kbe(en, fr)) : null),
        h('span', null, a.label || kbe('Open', 'Ouvrir')))
    }))
  return { field, results }
}

async function ask (url, body) {
  const r = await fetch(url, { credentials: 'same-origin', ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  const answer = await r.json().catch(() => ({}))
  return { ...answer, status: r.status, ok: r.ok && answer.ok === true }
}

/** The photo of the person as a JPEG of 1920 px at most, in base64: only this smaller copy is kept. */
async function smaller (file) {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1920 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.84).split(',')[1]
}

function sheet () {
  if (document.getElementById('kb-launcher-home-css')) return
  const link = Object.assign(document.createElement('link'), { id: 'kb-launcher-home-css', rel: 'stylesheet', href: '/kybernos-technique/launcher/home.css' })
  document.head.appendChild(link)
}

/**
 * The page as a component. `apps`: what can stand on it, in the order of a page nobody arranged, `[{ id, name, src | icon, tint?, label?, off?, extra?, open }]`
 * (`extra`: offered in « Add », never put there on its own; `demo`: a mock-up, on a page of its own). `showAll` opens the plain list, `chat(text)` a conversation with Kaby.
 */
export function makeHome ({ React, kbe: say }) {
  const kbe = (en, fr) => say(en, fr)
  const h = React.createElement
  sheet()
  const { useState, useEffect, useRef, useMemo } = React
  const X = () => h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
  const SIZES = { widget: [['S', kbe('Small', 'Petit')], ['M', kbe('Medium', 'Moyen')], ['L', kbe('Large', 'Grand')]], folder: [['S', kbe('Small', 'Petit')], ['G', kbe('Large', 'Grand')]] }
  const WALLS = [['plain', kbe('Plain', 'Uni')], ['mountain', kbe('Mountain', 'Montagne')], ['night', kbe('Starry night', 'Nuit étoilée')], ['dawn', kbe('Dawn', 'Aube')]]
  const Seg = ({ of, value, pick, label }) => h('div', { className: 'khh-seg', role: 'group', 'aria-label': label }, of.map(([v, t]) => h('button', { key: v, type: 'button', 'aria-pressed': v === value, onClick: () => pick(v) }, t)))
  const Pic = ({ app }) => h('span', { className: 'khh-pic' + (app?.off || !app ? ' off' : ''), style: app?.tint ? { color: app.tint } : undefined }, app?.src ? h('img', { src: app.src, alt: '', draggable: false }) : app?.icon ?? '?')

  const WHY = {
    empty: kbe('Your Tables are still empty.', 'Tes Tables sont encore vides.'), unread: kbe('Your Tables could not be read.', 'Tes Tables n’ont pas pu être lues.'),
    missing: kbe('This table is not on this computer.', 'Cette table n’est pas sur cet ordinateur.'), gone: kbe('This widget is no longer offered. Take it off, or keep it again in My widgets.', 'Ce widget n’est plus proposé. Enlève-le, ou garde-le de nouveau dans My widgets.'),
    ready: kbe('This widget has no short form yet.', 'Ce widget n’a pas encore de forme courte.'), wait: kbe('Reading…', 'Lecture…'),
  }
  /** A widget's face, drawn by the host from the person's Tables (kybernos-adaptive-ui); what it cannot show is said, never invented. */
  const Face = ({ w, name, wait }) => h('div', { className: 'khh-face' },
    w?.html ? h('div', { className: 'khh-kf', dangerouslySetInnerHTML: { __html: w.html } })
      : h('div', { className: 'khh-none' }, h('b', null, w?.title ?? name), h('span', null, w ? WHY[w.status] ?? WHY.missing : wait ? WHY.wait : WHY.gone)),
    w?.html && (w.examples || w.incomplete) ? h('i', { className: 'khh-mark' }, w.examples === 'all' ? kbe('Sample data', 'Données d’exemple') : w.examples ? kbe('Partly samples', 'En partie des exemples') : kbe('Not all rows', 'Lignes incomplètes')) : null)

  let last = 0 // the page left to look at a mock-up is the one found again
  return function KbHome ({ apps, showAll, chat, search }) {
    const root = useRef(null)
    const [doc, setDoc] = useState(null) // the layout shown
    const [can, setCan] = useState({ undo: false, failed: false })
    const [narrow, setNarrow] = useState(false)
    const [page, setPage] = useState(last)
    last = page
    const [ed, setEd] = useState(false)
    const [sel, setSel] = useState(null)
    const [adding, setAdding] = useState(false)
    const [folder, setFolder] = useState(null)
    const [big, setBig] = useState(null)
    const [extra, setExtra] = useState(false) // one more page while an item is held at the right edge
    const [toast, setToast] = useState(null)
    const [live, say] = useState('')
    const [faces, setFaces] = useState({ list: null, css: '' })
    const [photo, setPhoto] = useState(0)
    const host = useRef({ rev: 0, line: Promise.resolve(), waiting: 0 }).current
    const cols = narrow ? L.COLS.phone : L.COLS.wide
    const byId = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps])
    const scr = useMemo(() => doc && (narrow ? doc.phone ?? L.forPhone(doc.wide) : doc.wide), [doc, narrow])
    const widgets = faces.list ?? []
    const faceOf = (id) => widgets.find((w) => 'w:' + w.id === id)
    const nameOf = (it) => (it.k === 'folder' ? it.name || kbe('Folder', 'Dossier') : it.k === 'widget' ? faceOf(it.id)?.title ?? 'Widget' : byId.get(it.id)?.name ?? kbe('Missing app', 'Application absente'))
    const names = () => Object.fromEntries([...now.current.apps.map((a) => [a.id, a.name]), ...now.current.widgets.map((w) => ['w:' + w.id, w.title])])
    const now = useRef({}); now.current = { doc, scr, cols, narrow, page, ed, sel, folder, big, adding, apps, byId, widgets, extra }

    const tell = (text, undo = false) => { setToast({ text, undo, at: Date.now() }); say(text) }
    useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t) }, [toast])

    // ── what the host keeps ──
    const take = (a) => { host.rev = a.rev; setCan({ undo: a.undo === true, failed: false }); if (a.layout) { now.current.doc = a.layout; setDoc(a.layout) } }
    /** One request after the other: each save starts from the revision the one before gave. */
    const send = (body, done) => {
      host.waiting++
      host.line = host.line.then(async () => {
        try {
          const a = await ask(ROUTE, { ...body, rev: host.rev })
          if (a.ok) { host.rev = a.rev ?? host.rev; if (body.op === 'save') setCan({ undo: a.undo === true, failed: false }); done?.(a) } else if (a.status === 409) { take(a); if (!body.quiet) tell(kbe('The page had changed in another window. Here it is now.', 'La page avait changé dans une autre fenêtre. La voici.')) } else throw Error(a.error)
        } catch (e) { setCan((c) => ({ ...c, failed: true })); if (!body.quiet) tell(kbe('Not saved: Kybernos does not answer. Your next change tries again.', 'Pas enregistré : Kybernos ne répond pas. Ton prochain changement réessaiera.')) } finally { host.waiting-- }
      })
      return host.line
    }
    const save = (layout, quiet) => { now.current.doc = layout; setDoc(layout); send({ op: 'save', layout, names: names(), ...(quiet && { quiet }) }) }
    /** A change of the screen shown. The phone's own arrangement starts with the first change made there. */
    const change = (next, text, undo) => {
      const { doc: d, scr: s, narrow: phone } = now.current
      if (next === s) { tell(kbe('No room left for this.', 'Il n’y a plus de place pour ça.')); return false }
      now.current.scr = next
      save({ ...d, [phone ? 'phone' : 'wide']: next })
      if (undo) tell(text, true); else if (text) say(text)
      return true
    }
    const undo = () => { setToast(null); setSel(null); setFolder(null); send({ op: 'undo' }, (a) => { take(a); say(kbe('Taken back', 'Annulé')) }) }

    const key = apps.filter((a) => !a.extra).map((a) => a.id).join(' ')
    /** The arrangement read from the host, with the apps that have arrived since. */
    const fit = (layout) => {
      const own = now.current.apps.filter((a) => !a.extra)
      const mine = own.map((a) => a.id)
      const apart = own.filter((a) => a.demo).map((a) => a.id)
      const wide = layout ? L.withNew(layout.wide, L.COLS.wide, mine, layout.seen, apart) : L.inRows(own.filter((a) => !a.demo).map((a) => a.id), L.COLS.wide, apart, kbe('Mock-ups', 'Maquettes'))
      const phone = layout?.phone ? L.withNew(layout.phone, L.COLS.phone, mine, layout.seen, apart) : null
      return { wide, phone, wall: layout?.wall ?? 'plain', seen: [...new Set([...(layout?.seen ?? []), ...mine])] }
    }
    const read = async (first) => {
      if (host.waiting > 0 || now.current.held) return
      try {
        const a = await ask(ROUTE)
        if (!a.ok) throw Error(a.error)
        if (host.waiting > 0 || now.current.held || (!first && a.rev === host.rev)) return
        take({ ...a, layout: null })
        const layout = fit(a.layout)
        save(layout, true)
        if (!first && a.by === 'kaby') tell(kbe('Kaby arranged your page.', 'Kaby a rangé ta page.'), true)
      } catch (e) { if (first) { setCan({ undo: false, failed: true, unread: true }); setDoc(fit(null)) } }
    }
    const readFaces = async () => {
      const { ed: open, adding: add, scr: s } = now.current
      try {
        const ids = [...(s?.items ?? [])].filter((i) => i.k === 'widget').map((i) => i.id.slice(2))
        const all = now.current.whole !== true || (open && add)
        if (!all && ids.length === 0) return
        const a = await ask(FACES + (all ? '' : '?ids=' + encodeURIComponent(ids.join(','))))
        if (!a.ok) throw Error(a.error)
        now.current.whole = true
        setFaces((f) => ({ css: a.css, list: all ? a.widgets : [...(f.list ?? []).filter((w) => !ids.includes(w.id)), ...a.widgets] }))
      } catch (e) { setFaces((f) => ({ ...f, list: f.list ?? [] })) }
    }
    useEffect(() => {
      void read(true); void readFaces()
      const again = () => { if (!document.hidden) { void read(); void readFaces() } }
      const timer = setInterval(again, FRESH)
      window.addEventListener('focus', again); document.addEventListener('visibilitychange', again)
      return () => { clearInterval(timer); window.removeEventListener('focus', again); document.removeEventListener('visibilitychange', again) }
    }, [])
    // An app that arrives while the page is open (a plugin starts later), and the names Kaby needs for the widgets.
    useEffect(() => { if (doc && !can.unread) save(fit(now.current.doc), true) }, [key, faces.list === null, faces.list?.length])
    useEffect(() => { if (adding) void readFaces() }, [adding])
    useEffect(() => {
      const el = root.current
      const see = () => setNarrow(el.clientWidth < NARROW)
      see()
      const o = new ResizeObserver(see); o.observe(el)
      return () => o.disconnect()
    }, [])
    const was = useRef(narrow)
    useEffect(() => { if (was.current === narrow) return; was.current = narrow; setPage(0); setSel(null); setFolder(null) }, [narrow])
    const count = scr ? scr.pages.length + (extra ? 1 : 0) : 1
    useEffect(() => { if (scr && page >= count) setPage(count - 1) }, [count, page, scr === null])

    // ── what the person does ──
    const pageName = (i) => scr?.pages[i]?.name || 'Page ' + (i + 1)
    const newId = () => 'f-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    const act = {
      put (it, p, c, r) {
        const before = now.current.scr
        const next = L.place(before, now.current.cols, it, p, c, r)
        const gone = next.items.filter((i) => i.id !== it.id && before.items.some((b) => b.id === i.id && b.p !== i.p))
        const line = kbe('row ', 'ligne ') + (r + 1) + kbe(', column ', ', colonne ') + (c + 1)
        if (change(next, nameOf(it) + ', ' + line) && gone.length > 0) tell(kbe('No room left here: ', 'Plus de place ici : ') + gone.map(nameOf).join(', ') + kbe(' moved to page ', ' passe sur la page ') + (gone[0].p + 1) + '.', true)
        setSel(it.id)
      },
      merge (it, to) {
        const id = newId()
        if (change(L.intoFolder(now.current.scr, it.id, to.id, id, ''), kbe('In the folder', 'Dans le dossier'))) { setSel(null); if (to.k === 'app') setFolder(id) }
      },
      off (it) {
        const text = it.k === 'widget' ? kbe('Widget taken off the page. It stays in “Add”.', 'Widget enlevé de la page. Il reste dans « Ajouter ».') : it.k === 'folder' ? kbe('Folder taken off. Its apps stay in “All”.', 'Dossier enlevé. Ses applications restent dans « Toutes ».') : nameOf(it) + kbe(' is off the page. The app stays in “All”.', ' est enlevé de la page. L’application reste dans « Toutes ».')
        change(L.remove(now.current.scr, it.id), text, true); setSel(null)
      },
      size (it, s) { if (it.s !== s) change(L.resize(now.current.scr, now.current.cols, it.id, s), nameOf(it)) },
      dock (id, at) {
        const next = L.toDock(now.current.scr, now.current.cols, id, at)
        if (next === now.current.scr) tell(kbe('The bar is full: ', 'La barre est pleine : ') + now.current.cols + kbe(' apps at most.', ' applications au maximum.'))
        else { change(next, nameOf({ k: 'app', id }) + kbe(' is in the bar', ' est dans la barre')); setSel(null) }
      },
      add (it) {
        const next = L.add(now.current.scr, now.current.cols, it, now.current.page)
        if (change(next, nameOf(it) + kbe(' added', ' ajouté'))) { const at = next.items.find((i) => i.id === it.id); if (at.p !== now.current.page) tell(kbe('No room left on this page: it is on page ', 'Plus de place sur cette page : c’est posé sur la page ') + (at.p + 1) + '.', true); setPage(at.p); setSel(it.id) }
      },
      next (it) {
        const n = now.current.scr.pages.length; const p = (it.p + 1) % n
        const at = L.freeOn(now.current.scr.items, it, p, now.current.cols)
        if (at === null) return tell(kbe('No room left on that page.', 'Plus de place sur cette page.'))
        act.put(it, p, at.c, at.r); setPage(p)
      },
    }
    now.current.act = act; now.current.tell = tell

    // ── finger and mouse ──
    useEffect(() => {
      const el = root.current
      let D = null; let hold = 0; let edge = 0; let still = 0
      const N = () => now.current
      const by = (id) => N().scr?.items.find((i) => i.id === id)
      const grid = () => el.querySelector('.khh-page.on .khh-grid')
      const ghost = (it, c, r, into) => {
        el.querySelectorAll('.khh-ghost').forEach((g) => { g.style.display = 'none' })
        if (!it) return
        const [w, x] = L.dims(it); const n = N().cols
        const g = grid().querySelector('.khh-ghost')
        Object.assign(g.style, { display: 'block', left: c / n * 100 + '%', top: r / L.ROWS * 100 + '%', width: w / n * 100 + '%', height: x / L.ROWS * 100 + '%' })
        g.classList.toggle('into', into === true)
      }
      const lift = (e) => {
        const b = D.el.getBoundingClientRect(); const g = grid().getBoundingClientRect(); const [w, x] = L.dims(D.it)
        const cw = g.width / N().cols; const ch = g.height / L.ROWS
        D.on = true; N().held = true
        const f = D.el.cloneNode(true)
        f.classList.add('khh-fly'); f.removeAttribute('data-new')
        const fw = D.fresh ? Math.min(b.width, w * cw) : b.width
        Object.assign(f.style, { width: fw + 'px', height: b.height + 'px' })
        el.appendChild(f); D.el.classList.add('khh-held')
        Object.assign(D, { f, dx: D.fresh ? fw / 2 : D.x - b.left, dy: D.fresh ? b.height / 2 : D.y - b.top })
        D.gx = D.fresh ? w * cw / 2 : D.dx; D.gy = D.fresh ? x * ch / 2 : D.dy
        try { navigator.vibrate?.(12) } catch (x2) { /* no vibration */ }
        drag(e)
      }
      const drag = (e) => {
        const n = N(); const px = e.clientX; const py = e.clientY
        D.f.style.transform = `translate(${px - D.dx}px,${py - D.dy}px)`
        const view = el.querySelector('.khh-view'); const v = view.getBoundingClientRect()
        if (py < v.top + 36) view.scrollTop -= 10; else if (py > v.bottom - 36 && py < v.bottom) view.scrollTop += 10
        const g = grid().getBoundingClientRect()
        const cw = g.width / n.cols; const ch = g.height / L.ROWS; const [w, x] = L.dims(D.it)
        const side = py < v.top || py > v.bottom ? 0 : px < v.left + 26 ? -1 : px > v.right - 26 && px < v.right + 30 && !D.fresh ? 1 : 0
        if (side !== D.side) {
          clearTimeout(edge); D.side = side
          if (side !== 0) edge = setTimeout(() => {
            const to = N().page + side; const pages = N().scr.pages.length
            if (!D || to < 0 || to >= L.PAGES_MAX || to > pages || (to === pages && !N().scr.items.some((i) => i.p === N().page && i.id !== D.it.id))) return
            if (to === pages) setExtra(true)
            setPage(to); D.side = 9; ghost()
          }, 650)
        }
        const bar = el.querySelector('.khh-dock'); const b = bar.getBoundingClientRect()
        const inBar = D.it.k === 'app' && py > b.top - 8 && py < b.bottom + 30 && px > b.left - 40 && px < b.right + 40
        bar.classList.toggle('over', inBar)
        if (inBar) { D.to = { dock: [...bar.querySelectorAll('[data-dock]')].filter((q) => { const r = q.getBoundingClientRect(); return q.dataset.dock !== D.it.id && r.left + r.width / 2 < px }).length }; D.f.classList.add('small'); return ghost() }
        if (px > v.right || px < v.left || py < v.top || py > v.bottom) { D.to = null; return ghost() }
        const pc = Math.floor((px - g.left) / cw); const pr = Math.floor((py - g.top) / ch)
        const over = D.it.k !== 'app' ? undefined : n.scr.items.find((i) => { const [iw, ih] = L.dims(i); return i.id !== D.it.id && i.k !== 'widget' && i.p === n.page && pc >= i.c && pc < i.c + iw && pr >= i.r && pr < i.r + ih })
        // On the middle of an icon: a folder. Beside it: its place.
        if (over && (over.s === 'G' || (Math.abs(px - g.left - (pc + 0.5) * cw) < cw * 0.3 && Math.abs(py - g.top - (pr + 0.5) * ch) < ch * 0.32))) { D.to = { into: over }; D.f.classList.add('small'); return ghost(over, over.c, over.r, true) }
        const c = Math.max(0, Math.min(n.cols - w, Math.round((px - D.gx - g.left) / cw))); const r = Math.max(0, Math.min(L.ROWS - x, Math.round((py - D.gy - g.top) / ch)))
        D.to = { c, r }; D.f.classList.remove('small'); ghost(D.it, c, r)
      }
      const end = (ok) => {
        clearTimeout(hold); clearTimeout(edge)
        if (!D) return
        const d = D; D = null; N().held = false
        d.f?.remove(); d.el?.classList.remove('khh-held'); el.querySelector('.khh-dock')?.classList.remove('over'); ghost()
        if (d.on) {
          still = Date.now()
          const { act: a, page: p } = N()
          if (ok && d.to) { if (d.to.dock !== undefined) a.dock(d.it.id, d.to.dock); else if (d.to.into) a.merge(d.it, d.to.into); else a.put(d.it, p, d.to.c, d.to.r) }
          setExtra(false)
        }
      }
      const down = (e) => {
        const n = N()
        if (e.button > 0 || !n.scr || n.folder || n.big || D) return
        const at = { x: e.clientX, y: e.clientY, pointer: e.pointerId, touch: e.pointerType === 'touch' }; const t = e.target
        const grip = t.closest('[data-size-of]'); const fresh = t.closest('[data-new]'); const el2 = t.closest('[data-item],[data-dock]')
        if (grip) { D = { ...at, grow: by(grip.dataset.sizeOf) }; D.it = D.grow; e.preventDefault(); return }
        if (fresh) { if (e.pointerType === 'touch') return; D = { ...at, el: fresh, fresh: true, it: JSON.parse(fresh.dataset.new) }; e.preventDefault(); return }
        if (t.closest('.khh-off')) return
        if (el2) {
          D = { ...at, el: el2, it: el2.dataset.dock ? { id: el2.dataset.dock, k: 'app' } : by(el2.dataset.item) }
          if (n.ed && e.pointerType === 'touch') hold = setTimeout(() => { if (D && D.el === el2) lift({ clientX: D.x, clientY: D.y }) }, 200) // a quick move of the finger scrolls or turns the page
          else if (!n.ed && !n.locked) hold = setTimeout(() => { const d = D; if (!d) return; still = Date.now() + 400; setEd(true); setTimeout(() => { if (D === d) lift({ clientX: d.x, clientY: d.y }) }, 40) }, 480)
        } else if (t.closest('.khh-view')) D = { ...at, swipe: true }
      }
      const move = (e) => {
        if (!D || e.pointerId !== D.pointer) return
        const mx = e.clientX - D.x; const my = e.clientY - D.y
        if (D.grow) {
          const g = grid().getBoundingClientRect(); const [w, x] = L.dims(D.grow); const cw = w + mx / g.width * N().cols; const rh = x + my / g.height * L.ROWS
          D.s = D.grow.k === 'folder' ? (cw < 1.5 ? 'S' : 'G') : cw < 3 ? 'S' : rh < 3 ? 'M' : 'L'
          const it = { ...D.grow, s: D.s }; const [a, b] = L.dims(it)
          return ghost(it, Math.min(it.c, N().cols - a), Math.min(it.r, L.ROWS - b))
        }
        if (D.on) return drag(e)
        if (Math.hypot(mx, my) < 6) return
        if (D.swipe || D.touch || !N().ed) { clearTimeout(hold); if (!D.fresh) { D.swipe = true; D.mx = mx; D.my = my; return } }
        lift(e)
      }
      const up = (e) => {
        if (!D || e.pointerId !== D.pointer) return
        if (D.grow) { const d = D; D = null; ghost(); still = Date.now(); if (d.s) N().act.size(d.grow, d.s); return }
        if (D.swipe && Math.abs(D.mx ?? 0) > 60 && Math.abs(D.mx) > Math.abs(D.my) * 1.5) { const to = N().page + (D.mx < 0 ? 1 : -1); still = Date.now(); if (to >= 0 && to < N().scr.pages.length) setPage(to) }
        end(true)
      }
      const cancel = () => end(false)
      const click = (e) => {
        if (Date.now() - still < 350) { e.preventDefault(); e.stopPropagation(); return }
        const n = N()
        if (!n.ed || n.folder || n.big || e.target.closest('.khh-off')) return
        if (e.target.closest('[data-dock]')) { e.preventDefault(); e.stopPropagation(); return }
        const it = by(e.target.closest('[data-item]')?.dataset.item)
        if (!it) return
        e.preventDefault(); e.stopPropagation()
        if (n.sel === it.id && it.k === 'folder') setFolder(it.id); else setSel(it.id)
      }
      const keys = (e) => {
        const n = N()
        if (e.key === 'Escape') {
          if (D) end(false); else if (n.folder) setFolder(null); else if (n.big) setBig(null); else if (n.sel) setSel(null); else if (n.adding) setAdding(false); else if (n.ed) setEd(false); else return
          e.stopPropagation(); return
        }
        const it = n.ed && e.target.dataset?.item ? by(e.target.dataset.item) : undefined
        if (!it) return
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
        const again = () => setTimeout(() => el.querySelector('[data-item="' + it.id + '"]')?.focus({ preventScroll: true }), 60)
        if (step) {
          e.preventDefault()
          const [w, x] = L.dims(it); let { p } = it; let c = it.c + step[0]; const r = it.r + step[1]
          if (r < 0 || r + x > L.ROWS) return
          if (c < 0) { if (p === 0) return; p--; c = n.cols - w } else if (c + w > n.cols) { if (p + 1 >= n.scr.pages.length) return; p++; c = 0 }
          n.act.put(it, p, c, r); setPage(p); again()
        } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); n.act.off(it) } else if (e.key === 'Enter' || e.key === ' ') { if (e.target === e.currentTarget || e.target.dataset.item) { e.preventDefault(); if (n.sel === it.id && it.k === 'folder') setFolder(it.id); else setSel(it.id) } } else if (it.k !== 'app' && (e.key === '+' || e.key === '-')) {
          const all = it.k === 'folder' ? 'SG' : 'SML'; const s = all[all.indexOf(it.s) + (e.key === '+' ? 1 : -1)]
          if (s) n.act.size(it, s); again()
        }
      }
      const noDrag = (e) => e.preventDefault()
      const menu = (e) => { if (e.target.closest('[data-item],[data-dock]')) e.preventDefault() }
      const touch = (e) => { if (D?.on || D?.grow) e.preventDefault() }
      const on = [[el, 'pointerdown', down], [window, 'pointermove', move], [window, 'pointerup', up], [window, 'pointercancel', cancel], [el, 'click', click, true], [el, 'keydown', keys], [el, 'dragstart', noDrag], [el, 'contextmenu', menu], [el, 'touchmove', touch, { passive: false }]]
      for (const [t, ...a] of on) t.addEventListener(...a)
      return () => { end(false); for (const [t, ...a] of on) t.removeEventListener(...a) }
    }, [])
    now.current.locked = can.unread === true

    // ── what is drawn ──
    const App = ({ id, small }) => { const a = byId.get(id); return h(React.Fragment, null, h(Pic, { app: a }), a?.label && !small ? h('i', { className: 'khh-label' + (a?.install ? ' go' : '') }, a.label) : null) }
    const appButton = (id, more) => h('button', { type: 'button', className: 'khh-app', 'data-kh-app': id, title: byId.get(id)?.name, onClick: () => { setFolder(null); byId.get(id)?.open() }, ...more }, App({ id }), h('b', null, nameOf({ k: 'app', id })))
    const offButton = (label, onClick) => (ed ? h('button', { type: 'button', className: 'khh-off', 'aria-label': kbe('Take off: ', 'Enlever : ') + label, onClick }) : null)
    const tile = (it) => {
      if (it.k === 'app' && !byId.has(it.id) && !ed) return null // an app that is not here today keeps its place
      const [w, x] = L.dims(it); const name = nameOf(it)
      const inside = it.k === 'app' ? appButton(it.id, ed ? { tabIndex: -1 } : {})
        : it.k === 'widget' ? h('button', { type: 'button', className: 'khh-widget', 'aria-label': name, tabIndex: ed ? -1 : 0, onClick: () => setBig(it.id) }, h(Face, { w: faceOf(it.id), name, wait: faces.list === null }))
          : it.s === 'S' ? h('button', { type: 'button', className: 'khh-app', tabIndex: ed ? -1 : 0, onClick: () => setFolder(it.id) }, h('span', { className: 'khh-pic khh-four' }, it.apps.slice(0, 4).map((id) => h(Pic, { key: id, app: byId.get(id) }))), h('b', null, name))
            : h('div', { className: 'khh-big' }, h('div', { className: 'khh-in' }, it.apps.slice(0, it.apps.length > 4 ? 3 : 4).map((id) => h('button', { key: id, type: 'button', 'data-kh-app': id, title: nameOf({ k: 'app', id }), 'aria-label': nameOf({ k: 'app', id }), tabIndex: ed ? -1 : 0, onClick: () => byId.get(id)?.open() }, h(Pic, { app: byId.get(id) }))),
              it.apps.length > 4 ? h('button', { type: 'button', className: 'khh-more', 'aria-label': kbe('See all of ', 'Tout voir dans ') + name, tabIndex: ed ? -1 : 0, onClick: () => setFolder(it.id) }, it.apps.slice(3, 7).map((id) => h(Pic, { key: id, app: byId.get(id) }))) : null), h('b', null, name))
      return h('div', { key: it.id, className: 'khh-item ' + it.k + (it.s ? ' ' + it.s : '') + (sel === it.id && ed ? ' sel' : ''), 'data-item': it.id, role: 'group', tabIndex: ed ? 0 : undefined, style: { gridColumn: `${it.c + 1} / span ${w}`, gridRow: `${it.r + 1} / span ${x}` },
        'aria-label': name + (ed ? kbe(', row ', ', ligne ') + (it.r + 1) + kbe(', column ', ', colonne ') + (it.c + 1) + kbe('. Arrows to move', '. Flèches pour déplacer') : '') },
      inside, offButton(name, () => act.off(it)), ed && it.k !== 'app' ? h('div', { className: 'khh-grip', 'data-size-of': it.id, title: kbe('Drag to resize', 'Tirer pour changer la taille') }) : null)
    }
    const pages = scr ? Array.from({ length: count }, (_, i) => i) : []
    const chosen = ed && scr ? scr.items.find((i) => i.id === sel) : undefined
    const open = scr?.items.find((i) => i.id === folder && i.k === 'folder')
    const wall = doc?.wall ?? 'plain'
    const leave = () => { setEd(false); setSel(null); setAdding(false) }
    // `data-kbmob-fit` present and empty: the phone layout (kybernos-mobile) measures no wrap for these rows, their pages stand side by side off screen on purpose
    return h('div', { ref: root, className: 'khh wall-' + wall + (wall === 'plain' ? '' : ' pic') + (ed ? ' ed' : '') + (narrow ? ' m' : ''), style: wall === 'photo' ? { backgroundImage: `url("${ROUTE}/photo?v=${photo}")` } : undefined },
      h('style', null, faces.css),
      h('header', null, h('h2', null, 'Applications'),
        ed ? null : h(Seg, { of: [['page', kbe('My page', 'Ma page')], ['all', kbe('All', 'Toutes')]], value: 'page', pick: (v) => { if (v === 'all') showAll() }, label: kbe('Display', 'Affichage') }),
        h('span', { className: 'khh-gap' }),
        ed || !search || !search.field ? null : search.field,
        ed ? h(React.Fragment, null, h('button', { type: 'button', className: 'khh-btn', disabled: !can.undo, onClick: undo }, kbe('Undo', 'Annuler')), h('button', { type: 'button', className: 'khh-btn', 'aria-pressed': adding, onClick: () => setAdding(!adding) }, kbe('Add', 'Ajouter')), h('button', { type: 'button', className: 'khh-btn main', onClick: leave }, kbe('Done', 'Terminé')))
          : h('button', { type: 'button', className: 'khh-btn', disabled: !doc || can.unread, onClick: () => setEd(true) }, kbe('Edit', 'Modifier'))),
      can.unread ? h('p', { className: 'khh-note', role: 'status' }, kbe('Your arrangement could not be read. Here are all your apps; reload to try again.', 'Ta disposition n’a pas pu être lue. Voici toutes tes applications ; recharge la page pour réessayer.')) : null,
      (!ed && search && search.results) || h('div', { className: 'khh-mid' },
        h('div', { className: 'khh-stage' },
          h('div', { className: 'khh-view' }, h('div', { className: 'khh-strip', 'data-kbmob-fit': '', style: { transform: `translateX(${-100 * page}%)` } }, pages.map((p) => {
            const items = scr.items.filter((i) => i.p === p)
            return h('div', { key: p, className: 'khh-page' + (p === page ? ' on' : ''), 'aria-hidden': p !== page }, h('div', { className: 'khh-grid', 'data-kbmob-fit': '' }, items.map(tile), h('div', { className: 'khh-ghost' }),
              items.length === 0 && !extra ? h('div', { className: 'khh-empty' }, h('b', null, kbe('This page is empty', 'Cette page est vide')), h('span', null, kbe('Put apps or widgets here, wherever you like.', 'Pose ici des applications ou des widgets, où tu veux.')), h('button', { type: 'button', className: 'khh-btn main', disabled: can.unread, onClick: () => { setEd(true); setAdding(true) } }, kbe('Add', 'Ajouter'))) : null))
          }))),
          h('nav', { className: 'khh-dots', 'aria-label': 'Pages' }, count > 1 ? pages.map((p) => h('button', { key: p, type: 'button', 'aria-current': p === page ? 'page' : undefined, onClick: () => { setPage(p); setSel(null) } }, pageName(p))) : null,
            ed && count < L.PAGES_MAX ? h('button', { type: 'button', onClick: () => { const n = scr.pages.length; if (change({ ...scr, pages: [...scr.pages, { name: '' }] }, kbe('New page', 'Nouvelle page'))) { setPage(n); setSel(null) } } }, '+ Page') : null),
          ed || (scr?.dock.length ?? 0) > 0 ? h('div', { className: 'khh-dock', 'data-kbmob-fit': '', role: 'group', 'aria-label': kbe('Bar at the bottom', 'Barre du bas') }, (scr?.dock ?? []).map((id) => (byId.has(id) || ed ? h('div', { key: id, 'data-dock': id }, h('button', { type: 'button', className: 'khh-app', 'data-kh-app': id, title: nameOf({ k: 'app', id }), 'aria-label': nameOf({ k: 'app', id }), onClick: () => byId.get(id)?.open() }, App({ id, small: true })), offButton(nameOf({ k: 'app', id }), () => act.off({ k: 'app', id }))) : null)),
            scr?.dock.length === 0 ? h('span', null, kbe('Drag your favourite apps here', 'Glisse ici tes applications préférées')) : null) : h('div', { className: 'khh-dock none' }),
          ed ? h('div', { className: 'khh-bar' }, chosen ? h(React.Fragment, null, h('b', null, nameOf(chosen)),
            chosen.k !== 'app' ? h(Seg, { of: SIZES[chosen.k], value: chosen.s, pick: (s) => act.size(chosen, s), label: kbe('Size', 'Taille') }) : null,
            chosen.k === 'folder' ? h('button', { type: 'button', className: 'khh-btn', onClick: () => setFolder(chosen.id) }, kbe('Open', 'Ouvrir')) : null,
            chosen.k === 'app' ? h('button', { type: 'button', className: 'khh-btn', onClick: () => act.dock(chosen.id) }, kbe('To the bar', 'Vers la barre du bas')) : null,
            scr.pages.length > 1 ? h('button', { type: 'button', className: 'khh-btn', onClick: () => act.next(chosen) }, kbe('To ', 'Vers ') + pageName((chosen.p + 1) % scr.pages.length)) : null,
            h('button', { type: 'button', className: 'khh-btn', onClick: () => act.off(chosen) }, kbe('Take off', 'Enlever de la page')), h('span', { className: 'khh-gap' }), h('button', { type: 'button', className: 'khh-btn', 'aria-label': kbe('Close', 'Fermer'), onClick: () => setSel(null) }, h(X)))
            : h(React.Fragment, null,
              h('label', null, kbe('Page name', 'Nom de la page'), h('input', { key: page + ':' + (scr?.pages[page]?.name ?? ''), defaultValue: scr?.pages[page]?.name ?? '', maxLength: 40, placeholder: 'Page ' + (page + 1), onKeyDown: (e) => { if (e.key === 'Enter') e.currentTarget.blur() }, onBlur: (e) => { const v = e.target.value.trim(); if (scr.pages[page] && v !== scr.pages[page].name) change(L.namePage(scr, page, v), v) } })),
              scr && scr.pages.length > 1 && !scr.items.some((i) => i.p === page) ? h('button', { type: 'button', className: 'khh-btn', onClick: () => change(L.dropPage(scr, page), kbe('Page removed.', 'Page supprimée.'), true) }, kbe('Remove this page', 'Supprimer cette page')) : null,
              narrow && doc?.phone ? h('button', { type: 'button', className: 'khh-btn', onClick: () => { save({ ...doc, phone: null }); tell(kbe('The phone follows the computer again.', 'Le téléphone suit de nouveau l’ordinateur.'), true) } }, kbe('Same as the computer', 'Comme sur l’ordinateur')) : null,
              chat ? h('form', { onSubmit: (e) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q')).trim(); if (q !== '') chat(kbe('Arrange my Applications page: ', 'Range ma page Applications : ') + q) } }, h('input', { name: 'q', autoComplete: 'off', maxLength: 500, 'aria-label': kbe('Ask Kaby', 'Demander à Kaby'), placeholder: kbe('Ask Kaby to arrange: “folders by trade”', 'Demande à Kaby : « des dossiers par métier »') }), h('button', { type: 'submit', className: 'khh-btn' }, kbe('Ask', 'Demander'))) : null)) : null),
        ed && adding && scr ? h(Add, { scr, apps, widgets, wait: faces.list === null, wall, act, chat, close: () => setAdding(false), pickWall: (w) => save({ ...now.current.doc, wall: w }), photo: async (file) => {
          try { const data = await smaller(file); await send({ op: 'photo', data }, () => { setPhoto(Date.now()); save({ ...now.current.doc, wall: 'photo' }) }) } catch (e) { tell(kbe('This picture cannot be read.', 'Cette image ne peut pas être lue.')) }
        } }) : null),
      open ? h('div', { className: 'khh-over', onClick: (e) => { if (e.target === e.currentTarget) setFolder(null) } }, h('div', { className: 'khh-dialog', role: 'dialog', 'aria-modal': true, 'aria-label': nameOf(open) },
        ed ? h('input', { 'aria-label': kbe('Folder name', 'Nom du dossier'), defaultValue: open.name, maxLength: 40, placeholder: kbe('Folder name', 'Nom du dossier'), autoFocus: true, onKeyDown: (e) => { if (e.key === 'Enter') { e.currentTarget.blur(); setFolder(null) } }, onBlur: (e) => { const v = e.target.value.trim(); if (v !== open.name) change(L.rename(now.current.scr, open.id, v), v) } }) : h('h3', null, nameOf(open)),
        h('div', { className: 'khh-inside' }, open.apps.map((id) => h('div', { key: id }, appButton(id, ed ? { disabled: true } : {}), ed ? h('button', { type: 'button', className: 'khh-btn', onClick: () => change(L.outOfFolder(now.current.scr, cols, open.id, id), nameOf({ k: 'app', id }) + kbe(' is out of the folder', ' est sorti du dossier')) }, kbe('Take out', 'Sortir')) : null))),
        h('button', { type: 'button', className: 'khh-btn', autoFocus: !ed, onClick: () => setFolder(null) }, kbe('Close', 'Fermer')))) : null,
      big && !ed ? h('div', { className: 'khh-over', onClick: (e) => { if (e.target === e.currentTarget) setBig(null) } }, h('div', { className: 'khh-dialog wide', role: 'dialog', 'aria-modal': true, 'aria-label': faceOf(big)?.title ?? 'Widget' },
        h(Face, { w: faceOf(big), name: 'Widget' }), h('div', { className: 'khh-row' }, h('button', { type: 'button', className: 'khh-btn', onClick: () => { setBig(null); window.__KB_OPEN__?.({ view: 'tables' }) } }, kbe('Open my Tables', 'Ouvrir mes Tables')), h('button', { type: 'button', className: 'khh-btn main', autoFocus: true, onClick: () => setBig(null) }, kbe('Close', 'Fermer'))))) : null,
      h('div', { className: 'khh-sr', role: 'status' }, live),
      toast ? h('div', { className: 'khh-toast' }, h('span', null, toast.text), toast.undo ? h('button', { type: 'button', onClick: undo }, kbe('Undo', 'Annuler')) : null, h('button', { type: 'button', 'aria-label': kbe('Close', 'Fermer'), onClick: () => setToast(null) }, h(X))) : null)
  }

  /** The panel: widgets in three sizes, apps, wallpaper. Click « Add », or drag the picture to its place. */
  function Add ({ scr, apps, widgets, wait, wall, act, chat, close, pickWall, photo }) {
    const [tab, setTab] = useState('widgets')
    const [q, setQ] = useState('')
    const [sizes, setSizes] = useState({})
    const on = L.appsOn(scr)
    const hit = (name) => plain(name).includes(plain(q.trim()))
    const ws = widgets.filter((w) => hit(w.title)); const as = apps.filter((a) => hit(a.name))
    const data = (it) => ({ 'data-new': JSON.stringify(it) })
    return h('section', { className: 'khh-add', 'aria-label': kbe('Add to the page', 'Ajouter à la page') },
      h('div', { className: 'khh-head' }, h('div', { className: 'khh-row' }, h('h3', null, kbe('Add', 'Ajouter')), h('span', { className: 'khh-gap' }), h('button', { type: 'button', className: 'khh-btn', 'aria-label': kbe('Close', 'Fermer'), onClick: close }, h(X))),
        h(Seg, { of: [['widgets', 'Widgets'], ['apps', 'Apps'], ['wall', kbe('Wallpaper', 'Fond')]], value: tab, pick: setTab, label: kbe('What to add', 'Quoi ajouter') }),
        tab === 'wall' ? null : h('input', { type: 'search', value: q, placeholder: kbe('Search', 'Rechercher'), 'aria-label': kbe('Search', 'Rechercher'), onChange: (e) => setQ(e.target.value) })),
      h('div', { className: 'khh-list' },
        tab === 'widgets' ? h(React.Fragment, null, ws.map((w) => {
          const id = 'w:' + w.id; const s = sizes[id] ?? 'M'; const there = scr.items.some((i) => i.id === id)
          return h('article', { key: id }, h('div', { className: 'khh-preview', ...(there ? {} : data({ id, k: 'widget', s })) }, h(Face, { w })), h('b', null, w.title),
            there ? h('span', { className: 'khh-soft' }, kbe('On the page', 'Sur la page')) : h('div', { className: 'khh-row' }, h(Seg, { of: SIZES.widget, value: s, pick: (v) => setSizes({ ...sizes, [id]: v }), label: kbe('Size', 'Taille') }), h('span', { className: 'khh-gap' }), h('button', { type: 'button', className: 'khh-btn main', 'aria-label': kbe('Add ', 'Ajouter ') + w.title, onClick: () => act.add({ id, k: 'widget', s }) }, kbe('Add', 'Ajouter'))))
        }), wait ? h('p', null, WHY.wait) : widgets.length === 0 ? h('p', null, kbe('You have not kept any widget yet. Ask Kaby for one over your Tables, then press “Keep”: it comes here.', 'Tu n’as pas encore gardé de widget. Demande-en un à Kaby sur tes Tables, puis « Garder » : il arrive ici.')) : null,
        chat ? h('form', { onSubmit: (e) => { e.preventDefault(); const t = String(new FormData(e.currentTarget).get('q')).trim(); if (t !== '') chat(kbe('Make me a widget: ', 'Fais-moi un widget : ') + t) } }, h('label', null, kbe('A widget that does not exist yet', 'Un widget qui n’existe pas encore'), h('input', { name: 'q', autoComplete: 'off', maxLength: 500, placeholder: kbe('My best sales this month', 'Mes meilleures ventes du mois') })), h('button', { type: 'submit', className: 'khh-btn' }, kbe('Ask Kaby', 'Demander à Kaby'))) : null) : null,
        tab === 'apps' ? [as.filter((a) => !a.demo), as.filter((a) => a.demo)].flatMap((l, i) => (l.length === 0 ? [] : [i === 1 ? h('h3', { key: 'demo' }, kbe('Mock-ups, not built yet', 'Maquettes, pas encore développées')) : null, ...l])).filter(Boolean).map((a) => a.id === undefined ? a : h('div', { key: a.id, className: 'khh-line' }, h('span', on.has(a.id) ? {} : data({ id: a.id, k: 'app' }), h(Pic, { app: a })), h('b', null, a.name, a.label ? h('small', null, a.label) : null), on.has(a.id) ? h('span', { className: 'khh-soft' }, kbe('On the page', 'Sur la page')) : h('button', { type: 'button', className: 'khh-btn main', 'aria-label': kbe('Add ', 'Ajouter ') + a.name, onClick: () => act.add({ id: a.id, k: 'app' }) }, kbe('Add', 'Ajouter')))) : null,
        tab === 'wall' ? h(React.Fragment, null, WALLS.map(([k, t]) => h('button', { key: k, type: 'button', className: 'khh-wall', 'aria-pressed': wall === k, onClick: () => { if (wall !== k) pickWall(k) } }, h('span', { className: 'wall-' + k }), h('b', null, t))),
          h('label', { className: 'khh-btn khh-file' }, kbe('Use my photo', 'Mettre ma photo'), h('input', { type: 'file', accept: 'image/*', onChange: (e) => { const [f] = e.target.files; e.target.value = ''; if (f) void photo(f) } }))) : null,
        tab !== 'wall' && q !== '' && (tab === 'apps' ? as : ws).length === 0 ? h('p', null, kbe('Nothing matches.', 'Rien ne correspond.')) : null))
  }
}
