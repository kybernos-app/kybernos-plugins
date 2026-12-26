    // ── App lesson: the person shows Kaby how something is done in an app without an API (owner, 2026-12-26)
    // A tab of the right pane, beside a chat: the page of the vault's browser (KbLvScreen), what is being noted, then the reading of what was understood, tried before it is kept.
    // The Apps page (packages/kybernos-composio) starts it with the event `kb-learn-app` { url, right, name?, appId?, actionId?, goal? }. The work is the vault's
    // (packages/kybernos-vault/hands-ops-learn.mjs); Kaby follows from the chat with its tool `app_lesson` and never sees a private value.
    // <app-lesson:begin> pure parts (test-app-lesson.mjs plays this block)
    /** The line under the page while a gesture is shown. */
    const kbLsCount = (n, say) => n + ' ' + (n > 1 ? say('steps', 'étapes') : say('step', 'étape'))
    /** A value typed for a try, or the one that was shown. */
    const kbLsValues = (fields, typed) => Object.fromEntries(fields.filter((f) => f.free).map((f) => [f.id, typed[f.id] !== undefined && typed[f.id] !== '' ? typed[f.id] : f.raw]).filter(([, v]) => v !== '' && v !== undefined))
    /** What went wrong, in words. */
    const kbLsWhy = (code, say) => ({
      nothing_seen: say('Kaby saw nothing yet. Do it in the page, then say it is done.', 'Kaby n’a encore rien vu. Fais le geste dans la page, puis dis que c’est fait.'),
      needs_signin: say('The session has ended on this site. Sign in again in the page.', 'Ta session est finie sur ce site. Reconnecte-toi dans la page.'),
      changed: say('The site answers something else. Show it again, or pick another exchange.', 'Le site répond autre chose. Montre à nouveau, ou choisis un autre échange.'),
      missing_value: say('A value is missing.', 'Il manque une valeur.'),
      bad_value: say('This value does not fit.', 'Cette valeur ne convient pas.'),
      over_limit: say('This value is over your limit.', 'Cette valeur dépasse ta limite.'),
      site_unreachable: say('The site did not answer. Try again.', 'Le site n’a pas répondu. Réessaie.'),
      site_error: say('The site answered with an error. Try again later.', 'Le site a répondu par une erreur. Réessaie plus tard.'),
      view_gone: say('The page was closed. Open it again.', 'La page s’est fermée. Rouvre-la.'),
      no_lesson: say('This lesson is over.', 'Cette leçon est terminée.'),
      no_field: say('No sign-in form was found in the page.', 'Aucun formulaire de connexion trouvé dans la page.'),
      no_form: say('No sign-in form was found in the page.', 'Aucun formulaire de connexion trouvé dans la page.'),
      locked: say('The Vault is locked. Unlock it in Settings.', 'Le Coffre est verrouillé. Déverrouille-le dans Réglages.'),
      too_large: say('The file is too large.', 'Le fichier est trop gros.'),
      not_tried: say('Try it first.', 'Essaie d’abord.'),
      absent: say('Turn on the Vault in Kybernos Suite: it is its browser that is used here.', 'Active le Coffre dans Kybernos Suite : c’est son navigateur qui sert ici.'),
      no_chrome: say('Install Google Chrome on this computer first.', 'Installe d’abord Google Chrome sur cet ordinateur.'),
      refused_on_phone: say('This is shown from the computer that runs Kybernos, not from the phone.', 'On montre le geste depuis l’ordinateur qui fait tourner Kybernos, pas depuis le téléphone.'),
      on_cloud_computer: say('A cloud computer cannot do this yet: use your own computer.', 'Un ordinateur cloud ne sait pas encore le faire : sers-toi de ton ordinateur.'),
    })[code] || say('It did not work. Try again.', 'Ça n’a pas marché. Réessaie.')
    // <app-lesson:end>
    const KB_LS = '/kybernos-vault/learn/'
    const kbLsCall = async (name, body) => {
      let r
      try { r = body === undefined ? await fetch(KB_LS + name, { credentials: 'same-origin' }) : await fetch(KB_LS + name, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) } catch (e) { return { ok: false, error: 'offline' } }
      try { const j = await r.json(); if (j !== null && typeof j === 'object' && typeof j.ok === 'boolean') return j } catch (e) { /* not the vault's answer */ }
      return { ok: false, error: r.status === 404 ? 'absent' : 'error' }
    }
    let kbLsAsked = null // what the Apps page asked for, until the tab is on screen
    const kbLsWake = new Set()

    /** Names and values of an answer, the first ones. Shared with nothing: the Apps page draws its own. */
    const KbLsResult = ({ result }) => {
      if (result.dry === true) return h('div', { className: 'kbls-note ok', role: 'status' }, kbe('Everything is ready. Nothing was sent.', 'Tout est prêt. Rien n’est parti.'))
      if (result.file) return h('div', { className: 'kbls-note ok', role: 'status' }, kbe('File received: ', 'Fichier reçu : ') + result.file.name)
      if (!Array.isArray(result.rows)) return h('pre', { className: 'kbls-text' }, result.text || kbe('An empty answer.', 'Une réponse vide.'))
      if (result.rows.length === 0) return h('div', { className: 'kbls-note', role: 'status' }, kbe('An empty list. Try another value to be sure.', 'Une liste vide. Essaie une autre valeur pour être sûr.'))
      const cols = Object.keys(result.rows[0]).slice(0, 8)
      return h('div', { className: 'kbls-scroll' }, h('table', { className: 'kbls-table' },
        h('thead', null, h('tr', null, cols.map((c) => h('th', { key: c }, c)))),
        h('tbody', null, result.rows.slice(0, 8).map((r, i) => h('tr', { key: i }, cols.map((c) => h('td', { key: c }, r[c] === null || r[c] === undefined ? '' : String(r[c]))))))),
        result.total > 8 ? h('p', null, kbe('and ' + (result.total - 8) + ' more', 'et ' + (result.total - 8) + ' de plus')) : null)
    }

    /** What was understood, to be read, tried, then kept. */
    const KbLsReview = ({ state, run, again }) => {
      const d = state.draft
      const [name, setName] = React.useState(d.name)
      const [typed, setTyped] = React.useState({})
      const [busy, setBusy] = React.useState('')
      const [result, setResult] = React.useState(null)
      React.useEffect(() => { setName(d.name) }, [d.name])
      React.useEffect(() => { setResult(null) }, [d.index])
      const edit = (patch) => run('edit', patch)
      const saveName = () => (name.trim() !== '' && name.trim() !== d.name ? edit({ name: name.trim() }) : null)
      const go = async (what, call) => { setBusy(what); const r = await call(); setBusy(''); return r }
      const attempt = () => go('try', async () => { setResult(null); const r = await run('try', { values: kbLsValues(d.fields, typed) }); if (r.ok === true) setResult(r.result) })
      const keep = () => go('keep', async () => { await saveName(); await run('keep', {}) })
      const asks = d.screen ? [] : d.fields
      return h('div', { className: 'kbls-review', 'data-kb': 'lesson-review' }, h('div', null,
        h('label', null, h('h3', null, kbe('Name of the action', 'Nom de l’action')), h('input', { className: 'kbls-in', value: name, maxLength: 60, 'data-kb': 'lesson-name', onChange: (e) => setName(e.target.value), onBlur: saveName })),
        d.description ? h('p', { className: 'kbls-hint' }, d.description) : null,
        d.screen ? h('div', { className: 'kbls-note warn' }, kbe('This app does not exchange its data in a way Kaby can use directly. Kaby keeps the steps and does them on the screen: slower, but it works.', 'Cette app n’échange pas ses données d’une façon que Kaby sait reprendre. Kaby garde les étapes et les refait à l’écran : plus lent, mais ça marche.')) : null,
        asks.length > 0 ? h('section', null, h('h3', null, kbe('What changes each time', 'Ce qui change à chaque fois')), asks.map((f) => h('div', { className: 'kbls-field', key: f.id },
          h('span', null, f.label, h('small', null, f.private ? kbe('hidden from Kaby', 'masqué pour Kaby') : kbe('You put: ', 'Tu as mis : ') + f.value)),
          h('div', { className: 'kbls-seg', role: 'group', 'aria-label': f.label },
            h('button', { type: 'button', 'aria-pressed': f.free, onClick: () => edit({ fields: [{ id: f.id, free: true }] }) }, kbe('Kaby chooses', 'Kaby choisit')),
            h('button', { type: 'button', 'aria-pressed': !f.free, onClick: () => edit({ fields: [{ id: f.id, free: false }] }) }, kbe('Always the same', 'Toujours pareil'))),
          f.free ? h('input', { className: 'kbls-in', 'aria-label': kbe('For the try: ', 'Pour l’essai : ') + f.label, placeholder: kbe('For the try: ', 'Pour l’essai : ') + (f.raw || ''), value: typed[f.id] || '', onChange: (e) => { const v = e.target.value; setTyped((o) => ({ ...o, [f.id]: v })) } }) : null))) : null,
        !d.screen && d.out.columns.length > 0 ? h('section', null, h('h3', null, kbe('What Kaby receives', 'Ce que Kaby reçoit')), h('p', { className: 'kbls-hint' }, kbe('Take out what it does not need.', 'Décoche ce qu’il n’a pas besoin de voir.')),
          h('div', { className: 'kbls-chips' }, d.out.columns.map((c) => h('button', { key: c.key, type: 'button', 'aria-pressed': c.on, title: c.sample, onClick: () => edit({ columns: [{ key: c.key, on: !c.on }] }) }, c.on ? Icon('check', 13) : c.private ? Icon('lock', 13) : null, c.label)))) : null,
        !d.screen && d.out.kind === 'file' ? h('section', null, h('h3', null, kbe('What Kaby receives', 'Ce que Kaby reçoit')), h('p', { className: 'kbls-hint' }, kbe('A file, kept on this computer.', 'Un fichier, gardé sur cet ordinateur.'))) : null,
        !d.screen && d.masked.length > 0 ? h('section', null, h('h3', null, kbe('What Kaby did not see', 'Ce que Kaby n’a pas vu')), h('p', { className: 'kbls-hint' }, d.masked.map((m) => (m === 'session' ? kbe('your session', 'ta session') : m)).join(', '))) : null,
        d.write ? h('div', { className: 'kbls-note warn' }, kbe('This action changes something for real. Kaby will ask you each time.', 'Cette action modifie quelque chose pour de vrai. Kaby te demandera ton accord à chaque fois.')) : null,
        state.socket ? h('div', { className: 'kbls-note warn' }, kbe('This site also talks through a live channel that cannot be held back. Check in the app that nothing was sent.', 'Ce site parle aussi par un canal en direct que je ne sais pas retenir. Vérifie dans l’app que rien n’est parti.')) : null,
        result !== null ? h('section', { 'data-kb': 'lesson-result' }, h('h3', null, kbe('Result of the try', 'Résultat de l’essai')), h(KbLsResult, { result })) : null,
        d.others > 1 ? h('button', { type: 'button', className: 'kbls-link', 'data-kb': 'lesson-other', onClick: () => run('pick', { index: (d.index + 1) % d.others }) }, kbe('Not this one? See the next exchange', 'Ce n’est pas ça ? Voir l’échange suivant') + ' (' + (d.index + 1) + '/' + d.others + ')') : null),
      h('div', { className: 'kbls-foot' },
        h('button', { type: 'button', className: 'kblv-btn', onClick: again }, kbe('Show it again', 'Montrer à nouveau')), h('i', null),
        d.screen ? null : h('button', { type: 'button', className: 'kblv-btn' + (d.tried ? '' : ' main'), 'data-kb': 'lesson-try', disabled: busy !== '', onClick: attempt }, busy === 'try' ? kbe('Trying…', 'Essai en cours…') : d.write ? kbe('Try without sending', 'Essayer sans envoyer') : kbe('Try', 'Essayer')),
        h('button', { type: 'button', className: 'kblv-btn' + (d.tried ? ' main' : ''), 'data-kb': 'lesson-keep', disabled: busy !== '' || !d.tried, title: d.tried ? undefined : kbLsWhy('not_tried', kbe), onClick: keep }, kbe('Keep this action', 'Garder cette action'))))
    }

    const KbLsTab = () => {
      const root = React.useRef(null)
      const seat = React.useRef({ live: null, redraw: () => {} })
      const [state, setState] = React.useState(null)
      const [phase, setPhase] = React.useState('wait') // wait · opening · on · off
      const [err, setErr] = React.useState(null)
      const [goal, setGoal] = React.useState('')
      const [logins, setLogins] = React.useState([])
      const [filling, setFilling] = React.useState(false)
      const [done, setDone] = React.useState(null) // the action just kept
      const [page, setPage] = React.useState({ url: '', loading: false })
      const asked = React.useRef(null)
      const alive = React.useRef(true)
      const take = (r) => { if (!alive.current) return r; if (r.ok === true && r.lesson !== undefined) { setState(r.lesson === null ? null : r); if (r.lesson === null) setPhase('off') } return r }
      const run = async (name, body) => {
        setErr(null)
        const r = await kbLsCall(name, body)
        if (!alive.current) return r
        if (r.ok !== true) { setErr(r.error); return r }
        if (name === 'keep') { setDone(r.app.actions.find((a) => a.id === r.kept.action) || null); setGoal(''); window.dispatchEvent(new CustomEvent('kb-learned-changed')); take(await kbLsCall('state')) } else take(r)
        return r
      }
      const start = async (want) => {
        asked.current = want
        setErr(null); setDone(null); setState(null); setPhase('opening'); setGoal(want.goal || '')
        const box = root.current !== null ? root.current.getBoundingClientRect() : { width: 900, height: 700 }
        const r = await kbLsCall('start', { ...want, width: Math.round(box.width), height: Math.max(200, Math.round(box.height - 120)), scale: Math.min(2, window.devicePixelRatio || 1) })
        if (!alive.current) return
        if (r.ok !== true) { setErr(r.error); setPhase('off'); return }
        take(r); setPhase('on')
        const v = await fetch('/kybernos-vault/list', { credentials: 'same-origin' }).then((x) => x.json()).catch(() => null)
        const host = r.app.host
        if (alive.current && v !== null && Array.isArray(v.entries)) setLogins(v.entries.filter((e) => e.kind === 'login' && (e.origins || []).some((o) => { try { return new URL(o).host === host } catch (x) { return false } })))
      }
      React.useEffect(() => {
        alive.current = true
        const wake = () => { if (kbLsAsked !== null) { const w = kbLsAsked; kbLsAsked = null; start(w) } }
        kbLsWake.add(wake)
        if (kbLsAsked !== null) wake()
        else kbLsCall('state').then((r) => { if (!alive.current) return; if (r.ok === true && r.lesson !== null && r.view !== null) { setState(r); setPhase('on') } else setPhase('off') }) // the tab was left, and is back
        return () => { alive.current = false; kbLsWake.delete(wake) }
      }, [])
      const recording = state !== null && state.recording === true
      const stage = state !== null ? state.stage : ''
      seat.current.learning = recording // a file asked for while it is shown is what Kaby learns: no notice about another browser
      React.useEffect(() => { // what is noted, while it is
        if (!recording) return undefined
        const t = setInterval(() => { if (!document.hidden) kbLsCall('state').then(take) }, 600)
        return () => clearInterval(t)
      }, [recording])
      const record = (on) => { setDone(null); return run('record', { on, ...(on && stage !== 'record' && goal.trim() !== '' ? { goal: goal.trim() } : {}) }) }
      const fill = async (id) => { setFilling(true); await run('fill', { entryId: id }); if (alive.current) setFilling(false) }
      const stop = async () => { await kbLsCall('stop', {}); if (alive.current) { setState(null); setPhase('off') } }
      const btn = (label, onClick, main, icon, more) => h('button', { type: 'button', className: 'kblv-btn' + (main ? ' main' : ''), onClick, ...more }, icon ? Icon(icon, 15) : null, label)
      const errLine = err === null ? null : h('div', { className: 'kbls-note bad', role: 'alert' }, kbLsWhy(err, kbe))

      if (phase !== 'on' || state === null) return h('div', { className: 'kbls', ref: root }, phase === 'off'
        ? h('div', { className: 'kblv-none', 'data-kb': 'lesson-off' }, Icon('eye', 26), h('b', null, err !== null ? kbe('The app could not be opened', 'L’app n’a pas pu s’ouvrir') : kbe('No lesson in progress', 'Aucune leçon en cours')),
          h('p', null, err !== null ? kbLsWhy(err, kbe) : kbe('Start from Apps, “Add a connection”, “Teach Kaby an app”.', 'Commence depuis Apps, « Ajouter une connexion », « Apprendre une app à Kaby ».')),
          asked.current !== null ? h('div', null, btn(kbe('Try again', 'Réessayer'), () => start(asked.current), true)) : null)
        : h('div', { className: 'kblv-wait', role: 'status' }, Icon('loader', 18), kbe('Opening the app…', 'Ouverture de l’app…')))

      const review = stage === 'review' && state.draft !== null
      return h('div', { className: 'kbls', ref: root, 'data-kb': 'lesson', 'data-stage': stage },
        h('div', { className: 'kbls-head' }, Icon('lock', 14), h('span', { title: page.url }, page.url || state.app.host), h('small', null, kbe('Vault browser', 'Navigateur du Coffre')), h('button', { type: 'button', className: 'kblv-tool', title: kbe('End the lesson', 'Terminer la leçon'), 'aria-label': kbe('End the lesson', 'Terminer la leçon'), onClick: stop }, Icon('x', 15))),
        h('div', { className: 'kbls-page', 'data-rec': recording, hidden: review },
          state.alive === false ? h('div', { className: 'kblv-none' }, h('b', null, kbLsWhy('view_gone', kbe)), h('div', null, btn(kbe('Open it again', 'Rouvrir'), () => start(asked.current || { url: 'https://' + state.app.host + '/', right: 'own', name: state.app.name }), true)))
            : h(KbLvScreen, { key: state.view, view: { id: state.view, own: true, url: page.url }, seat: seat.current, onGone: () => { kbLsCall('state').then(take) }, on: (r) => { setPage((p) => (p.url === r.url && p.loading === r.loading ? p : { url: r.url || p.url, loading: r.loading })) } })),
        review ? h(KbLsReview, { key: state.lesson, state, run, again: () => run('record', { on: true }) }) : null,
        review ? errLine : h('div', { className: 'kbls-dock', 'aria-live': 'polite' }, errLine,
          state.held !== null ? h('div', { className: 'kbls-held', 'data-kb': 'lesson-held' }, h('b', null, kbe('The site wants to send something. Nothing has left.', 'Le site veut envoyer quelque chose. Rien n’est parti.')),
            h('div', null, btn(kbe('This is it, do not send', 'C’est ce geste, ne rien envoyer'), () => run('held', { keep: true }), true, null, { 'data-kb': 'lesson-hold' }), btn(kbe('It only searches, let it go', 'C’est une recherche, laisser passer'), () => run('held', { keep: false }), false, null, { 'data-kb': 'lesson-pass' }))) : null,
          stage === 'record' ? h(React.Fragment, null,
            state.steps.length > 0 ? h('ol', { className: 'kbls-steps', 'data-kb': 'lesson-steps' }, state.steps.slice(-4).map((s, i) => h('li', { key: i }, Icon('check', 14), h('span', null, s.label || s.value, s.k === 'set' && s.value !== '' ? h('em', null, s.value) : null)))) : h('p', { className: 'kbls-hint' }, kbe('Do it once in the page. What changes something is held back.', 'Fais le geste une fois dans la page. Ce qui modifie quelque chose est retenu.')),
            h('div', { className: 'kbls-bar' }, h('span', { className: recording ? 'on' : '' }, h('i', null), h('b', null, recording ? kbe('Kaby is watching', 'Kaby regarde') : kbe('Paused: what you do is for real', 'En pause : ce que tu fais est réel')), h('small', null, kbLsCount(state.steps.length, kbe))),
              btn(recording ? 'Pause' : kbe('Go on', 'Reprendre'), () => record(!recording)), btn(kbe('It’s done', 'C’est fait'), () => run('done', {}), true, 'check', { 'data-kb': 'lesson-done', disabled: state.held !== null })))
            : h(React.Fragment, null,
              done !== null ? h('div', { className: 'kbls-note ok', role: 'status', 'data-kb': 'lesson-kept' }, kbe('Kept: ', 'Gardé : ') + done.name + '. ' + kbe('Kaby can use it in your new chats.', 'Kaby peut s’en servir dans tes nouveaux chats.')) : null,
              h('p', { className: 'kbls-hint' }, done !== null ? kbe('Something else to teach?', 'Autre chose à lui apprendre ?') : kbe('Sign in if you need to: Kaby sees nothing of this page for now.', 'Connecte-toi si besoin : pour l’instant, Kaby ne voit rien de cette page.')),
              done === null && logins.length > 0 ? h('div', { className: 'kbls-chips' }, logins.slice(0, 3).map((e) => h('button', { key: e.id, type: 'button', disabled: filling, onClick: () => fill(e.id) }, Icon('key', 13), filling ? kbe('Signing in…', 'Connexion…') : kbe('Sign in with ', 'Se connecter avec ') + e.name))) : null,
              h('form', { className: 'kbls-bar', onSubmit: (e) => { e.preventDefault(); record(true) } },
                h('input', { className: 'kbls-in', value: goal, maxLength: 60, 'data-kb': 'lesson-goal', 'aria-label': kbe('What do you want to teach Kaby?', 'Que veux-tu apprendre à Kaby ?'), placeholder: kbe('What do you teach? E.g. read my orders', 'Que lui apprends-tu ? Ex. lire mes commandes'), onChange: (e) => setGoal(e.target.value) }),
                h('button', { type: 'submit', className: 'kblv-btn main', 'data-kb': 'lesson-record', disabled: page.url === '' || filling }, Icon('eye', 15), kbe('Show', 'Montrer')),
                done !== null ? btn(kbe('Finish', 'Terminer'), stop) : null))))
    }
    const KB_LS_KIND = 'kb-app-lesson'
    ctx.effect(() => {
      const tabs = ctx.get('sidebarRightTabs')
      const pane = ctx.get('sidebarRight')
      if (tabs === undefined || tabs === null || pane === undefined || pane === null || typeof pane.openContent !== 'function') return () => {}
      const id = '@local/kybernos-plugin/app-lesson'
      const offs = [tabs.register({ id, kind: KB_LS_KIND, title: () => kbe('Teach Kaby', 'Apprendre à Kaby'), guide: [] }), slots.inject('sidebar.right.pane.tab', () => slots.register({ name: 'sidebar.right.pane.tab', key: id }, KbLsTab))]
      const learn = (ev) => {
        const d = ev !== null && ev !== undefined && ev.detail !== null && typeof ev.detail === 'object' ? ev.detail : {}
        if (typeof d.url !== 'string' || (d.right !== 'own' && d.right !== 'risk')) return
        kbLsAsked = Object.fromEntries(['url', 'right', 'name', 'appId', 'actionId', 'goal'].filter((k) => typeof d[k] === 'string').map((k) => [k, d[k]]))
        const label = (kbLsAsked.name || new URL(d.url).host).replace(/[«»"]/g, '')
        const before = kbCurrentSessionId()
        kbStartChatText(kbe('I am teaching you « ' + label + ' » in the browser on the right. Look at what I show, suggest a clear name, and tell me if something is missing.', 'Je t’apprends « ' + label + ' » dans le navigateur à droite. Regarde ce que je montre, propose un nom clair, et dis-moi s’il manque quelque chose.'))
        // The tab belongs to the chat on screen: wait for the new one (an empty chat may be used again, and then nothing changes).
        let turns = 0
        const open = () => {
          turns += 1
          if (kbCurrentSessionId() === before && turns < 12) { setTimeout(open, 200); return }
          try { pane.openContent(KB_LS_KIND, { id: 'lesson' }, { key: 'lesson', destination: 'sidebar' }) } catch (e) { kbChatToast(kbe('The panel could not open. Open a chat, then start again.', 'Le volet n’a pas pu s’ouvrir. Ouvre un chat, puis recommence.'), 'warn', 6000); return }
          setTimeout(() => { for (const f of [...kbLsWake]) f() }, 0)
          // Another plugin may open its own tab in a chat that was just made, and pass in front: the lesson comes back, unless the person touched something since.
          let touched = false
          const touch = () => { touched = true }
          for (const n of ['pointerdown', 'keydown']) window.addEventListener(n, touch, { capture: true })
          for (const ms of [400, 1000, 2000, 3500]) setTimeout(() => {
            const seat = document.querySelector('.kbls')
            if (!touched && seat !== null && seat.offsetParent === null) { try { pane.openContent(KB_LS_KIND, { id: 'lesson' }, { key: 'lesson', destination: 'sidebar' }) } catch (e) { /* the tab stays one click away */ } }
            if (ms === 3500) for (const n of ['pointerdown', 'keydown']) window.removeEventListener(n, touch, { capture: true })
          }, ms)
        }
        setTimeout(open, 200)
      }
      window.addEventListener('kb-learn-app', learn)
      offs.push(() => window.removeEventListener('kb-learn-app', learn))
      return () => { for (const off of offs) { try { if (typeof off === 'function') off() } catch (e) { /* gone */ } } }
    }, 'kybernos: app lesson')
    ctx.effect(() => styles.insert(`
.kbls{position:absolute;inset:0;display:flex;flex-direction:column;min-width:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}
.kbls [hidden]{display:none!important}
.kbls-head{display:flex;align-items:center;gap:8px;flex:none;height:40px;padding:0 6px 0 12px;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.kbls-head span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbls-head small{flex:none;font-size:12px}
.kbls-page{position:relative;flex:1;min-height:0}
.kbls-page[data-rec="true"]{box-shadow:inset 0 0 0 2px var(--dsw-alias-state-error-primary)}
.kbls-page[data-rec="true"] .kblv-screen{inset:2px}
.kbls-dock{display:flex;flex-direction:column;gap:10px;flex:none;max-height:55%;overflow:auto;padding:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbls-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbls-bar>span{display:flex;align-items:center;gap:7px;flex:1 1 200px;min-width:0}
.kbls-bar>span i{flex:none;width:9px;height:9px;border-radius:50%;background:var(--dsw-alias-label-tertiary)}
.kbls-bar>span.on i{background:var(--dsw-alias-state-error-primary)}
.kbls-bar>span small{color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}
.kbls-in{flex:1 1 200px;min-width:0;width:100%;height:34px;box-sizing:border-box;padding:0 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:transparent;color:inherit;font:inherit}
.kbls-in:focus{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-1px}
.kbls-hint{margin:0;color:var(--dsw-alias-label-secondary);line-height:1.5}
.kbls-steps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px}
.kbls-steps li{display:flex;align-items:center;gap:8px;min-width:0}
.kbls-steps span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbls-steps em{font-style:normal;color:var(--dsw-alias-label-secondary)}
.kbls-steps em::before{content:" : "}
.kbls-held{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--dsw-alias-state-warn-primary);border-radius:12px}
.kbls-held>div{display:flex;flex-wrap:wrap;gap:8px}
.kbls-note{padding:9px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;line-height:1.5}
.kbls-note.ok{border-color:var(--dsw-alias-state-success-primary)}
.kbls-note.warn{border-color:var(--dsw-alias-state-warn-primary)}
.kbls-note.bad{border-color:var(--dsw-alias-state-error-primary)}
.kbls>.kbls-note{margin:0 12px 12px}
.kbls-chips{display:flex;flex-wrap:wrap;gap:6px}
.kbls-chips button{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:3px 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.kbls-chips button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbls-chips button[aria-pressed="false"]{color:var(--dsw-alias-label-secondary);text-decoration:line-through}
.kbls-review{display:flex;flex-direction:column;flex:1;min-height:0}
.kbls-review>div:first-child{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:20px;padding:18px 16px}
.kbls-review h3{margin:0 0 8px;font-size:13.5px;font-weight:600}
.kbls-review section>.kbls-hint{margin-bottom:8px}
.kbls-field{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kbls-field>span{flex:1 1 140px;min-width:0;overflow-wrap:anywhere}
.kbls-field small{display:block;color:var(--dsw-alias-label-secondary);font-size:12px}
.kbls-field>.kbls-in{flex-basis:100%}
.kbls-seg{display:inline-flex;overflow:hidden;border:1px solid var(--dsw-alias-border-l2);border-radius:9px}
.kbls-seg button{height:30px;padding:0 11px;border:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer}
.kbls-seg button[aria-pressed="true"]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600}
.kbls-foot{display:flex;flex-wrap:wrap;gap:8px;flex:none;padding:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbls-foot i{flex:1}
.kbls-link{align-self:flex-start;padding:0;border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;text-decoration:underline;cursor:pointer}
.kbls-scroll{overflow:auto}
.kbls-scroll p{margin:6px 0 0;color:var(--dsw-alias-label-secondary)}
.kbls-table{width:100%;border-collapse:collapse;font-size:12.5px}
.kbls-table th,.kbls-table td{padding:6px 10px 6px 0;border-bottom:1px solid var(--dsw-alias-border-l1);text-align:left;white-space:nowrap}
.kbls-table th{font-weight:500;color:var(--dsw-alias-label-secondary)}
.kbls-text{margin:0;max-height:220px;overflow:auto;white-space:pre-wrap;font:inherit;line-height:1.5}
.kbls .kblv-btn:disabled{opacity:.45;cursor:default}
@media (pointer:coarse){.kbls-chips button,.kbls-seg button,.kbls-in{min-height:40px}}
`), 'kybernos: app lesson styles')
