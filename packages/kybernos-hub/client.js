// ═══════════════════════════════════════════════════════
// kybernos-hub — client half: boot beacons, and the Kybernos Suite settings panel.
//
//   1. as soon as it loads → POST {type:'loading'}  (a GUI was served)
//   2. every TICK_MS it reads the page:
//        · DSH's "Failed to load plugins" screen is up → POST {type:'broken',
//          entries:[the bundles it names]} and stop;
//        · otherwise, after ALIVE_AFTER_MS with the page visible → POST
//          {type:'alive'} and stop.
//
// Why read the page: when a bundle fails to activate, DSH still serves a page and
// this client still runs on it. Measured on a real DSH 0.2.0-rc.2 with a
// sabotaged bundle — a bare "page stayed open" timer reported alive on a broken GUI.
// Everything is wrapped: this file must never be the reason a page fails to load.
// ═══════════════════════════════════════════════════════

window.__ModuleLoader__.load(((m) => {
  // A fault here disables this plugin, never the page (AGENTS.md rule 2; test-client-factory-guard.mjs).
  const make = m.factory
  const off = (e) => { try { console.error('[' + m.id + '] load failed: plugin disabled, GUI preserved', e) } catch (e2) { /* no console */ } }
  m.factory = (...given) => {
    try {
      const made = make(...given)
      const start = made.apply
      if (typeof start === 'function') made.apply = function (...ctx) { try { return start.apply(this, ctx) } catch (e) { off(e) } }
      return made
    } catch (e) { off(e); return { apply () { /* disabled after a load error */ } } }
  }
  return m
})({
  id: '@local/kybernos-hub',
  factory: (require) => {
    const NAME = 'kybernos-hub'
    const ROUTE = '/kybernos-hub/beacon'
    const TICK_MS = 2000
    const ALIVE_AFTER_MS = 8000
    const NOM_BUNDLE = /^@[a-z0-9._-]+\/[a-z0-9._-]+$/i

    /**
     * Pure. Reads the text of DSH's failure screen:
     *   "Failed to load plugins\n@local/x\nweb boot: 1 entry did not activate\n@local/x: import failed: …"
     * Returns null when the page is not that screen, else { entrees: [bundle names] }.
     */
    const lireEchec = (texte) => {
      const t = String(texte == null ? '' : texte)
      if (!/^\s*(?:HARNESS\s+)?Failed to load plugins[ \t]*(?:\r?\n|$)/i.test(t)) return null
      const noms = []
      const liste = t.match(/Failed to load plugins\s*\n([\s\S]*?)\n\s*web boot:/i)
      if (liste) for (const l of liste[1].split('\n')) if (NOM_BUNDLE.test(l.trim())) noms.push(l.trim())
      const re = /(@[a-z0-9._-]+\/[a-z0-9._-]+):\s*import failed/gi
      let m
      while ((m = re.exec(t)) !== null) noms.push(m[1])
      return { entrees: [...new Set(noms)].slice(0, 8) }
    }

    const envoyer = (corps) => fetch(ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corps),
      keepalive: true
    }).then((r) => r.json()).catch(() => null)

    // Keep only counters. Never inspect error messages, rejection values or request bodies.
    const watchStartup = () => {
      const counts = {}, paths = new Map(), cleanups = []
      const peak = (key, n) => { counts[key] = Math.min(600000, Math.max(counts[key] || 0, Math.round(n))) }
      const bump = key => peak(key, (counts[key] || 0) + 1)
      const sample = entries => {
        for (const e of entries) {
          if (e.entryType === 'longtask' && e.duration >= 1000) peak('longTaskMs', e.duration)
          if (e.entryType === 'navigation' && e.loadEventEnd >= 5000) peak('loadMs', e.loadEventEnd)
          if (e.entryType !== 'resource' || !['fetch', 'xmlhttprequest'].includes(e.initiatorType)) continue
          try {
            const url = new URL(e.name)
            if (url.origin !== window.location.origin || url.pathname === ROUTE) continue
            if (e.responseStatus >= 400) bump('failedRequests')
            if (e.duration >= 3000) bump('slowRequests')
            if (paths.size >= 256 && !paths.has(url.pathname)) continue
            const n = (paths.get(url.pathname) || 0) + 1
            paths.set(url.pathname, n)
            if (n >= 50) peak('repeatedRequests', n)
          } catch { /* malformed resource timing */ }
        }
      }
      for (const [type, key] of [['error', 'jsErrors'], ['unhandledrejection', 'rejections']]) {
        try {
          const record = () => bump(key)
          window.addEventListener(type, record)
          cleanups.push(() => window.removeEventListener(type, record))
        } catch { /* optional browser API */ }
      }
      for (const type of ['resource', 'longtask', 'navigation']) {
        try {
          if (!window.PerformanceObserver.supportedEntryTypes.includes(type)) continue
          const observer = new window.PerformanceObserver(list => sample(list.getEntries()))
          observer.observe({ type, buffered: true })
          cleanups.push(() => { observer.disconnect() })
        } catch { /* unsupported timing type */ }
      }
      return () => {
        for (const cleanup of cleanups.splice(0)) { try { cleanup() } catch { /* best effort */ } }
        paths.clear()
        return Object.keys(counts).length ? { diagnostics: counts } : {}
      }
    }

    const apply = (ctx) => {
      try {
        ctx.effect(() => {
          let bootId, timer, pending = false, disposed = false, attempts = 0, visible = 0, elapsed = 0
          const finish = watchStartup()
          const resume = () => {
            if (!disposed && document.visibilityState !== 'hidden') {
              document.removeEventListener('visibilitychange', resume)
              timer = setInterval(run, TICK_MS)
            }
          }
          const stop = () => {
            disposed = true
            clearInterval(timer)
            finish()
            if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', resume)
          }
          const tick = async () => {
            if (disposed) return
            elapsed += TICK_MS
            if (elapsed === ALIVE_AFTER_MS) finish()
            if (elapsed >= 30000 && (!bootId || pending)) return stop()
            if (pending) return
            const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
            if (!hidden) visible += TICK_MS
            if (!bootId) return
            const body = typeof document !== 'undefined' && document.body
            const failure = body && !body.querySelector?.('[data-composer-card]') && lireEchec(body.innerText)
            if (!failure && hidden && elapsed >= ALIVE_AFTER_MS && document.addEventListener) {
              clearInterval(timer)
              document.addEventListener('visibilitychange', resume)
              return
            }
            if (!failure && (hidden || visible < ALIVE_AFTER_MS)) return
            pending = true
            const result = await envoyer({ bootId, ...(failure ? { type: 'broken', entries: failure.entrees } : { type: 'alive' }), ...finish() })
            pending = false
            if (result?.ok || result?.error === 'stale-boot' || ++attempts >= 3) stop()
          }
          const run = () => tick().catch(stop)
          timer = setInterval(run, TICK_MS)
          envoyer({ type: 'loading' }).then(r => {
            if (r?.ok && typeof r.bootId === 'string') bootId = r.bootId
            else stop()
          }).catch(stop)
          return stop
        }, 'kybernos-hub: boot beacons')
      } catch (e) { /* the hub is optional: swallow */ }
    }


    // ═══ Suite panel ════════════════════════════════════════════════════════
    // A Settings section "Kybernos Suite": which modules exist (catalogue shipped in
    // this bundle), which are installed (DSH's native plugin manager), switch them,
    // install one (the lifecycle robot, on the host), open a module's own settings.
    // Two views of the same list (grid of cards by family, or one flat list) and a
    // user-defined order, both kept in this browser's localStorage only.
    // Nothing here may stop the boot beacon above: every entry point is wrapped.

    const lang = () => {
      try {
        const l = window.__KB_LANG_RESOLVE__ && window.__KB_LANG_RESOLVE__()
        const s = String(l || '')
        // French only when the resolved language IS French (the 'kybernos' default
        // or a fr base); every other language — translated (es…) or not — gets
        // English, never French.
        return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
      } catch (e) { return 'en' }
    }
    const kt = (fr, en) => (lang() === 'fr' ? fr : en)
    // A plugin of the registry in the page's language: it sends the English name and description, and the French ones when the plugin has them (M.19).
    const enFrancais = (p) => (p !== null && typeof p === 'object' && lang() === 'fr' ? Object.assign({}, p, { name: p.nameFr || p.name, description: p.descriptionFr || p.description }) : p)
    // A [fr, en] row whose sentences are built from a value (a version, an error code): the French is the first argument of a pair helper,
    // so it sits in a dictionary like every other row.
    const pair = (fr, en) => [fr, en]
    const rawLang = () => { try { return window.__KB_LANG_RESOLVE__ ? window.__KB_LANG_RESOLVE__() : '' } catch (e) { return '' } }

    // ── The link of a help card to its article, and the first-visit animation of a page ──────────────────────────────
    // The help site answers in these languages (the footer menu's « Help » picks the same way); the French of the product is « kybernos ».
    const HELP_LANGS = ['en', 'fr', 'zh-cn', 'ar']
    const HELP_ADRESSE = /^https:\/\/help\.kybernos\.app\/(\{lang\}\/)?[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*){0,3}\/?$/
    /** Pure. The help site's language for a DSH language (« kybernos » is the French of the product): never French by default. */
    const langueDuSite = (code) => {
      let l = String(code == null ? '' : code).toLowerCase().replace(/_/g, '-')
      if (l === 'kybernos') l = 'fr'
      if (l === 'zh' || l === 'zh-hans' || l.indexOf('zh-hans-') === 0) return 'zh-cn'
      if (HELP_LANGS.indexOf(l) >= 0) return l
      const base = l.split('-')[0]
      return base !== 'zh' && HELP_LANGS.indexOf(base) >= 0 ? base : 'en'
    }
    /** Pure. The address a card links to, or null when the field is not an address on the help site (the catalogue is data: a card never links anywhere else). */
    const adresseAide = (url, code) => (typeof url === 'string' && HELP_ADRESSE.test(url) ? url.replace('{lang}', langueDuSite(code)) : null)
    /**
     * Pure. Which edge of the button a help card hangs from: `end` (the card runs back from the button's end edge) unless that leaves the
     * visible box by less than 16 px, then `start`. `box` is the window narrowed by every ancestor that clips (the page's own area, which
     * ends at the sidebar), `r` the button's rectangle, `w` the card's width.
     */
    const coteDeLaCarte = (r, box, w, rtl) => ((rtl ? r.left + w <= box.right - 16 : r.right - w >= box.left + 16) ? 'end' : 'start')
    /**
     * Pure. How far a card that hangs from its start edge is pulled back so it stays in the visible box when neither edge has room (a narrow window, the button in
     * the middle of the page): 0 when it fits, else a negative offset of its start edge, never past the box's own start edge (16 px of margin, as everywhere).
     */
    const decalageDeLaCarte = (r, box, w, rtl) => {
      const sortie = rtl ? (r.right - w) - (box.left + 16) : (box.right - 16) - (r.left + w)
      const borne = rtl ? r.right - box.right + 16 : box.left + 16 - r.left
      return Math.round(Math.max(Math.min(0, borne), Math.min(0, sortie)))
    }
    /**
     * Pure. Whether the card is DOCKED in the free margin beside the page instead of hanging from its button (V1-23: the popover lay on the very controls it explains).
     * `col` is the rectangle of the page's own column (the Settings pages are 720 px wide and leave a margin on their right, whatever the place of the button in them), or
     * null for a button that is not on a Settings page (a title row of the main views: its margin is the page, it hangs as before). Docked only in a window of 1400 px or
     * more, and when the 340 px card, 28 px from the column, fits in the visible box with 16 px to spare. Right to left mirrors it.
     */
    const CARTE_AMARREE = { largeur: 340, ecart: 28, fenetre: 1400 }
    /**
     * Pure. The tallest a help card may be: what the window leaves under its top edge, 16 px kept at the bottom. A docked card starts level with its button (`r.top`),
     * a hanging one 8 px under it (`r.bottom + 8`). Never under 240 px (a button near the foot of a short window: the card then scrolls as a whole, as it must).
     * It replaced a fixed 560 px box (recette 2026-12-11: 21 of 26 Settings cards hid up to 266 px of text behind a scrollbar of their own while the window had room).
     */
    const hauteurDeLaCarte = (r, side, fenetreH) => Math.max(240, Math.floor(fenetreH - (side === 'dock' ? r.top : r.bottom + 8) - 16))
    // Pure. How far a docked card rises above its button (0 or less) so that its whole text fits in the window: it sits in the margin beside the page, over
    // nothing, so it may start higher than the button, never above 12 px from the window's top (recette 2026-12-11, M.1: a card opened low was cut).
    const leveeDeLaCarte = (haut, contenu, fenetreH) => Math.min(0, Math.round(Math.max(12 - haut, fenetreH - 16 - haut - contenu)))
    const carteAmarree = (col, box, rtl, fenetre) => col !== null && col !== undefined && col.right > col.left && fenetre >= CARTE_AMARREE.fenetre &&
      (rtl ? col.left - CARTE_AMARREE.ecart - CARTE_AMARREE.largeur >= box.left + 16 : col.right + CARTE_AMARREE.ecart + CARTE_AMARREE.largeur <= box.right - 16)
    /**
     * The rectangle of the column of the Settings page a button sits in, or null: the outermost box drawn under the section DSH draws the page in. Not simply its direct child:
     * from DSH 0.2.3-alpha.4 each slot entry is wrapped in a `display:contents` anchor that draws no box (a rect of zeros), which docked every card at the window's edge, under
     * the Settings menu (golden recette M.1, 2026-12-09). A wrapper without a box is skipped; a chain with no box at all gives null (the card then hangs from its button).
     */
    const colonneDeLaPage = (el) => {
      try {
        const section = el.closest('[data-slot="settings.section"]')
        if (section === null) return null
        let col = null
        let p = el
        for (; p !== null && p !== undefined && p !== section; p = p.parentElement) {
          const b = p.getBoundingClientRect()
          if (b.right > b.left) col = b
        }
        return p === section ? col : null
      } catch (e) { return null }
    }
    /** The part of the window an element can show in: the window, narrowed by each ancestor that clips its overflow. */
    const boiteVisible = (el) => {
      let box = { left: 0, right: window.innerWidth }
      try {
        for (let p = el.parentElement; p !== null && p !== document.body; p = p.parentElement) {
          if (/(auto|hidden|scroll|clip)/.test(window.getComputedStyle(p).overflowX)) { const b = p.getBoundingClientRect(); box = { left: Math.max(box.left, b.left), right: Math.min(box.right, b.right) } }
        }
      } catch (e) { /* the window alone */ }
      return box
    }
    // ── The animation on a page of DSH itself ────────────────────────────────────────────────────────────────────────
    // A few Settings pages are DSH's own (« Agent presets »): no plugin draws them, so the animation cannot be put in their code. It is
    // drawn into a host node made right after the page's introduction paragraph, through a portal, when the open Settings cell is that
    // page. The page is known by the React key of the cell (« agent-presets »), the same in every language, never by its words. Nothing
    // here may throw: a shell that no longer looks like this simply gets no animation.
    const NATIVE_SEL = { cell: 'button[class*="navCell"][aria-current="true"]', intro: '[data-slot="settings.section"] p[class*="_intro"]', section: '[data-slot="settings.section"]', host: '[data-kb="native-intro-host"]', title: '[data-slot="settings.section"] :is(h2[class*="_title"],h2[class*="_heading"])', head: '[data-kb="native-head-host"]' }
    // DSH's own Settings pages that carry the help. The key is the React key of the nav cell (the section id, the same in every
    // language), measured in the engine's client bundles on 2026-10-21: models, plugins (Built-in plugins), plus Agent presets,
    // which also has an animated introduction. A page whose markup changes simply gets no pill: never a broken button.
    // Appearance is NOT here (and is no page any more: the light / dark mode is on the Theme page, which draws its own pill).
    // General joined on 2026-12-09 (golden recette M.1): without a « ? » of its own, the first one on the page was the Sessions card of the « Kybernos Settings » block.
    const NATIVE_PAGES = ['agent-presets', 'models', 'plugins', 'general']
    /** The React key of a DOM node (the id of the Settings section a cell stands for), or null. */
    const nativeKeyOf = (el) => {
      try {
        const name = Object.keys(el).find((x) => x.indexOf('__reactFiber$') === 0)
        const key = name === undefined ? null : el[name].key
        return typeof key === 'string' ? key : null
      } catch (e) { return null }
    }
    /**
     * The engine's own pages (Agent presets, Models, Built-in plugins) say « DSH » in sentences that are not written in any plugin (« Creator mode to add capabilities to DSH »).
     * The text is not ours to edit, so the word is replaced in what is drawn, on the open native page only: a text node of that page's section, never code, a field or a
     * script. It is the plain-word rule of the other screens (the person has a Kybernos, not a DSH). Idempotent, and a text the page draws again is rewritten again by the
     * next look. No state, nothing stored; a shell that no longer looks like this is left as it is.
     */
    const plainNativeWords = (doc) => {
      try {
        if (typeof doc.createTreeWalker !== 'function') return 0
        const section = doc.querySelector(NATIVE_SEL.section)
        if (section === null || section === undefined) return 0
        const walker = doc.createTreeWalker(section, 4)
        const found = []
        for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
          const v = n.nodeValue
          if (typeof v === 'string' && /\bDSH\b/.test(v)) found.push(n)
        }
        let changed = 0
        for (const n of found) {
          const p = n.parentElement
          if (p !== null && p !== undefined && typeof p.closest === 'function' && p.closest('code,pre,textarea,input,script,style') !== null) continue
          n.nodeValue = n.nodeValue.replace(/\bDSH\b/g, 'Kybernos')
          changed += 1
        }
        return changed
      } catch (e) { return 0 }
    }
    // The engine's own access menu names each level without a word on what it allows (R23-38): the sentence is added under the name, by CSS from an attribute, so the engine's text stays as it is.
    const ACCESS_NOTES = {
      'read only': ['Kaby lit, sans rien modifier.', 'Kaby reads, and changes nothing.'], 'lecture seule': 'read only',
      'workspace write': ['Kaby modifie les fichiers du dossier choisi, et demande pour le reste.', 'Kaby changes the files of the chosen folder, and asks for the rest.'], 'écriture dans l’espace de travail': 'workspace write',
      'full access': ['Kaby peut tout modifier sur cet ordinateur.', 'Kaby can change anything on this computer.'], 'accès complet': 'full access',
      'auto review': ['Une IA vérifie chaque action et te demande ton accord pour celles qu’elle refuse.', 'An AI checks each action and asks you about the ones it refuses.']
    }
    // Agent modes kept for the machinery (older chats, worker and Kaby MCP tasks): only the Creator display lists them (R23-37, R23-78). In the other displays a chat already on one of them still shows its name.
    const INNER_MODES = ['Standard mode (older chats)', 'Code Worker', 'Kaby MCP']
    // The engine's labels of the chat list (read aloud, or shown on hover) still call a chat a session: one word for a chat, everywhere (R23-46). French and English; another language keeps the engine's words.
    const CHAT_LABELS = [
      [/^(?:Nouvelle séance|New session)$/i, { fr: 'Nouveau chat', en: 'New chat' }], [/^(?:Nouvelle séance dans|New session in) (.+)$/i, { fr: 'Nouveau chat dans $1', en: 'New chat in $1' }],
      [/^(?:Actions de session pour|Session actions for) (.+)$/i, { fr: 'Actions du chat $1', en: 'Actions of the chat $1' }], [/^(?:Séances|Sessions)$/i, { fr: 'Chats', en: 'Chats' }],
      [/^(?:Rechercher des sessions|Search sessions)$/i, { fr: 'Rechercher un chat', en: 'Search chats' }], [/^(?:Séance d['’]archivage|Archive session)$/i, { fr: 'Archiver le chat', en: 'Archive chat' }],
      [/^(?:Épingler la session|Pin session)$/i, { fr: 'Épingler le chat', en: 'Pin chat' }], [/^(?:Désépingler la session|Unpin session)$/i, { fr: 'Désépingler le chat', en: 'Unpin chat' }],
    ]
    /** Marks the open engine menus: a note under each access level, and the inner agent modes. Idempotent; a menu it does not know is left alone. Returns how many marks it wrote. */
    const markEngineMenus = (doc) => {
      try {
        let n = 0
        // The engine's French calls a terminal « une borne »: the word of every other page is written instead.
        for (const el of doc.querySelectorAll('[data-sidebar-right-guide-entry="terminal"] span')) {
          for (const t of el.childNodes) if (t.nodeType === 3 && t.nodeValue === 'Nouvelle borne') { t.nodeValue = 'Nouveau terminal'; n += 1 }
        }
        for (const el of doc.querySelectorAll('[data-slot^="sidebar"] :is([aria-label],[title])')) {
          for (const attr of ['aria-label', 'title']) {
            const v = el.getAttribute(attr)
            const rule = typeof v === 'string' ? CHAT_LABELS.find(([re]) => re.test(v)) : undefined
            if (rule === undefined) continue
            const said = v.replace(rule[0], kt(rule[1].fr, rule[1].en))
            if (said !== v) { el.setAttribute(attr, said); n += 1 }
          }
        }
        for (const el of doc.querySelectorAll('[role="menuitem"] [class*="_itemLabel"]')) {
          const name = el.querySelector('[class*="_itemName"]')
          if (name !== null) {
            const about = el.querySelector('[class*="_itemDesc"]')
            for (const t of about !== null && about !== undefined && about.childNodes ? about.childNodes : []) if (t.nodeType === 3 && /\bDSH\b/.test(t.nodeValue)) { t.nodeValue = t.nodeValue.replace(/\bDSH\b/g, 'Kybernos'); n += 1 }
            const item = el.closest('[role="menuitem"]')
            if (item !== null && INNER_MODES.indexOf(String(name.textContent).trim()) >= 0 && item.getAttribute('data-kb-inner-mode') !== '1') { item.setAttribute('data-kb-inner-mode', '1'); n += 1 }
            continue
          }
          let note = ACCESS_NOTES[String(el.textContent).replace(/\s*EXP$/, '').trim().toLowerCase().replace(/'/g, '’')]
          if (typeof note === 'string') note = ACCESS_NOTES[note]
          if (!Array.isArray(note)) continue
          const said = kt(note[0], note[1])
          if (el.getAttribute('data-kb-note') !== said) { el.setAttribute('data-kb-note', said); n += 1 }
        }
        return n
      } catch (e) { return 0 }
    }
    /** The place of the « ? » on the open native page: a span put inside the page's own title, right after its text (made when it is not there yet), or null when the page has no title of that kind. */
    const findNativeHead = (doc) => {
      try {
        const title = doc.querySelector(NATIVE_SEL.title)
        if (title === null || title === undefined) return null
        const have = title.querySelector(NATIVE_SEL.head)
        if (have !== null && have !== undefined) return have
        const el = doc.createElement('span')
        el.setAttribute('data-kb', 'native-head-host')
        el.className = 'kbhp-nhead'
        title.appendChild(el)
        return el
      } catch (e) { return null }
    }
    /**
     * The hosts on the open native page: `{ key, head, el }`, or null (another page, or a page not drawn yet). `head` is where the « ? » goes (findNativeHead); `el` is the host of the
     * animation, a node made right after the page's introduction paragraph when the page has an animation, and kept as the place of the « ? » too when the page has no title to put it in
     * (an older shell): the button is then on the right of its own row, as it was.
     */
    const findNativeHost = (doc) => {
      try {
        const key = nativeKeyOf(doc.querySelector(NATIVE_SEL.cell))
        if (key === null || NATIVE_PAGES.indexOf(key) < 0) return null
        const head = findNativeHead(doc)
        const content = nativeContent(key)
        const wantsHost = head === null || (content !== null && content.intro !== undefined)
        if (!wantsHost) {
          // A host made before the title was drawn would stay as an empty block: take it away.
          const stale = doc.querySelector(NATIVE_SEL.host)
          if (stale !== null && stale !== undefined && typeof stale.remove === 'function') stale.remove()
          return { el: null, head, key }
        }
        const have = doc.querySelector(NATIVE_SEL.host)
        if (have !== null && have.getAttribute('data-native') === key) return { el: have, head, key }
        const intro = doc.querySelector(NATIVE_SEL.intro)
        const el = doc.createElement('div')
        el.setAttribute('data-kb', 'native-intro-host')
        el.setAttribute('data-native', key)
        // After the page's introduction paragraph when it has one (Agent presets, Models, Built-in plugins); otherwise at the top of
        // the section (Appearance has no intro paragraph), where the row is right-aligned by CSS like the others.
        if (intro !== null) intro.insertAdjacentElement('afterend', el)
        else {
          const section = doc.querySelector(NATIVE_SEL.section)
          if (section === null) return null
          section.insertBefore(el, section.firstChild)
        }
        return { el, head, key }
      } catch (e) { return null }
    }
    /** What the animation of a native page says: the card of its button (a page of the core bundle) and its own animation. */
    const nativeContent = (key) => {
      // The DSH pages that carry a help card only (their animated introduction is not written): the card itself is a page of
      // `kybernos-plugin/help.json`, published with the catalogue like the others (see construireAide).
      const CARD = { models: 'models', plugins: 'plugins', general: 'general' }
      if (CARD[key] !== undefined) return { help: { id: 'kybernos-plugin', page: CARD[key] } }
      if (key !== 'agent-presets') return null
      return {
        help: { id: 'kybernos-plugin', page: 'presets' },
        intro: {
          id: 'kybernos-plugin-presets',
          title: kt('Les presets d’agent en trois étapes', 'Agent presets in three steps'),
          caption: kt('Un preset est choisi parmi ceux livrés, ou écrit avec l’aide de l’agent, puis utilisé pour une nouvelle tâche.', 'A preset is picked from the built-in ones, or written with the agent’s help, then used for a new task.'),
          steps: [
            { t: kt('Connais les modes', 'Know the modes'), b: kt('Standard pour le quotidien, Créateur pour ajouter des fonctions à Kybernos : chacun a ses outils et ses habitudes.', 'Standard for everyday tasks, Creator to add features to Kybernos: each has its own tools and habits.') },
            { t: kt('Crée le tien', 'Create your own'), b: kt('Demande de l’aide à l’agent (le bouton en bas de la page) : il t’interroge, puis écrit le preset.', 'Ask the agent for help (the button at the bottom of the page): it asks you questions, then writes the preset.') },
            { t: kt('Lance une tâche avec', 'Start a task with it'), b: kt('Choisis le preset à la nouvelle tâche. Celui marqué « Nouvelle tâche par défaut » sert quand tu ne choisis pas.', 'Pick the preset when you start a task. The one marked “New task default” is used when you do not choose.') }
          ],
          mock: { bar: kt('Préréglages d\'agent', 'Agent presets'), rows: [kt('Mode standard', 'Standard mode')], hot: kt('Mon preset', 'My preset'), states: [kt('À créer', 'To create'), kt('L’agent écrit…', 'The agent writes…'), kt('Prêt', 'Ready')], actions: [kt('Créer avec l’agent', 'Create with the agent'), kt('Écriture…', 'Writing…'), kt('Utiliser', 'Use')] }
        }
      }
    }
    const INTRO_SEEN_MS = 8000 // on screen this long once: the animation has had its first visit and does not come back by itself
    const introKey = (id) => 'kybernos.help.intro.' + id
    /** Pure. Does the animation of a page open now? Yes until the person closed it, or it has been on screen once for a while. A storage that fails says yes. */
    const introOuverte = (store, key, phone) => { if (phone === true) return false; try { const v = store.getItem(key); return v !== 'closed' && v !== 'seen' } catch (e) { return true } }
    /** The phone layer's own condition (kybernos-mobile/mobile.css). On a phone the animation is not on the page by itself: the page leads with its list, and the « ? » card replays it. */
    const onPhone = () => { try { return window.matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse)').matches === true } catch (e) { return false } }

    /** Pure. "1.2.0" vs "1.10.0" → -1 | 0 | 1. Non-numeric parts compare as 0. */
    const comparerVersions = (a, b) => {
      const p = (v) => String(v == null ? '' : v).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0)
      const x = p(a)
      const y = p(b)
      for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] || 0) - (y[i] || 0)
        if (d !== 0) return d < 0 ? -1 : 1
      }
      return 0
    }

    /** Pure. The native manager answers { ok, value } over Remote, or the bare array. */
    const deballer = (reponse) => {
      if (Array.isArray(reponse)) return reponse
      if (reponse != null && reponse.ok === true && Array.isArray(reponse.value)) return reponse.value
      return null
    }
    /** Pure. Prefer the live plugin-manager list; fall back to the host-read profile list when RPC failed (V2-B1/V8-B4). */
    const resoudreBundles = (rpcBundles, profilBundles) => {
      if (Array.isArray(rpcBundles)) return rpcBundles
      if (Array.isArray(profilBundles)) return profilBundles
      return null
    }

    // ── Browser Use and Computer Use ────────────────────────────────────────────────────────────────────────────────────
    // Two abilities of the engine, not modules: no bundle, a row of the profile that the core's route switches (`/kybernos/tools/*`), or the Vault's for Browser Use when the
    // Vault is there (its Chrome is the one the assistant drives). They sit in the list with the modules, with the same card, row, page and switch.
    const OUTILS = [
      { id: 'browser-use', titre: 'Browser Use', glyphe: 'globe', famille: 'base', maturite: 'beta', socle: false,
        promesse: { fr: 'Kaby va sur le web pour toi, dans un Chrome à part : ouvrir une page, la lire, cliquer, remplir un formulaire.', en: 'Kaby goes on the web for you, in a Chrome of its own: open a page, read it, click, fill in a form.' },
        points: [
          { fr: 'Tu regardes sa page en direct dans le volet de droite, onglet Browser, et tu prends la main en cliquant dedans.', en: 'You watch its page live in the right pane, Browser tab, and take over by clicking in it.' },
          { fr: 'Kaby n’y lit ni tes fichiers ni tes mots de passe, et te demande avant de payer, d’envoyer ou de supprimer.', en: 'Kaby reads neither your files nor your passwords there, and asks you before it pays, sends or deletes.' },
          { fr: 'Avec le Coffre allumé, il se connecte à tes sites sans voir tes mots de passe.', en: 'With the Vault on, it signs in to your sites without seeing your passwords.' }
        ],
        bon: { fr: 'Éteins-le quand tu n’en as pas besoin : ses outils allongent chaque message envoyé au modèle.', en: 'Switch it off when you do not need it: its tools make every message to the model longer.' } },
      { id: 'computer-use', titre: 'Computer Use', glyphe: 'pc', famille: 'base', maturite: 'beta', socle: false,
        promesse: { fr: 'Kaby se sert des apps de ce Mac, un geste contrôlé à la fois.', en: 'Kaby uses the apps of this Mac, one checked step at a time.' },
        points: [
          { fr: 'Kaby te demande avant d’envoyer, de supprimer ou de payer.', en: 'Kaby asks you before it sends, deletes or pays.' },
          { fr: 'Le Mac demande deux autorisations : Accessibilité et Enregistrement de l’écran (Réglages système › Confidentialité).', en: 'The Mac asks for two permissions: Accessibility and Screen Recording (System Settings › Privacy).' }
        ],
        bon: { fr: 'Il ne marche qu’avec le garde-fou de Kybernos.', en: 'It only runs with Kybernos’ security guard.' } }
    ]
    /**
     * Pure. The two cards, from what the routes say (`tools`: /kybernos/tools/state, `coffre`: /kybernos-vault/browser/status; null when a route is not there).
     * `outil` is what the page shows: 'active' | 'off' | 'available' (its package is not in the profile) | 'indispo' (not on this computer); `bloque` ([fr, en]) says why the switch cannot go on.
     */
    const modulesOutils = (tools, coffre) => {
      if (tools === null || tools === undefined || !Array.isArray(tools.entries)) return []
      return OUTILS.map((o) => {
        const e = tools.entries.find((x) => x.id === o.id)
        if (e === undefined) return null
        const pilotes = Array.isArray(e.drivers) ? e.drivers : []
        const pilote = pilotes.find((d) => (e.driver ? d.id === e.driver : d.isDefault === true))
        const present = e.builtin === true || (e.installed === true && pilote !== undefined && pilote.installed === true)
        const actif = present && e.mounted === true && e.disabled !== true
        const parCoffre = o.id === 'browser-use' && coffre !== null && coffre !== undefined && coffre.ok === true && pilote !== undefined && pilote.isDefault === true
        const bloque = e.supported === false ? pair('Sur Mac seulement', 'Mac only')
          : actif ? null
            : e.blocked === 'guard' ? pair('Allume d’abord le garde-fou (kybernos-guard).', 'Switch the security guard (kybernos-guard) on first.')
              : e.blocked === 'driver' ? pair('Cette version de Kybernos ne le propose pas.', 'This version of Kybernos does not have it.')
                : parCoffre && coffre.browser && coffre.browser.chromeFound === false ? pair('Installe d’abord Google Chrome sur cet ordinateur.', 'Install Google Chrome on this computer first.')
                  : e.mounted === true && e.canSwitch !== true ? pair('Son réglage a été écrit à la main dans le profil : change-le là.', 'Its setting was written by hand in the profile: change it there.') : null
        return { ...o, nom: 'outil:' + o.id, outil: e.supported === false ? 'indispo' : !present ? 'available' : actif ? 'active' : 'off', bloque, parCoffre, monte: e.mounted === true, profil: tools.profile }
      }).filter((m) => m !== null)
    }
    /** Pure. The sites typed in the field, one list: commas, spaces or lines between them, each once. */
    const listeSites = (texte) => Array.from(new Set(String(texte || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => x !== '')))

    /** Pure. Is this the locked card of something in development? Locked unless a developer switched it on by command (`voulu`), or the profile still runs its bundle. */
    const verrouillee = (m, bundle) => m.experimental === true && m.voulu !== true && !(bundle != null && bundle.enabled === true)
    /** Pure. On this machine: a bundle the profile holds, or a switch of the core (no bundle) that is on. */
    const estInstalle = (m, installes) => (m.outil !== undefined ? m.outil === 'active' || m.outil === 'off' : m.fonction === true ? m.voulu === true : installes.has(m.nom) && !verrouillee(m, installes.get(m.nom)))
    /** Pure. Can be installed from here: not on this machine, not locked, and something there is to install. */
    const estDisponible = (m, installes) => m.outil !== undefined ? m.outil === 'available' : m.fonction !== true && !installes.has(m.nom) && !verrouillee(m, null)
    /** Pure. Does this entry come from the signed release? A module only this copy knows, and a part of the core, never do. */
    const signe = (m, source) => source === 'signe' && m.local !== true && m.fonction !== true && m.outil === undefined

    /**
     * Pure. The state a card shows:
     *   busy · pending · experimental · available · safe · update · active · off · indispo (an ability this computer cannot have)
     */
    const etatCarte = ({ module: m, bundle, occupe, enAttente, securite }) => {
      if (occupe === true) return 'busy'
      if (enAttente === true) return 'pending'
      if (m.outil !== undefined) return m.outil
      if (verrouillee(m, bundle)) return 'experimental'
      if (m.fonction === true) return 'active'
      if (bundle == null) return 'available'
      if (securite === true && m.socle !== true && bundle.enabled !== true) return 'safe'
      if (typeof bundle.version === 'string' && comparerVersions(bundle.version, m.version) < 0) return 'update'
      return bundle.enabled === true ? 'active' : 'off'
    }

    /** Pure. The title a module shows: its human name, the id when the catalogue has none. */
    const titreDe = (m) => (m !== null && m !== undefined && typeof m.titre === 'string' && m.titre !== '' ? m.titre : String(m.id))

    /**
     * Pure. The maturity chip of a module: `{ cle, libelle, aide }` (`libelle` and `aide` are [fr, en] pairs), or null for a stable module (the catalogue then carries no `maturite`).
     * Anything but 'alpha' or 'beta' is read as stable: a tag this page does not know is never drawn. A module in development (`experimental`) shows that instead.
     */
    const etapeModule = (m) => {
      // In development says more than any maturity tag, and stays on the card once a developer has switched it on.
      if (m !== null && m !== undefined && m.experimental === true) return { cle: 'experimental', libelle: pair('Expérimental', 'Experimental'), aide: pair('En développement : un développeur peut l’allumer.', 'In development: a developer can switch it on.') }
      const v = m !== null && m !== undefined ? m.maturite : undefined
      if (v === 'alpha') return { cle: 'alpha', libelle: pair('Alpha', 'Alpha'), aide: pair('Alpha : en construction, il peut changer ou casser.', 'Alpha: still being built, it may change or break.') }
      if (v === 'beta') return { cle: 'beta', libelle: pair('Bêta', 'Beta'), aide: pair('Bêta : il fonctionne, on le peaufine encore.', 'Beta: it works, we are still polishing it.') }
      return null
    }

    /** Pure. What a screen reader says for a module's switch: the action and the module's title (« Turn off Slides »), never the package id. */
    const libelleInterrupteur = (actif, m) => (actif ? kt('Désactiver ', 'Turn off ') : kt('Activer ', 'Turn on ')) + titreDe(m)

    /** Pure. Is the installed DSH inside the range the suite was tested on? `compat` = the maintenance payload's
     *  { min, max, horsZone } (null when unknown). 'ok' | 'hors' | 'inconnu'. */
    const verdictCompat = (compat) => {
      if (compat === null || compat === undefined) return 'inconnu'
      return compat.horsZone === true ? 'hors' : 'ok'
    }

    /** Pure. Does this module have an update to offer? A locked card offers nothing, whatever its switched-off bundle holds. */
    const aMettreAJour = (m, b) => b !== undefined && typeof b.version === 'string' && comparerVersions(b.version, m.version) < 0 && !verrouillee(m, b)

    /** Pure. Lower case, accents and curly apostrophes folded: what the searches compare. */
    const foldSearch = (v) => String(v === null || v === undefined ? '' : v).toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[’‘]/g, "'")
    const searchWords = (v) => foldSearch(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    const hasAllWords = (text, terms) => { const hay = foldSearch(text); return terms.every((w) => hay.indexOf(w) >= 0) }
    /** Pure. An empty search matches everything; otherwise every typed word must be in the text. */
    const matchesSearch = (text, query) => {
      if (String(query === null || query === undefined ? '' : query).trim() === '') return true
      const terms = searchWords(query)
      return terms.length > 0 && hasAllWords(text, terms)
    }

    /** Pure. Filter + search. `filtre` is all | featured | installed | available | updates; `famille` ('' = every family).
     *  It keeps the order it is given, except Featured, which follows the catalogue's rank (`vedette`). `installes` is a
     *  Map name → bundle. */
    /** Pure. A module of plumbing (`technique`, from `suite.technical`) the list keeps out of sight while technical modules are hidden. */
    const estTechnique = (m) => m !== null && m !== undefined && m.technique === true
    /** Pure. The modules a person sees in the counts and in « All »: every module once technical ones are shown, the others otherwise. */
    const modulesVus = (modules, techniques) => techniques === true ? modules : modules.filter((m) => !estTechnique(m))
    const filtrer = ({ modules, filtre, requete, installes, famille, techniques }) => {
      const searching = String(requete || '').trim() !== ''
      const out = modules.filter((m) => {
        if (famille !== undefined && famille !== '' && m.famille !== famille) return false
        // A technical module stays out of sight unless technical modules are shown, a search names it, or it has an update waiting.
        if (estTechnique(m) && techniques !== true && !searching && filtre !== 'updates') return false
        const promesse = m.promesse || {}
        if (!matchesSearch([m.id, titreDe(m), promesse.fr, promesse.en].join(' '), requete)) return false
        const b = installes.get(m.nom)
        if (filtre === 'featured') return typeof m.vedette === 'number' && !verrouillee(m, b)
        if (filtre === 'installed') return estInstalle(m, installes)
        if (filtre === 'available') return estDisponible(m, installes)
        if (filtre === 'updates') return aMettreAJour(m, b)
        return true
      })
      return filtre === 'featured' ? out.slice().sort((x, y) => x.vedette - y.vedette) : out
    }

    /** Pure. Folds the members of a group (`groupe`, from `suite.group`) into one entry { groupe, membres } at the place of the first one
     *  shown (owner decision 2026-12-07, « Kybernos Essentials »). `membres` are all the group's modules, technical ones included, so the
     *  card counts what the group holds. Nothing folds while a search or a family narrows the list, nor in Featured or Updates: there the
     *  member's own card answers. A catalogue with no groups (an older copy) is left as it is. */
    const regrouper = ({ visibles, modules, groupes, filtre, requete, famille }) => {
      if (!Array.isArray(groupes) || groupes.length === 0) return visibles
      if (String(requete || '').trim() !== '' || (famille !== undefined && famille !== '') || filtre === 'featured' || filtre === 'updates') return visibles
      const connus = new Map(groupes.map((g) => [g.id, g]))
      const faits = new Set()
      const out = []
      for (const m of visibles) {
        const g = typeof m.groupe === 'string' ? connus.get(m.groupe) : undefined
        if (g === undefined) { out.push(m); continue }
        if (faits.has(g.id)) continue
        faits.add(g.id)
        out.push({ groupe: g, membres: (modules || visibles).filter((x) => x.groupe === g.id) })
      }
      return out
    }
    /** Pure. Is this entry of the list a group (from regrouper) rather than a module? */
    const estGroupe = (e) => e !== null && e !== undefined && Array.isArray(e.membres)

    // ── Plugins made by other people: the Plugins segment of the Suite page ──────────────────────────────────────────────
    // What the registry (packages/kybernos-registry) reads from what DSH's own plugin manager installed. Nothing here installs or
    // switches anything: the switch, the install and the removal are DSH's (scope.remote.pluginManager); the page only asks for them.
    // KB-PLUGINS-PURE-BEGIN
    /** What each extension point is called to a person; a point nobody here knows is shown by its id. [fr, en]. */
    const POINTS_PLUGIN = { 'kybernos/core#domain-pack': pair('Domaine de travail', 'Field of work') }
    const NIVEAUX_PLUGIN = { local: pair('Local', 'Local'), unlisted: pair('Non listé', 'Unlisted'), community: pair('Communauté', 'Community') }
    const NIVEAUX_AIDE = {
      local: pair('Un dossier de cet ordinateur. Kybernos ne le met jamais à jour.', 'A folder on this computer. Kybernos never updates it.'),
      unlisted: pair('Installé depuis npm ou GitHub : pas de signature, pas relu par Kybernos.', 'Installed from npm or GitHub: no signature, not reviewed by Kybernos.'),
      community: pair('Signé par son auteur. Pas relu par Kybernos.', 'Signed by its author. Not reviewed by Kybernos.')
    }
    /** Pure. What a plugin is, in a word: the field of work it adds, else data or code. [fr, en]. */
    const genrePlugin = (p) => {
      for (const e of (Array.isArray(p.extends) ? p.extends : [])) if (POINTS_PLUGIN[e.point] !== undefined) return POINTS_PLUGIN[e.point]
      return p.kind === 'code' ? pair('Code', 'Code') : pair('Données', 'Data')
    }
    const niveauPlugin = (p) => NIVEAUX_PLUGIN[p.level] || NIVEAUX_PLUGIN.unlisted
    const niveauAide = (p) => NIVEAUX_AIDE[p.level] || NIVEAUX_AIDE.unlisted
    const ETATS_PLUGIN = {
      ok: ['ok', pair('Actif', 'Active'), false],
      disabled: ['off', pair('Désactivé', 'Off'), false],
      'needs-consent': ['warn', pair('Attend ton accord', 'Needs your OK'), true],
      'needs-kybernos': ['off', pair('Demande une Kybernos plus récente', 'Needs a newer Kybernos'), true],
      'needs-dsh': ['off', pair('Demande une autre version de Kybernos', 'Needs another version of Kybernos'), true],
      'missing-dependency': ['off', pair('Demande un autre plugin', 'Needs another plugin'), true],
      'incompatible-point': ['bad', pair('Incompatible', 'Incompatible'), true],
      revoked: ['bad', pair('Désactivé par Kybernos', 'Disabled by Kybernos'), true],
      invalid: ['bad', pair('Illisible', 'Can’t be read'), true]
    }
    /**
     * Pure. The state a plugin's card shows: `ton` (ok | warn | off | bad), `libelle` [fr, en], `attention` (listed under « Needs attention »),
     * `interrupteur` (DSH lists it as a bundle, so its switch is DSH's and works) and `actif` (the switch's position).
     */
    const etatPlugin = (p, bundle) => {
      const e = ETATS_PLUGIN[p.status] || ['off', pair(String(p.status), String(p.status)), true]
      return { ton: e[0], libelle: e[1], attention: e[2], interrupteur: bundle !== undefined && bundle !== null, actif: p.enabled === true }
    }
    /** Pure. The kinds present in the list (English label as the key), in a stable order. [{ cle, libelle: [fr, en] }]. */
    const genresPlugins = (plugins) => {
      const vus = new Map()
      for (const p of plugins) { const g = genrePlugin(p); if (!vus.has(g[1])) vus.set(g[1], g) }
      return [...vus.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([cle, libelle]) => ({ cle, libelle }))
    }
    /** Pure. Search and the kind / « Needs attention » chips. `installes` is a Map package name → DSH bundle. */
    const filtrerPlugins = ({ plugins, requete, genre, attention, installes }) => {
      return plugins.filter((p) => {
        if (attention === true && !etatPlugin(p, installes.get(p.package)).attention) return false
        if (genre !== undefined && genre !== '' && genrePlugin(p)[1] !== genre) return false
        return matchesSearch([p.id, p.name, p.description || '', p.author && p.author.name ? p.author.name : ''].join(' '), requete)
      })
    }
    /** Pure. The counts the sub-bar says. */
    const compterPlugins = (plugins, installes) => ({
      total: plugins.length,
      actifs: plugins.filter((p) => p.enabled === true && p.status === 'ok').length,
      attention: plugins.filter((p) => etatPlugin(p, installes.get(p.package)).attention).length
    })
    /** Pure. The rows of the Permissions tab: what the plugin can do, in plain words. `points` are the registry's points (their `class` says whether text reaches the agents). */
    const permissionsPlugin = (p, points) => {
      const rows = []
      const perms = Array.isArray(p.permissions) ? p.permissions : []
      rows.push({ cle: 'code', libelle: pair('Exécute du code sur ton ordinateur', 'Runs code on your computer'), valeur: p.kind === 'data' ? pair('Non : des données seulement', 'No: data only') : pair('Oui : Kybernos charge son code', 'Yes: Kybernos loads its code'), ton: p.kind === 'data' ? 'ok' : 'warn' })
      const hotes = perms.filter((x) => /^net:/.test(x)).map((x) => x.slice(4))
      rows.push({ cle: 'net', libelle: pair('Envoie des requêtes à', 'Sends requests to'), valeur: hotes.length > 0 ? hotes : pair('Aucun site', 'No site'), ton: hotes.length > 0 ? 'warn' : 'ok', hotes: hotes.length > 0 })
      rows.push({ cle: 'secret', libelle: pair('Garde', 'Keeps'), valeur: perms.indexOf('secrets.own') >= 0 ? pair('une clé API, sur cet ordinateur', 'one API key, on this computer') : pair('Rien', 'Nothing'), ton: perms.indexOf('secrets.own') >= 0 ? 'warn' : 'ok' })
      const classes = new Set((Array.isArray(p.extends) ? p.extends : []).map((e) => ((Array.isArray(points) ? points : []).find((x) => x.id === e.point) || {}).class))
      rows.push({ cle: 'instr', libelle: pair('Donne des instructions à tes agents', 'Gives instructions to your agents'), valeur: classes.has('instruction') ? pair('Oui : à lire avant d’accepter', 'Yes: read them before you accept') : pair('Non', 'No'), ton: classes.has('instruction') ? 'warn' : 'ok' })
      return rows
    }
    /** Pure. What the plugin adds, one line per extension point it feeds: [{ libelle: [fr, en], n }]. `apercu` is GET /kybernos-registry/preview's answer when known (counts what was read). */
    const ajoutePlugin = (p, apercu) => (Array.isArray(p.extends) ? p.extends : []).map((e) => {
      const etiquette = POINTS_PLUGIN[e.point] || pair(e.point, e.point)
      const lu = Array.isArray(apercu) ? apercu.find((x) => x.point === e.point) : undefined
      return { libelle: etiquette, point: e.point, n: lu !== undefined ? lu.files.length : (typeof e.contributions === 'number' ? e.contributions : 0), refuses: lu !== undefined ? lu.rejected : e.rejected || [] }
    })
    /** Pure. A text in several languages ({ en, fr… }) in the page's language, falling back to English. */
    const texteLu = (t, code) => (t !== null && typeof t === 'object' ? String(t[code] !== undefined ? t[code] : (t.en !== undefined ? t.en : '')) : '')
    /**
     * Pure. What the person reads before accepting, from GET /kybernos-registry/preview: one section per file the plugin brings. A field-of-work pack is
     * laid out (goals, the skills and teams it names, every automation prompt in full); any other file is shown as the plain text it is.
     * `code` is the page's language code. Returns [{ file, point, titre, accroche, objectifs: [...], brut }], and `brut` is the checked file as JSON.
     */
    const lecturePlugin = (apercu, code) => {
      const out = []
      for (const pt of (Array.isArray(apercu) ? apercu : [])) {
        for (const f of (Array.isArray(pt.files) ? pt.files : [])) {
          const v = f.value
          const brut = (() => { try { return JSON.stringify(v, null, 2) } catch (e) { return '' } })()
          if (pt.point === 'kybernos/core#domain-pack' && v !== null && typeof v === 'object' && Array.isArray(v.goals)) {
            out.push({
              file: f.file, point: pt.point, titre: texteLu(v.name, code), accroche: texteLu(v.tagline, code), brut,
              objectifs: v.goals.map((g) => ({
                titre: texteLu(g.title, code) || texteLu(g.name, code), desc: texteLu(g.desc, code), starter: texteLu(g.starter, code),
                skills: (g.skills || []).map((s) => ({ nom: String(s.name), source: String(s.source), d: texteLu(s.d, code) })),
                teams: (g.teams || []).map(String), connecteurs: (g.connectors || []).map(String),
                automations: (g.automations || []).map((a) => ({ nom: texteLu(a.name, code), cron: String(a.cron), prompt: texteLu(a.prompt, code) })),
                bientot: (g.soon || []).map((t) => texteLu(t, code))
              }))
            })
          } else out.push({ file: f.file, point: pt.point, titre: String(f.file), accroche: '', objectifs: [], brut })
        }
      }
      return out
    }
    /**
     * Pure. What the person typed to add a plugin, as the spec DSH's manager takes: a package name, `github:owner/repo`, a git or tarball address, or an
     * absolute path. `owner/repo` alone is read as GitHub. Returns { ok: true, spec } or { ok: false, raison: [fr, en] }.
     */
    const specInstall = (saisie) => {
      const t = String(saisie === null || saisie === undefined ? '' : saisie).trim()
      if (t === '') return { ok: false, raison: pair('Écris un nom de paquet, une adresse GitHub ou le chemin d’un dossier.', 'Type a package name, a GitHub address or the path of a folder.') }
      // A folder of this computer: any path that starts at the root, spaces included (DSH checks it is a package).
      if (/^(file:)?\//.test(t)) return t.length > 1024 || /[\u0000-\u001f]/.test(t) ? { ok: false, raison: pair('Ce chemin est trop long ou illisible.', 'This path is too long or unreadable.') } : { ok: true, spec: t }
      if (/^~/.test(t) || /^\.\.?(\/|$)/.test(t)) return { ok: false, raison: pair('Donne le chemin complet, qui commence par /.', 'Give the full path, starting with /.') }
      if (t.length > 300 || /[\s"'`<>|;&$]/.test(t)) return { ok: false, raison: pair('Cette adresse contient des caractères que DSH n’accepte pas.', 'This address has characters DSH does not accept.') }
      if (/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(t)) return { ok: true, spec: 'github:' + t }
      return { ok: true, spec: t }
    }
    /** Pure. Why DSH's manager refused to look at a spec (`problem` of an inspection), or null when it accepted it. [fr, en]. */
    const refusInspection = (insp) => {
      if (insp === null || typeof insp !== 'object') return pair('Kybernos n’a pas répondu.', 'Kybernos did not answer.')
      if (insp.status === 'accepted') return insp.bundle === false ? pair('Ce paquet n’est pas un bundle : Kybernos ne peut pas l’installer comme plugin.', 'This package is not a bundle, so Kybernos cannot install it as a plugin.') : null
      const t = {
        'invalid-spec': pair('Kybernos ne comprend pas cette adresse.', 'Kybernos does not understand this address.'),
        'already-installed': pair('Ce plugin est déjà installé.', 'This plugin is already installed.'),
        'not-found': pair('Kybernos ne trouve rien à cette adresse.', 'Kybernos finds nothing at this address.'),
        'not-a-package': pair('Ce n’est pas un paquet.', 'This is not a package.'),
        'not-a-bundle': pair('Ce paquet n’est pas un bundle : Kybernos ne peut pas l’installer comme plugin.', 'This package is not a bundle, so Kybernos cannot install it as a plugin.'),
        network: pair('Kybernos n’a pas pu joindre le site. Vérifie ta connexion.', 'Kybernos could not reach the site. Check your connection.')
      }
      return t[insp.problem] || pair('Kybernos a refusé cette adresse.', 'Kybernos refused this address.')
    }
    /**
     * Pure. The outcome of a call to DSH's manager (install, remove, switch), whether it came as a RemoteResult ({ ok, value }) or as the bare result:
     * { ok, restart, raison: [fr, en] | null }. DSH's own codes get a sentence; none is shown raw.
     */
    const issueGestionnaire = (r) => {
      const v = r !== null && typeof r === 'object' && r.ok === true && r.value !== undefined ? r.value : r
      if (v === null || typeof v !== 'object') return { ok: false, restart: false, raison: pair('Kybernos n’a pas répondu.', 'Kybernos did not answer.') }
      if (v.ok === false) return { ok: false, restart: false, raison: pair('Kybernos a refusé.', 'Kybernos refused.') }
      const code = v.error && v.error.code ? v.error.code : null
      const t = {
        'not-bundle': pair('Ce paquet n’est pas un bundle : Kybernos ne peut pas le gérer d’ici. Utilise le gestionnaire natif.', 'This package is not a bundle, so Kybernos cannot manage it from here. Use the native manager.'),
        'not-removable': pair('Kybernos ne peut pas retirer ce plugin.', 'Kybernos cannot remove this plugin.'),
        'unknown-plugin': pair('Kybernos ne connaît pas ce plugin.', 'Kybernos does not know this plugin.'),
        'invalid-spec': pair('Kybernos ne comprend pas cette adresse.', 'Kybernos does not understand this address.'),
        'bundle-in-use': pair('Un autre plugin en dépend.', 'Another plugin depends on it.'),
        'stop-profile': pair('Arrête le profil avant de changer cela.', 'Stop the profile before changing this.')
      }
      const kind = v.packageResult && v.packageResult.kind
      const k = { network: pair('Kybernos n’a pas pu joindre le site.', 'Kybernos could not reach the site.'), 'not-found': pair('Kybernos ne trouve pas ce paquet.', 'Kybernos cannot find this package.'), 'no-matching-version': pair('Aucune version ne convient.', 'No version matches.'), permission: pair('Autorisation refusée sur le disque.', 'Permission denied on the disk.'), 'disk-full': pair('Le disque est plein.', 'The disk is full.'), 'build-blocked': pair('Le paquet demande de lancer un script, ce que Kybernos n’autorise pas ici.', 'The package asks to run a script, which Kybernos does not allow here.') }
      const echec = k[kind] || pair('L’installation a échoué. Rien n’a été changé.', 'The install failed. Nothing was changed.')
      if (code !== null) return { ok: false, restart: false, raison: t[code] || (v.application === 'failed' ? echec : pair('Kybernos n’a pas pu terminer.', 'Kybernos could not finish.')) }
      if (v.application === 'failed') return { ok: false, restart: false, raison: echec }
      if (v.application === 'cancelled') return { ok: false, restart: false, raison: pair('Installation annulée.', 'Install cancelled.') }
      return { ok: true, restart: v.application === 'restart-required', raison: null }
    }
    /** Pure. The first message of « Create with AI »: it names the skill, so the AI loads it and starts the interview. */
    const promptCreation = (fr) => {
      const p = pair('Utilise la compétence plugin-creator : je veux créer un plugin Kybernos. Pose-moi tes questions une par une.', 'Use the plugin-creator skill: I want to create a Kybernos plugin. Ask me your questions one at a time.')
      return fr ? p[0] : p[1]
    }
    /** Pure. The message that sends a draft the page found faults in back to the AI: the faults, and nothing else to guess from. */
    const promptBrouillon = (d, fr) => {
      const fautes = (Array.isArray(d.errors) ? d.errors : []).slice(0, 8).map((e) => '- ' + String(e)).join('\n')
      const p = pair('Utilise la compétence plugin-creator : le brouillon « {n} » (dossier plugin-drafts/{n}) a ces défauts. Corrige seulement ce qu’il faut.', 'Use the plugin-creator skill: the draft “{n}” (folder plugin-drafts/{n}) has these faults. Fix only what is needed.')
      return (fr ? p[0] : p[1]).replace(/\{n\}/g, () => String(d.name)) + '\n' + fautes
    }
    // KB-PLUGINS-PURE-END

    /** Pure. What to say about the answer of POST /kybernos-hub/catalogue/refresh. [fr, en]. */
    const messageCatalogue = (r) => {
      if (r === null || r === undefined || typeof r !== 'object') return ['Réponse illisible.', 'Unreadable answer.']
      // A DSH started before this version answers 404 (not JSON): `post` reports it as bad-response.
      if (r.error === 'bad-response' || r.error === 'network') return ['L’appli n’a pas encore chargé cette version : redémarre-la.', 'The app has not loaded this version yet: restart it.']
      if (r.ok === true) {
        return r.etat === 'nouveau'
          ? pair('La suite ' + r.suite + ' est disponible (catalogue signé du ' + String(r.publieLe || '').slice(0, 10) + ').', 'Suite ' + r.suite + ' is available (signed catalogue of ' + String(r.publieLe || '').slice(0, 10) + ').')
          : pair('Catalogue signé à jour (suite ' + r.suite + ').', 'Signed catalogue up to date (suite ' + r.suite + ').')
      }
      const t = {
        'pas-de-cle': ['Aucune clé de signature n’est installée : le catalogue en ligne ne peut pas être vérifié, il n’est donc pas demandé.', 'No signing key is installed: the online catalogue cannot be verified, so it is not asked for.'],
        url: ['L’adresse du catalogue n’est pas une adresse https valide (réglage catalogueUrl).', 'The catalogue address is not a valid https address (the catalogueUrl setting).'],
        reseau: ['Le catalogue en ligne est injoignable pour l’instant.', 'The online catalogue cannot be reached right now.'],
        signature: ['Le catalogue en ligne n’est pas signé par une clé de confiance : ignoré.', 'The online catalogue is not signed by a trusted key: ignored.'],
        'plus-ancien': ['Le catalogue en ligne est plus ancien que la suite installée : ignoré.', 'The online catalogue is older than the installed suite: ignored.'],
        forme: ['Le catalogue en ligne est mal formé : ignoré.', 'The online catalogue is malformed: ignored.'],
        taille: ['Le catalogue en ligne a une taille anormale : ignoré.', 'The online catalogue has an unusual size: ignored.'],
        cache: ['Impossible d’enregistrer le catalogue vérifié sur le disque.', 'Could not save the verified catalogue to disk.'],
        busy: ['Une opération est déjà en cours.', 'Another operation is already running.']
      }
      return t[r.erreur] || pair('Catalogue en ligne refusé (' + String(r.erreur) + ').', 'Online catalogue refused (' + String(r.erreur) + ').')
    }

    /** Pure. Why an update cannot be applied from this page. [fr, en] or null when it can. */
    /**
     * A module's switch: the choice saved by the host and DSH's own bundle change together, or neither does (R21-PLG-02). `enregistrer(voulu)` resolves { ok, error, gardees };
     * `dabordDsh`: a module in development, whose choice the host refuses to switch back on, so DSH goes first. Resolves { ok, restart, raison: [fr, en] | null }.
     */
    const poserInterrupteur = async ({ mgr, nom, voulu, enregistrer, dabordDsh = false }) => {
      const dsh = async (v) => { try { return issueGestionnaire(await mgr.setBundleEnabled(nom, v)) } catch (e) { return { ok: false, restart: false, raison: pair('Kybernos n’a pas répondu.', 'Kybernos did not answer.') } } }
      const hote = async (v) => {
        const r = await enregistrer(v)
        if (r === null || typeof r !== 'object' || r.ok !== true) { const e = r && r.error ? r.error : ''; return { ok: false, restart: false, raison: pair('Impossible d’enregistrer le choix : ' + e, 'Could not save the choice: ' + e) } }
        return { ok: true, restart: false, raison: Array.isArray(r.gardees) && r.gardees.length > 0 ? pair('Le choix est enregistré, mais une ligne de ton profil garde ce module éteint.', 'The choice is saved, but a row of your profile keeps this module off.') : null }
      }
      const [un, deux] = dabordDsh ? [dsh, hote] : [hote, dsh]
      const a = await un(voulu)
      if (!a.ok) return a
      const b = await deux(voulu)
      if (!b.ok) { await un(!voulu); return b }
      return { ok: true, restart: a.restart || b.restart, raison: a.raison || b.raison }
    }
    const raisonMiseAJour = (distant) => {
      if (distant === null || distant === undefined || distant.miseAJour === undefined || distant.miseAJour.possible === true) return null
      const t = {
        'development-checkout': ['Ce poste est une copie de développement (git) : mets-la à jour avec git, pas avec une archive.', 'This machine is a development checkout (git): update it with git, not with an archive.'],
        'promoted-copy': ['Ton app tourne sur une copie promue depuis l’arbre de développement : elle se met à jour par une promotion (Réglages › À propos › « Mettre à jour et redémarrer »), pas avec l’archive de la Suite.', 'Your app runs a copy promoted from the development tree: it is updated by a promotion (Settings › About › « Update and restart »), not with the Suite\'s archive.'],
        'no-archive-for-platform': ['Cette version n’a pas d’archive pour ce système.', 'This release has no archive for this system.'],
        'hosted-instance': ['Cette instance est hébergée : elle se met à jour en la reconstruisant, pas depuis cette page.', 'This instance is hosted: it is updated by rebuilding it, not from this page.'],
        'no-key': ['Aucune clé de signature n’est installée.', 'No signing key is installed.'],
        'no-release': ['Aucun catalogue en ligne vérifié : cherche les mises à jour d’abord.', 'No verified online catalogue: check for updates first.'],
        'up-to-date': ['La suite est à jour.', 'The suite is up to date.']
      }
      return t[distant.miseAJour.raison] || [String(distant.miseAJour.raison), String(distant.miseAJour.raison)]
    }

    /** Pure. What the panel does with one reading of /kybernos-hub/update/status when it opens (`premiere`) and then while it follows an installer that is running (L3-85):
     *  'suivre' keep showing the step and read again · 'rien' nothing to show (first reading, idle) · 'termine' / 'echec' this DSH’s own update ended ·
     *  'fini' an installer that was running has ended, and nobody here knows how it went. */
    const suiviInstallation = (t, premiere) => {
      const lu = t !== null && t !== undefined && t.ok === true
      if (lu && (t.etat === 'telechargement' || t.etat === 'extraction' || t.etat === 'installation')) return 'suivre'
      if (premiere === true) return 'rien'
      if (lu && t.etat === 'termine') return 'termine'
      if (lu && t.etat === 'echec') return 'echec'
      return 'fini'
    }

    /** Pure. The line shown while the update runs, and when it ends. [fr, en]. */
    const messageMiseAJour = (t) => {
      if (t === null || t === undefined) return null
      const etapes = { telechargement: ['Téléchargement de l’archive…', 'Downloading the archive…'], extraction: ['Vérification et extraction…', 'Verifying and extracting…'], installation: ['Installation : photo de sécurité, liaison, contrôle du démarrage…', 'Installing: safety snapshot, link, boot check…'] }
      if (etapes[t.etat] !== undefined) return etapes[t.etat]
      if (t.etat === 'termine') return pair('Suite ' + t.version + ' installée. Relance Kybernos pour l’activer.', 'Suite ' + t.version + ' installed. Restart Kybernos to turn it on.')
      if (t.etat === 'echec') {
        const e = { 'digest-mismatch': ['L’archive téléchargée ne correspond pas à l’empreinte signée : rien n’a été installé.', 'The downloaded archive does not match the signed digest: nothing was installed.'], 'robot-refused': ['L’installation a été refusée et annulée : ton installation actuelle est intacte.', 'The install was refused and rolled back: your current install is intact.'],
          'robot-stopped': ['L’installateur s’est arrêté de façon inattendue. Relance Kybernos ; si quelque chose ne va pas, démarre en mode sans échec.', 'The installer stopped unexpectedly. Restart Kybernos; if something looks wrong, start in safe mode.'], 'bad-archive': ['L’archive est invalide : rien n’a été installé.', 'The archive is invalid: nothing was installed.'],
          'hosted-instance': ['Cette instance est hébergée : elle se met à jour en la reconstruisant, pas depuis cette page.', 'This instance is hosted: it is updated by rebuilding it, not from this page.'],
          'development-checkout': ['Ce poste est une copie de développement (git) : mets-la à jour avec git, pas avec une archive.', 'This machine is a development checkout (git): update it with git, not with an archive.'],
          'nothing-to-update': ['Il n’y a rien à mettre à jour : la suite est à jour.', 'There is nothing to update: the suite is up to date.'],
          'no-archive-for-platform': ['Cette version n’a pas d’archive pour ce système : rien n’a été installé.', 'This release has no archive for this system: nothing was installed.'],
          'robot-failed': ['L’installateur n’a pas pu démarrer : rien n’a été installé.', 'The installer could not start: nothing was installed.'],
          'engine-update-failed': ['La mise à jour du moteur a échoué : ton moteur actuel n’a pas changé.', 'The engine update failed: your current engine has not changed.'],
          url: ['L’adresse de téléchargement n’est pas valable (https seulement) : rien n’a été installé.', 'The download address is not valid (https only): nothing was installed.'],
          http: ['Le serveur de téléchargement a refusé la demande : rien n’a été installé.', 'The download server refused the request: nothing was installed.'],
          vide: ['Le téléchargement est arrivé vide : rien n’a été installé.', 'The download came back empty: nothing was installed.'],
          'trop-gros': ['L’archive est plus grosse que prévu : rien n’a été installé.', 'The archive is bigger than announced: nothing was installed.'],
          busy: ['Une autre opération est déjà en cours : attends qu’elle se termine.', 'Another operation is already running: wait until it ends.'],
          'update-failed': ['La mise à jour a échoué. Réessaie, ou relance Kybernos.', 'The update failed. Try again, or restart Kybernos.'] }
        return e[t.erreur] || pair('Mise à jour échouée (' + String(t.erreur) + ').', 'Update failed (' + String(t.erreur) + ').')
      }
      return null
    }

    // ── Order and view: pure helpers first, then a thin, total storage layer ─────────
    // The order is one list of module ids covering the WHOLE catalogue. It applies to
    // both views: inside each family in the grid, globally in the list.
    const ORDER_KEY = 'kybernos.suite.order.v1'
    const VIEW_KEY = 'kybernos.suite.view.v1'
    const TECH_KEY = 'kybernos.suite.technical.v1'

    /** Pure. Same ids in the same sequence? */
    const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

    /** Pure. Stored text → array of unique non-empty ids. null, corrupt JSON or a wrong shape → []. */
    const parseOrder = (raw) => {
      try {
        const v = JSON.parse(raw)
        if (!Array.isArray(v)) return []
        return [...new Set(v.filter((id) => typeof id === 'string' && id !== ''))]
      } catch (e) { return [] }
    }

    /**
     * Pure. The ids of `modules` in display order: the saved ids that are still in the
     * catalogue (first occurrence wins), then every module the saved list does not know
     * (a new module), in catalogue order. Ids that left the catalogue are ignored.
     */
    const effectiveOrder = (modules, saved) => {
      const known = new Set(modules.map((m) => m.id))
      const seen = new Set()
      const head = []
      for (const id of (Array.isArray(saved) ? saved : [])) {
        if (known.has(id) && !seen.has(id)) { seen.add(id); head.push(id) }
      }
      return [...head, ...modules.filter((m) => !seen.has(m.id)).map((m) => m.id)]
    }

    /** Pure. The same module objects, sorted by effectiveOrder. The input is left alone. */
    const applyOrder = (modules, saved) => {
      const parId = new Map(modules.map((m) => [m.id, m]))
      return effectiveOrder(modules, saved).map((id) => parId.get(id))
    }

    /** Pure. Does the effective order differ from the catalogue order? */
    const isCustomOrder = (modules, saved) => !sameIds(effectiveOrder(modules, saved), modules.map((m) => m.id))

    /**
     * Pure. What to persist for `order`: the full id list, or null when it is just the
     * catalogue order (the key is then removed, so users who never customised keep
     * following the catalogue when a release reorders it).
     */
    const storableOrder = (modules, order) => (isCustomOrder(modules, order) ? effectiveOrder(modules, order) : null)

    /**
     * Pure. A new list with `id` placed just before (`before`) or just after `target`.
     * `order` is the FULL order, so rows hidden by a filter keep their place relative to
     * each other. Unknown ids, or id === target: the order comes back unchanged.
     */
    const moveTo = (order, id, target, before) => {
      if (id === target || order.indexOf(id) < 0 || order.indexOf(target) < 0) return order.slice()
      const rest = order.filter((x) => x !== id)
      rest.splice(rest.indexOf(target) + (before ? 0 : 1), 0, id)
      return rest
    }

    /**
     * Pure. Up (step -1) or down (+1) by one VISIBLE row. Choice made for filtered lists:
     * the row jumps over its visible neighbour, not over the rows the filter hides, so
     * the click always has a visible effect; hidden rows stay where they were relative to
     * everything else. At either end of the visible list nothing moves.
     * `visible` = the ids currently shown, in display order.
     */
    const moveBy = (order, visible, id, step) => {
      const i = visible.indexOf(id)
      const neighbour = i < 0 ? undefined : visible[i + step]
      return neighbour === undefined ? order.slice() : moveTo(order, id, neighbour, step < 0)
    }

    // localStorage can be absent, blocked or throw (private window, site data cleared):
    // every access is wrapped and the panel works without it. `store` is injectable for tests.
    const browserStore = () => { try { return window.localStorage || null } catch (e) { return null } }
    const readOrder = (store) => { try { return store ? parseOrder(store.getItem(ORDER_KEY)) : [] } catch (e) { return [] } }
    /** @returns {boolean} whether the write (null = remove the key) went through. */
    const writeOrder = (store, ids) => {
      try {
        if (!store) return false
        if (ids === null) store.removeItem(ORDER_KEY); else store.setItem(ORDER_KEY, JSON.stringify(ids))
        return true
      } catch (e) { return false }
    }
    const readView = (store) => { try { return store && store.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid' } catch (e) { return 'grid' } }
    const writeView = (store, view) => { try { if (!store) return false; store.setItem(VIEW_KEY, view === 'list' ? 'list' : 'grid'); return true } catch (e) { return false } }
    const readTechniques = (store) => { try { return store !== null && store !== undefined && store.getItem(TECH_KEY) === '1' } catch (e) { return false } }
    const writeTechniques = (store, on) => { try { if (!store) return false; if (on === true) store.setItem(TECH_KEY, '1'); else store.removeItem(TECH_KEY); return true } catch (e) { return false } }

    const post = (chemin, corps) => fetch(chemin, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps)
    }).then((r) => r.json().catch(() => ({ ok: false, error: 'bad-response' }))).catch(() => ({ ok: false, error: 'network' }))

    const CSS = [
      '.kbsu{position:relative;display:flex;flex-direction:column;gap:16px;max-width:980px;font-size:13.5px;color:var(--dsw-alias-label-primary)}',
      '/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */',
      'body:not([data-ds-dark-theme]) :is(.kbsu,.kbhp-pop,.kbhi){--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}',
      '.kbsu button{font:inherit;cursor:pointer}',
      '.kbsu button:disabled{opacity:.5;cursor:default}',
      '.kbsu-head{display:flex;flex-wrap:wrap;gap:10px 24px;justify-content:space-between;align-items:flex-start}',
      '.kbsu-head p{margin:0;color:var(--dsw-alias-label-secondary);max-width:56ch}',
      '.kbsu-headr{display:flex;flex-direction:column;align-items:flex-end;gap:6px}',
      '.kbsu-meta{font-size:12px;color:var(--dsw-alias-label-tertiary);display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:flex-end}',
      '.kbsu-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-inline-end:6px;background:var(--dsw-alias-state-success-primary)}',
      '.kbsu-dot.warn{background:var(--dsw-alias-state-warn-primary)}',
      '.kbsu-btn{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 13px;border-radius:10px;border:0;font-weight:600;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}',
      '.kbsu-btn.ghost{background:transparent;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);font-weight:500}',
      // The accent follows the theme's brand token (a preset recolours the page, A1-01), with the label pair of that fill as ink.
      '.kbsu-btn.accent{background:var(--kybernos-accent,var(--dsw-alias-brand-primary));color:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground))}',
      '.kbsu-btn.sm{height:28px;padding:0 11px;border-radius:8px;font-size:12.5px}',
      '.kbsu svg.i{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}',
      '.kbsu .spin{animation:kbsuspin .9s linear infinite}@keyframes kbsuspin{to{transform:rotate(360deg)}}',
      '@media (prefers-reduced-motion:reduce){.kbsu .spin{animation:none}}',
      '.kbsu-banner{display:flex;flex-direction:column;gap:6px;padding:11px 14px;border-radius:12px;border:1px solid var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent)}',
      '.kbsu-banner strong{display:flex;gap:8px;align-items:center}',
      '.kbsu-banner code,.kbsu code{font:12px ui-monospace,Menlo,monospace;background:var(--dsw-alias-bg-layer-3);padding:1px 5px;border-radius:4px;overflow-wrap:anywhere}',
      '.kbsu-relance{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:12px;border:1px solid var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent)}',
      '.kbsu-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center}',
      '.kbsu-seg{display:inline-flex;flex-wrap:wrap;max-width:100%;box-sizing:border-box;padding:3px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.kbsu-seg button{border:0;border-radius:7px;padding:5px 11px;background:transparent;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}',
      '.kbsu-seg .c{font:12px ui-monospace,Menlo,monospace;margin-inline-start:6px}',
      '.kbsu-bar > .kbsu-search{box-sizing:border-box}',
      '.kbsu-search{flex:1 1 220px;min-width:0;display:flex;align-items:center;gap:8px;padding:0 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.kbsu-search:focus-within{border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary));box-shadow:0 0 0 1.5px var(--kybernos-accent,var(--dsw-alias-brand-primary))}',
      '.kbsu-search input{flex:1;min-width:0;background:transparent;border:0;color:inherit;font:inherit;padding:8px 0;outline:none}',
      '.kbsu-search input::-webkit-search-cancel-button{display:none}',
      '.kbsu-clear{flex:none;display:inline-grid;place-items:center;width:28px;height:28px;margin-inline-end:-6px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:18px;line-height:1}',
      '.kbsu-clear:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.kbsu-clear:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      // the browser's default placeholder is a mid grey: 3.4:1 on the dark layer
      '.kbsu-search input::placeholder{color:var(--dsw-alias-label-secondary)}',
      '.kbsu-summary{font-size:12.5px;color:var(--dsw-alias-label-tertiary);min-height:1.4em}',
      // family filter chips (no group headings: the chips filter, each card carries its family)
      '.kbsu-fams{display:flex;flex-wrap:wrap;gap:6px}',
      '.kbsu-fb{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font-size:12.5px}',
      '.kbsu-fb[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-tertiary)}',
      '.kbsu-fb i,.kbsu-chip.fam i{width:8px;height:8px;border-radius:3px;background:var(--c);display:inline-block}',
      '.kbsu-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}',
      '.kbsu-chip.fam{border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);font-weight:500}',
      // Maturity: alpha is the warm tint, beta an outline; written in sentence case (guard A1-16). Both are labels: they never carry a click.
      '.kbsu-chip.stage-experimental{border:1px dashed var(--dsw-alias-label-tertiary);color:var(--dsw-alias-label-primary)}',
      '.kbsu-chip.stage-alpha{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary)}',
      '.kbsu-rowname b .kbsu-chip{margin-inline-start:8px;vertical-align:middle;height:18px;padding:0 6px}',
      '.kbsu-chip.stage-beta{border:1px solid var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-secondary)}',
      'body:not([data-ds-dark-theme]) .kbsu-chip.stage-alpha{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}',
      '.kbsu-chip.ok{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%,transparent);color:var(--dsw-alias-state-success-primary)}',
      '.kbsu-chip.warn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary)}',
      // the state inks are the fills: 2 to 2.5:1 on their tint in the light schemes, where they are pulled toward the text colour (audit A1-11)
      'body:not([data-ds-dark-theme]) .kbsu-chip.ok{color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 50%,var(--dsw-alias-label-primary))}',
      'body:not([data-ds-dark-theme]) .kbsu-chip.warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}',
      '.kbsu-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}',
      '.kbsu-card{display:flex;flex-direction:column;gap:9px;padding:18px;border-radius:18px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.kbsu-card.open{grid-column:1/-1}',
      '.kbsu-card.dim{opacity:.85}',
      // The locked card of something in development: faded, dashed, its chip and its sentence kept readable.
      '.kbsu-card.exp,.kbsu-row.exp{border-style:dashed;background:transparent}',
      '.kbsu-card.exp .kbsu-ico,.kbsu-row.exp .kbsu-ico,.kbsu-fiche.exp .kbsu-ico,.kbsu-card.exp .kbsu-chip.fam,.kbsu-fiche.exp .kbsu-chip.fam{filter:grayscale(1);opacity:.7}',
      '.kbsu-card.exp .kbsu-name b,.kbsu-card.exp .kbsu-promise,.kbsu-row.exp .kbsu-rowname b,.kbsu-row.exp .kbsu-rowname .kbsu-promise,.kbsu-row.exp .kbsu-famtag{color:var(--dsw-alias-label-tertiary)}',
      '.kbsu-card.exp .kbsu-sw,.kbsu-row.exp .kbsu-sw,.kbsu-fiche .kbsu-sw[data-verrou]{opacity:.7;cursor:not-allowed}',
      '.kbsu-top{display:flex;gap:12px;align-items:center}',
      // The module's artwork: a glyph on a tile coloured by its family (--c).
      // The tile is the web Plugins page's: a diagonal gradient (--from, --to), 24% corners, its SVG on a 64 grid filling it.
      '.kbsu-ico{width:40px;height:40px;border-radius:24%;background:linear-gradient(135deg,var(--from),var(--to));overflow:hidden;display:block;flex:none}',
      '.kbsu-ico svg{width:100%;height:100%;display:block}.kbsu-ico.card{width:56px;height:56px}.kbsu-ico.mid{width:64px;height:64px}.kbsu-ico.big{width:84px;height:84px}',
      // Use the room Settings gives: its own rule caps every section at 720px, a module grid has no reason to wait in a column.
      '[class$="_options"] [data-slot="settings.section"] .kbsu{max-width:none}',
      // Actions that wait for a hover (or the keyboard): the module's own Settings page and its page.
            '.kbsu-acts{display:flex;gap:6px;margin-inline-start:auto}',
      '.kbsu-act{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:500 12.5px inherit;cursor:pointer}',
      '.kbsu-act:hover{background:var(--dsw-alias-bg-layer-3)}.kbsu-act .i{width:14px;height:14px}',
      '.kbsu svg .a{fill:rgba(255,255,255,.30)}.kbsu svg .b{fill:rgba(255,255,255,.58)}.kbsu svg .w{fill:#fff}.kbsu svg .d{fill:rgba(0,0,0,.22)}.kbsu svg .l{fill:none;stroke:#fff;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
      '.kbsu-name{min-width:0;flex:1}',
      '.kbsu-name b{display:block;font-size:17px;font-weight:600;letter-spacing:-.2px;overflow-wrap:anywhere}',
      '.kbsu-name small{display:block;color:var(--dsw-alias-label-tertiary);font:11.5px ui-monospace,Menlo,monospace}',
      '.kbsu-card{cursor:pointer}.kbsu-card:hover{border-color:var(--dsw-alias-label-tertiary)}.kbsu-card.open{cursor:default}',
      '.kbsu-row{cursor:pointer}',
      // Featured: the same cards, larger, with the tagline and the full description
      '.kbsu-fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px}',
      '.kbsu-vedette{padding:16px;gap:12px}',
      '.kbsu-tag{font-size:11px;color:var(--kybernos-accent,var(--dsw-alias-brand-primary));font-weight:700}',
      '.kbsu-vedette .kbsu-promise{font-size:13.5px;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-promise{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px}',
            // The whole description, never cut (recette 2026-12-11: ten cards lost their last words to a three-line clamp). The cards of a row stretch to the tallest; three lines are kept as the minimum so short ones still line up.
      '.kbsu-card .kbsu-promise{line-height:1.45;min-height:4.35em}',
      '.kbsu-badges{display:flex;flex-wrap:wrap;gap:6px}',
      '.kbsu-b{font:600 11px/1 ui-monospace,Menlo,monospace;letter-spacing:.04em;padding:4px 7px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary)}',
      '.kbsu-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:auto}',
      '.kbsu-st{font-size:12.5px;color:var(--dsw-alias-label-tertiary);display:inline-flex;gap:6px;align-items:center;min-width:0}',
      '.kbsu-st.ok{color:var(--dsw-alias-state-success-primary)}.kbsu-st.warn{color:var(--dsw-alias-state-warn-primary)}.kbsu-st.bad{color:var(--dsw-alias-state-error-primary)}',
      // Light scheme: the state tokens are fills (green 2.3:1, amber 2.2:1, the orange tagline 2.6:1 on white); the ink is mixed toward the text colour.
      'body:not([data-ds-dark-theme]) .kbsu-st.ok{color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--dsw-alias-label-primary))}body:not([data-ds-dark-theme]) .kbsu-st.warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}body:not([data-ds-dark-theme]) .kbsu-st.bad{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 70%,var(--dsw-alias-label-primary))}body:not([data-ds-dark-theme]) .kbsu-tag{color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 55%,var(--dsw-alias-label-primary))}',
      // A look's own brand colour is only lifted to 3:1 on the dark layers (violet 3.45:1 as text): its kicker line is mixed toward the text colour there too. The orange (6:1) stays pure.
      'html[data-kbth-brand~="dark"] body[data-ds-dark-theme] .kbsu-tag{color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 60%,var(--dsw-alias-label-primary))}',
      '.kbsu-steps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:9px;counter-reset:kbsu-s}',
      '.kbsu-steps li{display:flex;gap:10px;align-items:flex-start;color:var(--dsw-alias-label-secondary);counter-increment:kbsu-s}',
      '.kbsu-steps li::before{content:counter(kbsu-s);flex:none;width:20px;height:20px;border-radius:50%;margin-top:0;display:grid;place-items:center;font-size:11px;font-weight:700;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}',
      '.kbsu-where,.kbsu-good{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-where b{color:var(--dsw-alias-label-primary);font-weight:600}',
      '.kbsu-good{padding-inline-start:12px;border-inline-start:2px solid var(--dsw-alias-border-l3)}',
      // The « ? How it works » button of any plugin page, and the card it opens (window.__KB_HELP__.Help).
      '.kbhp-wrap{position:relative;display:inline-block;max-width:100%}',
      // The head of a page (Title): the title and its « ? » on one line, the button right after the last word. The title is drawn inline so that a long title wraps and the button stays with its end. The title's size, weight and colour are NOT set here: the Settings frame (kybernos-plugin, « Gabarit unique ») gives every page title the same ones.
      '.kbhp-head{display:block;min-width:0;margin:0;font-size:18px;line-height:1.3}',
      '.kbhp-head>.kbhp-title{display:inline;margin:0;padding:0;overflow-wrap:anywhere}',
      '.kbhp-head>.kbhp-wrap,.kbhp-tail,.kbhp-nhead{vertical-align:middle;margin-inline-start:8px}',
      // The same place on a page of DSH itself: a span put inside the page's own title (see findNativeHead).
      '.kbhp-tail,.kbhp-nhead{display:inline-block;font-size:12.5px;font-weight:400;letter-spacing:normal;line-height:normal}',
      '.kbhp-wrap .kbhp-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:12px;background:transparent;color:color-mix(in srgb,var(--dsw-alias-label-primary,currentColor) 55%,transparent);font:inherit;cursor:pointer}',
      '.kbhp-wrap .kbhp-btn:hover,.kbhp-wrap .kbhp-btn[aria-expanded="true"]{color:var(--dsw-alias-label-primary)}',
      '.kbhp-wrap .kbhp-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
      // The glyph is a drawn (i), not a typed « ? »: a letter sits on the font's baseline and never centres on the title's line. The button keeps its 44 px zone (the phone layer's size); the drawing is 18 px at the middle of it.
      '.kbhp-q{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}',
      '.kbhp-q>svg{display:block;width:18px;height:18px;flex:none;transform:translateY(-1px)}',
      // The 44 px zone leaves 13 px empty each side of the drawing: pulled in so the visible gap to the title is 8 px, as for the pill of the other pages.
      '.kbhp-head>.kbhp-wrap{margin-inline-start:-5px}',
      '.kbhp-pop{box-sizing:border-box;position:absolute;inset-inline-end:0;top:calc(100% + 8px);z-index:60;width:min(420px,calc(100vw - 32px));max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow-y:auto;padding:16px 18px;border-radius:18px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);text-align:start;white-space:normal;font-size:14px;font-weight:400;letter-spacing:normal;line-height:1.5;background:linear-gradient(var(--dsw-specific-menu,#1c1c1f),var(--dsw-specific-menu,#1c1c1f)),var(--dsw-alias-bg-base,#151517);box-shadow:0 16px 44px rgba(0,0,0,.42);display:flex;flex-direction:column;gap:12px}',
      // The ✕ sits at the card's top corner: the title leaves room for it.
      '.kbhp-pop h4{margin:0;padding-inline-end:30px;font-size:17px;font-weight:700}',
      '.kbhp-pop h5{margin:0 0 8px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-tertiary)}',
      '.kbhp-pop p{margin:0;color:var(--dsw-alias-label-secondary)}',
      '.kbhp-pop p.kbhp-lead{color:var(--dsw-alias-label-primary)}',
      '.kbhp-pop.start{inset-inline-end:auto;inset-inline-start:0}',
      // Docked (V1-23): in the free margin beside the page column (its start is set from the column, inline), level with the button, flat (nothing covered, nothing moves, no popover shadow).
      '.kbhp-pop.dock{inset-inline-end:auto;top:0;width:340px;max-height:calc(100vh - 32px);box-shadow:none;background:var(--dsw-alias-bg-layer-1,#151517)}',
      '.kbhp-x{position:absolute;inset-inline-end:10px;top:10px;width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font-size:14px}',
      '.kbhp-x:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.kbhp-act{appearance:none;align-self:flex-start;display:inline-flex;align-items:center;height:30px;padding:0 14px;border-radius:9px;border:0;font:inherit;font-size:13px;font-weight:600;cursor:pointer;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}',
      // The foot of the card: the article of the help site, and « Watch the animation ».
      '.kbhp-foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.kbhp-link{color:var(--dsw-alias-brand-primary);font-size:13px;font-weight:600;text-decoration:none}',
      '.kbhp-link:hover{text-decoration:underline}',
      '.kbhp-link:focus-visible,.kbhp-replay:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:4px}',
      '.kbhp-replay{appearance:none;border:0;background:transparent;padding:0;font:inherit;font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.kbhp-replay:hover{color:var(--dsw-alias-label-primary);text-decoration:underline}',
      // The animated help of a page (window.__KB_HELP__.Intro): a CSS mock of three steps on a 12 s loop, beside the steps, which light
      // up in turn. The BASE style of every animated part is the end of the story, which is also what reduced motion shows.
      '[role="menuitem"] [data-kb-note]::after{content:attr(data-kb-note);display:block;margin-top:2px;font-size:12px;line-height:16px;white-space:normal;max-width:260px;color:var(--dsw-alias-label-secondary)}',
      // The engine's Remote connection page writes the access link with its token in clear: blurred until the person points at it (R23-72). « Copy link » is untouched.
      '[data-slot="settings.section"] [class*="_linkUrl"]:not(:hover):not(:focus){filter:blur(5px)}',
      // The inner agent modes and the engine's raw session log are for the Creator display.
      // Agent presets: the ids are the machinery's, and so are the presets nobody picks (R23-78). A list left with none of its own goes with its title.
      'html:not([data-kb-mode-pref="creator"]) [data-agent-preset-id] code[class*="_cardId"],html:not([data-kb-mode-pref="creator"]) :is([data-agent-preset-id="kybernos-standard"],[data-agent-preset-id="code-worker"],[data-agent-preset-id="kaby-mcp"]){display:none}',
      'html:not([data-kb-mode-pref="creator"]) :is([role="menuitem"][data-kb-inner-mode],[data-sidebar-right-guide-entry="session-inspector-log"]){display:none}',
      '.kbhi{position:relative;display:flex;flex-wrap:wrap;gap:20px;padding:16px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);align-items:center;margin:0 0 14px}',
      // The text takes what is left beside the 300 px drawing and drops under it when the pane gives it less than 260 px (UJ-42: at 768 px wide the sidebar left it 90 px, one word per line, 11,710 px of page).
      '.kbhi-text{display:flex;flex-direction:column;gap:12px;min-width:0;flex:1 1 260px}',
      '.kbhi-h{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);padding-inline-end:28px}',
      '.kbhi-x{position:absolute;inset-inline-end:8px;top:8px;width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px}',
      '.kbhi-x:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.kbhi-x:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.kbhi-steps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px}',
      '.kbhi-step{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;align-items:start}',
      '.kbhi-step>b{width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.kbhi-step-t{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.kbhi-step-b{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.kbhi-step.s1{animation:kbhi-k-s1 12s infinite}.kbhi-step.s2{animation:kbhi-k-s2 12s infinite}.kbhi-step.s3{animation:kbhi-k-s3 12s infinite}',
      '.kbhi-mm{direction:ltr;position:relative;width:300px;max-width:100%;height:176px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);overflow:hidden;font-size:10px;color:var(--dsw-alias-label-primary);user-select:none;pointer-events:none}',
      '.kbhi-mm-bar{position:absolute;left:0;right:0;top:0;height:26px;display:flex;align-items:center;gap:8px;padding:0 10px;border-bottom:1px solid var(--dsw-alias-border-l2);font-weight:600}',
      // The drawing is an example: what it names is not an item of the page under it (a « PDF · Installing… » beside the real, installed PDF card) It sits next to the title: the close cross of a one-column card covers the bar's right end.
      '.kbhi-mm-tag{flex:none;padding:1px 6px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2);font-size:9px;font-weight:500;color:var(--dsw-alias-label-secondary)}',
      '.kbhi-mm-row{position:absolute;left:8px;right:8px;height:32px;display:flex;align-items:center;gap:7px;padding:0 8px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}',
      '.kbhi-mm-row.r0{top:34px}.kbhi-mm-row.r1{top:118px}',
      '.kbhi-mm-row.hot{top:72px;height:40px;animation:kbhi-k-hot 12s infinite}',
      // The progress bar sits 4 px above the row's bottom edge: the text block rises so the bar clears the state line instead of touching it.
      '.kbhi-mm-row.hot .kbhi-mm-i{margin-bottom:7px}',
      '.kbhi-mm-b{width:18px;height:18px;flex:none;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}',
      '.kbhi-mm-i{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;position:relative}',
      '.kbhi-mm-n{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.kbhi-mm-st{position:relative;height:11px;color:var(--dsw-alias-label-secondary);font-size:9px}',
      '.kbhi-mm-st>span{position:absolute;left:0;top:0;white-space:nowrap;opacity:0}',
      '.kbhi-mm-st>.t3{opacity:1;animation:kbhi-k-st3 12s infinite}.kbhi-mm-st>.t1{animation:kbhi-k-st1 12s infinite}.kbhi-mm-st>.t2{animation:kbhi-k-st2 12s infinite}',
      // The four labels share one cell of a grid, right-aligned: the slot is as wide as the longest of them (« Create with the agent » was
      // cut to « eate with the age » in a fixed 92px slot), and never more than 62% of the row.
      '.kbhi-mm-acts{position:relative;display:grid;justify-items:end;min-width:92px;max-width:62%;height:20px;flex:none}',
      '.kbhi-mm-acts>*{grid-area:1/1;height:20px;box-sizing:border-box;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;padding:0 7px;font-size:9px;font-weight:600;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}',
      '.kbhi-mm-go,.kbhi-mm-us{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);opacity:0}',
      '.kbhi-mm-go{animation:kbhi-k-go 12s infinite}.kbhi-mm-us{animation:kbhi-k-us 12s infinite}',
      '.kbhi-mm-pa{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);opacity:0;animation:kbhi-k-pa 12s infinite}',
      '.kbhi-mm-done{border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff);opacity:1;animation:kbhi-k-done 12s infinite}',
      '.kbhi-mm-track{position:absolute;left:0;right:0;bottom:-4px;height:3px;border-radius:99px;background:var(--dsw-alias-bg-layer-3);opacity:0;animation:kbhi-k-track 12s infinite}',
      '.kbhi-mm-fill{display:block;height:100%;width:100%;border-radius:99px;background:var(--dsw-alias-brand-primary);animation:kbhi-k-fill 12s linear infinite}',
      '.kbhi-mm-cur{position:absolute;left:150px;top:130px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:11px solid var(--dsw-alias-label-primary);transform-origin:50% 100%;opacity:0;animation:kbhi-k-cur 12s infinite;filter:drop-shadow(0 1px 1px rgba(0,0,0,.5))}',
      '@keyframes kbhi-k-hot{0%,14%{opacity:0;transform:translateY(8px)}20%,93%{opacity:1;transform:none}98%,100%{opacity:0;transform:translateY(8px)}}',
      '@keyframes kbhi-k-st1{0%,19%{opacity:0}21%,32%{opacity:1}34%,100%{opacity:0}}',
      '@keyframes kbhi-k-st2{0%,33%{opacity:0}35%,62%{opacity:1}64%,100%{opacity:0}}',
      '@keyframes kbhi-k-st3{0%,63%{opacity:0}65%,94%{opacity:1}98%,100%{opacity:0}}',
      '@keyframes kbhi-k-go{0%,19%{opacity:0}21%,32%{opacity:1;transform:none}33%{opacity:1;transform:scale(.92)}35%,100%{opacity:0}}',
      '@keyframes kbhi-k-pa{0%,34%{opacity:0}36%,62%{opacity:1}64%,100%{opacity:0}}',
      '@keyframes kbhi-k-us{0%,63%{opacity:0}65%,71%{opacity:1;transform:none}73%{opacity:1;transform:scale(.92)}76%,100%{opacity:0}}',
      '@keyframes kbhi-k-done{0%,76%{opacity:0}79%,94%{opacity:1}98%,100%{opacity:0}}',
      '@keyframes kbhi-k-track{0%,33%{opacity:0}35%,76%{opacity:1}79%,100%{opacity:0}}',
      '@keyframes kbhi-k-fill{0%,34%{width:0}62%,100%{width:100%}}',
      '@keyframes kbhi-k-cur{0%{left:150px;top:130px;opacity:0;transform:rotate(-30deg) scale(1)}4%{left:150px;top:130px;opacity:1}28%{left:150px;top:130px}32%{left:238px;top:92px}33%{transform:rotate(-30deg) scale(1)}34%{transform:rotate(-30deg) scale(.8)}36%{transform:rotate(-30deg) scale(1)}70%{left:238px;top:92px}72%{transform:rotate(-30deg) scale(.8)}74%{transform:rotate(-30deg) scale(1)}90%{left:238px;top:92px;opacity:1}94%,100%{opacity:0}}',
      '@keyframes kbhi-k-s1{0%,32%{opacity:1}35%,96%{opacity:.7}99%,100%{opacity:1}}',
      '@keyframes kbhi-k-s2{0%,33%{opacity:.7}36%,64%{opacity:1}67%,100%{opacity:.7}}',
      '@keyframes kbhi-k-s3{0%,65%{opacity:.7}68%,95%{opacity:1}98%,100%{opacity:.7}}',
      // On a phone (R-A5-03), AFTER the base rules it overrides (an earlier @media loses to .kbhi-x / .kbhi-h): one column, the dismiss cross is a 44 px target (it was 26 x 36), and the drawn mini-mock (decorative, text of 9 px)
      // is left out so the steps are what the first screen shows instead of the page starting below the fold.
      // In the card of the (i) the drawing is always shown (one column, even on a phone) and the steps follow it.
      '.kbhi-emb{display:flex;flex-direction:column;gap:12px;margin:4px 0}',
      '.kbhp-pop .kbhi-mm{display:block;width:100%}',
      '.kbhi-emb .kbhi-h{padding-inline-end:0}',
      '@media (max-width:700px){.kbhi{display:block}.kbhi-mm{display:none}.kbhi-x{top:0;inset-inline-end:0;width:44px;height:44px}.kbhi-h{padding-inline-end:44px}}',
      '@media (prefers-reduced-motion:reduce){.kbhi-mm *,.kbhi-step{animation:none !important}.kbhi-step{opacity:1}}',
      // The animation on a page of DSH itself: the button on the right, then the animation, in the host node made after the page's introduction.
      '.kbni{display:flex;flex-direction:column;gap:10px;margin-top:6px}',
      '.kbni-row{display:flex;justify-content:flex-end}',
      '.kbni .kbhi{margin:0}',
      '.kbsu-right{display:inline-flex;flex-wrap:wrap;gap:8px;align-items:center}',
      '.kbsu-sw{position:relative;flex:none;width:36px;height:20px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);padding:0}',
      '.kbsu-sw::before{content:"";position:absolute;inset:-3px 0}',
      '.kbsu-sw i{position:absolute;inset-inline-start:2px;top:2px;width:14px;height:14px;border-radius:999px;background:var(--dsw-alias-label-secondary);transition:inset-inline-start .15s ease}',
      '.kbsu-sw.on{background:var(--kybernos-accent,var(--dsw-alias-brand-primary));border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary))}.kbsu-sw.on i{inset-inline-start:18px;background:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground))}',
      '.kbsu-note{margin:0;font-size:12.5px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere;white-space:pre-line}',
      '.kbsu-cfg{border-top:1px solid var(--dsw-alias-border-l1);padding-top:12px}',
      // the module's own page
      '.kbsu-crumb{display:flex;gap:8px;align-items:center;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-hero{display:flex;flex-wrap:wrap;gap:18px;align-items:center;padding:20px;border-radius:16px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.kbsu-htitle{flex:1;min-width:220px;display:flex;flex-direction:column;gap:6px}',
      '.kbsu-htitle h4{margin:0;font-size:24px;font-weight:800;letter-spacing:-.01em}',
      '.kbsu-htitle p{margin:0;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-hact{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.kbsu-cols{display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:14px;align-items:start}',
      '.kbsu-panel{border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.kbsu-tabs{display:flex;gap:4px;padding:0 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.kbsu-tabs button{border:0;background:none;height:42px;padding:0 10px;color:var(--dsw-alias-label-secondary);border-bottom:2px solid transparent;font:inherit}',
      '.kbsu-tabs button[aria-selected="true"]{color:var(--dsw-alias-label-primary);border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary))}',
      '.kbsu-body{padding:18px;display:flex;flex-direction:column;gap:16px}',
      '.kbsu-body p{margin:0;color:var(--dsw-alias-label-secondary);max-width:68ch}',
      '.kbsu-body h5{margin:0;font-size:14px}',
      '.kbsu-ticks{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:9px}',
      '.kbsu-ticks li{display:flex;gap:10px;align-items:flex-start;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-ticks li::before{content:"✓";flex:none;width:18px;height:18px;border-radius:6px;margin-top:1px;display:grid;place-items:center;font-size:11px;font-weight:700;color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--c) 30%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c) 60%,transparent)}',
      '.kbsu-dl{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px 10px;font-size:13px;margin:0}',
      '.kbsu-dl dt{color:var(--dsw-alias-label-tertiary)}.kbsu-dl dd{margin:0;overflow-wrap:anywhere}',
      '.kbsu-side{padding:16px;display:flex;flex-direction:column;gap:12px}',
      '@media (max-width:700px){.kbsu-cols{grid-template-columns:1fr}.kbsu-fgrid{grid-template-columns:1fr}}',
      '@media print{.kbsu-crumb,.kbsu-hact,.kbsu-tabs,.kbsu-ov,.kbsu-bar,.kbsu-filt,.kbsu-head{display:none!important}.kbsu-cols{grid-template-columns:1fr}.kbsu-panel,.kbsu-hero{border:1px solid var(--dsw-alias-border-l2);box-shadow:none;break-inside:avoid}}',
      '.kbsu-empty{padding:24px;text-align:center;color:var(--dsw-alias-label-tertiary);border:1px dashed var(--dsw-alias-border-l2);border-radius:12px}',
      '.kbsu-search-empty{display:flex;flex-direction:column;align-items:center;gap:10px}',
      // view toggle, order line, screen-reader announcements
      '.kbsu-seg.view button{display:inline-flex;align-items:center;gap:6px}',
      '.kbsu-subbar{display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:space-between;align-items:baseline}',
      '.kbsu-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
      // list view: one flat list, one row per module
      '.kbsu-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}',
      '.kbsu-row{position:relative;min-width:0;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.kbsu-row.dim{opacity:.85}.kbsu-row.dragging{opacity:.7}',
      '.kbsu-row.drop-before::before,.kbsu-row.drop-after::after{content:"";position:absolute;inset-inline:8px;height:3px;border-radius:3px;background:var(--kybernos-accent,var(--dsw-alias-brand-primary));pointer-events:none}',
      '.kbsu-row.drop-before::before{top:-6px}.kbsu-row.drop-after::after{bottom:-6px}',
      '.kbsu-rowmain{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:9px 12px}',
      '.kbsu-grip{display:grid;place-items:center;flex:none;width:18px;height:34px;color:var(--dsw-alias-label-tertiary);cursor:grab}',
      '.kbsu-grip:hover{color:var(--dsw-alias-label-secondary)}.kbsu-grip:active{cursor:grabbing}',
      '.kbsu-rowname{flex:1 1 200px;min-width:0}',
      '.kbsu-rowname b{display:block;font-size:15px;font-weight:600;letter-spacing:-.2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.kbsu-rowname .kbsu-promise{display:block;font-size:12.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.kbsu-famcol{flex:0 0 150px;min-width:0;display:flex}',
      '.kbsu-famtag{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.kbsu-row .kbsu-st{flex:0 0 150px}',
      '.kbsu-rowact{flex:0 0 auto;min-width:128px;justify-content:flex-end}',
      '.kbsu-mv{display:inline-flex;gap:4px;flex:none}',
      '.kbsu-ib{display:grid;place-items:center;width:28px;height:28px;padding:0;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary)}',
      '.kbsu-ib:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}',
      '.kbsu-row .kbsu-note{margin:0 12px 10px}',
      '.kbsu-row .kbsu-cfg{margin:0 12px 12px}',
      // A row is one line while the list is wide enough. Narrower (the list's own width, not the
      // viewport's: Settings has a sidebar), it takes two: grip, tile, name and move buttons, then
      // family, status and actions (an empty ::after forces the break).
      '.kbsu-list{container-type:inline-size}',
      '@container (max-width:860px){.kbsu-rowmain{row-gap:4px}.kbsu-rowmain::after{content:"";order:1;flex:0 0 100%;height:0}.kbsu-rowname{flex-basis:120px}.kbsu-mv{order:1}.kbsu-famcol{order:2;flex:0 1 auto}.kbsu-row .kbsu-st{order:2;flex:1 1 auto}.kbsu-rowact{order:2;min-width:0}}',
      '@media (max-width:520px){.kbsu-headr{align-items:flex-start}.kbsu-meta{justify-content:flex-start}}',
      '@media (max-width:520px){.kbsu-bar>.kbsu-search{flex-basis:100%}.kbsu-clear{width:36px;height:36px;margin-inline-end:-8px}}',
      // ── Plugins made by other people ──
      '.kbsu-grid.one{grid-template-columns:minmax(0,1fr)}',
      '.kbsu-pcard.dim{opacity:.9}',
      '.kbsu-chip.fam{white-space:nowrap}',
      '.kbsu-drafts{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}',
      '.kbsu-draft{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}',
      '.kbsu-dname{display:flex;flex-direction:column;min-width:0}.kbsu-dname small{color:var(--dsw-alias-label-tertiary);font-size:12px}',
      '.kbsu-pnotes{display:flex;flex-direction:column;gap:8px}',
      '.kbsu-pempty{display:flex;flex-direction:column;align-items:center;gap:10px}.kbsu-pempty p{margin:0;max-width:60ch}',
      '.kbsu-li{display:flex;gap:12px;align-items:baseline;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.kbsu-m{color:var(--dsw-alias-label-secondary);text-align:end;display:flex;flex-wrap:wrap;gap:4px 6px;justify-content:flex-end}',
      '.kbsu-confirm{display:flex;flex-direction:column;gap:8px;margin-top:14px}',
      '.kbsu-banner.soft{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}',
      '.kbsu-portal{display:contents}',
      '.kbsu-ov{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.45)}',
      '.kbsu-dlg{display:flex;flex-direction:column;gap:12px;width:min(520px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:20px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 20px 60px rgba(0,0,0,.35);outline:0}',
      '.kbsu-dlg.large{width:min(760px,100%)}',
      '.kbsu-dlg h5{margin:0;font-size:17px;font-weight:700}',
      '.kbsu-dlg p{margin:0}',
      '.kbsu-dft{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:4px}',
      // A long text (Read and accept) scrolls inside the dialog: its buttons stay in view.
      '.kbsu-dlg.large .kbsu-dft{position:sticky;bottom:-20px;padding:12px 0 0;margin-top:0;background:var(--dsw-alias-bg-layer-1)}',
      '.kbsu-addrow{display:flex;gap:12px;align-items:center;width:100%;text-align:start;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.kbsu-addrow:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary)}',
      '.kbsu-addrow>span:nth-child(2){flex:1;min-width:0}.kbsu-addrow b{display:block}.kbsu-addrow small{display:block;color:var(--dsw-alias-label-secondary);margin-top:2px}',
      '.kbsu-aico{flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--dsw-alias-bg-layer-3)}',
      '.kbsu-keyrow{display:flex;gap:8px}',
      '.kbsu-keyrow input,.kbsu-dlg textarea{flex:1;min-width:0;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:13px ui-monospace,Menlo,monospace}',
      '.kbsu-dlg textarea{height:auto;padding:8px 10px;width:100%;box-sizing:border-box;resize:vertical}',
      '.kbsu-drop{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:14px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px}',
      '.kbsu-read{display:flex;flex-direction:column;gap:10px}.kbsu-read h6{margin:0;font-size:15px}.kbsu-read small{color:var(--dsw-alias-label-secondary);font-weight:400}',
      '.kbsu-goal{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border-radius:12px;background:var(--dsw-alias-bg-layer-2)}',
      '.kbsu-pre{margin:0;padding:10px;border-radius:9px;background:var(--dsw-alias-bg-layer-3);font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto}'
    ].join('\n')

    // The artwork of a module: a 32px glyph in three tones (a / b translucent fills, l strokes, w solid, d shade), drawn on a
    // tile coloured by the module's family. The catalogue names the glyph (`glyphe`); an unknown name falls back to the cube.
    const GLYPHES = {
      // Two machines of a rack and an arrow that brings the work back (kybernos-remote-computers).
      rack:'<rect class="a" x="4" y="4" width="24" height="10" rx="3"/><rect class="b" x="4" y="17" width="13" height="10" rx="3"/><path class="l" d="M7 4h18a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM14 27H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3h7M9 9h.01M14 9h9M9 22h.01M28 22H18M22 18l-4 4 4 4"/>',
      // A smartphone plugged into a USB cable (kybernos-phone-usb).
      usbphone:'<rect class="a" x="8" y="3" width="16" height="22" rx="3"/><rect class="b" x="11" y="7" width="10" height="13" rx="1.5"/><path class="l" d="M11 3h10a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM14 22.5h4M16 25v4M13 29h6"/>',
      // A folder with a photo and a page sticking out: what Kaby filed for you (kybernos-documents).
      files:'<path class="a" d="M3 9a3 3 0 0 1 3-3h6l3 3h11a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z"/><path class="b" d="M3 13h26v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z"/><path class="l" d="M3 9a3 3 0 0 1 3-3h6l3 3h11a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 13h26M9 18.5l3 3 3-2.5 4 4M20 17.5h4"/>',
      // An open book: local document knowledge base and Markdown wiki (kybernos-knowledge).
      book:'<path class="a" d="M4 6.5c3.5-1 8-1 12 1.5V26c-4-2-8.5-2-12-1z"/><path class="b" d="M28 6.5c-3.5-1-8-1-12 1.5V26c4-2 8.5-2 12-1z"/><path class="l" d="M4 6.5c3.5-1 8-1 12 1.5 4-2.5 8.5-2.5 12-1.5V25c-3.5-1-8-1-12 1-4-2-8.5-2-12-1zM16 8v18M8 12.5h4.5M8 16.5h4.5M19.5 12.5H24M19.5 16.5H24"/>',
      // A line of text with one word hidden: the personal data that does not leave (kybernos-pii).
      mask:'<path class="a" d="M5 12.5h22v7H5z"/><path class="b" d="M15 12.5h12v7H15z"/><path class="l" d="M5 12.5h22v7H5zM5 7.5h14M5 24.5h17M10 16h.01M14 16h.01M18 16h.01M22 16h.01"/>',
      // A shield: deterministic security guard for tools and secrets (kybernos-guard).
      shield:'<path class="a" d="M16 3.5L6.5 7.5v8c0 6.2 4.1 10.7 9.5 13 5.4-2.3 9.5-6.8 9.5-13v-8z"/><path class="b" d="M16 3.5v25c5.4-2.3 9.5-6.8 9.5-13v-8z"/><path class="l" d="M16 3.5L6.5 7.5v8c0 6.2 4.1 10.7 9.5 13 5.4-2.3 9.5-6.8 9.5-13v-8zM12 16l2.8 2.8L20.5 13"/>',
      // A smiling face with a small plus: emoji reactions on the chat's messages (kybernos-reactions).
      smile:'<circle class="a" cx="15" cy="17" r="11"/><path class="b" d="M15 6a11 11 0 0 1 0 22z"/><path class="l" d="M10 20c2.6 3 7.4 3 10 0M11 14h.01M19 14h.01M26 3v6M23 6h6"/><circle class="w" cx="11" cy="14" r="1.4"/><circle class="w" cx="19" cy="14" r="1.4"/>',
      // Two speech bubbles, one answering the other: the agents of a team talking (kybernos-team-chat).
      teamtalk:'<path class="a" d="M4 5h16v11H10l-4 4v-4H4z"/><path class="b" d="M14 19h9v-8h5v12h-2v4l-4-4h-8z"/><path class="l" d="M4 5h16v11H10l-4 4v-4H4zM23 11h5v12h-2v4l-4-4h-8v-4"/><circle class="w" cx="9" cy="10.5" r="1.3"/><circle class="w" cx="15" cy="10.5" r="1.3"/>',
      // A padlock: the local vault of logins, API keys and cards (kybernos-vault).
      lock:'<path class="a" d="M7 14h18v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><path class="b" d="M16 14h9v11a2 2 0 0 1-2 2h-7z"/><path class="l" d="M11 14v-3.5a5 5 0 0 1 10 0V14M7 14h18v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM16 19v3.5"/>',
      // A door: how an outside assistant on this computer reaches your Kaby (kybernos-door).
      door:'<path class="a" d="M8 4h14a2 2 0 0 1 2 2v20H8z"/><path class="b" d="M16 4h6a2 2 0 0 1 2 2v20h-8z"/><path class="l" d="M8 4h14a2 2 0 0 1 2 2v20H8zM5 26.5h22"/><circle class="w" cx="20" cy="15.5" r="1.4"/>',
      // A bell: something finished or needs you (kybernos-pulse).
      bell:'<path class="a" d="M16 3.5a8 8 0 0 0-8 8v5.5l-3 5.5h22l-3-5.5v-5.5a8 8 0 0 0-8-8z"/><path class="b" d="M16 3.5a8 8 0 0 1 8 8v5.5l3 5.5H16z"/><path class="l" d="M16 3.5a8 8 0 0 0-8 8v5.5l-3 5.5h22l-3-5.5v-5.5a8 8 0 0 0-8-8zM12.5 26.5a3.5 3.5 0 0 0 7 0"/><circle class="w" cx="16" cy="3.2" r="1.4"/>',
      // A paper plane: a message or an instruction handed to another chat (kybernos-session-msg).
      send:'<path class="a" d="M3.5 15L28.5 4.5l-9 23.5-3.8-9.2z"/><path class="b" d="M28.5 4.5L15.7 18.8l3.8 9.2z"/><path class="l" d="M3.5 15L28.5 4.5l-9 23.5-3.8-9.2zM15.7 18.8L28.5 4.5"/><circle class="w" cx="18.5" cy="13.5" r="1.5"/>',
      // A screen with a block picked out by four handles: a mockup you edit by clicking on it (kybernos-maquettes).
      mockup:'<rect class="a" x="3" y="4" width="26" height="22" rx="3"/><path class="b" d="M3 7a3 3 0 0 1 3-3h20a3 3 0 0 1 3 3v3H3z"/><rect class="l" x="3" y="4" width="26" height="22" rx="3"/><path class="l" d="M3 10h26M7.5 15h6M7.5 19h4"/><rect class="l" x="15.5" y="14" width="10" height="8" rx="1.5"/><circle class="w" cx="15.5" cy="14" r="1.4"/><circle class="w" cx="25.5" cy="14" r="1.4"/><circle class="w" cx="15.5" cy="22" r="1.4"/><circle class="w" cx="25.5" cy="22" r="1.4"/>',
      // A page and a grid with a pencil: a Word or Excel file you change in place (kybernos-office).
      office:'<path class="a" d="M5 3h14l6 6v20H5z"/><path class="b" d="M19 3l6 6h-6z"/><path class="l" d="M5 3h14l6 6v20H5zM9.5 15h11M9.5 19h11M9.5 23h6M15 15v8"/><path class="w" d="M20.5 24l4.5-4.5 2.5 2.5-4.5 4.5-3.2.7z"/>',
      // A globe: the web pages the assistant opens (Browser Use).
      globe:'<circle class="a" cx="16" cy="16" r="13"/><path class="l" d="M16 3a13 13 0 1 0 0 26a13 13 0 1 0 0-26M3.5 16h25M16 3.5c-9 8-9 17 0 25M16 3.5c9 8 9 17 0 25"/>',
      cube:'<path class="a" d="M16 3.5l11.5 6.5v12L16 28.5 4.5 22V10z"/><path class="b" d="M16 16l11.5-6v12L16 28.5z"/><path class="l" d="M16 3.5l11.5 6.5v12L16 28.5 4.5 22V10zM4.5 10L16 16l11.5-6M16 16v12.5"/><circle class="w" cx="16" cy="16" r="1.8"/>',
      palette:'<path class="a" d="M16 3a13 13 0 1 0 0 26c2 0 3-1.2 3-2.6 0-1.9-1.6-2.2-1.6-3.8 0-1.4 1.1-2.2 2.6-2.2H23a6 6 0 0 0 6-6C29 8 23.5 3 16 3z"/><path class="l" d="M16 3a13 13 0 1 0 0 26c2 0 3-1.2 3-2.6 0-1.9-1.6-2.2-1.6-3.8 0-1.4 1.1-2.2 2.6-2.2H23a6 6 0 0 0 6-6C29 8 23.5 3 16 3z"/><circle class="w" cx="9.5" cy="14" r="2"/><circle class="w" cx="14" cy="8.5" r="2"/><circle class="w" cx="20.5" cy="9" r="2"/><circle class="b" cx="9" cy="20" r="2"/>',
      lang:'<rect class="a" x="3" y="4" width="17" height="14" rx="4"/><path class="d" d="M9 18l-1 5 5-4z"/><path class="l" d="M7.5 13.5L11.5 7l4 6.5M9 11.5h5"/><rect class="b" x="12" y="13" width="17" height="14" rx="4"/><path class="l" d="M17.5 17.5h8M21.5 16v1.5M18.5 24c3-1.5 4.5-3.5 5.2-6.5M24.5 24c-3-1-4.5-3-5-6.5"/>',
      chat:'<rect class="a" x="3" y="4" width="20" height="14" rx="4"/><rect class="b" x="9" y="12" width="20" height="14" rx="4"/><path class="l" d="M13.5 17.5h11M13.5 21h6"/><circle class="w" cx="8" cy="9" r="1.4"/><circle class="w" cx="12.5" cy="9" r="1.4"/><circle class="w" cx="17" cy="9" r="1.4"/>',
      // A shop front with a line of text on its wall: the public assistant of a shop.
      desk:'<path class="a" d="M4 6h24l2 6a4 4 0 0 1-8 0 4 4 0 0 1-8 0 4 4 0 0 1-8 0z"/><rect class="b" x="6" y="15" width="20" height="12" rx="2"/><path class="l" d="M4 6h24l2 6a4 4 0 0 1-8 0 4 4 0 0 1-8 0 4 4 0 0 1-8 0zM6 17v10h20V17M11 20h10M11 23.5h6"/><circle class="w" cx="22" cy="23.5" r="1.2"/>',
      info:'<circle class="a" cx="16" cy="16" r="13"/><circle class="l" cx="16" cy="16" r="13"/><circle class="b" cx="16" cy="16" r="8"/><path class="l" d="M16 14.5v6.5"/><circle class="w" cx="16" cy="10.7" r="1.4"/>',
      bolt:'<path class="a" d="M18.5 2L6 18h8l-2.5 12L26 12h-8.5z"/><path class="l" d="M18.5 2L6 18h8l-2.5 12L26 12h-8.5z"/><path class="w" d="M26 3.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM5 6l.6 1.4L7 8l-1.4.6L5 10l-.6-1.4L3 8l1.4-.6z"/>',
      slash:'<rect class="a" x="3" y="3.5" width="26" height="25" rx="7"/><rect class="l" x="3" y="3.5" width="26" height="25" rx="7"/><path class="l" d="M19 9l-6 14"/><path class="b" d="M7.5 22h5v2.5h-5zM20 22h4.5v2.5H20z"/>',
      refresh:'<circle class="a" cx="16" cy="16" r="12"/><path class="l" d="M6 14a10 10 0 0 1 17.5-5.5L26 11M26 5v6h-6M26 18a10 10 0 0 1-17.5 5.5L6 21M6 27v-6h6"/><circle class="w" cx="16" cy="16" r="2.6"/>',
      cpu:'<path class="l" d="M11 2v4M16 2v4M21 2v4M11 26v4M16 26v4M21 26v4M2 11h4M2 16h4M2 21h4M26 11h4M26 16h4M26 21h4"/><rect class="a" x="6" y="6" width="20" height="20" rx="4"/><rect class="l" x="6" y="6" width="20" height="20" rx="4"/><rect class="b" x="11" y="11" width="10" height="10" rx="2"/><path class="d" d="M13.5 16h5M16 13.5v5"/>',
      home:'<path class="a" d="M3 15L16 4l13 11v12H3z"/><path class="l" d="M3 15L16 4l13 11M6 13v14h20V13"/><rect class="b" x="11.5" y="14" width="9" height="9" rx="2"/><path class="l" d="M14 17h4M14 20h4"/>',
      route:'<circle class="b" cx="6.5" cy="16" r="3.5"/><path class="l" d="M10 16h5.5c2 0 3-2.5 5-6.5M15.5 16c2 0 3 0 5 0M15.5 16c2 0 3 2.5 5 6.5"/><rect class="a" x="21" y="4" width="8" height="8" rx="2.5"/><rect class="a" x="21" y="12.5" width="8" height="7" rx="2.5"/><rect class="b" x="21" y="21" width="8" height="8" rx="2.5"/><path class="l" d="M23 25l1.6 1.8L27.4 23"/><path class="l" d="M23 7l4 2M27 7l-4 2"/>',
      flow:'<rect class="a" x="3" y="5" width="17" height="5" rx="2.5"/><rect class="b" x="3" y="13.5" width="26" height="5" rx="2.5"/><rect class="a" x="3" y="22" width="12" height="5" rx="2.5"/><path class="w" d="M22 6.8l5 .9-5 .9z"/><path class="l" d="M25 22v7M25 22.5l5 1.8-5 1.8"/>',
      slides:'<rect class="a" x="3" y="4" width="26" height="18" rx="3"/><rect class="l" x="3" y="4" width="26" height="18" rx="3"/><path class="b" d="M8 19v-5h3v5zM13 19v-8h3v8zM18 19v-3h3v3z"/><path class="l" d="M23 14l2.5-3"/><path class="l" d="M10 27h12M16 22v5"/>',
      bricks:'<path class="a" d="M3 20l7 4v5l-7-4z"/><path class="b" d="M10 24l9-5v5l-9 5z"/><path class="a" d="M10 12l7 4-7 4-7-4z"/><path class="b" d="M17 7l7 4-7 4-7-4z"/><path class="l" d="M10 12l7 4-7 4-7-4zM17 7l7 4-7 4-7-4zM3 20l7 4 9-5"/><circle class="w" cx="17" cy="11" r="1.2"/><circle class="w" cx="10" cy="16" r="1.2"/>',
      box3d:'<path class="a" d="M16 3l12 7v12L16 29 4 22V10z"/><path class="l" d="M16 3l12 7v12L16 29 4 22V10zM4 10l12 7 12-7M16 17v12"/><path class="b" d="M16 17l12-7v12L16 29z"/><circle class="w" cx="16" cy="3" r="1.6"/><circle class="w" cx="28" cy="10" r="1.6"/><circle class="w" cx="4" cy="10" r="1.6"/><circle class="w" cx="16" cy="29" r="1.6"/>',
      motion:'<rect class="a" x="3" y="4" width="26" height="16" rx="4"/><rect class="l" x="3" y="4" width="26" height="16" rx="4"/><path class="l" d="M7 16c4-8 8-8 11-4s5 1 7-3"/><circle class="b" cx="18" cy="12" r="3"/><circle class="w" cx="9.5" cy="14" r="1.2"/><path class="l" d="M5 26h22"/><path class="w" d="M9 23.5l2.5 2.5L9 28.5 6.5 26zM16 23.5l2.5 2.5-2.5 2.5-2.5-2.5zM23 23.5l2.5 2.5-2.5 2.5-2.5-2.5z"/>',
      // A clapperboard with a play triangle: local video projects (kybernos-studio).
      studio:'<rect class="a" x="4" y="14" width="24" height="14" rx="3"/><path class="l" d="M4 17a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path class="b" d="M4 11.5l22-4 1.1 5-22 4z"/><path class="l" d="M4 11.5l22-4 1.1 5-22 4z"/><path class="w" d="M8 10.3l3-.5-1.8 5-3 .5zM14 9.2l3-.5-1.8 5-3 .5zM20 8.1l3-.5-1.8 5-3 .5zM14.5 18l6 3.5-6 3.5z"/>',
      app:'<rect class="a" x="5" y="3" width="22" height="26" rx="6"/><rect class="l" x="5" y="3" width="22" height="26" rx="6"/><rect class="b" x="9" y="8" width="14" height="9" rx="2.5"/><path class="l" d="M12 23.5h8"/><path class="w" d="M16 10.5v4M14 12.5h4"/>',
      link:'<path class="l" d="M13 19a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-1.5 1.5M19 13a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l1.5-1.5"/><rect class="b" x="2" y="2" width="10" height="7" rx="2.5"/><rect class="b" x="20" y="23" width="10" height="7" rx="2.5"/><path class="d" d="M4.5 5.5h5M22.5 26.5h5"/>',
      flowc:'<rect class="b" x="11" y="2.5" width="10" height="6" rx="2.5"/><path class="a" d="M16 12l6 4.5-6 4.5-6-4.5z"/><path class="l" d="M16 12l6 4.5-6 4.5-6-4.5zM16 8.5V12M16 21v3M22 16.5h3.5V24M10 16.5H6.5V24"/><rect class="b" x="2" y="24" width="9" height="6" rx="2"/><rect class="b" x="21" y="24" width="9" height="6" rx="2"/><rect class="a" x="11.5" y="24" width="9" height="6" rx="2"/>',
      db:'<path class="a" d="M4 7v18c0 2.2 5.4 4 12 4s12-1.8 12-4V7z"/><ellipse class="b" cx="16" cy="7" rx="12" ry="4"/><path class="l" d="M4 7v18c0 2.2 5.4 4 12 4s12-1.8 12-4V7M4 16c0 2.2 5.4 4 12 4s12-1.8 12-4"/><ellipse class="l" cx="16" cy="7" rx="12" ry="4"/><circle class="w" cx="22" cy="23.5" r="1.3"/>',
      play:'<rect class="a" x="3" y="5" width="26" height="18" rx="4"/><rect class="l" x="3" y="5" width="26" height="18" rx="4"/><circle class="b" cx="16" cy="14" r="5.5"/><path class="w" d="M14.6 11.5l4.4 2.5-4.4 2.5z"/><path class="l" d="M6 27h20"/><circle class="w" cx="14" cy="27" r="1.7"/>',
      plug:'<path class="l" d="M11 3v6M21 3v6"/><path class="a" d="M7 9h18v6a9 9 0 0 1-18 0z"/><path class="l" d="M7 9h18v6a9 9 0 0 1-18 0zM16 24v5"/><circle class="b" cx="16" cy="14" r="3.5"/><path class="w" d="M26 4.5l1 2.3 2.3 1-2.3 1-1 2.3-1-2.3-2.3-1 2.3-1z"/>',
      pc:'<rect class="a" x="3" y="5" width="26" height="17" rx="3"/><rect class="l" x="3" y="5" width="26" height="17" rx="3"/><path class="l" d="M10 27h12M16 22v5"/><path class="b" d="M20.5 18H12a3.5 3.5 0 1 1 .8-6.9 4.5 4.5 0 0 1 8.4 1.4 2.8 2.8 0 0 1-.7 5.5z"/>',
      wrench:'<path class="a" d="M20.5 4.5a7 7 0 0 0-6.8 9L3.5 23.7a3 3 0 0 0 4.3 4.3L18 17.8a7 7 0 0 0 9-6.8l-4 4-3.6-.6-.6-3.6 4-4a7 7 0 0 0-2.3-.3z"/><path class="l" d="M20.5 4.5a7 7 0 0 0-6.8 9L3.5 23.7a3 3 0 0 0 4.3 4.3L18 17.8a7 7 0 0 0 9-6.8l-4 4-3.6-.6-.6-3.6 4-4a7 7 0 0 0-2.3-.3z"/><circle class="w" cx="7" cy="25" r="1.4"/>',
      cloud:'<path class="a" d="M24 25H9a7 7 0 1 1 1.6-13.8A8 8 0 0 1 26 13.6 5.7 5.7 0 0 1 24 25z"/><path class="l" d="M24 25H9a7 7 0 1 1 1.6-13.8A8 8 0 0 1 26 13.6 5.7 5.7 0 0 1 24 25z"/><circle class="b" cx="16" cy="17.5" r="3"/><path class="l" d="M16 20.5v3"/>',
      brain:'<rect class="d" x="7" y="9" width="21" height="19" rx="4"/><rect class="a" x="5" y="6.5" width="21" height="19" rx="4"/><rect class="b" x="9" y="3" width="19" height="19" rx="4"/><path class="l" d="M13.5 9.5h10M13.5 13h10M13.5 16.5h6"/><path class="w" d="M23.5 18.3l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z"/>',
      suite:'<rect class="a" x="4" y="4" width="10" height="10" rx="3"/><rect class="b" x="18" y="4" width="10" height="10" rx="3"/><rect class="b" x="4" y="18" width="10" height="10" rx="3"/><rect class="a" x="18" y="18" width="10" height="10" rx="3"/><rect class="l" x="4" y="4" width="10" height="10" rx="3"/><rect class="l" x="18" y="4" width="10" height="10" rx="3"/><rect class="l" x="4" y="18" width="10" height="10" rx="3"/><rect class="l" x="18" y="18" width="10" height="10" rx="3"/><circle class="w" cx="23" cy="9" r="1.6"/>',
      agent:'<path class="b" d="M2 14h4v6H2zM26 14h4v6h-4z"/><rect class="a" x="6" y="9" width="20" height="16" rx="5"/><rect class="l" x="6" y="9" width="20" height="16" rx="5"/><path class="l" d="M16 9V5M12.5 5h7M12 21.5h8"/><circle class="w" cx="12" cy="16.5" r="2"/><circle class="w" cx="20" cy="16.5" r="2"/>',
      map:'<path class="a" d="M3 8l8-3 10 3 8-3v19l-8 3-10-3-8 3z"/><path class="b" d="M11 5l10 3v19l-10-3z"/><path class="l" d="M3 8l8-3 10 3 8-3v19l-8 3-10-3-8 3zM11 5v19M21 8v19"/><circle class="w" cx="16" cy="14" r="2"/>',
      branch:'<path class="l" d="M9 10.5v11M23 15.5c0 5-14 3-14 8"/><circle class="b" cx="9" cy="7" r="3.5"/><circle class="b" cx="9" cy="25" r="3.5"/><circle class="a" cx="23" cy="12" r="3.5"/><circle class="l" cx="9" cy="7" r="3.5"/><circle class="l" cx="9" cy="25" r="3.5"/><circle class="l" cx="23" cy="12" r="3.5"/>',
      doc:'<path class="a" d="M7 3h13l6 6v20H7z"/><path class="b" d="M20 3l6 6h-6z"/><path class="l" d="M7 3h13l6 6v20H7zM11.5 15h10M11.5 19h10M11.5 23h6"/><path class="w" d="M11 10.5h3M11 8h6"/>',
      // A journal sheet: what the machine sent out, line by line (kybernos-log).
      list:'<rect class="a" x="4" y="3" width="24" height="26" rx="5"/><path class="l" d="M4 8a5 5 0 0 1 5-5h14a5 5 0 0 1 5 5v16a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path class="l" d="M13 10h10M13 16h10M13 22h6"/><circle class="b" cx="9" cy="10" r="1.5"/><circle class="b" cx="9" cy="16" r="1.5"/><circle class="w" cx="9" cy="22" r="1.5"/>',
      tables:'<rect class="a" x="3" y="5" width="26" height="22" rx="3"/><path class="b" d="M3 8a3 3 0 0 1 3-3h20a3 3 0 0 1 3 3v4H3z"/><path class="l" d="M3 12h26M12 12v15M21 12v15"/><rect class="l" x="3" y="5" width="26" height="22" rx="3"/><circle class="w" cx="26" cy="8.5" r="1.3"/>',
      cal:'<rect class="a" x="3" y="6" width="26" height="22" rx="4"/><path class="b" d="M3 10a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3H3z"/><path class="l" d="M3 13h26M10 3v6M22 3v6"/><path class="l" d="M10 21l3 3 6-7"/>',
      summary:'<rect class="a" x="4" y="3" width="24" height="26" rx="4"/><path class="b" d="M4 7a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v3H4z"/><path class="l" d="M9.5 16.5l1.8 1.8 3.2-3.6M17.5 16.5h6M9.5 23l1.8 1.8 3.2-3.6M17.5 23h6"/>',
      kyber:'<circle class="a" cx="16" cy="16" r="12"/><path class="l" d="M12 9v14M12 16l8-7M14.5 15l6.5 8"/>',
      face:'<circle class="a" cx="16" cy="11.5" r="6"/><path class="a" d="M5 28c1-6 5.5-9 11-9s10 3 11 9z"/><circle class="l" cx="16" cy="11.5" r="6"/><path class="l" d="M5 28c1-6 5.5-9 11-9s10 3 11 9z"/><circle class="w" cx="14" cy="11" r="1.1"/><circle class="w" cx="18" cy="11" r="1.1"/>',
      phone:'<path class="a" d="M8 4h5l2.5 6.5-3.2 2a16 16 0 0 0 7.2 7.2l2-3.2 6.5 2.5v5a3 3 0 0 1-3 3A21 21 0 0 1 5 7a3 3 0 0 1 3-3z"/><path class="l" d="M8 4h5l2.5 6.5-3.2 2a16 16 0 0 0 7.2 7.2l2-3.2 6.5 2.5v5a3 3 0 0 1-3 3A21 21 0 0 1 5 7a3 3 0 0 1 3-3zM20 5.5a7.5 7.5 0 0 1 6.5 6.5M20 10a3 3 0 0 1 2 2"/>',
      mobile:'<rect class="a" x="9" y="3" width="14" height="26" rx="4"/><rect class="l" x="9" y="3" width="14" height="26" rx="4"/><path class="l" d="M14 7h4"/><path class="w" d="M16 24.5h.01"/>',
      phonechat:'<rect class="a" x="9" y="3" width="14" height="26" rx="4"/><rect class="l" x="9" y="3" width="14" height="26" rx="4"/><path class="b" d="M12 10h8a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4l-3 2.5V17h-1a1.5 1.5 0 0 1-1.5-1.5v-4A1.5 1.5 0 0 1 12 10z"/><path class="l" d="M14 13h4M14 15h2.5"/>',
      phonecpu:'<rect class="a" x="9" y="3" width="14" height="26" rx="4"/><rect class="l" x="9" y="3" width="14" height="26" rx="4"/><rect class="b" x="12" y="11" width="8" height="8" rx="1.5"/><path class="l" d="M14 8v3M18 8v3M14 19v3M18 19v3"/>',
      search:'<circle class="a" cx="13.5" cy="13.5" r="10"/><circle class="l" cx="13.5" cy="13.5" r="10"/><path class="b" d="M8 11.5a6 6 0 0 1 6-5"/><path class="l" d="M21 21l8 8"/><path class="l" d="M3.5 13.5h20M13.5 3.5c3 3 4 6 4 10s-1 7-4 10"/>',
      lens:'<circle class="a" cx="13.5" cy="13.5" r="10"/><circle class="l" cx="13.5" cy="13.5" r="10"/><path class="b" d="M8 11.5a6 6 0 0 1 6-5"/><path class="l" d="M21 21l8 8"/><path class="l" d="M9 11.5h9M9 15.5h6"/>',
      term:'<rect class="a" x="3" y="5" width="26" height="22" rx="4"/><path class="b" d="M3 9a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v3H3z"/><rect class="l" x="3" y="5" width="26" height="22" rx="4"/><circle class="w" cx="7.5" cy="8.5" r="1.1"/><circle class="w" cx="11" cy="8.5" r="1.1"/><circle class="w" cx="14.5" cy="8.5" r="1.1"/><path class="l" d="M8 17l4 3-4 3M15 23h7"/>',
      dash:'<rect class="a" x="3" y="4" width="12" height="15" rx="3"/><rect class="b" x="19" y="4" width="10" height="8" rx="3"/><rect class="b" x="3" y="23" width="12" height="6" rx="3"/><rect class="a" x="19" y="16" width="10" height="13" rx="3"/><path class="l" d="M7 14l2.5-3 2 2 2.5-4M22.5 24l2-3 2.5 2"/>',
      gauge:'<circle class="a" cx="16" cy="16" r="13"/><path class="b" d="M5 18a11 11 0 0 1 22 0z"/><circle class="l" cx="16" cy="16" r="13"/><path class="l" d="M16 18l5.5-6.5M9 23h14"/><circle class="w" cx="16" cy="18" r="1.8"/>',
      puzzle:'<path class="a" d="M5 9h7.5a3.5 3.5 0 0 1 7 0H27v7.5a3.5 3.5 0 0 0 0 7V27H5z"/><path class="l" d="M5 9h7.5a3.5 3.5 0 0 1 7 0H27v7.5a3.5 3.5 0 0 0 0 7V27H5z"/><circle class="w" cx="16" cy="19" r="1.6"/>',
      devices:'<rect class="a" x="3" y="7" width="20" height="14" rx="2.5"/><rect class="l" x="3" y="7" width="20" height="14" rx="2.5"/><path class="l" d="M1.5 25h23"/><rect class="b" x="19" y="13" width="9" height="15" rx="2.5"/><rect class="l" x="19" y="13" width="9" height="15" rx="2.5"/><path class="w" d="M23.5 25.5h.01"/>',
      server:'<rect class="a" x="4" y="5" width="24" height="9" rx="3"/><rect class="l" x="4" y="5" width="24" height="9" rx="3"/><path class="l" d="M9 9.5h.01M14 9.5h10"/><rect class="b" x="4" y="18" width="24" height="9" rx="3"/><rect class="l" x="4" y="18" width="24" height="9" rx="3"/><path class="w" d="M9 22.5h.01"/><path class="l" d="M14 22.5h10"/>'
}

    // The tile of a plugin, as the Plugins page of the Kybernos web app draws it: a diagonal gradient (one pair of colours per plugin),
    // two soft circles for depth, a light inner edge, and a small illustration on a 64 x 64 grid. [from, to, illustration].
    // A module the web page has no illustration for yet (see `artwork`) keeps its glyph on the same tile, coloured by its family.
    const ART = {
      "kybernos-plugin": ["#3a3f4e", "#0f1117", "<g><polygon points=\"32,33 54,44 32,55 10,44\" fill=\"rgba(255,255,255,0.38)\"/><polygon points=\"32,24 54,35 32,46 10,35\" fill=\"rgba(255,255,255,0.72)\"/><polygon points=\"32,15 54,26 32,37 10,26\" fill=\"#ffffff\"/><circle cx=\"32\" cy=\"26\" r=\"3\" fill=\"rgba(0,0,0,0.25)\"/></g>"],
      "kybernos-hub": ["#475569", "#0f172a", "<g><rect x=\"8\" y=\"14\" width=\"48\" height=\"36\" rx=\"9\" fill=\"none\" stroke=\"rgba(255,255,255,0.38)\" stroke-width=\"3\"/><polyline points=\"12,35 22,35 27,22 34,47 39,30 43,35 52,35\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"49\" cy=\"21\" r=\"3\" fill=\"#ffffff\"/></g>"],
      "kybernos-theme": ["#f472b6", "#9333ea", "<g><path d=\"M32 9 C17 9 8 19 8 32 C8 45 18 55 31 55 C36 55 38 52 38 49 C38 46 40 44 43 44 L48 44 C53 44 56 41 56 36 C56 20 46 9 32 9 Z\" fill=\"#ffffff\"/><circle cx=\"21\" cy=\"28\" r=\"4.2\" fill=\"#f472b6\"/><circle cx=\"32\" cy=\"20\" r=\"4.2\" fill=\"#fbbf24\"/><circle cx=\"44\" cy=\"25\" r=\"4.2\" fill=\"#38bdf8\"/><circle cx=\"22\" cy=\"41\" r=\"4.2\" fill=\"#4ade80\"/></g>"],
      "kybernos-sessions": ["#38bdf8", "#1d4ed8", "<g><rect x=\"7\" y=\"13\" width=\"34\" height=\"12\" rx=\"4\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"7\" y=\"29\" width=\"34\" height=\"12\" rx=\"4\" fill=\"rgba(255,255,255,0.72)\"/><circle cx=\"43\" cy=\"39\" r=\"16\" fill=\"#ffffff\"/><polyline points=\"43,29 43,39 50,43\" fill=\"none\" stroke=\"#1d4ed8\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-skills": ["#fbbf24", "#ea580c", "<g><rect x=\"8\" y=\"11\" width=\"32\" height=\"42\" rx=\"6\" fill=\"#ffffff\"/><rect x=\"14\" y=\"19\" width=\"16\" height=\"3.5\" rx=\"1.75\" fill=\"#ea580c\" opacity=\"0.4\"/><rect x=\"14\" y=\"26\" width=\"20\" height=\"3.5\" rx=\"1.75\" fill=\"#ea580c\" opacity=\"0.25\"/><rect x=\"14\" y=\"33\" width=\"14\" height=\"3.5\" rx=\"1.75\" fill=\"#ea580c\" opacity=\"0.25\"/><path d=\"M46 13 L49.3 20.7 L57 24 L49.3 27.3 L46 35 L42.7 27.3 L35 24 L42.7 20.7 Z\" fill=\"#ffffff\" stroke=\"#ea580c\" stroke-width=\"1.5\" stroke-linejoin=\"round\"/><path d=\"M51 40 L52.8 44.2 L57 46 L52.8 47.8 L51 52 L49.2 47.8 L45 46 L49.2 44.2 Z\" fill=\"rgba(255,255,255,0.72)\"/></g>"],
      "kybernos-models": ["#a78bfa", "#6d28d9", "<g><g stroke=\"rgba(255,255,255,0.38)\" stroke-width=\"2\"><line x1=\"13\" y1=\"20\" x2=\"32\" y2=\"25\"/><line x1=\"13\" y1=\"20\" x2=\"32\" y2=\"41\"/><line x1=\"13\" y1=\"32\" x2=\"32\" y2=\"25\"/><line x1=\"13\" y1=\"32\" x2=\"32\" y2=\"41\"/><line x1=\"13\" y1=\"44\" x2=\"32\" y2=\"25\"/><line x1=\"13\" y1=\"44\" x2=\"32\" y2=\"41\"/><line x1=\"32\" y1=\"25\" x2=\"51\" y2=\"20\"/><line x1=\"32\" y1=\"25\" x2=\"51\" y2=\"32\"/><line x1=\"32\" y1=\"41\" x2=\"51\" y2=\"32\"/><line x1=\"32\" y1=\"41\" x2=\"51\" y2=\"44\"/></g><circle cx=\"13\" cy=\"20\" r=\"5\" fill=\"#ffffff\"/><circle cx=\"13\" cy=\"32\" r=\"5\" fill=\"#ffffff\"/><circle cx=\"13\" cy=\"44\" r=\"5\" fill=\"#ffffff\"/><circle cx=\"32\" cy=\"25\" r=\"5.5\" fill=\"rgba(255,255,255,0.72)\"/><circle cx=\"32\" cy=\"41\" r=\"5.5\" fill=\"rgba(255,255,255,0.72)\"/><circle cx=\"51\" cy=\"20\" r=\"5\" fill=\"#ffffff\"/><circle cx=\"51\" cy=\"32\" r=\"5\" fill=\"#ffffff\"/><circle cx=\"51\" cy=\"44\" r=\"5\" fill=\"#ffffff\"/></g>"],
      "kybernos-modeles-locaux": ["#34d399", "#047857", "<g><rect x=\"11\" y=\"12\" width=\"42\" height=\"30\" rx=\"4\" fill=\"#ffffff\"/><rect x=\"14.5\" y=\"15.5\" width=\"35\" height=\"23\" rx=\"2\" fill=\"#047857\"/><rect x=\"26\" y=\"21\" width=\"12\" height=\"12\" rx=\"2\" fill=\"#ffffff\"/><g stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><line x1=\"29\" y1=\"18\" x2=\"29\" y2=\"21\"/><line x1=\"35\" y1=\"18\" x2=\"35\" y2=\"21\"/><line x1=\"29\" y1=\"33\" x2=\"29\" y2=\"36\"/><line x1=\"35\" y1=\"33\" x2=\"35\" y2=\"36\"/><line x1=\"22\" y1=\"25\" x2=\"26\" y2=\"25\"/><line x1=\"22\" y1=\"29\" x2=\"26\" y2=\"29\"/><line x1=\"38\" y1=\"25\" x2=\"42\" y2=\"25\"/><line x1=\"38\" y1=\"29\" x2=\"42\" y2=\"29\"/></g><path d=\"M5 47 H59 L55 53 H9 Z\" fill=\"rgba(255,255,255,0.72)\"/></g>"],
      "kybernos-cloud": ["#60a5fa", "#2563eb", "<g><path d=\"M19 47 C11 47 7 42 7 37 C7 31 12 28 17 29 C18 21 25 15 33 15 C41 15 47 21 47 28 C54 28 58 33 58 38 C58 43 54 47 48 47 Z\" fill=\"#ffffff\"/><path d=\"M25 42 V30 M20 35 L25 30 L30 35\" fill=\"none\" stroke=\"#2563eb\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M40 30 V42 M35 37 L40 42 L45 37\" fill=\"none\" stroke=\"#2563eb\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-auto": ["#fb923c", "#c2410c", "<g><circle cx=\"11\" cy=\"32\" r=\"5\" fill=\"#ffffff\"/><line x1=\"16\" y1=\"32\" x2=\"22\" y2=\"32\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"30,21 41,32 30,43 19,32\" fill=\"#ffffff\"/><g fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polyline points=\"38,25 44,16 48,16\"/><line x1=\"41\" y1=\"32\" x2=\"48\" y2=\"32\"/><polyline points=\"38,39 44,48 48,48\"/></g><circle cx=\"53\" cy=\"16\" r=\"4.5\" fill=\"#ffffff\"/><circle cx=\"53\" cy=\"32\" r=\"4.5\" fill=\"rgba(255,255,255,0.72)\"/><circle cx=\"53\" cy=\"48\" r=\"4.5\" fill=\"rgba(255,255,255,0.38)\"/></g>"],
      "kybernos-workers": ["#94a3b8", "#334155", "<g><rect x=\"17\" y=\"9\" width=\"40\" height=\"30\" rx=\"5\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"7\" y=\"19\" width=\"46\" height=\"35\" rx=\"5\" fill=\"#ffffff\"/><rect x=\"7\" y=\"19\" width=\"46\" height=\"9\" rx=\"5\" fill=\"#334155\" opacity=\"0.18\"/><circle cx=\"13\" cy=\"23.5\" r=\"1.7\" fill=\"#334155\"/><circle cx=\"18.5\" cy=\"23.5\" r=\"1.7\" fill=\"#334155\"/><circle cx=\"24\" cy=\"23.5\" r=\"1.7\" fill=\"#334155\"/><polyline points=\"14,36 21,41 14,46\" fill=\"none\" stroke=\"#334155\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><line x1=\"26\" y1=\"46\" x2=\"38\" y2=\"46\" stroke=\"#334155\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-slides": ["#fb7185", "#be123c", "<g><rect x=\"7\" y=\"9\" width=\"50\" height=\"35\" rx=\"4\" fill=\"#ffffff\"/><rect x=\"13\" y=\"15\" width=\"20\" height=\"4\" rx=\"2\" fill=\"#be123c\" opacity=\"0.4\"/><rect x=\"13\" y=\"33\" width=\"6\" height=\"6\" fill=\"#be123c\" opacity=\"0.35\"/><rect x=\"22\" y=\"28\" width=\"6\" height=\"11\" fill=\"#be123c\" opacity=\"0.55\"/><rect x=\"31\" y=\"23\" width=\"6\" height=\"16\" fill=\"#be123c\" opacity=\"0.8\"/><circle cx=\"47\" cy=\"30\" r=\"6\" fill=\"#be123c\" opacity=\"0.25\"/><path d=\"M32 44 V50 M22 57 L32 50 L42 57\" fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-modeleur": ["#818cf8", "#4338ca", "<g><polygon points=\"32,9 53,21 32,33 11,21\" fill=\"#ffffff\"/><polygon points=\"11,21 32,33 32,55 11,43\" fill=\"rgba(255,255,255,0.72)\"/><polygon points=\"32,33 53,21 53,43 32,55\" fill=\"rgba(255,255,255,0.38)\"/><circle cx=\"32\" cy=\"33\" r=\"2.6\" fill=\"rgba(0,0,0,0.25)\"/></g>"],
      "kybernos-miniapps": ["#22d3ee", "#0e7490", "<g><rect x=\"8\" y=\"9\" width=\"48\" height=\"46\" rx=\"7\" fill=\"#ffffff\"/><rect x=\"8\" y=\"9\" width=\"48\" height=\"10\" rx=\"7\" fill=\"#0e7490\" opacity=\"0.18\"/><circle cx=\"14.5\" cy=\"14\" r=\"1.8\" fill=\"#0e7490\"/><circle cx=\"20\" cy=\"14\" r=\"1.8\" fill=\"#0e7490\"/><circle cx=\"25.5\" cy=\"14\" r=\"1.8\" fill=\"#0e7490\"/><rect x=\"14\" y=\"25\" width=\"16\" height=\"12\" rx=\"3\" fill=\"#0e7490\" opacity=\"0.85\"/><rect x=\"34\" y=\"25\" width=\"16\" height=\"12\" rx=\"3\" fill=\"#0e7490\" opacity=\"0.45\"/><rect x=\"14\" y=\"41\" width=\"16\" height=\"9\" rx=\"3\" fill=\"#0e7490\" opacity=\"0.45\"/><rect x=\"34\" y=\"41\" width=\"16\" height=\"9\" rx=\"3\" fill=\"#0e7490\" opacity=\"0.85\"/></g>"],
      "dsh-mermaid": ["#f472b6", "#be185d", "<g><g fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M32 20 V24 H16 V28\"/><path d=\"M32 20 V24 H48 V28\"/><path d=\"M16 39 V43 H32 V47\"/><path d=\"M48 39 V43 H32\"/></g><rect x=\"22\" y=\"9\" width=\"20\" height=\"11\" rx=\"4\" fill=\"#ffffff\"/><rect x=\"6\" y=\"28\" width=\"20\" height=\"11\" rx=\"4\" fill=\"#ffffff\"/><rect x=\"38\" y=\"28\" width=\"20\" height=\"11\" rx=\"4\" fill=\"rgba(255,255,255,0.72)\"/><rect x=\"22\" y=\"47\" width=\"20\" height=\"11\" rx=\"4\" fill=\"#ffffff\"/></g>"],
      "dsh-db-viewer": ["#4ade80", "#15803d", "<g><path d=\"M14 16 V46 C14 51 22 54 32 54 C42 54 50 51 50 46 V16 Z\" fill=\"rgba(255,255,255,0.72)\"/><path d=\"M14 16 C14 21 22 24 32 24 C42 24 50 21 50 16 C50 11 42 8 32 8 C22 8 14 11 14 16 Z\" fill=\"#ffffff\"/><path d=\"M14 28 C14 33 22 36 32 36 C42 36 50 33 50 28\" fill=\"none\" stroke=\"#15803d\" stroke-width=\"2.2\" opacity=\"0.5\"/><path d=\"M14 40 C14 45 22 48 32 48 C42 48 50 45 50 40\" fill=\"none\" stroke=\"#15803d\" stroke-width=\"2.2\" opacity=\"0.5\"/></g>"],
      "dsh-media-player": ["#c084fc", "#7e22ce", "<g><rect x=\"7\" y=\"9\" width=\"50\" height=\"32\" rx=\"5\" fill=\"#ffffff\"/><polygon points=\"27,16 27,34 43,25\" fill=\"#7e22ce\"/><rect x=\"8\" y=\"47\" width=\"3\" height=\"6\" rx=\"1.5\" fill=\"#ffffff\"/><rect x=\"13\" y=\"44.5\" width=\"3\" height=\"11\" rx=\"1.5\" fill=\"#ffffff\"/><rect x=\"18\" y=\"42\" width=\"3\" height=\"16\" rx=\"1.5\" fill=\"#ffffff\"/><rect x=\"23\" y=\"45.5\" width=\"3\" height=\"9\" rx=\"1.5\" fill=\"#ffffff\"/><rect x=\"28\" y=\"43.5\" width=\"3\" height=\"13\" rx=\"1.5\" fill=\"#ffffff\"/><rect x=\"33\" y=\"41\" width=\"3\" height=\"18\" rx=\"1.5\" fill=\"#ffffff\"/><rect x=\"38\" y=\"45\" width=\"3\" height=\"10\" rx=\"1.5\" fill=\"rgba(255,255,255,0.72)\"/><rect x=\"43\" y=\"43\" width=\"3\" height=\"14\" rx=\"1.5\" fill=\"rgba(255,255,255,0.72)\"/><rect x=\"48\" y=\"46.5\" width=\"3\" height=\"7\" rx=\"1.5\" fill=\"rgba(255,255,255,0.72)\"/><rect x=\"53\" y=\"44\" width=\"3\" height=\"12\" rx=\"1.5\" fill=\"rgba(255,255,255,0.72)\"/></g>"],
      "kybernos-composio": ["#818cf8", "#4f46e5", "<g><rect x=\"13\" y=\"26\" width=\"26\" height=\"17\" rx=\"5\" fill=\"#ffffff\"/><rect x=\"19\" y=\"13\" width=\"5\" height=\"14\" rx=\"2.5\" fill=\"rgba(255,255,255,0.72)\"/><rect x=\"29\" y=\"13\" width=\"5\" height=\"14\" rx=\"2.5\" fill=\"rgba(255,255,255,0.72)\"/><path d=\"M26 43 V48 C26 54 32 54 38 54 H44\" fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"46\" y=\"9\" width=\"10\" height=\"10\" rx=\"3\" fill=\"#ffffff\"/><rect x=\"46\" y=\"22\" width=\"10\" height=\"10\" rx=\"3\" fill=\"rgba(255,255,255,0.72)\"/><rect x=\"46\" y=\"35\" width=\"10\" height=\"10\" rx=\"3\" fill=\"rgba(255,255,255,0.38)\"/></g>"],
      "kybernos-flow": ["#a3e635", "#4d7c0f", "<g><rect x=\"7\" y=\"12\" width=\"36\" height=\"10\" rx=\"4\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"11\" y=\"27\" width=\"36\" height=\"10\" rx=\"4\" fill=\"#ffffff\"/><rect x=\"7\" y=\"42\" width=\"36\" height=\"10\" rx=\"4\" fill=\"rgba(255,255,255,0.38)\"/><circle cx=\"17\" cy=\"32\" r=\"1.5\" fill=\"#4d7c0f\"/><circle cx=\"22\" cy=\"32\" r=\"1.5\" fill=\"#4d7c0f\"/><circle cx=\"27\" cy=\"32\" r=\"1.5\" fill=\"#4d7c0f\"/><path d=\"M54 24 V12 M50 16 L54 12 L58 16\" fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M54 40 V52 M50 48 L54 52 L58 48\" fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-refs": ["#fbbf24", "#b45309", "<g><rect x=\"7\" y=\"13\" width=\"50\" height=\"4\" rx=\"2\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"7\" y=\"22\" width=\"28\" height=\"4\" rx=\"2\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"38\" y=\"19\" width=\"19\" height=\"10\" rx=\"5\" fill=\"#ffffff\"/><circle cx=\"44\" cy=\"24\" r=\"2.4\" fill=\"#b45309\"/><rect x=\"48.5\" y=\"22.5\" width=\"6\" height=\"3\" rx=\"1.5\" fill=\"#b45309\" opacity=\"0.5\"/><rect x=\"7\" y=\"36\" width=\"44\" height=\"4\" rx=\"2\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"7\" y=\"45\" width=\"20\" height=\"4\" rx=\"2\" fill=\"rgba(255,255,255,0.38)\"/><rect x=\"30\" y=\"42\" width=\"19\" height=\"10\" rx=\"5\" fill=\"rgba(255,255,255,0.72)\"/><circle cx=\"36\" cy=\"47\" r=\"2.4\" fill=\"#b45309\"/></g>"],
      "kybernos-slash": ["#e879f9", "#a21caf", "<g><rect x=\"7\" y=\"9\" width=\"50\" height=\"36\" rx=\"10\" fill=\"#ffffff\"/><polygon points=\"15,44 12,56 28,45\" fill=\"#ffffff\"/><line x1=\"37\" y1=\"16\" x2=\"27\" y2=\"38\" stroke=\"#a21caf\" stroke-width=\"5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><line x1=\"15\" y1=\"28\" x2=\"21\" y2=\"28\" stroke=\"#a21caf\" stroke-width=\"3\" opacity=\"0.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><line x1=\"43\" y1=\"28\" x2=\"49\" y2=\"28\" stroke=\"#a21caf\" stroke-width=\"3\" opacity=\"0.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-language": ["#2dd4bf", "#0369a1", "<g><rect x=\"6\" y=\"9\" width=\"32\" height=\"26\" rx=\"7\" fill=\"#ffffff\"/><polygon points=\"12,34 11,43 20,35\" fill=\"#ffffff\"/><path d=\"M15 28 L22 15 L29 28 M17.5 24 H26.5\" fill=\"none\" stroke=\"#0369a1\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"26\" y=\"29\" width=\"32\" height=\"26\" rx=\"7\" fill=\"rgba(255,255,255,0.72)\"/><polygon points=\"52,54 53,62 45,55\" fill=\"rgba(255,255,255,0.72)\"/><path d=\"M34 38 H50 M42 35 V38 M37 49 L47 41 M37 41 L48 49\" fill=\"none\" stroke=\"#0369a1\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-maintenance": ["#94a3b8", "#475569", "<g><g transform=\"rotate(45 30 32)\"><rect x=\"26\" y=\"26\" width=\"8\" height=\"30\" rx=\"4\" fill=\"#ffffff\"/><circle cx=\"30\" cy=\"20\" r=\"11\" fill=\"#ffffff\"/><rect x=\"26\" y=\"6\" width=\"8\" height=\"13\" fill=\"#475569\"/></g><circle cx=\"49\" cy=\"49\" r=\"9\" fill=\"#4ade80\" stroke=\"#ffffff\" stroke-width=\"2.5\"/><polyline points=\"44.5,49 48,52.5 54,45.5\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>"],
      "kybernos-relance": ["#fb7185", "#9f1239", "<g><path d=\"M50 32 A18 18 0 1 1 44.7 19.3\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"5.5\" stroke-linecap=\"round\"/><polygon points=\"49,14 41,21 52,25\" fill=\"#ffffff\"/><line x1=\"32\" y1=\"24\" x2=\"32\" y2=\"33\" stroke=\"#ffffff\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M25.5 29.5 A8 8 0 1 0 38.5 29.5\" fill=\"none\" stroke=\"rgba(255,255,255,0.72)\" stroke-width=\"3.5\" stroke-linecap=\"round\"/></g>"]
    }
    const TUILE = '<circle cx="58" cy="4" r="30" fill="#fff" opacity=".1"/><circle cx="4" cy="62" r="22" fill="#000" opacity=".08"/><rect x=".75" y=".75" width="62.5" height="62.5" rx="14.6" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.5"/>'
    // Where a module's own Settings page is: the id of the section it registers (`settings.section`), the same in every language. Kaby MCP and the phone
    // link live inside Kybernos Connect (kybernos-kyber): their own menu lines are hidden there.
    const REGLAGES = {
      'browser-use': 'kybernos-vault', 'kybernos-models': 'kybernos-models', 'kybernos-auto': 'kybernos-auto-page',
      'kybernos-modeles-locaux': 'kybernos-models', 'kybernos-memory': 'kybernos-memory', 'kybernos-theme': 'kybernos-theme', 'kybernos-language': 'kybernos-language',
      'kybernos-slash': 'kybernos-slash', 'kybernos-atlas': 'kybernos-atlas', 'kybernos-workers': 'kybernos-workers', 'kybernos-maintenance': 'kybernos-maintenance',
      'kybernos-call': 'kybernos-call',
      'kybernos-websearch': 'kybernos-websearch-page', 'kybernos-free-llms': 'kybernos-models', 'kybernos-door': 'kybernos-kyber',
      'kybernos-usage': 'kybernos-usage', 'kybernos-mobile': 'kybernos-kyber', 'kybernos-pulse': 'kybernos-pulse',
      // 2026-12-08 (batch 5): every module that registers a Settings page of its own gets the link on its page here.
      'kybernos-skills': 'kybernos-skills', 'kybernos-cloud': 'kybernos-my-account', 'kybernos-composio': 'kybernos-composio', 'kybernos-kyber': 'kybernos-kyber',
      'kybernos-log': 'kybernos-log', 'kybernos-servers': 'kybernos-servers', 'kybernos-vault': 'kybernos-vault', 'kybernos-remote-computers': 'kybernos-remote-computers', 'kybernos-phone-usb': 'kybernos-phone-usb', 'kybernos-pii': 'kybernos-pii',
      'kybernos-kaby-customisation': 'kybernos-kaby-customisation'
    }
    // A module whose screen is a tab of another page: the tab that page opens on (it reads the wish from sessionStorage when it mounts,
    // or from the window event when it is already up). Free LLMs is the « Free models » tab of AI Providers and Models since 2026-12-07.
    // The Ollama screen is the « Local » filter of its Providers tab since 2026-12-08.
    const ONGLETS = { 'kybernos-free-llms': ['kybernos.models.tab', 'kybernos-models:tab', 'free'], 'kybernos-modeles-locaux': ['kybernos.models.tab', 'kybernos-models:tab', 'local'] }

    const ICONES = {
      box: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16ZM3.3 7l8.7 5 8.7-5M12 22V12',
      plug: 'M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z',
      check: 'M20 6 9 17l-5-5',
      alert: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3ZM12 9v4M12 17h.01',
      refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
      search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM21 21l-4.3-4.3',
      grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM14 14h7v7h-7ZM3 14h7v7H3Z',
      list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
      grip: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01',
      up: 'm18 15-6-6-6 6',
      down: 'm6 9 6 6 6-6',
      reset: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
      back: 'm15 18-6-6 6-6'
    }

    // ── The Plugins segment: the list, a plugin's page, and the dialogs of « Add a plugin » ──────────────────────────────
    // `outils` comes from the panel: { ic, artwork, lireJson, rechargerLe, relance } and the manager getter `gestionnaire`. Every call into DSH goes through
    // the manager (install, remove, switch): this code reads the registry and asks, it changes nothing itself except the person's acceptance.
    const construirePlugins = (React, outils) => {
      const h = React.createElement
      const { ic, artwork, lireJson, ReactDOM } = outils
      const T = (pr) => kt(pr[0], pr[1])
      const codeLangue = () => (lang() === 'fr' ? 'fr' : (String(rawLang()).split(/[-_]/)[0] || 'en'))
      const tuile = (p, taille) => artwork({ id: p.id, glyphe: 'puzzle' }, { couleur: '#7a5bd6' }, taille)
      const auteurDe = (p) => (p.author && p.author.name ? p.author.name : (p.author && p.author.id ? p.author.id : ''))
      const prix = (p) => (p.pricing === 'free' ? kt('Gratuit', 'Free') : kt('Payant, chez son auteur', 'Paid, by its author'))
      const sansEvent = (e) => e.target.closest('button,a,input,select,textarea,[role="switch"]') !== null

      const interrupteur = (p, e, occupe, basculer) => h('button', {
        type: 'button', className: 'kbsu-sw' + (e.actif ? ' on' : ''), role: 'switch', 'aria-checked': e.actif ? 'true' : 'false', 'data-kb': 'plugin-switch',
        'aria-label': (e.actif ? kt('Désactiver ', 'Turn off ') : kt('Activer ', 'Turn on ')) + p.name,
        title: e.interrupteur ? '' : kt('Kybernos n’a pas d’interrupteur pour ce plugin.', 'Kybernos has no switch for this plugin.'),
        disabled: !e.interrupteur || occupe, onClick: (ev) => { ev.stopPropagation(); basculer(p) }
      }, h('i'))

      // ── One plugin, as a card ─────────────────────────────────────────────────────────────────────────────────────
      const Carte = ({ p, bundle, occupe, ouvrir, ouvrirDlg, basculer }) => {
        const e = etatPlugin(p, bundle)
        return h('article', {
          className: 'kbsu-card kbsu-pcard' + (p.enabled ? '' : ' dim'), 'data-kb': 'plugin-card', 'data-id': p.id, 'data-etat': p.status, tabIndex: 0,
          'aria-label': p.name + ', ' + kt('ouvrir sa page', 'open its page'),
          onClick: (ev) => { if (!sansEvent(ev)) ouvrir(p.id) },
          onKeyDown: (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === ev.currentTarget) { ev.preventDefault(); ouvrir(p.id) } }
        },
        h('div', { className: 'kbsu-top' }, tuile(p, 'card'), h('div', { className: 'kbsu-name' }, h('b', null, p.name), h('small', { title: p.id }, kt('par ', 'by ') + auteurDe(p) + (p.version ? ' · v' + p.version : '')))),
        h('p', { className: 'kbsu-promise' }, p.description || p.reason || ''),
        h('div', { className: 'kbsu-badges' }, h('span', { className: 'kbsu-chip fam', 'data-kb': 'plugin-level' }, T(niveauPlugin(p))), h('span', { className: 'kbsu-chip fam' }, T(genrePlugin(p))), h('span', { className: 'kbsu-b' }, prix(p))),
        h('div', { className: 'kbsu-foot' }, h('span', { className: 'kbsu-st ' + (e.ton === 'ok' ? 'ok' : e.ton === 'off' ? '' : 'warn'), 'data-kb': 'plugin-state' }, e.ton === 'ok' ? ic('check') : (e.attention ? ic('alert') : null), T(e.libelle)),
          h('span', { className: 'kbsu-right' }, p.status === 'needs-consent' ? h('button', { type: 'button', className: 'kbsu-btn sm accent', 'data-kb': 'plugin-card-read', onClick: (ev) => { ev.stopPropagation(); ouvrirDlg({ type: 'lecture', id: p.id }) } }, kt('Lire et accepter', 'Read and accept')) : null, interrupteur(p, e, occupe, basculer))))
      }

      // ── The list ───────────────────────────────────────────────────────────────────────────────────────────────────
      const Liste = ({ registre, brouillons, installes, requete, vue, mgr, ouvrir, ouvrirDlg, rechargerLe, relance }) => {
        const [genre, setGenre] = React.useState('')
        const [attention, setAttention] = React.useState(false)
        const [occupes, setOccupes] = React.useState({})
        const [note, setNote] = React.useState('')
        const plugins = registre.plugins
        const n = compterPlugins(plugins, installes)
        const genres = genresPlugins(plugins)
        const visibles = filtrerPlugins({ plugins, requete, genre, attention, installes })
        const nouveaux = brouillons.filter((d) => d.installed !== true)
        const basculer = async (p) => {
          if (mgr === null) return
          setNote(''); setOccupes((o) => ({ ...o, [p.id]: true }))
          let r = null
          try { r = await mgr.setBundleEnabled(p.package, p.enabled !== true) } catch (e) { r = null }
          const issue = issueGestionnaire(r)
          if (!issue.ok) setNote(T(issue.raison))
          else if (issue.restart) relance(p.id)
          setOccupes((o) => { const c = { ...o }; delete c[p.id]; return c })
          rechargerLe()
        }
        const puce = (cle, libelle, actif, clic, extra) => h('button', { key: cle || 'tous', type: 'button', className: 'kbsu-fb', 'data-kb': 'plugins-chip-' + (cle || 'all'), 'aria-pressed': actif ? 'true' : 'false', onClick: clic }, extra || null, libelle)
        const puces = plugins.length === 0 ? null : h('div', { className: 'kbsu-fams', role: 'group', 'aria-label': kt('Type', 'Kind') },
          puce('', kt('Tous les types', 'All kinds'), genre === '' && !attention, () => { setGenre(''); setAttention(false) }),
          genres.length > 1 ? genres.map((g) => puce(g.cle, T(g.libelle), genre === g.cle && !attention, () => { setGenre(g.cle); setAttention(false) })) : null,
          n.attention > 0 ? puce('attention', kt('À surveiller ', 'Needs attention ') + n.attention, attention, () => { setAttention(true); setGenre('') }, h('i', { style: { '--c': 'var(--dsw-alias-state-warn-primary)' } })) : null)
        const brouillonsBloc = nouveaux.length === 0 ? null : h('section', { className: 'kbsu-drafts', 'data-kb': 'plugins-drafts' },
          h('b', null, nouveaux.length === 1 ? kt('1 brouillon fait avec l’IA', '1 draft made with AI') : nouveaux.length + kt(' brouillons faits avec l’IA', ' drafts made with AI')),
          nouveaux.map((d) => h('div', { key: d.name, className: 'kbsu-draft', 'data-kb': 'plugins-draft', 'data-name': d.name },
            h('span', { className: 'kbsu-dname' }, h('b', null, d.title), h('small', null, d.ok ? kt('Prêt à installer', 'Ready to install') + (d.version ? ' · v' + d.version : '') : kt('À corriger avant de l’installer', 'Needs a fix before it can be installed'))),
            h('button', { type: 'button', className: 'kbsu-btn sm' + (d.ok ? ' accent' : ' ghost'), 'data-kb': 'plugins-draft-open', onClick: () => ouvrirDlg({ type: 'brouillon', d }) }, d.ok ? kt('Installer', 'Install') : kt('Voir', 'See')))))
        const problemes = !attention ? null : h('div', { className: 'kbsu-pnotes', 'data-kb': 'plugins-problems' }, plugins.filter((p) => etatPlugin(p, installes.get(p.package)).attention).map((p) => h('div', { key: p.id, className: 'kbsu-banner', role: 'status' },
          h('strong', null, ic('alert'), p.name),
          h('span', null, p.status === 'needs-consent' ? kt('Il apporte des instructions pour tes agents : rien ne leur parvient avant que tu les aies lues et acceptées.', 'It brings instructions for your agents: nothing reaches them until you have read and accepted it.') : (p.reason || (p.errors && p.errors[0]) || '')),
          h('span', null, p.status === 'needs-consent' ? h('button', { type: 'button', className: 'kbsu-btn sm accent', 'data-kb': 'plugin-read', onClick: () => ouvrirDlg({ type: 'lecture', id: p.id }) }, kt('Lire et accepter', 'Read and accept')) : h('button', { type: 'button', className: 'kbsu-btn sm ghost', onClick: () => ouvrir(p.id) }, kt('Ouvrir sa page', 'Open its page'))))))
        if (plugins.length === 0 && nouveaux.length === 0) {
          return h('div', { className: 'kbsu-empty kbsu-pempty', 'data-kb': 'plugins-empty' },
            h('b', null, kt('Aucun plugin pour l’instant', 'No plugins yet')),
            h('p', null, kt('Un plugin ajoute un domaine de travail, des sources, des compétences ou des équipes d’agents IA. C’est un dossier de données simples : il ne peut pas exécuter de code sur ton ordinateur.', 'A plugin adds a field of work, sources, skills or AI agent teams. It is a folder of plain data: it cannot run code on your computer.')),
            h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-add-empty', onClick: () => ouvrirDlg({ type: 'ajout' }) }, ic('plug'), kt('Ajouter un plugin', 'Add a plugin')))
        }
        return h('div', { className: 'kbsu-plugins', 'data-kb': 'plugins', style: { display: 'flex', flexDirection: 'column', gap: 16 } },
          puces,
          note !== '' ? h('p', { className: 'kbsu-note', role: 'status' }, note) : null,
          visibles.length > 0
            ? h('div', { className: 'kbsu-grid' + (vue === 'list' ? ' one' : ''), 'data-kb': 'plugins-grid' }, visibles.map((p) => h(Carte, { key: p.id, p, bundle: installes.get(p.package), occupe: occupes[p.id] === true, ouvrir, ouvrirDlg, basculer })))
            : (plugins.length > 0 ? h('div', { className: 'kbsu-empty' }, kt('Aucun plugin ne correspond.', 'No plugin matches.')) : null),
          problemes, brouillonsBloc)
      }

      // ── A plugin's own page ────────────────────────────────────────────────────────────────────────────────────────
      const Fiche = ({ id, page, registre, installes, mgr, retour, ouvrirDlg, rechargerLe, relance }) => {
        const p = registre.plugins.find((x) => x.id === id)
        const [onglet, setOnglet] = React.useState('description')
        const [apercu, setApercu] = React.useState(null)
        const [note, setNote] = React.useState('')
        const [confirmer, setConfirmer] = React.useState(false)
        const [occupe, setOccupe] = React.useState(false)
        const statut = p === undefined ? '' : p.status
        React.useEffect(() => {
          if (p === undefined || statut === 'invalid') return undefined
          let fini = false
          lireJson('/kybernos-registry/preview?id=' + encodeURIComponent(id)).then((r) => { if (!fini && r !== null && r.ok === true) setApercu(r.preview) })
          return () => { fini = true }
        }, [id, statut])
        if (p === undefined) {
          return h('div', { className: 'kbsu-fiche', style: { display: 'flex', flexDirection: 'column', gap: 14 } },
            h('div', { className: 'kbsu-crumb' }, h('button', { type: 'button', className: 'kbsu-btn ghost sm', onClick: retour }, ic('back'), page || 'Kybernos Suite')),
            h('div', { className: 'kbsu-empty' }, kt('Ce plugin n’est plus installé.', 'This plugin is no longer installed.')))
        }
        const bundle = installes.get(p.package)
        const e = etatPlugin(p, bundle)
        const basculer = async () => {
          if (mgr === null) return
          setNote(''); setOccupe(true)
          let r = null
          try { r = await mgr.setBundleEnabled(p.package, p.enabled !== true) } catch (er) { r = null }
          const issue = issueGestionnaire(r)
          if (!issue.ok) setNote(T(issue.raison)); else if (issue.restart) relance(p.id)
          setOccupe(false); rechargerLe()
        }
        const retirer = async () => {
          setNote(''); setOccupe(true)
          let r = null
          try { r = await mgr.removeBundle(p.package) } catch (er) { r = null }
          const issue = issueGestionnaire(r)
          setOccupe(false); setConfirmer(false)
          if (!issue.ok) { setNote(T(issue.raison)); return }
          await rechargerLe(); retour()
        }
        const retirerOk = mgr !== null && typeof mgr.removeBundle === 'function' && bundle !== undefined
        const retirerAccord = async () => {
          setOccupe(true)
          const r = await post('/kybernos-registry/consent', { id: p.id, accepted: false })
          setOccupe(false)
          if (r.ok !== true) { setNote(kt('Impossible d’enregistrer ton choix. Recharge la page et réessaie.', 'Could not save your choice. Reload the page and try again.')); return }
          rechargerLe()
        }
        const onglets = [['description', kt('Description', 'Description')], ['permissions', kt('Permissions', 'Permissions')], ['compat', kt('Compatibilité', 'Compatibility')]]
        const ligne = (cle, gauche, droite) => h('div', { key: cle, className: 'kbsu-li' }, h('span', null, gauche), h('span', { className: 'kbsu-m' }, droite))
        const ajoute = ajoutePlugin(p, apercu)
        const colonne = { display: 'flex', flexDirection: 'column', gap: 14 }
        let corps
        if (onglet === 'permissions') {
          corps = h('div', { 'data-kb': 'plugin-permissions', style: colonne }, h('h5', null, kt('Ce qu’il peut faire', 'What it can do')),
            permissionsPlugin(p, registre.points).map((r) => ligne(r.cle, T(r.libelle), r.hotes ? r.valeur.map((x) => h('code', { key: x }, x)) : T(r.valeur))),
            h('p', { className: 'kbsu-st' }, kt('Kybernos lit cette liste avant de charger quoi que ce soit : un plugin ne peut atteindre que ce qu’elle nomme.', 'Kybernos reads this list before it loads anything: a plugin can only reach what it names.')))
        } else if (onglet === 'compat') {
          const rq = p.requires || {}
          corps = h('div', { 'data-kb': 'plugin-compat', style: colonne }, h('h5', null, kt('Fonctionne avec', 'Works with')),
            rq.kybernos ? ligne('k', 'Kybernos', rq.kybernos) : null,
            rq.dsh ? ligne('d', 'Kybernos', rq.dsh.min + ' – ' + rq.dsh.max) : null,
            Object.keys(rq.plugins || {}).map((k) => ligne(k, k, rq.plugins[k])),
            p.reason && (p.status === 'needs-kybernos' || p.status === 'needs-dsh' || p.status === 'missing-dependency' || p.status === 'incompatible-point') ? h('div', { className: 'kbsu-banner', role: 'status' }, h('span', null, p.reason)) : null,
            h('h5', null, kt('Étend', 'Extends')), ajoute.length === 0 ? h('p', { className: 'kbsu-st' }, kt('Rien.', 'Nothing.')) : ajoute.map((a) => ligne(a.point, T(a.libelle), a.point)))
        } else {
          corps = h('div', { 'data-kb': 'plugin-description', style: colonne },
            h('p', null, p.description || p.reason || ''),
            p.status === 'needs-consent' ? h('div', { className: 'kbsu-banner', role: 'status', 'data-kb': 'plugin-consent' },
              h('strong', null, ic('alert'), kt('Il apporte des instructions que tes agents suivront.', 'It brings instructions your agents will follow.')),
              h('span', null, kt('Les compétences et les automatisations sont du texte. Kybernos l’a installé ; rien n’atteint tes agents avant que tu l’aies lu et accepté.', 'Skills and automations are text. Kybernos has installed it; nothing reaches your agents until you have read it and said OK.')),
              h('span', null, h('button', { type: 'button', className: 'kbsu-btn sm accent', 'data-kb': 'plugin-read', onClick: () => ouvrirDlg({ type: 'lecture', id: p.id }) }, kt('Lire et accepter', 'Read and accept'))))
              : null,
            p.status !== 'ok' && p.status !== 'disabled' && p.status !== 'needs-consent' && (p.reason || (p.errors && p.errors.length > 0)) ? h('div', { className: 'kbsu-banner', role: 'status', 'data-kb': 'plugin-problem' }, h('strong', null, ic('alert'), T(e.libelle)), h('span', null, p.reason || p.errors[0]), (p.errors || []).slice(1, 6).map((x, i) => h('span', { key: i }, x))) : null,
            ajoute.length > 0 ? h('div', null, h('h5', null, kt('Ce qu’il ajoute', 'What it adds')),
              ajoute.map((a) => ligne(a.point, T(a.libelle), p.status === 'ok' || apercu !== null ? String(a.n) : '')),
              ajoute.map((a) => a.refuses.length === 0 ? null : h('div', { key: 'r' + a.point, className: 'kbsu-banner', role: 'status', 'data-kb': 'plugin-rejected' },
                h('strong', null, ic('alert'), kt('Fichiers laissés de côté', 'Files left out')),
                a.refuses.map((r) => h('span', { key: r.file }, h('code', null, r.file), ' ', r.errors.slice(0, 2).join(' · ')))))) : null,
            p.status === 'ok' && p.consented ? h('p', { className: 'kbsu-st', 'data-kb': 'plugin-accepted' }, ic('check'), kt('Tu as accepté ce qu’il apporte. ', 'You accepted what it brings. '), h('button', { type: 'button', className: 'kbsu-btn ghost sm', disabled: occupe, onClick: retirerAccord }, kt('Retirer mon accord', 'Withdraw my OK'))) : null)
        }
        return h('div', { className: 'kbsu-fiche', 'data-kb': 'plugin-fiche', 'data-id': p.id, style: { display: 'flex', flexDirection: 'column', gap: 14 } },
          h('div', { className: 'kbsu-crumb' }, h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'plugin-retour', onClick: retour }, ic('back'), page || 'Kybernos Suite'), h('span', null, '/'), h('span', null, p.name)),
          h('section', { className: 'kbsu-hero' }, tuile(p, 'big'),
            h('div', { className: 'kbsu-htitle' }, h('h4', null, p.name), h('p', null, p.description || p.reason || ''),
              h('div', { className: 'kbsu-badges' }, h('span', { className: 'kbsu-chip fam' }, T(niveauPlugin(p))), h('span', { className: 'kbsu-chip fam' }, T(genrePlugin(p))), h('span', { className: 'kbsu-b' }, prix(p)),
                h('span', { className: 'kbsu-st ' + (e.ton === 'ok' ? 'ok' : e.ton === 'off' ? '' : 'warn') }, e.ton === 'ok' ? ic('check') : (e.attention ? ic('alert') : null), T(e.libelle)))),
            h('div', { className: 'kbsu-hact' }, interrupteur(p, e, occupe, basculer))),
          note !== '' ? h('p', { className: 'kbsu-note', role: 'status' }, note) : null,
          h('div', { className: 'kbsu-cols' },
            h('main', { className: 'kbsu-panel' }, h('div', { className: 'kbsu-tabs', role: 'tablist' }, onglets.map(([k, l]) => h('button', { key: k, type: 'button', role: 'tab', 'aria-selected': onglet === k ? 'true' : 'false', 'data-kb': 'plugin-tab-' + k, onClick: () => setOnglet(k) }, l))), h('div', { className: 'kbsu-body' }, corps)),
            h('aside', { className: 'kbsu-panel kbsu-side' }, h('b', null, kt('Détails', 'Details')),
              h('dl', { className: 'kbsu-dl' },
                h('dt', null, 'Version'), h('dd', null, p.version || '—'),
                h('dt', null, kt('Type', 'Kind')), h('dd', null, T(genrePlugin(p))),
                h('dt', null, kt('Auteur', 'Author')), h('dd', null, auteurDe(p) || '—'),
                h('dt', null, kt('Licence', 'Licence')), h('dd', null, p.license || '—'),
                h('dt', null, kt('Confiance', 'Trust')), h('dd', null, h('b', null, T(niveauPlugin(p)) + '. '), T(niveauAide(p))),
                h('dt', null, 'Id'), h('dd', null, h('code', null, p.id)),
                h('dt', null, 'Source'), h('dd', { title: p.spec || p.package }, p.level === 'local' ? kt('Un dossier de cet ordinateur', 'A folder on this computer') : h('code', null, p.spec || p.package))),
              retirerOk ? (confirmer
                ? h('div', { className: 'kbsu-confirm', 'data-kb': 'plugin-remove-confirm' }, h('span', { className: 'kbsu-st warn' }, kt('Kybernos retire ce plugin de ton profil. Tes fichiers ne sont pas touchés.', 'Kybernos removes this plugin from your profile. Your files are not touched.')),
                  h('div', { className: 'kbsu-right' }, h('button', { type: 'button', className: 'kbsu-btn sm accent', 'data-kb': 'plugin-remove-go', disabled: occupe, onClick: retirer }, kt('Retirer', 'Remove')), h('button', { type: 'button', className: 'kbsu-btn sm ghost', onClick: () => setConfirmer(false) }, kt('Annuler', 'Cancel'))))
                : h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'plugin-remove', onClick: () => setConfirmer(true) }, kt('Retirer le plugin', 'Remove plugin'))) : null)))
      }

      // ── Dialogs ────────────────────────────────────────────────────────────────────────────────────────────────────
      const Cadre = ({ titre, fermer, children, large }) => {
        const ref = React.useRef(null)
        React.useEffect(() => {
          const avant = document.activeElement
          try { if (ref.current !== null) ref.current.focus() } catch (e) { /* focus is a courtesy */ }
          // Settings closes on Escape with a listener of its own: this one runs first, in capture, and only while the dialog is open.
          const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); fermer() } }
          window.addEventListener('keydown', esc, true)
          return () => { window.removeEventListener('keydown', esc, true); try { if (avant && typeof avant.focus === 'function') avant.focus() } catch (e) { /* gone */ } }
        }, [])
        // Settings is a modal of its own (it may transform its content): the dialog goes to the end of the body, inside a `.kbsu` root so the page's styles reach it.
        const contenu = h('div', { className: 'kbsu kbsu-portal' }, h('div', { className: 'kbsu-ov', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) fermer() } },
          h('div', { className: 'kbsu-dlg' + (large ? ' large' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': titre, tabIndex: -1, ref, 'data-kb': 'plugins-dialog' }, h('h5', null, titre), children)))
        return ReactDOM !== null && ReactDOM !== undefined && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body ? ReactDOM.createPortal(contenu, document.body) : contenu
      }
      const Pied = (...boutons) => h('div', { className: 'kbsu-dft' }, boutons)

      // « Add a plugin »: the four ways in
      const DlgAjout = ({ ouvrirDlg, fermer }) => {
        const ligneAjout = (cle, icone, titre, texte, clic, bientot) => h('button', { key: cle, type: 'button', className: 'kbsu-addrow', 'data-kb': 'plugins-add-' + cle, disabled: bientot === true, onClick: clic },
          h('span', { className: 'kbsu-aico' }, ic(icone)), h('span', null, h('b', null, titre), h('small', null, texte)), bientot ? h('span', { className: 'kbsu-b' }, kt('Bientôt', 'Soon')) : null)
        return h(Cadre, { titre: kt('Ajouter un plugin', 'Add a plugin'), fermer },
          ligneAjout('catalogue', 'search', kt('Depuis le catalogue', 'From the catalogue'), kt('Parcourir les plugins listés et signés.', 'Browse plugins that are listed and signed.'), null, true),
          ligneAjout('spec', 'plug', kt('Depuis GitHub ou npm', 'From GitHub or npm'), kt('Une adresse ou un nom de paquet. L’appli l’installe, Kybernos le lit.', 'An address or a package name. The app installs it, Kybernos reads it.'), () => ouvrirDlg({ type: 'spec', mode: 'spec' })),
          ligneAjout('file', 'box', kt('Depuis un fichier ou un dossier', 'From a file or a folder'), kt('Une archive .tgz ou le chemin d’un dossier de cet ordinateur.', 'A .tgz archive or the path of a folder on this computer.'), () => ouvrirDlg({ type: 'spec', mode: 'file' })),
          ligneAjout('ia', 'refresh', kt('Créer avec l’IA', 'Create with AI'), kt('Une conversation avec la compétence plugin-creator. Elle écrit un brouillon ; tu l’installes ici.', 'A chat with the plugin-creator skill. It writes a draft; you install it here.'), () => ouvrirDlg({ type: 'ia' })),
          Pied(h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: fermer }, kt('Fermer', 'Close'))))
      }

      // GitHub / npm / a folder / a .tgz / a draft: ask DSH what it is, then let DSH install it
      const DlgInstall = ({ mode, depart, brouillon, mgr, fermer, rechargerLe, relance, ouvrirPlugin, ouvrirDlg }) => {
        const [saisie, setSaisie] = React.useState(depart || '')
        const [phase, setPhase] = React.useState('repos') // repos | verifie | pret | refus | installe | echec | fini
        const [info, setInfo] = React.useState(null)
        const [msg, setMsg] = React.useState(null)
        const requete = React.useRef(null)
        const verifier = async (texte) => {
          const s = specInstall(texte)
          if (!s.ok) { setPhase('refus'); setMsg(s.raison); return }
          if (mgr === null) { setPhase('refus'); setMsg(pair('Le gestionnaire de Kybernos n’est pas disponible sur cette version.', 'Kybernos’s manager is not available on this version.')); return }
          if (typeof mgr.inspect !== 'function') { setInfo({ spec: s.spec }); setPhase('pret'); return }
          setPhase('verifie'); setMsg(null)
          let r = null
          // DSH's page-side client checks the argument count: the options object is passed even when empty.
          try { r = await mgr.inspect(s.spec, {}) } catch (e) { r = null; console.warn('[kybernos-hub] DSH could not inspect a plugin spec:', e) }
          const v = r !== null && typeof r === 'object' && r.ok === true && r.value !== undefined ? r.value : r
          const refus = refusInspection(v)
          if (refus !== null) { setPhase('refus'); setMsg(refus); return }
          setInfo({ ...v, spec: s.spec }); setPhase('pret')
        }
        React.useEffect(() => { if (depart) verifier(depart) }, [])
        const installer = async () => {
          setPhase('installe'); setMsg(null)
          const id = 'kb-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
          requete.current = id
          let r = null
          try { r = await mgr.installBundle(info.spec, { requestId: id }) } catch (e) { r = null }
          const issue = issueGestionnaire(r)
          if (!issue.ok) { try { console.warn('[kybernos-hub] DSH did not install a plugin: ' + JSON.stringify(r).slice(0, 800)) } catch (e2) { /* nothing to log */ } setPhase('echec'); setMsg(issue.raison); return }
          const nom = r !== null && typeof r === 'object' ? ((r.value || r).bundle || null) : null
          await rechargerLe()
          setPhase('fini')
          if (issue.restart) relance(nom || info.spec)
          setInfo((i) => ({ ...i, nom }))
        }
        const annuler = async () => { try { if (requete.current !== null && typeof mgr.cancelInstall === 'function') await mgr.cancelInstall(requete.current) } catch (e) { /* too late or gone */ } }
        const importer = async (fichier) => {
          setMsg(null)
          if (!fichier) return
          if (!/\.(tgz|tar\.gz)$/i.test(fichier.name) || fichier.size > 8 * 1024 * 1024) { setPhase('refus'); setMsg(pair('Choisis une archive .tgz de 8 Mo au plus.', 'Choose a .tgz archive of 8 MB or less.')); return }
          setPhase('verifie')
          let res = null
          let rep = null
          try { res = await fetch('/kybernos-registry/import', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream', 'x-filename': fichier.name }, body: fichier }); rep = await res.json().catch(() => null) } catch (e) { rep = null }
          if (rep === null || rep.ok !== true || typeof rep.path !== 'string') {
            setPhase('refus')
            setMsg(res !== null && (res.status === 401 || res.status === 403) ? pair('Recharge la page : ta session n’est plus reconnue.', 'Reload the page: your session is no longer recognised.') : pair('Ce fichier n’a pas été accepté. Il doit être une archive .tgz de 8 Mo au plus.', 'This file was not accepted. It should be a .tgz archive of 8 MB or less.'))
            return
          }
          setSaisie(rep.path); await verifier(rep.path)
        }
        const titre = brouillon ? kt('Installer le brouillon « ', 'Install the draft “') + brouillon.title + kt(' » ?', '”?') : mode === 'file' ? kt('Ajouter depuis un fichier ou un dossier', 'Add from a file or a folder') : kt('Ajouter depuis GitHub ou npm', 'Add from GitHub or npm')
        const occupe = phase === 'verifie' || phase === 'installe'
        const champ = brouillon ? null : h('div', { className: 'kbsu-keyrow' },
          h('input', { type: 'text', value: saisie, 'data-kb': 'plugins-spec', autoComplete: 'off', spellCheck: false, 'aria-label': mode === 'file' ? kt('Chemin d’un dossier', 'Folder path') : kt('Paquet ou adresse', 'Package or address'),
            placeholder: mode === 'file' ? '/Users/…/mon-plugin' : 'github:owner/repo · kybernos-plugin-…', disabled: occupe || phase === 'fini',
            onChange: (ev) => { setSaisie(ev.target.value); if (phase !== 'repos') { setPhase('repos'); setInfo(null); setMsg(null) } },
            onKeyDown: (ev) => { if (ev.key === 'Enter' && !occupe) verifier(saisie) } }),
          h('button', { type: 'button', className: 'kbsu-btn sm', 'data-kb': 'plugins-spec-check', disabled: occupe || phase === 'fini', onClick: () => verifier(saisie) }, kt('Vérifier', 'Check')))
        const fichier = mode !== 'file' || brouillon ? null : h('div', { className: 'kbsu-drop' },
          h('p', null, kt('Dépose une archive .tgz (8 Mo au plus), ou ', 'Drop a .tgz archive (8 MB at most), or ')),
          h('label', { className: 'kbsu-btn sm ghost' }, kt('Choisir un fichier…', 'Choose a file…'), h('input', { type: 'file', accept: '.tgz,.tar.gz,application/gzip', 'data-kb': 'plugins-file', style: { display: 'none' }, disabled: occupe, onChange: (ev) => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; importer(f) } })))
        const carte = info === null ? null : h('div', { className: 'kbsu-banner soft', role: 'status', 'data-kb': 'plugins-inspected' },
          h('strong', null, info.name ? info.name + (info.version ? ' ' + info.version : '') : (brouillon ? brouillon.title : info.spec)),
          info.description ? h('span', null, info.description) : null,
          h('span', null, kt('Kybernos l’installera comme bundle', 'Kybernos will install it as a bundle') + (info.host ? kt(', depuis ', ', from ') + info.host : '') + '.'))
        return h(Cadre, { titre, fermer: occupe ? () => {} : fermer },
          brouillon ? h('p', { className: 'kbsu-st' }, kt('Fait avec l’IA dans le dossier de brouillons de cet ordinateur. Local : Kybernos ne le met jamais à jour.', 'Made with AI in this computer’s drafts folder. Local: Kybernos never updates it.'), ' ', brouillon.description) : h('p', { className: 'kbsu-st' }, mode === 'file' ? kt('Une archive faite avec npm pack, ou le chemin complet d’un dossier de cet ordinateur.', 'An archive made with npm pack, or the full path of a folder on this computer.') : kt('Un nom de paquet ou une adresse. Kybernos regarde ce que c’est avant d’installer quoi que ce soit.', 'A package name or an address. Kybernos checks what it is before anything is installed.')),
          fichier, champ,
          phase === 'verifie' ? h('p', { className: 'kbsu-st' }, ic('refresh', 'spin'), kt('Vérification…', 'Checking…')) : null,
          carte,
          msg !== null ? h('div', { className: 'kbsu-banner', role: 'alert', 'data-kb': 'plugins-install-error' }, h('span', null, T(msg))) : null,
          phase === 'pret' ? h('div', { className: 'kbsu-banner', role: 'status' }, h('strong', null, ic('alert'), kt('N’installe que ce en quoi tu as confiance.', 'Install only what you trust.')),
            h('span', null, kt('L’appli l’installe avec tes droits. Un plugin de données a un patch vide : elle ne charge aucun code, et Kybernos te dit ce qu’il apporte avant qu’il serve.', 'The app installs it with your permissions. A data plugin has an empty patch: it loads no code, and Kybernos tells you what it brings before it is used.'))) : null,
          phase === 'installe' ? h('p', { className: 'kbsu-st' }, ic('refresh', 'spin'), kt('Installation par Kybernos…', 'Kybernos is installing…')) : null,
          phase === 'fini' ? h('p', { className: 'kbsu-st ok', role: 'status', 'data-kb': 'plugins-installed' }, ic('check'), kt('Installé. Il apparaît dans Plugins ; s’il apporte des instructions, il attend ton accord.', 'Installed. It is listed in Plugins; if it brings instructions, it waits for your OK.')) : null,
          Pied(
            phase === 'installe' ? h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: annuler }, kt('Annuler l’installation', 'Cancel the install')) : h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: fermer }, phase === 'fini' ? kt('Fermer', 'Close') : kt('Annuler', 'Cancel')),
            (phase === 'pret' || phase === 'echec') && info !== null && info.spec ? h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-install-go', onClick: installer }, phase === 'echec' ? kt('Réessayer', 'Try again') : kt('Installer avec Kybernos', 'Install with Kybernos')) : null,
            phase === 'fini' && info !== null && info.nom ? h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-open-installed', onClick: () => ouvrirPlugin(info.nom) }, kt('Ouvrir sa page', 'Open its page')) : null,
            brouillon && !brouillon.ok && phase === 'repos' ? h('button', { type: 'button', className: 'kbsu-btn accent', onClick: () => ouvrirDlg({ type: 'ia', brouillon }) }, kt('Demander à l’IA de le corriger', 'Ask the AI to fix it')) : null))
      }

      // A draft that cannot be read yet: the faults, and a way to send them back to the AI
      const DlgBrouillon = (props) => {
        const d = props.d
        if (d.ok) return h(DlgInstall, { ...props, mode: 'file', depart: d.path, brouillon: d })
        return h(Cadre, { titre: kt('Le brouillon « ', 'The draft “') + d.title + kt(' » est à corriger', '” needs a fix'), fermer: props.fermer },
          h('p', { className: 'kbsu-st' }, kt('Kybernos l’a lu : il n’est pas encore valide. Rien n’est installé.', 'Kybernos read it: it is not valid yet. Nothing is installed.')),
          h('div', { className: 'kbsu-banner', role: 'status', 'data-kb': 'plugins-draft-errors' }, d.errors.slice(0, 8).map((x, i) => h('span', { key: i }, x))),
          Pied(h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: props.fermer }, kt('Fermer', 'Close')),
            h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-draft-fix', onClick: () => props.ouvrirDlg({ type: 'ia', brouillon: d }) }, kt('Demander à l’IA de le corriger', 'Ask the AI to fix it'))))
      }

      // « Create with AI »: a chat with the plugin-creator skill, the first message already typed
      const DlgIA = ({ brouillon, fermer }) => {
        const [secours, setSecours] = React.useState(false)
        const texte = brouillon ? promptBrouillon(brouillon, lang() === 'fr') : promptCreation(lang() === 'fr')
        const ouvrir = () => {
          let ok = false
          try { const o = window.__KB_OPEN__; ok = o !== undefined && o !== null && typeof o.chat === 'function' && o.chat(texte) === true } catch (e) { ok = false }
          if (!ok) { setSecours(true); return }
          // The chat is open behind Settings: close the dialog, then Settings the way its own Back button does.
          fermer()
          setTimeout(() => { try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) } catch (e) { /* no document */ } }, 60)
        }
        return h(Cadre, { titre: brouillon ? kt('Corriger « ', 'Fix “') + brouillon.title + kt(' » avec l’IA', '” with AI') : kt('Créer un plugin avec l’IA', 'Create a plugin with AI'), fermer },
          h('p', { className: 'kbsu-st' }, kt('Une conversation s’ouvre avec la compétence ', 'A chat opens with the '), h('b', null, 'plugin-creator'), kt('. Dis-lui ce que tu veux : un domaine de travail, des compétences, des objectifs.', ' skill. Tell it what you want: a field of work, skills, goals.')),
          h('div', { className: 'kbsu-li' }, h('span', null, kt('Elle écrit un plugin de données simples', 'It writes a plain-data plugin')), h('span', { className: 'kbsu-m' }, kt('aucun code', 'no code'))),
          h('div', { className: 'kbsu-li' }, h('span', null, kt('Elle l’enregistre comme brouillon', 'It saves it as a draft')), h('span', { className: 'kbsu-m' }, kt('rien n’est installé', 'nothing is installed'))),
          h('div', { className: 'kbsu-li' }, h('span', null, kt('Tu le lis, puis tu l’installes', 'You read it, then install it')), h('span', { className: 'kbsu-m' }, kt('depuis « Brouillons » ici', 'from “Drafts” here'))),
          secours ? h('div', { className: 'kbsu-banner', role: 'status', 'data-kb': 'plugins-ia-secours' }, h('span', null, kt('Le chat ne s’ouvre pas d’ici. Colle ce message dans une nouvelle conversation :', 'The chat does not open from here. Paste this message into a new conversation:')), h('textarea', { readOnly: true, rows: 4, value: texte, onFocus: (ev) => ev.target.select(), 'aria-label': kt('Message à coller', 'Message to paste') })) : null,
          Pied(h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: fermer }, kt('Annuler', 'Cancel')),
            secours ? null : h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-ia-go', onClick: ouvrir }, kt('Ouvrir la conversation', 'Open the chat'))))
      }

      // « Read and accept »: what the plugin brings, in full, before it reaches an agent
      const DlgLecture = ({ id, registre, fermer, rechargerLe }) => {
        const p = registre.plugins.find((x) => x.id === id)
        const [etat, setEtat] = React.useState({ phase: 'charge', sections: [] })
        const [occupe, setOccupe] = React.useState(false)
        const [msg, setMsg] = React.useState('')
        React.useEffect(() => {
          let fini = false
          lireJson('/kybernos-registry/preview?id=' + encodeURIComponent(id)).then((r) => {
            if (fini) return
            if (r === null || r.ok !== true) setEtat({ phase: 'erreur', sections: [] })
            else setEtat({ phase: 'ok', sections: lecturePlugin(r.preview, codeLangue()), refuses: r.preview.reduce((a, pt) => a.concat(pt.rejected || []), []) })
          })
          return () => { fini = true }
        }, [id])
        const accepter = async () => {
          setOccupe(true); setMsg('')
          const r = await post('/kybernos-registry/consent', { id, accepted: true })
          setOccupe(false)
          if (r.ok !== true) { setMsg(kt('Impossible d’enregistrer ton accord. Recharge la page et réessaie.', 'Could not save your OK. Reload the page and try again.')); return }
          await rechargerLe(); fermer()
        }
        const texteDe = (s) => h('section', { key: s.file, className: 'kbsu-read', 'data-kb': 'plugins-read-section' },
          h('h6', null, s.titre, s.accroche ? h('small', null, ' · ' + s.accroche) : null),
          s.objectifs.map((g, i) => h('div', { key: i, className: 'kbsu-goal' },
            h('b', null, g.titre), g.desc ? h('p', null, g.desc) : null,
            g.starter ? h('p', { className: 'kbsu-st' }, kt('Première question : ', 'First question: ') + g.starter) : null,
            g.skills.length > 0 ? h('p', { className: 'kbsu-st' }, kt('Compétences nommées : ', 'Skills it names: ') + g.skills.map((x) => x.nom + ' (' + x.source + ')').join(', ')) : null,
            g.teams.length > 0 ? h('p', { className: 'kbsu-st' }, kt('Équipes d’agents IA : ', 'AI agent teams: ') + g.teams.join(', ')) : null,
            g.connecteurs.length > 0 ? h('p', { className: 'kbsu-st' }, kt('Connecteurs suggérés (tu les connectes toi-même) : ', 'Suggested connectors (you connect each yourself): ') + g.connecteurs.join(', ')) : null,
            g.automations.map((a, j) => h('div', { key: j }, h('p', { className: 'kbsu-st' }, kt('Automatisation créée désactivée : ', 'Automation, created switched off: ') + a.nom + ' · ' + a.cron), h('pre', { className: 'kbsu-pre' }, a.prompt))),
            g.bientot.length > 0 ? h('p', { className: 'kbsu-st' }, kt('Annoncé, pas encore disponible : ', 'Planned, not available yet: ') + g.bientot.join(' · ')) : null)),
          h('details', null, h('summary', null, kt('Voir le fichier tel quel', 'Show the file as it is')), h('pre', { className: 'kbsu-pre' }, s.brut)))
        return h(Cadre, { titre: kt('À lire avant que tes agents le suivent', 'Read before your agents follow it'), fermer, large: true },
          h('p', { className: 'kbsu-st' }, (p ? p.name + ' · ' : '') + kt('Ce texte est ce que tes agents suivront. Rien ne leur parvient avant ton accord.', 'This text is what your agents will follow. Nothing reaches them before you say OK.')),
          etat.phase === 'charge' ? h('p', { className: 'kbsu-st' }, ic('refresh', 'spin'), kt('Lecture…', 'Reading…')) : null,
          etat.phase === 'erreur' ? h('div', { className: 'kbsu-banner', role: 'alert' }, h('span', null, kt('Kybernos n’arrive pas à lire ce plugin.', 'Kybernos cannot read this plugin.'))) : null,
          etat.phase === 'ok' && etat.sections.length === 0 ? h('p', { className: 'kbsu-st' }, kt('Rien à lire : aucun fichier valide.', 'Nothing to read: no valid file.')) : null,
          etat.phase === 'ok' ? etat.sections.map(texteDe) : null,
          etat.phase === 'ok' && etat.refuses.length > 0 ? h('div', { className: 'kbsu-banner', role: 'status' }, h('strong', null, ic('alert'), kt('Fichiers laissés de côté', 'Files left out')), etat.refuses.map((r) => h('span', { key: r.file }, h('code', null, r.file), ' ', r.errors.slice(0, 2).join(' · ')))) : null,
          msg !== '' ? h('div', { className: 'kbsu-banner', role: 'alert' }, h('span', null, msg)) : null,
          Pied(h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: fermer }, kt('Fermer', 'Close')),
            h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-accept', disabled: occupe || etat.phase !== 'ok' || etat.sections.length === 0, onClick: accepter }, kt('Accepter et utiliser', 'Accept and use'))))
      }

      const Dialogues = (props) => {
        const dlg = props.dlg
        if (dlg === null) return null
        const commun = { ...props, mgr: props.mgr }
        if (dlg.type === 'ajout') return h(DlgAjout, commun)
        if (dlg.type === 'spec') return h(DlgInstall, { ...commun, mode: dlg.mode })
        if (dlg.type === 'brouillon') return h(DlgBrouillon, { ...commun, d: dlg.d })
        if (dlg.type === 'ia') return h(DlgIA, { ...commun, brouillon: dlg.brouillon })
        if (dlg.type === 'lecture') return h(DlgLecture, { ...commun, id: dlg.id })
        return null
      }

      return { Liste, Fiche, Dialogues }
    }

    const construirePanneau = (React, scope, ctx, ReactDOM) => {
      const h = React.createElement
      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      const ic = (nom, extra) => h('svg', { className: 'i' + (extra ? ' ' + extra : ''), viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: ICONES[nom] || ICONES.box }))
      // The module's artwork: its glyph on a tile coloured by its family. `taille` = '' | 'mid' | 'big'.
      const artwork = (m, fam, taille) => {
        const a = ART[m.id]
        const c = (fam && fam.couleur) || '#5b6fd6'
        const cls = 'kbsu-ico' + (taille ? ' ' + taille : '')
        if (a !== undefined) {
          return h('span', { className: cls, style: { '--from': a[0], '--to': a[1] }, 'aria-hidden': 'true' },
            h('svg', { viewBox: '0 0 64 64', dangerouslySetInnerHTML: { __html: TUILE + a[2] } }))
        }
        // No illustration on the web page for this one yet: its glyph, larger, on the same tile in its family's colour.
        return h('span', { className: cls, style: { '--from': 'color-mix(in srgb,' + c + ' 72%,#fff)', '--to': 'color-mix(in srgb,' + c + ' 60%,#000)' }, 'aria-hidden': 'true' },
          h('svg', { viewBox: '0 0 64 64', dangerouslySetInnerHTML: { __html: TUILE + '<g transform="translate(8 8) scale(1.5)">' + (GLYPHES[m.glyphe] || GLYPHES.cube) + '</g>' } }))
      }
      const slots = scope.slots
      const gestionnaire = () => {
        try {
          const m = (scope.remote && scope.remote.pluginManager) || (ctx.remote && ctx.remote.pluginManager) || null
          return m !== null && typeof m.listBundles === 'function' && typeof m.setBundleEnabled === 'function' ? m : null
        } catch (e) { return null }
      }
      // A module has its own settings screen when it registered one in the slot
      // plugins.bundle.config (key = package name) — the same bridge the old page used.
      const composantReglages = (nom) => {
        try {
          for (const en of (slots.entriesOfSlot('plugins.bundle.config') || [])) {
            if (en != null && en.component != null && en.options != null && String(en.options.key) === nom) return en.component
          }
        } catch (e) { /* none */ }
        return null
      }
      // DSH's own plugin panel (install / uninstall any bundle). Settings is a modal overlay:
      // close it first (same path as "Back to workspace"), then select the panel.
      const ouvrirGestionnaire = (scope.layout && typeof scope.layout.selectPanel === 'function')
        ? () => {
            try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) } catch (e) { /* no document */ }
            try { scope.layout.selectPanel('plugins') } catch (e) { /* panel unavailable */ }
          }
        : null
      const cleNav = (el) => {
        try {
          const nom = Object.keys(el).find((x) => x.indexOf('__reactFiber$') === 0)
          const cle = nom === undefined ? null : el[nom].key
          return typeof cle === 'string' ? cle : null
        } catch (e) { return null }
      }
      const celluleReglages = (id) => {
        const section = REGLAGES[id]
        if (section === undefined || typeof document === 'undefined') return null
        try { return Array.from(document.querySelectorAll('[class*="navCell"]')).find((e) => cleNav(e) === section) || null } catch (e) { return null }
      }
      const ouvrirReglages = (id) => {
        const c = celluleReglages(id)
        if (c === null) return
        const o = ONGLETS[id]
        if (o !== undefined) { try { window.sessionStorage.setItem(o[0], o[2]) } catch (e) { /* no storage: the page opens on its default tab */ } }
        try { c.click() } catch (e) { /* the app's markup moved: nothing to open */ }
        if (o !== undefined) { try { window.dispatchEvent(new CustomEvent(o[1], { detail: o[2] })) } catch (e) { /* no window events */ } }
      }
      const lireJson = (url) => fetch(url, { headers: { accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null)

      let Plugins = null
      try { Plugins = construirePlugins(React, { ic, artwork, lireJson, ReactDOM: ReactDOM || null }) } catch (e) { Plugins = null } // the segment is optional: a failure here must not take the Suite page with it
      // The sites the assistant's browser may open: a setting of kybernos-guard, shown on the page of Browser Use. Nothing is drawn when the guard is not there.
      const SitesAutorises = () => {
        const [sites, setSites] = React.useState(null) // null: no guard
        const [texte, setTexte] = React.useState('')
        const [etat, setEtat] = React.useState('')
        const poser = (r) => {
          const liste = r !== null && r.settings && Array.isArray(r.settings.browserAllowedDomains) ? r.settings.browserAllowedDomains : null
          if (liste !== null) { setSites(liste); setTexte(liste.join(', ')) }
          return liste !== null
        }
        React.useEffect(() => { let la = true; lireJson('/kybernos-guard/status').then((r) => { if (la) poser(r) }); return () => { la = false } }, [])
        if (sites === null) return null
        const enregistrer = async (e) => {
          e.preventDefault(); setEtat('envoi')
          const voulus = listeSites(texte)
          const r = await post('/kybernos-guard/settings', { guardBrowser: true, browserAllowedDomains: voulus })
          setEtat(r.ok !== true || !poser(r) ? 'refus' : r.settings.browserAllowedDomains.length < voulus.length ? 'partiel' : 'ok')
        }
        return h('form', { 'data-kb': 'suite-sites', onSubmit: enregistrer, style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          h('h5', null, kt('Sites autorisés', 'Allowed sites')),
          h('p', { className: 'kbsu-st', id: 'kbsu-sites-aide' }, kt('Kaby ne peut ouvrir que ces sites. Champ vide : tous les sites publics.', 'Kaby can only open these sites. Empty field: every public site.')),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
            h('span', { className: 'kbsu-search' }, h('input', { type: 'text', value: texte, dir: 'ltr', spellCheck: false, autoCapitalize: 'off', 'data-kb': 'suite-sites-champ', 'aria-label': kt('Sites autorisés', 'Allowed sites'), 'aria-describedby': 'kbsu-sites-aide', placeholder: 'github.com, *.linear.app', onChange: (e) => { setTexte(e.target.value); setEtat('') } })),
            h('button', { type: 'submit', className: 'kbsu-btn', 'data-kb': 'suite-sites-enregistrer', disabled: etat === 'envoi' || listeSites(texte).join() === sites.join() }, kt('Enregistrer', 'Save'))),
          etat === 'ok' || etat === 'refus' || etat === 'partiel' ? h('p', { className: 'kbsu-st ' + (etat === 'ok' ? 'ok' : 'bad'), role: 'status' }, etat === 'ok' ? kt('Enregistré.', 'Saved.') : etat === 'partiel' ? kt('Enregistré, sauf ce qui n’est pas une adresse de site.', 'Saved, except what is not a site address.') : kt('Pas enregistré : le garde-fou n’a pas répondu.', 'Not saved: the security guard did not answer.')) : null)
      }
      const Panneau = (props) => {
        // `mode: 'plugins'`: the Settings › Plugins page (batch 5 item 6), the same panel opened on its Plugins segment, titled « Plugins ».
        const pluginsPage = props !== null && props !== undefined && props.mode === 'plugins'
        const [charge, setCharge] = React.useState({ etat: 'loading', suite: null, bundles: null, maint: null, registre: null, brouillons: [] })
        const [dlg, setDlg] = React.useState(null)
        const [filtreChoisi, setFiltre] = React.useState(pluginsPage ? 'plugins' : 'all')
        const [famille, setFamille] = React.useState('')
        const readSuiteHash = () => {
          try {
            const m = /^#suite=([A-Za-z0-9:_-]+)$/.exec(String(window.location && window.location.hash || ''))
            return m !== null ? decodeURIComponent(m[1]) : null
          } catch (e) { return null }
        }
        const [detail, setDetail] = React.useState(() => readSuiteHash())
        const baseTitleRef = React.useRef(null)
        React.useEffect(() => {
          if (typeof window === 'undefined' || window === null) return
          const onHash = () => { setDetail(readSuiteHash()) }
          window.addEventListener('hashchange', onHash)
          return () => { window.removeEventListener('hashchange', onHash) }
        }, [])
        React.useEffect(() => {
          try {
            if (typeof document !== 'undefined' && document !== null) {
              if (baseTitleRef.current === null) baseTitleRef.current = document.title || 'Kybernos'
              if (detail !== null) {
                const mod = charge.suite && Array.isArray(charge.suite.modules) ? charge.suite.modules.find((x) => x.id === detail) : null
                const name = mod ? titreDe(mod) : String(detail).replace(/^plugin:/, '')
                document.title = name + ' · Kybernos Suite — Kybernos'
              } else if (baseTitleRef.current !== null) {
                document.title = baseTitleRef.current
              }
            }
            if (typeof window !== 'undefined' && window !== null && window.history && typeof window.history.replaceState === 'function') {
              const target = detail !== null ? '#suite=' + encodeURIComponent(detail) : ''
              const cur = String(window.location && window.location.hash || '')
              if (detail !== null && cur !== target) window.history.replaceState(null, '', target)
              else if (detail === null && cur.indexOf('#suite=') === 0) window.history.replaceState(null, '', (window.location.pathname || '') + (window.location.search || ''))
            }
          } catch (e) { /* hash/title is progressive enhancement */ }
        }, [detail, charge.suite])
        React.useEffect(() => () => {
          try { if (baseTitleRef.current !== null && typeof document !== 'undefined' && document !== null) document.title = baseTitleRef.current } catch (e) { /* restore */ }
        }, [])
        const [ongletFiche, setOngletFiche] = React.useState('description')
        const [confirmerMaj, setConfirmerMaj] = React.useState(false)
        const [tacheMaj, setTacheMaj] = React.useState(null)
        const [requete, setRequete] = React.useState('')
        const searchRef = React.useRef(null)
        const [occupes, setOccupes] = React.useState({})
        const [notes, setNotes] = React.useState({})
        const [enAttente, setEnAttente] = React.useState({})
        const [ouvert, setOuvert] = React.useState(null)
        const [resume, setResume] = React.useState('')
        // The group whose members are listed (Kybernos Essentials), or null for the whole Suite.
        const [groupeOuvert, setGroupeOuvert] = React.useState(null)
        const [verifie, setVerifie] = React.useState(false)
        const [confirmerRelance, setConfirmerRelance] = React.useState(false)
        const [relance, setRelance] = React.useState('idle')
        // View and order: read once per mount, written on every change (see the helpers above).
        const [view, setView] = React.useState(() => readView(browserStore()))
        const [techniques, setTechniquesState] = React.useState(() => readTechniques(browserStore()))
        const basculerTechniques = () => setTechniquesState((t) => { writeTechniques(browserStore(), !t); return !t })
        const [order, setOrder] = React.useState(() => readOrder(browserStore()))
        const [orderSaved, setOrderSaved] = React.useState(true)
        const [announce, setAnnounce] = React.useState('')
        const [dragId, setDragId] = React.useState(null)
        const [dropAt, setDropAt] = React.useState(null)
        const dragRef = React.useRef(null)
        const refocus = React.useRef(null)
        const rootRef = React.useRef(null)

        // A move re-orders the DOM and can drop keyboard focus: put it back on the button
        // that was just used (or its twin when that one is now disabled at an end). A layout
        // effect, so focus is back before the browser paints or the next key press.
        ;(React.useLayoutEffect || React.useEffect)(() => {
          const w = refocus.current
          if (w === null) return
          refocus.current = null
          try {
            const rows = rootRef.current ? rootRef.current.querySelectorAll('[data-kb="suite-row"]') : []
            const row = Array.prototype.find.call(rows, (r) => r.dataset.id === w.id)
            if (!row) return
            let btn = row.querySelector('[data-kb="suite-' + w.dir + '"]')
            if (btn && btn.disabled) btn = row.querySelector('[data-kb="suite-' + (w.dir === 'up' ? 'down' : 'up') + '"]')
            if (btn && !btn.disabled) btn.focus()
          } catch (e) { /* focus is a courtesy */ }
        })

        const recharger = React.useCallback(async () => {
          const mgr = gestionnaire()
          const lireBundles = async () => {
            if (mgr === null) return null
            // DSH 0.3.0-rc.1 expects an options object `{}` (same call as dsh-client-ui-plugin-manager); fall back to no-arg for older mocks/engines.
            const premier = await Promise.resolve().then(() => mgr.listBundles({})).catch(() => null)
            if (deballer(premier) !== null) return premier
            return Promise.resolve().then(() => mgr.listBundles()).catch(() => null)
          }
          // A slow version check must not hold the catalogue on its loading screen.
          const maintenance = lireJson('/kybernos-maintenance/state')
          const [suite, rep, tools, coffre, reg, brou] = await Promise.all([
            lireJson('/kybernos-hub/suite'),
            lireBundles(),
            lireJson('/kybernos/tools/state'),
            lireJson('/kybernos-vault/browser/status'),
            // The plugin registry may be absent (an install that predates it): the Plugins segment then simply is not there. `fresh` reads the profile again now.
            lireJson('/kybernos-registry/state?fresh=1'),
            lireJson('/kybernos-registry/drafts?fresh=1')
          ])
          const bundles = deballer(rep)
          const registre = reg !== null && reg.ok === true && Array.isArray(reg.plugins) && Array.isArray(reg.points) ? Object.assign({}, reg, { plugins: reg.plugins.map(enFrancais) }) : null
          const brouillons = registre !== null && brou !== null && brou.ok === true && Array.isArray(brou.drafts) ? brou.drafts : []
          if (suite === null || suite.ok !== true) { setCharge({ etat: 'error', suite: null, bundles, maint: null, registre: null, brouillons: [] }); return }
          suite.modules = modulesOutils(tools, coffre).concat(suite.modules)
          setCharge({ etat: 'ok', suite, bundles, maint: null, registre, brouillons })
          // Compatibility stays unknown until this particular catalogue gets a verdict.
          maintenance.then(result => {
            if (result !== null) setCharge(current => current.suite === suite ? { ...current, maint: result } : current)
          })
        }, [])

        React.useEffect(() => {
          recharger()
          const offs = []
          try { if (ctx.remote && typeof ctx.remote.$on === 'function') offs.push(ctx.remote.$on('plugin-manager/changed', () => { recharger() })) } catch (e) { /* no listener */ }
          try { if (typeof ctx.on === 'function') offs.push(ctx.on('connection/reset', () => { recharger() })) } catch (e) { /* no listener */ }
          try {
            const ra = (scope && scope.remoteAccess) || (ctx && ctx.remoteAccess) || (typeof ctx.get === 'function' ? ctx.get('remoteAccess') : null)
            if (ra !== null && ra !== undefined && typeof ra.whenAccess === 'function') {
              offs.push(ra.whenAccess('pluginManager/listBundles', function* () { recharger() }))
            }
          } catch (e) { /* remoteAccess optional */ }
          return () => { for (const off of offs) { try { if (typeof off === 'function') off() } catch (e) { /* gone */ } } }
        }, [])

        // An installer outlives the DSH that started it (a child process; a `kill -9` of DSH in the middle of an update leaves it running). The host knows it from the lock on
        // disk and reports it as the update in progress, so the panel opened after a restart shows the same « installing » step and follows it to its end, then reads the suite
        // again. When it ends, nobody here knows whether it succeeded, so the line says to restart if something changed. It also picks up this DSH’s own update when the panel is
        // opened again in the middle of it (L3-85).
        React.useEffect(() => {
          let vivant = true
          let minuteur = null
          const suivre = async (premiere) => {
            const t = await lireJson('/kybernos-hub/update/status')
            if (!vivant) return
            const suite = suiviInstallation(t, premiere)
            if (suite === 'rien') return
            if (suite === 'suivre') { setTacheMaj(t); minuteur = setTimeout(() => { suivre(false) }, 2500); return }
            if (suite === 'termine') { setTacheMaj(t); setEnAttente((a) => ({ ...a, __suite: true })) }
            else if (suite === 'echec') setTacheMaj(t)
            else { setTacheMaj(null); setResume(kt('L’installation lancée avant le redémarrage est terminée. Relance Kybernos si quelque chose a changé.', 'The installation that was running before the restart has ended. Restart Kybernos if something changed.')) }
            recharger()
          }
          suivre(true)
          return () => { vivant = false; if (minuteur !== null) clearTimeout(minuteur) }
        }, [])

        if (charge.etat === 'loading') {
          // The page's own head, then bones in the cards' own grid (one skeleton helper for every list, published by the core
          // plugin as window.__KB_SKEL__); without it, the line of text as before.
          let k = null
          try { k = window.__KB_SKEL__ } catch (e) { k = null }
          if (k === null || k === undefined || typeof k.bone !== 'function' || typeof k.wrap !== 'function') return h('div', { className: 'kbsu' }, h('div', { className: 'kbsu-empty' }, kt('Chargement de la suite…', 'Loading the suite…')))
          return h('div', { className: 'kbsu', 'data-kb': 'suite' },
            h('div', { className: 'kbsu-head' },
              h('div', null, pageHead({ title: pluginsPage ? 'Plugins' : 'Kybernos Suite' }), h('p', null, pluginsPage ? kt('Les plugins faits par d’autres, et l’ajout d’un plugin.', 'Plugins made by other people, and adding one.') : kt('Les modules Kybernos de ce poste. Active, installe ou ouvre les paramètres sans quitter les Réglages.', 'The Kybernos modules on this machine. Switch, install or open settings without leaving Settings.'))),
              h('div', { className: 'kbsu-headr' },
                h('span', { className: 'kbsu-right' }, k.bone(150, 34, null, 10), k.bone(190, 34, null, 10)),
                h('div', { className: 'kbsu-meta' }, k.bone(240, 12)))),
            h('div', { className: 'kbsu-bar' },
              h('div', { style: { display: 'flex', gap: 6 } }, [0, 1, 2, 3].map((i) => k.bone(i === 0 ? 92 : 70, 32, 'pill'))),
              h('span', { className: 'kbsu-right' }, k.bone(220, 36, null, 11))),
            h('div', { className: 'kbsu-fams' }, [0, 1, 2, 3, 4].map((i) => k.bone(i === 0 ? 130 : 96, 28, 'pill'))),
            h('div', { className: 'kbsu-subbar' }, k.bone(230, 12)),
            k.wrap(kt('Chargement de la suite…', 'Loading the suite…'), 'kbsu-grid', [0, 1, 2, 3, 4, 5].map((i) => h('div', { key: 'sk' + i, className: 'kbsu-card kb-sk-row' },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
                k.bone(44, 44, null, 14),
                h('span', { style: { display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 } }, k.bone(i % 2 === 0 ? '55%' : '40%', 14), k.bone('35%', 10)),
                k.bone(40, 22, 'pill')),
              h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minHeight: '4.35em' } }, k.bone('94%', 10), k.bone('82%', 10), k.bone('58%', 10)),
              h('div', { style: { display: 'flex', gap: 8 } }, k.bone(70, 22, 'pill'), k.bone(54, 22, 'pill'))))))
        }
        if (charge.etat === 'error') {
          return h('div', { className: 'kbsu' },
            h('div', { className: 'kbsu-head' }, h('div', null, pageHead({ title: 'Kybernos Suite' }))),
            h('div', { className: 'kbsu-banner', role: 'alert' }, h('strong', null, ic('alert'), kt('Le catalogue de la suite est injoignable.', 'The suite catalogue cannot be reached.')),
              h('span', null, kt('L’appli ne répond pas. Relance-la, ou utilise le gestionnaire de plugins natif.', 'The app does not answer. Restart it, or use the native plugin manager.'))),
            h('div', null, h('button', { type: 'button', className: 'kbsu-btn ghost', onClick: () => { setCharge({ etat: 'loading', suite: null, bundles: null, maint: null, registre: null, brouillons: [] }); recharger() } }, ic('refresh'), kt('Réessayer', 'Retry'))))
        }

        const suite = charge.suite
        const modules = suite.modules
        const mgr = gestionnaire()
        // A bundle the profile switches off with a `disabled: true` row never loads, but DSH's manager still reports it enabled: shown off here, and
        // switching it on goes through the manager, which lifts the row (K.41).
        const coupes = new Set(Array.isArray(suite.coupes) ? suite.coupes : [])
        // Fall back to the host-read profile bundle list when `listBundles` failed so installed modules never flip to "Not installed" (V2-B1/V8-B4).
        const bundlesResolus = resoudreBundles(charge.bundles, suite.profilBundles)
        const bundlesIndispo = bundlesResolus === null
        const installes = new Map((bundlesResolus || []).map((b) => [String(b.name), coupes.has(String(b.name)) && b.enabled === true ? { ...b, enabled: false, coupe: true } : b]))
        const hub = suite.hub || {}
        const safe = hub.safe && hub.safe.active === true
        const reco = hub.recommendation || {}
        const compat = charge.maint && charge.maint.compat ? charge.maint.compat : null
        const horsZone = compat !== null && compat.horsZone === true
        // A host that predates the featured sheets serves a catalogue with none: Featured would be an empty page, so the panel opens on All.
        const registre = Plugins !== null && charge.registre !== undefined ? charge.registre : null
        const brouillons = Array.isArray(charge.brouillons) ? charge.brouillons : []
        const filtre = filtreChoisi === 'plugins' ? (registre !== null ? 'plugins' : 'all') : (filtreChoisi === 'featured' && !modules.some((m) => typeof m.vedette === 'number') ? 'all' : filtreChoisi)
        const fullOrder = effectiveOrder(modules, order)
        const custom = isCustomOrder(modules, order)
        const groupeVu = detail === null && filtre !== 'plugins' && groupeOuvert !== null ? ((suite.catalogue.groupes || []).find((g) => g.id === groupeOuvert) || null) : null
        // Inside a group every member is listed, whatever the filters (they are hidden there) and the technical toggle say.
        const visibles = groupeVu !== null ? applyOrder(modules, order).filter((m) => m.groupe === groupeVu.id) : filtrer({ modules: applyOrder(modules, order), filtre, requete, installes, famille, techniques })
        const entrees = groupeVu !== null ? visibles : regrouper({ visibles, modules: applyOrder(modules, order), groupes: suite.catalogue.groupes, filtre, requete, famille })
        const vus = modulesVus(modules, techniques)
        const nbTechniques = modules.filter(estTechnique).length
        const nbInstalles = vus.filter((m) => estInstalle(m, installes)).length
        const nbDisponibles = vus.filter((m) => estDisponible(m, installes)).length
        const nbVerrouillees = vus.filter((m) => verrouillee(m, installes.get(m.nom))).length
        const nbVedettes = vus.filter((m) => typeof m.vedette === 'number' && !verrouillee(m, installes.get(m.nom))).length
        const nbMaj = modules.filter((m) => aMettreAJour(m, installes.get(m.nom))).length
        const nbEnAttente = Object.keys(enAttente).length
        const idPlugin = typeof detail === 'string' && detail.indexOf('plugin:') === 0 ? detail.slice(7) : null
        const enPlugins = filtre === 'plugins'
        const cptPlugins = registre !== null ? compterPlugins(registre.plugins, installes) : null
        const ouvrirPlugin = (id) => { setDetail('plugin:' + id) }
        // A package DSH has just installed: its page, once the registry has read it.
        const ouvrirPluginParPaquet = (nom) => { const q = registre !== null ? registre.plugins.find((x) => x.package === nom) : undefined; setDlg(null); if (q !== undefined) setDetail('plugin:' + q.id); else setFiltre('plugins') }
        const relancePlugin = (cle) => setEnAttente((a) => ({ ...a, ['plugin:' + cle]: true }))

        const note = (id, texte) => setNotes((n) => ({ ...n, [id]: texte }))
        const occuper = (id, v) => setOccupes((o) => { const c = { ...o }; if (v) c[id] = true; else delete c[id]; return c })

        // A switch of the core (no bundle) that a developer switched on: the panel only switches it off, and the restart applies it.
        const eteindreFonction = async (m) => {
          note(m.id, null); occuper(m.id, true)
          const r = await post('/kybernos-hub/module', { id: m.id, action: 'desactiver' })
          occuper(m.id, false)
          if (r.ok !== true) { note(m.id, kt('Impossible d’enregistrer le choix : ', 'Could not save the choice: ') + (r.error || '')); return }
          setEnAttente((a) => ({ ...a, ['eteint:' + m.id]: true })); recharger()
        }

        // Browser Use and Computer Use: DSH reads the profile again by itself a few seconds after the write, nothing restarts.
        const poserOutil = async (m, allumer) => {
          const r = m.parCoffre ? await post('/kybernos-vault/browser/' + (allumer ? 'connect' : 'disconnect'), {})
            : await post('/kybernos/tools/apply', { family: m.id, profile: m.profil, action: !allumer ? 'disable' : m.monte ? 'enable' : 'install' })
          if (r.ok !== true || (allumer && r.browserUse === 'unavailable')) return kt('Ça n’a pas marché. ', 'It did not work. ') + String(r.note || r.message || r.error || '')
          return allumer ? kt('Allumé. Prêt dans quelques secondes.', 'On. Ready in a few seconds.') : kt('Éteint.', 'Off.')
        }
        const basculerOutil = async (m) => {
          note(m.id, null); occuper(m.id, true)
          note(m.id, await poserOutil(m, m.outil !== 'active'))
          await recharger(); occuper(m.id, false)
        }
        // Its packages first (the engine's own command, run by the host), then it is switched on: that is what was asked.
        const installerOutil = async (m) => {
          note(m.id, null); occuper(m.id, true)
          const r = await post('/kybernos/tools/apply', { family: m.id, profile: m.profil, action: 'fetch' })
          note(m.id, r.ok === true ? await poserOutil(m, true) : kt('Pas installé. ', 'Not installed. ') + String(r.error || ''))
          await recharger(); occuper(m.id, false)
        }

        const basculer = async (m, bundle) => {
          if (m.outil !== undefined) return basculerOutil(m)
          if (m.fonction === true) return eteindreFonction(m)
          note(m.id, null); occuper(m.id, true)
          const r = await poserInterrupteur({ mgr, nom: m.nom, voulu: bundle.enabled !== true, dabordDsh: m.experimental === true, enregistrer: (v) => post('/kybernos-hub/module', { id: m.id, action: v ? 'activer' : 'desactiver' }) })
          if (r.raison !== null) note(m.id, kt(r.raison[0], r.raison[1]))
          if (r.restart) setEnAttente((a) => ({ ...a, [m.id]: true }))
          occuper(m.id, false); recharger()
        }

        // The confirmation is drawn at the top of the list; when this copy cannot update itself from here, the card says why instead of doing nothing (R21-PLG-11).
        const demanderMaj = (m) => {
          const non = raisonMiseAJour(charge.suite && charge.suite.distant)
          if (non !== null) note(m.id, kt(non[0], non[1])); else { setDetail(null); setConfirmerMaj(true) }
        }

        const installer = async (m) => {
          if (m.outil !== undefined) return installerOutil(m)
          note(m.id, null); occuper(m.id, true)
          const r = await post('/kybernos-hub/module', { id: m.id, action: 'installer' })
          occuper(m.id, false)
          if (r.ok !== true) {
            note(m.id, kt('Installation refusée', 'Install refused') + (r.error ? ' (' + r.error + ')' : '') + (r.detail ? '\n' + r.detail : ''))
            return
          }
          setEnAttente((a) => ({ ...a, [m.id]: true }))
        }

        const relancer = async () => {
          setRelance('running')
          const r = await post('/kybernos-hub/relaunch', { confirm: true })
          // 409 busy: an installer is running (this DSH’s own or one that outlived a restart); restarting now would cut it. The generic « cannot restart from here » would blame the setup.
          if (r.ok !== true) { setRelance(r.error === 'busy' ? 'busy' : 'error'); return }
          // DSH goes down and comes back: wait for the server, then reload the page.
          const debut = Date.now()
          const attendre = async () => {
            const e = await lireJson('/kybernos-hub/state')
            if (e !== null && e.ok === true && Date.now() - debut > 4000) { window.location.reload(); return }
            if (Date.now() - debut > 120000) { setRelance('error'); return }
            setTimeout(attendre, 2000)
          }
          setTimeout(attendre, 3000)
        }

        // "Check for updates": ask the online catalogue (the host verifies its signature; nothing unverified is ever shown), then reload.
        const verifier = async () => {
          setVerifie(true); setResume('')
          const r = await post('/kybernos-hub/catalogue/refresh', {})
          await recharger()
          setVerifie(false)
          const [fr, en] = messageCatalogue(r)
          setResume(kt(fr, en))
        }

        // Update the whole suite: the host downloads, verifies and installs; the page only polls its status.
        const suivreMaj = async () => {
          const t = await lireJson('/kybernos-hub/update/status')
          if (t === null || t.ok !== true) { setTimeout(suivreMaj, 3000); return }
          setTacheMaj(t)
          if (t.etat === 'termine') { setEnAttente((a) => ({ ...a, __suite: true })); recharger(); return }
          if (t.etat === 'echec') { recharger(); return }
          setTimeout(suivreMaj, 2000)
        }
        const mettreAJourSuite = async () => {
          setConfirmerMaj(false)
          setTacheMaj({ etat: 'telechargement' })
          const r = await post('/kybernos-hub/update', { confirm: true })
          if (r.ok !== true) { setTacheMaj({ etat: 'echec', erreur: r.error || 'update-failed' }); return }
          setTimeout(suivreMaj, 1500)
        }

        // What one module shows, shared by the grid card and the list row so both views use
        // the same states, strings, buttons and switch rules. `compact` = the one-line row.
        const cardParts = (m, compact) => {
          const bundle = installes.get(m.nom) || null
          const etat = etatCarte({ module: m, bundle, occupe: occupes[m.id] === true, enAttente: enAttente[m.id] === true, securite: safe })
          const fam = suite.catalogue.familles.find((f) => f.id === m.famille) || { icone: 'box' }
          const verrou = m.socle === true || (bundle !== null && bundle.readOnly === true)
          const comp = bundle !== null && bundle.enabled === true ? composantReglages(m.nom) : null
          const estOuvert = ouvert === m.id && comp !== null
          const parts = { bundle, etat, fam, comp, estOuvert, statut: null, install: null, reglages: null, sw: null }
          if (m.outil !== undefined && etat === 'busy') {
            parts.statut = h('span', { className: 'kbsu-st' }, ic('refresh', 'spin'), kt('Un instant…', 'One moment…'))
          } else if (etat === 'indispo') {
            parts.statut = h('span', { className: 'kbsu-st', 'data-kb': 'suite-indispo' }, kt(m.bloque[0], m.bloque[1]))
          } else if (etat === 'busy') {
            const long = kt('Installation en cours : photo de sécurité, liaison, contrôle du démarrage. Quelques minutes.', 'Installing: safety snapshot, link, boot check. A few minutes.')
            parts.statut = h('span', { className: 'kbsu-st', title: compact ? long : undefined }, ic('refresh', 'spin'), compact ? kt('Installation…', 'Installing…') : long)
          } else if (etat === 'pending') {
            parts.statut = h('span', { className: 'kbsu-st ok' }, ic('check'), kt('Actif après relance', 'Active after restart'))
          } else if (etat === 'experimental') {
            // No install button, a switch that does not move: only a developer's command switches it on (docs/dev/plugins-in-development.md).
            const long = kt('En développement : un développeur peut l’allumer', 'In development: a developer can switch it on')
            parts.statut = h('span', { className: 'kbsu-st', 'data-kb': 'suite-experimental', title: compact ? long : undefined }, compact ? kt('En développement', 'In development') : long)
            parts.sw = h('button', { type: 'button', className: 'kbsu-sw', 'data-verrou': 'experimental', role: 'switch', 'aria-checked': 'false', 'aria-label': libelleInterrupteur(false, m), title: long, disabled: true }, h('i'))
          } else if (etat === 'available') {
            parts.statut = h('span', { className: 'kbsu-st' }, kt('Non installé', 'Not installed'))
            parts.install = h('button', { type: 'button', className: 'kbsu-btn sm', title: m.bloque ? kt(m.bloque[0], m.bloque[1]) : undefined, disabled: Array.isArray(m.bloque), onClick: () => installer(m) }, kt('Installer', 'Install'))
          } else if (etat === 'update') {
            parts.statut = h('span', { className: 'kbsu-st warn' }, ic('refresh'), kt('Version ', 'Version ') + m.version + kt(' disponible', ' available'))
            parts.install = h('button', { type: 'button', className: 'kbsu-btn sm accent', onClick: () => (suite.distant && suite.distant.plusRecent === true ? demanderMaj(m) : installer(m)) }, kt('Mettre à jour', 'Update'))
          } else {
            const actif = etat === 'active'
            // The row says "Base" for an active base module (the card keeps "Active" + its BASE badge).
            const libelle = actif ? (compact && m.socle === true ? kt('Socle', 'Base') : kt('Actif', 'Active')) : etat === 'safe' ? kt('Désactivé par le mode sans échec', 'Off in safe mode') : kt('Désactivé', 'Off')
            parts.statut = h('span', { className: 'kbsu-st ' + (actif ? 'ok' : etat === 'safe' ? 'warn' : '') }, actif ? ic('check') : etat === 'safe' ? ic('alert') : null, libelle)
            if (comp !== null) parts.reglages = h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'aria-expanded': estOuvert ? 'true' : 'false', onClick: () => setOuvert(estOuvert ? null : m.id) }, kt('Paramètres', 'Settings'))
            parts.sw = h('button', { type: 'button', className: 'kbsu-sw' + (actif ? ' on' : ''), role: 'switch', 'aria-checked': actif ? 'true' : 'false', 'aria-label': libelleInterrupteur(actif, m), title: verrou ? kt('Socle : toujours actif', 'Base: always on') : m.bloque ? kt(m.bloque[0], m.bloque[1]) : '', disabled: verrou || Array.isArray(m.bloque) || (mgr === null && m.fonction !== true && m.outil === undefined), onClick: () => basculer(m, bundle) }, h('i'))
          }
          return parts
        }

        // A click on a card or a row opens the module's page, unless it lands on a control (a button, the switch, the
        // module's own settings panel). Enter and Space do the same from the keyboard.
        const sourisSurControle = (e) => e.target.closest('button,a,input,select,textarea,[role="switch"],.kbsu-cfg') !== null
        const ouvrirFiche = (id) => (e) => { if (!sourisSurControle(e)) { setDetail(id); setOngletFiche('description') } }
        const clavierFiche = (id) => (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setDetail(id); setOngletFiche('description') } }
        const verdict = verdictCompat(compat)
        const chipFamille = (fam) => h('span', { className: 'kbsu-chip fam', style: { '--c': fam.couleur } }, h('i', null), kt(fam.fr, fam.en))
        // The maturity of a module (alpha / beta); nothing is drawn for a stable one. Same chip on the card, the row and the module's page.
        const chipEtape = (m) => {
          const e = etapeModule(m)
          return e === null ? null : h('span', { className: 'kbsu-chip stage-' + e.cle, 'data-kb': 'suite-stage', 'data-stage': e.cle, title: kt(e.aide[0], e.aide[1]) }, kt(e.libelle[0], e.libelle[1]))
        }
        // Compatibility speaks up on a card only when something is wrong; the full verdict is on the module's page.
        const chipCompat = (pleine) => verdict === 'hors'
          ? h('span', { className: 'kbsu-chip warn', title: kt('Cette version de Kybernos n’est pas dans la zone testée.', 'This Kybernos version is not in the tested range.') }, kt('Non testé sur ton Kybernos', 'Not tested on your Kybernos'))
          : (pleine && verdict === 'ok' ? h('span', { className: 'kbsu-chip ok' }, kt('Compatible avec Kybernos ', 'Works with Kybernos ') + (charge.maint && charge.maint.global ? charge.maint.global : '')) : null)

        // What waits for the hover: the module's own Settings page (when it has one and it is there), and its page here.
        const actionsSurvol = (m, p) => {
          const direct = p.etat === 'active' && celluleReglages(m.id) !== null
          return h('div', { className: 'kbsu-acts' },
            direct ? h('button', { type: 'button', className: 'kbsu-act', 'data-kb': 'suite-reglages', title: kt('Ouvrir la page de réglages de ce module', 'Open this module’s Settings page'), onClick: () => ouvrirReglages(m.id) }, ic('plug'), kt('Ouvrir les réglages', 'Open settings')) : null,
            h('button', { type: 'button', className: 'kbsu-act', 'data-kb': 'suite-fiche-btn', onClick: () => { setDetail(m.id); setOngletFiche('description') } }, kt('Détails', 'Details')))
        }
        /** What the last press answered, else why an ability's switch cannot go on. */
        const ligneNote = (m) => {
          const texte = notes[m.id] || (m.outil !== undefined && m.outil !== 'indispo' && m.bloque ? kt(m.bloque[0], m.bloque[1]) : '')
          return texte ? h('p', { className: 'kbsu-note', role: 'status' }, texte) : null
        }
        const carte = (m, vedette) => {
          const p = cardParts(m, false)
          const version = m.outil !== undefined ? '' : ' · v' + (p.bundle !== null && typeof p.bundle.version === 'string' ? p.bundle.version : m.version)
          return h('article', { key: m.id, className: 'kbsu-card' + (vedette ? ' kbsu-vedette' : '') + (p.estOuvert ? ' open' : '') + (p.etat === 'safe' ? ' dim' : '') + (p.etat === 'experimental' ? ' exp' : ''), 'data-kb': 'suite-card', 'data-id': m.id, 'data-etat': p.etat, tabIndex: 0, 'aria-label': titreDe(m) + ', ' + kt('ouvrir sa page', 'open its page'), onClick: ouvrirFiche(m.id), onKeyDown: clavierFiche(m.id) },
            h('div', { className: 'kbsu-top' }, artwork(m, p.fam, vedette ? 'mid' : 'card'), h('div', { className: 'kbsu-name' },
              vedette && m.accroche ? h('div', { className: 'kbsu-tag' }, kt(m.accroche.fr, m.accroche.en)) : null,
              h('b', null, titreDe(m)), h('small', { title: m.id }, kt('par Kybernos', 'by Kybernos') + version))),
            h('p', { className: 'kbsu-promise' }, vedette && m.description ? kt(m.description.fr, m.description.en) : kt(m.promesse.fr, m.promesse.en)),
            h('div', { className: 'kbsu-badges' }, chipFamille(p.fam), chipEtape(m), m.socle ? h('span', { className: 'kbsu-b' }, kt('Toujours actif', 'Always on')) : null, chipCompat(false)),
            ligneNote(m),
            h('div', { className: 'kbsu-foot' }, p.statut, p.install, actionsSurvol(m, p), p.reglages !== null || p.sw !== null ? h('span', { className: 'kbsu-right' }, p.reglages, p.sw) : null),
            p.estOuvert ? h('div', { className: 'kbsu-cfg', 'data-kb': 'suite-config' }, h(p.comp, { key: m.nom })) : null)
        }

        // ── A group (Kybernos Essentials): one card for its members, opened into their own list. Each member keeps its card and its switch there.
        const actifsDuGroupe = (membres) => membres.filter((m) => etatCarte({ module: m, bundle: installes.get(m.nom) || null, occupe: false, enAttente: false, securite: safe }) === 'active').length
        const ouvrirGroupe = (id) => { setGroupeOuvert(id); setOuvert(null); setResume('') }
        const partsGroupe = (e) => {
          const g = e.groupe
          const fam = suite.catalogue.familles.find((f) => f.id === g.famille) || { icone: 'box' }
          const n = actifsDuGroupe(e.membres)
          const clavier = (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === ev.currentTarget) { ev.preventDefault(); ouvrirGroupe(g.id) } }
          return {
            g, fam, clavier,
            attrs: { 'data-id': g.id, 'data-etat': n > 0 ? 'active' : 'off', tabIndex: 0, 'aria-label': g.titre + ', ' + kt('ouvrir le groupe', 'open the group'), onClick: () => ouvrirGroupe(g.id), onKeyDown: clavier },
            art: { id: 'groupe:' + g.id, glyphe: g.glyphe },
            compte: h('span', { className: 'kbsu-st' + (n > 0 ? ' ok' : ''), 'data-kb': 'suite-groupe-compte' }, n > 0 ? ic('check') : null, n + kt(' sur ', ' of ') + e.membres.length + kt(' actives', ' on')),
            bouton: h('button', { type: 'button', className: 'kbsu-btn sm', 'data-kb': 'suite-groupe-ouvrir', onClick: (ev) => { ev.stopPropagation(); ouvrirGroupe(g.id) } }, kt('Voir les fonctions', 'See the functions'))
          }
        }
        const carteGroupe = (e) => {
          const p = partsGroupe(e)
          return h('article', { key: 'groupe:' + p.g.id, className: 'kbsu-card kbsu-groupe', 'data-kb': 'suite-groupe', ...p.attrs },
            h('div', { className: 'kbsu-top' }, artwork(p.art, p.fam, 'card'), h('div', { className: 'kbsu-name' }, h('b', null, p.g.titre), h('small', null, kt('par Kybernos · ', 'by Kybernos · ') + e.membres.length + kt(' fonctions', ' functions')))),
            h('p', { className: 'kbsu-promise' }, kt(p.g.promesse.fr, p.g.promesse.en)),
            h('div', { className: 'kbsu-badges' }, chipFamille(p.fam)),
            h('div', { className: 'kbsu-foot' }, p.compte, h('span', { className: 'kbsu-right' }, p.bouton)))
        }
        const rowGroupe = (e) => {
          const p = partsGroupe(e)
          return h('li', { key: 'groupe:' + p.g.id, className: 'kbsu-row kbsu-groupe', 'data-kb': 'suite-groupe', ...p.attrs },
            h('div', { className: 'kbsu-rowmain' },
              h('span', { className: 'kbsu-grip', 'aria-hidden': 'true' }),
              artwork(p.art, p.fam, ''),
              h('div', { className: 'kbsu-rowname' }, h('b', null, p.g.titre), h('span', { className: 'kbsu-promise', title: kt(p.g.promesse.fr, p.g.promesse.en) }, kt(p.g.promesse.fr, p.g.promesse.en))),
              h('span', { className: 'kbsu-famcol' }, h('span', { className: 'kbsu-b kbsu-famtag' }, kt(p.fam.fr, p.fam.en))),
              p.compte,
              h('span', { className: 'kbsu-right kbsu-rowact' }, p.bouton),
              h('span', { className: 'kbsu-mv' })))
        }

        // ── The module's own page: header, what it does, compatibility, details. Nothing on it that the catalogue does not say.
        const tailleTexte = (ko) => (typeof ko !== 'number' ? '—' : (ko >= 1000 ? (ko / 1000).toFixed(1) + ' MB' : ko + ' KB'))
        const fiche = (m) => {
          const p = cardParts(m, false)
          const installee = p.bundle !== null && typeof p.bundle.version === 'string' ? p.bundle.version : null
          const compatLue = charge.maint && charge.maint.compat ? charge.maint.compat : null
          const dsh = charge.maint && charge.maint.global ? charge.maint.global : '—'
          const accroche = m.accroche ? kt(m.accroche.fr, m.accroche.en) : kt(m.promesse.fr, m.promesse.en)
          const texte = m.description ? kt(m.description.fr, m.description.en) : kt(m.promesse.fr, m.promesse.en)
          const onglet = (id, libelle) => h('button', { key: id, type: 'button', role: 'tab', 'aria-selected': ongletFiche === id ? 'true' : 'false', 'data-kb': 'suite-onglet-' + id, onClick: () => setOngletFiche(id) }, libelle)
          const corps = ongletFiche === 'compat' && m.outil === undefined
            ? h('div', { className: 'kbsu-body' },
              h('dl', { className: 'kbsu-dl' },
                h('dt', null, kt('Ton Kybernos', 'Your Kybernos')), h('dd', null, dsh),
                h('dt', null, kt('Zone testée', 'Tested range')), h('dd', null, compatLue !== null ? (compatLue.min || '?') + kt(' à ', ' to ') + (compatLue.max || '?') : kt('inconnue', 'unknown')),
                h('dt', null, kt('Verdict', 'Verdict')), h('dd', null, verdict === 'ok' ? h('span', { className: 'kbsu-chip ok' }, kt('Compatible', 'Works with your Kybernos')) : verdict === 'hors' ? chipCompat(true) : kt('Inconnu', 'Unknown'))),
              h('p', null, kt('Cette zone est celle de toute la suite : elle vient du contrat de compatibilité que le testeur applique à chaque installation et mise à jour.', 'This range is the whole suite’s: it comes from the compatibility contract the check applies to every install and update.')))
            : h('div', { className: 'kbsu-body', style: { '--c': p.fam.couleur } },
              h('p', null, texte),
              Array.isArray(m.points) && m.points.length > 0 ? h('div', null, h('h5', { style: { marginBottom: 10 } }, kt('Ce que ça fait', 'What it does')), h('ul', { className: 'kbsu-ticks' }, m.points.map((pt, i) => h('li', { key: i }, kt(pt.fr, pt.en))))) : null,
              m.bon ? h('p', { className: 'kbsu-good' }, kt(m.bon.fr, m.bon.en)) : null,
              m.id === 'browser-use' ? h(SitesAutorises, null) : null,
              m.aide !== undefined && m.aide !== null ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 }, 'data-kb': 'suite-aide' },
                h('div', null, h('h5', { style: { marginBottom: 10 } }, kt('Comment l’utiliser', 'How to use it')), h('ol', { className: 'kbsu-steps' }, m.aide.steps.map((st, i) => h('li', { key: i }, kt(st.fr, st.en))))),
                h('p', { className: 'kbsu-where' }, h('b', null, kt('Où le trouver : ', 'Where to find it: ')), kt(m.aide.where.fr, m.aide.where.en)),
                m.aide.good ? h('p', { className: 'kbsu-good' }, kt(m.aide.good.fr, m.aide.good.en)) : null,
                adresseAide(m.aide.url, rawLang()) !== null ? h('p', { className: 'kbsu-where' }, h('a', { className: 'kbhp-link', 'data-kb': 'suite-aide-link', href: adresseAide(m.aide.url, rawLang()), target: '_blank', rel: 'noopener noreferrer' }, kt('Lire l’article', 'Read the article'), ' ↗')) : null) : null,
              Array.isArray(m.notes) && m.notes.length > 0 ? h('div', null, h('h5', { style: { marginBottom: 10 } }, kt('Nouveautés de la version ', 'What’s new in ') + m.version), h('ul', { className: 'kbsu-ticks' }, m.notes.map((nt, i) => h('li', { key: i }, kt(nt.fr, nt.en))))) : null,
              m.socle ? h('p', { className: 'kbsu-st' }, kt('Fait partie du socle : il est livré sur chaque poste et ne s’éteint pas.', 'Part of the base: it ships on every machine and cannot be switched off.')) : null,
              m.experimental ? h('p', { className: 'kbsu-st', 'data-kb': 'suite-experimental-note' }, kt('Expérimental : encore en développement. Un développeur l’allume par commande (docs/dev/plugins-in-development.md) ; cette page ne le fait pas.', 'Experimental: still in development. A developer switches it on by command (docs/dev/plugins-in-development.md); this page does not.')) : null)
          return h('div', { className: 'kbsu-fiche' + (p.etat === 'experimental' ? ' exp' : ''), 'data-kb': 'suite-fiche', 'data-id': m.id, style: { display: 'flex', flexDirection: 'column', gap: 14 } },
            h('div', { className: 'kbsu-crumb' }, h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'suite-retour', onClick: () => setDetail(null) }, ic('back'), 'Kybernos Suite'), h('span', null, '/'), h('span', null, titreDe(m))),
            h('section', { className: 'kbsu-hero' }, artwork(m, p.fam, 'big'),
              h('div', { className: 'kbsu-htitle' }, h('h4', null, titreDe(m)), h('p', null, accroche), h('div', { className: 'kbsu-badges' }, chipFamille(p.fam), chipEtape(m), p.statut, chipCompat(true))),
              h('div', { className: 'kbsu-hact' }, p.install, p.reglages, p.etat === 'active' && celluleReglages(m.id) !== null ? h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'suite-reglages', onClick: () => ouvrirReglages(m.id) }, ic('plug'), kt('Ouvrir les réglages', 'Open settings')) : null, p.sw)),
            ligneNote(m),
            p.estOuvert ? h('div', { className: 'kbsu-cfg', 'data-kb': 'suite-config' }, h(p.comp, { key: m.nom })) : null,
            h('div', { className: 'kbsu-cols' },
              h('main', { className: 'kbsu-panel' }, h('div', { className: 'kbsu-tabs', role: 'tablist' }, onglet('description', kt('Description', 'Description')), m.outil !== undefined ? null : onglet('compat', kt('Compatibilité', 'Compatibility'))), corps),
              h('aside', { className: 'kbsu-panel kbsu-side' }, h('b', null, kt('Détails', 'Details')),
                h('dl', { className: 'kbsu-dl' },
                  m.outil !== undefined ? null : h('dt', null, 'Version'), m.outil !== undefined ? null : h('dd', null, installee !== null && m.version !== undefined && comparerVersions(installee, m.version) < 0 ? installee + ' → ' + m.version : (installee || m.version)),
                  h('dt', null, kt('Famille', 'Family')), h('dd', null, kt(p.fam.fr, p.fam.en)),
                  m.outil !== undefined ? null : h('dt', null, kt('Poids', 'Size')), m.outil !== undefined ? null : h('dd', null, tailleTexte(m.poids_ko)),
                  h('dt', null, 'Id'), h('dd', null, h('code', null, m.id)),
                  // Batch 5 item 12: the module's own Settings page, from its page here (when it has one and it is switched on).
                  p.etat === 'active' && celluleReglages(m.id) !== null ? h('dt', null, kt('Réglages', 'Settings')) : null,
                  p.etat === 'active' && celluleReglages(m.id) !== null ? h('dd', null, h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'suite-reglages-detail', title: kt('Ouvrir sa page de réglages', 'Open its Settings page'), onClick: () => ouvrirReglages(m.id) }, kt('Ouvrir', 'Open') + ' →')) : null,
                  h('dt', null, 'Source'), h('dd', null, m.outil !== undefined ? kt('Une capacité du moteur de Kybernos', 'An ability of Kybernos’ engine') : signe(m, suite.catalogue.source) ? kt('Catalogue signé', 'Signed catalogue') : kt('Catalogue livré avec la suite', 'Catalogue shipped with the suite'))))))
        }

        // ── Reordering (list view). The order is saved after every change, in this browser only.
        const visibleIds = entrees.filter((e) => !estGroupe(e)).map((m) => m.id)
        const saveOrder = (next, id) => {
          setOrder(next)
          setOrderSaved(writeOrder(browserStore(), storableOrder(modules, next)))
          const shown = next.filter((x) => visibleIds.indexOf(x) >= 0)
          setAnnounce(kt('« ' + id + ' » : position ' + (shown.indexOf(id) + 1) + ' sur ' + shown.length, '“' + id + '” moved to position ' + (shown.indexOf(id) + 1) + ' of ' + shown.length))
        }
        const moveRow = (id, step) => {
          const next = moveBy(fullOrder, visibleIds, id, step)
          if (sameIds(next, fullOrder)) return
          refocus.current = { id, dir: step < 0 ? 'up' : 'down' }
          saveOrder(next, id)
        }
        const resetOrder = () => {
          setOrder([]); setOrderSaved(true); writeOrder(browserStore(), null)
          setAnnounce(kt('Ordre par défaut rétabli', 'Default order restored'))
        }
        const chooseView = (v) => { setView(v); writeView(browserStore(), v) }

        // HTML5 drag and drop. The drag starts on the row (when its settings are closed) or on
        // its grip; the drop target is another row, and the pointer's half of that row says
        // whether the dragged row lands before or after it (the orange line shows it).
        const dragEnd = () => { dragRef.current = null; setDragId(null); setDropAt(null) }
        const dropBefore = (e) => { const main = e.currentTarget.firstElementChild || e.currentTarget; const r = main.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 }
        const rowDragStart = (e, id) => {
          // A draggable element inside an open settings panel is not ours.
          if (e.target !== e.currentTarget && !(e.target.dataset && e.target.dataset.kb === 'suite-grip')) return
          dragRef.current = id
          try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id) } catch (er) { /* some browsers refuse */ }
          try { e.dataTransfer.setDragImage(e.currentTarget, 16, 16) } catch (er) { /* default ghost */ }
          // Styling the source in the same tick would also fade the drag image.
          setTimeout(() => { if (dragRef.current === id) setDragId(id) }, 0)
        }
        const rowDragOver = (e, id) => {
          if (dragRef.current === null) return
          e.preventDefault()
          try { e.dataTransfer.dropEffect = 'move' } catch (er) { /* ignore */ }
          const before = dropBefore(e)
          const next = id === dragRef.current ? null : { id, before }
          setDropAt((d) => ((d === null && next === null) || (d !== null && next !== null && d.id === next.id && d.before === next.before) ? d : next))
        }
        const rowDragLeave = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropAt(null) }
        const rowDrop = (e, id) => {
          const src = dragRef.current
          if (src === null) return
          e.preventDefault()
          const before = dropBefore(e)
          dragEnd()
          const next = moveTo(fullOrder, src, id, before)
          if (!sameIds(next, fullOrder)) saveOrder(next, src)
        }

        const row = (m, i, n) => {
          const p = cardParts(m, true)
          const cls = 'kbsu-row' + (p.estOuvert ? ' open' : '') + (p.etat === 'safe' ? ' dim' : '') + (p.etat === 'experimental' ? ' exp' : '') + (dragId === m.id ? ' dragging' : '') + (dropAt !== null && dropAt.id === m.id ? (dropAt.before ? ' drop-before' : ' drop-after') : '')
          return h('li', { key: m.id, className: cls, 'data-kb': 'suite-row', 'data-id': m.id, 'data-etat': p.etat, draggable: !p.estOuvert, tabIndex: 0, 'aria-label': titreDe(m) + ', ' + kt('ouvrir sa page', 'open its page'), onClick: ouvrirFiche(m.id), onKeyDown: clavierFiche(m.id), onDragStart: (e) => rowDragStart(e, m.id), onDragOver: (e) => rowDragOver(e, m.id), onDragLeave: rowDragLeave, onDrop: (e) => rowDrop(e, m.id), onDragEnd: dragEnd },
            h('div', { className: 'kbsu-rowmain' },
              h('span', { className: 'kbsu-grip', draggable: true, 'data-kb': 'suite-grip', 'aria-hidden': 'true', title: kt('Glisser pour réordonner', 'Drag to reorder') }, ic('grip')),
              artwork(m, p.fam, ''),
              h('div', { className: 'kbsu-rowname' }, h('b', { title: m.id }, titreDe(m), chipEtape(m)), h('span', { className: 'kbsu-promise', title: kt(m.promesse.fr, m.promesse.en) }, kt(m.promesse.fr, m.promesse.en))),
              h('span', { className: 'kbsu-famcol' }, h('span', { className: 'kbsu-b kbsu-famtag', title: p.fam.fr ? kt(p.fam.fr, p.fam.en) : undefined }, p.fam.fr ? kt(p.fam.fr, p.fam.en) : '')),
              p.statut,
              h('span', { className: 'kbsu-right kbsu-rowact' }, p.install, p.reglages, p.etat === 'active' && celluleReglages(m.id) !== null ? h('button', { type: 'button', className: 'kbsu-act kbsu-rowacts', 'data-kb': 'suite-reglages', title: kt('Ouvrir la page de réglages de ce module', 'Open this module’s Settings page'), onClick: () => ouvrirReglages(m.id) }, ic('plug'), kt('Ouvrir les réglages', 'Open settings')) : null, p.sw),
              h('span', { className: 'kbsu-mv' },
                h('button', { type: 'button', className: 'kbsu-ib', 'data-kb': 'suite-up', disabled: i === 0, 'aria-label': kt('Monter ', 'Move up ') + titreDe(m), title: kt('Monter', 'Move up'), onClick: () => moveRow(m.id, -1) }, ic('up')),
                h('button', { type: 'button', className: 'kbsu-ib', 'data-kb': 'suite-down', disabled: i === n - 1, 'aria-label': kt('Descendre ', 'Move down ') + titreDe(m), title: kt('Descendre', 'Move down'), onClick: () => moveRow(m.id, 1) }, ic('down')))),
            ligneNote(m),
            p.estOuvert ? h('div', { className: 'kbsu-cfg', 'data-kb': 'suite-config' }, h(p.comp, { key: m.nom })) : null)
        }

        const familleBtn = (id, libelle, couleur) => h('button', { key: id || 'all', type: 'button', className: 'kbsu-fb', 'data-kb': 'suite-fam-' + (id || 'all'), 'aria-pressed': famille === id ? 'true' : 'false', onClick: () => { setFamille(id); setResume('') } }, couleur ? h('i', { style: { '--c': couleur } }) : null, libelle)
        const segment = (id, libelle, n) => h('button', { key: id, type: 'button', 'aria-pressed': filtre === id ? 'true' : 'false', onClick: () => { setFiltre(id); setResume('') } }, libelle, h('span', { className: 'c' }, n))
        const dshVersion = charge.maint && charge.maint.global ? charge.maint.global : null

        const viewButton = (id, libelle, court, icone) => h('button', { key: id, type: 'button', 'data-kb': 'suite-view-' + id, 'aria-pressed': view === id ? 'true' : 'false', 'aria-label': libelle, title: libelle, onClick: () => chooseView(id) }, ic(icone), court)
        const clearSearch = () => { setRequete(''); setResume(''); try { if (searchRef.current !== null) searchRef.current.focus() } catch (e) { /* focus is a courtesy */ } }
        const rechercheActive = String(requete || '').trim() !== ''
        const resultCount = rechercheActive && !enPlugins
          ? (visibles.length === 0 ? kt('Aucun module ne correspond.', 'No module matches.') : visibles.length === 1 ? kt('1 module trouvé', '1 module found') : kt(visibles.length + ' modules trouvés', visibles.length + ' modules found'))
          : null
        const aucun = h('div', { className: 'kbsu-empty kbsu-search-empty', 'data-kb': 'suite-empty' },
          kt('Aucun module ne correspond.', 'No module matches.'),
          rechercheActive ? h('button', { type: 'button', className: 'kbsu-btn sm', 'data-kb': 'suite-empty-clear', onClick: clearSearch }, kt('Effacer la recherche', 'Clear search')) : null)
        const orderLine = custom ? (orderSaved ? kt('Ordre personnalisé, enregistré dans ce navigateur', 'Custom order, saved in this browser') : kt('Ordre personnalisé, non enregistré (stockage du navigateur indisponible)', 'Custom order, not saved (browser storage unavailable)')) : kt('Ordre par défaut', 'Default order')

        // The page's description lives in its « ? » card (the loading skeleton above has no button, so it keeps the line).
        const suiteLead = pluginsPage ? kt('Les plugins faits par d’autres, et l’ajout d’un plugin. Les réglages des plugins intégrés, les plugins expérimentaux et les index : « Plugins intégrés ».', 'Plugins made by other people, and adding one. Built-in plugin settings, experimental plugins and plugin indexes: “Native manager”.') : kt('Les modules Kybernos de ce poste. Active, installe ou ouvre les paramètres sans quitter les Réglages.', 'The Kybernos modules on this machine. Switch, install or open settings without leaving Settings.')
        return h('div', { className: 'kbsu', 'data-kb': 'suite', ref: rootRef },
          detail !== null ? null : h('div', { className: 'kbsu-head' },
            h('div', null, pageHead({ id: 'kybernos-hub', lead: suiteLead, title: pluginsPage ? 'Plugins' : 'Kybernos Suite' }), typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? null : h('p', null, suiteLead)),
            h('div', { className: 'kbsu-headr' },
              h('span', { className: 'kbsu-right' },
                enPlugins ? h('button', { type: 'button', className: 'kbsu-btn accent', 'data-kb': 'plugins-add', onClick: () => setDlg({ type: 'ajout' }) }, ic('plug'), kt('Ajouter un plugin', 'Add a plugin'), h('span', { 'aria-hidden': 'true', style: { opacity: 0.6 } }, '▾')) : null,
                ouvrirGestionnaire !== null ? h('button', { type: 'button', className: 'kbsu-btn ghost', 'data-kb': 'suite-native', onClick: ouvrirGestionnaire }, ic('plug'), kt('Plugins intégrés', 'Built-in plugins')) : null,
                h('button', { type: 'button', className: 'kbsu-btn', 'data-kb': 'suite-verifier', disabled: verifie, onClick: verifier }, ic('refresh', verifie ? 'spin' : ''), verifie ? kt('Vérification…', 'Checking…') : kt('Rechercher des mises à jour', 'Check for updates'))),
              h('div', { className: 'kbsu-meta' },
                dshVersion !== null ? h('span', null, h('span', { className: 'kbsu-dot' + (horsZone ? ' warn' : '') }), 'Kybernos ' + dshVersion + (horsZone ? kt(' · version pas encore vérifiée', ' · version not checked yet') : kt(' · version vérifiée', ' · checked version'))) : null,
                h('span', { 'data-kb': 'suite-source' }, suite.catalogue.source === 'signe' && suite.catalogue.suite ? kt('Catalogue signé · suite ', 'Signed catalogue · suite ') + suite.catalogue.suite.version + ' · ' + String(suite.catalogue.suite.publieLe || '').slice(0, 10) : kt('Catalogue livré avec la suite', 'Catalogue shipped with the suite'))))),
          safe ? h('div', { className: 'kbsu-banner', role: 'status' }, h('strong', null, ic('alert'), kt('Mode sans échec actif : seul le socle est chargé.', 'Safe mode is on: only the base is loaded.')), h('span', null, kt('Pour en sortir : ', 'To leave it: '), h('code', null, 'node scripts/dsh-lifecycle.mjs safe-mode off'))) : null,
          (!safe && reco.mode === 'safe-recommande') ? h('div', { className: 'kbsu-banner', role: 'status' }, h('strong', null, ic('alert'), kt('Plusieurs démarrages récents ont échoué.', 'Several recent boots failed.')), h('span', null, String(reco.raison || ''), ' ', h('code', null, 'node scripts/dsh-lifecycle.mjs safe-mode status'))) : null,
          suite.distant && suite.distant.plusRecent === true && (tacheMaj === null || tacheMaj.etat === 'echec') ? h('div', { className: 'kbsu-relance', role: 'status', 'data-kb': 'suite-maj' },
            h('span', null, h('b', null, kt('La suite ' + suite.distant.suite + ' est disponible. ', 'Suite ' + suite.distant.suite + ' is available. ')), (() => { const r = raisonMiseAJour(suite.distant); return r === null ? kt('Elle met à jour tous les modules en une fois ; un seul redémarrage de Kybernos.', 'It updates every module at once; Kybernos restarts once.') : kt(r[0], r[1]) })()),
            raisonMiseAJour(suite.distant) !== null ? null
              : confirmerMaj ? h('span', { className: 'kbsu-right' }, h('span', { className: 'kbsu-st warn' }, kt('Archive vérifiée par empreinte signée, installation avec photo de sécurité et retour arrière automatique.', 'Archive checked against a signed digest, installed with a safety snapshot and automatic rollback.')),
                h('button', { type: 'button', className: 'kbsu-btn sm accent', 'data-kb': 'suite-maj-go', onClick: mettreAJourSuite }, kt('Mettre à jour la suite', 'Update the suite')),
                h('button', { type: 'button', className: 'kbsu-btn sm ghost', onClick: () => setConfirmerMaj(false) }, kt('Annuler', 'Cancel')))
                : h('button', { type: 'button', className: 'kbsu-btn sm accent', 'data-kb': 'suite-maj-ask', onClick: () => setConfirmerMaj(true) }, kt('Mettre à jour la suite', 'Update the suite')),
            tacheMaj !== null && tacheMaj.etat === 'echec' ? h('span', { className: 'kbsu-st bad', role: 'alert' }, (() => { const m = messageMiseAJour(tacheMaj); return m === null ? '' : kt(m[0], m[1]) })()) : null) : null,
          tacheMaj !== null && tacheMaj.etat !== 'echec' && tacheMaj.etat !== 'termine' ? h('div', { className: 'kbsu-relance', role: 'status', 'data-kb': 'suite-maj-en-cours' }, h('span', { className: 'kbsu-st' }, ic('refresh', 'spin'), (() => { const m = messageMiseAJour(tacheMaj); return m === null ? '' : kt(m[0], m[1]) })())) : null,
          nbEnAttente > 0 ? h('div', { className: 'kbsu-relance', role: 'status' },
            h('span', null, h('b', null, nbEnAttente + (nbEnAttente > 1 ? kt(' changements en attente. ', ' changes pending. ') : kt(' changement en attente. ', ' change pending. '))), enAttente.__suite === true ? kt('La suite est installée. Relance Kybernos pour l’activer.', 'The suite is installed. Restart Kybernos to turn it on.') : Object.keys(enAttente).some((k) => k.indexOf('eteint:') === 0) ? kt('Relance Kybernos pour appliquer.', 'Restart Kybernos to apply.') : kt('Relance Kybernos pour les activer.', 'Restart Kybernos to turn them on.')),
            relance === 'running' ? h('span', { className: 'kbsu-st' }, ic('refresh', 'spin'), kt('Relance en cours… la page va se recharger.', 'Restarting… the page will reload.'))
              : confirmerRelance ? h('span', { className: 'kbsu-right' }, h('span', { className: 'kbsu-st warn' }, kt('Les sessions en cours seront interrompues, puis reprises.', 'Running sessions will be interrupted, then resumed.')),
                h('button', { type: 'button', className: 'kbsu-btn sm accent', onClick: relancer }, kt('Relancer maintenant', 'Restart now')),
                h('button', { type: 'button', className: 'kbsu-btn sm ghost', onClick: () => setConfirmerRelance(false) }, kt('Annuler', 'Cancel')))
                : h('button', { type: 'button', className: 'kbsu-btn sm accent', onClick: () => setConfirmerRelance(true) }, kt('Relancer Kybernos', 'Restart Kybernos')),
            relance === 'busy' ? h('span', { className: 'kbsu-st bad', role: 'alert', 'data-kb': 'suite-relance-occupee' }, kt('Une installation est en cours : attends qu’elle se termine avant de relancer Kybernos.', 'An installation is running: wait until it ends before restarting Kybernos.')) : null,
            relance === 'error' ? h('span', { className: 'kbsu-st bad' }, kt('Relance impossible depuis ici : arrête « dsh web » dans ton terminal, puis relance-le.', 'Cannot restart from here: stop “dsh web” in your terminal, then start it again.')) : null) : null,
          pluginsPage && registre === null ? h('div', { className: 'kbsu-banner', role: 'status', 'data-kb': 'plugins-unavailable' }, h('strong', null, ic('alert'), kt('Liste des plugins indisponible.', 'Plugin list unavailable.')), h('span', null, kt('Voici les modules de la Suite en attendant.', 'The Suite’s own modules are shown instead.'))) : null,
          (mgr === null || bundlesIndispo) ? h('div', { className: 'kbsu-banner', role: 'status', 'data-kb': 'suite-mgr-unavailable' }, h('strong', null, ic('alert'), kt('Gestionnaire de plugins indisponible.', 'Plugin manager unavailable.')), h('span', null, kt('Le catalogue s’affiche, mais l’état installé et les interrupteurs ne sont pas disponibles sur cette version de Kybernos.', 'The catalogue shows, but installed state and switches are unavailable on this Kybernos version.'))) : null,
          detail !== null || groupeVu !== null ? null : h('div', { className: 'kbsu-bar' },
            // The Plugins page is one list: the module filters belong to the Suite's page (they were the same bar on both).
            pluginsPage && enPlugins ? null : h('div', { className: 'kbsu-seg', role: 'group', 'aria-label': kt('Filtre', 'Filter') },
              segment('featured', kt('À la une', 'Featured'), nbVedettes), segment('all', kt('Tous', 'All'), vus.length), segment('installed', kt('Installés', 'Installed'), nbInstalles), segment('available', kt('Disponibles', 'Available'), nbDisponibles), segment('updates', kt('Mises à jour', 'Updates'), nbMaj), registre !== null ? segment('plugins', 'Plugins', registre.plugins.length) : null),
            h('div', { className: 'kbsu-search', role: 'search', 'aria-label': enPlugins ? kt('Rechercher dans tes plugins', 'Search your plugins') : kt('Rechercher dans le catalogue', 'Search the catalogue') },
              ic('search'),
              h('input', { ref: searchRef, type: 'search', value: requete, 'data-kb': 'suite-search', autoComplete: 'off', spellCheck: false, enterKeyHint: 'search', placeholder: enPlugins ? kt('Rechercher dans tes plugins…', 'Search your plugins…') : kt('Rechercher un module…', 'Search a module…'), 'aria-label': enPlugins ? kt('Rechercher dans tes plugins', 'Search your plugins') : kt('Rechercher un module', 'Search a module'), onChange: (e) => { setRequete(e.target.value); setResume('') }, onKeyDown: (e) => { if (e.key === 'Escape' && requete !== '') { e.preventDefault(); e.stopPropagation(); clearSearch() } } }),
              requete !== '' ? h('button', { type: 'button', className: 'kbsu-clear', 'data-kb': 'suite-search-clear', 'aria-label': kt('Effacer la recherche', 'Clear search'), title: kt('Effacer la recherche', 'Clear search'), onMouseDown: (e) => e.preventDefault(), onClick: clearSearch }, h('span', { 'aria-hidden': 'true' }, '×')) : null),
            h('span', { className: 'kbsu-right' },
              filtre === 'featured' ? null : h('div', { className: 'kbsu-seg view', role: 'group', 'aria-label': kt('Affichage', 'View') },
                viewButton('grid', kt('Vue en grille', 'Grid view'), kt('Grille', 'Grid'), 'grid'), viewButton('list', kt('Vue en liste', 'List view'), kt('Liste', 'List'), 'list')),
              custom && !enPlugins ? h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'suite-order-reset', onClick: resetOrder }, ic('reset'), kt('Réinitialiser l’ordre', 'Reset order')) : null)),
          detail !== null || enPlugins || groupeVu !== null ? null : h('div', { className: 'kbsu-fams', role: 'group', 'aria-label': kt('Famille', 'Family') }, familleBtn('', kt('Toutes les familles', 'All families'), null), suite.catalogue.familles.map((f) => familleBtn(f.id, kt(f.fr, f.en), f.couleur))),
          detail !== null || groupeVu !== null ? null : (enPlugins ? h('div', { className: 'kbsu-subbar' },
            h('div', { className: 'kbsu-summary', role: 'status', 'aria-live': 'polite', 'data-kb': 'plugins-summary' }, cptPlugins.total + (cptPlugins.total === 1 ? kt(' plugin · ', ' plugin · ') : kt(' plugins · ', ' plugins · ')) + cptPlugins.actifs + kt(' actif(s) · des données seulement, aucun programme', ' on · data only, no program')),
            h('span', { className: 'kbsu-st' }, kt('Aucun ne peut empêcher Kybernos de démarrer.', 'None of them can stop Kybernos from starting.'))) : h('div', { className: 'kbsu-subbar' },
            h('div', { className: 'kbsu-summary', role: 'status', 'aria-live': 'polite', 'data-kb': 'suite-summary' }, resume || resultCount || (nbInstalles + kt(' installés · ', ' installed · ') + nbDisponibles + kt(' disponibles', ' available') + (nbVerrouillees > 0 ? ' · ' + nbVerrouillees + kt(' expérimentaux', ' experimental') : '') + (nbMaj > 0 ? ' · ' + nbMaj + kt(' mise(s) à jour', ' update(s)') : ''))),
            h('span', { className: 'kbsu-st' + (custom && !orderSaved ? ' warn' : ''), 'data-kb': 'suite-order-status' }, orderLine),
            nbTechniques > 0 ? h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'suite-tech-toggle', 'aria-pressed': techniques ? 'true' : 'false', onClick: basculerTechniques },
              techniques ? kt('Masquer les modules techniques', 'Hide technical modules') : kt('Afficher les modules techniques (', 'Show technical modules (') + nbTechniques + ')') : null)),
          h('div', { className: 'kbsu-sr', role: 'status', 'aria-live': 'polite' }, announce),
          detail === null && enPlugins ? h(Plugins.Liste, { registre, brouillons, installes, requete, vue: view, mgr, ouvrir: ouvrirPlugin, ouvrirDlg: setDlg, rechargerLe: recharger, relance: relancePlugin }) : null,
          groupeVu === null ? null : h('div', { className: 'kbsu-groupe-tete', 'data-kb': 'suite-groupe-vue', 'data-id': groupeVu.id, style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            h('div', { className: 'kbsu-crumb' }, h('button', { type: 'button', className: 'kbsu-btn ghost sm', 'data-kb': 'suite-groupe-retour', onClick: () => setGroupeOuvert(null) }, ic('back'), 'Kybernos Suite'), h('span', null, '/'), h('span', null, groupeVu.titre)),
            h('p', { className: 'kbsu-st' }, kt(groupeVu.promesse.fr, groupeVu.promesse.en))),
          detail !== null || enPlugins ? null : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 22 } }, view === 'list' && (filtre !== 'featured' || groupeVu !== null)
            ? (entrees.length > 0 ? h('ul', { className: 'kbsu-list', role: 'list', 'data-kb': 'suite-list' }, entrees.map((e) => estGroupe(e) ? rowGroupe(e) : row(e, visibleIds.indexOf(e.id), visibleIds.length))) : aucun)
            : (entrees.length > 0 ? h('div', { className: filtre === 'featured' && groupeVu === null ? 'kbsu-fgrid' : 'kbsu-grid', 'data-kb': 'suite-grid' }, entrees.map((e) => estGroupe(e) ? carteGroupe(e) : carte(e, filtre === 'featured' && groupeVu === null))) : aucun)),
          detail !== null && idPlugin !== null && registre !== null ? h(Plugins.Fiche, { page: pluginsPage ? 'Plugins' : 'Kybernos Suite', id: idPlugin, registre, installes, mgr, retour: () => setDetail(null), ouvrirDlg: setDlg, rechargerLe: recharger, relance: relancePlugin }) : null,
          detail !== null && idPlugin === null && modules.some((m) => m.id === detail) ? fiche(modules.filter((m) => m.id === detail)[0]) : null,
          // A link to something this copy does not have: say so and give the way back, never an empty page (R21-PLG-11).
          detail !== null && (idPlugin !== null ? registre === null : !modules.some((m) => m.id === detail)) ? h('div', { className: 'kbsu-empty', role: 'status', 'data-kb': 'suite-introuvable' },
            h('p', null, kt('Cette page n’existe pas dans cette version de Kybernos.', 'This page does not exist in this version of Kybernos.')),
            h('button', { type: 'button', className: 'kbsu-btn', 'data-kb': 'suite-introuvable-retour', onClick: () => setDetail(null) }, ic('back'), 'Kybernos Suite')) : null,
          Plugins !== null && dlg !== null && registre !== null ? h(Plugins.Dialogues, { dlg, fermer: () => setDlg(null), mgr, registre, rechargerLe: recharger, relance: relancePlugin, ouvrirPlugin: ouvrirPluginParPaquet, ouvrirDlg: setDlg }) : null)
      }
      return Panneau
    }

    // ── « ? How it works », for every plugin page ─────────────────────────────────────────────────────────────────────
    // The help of each module is written once (packages/<dir>/help.json), shipped in the catalogue and shown on the module's page in
    // the Suite. This is the same text behind a button any plugin page can put in its header:
    //   window.__KB_HELP__ && h(window.__KB_HELP__.Help, { id: '<bundle folder>' })
    // It renders nothing when the module, or its help, is not known — a plugin never depends on it being there.
    const construireAide = (React) => {
      const h = React.createElement
      const cache = { map: null, pending: null }
      // The pages that draw an animation (Intro) register how to open it again: the card of their « ? How it works » button then
      // offers « Watch the animation », so a page that was closed, or seen once, can always be explained again.
      const intros = new Map()
      // A page whose animation is closed (or kept behind the « (i) », `auto: false`) also registers how to draw it: the card then shows the animation itself, under its title.
      const embeds = new Map()
      const lireAides = () => {
        if (cache.map !== null) return Promise.resolve(cache.map)
        if (cache.pending === null) {
          cache.pending = fetch('/kybernos-hub/suite', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => {
            const map = {}
            for (const m of (j !== null && typeof j === 'object' && Array.isArray(j.modules) ? j.modules : [])) if (m !== null && typeof m === 'object' && typeof m.id === 'string') map[m.id] = m
            cache.map = map
            return map
          }).catch(() => { cache.pending = null; return {} })
        }
        return cache.pending
      }
      // `action` ({ label, onClick }) is optional: a page that has something more to show than the text (an interactive guide) adds
      // a button at the bottom of the card. The card closes first, then the page does its thing.
      // `page` ({ id: 'kybernos-plugin', page: 'voice' }) asks for the card of one page of a bundle that owns several: the
      // card is `aide.pages[page]`, and when it is not there (an older catalogue) nothing is drawn rather than the bundle's
      // general help on the wrong page.
      // `lead` (optional; a string, or an array of strings for several paragraphs) is the page's own description, shown first in the card; `title` names the card when the bundle has none for the page.
      function Help ({ id, action, page, lead, title }) {
        const [open, setOpen] = React.useState(false)
        const [mod, setMod] = React.useState(null)
        const [side, setSide] = React.useState('end') // which edge of the button the card hangs from, so it stays on screen
        const wrap = React.useRef(null)
        const [shift, setShift] = React.useState(0) // how far a card hanging from the start edge is pulled back when the window is too narrow for either edge
        const dockX = React.useRef(0) // where a docked card starts, measured when it opens or when the window changes
        const [room, setRoom] = React.useState(0) // the card's max height (hauteurDeLaCarte), measured with its side
        const [lift, setLift] = React.useState(0) // how far a docked card rises above its button (leveeDeLaCarte)
        const pop = React.useRef(null)
        ;(React.useLayoutEffect || React.useEffect)(() => {
          if (!open || side !== 'dock' || pop.current === null || wrap.current === null) { if (lift !== 0) setLift(0); return }
          const l = leveeDeLaCarte(wrap.current.getBoundingClientRect().top, pop.current.scrollHeight, window.innerHeight)
          if (l !== lift) setLift(l)
        }, [open, side, room, mod])
        React.useEffect(() => {
          let off = false
          lireAides().then((map) => { if (!off) setMod(map[id] !== undefined ? map[id] : null) })
          return () => { off = true }
        }, [id])
        React.useEffect(() => {
          if (!open) return undefined
          // The Settings dialog closes on Escape with a capture listener of its own: this one runs first, in capture, and only
          // when the card is open, so Escape closes the card and leaves the page behind it alone.
          // Where the card goes: docked in the margin beside the page (wide window, the button of a page's row), else hanging from the button. Measured again when the
          // window is resized, so the card moves between the two as the room changes.
          const place = () => {
            if (wrap.current === null) return
            const r = wrap.current.getBoundingClientRect()
            const w = Math.min(420, window.innerWidth - 32)
            const rtl = document.documentElement.dir === 'rtl'
            const box = boiteVisible(wrap.current)
            const col = colonneDeLaPage(wrap.current)
            if (carteAmarree(col, box, rtl, window.innerWidth)) {
              // Distance from the button's start edge to the card's start edge: the card stands 28 px beyond the column, whatever the place of the button in it.
              dockX.current = Math.round(rtl ? (r.right - col.left) + CARTE_AMARREE.ecart : (col.right - r.left) + CARTE_AMARREE.ecart)
              setSide('dock')
              setRoom(hauteurDeLaCarte(r, 'dock', window.innerHeight))
            } else {
              // Hang from the end edge (toward the right) unless the card would run out of the window, or of the page that clips it, there.
              const cote = coteDeLaCarte(r, box, w, rtl)
              setShift(cote === 'start' ? decalageDeLaCarte(r, box, w, rtl) : 0)
              setSide(cote)
              setRoom(hauteurDeLaCarte(r, cote, window.innerHeight))
            }
          }
          place()
          const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
          // A docked card stays while the person uses the page it explains (that is its point): a click outside closes the hanging card only. Esc, ✕ and the button close both.
          const away = (e) => { if (wrap.current !== null && !wrap.current.contains(e.target) && wrap.current.querySelector('.kbhp-pop.dock') === null) setOpen(false) }
          window.addEventListener('keydown', esc, true)
          window.addEventListener('resize', place)
          document.addEventListener('mousedown', away)
          return () => { window.removeEventListener('keydown', esc, true); window.removeEventListener('resize', place); document.removeEventListener('mousedown', away) }
        }, [open])
        // A card of the bundle is shown whole. A page that gives a `lead` (its own one-line description, which it no longer draws under its title) gets its button and a card with that
        // line even when the bundle has no card for it, so the description never disappears; with neither, nothing is drawn (never the bundle's help on the wrong page).
        // Two paragraphs that open with the same words say the same thing in two wordings (the page's lead and the
        // bundle's « what » were written apart): the card keeps the first one only (AI Routing and Tools said it twice, 2026-12-11).
        const debut = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 6).join(' ')
        const vus = new Set()
        const leads = (Array.isArray(lead) ? lead : [lead]).filter((x) => typeof x === 'string' && x !== '').filter((x) => { const d = debut(x); if (vus.has(d)) return false; vus.add(d); return true })
        const hasLead = leads.length > 0
        const aide = mod !== null && mod.aide !== undefined && mod.aide !== null ? mod.aide : null
        const card = page === undefined ? null : (aide !== null && aide.pages != null && aide.pages[page] != null ? aide.pages[page] : undefined)
        const full = aide !== null && card !== undefined
        if (!full && !hasLead) return null
        const a = full ? (card === null ? aide : card) : { steps: [] }
        // The page's own title is already in the reader's language; the module's name in the catalogue is not (« AI Routing » on a French page, 2026-12-11).
        const titrePage = typeof title === 'string' && title !== '' ? title : null
        const titre = !full ? (titrePage || id) : (card === null ? (titrePage || mod.titre || id) : kt(card.title.fr, card.title.en))
        const key = page === undefined ? id : id + '-' + page
        // The foot of the card: the article of the help site (when the card has one), and the animation of the page (when it has one).
        const href = adresseAide(a.url, rawLang())
        const embed = embeds.get(key)
        const replay = typeof embed === 'function' ? undefined : intros.get(key)
        const foot = []
        if (href !== null) foot.push(h('a', { key: 'l', className: 'kbhp-link', 'data-kb': 'help-link', href, target: '_blank', rel: 'noopener noreferrer' }, kt('Lire l’article', 'Read the article'), ' ↗'))
        if (typeof replay === 'function') foot.push(h('button', { key: 'r', type: 'button', className: 'kbhp-replay', 'data-kb': 'help-replay', onClick: () => { setOpen(false); replay() } }, kt('Revoir l’animation', 'Watch the animation')))
        return h('span', { className: 'kbhp-wrap', ref: wrap, 'data-kb': 'help', 'data-id': id, 'data-page': page },
          h('button', { type: 'button', className: 'kbhp-btn', 'data-kb': 'help-button', 'data-id': id, 'data-page': page, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'kbhp-' + key, 'aria-label': kt('Comment ça marche', 'How it works'), title: kt('Comment ça marche', 'How it works'), onClick: () => setOpen(!open) },
            h('span', { className: 'kbhp-q', 'aria-hidden': 'true' }, infoGlyph())),
          open ? h('section', { className: 'kbhp-pop' + (side === 'start' ? ' start' : '') + (side === 'dock' ? ' dock' : ''), ref: pop, style: Object.assign(room > 0 ? { maxHeight: (room - (side === 'dock' ? lift : 0)) + 'px' } : {}, side === 'dock' ? { insetInlineStart: dockX.current + 'px', top: lift + 'px' } : (side === 'start' && shift !== 0 ? { insetInlineStart: shift + 'px' } : {})), id: 'kbhp-' + key, role: 'dialog', 'aria-label': titre + ' — ' + kt('Comment ça marche', 'How it works'), 'data-kb': 'help-panel' },
            h('button', { type: 'button', className: 'kbhp-x', 'aria-label': kt('Fermer', 'Close'), onClick: () => setOpen(false) }, '✕'),
            h('h4', null, titre),
            leads.map((x, i) => h('p', { key: 'lead' + i, className: 'kbhp-lead', 'data-kb': 'help-lead' }, x)),
            a.what != null && !vus.has(debut(kt(a.what.fr, a.what.en))) ? h('p', null, kt(a.what.fr, a.what.en)) : null,
            typeof embed === 'function' ? embed() : (Array.isArray(a.steps) && a.steps.length > 0 ? h('div', null, h('h5', null, kt('Comment l’utiliser', 'How to use it')), h('ol', { className: 'kbsu-steps' }, a.steps.map((st, i) => h('li', { key: i }, kt(st.fr, st.en))))) : null),
            a.where != null ? h('p', { className: 'kbsu-where' }, h('b', null, kt('Où le trouver : ', 'Where to find it: ')), kt(a.where.fr, a.where.en)) : null,
            a.good ? h('p', { className: 'kbsu-good' }, kt(a.good.fr, a.good.en)) : null,
            action != null && typeof action.onClick === 'function' ? h('button', { type: 'button', className: 'kbhp-act', 'data-kb': 'help-action', onClick: () => { setOpen(false); action.onClick() } }, action.label) : null,
            foot.length > 0 ? h('div', { className: 'kbhp-foot' }, foot) : null) : null)
      }

      // The animated help of a page: a small CSS mock of three steps that plays on a loop beside the steps themselves, which light up in
      // turn — the mechanism of the Language page, for any page. It opens the first time the page is visited, and a close (✕) is
      // remembered; see introOuverte. Everything on it is given by the page, already in its language:
      //   window.__KB_HELP__ && h(window.__KB_HELP__.Intro, { id: '<bundle folder>', title, caption, steps: [{ t, b } × 3],
      //     mock: { bar, rows: [other rows, up to 2], hot, states: [3], actions: [3], done } })
      // `id` is the key of the page's « ? How it works » card (the bundle folder, or `<folder>-<page>`). It draws nothing when the
      // call is incomplete. The animation is CSS only and stops under prefers-reduced-motion (the end of the story stays on screen).
      // The (i) of the help button: a ring, a dot and a stem, drawn on the 24 grid (stroke 1.75, round ends).
      const infoGlyph = () => h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', focusable: 'false' },
        h('circle', { cx: 12, cy: 12, r: 9.25 }), h('path', { d: 'M12 11v5' }), h('path', { d: 'M12 7.75h.01' }))
      function Intro ({ id, title, caption, steps, mock, auto }) {
        const key = typeof id === 'string' && id !== '' ? introKey(id) : null
        // `auto: false` = the page keeps its animation behind the « (i) » card (« Watch the animation ») and never opens it by itself.
        const [open, setOpen] = React.useState(() => auto !== false && key !== null && introOuverte(browserStore(), key, onPhone()))
        React.useEffect(() => {
          if (key === null) return undefined
          const reopen = () => setOpen(true)
          intros.set(id, reopen)
          return () => { if (intros.get(id) === reopen) intros.delete(id) }
        }, [id])
        React.useEffect(() => {
          if (open !== true || key === null) return undefined
          const t = setTimeout(() => {
            try { const store = browserStore(); if (store !== null && store.getItem(key) !== 'closed') store.setItem(key, 'seen') } catch (e) { /* storage unavailable: it simply opens again */ }
          }, INTRO_SEEN_MS)
          return () => clearTimeout(t)
        }, [open])
        const m = mock !== null && typeof mock === 'object' ? mock : null
        const complete = key !== null && m !== null && Array.isArray(steps) && steps.length === 3 && Array.isArray(m.states) && m.states.length === 3 && Array.isArray(m.actions) && m.actions.length === 3
        // While the animation is not on the page, the card of the (i) can draw it (see `embeds`).
        const embedded = React.useRef(null)
        embedded.current = () => (complete ? h('div', { className: 'kbhi-emb', 'data-kb': 'help-embed' }, mockNode(), h('div', { className: 'kbhi-h' }, title), stepsNode()) : null)
        React.useEffect(() => {
          if (!complete || open === true) return undefined
          const draw = () => embedded.current()
          embeds.set(id, draw)
          return () => { if (embeds.get(id) === draw) embeds.delete(id) }
        }, [id, complete, open])
        const close = () => {
          setOpen(false)
          try { const store = browserStore(); if (store !== null) store.setItem(key, 'closed') } catch (e) { /* storage unavailable: closed for now */ }
        }
        const others = m !== null && Array.isArray(m.rows) ? m.rows.slice(0, 2) : []
        const row = (name, i) => h('div', { key: 'r' + i, className: 'kbhi-mm-row r' + i }, h('span', { className: 'kbhi-mm-b' }, String(name).charAt(0).toUpperCase()), h('div', { className: 'kbhi-mm-i' }, h('span', { className: 'kbhi-mm-n' }, name)))
        const mockNode = () => (
          h('div', { className: 'kbhi-mm', role: 'img', 'aria-label': caption },
            h('div', { className: 'kbhi-mm-bar' }, h('span', null, m.bar), h('span', { className: 'kbhi-mm-tag', 'data-kb': 'help-intro-example' }, kt('Exemple', 'Example'))),
            others[0] !== undefined ? row(others[0], 0) : null,
            h('div', { className: 'kbhi-mm-row hot' }, h('span', { className: 'kbhi-mm-b' }, String(m.hot).charAt(0).toUpperCase()),
              h('div', { className: 'kbhi-mm-i' }, h('span', { className: 'kbhi-mm-n' }, m.hot),
                h('div', { className: 'kbhi-mm-st' }, h('span', { className: 't1' }, m.states[0]), h('span', { className: 't2' }, m.states[1]), h('span', { className: 't3' }, m.states[2])),
                // The progress bar sits under the text column, so it follows the width the buttons leave it.
                h('div', { className: 'kbhi-mm-track' }, h('i', { className: 'kbhi-mm-fill' }))),
              h('div', { className: 'kbhi-mm-acts' }, h('span', { className: 'kbhi-mm-go' }, m.actions[0]), h('span', { className: 'kbhi-mm-pa' }, m.actions[1]), h('span', { className: 'kbhi-mm-us' }, m.actions[2]), h('span', { className: 'kbhi-mm-done' }, m.done != null ? m.done : m.states[2]))),
            others[1] !== undefined ? row(others[1], 1) : null,
            h('div', { className: 'kbhi-mm-cur' })))
        const stepsNode = () => h('ol', { className: 'kbhi-steps' }, steps.map((st, i) => h('li', { key: i, className: 'kbhi-step s' + (i + 1) },
          h('b', { 'aria-hidden': 'true' }, String(i + 1)), h('div', null, h('div', { className: 'kbhi-step-t' }, st.t), h('div', { className: 'kbhi-step-b' }, st.b)))))
        if (open !== true || !complete) return null
        return h('section', { className: 'kbhi', 'data-kb': 'help-intro', 'data-id': id, 'aria-label': title },
          mockNode(),
          h('div', { className: 'kbhi-text' },
            h('div', { className: 'kbhi-h' }, title),
            stepsNode()),
          h('button', { type: 'button', className: 'kbhi-x', 'data-kb': 'help-intro-close', 'aria-label': kt('Fermer', 'Close'), title: kt('Fermer', 'Close'), onClick: close }, '✕'))
      }
      // The head of a page: its title in the one style of the page titles, and the page's « ? How it works » right after the text, on the same line
      // (a title that wraps keeps the button at its end). Every Settings page draws its title through it, so none has a size or a weight of its own:
      //   window.__KB_HELP__ && window.__KB_HELP__.Title ? h(window.__KB_HELP__.Title, { id: '<bundle folder>', page, lead, title: 'Theme' }) : h('h2', null, 'Theme')
      // `title` is the words of the title (and the name of the card), `as` the heading element (h2 by default), `className` a hook of the page (never a style); the rest is
      // what Help takes (`id`, `page`, `lead`, `action`). Without an `id` the title is drawn alone. `after` is a button of the page's own (the Language page opens its own panel)
      // that takes the place of the Suite's « ? », in the same spot.
      function Title ({ as, className, title, id, page, lead, action, after }) {
        return h('div', { className: 'kbhp-head', 'data-kb': 'page-head' },
          h(typeof as === 'string' && as !== '' ? as : 'h2', { className: 'kbhp-title' + (typeof className === 'string' && className !== '' ? ' ' + className : ''), 'data-kb': 'page-title' }, title),
          id !== undefined ? h(Help, { id, page, lead, title, action }) : (after !== undefined && after !== null ? h('span', { className: 'kbhp-tail' }, after) : null))
      }
      return { version: 1, actions: true, Help, Intro, Title }
    }

    // The component that draws the animation into the host of a native page (see findNativeHost): always mounted (shell overlay slot),
    // it draws nothing unless the open Settings page is one of them. A look costs three queries and runs once per frame at most.
    const construireNatifs = (React, ReactDOM, api) => {
      const h = React.createElement
      return function NativeIntros () {
        const [host, setHost] = React.useState(null)
        React.useEffect(() => {
          let frame = 0
          const look = () => { frame = 0; markEngineMenus(document); const next = findNativeHost(document); if (next !== null) plainNativeWords(document); setHost((cur) => (cur !== null && next !== null && cur.el === next.el && cur.head === next.head && cur.key === next.key ? cur : next)) }
          const later = () => { if (frame === 0) frame = window.requestAnimationFrame(look) }
          look()
          let obs = null
          try { obs = new MutationObserver(later); obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] }) } catch (e) { obs = null }
          return () => { if (obs !== null) obs.disconnect(); if (frame !== 0) window.cancelAnimationFrame(frame) }
        }, [])
        if (host === null) return null
        const c = nativeContent(host.key)
        if (c === null) return null
        // The « ? » goes inside the page's own title; the animation, when the page has one, in its host after the introduction. With no title to put the button in, it keeps its own row there.
        const button = h(api.Help, c.help)
        const hasIntro = c.intro !== undefined && c.intro !== null
        const inHead = host.head !== null && host.head !== undefined ? ReactDOM.createPortal(button, host.head, 'head') : null
        const inHost = host.el !== null && host.el !== undefined ? ReactDOM.createPortal(h('div', { className: 'kbni', 'data-kb': 'native-intro' }, inHead === null ? h('div', { className: 'kbni-row' }, button) : null, hasIntro ? h(api.Intro, c.intro) : null), host.el, 'host') : null
        return inHead !== null && inHost !== null ? [inHead, inHost] : (inHost !== null ? inHost : inHead)
      }
    }

    const monterSuite = (ctx, scope, require) => {
      try {
        const slots = scope.slots
        if (slots == null || typeof slots.inject !== 'function') return
        const React = typeof require === 'function' ? require('react') : null
        if (React == null) return
        let aide = null
        try { aide = construireAide(React); window.__KB_HELP__ = aide } catch (e) { /* the pages then simply have no help button */ }
        ctx.effect(() => { const s = document.createElement('style'); s.dataset.plugin = '@local/kybernos-hub'; s.textContent = CSS; document.head.appendChild(s); return () => s.remove() }, 'kybernos-hub: suite styles')
        let ReactDOM = null
        try { ReactDOM = typeof require === 'function' ? require('react-dom') : null } catch (e) { ReactDOM = null }
        const Panneau = construirePanneau(React, scope, ctx, ReactDOM)
        // The animation on the pages of DSH itself (Agent presets): a portal into a node made on the page, from an always-mounted overlay.
        try {
          if (aide !== null && ReactDOM !== null && typeof ReactDOM.createPortal === 'function') {
            const Natifs = construireNatifs(React, ReactDOM, aide)
            ctx.effect(() => slots.inject('shell.overlay', () => slots.register({ name: 'shell.overlay', id: 'kybernos-hub-native-intro', order: 40 }, Natifs)), 'kybernos-hub: animation on Kybernos pages')
          }
        } catch (e) { /* DSH's own pages simply get no animation */ }
        ctx.effect(() => slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'kybernos-suite', order: 29, label: 'Kybernos Suite' },
          () => React.createElement(Panneau))), 'kybernos-hub: suite section')
        // Settings › Plugins inside Settings (batch 5 item 6). DSH 0.2.3-alpha.3+ turned its own « Plugins » section into a link that closes Settings and
        // draws the manager in the main panel; the menu now shows this page in its place (the engine's cell is hidden by the core's menu rules). Its
        // « Native manager » button still opens the engine's manager (built-in plugin settings, experimental plugins, plugin indexes), with its way back.
        ctx.effect(() => slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'kybernos-plugins-page', order: 30, label: 'Plugins' },
          () => React.createElement(Panneau, { mode: 'plugins' }))), 'kybernos-hub: plugins section')
      } catch (e) { /* the panel is optional: the boot beacon must survive it */ }
    }

    // The Suite panel needs Settings slots and DSH's native plugin manager. They are
    // requested here, AFTER the beacons are armed, and inside try/catch: an engine that
    // lacks one of them loses the panel, never the boot guard.
    const appliquerSuite = (ctx) => {
      const demander = (liste, repli) => {
        try {
          ctx.inject(liste, (scope) => { monterSuite(ctx, scope || {}, require) })
          return true
        } catch (e) { return repli === undefined ? false : repli() }
      }
      demander(['slots', 'remote', 'remote.pluginManager', 'layout'], () => demander(['slots', 'remote', 'remote.pluginManager'], () => demander(['slots', 'remote'])))
    }

    const demarrer = (ctx) => { apply(ctx); try { appliquerSuite(ctx) } catch (e) { /* optional */ } }

    return { name: NAME, inject: [], apply: demarrer, __test: { modulesOutils, listeSites, OUTILS, plainNativeWords, markEngineMenus, onPhone, carteAmarree, decalageDeLaCarte, hauteurDeLaCarte, leveeDeLaCarte, enFrancais, colonneDeLaPage, lang, kt, pair, messageCatalogue, raisonMiseAJour, poserInterrupteur, suiviInstallation, messageMiseAJour, ROUTE, ALIVE_AFTER_MS, TICK_MS, lireEchec, comparerVersions, deballer, resoudreBundles, etatCarte, verrouillee, estInstalle, estDisponible, signe, foldSearch, searchWords, matchesSearch, filtrer, regrouper, estGroupe, estTechnique, modulesVus, readTechniques, writeTechniques, titreDe, etapeModule, libelleInterrupteur, verdictCompat, GLYPHES, ORDER_KEY, VIEW_KEY, parseOrder, effectiveOrder, applyOrder, isCustomOrder, storableOrder, moveTo, moveBy, browserStore, readOrder, writeOrder, readView, writeView, POINTS_PLUGIN, genrePlugin, niveauPlugin, niveauAide, etatPlugin, genresPlugins, filtrerPlugins, compterPlugins, permissionsPlugin, ajoutePlugin, texteLu, lecturePlugin, specInstall, refusInspection, issueGestionnaire, promptCreation, promptBrouillon, construirePlugins, construireAide, construireNatifs, NATIVE_SEL, nativeKeyOf, findNativeHost, findNativeHead, nativeContent, coteDeLaCarte, adresseAide, langueDuSite, introKey, introOuverte, INTRO_SEEN_MS } }
  }
}))
