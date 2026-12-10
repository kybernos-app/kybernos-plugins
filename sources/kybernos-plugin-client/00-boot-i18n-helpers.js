window.__ModuleLoader__.load({
  id: '@local/kybernos',
  factory(require) {
    // Sans ce try, une erreur d'evaluation dans le corps de la factory (helper
    // `const` lu avant sa declaration, donc en zone morte temporelle) fait
    // echouer TOUTE l'entree du plugin : « Failed to load plugins » et plus
    // aucun moyen de revenir depuis la GUI. Ici on degrade : la GUI reste
    // utilisable, le plugin est desactive et l'erreur est tracee.
    try {
    const React = require('react');
const h = React.createElement

// Ouvrir un chat prérempli depuis un composant qui n'a pas `kbStartChatText`
// dans sa portée (barre d'outils de la sidebar) : la fonction est capturée à sa
// définition, en tête de factory, comme `kbt` juste en dessous. Reste `null`
// tant qu'aucune session n'a été montée → l'appelant prévoit un repli.
let kbOpenFeedbackChat = null
// (01/10) Rechargement du store kybers après une écriture (create/save) :
// posé par le store quand `load` existe, appelé par le pont host — même
// capture de fonction que kbOpenFeedbackChat ci-dessus.
let kbStoreReload = null

// ── mini-i18n : langue active (kybernos = fr) sinon en ───────────────────────
// `kbt` est declaree ICI, en tete de factory : un appel fait a la *definition*
// (menu, onglets lateraux, guides de navigation, enregistrement de vues) reste
// donc sur. Declaree plus bas, elle tombait dans la zone morte temporelle et
// faisait echouer tout le chargement — « web boot: 1 entry did not activate » —
// c'est-a-dire une session cassee sans retour possible.
// La langue reelle est branchee par apply() via `kbLocaleRead`.
let kbLocaleRead = () => 'en'
    // ── The texts of the pages: ./i18n/fr.json and ./i18n/en.json, served by the host route /kybernos/i18n ──
    // They used to be one 2,330-line table here. They are needed right now: `kbt` is called while this factory is still being evaluated (menus, side tabs,
    // navigation guides, view registration) and the engine runs a factory in one go, so an answer that arrives later (a fetch, a lazy chunk) would leave those
    // first texts as bare keys. The host puts them in the page itself (a data block, `i18nIndexRows`): nothing to ask, which a phone on the phone link needs
    // (its requests go through a service worker, and a synchronous one does not). A page without the block asks ONCE, synchronously, from the same machine;
    // the browser's console notes that synchronous requests are deprecated, which is the price of an order that cannot go wrong.
    // Every failure ends in an empty table or in one with a single language: `kbt` then falls back to English, then to French, then to the key, and DSH starts (rule 2).
    // The shape is the one the table always had, { key: { kybernos: 'fr', en: 'en' } }: window.__KB_T__ (the language plugin, the live checks) reads it as before.
    const kbDictLoad = () => {
      const table = {}
      try {
        const langsOf = (text) => {
          const answer = JSON.parse(text)
          return answer !== null && typeof answer === 'object' && answer.langs !== null && typeof answer.langs === 'object' ? answer.langs : {}
        }
        let langs = {}
        try {
          const block = document.getElementById('kybernos-i18n')
          if (block !== null) langs = langsOf(block.textContent)
        } catch (e) { langs = {} }
        if (Object.keys(langs).length === 0) {
          let base = '/kybernos'
          try { base = new URL('kybernos', document.baseURI).pathname.replace(/\/$/, '') } catch (e) { /* keep the default */ }
          const xhr = new XMLHttpRequest()
          xhr.open('GET', base + '/i18n?lang=fr,en', false)
          xhr.send(null)
          if (xhr.status !== 200) return table
          langs = langsOf(xhr.responseText)
        }
        for (const [id, locale] of [['fr', 'kybernos'], ['en', 'en']]) {
          const map = langs[id]
          if (map === null || map === undefined || typeof map !== 'object') continue
          for (const key of Object.keys(map)) {
            if (typeof map[key] !== 'string') continue
            if (Object.prototype.hasOwnProperty.call(table, key) === false) table[key] = {}
            table[key][locale] = map[key]
          }
        }
      } catch (e) { /* no network, no route, a corrupt answer: the table stays as far as it got */ }
      return table
    }
    const KB_T = kbDictLoad()
// ── Pont de langue (chantier RTL/arabe, 2026-09-25) ─────────────────────────
// La page Réglages ▸ Thème ▸ Langue traduit à la demande (moteur LLM du plugin
// thème, caché dans localStorage `kybernos.i18n.<lang>`) et expose
// `window.__KB_I18N_ACTIVE__`. La locale hôte, elle, ne connaît que fr/en :
// pour qu'une langue traduite (ar, es…) peigne l'interface, `kbt` consulte
// d'abord la langue active du thème, puis son dict — mis en cache ici (UNE
// lecture localStorage par langue et par page, pas par appel : `kbt` tourne
// des centaines de fois par rendu). Une langue absente du dict retombe sur
// l'anglais, comme avant — jamais de trou.
const KB_LANG_FALLBACK = 'en'
const KB_RTL_BASES = ['ar', 'he', 'fa', 'ur']
const kbLangActive = () => {
  try {
    const a = (typeof window !== 'undefined') ? window.__KB_I18N_ACTIVE__ : null
    if (a !== null && a !== undefined && a.lang !== null && a.lang !== undefined && String(a.lang) !== '') {
      const act = String(a.lang)
      if (act !== 'kybernos') return act
      // (01/10) « kybernos » posé par le thème est le DÉFAUT, pas un choix :
      // quand le shell parle anglais et que l'utilisateur n'a rien choisi dans
      // la page Thème (aucune clé kybernos.theme.lang), servir la variante en —
      // des onglets anglais sous un shell anglais. Un choix explicite
      // « Langue source » écrit la clé et reprend la main.
      try {
        if (localStorage.getItem('kybernos.theme.lang') === null && kbLocaleRead() === 'en') return 'en'
      } catch (e2) { /* storage indisponible : défaut */ }
      return act
    }
  } catch (e) { /* window indisponible (harnais de test) */ }
  try { const l = localStorage.getItem('kybernos.theme.lang'); if (l !== null && l !== '') return String(l) } catch (e) { /* localStorage indisponible */ }
  return null
}
// <kb-notify>
// The notification store behind the bell of the sidebar footer, and the toast that announces what lands while nobody looks.
// Any plugin can publish: `window.__KB_NOTIFY__.push({ id, kind, title, body, action: { label, event, detail } })`; a plugin that
// finds no store simply does nothing. Kept in the browser (localStorage, 30 entries): these are « this finished » notes of this
// machine's session, not a log. An entry with the same id REPLACES the earlier one (a run that is re-announced is one note).
// `action` names a window event: clicking the button fires it, so the plugin that published it does the work, and this store
// never holds a function. Pure but for `env.document` (the toast); the tests give it a fake.
const kbNotifyStart = (e) => {
  const env = e || {}
  const win = env.window !== undefined ? env.window : (typeof window !== 'undefined' ? window : {})
  const store = env.storage !== undefined ? env.storage : (() => { try { return win.localStorage } catch (err) { return null } })()
  const clock = env.now || (() => Date.now())
  const doc = env.document !== undefined ? env.document : (typeof document !== 'undefined' ? document : null)
  const KEY = 'kybernos.notifs.v1'
  const MAX = 30
  const KINDS = ['info', 'success', 'warn', 'error']
  // 2026-11-01, the person's decision (asked in the chat): the notes of a translation run are quiet. Nobody knew where they came from,
  // and the outcome of a run is already on the Settings › Language page. The switch that turns them back on is on that page (it writes
  // ANNOUNCE_KEY: '1' = announce); this store reads the same key, so one click there decides here, without a reload.
  // A quiet id is never stored nor toasted; one an older version stored is dropped for good at load.
  const MUTED = ['lang:']
  const ANNOUNCE_KEY = 'kybernos.notifs.announce'
  const quietOn = () => { try { return store.getItem(ANNOUNCE_KEY) !== '1' } catch (err) { return true } }
  const mutedFamily = (n) => MUTED.some((p) => n.id.indexOf(p) === 0)
  const muted = (n) => quietOn() && mutedFamily(n)
  const subs = new Set()
  const valid = (n) => n !== null && typeof n === 'object' && typeof n.id === 'string' && n.id !== '' && typeof n.title === 'string'
  let dropped = false
  const load = () => {
    try {
      const v = JSON.parse(store.getItem(KEY))
      if (!Array.isArray(v)) return []
      const kept = v.filter(valid)
      const shown = kept.filter((n) => !muted(n))
      if (shown.length !== kept.length) dropped = true
      return shown.slice(0, MAX)
    } catch (err) { return [] }
  }
  let list = load()
  const save = () => { try { store.setItem(KEY, JSON.stringify(list)) } catch (err) { /* storage unavailable: the note lives for this page only */ } }
  // The muted notes of an older version leave the disk here, so the bell does not keep showing them until someone presses ×.
  if (dropped) save()
  const emit = () => { for (const fn of Array.from(subs)) { try { fn(list.slice()) } catch (err) { /* one listener must not stop the others */ } } }
  // Another tab of this GUI shares the key. Without hearing it, a tab that did not dismiss keeps its own copy in memory and writes
  // it back at its next markRead/push: the note came back as if the × had done nothing (the complaint of 2026-11-01).
  if (typeof win.addEventListener === 'function') {
    win.addEventListener('storage', (ev) => {
      if (ev === null || ev === undefined || ev.key !== KEY) return
      if (ev.storageArea !== undefined && ev.storageArea !== null && ev.storageArea !== store) return
      list = load()
      emit()
    })
  }
  let toastEl = null
  let toastTimer = null
  const hideToast = () => {
    if (toastTimer !== null) { clearTimeout(toastTimer); toastTimer = null }
    if (toastEl !== null) { try { toastEl.remove() } catch (err) { /* gone */ } toastEl = null }
  }
  const run = (item) => {
    if (item === undefined || item === null || item.action === null || item.action === undefined) return false
    try { win.dispatchEvent(new win.CustomEvent(item.action.event, { detail: item.action.detail })) } catch (err) { return false }
    return true
  }
  const toast = (item) => {
    if (doc === null || typeof doc.createElement !== 'function' || doc.body === null || doc.body === undefined) return null
    hideToast()
    const el = doc.createElement('div')
    el.className = 'kbn-toast'
    el.setAttribute('role', item.kind === 'error' ? 'alert' : 'status')
    el.setAttribute('data-kind', item.kind)
    el.setAttribute('data-kb', 'notify-toast')
    const t = doc.createElement('b')
    t.textContent = item.title
    el.appendChild(t)
    if (item.body !== '') { const p = doc.createElement('span'); p.textContent = item.body; el.appendChild(p) }
    if (item.action !== null) {
      const b = doc.createElement('button')
      b.type = 'button'
      b.className = 'kbn-toast-act'
      b.textContent = item.action.label
      b.addEventListener('click', () => { api.markRead(item.id); run(item); hideToast() })
      el.appendChild(b)
    }
    const x = doc.createElement('button')
    x.type = 'button'
    x.className = 'kbn-toast-x'
    x.setAttribute('aria-label', 'Close')
    x.textContent = '×'
    // The × of the toast is the × of the note: it takes the note out of the bell too. It used to hide the toast only, so the note
    // stayed in the bell and came back on the next opening — « the cross does nothing » (2026-11-01).
    x.addEventListener('click', () => { api.dismiss(item.id); hideToast() })
    el.appendChild(x)
    doc.body.appendChild(el)
    toastEl = el
    toastTimer = setTimeout(hideToast, 12000)
    return el
  }
  const api = {
    /** Publish a note. `toast: false` keeps it to the bell. Returns the stored note, or null when it was not one (or when its source is muted). */
    push(n) {
      if (!valid(n)) return null
      if (muted(n)) return null
      const a = n.action
      const item = {
        id: n.id.slice(0, 120), at: clock(), kind: KINDS.indexOf(n.kind) >= 0 ? n.kind : 'info', title: n.title.slice(0, 120),
        body: typeof n.body === 'string' ? n.body.slice(0, 300) : '',
        action: a !== null && typeof a === 'object' && typeof a.label === 'string' && /^[a-z][a-z0-9:.-]{2,60}$/.test(String(a.event)) ? { label: a.label.slice(0, 40), event: a.event, detail: a.detail === undefined ? null : a.detail } : null,
        read: false,
      }
      list = [item].concat(list.filter((x) => x.id !== item.id)).slice(0, MAX)
      save(); emit()
      if (n.toast !== false) { try { toast(item) } catch (err) { /* no DOM: the bell has it */ } }
      return item
    },
    list: () => list.slice(),
    unread: () => list.filter((x) => x.read !== true).length,
    markRead(id) { let any = false; list = list.map((x) => { if ((id === undefined || x.id === id) && x.read !== true) { any = true; return Object.assign({}, x, { read: true }) } return x }); if (any) { save(); emit() } },
    dismiss(id) { const n = list.length; list = list.filter((x) => x.id !== id); if (list.length !== n) { save(); emit() } },
    /** The switch of Settings › Language just went quiet: what the muted sources left behind leaves the bell with it. */
    purgeQuiet() { const n = list.length; list = list.filter((x) => !mutedFamily(x)); if (list.length !== n) { save(); emit() } },
    clear() { if (list.length > 0) { list = []; save(); emit() } },
    run,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn) } },
  }
  try { win.__KB_NOTIFY__ = api } catch (err) { /* no window */ }
  return api
}
// </kb-notify>

// <kb-lang-runtime>
// ── Language runtime: always on, in the core ─────────────────────────────────
// The Language plugin (@local/kybernos-language) is OPTIONAL: it translates and
// manages languages, and a user may switch it off. What a translated language
// needs to KEEP WORKING must not vanish with it, so it lives here: registering
// each translated language in DSH's own locale service (DSH's screens — and its
// General › Language selector — then list and use it), and keeping Kybernos in
// step with that selector. Kybernos' own dictionary is already read by kbt/kbf
// above, straight from localStorage, with or without the plugin.
//
// Contract with the plugin — everything in localStorage, written by it, read here:
//   kybernos.i18n.langs     ["es", …]            languages the user added
//   kybernos.i18n.labels    { "es": "Español" }  their native names
//   kybernos.i18n.<id>      { key: text }        Kybernos dictionary (kbt/kbf)
//   kybernos.i18n.dsh.<id>  { "ns::key": text }  DSH's own dictionaries
//   kybernos.theme.lang     the active Kybernos language (also the first-paint cache)
// The browser is only a COPY: the translations are also kept on the user's disk
// (~/.dsh/kybernos/i18n/<lang>.json, host route /kybernos/i18n-store). See "Disk copy".
// DSH's locale is the single source of truth for the active language (it is the
// one DSH persists on the host); `kybernos.theme.lang` mirrors it. The runtime is
// published as window.__KB_LANG_RUNTIME__ so the plugin can register a pack it has
// just built, and tell whether the runtime is there at all.
const KB_LANG_GRACE_MS = 5000
const KB_LANG_SETTLE_MAX_MS = 30000
const kbLangRuntimeStart = (ctx, loc, env) => {
  const e = env || {}
  const store = e.storage || localStorage
  const win = e.window || (typeof window !== 'undefined' ? window : {})
  const reload = e.reload || (() => { try { location.reload() } catch (err) { /* no page */ } })
  const later = e.setTimeout || ((fn, ms) => setTimeout(fn, ms))
  const now = e.now || (() => Date.now())
  // The phone's shell (class `kb-kaby` on <html>): there, the person reads ONE language end to end (see `phoneFrench` below).
  const kaby = e.kaby || (() => { try { return document.documentElement.classList.contains('kb-kaby') } catch (err) { return false } })
  const ours = new Set() // languages WE registered in DSH (DSH-native ones are told apart)
  const mounted = new Map() // id -> disposer of the registration that is live now
  const ID = /^[a-z]{2,3}(-[A-Za-z0-9]+)?$/
  const readJson = (key, dflt) => {
    try {
      const raw = store.getItem(key)
      if (raw === null) return dflt
      const parsed = JSON.parse(raw)
      return parsed !== null && typeof parsed === 'object' ? parsed : dflt
    } catch (err) { return dflt }
  }
  const labelOf = (id) => {
    const saved = readJson('kybernos.i18n.labels', {})[id]
    if (typeof saved === 'string' && saved !== '') return saved
    try {
      const n = new Intl.DisplayNames([id], { type: 'language' }).of(id)
      if (typeof n === 'string' && n !== '' && n.toLowerCase() !== id) return n.charAt(0).toLocaleUpperCase() + n.slice(1)
    } catch (err) { /* no locale data */ }
    return id
  }
  // Translated languages: the ones the user added, plus any cached dictionary
  // (older versions kept no registry). "kybernos"/"en" are built in, not packs.
  const packIds = () => {
    const ids = []
    const add = (id) => { if (typeof id === 'string' && ID.test(id) && id !== 'en' && id !== 'kybernos' && ids.indexOf(id) < 0) ids.push(id) }
    const reg = readJson('kybernos.i18n.langs', [])
    if (Array.isArray(reg)) reg.forEach(add)
    try {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i)
        if (k !== null && k.indexOf('kybernos.i18n.') === 0) add(k.slice('kybernos.i18n.'.length))
      }
    } catch (err) { /* storage unavailable */ }
    return ids
  }
  const dshNative = (id) => {
    try { return !ours.has(id) && loc.getLocale().locales.some((l) => String(l.id).toLowerCase() === id) } catch (err) { return false }
  }
  // ONE language registered in DSH: one addLanguage, one register per namespace.
  // Returns the disposer, or null when there is nothing to do: no DSH dictionary
  // for it, DSH already ships it (zh — registering would throw), or already done.
  const registerPack = (id) => {
    if (loc === null || loc === undefined || typeof loc.addLanguage !== 'function' || typeof loc.register !== 'function') return null
    const dict = readJson('kybernos.i18n.dsh.' + id, {})
    if (Object.keys(dict).length === 0 || ours.has(id) || dshNative(id)) return null
    let dLang = null
    const dDicts = []
    try { dLang = loc.addLanguage({ id, label: labelOf(id), fallback: 'en' }) } catch (err) { return null }
    ours.add(id)
    const byNs = {}
    for (const wire of Object.keys(dict)) {
      const at = wire.indexOf('::')
      if (at <= 0) continue
      const ns = wire.slice(0, at)
      if (byNs[ns] === undefined) byNs[ns] = {}
      byNs[ns][wire.slice(at + 2)] = dict[wire]
    }
    for (const ns of Object.keys(byNs)) { try { dDicts.push(loc.register(ns, id, byNs[ns])) } catch (err) { /* namespace already has this language */ } }
    const dispose = () => {
      for (const d of dDicts) { try { d() } catch (err) { /* already disposed */ } }
      if (dLang !== null) { try { dLang() } catch (err) { /* already disposed */ } }
      ours.delete(id)
      mounted.delete(id)
    }
    mounted.set(id, dispose)
    return dispose
  }
  const unregisterPack = (id) => { const d = mounted.get(id); if (d !== undefined) d() }
  const stored = () => { try { const v = store.getItem('kybernos.theme.lang'); return v !== null && v !== '' ? v : null } catch (err) { return null } }
  // What Kybernos should become to match DSH's active language, or null to leave it.
  //  - one of our languages, or any other non-English DSH language (zh, the
  //    « kybernos » entry): follow it;
  //  - English: follow it away from one of OUR languages, and from one DSH ships
  //    itself (Spanish, German… from 0.2.2-rc.5: Kybernos only got there by
  //    following DSH, so leaving it is a choice) — « kybernos » (French) keeps
  //    DSH in English by design, so English there is no change.
  //  - DSH's OWN French (`fr`, shipped by the engine since 0.2.2-rc.5) is the French of Kybernos
  //    (`kybernos`): never copied as the id `fr`, which Kybernos has no table for (it would read English);
  //    from another Kybernos language it follows to French, from French or nothing it changes nothing;
  //  - phone only, once DSH has been put on `fr` (`phoneFrench`): English while Kybernos is French is a
  //    CHOICE (the person picked English), not the by-design pairing, so Kybernos follows it.
  const isFrench = (v) => v === 'kybernos' || (typeof v === 'string' && v.split(/[-_]/)[0] === 'fr')
  let phoneChecked = false
  let phoneOnFr = false
  const wanted = (active, cur) => {
    if (active === cur) return null
    if (active === 'fr') {
      if (cur !== null) return isFrench(cur) ? null : 'kybernos'
      // No choice yet, labels came up in DSH's provisional boot English: follow its French once (recette 12-10 fr-partial).
      try {
        const resolve = typeof window !== 'undefined' ? window.__KB_LANG_RESOLVE__ : null
        if (typeof resolve === 'function' && !isFrench(String(resolve()))) return 'kybernos'
      } catch (err) { }
      return null
    }
    if (active !== 'en') return active
    if (cur === null) return null
    if (ours.has(cur) || (!isFrench(cur) && dshNative(cur))) return 'en'
    return phoneOnFr && isFrench(cur) && kaby() ? 'en' : null
  }
  const follow = (target) => {
    // A choice the browser cannot keep would be followed again after the reload: no loop.
    try { store.setItem('kybernos.theme.lang', target) } catch (err) { return }
    later(reload, 300)
  }
  // Has DSH finished reading its stored language from the host? Until then it sits on
  // a PROVISIONAL language (the browser's) that must never be taken for a choice —
  // and on a busy machine the read can take well over the boot grace period. DSH
  // keeps its host scope on the locale runtime, whose snapshot has a value once the
  // read is done. That field is not public API (like the dictionaries read by the
  // Language plugin), so "unknown" (null) is a legal answer.
  const settled = () => {
    try {
      const host = loc.host
      if (host !== undefined && host !== null && typeof host.getSnapshot === 'function') return host.getSnapshot().value !== undefined
    } catch (err) { /* unknown */ }
    return null
  }
  const bootAt = now()
  let waiting = false
  const reconcile = () => {
    try {
      const ready = settled()
      if (ready === false) {
        // Not yet: look again in a second — for a while, then leave things as they are.
        if (!waiting && now() - bootAt < KB_LANG_SETTLE_MAX_MS) { waiting = true; later(() => { waiting = false; reconcile() }, 1000) }
        return
      }
      const active = String(loc.getLocale().active)
      let target = wanted(active, stored())
      // Settled status unknown: an English DSH could be the browser's provisional
      // default as well as a stored choice — only act on a non-English language.
      if (ready === null && active === 'en') target = null
      if (target !== null) follow(target)
    } catch (err) { /* locale service in flux */ }
  }
  // The phone shows ONE language. Kybernos' French rides on DSH's English (DSH had no French), so a French
  // phone read « Rappels » and « Récents » over « Workspaces », « New chat » and « Plugins ». DSH ships its own
  // French now: in Kaby mode, once DSH has read its stored language, a Kybernos that is French (chosen, or the
  // default of a DSH on « kybernos ») moves DSH to `fr` — through the locale service, which keeps the choice on
  // the host, so the next start is already French. Run ONCE per page load: after that, an English in DSH is the
  // person's choice and `wanted` follows it. An engine with no `fr` (older than rc.5) stays as it was.
  const phoneFrench = () => {
    if (phoneChecked) return
    try {
      const ready = settled()
      if (ready === false) {
        if (now() - bootAt < KB_LANG_SETTLE_MAX_MS) later(phoneFrench, 1000)
        return
      }
      if (ready === null && now() - bootAt < KB_LANG_GRACE_MS) { later(phoneFrench, KB_LANG_GRACE_MS); return }
      phoneChecked = true
      if (!kaby() || !dshNative('fr') || typeof loc.setLocale !== 'function') return
      const active = String(loc.getLocale().active)
      if (active === 'fr') { phoneOnFr = true; return }
      const cur = stored()
      if (cur !== null ? isFrench(cur) : active === 'kybernos') { loc.setLocale('fr'); phoneOnFr = true }
    } catch (err) { phoneChecked = true /* locale service in flux: keep what is there */ }
  }
  if (loc !== null && loc !== undefined) {
    for (const id of packIds()) ctx.effect(() => registerPack(id) || (() => {}), 'kybernos: Kybernos language pack ' + id)
    // Nothing is followed during boot; after the grace period one reconcile (once DSH
    // has settled), and every later change is a user's choice.
    if (typeof loc.subscribe === 'function') {
      ctx.effect(() => loc.subscribe(() => { if (now() - bootAt >= KB_LANG_GRACE_MS) reconcile() }), 'kybernos: follow the Kybernos language selector')
    }
    later(reconcile, KB_LANG_GRACE_MS)
    later(phoneFrench, 800)
  }

  // ── Disk copy ──────────────────────────────────────────────────────────────
  // Translating costs minutes of model time, so the result must not depend on one
  // browser's localStorage (cleared with the site data, absent from any other
  // browser). The host keeps each language as a file; this browser keeps a copy
  // because first paint reads it synchronously. At boot the two are reconciled:
  // a language only the disk has is pulled (and registered in DSH, which then picks
  // it up if it is the language DSH remembers), a language only this browser has is
  // pushed (the migration of translations made before the disk copy existed), two
  // different copies are merged. Afterwards every write the plugin makes is pushed as
  // a delta, a removal at once (retried at the next boot when it could not reach the
  // host). The browser's copy is never deleted because the disk lacks it: only a
  // removal made on purpose after its last change (the host's tombstone) does that.
  // Without the host route (DSH not restarted since the update) all of this is a no-op
  // and the status says so.
  const HOST_PATH = '/kybernos/i18n-store'
  const OWED_KEY = 'kybernos.i18n.removing'
  const PUSH_DELAY_MS = 1500
  const RETRY_MS = 15000
  const REPROBE_MS = 30000
  const SECTIONS = ['kb', 'dsh', 'live']
  const keyOf = (sec, id) => 'kybernos.i18n.' + (sec === 'kb' ? '' : sec + '.') + id
  const hostFetch = e.fetch || ((url, init) => (typeof fetch === 'function' ? fetch(url, init) : Promise.reject(new Error('no fetch'))))
  const onPulled = e.onPulled || (() => {})
  const hostEnabled = () => win.__KB_I18N_HOST_STORE__ !== false
  const status = { state: 'unknown', dir: '', error: '' } // state: unknown | on | off
  const pendingPush = new Set()
  const watchers = new Set()
  const shadow = new Map() // id -> what the host is known to hold
  const snapshot = () => ({ state: status.state, dir: status.dir, error: status.error, pending: pendingPush.size })
  const setStatus = (patch) => {
    Object.assign(status, patch)
    for (const fn of Array.from(watchers)) { try { fn(snapshot()) } catch (err) { /* one watcher must not stop the others */ } }
  }
  // JSON answer of the host route, or null: route absent (404/HTML), host down, refused.
  const call = async (body, query) => {
    try {
      const init = body === undefined
        ? { credentials: 'same-origin' }
        : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      const res = await hostFetch(HOST_PATH + (query || ''), init)
      const json = await res.json()
      return json !== null && typeof json === 'object' ? json : null
    } catch (err) { return null }
  }
  const nonEmpty = (o) => o !== null && typeof o === 'object' && Object.keys(o).length > 0
  const same = (a, b) => { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]) }
  const stamp = (m) => { const n = Number(m && m.at); return Number.isFinite(n) ? n : 0 }
  const readLocal = (id) => {
    const l = readJson('kybernos.i18n.labels', {})[id]
    return { kb: readJson(keyOf('kb', id), {}), dsh: readJson(keyOf('dsh', id), {}), live: readJson(keyOf('live', id), {}), meta: readJson(keyOf('meta', id), {}), label: typeof l === 'string' ? l : '' }
  }
  const hasContent = (p) => SECTIONS.some((sec) => nonEmpty(p[sec]))
  // false when the browser refused (quota): nothing is then treated as pulled.
  const writeLocal = (id, p) => {
    try {
      for (const sec of SECTIONS) if (nonEmpty(p[sec]) || store.getItem(keyOf(sec, id)) !== null) store.setItem(keyOf(sec, id), JSON.stringify(p[sec]))
      if (nonEmpty(p.meta)) store.setItem(keyOf('meta', id), JSON.stringify(p.meta))
      const reg = readJson('kybernos.i18n.langs', [])
      const list = Array.isArray(reg) ? reg : []
      if (list.indexOf(id) < 0) { list.push(id); store.setItem('kybernos.i18n.langs', JSON.stringify(list)) }
      if (p.label) {
        const labels = readJson('kybernos.i18n.labels', {})
        if (labels[id] !== p.label) { labels[id] = p.label; store.setItem('kybernos.i18n.labels', JSON.stringify(labels)) }
      }
      return true
    } catch (err) { return false }
  }
  const dropLocal = (id) => {
    try {
      for (const sec of ['kb', 'dsh', 'live', 'meta']) store.removeItem(keyOf(sec, id))
      const reg = readJson('kybernos.i18n.langs', [])
      store.setItem('kybernos.i18n.langs', JSON.stringify((Array.isArray(reg) ? reg : []).filter((x) => x !== id)))
      const labels = readJson('kybernos.i18n.labels', {})
      delete labels[id]
      store.setItem('kybernos.i18n.labels', JSON.stringify(labels))
    } catch (err) { /* storage unavailable */ }
  }
  const owed = () => { const q = readJson(OWED_KEY, []); return Array.isArray(q) ? q : [] }
  const setOwed = (id, on) => {
    const list = owed().filter((x) => x !== id)
    if (on) list.push(id)
    try { store.setItem(OWED_KEY, JSON.stringify(list)) } catch (err) { /* quota */ }
  }

  // Merge what the host holds for `id` into this browser's copy. Shared by the boot sync and by `disk.pull` (a host-side translation
  // job writes the disk while the page is open: the page asks for what landed). Same rule as ever: the same text on both sides, the
  // more recent translation run wins, the disk wins a tie, and the browser keeps what the host lacks. null when the browser refused
  // the write (quota): nothing is then treated as pulled.
  const mergeHostPack = (id, local, pack) => {
    // Same text on both sides: the more recent translation run wins. The disk wins on a tie.
    const localWins = stamp(local.meta) > stamp(pack.meta)
    const merged = { meta: localWins ? local.meta : (nonEmpty(pack.meta) ? pack.meta : local.meta), label: local.label || pack.label || '' }
    for (const sec of SECTIONS) {
      const hostSec = pack[sec] || {}
      merged[sec] = {}
      for (const k of Object.keys(hostSec)) merged[sec][k] = hostSec[k]
      for (const k of Object.keys(local[sec])) if (localWins || merged[sec][k] === undefined) merged[sec][k] = local[sec][k]
    }
    const isNew = !hasContent(local)
    const changed = SECTIONS.some((sec) => !same(merged[sec], local[sec])) || JSON.stringify(merged.meta) !== JSON.stringify(local.meta) || merged.label !== local.label
    if (changed && !writeLocal(id, merged)) return null
    shadow.set(id, { kb: pack.kb || {}, dsh: pack.dsh || {}, live: pack.live || {}, meta: pack.meta || {}, label: pack.label || '' })
    if (SECTIONS.some((sec) => !same(merged[sec], pack[sec] || {})) || (localWins && JSON.stringify(merged.meta) !== JSON.stringify(pack.meta || {}))) pendingPush.add(id)
    return { changed, isNew }
  }

  const bootSync = async () => {
    if (!hostEnabled()) { setStatus({ state: 'off', error: 'disabled' }); return }
    // Removals that did not reach the host last time go first — unless the language
    // was made again since: that is then newer than the removal.
    for (const id of owed()) {
      if (hasContent(readLocal(id))) { setOwed(id, false); continue }
      const r = await call({ id, remove: true })
      if (r !== null && r.ok === true) setOwed(id, false)
    }
    const listing = await call()
    if (listing === null || listing.ok !== true || !Array.isArray(listing.packs)) { setStatus({ state: 'off', error: 'unreachable' }); return }
    setStatus({ state: 'on', dir: String(listing.dir || ''), error: '' })
    const tomb = listing.removed !== null && typeof listing.removed === 'object' ? listing.removed : {}
    const onHost = new Set()
    const fresh = []
    for (const hp of listing.packs) {
      const id = hp === null || typeof hp !== 'object' ? '' : String(hp.id)
      if (!ID.test(id) || id === 'en' || id === 'kybernos') continue
      onHost.add(id)
      const local = readLocal(id)
      const hc = hp.counts || {}
      if (hasContent(local) && SECTIONS.every((sec) => Object.keys(local[sec]).length === hc[sec]) && stamp(local.meta) === stamp(hp.meta)) { shadow.set(id, local); continue }
      const got = await call(undefined, '?id=' + encodeURIComponent(id))
      if (got === null || got.ok !== true || got.pack === null || typeof got.pack !== 'object') continue
      const merged = mergeHostPack(id, readLocal(id), got.pack)
      if (merged === null) continue
      if (merged.changed) fresh.push({ id, isNew: merged.isNew })
    }
    for (const id of packIds()) {
      if (onHost.has(id)) continue
      const local = readLocal(id)
      if (!hasContent(local)) continue
      // Removed on purpose, somewhere else, after this copy's last change: let it go.
      if (tomb[id] !== undefined && stamp(local.meta) < Number(tomb[id])) { unregisterPack(id); dropLocal(id); continue }
      pendingPush.add(id)
    }
    // A language this browser already had was registered in DSH at boot, from its older text:
    // what the merge added reaches DSH's dictionaries at the next load (Kybernos' own, at once).
    if (loc !== null && loc !== undefined) {
      for (const f of fresh) if (f.isNew) ctx.effect(() => registerPack(f.id) || (() => {}), 'kybernos: Kybernos language pack ' + f.id)
    }
    for (const f of fresh) { try { onPulled(f.id) } catch (err) { /* a listener must not break the boot */ } }
    if (pendingPush.size > 0) schedule(0)
  }

  // What changed locally since the host last had it: new or changed texts, and — when a
  // text was taken away — the whole section, which the host then replaces.
  const pushOne = async (id) => {
    const local = readLocal(id)
    if (!hasContent(local) && !nonEmpty(local.meta)) return true // gone from this browser: remove() owns that
    const base = shadow.get(id) || null
    const body = { id }
    let any = false
    const replace = base !== null && SECTIONS.some((sec) => Object.keys(base[sec] || {}).some((k) => local[sec][k] === undefined))
    for (const sec of SECTIONS) {
      if (replace) { body[sec] = local[sec]; any = true; continue }
      const had = base !== null ? (base[sec] || {}) : {}
      const delta = {}
      for (const k of Object.keys(local[sec])) if (had[k] !== local[sec][k]) delta[k] = local[sec][k]
      if (nonEmpty(delta)) { body[sec] = delta; any = true }
    }
    if (replace) body.replace = true
    if (base === null || JSON.stringify(base.meta || {}) !== JSON.stringify(local.meta)) { if (nonEmpty(local.meta)) { body.meta = local.meta; any = true } }
    if (local.label !== '' && (base === null || base.label !== local.label)) { body.label = local.label; any = true }
    if (!any) return true
    const r = await call(body)
    if (r === null) { setStatus({ state: 'off', error: 'unreachable' }); return false }
    if (r.ok !== true) { setStatus({ error: String(r.error || 'refused') }); return false }
    shadow.set(id, local)
    setStatus({ error: '' })
    return true
  }

  let pushing = Promise.resolve()
  let timer = false
  let lastProbe = 0
  const drain = async () => {
    await booted
    if (!hostEnabled()) return
    if (status.state === 'off') {
      // The route may exist now (DSH restarted since): look again, at most every 30 s.
      if (now() - lastProbe < REPROBE_MS) return
      lastProbe = now()
      await bootSync() // as at boot: pull what the disk has, merge, queue what it lacks
      if (status.state !== 'on') return
    }
    for (const id of Array.from(pendingPush)) {
      if (await pushOne(id)) pendingPush.delete(id)
      else break
    }
    setStatus({})
    if (pendingPush.size > 0 && status.state === 'on') schedule(RETRY_MS)
  }
  const schedule = (ms) => {
    if (timer) return
    timer = true
    later(() => { timer = false; pushing = pushing.then(drain, drain) }, ms === undefined ? PUSH_DELAY_MS : ms)
  }
  // The plugin wrote (a batch of translations, a label…): push it soon, as a delta.
  const touch = (id) => {
    if (!hostEnabled() || typeof id !== 'string' || !ID.test(id)) return
    if (owed().indexOf(id) >= 0) setOwed(id, false) // made again: the earlier removal no longer applies
    pendingPush.add(id)
    schedule()
  }
  // The plugin removed the language from this browser: remove it from the disk too.
  const removeFromDisk = async (id) => {
    if (typeof id !== 'string' || !ID.test(id)) return false
    pendingPush.delete(id)
    shadow.delete(id)
    if (!hostEnabled()) return false
    setOwed(id, true)
    await booted
    if (status.state !== 'on') return false // stays owed: sent at the next boot
    const r = await call({ id, remove: true })
    if (r !== null && r.ok === true) { setOwed(id, false); return true }
    return false
  }
  const booted = Promise.resolve().then(bootSync).catch(() => { setStatus({ state: 'off', error: 'unreachable' }) })
  const disk = {
    status: snapshot,
    watch: (fn) => { watchers.add(fn); return () => { watchers.delete(fn) } },
    touch,
    remove: removeFromDisk,
    // Ask the host for what it holds for one language and merge it in (see mergeHostPack). true when the host answered and the
    // browser kept it; false when the host is off, the language is not there, or the browser refused.
    pull: async (id) => {
      if (typeof id !== 'string' || !ID.test(id)) return false
      await booted
      if (!hostEnabled() || status.state !== 'on') return false
      const got = await call(undefined, '?id=' + encodeURIComponent(id))
      if (got === null || got.ok !== true || got.pack === null || typeof got.pack !== 'object') return false
      const r = mergeHostPack(id, readLocal(id), got.pack)
      if (r === null) return false
      if (r.changed) { try { onPulled(id) } catch (err) { /* a listener must not break the pull */ } }
      return true
    },
    // Resolves once the boot reconciliation and the pushes scheduled so far are done.
    idle: async () => { await booted; await pushing },
  }

  const runtime = { version: 1, registerPack, packIds, ours, wanted, reconcile, disk }
  try { win.__KB_LANG_RUNTIME__ = runtime } catch (err) { /* no window */ }
  return runtime
}
// </kb-lang-runtime>
let kbI18nCache = { lang: null, dict: null }
const kbI18nDict = (lang) => {
  if (lang === null || lang === undefined) return null
  if (lang === 'kybernos' || lang === KB_LANG_FALLBACK) return null
  if (kbI18nCache.lang === lang) return kbI18nCache.dict
  let dict = null
  try {
    const raw = localStorage.getItem('kybernos.i18n.' + lang)
    if (raw !== null) {
      const parsed = JSON.parse(raw)
      if (parsed !== null && typeof parsed === 'object') dict = parsed
    }
  } catch (e) { /* dict absent ou corrompu */ }
  kbI18nCache = { lang, dict }
  return dict
}

