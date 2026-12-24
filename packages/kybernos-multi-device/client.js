// ═══════════════════════════════════════════════════════
// kybernos-multi-device — browser half.
//
// A workspace may have a folder of the computer, or not. DSH's workspace IS a directory, so "no folder" means a private folder the
// host creates for the person under <Documents>/Kybernos. Three things live here:
//
//   1. ONE dialog, like a Claude project (name, what to work on, context folders), with two entrances:
//        · the "Create" button of the Projects page (the core bundle calls `choose()` through the seam below);
//        · DSH's own "add a workspace" flow (the sidebar "+" and the empty-chat picker), by sitting in front of
//          its two `directoryFlow` slots at priority -1. If this bundle fails, the native picker takes over.
//      The workspace's own directory is always a private folder (Kaby's: memory, files it makes); the folders picked are its CONTEXT,
//      kept by the core (`/kybernos/workspace-context`) and given to Kaby with each prompt. Name, description and context are applied
//      once DSH has registered the workspace, whichever entrance created it.
//   2. The seam `globalThis[Symbol.for('kybernos.multiDevice')]` the core bundle reads: `choose()` and
//      `detailsExtras()` (the Context section of the Details tab, and the body of the "Appareils" tab).
//   3. « Settings » in the « … » menu of a workspace in the sidebar: opens its page on the Details tab.
//   4. A preview, greyed on purpose, of what the next versions will let a person choose: where commands run, and
//      which devices see a project. Nothing in the preview changes anything.
//
// Everything is wrapped in try/catch: this bundle is optional, never the reason a page fails to load.
// ═══════════════════════════════════════════════════════

