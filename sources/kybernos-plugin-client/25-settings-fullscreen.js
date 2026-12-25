    // ── Réglages : plein écran PERMANENT + retour au workspace
    // Le popup natif fait 800 × 765 px au centre de la fenêtre. Ici il occupe
    const kbSettingsFull = () => {
      try {
        const root = typeof document !== 'undefined' && document !== null ? document.documentElement : null
        if (root !== null && root !== undefined) root.setAttribute('data-kb-settings-full', 'on')
      } catch (e) { /* document indisponible */ }
    }
    kbSettingsFull()
    const kbCloseSettings = () => {
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      } catch (e) { /* document indisponible */ }
    }

    const KbSettingsBack = () => {
      const label = kbt('settings.back')
      // The corner buttons' width in this language (« Open configuration file » is 210 px, its French 250): the pages keep that room free.
      React.useEffect(() => {
        const t = setTimeout(() => { try { const d = document.querySelector('[role="dialog"]:has(> [class$="_navTitle"])'), c = d && d.querySelector(':scope > [class$="_header"]'); if (c) d.style.setProperty('--kb-settings-corner', Math.max(56, Math.ceil(c.getBoundingClientRect().width) + 12) + 'px') } catch (e) { /* the default */ } }, 300)
        return () => clearTimeout(t)
      }, [label])
      return h(React.Fragment, null,
        h('button', {
          type: 'button', className: 'kbsb', title: label, 'aria-label': label,
          onClick: kbCloseSettings,
        }, Icon('arrowLeft', 15), h('span', { className: 'kbsb-label' }, label)),
        h(KbSettingsSearchInline, null))
    }
    // SEARCH in Settings (29/09, request; widened 18/10 from the titles to the content of the pages): a field in the header. While a query runs the
    // menu shows where the matches are (the groups that have one open, a count on each, the others quiet) and a panel over the page lists them:
    // the setting, the page and tab it is on, why it matched. A click opens the page, goes to the row and makes it blink. Empty = everything as
    // it was. Everything is display and attributes on the host nav (nothing is unmounted, the cleanup puts it all back) and one portal into the
    // dialog for the panel. The matching itself is kbSsSearch (pure, tested alone); the index is KB_SS_INDEX.
    // The index for the language of the day, built once per language (and per state of its translated pack). Never stops DSH from starting: an index
    // that cannot be built leaves the search finding page titles only.
    let kbSsCache = { stamp: null, entries: [] }
    const kbSsEntriesFor = () => {
      let lang = 'en'
      try { lang = String(kbLangResolve()) } catch (e) { /* English */ }
      const pack = kbI18nDict(lang)
      const stamp = lang + '|' + (pack === null ? 0 : Object.keys(pack).length)
      if (kbSsCache.stamp !== stamp) {
        try { kbSsCache = { stamp, entries: kbSsBuild(KB_SS_INDEX, lang, pack) } } catch (e) { console.warn('[kybernos] settings search index not built', e); kbSsCache = { stamp, entries: [] } }
      }
      return kbSsCache.entries
    }
    // Publish the index to the Language page's translation corpus (see __KB_I18N_PACKS__ in kybernos-cloud): French is the source, the corpus translates
    // it, and kbSsLocalise reads the result back. A refusal here must never break the factory.
    try { if (typeof window !== 'undefined') (window.__KB_I18N_PACKS__ = window.__KB_I18N_PACKS__ || []).push({ id: 'kybernos-settingsidx', keys: kbSsPackKeys(KB_SS_INDEX) }) } catch (e) { /* publishing must never break the factory */ }
    // Where the organiser asks to be run again: the search cannot reach its observer, and it must hand the menu back when the query is cleared.
    let kbNavRefresh = null
    const kbSsTitles = (dlg) => {
      const out = {}
      const gone = kbSurfaceHiddenTitles(kbSurfaceDoc()) // a page the arrangement hides is not offered by the search either
      for (const c of dlg.querySelectorAll('[class*="navList"] [data-kb-t]')) { if (gone.indexOf(String(c.dataset.kbT)) < 0) out[String(c.dataset.kbT)] = String(c.textContent || '').trim() }
      return out
    }
    /** The query's words, marked in a text (React nodes: nothing is written as HTML). */
    const kbSsMark = (text, query) => {
      const words = kbSsToks(query).filter((t) => t.length >= 2 && KB_SS_STOP.indexOf(t) === -1)
      if (words.length === 0 || typeof text !== 'string' || text === '') return text
      // Same length as the text (an accent loses its mark, a symbol becomes a space), so an offset in one is an offset in the other.
      const flat = text.toLowerCase().split('').map((ch) => { const b = ch.normalize('NFD').charAt(0); return /[a-z0-9]/.test(b) ? b : ' ' }).join('')
      const spans = []
      for (const w of words) {
        let at = flat.indexOf(w)
        while (at !== -1) { spans.push([at, at + w.length]); at = flat.indexOf(w, at + w.length) }
      }
      if (spans.length === 0) return text
      spans.sort((a, b) => a[0] - b[0])
      const out = []
      let from = 0
      for (const sp of spans) {
        if (sp[0] < from) continue
        if (sp[0] > from) out.push(text.slice(from, sp[0]))
        out.push(h('mark', { key: 'm' + sp[0] }, text.slice(sp[0], sp[1])))
        from = sp[1]
      }
      if (from < text.length) out.push(text.slice(from))
      return out
    }
    const kbSsFill = (key, vars) => {
      let t = kbt(key)
      for (const k of Object.keys(vars)) t = t.split('{' + k + '}').join(String(vars[k]))
      return t
    }
    /** The classic editor of the Theme page sits in a folded <details>: the text inside a closed one has no box, so the walker below could never find a row there and the result blinked nothing.
     *  Open it first (its own onToggle keeps the page's state in step). True when it was closed. */
    const kbSsOpenFolded = (pane) => {
      const det = pane.querySelector('details[data-kb="theme-classic"]')
      if (det === null || det.open === true) return false
      det.open = true
      return true
    }
    /** Open the page of a result, then go to its row: the tab first when the page has tabs, then the row by its label, then a blink. */
    const kbSsReveal = (dlg, e) => {
      let tries = 0
      let clickedTab = false
      const walk = () => {
        tries += 1
        const pane = document.querySelector('[data-kb="settings-popup"] [data-slot="settings.section"]') || dlg.querySelector('[data-slot="settings.section"]')
        if (pane !== null) {
          // The Theme page opens on the studio: these settings live in the classic editor, asked for first.
          if (e.page === 'theme' && e.sec !== '' && pane.querySelector('[data-kb="theme-hub"], [data-kb="theme-studio8"]') !== null && tries < 20) {
            try { window.dispatchEvent(new CustomEvent('kb-theme-editor')) } catch (er) { /* no events */ }
            setTimeout(walk, 150); return
          }
          if (e.page === 'theme' && e.sec !== '' && clickedTab === false) {
            if (kbSsOpenFolded(pane) === true) { setTimeout(walk, 150); return }
            const tab = Array.from(pane.querySelectorAll('button')).find((b) => kbSsNorm(b.textContent) === kbSsNorm(e.sec))
            if (tab !== undefined) { clickedTab = true; try { tab.click() } catch (er) { /* gone */ } setTimeout(walk, 150); return }
          }
          const want = kbSsNorm(e.at)
          const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT)
          let hit = null
          for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
            if (kbSsNorm(n.nodeValue) === want && n.parentElement !== null && n.parentElement.getClientRects().length > 0) { hit = n.parentElement; break }
          }
          if (hit === null) {
            // Connectors: the provider cards fold to a header and a status line. A label not on screen may sit in a folded card: open the next one and look again.
            const folded = pane.querySelector('[data-kb^="provider-toggle-"][aria-expanded="false"]')
            if (folded !== null && tries < 20) { try { folded.click() } catch (er) { /* gone */ } setTimeout(walk, 150); return }
          }
          if (hit !== null) {
            let row = hit
            for (let i = 0; i < 4 && row.parentElement !== null && row.parentElement !== pane; i += 1) {
              const r = row.getBoundingClientRect()
              if (r.height >= 40 && r.width >= 240) break
              row = row.parentElement
            }
            try { row.scrollIntoView({ block: 'center' }) } catch (er) { /* old engine */ }
            row.classList.add('kbs-flash')
            setTimeout(() => { try { row.classList.remove('kbs-flash') } catch (er) { /* gone */ } }, 2000)
            return
          }
        }
        if (tries < 20) setTimeout(walk, 120)
      }
      setTimeout(walk, 150)
    }
    const KbSettingsSearchInline = () => {
      const pair = React.useState('')
      const q = pair[0]
      const setQ = pair[1]
      const selPair = React.useState(0)
      const sel = selPair[0]
      const setSel = selPair[1]
      const dlgPair = React.useState(null)
      const geoPair = React.useState({ left: 248, top: 64 })
      const root = React.useRef(null)
      React.useEffect(() => { if (root.current !== null) dlgPair[1](root.current.closest('[role="dialog"]')) }, [])
      const dlg = dlgPair[0]
      const query = q.trim()
      // What matched, read against the pages the menu has right now (a module switched off has no page, so no row).
      const view = dlg === null || query === '' ? { list: [], total: 0 } : kbSsSearch(query, kbSsEntriesFor(), kbSsTitles(dlg))
      const hits = {}
      for (const x of view.list) {
        if (x.kind === 'page') hits[x.key] = (hits[x.key] || 0) + 1
        else { hits[x.e.page] = (hits[x.e.page] || 0) + 1; for (const a of x.also) hits[a.page] = (hits[a.page] || 0) + 1 }
      }
      const hitsKey = JSON.stringify(hits)
      React.useEffect(() => {
        if (dlg === null) return undefined
        const liste = dlg.querySelector('[class*="navList"]')
        if (liste === null) return undefined
        const organised = liste.hasAttribute('data-kb-settings')
        const cells = Array.from(liste.querySelectorAll('[class*="navCell"]'))
        const heads = Array.from(liste.querySelectorAll('[data-kb-fold-toggle]'))
        const clean = () => {
          for (const c of cells) { c.removeAttribute('data-kb-hits'); c.removeAttribute('data-kb-dim'); c.removeAttribute('data-kb-shown'); c.style.display = '' }
          for (const hd of heads) { hd.removeAttribute('data-kb-hits'); hd.removeAttribute('data-kb-dim'); const n = hd.querySelector('.kb-nav-cnt'); if (n !== null) n.textContent = '' }
          liste.removeAttribute('data-kb-searching')
          if (kbNavRefresh !== null) kbNavRefresh()
        }
        if (query === '') { clean(); return undefined }
        liste.setAttribute('data-kb-searching', '1')
        if (organised !== true) {
          // A menu the organiser has not drawn (another DSH): the old behaviour, by title.
          const needle = query.toLowerCase()
          for (const c of cells) c.style.display = String(c.textContent || '').toLowerCase().indexOf(needle) >= 0 ? '' : 'none'
          return clean
        }
        const perGroup = {}
        for (const c of cells) {
          const n = hits[String(c.dataset.kbT)] || 0
          const g = String(c.dataset.kbG)
          perGroup[g] = (perGroup[g] || 0) + n
        }
        for (const c of cells) {
          const n = hits[String(c.dataset.kbT)] || 0
          const g = String(c.dataset.kbG)
          if (n > 0) c.setAttribute('data-kb-hits', String(n)); else c.removeAttribute('data-kb-hits')
          if (n === 0) c.setAttribute('data-kb-dim', '1'); else c.removeAttribute('data-kb-dim')
          if ((perGroup[g] || 0) > 0) c.setAttribute('data-kb-shown', '1'); else c.removeAttribute('data-kb-shown')
        }
        for (const hd of heads) {
          const n = perGroup[String(hd.dataset.kbG)] || 0
          const num = hd.querySelector('.kb-nav-cnt')
          if (num !== null) num.textContent = n > 0 ? String(n) : ''
          if (n > 0) { hd.setAttribute('data-kb-hits', String(n)); hd.removeAttribute('data-kb-dim') } else { hd.removeAttribute('data-kb-hits'); hd.setAttribute('data-kb-dim', '1') }
          hd.setAttribute('aria-expanded', n > 0 ? 'true' : 'false')
        }
        return clean
      }, [dlg, query, hitsKey])
      // The panel sits right of the menu (over the whole width when the menu is the whole screen, on a phone).
      React.useEffect(() => {
        if (dlg === null || query === '') return undefined
        const place = () => {
          const nav = dlg.querySelector('nav')
          const box = nav === null ? null : nav.getBoundingClientRect()
          const field = root.current === null ? null : root.current.getBoundingClientRect()
          const wide = box === null || box.right < window.innerWidth * 0.6
          geoPair[1]({ left: wide && box !== null ? Math.round(box.right) : 0, top: wide ? 64 : (field === null ? 64 : Math.round(field.bottom + 8)) })
        }
        place()
        dlg.setAttribute('data-kb-search-open', '1')
        window.addEventListener('resize', place)
        // Escape clears the query first (the dialog closes on Escape at the document, in capture: window capture runs before it).
        const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); setQ('') } }
        window.addEventListener('keydown', onKey, true)
        return () => { dlg.removeAttribute('data-kb-search-open'); window.removeEventListener('resize', place); window.removeEventListener('keydown', onKey, true) }
      }, [dlg, query])
      const openResult = (x) => {
        if (dlg === null) return
        const key = x.kind === 'page' ? x.key : x.e.page
        const cell = Array.from(dlg.querySelectorAll('[class*="navList"] [data-kb-t]')).find((c) => String(c.dataset.kbT) === key)
        setQ('')
        setSel(0)
        // A page that left the menu opens in its window (one of another bundle, known by its title only, is still opened by its cell).
        const popup = kbSettingsPopupOf(key)
        const inWindow = popup !== null && kbSettingsPopupOpen !== null && kbSettingsPopupOpen(popup) === true
        if (inWindow !== true && cell !== undefined) { try { cell.click() } catch (er) { /* gone */ } }
        if (x.kind === 'item') kbSsReveal(dlg, x.e)
      }
      const ph = kbt('settings.search')
      const list = view.list
      const iconOf = (key) => {
        if (dlg === null) return null
        const cell = Array.from(dlg.querySelectorAll('[class*="navList"] [data-kb-t]')).find((c) => String(c.dataset.kbT) === key)
        const svg = cell === undefined ? null : cell.querySelector('svg')
        return svg === null ? null : h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', dangerouslySetInnerHTML: { __html: svg.innerHTML } })
      }
      const titles = dlg === null ? {} : kbSsTitles(dlg)
      const crumb = (e) => (titles[e.page] === undefined ? e.page : titles[e.page]) + (e.sec !== '' ? ' › ' + e.sec : '')
      const whyText = (x) => {
        const by = {}
        for (const w of x.why) (by[w.f] = by[w.f] || []).push(w)
        return Object.keys(by).map((f) => (f === 'typo' ? kbSsFill('settings.search.why.typo', { w: by[f].map((w) => w.q + ' → ' + w.w).join(', ') })
          : f === 'value' ? kbt('settings.search.why.value')
            : kbSsFill(by[f].length > 1 ? 'settings.search.why.relatedN' : 'settings.search.why.related', { w: by[f].map((w) => w.q).join(', ') }))).join(' · ')
      }
      const rows = list.map((x, i) => {
        const on = sel === i
        const key = x.kind === 'page' ? x.key : x.e.page
        const common = { key: i, id: 'kbs-opt-' + i, role: 'option', 'aria-selected': on ? 'true' : 'false', className: 'kbs-rr' + (on ? ' on' : ''), onClick: () => openResult(x), onMouseEnter: () => setSel(i) }
        if (x.kind === 'page') {
          return h('li', common, h('span', { className: 'kbs-ri' }, iconOf(key)),
            h('div', { className: 'kbs-rt' }, h('div', { className: 'kbs-rn' }, kbSsMark(titles[x.key] || x.key, query)), h('div', { className: 'kbs-rp' }, kbt('settings.search.page'))),
            h('div', { className: 'kbs-rv' }, x.typo !== null ? h('span', { className: 'kbs-why' }, kbSsFill('settings.search.why.title', { w: titles[x.key] || x.typo.w })) : (x.rel !== null ? h('span', { className: 'kbs-why' }, kbSsFill('settings.search.why.related', { w: x.rel })) : null)))
        }
        const why = whyText(x)
        return h('li', common, h('span', { className: 'kbs-ri' }, iconOf(key)),
          h('div', { className: 'kbs-rt' },
            h('div', { className: 'kbs-rn' }, kbSsMark(x.e.label, query)),
            h('div', { className: 'kbs-rp' }, crumb(x.e), x.also.length > 0 ? h('span', { className: 'kbs-also' }, ' · ' + kbt('settings.search.also') + ' ' + x.also.map(crumb).join(', ')) : null),
            x.e.desc !== '' ? h('div', { className: 'kbs-rd' }, kbSsMark(x.e.desc, query)) : null),
          h('div', { className: 'kbs-rv' }, why !== '' ? h('span', { className: 'kbs-why' }, why) : null))
      })
      let panel = null
      if (dlg !== null && query !== '' && kbPortal !== null) {
        const geo = geoPair[0]
        const body = list.length === 0
          ? h('div', { className: 'kbs-none' },
            h('h2', null, kbSsFill('settings.search.none', { q: query })),
            h('p', null, kbt('settings.search.none.sub')),
            h('div', { className: 'kbs-tries' }, kbt('settings.search.try').split('|').map((t) => h('button', { type: 'button', key: t, className: 'kbs-try', onClick: () => { setQ(t); setSel(0) } }, t))))
          : h(React.Fragment, null,
            h('p', { className: 'kbs-rh' }, kbSsFill(list.length === 1 ? 'settings.search.found1' : 'settings.search.foundN', { n: list.length, q: query }), ' · ', kbt('settings.search.scope')),
            h('ul', { className: 'kbs-rl', id: 'kbs-results', role: 'listbox', 'aria-label': kbt('settings.search') }, rows),
            h('div', { className: 'kbs-res-hint' }, kbt('settings.search.hint')))
        panel = kbPortal(h('div', { className: 'kbs-res', style: { left: geo.left, top: geo.top } }, h('div', { className: 'kbs-res-in' }, body)), dlg)
      }
      const onKeyDown = (ev) => {
        if (list.length === 0) return
        if (ev.key === 'ArrowDown') { ev.preventDefault(); setSel(Math.min(list.length - 1, sel + 1)) }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); setSel(Math.max(0, sel - 1)) }
        else if (ev.key === 'Enter') { ev.preventDefault(); openResult(list[Math.min(sel, list.length - 1)]) }
      }
      return h(React.Fragment, null,
        h('div', { className: 'kbs-search', ref: root },
          Icon('search', 14),
          h('input', {
            type: 'search', value: q, placeholder: ph, 'aria-label': ph, role: 'combobox', 'aria-autocomplete': 'list',
            'aria-expanded': list.length > 0 ? 'true' : 'false', 'aria-controls': 'kbs-results', 'aria-activedescendant': list.length > 0 ? 'kbs-opt-' + Math.min(sel, list.length - 1) : undefined,
            onChange: (e) => { setQ(e.target.value); setSel(0) },
            onKeyDown,
          })),
        panel)
    }
    ctx.effect(() => slots.inject('settings.header', () => slots.register(
      { name: 'settings.header', priority: -1 }, KbSettingsBack)), 'kybers: back to workspace in the settings')
    // Tab stays inside a window opened by one of our pages (`aria-modal`, drawn by a plugin: the engine's own dialogs keep theirs), and once that
    // window is closed the next Tab starts again from the button that opened it. One place for every page (R21-PLG-20); a window with a trap of
    // its own has already used the key (`defaultPrevented`).
    ctx.effect(() => {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => {}
      const OURS = '[aria-modal="true"][data-kb],[aria-modal="true"][class^="kb"]'
      const seen = (el) => el.getClientRects().length > 0
      let opener = null
      const onFocus = (ev) => { const el = ev.target; if (el !== null && typeof el.closest === 'function' && el.closest(OURS) === null) opener = el }
      const onTab = (ev) => {
        if (ev.key !== 'Tab' || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return
        const open = Array.from(document.querySelectorAll(OURS)).filter(seen)
        const at = document.activeElement
        if (open.length === 0) {
          if ((at === null || at === document.body) && opener !== null && opener.isConnected && seen(opener)) { ev.preventDefault(); opener.focus() }
          return
        }
        const box = open[open.length - 1]
        const list = Array.from(box.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')).filter((x) => x.disabled !== true && x.tabIndex >= 0 && seen(x))
        if (list.length === 0) return
        const first = list[0]; const last = list[list.length - 1]
        if (!box.contains(at)) { ev.preventDefault(); (ev.shiftKey ? last : first).focus() }
        else if (ev.shiftKey && (at === first || at === box)) { ev.preventDefault(); last.focus() }
        else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus() }
      }
      document.addEventListener('focusin', onFocus)
      document.addEventListener('keydown', onTab)
      return () => { document.removeEventListener('focusin', onFocus); document.removeEventListener('keydown', onTab) }
    }, 'kybers: Tab stays in an open window')
    ctx.effect(() => styles.insert(`
/* Le popup Settings en plein ecran : la modale occupe toute la fenetre. On la
   cible par son CONTENU (le seul [role=dialog] qui porte la navigation des
   sections) parce que les classes du shell sont hachees a chaque build, alors
   que l'attribut data-slot est le contrat public des slots. */
html[data-kb-settings-full="on"] [role="dialog"]:not(.kbsp):has([data-slot="settings.section"]){width:100vw;height:100vh;max-width:100vw;max-height:100vh;border-radius:0}
/* Le retour : le gabarit d'une ligne de navigation du shell (14/22, poids 500),
   pose a la place du titre « Settings ». */
.kbsb{display:inline-flex;align-items:center;gap:6px;margin:0;padding:2px 6px 2px 0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;font-weight:500;line-height:22px;cursor:pointer}
html[dir="rtl"] .kbsb svg{transform:scaleX(-1)}
/* (29/09) Champ de recherche de l'en-tête Réglages : même matière que la
   recherche unifiée KbToolbar, posé sous le bouton de retour.
   (30/09) Il DÉBORDAIT de la colonne de nav — input figé à 180 px = boîte de
   228 px dans 164 px utiles — et passait SOUS le titre de section ouvert.
   Le champ suit désormais la largeur disponible : il ne dépasse jamais la
   colonne, quelle que soit la langue du placeholder. */
.kbs-search{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);margin:10px 0 0;width:100%;max-width:100%;min-width:0;box-sizing:border-box}
.kbs-search input{border:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;width:100%;min-width:0;flex:1 1 auto;outline:none}
/* (30/09) Libellé de nav tronqué (« Fournisseur IA et modèles » coupé après
   112 px) : la colonne passe de 188 à 248 px, ancrée sur le SUFFIXE de classe
   du shell (stable entre builds, seul le préfixe haché change) — et le
   libellé reprend toute la place restante de sa cellule. */
[role="dialog"]:has(nav [class$="_navCell"]) nav{width:248px;flex:none}
[role="dialog"]:has(nav [class$="_navCell"]) nav [class$="_navLabel"]{flex:1 1 auto}
/* (30/10, DSH 0.2.2) The Settings panel is a grid there (a title strip, the nav, the options) whose first column is 188 px by itself: the 248 px nav
   above spilled 60 px over the page. The column follows the nav; on a phone the engine's own narrow layout (nav = a full-width row) takes over again.
   The strip of the title (_navTitle) tells this panel from the 0.2.1 one, a flex row that ignores both rules. */
/* The technical parts of the settings (the engine's configuration file, tool prefixes, the profile's path) are kept for the Creator display. */
html:not([data-kb-mode-pref="creator"]) :is([role="dialog"]:has(> [class$="_navTitle"]) > [class$="_header"] [class$="_action"],.kb-tech){display:none!important}
@media (min-width:768px){[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]){grid-template-columns:248px minmax(0,1fr)}}
@media (max-width:767px){[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) nav{width:auto}}
/* Batch 5 item 1 (2026-12-08): the page's title sat under the height of the menu's own top strip (« Back to workspace » and the search,
   ~108 px), with the empty band above it. The page now starts at the top of its column, its title on the line of « Back to workspace »;
   the corner buttons (configuration file, close) stay where they were, over the page's top-right corner, which a title never reaches. */
@media (min-width:768px){
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"]{grid-row:1 / span 2;grid-column:2;min-height:0}
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_header"]{grid-row:1;grid-column:2;justify-self:end;align-self:start;z-index:2;width:auto}
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"]{padding-top:12px}
/* The corner buttons' place is kept free by a float: a page's own head row (a flex row, title on the left, its actions on the right) is laid
   beside it, so its actions end before the corner buttons; everything below them has the whole width. */
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"]::before{content:"";float:inline-end;width:var(--kb-settings-corner,64px);height:46px}
/* The Suite and Plugins pages are one flex column, which a float pushes whole below it (their title sat at 78 px, not on the line of
   « Back to workspace »): there the float goes and their own head row keeps the corner free instead. */
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"]:has([data-kb="suite"] > [class$="su-head"])::before{content:none}
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"] [data-kb="suite"] > [class$="su-head"]{padding-inline-end:var(--kb-settings-corner,64px)}
}
/* V-39: the close cross of the Settings dialog is DSH's own icon button, 28 px with a 14 px icon (the owner asked for a bigger
   one): a 40 px target with an 18 px icon, anchored on the class suffix like the rules above. */
[role="dialog"]:has(nav [class$="_navCell"]) [class$="_close"]{min-width:40px;min-height:40px}
[role="dialog"]:has(nav [class$="_navCell"]) [class$="_close"] svg{width:18px;height:18px}
/* C-06: the page you are on must not read like the row under the pointer (the open cell carries a second class, « _active », so the
   class is matched by *=, not by $=). DSH fills the open and the hovered row in nearly the same grey (open 235,238,242, hovered 241,243,245):
   the open page gets a soft pill, a share of the text colour (18%, against DSH's 8% for the hover) and a heavier weight. A share of the text
   colour follows the mode and every theme with no token of its own. No bar on the edge: it bent with the rounded corner and looked dated.
   The open group keeps no fill (see its header below): one active element on the screen. */
[role="dialog"]:has(nav [class$="_navCell"]) nav [class*="_navCell"][aria-current="true"]{background:color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);font-weight:600}
/* R-A5-04: DSH's icon buttons carry a hidden tooltip (data-tip, ::after, opacity 0) that sticks out 36 px past the last card of Agent
   presets: the options pane scrolled sideways (380 in 369 at 390 px). Nothing in a page of Settings is meant to scroll sideways: the pane
   that holds such cards clips it (the tooltip itself still shows, inside the pane). */
[role="dialog"]:has(nav [class$="_navCell"]) [class$="_options"]:has([class$="_cards"] [data-tip]){overflow-x:hidden}
/* Search in the Settings: the count on a page with a match, the panel of results over the page, the blink of the row it leads to. */
/* The page underneath is hidden while the panel is up: the panel starts below the corner buttons, which stay reachable, and nothing of the page peeks above it. */
[role="dialog"][data-kb-search-open] [class$="_options"]{visibility:hidden}
[class*="navList"] [class*="navCell"][data-kb-hits]::after{content:attr(data-kb-hits);flex:none;margin-inline-start:8px;min-width:20px;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);color:var(--dsw-alias-label-primary);font-size:11.5px;font-weight:600;text-align:center;font-variant-numeric:tabular-nums}
.kbs-res{position:fixed;z-index:6;right:0;bottom:0;overflow:auto;padding:8px 40px 60px 28px;text-align:start;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:14px}
.kbs-res-in{max-width:720px}
.kbs-rh{margin:0 0 14px;font-size:12.5px;color:var(--dsw-alias-label-tertiary)}
.kbs-rl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.kbs-rr{display:flex;gap:14px;align-items:flex-start;padding:12px;border-radius:12px;border:1px solid transparent;cursor:pointer}
.kbs-rr.on{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2)}
.kbs-ri{flex:none;width:30px;height:30px;border-radius:9px;background:var(--dsw-alias-bg-layer-3);display:grid;place-items:center;color:var(--dsw-alias-label-secondary)}
.kbs-ri svg{width:16px;height:16px}
.kbs-rt{flex:1;min-width:0}
.kbs-rn{font-weight:500}
.kbs-rp{margin-top:1px;font-size:12.5px;color:var(--dsw-alias-label-tertiary)}
.kbs-rd{margin-top:4px;font-size:13px;color:var(--dsw-alias-label-secondary);max-width:62ch}
.kbs-rv{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:200px}
.kbs-why{font-size:11.5px;color:var(--dsw-alias-brand-primary);opacity:.85;text-align:end}
.kbs-res mark{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent);color:inherit;border-radius:3px;padding:0 1px}
.kbs-res-hint{margin-top:14px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kbs-none{padding:36px 8px;max-width:56ch}
.kbs-none h2{margin:0 0 6px;font-size:16px;font-weight:600}
.kbs-none p{margin:0 0 14px;font-size:13.5px;color:var(--dsw-alias-label-secondary)}
.kbs-tries{display:flex;flex-wrap:wrap;gap:8px}
.kbs-try{border:1px solid var(--dsw-alias-border-l2);background:none;border-radius:999px;padding:4px 11px;font:inherit;font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbs-try:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbs-flash{animation:kbs-flash 1.8s ease-out}
@keyframes kbs-flash{0%,35%{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}100%{background:transparent}}
@media (prefers-reduced-motion:reduce){.kbs-flash{animation:none;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}}
@media (max-width:700px){.kbs-res{padding:8px 16px 40px}.kbs-rr{flex-wrap:wrap}.kbs-rv{flex-direction:row;align-items:center;max-width:none}}
.kbs-search input::placeholder{color:var(--dsw-alias-label-tertiary)}
body:not([data-ds-dark-theme]) .kbs-search input::placeholder{color:var(--dsw-alias-label-secondary)}
.kbsb:hover{color:var(--dsw-alias-brand-primary)}
.kbsb:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbsb-label{white-space:nowrap}
`), 'kybers: full-screen settings styles')

    // <session-connectors:begin> Only the session's observed tool calls, not team configuration.
    const kbConnectorValue = (st, id, key) => st?.projectionsBySession?.[id]?.values?.[key] ?? st?.byId?.[id]?.projectionValues?.[key]
    const kbConnectorCalls = (st, id) => {
      const rows = kbConnectorValue(st, id, 'kybernos.connectors')
      return Array.isArray(rows) ? rows : []
    }
    const kbConnectorRows = (st, sid) => {
      const sessions = new Map([[sid, '']]), grouped = new Map()
      for (const [id, name] of sessions) {
        const catalog = kbConnectorValue(st, id, 'subagentCatalog')
        if (catalog) {
          const entries = kbEquipeCatalogOf({ current: { projectionValues: { subagentCatalog: catalog } } }, 'current')
          for (const e of entries) {
            if (e.mode === 'external' || sessions.has(e.id)) continue
            sessions.set(e.id, e.name || kbEquipeGroupOf(e).rest || e.id)
          }
        }
        for (const { slug, count, status } of kbConnectorCalls(st, id)) {
          if (!grouped.has(slug)) grouped.set(slug, [])
          grouped.get(slug).push({ id, name, count, status })
        }
      }
      return Array.from(grouped)
    }
    // <session-connectors:end>
    const kbConnectorTile = slug => h('span', { className: 'kb-sc-icon', key: slug, title: kbAppName(slug) }, h(KbConnTile, { slug, name: kbAppName(slug) }))
    const kbConnectorBadgeList = calls => {
      if (!calls?.length) return null
      return h('span', { className: 'kb-sc-badges', title: calls.map(c => kbAppName(c.slug)).join(', ') },
        kbConnectorTile(calls[0].slug), calls.length > 1 ? '+' + (calls.length - 1) : null)
    }
    const KbSessionBadges = ({ id, useSessions }) => {
      kbUseAppCatalog()
      return kbConnectorBadgeList(useSessions(st => kbConnectorValue(st, id, 'kybernos.connectors')))
    }
    const kbSessionConnectorBadges = (id, useSessions) => {
      if (typeof useSessions === 'function') return h(KbSessionBadges, { id, useSessions })
      return kbConnectorBadgeList(kbConnectorCalls(kbUsageStore.__sessions, id))
    }
    const KbSessionConnectors = props => {
      kbUseAppCatalog()
      // Primitive selector: unrelated projection changes do not redraw the list.
      const data = props.useSessions(st => JSON.stringify(kbConnectorRows(st, props.sessionId)))
      const rows = React.useMemo(() => JSON.parse(data || '[]'), [data])
      if (!rows.length) return null
      const owner = a => a.name || kbe('Main chat', 'Chat principal')
      const result = a => a.status === 'error' ? kbe('Tool error', 'Erreur outil') : a.status === 'returned' ? kbe('Tool responded', 'Réponse reçue') : kbe('Called', 'Appelé')
      return h('div', { className: 'kbcm-sec', 'data-kb': 'session-connectors' }, rows.map(([slug, agents]) => {
        const names = agents.map(owner).join(' · ')
        return h('details', { key: slug, className: 'kb-sc-row' },
          h('summary', null, kbConnectorTile(slug), h('b', null, kbAppName(slug)), h('span', { title: names }, names)),
          agents.map(a => h('div', { key: a.id }, owner(a) + ' · ' + result(a) + ' · ×' + a.count)))
      }))
    }
    ctx.effect(() => slots.inject('conversation.session.panel.section', () => slots.register(
      { name: 'conversation.session.panel.section', id: 'kybernos-session-connectors', order: 20, label: () => kbe('Connectors', 'Connecteurs') }, KbSessionConnectors)),
    'kybers: session connectors')
    // The pinned Environment heading stays reachable even when every body is folded.
    // Leave the native section state and focus order intact, including on overlays.
    const kbPanelToggles = panel => Array.from(panel.querySelectorAll(':scope > [data-session-panel-section] > div > h2 > [data-section-collapse]'))
      .filter(button => button.getClientRects().length && !button.disabled)
    const kbPanelActions = () => {
      const root = React.useRef(null)
      const [expand, setExpand] = React.useState(false)
      const [now, setNow] = React.useState(() => new Date())
      React.useEffect(() => {
        const panel = root.current?.closest('[data-session-panel]')
        if (!panel) return
        const sync = () => setExpand(kbPanelToggles(panel).every(button => button.getAttribute('aria-expanded') === 'false'))
        const observer = new MutationObserver(sync)
        observer.observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-section-collapsed'] })
        sync()
        const timer = setInterval(() => setNow(new Date()), 15000)
        return () => { observer.disconnect(); clearInterval(timer) }
      }, [])
      const toggle = () => {
        const panel = root.current?.closest('[data-session-panel]')
        if (!panel) return
        for (const button of kbPanelToggles(panel)) {
          if (button.getAttribute('aria-expanded') === String(!expand)) button.click()
        }
      }
      const label = expand ? kbe('Expand sections', 'Déplier les sections') : kbe('Collapse sections', 'Replier les sections')
      return h('span', { className: 'kb-panel-tools', ref: root },
        h('time', { dateTime: now.toISOString() }, now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })),
        h('button', { type: 'button', title: label, 'aria-label': label, onClick: toggle, 'data-act': 'toggle-panel-sections' },
          h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            h('path', { d: expand ? 'M6 9l6-6 6 6M6 15l6 6 6-6' : 'M6 3l6 6 6-6M6 21l6-6 6 6' }))))
    }
    const KbConnectorCount = ({ useSessions, sessionId }) => {
      const count = useSessions(st => kbConnectorRows(st, sessionId).length)
      return count ? h('small', { className: 'kb-sc-count' }, count + kbe(' used', count === 1 ? ' utilisé' : ' utilisés')) : null
    }
    for (const [key, component] of [['environment', kbPanelActions], ['kybernos-session-connectors', KbConnectorCount]]) {
      ctx.effect(() => slots.inject('conversation.session.panel.section.actions', () => slots.register(
        { name: 'conversation.session.panel.section.actions', key }, component)), 'kybers: session heading ' + key)
    }
    ctx.effect(() => styles.insert(`
.kb-panel-tools,.kb-sc-count{display:inline-flex;align-items:center;gap:4px;color:var(--dsw-alias-label-secondary);font-size:11.5px;white-space:nowrap;font-variant-numeric:tabular-nums}
.kb-panel-tools button{display:grid;place-items:center;height:28px;width:28px;border:none;border-radius:6px;color:inherit;background:none;cursor:pointer;padding:0}
.kb-panel-tools button:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
[data-session-panel-section="environment"] > div > div:has(.kb-panel-tools){flex:none}
@media(pointer:coarse){.kb-panel-tools button{width:36px;height:36px}}
.kb-sc-icon,.kb-sc-badges{display:inline-flex;align-items:center;gap:2px;flex:none;font-size:10px;color:var(--dsw-alias-label-secondary)}
.kb-sc-icon>.kb8-tile,.kb-sc-icon svg{display:inline-grid;place-items:center;width:var(--kb-sc-size,16px);height:var(--kb-sc-size,16px);min-width:0;padding:0;border-radius:4px;overflow:hidden;font-size:9px}
.kb-sc-icon .kb8-parent{font-size:9px}.kb-sc-icon [data-slug=github]{background:#fff}
.kb-sc-row{--kb-sc-size:18px;font-size:12.5px}.kb-sc-row summary{display:flex;align-items:center;gap:7px;min-height:32px;cursor:pointer;list-style:none}
.kb-sc-row summary::-webkit-details-marker{display:none}.kb-sc-row summary:after{content:'';flex:none;width:5px;height:5px;border-right:1px solid;border-bottom:1px solid;transform:rotate(-45deg);color:var(--dsw-alias-label-secondary)}
.kb-sc-row[open] summary:after{transform:rotate(45deg)}.kb-sc-row b{font-weight:550;overflow-wrap:anywhere;min-width:0}
.kb-sc-row summary>span:last-child{margin-inline-start:auto;max-width:48%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb-sc-row summary>span:last-child,.kb-sc-row>div{color:var(--dsw-alias-label-secondary);font-size:11.5px}.kb-sc-row>div{margin:0 0 5px 25px;overflow-wrap:anywhere}
`), 'kybers: session connector styles')