// ── Shared favourites (Projects, Kybers, Automations, Creations) ──────────────
// One localStorage key for the four panels: each scope holds its ids marked true
// (Creations: the file path). Defensive read (missing key, corrupt JSON or no
// storage = a fresh empty object), silent write (private mode), and a
// read-modify-write toggle that returns the updated map for the React state.
const KB_FAV_KEY = 'kybernos.favorites.v1'
const KB_FAV_SCOPES = ['workspaces', 'kybers', 'automations', 'creations']
const kbFavRead = () => {
  const out = { workspaces: {}, kybers: {}, automations: {}, creations: {} }
  try {
    const raw = window.localStorage.getItem(KB_FAV_KEY)
    if (raw === null || raw === '') return out
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) === true) return out
    for (const sc of KB_FAV_SCOPES) {
      if (parsed[sc] === null || typeof parsed[sc] !== 'object' || Array.isArray(parsed[sc]) === true) continue
      for (const id of Object.keys(parsed[sc])) if (parsed[sc][id] === true) out[sc][id] = true
    }
  } catch (e) { /* window/localStorage indisponible ou JSON corrompu : objet vide */ }
  return out
}
const kbFavWrite = (map) => {
  try { window.localStorage.setItem(KB_FAV_KEY, JSON.stringify(map)) } catch (e) { /* stockage indisponible */ }
}
const kbFavToggle = (scope, id) => {
  const map = kbFavRead()
  const sc = (map[scope] !== null && map[scope] !== undefined && typeof map[scope] === 'object') ? map[scope] : {}
  if (sc[id] === true) delete sc[id]
  else sc[id] = true
  map[scope] = sc
  kbFavWrite(map)
  return map
}
const kbFavOn = (map, scope, id) => (map !== null && map !== undefined && map[scope] !== null && map[scope] !== undefined && map[scope][id] === true)

