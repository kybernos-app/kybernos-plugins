// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-composio — client: Connections page (rich catalog, SVG logos,
// several connections per app, the person's own MCP servers) + the key panel
// on the bundle page.
//
// Architecture:
// - This page holds NO Composio key and makes no call to Composio. The host half
//   (index.js) keeps the key in the DSH .env (the file the agents read), checks it
//   with Composio, lists and adds accounts, writes the MCP servers into the
//   profile and tests them. The page asks the host (kbCpHost) and shows the answer.
// - The grid is built on CATALOG (100 apps, 98 real SVG logos), served by the host
//   on GET /kybernos/composio/catalog and loaded on demand (catalog.js): Composio's
//   MCP exposes no catalog (resources/list -> -32601, and COMPOSIO_SEARCH_TOOLS only
//   returns 4-6 tools per request). The accounts already connected come from
//   GET /connections, which asks Composio in batches (measured: 500 toolkits in
//   about 760 ms, no side effect).
// - DSH reloads cordis.patch.yml by itself a couple of seconds after the host
//   writes it (measured), so a saved MCP server needs no restart: the row shows
//   what DSH says of it (loaded, how many tools) and asks again while it loads.
// ═══════════════════════════════════════════════════════════════════════════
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
  id: '@local/kybernos-composio',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // The page's own description lives in the Suite's « ? » card (`lead`); where the Suite is not there, it stays under the title, as it always was.
    const kbSubFallback = (cls, text, attrs) => {
      try { if (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help) return null } catch (e) { /* draw it */ }
      return h('p', Object.assign({ className: cls }, attrs || {}), text)
    }

    /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
    const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }

    // ── Composio catalog: loaded on demand from the host ──────────────────────
    // The 412 KB of the catalog are no longer inlined in this bundle: the browser only
    // downloads them when Composio is opened. catalog.js stays the source of
    // truth, served by GET /kybernos/composio/catalog (in-memory cache on the host).
    const CATALOG_URL = '/kybernos/composio/catalog'
    let CATALOG = []
    // Known apps pinned at the HEAD of the Discover grid (page 1). Slugs are the
    // real Composio toolkit ids as they appear in catalog.js (checked there).
    const POPULAR = ['gmail', 'googlecalendar', 'googledrive', 'outlook', 'slack', 'notion', 'github', 'linear', 'trello', 'asana', 'airtable', 'hubspot']
    let CAT_BY_SLUG = {}
    // Names of the apps of the full list that the local catalogue does not hold (kbCpFullRows), so a letter tile shows the right letter.
    const KB_CP_NAMES = {}
    let catalogLoad = null
    // catOk: true ONLY after a valid, NON-EMPTY catalog has loaded.
    // A 200 + [] is a valid terminal outcome (ready -> true) but leaves
    // catOk at false: that gate is what allows the opt-in retry of refresh.
    let catOk = false
    /** Loads the catalog once (memory first), then keeps it. */
    const kbCpCatalog = () => {
      if (CATALOG.length > 0) return Promise.resolve(CATALOG)
      if (catalogLoad !== null) return catalogLoad
      catalogLoad = fetch(CATALOG_URL, { credentials: 'same-origin' })
        .then((res) => {
          if (res === null || res === undefined || res.ok !== true) throw new Error('catalog unavailable (' + String(res && res.status) + ')')
          return res.json()
        })
        .then((list) => {
          // 'invalid catalog' is reserved for a NON-array: a 200 + [] is
          // a valid terminal outcome, which resolves [] without filling CATALOG.
          if (Array.isArray(list) !== true) throw new Error('invalid catalog')
          // Valid-empty: catalogLoad is reset, otherwise the resolved promise []
          // would be served again by the check above and the retry would never refetch.
          if (list.length === 0) { catalogLoad = null; return [] }
          CATALOG = list
          const m = {}
          for (const a of CATALOG) m[a.s] = a
          CAT_BY_SLUG = m
          catOk = true
          return CATALOG
        })
        .catch((e) => { catalogLoad = null; throw e })
      return catalogLoad
    }

    // <app-logos:begin>
    // ── logo seam for the other bundles ───────────────────────────────────────
    // `window.__KB_APP_LOGOS__.svg(slug)` is the embedded SVG logo of a Composio app, or null: the catalog is not here yet (the first
    // call starts its one load and `subscribe(fn)` is told when it lands), the app has no logo, or the load failed (tried again after a
    // minute, never on every render). `name(slug)` is the app's display name (« Google Calendar » for `googlecalendar`), or null for the same reasons.
    // The SVGs are this bundle's own embedded markup, never a third-party address. kybernos-plugin draws them, and writes the names, in the
    // Connectors tabs of a project and of a team; without this bundle those tiles keep their initials and the names are made from the slug.
    const kbCpLogoSubs = new Set()
    let kbCpLogoTriedAt = 0
    const kbCpEntry = (slug) => {
      try {
        const e = CAT_BY_SLUG[String(slug).toLowerCase()]
        if (e !== undefined && e !== null) return e
        if (catOk === false && catalogLoad === null && Date.now() - kbCpLogoTriedAt > 60000) {
          kbCpLogoTriedAt = Date.now()
          kbCpCatalog().then(() => { for (const f of Array.from(kbCpLogoSubs)) { try { f() } catch (e2) { /* one listener must not stop the others */ } } }, () => { /* tried again in a minute */ })
        }
      } catch (e) { /* the tile keeps its initials */ }
      return null
    }
    const kbCpLogoSvg = (slug) => {
      const e = kbCpEntry(slug)
      return (e !== null && typeof e.l === 'string' && e.l.length > 0) ? e.l : null
    }
    const kbCpAppName = (slug) => {
      const e = kbCpEntry(slug)
      return (e !== null && typeof e.n === 'string' && e.n.trim().length > 0) ? e.n.trim() : null
    }
    try {
      window.__KB_APP_LOGOS__ = { version: 1, svg: kbCpLogoSvg, name: kbCpAppName, subscribe: (fn) => { kbCpLogoSubs.add(fn); return () => { kbCpLogoSubs.delete(fn) } } }
    } catch (e) { /* no window: the tiles keep their initials */ }
    // <app-logos:end>

    // ── host calls ────────────────────────────────────────────────────────────
    // This page holds no Composio key. The host half (index.js) keeps it in the DSH .env (where the agents
    // read it), checks it with Composio, and makes every call to Composio on the page's behalf: accounts,
    // connectors, the connector test. The page only asks.
    const HOST = '/kybernos/composio'
    /** One call to the host: { status, json } (json is null when the body is not JSON). Never throws: no network is { status: 0 }. */
    const kbCpHost = async (path, method, body) => {
      try {
        const init = { method: method || 'GET', credentials: 'same-origin' }
        if (body !== undefined) { init.headers = { 'content-type': 'application/json' }; init.body = JSON.stringify(body) }
        const res = await fetch(HOST + path, init)
        let json = null
        try { json = await res.json() } catch (e) { json = null }
        return { status: res.status, json: json }
      } catch (e) { return { status: 0, json: null } }
    }

    // ── URL rule for everything the user can click or the page can open ──────
    // Card JSON is model output and `redirect_url` is a remote server's reply, so
    // neither is trusted. Only an absolute http(s) URL may become a link: a
    // `javascript:`, `data:` or `vbscript:` scheme, a relative or a malformed
    // value never does. Returns the normalised href (URL.href) or null.
    const kbCpWebUrl = (raw) => {
      if (typeof raw !== 'string') return null
      try {
        const u = new URL(raw)
        return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null
      } catch (e) { return null }
    }

    // Persistent authorization links per toolkit (reopenable until ACTIVE).
    // Composio announces a 10-minute expiry: the timestamp is stored and the
    // expired link is hidden (otherwise a dead banner would stay on screen forever).
    // The stored value is re-checked on read: localStorage is writable by anything
    // running on this origin, so what it holds is not trusted either.
    const KB_CP_LINKS = 'composio.authLinks'
    const LINK_TTL_MS = 10 * 60 * 1000
    const kbCpGetLink = (slug) => {
      try {
        const all = JSON.parse(localStorage.getItem(KB_CP_LINKS) || '{}')
        const e = all[slug]
        if (e === null || e === undefined) return null
        const url = typeof e === 'string' ? e : e.url
        const at = typeof e === 'string' ? 0 : e.at
        if (typeof url !== 'string' || url.length === 0) return null
        if (at && Date.now() - at > LINK_TTL_MS) return null
        return kbCpWebUrl(url)
      } catch (e2) { return null }
    }
    const kbCpSaveLink = (slug, url) => {
      const safe = kbCpWebUrl(url)
      if (safe === null) return
      try { const all = JSON.parse(localStorage.getItem(KB_CP_LINKS) || '{}'); all[slug] = { url: safe, at: Date.now() }; localStorage.setItem(KB_CP_LINKS, JSON.stringify(all)) } catch (e) { }
    }
    const kbCpDropLink = (slug) => { try { const all = JSON.parse(localStorage.getItem(KB_CP_LINKS) || '{}'); delete all[slug]; localStorage.setItem(KB_CP_LINKS, JSON.stringify(all)) } catch (e) { } }

    // ── catalog helpers ───────────────────────────────────────────────────────
    // CAT_BY_SLUG is (re)built when the catalog arrives (kbCpCatalog).
    // A category as a person reads it: « developer-tools » → « Developer tools ».
    const kbCpCat = (c) => { const s = String(c === undefined || c === null ? '' : c).replace(/[-_]+/g, ' ').trim(); return s === '' ? 'App' : (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\b(ai|api|crm|erp|hr|seo|sms)\b/gi, (w) => w.toUpperCase()) }
    // The Assistant display (stored `simple`): MCP servers are for Cowork (owner, 2026-11-26).
    const kbCpAssistant = () => { try { return document.documentElement.getAttribute('data-kb-mode') === 'simple' } catch (e) { return false } }
    // A phone: the Kybernos app, or the screen the phone layout takes (kybernos-mobile's own media query). There a page opens in « the browser », not in « a new tab ».
    const kbCpPhone = () => { try { return document.documentElement.classList.contains('kb-app') || window.matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse)').matches === true } catch (e) { return false } }
    const catOf = (slug) => CAT_BY_SLUG[slug] || null
    const nameOf = (slug) => { const c = catOf(slug); return c ? c.n : (KB_CP_NAMES[slug] || slug) }
    const logoOf = (slug) => { const c = catOf(slug); return c ? c.l : null }

    // ── i18n ──────────────────────────────────────────────────────────────────
    const STR = {
      'composio.keysave': { fr: 'Enregistrer', en: 'Save' },
      'composio.keyclear': { fr: 'Effacer', en: 'Clear' },
      'composio.keylabel': { fr: 'Clé Composio', en: 'Composio key' },
      'composio.keynote': { fr: 'Ta clé personnelle Composio : elle pilote cet onglet ET les agents du chat. Elle reste sur cette machine ; les outils sont appelés chez Composio.', en: 'Your personal Composio key: it drives this tab AND the chat agents. It stays on this machine; the tools are called at Composio.' },
      'composio.keyhelpq': { fr: 'Comment trouver ma clé Composio ?', en: 'How do I find my Composio key?' },
      'composio.keyhelp1': { fr: 'Ouvre dashboard.composio.dev et connecte-toi (compte gratuit).', en: 'Open dashboard.composio.dev and sign in (free account).' },
      'composio.keyhelp2': { fr: 'Menu Settings ▸ API Keys, puis Generate new key.', en: 'Menu Settings ▸ API Keys, then Generate new key.' },
      'composio.keyhelp3': { fr: 'Colle la clé (elle commence par ck_…) ci-dessus : elle est enregistrée sur ta machine.', en: 'Paste the key (it starts with ck_…) above: it is saved on your machine.' },
      'kb.cp.title': { fr: 'Apps', en: 'Apps' },
      'kb.cp.sub': { fr: 'Les apps, serveurs MCP et API par lesquels tes agents agissent. Les apps passent par Composio (ta clé) ou ton compte Kybernos : plusieurs connexions par app, une par compte.', en: 'The apps, MCP servers and APIs your agents act through. Apps go through Composio (your key) or your Kybernos account: several connections per app, one per account.' },
      'kb.cp.search': { fr: 'Chercher une app — Slack, GitHub, facturation…', en: 'Search an app — Slack, GitHub, billing…' },
      'kb.cp.chipall': { fr: 'Toutes', en: 'All' },
      'kb.cp.chipconn': { fr: 'Connectées', en: 'Connected' },
      // (29/09) the Plugins tab left the Resources page: Settings is the target.
      'kb.cp.nokey': { fr: "Ajoute ta clé Composio dans Réglages › Connecteurs pour activer les connexions.", en: 'Add your Composio key in Settings › Connectors to enable connections.' },
      'kb.cp.connected': { fr: 'Connecté', en: 'Connected' },
      'kb.cp.pend': { fr: 'En attente', en: 'Pending' },
      'kb.cp.empty': { fr: 'Aucune app ne correspond.', en: 'No matching app.' },
      'kb.cp.openlink': { fr: 'Ouvrir la page d’autorisation', en: 'Open the authorization page' },
      'kb.cp.wait': { fr: 'Autorisation en cours — termine dans l’onglet ouvert, puis attends la confirmation…', en: 'Authorizing — finish in the opened tab, then wait for confirmation…' },
      'kb.cp.wait.phone': { fr: 'Autorisation en cours — termine dans le navigateur, puis attends la confirmation…', en: 'Authorizing — finish in your browser, then wait for confirmation…' },
      'kb.cp.accounts': { fr: 'compte(s)', en: 'account(s)' },
      'kb.cp.addconn': { fr: 'Ajouter une connexion', en: 'Add a connection' },
      'kb.cp.remove': { fr: 'Supprimer', en: 'Remove' },
      'kb.cp.noacc': { fr: 'Aucun compte connecté pour cette app.', en: 'No account connected for this app.' },
      'kb.cp.loadall': { fr: 'Charger le catalogue complet', en: 'Load the full catalog' },
      'kb.cp.loading': { fr: 'Chargement…', en: 'Loading…' },
      'kb.cp.close': { fr: 'Fermer', en: 'Close' },
      'kb.cp.active': { fr: 'Actif', en: 'ACTIVE' },
      'kb.cp.dismiss': { fr: 'Écarter ce lien', en: 'Dismiss this link' },
      'kb.cp.form.title': { fr: 'Nouveau connecteur', en: 'New connector' },
      'kb.cp.form.edit': { fr: 'Modifier le connecteur', en: 'Edit connector' },
      'kb.cp.form.name': { fr: 'Nom (kebab-case, ex. tavily)', en: 'Name (kebab-case, e.g. tavily)' },
      'kb.cp.form.type': { fr: 'Type de serveur', en: 'Server type' },
      'kb.cp.form.http': { fr: 'HTTP distant', en: 'Remote HTTP' },
      'kb.cp.form.stdio': { fr: 'Commande locale (stdio)', en: 'Local command (stdio)' },
      'kb.cp.form.url': { fr: 'URL du serveur MCP (https://…)', en: 'MCP server URL (https://…)' },
      'kb.cp.form.command': { fr: 'Commande — chemin ABSOLU (ex. /opt/homebrew/bin/node)', en: 'Command — absolute path (e.g. /opt/homebrew/bin/node)' },
      'kb.cp.form.args': { fr: 'Arguments (séparés par des espaces ; entre "guillemets" s’il y a un espace)', en: 'Arguments (space-separated; put "quotes" around one that has a space)' },
      'kb.cp.form.cwd': { fr: 'Répertoire de travail (optionnel)', en: 'Working directory (optional)' },
      'kb.cp.form.headers': { fr: 'En-têtes', en: 'Headers' },
      'kb.cp.form.env': { fr: "Variables d'environnement", en: 'Environment variables' },
      'kb.cp.form.secrets': { fr: 'Secrets (clés API)', en: 'Secrets (API keys)' },
      'kb.cp.form.secretname': { fr: 'NOM (ex. TAVILY_API_KEY)', en: 'NAME (e.g. TAVILY_API_KEY)' },
      'kb.cp.form.secretvalue': { fr: 'valeur — gardée sur cette machine, jamais dans la config', en: 'value — kept on this machine, never in the config' },
      'kb.cp.form.tokenhint': { fr: "Astuce : dans un en-tête ou une variable, écris $NOM pour référencer le secret NOM (ex. « Bearer $TAVILY_API_KEY »).", en: 'Tip: in a header or env value, write $NAME to reference secret NAME (e.g. "Bearer $TAVILY_API_KEY").' },
      'kb.cp.form.envname': { fr: 'Nom', en: 'Name' },
      'kb.cp.form.envvalue': { fr: 'valeur ou $SECRET', en: 'value or $SECRET' },
      'kb.cp.form.addrow': { fr: 'Ajouter une ligne', en: 'Add row' },
      'kb.cp.form.saved': { fr: 'Serveur enregistré. Kybernos le charge dans quelques secondes.', en: 'Server saved. Kybernos loads it in a few seconds.' },
      'kb.cp.form.saving': { fr: 'Enregistrement…', en: 'Saving…' },
      'kb.cp.refresh': { fr: 'Rafraîchir', en: 'Refresh' },
      'kbui.sort.az': { fr: 'A → z', en: 'A → z' },
      // (29/09) sous-onglets + aide « Connecteurs locaux ».
      'kb.cp.tab.yours': { fr: 'Tes connexions', en: 'Yours' },
      'kb.cp.tab.discover': { fr: 'Découvrir', en: 'Discover' },
      'kb.cp.intro.title': { fr: 'Connecter une app en trois étapes', en: 'Connect an app in three steps' },
      'kb.cp.intro.caption': { fr: 'Une app est choisie dans Découvrir, autorisée dans son propre onglet, puis disponible pour tes agents.', en: 'An app is picked in Discover, authorised in its own tab, then available to your agents.' },
      'kb.cp.intro.caption.phone': { fr: 'Une app est choisie dans Découvrir, autorisée dans le navigateur, puis disponible pour tes agents.', en: 'An app is picked in Discover, authorised in your browser, then available to your agents.' },
      'kb.cp.intro.s1t': { fr: 'Choisis une app', en: 'Pick an app' },
      'kb.cp.intro.s1b': { fr: 'Dans Découvrir, choisis une app et clique « Ajouter une connexion ». Il faut ta clé Composio ou ton compte Kybernos.', en: 'In Discover, pick an app and click “Add a connection”. It needs your Composio key or your Kybernos account.' },
      'kb.cp.intro.s2t': { fr: 'Autorise-la', en: 'Authorise it' },
      'kb.cp.intro.s2b': { fr: 'Un onglet de l’app s’ouvre : connecte-toi et autorise l’accès.', en: 'A tab of the app opens: sign in and allow access.' },
      'kb.cp.intro.s2b.phone': { fr: 'La page de l’app s’ouvre dans le navigateur : connecte-toi et autorise l’accès.', en: 'The app’s page opens in your browser: sign in and allow access.' },
      'kb.cp.intro.s3t': { fr: 'Tes agents s’en servent', en: 'Your agents use it' },
      'kb.cp.intro.s3b': { fr: 'Elle apparaît dans « Tes connexions » : tes agents peuvent agir dans cette app.', en: 'It appears under Yours: your agents can now act in that app.' },
      'kb.cp.intro.m.row': { fr: 'CRM Acme', en: 'Acme CRM' },
      'kb.cp.intro.m.hot': { fr: 'Agenda Acme', en: 'Acme Calendar' },
      'kb.cp.intro.m.st1': { fr: 'Non connecté', en: 'Not connected' },
      'kb.cp.intro.m.wait': { fr: 'Autorisation…', en: 'Authorising…' },
      'kb.cp.intro.m.allow': { fr: 'Autoriser', en: 'Allow' },
      'kb.cp.yours.empty': { fr: 'Aucune app connectée pour l’instant — le catalogue t’attend.', en: 'No app connected yet — the catalog is waiting for you.' },
      'kb.cp.popular': { fr: 'Populaire', en: 'Popular' },
      // ── Settings page (Settings ▸ Connectors) ──
      'kb.cp.set.nav': { fr: 'Connecteurs', en: 'Connectors' },
      'kb.cp.set.h1': { fr: 'Connecteurs', en: 'Connectors' },
      'kb.cp.set.key.on': { fr: 'Configurée', en: 'Configured' },
      'kb.cp.set.key.off': { fr: 'Non configurée', en: 'Not configured' },
      'kb.cp.set.key.src.env': { fr: 'fournie par l’environnement', en: 'provided by the environment' },
      'kb.cp.set.key.src.setting': { fr: 'enregistrée ici', en: 'saved here' },
      'kb.cp.set.key.src.none': { fr: 'source inconnue', en: 'unknown source' },
      'kb.cp.set.connH': { fr: 'Connexions', en: 'Connections' },
      'kb.cp.set.connSub': { fr: 'Les apps reliées à ta clé, avec leurs comptes.', en: 'The apps linked to your key, with their accounts.' },
      'kb.cp.set.connNone': { fr: 'Aucune connexion active pour l’instant.', en: 'No active connection yet.' },
      'kb.cp.set.open': { fr: 'Ouvrir les connecteurs', en: 'Open Connectors' },
      // (POC) "Kybernos" pill of the engine's Plugins page.
      'kb.cp.kbf.help': { fr: 'Ne montrer que les plugins Kybernos (@local/kybernos-*)', en: 'Show only Kybernos plugins (@local/kybernos-*)' },
      'kb.cp.yours.go': { fr: 'Parcourir le catalogue', en: 'Browse the catalog' },
      'kb.cp.err.catalog': { fr: 'Catalogue', en: 'Catalog' },
      'kb.cp.err.fullcatalog': { fr: 'Catalogue complet indisponible', en: 'Full catalog unavailable' },
      'kb.cp.err.remove': { fr: 'Suppression impossible', en: 'Could not remove' },
      'kb.cp.account': { fr: '(compte)', en: '(account)' },
      'kb.cp.account.name': { fr: 'Compte', en: 'Account' },
      'kb.cp.card.available': { fr: 'dispo', en: 'available' },
      'kb.cp.card.open': { fr: 'Ouvrir', en: 'Open' },
      'kb.cp.card.resource': { fr: 'Ressource', en: 'Resource' },
      'kb.cp.card.all': { fr: 'Tous les connecteurs', en: 'All connectors' },
      // What a failed call says, by code (the host and the MCP client use the same codes).
      'kb.cp.err.401': { fr: 'Composio a refusé la clé API (401). Vérifie-la dans le panneau de la clé.', en: 'Composio rejected the API key (401). Check it in the key panel.' },
      'kb.cp.err.429': { fr: 'Composio limite le débit (429) : réessaie dans un instant.', en: 'Composio is rate limiting requests (429): try again in a moment.' },
      'kb.cp.err.timeout': { fr: 'Composio n’a pas répondu à temps.', en: 'Composio did not answer in time.' },
      'kb.cp.err.offline': { fr: 'Composio est injoignable (réseau).', en: 'Composio cannot be reached (network).' },
      'kb.cp.err.other': { fr: 'Composio a répondu par une erreur ({code}).', en: 'Composio answered with an error ({code}).' },
      'kb.cp.err.gateway': { fr: 'Composio a un souci passager ({code}) : réessaie dans un instant.', en: 'Composio has a passing problem ({code}): try again in a moment.' },
      // Key panel: what the HOST (the agents) sees, as opposed to this browser.
      // Card button that sends text into the conversation: the text is shown first.
      'kb.cp.accept.confirm': { fr: 'Envoyer ce message dans la conversation ?', en: 'Send this message in the conversation?' },
      'kb.cp.accept.toolong': { fr: 'Ce message est trop long pour être envoyé d’un clic : il n’a pas été envoyé.', en: 'This message is too long to send with one click: it was not sent.' },
      // ── key panel: what is saved, whether Composio accepts it, whether the agents hold it ──
      'composio.keyset': { fr: 'Clé enregistrée sur cette machine', en: 'Key saved on this machine' },
      'composio.keyunset': { fr: 'Aucune clé enregistrée', en: 'No key saved' },
      'composio.keyenv': { fr: 'Clé fournie par l’environnement de lancement de Kybernos (à changer là-bas)', en: 'Key provided by the environment Kybernos was started with (change it there)' },
      'composio.accepted': { fr: 'Composio l’accepte', en: 'Composio accepts it' },
      'composio.rejected': { fr: 'Composio refuse cette clé', en: 'Composio rejects this key' },
      'composio.unchecked': { fr: 'Composio ne répond pas bien : clé non vérifiée', en: 'Composio is not answering well: key not checked' },
      'composio.agentsSame': { fr: 'Les agents du chat l’utilisent', en: 'The chat agents use it' },
      'composio.agentsLater': { fr: 'Les agents du chat l’utiliseront après un redémarrage de Kybernos', en: 'The chat agents will use it after Kybernos restarts' },
      'composio.hostunknown': { fr: 'État de la clé inconnu : le plugin hôte ne répond pas. S’il vient d’être mis à jour, redémarre Kybernos.', en: 'Key state unknown: the host plugin does not answer. If it was just updated, restart Kybernos.' },
      'kb.cp.hostold': { fr: 'Le plugin hôte tourne encore dans sa version précédente : redémarre Kybernos pour activer les nouveautés. En attendant, la liste est en lecture seule.', en: 'The host plugin is still running its previous version: restart Kybernos to activate the changes. Meanwhile the list is read only.' },
      'composio.migrate': { fr: 'Une clé de l’ancienne version est dans ce navigateur. L’enregistrer sur cette machine ?', en: 'A key from the previous version is in this browser. Save it on this machine?' },
      'composio.err.invalid': { fr: 'Une clé Composio commence par ck_ et ne contient pas d’espace.', en: 'A Composio key starts with ck_ and has no spaces.' },
      'composio.err.rejected': { fr: 'Composio a refusé cette clé : elle n’a pas été enregistrée.', en: 'Composio rejected this key: it was not saved.' },
      'composio.err.inherited': { fr: 'La clé vient de l’environnement de lancement de Kybernos : change-la là-bas.', en: 'The key comes from the environment Kybernos was started with: change it there.' },
      'composio.err.write': { fr: 'La clé n’a pas pu être enregistrée.', en: 'The key could not be saved.' },
      'composio.saved': { fr: 'Clé enregistrée. Les agents l’utiliseront après un redémarrage de Kybernos.', en: 'Key saved. The agents will use it after Kybernos restarts.' },
      'composio.savedlive': { fr: 'Clé enregistrée.', en: 'Key saved.' },
      'composio.savedunchecked': { fr: 'Clé enregistrée, mais Composio ne répond pas : elle n’a pas pu être vérifiée.', en: 'Key saved, but Composio does not answer: it could not be checked.' },
      // ── the MCP servers tab ──
      'kb.cp.tab.mcp': { fr: 'MCP, API et flux', en: 'MCP, APIs & feeds' },
      'kb.cp.add': { fr: 'Ajouter une connexion', en: 'Add a connection' },
      'kb.cp.add.form': { fr: 'Serveur MCP par formulaire', en: 'MCP server from a form' },
      'kb.cp.add.learn': { fr: 'Apprendre une app à Kaby', en: 'Teach Kaby an app' },
      'kb.cp.add.learnhint': { fr: 'Pour une app sans API : tu montres, Kaby retient', en: 'For an app without an API: you show, Kaby remembers' },
      'kb.cp.ln.locale': { fr: 'fr-FR', en: 'en-GB' },
      'kb.cp.ln.title': { fr: 'Apprendre une app à Kaby', en: 'Teach Kaby an app' },
      'kb.cp.ln.sub': { fr: 'Tu fais le geste une fois. Kaby sait ensuite le refaire dans tes chats.', en: 'You do it once. Kaby can then do it again in your chats.' },
      'kb.cp.ln.search': { fr: 'Apprendre cette app à Kaby', en: 'Teach Kaby this app' },
      'kb.cp.ln.url': { fr: 'Adresse de l’app', en: 'Address of the app' },
      'kb.cp.ln.look': { fr: 'Regarder', en: 'Look' },
      'kb.cp.ln.looking': { fr: 'Je regarde…', en: 'Looking…' },
      'kb.cp.ln.lookingd': { fr: 'Kaby ouvre le site et cherche ses conditions d’utilisation.', en: 'Kaby opens the site and looks for its terms of use.' },
      'kb.cp.ln.first': { fr: 'Kaby cherche d’abord un chemin plus simple : le catalogue, puis une API.', en: 'Kaby first looks for a simpler way: the catalogue, then an API.' },
      'kb.cp.ln.native': { fr: 'C’est une app installée sur cet ordinateur', en: 'It is an app installed on this computer' },
      'kb.cp.ln.native.t': { fr: 'Kaby peut l’utiliser à l’écran', en: 'Kaby can use it on the screen' },
      'kb.cp.ln.native.d': { fr: 'Il clique et lit comme toi, avec Computer Use. C’est plus lent, et il n’y a pas d’action directe à garder.', en: 'It clicks and reads as you do, with Computer Use. It is slower, and there is no direct action to keep.' },
      'kb.cp.ln.native.go': { fr: 'Demander dans un chat', en: 'Ask in a chat' },
      'kb.cp.ln.native.text': { fr: 'Avec Computer Use, ouvre cette app sur mon ordinateur et ', en: 'With Computer Use, open this app on my computer and ' },
      'kb.cp.ln.known.t': { fr: '{app} est déjà dans le catalogue', en: '{app} is already in the catalogue' },
      'kb.cp.ln.known.d': { fr: 'Connecte-la : c’est plus rapide et plus sûr que de la montrer.', en: 'Connect it: faster and safer than showing it.' },
      'kb.cp.ln.api.t': { fr: 'API officielle', en: 'Official API' },
      'kb.cp.ln.api.yes': { fr: 'Le site parle d’une API. Une clé suffit, et c’est plus solide.', en: 'The site mentions an API. A key is enough, and it lasts longer.' },
      'kb.cp.ln.api.no': { fr: 'Aucune trouvée sur le site.', en: 'None found on the site.' },
      'kb.cp.ln.api.go': { fr: 'Utiliser l’API', en: 'Use the API' },
      'kb.cp.ln.file.t': { fr: 'Fichier exporté', en: 'Exported file' },
      'kb.cp.ln.file.d': { fr: 'Si l’app sait exporter un fichier, dépose-le dans un chat : Kaby le lit. À refaire chaque fois.', en: 'If the app can export a file, drop it in a chat: Kaby reads it. To do again each time.' },
      'kb.cp.ln.show.t': { fr: 'Montrer à Kaby', en: 'Show it to Kaby' },
      'kb.cp.ln.show.fine': { fr: 'Rien trouvé dans ses conditions qui l’interdise. Tu fais le geste une fois, il le refait ensuite.', en: 'Nothing found against it in its terms. You do it once, it does it again afterwards.' },
      'kb.cp.ln.show.unknown': { fr: 'Conditions d’utilisation non trouvées. Tu fais le geste une fois, il le refait ensuite.', en: 'Terms of use not found. You do it once, it does it again afterwards.' },
      'kb.cp.ln.show.risk': { fr: 'Possible, mais les conditions du site semblent interdire l’accès automatique. Il pourrait suspendre ton compte.', en: 'Possible, but the terms of the site seem to forbid automatic access. It could suspend your account.' },
      'kb.cp.ln.terms': { fr: 'Lire les conditions', en: 'Read the terms' },
      'kb.cp.ln.right.own': { fr: 'Ce compte est à moi ou à mon entreprise, et j’ai le droit de l’utiliser ainsi', en: 'This account is mine or my company’s, and I may use it this way' },
      'kb.cp.ln.right.risk': { fr: 'J’accepte de prendre le risque', en: 'I accept the risk' },
      'kb.cp.ln.go': { fr: 'Ouvrir l’app et montrer', en: 'Open the app and show' },
      'kb.cp.ln.tag': { fr: 'Apprise en la montrant', en: 'Learned by showing' },
      'kb.cp.ln.review': { fr: 'À revoir', en: 'To review' },
      'kb.cp.ln.card.changed': { fr: 'Cette app a changé. Une action est à revoir.', en: 'This app has changed. An action needs a review.' },
      'kb.cp.ln.card.none': { fr: 'Aucune action allumée', en: 'No action switched on' },
      'kb.cp.ln.tab.actions': { fr: 'Actions', en: 'Actions' },
      'kb.cp.ln.tab.rules': { fr: 'Règles', en: 'Rules' },
      'kb.cp.ln.tab.uses': { fr: 'Utilisations', en: 'Uses' },
      'kb.cp.ln.tab.access': { fr: 'Accès', en: 'Access' },
      'kb.cp.ln.read': { fr: 'Lecture', en: 'Reads' },
      'kb.cp.ln.write': { fr: 'Écriture', en: 'Changes data' },
      'kb.cp.ln.try': { fr: 'Essayer', en: 'Try' },
      'kb.cp.ln.trying': { fr: 'Essai en cours…', en: 'Trying…' },
      'kb.cp.ln.trydry': { fr: 'Essayer sans envoyer', en: 'Try without sending' },
      'kb.cp.ln.reshow': { fr: 'Remontrer', en: 'Show again' },
      'kb.cp.ln.more': { fr: 'Montrer un autre geste', en: 'Show something else' },
      'kb.cp.ln.screen': { fr: 'Kaby refait les étapes à l’écran : plus lent.', en: 'Kaby does the steps on the screen: slower.' },
      'kb.cp.ln.changed': { fr: 'Le {date}, l’app a répondu autre chose. Kaby s’est arrêté.', en: 'On {date} the app answered something else. Kaby stopped.' },
      'kb.cp.ln.relearn': { fr: 'Laisser Kaby la réapprendre', en: 'Let Kaby learn it again' },
      'kb.cp.ln.relearning': { fr: 'Kaby rouvre la page et cherche la même liste…', en: 'Kaby opens the page again and looks for the same list…' },
      'kb.cp.ln.showself': { fr: 'Montrer moi-même', en: 'Show it myself' },
      'kb.cp.ln.notfound': { fr: 'Kaby n’a pas retrouvé la même liste. Montre-lui à nouveau.', en: 'Kaby did not find the same list. Show it again.' },
      'kb.cp.ln.found': { fr: 'Kaby a retrouvé la liste. Compare avant de l’utiliser.', en: 'Kaby found the list. Compare before using it.' },
      'kb.cp.ln.cmp.same': { fr: 'Pareil : ', en: 'Same: ' },
      'kb.cp.ln.cmp.added': { fr: 'Nouveau : ', en: 'New: ' },
      'kb.cp.ln.cmp.lost': { fr: 'Disparu : ', en: 'Gone: ' },
      'kb.cp.ln.usenew': { fr: 'Utiliser la nouvelle version', en: 'Use the new version' },
      'kb.cp.ln.restore': { fr: 'Revenir à la version d’avant', en: 'Go back to the version before' },
      'kb.cp.ln.dry': { fr: 'Tout est prêt. Rien n’est parti.', en: 'Everything is ready. Nothing was sent.' },
      'kb.cp.ln.like': { fr: 'Sous la forme ', en: 'Written like ' },
      'kb.cp.ln.like.y': { fr: 'AAAA', en: 'YYYY' },
      'kb.cp.ln.like.d': { fr: 'JJ', en: 'DD' },
      'kb.cp.ln.filegot': { fr: 'Fichier reçu : ', en: 'File received: ' },
      'kb.cp.ln.empty': { fr: 'La réponse est vide.', en: 'The answer is empty.' },
      'kb.cp.ln.rule.write': { fr: 'Tout ce qui modifie attend ton accord', en: 'Whatever changes data waits for your approval' },
      'kb.cp.ln.rule.writed': { fr: 'À chaque fois, et jamais depuis une automatisation.', en: 'Every time, and never from an automation.' },
      'kb.cp.ln.rule.writenone': { fr: 'Aucune action de cette app ne modifie de données pour l’instant.', en: 'No action of this app changes data for now.' },
      'kb.cp.ln.rule.always': { fr: 'Toujours active', en: 'Always on' },
      'kb.cp.ln.rule.max': { fr: '{arg} : pas plus de', en: '{arg}: no more than' },
      'kb.cp.ln.rule.nolimit': { fr: 'Sans limite', en: 'No limit' },
      'kb.cp.ln.rule.auto': { fr: 'Les automatisations peuvent lire', en: 'Automations may read' },
      'kb.cp.ln.rule.autod': { fr: 'Sans toi devant l’écran. Lire seulement.', en: 'Without you at the screen. Reading only.' },
      'kb.cp.ln.uses.none': { fr: 'Pas encore utilisée.', en: 'Not used yet.' },
      'kb.cp.ln.uses.chat': { fr: 'Un chat', en: 'A chat' },
      'kb.cp.ln.uses.auto': { fr: 'Une automatisation', en: 'An automation' },
      'kb.cp.ln.uses.try': { fr: 'Essai depuis cette fiche', en: 'Try from this sheet' },
      'kb.cp.ln.uses.ok': { fr: 'Réussi', en: 'Done' },
      'kb.cp.ln.uses.ko': { fr: 'Pas abouti', en: 'Did not work' },
      'kb.cp.ln.acc.one': { fr: 'Garde au moins un accès, ou retire l’app.', en: 'Keep at least one access, or remove the app.' },
      'kb.cp.ln.acc.chats': { fr: 'Mes chats et mes automatisations', en: 'My chats and my automations' },
      'kb.cp.ln.acc.team': { fr: 'Équipe ', en: 'Team ' },
      'kb.cp.ln.acc.conn': { fr: 'Connexion', en: 'Sign-in' },
      'kb.cp.ln.acc.connd': { fr: 'Ta session reste dans le navigateur du Coffre, sur cet ordinateur. Kaby ne voit jamais ton mot de passe. Pas encore disponible sur un ordinateur cloud.', en: 'Your session stays in the Vault’s browser, on this computer. Kaby never sees your password. Not available on a cloud computer yet.' },
      'kb.cp.ln.acc.right': { fr: 'Ton droit d’accès', en: 'Your right to use it' },
      'kb.cp.ln.acc.own': { fr: 'Confirmé le {date}.', en: 'Confirmed on {date}.' },
      'kb.cp.ln.acc.risk': { fr: 'Risque accepté le {date}.', en: 'Risk accepted on {date}.' },
      'kb.cp.ln.del': { fr: 'Retirer cette app', en: 'Remove this app' },
      'kb.cp.ln.delsure': { fr: 'Kaby oubliera toutes ses actions.', en: 'Kaby will forget all its actions.' },
      'kb.cp.ln.delyes': { fr: 'Oui, retirer', en: 'Yes, remove' },
      'kb.cp.ln.err.bad_url': { fr: 'Écris l’adresse d’un site, en https.', en: 'Type the address of a site, in https.' },
      'kb.cp.ln.err.absent': { fr: 'Active le Coffre dans Kybernos Suite : c’est son navigateur qui sert ici.', en: 'Turn on the Vault in Kybernos Suite: it is its browser that is used here.' },
      'kb.cp.ln.err.no_chrome': { fr: 'Installe d’abord Google Chrome sur cet ordinateur.', en: 'Install Google Chrome on this computer first.' },
      'kb.cp.ln.err.locked': { fr: 'Le Coffre est verrouillé. Déverrouille-le dans Réglages.', en: 'The Vault is locked. Unlock it in Settings.' },
      'kb.cp.ln.err.needs_signin': { fr: 'Ta session est finie sur ce site. Remontre un geste pour te reconnecter.', en: 'The session has ended on this site. Show something again to sign in.' },
      'kb.cp.ln.err.changed': { fr: 'L’app a répondu autre chose.', en: 'The app answered something else.' },
      'kb.cp.ln.err.missing_value': { fr: 'Il manque une valeur.', en: 'A value is missing.' },
      'kb.cp.ln.err.bad_value': { fr: 'Cette valeur ne convient pas.', en: 'This value does not fit.' },
      'kb.cp.ln.err.over_limit': { fr: 'Cette valeur dépasse ta limite.', en: 'This value is over your limit.' },
      'kb.cp.ln.err.not_found': { fr: 'Introuvable.', en: 'Not found.' },
      'kb.cp.ln.err.site_unreachable': { fr: 'Le site n’a pas répondu.', en: 'The site did not answer.' },
      'kb.cp.ln.err.site_error': { fr: 'Le site a répondu par une erreur.', en: 'The site answered with an error.' },
      'kb.cp.ln.err.other': { fr: 'Ça n’a pas marché. Réessaie.', en: 'It did not work. Try again.' },
      'kb.cp.add.formhint': { fr: 'HTTP distant ou commande locale', en: 'Remote HTTP or local command' },
      'kb.cp.add.json': { fr: 'Serveur MCP par JSON', en: 'MCP server from JSON' },
      'kb.cp.add.jsonhint': { fr: 'Le bloc « mcpServers » d’une documentation', en: 'The "mcpServers" block of a documentation page' },
      'kb.cp.mcp.empty': { fr: 'Aucun serveur MCP. Ajoute-en un avec un formulaire ou en collant du JSON.', en: 'No MCP server yet. Add one with a form or by pasting JSON.' },
      'kb.cp.mcp.error': { fr: 'La liste des serveurs n’a pas pu être lue : {why}', en: 'The server list could not be read: {why}' },
      'kb.cp.src.skill': { fr: 'créé par la skill', en: 'made by the skill' },
      'kb.cp.src.ro': { fr: 'lecture seule', en: 'read only' },
      'kb.cp.st.nolive': { fr: 'Configuré', en: 'Configured' },
      'kb.cp.st.loading': { fr: 'Chargement…', en: 'Loading…' },
      'kb.cp.st.active': { fr: 'Actif · {n} outils', en: 'Active · {n} tools' },
      'kb.cp.st.active.1': { fr: 'Actif · 1 outil', en: 'Active · 1 tool' },
      'kb.cp.st.noTools': { fr: 'Chargé · aucun outil', en: 'Loaded · no tools' },
      'kb.cp.st.failed': { fr: 'Échec du chargement', en: 'Failed to load' },
      'kb.cp.st.off': { fr: 'Désactivé', en: 'Disabled' },
      'kb.cp.st.notloaded': { fr: 'Pas encore chargé', en: 'Not loaded yet' },
      'kb.cp.st.stale': { fr: 'Non chargé : redémarre Kybernos', en: 'Not loaded: restart Kybernos' },
      'kb.cp.st.hint.noTools': { fr: 'Le serveur est configuré mais n’a enregistré aucun outil : il n’a sans doute pas pu démarrer. Teste-le pour voir pourquoi.', en: 'The server is configured but registered no tools: it probably could not start. Test it to see why.' },
      'kb.cp.st.hint.stale': { fr: 'L’appli n’a pas rechargé sa configuration. Redémarre-la pour que ce serveur soit chargé.', en: 'The app did not reload its configuration. Restart it for this server to load.' },
      'kb.cp.act.test': { fr: 'Tester', en: 'Test' },
      'kb.cp.act.edit': { fr: 'Modifier', en: 'Edit' },
      'kb.cp.act.del': { fr: 'Supprimer', en: 'Delete' },
      'kb.cp.act.toggle': { fr: 'Activer ou désactiver {name}', en: 'Enable or disable {name}' },
      'kb.cp.act.testing': { fr: 'Test en cours : initialisation, puis liste des outils…', en: 'Testing: initialize, then the tool list…' },
      'kb.cp.test.ok': { fr: 'Connecté en {s} s. {n} outils :', en: 'Connected in {s} s. {n} tools:' },
      'kb.cp.test.ok.1': { fr: 'Connecté en {s} s. 1 outil :', en: 'Connected in {s} s. 1 tool:' },
      'kb.cp.test.none': { fr: 'Connecté en {s} s, mais le serveur n’expose aucun outil.', en: 'Connected in {s} s, but the server exposes no tools.' },
      'kb.cp.test.fail': { fr: 'Échec du test.', en: 'Test failed.' },
      'kb.cp.test.missing': { fr: 'Secret sans valeur : {names}.', en: 'Secret with no value: {names}.' },
      'kb.cp.test.stderr': { fr: 'Dernier message du programme :', en: 'The program’s last words:' },
      'kb.cp.test.noise': { fr: '{n} ligne(s) écrites sur stdout ne sont pas du protocole : le serveur marche, mais écrit ses logs au mauvais endroit.', en: '{n} line(s) written on stdout are not protocol: the server works, but writes its logs in the wrong place.' },
      'kb.cp.terr.401': { fr: 'Le serveur refuse l’accès (401). Vérifie l’en-tête et le secret.', en: 'The server refuses access (401). Check the header and the secret.' },
      'kb.cp.terr.403': { fr: 'Le serveur interdit l’accès (403).', en: 'The server forbids access (403).' },
      'kb.cp.terr.404': { fr: 'Adresse introuvable (404). Vérifie l’URL.', en: 'Address not found (404). Check the URL.' },
      'kb.cp.terr.429': { fr: 'Le serveur limite le débit (429).', en: 'The server is rate limiting (429).' },
      'kb.cp.terr.oauth': { fr: 'Ce serveur demande une autorisation OAuth, que Kybernos ne gère pas : seul un en-tête fixe est possible.', en: 'This server asks for OAuth authorization, which Kybernos does not handle: only a fixed header is possible.' },
      'kb.cp.terr.sse': { fr: 'Cette adresse est un ancien point d’accès SSE (/sse) que Kybernos ne lit pas. Cherche l’adresse « HTTP streamable » du serveur : souvent la même avec /mcp à la place.', en: 'This address is an old SSE endpoint (/sse) that Kybernos does not read. Look for the server’s “streamable HTTP” address: often the same with /mcp instead.' },
      'kb.cp.terr.timeout': { fr: 'Pas de réponse à temps.', en: 'No answer in time.' },
      'kb.cp.terr.offline': { fr: 'Serveur injoignable.', en: 'Server unreachable.' },
      'kb.cp.terr.bad-response': { fr: 'La réponse n’est pas du MCP (une page web ? une mauvaise adresse ?).', en: 'The answer is not MCP (a web page? a wrong address?).' },
      'kb.cp.terr.rpc-error': { fr: 'Le serveur a répondu par une erreur MCP.', en: 'The server answered with an MCP error.' },
      'kb.cp.terr.spawn': { fr: 'La commande ne peut pas démarrer ({m}).', en: 'The command cannot start ({m}).' },
      'kb.cp.terr.exited': { fr: 'Le programme s’est arrêté avant de répondre ({m}).', en: 'The program stopped before answering ({m}).' },
      'kb.cp.terr.other': { fr: 'Le serveur a répondu par une erreur ({code}).', en: 'The server answered with an error ({code}).' },
      'kb.cp.spawn.ENOENT': { fr: 'introuvable', en: 'not found' },
      'kb.cp.spawn.EACCES': { fr: 'non exécutable', en: 'not executable' },
      'kb.cp.del.confirm': { fr: 'Supprimer {name} du profil ? Une sauvegarde du profil est gardée. Les secrets que le formulaire a gardés pour lui sont retirés de cette machine s’ils ne servent à rien d’autre.', en: 'Delete {name} from the profile? A backup of the profile is kept. The secrets the form kept for it are removed from this machine unless something else uses them.' },
      'kb.cp.del.go': { fr: 'Supprimer', en: 'Delete' },
      'kb.cp.del.cancel': { fr: 'Annuler', en: 'Cancel' },
      'kb.cp.del.done': { fr: 'Serveur supprimé. Kybernos le décharge dans quelques secondes.', en: 'Server deleted. Kybernos unloads it in a few seconds.' },
      'kb.cp.err.del': { fr: 'Le serveur n’a pas pu être supprimé', en: 'The server could not be deleted' },
      'kb.cp.err.toggle': { fr: 'Le serveur n’a pas pu être modifié', en: 'The server could not be changed' },
      // ── the form ──
      'kb.cp.form.save': { fr: 'Enregistrer', en: 'Save' },
      'kb.cp.form.cancel': { fr: 'Annuler', en: 'Cancel' },
      'kb.cp.form.rename': { fr: 'Renommer…', en: 'Rename…' },
      'kb.cp.form.renamehint': { fr: 'Renommer crée un nouveau serveur, retire l’ancien et garde ses secrets.', en: 'Renaming creates a new server, removes the old one and keeps its secrets.' },
      'kb.cp.form.skillnote': { fr: 'Créé par la skill, pas par ce formulaire. En l’enregistrant, tu le fais passer au format standard : ses commentaires sont perdus, l’ancien fichier est sauvegardé.', en: 'Made by the skill, not by this form. Saving moves it to the standard format: its comments are lost, the old file is backed up.' },
      'kb.cp.form.ro': { fr: 'Ce serveur ne peut pas être modifié ici ({reason}). Modifie cordis.patch.yml à la main, ou demande-le à l’agent.', en: 'This server cannot be edited here ({reason}). Edit cordis.patch.yml by hand, or ask the agent.' },
      'kb.cp.form.test': { fr: 'Tester sans enregistrer', en: 'Test without saving' },
      'kb.cp.form.secretset': { fr: 'défini', en: 'set' },
      'kb.cp.form.secretunset': { fr: 'sans valeur', en: 'no value' },
      'kb.cp.form.secretreplace': { fr: 'Remplacer', en: 'Replace' },
      'kb.cp.form.secretnew': { fr: 'nouvelle valeur', en: 'new value' },
      'kb.cp.form.secretnone': { fr: 'Aucun secret. Écris $NOM dans un en-tête ou une variable pour y faire référence.', en: 'No secret. Write $NAME in a header or a variable to refer to one.' },
      'kb.cp.form.advanced': { fr: 'Avancé', en: 'Advanced' },
      'kb.cp.form.timeout': { fr: 'Délai d’un appel d’outil (secondes)', en: 'Tool call timeout (seconds)' },
      'kb.cp.form.noname': { fr: 'Donne un nom au serveur.', en: 'Give the server a name.' },
      'kb.cp.cmd.use': { fr: 'Utiliser {path}', en: 'Use {path}' },
      'kb.cp.cmd.allow': { fr: 'Autoriser {dir} et utiliser {path}', en: 'Allow {dir} and use {path}' },
      'kb.cp.cmd.explain': { fr: 'Ce dossier n’est pas dans la liste de confiance. Kybernos lancera ce programme à chaque démarrage : ne confirme que si tu le reconnais.', en: 'This folder is not on the trusted list. Kybernos will run this program every time it starts: confirm only if you recognise it.' },
      'kb.cp.cmd.none': { fr: 'Aucun programme de ce nom n’a été trouvé sur cette machine.', en: 'No program of that name was found on this machine.' },
      // ── pasting JSON ──
      'kb.cp.imp.title': { fr: 'Coller du JSON', en: 'Paste JSON' },
      'kb.cp.imp.sub': { fr: 'format « mcpServers » (Claude Desktop, Cursor, docs des serveurs)', en: '"mcpServers" format (Claude Desktop, Cursor, server docs)' },
      'kb.cp.imp.label': { fr: 'Le bloc de configuration', en: 'The configuration block' },
      'kb.cp.imp.invalid': { fr: 'Ce n’est pas du JSON valide : {why}', en: 'This is not valid JSON: {why}' },
      'kb.cp.imp.nomap': { fr: 'Aucun bloc « mcpServers » trouvé.', en: 'No "mcpServers" block found.' },
      'kb.cp.imp.nocmd': { fr: 'Le bloc est là, mais aucun serveur n’a de commande ni d’adresse.', en: 'The block is there, but no server has a command or an address.' },
      'kb.cp.imp.badurl': { fr: 'L’adresse n’est pas une adresse http(s) valide.', en: 'The address is not a valid http(s) address.' },
      'kb.cp.imp.go': { fr: 'Importer la sélection', en: 'Import the selection' },
      'kb.cp.imp.hint': { fr: 'Rien n’est écrit avant « Importer ». Les valeurs secrètes ne repassent jamais à l’écran.', en: 'Nothing is written before "Import". Secret values never come back to the screen.' },
      'kb.cp.imp.exists': { fr: 'Un serveur de ce nom existe déjà : l’importer le remplace.', en: 'A server of that name exists: importing replaces it.' },
      'kb.cp.imp.sse': { fr: 'Transport SSE : Kybernos ne gère que HTTP streamable ou une commande locale.', en: 'SSE transport: Kybernos only handles streamable HTTP or a local command.' },
      'kb.cp.imp.badname': { fr: 'Nom corrigé en « {name} » (minuscules, chiffres et tirets).', en: 'Name changed to "{name}" (lowercase letters, digits and dashes).' },
      'kb.cp.imp.notfound': { fr: '« {cmd} » est introuvable sur cette machine.', en: '"{cmd}" was not found on this machine.' },
      'kb.cp.imp.relative': { fr: '« {cmd} » n’est pas un chemin absolu : {path} est présent sur cette machine.', en: '"{cmd}" is not an absolute path: {path} exists on this machine.' },
      'kb.cp.imp.allow': { fr: 'Autoriser {dir}', en: 'Allow {dir}' },
      'kb.cp.imp.secret': { fr: '{what} : la valeur sera gardée sur cette machine et remplacée par ${name}.', en: '{what}: the value is kept on this machine and replaced by ${name}.' },
      'kb.cp.imp.done': { fr: '{n} serveur(s) importé(s). Kybernos les charge dans quelques secondes.', en: '{n} server(s) imported. Kybernos loads them in a few seconds.' },
      'kb.cp.imp.failed': { fr: 'Échec pour {name} : {why}', en: 'Failed for {name}: {why}' },
      'kb.cp.imp.none': { fr: 'Rien à importer.', en: 'Nothing to import.' },
      'kb.cp.kc.mode.label': { fr: 'Mode', en: 'Mode' },
      'kb.cp.kc.mode.personal': { fr: 'Ma clé Composio', en: 'My Composio key' },
      'kb.cp.kc.mode.kybernos': { fr: 'Connexions Kybernos', en: 'Kybernos connections' },
      'kb.cp.kc.mode.hint.personal': { fr: 'Tes comptes Composio, avec ta propre clé, sur cette machine.', en: 'Your Composio accounts, with your own key, on this machine.' },
      'kb.cp.kc.mode.hint.kybernos': { fr: 'Tes apps reliées à ton compte Kybernos : tous tes agents les utilisent, sans clé sur cette machine.', en: 'Your apps linked to your Kybernos account: all your agents use them, with no key on this machine.' },
      'kb.cp.kc.add': { fr: 'Connecter une app', en: 'Connect an app' },
      'kb.cp.kc.meter': { fr: '{count} sur {limit} connexions', en: '{count} of {limit} connections' },
      'kb.cp.kc.meter.nolimit': { fr: '{count} connexion(s)', en: '{count} connection(s)' },
      'kb.cp.kc.meter.note': { fr: 'Une demande en attente compte aussi.', en: 'A pending request counts too.' },
      'kb.cp.kc.full': { fr: 'Limite atteinte ({limit} sur {limit}) : retire une connexion pour en ajouter. Le maximum dépend de ton offre.', en: 'Limit reached ({limit} of {limit}): remove a connection to add one. The maximum depends on your plan.' },
      'kb.cp.kc.pro.title': { fr: 'Inclus dans les formules payantes', en: 'Included in paid plans' },
      'kb.cp.kc.pro.body': { fr: 'Les connexions Kybernos font partie des formules payantes : tes apps sont reliées une fois à ton compte et tous tes agents les utilisent. Ta propre clé Composio reste utilisable gratuitement dans l’autre mode.', en: 'Kybernos connections are part of the paid plans: your apps are linked once to your account and all your agents use them. Your own Composio key still works for free in the other mode.' },
      'kb.cp.kc.pro.cta': { fr: 'Voir les formules', en: 'See the plans' },
      'kb.cp.kc.empty': { fr: 'Aucune app connectée. Connecte Gmail, GitHub ou Slack : tes agents pourront les utiliser aussitôt.', en: 'No app connected. Connect Gmail, GitHub or Slack: your agents can use them right away.' },
      'kb.cp.kc.st.active': { fr: 'Actif', en: 'Active' },
      'kb.cp.kc.st.pending': { fr: 'En attente', en: 'Pending' },
      'kb.cp.kc.st.failed': { fr: 'Échec', en: 'Failed' },
      'kb.cp.kc.st.expired': { fr: 'Expirée', en: 'Expired' },
      'kb.cp.kc.st.disabled': { fr: 'Désactivée', en: 'Disabled' },
      'kb.cp.kc.st.unknown': { fr: 'Inconnu', en: 'Unknown' },
      'kb.cp.kc.type.api_key': { fr: 'clé API', en: 'API key' },
      'kb.cp.kc.default': { fr: 'par défaut', en: 'default' },
      'kb.cp.kc.pend': { fr: 'Termine dans l’onglet ouvert chez {app}. Cette ligne se met à jour toute seule.', en: 'Finish in the tab opened at {app}. This row updates by itself.' },
      'kb.cp.kc.pend.phone': { fr: 'Termine dans le navigateur, chez {app}. Cette ligne se met à jour toute seule.', en: 'Finish in your browser at {app}. This row updates by itself.' },
      'kb.cp.kc.pend.sub': { fr: 'Vérifié toutes les 5 s, pendant 10 minutes au plus. Onglet fermé ? Annule et recommence.', en: 'Checked every 5 s, for 10 minutes at most. Tab closed? Cancel and start again.' },
      'kb.cp.kc.pend.open': { fr: 'Ouvrir la page d’autorisation', en: 'Open the authorization page' },
      'kb.cp.kc.pend.timeout': { fr: 'Toujours en attente après 10 minutes. Annule et recommence.', en: 'Still pending after 10 minutes. Cancel and start again.' },
      'kb.cp.kc.failed.refused': { fr: '{app} a refusé la connexion.', en: '{app} refused the connection.' },
      'kb.cp.kc.failed.upstream': { fr: '{app} n’a pas répondu.', en: '{app} did not answer.' },
      'kb.cp.kc.failed.unknown': { fr: 'La connexion a échoué.', en: 'The connection failed.' },
      'kb.cp.kc.failed.hint': { fr: 'Réessaie : la tentative est retirée et une nouvelle commence.', en: 'Try again: the attempt is removed and a new one starts.' },
      'kb.cp.kc.expired': { fr: 'L’accord n’est plus valable. Les agents ne peuvent plus utiliser ce compte tant qu’il n’est pas reconnecté.', en: 'The authorization is no longer valid. Agents cannot use this account until it is reconnected.' },
      'kb.cp.kc.disabled': { fr: 'Ce compte est désactivé chez Composio. Reconnecte-le pour le réutiliser.', en: 'This account is switched off at Composio. Reconnect it to use it again.' },
      'kb.cp.kc.act.cancel': { fr: 'Annuler', en: 'Cancel' },
      'kb.cp.kc.act.cancelreq': { fr: 'Annuler cette demande', en: 'Cancel that request' },
      'kb.cp.kc.act.retry': { fr: 'Réessayer', en: 'Try again' },
      'kb.cp.kc.act.reconnect': { fr: 'Reconnecter', en: 'Reconnect' },
      'kb.cp.kc.act.remove': { fr: 'Retirer', en: 'Remove' },
      'kb.cp.kc.del.confirm': { fr: 'Retirer {name} ? Les agents n’y auront plus accès, et le compte est aussi retiré chez Composio. Il faudra le reconnecter pour le retrouver.', en: 'Remove {name}? Agents lose access to it, and the account is removed at Composio too. You would have to connect it again.' },
      'kb.cp.kc.done.removed': { fr: 'Connexion retirée.', en: 'Connection removed.' },
      'kb.cp.kc.done.active': { fr: '{app} est connecté.', en: '{app} is connected.' },
      'kb.cp.kc.done.opened': { fr: 'Onglet ouvert chez {app}. Termine-y ton accord.', en: 'Tab opened at {app}. Finish your authorization there.' },
      'kb.cp.kc.done.opened.phone': { fr: 'Navigateur ouvert chez {app}. Termine-y ton accord.', en: 'Browser opened at {app}. Finish your authorization there.' },
      'kb.cp.kc.m.title': { fr: 'Connecter une app', en: 'Connect an app' },
      'kb.cp.kc.m.search': { fr: 'Chercher une app', en: 'Search an app' },
      'kb.cp.kc.m.more': { fr: 'Afficher la suite ({n} de plus)', en: 'Show more ({n} more)' },
      'kb.cp.kc.m.noapps': { fr: 'Aucune app ne correspond.', en: 'No matching app.' },
      'kb.cp.kc.m.alias': { fr: 'Nom de la connexion (facultatif)', en: 'Connection name (optional)' },
      'kb.cp.kc.m.alias.ph': { fr: 'pro, perso…', en: 'work, personal…' },
      'kb.cp.kc.m.alias.hint': { fr: 'Utile si tu connectes deux comptes {app}.', en: 'Useful if you connect two {app} accounts.' },
      'kb.cp.kc.m.key': { fr: 'Clé API {app}', en: '{app} API key' },
      'kb.cp.kc.m.key.hint': { fr: 'Envoyée une seule fois au serveur Kybernos, qui la transmet à Composio. Elle n’est enregistrée nulle part et n’est plus jamais affichée.', en: 'Sent once to the Kybernos server, which passes it to Composio. It is stored nowhere and never shown again.' },
      'kb.cp.kc.m.oauth': { fr: 'Tu seras envoyé chez {app} dans un nouvel onglet pour donner ton accord. Reviens ici ensuite : la liste se met à jour toute seule.', en: 'You will be sent to {app} in a new tab to give your authorization. Come back here afterwards: the list updates by itself.' },
      'kb.cp.kc.m.oauth.phone': { fr: 'Ton navigateur va s’ouvrir chez {app} pour donner ton accord. Reviens ici ensuite : la liste se met à jour toute seule.', en: 'Your browser will open at {app} for your authorization. Come back here afterwards: the list updates by itself.' },
      'kb.cp.kc.m.go': { fr: 'Continuer chez {app}', en: 'Continue at {app}' },
      'kb.cp.kc.m.go.key': { fr: 'Connecter', en: 'Connect' },
      'kb.cp.kc.m.used': { fr: '{count} sur {limit} connexions utilisées.', en: '{count} of {limit} connections used.' },
      'kb.cp.kc.check': { fr: 'Vérifie la liste avant de réessayer.', en: 'Check the list before trying again.' },
      'kb.cp.kc.check.go': { fr: 'Vérifier la liste', en: 'Check the list' },
      'kb.cp.kc.stale': { fr: 'La liste est peut-être périmée : le serveur n’a pas pu joindre Composio à l’instant, il montre ce qu’il savait.', en: 'The list may be out of date: the server could not reach Composio just now and shows what it knew.' },
      'kb.cp.kc.refresh': { fr: 'Actualiser', en: 'Refresh' },
      'kb.cp.kc.signin.title': { fr: 'Connecte ton compte Kybernos.', en: 'Connect your Kybernos account.' },
      'kb.cp.kc.signin.body': { fr: 'Tes apps sont reliées à ton compte, pas à cette machine : une fois connectées, tous tes agents les utilisent, ici comme ailleurs.', en: 'Your apps are linked to your account, not to this machine: once connected, all your agents use them, here and elsewhere.' },
      'kb.cp.kc.signin.go': { fr: 'Connecter mon compte Kybernos', en: 'Connect my Kybernos account' },
      'kb.cp.kc.signin.wait': { fr: 'En attente de ton accord dans l’onglet ouvert…', en: 'Waiting for your approval in the opened tab…' },
      'kb.cp.kc.signin.wait.phone': { fr: 'En attente de ton accord dans le navigateur…', en: 'Waiting for your approval in your browser…' },
      'kb.cp.kc.signin.code': { fr: 'Code : {code}', en: 'Code: {code}' },
      'kb.cp.kc.signin.open': { fr: 'Ouvrir la page', en: 'Open the page' },
      // The gate of « Add a connection » (Discover): the whole catalogue is visible to everyone, connecting needs an account or a key.
      'kb.cp.gate.title': { fr: 'Pour connecter {app}', en: 'To connect {app}' },
      'kb.cp.gate.rec': { fr: 'Recommandé', en: 'Recommended' },
      'kb.cp.gate.acc.title': { fr: 'Crée ton compte Kybernos gratuit', en: 'Create your free Kybernos account' },
      'kb.cp.gate.acc.body': { fr: 'Les {n} apps, reliées à ton compte : elles te suivent sur chaque machine, sans clé à gérer.', en: 'All {n} apps, linked to your account: they follow you on every machine, with no key to manage.' },
      'kb.cp.gate.acc.go': { fr: 'Créer mon compte', en: 'Create my account' },
      'kb.cp.gate.acc.have': { fr: 'J’ai déjà un compte', en: 'I already have one' },
      'kb.cp.gate.wait': { fr: 'Je t’attends dans l’autre onglet', en: 'Waiting for you in the other tab' },
      'kb.cp.gate.wait.phone': { fr: 'Je t’attends dans le navigateur', en: 'Waiting for you in your browser' },
      'kb.cp.gate.wait.body': { fr: 'Un onglet de Kybernos s’est ouvert pour créer ton compte ou te connecter. Cette page continue ici dès que c’est fait.', en: 'A Kybernos tab opened to create your account or sign in. This page carries on here as soon as you are signed in.' },
      'kb.cp.gate.wait.body.phone': { fr: 'Le navigateur s’est ouvert pour créer ton compte Kybernos ou te connecter. Cette page continue ici dès que c’est fait.', en: 'Your browser opened to create your Kybernos account or sign in. This page carries on here as soon as you are signed in.' },
      'kb.cp.gate.key.title': { fr: 'Ou utilise ta propre clé Composio', en: 'Or use your own Composio key' },
      'kb.cp.gate.key.body': { fr: 'Déjà sur Composio ? Connecte-toi avec ton propre compte, sans compte Kybernos.', en: 'Already on Composio? Connect through your own account, with no Kybernos account.' },
      'kb.cp.gate.key.paste': { fr: 'Coller une clé', en: 'Paste a key' },
      'kb.cp.gate.key.save': { fr: 'Enregistrer et connecter', en: 'Save and connect' },
      'kb.cp.gate.key.checking': { fr: 'Vérification chez Composio…', en: 'Checking with Composio…' },
      'kb.cp.gate.key.note': { fr: 'Ouvre dashboard.composio.dev et connecte-toi (compte gratuit), puis copie la clé. Elle reste sur cette machine.', en: 'Open dashboard.composio.dev and sign in (free account), then copy the key. It stays on this machine.' },
      'kb.cp.gate.key.noapps': { fr: 'Ton compte Kybernos est bien relié, mais il ne propose pas encore les connexions d’apps ici. En attendant, une clé Composio (gratuite) permet de les connecter : elle reste sur cet ordinateur.', en: 'Your Kybernos account is linked, but it does not offer app connections here yet. Until then a Composio key (free) connects them: it stays on this computer.' },
      'kb.cp.gate.key.only': { fr: 'Pour connecter une app, colle ta clé Composio : elle reste sur cette machine.', en: 'To connect an app, paste your Composio key: it stays on this machine.' },
      'kb.cp.sess.anon': { fr: 'Sans compte', en: 'Not signed in' },
      'kb.cp.sess.kc': { fr: 'Compte Kybernos', en: 'Kybernos account' },
      'kb.cp.sess.key': { fr: 'Clé Composio perso', en: 'Own Composio key' },
      'kb.cp.sess.tip': { fr: 'Tout le catalogue est visible sans compte ; seule la connexion d’une app en demande un.', en: 'The whole catalog is visible without an account; only connecting an app needs one.' },
      'kb.cp.kc.err.signin_failed': { fr: 'La connexion du compte n’a pas abouti : réessaie.', en: 'Connecting the account did not work: try again.' },
      'kb.cp.kc.err.reconnect_required': { fr: 'Ta session Kybernos a pris fin. Connecte ton compte à nouveau.', en: 'Your Kybernos session has ended. Connect your account again.' },
      'kb.cp.kc.err.network': { fr: 'Le serveur Kybernos est injoignable. Réessaie dans un instant.', en: 'The Kybernos server cannot be reached. Try again in a moment.' },
      'kb.cp.kc.err.connection_limit': { fr: 'Limite atteinte ({count} sur {limit}). Retire une connexion pour en ajouter.', en: 'Limit reached ({count} of {limit}). Remove a connection to add one.' },
      'kb.cp.kc.err.not_in_plan': { fr: 'Ta formule n’inclut pas les connexions Kybernos.', en: 'Your plan does not include Kybernos connections.' },
      'kb.cp.kc.err.pending_exists': { fr: 'Une connexion {app} attend déjà ton accord. Termine-la, ou annule-la pour en commencer une autre.', en: 'A {app} connection is already waiting for your authorization. Finish it, or cancel it to start another.' },
      'kb.cp.kc.err.needs_api_key': { fr: 'Cette app se connecte avec une clé API : colle-la dans le champ ci-dessous.', en: 'This app connects with an API key: paste it in the field below.' },
      'kb.cp.kc.err.upstream_unavailable': { fr: 'Le serveur n’a pas pu joindre Composio. Un instant, puis réessaie.', en: 'The server could not reach Composio. Wait a moment, then try again.' },
      'kb.cp.kc.err.upstream_check': { fr: 'Le serveur n’a pas répondu à temps : la connexion a peut-être été créée.', en: 'The server did not answer in time: the connection may have been created.' },
      'kb.cp.kc.err.connections_disabled': { fr: 'Ce serveur n’offre pas les connexions pour le moment.', en: 'This server does not offer connections right now.' },
      'kb.cp.kc.err.connection_failed': { fr: 'L’app a refusé cette clé : vérifie-la, puis réessaie.', en: 'The app refused this key: check it, then try again.' },
      'kb.cp.kc.err.app_not_found': { fr: 'Cette app n’est pas proposée par le serveur.', en: 'The server does not offer this app.' },
      'kb.cp.kc.err.not_found': { fr: 'Cette connexion n’existe plus.', en: 'This connection no longer exists.' },
      'kb.cp.kc.err.too_many_requests': { fr: 'Trop de demandes d’un coup. Patiente un instant.', en: 'Too many requests at once. Wait a moment.' },
      'kb.cp.kc.err.bad_request': { fr: 'Impossible de connecter cette app pour le moment (sa configuration OAuth n’est peut-être pas encore disponible sur ce serveur).', en: 'This app could not be connected right now (its OAuth setup may not be available on this server yet).' },
      'kb.cp.kc.err.forbidden': { fr: 'Ce compte ne peut pas utiliser les connexions.', en: 'This account cannot use connections.' },
      'kb.cp.kc.err.too_large': { fr: 'Cette demande est trop volumineuse pour le serveur.', en: 'That request is too large for the server.' },
      'kb.cp.kc.err.not_on_this_server': { fr: 'Ce serveur ne propose pas les connexions.', en: 'This server does not offer connections.' },
      'kb.cp.kc.err.conflict': { fr: 'La connexion a changé entre-temps. Regarde la liste, puis réessaie.', en: 'The connection changed in the meantime. Look at the list, then try again.' },
      'kb.cp.kc.err.invalid_response': { fr: 'Le serveur a envoyé une réponse illisible. Réessaie dans un instant.', en: 'The server sent an answer that could not be read. Try again in a moment.' },
      'kb.cp.kc.err.other': { fr: 'Réponse inattendue du serveur ({code}).', en: 'Unexpected answer from the server ({code}).' },
      // Discover: the known apps get their own section, same cards.
      'kb.cp.needBy': { fr: 'Demandé par {who}', en: 'Needed by {who}' },
      'kb.cp.needLater': { fr: 'Pas maintenant (7 jours)', en: 'Not now (7 days)' },
      'kb.cp.needNever': { fr: 'Ne plus proposer', en: 'Don’t suggest again' },
      'kb.cp.needConnect': { fr: 'Connecter {app}', en: 'Connect {app}' },
      'kb.cp.needMore': { fr: '{who} et {n} de plus', en: '{who} and {n} more' },
      'kb.cp.needLoss.run.1': { fr: 'Si tu refuses, elle reste à l’arrêt.', en: 'If you refuse, it stays stopped.' },
      'kb.cp.needLoss.run.n': { fr: 'Si tu refuses, elles restent à l’arrêt.', en: 'If you refuse, they stay stopped.' },
      'kb.cp.needLoss.set.1': { fr: 'Si tu refuses, Kaby ne peut pas la mettre en route.', en: 'If you refuse, Kaby cannot set it up.' },
      'kb.cp.needLoss.set.n': { fr: 'Si tu refuses, Kaby ne peut pas les mettre en route.', en: 'If you refuse, Kaby cannot set them up.' },
      'kb.cp.needAria': { fr: 'À connecter', en: 'To connect' },
      // Settings › Connectors: which service connects the apps for the agents.
      'kb.cp.pv.lead': { fr: 'Quel service relie tes apps (Gmail, Slack, Notion…) pour tes agents. Un seul à la fois : tes agents voient celui que tu choisis ici.', en: 'Which service connects your apps (Gmail, Slack, Notion…) for your agents. One at a time: your agents see the one you choose here.' },
      'kb.cp.pv.composio': { fr: 'Composio — ta propre clé', en: 'Composio — your own key' },
      'kb.cp.pv.composio.sub': { fr: 'Tu apportes ta clé Composio. Tes comptes vivent dans ton projet Composio ; la clé reste sur cet ordinateur.', en: 'You bring your Composio key. Your accounts live in your Composio project; the key stays on this computer.' },
      'kb.cp.pv.you': { fr: 'Tu le gères', en: 'You manage it' },
      'kb.cp.pv.kybernos': { fr: 'Kybernos Cloud', en: 'Kybernos Cloud' },
      'kb.cp.pv.kybernos.sub': { fr: 'Les connexions sont gérées par ton compte Kybernos : pas de clé à gérer, et tes comptes te suivent d’un appareil à l’autre.', en: 'Connections are handled by your Kybernos account: no key to manage, and your accounts follow you across your devices.' },
      'kb.cp.pv.paid': { fr: 'Offres payantes', en: 'Paid plans' },
      'kb.cp.pv.included': { fr: 'Inclus dans ton offre', en: 'Included in your plan' },
      'kb.cp.pv.signin': { fr: 'Se connecter à Kybernos', en: 'Sign in to Kybernos' },
      'kb.cp.pv.signedout': { fr: 'Pas connecté', en: 'Not signed in' },
      'kb.cp.pv.notplan': { fr: 'Non inclus dans ton offre', en: 'Not included in your plan' },
      'kb.cp.pv.plans': { fr: 'Voir les offres', en: 'See plans' },
      'kb.cp.pv.notoffered': { fr: 'Ce serveur Kybernos ne la propose pas encore.', en: 'This Kybernos server does not offer it yet.' },
      'kb.cp.pv.connected': { fr: 'Connecté · {n} app(s)', en: 'Connected · {n} app(s)' },
      'kb.cp.pv.connectedOf': { fr: 'Connecté · {n} sur {limit} apps', en: 'Connected · {n} of {limit} apps' },
      'kb.cp.pv.manage': { fr: 'Gérer les connexions', en: 'Manage connections' },
      'kb.cp.pv.foot': { fr: 'Changer de service ne supprime rien et ne déconnecte rien chez l’autre. Les outils Kybernos Cloud ne sont proposés aux agents que lorsque Kybernos Cloud est choisi ; ceux de Composio suivent la clé enregistrée.', en: 'Switching deletes nothing and disconnects nothing at the other one. Kybernos Cloud tools are offered to agents only while Kybernos Cloud is selected; Composio’s follow the saved key.' },
      'kb.cp.pv.details': { fr: 'Détails', en: 'Details' },
      'kb.cp.pv.err': { fr: 'Le choix n’a pas pu être enregistré.', en: 'The choice could not be saved.' },
      // Add menu: an API from an OpenAPI spec, and Add with AI.
      'kb.cp.add.api': { fr: 'API depuis une spec OpenAPI', en: 'API from an OpenAPI spec' },
      'kb.cp.add.apihint': { fr: 'Une adresse de spec et une clé : chaque opération devient un outil', en: 'A spec address and a key: each operation becomes a tool' },
      'kb.cp.add.ai': { fr: 'Ajouter avec l’IA', en: 'Add with AI' },
      'kb.cp.add.aihint': { fr: 'Dis ce que tu veux brancher, l’IA cherche comment', en: 'Say what you want to connect, the AI finds how' },
      'kb.cp.add.new': { fr: 'Nouveau', en: 'New' },
      // Source connections: public web and audio streams, MQTT over TLS, inbound webhook (sources.mjs).
      'kb.cp.add.web': { fr: 'Flux web (HTTPS public)', en: 'Web stream (public HTTPS)' },
      'kb.cp.add.webhint': { fr: 'Lire un extrait de texte, JSON ou XML', en: 'Read a text, JSON or XML excerpt' },
      'kb.cp.add.audio': { fr: 'Flux audio (HTTPS public)', en: 'Audio stream (public HTTPS)' },
      'kb.cp.add.audiohint': { fr: 'Vérifier la disponibilité et le format du flux', en: 'Check feed availability and format' },
      'kb.cp.add.mqtt': { fr: 'MQTT (TLS)', en: 'MQTT (TLS)' },
      'kb.cp.add.mqtthint': { fr: 'Lire un message sur un sujet précis', en: 'Read one message from an exact topic' },
      'kb.cp.add.webhook': { fr: 'Webhook (entrant)', en: 'Webhook (inbound)' },
      'kb.cp.add.webhookhint': { fr: 'Recevoir les événements qu’un service envoie à cet ordinateur', en: 'Receive events a service sends to this computer' },
      'kb.cp.src.tag': { fr: 'Source', en: 'Source' },
      'kb.cp.src.kind.web-stream': { fr: 'Flux web', en: 'Web stream' },
      'kb.cp.src.kind.audio-stream': { fr: 'Flux audio', en: 'Audio stream' },
      'kb.cp.src.kind.mqtt': { fr: 'MQTT (TLS)', en: 'MQTT (TLS)' },
      'kb.cp.src.kind.webhook': { fr: 'Webhook (entrant)', en: 'Webhook (inbound)' },
      'kb.cp.src.title.web-stream': { fr: 'Ajouter un flux web', en: 'Add a web stream' },
      'kb.cp.src.title.audio-stream': { fr: 'Ajouter un flux audio', en: 'Add an audio stream' },
      'kb.cp.src.title.mqtt': { fr: 'Ajouter une connexion MQTT', en: 'Add an MQTT connection' },
      'kb.cp.src.title.webhook': { fr: 'Ajouter un webhook entrant', en: 'Add an inbound webhook' },
      'kb.cp.src.edit': { fr: 'Modifier la connexion', en: 'Edit the connection' },
      'kb.cp.src.name': { fr: 'Nom de la connexion', en: 'Connection name' },
      'kb.cp.src.nameph': { fr: 'Ma boutique en direct', en: 'My live storefront' },
      'kb.cp.src.url': { fr: 'Adresse HTTPS publique', en: 'Public HTTPS address' },
      'kb.cp.src.urlph': { fr: 'https://exemple.com/direct.m3u8', en: 'https://example.com/live.m3u8' },
      'kb.cp.src.audioph': { fr: 'https://exemple.com/flux-audio.mp3', en: 'https://example.com/audio-feed.mp3' },
      'kb.cp.src.urlhint': { fr: 'HTTPS sur le port 443 uniquement, sans identifiant et sans rien après « ? ». Rien n’est lu à l’ajout.', en: 'HTTPS on port 443 only, with no credentials and nothing after “?”. Nothing is read when you add it.' },
      'kb.cp.src.audiohint': { fr: 'HTTPS public, port 443, sans identifiant ni paramètres. Seules les métadonnées sont lues à la demande, sans écouter ni enregistrer le son.', en: 'Public HTTPS, port 443, no credentials or query. Only metadata is read on request, without listening to or saving the audio.' },
      'kb.cp.src.broker': { fr: 'Adresse du courtier (TLS)', en: 'Broker address (TLS)' },
      'kb.cp.src.topic': { fr: 'Sujet exact', en: 'Exact topic' },
      'kb.cp.src.mqtthint': { fr: 'MQTTS sur le port 8883 uniquement, anonyme (sans identifiant ni mot de passe), un sujet exact sans + ni #. Aucun abonnement n’est ouvert à l’ajout.', en: 'MQTTS on port 8883 only, anonymous (no username or password), one exact topic without + or #. No subscription is opened when you add it.' },
      'kb.cp.src.webhookhint': { fr: 'Un service extérieur enverra des événements à cet ordinateur. Rien n’est ouvert au public ni mis en écoute à l’ajout ; le secret s’affiche une seule fois après la création.', en: 'An external service will send events to this computer. Nothing is opened to the public or listened to when you add it; the secret is shown only once after creation.' },
      'kb.cp.src.add': { fr: 'Ajouter', en: 'Add' },
      'kb.cp.src.adding': { fr: 'Ajout…', en: 'Adding…' },
      'kb.cp.src.save': { fr: 'Enregistrer', en: 'Save' },
      'kb.cp.src.added': { fr: 'Connexion ajoutée.', en: 'Connection added.' },
      'kb.cp.src.saved': { fr: 'Modifications enregistrées.', en: 'Changes saved.' },
      'kb.cp.src.removed': { fr: 'Connexion retirée.', en: 'Connection removed.' },
      'kb.cp.src.editbtn': { fr: 'Modifier', en: 'Edit' },
      'kb.cp.src.remove': { fr: 'Retirer', en: 'Remove' },
      'kb.cp.src.removeconfirm': { fr: 'Retirer « {name} » ? Sa configuration est supprimée de cet ordinateur.', en: 'Remove “{name}”? Its configuration is deleted from this computer.' },
      'kb.cp.src.secret.title': { fr: 'Secret du webhook — à copier maintenant', en: 'Webhook secret — copy it now' },
      'kb.cp.src.secret.once': { fr: 'Ce secret ne s’affiche qu’une seule fois. Ne le donne qu’au service qui doit prévenir cet ordinateur.', en: 'This secret is shown only once. Give it only to the service that should notify this computer.' },
      'kb.cp.src.secret.label': { fr: 'Secret (en-tête Authorization: Bearer …)', en: 'Secret (Authorization: Bearer … header)' },
      'kb.cp.src.secret.path': { fr: 'Adresse d’envoi : POST {origin}{path}', en: 'Send to: POST {origin}{path}' },
      'kb.cp.src.secret.header': { fr: 'En-tête : Authorization: Bearer <secret>', en: 'Header: Authorization: Bearer <secret>' },
      'kb.cp.src.secret.body': { fr: 'Corps : text/plain ou application/json, 16 Kio au plus.', en: 'Body: text/plain or application/json, at most 16 KiB.' },
      'kb.cp.src.secret.copy': { fr: 'Copier le secret', en: 'Copy the secret' },
      'kb.cp.src.secret.copied': { fr: 'Secret copié', en: 'Secret copied' },
      'kb.cp.src.secret.done': { fr: 'J’ai copié', en: 'I copied it' },
      'kb.cp.src.err.bad_input': { fr: 'Demande invalide.', en: 'Invalid request.' },
      'kb.cp.src.err.bad_kind': { fr: 'Type de connexion inconnu.', en: 'Unknown connection type.' },
      'kb.cp.src.err.bad_name': { fr: 'Nom invalide : 1 à 65 caractères.', en: 'Invalid name: 1 to 65 characters.' },
      'kb.cp.src.err.name_taken': { fr: 'Ce nom est déjà utilisé par une autre connexion.', en: 'That name is already used by another connection.' },
      'kb.cp.src.err.bad_url': { fr: 'Adresse invalide : une adresse HTTPS publique complète est attendue.', en: 'Invalid address: a complete public HTTPS address is expected.' },
      'kb.cp.src.err.https_required': { fr: 'HTTPS est obligatoire (pas http://).', en: 'HTTPS is required (not http://).' },
      'kb.cp.src.err.credentials_in_url': { fr: 'Pas d’identifiant dans l’adresse : cette connexion n’en prend pas.', en: 'No credentials in the address: this connection takes none.' },
      'kb.cp.src.err.port_not_allowed': { fr: 'Port non autorisé : 443 pour HTTPS, 8883 pour MQTT.', en: 'Port not allowed: 443 for HTTPS, 8883 for MQTT.' },
      'kb.cp.src.err.search_not_allowed': { fr: 'Retire tout ce qui suit « ? » dans l’adresse : aucun paramètre ni jeton dans l’URL.', en: 'Remove everything after “?” in the address: no parameter or token in the URL.' },
      'kb.cp.src.err.public_host_required': { fr: 'L’adresse doit être publique : ni localhost, ni adresse privée.', en: 'The address must be public: no localhost or private address.' },
      'kb.cp.src.err.tls_required': { fr: 'MQTT exige TLS : utilise mqtts:// (pas mqtt://).', en: 'MQTT requires TLS: use mqtts:// (not mqtt://).' },
      'kb.cp.src.err.bad_broker': { fr: 'Adresse de courtier invalide : mqtts://nom du courtier[:8883] attendu.', en: 'Invalid broker address: mqtts://broker-name[:8883] expected.' },
      'kb.cp.src.err.bad_topic': { fr: 'Sujet invalide : un sujet exact (sans + ni #), 256 caractères au plus.', en: 'Invalid topic: one exact topic (no + or #), 256 characters at most.' },
      'kb.cp.src.err.bad_id': { fr: 'Connexion inconnue.', en: 'Unknown connection.' },
      'kb.cp.src.err.not_found': { fr: 'Cette connexion n’existe plus.', en: 'This connection no longer exists.' },
      'kb.cp.src.err.store_corrupt': { fr: 'Le fichier des connexions est illisible : rien n’a été modifié. Vérifie source-connections.json dans le dossier kybernos.', en: 'The connections file cannot be read: nothing was changed. Check source-connections.json in the kybernos folder.' },
      'kb.cp.src.err.store_write_failed': { fr: 'L’enregistrement a échoué sur cet ordinateur.', en: 'Saving failed on this computer.' },
      'kb.cp.src.err.unknown_action': { fr: 'Action inconnue.', en: 'Unknown action.' },
      'kb.cp.src.err.other': { fr: 'Échec ({code}).', en: 'Failed ({code}).' },
      'kb.cp.api.title': { fr: 'Ajouter une API depuis une spec OpenAPI', en: 'Add an API from an OpenAPI spec' },
      'kb.cp.api.step1': { fr: 'Étape 1 sur 2 · Kybernos lit la spec et transforme chaque opération en outil que tes agents peuvent appeler.', en: 'Step 1 of 2 · Kybernos reads the spec and turns each operation into a tool your agents can call.' },
      'kb.cp.api.step2': { fr: 'Étape 2 sur 2 · Choisis ce que tes agents peuvent faire. Les opérations en lecture sont cochées ; ce qui modifie des données reste décoché tant que tu ne l’actives pas.', en: 'Step 2 of 2 · Choose what your agents may do. Read-only operations are on; anything that changes data stays off until you turn it on.' },
      'kb.cp.api.url': { fr: 'Adresse de la spec (JSON)', en: 'Spec address (JSON)' },
      'kb.cp.api.auth': { fr: 'Authentification', en: 'Authentication' },
      'kb.cp.api.auth.none': { fr: 'Aucune', en: 'None' },
      'kb.cp.api.auth.bearer': { fr: 'Jeton Bearer', en: 'Bearer token' },
      'kb.cp.api.auth.header': { fr: 'En-tête personnalisé', en: 'Custom header' },
      'kb.cp.api.auth.query': { fr: 'Paramètre d’adresse', en: 'Query parameter' },
      'kb.cp.api.auth.basic': { fr: 'Basic (utilisateur:mot de passe)', en: 'Basic (user:password)' },
      'kb.cp.api.authname': { fr: 'Nom de l’en-tête ou du paramètre', en: 'Header or parameter name' },
      'kb.cp.api.key': { fr: 'Clé', en: 'Key' },
      'kb.cp.api.keynote': { fr: 'La clé est gardée sur cet ordinateur et envoyée uniquement à l’adresse de l’API, jamais là où la spec est hébergée. Elle ne s’affiche plus ensuite.', en: 'The key is kept on this computer and sent only to the API’s own address, never to wherever the spec is hosted. It is not shown again.' },
      'kb.cp.api.read': { fr: 'Lire la spec', en: 'Read the spec' },
      'kb.cp.api.reading': { fr: 'Lecture…', en: 'Reading…' },
      'kb.cp.api.name': { fr: 'Nom du connecteur', en: 'Name of the connector' },
      'kb.cp.api.base': { fr: 'Adresse de l’API', en: 'API address' },
      'kb.cp.api.ops': { fr: '{n} opérations', en: '{n} operations' },
      'kb.cp.api.ops.1': { fr: '1 opération', en: '1 operation' },
      'kb.cp.api.reads': { fr: 'Lectures', en: 'Reads' },
      'kb.cp.api.none': { fr: 'Aucune', en: 'None' },
      'kb.cp.api.writenote': { fr: 'Une opération qui modifie des données demande quand même ton accord à chaque usage, comme tout outil.', en: 'A write operation still asks for your approval at each use, like any tool.' },
      'kb.cp.api.back': { fr: 'Retour', en: 'Back' },
      'kb.cp.api.add': { fr: 'Ajouter · {n} outils', en: 'Add · {n} tools' },
      'kb.cp.api.add.1': { fr: 'Ajouter · 1 outil', en: 'Add · 1 tool' },
      'kb.cp.api.adding': { fr: 'Ajout…', en: 'Adding…' },
      'kb.cp.api.added': { fr: 'API ajoutée : {n} outils disponibles pour tes agents.', en: 'API added: {n} tools available to your agents.' },
      'kb.cp.api.added.1': { fr: 'API ajoutée : 1 outil disponible pour tes agents.', en: 'API added: 1 tool available to your agents.' },
      'kb.cp.api.tag': { fr: 'API', en: 'API' },
      'kb.cp.api.tools': { fr: 'Actif · {n} outils', en: 'Active · {n} tools' },
      'kb.cp.api.tools.1': { fr: 'Actif · 1 outil', en: 'Active · 1 tool' },
      'kb.cp.api.test': { fr: 'Tester', en: 'Test' },
      'kb.cp.api.reached': { fr: 'Joignable · HTTP {status}', en: 'Reachable · HTTP {status}' },
      'kb.cp.api.unreached': { fr: 'Pas de réponse utile : {why}', en: 'No useful answer: {why}' },
      'kb.cp.api.notest': { fr: 'Aucune opération en lecture à tester.', en: 'No read operation to test.' },
      'kb.cp.api.remove': { fr: 'Retirer', en: 'Remove' },
      'kb.cp.api.removeconfirm': { fr: 'Retirer « {name} » ? Ses outils disparaissent pour tes agents.', en: 'Remove “{name}”? Its tools disappear for your agents.' },
      'kb.cp.api.err.bad_address': { fr: 'Adresse refusée : https uniquement (http seulement pour cet ordinateur).', en: 'Address refused: https only (http only for this computer).' },
      'kb.cp.api.err.bad_auth': { fr: 'Authentification invalide : vérifie le nom de l’en-tête ou du paramètre.', en: 'Invalid authentication: check the header or parameter name.' },
      'kb.cp.api.err.spec_unauthorized': { fr: 'La spec n’est pas lisible sans identifiants. Elle doit être publique : la clé n’est jamais envoyée là où elle est hébergée.', en: 'The spec is not readable without credentials. It must be public: the key is never sent to where it is hosted.' },
      'kb.cp.api.err.spec_http': { fr: 'L’adresse de la spec a répondu par une erreur.', en: 'The spec address answered with an error.' },
      'kb.cp.api.err.spec_too_large': { fr: 'La spec est trop grande (plus de 5 Mo).', en: 'The spec is too large (over 5 MB).' },
      'kb.cp.api.err.yaml_unsupported': { fr: 'Cette spec est en YAML : pour l’instant seul le JSON est lu. Cherche l’adresse « openapi.json » de l’API.', en: 'This spec is YAML: only JSON is read for now. Look for the API’s “openapi.json” address.' },
      'kb.cp.api.err.swagger2_unsupported': { fr: 'Swagger 2 n’est pas pris en charge : il faut OpenAPI 3.', en: 'Swagger 2 is not supported: OpenAPI 3 is needed.' },
      'kb.cp.api.err.not_openapi': { fr: 'Ce n’est pas une spec OpenAPI 3.', en: 'This is not an OpenAPI 3 spec.' },
      'kb.cp.api.err.not_json': { fr: 'Ce n’est pas du JSON.', en: 'This is not JSON.' },
      'kb.cp.api.err.no_operations': { fr: 'Aucune opération utilisable dans cette spec.', en: 'No usable operation in this spec.' },
      'kb.cp.api.err.no_base_url': { fr: 'La spec ne donne pas d’adresse d’API utilisable : renseigne-la.', en: 'The spec gives no usable API address: enter it.' },
      'kb.cp.api.err.bad_name': { fr: 'Nom invalide : lettres minuscules, chiffres et tirets (2 à 31 caractères).', en: 'Invalid name: lowercase letters, digits and hyphens (2 to 31 characters).' },
      'kb.cp.api.err.bad_operations': { fr: 'Choisis au moins une opération (100 au plus).', en: 'Choose at least one operation (100 at most).' },
      'kb.cp.api.err.timeout': { fr: 'Pas de réponse à temps.', en: 'No answer in time.' },
      'kb.cp.api.err.network': { fr: 'L’adresse est injoignable.', en: 'The address cannot be reached.' },
      'kb.cp.api.err.store_write_failed': { fr: 'L’enregistrement a échoué sur cet ordinateur.', en: 'Saving failed on this computer.' },
      'kb.cp.api.err.other': { fr: 'Échec ({code}).', en: 'Failed ({code}).' },
      'kb.cp.ai.title': { fr: 'Ajouter avec l’IA', en: 'Add with AI' },
      'kb.cp.ai.lead': { fr: 'Ouvre un nouveau chat avec la demande déjà écrite, et le skill qui sait brancher un serveur. Rien n’est écrit tant que tu n’as pas confirmé.', en: 'Opens a new chat with the request already written, and the skill that knows how to connect a server. Nothing is written until you confirm.' },
      'kb.cp.ai.label': { fr: 'Que veux-tu brancher ?', en: 'What do you want to connect?' },
      'kb.cp.ai.ph': { fr: 'Linear, Pennylane, ma base interne…', en: 'Linear, Pennylane, my internal tool…' },
      'kb.cp.ai.open': { fr: 'Ouvrir le chat', en: 'Open the chat' },
      'kb.cp.ai.prompt': { fr: 'Utilise le skill connecteur-personnalise : branche-moi sur « {what} ». Cherche le serveur MCP officiel. S’il n’y a qu’une API (spec OpenAPI), donne-moi l’adresse de la spec et le type de clé qu’il faut, pour que je l’ajoute avec « API depuis une spec OpenAPI ». Dis-moi ce qu’il faut (adresse, connexion, droits) et ce que ça permet, puis attends mon accord avant d’ajouter quoi que ce soit.', en: 'Use the connecteur-personnalise skill: connect me to “{what}”. Look for the official MCP server. If there is only an API (an OpenAPI spec), give me the spec address and the kind of key it needs, so I can add it with “API from an OpenAPI spec”. Tell me what it needs (address, sign-in, scopes) and what it can do, then wait for my OK before adding anything.' },
    }

    // The language is what Kybernos resolved: « kybernos » (the French of the product) or fr* is French, every other language
    // (translated or not) and anything unresolved reads English. Read at call time.
    const kbt = (key) => {
      const row = STR[key]
      if (row === null || row === undefined) return key
      let fr = false
      try {
        const l = String(window.__KB_LANG_RESOLVE__())
        fr = l === 'kybernos' || l.split(/[-_]/)[0] === 'fr'
      } catch (e) { fr = false }
      if (fr) return row.fr !== null && row.fr !== undefined ? row.fr : row.en
      return row.en !== null && row.en !== undefined ? row.en : row.fr
    }
    /** A sentence that names where a page opens: the key's « .phone » row on a phone. */
    const kbtOpen = (key) => kbt(kbCpPhone() ? key + '.phone' : key)
    /** A count sentence: the « .1 » row of the key when it exists and n is 1 (« 1 tool »), the plural row otherwise; {n} is filled. */
    const kbtN = (key, n) => kbt(n === 1 && STR[key + '.1'] !== undefined ? key + '.1' : key).replace('{n}', String(n))

    // Words people type for what a category calls something else. The search box promises "billing",
    // and no app has that word in its name, description or categories.
    const SEARCH_ALIASES = {
      billing: ['accounting', 'payment', 'tax'], invoice: ['accounting', 'payment', 'tax'], invoicing: ['accounting', 'payment', 'tax'],
      facturation: ['accounting', 'payment', 'tax'], facture: ['accounting', 'payment', 'tax'], factures: ['accounting', 'payment', 'tax'],
    }
    const kbCpSquash = (s) => String(s === null || s === undefined ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '')
    /**
     * Whether app `a` ({ s: slug, n: name, d: description, c: categories }) matches what was typed:
     * a text in the name, description or a category; the slug or the name without spaces and dashes
     * ("googlecalendar", "google-calendar"); or a word from SEARCH_ALIASES (a prefix of at least 3
     * letters) whose categories the app has. Under 2 characters everything matches. Pure.
     */
    const kbCpWordHit = (text, qn) => {
      const s = String(text === null || text === undefined ? '' : text).toLowerCase()
      let idx = s.indexOf(qn)
      while (idx >= 0) {
        if (idx === 0 || /[^a-z0-9]/.test(s[idx - 1])) return true
        idx = s.indexOf(qn, idx + 1)
      }
      return false
    }
    /** Relevance rank for app search: lower is better, 99 = no match. Avoids mid-word description hits like "sage" matching "usage" or "Messages". Pure. */
    const kbCpSearchRank = (a, query) => {
      const qn = String(query === null || query === undefined ? '' : query).trim().toLowerCase()
      if (qn.length < 2) return 0
      const name = String(a && a.n !== undefined && a.n !== null ? a.n : '').toLowerCase()
      const slug = String(a && a.s !== undefined && a.s !== null ? a.s : '').toLowerCase()
      const sq = kbCpSquash(qn)
      const sqName = kbCpSquash(name)
      const sqSlug = kbCpSquash(slug)
      if (name === qn || slug === qn || (sq.length >= 2 && (sqName === sq || sqSlug === sq))) return 0
      if (name.indexOf(qn) === 0 || slug.indexOf(qn) === 0 || (sq.length >= 2 && (sqName.indexOf(sq) === 0 || sqSlug.indexOf(sq) === 0))) return 1
      if (kbCpWordHit(name, qn) || kbCpWordHit(slug, qn)) return 2
      if (name.indexOf(qn) >= 0 || slug.indexOf(qn) >= 0 || (sq.length >= 2 && (sqName.indexOf(sq) >= 0 || sqSlug.indexOf(sq) >= 0))) return 3
      const cats = Array.isArray(a && a.c) ? a.c : []
      if (cats.some((c) => kbCpWordHit(c, qn))) return 4
      if (kbCpWordHit(a && a.d, qn)) return 5
      if (qn.length >= 3) {
        for (const word of Object.keys(SEARCH_ALIASES)) {
          if (word.indexOf(qn) === 0 && cats.some((c) => SEARCH_ALIASES[word].some((k) => String(c).toLowerCase().indexOf(k) >= 0))) return 6
        }
      }
      return 99
    }
    const kbCpMatch = (a, query) => kbCpSearchRank(a, query) < 99

    /**
     * The arguments list as the one text field of the form shows it: an argument with a space, a
     * quote or nothing in it is wrapped in double quotes (with \\ and \" escaped), so that the
     * host's splitArgs reads back exactly the same list. Without that a path with a space was cut in
     * two on the way back, and saving the form unchanged corrupted the connector.
     */
    const kbCpJoinArgs = (list) => list.map((a) => {
      const s = String(a)
      return s.length > 0 && /[\s'"]/.test(s) === false ? s : '"' + s.replace(/[\\"]/g, '\\$&') + '"'
    }).join(' ')

    /** A failure code (host route or MCP client) as a sentence the user can act on. */
    const kbCpErrText = (code) => {
      const c = String(code === null || code === undefined ? '' : code)
      if (c === '401' || c === '403') return kbt('kb.cp.err.401')
      if (c === '429') return kbt('kb.cp.err.429')
      if (c === 'timeout') return kbt('kb.cp.err.timeout')
      if (c === 'offline') return kbt('kb.cp.err.offline')
      if (c === '502' || c === '503' || c === '504') return kbt('kb.cp.err.gateway').replace('{code}', c)
      return kbt('kb.cp.err.other').replace('{code}', c.length > 0 ? c : '?')
    }
    /**
     * What the key panel shows, from GET /key and GET /connections?toolkits=gmail (the second says whether
     * Composio accepts the key; null when it did not answer). Returns null when the host plugin does not
     * answer at all. `agents` is 'same' when the running agents hold the key, else 'later' (they read it when
     * DSH starts).
     */
    const kbCpKeyState = (key, conns) => {
      if (key === null || key === undefined || typeof key !== 'object' || key.ok !== true) return null
      if (key.configured !== true) return { present: false, env: false, accepted: null, agents: null }
      const err = conns !== null && conns !== undefined && typeof conns === 'object' && conns.ok === true ? (conns.error === null || conns.error === undefined ? null : String(conns.error)) : 'unknown'
      let accepted = 'yes'
      if (err === '401' || err === '403') accepted = 'no'
      else if (err !== null) accepted = 'unchecked'
      return { present: true, env: key.source === 'env', accepted: accepted, agents: key.agents === 'same' ? 'same' : 'later' }
    }

    // ── MCP servers: pure helpers (the page and the tests share them) ──────────
    /** The contract version of the host half this page speaks (index.js API_VERSION). A host that says another one, or none, is older than this page. */
    const KB_CP_API = 2
    const kbCpHostIsOld = (json) => json === null || json === undefined || typeof json !== 'object' || json.api !== KB_CP_API
    /** What a server runs or talks to, as one line. */
    const kbCpTargetOf = (c) => (c.transport === 'streamable-http' ? String(c.url || '') : [String(c.command || '')].concat(Array.isArray(c.args) === true ? c.args : []).join(' '))

    /** What a failed connector test says, as a sentence the person can act on. `r` is the host's result ({ code, message, hint }). */
    const kbCpTestErr = (r) => {
      const code = String(r !== null && r !== undefined && r.code !== undefined && r.code !== null ? r.code : '')
      if (r !== null && r !== undefined && r.hint === 'oauth') return kbt('kb.cp.terr.oauth')
      if (r !== null && r !== undefined && r.hint === 'sse') return kbt('kb.cp.terr.sse')
      const known = ['401', '403', '404', '429', 'timeout', 'offline', 'bad-response', 'rpc-error', 'spawn', 'exited']
      if (known.indexOf(code) < 0) return kbt('kb.cp.terr.other').replace('{code}', code.length > 0 ? code : '?')
      let m = String(r.message || '')
      if (code === 'spawn') { const row = STR['kb.cp.spawn.' + m]; if (row !== undefined) m = kbt('kb.cp.spawn.' + m) }
      const text = kbt('kb.cp.terr.' + code).replace('{m}', m)
      return code === 'rpc-error' && m.length > 0 ? text + ' ' + m : text
    }

    /**
     * The chip of a server's row from what DSH says of it (the host's `live`): { kind, key, n, hint }.
     * `recent` is true for a few seconds after the server was saved, while DSH is still reloading its
     * configuration; a server that is still not loaded after that gets the "restart DSH" hint.
     */
    const kbCpStatusOf = (c, recent) => {
      if (c.disabled === true || (c.live !== null && c.live !== undefined && c.live.loaded === true && c.live.enabled === false)) return { kind: 'plain', key: 'kb.cp.st.off' }
      const live = c.live
      if (live === null || live === undefined) return { kind: 'plain', key: 'kb.cp.st.nolive' }
      if (live.loaded !== true) return recent === true ? { kind: 'warn', key: 'kb.cp.st.loading' } : { kind: 'warn', key: 'kb.cp.st.stale', hint: 'kb.cp.st.hint.stale' }
      if (live.phase === 'failed') return { kind: 'bad', key: 'kb.cp.st.failed' }
      if (live.phase === 'loading' || live.phase === 'pending') return { kind: 'warn', key: 'kb.cp.st.loading' }
      if (live.phase === 'active') return live.tools > 0 ? { kind: 'ok', key: 'kb.cp.st.active', n: live.tools } : { kind: 'warn', key: 'kb.cp.st.noTools', hint: 'kb.cp.st.hint.noTools' }
      return { kind: 'plain', key: 'kb.cp.st.nolive' }
    }

    // ── pasting the JSON a server's documentation gives ───────────────────────
    const SERVER_NAME_RE = /^[a-z][a-z0-9-]{1,30}$/
    const SECRET_NAME_RE = /^[A-Z_][A-Z0-9_]{0,63}$/
    const SECRETISH = /KEY|TOKEN|SECRET|PASSWORD|AUTH/i
    /** A name the host accepts, made from any text: lower case, dashes for the rest, a letter first, 31 characters at most. */
    const kbCpSafeName = (raw) => {
      let n = String(raw === null || raw === undefined ? '' : raw).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '')
      if (/^[a-z]/.test(n) === false) n = 'srv-' + n
      n = n.slice(0, 31).replace(/-+$/, '')
      return n.length >= 2 ? n : 'server'
    }
    /** True for an absolute http(s) address (the host's rule, checked in the preview too). Pure. */
    const kbCpHttpUrl = (u) => {
      try { const x = new URL(String(u)); return (x.protocol === 'http:' || x.protocol === 'https:') && x.hostname !== '' } catch (e) { return false }
    }
    /**
     * The servers of a pasted "mcpServers" block, as { source, name, type, url, command, args, cwd, headers, env, sse }.
     * Returns { error: 'json', why }, { error: 'nomap' } when there is no block to read, or { error: 'nocmd' } when there are blocks but
     * none has a command or an address. Pure: nothing is resolved or written.
     */
    const kbCpImportParse = (text) => {
      let j = null
      try { j = JSON.parse(String(text)) } catch (e) { return { error: 'json', why: String((e && e.message) || e).slice(0, 90) } }
      const map = j !== null && typeof j === 'object' && Array.isArray(j) === false ? (j.mcpServers || j.servers || (j.command !== undefined || j.url !== undefined ? null : j)) : null
      if (map === null || typeof map !== 'object' || Array.isArray(map)) return { error: 'nomap' }
      const rows = (o) => (o !== null && typeof o === 'object' && Array.isArray(o) === false ? Object.keys(o).map((k) => ({ name: k, value: String(o[k]) })) : [])
      const servers = []
      let blocks = 0
      for (const source of Object.keys(map)) {
        const sv = map[source]
        if (sv === null || typeof sv !== 'object') continue
        blocks += 1
        const type = typeof sv.url === 'string' ? 'streamable-http' : (typeof sv.command === 'string' ? 'stdio' : null)
        if (type === null) continue
        servers.push({
          source: source, name: kbCpSafeName(source), type: type,
          url: typeof sv.url === 'string' ? sv.url : '', command: typeof sv.command === 'string' ? sv.command : '',
          args: Array.isArray(sv.args) ? sv.args.map((a) => String(a)) : [], cwd: typeof sv.cwd === 'string' ? sv.cwd : '',
          headers: rows(sv.headers), env: rows(sv.env),
          sse: String(sv.type || sv.transport || '').toLowerCase() === 'sse' || (type === 'streamable-http' && /\/sse\/?$/i.test(sv.url)),
        })
      }
      return servers.length === 0 ? { error: blocks > 0 ? 'nocmd' : 'nomap' } : { servers: servers }
    }
    /**
     * The body to send the host for one parsed server: every secret-looking value (an API key in a header, a
     * token in an env variable) becomes a `$NAME` reference and a secret to write to the .env, so no secret ends
     * up in the config. `command` is the one to use (the host's choice when the pasted one was a bare name).
     * Returns { body, notes } where notes lists what was moved ({ what, name }) for the page to say.
     */
    const kbCpImportBody = (sv, command) => {
      const secrets = []
      const notes = []
      const used = {}
      const move = (what, name, raw, prefix) => {
        let n = String(name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
        if (SECRET_NAME_RE.test(n) === false) return raw
        while (used[n] === true && secrets.some((x) => x.name === n && x.value !== raw)) n += '_2'
        used[n] = true
        if (secrets.some((x) => x.name === n) === false) secrets.push({ name: n, value: raw })
        notes.push({ what: what, name: n })
        return prefix + '$' + n
      }
      const refOnly = (v) => /^(Bearer\s+|Basic\s+)?\$[A-Z_][A-Z0-9_]*$/.test(v.trim())
      const headers = sv.headers.map((h) => {
        if (refOnly(h.value) || SECRETISH.test(h.name) === false) return { name: h.name, value: h.value }
        const m = /^(Bearer\s+|Basic\s+|Token\s+)?(.*)$/i.exec(h.value)
        const prefix = m[1] || ''
        const secretName = /^authorization$/i.test(h.name) ? sv.name + '_API_KEY' : h.name
        return { name: h.name, value: move(h.name, secretName, m[2], prefix) }
      })
      const env = sv.env.map((e) => {
        if (refOnly(e.value) || SECRETISH.test(e.name) === false || SECRET_NAME_RE.test(e.name) === false) return { name: e.name, value: e.value }
        return { name: e.name, value: move(e.name, e.name, e.value, '') }
      })
      const body = { nom: sv.name, transport: sv.type, secrets: secrets }
      if (sv.type === 'streamable-http') Object.assign(body, { url: sv.url, headers: headers })
      else Object.assign(body, { command: command === undefined ? sv.command : command, args: sv.args, cwd: sv.cwd, env: env })
      return { body: body, notes: notes }
    }

    // ── Lucide icons (inline SVG) ─────────────────────────────────────────────
    const LUCIDE = {
      key: ['M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-3.9-3.9L2 18Z', 'M16.5 7.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0z'],
      refresh: ['M21 12a9 9 0 1 1-2.6-6.3', 'M21 3v6h-6'],
      plus: ['M12 5v14', 'M5 12h14'],
      link: ['M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7', 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'],
      ext: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
      trash: ['M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'],
      x: ['M18 6 6 18', 'M6 6l12 12'],
      pencil: ['M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z'],
      info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 16v-5', 'M12 8h.01'],
      chev: ['m6 9 6 6 6-6'],
      check: ['M20 6 9 17l-5-5'],
      eye: ['M2.1 12.3a1 1 0 0 1 0-.7 10.8 10.8 0 0 1 19.8 0 1 1 0 0 1 0 .7 10.8 10.8 0 0 1-19.8 0', 'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
      // the add menu's rows (Lucide: text-cursor-input, braces, globe, sparkles)
      form: ['M5 4h1a3 3 0 0 1 3 3 3 3 0 0 1 3-3h1', 'M13 20h-1a3 3 0 0 1-3-3 3 3 0 0 1-3 3H5', 'M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1', 'M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7', 'M9 7v10'],
      braces: ['M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1', 'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'],
      globe: ['M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0', 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 'M2 12h20'],
      sparkles: ['M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z', 'M20 3v4', 'M22 5h-4', 'M4 17v2', 'M5 18H3'],
      // the source connections' rows (Lucide: radio, audio-lines, webhook)
      radio: ['M4.9 19.1C1 15.2 1 8.8 4.9 4.9', 'M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5', 'M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5', 'M19.1 4.9C23 8.8 23 15.1 19.1 19', 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
      audio: ['M2 10v3', 'M6 6v11', 'M10 3v18', 'M14 8v7', 'M18 5v13', 'M22 10v3'],
      webhook: ['M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2', 'm6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06', 'm12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8'],
    }
    // ── Kybernos connections: the second mode of "Yours" (ADR 0008 of the Kybernos server) ──────────────────────
    // The person's apps, linked once to their Kybernos account through the server's own Composio project: every agent
    // uses them, with no key on this machine. The cloud half of this machine (kybernos-cloud) holds the account's token
    // and makes every call, the page only asks it (kbCpCloud) and shows the answer. A server that does not offer the
    // feature, or a cloud half that is older than this page, answers nothing usable: the mode stays hidden.
    const CLOUD = '/kybernos-cloud'
    const KB_CP_MODE = 'kbcp.mode'
    /** How often a pending connection is asked about, and how long: past this the row says so and offers to start again. */
    const KC_POLL_MS = 5000
    const KC_POLL_MAX_MS = 10 * 60 * 1000
    /** Apps shown in the add window before « show more ». */
    const KC_PAGE = 48
    /** One call to the cloud half: { status, json } (json is null when the body is not JSON). Never throws. */
    const kbCpCloud = async (path, method, body) => {
      try {
        const init = { method: method || 'GET', credentials: 'same-origin' }
        if (body !== undefined) { init.headers = { 'content-type': 'application/json' }; init.body = JSON.stringify(body) }
        const res = await fetch(CLOUD + path, init)
        let json = null
        try { json = await res.json() } catch (e) { json = null }
        return { status: res.status, json: json }
      } catch (e) { return { status: 0, json: null } }
    }
    /** The person's own choice of mode, or null when they have not made one (the page then takes the default, kbCpModeEffective). */
    const kbCpModeGet = () => { try { const v = localStorage.getItem(KB_CP_MODE); return v === 'kybernos' || v === 'personal' ? v : null } catch (e) { return null } }
    /** The mode in force. Kybernos connections only where this server offers them. The person's choice wins; with none, Kybernos
     *  connections are the default (nothing to paste, no key to keep), except for someone who already saved a Composio key of their
     *  own (`keyConfigured` true) or whose key is not known yet (null): they stay as they were. Pure. */
    const kbCpModeEffective = (stored, offered, keyConfigured) => {
      if (offered !== true) return 'personal'
      if (stored === 'kybernos' || stored === 'personal') return stored
      return keyConfigured === false ? 'kybernos' : 'personal'
    }
    /** What Settings › Connectors shows as selected: what was chosen, else the default of kbCpModeEffective. Pure. */
    const kbCpProviderEffective = (chosen, offered, keyConfigured) => (chosen === 'composio' || chosen === 'kybernos' ? chosen : kbCpModeEffective(null, offered, keyConfigured) === 'kybernos' ? 'kybernos' : 'composio')
    const kbCpModeSet = (m) => { try { localStorage.setItem(KB_CP_MODE, m === 'kybernos' ? 'kybernos' : 'personal') } catch (e) { /* a convenience only */ } }
    // ── The last list of « Yours », kept in this browser ─────────────────────────────────────────────────────────
    // The page used to open on an empty list and fill it two seconds later (the host and the cloud half had to answer first). It now opens on what it saw
    // last time, draws that at once and refreshes behind it; only a first visit (nothing kept) shows skeleton cards. What is kept is a convenience, never
    // an authority: it is cleaned on the way in and every answer of the host or the cloud half replaces it.
    const KB_CP_YOURS = 'kbcp.yours.v1'
    /** A kept snapshot as the page may use it, or null. Anything unexpected is dropped, never drawn. Pure. */
    const kbCpYoursClean = (raw) => {
      if (raw === null || raw === undefined || typeof raw !== 'object' || raw.v !== 1) return null
      const conns = {}
      const src = raw.conns !== null && typeof raw.conns === 'object' ? raw.conns : {}
      for (const slug of Object.keys(src)) {
        const c = src[slug]
        if (c === null || typeof c !== 'object' || Array.isArray(c.accounts) !== true) continue
        conns[slug] = { status: String(c.status || ''), accounts: c.accounts.filter((a) => a !== null && typeof a === 'object').map((a) => ({ id: String(a.id || ''), label: String(a.label || ''), status: String(a.status || '') })) }
      }
      let kc = null
      const k = raw.kc
      if (k !== null && k !== undefined && typeof k === 'object') {
        if (k.offered === false) kc = { offered: false }
        else if (k.offered === true && Array.isArray(k.connections) === true) {
          const list = k.connections.filter((c) => c !== null && typeof c === 'object' && typeof c.id === 'string')
          kc = { offered: true, connected: k.connected !== false, connections: list, limit: Number.isFinite(k.limit) ? k.limit : null, entitled: typeof k.entitled === 'boolean' ? k.entitled : null, web: typeof k.web === 'string' && k.web.length > 0 ? k.web : null, count: Number.isFinite(k.count) ? Math.max(k.count, list.length) : list.length, stale: false, error: null, details: {} }
        }
      }
      const rows = (Array.isArray(raw.rows) ? raw.rows : []).filter((r) => r !== null && typeof r === 'object' && typeof r.s === 'string' && r.s.length > 0)
        .map((r) => ({ s: r.s, n: String(r.n || r.s), c: Array.isArray(r.c) ? r.c.filter((x) => typeof x === 'string') : [], d: typeof r.d === 'string' ? r.d : '' }))
      return { conns: conns, hostCfg: typeof raw.hostCfg === 'boolean' ? raw.hostCfg : null, kc: kc, rows: rows }
    }
    /** What to keep: the connections, whether the host holds a key, the Kybernos view, and the catalogue rows of the connected apps (their names). Pure. */
    const kbCpYoursSnap = (apps, conns, hostCfg, kc) => {
      const want = new Set(Object.keys(conns).filter((s) => ((conns[s] || {}).accounts || []).length > 0))
      if (kc !== null && kc.offered === true) for (const c of kc.connections) if (typeof c.toolkit === 'string') want.add(c.toolkit)
      const rows = []
      for (const a of apps) if (a !== null && typeof a === 'object' && want.has(a.s) === true) rows.push({ s: a.s, n: a.n, c: Array.isArray(a.c) ? a.c : [], d: typeof a.d === 'string' ? a.d : '' })
      return { v: 1, conns: conns, hostCfg: hostCfg, kc: kc, rows: rows }
    }
    /** The catalogue rows with the kept ones added behind them (the kept ones only fill what the catalogue does not hold yet). Pure. */
    const kbCpYoursApps = (list, kept) => {
      if (kept === null || kept === undefined || kept.rows.length === 0) return list
      const have = new Set(list.map((a) => a.s))
      const extra = kept.rows.filter((r) => have.has(r.s) !== true)
      return extra.length === 0 ? list : list.concat(extra)
    }
    const kbCpYoursRead = () => { try { return kbCpYoursClean(JSON.parse(localStorage.getItem(KB_CP_YOURS) || 'null')) } catch (e) { return null } }
    const kbCpYoursWrite = (snap) => { try { localStorage.setItem(KB_CP_YOURS, JSON.stringify(snap)) } catch (e) { /* a convenience only */ } }
    /** Whether « Yours » holds anything: an app with an account on the person's own key, or a connection of the Kybernos account. Pure. */
    const kbCpYoursHas = (conns, kc) => {
      const own = Object.keys(conns || {}).some((s) => ((conns[s] || {}).accounts || []).length > 0)
      const cloud = kc !== null && kc !== undefined && kc.offered === true && Number.isFinite(kc.count) && kc.count > 0
      return own === true || cloud === true
    }
    /** The sub-tab the page opens on: always Discover by default so users can browse and search apps directly. Pure. */
    const kbCpFirstTab = () => 'discover'
    /**
     * What GET /kybernos-cloud/connections says, as the page uses it. null when the cloud half does not answer in that shape
     * (an older host, or no cloud plugin): the mode is hidden. `connected` false means « sign in first ».
     */
    const kbCpCloudView = (r) => {
      const j = r !== null && r !== undefined ? r.json : null
      if (r === null || r === undefined || r.status !== 200 || j === null || typeof j !== 'object' || typeof j.ok !== 'boolean' || typeof j.offered !== 'boolean') return null
      if (j.offered === false) return j.connected === true ? { offered: false, connected: true } : { offered: false }
      const view = { offered: true, connected: j.connected !== false, connections: [], limit: null, entitled: null, web: typeof j.web === 'string' && j.web.length > 0 ? j.web : null, count: 0, stale: false, error: null, details: {} }
      if (j.ok === true) {
        view.connections = Array.isArray(j.connections) ? j.connections.filter((c) => c !== null && typeof c === 'object' && typeof c.id === 'string') : []
        view.limit = Number.isFinite(j.limit) ? j.limit : null
        // false: the plan is why the limit is 0 (an older server says nothing: null, and a limit is only a limit).
        view.entitled = typeof j.entitled === 'boolean' ? j.entitled : null
        // V1-13 (video review): the answer said « 0 of 3 connections » while carrying FOUR connections in the same message.
        // The page draws that list, so the number must describe it: when the server's count disagrees with the list it just
        // sent, the list wins (a count we cannot reconcile is not shown as if it were the list's size). A count LARGER than
        // the list (a server that pages) is kept as is. The limit stays the server's business.
        const compteServeur = Number.isFinite(j.count) ? j.count : view.connections.length
        view.count = Math.max(compteServeur, view.connections.length)
        view.stale = j.stale === true
        return view
      }
      if (j.connected === false) return view
      view.error = typeof j.error === 'string' && j.error.length > 0 ? j.error : 'other'
      view.details = { limit: j.limit, count: j.count, existing: j.existing, checkFirst: j.checkFirst === true, entitled: j.entitled }
      return view
    }
    /** The view to keep after a new answer: a failed call never empties a list we already had, nor hides a mode we already showed. */
    const kbCpCloudMerge = (prev, next) => {
      const had = prev !== null && prev !== undefined && prev.offered === true
      if (next === null) return had ? Object.assign({}, prev, { error: 'network', details: {} }) : { offered: false }
      if (next.offered !== true || next.error === null || had === false || next.connected === false) return next
      return Object.assign({}, next, { connections: prev.connections, limit: prev.limit, entitled: prev.entitled, web: prev.web, count: prev.count, stale: true })
    }
    // ── The apps the person's automations ask for ───────────────────────────────────────────────────────────────────────────
    // The Automations page and the menu publish what the suggestions and the switched-on automations need (`window.__KB_MENU_STATE__`, key `tasks`,
    // `needs: { slug: [names] }`, and `needsKind: { slug: 'run' | 'set' }`). This watcher, which lives outside the page, reads which of those apps are connected
    // (the person's own key and the Kybernos connections both count) and publishes the rest as `connectors: { need, slugs, by, refused }`: a pulse and a number
    // on the menu row, and the apps the page puts first. A refusal is real (list item 03): « Not now » hides the app for 7 days, « Don't suggest again » for good,
    // and neither the card nor the pulse comes back meanwhile. It is kept on this device first (an account-side copy is a later step).
    const KB_CP_NEED_OFF = 'kybernos.composio.needDismissed'
    const KB_CP_NEED_LATER_MS = 7 * 24 * 3600 * 1000
    const kbCpMenuStore = () => { try { const st = window.__KB_MENU_STATE__; return st !== undefined && st !== null && typeof st.get === 'function' ? st : null } catch (e) { return null } }
    const kbCpNeeds = () => { const st = kbCpMenuStore(); const v = st === null ? null : st.get('tasks'); return v !== null && v !== undefined && v.needs !== null && typeof v.needs === 'object' ? v.needs : {} }
    const kbCpNeedKinds = () => { const st = kbCpMenuStore(); const v = st === null ? null : st.get('tasks'); return v !== null && v !== undefined && v.needsKind !== null && typeof v.needsKind === 'object' ? v.needsKind : {} }
    /** What was refused, as { slug: until } (until: a time in ms, or 'never'), expired ones dropped. The old format, a list of slugs (« Not now » then, which only quieted the pulse), becomes 7 days from now. Pure. */
    const kbCpNeedOffMap = (raw, now) => {
      const out = {}
      if (Array.isArray(raw)) { for (const sl of raw) if (typeof sl === 'string' && sl !== '') out[sl] = now + KB_CP_NEED_LATER_MS; return out }
      if (raw !== null && typeof raw === 'object') for (const sl of Object.keys(raw)) { const u = raw[sl]; if (u === 'never' || (Number.isFinite(u) === true && u > now)) out[sl] = u }
      return out
    }
    const kbCpNeedOffWrite = (map) => { try { localStorage.setItem(KB_CP_NEED_OFF, JSON.stringify(map)) } catch (e) { /* a convenience only */ } }
    const kbCpNeedOff = () => {
      let raw = null
      try { raw = JSON.parse(localStorage.getItem(KB_CP_NEED_OFF) || 'null') } catch (e) { raw = null }
      const map = kbCpNeedOffMap(raw, Date.now())
      if (Array.isArray(raw) === true) kbCpNeedOffWrite(map)
      return map
    }
    let kbCpActiveSet = null
    /** What the watcher publishes, from what is wanted, what is known connected and what the person refused (a list of slugs). Pure. */
    const kbCpNeedView = (needs, active, off) => {
      const wanted = Object.keys(needs !== null && typeof needs === 'object' ? needs : {})
      const pending = wanted.filter((sl) => active === null || active.has(sl) !== true)
      const refused = pending.filter((sl) => (off || []).indexOf(sl) >= 0)
      const slugs = pending.filter((sl) => refused.indexOf(sl) < 0)
      return { need: slugs.length, slugs: slugs, by: needs, refused: refused }
    }
    /** The names that ask for an app, shortened to two and a count, so the line fits a phone card. Pure. */
    const kbCpNeedWho = (names, t) => {
      const list = (Array.isArray(names) ? names : []).filter((x) => typeof x === 'string' && x !== '')
      return list.length <= 2 ? list.join(', ') : t('kb.cp.needMore').replace('{who}', list.slice(0, 2).join(', ')).replace('{n}', String(list.length - 2))
    }
    /** What a refusal costs, as the key of the sentence: automations that are on stay stopped, suggestions cannot be set up. Pure. */
    const kbCpNeedLossKey = (kind, count) => 'kb.cp.needLoss.' + (kind === 'run' ? 'run' : 'set') + (count > 1 ? '.n' : '.1')
    const kbCpNeedPublish = () => { const st = kbCpMenuStore(); if (st !== null) st.set('connectors', kbCpNeedView(kbCpNeeds(), kbCpActiveSet, Object.keys(kbCpNeedOff()))) }
    /** The refusal of an app: how = 'later' (7 days) or 'never'. Remembered on this device, then the card and the pulse go at once. */
    const kbCpNeedDismiss = (slug, how) => {
      const map = kbCpNeedOff()
      map[slug] = how === 'never' ? 'never' : Date.now() + KB_CP_NEED_LATER_MS
      kbCpNeedOffWrite(map)
      kbCpNeedPublish()
    }
    const kbCpNeedRead = async () => {
      const wanted = Object.keys(kbCpNeeds())
      if (wanted.length === 0) { kbCpActiveSet = new Set(); kbCpNeedPublish(); return }
      const act = new Set()
      const p = await kbCpHost('/connections?toolkits=' + encodeURIComponent(wanted.join(',')))
      if (p.status === 200 && p.json !== null && Array.isArray(p.json.connections)) for (const c of p.json.connections) { if (c !== null && typeof c === 'object' && String(c.status).toLowerCase() === 'active') act.add(String(c.toolkit).toLowerCase()) }
      const cv = kbCpCloudView(await kbCpCloud('/connections'))
      if (cv !== null && cv.offered === true && Array.isArray(cv.connections)) for (const c of cv.connections) { if (c !== null && typeof c === 'object' && String(c.status).toLowerCase() === 'active') act.add(String(c.toolkit).toLowerCase()) }
      kbCpActiveSet = act
      kbCpNeedPublish()
    }
    const kbCpNeedStart = () => {
      let lastKey = null
      let tries = 0
      const hook = () => {
        const st = kbCpMenuStore()
        if (st === null) { tries += 1; if (tries < 40) setTimeout(hook, 1500); return }
        const check = () => { const k = JSON.stringify(Object.keys(kbCpNeeds()).sort()); if (k !== lastKey) { lastKey = k; kbCpNeedRead().catch(() => { /* the next change or minute retries */ }) } }
        st.subscribe(check)
        check()
        setInterval(() => { kbCpNeedRead().catch(() => { /* retried */ }) }, 60000)
      }
      hook()
    }
    /** The chip of a connection: its colour family and its words. */
    const kbCpConnState = (status) => {
      if (status === 'active') return { kind: 'ok', key: 'kb.cp.kc.st.active' }
      if (status === 'pending') return { kind: 'warn', key: 'kb.cp.kc.st.pending' }
      if (status === 'failed') return { kind: 'bad', key: 'kb.cp.kc.st.failed' }
      if (status === 'expired') return { kind: 'warn', key: 'kb.cp.kc.st.expired' }
      if (status === 'disabled') return { kind: 'plain', key: 'kb.cp.kc.st.disabled' }
      return { kind: 'plain', key: 'kb.cp.kc.st.unknown' }
    }
    /** What the person can do with a connection, by status. `redo` deletes it and links again (a pending one is only cancelled). */
    const kbCpConnActions = (status) => {
      if (status === 'pending') return ['cancel']
      if (status === 'active') return ['remove']
      if (status === 'failed') return ['retry', 'remove']
      return ['reconnect', 'remove']
    }
    /** A word from the cloud half as a sentence. Never the server's own text: the cloud half only sends words. */
    const kbCpCloudErr = (word, details) => {
      const w = String(word === null || word === undefined ? '' : word)
      const d = details !== null && details !== undefined && typeof details === 'object' ? details : {}
      // An add that may have gone through is not « try again »: the sentence says to look at the list first.
      const key = w === 'upstream_unavailable' && d.checkFirst === true ? 'kb.cp.kc.err.upstream_check' : (w === 'connection_limit' && d.entitled === false ? 'kb.cp.kc.err.not_in_plan' : 'kb.cp.kc.err.' + w)
      const known = STR[key] !== undefined
      let s = known ? kbt(key) : kbt('kb.cp.kc.err.other').replace('{code}', w.length > 0 ? w : '?')
      const existing = d.existing !== null && d.existing !== undefined && typeof d.existing === 'object' ? d.existing : {}
      s = s.replace(/\{limit\}/g, Number.isFinite(d.limit) ? String(d.limit) : '?').replace(/\{count\}/g, Number.isFinite(d.count) ? String(d.count) : '?').replace(/\{app\}/g, typeof existing.toolkit === 'string' ? nameOf(existing.toolkit) : '')
      return s
    }
    /** The line under a failed connection, from the stable code the server gave. */
    const kbCpFailedText = (failure, app) => kbt('kb.cp.kc.failed.' + (failure === 'refused' || failure === 'upstream' ? failure : 'unknown')).replace('{app}', app)
    /**
     * The apps of the server's catalogue that match a search; at most `max`. The ones whose name starts with it come first and,
     * among equals, the apps that connect in one click (the server manages their sign-in: about 120 of 1,600) come before the
     * ones that need the person's own API key. Without a search that is the order of the first page.
     */
    const kbCpAppsMatch = (apps, query, max) => {
      const needle = kbCpSquash(query)
      const list = Array.isArray(apps) ? apps : []
      const hit = (a) => needle.length === 0 || kbCpSquash(String(a.name) + ' ' + String(a.slug) + ' ' + (Array.isArray(a.categories) ? a.categories.join(' ') : '')).indexOf(needle) >= 0
      const starts = (a) => needle.length > 0 && kbCpSquash(String(a.name)).indexOf(needle) === 0
      const rank = (a) => (starts(a) ? 0 : 2) + (a.needsApiKey === true ? 1 : 0)
      return list.filter(hit).map((a, i) => ({ a: a, i: i, r: rank(a) })).sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.a).slice(0, max)
    }
    /**
     * The server's catalogue as the rows of the Discover page ({ s, n, c, d, k }): a slug, a string name, string categories, the description
     * and `k` for an app that needs its own API key. An app the local catalogue knows keeps its curated description and its inline logo;
     * the server's categories win for every app, so the facets speak one vocabulary. Notes the names and the apps that have a logo on the
     * server (KB_CP_NAMES, KB_CP_REMOTE_LOGO).
     */
    const kbCpFullRows = (list) => {
      const rows = []
      for (const a of (Array.isArray(list) ? list : [])) {
        if (a === null || typeof a !== 'object' || typeof a.slug !== 'string' || a.slug.length === 0) continue
        const known = catOf(a.slug)
        const name = String(a.name || a.slug)
        if (known === null) KB_CP_NAMES[a.slug] = name
        if (a.logo === true && !(known !== null && known.l)) KB_CP_REMOTE_LOGO[a.slug] = true
        const cats = Array.isArray(a.categories) ? a.categories.filter((x) => typeof x === 'string' && x.length > 0) : []
        rows.push({ s: a.slug, n: name, c: cats.length > 0 ? cats : (known !== null && Array.isArray(known.c) ? known.c : []), d: known !== null && known.d ? known.d : (typeof a.description === 'string' ? a.description : ''), l: known !== null ? known.l : undefined, k: a.needsApiKey === true })
      }
      return rows
    }
    /** The categories of a list of rows, most used first: the facet bar shows the first few. */
    const kbCpTopCats = (rows) => {
      const n = {}
      const order = []
      for (const a of rows) for (const c of (a.c || [])) { if (n[c] === undefined) { n[c] = 0; order.push(c) } n[c]++ }
      return order.map((c, i) => ({ c: c, n: n[c], i: i })).sort((x, y) => y.n - x.n || x.i - y.i).map((x) => x.c)
    }

    const Icon = (name, size) => {
      const d = LUCIDE[name]
      if (d === null || d === undefined) return null
      return h('svg', { width: size === undefined ? 16 : size, height: size === undefined ? 16 : size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', style: { flex: 'none' } },
        d.map((p, i) => h('path', { d: p, key: i })))
    }

    // ── app logo: the real embedded SVG, initial tile as a fallback ───────────
    // Tile colours for an app with no logo. Only `cal` can reach it: it is not in the local catalog
    // but is in the full public list. (Ten more entries were here; every one of those apps has a
    // real logo in the catalog, so their tile was never drawn.)
    const APP_TILES = {
      cal: { bg: '#fff', color: '#1A73E8', border: true },
    }
    // The apps of the full list that have a logo on the Kybernos server. The cloud half of this machine serves it (same origin, kept a day,
    // sanitised there): the page never contacts a third party for an image. Filled by kbCpFullRows.
    const KB_CP_REMOTE_LOGO = {}
    const kbCpLogoUrl = (slug) => CLOUD + '/connections/logo?slug=' + encodeURIComponent(slug)
    const kbCpLetterTile = (slug, size) => {
      const t = APP_TILES[slug] || { bg: 'rgba(128,128,128,.18)', color: 'inherit' }
      return h('div', { style: { width: size, height: size, borderRadius: 10, background: t.bg, color: t.color, border: t.border === true ? '1px solid rgba(128,128,128,.3)' : 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: Math.round(size * 0.42), flex: 'none' } },
        String(nameOf(slug) || '?').charAt(0).toUpperCase())
    }
    /** A logo asked of the cloud half. An image that does not come (older host, offline, refused SVG) leaves the letter tile. */
    const KbCpRemoteLogo = (props) => {
      const [bad, setBad] = React.useState(false)
      if (bad === true) return kbCpLetterTile(props.slug, props.size)
      return h('div', {
        className: 'kb7-applogo',
        style: { width: props.size, height: props.size, borderRadius: 10, background: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', overflow: 'hidden', border: '1px solid rgba(128,128,128,.18)' },
      }, h('img', { src: kbCpLogoUrl(props.slug), alt: '', loading: 'lazy', decoding: 'async', draggable: false, onError: () => setBad(true) }))
    }
    const AppLogo = (slug, size) => {
      const svg = logoOf(slug)
      if (svg) {
        return h('div', {
          className: 'kb7-applogo',
          style: { width: size, height: size, borderRadius: 10, background: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', overflow: 'hidden', border: '1px solid rgba(128,128,128,.18)' },
          // Embedded SVG (width/height removed at generation, ids prefixed).
          // The .kb7-applogo svg rule sizes it at 74 % of the container.
          dangerouslySetInnerHTML: { __html: svg },
        })
      }
      if (KB_CP_REMOTE_LOGO[slug] === true) return h(KbCpRemoteLogo, { slug: slug, size: size, key: 'rl-' + slug })
      return kbCpLetterTile(slug, size)
    }

    // ── CSS (classes kb7-*) ──────────────────────────────────────────────────
    const CSS = `
.kbcp-config{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border:1px solid rgba(128,128,128,.25);border-radius:12px;max-width:680px}
.kbcp-config h3{margin:0;font-size:14px;font-weight:600;display:flex;align-items:center;gap:8px}
.kbcp-logo{width:20px;height:20px;border-radius:6px;background:linear-gradient(135deg,#ff7a1a,#f43f5e);color:#0f1115;font-weight:800;font-size:11px;display:inline-flex;align-items:center;justify-content:center}
.kbcp-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.kbcp-input{flex:1;min-width:200px;height:34px;border-radius:9px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;padding:0 11px;font-size:13px}
.kbcp-input::placeholder{color:var(--dsw-alias-label-tertiary)}
body:not([data-ds-dark-theme]) .kbcp-input::placeholder{color:var(--dsw-alias-label-secondary)}
.kbcp-btn{height:32px;padding:0 13px;border-radius:8px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;font-size:12.5px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.kbcp-btn:hover{background:rgba(128,128,128,.12)}
/* The primary button, the meter and the app picker take the theme's brand token with its label pair, like the page's other primary buttons (.kb8-primary): a preset recolours them (audit A1-01). */
.kbcp-btn.primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kbcp-btn.primary:hover{filter:brightness(.92)}
.kbcp-btn:disabled{opacity:.5;cursor:default}
/* (Kybernos filter POC) Pill in the header bar of the engine's Plugins page
   (dsh-client-ui-plugin-manager): hides the non-Kybernos groups/cards when it is
   active. Selectors by data-plugin-*: the panel's public contract,
   stable despite the hashed classes. */
.kbcp-kbfpill{height:28px;padding:0 11px;border-radius:999px;border:1px solid rgba(128,128,128,.35);background:transparent;color:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.kbcp-kbfpill:hover{background:rgba(128,128,128,.12)}
/* The selected pill follows the theme's brand token with its label pair as ink (A1-01), as the chips of the page do. */
.kbcp-kbfpill.on{background:var(--kybernos-accent,var(--dsw-alias-brand-primary));border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary));color:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground));font-weight:600}
.kbcp-kbfbadge{min-width:16px;height:16px;padding:0 4px;border-radius:99px;background:rgba(128,128,128,.25);font-size:10.5px;line-height:16px;text-align:center}
.kbcp-kbfpill.on .kbcp-kbfbadge{background:color-mix(in srgb,var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground)) 24%,transparent)}
[data-plugin-panel].kbcp-kbf-on [data-plugin-group="official"]{display:none !important}
[data-plugin-panel].kbcp-kbf-on [data-plugin-group="bundles"] li[data-plugin-package]:not([data-plugin-package^="@local/kybernos"]){display:none !important}
.kbcp-state{display:inline-flex;align-items:center;gap:6px;font-size:12px}
.kbcp-dot{width:8px;height:8px;border-radius:99px;background:rgba(128,128,128,.5)}
.kbcp-dot.on{background:#22c55e}
.kbcp-dot.warn{background:#f59e0b}
.kbcp-dot.bad{background:#ef4444}
.kbcp-help{font-size:12px;opacity:.95}
.kbcp-help summary{cursor:pointer;font-size:12.5px;width:fit-content}
.kbcp-help ol{margin:8px 0 0;padding-inline-start:20px;display:flex;flex-direction:column;gap:4px}
.kbcp-help a{color:var(--dsw-alias-label-secondary);text-decoration:underline}
.kbcp-note{font-size:11.5px;opacity:.65;line-height:1.5}
.kbcp-code{font-family:ui-monospace,Menlo,monospace;font-size:11px;opacity:.75}
.kb7-root{display:flex;flex-direction:column;gap:14px;padding:6px 0 40px;position:relative}
/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */
body:not([data-ds-dark-theme]) .kb7-root{--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}
.kb7-head{display:flex;flex-direction:column;gap:4px}
.kb7-h1{margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em}
.kb7-sub{margin:6px 0 0;font-size:13px;opacity:.68;max-width:640px;line-height:1.55}
.kb7-search{height:46px;border-radius:12px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;padding:0 16px;font-size:13.5px;max-width:100%;width:100%;box-sizing:border-box}
.kb7-search:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.kb7-chips{display:flex;gap:8px;flex-wrap:wrap;align-items:center;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}
.kb7-chips::-webkit-scrollbar{display:none}
.kb7-chip{height:32px;padding:0 14px;border-radius:99px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;font-size:12.5px;cursor:pointer;flex:none;white-space:nowrap}
.kb7-chip:hover{background:rgba(128,128,128,.1)}
/* The brand colour is near white in the dark theme: the text on it is the theme's own "foreground"
   token (a fixed #fff was invisible on it). */
.kb7-chip.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kb7-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px;max-width:1180px}
.kb7-list{display:flex;flex-direction:column;gap:8px;max-width:1180px}
.kb7-discact{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-inline-start:auto}
.kb7-row{display:flex;align-items:center;gap:12px;width:100%;padding:10px 14px;border:1px solid rgba(128,128,128,.25);border-radius:12px;background:transparent;cursor:pointer;color:inherit;font:inherit;text-align:left}
.kb7-row:hover{border-color:rgba(128,128,128,.45)}
.kb7-rowid{flex:0 0 190px;min-width:0}
.kb7-rowid .kb7-name,.kb7-rowid .kb7-cat{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb7-rowdesc{flex:1 1 0;min-width:0;font-size:12.5px;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb7-rowend{display:flex;align-items:center;gap:6px;flex:none}
.kb7-card{display:flex;flex-direction:column;gap:8px;padding:18px;border:1px solid rgba(128,128,128,.22);border-radius:16px;background:var(--kb-surface,transparent);cursor:pointer;text-align:left;color:inherit;font:inherit;min-height:170px}
.kb7-card:hover{background:rgba(128,128,128,.07);border-color:rgba(128,128,128,.45)}
.kb7-lr{display:flex;align-items:center;gap:12px}
.kb7-applogo svg{width:74%;height:74%;display:block}
.kb7-mhead .kb7-applogo svg{width:72%;height:72%}
.kb7-applogo img{width:74%;height:74%;object-fit:contain;display:block}
.kb7-mhead .kb7-applogo img{width:72%;height:72%}
.kb7-name{font-size:15px;font-weight:650}
.kb7-cat{font-size:11px;opacity:.55;margin-top:2px}
.kb7-desc{font-size:12.5px;opacity:.78;line-height:1.5;min-height:36px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kb7-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px;margin-top:auto;padding-top:6px}
.kb7-pill{font-size:11.5px;font-weight:600;padding:0 10px;border-radius:99px;background:var(--dsw-alias-state-success-tertiary, rgba(34,197,94,.16));color:var(--dsw-alias-state-success-primary, #22c55e);white-space:nowrap;display:inline-flex;align-items:center;gap:6px;height:24px}
.kb7-pill.pend{background:var(--dsw-alias-state-warn-tertiary, rgba(250,180,60,.16));color:var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary, #f0a030))}
/* The tag inks are the state fills (2.1:1 on their pale tint in the light schemes): there they are pulled toward the text colour (audit A1-11). */
body:not([data-ds-dark-theme]) .kb7-pill{color:color-mix(in srgb,var(--dsw-alias-state-success-primary, #22c55e) 50%,var(--dsw-alias-label-primary))}
body:not([data-ds-dark-theme]) .kb7-pill.pend{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary, #f0a030) 50%,var(--dsw-alias-label-primary))}
.kb7-bars{display:flex;gap:4px}
.kb7-bar{height:4px;flex:1;border-radius:2px;background:#22c55e;opacity:.55}
.kb7-bar.pend{background:#facc15}
.kb7-nokey{display:flex;align-items:center;gap:8px;padding:10px 14px;border:1px solid rgba(250,180,60,.4);border-radius:10px;font-size:12.5px;opacity:.8;max-width:620px;background:rgba(250,180,60,.14)}
/* Own class: kb7-err is also a rule of the kybernos bundle's sheet for this tab, and in the dark theme
   its fill and its text are the same red. The banner is a tint of the theme's error colour, readable on
   both; the first declarations are the fallback for a browser without color-mix. */
.kbcp-err{font-size:12px;line-height:1.5;max-width:620px;padding:9px 13px;border-radius:9px;color:var(--dsw-alias-state-error-primary,#f25a5a);background:rgba(242,90,90,.12);border:1px solid rgba(242,90,90,.35)}
@supports (color:color-mix(in srgb,red 10%,transparent)){.kbcp-err{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f25a5a) 12%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f25a5a) 35%,transparent)}}
.kb7-empty{font-size:13px;opacity:.5}
.kb7-more{align-self:flex-start}
.kb7-auth{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,transparent);border-radius:12px;max-width:620px;font-size:12.5px}
.kb7-authrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.kb7-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px}
.kb7-modal{background:var(--dsw-alias-bg-base,#16161a);border:1px solid rgba(128,128,128,.3);border-radius:16px;max-width:520px;width:100%;max-height:82vh;overflow:auto;padding:18px}
.kb7-mhead{display:flex;align-items:center;gap:12px;margin-bottom:14px}
.kb7-mname{font-size:17px;font-weight:700}
.kb7-mcat{font-size:11.5px;opacity:.6}
.kb7-mdesc{font-size:13px;opacity:.75;line-height:1.5;margin:0 0 14px}
.kb7-acc{display:flex;align-items:center;gap:10px;padding:11px 0;border-top:1px solid rgba(128,128,128,.2)}
.kb7-accname{font-size:13px;font-weight:600;color:inherit}
.kb7-accid{font-family:ui-monospace,Menlo,monospace;font-size:10.5px;opacity:.5;word-break:break-all}
.kb7-accst{font-size:11px;font-weight:600}
.kb7-accst.on{color:#22c55e}
.kb7-accst.pend{color:#facc15}
.kb7-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
/* Fallback of the dedicated "Create with AI" button: the kybernos bundle carries the real
   .kb-createai rule; this one, scoped to this page, guarantees the same rendering
   (same colors, same shape) even when its CSS is not inserted here. */
.kb7-root .kb-createai{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 14px;border:none;border-radius:9px;background:#e5484d;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.kb7-root .kb-createai:hover{background:#d63b40}
/* Custom connectors: list section + modal form. */
.kb7-cxsec{display:flex;flex-direction:column;gap:8px;max-width:1180px}
.kb7-cxtitle{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;margin:6px 0 0}
.kb7-cxcount{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb7-cxrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid rgba(128,128,128,.25);border-radius:12px}
.kb7-cxname{font-size:13px;font-weight:600}
.kb7-cxpath{font-family:ui-monospace,Menlo,monospace;font-size:10.5px;opacity:.55;word-break:break-all}
.kb7-cxtype{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-label-primary));white-space:nowrap}
.kb7-cxtype.http{background:rgba(34,197,94,.14);color:#22c55e}
/* (29/09) Sub-tabs Yours / Discover + help (i): same language as
   kb4-tab (page tab bar), set here so the page can be mounted without the plugin. */
.kb7-ctlrow{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;position:relative;min-height:44px}
/* (01/10) Loading, empty and errors ALWAYS take the same place: a box the size of the cards,
   not a bare text that makes the page jump when the data arrive. */
.kb7-emptybox{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;min-height:132px;padding:24px;border:1px dashed var(--dsw-alias-border-l2);border-radius:14px;text-align:center;max-width:1180px}
.kb7-emptybox .kb7-empty{opacity:.7}
.kb7-panel>*{max-width:1180px}
/* The search/filter bar stays on ONE line, right-aligned, under the width of the sub-tabs: never a line break
   (the search field that opens must not push the content). */
.kb7-ctlrow .kb6-toolbar{flex:1 1 0;min-width:0;display:flex;justify-content:flex-end}
.kb7-ctlrow .kb6-tb-row{flex-wrap:nowrap;justify-content:flex-end;min-width:0}
.kb7-ctlrow .kb6-tb-tools{flex-wrap:nowrap;width:auto;justify-content:flex-end}
.kb7-ctlrow .kb6-tb-tools{margin-inline-start:auto}
.kb7-ctlrow .kb6-tb-trailing{margin-inline-start:8px;gap:8px}
.kb7-ctlrow .kb6-tb-trailing:empty{display:none}
/* Sub-tabs as a pill group ("Resources" mockup 29/09): quiet container,
   active button as a raised white card, mono counter. */
.kb7-subtabs::-webkit-scrollbar{display:none}
.kb7-subtabs{max-width:100%;overflow-x:auto;scrollbar-width:none;display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:calc(var(--dsw-radius-md,12px)*11/12);background:var(--kb-soft,var(--dsw-alias-bg-layer-2));border:0}
.kb7-subtab{flex:none;white-space:nowrap;display:inline-flex;align-items:center;gap:8px;height:30px;border:0;border-radius:calc(var(--dsw-radius-md,12px)*2/3);padding:0 13px;font:inherit;font-size:calc(var(--kb-fs)*14.5/15);font-weight:560;cursor:pointer;background:transparent;color:var(--dsw-alias-label-secondary)}
.kb7-subtab:hover{color:var(--dsw-alias-label-primary)}
.kb7-subtab.on{background:var(--dsw-alias-bg-layer-1);color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 55%,var(--dsw-alias-label-primary));box-shadow:0 1px 3px rgba(20,20,19,.14)}
.kb7-panel{display:flex;flex-direction:column;gap:12px}
.kb7-form{display:flex;flex-direction:column;gap:10px}
.kb7-flabel{font-size:11.5px;font-weight:600;opacity:.75;display:block;margin-bottom:4px}
.kb7-finput{width:100%;height:34px;border-radius:9px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;padding:0 11px;font-size:13px;box-sizing:border-box}
.kb7-frow{display:flex;gap:8px;align-items:center}
.kb7-frow .kb7-finput{flex:1;min-width:0}
.kb7-fseg{display:flex;gap:0;border:1px solid rgba(128,128,128,.3);border-radius:9px;overflow:hidden;width:max-content}
.kb7-fseg button{height:32px;padding:0 14px;border:none;background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.kb7-fseg button.on{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}
.kb7-fgroup{border:1px dashed rgba(128,128,128,.35);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.kb7-fgrouptitle{font-size:11.5px;font-weight:700;opacity:.8}
.kb7-fhint{font-size:11px;opacity:.6;line-height:1.5}
.kb7-fok{font-size:12px;color:#22c55e}
.kb7-ferr{font-size:12px;color:#f87171}
/* ── MCP servers tab: list rows whose actions appear on hover, add menu, JSON import ── */
.kbcp-addwrap{position:relative;display:inline-flex;flex:none}
.kbcp-menu{position:absolute;right:0;top:calc(100% + 6px);min-width:min(260px,80vw);max-height:65dvh;overflow:auto;background:var(--dsw-alias-bg-layer-2,#232324);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.35));border-radius:12px;padding:6px;z-index:30;box-shadow:0 12px 32px rgba(0,0,0,.35)}
.kbcp-menu button{display:flex;align-items:flex-start;width:100%;gap:10px;padding:8px 10px;border:0;background:transparent;color:inherit;border-radius:8px;text-align:left;cursor:pointer;font:inherit;font-size:13px}
.kbcp-menu button>svg{flex:none;margin-top:2px}
.kbcp-mtxt{display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:0;flex:1 1 auto}
.kbcp-menu button:hover{background:rgba(128,128,128,.16)}
.kbcp-menu small{opacity:.6;font-size:11.5px}
.kbcp-mlist{display:flex;flex-direction:column;gap:10px;max-width:1180px}
.kbcp-mlist.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.kbcp-mlist.cards .kbcp-mrow{border-radius:14px}
.kbcp-mlist.cards .kbcp-mmain{flex-direction:column;align-items:flex-start;gap:10px;padding:14px}
.kbcp-mlist.cards .kbcp-mid{flex:none;width:100%}
.kbcp-mlist.cards .kbcp-mtarget{white-space:normal;overflow-wrap:anywhere}
.kbcp-mrow{border:1px solid rgba(128,128,128,.25);border-radius:12px}
.kbcp-mrow:hover{border-color:rgba(128,128,128,.45)}
.kbcp-mmain{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:12px 14px}
.kbcp-mid{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 280px}
.kbcp-mname{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-weight:650;font-size:14px}
.kbcp-mtarget{font-family:ui-monospace,Menlo,monospace;font-size:11px;opacity:.55;overflow-wrap:anywhere}
.kbcp-src{font-size:11px;opacity:.65;border:1px dashed rgba(128,128,128,.55);border-radius:99px;padding:1px 8px;font-weight:500}
.kbcp-chip{display:inline-flex;align-items:center;gap:7px;height:26px;padding:0 11px;border-radius:99px;font-size:12px;font-weight:650;white-space:nowrap;background:rgba(128,128,128,.16)}
.kbcp-chip i{width:7px;height:7px;border-radius:50%;background:currentColor;display:inline-block}
.kbcp-chip.warn{background:rgba(245,158,11,.16);color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbcp-chip.ok{background:rgba(34,197,94,.16);color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-chip.bad{background:rgba(242,90,90,.16);color:var(--dsw-alias-state-error-primary,#f25a5a)}
.kbcp-macts{display:flex;align-items:center;gap:6px}
.kbcp-switch{position:relative;width:38px;height:22px;border-radius:99px;border:1px solid rgba(128,128,128,.5);background:rgba(128,128,128,.2);padding:0;flex:none;cursor:pointer}
.kbcp-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:rgba(128,128,128,.9)}
.kbcp-switch[aria-checked="true"]{background:rgba(34,197,94,.2);border-color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-switch[aria-checked="true"]::after{transform:translateX(16px);background:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-detail{border-top:1px solid rgba(128,128,128,.2);padding:10px 14px;font-size:12.5px;display:flex;flex-direction:column;gap:6px;line-height:1.5}
.kbcp-detail.ok b{color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-detail.bad b{color:var(--dsw-alias-state-error-primary,#f25a5a)}
.kbcp-detail.warn b{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbcp-tools{display:flex;flex-wrap:wrap;gap:5px}
.kbcp-tools code{font-family:ui-monospace,Menlo,monospace;font-size:11px;background:rgba(128,128,128,.18);border-radius:6px;padding:1px 7px}
.kbcp-confirm{border-top:1px solid var(--dsw-alias-state-error-primary,#f25a5a);padding:10px 14px;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;font-size:12.5px}
.kbcp-confirm p{margin:0;flex:1 1 260px}
.kbcp-note{font-size:12px;line-height:1.5;border-radius:10px;padding:9px 12px;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.08)}
.kbcp-note.warn{border-color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbcp-note.ok{border-color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-note.bad{border-color:var(--dsw-alias-state-error-primary,#f25a5a)}
.kbcp-secrow{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;font-size:12.5px}
.kbcp-secrow code{font-family:ui-monospace,Menlo,monospace;font-size:12px}
.kbcp-textarea{width:100%;height:170px;border-radius:9px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;padding:10px 11px;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.5;resize:vertical;box-sizing:border-box}
.kbcp-found{display:flex;flex-direction:column;gap:8px}
.kbcp-fitem{border:1px solid rgba(128,128,128,.25);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.kbcp-fitem .kbcp-ftop{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.kbcp-fitem .kbcp-ftop label{display:flex;gap:8px;align-items:center;font-weight:650;font-size:13px}
.kbcp-fitem ul{margin:0;padding-left:18px;font-size:12px;display:flex;flex-direction:column;gap:3px;opacity:.85}
.kbcp-fitem .kbcp-good{color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-fitem .kbcp-badl{color:var(--dsw-alias-state-error-primary,#f25a5a)}
.kbcp-fitem .kbcp-warnl{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbla-tile{flex:none;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:700}
.kbla-tag{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbla-ways{display:flex;flex-direction:column;gap:8px}
.kbla-way{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;padding:11px 13px;border:1px solid rgba(128,128,128,.25);border-radius:12px;font-size:13px}
.kbla-way svg{margin-top:1px}
.kbla-way b{font-weight:600}
.kbla-way p{grid-column:2;margin:0;color:var(--dsw-alias-label-secondary);line-height:1.5}
.kbla-way.go{border-color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbla-way.warn{border-color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbla-way.no{color:var(--dsw-alias-label-secondary)}
.kbla-quote{margin:0;padding:9px 13px;border-radius:10px;background:rgba(128,128,128,.1);color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.5}
.kbla-quote a{display:block;margin-top:4px;color:var(--dsw-alias-label-primary)}
.kbla-check{display:flex;align-items:flex-start;gap:9px;font-size:13px;line-height:1.5;cursor:pointer}
.kbla-check input{margin:3px 0 0;width:15px;height:15px;flex:none}
.kbla-end{justify-content:flex-end;align-items:center}
.kbla-link{align-self:flex-start;padding:0;border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;text-decoration:underline;cursor:pointer}
.kbla-tabs{display:flex;gap:18px;margin:0 0 12px;border-bottom:1px solid rgba(128,128,128,.25);overflow-x:auto}
.kbla-tabs button{padding:0 0 9px;border:0;border-bottom:2px solid transparent;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;white-space:nowrap;cursor:pointer}
.kbla-tabs button[aria-selected="true"]{border-color:currentColor;color:var(--dsw-alias-label-primary);font-weight:600}
.kbla-act{display:flex;flex-direction:column;gap:8px;padding-bottom:10px;border-bottom:1px solid rgba(128,128,128,.18)}
.kbla-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 0;font-size:13px}
.kbla-row>div:first-child{flex:1 1 220px;min-width:0}
.kbla-row b{font-weight:600}
.kbla-row p{margin:3px 0 0;color:var(--dsw-alias-label-secondary);line-height:1.5;overflow-wrap:anywhere}
.kbla-kind{margin-left:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbla-num.kb7-finput{width:130px}
.kbla-when{text-align:right}
.kbla-when small{display:block;color:var(--dsw-alias-label-secondary)}
.kbla-try{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:12px;border-radius:12px;background:rgba(128,128,128,.08)}
.kbla-try label,.kbla-try .kbla-scroll{width:100%}
.kbla-act .kbcp-note{opacity:1}
.kbla-act .kbcp-note p{margin:0}
@media (max-width:560px){.kbla-act>.kbla-row>div:first-child{flex-basis:100%}.kbla-act>.kbla-row>.kbcp-switch{margin-left:auto}}
.kbla-cmp{margin:6px 0;padding:0;list-style:none}
.kbla-cmp .lost{color:var(--dsw-alias-state-error-primary)}
.kbla-scroll{overflow:auto}
.kbla-scroll table{width:100%;border-collapse:collapse;font-size:12.5px}
.kbla-scroll th,.kbla-scroll td{padding:6px 10px 6px 0;border-bottom:1px solid rgba(128,128,128,.2);text-align:left;white-space:nowrap}
.kbla-scroll th{font-weight:500;color:var(--dsw-alias-label-secondary)}
.kbla-text{margin:0;max-height:200px;overflow:auto;white-space:pre-wrap;font:inherit;font-size:12.5px}
.kbcp-help2{font-size:11.5px;opacity:.65;line-height:1.45}
.kbcp-toast{font-size:12.5px;color:var(--dsw-alias-state-success-primary,#22c55e)}
/* ── resource cards in the chat (fenced kybernos-carte block) ──────────── */
.kbcp-cartes{display:flex;flex-direction:column;gap:8px;margin:10px 0}
.kbcp-carte{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:12px;background:var(--dsw-alias-markdown-code-block,#1b1b1c);border:1px solid var(--dsw-alias-border-l2,#ffffff1f);box-shadow:var(--dsw-elevation-stroke,0 0 0 .5px #fff3),var(--dsw-shadow-lv1,0 2px 4px 0 #0000000d)}
.kbcp-carte-logo{width:40px;height:40px;border-radius:10px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:20px;line-height:1;background:var(--dsw-alias-border-l1,#ffffff0f);overflow:hidden}
.kbcp-carte-logo svg{width:28px;height:28px}
.kbcp-carte-corps{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.kbcp-carte-titre{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary,#f9fafb);line-height:1.3;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbcp-carte-nom{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.kbcp-carte-type{font-size:10px;font-weight:600;padding:2px 7px;border-radius:999px;background:var(--dsw-alias-border-l2,#ffffff1f);color:var(--dsw-alias-label-tertiary,#adb2b8)}
.kbcp-carte-desc{font-size:12.5px;color:var(--dsw-alias-label-secondary,#cfd3d6);line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.kbcp-carte-note{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#adb2b8);line-height:1.4}
.kbcp-carte-lien{display:inline-flex;align-items:center;gap:5px;width:fit-content;margin-top:2px;font-size:11px;color:var(--dsw-alias-label-tertiary,#adb2b8);text-decoration:none;cursor:pointer}
.kbcp-carte-lien:hover{color:var(--dsw-alias-label-secondary,#cfd3d6);text-decoration:none}
:is([class$="_markdown"],[class*="_markdown "],[class*="_markdown_"]) a.kbcp-carte-lien{color:var(--dsw-alias-label-tertiary,#adb2b8);text-decoration:none}
:is([class$="_markdown"],[class*="_markdown "],[class*="_markdown_"]) a.kbcp-carte-lien:hover{color:var(--dsw-alias-label-secondary,#cfd3d6);text-decoration:none}
.kbcp-carte-etat{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600}
.kbcp-carte-pt{width:6px;height:6px;border-radius:50%;background:currentColor}
.kbcp-etat-ok{color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-etat-off{color:var(--dsw-alias-state-error-primary,#f25a5a)}
.kbcp-etat-alerte{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbcp-etat-inconnu{color:var(--dsw-alias-state-idle-primary,#545557)}
.kbcp-carte-action{flex-shrink:0;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 14px;border-radius:8px;border:1px solid transparent;background:var(--dsw-alias-button-primary-fill,#f9fafb);color:var(--dsw-alias-label-primary-foreground,#18181b);font-size:12.5px;font-weight:600;text-decoration:none;cursor:pointer}
.kbcp-carte-action:hover{filter:brightness(.96)}
/* the markdown paints its links blue (rule ._markdown_ a): double the
   specificity so the button keeps its native pair (fill + label) */
:is([class$="_markdown"],[class*="_markdown "],[class*="_markdown_"]) a.kbcp-carte-action{color:var(--dsw-alias-label-primary-foreground,#18181b);text-decoration:none}
.kbcp-carte-ghost{flex-shrink:0;display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:7px;border:1px solid var(--dsw-alias-border-l3,#ffffff29);color:var(--dsw-alias-label-secondary,#cfd3d6);font-size:11.5px}
/* ── Kybernos connections mode: the mode switch, the quota meter, the app picker of the add window ── */
.kb7-seclab{display:flex;align-items:center;gap:8px;margin:18px 0 8px;font-size:12px;opacity:.7;font-weight:600}
.kb7-seclab span{font-weight:500;text-transform:none;letter-spacing:0;padding:0 7px;border-radius:7px;background:rgba(128,128,128,.18)}
.kbcp-pv{display:flex;gap:14px;padding:16px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-layer-2,transparent);margin:0 0 12px}
.kbcp-pv.sel{border-color:var(--dsw-alias-brand-primary,#6c8cff);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary,#6c8cff)}
.kbcp-pv-rad::before{content:"";position:absolute;inset:-5px;border-radius:50%}
.kbcp-pv-rad{flex:none;width:18px;height:18px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.5));margin-top:2px;position:relative;cursor:pointer;background:transparent;padding:0}
.kbcp-pv.off .kbcp-pv-rad{cursor:default}
.kbcp-pv.sel .kbcp-pv-rad{border-color:var(--dsw-alias-brand-primary,#6c8cff)}
.kbcp-pv.sel .kbcp-pv-rad::after{content:"";position:absolute;inset:3px;border-radius:50%;background:var(--dsw-alias-brand-primary,#6c8cff)}
.kbcp-pv-b{flex:1;min-width:0}
.kbcp-pv-h{margin:0 0 3px;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:pointer}
.kbcp-pv.off .kbcp-pv-h{cursor:default}
.kbcp-pv-p{margin:0 0 10px;font-size:13px;opacity:.85}
.kbcp-pv-state{display:flex;align-items:center;gap:8px;font-size:12.5px;margin-top:8px}
.kbcp-pv-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#2fbf71)}
.kbcp-pv-dot.w{background:var(--dsw-static-amber-500,#f59e0b)}
.kbcp-pv-dot.n{background:rgba(128,128,128,.6)}
.kbcp-pv-foot{margin:4px 0 0;font-size:12.5px;opacity:.7}
/* a card folds to its header row and its one-line status; the toggle sits beside the body, outside the header that selects */
.kbcp-pv-tog{order:3;flex:none;align-self:flex-start;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:-4px -6px 0 0;padding:0;border:0;border-radius:8px;background:transparent;color:inherit;opacity:.75;cursor:pointer}
.kbcp-pv-tog:hover{opacity:1;background:var(--dsw-alias-border-l1,rgba(128,128,128,.15))}
.kbcp-pv-tog:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#6c8cff);outline-offset:2px;opacity:1}
.kbcp-pv-tog svg{transition:transform .15s}
.kbcp-pv-tog[aria-expanded="true"] svg{transform:rotate(180deg)}
.kbcp-pv-more[hidden]{display:none}
.kbcp-pv-more[hidden]+.kbcp-pv-state{margin-top:0}
.kbcp-pv-more[hidden]+.kbcp-pv-state .kbcp-pv-stx{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (prefers-reduced-motion:reduce){.kbcp-pv-tog svg{transition:none}}
.kbcp-new{margin-inline-start:auto;font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:5px;background:var(--dsw-alias-brand-primary,#6c8cff);color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbcp-menu hr{width:100%;border:0;border-top:1px solid rgba(128,128,128,.25);margin:4px 0}
.kbcp-ops{border:1px solid rgba(128,128,128,.25);border-radius:12px;overflow:hidden;margin:6px 0 4px;max-height:280px;overflow-y:auto}
.kbcp-op{display:flex;align-items:center;gap:10px;padding:7px 12px;border-bottom:1px solid rgba(128,128,128,.18);font-size:13px}
.kbcp-op:last-child{border-bottom:0}
.kbcp-op code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;opacity:.85}
.kbcp-op small{opacity:.6;font-size:12px}
.kbcp-meth{flex:none;width:54px;text-align:center;font-size:10.5px;font-weight:700;padding:2px 0;border-radius:5px;background:rgba(47,191,113,.18)}
.kbcp-meth.w{background:rgba(245,158,11,.2)}
.kbcp-meth.d{background:rgba(229,72,77,.2)}
.kbcp-modebar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 0 14px}
.kbcp-kc{display:flex;flex-direction:column;gap:12px;max-width:1180px}
.kbcp-kcmeter{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;font-size:13px}
.kbcp-kcbar{display:inline-flex;gap:4px}
.kbcp-kcbar i{width:26px;height:6px;border-radius:99px;background:rgba(128,128,128,.28)}
.kbcp-kcbar i.on{background:var(--dsw-alias-brand-primary)}
.kbcp-kcbar i.pend{background:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbcp-kcpick{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px;max-height:250px;overflow:auto;padding:2px}
.kbcp-kcapp{display:flex;align-items:center;gap:9px;text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(128,128,128,.3);background:transparent;color:inherit;cursor:pointer;font:inherit;min-width:0}
.kbcp-kcapp:hover{background:rgba(128,128,128,.12)}
.kbcp-kcapp.on{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.kbcp-kcapp span{display:flex;flex-direction:column;min-width:0}
.kbcp-kcapp b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbcp-kcapp small{font-size:11px;opacity:.6}
.kbcp-gate{display:flex;flex-direction:column;gap:10px;margin-top:8px}
.kbcp-gate-h{font-size:13px;font-weight:700}
.kbcp-gbox{border:1px solid rgba(128,128,128,.3);border-radius:12px;padding:14px}
.kbcp-gbox.rec{border-color:var(--dsw-alias-brand-primary)}
.kbcp-gbox h4{margin:0 0 4px;font-size:13.5px;font-weight:700;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.kbcp-gbox p{margin:0 0 10px;font-size:12.5px;line-height:1.5;opacity:.75}
.kbcp-gtag{font-size:10.5px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kbcp-glink{background:none;border:0;padding:0;color:inherit;font:inherit;font-size:12.5px;text-decoration:underline;opacity:.7;cursor:pointer}
.kbcp-glink:hover{opacity:1}
.kbcp-gbox.sm{padding:10px 12px}
.kbcp-gbox.sm h4{font-size:12px;font-weight:600;margin-bottom:2px;opacity:.85}
.kbcp-gbox.sm p{font-size:11.5px;margin-bottom:8px}
.kbcp-gbox.sm .kbcp-glink,.kbcp-gbox.sm .kbcp-btn{font-size:11.5px}
.kbcp-gbox.sm .kbcp-btn{height:28px;padding:0 11px}
.kbcp-gbox.sm .kbcp-input{height:28px;font-size:11.5px}
.kbcp-gbox .kbcp-gnote{font-size:11px;opacity:.6;margin:8px 0 0}
.kbcp-sp{display:inline-block;width:14px;height:14px;border-radius:50%;border:2px solid rgba(128,128,128,.35);border-top-color:var(--dsw-alias-label-primary);animation:kbcp-spin .8s linear infinite;vertical-align:-3px}
@keyframes kbcp-spin{to{transform:rotate(360deg)}}
.kbcp-sess{font-size:12px;font-weight:600;padding:0 10px;height:24px;border-radius:99px;display:inline-flex;align-items:center;white-space:nowrap;background:rgba(128,128,128,.16);color:var(--dsw-alias-label-secondary)}
.kbcp-sess.ok{background:var(--dsw-alias-state-success-tertiary,rgba(34,197,94,.16));color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbcp-kcrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px}
/* ── Discover popular pin + Yours empty-state illustration ── */
.kb7-pill.pop{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
/* « For your field »: the field's colour (--kb7-fld, set from the pack) is the dot and the goal tag's outline; the rest is the page's own. */
.kb7-fdot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--kb7-fld);flex:none;margin-inline-end:6px}
/* The proposal card of a connection: the app, then why (who asks), what a refusal costs, and the three answers. One dashed frame around all of it. */
.kbcp-needwrap{position:relative;display:flex;flex-direction:column;gap:0;min-width:0;border:1px dashed color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l1));border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,var(--dsw-alias-bg-layer-1))}
.kbcp-needwrap .kb7-card,.kbcp-needwrap .kb7-row{border-color:transparent;background:transparent}
/* The card's own footer (connected / popular pills) has nothing to say about an app that is not connected yet: it only left a blank band between the description and the why. */
.kbcp-needwrap .kb7-foot{display:none}
.kbcp-needwhy{display:flex;flex-direction:column;gap:6px;min-width:0;padding:2px 14px 12px}
.kbcp-needby{display:flex;align-items:flex-start;gap:0;min-width:0;font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.kbcp-needby .kb-ping{margin:6px 8px 0 2px;flex:none}
.kbcp-needloss{font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbcp-needacts{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
.kbcp-needacts .kbcp-btn{min-height:36px;max-width:100%;overflow-wrap:anywhere}
.kbcp-needgo{font-weight:600}
.kbcp-needlater{font-size:12.5px;opacity:.9}
.kbcp-needtag{display:inline-flex;align-items:center;gap:2px;min-width:0;max-width:100%}
.kbcp-needtag .kb-ping{margin:0 8px 0 2px;flex:none}
.kbcp-needtxt{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb7-card .kb7-pill.fld,.kb7-row .kb7-pill.fld{max-width:100%;min-width:0}
.kb7-card .kb7-pill.fld,.kb7-row .kb7-pill.fld{background:transparent;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);font-weight:500}
.kb7-emptyart{display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#8a8f98);padding-bottom:2px}
/* ── Settings page (Settings ▸ Connectors): same card language as the skills page ── */
.kbcp-set-page{display:flex;flex-direction:column;gap:14px;max-width:760px}
.kbcp-set-card{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.25));border-radius:14px;background:var(--dsw-alias-bg-layer-2,transparent)}
.kbcp-set-h2{margin:0;font-size:14px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbcp-set-sub{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbcp-set-app{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.15))}
.kbcp-set-appname{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);min-width:120px}
.kbcp-set-accl{display:flex;flex-wrap:wrap;gap:6px}
.kbcp-set-dot{width:8px;height:8px;border-radius:5px;flex:none;background:#22c55e}
.kbcp-set-dot.pend{background:#facc15}
.kbcp-set-acc{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.2));border-radius:999px;padding:2px 9px}
.kbcp-set-actions{display:flex;align-items:center;gap:10px}
`

    // ── Key config (bundle page, Plugins) ────────────────────────────────────
    // The key lives in the DSH .env, on this machine: the host checks it with Composio and writes it where
    // the agents read it. This panel only asks the host and shows what it says. The previous version kept a
    // copy in this browser; one found there is offered for saving and then forgotten.
    const KB_CP_OLD_KEY = 'composio.apiKey'
    const ComposioKeyConfig = () => {
      const [v, setV] = React.useState('')
      const [state, setState] = React.useState(undefined)
      const [busy, setBusy] = React.useState(false)
      const [msg, setMsg] = React.useState(null)
      const [old, setOld] = React.useState('')
      const [tick, setTick] = React.useState(0)
      React.useEffect(() => {
        let dead = false
        ;(async () => {
          const k = await kbCpHost('/key')
          let c = null
          if (k.status === 200 && k.json !== null && k.json.configured === true) c = (await kbCpHost('/connections?toolkits=gmail')).json
          const st = k.status === 200 && kbCpHostIsOld(k.json) === false ? kbCpKeyState(k.json, c) : null
          if (dead === true) return
          setState(st)
          let left = ''
          try { left = localStorage.getItem(KB_CP_OLD_KEY) || '' } catch (e) { left = '' }
          if (left.length === 0) { setOld(''); return }
          // The host has a key: the copy in the browser is not needed. It has none: offer to move this one.
          if (st !== null && st.present === true) { try { localStorage.removeItem(KB_CP_OLD_KEY) } catch (e) { } setOld('') } else if (st !== null && /^ck_/.test(left)) setOld(left)
        })()
        return () => { dead = true }
      }, [tick])
      const save = async (value) => {
        setBusy(true)
        setMsg(null)
        const r = await kbCpHost('/key', 'POST', { key: String(value).trim() })
        setBusy(false)
        if (r.status === 200 && r.json !== null && r.json.ok === true) {
          setV('')
          setOld('')
          try { localStorage.removeItem(KB_CP_OLD_KEY) } catch (e) { }
          setMsg({ kind: r.json.verified === true ? 'ok' : 'warn', text: kbt(r.json.verified !== true ? 'composio.savedunchecked' : (r.json.needRestart === true ? 'composio.saved' : 'composio.savedlive')) })
          try { window.dispatchEvent(new Event('kbcp-key')) } catch (e) { }
          setTick((n) => n + 1)
        } else {
          const code = r.json !== null && r.json.code !== undefined ? String(r.json.code) : ''
          setMsg({ kind: 'bad', text: kbt(code === 'invalid-key' ? 'composio.err.invalid' : (code === '401' || code === '403' ? 'composio.err.rejected' : (code === 'inherited' ? 'composio.err.inherited' : 'composio.err.write'))) })
        }
      }
      const clear = async () => {
        setBusy(true)
        setMsg(null)
        const r = await kbCpHost('/key', 'DELETE')
        setBusy(false)
        if (r.status !== 200) setMsg({ kind: 'bad', text: kbt(r.json !== null && r.json.code === 'inherited' ? 'composio.err.inherited' : 'composio.err.write') })
        try { window.dispatchEvent(new Event('kbcp-key')) } catch (e) { }
        setTick((n) => n + 1)
      }
      const DASH = 'https://dashboard.composio.dev/'
      const line = (kind, key) => h('div', { className: 'kbcp-row', key: key },
        h('span', { className: 'kbcp-state' }, h('span', { className: 'kbcp-dot' + (kind === '' ? '' : ' ' + kind) }), kbt(key)))
      const lines = []
      if (state === null) lines.push(line('warn', 'composio.hostunknown'))
      else if (state !== undefined && state.present === false) lines.push(line('', 'composio.keyunset'))
      else if (state !== undefined) {
        lines.push(line('on', state.env === true ? 'composio.keyenv' : 'composio.keyset'))
        lines.push(line(state.accepted === 'yes' ? 'on' : (state.accepted === 'no' ? 'bad' : 'warn'), state.accepted === 'yes' ? 'composio.accepted' : (state.accepted === 'no' ? 'composio.rejected' : 'composio.unchecked')))
        lines.push(line(state.agents === 'same' ? 'on' : 'warn', state.agents === 'same' ? 'composio.agentsSame' : 'composio.agentsLater'))
      }
      const locked = state !== undefined && state !== null && state.env === true
      return h('div', { className: 'kbcp-config' },
        h('h3', null, h('span', { className: 'kbcp-logo' }, 'C'), kbt('composio.keylabel')),
        h('div', { 'data-kb': 'composio-host-state' }, lines),
        h('div', { className: 'kbcp-note' }, kbt('composio.keynote')),
        old.length > 0 ? h('div', { className: 'kbcp-row' },
          h('span', { className: 'kbcp-help2', style: { flex: 1 } }, kbt('composio.migrate')),
          h('button', { type: 'button', className: 'kbcp-btn primary', disabled: busy, onClick: () => save(old) }, kbt('composio.keysave'))) : null,
        h('div', { className: 'kbcp-row' },
          h('input', { className: 'kbcp-input', type: 'password', value: v, placeholder: 'ck_…', disabled: locked || busy, onChange: (e) => setV(e.target.value), autoComplete: 'off', 'aria-label': kbt('composio.keylabel') }),
          h('button', { type: 'button', className: 'kbcp-btn primary', disabled: locked || busy || v.trim().length === 0, onClick: () => save(v) }, kbt('composio.keysave')),
          state !== undefined && state !== null && state.present === true && locked === false ? h('button', { type: 'button', className: 'kbcp-btn', disabled: busy, onClick: clear }, kbt('composio.keyclear')) : null),
        msg !== null ? h('div', { className: 'kbcp-note ' + msg.kind, role: 'status' }, msg.text) : null,
        h('details', { className: 'kbcp-help' },
          h('summary', null, kbt('composio.keyhelpq')),
          h('ol', null,
            h('li', null, h('a', { href: DASH, target: '_blank', rel: 'noopener' }, 'dashboard.composio.dev'), ' — ', kbt('composio.keyhelp1')),
            h('li', null, kbt('composio.keyhelp2')),
            h('li', null, kbt('composio.keyhelp3')))))
    }

    // ── MCP servers: the form, pasting JSON, and the list ────────────────────
    // The host writes the config and the .env itself: the person never sees the YAML. A value can
    // refer to a secret as $NAME. Every call goes through the host (kbCpHost).
    const EMPTY_FORM = () => ({ nom: '', transport: 'streamable-http', url: '', command: '', args: '', cwd: '', headers: [], env: [], secrets: [], timeoutS: '' })
    const TOKEN_IN = /\$([A-Z_][A-Z0-9_]*)/g
    const kbCpTokens = (rows) => {
      const out = []
      for (const r of rows) { const re = new RegExp(TOKEN_IN.source, 'g'); let m; while ((m = re.exec(String(r.value))) !== null) if (out.indexOf(m[1]) < 0) out.push(m[1]) }
      return out
    }
    /** The form's state for a server of the list (null = a new one). */
    const kbCpFormOf = (it) => {
      if (it === null || it === undefined) return EMPTY_FORM()
      const headers = Array.isArray(it.headers) ? it.headers.map((x) => ({ name: String(x.name || ''), value: String(x.value || '') })) : []
      const env = Array.isArray(it.env) ? it.env.map((x) => ({ name: String(x.name || ''), value: String(x.value || '') })) : []
      const names = (Array.isArray(it.secrets) ? it.secrets.filter((n) => typeof n === 'string') : []).concat(kbCpTokens(headers.concat(env)))
      const seen = {}
      const secrets = []
      for (const n of names) { if (seen[n] === true) continue; seen[n] = true; secrets.push({ name: n, known: true, set: it.secretsSet !== undefined && it.secretsSet !== null && it.secretsSet[n] === true, replace: false, value: '' }) }
      return {
        nom: String(it.nom || ''), transport: it.transport === 'stdio' ? 'stdio' : 'streamable-http',
        url: String(it.url || ''), command: String(it.command || ''),
        args: Array.isArray(it.args) ? kbCpJoinArgs(it.args) : String(it.args || ''),
        cwd: String(it.cwd || ''), headers: headers, env: env, secrets: secrets,
        timeoutS: Number.isInteger(it.toolCallTimeoutMs) ? String(it.toolCallTimeoutMs / 1000) : '',
      }
    }
    /** The body the host's save and test routes take, from the form's state. */
    const kbCpBodyOf = (f, initial) => {
      const body = { nom: f.nom.trim(), transport: f.transport, url: f.url.trim(), command: f.command.trim(), args: f.args, cwd: f.cwd.trim(), headers: f.headers, env: f.env, secrets: f.secrets.filter((s) => s.value.trim().length > 0 && s.name.trim().length > 0).map((s) => ({ name: s.name.trim(), value: s.value })) }
      if (initial !== null && initial !== undefined) {
        if (initial.disabled === true) body.disabled = true
        if (Number.isInteger(initial.toolCallTimeoutMs)) body.toolCallTimeoutMs = initial.toolCallTimeoutMs
      }
      const t = Number(f.timeoutS)
      if (f.timeoutS !== '' && isFinite(t) && t > 0) body.toolCallTimeoutMs = Math.round(t * 1000)
      return body
    }
    /** The facts of a connector test as lines: the result, a missing secret, the program's last words, stray stdout. */
    const kbCpTestView = (test) => {
      if (test === null || test === undefined) return null
      if (test.busy === true) return h('div', { className: 'kbcp-note' }, kbt('kb.cp.act.testing'))
      const r = test.result
      const missing = Array.isArray(test.missing) && test.missing.length > 0 ? h('div', { key: 'm' }, kbt('kb.cp.test.missing').replace('{names}', test.missing.join(', '))) : null
      if (r === null || r === undefined) return h('div', { className: 'kbcp-note bad' }, kbt('kb.cp.test.fail'))
      if (r.ok === true) {
        const tools = Array.isArray(r.tools) ? r.tools : []
        const secs = String(Math.max(0.1, Math.round(r.ms / 100) / 10))
        return h('div', { className: 'kbcp-note ok' },
          h('div', null, h('b', null, tools.length > 0 ? kbtN('kb.cp.test.ok', tools.length).replace('{s}', secs) : kbt('kb.cp.test.none').replace('{s}', secs))),
          tools.length > 0 ? h('div', { className: 'kbcp-tools' }, tools.map((t) => h('code', { key: t.name, title: t.description || '' }, t.name))) : null,
          missing,
          r.noise > 0 ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.test.noise').replace('{n}', String(r.noise))) : null)
      }
      return h('div', { className: 'kbcp-note bad' },
        h('div', null, h('b', null, kbt('kb.cp.test.fail')), ' ', kbCpTestErr(r)),
        missing,
        typeof r.stderr === 'string' && r.stderr.length > 0 ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.test.stderr'), ' ', h('code', null, r.stderr)) : null)
    }

    const ConnecteurForm = (props) => {
      const initial = props.initial !== null && props.initial !== undefined ? props.initial : null
      const readOnly = initial !== null && initial.editable === false
      const [f, setF] = React.useState(() => kbCpFormOf(initial))
      const [renaming, setRenaming] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [ferr, setFerr] = React.useState(null)
      const [test, setTest] = React.useState(null)
      const [help, setHelp] = React.useState(null)
      const up = (patch) => setF((prev) => Object.assign({}, prev, patch))
      const setRow = (key, i, field, value) => setF((prev) => Object.assign({}, prev, { [key]: prev[key].map((x, j) => (j === i ? Object.assign({}, x, { [field]: value }) : x)) }))
      const addRow = (key, row) => setF((prev) => Object.assign({}, prev, { [key]: prev[key].concat([row]) }))
      const delRow = (key, i) => setF((prev) => Object.assign({}, prev, { [key]: prev[key].filter((x, j) => j !== i) }))
      const isNew = initial === null
      const isHttp = f.transport === 'streamable-http'

      const pair = (key, title, phName, phValue) => h('div', { className: 'kb7-fgroup' },
        h('div', { className: 'kb7-fgrouptitle' }, title),
        f[key].map((p, i) => h('div', { className: 'kb7-frow', key: key + i },
          h('input', { className: 'kb7-finput', style: { maxWidth: 210 }, value: p.name, placeholder: phName, onChange: (e) => setRow(key, i, 'name', e.target.value), autoComplete: 'off', spellCheck: false, 'aria-label': phName }),
          h('input', { className: 'kb7-finput', value: p.value, placeholder: phValue, onChange: (e) => setRow(key, i, 'value', e.target.value), autoComplete: 'off', spellCheck: false, 'aria-label': phValue }),
          h('button', { type: 'button', className: 'kbcp-btn', onClick: () => delRow(key, i), 'aria-label': kbt('kb.cp.dismiss') }, Icon('x', 12)))),
        h('button', { type: 'button', className: 'kbcp-btn', style: { alignSelf: 'flex-start' }, onClick: () => addRow(key, { name: '', value: '' }) }, Icon('plus', 12), ' ' + kbt('kb.cp.form.addrow')))

      // A command the host refused comes with where the program is: use it, or confirm its folder once.
      const helpFor = async (value) => {
        const r = await kbCpHost('/connecteurs/commande?command=' + encodeURIComponent(value))
        setHelp(r.json !== null && Array.isArray(r.json.help) ? r.json.help : [])
      }
      const allowDir = async (hit) => {
        const r = await kbCpHost('/connecteurs/commande', 'POST', { dir: hit.dir })
        if (r.status === 200) { up({ command: hit.path }); setHelp(null); setFerr(null); if (typeof props.onRoots === 'function') props.onRoots() } else setFerr(r.json !== null && typeof r.json.error === 'string' ? r.json.error : 'HTTP ' + r.status)
      }
      const helpView = () => (help === null ? null : h('div', { className: 'kbcp-found' },
        help.length === 0 ? h('div', { className: 'kbcp-note warn' }, kbt('kb.cp.cmd.none')) : null,
        help.some((x) => x.allowed !== true) ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.cmd.explain')) : null,
        help.map((x) => h('button', { type: 'button', key: x.path, className: 'kbcp-btn', style: { alignSelf: 'flex-start' }, onClick: () => (x.allowed === true ? (up({ command: x.path }), setHelp(null), setFerr(null)) : allowDir(x)) },
          (x.allowed === true ? kbt('kb.cp.cmd.use') : kbt('kb.cp.cmd.allow').replace('{dir}', x.dir)).replace('{path}', x.path)))))

      const failure = (r) => {
        const j = r.json
        if (j !== null && j.code === 'command-refused') { setHelp(Array.isArray(j.help) ? j.help : []); setFerr(String(j.error || '')); return }
        setFerr(j !== null && typeof j.error === 'string' ? j.error : (r.status === 0 ? kbt('kb.cp.err.offline') : 'HTTP ' + r.status))
      }
      const save = async () => {
        if (f.nom.trim().length === 0) { setFerr(kbt('kb.cp.form.noname')); return }
        setBusy(true)
        setFerr(null)
        const body = kbCpBodyOf(f, initial)
        if (initial !== null && f.nom.trim() !== initial.nom) body.renameFrom = initial.nom
        const r = await kbCpHost('/connecteurs', 'POST', body)
        setBusy(false)
        if (r.status === 200 && r.json !== null && r.json.ok === true) props.onSaved(f.nom.trim())
        else failure(r)
      }
      const runTest = async () => {
        if (f.transport === 'stdio' && f.command.trim().length === 0) { setFerr(kbt('kb.cp.cmd.none')); return }
        setTest({ busy: true })
        setFerr(null)
        const r = await kbCpHost('/connecteurs/test', 'POST', kbCpBodyOf(f, initial))
        if (r.status === 200 && r.json !== null && r.json.ok === true) setTest({ result: r.json.result, missing: r.json.missing })
        else { setTest(null); failure(r) }
      }

      const title = readOnly ? initial.nom : (isNew ? kbt('kb.cp.form.title') : kbt('kb.cp.form.edit') + ' · ' + initial.nom)
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'kb7-mname' }, title),
              h('div', { className: 'kb7-mcat' }, 'mcp__' + (f.nom.trim().length > 0 ? f.nom.trim() : '…') + '__*')),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          readOnly ? h('div', { className: 'kb7-form' },
            h('div', { className: 'kbcp-note warn' }, kbt('kb.cp.form.ro').replace('{reason}', String(initial.readOnlyReason || ''))),
            h('div', { className: 'kbcp-mtarget' }, kbCpTargetOf(initial)),
            h('div', { className: 'kb7-actions' }, h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.close'))))
          : h('div', { className: 'kb7-form' },
            !isNew && initial.source === 'skill' ? h('div', { className: 'kbcp-note warn' }, kbt('kb.cp.form.skillnote')) : null,
            h('div', null,
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-f-name' }, kbt('kb.cp.form.name')),
              h('div', { className: 'kb7-frow' },
                h('input', { className: 'kb7-finput', id: 'kbcp-f-name', value: f.nom, placeholder: 'tavily', disabled: !isNew && !renaming, onChange: (e) => up({ nom: e.target.value }), autoComplete: 'off', spellCheck: false }),
                !isNew && !renaming ? h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setRenaming(true) }, kbt('kb.cp.form.rename')) : null),
              !isNew ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.form.renamehint')) : null),
            h('div', null,
              h('label', { className: 'kb7-flabel' }, kbt('kb.cp.form.type')),
              h('div', { className: 'kb7-fseg' },
                h('button', { type: 'button', className: isHttp ? 'on' : '', 'aria-pressed': isHttp ? 'true' : 'false', onClick: () => up({ transport: 'streamable-http' }) }, kbt('kb.cp.form.http')),
                h('button', { type: 'button', className: isHttp === false ? 'on' : '', 'aria-pressed': isHttp ? 'false' : 'true', onClick: () => up({ transport: 'stdio' }) }, kbt('kb.cp.form.stdio')))),
            isHttp === true
              ? h('div', null,
                  h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-f-url' }, kbt('kb.cp.form.url')),
                  h('input', { className: 'kb7-finput', id: 'kbcp-f-url', value: f.url, placeholder: 'https://mcp.tavily.com/mcp/', onChange: (e) => up({ url: e.target.value }), autoComplete: 'off', spellCheck: false }),
                  pair('headers', kbt('kb.cp.form.headers'), 'authorization', 'Bearer $TAVILY_API_KEY'))
              : h('div', null,
                  h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-f-cmd' }, kbt('kb.cp.form.command')),
                  h('input', { className: 'kb7-finput', id: 'kbcp-f-cmd', value: f.command, placeholder: '/opt/homebrew/bin/node', onChange: (e) => { up({ command: e.target.value }); setHelp(null) }, onBlur: (e) => { const t = e.target.value.trim(); if (t.length > 0 && t.charAt(0) !== '/') helpFor(t) }, autoComplete: 'off', spellCheck: false }),
                  helpView(),
                  h('label', { className: 'kb7-flabel', style: { marginTop: 8 }, htmlFor: 'kbcp-f-args' }, kbt('kb.cp.form.args')),
                  h('input', { className: 'kb7-finput', id: 'kbcp-f-args', value: f.args, placeholder: '/path/to/server.mjs --port 3000', onChange: (e) => up({ args: e.target.value }), autoComplete: 'off', spellCheck: false }),
                  h('label', { className: 'kb7-flabel', style: { marginTop: 8 }, htmlFor: 'kbcp-f-cwd' }, kbt('kb.cp.form.cwd')),
                  h('input', { className: 'kb7-finput', id: 'kbcp-f-cwd', value: f.cwd, onChange: (e) => up({ cwd: e.target.value }), autoComplete: 'off', spellCheck: false }),
                  pair('env', kbt('kb.cp.form.env'), kbt('kb.cp.form.envname'), kbt('kb.cp.form.envvalue'))),
            h('div', { className: 'kb7-fgroup' },
              h('div', { className: 'kb7-fgrouptitle' }, kbt('kb.cp.form.secrets')),
              f.secrets.length === 0 ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.form.secretnone')) : null,
              f.secrets.map((sec, i) => h('div', { className: 'kbcp-secrow', key: 'sec' + i },
                sec.known === true ? h('code', null, sec.name) : h('input', { className: 'kb7-finput', style: { maxWidth: 210 }, value: sec.name, placeholder: kbt('kb.cp.form.secretname'), onChange: (e) => setRow('secrets', i, 'name', e.target.value), autoComplete: 'off', spellCheck: false, 'aria-label': kbt('kb.cp.form.secretname') }),
                sec.known === true && sec.replace !== true
                  ? [h('span', { key: 's', className: 'kbcp-help2' }, sec.set === true ? '● ' + kbt('kb.cp.form.secretset') : '○ ' + kbt('kb.cp.form.secretunset')),
                    h('button', { key: 'b', type: 'button', className: 'kbcp-btn', onClick: () => setRow('secrets', i, 'replace', true) }, kbt('kb.cp.form.secretreplace'))]
                  : h('input', { className: 'kb7-finput', style: { maxWidth: 260 }, type: 'password', value: sec.value, placeholder: sec.known === true ? kbt('kb.cp.form.secretnew') : kbt('kb.cp.form.secretvalue'), onChange: (e) => setRow('secrets', i, 'value', e.target.value), autoComplete: 'off', 'aria-label': kbt('kb.cp.form.secretvalue') }),
                sec.known === true ? null : h('button', { type: 'button', className: 'kbcp-btn', onClick: () => delRow('secrets', i), 'aria-label': kbt('kb.cp.dismiss') }, Icon('x', 12)))),
              h('button', { type: 'button', className: 'kbcp-btn', style: { alignSelf: 'flex-start' }, onClick: () => addRow('secrets', { name: '', value: '' }) }, Icon('plus', 12), ' ' + kbt('kb.cp.form.addrow'))),
            h('div', { className: 'kb7-fhint' }, kbt('kb.cp.form.tokenhint')),
            h('details', { className: 'kbcp-help' },
              h('summary', null, kbt('kb.cp.form.advanced')),
              h('div', { style: { marginTop: 8 } },
                h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-f-timeout' }, kbt('kb.cp.form.timeout')),
                h('input', { className: 'kb7-finput', id: 'kbcp-f-timeout', style: { maxWidth: 120 }, type: 'number', min: 1, max: 3600, placeholder: '180', value: f.timeoutS, onChange: (e) => up({ timeoutS: e.target.value }) }))),
            kbCpTestView(test),
            ferr !== null ? h('div', { className: 'kb7-ferr', role: 'alert' }, ferr) : null,
            h('div', { className: 'kb7-actions', style: { justifyContent: 'space-between' } },
              h('button', { type: 'button', className: 'kbcp-btn', disabled: busy || (test !== null && test.busy === true), onClick: runTest }, kbt('kb.cp.form.test')),
              h('div', { className: 'kb7-frow' },
                h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.form.cancel')),
                h('button', { type: 'button', className: 'kbcp-btn primary', disabled: busy || f.nom.trim().length === 0, onClick: save }, busy === true ? kbt('kb.cp.form.saving') : kbt('kb.cp.form.save')))))))
    }

    // Pasting the "mcpServers" block a server's documentation gives.
    const ImportModal = (props) => {
      const SAMPLE = '{\n  "mcpServers": {\n    "github": {\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-github"],\n      "env": { "GITHUB_TOKEN": "ghp_..." }\n    }\n  }\n}'
      const [text, setText] = React.useState('')
      const [names, setNames] = React.useState({})
      const [sel, setSel] = React.useState({})
      const [cmds, setCmds] = React.useState({})
      const [busy, setBusy] = React.useState(false)
      const [fails, setFails] = React.useState([])
      const parsed = React.useMemo(() => (text.trim().length === 0 ? null : kbCpImportParse(text)), [text])
      const roots = props.roots !== null && props.roots !== undefined ? [].concat(props.roots.base || [], props.roots.extra || []) : []
      const insideRoots = (c) => c.charAt(0) === '/' && roots.some((r) => c.indexOf(r + '/') === 0)
      // Where each command is: already allowed, a bare name the host can find, or somewhere that needs a confirmation.
      React.useEffect(() => {
        if (parsed === null || parsed.servers === undefined) return undefined
        let dead = false
        ;(async () => {
          const next = {}
          for (const sv of parsed.servers.slice(0, 30)) {
            if (sv.type !== 'stdio') continue
            if (insideRoots(sv.command)) { next[sv.source] = { state: 'ok', path: sv.command }; continue }
            if (sv.command.charAt(0) === '/') { const dir = sv.command.slice(0, sv.command.lastIndexOf('/')) || '/'; next[sv.source] = { state: 'outside', path: sv.command, dir: dir }; continue }
            const r = await kbCpHost('/connecteurs/commande?command=' + encodeURIComponent(sv.command))
            const found = r.json !== null && Array.isArray(r.json.help) ? r.json.help : []
            const good = found.find((x) => x.allowed === true)
            const other = found.find((x) => x.allowed !== true)
            next[sv.source] = good !== undefined ? { state: 'relative', path: good.path } : (other !== undefined ? { state: 'outside', path: other.path, dir: other.dir } : { state: 'notfound' })
          }
          if (dead === false) setCmds(next)
        })()
        return () => { dead = true }
      }, [text, props.roots])
      const servers = parsed !== null && parsed.servers !== undefined ? parsed.servers : []
      const nameOf2 = (sv) => (names[sv.source] !== undefined ? names[sv.source] : sv.name)
      const blockers = (sv) => {
        const out = []
        if (sv.sse === true) out.push(kbt('kb.cp.imp.sse'))
        if (sv.type === 'streamable-http' && kbCpHttpUrl(sv.url) === false) out.push(kbt('kb.cp.imp.badurl'))
        if (SERVER_NAME_RE.test(nameOf2(sv)) === false) out.push(kbt('kb.cp.form.noname'))
        const c = cmds[sv.source]
        if (sv.type === 'stdio' && (c === undefined || c.state === 'outside' || c.state === 'notfound')) out.push(c !== undefined && c.state === 'notfound' ? kbt('kb.cp.imp.notfound').replace('{cmd}', sv.command) : kbt('kb.cp.cmd.explain'))
        return out
      }
      const allow = async (sv) => {
        const c = cmds[sv.source]
        const r = await kbCpHost('/connecteurs/commande', 'POST', { dir: c.dir })
        if (r.status === 200) { if (typeof props.onRoots === 'function') props.onRoots() } else setFails([{ name: sv.name, why: r.json !== null && typeof r.json.error === 'string' ? r.json.error : 'HTTP ' + r.status }])
      }
      const doImport = async () => {
        setBusy(true)
        const bad = []
        let done = 0
        const imported = []
        for (const sv of servers) {
          if (sel[sv.source] === false || blockers(sv).length > 0) continue
          const c = cmds[sv.source]
          const { body } = kbCpImportBody(Object.assign({}, sv, { name: nameOf2(sv) }), sv.type === 'stdio' && c !== undefined ? c.path : undefined)
          const r = await kbCpHost('/connecteurs', 'POST', body)
          if (r.status === 200 && r.json !== null && r.json.ok === true) { done += 1; imported.push(body.nom) }
          else bad.push({ name: body.nom, why: r.json !== null && typeof r.json.error === 'string' ? r.json.error : 'HTTP ' + r.status })
        }
        setBusy(false)
        setFails(bad)
        if (bad.length === 0) props.onDone(done, imported)
        else if (done > 0 && typeof props.onChanged === 'function') props.onChanged(imported)
      }
      const exists = (sv) => (props.existing || []).indexOf(nameOf2(sv)) >= 0
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 620 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kb.cp.imp.title'), onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'kb7-mname' }, kbt('kb.cp.imp.title')), h('div', { className: 'kb7-mcat' }, kbt('kb.cp.imp.sub'))),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            h('div', null,
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-imp-json' }, kbt('kb.cp.imp.label')),
              h('textarea', { className: 'kbcp-textarea', id: 'kbcp-imp-json', value: text, placeholder: SAMPLE, spellCheck: false, onChange: (e) => { setText(e.target.value); setFails([]) } })),
            parsed !== null && parsed.error === 'json' ? h('div', { className: 'kbcp-note bad' }, kbt('kb.cp.imp.invalid').replace('{why}', parsed.why)) : null,
            parsed !== null && parsed.error === 'nomap' ? h('div', { className: 'kbcp-note bad' }, kbt('kb.cp.imp.nomap')) : null,
            parsed !== null && parsed.error === 'nocmd' ? h('div', { className: 'kbcp-note bad' }, kbt('kb.cp.imp.nocmd')) : null,
            servers.length > 0 ? h('div', { className: 'kbcp-found' }, servers.map((sv) => {
              const bl = blockers(sv)
              const c = cmds[sv.source]
              const imported = kbCpImportBody(Object.assign({}, sv, { name: nameOf2(sv) }), sv.type === 'stdio' && c !== undefined ? c.path : undefined)
              const checked = bl.length === 0 && sel[sv.source] !== false
              return h('div', { className: 'kbcp-fitem', key: sv.source },
                h('div', { className: 'kbcp-ftop' },
                  h('label', null, h('input', { type: 'checkbox', checked: checked, disabled: bl.length > 0, onChange: (e) => setSel((prev) => Object.assign({}, prev, { [sv.source]: e.target.checked })) }), ' ',
                    h('input', { className: 'kb7-finput', style: { maxWidth: 200, height: 28 }, value: nameOf2(sv), onChange: (e) => setNames((prev) => Object.assign({}, prev, { [sv.source]: e.target.value })), autoComplete: 'off', spellCheck: false, 'aria-label': kbt('kb.cp.form.name') })),
                  h('span', { className: 'kb7-cxtype' + (sv.type === 'streamable-http' ? ' http' : '') }, sv.type === 'streamable-http' ? 'http' : 'stdio'),
                  c !== undefined && c.state === 'outside' ? h('button', { type: 'button', className: 'kbcp-btn', onClick: () => allow(sv) }, kbt('kb.cp.imp.allow').replace('{dir}', c.dir)) : null),
                h('ul', null,
                  nameOf2(sv) !== sv.source ? h('li', { className: 'kbcp-good' }, kbt('kb.cp.imp.badname').replace('{name}', nameOf2(sv))) : null,
                  c !== undefined && c.state === 'relative' ? h('li', { className: 'kbcp-good' }, kbt('kb.cp.imp.relative').replace('{cmd}', sv.command).replace('{path}', c.path)) : null,
                  imported.notes.map((n, i) => h('li', { className: 'kbcp-good', key: 'n' + i }, kbt('kb.cp.imp.secret').replace('{what}', n.what).replace('{name}', n.name))),
                  exists(sv) ? h('li', { className: 'kbcp-warnl' }, kbt('kb.cp.imp.exists')) : null,
                  bl.map((t, i) => h('li', { className: 'kbcp-badl', key: 'b' + i }, t))))
            })) : null,
            fails.length > 0 ? h('div', { className: 'kbcp-note bad', role: 'alert' }, fails.map((x, i) => h('div', { key: i }, kbt('kb.cp.imp.failed').replace('{name}', x.name).replace('{why}', x.why)))) : null,
            h('div', { className: 'kb7-actions', style: { justifyContent: 'space-between' } },
              h('span', { className: 'kbcp-help2', style: { flex: 1 } }, kbt('kb.cp.imp.hint')),
              h('div', { className: 'kb7-frow' },
                h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.form.cancel')),
                h('button', { type: 'button', className: 'kbcp-btn primary', disabled: busy || servers.length === 0 || servers.every((sv) => blockers(sv).length > 0 || sel[sv.source] === false), onClick: doImport }, kbt('kb.cp.imp.go')))))))
    }

    // ── API from an OpenAPI spec, and Add with AI ───────────────────────────────────────────────────────────
    // The host (openapi.mjs) reads the spec, keeps the key privately and registers one native tool per chosen operation. The page
    // only collects the address, the key and the choice, and shows the saved APIs next to the MCP servers.
    const KB_CP_NAME_RE = /^[a-z0-9][a-z0-9-]{1,30}$/
    const kbCpApiName = (title) => String(title === null || title === undefined ? '' : title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 31).replace(/-+$/, '')
    const kbCpApiErr = (word) => {
      const k = 'kb.cp.api.err.' + String(word)
      return STR[k] !== undefined ? kbt(k) : kbt('kb.cp.api.err.other').replace('{code}', word === undefined || word === null ? '?' : String(word))
    }
    // ── Apps without an API, shown once (owner, 2026-12-26) ──────────────────────────────────────
    // The window that starts a lesson, the cards of the kept apps and their sheet. The work is the vault's (kybernos-vault/hands-ops-learn.mjs, routes /kybernos-vault/learn/);
    // the lesson itself is a tab beside a chat (kybernos-plugin, 25e-app-lesson.js), opened by the event `kb-learn-app`. Without the vault nothing of this is offered.
    const kbLnCall = async (name, body) => {
      let r
      try { r = body === undefined ? await fetch('/kybernos-vault/learn/' + name, { credentials: 'same-origin' }) : await fetch('/kybernos-vault/learn/' + name, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) } catch (e) { return { ok: false, error: 'offline' } }
      try { const j = await r.json(); if (j !== null && typeof j === 'object' && typeof j.ok === 'boolean') return j } catch (e) { /* not the vault's answer */ }
      return { ok: false, error: r.status === 404 ? 'absent' : 'error' }
    }
    const kbLnErr = (code) => (STR['kb.cp.ln.err.' + code] !== undefined ? kbt('kb.cp.ln.err.' + code) : kbt('kb.cp.ln.err.other'))
    /** What the person typed, as an address: « indy.fr » is https://indy.fr. */
    const kbLnUrl = (v) => { const t = String(v || '').trim(); if (t === '' || /\s/.test(t)) return null; try { const u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); return u.hostname.includes('.') || u.hostname === 'localhost' ? u.href : null } catch (e) { return null } }
    /** The app of the catalogue this address belongs to: the name of the site is its slug (www.notion.so is « notion »). */
    const kbLnKnown = (url, apps) => { const p = new URL(url).hostname.split('.'); const site = p.length > 1 ? p[p.length - 2] : ''; return site.length < 3 ? undefined : apps.find((a) => a.s === site) }
    const kbLnTeach = (detail) => window.dispatchEvent(new CustomEvent('kb-learn-app', { detail: detail }))
    const kbLnTile = (name, size) => h('span', { className: 'kbla-tile', 'aria-hidden': 'true', style: { width: size, height: size, fontSize: Math.round(size * 0.42) } }, String(name || '?').charAt(0).toUpperCase())
    const kbLnChanged = (a) => a.actions.some((x) => x.state === 'changed')
    const kbLnDate = (at) => { try { return new Date(at).toLocaleString(kbt('kb.cp.ln.locale'), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) } catch (e) { return '' } }

    /** The window « Teach Kaby an app »: an address, what the site offers of itself, then the gesture. */
    const LearnModal = (props) => {
      useLnEscape(props.onClose)
      const [url, setUrl] = React.useState(props.url || '')
      const [seen, setSeen] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState(null)
      const [ok, setOk] = React.useState(false)
      const [native, setNative] = React.useState(false)
      const alive = React.useRef(true)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      const known = seen !== null ? seen.known : undefined
      const look = async () => {
        const u = kbLnUrl(url)
        if (u === null) { setErr(kbLnErr('bad_url')); return }
        setErr(null); setOk(false); setNative(false)
        const k = kbLnKnown(u, props.apps)
        if (k !== undefined) { setSeen({ known: k }); return }
        setBusy(true); setSeen(null)
        const r = await kbLnCall('look', { url: u })
        if (!alive.current) return
        setBusy(false)
        if (r.ok !== true) { setErr(kbLnErr(r.error)); return }
        setSeen(r)
      }
      const risk = seen !== null && known === undefined && seen.terms.forbids === true
      const go = () => { props.onClose(); kbLnTeach({ url: seen.url, right: risk ? 'risk' : 'own', name: seen.title || undefined }) }
      const way = (cls, icon, title, text) => h('div', { className: 'kbla-way ' + cls }, Icon(icon, 16), h('b', null, title), h('p', null, text))
      const btn = (label, onClick, primary, more) => h('button', Object.assign({ type: 'button', className: 'kbcp-btn' + (primary ? ' primary' : ''), onClick: onClick }, more), label)
      let body = null
      if (native) body = [h('div', { key: 'n', className: 'kbla-ways' }, way('go', 'check', kbt('kb.cp.ln.native.t'), kbt('kb.cp.ln.native.d'))),
        h('div', { key: 'a', className: 'kb7-actions kbla-end' }, btn(kbt('kb.cp.ln.native.go'), () => { props.onClose(); window.dispatchEvent(new CustomEvent('kb-open-chat-text', { detail: { text: kbt('kb.cp.ln.native.text') } })) }, true))]
      else if (known !== undefined) body = [h('div', { key: 'n', className: 'kbla-ways' }, way('go', 'check', kbt('kb.cp.ln.known.t').replace('{app}', known.n), kbt('kb.cp.ln.known.d'))),
        h('div', { key: 'a', className: 'kb7-actions kbla-end' }, btn(kbt('kb.cp.needConnect').replace('{app}', known.n), () => { props.onClose(); props.openApp(known) }, true, { 'data-kb': 'learn-known' }))]
      else if (seen !== null) body = [
        h('div', { key: 'w', className: 'kbla-ways', 'data-kb': 'learn-ways' },
          seen.api ? way('go', 'check', kbt('kb.cp.ln.api.t'), kbt('kb.cp.ln.api.yes')) : way('no', 'x', kbt('kb.cp.ln.api.t'), kbt('kb.cp.ln.api.no')),
          way('', 'info', kbt('kb.cp.ln.file.t'), kbt('kb.cp.ln.file.d')),
          risk ? way('warn', 'info', kbt('kb.cp.ln.show.t'), kbt('kb.cp.ln.show.risk')) : way(seen.api ? '' : 'go', 'eye', kbt('kb.cp.ln.show.t'), kbt(seen.terms.found ? 'kb.cp.ln.show.fine' : 'kb.cp.ln.show.unknown'))),
        risk ? h('blockquote', { key: 'q', className: 'kbla-quote' }, seen.terms.quote, h('a', { href: seen.terms.url, target: '_blank', rel: 'noreferrer' }, kbt('kb.cp.ln.terms'))) : null,
        h('label', { key: 'c', className: 'kbla-check' }, h('input', { type: 'checkbox', checked: ok, 'data-kb': 'learn-right', onChange: (e) => setOk(e.target.checked) }), h('span', null, kbt(risk ? 'kb.cp.ln.right.risk' : 'kb.cp.ln.right.own'))),
        h('div', { key: 'a', className: 'kb7-actions kbla-end' },
          seen.api ? btn(kbt('kb.cp.ln.api.go'), () => { props.onClose(); props.openApi(seen.api) }, false) : null,
          btn(kbt('kb.cp.ln.go'), go, true, { disabled: !ok, 'data-kb': 'learn-go' }))]
      else body = [h('div', { key: 'h', className: 'kbcp-help2' }, kbt('kb.cp.ln.first')), h('button', { key: 'b', type: 'button', className: 'kbla-link', onClick: () => { setNative(true); setErr(null) } }, kbt('kb.cp.ln.native'))]
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 560 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kb.cp.ln.title'), 'data-kb': 'learn-modal', onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'kb7-mname' }, kbt('kb.cp.ln.title')), h('div', { className: 'kb7-mcat' }, kbt('kb.cp.ln.sub'))),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            h('form', { onSubmit: (e) => { e.preventDefault(); if (!busy) look() } },
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-ln-url' }, kbt('kb.cp.ln.url')),
              h('div', { className: 'kb7-frow' },
                h('input', { className: 'kb7-finput', id: 'kbcp-ln-url', value: url, placeholder: 'app.example.com', spellCheck: false, autoComplete: 'off', autoFocus: true, onChange: (e) => { setUrl(e.target.value); setSeen(null); setErr(null) } }),
                h('button', { type: 'submit', className: 'kbcp-btn' + (seen === null ? ' primary' : ''), disabled: busy || url.trim() === '', 'data-kb': 'learn-look' }, kbt(busy ? 'kb.cp.ln.looking' : 'kb.cp.ln.look')))),
            err !== null ? h('div', { className: 'kbcp-note bad', role: 'alert' }, err) : null,
            busy ? h('div', { className: 'kbcp-help2', role: 'status' }, kbt('kb.cp.ln.lookingd')) : body)))
    }

    /** A kept app, among the connected ones. */
    const LearnCard = (props) => {
      const a = props.app
      const changed = kbLnChanged(a)
      return h('button', { type: 'button', className: 'kb7-card', 'data-kb': 'learned-card', onClick: props.open },
        h('div', { className: 'kb7-lr' }, kbLnTile(a.name, 42), h('div', { style: { minWidth: 0 } }, h('div', { className: 'kb7-name' }, a.name), h('div', { className: 'kb7-cat' }, a.host))),
        h('div', { className: 'kb7-desc' }, changed ? kbt('kb.cp.ln.card.changed') : a.actions.filter((x) => x.on).map((x) => x.name).join(', ') || kbt('kb.cp.ln.card.none')),
        h('div', { className: 'kb7-foot' }, h('span', { className: 'kb7-pill' + (changed ? ' pend' : '') }, kbt(changed ? 'kb.cp.ln.review' : 'kb.cp.connected')), h('span', { className: 'kbla-tag' }, Icon('eye', 13), kbt('kb.cp.ln.tag'))))
    }

    /** Escape closes a window of the taught apps, wherever the focus is: a button that greys out during a try drops it on the page. */
    const useLnEscape = (close) => {
      const last = React.useRef(close)
      last.current = close
      React.useEffect(() => {
        const key = (e) => { if (e.key === 'Escape' && e.defaultPrevented !== true) last.current() }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
      }, [])
    }

    /** The answer of a try. */
    const LearnResult = (props) => {
      const r = props.result
      if (r.dry === true) return h('div', { className: 'kbcp-note ok', role: 'status' }, kbt('kb.cp.ln.dry'))
      if (r.file) return h('div', { className: 'kbcp-note ok', role: 'status' }, kbt('kb.cp.ln.filegot') + r.file.name)
      if (Array.isArray(r.rows) !== true) return h('pre', { className: 'kbla-text' }, r.text || kbt('kb.cp.ln.empty'))
      if (r.rows.length === 0) return h('div', { className: 'kbcp-note', role: 'status' }, kbt('kb.cp.ln.empty'))
      const cols = Object.keys(r.rows[0]).slice(0, 8)
      return h('div', { className: 'kbla-scroll' }, h('table', null, h('thead', null, h('tr', null, cols.map((c) => h('th', { key: c }, c)))),
        h('tbody', null, r.rows.slice(0, 8).map((x, i) => h('tr', { key: i }, cols.map((c) => h('td', { key: c }, x[c] === null || x[c] === undefined ? '' : String(x[c]))))))))
    }

    /** The sheet of a kept app: its actions, its rules, its uses, who may use it. */
    const LearnSheet = (props) => {
      useLnEscape(props.onClose)
      const a = props.app
      const [tab, setTab] = React.useState('actions')
      const [err, setErr] = React.useState(null)
      const [tryOf, setTryOf] = React.useState(null) // { action, args, busy, result }
      const [rep, setRep] = React.useState(null) // { action, busy, draft, result }
      const [uses, setUses] = React.useState(null)
      const [teams, setTeams] = React.useState([])
      const [del, setDel] = React.useState(false)
      const alive = React.useRef(true)
      const repairing = React.useRef(false)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false; if (repairing.current) kbLnCall('stop', {}) } }, [])
      React.useEffect(() => {
        if (tab === 'uses') kbLnCall('uses?app=' + encodeURIComponent(a.id)).then((r) => { if (alive.current) { if (r.ok === true) setUses(r.uses); else setErr(kbLnErr(r.error)) } })
        if (tab === 'access') fetch('/kybernos-vault/scopes', { credentials: 'same-origin' }).then((r) => r.json()).then((r) => { if (alive.current && Array.isArray(r.teams)) setTeams(r.teams) }).catch(() => {})
      }, [tab])
      const call = async (name, body) => { setErr(null); const r = await kbLnCall(name, body); if (alive.current && r.ok !== true && !(name === 'run' && r.error === 'changed')) setErr(kbLnErr(r.error)); return r } // a changed app is told on its action
      const set = async (patch) => { const r = await call('set', Object.assign({ app: a.id }, patch)); if (r.ok === true) props.changed(r.app) }
      const show = (x) => { props.onClose(); kbLnTeach(Object.assign({ url: a.url, right: a.right.kind, name: a.name, appId: a.id }, x !== undefined ? { actionId: x.id, goal: x.name } : {})) }
      const attempt = async () => {
        const t = tryOf
        setTryOf(Object.assign({}, t, { busy: true, result: null }))
        const args = {}
        for (const k of Object.keys(t.args)) if (t.args[k] !== '') args[k] = t.args[k]
        const r = await call('run', { app: a.id, action: t.action, args: args })
        if (alive.current) setTryOf((c) => (c === null || c.action !== t.action ? c : Object.assign({}, c, { busy: false, result: r.ok === true ? r.result || r : null })))
        props.reload()
      }
      const repair = async (x) => {
        setTryOf(null); setRep({ action: x.id, busy: true })
        const r = await call('repair', { app: a.id, action: x.id })
        if (r.ok !== true) { if (alive.current) setRep({ action: x.id, failed: true }); return }
        repairing.current = true
        if (alive.current) setRep({ action: x.id, draft: r.draft, values: {}, result: null }); else kbLnCall('stop', {})
      }
      const tryRepair = async () => {
        const values = Object.fromEntries(Object.entries(rep.values).filter((v) => v[1] !== ''))
        setRep(Object.assign({}, rep, { trying: true, result: null }))
        const t = await call('try', { values: values })
        if (alive.current) setRep((c) => (c === null ? c : Object.assign({}, c, { trying: false, result: t.ok === true ? t.result : null })))
      }
      const keepRepair = async () => { const r = await call('keep', {}); if (r.ok === true) { repairing.current = false; props.changed(r.app); setRep(null) } }
      const btn = (label, onClick, primary, more) => h('button', Object.assign({ type: 'button', className: 'kbcp-btn' + (primary ? ' primary' : ''), onClick: onClick }, more), label)
      const sw = (on, label, onClick) => h('button', { type: 'button', className: 'kbcp-switch', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label, onClick: onClick })
      const row = (key, title, text, right, extra) => h('div', { className: 'kbla-row', key: key }, h('div', null, h('b', null, title), extra || null, text ? h('p', null, text) : null), right)
      const field = (id, f, values, on) => h('label', { key: id }, h('span', { className: 'kb7-flabel' }, f.label), h('input', { className: 'kb7-finput', type: f.type === 'number' ? 'number' : 'text', step: 'any', value: values[id] || '', placeholder: f.like ? kbt('kb.cp.ln.like') + f.like.replace('YYYY', kbt('kb.cp.ln.like.y')).replace('DD', kbt('kb.cp.ln.like.d')) : undefined, onChange: (e) => on(e.target.value) }))
      const actionRow = (x) => h('div', { key: x.id, className: 'kbla-act', 'data-kb': 'learned-action' },
        row('r', x.name, x.description, [
          x.state === 'screen' ? null : h('button', { key: 't', type: 'button', className: 'kbcp-btn', 'data-kb': 'learned-try', onClick: () => setTryOf(tryOf !== null && tryOf.action === x.id ? null : { action: x.id, args: {}, busy: false, result: null }) }, kbt('kb.cp.ln.try')),
          h('button', { key: 's', type: 'button', className: 'kbcp-btn', onClick: () => show(x) }, kbt('kb.cp.ln.reshow')),
          h(React.Fragment, { key: 'w' }, sw(x.on, x.name, () => set({ action: x.id, on: !x.on })))],
        h('span', { className: 'kbla-kind' }, kbt(x.write ? 'kb.cp.ln.write' : 'kb.cp.ln.read'))),
        x.state === 'screen' ? h('p', { className: 'kbcp-help2' }, kbt('kb.cp.ln.screen')) : null,
        x.state === 'changed' && rep === null ? h('div', { className: 'kbcp-note warn', 'data-kb': 'learned-changed' }, kbt('kb.cp.ln.changed').replace('{date}', kbLnDate(x.stateAt)),
          h('div', { className: 'kb7-actions' }, x.write ? null : btn(kbt('kb.cp.ln.relearn'), () => repair(x), true, { 'data-kb': 'learned-repair' }), btn(kbt('kb.cp.ln.showself'), () => show(x), x.write))) : null,
        rep !== null && rep.action === x.id ? h('div', { className: 'kbcp-note', role: 'status', 'data-kb': 'learned-repairing' },
          rep.busy ? kbt('kb.cp.ln.relearning') : rep.failed ? h(React.Fragment, null, kbt('kb.cp.ln.notfound'), h('div', { className: 'kb7-actions' }, btn(kbt('kb.cp.ln.showself'), () => show(x), true), btn(kbt('kb.cp.close'), () => setRep(null)))) : h(React.Fragment, null,
            h('p', null, kbt('kb.cp.ln.found')),
            rep.draft.compare ? h('ul', { className: 'kbla-cmp' }, [['same', rep.draft.compare.same], ['added', rep.draft.compare.added], ['lost', rep.draft.compare.lost]].filter((c) => c[1].length > 0).map((c) => h('li', { key: c[0], className: c[0] }, kbt('kb.cp.ln.cmp.' + c[0]), c[1].join(', ')))) : null,
            rep.result === null ? h('form', { className: 'kbla-try', onSubmit: (e) => { e.preventDefault(); tryRepair() } },
              rep.draft.fields.filter((f) => f.free).map((f) => field(f.id, f, rep.values, (v) => setRep((c) => Object.assign({}, c, { values: Object.assign({}, c.values, { [f.id]: v }) })))),
              h('button', { type: 'submit', className: 'kbcp-btn primary', disabled: rep.trying === true, 'data-kb': 'learned-retry' }, kbt(rep.trying ? 'kb.cp.ln.trying' : 'kb.cp.ln.try'))) : h(LearnResult, { result: rep.result }),
            h('div', { className: 'kb7-actions' }, rep.result !== null ? btn(kbt('kb.cp.ln.usenew'), keepRepair, true, { 'data-kb': 'learned-usenew' }) : null, btn(kbt('kb.cp.ln.showself'), () => show(x)), btn(kbt('kb.cp.form.cancel'), () => { repairing.current = false; kbLnCall('stop', {}); setRep(null) })))) : null,
        x.hasPrevious === true && x.state === 'ok' ? h('button', { type: 'button', className: 'kbla-link', onClick: () => set({ action: x.id, restore: true }) }, kbt('kb.cp.ln.restore')) : null,
        tryOf !== null && tryOf.action === x.id ? h('form', { className: 'kbla-try', onSubmit: (e) => { e.preventDefault(); attempt() } },
          x.args.map((g) => field(g.name, g, tryOf.args, (v) => setTryOf((c) => Object.assign({}, c, { args: Object.assign({}, c.args, { [g.name]: v }) })))),
          h('button', { type: 'submit', className: 'kbcp-btn primary', disabled: tryOf.busy, 'data-kb': 'learned-run' }, kbt(tryOf.busy ? 'kb.cp.ln.trying' : x.write ? 'kb.cp.ln.trydry' : 'kb.cp.ln.try')),
          tryOf.result ? h(LearnResult, { result: tryOf.result }) : null) : null)
      const writes = a.actions.filter((x) => x.write)
      const numbers = a.actions.flatMap((x) => x.args.filter((g) => g.type === 'number').map((g) => ({ x: x, g: g })))
      const access = Array.isArray(a.access) ? a.access : []
      const grant = (g) => { const n = access.indexOf(g) >= 0 ? access.filter((y) => y !== g) : access.concat([g]); if (n.length > 0) set({ access: n }); else setErr(kbt('kb.cp.ln.acc.one')) }
      const allTeams = teams.concat(access.filter((g) => g.indexOf('team:') === 0 && teams.every((t) => 'team:' + t.id !== g)).map((g) => ({ id: g.slice(5), name: g.slice(5) })))
      const body = tab === 'actions' ? [a.actions.map(actionRow), h('div', { key: 'm', className: 'kb7-actions kbla-end' }, btn(kbt('kb.cp.ln.more'), () => show(), true, { 'data-kb': 'learned-more' }))]
        : tab === 'rules' ? [
          row('w', kbt('kb.cp.ln.rule.write'), kbt(writes.length > 0 ? 'kb.cp.ln.rule.writed' : 'kb.cp.ln.rule.writenone'), h('span', { className: 'kbla-kind' }, kbt('kb.cp.ln.rule.always'))),
          numbers.map((n) => row(n.x.id + n.g.name, kbt('kb.cp.ln.rule.max').replace('{arg}', n.g.label), n.x.name, h('input', { className: 'kb7-finput kbla-num', type: 'number', placeholder: kbt('kb.cp.ln.rule.nolimit'), 'aria-label': kbt('kb.cp.ln.rule.max').replace('{arg}', n.g.label), defaultValue: n.g.max === undefined || n.g.max === null ? '' : n.g.max, onBlur: (e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== (n.g.max === undefined ? null : n.g.max)) set({ action: n.x.id, limits: { [n.g.name]: v } }) } }))),
          row('u', kbt('kb.cp.ln.rule.auto'), kbt('kb.cp.ln.rule.autod'), sw(a.unattended, kbt('kb.cp.ln.rule.auto'), () => set({ unattended: !a.unattended })))]
          : tab === 'uses' ? (uses === null ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.loading')) : uses.length === 0 ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.ln.uses.none')) : uses.map((u, i) => row(i, u.name, u.by === 'try' ? kbt('kb.cp.ln.uses.try') : u.by === 'automation' ? kbt('kb.cp.ln.uses.auto') : u.chat || kbt('kb.cp.ln.uses.chat'), h('span', { className: 'kbla-when' }, u.result === 'ok' ? kbt('kb.cp.ln.uses.ok') : u.code ? kbLnErr(u.code) : kbt('kb.cp.ln.uses.ko'), h('small', null, kbLnDate(u.at))))))
            : [
              row('c', kbt('kb.cp.ln.acc.chats'), null, sw(access.indexOf('chats') >= 0, kbt('kb.cp.ln.acc.chats'), () => grant('chats'))),
              allTeams.map((t) => row(t.id, kbt('kb.cp.ln.acc.team') + t.name, null, sw(access.indexOf('team:' + t.id) >= 0, t.name, () => grant('team:' + t.id)))),
              row('s', kbt('kb.cp.ln.acc.conn'), kbt('kb.cp.ln.acc.connd')),
              row('r', kbt('kb.cp.ln.acc.right'), kbt(a.right.kind === 'risk' ? 'kb.cp.ln.acc.risk' : 'kb.cp.ln.acc.own').replace('{date}', kbLnDate(a.right.at))),
              h('div', { key: 'd', className: 'kb7-actions kbla-end' }, del ? h('span', { className: 'kbcp-help2', style: { flex: 1 } }, kbt('kb.cp.ln.delsure')) : null,
                del ? btn(kbt('kb.cp.form.cancel'), () => setDel(false)) : null,
                btn(kbt(del ? 'kb.cp.ln.delyes' : 'kb.cp.ln.del'), async () => { if (!del) { setDel(true); return } const r = await call('remove', { app: a.id }); if (r.ok === true) { props.onClose(); props.reload() } }, del, { 'data-kb': 'learned-remove' }))]
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 680 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': a.name, 'data-kb': 'learned-sheet', onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' }, kbLnTile(a.name, 44),
            h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'kb7-mname' }, a.name), h('div', { className: 'kb7-mcat' }, a.host)),
            h('button', { type: 'button', className: 'kbcp-btn', autoFocus: true, onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kbla-tabs', role: 'tablist' }, ['actions', 'rules', 'uses', 'access'].map((t) => h('button', { key: t, type: 'button', role: 'tab', 'aria-selected': tab === t ? 'true' : 'false', 'data-kb': 'learned-tab-' + t, onClick: () => { setTab(t); setErr(null) } }, kbt('kb.cp.ln.tab.' + t)))),
          h('div', { className: 'kb7-form' }, err !== null ? h('div', { className: 'kbcp-note bad', role: 'alert' }, err) : null, body)))
    }

    const ApiModal = (props) => {
      const [step, setStep] = React.useState(1)
      const [url, setUrl] = React.useState(props.url || '')
      const [authType, setAuthType] = React.useState('bearer')
      const [authName, setAuthName] = React.useState('')
      const [key, setKey] = React.useState('')
      const [spec, setSpec] = React.useState(null)
      const [chosen, setChosen] = React.useState({})
      const [name, setName] = React.useState('')
      const [base, setBase] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState(null)
      const auth = () => (authType === 'header' || authType === 'query' ? { type: authType, name: authName.trim() } : { type: authType })
      const ops = spec !== null && Array.isArray(spec.operations) ? spec.operations : []
      const picked = ops.filter((o) => chosen[o.id] === true).map((o) => o.id)
      const read = async () => {
        setBusy(true); setErr(null)
        const r = await kbCpHost('/openapi', 'POST', { action: 'read', url: url.trim(), auth: auth() })
        setBusy(false)
        if (r.status !== 200 || r.json === null || r.json.ok !== true) { setErr(kbCpApiErr(r.json !== null ? r.json.error : 'network')); return }
        const list = Array.isArray(r.json.operations) ? r.json.operations : []
        const init = {}
        let n = 0
        for (const o of list) if (o.write !== true && n < 100) { init[o.id] = true; n += 1 }
        setSpec(r.json); setChosen(init); setName(kbCpApiName(r.json.title)); setBase(typeof r.json.baseUrl === 'string' ? r.json.baseUrl : ''); setStep(2)
      }
      const add = async () => {
        if (KB_CP_NAME_RE.test(name) !== true) { setErr(kbCpApiErr('bad_name')); return }
        setBusy(true); setErr(null)
        const r = await kbCpHost('/openapi', 'POST', { action: 'add', name: name, url: url.trim(), baseUrl: base.trim(), auth: auth(), key: key.trim(), operations: picked })
        setBusy(false)
        if (r.status !== 200 || r.json === null || r.json.ok !== true) { setErr(kbCpApiErr(r.json !== null ? r.json.error : 'network')); return }
        props.onDone(Array.isArray(r.json.tools) ? r.json.tools.length : picked.length)
      }
      const setAll = (reads) => { const n = {}; let c = 0; if (reads) for (const o of ops) if (o.write !== true && c < 100) { n[o.id] = true; c += 1 } setChosen(n) }
      const needName = authType === 'header' || authType === 'query'
      const step1 = [
        h('div', { key: 'u' },
          h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-api-url' }, kbt('kb.cp.api.url')),
          h('input', { className: 'kb7-finput', id: 'kbcp-api-url', value: url, placeholder: 'https://api.example.com/openapi.json', spellCheck: false, autoFocus: true, onChange: (e) => { setUrl(e.target.value); setErr(null) } })),
        h('div', { key: 'a', className: 'kb7-frow' },
          h('div', { style: { flex: 1 } },
            h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-api-auth' }, kbt('kb.cp.api.auth')),
            h('select', { className: 'kb7-finput', id: 'kbcp-api-auth', value: authType, onChange: (e) => setAuthType(e.target.value) },
              ['bearer', 'header', 'query', 'basic', 'none'].map((t) => h('option', { key: t, value: t }, kbt('kb.cp.api.auth.' + t))))),
          needName ? h('div', { style: { flex: 1 } },
            h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-api-authname' }, kbt('kb.cp.api.authname')),
            h('input', { className: 'kb7-finput', id: 'kbcp-api-authname', value: authName, placeholder: authType === 'header' ? 'X-API-Key' : 'api_key', spellCheck: false, onChange: (e) => setAuthName(e.target.value) })) : null),
        authType === 'none' ? null : h('div', { key: 'k' },
          h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-api-key' }, kbt('kb.cp.api.key')),
          h('input', { className: 'kb7-finput', id: 'kbcp-api-key', type: 'password', autoComplete: 'off', value: key, onChange: (e) => setKey(e.target.value) })),
        h('div', { key: 'n', className: 'kbcp-help2' }, kbt('kb.cp.api.keynote')),
      ]
      const step2 = [
        h('div', { key: 'nm', className: 'kb7-frow' },
          h('div', { style: { flex: 1 } },
            h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-api-name' }, kbt('kb.cp.api.name')),
            h('input', { className: 'kb7-finput', id: 'kbcp-api-name', value: name, spellCheck: false, onChange: (e) => { setName(e.target.value); setErr(null) } })),
          h('div', { style: { flex: 2 } },
            h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-api-base' }, kbt('kb.cp.api.base')),
            h('input', { className: 'kb7-finput', id: 'kbcp-api-base', value: base, spellCheck: false, onChange: (e) => setBase(e.target.value) }))),
        h('div', { key: 'hd', className: 'kb7-frow', style: { alignItems: 'center' } },
          h('span', { className: 'kb7-flabel', style: { flex: 1, margin: 0 } }, kbtN('kb.cp.api.ops', spec !== null ? spec.total : 0)),
          h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setAll(true) }, kbt('kb.cp.api.reads')),
          h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setAll(false) }, kbt('kb.cp.api.none'))),
        h('div', { key: 'ops', className: 'kbcp-ops', 'data-kb': 'api-ops' }, ops.map((o) =>
          h('label', { className: 'kbcp-op', key: o.id },
            h('input', { type: 'checkbox', checked: chosen[o.id] === true, onChange: (e) => { const on = e.target.checked; setChosen((prev) => Object.assign({}, prev, { [o.id]: on })) } }),
            h('span', { className: 'kbcp-meth' + (o.method === 'GET' ? '' : (o.method === 'DELETE' ? ' d' : ' w')) }, o.method),
            h('code', { title: o.path }, o.path),
            h('small', null, o.summary)))),
        h('div', { key: 'wn', className: 'kbcp-help2' }, kbt('kb.cp.api.writenote')),
      ]
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 680 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kb.cp.api.title'), 'data-kb': 'api-modal', onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'kb7-mname' }, step === 2 && spec !== null ? spec.title : kbt('kb.cp.api.title')),
              h('div', { className: 'kb7-mcat' }, kbt(step === 1 ? 'kb.cp.api.step1' : 'kb.cp.api.step2'))),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            step === 1 ? step1 : step2,
            err !== null ? h('div', { className: 'kbcp-note bad', role: 'alert' }, err) : null,
            h('div', { className: 'kb7-actions', style: { justifyContent: 'flex-end' } },
              step === 2 ? h('button', { type: 'button', className: 'kbcp-btn', disabled: busy, onClick: () => { setStep(1); setErr(null) } }, kbt('kb.cp.api.back')) : h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.form.cancel')),
              step === 1
                ? h('button', { type: 'button', className: 'kbcp-btn primary', 'data-act': 'api-read', disabled: busy || url.trim() === '' || (needName && authName.trim() === ''), onClick: read }, busy ? kbt('kb.cp.api.reading') : kbt('kb.cp.api.read'))
                : h('button', { type: 'button', className: 'kbcp-btn primary', 'data-act': 'api-add', disabled: busy || picked.length === 0 || name === '', onClick: add }, busy ? kbt('kb.cp.api.adding') : kbtN('kb.cp.api.add', picked.length))))))
    }

    /** The saved API connectors, in the MCP servers tab: same rows, an « API » tag, a test that only ever runs a read, and remove. */
    const ApiList = (props) => {
      const [tests, setTests] = React.useState({})
      const [confirmDel, setConfirmDel] = React.useState(null)
      const setTest = (nom, v) => setTests((prev) => Object.assign({}, prev, { [nom]: v }))
      const runTest = async (it) => {
        const op = it.operations.find((o) => o.method === 'GET' && o.write !== true && /\{[^}]+\}/.test(o.path) === false)
        if (op === undefined) { setTest(it.name, { bad: true, text: kbt('kb.cp.api.notest') }); return }
        setTest(it.name, { busy: true })
        const r = await kbCpHost('/openapi', 'POST', { action: 'test', name: it.name, operationId: op.id, args: {} })
        if (r.status === 200 && r.json !== null && r.json.ok === true && r.json.reached === true) setTest(it.name, { text: kbt('kb.cp.api.reached').replace('{status}', String(r.json.status)) })
        else setTest(it.name, { bad: true, text: kbt('kb.cp.api.unreached').replace('{why}', r.json !== null && typeof r.json.text === 'string' && r.json.text !== '' ? r.json.text.split('\n')[0].slice(0, 160) : kbCpApiErr(r.json !== null ? r.json.error : 'network')) })
      }
      const remove = async (it) => {
        setConfirmDel(null)
        await kbCpHost('/openapi', 'POST', { action: 'remove', name: it.name })
        props.reload()
      }
      return h('div', { className: 'kbcp-mlist' + (props.view === 'cards' ? ' cards' : ''), 'data-kb': 'api-list', style: { marginTop: 12 } }, props.items.map((it) => {
        const t = tests[it.name]
        return h('div', { className: 'kbcp-mrow', key: it.name, 'data-kb-api': it.name },
          h('div', { className: 'kbcp-mmain' },
            h('div', { className: 'kbcp-mid' },
              h('div', { className: 'kbcp-mname' }, it.name, h('span', { className: 'kb7-cxtype http' }, kbt('kb.cp.api.tag')), it.hasKey ? null : h('span', { className: 'kbcp-src' }, kbt('kb.cp.api.auth.none'))),
              h('div', { className: 'kbcp-mtarget' }, it.title + ' · ' + it.host)),
            h('span', { className: 'kbcp-chip ' + (it.live > 0 ? 'ok' : ''), 'data-kb-state': 'api-tools' }, h('i'), kbtN('kb.cp.api.tools', it.live)),
            h('div', { className: 'kbcp-macts' },
              h('button', { type: 'button', className: 'kbcp-btn', disabled: t !== undefined && t.busy === true, onClick: () => runTest(it) }, kbt('kb.cp.api.test')),
              h('button', { type: 'button', className: 'kbcp-btn', 'aria-label': kbt('kb.cp.api.remove') + ' ' + it.name, onClick: () => setConfirmDel(it.name) }, Icon('trash', 13)))),
          t !== undefined && t.busy !== true ? h('div', { className: 'kbcp-detail' + (t.bad ? ' warn' : '') }, h('span', null, t.text)) : null,
          confirmDel === it.name ? h('div', { className: 'kbcp-confirm' },
            h('p', null, kbt('kb.cp.api.removeconfirm').replace('{name}', it.name)),
            h('button', { type: 'button', className: 'kbcp-btn', style: { color: 'var(--dsw-alias-state-error-primary,#f25a5a)' }, onClick: () => remove(it) }, kbt('kb.cp.api.remove')),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setConfirmDel(null) }, kbt('kb.cp.form.cancel'))) : null)
      }))
    }

    // ── Source connections (sources.mjs): web stream, audio stream, MQTT over TLS, inbound webhook ───────────────
    // The host validates and keeps the configuration; the page never returns a credential in a list, and a webhook's
    // secret comes back once in the answer to its creation (shown in SourceSecretModal, never stored by the page).
    const KB_CP_WEBHOOK_PATH = '/kybernos/workspace-event'
    const kbCpSrcErr = (word) => {
      const k = 'kb.cp.src.err.' + String(word)
      return STR[k] !== undefined ? kbt(k) : kbt('kb.cp.src.err.other').replace('{code}', word === undefined || word === null ? '?' : String(word))
    }
    /**
     * What the screens of the module « Apps » (kybernos-db, screens/apps.js) ask of this bundle: its sentences, what the automations need, the catalogue, a pasted server, a lesson.
     * They read and write the routes themselves; nothing here holds a key.
     */
    const kbCpKit = Object.freeze({
      v: 1,
      say: (kind, code, details) => (kind === 'cloud' ? kbCpCloudErr(code, details) : kind === 'api' ? kbCpApiErr(code) : kind === 'source' ? kbCpSrcErr(code) : kind === 'learn' ? kbLnErr(code) : kind === 'test' ? kbCpTestErr(details) : kbCpErrText(code)),
      word: (key) => (STR[key] !== undefined ? kbt(key) : ''),
      catalog: () => kbCpCatalog().then((l) => l.map((a) => ({ s: a.s, n: a.n, c: a.c, d: a.d, l: a.l }))),
      paste: (text) => kbCpImportParse(text), pasted: (sv, command) => kbCpImportBody(sv, command),
      needs: () => { const off = kbCpNeedOff(); const by = kbCpNeeds(); const kinds = kbCpNeedKinds(); return Object.keys(by).map((s) => ({ s: s, who: by[s], kind: kinds[s] === 'run' ? 'run' : 'set', off: off[s] !== undefined })) },
      dismiss: (slug, how) => kbCpNeedDismiss(slug, how),
      field: () => { try { const d = window.__KB_DOMAIN__; return d.connectors() } catch (e) { return [] } },
      learn: (detail) => { kbLnTeach(detail); return true },
      key: () => { try { window.dispatchEvent(new Event('kbcp-key')) } catch (e) { /* asked again on its own */ } },
    })
    const SourceModal = (props) => {
      const initial = props.initial !== null && props.initial !== undefined ? props.initial : null
      const kind = initial !== null ? initial.kind : props.kind
      const editing = initial !== null
      const [name, setName] = React.useState(initial !== null ? String(initial.name || '') : '')
      const [url, setUrl] = React.useState(initial !== null && typeof initial.url === 'string' ? initial.url : '')
      const [broker, setBroker] = React.useState(initial !== null && typeof initial.brokerUrl === 'string' ? initial.brokerUrl : '')
      const [topic, setTopic] = React.useState(initial !== null && typeof initial.topic === 'string' ? initial.topic : '')
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState(null)
      const isStream = kind === 'web-stream' || kind === 'audio-stream'
      const isMqtt = kind === 'mqtt'
      const title = kbt(editing ? 'kb.cp.src.edit' : 'kb.cp.src.title.' + kind)
      const canSave = busy !== true && name.trim() !== '' && (isStream !== true || url.trim() !== '') && (isMqtt !== true || (broker.trim() !== '' && topic.trim() !== ''))
      const submit = async () => {
        setBusy(true); setErr(null)
        const body = { action: editing ? 'update' : 'add', name: name.trim() }
        if (editing) body.id = initial.id
        else body.kind = kind
        if (isStream) body.url = url.trim()
        if (isMqtt) { body.brokerUrl = broker.trim(); body.topic = topic.trim() }
        const r = await kbCpHost('/sources', 'POST', body)
        setBusy(false)
        if (r.status !== 200 || r.json === null || r.json.ok !== true) { setErr(kbCpSrcErr(r.json !== null && r.json.error !== undefined ? r.json.error : 'network')); return }
        props.onDone(r.json, editing)
      }
      const hintKey = isStream ? (kind === 'audio-stream' ? 'kb.cp.src.audiohint' : 'kb.cp.src.urlhint') : (isMqtt ? 'kb.cp.src.mqtthint' : 'kb.cp.src.webhookhint')
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 560 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-kb': 'source-modal', onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'kb7-mname' }, title),
              h('div', { className: 'kb7-mcat' }, kbt('kb.cp.src.kind.' + kind))),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            h('div', { key: 'n' },
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-src-name' }, kbt('kb.cp.src.name')),
              h('input', { className: 'kb7-finput', id: 'kbcp-src-name', value: name, maxLength: 65, spellCheck: false, autoComplete: 'off', autoFocus: true, placeholder: kbt('kb.cp.src.nameph'), onChange: (e) => { setName(e.target.value); setErr(null) } })),
            isStream ? h('div', { key: 'u' },
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-src-url' }, kbt('kb.cp.src.url')),
              h('input', { className: 'kb7-finput', id: 'kbcp-src-url', value: url, spellCheck: false, autoComplete: 'off', placeholder: kbt(kind === 'audio-stream' ? 'kb.cp.src.audioph' : 'kb.cp.src.urlph'), onChange: (e) => { setUrl(e.target.value); setErr(null) } })) : null,
            isMqtt ? h('div', { key: 'b' },
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-src-broker' }, kbt('kb.cp.src.broker')),
              h('input', { className: 'kb7-finput', id: 'kbcp-src-broker', value: broker, spellCheck: false, autoComplete: 'off', placeholder: 'mqtts://broker.example.com:8883', onChange: (e) => { setBroker(e.target.value); setErr(null) } }),
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-src-topic', style: { display: 'block', marginTop: 10 } }, kbt('kb.cp.src.topic')),
              h('input', { className: 'kb7-finput', id: 'kbcp-src-topic', value: topic, spellCheck: false, autoComplete: 'off', placeholder: 'studio/temperature', onChange: (e) => { setTopic(e.target.value); setErr(null) } })) : null,
            h('div', { key: 'h', className: 'kbcp-help2' }, kbt(hintKey)),
            err !== null ? h('div', { className: 'kbcp-note bad', role: 'alert' }, err) : null,
            h('div', { className: 'kb7-actions', style: { justifyContent: 'flex-end' } },
              h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.form.cancel')),
              h('button', { type: 'button', className: 'kbcp-btn primary', 'data-act': editing ? 'src-save' : 'src-add', disabled: !canSave, onClick: submit }, busy ? kbt('kb.cp.src.adding') : kbt(editing ? 'kb.cp.src.save' : 'kb.cp.src.add'))))))
    }

    /** The webhook secret shown ONCE right after creation, with where the core bundle waits for events. */
    const SourceSecretModal = (props) => {
      const [copied, setCopied] = React.useState(false)
      const origin = (() => { try { return window.location.origin } catch (e) { return '' } })()
      const path = typeof props.path === 'string' && props.path.startsWith('/') ? props.path : KB_CP_WEBHOOK_PATH
      const copy = async () => {
        try { await navigator.clipboard.writeText(props.secret); setCopied(true) } catch (e) { /* the field stays selectable */ }
      }
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 560 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kb.cp.src.secret.title'), 'data-kb': 'source-secret', onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'kb7-mname' }, kbt('kb.cp.src.secret.title')),
              h('div', { className: 'kb7-mcat' }, props.name)),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            h('div', { className: 'kbcp-note', role: 'status' }, kbt('kb.cp.src.secret.once')),
            h('div', { key: 's' },
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-src-secret' }, kbt('kb.cp.src.secret.label')),
              h('input', { className: 'kb7-finput', id: 'kbcp-src-secret', readOnly: true, value: props.secret, 'data-kb': 'source-secret-value', onFocus: (e) => { try { e.target.select() } catch (e2) { /* selection is a convenience */ } } })),
            h('div', { key: 'p', className: 'kbcp-help2' }, kbt('kb.cp.src.secret.path').replace('{origin}', origin).replace('{path}', path)),
            h('div', { key: 'h', className: 'kbcp-help2' }, kbt('kb.cp.src.secret.header')),
            h('div', { key: 'b', className: 'kbcp-help2' }, kbt('kb.cp.src.secret.body')),
            h('div', { className: 'kb7-actions', style: { justifyContent: 'flex-end' } },
              h('button', { type: 'button', className: 'kbcp-btn', 'data-act': 'secret-copy', onClick: copy }, copied ? kbt('kb.cp.src.secret.copied') : kbt('kb.cp.src.secret.copy')),
              h('button', { type: 'button', className: 'kbcp-btn primary', 'data-act': 'secret-done', onClick: props.onClose }, kbt('kb.cp.src.secret.done'))))))
    }

    /** The saved source connections, in the MCP servers tab next to the MCP servers and the API connectors: edit and remove. */
    const SourceList = (props) => {
      const [confirmDel, setConfirmDel] = React.useState(null)
      const remove = async (it) => {
        setConfirmDel(null)
        const r = await kbCpHost('/sources', 'POST', { action: 'remove', id: it.id })
        if (r.status === 200 && r.json !== null && r.json.ok === true) props.onRemoved()
        else props.toast(kbCpSrcErr(r.json !== null && r.json.error !== undefined ? r.json.error : 'network'))
      }
      const target = (it) => {
        if (it.kind === 'mqtt') return it.topic + ' · ' + it.brokerUrl
        if (it.kind === 'webhook') return KB_CP_WEBHOOK_PATH
        return typeof it.url === 'string' ? it.url : (it.host || '')
      }
      const icon = (it) => (it.kind === 'web-stream' ? 'globe' : it.kind === 'audio-stream' ? 'audio' : it.kind === 'mqtt' ? 'radio' : 'webhook')
      return h('div', { className: 'kbcp-mlist' + (props.view === 'cards' ? ' cards' : ''), 'data-kb': 'source-list', style: { marginTop: 12 } }, props.items.map((it) =>
        h('div', { className: 'kbcp-mrow', key: it.id, 'data-kb-source': it.id },
          h('div', { className: 'kbcp-mmain' },
            h('div', { className: 'kbcp-mid' },
              h('div', { className: 'kbcp-mname' }, Icon(icon(it), 16), it.name, h('span', { className: 'kb7-cxtype' }, kbt('kb.cp.src.kind.' + it.kind))),
              h('div', { className: 'kbcp-mtarget' }, target(it))),
            h('div', { className: 'kbcp-macts' },
              h('button', { type: 'button', className: 'kbcp-btn', 'data-kb': 'source-edit', onClick: () => props.onEdit(it) }, kbt('kb.cp.src.editbtn')),
              h('button', { type: 'button', className: 'kbcp-btn', 'aria-label': kbt('kb.cp.src.remove') + ' ' + it.name, 'data-kb': 'source-remove', onClick: () => setConfirmDel(it.id) }, Icon('trash', 13)))),
          confirmDel === it.id ? h('div', { className: 'kbcp-confirm' },
            h('p', null, kbt('kb.cp.src.removeconfirm').replace('{name}', it.name)),
            h('button', { type: 'button', className: 'kbcp-btn', style: { color: 'var(--dsw-alias-state-error-primary,#f25a5a)' }, 'data-kb': 'source-remove-confirm', onClick: () => remove(it) }, kbt('kb.cp.src.remove')),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setConfirmDel(null) }, kbt('kb.cp.form.cancel'))) : null)))
    }

    /** « Add with AI »: a new chat with the request written, handed to kybernos-plugin's bridge (it opens the chat, nothing is sent). */
    const AiModal = (props) => {
      const [what, setWhat] = React.useState('')
      const go = () => {
        const w = what.trim().slice(0, 120).replace(/[“”"«»]/g, '')
        if (w === '') return
        try { window.dispatchEvent(new CustomEvent('kb-open-chat-text', { detail: { text: kbt('kb.cp.ai.prompt').replace('{what}', w) } })) } catch (e) { /* no page to hand it to */ }
        props.onClose()
      }
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 560 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kb.cp.ai.title'), 'data-kb': 'ai-modal', onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'kb7-mname' }, kbt('kb.cp.ai.title')), h('div', { className: 'kb7-mcat' }, kbt('kb.cp.ai.lead'))),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            h('div', null,
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-ai-what' }, kbt('kb.cp.ai.label')),
              h('input', { className: 'kb7-finput', id: 'kbcp-ai-what', value: what, placeholder: kbt('kb.cp.ai.ph'), autoFocus: true, onChange: (e) => setWhat(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') go() } })),
            h('div', { className: 'kb7-actions', style: { justifyContent: 'flex-end' } },
              h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.form.cancel')),
              h('button', { type: 'button', className: 'kbcp-btn primary', 'data-act': 'ai-open', disabled: what.trim() === '', onClick: go }, kbt('kb.cp.ai.open'))))))
    }

    // The MCP servers tab. Each row says what DSH says of the server; its actions (test, edit, delete,
    // on/off) show when the row is hovered or focused.
    const RECENT_MS = 12000
    const McpPanel = (props) => {
      const items = props.items
      const [tests, setTests] = React.useState({})
      const [confirmDel, setConfirmDel] = React.useState(null)
      const recent = props.recent
      const touch = props.touch
      const [, setTick] = React.useState(0)
      const [busy, setBusy] = React.useState(null)
      const [err, setErr] = React.useState(null)
      const isRecent = (nom) => recent[nom] !== undefined && Date.now() - recent[nom] < RECENT_MS
      // While a server just saved is not loaded yet, ask DSH again every 2 s (it reloads its configuration by itself, about 2 to 3 s after the write).
      const waiting = items.some((c) => isRecent(c.nom) && (c.live === null || c.live === undefined || c.live.loaded !== true || c.live.phase === 'loading' || c.live.phase === 'pending'))
      React.useEffect(() => {
        if (waiting === false) return undefined
        const t1 = setInterval(() => props.reload(), 2000)
        const t2 = setTimeout(() => setTick((n) => n + 1), RECENT_MS + 500)
        return () => { clearInterval(t1); clearTimeout(t2) }
      }, [waiting])
      const runTest = async (c) => {
        setTests((prev) => Object.assign({}, prev, { [c.nom]: { busy: true } }))
        const r = await kbCpHost('/connecteurs/test', 'POST', { nom: c.nom })
        setTests((prev) => Object.assign({}, prev, { [c.nom]: r.status === 200 && r.json !== null && r.json.ok === true ? { result: r.json.result, missing: r.json.missing } : { result: { ok: false, code: r.json !== null && r.json.code !== undefined ? r.json.code : String(r.status), message: r.json !== null && typeof r.json.error === 'string' ? r.json.error : '' }, missing: [] } }))
      }
      const toggle = async (c) => {
        setBusy(c.nom); setErr(null)
        const body = { nom: c.nom, transport: c.transport, url: c.url, command: c.command, args: c.args, cwd: c.cwd, headers: c.headers || [], env: c.env || [], secrets: [], disabled: c.disabled !== true }
        if (c.disabled === true) delete body.disabled
        if (Number.isInteger(c.toolCallTimeoutMs)) body.toolCallTimeoutMs = c.toolCallTimeoutMs
        const r = await kbCpHost('/connecteurs', 'POST', body)
        setBusy(null)
        if (r.status === 200 && r.json !== null && r.json.ok === true) { touch([c.nom]); props.reload() } else setErr(kbt('kb.cp.err.toggle') + ' — ' + (r.json !== null && typeof r.json.error === 'string' ? r.json.error : 'HTTP ' + r.status))
      }
      const remove = async (c) => {
        setBusy(c.nom); setErr(null); setConfirmDel(null)
        const r = await kbCpHost('/connecteurs?nom=' + encodeURIComponent(c.nom), 'DELETE')
        setBusy(null)
        if (r.status === 200 && r.json !== null && r.json.ok === true) { props.toast(kbt('kb.cp.del.done')); props.reload() } else setErr(kbt('kb.cp.err.del') + ' — ' + (r.json !== null && typeof r.json.error === 'string' ? r.json.error : 'HTTP ' + r.status))
      }
      const row = (c) => {
        const st = kbCpStatusOf(c, isRecent(c.nom))
        const t = tests[c.nom]
        const ro = c.editable === false
        const frozen = props.hostOld === true
        return h('div', { className: 'kbcp-mrow', key: c.nom, 'data-kb-server': c.nom },
          h('div', { className: 'kbcp-mmain' },
            h('div', { className: 'kbcp-mid' },
              h('div', { className: 'kbcp-mname' }, c.nom,
                h('span', { className: 'kb7-cxtype' + (c.transport === 'streamable-http' ? ' http' : '') }, c.transport === 'streamable-http' ? 'http' : 'stdio'),
                c.source === 'skill' ? h('span', { className: 'kbcp-src', title: 'connecteur-personnalise' }, kbt('kb.cp.src.skill')) : null,
                ro ? h('span', { className: 'kbcp-src' }, kbt('kb.cp.src.ro')) : null),
              h('div', { className: 'kbcp-mtarget' }, 'mcp__' + c.nom + '__* · ' + kbCpTargetOf(c))),
            h('span', { className: 'kbcp-chip ' + (st.kind === 'plain' ? '' : st.kind), 'data-kb-state': st.key }, h('i'), (st.n === undefined ? kbt(st.key).replace('{n}', '') : kbtN(st.key, st.n))),
            h('div', { className: 'kbcp-macts' },
              ro || frozen ? null : h('button', { type: 'button', className: 'kbcp-switch', role: 'switch', 'aria-checked': c.disabled === true ? 'false' : 'true', 'aria-label': kbt('kb.cp.act.toggle').replace('{name}', c.nom), disabled: busy === c.nom, onClick: () => toggle(c) }),
              h('button', { type: 'button', className: 'kbcp-btn', disabled: frozen || (t !== undefined && t.busy === true), onClick: () => runTest(c) }, kbt('kb.cp.act.test')),
              h('button', { type: 'button', className: 'kbcp-btn', disabled: frozen, onClick: () => props.edit(c) }, ro ? kbt('kb.cp.src.ro') : kbt('kb.cp.act.edit')),
              h('button', { type: 'button', className: 'kbcp-btn', 'aria-label': kbt('kb.cp.act.del') + ' ' + c.nom, disabled: frozen || busy === c.nom, onClick: () => setConfirmDel(c.nom) }, Icon('trash', 13)))),
          t !== undefined ? h('div', { className: 'kbcp-detail' }, kbCpTestView(t)) : (st.hint !== undefined ? h('div', { className: 'kbcp-detail warn' }, h('span', null, kbt(st.hint))) : null),
          confirmDel === c.nom ? h('div', { className: 'kbcp-confirm' },
            h('p', null, kbt('kb.cp.del.confirm').replace('{name}', c.nom)),
            h('button', { type: 'button', className: 'kbcp-btn', style: { color: 'var(--dsw-alias-state-error-primary,#f25a5a)' }, onClick: () => remove(c) }, kbt('kb.cp.del.go')),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setConfirmDel(null) }, kbt('kb.cp.del.cancel'))) : null)
      }
      return h('div', { className: 'kb7-panel' },
        props.hostOld === true ? h('div', { className: 'kbcp-note warn', role: 'status' }, kbt('kb.cp.hostold')) : null,
        props.note !== null ? h('div', { className: 'kbcp-toast', role: 'status' }, props.note) : null,
        props.error !== null ? h('div', { className: 'kbcp-err', role: 'alert' }, kbt('kb.cp.mcp.error').replace('{why}', props.error)) : null,
        err !== null ? h('div', { className: 'kbcp-err', role: 'alert' }, err) : null,
        items.length === 0 ? (props.filtered === true ? null : h('div', { className: 'kb7-emptybox' }, h('div', { className: 'kb7-empty' }, kbt('kb.cp.mcp.empty')))) : h('div', { className: 'kbcp-mlist' + (props.view === 'cards' ? ' cards' : '') }, items.map(row)))
    }

    // ── Kybernos connections: add window and panel ───────────────────────────────────────────────────────────
    /** Connect an app: pick it in the server's catalogue, name the account, and either go to the app's own page (OAuth) or give its API key. */
    const KcAddModal = (props) => {
      const preset = props.preset !== null && props.preset !== undefined ? props.preset : null
      const [q, setQ] = React.useState('')
      // The server's catalogue holds about a thousand apps: 48 at a time, the rest on demand.
      const [pages, setPages] = React.useState(1)
      const [pick, setPick] = React.useState(preset !== null ? preset.toolkit : null)
      const [alias, setAlias] = React.useState(preset !== null && typeof preset.alias === 'string' ? preset.alias : '')
      const [apiKey, setApiKey] = React.useState('')
      const [needsKey, setNeedsKey] = React.useState(preset !== null && preset.apiKey === true)
      const [busy, setBusy] = React.useState(false)
      const [fail, setFail] = React.useState(null)
      const live = React.useRef(true)
      React.useEffect(() => () => { live.current = false }, [])
      const apps = Array.isArray(props.apps) ? props.apps : null
      const app = pick === null ? null : ((apps || []).find((a) => a.slug === pick) || { slug: pick, name: nameOf(pick), needsApiKey: false })
      const wantsKey = app !== null && (app.needsApiKey === true || needsKey === true)
      // A name only tells two accounts of one app apart: asked when an account of that app is already there (owner, 2026-11-27), or when a name is being kept (a connection made again).
      const second = app !== null && Array.isArray(props.connections) && props.connections.some((c) => c.toolkit === app.slug && c.status !== 'pending' && c.status !== 'failed')
      const askName = app !== null && (second || (preset !== null && typeof preset.alias === 'string' && preset.alias.length > 0))
      const full = props.limit !== null && props.count >= props.limit
      /** What stands under an app's name: how it connects. In the Assistant display « OAuth » says nothing to the person, so only a key is announced. */
      const kind = (a) => (a.needsApiKey === true ? kbt('kb.cp.kc.type.api_key') : (kbCpAssistant() ? null : 'OAuth'))
      const under = (a) => { const word = kind(a); return word === null ? null : h('small', null, word) }
      const found = kbCpAppsMatch(apps, q, Infinity)
      const matches = found.slice(0, KC_PAGE * pages)
      const submit = async () => {
        if (app === null || busy === true) return
        if (wantsKey && apiKey.trim().length === 0) { setFail({ error: 'needs_api_key', details: {} }); return }
        setBusy(true); setFail(null)
        const body = { toolkit: app.slug }
        if (askName && alias.trim().length > 0) body.alias = alias.trim()
        if (wantsKey) body.api_key = apiKey
        const r = await kbCpCloud('/connections/link', 'POST', body)
        if (live.current === false) return
        setBusy(false)
        const j = r.json
        if (r.status === 200 && j !== null && j.ok === true && j.connection !== null && typeof j.connection === 'object') { setApiKey(''); props.onLinked({ app: app, connection: j.connection, redirectUrl: j.redirectUrl }); return }
        const word = j !== null && typeof j.error === 'string' ? j.error : (r.status === 0 ? 'network' : 'other')
        if (word === 'needs_api_key') setNeedsKey(true)
        // Here a 404 can only mean the server does not know that app (it is not « this connection no longer exists »).
        setFail({ error: word === 'not_found' ? 'app_not_found' : word, details: j !== null && typeof j === 'object' ? j : {} })
      }
      const existing = fail !== null && fail.error === 'pending_exists' && fail.details.existing !== null && typeof fail.details.existing === 'object' ? fail.details.existing : null
      return h('div', { className: 'kb7-overlay', onClick: props.onClose },
        h('div', { className: 'kb7-modal', style: { maxWidth: 620 }, role: 'dialog', 'aria-modal': 'true', 'aria-label': kbt('kb.cp.kc.m.title'), onClick: (e) => e.stopPropagation() },
          h('div', { className: 'kb7-mhead' },
            h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'kb7-mname' }, kbt('kb.cp.kc.m.title'))),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
          h('div', { className: 'kb7-form' },
            // Opened for one app (from Discover): that app is shown instead of the search and the list.
            props.fixed === true ? (app === null ? null : h('div', { className: 'kbcp-kcapp on', style: { cursor: 'default' } }, AppLogo(app.slug, 28), h('span', null, h('b', null, app.name), under(app)))) : h('div', null,
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-kc-q' }, kbt('kb.cp.kc.m.search')),
              h('input', { className: 'kb7-finput', id: 'kbcp-kc-q', value: q, placeholder: 'Gmail, GitHub, Slack…', autoComplete: 'off', spellCheck: false, onChange: (e) => { setQ(e.target.value); setPages(1) } })),
            props.fixed === true ? null : apps === null ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.loading'))
              : (matches.length === 0 ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.kc.m.noapps'))
                : h(React.Fragment, null,
                  h('div', { className: 'kbcp-kcpick', role: 'listbox', 'aria-label': kbt('kb.cp.kc.m.title') },
                    matches.map((a) => h('button', { type: 'button', key: a.slug, className: 'kbcp-kcapp' + (pick === a.slug ? ' on' : ''), role: 'option', 'aria-selected': pick === a.slug ? 'true' : 'false', 'data-kb-app': a.slug, onClick: () => { setPick(a.slug); setFail(null); setNeedsKey(false) } },
                      AppLogo(a.slug, 28),
                      h('span', null, h('b', null, a.name), under(a))))),
                  found.length > matches.length ? h('button', { type: 'button', className: 'kbcp-btn', style: { alignSelf: 'flex-start' }, 'data-kb': 'kc-more', onClick: () => setPages(pages + 1) }, kbt('kb.cp.kc.m.more').replace('{n}', String(found.length - matches.length))) : null)),
            askName ? h('div', null,
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-kc-alias' }, kbt('kb.cp.kc.m.alias')),
              h('input', { className: 'kb7-finput', id: 'kbcp-kc-alias', value: alias, maxLength: 64, placeholder: kbt('kb.cp.kc.m.alias.ph'), autoComplete: 'off', spellCheck: false, onChange: (e) => setAlias(e.target.value) }),
              h('div', { className: 'kbcp-help2' }, kbt('kb.cp.kc.m.alias.hint').replace('{app}', app.name))) : null,
            app !== null && wantsKey ? h('div', null,
              h('label', { className: 'kb7-flabel', htmlFor: 'kbcp-kc-key' }, kbt('kb.cp.kc.m.key').replace('{app}', app.name)),
              h('input', { className: 'kb7-finput', id: 'kbcp-kc-key', type: 'password', value: apiKey, autoComplete: 'off', spellCheck: false, onChange: (e) => setApiKey(e.target.value) }),
              h('div', { className: 'kbcp-help2' }, kbt('kb.cp.kc.m.key.hint'))) : null,
            app !== null && !wantsKey ? h('div', { className: 'kbcp-note' }, kbtOpen('kb.cp.kc.m.oauth').replace('{app}', app.name)) : null,
            fail !== null ? h('div', { className: 'kbcp-note ' + (fail.error === 'needs_api_key' ? '' : 'bad'), role: 'alert' },
              h('div', null, kbCpCloudErr(fail.error, fail.details)),
              fail.details.checkFirst === true ? h('div', { className: 'kbcp-kcrow' }, kbt('kb.cp.kc.check'), h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onCheck }, kbt('kb.cp.kc.check.go'))) : null,
              existing !== null ? h('div', { className: 'kbcp-kcrow' }, h('button', { type: 'button', className: 'kbcp-btn', onClick: () => props.onCancelExisting(existing.id).then(() => { if (live.current === true) setFail(null) }) }, kbt('kb.cp.kc.act.cancelreq'))) : null) : null,
            h('div', { className: 'kb7-actions', style: { justifyContent: 'space-between' } },
              h('span', { className: 'kbcp-help2' }, props.limit !== null ? kbt('kb.cp.kc.m.used').replace('{count}', String(props.count)).replace('{limit}', String(props.limit)) : ''),
              h('div', { className: 'kb7-frow' },
                h('button', { type: 'button', className: 'kbcp-btn', onClick: props.onClose }, kbt('kb.cp.form.cancel')),
                h('button', { type: 'button', className: 'kbcp-btn primary', 'data-kb': 'kc-link', disabled: busy || app === null || full, onClick: submit }, busy === true ? kbt('kb.cp.form.saving') : (app !== null && !wantsKey ? kbt('kb.cp.kc.m.go').replace('{app}', app.name) : kbt('kb.cp.kc.m.go.key'))))))))
    }

    /** The account's connected apps (mode « Kybernos connections »): the list, its states, and what to do about each. */
    const KybernosPanel = (props) => {
      const kc = props.kc
      const [apps, setApps] = React.useState(null)
      const [modal, setModal] = React.useState(null)
      const [confirmDel, setConfirmDel] = React.useState(null)
      const [busy, setBusy] = React.useState(null)
      const [err, setErr] = React.useState(null)
      const [pair, setPair] = React.useState(null)
      const [, setTick] = React.useState(0)
      const seen = React.useRef({})
      const live = React.useRef(true)
      React.useEffect(() => () => { live.current = false }, [])
      const appName = (slug) => { const known = (apps || []).find((a) => a.slug === slug); return known !== undefined ? known.name : nameOf(slug) }
      const full = kc.limit !== null && kc.count >= kc.limit
      const fail = (r) => { const j = r.json; setErr({ error: j !== null && typeof j.error === 'string' ? j.error : (r.status === 0 ? 'network' : 'other'), details: j !== null && typeof j === 'object' ? j : {} }) }

      // The server's catalogue (names for the rows, and the add window): once, when the account is connected.
      React.useEffect(() => {
        if (kc.connected === false || apps !== null) return undefined
        let alive = true
        kbCpCloud('/connections/apps').then((r) => { if (alive === true) setApps(r.status === 200 && r.json !== null && r.json.ok === true && Array.isArray(r.json.apps) ? r.json.apps : []) })
        return () => { alive = false }
      }, [kc.connected])

      // A pending connection is asked about every 5 s, for 10 minutes at most; the server reconciles that one connection on the spot.
      const pending = kc.connections.filter((c) => c.status === 'pending')
      const pendingKey = pending.map((c) => c.id).join(',')
      React.useEffect(() => {
        if (pendingKey === '') return undefined
        let alive = true
        const now = Date.now()
        for (const c of pending) if (seen.current[c.id] === undefined) seen.current[c.id] = now
        const tick = async () => {
          for (const c of pending) {
            if (alive === false) return
            if (Date.now() - seen.current[c.id] > KC_POLL_MAX_MS) { setTick((n) => n + 1); continue }
            const r = await kbCpCloud('/connections/item?id=' + encodeURIComponent(c.id))
            if (alive === false) return
            if (r.status === 200 && r.json !== null && r.json.ok === true && r.json.connection !== null && typeof r.json.connection === 'object') {
              if (r.json.connection.status !== 'pending') { props.patch(r.json.connection); if (r.json.connection.status === 'active') props.flash(kbt('kb.cp.kc.done.active').replace('{app}', appName(c.toolkit))) }
            } else if (r.json !== null && r.json.error === 'not_found') props.reload(false)
          }
        }
        const t = setInterval(tick, KC_POLL_MS)
        return () => { alive = false; clearInterval(t) }
      }, [pendingKey])

      // Sign-in without leaving the page: the cloud half starts the pairing, the person approves it in a tab, this asks every 3 s.
      React.useEffect(() => {
        if (pair === null || pair.failed === true) return undefined
        let alive = true
        const t = setInterval(async () => {
          const r = await kbCpCloud('/poll', 'POST')
          if (alive === false) return
          const j = r.json
          if (j !== null && j.ok === true && j.connected === true) { setPair(null); props.reload(false) }
          else if (j !== null && j.ok === true && (j.status === 'denied' || j.status === 'expired' || j.status === 'none')) setPair(Object.assign({}, pair, { failed: true }))
        }, 3000)
        return () => { alive = false; clearInterval(t) }
      }, [pair])
      const signIn = async () => {
        setErr(null)
        const r = await kbCpCloud('/start', 'POST')
        if (live.current === false) return
        const j = r.json
        if (j !== null && j.ok === true && j.connected === true) { props.reload(false); return }
        if (j !== null && j.ok === true && j.pairing !== null && typeof j.pairing === 'object') {
          const url = kbCpWebUrl(j.pairing.activation_url)
          setPair({ code: j.pairing.user_code, url: url, failed: false })
          if (url !== null) { try { window.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* the button below opens it */ } }
          return
        }
        setErr({ error: 'signin_failed', details: {} })
      }

      const linked = (res) => {
        setModal(null)
        const name = res.app.name !== undefined ? res.app.name : appName(res.app.slug)
        const url = kbCpWebUrl(res.redirectUrl)
        if (url !== null) {
          kbCpSaveLink('kc:' + res.connection.id, url)
          try { window.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* the pending row keeps a button that opens it */ }
          props.flash(kbtOpen('kb.cp.kc.done.opened').replace('{app}', name))
        } else props.flash(kbt('kb.cp.kc.done.active').replace('{app}', name))
        props.reload(false)
      }
      const del = async (id) => {
        const r = await kbCpCloud('/connections/delete', 'POST', { id: id })
        const ok = r.status === 200 && r.json !== null && (r.json.ok === true || r.json.error === 'not_found')
        return { ok: ok, r: r }
      }
      const remove = async (c) => {
        setBusy(c.id); setErr(null); setConfirmDel(null)
        const d = await del(c.id)
        if (live.current === false) return
        setBusy(null)
        if (d.ok === true) { props.flash(kbt('kb.cp.kc.done.removed')); props.reload(false) } else fail(d.r)
      }
      /** Failed, expired or disabled: remove it (that frees its place), then link again. An API-key connection needs its key again, so the window opens. */
      const redo = async (c) => {
        setBusy(c.id); setErr(null)
        const d = await del(c.id)
        if (live.current === false) return
        if (d.ok !== true) { setBusy(null); fail(d.r); return }
        if (c.accountType === 'api_key') { setBusy(null); props.reload(false); setModal({ preset: { toolkit: c.toolkit, alias: c.alias, apiKey: true } }); return }
        const body = { toolkit: c.toolkit }
        if (typeof c.alias === 'string' && c.alias.length > 0) body.alias = c.alias
        const r = await kbCpCloud('/connections/link', 'POST', body)
        if (live.current === false) return
        setBusy(null)
        if (r.status === 200 && r.json !== null && r.json.ok === true && r.json.connection !== null && typeof r.json.connection === 'object') linked({ app: { slug: c.toolkit, name: appName(c.toolkit) }, connection: r.json.connection, redirectUrl: r.json.redirectUrl })
        else { props.reload(false); fail(r) }
      }

      const row = (c) => {
        const st = kbCpConnState(c.status)
        const name = appName(c.toolkit)
        const q = props.query
        if (q.length >= 2 && (name + ' ' + c.toolkit + ' ' + (c.alias || '')).toLowerCase().indexOf(q) < 0) return null
        const acts = kbCpConnActions(c.status)
        const link = c.status === 'pending' ? kbCpGetLink('kc:' + c.id) : null
        const waited = c.status === 'pending' && seen.current[c.id] !== undefined && Date.now() - seen.current[c.id] > KC_POLL_MAX_MS
        const act = (a) => {
          if (a === 'cancel') return h('button', { type: 'button', key: a, className: 'kbcp-btn', disabled: busy === c.id, onClick: () => remove(c) }, kbt('kb.cp.kc.act.cancel'))
          if (a === 'retry' || a === 'reconnect') return h('button', { type: 'button', key: a, className: 'kbcp-btn', disabled: busy === c.id, onClick: () => redo(c) }, kbt(a === 'retry' ? 'kb.cp.kc.act.retry' : 'kb.cp.kc.act.reconnect'))
          return h('button', { type: 'button', key: a, className: 'kbcp-btn', 'aria-label': kbt('kb.cp.kc.act.remove') + ' ' + name, disabled: busy === c.id, onClick: () => setConfirmDel(c.id) }, Icon('trash', 13))
        }
        return h('div', { className: 'kbcp-mrow', key: c.id, 'data-kb-conn': c.id, 'data-kb-status': c.status },
          h('div', { className: 'kbcp-mmain' },
            AppLogo(c.toolkit, 34),
            h('div', { className: 'kbcp-mid' },
              h('div', { className: 'kbcp-mname' }, name,
                c.alias !== null ? h('span', { className: 'kbcp-src' }, c.alias) : null,
                c.accountType === 'api_key' ? h('span', { className: 'kb7-cxtype' }, kbt('kb.cp.kc.type.api_key')) : (kbCpAssistant() ? null : h('span', { className: 'kb7-cxtype' }, 'OAuth')),
                c.isDefault === true && c.status === 'active' ? h('span', { className: 'kb7-cxtype http' }, kbt('kb.cp.kc.default')) : null),
              h('div', { className: 'kbcp-mtarget' }, c.toolkit)),
            h('span', { className: 'kbcp-chip ' + (st.kind === 'plain' ? '' : st.kind), 'data-kb-state': c.status }, h('i'), kbt(st.key)),
            h('div', { className: 'kbcp-macts' }, acts.map(act))),
          c.status === 'pending' ? h('div', { className: 'kbcp-detail warn' },
            h('span', null, h('b', null, waited === true ? kbt('kb.cp.kc.pend.timeout') : kbtOpen('kb.cp.kc.pend').replace('{app}', name))),
            waited === true ? null : h('span', { className: 'kbcp-help2' }, kbt('kb.cp.kc.pend.sub')),
            link !== null && waited !== true ? h('a', { className: 'kbcp-btn', style: { alignSelf: 'flex-start', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }, href: link, target: '_blank', rel: 'noopener noreferrer' }, kbt('kb.cp.kc.pend.open')) : null) : null,
          c.status === 'failed' ? h('div', { className: 'kbcp-detail bad' }, h('span', null, h('b', null, kbCpFailedText(c.failure, name)), ' ' + kbt('kb.cp.kc.failed.hint'))) : null,
          c.status === 'expired' ? h('div', { className: 'kbcp-detail warn' }, h('span', null, kbt('kb.cp.kc.expired'))) : null,
          c.status === 'disabled' ? h('div', { className: 'kbcp-detail warn' }, h('span', null, kbt('kb.cp.kc.disabled'))) : null,
          confirmDel === c.id ? h('div', { className: 'kbcp-confirm' },
            h('p', null, kbt('kb.cp.kc.del.confirm').replace('{name}', name + (c.alias !== null ? ' (' + c.alias + ')' : ''))),
            h('button', { type: 'button', className: 'kbcp-btn', style: { color: 'var(--dsw-alias-state-error-primary,#f25a5a)' }, onClick: () => remove(c) }, kbt('kb.cp.kc.act.remove')),
            h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setConfirmDel(null) }, kbt('kb.cp.del.cancel'))) : null)
      }

      if (kc.connected === false) {
        return h('div', { className: 'kb7-emptybox', 'data-kb': 'kc-signin' },
          h('div', { className: 'kb7-empty' }, h('b', null, kbt('kb.cp.kc.signin.title')), h('br'), h('span', null, kbt('kb.cp.kc.signin.body'))),
          pair === null || pair.failed === true ? h('button', { type: 'button', className: 'kbcp-btn primary', onClick: signIn }, kbt('kb.cp.kc.signin.go')) : h('div', { className: 'kbcp-note', role: 'status' },
            h('div', null, kbtOpen('kb.cp.kc.signin.wait')),
            pair.code ? h('div', null, kbt('kb.cp.kc.signin.code').replace('{code}', String(pair.code))) : null,
            pair.url !== null ? h('a', { className: 'kbcp-btn', style: { alignSelf: 'flex-start', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', marginTop: 6 }, href: pair.url, target: '_blank', rel: 'noopener noreferrer' }, kbt('kb.cp.kc.signin.open')) : null),
          pair !== null && pair.failed === true ? h('div', { className: 'kbcp-err', role: 'alert' }, kbCpCloudErr('signin_failed')) : null,
          err !== null ? h('div', { className: 'kbcp-err', role: 'alert' }, kbCpCloudErr(err.error, err.details)) : null)
      }
      // The plan does not include connecting apps: no meter of "0 of 0", no add button, the reason and the way to the plans. What was connected before stays listed and usable.
      const locked = kc.entitled === false
      const openPlans = () => { try { window.open(kc.web, '_blank', 'noopener') } catch (e) { /* the browser refused: nothing to do */ } }
      const shown = kc.connections.map(row).filter((x) => x !== null)
      const meter = []
      if (kc.limit !== null) for (let i = 0; i < kc.limit && i < 20; i++) meter.push(h('i', { key: i, className: i < kc.connections.length ? (kc.connections[i].status === 'pending' ? 'pend' : 'on') : '' }))
      const bannerErr = err !== null ? err : (kc.error !== null ? { error: kc.error, details: kc.details } : null)
      return h('div', { className: 'kbcp-kc' },
        h('div', { className: 'kbcp-kcmeter' },
          h('b', null, locked ? kbt('kb.cp.kc.pro.title') : kc.limit !== null ? kbt('kb.cp.kc.meter').replace('{count}', String(kc.count)).replace('{limit}', String(kc.limit)) : kbt('kb.cp.kc.meter.nolimit').replace('{count}', String(kc.count))),
          kc.limit !== null && locked === false ? h('span', { className: 'kbcp-kcbar', 'aria-hidden': 'true' }, meter) : null,
          locked ? null : h('span', { className: 'kbcp-help2' }, kbt('kb.cp.kc.meter.note')),
          h('button', { type: 'button', className: 'kbcp-btn primary', style: { marginLeft: 'auto' }, 'data-kb': 'kc-add', disabled: full || locked, onClick: () => setModal({ preset: null }) }, Icon('plus', 13), ' ' + kbt('kb.cp.kc.add'))),
        locked ? h('div', { className: 'kbcp-note', role: 'status', 'data-kb': 'kc-pro' },
          h('div', null, kbt('kb.cp.kc.pro.body')),
          kc.web !== null ? h('button', { type: 'button', className: 'kbcp-btn', style: { marginTop: 8 }, 'data-kb': 'kc-pro-plans', onClick: openPlans }, kbt('kb.cp.kc.pro.cta')) : null)
          : (full ? h('div', { className: 'kbcp-help2' }, kbt('kb.cp.kc.full').replace(/\{limit\}/g, String(kc.limit))) : null),
        props.note !== null ? h('div', { className: 'kbcp-toast', role: 'status' }, props.note) : null,
        kc.stale === true && bannerErr === null ? h('div', { className: 'kbcp-note warn', role: 'status' }, kbt('kb.cp.kc.stale'), ' ', h('button', { type: 'button', className: 'kbcp-btn', onClick: () => props.reload(true) }, kbt('kb.cp.kc.refresh'))) : null,
        bannerErr !== null ? h('div', { className: 'kbcp-err', role: 'alert' },
          kbCpCloudErr(bannerErr.error, bannerErr.details),
          bannerErr.details !== null && bannerErr.details.checkFirst === true ? h('button', { type: 'button', className: 'kbcp-btn', style: { marginLeft: 8 }, onClick: () => { setErr(null); props.reload(true) } }, kbt('kb.cp.kc.check.go')) : null,
          bannerErr.error === 'reconnect_required' ? h('button', { type: 'button', className: 'kbcp-btn', style: { marginLeft: 8 }, onClick: signIn }, kbt('kb.cp.kc.signin.go')) : null,
          err !== null ? h('button', { type: 'button', className: 'kbcp-btn', style: { marginLeft: 8 }, 'aria-label': kbt('kb.cp.dismiss'), onClick: () => setErr(null) }, Icon('x', 12)) : null) : null,
        shown.length === 0
          ? (locked ? null : h('div', { className: 'kb7-emptybox' }, h('div', { className: 'kb7-empty' }, kc.connections.length > 0 ? kbt('kb.cp.empty') : kbt('kb.cp.kc.empty'))))
          : h('div', { className: 'kbcp-mlist' }, shown),
        modal !== null ? h(KcAddModal, {
          apps: apps, preset: modal.preset, limit: kc.limit, count: kc.count, connections: kc.connections,
          onClose: () => setModal(null),
          onLinked: linked,
          onCheck: () => { setModal(null); props.reload(true) },
          onCancelExisting: async (id) => { const d = await del(id); props.reload(false); return d },
        }) : null)
    }

    // ── Discover: what « Add a connection » asks when nothing yet lets the person connect ─────────────────────
    /**
     * The whole catalogue is visible to everyone; connecting an app needs a way to pay for it. Shown in an app's window when the person
     * has none: a free Kybernos account (the recommended way: the pairing runs here and the page carries on by itself), or their own
     * Composio key (kept on this machine by the host). `account` false: this server offers no Kybernos account, only the key is left.
     * `plan` true: signed in, but the plan does not include connecting apps.
     */
    const ConnectGate = (props) => {
      const [pair, setPair] = React.useState(null)
      const [starting, setStarting] = React.useState(false)
      const [keyOpen, setKeyOpen] = React.useState(props.account !== true)
      const [key, setKey] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [msg, setMsg] = React.useState(null)
      const live = React.useRef(true)
      React.useEffect(() => () => { live.current = false }, [])
      // The person approves the pairing in the tab that opened; this asks every 3 s.
      React.useEffect(() => {
        if (pair === null || pair.failed === true) return undefined
        let alive = true
        const t = setInterval(async () => {
          const r = await kbCpCloud('/poll', 'POST')
          if (alive === false) return
          const j = r.json
          if (j !== null && j.ok === true && j.connected === true) { setPair(null); props.onSignedIn() }
          else if (j !== null && j.ok === true && (j.status === 'denied' || j.status === 'expired' || j.status === 'none')) setPair(Object.assign({}, pair, { failed: true }))
        }, 3000)
        return () => { alive = false; clearInterval(t) }
      }, [pair])
      const signIn = async () => {
        if (starting === true) return
        setStarting(true)
        const r = await kbCpCloud('/start', 'POST')
        if (live.current === false) return
        setStarting(false)
        const j = r.json
        if (j !== null && j.ok === true && j.connected === true) { props.onSignedIn(); return }
        if (j !== null && j.ok === true && j.pairing !== null && typeof j.pairing === 'object') {
          const url = kbCpWebUrl(j.pairing.activation_url)
          setPair({ code: j.pairing.user_code, url: url, failed: false })
          if (url !== null) { try { window.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* the button below opens it */ } }
          return
        }
        setPair({ code: null, url: null, failed: true })
      }
      const saveKey = async () => {
        const value = key.trim()
        if (value.length === 0 || busy === true) return
        setBusy(true)
        setMsg(null)
        const r = await kbCpHost('/key', 'POST', { key: value })
        if (live.current === false) return
        setBusy(false)
        if (r.status === 200 && r.json !== null && r.json.ok === true) {
          setKey('')
          try { window.dispatchEvent(new Event('kbcp-key')) } catch (e) { /* the page asks the host again on its own */ }
          props.onKeySaved()
          return
        }
        const code = r.json !== null && r.json.code !== undefined ? String(r.json.code) : ''
        setMsg(r.status === 404 && r.json === null ? kbt('kb.cp.hostold') : kbt(code === 'invalid-key' ? 'composio.err.invalid' : (code === '401' || code === '403' ? 'composio.err.rejected' : (code === 'inherited' ? 'composio.err.inherited' : 'composio.err.write'))))
      }
      const linkBtn = (href, label) => h('a', { className: 'kbcp-btn primary', style: { textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }, href: href, target: '_blank', rel: 'noopener noreferrer' }, label)
      let accountBox = null
      if (props.plan === true) {
        accountBox = h('div', { className: 'kbcp-gbox rec', 'data-kb': 'gate-plan' },
          h('h4', null, kbt('kb.cp.kc.pro.title')),
          h('p', null, kbt('kb.cp.kc.pro.body')),
          props.web !== null ? h('div', { className: 'kbcp-row' }, h('button', { type: 'button', className: 'kbcp-btn primary', 'data-kb': 'gate-plans', onClick: () => { try { window.open(props.web, '_blank', 'noopener') } catch (e) { /* the browser refused: nothing to do */ } } }, kbt('kb.cp.kc.pro.cta'))) : null)
      } else if (props.account === true && pair !== null && pair.failed !== true) {
        accountBox = h('div', { className: 'kbcp-gbox rec', role: 'status', 'data-kb': 'gate-wait' },
          h('h4', null, h('span', { className: 'kbcp-sp', 'aria-hidden': 'true' }), kbtOpen('kb.cp.gate.wait')),
          h('p', null, kbtOpen('kb.cp.gate.wait.body')),
          pair.code ? h('p', null, kbt('kb.cp.kc.signin.code').replace('{code}', String(pair.code))) : null,
          h('div', { className: 'kbcp-row' },
            pair.url !== null ? linkBtn(pair.url, kbt('kb.cp.kc.signin.open')) : null,
            h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setPair(null) }, kbt('kb.cp.form.cancel'))))
      } else if (props.account === true) {
        accountBox = h('div', { className: 'kbcp-gbox rec', 'data-kb': 'gate-account' },
          h('h4', null, kbt('kb.cp.gate.acc.title'), h('span', { className: 'kbcp-gtag' }, kbt('kb.cp.gate.rec'))),
          h('p', null, kbt('kb.cp.gate.acc.body').replace('{n}', String(props.total))),
          h('div', { className: 'kbcp-row' },
            h('button', { type: 'button', className: 'kbcp-btn primary', 'data-kb': 'gate-signin', disabled: starting, onClick: signIn }, kbt('kb.cp.gate.acc.go')),
            h('button', { type: 'button', className: 'kbcp-glink', 'data-kb': 'gate-signin-have', disabled: starting, onClick: signIn }, kbt('kb.cp.gate.acc.have'))),
          pair !== null && pair.failed === true ? h('div', { className: 'kbcp-err', role: 'alert', style: { marginTop: 8 } }, kbCpCloudErr('signin_failed')) : null)
      }
      const small = accountBox !== null
      const keyBox = h('div', { className: 'kbcp-gbox' + (small ? ' sm' : ''), 'data-kb': 'gate-key' },
        small ? h('h4', null, kbt('kb.cp.gate.key.title')) : null,
        h('p', null, kbt(small ? 'kb.cp.gate.key.body' : (props.signedNoApps === true ? 'kb.cp.gate.key.noapps' : 'kb.cp.gate.key.only'))),
        keyOpen === false ? h('button', { type: 'button', className: 'kbcp-glink', 'data-kb': 'gate-key-open', onClick: () => setKeyOpen(true) }, kbt('kb.cp.gate.key.paste'))
          : h(React.Fragment, null,
            h('div', { className: 'kbcp-row' },
              h('input', { className: 'kbcp-input', type: 'password', value: key, placeholder: 'ck_…', autoComplete: 'off', spellCheck: false, disabled: busy, 'aria-label': kbt('composio.keylabel'), onChange: (e) => setKey(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') saveKey() } }),
              h('button', { type: 'button', className: 'kbcp-btn', 'data-kb': 'gate-key-save', disabled: busy || key.trim().length === 0, onClick: saveKey }, busy === true ? h(React.Fragment, null, h('span', { className: 'kbcp-sp', 'aria-hidden': 'true' }), ' ' + kbt('kb.cp.gate.key.checking')) : kbt('kb.cp.gate.key.save'))),
            msg !== null ? h('div', { className: 'kbcp-err', role: 'alert', style: { marginTop: 8 } }, msg) : null,
            h('p', { className: 'kbcp-gnote' }, kbt('kb.cp.gate.key.note'))))
      return h('div', { className: 'kbcp-gate', 'data-kb': 'connect-gate' },
        h('div', { className: 'kbcp-gate-h' }, kbt('kb.cp.gate.title').replace('{app}', props.app.n)),
        accountBox,
        keyBox)
    }

    // ── page Connections ─────────────────────────────────────────────────────
    const PAGE = 24
    const ComposioPage = (props) => {
      // Unified bar (28/09 template): the plugin passes KbToolbar + useToolbarState
      // as props (separate bundles, a single React). Without the plugin, graceful fallback to
      // the original input + chip row: the page can be mounted on its own.
      const kbTools = (props !== null && props !== undefined && props.toolbar !== null && typeof props.toolbar === 'object') ? props.toolbar : null
      const kbTb = (kbTools !== null && typeof kbTools.KbToolbar === 'function' && typeof kbTools.useToolbarState === 'function') ? kbTools : null
      // Plugin hook: whether kbTb is there is constant for a given mount,
      // so the order of the hooks stays stable from one render to the next.
      const tbPair = kbTb !== null ? kbTb.useToolbarState('composio', { sort: 'name', viewMode: 'cards' }) : null
      const tbState = tbPair !== null ? tbPair[0] : null
      const p1 = React.useState('')
      const p2 = React.useState('all')
      // Search + facet: state of the unified bar when the plugin passed it,
      // original local states as a fallback (page mounted without the plugin).
      const q = tbState !== null ? String(tbState.query || '') : p1[0]
      const setQFb = p1[1]
      const chipFb = p2[0]
      const setChipFb = p2[1]
      // What was seen last time, read once: drawn at once, refreshed behind (kbCpYoursRead); null on a first visit.
      const keptRef = React.useRef(undefined)
      if (keptRef.current === undefined) keptRef.current = kbCpYoursRead()
      const kept = keptRef.current
      const p3 = React.useState(kept !== null ? kept.conns : {})
      const conns = p3[0]
      const setConns = p3[1]
      const p4 = React.useState(false)
      const busy = p4[0]
      const setBusy = p4[1]
      const p5 = React.useState(null)
      const err = p5[0]
      const setErr = p5[1]
      const p7 = React.useState(null)
      const open = p7[0]
      const setOpen = p7[1]
      const p8 = React.useState(1)
      const page = p8[0]
      const setPage = p8[1]
      const p9 = React.useState(() => kbCpYoursApps(CATALOG, kept))
      const apps = p9[0]
      const setApps = p9[1]
      const p9b = React.useState(CATALOG.length > 0)
      const ready = p9b[0]
      const setReady = p9b[1]
      const p10 = React.useState(false)
      const loadingAll = p10[0]
      const setLoadingAll = p10[1]
      // Liens OAuth en attente : { slug: url }
      const p11 = React.useState({})
      const authLinks = p11[0]
      const setAuthLinks = p11[1]
      // Custom connectors (host route /kybernos/composio/connecteurs).
      const p12 = React.useState([])
      const cx = p12[0]
      const setCx = p12[1]
      const p13 = React.useState(null)
      const cxForm = p13[0]
      const setCxForm = p13[1]
      const p14 = React.useState(null)
      const cxNote = p14[0]
      const setCxNote = p14[1]
      // (29/09) Current sub-tab: "discover" (the catalog) or "yours" (what is connected), see below.
      // Discover comes first (list item 26); « Yours » opens by default only when it holds something (the kept list tells at once,
      // the answers of the host and the cloud half confirm it a moment later, once, unless the person already chose a tab).
      const p15 = React.useState(kbCpFirstTab(kept !== null && kbCpYoursHas(kept.conns, kept.kc)))
      const assistant = kbCpAssistant()
      const vtab = assistant && p15[0] === 'mcp' ? 'discover' : p15[0]
      const tabPicked = React.useRef(false)
      // The page follows what the watcher publishes (an app got connected, a suggestion needs one).
      const needBump = React.useState(0)[1]
      React.useEffect(() => { const st = kbCpMenuStore(); return st === null ? undefined : st.subscribe(() => needBump((n) => n + 1)) }, [])
      const setVtabRaw = p15[1]
      /** Any move to a tab, a click or an action of the page, is the person's choice: the automatic opening on « Yours » then stops. */
      const setVtab = (t) => { tabPicked.current = true; setVtabRaw(t) }
      // Whether the host has a Composio key: null until it has answered, so the "add your key" banner never flashes.
      const p17 = React.useState(kept !== null ? kept.hostCfg : null)
      const hostCfg = p17[0]
      const setHostCfg = p17[1]
      // The MCP servers tab: what the host said about the list, the add menu, the JSON window, and the servers saved a moment ago.
      const [mcpErr, setMcpErr] = React.useState(null)
      const [hostOld, setHostOld] = React.useState(false)
      const [roots, setRoots] = React.useState(null)
      const [menuOpen, setMenuOpen] = React.useState(false)
      // On the window, under its button: inside the page a short list cut the menu, and its last entries were out of sight.
      const [menuAt, setMenuAt] = React.useState(null)
      const openMenu = (ev) => {
        const r = ev.currentTarget.getBoundingClientRect()
        setMenuAt(window.innerWidth >= 700 ? { position: 'fixed', top: r.bottom + 6, right: window.innerWidth - r.right, maxHeight: Math.max(200, window.innerHeight - r.bottom - 18) } : null)
        setMenuOpen(!menuOpen)
      }
      const [importOpen, setImportOpen] = React.useState(false)
      const [apiOpen, setApiOpen] = React.useState(false)
      const [learned, setLearned] = React.useState(null) // the apps shown to Kaby; null while unknown, and where there is no vault: then nothing of it is offered
      const [learnUrl, setLearnUrl] = React.useState(null) // the window « Teach Kaby an app », with the address it starts from
      const [learnedOpen, setLearnedOpen] = React.useState(null)
      const loadLearned = React.useCallback(async () => { const r = await kbLnCall('apps'); if (r.ok === true && Array.isArray(r.apps)) setLearned(r.apps) }, [])
      React.useEffect(() => { loadLearned(); window.addEventListener('kb-learned-changed', loadLearned); return () => window.removeEventListener('kb-learned-changed', loadLearned) }, [loadLearned])
      const [aiOpen, setAiOpen] = React.useState(false)
      const [apis, setApis] = React.useState([])
      const [sources, setSources] = React.useState([])
      // The source-connection form (null, or { kind, initial }) and the one-time webhook secret ({ name, secret, path }).
      const [sourceForm, setSourceForm] = React.useState(null)
      const [sourceSecret, setSourceSecret] = React.useState(null)
      const [recent, setRecent] = React.useState({})
      // Kybernos connections, the second mode of "Yours": null until the cloud half has answered, { offered: false } when this server
      // (or an older cloud half on this machine) does not offer it, and then the mode is not shown at all.
      const [kc, setKc] = React.useState(kept !== null ? kept.kc : null)
      // True once the connections were read (or a kept list is on screen); until then a first visit shows skeleton cards, not an empty list. `waited`: the answers
      // are slow, so stop pretending and say what is known.
      const [connsLoaded, setConnsLoaded] = React.useState(kept !== null)
      const [waited, setWaited] = React.useState(false)
      React.useEffect(() => { const t = setTimeout(() => setWaited(true), 6000); return () => clearTimeout(t) }, [])
      const [mode, setModeState] = React.useState(kbCpModeGet())
      // The field of work the person chose (`window.__KB_DOMAIN__`, published by kybernos-plugin): its apps open Discover and its word for this page
      // is the title. A change of the saved field redraws the page; without the seam nothing changes.
      const setDomTick = React.useState(0)[1]
      React.useEffect(() => {
        let stop = null
        try { if (window.__KB_DOMAIN__ && typeof window.__KB_DOMAIN__.subscribe === 'function') stop = window.__KB_DOMAIN__.subscribe(() => setDomTick((n) => n + 1)) } catch (e) { stop = null }
        return () => { try { if (typeof stop === 'function') stop() } catch (e2) { /* gone */ } }
      }, [])
      // The Kybernos add window opened for one app of Discover: { app: { slug, name, needsApiKey } }.
      const [kcAdd, setKcAdd] = React.useState(null)
      // True once the page has tried to read the server's whole catalogue (the « load the full catalog » button is for a failed try).
      const [fullTried, setFullTried] = React.useState(false)
      /** Asks the cloud half for the account's connections; gives back the view it read (null: no usable answer). */
      const reloadKc = React.useCallback(async (fresh) => {
        const r = await kbCpCloud('/connections' + (fresh === true ? '?refresh=1' : ''))
        const view = kbCpCloudView(r)
        setKc((prev) => kbCpCloudMerge(prev, view))
        return view
      }, [])
      React.useEffect(() => { reloadKc(false) }, [reloadKc])
      // Keep the list for the next visit (only once there is something real to keep: a list that was read or a kept one, and the cloud half's answer).
      React.useEffect(() => {
        if (connsLoaded !== true || kc === null) return
        kbCpYoursWrite(kbCpYoursSnap(apps, conns, hostCfg, kc))
      }, [connsLoaded, conns, hostCfg, kc, apps])
      const patchKc = React.useCallback((conn) => setKc((prev) => (prev === null || prev.offered !== true ? prev : Object.assign({}, prev, { connections: prev.connections.map((c) => (c.id === conn.id ? conn : c)) }))), [])
      // The choice also reaches the host (Settings › Connectors reads it, and kybernos-cloud stops offering its tools when Composio is chosen).
      const setMode = (m) => { setModeState(m); kbCpModeSet(m); kbCpHost('/provider', 'POST', { provider: m === 'kybernos' ? 'kybernos' : 'composio' }).catch(() => { /* a convenience: the page keeps its own state */ }) }
      const loadApis = React.useCallback(async () => {
        const r = await kbCpHost('/openapi')
        setApis(r.status === 200 && r.json !== null && r.json.ok === true && Array.isArray(r.json.items) ? r.json.items : [])
      }, [])
      const loadSources = React.useCallback(async () => {
        const r = await kbCpHost('/sources')
        setSources(r.status === 200 && r.json !== null && r.json.ok === true && Array.isArray(r.json.items) ? r.json.items : [])
      }, [])
      React.useEffect(() => { loadSources() }, [loadSources])
      React.useEffect(() => {
        let dead = false
        loadApis()
        // What Settings chose wins over what this browser remembered.
        kbCpHost('/provider').then((r) => {
          if (dead === true || r.status !== 200 || r.json === null) return
          const pv = r.json.provider
          if (pv === 'composio' || pv === 'kybernos') { const m = pv === 'kybernos' ? 'kybernos' : 'personal'; kbCpModeSet(m); setModeState(m) }
        }).catch(() => { /* the browser's own choice stays */ })
        return () => { dead = true }
      }, [])
      const touch = React.useCallback((noms) => setRecent((prev) => { const n = Object.assign({}, prev); for (const x of noms) n[x] = Date.now(); return n }), [])

      const loadConnecteurs = React.useCallback(async () => {
        const r = await kbCpHost('/connecteurs')
        if (r.status !== 200 || r.json === null || r.json.ok !== true) {
          // The host says why when it cannot list them (a corrupt or unreadable file); no answer at all stays quiet.
          if (r.json !== null && typeof r.json.error === 'string') setMcpErr(r.json.error)
          return
        }
        setHostOld(kbCpHostIsOld(r.json))
        setCx(Array.isArray(r.json.connecteurs) === true ? r.json.connecteurs : [])
        setRoots(r.json.roots !== undefined ? r.json.roots : null)
        setMcpErr(typeof r.json.error === 'string' && r.json.error.length > 0 ? r.json.error : null)
      }, [])
      React.useEffect(() => { loadConnecteurs() }, [loadConnecteurs])

      /** Refreshes the connections of the apps shown, 40 at a time, from the host (which holds the key). */
      const refresh = React.useCallback(async (list, retry) => {
        // OPT-IN retry: only the Refresh click passes retry = true. The host catalog does not depend on the
        // key, so the retry comes first; the catOk gate avoids any catalog fetch when a non-empty catalog is already held.
        if (retry === true && catOk === false) {
          try {
            const fresh = await kbCpCatalog()
            // SUCCESSFUL retry: the catalog error is cleared BEFORE any early return (otherwise a red banner would survive the reload).
            setErr(null)
            // A NON-EMPTY caller list is never overwritten: the refetch only serves to refill CATALOG/catOk.
            // Empty list: the fresh list is adopted and the grid refilled, as the mount does.
            if (!list || list.length === 0) {
              list = fresh
              if (fresh.length > 0) setApps(fresh)
            }
          } catch (e) {
            setErr(kbt('kb.cp.err.catalog') + ': ' + String((e && e.message) || e))
            // What is on screen (the kept list) stays: a failed read is not « nothing connected ».
            setConnsLoaded(true)
            return null
          }
        }
        setBusy(true)
        setErr(null)
        const sl = (list || CATALOG).map((a) => a && a.s).filter((x) => typeof x === 'string' && x.length > 0)
        const acc = {}
        // The first failure the host reports (401, 429, timeout...) is shown: an empty list that comes with an error is NOT "no app connected".
        let failure = null
        let configured = null
        for (let i = 0; i < sl.length; i += 40) {
          const r = await kbCpHost('/connections?toolkits=' + encodeURIComponent(sl.slice(i, i + 40).join(',')))
          if (r.status !== 200 || r.json === null) { failure = r.status === 0 ? 'offline' : String(r.status); break }
          if (r.json.configured === true) configured = true
          else if (configured === null) configured = false
          // No key on this machine: the next batches would say the same.
          if (configured === false) break
          if (failure === null && r.json.configured === true && typeof r.json.error === 'string' && r.json.error.length > 0) failure = r.json.error
          for (const c of (Array.isArray(r.json.connections) ? r.json.connections : [])) {
            const key = String((c && c.toolkit) || '').toLowerCase()
            if (key.length === 0) continue
            acc[key] = {
              status: String((c && c.status) || '').toLowerCase(),
              accounts: (Array.isArray(c && c.accounts) ? c.accounts : []).map((a) => ({
                id: String((a && a.id) || ''),
                label: String((a && (a.alias || a.accountType || a.id)) || ''),
                status: String((a && a.status) || '').toUpperCase(),
              })),
            }
          }
        }
        // A failed read that brought nothing keeps the list already on screen (the kept one): an error is not « nothing connected ».
        setConns((prev) => (failure !== null && Object.keys(acc).length === 0 ? prev : acc))
        setHostCfg((prev) => (configured === null ? prev : configured))
        setConnsLoaded(true)
        if (failure !== null) setErr(kbCpErrText(failure))
        setBusy(false)
        return configured
      }, [])
      // The catalog comes from the host, on demand: first need = opening the page.
      React.useEffect(() => {
        let alive = true
        kbCpCatalog().then((list) => {
          if (alive === false) return
          setReady(true)
          setApps((prev) => (prev.length > list.length ? prev : kbCpYoursApps(list, { rows: prev.filter((a) => (a.n !== undefined && CAT_BY_SLUG[a.s] === undefined)) })))
          // The whole server catalogue, for everyone (no sign-in needed to look); then, for someone with a key of their own, which of those apps are connected.
          Promise.all([refresh(list), loadAll(true)]).then((res) => { if (alive === true && res[0] === true && res[1] !== null) refresh(res[1]) })
        }).catch((e2) => { if (alive === true) { setReady(true); setErr(kbt('kb.cp.err.catalog') + ': ' + String((e2 && e2.message) || e2)) } })
        return () => { alive = false }
      }, [refresh])
      React.useEffect(() => {
        const on = () => { refresh(apps) }
        try { window.addEventListener('kbcp-key', on) } catch (e) { }
        return () => { try { window.removeEventListener('kbcp-key', on) } catch (e2) { } }
      }, [refresh, apps])

      /** Reads the server's whole catalogue (about 1,600 apps: name, categories, description, logo) through the cloud half. The cloud half asks the
       *  server's public route, so this works without any sign-in, and falls back to the account route on an older server. `quiet`: the page opening it
       *  by itself says nothing when it cannot (the local catalogue stays and the button offers to try again). Gives back the rows, or null. */
      const loadAll = async (quiet) => {
        if (quiet !== true) { setLoadingAll(true); setErr(null) }
        try {
          const r = await kbCpCloud('/connections/apps')
          const j = r.json
          const rows = r.status === 200 && j !== null && j.ok === true && Array.isArray(j.apps) ? kbCpFullRows(j.apps) : []
          if (rows.length <= CATALOG.length) throw new Error(j !== null && j.connected === false ? 'sign in to Kybernos Cloud first' : (j !== null && j.offered === false ? 'this server offers no catalog' : 'empty catalog'))
          setApps(rows)
          setReady(true)
          return rows
        } catch (e) {
          if (quiet !== true) setErr(kbt('kb.cp.err.fullcatalog') + ': ' + String((e && e.message) || e))
          return null
        } finally {
          if (quiet !== true) setLoadingAll(false)
          setFullTried(true)
        }
      }
      /** The button: read the whole catalogue, then which of its apps are connected. */
      const reloadAll = async () => {
        const rows = await loadAll(false)
        if (rows !== null) refresh(rows)
      }

      /** Connect: the host starts the connection and gives the address where the person authorizes it. */
      const connect = async (slug) => {
        setErr(null)
        setBusy(true)
        const r = await kbCpHost('/accounts', 'POST', { action: 'add', toolkit: slug })
        setBusy(false)
        if (r.status !== 200 || r.json === null || r.json.ok !== true) {
          const code = r.json !== null && r.json.code !== undefined ? String(r.json.code) : (r.status === 0 ? 'offline' : String(r.status))
          // No such route: the host half is older than this page.
          setErr(r.status === 404 && r.json === null ? kbt('kb.cp.hostold') : (code === 'no-credential' ? kbt('kb.cp.nokey') : kbCpErrText(code)))
          return
        }
        // The host only passes on an http(s) address; one that is not is never opened.
        const url = kbCpWebUrl(r.json.redirectUrl) || kbCpGetLink(slug)
        if (url !== null) {
          kbCpSaveLink(slug, url)
          window.open(url, '_blank', 'noopener')
          setAuthLinks((prev) => Object.assign({}, prev, { [slug]: url }))
        } else if (typeof r.json.redirectUrl === 'string' && r.json.redirectUrl.length > 0) setErr('Authorization link refused: it is not an http(s) address.')
        // The account shows up as "initiated": it is displayed right away.
        const conn = r.json.connection
        const show = (c) => setConns((prev) => Object.assign({}, prev, { [slug]: { status: String(c.status || ''), accounts: (Array.isArray(c.accounts) ? c.accounts : []).map((a) => ({ id: String(a.id || ''), label: String(a.alias || a.accountType || a.id || ''), status: String(a.status || '').toUpperCase() })) } }))
        if (conn !== null && conn !== undefined) show(conn)
        // Ask again until the account is ACTIVE (2 min 30): the person is authorizing in the other tab.
        const deadline = Date.now() + 150000
        const poll = async () => {
          while (Date.now() < deadline) {
            await new Promise((res) => setTimeout(res, 5000))
            const p = await kbCpHost('/connections?toolkits=' + encodeURIComponent(slug) + '&fresh=1')
            if (p.status !== 200 || p.json === null || !Array.isArray(p.json.connections) || p.json.error) continue
            const c = p.json.connections.find((x) => x && x.toolkit === slug)
            if (c === undefined) continue
            show(c)
            if ((c.accounts || []).some((a) => String(a.status).toUpperCase() === 'ACTIVE')) {
              setAuthLinks((prev) => { const n = Object.assign({}, prev); delete n[slug]; return n })
              return
            }
          }
        }
        poll()
      }

      /** Removes ONE given account. */
      const removeAccount = async (slug, accountId) => {
        setErr(null)
        const r = await kbCpHost('/accounts', 'POST', { action: 'remove', toolkit: slug, accountId: accountId })
        if (r.status !== 200 || r.json === null || r.json.ok !== true) {
          const code = r.json !== null && r.json.code !== undefined ? String(r.json.code) : (r.status === 0 ? 'offline' : String(r.status))
          setErr(r.status === 404 && r.json === null ? kbt('kb.cp.hostold') : kbt('kb.cp.err.remove') + ': ' + kbCpErrText(code))
          return
        }
        const c = r.json.connection
        if (c !== null && c !== undefined) setConns((prev) => Object.assign({}, prev, { [slug]: { status: String(c.status || ''), accounts: (Array.isArray(c.accounts) ? c.accounts : []).map((a) => ({ id: String(a.id || ''), label: String(a.alias || a.accountType || a.id || ''), status: String(a.status || '').toUpperCase() })) } }))
      }

      /** After a server was saved or imported: note it, mark it as just saved (DSH reloads in a few seconds), list again. */
      const flash = (msg) => { setCxNote(msg); setTimeout(() => setCxNote((cur) => (cur === msg ? null : cur)), 6000) }
      const savedServers = (noms, note) => {
        touch(noms)
        flash(note)
        setCxForm(null)
        setImportOpen(false)
        setVtab('mcp')
        loadConnecteurs()
      }

      // The mode in force: Kybernos connections only when this server offers them, else the person's own key, as before.
      const effMode = kbCpModeEffective(mode, kc !== null && kc.offered === true, hostCfg)
      const kcMode = effMode === 'kybernos'
      const signedNoApps = kc !== null && kc.offered === false && kc.connected === true
      const kcReady = kc !== null && kc.offered === true && kc.connected === true
      // « Yours » says « nothing connected » only once the host and the cloud half have both answered (or the answers are late); before that, a first visit shows skeleton cards.
      const yoursReady = (connsLoaded === true && kc !== null) || waited === true
      // In that mode the cards show the account's connections (the Kybernos ones), not the ones of a key that may not exist here.
      const kcAccs = {}
      if (kcMode === true && kcReady === true) for (const c of kc.connections) (kcAccs[c.toolkit] = kcAccs[c.toolkit] || []).push({ id: c.id, label: String(c.alias || (c.accountType === 'api_key' ? kbt('kb.cp.kc.type.api_key') : (kbCpAssistant() ? kbt('kb.cp.account.name') : 'OAuth'))), status: c.status === 'active' ? 'ACTIVE' : 'PENDING' })
      const accOf = (slug) => (kcMode === true ? (kcAccs[slug] || []) : ((conns[slug] || {}).accounts || []))
      const statusOf = (slug) => {
        const list = accOf(slug)
        if (list.length === 0) return null
        return list.some((a) => String(a.status).toUpperCase() === 'ACTIVE') ? 'ACTIVE' : 'PENDING'
      }
      const cats = kbCpTopCats(apps)
      // Multi-choice facet on the bar side, single-chip semantics on the page side: the
      // first type ticked filters, an empty selection means "All" (same
      // convention as the Teams view, which also reads types[0]).
      // The type facet means a category on the apps tabs and a kind (http / stdio / api) on the MCP servers tab: each tab reads only its own
      // values, so a choice made on one never empties the other.
      const KB_MCP_KINDS = ['http', 'stdio', 'api', 'source']
      const tbTypes = tbState !== null && Array.isArray(tbState.types) === true ? tbState.types.map(String) : []
      const chip = tbState === null ? chipFb : (tbTypes.filter((t) => KB_MCP_KINDS.indexOf(t) < 0)[0] || 'all')
      const mcpKinds = tbTypes.filter((t) => KB_MCP_KINDS.indexOf(t) >= 0)
      // Cards or list, the same switch as the other pages (the choice is kept per page by the toolbar state).
      const viewMode = tbState !== null && tbState.viewMode === 'list' ? 'list' : 'cards'
      const qn = q.trim().toLowerCase()
      const learnedShown = learned === null ? [] : learned.filter((a) => qn.length === 0 || (a.name + ' ' + a.host).toLowerCase().includes(qn))
      const matchQuery = (a) => kbCpMatch(a, qn)
      let list = apps.filter((a) => {
        if (chip === 'connected') return accOf(a.s).length > 0
        if (chip !== 'all') return (a.c || []).indexOf(chip) >= 0
        return true
      }).filter(matchQuery)
      // Nominal A -> Z direction until dirTouched is set (template rule);
      // without a bar (fallback outside the plugin), the catalog order is kept.
      const cpDir = tbState !== null ? ((tbState.dirTouched === true) ? (tbState.dir === 'asc' ? 'asc' : 'desc') : 'asc') : null
      if (qn.length >= 2) {
        const m = cpDir === 'desc' ? -1 : 1
        list = list.slice().sort((a, b) => (kbCpSearchRank(a, qn) - kbCpSearchRank(b, qn)) || (String(a.n).localeCompare(String(b.n), 'fr') * m))
      } else if (cpDir !== null) {
        const m = cpDir === 'asc' ? 1 : -1
        list = list.slice().sort((a, b) => String(a.n).localeCompare(String(b.n), 'fr') * m)
      }
      // Facet counters computed ON THE REST of the filters (search only,
      // type facet set aside): same convention as the plugin's kbFacetCounts.
      const facetPool = apps.filter(matchQuery)
      const facetOptions = [{ id: 'connected', label: kbt('kb.cp.chipconn'), count: facetPool.filter((a) => accOf(a.s).length > 0).length }]
      for (const c of cats.slice(0, 14)) facetOptions.push({ id: c, label: c, count: facetPool.filter((a) => (a.c || []).indexOf(c) >= 0).length })
      // Bar update: pagination reset as soon as the search or the facet moves,
      // and dirTouched set as soon as a direction is expressed.
      const onCpUpdate = (patch) => {
        if (patch === null || typeof patch !== 'object') return
        if (patch.query !== undefined || patch.types !== undefined) setPage(1)
        if (patch.dir !== undefined) tbPair[1](Object.assign({}, patch, { dirTouched: true }))
        else tbPair[1](patch)
      }
      // (Discover) Known apps pinned at the HEAD of the grid: a stable sort that
      // moves only the POPULAR slugs above the rest and keeps the existing
      // A -> Z order inside both groups. Pagination is computed after the pin,
      // so the known apps always land on page 1.
      list = list.slice().sort((a, b) => (POPULAR.indexOf(a.s) >= 0 ? 0 : 1) - (POPULAR.indexOf(b.s) >= 0 ? 0 : 1))
      // With no search and no filter the known apps get their own section above the catalogue, drawn with the SAME cards;
      // the catalogue below (and its pages) is what is left. Any search or filter shows one list, as before.
      const popSplit = qn.length === 0 && chip === 'all'
      // The field's own apps come first (the Connections the saved field names for its goals, those of the goals the person ticked first), drawn with
      // the same cards and tagged with their goal; an app shown there is not repeated below.
      const fieldSeam = (() => { try { const d = window.__KB_DOMAIN__; return d !== null && d !== undefined && typeof d.field === 'function' ? d : null } catch (e) { return null } })()
      let fieldInfo = null
      let fieldWant = []
      try { fieldInfo = fieldSeam !== null ? fieldSeam.field() : null; fieldWant = fieldInfo !== null ? fieldSeam.connectors() : [] } catch (e) { fieldInfo = null; fieldWant = [] }
      // The apps the automations need and that are not connected come first, then the field's, then the popular ones: one list, no section titles.
      const needView = (() => { const st = kbCpMenuStore(); const v = st === null ? null : st.get('connectors'); return v !== null && v !== undefined && Array.isArray(v.slugs) ? v : { need: 0, slugs: [], by: {} } })()
      const needBy = (sl) => kbt('kb.cp.needBy').replace('{who}', kbCpNeedWho((needView.by || {})[sl], kbt))
      const needTag = (sl) => h('span', { className: 'kbcp-needtag' }, h('i', { className: 'kb-ping', 'aria-hidden': 'true' }), h('span', { className: 'kbcp-needtxt' }, needBy(sl)))
      const needLoss = (sl) => kbt(kbCpNeedLossKey(((kbCpMenuStore() !== null ? kbCpNeedKinds() : {})[sl]), ((needView.by || {})[sl] || []).length))
      const needApps = needView.slugs.map((sl) => apps.find((a) => a.s === sl)).filter((a) => a !== undefined)
      const fieldList = popSplit ? fieldWant.map((w) => ({ a: list.find((a) => a.s === w.app), goal: w.goal })).filter((x) => x.a !== undefined && needView.slugs.indexOf(x.a.s) < 0) : []
      const inField = (sl) => fieldList.some((x) => x.a.s === sl)
      const inNeed = (sl) => needView.slugs.indexOf(sl) >= 0
      const popList = popSplit ? POPULAR.filter((sl) => !inField(sl) && !inNeed(sl)).map((sl) => list.find((a) => a.s === sl)).filter((a) => a !== undefined) : []
      const mainList = popSplit ? list.filter((a) => POPULAR.indexOf(a.s) < 0 && !inField(a.s) && !inNeed(a.s)) : list
      const pages = Math.max(1, Math.ceil(mainList.length / PAGE))
      const cur = Math.min(page, pages)
      const shown = mainList.slice((cur - 1) * PAGE, cur * PAGE)
      const learnedN = learned === null ? 0 : learned.length
      const totalConn = Object.values(conns).reduce((n, v) => n + ((v && v.accounts) ? v.accounts.length : 0), 0)
      const yoursHas = kbCpYoursHas(conns, kc)

      const openApp = (a) => setOpen(a)
      const closeApp = () => setOpen(null)
      const accountRow = (slug, a) => {
        const on = String(a.status).toUpperCase() === 'ACTIVE'
        return h('div', { className: 'kb7-acc', key: a.id || Math.random() },
          h('span', { style: { width: 9, height: 9, borderRadius: 5, background: on ? '#22c55e' : '#facc15', flex: 'none' } }),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { className: 'kb7-accname' }, a.label || a.id || kbt('kb.cp.account')),
            h('div', { className: 'kb7-accid', title: a.id }, (typeof a.id === 'string' && a.id.length > 12) ? (a.id.slice(0, 5) + '\u2022\u2022\u2022\u2022' + a.id.slice(-3)) : a.id),
            h('div', { className: 'kb7-accst ' + (on ? 'on' : 'pend') }, on ? kbt('kb.cp.active') : kbt('kb.cp.pend'))),
          // The account's own connections are managed in Yours › Kybernos connections, not from here.
          kcMode === true ? null : h('button', { type: 'button', className: 'kbcp-btn', title: kbt('kb.cp.remove'), onClick: (e) => { e.stopPropagation(); removeAccount(slug, a.id) } }, Icon('trash', 13)))
      }

      /** « Add a connection », for someone who can: Kybernos account (the add window, opened for this app) or their own key (the host). */
      const addConn = (a) => {
        if (kcMode === true) { setKcAdd({ app: { slug: a.s, name: a.n, needsApiKey: a.k === true } }); closeApp(); return }
        connect(a.s)
      }
      // Nothing yet lets this person connect: no key on this machine, or a Kybernos account that is not signed in (or whose plan has no connections).
      const needGate = kcMode === true ? (kcReady === false || kc.entitled === false) : hostCfg === false
      /** Signed in from the gate: carry on with the app the person picked, if the plan allows it (else the gate now says why). */
      const gateSignedIn = async (a) => {
        setMode('kybernos')
        const v = await reloadKc(false)
        if (v !== null && v.offered === true && v.connected === true && v.entitled !== false) { setKcAdd({ app: { slug: a.s, name: a.n, needsApiKey: a.k === true } }); closeApp() }
      }
      const gateKeySaved = (a) => { setMode('personal'); connect(a.s) }
      /** The Kybernos add window linked an app: go to Yours, where the pending row opens the authorization page and follows it. */
      const kcLinked = (res) => {
        setKcAdd(null)
        const url = kbCpWebUrl(res.redirectUrl)
        if (url !== null) {
          kbCpSaveLink('kc:' + res.connection.id, url)
          try { window.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* the pending row keeps a button that opens it */ }
          flash(kbtOpen('kb.cp.kc.done.opened').replace('{app}', res.app.name))
        } else flash(kbt('kb.cp.kc.done.active').replace('{app}', res.app.name))
        setVtab('yours')
        reloadKc(false)
      }

      const modal = () => {
        if (open === null) return null
        const a = open
        const accs = accOf(a.s)
        const link = kbCpWebUrl(authLinks[a.s]) || kbCpGetLink(a.s)
        return h('div', { className: 'kb7-overlay', onClick: closeApp },
          h('div', { className: 'kb7-modal', onClick: (e) => e.stopPropagation() },
            h('div', { className: 'kb7-mhead' },
              AppLogo(a.s, 44),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { className: 'kb7-mname' }, a.n),
                h('div', { className: 'kb7-mcat' }, (a.c || []).slice(0, 3).join(' · '))),
              h('button', { type: 'button', className: 'kbcp-btn', onClick: closeApp, 'aria-label': kbt('kb.cp.close') }, Icon('x', 14))),
            a.d ? h('p', { className: 'kb7-mdesc' }, a.d) : null,
            accs.length > 0
              ? h('div', null, accs.map((x) => accountRow(a.s, x)))
              : h('div', { className: 'kb7-empty', style: { padding: '10px 0' } }, kbt('kb.cp.noacc')),
            link ? h('div', { className: 'kb7-auth', style: { marginTop: 12 } },
              h('div', { className: 'kb7-authrow' }, Icon('ext', 15), kbtOpen('kb.cp.wait')),
              h('a', { href: link, target: '_blank', rel: 'noopener', className: 'kbcp-btn primary', style: { textDecoration: 'none' } }, Icon('link', 13), kbt('kb.cp.openlink')),
              h('button', { type: 'button', className: 'kbcp-btn', title: kbt('kb.cp.dismiss'), onClick: () => { kbCpDropLink(a.s); setAuthLinks((prev) => { const n = Object.assign({}, prev); delete n[a.s]; return n }) } }, Icon('x', 13), kbt('kb.cp.dismiss'))) : null,
            needGate === true
              ? h(ConnectGate, { key: a.s, app: a, signedNoApps, account: kc !== null && kc.offered === true, plan: kcMode === true && kcReady === true && kc.entitled === false, web: kc !== null && kc.offered === true ? kc.web : null, total: apps.length, onSignedIn: () => gateSignedIn(a), onKeySaved: () => gateKeySaved(a) })
              : h('div', { className: 'kb7-actions' },
                h('button', { type: 'button', className: 'kbcp-btn primary', disabled: busy, 'data-kb': 'add-connection', onClick: () => addConn(a) }, Icon('plus', 14), kbt('kb.cp.addconn')))
          ))
      }

      // (29/09) App card shared by "Yours" and "Discover":
      // one single rendering, no clone card that drifts.
      // Skeleton cards while the apps are read for the first time: the card's own classes, so the grid does not move when the
      // data lands. One helper for every list of the GUI, published by the core plugin (window.__KB_SKEL__); without it the
      // line of text shows, as before.
      const skelCards = (n) => {
        let k = null
        try { k = window.__KB_SKEL__ } catch (e) { k = null }
        if (k === null || k === undefined || typeof k.bone !== 'function' || typeof k.wrap !== 'function') return null
        return k.wrap(kbt('kb.cp.loading'), '', h('div', { className: 'kb7-grid' }, Array.from({ length: n }, (_, i) => h('div', { key: 'sk' + i, className: 'kb7-card kb-sk-row' },
          h('div', { className: 'kb7-lr' }, k.bone(42, 42, null, 12),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 } }, k.bone(i % 2 === 0 ? '55%' : '40%', 14), k.bone('30%', 11))),
          h('div', { className: 'kb7-desc', style: { display: 'flex', flexDirection: 'column', gap: 7 } }, k.bone('94%', 10), k.bone('72%', 10)),
          h('div', { className: 'kb7-foot' }, k.bone(70, 22, 'pill'))))))
      }
      const appCard = (a, inPop, tag) => {
        const st = statusOf(a.s)
        const accs = accOf(a.s)
        return h('button', { type: 'button', className: 'kb7-card', key: a.s, onClick: () => openApp(a) },
          h('div', { className: 'kb7-lr' }, AppLogo(a.s, 42),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'kb7-name' }, a.n),
              h('div', { className: 'kb7-cat' }, kbCpCat((a.c || [])[0])))),
          // V1-12 (video review): `kb7-desc` clamps to two lines (-webkit-line-clamp:2) and carried no title — the rest of
          // the description was unreachable. Same for the single-line list row below.
          h('div', { className: 'kb7-desc', title: a.d || undefined }, a.d || ''),
          accs.length > 0 ? h('div', { className: 'kb7-bars' }, accs.map((x, i) => h('span', { key: i, className: 'kb7-bar' + (String(x.status).toUpperCase() === 'ACTIVE' ? '' : ' pend') }))) : null,
          h('div', { className: 'kb7-foot' },
            st !== null ? h('span', { className: 'kb7-pill' + (st === 'ACTIVE' ? '' : ' pend') }, st === 'ACTIVE' ? kbt('kb.cp.connected') : kbt('kb.cp.pend')) : h('span', null),
            POPULAR.indexOf(a.s) >= 0 && inPop !== true && tag === undefined ? h('span', { className: 'kb7-pill pop' }, kbt('kb.cp.popular')) : null,
            tag !== undefined ? h('span', { className: 'kb7-pill fld', 'data-kb': 'field-goal' }, tag) : null,
            accs.length > 1 ? h('span', { className: 'kb7-cat' }, accs.length + ' ' + kbt('kb.cp.accounts')) : null))
      }
      // "Yours": linked apps (at least one account), A -> Z, without
      // inheriting the search/facet that belongs to "Discover".
      // (01/10) The search / filter / sort bar is the SAME on both tabs: "Yours"
      // shares it (search + category + direction), instead of ignoring every filter.
      const yoursPool = apps.filter((a) => accOf(a.s).length > 0)
      const yoursCats = []
      for (const a of yoursPool) for (const c of (a.c || [])) if (yoursCats.indexOf(c) < 0) yoursCats.push(c)
      const yoursChip = (chip !== 'all' && chip !== 'connected' && yoursCats.indexOf(chip) >= 0) ? chip : 'all'
      const yoursMatch = (a) => matchQuery(a) && (yoursChip === 'all' || (a.c || []).indexOf(yoursChip) >= 0)
      const yoursDir = cpDir === 'desc' ? -1 : 1
      const yoursList = yoursPool.filter(yoursMatch).slice().sort((a, b) => String(a.n).localeCompare(String(b.n), 'fr') * yoursDir)
      const yoursFacet = yoursCats.slice(0, 14).map((c) => ({ id: c, label: c, count: yoursPool.filter(matchQuery).filter((a) => (a.c || []).indexOf(c) >= 0).length }))
      const kindOfServer = (c) => (c.transport === 'streamable-http' ? 'http' : 'stdio')
      const hay = (...parts) => parts.map((x) => String(x === null || x === undefined ? '' : x)).join(' ').toLowerCase()
      const mcpDir = cpDir === 'desc' ? -1 : 1
      const cxShown = cx
        .filter((c) => qn.length === 0 || hay(c.nom, c.url, c.command).indexOf(qn) >= 0)
        .filter((c) => mcpKinds.length === 0 || mcpKinds.indexOf(kindOfServer(c)) >= 0)
        .slice().sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr') * mcpDir)
      const apisShown = apis
        .filter((a) => qn.length === 0 || hay(a.name, a.title, a.host).indexOf(qn) >= 0)
        .filter((a) => mcpKinds.length === 0 || mcpKinds.indexOf('api') >= 0)
        .slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr') * mcpDir)
      const sourcesShown = sources
        .filter((s) => qn.length === 0 || hay(s.name, s.kind, s.url, s.brokerUrl, s.topic, s.host).indexOf(qn) >= 0)
        .filter((s) => mcpKinds.length === 0 || mcpKinds.indexOf('source') >= 0)
        .slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr') * mcpDir)
      const mcpFacet = ['http', 'stdio', 'api', 'source'].map((k) => ({ id: k, label: k === 'api' ? kbt('kb.cp.api.tag') : (k === 'source' ? kbt('kb.cp.src.tag') : k), count: k === 'api' ? apis.length : (k === 'source' ? sources.length : cx.filter((c) => kindOfServer(c) === k).length) })).filter((o) => o.count > 0)
      const gridCls = viewMode === 'list' ? 'kb7-list' : 'kb7-grid'
      // One app, as a card or as a row: the same facts, the same click.
      const appRow = (a, inPop, tag) => {
        const st = statusOf(a.s)
        const accs = accOf(a.s)
        return h('button', { type: 'button', className: 'kb7-row', key: a.s, onClick: () => openApp(a) },
          AppLogo(a.s, 30),
          h('div', { className: 'kb7-rowid' }, h('div', { className: 'kb7-name' }, a.n), h('div', { className: 'kb7-cat' }, kbCpCat((a.c || [])[0]))),
          h('div', { className: 'kb7-rowdesc', title: a.d || undefined }, a.d || ''),
          h('div', { className: 'kb7-rowend' },
            st !== null ? h('span', { className: 'kb7-pill' + (st === 'ACTIVE' ? '' : ' pend') }, st === 'ACTIVE' ? kbt('kb.cp.connected') : kbt('kb.cp.pend')) : null,
            POPULAR.indexOf(a.s) >= 0 && inPop !== true && tag === undefined ? h('span', { className: 'kb7-pill pop' }, kbt('kb.cp.popular')) : null,
            tag !== undefined ? h('span', { className: 'kb7-pill fld', 'data-kb': 'field-goal' }, tag) : null,
            accs.length > 1 ? h('span', { className: 'kb7-cat' }, accs.length + ' ' + kbt('kb.cp.accounts')) : null))
      }
      const appItem = (a, inPop, tag) => (viewMode === 'list' ? appRow(a, inPop, tag) : appCard(a, inPop, tag))
      // Signed in, but this server does not carry the app connections: « Not signed in » would be false.
      // Who the person connects as, beside the tabs: the catalogue is open to everyone, only connecting needs an account or a key.
      const sessionPill = kcMode === true
        ? h('span', { className: 'kbcp-sess' + (kcReady === true ? ' ok' : ''), title: kbt('kb.cp.sess.tip'), 'data-kb': 'session' }, kbt(kcReady === true ? 'kb.cp.sess.kc' : 'kb.cp.sess.anon'))
        : (hostCfg === null || (hostCfg !== true && signedNoApps) ? null : h('span', { className: 'kbcp-sess' + (hostCfg === true ? ' ok' : ''), title: kbt('kb.cp.sess.tip'), 'data-kb': 'session' }, kbt(hostCfg === true ? 'kb.cp.sess.key' : 'kb.cp.sess.anon')))
      // The add menu is the page's primary action: a value, so the header can put it where the template wants it.
      // It adds an MCP server (or an API of your own): not offered in the Assistant display, which keeps only « Teach Kaby an app ».
      const addWrap = assistant && learned === null ? null : h('div', { className: 'kbcp-addwrap' },
              h('button', { type: 'button', className: 'kb8-primary', 'data-kb': 'connector-create', 'aria-haspopup': 'menu', 'aria-expanded': menuOpen ? 'true' : 'false', style: { flex: 'none', height: 38, padding: '0 14px', fontSize: 13, borderRadius: 10 }, disabled: hostOld, onClick: openMenu }, Icon('plus', 16), kbt('kb.cp.add'), Icon('chev', 14)),
              menuOpen ? h('div', { className: 'kbcp-menu', role: 'menu', style: menuAt !== null ? menuAt : undefined },
                learned === null ? null : h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-learn', onClick: () => { setMenuOpen(false); setLearnUrl('') } }, Icon('eye', 16),
                  h('span', { className: 'kbcp-mtxt' }, h('span', { style: { display: 'flex', width: '100%', alignItems: 'center', gap: 8 } }, kbt('kb.cp.add.learn'), h('span', { className: 'kbcp-new' }, kbt('kb.cp.add.new'))), h('small', null, kbt('kb.cp.add.learnhint')))),
                assistant ? null : h(React.Fragment, null,
                learned === null ? null : h('hr', null),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-form', onClick: () => { setMenuOpen(false); setCxForm({ initial: null }) } }, Icon('form', 16), h('span', { className: 'kbcp-mtxt' }, kbt('kb.cp.add.form'), h('small', null, kbt('kb.cp.add.formhint')))),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-json', onClick: () => { setMenuOpen(false); setImportOpen(true) } }, Icon('braces', 16), h('span', { className: 'kbcp-mtxt' }, kbt('kb.cp.add.json'), h('small', null, kbt('kb.cp.add.jsonhint')))),
                h('hr', null),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-api', onClick: () => { setMenuOpen(false); setApiOpen(true) } }, Icon('globe', 16),
                  h('span', { className: 'kbcp-mtxt' }, h('span', { style: { display: 'flex', width: '100%', alignItems: 'center', gap: 8 } }, kbt('kb.cp.add.api'), h('span', { className: 'kbcp-new' }, kbt('kb.cp.add.new'))), h('small', null, kbt('kb.cp.add.apihint')))),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-web', onClick: () => { setMenuOpen(false); setSourceForm({ kind: 'web-stream', initial: null }) } }, Icon('globe', 16),
                  h('span', { className: 'kbcp-mtxt' }, kbt('kb.cp.add.web'), h('small', null, kbt('kb.cp.add.webhint')))),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-audio', onClick: () => { setMenuOpen(false); setSourceForm({ kind: 'audio-stream', initial: null }) } }, Icon('audio', 16),
                  h('span', { className: 'kbcp-mtxt' }, kbt('kb.cp.add.audio'), h('small', null, kbt('kb.cp.add.audiohint')))),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-mqtt', onClick: () => { setMenuOpen(false); setSourceForm({ kind: 'mqtt', initial: null }) } }, Icon('radio', 16),
                  h('span', { className: 'kbcp-mtxt' }, kbt('kb.cp.add.mqtt'), h('small', null, kbt('kb.cp.add.mqtthint')))),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-webhook', onClick: () => { setMenuOpen(false); setSourceForm({ kind: 'webhook', initial: null }) } }, Icon('webhook', 16),
                  h('span', { className: 'kbcp-mtxt' }, kbt('kb.cp.add.webhook'), h('small', null, kbt('kb.cp.add.webhookhint')))),
                h('button', { type: 'button', role: 'menuitem', 'data-kb': 'add-ai', onClick: () => { setMenuOpen(false); setAiOpen(true) } }, Icon('sparkles', 16),
                  h('span', { className: 'kbcp-mtxt' }, h('span', { style: { display: 'flex', width: '100%', alignItems: 'center', gap: 8 } }, kbt('kb.cp.add.ai'), h('span', { className: 'kbcp-new' }, kbt('kb.cp.add.new'))), h('small', null, kbt('kb.cp.add.aihint')))))) : null)
      // No items on the tab: no bar (the template), and the action alone keeps its place.
      const barShown = vtab === 'mcp' ? cx.length + apis.length + sources.length > 0 : (vtab === 'discover' ? apps.length > 0 : learnedN > 0 || (kcMode ? kc.connections.length > 0 : yoursPool.length > 0))
      // The animated help of the page (the Suite publishes window.__KB_HELP__.Intro): it opens the first time the page is visited, and the card
      // of the « ? How it works » button can bring it back. The words are the page's own.
      const introNode = (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Intro
        ? h(window.__KB_HELP__.Intro, {
          id: 'kybernos-composio',
          title: kbt('kb.cp.intro.title'),
          caption: kbtOpen('kb.cp.intro.caption'),
          steps: [{ t: kbt('kb.cp.intro.s1t'), b: kbt('kb.cp.intro.s1b') }, { t: kbt('kb.cp.intro.s2t'), b: kbtOpen('kb.cp.intro.s2b') }, { t: kbt('kb.cp.intro.s3t'), b: kbt('kb.cp.intro.s3b') }],
          mock: { bar: kbt('kb.cp.title'), rows: [kbt('kb.cp.intro.m.row')], hot: kbt('kb.cp.intro.m.hot'), states: [kbt('kb.cp.intro.m.st1'), kbt('kb.cp.pend'), kbt('kb.cp.connected')], actions: [kbt('kb.cp.addconn'), kbt('kb.cp.intro.m.wait'), kbt('kb.cp.intro.m.allow')] }
        })
        : null)
      const kbPageTitle = (() => { try { const l = fieldSeam !== null ? fieldSeam.label('connectors') : null; return typeof l === 'string' && l.trim() !== '' ? l : kbt('kb.cp.title') } catch (e) { return kbt('kb.cp.title') } })()
      return h('div', { className: 'kb7-root' },
        // ── Header: Agent Teams gabarit (kb6-headrow / kb6-headcol / kb6-titlerow).
        // Same structure as the Kybers page: title + "?" help glued to it, subtitle
        // under, primary action on the RIGHT of the header row (.kb6-headacts).
        // The kb6-* and kb8-* styles belong to the kybernos bundle's stylesheet,
        // which is already in the document where this page mounts (its Resources pivot).
        h('div', { className: 'kb6-headrow' },
          h('div', { className: 'kb6-headcol' },
            h('div', { className: 'kb6-titlerow' },
              typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null,
              h('h1', { className: 'kb6-title' }, kbPageTitle),
              // The Suite's « ? How it works » button, the one form of the help button on every page (its card is help.json); the page's description is the first line of that card.
              typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-composio', lead: kbt('kb.cp.sub'), title: kbPageTitle }) : null),
            kbSubFallback('kb8-sub', kbt('kb.cp.sub'), { title: kbt('kb.cp.sub') })),
          // The settings of the apps (Composio or Kybernos Cloud): a window of the core, opened from here.
          typeof window !== 'undefined' && window.__KB_SETTINGS_GEAR__ ? h(window.__KB_SETTINGS_GEAR__, { page: 'kybernos-composio', dataKb: 'apps-settings' }) : null,
          typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'connectors', title: kbPageTitle }) : null,
          // Same visual language as "Create with AI" on the other pages (class kb8-primary of the
          // kybernos bundle). It always adds an MCP server: with a form, or by pasting the JSON of a documentation.
          // The bar sits in the header row with the primary action as its trailing item (the template of Agent Teams, Creations, Automations and
          // Workspaces); with nothing to list there is no bar and the action alone takes its place.
          (kbTb !== null && barShown === true ? h(kbTb.KbToolbar, {
            page: true,
            barScope: 'apps.' + vtab,
            state: Object.assign({}, tbState, { dir: cpDir }),
            onUpdate: onCpUpdate,
            searchPlaceholder: kbt('kb.cp.search'),
            sortOptions: [{ id: 'name', label: kbt('kbui.sort.az') }],
            facets: { type: { options: vtab === 'mcp' ? mcpFacet : (vtab === 'discover' ? facetOptions : (kcMode ? [] : yoursFacet)) } },
            total: vtab === 'mcp' ? cx.length + apis.length + sources.length : (vtab === 'discover' ? apps.length : learnedN + (kcMode ? kc.connections.length : yoursPool.length)),
            shown: vtab === 'mcp' ? cxShown.length + apisShown.length + sourcesShown.length : (vtab === 'discover' ? list.length : learnedShown.length + (kcMode ? kc.connections.length : yoursList.length)),
            hideView: vtab === 'yours' && kcMode === true,
            views: ['cards', 'list'],
            showFav: false,
            trailing: addWrap,
          }) : h('div', { className: 'kb6-headacts' }, addWrap))),
        introNode,
        // Control row ("Resources" mockup 29/09): pill sub-tabs on the LEFT,
        // search/filters/sort block on the RIGHT: same design
        // and same position as the other pages, the content varies by tab.
        h('div', { className: 'kb7-ctlrow' },
          h('div', { className: 'kb7-subtabs', role: 'tablist' },
            h('button', { type: 'button', role: 'tab', 'aria-selected': vtab === 'discover' ? 'true' : 'false', className: 'kb7-subtab' + (vtab === 'discover' ? ' on' : ''), 'data-kb': 'subtab-discover', onClick: () => setVtab('discover') },
              kbt('kb.cp.tab.discover'), apps.length > 0 ? h('span', { className: 'kb7-cxcount' }, String(apps.length)) : null),
            h('button', { type: 'button', role: 'tab', 'aria-selected': vtab === 'yours' ? 'true' : 'false', className: 'kb7-subtab' + (vtab === 'yours' ? ' on' : ''), 'data-kb': 'subtab-yours', onClick: () => setVtab('yours') },
              kbt('kb.cp.tab.yours'), (kcMode ? kc.count : totalConn) + learnedN > 0 ? h('span', { className: 'kb7-cxcount' }, String((kcMode ? kc.count : totalConn) + learnedN)) : null),
            assistant ? null : h('button', { type: 'button', role: 'tab', 'aria-selected': vtab === 'mcp' ? 'true' : 'false', className: 'kb7-subtab' + (vtab === 'mcp' ? ' on' : ''), 'data-kb': 'subtab-mcp', onClick: () => setVtab('mcp') },
              kbt('kb.cp.tab.mcp'), cx.length + apis.length + sources.length > 0 ? h('span', { className: 'kb7-cxcount' }, String(cx.length + apis.length + sources.length)) : null)),
          // Refresh and « load the full catalog » belong to Discover: on the tabs' row, so the bar stays the same on every tab.
          vtab === 'discover' && kbTb !== null ? h('div', { className: 'kb7-discact' },
            sessionPill,
            h('button', { type: 'button', className: 'kbcp-btn', disabled: busy || loadingAll, onClick: () => refresh(apps, true), title: kbt('kb.cp.refresh') }, Icon('refresh', 13)),
            apps.length <= CATALOG.length && fullTried === true ? h('button', { type: 'button', className: 'kbcp-btn kb7-more', disabled: loadingAll, onClick: reloadAll }, loadingAll ? kbt('kb.cp.loading') : kbt('kb.cp.loadall')) : null) : null),
        // (01/10) The status banners go UNDER the control row: their
        // appearance no longer moves the title or the row (tab parity).
        (vtab === 'yours' && kcMode === false && ready === true && yoursReady === true && hostCfg === false && Object.keys(conns).length === 0) ? h('div', { className: 'kb7-nokey' }, Icon('key', 15), kbt('kb.cp.nokey')) : null,
        err !== null && (vtab !== 'yours' || kcMode === false) ? h('div', { className: 'kbcp-err', role: 'alert' }, err) : null,
        // ── Tes connexions ──────────────────────────────────────────────────
        vtab === 'yours' ? h('div', { className: 'kb7-panel' },
          kc !== null && kc.offered === true ? h('div', { className: 'kbcp-modebar' },
            h('div', { className: 'kb7-fseg', role: 'group', 'aria-label': kbt('kb.cp.kc.mode.label') },
              h('button', { type: 'button', className: kcMode ? '' : 'on', 'aria-pressed': kcMode ? 'false' : 'true', 'data-kb': 'mode-personal', onClick: () => setMode('personal') }, kbt('kb.cp.kc.mode.personal')),
              h('button', { type: 'button', className: kcMode ? 'on' : '', 'aria-pressed': kcMode ? 'true' : 'false', 'data-kb': 'mode-kybernos', onClick: () => setMode('kybernos') }, kbt('kb.cp.kc.mode.kybernos'))),
            h('span', { className: 'kbcp-help2' }, kbt(kcMode ? 'kb.cp.kc.mode.hint.kybernos' : 'kb.cp.kc.mode.hint.personal'))) : null,
          // The apps the automations ask for and that are not connected come first, in dashed cards that pulse: connecting them is the next step.
          needApps.length > 0 ? h('div', { className: gridCls + ' kbcp-needgrid', 'data-kb': 'yours-need' },
            needApps.map((a) => h('div', { key: 'nd-' + a.s, className: 'kbcp-needwrap', 'data-kb': 'need-card', 'data-app': a.s },
              appItem(a, true),
              h('div', { className: 'kbcp-needwhy' },
                h('div', { className: 'kbcp-needby', 'data-kb': 'need-by' }, h('i', { className: 'kb-ping', 'aria-hidden': 'true' }), h('span', null, needBy(a.s))),
                h('div', { className: 'kbcp-needloss', 'data-kb': 'need-loss' }, needLoss(a.s)),
                h('div', { className: 'kbcp-needacts' },
                  h('button', { type: 'button', className: 'kbcp-btn primary kbcp-needgo', 'data-kb': 'need-connect', onClick: () => openApp(a) }, kbt('kb.cp.needConnect').replace('{app}', a.n)),
                  h('button', { type: 'button', className: 'kbcp-btn kbcp-needlater', 'data-kb': 'need-later', onClick: () => kbCpNeedDismiss(a.s, 'later') }, kbt('kb.cp.needLater')),
                  h('button', { type: 'button', className: 'kbcp-btn kbcp-needlater', 'data-kb': 'need-never', onClick: () => kbCpNeedDismiss(a.s, 'never') }, kbt('kb.cp.needNever'))))))) : null,
          learnedShown.length > 0 ? h('div', { className: 'kb7-grid', 'data-kb': 'learned-grid' }, learnedShown.map((a) => h(LearnCard, { key: a.id, app: a, open: () => setLearnedOpen(a.id) }))) : null,
          kcMode ? h(KybernosPanel, { kc: kc, reload: reloadKc, patch: patchKc, flash: flash, note: cxNote, query: qn }) : yoursList.length === 0 && learnedShown.length > 0 ? null : yoursList.length === 0
            ? (ready === true && yoursReady === true ? h('div', { className: 'kb7-emptybox' },
                // Mini illustration (plain inline SVG, no image) when NOTHING is
                // connected yet: a plug, plus the existing sentence and the
                // "browse the catalog" action.
                yoursPool.length > 0 ? null : kbCpEmptyArt(),
                h('div', { className: 'kb7-empty' }, yoursPool.length > 0 ? kbt('kb.cp.empty') : (err !== null ? err : kbt('kb.cp.yours.empty'))),
                yoursPool.length > 0 ? null : h('button', { type: 'button', className: 'kbcp-btn', onClick: () => setVtab('discover') }, kbt('kb.cp.yours.go'))) : (skelCards(6) || h('div', { className: 'kb7-emptybox' }, h('div', { className: 'kb7-empty' }, kbt('kb.cp.loading')))))
            : h('div', { className: gridCls }, yoursList.map((a) => appItem(a)))
        ) : null,
        // ── MCP servers ─────────────────────────────────────────────────────
        vtab === 'mcp' ? h('div', null,
          cx.length > 0 || (apis.length === 0 && sources.length === 0) ? h(McpPanel, { items: cxShown, view: viewMode, filtered: cx.length > 0 && cxShown.length === 0, hostOld: hostOld, error: mcpErr, note: cxNote, recent: recent, touch: touch, reload: loadConnecteurs, toast: flash, edit: (c) => setCxForm({ initial: c }) }) : null,
          apisShown.length > 0 ? h(ApiList, { items: apisShown, view: viewMode, reload: loadApis, toast: flash }) : null,
          sourcesShown.length > 0 ? h(SourceList, { items: sourcesShown, view: viewMode, toast: flash, onEdit: (it) => setSourceForm({ kind: it.kind, initial: it }), onRemoved: () => { loadSources(); flash(kbt('kb.cp.src.removed')) } }) : null,
          cx.length + apis.length + sources.length > 0 && cxShown.length + apisShown.length + sourcesShown.length === 0 ? h('div', { className: 'kb7-emptybox' }, h('div', { className: 'kb7-empty' }, kbt('kb.cp.empty'))) : null) : null,
        // ── Discover ────────────────────────────────────────────────────────
        vtab === 'discover' ? h('div', { className: 'kb7-panel' },
          // The unified bar lives in the control row above;
          // fallback without the plugin: search field + chips here.
          kbTb !== null ? null : h('input', { className: 'kb7-search', value: q, placeholder: kbt('kb.cp.search'), onChange: (e) => { setQFb(e.target.value); setPage(1) } }),
          kbTb !== null ? null : h('div', { className: 'kb7-chips' },
            h('button', { type: 'button', className: 'kb7-chip' + (chip === 'all' ? ' on' : ''), onClick: () => { setChipFb('all'); setPage(1) } }, kbt('kb.cp.chipall') + ' · ' + apps.length),
            h('button', { type: 'button', className: 'kb7-chip' + (chip === 'connected' ? ' on' : ''), onClick: () => { setChipFb('connected'); setPage(1) } }, kbt('kb.cp.chipconn') + (totalConn > 0 ? ' · ' + totalConn : '')),
            cats.slice(0, 14).map((c) => h('button', { type: 'button', key: c, className: 'kb7-chip' + (chip === c ? ' on' : ''), onClick: () => { setChipFb(c); setPage(1) } }, c)),
            h('button', { type: 'button', className: 'kbcp-btn', disabled: busy || loadingAll, onClick: () => refresh(apps, true), title: kbt('kb.cp.refresh') }, Icon('refresh', 13)),
            apps.length <= CATALOG.length && fullTried === true ? h('button', { type: 'button', className: 'kbcp-btn kb7-more', disabled: loadingAll, onClick: reloadAll }, loadingAll ? kbt('kb.cp.loading') : kbt('kb.cp.loadall')) : null),
          (ready === false || (busy === true && Object.keys(conns).length === 0)) && shown.length === 0 && skelCards(9) !== null ? skelCards(9)
            : (ready === false || (busy === true && Object.keys(conns).length === 0) ? h('div', { className: 'kb7-empty' }, kbt('kb.cp.loading')) : null),
          h('div', { className: gridCls, 'data-kb': 'discover-grid' },
            (popSplit ? needApps.map((a) => appItem(a, true, needTag(a.s))) : []),
            fieldList.map((x) => appItem(x.a, true, h('span', { className: 'kbcp-needtag', style: { '--kb7-fld': fieldInfo !== null ? fieldInfo.accent : undefined } }, h('i', { className: 'kb7-fdot', 'aria-hidden': 'true', title: fieldInfo !== null ? fieldInfo.name : undefined }), x.goal))),
            popList.map((a) => appItem(a, true)),
            shown.map((a) => appItem(a))),
          ready === true && list.length === 0 && busy === false ? h('div', { className: 'kb7-emptybox' }, h('div', { className: 'kb7-empty' }, kbt('kb.cp.empty')),
            learned !== null && qn.length > 0 ? h('button', { type: 'button', className: 'kbcp-btn primary', 'data-kb': 'learn-search', onClick: () => setLearnUrl(kbLnUrl(qn) !== null ? qn : '') }, Icon('eye', 14), kbt('kb.cp.ln.search')) : null) : null,
          pages > 1 ? h('div', { className: 'kb7-chips', style: { justifyContent: 'center' } },
            h('button', { type: 'button', className: 'kbcp-btn', disabled: cur <= 1, onClick: () => setPage(cur - 1) }, '‹'),
            h('span', { className: 'kb7-cat' }, cur + ' / ' + pages),
            h('button', { type: 'button', className: 'kbcp-btn', disabled: cur >= pages, onClick: () => setPage(cur + 1) }, '›')) : null,
        ) : null,
        modal(),
        kcAdd !== null && kcReady === true ? h(KcAddModal, {
          fixed: true, apps: [kcAdd.app], preset: { toolkit: kcAdd.app.slug, alias: '', apiKey: kcAdd.app.needsApiKey === true }, limit: kc.limit, count: kc.count, connections: kc.connections,
          onClose: () => setKcAdd(null),
          onLinked: kcLinked,
          onCheck: () => { setKcAdd(null); reloadKc(true) },
          onCancelExisting: async (id) => { const r = await kbCpCloud('/connections/delete', 'POST', { id: id }); reloadKc(false); return r },
        }) : null,
        cxForm !== null ? h(ConnecteurForm, {
          initial: cxForm.initial,
          onSaved: (nom) => savedServers([nom], kbt('kb.cp.form.saved')),
          onClose: () => setCxForm(null),
          onRoots: loadConnecteurs,
        }) : null,
        importOpen === true ? h(ImportModal, {
          roots: roots,
          existing: cx.map((c) => c.nom),
          onRoots: loadConnecteurs,
          onChanged: (noms) => { touch(noms); loadConnecteurs() },
          onDone: (n, noms) => savedServers(noms, kbt('kb.cp.imp.done').replace('{n}', String(n))),
          onClose: () => setImportOpen(false),
        }) : null,
        learnUrl !== null ? h(LearnModal, { url: learnUrl, apps: apps, openApp: openApp, openApi: (u) => setApiOpen(u), onClose: () => setLearnUrl(null) }) : null,
        learnedOpen !== null && learned !== null && learned.some((a) => a.id === learnedOpen) ? h(LearnSheet, { key: learnedOpen, app: learned.find((a) => a.id === learnedOpen), changed: (a) => setLearned((l) => l.map((x) => (x.id === a.id ? a : x))), reload: loadLearned, onClose: () => setLearnedOpen(null) }) : null,
        apiOpen !== false ? h(ApiModal, { url: typeof apiOpen === 'string' ? apiOpen : '', onClose: () => setApiOpen(false), onDone: (n) => { setApiOpen(false); setVtab('mcp'); loadApis(); flash(kbtN('kb.cp.api.added', n)) } }) : null,
        aiOpen === true ? h(AiModal, { onClose: () => setAiOpen(false) }) : null,
        sourceForm !== null ? h(SourceModal, {
          kind: sourceForm.kind,
          initial: sourceForm.initial,
          onClose: () => setSourceForm(null),
          onDone: (res, editing) => {
            setSourceForm(null)
            setVtab('mcp')
            loadSources()
            if (res !== null && res !== undefined && typeof res.secret === 'string' && res.secret.length > 0) setSourceSecret({ name: res.item !== null && res.item !== undefined && typeof res.item.name === 'string' ? res.item.name : '', secret: res.secret, path: typeof res.path === 'string' ? res.path : KB_CP_WEBHOOK_PATH })
            else flash(kbt(editing ? 'kb.cp.src.saved' : 'kb.cp.src.added'))
          },
        }) : null,
        sourceSecret !== null ? h(SourceSecretModal, { name: sourceSecret.name, secret: sourceSecret.secret, path: sourceSecret.path, onClose: () => setSourceSecret(null) }) : null)
    }

    // ── resource cards in the chat ───────────────────────────────────────────
    // The agent writes a fenced ```kybernos-carte block holding JSON: either one
    // card {slug,type,titre,desc,etat,etatLabel,actionLabel,actionUrl,note} or an
    // object {titre,items:[cards…]} for a stack. This code replaces the block with
    // a visual card, using the real Composio logo when the slug is in the
    // catalogue. Without the plugin (or on invalid JSON) the block stays a
    // readable code block: it degrades gracefully and never throws.
    // The JSON is model output, so every value is untrusted: text goes through
    // carteEsc, and the action URL through carteActionHref (http(s) or an
    // internal kb: command only, see below).
    const CARTE_LANG = 'kybernos-carte'
    const CARTE_ETATS = { ok: 1, off: 1, inconnu: 1, alerte: 1 }
    const carteEsc = (s) => String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    const carteEtat = (e) => (e !== null && typeof e === 'string' && CARTE_ETATS[e] === 1) ? e : 'inconnu'
    function carteIcon(item) {
      const slug = String(item.slug === null || item.slug === undefined ? '' : item.slug)
      if (slug !== '' && CAT_BY_SLUG[slug] !== null && CAT_BY_SLUG[slug] !== undefined && CAT_BY_SLUG[slug].l) {
        return { svg: CAT_BY_SLUG[slug].l }
      }
      const fb = item.icon || (item.type === 'skill' ? '⚡' : item.type === 'kyber' ? '🤖' : item.type === 'outil' ? '🧰' : '🔌')
      return { txt: String(fb) }
    }
    // What a card action may point to: an absolute http(s) URL, or an internal
    // `kb:` command. The click listener in carteMontre intercepts every `kb:`
    // action (`kb:accept:<text>`, `kb:<tab>`) and calls preventDefault, so those
    // never navigate. `kb:` is matched exactly as that listener matches it
    // (lowercase prefix); anything else (`javascript:`, `data:`, relative,
    // malformed, not a string) yields null and the card shows no link.
    function carteActionHref(raw) {
      if (typeof raw !== 'string') return null
      if (raw.startsWith('kb:')) return { href: raw, internal: true }
      const web = kbCpWebUrl(raw)
      return web === null ? null : { href: web, internal: false }
    }
    // The action part of a card: a link when the URL passes the rule above,
    // otherwise the label as escaped plain text (the same ghost chip a card
    // without an action shows).
    function carteActionHtml(item) {
      const link = carteActionHref(item.actionUrl)
      if (link === null) return '<span class="kbcp-carte-ghost">' + carteEsc(item.actionLabel || kbt('kb.cp.card.available')) + '</span>'
      return '<a class="kbcp-carte-action" href="' + carteEsc(link.href) + '"'
        + (link.internal ? '' : ' target="_blank" rel="noreferrer noopener"') + '>'
        + carteEsc(item.actionLabel || kbt('kb.cp.card.open')) + '</a>'
    }
    // The whole inner HTML of a card. Pure (string in, string out), so a node
    // test can read it without a DOM.
    function carteHtml(item) {
      const etat = carteEtat(item.etat)
      const ic = carteIcon(item)
      const logoHtml = ic.svg !== undefined ? ic.svg : carteEsc(ic.txt)
      const action = carteActionHtml(item)
      const KB_CP_ICONE_GRILLE = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>'
      return '<span class="kbcp-carte-logo">' + logoHtml + '</span>' +
        '<span class="kbcp-carte-corps">' +
          '<span class="kbcp-carte-titre"><span class="kbcp-carte-nom">' + carteEsc(item.titre || kbt('kb.cp.card.resource')) + '</span>' +
            (item.type ? ' <span class="kbcp-carte-type">' + carteEsc(item.type) + '</span>' : '') +
            (item.etatLabel ? ' <span class="kbcp-carte-etat kbcp-etat-' + etat + '"><span class="kbcp-carte-pt"></span>' + carteEsc(item.etatLabel) + '</span>' : '') +
          '</span>' +
          (item.desc ? '<span class="kbcp-carte-desc">' + carteEsc(item.desc) + '</span>' : '') +
          (item.note ? '<span class="kbcp-carte-note">' + carteEsc(item.note) + '</span>' : '') +
          (item.type === 'connecteur' ? '<a class="kbcp-carte-lien" href="kb:connecteurs">' + KB_CP_ICONE_GRILLE + carteEsc(kbt('kb.cp.card.all')) + '</a>' : '') +
        '</span>' + action
    }
    // Longest text a card may send with one click. A longer one is refused rather than shown
    // truncated: the confirmation must show everything that would be sent. 500 is the bound of the
    // kb-accept-text listener in @local/kybernos-plugin, which drops anything longer: a higher limit here
    // would let the user confirm a message that is then never sent.
    const CARTE_ACCEPT_MAX = 500
    /**
     * The click on an `kb:accept:<text>` action. Returns true when `href` is such an action (the
     * click is then handled, never navigated), after asking `confirmer(text)` with the exact text
     * that would be sent; `envoyer(text)` runs only when it answers true. Pure apart from the
     * three callbacks, so a node test can drive it.
     */
    function carteAccepter(href, confirmer, envoyer, refuser) {
      if (typeof href !== 'string' || href.slice(0, 10) !== 'kb:accept:') return false
      let texte = href.slice(10)
      try { texte = decodeURIComponent(texte) } catch (e) { /* raw when it is not encoded */ }
      if (texte.length > CARTE_ACCEPT_MAX) { if (typeof refuser === 'function') refuser(texte); return true }
      if (confirmer(texte) === true) envoyer(texte)
      return true
    }
    function carteEl(item) {
      const d = document.createElement('div')
      d.className = 'kbcp-carte'
      d.setAttribute('data-kbcp-carte', '1')
      const slug = String(item.slug === null || item.slug === undefined ? '' : item.slug)
      if (slug !== '') d.setAttribute('data-kbcp-slug', slug)
      d.innerHTML = carteHtml(item)
      return d
    }
    function carteParse(txt) {
      try {
        const j = JSON.parse(txt)
        if (Array.isArray(j)) return j.some((x) => x && typeof x === 'object' && x.titre) ? j : null
        if (j !== null && typeof j === 'object' && Array.isArray(j.items)) return j.items.some((x) => x && typeof x === 'object' && x.titre) ? j.items : null
        if (j !== null && typeof j === 'object' && j.titre) return [j]
        return null
      } catch (e) { return null }
    }
    function carteRemplace(pre, items) {
      const wrap = document.createElement('div')
      wrap.className = 'kbcp-cartes'
      wrap.setAttribute('data-kbcp-cartes', '1')
      for (const it of items) {
        if (it !== null && typeof it === 'object' && it.titre) wrap.appendChild(carteEl(it))
      }
      if (wrap.childElementCount === 0) return false
      pre.replaceWith(wrap)
      return true
    }
    function carteScanner(root) {
      const r = root || document
      // 1) real structure of the DSH renderer: div.md-code-block with a banner
      //    [data-code-block-banner] (text = language name + Copy button).
      const banners = r.querySelectorAll('[data-code-block-banner]:not([data-kbcp-fait])')
      for (const b of banners) {
        b.setAttribute('data-kbcp-fait', '1')
        // the data-code-block-banner attribute is only "true" (a flag):
        // the language name is in the infostring, otherwise in the whole text
        // of the banner (language + Copy button).
        const info = b.querySelector('[class*="infostring"]')
        const brut = String(info !== null && info.textContent !== '' ? info.textContent : b.textContent)
        const lang = brut.replace(/copy$/i, '').trim().toLowerCase()
        if (lang !== CARTE_LANG) continue
        const block = b.closest('.md-code-block') !== null ? b.closest('.md-code-block') : b.closest('[class*="_block_"]')
        if (block === null) continue
        const code = block.querySelector('code')
        if (code === null) continue
        const items = carteParse(code.textContent || '')
        if (items === null) continue // invalid JSON: the code block stays readable
        const wrap = document.createElement('div')
        wrap.className = 'kbcp-cartes'
        wrap.setAttribute('data-kbcp-cartes', '1')
        let pose = false
        for (const it of items) {
          if (it !== null && typeof it === 'object' && it.titre) { wrap.appendChild(carteEl(it)); pose = true }
        }
        if (pose === true) block.replaceWith(wrap)
      }
      // 2) generic fallback path: <pre data-language> or <code.language-*>
      const pres = r.querySelectorAll('pre:not([data-kbcp-fait])')
      for (const pre of pres) {
        pre.setAttribute('data-kbcp-fait', '1')
        const code = pre.querySelector('code')
        if (code === null) continue
        const lang = pre.getAttribute('data-language') || ((code.className.match(/language-([a-zA-Z-]+)/) || [])[1] || '')
        if (lang !== CARTE_LANG) continue
        const items = carteParse(code.textContent || '')
        if (items === null) continue // invalid JSON: the code block stays readable
        carteRemplace(pre, items)
      }
    }
    // The catalog loads asynchronously: when it arrives, fill in the logos of the
    // cards already placed that only have an emoji while waiting for their real logo.
    function cartePeuplerLogos(slug) {
      const entry = CAT_BY_SLUG[slug]
      if (entry === null || entry === undefined || !entry.l) return
      const logos = document.querySelectorAll('.kbcp-carte[data-kbcp-slug="' + slug + '"] .kbcp-carte-logo')
      for (const el of logos) {
        if (el.querySelector('svg') !== null) continue
        el.innerHTML = entry.l
      }
    }
    // ── POC: "Kybernos" pill on the engine's Plugins page ───────────────────
    // The Plugins page (dsh-client-ui-plugin-manager, React) renders two groups
    // (data-plugin-group="official" / "bundles"); each bundle card carries
    // data-plugin-package. A pill is placed in the header bar that, when
    // active, leaves only the @local/kybernos-* bundles visible (pure CSS,
    // the class lives on [data-plugin-panel]: React can re-render, the state
    // survives because the pill is re-injected by the observer).
    const KBF_STORE = 'kybernos.pluginsFilter'
    function kbfActive() {
      try { return window.localStorage.getItem(KBF_STORE) === 'on' } catch (e) { return false }
    }
    function kbfSet(on) {
      try { window.localStorage.setItem(KBF_STORE, on ? 'on' : 'off') } catch (e) { /* silent */ }
    }
    function kbfPoser(panel) {
      const head = panel.querySelector('header')
      if (head === null) return
      const barre = head.lastElementChild
      if (barre === null || barre.querySelector('button') === null) return
      if (barre.querySelector('.kbcp-kbfpill') !== null) {
        kbfRafraichir(panel)
        return
      }
      const n = panel.querySelectorAll('[data-plugin-group="bundles"] li[data-plugin-package^="@local/kybernos"]').length
      if (n === 0) return // no Kybernos bundle installed: nothing to filter
      const pill = document.createElement('button')
      pill.type = 'button'
      pill.className = 'kbcp-kbfpill'
      pill.setAttribute('data-kb', 'kybernos-filter')
      pill.setAttribute('aria-pressed', kbfActive() ? 'true' : 'false')
      pill.title = kbt('kb.cp.kbf.help')
      pill.addEventListener('click', () => {
        const on = !kbfActive()
        kbfSet(on)
        kbfAppliquer(panel, on)
      })
      barre.insertBefore(pill, barre.firstChild)
      kbfAppliquer(panel, kbfActive())
    }
    function kbfAppliquer(panel, on) {
      panel.classList.toggle('kbcp-kbf-on', on)
      const pill = panel.querySelector('.kbcp-kbfpill')
      if (pill === null) return
      pill.classList.toggle('on', on)
      pill.setAttribute('aria-pressed', on ? 'true' : 'false')
      const n = panel.querySelectorAll('[data-plugin-group="bundles"] li[data-plugin-package^="@local/kybernos"]').length
      pill.textContent = ''
      // own name, no i18n key: "Kybernos" is the same in every
      // language (rule: product names always in English).
      pill.append('Kybernos', Object.assign(document.createElement('span'), { className: 'kbcp-kbfbadge', textContent: String(n) }))
    }
    function kbfRafraichir(panel) {
      const pill = panel.querySelector('.kbcp-kbfpill')
      if (pill !== null) kbfAppliquer(panel, kbfActive())
    }
    function kbfMontre(ctx) {
      try {
        ctx.effect(() => {
          let raf = 0
          const balayer = () => {
            raf = 0
            try {
              const panel = document.querySelector('[data-plugin-panel]')
              if (panel !== null) kbfPoser(panel)
            } catch (e) { /* silent */ }
          }
          const planifier = () => { if (raf === 0) raf = requestAnimationFrame(balayer) }
          balayer()
          const obs = new MutationObserver(planifier)
          obs.observe(document.body, { childList: true, subtree: true })
          return () => { obs.disconnect(); if (raf !== 0) cancelAnimationFrame(raf) }
        }, 'composio: pilule Kybernos page Plugins')
      } catch (e) { }
    }
    function carteMontre(ctx) {
      try {
        ctx.effect(() => {
          let raf = 0
          const balayer = () => {
            raf = 0
            try { carteScanner(document) } catch (e) { /* silent: the chat must never break */ }
          }
          const planifier = () => { if (raf === 0) raf = requestAnimationFrame(balayer) }
          balayer()
          // internal actions "kb:<tab>": open the Resources page of the
          // Kybernos plugin (bridge kb-open-resources) instead of navigating.
          const auClic = (ev) => {
            const t = (ev.target !== null && ev.target !== undefined && typeof ev.target.closest === 'function') ? ev.target : null
            const a = (t !== null) ? t.closest('a.kbcp-carte-action') : null
            if (a === null) return
            const href = a.getAttribute('href') || ''
            // `kb:accept:<encoded text>`: the text is sent into the current conversation (bridge
            // kb-accept-text, detail.direct) AS THE USER'S MESSAGE. The card is model output (it
            // can be built from a mail the agent read), so a click on a label must not send hidden
            // text: carteAccepter shows the exact text and sends it only once it is confirmed.
            if (carteAccepter(href, (texte) => { try { return window.confirm(kbt('kb.cp.accept.confirm') + '\n\n' + texte) === true } catch (e2) { return false } },
              (texte) => { try { window.dispatchEvent(new CustomEvent('kb-accept-text', { detail: { text: texte, direct: true } })) } catch (e3) { /* silent */ } },
              () => { try { window.alert(kbt('kb.cp.accept.toolong')) } catch (e4) { /* silent */ } })) {
              ev.preventDefault()
              return
            }
            if (href.slice(0, 3) !== 'kb:') return
            ev.preventDefault()
            try { window.dispatchEvent(new CustomEvent('kb-open-resources', { detail: { tab: href.slice(3) || 'composio' } })) } catch (e) { /* silent */ }
          }
          document.addEventListener('click', auClic, true)
          kbCpCatalog().then(() => {
            const slugs = new Set(Array.from(document.querySelectorAll('.kbcp-carte[data-kbcp-slug]')).map((el) => el.getAttribute('data-kbcp-slug')))
            for (const s of slugs) cartePeuplerLogos(s)
          }).catch(() => { /* no catalog: the emojis stay */ })
          const obs = new MutationObserver(planifier)
          obs.observe(document.body, { childList: true, subtree: true })
          return () => { obs.disconnect(); document.removeEventListener('click', auClic, true); if (raf !== 0) cancelAnimationFrame(raf) }
        }, 'composio: cartes chat')
      } catch (e) { }
    }

    // ── Settings page (Settings ▸ Connectors) ─────────────────────────────────
    // Same seat as the other bundles' settings pages (settings.section slot, like
    // kybernos-skills order 26 / kybernos-websearch). READ-ONLY content, no invented
    // data: the Composio key state (GET /key), the active connections with their
    // accounts (GET /connections, batched like the main page), the compose mode the
    // user already chose on the Connectors page (localStorage, exposed by the mode
    // toggle there), and a shortcut that opens the Connectors page itself.
    const kbCpEmptyArt = () => h('div', { className: 'kb7-emptyart', 'aria-hidden': 'true' },
      h('svg', { viewBox: '0 0 48 48', width: 52, height: 52, fill: 'none' },
        h('path', { d: 'M18 6v8M30 6v8', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' }),
        h('path', { d: 'M13 14h22v7a11 11 0 0 1-22 0v-7Z', stroke: 'currentColor', strokeWidth: 3, strokeLinejoin: 'round' }),
        h('path', { d: 'M24 32v6a6 6 0 0 0 6 6h4', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', opacity: 0.55 })))

    function ComposioSettingsPage() {
      const [key, setKey] = React.useState(null)            // GET /key: { configured, source }
      const [conns, setConns] = React.useState(null)        // { slug: [{ label, status }] }, null = loading
      const [provider, setProvider] = React.useState(undefined) // GET /provider: 'composio' | 'kybernos' | null (nothing chosen); undefined = loading
      const [kc, setKc] = React.useState(undefined)         // the Kybernos Cloud half, as the page reads it; undefined = loading, null = does not answer
      const [saveErr, setSaveErr] = React.useState(false)
      const [unfolded, setUnfolded] = React.useState({ composio: false, kybernos: false }) // a card shows its header row and one status line until it is unfolded; nothing is kept
      const alive = React.useRef(true)
      React.useEffect(() => () => { alive.current = false }, [])
      const loadKey = React.useCallback(() => {
        kbCpHost('/key').then((r) => {
          if (alive.current === true && r.status === 200 && r.json !== null && typeof r.json === 'object') setKey(r.json)
        }).catch(() => { /* the card simply stays on "not configured" */ })
      }, [])
      // The key panel in the card says « kbcp-key » once it saved or removed the key.
      React.useEffect(() => {
        try { window.addEventListener('kbcp-key', loadKey) } catch (e) { /* no window */ }
        return () => { try { window.removeEventListener('kbcp-key', loadKey) } catch (e) { /* no window */ } }
      }, [])
      React.useEffect(() => {
        loadKey()
        kbCpHost('/provider').then((r) => {
          if (alive.current !== true) return
          const v = r.status === 200 && r.json !== null ? r.json.provider : null
          setProvider(v === 'composio' || v === 'kybernos' ? v : null)
        }).catch(() => { if (alive.current === true) setProvider(null) })
        kbCpCloud('/connections').then((r) => { if (alive.current === true) setKc(kbCpCloudView(r)) }).catch(() => { if (alive.current === true) setKc(null) })
        ;(async () => {
          try {
            const list = await kbCpCatalog()
            const acc = {}
            for (let i = 0; i < list.length; i += 40) {
              const sl = list.slice(i, i + 40).map((a) => a && a.s).filter((x) => typeof x === 'string' && x.length > 0)
              const r = await kbCpHost('/connections?toolkits=' + encodeURIComponent(sl.join(',')))
              if (r.status !== 200 || r.json === null) break
              for (const c of (Array.isArray(r.json.connections) ? r.json.connections : [])) {
                const s = String((c && c.toolkit) || '').toLowerCase()
                const acs = (Array.isArray(c && c.accounts) ? c.accounts : [])
                  .map((a) => ({ label: String((a && (a.alias || a.accountType || a.id)) || ''), status: String((a && a.status) || '').toUpperCase() }))
                if (s.length > 0 && acs.length > 0) acc[s] = acs
              }
            }
            if (alive.current === true) setConns(acc)
          } catch (e) { if (alive.current === true) setConns({}) }
        })()
      }, [])
      // Kybernos Cloud can be chosen only when this server offers it, the account is signed in and the plan includes it.
      const offered = kc !== undefined && kc !== null && kc.offered === true
      const signedIn = offered && kc.connected !== false
      const inPlan = signedIn && kc.entitled !== false
      const keyOn = key !== null && key.configured === true
      // Nothing chosen yet: Kybernos Cloud, the default, unless a key of their own is saved (then what is in use today shows as selected).
      const effective = kbCpProviderEffective(provider, offered, key === null ? null : keyOn)
      const choose = (next) => {
        if (next === effective && provider === next) return
        if (next === 'kybernos' && inPlan !== true) return
        const prev = provider
        setSaveErr(false)
        setProvider(next)
        kbCpModeSet(next === 'kybernos' ? 'kybernos' : 'personal')
        kbCpHost('/provider', 'POST', { provider: next }).then((r) => {
          if (r.status !== 200 || r.json === null || r.json.ok !== true) { if (alive.current === true) { setProvider(prev); setSaveErr(true) } }
        }).catch(() => { if (alive.current === true) { setProvider(prev); setSaveErr(true) } })
      }
      const openPage = () => { try { window.dispatchEvent(new CustomEvent('kb-open-resources', { detail: { tab: 'composio' } })) } catch (e) { /* no host listening: nothing breaks */ } }
      const totalAcc = conns === null ? 0 : Object.values(conns).reduce((n, v) => n + v.length, 0)
      const connCard = () => h('div', { className: 'kbcp-set-card', 'data-kb': 'composio-settings-connections' },
        h('h3', { className: 'kbcp-set-h2' }, kbt('kb.cp.set.connH')),
        h('p', { className: 'kbcp-set-sub' }, kbt('kb.cp.set.connSub')),
        conns === null
          ? h('p', { className: 'kbcp-set-sub' }, kbt('kb.cp.loading'))
          : totalAcc === 0
            ? h('p', { className: 'kbcp-set-sub' }, kbt('kb.cp.set.connNone'))
            : h('div', null, Object.keys(conns).sort((a, b) => String(nameOf(a)).localeCompare(String(nameOf(b)))).map((s) =>
                h('div', { className: 'kbcp-set-app', key: s },
                  AppLogo(s, 26),
                  h('span', { className: 'kbcp-set-appname' }, nameOf(s)),
                  h('span', { className: 'kbcp-set-accl' }, conns[s].map((a, i) =>
                    h('span', { className: 'kbcp-set-acc', key: i },
                      h('span', { className: 'kbcp-set-dot' + (a.status === 'ACTIVE' ? '' : ' pend') }),
                      a.label || kbt('kb.cp.account'))))))))
      const radio = (id, on, enabled) => h('button', { type: 'button', className: 'kbcp-pv-rad', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'aria-label': kbt(id === 'kybernos' ? 'kb.cp.pv.kybernos' : 'kb.cp.pv.composio'), disabled: !enabled, 'data-kb': 'provider-' + id, onClick: () => choose(id) })
      // The toggle is a sibling of the header (which selects), so unfolding can never change the choice; it follows the radio in the tab order and is drawn at the right edge.
      // The folded part stays mounted: what is typed in it is kept.
      const toggle = (id) => h('button', { type: 'button', className: 'kbcp-pv-tog', 'data-kb': 'provider-toggle-' + id, 'aria-expanded': unfolded[id] === true ? 'true' : 'false', 'aria-controls': 'kbcp-pv-more-' + id, 'aria-label': kbt('kb.cp.pv.details') + ' — ' + kbt(id === 'kybernos' ? 'kb.cp.pv.kybernos' : 'kb.cp.pv.composio'), title: kbt('kb.cp.pv.details'), onClick: () => setUnfolded((u) => Object.assign({}, u, { [id]: u[id] !== true })) },
        h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', 'aria-hidden': 'true' }, h('path', { d: 'M4 6l4 4 4-4', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' })))
      const more = (id, ...rest) => h('div', { id: 'kbcp-pv-more-' + id, className: 'kbcp-pv-more', 'data-kb': 'provider-more-' + id, hidden: unfolded[id] !== true }, ...rest)
      const status = (id, dot, text) => h('div', { className: 'kbcp-pv-state' }, h('span', { className: 'kbcp-pv-dot' + dot }), h('span', { className: 'kbcp-pv-stx', title: unfolded[id] === true ? undefined : text }, text))
      const composioCard = () => h('div', { className: 'kbcp-pv' + (effective === 'composio' ? ' sel' : ''), 'data-kb': 'provider-card-composio' },
        radio('composio', effective === 'composio', true),
        toggle('composio'),
        h('div', { className: 'kbcp-pv-b' },
          h('div', { className: 'kbcp-pv-h', onClick: () => choose('composio') }, kbt('kb.cp.pv.composio'), h('span', { className: 'kb7-pill' }, kbt('kb.cp.pv.you'))),
          more('composio',
            h('p', { className: 'kbcp-pv-p' }, kbt('kb.cp.pv.composio.sub')),
            h(ComposioKeyConfig, null)),
          status('composio', keyOn ? '' : ' n', key === null ? kbt('kb.cp.loading') : (keyOn ? kbt('kb.cp.set.key.on') + ' · ' + srcText() : kbt('kb.cp.set.key.off')))))
      const srcText = () => {
        if (key === null) return ''
        const sv = String(key.source || '')
        if (sv === 'env' || sv === 'env-file' || sv === 'file') return kbt('kb.cp.set.key.src.env')
        if (sv === 'setting') return kbt('kb.cp.set.key.src.setting')
        return kbt('kb.cp.set.key.src.none')
      }
      // The actions (if any) go in the folded part; the status line stays under the header.
      const kybernosBody = () => {
        if (kc === undefined) return { actions: null, dot: ' n', text: kbt('kb.cp.loading') }
        if (offered !== true) return { actions: null, dot: ' n', text: kbt('kb.cp.pv.notoffered') }
        if (signedIn !== true) {
          return { actions: h('div', { className: 'kbcp-set-actions' }, h('button', { type: 'button', className: 'kbcp-btn primary', 'data-kb': 'provider-signin', onClick: openPage }, kbt('kb.cp.pv.signin'))), dot: ' n', text: kbt('kb.cp.pv.signedout') }
        }
        if (inPlan !== true) {
          return { actions: kc.web !== null ? h('div', { className: 'kbcp-set-actions' }, h('button', { type: 'button', className: 'kbcp-btn', 'data-kb': 'provider-plans', onClick: () => { const u = kbCpWebUrl(kc.web); if (u !== null) { try { window.open(u, '_blank', 'noopener') } catch (e) { /* cannot open */ } } } }, kbt('kb.cp.pv.plans'))) : null, dot: ' w', text: kbt('kb.cp.pv.notplan') }
        }
        return {
          actions: h('div', { className: 'kbcp-set-actions' }, h('button', { type: 'button', className: 'kbcp-btn', 'data-kb': 'provider-manage', onClick: openPage }, kbt('kb.cp.pv.manage'))),
          dot: '',
          text: Number.isFinite(kc.limit) && kc.limit > 0 ? kbt('kb.cp.pv.connectedOf').replace('{n}', String(kc.count)).replace('{limit}', String(kc.limit)) : kbt('kb.cp.pv.connected').replace('{n}', String(kc.count)),
        }
      }
      const kybernosCard = () => {
        const body = kybernosBody()
        return h('div', { className: 'kbcp-pv' + (effective === 'kybernos' ? ' sel' : '') + (inPlan === true ? '' : ' off'), 'data-kb': 'provider-card-kybernos' },
          radio('kybernos', effective === 'kybernos', inPlan === true),
          toggle('kybernos'),
          h('div', { className: 'kbcp-pv-b' },
            h('div', { className: 'kbcp-pv-h', onClick: () => choose('kybernos') }, kbt('kb.cp.pv.kybernos'),
              h('span', { className: 'kb7-pill' + (inPlan === true ? '' : ' pop') }, inPlan === true ? kbt('kb.cp.pv.included') : kbt('kb.cp.pv.paid'))),
            more('kybernos',
              h('p', { className: 'kbcp-pv-p' }, kbt('kb.cp.pv.kybernos.sub')),
              body.actions),
            status('kybernos', body.dot, body.text)))
      }
      return h('div', { className: 'kbcp-set-page', 'data-kb': 'kybernos-composio-settings' },
        pageHead({ id: 'kybernos-composio', page: 'connectors', lead: kbt('kb.cp.pv.lead'), title: kbt('kb.cp.set.h1'), className: 'kbcp-set-title' }),
        kbSubFallback('kbcp-set-sub', kbt('kb.cp.pv.lead')),
        composioCard(),
        kybernosCard(),
        saveErr === true ? h('div', { className: 'kbcp-note bad', role: 'alert' }, kbt('kb.cp.pv.err')) : null,
        h('p', { className: 'kbcp-pv-foot' }, kbt('kb.cp.pv.foot')),
        connCard(),
        h('div', { className: 'kbcp-set-actions' },
          h('button', { type: 'button', className: 'kbcp-btn primary', 'data-kb': 'composio-settings-open', onClick: openPage }, kbt('kb.cp.set.open'))))
    }

    /** A settings page that fails to render must never take the Settings dialog down with it.
     * Guarded definition: the test harness (and any non-DOM loader) provides a React stub
     * without Component — there the boundary degrades to a pass-through. */
    const KbCpSettingsBoundary = (React !== null && React !== undefined && typeof React.Component === 'function')
      ? class extends React.Component {
          constructor (props) { super(props); this.state = { failed: false } }
          static getDerivedStateFromError () { return { failed: true } }
          componentDidCatch (e) { try { console.error('[kybernos-composio] settings page crashed:', e) } catch (e2) { /* console gone */ } }
          render () {
            if (this.state.failed !== true) return this.props.children
            return h('div', { className: 'kbcp-set-page', role: 'alert' }, h('p', { className: 'kbcp-set-sub' }, kbt('kb.cp.yours.empty')))
          }
        }
      : (props) => (props !== null && props !== undefined ? props.children : null)

    // ── mount ─────────────────────────────────────────────────────────────────
    function apply(ctx) {
      const slots = ctx.get('slots')
      try { ctx.effect(() => { window.__KB_APPS_KIT__ = kbCpKit; return () => { if (window.__KB_APPS_KIT__ === kbCpKit) delete window.__KB_APPS_KIT__ } }, 'composio: apps kit') } catch (e) { /* the page of before then */ }
      try { ctx.effect(() => { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); return () => s.remove() }, 'composio: styles') } catch (e) { }
      carteMontre(ctx)
      kbfMontre(ctx)
      try { kbCpNeedStart() } catch (e) { /* the pulse is a convenience */ }
      slots.inject('plugins.bundle.config', () => slots.register(
        { name: 'plugins.bundle.config', key: '@local/kybernos-composio' }, ComposioKeyConfig))
      // Settings ▸ Connectors: same seat as the other bundles (settings.section,
      // order 30, after kybernos-skills 26 and slash 27). Label is a FUNCTION so it
      // follows the current language. Registered LAST and guarded: a missing slot
      // is never fatal (AGENTS.md rule 2).
      try {
        slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'kybernos-composio', order: 30, label: () => kbt('kb.cp.set.nav') },
          (props) => { try { return h(KbCpSettingsBoundary, props, h(ComposioSettingsPage, props)) } catch (e) { return null } }))
      } catch (kbCpSettingsError) {
        try { console.warn('[kybernos-composio] settings section not mounted', kbCpSettingsError) } catch (e2) { /* console gone */ }
      }
    }

    return {
      inject: ['timer', 'slots'],
      // AGENTS.md rule 2: a bundle must never stop DSH from starting. The effects inside are guarded one by one;
      // this net catches whatever else (a missing service) so the failure only costs this bundle's UI.
      apply(ctx) { try { apply(ctx) } catch (e) { try { console.error('[kybernos-composio] client not mounted', e) } catch (e2) { /* console unavailable */ } } },
      // exposed for the Resources tab of the kybernos bundle; the pure parts (webUrl, carteHtml,
      // carteAccepter, errText, hostState) and the MCP timeout are exposed so test-client.mjs can
      // reach them without a DOM.
      composio: { needOffMap: kbCpNeedOffMap, needWho: kbCpNeedWho, needLossKey: kbCpNeedLossKey, needDismiss: kbCpNeedDismiss, needOff: kbCpNeedOff, yoursHas: kbCpYoursHas, firstTab: kbCpFirstTab, yoursClean: kbCpYoursClean, yoursSnap: kbCpYoursSnap, yoursApps: kbCpYoursApps, needView: kbCpNeedView, modeEffective: kbCpModeEffective, providerEffective: kbCpProviderEffective, cloudView: kbCpCloudView, cloudMerge: kbCpCloudMerge, cloudErr: kbCpCloudErr, connState: kbCpConnState, connActions: kbCpConnActions, failedText: kbCpFailedText, appsMatch: kbCpAppsMatch, fullRows: kbCpFullRows, topCats: kbCpTopCats, logoUrl: kbCpLogoUrl, modeGet: kbCpModeGet, modeSet: kbCpModeSet, page: ComposioPage, settingsPage: ComposioSettingsPage, hostIsOld: kbCpHostIsOld, getLink: kbCpGetLink, saveLink: kbCpSaveLink, event: 'kbcp-key', webUrl: kbCpWebUrl, carteHtml: carteHtml, carteAccepter: carteAccepter, carteAcceptMax: CARTE_ACCEPT_MAX, match: kbCpMatch, joinArgs: kbCpJoinArgs, t: kbt, errText: kbCpErrText, keyState: kbCpKeyState, testErr: kbCpTestErr, statusOf: kbCpStatusOf, importParse: kbCpImportParse, httpUrl: kbCpHttpUrl, tN: kbtN, importBody: kbCpImportBody, safeName: kbCpSafeName, targetOf: kbCpTargetOf, formOf: kbCpFormOf, bodyOf: kbCpBodyOf },
    }
  },
}))
