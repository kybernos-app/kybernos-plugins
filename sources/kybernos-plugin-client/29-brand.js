    // ── Brand: the K, the "Kybernos" wordmark, the tab icon and title ──────────────────────
    // The mark is a red K whose stem carries three white dots: the typing dots of a chat. It is the logo AND
    // the favicon, the same one as the public site and the app (apps/app brand-mark.tsx, decided 2026-10-06).
    // In the wordmark the K is the first letter: "<K>ybernos". The geometry lives in ONE function (kbBrandArt)
    // that feeds the React mark, the wizard and the favicon data URI. The block between the markers is pure
    // (no DOM, no React) and is run as-is by scripts/test-brand.mjs.
    // KB-BRAND-CORE-BEGIN
    const KB_BRAND_NAME = 'Kybernos'
    const KB_BRAND_RED = '#f2372a'
    // The K is 32.5 x 36 units: a stem 13 wide, an arm and a leg from x = 13. The three dots sit on the stem.
    const KB_BRAND_VIEWBOX = '0 0 32.5 36'
    const KB_BRAND_RATIO = 32.5 / 36
    const kbBrandArt = (dot) =>
      '<g fill="' + KB_BRAND_RED + '"><rect x="0" y="0" width="13" height="36"/>' +
      '<polygon points="21,0 31,0 13,28.3 13,12.6"/><polygon points="13,22 22,36 32.5,36 20.3,16.8 13,16.8"/></g>' +
      '<g fill="#fff"><circle cx="6.5" cy="7.5" r="' + dot + '"/><circle cx="6.5" cy="18" r="' + dot + '"/><circle cx="6.5" cy="28.5" r="' + dot + '"/></g>'
    const KB_BRAND_INNER = kbBrandArt(2.8)
    // At tab-icon size the dots would be perforations: they are bigger there, and the K has a little air around it.
    const KB_BRAND_FAVICON_VIEWBOX = '-3 -1 38.5 38'
    const KB_BRAND_FAVICON_INNER = kbBrandArt(3.3)
    // Wordmark metrics as fractions of the font size: the K is .93f high (1.28 x the cap height: at text size a K of the
    // cap height, with a thin stem, would be perforated by its dots) and stands on the baseline; .075f of air before the y.
    const KB_WORDMARK = { width: 0.84, height: 0.9306, gap: 0.075 }
    const KB_BRAND_LOGO_RE = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/
    const KB_BRAND_LOGO_MAX = 262144
    const KB_BRAND_NAME_MAX = 40

    const kbBrandFaviconHref = () => 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + KB_BRAND_FAVICON_VIEWBOX + '">' + KB_BRAND_FAVICON_INNER + '</svg>')

    // A Team module may rename and re-logo the product. Only a name and a data-URI logo are
    // accepted (an image in <img> cannot run script); anything else is dropped. "Powered by
    // Kybernos" is NOT part of the override: the shell adds it whenever an override is active.
    const kbBrandSanitize = (raw) => {
      if (raw === null || raw === undefined || typeof raw !== 'object') return null
      const clean = typeof raw.name === 'string' ? raw.name.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''
      const name = Array.from(clean).slice(0, KB_BRAND_NAME_MAX).join('')
      const logo = typeof raw.logo === 'string' && raw.logo.length <= KB_BRAND_LOGO_MAX && KB_BRAND_LOGO_RE.test(raw.logo) ? raw.logo : null
      if (name === '' && logo === null) return null
      return { name: name === '' ? KB_BRAND_NAME : name, logo }
    }

    // DSH titles its tab "DeepSeek Harness". Swap that for the brand name; when the name
    // changes (an override is set or cleared), swap the previous name too.
    const kbBrandRetitle = (title, name, previous) => {
      if (typeof title !== 'string' || typeof name !== 'string' || name === '') return title
      let out = title.replace(/DeepSeek Harness/gi, name)
      if (typeof previous === 'string' && previous !== '' && previous !== name) out = out.split(previous).join(name)
      return out
    }

    // The Team brand of the ACTIVE Kybernos Cloud workspace. Contract with the Cloud API: a workspace of
    // GET /v1/workspaces may carry `brand: { name, logo }`; the server decides who gets one (the Team plan).
    // The cloud bundle keeps workspaces as received and /kybernos-cloud/status hands them to the page, so
    // this needs no host change. The route answers `{ ok, connected, state: { workspaces, active_workspace_id, … } }`
    // (checked on the real page: the workspaces sit under `state`); a flat shape is read too. With no active id
    // chosen the first workspace counts, like the host does. Everything goes through kbBrandSanitize: a hostile
    // or malformed brand never gets past it.
    const kbBrandFromCloud = (status) => {
      if (status === null || status === undefined || typeof status !== 'object' || status.connected !== true) return null
      const state = status.state !== null && status.state !== undefined && typeof status.state === 'object' ? status.state : status
      const spaces = Array.isArray(state.workspaces) ? state.workspaces : []
      const active = spaces.find((w) => w !== null && typeof w === 'object' && w.id === state.active_workspace_id) || spaces[0]
      if (active === undefined || active === null || typeof active !== 'object') return null
      return kbBrandSanitize(active.brand)
    }
    const kbBrandSame = (x, y) => (x === null && y === null) || (x !== null && y !== null && x.name === y.name && x.logo === y.logo)
    // KB-BRAND-CORE-END
    // KB-HOSTED-CORE-BEGIN
    // DSH 0.2.0-rc.2 keeps the UI settings in MEMORY, never on the host, for a browser whose page address is not
    // loopback (dsh-client-ui-settings: `persistence = ctx.remote.$host.isLoopback ? "host" : "memory"`). On a hosted
    // instance its "Preview Notice" therefore cannot be remembered: it comes back at every page load (measured:
    // Continue, reload, the notice is there again). It is one entry of the `settings.onboarding` list slot, and an entry
    // with the same id at a lower priority shadows it. Same loopback rule as DSH's own (`isLoopbackHostname`).
    const kbIsLoopbackHost = (hostname) => {
      if (typeof hostname !== 'string' || hostname === '') return true
      const h = hostname.toLowerCase()
      if (h === 'localhost' || h === '[::1]') return true
      const parts = h.split('.')
      return parts.length === 4 && parts[0] === '127' && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
    }
    // The Kybernos phone app (the iOS / Android shell shows this same page in a web view and names itself in the user agent:
    // `KybernosHost/<version> (ios|android)`) never shows the notice either: the app has its own first-run screens, and a
    // store build must not open with another product's pre-release text.
    const kbIsAppHost = (userAgent) => typeof userAgent === 'string' && /\bKybernosHost\/\S+ \((ios|android)\)/.test(userAgent)
    // KB-HOSTED-CORE-END

    let kbBrandOverride = null
    let kbBrandSource = null // who set it: 'cloud' (the effect below) or anything else (a Team module)
    const kbBrandListeners = new Set()
    const kbBrandSubscribe = (fn) => { kbBrandListeners.add(fn); return () => { kbBrandListeners.delete(fn) } }
    const kbBrandGet = () => kbBrandOverride
    const kbBrandName = () => (kbBrandOverride !== null ? kbBrandOverride.name : KB_BRAND_NAME)
    const kbBrandSet = (raw, source) => {
      kbBrandOverride = kbBrandSanitize(raw)
      kbBrandSource = kbBrandOverride === null ? null : (typeof source === 'string' ? source : 'api')
      kbBrandListeners.forEach((fn) => { try { fn() } catch (e) { /* one listener must not break the others */ } })
      return kbBrandOverride
    }
    const useBrandOverride = () => React.useSyncExternalStore(kbBrandSubscribe, kbBrandGet, kbBrandGet)

    // The mark alone, by pixel height (hero, About, rail).
    const KybernosMark = (props) => {
      const height = props !== null && props !== undefined && typeof props.height === 'number' && props.height > 0 ? props.height : 24
      return h('svg', {
        width: height * KB_BRAND_RATIO, height, viewBox: KB_BRAND_VIEWBOX,
        style: { display: 'block', flex: 'none', overflow: 'visible' },
        'aria-hidden': 'true',
        dangerouslySetInnerHTML: { __html: KB_BRAND_INNER },
      })
    }
    // The full wordmark, by font size. Always left-to-right: it is a Latin brand name.
    const KybernosWordmark = (props) => {
      const f = props !== null && props !== undefined && typeof props.size === 'number' && props.size > 0 ? props.size : 17
      return h('span', {
        dir: 'ltr', role: 'img', 'aria-label': KB_BRAND_NAME,
        style: { display: 'inline-flex', alignItems: 'baseline', fontSize: f + 'px', fontWeight: 700, letterSpacing: '.01em', lineHeight: 1, whiteSpace: 'nowrap', color: 'inherit', unicodeBidi: 'isolate' },
      },
        h('svg', {
          width: f * KB_WORDMARK.width, height: f * KB_WORDMARK.height, viewBox: KB_BRAND_VIEWBOX,
          style: { flex: 'none', marginInlineEnd: f * KB_WORDMARK.gap + 'px' },
          'aria-hidden': 'true',
          dangerouslySetInnerHTML: { __html: KB_BRAND_INNER },
        }),
        h('span', { 'aria-hidden': 'true' }, 'ybernos'))
    }
    const KybernosPoweredBy = () => h('span', {
      style: { display: 'inline-flex', alignItems: 'baseline', gap: '4px', fontSize: '11px', fontWeight: 400, letterSpacing: 'normal', lineHeight: 1.3, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' },
    }, 'Powered by', h(KybernosWordmark, { size: 11 }))

    // Sidebar brand row. DSH renders the mark and the name as two sibling boxes of a flex row
    // with an 8px gap (measured on 0.2.0-rc.2: brandIdentity, 24px high, align-items:center), and
    // renders the SAME mark slot in the collapsed rail — so the mark slot holds the K alone and
    // the name slot holds "ybernos", pulled back over the gap so the K stands before the y like any
    // other letter. The K is nudged up so its foot stands on the text baseline.
    const KB_SIDEBAR_FONT = 19
    const KB_SIDEBAR_ROW_GAP = 8
    const KB_SIDEBAR_MARK_NUDGE = -1.9
    const KybernosSidebarMark = () => {
      const ov = useBrandOverride()
      if (ov !== null && ov.logo !== null) {
        return h('img', { src: ov.logo, alt: '', width: 24, height: 24, style: { display: 'block', flex: 'none', objectFit: 'contain', borderRadius: '6px' } })
      }
      return h('span', { style: { display: 'flex', position: 'relative', top: ov === null ? KB_SIDEBAR_MARK_NUDGE + 'px' : 0 } },
        h(KybernosMark, { height: KB_SIDEBAR_FONT * KB_WORDMARK.height }))
    }
    const KybernosSidebarName = () => {
      const ov = useBrandOverride()
      const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
      const base = { fontWeight: 700, fontSize: KB_SIDEBAR_FONT + 'px', letterSpacing: '.01em', color: 'var(--dsw-alias-label-primary)', whiteSpace: 'nowrap' }
      if (ov !== null) {
        return h('span', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', textAlign: 'start', lineHeight: 1.15, minWidth: 0 } },
          h('span', { style: Object.assign({}, base, { fontSize: '16px', overflow: 'hidden', textOverflow: 'ellipsis' }) }, ov.name),
          h(KybernosPoweredBy))
      }
      // Right-to-left rows put the mark on the right: the letters would read backwards, so the
      // name is written in full there and the K stays a plain badge.
      if (rtl) return h('span', { dir: 'ltr', style: Object.assign({}, base, { fontWeight: 800, fontSize: '15px' }) }, KB_BRAND_NAME)
      return h('span', { dir: 'ltr', style: Object.assign({}, base, { lineHeight: 1, marginInlineStart: -(KB_SIDEBAR_ROW_GAP - KB_WORDMARK.gap * KB_SIDEBAR_FONT) + 'px' }) }, 'ybernos')
    }
    // Single slots: the native brand registers at priority 0, and the lowest
    // priority renders — so shadow it at -1 to replace the DSH wordmark.
    ctx.effect(() => slots.inject('sidebar.brand.mark', () => slots.register(
      { name: 'sidebar.brand.mark', priority: -1 }, KybernosSidebarMark)), 'kybers: marque kybernos')
    ctx.effect(() => slots.inject('sidebar.brand.name', () => slots.register(
      { name: 'sidebar.brand.name', priority: -1 }, KybernosSidebarName)), 'kybers: kybernos name')
    // Hosted instance (a browser that is not on loopback): DSH cannot remember its preview notice there, so do not show it
    // at every load. On loopback DSH remembers the acknowledgement itself and the notice stays as it is, except in the phone app.
    const kbHideDshNotice = !kbIsLoopbackHost(globalThis.location !== undefined ? globalThis.location.hostname : '') ||
      kbIsAppHost(globalThis.navigator !== undefined ? globalThis.navigator.userAgent : '')
    if (kbHideDshNotice) {
      ctx.effect(() => slots.inject('settings.onboarding', () => slots.register(
        { name: 'settings.onboarding', id: 'welcome-notice', order: -100, priority: -1 }, () => null)), 'kybers: Kybernos pre-release notice (remote browser or phone app)')
    }
    ctx.effect(() => slots.inject('conversation.hero.brand.mark', () => slots.register(
      { name: 'conversation.hero.brand.mark' }, (p) => h(KybernosMark, { height: (p !== null && p !== undefined && typeof p.size === 'number' ? p.size : 34) + 10 }))), 'kybers: logo hero')

    // Tab icon: DSH links its own favicon.svg / favicon-dark.svg. Point every icon link at the
    // K (all of them, so the light/dark media variants agree) and put it back on dispose.
    // Re-applied when DSH swaps the link, which it may do on a theme change.
    ctx.effect(() => {
      const originals = new Map()
      const apply = () => {
        try {
          const href = kbBrandFaviconHref()
          const links = Array.from(document.querySelectorAll('link[rel~="icon"]'))
          if (links.length === 0) {
            const link = document.createElement('link')
            link.rel = 'icon'; link.type = 'image/svg+xml'; link.href = href
            originals.set(link, null)
            document.head.appendChild(link)
            return
          }
          links.forEach((link) => {
            if (link.getAttribute('href') === href) return
            if (!originals.has(link)) originals.set(link, { href: link.getAttribute('href'), type: link.getAttribute('type') })
            link.setAttribute('type', 'image/svg+xml')
            link.setAttribute('href', href)
          })
        } catch (e) { /* no document */ }
      }
      apply()
      let observer = null
      try {
        observer = new MutationObserver(apply)
        observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'rel'] })
      } catch (e) { /* no MutationObserver */ }
      return () => {
        try { if (observer !== null) observer.disconnect() } catch (e) { /* already gone */ }
        originals.forEach((was, link) => {
          try {
            if (was === null) { link.remove(); return }
            if (was.href === null) link.removeAttribute('href'); else link.setAttribute('href', was.href)
            if (was.type === null) link.removeAttribute('type'); else link.setAttribute('type', was.type)
          } catch (e) { /* link already removed */ }
        })
      }
    }, 'kybers: favicon kybernos')

    // Tab title: "DeepSeek Harness" becomes the brand name (and follows an override).
    ctx.effect(() => {
      let last = null
      const apply = () => {
        try {
          const name = kbBrandName()
          const next = kbBrandRetitle(document.title, name, last)
          last = name
          if (next !== document.title) document.title = next
        } catch (e) { /* no document */ }
      }
      apply()
      let observer = null
      try {
        const el = document.querySelector('title')
        if (el !== null) {
          observer = new MutationObserver(apply)
          observer.observe(el, { childList: true, characterData: true, subtree: true })
        }
      } catch (e) { /* no MutationObserver */ }
      const off = kbBrandSubscribe(apply)
      return () => { off(); try { if (observer !== null) observer.disconnect() } catch (e) { /* already gone */ } }
    }, 'kybers: tab title')

    // A Team brand adds a second line ("Powered by Kybernos") under the name, but DSH fixes the brand row at
    // 24px and its button clips what overflows (measured on 0.2.0-rc.2: logoRow 60px, the button is
    // 24px high with overflow:hidden and centres its text). While a Team brand is active the row may grow
    // (there are 36px under it) and the text is left-aligned. The attribute follows the brand, so the default
    // look is untouched.
    const KB_TEAM_BRAND_CSS = 'html[data-kb-team-brand] button:has(> [class*="brandIdentity"]){height:auto;min-height:24px;overflow:visible}' +
      'html[data-kb-team-brand] [class*="brandIdentity"],html[data-kb-team-brand] [class*="brandName"]{height:auto;min-height:24px}' +
      'html[data-kb-team-brand] [class*="brandName"]{text-align:start}'
    ctx.effect(() => {
      const sync = () => {
        try { document.documentElement.toggleAttribute('data-kb-team-brand', kbBrandOverride !== null) } catch (e) { /* no document */ }
      }
      try { kbStyleOnce('kb-team-brand-css', KB_TEAM_BRAND_CSS) } catch (e) { /* no document */ }
      sync()
      const off = kbBrandSubscribe(sync)
      return () => { off(); try { document.documentElement.removeAttribute('data-kb-team-brand') } catch (e) { /* no document */ } }
    }, 'kybers: layout of the team brand')

    // Team brand from Kybernos Cloud: the active workspace's `brand` (see kbBrandFromCloud). It is asked for
    // shortly after start (never on the boot path), again every 10 minutes and when the tab comes back after
    // that long. The last brand is kept in localStorage so a reload shows it at once instead of flashing the
    // Kybernos one; the answer of the next fetch confirms or clears it. A brand set by another module is
    // never cleared from here: only what this effect set itself.
    ctx.effect(() => {
      const KEY = 'kybernos.brand.team.v1'
      const EVERY = 10 * 60 * 1000
      let last = 0
      let stop = false
      try {
        const kept = window.localStorage.getItem(KEY)
        if (kept !== null && kbBrandOverride === null) kbBrandSet(JSON.parse(kept), 'cloud')
      } catch (e) { /* storage blocked or not JSON: start with the default brand */ }
      const remember = () => {
        try {
          if (kbBrandSource === 'cloud' && kbBrandOverride !== null) window.localStorage.setItem(KEY, JSON.stringify(kbBrandOverride))
          else if (kbBrandSource === null) window.localStorage.removeItem(KEY)
        } catch (e) { /* storage blocked: the next fetch still applies it */ }
      }
      const refresh = async () => {
        if (stop) return
        last = Date.now()
        try {
          const r = await fetch('/kybernos-cloud/status', { cache: 'no-store' })
          if (r.ok !== true) return // host down or route missing: keep what is shown
          const brand = kbBrandFromCloud(await r.json())
          if (brand !== null) { if (!kbBrandSame(brand, kbBrandOverride)) kbBrandSet(brand, 'cloud') }
          else if (kbBrandSource === 'cloud') kbBrandSet(null)
          remember()
        } catch (e) { /* offline or not JSON: keep what is shown */ }
      }
      const onVisible = () => { try { if (document.visibilityState === 'visible' && Date.now() - last > EVERY) refresh() } catch (e) { /* no document */ } }
      const first = setTimeout(refresh, 3000)
      const timer = setInterval(refresh, EVERY)
      try { document.addEventListener('visibilitychange', onVisible) } catch (e) { /* no document */ }
      return () => {
        stop = true
        clearTimeout(first); clearInterval(timer)
        try { document.removeEventListener('visibilitychange', onVisible) } catch (e) { /* no document */ }
      }
    }, 'kybers: team brand (Kybernos Cloud)')

    // Contract for the other bundles (About) and for a Team module: components to draw the brand,
    // and the override seam. A bundle must treat every member as optional.
    try {
      if (typeof window !== 'undefined') {
        window.__KB_BRAND__ = { Mark: KybernosMark, Wordmark: KybernosWordmark, PoweredBy: KybernosPoweredBy, getOverride: kbBrandGet, setOverride: kbBrandSet, subscribe: kbBrandSubscribe, faviconHref: kbBrandFaviconHref }
      }
    } catch (e) { /* outside a browser */ }

    // ── invitation : un CADEAU dans la rangee d'icones du pied, juste a droite
    //    du (i) « Help & docs ». La carte pleine largeur (titre + sous-titre +
    //    chevron), posee au-dessus des icones, a ete retiree le 24/09/2026 —
    //    retour utilisateur : « il prend beaucoup d'espace ». Elle occupait une
    //    rangee entiere du pied pour deux lignes de texte, alors que le geste se
    //    dit en une icone. Le libelle complet survit dans le title ET dans
    //    l'aria-label : rien ne disparait pour les lecteurs d'ecran ni au survol.
    //    Le glyphe est peint dans un ton « cadeau » (ambre) au lieu du gris des
    //    autres icones — c'est la seule entree coloree de la rangee, donc l'oeil
    //    la trouve sans libelle permanent.
    //
    //    Au CLIC (retour du meme jour) : le cadeau n'ouvre plus l'onglet, il
    //    ouvre une CARTE — le code de parrainage en gros, « Partager », le lien
    //    en un clic, et le lien vers la page qui reste au pied de la carte. ──
    // The referral card lives on the server's account page (`<web>/account`); the server's own host, never a legacy web app's.
    const kbReferralPage = () => kbServer.web.replace(/\/+$/, '') + '/account'
    // Where the card's « Open the referral page » link goes when nobody claims the request below: the Referral page of the app (the app follows the hash, and keeps it through its own
    // sign-in). The plain address stays for what is handed out (the share fallbacks).
    const kbReferralPageHref = () => kbReferralPage() + '#referral'
    // <kb-referral-open>
    /** The card's « Open the referral page »: the footer (kybernos-cloud) owns the single-use console link, which the HOST asks for and opens in the system browser, signed in, on the
     *  page the profile menu's Referral entry opens. The card asks it with a window event it may cancel; it cancels when the account is connected. True: the footer took it (the card
     *  must not follow its own link). False: nobody did (signed out, no footer, no events): the link is followed, and the server's own sign-in answers. */
    const kbReferralOpenAsk = (section) => {
      try {
        const ask = new CustomEvent('kybernos-cloud:account', { cancelable: true, detail: { section: section } })
        return window.dispatchEvent(ask) === false
      } catch (e) { return false }
    }
    // </kb-referral-open>
    // Le code et le lien sont ceux de la page de parrainage, qui les tient d'une
    // session WEB Kybernos (fonction Supabase `kybernos-referral-info`, mesuree
    // le 24/09/2026 : 401 sans JWT web) que le plugin n'a pas — et l'API n'expose
    // aucune route de parrainage (404 sur dix chemins). La carte les recueille
    // donc UNE fois, les garde sur l'appareil (localStorage : rien ne part sur le
    // reseau), et les rend copiables et partageables. Le jour ou une route
    // serveur les rend au compte DSH, seul `kbReferralRead` change.
    const KB_REFERRAL_KEY = 'kb8.referral'
    const kbReferralRead = () => {
      try {
        const brut = window.localStorage.getItem(KB_REFERRAL_KEY)
        const j = brut === null ? null : JSON.parse(brut)
        if (j !== null && typeof j === 'object') {
          return { code: typeof j.code === 'string' ? j.code : '', link: typeof j.link === 'string' ? j.link : '' }
        }
      } catch (e) { /* stockage local indisponible : la carte repart du formulaire */ }
      return { code: '', link: '' }
    }
    const kbReferralWrite = (valeur) => {
      try { window.localStorage.setItem(KB_REFERRAL_KEY, JSON.stringify(valeur)); return true } catch (e) { return false }
    }
    /** Un texte colle -> { code, link }. Un lien porte le code (dernier segment,
     *  ou `ref`/`code` en parametre) ; un code nu n'a pas de lien : on n'en
     *  invente pas, le partage retombe alors sur la page de parrainage. */
    const kbReferralParse = (texte) => {
      const t = String(texte === undefined || texte === null ? '' : texte).trim()
      if (t === '') return { code: '', link: '' }
      if (/^https?:\/\//i.test(t) !== true) return { code: t, link: '' }
      let code = ''
      try {
        const u = new URL(t)
        const q = u.searchParams.get('ref') !== null ? u.searchParams.get('ref') : u.searchParams.get('code')
        const parts = u.pathname.split('/').filter((p) => p !== '')
        code = (q !== null && q !== '') ? q : (parts.length > 0 ? parts[parts.length - 1] : '')
      } catch (e) { code = '' }
      return { code: code, link: t }
    }
    // <kb-referral-offer>
    // What the card says about money is what the SERVER says it pays: the offer `GET /v1/referral` reports, relayed by the host as `offer`. It used to say
    // a fixed number of credits whatever the server paid, or whether it paid at all. No offer (the server runs none, an older host does not relay it, the
    // account is not linked): the card says nothing about an amount.
    /** The offer the host relayed, as `{ amount }` (a positive number of dollars), or null. */
    const kbReferralOfferOf = (j) => {
      if (j === null || j === undefined || typeof j !== 'object' || j.offer === null || j.offer === undefined || typeof j.offer !== 'object') return null
      const raw = typeof j.offer.amount_usd === 'string' ? j.offer.amount_usd.trim() : ''
      if (/^\d{1,6}(?:\.\d{1,2})?$/.test(raw) !== true) return null
      const amount = Number(raw)
      return amount > 0 ? { amount: amount } : null
    }
    /** « $5 », « $2.50 »: in the order and with the sign of the page's language (the product's French is `fr` for the runtime). */
    const kbReferralMoney = (amount, language) => {
      const locale = language === 'kybernos' ? 'fr' : String(language === undefined || language === null || language === '' ? 'en' : language)
      try {
        return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(amount)
      } catch (e) { return '$' + String(amount) }
    }
    // </kb-referral-offer>
    const KbReferralGift = () => {
      const label = kbt('menu.referral.title')
      const [open, setOpen] = React.useState(false)
      const [rel, setRel] = React.useState(kbReferralRead)
      const [draft, setDraft] = React.useState('')
      const [editing, setEditing] = React.useState(false)
      const [copied, setCopied] = React.useState('')
      const [pos, setPos] = React.useState(null)
      // Variante « en GRAND, centrée » (demande du 30/09) : la carte ouverte
      // depuis le menu principal (« Parrainage ») se pose au MILIEU de la
      // fenêtre, plus large et plus lisible ; le cadeau du pied garde la
      // carte ancrée au-dessus de lui.
      const [grand, setGrand] = React.useState(false)
      const bouton = React.useRef(null)
      // Le code du COMPTE lie (route hote /kybernos-cloud/referral) : la carte
      // l'affiche sans rien demander. Le collage manuel reste le repli quand la
      // route n'existe pas encore (plugin hote plus vieux), quand le compte
      // n'est pas lie, ou quand il n'a pas encore de code — jamais de valeur
      // inventee : `cloud` ne porte que ce que le serveur a rendu.
      const [cloud, setCloud] = React.useState(null)
      const [cloudMotif, setCloudMotif] = React.useState('')
      // The offer the server runs now (null: none, or not known yet): the only thing the card says about money.
      const [offer, setOffer] = React.useState(null)
      // Position FIXE, calculee au clic : le pied est une grille dans une colonne
      // qui defile — un popover en position absolue serait rogne. On l'ancre
      // au-dessus du cadeau et on le borne au viewport.
      const placer = () => {
        const b = bouton.current
        if (b === null) return
        const r = b.getBoundingClientRect()
        const w = 304
        const gauche = Math.max(8, Math.min(r.left - 4, window.innerWidth - w - 8))
        setPos({ left: gauche, bottom: Math.max(8, window.innerHeight - r.top + 8), width: w })
      }
      const basculer = () => {
        if (open === true) { setOpen(false); return }
        setGrand(false)
        placer()
        setDraft(rel.link !== '' ? rel.link : rel.code)
        setCopied('')
        setOpen(true)
      }
      // Opening from a window event, BIG and CENTRED (variant `kbu-rel-grand`): the way the unified footer menu's Referral entry used to open this card. That entry now opens the app's
      // Referral page in the browser, so nothing in the repos sends `kybernos:menu:gift` any more, and the icon row (the gift button) is zero-size and hidden: the card cannot be
      // reached by a person today.
      React.useEffect(() => {
        const ouvrir = () => {
          setGrand(true)
          setDraft(rel.link !== '' ? rel.link : rel.code)
          setCopied('')
          setOpen(true)
        }
        window.addEventListener('kybernos:menu:gift', ouvrir)
        return () => window.removeEventListener('kybernos:menu:gift', ouvrir)
      }, [rel])
      React.useEffect(() => {
        if (open !== true) return undefined
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        const onDown = (e) => {
          const c = e.target
          if (bouton.current !== null && bouton.current.contains(c) === true) return
          const p = document.getElementById('kbu-referral-pop')
          if (p !== null && p.contains(c) === true) return
          setOpen(false)
        }
        const onMove = () => setOpen(false)
        document.addEventListener('keydown', onKey)
        document.addEventListener('mousedown', onDown)
        window.addEventListener('resize', onMove)
        return () => {
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('mousedown', onDown)
          window.removeEventListener('resize', onMove)
        }
      }, [open, rel])
      // One read per opening: the account's code does not change while the card is open, but the server's offer can start or end between two
      // openings, so it is read again each time (the effect depends on `open` alone: `setCloud` does not replay it).
      React.useEffect(() => {
        if (open !== true) return undefined
        let vivant = true
        fetch('/kybernos-cloud/referral', { headers: { accept: 'application/json' } })
          .then((r) => r.json().catch(() => null))
          .then((j) => {
            if (vivant !== true || j === null || typeof j !== 'object') return
            setOffer(j.ok === true ? kbReferralOfferOf(j) : null)
            const code = typeof j.code === 'string' && j.code !== '' ? j.code : ''
            if (j.ok === true && code !== '') {
              // `share_url` n'est rendu que si le serveur a une base d'app
              // configuree (STRIPE_APP_URL, cote Edge Function) : le proxy dev
              // ne l'a pas et rend null. On derive alors le lien du contrat
              // DOCUMENTE de l'Edge Function (`${APP}/r/${code}`), avec
              // l'origine de la page de parrainage qu'on ouvre deja — jamais un
              // hote invente, et le tier suit tout seul.
              const rendu = typeof j.share_url === 'string' && j.share_url !== '' ? j.share_url : ''
              let origine = ''
              try { origine = new URL(kbReferralPage()).origin } catch (e) { origine = '' }
              const lien = rendu !== '' ? rendu : (origine !== '' ? origine + '/r/' + code : '')
              setCloud({ code: code, link: lien })
              return
            }
            if (typeof j.motif === 'string' && j.motif !== '') setCloudMotif(j.motif)
          })
          .catch(() => { /* route absente : la carte reste sur le collage manuel */ })
        return () => { vivant = false }
      }, [open])
      const enregistrer = () => {
        const v = kbReferralParse(draft)
        if (v.code === '' && v.link === '') return
        setRel(v)
        kbReferralWrite(v)
        setEditing(false)
      }
      const copier = async (quoi) => {
        const texte = quoi === 'code' ? codeAffiche : (lienAffiche !== '' ? lienAffiche : kbReferralPage())
        if (texte === '') return
        try { await navigator.clipboard.writeText(texte); setCopied(quoi) } catch (e) { setCopied('') }
      }
      // Partager : la feuille native (macOS : AirDrop, Mail, Messages…) quand le
      // navigateur l'offre ; sinon on copie le lien, ce qui reste un partage.
      const partager = async () => {
        const url = lienAffiche !== '' ? lienAffiche : kbReferralPage()
        try {
          if (typeof navigator.share === 'function') {
            await navigator.share({ title: label, text: offerText !== '' ? kbt('menu.referral.sharetext.offer').replace('{amount}', money) : kbt('menu.referral.sharetext'), url: url })
            return
          }
        } catch (e) { /* partage refuse ou annule : on retombe sur la copie */ }
        await copier('link')
      }
      // The sentence about money, from the server's offer: empty when there is none (then nothing is said, anywhere).
      const money = offer === null ? '' : kbReferralMoney(offer.amount, (() => { try { return kbLocaleRead() } catch (e) { return 'en' } })())
      const offerText = money === '' ? '' : kbt('menu.referral.offer').replace('{amount}', money)
      const tip = offerText !== '' ? label + ' — ' + offerText : label
      const duCompte = cloud !== null && typeof cloud.code === 'string' && cloud.code !== ''
      const codeAffiche = duCompte === true ? cloud.code : rel.code
      const lienAffiche = (duCompte === true && typeof cloud.link === 'string' && cloud.link !== '') ? cloud.link : rel.link
      const aCode = codeAffiche !== ''
      const carte = open === false ? null : h('div', {
        className: 'kbu-rel-pop' + (grand === true ? ' kbu-rel-grand' : ''),
        id: 'kbu-referral-pop', role: 'dialog', 'aria-label': label,
        style: grand === true
          // Centrée au milieu de la fenêtre : le centrage porte sur le
          // TRANSFORM (la classe), la pose passe par le style en ligne —
          // bottom annulé, la carte respire à 460 px.
          ? { left: '50%', top: '50%', bottom: 'auto', width: '460px' }
          : (pos === null ? undefined : { left: pos.left + 'px', bottom: pos.bottom + 'px', width: pos.width + 'px' }),
      },
        h('div', { className: 'kbu-rel-h' },
          h('span', { className: 'kbu-rel-badge' }, Icon('gift', 15)),
          h('div', { className: 'kbu-rel-hx' },
            h('b', null, label),
            offerText !== '' ? h('span', null, offerText) : null),
          h('button', {
            type: 'button', className: 'kbu-rel-x', title: kbt('menu.referral.close'),
            'aria-label': kbt('menu.referral.close'), onClick: () => setOpen(false),
          }, Icon('x', 14))),
        (aCode === true && editing === false)
          ? h('div', { className: 'kbu-rel-code' },
              h('span', { className: 'kbu-rel-cl' }, kbt('menu.referral.code')),
              h('div', { className: 'kbu-rel-cv' },
                h('code', { className: 'kbu-rel-code-v' }, codeAffiche),
                h('button', { type: 'button', className: 'kbu-rel-mini', onClick: () => copier('code') }, copied === 'code' ? kbt('menu.referral.copied') : kbt('menu.referral.copycode'))),
              (duCompte === true ? h('span', { className: 'kbu-rel-src' }, kbt('menu.referral.fromaccount')) : null))
          : h('div', { className: 'kbu-rel-form' },
              h('label', { className: 'kbu-rel-lab', htmlFor: 'kbu-rel-in' }, kbt('menu.referral.paste')),
              h('div', { className: 'kbu-rel-row' },
                h('input', {
                  id: 'kbu-rel-in', className: 'kbu-rel-in', type: 'text', value: draft,
                  placeholder: kbt('menu.referral.code'), onChange: (e) => setDraft(e.target.value),
                  onKeyDown: (e) => { if (e.key === 'Enter') enregistrer() },
                }),
                h('button', { type: 'button', className: 'kbu-rel-save', onClick: enregistrer }, kbt('menu.referral.save'))),
              h('span', { className: 'kbu-rel-hint' }, cloudMotif !== '' ? cloudMotif : kbt('menu.referral.local'))),
        h('div', { className: 'kbu-rel-acts' },
          h('button', { type: 'button', className: 'kbu-rel-share', onClick: partager }, Icon('link', 15), kbt('menu.referral.share')),
          h('button', { type: 'button', className: 'kbu-rel-ghost', onClick: () => copier('link') }, copied === 'link' ? kbt('menu.referral.copied') : kbt('menu.referral.copylink'))),
        h('div', { className: 'kbu-rel-foot' },
          h('a', {
            className: 'kbu-rel-open', href: kbReferralPageHref(), target: '_blank', rel: 'noreferrer noopener',
            onClick: (e) => { if (kbReferralOpenAsk('referral') === true) { e.preventDefault(); setOpen(false) } },
          },
            kbt('menu.referral.openpage'), Icon('chevronRight', 13)),
          (aCode === true && editing === false)
            ? h('button', { type: 'button', className: 'kbu-rel-edit', onClick: () => { setEditing(true); setDraft(rel.link !== '' ? rel.link : rel.code) } }, kbt('menu.referral.change'))
            : null))
      return h(React.Fragment, null,
        h('button', {
          type: 'button', ref: bouton,
          className: 'kbu-btn kbu-btn-gift' + (open === true ? ' on' : ''),
          title: tip, 'aria-label': tip,
          'aria-haspopup': 'dialog', 'aria-expanded': open === true ? 'true' : 'false',
          onClick: basculer,
        }, Icon('gift', 16)),
        carte)
    }

    // ── The feedback form (V-10) ─────────────────────────────────────────────────────────────────────
    // « Send feedback » of the footer menu opens a small form: a type, a message, and an optional technical context (off by
    // default). It POSTs to /kybernos/feedback, which appends one line to <DSH home>/kybernos/feedback.jsonl and sends NOTHING
    // anywhere (the « Send » button posts to /kybernos/feedback/send, below): the person reads « Saved on this computer — it is sent only when you export it ». « Export feedback » copies the
    // file to the clipboard. The interview with the assistant (the skill report-feedback, which can reach the Kybernos team) stays one
    // click away. A screenshot is not offered: the page cannot be captured without the screen-capture permission prompt.
    const KB_FB_TYPES = ['bug', 'idea', 'question']
    // <kb-feedback-send>
    // The words for what « Send » got back, as the keys of the sentences to show (never a claim of delivery that did not happen). The host answers 200 with
    // `{ ok, error, retryable, deduped }` for everything the relay did or did not do, and 401 / 403 / 503 only when its own guard refused the page; 0 is « no answer ».
    const KB_FB_SEND_WHY = {
      non_connecte: 'kbui.fb.err.signedout', reconnexion_requise: 'kbui.fb.err.reconnect', reseau_indisponible: 'kbui.fb.err.net', envoi_indisponible: 'kbui.fb.err.net',
      github_indisponible: 'kbui.fb.err.team', base_indisponible: 'kbui.fb.err.team', en_cours: 'kbui.fb.err.busy', trop_de_demandes: 'kbui.fb.err.rate',
    }
    const kbFbSendVerdict = (status, out) => {
      const o = out !== null && out !== undefined && typeof out === 'object' && !Array.isArray(out) ? out : null
      // Kept on this computer: not sent, not lost. The tone is the one of a success because nothing is left for the person to do.
      if (o !== null && o.queued === true) return { tone: 'ok', keys: ['kbui.fb.queued'], wait: null }
      if (o !== null && o.ok === true) return { tone: 'ok', keys: [o.deduped === true ? 'kbui.fb.sent.again' : 'kbui.fb.sent'], wait: null }
      if (status === 401 || status === 403 || status === 503) return { tone: 'err', keys: ['kbui.fb.signin'], wait: null }
      if (status === 0) return { tone: 'err', keys: ['kbui.fb.err.local'], wait: null }
      const code = o !== null && typeof o.error === 'string' ? o.error : ''
      const why = Object.prototype.hasOwnProperty.call(KB_FB_SEND_WHY, code) ? KB_FB_SEND_WHY[code] : 'kbui.fb.err.refused'
      const keys = [why]
      // The relay holds a report's id for a while after a failed call: it says how long, and asking sooner only gets « already being sent ».
      const wait = o !== null && typeof o.retry_after === 'number' && o.retry_after > 0 && o.retry_after <= 3600 ? Math.ceil(o.retry_after) : null
      if (why === 'kbui.fb.err.team' || why === 'kbui.fb.err.busy') keys.push(wait !== null ? 'kbui.fb.err.wait' : 'kbui.fb.err.moment')
      if (o !== null && o.retryable === true) keys.push('kbui.fb.err.kept')
      return { tone: 'err', keys: keys, wait: wait }
    }
    /** « 45 s », « 2 min »: how long the relay asks to wait, in units that read the same in every language. */
    const kbFbWaitText = (seconds) => (seconds < 90 ? String(Math.max(1, Math.round(seconds))) + ' s' : String(Math.ceil(seconds / 60)) + ' min')
    // </kb-feedback-send>
    const KbFeedbackForm = () => {
      const [open, setOpen] = React.useState(false)
      const [type, setType] = React.useState('bug')
      const [message, setMessage] = React.useState('')
      const [withContext, setWithContext] = React.useState(false)
      const [busy, setBusy] = React.useState('')
      const [note, setNote] = React.useState(null)
      const [manual, setManual] = React.useState('')
      // Screenshots and the optional address: what a person attaches to a report. The page never captures the screen itself — the
      // image comes from the clipboard, a drop or a file the person picks, so no permission prompt is ever needed.
      const [shots, setShots] = React.useState([])
      const [contact, setContact] = React.useState('')
      // Whether this DSH is signed in to a Kybernos account, read at every opening: only then is « Send » offered (the relay needs the account).
      const [signedIn, setSignedIn] = React.useState(false)
      React.useEffect(() => {
        if (open !== true) return undefined
        let alive = true
        setSignedIn(false)
        fetch('/kybernos-cloud/status', { cache: 'no-store' })
          .then((r) => r.json())
          .then((j) => { if (alive === true && j !== null && typeof j === 'object' && j.ok === true && j.connected === true) setSignedIn(true) })
          .catch(() => { /* no answer: not offered, the text below says why */ })
        return () => { alive = false }
      }, [open])
      React.useEffect(() => {
        // The technical details are off at every opening: a person who ticked them once is not asked to remember to untick.
        // A cancelled event says « a form is here » (the conversation menu's Feedback row asks before it takes over); a probe opens nothing.
        const ouvrir = (ev) => {
          try { if (ev !== undefined && ev !== null && typeof ev.preventDefault === 'function') ev.preventDefault() } catch (e) { /* not an event */ }
          if (ev !== undefined && ev !== null && ev.detail !== null && ev.detail !== undefined && ev.detail.probe === true) return
          setNote(null); setManual(''); setWithContext(false); setOpen(true)
        }
        window.addEventListener('kybernos:menu:feedback', ouvrir)
        return () => window.removeEventListener('kybernos:menu:feedback', ouvrir)
      }, [])
      React.useEffect(() => {
        if (open !== true) return undefined
        // Captured, because the Settings dialog beneath also closes on Escape.
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setOpen(false) } }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [open])
      const why = (status, out) => {
        if (status === 507 || (out !== null && out.error === 'full')) return kbt('kbui.fb.full')
        if (status === 401 || status === 403 || status === 503) return kbt('kbui.fb.signin')
        return kbt('kbui.fb.fail')
      }
      // ── Screenshots: the person attaches what he sees. Paste (⌘V), drop, or pick a file; three at most, 5 MB each, images only.
      // Nothing is captured by the page, so no screen-capture permission prompt is ever asked for.
      const ajouterImage = (file) => {
        if (file === null || file === undefined) return
        if (!/^image\/(png|jpeg|webp)$/.test(String(file.type || ''))) { setNote({ tone: 'err', text: kbt('kbui.fb.shots.bad') }); return }
        if (Number(file.size) > 5 * 1024 * 1024) { setNote({ tone: 'err', text: kbt('kbui.fb.shots.big') }); return }
        let depasse = false
        setShots((prev) => {
          if (prev.length >= 3) { depasse = true; return prev }
          return prev.concat([{ file: file, type: String(file.type), url: URL.createObjectURL(file), name: String(file.name || 'capture') }])
        })
        setNote(depasse === true ? { tone: 'err', text: kbt('kbui.fb.shots.max') } : null)
      }
      const choisirImage = () => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'image/png,image/jpeg,image/webp'
        input.addEventListener('change', () => { if (input.files !== null && input.files !== undefined && input.files[0] !== undefined) ajouterImage(input.files[0]) })
        input.click()
      }
      const retirerImage = (rang) => setShots((prev) => {
        const image = prev[rang]
        if (image !== undefined) { try { URL.revokeObjectURL(image.url) } catch (e) { /* déjà révoquée */ } }
        return prev.filter((x, k) => k !== rang)
      })
      React.useEffect(() => {
        if (open !== true) return undefined
        const onPaste = (e) => {
          try {
            const items = e.clipboardData !== null && e.clipboardData !== undefined ? Array.from(e.clipboardData.items) : []
            const image = items.find((i) => i.kind === 'file' && /^image\/(png|jpeg|webp)$/.test(String(i.type)))
            if (image === undefined) return
            e.preventDefault()
            ajouterImage(image.getAsFile())
          } catch (err) { /* un presse-papiers illisible : il ne se passe rien */ }
        }
        window.addEventListener('paste', onPaste)
        return () => window.removeEventListener('paste', onPaste)
      }, [open])
      const save = async () => {
        const text = message.trim()
        if (text === '' || busy !== '') return
        setBusy('save'); setNote(null); setManual('')
        let out = null
        let status = 0
        try {
          const page = withContext === true
            ? { title: String(document.title || ''), lang: String(document.documentElement.lang || navigator.language || ''), width: window.innerWidth, height: window.innerHeight }
            : undefined
          const r = await fetch('/kybernos/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: type, message: text, context: withContext === true, page: page }) })
          status = r.status
          out = await r.json().catch(() => null)
        } catch (e) { out = null }
        setBusy('')
        if (out !== null && out.ok === true) { setMessage(''); setNote({ tone: 'ok', text: kbt('kbui.fb.saved') }) } else setNote({ tone: 'err', text: why(status, out) })
      }
      const send = async () => {
        const text = message.trim()
        if (text === '' || busy !== '') return
        setBusy('send'); setNote(null); setManual('')
        let out = null
        let status = 0
        const attaches = []
        try {
          // The screenshots go first, one by one: the report names them by id, so an image that fails stops the send BEFORE anything
          // is filed — the person keeps their text and their images, and nothing is half-sent.
          for (const shot of shots) {
            const up = await fetch('/kybernos/feedback/attachment', { method: 'POST', headers: { 'content-type': shot.type }, body: shot.file })
            const made = await up.json().catch(() => null)
            if (up.status !== 201 || made === null || made.ok !== true) {
              setBusy(''); setNote({ tone: 'err', text: kbt('kbui.fb.err.image') }); return
            }
            // `local: true` = the server does not take screenshots yet: the host has kept the image beside the reports, and the
            // report goes without an id. Nothing is thrown away, and the person sees a normal success.
            if (typeof made.id === 'string') attaches.push(made.id)
          }
          const page = withContext === true
            ? { title: String(document.title || ''), lang: String(document.documentElement.lang || navigator.language || ''), width: window.innerWidth, height: window.innerHeight }
            : undefined
          const r = await fetch('/kybernos/feedback/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: type, message: text, context: withContext === true, page: page, contact: contact.trim(), attachments: attaches }) })
          status = r.status
          out = await r.json().catch(() => null)
        } catch (e) { out = null; status = 0 }
        setBusy('')
        const verdict = kbFbSendVerdict(status, out)
        if (verdict.tone === 'ok') {
          setMessage(''); setContact('')
          for (const image of shots) { try { URL.revokeObjectURL(image.url) } catch (e) { /* déjà révoquée */ } }
          setShots([])
        }
        const texte = verdict.keys.map((k) => kbt(k).replace('{t}', verdict.wait === null ? '' : kbFbWaitText(verdict.wait))).join(' ')
        setNote({ tone: verdict.tone, text: verdict.tone === 'ok' && attaches.length > 0
          ? kbt('kbui.fb.sent.attached').replace('{n}', String(attaches.length))
          : texte })
      }
      const exporter = async () => {
        if (busy !== '') return
        setBusy('export'); setNote(null); setManual('')
        let out = null
        let status = 0
        try {
          const r = await fetch('/kybernos/feedback/export', { headers: { accept: 'application/json' } })
          status = r.status
          out = await r.json().catch(() => null)
        } catch (e) { out = null }
        setBusy('')
        if (out === null || out.ok !== true) { setNote({ tone: 'err', text: why(status, out) }); return }
        if (out.count === 0) { setNote({ tone: 'ok', text: kbt('kbui.fb.empty') }); return }
        let copied = false
        try { await navigator.clipboard.writeText(out.text); copied = true } catch (e) { copied = false }
        if (copied === true) setNote({ tone: 'ok', text: out.count === 1 ? kbt('kbui.fb.copied.one') : kbt('kbui.fb.copied.many').replace('{n}', String(out.count)) })
        else { setManual(out.text); setNote({ tone: 'err', text: kbt('kbui.fb.copyfail') }) }
      }
      const withAssistant = () => {
        setOpen(false)
        try { if (typeof kbOpenFeedbackChat === 'function') kbOpenFeedbackChat(kbt('kbui.feedback.draft')) } catch (e) { /* the form stays the way in */ }
      }
      if (open !== true) return null
      const title = kbt('kbui.send.feedback')
      return kbPortalDe(h('div', { className: 'kbfb-overlay', onMouseDown: (e) => { if (e.target === e.currentTarget) setOpen(false) } },
        h('div', { className: 'kbfb-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-kb': 'feedback-form' },
          h('div', { className: 'kbfb-head' },
            h('b', null, title),
            h('button', { type: 'button', className: 'kbfb-x', 'aria-label': kbt('kbui.fb.close'), title: kbt('kbui.fb.close'), onClick: () => setOpen(false) }, Icon('x', 16))),
          h('div', { className: 'kbfb-types', role: 'radiogroup', 'aria-label': kbt('kbui.fb.type') },
            KB_FB_TYPES.map((k) => h('button', { key: k, type: 'button', role: 'radio', 'aria-checked': type === k ? 'true' : 'false', className: 'kbfb-type' + (type === k ? ' on' : ''), 'data-type': k, onClick: () => setType(k) }, kbt('kbui.fb.type.' + k)))),
          h('label', { className: 'kbfb-lab', htmlFor: 'kbfb-msg' }, kbt('kbui.fb.message')),
          h('textarea', { id: 'kbfb-msg', className: 'kbfb-msg', rows: 6, maxLength: 4000, value: message, placeholder: kbt('kbui.fb.placeholder'), autoFocus: true, onChange: (e) => { setMessage(e.target.value); if (note !== null) setNote(null) } }),
          // Screenshots — optional, and always the person's own gesture (paste, drop, file). Nothing is captured by the page.
          h('div', { className: 'kbfb-shots', 'data-kb': 'feedback-shots' },
            h('div', { className: 'kbfb-shots-head' },
              h('span', { className: 'kbfb-lab' }, kbt('kbui.fb.shots')),
              h('span', { className: 'kbm-tag', 'data-tone': 'outline' }, kbt('kbui.fb.shots.optional')),
              h('span', { className: 'kbfb-count' }, String(shots.length) + ' / 3')),
            h('div', {
              className: 'kbfb-drop', role: 'button', tabIndex: 0, 'data-kb': 'feedback-drop',
              onClick: choisirImage,
              onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choisirImage() } },
              onDragOver: (e) => { e.preventDefault(); try { e.currentTarget.classList.add('over') } catch (er) { /* pas grave */ } },
              onDragLeave: (e) => { try { e.currentTarget.classList.remove('over') } catch (er) { /* pas grave */ } },
              onDrop: (e) => {
                e.preventDefault()
                try { e.currentTarget.classList.remove('over') } catch (er) { /* pas grave */ }
                const files = e.dataTransfer !== null && e.dataTransfer !== undefined ? Array.from(e.dataTransfer.files || []) : []
                for (const f of files.slice(0, 3 - shots.length)) ajouterImage(f)
              },
            },
              h('span', null, kbt('kbui.fb.shots.drop')),
              h('span', { className: 'kbfb-drop-btn' }, kbt('kbui.fb.shots.add'))),
            shots.length === 0 ? null : h('div', { className: 'kbfb-thumbs' }, shots.map((s, i) => h('div', { key: s.url, className: 'kbfb-thumb' },
              h('img', { src: s.url, alt: '' }),
              h('button', { type: 'button', className: 'kbfb-thumb-x', 'data-kb': 'feedback-shot-remove', 'aria-label': kbt('kbui.fb.shots.remove'), title: kbt('kbui.fb.shots.remove'), onClick: () => retirerImage(i) }, '✕')))),
            h('p', { className: 'kbfb-hint' }, kbt('kbui.fb.shots.hint'))),
          // The address is optional: with none, the report stays anonymous and the team cannot answer.
          h('label', { className: 'kbfb-lab', htmlFor: 'kbfb-contact' }, kbt('kbui.fb.contact')),
          h('input', { id: 'kbfb-contact', className: 'kbfb-contact', type: 'email', maxLength: 200, value: contact, autoComplete: 'email', placeholder: kbt('kbui.fb.contact.hint'), onChange: (e) => setContact(e.target.value) }),
          h('label', { className: 'kbfb-ctx' },
            h('input', { type: 'checkbox', checked: withContext, onChange: (e) => setWithContext(e.target.checked), 'data-kb': 'feedback-context' }),
            h('span', null, h('b', null, kbt('kbui.fb.context')), h('i', null, kbt('kbui.fb.context.hint')))),
          note === null ? null : h('div', { className: 'kbfb-note', 'data-tone': note.tone, role: 'status', 'data-kb': 'feedback-note' }, note.text),
          manual === '' ? null : h('textarea', { className: 'kbfb-manual', readOnly: true, rows: 6, value: manual, onFocus: (e) => { try { e.target.select() } catch (er) { /* no selection */ } } }),
          h('div', { className: 'kbfb-hint', 'data-kb': 'feedback-hint' }, signedIn === true ? kbt('kbui.fb.hint.signedin') : kbt('kbui.fb.hint.signedout')),
          h('div', { className: 'kbfb-acts' },
            // Signed out, the send button stays: it takes the PUBLIC door (no account, nothing to connect). It is primary when there is
            // nothing else to press, so a person who just hit a bug never has to read a paragraph to find out how to tell us.
            h('button', { type: 'button', className: 'kbfb-btn kbfb-primary', 'data-kb': 'feedback-send', disabled: busy !== '' || message.trim() === '', onClick: send }, busy === 'send' ? kbt('kbui.fb.sending') : kbt(signedIn === true ? 'kbui.fb.send' : 'kbui.fb.send.anon')),
            h('button', { type: 'button', className: 'kbfb-btn', 'data-kb': 'feedback-save', disabled: busy !== '' || message.trim() === '', onClick: save }, busy === 'save' ? kbt('kbui.fb.saving') : kbt('kbui.fb.save')),
            h('button', { type: 'button', className: 'kbfb-btn', 'data-kb': 'feedback-export', disabled: busy !== '', onClick: exporter }, busy === 'export' ? kbt('kbui.fb.exporting') : kbt('kbui.fb.export'))),
          h('button', { type: 'button', className: 'kbfb-link', 'data-kb': 'feedback-assistant', onClick: withAssistant }, kbt('kbui.fb.assistant')))))
    }
    ctx.effect(() => styles.insert(`
.kbfb-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.5)}
.kbfb-card{box-sizing:border-box;width:min(480px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:20px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 24px 60px rgba(0,0,0,.45);font-size:14px;line-height:1.45}
.kbfb-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kbfb-head b{font-size:16px;font-weight:600}
.kbfb-x{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;margin:-8px -8px -8px 0;border:none;border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbfb-x:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbfb-types{display:flex;gap:6px;flex-wrap:wrap}
.kbfb-type{height:36px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:18px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer}
.kbfb-type.on{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
.kbfb-lab{font-size:12px;font-weight:600;color:var(--dsw-alias-label-tertiary)}
.kbfb-msg,.kbfb-manual{box-sizing:border-box;width:100%;resize:vertical;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px}
.kbfb-msg:focus,.kbfb-manual:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.kbfb-manual{font-family:var(--ds-font-family-code,monospace);font-size:12px}
/* Captures : la zone de dépôt, les vignettes, et l'adresse facultative. */
.kbfb-shots{display:flex;flex-direction:column;gap:8px}
.kbfb-shots-head{display:flex;align-items:center;gap:8px}
.kbfb-count{margin-left:auto;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.kbfb-drop{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;box-sizing:border-box;width:100%;min-height:72px;padding:12px;border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:13px;line-height:20px}
.kbfb-drop:hover,.kbfb-drop.over{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-interactive-bg-hover)}
.kbfb-drop:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbfb-drop-btn{display:inline-flex;align-items:center;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;color:var(--dsw-alias-label-primary);font-size:12px;white-space:nowrap}
.kbfb-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
.kbfb-thumb{position:relative;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-module-platform)}
.kbfb-thumb img{display:block;width:100%;height:64px;object-fit:cover}
.kbfb-thumb-x{position:absolute;top:4px;right:4px;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:none;border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:12px;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.kbfb-thumb-x:hover{background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}
.kbfb-contact{box-sizing:border-box;width:100%;height:36px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px}
.kbfb-contact:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.kbfb-ctx{display:flex;align-items:flex-start;gap:10px;cursor:pointer}
.kbfb-ctx input{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.kbfb-ctx span{display:flex;flex-direction:column;gap:2px}
.kbfb-ctx i{font-style:normal;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.kbfb-note{padding:8px 12px;border-radius:10px;font-size:13px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);color:var(--dsw-alias-label-primary)}
.kbfb-note[data-tone="err"]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}
.kbfb-hint{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kbfb-acts{display:flex;gap:8px;flex-wrap:wrap}
.kbfb-btn{height:40px;padding:0 16px;border:1px solid var(--dsw-alias-border-l2);border-radius:20px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:500;cursor:pointer}
.kbfb-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.kbfb-btn:disabled{opacity:.4;cursor:not-allowed}
.kbfb-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.kbfb-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.kbfb-link{align-self:flex-start;padding:4px 0;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;text-decoration:underline;cursor:pointer}
.kbfb-link:hover{color:var(--dsw-alias-brand-primary)}
@media (pointer:coarse){.kbfb-btn,.kbfb-type{height:44px}.kbfb-link{min-height:44px}}
`), 'kybers: feedback form')