// Filet RTL au chargement du module (le plugin thème refait la même pose à son
// activation — l'ordre des deux bundles ne doit pas compter).
try {
  const kbLangBoot = kbLangActive()
  if (kbLangBoot !== null) {
    const base = String(kbLangBoot).split(/[-_]/)[0]
    document.documentElement.setAttribute('dir', KB_RTL_BASES.indexOf(base) >= 0 ? 'rtl' : 'ltr')
    document.documentElement.setAttribute('lang', kbLangBoot === 'kybernos' ? 'fr' : kbLangBoot)
  }
} catch (e) { /* document indisponible */ }

// Langue effective de l'interface Kybernos : UNE règle pour kbt et pour les autres
// plugins de Réglages (thème, langue, commandes, maintenance) via
// `window.__KB_LANG_RESOLVE__`. « kybernos » (défaut) + aucune clé
// kybernos.theme.lang + shell en anglais => 'en'.
const kbLangResolve = () => {
  let lang = kbLangActive()
  if (lang === null) {
    try { lang = String(kbLocaleRead()) } catch (e) { lang = KB_LANG_FALLBACK }
    // Language policy (decision D1): with no explicit Kybernos choice we follow the shell when its language is really served by our tables —
    // English, the right-to-left bases (ar/he/fa/ur, which have a translated pack or fall back to English) and French (the shell's
    // « kybernos », or an fr tag). Any other shell language (zh…) gets ENGLISH, never French.
    const kbBase = String(lang).split(/[-_]/)[0]
    if (kbBase === 'fr') lang = 'kybernos'
    else if (kbBase !== 'en' && kbBase !== 'kybernos' && KB_RTL_BASES.indexOf(kbBase) < 0) lang = KB_LANG_FALLBACK
  }
  return lang
}
try { if (typeof window !== 'undefined') window.__KB_LANG_RESOLVE__ = kbLangResolve } catch (e) { /* hors navigateur */ }