window.__ModuleLoader__.load({
  id: '@local/kybernos-multi-device',
  factory: (require) => {
    const NAME = 'kybernos-multi-device'
    try {
      const React = require('react')
      const ReactDOM = (() => { try { return require('react-dom') } catch (e) { return null } })()
      const h = React.createElement
      const SEAM = Symbol.for('kybernos.multiDevice')
      const ROUTE = '/kybernos-multi-device'

      // French only when the resolved language IS French (the 'kybernos' default or a fr base); everything else, and a language
      // not known yet, gets English.
      const lang = () => {
        try {
          const l = window.__KB_LANG_RESOLVE__ && window.__KB_LANG_RESOLVE__()
          const s = String(l || '')
          return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
        } catch (e) { return 'en' }
      }

      // ── strings: [French, English], same placeholders on both sides ──────────────────────────────────────
      const S = {
        newTitle: ['Nouveau workspace', 'New workspace'],
        nameLabel: ['Nom', 'Name'],
        namePlaceholder: ['Par exemple : Performance de l’API', 'For example: API performance'],
        goalLabel: ['Sur quoi veux-tu travailler ?', 'What do you want to work on?'],
        goalPlaceholder: ['Par exemple : réduire le temps de réponse, côté serveur et côté app', 'For example: cut the response time, server and app side'],
        optional: ['(facultatif)', '(optional)'],
        ctxLabel: ['Contexte', 'Context'],
        ctxAdd: ['Ajouter un dossier', 'Add a folder'],
        ctxSuggested: ['Suggérés (tes autres workspaces)', 'Suggested (your other workspaces)'],
        ctxRemove: ['Retirer', 'Remove'],
        ctxDefault: ['Par défaut', 'Default'],
        ctxMakeDefault: ['Définir par défaut', 'Set as default'],
        ctxNone: ['Aucun dossier ? Pas grave : Kaby garde la mémoire et les fichiers qu’il crée dans un dossier à lui, {path}.', 'No folder? Fine: Kaby keeps its memory and the files it creates in a folder of its own, {path}.'],
        cancel: ['Annuler', 'Cancel'],
        create: ['Créer le workspace', 'Create workspace'],
        creating: ['Création…', 'Creating…'],
        errExists: ['Un dossier porte déjà ce nom dans {root}. Choisis un autre nom.', 'A folder with this name already exists in {root}. Pick another name.'],
        errForbidden: ['Ce nom contient un caractère interdit ( / \\ : * ? " < > | ).', 'This name contains a forbidden character ( / \\ : * ? " < > | ).'],
        errDots: ['Le nom ne peut pas commencer ni finir par un point.', 'The name cannot start or end with a dot.'],
        errReserved: ['Ce nom est réservé par le système.', 'This name is reserved by the system.'],
        errTooLong: ['Le nom est trop long (80 caractères au plus).', 'The name is too long (80 characters at most).'],
        errNotAllowed: ["Kybernos n'a pas le droit de créer ce dossier.", 'Kybernos is not allowed to create this folder.'],
        errGeneric: ["Le dossier n'a pas pu être créé.", 'The folder could not be created.'],
        errNoPicker: ['Le sélecteur de dossier est indisponible ici.', 'The folder picker is not available here.'],
        errSave: ["Le contexte n'a pas pu être enregistré.", 'The context could not be saved.'],
        // details: the Context section
        ctxHint: ['Les dossiers que Kaby peut utiliser dans ce workspace. Pour chaque demande, il choisit lesquels donner à ses sous-agents.', 'The folders Kaby may use in this workspace. For each request, it chooses which ones to give its sub-agents.'],
        ctxMissing: ['Dossier introuvable : il a été déplacé ou supprimé.', 'Folder not found: it was moved or deleted.'],
        ctxRelink: ['Relier…', 'Link…'],
        ctxOwn: ['Dossier de Kaby', 'Kaby’s folder'],
        ctxOwnHint: ['Mémoire, plans et fichiers créés. Tu peux y déposer tes fichiers.', 'Memory, plans and the files it creates. You can drop your own files there.'],
        ctxEmpty: ['Aucun dossier : Kaby travaille dans son propre dossier.', 'No folder: Kaby works in its own folder.'],
        settings: ['Settings', 'Settings'],
        // the Devices tab
        todayCap: ["Aujourd'hui : le téléphone", 'Today: the phone'],
        todayFlag: ['Existe déjà', 'Exists today'],
        todayTitle: ["Accès direct à l'ordinateur", 'Direct access to the computer'],
        todayBody: ["Le lien téléphone n'est pas une copie : il ouvre la page de ton ordinateur en direct, chiffrée de bout en bout.", 'The phone link is not a copy: it opens your computer’s own page live, end-to-end encrypted.'],
        todayNote: ["Il voit tous les workspaces de l'ordinateur, pas un seul. L'ordinateur doit être allumé : il n'y a pas de file d'attente. Certaines actions lui sont refusées : clés, réglages, plugins, terminal.", 'It sees every workspace of the computer, not just one. The computer must be on: there is no queue. Some actions are refused to it: keys, settings, plugins, terminal.'],
        soon: ['Bientôt · aperçu', 'Soon · preview'],
        execCap: ['Exécution', 'Execution'],
        execIntro: ['Où le travail de ce workspace se fait par défaut. Une discussion peut choisir un autre endroit depuis son composer.', 'Where the work of this workspace is done by default. A chat can pick another place from its composer.'],
        execMac: ['Cet ordinateur', 'This computer'],
        execMacSub: ['Les commandes tournent dans le dossier du workspace.', "Commands run in the workspace's folder."],
        execHosted: ['Kybernos hébergé', 'Kybernos hosted'],
        execHostedSub: ["L'agent tourne sur un ordinateur hébergé par Kybernos. Il ne voit pas le dossier du workspace.", 'The agent runs on a computer hosted by Kybernos. It cannot see the workspace folder.'],
        execEnv: ['Environnement', 'Environment'],
        execEdit: ['Voir les environnements', 'See the environments'],
        execCreate: ['Créer un environnement', 'Create an environment'],
        execErr: ["Le choix n'a pas été enregistré. Rien n'a changé.", 'The choice was not saved. Nothing changed.'],
        execRead: ["Les environnements n'ont pas pu être lus.", 'The environments could not be read.'],
        devCap: ['Appareils', 'Devices'],
        devSwitch: ['Synchroniser avec mes autres appareils', 'Sync with my other devices'],
        devSwitchSub: ["Tu choisiras, appareil par appareil, ce qu'il voit et ce qu'il peut envoyer.", 'You will choose, device by device, what it sees and what it may send.'],
        devNone: ['Aucun', 'None'],
        devView: ['Voir', 'View'],
        devSend: ['Voir et envoyer', 'View and send'],
        devThis: ['Cet ordinateur', 'This computer'],
        devThisSub: ['Source des fichiers', 'Holds the files'],
        devPhone: ['Téléphone', 'Phone'],
        devWeb: ['kybernos.app', 'kybernos.app'],
        devShows: ['Ce que « voir » montre', 'What “view” shows'],
        devTitles: ['Titres', 'Titles'],
        devMessages: ['Titres et messages', 'Titles and messages'],
        devGuard: ["Un appareil qui envoie ne pourra pas relever la permission : « Accès complet » se règle sur l'ordinateur. Ce qui a attendu pendant que l'ordinateur dormait ne s'exécutera pas sans confirmation au réveil.", 'A device that sends will not be able to raise the permission: “Full access” is set on the computer. Whatever waited while the computer slept will not run without confirmation on wake-up.'],
        devFiles: ['Les fichiers du dossier ne suivent jamais : ils restent sur l\'ordinateur qui les porte. Un nouvel appareil n\'a aucun accès tant que tu ne le choisis pas.', 'The folder’s files never travel: they stay on the computer that holds them. A new device has no access until you choose it.'],
      }
      const L = (k, vars) => {
        const pair = S[k]
        let t = Array.isArray(pair) ? pair[lang() === 'en' ? 1 : 0] : String(k)
        if (vars) for (const key of Object.keys(vars)) t = t.split('{' + key + '}').join(String(vars[key]))
        return t
      }

      // ── the name rule: the SAME as the host's validName (test-client.mjs compares them) ─────────────────────
      const NAME_MAX = 80
      const FORBIDDEN = /[\u0000-\u001f\u007f/\\:*?"<>|]/
      const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
      const validName = (raw) => {
        if (typeof raw !== 'string') return { ok: false, reason: 'empty' }
        const nfc = raw.normalize('NFC')
        if (FORBIDDEN.test(nfc)) return { ok: false, reason: 'forbidden-char' }
        const name = nfc.replace(/ +/g, ' ').trim()
        if (name === '') return { ok: false, reason: 'empty' }
        if (name.length > NAME_MAX) return { ok: false, reason: 'too-long' }
        if (name.startsWith('.') || name.endsWith('.')) return { ok: false, reason: 'dots' }
        if (RESERVED.test(name)) return { ok: false, reason: 'reserved' }
        return { ok: true, name }
      }
      const reasonText = (reason) => ({
        'forbidden-char': L('errForbidden'), dots: L('errDots'), reserved: L('errReserved'), 'too-long': L('errTooLong'),
      }[reason] || null)

      // ── paths: what the host said about the root ─────────────────────────────────────────────────────────
      const under = (path, root) => typeof path === 'string' && typeof root === 'string' && root !== '' &&
        (path === root || path.startsWith(root + '/') || path.startsWith(root + '\\'))
      const homeOf = (st) => {
        if (st === null || st === undefined || typeof st.root !== 'string' || typeof st.rootDisplay !== 'string' || !st.rootDisplay.startsWith('~')) return null
        const tail = st.rootDisplay.slice(1)
        return st.root.endsWith(tail) ? st.root.slice(0, st.root.length - tail.length) : null
      }
      const showPath = (path, st) => {
        const home = homeOf(st)
        if (typeof path !== 'string') return ''
        if (home !== null && home !== '' && under(path, home)) return '~' + path.slice(home.length).split('\\').join('/')
        return path
      }
      const isPrivate = (path, st) => st !== null && st !== undefined && under(path, st.root)

      // ── talking to the host ──────────────────────────────────────────────────────────────────────────────
      let statusCache = null
      let statusPending = null
      const loadStatus = () => {
        if (statusCache !== null) return Promise.resolve(statusCache)
        if (statusPending !== null) return statusPending
        statusPending = fetch(ROUTE + '/status', { credentials: 'same-origin' })
          .then((r) => r.json())
          .then((j) => { statusPending = null; if (j && j.ok === true && typeof j.root === 'string') { statusCache = j; return j } return null })
          .catch(() => { statusPending = null; return null })
        return statusPending
      }
      const createPrivate = (name) => fetch(ROUTE + '/private-folder', {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }),
      }).then((r) => r.json().then((j) => ({ status: r.status, json: j }), () => ({ status: r.status, json: null })))

      // The native directory chooser, exactly as DSH's own occupant reaches it.
      let ctxRef = null
      const pickNative = () => {
        const desktop = globalThis.__DSH_DIRECTORY_PICKER__
        if (desktop !== undefined && desktop !== null && typeof desktop.pick === 'function') return desktop.pick()
        const ui = ctxRef !== null && typeof ctxRef.get === 'function' ? ctxRef.get('uiWorkspace') : null
        if (ui !== null && ui !== undefined && typeof ui.pickDirectory === 'function') return ui.pickDirectory()
        return Promise.reject(new Error(L('errNoPicker')))
      }

      // ── the dialog's store: one dialog, whichever entrance asked ─────────────────────────────────────────
      const store = { open: false, resolve: null, subs: new Set(), hosts: [] }
      const emit = () => { store.subs.forEach((f) => { try { f() } catch (e) { /* a dead subscriber */ } }) }
      let pending = null
      const settle = (value) => {
        const r = store.resolve
        store.open = false
        store.resolve = null
        pending = null
        emit()
        if (typeof r === 'function') r(value)
      }
      /** Resolves a folder path, or null when the person cancels. Rejects only when no component can show the dialog. */
      const choose = () => {
        if (pending !== null) return pending
        if (store.hosts.length === 0) return Promise.reject(new Error('no-host'))
        pending = new Promise((resolve) => { store.resolve = resolve; store.open = true; emit() })
        return pending
      }

      const icon = (d, size) => h('svg', { width: size || 18, height: size || 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d }))
      const FOLDER = 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
      const PLUS = 'M12 5v14M5 12h14'
      const CROSS = 'M6 6l12 12M18 6L6 18'
      const LOCK = 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z'
      const GEAR = 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15H4.5a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 11 4.6V4.5a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.1a2 2 0 1 1 0 4z'

      // ── the workspaces DSH knows (for the suggestions, and to find the one just created) ────────────────────
      let wsRef = null
      const wsItems = () => {
        try {
          const snap = wsRef !== null && wsRef.list && typeof wsRef.list.getSnapshot === 'function' ? wsRef.list.getSnapshot() : null
          return snap !== null && snap !== undefined && Array.isArray(snap.items) ? snap.items.filter((w) => w !== null && typeof w === 'object' && typeof w.workspaceId === 'string') : []
        } catch (e) { return [] }
      }
      const postJson = (url, body) => fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then((r) => r.json().catch(() => null)).catch(() => null)
      const loadContext = (workspaceId) => fetch('/kybernos/workspace-context?workspaceId=' + encodeURIComponent(workspaceId), { credentials: 'same-origin' })
        .then((r) => r.json()).catch(() => null)
      const saveContext = (workspaceId, folders) => postJson('/kybernos/workspace-context', { workspaceId, folders })

      // What the dialog asked for, applied once DSH has registered the workspace at `path` (the sidebar's flow creates it
      // itself, the Projects page's button too): the name, the description and the context. Polls the list for a minute at most.
      const applyMeta = (path, meta, tries = 0) => {
        const found = wsItems().find((w) => w.path === path)
        if (found === undefined) { if (tries < 120) setTimeout(() => applyMeta(path, meta, tries + 1), 500); return }
        const id = found.workspaceId
        try { if (meta.title !== '' && meta.title !== found.title && wsRef !== null && typeof wsRef.rename === 'function') wsRef.rename(id, meta.title) } catch (e) { /* the name stays the folder's */ }
        // The project page is already open: once both are saved, it is told to read its settings and its context again.
        const ui = meta.title !== '' || meta.desc !== '' ? postJson('/kybernos/workspace-ui-save', { workspaceId: id, name: meta.title, desc: meta.desc }) : null
        const folders = meta.folders.length > 0 ? saveContext(id, meta.folders) : null
        const told = () => { try { window.dispatchEvent(new CustomEvent('kybernos:workspace-ui', { detail: { workspaceId: id } })) } catch (e) { /* no window */ } }
        if (ui !== null || folders !== null) Promise.all([ui, folders].map((x) => (x === null ? null : Promise.resolve(x).catch(() => null)))).then(told)
      }

      // ── the dialog ───────────────────────────────────────────────────────────────────────────────────────
      const Dialog = () => {
        const [name, setName] = React.useState('')
        const [goal, setGoal] = React.useState('')
        const [chosen, setChosen] = React.useState([])
        const [busy, setBusy] = React.useState(false)
        const [err, setErr] = React.useState(null)
        const [st, setSt] = React.useState(statusCache)
        const inputRef = React.useRef(null)
        React.useEffect(() => { let alive = true; loadStatus().then((s) => { if (alive) setSt(s) }); return () => { alive = false } }, [])
        React.useEffect(() => { try { if (inputRef.current) inputRef.current.focus() } catch (e) { /* no focus */ } }, [])
        React.useEffect(() => {
          const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); settle(null) } }
          document.addEventListener('keydown', onKey, true)
          return () => document.removeEventListener('keydown', onKey, true)
        }, [])

        const rootShown = st !== null && st !== undefined ? st.rootDisplay : '~/Documents/Kybernos'
        const checked = validName(name)
        const nameErr = name.trim() !== '' && !checked.ok ? reasonText(checked.reason) : null
        const canCreate = !busy && checked.ok
        const suggested = []
        for (const w of wsItems()) {
          if (typeof w.path === 'string' && w.path !== '' && !isPrivate(w.path, st) && chosen.indexOf(w.path) < 0 && suggested.indexOf(w.path) < 0) suggested.push(w.path)
          if (suggested.length >= 4) break
        }
        const add = (p) => { if (typeof p === 'string' && p !== '' && chosen.indexOf(p) < 0) setChosen(chosen.concat([p])) }
        const pick = async () => {
          setErr(null)
          try { add(await pickNative()) } catch (e) { setErr(String((e && e.message) || e)) }
        }
        const submit = async () => {
          if (!canCreate) return
          setErr(null)
          setBusy(true)
          try {
            const r = await createPrivate(checked.name)
            const j = r.json || {}
            if (r.status === 200 && j.ok === true && typeof j.path === 'string') {
              applyMeta(j.path, { title: checked.name, desc: goal.trim().slice(0, 280), folders: chosen })
              settle(j.path)
              return
            }
            if (r.status === 409) setErr(L('errExists', { root: rootShown }))
            else if (r.status === 400 && reasonText(j.reason) !== null) setErr(reasonText(j.reason))
            else if (r.status === 403) setErr(L('errNotAllowed'))
            else setErr(L('errGeneric'))
          } catch (e) { setErr(L('errGeneric')) }
          setBusy(false)
        }
        const row = (p, i) => h('div', { key: p, className: 'kbmd-crow', 'data-kb': 'kybernos-multi-device-ctx-row' },
          icon(FOLDER, 16), h('span', { className: 'kbmd-path' }, showPath(p, st)),
          i === 0 ? h('span', { className: 'kbmd-def' }, L('ctxDefault')) : h('button', { type: 'button', className: 'kbmd-link kbmd-mkdef', 'data-act': 'make-default', onClick: () => setChosen([p].concat(chosen.filter((x) => x !== p))) }, L('ctxMakeDefault')),
          h('button', { type: 'button', className: 'kbmd-ib', 'aria-label': L('ctxRemove'), title: L('ctxRemove'), onClick: () => setChosen(chosen.filter((x) => x !== p)) }, icon(CROSS, 16)))

        const body = h('div', { className: 'kbmd-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': L('newTitle'), 'data-kb': 'kybernos-multi-device-dialog' },
          h('h3', { className: 'kbmd-h' }, L('newTitle')),
          h('label', { className: 'kbmd-lb', htmlFor: 'kbmd-name' }, L('nameLabel')),
          h('input', {
            id: 'kbmd-name', ref: inputRef, className: 'kbmd-input', type: 'text', autoComplete: 'off', 'data-kb': 'kybernos-multi-device-name',
            value: name, placeholder: L('namePlaceholder'),
            onChange: (e) => { setName(e.target.value); setErr(null) },
            onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } },
          }),
          (nameErr !== null ? h('div', { className: 'kbmd-err', role: 'alert' }, nameErr) : null),
          h('label', { className: 'kbmd-lb', htmlFor: 'kbmd-goal' }, L('goalLabel'), ' ', h('span', { className: 'kbmd-opt-l' }, L('optional'))),
          h('textarea', { id: 'kbmd-goal', className: 'kbmd-input kbmd-goal', rows: 3, maxLength: 280, 'data-kb': 'kybernos-multi-device-goal', value: goal, placeholder: L('goalPlaceholder'), onChange: (e) => setGoal(e.target.value) }),
          h('div', { className: 'kbmd-ctx', 'data-kb': 'kybernos-multi-device-context' },
            h('div', { className: 'kbmd-ctxh' }, h('span', null, L('ctxLabel'), ' ', h('span', { className: 'kbmd-opt-l' }, L('optional'))),
              h('button', { type: 'button', className: 'kbmd-ib', 'data-act': 'add-folder', 'aria-label': L('ctxAdd'), title: L('ctxAdd'), onClick: pick }, icon(PLUS, 18))),
            chosen.length > 0 ? h('div', { className: 'kbmd-list' }, chosen.map(row)) : h('span', { className: 'kbmd-sub kbmd-none' }, L('ctxNone', { path: rootShown + '/' + (checked.ok ? checked.name : '…') }))),
          // The suggestions are not part of the context until added: their own block, below, lighter.
          suggested.length > 0 ? h('div', { className: 'kbmd-sugs', 'data-kb': 'kybernos-multi-device-suggested' },
            h('span', { className: 'kbmd-sugh' }, L('ctxSuggested')),
            suggested.map((p) => h('button', { key: p, type: 'button', className: 'kbmd-sug', 'data-act': 'suggest', title: L('ctxAdd'), onClick: () => add(p) },
              icon(PLUS, 14), h('span', { className: 'kbmd-path' }, showPath(p, st))))) : null,
          (err !== null ? h('div', { className: 'kbmd-err', role: 'alert', 'data-kb': 'kybernos-multi-device-error' }, err) : null),
          h('div', { className: 'kbmd-actions' },
            h('button', { type: 'button', className: 'kbmd-btn', 'data-act': 'cancel', onClick: () => settle(null) }, L('cancel')),
            h('button', { type: 'button', className: 'kbmd-btn kbmd-primary', 'data-act': 'confirm', disabled: !canCreate, onClick: submit }, busy ? L('creating') : L('create'))))
        const layer = h('div', { className: 'kbmd-scrim', 'data-kb': 'kybernos-multi-device-scrim', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) settle(null) } }, body)
        const canPortal = ReactDOM !== null && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body
        return canPortal ? ReactDOM.createPortal(layer, document.body) : layer
      }

      // ── the occupant of DSH's directoryFlow slots ────────────────────────────────────────────────────────
      let seq = 0
      const Flow = (props) => {
        const idRef = React.useRef(null)
        if (idRef.current === null) { seq += 1; idRef.current = 'flow-' + seq }
        const id = idRef.current
        const [, tick] = React.useState(0)
        const armed = React.useRef(false)
        const live = React.useRef(true)
        const cb = React.useRef(props)
        cb.current = props
        React.useEffect(() => {
          live.current = true
          store.hosts.push(id)
          const sub = () => tick((n) => n + 1)
          store.subs.add(sub)
          tick((n) => n + 1)
          return () => {
            live.current = false
            store.hosts = store.hosts.filter((x) => x !== id)
            store.subs.delete(sub)
            if (store.hosts.length === 0 && store.open) settle(null)
            else emit()
          }
        }, [])
        const open = props !== null && props !== undefined && props.open === true
        React.useEffect(() => {
          if (!open) { armed.current = false; return }
          if (armed.current) return
          armed.current = true
          choose().then((p) => {
            if (!live.current) return
            if (p === null || p === undefined) cb.current.onCancel()
            else cb.current.onPicked(p)
          }, (e) => {
            if (!live.current) return
            cb.current.onError(String((e && e.message) || e))
          })
        }, [open])
        return store.hosts[0] === id && store.open ? h(Dialog, null) : null
      }

      // ── the Context section of the Details tab: the workspace's folders (first = default), the missing ones to link again, Kaby's own folder ──
      const Context = (props) => {
        const id = props.workspaceId
        const [st, setSt] = React.useState(statusCache)
        const [data, setData] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const [err, setErr] = React.useState(null)
        React.useEffect(() => { let alive = true; loadStatus().then((x) => { if (alive) setSt(x) }); return () => { alive = false } }, [])
        React.useEffect(() => {
          let alive = true
          const read = () => { if (typeof id === 'string' && id !== '') loadContext(id).then((j) => { if (alive && j && j.ok === true) setData(j) }) }
          read()
          // A new workspace's folders are saved after this page has opened: the dialog says so, the list is read again.
          const again = (e) => { if (e && e.detail && e.detail.workspaceId === id) read() }
          try { window.addEventListener('kybernos:workspace-ui', again) } catch (e) { /* no window */ }
          return () => { alive = false; try { window.removeEventListener('kybernos:workspace-ui', again) } catch (e) { /* gone */ } }
        }, [id])
        const own = data !== null ? data.own : props.path
        const ownPrivate = typeof own === 'string' && isPrivate(own, st)
        const stored = data !== null && Array.isArray(data.folders) ? data.folders : []
        // An older workspace has no list yet: its own directory is its one folder, until the person changes the list.
        const implicit = stored.length === 0 && typeof own === 'string' && own !== '' && !ownPrivate
        const rows = implicit ? [{ path: own, exists: data === null || data.ownExists === true, implicit: true }] : stored
        const paths = rows.map((r) => r.path)
        const save = async (next) => {
          setErr(null)
          setBusy(true)
          const j = await saveContext(id, next)
          setBusy(false)
          if (j && j.ok === true) setData(j)
          else setErr(L('errSave'))
        }
        const pickThen = async (fn) => {
          setErr(null)
          let p = null
          try { p = await pickNative() } catch (e) { setErr(String((e && e.message) || e)); return }
          if (typeof p === 'string' && p !== '') fn(p)
        }
        const addFolder = () => pickThen((p) => { if (paths.indexOf(p) < 0) save(paths.concat([p])) })
        const relink = (old) => pickThen((p) => save(paths.map((x) => (x === old ? p : x)).filter((x, i, all) => all.indexOf(x) === i)))
        const line = (r, i) => h('div', { key: r.path, className: 'kbmd-crow' + (r.exists ? '' : ' kbmd-miss'), 'data-kb': 'kybernos-multi-device-ctx-folder' },
          icon(FOLDER, 16),
          h('span', { className: 'kbmd-ptxt' }, h('span', { className: 'kbmd-path' }, showPath(r.path, st)), r.exists ? null : h('span', { className: 'kbmd-sub' }, L('ctxMissing'))),
          r.exists
            ? (i === 0 ? h('span', { className: 'kbmd-def' }, L('ctxDefault')) : h('button', { type: 'button', className: 'kbmd-link', disabled: busy, onClick: () => save([r.path].concat(paths.filter((x) => x !== r.path))) }, L('ctxMakeDefault')))
            : h('button', { type: 'button', className: 'kbmd-btn', 'data-act': 'relink', disabled: busy, onClick: () => relink(r.path) }, L('ctxRelink')),
          r.implicit ? null : h('button', { type: 'button', className: 'kbmd-ib', 'aria-label': L('ctxRemove'), title: L('ctxRemove'), disabled: busy, onClick: () => save(paths.filter((x) => x !== r.path)) }, icon(CROSS, 16)))
        return h('div', { className: 'kbmd-ctxsec', 'data-kb': 'kybernos-multi-device-folder' },
          h('div', { className: 'kbmd-ctxh' },
            h('span', { className: 'kbmd-cap' }, L('ctxLabel'),
              (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-multi-device' }) : null)),
            h('button', { type: 'button', className: 'kbmd-btn', 'data-act': 'add-folder', disabled: busy || typeof id !== 'string', onClick: addFolder }, icon(PLUS, 14), ' ', L('ctxAdd'))),
          h('span', { className: 'kbmd-sub' }, L('ctxHint')),
          h('div', { className: 'kbmd-list' },
            rows.length === 0 && !ownPrivate ? h('span', { className: 'kbmd-sub kbmd-none' }, L('ctxEmpty')) : null,
            rows.map(line),
            ownPrivate ? h('div', { className: 'kbmd-crow kbmd-own' }, icon(LOCK, 16),
              h('span', { className: 'kbmd-ptxt' }, h('b', null, L('ctxOwn')), h('span', { className: 'kbmd-sub' }, showPath(own, st)), h('span', { className: 'kbmd-sub' }, L('ctxOwnHint')))) : null),
          err !== null ? h('div', { className: 'kbmd-err', role: 'alert' }, err) : null)
      }

      // ── where the chats of the workspace work by default: this computer, or one of its environments (kybernos-plugin, /kybernos/workspace-environments) ──
      const Execution = (props) => {
        const id = props.workspaceId
        const [data, setData] = React.useState(null)
        const [err, setErr] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const call = async (body) => {
          try {
            const r = await fetch('/kybernos/workspace-environments' + (body === null ? '?workspaceId=' + encodeURIComponent(id) : ''), body === null ? { credentials: 'same-origin', cache: 'no-store' }
              : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ workspaceId: id, op: 'choose' }, body)) })
            const j = await r.json()
            return j !== null && typeof j === 'object' && j.ok === true ? j : null
          } catch (e) { return null }
        }
        React.useEffect(() => {
          let dead = false
          void call(null).then((j) => { if (dead) return; if (j === null) setErr(L('execRead')); else setData(j) })
          return () => { dead = true }
        }, [id])
        const choose = async (body) => {
          if (busy) return
          setBusy(true); setErr(null)
          const j = await call(body)
          if (j === null) setErr(L('execErr')); else setData(j)
          setBusy(false)
        }
        const envs = data === null ? [] : data.environments
        const cloud = data !== null && data.cloud === true
        const opt = (key, on, title, sub, off, pick) => h('button', { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', disabled: off, className: 'kbmd-ropt kbmd-rbtn' + (on ? ' kbmd-ron' : ''), 'data-kb': 'kybernos-multi-device-exec-' + key, onClick: pick },
          h('span', { className: 'kbmd-radio', 'aria-hidden': 'true' }), h('span', { className: 'kbmd-ot' }, h('b', null, title), h('span', { className: 'kbmd-sub' }, sub)))
        return h('div', { className: 'kbmd-card', 'data-kb': 'kybernos-multi-device-exec' },
          h('span', { className: 'kbmd-cap' }, L('execCap')),
          h('span', { className: 'kbmd-sub' }, L('execIntro')),
          h('div', { role: 'radiogroup', 'aria-label': L('execCap'), className: 'kbmd-rgroup' },
            opt('mac', data !== null && !cloud, L('execMac'), L('execMacSub'), data === null || busy, () => { if (cloud) void choose({ cloud: false }) }),
            opt('cloud', cloud, L('execHosted'), L('execHostedSub'), data === null || busy || envs.length === 0, () => { if (!cloud) void choose({ cloud: true }) })),
          h('div', { className: 'kbmd-execenv' },
            envs.length === 0 ? null : h('select', { className: 'kbmd-select', 'aria-label': L('execEnv'), value: data.default, disabled: busy, 'data-kb': 'kybernos-multi-device-exec-env', onChange: (e) => { void choose({ id: e.target.value }) } },
              envs.map((e) => h('option', { key: e.id, value: e.id }, e.name))),
            data !== null && typeof props.openEnvironments === 'function' ? h('button', { type: 'button', className: 'kbmd-link', 'data-kb': 'kybernos-multi-device-exec-open', onClick: props.openEnvironments }, envs.length === 0 ? L('execCreate') : L('execEdit')) : null),
          err !== null ? h('div', { className: 'kbmd-err', role: 'alert' }, err) : null)
      }

      // ── the extras of the project page: the Context section of the Details tab, and the body of the Devices tab ──
      const Extras = (props) => {
        const part = props && typeof props.part === 'string' ? props.part : null
        const path = props && typeof props.path === 'string' ? props.path : null
        const folderCard = path === null ? null : h(Context, { workspaceId: props.workspaceId, path })

        const lvl = (items, on) => h('span', { className: 'kbmd-lvl' }, items.map((it, i) => h('span', { key: i, className: i === on ? 'kbmd-on' : null }, it)))
        const dev = (title, sub, right) => h('div', { className: 'kbmd-dev' },
          h('span', { className: 'kbmd-ot' }, h('b', null, title), h('span', { className: 'kbmd-sub' }, sub)), right)

        const today = h('div', { className: 'kbmd-card kbmd-today', 'data-kb': 'kybernos-multi-device-today' },
          h('div', { className: 'kbmd-todaytxt' },
            h('span', { className: 'kbmd-cap' }, L('todayCap'), ' ', h('span', { className: 'kbmd-flag kbmd-okflag' }, L('todayFlag'))),
            h('b', null, L('todayTitle')),
            h('span', { className: 'kbmd-sub' }, L('todayBody'))),
          h('div', { className: 'kbmd-info' }, L('todayNote')))
        const exec = h(Execution, { key: props.workspaceId, workspaceId: props.workspaceId, openEnvironments: props.openEnvironments })
        const devices = h('div', { className: 'kbmd-card kbmd-locked', 'aria-disabled': 'true', 'data-kb': 'kybernos-multi-device-devices' },
          h('span', { className: 'kbmd-cap' }, L('devCap'), ' ', h('span', { className: 'kbmd-flag' }, L('soon'))),
          h('div', { className: 'kbmd-body' },
            h('div', { className: 'kbmd-sw' }, h('span', { className: 'kbmd-switch', 'aria-hidden': 'true' }),
              h('span', { className: 'kbmd-ot' }, h('b', null, L('devSwitch')), h('span', { className: 'kbmd-sub' }, L('devSwitchSub')))),
            h('div', { className: 'kbmd-devs' },
              dev(L('devThis'), L('devThisSub'), null),
              dev(L('devPhone'), '', lvl([L('devNone'), L('devView'), L('devSend')], 2)),
              dev(L('devWeb'), '', lvl([L('devNone'), L('devView'), L('devSend')], 1))),
            h('div', { className: 'kbmd-shows' }, h('span', { className: 'kbmd-sub' }, L('devShows')), lvl([L('devTitles'), L('devMessages')], 0)),
            h('div', { className: 'kbmd-info' }, L('devGuard')),
            h('div', { className: 'kbmd-info' }, L('devFiles'))))

        // `part`: 'folder' is the row of the Details tab, 'devices' the body of the Devices tab (today's phone card, then the two previews side by side).
        const devicesBody = h('div', { className: 'kbmd-root', 'data-kb': 'kybernos-multi-device-extras' }, today, h('div', { className: 'kbmd-pair' }, exec, devices))
        if (part === 'folder') return folderCard
        if (part === 'devices') return devicesBody
        return h('div', { className: 'kbmd-root', 'data-kb': 'kybernos-multi-device-extras' }, folderCard, devicesBody)
      }

      const CSS = `
.kbmd-root{display:flex;flex-direction:column;gap:14px;min-width:0}
.kbmd-card{background:var(--dsw-alias-bg-layer-1,transparent);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:11px;min-width:0}
.kbmd-cap{font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a93);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbmd-flag{letter-spacing:0;text-transform:none;font-size:11px;font-weight:600;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:999px;padding:1px 8px;color:var(--dsw-alias-label-secondary,#a0a0aa)}
.kbmd-okflag{border-color:var(--dsw-alias-state-success-primary,#22c55e);color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbmd-sub{font-size:13px;color:var(--dsw-alias-label-secondary,#a0a0aa);overflow-wrap:anywhere}
.kbmd-info{font-size:13px;color:var(--dsw-alias-label-secondary,#a0a0aa);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12));border-radius:10px;padding:9px 11px}
.kbmd-path{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary,inherit)}
.kbmd-today{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;align-items:start}
.kbmd-todaytxt{display:flex;flex-direction:column;gap:8px;min-width:0}
.kbmd-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start}
.kbmd-locked{border-style:dashed}
.kbmd-locked .kbmd-body{opacity:.55;pointer-events:none;user-select:none;display:flex;flex-direction:column;gap:11px}
.kbmd-ropt{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:12px;padding:12px}
.kbmd-rbtn{width:100%;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.kbmd-rbtn:disabled{cursor:default;opacity:.6}
.kbmd-rgroup{display:flex;flex-direction:column;gap:11px}
.kbmd-execenv{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center}
.kbmd-select{font:inherit;font-size:13px;color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-bg-layer-1,transparent);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:11px;min-height:36px;padding:6px 11px;max-width:100%}
.kbmd-select option{background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText)}
.kbmd-ron{border-color:var(--dsw-alias-brand-primary,currentColor)}
.kbmd-radio{flex:0 0 18px;height:18px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2,rgba(127,127,127,.5));margin-top:2px;box-sizing:border-box}
.kbmd-ron .kbmd-radio{border-color:var(--dsw-alias-brand-primary,currentColor);background:radial-gradient(circle,var(--dsw-alias-brand-primary,currentColor) 0 40%,transparent 45%)}
.kbmd-ot{display:flex;flex-direction:column;min-width:0;gap:2px}
.kbmd-ot b{font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
.kbmd-sw{display:flex;gap:12px;align-items:flex-start}
.kbmd-switch{flex:0 0 44px;width:44px;height:26px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-brand-primary,#6a4fd8);position:relative}
.kbmd-switch::after{content:'';position:absolute;top:2px;left:20px;width:20px;height:20px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground,#fff)}
.kbmd-devs{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:12px;overflow:hidden}
.kbmd-dev{display:flex;gap:12px;align-items:center;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));flex-wrap:wrap;justify-content:space-between}
.kbmd-dev:first-child{border-top:0}
.kbmd-lvl{display:inline-flex;flex-wrap:wrap;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:9px;padding:2px;gap:2px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12))}
.kbmd-lvl span{padding:3px 9px;border-radius:7px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary,#a0a0aa)}
.kbmd-lvl .kbmd-on{background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary,inherit);box-shadow:0 0 0 1px var(--dsw-alias-border-l2,rgba(127,127,127,.35))}
.kbmd-shows{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.kbmd-scrim{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:grid;place-items:center;padding:16px}
.kbmd-dialog{width:min(480px,100%);max-height:100%;overflow:auto;background:var(--dsw-alias-bg-layer-1,#1b1b1c);color:var(--dsw-alias-label-primary,inherit);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:14px;box-sizing:border-box}
.kbmd-h{margin:0;font-size:17px;font-weight:600}
.kbmd-lb{font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-secondary,#a0a0aa)}
.kbmd-input{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-layer-2,transparent);color:var(--dsw-alias-label-primary,inherit);border-radius:10px;padding:10px 12px;font:inherit}
.kbmd-input:disabled{opacity:.7}
.kbmd-input::placeholder{color:var(--dsw-alias-label-tertiary)}
body:not([data-ds-dark-theme]) .kbmd-input::placeholder{color:var(--dsw-alias-label-secondary)}
.kbmd-link{border:0;background:transparent;padding:0;font:inherit;color:var(--dsw-alias-brand-primary,currentColor);text-decoration:underline;cursor:pointer;font-size:13px}
.kbmd-err{color:var(--dsw-alias-state-error-primary,#f25a5a);font-size:12.5px}
.kbmd-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.kbmd-btn{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:transparent;color:inherit;border-radius:10px;padding:8px 14px;font:inherit;font-weight:500;cursor:pointer}
.kbmd-primary{background:var(--dsw-alias-brand-primary,#6a4fd8);color:var(--dsw-alias-label-primary-foreground,#fff);border-color:transparent}
.kbmd-btn:disabled{opacity:.45;cursor:not-allowed}
.kbmd-btn:focus-visible,.kbmd-ib:focus-visible,.kbmd-link:focus-visible,.kbmd-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,currentColor);outline-offset:2px}
.kbmd-goal{min-height:72px;resize:vertical;line-height:1.45}
.kbmd-opt-l{font-weight:400;color:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbmd-ctx{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.kbmd-ctxh{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:500;flex-wrap:wrap}
.kbmd-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:12px;overflow:hidden}
.kbmd-ctx .kbmd-list{border:0;border-radius:0}
.kbmd-crow{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));min-width:0;color:var(--dsw-alias-label-primary,inherit)}
.kbmd-ctx .kbmd-crow{padding:8px 0}
.kbmd-list>.kbmd-crow:first-child,.kbmd-list>.kbmd-none+.kbmd-crow{border-top:0}
.kbmd-crow .kbmd-path{flex:1;min-width:0}
.kbmd-ptxt{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.kbmd-ptxt b{color:var(--dsw-alias-label-primary,inherit);font-weight:600}
.kbmd-none{padding:4px 0}
.kbmd-list>.kbmd-none{padding:12px 14px}
.kbmd-sugs{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:12px;border:1px dashed var(--dsw-alias-border-l2,rgba(127,127,127,.35))}
.kbmd-sugh{font-size:12px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a93);margin-bottom:2px}
.kbmd-sug{display:flex;align-items:center;gap:10px;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#a0a0aa);font:inherit;text-align:left;padding:6px 8px;margin:0 -8px;border-radius:8px;cursor:pointer;min-width:0}
.kbmd-sug:hover{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.15));color:var(--dsw-alias-label-primary,inherit)}
.kbmd-sug .kbmd-path{flex:1;min-width:0}
.kbmd-def{font-size:12px;border-radius:999px;padding:1px 9px;white-space:nowrap;color:var(--dsw-alias-brand-primary,#4c8dff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 16%,transparent)}
.kbmd-ib{flex:none;width:32px;height:32px;display:grid;place-items:center;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#a0a0aa);cursor:pointer;padding:0}
.kbmd-ib:hover{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.15));color:var(--dsw-alias-label-primary,inherit)}
.kbmd-ib:disabled,.kbmd-link:disabled{opacity:.45;cursor:not-allowed}
.kbmd-ctxsec{display:flex;flex-direction:column;gap:10px;min-width:0;margin-top:14px;padding-top:20px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25))}
.kbmd-ctxsec>.kbmd-ctxh .kbmd-cap{font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
.kbmd-own{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08))}
.kbmd-ctxsec>.kbmd-ctxh .kbmd-btn{display:inline-flex;align-items:center;gap:4px;font-size:13px;padding:6px 12px}
.kbmd-ctxsec .kbmd-crow .kbmd-btn{font-size:13px;padding:5px 12px}
.kbmd-mkdef{font-size:13px;white-space:nowrap;text-decoration:none;color:var(--dsw-alias-label-secondary,#a0a0aa)}
.kbmd-mkdef:hover{color:var(--dsw-alias-label-primary,inherit)}
.kbmd-ctxsec .kbmd-link{text-decoration:none;color:var(--dsw-alias-label-secondary,#a0a0aa)}
.kbmd-ctxsec .kbmd-link:hover{color:var(--dsw-alias-label-primary,inherit)}
.kbmd-miss,.kbmd-miss .kbmd-path{color:var(--dsw-alias-state-warn-label,#e8913a)}
.kbmd-own .kbmd-sub{overflow-wrap:anywhere}
`

      // ── « Settings » in the workspace menu ──
      const SETTINGS_ICON = 'kybernos.workspace.settings'
      const SettingsIcon = () => icon(GEAR, 18)
      const settingsRows = (o) => {
        const id = o !== null && o !== undefined && typeof o.workspaceId === 'string' ? o.workspaceId : ''
        if (id === '' || typeof window === 'undefined' || typeof window.__KB_OPEN__ !== 'function') return []
        return [{ id: 'settings', label: L('settings'), icon: { key: SETTINGS_ICON }, run: () => { try { window.__KB_OPEN__({ view: 'project', projectId: id, projectTab: 'details' }) } catch (e) { /* the page is not there */ } } }]
      }

      // ── the seam the core bundle reads ───────────────────────────────────────────────────────────────────
      const api = {
        version: 1,
        choose,
        detailsExtras: (opts) => h(Extras, {
          part: opts && typeof opts.part === 'string' ? opts.part : null,
          path: opts && typeof opts.path === 'string' ? opts.path : null,
          workspaceId: opts && typeof opts.workspaceId === 'string' ? opts.workspaceId : null,
          openEnvironments: opts && typeof opts.openEnvironments === 'function' ? opts.openEnvironments : null,
        }),
      }

      return {
        name: NAME,
        inject: ['slots'],
        apply (ctx) {
          ctxRef = ctx
          const safe = (label, fn) => { try { ctx.effect(fn, label) } catch (e) { console.warn('[' + NAME + '] ' + label + ': ' + String((e && e.message) || e)) } }
          safe(NAME + ': styles', () => {
            const tag = document.createElement('style')
            tag.setAttribute('data-plugin', '@local/' + NAME)
            tag.textContent = CSS
            document.head.appendChild(tag)
            return () => { try { tag.remove() } catch (e) { /* gone */ } }
          })
          safe(NAME + ': seam for the core bundle', () => {
            globalThis[SEAM] = api
            return () => { try { if (globalThis[SEAM] === api) delete globalThis[SEAM] } catch (e) { /* gone */ } }
          })
          // In front of DSH's native occupant (priority 0): the lowest priority renders. If this component throws, the slot
          // retires it and the native picker takes over.
          for (const slot of ['conversation.hero.workspace.directoryFlow', 'sidebar.workspaces.directoryFlow']) {
            safe(NAME + ': directory flow ' + slot, () => ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, priority: -1 }, Flow)))
          }
          // The workspace list (suggestions, the workspace just created). Optional: without it there are no suggestions and the
          // name and context are not applied, the workspace is still created.
          try {
            ctx.inject(['workspaces'], (scope) => scope.effect(() => {
              wsRef = scope.workspaces
              return () => { if (wsRef === scope.workspaces) wsRef = null }
            }, NAME + ': workspace list'))
          } catch (e) { /* an engine without the service */ }
          // « Settings » in the « … » menu of a workspace: its page, Details tab (the page of the core bundle, opened by its public door).
          try {
            ctx.inject(['slots', 'contextMenus'], (scope) => scope.effect(() => {
              const menus = scope.contextMenus
              if (menus === null || menus === undefined || typeof menus.register !== 'function') return undefined
              let icon = null
              try { icon = scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key: SETTINGS_ICON }, SettingsIcon)) } catch (e) { /* the row shows without its icon */ }
              const off = menus.register({ id: 'kybernos.workspace.settings', target: 'workspace', order: 240, resolve: settingsRows })
              return () => {
                try { if (typeof off === 'function') off() } catch (e) { /* gone */ }
                try { if (typeof icon === 'function') icon() } catch (e) { /* gone */ }
              }
            }, NAME + ': settings in the workspace menu'))
          } catch (e) { /* an engine without the menu service: the page stays reachable from Projects */ }
        },
        __test: { S, L, CSS, validName, homeOf, showPath, isPrivate, under, NAME_MAX, store, choose, settle, api, reasonText, settingsRows, applyMeta, setWs: (w) => { wsRef = w } },
      }
    } catch (e) {
      console.warn('[' + NAME + '] disabled:', e)
      return { apply () {} }
    }
  },
})
