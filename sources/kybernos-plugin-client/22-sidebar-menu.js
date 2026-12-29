    // ── menu maquette : New chat + Projets / Kybers / Livrables / Ressources ──
    // A way in for other plugins (the Atlas): open a Kybernos page exactly as a sidebar row does.
    //   window.__KB_OPEN__({ view: 'skills' })  /  { view: 'tasks' }  /  { view: 'connectors' }
    //   { view: 'project', projectId }  /  { view: 'teaminfo', detailPath: <kyber file>, detailRoot: <root id> }
    // Returns false when the page could not be opened. No engine patch: it is the same store and panel selection.
    const kbNcCloudStore = { value: kbNcCloud(null), at: 0, busy: false, subs: [] }
    const kbNcCloudLoad = () => {
      if (kbNcCloudStore.busy === true || Date.now() - kbNcCloudStore.at < 20000) return
      kbNcCloudStore.busy = true
      fetch('/kybernos-cloud/kyber', { cache: 'no-store', credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => {
        kbNcCloudStore.busy = false
        kbNcCloudStore.at = Date.now()
        kbNcCloudStore.value = kbNcCloud(j)
        for (const f of kbNcCloudStore.subs.slice()) { try { f() } catch (e) { /* a gone subscriber */ } }
      })
    }
    // After an action the state moves for a few seconds (waking, going to sleep): read it again every 3 s until it settles.
    const kbNcCloudBurst = () => {
      let n = 0
      const tick = () => {
        kbNcCloudStore.at = 0
        kbNcCloudLoad()
        n += 1
        const k = kbNcCloudStore.value.kind
        if (n < 10 && (n < 2 || k === 'starting' || k === 'waking' || k === 'suspending')) setTimeout(tick, 3000)
      }
      setTimeout(tick, 800)
    }
    // The hook: the state of the Cloud Computer ('unknown' when the cloud bundle is off or the answer cannot be read).
    const useNcCloud = () => {
      const pair = React.useState(kbNcCloudStore.value)
      React.useEffect(() => {
        const f = () => pair[1](kbNcCloudStore.value)
        kbNcCloudStore.subs.push(f)
        kbNcCloudLoad()
        const iv = setInterval(kbNcCloudLoad, 20000)
        return () => { clearInterval(iv); const i = kbNcCloudStore.subs.indexOf(f); if (i >= 0) kbNcCloudStore.subs.splice(i, 1) }
      }, [])
      return pair[0]
    }
    // KB-LEAVE-SETTINGS-BEGIN
    // A button on a Settings page that opens another page of the app (the journal of the learned skills, Connectors, the Skills page) used to open it BEHIND the Settings screen, which
    // is full-window and stays on top: the person saw nothing happen. Every way in (window.__KB_OPEN__, the kb-open-resources bridge) leaves Settings first, by the path of
    // « Back to workspace » (the shell closes it on Escape). Nothing is sent when Settings is not open, so a chat card never touches an Escape of the chat.
    const kbSettingsOpen = () => {
      try { const c = document.querySelector('button[class*="navCell"]'); return c !== null && c !== undefined && c.getClientRects().length > 0 } catch (e) { return false }
    }
    const kbLeaveSettings = () => {
      if (!kbSettingsOpen()) return false
      try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true } catch (e) { return false }
    }
    // KB-LEAVE-SETTINGS-END
    // <kb-business-menu>
    // The rows a plugin adds to the menu (docs/dev/business-menu.md). A plugin that brings a page of its own declares its row here,
    //   window.__KB_MENU__.register({ id, group: 'business', icon, labelKey })   (and optionally label: { en, fr }, and `defaultShown: false` for a row the DEFAULT menu leaves out:
    //   the page stays mounted and the person turns the row on in Theme › Menu, see kbMenuArrange)
    // and mounts the page on the keyed child slot 'main.kybernos-business' with `key: id`. The core knows no such plugin by name: the rows are
    // drawn flat, right after Agent Teams, and only while declared; the menu is fixed, so no pack renames them; a plugin that goes away takes its row with it.
    // `group: 'business'` is the only value the registry takes, kept so a plugin written for the old group still registers. Pure: nothing here reads the page except the guarded window.
    const KB_BIZ_MAX = 8
    const KB_BIZ_ID = /^[a-z][a-z0-9-]{1,23}$/
    /** The pages the core already has: a business row cannot take their id. */
    const KB_BIZ_TAKEN = ['applications', 'vault', 'pinned-app', 'gallery', 'marketplace', 'kybers', 'artifacts', 'artview', 'skills', 'dashboards', 'kyber', 'kaby', 'spokesperson', 'connectors', 'themes', 'documents', 'tasks', 'projects', 'project', 'hosted', 'teamedit', 'teaminfo', 'detail', 'chat', 'panel', 'aiagents', 'aiteams', 'deliverables', 'cloudcomputer']
    const kbBizText = (v, max) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max && !/[<>]/.test(v)
    /** `{ ok: true, row }` (the row as the menu keeps it) or `{ ok: false, errors }`. Never throws. */
    const kbBizCheck = (entry, taken) => {
      const errors = []
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return { ok: false, errors: ['a menu row is an object'] }
      for (const k of Object.keys(entry)) if (['id', 'group', 'icon', 'labelKey', 'label', 'order', 'defaultShown'].indexOf(k) < 0) errors.push('unknown key "' + k + '"')
      if (entry.group !== 'business') errors.push('group: "business" is the only group')
      const id = typeof entry.id === 'string' && KB_BIZ_ID.test(entry.id) ? entry.id : null
      if (id === null) errors.push('id: 2 to 24 lower-case letters, digits or dashes, starting with a letter')
      else if (KB_BIZ_TAKEN.indexOf(id) >= 0) errors.push('id: "' + id + '" is a page of the core')
      else if (taken.indexOf(id) >= 0) errors.push('id: "' + id + '" is already a row')
      if (id !== null && taken.length >= KB_BIZ_MAX && taken.indexOf(id) < 0) errors.push('at most ' + KB_BIZ_MAX + ' rows')
      const icon = typeof entry.icon === 'string' && /^[a-zA-Z][a-zA-Z0-9-]{0,30}$/.test(entry.icon) ? entry.icon : null
      if (icon === null) errors.push('icon: the name of an icon')
      const labelKey = entry.labelKey === undefined ? null : (kbBizText(entry.labelKey, 60) ? entry.labelKey : undefined)
      if (labelKey === undefined) errors.push('labelKey: a text of 1 to 60 characters, no < >')
      let label = null
      if (entry.label !== undefined) {
        if (entry.label === null || typeof entry.label !== 'object' || Array.isArray(entry.label)) errors.push('label: an object { en, fr, … }')
        else {
          label = {}
          for (const l of Object.keys(entry.label)) {
            if (['en', 'fr', 'es', 'ar'].indexOf(l) < 0) errors.push('label: "' + l + '" is not a language')
            else if (!kbBizText(entry.label[l], 40)) errors.push('label.' + l + ': a text of 1 to 40 characters, no < >')
            else label[l] = entry.label[l].trim()
          }
          if (label.en === undefined) errors.push('label.en: the English words are needed')
        }
      }
      if (labelKey === null && label === null) errors.push('labelKey or label: the row needs words')
      const order = entry.order === undefined ? 100 : entry.order
      if (typeof order !== 'number' || !Number.isFinite(order) || Math.abs(order) > 1000) errors.push('order: a number between -1000 and 1000')
      if (entry.defaultShown !== undefined && typeof entry.defaultShown !== 'boolean') errors.push('defaultShown: true or false')
      if (errors.length > 0) return { ok: false, errors }
      return { ok: true, row: Object.freeze({ id, group: 'business', icon, labelKey, label: label === null ? null : Object.freeze(label), order, defaultShown: entry.defaultShown !== false }) }
    }
    const kbBizMenu = (() => {
      const rows = []
      const subs = new Set()
      let seq = 0
      const fire = () => {
        subs.forEach((f) => { try { f() } catch (e) { /* a listener that is gone */ } })
        try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('kb-menu-change')) } catch (e) { /* no events */ }
      }
      const api = {
        v: 1,
        /** Says why an entry would be refused, without declaring it. */
        check: (entry) => kbBizCheck(entry, rows.map((r) => r.row.id)),
        /** Declares a row; returns the function that takes it back, or `null` when the entry is refused (nothing is drawn then). */
        register: (entry) => {
          const c = kbBizCheck(entry, rows.map((r) => r.row.id))
          if (c.ok !== true) { try { console.warn('[kybernos] menu row refused: ' + c.errors.join('; ')) } catch (e) { /* no console */ } return null }
          const mine = { row: c.row, seq: seq++ }
          rows.push(mine)
          rows.sort((a, b) => a.row.order - b.row.order || a.seq - b.seq)
          fire()
          let live = true
          return () => { if (!live) return; live = false; const i = rows.indexOf(mine); if (i >= 0) { rows.splice(i, 1); fire() } }
        },
        /** The rows, in order (the rows themselves are frozen). */
        list: () => rows.map((r) => r.row),
        ids: () => rows.map((r) => r.row.id),
        has: (id) => rows.some((r) => r.row.id === id),
        subscribe: (f) => { subs.add(f); return () => { subs.delete(f) } },
      }
      try { if (typeof window !== 'undefined') window.__KB_MENU__ = api } catch (e) { /* outside a browser */ }
      return api
    })()
    /** The words of a row: its own for the language, else the dictionary's for its key, else its English, else its id. */
    const kbBizLabel = (row, translate, lang) => {
      if (row.label !== null && typeof row.label[lang] === 'string') return row.label[lang]
      if (row.labelKey !== null) { try { const t = translate(row.labelKey); if (typeof t === 'string' && t !== row.labelKey) return t } catch (e) { /* the English stays */ } }
      return row.label !== null && typeof row.label.en === 'string' ? row.label.en : row.id
    }
    // </kb-business-menu>
    // <kb-menu-prefs>
    // The person's arrangement of the menu (docs/dev/business-menu.md, « The person's arrangement »). The Theme page writes it,
    //   localStorage['kybernos.theme.menu.v1'] = { v: 1, updatedAt, menu: MENU DOC | null }   (null: the default menu)
    // and announces each write with `kb-menu-prefs-change` on window; the menu also follows the `storage` event of that key (another window of the app).
    // A MENU DOC is { entries: [{ id, shown, order, label? }], unlisted: 'show' | 'hide', locked: boolean }. Two other copies of this sanitizer exist
    // (kybernos-theme: preset-store.mjs `sanitizeMenu`, client.js `menuClean`); each package's test pins the same vectors.
    // Pure, but for `kbMenuPrefsRead`, which reads localStorage inside a try and never throws.
    const KB_MENU_PREFS_KEY = 'kybernos.theme.menu.v1'
    /** The entries a person can never hide (the host's own rows): not storable in an arrangement at all. */
    const KB_MENU_PREFS_NEVER = ['workspaces', 'projects', 'settings', 'account']
    // The two other places an arrangement shows or hides entries (`surfaces`; the main menu is the document's own `entries`): the SECONDARY menu (the account menu the avatar opens)
    // and the SETTINGS pages. `never`: ids that cannot even be stored there (Settings, the account, the referral and the sign-out open the app's own screens on the phone; General is
    // the page Settings opens on). Their entries are { id, shown, order }, no name. Mirrors kybernos-theme preset-store.mjs `MENU_SURFACES`.
    const KB_MENU_SURFACES = { secondary: { never: ['account', 'referral', 'settings', 'logout', 'display'], max: 24 }, settings: { never: ['general'], trustedNever: [], max: 64 } }
    const KB_MENU_SURFACE_IDS = ['secondary', 'settings']
    const KB_MENU_PREFS_LANGS = ['en', 'fr', 'es', 'ar']
    const KB_MENU_PREFS_MAX = 24
    const KB_MENU_PREFS_LABEL_MAX = 40
    // Control characters and the two line separators (U+2028, U+2029) become a space (built here so the source holds no raw separator).
    const KB_MENU_PREFS_CONTROL = new RegExp('[\\x00-\\x1f\\x7f-\\x9f' + String.fromCharCode(0x2028, 0x2029) + ']', 'g')
    const kbMenuPrefsPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
    const kbMenuPrefsTidy = (s) => s.replace(KB_MENU_PREFS_CONTROL, ' ').replace(/\s+/g, ' ').trim()
    /** One surface of a MENU DOC (the secondary menu or the Settings pages), or null when it says nothing (no entry and `unlisted` 'show'). Same checks as the main entries, the surface's own refusals and bound. */
    const kbMenuSurfaceClean = (raw, spec, trusted) => {
      if (!kbMenuPrefsPlain(raw) || !Array.isArray(raw.entries)) return null
      const never = trusted === true && Array.isArray(spec.trustedNever) ? spec.trustedNever : spec.never
      const seen = new Set()
      const kept = []
      for (const e of raw.entries) {
        if (kept.length >= spec.max) break
        if (!kbMenuPrefsPlain(e) || typeof e.id !== 'string' || !KB_BIZ_ID.test(e.id) || never.indexOf(e.id) >= 0 || seen.has(e.id) || typeof e.shown !== 'boolean') continue
        seen.add(e.id)
        kept.push({ id: e.id, shown: e.shown, order: Number.isInteger(e.order) && e.order >= 0 && e.order <= 99 ? e.order : kept.length })
      }
      kept.sort((a, b) => a.order - b.order)
      kept.forEach((e, i) => { e.order = i; Object.freeze(e) })
      const unlisted = raw.unlisted === 'hide' ? 'hide' : 'show'
      return kept.length === 0 && unlisted === 'show' ? null : Object.freeze({ entries: Object.freeze(kept), unlisted })
    }
    /** One MENU DOC, always in the same shape, or null when `raw` is not one. A bad entry is dropped, never trusted; the rest is sorted by `order` (stable) and renumbered 0..n-1. `surfaces` is kept only when it says something. */
    const kbMenuPrefsClean = (raw, trusted) => {
      if (!kbMenuPrefsPlain(raw) || !Array.isArray(raw.entries)) return null
      const seen = new Set()
      const kept = []
      for (const e of raw.entries) {
        if (kept.length >= KB_MENU_PREFS_MAX) break
        if (!kbMenuPrefsPlain(e) || typeof e.id !== 'string' || !KB_BIZ_ID.test(e.id) || KB_MENU_PREFS_NEVER.indexOf(e.id) >= 0 || seen.has(e.id) || typeof e.shown !== 'boolean') continue
        seen.add(e.id)
        const entry = { id: e.id, shown: e.shown, order: Number.isInteger(e.order) && e.order >= 0 && e.order <= 99 ? e.order : kept.length }
        if (kbMenuPrefsPlain(e.label)) {
          const label = {}
          for (const l of KB_MENU_PREFS_LANGS) {
            if (typeof e.label[l] !== 'string') continue
            const t = kbMenuPrefsTidy(e.label[l])
            if (t !== '' && t.length <= KB_MENU_PREFS_LABEL_MAX && !/[<>]/.test(t)) label[l] = t
          }
          if (Object.keys(label).length > 0) entry.label = Object.freeze(label)
        }
        kept.push(entry)
      }
      kept.sort((a, b) => a.order - b.order)
      kept.forEach((e, i) => { e.order = i; Object.freeze(e) })
      const out = { entries: Object.freeze(kept), unlisted: raw.unlisted === 'hide' ? 'hide' : 'show', locked: raw.locked === true }
      if (kbMenuPrefsPlain(raw.surfaces)) {
        const surfaces = {}
        KB_MENU_SURFACE_IDS.forEach((k) => { const v = kbMenuSurfaceClean(raw.surfaces[k], KB_MENU_SURFACES[k], trusted === true); if (v !== null) surfaces[k] = v })
        if (Object.keys(surfaces).length > 0) out.surfaces = Object.freeze(surfaces)
      }
      // `trusted` is set here and nowhere else (never copied from `raw`): only the locked preset's reader asks for it, and it lets a surface's own refusal (General) be lifted for that doc.
      if (trusted === true) out.trusted = true
      return Object.freeze(out)
    }
    let kbMenuPrefsCache = { raw: null, menu: null }
    /** The arrangement the person has in use (a MENU DOC) or null (the default menu). Synchronous, so the first paint has it; the same object comes back while the stored text does not change. */
    const kbMenuPrefsRead = () => {
      try {
        const raw = window.localStorage.getItem(KB_MENU_PREFS_KEY)
        if (raw === kbMenuPrefsCache.raw) return kbMenuPrefsCache.menu
        let menu = null
        if (typeof raw === 'string') {
          const doc = JSON.parse(raw)
          if (kbMenuPrefsPlain(doc) && doc.v === 1 && doc.menu !== undefined && doc.menu !== null) menu = kbMenuPrefsClean(doc.menu)
        }
        kbMenuPrefsCache = { raw, menu }
        return menu
      } catch (e) { return null }
    }
    /** The name the person gave a row in this language (`prefs.entries[].label[lang]`), or null: never the label of another language. */
    const kbMenuLabelOf = (prefs, id, lang) => {
      if (prefs === null || prefs === undefined || !Array.isArray(prefs.entries) || KB_MENU_PREFS_LANGS.indexOf(lang) < 0) return null
      const e = prefs.entries.filter((x) => kbMenuPrefsPlain(x) && x.id === id)[0]
      const t = e !== undefined && kbMenuPrefsPlain(e.label) ? e.label[lang] : undefined
      return typeof t === 'string' && t !== '' ? t : null
    }
    // A row that came out of another one: an arrangement written before it knows only the old row, so the new one stands right before it, shown or hidden like it.
    // kybernos-theme (`menuBorn`) reads an arrangement the same way.
    const KB_MENU_BORN = Object.freeze([['aiagents', 'aiteams']])
    const kbMenuWithBorn = (entries) => KB_MENU_BORN.reduce((l, [id, from]) => (l.some((e) => kbMenuPrefsPlain(e) && e.id === id) ? l : l.flatMap((e) => (kbMenuPrefsPlain(e) && e.id === from ? [{ id, shown: e.shown, order: e.order }, e] : [e]))), entries)
    /**
     * The rows the person sees, in order. `rows` is `[{ id, node }]` in the default order (the rows this install draws); `prefs` a MENU DOC or null (the default menu:
     * `rows` come back as they are). A listed row is shown or hidden by its entry and goes first, by `order`; a row that is not listed keeps its default order after
     * them, and is hidden when `unlisted` is 'hide'. An entry for a row this install does not draw does nothing. `locked` changes nothing here (it is the Theme page's business).
     * A row that carries `off: true` (declared with `defaultShown: false`) is out of the default menu and out of every arrangement that does not list it: only an entry with `shown: true` brings it in.
     */
    const kbMenuArrange = (rows, prefs) => {
      const list = Array.isArray(rows) ? rows.filter((r) => r !== null && r !== undefined) : []
      if (prefs === null || prefs === undefined || !Array.isArray(prefs.entries)) return list.filter((r) => r.off !== true)
      const entries = new Map()
      kbMenuWithBorn(prefs.entries).forEach((e, i) => {
        if (kbMenuPrefsPlain(e) && typeof e.id === 'string' && typeof e.shown === 'boolean' && !entries.has(e.id)) entries.set(e.id, { shown: e.shown, order: Number.isFinite(e.order) ? e.order : i, at: i })
      })
      const listed = list.filter((r) => entries.has(r.id) && entries.get(r.id).shown === true).sort((a, b) => entries.get(a.id).order - entries.get(b.id).order || entries.get(a.id).at - entries.get(b.id).at)
      const unlisted = prefs.unlisted === 'hide' ? [] : list.filter((r) => !entries.has(r.id) && r.off !== true)
      return listed.concat(unlisted)
    }
    // </kb-menu-prefs>
    // <kb-menu-surfaces>
    // The two other places an arrangement shows or hides entries (the `surfaces` of a MENU DOC, see kb-menu-prefs): the SECONDARY menu (the account menu the avatar opens, drawn by
    // kybernos-cloud) and the SETTINGS pages (the cells of Settings' navigation). Each entry is found by a hook the page already carries (`data-kb` on the account menu's items,
    // `data-kb-t` on a navigation cell: the organiser writes it from the cell's React key, the same in every language), never by its translated label, and is hidden by CSS only:
    // the entry stays in the page, nothing is unmounted. `never` (KB_MENU_SURFACES) are never hidden, whatever a document says.
    /** The entries of the account menu, in the menu's order: `hooks` are the selectors that find each one. */
    const KB_SECONDARY_ENTRIES = Object.freeze([
      { id: 'spaces', hooks: ['[data-kb="menu-switch"]', '[data-kb="menu-block-teams"] [data-kb="space-row"]', '[data-kb="menu-teams-sep"]'] },
      { id: 'create-team', hooks: ['[data-kb="space-create"]'] },
      { id: 'join-team', hooks: ['[data-kb="space-join"]'] },
      { id: 'plan', hooks: ['[data-kb="menu-plan-card"]'] },
      { id: 'upgrade', hooks: ['[data-kb="menu-upgrade"]'] },
      { id: 'team-settings', hooks: ['[data-kb="menu-space-settings"]'] },
      // the two rows of the SIGNED-OUT menu (kybernos-cloud's OffMenu) that open the server's web pages; the sign-in row (`menu-connect`) has no entry here: it is never hidden
      { id: 'signup', hooks: ['[data-kb="menu-signup"]'] },
      { id: 'plans', hooks: ['[data-kb="menu-plans"]'] },
      { id: 'account', hooks: ['[data-kb="menu-account"]'] },
      { id: 'referral', hooks: ['[data-kb="menu-referral"]'] },
      { id: 'appearance', hooks: ['[data-kb="menu-appearance"]'] },
      // Display (Auto · Simple · Complete): the way out of Simple, drawn by kybernos-cloud while kybernos-mobile's seam is there; never hidden (`never`)
      { id: 'display', hooks: ['[data-kb="menu-display"]'] },
      // Language, drawn by kybernos-cloud while the Language plugin publishes its choices
      { id: 'language', hooks: ['[data-kb="menu-language"]'] },
      { id: 'settings', hooks: ['[data-kb="menu-settings"]'] },
      { id: 'website', hooks: ['[data-kb="menu-website"]'] },
      { id: 'help', hooks: ['[data-kb="menu-help"]'] },
      { id: 'feedback', hooks: ['[data-kb="menu-feedback"]'] },
      { id: 'logout', hooks: ['[data-kb="menu-logout"]'] },
    ])
    /** The Settings pages, in the order of the navigation's groups: `title` is the value of `data-kb-t` on the page's cell (KB_NAV_KEYS), `group` the group it sits in (GROUPES). */
    const KB_SETTINGS_PAGES = Object.freeze([
      { id: 'general', title: 'general', group: 'general' },
      { id: 'my-account', title: 'my account', group: 'account' },
      { id: 'referral', title: 'referral', group: 'account' },
      { id: 'remote-control', title: 'remote control', group: 'connect' },
      { id: 'kaby-connect', title: 'kybernos connect', group: 'connect' },
      { id: 'kybernos-app', title: 'kybernos app', group: 'connect' },
      { id: 'ai-models', title: 'ai providers and models', group: 'models' },
      { id: 'auto-routing', title: 'ai routing', group: 'models' },
      { id: 'workers', title: 'workers', group: 'models' },
      { id: 'vault', title: 'vault', group: 'tools' },
      { id: 'web-search', title: 'web search', group: 'tools' },
      { id: 'connectors', title: 'connectors', group: 'tools' },
      { id: 'skills', title: 'skills', group: 'tools' },
      { id: 'kaby-mcp', title: 'kaby mcp', group: 'tools' },
      { id: 'personal-data', title: 'personal data', group: 'tools' },
      { id: 'usage', title: 'usage', group: 'tools' },
      { id: 'calls', title: 'audio & video calls', group: 'calls' },
      { id: 'kaby', title: 'kaby', group: 'agents' },
      { id: 'agent-presets', title: 'agent presets', group: 'agents' },
      { id: 'automations', title: 'automations', group: 'agents' },
      { id: 'commands', title: 'commands', group: 'agents' },
      { id: 'voice', title: 'voice', group: 'look' },
      { id: 'theme', title: 'theme', group: 'look' },
      { id: 'templates', title: 'templates', group: 'look' },
      { id: 'language', title: 'language', group: 'look' },
      { id: 'memory', title: 'memory & lessons', group: 'memory' },
      { id: 'learned-skills', title: 'learned skills', group: 'memory' },
      { id: 'atlas', title: 'atlas', group: 'memory' },
      { id: 'remote-connection', title: 'remote connection', group: 'devices' },
      { id: 'remote-computers', title: 'remote computers', group: 'devices' },
      { id: 'phone-usb', title: 'android usb', group: 'devices' },
      { id: 'widget', title: 'widget', group: 'system' },
      { id: 'activity-log', title: 'activity log', group: 'system' },
      { id: 'suite', title: 'kybernos suite', group: 'system' },
      // Batch 5 (2026-12-08): the Suite's own Plugins page, drawn inside Settings; the engine's page (« built-in plugins ») is kept for « Native manager ».
      { id: 'plugins-page', title: 'plugins', group: 'system' },
      { id: 'plugins', title: 'built-in plugins', group: 'system' },
      { id: 'models', title: 'models', group: 'system' },
      { id: 'servers', title: 'servers', group: 'system' },
      { id: 'about', title: 'about', group: 'system' },
    ])
    /**
     * The ids an arrangement hides on one surface ('secondary' or 'settings'): a listed entry by its `shown`, one it does not list by `unlisted`, never one of the surface's `never`.
     * Only ids this table knows are returned. `doc` is a cleaned MENU DOC or null (nothing hidden).
     */
    const kbSurfaceHidden = (doc, surface) => {
      try {
        const spec = KB_MENU_SURFACES[surface]
        const all = surface === 'secondary' ? KB_SECONDARY_ENTRIES : (surface === 'settings' ? KB_SETTINGS_PAGES : null)
        if (spec === undefined || all === null || !kbMenuPrefsPlain(doc) || !kbMenuPrefsPlain(doc.surfaces) || !kbMenuPrefsPlain(doc.surfaces[surface]) || !Array.isArray(doc.surfaces[surface].entries)) return []
        const s = doc.surfaces[surface]
        const never = doc.trusted === true && Array.isArray(spec.trustedNever) ? spec.trustedNever : spec.never
        const listed = new Map()
        s.entries.forEach((e) => { if (kbMenuPrefsPlain(e) && typeof e.id === 'string' && typeof e.shown === 'boolean' && !listed.has(e.id)) listed.set(e.id, e.shown) })
        return all.map((x) => x.id).filter((id) => never.indexOf(id) < 0 && (listed.has(id) ? listed.get(id) === false : s.unlisted === 'hide'))
      } catch (e) { return [] }
    }
    /** In the Kybernos app whose build has a server (user agent `KybernosCaps/…where…`), an Assistant arrangement keeps Settings › Servers: it is the way to point the app's assistant at another
     *  server (a test server). The shipped preset is untouched: on a computer and in a browser it stays as it is. `doc` is a cleaned MENU DOC or null. Pure. */
    const kbSurfaceForApp = (doc, userAgent) => {
      try {
        const ua = String(userAgent === undefined || userAgent === null ? '' : userAgent)
        if (!/\bKybernosHost\/\S+ \((ios|android)\)/.test(ua) || !/(?:^|\s)KybernosCaps\/(?:[a-z0-9-]+,)*where(?=,|\s|$)/.test(ua)) return doc
        const s = doc.surfaces.settings
        const entries = s.entries.filter((e) => e.id !== 'servers').concat([{ id: 'servers', shown: true, order: s.entries.length }])
        return Object.assign({}, doc, { surfaces: Object.assign({}, doc.surfaces, { settings: Object.assign({}, s, { entries: entries }) }) })
      } catch (e) { return doc }
    }
    /** The `data-kb-t` values of the Settings pages an arrangement hides (what the search must not offer either). */
    const kbSurfaceHiddenTitles = (doc) => {
      const gone = kbSurfaceHidden(doc, 'settings')
      // « remote connection », « remote control » and « kaby mcp » are always out of the menu: they are tiles of Kybernos Connect (the merged-page rule in the menu's styles).
      return KB_SETTINGS_PAGES.filter((p) => gone.indexOf(p.id) >= 0).map((p) => p.title).concat(['remote connection', 'remote control', 'kaby mcp'])
    }
    /** The stylesheet that hides what an arrangement hides on the account menu and on Settings' navigation ('' when nothing). A group whose pages are all hidden loses its header too. */
    const kbSurfaceCss = (doc) => {
      const rules = []
      const gone = kbSurfaceHidden(doc, 'secondary')
      KB_SECONDARY_ENTRIES.filter((e) => gone.indexOf(e.id) >= 0).forEach((e) => { e.hooks.forEach((sel) => rules.push(sel + '{display:none!important}')) })
      const pages = kbSurfaceHidden(doc, 'settings')
      // `:not(#kb-surfaces-css)` is there for its weight only (an id, no cell ever has it): at a phone's width the Mobile bundle shows every page of the Settings list with a rule of five attributes
      // (`[data-kb-fold-cell]:not([data-kb-shown]) { display: flex !important }`), which would bring a hidden page back and break the locked Simple preset.
      // General (only a locked preset can hide it) is hidden in the phone layout only (the Mobile bundle's own media query): there the Settings dialog opens on the list, so nothing is left to land on;
      // in the wide two-pane layout the dialog opens ON General, and a page that is open must keep its cell.
      const KB_PHONE_MEDIA = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)'
      KB_SETTINGS_PAGES.filter((p) => pages.indexOf(p.id) >= 0).forEach((p) => {
        const rule = '[class*="navList"] [data-kb-t="' + p.title + '"]:not(#kb-surfaces-css){display:none!important}'
        rules.push(p.id === 'general' ? '@media ' + KB_PHONE_MEDIA + '{' + rule + '}' : rule)
      })
      const groups = []
      KB_SETTINGS_PAGES.forEach((p) => { if (groups.indexOf(p.group) < 0) groups.push(p.group) })
      groups.forEach((g) => {
        if (g !== 'general' && KB_SETTINGS_PAGES.filter((p) => p.group === g).every((p) => pages.indexOf(p.id) >= 0)) rules.push('[class*="navList"] [data-kb="settings-group"][data-kb-g="' + g + '"]{display:none!important}')
      })
      return rules.join('\n')
    }
    // </kb-menu-surfaces>
    // <kb-business-ui>
    // The page of a declared row: the page is the plugin's, mounted on the keyed child slot (subscription only,
    // no assumption on load order; an empty slot says so). The rows themselves are drawn by SalesMenu, with the others.
    // The real conversation of a session, for a page that keeps room for one (a ticket): held while it is shown, let go after. `view`: 'chat' or 'journal'.
    const KbBusinessChat = (p) => {
      const pair = React.useState(null)
      const ref = pair[0]
      const setRef = pair[1]
      React.useEffect(() => {
        let held = null
        let taking = false
        let off = null
        const hold = () => {
          // taking it changes the list, which calls this again
          if (held !== null || taking) return
          try {
            // a session made a moment ago reaches this list a little later
            if (sessionsSvc.list.getSnapshot().byId[p.sessionId] === undefined) return
            taking = true
            held = sessionsSvc.retain(p.sessionId, { source: 'sidebarChat', facets: { conversation: true } })
            setRef(held)
          } catch (e) { setRef(false) }
        }
        try { off = sessionsSvc.list.subscribe(hold) } catch (e) { off = null }
        hold()
        const late = setTimeout(() => { if (held === null) setRef(false) }, 15000)
        return () => { clearTimeout(late); try { if (typeof off === 'function') off() } catch (e) { /* already cleaned */ } if (held !== null) held.release() }
      }, [p.sessionId])
      if (ref === null || ref === false) return h('p', { role: 'status', className: 'kbg-empty' }, kbe(ref === null ? 'Opening the chat…' : 'This chat could not be opened.', ref === null ? 'Ouverture du chat…' : 'Ce chat n’a pas pu être ouvert.'))
      return h('div', { 'data-sidebar-chat': '', 'data-kb': 'business-chat', style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } },
        h('style', null, '[data-kb="business-chat"] :is([data-kb="ncs"],[data-kb="newchat"]){display:none!important}'
          // on a phone DSH pins the composer to the screen: `contain` makes it pin to the room the page gives the chat
          + '@media(max-width:767px){[data-kb="business-chat"]{contain:layout}}'),
        h(p.runtime.SessionProvider, { session: ref }, p.runtime.renderSlot('main.kybernos-project-chat', { view: p.view })))
    }
    const KbBusinessMount = (props) => {
      const pair = React.useState(0)
      const setTick = pair[1]
      React.useEffect(() => {
        let n = 0
        let stop = null
        try { stop = slots.subscribe('main.kybernos-business', () => setTick(n = n + 1)) } catch (e) { stop = null }
        return () => { try { if (typeof stop === 'function') stop() } catch (e) { /* already cleaned */ } }
      }, [])
      let entries = []
      try { entries = slots.entriesOfSlot('main.kybernos-business') || [] } catch (e) { entries = [] }
      const mine = entries.filter((e) => e !== null && e !== undefined && e.options !== null && e.options !== undefined && e.options.key === props.id)[0]
      if (mine !== undefined && mine.component !== null && mine.component !== undefined) return h(mine.component, { key: props.id, sessionId: typeof props.sessionId === 'string' ? props.sessionId : null, toolbar: props.toolbar === undefined ? null : props.toolbar, chat: { Chat: KbBusinessChat, runtime: { SessionProvider: props.SessionProvider, renderSlot: props.renderSlot } } })
      return h('p', { className: 'kbg-empty' }, kbt('kbui.business.off'))
    }
    // The product's own search/filter bar and its state hook go to every business page: it draws the bar in the header row (search, favourites, the view switch,
    // filters and sort, the primary action) instead of each plugin drawing a lookalike. A page without them (a test, an older core) draws a plain bar of its own.
    const kbBizToolbar = () => (typeof KbToolbar === 'function' && typeof useToolbarState === 'function' ? { KbToolbar: KbToolbar, useToolbarState: useToolbarState } : null)
    const KbBusinessView = (props) => h('div', { className: 'kbg-root', 'data-kb-page': props.id }, h(KbBusinessMount, Object.assign({}, props, { toolbar: props.toolbar === undefined || props.toolbar === null ? kbBizToolbar() : props.toolbar })))
    // </kb-business-ui>
    const kbOpenPage = (patch) => {
      // `projectTab: 'details'` (a bundle does not know the tab's translated name) opens the Details tab.
      if (patch !== null && typeof patch === 'object' && patch.projectTab === 'details') patch = Object.assign({}, patch, { projectTab: kbt('kbui.details') })
      try {
        kbLeaveSettings()
        set(patch)
        if (layoutSvc !== undefined && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function') layoutSvc.selectPanel('kybers')
        if (state.data === null && state.loading === false) load()
        return true
      } catch (e) { return false }
    }
    // The pages this sidebar really has, so a caller shows an Open button only for a page that exists here
    // (a getter: KB_CP is only known once the menu renders). Keep it in step with the rows of SalesMenu.
    Object.defineProperty(kbOpenPage, 'views', { get: () => ['teaminfo', 'project', 'tasks', 'skills'].concat(KB_CP === true ? ['connectors'] : []).concat(KB_DB === true ? ['dashboards'] : []).concat(KB_KY === true ? ['kyber'] : []).concat(kbBizMenu.ids()) })
    // window.__KB_OPEN__.crm: opens the CRM, null when it is not in the menu (the Tables send their contacts there: one list, one screen).
    Object.defineProperty(kbOpenPage, 'crm', { get: () => (kbCrmApp() === null ? null : kbOpenCrm) })
    // window.__KB_OPEN__.chat(text): a new chat with `text` already typed in the composer (the person reads it and presses send). The Plugins page uses it for
    // "Create with AI". False when no session has been mounted yet; the caller then shows the text so it can be pasted.
    kbOpenPage.chat = (text) => {
      try {
        if (typeof text !== 'string' || text.trim() === '' || text.length > 4000 || typeof kbOpenFeedbackChat !== 'function') return false
        kbOpenFeedbackChat(text)
        return true
      } catch (e) { return false }
    }
    // window.__KB_OPEN__.template(id): a new chat that starts the Discover template `id` (the Skills page asks for « skill-scout »). False when there is no such template or no chat.
    kbOpenPage.template = (id) => {
      try {
        const tpl = KB_TPLS.filter((x) => x.id === id)[0]
        if (tpl === undefined || typeof kbOpenFeedbackChat !== 'function') return false
        kbOpenFeedbackChat(kbTplChatText(tpl, kbt, kbTplPick, kbTplLangName(kbLangResolve())))
        return true
      } catch (e) { return false }
    }
    // window.__KB_OPEN__.kaby(section): Kaby's sheet in AI Agent Teams, on one of its parts (« voice », « wake »…) or its first. Settings › Kaby and
    // `__KB_KABY__.open()` (kybernos-kaby-customisation) lead here.
    kbOpenPage.kaby = (section) => kbOpenPage({ nav: 'kybers', view: 'kaby', kabySection: typeof section === 'string' ? section : null, detailPath: null, detailRoot: null })
    // window.__KB_OPEN__.conversation(): leave a Kybernos page for the Conversation it was opened from. The page is a global main panel,
    // so the current Session, its Workspace and its draft are still there; selecting null keeps them (layout.selectPanel(null)).
    kbOpenPage.conversation = () => {
      try {
        if (layoutSvc === undefined || layoutSvc === null || typeof layoutSvc.selectPanel !== 'function') return false
        layoutSvc.selectPanel(null)
        return true
      } catch (e) { return false }
    }
    try { if (typeof window !== 'undefined') window.__KB_OPEN__ = kbOpenPage } catch (e) { /* outside a browser */ }
    // <kb-module-bar>
    // What every module has in its header, whatever the plugin that draws it: window.__KB_MODULE__ = { Home, Actions, kaby } (docs/dev/applications-page.md).
    // Home: the way back to the Applications page. Actions: « Ask Kaby », one button and one mode (launcher/comments.js, served by the host: client.js is at its 4 MB cap). kaby(): its parts, for the tables.
    const KbHomeButton = () => h('button', { type: 'button', className: 'kb-home', 'data-kb': 'module-home', title: kbe('Home: all the applications', 'Home : toutes les applications'), 'aria-label': kbe('Home: all the applications', 'Home : toutes les applications'), onClick: () => window.__KB_OPEN__({ view: 'applications' }) },
      h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'currentColor', 'aria-hidden': 'true' }, [3, 9, 15].map((y) => [3, 9, 15].map((x) => h('circle', { key: x + '-' + y, cx: x, cy: y, r: 1.9 })))))
    const kbCommentsLoad = () => import('/kybernos-technique/launcher/comments.js')
    let kbKaby = null
    const kbKabyLoad = () => (kbKaby ??= kbCommentsLoad().then((m) => m.makeKabyMode({ React, portal: kbPortalDe, kbe, chat: (text) => window.__KB_OPEN__.chat(text) })))
    /** `target`: a ref to what the person asks about (an element, the frame of an app); without it, the page whose header holds the button. */
    const KbKabyMode = (props) => {
      const [kit, setKit] = React.useState(null)
      React.useEffect(() => { let live = true; kbKabyLoad().then((k) => { if (live) setKit(k) }, () => { /* an older host: no button */ }); return () => { live = false } }, [])
      return kit === null ? null : h(kit.Mode, props)
    }
    const KbModuleActions = ({ id, title, target }) => h('div', { className: 'kb-modacts', 'data-kb': 'module-actions' }, h(KbKabyMode, { id: 'page:' + id, title, target }))
    try { if (typeof window !== 'undefined') window.__KB_MODULE__ = { Home: KbHomeButton, Actions: KbModuleActions, kaby: kbKabyLoad } } catch (e) { /* outside a browser */ }
    // </kb-module-bar>
    // <kb-domain-menu>
    // The wording of the Kybernos menu follows the person's field of work (docs/dev/domain-packs.md): the labels the domain pack gives and the rows
    // it hides. The pack is read at boot and each time the choice is saved (`kb-domain-reload`), from the onboarding file and the packs the host
    // serves; the menu redraws on `kb-domain-change`. Any failure leaves the menu as it is, with its own words. The overlay is computed at each
    // draw, so a change of language needs no reload. The pages follow the same choice: their title is the menu's word (kbDomainTitle), the Creations
    // tiles come in the field's order, and `window.__KB_DOMAIN__` hands the bundles that draw the Skills, Connectors and Dashboards pages what the field
    // puts forward (they cannot see this file's state, the same way they get KbToolbar or the help card).
    let kbDomainPack = null
    let kbDomainGoals = []
    const kbDomainLang = () => { const b = String(kbLangResolve()).split(/[-_]/)[0]; return b === 'kybernos' ? 'fr' : b }
    const kbDomainLabel = (id) => {
      const t = kbObMenuOverlay(kbDomainPack, kbDomainLang()).labels[id]
      return typeof t === 'string' ? t : null
    }
    const kbDomainHome = () => (kbDomainPack !== null && Array.isArray(kbDomainPack.home) ? kbDomainPack.home : [])
    const kbDomainHides = (id) => kbObMenuOverlay(kbDomainPack, kbDomainLang()).hide.indexOf(id) >= 0
    /** The title of a page: the word the menu gives its row in this field, else the page's own title. */
    const kbDomainTitle = (id, dflt) => { const l = kbDomainLabel(id); return l !== null ? l : dflt }
    const kbDomainOn = (fn) => { try { window.addEventListener('kb-domain-change', fn) } catch (e) { return () => {} } return () => { try { window.removeEventListener('kb-domain-change', fn) } catch (e) { /* gone */ } } }
    const kbDomainFacade = {
      v: 1,
      /** `{ id, name, accent, icon }` of the saved field, in the language of the page; `null` when none. */
      field: () => (kbDomainPack === null ? null : { id: kbDomainPack.id, name: kbObPackText(kbDomainLang(), kbDomainPack.name), accent: kbDomainPack.accent, icon: kbDomainPack.icon }),
      label: kbDomainLabel,
      skills: () => kbObFieldSkills(kbDomainPack, kbDomainGoals, kbDomainLang()),
      connectors: () => kbObFieldConnectors(kbDomainPack, kbDomainGoals, kbDomainLang()),
      /** Installs one of the skills this plugin ships; resolves true when it is there (or already was). */
      installSkill: async (name) => {
        try {
          const r = await fetch('/kybernos/domain/skill', { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: String(name) }) }).then((x) => x.json())
          return r !== null && typeof r === 'object' && (r.ok === true || r.error === 'already_installed')
        } catch (e) { return false }
      },
      /** The starter kit screen of the wizard (what the field suggests, ticked, installed in one go). With a pack id, that field's kit: only the kit is installed, the look and the saved field stay (the Theme page chooses those). */
      openKit: (domain) => { try { window.dispatchEvent(new CustomEvent('kybernos:onboarding', { detail: typeof domain === 'string' && domain !== '' ? { action: 'kit', domain } : { action: 'kit' } })) } catch (e) { /* no events */ } },
      subscribe: kbDomainOn,
    }
    try { if (typeof window !== 'undefined') window.__KB_DOMAIN__ = kbDomainFacade } catch (e) { /* outside a browser */ }
    // The same facade through the versioned seam (kybernos-registry, docs/dev/plugin-contract.md): `window.__KB__.use('kybernos/core', '^1').domain`. The old global stays an alias
    // for two suite releases. The registry may load after this plugin, so it is offered again when the registry announces itself.
    const kbProvideDomain = () => { try { if (window.__KB__ !== undefined && window.__KB__ !== null && window.__KB__.version === 1) window.__KB__.provide('kybernos/core', '1.0.0', { domain: kbDomainFacade }) } catch (e) { /* the seam is optional */ } }
    kbProvideDomain()
    try { window.addEventListener('kybernos:registry', kbProvideDomain) } catch (e) { /* no events */ }
    const kbDomainMark = () => {
      try { document.documentElement.setAttribute('data-kb-domain', kbDomainPack === null ? 'none' : String(kbDomainPack.id)) } catch (e) { /* no DOM: the native panel keeps its own display */ }
    }
    kbDomainMark()
    const kbDomainLoad = async () => {
      try {
        const get = (path) => fetch(path, { cache: 'no-store', headers: { accept: 'application/json' } }).then((r) => r.json())
        const both = await Promise.all([get('/kybernos/onboarding'), get('/kybernos/domains')])
        const saved = both[0]
        const list = both[1]
        kbDomainPack = saved !== null && typeof saved === 'object' && saved.ok === true && list !== null && typeof list === 'object' && list.ok === true
          ? kbObPackOf(list.packs, saved.domain) : null
        kbDomainGoals = kbDomainPack !== null && Array.isArray(saved.goals) ? saved.goals.filter((g) => typeof g === 'string') : []
      } catch (e) { kbDomainPack = null; kbDomainGoals = [] }
      kbDomainMark()
      try { window.dispatchEvent(new CustomEvent('kb-domain-change')) } catch (e) { /* no events */ }
    }
    // </kb-domain-menu>
    // <kb-menu-registry>
    // The rows this install draws, decided in ONE place for the menu (SalesMenu) and for the entry registry the Theme page reads (`window.__KB_MENU_ENTRIES__`),
    // so the page can never offer a row the menu does not have. Fixed rows: the flags below; declared rows (a plugin's `window.__KB_MENU__`): unless a Creations source folds them.
    const kbMenuFlags = () => ({
      cloudcomputer: KB_SHOW_CLOUD_COMPUTER_ROW === true && KB_KY === true,
      kyber: KB_KY === true,
      dashboards: KB_DB === true && kbCreationSources.folds('dashboards') !== true,
      connectors: KB_CP === true,
      documents: KB_SHOW_DOCS === true && kbDomainHides('documents') === false,
    })
    const kbMenuDeclared = () => kbBizMenu.list().filter((r) => kbCreationSources.folds(r.id) !== true)
    /** The name of a row in the page language when the person has not renamed it: Kaby's own name, the field's word (fixed rows only: no pack renames a plugin's row), else the dictionary's. */
    const kbMenuDefaultName = (id) => {
      if (id === 'applications') return 'Applications'
      const d = kbMenuFixed(id)
      if (d === null) {
        const r = kbBizMenu.list().filter((x) => x.id === id)[0]
        return r === undefined ? id : kbBizLabel(r, kbt, kbDomainLang())
      }
      const own = id === 'kyber' ? kbKabyMe() : null
      if (own !== null) return own.name
      const field = kbDomainLabel(id)
      return field !== null ? field : kbt(d.nameKey)
    }
    const kbMenuEntries = (() => {
      const api = {
        v: 1,
        /** The attribute every row button the menu draws carries (`data-kb-row="<id>"`): the hook to find a row by, never its translated label. */
        hook: 'data-kb-row',
        /** The attribute that finds an entry of each surface: the main menu's rows, the account menu's items (kybernos-cloud's `data-kb`), the Settings navigation's cells. */
        hooks: Object.freeze({ main: 'data-kb-row', secondary: 'data-kb', settings: 'data-kb-t' }),
        /**
         * `{ id, icon, name }` of the entries of a surface, in the default order (frozen). `surface`: 'main' (the default: the rows this install draws now), 'secondary' (the account menu) or
         * 'settings' (the Settings pages). `icon` is the icon-set entry id of window.__KB_ICONSETS__ or null (always null off the main menu). Off the main menu an entry also says whether it
         * is `locked` (it can never be hidden) and a Settings page its `group` and the group's name.
         */
        list: (surface) => {
          try {
            if (surface === 'secondary') return Object.freeze(KB_SECONDARY_ENTRIES.map((e) => Object.freeze({ id: e.id, icon: null, name: kbt('menu.acct.' + e.id), locked: KB_MENU_SURFACES.secondary.never.indexOf(e.id) >= 0 })))
            if (surface === 'settings') return Object.freeze(KB_SETTINGS_PAGES.map((p) => Object.freeze({ id: p.id, icon: null, name: kbt('menu.page.' + p.id), locked: KB_MENU_SURFACES.settings.never.indexOf(p.id) >= 0, group: p.group, groupName: p.group === 'general' ? '' : kbt('settings.group.' + p.group) })))
            return Object.freeze(kbMenuEntryList(kbMenuFlags(), kbMenuDeclared().map((r) => r.id), kbMenuDefaultName, KB_MENU_DEFAULT_OFF.concat(kbMenuDeclared().filter((r) => r.defaultShown === false).map((r) => r.id))))
          } catch (e) { return Object.freeze([]) }
        },
        /** `fn()` runs when the list changes (a plugin declares or drops a row, a Creations source folds one); returns the function that stops it. */
        subscribe: (fn) => {
          if (typeof fn !== 'function') return () => {}
          const call = () => { try { fn() } catch (e) { /* a listener that is gone */ } }
          const stops = []
          try { stops.push(kbBizMenu.subscribe(call)) } catch (e) { /* no declared rows */ }
          try { stops.push(kbCreationSources.subscribe(call)) } catch (e) { /* no sources */ }
          return () => { stops.forEach((s) => { try { if (typeof s === 'function') s() } catch (e) { /* already stopped */ } }) }
        },
      }
      try { if (typeof window !== 'undefined') window.__KB_MENU_ENTRIES__ = api } catch (e) { /* outside a browser */ }
      return api
    })()
    // </kb-menu-registry>
    // <kb-menu-surfaces-apply>
    // What is hidden on the account menu and on Settings' navigation, written as one stylesheet (`#kb-surfaces-css`) and an `on` mark on <html> (`data-kb-surfaces`). The arrangement it follows
    // (kbSurfaceDoc, also the one the main menu's rows follow): in Simple mode (class `kb-simple` on <html>, resolved once per load by kybernos-mobile: the person's choice, else the shell's word, else a touch device; Complete elsewhere) the locked « Simple »
    // preset the Theme plugin publishes (`window.__KB_THEME_LOCKED__`), and nothing at all when that preset cannot be read (Simple then shows the full app's screens unfiltered); in Complete, the person's own arrangement (kbMenuPrefsRead). Redone when the arrangement
    // moves (`kb-menu-prefs-change`, the `storage` event of its key, `kb-locked-presets-ready`).
    /** Whether the page is in Simple mode: the class the mode's resolver puts on <html>; a page whose host does not carry that resolver (an older Mobile bundle) falls back to the phone shell's own class, which meant the same. */
    const kbSimpleMode = () => {
      try {
        const root = document.documentElement
        if (typeof root.hasAttribute === 'function' && root.hasAttribute('data-kb-mode')) return root.classList.contains('kb-simple')
        return root.classList.contains('kb-simple') || root.classList.contains('kb-kaby')
      } catch (e) { return false }
    }
    /** The locked preset a Simple page follows: Creator's when the person chose Creator (Assistant's menu plus « Creations »), else Assistant's (also when the Theme ships no Creator). */
    const kbSimplePreset = (lock) => {
      const creator = document.documentElement.getAttribute('data-kb-mode-pref') === 'creator' ? lock.get('locked-creator') : null
      return creator !== null && creator !== undefined ? creator : lock.get('locked-simple')
    }
    /** The arrangement the surfaces follow now (a cleaned MENU DOC) or null. */
    const kbSurfaceDoc = () => {
      try {
        if (kbSimpleMode()) {
          const lock = window.__KB_THEME_LOCKED__
          return kbMenuPrefsPlain(lock) && lock.v === 1 && typeof lock.get === 'function' ? kbSurfaceForApp(kbMenuPrefsClean(kbSimplePreset(lock), true), typeof navigator === 'undefined' ? '' : navigator.userAgent) : null
        }
      } catch (e) { return null }
      return kbMenuPrefsRead()
    }
    let kbSurfaceNavWatch = null
    const kbSurfacesApply = () => {
      try {
        const doc = kbSurfaceDoc()
        const css = doc === null ? '' : kbSurfaceCss(doc)
        let el = document.getElementById('kb-surfaces-css')
        if (css === '') {
          if (el !== null) el.remove()
          document.documentElement.removeAttribute('data-kb-surfaces')
        } else {
          if (el === null) { el = document.createElement('style'); el.id = 'kb-surfaces-css'; document.head.appendChild(el) }
          if (el.textContent !== css) el.textContent = css
          document.documentElement.setAttribute('data-kb-surfaces', 'on')
        }
        // Settings' navigation is organised a quarter of a second after React draws it (the cell's hook is written then): while a page is hidden the organiser runs at once instead, so a hidden page is never seen.
        const watch = kbSurfaceHidden(doc, 'settings').length > 0
        if (watch && kbSurfaceNavWatch === null && typeof MutationObserver === 'function') {
          let queued = false
          kbSurfaceNavWatch = new MutationObserver(() => {
            if (queued || typeof kbNavRefresh !== 'function' || document.querySelector('[class*="navList"] [class*="navCell"]:not([data-kb-t])') === null) return
            queued = true
            window.requestAnimationFrame(() => { queued = false; try { if (typeof kbNavRefresh === 'function') kbNavRefresh() } catch (e) { /* nav gone */ } })
          })
          kbSurfaceNavWatch.observe(document.body, { childList: true, subtree: true })
        } else if (!watch && kbSurfaceNavWatch !== null) { kbSurfaceNavWatch.disconnect(); kbSurfaceNavWatch = null }
      } catch (e) { /* the surfaces keep what they had */ }
    }
    ctx.effect(() => {
      kbSurfacesApply()
      const onStorage = (ev) => { if (ev === null || ev === undefined || ev.key === null || ev.key === KB_MENU_PREFS_KEY) kbSurfacesApply() }
      try { window.addEventListener('kb-menu-prefs-change', kbSurfacesApply); window.addEventListener('kb-locked-presets-ready', kbSurfacesApply); window.addEventListener('storage', onStorage) } catch (e) { return undefined }
      return () => {
        try { window.removeEventListener('kb-menu-prefs-change', kbSurfacesApply); window.removeEventListener('kb-locked-presets-ready', kbSurfacesApply); window.removeEventListener('storage', onStorage) } catch (e) { /* gone */ }
        try { if (kbSurfaceNavWatch !== null) { kbSurfaceNavWatch.disconnect(); kbSurfaceNavWatch = null } const el = document.getElementById('kb-surfaces-css'); if (el !== null) el.remove(); document.documentElement.removeAttribute('data-kb-surfaces') } catch (e) { /* gone */ }
      }
    }, 'kybers: menu surfaces (account menu, Settings pages)')
    // The actions under an answer shown by a tap, on a phone (kb-msg-actions-tap, above): nothing happens on a computer.
    ctx.effect(() => {
      try { return kbMsgActionsTap(document, window, { edit: (t) => { kbPrefillDraft(t, 0, undefined, true) }, editLabel: () => kbt('kbui.msg.edit') }).start() } catch (e) { return undefined }
    }, 'kybers: message actions on a tap (phone)')
    // </kb-menu-surfaces-apply>
    // <kb-menu-active>
    /** The page the sidebar rows read as « on screen ». `panelId` is the layout's selected panel (undefined when this engine tells none),
     *  `view` the page the store holds, `kabyChat` whether the chat on screen is Kaby's. The store keeps the page the person LEFT, and opening a
     *  chat (Kaby's included) does not touch it: a page row is selected only while our panel is on screen; in a chat none is, and the Kaby row is
     *  when the chat is Kaby's. */
    const kbMenuShown = (panelId, view, kabyChat) => {
      if (panelId === undefined || panelId === 'kybers') return view
      if (panelId === null) return kabyChat === true ? 'kyber' : 'chat'
      return 'panel'
    }
    // </kb-menu-active>
    // <kb-folded-dot>
    /** What the dot of a row that Creations took over says: the source it comes from and how many wait (« 1 suggestion is waiting for you in Dashboards »), and the page a tap
     *  on the dot opens (the row the source stands in for). `src` is a creation source (kbCreationSources.list()), `n` the count it published. Pure. */
    const kbFoldedDot = (src, n, lang, kind) => {
      const base = kind === 'need' ? 'menu.need.src' : 'menu.review.src'
      return {
        label: kbt(n === 1 ? base + '.1' : base).replace('{n}', String(n)).replace('{name}', kbSrcWord(src.label, lang)),
        view: src.foldsRow,
      }
    }
    // </kb-folded-dot>
    // The sign next to a menu row: a ring that turns while something works, a dot that pulses while something waits for the person (and a number for what is to connect).
    // On Creations, the dot of a source folded into it (`props.source`: Dashboards' suggestions) names that source and the count, and a tap on the dot opens the page that waits
    // (`props.onOpen(view)`; the row itself opens Creations, and stays the way in for the keyboard). The dot of a row's own state keeps the generic words.
    const KbRowState = (props) => {
      const bump = React.useState(0)[1]
      React.useEffect(() => KB_MENU_STATE.subscribe(() => bump((n) => n + 1)), [])
      const v = KB_MENU_STATE.get(props.k)
      if (v === null || (v.running !== true && !(v.review > 0) && !(v.need > 0))) return null
      const from = props.source !== undefined && props.source !== null && v.review > 0 ? kbFoldedDot(props.source, v.review, kbDomainLang()) : null
      const needFrom = props.source !== undefined && props.source !== null && v.need > 0 ? kbFoldedDot(props.source, v.need, kbDomainLang(), 'need') : null
      const openFrom = from !== null && typeof props.onOpen === 'function' ? (e) => { try { e.stopPropagation() } catch (x) { /* no event */ } props.onOpen(from.view) } : undefined
      const openNeed = needFrom !== null && typeof props.onOpen === 'function' ? (e) => { try { e.stopPropagation() } catch (x) { /* no event */ } props.onOpen(needFrom.view) } : undefined
      return h('span', { className: 'kb-rowstate' },
        v.running === true ? h('span', { className: 'kb-spin', role: 'status', 'aria-label': kbt('menu.working') }) : null,
        v.review > 0 ? h('span', { className: 'kb-ping', role: 'img', 'aria-label': from !== null ? from.label : kbt('menu.review'), title: from !== null ? from.label : undefined, onClick: openFrom, style: openFrom !== undefined ? { cursor: 'pointer' } : undefined }) : null,
        v.need > 0 ? h('span', { className: 'kb-ping', role: 'img', 'aria-label': needFrom !== null ? needFrom.label : kbt('menu.connect'), title: needFrom !== null ? needFrom.label : undefined, onClick: openNeed, style: openNeed !== undefined ? { cursor: 'pointer' } : undefined }) : null,
        v.need > 0 ? h('span', { className: 'kb4-badge' }, String(v.need)) : null)
    }
    // Watches the automations from the menu, which is always on screen: their count, the suggestions waiting, and whether one is working now
    // (the latest run's session, read from the sessions list the menu already follows). The Automations page reads the same state.
    const useKbTasksWatch = (uss) => {
      const pairsState = React.useState([])
      const pairs = pairsState[0]
      React.useEffect(() => {
        let dead = false
        const pull = () => {
          try {
            host.call('kybers/tasks', { action: 'list' }).then((res) => {
              if (dead === true || res === null || res === undefined || res.ok !== true || Array.isArray(res.tasks) !== true) return
              kbPublishTasks(res.tasks)
              pairsState[1](kbTasksLastSessions(res.tasks))
            }).catch(() => { /* an old host without the route */ })
          } catch (e) { /* no host */ }
        }
        pull()
        const iv = setInterval(pull, 20000)
        return () => { dead = true; clearInterval(iv) }
      }, [])
      // The hook is called at EVERY render (a hook called only once there are runs to look at changes the hook count between two renders and React throws, which took the whole menu down):
      // with nothing to look at, the selector answers an empty string.
      const runningKey = (typeof uss === 'function')
        ? uss((st) => (pairs.length === 0 ? '' : kbTasksRunningIds(pairs, st !== null && st !== undefined ? st.byId : null, (() => { try { const s = kbPinsStatusSource(); return s !== null ? s.getSnapshot() : null } catch (e) { return null } })()).join(',')))
        : ''
      React.useEffect(() => {
        const prev = KB_MENU_STATE.get('tasks')
        KB_MENU_STATE.set('tasks', Object.assign({}, prev !== null ? prev : {}, { running: runningKey !== '', ids: runningKey === '' ? [] : runningKey.split(',') }))
      }, [runningKey])
    }
    const SalesMenu = (p0) => {
      const s = useStore()
      // A change of menu icon set redraws the rows (the registry is read at render).
      const icoSetter = React.useState(0)[1]
      React.useEffect(() => {
        const onSet = () => icoSetter((n) => n + 1)
        window.addEventListener('kb-icons-change', onSet)
        window.addEventListener('kb-domain-change', onSet)
        return () => { window.removeEventListener('kb-icons-change', onSet); window.removeEventListener('kb-domain-change', onSet) }
      }, [])
      React.useEffect(() => { if (state.data === null && state.loading === false) load() }, [])
      // A row that a Creations source stands in for (Dashboards, Apps) leaves the menu while that source is declared: the menu redraws when one appears or goes.
      React.useEffect(() => kbCreationSources.subscribe(() => icoSetter((n) => n + 1)), [])
      // The rows a plugin declares (window.__KB_MENU__) are drawn here with the others: a row declared or dropped redraws the menu.
      React.useEffect(() => kbBizMenu.subscribe(() => icoSetter((n) => n + 1)), [])
      // The person's arrangement (kb-menu-prefs): the Theme page announces each write, another window of the app is heard through `storage`.
      React.useEffect(() => {
        const onPrefs = () => icoSetter((n) => n + 1)
        const onStorage = (e) => { if (e === null || e === undefined || e.key === null || e.key === KB_MENU_PREFS_KEY) onPrefs() }
        // the locked preset of Simple may be published a moment after the first draw (`kb-locked-presets-ready`)
        try { window.addEventListener('kb-menu-prefs-change', onPrefs); window.addEventListener('kb-locked-presets-ready', onPrefs); window.addEventListener('storage', onStorage) } catch (e) { return undefined }
        return () => { try { window.removeEventListener('kb-menu-prefs-change', onPrefs); window.removeEventListener('kb-locked-presets-ready', onPrefs); window.removeEventListener('storage', onStorage) } catch (e) { /* gone */ } }
      }, [])
      const c = navCounts(s.data)
      const arts = (s.data !== null && s.data !== undefined && Array.isArray(s.data.artifacts) === true) ? s.data.artifacts : []
      // The host lists at most 500 files and flags a cut list: the badge then reads « 500+ » (kbArtCountLabel).
      const artsCut = s.data !== null && s.data !== undefined && s.data.artifactsCut === true
      const uw = (p0 !== null && p0 !== undefined) ? p0.useWorkspaces : null
      const snapW = (typeof uw === 'function') ? uw((st) => st) : null
      const wsCount = (snapW !== null && snapW !== undefined && Array.isArray(snapW.items) === true) ? snapW.items.length : null
      // Which row is selected follows what is on screen (the engine's own rows do the same): the selected panel, and the chat open in it.
      // Kaby's chat becomes known after the first render (its bundle reads the pointer then and says so with an event).
      const upi = (p0 !== null && p0 !== undefined) ? p0.usePanelInfo : null
      const panelId = (typeof upi === 'function') ? upi((info) => info.activePanelId) : undefined
      const uss = (p0 !== null && p0 !== undefined) ? p0.useSessions : null
      const curSid = (typeof uss === 'function')
        ? uss((st) => { const cur = Object.values(st.byId).find((x) => x.retainedBy !== undefined && x.retainedBy !== null && (x.retainedBy.mainView || 0) > 0); return cur === undefined ? null : cur.id })
        : null
      const kabyPair = React.useState(0)
      React.useEffect(() => {
        const onKaby = () => kabyPair[1]((n) => n + 1)
        // `kb-kaby-profile`: the name or the portrait the person gave Kaby changed (kybernos-kaby-customisation).
        try { window.addEventListener('kb-kyby-session', onKaby); window.addEventListener('kb-kaby-profile', onKaby) } catch (e) { return undefined }
        return () => { try { window.removeEventListener('kb-kyby-session', onKaby); window.removeEventListener('kb-kaby-profile', onKaby) } catch (e) { /* gone */ } }
      }, [])
      let kabyChat = false
      try { kabyChat = typeof curSid === 'string' && window.__KB_KYBER__ !== undefined && typeof window.__KB_KYBER__.isKybySession === 'function' && window.__KB_KYBER__.isKybySession(curSid) === true } catch (e) { kabyChat = false }
      const shown = kbMenuShown(panelId, s.view, kabyChat)
      const kabyMe = kbKabyMe()
      const canPanel = layoutSvc !== undefined && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function'
      const teams = kbTeams(s.data)
      const sel = kbSelectedTeam(s.data)
      const pickOpen = state.newChatOpen === true
      // Le menu lateral est un conteneur defilant (overflow-y:auto) : un popover
      // en position:absolute y est coupe a la hauteur du menu (verifie en vrai :
      // 136 px visibles sur 424). On l'ancre donc en position:fixed sur la mesure
      // du bouton, et on re-mesure au redimensionnement et au defilement.
      const pickAnchorPair = React.useState(null)
      const pickAnchor = pickAnchorPair[0]
      const setPickAnchor = pickAnchorPair[1]
      React.useEffect(() => {
        if (pickOpen !== true) { setPickAnchor(null); return undefined }
        const measure = () => {
          try {
            const el = document.querySelector('.kb4-menu .kb4-ncwrap')
            if (el === null || el === undefined || typeof el.getBoundingClientRect !== 'function') return
            const r = el.getBoundingClientRect()
            setPickAnchor({ left: Math.round(r.left), top: Math.round(r.bottom + 6), width: Math.round(r.width) })
          } catch (e) { /* pas de mise en page disponible */ }
        }
        measure()
        window.addEventListener('resize', measure)
        window.addEventListener('scroll', measure, true)
        return () => {
          window.removeEventListener('resize', measure)
          window.removeEventListener('scroll', measure, true)
        }
      }, [pickOpen])
      // Le « Workspaces » du pied natif (demande du 28/10) : il devient un lien vers la page Workspaces du plugin. Le pied est
      // rendu par l'hôte, le plugin n'y a pas de prise : un écouteur de document (posé plus bas) reconnaît le libellé et
      // renvoie cet événement. On se réinscrit à chaque rendu, donc `openPage` capturé est toujours le frais.
      React.useEffect(() => {
        const ouvrir = () => openPage({ view: 'projects' })
        window.addEventListener('kybernos:menu:projects', ouvrir)
        return () => window.removeEventListener('kybernos:menu:projects', ouvrir)
      })
      // ── Barre de progression des objectifs (sidebar)
      const KbProgressBar = () => {
        const [prog, setProg] = React.useState(null)
        React.useEffect(() => kbProgressSubscribe(setProg), [])
        if (prog === null || prog === undefined) return null
        const goals = prog.goals || {}
        const keys = Object.keys(goals)
        if (keys.length === 0) return null
        // Afficher le premier objectif (ou le plus récent)
        const gk = keys[keys.length - 1]
        const g = goals[gk]
        if (g === null || g === undefined) return null
        const entries = Array.isArray(g.entries) ? g.entries : []
        if (entries.length === 0) return null
        const best = typeof g.best_score === 'number' ? g.best_score : 0
        const bestMax = typeof g.best_max === 'number' ? g.best_max : 1
        const pct = bestMax > 0 ? Math.round((best / bestMax) * 100) : 0
        return h('div', { className: 'kbp-bar', title: gk + ' — ' + best + '/' + bestMax },
          h('div', { className: 'kbp-title' },
            h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } }, Icon('target', 14), kbe('Progress')),
            h('span', { className: 'kbp-pct' }, pct + '%')),
          h('div', { className: 'kbp-track' },
            h('div', { className: 'kbp-fill', style: { width: pct + '%' } })),
          h('div', { className: 'kbp-detail' }, best + ' / ' + bestMax + ' · ' + entries.length + (entries.length > 1 ? kbe(' attempts') : kbe(' attempt'))))
      }
      // In the icon rail the label is hidden: the row names itself (a screen reader, and a tooltip of its own, instead of the
      // group's « Kybernos » for all eight pages).
      // The arrangement in use, read at each draw (synchronous: the first paint has it): the person's own, or in the phone's Simple mode (`kb-kaby`) the locked « Simple » preset, the same
      // document the account menu and the Settings pages follow (kbSurfaceDoc). Its name for a row comes first, then the default name
      // (Kaby's own name, the field's word, the dictionary's: kbMenuDefaultName). Every row button carries `data-kb-row="<id>"`, the hook the Theme page finds a row by.
      const prefs = kbSurfaceDoc()
      const prefsLang = kbDomainLang()
      const row = (id, ico, badge, active, onClick, extra) => {
        // Kaby's row carries what the person gave it (kybernos-kaby-customisation): their picture, else the chosen character, in place of the icon.
        const kabyOwn = id === 'kyber' && kabyMe !== null
        const mine = kbMenuLabelOf(prefs, id, prefsLang)
        const label = mine !== null ? mine : kbMenuDefaultName(id)
        const faceNode = kabyOwn && kabyMe.portrait === null ? kbKabyRowFace() : null
        const iconNode = kabyOwn && kabyMe.portrait !== null ? h('img', { className: 'kb4-kabyav', src: kabyMe.portrait.url, alt: '', 'data-kb': 'kb-kaby-row-portrait' }) : (faceNode !== null ? faceNode : kbMenuIcon(id, ico, active === true))
        return h('button', { type: 'button', key: id, className: 'kb4-item' + (active === true ? ' on' : ''), 'aria-label': label, title: label, 'data-kb-row': id, onClick },
        h('span', { className: 'kb4-ico' }, iconNode), h('span', { className: 'kb4-lab' }, label),
        (badge !== null && badge !== undefined && (typeof badge === 'string' ? badge !== '' : badge > 0)) ? h('span', { className: 'kb4-badge' }, String(badge)) : null,
        h('span', { className: 'kb4-end' }, extra === undefined ? null : extra)) }
      const ncCloud = useNcCloud()
      useKbTasksWatch(uss)
      const openPage = (patch) => { set(patch); try { if (canPanel === true) layoutSvc.selectPanel('kybers') } catch (e) { } if (state.data === null && state.loading === false) load() }
      // Le popover recouvre le contenu : il se ferme au clic extérieur et à Échap.
      React.useEffect(() => {
        if (pickOpen !== true) return undefined
        const onDown = (e) => {
          try {
            const t = (e !== null && e !== undefined) ? e.target : null
            // Tout ce qui vit dans l'enveloppe (bouton ET selecteur) ne ferme pas.
            if (t !== null && t !== undefined && typeof t.closest === 'function' && t.closest('.kb4-ncwrap') !== null) return
          } catch (e2) { /* cible sans closest */ }
          set({ newChatOpen: false })
        }
        const onKey = (e) => { if (e !== null && e !== undefined && e.key === 'Escape') set({ newChatOpen: false }) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [pickOpen])
      // The rows, each built the way it always was; `rowOf` takes the line icon from the table (KB_MENU_FIXED). Which rows this install draws and in which order
      // is kbMenuDefaultIds (flags: kbMenuFlags; plugin-declared rows: kbMenuDeclared, flat after Agent Teams, no pack renames them, docs/dev/business-menu.md).
      const rowOf = (id, badge, active, onClick, extra) => row(id, Icon(kbMenuFixed(id).classic, 15), badge, active, onClick, extra)
      const declared = kbMenuDeclared()
      const onAgents = shown === 'kybers' || shown === 'gallery' || shown === 'kaby' || shown === 'teamedit' || shown === 'teaminfo' || shown === 'detail' || shown === 'marketplace' || shown === undefined || shown === null || shown === 'spokesperson'
      const built = {
        // The Cloud Computer, right under « New chat »: its state is the dot. It opens the Kaby page, which holds the computer's details.
        // Hidden for now (KB_SHOW_CLOUD_COMPUTER_ROW): the page and the new-chat card still show the computer.
        cloudcomputer: () => rowOf('cloudcomputer', null, false, () => openPage({ view: 'kyber' }),
          (kbNcDot(ncCloud.kind) === '' ? null : h('span', { className: 'kb4-dot ' + kbNcDot(ncCloud.kind), 'aria-label': kbt('kbnc.cc.' + ncCloud.kind) }))),
        // The Kaby row opens Kaby's own conversation: a native DSH chat (kybernos-kyber makes it the first time and remembers it). Without that
        // bundle's hook, or when the chat cannot open, it falls back to the page of the same bundle.
        kyber: () => rowOf('kyber', null, shown === 'kyber', () => {
          let opened = null
          try { if (window.__KB_KYBER__ && typeof window.__KB_KYBER__.openChat === 'function') opened = window.__KB_KYBER__.openChat() } catch (e) { opened = null }
          if (opened === null || typeof opened.then !== 'function') { openPage({ view: 'kyber' }); return }
          opened.then((ok) => { if (ok !== true) openPage({ view: 'kyber' }) }).catch(() => openPage({ view: 'kyber' }))
        }),
        // Dashboards is a Creations source (kybernos-dashboards declares it): its row goes while that source is there. The page is still reachable from Creations.
        dashboards: () => rowOf('dashboards', null, shown === 'dashboards', () => openPage({ view: 'dashboards' }), h(KbRowState, { k: 'dashboards' })),
        // Search everywhere (kybernos-search) is no longer a menu row: its icon sits at the top of the sidebar, next to « Collapse », and ⌘K opens it.
        tasks: () => rowOf('tasks', (KB_TASKS_COUNT !== null && KB_TASKS_COUNT !== undefined) ? KB_TASKS_COUNT : 0, shown === 'tasks', () => openPage({ view: 'tasks' }), h(KbRowState, { k: 'tasks' })),
        connectors: () => rowOf('connectors', 0, shown === 'connectors', () => openPage({ view: 'connectors' }), h(KbRowState, { k: 'connectors' })),
        skills: () => rowOf('skills', c.skills, shown === 'skills', () => openPage({ view: 'skills' }), h(KbLearnedDot)),
        // Two entries of the same page (kbAgentsAt): the one that is lit is the list the page stands on.
        aiagents: () => rowOf('aiagents', s.data === null || s.data === undefined ? 0 : c.agents + 1, onAgents && s.agentsAt !== 'teams', () => openPage(kbAgentsAt('agents'))),
        aiteams: () => rowOf('aiteams', c.teams, onAgents && s.agentsAt === 'teams', () => openPage(kbAgentsAt('teams'))),
        // The states of the rows Creations took over (Kaby's suggestions waiting on Dashboards, an app that needs a connection) show on this row now.
        deliverables: () => rowOf('deliverables', arts.length > 0 ? kbArtCountLabel(arts.length, artsCut) : 0, shown === 'artifacts' || shown === 'artview' || (typeof shown === 'string' && kbCreationSources.folds(shown) === true), () => openPage({ view: 'artifacts' }),
          kbCreationSources.list().filter((sx) => sx.foldsRow !== null).map((sx) => h(KbRowState, { key: sx.id, k: sx.foldsRow, source: sx, onOpen: (view) => openPage({ view }) }))),
        documents: () => rowOf('documents', c.docs, shown === 'documents', () => openPage({ view: 'documents' })),
      }
      for (const r of declared) built[r.id] = () => row(r.id, Icon(r.icon, 15) || Icon('layers', 15), 0, shown === r.id, () => openPage({ view: r.id }), h(KbRowState, { k: r.id }))
      const rowsShown = kbMenuArrange(kbMenuDefaultIds(kbMenuFlags(), declared.map((r) => r.id)).filter((id) => typeof built[id] === 'function').map((id) => ({ id, node: built[id](), off: KB_MENU_DEFAULT_OFF.indexOf(id) >= 0 || declared.some((r) => r.id === id && r.defaultShown === false) })), prefs).filter(r => !['kaby-docs','studio','deliverables'].includes(r.id))
      rowsShown.push({id:'applications', node:row('applications', Icon('layoutGrid',15) || Icon('layers',15),0,shown === 'applications',()=>openPage({view:'applications'}))})
      return h('div', { className: 'kb4-menu', onClick: (e) => { try { e.stopPropagation() } catch (e2) { } } },
        // Le selecteur est rendu DANS cette enveloppe positionnee : c'est ce qui
        // le fait apparaitre sous le bouton au lieu de la racine de l'app.
        h('div', { className: 'kb4-ncwrap' },
          // The two halves (the button and the chevron « start this chat with… ») are hidden behind KB_SHOW_NEWCHAT_SPLIT (01/11/2026): one simple
          // button now starts a plain chat, with no kyber to choose. Nothing of the picker is removed — the flag brings it back as it was.
          KB_SHOW_NEWCHAT_SPLIT === true
            ? h('div', { className: 'kb4-split' + (pickOpen === true ? ' open' : '') },
              h('button', {
                type: 'button',
                className: 'kb4-newchat',
                disabled: state.newChatBusy === true,
                'aria-busy': state.newChatBusy === true ? 'true' : 'false',
                title: sel === null ? kbt('menu.newchat') : kbt('menu.newchat') + ' — ' + sel.label,
                onClick: () => kbStartChatWith(sel),
              },
              h('span', { className: 'kb4-plus' }, Icon('plus', 15)),
              h('span', { className: 'kb4-ncol' },
                h('span', { className: 'kb4-nct' }, kbt('menu.newchat')),
                h('span', { className: 'kb4-ncs' }, sel === null ? kbt('menu.newchat.sub') : kbt('menu.newchat.with') + ' ' + sel.label))),
              h('button', {
                type: 'button',
                className: 'kb4-chevbtn',
                'aria-expanded': pickOpen === true ? 'true' : 'false',
                'aria-label': kbt('menu.newchat.pick'),
                title: kbt('menu.newchat.pick'),
                onClick: (e) => { try { e.stopPropagation() } catch (e2) { /* pas d'evenement */ } set({ newChatOpen: pickOpen === true ? false : true }) },
              }, h('span', { className: 'kb4-chev' }, Icon('chevronDown', 14))))
            : h('button', {
              type: 'button',
              className: 'kb4-newchat kb4-ncsolo',
              'data-kb': 'new-chat',
              'aria-label': kbt('menu.newchat'),
              disabled: state.newChatBusy === true,
              'aria-busy': state.newChatBusy === true ? 'true' : 'false',
              title: kbt('menu.newchat'),
              onClick: () => kbStartPlainChat(),
            },
            h('span', { className: 'kb4-plus' }, Icon('plus', 15)),
            h('span', { className: 'kb4-nct' }, kbt('menu.newchat'))),
          (KB_SHOW_NEWCHAT_SPLIT === true && pickOpen === true ? kbTeamPicker(teams, sel, () => openPage(kbAgentsAt('teams')), pickAnchor) : null)),
        // The rows, in the person's arrangement (kbMenuArrange): the default order and the rows this install draws come from kbMenuDefaultIds, the rows themselves from `built` above.
        rowsShown.map((r) => r.node),
        h(KbPinnedAppsBlock, { shown, pinnedAppId: state.pinnedAppId, openPage, artifacts: arts }),
        // Runs n'est plus ici : c'est un onglet de conversation, à côté de
        // section Réglages restent en place, seule l'entrée de la barre disparaît.
        // ── Barre de progression des objectifs
        h(KbProgressBar, null))
    }
    // V2-B5: DSH wraps sidebar.panellist items in `<button class="...panelRow">`. Portal SalesMenu into a sibling
    // `<div class="kb4-menu-host">` inside `[class*="panelEntry"]` so no navigation `<button>` nests inside another `<button>`.
    const SalesMenuSlot = (p0) => {
      const anchorRef = React.useRef(null)
      const [hostEl, setHostEl] = React.useState(null)
      const useIso = typeof window !== 'undefined' && typeof React.useLayoutEffect === 'function' ? React.useLayoutEffect : React.useEffect
      useIso(() => {
        try {
          const a = anchorRef.current
          if (a === null || a === undefined || typeof a.closest !== 'function' || typeof document === 'undefined') return undefined
          const row = a.closest('button[class*="panelRow"]')
          // DSH 0.2.2-rc.1 (the engine of the cloud computers) puts the row straight in the list, with no panelEntry box: the row's parent holds the menu then.
          const entry = row !== null ? (row.closest('[class*="panelEntry"]') || row.parentElement) : null
          if (row === null || entry === null) return undefined
          let box = entry.querySelector(':scope > .kb4-menu-host')
          let owned = false
          if (box === null) {
            box = document.createElement('div')
            box.className = 'kb4-menu-host'
            entry.insertBefore(box, row.nextSibling)
            owned = true
          }
          setHostEl(box)
          return () => { setHostEl(null); if (owned && box.parentNode !== null) box.parentNode.removeChild(box) }
        } catch (e) { return undefined }
      }, [])
      if (hostEl !== null && kbPortal !== null) {
        return h(React.Fragment, null, h('span', { className: 'kb4-menu-anchor', ref: anchorRef, 'aria-hidden': 'true' }), kbPortal(h(SalesMenu, p0), hostEl))
      }
      if (kbPortal !== null && typeof document !== 'undefined') {
        return h('span', { className: 'kb4-menu-anchor', ref: anchorRef, 'aria-hidden': 'true' })
      }
      return h(SalesMenu, p0)
    }
    // ── menu maquette : au-dessus des workspaces, conversations natives
    ctx.effect(() => slots.inject('sidebar.panellist', () => slots.register({ name: 'sidebar.panellist', id: 'kybers-menu', order: 5, label: kbt('kbui.kybernos') }, SalesMenuSlot)), 'kybers: menu kybernos panellist');
    // ── the native « More » row of the sidebar
    // Its menu holds two rows drawn by the native bundle @deepseek-ai/dsh-client-ui-entry-customization
    // (« Browse other plugins », « Create your plugin », 0.2.2-alpha.2, lib/client.js:78 and :149), and both lead to
    // the Plugins page this product does not show (person, 2026-10-30). No engine patch: we mark the sidebar's
    // launcher once it is in the DOM, and one CSS rule hides it — so the row and its menu go away together.
    // Scope: the SIDEBAR launcher only, matched by its own markup (role-less button, aria-haspopup="menu", class
    // « panelRow » from the shell). The conversation and rightbar « More » menus are left alone: they may hold the
    // folded conversation views, and hiding their rows there is a product decision nobody has taken yet.
    // The same two-step (mark, one CSS rule) hides two more native entries of the sidebar (person, 2026-11-18, DSH 0.2.2-rc.5):
    //   - the « Plugins » row, drawn by the market bundle (the page stays in Settings);
    //   - the « Import DeepSeek chats » button under the logo, added by @deepseek-ai/dsh-deepseek-chat-import in the
    //     `sidebar.session.action` slot (the slot also holds the native new-session button: it is the BUTTON that is hidden).
    // Neither is recognised by a word (their labels are translated in eight languages): the Plugins row by the React key
    // `plugins` of its PanelRow, the import button by the component that draws it, ImportSessionsAction. If DSH renames
    // either, the entry simply comes back.
    // <kb-hide-native-rows>
    /** Is this element the sidebar's « More » launcher? Pure. The shell gives it `aria-haspopup="menu"` and the
     *  panel-row class (SidebarRoot, `panelRow` + module hash); our own menu row has no aria-haspopup. */
    const kbIsMoreLauncher = (el) => {
      try {
        if (el === null || el === undefined || el.getAttribute === undefined) return false
        if (el.getAttribute('aria-haspopup') !== 'menu') return false
        const cls = el.getAttribute('class')
        return typeof cls === 'string' && cls.indexOf('panelRow') >= 0
      } catch (e) { return false }
    }
    /** Marks the launcher under `root` (a Document or an Element). Idempotent; returns how many it marked now. */
    const kbHideNativeMoreRow = (root) => {
      let marked = 0
      try {
        const all = root.querySelectorAll('button[aria-haspopup="menu"]')
        for (let i = 0; i < all.length; i += 1) {
          const el = all[i]
          if (kbIsMoreLauncher(el) !== true) continue
          if (el.getAttribute('data-kb-hidden-row') === '1') continue
          el.setAttribute('data-kb-hidden-row', '1')
          marked += 1
        }
      } catch (e) { /* no DOM (a test, the host) */ }
      return marked
    }
    /** The React fiber a DOM element carries, or null (never throws: the internals are not ours). */
    const kbFiberOf = (el) => {
      try {
        const name = Object.keys(el).find((x) => x.indexOf('__reactFiber$') === 0)
        return name === undefined ? null : el[name]
      } catch (e) { return null }
    }
    /** The nearest fiber at or above `el`, within `depth` levels, drawn by the component called `name`; null when none, or when a
     *  component called `stopAt` comes first (the walk goes from the element outwards). */
    const kbFiberNamed = (el, name, depth, stopAt) => {
      try {
        let f = kbFiberOf(el)
        for (let i = 0; f !== null && f !== undefined && i < depth; i += 1, f = f.return) {
          const t = f.type
          const n = t !== null && t !== undefined && (typeof t === 'function' || typeof t === 'object') ? (t.displayName || t.name) : undefined
          if (n === name) return f
          if (stopAt !== undefined && n === stopAt) return null
        }
      } catch (e) { /* nothing readable */ }
      return null
    }
    /** Is this element the sidebar's native « Plugins » row? A panel-row button whose PanelRow carries the React key
     *  `plugins` (the same key in every language, so no word is read). Pure. */
    const kbIsNativePluginsRow = (el) => {
      try {
        if (el === null || el === undefined || el.getAttribute === undefined) return false
        const cls = el.getAttribute('class')
        if (typeof cls !== 'string' || cls.indexOf('panelRow') < 0) return false
        const f = kbFiberNamed(el, 'PanelRow', 6)
        return f !== null && f.key === 'plugins'
      } catch (e) { return false }
    }
    /** Is this element DSH's « Import DeepSeek chats » button? The button drawn by the chat-import bundle's ImportSessionsAction. That
     *  bundle wraps the native new-session button (a hidden one, 0 x 0, in the same slot) with the same component, but its content comes
     *  through a HocContentBoundary: a button reached through that boundary is the native one and stays. Measured on the real DSH, 2026-11-18. Pure. */
    const kbIsImportChatsButton = (el) => {
      try {
        if (el === null || el === undefined || el.getAttribute === undefined) return false
        return kbFiberNamed(el, 'ImportSessionsAction', 5, 'HocContentBoundary') !== null
      } catch (e) { return false }
    }
    /** Where the two extra entries live: the sidebar's panel rows, and the buttons of the session-action slot. */
    const KB_EXTRA_ROWS = 'button[class*="panelRow"],[data-slot="sidebar.session.action"] button'
    /** Marks the Plugins row and the import button under `root`. Idempotent; returns how many it marked now. The Plugins button sits in a
     *  `panelEntry` box that would keep its height, so the box is the one marked; the import button is marked itself. */
    const kbHideNativeExtraRows = (root) => {
      let marked = 0
      try {
        const all = root.querySelectorAll(KB_EXTRA_ROWS)
        for (let i = 0; i < all.length; i += 1) {
          const el = all[i]
          const plugins = kbIsNativePluginsRow(el) === true
          if (plugins !== true && kbIsImportChatsButton(el) !== true) continue
          let target = el
          if (plugins === true) {
            const box = el.parentElement
            const cls = box !== null && box !== undefined && typeof box.getAttribute === 'function' ? box.getAttribute('class') : null
            if (typeof cls === 'string' && cls.indexOf('panelEntry') >= 0) target = box
          }
          if (target.getAttribute('data-kb-hidden-row') === '1') continue
          target.setAttribute('data-kb-hidden-row', '1')
          marked += 1
        }
      } catch (e) { /* no DOM (a test, the host) */ }
      return marked
    }
    // ── the import entry in the header of the Workspaces list (person, 2026-11-18: « option B » of the placement mockup)
    // The native import button is hidden above; its dialog stays DSH's own. The way in is one icon in the header's icon group, right
    // before « Add workspace », that clicks the hidden native button (a click works on a button that is not displayed). The icon only
    // exists while that native button does: when the chat-import bundle is off, or renamed, no dead icon is left behind.
    /** The icon group of the Workspaces header (the shell's `headerActions`: `max-width: 60px` and overflow hidden, so a third button would be cut off until we lift it). */
    const KB_WS_ACTIONS = '[data-slot="sidebar.workspaces"] [class*="headerActions"]'
    /** The native import button, wherever the page draws it now; null when there is none. Never throws. */
    const kbFindNativeImport = (root) => {
      try {
        const all = root.querySelectorAll('[data-slot="sidebar.session.action"] button')
        for (let i = 0; i < all.length; i += 1) if (kbIsImportChatsButton(all[i]) === true) return all[i]
      } catch (e) { /* no DOM */ }
      return null
    }
    /** The 16 px tray-and-arrow icon, drawn here (a vector, no file). */
    const kbImportIcon = (doc) => kbSvgNode(doc, ['M12 3v12', 'm7 10 5 5 5-5', 'M5 21h14'])
    const kbSvgNode = (doc, paths) => {
      const NS = 'http://www.w3.org/2000/svg'
      const svg = doc.createElementNS(NS, 'svg')
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.setAttribute('width', '16')
      svg.setAttribute('height', '16')
      svg.setAttribute('fill', 'none')
      svg.setAttribute('stroke', 'currentColor')
      svg.setAttribute('stroke-width', '1.8')
      svg.setAttribute('stroke-linecap', 'round')
      svg.setAttribute('stroke-linejoin', 'round')
      svg.setAttribute('aria-hidden', 'true')
      for (const d of paths) {
        const path = doc.createElementNS(NS, 'path')
        path.setAttribute('d', d)
        svg.appendChild(path)
      }
      return svg
    }
    /** A tooltip for a button of ours, drawn like DSH's own (measured on the real DSH, 2026-11-18): the page's icon buttons show a bubble
     *  centred under them, 8 px below, after about half a second, on hover or on keyboard focus; ours has no React Tooltip around it, so
     *  the same bubble is made here (the native `title` is not used: it comes late, in another look, and not at all in some windows).
     *  It goes away on leaving, on a click, on Escape, and with the button. */
    const KB_TIP_DELAY = 500
    const kbHideTips = (doc) => {
      try { doc.querySelectorAll('[data-kb="tip"]').forEach((n) => n.remove()) } catch (e) { /* gone */ }
    }
    const kbAttachTip = (btn, text) => {
      let timer = null
      const hide = () => {
        if (timer !== null) { clearTimeout(timer); timer = null }
        kbHideTips(btn.ownerDocument)
      }
      const show = () => {
        timer = null
        try {
          const doc = btn.ownerDocument
          if (btn.isConnected !== true || doc.querySelector('[data-kb="tip"]') !== null) return
          const r = btn.getBoundingClientRect()
          const tip = doc.createElement('span')
          tip.className = 'kb-tip'
          tip.setAttribute('data-kb', 'tip')
          tip.setAttribute('role', 'tooltip')
          tip.textContent = text
          doc.body.appendChild(tip)
          // centred under the button, kept inside the window
          const w = tip.getBoundingClientRect().width
          const vw = doc.defaultView !== null && doc.defaultView !== undefined ? doc.defaultView.innerWidth : 0
          let x = r.left + r.width / 2
          if (vw > 0 && w > 0) x = Math.max(w / 2 + 8, Math.min(vw - w / 2 - 8, x))
          tip.style.left = Math.round(x) + 'px'
          tip.style.top = Math.round(r.bottom + 8) + 'px'
        } catch (e) { /* no tooltip, never a crash */ }
      }
      const arm = () => { if (timer === null) timer = setTimeout(show, KB_TIP_DELAY) }
      btn.addEventListener('mouseenter', arm)
      btn.addEventListener('mouseleave', hide)
      btn.addEventListener('mousedown', hide)
      btn.addEventListener('blur', hide)
      btn.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hide() })
      btn.addEventListener('focus', () => { try { if (btn.matches(':focus-visible') === true) arm() } catch (e) { /* no focus-visible here */ } })
    }
    /** Puts the import icon in each Workspaces header that has none, and takes it away when the native button is gone. Idempotent;
     *  returns how many icons it added or removed now. `label` is the translated name (the caller owns the dictionary). */
    const kbSyncImportEntry = (root, label) => {
      let changed = 0
      try {
        const doc = root.ownerDocument || root
        const native = kbFindNativeImport(doc)
        const groups = root.querySelectorAll(KB_WS_ACTIONS)
        for (let i = 0; i < groups.length; i += 1) {
          const actions = groups[i]
          const mine = actions.querySelector('[data-kb="import-chats"]')
          if (native === null) {
            if (mine !== null) { mine.remove(); kbHideTips(doc); changed += 1 }
            continue
          }
          if (mine !== null) continue
          // the group's own buttons are its direct children (the view-options one sits in a span): the last is « Add workspace »,
          // whose look we borrow, minus its « wide » modifier
          let add = null
          for (let c = 0; c < actions.children.length; c += 1) if (actions.children[c].tagName === 'BUTTON') add = actions.children[c]
          if (add === null) continue
          const b = doc.createElement('button')
          b.type = 'button'
          b.setAttribute('data-kb', 'import-chats')
          b.setAttribute('aria-label', label)
          kbAttachTip(b, label)
          b.className = String(add.className).replace(/\bwide\b|_wide\b/g, '')
          b.appendChild(kbImportIcon(doc))
          b.addEventListener('click', (ev) => {
            ev.stopPropagation()
            const n = kbFindNativeImport(doc)
            if (n !== null) n.click()
          })
          actions.insertBefore(b, add)
          changed += 1
        }
      } catch (e) { /* no DOM, or the header moved: no icon */ }
      return changed
    }
    const KB_VIEW_MENU = '[role="menu"][class*="viewOptionsMenu"]'
    /** The switch « Pin the chats I write in », at the end of the native display menu of the Workspaces list (Group by, Order by, Filter): that menu takes no
     *  row from outside, so the row is made from its own (same classes). Idempotent; nothing when the menu has another shape. */
    const kbSyncAutoPin = (menu) => {
      try {
        const last = menu.querySelector('[class*="itemWrap"]:last-child')
        const label = menu.querySelector('[class*="_label"]')
        const rule = menu.querySelector('[role="separator"]')
        if (last === null || label === null || rule === null || menu.querySelector('[data-kb="pins-auto"]') !== null) return false
        const doc = menu.ownerDocument
        const wrap = last.cloneNode(true)
        const btn = wrap.querySelector('button')
        const icon = wrap.querySelector('[class*="itemIcon"]')
        const text = wrap.querySelector('[class*="itemLabel"]')
        if (btn === null || icon === null || text === null) return false
        const head = label.cloneNode(false)
        head.textContent = kbe('Pinned', 'Épinglés')
        text.textContent = kbe('Pin the chats I write in', 'Épingler les chats où j’écris')
        icon.replaceChildren(kbSvgNode(doc, ['M12 17v5', 'M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.7l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z']))
        btn.className = btn.className.split(' ').filter((c) => /selected/i.test(c) === false).join(' ')
        while (text.nextSibling !== null) text.nextSibling.remove()
        const knob = doc.createElement('span')
        knob.className = 'kb-menusw'
        knob.setAttribute('aria-hidden', 'true')
        btn.appendChild(knob)
        btn.setAttribute('role', 'menuitemcheckbox')
        btn.setAttribute('data-kb', 'pins-auto')
        const paint = () => btn.setAttribute('aria-checked', kbPinsState.auto === true ? 'true' : 'false')
        paint()
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); void kbPinsSetAuto(kbPinsState.auto !== true).then(paint); paint() })
        last.parentElement.append(rule.cloneNode(false), head, wrap)
        return true
      } catch (e) { return false }
    }
    /** What the page shows of the Workspaces header, apart from our icon: the native search button is hidden (the search at the top of
     *  the sidebar, beside the logo, is the way in), and the icon group is as wide as its three buttons. */
    const KB_WS_HEADER_CSS = '[data-slot="sidebar.workspaces"] [class*="_searchSlot"] button{display:none!important}' +
      '[data-slot="sidebar.workspaces"] [class*="_headerActions"]:has([data-kb="import-chats"]){width:auto!important;max-width:none!important;flex:none!important}' +
      // the bubble of DSH's own tooltip, with its own tokens (rules read on the real DSH): the colours follow the theme
      '.kb-tip{position:fixed;z-index:1100;display:inline-flex;width:max-content;max-width:min(50vw,calc(100vw - 24px));box-sizing:border-box;padding:3px 7px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-tooltip-bg,#43454a);color:var(--dsw-alias-tooltip-label,#fff);font-size:13px;line-height:20px;white-space:pre-line;pointer-events:none;transform:translate(-50%);animation:kb-tip-in .15s var(--ds-ease-in-out,ease)}@keyframes kb-tip-in{0%{opacity:0}}'
    // ── the « Feedback » row of the conversation's « More actions » menu (person, 2026-11-18)
    // DSH's session-log bundle fills that menu (Copy as Markdown, Download the log, Open in, Feedback) and its Feedback row opens DSH's own
    // dialog. The Kybernos form (KbFeedbackForm) is the one this product answers to; it opens on the window event `kybernos:menu:feedback`,
    // the same one the footer menu sends. The row is found by the React key of its entry (`session-log-download.feedback/…`), never by its
    // word (translated in eight languages). If the form is not mounted (a probe says so), the native dialog stays the way in.
    const KB_SESSION_FEEDBACK_KEY = 'session-log-download.feedback'
    /** The menu row under `el` when it is DSH's session « Feedback » row, else null. Never throws. */
    const kbSessionFeedbackRow = (el) => {
      try {
        if (el === null || el === undefined || typeof el.closest !== 'function') return null
        const row = el.closest('[role="menuitem"]')
        if (row === null) return null
        let f = kbFiberOf(row)
        for (let i = 0; f !== null && f !== undefined && i < 8; i += 1, f = f.return) {
          if (typeof f.key === 'string' && f.key.indexOf(KB_SESSION_FEEDBACK_KEY) === 0) return row
        }
      } catch (e) { /* nothing readable */ }
      return null
    }
    /** Handles a click (capture phase). True when the Kybernos form takes over: DSH's own handler is then not run, the menu is closed
     *  the way a person closes it (Escape), and the form opens once the menu is gone. `win` is the window (a parameter for the test). */
    const kbRedirectSessionFeedback = (ev, win) => {
      try {
        const row = kbSessionFeedbackRow(ev.target)
        if (row === null) return false
        // Is a form listening? The probe opens nothing: the form answers it by cancelling the event.
        const probe = new win.CustomEvent('kybernos:menu:feedback', { cancelable: true, detail: { probe: true } })
        if (win.dispatchEvent(probe) !== false) return false
        ev.preventDefault()
        ev.stopPropagation()
        ev.stopImmediatePropagation()
        row.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
        win.setTimeout(() => { try { win.dispatchEvent(new win.Event('kybernos:menu:feedback')) } catch (e) { /* no form after all */ } }, 80)
        return true
      } catch (e) { return false }
    }
    // </kb-hide-native-rows>
    ctx.effect(() => {
      try {
        if (document.getElementById('kb-hidden-native-rows-css') === null) {
          const st = document.createElement('style')
          st.id = 'kb-hidden-native-rows-css'
          st.setAttribute('data-plugin', '@local/kybernos-plugin')
          st.textContent = '[data-kb-hidden-row]{display:none!important}' + KB_WS_HEADER_CSS
          const head = document.head !== null && document.head !== undefined ? document.head : document.documentElement
          if (head !== null && head !== undefined) head.appendChild(st)
        }
        // Only a batch that brings a menu launcher, a panel row or a session-action button is worth a pass: a chat that streams text never calls the matchers.
        const worth = (n) => {
          if (n === null || n === undefined || n.nodeType !== 1) return false
          try {
            if (n.matches !== undefined && n.matches('[aria-haspopup="menu"]') === true) return true
            if (n.matches !== undefined && (n.matches(KB_EXTRA_ROWS) === true || n.matches(KB_WS_ACTIONS) === true)) return true
            if (n.querySelector === undefined) return false
            return n.querySelector('[aria-haspopup="menu"]') !== null || n.querySelector(KB_EXTRA_ROWS) !== null || n.querySelector(KB_WS_ACTIONS) !== null
          } catch (e) { return false }
        }
        const mo = new MutationObserver((records) => {
          for (let r = 0; r < records.length; r += 1) {
            const added = records[r].addedNodes
            for (let i = 0; i < added.length; i += 1) {
              if (added[i].nodeType === 1 && added[i].matches(KB_VIEW_MENU) === true) kbSyncAutoPin(added[i])
              if (worth(added[i]) === true) { kbHideNativeMoreRow(document); kbHideNativeExtraRows(document); kbSyncImportEntry(document, kbt('kbui.import.chats')); return }
            }
          }
        })
        mo.observe(document.body === null || document.body === undefined ? document.documentElement : document.body, { childList: true, subtree: true })
        kbHideNativeMoreRow(document)
        kbHideNativeExtraRows(document)
        kbSyncImportEntry(document, kbt('kbui.import.chats'))
        return () => {
          mo.disconnect()
          try { document.querySelectorAll('[data-kb="import-chats"]').forEach((n) => n.remove()) } catch (e) { /* gone */ }
          kbHideTips(document)
        }
      } catch (e) { return undefined }
    }, 'kybernos: hide the native « More », « Plugins », chat-import and Workspaces search entries of the sidebar; chat-import icon in the Workspaces header');
    // ── Archived workspaces leave the native sidebar too (V14-B1) ────────────
    // The archive flag lives in the plugin store (`.kyber-workspaces.json`), which
    // DSH's own workspace tree does not read: archiving a workspace from its page
    // hid it from the Projects page and left its sidebar row in place. The native
    // rows expose stable `data-row-key` attributes (workspace:<id>, session:<id>,
    // overflow:<id>); the archived workspace's header, its own chats and its
    // overflow button are hidden by CSS. A section that still nests child
    // workspaces keeps its frame so those children keep their own rows. Restoring
    // the workspace (flag cleared) drops its rules and brings the section back.
    // KB-WS-ARCHIVE-MENU-BEGIN
    const KB_ARCHIVED_WS_HOST = '[data-slot="sidebar.workspaces"]'
    const KB_WS_ID_RE = /^[A-Za-z0-9][A-Za-z0-9 ._:-]*$/
    const KB_SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/
    const kbCssAttr = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    /** Archived-workspace hiding CSS (pure, tested). 'show'/'only': native tree filters, emit nothing. */
    const kbArchivedWsCss = (workspaceUi, snapshot, archivedFilter) => {
      if (archivedFilter === 'show' || archivedFilter === 'only') return ''
      const ui = (workspaceUi !== null && workspaceUi !== undefined && typeof workspaceUi === 'object') ? workspaceUi : {}
      const archived = Object.keys(ui).filter((id) => ui[id] !== null && typeof ui[id] === 'object' && ui[id].archived === true && KB_WS_ID_RE.test(id))
      if (archived.length === 0) return ''
      const items = (snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.items) === true) ? snapshot.items : []
      const rules = []
      for (let i = 0; i < archived.length; i += 1) {
        const id = archived[i]
        const key = kbCssAttr(id)
        // A leaf section is hidden whole (its margin included); a section with
        // child workspaces keeps its frame and loses only its own rows.
        rules.push(KB_ARCHIVED_WS_HOST + ' [class*="groupSection"]:has(> span > [data-row-key="workspace:' + key + '"]):not(:has(> div[role="group"])){display:none!important}')
        rules.push(KB_ARCHIVED_WS_HOST + ' span:has(> [data-row-key="workspace:' + key + '"]){display:none!important}')
        rules.push(KB_ARCHIVED_WS_HOST + ' [data-row-key="overflow:' + key + '"]{display:none!important}')
        const item = items.filter((w) => w !== null && typeof w === 'object' && String(w.workspaceId) === id)[0]
        const ids = (item !== undefined && Array.isArray(item.sessionIds) === true) ? item.sessionIds : []
        for (let j = 0; j < ids.length; j += 1) {
          const sid = String(ids[j])
          if (KB_SESSION_ID_RE.test(sid) === false) continue
          rules.push(KB_ARCHIVED_WS_HOST + ' span:has(> [data-row-key="session:' + kbCssAttr(sid) + '"]){display:none!important}')
        }
      }
      return rules.join('')
    }
    /** The unarchived chats of one workspace in the DSH snapshot (the ones the menu action would archive). */
    const kbWorkspaceOpenSessions = (snapshot, workspaceId) => {
      const items = (snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.items) === true) ? snapshot.items : []
      const archived = new Set((snapshot !== null && snapshot !== undefined && Array.isArray(snapshot.archivedSessionIds) === true) ? snapshot.archivedSessionIds : [])
      const item = items.filter((w) => w !== null && typeof w === 'object' && String(w.workspaceId) === workspaceId)[0]
      if (item === undefined || Array.isArray(item.sessionIds) !== true) return []
      return item.sessionIds.filter((sid) => archived.has(sid) === false)
    }
    // KB-WS-ARCHIVE-MENU-END
    /* Native archived filter (persisted view store); never throws. */
    const kbNativeArchivedFilter = () => { try {
      const parsed = JSON.parse(window.localStorage.getItem('dsh.workspace.view.v5') || 'null')
      const cs = [parsed, parsed?.state, parsed?.view, parsed?.data]
      for (let i = 0; i < cs.length; i += 1) { const v = cs[i] !== null && typeof cs[i] === 'object' ? cs[i].archivedFilter : null; if (v === 'show' || v === 'only' || v === 'default') return v }
      return 'default'
    } catch (e) { return 'default' } }
    /** The workspace UI store as the shared store last loaded it (the same map the Projects page reads). */
    const kbWorkspaceUiStore = () => {
      try {
        const d = (state !== null && state !== undefined) ? state.data : null
        return (d !== null && d !== undefined && d.workspaceUi !== null && typeof d.workspaceUi === 'object') ? d.workspaceUi : {}
      } catch (e) { return {} }
    }
    let kbArchivedWsStyle = null
    /** Recomputes the sidebar CSS from the current UI store and workspace snapshot. Never throws. */
    const kbArchivedWsPaint = () => {
      try {
        if (typeof document === 'undefined' || document.head === null) return
        if (kbArchivedWsStyle === null || kbArchivedWsStyle.isConnected !== true) {
          kbArchivedWsStyle = document.getElementById('kb-archived-workspaces-css')
          if (kbArchivedWsStyle === null) {
            kbArchivedWsStyle = document.createElement('style')
            kbArchivedWsStyle.id = 'kb-archived-workspaces-css'
            kbArchivedWsStyle.setAttribute('data-plugin', '@local/kybernos')
            document.head.appendChild(kbArchivedWsStyle)
          }
        }
        let snapshot = null
        try {
          const wss = (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined) ? uiWorkspaceSvc.workspaces : null
          if (wss !== null && wss !== undefined && wss.list !== undefined && typeof wss.list.getSnapshot === 'function') snapshot = wss.list.getSnapshot()
        } catch (e) { snapshot = null }
        kbArchivedWsStyle.textContent = kbArchivedWsCss(kbWorkspaceUiStore(), snapshot, kbNativeArchivedFilter())
      } catch (e) { /* the sidebar keeps its native rows */ }
    }
    /**
     * Reflects a successful archive/restore write in the shared store at once, so
     * every reader (Projects page, sidebar CSS) agrees before the host reload lands.
     */
    const kbWorkspaceUiLocal = (workspaceId, archived) => {
      try {
        const d = (state !== null && state !== undefined) ? state.data : null
        if (d === null || d === undefined || typeof d !== 'object') return
        const cur = (d.workspaceUi !== null && d.workspaceUi !== undefined && typeof d.workspaceUi === 'object') ? d.workspaceUi : {}
        const entry = Object.assign({}, (cur[workspaceId] !== null && cur[workspaceId] !== undefined && typeof cur[workspaceId] === 'object') ? cur[workspaceId] : {})
        if (archived === true) entry.archived = true
        else delete entry.archived
        const nextUi = Object.assign({}, cur)
        nextUi[workspaceId] = entry
        set({ data: Object.assign({}, d, { workspaceUi: nextUi }) })
      } catch (e) { /* the reload still tells the truth */ }
    }
    ctx.effect(() => {
      kbArchivedWsPaint()
      subs.add(kbArchivedWsPaint)
      // Filter changes do not notify the list subscription: repaint after clicks.
      const repaintSoon = () => { try { setTimeout(kbArchivedWsPaint, 0) } catch (e) { /* gone */ } }
      try { document.addEventListener('click', repaintSoon, true) } catch (e) { /* no repaint hook */ }
      let offList = null
      try {
        const wss = (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined) ? uiWorkspaceSvc.workspaces : null
        if (wss !== null && wss !== undefined && wss.list !== undefined && typeof wss.list.subscribe === 'function') offList = wss.list.subscribe(kbArchivedWsPaint)
      } catch (e) { offList = null }
      return () => {
        subs.delete(kbArchivedWsPaint)
        try { document.removeEventListener('click', repaintSoon, true) } catch (e) { /* gone */ }
        if (offList !== null) { try { offList() } catch (e) { /* gone */ } }
        if (kbArchivedWsStyle !== null) { try { kbArchivedWsStyle.remove() } catch (e) { /* gone */ } kbArchivedWsStyle = null }
      }
    }, 'kybers: archived workspaces leave the native sidebar');
    /** The confirmation row of « Archive workspace and chats »: says how many chats go with it. It stays short enough for the submenu (a long workspace name would clip the count). */
    const kbArchiveWorkspaceConfirmLabel = (count) => {
      const n = (typeof count === 'number' && Number.isFinite(count) && count > 0) ? Math.floor(count) : 0
      if (n === 0) return kbe('Confirm: archive workspace (no chats)', 'Confirmer : archiver l’espace (aucun chat)')
      return kbe('Confirm: archive workspace and ' + n + (n === 1 ? ' chat' : ' chats'), 'Confirmer : archiver l’espace et ' + n + ' chat' + (n === 1 ? '' : 's'))
    }
    // V13-A4: the workspace menu gains « Archive workspace and chats », with its
    // confirmation inline (a submenu: confirm names the workspace and its chat
    // count, cancel leaves everything as it was). Confirming archives every
    // unarchived chat through DSH's own workspace service (which refuses while a
    // chat is still running, archiving none of them), then writes the workspace
    // archive flag in the plugin store. When that write fails, the chats this
    // action archived are unarchived again so the pair stays all-or-nothing.
    try {
      ctx.inject(['slots', 'contextMenus'], (scope) => {
        const menus = scope.contextMenus
        if (menus === null || menus === undefined || typeof menus.register !== 'function') return
        scope.effect(() => {
          const off = menus.register({
            id: 'kybernos.archive-workspace',
            target: 'workspace',
            order: 260,
            resolve: ({ workspaceId, displayTitle }) => {
              try {
                if (typeof workspaceId !== 'string' || workspaceId === '' || KB_WS_ID_RE.test(workspaceId) === false) return []
                if (uiWorkspaceSvc === null || uiWorkspaceSvc === undefined || typeof uiWorkspaceSvc.archiveAllSessions !== 'function') return []
                // A workspace already archived from its page is out of the sidebar: never offer it twice.
                const current = kbWorkspaceUiStore()[workspaceId]
                if (current !== null && current !== undefined && typeof current === 'object' && current.archived === true) return []
                // Same permission the engine asks for « Archive all sessions »: without it the chat pass is refused.
                const access = (typeof ctx.get === 'function') ? ctx.get('remoteAccess') : null
                if (access !== null && access !== undefined && typeof access.source === 'function') {
                  try { if (access.source('workspace', workspaceId, 'workspace/archiveAllSessions').getSnapshot() !== true) return [] } catch (e) { return [] }
                }
                let snapshot = null
                try { snapshot = uiWorkspaceSvc.workspaces.list.getSnapshot() } catch (e) { snapshot = null }
                const chats = kbWorkspaceOpenSessions(snapshot, workspaceId).length
                const run = async () => {
                  let archivedIds = []
                  try {
                    archivedIds = Array.from(await uiWorkspaceSvc.archiveAllSessions(workspaceId))
                  } catch (reason) {
                    const rpc = (reason !== null && reason !== undefined && reason.name === 'WorkspaceArchiveError' && reason.rpcError !== undefined) ? reason.rpcError : null
                    if (rpc !== null && rpc.code === 'workspace/sessions-active') {
                      const active = (rpc.details !== null && rpc.details !== undefined && Array.isArray(rpc.details.sessions) === true) ? rpc.details.sessions.length : 0
                      try {
                        menus.notify(active > 0
                          ? kbe(String(active) + ' chat' + (active === 1 ? ' is' : 's are') + ' still running: stop ' + (active === 1 ? 'it' : 'them') + ' before archiving the workspace', String(active) + ' chat' + (active === 1 ? ' est encore en cours' : 's sont encore en cours') + ' : arrête-' + (active === 1 ? 'le' : 'les') + ' avant d’archiver l’espace')
                          : kbe('Some chats are still running: stop them before archiving the workspace', 'Des chats sont encore en cours : arrête-les avant d’archiver l’espace'), false)
                      } catch (e) { /* the menu may be gone */ }
                      return
                    }
                    throw reason
                  }
                  let saved = null
                  try {
                    if (state.data === null || state.data === undefined) { try { await load() } catch (e) { /* host down */ } }
                    const all = kbWorkspaceUiStore()
                    const entry = (all[workspaceId] !== null && all[workspaceId] !== undefined && typeof all[workspaceId] === 'object') ? all[workspaceId] : {}
                    saved = await host.call('kybers/workspace-ui-save', { workspaceId, name: typeof entry.name === 'string' ? entry.name : '', icon: typeof entry.icon === 'string' ? entry.icon : '', color: typeof entry.color === 'string' ? entry.color : '', desc: typeof entry.desc === 'string' ? entry.desc : '', archived: true })
                  } catch (e) { saved = null }
                  if (saved === null || saved === undefined || saved.ok !== true) {
                    // All-or-nothing: put back the chats this very action archived when the workspace could not be flagged.
                    for (let i = 0; i < archivedIds.length; i += 1) {
                      try { await uiWorkspaceSvc.unarchiveSession(archivedIds[i]) } catch (e) { /* best effort */ }
                    }
                    try { menus.notify(kbe('The workspace could not be archived: its chats were restored', 'L’espace n’a pas pu être archivé : ses chats ont été restaurés'), false) } catch (e) { /* the menu may be gone */ }
                    return
                  }
                  kbWorkspaceUiLocal(workspaceId, true)
                  // A forced read: an in-flight answer started before the write would put the old flag back.
                  try { await load(undefined, true) } catch (e) { /* the local flag already hides it */ }
                  try { if (state.view === 'project' && state.projectId === workspaceId) set({ view: 'projects', projectId: null }) } catch (e) { /* another page keeps its place */ }
                  try { menus.notify(kbe('Workspace archived with its chats', 'Espace archivé avec ses chats'), true) } catch (e) { /* the menu may be gone */ }
                }
                return [{
                  id: 'kbArchiveWorkspace',
                  label: kbe('Archive workspace and chats', 'Archiver l’espace et ses chats'),
                  icon: { key: 'workspace.archive' },
                  children: [
                    { id: 'kbArchiveWorkspaceConfirm', label: kbArchiveWorkspaceConfirmLabel(chats), danger: true, icon: { key: 'workspace.archive' }, run },
                    { id: 'kbArchiveWorkspaceCancel', label: kbe('Cancel', 'Annuler') },
                  ],
                }]
              } catch (e) { return [] }
            },
          })
          return () => { try { off() } catch (e) { /* gone */ } }
        }, 'kybers: « Archive workspace and chats » in the workspace menu')
      })
    } catch (e) { /* an engine without the context menu service keeps its own actions */ }
    ctx.effect(() => {
      try {
        const onClick = (ev) => { kbRedirectSessionFeedback(ev, window) }
        document.addEventListener('click', onClick, true)
        return () => document.removeEventListener('click', onClick, true)
      } catch (e) { return undefined }
    }, 'kybernos: the Feedback row of the conversation menu opens the Kybernos form');
    // Occupant attendu de l'emplacement enfant ci-dessous : le module
    // '@local/kybernos-skills' (et lui seul — slot `single` : un second
    // injectant au même priority lève). ARB-1 : un seul mécanisme, l'emplacement
    // imbriqué — ni pont require, ni export pair, ni sonde __DSH_BOOT__.
    // Durée de vie : l'emplacement vit EXACTEMENT aussi longtemps que cet
    // enregistrement — son disposer appelle releaseEntry, qui EFFONDRE
    // récursivement tous les enfants déclarés (spec effacée, contributions
    // vidées). C'est pourquoi le paquet s'injecte via slots.inject (conscient
    // de la déclaration, rejoué quand celle-ci revient), jamais par un
    // register direct.
    // Surface de test : l'onglet Skills de la fiche équipe est un composant sans
    // effet, montable seul par le harnais (monter) — la fiche qui le porte a des
    // hooks inertes hors cadre et un brouillon posé par effet (voir TeamEdit).
    KybersMain.__testTeamSkillsTab = TeamSkillsTab
    // L'onglet Team (la maquette portée) est montable seul lui aussi : chaque
    // donnée réseau y est optionnelle, et le banc visuel le rend avec une charge
    // utile FIGÉE (catalogue réel de forme, rôles, bascule Tooltip/panneau) pour
    // photographier le balisage converti sans hôte ni réseau.
    KybersMain.__testTeamTab = TeamTabMaquette
    // Idem pour l'onglet Team Insight : monté seul avec une charge utile FIGÉE
    // (`props.insight`) — le harnais lit alors les vrais rendus (zéro, vide,
    // valeurs) sans hôte ni réseau.
    KybersMain.__testTeamInsightTab = TeamInsightTab
    // Quality Score : montable seul avec `props.quality` figée (zéro, vide,
    let kbVedetteQualite = null
    try { kbVedetteQualite = KbQualityTab } catch (e) { kbVedetteQualite = null }
    KybersMain.__testQualityTab = kbVedetteQualite
    // Même raison pour l'éditeur de suggestions de conversation : le harnais le
    // monte seul (aucun effet, aucun accès hôte) et clique « Ajouter », « Save ».
    KybersMain.__testTeamStarters = TeamStarters
    // Le passage ancien → nouveau (texte libre, une ligne = une suggestion) est
    // une règle de données : le harnais la vérifie directement.
    KybersMain.__testStartersFromUi = kbStartersFromUi
    // Idem pour la rangée de suggestions qui vit dans le chat (dock du composer).
    KybersMain.__testChatStarters = KbChatStarters
    ctx.effect(() => slots.register({ name: 'main', key: 'kybers', children: { 'main.kybernos-skills': { kind: 'single', scope: 'root' }, 'main.kybernos-dashboards': { kind: 'single', scope: 'root' }, 'main.kybernos-kyber': { kind: 'single', scope: 'root' }, 'main.kybernos-business': { kind: 'keyed', scope: 'root' }, 'main.kybernos-project-chat': { kind: 'single', scope: 'session' } } }, KybersMain), 'kybers: gallery main panel');
    // Use the native embedded session view, including its input, attachments and voice slots.
    const ProjectChatViews = (p) => p.renderSlot('conversation.session', { view: 'chat' })
    const ProjectJournalViews = (p) => p.renderSlot('conversation.session', { view: 'workflows-v2' }) // WV2_TYPE, the Journal tab
    const ProjectChatContent = (p) => {
      return p.renderFactorySlot('conversation.content', { variant: 'embedded', hero: false, phase: 'active', onWorkspaceSelected: (id, adopt) => uiWorkspaceSvc.openWorkspace(id, adopt) }, { slots: { views: p.view === 'journal' ? ProjectJournalViews : ProjectChatViews } })
    }
    ctx.effect(() => slots.inject('main.kybernos-project-chat', () => slots.register({ name: 'main.kybernos-project-chat' }, ProjectChatContent)), 'kybers: project conversation')
    // ── Conversation tabs absorbed by Crew v2 (26/09) and then by the Journal tab (29/09)
    // The « Kybernos Crew », « Crew Model Execution », « Runs » and crew2 (« Workflows ») views are no longer registered and their
    // components are gone: what they showed (executed model, tokens, durations, outcomes, deviations, stopReason) lives in the
    // header, the journal and the inspector of the Journal tab. KB2_CSS keeps the four classes the Agent Team panel still draws.
    ctx.effect(() => styles.insert(KB2_CSS), 'kybers: styles crew v2');
    // Team Insight (AI Team sheet): the `kbi-` styles live in team-insight.css, served by the host and linked once,
    // so they do not weigh on client.js and its 4 MB cap (a broken revision there cannot take another screen's styles).
    ctx.effect(() => {
      try {
        if (typeof document === 'undefined' || document.getElementById('kb-team-insight-css')) return
        const link = document.createElement('link')
        link.id = 'kb-team-insight-css'
        link.rel = 'stylesheet'
        link.href = '/kybernos-technique/team-insight.css'
        document.head.appendChild(link)
      } catch (e) { /* headless or no document */ }
    }, 'kybers: styles team insight')
    // S2 : carte d'appel d'équipe — nœud de conversation (définition + renderer
    // + styles). La définition replie team/task ; le renderer est keyé par le
    // kind du nœud. Le toolview clé (essai, rejeté) est documenté dans le bloc
    // S2 ci-dessus : bulles d'outil repliées par défaut, contenu non monté.
    ctx.effect(() => {
      let off = null
      try {
        const uic = ctx.get('uiConversation')
        if (uic !== null && uic !== undefined && uic.events !== null && uic.events !== undefined && typeof uic.events.register === 'function') {
          off = uic.events.register(kbTeamCallDefinition)
        }
      } catch (e) { /* service absent : pas de cartes chat, sans casser la vue */ }
      return typeof off === 'function' ? off : undefined
    }, 'kybers: definition chat team-call');
    ctx.effect(() => slots.inject('conversation.chat.node', () => slots.register(
      { name: 'conversation.chat.node', key: 'team-call' }, KbTeamCallCard)), 'kybers: carte chat team-call');
    ctx.effect(() => styles.insert(KBTC_CSS), 'kybers: styles carte team-call');

    // ── sonde d'usage : récupère les tokens côté client
    // `conversation.view` n'expose que `sessionId`, `hooks`, `bindDraftMirror` et
    const kbUsageStore = { bySid: {}, statsBySid: {}, modelBySid: {}, titleBySid: {}, atBySid: {}, subs: [], probeProps: null }
    const kbUsagePublish = (sid, usage) => {
      if (typeof sid !== 'string' || sid.length === 0) return
      const prev = kbUsageStore.bySid[sid]
      const same = (prev === usage) || (prev !== null && prev !== undefined && usage !== null && usage !== undefined &&
        prev.inputTokens === usage.inputTokens && prev.outputTokens === usage.outputTokens &&
        prev.cacheReadTokens === usage.cacheReadTokens && prev.cacheWriteTokens === usage.cacheWriteTokens)
      if (same === true) return
      // When this page saw the chat's usage move (a model call ended): the Session panel's « Cache hit » says warm or cold from it (lot 6).
      // The first reading of a chat is its history, not a call: no time for it.
      if (prev !== undefined) kbUsageStore.atBySid[sid] = Date.now()
      kbUsageStore.bySid[sid] = (usage === undefined) ? null : usage
      for (const fn of kbUsageStore.subs) { try { fn(sid) } catch (e) { /* abonne mort */ } }
    }
    const KbUsageProbe = (props) => {
      const sid = (props !== null && props !== undefined && typeof props.sessionId === 'string' && props.sessionId.length > 0) ? props.sessionId : null
      const up = (props !== null && props !== undefined && typeof props.useProjection === 'function') ? props.useProjection : null
      const usage = (up !== null) ? up('tokenUsage') : undefined
      const stats = (up !== null) ? up('sessionStats') : undefined
      const modelSel = (up !== null) ? up('modelSelection') : undefined
      const title = (up !== null) ? up('title') : undefined
      // Le store de sessions porte `byId[sid].projectionValues` pour TOUTES les
      // sessions — y compris chaque sous-session d'agent. C'est ce qui rend
      // l'attribution par coéquipier possible : tokens, modèle réellement exécuté,
      // durées et nombre de passages, sans passer par le host.
      const sig = (props !== null && props !== undefined && typeof props.useSessions === 'function')
        ? props.useSessions((st) => {
          kbUsageStore.__sessions = st
          let n = 0
          let subSig = 0
          try {
            const ids = Object.keys(st.byId || {})
            for (let i = 0; i < ids.length; i++) {
              const row = st.byId[ids[i]]
              if (row && row.running === true) subSig += 1000
              const pv = row && row.projectionValues
              if (pv !== undefined && pv !== null) {
                if (pv.tokenUsage !== undefined) n++
                if (Array.isArray(pv.subagentCatalog)) subSig += pv.subagentCatalog.length
                if (pv.subagentTiming && pv.subagentTiming.active) subSig += 100
              }
            }
            const pbs = st.projectionsBySession
            if (pbs !== null && pbs !== undefined && typeof pbs === 'object') {
              for (const pid of Object.keys(pbs)) {
                const v = pbs[pid] && pbs[pid].values
                if (v && Array.isArray(v.subagentCatalog)) subSig += v.subagentCatalog.length
                if (v && v.subagentTiming && v.subagentTiming.active) subSig += 100
              }
            }
          } catch (e) { /* store inattendu */ }
          return String(n) + ':' + String(subSig)
        })
        : null
      kbUsageStore.probeProps = (props !== null && props !== undefined) ? Object.keys(props) : null
      const kbcalls = (up !== null) ? up('kybernos.calls') : undefined
      React.useEffect(() => {
        if (typeof sid === 'string' && sid.length > 0) {
          kbUsageStore.statsBySid[sid] = (stats === undefined) ? null : stats
          kbUsageStore.modelBySid[sid] = (modelSel === undefined) ? null : modelSel
          kbUsageStore.titleBySid[sid] = (title === undefined) ? null : title
        }
        // Push WP5 : la projection {rev} publiée par le host (registre natif
        // sessionProjections). Nombre = push vivant (les vues coupent leur
        // polling) ; null = clé absente (harnais sans projection, ou host
        // redémarré sans elle) → les vues retombent sur le polling 3 s.
        if (typeof sid === 'string' && sid.length > 0) {
          kbRevPublish(sid, (kbcalls !== null && kbcalls !== undefined && typeof kbcalls.rev === 'number' && Number.isFinite(kbcalls.rev) === true) ? kbcalls.rev : null)
        }
        // La signature change dès qu'une sous-session publie ses tokens : on
        // réveille alors les vues Crew, qui recalculent l'agrégat par crew.
        const key = String(sig) + '|' + String(sid)
        if (kbUsageStore.lastSig !== key) {
          kbUsageStore.lastSig = key
          for (const fn of kbUsageStore.subs) { try { fn(sid) } catch (e) { /* abonne mort */ } }
        }
        kbUsagePublish(sid, usage)
      })
      return null
    }
    ctx.effect(() => slots.inject('conversation.composer.dock', () => slots.register(
      { name: 'conversation.composer.dock', id: 'kybernos-usage', order: 90 }, KbUsageProbe)), 'kybers: token usage probe');

    // ── Suggestions de conversation dans le CHAT
    // Dans le DOCK D'ENTRÉE (`conversation.input.dock`, juste AU-DESSUS de la
    ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
      { name: 'conversation.input.dock', id: 'kybernos-starters', order: 30 }, KbChatStarters)), 'kybers: conversation suggestions in the chat');
    ctx.effect(() => styles.insert(`
/* Suggestions du chat, dessin de la maquette fournie le 23/09 : DEUX colonnes,
   aucune carte encadrée — c'est la TUILE teintée qui porte la couleur, le titre
   et la description se lisent à leur taille (13,5 / 12,5) au lieu d'être
   écrasés en 12,5 / 11 sur une seule ligne. Le survol se dit par un fond, plus
   par une bordure (la rangée n'est plus une grille de boîtes).
   Le retrait de 16 px remet la rangée d'aplomb sur la carte du composeur :
   mesuré dans l'app, le dock fait 744 px quand la carte en fait 712 et démarre
   16 px plus à droite. */
.kb8-cs{display:flex;flex-direction:column;gap:10px;padding:0 16px 12px}
.kb8-cs-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 16px}
.kb8-cs-card{display:flex;align-items:center;gap:11px;min-width:0;padding:8px 10px;border-radius:12px;border:0;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:background .12s}
.kb8-cs-card:hover{background:var(--dsw-alias-bg-layer-2)}
.kb8-cs-card:focus-visible{background:var(--dsw-alias-bg-layer-2);outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kb8-cs-ico{width:40px;height:40px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:19px;line-height:1}
.kb8-cs-ico img{width:100%;height:100%;object-fit:cover;border-radius:12px}
.kb8-cs-corps{display:flex;flex-direction:column;gap:2px;min-width:0}
.kb8-cs-t{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb8-cs-d{font-size:12.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb8-cs-plus{align-self:flex-start;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l1);background:transparent;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kb8-cs-plus:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
@media (max-width:720px){.kb8-cs-row{grid-template-columns:1fr}}
`), 'kybers: styles of the chat suggestions');