// <kb-html-lang>
// `<html lang>` must be a language tag (A2-20). DSH's shell writes its own locale id there, after boot: « kybernos » (the French of Kybernos, not a tag),
// or « en » over a French interface chosen on the Language page. While the interface is French or a translated language the right tag is put back
// (screen readers, spell-check, hyphenation and the browser's translate offer read it); English is left to the shell.
const kbHtmlLangWanted = () => {
  let l = 'en'
  try { l = String(kbLangResolve()) } catch (e) { return null }
  const base = l.split(/[-_]/)[0]
  if (base === 'kybernos' || base === 'fr') return 'fr'
  return base === 'en' ? null : base
}
const kbHtmlLangFix = (doc) => {
  const cur = doc.getAttribute('lang')
  const want = kbHtmlLangWanted()
  if (cur === 'kybernos') doc.setAttribute('lang', want === null ? 'en' : want)
  else if (want !== null && cur !== want) doc.setAttribute('lang', want)
}
try {
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => { try { kbHtmlLangFix(document.documentElement) } catch (e) { /* no document */ } }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    kbHtmlLangFix(document.documentElement)
  }
} catch (e) { /* no document: tests */ }
// </kb-html-lang>

// <kb-session-row-tip>
// A session's name is cut by CSS (the engine scrolls it on hover but sets no native tooltip): copy the full name into
// the row's `title`, plugin side, so the name is readable without patching the engine.
try {
  if (typeof document !== 'undefined' && typeof MutationObserver === 'function') {
    let kbRowTipTimer = null
    const kbRowTips = () => {
      try {
        for (const row of document.querySelectorAll('[data-row-key^="session:"]')) {
          if (row.getAttribute('title')) continue
          const span = row.querySelector('[class*="title"]')
          const txt = span !== null && span.textContent !== null ? String(span.textContent).trim() : ''
          if (txt !== '') row.setAttribute('title', txt)
        }
      } catch (e) { /* the list moved on */ }
    }
    kbRowTips()
    new MutationObserver(() => {
      if (kbRowTipTimer !== null) return
      kbRowTipTimer = setTimeout(() => { kbRowTipTimer = null; kbRowTips() }, 250)
    }).observe(document.body, { childList: true, subtree: true })
  }
} catch (e) { /* no document: tests */ }
// </kb-session-row-tip>

