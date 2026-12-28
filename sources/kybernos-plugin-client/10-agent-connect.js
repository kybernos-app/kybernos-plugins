    // ── Kybernos Connect, as one agent sees it: three figures, then the connections it answers (one agent per connection)
    const KbV9ConnectPage = (p) => {
      const pair = React.useState(null)
      React.useEffect(() => {
        let alive = true
        const c = kbConnectSeam()
        if (c !== null) Promise.resolve(c.list()).then((got) => { if (alive) pair[1]((Array.isArray(got) ? got : []).filter((x) => x !== null && x !== undefined && (typeof x.agent === 'string' && x.agent !== '' ? x.agent : 'kaby') === p.agent).length) }, () => { if (alive) pair[1](null) })
        return () => { alive = false }
      }, [p.agent])
      const kpi = (label, value, soon, key) => h('div', { key: key, className: 'kpi', 'data-kb': 'agent-connect-kpi' }, h('span', { className: 'sub' }, label), h('strong', null, value), (soon ? kbV9Soon() : null))
      return h('div', { className: 'kb8-sp', 'data-kb': 'agent-connect-page', 'data-agent': p.agent },
        kbV9Head('Kybernos Connect', p.agent === 'kaby' ? kbe('Kaby answers every connection no other agent holds.', 'Kaby répond sur chaque connexion qu’aucun autre agent ne tient.') : kbe('The connections {n} answers. One agent per connection.', 'Les connexions auxquelles {n} répond. Un agent par connexion.').replace('{n}', p.name),
          [kbV9Btn(kbe('Add a connection', 'Ajouter une connexion'), () => { const c = kbConnectSeam(); if (c !== null && typeof c.add === 'function') c.add(p.agent); kbOpenSettingsPage(['kybernos-kyber']) }, 'primary', 'plus', 'agent-connect-add', { key: 'a' }), kbV9Btn(kbe('Open Kybernos Connect', 'Ouvrir Kybernos Connect'), () => kbOpenSettingsPage(['kybernos-kyber']), 'outline', 'externalLink', 'agent-connect-open', { key: 'o' })]),
        h('div', { className: 'kpis three' }, kpi(kbe('Connections', 'Connexions'), pair[0] === null ? '—' : String(pair[0]), false, 'c'), kpi(kbe('Messages answered · 7 days', 'Messages répondus · 7 jours'), '—', true, 'm'), kpi(kbe('Calls · 7 days', 'Appels · 7 jours'), '—', true, 'k')),
        kbV9Card(kbe('Connections', 'Connexions'), null, h(KbMessaging, { agent: p.agent }), null, 'list', 'agent-connect-list'),
        h('div', { className: 'c4', 'data-kb': 'agent-connect-rules' }, h('div', { className: 'kv', style: { gridTemplateColumns: '90px 1fr' } },
          h('dt', null, kbe('It does', 'Il fait')), h('dd', null, kbe('{n} answers there, even with this computer off for account connections. Linked apps share one conversation and one memory.', '{n} y répond, même avec cet ordinateur éteint pour les connexions du compte. Les apps liées partagent une conversation et une mémoire.').replace('{n}', p.name)),
          h('dt', null, kbe('Never', 'Jamais')), h('dd', null, kbe('A messaging app never controls this computer: {n} asks for your OK first.', 'Une app de messagerie ne pilote jamais cet ordinateur : {n} te demande d’abord ton accord.').replace('{n}', p.name)))))
    }

    // ── Overview: the agent in one card, then a tile per page, then its latest conversations
    // Props: `agent` (its id in the CRM and Kybernos Connect), `callAgent` (its id at the Calls plugin), `name`, `kind` ('kaby' | 'one' | 'team'),
    // `kindWord`, `faces` [{ name, url }], `values` { tile id: text }, `onGo(id)`, `onCall()`, `second` [label, run] or null, `banner`, `quality`.
    const KB_V9_TILES = [['members', 'users'], ['workflows', 'zap'], ['vface', 'mic'], ['calls', 'phone'], ['connect', 'send'], ['widget', 'globe'], ['model', 'cpu'], ['where', 'monitor'], ['permissions', 'shield'], ['wake', 'alarmClock'], ['quality', 'target'], ['conversations', 'messageCircle']]
    const KbV9Overview = (p) => {
      const pair = React.useState({ acts: null, contacts: {}, conns: null, approval: undefined })
      const st = pair[0]
      const c = kbUseAgentCalls(p.callAgent)
      const q = (p.quality !== null && typeof p.quality === 'object') ? p.quality : null
      React.useEffect(() => {
        let alive = true
        fetch('/kybernos/crm/data?sync=0', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
          if (!alive || d === null) return
          const data = d.data !== undefined ? d.data : d
          const contacts = {}
          for (const x of (Array.isArray(data.contacts) ? data.contacts : [])) if (x !== null && x !== undefined && typeof x.id === 'string') contacts[x.id] = x
          const mine = (Array.isArray(data.activities) ? data.activities : []).filter((x) => x !== null && x !== undefined && x.agentId === p.agent)
          pair[1]((o) => Object.assign({}, o, { acts: mine, contacts: contacts }))
        }).catch(() => { if (alive) pair[1]((o) => Object.assign({}, o, { acts: [] })) })
        const k = kbConnectSeam()
        if (k !== null) Promise.resolve(k.list()).then((got) => { if (alive) pair[1]((o) => Object.assign({}, o, { conns: (Array.isArray(got) ? got : []).filter((x) => x !== null && x !== undefined && (typeof x.agent === 'string' && x.agent !== '' ? x.agent : 'kaby') === p.agent).length })) }, () => null)
        if (q !== null && typeof host !== 'undefined' && host !== null && typeof host.call === 'function') {
          Promise.resolve(host.call('kybers/quality', { kyberId: q.kyberId, rootId: q.rootId, sessionId: q.sessionId, days: 30 })).then((r) => {
            const kp = (r !== null && r !== undefined && r.ok === true && r.kpis !== null && r.kpis !== undefined) ? r.kpis : null
            if (alive) pair[1]((o) => Object.assign({}, o, { approval: (kp !== null && kp.approbation !== undefined && typeof kp.approbation.pct === 'number') ? kp.approbation.pct : null }))
          }, () => { if (alive) pair[1]((o) => Object.assign({}, o, { approval: null })) })
        }
        return () => { alive = false }
      }, [p.agent])
      const calls = c.data !== null ? kbV9Calls(c.data, p.callAgent) : null
      const acts = Array.isArray(st.acts) ? st.acts.slice().sort((a, b) => String(b.time || b.at || '').localeCompare(String(a.time || a.at || ''))) : null
      const vals = Object.assign({
        calls: calls === null ? '—' : kbe('{n} of {t} channels allowed', '{n} sur {t} canaux autorisés').replace('{n}', String(calls.on)).replace('{t}', String(calls.rows.length)),
        connect: st.conns === null ? kbe('Kybernos Connect not here', 'Kybernos Connect absent') : kbPlural(st.conns, 'connection'),
        widget: kbe('Not on a website yet', 'Pas encore sur un site'),
        quality: st.approval === undefined ? kbe('Not measured yet', 'Pas encore mesurée') : (st.approval === null ? kbe('Not measured yet', 'Pas encore mesurée') : kbe('{p} % approval', '{p} % d’approbation').replace('{p}', String(st.approval))),
        conversations: acts === null ? '—' : (acts.length === 0 ? kbe('None yet', 'Aucune pour l’instant') : kbe('{t} in the CRM · {n} to handle', '{t} dans le CRM · {n} à traiter').replace('{t}', String(acts.length)).replace('{n}', String(acts.filter((x) => x.unhandled === true).length)))
      }, p.values || {})
      const voice = typeof p.voice === 'string' && p.voice !== '' ? p.voice : kbe('the app voice', 'la voix de l’app')
      const sub = [p.kindWord, kbe('voice {v}', 'voix {v}').replace('{v}', voice), (calls !== null ? kbPlural(calls.on, kbe('call channel allowed', 'canal d’appel autorisé'), kbe('call channels allowed', 'canaux d’appel autorisés')) : null), (st.conns !== null ? kbPlural(st.conns, 'connection') : null)].filter((x) => typeof x === 'string' && x !== '').join(' · ')
      const faces = Array.isArray(p.faces) ? p.faces : []
      const tile = (t) => h('button', { type: 'button', key: t[0], className: 'tilecard', 'data-kb': 'agent-overview-tile', 'data-go': t[0], onClick: () => p.onGo(t[0]) },
        h('span', { className: 'h' }, Icon(t[1]), h('span', { className: 'grow' }, kbV9Word(t[0])), Icon('chevronRight', 14)),
        h('span', { className: 'v' },
          (t[0] === 'members' && faces.length > 1 ? h('span', { className: 'fs' }, faces.slice(0, 5).map((f, i) => h(React.Fragment, { key: i }, kbV9Face(f.name, f.url, 20)))) : null),
          (t[0] === 'calls' && calls !== null && calls.same ? h('span', { className: 'pill ok' }, h('span', { className: 'd' }), kbe('Linked', 'Lié')) : null),
          h('span', null, vals[t[0]] !== undefined ? vals[t[0]] : '—')))
      const kindIcon = { call: 'phone', sms: 'messageSquare', email: 'mail', note: 'fileText', task: 'check' }
      // The mockup v9's markup: `.hero9` (picture, name, one line, two buttons), `.ov9` tiles, then `.sec` with the latest conversations.
      return h('div', { className: 'kb8-sp kb9v-ov', 'data-kb': 'agent-overview', 'data-agent': p.agent },
        h('div', { className: 'hero9', 'data-kb': 'agent-overview-hero' },
          (faces.length > 1 ? h('span', { className: 'hero9p team' }, faces.slice(0, 3).map((f, i) => h(React.Fragment, { key: i }, kbV9Face(f.name, f.url, 45))))
            : h('span', { className: 'hero9p' }, (p.pic !== undefined && p.pic !== null ? p.pic : kbV9Face(p.name, faces.length === 1 ? faces[0].url : '', 96)))),
          h('div', { className: 'grow' }, h('strong', { className: 'h9' }, p.name), h('span', { className: 'sub' }, sub),
            h('div', { className: 'chips', style: { marginTop: '10px' } },
              kbV9Btn(kbe('Call me to test', 'Appelle-moi pour tester'), p.onCall, 'primary', 'phoneCall', 'agent-overview-call'),
              (p.second !== undefined && p.second !== null ? kbV9Btn(p.second[0], p.second[1], 'outline', p.second[2] || null, 'agent-overview-second') : null)))),
        h('div', { className: 'ov9' }, KB_V9_TILES.map(tile)),
        h('div', { className: 'sec', style: { marginTop: '16px' }, 'data-kb': 'agent-overview-convs' },
          h('div', { className: 'row', style: { marginBottom: '8px' } }, h('h3', { className: 'grow', style: { margin: 0 } }, kbe('Latest conversations', 'Dernières conversations')), h('button', { type: 'button', className: 'link', 'data-kb': 'agent-overview-convs-all', onClick: () => p.onGo('conversations') }, kbe('See all', 'Tout voir'))),
          (acts === null ? h('p', { className: 'fine' }, kbe('Reading the CRM…', 'Lecture du CRM…'))
            : h('div', { className: 'list' }, (acts.length === 0 ? [h('div', { key: 'none', className: 'it', 'data-kb': 'agent-overview-convs-empty' }, h('span', { className: 'ic' }, Icon('messageCircle')), h('span', { className: 'ttx' }, h('span', { className: 'sub' }, kbe('No conversation filed under {n} in the CRM yet.', 'Aucune conversation rangée sous {n} dans le CRM pour l’instant.').replace('{n}', p.name))))]
              : acts.slice(0, 4).map((a, i) => {
                const who = typeof a.contactId === 'string' && st.contacts[a.contactId] !== undefined ? String(st.contacts[a.contactId].name || st.contacts[a.contactId].displayName || '') : ''
                const what = String(a.subject || a.body || '').replace(/\s+/g, ' ').trim()
                const when = (() => { const ms = Date.parse(String(a.time || a.at || '')); return Number.isFinite(ms) ? kbRunAgo(ms, Date.now(), kbLocaleTag()) : '' })()
                return h('button', { type: 'button', key: String(a.id || i), className: 'it', 'data-kb': 'agent-overview-conv', onClick: () => p.onGo('conversations') },
                  h('span', { className: 'ic' }, Icon(kindIcon[a.type] || 'messageCircle')),
                  h('span', { className: 'ttx' }, h('strong', null, who !== '' ? who : kbe('Someone', 'Quelqu’un')), h('span', { className: 'sub' }, what.length > 90 ? what.slice(0, 87) + '…' : what)),
                  h('span', { className: 'end' }, (a.unhandled === true ? h('span', { className: 'chip ask' }, kbe('To confirm', 'À confirmer')) : null), when))
              }))))))
    }

    // ── Members and Workflows of an agent that is one member (Kaby, or an agent of one role)
    // Props: `name`, `pic`, `job`, `model`, `kaby`, `onAdd`, `onTeam`, `onModel`, `workers` (Kaby: the external workers it may hand work to).
    const KbV9OneMembers = (p) => h('div', { className: 'kb8-sp', 'data-kb': 'agent-members-one' },
      kbV9Head(kbV9Word('members'), p.kaby === true ? kbe('Kaby is one member. It can hand coding work to external workers.', 'Kaby est un seul membre. Il peut passer du travail de code à des workers externes.') : kbe('One member today. Add a member and it becomes a team.', 'Un membre aujourd’hui. Ajoute un membre et il devient une équipe.'),
        (p.kaby === true ? null : kbV9Btn(kbe('Add a member', 'Ajouter un membre'), p.onAdd, 'primary', 'userPlus', 'agent-members-add'))),
      h('section', { className: 'c4 hero9', 'data-kb': 'agent-member-card' },
        p.pic, h('span', { className: 'grow' }, h('strong', null, p.name), h('span', { className: 'sub kb9v-block' }, p.job || ''),
          h('span', { className: 'row', style: { marginTop: '6px' } }, h('span', { className: 'chip' }, Icon('cpu', 12), p.model || kbe('no model', 'aucun modèle')))),
        (typeof p.onOpen === 'function' ? kbV9Btn(kbe('Open', 'Ouvrir'), p.onOpen, 'outline', null, 'agent-member-open') : null)),
      (p.kaby === true ? kbV9Card(kbe('External workers', 'Workers externes'), kbe('Kaby can delegate a coding task to these, with your OK.', 'Kaby peut confier une tâche de code à ceux-ci, avec ton accord.'),
        h('div', { className: 'row wrap4' }, (Array.isArray(p.workers) && p.workers.length > 0 ? p.workers.map((w) => h('span', { key: w.id, className: 'chip' }, Icon('cpu', 12), w.label)) : h('span', { className: 'sub' }, kbe('None yet.', 'Aucun pour l’instant.'))),
          h('span', { className: 'grow' }), kbV9Btn(kbe('AI Providers and Models', 'Fournisseur IA et modèles'), () => kbOpenSettingsPage(['kybernos-models']), 'ghost', null, 'agent-members-workers')), null, 'wk', 'agent-members-workers-card') : null))
    const KbV9OneWorkflows = (p) => h('div', { className: 'kb8-sp', 'data-kb': 'agent-workflows-one' },
      kbV9Head(kbV9Word('workflows'), kbe('How the members hand work to each other.', 'Comment les membres se passent le travail.')),
      h('section', { className: 'c4', 'data-kb': 'agent-workflows-one-card' },
        h('div', { className: 'row', style: { alignItems: 'flex-start', gap: '14px' } }, p.pic || null,
          h('div', { className: 'grow' },
            h('strong', { className: 'kb9v-block' }, kbe('One member: every request goes straight to {n}', 'Un membre : chaque demande va droit à {n}').replace('{n}', p.name)),
            h('p', { className: 'sub', style: { margin: '6px 0 10px' } }, kbe('A workflow needs two members or more (qualify, then answer; draft, then check). ', 'Un workflow demande deux membres ou plus (qualifier, puis répondre ; rédiger, puis vérifier). ') + (p.kaby === true ? kbe('Kaby stays one member: build a team and Kaby hands it the requests that match.', 'Kaby reste un seul membre : crée une équipe et Kaby lui passe les demandes qui lui correspondent.') : kbe('Add a member and this page gets its canvas.', 'Ajoute un membre et cette page reçoit son canevas.'))),
            h('div', { className: 'chips' },
              (p.kaby === true ? kbV9Btn(kbe('Create a team', 'Créer une équipe'), p.onTeam, 'primary', 'users', 'agent-workflows-team') : kbV9Btn(kbe('Add a member', 'Ajouter un membre'), p.onAdd, 'primary', 'userPlus', 'agent-workflows-add')),
              kbV9Btn(kbe('Propose with Kaby', 'Proposer avec Kaby'), () => kbStartChatText(kbe('Propose a workflow for ' + p.name + ': ', 'Propose un workflow pour ' + p.name + ' : ')), 'outline', 'sparkles', 'agent-workflows-kaby'))))),
      (p.kaby === true ? kbV9Card(kbe('Hand-over to teams', 'Passage aux équipes'), kbe('When a request matches a team, Kaby passes it on and stays in the loop.', 'Quand une demande correspond à une équipe, Kaby la lui passe et reste dans la boucle.'),
        h('div', { className: 'list' }, (Array.isArray(p.teams) && p.teams.length > 0 ? p.teams.map((t) => h('div', { key: t.id, className: 'it', 'data-kb': 'agent-workflows-team-row' }, h('span', { className: 'ic' }, Icon('users', 15)), h('span', { className: 'grow' }, h('strong', null, t.name), h('span', { className: 'sub kb9v-block' }, t.sub || '')), h('span', { className: 'chip ok' }, kbe('on', 'actif')))) : h('p', { className: 'fine' }, kbe('No team yet.', 'Aucune équipe pour l’instant.')))), null, 'hand', 'agent-workflows-handover') : null))

    // ── Who speaks in a team's calls: one member's voice and face; the choice is kept by the Calls plugin under the team
    const kbV9TeamCallsKey = (kyberId) => 'team:' + String(kyberId)
    const KbV9WhoSpeaks = (p) => {
      const c = kbUseAgentCalls(kbV9TeamCallsKey(p.kyberId))
      const own = (c.data !== null && c.data.settings !== undefined && c.data.settings.agents !== undefined && c.data.settings.agents !== null) ? (c.data.settings.agents[kbV9TeamCallsKey(p.kyberId)] || {}) : {}
      const cur = typeof own.speaker === 'string' && p.roles.some((r) => r.id === own.speaker) ? own.speaker : (p.roles[0] !== undefined ? p.roles[0].id : '')
      React.useEffect(() => { if (typeof p.onSpeaker === 'function') p.onSpeaker(cur) }, [cur])
      return kbV9Card(null, null, kbV9Row(kbe('Who speaks', 'Qui parle'), h('div', null,
        h('div', { className: 'row wrap4', role: 'radiogroup', 'aria-label': kbe('Who speaks', 'Qui parle') }, p.roles.map((r) => h('button', { type: 'button', key: r.id, role: 'radio', 'aria-checked': String(r.id === cur), className: 'chip lg' + (r.id === cur ? ' on' : ''), 'data-kb': 'agent-vface-speaker', 'data-role': r.id, disabled: c.busy || c.missing, onClick: () => { if (r.id !== cur) c.save({ speaker: r.id }) } }, kbV9Face(r.name, r.url, 22), r.name))),
        h('p', { className: 'sub', style: { margin: '8px 0 0' } }, kbe('On a call the team speaks with one voice. Each member keeps its own voice for meetings (Members › Voice).', 'En appel l’équipe parle d’une seule voix. Chaque membre garde sa voix pour les réunions (Membres › Voix).'))), 'who'), null, 'who', 'agent-vface-who')
    }

    // The member who speaks for a team (its calls, its voice and its face), read from the Calls plugin; the first member until one is chosen.
    const KbV9WithSpeaker = (p) => {
      const c = kbUseAgentCalls(kbV9TeamCallsKey(p.kyberId))
      const all = (c.data !== null && c.data.settings !== undefined && c.data.settings.agents !== undefined && c.data.settings.agents !== null) ? c.data.settings.agents : {}
      const own = all[kbV9TeamCallsKey(p.kyberId)] || {}
      const sp = typeof own.speaker === 'string' && p.roles.some((r) => r.id === own.speaker) ? own.speaker : (p.roles[0] !== undefined ? p.roles[0].id : '')
      return p.render(sp)
    }
    // ── Pages a team takes from Kaby's own settings, or that have no setting behind them yet
    const KbV9TeamWhere = (p) => h('div', { className: 'kb8-sp', 'data-kb': 'agent-where-team' },
      kbV9Head(kbV9Word('where'), kbe('Where the team runs its turns.', 'Où l’équipe fait tourner ses tours.')),
      (p.Panel !== null ? h('div', { className: 'kb8-kaby-parts' }, h(p.Panel, { section: 'where' })) : kbKabyNote(kbe('This setting comes with the “Kaby, yours” plugin, which is not running here.', 'Ce réglage vient avec le plugin « Kaby, à toi », qui ne tourne pas ici.'))))
    const KB_V9_RULES = () => [
      ['answer', 'fileText', kbe('Answer questions', 'Répondre aux questions'), kbe('with your documents', 'avec tes documents'), 'yes'],
      ['book', 'calendar', kbe('Book an appointment', 'Prendre un rendez-vous'), kbe('in your calendar, free slots only', 'dans ton agenda, créneaux libres seulement'), 'ask'],
      ['sms', 'messageSquare', kbe('Send a summary text', 'Envoyer un SMS de résumé'), kbe('to the caller, never to another number', 'à l’appelant, jamais à un autre numéro'), 'yes'],
      ['transfer', 'phone', kbe('Transfer the call to you', 'Te transférer l’appel'), kbe('if the caller asks, during your hours', 'si l’appelant le demande, pendant tes horaires'), 'ask'],
      ['file', 'user', kbe('Discuss a customer file', 'Parler d’un dossier client'), kbe('only with the person themselves, after an SMS code', 'seulement avec la personne elle-même, après un code SMS'), 'no'],
      ['price', 'fileText', kbe('Give a firm price', 'Donner un prix ferme'), kbe('otherwise it says you will call back and notes it for you', 'sinon il dit que tu rappelleras et le note pour toi'), 'no']]
    // What the person lets this agent do, applied before each of its actions by kybernos-cloud (agent-limits.mjs): a pause, nine rules and a monthly budget. Only this page writes them.
    const KB_V9_LIMITS = () => [
      ['send', 'send', kbe('Send or publish', 'Envoyer ou publier'), kbe('an e-mail, a message, a post, a page', 'un e-mail, un message, une publication, une page')],
      ['pay', 'store', kbe('Spend money', 'Dépenser de l’argent'), kbe('a payment, a refund, a picture or a video made', 'un paiement, un remboursement, une image ou une vidéo créée')],
      ['remove', 'trash', kbe('Delete', 'Supprimer'), kbe('something in an app', 'quelque chose dans une app')],
      ['change', 'pencil', kbe('Change something in an app', 'Modifier quelque chose dans une app'), kbe('a product, a page, an appointment', 'un produit, une page, un rendez-vous')],
      ['files', 'fileText', kbe('Change files on this computer', 'Modifier des fichiers sur cet ordinateur'), kbe('create or edit one', 'en créer ou en changer un')],
      ['commands', 'terminal', kbe('Run commands', 'Lancer des commandes'), kbe('a command can do everything else: say no here too for a firm no', 'une commande peut faire tout le reste : pour un vrai non, dis non ici aussi')],
      ['web', 'globe', kbe('Use the web', 'Aller sur le web'), kbe('search, open and fill in pages', 'chercher, ouvrir et remplir des pages')],
      ['screen', 'monitor', kbe('Use the screen', 'Utiliser l’écran'), kbe('click and type in your apps, or on your phone', 'cliquer et écrire dans tes apps, ou sur ton téléphone')],
      ['machine', 'cloud', kbe('Use a cloud computer', 'Utiliser un ordinateur cloud'), kbe('or a GPU', 'ou un GPU')]]
    const KbV9Limits = (p) => {
      const [got, setGot] = React.useState(null)
      const [typed, setTyped] = React.useState(null)
      const [bad, setBad] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const take = (r) => { if (r !== null && typeof r === 'object' && r.ok === true && r.agents !== null && typeof r.agents === 'object') { setGot(r); setBad(''); return true } return false }
      const read = () => fetch('/kybernos-cloud/agent-limits', { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((r) => { if (!take(r)) setBad('read') }).catch(() => setBad('read'))
      React.useEffect(() => { read() }, [p.id])
      const send = (change) => {
        if (busy) return
        setBusy(true)
        fetch('/kybernos-cloud/agent-limits/set', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ id: p.id }, change)) })
          .then((r) => r.json()).then((r) => { if (take(r)) setTyped(null); else setBad('save') }).catch(() => setBad('save')).then(() => setBusy(false))
      }
      if (got === null) return h('p', { className: 'fine', role: 'status', 'data-kb': 'agent-limits' }, bad === '' ? kbe('Reading its rules…', 'Lecture de ses règles…') : kbe('Its rules could not be read.', 'Ses règles n’ont pas pu être lues.'), (bad === '' ? null : kbV9Btn(kbe('Try again', 'Réessayer'), read, 'outline', 'refresh', 'agent-limits-retry')))
      const l = got.agents[p.id] || {}
      const paused = l.paused !== undefined
      const spent = l.spent || { usd: 0, unpriced: 0 }
      const money = (n) => '$' + Number(n || 0).toFixed(2)
      const saveBudget = () => {
        if (typed === null) return
        const n = Number(String(typed).replace(',', '.').replace(/[$\s]/g, ''))
        if (String(typed).trim() === '') { if (l.budget === undefined) setTyped(null); else send({ budget: null }) } else if (Number.isFinite(n) && n > 0) send({ budget: { usd: n, then: l.budget ? l.budget.then : 'stop' } }); else setTyped(null)
      }
      return h('div', { className: 'kb9v-lim', 'data-kb': 'agent-limits' },
        (bad === 'save' ? h('p', { className: 'fine', role: 'alert' }, kbe('Not saved. Try again.', 'Pas enregistré. Réessaie.')) : null),
        (got.broken === true ? h('p', { className: 'fine', role: 'alert' }, kbe('The file of the rules cannot be read: until it is repaired, your agents do nothing.', 'Le fichier des règles est illisible : tant qu’il n’est pas réparé, tes agents ne font rien.')) : null),
        h('div', { className: 'list' }, h('div', { className: 'it' }, h('span', { className: 'ic' }, Icon(paused ? 'pause' : 'play', 15)),
          h('span', { className: 'ttx' }, h('strong', null, paused ? kbe('Paused', 'En pause') : l.manager === null ? kbe('No human manager', 'Pas de responsable humain') : kbe('At work', 'Au travail')), h('span', { className: 'sub' }, paused ? kbe('It starts nothing and answers nobody.', 'Il ne démarre rien et ne répond à personne.') : l.manager === null ? kbe('It does nothing until you choose one in the AI Agents list.', 'Il ne fait rien tant que tu n’en choisis pas un dans la liste Agents IA.') : kbe('A pause stops at once what it is doing.', 'Une pause arrête tout de suite ce qu’il fait.'))),
          kbV9Btn(paused ? kbe('Start again', 'Relancer') : kbe('Pause', 'Mettre en pause'), () => send({ paused: !paused }), 'outline', paused ? 'play' : 'pause', 'agent-limits-pause', { disabled: busy }))),
        h('div', { className: 'h9s', 'data-kb': 'agent-permissions-can' }, Icon('listBullets', 13), kbe('What it can do', 'Ce qu’il peut faire')),
        h('div', { className: 'list' }, KB_V9_LIMITS().map((r) => h('div', { key: r[0], className: 'it', 'data-kb': 'agent-limit-rule' }, h('span', { className: 'ic' }, Icon(r[1], 15)), h('span', { className: 'ttx' }, h('strong', null, r[2]), h('span', { className: 'sub' }, r[3])),
          kbV9Seg([['yes', kbe('Yes', 'Oui')], ['ask', kbe('Asks you', 'Te demande')], ['no', kbe('No', 'Non')]], (l.rules && l.rules[r[0]]) || 'yes', (v) => send({ rules: { [r[0]]: v } }), r[2], 'agent-limit-seg', busy, 'yes')))),
        h('p', { className: 'fine' }, kbe('“Yes” keeps the usual questions of the chat. “Asks you” shows a card in the chat, or waits in To approve when the chat never asks.', '« Oui » garde les questions habituelles du chat. « Te demande » montre une carte dans le chat, ou attend dans À valider quand le chat ne demande jamais.')),
        h('div', { className: 'h9s', 'data-kb': 'agent-limits-budget' }, Icon('chart', 13), kbe('Budget for the month', 'Budget du mois')),
        h('div', { className: 'list' },
          h('div', { className: 'it' }, h('span', { className: 'ttx' }, h('strong', null, kbe('At most', 'Au maximum')), h('span', { className: 'sub' }, kbe('{x} spent this month', '{x} dépensés ce mois-ci').replace('{x}', money(spent.usd)) + (spent.unpriced > 0 ? kbe(', plus models without a known price', ', plus des modèles sans prix connu') : ''))),
            h('input', { className: 'kb9v-num', inputMode: 'decimal', style: { width: '110px' }, 'aria-label': kbe('Budget for the month, in dollars', 'Budget du mois, en dollars'), 'data-kb': 'agent-limits-usd', placeholder: kbe('No limit', 'Sans limite'), disabled: busy,
              value: typed !== null ? typed : (l.budget ? '$' + l.budget.usd : ''), onChange: (ev) => setTyped(ev.target.value), onBlur: saveBudget, onKeyDown: (ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); if (ev.key === 'Escape') setTyped(null) } })),
          (l.budget ? h('div', { className: 'it' }, h('span', { className: 'ttx' }, h('strong', null, kbe('When it is spent', 'Quand il est dépensé')), h('span', { className: 'sub' }, l.over === true ? kbe('Spent', 'Dépensé') : kbe('One yes gives it a quarter more', 'Un oui lui donne un quart de plus'))),
            kbV9Seg([['stop', kbe('It stops', 'Il s’arrête')], ['ask', kbe('Asks you', 'Te demande')]], l.budget.then, (v) => send({ budget: { usd: l.budget.usd, then: v } }), kbe('When it is spent', 'Quand il est dépensé'), 'agent-limits-then', busy)) : null)))
    }
    // Mockup v9: three sections under small headings (`.h9s`). The limits are real (KbV9Limits); what it says to the people who call and who can reach it are not applied yet, so they show « Coming soon ».
    const KbV9TeamPermissions = (p) => h('div', { 'data-kb': 'agent-permissions-team' },
      kbV9Head(kbV9Word('permissions'), kbe('What {n} may do, who can reach it, and what it may do on this computer.', 'Ce que {n} peut faire, qui peut le joindre, et ce qu’il peut faire sur cet ordinateur.').replace('{n}', p.name)),
      h(KbV9Limits, { id: p.id }),
      h('div', { className: 'h9s', 'data-kb': 'agent-permissions-call' }, Icon('phone', 13), kbe('With the people who call or write', 'Avec les personnes qui appellent ou écrivent'), kbV9Soon()),
      h('div', { className: 'list' }, KB_V9_RULES().map((r) => h('div', { key: r[0], className: 'it', 'data-kb': 'agent-permission-rule' }, h('span', { className: 'ic' }, Icon(r[1], 15)), h('span', { className: 'ttx' }, h('strong', null, r[2]), h('span', { className: 'sub' }, r[3])),
        kbV9Seg([['yes', kbe('Yes', 'Oui')], ['ask', kbe('Asks you', 'Te demande')], ['no', kbe('No', 'Non')]], r[4], null, r[2], 'agent-permission-seg', true, 'yes')))),
      h('p', { className: 'fine' }, kbe('Not applied yet. “Asks you”: it notifies you on your phone, you approve in one tap, then it confirms to the person.', 'Pas encore appliqué. « Te demande » : il te prévient sur ton téléphone, tu approuves d’un geste, puis il confirme à la personne.')),
      h('div', { className: 'h9s', 'data-kb': 'agent-permissions-who' }, Icon('shield', 13), kbe('Who can reach it', 'Qui peut le joindre'), kbV9Soon()),
      h('div', { className: 'list' }, h('div', { className: 'it' }, h('span', { className: 'ic' }, Icon('user', 15)), h('span', { className: 'ttx' }, h('strong', null, kbe('Unknown callers', 'Appelants inconnus')), h('span', { className: 'sub' }, kbe('Who may call or write without being one of your contacts.', 'Qui peut appeler ou écrire sans être un de tes contacts.'))),
        kbV9Seg([['all', kbe('Everyone', 'Tout le monde')], ['contacts', kbe('My contacts', 'Mes contacts')]], 'all', null, kbe('Unknown callers', 'Appelants inconnus'), 'agent-permission-who', true))),
      h('div', { className: 'h9s', 'data-kb': 'agent-permissions-pc' }, Icon('monitor', 13), kbe('On this computer', 'Sur cet ordinateur')),
      kbV9Card(null, null, h('div', { className: 'row' }, h('span', { className: 'grow sub' }, kbe('Kaby’s mandate: what any agent may do here. Set once, on Kaby’s Permissions page.', 'Le mandat de Kaby : ce que tout agent peut faire ici. Réglé une fois, sur la page Autorisations de Kaby.')), kbV9Btn(kbe('Open Kaby’s permissions', 'Ouvrir les autorisations de Kaby'), () => { try { window.__KB_OPEN__.kaby('permissions') } catch (e) { /* no sheet */ } }, 'outline', 'shield', 'agent-permissions-kaby')), null, 'pc'))
    const KbV9TeamWake = (p) => {
      const ask = kbe('Take the two oldest open points of todo.md. Work only with what may be done without asking. Tick only what is finished. Never send, publish, pay, install, schedule or switch anything on. End with one short message.', 'Prends les deux points ouverts les plus anciens de todo.md. Ne fais que ce qui peut se faire sans demander. Ne coche que ce qui est fini. N’envoie, ne publie, ne paie, n’installe, ne planifie et n’allume rien. Termine par un message court.')
      return h('div', { className: 'kb8-sp', 'data-kb': 'agent-wake-team' },
        kbV9Head(kbV9Word('wake'), kbe('{n} wakes by itself through an ordinary automation. Nothing here is signed or kept.', '{n} se réveille de lui-même grâce à une automatisation ordinaire. Rien n’est signé ni gardé ici.').replace('{n}', p.name)),
        kbV9Card(kbe('Wake-up of {n}', 'Réveil de {n}').replace('{n}', p.name), kbe('Every 4 hours from 08:00 to 20:00 · 10 minutes at most · stops when you write', 'Toutes les 4 heures de 08:00 à 20:00 · 10 minutes au plus · s’arrête quand tu écris'),
          h('div', { className: 'kb9v-col' },
            kbV9Row(kbe('On', 'Actif'), kbV9Switch(false, null, kbe('Wake-up on', 'Réveil actif'), 'agent-wake-on', true), 'on'),
            h('p', { className: 'kb9v-pre', 'data-kb': 'agent-wake-prompt' }, ask),
            h('div', { className: 'chips' },
              kbV9Btn(kbe('Open the automation', 'Ouvrir l’automatisation'), () => set({ view: 'tasks' }), 'outline', 'alarmClock', 'agent-wake-open'),
              kbV9Btn(kbe('Wake it now', 'Le réveiller maintenant'), () => kbStartChatText(ask), 'outline', 'play', 'agent-wake-now'),
              kbV9Btn(kbe('Open {n}’s chat', 'Ouvrir le chat de {n}').replace('{n}', p.name), () => kbStartChatText(''), 'outline', 'messageCircle', 'agent-wake-chat')),
            h('p', { className: 'fine' }, kbe('A new automation is off until you approve it on the Automations page. Wake-ups do not cover a cloud computer.', 'Une nouvelle automatisation reste éteinte jusqu’à ce que tu l’approuves sur la page Automatisations. Les réveils ne couvrent pas un ordinateur cloud.'))), kbV9Soon(), 'w', 'agent-wake-card'))
    }
    const KbV9TeamInstructions = (p) => h('div', { className: 'kb8-sp', 'data-kb': 'agent-instructions-team' },
      kbV9Head(kbV9Word('instructions'), kbe('What {n} follows in every chat: what it is, how it speaks, what it does and never does. The platform’s rules always come first.', 'Ce que {n} suit dans chaque conversation : ce qu’il est, comment il parle, ce qu’il fait et ne fait jamais. Les règles de la plateforme passent toujours d’abord.').replace('{n}', p.name),
        [kbV9Btn(kbe('Improve with Kaby', 'Améliorer avec Kaby'), () => kbStartChatText(kbe('Improve the instructions of ' + p.name + ': ', 'Améliore les instructions de ' + p.name + ' : ')), 'outline', 'sparkles', 'agent-instructions-kaby', { key: 'k' })]),
      p.editor)
    // The Model page's head: the sliders open Model settings as a dialog over the page (mockup v9), « Probe all » checks every member.
    const kbV9ModelHead = (name, onSettings, onProbe) => kbV9Head(kbV9Word('model'), kbe('The model each member of {n} talks with, and its fallback.', 'Le modèle avec lequel chaque membre de {n} parle, et son secours.').replace('{n}', name),
      [h('button', { type: 'button', key: 's', className: 'kbm-btn kbm-btn-sm kbm-btn-outline kb9v-ib', 'aria-label': kbe('Model settings', 'Réglages des modèles'), title: kbe('Model settings', 'Réglages des modèles'), 'data-kb': 'agent-model-settings', onClick: onSettings }, Icon('sliders', 15)),
        (typeof onProbe === 'function' ? kbV9Btn(kbe('Probe all', 'Tout sonder'), onProbe, 'outline', 'activity', 'agent-model-probe', { key: 'p' }) : null)])

    // ── Kaby's pages of the v9 sheet
    // Kaby's voice as its settings plugin keeps it: the name the Voice & face page shows, and its engine (for the Calls page's fit card).
    const kbV9KabyVoice = () => {
      try {
        const pr = window.__KB_KABY__.profile()
        const v = (pr !== null && pr !== undefined && pr.voice !== null && typeof pr.voice === 'object') ? pr.voice : null
        if (v !== null && v.pick === 'voice' && typeof v.voice === 'string') return { name: typeof v.name === 'string' && v.name !== '' ? v.name : v.voice, engine: typeof v.engine === 'string' ? v.engine : '' }
      } catch (e) { /* the app voice */ }
      return null
    }
    const KbV9KabyOverview = (props) => {
      const pair = React.useState({})
      React.useEffect(() => {
        let alive = true
        const ask = () => {
          let r = null
          try { const k = window.__KB_KABY__; r = k !== undefined && k !== null && typeof k.summary === 'function' ? k.summary() : null } catch (e) { r = null }
          Promise.resolve(r).then((v) => { if (alive) pair[1](v !== null && typeof v === 'object' ? v : {}) }, () => { if (alive) pair[1]({}) })
        }
        ask()
        try { window.addEventListener('kb-kaby-profile', ask) } catch (e) { /* no window */ }
        return () => { alive = false; try { window.removeEventListener('kb-kaby-profile', ask) } catch (e) { /* gone */ } }
      }, [])
      const v = pair[0]
      const dash = (x) => (typeof x === 'string' && x !== '' ? x : '—')
      const voice = kbV9KabyVoice()
      return h(KbV9Overview, {
        agent: 'kaby', callAgent: 'kaby', name: props.name, kind: 'kaby', kindWord: kbe('Default agent', 'Agent par défaut'), pic: props.pic, faces: [], onGo: props.onGo,
        voice: voice !== null ? voice.name : '',
        onCall: () => kbCallTest('kaby', props.name, { voice: kbKabyCallVoice() }),
        second: [kbe('Open the chat', 'Ouvrir le chat'), () => kbStartChatText(''), 'messageCircle'],
        values: {
          members: kbe('1 member · {n}', '1 membre · {n}').replace('{n}', props.name),
          workflows: kbe('Hands over to teams', 'Passe la main aux équipes'),
          vface: voice !== null ? voice.name : kbe('The app voice', 'La voix de l’app'),
          model: kbe('The one picked in the chat', 'Celui choisi dans le chat'),
          where: dash(v.where), permissions: dash(v.permissions), wake: dash(v.wake)
        }
      })
    }
    // Kaby's external workers: the worker CLIs of this computer that are connected (the Workers plugin's state).
    const KbV9KabyMembers = (props) => {
      const pair = React.useState(null)
      React.useEffect(() => {
        let alive = true
        fetch('/kybernos-workers/state', { headers: { accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).then((b) => {
          if (alive) pair[1](b !== null && b !== undefined && b.ok === true && Array.isArray(b.workers) ? b.workers.filter((w) => w !== null && w.connexion === true).map((w) => ({ id: String(w.id), label: String(w.nom || w.id) })) : [])
        }).catch(() => { if (alive) pair[1]([]) })
        return () => { alive = false }
      }, [])
      return h(KbV9OneMembers, { kaby: true, name: props.name, pic: props.pic, job: kbe('Default agent · answers whatever no team holds', 'Agent par défaut · répond à tout ce qu’aucune équipe ne prend'), model: kbe('The one picked in the chat', 'Celui choisi dans le chat'), workers: pair[0] || [], onOpen: props.onOpen })
    }
    const KbV9KabyWorkflows = (props) => {
      const s = useStore()
      const teams = []
      if (s.data !== null && s.data !== undefined) for (const root of s.data.roots || []) for (const k of root.kybers || []) if (k !== null && k !== undefined) teams.push({ id: String(k.id), name: String(k.name || k.id), sub: kbPlural(Array.isArray(k.roles) ? k.roles.length : 0, kbe('member', 'membre'), kbe('members', 'membres')) })
      return h(KbV9OneWorkflows, { kaby: true, name: props.name, pic: props.pic, teams: teams.slice(0, 8), onTeam: () => set({ view: 'gallery' }) })
    }
    const KbV9KabyModel = (props) => {
      const pair = React.useState(false)
      return h('div', { className: 'kb8-sp', 'data-kb': 'agent-model-page' },
        kbV9ModelHead(props.name, () => pair[1](true), null),
        props.body,
        (pair[0] ? h(kbV9Dialog, { title: kbe('Model settings', 'Réglages des modèles'), onClose: () => pair[1](false), hook: 'agent-model-settings-dialog', width: 720 }, props.settings) : null))
    }
    // The parts Kaby's own settings plugin draws (`window.__KB_KABY__.panel()`) as a page of their own; Voice & face and Danger zone are two more (`vface`, `reset`).
    const KB_KABY_PARTS = ['identity', 'where', 'permissions', 'wake']
    // A section of Kaby's sheet that a team's section has no counterpart for: what is true of Kaby there, and where to act, if anywhere.
    const kbKabyNote = (text, action) => h('div', { className: 'kb8-kaby-note', 'data-kb': 'kaby-section-note' },
      h('p', null, text),
      (action !== null && action !== undefined ? h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'kaby-section-open', onClick: action.run }, action.label, ' ', Icon('chevronRight', 14)) : null))

    // Kaby's Instructions page: the person's own instructions (their field, the custom instructions every agent reads, Kaby's suggestions). Kept by the
    // « Kybernos » plugin (kybernos-cloud) and drawn by its panel, lent through `window.__KB_KY_INSTR__`.
    // AI Routing lends Kaby's Model page and a role picker's « Recommended » group (window.__KB_AUTO__, kybernos-auto).
    const kbAutoUi = (k, p) => { try { const A = window.__KB_AUTO__; return A && typeof A[k] === 'function' ? h(A[k], p) : null } catch (e) { return null } }
    const kbKyInstr = () => { try { const k = window.__KB_KY_INSTR__; return k !== undefined && k !== null && typeof k.panel === 'function' ? k : null } catch (e) { return null } }
    const KbKabyInstructions = () => {
      const tickPair = React.useState(0)
      const k = kbKyInstr()
      // The plugin may start after this page: look again a few times before saying it is absent.
      React.useEffect(() => {
        if (k !== null || tickPair[0] > 8) return undefined
        const id = setTimeout(() => tickPair[1]((n) => n + 1), 700)
        return () => clearTimeout(id)
      }, [tickPair[0], k === null])
      if (k === null) {
        return kbKabyNote(kbe('Your instructions come with the “Kybernos” plugin, which is not running here.', 'Tes instructions viennent avec le plugin « Kybernos », qui ne tourne pas ici.'))
      }
      const Panel = k.panel()
      return h('div', { className: 'kb8-kaby-ins', 'data-kb': 'kaby-instructions' }, h(Panel, null))
    }
    // On every other agent's Instructions page: the person's custom instructions apply there too. One read-only line, and the way to Kaby's page.
    const KbCustomNote = () => {
      const pair = React.useState(null)
      const text = pair[0]
      const setText = pair[1]
      React.useEffect(() => {
        let alive = true
        const read = () => {
          try {
            const k = kbKyInstr()
            if (k !== null && typeof k.read === 'function') k.read().then((v) => { if (alive === true) setText(typeof v === 'string' ? v : null) }).catch(() => null)
          } catch (e) { /* no plugin: no note */ }
        }
        read()
        try { window.addEventListener('kb-ky-instructions', read) } catch (e) { /* no window */ }
        return () => { alive = false; try { window.removeEventListener('kb-ky-instructions', read) } catch (e) { /* gone */ } }
      }, [])
      if (text === null) return null
      const flat = text.replace(/\s+/g, ' ').trim()
      const open = () => { try { window.__KB_OPEN__.kaby('instructions') } catch (e) { /* no sheet */ } }
      return h('div', { className: 'kbm-pe-custom inh7', 'data-kb': 'custom-instructions-note' },
        Icon('users'),
        h('span', { className: 'grow' }, h('strong', null, kbe('Your custom instructions apply here too.', 'Tes instructions personnalisées s’appliquent aussi ici.')), ' ',
          h('span', { className: 'sub', 'data-kb': 'custom-instructions-quote' }, flat === '' ? kbe('None set.', 'Aucune.') : flat.slice(0, 90) + (flat.length > 90 ? '…' : ''))),
        h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kb': 'custom-instructions-edit', onClick: open }, kbe('Edit on Kaby’s page', 'Modifier sur la page de Kaby')))
    }

    // ── Lot C: what the mockup shows that is not built yet, drawn as it will look and said to be coming
    // Every control here is disabled and nothing is saved or sent: the pages give the person the view of what they will
    // set (the owner asked for that visibility), and say plainly that it is not working yet. No line to paste is shown for
    // the widget: its host does not serve the script yet (KBW_PUBLIC_RUNTIME), so a snippet would be a promise it cannot keep.
    const kbSoonChip = () => h('span', { className: 'kb8-sp-soon', 'data-kb': 'soon-chip' }, kbe('Coming soon', 'Bientôt'))
    const kbSoonBanner = (text) => h('div', { className: 'kb8-sp-banner', 'data-kb': 'soon-banner' }, Icon('info', 16),
      h('span', null, h('strong', null, kbe('Coming soon. ', 'Bientôt. ')), text))
    const kbSoonCard = (title, sub, body, key) => h('section', { className: 'c4', key: key, 'data-kb': 'soon-card' },
      h('div', { className: 'c4h' },
        h('span', { className: 'grow' }, h('strong', null, title), (sub ? h('span', { className: 'sub' }, sub) : null)),
        kbSoonChip()),
      body)
    const kbSoonSwitch = (on, label) => h('button', { type: 'button', role: 'switch', className: 'sw' + (on ? ' on' : ''), 'aria-checked': on ? 'true' : 'false', 'aria-label': label, disabled: true })
    const kbSoonSeg = (opts, val) => h('div', { className: 'kb8-sp-seg', role: 'radiogroup' },
      opts.map((o) => h('button', { type: 'button', key: o[0], role: 'radio', 'aria-checked': o[0] === val ? 'true' : 'false', className: o[0] === val ? 'on' : '', disabled: true }, o[1])))
    const kbSoonField = (label, value, placeholder, key) => h('label', { className: 'kb8-sp-field', key: key },
      h('span', { className: 'kb8-sp-lbl' }, label),
      h('input', { className: 'kb8-sp-in', value: value, placeholder: placeholder || '', readOnly: true, disabled: true }))
    const kbSoonRow = (icon, title, sub, end, key) => h('div', { className: 'kb8-sp-row', key: key },
      h('span', { className: 'kb8-sp-ic' }, Icon(icon, 16)),
      h('span', { className: 'kb8-sp-tx' }, h('strong', null, title), (sub ? h('span', { className: 'sub' }, sub) : null)),
      end)

    // The website widget as the mockup completes it: look, what a visitor can do, who may use it, legal, install help.
    const KbWidgetSoon = (props) => {
      const who = props.who === 'spokesperson' ? kbe('your spokesperson', 'ton porte-parole') : (props.who === 'kaby' ? 'Kaby' : kbe('this team', 'cette équipe'))
      const tabPair = React.useState('look')
      const tab = tabPair[0]
      const setTab = tabPair[1]
      // The page opens on the list of widgets, as the mockup does; « New widget » shows the editor, which saves nothing yet.
      const editPair = React.useState(false)
      const TABS5 = [['look', kbe('Appearance', 'Apparence')], ['caps', kbe('Capabilities', 'Capacités')], ['access', kbe('Access', 'Accès')], ['legal', kbe('Legal', 'Légal')], ['install', kbe('Install', 'Installer')]]
      const launchers = [['messageCircle', kbe('Chat', 'Discussion')], ['phone', kbe('Phone', 'Téléphone')], ['sparkles', kbe('Sparkles', 'Étincelles')], ['fileText', kbe('Document', 'Document')], ['circleHelp', kbe('Help', 'Aide')]]
      let body = null
      if (tab === 'look') body = h('div', { className: 'kb8-sp-form' },
        h('div', { className: 'kb8-sp-grid2' },
          kbSoonField(kbe('Internal name', 'Nom interne'), '', kbe('Website home', 'Accueil du site'), 'n'),
          kbSoonField(kbe('Slug, its public identity', 'Slug, son identité publique'), '', 'home', 's')),
        kbSoonField(kbe('Title shown', 'Titre affiché'), '', kbe('Ask the front desk', 'L’accueil répond'), 't'),
        kbSoonField(kbe('Greeting', 'Message d’accueil'), '', kbe('Hello! A question, a quote, an appointment?', 'Bonjour ! Une question, un devis, un rendez-vous ?'), 'g'),
        h('div', { className: 'kb8-sp-grid2' },
          h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kbe('Colour', 'Couleur')),
            h('div', { className: 'kb8-sp-sw-row' }, KBW_COLORS.map((c, i) => h('span', { key: c, className: 'kb8-sp-swatch' + (i === 0 ? ' on' : ''), style: { background: c } })))),
          h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kbe('Position', 'Position')), kbSoonSeg([['l', kbe('Bottom left', 'Bas gauche')], ['r', kbe('Bottom right', 'Bas droite')]], 'r'))),
        h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kbe('Bubble icon', 'Icône de la bulle')),
          h('div', { className: 'kb8-sp-sw-row' }, launchers.map((l, i) => h('span', { key: l[0], className: 'kb8-sp-launch' + (i === 0 ? ' on' : ''), title: l[1] }, Icon(l[0], 16))))))
      if (tab === 'caps') body = h('div', null,
        h('div', { className: 'kb8-sp-list' },
          kbSoonRow('messageSquare', kbe('Write', 'Écrire'), kbe('A written conversation', 'Une discussion écrite'), kbSoonSwitch(true, kbe('Write', 'Écrire')), 'chat'),
          kbSoonRow('phone', kbe('Call', 'Appeler'), kbe('A voice call in the browser, with its voice', 'Un appel vocal dans le navigateur, avec sa voix'), kbSoonSwitch(true, kbe('Call', 'Appeler')), 'voice'),
          kbSoonRow('monitor', kbe('See its face', 'Voir son visage'), kbe('An animated face during the call, set in Face', 'Un visage animé pendant l’appel, réglé dans Visage'), kbSoonSwitch(false, kbe('See its face', 'Voir son visage')), 'face'),
          kbSoonRow('upload', kbe('Send a file', 'Envoyer un fichier'), kbe('A photo or a PDF, 10 MB at most, filed on the contact’s record', 'Une photo ou un PDF, 10 Mo au plus, rangé sur la fiche du contact'), kbSoonSwitch(false, kbe('Send a file', 'Envoyer un fichier')), 'files')),
        h('p', { className: 'fine', style: { marginTop: '10px' } }, kbe('What it may do during the conversation is set in “What it can do”.', 'Ce qu’il a le droit de faire pendant l’échange se règle dans « Ce qu’il peut faire ».')))
      if (tab === 'access') body = h('div', { className: 'kb8-sp-form' },
        kbSoonField(kbe('Allowed websites', 'Sites autorisés'), '', 'example.com, www.example.com', 'd'),
        h('p', { className: 'fine' }, kbe('Anywhere else, the bubble does not show.', 'Ailleurs, la bulle ne s’affiche pas.')),
        h('div', { className: 'kb8-sp-list' },
          kbSoonRow('idBadge', kbe('Anonymous visitors', 'Visiteurs anonymes'), kbe('Without a Kybernos account. General answers only, never a customer file.', 'Sans compte Kybernos. Réponses générales seulement, jamais un dossier client.'), kbSoonSwitch(true, kbe('Anonymous visitors', 'Visiteurs anonymes')), 'anon'),
          kbSoonRow('key', kbe('Daily cap for anonymous visitors', 'Plafond par jour pour les inconnus'), kbe('Taken from your budget. Past it, they are asked to leave a message.', 'Pris sur ton budget. Au-delà, on leur propose de laisser un message.'), h('span', { className: 'kb8-sp-cap' }, h('input', { className: 'kb8-sp-in sm', value: '', placeholder: '5.00', readOnly: true, disabled: true }), ' €'), 'cap'),
          kbSoonRow('check', kbe('Widget on', 'Widget activé'), kbe('The bubble shows on the allowed websites.', 'La bulle s’affiche sur les sites autorisés.'), kbSoonSwitch(false, kbe('Widget on', 'Widget activé')), 'on')))
      if (tab === 'legal') body = h('div', { className: 'kb8-sp-form' },
        h('p', { className: 'fine' }, kbe('A visitor with a Kybernos account accepts these terms before talking.', 'Un visiteur avec un compte Kybernos accepte ces conditions avant de discuter.')),
        h('div', { className: 'kb8-sp-grid2' },
          kbSoonField(kbe('Terms of service address', 'Adresse des conditions de service'), '', 'https://example.com/terms', 'tos'),
          kbSoonField(kbe('Privacy policy address', 'Adresse de la politique de confidentialité'), '', 'https://example.com/privacy', 'pp')),
        kbSoonField(kbe('Legal line, shown under the widget', 'Mention légale, affichée sous le widget'), '', kbe('Automated assistant · your messages are kept 30 days', 'Assistant automatisé · échanges conservés 30 jours'), 'f'))
      if (tab === 'install') body = h('div', null,
        h('p', { className: 'fine' }, kbe('The line to paste on your website comes when the widget is live. Then, where it goes:', 'La ligne à coller sur ton site viendra quand le widget sera en service. Ensuite, où la mettre :')),
        h('div', { className: 'kb8-sp-list' },
          kbSoonRow('globe', 'WordPress', kbe('Plugins, then Insert code, in the footer', 'Extensions, puis Insérer un code, dans le pied de page'), null, 'wp'),
          kbSoonRow('globe', 'Wix', kbe('Its custom code, at the end of Body', 'Son code personnalisé, à la fin du corps'), null, 'wix'),
          kbSoonRow('globe', 'Shopify', kbe('Theme, then Edit code, in theme.liquid', 'Thème, puis Modifier le code, dans theme.liquid'), null, 'shop')),
        // Recette 2026-12-12 (U-36): the check is not built; it was a button disabled for good with no reason beside it. It says so in words, out of the tab order.
        h('p', { className: 'fine', 'data-kb': 'widget-check-soon', style: { marginTop: '10px', display: 'flex', alignItems: 'center', gap: '6px' } }, kbe('Checking the installation from here', 'Vérifier l’installation d’ici'), kbSoonChip()))
      if (editPair[0] !== true) return h('div', { 'data-kb': 'widget-soon' },
        h('div', { className: 'row', style: { marginBottom: '10px' } },
          h('p', { className: 'hint grow', style: { margin: 0 } }, kbe('A widget is a public door to ', 'Un widget est une porte publique vers ') + who + kbe(', placed on a website.', ', posée sur un site.')),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-kb': 'widget-new', onClick: () => editPair[1](true) }, Icon('plus', 14), ' ' + kbe('New widget', 'Nouveau widget'))),
        h('div', { className: 'empty', 'data-kb': 'widget-soon-empty' }, kbV9Soon(), ' ', kbe('No widget yet. Per-agent widgets are in preview here; for a live website chat bubble today, use Front desk.', 'Aucun widget pour l’instant. Les widgets par agent sont en aperçu ici ; pour une bulle de chat active sur ton site dès aujourd’hui, utilise Accueil client.')),
        h('details', { className: 'hlp' }, h('summary', null, kbe('How a widget works', 'Comment marche un widget')),
          h('div', { className: 'hb' },
            h('p', null, kbe('The visitor opens the bubble on your website, then writes or calls. Every exchange lands in Conversations, on the contact’s record.', 'Le visiteur ouvre la bulle sur ton site, puis écrit ou appelle. Chaque échange arrive dans Conversations, sur la fiche du contact.')),
            h('p', null, kbe('The slug is the door’s public identity: it appears in the link and in the line you paste on the website.', 'Le slug est l’identité publique de la porte : il apparaît dans le lien et dans la ligne à coller sur le site.')))))
      return h('div', { className: 'kb8-sp', 'data-kb': 'widget-soon' },
        h('button', { type: 'button', className: 'link', style: { alignSelf: 'flex-start' }, 'data-kb': 'widget-back', onClick: () => editPair[1](false) }, Icon('chevronLeft', 14), ' ' + kbe('All widgets', 'Tous les widgets')),
        kbSoonBanner(kbe('A widget is a public door to ', 'Un widget est une porte publique vers ') + who + kbe(', placed on a website: a written chat, a voice call, a face. Per-agent widgets are in preview here; for a live website chat bubble today, use Front desk.', ', posée sur un site : discussion écrite, appel vocal, visage. Les widgets par agent sont en aperçu ici ; pour une bulle de chat active sur ton site dès aujourd’hui, utilise Accueil client.')),
        h('div', { className: 'kb8-sp-wed' },
          h('div', { className: 'c4' },
            h('div', { className: 'kb8-sp-tabs', role: 'tablist' }, TABS5.map((t) => h('button', { type: 'button', key: t[0], role: 'tab', 'aria-selected': tab === t[0] ? 'true' : 'false', 'data-kb': 'widget-soon-tab', 'data-tab': t[0], className: tab === t[0] ? 'on' : '', onClick: () => setTab(t[0]) }, t[1]))),
            body),
          h('div', { className: 'kb8-sp-prev', 'aria-hidden': 'true' },
            h('span', { className: 'sub' }, kbe('Preview', 'Aperçu')),
            h('div', { className: 'kb8-sp-site' },
              h('span', { className: 'kb8-sp-sl' }), h('span', { className: 'kb8-sp-sl s' }), h('span', { className: 'kb8-sp-sl' }),
              h('div', { className: 'kb8-sp-wbox' },
                h('div', { className: 'kb8-sp-wh' }, h('strong', null, kbe('Ask the front desk', 'L’accueil répond')), Icon('phone', 14)),
                h('div', { className: 'kb8-sp-wm' }, kbe('Hello! A question, a quote, an appointment?', 'Bonjour ! Une question, un devis, un rendez-vous ?')),
                h('div', { className: 'kb8-sp-wi' }, kbe('Your message…', 'Votre message…'))),
              h('span', { className: 'kb8-sp-wl', style: { background: KBW_COLORS[0] } }, Icon('messageCircle', 18))))))
    }

    // ── The calls of ONE agent: language, way of calling, test call and face (2026-12-06)
    // Settings › Audio & Video Calls used to hold all of it for the whole app. It is split: the providers, their keys, the health, the limits and the price stay
    const KB_CALLS_API = '/kybernos-call'
    const kbCallsState = { data: null }
    const kbCallsHear = new Set()
    const kbCallsEmit = () => { kbCallsHear.forEach((f) => { try { f() } catch (e) { /* a card that is gone */ } }) }
    const kbCallsRead = () => fetch(KB_CALLS_API + '/settings', { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).then((b) => ((b !== null && b !== undefined && b.ok === true) ? b : null)).catch(() => null)
    const kbCallsWrite = (patch) => fetch(KB_CALLS_API + '/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ patch: patch }) })
      .then((r) => r.json()).catch(() => ({ ok: false, error: 'unreachable' }))
    const kbCallsSeam = () => { try { const s = window.__KB_CALL__; return (s !== undefined && s !== null && typeof s.open === 'function') ? s : null } catch (e) { return null } }
    // The id the Calls plugin files a team member under (letters, digits and : _ . / - only).
    const kbCallAgentId = (kyberId, roleId) => ('role:' + String(kyberId) + ':' + String(roleId)).replace(/[^A-Za-z0-9:_./-]/g, '_').slice(0, 128)
    const kbCallsTx = (o) => ((o !== null && o !== undefined && typeof o === 'object') ? kbe(String(o.en), String(o.fr)) : String(o === undefined || o === null ? '' : o))
    // What an agent's calls use: its own value, else the app's (the same rule as the plugin's `effectiveAgent`).
    const kbCallsEffective = (data, agent) => {
      // The Calls plugin sends what each agent it knows really uses (its setup included, 2026-12-06): that wins over working it out here.
      if (data.effective !== undefined && data.effective !== null && data.effective[agent] !== undefined) return data.effective[agent]
      const s = data.settings
      const own = (s.agents !== undefined && s.agents !== null && s.agents[agent] !== undefined) ? s.agents[agent] : {}
      const kyb = (data.providers || []).find((p) => p.id === 'kybernos')
      const appQuality = (kyb !== undefined && kyb.config !== undefined && kyb.config.quality === 'high') ? 'high' : 'smooth'
      return { language: own.language !== undefined ? own.language : s.language, callMode: own.callMode !== undefined ? own.callMode : s.use.agent, face: own.face !== undefined ? own.face : s.use.face, faceQuality: own.faceQuality !== undefined ? own.faceQuality : appQuality }
    }
    const kbUseAgentCalls = (agent) => {
      const dataPair = React.useState(kbCallsState.data)
      const missPair = React.useState(false)
      const busyPair = React.useState(false)
      const errPair = React.useState('')
      React.useEffect(() => {
        let alive = true
        const sync = () => { if (alive) dataPair[1](kbCallsState.data) }
        kbCallsHear.add(sync)
        kbCallsRead().then((b) => { if (!alive) return; if (b !== null) { kbCallsState.data = b; dataPair[1](b); missPair[1](false) } else missPair[1](true) })
        return () => { alive = false; kbCallsHear.delete(sync) }
      }, [])
      const data = dataPair[0]
      const save = (fields) => {
        busyPair[1](true)
        errPair[1]('')
        return kbCallsWrite({ agents: { [agent]: fields } }).then((out) => {
          if (out !== null && out.ok === true) { kbCallsState.data = Object.assign({}, kbCallsState.data, { settings: out.settings }); kbCallsEmit() }
          else errPair[1](kbe('This could not be saved.', 'Ça n’a pas pu être enregistré.'))
          busyPair[1](false)
        })
      }
      return { data: data, missing: missPair[0] && data === null, busy: busyPair[0], err: errPair[0], save: save, eff: data === null ? null : kbCallsEffective(data, agent) }
    }
    // Kaby's own voice for a call, as the Calls plugin's header button reads it (the app's voice unless a voice was picked).
    const kbKabyCallVoice = () => {
      try {
        const p = window.__KB_KABY__.profile()
        const v = (p !== null && p !== undefined && p.voice !== null && typeof p.voice === 'object') ? p.voice : { pick: 'default' }
        return (v.pick === 'voice' && typeof v.engine === 'string' && typeof v.voice === 'string') ? { engine: v.engine, voice: v.voice, lang: typeof v.lang === 'string' ? v.lang : '' } : { app: true }
      } catch (e) { return { app: true } }
    }
    // « Call me to test »: a real call with this agent, with what is set on its pages. The call does not enter a chat thread in the full-agent way; by stages it needs the open session.
    const kbCallTest = (agent, name, extra) => {
      const seam = kbCallsSeam()
      if (seam === null) return
      const sid = (() => { try { return kbCurrentSessionId() } catch (e) { return null } })()
      seam.open(Object.assign({ sessionId: sid, kyberId: null, roleId: null, agent: agent, name: name, mode: 'voice', purpose: 'test' }, extra || {}))
    }
    const kbCallsOpenSettings = () => { try { window.__KB_CALL__.openSettings() } catch (e) { /* the Calls plugin has no settings page here */ } }
    const kbCallsAbsent = (key) => h('section', { className: 'c4', key: key, 'data-kb': 'agent-calls-absent' }, h('p', { className: 'fine' }, kbe('Calls come with the Calls plugin, which is not running here.', 'Les appels viennent du plugin Appels, qui ne tourne pas ici.')))
    const kbCallsLoading = (key) => h('section', { className: 'c4', key: key, 'data-kb': 'agent-calls-loading' }, h('p', { className: 'fine' }, kbe('Reading the call settings…', 'Lecture des réglages d’appel…')))
    const kbCallsSeg = (opts, val, onPick, hook, label, disabled) => h('div', { className: 'kb8-sp-seg live', role: 'radiogroup', 'aria-label': label, 'data-kb': hook },
      opts.map((o) => h('button', { type: 'button', key: o[0], role: 'radio', 'aria-checked': o[0] === val ? 'true' : 'false', className: o[0] === val ? 'on' : '', 'data-value': o[0], disabled: disabled === true, onClick: () => { if (o[0] !== val) onPick(o[0]) } }, o[1])))
    const KB_CALL_LANGS_FIRST = ['auto', 'fr', 'en']
    const KB_CALL_LANGS_MORE = [['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['ar', 'العربية'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['ru', 'Русский'], ['tr', 'Türkçe'], ['pl', 'Polski'], ['hi', 'हिन्दी']]
    // The calls of the agent: its language, the way a call is made, and the test call. Props: `agent`, `name`, optional `test` (the surface's own way to open the call: it knows the member's voice).
    const KbAgentVoiceCalls = (props) => {
      const c = kbUseAgentCalls(props.agent)
      if (c.missing) return kbCallsAbsent('abs')
      if (c.data === null) return kbCallsLoading('load')
      const d = c.data
      const eff = c.eff
      const modes = d.agentModes || []
      const picked = modes.find((m) => m.id === eff.callMode) || null
      const known = KB_CALL_LANGS_FIRST.indexOf(eff.language) >= 0
      const langWord = { auto: kbe('Caller’s language', 'Langue de l’interlocuteur'), fr: kbe('French', 'Français'), en: kbe('English', 'Anglais') }
      const cartesia = modes.find((m) => m.id === 'cartesia') || null
      const test = typeof props.test === 'function' ? props.test : () => kbCallTest(props.agent, props.name, {})
      return h('section', { className: 'c4', 'data-kb': 'agent-calls-voice', 'data-agent': props.agent },
        h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kbe('Voice calls', 'Appels vocaux')), h('span', { className: 'sub' }, kbe('How a call with {n} sounds and how it is made.', 'Comment un appel avec {n} sonne et comment il se fait.').replace('{n}', props.name)))),
        (props.noLanguage === true ? null : h('div', { className: 'kb8-ac-row' },
          h('span', { className: 'kb8-ac-lab' }, kbe('Language', 'Langue')),
          kbCallsSeg(KB_CALL_LANGS_FIRST.map((l) => [l, langWord[l]]), known ? eff.language : '', (v) => c.save({ language: v }), 'agent-calls-language', kbe('Call language', 'Langue de l’appel'), c.busy),
          h('select', { className: 'kb8-ac-sel', 'data-kb': 'agent-calls-language-more', 'aria-label': kbe('Another language', 'Une autre langue'), value: known ? '' : eff.language, disabled: c.busy, onChange: (e) => { if (e.target.value !== '') c.save({ language: e.target.value }) } },
            [h('option', { key: '', value: '' }, kbe('Another language…', 'Une autre langue…'))].concat(KB_CALL_LANGS_MORE.map((l) => h('option', { key: l[0], value: l[0] }, l[1])))))),
        h('div', { className: 'kb8-ac-row' },
          h('span', { className: 'kb8-ac-lab' }, kbe('Call mode', 'Mode d’appel')),
          kbCallsSeg(modes.map((m) => [m.id, m.id === 'cartesia' ? kbe('Full agent', 'Agent complet') : kbe('By stages', 'Par étages')]), eff.callMode, (v) => c.save({ callMode: v }), 'agent-calls-mode', kbe('Call mode', 'Mode d’appel'), c.busy)),
        (picked !== null ? h('p', { className: 'fine', 'data-kb': 'agent-calls-mode-note' }, kbCallsTx(picked.note), (picked.ready !== true ? [' ', h('strong', { key: 's' }, kbe('Sign in to Kybernos to use it.', 'Connecte-toi à Kybernos pour l’utiliser.'))] : null)) : null),
        h('div', { className: 'kb8-ac-row' },
          h('button', { type: 'button', className: 'kb8-primary kb8-ac-test', 'data-kb': 'agent-calls-test', onClick: test }, Icon('phone', 14), kbe('Call me to test', 'Appelle-moi pour tester')),
          h('span', { className: 'sub kb8-ac-grow' }, eff.callMode === 'cartesia' && cartesia !== null ? kbe('A live call with the voice, language and mode set here. About {c} ¢ a minute of your plan.', 'Un appel en direct avec la voix, la langue et le mode réglés ici. Environ {c} ¢ la minute de ton offre.').replace('{c}', String(cartesia.cost)) : kbe('A live call with the voice and language set here, answered by the open session.', 'Un appel en direct avec la voix et la langue réglées ici, la réponse vient de la session ouverte.'))),
        (c.err !== '' ? h('p', { className: 'fine kb8-ac-err', role: 'alert' }, c.err) : null),
        h('p', { className: 'fine' }, kbe('Providers, keys, how long a call lasts and the price are for the whole app: ', 'Les fournisseurs, les clés, la durée d’un appel et le prix valent pour toute l’app : '),
          h('button', { type: 'button', className: 'kb8-ac-lnk', 'data-kb': 'agent-calls-open-settings', onClick: kbCallsOpenSettings }, kbe('Settings › Audio & Video Calls', 'Réglages › Appels audio et vidéo'))))
    }
    // The face of the agent's video calls: the providers on the left, the chosen one on the right (the same anatomy as the block picker of Settings › Audio & Video Calls).
    // Props: `agent`, `name`, optional `portrait` (the picture the Kybernos face is drawn from) and `test`.
    const KbAgentFace = (props) => {
      const c = kbUseAgentCalls(props.agent)
      const viewPair = React.useState(null)
      if (c.missing) return kbCallsAbsent('abs')
      if (c.data === null) return kbCallsLoading('load')
      const d = c.data
      const eff = c.eff
      const list = (d.providers || []).filter((p) => p.slot === 'face')
      const sel = list.find((p) => p.id === (viewPair[0] !== null ? viewPair[0] : eff.face)) || list[0]
      const qualityField = (sel !== undefined && sel.fields !== undefined) ? sel.fields.find((f) => f.name === 'quality') : undefined
      const inUse = sel !== undefined && eff.face === sel.id
      const tryVideo = typeof props.test === 'function' ? props.test : () => kbCallTest(props.agent, props.name, Object.assign({ mode: 'video' }, (typeof props.portrait === 'string' && props.portrait !== '') ? { portrait: props.portrait } : {}))
      const chip = (cls, text, key) => h('span', { key: key, className: 'kb8-sp-tag' + (cls !== '' ? ' ' + cls : '') }, text)
      return h('section', { className: 'c4', 'data-kb': 'agent-calls-face', 'data-agent': props.agent },
        h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kbe('Face on video calls', 'Visage en appel vidéo')), h('span', { className: 'sub' }, kbe('{n}’s own face, separate from the other agents’: each one picks its own.', 'Le visage de {n}, à part de celui des autres agents : chacun choisit le sien.').replace('{n}', props.name).replace(/^./, (c) => c.toUpperCase())))),
        h('div', { className: 'kb8-ac-face' },
          h('div', { className: 'kb8-ac-fnav', role: 'group', 'aria-label': kbe('Face providers', 'Fournisseurs de visage') }, list.map((p) => h('button', { type: 'button', key: p.id, 'aria-current': eff.face === p.id ? 'true' : undefined, className: 'kb8-ac-fi' + (sel !== undefined && sel.id === p.id ? ' view' : ''), 'data-kb': 'agent-calls-face-provider', 'data-provider': p.id, onClick: () => viewPair[1](p.id) },
            h('span', { className: 'kb8-ac-dot' + (eff.face === p.id ? ' on' : ''), 'aria-hidden': 'true' }, eff.face === p.id ? Icon('check', 12) : null), h('span', { className: 'kb8-ac-fn' }, kbCallsTx(p.name)), (p.available !== true ? h('span', { className: 'sub' }, kbe('soon', 'bientôt')) : null)))),
          (sel !== undefined ? h('div', { className: 'kb8-ac-fview', 'data-kb': 'agent-calls-face-view', 'data-provider': sel.id },
            h('div', { className: 'kb8-ac-fhead' }, h('strong', null, kbCallsTx(sel.name)), chip('', kbe('Face', 'Visage'), 'f'),
              (sel.available === true ? (sel.ready === true ? chip('ok', kbe('Ready', 'Prêt'), 'r') : chip('warn', kbe('Needs a key', 'Demande une clé'), 'r')) : chip('', kbe('Soon', 'Bientôt'), 'r')),
              (inUse ? chip('ok', kbe('Used for {n}’s calls', 'Utilisé pour les appels de {n}').replace('{n}', props.name), 'u') : null)),
            h('p', { className: 'fine' }, kbCallsTx(sel.note)),
            h('p', { className: 'sub' }, kbCallsTx(sel.price)),
            (sel.id === 'kybernos' ? h('div', { className: 'kb8-ac-fprev', 'data-kb': 'agent-calls-face-preview' },
              (typeof props.portrait === 'string' && props.portrait !== '' ? h('span', { className: 'kb8-ac-pic' }, h('img', { src: props.portrait, alt: '' }), h('span', null, kbe('preview', 'aperçu'))) : null),
              h('div', { className: 'kb8-ac-fq' },
                h('span', { className: 'sub' }, (typeof props.portrait === 'string' && props.portrait !== '') ? kbe('Uses the portrait from Identity.', 'Utilise le portrait de l’identité.') : kbe('It needs a portrait to draw the face from: set one in the identity of {n}.', 'Il lui faut un portrait pour dessiner le visage : choisis-en un dans l’identité de {n}.').replace('{n}', props.name)),
                (qualityField !== undefined ? kbCallsSeg((qualityField.options || []).map((o) => [o.value, o.value === 'high' ? kbe('High quality', 'Haute qualité') : kbe('Smooth', 'Fluide')]), eff.faceQuality, (v) => c.save({ faceQuality: v }), 'agent-calls-face-quality', kbe('Face quality', 'Qualité du visage'), c.busy) : null),
                (qualityField !== undefined ? h('span', { className: 'sub' }, kbCallsTx((qualityField.options || []).find((o) => o.value === eff.faceQuality) !== undefined ? (qualityField.options || []).find((o) => o.value === eff.faceQuality).label : '')) : null))) : null),
            (sel.available === true && sel.source === 'key' ? h('p', { className: 'fine' }, kbe('Its key and avatar are for the whole app: ', 'Sa clé et son avatar valent pour toute l’app : '), h('button', { type: 'button', className: 'kb8-ac-lnk', 'data-kb': 'agent-calls-face-keys', onClick: kbCallsOpenSettings }, kbe('Settings › Audio & Video Calls › Providers', 'Réglages › Appels audio et vidéo › Fournisseurs'))) : null),
            (eff.face === 'kybernos' && eff.callMode === 'stages' && sel.id === 'kybernos' ? h('p', { className: 'fine', 'data-kb': 'agent-calls-face-needs-agent', role: 'note' }, kbe('The Kybernos face works with the full agent: set to “By stages”, a call is voice only.', 'Le visage Kybernos va avec l’agent complet : réglé sur « Par étages », un appel reste vocal.')) : null),
            (eff.face === 'liveavatar' && eff.callMode === 'cartesia' && sel.id === 'liveavatar' ? h('p', { className: 'fine', 'data-kb': 'agent-calls-face-needs-stages', role: 'note' }, kbe('LiveAvatar works with “By stages”: set to the full agent, a call is voice only.', 'LiveAvatar va avec « Par étages » : réglé sur l’agent complet, un appel reste vocal.')) : null),
            (sel.id === 'none' ? h('p', { className: 'fine' }, kbe('Calls with {n} stay voice only: the camera button is off and says why.', 'Les appels avec {n} restent vocaux : le bouton caméra est grisé et dit pourquoi.').replace('{n}', props.name)) : null),
            h('div', { className: 'kb8-ac-ffoot' },
              (eff.face !== 'none' ? h('button', { type: 'button', className: 'kb8-ac-vtest', 'data-kb': 'agent-calls-face-test', onClick: tryVideo }, Icon('monitor', 14), kbe('Test a video call', 'Tester un appel vidéo')) : null),
              h('span', { className: 'kb8-ac-grow' }),
              h('button', { type: 'button', className: 'kb8-primary kb8-ac-use', 'data-kb': 'agent-calls-face-use', disabled: inUse || sel.available !== true || c.busy, onClick: () => c.save({ face: sel.id }) }, inUse ? kbe('In use', 'Utilisé') : kbe('Use for {n}’s calls', 'Utiliser pour les appels de {n}').replace('{n}', props.name)))) : null)),
        // The photo face at Anam, made once from the portrait (the Calls plugin's panel, window.__KB_CALL_PHOTO_FACE__): absent, nothing is drawn.
        (kbPhotoFace() !== null ? h(kbPhotoFace().Panel, { agent: props.agent, name: props.name, portrait: typeof props.portrait === 'string' ? props.portrait : '' }) : null),
        (c.err !== '' ? h('p', { className: 'fine kb8-ac-err', role: 'alert' }, c.err) : null))
    }
    const kbPhotoFace = () => { try { const s = window.__KB_CALL_PHOTO_FACE__; return s !== undefined && s !== null && typeof s.Panel === 'function' ? s : null } catch (e) { return null } }
    // The Kaby plugin draws Kaby's own pages and takes these two cards from here when they exist (`window.__KB_AGENT_CALLS__`), so that Kaby's Voice and Face pages hold what every agent's do.
    // The language an agent speaks in calls, and the ones it also understands (mockup v9, Voice & face page). Props: `agent`.
    // `understands` is kept by the Calls plugin; the call itself does not read it yet (the speech-to-text listens in the call language).
    const KbV9Language = (props) => {
      const c = kbUseAgentCalls(props.agent)
      if (c.missing) return kbCallsAbsent('abs')
      if (c.data === null) return kbCallsLoading('load')
      const eff = c.eff
      const own = (c.data.settings.agents !== undefined && c.data.settings.agents !== null && c.data.settings.agents[props.agent] !== undefined && c.data.settings.agents[props.agent] !== null) ? c.data.settings.agents[props.agent] : {}
      const also = Array.isArray(own.understands) ? own.understands : []
      const known = KB_CALL_LANGS_FIRST.indexOf(eff.language) >= 0
      const word = { auto: kbe('Caller’s language', 'Langue de l’interlocuteur'), fr: kbe('French', 'Français'), en: kbe('English', 'Anglais') }
      const all = [['fr', kbe('French', 'Français')], ['en', kbe('English', 'Anglais')]].concat(KB_CALL_LANGS_MORE)
      const flip = (l) => c.save({ understands: also.indexOf(l) >= 0 ? also.filter((x) => x !== l) : also.concat([l]) })
      return h('section', { className: 'c4', 'data-kb': 'agent-language', 'data-agent': props.agent },
        h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kbe('Language', 'Langue')), h('span', { className: 'sub' }, kbe('The language of its calls, and the ones it also understands.', 'La langue de ses appels, et celles qu’il comprend aussi.')))),
        h('div', { className: 'kb8-ac-row' },
          h('span', { className: 'kb8-ac-lab' }, kbe('Speaks', 'Parle')),
          kbCallsSeg(KB_CALL_LANGS_FIRST.map((l) => [l, word[l]]), known ? eff.language : '', (v) => c.save({ language: v }), 'agent-calls-language', kbe('Call language', 'Langue de l’appel'), c.busy),
          h('select', { className: 'kb8-ac-sel', 'data-kb': 'agent-calls-language-more', 'aria-label': kbe('Another language', 'Une autre langue'), value: known ? '' : eff.language, disabled: c.busy, onChange: (e) => { if (e.target.value !== '') c.save({ language: e.target.value }) } },
            [h('option', { key: '', value: '' }, kbe('Another language…', 'Une autre langue…'))].concat(KB_CALL_LANGS_MORE.map((l) => h('option', { key: l[0], value: l[0] }, l[1]))))),
        h('div', { className: 'kb8-ac-row' },
          h('span', { className: 'kb8-ac-lab' }, kbe('Also understands', 'Comprend aussi')),
          h('div', { className: 'row wrap4' }, all.slice(0, 8).map((l) => h('button', { type: 'button', key: l[0], className: 'chip lg' + (also.indexOf(l[0]) >= 0 ? ' on' : ''), 'aria-pressed': String(also.indexOf(l[0]) >= 0), 'data-kb': 'agent-language-also', 'data-lang': l[0], disabled: c.busy, onClick: () => flip(l[0]) }, (also.indexOf(l[0]) >= 0 ? Icon('check', 12) : null), l[1])))),
        h('p', { className: 'fine' }, kbe('Saved for this agent. A call listens in its call language today; the others are used once the call can switch.', 'Enregistré pour cet agent. Un appel écoute aujourd’hui dans sa langue d’appel ; les autres serviront quand l’appel saura changer.')),
        (c.err !== '' ? h('p', { className: 'fine kb8-ac-err', role: 'alert' }, c.err) : null))
    }
    try { window.__KB_AGENT_CALLS__ = { Voice: KbAgentVoiceCalls, Face: KbAgentFace, Language: KbV9Language, kabyVoice: kbKabyCallVoice, test: kbCallTest } } catch (e) { /* no window */ }

    // The spokesperson: one agent that answers your clients on the phone and on your website. Not built yet: its sheet
    // is shown as the mockup draws it, every section marked coming, so the person sees what they will set.
    const KB_SPOKES_SECTIONS = [
      ['', ['overview']],
      ['channels', ['phone', 'website']],
      ['rules', ['can', 'who']],
      ['presence', ['voice', 'face']],
    ]
    const kbSpokesWord = (id) => ({
      overview: kbe('Overview', 'Vue d’ensemble'), channels: kbe('Channels', 'Canaux'), rules: kbe('Rules', 'Règles'), presence: kbe('Presence', 'Présence'),
      phone: kbe('Phone', 'Téléphone'), website: kbe('Website', 'Site web'), can: kbe('What it can do', 'Ce qu’il peut faire'), who: kbe('Who can reach it', 'Qui peut le joindre'), face: kbe('Face', 'Visage'), voice: kbe('Voice', 'Voix'),
    })[id] || id
    const KB_SPOKES_ICONS = { overview: 'grid', phone: 'phone', website: 'globe', can: 'check', who: 'lock', face: 'monitor', voice: 'mic' }
    // The spokesperson's calls are filed under this id in the Calls settings (the agent's own language, mode and face).
    const KB_SPOKES_AGENT = 'spokesperson'
    const kbSpokesRules = () => [
      ['answer', 'fileText', kbe('Answer questions', 'Répondre aux questions'), kbe('with your documents: prices, opening hours, areas', 'avec tes documents : tarifs, horaires, zones'), 'yes'],
      ['book', 'calendar', kbe('Book an appointment', 'Prendre un rendez-vous'), kbe('in your calendar, free slots only', 'dans ton agenda, créneaux libres seulement'), 'ask'],
      ['sms', 'messageSquare', kbe('Send a summary by text', 'Envoyer un SMS récapitulatif'), kbe('to the person calling, never to another number', 'à la personne qui appelle, jamais à un autre numéro'), 'yes'],
      ['transfer', 'phone', kbe('Pass the call to you', 'Te passer l’appel'), kbe('if the person asks, during your hours', 'si la personne le demande, pendant tes heures'), 'ask'],
      ['file', 'folder', kbe('Talk about a customer file', 'Parler d’un dossier client'), kbe('only to that person, after a code sent by text', 'seulement à la personne elle-même, après un code par SMS'), 'own'],
      ['price', 'key', kbe('Give a firm price', 'Donner un prix ferme'), kbe('otherwise it says you will call back, and notes it for you', 'sinon il dit que tu rappelles, et te le note'), 'no'],
    ]
    const kbSpokesPane = (section, go) => {
      if (section === 'phone') return h('div', { className: 'kb8-sp' },
        kbSoonBanner(kbe('It picks up when someone calls your number.', 'Il décroche quand on appelle ton numéro.')),
        kbSoonCard(kbe('Number', 'Numéro'), kbe('A number of your space, linked to your spokesperson.', 'Un numéro de ton espace, relié à ton porte-parole.'),
          h('div', { className: 'kb8-sp-list' }, kbSoonRow('phone', kbe('No number yet', 'Pas encore de numéro'), kbe('You will choose one here, then call it to test.', 'Tu en choisiras un ici, puis tu l’appelleras pour tester.'), h('button', { type: 'button', className: 'kb8-chip', disabled: true }, kbe('Call me to test', 'M’appeler pour tester')), 'n')), 'num'),
        kbSoonCard(kbe('Greeting', 'Message d’accueil'), kbe('Said with its voice when it picks up.', 'Dit avec sa voix quand il décroche.'),
          h('textarea', { className: 'kb8-sp-in kb8-sp-ta', readOnly: true, disabled: true, placeholder: kbe('Hello, this is the assistant of your business. How can I help?', 'Bonjour, ici l’assistant de l’entreprise. En quoi puis-je aider ?') }), 'greet'),
        kbSoonCard(kbe('When does it pick up?', 'Quand décroche-t-il ?'), null,
          kbSoonSeg([['always', kbe('Always', 'Toujours')], ['off', kbe('Outside my hours', 'Hors de mes heures')], ['busy', kbe('If I don’t answer', 'Si je ne réponds pas')]], 'always'), 'when'),
        kbSoonCard(kbe('More options', 'Plus d’options'), null,
          h('div', { className: 'kb8-sp-list' },
            kbSoonRow('mic', kbe('Voicemail if the call drops', 'Messagerie si l’appel coupe'), null, kbSoonSwitch(true, kbe('Voicemail if the call drops', 'Messagerie si l’appel coupe')), 'vm'),
            kbSoonRow('fileText', kbe('A summary of each call by e-mail', 'Un résumé de chaque appel par e-mail'), null, kbSoonSwitch(true, kbe('A summary of each call by e-mail', 'Un résumé de chaque appel par e-mail')), 'sum')), 'more'))
      if (section === 'website') return h(KbWidgetSoon, { who: 'spokesperson' })
      if (section === 'can') return h('div', { className: 'kb8-sp' },
        kbSoonBanner(kbe('It does nothing but what you allow here. You will also be able to change it by asking Kaby.', 'Il ne fait rien d’autre que ce que tu autorises ici. Tu pourras aussi le changer en le demandant à Kaby.')),
        kbSoonCard(kbe('What it can do', 'Ce qu’il peut faire'), null,
          h('div', { className: 'kb8-sp-list' }, kbSpokesRules().map((r) => kbSoonRow(r[1], r[2], r[3],
            kbSoonSeg(r[0] === 'file' ? [['own', kbe('Verified customer', 'Client vérifié')], ['no', kbe('No', 'Non')]] : [['yes', kbe('Yes', 'Oui')], ['ask', kbe('Asks you', 'Te demande')], ['no', kbe('No', 'Non')]], r[4]), r[0]))), 'rules'),
        h('p', { className: 'fine' }, kbe('“Asks you”: it tells you on your phone, you agree in one gesture, then it confirms to the person.', '« Te demande » : il te prévient sur ton téléphone, tu valides en un geste, puis il confirme à la personne.')))
      if (section === 'who') return h('div', { className: 'kb8-sp' },
        kbSoonBanner(kbe('Who can reach it, and how much it may spend on strangers.', 'Qui peut le joindre, et combien il peut dépenser pour les inconnus.')),
        kbSoonCard(kbe('Who can reach it', 'Qui peut le joindre'), null,
          h('div', { className: 'kb8-sp-list' },
            kbSoonRow('lock', kbe('Your customers', 'Tes clients'), kbe('Recognised by a code sent to their number. Always served.', 'Reconnus par un code envoyé à leur numéro. Toujours servis.'), h('span', { className: 'kb8-sp-tag' }, kbe('Always', 'Toujours')), 'cust'),
            kbSoonRow('idBadge', kbe('Strangers', 'Les inconnus'), kbe('General answers only, never a customer file.', 'Réponses générales seulement, jamais un dossier.'), kbSoonSwitch(true, kbe('Strangers', 'Les inconnus')), 'anon')), 'who'),
        kbSoonCard(kbe('Daily cap for strangers', 'Plafond par jour pour les inconnus'), kbe('Taken from your budget. Past it, until midnight, they hear “Leave a message, we will call you back”; your verified customers are still served.', 'Pris sur ton budget. Au-delà, jusqu’à minuit, on leur propose de laisser un message pour être rappelés ; tes clients vérifiés sont toujours servis.'),
          h('div', { className: 'kb8-sp-capbox' },
            h('span', { className: 'kb8-sp-cap' }, h('input', { className: 'kb8-sp-in sm', value: '', placeholder: '5.00', readOnly: true, disabled: true }), ' €'),
            h('div', { className: 'kb8-sp-meter' }, h('span', null)),
            h('span', { className: 'sub' }, kbe('Nothing used: not running yet.', 'Rien d’utilisé : pas encore en service.'))), 'cap'))
      // Voice and Face are live: the agent's own language, way of calling and face are saved by the Calls plugin, and « Call me to test » opens a real call with them (the spokesperson does not answer
      // anyone yet, and has no picture of its own yet, so its test call is voice only until its Identity gives it one).
      if (section === 'voice') return h('div', { className: 'kb8-sp' },
        kbSoonCard(kbe('Voice', 'Voix'), kbe('The same voice on the phone, on the website and in calls. Choosing it comes with the phone line.', 'La même voix au téléphone, sur le site et en appel. Son choix arrive avec la ligne téléphonique.'),
          h('p', { className: 'fine' }, kbe('For now a call speaks with the app’s voice.', 'Pour l’instant un appel parle avec la voix de l’app.')), 'voice'),
        h(KbAgentVoiceCalls, { agent: KB_SPOKES_AGENT, name: kbe('your spokesperson', 'ton porte-parole') }))
      if (section === 'face') return h('div', { className: 'kb8-sp' },
        h('p', { className: 'fine' }, kbe('An animated face that speaks with its voice, on your website and in video calls.', 'Un visage animé qui parle avec sa voix, sur ton site et en visio.')),
        h(KbAgentFace, { agent: KB_SPOKES_AGENT, name: kbe('your spokesperson', 'ton porte-parole') }))
      // overview
      const tile = (id, sub) => h('button', { type: 'button', key: id, className: 'kb8-sp-tile', 'data-kb': 'spokes-tile', 'data-section': id, onClick: () => go(id) },
        h('span', { className: 'kb8-sp-tile-h' }, Icon(KB_SPOKES_ICONS[id], 14), kbSpokesWord(id), Icon('chevronRight', 14)),
        h('span', { className: 'sub' }, sub))
      return h('div', { className: 'kb8-sp' },
        h('section', { className: 'c4 kb8-ac-hero', 'data-kb': 'spokes-hero' },
          h('span', { className: 'kb8-sp-avatar', 'aria-hidden': 'true' }, Icon('phone', 24)),
          h('span', { className: 'kb8-ac-hero-t' }, h('strong', null, kbe('Spokesperson', 'Porte-parole')), h('span', { className: 'sub' }, kbe('Call it to hear its voice, and to see its face when it has one.', 'Appelle-le pour entendre sa voix, et voir son visage quand il en a un.'))),
          h('button', { type: 'button', className: 'kb8-primary kb8-ac-test', 'data-kb': 'spokes-call-test', disabled: kbCallsSeam() === null, onClick: () => kbCallTest(KB_SPOKES_AGENT, kbe('Spokesperson', 'Porte-parole'), {}) }, Icon('phone', 14), kbe('Call me to test', 'Appelle-moi pour tester'))),
        kbSoonBanner(kbe('A spokesperson is one agent that answers your clients on the phone and on your website, with one voice and one face. Here is how it will be set; it does not answer anyone yet.', 'Un porte-parole est un agent unique qui répond à tes clients au téléphone et sur ton site, avec une seule voix et un seul visage. Voici comment il se réglera ; il ne répond encore à personne.')),
        h('div', { className: 'kb8-sp-tiles' },
          tile('phone', kbe('It picks up when someone calls your number.', 'Il décroche quand on appelle ton numéro.')),
          tile('website', kbe('A bubble on your website: chat, voice call, face.', 'Une bulle sur ton site : discussion, appel vocal, visage.')),
          tile('can', kbe('Yes, asks you, or no, for each thing it may do.', 'Oui, te demande ou non, pour chaque chose qu’il peut faire.')),
          tile('who', kbe('Your customers always; strangers within a daily cap.', 'Tes clients toujours ; les inconnus dans un plafond par jour.')),
          tile('voice', kbe('Language and how a call is made; call it to test.', 'La langue et la façon dont un appel se fait ; appelle-le pour tester.')),
          tile('face', kbe('An animated face that speaks with its voice.', 'Un visage animé qui parle avec sa voix.'))))
    }
    const KbSpokesSheet = () => {
      const s = useStore()
      const all = KB_SPOKES_SECTIONS.reduce((a, g) => a.concat(g[1]), [])
      const section = all.indexOf(s.spokesSection) >= 0 ? s.spokesSection : 'overview'
      const go = (id) => set({ spokesSection: id })
      return h('div', { className: 'kb8-page', 'data-kb': 'spokes-sheet' },
        h('button', { type: 'button', className: 'kb8-primary', style: { alignSelf: 'flex-start', background: 'transparent', border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-primary)' }, onClick: () => set({ view: 'gallery' }) }, '‹ ' + kbe('Back to AI Agent Teams', 'Retour aux équipes d’agents IA')),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' } },
          h('span', { className: 'kb8-sp-avatar', 'aria-hidden': 'true' }, Icon('phone', 24)),
          h('span', { className: 'kb8-hd-txt' },
            h('span', { className: 'kb8-kaby-l1' },
              h('h1', { className: 'kb8-h1 kb8-hd-h1' }, kbe('Spokesperson', 'Porte-parole')),
              kbSoonChip()),
            h('span', { className: 'kb8-cf-sub' }, kbe('Answers your clients on the phone and on your website.', 'Répond à tes clients au téléphone et sur ton site.')))),
        h('div', { className: 'kb8-te' },
          h('nav', { className: 'kb8-snav', 'aria-label': kbe('Spokesperson’s sections', 'Sections du porte-parole') },
            KB_SPOKES_SECTIONS.map((g) => h('div', { key: g[0] || 'top', className: 'kb8-snav-g' },
              (g[0] !== '' ? h('span', { className: 'kb8-snav-h' }, kbSpokesWord(g[0])) : null),
              g[1].map((id) => h('button', { type: 'button', key: id, className: 'kb8-snav-i' + (section === id ? ' on' : ''), 'aria-current': section === id ? 'page' : undefined, 'data-kb': 'spokes-section', 'data-section': id, onClick: () => go(id) },
                Icon(KB_SPOKES_ICONS[id], 15), h('span', null, kbSpokesWord(id))))))),
          h('div', { className: 'kb8-te-pane', 'data-kb': 'spokes-pane', 'data-section': section }, kbSpokesPane(section, go))))
    }
    const KbKabyAgentSheet = (props) => {
      const s = useStore()
      // The session the app shows: it fixes the project, so the skills the registry lists (as the Skills page asks it).
      const kabyUs = (props !== null && props !== undefined) ? props.useSessions : null
      const kabySid = (typeof kabyUs === 'function') ? kabyUs((st) => (st.ids && st.ids.length ? st.ids[0] : null)) : null
      const tickPair = React.useState(0)
      const setTick = tickPair[1]
      React.useEffect(() => {
        const on = () => setTick((n) => n + 1)
        try { window.addEventListener('kb-kaby-profile', on) } catch (e) { /* no window */ }
        return () => { try { window.removeEventListener('kb-kaby-profile', on) } catch (e) { /* gone */ } }
      }, [])
      // The two counts of the mockup's menu: the connections Kaby holds (Messaging) and the apps connected to the account (Connectors). Nothing until they are read.
      const msgPair = React.useState(null)
      React.useEffect(() => {
        let alive = true
        const c = kbConnectSeam()
        if (c !== null) Promise.resolve(c.list()).then((got) => { if (alive) msgPair[1]((Array.isArray(got) ? got : []).filter((x) => x !== null && x !== undefined && (typeof x.agent === 'string' && x.agent !== '' ? x.agent : 'kaby') === 'kaby').length) }).catch(() => { /* no count */ })
        return () => { alive = false }
      }, [])
      kbUseConnRev()
      const appsScan = kbConnScan()
      const appsCount = appsScan !== null && appsScan.ok === true ? kbConnRowsOf(appsScan, [], () => true).connRows.filter((c) => c.real === true && c.account !== null).length : null
      const kabyCounts = { connect: msgPair[0], connectors: appsCount }
      // Mockup v9: the same twenty pages as any agent's sheet; an older address (voice, face, messaging, apps…) lands on the page that holds it.
      const section = kbV9Id(s.kabySection)
      let Panel = null
      try { const k = window.__KB_KABY__; Panel = k !== undefined && k !== null && typeof k.panel === 'function' ? k.panel() : null } catch (e) { Panel = null }
      const name = kbKabyCardName()
      let face = null
      try {
        const f = window.__KB_KABY_FACE__
        if (f !== undefined && f !== null && typeof f.svg === 'function') face = h('span', { className: 'kb8-kaby-face kb8-kaby-face-lg', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: f.svg(document, f.who(), 44).outerHTML } })
      } catch (e) { face = null }
      if (face === null) face = h('span', { className: 'kb8-kaby-face kb8-kaby-face-lg kb8-kaby-face-x', 'aria-hidden': 'true' }, Icon('kbBot', 26))
      // The same head and frame as any AI Agent of the list (the owner, 2026-12-06: « visually the same mockup as the other AI agents »):
      // back crumb, picture, name and chip, one line, then the state, « Ask Kaby » and the two columns (second menu, page).
      const kabyHeadName = (typeof name === 'string' && name !== '') ? name : 'Kaby'
      const kabyHeads = {
        overview: [kbe('Overview', 'Vue d’ensemble'), kbe('Your assistant. The default agent of Agent Teams: it cannot be deleted, everything else is set here like any agent.', 'Ton assistant. L’agent par défaut des équipes d’agents : il ne peut pas être supprimé, tout le reste se règle ici comme pour n’importe quel agent.')],
        conversations: [kbe('Conversations', 'Conversations'), kbConvHeadSub(kabyHeadName)],
        identity: [kbe('Identity', 'Identité'), kbe('How your assistant looks. It changes nothing about what Kaby can do, its rules or its memory.', 'Comment ton assistant se présente. Cela ne change rien à ce que Kaby peut faire, ni à ses règles, ni à sa mémoire.')],
        instructions: [kbe('Instructions', 'Instructions'), kbe('What Kaby follows in every chat. The platform’s rules always come first.', 'Ce que Kaby suit dans chaque conversation. Les règles de la plateforme passent toujours avant.')],
        vface: [kbe('Voice & face', 'Voix et visage'), kbe('How Kaby sounds and looks: in the chat, on the phone app and in calls.', 'Comment Kaby sonne et apparaît : dans le chat, sur l’app du téléphone et dans les appels.')],
        where: [kbe('Where it works', 'Où il travaille'), kbe('Where Kaby runs its turns.', 'Où Kaby fait tourner ses tours.')],
        permissions: [kbe('Permissions', 'Autorisations'), kbe('What Kaby may do in its chat on this computer without asking.', 'Ce que Kaby peut faire sans demander, dans son chat sur cet ordinateur.')],
        wake: [kbe('Wake-ups', 'Réveils'), kbe('Kaby wakes by itself through an ordinary automation. Nothing here is signed or kept.', 'Kaby se réveille de lui-même grâce à une automatisation ordinaire. Rien n’est signé ni gardé ici.')],
        skills: [kbt('kbui.skills'), kbe('Know-how Kaby can use: the skills turned on in the app.', 'Le savoir-faire que Kaby peut utiliser : les skills activées dans l’app.')],
        connectors: [kbe('Connectors', 'Connecteurs'), kbe('The apps Kaby can use on your behalf.', 'Les apps que Kaby peut utiliser pour toi.')],
        vault: [kbe('Vault', 'Coffre'), kbe('The vault items Kaby may use in your own chats.', 'Les éléments du coffre que Kaby peut utiliser dans tes propres conversations.')],
        insight: [kbt('kbui.insight'), kbe('What Kaby actually did.', 'Ce que Kaby a vraiment fait.')],
        quality: [kbe('Quality', 'Qualité'), kbe('How well Kaby answers.', 'La qualité des réponses de Kaby.')],
        settings: [kbe('Settings', 'Réglages'), kbe('How the agent is filed and how people start talking to it.', 'Comment l’agent est rangé et comment on commence à lui parler.')],
        danger: [kbe('Danger zone', 'Zone de danger'), kbe('Kaby cannot be deleted: its settings can be reset.', 'Kaby ne peut pas être supprimé : ses réglages peuvent être réinitialisés.')]
      }
      const kabyHead = kabyHeads[section] !== undefined ? kabyHeads[section] : null
      // The one action a page of the mockup has at the right of its head (the team's Skills and Connectors pages have the same two).
      const kabyHeadAct = section === 'conversations' ? kbConvHeadAct() : section === 'skills' ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'kaby-skills-browse', title: kbt('kbui.skill.repo'), onClick: () => { try { set({ view: 'skills' }) } catch (e) { /* page unavailable */ } } }, Icon('externalLink', 14), ' ' + kbe('Browse the repository', 'Parcourir le dépôt'))
        : (section === 'connectors' ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-kb': 'kaby-apps-connect', onClick: () => { try { set({ view: 'connectors' }) } catch (e) { /* page unavailable */ } } }, Icon('plus', 14), ' ' + kbe('Connect an app', 'Connecter une app')) : null)
      // The frame of the mockup v9, the same as any agent's sheet: header (crumb, face, name, state, Ask Kaby), then the menu beside the page.
      return h('div', { className: 'kb8-page kb9m kb9m-frame', 'data-kb-pw-default': '1120', 'data-kb': 'kaby-agent-sheet' },
        h('header', { className: 'top', 'data-kb': 'kaby-head' },
          h('div', { className: 'crumbrow' }, h('button', { type: 'button', className: 'crumb', 'data-kb': 'kaby-back', onClick: () => set({ view: 'gallery' }) }, Icon('chevronLeft', 14), kbe('Agent Teams', 'Équipes d’agents'))),
          h('button', { type: 'button', className: 'tile kfacetile', 'data-kb': 'kaby-tile', 'aria-label': kbe('Change the face', 'Changer le visage'), onClick: () => set({ kabySection: 'identity' }) }, h('span', { className: 'kft' }, face), h('span', { className: 'edit' }, Icon('pencil', 11))),
          h('div', { className: 'ttl' },
            h('div', { className: 'nm' }, h('h1', { className: 'kb8-th-name' }, kabyHeadName), h('span', { className: 'pill' }, kbe('Default agent', 'Agent par défaut'))),
            h('div', { className: 'meta', title: kbe('Your assistant · answers whatever no other agent holds · cannot be deleted', 'Ton assistant · répond à tout ce qu’aucun autre agent ne prend · ne peut pas être supprimé') }, kbe('Your assistant · answers whatever no other agent holds · cannot be deleted', 'Ton assistant · répond à tout ce qu’aucun autre agent ne prend · ne peut pas être supprimé'))),
          h('span', { className: 'sub' }, kbe('Saved', 'Enregistré')),
          h('span', { className: 'pill ok', 'data-kb': 'kaby-state' }, h('span', { className: 'd' }), kbe('Ready', 'Prêt')),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kb': 'kaby-ask-kaby', onClick: () => kbStartChatText(kbe('About my default agent, ' + kabyHeadName + ': ', 'À propos de mon agent par défaut, ' + kabyHeadName + ' : ')) }, kbe('Ask Kaby', 'Demander à Kaby')),
          h('button', { type: 'button', className: 'iconbtn', 'aria-label': kbe('Danger zone', 'Zone de danger'), 'data-kb': 'kaby-more', onClick: () => set({ kabySection: 'danger' }) }, Icon('more', 16))),
        h('div', { className: 'body', 'data-kb': 'team-sheet' },
          h(KbV9Nav, { current: section, counts: kabyCounts, label: kbe('Kaby’s sections', 'Sections de Kaby'), hook: 'kaby-section', onPick: (id) => set({ kabySection: id }) }),
          h('main', { className: 'main kb8-te-pane', 'data-kb': 'kaby-pane', 'data-section': section },
            (kabyHead !== null ? kbV9Head(kabyHead[0], kabyHead[1], kabyHeadAct) : null),
            kbKabyPane(section, Panel, typeof kabySid === 'string' ? kabySid : '', { name: kabyHeadName, face: face }))))
    }
    // A card of Kaby's pages in the spokesperson's and the team's own frame (`kb8-sp-card`): a title, one line, what it holds.
    const kbKabyCard = (title, sub, body, end, key) => h('section', { className: 'c4', key: key, 'data-kb': 'kaby-card' },
      h('div', { className: 'c4h' },
        h('span', { className: 'grow' }, h('strong', null, title), (sub ? h('span', { className: 'sub' }, sub) : null)),
        (end !== undefined ? end : null)),
      (body !== undefined ? body : null))
    // Kaby's Insight page: what the app measures without a team behind it, the project's and the workspace's figures (a team's page has the same two tabs).
    // « This agent » is not there: the ledger keeps its figures per team, and Kaby is not one.
    const KbKabyInsight = (props) => {
      const ctxPair = React.useState('projet')
      const ctx = ctxPair[0]
      const tabs = [{ cle: 'projet', nom: kbe('Project', 'Projet') }, { cle: 'ws', nom: kbe('Workspace', 'Espace de travail') }]
      return h('div', { 'data-kb': 'kaby-insight' },
        h('div', { className: 'row wrap4', style: { marginBottom: '14px' } },
          h('div', { className: 'seg', role: 'radiogroup', 'aria-label': kbe('Dashboard context', 'Contexte du tableau de bord') },
            tabs.map((o) => h('button', { key: o.cle, type: 'button', role: 'radio', 'aria-checked': String(ctx === o.cle), className: ctx === o.cle ? 'on' : '', 'data-kb': 'kaby-insight-ctx-' + o.cle, onClick: () => ctxPair[1](o.cle) }, o.nom)))),
        h('p', { className: 'fine', 'data-kb': 'kaby-insight-note' }, kbe('The figures are the project’s and the workspace’s: the ledger keeps them per team, and Kaby is not one.', 'Les chiffres sont ceux du projet et de l’espace de travail : le registre les garde par équipe, et Kaby n’en est pas une.')),
        h('div', { className: 'kbi-root' }, h(KbiProjetWsInsight, { key: ctx, variante: ctx, kyberId: null, rootId: null, sessionId: props.sessionId })))
    }
    // Kaby's Skills page: the skills the app has, as the Skills page of the app keeps them (`/kybernos-skills/skills`, with the toggle that renames SKILL.md). Kaby has no team
    // file to write: it uses every skill that is turned on, so « attached » here is « turned on » and « add » is « turn on ».
    const KbKabySkills = (props) => {
      const sid = (props !== null && props !== undefined && typeof props.sessionId === 'string') ? props.sessionId : ''
      const pair = React.useState({ phase: 'loading', list: [] })
      const qPair = React.useState('')
      const busyPair = React.useState('')
      const errPair = React.useState('')
      const morePair = React.useState({ on: false, off: false })
      const alive = React.useRef(true)
      const read = () => fetch('/kybernos-skills/skills' + (sid === '' ? '' : '?sessionId=' + encodeURIComponent(sid)), { credentials: 'same-origin', headers: { accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (alive.current) pair[1]((j !== null && j !== undefined && Array.isArray(j.skills)) ? { phase: 'ready', list: j.skills.filter((x) => x !== null && x !== undefined && typeof x.name === 'string') } : { phase: 'absent', list: [] }) })
        .catch(() => { if (alive.current) pair[1]({ phase: 'absent', list: [] }) })
      React.useEffect(() => { alive.current = true; read(); return () => { alive.current = false } }, [sid])
      const toggle = async (sk) => {
        if (sk.writable !== true || busyPair[0] !== '') return
        const k = sk.root + '/' + sk.name
        busyPair[1](k)
        errPair[1]('')
        try {
          const res = await fetch('/kybernos-skills/toggle', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(Object.assign({ root: sk.root, name: sk.name, active: sk.active !== true }, sid === '' ? {} : { sessionId: sid })) })
          const j = await res.json().catch(() => null)
          if (j === null || j.ok !== true) errPair[1](j !== null && typeof j.error === 'string' && j.error !== '' ? j.error : kbe('The Skills plugin did not accept the change.', 'Le plugin Skills n’a pas accepté le changement.'))
          await read()
        } catch (e) { errPair[1](errText(e)) }
        busyPair[1]('')
      }
      const browse = () => { try { set({ view: 'skills' }) } catch (e) { /* page unavailable */ } }
      const st = pair[0]
      if (st.phase === 'loading') return h('span', { className: 'kb8-sub', 'data-kb': 'kaby-skills-loading' }, kbe('Reading the skills…', 'Lecture des skills…'))
      if (st.phase === 'absent') return h('div', { className: 'kb8-sp', 'data-kb': 'kaby-skills' },
        kbKabyCard(kbe('The Skills plugin is not answering', 'Le plugin Skills ne répond pas'), kbe('Kaby uses every skill that is turned on in the app: they are listed on the Skills page.', 'Kaby utilise toutes les skills activées dans l’app : elles sont listées dans la page Skills.'), null,
          h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'kaby-skills-browse', onClick: browse }, kbe('Open Skills', 'Ouvrir les Skills'), ' ', Icon('chevronRight', 14))))
      const q = qPair[0].trim().toLowerCase()
      const sorted = st.list.slice().sort((a, b) => a.name.localeCompare(b.name))
      const on = sorted.filter((x) => x.active === true)
      const off = sorted.filter((x) => x.active !== true && (q === '' || (x.name + ' ' + String(x.description || '')).toLowerCase().indexOf(q) >= 0))
      const clip = (t) => { const x = String(t === undefined || t === null ? '' : t).replace(/\s+/g, ' ').trim(); return x.length > 150 ? x.slice(0, 147) + '…' : x }
      const LIMIT = 12
      const row = (sk, mode) => h('div', { className: 'kb8-sp-row', key: sk.root + '/' + sk.name, 'data-kb': 'kaby-skill-row', 'data-name': sk.name, 'data-active': sk.active === true ? '1' : '0', title: kbSkillSourceLabel(sk.source) },
        h('span', { className: 'kb8-sp-ic' }, Icon('sparkles', 16)),
        h('span', { className: 'kb8-sp-tx' }, h('strong', null, sk.name), (clip(sk.description) !== '' ? h('span', { className: 'sub' }, clip(sk.description)) : null)),
        sk.writable === true
          ? h('button', { type: 'button', className: 'kb8-chip kb8-chip-sm', 'data-kb': 'kaby-skill-toggle', disabled: busyPair[0] !== '', onClick: () => toggle(sk) }, busyPair[0] === sk.root + '/' + sk.name ? '…' : (mode === 'on' ? kbe('Turn off', 'Désactiver') : kbe('Turn on', 'Activer')))
          : h('span', { className: 'sub', title: kbe('This skill sits in a folder the app does not write to.', 'Cette skill est dans un dossier où l’app n’écrit pas.') }, kbe('Read-only', 'Lecture seule')))
      const list = (items, key, empty) => items.length === 0
        ? h('div', { className: 'sub', 'data-kb': 'kaby-skills-' + key + '-empty' }, empty)
        : h('div', { className: 'kb8-sp-list', 'data-kb': 'kaby-skills-' + key }, (morePair[0][key] === true ? items : items.slice(0, LIMIT)).map((x) => row(x, key)),
          (items.length > LIMIT && morePair[0][key] !== true ? h('div', { className: 'kb8-sp-row', key: 'more' }, h('button', { type: 'button', className: 'kb8-chip kb8-chip-sm', 'data-kb': 'kaby-skills-more', onClick: () => morePair[1](Object.assign({}, morePair[0], { [key]: true })) }, kbe('Show all ({n})', 'Tout voir ({n})').replace('{n}', String(items.length)))) : null))
      if (st.list.length === 0) return h('div', { className: 'kb8-sp', 'data-kb': 'kaby-skills' },
        kbKabyCard(kbe('No skill yet', 'Aucune skill'), kbe('No skill detected in the environment — install an AI agent team that declares one, or import one from the repository.', 'Aucune skill détectée dans l’environnement — installe une équipe d’agents IA qui en déclare, ou importes-en une depuis le dépôt.'), null))
      return h('div', { className: 'kb8-sp', 'data-kb': 'kaby-skills' },
        (errPair[0] !== '' ? h('div', { role: 'alert', className: 'kb8-sub', style: { color: 'var(--dsw-alias-state-error-primary)' }, 'data-kb': 'kaby-skills-error' }, kbt('kbui.skills.savefail') + errPair[0]) : null),
        kbKabyCard(kbe('Turned on · {n}', 'Activées · {n}').replace('{n}', String(on.length)), kbe('Kaby uses every one of these in its chats.', 'Kaby utilise chacune d’elles dans ses conversations.'),
          list(on, 'on', kbe('No skill is turned on. Turn one on below, or browse the repository.', 'Aucune skill n’est activée. Active-en une ci-dessous, ou parcours le dépôt.')), undefined, 'on'),
        kbKabyCard(kbe('Add', 'Ajouter'), kbe('Skills the app has but that are turned off. More are in the repository.', 'Les skills que l’app a mais qui sont désactivées. D’autres sont dans le dépôt.'),
          h('div', { className: 'kb8-sp-form' },
            h('input', { className: 'kb8-sp-in', type: 'search', value: qPair[0], placeholder: kbe('Search a skill', 'Chercher une skill'), 'aria-label': kbe('Search a skill', 'Chercher une skill'), 'data-kb': 'kaby-skills-search', onChange: (e) => qPair[1](e.target.value) }),
            list(off, 'off', q !== '' ? kbe('No skill matches.', 'Aucune skill ne correspond.') : kbe('Every skill the app has is turned on.', 'Toutes les skills de l’app sont activées.'))), undefined, 'off'))
    }
    // Kaby's Connectors page: the apps connected to the account (the same read, the same rows and the same connect / disconnect as a team's page).
    // Kaby has no list of its own to choose from: it may use every connected app, and asks before it sends, publishes or pays (its Permissions page says so).
    const KbKabyApps = () => {
      kbUseConnRev()
      const armPair = React.useState(null)
      const actPair = React.useState(null)
      const scan = kbConnScan()
      const rows = kbConnRowsOf(scan, [], () => true).connRows.filter((c) => c.real === true && c.account !== null)
      const agir = (c) => kbConnActionOf(c, armPair[0], armPair[1], actPair[1])
      const pill = { fontSize: '11px', borderRadius: '999px', padding: '3px 10px', border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' }
      const note = scan === null ? kbe('Reading the Composio connections…', 'Lecture des connexions Composio…')
        : (scan.configured === false ? kbe('No Composio key configured on this machine: no real connection can be listed.', 'Aucune clé Composio configurée sur cet ordinateur : aucune connexion réelle ne peut être listée.')
          : (rows.length === 0 ? kbe('No app connected yet. Connect one with the button above.', 'Aucune app connectée pour l’instant. Connectes-en une avec le bouton ci-dessus.') : null))
      return h('div', { className: 'kb8-sp', 'data-kb': 'kaby-apps' },
        kbKabyCard(scan === null ? kbe('Your connected apps', 'Tes apps connectées') : kbe('Your connected apps · {n}', 'Tes apps connectées · {n}').replace('{n}', String(rows.length)),
          kbe('The whole account. Kaby may use all of them, and asks before it sends, publishes or pays.', 'Tout le compte. Kaby peut toutes les utiliser, et demande avant d’envoyer, de publier ou de payer.'),
          h(React.Fragment, null,
            (note !== null ? h('div', { className: 'sub', 'data-kb': 'kaby-apps-note' }, note) : null),
            (rows.length > 0 ? h('div', { className: 'kb8-sp-list', 'data-kb': 'kaby-apps-list' }, rows.map((c) => {
              const armed = armPair[0] === c.key
              const live = c.state === 'ACTIVE' || c.state === 'READY'
              const act = actPair[0] !== null && actPair[0].key === c.key ? actPair[0] : null
              return h('div', { className: 'kb8-sp-row', key: c.key, 'data-kb': 'kaby-app-row', 'data-slug': c.slug },
                h(KbConnTile, { slug: c.slug, name: c.name }),
                h('span', { className: 'kb8-sp-tx' }, h(KbConnName, { slug: c.slug }), h('span', { className: 'sub' }, c.meta)),
                (live ? null : h('span', { style: pill }, c.state)),
                h('button', { type: 'button', className: 'kb8-iconbtn', 'data-kb': 'kaby-app-disconnect', 'data-arm': armed ? '1' : '0', style: { width: '28px', height: '28px', flex: '0 0 auto' }, title: armed ? kbt('kbui.conn.confirm') : kbt('kbui.conn.disable'), 'aria-label': (armed ? kbt('kbui.conn.confirm') : kbt('kbui.conn.disable')) + kbfSep() + kbAppName(c.slug), onClick: () => agir(c) }, Icon(armed ? 'check' : 'x', 15)),
                (act !== null ? h('div', { className: 'sub', 'data-kb': 'kaby-app-state', style: Object.assign({ flexBasis: '100%' }, act.etat === 'err' ? { color: 'var(--dsw-alias-state-error-primary)' } : {}) }, act.message, (act.lien ? h('a', { href: act.lien, target: '_blank', rel: 'noopener', style: { marginInlineStart: '8px' } }, kbt('kbui.conn.openlink')) : null)) : null))
            })) : null))))
    }
    const kbKabyPane = (section, Panel, sid, me) => {
      const go = (id) => set({ kabySection: id })
      const who = (me !== undefined && me !== null) ? me : { name: 'Kaby', face: null }
      if (section === 'overview') return h(KbV9KabyOverview, { key: 'overview', onGo: go, name: who.name, pic: who.face })
      if (section === 'connect') return h(KbV9ConnectPage, { key: 'connect', agent: 'kaby', name: who.name })
      if (section === 'calls') return h(KbV9CallsPage, { key: 'calls', agent: 'kaby', name: who.name, voice: kbV9KabyVoice(), onGo: go, test: () => kbCallTest('kaby', who.name, { voice: kbKabyCallVoice() }) })
      if (section === 'members') return h(KbV9KabyMembers, { key: 'members', name: who.name, pic: who.face, onOpen: () => go('identity') })
      if (section === 'workflows') return h(KbV9KabyWorkflows, { key: 'workflows', name: who.name, pic: who.face })
      if (section === 'widget') return h(KbWidgetSoon, { key: 'widget', who: 'kaby' })
      if (section === 'vface') return Panel === null ? h('div', { className: 'kb9-empty', 'data-kb': 'kaby-sheet-absent' }, kbe('Kaby’s settings come with the “Kaby, yours” plugin, which is not running here.', 'Les réglages de Kaby viennent avec le plugin « Kaby, à toi », qui ne tourne pas ici.')) : h('div', { className: 'kb8-kaby-parts', key: 'vface' }, h(Panel, { section: 'vface' }))
      if (section === 'danger') return Panel === null ? null : h('div', { className: 'kb8-kaby-parts', key: 'danger' }, h(Panel, { section: 'reset' }))
      if (section === 'conversations') return h(KbConversations, { key: 'conversations', agent: 'kaby' })
      if (section === 'instructions') return h(KbKabyInstructions, { key: 'instructions' })
      // Not built for Kaby yet: drawn as the mockup draws them, every control off, and said to be coming (as the spokesperson's pages are).
      if (section === 'model') return kbAutoUi('KabyModel', { key: 'model', name: who.name }) || h(KbV9KabyModel, { key: 'model', name: who.name, body: kabyModelSoon(), settings: kabyModelSetSoon() })
      if (section === 'settings') return h('div', { className: 'kb8-sp', key: 'settings', 'data-kb': 'kaby-settings' },
        kbSoonBanner(kbe('How the agent is filed and how people start talking to it. Nothing here works yet for Kaby.', 'Comment l’agent est rangé et comment on commence à lui parler. Rien ici ne fonctionne encore pour Kaby.')),
        kbSoonCard(kbe('Category', 'Catégorie'), null, kbSoonSeg([['sales', 'Sales'], ['marketing', 'Marketing'], ['support', 'Support'], ['finance', 'Finance'], ['eng', 'Engineering']], 'sales'), 'cat'),
        kbSoonCard('Tags', kbe('Up to 10 tags, 1–30 characters each.', 'Jusqu’à 10 étiquettes, de 1 à 30 caractères.'), kbSoonField('', '', kbe('+ add', '+ ajouter'), 'tag'), 'tags'),
        kbSoonCard(kbe('Conversation starters', 'Cartes de départ'), kbe('Up to 10. Each one shows as a card in the chat: icon, name, and what it asks for.', 'Jusqu’à 10. Chacune s’affiche comme une carte dans le chat : icône, nom, et ce qu’elle demande.'), null, 'starters'))
      // What Kaby already does on its own, said in the same cards (nothing to set here: the app holds it).
      if (section === 'skills') return h(KbKabySkills, { key: 'skills', sessionId: sid })
      if (section === 'connectors') return h(KbKabyApps, { key: 'connectors' })
      if (section === 'vault') return kbVaultScope('chats', 'kaby', 'Kaby')
      if (section === 'insight') return h(KbKabyInsight, { key: 'insight', sessionId: sid })
      if (section === 'quality') return h('div', { className: 'kb8-sp', key: section, 'data-kb': 'kaby-' + section },
        kbKabyCard(kbe('Not measured for Kaby yet', 'Pas encore mesuré pour Kaby'), kbe('These figures come from a team’s runs.', 'Ces chiffres viennent des exécutions d’une équipe.')))
      if (KB_KABY_PARTS.indexOf(section) < 0) return null
      if (Panel === null) return h('div', { className: 'kb9-empty', 'data-kb': 'kaby-sheet-absent' }, kbe('Kaby’s settings come with the “Kaby, yours” plugin, which is not running here.', 'Les réglages de Kaby viennent avec le plugin « Kaby, à toi », qui ne tourne pas ici.'))
      return h('div', { className: 'kb8-kaby-parts', key: section }, h(Panel, { section: section }))
    }
    // Kaby's Model page and Model settings, drawn as the mockup draws them and said to be coming: Kaby talks with the model picked in the chat.
    const kabyModelSoon = () => h('div', { className: 'kb8-sp', key: 'model', 'data-kb': 'kaby-model' },
        kbSoonBanner(kbe('Today Kaby talks with the model you pick in the chat’s model selector. Its own model, with a fallback, will be set here.', 'Aujourd’hui Kaby parle avec le modèle que tu choisis dans le sélecteur de modèle du chat. Son propre modèle, avec un repli, se réglera ici.')),
        kbSoonCard(kbe('Primary', 'Principal'), kbe('The model Kaby answers with.', 'Le modèle avec lequel Kaby répond.'),
          h('div', { className: 'kb8-sp-list' }, kbSoonRow('cpu', kbe('Picked in the chat', 'Choisi dans le chat'), kbe('The chat’s model selector.', 'Le sélecteur de modèle du chat.'), null, 'p')), 'primary'),
        kbSoonCard(kbe('Fallback', 'Repli'), kbe('The model that takes over when the primary does not answer.', 'Le modèle qui prend le relais quand le principal ne répond pas.'),
          h('div', { className: 'kb8-sp-list' }, kbSoonRow('cpu', kbe('No fallback', 'Pas de repli'), null, null, 'f')), 'fallback'))
    const kabyModelSetSoon = () => h('div', { className: 'kb8-sp', key: 'modelsettings', 'data-kb': 'kaby-modelsettings' },
        kbSoonBanner(kbe('How Kaby gets its model. Nothing here works yet.', 'Comment Kaby obtient son modèle. Rien ici ne fonctionne encore.')),
        kbSoonCard(kbe('Who picks the models', 'Qui choisit les modèles'), null,
          h('div', { className: 'kb8-sp-form' },
            h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kbe('Mode', 'Mode')), kbSoonSeg([['manual', kbe('Manual', 'Manuel')], ['auto', kbe('All auto', 'Tout auto')]], 'manual')),
            h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kbe('Priority', 'Priorité')), kbSoonSeg([['cost', kbe('Cost', 'Coût')], ['balanced', kbe('Balanced', 'Équilibré')], ['quality', kbe('Quality', 'Qualité')]], 'balanced'))), 'who'),
        kbSoonCard(kbe('Replace failed models with equivalent ones', 'Remplacer les modèles en panne par des équivalents'), kbe('When Kaby stops getting answers, it moves to the closest model. Every change is listed and can be undone.', 'Quand Kaby n’obtient plus de réponse, il passe au modèle le plus proche. Chaque changement est listé et peut être défait.'), kbSoonSwitch(false, kbe('Replace failed models', 'Remplacer les modèles en panne')), 'replace'))


    // The page a team's sheet opens at, set just before it opens. Null: its first page.
    const kbTeamOpenAt = { page: null }
    /** What the screens of « AI Agents » (kybernos-db, screens/agents.js) know of one entry: a plain copy, nothing of the file but what the lists show. */
    const kbAgentRow = (it, live, fav) => {
      const k = it.k
      const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
      const roles = Array.isArray(k.roles) === true ? k.roles : []
      return {
        key: it.rootPath + '/' + String(k.id), id: String(k.id), name: String(ui.name || k.id), mission: typeof k.mission === 'string' ? k.mission : '', category: typeof ui.category === 'string' ? ui.category : '',
        coordinator: typeof ui.coordinator === 'string' ? ui.coordinator.slice(0, 64) : '',
        tags: Array.isArray(ui.tags) ? ui.tags.map(String) : [], at: typeof k.createdAt === 'number' && k.createdAt > 0 ? k.createdAt : 0, live: live === 'LIVE' ? 'live' : '', fav, failed: kbTeamFailedRoles(it.rootId, k),
        pic: kbHasAvatar(ui) === true ? kbAvatarUrl(it.rootId, k.id) + (ui.avatarAt ? '&v=' + encodeURIComponent(ui.avatarAt) : '') : '',
        look: { own: typeof ui.icon === 'string' && ui.icon !== '', color: kbHex(ui.color), nodes: Array.isArray(kbIconCache[ui.icon || KB_DEFAULT_ICON]) ? kbIconCache[ui.icon || KB_DEFAULT_ICON] : null },
        steps: Array.isArray(k.stages) ? k.stages.length : 0, skills: [...new Set([].concat(Array.isArray(k.skillsDeclared) ? k.skillsDeclared : [], Array.isArray(k.skills) ? k.skills : []).map((x) => typeof x === 'string' ? x : String((x !== null && typeof x === 'object' && x.name) || '')).filter((x) => x !== ''))].slice(0, 24),
        starters: (Array.isArray(ui.starters) ? ui.starters : []).map((x) => typeof x === 'string' ? x : String((x !== null && typeof x === 'object' && (x.title || x.label || x.text || x.prompt)) || '')).filter((x) => x !== '').slice(0, 12), removable: it.rootId === 'installed' && k.id !== 'digital-clone',
        members: roles.filter((r) => r !== null && typeof r === 'object').map((r) => ({ id: String(r.id), name: String((ui.roleNames || {})[String(r.id)] || r.name || r.id), kind: typeof r.kind === 'string' ? r.kind : '', job: typeof r.prompt === 'string' ? r.prompt.slice(0, 600) : '', model: typeof r.model === 'string' ? r.model : '', fallback: typeof r.fallback === 'string' ? r.fallback : '', pic: ui.members !== null && typeof ui.members === 'object' && ui.members[String(r.id)] ? kbMemberAvatarUrl(it.rootId, k.id, String(r.id), String(ui.members[String(r.id)].avatarAt || '0')) : '' })),
      }
    }
    /** The pages of a team's sheet those screens may open, by the names of its menu (`v9Tab`, 12-team-quality-score.js). */
    const kbAgentPages = () => ({ instructions: 'Instructions', members: 'Roles', identity: 'Identity', workflows: 'Workflow', voice: 'VoiceFace', calls: 'Calls', connect: 'Messaging', widget: KBW_PUBLIC_RUNTIME === true ? kbt('kbw.tab') : 'WidgetSoon', model: 'Model', skills: kbt('kbui.skills'), connectors: kbt('kbui.connecteurs'), vault: 'Vault', where: 'Where', permissions: 'Permissions', wake: 'Wake', insight: kbt('kbui.insight'), quality: kbt('kbui.quality'), conversations: 'Conversations', settings: 'Settings', danger: 'Danger Zone' })
    /** A name, a category or a mission changed on those screens: written by the two routes the sheet itself uses, with everything else left as it is. */
    const kbAgentSave = async (it, v) => (await kbAgentTurn(it, (now) => {
      const ui = (now.k.ui !== null && now.k.ui !== undefined) ? now.k.ui : {}
      const text = (x) => typeof x === 'string' ? x : ''
      if (typeof v.mission === 'string') return host.call('kybers/save', { path: now.k.file, mission: v.mission, roles: {} })
      if (typeof v.coordinator === 'string' && v.coordinator !== '') {
        const ids = (Array.isArray(now.k.roles) ? now.k.roles : []).map((r) => (r !== null && typeof r === 'object' ? String(r.id) : ''))
        if (!ids.includes(v.coordinator)) return { ok: false, error: 'unknown coordinator' }
      }
      return host.call('kybers/ui-save', { rootId: now.rootId, kyberId: now.k.id, name: typeof v.name === 'string' ? v.name : text(ui.name), icon: text(ui.icon), color: text(ui.color), category: typeof v.category === 'string' ? v.category : text(ui.category), hosted: ui.hosted === true, ...(typeof v.coordinator === 'string' ? { coordinator: v.coordinator } : {}) })
    })).ok
    /** The screens kybernos-db draws for « AI Agents » and « Teams », when that bundle is there. */
    const kbAgentScreens = () => { try { const S = window.__KB_TABLES__ && window.__KB_TABLES__.Agents; return typeof S === 'function' ? S : null } catch (e) { return null } }
    const KB_AGENT_SCREENS_TRIES = 10
    /** Those screens (`find` reads them), asked for again while kybernos-db loads: `undefined` until known, `null` when that bundle is not there. */
    const useKbScreens = (find) => {
      const [at, setAt] = React.useState(() => ({ found: find(), tries: 0 }))
      React.useEffect(() => {
        if (at.found !== null || at.tries >= KB_AGENT_SCREENS_TRIES) return undefined
        const timer = window.setTimeout(() => setAt((v) => ({ found: find(), tries: v.tries + 1 })), 100)
        return () => window.clearTimeout(timer)
      }, [at])
      return at.found !== null ? at.found : at.tries < KB_AGENT_SCREENS_TRIES ? undefined : null
    }
    /** What a module needs to show the core's own conversation over its screens, or null when this page was not given the means. */
    const kbScreenChat = (props) => (props !== null && props !== undefined && typeof props.renderSlot === 'function' ? { Chat: KbBusinessChat, runtime: { SessionProvider: props.SessionProvider, renderSlot: props.renderSlot } } : null)
    /** The face of Kaby as a picture those screens can show. Empty when it cannot be drawn: they have an icon. */
    const kbKabyPic = () => { try { const f = window.__KB_KABY_FACE__; return f ? 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(f.svg(document, f.who(), 48))) : '' } catch (e) { return '' } }

    const TeamsHub = (props) => {
      const s = useStore()
      // Libelles des deux racines connues, cote client : la moitie hote du plugin
      // n'est chargee qu'au demarrage de DSH, donc son libelle peut etre celui
      // d'hier (« Installes · home DSH ») dans une page anglaise.
      const KB_ROOT_LABELS = { installed: kbt('kbui.root.installed'), workspace: kbt('kbui.root.workspace') }
      const teamsOf = (data) => {
        const list = []
        for (const root of (data !== null && data !== undefined ? data.roots : null) || []) {
          const rootPath = (typeof root.path === 'string' && root.path.length > 0) ? root.path : String(root.id)
          const rootLabel = (KB_ROOT_LABELS[root.id] !== undefined)
            ? KB_ROOT_LABELS[root.id]
            : ((typeof root.label === 'string' && root.label.length > 0) ? root.label : rootPath)
          for (const k of root.kybers || []) list.push({ rootId: root.id, rootPath: rootPath, rootLabel: rootLabel, k })
        }
        return list
      }
      const teams = teamsOf(s.data)
      // Kyber relie au chat courant (le host l'expose deja : « with audit » cote
      // menu) : la galerie ne le montrait pas, on ne pouvait pas savoir quel kyber
      // travaillait dans la conversation ouverte.
      const activeIds = (s.data !== null && s.data !== undefined && Array.isArray(s.data.active))
        ? s.data.active.map((a) => ((a !== null && a !== undefined && typeof a.id === 'string') ? a.id : null))
        : []
      // Unified Teams toolbar: search, category (facet type), sort+direction persisted.
      const tbTeams = useToolbarState('teams', { sort: 'recent', viewMode: 'cards' })
      const q = tbTeams[0].query
      const setQ = (v) => tbTeams[1]({ query: v })
      const cat = (Array.isArray(tbTeams[0].types) && tbTeams[0].types.length > 0) ? tbTeams[0].types[0] : 'All'
      // Tri de la galerie. « A → Z » est le defaut : c'est le seul ordre qui ne
      // bouge pas quand on installe ou quand un agent demarre, donc celui qu'on
      // peut chercher des yeux.
      const sort = tbTeams[0].sort
      const setSort = (v) => tbTeams[1]({ sort: v })
      // Sens EFFECTIF de la liste des Kybers. La barre part sur « desc » (base
      // commune a toutes les pages) alors que le comparateur ci-dessous ignorait
      // le sens : le bandeau annoncait « Nom Z → A » pendant que la liste restait
      // A → Z, et cliquer Ascendant ou Descendant ne changeait rien. Le tri de la
      // page Projets a recu ce correctif, pas celui-ci. Meme regle : sans choix
      // explicite de l'utilisateur (dirTouched), un tri alphabetique part de
      // A → Z et un tri par compteur part du plus grand.
      const teamsDir = (tbTeams[0].dirTouched === true)
        ? (tbTeams[0].dir === 'asc' ? 'asc' : 'desc')
        : ((sort === 'agents' || sort === 'recent') ? 'desc' : 'asc')
      const tbTeamsView = Object.assign({}, tbTeams[0], { dir: teamsDir })
      const onTeamsUpdate = (patch) => {
        const next = (patch !== null && patch !== undefined && typeof patch === 'object' && patch.dir !== undefined)
          ? Object.assign({}, patch, { dirTouched: true })
          : patch
        tbTeams[1](next)
      }
      const tbMarket = useToolbarState('marketplace', { sort: 'name', viewMode: 'cards' })
      const marketSort = tbMarket[0].sort
      const marketQ = tbMarket[0].query
      // Sens EFFECTIF du Marketplace : tbMarket[0].dir etait ignore par le
      // comparateur, donc « Ascending » / « Descending » ne changeaient rien a
      // l'ecran pendant que le resume annoncait « Name Z -> A ». Meme regle que
      // la liste des Kybers : sans choix explicite (dirTouched), un tri
      // alphabetique part de A -> Z et un tri par compteur du plus grand.
      const marketDir = (tbMarket[0].dirTouched === true)
        ? (tbMarket[0].dir === 'asc' ? 'asc' : 'desc')
        : (marketSort === 'agents' ? 'desc' : 'asc')
      const tbMarketView = Object.assign({}, tbMarket[0], { dir: marketDir })
      const onMarketUpdate = (patch) => {
        const next = (patch !== null && patch !== undefined && typeof patch === 'object' && patch.dir !== undefined)
          ? Object.assign({}, patch, { dirTouched: true })
          : patch
        tbMarket[1](next)
      }
      const newMenuPair = React.useState(false)
      const newMenu = newMenuPair[0]
      const setNewMenu = newMenuPair[1]
      const hubTabPair = React.useState((s.view === 'marketplace' ? 'marketplace' : 'teams'))
      const hubTab = hubTabPair[0]
      const setHubTab = hubTabPair[1]
      const previewPair = React.useState(null)
      const preview = previewPair[0]
      const setPreview = previewPair[1]
      const marketBusyPair = React.useState(null)
      const marketBusy = marketBusyPair[0]
      const setMarketBusy = marketBusyPair[1]
      // Le catalogue DISTANT (kybernos.app) : lu une fois a l'ouverture de
      // l'onglet, jamais substitue en silence a la fixture locale. `null` =
      // pas encore lu ; `{ ok:false, motif }` = pas repondu, et on le dit.
      const marketCloudPair = React.useState(null)
      const marketCloud = marketCloudPair[0]
      const setMarketCloud = marketCloudPair[1]
      // The same reading, for the shared screens and the actions they ask for: never trust an install request that names an item this reading did not give.
      const marketCloudRef = React.useRef(null)
      // One template installation at a time, even before React renders the next state.
      const marketBusyRef = React.useRef(null)
      const hubNoticePair = React.useState('')
      const hubNotice = hubNoticePair[0]
      const setHubNotice = hubNoticePair[1]
      const helpPair = React.useState(false)
      const helpOpen = helpPair[0]
      const setHelpOpen = helpPair[1]
      React.useEffect(() => {
        // (01/10) L'onglet hub « insight » n'existe plus : un hubTab résiduel
        // « insight » (état React d'un rendu antérieur) retombe sur « teams ».
        if (hubTab === 'insight') setHubTab('teams')
        if (s.view === 'marketplace' && hubTab !== 'marketplace') setHubTab('marketplace')
        else if ((s.view === 'gallery' || s.view === 'kybers') && hubTab !== 'teams') setHubTab('teams')
      }, [s.view])
      kbUseIconsRev()
      React.useEffect(() => { kbLoadIconNodes() }, [])
      const screens = useKbScreens(kbAgentScreens)
      const screenAct = React.useRef(() => undefined)
      React.useEffect(() => {
        const mine = (op, arg) => screenAct.current(op, arg)
        window.__KB_AGENTS__ = mine
        return () => { if (window.__KB_AGENTS__ === mine) delete window.__KB_AGENTS__ }
      }, [])
      const livePair = React.useState({ state: 'init', members: null })
      const live = livePair[0]
      const setLive = livePair[1]
      React.useEffect(() => {
        let dead = false
        const run = async () => {
          try {
            const hasRemote = (typeof ctx !== 'undefined' && ctx !== null && ctx.remote !== null && ctx.remote.agentTeams !== null && ctx.remote.agentTeams !== undefined)
            if (hasRemote === false) { if (dead === false) setLive({ state: 'absent', members: null }); return }
            // `snap.current` n'existe pas dans cette version de DSH : le statut
            // etait toujours « none », donc aucune pastille LIVE/IDLE n'apparaissait
            // sur les cartes. Meme source de verite que le reste du plugin.
            let sid = null
            try { sid = kbCurrentSessionId() } catch (e2) { sid = null }
            if (sid === null || sid === undefined) { if (dead === false) setLive({ state: 'none', members: null }); return }
            const view = await ctx.remote.agentTeams.view(kbLeadSessionId(String(sid)))
            if (dead === false) setLive({ state: 'ok', members: kbRosterOf(view) })
          } catch (e) { if (dead === false) setLive({ state: 'error', members: null }) }
        }
        run()
        return () => { dead = true }
      }, [])
      const liveMembers = (live.state === 'ok' && Array.isArray(live.members) === true) ? live.members : []
      const liveForKyber = (kyber) => {
        const roles = Array.isArray(kyber.roles) ? kyber.roles : []
        const matched = []
        for (const r of roles) {
          const rid = String(r.id || '').toLowerCase()
          for (const m of liveMembers) if (String(m.name || '').toLowerCase() === rid) { matched.push(m); break }
        }
        if (matched.length === 0) return { status: 'OFF', members: [] }
        const running = matched.filter((m) => m.status === 'running').length
        return { status: running > 0 ? 'LIVE' : 'IDLE', members: matched }
      }
      const teamCats = []
      for (const { k } of teams) {
        const c = (k.ui !== null && k.ui !== undefined && typeof k.ui.category === 'string' && k.ui.category.length > 0) ? k.ui.category : null
        if (c !== null && teamCats.indexOf(c) < 0) teamCats.push(c)
      }
      teamCats.sort()
      const hasHosted = teams.some(({ k }) => k.ui !== null && k.ui !== undefined && k.ui.hosted === true)
      // Kybernos Hosted est masque pour le moment (KB_SHOW_HOSTED) : la puce de
      // filtre le reste aussi, sinon elle rouvre une surface qu'on a cachee
      // (constate sur la capture : « Hosted » s'affichait sous les categories).
      const CHIPS = ['All'].concat(teamCats).concat(hasHosted === true && KB_SHOW_HOSTED === true ? [kbt('kbui.hosted')] : [])
      // Favoris (étoile) des kybers : map localStorage lue au rendu, rechargée
      // après chaque bascule. Le groupement par racine ne bouge pas — seul
      // l’ordre à l’intérieur de chaque groupe met les favoris en tête. Défini
      // AVANT `shown` : l’étoile de la barre y est lue pour filtrer.
      const kyFavPair = React.useState(() => kbFavRead())
      const kyFavs = kyFavPair[0]
      const setKyFavs = kyFavPair[1]
      const kyFavToggle = (id) => { setKyFavs(kbFavToggle('kybers', id)) }
      const kyFavId = (it) => it.rootPath + '/' + it.k.id
      const kyFavOf = (it) => kbFavOn(kyFavs, 'kybers', kyFavId(it)) === true
      // Fiche « Partager » d'un kyber : l'état porte {kind, id, titre} ; la fiche
      // est rendue en portail à la fin de la page.
      const sharePair = React.useState(null)
      const shareItem = sharePair[0]
      const setShareItem = sharePair[1]
      const partagerKyber = (it, ancre) => {
        const ui0 = (it.k.ui !== null && it.k.ui !== undefined) ? it.k.ui : {}
        setShareItem({ kind: 'kyber', id: it.rootPath + '/' + it.k.id, titre: ui0.name ? ui0.name : it.k.id, anchor: ancre === undefined ? null : ancre })
      }
      const shown = teams.filter(({ k, rootPath }) => {
        const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
        const name = ui.name ? ui.name : k.id
        const catOf = typeof ui.category === 'string' ? ui.category : ''
        if (q !== '' && (name + ' ' + (k.mission || '') + ' ' + (Array.isArray(ui.tags) ? ui.tags.join(' ') : '')).toLowerCase().indexOf(q.toLowerCase()) < 0) return false
        if (cat === kbt('kbui.hosted')) return ui.hosted === true
        if (cat !== 'All' && catOf !== cat) return false
        // L’étoile de la barre filtre le MÊME magasin que les étoiles de cartes
        // (scope `kybers` de kybernos.favorites.v1). Elle restait décorative :
        // son état `fav` n’était lu nulle part, la liste ne bougeait pas.
        if (tbTeams[0].fav === true && kbFavOn(kyFavs, 'kybers', rootPath + '/' + k.id) !== true) return false
        return true
      })
      // Tri explicite : sans lui l'ordre etait celui du disque, donc il changeait
      // a chaque installation et apres chaque demarrage d'agent.
      const compareKyber = (x, y) => {
        const nameOf = (it) => String((it.k.ui && it.k.ui.name) ? it.k.ui.name : it.k.id)
        const countOf = (it) => { const lv2 = liveForKyber(it.k); const n2 = Array.isArray(it.k.roles) ? it.k.roles.length : 0; return lv2.members.length > 0 ? lv2.members.length : n2 }
        const catOf2 = (it) => String((it.k.ui && it.k.ui.category) ? it.k.ui.category : '\uffff')
        const createdOf = (it) => {
          const ts = (it.k && typeof it.k.createdAt === 'number' && it.k.createdAt > 0)
            ? it.k.createdAt
            : ((it.k && typeof it.k.updatedAt === 'number' && it.k.updatedAt > 0) ? it.k.updatedAt : 0)
          return ts
        }
        let cmp = 0
        if (sort === 'recent') cmp = createdOf(x) - createdOf(y)
        else if (sort === 'agents') cmp = countOf(x) - countOf(y)
        else if (sort === 'category') cmp = catOf2(x).localeCompare(catOf2(y), undefined, { sensitivity: 'base' })
        if (cmp === 0) cmp = nameOf(x).localeCompare(nameOf(y), undefined, { sensitivity: 'base' })
        return cmp * (teamsDir === 'asc' ? 1 : -1)
      }
      // Sort teams in one unified list (favourites first, then active sort comparator) so cards flow cleanly in one grid without unlabelled gaps between roots.
      const ordered = shown.slice().sort((x, y) => {
        const fx = kyFavOf(x) === true ? 1 : 0
        const fy = kyFavOf(y) === true ? 1 : 0
        if (fx !== fy) return fy - fx
        return compareKyber(x, y)
      })
      const open = (it) => { set({ view: 'teamedit', detailPath: it.k.file, detailRoot: it.rootId }); try { if (layoutSvc !== undefined && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function') layoutSvc.selectPanel('kybers') } catch (e) { } }
      // Pagination : la grille rendait les 20+ kybers d'un coup. Meme reglage que
      // les projets (9 par page), et la pagination se masque s'il n'y a qu'une page.
      const vp = usePagedView(ordered.length, 9, tbTeams[0].viewMode, (m) => tbTeams[1]({ viewMode: m }))
      const pageShown = vp.slice(ordered)
      // Carte d'un kyber. Extraite du `map` pour pouvoir grouper la grille par
      // racine (installe / depot) sans dupliquer le balisage.
      const cardOf = (entry, ci) => {
        const rootId = entry.rootId
        const rootPath = entry.rootPath
        const rootLabel = entry.rootLabel
        const k = entry.k
        const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
        const name = ui.name ? ui.name : k.id
        const color = ui.color ? ui.color : null
        const n = (Array.isArray(k.roles) === true ? k.roles.length : 0)
        const lv = liveForKyber(k)
        const agentCount = lv.members.length > 0 ? lv.members.length : n
        const catOf = typeof ui.category === 'string' && ui.category.length > 0 ? ui.category : null
        const tags = Array.isArray(ui.tags) ? ui.tags : []
        const hosted = ui.hosted === true
        const isActive = activeIds.indexOf(k.id) >= 0
        const icon = ui.icon ? ui.icon : KB_DEFAULT_ICON
        // The category and the tags are one quiet line under the name; no mission is no line (« (no mission declared) » said nothing).
        const sub = [catOf].concat(tags.map((t) => '#' + t)).filter((x) => x !== null && x !== '').join(' · ')
        const mission = kbShortDesc(k.mission, '')
        const avatar = (kbHasAvatar(ui) === true ? h('img', { src: kbAvatarUrl(rootId, k.id) + (ui.avatarAt ? '&v=' + encodeURIComponent(ui.avatarAt) : ''), alt: '', onError: (ev) => { try { ev.currentTarget.style.display = 'none' } catch (e) { /* img */ } }, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' } }) : null)
        return h('div', { className: 'kb8-card kb8-cmp kb8-kyber kb8-cf' + kbIn(ci), key: rootPath + '/' + k.id, 'data-kb': 'kyber-card', 'data-root': rootPath, style: kbCfVars(color) === null ? undefined : kbCfVars(color), onClick: () => open({ rootId, k, rootLabel }) },
          kbCfWatermark(icon),
          h('div', { className: 'kb8-cf-top' }, kbCfIcon(color, icon, avatar, isActive === true), h('span', { className: 'kb8-cf-txt' }, h('span', { className: 'kb8-name' }, name), sub === '' ? null : h('span', { className: 'kb8-cf-sub', title: sub }, sub))),
          mission === '' ? null : h('p', { className: 'kb8-desc' }, mission),
          // The foot: the number of agents, where the team runs (the badge that used to wait for a hover in the actions row is always
          // there, so two cards can be compared at a glance: a cloud when the team also exists as Hosted, a screen when it is local) and
          // its state (a dot: green when live). Each figure says its word on hover. The actions are drawn over it on hover or focus.
          h('div', { className: 'kb8-cf-foot' },
            h('span', { className: 'kb8-cf-stats' },
              kbCfFig(Icon('users', 13), String(agentCount), agentCount === 1 ? 'agent' : 'agents', kbPlural(agentCount, 'agent')),
              kbCfFig(Icon(hosted === true ? 'cloud' : 'monitor', 13), '', hosted === true ? kbt('kbui.hosted') : kbt('kbui.local'), hosted === true ? kbt('kbui.hosted.alsoexists') : kbt('kbui.runs.locally'), { 'data-kb': 'kyber-card-host', 'data-hosted': hosted === true ? 'yes' : 'no' }),
              lv.status === 'OFF' ? null : kbCfFig(h('i', { className: 'kb8-cf-dot' + (lv.status === 'LIVE' ? ' live' : '') }), '', lv.status === 'LIVE' ? 'live' : 'idle', lv.status === 'LIVE' ? 'live' : 'idle', { 'data-kb': 'kyber-card-live' }),
              kbTeamFailFig(kbTeamFailedRoles(rootId, k))),
            h('div', { className: 'kb8-cardacts', 'data-kb': 'kyber-card-actions' },
              h('button', { type: 'button', className: 'kb-favbtn' + (kyFavOf(entry) === true ? ' on' : ''), 'data-kb': 'favorite-star', 'data-scope': 'kybers', 'data-id': rootPath + '/' + k.id, title: kbt(kyFavOf(entry) === true ? 'kbui.unfav' : 'kbui.fav'), 'aria-label': kbt(kyFavOf(entry) === true ? 'kbui.unfav' : 'kbui.fav'), onClick: (e2) => { e2.stopPropagation(); kyFavToggle(rootPath + '/' + k.id) } }, Icon('star', 13)),
              h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-share', title: kbt('kbui.share'), 'aria-label': kbt('kbui.share'), onClick: (e2) => { e2.stopPropagation(); partagerKyber(entry, kbAncreDe(e2.currentTarget)) } }, Icon('share', 13)),
              h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-clone', title: kbt('kbui.action.clone'), 'aria-label': kbt('kbui.action.clone'), onClick: (e2) => { e2.stopPropagation(); cloneKyber(entry) } }, Icon('copy', 13)),
              h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-export', title: kbt('kbui.action.export'), 'aria-label': kbt('kbui.action.export'), onClick: (e2) => { e2.stopPropagation(); exportKyber(entry) } }, Icon('download', 13)))))
      }
      // Agent Teams list row: the face of the card laid flat (same tile, same quiet figures, same actions, which show on hover). One grey line:
      // the mission, or else the category and the tags; nothing when there is nothing to say. The figures sit in fixed columns so that the rows line up.
      const rowOf = (entry, ri) => {
        const rootId = entry.rootId
        const rootPath = entry.rootPath
        const k = entry.k
        const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
        const name = ui.name ? ui.name : k.id
        const color = ui.color ? ui.color : null
        const n = (Array.isArray(k.roles) === true ? k.roles.length : 0)
        const lv = liveForKyber(k)
        const agentCount = lv.members.length > 0 ? lv.members.length : n
        const catOf = typeof ui.category === 'string' && ui.category.length > 0 ? ui.category : null
        const tags = Array.isArray(ui.tags) ? ui.tags : []
        const hosted = ui.hosted === true
        const isActive = activeIds.indexOf(k.id) >= 0
        const icon = ui.icon ? ui.icon : KB_DEFAULT_ICON
        const line = kbShortDesc(k.mission, [catOf].concat(tags.map((t) => '#' + t)).filter((x) => x !== null && x !== '').join(' · '))
        const avatar = (kbHasAvatar(ui) === true ? h('img', { src: kbAvatarUrl(rootId, k.id) + (ui.avatarAt ? '&v=' + encodeURIComponent(ui.avatarAt) : ''), alt: '', onError: (ev) => { try { ev.currentTarget.style.display = 'none' } catch (e2) { /* rien */ } }, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' } }) : null)
        const fav = kyFavOf(entry) === true
        return h('div', { className: 'kb8-row kb8-rf' + kbIn(ri), key: rootPath + '/' + k.id, 'data-kb': 'kyber-row', 'data-root': rootPath, style: kbCfVars(color) === null ? undefined : kbCfVars(color), onClick: () => open({ rootId, k, rootPath }) },
          kbCfIcon(color, icon, avatar, isActive === true, 34),
          h('span', { className: 'kb8-rf-txt' }, h('span', { className: 'kb8-name' }, name), line === '' ? null : h('span', { className: 'kb8-rf-sub' }, line)),
          h('span', { className: 'kb8-rf-figs' },
            kbCfFig(Icon('users', 13), String(agentCount), agentCount === 1 ? 'agent' : 'agents', kbPlural(agentCount, 'agent'), { className: 'kb8-rf-c1' }),
            kbCfFig(Icon(hosted === true ? 'cloud' : 'monitor', 13), '', hosted === true ? kbt('kbui.hosted') : kbt('kbui.local'), hosted === true ? kbt('kbui.hosted.alsoexists') : kbt('kbui.runs.locally'), { className: 'kb8-rf-c2', 'data-kb': 'kyber-row-host', 'data-hosted': hosted === true ? 'yes' : 'no' }),
            lv.status === 'OFF' ? h('span', { className: 'kb8-cf-st kb8-rf-c3 kb8-rf-ph', 'aria-hidden': 'true' }) : kbCfFig(h('i', { className: 'kb8-cf-dot' + (lv.status === 'LIVE' ? ' live' : '') }), '', lv.status === 'LIVE' ? 'live' : 'idle', lv.status === 'LIVE' ? 'live' : 'idle', { className: 'kb8-rf-c3', 'data-kb': 'kyber-row-live' }),
            kbTeamFailFig(kbTeamFailedRoles(rootId, k))),
          h('span', { className: 'kb8-rf-acts' },
            h('button', { type: 'button', className: 'kb-favbtn' + (fav ? ' on' : ''), 'data-kb': 'favorite-star', 'data-scope': 'kybers', 'data-id': rootPath + '/' + k.id, title: kbt(fav ? 'kbui.unfav' : 'kbui.fav'), 'aria-label': kbt(fav ? 'kbui.unfav' : 'kbui.fav'), onClick: (e2) => { e2.stopPropagation(); kyFavToggle(rootPath + '/' + k.id) } }, Icon('star', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-share', title: kbt('kbui.share'), 'aria-label': kbt('kbui.share'), onClick: (e2) => { e2.stopPropagation(); partagerKyber(entry, kbAncreDe(e2.currentTarget)) } }, Icon('share', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-clone', title: kbt('kbui.action.clone'), 'aria-label': kbt('kbui.action.clone'), onClick: (e2) => { e2.stopPropagation(); cloneKyber(entry) } }, Icon('copy', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-export', title: kbt('kbui.action.export'), 'aria-label': kbt('kbui.action.export'), onClick: (e2) => { e2.stopPropagation(); exportKyber(entry) } }, Icon('download', 13))),
          Icon('chevronRight', 14))
      }
      React.useEffect(() => {
        if (hubTab !== 'marketplace' || marketCloud !== null) return undefined
        let vivant = true
        const lire = (r) => r.json().catch(() => ({ ok: false, raison: 'unreadable' }))
        fetch('/kybernos-cloud/marketplace', { headers: { accept: 'application/json' } })
          .then(lire)
          .catch(() => ({ ok: false, raison: 'no-connection' }))
          .then((j) => {
            if (vivant !== true) return
            const d = j !== null && typeof j === 'object' ? j : { ok: false, raison: 'unreadable' }
            marketCloudRef.current = d
            setMarketCloud(d)
          })
        return () => { vivant = false }
      }, [hubTab, marketCloud])

      // Installer un kyber PUBLIE : la route ecrit le fichier cote hote. Elle
      // refuse d'ecraser un kyber existant, et rend ce qui reste a completer.
      const installRemote = async (item) => {
        if (marketBusy !== null) return
        setMarketBusy(item.slug)
        const notify = (msg) => { try { setHubNotice(msg) } catch (e2) { /* pas de notice */ } }
        try {
          const r = await fetch('/kybernos-cloud/marketplace/install', {
            method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ slug: item.slug }),
          })
          const res = await r.json().catch(() => null)
          if (res !== null && res.ok === true) {
            try { load() } catch (e) { /* rechargement */ }
            const reste = Array.isArray(res.aCompleter) ? res.aCompleter.slice(0, 2).join(' · ') : ''
            notify('“' + item.name + '”' + kbt('kbui.market.cloud.done') + reste)
          } else {
            notify('“' + item.name + '” : ' + String(res !== null && res.error !== undefined ? res.error : kbe('the server did not answer')))
          }
        } catch (e) { notify('“' + item.name + '” : ' + kbe('the server did not answer')) }
        setMarketBusy(null)
      }

      // A catalogue read in part (a later page failed, or the plugin's limit was hit) comes with `partiel`: the count is followed by the reason.
      // The reason is a CODE (`raison`) that has a sentence in the person's language; the French `motif` of the host is for the logs, never shown.
      const marketReason = (mc) => {
        const code = mc !== null && typeof mc.raison === 'string' ? mc.raison : ''
        return ['not-linked', 'no-connection', 'unavailable', 'unreadable', 'empty', 'partial'].indexOf(code) >= 0 ? kbt('kbui.market.cloud.r.' + code) : ''
      }
      const marketCloudItems = (marketCloud !== null && marketCloud.ok === true && Array.isArray(marketCloud.items)) ? marketCloud.items : []
      // While the kybernos.app catalogue is being read the block draws bones the size of its cards (it used to be absent, and
      // then appear above the local templates and push them down).
      const marketCloudBloc = hubTab !== 'marketplace' ? null
        : marketCloud === null
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' }, 'data-kb': 'market-cloud' },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '10px' } }, h('span', { className: 'kb8-name' }, kbt('kbui.market.cloud.title'))),
            kbSkelWrap(kbt('kbui.loading'), '', h('div', { className: 'kb8-grid kb8-cmp' }, [0, 1, 2].map((i) => h('div', { className: 'kb8-card kb8-cmp kb-sk-row', key: 'mc' + i },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                kbBone(38, 38, null, 13),
                h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '6px' } }, kbBone('55%', 14), kbBone('40%', 11))),
              h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px', height: 36 } }, kbBone('92%', 10), kbBone('70%', 10)),
              h('div', { className: 'kb8-pills', style: { height: 26, alignItems: 'center' } }, kbBone(56, 22, 'pill')))))))
        : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' }, 'data-kb': 'market-cloud' },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '2px 10px', flexWrap: 'wrap' } },
              h('span', { className: 'kb8-name', style: { flex: '0 0 auto', maxWidth: '100%' } }, kbt('kbui.market.cloud.title')),
              h('span', { className: 'kb8-parent' }, marketCloudItems.length > 0 ? String(marketCloudItems.length) + (marketCloud.partiel === true ? ' · ' + marketReason(marketCloud) : '') : marketReason(marketCloud))),
            (marketCloudItems.length === 0
              // The reason is already in the line above when the host gave one (« empty », « not linked »...): the second line then only points at the local templates, it does not say « did not answer ».
              ? h('span', { className: 'kb8-parent', 'data-kb': 'market-cloud-none' }, kbt(marketReason(marketCloud) !== '' ? 'kbui.market.cloud.below' : 'kbui.market.cloud.none'))
              // A catalogue entry wears the face of a card: the tile (its glyph is a short text, not an icon name, so there is no watermark),
              // the category and version as the grey line, its agents as a quiet figure, Install on hover.
              : h('div', { className: 'kb8-grid kb8-cmp' }, marketCloudItems.map((it) => {
                const nAg = Array.isArray(it.agents) ? it.agents.length : 0
                return h('div', { className: 'kb8-card kb8-cmp kb8-cf', key: it.slug, 'data-kb': 'market-card', style: Object.assign({ cursor: 'default' }, kbCfVars(it.color)) },
                  h('div', { className: 'kb8-cf-top' },
                    kbCfTile(it.color, String(it.glyph === '' ? it.name.slice(0, 2) : it.glyph), 42),
                    h('span', { className: 'kb8-cf-txt' }, h('span', { className: 'kb8-name' }, it.name), h('span', { className: 'kb8-cf-sub' }, String(it.cat === '' ? 'kybernos.app' : it.cat) + ' · v' + String(it.version)))),
                  h('p', { className: 'kb8-desc' }, it.pitch),
                  h('div', { className: 'kb8-cf-foot' },
                    h('span', { className: 'kb8-cf-stats' }, kbCfFig(Icon('users', 13), String(nAg), nAg === 1 ? 'agent' : 'agents', kbt('kbui.agents.declares'))),
                    h('div', { className: 'kb8-cardacts', 'data-kb': 'market-card-actions' },
                      h('button', { type: 'button', className: 'kb8-primary', disabled: marketBusy === it.slug, onClick: () => installRemote(it) },
                        marketBusy === it.slug ? kbt('kbui.installing') : kbt('kbui.market.cloud.install')))))
              }))))

      const installTemplate = async (tpl, opts) => {
        if (tpl === null || typeof tpl !== 'object' || typeof tpl.id !== 'string' || tpl.id === '') return { ok: false, error: 'unknown template' }
        if (teamsOf(state.data).some((y) => y.k.id === tpl.id)) return { ok: true, already: true, id: tpl.id, name: tpl.name }
        if (marketBusy !== null || marketBusyRef.current !== null) return { ok: false, error: 'busy' }
        const quiet = opts !== null && typeof opts === 'object' && opts.quiet === true
        marketBusyRef.current = tpl.id
        setMarketBusy(tpl.id)
        const notify = (msg) => { try { setHubNotice(msg) } catch (e2) { /* pas de notice */ } }
        try {
          const res = await host.call('kybers/create', {
            name: tpl.name, id: tpl.id, mission: tpl.mission, topology: tpl.topology,
            roles: tpl.roles, skills: tpl.skills, stages: tpl.stages,
            ui: { name: tpl.name, icon: tpl.icon, color: tpl.color, category: tpl.category, tags: tpl.tags },
            // A phone has no project: the team is installed in the person's own DSH home, where « Delete this Agent Team » can remove it (the Teams page of a desktop still writes into the project).
            home: kbOnPhone() ? true : undefined,
          })
          const ok = res !== null && res !== undefined && res.ok === true
          if (ok === true) {
            try { await load(undefined, true) } catch (e) { /* rechargement */ }
            if (!quiet) {
              setPreview(null)
              setHubTab('teams')
              notify('“' + tpl.name + '” installed — edit its prompts in AI Agent Teams')
            }
            return { ok: true, id: tpl.id, name: tpl.name, rootId: res.rootId, path: res.path }
          } else {
            const error = (res && res.error) ? String(res.error) : 'host unavailable'
            if (!quiet) notify('Install failed: ' + error)
            return { ok: false, error: error }
          }
        } catch (e) {
          if (!quiet) notify('Install failed — host unavailable')
          return { ok: false, error: 'host unavailable' }
        } finally {
          marketBusyRef.current = null
          setMarketBusy(null)
        }
      }
      // Cloner un kyber (28/09, gabarit) : `kybers/create` accepte name,
      const cloneKyber = async (entry) => {
        if (marketBusy !== null) return
        const k = entry.k
        const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
        const baseName = String(ui.name || k.id)
        const nom = (baseName + ' ' + kbt('kbui.action.clone.word')).slice(0, 60)
        setMarketBusy(k.id)
        const notify = (msg) => { try { setHubNotice(msg) } catch (e2) { /* pas de notice */ } }
        try {
          const res = await host.call('kybers/create', {
            name: nom,
            home: kbOnPhone() ? true : undefined,
            cloneOf: typeof k.file === 'string' && k.file !== '' ? k.file : undefined,
            mission: typeof k.mission === 'string' ? k.mission : '',
            topology: typeof k.topology === 'string' ? k.topology : null,
            roles: (Array.isArray(k.roles) === true ? k.roles : []).map((r) => ({
              id: typeof r.id === 'string' ? r.id : undefined,
              role: typeof r.kind === 'string' ? r.kind : (typeof r.role === 'string' ? r.role : 'agent'),
              provider: typeof r.provider === 'string' ? r.provider : undefined,
              model: typeof r.model === 'string' ? r.model : undefined,
              prompt: typeof r.prompt === 'string' ? r.prompt : undefined,
            })),
            skills: Array.isArray(k.skillsDeclared) === true ? k.skillsDeclared : [],
            stages: (Array.isArray(k.stages) === true ? k.stages : []).map((st) => ({
              id: typeof st.id === 'string' ? st.id : undefined,
              roles: Array.isArray(st.roles) === true ? st.roles : [],
              mode: typeof st.mode === 'string' ? st.mode : undefined,
              cap: typeof st.cap === 'number' ? st.cap : undefined,
              gate: st.gate === true,
              inputs: Array.isArray(st.inputs) === true ? st.inputs : [],
            })),
            ui: { name: nom, icon: typeof ui.icon === 'string' ? ui.icon : undefined, color: typeof ui.color === 'string' ? ui.color : undefined, category: typeof ui.category === 'string' ? ui.category : undefined, tags: Array.isArray(ui.tags) === true ? ui.tags : [] },
          })
          if (res !== null && res !== undefined && res.ok === true) {
            try { load() } catch (e2) { /* rechargement */ }
            // The route says where it wrote (`rootId`): a phone's copy is in the person's own DSH home, a desktop's in the workspace root.
            notify(kbe('AI Agent Team cloned: ') + nom + (res.rootId === 'installed' ? kbe(' — the copy is in your own folder.') : kbe(' — the copy lands in the workspace root (host limitation).')))
          } else {
            notify(kbe('Clone refused: ') + ((res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbe('unknown reason')))
          }
        } catch (e) { notify(kbe('Clone refused: ') + errText(e)) }
        setMarketBusy(null)
      }
      // Exporter : la définition connue du client (sans l'historique ni les
      // fichiers annexes — avatar, budget, skills résolus vivent côté hôte).
      const exportKyber = (entry) => {
        const k = entry.k
        const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
        const notify = (msg) => { try { setHubNotice(msg) } catch (e3) { /* pas de notice */ } }
        try {
          const payload = {
            id: k.id,
            name: String(ui.name || k.id),
            mission: typeof k.mission === 'string' ? k.mission : '',
            topology: typeof k.topology === 'string' ? k.topology : null,
            roles: (Array.isArray(k.roles) === true ? k.roles : []).map((r) => ({ id: r.id, kind: r.kind, provider: r.provider, model: r.model, prompt: r.prompt })),
            skills: Array.isArray(k.skillsDeclared) === true ? k.skillsDeclared : [],
            stages: Array.isArray(k.stages) === true ? k.stages : [],
            ui: { name: String(ui.name || k.id), icon: ui.icon, color: ui.color, category: ui.category, tags: Array.isArray(ui.tags) === true ? ui.tags : [] },
          }
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const dl = document.createElement('a')
          dl.href = url
          dl.download = String(k.id || 'kyber') + '.kyber.json'
          document.body.appendChild(dl)
          dl.click()
          dl.remove()
          try { URL.revokeObjectURL(url) } catch (e2) { /* fuite bénigne */ }
          notify(kbe('Export started'))
        } catch (e) { notify(kbe('Export failed')) }
      }
      // (01/10, retour utilisateur) Plus d’onglet « Team Insight » au niveau du
      // hub Agent Teams : il existe déjà dans CHAQUE fiche AI Team — le doublon
      // disparaît, le composant KbiProjetWsInsight reste utilisé par les fiches.
      const hubTabs = [['teams', kbDomainTitle('aiteams', kbt('kbui.kybers'))], ['marketplace', kbt('kbui.marketplace.tab')]].map((t) => ({
        id: t[0], label: t[1],
        onClick: () => { setHubTab(t[0]); setNewMenu(false); if (t[0] === 'marketplace') set({ view: 'marketplace' }); else set({ view: 'gallery' }) },
      }))
      const marketCards = KB_MARKET_TEAMS.map((tpl) => {
        const installed = teams.some(({ k }) => k.id === tpl.id)
        return {
          tpl, installed,
          // Les compteurs « 1.2k installs » et les prix etaient inventes : la
          // fixture est locale, aucun depot distant n'existe derriere.
          meta: tpl.category + ' \u00b7 ' + kbt('kbat.builtin'),
        }
      })
      // Recherche + tri du Marketplace : la grille listait les modeles dans
      // l'ordre de la fixture, sans aucun moyen de retrouver un nom connu.
      const marketVisible = marketCards.filter(({ tpl }) => {
        if (marketQ === '') return true
        const hay = (tpl.name + ' ' + (tpl.desc || '') + ' ' + (tpl.category || '') + ' ' + (Array.isArray(tpl.tags) ? tpl.tags.join(' ') : '')).toLowerCase()
        return hay.indexOf(marketQ.toLowerCase()) >= 0
      }).sort((x, y) => {
        const roles = (t) => (Array.isArray(t.roles) ? t.roles.length : 0)
        // Comparateur canonique CROISSANT, puis sens applique : c'est la seule
        // facon de rendre les boutons Ascendant / Descendant reellement actifs
        // sans casser l'ordre visible par defaut (nom A -> Z, plus grand
        // nombre de roles d'abord).
        let cmp = 0
        if (marketSort === 'agents') cmp = roles(x.tpl) - roles(y.tpl)
        else if (marketSort === 'category') cmp = String(x.tpl.category).localeCompare(String(y.tpl.category), undefined, { sensitivity: 'base' })
        if (cmp === 0) cmp = String(x.tpl.name).localeCompare(String(y.tpl.name), undefined, { sensitivity: 'base' })
        return cmp * (marketDir === 'asc' ? 1 : -1)
      })
      // Le panneau d'aide etait integralement en francais dans une page anglaise
      // (releve sur la capture) : memes libelles que le reste de la page.
      const helpRows = [
        ['kbat.hr1.a', 'kbat.hr1.b', 'kbat.hr1.c'],
        ['kbat.hr2.a', null, 'kbat.hr2.c'],
        ['kbat.hr3.a', 'kbat.hr3.b', 'kbat.hr3.c'],
        ['kbat.hr4.a', 'kbat.hr4.b', 'kbat.hr4.c'],
        ['kbat.hr5.a', null, 'kbat.hr5.c'],
        ['kbat.hr6.a', null, 'kbat.hr6.c'],
        ['kbat.hr7.a', 'kbat.hr7.b', 'kbat.hr7.c'],
        ['kbat.hr8.a', 'kbat.hr8.b', 'kbat.hr8.c'],
      ].map((r) => [kbt(r[0]), r[1] === null ? (r[0] === 'kbat.hr2.a' ? '~/.dsh/kybers/<id>/kyber.yml' : '—') : kbt(r[1]), kbt(r[2])])
      // Trois notions qui se ressemblent — a ne pas confondre (releve du 29/09).
      const helpConcepts = ['c1', 'c2', 'c3'].map((r) => [kbt('kbat.' + r + '.a'), kbt('kbat.' + r + '.b'), kbt('kbat.' + r + '.c')])
      const helpPanel = h('div', { className: 'kb8-help', key: 'kb-help' },
        h('div', { className: 'kb8-help-head' },
          h('h2', { className: 'kb8-help-h' }, kbt('kbui.kybers.vs.at')),
          h('button', { type: 'button', className: 'kb8-help-close', title: kbt('kbui.close'), 'aria-label': kbt('kbui.close'), onClick: () => setHelpOpen(false) }, '✕')),
        h('p', { className: 'kb8-help-lead', 'data-kb': 'kybers-help-lead' }, kbt('kbui.kybers.about')),
        // The line that sits under the title (`kybers-sub`) is hidden by the phone layer; there the panel carries it instead.
        // The same for the Marketplace tab (`market-sub`, hidden by the phone layer).
        (hubTab === 'marketplace'
          ? h('p', { className: 'kb8-help-lead', hidden: true, 'data-kb': 'market-help-sub' }, kbt('kbui.marketplace.sub'))
          : h('p', { className: 'kb8-help-lead', hidden: true, 'data-kb': 'kybers-help-sub' }, kbt('kbui.teams.sub'))),
        // `data-label` carries the column's name into each cell: on a phone the rows are stacked (mobile.css) and the header row is gone.
        h('table', null,
          h('thead', null, h('tr', null, h('th', null, ''), h('th', null, kbt('kbat.col.def')), h('th', null, kbt('kbat.col.runtime')))),
          h('tbody', null, helpRows.map((r) => h('tr', { key: r[0] }, h('td', null, r[0]), h('td', { 'data-label': kbt('kbat.col.def') }, r[1]), h('td', { 'data-label': kbt('kbat.col.runtime') }, r[2]))))),
        h('ol', { className: 'kb8-help-steps' },
          h('li', { key: 'st1' }, kbt('kbui.kyber.declares')),
          h('li', { key: 'st2' }, kbt('kbui.at.executes')),
          h('li', { key: 'st3' }, kbt('kbui.traces.run'))),
        h('h3', { className: 'kb8-help-sub', key: 'kb-help-concepts' }, kbt('kbat.notions')),
        h('table', null,
          h('thead', null, h('tr', null, h('th', null, ''), h('th', null, kbt('kbat.col.what')), h('th', null, kbt('kbat.col.how')))),
          h('tbody', null, helpConcepts.map((r) => h('tr', { key: r[0] }, h('td', null, r[0]), h('td', { 'data-label': kbt('kbat.col.what') }, r[1]), h('td', { 'data-label': kbt('kbat.col.how') }, r[2]))))),
        h('div', { className: 'kb8-help-warn' }, kbt('kbat.warn')),
        h('div', { className: 'kb8-help-warn' }, kbt('kbui.model.caveat')))
      // Action primaire de la page : elle vit en `trailing` de la barre — même
      // section et même position que sur les autres pages — et seule dans
      // `.kb6-headacts` quand l'onglet affiché n'a pas de barre.
      const hubCreateBtn = h(KbNewKyberMenu, {
        open: newMenu === true,
        onToggle: () => setNewMenu(newMenu !== true),
        onClose: () => setNewMenu(false),
        onGuided: () => kbStartTeamChat(),
        onSpokes: () => set({ view: 'spokesperson', spokesSection: null }),
        onMarket: () => { setHubTab('marketplace'); set({ view: 'marketplace' }) },
      })
      // The two lists on the screens every module shares. This page stays their only source: they ask it through `__KB_AGENTS__`, and it does what it does for its own cards. Without kybernos-db, the gallery below.
      // They ask right after a write, before this page is drawn again: the answer comes from what was last read, not from what this page was drawn with.
      screenAct.current = (op, arg) => {
        const teams = teamsOf(state.data)
        const it = arg !== null && typeof arg === 'object' && typeof arg.key === 'string' ? teams.find((x) => x.rootPath + '/' + String(x.k.id) === arg.key) : undefined
        if (op === 'read') return { loaded: state.data !== null && state.data !== undefined, error: state.error !== null && state.error !== undefined ? String(state.error) : '', kaby: { name: kbKabyCardName(), pic: kbKabyPic(), job: kbe('Talks with you, follows your procedures and calls the right agents.', 'Parle avec toi, suit tes procédures et appelle les bons agents.') }, teams: teams.map((x) => kbAgentRow(x, liveForKyber(x.k).status, kyFavOf(x))) }
        if (op === 'kaby') set({ nav: 'kybers', view: 'kaby', kabySection: null })
        else if (op === 'voice') set({ view: 'spokesperson', spokesSection: null })
        else if (op === 'help') setHelpOpen(true)
        else if (op === 'at') { const now = arg === 'teams' ? 'teams' : 'agents'; if (state.agentsAt !== now) set({ agentsAt: now }) }
        else if (op === 'reload') return load(undefined, true)
        else if (op === 'approvals') return typeof window.__KB_OPEN__ === 'function' && window.__KB_OPEN__({ view: 'approvals' })
        else if (op === 'templates') return KB_MARKET_TEAMS.map((x) => ({ id: x.id, name: x.name, category: x.category, desc: x.desc, mission: x.mission, tags: x.tags, look: { color: kbHex(x.color), nodes: Array.isArray(kbIconCache[x.icon]) ? kbIconCache[x.icon] : null }, members: x.roles.map((r) => ({ id: r.id, name: r.name || r.id, job: r.prompt })), steps: x.stages.length, installed: teams.some((y) => y.k.id === x.id) }))
        else if (op === 'install') { const tpl = KB_MARKET_TEAMS.find((x) => x.id === (arg && arg.id)); return tpl === undefined ? Promise.resolve({ ok: false, error: 'unknown template' }) : installTemplate(tpl, { quiet: true }) }
        else if (op === 'cloud') {
          const fresh = arg !== null && typeof arg === 'object' && arg.fresh === true
          if (!fresh && marketCloudRef.current !== null) return Promise.resolve(marketCloudRef.current)
          const lire = (r) => r.json().catch(() => ({ ok: false, raison: 'unreadable' }))
          return fetch('/kybernos-cloud/marketplace', { headers: { accept: 'application/json' }, credentials: 'same-origin' })
            .then(lire)
            .catch(() => ({ ok: false, raison: 'no-connection' }))
            .then((j) => { const d = j !== null && typeof j === 'object' ? j : { ok: false, raison: 'unreadable' }; marketCloudRef.current = d; return d })
        }
        else if (op === 'cloudinstall') {
          const slug = arg !== null && typeof arg === 'object' && typeof arg.slug === 'string' ? arg.slug : ''
          const cat = marketCloudRef.current
          const item = slug !== '' && cat !== null && cat.ok === true && Array.isArray(cat.items) ? cat.items.find((x) => x !== null && typeof x === 'object' && x.slug === slug) : undefined
          if (item === undefined) return Promise.resolve({ ok: false, error: 'unknown template' })
          if (teams.some((y) => y.k.id === slug)) return Promise.resolve({ ok: true, already: true, slug: slug })
          return fetch('/kybernos-cloud/marketplace/install', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ slug: slug }) })
            .then((r) => r.json().catch(() => null))
            .catch(() => null)
            .then(async (res) => {
              const d = res !== null && typeof res === 'object' ? res : { ok: false, error: 'the server did not answer' }
              if (d.ok === true) { try { await load(undefined, true) } catch (e) { /* rechargement */ } }
              return d
            })
        }
        else if (op === 'apps') return kbAgentAppChoices()
        else if (it === undefined) return false
        else if (op === 'open') { kbTeamOpenAt.page = kbAgentPages()[arg.page] || (typeof arg.role === 'string' ? 'Roles' : null); open(it) }
        else if (op === 'save') return kbAgentSave(it, arg)
        else if (op === 'sheet') return kbAgentSheet(it, arg.role, state.data)
        else if (op === 'put') return kbAgentPut(it, arg.what, arg)
        else if (op === 'trial') return kbAgentTrial(it, arg)
        else if (op === 'hear') return kbAgentHear(it, arg.id).catch(() => false)
        else if (op === 'insight') return host.call('kybers/insight', { kyberId: it.k.id, rootId: it.rootId, days: arg.days })
        else if (op === 'chat') kbStartChatWith({ id: String(it.k.id), label: String((it.k.ui || {}).name || it.k.id), mission: it.k.mission, category: null, agents: (it.k.roles || []).length })
        else if (op === 'call') { const role = String(arg.role || ((it.k.roles || [])[0] || {}).id || ''); if (kbCallsSeam() === null || role === '') return false; kbCallTest(kbCallAgentId(it.k.id, role), arg.name, { kyberId: String(it.k.id), roleId: role }) }
        else if (op === 'fav') kyFavToggle(kyFavId(it))
        else if (op === 'share') partagerKyber(it)
        else if (op === 'clone') cloneKyber(it)
        else if (op === 'export') exportKyber(it)
        else return false
        return true
      }
      if (hubTab === 'teams' && screens === undefined) return h('p', { className: 'kbg-empty', role: 'status' }, kbt('kbui.loading'))
      if (hubTab === 'teams' && screens !== null) {
        return h('div', { className: 'kbg-root', 'data-kb-page': 'aiteams', style: { position: 'relative' } },
          h(screens, { chat: kbScreenChat(props), at: s.agentsAt === 'teams' ? 'teams' : 'agents', go: s.agentsGo || 0 }),
          (helpOpen === true ? h('div', { role: 'dialog', 'aria-modal': true, 'aria-label': kbt('kbui.kybers.vs.at'), 'data-kb': 'agents-help', style: { position: 'absolute', inset: 0, zIndex: 20, overflow: 'auto', padding: '20px', background: 'var(--dsw-alias-bg-base)' } }, helpPanel) : null),
          (hubNotice !== '' ? h('div', { role: 'status', className: 'kb8-pills', 'data-kb': 'agents-notice', style: { position: 'absolute', left: '20px', bottom: '16px', zIndex: 21 } }, h('button', { type: 'button', className: 'kb8-pill', title: kbt('kbui.close'), onClick: () => setHubNotice('') }, hubNotice)) : null),
          (shareItem !== null ? h(KbShareDialog, { item: shareItem, onClose: () => setShareItem(null) }) : null))
      }
      return h('div', { className: 'kb8-page' },
        h('div', { className: 'kb6-headrow' },
          h('div', { className: 'kb6-headcol' },
            h('div', { className: 'kb6-titlerow' },
              h(KbHomeButton),
              h('h1', { className: 'kb6-title' }, kbDomainTitle('aiteams', kbt('kbui.kybers'))),
              h(KbHelpButton, { open: helpOpen === true, dataKb: 'kybers-help', title: kbt('kbui.kybers.vs.at'), onClick: () => setHelpOpen(helpOpen !== true) }))),
          h(KbModuleActions, { id: 'aiteams', title: kbDomainTitle('aiteams', kbt('kbui.kybers')) }),
          // Barre « épurée » (maquette v2) : dans la rangée d'en-tête, à droite
          // du titre+sous-titre — même position que Projets et Livrables.
          (hubTab === 'marketplace'
            ? h(KbToolbar, { page: true, barScope: 'marketplace', state: tbMarketView, onUpdate: onMarketUpdate, showFav: false, searchPlaceholder: kbt('kbui.search.template'), sortOptions: [{ id: 'name', label: kbt('kbui.sort.az') }, { id: 'agents', label: kbt('kbui.sort.mostagents') }, { id: 'category', label: kbt('kbui.category') }], total: marketCards.length, shown: marketVisible.length, trailing: hubCreateBtn })
            : (hubTab === 'teams'
              ? h(KbToolbar, { page: true, barScope: 'teams', state: tbTeamsView, onUpdate: onTeamsUpdate, searchPlaceholder: kbt('kbui.search.kyber'), sortOptions: [{ id: 'recent', label: kbt('kbui.sort.recent') }, { id: 'name', label: kbt('kbui.sort.az') }, { id: 'agents', label: kbt('kbui.sort.mostagents') }, { id: 'category', label: kbt('kbui.category') }], facets: { type: { label: kbt('kbui.category'), options: CHIPS.filter((c) => c !== 'All').map((c) => ({ id: c, label: c, count: teams.filter(({ k }) => { const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {}; return c === kbt('kbui.hosted') ? ui.hosted === true : (typeof ui.category === 'string' ? ui.category : '') === c }).length })) } }, total: teams.length, shown: shown.length, trailing: hubCreateBtn })
              : null)),
          (hubTab !== 'teams' && hubTab !== 'marketplace' ? h('div', { className: 'kb6-headacts' }, hubCreateBtn) : null)),
        h(KbTabsBar, { dataKb: 'teams-sections', value: hubTab, onChange: (id) => hubTabs.find((t) => t.id === id).onClick(), tabs: hubTabs }),
        (helpOpen === true ? helpPanel : null),
        (hubNotice !== '' ? h('div', { className: 'kb8-pills' }, h('span', { className: 'kb8-pill' }, hubNotice)) : null),
        (hubTab !== 'teams' && hubTab !== 'marketplace' ? null : hubTab === 'marketplace'
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } },
              h('p', { className: 'kb8-sub', 'data-kb': 'market-sub' }, kbt('kbui.marketplace.sub')),
              marketCloudBloc,
              h('span', { className: 'kb8-parent', 'data-kb': 'market-local-label' }, kbt('kbui.market.cloud.local')),
              (marketVisible.length === 0 ? h('div', { className: 'kb9-empty' }, kbt('kbui.no.template.match') + marketQ + '”.') : null),
              // Vue liste Marketplace : le bouton « Liste » était inerte ici
              // aussi (aucune branche de rendu). Rangées compactes, mêmes
              // actions (Installer / Aperçu).
              (tbMarketView.viewMode === 'list'
                ? h('div', { className: 'kb8-rows', 'data-kb': 'market-rows' }, marketVisible.map(({ tpl, installed, meta }) => {
                  const nAg = Array.isArray(tpl.roles) ? tpl.roles.length : 0
                  return h('div', { className: 'kb8-row kb8-rf', key: tpl.id, 'data-kb': 'market-row', style: Object.assign({ cursor: 'default' }, kbCfVars(tpl.color)) },
                    kbCfIcon(tpl.color, tpl.icon, undefined, false, 34),
                    h('span', { className: 'kb8-rf-txt' }, h('span', { className: 'kb8-name' }, tpl.name), h('span', { className: 'kb8-rf-sub' }, kbShortDesc(tpl.desc, meta))),
                    h('span', { className: 'kb8-rf-figs' },
                      kbCfFig(Icon('users', 13), String(nAg), nAg === 1 ? 'agent' : 'agents', kbt('kbui.agents.declares'), { className: 'kb8-rf-c1', 'data-kb': 'market-agents' }),
                      installed ? kbCfFig(Icon('check', 13), '', kbt('kbui.installed'), kbt('kbui.installed'), { className: 'state kb8-rf-c4', 'data-kb': 'market-installed' }) : h('span', { className: 'kb8-cf-st kb8-rf-c4 kb8-rf-ph', 'aria-hidden': 'true' })),
                    h('span', { className: 'kb8-rf-btns' },
                      h('button', { type: 'button', className: 'kb8-chip', onClick: () => setPreview(tpl) }, kbt('kbui.preview')),
                      installed ? null : h('button', { type: 'button', className: 'kb8-primary', disabled: marketBusy === tpl.id, onClick: () => installTemplate(tpl) }, marketBusy === tpl.id ? kbt('kbui.installing') : kbt('kbui.install'))))
                }))
                : h('div', { className: 'kb8-grid kb8-cmp' }, marketVisible.map(({ tpl, installed, meta }) => {
                  const nAg = Array.isArray(tpl.roles) ? tpl.roles.length : 0
                  return h('div', { className: 'kb8-card kb8-cmp kb8-cf', key: tpl.id, 'data-kb': 'market-card', style: Object.assign({ cursor: 'default' }, kbCfVars(tpl.color)) },
                    kbCfWatermark(tpl.icon),
                    h('div', { className: 'kb8-cf-top' }, kbCfIcon(tpl.color, tpl.icon), h('span', { className: 'kb8-cf-txt' }, h('span', { className: 'kb8-name' }, tpl.name), h('span', { className: 'kb8-cf-sub' }, meta))),
                    h('p', { className: 'kb8-desc' }, tpl.desc),
                    // The foot says what the template is (its agents, and « Installed » once it is: a visible state, not a greyed button);
                    // Preview and Install show on hover or keyboard focus, and always without a hover device (V-16).
                    h('div', { className: 'kb8-cf-foot' },
                      h('span', { className: 'kb8-cf-stats' },
                        kbCfFig(Icon('users', 13), String(nAg), nAg === 1 ? 'agent' : 'agents', kbt('kbui.agents.declares'), { 'data-kb': 'market-agents' }),
                        installed ? kbCfFig(Icon('check', 13), '', kbt('kbui.installed'), kbt('kbui.installed'), { className: 'state', 'data-kb': 'market-installed' }) : null),
                      h('div', { className: 'kb8-cardacts', 'data-kb': 'market-card-actions' },
                        h('button', { type: 'button', className: 'kb8-chip', onClick: () => setPreview(tpl) }, kbt('kbui.preview')),
                        installed ? null : h('button', { type: 'button', className: 'kb8-primary', disabled: marketBusy === tpl.id, style: marketBusy === tpl.id ? { opacity: .7 } : null, onClick: () => installTemplate(tpl) },
                          marketBusy === tpl.id ? kbt('kbui.installing') : kbt('kbui.install')))))
                }))))
          : (s.data === null || s.data === undefined)
            ? h(React.Fragment, null,
              h('p', { className: 'kb8-sub', 'data-kb': 'kybers-sub' }, kbt('kbui.teams.sub')),
              (s.error !== null && s.error !== undefined
                // The read failed and there is nothing earlier to show: say so, and offer to try again.
                ? h('div', { className: 'kb9-empty', role: 'alert', 'data-kb': 'kybers-error' }, kbt('kbui.kybers.loaderr') + ' — ' + String(s.error), ' ',
                  h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'kybers-retry', onClick: () => { try { load() } catch (e) { /* rechargement */ } } }, kbt('deliv.retry')))
                // First read: bones with the box of a real card or row, not an empty page that says « No Kyber yet ».
                : kbSkelWrap(kbt('kbui.loading'), '', tbTeamsView.viewMode === 'list'
                  ? h('div', { className: 'kb8-rows' }, [0, 1, 2, 3].map((i) => h('div', { className: 'kb8-row kb-sk-row', key: 'sr' + i },
                    kbBone(36, 36, null, 12),
                    h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '6px' } }, kbBone(i % 2 === 0 ? '30%' : '22%', 13), kbBone('55%', 10)),
                    kbBone(70, 20, 'pill'))))
                  : h('div', { className: 'kb8-grid kb8-cmp' }, [0, 1, 2].map((i) => h('div', { className: 'kb8-card kb8-cmp kb8-kyber kb-sk-row', key: 'sc' + i },
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                      kbBone(38, 38, null, 13),
                      h('span', { style: { display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: 0 } }, kbBone(i % 2 === 0 ? '50%' : '38%', 14), kbBone('35%', 11))),
                    h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px', height: 36 } }, kbBone('96%', 10), kbBone('60%', 10)),
                    h('div', { className: 'kb8-pills', style: { height: 26, alignItems: 'center' } }, kbBone(64, 22, 'pill'), kbBone(72, 22, 'pill'), kbBone(52, 22, 'pill'))))))))
            : h(React.Fragment, null,
              h('p', { className: 'kb8-sub', 'data-kb': 'kybers-sub' }, kbt('kbui.teams.sub')),
              // Kaby is the default agent: always first, never deleted, opened like the others (mockup « Agent Teams v5.3 », 2026-12-05).
              // It hides only behind a search that does not name it or the favourites filter.
              ((tbTeams[0].fav === true || (q !== '' && kbKabyCardName().toLowerCase().indexOf(q.toLowerCase()) < 0 && 'kaby default assistant'.indexOf(q.toLowerCase()) < 0)) ? null : h(KbKabyAgentCard, null)),
              (shown.length === 0 ? h('div', { className: 'kb9-empty' }, kbt('kbui.no.kyber')) : null),
              // L'en-tete de racine etait un ENFANT de la grille : il occupait
              (tbTeamsView.viewMode === 'list'
                ? h('div', { className: 'kb8-rows', 'data-kb': 'kyber-rows' }, pageShown.map(rowOf))
                : h('div', { className: 'kb8-grid kb8-cmp', ref: vp.gridRef }, pageShown.map((entry, ci) => cardOf(entry, ci)))),
              h(KbPager, { page: vp.page, setPage: vp.setPage, pages: vp.pages }))),
        (preview !== null ? h('div', { style: { position: 'fixed', inset: 0, background: 'var(--dsw-alias-bg-overlay)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 80, padding: '24px' }, onClick: () => setPreview(null) },
          h('div', { className: 'kb-scroll', style: { width: '620px', maxWidth: '94vw', maxHeight: '86vh', overflowY: 'auto', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '20px', padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }, onClick: (e) => e.stopPropagation() },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
              kbCfIcon(preview.color, preview.icon, undefined, false, 46),
              h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '2px' } },
                h('h2', { className: 'kb8-h1', style: { fontSize: '20px' } }, preview.name),
                h('span', { className: 'kb8-parent' }, preview.category + ' \u00b7 ' + kbt('kbat.builtin'))),
              h('button', { type: 'button', className: 'kb8-chip', onClick: () => setPreview(null) }, kbt('kbui.close'))),
            h(ManifestView, { team: Object.assign({ source: 'marketplace', specVersion: '1' }, preview, { skillsDeclared: preview.skills }) }),
            h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
              h('button', { type: 'button', className: 'kb8-primary', disabled: marketBusy === preview.id, onClick: () => installTemplate(preview) }, marketBusy === preview.id ? kbt('kbui.installing') : kbt('kbui.install.kyber'))))) : null),
        (shareItem !== null ? h(KbShareDialog, { item: shareItem, onClose: () => setShareItem(null) }) : null))
    }