// <kb-rtl-bidi>
// A text the page has no translation for (a skill's description from its repository, an English label of a plugin page) stays English inside a mirrored
// right-to-left page (A2-26): in the RTL paragraph its final full stop jumped to the start of the line (« .and forms included »). `unicode-bidi:
// plaintext` gives each text block the direction of its first strong letter — what `dir="auto"` does — without touching the page's own direction
// (the layout, the alignment and the mirrored controls stay as they are). Only text blocks of Kybernos' own surfaces; code, inputs and DSH's chat are left alone.
// A text block is an element with no element inside it (« :not(:has(*)) »): its text is the whole of its content. A bare <b> / <span> with no class is one too
// (the title and the sentence of an empty state, a section's subtitle): they sit beside a <br> or a button, never in a class the list could name.
const KB_RTL_BIDI_CSS = [
  'html[dir="rtl"] :is([data-slot="settings.section"], [class*="-root"], [class$="-page"], [data-kb$="-page"], [data-kb="changes-card"], [data-kb="kybernos-usage-card"], .kbsm-card)',
  ' :is(p, li, dd, dt, h1, h2, h3, h4, h5, h6, figcaption, blockquote, div, b, strong, em, span:not([class]), span[class*="desc"], span[class*="-sub"], span[class*="help"], span[class*="note"], span[class*="hint"], span[class*="blurb"])',
  ':not(:has(*)):not(pre, code, input, textarea, select, button, svg, svg *)',
  '{unicode-bidi:plaintext}',
].join('')
try {
  if (typeof document !== 'undefined' && document.head !== null && document.getElementById('kb-rtl-bidi') === null) {
    const style = document.createElement('style')
    style.id = 'kb-rtl-bidi'
    style.textContent = KB_RTL_BIDI_CSS
    document.head.appendChild(style)
  }
} catch (e) { /* no document: tests */ }
// </kb-rtl-bidi>
const kbt = (key) => {
  const lang = kbLangResolve()
  const entry = KB_T[key]
  if (entry === null || entry === undefined) {
    // Clé hors KB_T : un dict traduit généré depuis un source plus riche peut
    // quand même la porter — on la rend, sinon inchangée.
    const d = kbI18nDict(lang)
    if (d !== null && d[key] !== undefined) return String(d[key])
    return key
  }
  if (entry[lang] !== undefined) return entry[lang]
  const d = kbI18nDict(lang)
  if (d !== null && d[key] !== undefined) return String(d[key])
  // English, then French (when the English file could not be read: better words than a bare key), then the key itself.
  if (entry.en !== undefined) return entry.en
  return entry.kybernos !== undefined ? entry.kybernos : key
}

