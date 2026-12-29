    // ── onglet Skills de la fiche AI Team
    // Même sélecteur que la fiche projet (maquette « Skills ») : recherche,
    const TeamSkillsTab = (props) => {
      const s = useStore()
      const kyber = props.kyber
      const tsqPair = React.useState('')
      const tsq = tsqPair[0]
      const setTsq = tsqPair[1]
      if (kyber === null || kyber === undefined) return h('div', { className: 'kb9-empty' }, kbe('Reading the team…'))
      const teamOverlay = (s.teamSkillsSel !== null && s.teamSkillsSel !== undefined && typeof s.teamSkillsSel === 'object') ? s.teamSkillsSel : {}
      const teamErr = (typeof s.teamSkillsErr === 'string') ? s.teamSkillsErr : null
      const teamBusy = (s.teamSkillsBusy === true)
      const tpath = (typeof props.detailPath === 'string') ? props.detailPath : ''
      const tNameOf = (k) => (typeof k.ui === 'object' && k.ui !== null && typeof k.ui.name === 'string' && k.ui.name.length > 0) ? k.ui.name : String(k.id)
      const teamSel = ((tpath !== '' && teamOverlay[tpath] !== undefined && Array.isArray(teamOverlay[tpath]) === true)
        ? teamOverlay[tpath]
        : (Array.isArray(kyber.skillsDeclared) === true ? kyber.skillsDeclared : [])).filter((x) => typeof x === 'string')
      const teamIsAttached = (rowKey) => teamSel.some((x) => x.toLowerCase() === rowKey)
      const hitT = (hay) => { const qq = tsq.trim().toLowerCase(); return qq === '' || String(hay).toLowerCase().indexOf(qq) >= 0 }
      const teamRows = []
      {
        const seenT = {}
        const pushT = (rawName, where, kyberLabel) => {
          const n = String(rawName === null || rawName === undefined ? '' : rawName).trim()
          if (n.length === 0) return
          const rowKey = n.toLowerCase()
          if (seenT[rowKey] === true) return
          seenT[rowKey] = true
          if (hitT(n + ' ' + kyberLabel) === false) return
          teamRows.push({ key: rowKey, name: n, where: where, kyber: kyberLabel, ghost: false, attached: teamIsAttached(rowKey) })
        }
        for (const root of (props.roots || [])) {
          for (const k of (Array.isArray(root.kybers) === true ? root.kybers : [])) {
            const label = tNameOf(k)
            for (const s1 of (Array.isArray(k.skills) === true ? k.skills : [])) pushT(s1, kbe('skills folder', 'dossier de compétences'), label)
            for (const s2 of (Array.isArray(k.skillsDeclared) === true ? k.skillsDeclared : [])) pushT(s2, kbe('team file', 'fichier d’équipe'), label)
          }
        }
        for (const g of teamSel) {
          const rowKey = g.trim().toLowerCase()
          if (rowKey.length === 0 || seenT[rowKey] === true) continue
          seenT[rowKey] = true
          if (hitT(g) === false) continue
          teamRows.push({ key: rowKey, name: g.trim(), where: null, kyber: null, ghost: true, attached: true })
        }
        // Comme la maquette : les rattachées d'abord, puis l'alphabétique.
        teamRows.sort((a, b) => ((b.attached === true ? 1 : 0) - (a.attached === true ? 1 : 0)) || a.name.localeCompare(b.name))
      }
      const toggleTeamSkill = async (row) => {
        if (tpath === '' || teamBusy === true) return
        const cur = teamSel.slice()
        const next = (cur.some((x) => x.toLowerCase() === row.key) === true)
          ? cur.filter((x) => x.toLowerCase() !== row.key)
          : cur.concat([row.name])
        const overlayAfter = Object.assign({}, teamOverlay)
        overlayAfter[tpath] = next
        set({ teamSkillsErr: null, teamSkillsSel: overlayAfter, teamSkillsBusy: true })
        try {
          const res = await host.call('kybers/save', { path: tpath, skills: next })
          if (res === null || res === undefined || res.ok !== true) {
            const revert = Object.assign({}, teamOverlay)
            if (cur.length > 0) revert[tpath] = cur
            else delete revert[tpath]
            set({ teamSkillsSel: revert, teamSkillsBusy: false, teamSkillsErr: (res !== null && res !== undefined && typeof res.error === 'string' && res.error.length > 0) ? res.error : kbe('unknown error') })
          } else {
            try { await load() } catch (e2) { /* resynchronisation best effort */ }
            const overlayClear = Object.assign({}, teamOverlay)
            delete overlayClear[tpath]
            set({ teamSkillsSel: overlayClear, teamSkillsBusy: false })
          }
        } catch (e) {
          const revert = Object.assign({}, teamOverlay)
          if (cur.length > 0) revert[tpath] = cur
          else delete revert[tpath]
          set({ teamSkillsSel: revert, teamSkillsBusy: false, teamSkillsErr: errText(e) })
        }
      }
      // Mockup v9: « Attached · n » (each with Remove), then « Add » (a search and the skills found, each with Add). The page head holds Browse the repository.
      const icT = () => h('span', { className: 'ic', style: { width: '32px', height: '32px', borderRadius: '9px' } }, Icon('sparkles', 16))
      const subT = (k) => (k.ghost === true ? kbt('kbui.skills.ghostteam') : (k.kyber + ' · ' + k.where))
      const attachedT = teamRows.filter((r) => r.attached === true)
      const freeT = teamRows.filter((r) => r.attached !== true)
      return h('div', { 'data-kb': 'team-skills' },
        (teamErr !== null ? h('div', { role: 'alert', className: 'banner bad', 'data-kb': 'team-skills-error' }, Icon('triangleAlert', 16), h('div', null, kbt('kbui.skills.savefail') + teamErr)) : null),
        h('div', { className: 'c4' },
          h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', { 'data-kb': 'team-skills-hint' }, kbe('Attached · {n}', 'Rattachées · {n}').replace('{n}', String(attachedT.length))))),
          (attachedT.length === 0 ? h('p', { className: 'fine' }, kbe('No skill attached yet: add one below.', 'Aucune compétence rattachée : ajoute-en une ci-dessous.'))
            : h('div', { className: 'list', 'data-kb': 'team-skills-list' }, attachedT.map((k) => h('div', { className: 'it', key: k.key, 'data-kb': 'team-skill-row', 'data-attached': '1' }, icT(),
              h('span', { className: 'ttx' }, h('strong', null, k.name), h('span', { className: 'sub' }, subT(k))),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kb': 'team-skill-check', disabled: teamBusy, 'aria-label': kbe('Detach ') + k.name, onClick: () => { toggleTeamSkill(k) } }, kbe('Remove', 'Retirer'))))))),
        h('div', { className: 'c4' },
          h('div', { className: 'c4h' }, h('div', { className: 'grow' }, h('h3', null, kbe('Add', 'Ajouter')))),
          h('div', { className: 'srch4' }, Icon('search', 14), h('input', { className: 'field', value: tsq, onChange: (e) => setTsq(e.target.value), placeholder: kbe('Search a skill', 'Chercher une compétence'), 'data-kb': 'team-skills-search' })),
          (freeT.length === 0 ? h('p', { className: 'fine', 'data-kb': 'team-skills-emptynote', style: { marginTop: '8px' } }, tsq.trim() !== '' ? kbe('No skill matches this search.', 'Aucune compétence ne correspond.') : kbe('No other skill detected in the environment: install an AI agent team that declares one, or import one from the repository.', 'Aucune autre compétence détectée : installe une équipe qui en déclare une, ou importe-en une depuis le dépôt.'))
            : h('div', { className: 'list', style: { marginTop: '8px' } }, freeT.map((k) => h('div', { className: 'it', key: k.key, 'data-kb': 'team-skill-row', 'data-attached': '0' }, icT(),
              h('span', { className: 'ttx' }, h('strong', null, k.name), h('span', { className: 'sub' }, subT(k))),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'team-skill-check', disabled: teamBusy, 'aria-label': kbe('Attach ') + k.name, onClick: () => { toggleTeamSkill(k) } }, Icon('plus', 14), ' ' + kbe('Add', 'Ajouter'))))))))
    }
    const kbStyleOnce = (id, css) => {
      try {
        if (typeof document === 'undefined' || document === null) return
        if (document.getElementById(id) !== null) return
        const st = document.createElement('style')
        st.id = id
        st.textContent = css
        const head = document.head !== null && document.head !== undefined ? document.head : document.documentElement
        if (head !== null && head !== undefined) head.appendChild(st)
      } catch (e) { /* feuille deja presente */ }
    }
    // ── masquage du compositeur de chat sur les vues Crew
    // Le compositeur appartient à la coque de conversation (il reste visible sur
    // de la carte descendante directe de _root, JAMAIS un <button>, et SANS
    // !important (la spécificité descendant-directe suffit). Validé au rendu live
    // (test-composer-candidate.mjs) : carte 98→90 px, stack 128→120 px, et les
    // 13 boutons/chips conservent leur taille exacte (0 effet de bord mesuré).
    // Réordonnement du header de conversation : le bouton « Équipes » (kbtg-root) passe après les contrôles du moteur ; le menu « Outils du chat » (kbct-root) passe en
    // TOUTE fin de la barre d'actions, à droite de l'appel (kbcl-hdr, order 99). Mesure du 29/09 : les boutons ne sont PAS des enfants directs de wSkVaW_headerActions
    // (un seul wrapper DIV les contient) — donc pas de `>` : on cible kbtg/kbct à tout niveau, et on force le parent flex pour que `order` s'applique.
    const KB_HEADER_ORDER_CSS =
      '[class*="wSkVaW_headerActions"] [class*="kbtg-root"]{order:3}' +
      '[class*="wSkVaW_headerActions"] [class*="kbct-root"]{order:100}' +
      '[class*="wSkVaW_headerActions"] > div{display:flex;flex-direction:row;align-items:center;gap:inherit}'
    try { kbStyleOnce('kb-header-order', KB_HEADER_ORDER_CSS) } catch (e) { /* DOM pas prêt */ }
    // Masquage du pill « Kybernos » redondant dans le header de conversation
    const KB_HIDE_HEADER_BRAND_CSS = '[class*="wSkVaW_headerActions"] [class*="SVAs4q_label"]{display:none!important}'
    try { kbStyleOnce('kb-hide-header-brand', KB_HIDE_HEADER_BRAND_CSS) } catch (e) { /* DOM pas prêt */ }
    const KB_COMPOSER_CSS = '[class*="composerStack"] [class*="_root"]>[class*="_card"]{gap:7px;padding-top:5px}' +
      '[class*="composerStack"] [class*="_input"]:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:2px;border-radius:8px}'
    // Compact composer CSS, injected at startup.
    // kbStyleOnce est idempotent — un second appel avec la même clé ne fait rien.
    try { kbStyleOnce('kb-composer-css', KB_COMPOSER_CSS) } catch (e) { /* DOM pas prêt */ }

    // ── What is left of the Crew v2 styles: the tab, its journal and its graph are gone; these four classes are still drawn by the Agent Team panel ──
    // (the panel's own sheet defines them too, and the two sheets merge: keep both until one of them is proved enough).
    const KB2_CSS =
      '.kb2-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}' +
      '.kb2-head{height:64px;flex-shrink:0;box-sizing:border-box;padding:0 20px;display:flex;align-items:center;gap:12px;border-bottom:1px solid var(--dsw-alias-border-l1,#2E2C2A)}' +
      '.kb2-title{font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.kb2-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#8E8A82;font-size:13px;padding:24px;text-align:center}'
    // ── Onglet « Kybernos Crew v2 » (suite) : composant
    // La maquette (docs/plan-cablage-crew-v2.md) : 3 colonnes — exécutions
    const KB2_POLL_MS = 3000
    // ── push natif de fraîcheur (WP5)
    // La projection host `kybernos.calls` (wire client, registre natif
    const kbRevStore = { bySid: {}, subs: [] }
    const kbRevPublish = (sid, rev) => {
      if (typeof sid !== 'string' || sid.length === 0) return
      if (kbRevStore.bySid[sid] === rev) return
      kbRevStore.bySid[sid] = rev
      for (let i = 0; i < kbRevStore.subs.length; i += 1) { try { kbRevStore.subs[i](sid) } catch (e) { /* abonné mort */ } }
    }
    const kbRevSubscribe = (sid, fn) => {
      kbRevStore.subs.push(fn)
      return () => { const i = kbRevStore.subs.indexOf(fn); if (i >= 0) kbRevStore.subs.splice(i, 1) }
    }
    const kbRevLive = (sid) => (typeof kbRevStore.bySid[sid] === 'number')
    const kbRevPushEffect = (sessionId, refresh) => {
      // abonnement push + repli polling qui s'auto-coupe quand le push vit.
      const off = kbRevSubscribe(sessionId, (sid2) => { if (sid2 === sessionId) refresh() })
      // Quick while a chat works or the person has just done something (what is read here changes by one or the other), one turn in five otherwise, never on a page nobody sees (R22-24).
      let turn = 0
      let gesture = 0
      const touched = () => { gesture = Date.now() }
      const timer = setInterval(() => {
        if (kbRevLive(sessionId) === true) { clearInterval(timer); return }
        if (document.visibilityState === 'hidden') return
        turn += 1
        if (kbBusyState.value === false && Date.now() - gesture > 15000 && turn % 5 !== 0) return
        refresh()
      }, KB2_POLL_MS)
      document.addEventListener('pointerdown', touched, true)
      document.addEventListener('keydown', touched, true)
      return () => { clearInterval(timer); off(); document.removeEventListener('pointerdown', touched, true); document.removeEventListener('keydown', touched, true) }
    }
    // Badges to-do « [Dev #n] » par convention de texte (v1, plan WP3) : la
    // mention dans un libellé devient une puce mono or. v2 : clic → vue to-do.
    const kbBadgeSpans = (texte) => {
      const t = String(texte != null ? texte : '')
      if (t.indexOf('[Dev #') < 0) return [t]
      const morceaux = t.split(/(\[Dev #[0-9]+\])/i)
      return morceaux.map((m, i) => (/^\[Dev #[0-9]+\]$/i.test(m) ? h('span', { key: String(i), className: 'kb-dev' }, m) : m)).filter((m) => m !== '')
    }

    // ── S2 : nœud de chat « team-call » (cartes d'équipe dans le flux)
    // Pattern natif `workflow-run` : une ConversationNodeDefinition replie les
    // événements durables team/* en un nœud de chat par tâche du board (D1 :
    // 1 appel = 1 cycle de tâche). La création porte revision 1 (mesuré au
    // journal : create=1, claim=2, complete=3) : c'est le discriminateur
    // start/update — un second « start » ferait thrower le moteur.
    // ANCRAGE : mesuré au journal, team_task_create ouvre TOUJOURS son propre
    // step (step/start à exactement 3 seqs du team/task de création) → ancrer
    // au seq du step/start rend la carte au NIVEAU DU FLUX (visible), et
    // l'ancrage ne peut pas sortir de la fenêtre sans la carte elle-même. Par
    // contre ancrer au seq de création la niche DANS la bulle d'outil repliée
    // (display:none, carte invisible — mesuré), et tout anchorSeq hors de
    // l'intervalle du step fait silencieusement rejeter le nœud par le builder.
    // Essai alternatif rejeté : toolview clé sur team_task_create (priority -1
    // masque bien la DetailsRow native) — mais TOUS les corps de bulles
    // d'outil sont repliés par défaut (mesuré : 20/20 bulles, 0 corps ouvert,
    // contenu non monté) : la carte n'apparaîtrait qu'après dépliage manuel.
    // Limite moteur documentée : les nœuds vivent dans la fenêtre d'assemblage
    // (les cartes des cycles anciens disparaissent — popover et Crew v2
    // couvrent l'historique).
    // La carte enrichit ce noyau par la route host kybers/calls (crew, n°,
    // état dérivé, mini-pipeline, gate) et cible l'appel dans l'onglet Crew v2.
    const kbCrew2Focus = { sid: null, callId: null }
    const kbCrew2FocusOn = (sid, callId) => { kbCrew2Focus.sid = sid; kbCrew2Focus.callId = callId }
    const kbTeamCallDefinition = {
      kind: 'team-call', target: 'chat',
      match: (event) => {
        if (event === null || typeof event !== 'object' || event.type !== 'team/task') return null
        const d = (event.data !== null && typeof event.data === 'object') ? event.data : null
        const t = (d !== null && d.task !== null && typeof d.task === 'object') ? d.task : null
        if (t === null || typeof t.id !== 'string' || t.id.length === 0) return null
        return { id: String(t.id), role: (t.revision === 1) ? 'start' : 'update' }
      },
      start: (context, match) => {
        const t = match.event.data.task
        return {
          task: { id: String(t.id), subject: typeof t.subject === 'string' ? t.subject : '', status: typeof t.status === 'string' ? t.status : 'pending', scopes: Array.isArray(t.writeScopes) ? t.writeScopes.map((s) => String(s)) : [] },
        }
      },
      update: (context, match) => {
        const t = match.event.data.task
        return {
          ...context.state,
          task: { id: String(t.id), subject: typeof t.subject === 'string' ? t.subject : context.state.task.subject, status: typeof t.status === 'string' ? t.status : context.state.task.status, scopes: Array.isArray(t.writeScopes) ? t.writeScopes.map((s) => String(s)) : context.state.task.scopes },
        }
      },
      buildViewNode: (context) => {
        if (context.start === undefined) return null
        const s = context.state
        const crew = (typeof s.task.subject === 'string') ? ((s.task.subject.match(/^\s*\[([a-z0-9][a-z0-9-]*)\]/i) || [])[1] || null) : null
        const st = (s.task.status === 'completed') ? 'done' : ((s.task.status === 'in_progress') ? 'active' : (s.task.status === 'blocked' ? 'waiting' : 'pending'))
        const loc = context.start.location
        const stepSeq = (loc !== null && loc !== undefined && loc.kind === 'step' && loc.step !== null && loc.step !== undefined && loc.step.start !== null && loc.step.start !== undefined && typeof loc.step.start.seq === 'number') ? loc.step.start.seq : null
        return {
          key: context.key, kind: 'team-call', id: context.id, target: 'chat',
          anchorSeq: (stepSeq !== null ? stepSeq : context.start.event.seq),
          location: loc, visibility: 'visible',
          data: { id: s.task.id, subject: s.task.subject, status: s.task.status, scopes: s.task.scopes, crew: crew, st: st },
        }
      },
    }
    const KbTeamCallCard = (props) => {
      const node = (props !== null && props !== undefined) ? props.node : null
      const sessionId = (props !== null && props !== undefined && typeof props.sessionId === 'string') ? props.sessionId : ''
      const d = (node !== null && node.data !== null && typeof node.data === 'object') ? node.data : {}
      const [env, setEnv] = React.useState(null)
      React.useEffect(() => {
        if (sessionId === '' || d.id == null) return undefined
        let dead = false
        const refresh = () => {
          host.call('kybers/calls', { sessionId: sessionId }).then((res) => {
            if (dead === true || res === null || res === undefined || res.ok !== true || Array.isArray(res.calls) !== true) return
            const c = res.calls.find((x) => x.id === d.id) ?? null
            if (dead === false) setEnv({ call: c, crews: Array.isArray(res.crews) ? res.crews : [] })
          }, () => { if (dead === false) setEnv({ call: null, crews: [] }) })
        }
        refresh()
        const stop = kbRevPushEffect(sessionId, refresh)
        return () => { dead = true; stop() }
      }, [sessionId, d.id])
      const call = (env !== null && env !== undefined) ? env.call : null
      const crews = (env !== null && env !== undefined && Array.isArray(env.crews)) ? env.crews : []
      // The bracketed head of a subject (« [acme] Draft ») is a TEAM ID only when the host lists that team. Not every bracketed word is:
      // a lot code (« [A1] Relire le contrat », « [L6-02] … ») used to be read as a team, which brought the phantom card back through
      // that door — a card headed « A1 · call », no node, and a button that led nowhere.
      const sujet = String(d.subject != null ? d.subject : '')
      const tagM = sujet.match(/^\s*\[([a-z0-9][a-z0-9-]*)\]\s*/i)
      const tag = (tagM !== null) ? String(tagM[1]) : null
      const tagAsked = (tag !== null) ? tag : ((d.crew !== null && d.crew !== undefined && String(d.crew) !== '') ? String(d.crew) : null)
      const tagKnown = (tagAsked !== null) && crews.some((x) => x !== null && x !== undefined && String(x.id) === tagAsked)
      const crewId = (call !== null && call.team != null) ? call.team : (tagKnown ? tagAsked : null)
      const crewNom = ((crews.find((x) => x.id === crewId) || {}).name) || String(crewId != null ? crewId : '?')
      const st = (call !== null && call.st != null) ? call.st : d.st
      const n = (call !== null && typeof call.n === 'number') ? call.n : null
      const nodes = (call !== null && Array.isArray(call.nodes)) ? call.nodes : []
      const short = (call !== null && typeof call.short === 'string') ? call.short : ''
      // A bracketed head is stripped from the shown subject only when it really was the team of the call: an unknown code stays
      // visible in the one-line row, since that row is the only place left to carry it.
      const stripTag = (tag !== null) && (tagKnown || (call !== null && call.team != null))
      const intro = stripTag ? sujet.replace(/^\s*\[[a-z0-9][a-z0-9-]*\]\s*/i, '') : sujet
      const mono = crewNom.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()
      // A task of the board that belongs to no team of ours (no [team] tag in its subject, no call the host knows) used to draw a card
      // that read « ? · call », an empty line and a button that led nowhere. It is one line now: its state and its subject. While the
      // host has not answered yet only the subject shows, so the card does not flash and then change.
      if (crewId == null || crewId === '') {
        const stKey = ['pending', 'active', 'waiting', 'done', 'rejected'].indexOf(String(st)) >= 0 ? String(st) : 'pending'
        return h('div', { className: 'kbtc-wrap', 'data-kb': 'team-call-card', 'data-plain': '1' },
          env === null
            ? h('div', { className: 'kbtc-intro' }, kbBadgeSpans(intro))
            : h('div', { className: 'kbtc-plain kbtc-b-' + stKey, 'data-st': stKey },
              h('span', { className: 'kbtc-pdot' }),
              h('span', { className: 'kbtc-pst' }, kbt('kbtc.st.' + stKey)),
              intro !== '' ? h('span', { className: 'kbtc-ptxt', title: intro }, kbBadgeSpans(intro)) : null))
      }
      // Palette maquette §2 (ST + typeCol) : états et types de nœuds.
      const STC = { done: '#7FC98A', active: '#E8B85C', waiting: '#B99CF0', rejected: '#E9A197', pending: '#6E6A63' }
      const TYP = { trigger: ['#5B8DEF', '#1E2A44', '▶'], kyber: ['#C9A45C', '#3A3120', '⬡'], connector: ['#8FB8DE', '#1E2B36', '⇄'], agent: ['#6CC6BC', '#1E3A37', '●'], human: ['#B99CF0', '#2C2540', '◆'], end: ['#9C988F', '#2E2D2B', '■'] }
      const voir = () => {
        kbCrew2FocusOn(sessionId, d.id)
        kbOpenCrewView(sessionId, 'workflows-v2')
        kbClickViewTab(kbt('wv2.tab'))
      }
      return h('div', { className: 'kbtc-wrap', 'data-kb': 'team-call-card' },
        h('div', { className: 'kbtc-intro' }, kbBadgeSpans(intro)),
        h('div', { className: 'kbtc-card kbtc-b-' + String(st), 'data-st': String(st) },
          h('span', { className: 'kbtc-mono' }, mono),
          h('div', { className: 'kbtc-id' },
            h('div', { className: 'kbtc-titre' }, crewNom, ' ', h('span', { className: 'kbtc-num' }, '· ' + kbt('kbtc.appel') + (n !== null ? ' #' + String(n) : '')), st === 'done' ? h('span', { className: 'kbtc-ok', title: kbt('kbtc.done') }, ' ✓') : null),
            h('div', { className: 'kbtc-qui', title: short }, short !== '' ? kbBadgeSpans(short) : '—')),
          h('div', { className: 'kbtc-mini' }, nodes.slice(0, 5).map((nd, i) => {
            const ty = TYP[nd.type] !== undefined ? TYP[nd.type] : TYP.agent
            const ns = (nd.st != null && STC[nd.st] !== undefined) ? nd.st : 'pending'
            return h('span', { key: (nd.id != null ? String(nd.id) : String(i)), style: { display: 'flex', alignItems: 'center', flexGrow: i > 0 ? 1 : 0, flexShrink: 0 } },
              i > 0 ? h('span', { style: { flexGrow: 1, height: 0, minWidth: '8px', margin: '0 5px', borderTop: '2px ' + (ns === 'pending' ? 'dashed #3E3C38' : 'solid ' + STC[ns]) } }) : null,
              h('span', { className: 'kbtc-dot', title: String(nd.label != null ? nd.label : ''), style: { background: ty[1], color: ty[0], border: (ns === 'pending' ? '1.5px dashed #55524D' : '1.5px solid ' + STC[ns]) } }, ty[2]))
          })),
          h('button', { type: 'button', className: 'kbtc-voir', onClick: () => { voir() } }, kbt('kbtc.voir') + ' →')))
    }
    const KBTC_CSS =
      '.kbtc-wrap{margin:10px 0;display:flex;flex-direction:column;gap:8px}' +
      '.kbtc-intro{font-size:14px;line-height:1.5;color:var(--dsw-alias-label-secondary)}' +
      '.kbtc-card{display:flex;align-items:center;gap:14px;padding:12px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}' +
      '.kbtc-plain{display:flex;align-items:center;gap:10px;min-width:0;padding:8px 12px;border-radius:10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);font-size:13px;color:var(--dsw-alias-label-secondary)}' +
      '.kbtc-pdot{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:var(--dsw-alias-label-tertiary)}' +
      '.kbtc-plain[data-st="active"] .kbtc-pdot{background:var(--dsw-alias-state-warn-primary)}' +
      '.kbtc-plain[data-st="waiting"] .kbtc-pdot{background:var(--dsw-alias-brand-primary)}' +
      '.kbtc-plain[data-st="done"] .kbtc-pdot{background:var(--dsw-alias-state-success-primary)}' +
      '.kbtc-plain[data-st="rejected"] .kbtc-pdot{background:var(--dsw-alias-state-error-primary)}' +
      '.kbtc-pst{flex:0 0 auto;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}' +
      '.kbtc-ptxt{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.kbtc-b-active{border-color:var(--dsw-alias-state-warn-primary)}' +
      '.kbtc-b-waiting{border-color:var(--dsw-alias-brand-primary)}' +
      '.kbtc-b-rejected{border-color:var(--dsw-alias-state-error-primary)}' +
      '.kbtc-mono{width:32px;height:32px;flex-shrink:0;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-family:ui-monospace,Menlo,monospace;font-size:11px;font-weight:700;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-state-warn-primary)}' +
      '.kbtc-id{width:210px;flex-shrink:0;min-width:0}' +
      '.kbtc-titre{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      // Coche done (arbitrage A, critique vision 22/09 : bordure done 1.15:1
      // quasi invisible — l'état se lit maintenant sur la coche, pas le liseré).
      '.kbtc-ok{color:var(--dsw-alias-state-success-primary);font-weight:700;margin-left:2px}' +
      '.kbtc-num{font-weight:400;color:var(--dsw-alias-label-tertiary)}' +
      '.kbtc-qui{font-size:12px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.kbtc-mini{flex-grow:1;display:flex;align-items:center;min-width:0;overflow:hidden}' +
      '.kbtc-dot{width:26px;height:26px;flex-shrink:0;box-sizing:border-box;border-radius:7px;display:flex;align-items:center;justify-content:center;font-family:ui-monospace,Menlo,monospace;font-size:10px;font-weight:700}' +
      '.kbtc-voir{height:34px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0}' +
      '.kbtc-voir:hover{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary)}' +
      '.kb-dev{display:inline-flex;align-items:center;height:18px;padding:0 6px;margin:0 2px;border-radius:5px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-state-warn-primary);font-size:11px;font-weight:700;font-family:ui-monospace,Menlo,monospace;vertical-align:middle;white-space:nowrap}'

    const KybersMain = (props) => {
      const s = useStore()
      // The pages read the field's words at each draw (kbDomainTitle): a saved choice redraws them.
      const domainTick = React.useState(0)[1]
      React.useEffect(() => kbDomainOn(() => domainTick((n) => n + 1)), [])
      // A business row that comes or goes (its plugin switched on or off) redraws the page area: a page whose row is gone is not left on screen.
      React.useEffect(() => kbBizMenu.subscribe(() => domainTick((n) => n + 1)), [])
      const us = (props !== null && props !== undefined) ? props.useSessions : null
      const sidFromStore = (typeof us === 'function') ? us((st) => (st.ids && st.ids.length ? st.ids[0] : null)) : null
      React.useEffect(() => {
        if (typeof sidFromStore === 'string' && sidFromStore.length > 0 && sidFromStore !== kbSid) {
          kbSid = sidFromStore
          load(sidFromStore)
        } else if (sidFromStore === null && state.data === null && state.loading === false) {
          load()
        }
      }, [sidFromStore])
      const inner = (() => {
        // 'kybers' is the name Search everywhere gives the Agent Teams page (kybernos-search/sources.mjs): without it here a team result opened the old read-only panel below.
        if (s.view === 'gallery' || s.view === 'marketplace' || s.view === 'kybers' || s.view === undefined) return h(TeamsHub, props)
        if (s.view === 'kaby') return h(KbKabyAgentSheet, props)
        if (s.view === 'spokesperson') return h(KbSpokesSheet, props)
        if (kbMadeIsView(s.view)) return h(KbMadeView, props)
        if (s.view === 'ai-models') return h(KbModelsView, props)
        if (s.view === 'vault') return h(KbVaultView, props)
        if (s.view === 'applications') return h(KbLauncher, props)
        if (s.view === 'pinned-app') return h(KbPinnedAppView, props)
        if (s.view === 'skills') return h(KbSkillsView, props)
        if (s.view === 'kyber') return h(KbKyberView, props)
        if (s.view === 'connectors') return h(KbConnectorsView, props)
        if (s.view === 'themes') return h(KbThemesGate, props)
        // The page of kybernos-documents is part of the module above when it is on (its menu row): this one holds examples and stays behind KB_SHOW_DOCS.
        if (s.view === 'documents') return h(KbDocumentsView, props)
        if (s.view === 'tasks') return h(ScheduledTasksPage, props)
        if (s.view === 'projects' || s.view === 'project') return h(KbSpacesView, props)
        if (s.view === 'teamedit' && typeof s.detailPath === 'string') return h(TeamEdit, props)
        if ((s.view === 'teaminfo' || s.view === 'detail') && typeof s.detailPath === 'string') return h(KybersTeamInfo, props)
        if (kbBizMenu.has(s.view)) return h(KbBusinessView, Object.assign({}, props, { id: s.view }))
        return h(KybersPanel, props)
      })()
      return h(KbBoundary, null, inner)
    }
    // ── Sidebar Pinned Apps (client store, + modal, embedded canvas)
    const kbPinnedAppsState = { apps: [], loaded: false, listeners: new Set() }
    const kbPinnedNotify = () => { for (const fn of kbPinnedAppsState.listeners) { try { fn(kbPinnedAppsState.apps) } catch (e) { /* listener error */ } } }
    const kbPinnedSafeUrl = (raw) => {
      try {
        if (typeof raw !== 'string') return ''
        const t = raw.trim()
        if (t === '' || /[\u0000-\u001f\u007f]/.test(t)) return ''
        if (t.startsWith('/')) return (t.startsWith('//') || t.startsWith('/\\')) ? '' : t
        const u = new URL(t)
        return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : ''
      } catch (e) { return '' }
    }
    const kbPinnedDomainOf = (url) => {
      try {
        if (typeof url !== 'string' || url === '') return ''
        if (url.startsWith('/kybernos/apps/')) return 'Kybernos'
        if (url.startsWith('/')) return 'Creations'
        return new URL(url).hostname
      } catch (e) { return '' }
    }
    /** The glyph of a pinned row: an icon NAME ('globe', 'users'…) is drawn, never written out; an emoji is text; nothing gives the menu's globe. */
    const kbPinnedIconOf = (app) => {
      const raw = app !== null && typeof app === 'object' && typeof app.icon === 'string' ? app.icon.trim() : ''
      if (raw === '') return Icon('kbGlobe', 15)
      if (/^[A-Za-z][A-Za-z0-9-]*$/.test(raw)) { const own = Icon(raw === 'globe' ? 'kbGlobe' : raw, 16); if (own !== null) return own; kbLoadIconNodes(); return h(KbDynIcon, { name: raw, size: 16 }) }
      return raw
    }
    /** The tint of a pinned row's icon: a #rrggbb the person chose, or '' (the menu's own colour). */
    const kbPinnedColorOf = (app) => {
      const raw = app !== null && typeof app === 'object' && typeof app.color === 'string' ? app.color.trim() : ''
      return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : ''
    }
    // The « Icon and color » picker of a pinned app and of a workspace (like Claude Code's): the short set the menu draws until the person types, then every
    // icon of the host (/icons, searched by name, search words and concepts like the other pickers); ten colours and a custom one.
    const KB_PIN_COLORS = ['#6b7280', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899']
    const kbPinIconNames = () => Object.keys(LUCIDE).filter((n) => !/^kb[A-Z]/.test(n) && !/View$/.test(n))
    let kbPinAllIcons = null
    const kbPinLoadAll = (done) => {
      if (kbPinAllIcons !== null || kbRemoteOk !== true) return
      kbPinAllIcons = []
      fetch(kbApiBase() + '/icons', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : null)).then((body) => {
        kbPinAllIcons = body !== null && body !== undefined && Array.isArray(body.icons) ? body.icons : null
        done()
      }).catch(() => { kbPinAllIcons = null })
    }
    const KbPinIconPicker = (props) => {
      const [q, setQ] = React.useState('')
      const [, tick] = React.useState(0)
      kbUseIconsRev()
      const tags = kbUseIconTags()
      const words = q.trim().toLowerCase()
      const all = Array.isArray(kbPinAllIcons) && kbPinAllIcons.length > 0 ? kbPinAllIcons : kbPinIconNames()
      const names = words === '' ? kbPinIconNames() : kbIconSearch(words, all, tags).slice(0, 300)
      const typed = (v) => { setQ(v); if (v.trim() !== '') { kbLoadIconTags(); kbLoadIconNodes(); kbPinLoadAll(() => tick((n) => n + 1)) } }
      const hex = kbHex(props.color)
      return h('div', { className: 'kb-ipk', 'data-kb': 'pin-icon-picker' },
        h('input', { className: 'kb-ipk-search', type: 'search', value: q, placeholder: kbe('Search all icons', 'Chercher parmi toutes les icônes'), 'aria-label': kbe('Search icons', 'Chercher une icône'), autoFocus: true, onChange: (e) => typed(e.target.value) }),
        h('div', { className: 'kb-ipk-grid', role: 'listbox', 'aria-label': kbe('Icons', 'Icônes') },
          names.length === 0
            ? h('span', { style: { gridColumn: '1 / -1', fontSize: '12px', opacity: 0.7, padding: '6px 2px' } }, kbe('No icon by that name.', 'Aucune icône de ce nom.'))
            : names.map((n) => h('button', {
              key: n, type: 'button', className: 'kb-ipk-ico' + (props.icon === n ? ' on' : ''), title: n, 'aria-label': n, 'aria-selected': props.icon === n,
              style: props.color !== '' ? { color: props.color } : undefined,
              onClick: () => props.onIcon(n)
            }, h(KbDynIcon, { name: n, size: 16 })))),
        h('div', { className: 'kb-ipk-sw', role: 'listbox', 'aria-label': kbe('Colors', 'Couleurs') },
          KB_PIN_COLORS.map((c) => h('button', {
            key: c, type: 'button', className: 'kb-ipk-dot' + (hex === c ? ' on' : ''), title: c, 'aria-label': kbe('Color {c}', 'Couleur {c}').replace('{c}', c), 'aria-selected': hex === c,
            style: { background: c }, onClick: () => props.onColor(c)
          })),
          h('label', { className: 'kb-ipk-dot kb-ipk-custom' + (hex !== '' && KB_PIN_COLORS.indexOf(hex) < 0 ? ' on' : ''), title: kbt('kbui.custom'), 'data-kb': 'pin-icon-custom', style: hex !== '' && KB_PIN_COLORS.indexOf(hex) < 0 ? { background: hex } : undefined },
            h('input', { type: 'color', 'aria-label': kbt('kbui.custom'), value: hex !== '' ? hex : KB_PIN_COLORS[0], onChange: (e) => props.onColor(e.target.value) })),
          h('button', { type: 'button', className: 'kb-ipk-reset', 'data-kb': 'pin-icon-reset', onClick: props.onReset }, kbe('Reset icon and color', 'Réinitialiser')))) 
    }
    const kbPinnedUpdate = async (id, payload) => {
      try {
        const res = await fetch('/kybernos/pinned-apps/' + encodeURIComponent(id), {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        const data = await res.json()
        if (data && data.ok === true && Array.isArray(data.apps)) {
          kbPinnedAppsState.apps = data.apps
          kbPinnedAppsState.loaded = true
          kbPinnedNotify()
        }
        return data
      } catch (e) { return { ok: false, error: 'network_error' } }
    }
    const kbPinnedFetch = async () => {
      try {
        const res = await fetch('/kybernos/pinned-apps', { credentials: 'same-origin' })
        if (!res.ok) return kbPinnedAppsState.apps
        const data = await res.json()
        if (data && data.ok === true && Array.isArray(data.apps)) {
          kbPinnedAppsState.apps = data.apps
          kbPinnedAppsState.loaded = true
          kbPinnedNotify()
        }
      } catch (e) { /* offline or route unavailable */ }
      return kbPinnedAppsState.apps
    }
    const kbPinnedAdd = async (payload) => {
      try {
        const res = await fetch('/kybernos/pinned-apps', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        const data = await res.json()
        if (data && data.ok === true && Array.isArray(data.apps)) {
          kbPinnedAppsState.apps = data.apps
          kbPinnedAppsState.loaded = true
          kbPinnedNotify()
        }
        return data
      } catch (e) { return { ok: false, error: 'network_error' } }
    }
    const kbPinnedRemove = async (id) => {
      try {
        const res = await fetch('/kybernos/pinned-apps/' + encodeURIComponent(id), {
          method: 'DELETE',
          credentials: 'same-origin'
        })
        const data = await res.json()
        if (data && data.ok === true && Array.isArray(data.apps)) {
          kbPinnedAppsState.apps = data.apps
          kbPinnedNotify()
        }
        return data
      } catch (e) { return { ok: false, error: 'network_error' } }
    }
    const useKbPinnedApps = () => {
      const [apps, setApps] = React.useState(() => kbPinnedAppsState.apps)
      React.useEffect(() => {
        const onUpdate = (next) => setApps(next.slice())
        kbPinnedAppsState.listeners.add(onUpdate)
        if (kbPinnedAppsState.loaded !== true) { void kbPinnedFetch() }
        return () => { kbPinnedAppsState.listeners.delete(onUpdate) }
      }, [])
      return apps
    }
    // The stylesheet is a file of its own (pinned-apps.css, served by the host), linked once: it no longer weighs on client.js and its 4 MB cap.
    const kbPinnedEnsureCss = () => {
      try {
        if (typeof document === 'undefined' || document.getElementById('kb-pinned-apps-css')) return
        const link = document.createElement('link')
        link.id = 'kb-pinned-apps-css'
        link.rel = 'stylesheet'
        link.href = '/kybernos-technique/pinned-apps.css'
        document.head.appendChild(link)
      } catch (e) { /* headless or no document */ }
    }
    // The model pill of picture and video calls in the chat (media-model-pill.js, served by the host: client.js is at its 4 MB cap).
    try { if (typeof window !== 'undefined' && window.__KB_MM_PILL__ !== true) import('/kybernos-technique/media-model-pill.js').catch(() => {}) } catch (e) { /* the chat stays as DSH draws it */ }
    const KbPinAppModal = (props) => {
      try {
        const edit = props.editApp !== undefined && props.editApp !== null ? props.editApp : null
        const [tab, setTab] = React.useState('external')
        const [title, setTitle] = React.useState(edit !== null ? edit.title : '')
        const [url, setUrl] = React.useState(edit !== null ? edit.url : '')
        const [err, setErr] = React.useState('')
        const [busy, setBusy] = React.useState(false)
        const [icon, setIcon] = React.useState(edit !== null && typeof edit.icon === 'string' ? edit.icon : '')
        const [color, setColor] = React.useState(edit !== null ? kbPinnedColorOf(edit) : '')
        const [pickerOpen, setPickerOpen] = React.useState(false)
        const [cloudSites, setCloudSites] = React.useState(() => {
          try {
            const cached = typeof kbSites === 'object' && kbSites !== null ? kbSites.state().sites : []
            return Array.isArray(cached) ? cached.filter((s) => s && s.state !== 'taken_down' && typeof s.slug === 'string') : []
          } catch (e) { return [] }
        })
        const [cloudLoading, setCloudLoading] = React.useState(false)
        const [artPreviews, setArtPreviews] = React.useState({})
        React.useEffect(() => {
          // The edit dialog lists the Cloud Computer's apps too (« Apps Kaby made »): it reads them as the Cloud Computer tab does.
          if (tab !== 'cloud' && edit === null) return
          let alive = true
          setCloudLoading(true)
          try {
            fetch('/kybernos-cloud/sites', { credentials: 'same-origin' })
              .then((r) => (r.ok ? r.json().catch(() => null) : null))
              .then((j) => {
                if (!alive) return
                if (j && j.ok === true && Array.isArray(j.sites)) {
                  setCloudSites(j.sites.filter((s) => s && s.state !== 'taken_down' && typeof s.slug === 'string'))
                }
                setCloudLoading(false)
              })
              .catch(() => { if (alive) setCloudLoading(false) })
          } catch (e) {
            if (alive) setCloudLoading(false)
          }
          return () => { alive = false }
        }, [tab])
        const htmlArts = Array.isArray(props.artifacts)
          ? props.artifacts.filter((a) => a && typeof a.path === 'string' && /\.html?$/i.test(a.path)).slice(0, 20)
          : []
        React.useEffect(() => {
          if (tab !== 'creation' || htmlArts.length === 0) return
          let alive = true
          htmlArts.forEach((a) => {
            if (!a || !a.path) return
            try {
              fetch('/kybernos/art-raw?path=' + encodeURIComponent(a.path), { credentials: 'same-origin' })
                .then((r) => (r.ok ? r.text() : ''))
                .then((html) => {
                  if (!alive || typeof html !== 'string' || html === '') return
                  setArtPreviews((prev) => (prev[a.path] === html ? prev : Object.assign({}, prev, { [a.path]: html })))
                })
                .catch(() => {})
            } catch (e) { /* ignore preview fetch errors */ }
          })
          return () => { alive = false }
        }, [tab, htmlArts.map((a) => a.path).join('|')])
        const artLabelOf = (a) => {
          const rawPath = String((a && a.path) || '').replace(/\\/g, '/')
          const parts = rawPath.split('/').filter(Boolean)
          const file = (a && a.name) || parts[parts.length - 1] || 'Creation'
          const stem = file.replace(/\.html?$/i, '') || file
          const parent = parts.length >= 2 ? parts[parts.length - 2] : ''
          if (/^index$/i.test(stem) && parent) {
            return { title: parent, sub: parent + '/' + file }
          }
          return { title: stem, sub: parent ? parent + '/' + file : file }
        }
        const submit = async (override) => {
          setErr('')
          if (edit !== null) {
            if (title.trim() === '') { setErr(kbe('Please enter a title.', 'Saisis un titre.')); return }
            if (!kbPinnedSafeUrl(url.trim())) { setErr(kbe('Enter a valid http://, https://, or /... URL.', 'Saisis une adresse valide : http://, https:// ou /...')); return }
            setBusy(true)
            const saved = await kbPinnedUpdate(edit.id, { title: title.trim(), url: url.trim(), icon, color })
            setBusy(false)
            if (saved && saved.ok === true) { props.onClose(); return }
            setErr(saved && saved.error === 'duplicate_url' ? kbe('Another pinned app already uses this link.', 'Une autre app épinglée utilise déjà ce lien.') : kbe('Could not save the changes.', 'Les modifications n’ont pas pu être enregistrées.'))
            return
          }
          const payload = override || { title: title.trim(), url: url.trim(), source: tab }
          if (!payload.title) { setErr(kbe('Please enter a title.', 'Saisis un titre.')); return }
          if (!kbPinnedSafeUrl(payload.url)) { setErr(kbe('Enter a valid http://, https://, or /... URL.', 'Saisis une adresse valide : http://, https:// ou /...')); return }
          setBusy(true)
          const res = await kbPinnedAdd(payload)
          setBusy(false)
          if (res && res.ok === true) {
            if (typeof props.onPinned === 'function') props.onPinned(res.app)
            props.onClose()
          } else {
            setErr(kbe('Could not pin app.', 'L’app n’a pas pu être épinglée.'))
          }
        }
        const siteUrlOf = (s) => (typeof s.url === 'string' && s.url !== '' ? s.url : (s.slug ? 'https://' + s.slug + '.kaby.app' : ''))
        const hostOf = (u) => { try { return new URL(u).hostname } catch (e) { return u } }
        if (edit !== null) {
          // « Edit pinned app »: the apps Kaby made on this instance are offered as a list (its Creations on this computer, its Cloud Computer
          // sites, the apps that ship with Kybernos), so nobody has to type /kybernos/art-raw?path=… by hand; the address stays reachable folded.
          const found = []
          const seen = new Set()
          const add = (item) => { if (item.url && !seen.has(item.url)) { seen.add(item.url); found.push(item) } }
          add({ title: 'CRM', url: '/kybernos/apps/crm', where: 'Kybernos' })
          htmlArts.forEach((a) => { const l = artLabelOf(a); add({ title: l.title, sub: l.sub, url: '/kybernos/art-raw?path=' + encodeURIComponent(a.path), where: 'This computer' }) })
          cloudSites.forEach((cs) => {
            const href = siteUrlOf(cs)
            add({ title: (typeof cs.title === 'string' && cs.title.trim() !== '') ? cs.title.trim() : cs.slug, sub: hostOf(href), url: href, where: 'Cloud Computer' })
          })
          const pick = (item) => {
            setErr('')
            setUrl(item.url)
            // The name follows the app picked, unless the person already typed another one.
            if (title.trim() === '' || title.trim() === edit.title) setTitle(item.title)
          }
          const ico = icon !== '' ? kbPinnedIconOf({ icon }) : Icon('kbGlobe', 16)
          return kbPortalDe(h('div', { className: 'kb-pin-modal-bg', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
            h('div', { className: 'kb-pin-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': kbe('Edit pinned app', 'Modifier l’app épinglée'), 'data-kb': 'pin-edit' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' } },
                h('strong', { style: { fontSize: '15px' } }, kbe('Edit pinned app', 'Modifier l’app épinglée')),
                h('button', { type: 'button', className: 'kb-pin-act', onClick: props.onClose, 'aria-label': kbe('Close', 'Fermer') }, '✕')),
              h('label', { style: { fontSize: '12px', opacity: 0.8 } }, kbe('Icon and title', 'Icône et titre')),
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('button', {
                  type: 'button', className: 'kb-ipk-trigger', 'data-kb': 'pin-icon-trigger', title: kbe('Icon and color', 'Icône et couleur'), 'aria-label': kbe('Icon and color', 'Icône et couleur'),
                  'aria-expanded': pickerOpen, style: color !== '' ? { color } : undefined, onClick: () => setPickerOpen(!pickerOpen)
                }, ico),
                h('input', { className: 'kb-pin-field', type: 'text', maxLength: 80, value: title, 'aria-label': kbe('Title', 'Titre'), onChange: (e) => setTitle(e.target.value) })),
              pickerOpen
                ? h(KbPinIconPicker, {
                  icon, color,
                  onIcon: (n) => setIcon(n),
                  onColor: (c) => setColor(c),
                  onReset: () => { setIcon(''); setColor('') }
                })
                : null,
              h('label', { style: { fontSize: '12px', opacity: 0.8 } }, kbe('App', 'App')),
              h('div', { className: 'kb-pin-found', role: 'listbox', 'aria-label': kbe('Apps Kaby made', 'Apps faites par Kaby'), 'data-kb': 'pin-found' },
                found.map((item) => h('button', {
                  key: item.url, type: 'button', className: 'kb-pin-found-row' + (item.url === url.trim() ? ' on' : ''), role: 'option',
                  'aria-selected': item.url === url.trim(), title: item.sub || item.url, onClick: () => pick(item)
                },
                h('span', { 'aria-hidden': 'true', style: { display: 'inline-flex', opacity: 0.8 } }, Icon(item.where === 'Cloud Computer' ? 'cloud' : item.where === 'Kybernos' ? 'kbApps' : 'monitor', 15)),
                h('span', { className: 'kb-pin-found-name' }, item.title),
                h('span', { className: 'kb-pin-found-where' }, item.where === 'Cloud Computer' ? kbe('Cloud Computer', 'Ordinateur cloud') : item.where === 'This computer' ? kbe('This computer', 'Cet ordinateur') : item.where))),
                cloudLoading ? h('span', { style: { fontSize: '11.5px', opacity: 0.7, padding: '4px 8px' } }, kbe('Looking for Cloud Computer apps…', 'Recherche des apps de l’ordinateur cloud…')) : null),
              h('details', { className: 'kb-pin-manual', open: url.trim() !== '' && !seen.has(url.trim()) },
                h('summary', null, kbe('Or enter an address', 'Ou saisis une adresse')),
                h('div', { className: 'kb-pin-manual-body' },
                  h('input', { className: 'kb-pin-field', type: 'url', value: url, 'aria-label': kbe('Address', 'Adresse'), placeholder: 'https://example.com', onChange: (e) => setUrl(e.target.value) }))),
              err !== '' ? h('div', { style: { color: 'var(--kb-danger, currentColor)', fontSize: '12px', margin: '6px 0' } }, err) : null,
              h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' } },
                h('button', { type: 'button', className: 'kb-pin-tab', style: { flex: 'none' }, onClick: props.onClose }, kbe('Cancel', 'Annuler')),
                h('button', { type: 'button', className: 'kb-pin-tab active', style: { flex: 'none' }, disabled: busy, 'data-kb': 'pin-edit-save', onClick: () => { void submit() } }, kbe('Save', 'Enregistrer'))))))
        }
        // Drawn in the body of the page (kbPortalDe): the button sits in the sidebar, and in a narrow window that column carries a CSS transform, which would make it the
        // containing block of this `position: fixed` veil and squeeze the dialog into the 56 px rail.
        return kbPortalDe(h('div', { className: 'kb-pin-modal-bg', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
          h('div', { className: 'kb-pin-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': kbe('Pin an app to sidebar', 'Épingler une app dans la barre latérale') },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
              h('strong', { style: { fontSize: '15px' } }, kbe('Pin an app to sidebar', 'Épingler une app dans la barre latérale')),
              h('button', { type: 'button', className: 'kb-pin-act', onClick: props.onClose, 'aria-label': kbe('Close', 'Fermer') }, '✕')),
            h('div', { className: 'kb-pin-tabs' },
              h('button', { type: 'button', className: 'kb-pin-tab' + (tab === 'creation' ? ' active' : ''), onClick: () => { setTab('creation'); setErr('') } }, kbe('Creations', 'Créations')),
              h('button', { type: 'button', className: 'kb-pin-tab' + (tab === 'cloud' ? ' active' : ''), onClick: () => { setTab('cloud'); setErr('') } }, kbe('Cloud Computer', 'Ordinateur cloud')),
              h('button', { type: 'button', className: 'kb-pin-tab' + (tab === 'external' ? ' active' : ''), onClick: () => { setTab('external'); setErr('') } }, kbe('External URL', 'Adresse externe'))),
            tab === 'creation'
              ? (htmlArts.length > 0
                ? h('div', { className: 'kb-pin-grid' },
                  htmlArts.map((a) => {
                    const labelInfo = artLabelOf(a)
                    const rawUrl = '/kybernos/art-raw?path=' + encodeURIComponent(a.path)
                    const previewHtml = artPreviews[a.path]
                    return h('button', {
                      key: a.path, type: 'button', className: 'kb-pin-card',
                      disabled: busy,
                      title: labelInfo.sub,
                      onClick: () => { void submit({ title: labelInfo.title, url: rawUrl, source: 'creation' }) }
                    },
                    h('div', { className: 'kb-pin-card-thumb', 'aria-hidden': 'true' },
                      typeof previewHtml === 'string' && previewHtml !== ''
                        ? h('iframe', {
                          className: 'kb-pin-thumb-frame',
                          srcDoc: previewHtml,
                          sandbox: 'allow-scripts',
                          tabIndex: -1,
                          loading: 'lazy',
                          title: labelInfo.title
                        })
                        : h('span', { className: 'kb-pin-card-badge' }, Icon('globe', 15))),
                    h('div', { className: 'kb-pin-card-body' },
                      h('span', { className: 'kb-pin-card-name' }, labelInfo.title),
                      h('span', { className: 'kb-pin-card-sub' }, labelInfo.sub)))
                  }))
                // Recette 2026-12-12 (U-29, W-25): the empty state names the way out and offers it, instead of « switch tabs ».
                : h('div', { 'data-kb': 'pin-creations-empty', style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', margin: '8px 0' } },
                  h('p', { style: { fontSize: '13px', opacity: 0.75, margin: 0 } }, kbe('None of your creations is a web page yet. Pin an address instead, or ask Kaby to make one.', 'Aucune de tes créations n’est encore une page web. Épingle plutôt une adresse, ou demande à Kaby d’en créer une.')),
                  h('button', { type: 'button', className: 'kb-pin-tab active', style: { flex: 'none' }, 'data-kb': 'pin-creations-empty-go', onClick: () => { setTab('external'); setErr('') } }, kbe('Enter an address', 'Saisir une adresse'))))
              : tab === 'cloud'
                ? h('div', null,
                  cloudSites.length > 0
                    ? h('div', { className: 'kb-pin-grid' },
                      cloudSites.map((s) => {
                        const href = siteUrlOf(s)
                        const host = hostOf(href)
                        const label = (typeof s.title === 'string' && s.title.trim() !== '') ? s.title.trim() : s.slug
                        return h('button', {
                          key: s.slug, type: 'button', className: 'kb-pin-card',
                          disabled: busy,
                          title: label + ' — ' + href,
                          onClick: () => { void submit({ title: label, url: href, source: 'cloud' }) }
                        },
                        h('div', { className: 'kb-pin-card-thumb', 'aria-hidden': 'true' },
                          href
                            ? h('iframe', {
                              className: 'kb-pin-thumb-frame',
                              src: href,
                              sandbox: 'allow-scripts allow-same-origin',
                              tabIndex: -1,
                              loading: 'lazy',
                              title: label
                            })
                            : h('span', { className: 'kb-pin-card-badge' }, Icon('globe', 15)),
                          h('span', { className: 'kb-pin-card-status' },
                            h('span', { className: 'kb-pin-card-dot' }),
                            kbe('Live', 'En ligne'))),
                        h('div', { className: 'kb-pin-card-body' },
                          h('span', { className: 'kb-pin-card-name' }, label),
                          h('span', { className: 'kb-pin-card-sub' }, host)))
                      }))
                    : h('p', { style: { fontSize: '13px', opacity: 0.75, margin: '8px 0' } },
                      cloudLoading ? kbe('Loading Cloud Computer apps…', 'Chargement des apps de l’ordinateur cloud…') : kbe('No published Cloud Computer apps found yet.', 'Aucune app publiée sur l’ordinateur cloud pour l’instant.')),
                  h('details', { className: 'kb-pin-manual', open: cloudSites.length === 0 && !cloudLoading },
                    h('summary', null, kbe('Or enter a URL manually', 'Ou saisis une adresse à la main')),
                    h('div', { className: 'kb-pin-manual-body' },
                      h('label', { style: { fontSize: '12px', opacity: 0.8 } }, kbe('Title', 'Titre')),
                      h('input', { className: 'kb-pin-field', type: 'text', maxLength: 80, value: title, placeholder: kbe('My Cloud App', 'Mon app cloud'), onChange: (e) => setTitle(e.target.value) }),
                      h('label', { style: { fontSize: '12px', opacity: 0.8 } }, kbe('Cloud Computer URL', 'Adresse de l’ordinateur cloud')),
                      h('input', { className: 'kb-pin-field', type: 'url', value: url, placeholder: 'https://my-app.kaby.app', onChange: (e) => setUrl(e.target.value) }),
                      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' } },
                        h('button', { type: 'button', className: 'kb-pin-tab', style: { flex: 'none' }, onClick: props.onClose }, kbe('Cancel', 'Annuler')),
                        h('button', { type: 'button', className: 'kb-pin-tab active', style: { flex: 'none' }, disabled: busy, onClick: () => { void submit() } }, kbe('Pin app', 'Épingler'))))))
                : h('div', null,
                  h('label', { style: { fontSize: '12px', opacity: 0.8 } }, kbe('Title', 'Titre')),
                  h('input', { className: 'kb-pin-field', type: 'text', maxLength: 80, value: title, placeholder: kbe('Linear, Notion, Dashboard…', 'Linear, Notion, Tableau de bord…'), onChange: (e) => setTitle(e.target.value) }),
                  h('label', { style: { fontSize: '12px', opacity: 0.8 } }, kbe('URL (https://...)', 'Adresse (https://...)')),
                  h('input', { className: 'kb-pin-field', type: 'url', value: url, placeholder: 'https://example.com', onChange: (e) => setUrl(e.target.value) })),
            err !== '' ? h('div', { style: { color: 'var(--kb-danger, currentColor)', fontSize: '12px', marginBottom: '8px' } }, err) : null,
            tab === 'external'
              ? h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' } },
                h('button', { type: 'button', className: 'kb-pin-tab', style: { flex: 'none' }, onClick: props.onClose }, kbe('Cancel', 'Annuler')),
                h('button', { type: 'button', className: 'kb-pin-tab active', style: { flex: 'none' }, disabled: busy, onClick: () => { void submit() } }, kbe('Pin app', 'Épingler')))
              : null)))
      } catch (e) { return null }
    }
    // Static vector artwork, never taken from pins or user input.
    // A name is a pair [en, fr], read when the page is drawn: resolved here it kept the language of the start, English most of the time (R23-25).
    const kbLauncherCards = [
      [17, "Documents", 4, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><path fill=\"#ffb132\" d=\"M5 18q0-7 7-7h17l8 9h23q7 0 7 7v26q0 8-8 8H12q-7 0-7-8Z\"></path><path fill=\"#ff861a\" d=\"M11 31h55l-5 24q-1 6-7 6H11q-5 0-5-7Z\"></path><path fill=\"#ffcb52\" d=\"M12 30h53L9 57Z\"></path></svg>"],
      [9, "Creative Studio", 4, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><rect x=\"9\" y=\"10\" width=\"44\" height=\"48\" rx=\"11\" transform=\"rotate(-12 31 34)\" fill=\"#fb6caa\"></rect><rect x=\"19\" y=\"14\" width=\"44\" height=\"48\" rx=\"11\" transform=\"rotate(10 41 38)\" fill=\"#8862f7\"></rect><path d=\"M22 18Q25 11 35 13L50 16 56 41Q58 51 49 53L20 58Q15 57 16 48Z\" fill=\"#6632cc\"></path><path d=\"M31 25q0-3 3-1l16 10q3 2 0 4L34 48q-3 2-3-1Z\" fill=\"white\"></path></svg>"],
      [18, ['Creations', 'Créations'], 4, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><path fill=\"#9555ee\" d=\"M36 3l29 16v34L36 69 7 53V19Z\"></path><path fill=\"#6444cd\" d=\"M36 36l29-17v34L36 69Z\"></path><path fill=\"#ca89fa\" d=\"M7 19L36 3l29 16-29 17Z\"></path><path fill=\"#fff\" d=\"M33 8l4 9 10 3-10 4-4 9-4-9-9-4 9-3Z\"></path></svg>"],
      [4, "CRM", 3, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><circle cx=\"47\" cy=\"22\" r=\"11\" fill=\"#ffb43c\"></circle><rect x=\"30\" y=\"36\" width=\"34\" height=\"23\" rx=\"11.5\" fill=\"#ff7641\"></rect><circle cx=\"24\" cy=\"24\" r=\"13\" fill=\"#f84776\"></circle><path d=\"M5 56a19 19 0 0 1 38 0v5H12a7 7 0 0 1-7-5\" fill=\"#dc317d\"></path><path d=\"M37 38a19 19 0 0 1 6 14v7h-3a12 12 0 0 1-3-21\" fill=\"#a32474\"></path></svg>"],
      [7, "Growth Marketing", 3, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><path d=\"M6 57V38L27 17v19L6 57\" fill=\"#39dace\"></path><path d=\"M6 57h22l22-22H28\" fill=\"#079788\"></path><path d=\"M24 59L55 28\" stroke=\"#19be92\" stroke-width=\"14\" stroke-linecap=\"round\"></path><path d=\"M32 10h31v31Z\" fill=\"#12bc93\"></path><path d=\"M42 20l10 10-12 12-10-10\" fill=\"#007b72\"></path></svg>"],
      [19, ['AI Agents', 'Agents IA'], 5, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><rect x=\"33\" y=\"4\" width=\"6\" height=\"14\" rx=\"3\" fill=\"#263aa6\"></rect><circle cx=\"36\" cy=\"7\" r=\"5\" fill=\"#ffb132\"></circle><rect x=\"3\" y=\"31\" width=\"10\" height=\"18\" rx=\"5\" fill=\"#0bc6ab\"></rect><rect x=\"59\" y=\"31\" width=\"10\" height=\"18\" rx=\"5\" fill=\"#0bc6ab\"></rect><rect x=\"9\" y=\"16\" width=\"54\" height=\"48\" rx=\"15\" fill=\"#3869ef\"></rect><rect x=\"17\" y=\"26\" width=\"38\" height=\"26\" rx=\"11\" fill=\"#fff\"></rect><circle cx=\"28\" cy=\"39\" r=\"4.5\" fill=\"#263aa6\"></circle><circle cx=\"44\" cy=\"39\" r=\"4.5\" fill=\"#263aa6\"></circle></svg>"],
      [12, ['Teams', 'Équipes'], 5, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><circle cx=\"17\" cy=\"45\" r=\"10\" fill=\"#0bc6ab\"></circle><rect x=\"3\" y=\"56\" width=\"28\" height=\"10\" rx=\"5\" fill=\"#0bc6ab\"></rect><circle cx=\"55\" cy=\"45\" r=\"10\" fill=\"#3869ef\"></circle><rect x=\"41\" y=\"56\" width=\"28\" height=\"10\" rx=\"5\" fill=\"#3869ef\"></rect><circle cx=\"36\" cy=\"19\" r=\"10\" fill=\"#9042ab\"></circle><rect x=\"22\" y=\"30\" width=\"28\" height=\"10\" rx=\"5\" fill=\"#9042ab\"></rect><path fill=\"#ffb132\" d=\"M56 3l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z\"></path></svg>"],
      [13, ['Automations', 'Automatisations'], 5, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><rect x=\"6\" y=\"12\" width=\"41\" height=\"17\" rx=\"8\" fill=\"#3869ef\"></rect><rect x=\"25\" y=\"43\" width=\"41\" height=\"17\" rx=\"8\" fill=\"#0bc6ab\"></rect><path fill=\"#ffb132\" d=\"M40 4L15 41h17L28 68l29-39H39Z\"></path><path fill=\"#f68132\" d=\"M32 41l25-12H32Z\"></path></svg>"],
      [14, ['Skills', 'Compétences'], 5, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><path fill=\"#9042ab\" d=\"M36 3l10 19 21 5-15 16 3 23-19-10-20 10 4-23L4 27l22-5Z\"></path><path fill=\"#fc6180\" d=\"M4 27l32 9 31-9-21-5L36 3 26 22Z\"></path><path fill=\"#ffb132\" d=\"M36 36l19 30-3-23 15-16Z\"></path></svg>"],
      [15, 'Apps', 6, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><g transform=\"rotate(45 36 36)\"><rect x=\"18\" y=\"5\" width=\"36\" height=\"28\" rx=\"13\" fill=\"#3869ef\"></rect><rect x=\"18\" y=\"39\" width=\"36\" height=\"28\" rx=\"13\" fill=\"#0bc6ab\"></rect><rect x=\"26\" y=\"27\" width=\"6\" height=\"18\" rx=\"3\" fill=\"#263aa6\"></rect><rect x=\"40\" y=\"27\" width=\"6\" height=\"18\" rx=\"3\" fill=\"#263aa6\"></rect></g></svg>"],
      [20, ['AI Providers & Models', 'Fournisseurs IA et modèles'], 5, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><path d=\"M22 6v10M36 6v10M50 6v10M22 56v10M36 56v10M50 56v10M6 22h10M6 36h10M6 50h10M56 22h10M56 36h10M56 50h10\" stroke=\"#263aa6\" stroke-width=\"6\" stroke-linecap=\"round\"></path><rect x=\"13\" y=\"13\" width=\"46\" height=\"46\" rx=\"12\" fill=\"#3869ef\"></rect><path d=\"M36 21l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z\" fill=\"#ffb43c\"></path></svg>"],
      [16, "App Studio", 6, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 72 72\"><rect x=\"6\" y=\"8\" width=\"60\" height=\"56\" rx=\"8\" fill=\"#9042ab\"></rect><rect x=\"6\" y=\"8\" width=\"60\" height=\"15\" rx=\"6\" fill=\"#fc6180\"></rect><circle cx=\"15\" cy=\"15\" r=\"2\" fill=\"#fff\"></circle><circle cx=\"22\" cy=\"15\" r=\"2\" fill=\"#fff\"></circle><rect x=\"14\" y=\"29\" width=\"15\" height=\"28\" rx=\"3\" fill=\"#fff\"></rect><rect x=\"35\" y=\"29\" width=\"23\" height=\"11\" rx=\"3\" fill=\"#ffb132\"></rect><rect x=\"35\" y=\"46\" width=\"23\" height=\"11\" rx=\"3\" fill=\"#0bc6ab\"></rect></svg>"]
    ]
    // <kb-launcher-tiles>
    // The tiles a plugin puts on the Applications page (docs/dev/business-menu.md, « A tile on the Applications page »). The core knows no such plugin by name; the artwork stays here.
    //   window.__KB_LAUNCHER__.register({ id, label: { en, fr }, art, group, order, open: () => void, ready: () => Promise<boolean|'archived'|'install'>, plan?, install? })
    //   ready answers 'install' for a shipped module the page can put in with one click: plan() lists what it adds, install() does it, then open() shows it.
    const kbLauncherArt = {
      vault: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M20 33V21a16 16 0 1 1 32 0v12" fill="none" stroke="#35466d" stroke-width="8"/><rect x="8" y="25" width="56" height="42" rx="10" fill="#ff872e"/><path d="M8 49q34 4 56-17v25q0 10-10 10H18Q8 67 8 57Z" fill="#ed6112"/><circle cx="36" cy="43" r="7" fill="white"/><path d="M36 44v11" stroke="white" stroke-width="7" stroke-linecap="round"/></svg>',
      appointments: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="8" y="12" width="56" height="52" rx="10" fill="#0bc6ab"></rect><path d="M8 22q0-10 10-10h36q10 0 10 10v7H8Z" fill="#3869ef"></path><rect x="20" y="5" width="7" height="15" rx="3.5" fill="#263aa6"></rect><rect x="45" y="5" width="7" height="15" rx="3.5" fill="#263aa6"></rect><path d="M24 46l8 8 16-16" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      website: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><circle cx="36" cy="36" r="29" fill="#16bedc"></circle><path fill="#3869ef" d="M7 36a29 29 0 0 0 58 0Q52 12 36 36T7 36"></path><path fill="#0bc6ab" d="M7 36Q18 17 36 32T65 36A29 29 0 0 0 7 36"></path><path fill="#007f82" d="M15 28Q24 14 46 20Q27 20 15 28"></path></svg>',
      invoicing: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M14 5h30l16 16v46H14Z" fill="#0bc6ab"></path><path d="M44 5v16h16Z" fill="#007f82"></path><rect x="23" y="30" width="28" height="5" rx="2.5" fill="#ffffff"></rect><rect x="23" y="41" width="18" height="5" rx="2.5" fill="#ffffff"></rect><circle cx="51" cy="55" r="13" fill="#ffb132"></circle><path d="M45 55l4.500 4.500L57 51" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      expenses: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M12 6h40v58l-7-5-7 5-6-5-7 5-6-5-7 5Z" fill="#fff" stroke="#263aa6" stroke-width="4" stroke-linejoin="round"></path><rect x="20" y="17" width="24" height="5" rx="2.5" fill="#263aa6"></rect><rect x="20" y="28" width="15" height="5" rx="2.5" fill="#16bedc"></rect><circle cx="52" cy="47" r="16" fill="#ffb132"></circle><path d="M58 41a8 8 0 1 0 0 12M42 45h10M42 50h9" fill="none" stroke="#263aa6" stroke-width="3.500" stroke-linecap="round"></path></svg>',
      bank: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M36 6L66 24v6H6v-6Z" fill="#3869ef"></path><path d="M36 6L66 24v6H36Z" fill="#263aa6"></path><path d="M13 34h8v20h-8ZM32 34h8v20h-8ZM51 34h8v20h-8Z" fill="#16bedc"></path><rect x="6" y="57" width="60" height="9" rx="3" fill="#263aa6"></rect></svg>',
      books: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="6" width="46" height="60" rx="8" fill="#9042ab"></rect><path d="M10 14q0-8 8-8h4v60h-4q-8 0-8-8Z" fill="#6741a5"></path><circle cx="33" cy="25" r="5.500" fill="#ffffff"></circle><circle cx="46" cy="43" r="5.500" fill="#ffffff"></circle><path d="M48 21L31 47" stroke="#ffffff" stroke-width="4.500" stroke-linecap="round"></path><path d="M56 16h6v12h-6ZM56 32h6v12h-6Z" fill="#ffb132"></path></svg>',
      shop: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M23 27V20a13 13 0 0 1 26 0v7" fill="none" stroke="#9042ab" stroke-width="6"></path><path fill="#fc6180" d="M11 23h50l4 34q0 7-7 7H14q-7 0-7-7z"></path><path fill="#9042ab" d="M11 23H44Q42 55 7 57Z"></path><path fill="#b52472" d="M7 57Q42 55 44 23L31 64H14Q7 64 7 57"></path></svg>',
      projects: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M9 35l26-14 28 14v14L36 64 9 49" fill="#2643b6"></path><path d="M9 34l27-14 27 14-27 15" fill="#438fff"></path><path d="M9 19L36 5l27 14v10L36 44 9 29" fill="#2860df"></path><path d="M9 19L36 5l27 14-27 15" fill="#48c9ff"></path><path d="M26 19l7 4 13-7" fill="none" stroke="white" stroke-width="4" stroke-linecap="round"></path></svg>',
      time: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="29" y="4" width="14" height="10" rx="3" fill="#007f82"></rect><circle cx="36" cy="39" r="27" fill="#0bc6ab"></circle><path fill="#007f82" d="M36 12a27 27 0 0 1 0 54Q50 40 36 12"></path><circle cx="36" cy="39" r="18" fill="#fff"></circle><path d="M36 28v12l8 6" fill="none" stroke="#263aa6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      leave: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><circle cx="50" cy="20" r="14" fill="#ffb132"></circle><path fill="#0bc6ab" d="M6 34Q8 14 30 12q18 2 24 22Q42 28 30 34 18 28 6 34"></path><path fill="#007f82" d="M30 12q18 2 24 22-12-6-24 0Q36 22 30 12"></path><path d="M30 14l4 44" stroke="#9042ab" stroke-width="5" stroke-linecap="round"></path><path fill="#16bedc" d="M4 58q8-8 16 0t16 0 16 0 16 0v8H4Z"></path></svg>',
      payroll: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="8" y="6" width="42" height="58" rx="7" fill="#3869ef"></rect><rect x="16" y="16" width="26" height="5" rx="2.5" fill="#fff"></rect><rect x="16" y="27" width="17" height="5" rx="2.5" fill="#fff"></rect><rect x="16" y="38" width="12" height="5" rx="2.5" fill="#fff"></rect><circle cx="49" cy="49" r="17" fill="#ffb132"></circle><path fill="#9a5b00" d="M49 32a17 17 0 0 1 0 34Q58 49 49 32"></path><path d="M55 42q-3-3-7-2-5 2-5 9t5 9q4 1 7-2M39 47h11M39 52h10" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round"></path></svg>',
      contracts: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="5" width="44" height="60" rx="7" fill="#9042ab"></rect><rect x="18" y="16" width="28" height="5" rx="2.5" fill="#fff"></rect><rect x="18" y="27" width="20" height="5" rx="2.5" fill="#fff"></rect><path d="M22 54q6-12 10-3t9-4l19-22 7 6-20 22q-8 7-14 3t-11-2Z" fill="#fc6180"></path></svg>',
      recruiting: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="5" y="12" width="62" height="42" rx="10" fill="#263aa6"></rect><rect x="12" y="19" width="48" height="28" rx="6" fill="#16bedc"></rect><circle cx="29" cy="31" r="4" fill="#fff"></circle><circle cx="43" cy="31" r="4" fill="#fff"></circle><path d="M28 39q8 6 16 0" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round"></path><path d="M24 62h24" stroke="#ffb132" stroke-width="7" stroke-linecap="round"></path></svg>',
      fleet: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M6 20a5 5 0 0 1 5-5h29v36H6Z" fill="#fc6180"></path><path d="M40 25h13a6 6 0 0 1 5 3l7 11a6 6 0 0 1 1 3v9H40Z" fill="#ffb132"></path><path d="M47 31h6l6 10H47Z" fill="#fff"></path><rect x="14" y="24" width="17" height="5" rx="2.5" fill="#fff"></rect><circle cx="20" cy="52" r="8.500" fill="#3b2d4c"></circle><circle cx="20" cy="52" r="3.500" fill="#fff"></circle><circle cx="53" cy="52" r="8.500" fill="#3b2d4c"></circle><circle cx="53" cy="52" r="3.500" fill="#fff"></circle></svg>',
      resources: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="16" y="16" width="40" height="40" rx="9" fill="#263aa6"></rect><rect x="26" y="26" width="20" height="20" rx="5" fill="#16bedc"></rect><path d="M26 6v10M36 6v10M46 6v10M26 56v10M36 56v10M46 56v10M6 26h10M6 36h10M6 46h10M56 26h10M56 36h10M56 46h10" stroke="#ffb132" stroke-width="5" stroke-linecap="round"></path><circle cx="36" cy="36" r="4.500" fill="#fff"></circle></svg>',
      events: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M7 22a6 6 0 0 1 6-6h46a6 6 0 0 1 6 6v8a6 6 0 0 0 0 12v8a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6v-8a6 6 0 0 0 0-12Z" fill="#9042ab"></path><path d="M44 22v5M44 33v6M44 45v5" stroke="#fff" stroke-width="3.500" stroke-linecap="round"></path><path d="m27 25 3.400 7.200 7.800 1-5.700 5.400 1.500 7.800-7-3.800-7 3.800 1.500-7.800-5.700-5.400 7.800-1Z" fill="#ffb132"></path><rect x="50" y="31" width="8" height="10" rx="3" fill="#fc6180"></rect></svg>',
      courses: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M36 18Q24 9 7 12v42q17-3 29 6Z" fill="#1aa87c"></path><path d="M36 18Q48 9 65 12v42q-17-3-29 6Z" fill="#0f7f5c"></path><path d="M14 23q8 0 15 4M14 33q8 0 15 4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"></path><circle cx="51" cy="34" r="12" fill="#ffb132"></circle><path d="m45 34 4.500 4.500L57 30" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      discussions: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M6 16q0-9 9-9h30q9 0 9 9v16q0 9-9 9H27L14 52V41q-8 0-8-9Z" fill="#9042ab"></path><path d="M26 35q0-8 8-8h24q8 0 8 8v14q0 8-8 8v10L46 57H34q-8 0-8-8Z" fill="#ffb132"></path><circle cx="38" cy="42" r="3.200" fill="#fff"></circle><circle cx="46" cy="42" r="3.200" fill="#fff"></circle><circle cx="54" cy="42" r="3.200" fill="#fff"></circle></svg>',
      calls: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="5" y="15" width="44" height="42" rx="9" fill="#5b45c9"></rect><path d="m49 31 14-8a3 3 0 0 1 4 3v20a3 3 0 0 1-4 3l-14-8Z" fill="#fc6180"></path><path d="M18 27q3-3 6 1l2 3q1 2-1 4 2 5 7 7 2-2 4-1l3 2q4 3 1 6-3 3-8 1Q20 45 16 33q-1-4 2-6Z" fill="#fff"></path></svg>',
      forms: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="4" width="52" height="64" rx="9" fill="#0bc6ab"></rect><rect x="19" y="14" width="34" height="7" rx="3.5" fill="#fff"></rect><circle cx="24" cy="35" r="5.500" fill="#fff"></circle><circle cx="24" cy="35" r="2.800" fill="#263aa6"></circle><rect x="34" y="32" width="19" height="6" rx="3" fill="#fff"></rect><circle cx="24" cy="52" r="5.500" fill="#fff"></circle><rect x="34" y="49" width="19" height="6" rx="3" fill="#fff"></rect></svg>',
      blog: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="11" y="7" width="43" height="57" rx="7" fill="#3869ef"></rect><rect x="19" y="18" width="26" height="5" rx="2" fill="#ffffff"></rect><rect x="19" y="29" width="16" height="5" rx="2" fill="#ffffff"></rect><path fill="#ffb132" d="M29 52L57 24l9 9-28 28-13 4z"></path><path fill="#ff772a" d="M29 52l9 9-13 4z"></path></svg>',
      people: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><circle cx="17" cy="45" r="10" fill="#0bc6ab"></circle><rect x="3" y="56" width="28" height="10" rx="5" fill="#0bc6ab"></rect><circle cx="55" cy="45" r="10" fill="#3869ef"></circle><rect x="41" y="56" width="28" height="10" rx="5" fill="#3869ef"></rect><circle cx="36" cy="19" r="10" fill="#9042ab"></circle><rect x="22" y="30" width="28" height="10" rx="5" fill="#9042ab"></rect><path fill="#ffb132" d="M56 3l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"></path></svg>',
      helpdesk: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M10 14q0-7 7-7h38q7 0 7 7v26H10Z" fill="#ffb132"></path><rect x="18" y="16" width="30" height="5" rx="2.5" fill="#fff"></rect><rect x="18" y="26" width="20" height="5" rx="2.5" fill="#fff"></rect><path d="M6 36h17q3 11 13 11t13-11h17v22q0 8-8 8H14q-8 0-8-8Z" fill="#ff7641"></path></svg>',
      knowledge: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#0bc6ab" d="M5 11Q21 7 36 18V63Q20 53 5 56Z"></path><path fill="#3869ef" d="M67 11Q51 7 36 18V63Q52 53 67 56Z"></path><path fill="#263aa6" d="M36 18L45 14V58L36 63Z"></path><path fill="#ffb132" d="M48 13l10-2v25l-5-4-5 5z"></path></svg>',
      notes: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="8" y="8" width="48" height="56" rx="8" fill="#ffb132"></rect><path fill="#ff861a" d="M8 16q0-8 8-8h4v56h-4q-8 0-8-8Z"></path><path d="M30 24h18M30 36h10" stroke="#fff" stroke-width="5" stroke-linecap="round"></path><path d="M42 50L58 34M42 50L62 60" stroke="#263aa6" stroke-width="4" stroke-linecap="round"></path><circle cx="42" cy="50" r="7" fill="#3869ef"></circle><circle cx="59" cy="33" r="6" fill="#fc6180"></circle><circle cx="62" cy="60" r="6" fill="#0bc6ab"></circle></svg>',
      access: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#3869ef" d="M36 5l27 9v20q0 23-27 33Q9 57 9 34V14Z"></path><path fill="#263aa6" d="M36 5l27 9v20q0 23-27 33Z"></path><circle cx="36" cy="28" r="9" fill="#ffb132"></circle><path fill="#fff" d="M20 50q2-11 16-11t16 11q-6 7-16 11-10-4-16-11Z"></path></svg>',
      properties: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M36 6L5 32h9v32h44V32h9Z" fill="#fc6180"></path><path d="M36 6v58h22V32h9Z" fill="#9042ab"></path><rect x="29" y="42" width="14" height="22" rx="2" fill="#ffb132"></rect><rect x="20" y="33" width="10" height="9" rx="2" fill="#fff"></rect><rect x="42" y="33" width="10" height="9" rx="2" fill="#fff"></rect></svg>',
      issues: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M10 24l13 8M8 43h15M12 62l13-10M62 24l-13 8M64 43H49M60 62L47 52" stroke="#263aa6" stroke-width="6" stroke-linecap="round" fill="none"></path><path fill="#fc6180" d="M20 36q0-12 16-12t16 12v12q0 17-16 17T20 48Z"></path><path fill="#dc317d" d="M36 24q16 0 16 12v12q0 17-16 17Z"></path><path fill="#ffb132" d="M23 23q0-15 13-15t13 15q-5 5-13 5t-13-5"></path></svg>',
      sales: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M4 12h8l9 34h32l8-25H17" stroke="#3869ef" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"></path><path fill="#0bc6ab" d="M17 21h46l-8 24H23Z"></path><path fill="#079788" d="M42 21h21l-8 24H42Z"></path><circle cx="27" cy="59" r="6" fill="#ffb132"></circle><circle cx="50" cy="59" r="6" fill="#ffb132"></circle></svg>',
      purchases: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path d="M4 18h40v32H4Z" fill="#0bc6ab"></path><path d="M44 28h13l11 12v10H44Z" fill="#007f82"></path><circle cx="18" cy="53" r="9" fill="#263aa6"></circle><circle cx="54" cy="53" r="9" fill="#263aa6"></circle><circle cx="18" cy="53" r="3.5" fill="#fff"></circle><circle cx="54" cy="53" r="3.5" fill="#fff"></circle></svg>',
      manufacturing: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#263aa6" d="M8 64V30l18 12V30l18 12V8h14v56Z"></path><path fill="#3869ef" d="M8 64V30l18 12V30l18 12v22Z"></path><rect x="16" y="49" width="9" height="15" rx="2" fill="#ffcb52"></rect><rect x="31" y="49" width="9" height="8" rx="2" fill="#ffb132"></rect><rect x="42" y="6" width="18" height="9" rx="3" fill="#ff861a"></rect></svg>',
      quality: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#0bc6ab" d="M36 5l26 9v20q0 22-26 33Q10 56 10 34V14Z"></path><path fill="#007f82" d="M36 5l26 9v20q0 22-26 33Z"></path><path d="M24 36l9 9 16-18" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      maintenance: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#ff861a" d="M12 52l22-22 9 9-22 22q-5 4-9 0t0-9Z"></path><path fill="#ffb132" d="M30 24q-2-14 13-18l5 1-9 9 2 10 10 2 9-9 1 5q-3 15-18 13Z"></path><circle cx="17" cy="56" r="3.5" fill="#fff"></circle></svg>',
      pos: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="10" y="27" width="52" height="36" rx="5" fill="#9042ab"></rect><rect x="19" y="42" width="15" height="21" rx="2" fill="#ffffff"></rect><rect x="40" y="42" width="14" height="12" rx="2" fill="#ffb132"></rect><path fill="#ffb132" d="M14 10h11L21 30a7.5 7.5 0 0 1-15 0Z"></path><path fill="#fc6180" d="M25 10h11L36 30a7.5 7.5 0 0 1-15 0Z"></path><path fill="#ffb132" d="M36 10h11L51 30a7.5 7.5 0 0 1-15 0Z"></path><path fill="#fc6180" d="M47 10h11L66 30a7.5 7.5 0 0 1-15 0Z"></path></svg>',
      inventory: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#263aa6" d="M36 5L5 21v45h62V21Z"></path><path fill="#3869ef" d="M36 5L5 21v45h31Z"></path><path fill="#fff" d="M14 31h44v35H14Z"></path><rect x="18" y="49" width="17" height="17" rx="2" fill="#ffb132"></rect><rect x="37" y="49" width="17" height="17" rx="2" fill="#ff861a"></rect><rect x="27" y="34" width="17" height="15" rx="2" fill="#ffcb52"></rect></svg>',
      products: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#ffb132" d="M6 24h60v34q0 7-7 7H13q-7 0-7-7Z"></path><path fill="#ff861a" d="M36 24h30v34q0 7-7 7H36Z"></path><path fill="#ffcb52" d="M15 8h42l9 16H6Z"></path><path fill="#3869ef" d="M29 8h14l3 16v15l-10-6-10 6V24Z"></path><rect x="14" y="50" width="16" height="6" rx="3" fill="#fff"></rect></svg>',
      memory: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><path fill="#9042ab" d="M36 10q-6-6-14-3-8 3-8 11-9 4-8 14 1 5 4 7-4 7 1 14 5 6 12 5 4 7 13 4Z"></path><path fill="#fc6180" d="M36 10q6-6 14-3 8 3 8 11 9 4 8 14-1 5-4 7 4 7-1 14-5 6-12 5-4 7-13 4Z"></path><circle cx="36" cy="36" r="11" fill="#ffb132"></circle><path d="M31 36l4 4 7-8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      skills: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="17" y="6" width="46" height="50" rx="8" fill="#9042ab"></rect><rect x="9" y="14" width="46" height="52" rx="8" fill="#fc6180"></rect><path fill="#ffb132" d="M32 22l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z"></path></svg>',
      journal: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="8" y="6" width="46" height="60" rx="8" fill="#0bc6ab"></rect><path fill="#007f82" d="M8 14q0-8 8-8h4v60h-4q-8 0-8-8Z"></path><rect x="27" y="17" width="20" height="5" rx="2" fill="#fff"></rect><rect x="27" y="28" width="13" height="5" rx="2" fill="#fff"></rect><circle cx="50" cy="49" r="17" fill="#3869ef"></circle><path d="M50 39v11l7 4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
      dashboards: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72"><rect x="6" y="9" width="60" height="54" rx="9" fill="#3869ef"></rect><path fill="#263aa6" d="M6 18q0-9 9-9h42q9 0 9 9v4H6Z"></path><rect x="15" y="42" width="8" height="13" rx="2" fill="#0bc6ab"></rect><rect x="26" y="34" width="8" height="21" rx="2" fill="#ffb132"></rect><rect x="37" y="29" width="8" height="26" rx="2" fill="#fc6180"></rect><circle cx="55" cy="35" r="6" fill="#fff"></circle><rect x="49" y="48" width="12" height="6" rx="3" fill="#fff"></rect></svg>',
    }
    const KB_TILE_MAX = 60
    /** The tile as the page keeps it, or `null` when the entry is not one. Never throws. */
    const kbTileOf = (e, taken) => {
      if (e === null || typeof e !== 'object' || typeof e.id !== 'string' || !/^[a-z][a-z0-9-]{1,23}$/.test(e.id) || taken.includes(e.id) || taken.length >= KB_TILE_MAX) return null
      const word = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 40
      if (e.label === null || typeof e.label !== 'object' || !word(e.label.en) || typeof e.open !== 'function') return null
      const over = Number.isInteger(e.over) ? e.over : null // the card of the page it opens from, once it has something to open
      if (over === null && !Object.hasOwn(kbLauncherArt, e.art)) return null
      return Object.freeze({
        id: e.id, label: Object.freeze({ en: e.label.en, fr: word(e.label.fr) ? e.label.fr : e.label.en }), art: e.art, open: e.open,
        group: [2, 3, 4, 5, 6].includes(e.group) ? e.group : 3, order: Number.isFinite(e.order) ? e.order : 100, ready: typeof e.ready === 'function' ? e.ready : null, over,
        plan: typeof e.plan === 'function' ? e.plan : null, install: typeof e.install === 'function' ? e.install : null,
      })
    }
    const kbLauncherTiles = (() => {
      let tiles = []
      const subs = new Set()
      const put = (next) => { tiles = next; subs.forEach((f) => { try { f() } catch (e) { /* a listener that is gone */ } }) }
      const api = {
        v: 1,
        /** Declares a tile; returns the function that takes it back, or `null` when the entry is refused. */
        register: (entry) => {
          const tile = kbTileOf(entry, tiles.map((t) => t.id))
          if (tile === null) { try { console.warn('[kybernos] application tile refused') } catch (e) { /* no console */ } return null }
          put(tiles.concat(tile).sort((a, b) => a.order - b.order))
          return () => { if (tiles.includes(tile)) put(tiles.filter((t) => t !== tile)) }
        },
        list: () => tiles,
        subscribe: (f) => { subs.add(f); return () => { subs.delete(f) } },
      }
      try { if (typeof window !== 'undefined') window.__KB_LAUNCHER__ = api } catch (e) { /* outside a browser */ }
      return api
    })()
    // </kb-launcher-tiles>
    /** What Kaby is asked when an app of this computer does not answer. */
    const kbLauncherRestart = (name, url) => kbe('Start the ' + name + ' app again: its server on this computer no longer answers at ' + url + '. Find its folder and start it' + (name === 'Growth Marketing' ? ' in simulation mode' : '') + '. Send or publish nothing.', 'Redémarre l’application ' + name + ' : son serveur, sur cet ordinateur, ne répond plus à ' + url + '. Trouve son dossier et démarre-la' + (name === 'Growth Marketing' ? ' en mode simulation' : '') + '. N’envoie et ne publie rien.')
    const kbLauncherPin = (a) => ['CRM', 'Growth Marketing'].includes(a.title) && !!kbPinnedSafeUrl(a.url)
    const kbLauncherCss = `
.khla{height:100%;width:100%;min-height:0;overflow:auto;container-type:inline-size;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit}
.khla main{box-sizing:border-box;min-height:100%;padding:24px 4%;display:flex;flex-direction:column;align-items:center;gap:32px;background:radial-gradient(ellipse at top right,color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent),transparent 70%)}
.khla-top{align-self:stretch;display:flex;align-items:center;gap:14px}
.khla h2{margin:0;font:inherit;font-weight:650;font-size:1.15em}
.khla button{border:0;background:none;color:inherit;cursor:pointer;padding:0;font:inherit}
.khla button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.khla-grid{display:grid;width:100%;max-width:1078px;grid-template-columns:repeat(7,minmax(0,1fr));row-gap:32px;margin:12px auto auto}
.khla-apart{width:100%;max-width:1078px;border-top:1px solid var(--dsw-alias-border-l2);padding-top:22px}.khla-apart p{margin:6px 0 0;color:var(--dsw-alias-label-secondary)}
.khla-tile{position:relative;text-align:center;min-width:0}
.khla .khla-open{display:flex;align-items:center;flex-direction:column;width:100%;gap:9px;font-weight:600;line-height:1.25;font-size:14px;overflow-wrap:anywhere}
.khla-pic{display:grid;place-items:center;box-sizing:border-box;width:82px;height:82px;background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-base));border:1px solid var(--dsw-alias-border-l2);border-radius:17px;box-shadow:0 3px 8px color-mix(in srgb,currentColor 6%,transparent)}
.khla-open:hover .khla-pic{border-color:currentColor;transform:translateY(-2px)}
.khla-pic img{width:74%;height:74%;filter:saturate(.58) contrast(.94);opacity:.9;transition:filter .16s,opacity .16s}.khla-open:hover .khla-pic img,.khla-open:focus-visible .khla-pic img{filter:saturate(.86) contrast(1);opacity:1}.khla-off img{filter:grayscale(.85);opacity:.69}
.khla small{font-size:12px;color:var(--dsw-alias-label-secondary);font-weight:500;line-height:1.2}
.khla .khla-star{position:absolute;top:-9px;left:calc(50% + 24px);width:29px;height:29px;border-radius:50%;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);opacity:0;font-size:18px}
.khla-tile:hover .khla-star,.khla-star:focus-visible,.khla .khla-star[aria-pressed=true]{opacity:1}
.khla nav{display:flex;justify-content:center;flex-wrap:wrap;gap:8px}.khla nav button,.khla .khla-back{border-radius:24px;border:1px solid var(--dsw-alias-border-l2);padding:8px 14px;font-weight:550;font-size:14px}
.khla nav button:hover,.khla .khla-back:hover{border-color:currentColor}.khla nav [aria-pressed=true]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}
.khla section{width:min(100%,520px);margin:12vh auto auto;text-align:center}.khla section p{line-height:1.5;color:var(--dsw-alias-label-secondary)}.khla-acts{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:20px}.khla section input{width:100%;box-sizing:border-box;color:inherit;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:12px;margin:12px 0}
@media(pointer:coarse){.khla .khla-star{opacity:1}}
@container(max-width:1020px){.khla-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}
@container(max-width:730px){.khla-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
@container(max-width:560px){.khla-grid{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:22px}.khla .khla-open,.khla nav button{font-size:12px}.khla-pic{width:60px;height:60px;border-radius:13px}.khla .khla-star{left:calc(50% + 13px)}.khla nav button{padding:8px 10px}}
@container(max-width:370px){.khla-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.khla small.khla-go{color:var(--dsw-alias-brand-primary);font-weight:600}
.khh .khh-label.go{border-color:color-mix(in srgb,var(--accent) 55%,transparent);color:var(--accent);font-weight:600}
.kbmi-bg{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.45))}
.kbmi{box-sizing:border-box;width:100%;max-width:420px;padding:18px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);box-shadow:0 18px 48px rgba(0,0,0,.28)}
.kbmi-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.kbmi-head h3{margin:0;font-size:16px;font-weight:650;line-height:1.3}
.kbmi-x{border:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:15px;line-height:1;padding:3px 5px;border-radius:6px}
.kbmi-x:hover{color:var(--dsw-alias-label-primary)}
.kbmi p{margin:10px 0 0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbmi-list{margin:10px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
.kbmi-list li{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:550;line-height:1.35}
.kbmi-list li::before{content:'';flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary)}
.kbmi p.kbmi-err{color:var(--dsw-alias-state-error-primary,#c0392b)}
.kbmi-acts{display:flex;justify-content:flex-end;gap:8px;margin-top:16px;flex-wrap:wrap}
.kbmi-btn{font:inherit;font-size:13px;font-weight:550;padding:8px 14px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:inherit;cursor:pointer}
.kbmi-btn:hover:not(:disabled){border-color:currentColor}
.kbmi-btn.main{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-inverted,#fff)}
.kbmi-btn:disabled{opacity:.6;cursor:default}
@media(max-width:420px){.kbmi{padding:16px}.kbmi-btn{flex:1}}
`
    // The page arranged like a phone (launcher/, served by the host: client.js is at its 4 MB cap). While it loads: nothing; if it cannot load: the list below, as before.
    let kbHome = null
    const kbHomeLoad = () => (kbHome !== null ? Promise.resolve(kbHome) : Promise.all([import('/kybernos-technique/launcher/home.js'), import('/kybernos-technique/launcher/demos.js')]).then(([m, d]) => (kbHome = { Home: m.makeHome({ React, kbe }), search: m.searchView, Demo: d.makeDemo({ React, kbe, Kaby: KbKabyMode, tokens: kbPinTokens }), DEMOS: d.DEMOS, demoSrc: d.demoSrc })))
    const kbSvgSrc = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg)
    const KbLauncher = (runtime) => {
      const pins = useKbPinnedApps()
      const [home, setHome] = React.useState(kbHome === null ? 'loading' : 'ready')
      const [list, setList] = React.useState(false)
      const [query, setQuery] = React.useState('')
      React.useEffect(() => { let on = true; kbHomeLoad().then(() => { if (on) setHome('ready') }, () => { if (on) setHome('none') }); return () => { on = false } }, [])
      const [tag, filter] = React.useState(0)
      const [fav, star] = React.useState(() => {
        try { const ids = JSON.parse(localStorage.getItem('kb.launcher.stars') || '[]'); return Array.isArray(ids) ? ids : [] } catch (e) { return [] }
      })
      const [detail, show] = React.useState(null)
      const [demo, showDemo] = React.useState(null)
      // « Applications » in the menu, from inside a mock-up: back to the page
      React.useEffect(() => {
        if (demo === null) return undefined
        const back = (e) => { if (e.target instanceof Element && e.target.closest('[data-kb-row="applications"]') !== null) showDemo(null) }
        document.addEventListener('click', back, true)
        return () => document.removeEventListener('click', back, true)
      }, [demo])
      const [down, offline] = React.useState(false)
      const [tiles, setTiles] = React.useState(kbLauncherTiles.list)
      const [empty, setEmpty] = React.useState({}) // a plugin's tile that has nothing to open: false (to create), 'archived' or 'install' (a shipped module one click puts in)
      const [offer, setOffer] = React.useState(null) // the shipped module being installed: { tile, name, adds, busy, error }; `adds` is null while its plan is read
      React.useEffect(() => { setTiles(kbLauncherTiles.list()); return kbLauncherTiles.subscribe(() => setTiles(kbLauncherTiles.list())) }, [])
      React.useEffect(() => {
        let on = true
        void Promise.all(tiles.map(async (t) => { try { return t.ready === null ? null : await t.ready() } catch (e) { return null } })).then((all) => { if (on) setEmpty(Object.fromEntries(tiles.map((t, i) => [t.id, all[i]]).filter((x) => x[1] === false || x[1] === 'archived' || x[1] === 'install'))) })
        return () => { on = false }
      }, [tiles])
      const tags = [kbe('All','Tout'), kbe('Favorites','Favoris'), 'Web & commerce', kbe('Sales','Ventes'), kbe('Creation','Création'), kbe('AI','IA'), kbe('Customization','Personnalisation')]
      const routes = {17:'kaby-docs',9:'studio',18:'artifacts',12:'gallery',13:'tasks',14:'skills',15:'connectors',19:'gallery',20:'ai-models'}
      const pin = name => pins.find(a => kbLauncherPin(a) && a.title === name)
      const studio = kbe('Help me create an app, change an existing app or create a view. Ask which one, then show a preview before any change.', 'Kaby, aide-moi à créer une app, modifier une app ou créer une vue. Demande-moi laquelle, puis utilise le constructeur de mes Tables ou, pour une app web indépendante, la compétence webapp-brief. Propose un aperçu avant toute modification.')
      const restart = kbLauncherRestart('Growth Marketing', 'http://127.0.0.1:4321')
      const stopped = (name) => (name === 'Growth Marketing'
        ? kbe('This app runs on its own server, on this computer, and that server is stopped. Start it, then retry.','Cette application a son propre serveur, sur cet ordinateur, et il est arrêté. Démarre-le, puis réessaie.')
        : kbe('This app is not in your menu yet. Add its address with “Add app”, under the title ' + name + '.','Cette application n’est pas encore dans ton menu. Ajoute son adresse avec « Ajouter une app », sous le titre ' + name + '.'))
      const status = (i,name) => {
        if (typeof i === 'string') return empty[i] === 'archived' ? kbe('Archived', 'Rangé') : empty[i] === 'install' ? kbe('Install', 'Installer') : empty[i] === false ? kbe('To create','À créer') : ''
        if (i === 7 && !pin(name)) return kbe('To connect','À brancher')
        if (i === 4 || i === 7) return !pin(name) || (i === 7 && down) ? kbe('Unavailable','Indisponible') : ''
        return ''
      }
      // A shipped module that is not in the base yet: read what installing it adds, ask the person to confirm, then install it and open it.
      const askInstall = async (tile, name) => {
        setOffer({ tile, name, adds: null, busy: true, error: null })
        try {
          const p = await tile.plan()
          setOffer((o) => (o !== null && o.tile === tile ? (p !== null && typeof p === 'object' && p.ok === true && Array.isArray(p.adds) ? { ...o, adds: p.adds, busy: false, error: null } : { ...o, busy: false, error: (p !== null && typeof p === 'object' && typeof p.message === 'string' && p.message !== '') ? p.message : kbe('The list of what will be added could not be read. Try again in a moment.', 'La liste de ce qui sera ajouté n’a pas pu être lue. Réessaie dans un instant.') }) : o))
        } catch (e) {
          setOffer((o) => (o !== null && o.tile === tile ? { ...o, busy: false, error: kbe('The list of what will be added could not be read. Try again in a moment.', 'La liste de ce qui sera ajouté n’a pas pu être lue. Réessaie dans un instant.') } : o))
        }
      }
      const runInstall = async () => {
        if (offer === null || offer.adds === null) return
        const tile = offer.tile
        setOffer((o) => (o !== null && o.tile === tile ? { ...o, busy: true, error: null } : o))
        try {
          const r = await tile.install()
          if (r === null || typeof r !== 'object' || r.ok !== true) {
            setOffer((o) => (o !== null && o.tile === tile ? { ...o, busy: false, error: (r !== null && typeof r === 'object' && typeof r.message === 'string' && r.message !== '') ? r.message : kbe('The installation did not go through. Try again in a moment.', 'L’installation n’a pas abouti. Réessaie dans un instant.') } : o))
            return
          }
          setOffer(null)
          setEmpty((prev) => { const next = { ...prev }; delete next[tile.id]; return next })
          try { await tile.open() } catch (e) { /* the page of the module says it */ }
        } catch (e) {
          setOffer((o) => (o !== null && o.tile === tile ? { ...o, busy: false, error: kbe('The installation did not go through. Try again in a moment.', 'L’installation n’a pas abouti. Réessaie dans un instant.') } : o))
        }
      }
      const open = async ([i,name]) => {
        const tile = tiles.find((t) => t.id === i)
        if (tile) {
          let state = empty[i]
          if (state === undefined && typeof tile.ready === 'function') { try { state = await tile.ready() } catch (e) { /* the tile cannot say */ } }
          if (state === 'install' && typeof tile.plan === 'function' && typeof tile.install === 'function') { await askInstall(tile, name); return }
          try { await tile.open() } catch (e) { /* the page of the tile says it */ }
          return
        }
        const over = tiles.find((t) => t.over === i)
        if (over) { try { if (over.ready !== null && await over.ready() === true) { await over.open(); return } } catch (e) { /* the card opens what it always did */ } }
        if (i === 20) { if (kbOpenModels('page|home') !== true) kbOpenSettingsPage(['kybernos-models', 'models']); return }
        if (routes[i]) { set(i === 12 || i === 19 ? kbAgentsAt(i === 12 ? 'teams' : 'agents') : {view:routes[i]}); return }
        if (i === 16 && window.__KB_OPEN__?.chat?.(studio)) return
        let app = pin(name)
        const growth = 'http://127.0.0.1:4321/'
        if (!app && i === 7) {
          // Not in the menu yet, but its server may be running on this computer: the click connects it (the same address « Add app » would be given).
          try { await fetch(growth,{mode:'no-cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(2500)}); app = (await kbPinnedAdd({ title: name, url: growth, source: 'external' }))?.app } catch (e) { /* stopped: the page says it */ }
        }
        if (app) {
          // Probe only the local dashboard explicitly opened by the person. No credentials. A no-cors request must follow redirects: the browser refuses it otherwise.
          if (i === 7 && /^http:\/\/127\.0\.0\.1:4321\/?$/.test(app.url)) {
            try { await fetch(app.url,{mode:'no-cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(2500)}) }
            catch (e) { offline(true); show(i); return }
          }
          if (state.view === 'applications') set({view:'pinned-app',pinnedAppId:app.id})
          return
        }
        show(i)
      }
      // The plugins' tiles come right after the CRM.
      const at = kbLauncherCards.findIndex(([i]) => i === 4) + 1
      const core = kbLauncherCards.map(([i, name, ...rest]) => [i, Array.isArray(name) ? kbe(name[0], name[1]) : name, ...rest])
      const all = core.slice(0, at).concat(tiles.filter((t) => t.over === null).map((t) => [t.id, kbe(t.label.en, t.label.fr), t.group, kbLauncherArt[t.art]]), core.slice(at))
      const cards = all.filter(([i,,group]) => tag === 0 || (tag === 1 ? fav.includes(i) : group === tag))
      const item = core.find(([i]) => i === detail)
      const chat = typeof window.__KB_OPEN__?.chat === 'function' ? (text) => window.__KB_OPEN__.chat(text) : null
      // What installing a shipped module will add, shown before anything is written; an error stays in the window, with « Try again ».
      const installBox = offer === null ? null : kbPortalDe(h('div', { className: 'kbmi-bg', onClick: (e) => { if (e.target === e.currentTarget && offer.busy !== true) setOffer(null) } },
        h('div', { className: 'kbmi', role: 'dialog', 'aria-modal': 'true', 'aria-label': kbe('Install ', 'Installer ') + offer.name, 'data-kb': 'tile-install', onKeyDown: (e) => { if (e.key === 'Escape' && offer.busy !== true) setOffer(null) } },
          h('div', { className: 'kbmi-head' },
            h('h3', null, kbe('Install ', 'Installer ') + offer.name),
            h('button', { type: 'button', className: 'kbmi-x', 'aria-label': kbe('Close', 'Fermer'), disabled: offer.busy === true, onClick: () => setOffer(null) }, '✕')),
          offer.adds === null && offer.error === null
            ? h('p', null, kbe('Reading what will be added…', 'Lecture de ce qui sera ajouté…'))
            : offer.adds === null
              ? h(React.Fragment, null,
                h('p', { className: 'kbmi-err', role: 'alert' }, offer.error),
                h('div', { className: 'kbmi-acts' },
                  h('button', { type: 'button', className: 'kbmi-btn', disabled: offer.busy === true, onClick: () => setOffer(null) }, kbe('Close', 'Fermer')),
                  h('button', { type: 'button', className: 'kbmi-btn main', disabled: offer.busy === true, onClick: () => { void askInstall(offer.tile, offer.name) } }, kbe('Try again', 'Réessayer'))))
              : h(React.Fragment, null,
                h('p', null, offer.adds.length > 1 ? kbe('These modules will be added to your base:', 'Ces modules seront ajoutés à ta base :') : kbe('This module will be added to your base:', 'Ce module sera ajouté à ta base :')),
                h('ul', { className: 'kbmi-list', 'data-kb': 'tile-install-list' }, offer.adds.map((m) => h('li', { key: m.id }, m.name !== null && typeof m.name === 'object' ? kbe(String(m.name.en || m.id), String(m.name.fr || m.name.en || m.id)) : m.id))),
                h('p', null, kbe('A copy of the base is kept first. You can turn it off later: its tables are put away, nothing is deleted.', 'Une copie de la base est gardée d’abord. Tu pourras le désactiver plus tard : ses tables sont rangées, rien n’est supprimé.')),
                offer.error !== null ? h('p', { className: 'kbmi-err', role: 'alert' }, offer.error) : null,
                h('div', { className: 'kbmi-acts' },
                  h('button', { type: 'button', className: 'kbmi-btn', disabled: offer.busy === true, onClick: () => setOffer(null) }, kbe('Cancel', 'Annuler')),
                  h('button', { type: 'button', className: 'kbmi-btn main', 'data-kb': 'tile-install-go', disabled: offer.busy === true, onClick: () => { void runInstall() } }, offer.busy === true ? kbe('Installing…', 'Installation…') : offer.error !== null ? kbe('Try again', 'Réessayer') : kbe('Install', 'Installer')))))))
      // The modules that are not built yet: mock-ups to click through, apart from what works (launcher/demos.js).
      const demos = home === 'ready' ? kbHome.DEMOS.filter((d) => !tiles.some((t) => t.id === d.id)) : [] // a module that is there takes the place of its mock-up
      if (demo !== null && home === 'ready') return h('div',{className:'khh','data-kb-pw-full':''},h(kbHome.Demo,{ runtime, sessions: sessionsSvc, workspace: uiWorkspaceSvc, id: demo, open: showDemo, module: (to) => { if (tiles.some((t) => t.id === to)) { showDemo(null); void open([to]) } }, close: () => showDemo(null) }))
      const catalog = () => all.map((card) => {
        const label = status(card[0],card[1])
        const install = typeof card[0] === 'string' && empty[card[0]] === 'install'
        return { id: typeof card[0] === 'number' ? 'core:' + card[0] : 'tile:' + card[0], name: card[1], src: kbSvgSrc(card[3]), label, ...(install ? { install: true } : {}), off: label !== '' && !install, open: () => open(card) }
      }).concat(demos.map((d) => ({ id: 'demo:' + d.id, name: kbe(d.en, d.fr), src: kbHome.demoSrc(d), label: kbe('Mock-up','Maquette'), demo: true, open: () => showDemo(d.id) })), pins.filter((a) => !kbLauncherPin(a) && kbPinnedSafeUrl(a.url)).map((a) => ({ id: 'pin:' + a.id, name: a.title, icon: kbPinnedIconOf(a), tint: kbPinnedColorOf(a), extra: true, open: () => set({view:'pinned-app',pinnedAppId:a.id}) })))
      const placed = home === 'ready' ? catalog() : []
      const search = home === 'ready' ? kbHome.search({ React, kbe }, placed, query, setQuery) : {}
      if (!item && !list && home !== 'none') {
        return h(React.Fragment, null, h('style', null, kbLauncherCss), h('div',{'data-kb-pw-full':'',style:{boxSizing:'border-box',width:'100%',height:'100%',minHeight:0}},home === 'ready' ? h(kbHome.Home,{ apps: placed, showAll: () => { filter(0); setList(true) }, chat, search }) : null), installBox)
      }
      return h('div',{className:'khla'}, h('style',null,kbLauncherCss), h('main',null,
        h('div',{className:'khla-top'},h('h2',null,'Applications'),item || home === 'none' ? null : h('button',{className:'khla-back',onClick:()=>setList(false)},kbe('My page','Ma page')), item ? null : search.field),
        item ? h('section',null,h('h3',null,item[1]+' · '+status(detail,item[1])),
          h('p',null,detail === 16 ? studio : stopped(item[1])),
          h('div',{className:'khla-acts'},
            detail === 7 ? h('button',{className:'khla-back',onClick:()=>open(item)},kbe('Retry','Réessayer')) : null,
            detail === 7 ? h('button',{className:'khla-back',onClick:()=>{ window.__KB_OPEN__?.chat?.(restart) }},kbe('Ask Kaby to start it','Demander à Kaby de la démarrer')) : null,
            h('button',{className:'khla-back',onClick:()=>show(null)},kbe('Back to applications','Retour aux applications')))) :
        search.results || h('div',{className:'khla-grid'},cards.length === 0 ? h('p',{style:{gridColumn:'1/-1',textAlign:'center'}},kbe('Select a star to add a favorite.','Sélectionne une étoile pour ajouter un favori.')) : cards.map(card=>{
          const [i,name,,svg] = card
          const label = status(i,name), active = fav.includes(i)
          const install = typeof i === 'string' && empty[i] === 'install'
          return h('div',{key:i,className:'khla-tile'},h('button',{className:'khla-open','data-kh-app':i,onClick:()=>open(card)},
            h('span',{className:'khla-pic'+(label && !install ? ' khla-off' : '')},h('img',{src:kbSvgSrc(svg),alt:''})),name,label ? h('small', install ? { className: 'khla-go' } : null,label) : null),
            h('button',{className:'khla-star','aria-label':tags[1]+' · '+name,'aria-pressed':active,onClick:()=>{
              const next = active ? fav.filter(x=>x!==i) : fav.concat(i)
              star(next); try { localStorage.setItem('kb.launcher.stars',JSON.stringify(next)) } catch (e) { /* in-memory only */ }
            }},active ? '★' : '☆'))
        })),
        item || search.results || demos.length === 0 || tag !== 0 ? null : h('div',{className:'khla-apart'},h('h2',null,kbe('Mock-ups','Maquettes')),h('p',null,kbe('Not built yet. Click through them and say what you want changed.','Pas encore développées. Parcours-les et dis ce que tu veux changer.')),
          h('div',{className:'khla-grid'},demos.map((d) => h('div',{key:d.id,className:'khla-tile'},h('button',{className:'khla-open','data-kh-app':'demo:'+d.id,onClick:()=>showDemo(d.id)},h('span',{className:'khla-pic'},h('img',{src:kbHome.demoSrc(d),alt:''})),kbe(d.en,d.fr)))))),
        item || search.results ? null : h('nav',{'aria-label':kbe('Filters','Filtres')},tags.map((t,i)=>i > 1 && !all.some((c) => c[2] === i) ? null : h('button',{key:i,'aria-pressed':tag===i,onClick:()=>filter(i)},t)))), installBox )
    }
    const KbPinnedAppsBlock = (props) => {
      try {
        kbPinnedEnsureCss()
        const apps = useKbPinnedApps()
        const [modalOpen, setModalOpen] = React.useState(false)
        const [editing, setEditing] = React.useState(null)
        const [confirmUnpinId, setConfirmUnpinId] = React.useState(null)
        const extIcon = h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
          h('path', { d: 'M15 3h6v6' }), h('path', { d: 'M10 14 21 3' }), h('path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }))
        const addAppLabel = kbt('kbui.pinned.add')
        return h('div', { className: 'kb-pin-list', 'data-kb': 'pinned-apps' },
          apps.map((app) => {
            if (kbLauncherPin(app) && !(props.shown === 'pinned-app' && props.pinnedAppId === app.id)) return null
            const active = props.shown === 'pinned-app' && props.pinnedAppId === app.id
            const confirming = confirmUnpinId === app.id
            const safeUrl = kbPinnedSafeUrl(app.url)
            if (!safeUrl) return null
            return h('div', {
              key: app.id,
              className: 'kb-pin-row' + (active ? ' active' : '') + (confirming ? ' confirming' : ''),
              role: 'button',
              tabIndex: 0,
              'data-kb': 'pinned-app-row',
              title: app.title + ' — ' + safeUrl,
              onClick: () => { if (!confirming) props.openPage({ view: 'pinned-app', pinnedAppId: app.id }) },
              onKeyDown: (e) => { if (!confirming && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); props.openPage({ view: 'pinned-app', pinnedAppId: app.id }) } }
            },
            h('span', { 'aria-hidden': 'true', className: 'kb-pin-ico', style: kbPinnedColorOf(app) !== '' ? { color: kbPinnedColorOf(app) } : undefined }, kbPinnedIconOf(app)),
            h('span', { className: 'kb-pin-title' }, app.title),
            confirming
              ? h('span', { className: 'kb-pin-confirm', onClick: (e) => e.stopPropagation() },
                h('button', {
                  type: 'button', className: 'kb-pin-confirm-yes', 'data-kb': 'pinned-app-unpin-confirm',
                  title: kbt('kbui.pinned.unpin'), 'aria-label': kbt('kbui.pinned.unpin'),
                  onClick: (e) => { e.stopPropagation(); setConfirmUnpinId(null); void kbPinnedRemove(app.id) }
                }, kbt('kbui.pinned.unpin')),
                h('button', {
                  type: 'button', className: 'kb-pin-confirm-no',
                  title: kbt('kbui.cancel'), 'aria-label': kbt('kbui.cancel'),
                  onClick: (e) => { e.stopPropagation(); setConfirmUnpinId(null) }
                }, kbt('kbui.cancel')))
              : h('span', { className: 'kb-pin-acts' },
                h('button', {
                  type: 'button', className: 'kb-pin-act', title: kbt('kbui.pinned.edit'), 'aria-label': kbt('kbui.pinned.edit'), 'data-kb': 'pinned-app-edit',
                  onClick: (e) => { e.stopPropagation(); setEditing(app) }
                }, Icon('pencil', 13)),
                h('button', {
                  type: 'button', className: 'kb-pin-act', title: kbt('kbui.pinned.open'), 'aria-label': kbt('kbui.pinned.open'),
                  onClick: (e) => { e.stopPropagation(); try { window.open(safeUrl, '_blank', 'noopener,noreferrer') } catch (e2) { /* blocked */ } }
                }, extIcon),
                h('button', {
                  type: 'button', className: 'kb-pin-act danger', title: kbt('kbui.pinned.unpin'), 'aria-label': kbt('kbui.pinned.unpin'), 'data-kb': 'pinned-app-unpin',
                  onClick: (e) => { e.stopPropagation(); setConfirmUnpinId(app.id) }
                }, Icon('x', 13))))
          }),
          h('button', {
            type: 'button', className: 'kb-pin-add', 'data-kb': 'pinned-app-add',
            title: addAppLabel,
            onClick: () => setModalOpen(true)
          },
          h('span', { 'aria-hidden': 'true' }, Icon('plus', 14)),
          h('span', null, addAppLabel)),
          modalOpen === true
            ? h(KbPinAppModal, {
              artifacts: props.artifacts,
              onClose: () => setModalOpen(false),
              onPinned: (app) => { if (app && app.id) props.openPage({ view: 'pinned-app', pinnedAppId: app.id }) }
            })
            : null,
          editing !== null
            ? h(KbPinAppModal, { editApp: editing, artifacts: props.artifacts, onClose: () => setEditing(null) })
            : null)
      } catch (e) { return null }
    }
    const KB_PIN_TOKENS = { bg: '--dsw-alias-bg-base', surface: '--dsw-alias-bg-layer-1', 'surface-2': '--dsw-alias-bg-layer-2', 'surface-hover': '--dsw-alias-bg-layer-3', border: '--dsw-alias-border-l1', 'border-strong': '--dsw-alias-border-l2', ink: '--dsw-alias-label-primary', 'ink-2': '--dsw-alias-label-secondary', 'ink-3': '--dsw-alias-label-secondary', accent: '--dsw-alias-brand-primary', 'accent-ink': '--dsw-alias-label-primary-foreground' }
    /** The colours of the theme chosen in Settings, under the names our own pages in a frame use (the CRM, the mock-ups). */
    const kbPinTokens = () => {
      const css = getComputedStyle(document.body)
      const v = (n) => css.getPropertyValue(n).trim()
      const out = Object.fromEntries(Object.entries(KB_PIN_TOKENS).map(([k, n]) => [k, v(n)]))
      return v('--kybernos-accent') === '' ? out : { ...out, accent: v('--kybernos-accent'), 'accent-ink': v('--kybernos-on-accent') || out['accent-ink'] } // the accent every module wears
    }
    /** What the screens of kybernos-db read from the page around them (screens/comment.js: theme, applyDocPalette), told to the CRM: its frame has no origin of its own to read it with. */
    const kbPinLook = (frame) => {
      const css = getComputedStyle(document.body)
      const v = (n) => css.getPropertyValue(n).trim()
      let paint = ''
      for (let el = frame; el !== null; el = el.parentElement) {
        const c = getComputedStyle(el).backgroundColor
        if (!/^(transparent|rgba\(.*, 0\))$/.test(c)) { paint = c; break }
      }
      const share = (n, usual) => { const x = parseFloat(v(n)); return Number.isFinite(x) ? x / usual : 1 }
      return { paint, corners: share('--dsw-radius-md', 12), text: share('--dsh-content-font-size', 15), font: css.fontFamily, accent: v('--kybernos-accent') || v('--dsw-alias-brand-primary'), on: v('--kybernos-on-accent'), ink: v('--dsw-alias-label-primary'), 'ink-2': v('--dsw-alias-label-secondary'), 'ink-3': v('--dsw-alias-label-tertiary'), fields: document.documentElement.getAttribute('data-kbth-fields') || '' }
    }
    const KbPinnedAppView = () => {
      try {
        kbPinnedEnsureCss()
        const apps = useKbPinnedApps()
        const [reloadKey, setReloadKey] = React.useState(0)
        const [localHtml, setLocalHtml] = React.useState(null)
        // made once per page and language: a theme changed since is told by message, and a text that differs would reload the frame, back to its first page
        const lang = kbLocaleTag().slice(0, 2)
        const frameDoc = React.useMemo(() => (localHtml === null ? null : kbThemeDoc(localHtml)), [localHtml, lang])
        const [loadErr, setLoadErr] = React.useState('')
        const [more, setMore] = React.useState(false)
        React.useEffect(() => {
          if (!more) return undefined
          const out = (e) => { if (!(e.target instanceof Element) || e.target.closest('.kb-pin-more') === null) setMore(false) }
          document.addEventListener('pointerdown', out, true)
          window.addEventListener('blur', out) // a click in the app's own frame
          return () => { document.removeEventListener('pointerdown', out, true); window.removeEventListener('blur', out) }
        }, [more])
        const frameRef = React.useRef(null)
        const crmFrameRef = React.useRef(false)
        const [dashSlot, setDashSlot] = React.useState(null) // a dashboard the CRM's Dashboard page shows over its own slot (dash:show)
        const app = apps.find((a) => a.id === state.pinnedAppId) || null
        const safeUrl = app ? kbPinnedSafeUrl(app.url) : ''
        const isLocalRaw = safeUrl.indexOf('/kybernos/art-raw?') === 0 || safeUrl.indexOf('/kybernos/apps/') === 0
        React.useEffect(() => {
          const frame = frameRef.current
          if (!frame || !app) return
          const send = () => {
            const css = getComputedStyle(document.body)
            const color = css.getPropertyValue('--kb8-acc').trim()
            frame.contentWindow?.postMessage({ type:'kb-theme', theme:kbThemeNow(), accent:/^#[0-9a-f]{6}$/i.test(color) ? color : '' , review:true, tokens: isLocalRaw ? kbPinTokens() : undefined, look: safeUrl === '/kybernos/apps/crm' ? kbPinLook(frame) : undefined }, '*')
          }
          const observer = new MutationObserver(send)
          for (const root of [document.documentElement, document.body]) observer.observe(root, { attributes:true, attributeFilter:['class','style','data-ds-dark-theme','data-kb-theme','data-kbth-brand','data-kbth-fields'] })
          observer.observe(document.head, { childList:true }) // the style sheet of another theme
          frame.addEventListener('load',send); send()
          return () => { observer.disconnect(); frame.removeEventListener('load',send) }
        }, [app?.id, safeUrl, localHtml, reloadKey])
        crmFrameRef.current = safeUrl === '/kybernos/apps/crm'
        React.useEffect(() => { setDashSlot(null) }, [safeUrl, reloadKey, frameDoc])
        React.useEffect(() => {
          if (!isLocalRaw || !safeUrl) { setLocalHtml(null); setLoadErr(''); return }
          let alive = true
          setLocalHtml(null); setLoadErr('')
          // what lets « Comment » name the thing that was clicked travels in the page (comments.js, FRAME_AGENT); without it, the place alone is given
          const agent = kbCommentsLoad().then((m) => m.FRAME_AGENT, () => '')
          fetch(safeUrl, { credentials: 'same-origin' })
            .then((r) => { if (!r.ok) throw new Error('HTTP ' + String(r.status)); return r.text() })
            .then(async (txt) => { const own = await agent; if (alive) setLocalHtml(txt + own) })
            .catch((e) => { if (alive) setLoadErr(String(e && e.message ? e.message : 'Failed to load')) })
          return () => { alive = false }
        }, [isLocalRaw, safeUrl, reloadKey])
        React.useEffect(() => {
          const onMsg = (ev) => {
            try {
              const win = frameRef.current && frameRef.current.contentWindow
              if (!win || ev.source !== win) return
              const msg = ev.data
              if (!msg || typeof msg !== 'object' || msg.type !== 'kb-crm-req') return
              const reqId = msg.reqId
              const action = String(msg.action || '')
              const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {}
              const reply = (ok, data, error) => {
                try { win.postMessage({ type: 'kb-crm-res', reqId, ok, data, error }, '*') } catch (e2) { /* frame closed */ }
              }
              let url = ''
              let method = 'GET'
              let body = null
              // The business base (kybernos-db) seen from the built-in CRM only: the rows of one table, what links to a row, a picture of a row (as a data URL, the frame
              // has no origin of its own), a saved view written, a row opened in its module; any other pinned page is answered `unknown_action`.
              // A dashboard drawn by kybernos-dashboards over the rectangle the CRM keeps for it (`rect`, in the frame's own pixels): read-only, a dashboard never decides.
              if (action === 'dash:show' || action === 'dash:hide') {
                const View = window.__KB_DASHBOARDS__ && window.__KB_DASHBOARDS__.View
                const preset = String(payload.preset || '')
                const r = payload.rect && typeof payload.rect === 'object' ? payload.rect : {}
                const n = (v) => Math.max(0, Math.min(20000, Math.round(Number(v) || 0)))
                if (crmFrameRef.current !== true) { reply(false, null, 'unknown_action'); return }
                if (action === 'dash:hide') { setDashSlot(null); reply(true, {}, null); return }
                if (typeof View !== 'function' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(preset)) { setDashSlot(null); reply(false, null, 'unavailable'); return }
                setDashSlot({ View, preset, x: n(r.x), y: n(r.y), w: n(r.w), h: n(r.h) })
                reply(true, {}, null)
                return
              }
              // the rules of the CRM (kybernos-db/screens, `app=crm`), over the same rectangle; hidden by dash:hide
              if (action === 'rules:show') {
                const r = payload.rect && typeof payload.rect === 'object' ? payload.rect : {}
                const n = (v) => Math.max(0, Math.min(20000, Math.round(Number(v) || 0)))
                const db = String(payload.db || '')
                if (crmFrameRef.current !== true) { reply(false, null, 'unknown_action'); return }
                if (!/^[A-Za-z0-9_-]{8,40}$/.test(db) || !window.__KB_TABLES__) { setDashSlot(null); reply(false, null, 'unavailable'); return }
                window.__KB_CRM_OPEN__ = (on, id) => { try { win.postMessage({ type: 'kb-crm-open', on: String(on), id: String(id) }, '*') } catch (e2) { /* frame closed */ } }
                setDashSlot({ rules: '/kybernos-db/screens/?' + new URLSearchParams({ db, app: 'crm', lang: kbe('en', 'fr'), ...(/^[A-Za-z0-9_-]{8,40}$/.test(String(payload.rule || '')) ? { rule: String(payload.rule) } : {}) }).toString(), x: n(r.x), y: n(r.y), w: n(r.w), h: n(r.h) })
                reply(true, {}, null)
                return
              }
              if (action === 'crm:askKaby') {
                // a chat opens with the request in its message box: the person reads it and sends it
                const text = String(payload.text || '').slice(0, 2000)
                if (crmFrameRef.current !== true || text.trim() === '') { reply(false, null, 'unknown_action'); return }
                reply(kbStartChatText(text) !== false, {}, 'unavailable')
                return
              }
              if (action === 'crm:font') {
                // the letters of Kybernos, as bytes: a frame without an origin may not load them itself
                if (crmFrameRef.current !== true) { reply(false, null, 'unknown_action'); return }
                Promise.all(['latin', 'latin-ext'].map((x) => fetch('/kybernos-theme/vendor/figtree/figtree-' + x + '-wght-normal.woff2', { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error('http_' + String(r.status)); return r.arrayBuffer() })))
                  .then((files) => reply(true, { files }, null)).catch((err) => reply(false, null, String(err && err.message ? err.message : 'network_error')))
                return
              }
              if (action === 'crm:prefs') {
                // what each person arranged in the lists of the CRM (criteria pinned, total, summary): kept in this browser, the frame has no storage of its own
                if (crmFrameRef.current !== true) { reply(false, null, 'unknown_action'); return }
                const key = 'kb-crm-lists'
                try {
                  if (payload.save !== undefined) {
                    const text = JSON.stringify(payload.save)
                    if (typeof text !== 'string' || text.length > 20000) { reply(false, null, 'too_long'); return }
                    window.localStorage.setItem(key, text)
                  }
                  reply(true, { prefs: JSON.parse(window.localStorage.getItem(key) || 'null') }, null)
                } catch (e2) { reply(false, null, 'unavailable') }
                return
              }
              if (action.indexOf('db:') === 0) {
                if (crmFrameRef.current !== true) { reply(false, null, 'unknown_action'); return }
                const q = (o) => { const u = new URLSearchParams(); for (const k of Object.keys(o)) if (typeof o[k] === 'string' && o[k] !== '') u.set(k, o[k]); return u.toString() }
                if (action === 'db:business') url = '/kybernos-db/state?lang=' + kbe('en', 'fr')
                else if (action === 'db:links') url = '/kybernos-db/links?' + q({ db: payload.db, object: payload.object, id: payload.id, lang: kbe('en', 'fr') })
                else if (action === 'db:open') {
                  // a row of another table (an order of this contact) opens in the module that shows it
                  const seam = window.__KB_TABLES__
                  if (!seam || typeof seam.openRow !== 'function') { reply(false, null, 'unavailable'); return }
                  reply(true, {}, null)
                  seam.openRow({ db: String(payload.db || ''), object: String(payload.object || ''), id: String(payload.id || '') })
                  return
                }
                else if (action === 'db:view') {
                  // a saved view of the base changed from the CRM (its fields, filter, sort): the same views the Apps page shows
                  url = '/kybernos-db/view'; method = 'POST'
                  body = { db: String(payload.db || ''), object: String(payload.object || ''), op: 'save', view: payload.view && typeof payload.view === 'object' ? payload.view : {} }
                }
                else if (action === 'db:samples') {
                  // the made-up contacts of the CRM, put in or taken out (kybernos-db/modules/sample-data.mjs)
                  url = '/kybernos-db/module'; method = 'POST'
                  body = { op: payload.on === true ? 'sample' : 'unsample', db: String(payload.db || ''), id: 'crm' }
                }
                else if (action === 'db:records') url = '/kybernos-db/records?' + q({ db: payload.db, object: payload.object, limit: String(Math.min(Number(payload.limit) || 200, 500)), q: typeof payload.q === 'string' ? payload.q.slice(0, 200) : '', flt: typeof payload.flt === 'string' ? payload.flt.slice(0, 8000) : '', sorts: typeof payload.sorts === 'string' ? payload.sorts.slice(0, 1000) : '' })
                else if (action === 'db:maplib') {
                  // the map library the Apps page uses (served by kybernos-db), as text: the frame has no origin of its own to load it with
                  const v = '?v=' + String(payload.v || '').replace(/[^0-9.]/g, '').slice(0, 12)
                  Promise.all(['js', 'css'].map((x) => fetch('/kybernos-db/vendor/maplibre-gl.' + x + v, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error('http_' + String(r.status)); return r.text() })))
                    .then(([js, css]) => reply(true, { js, css }, null)).catch((err) => reply(false, null, String(err && err.message ? err.message : 'network_error')))
                  return
                }
                else if (action === 'db:file') {
                  fetch('/kybernos-db/file?' + q({ db: payload.db, object: payload.object, id: payload.id, field: payload.field, hash: payload.hash }), { credentials: 'same-origin' })
                    .then((r) => { if (!r.ok) throw new Error('http_' + String(r.status)); return r.blob() })
                    .then((b) => {
                      if (!/^image\//.test(b.type) || b.size > 8388608) { reply(false, null, 'not_image'); return }
                      const fr = new FileReader()
                      fr.onload = () => reply(true, { url: String(fr.result) }, null)
                      fr.onerror = () => reply(false, null, 'read_failed')
                      fr.readAsDataURL(b)
                    })
                    .catch((err) => reply(false, null, String(err && err.message ? err.message : 'network_error')))
                  return
                } else { reply(false, null, 'unknown_action'); return }
              } else if (action === 'crm:load') {
                url = '/kybernos/crm/data?sync=0'; method = 'GET' // the records kept here at once; the page asks for the calls and e-mails next (crm:syncAssets)
              } else if (action === 'crm:removeSamples') {
                url = '/kybernos/crm/samples'; method = 'DELETE'
              } else if (action === 'crm:restoreBase') {
                url = '/kybernos/crm/restore-base'; method = 'POST'; body = {}
              } else if (action === 'crm:saveDeal') {
                if (crmFrameRef.current !== true) { reply(false, null, 'unknown_action'); return }
                url = '/kybernos/crm/deals'; method = 'POST'; body = payload
              } else if (action === 'crm:saveContact') {
                if (payload.id && payload._isNew !== true) {
                  url = '/kybernos/crm/contacts/' + encodeURIComponent(String(payload.id)); method = 'PATCH'; body = payload
                } else {
                  url = '/kybernos/crm/contacts'; method = 'POST'; body = payload
                }
              } else if (action === 'crm:deleteContact') {
                url = '/kybernos/crm/contacts/' + encodeURIComponent(String(payload.id || '')); method = 'DELETE'
              } else if (action === 'crm:saveCompany') {
                if (payload.id && payload._isNew !== true) {
                  url = '/kybernos/crm/companies/' + encodeURIComponent(String(payload.id)); method = 'PATCH'; body = payload
                } else {
                  url = '/kybernos/crm/companies'; method = 'POST'; body = payload
                }
              } else if (action === 'crm:addActivity') {
                url = '/kybernos/crm/activities'; method = 'POST'; body = payload
              } else if (action === 'crm:markActivity') {
                url = '/kybernos/crm/activities/' + encodeURIComponent(String(payload.id || '')); method = 'PATCH'; body = payload
              } else if (action === 'crm:syncAssets') {
                url = '/kybernos/crm/sync-assets'; method = 'POST'; body = payload
              } else if (action === 'crm:journal') {
                const qs = new URLSearchParams()
                for (const k of ['limit', 'offset', 'kind', 'entityId', 'author']) {
                  if (typeof payload[k] === 'string' || typeof payload[k] === 'number') qs.set(k, String(payload[k]))
                }
                url = '/kybernos/crm/journal' + (qs.toString() ? '?' + qs.toString() : ''); method = 'GET'
              } else if (action === 'crm:undo') {
                url = '/kybernos/crm/journal/' + encodeURIComponent(String(payload.id || '')) + '/undo'; method = 'POST'; body = {}
              } else if (action === 'crm:getRecording') {
                url = '/kybernos/crm/recording/' + encodeURIComponent(String(payload.eventId || '')) + '?format=json'; method = 'GET'
              } else {
                reply(false, null, 'unknown_action')
                return
              }
              const init = { method, credentials: 'same-origin', headers: { accept: 'application/json' } }
              if (body !== null) {
                init.headers['content-type'] = 'application/json'
                init.body = JSON.stringify(body)
              }
              fetch(url, init)
                .then((r) => r.json().catch(() => ({ ok: false, error: 'bad_json' })).then((j) => ({ ok: r.ok && j && j.ok !== false, data: j, status: r.status })))
                .then((out) => reply(out.ok, out.data, out.ok ? null : (out.data && out.data.error) || ('http_' + String(out.status))))
                .catch((err) => reply(false, null, String(err && err.message ? err.message : 'network_error')))
            } catch (e) { /* never break host UI */ }
          }
          window.addEventListener('message', onMsg)
          return () => window.removeEventListener('message', onMsg)
        }, [])
        // An app of this computer that is stopped would show the browser's grey page: it is asked first, without credentials.
        const [silent, setSilent] = React.useState(false)
        React.useEffect(() => {
          setSilent(false)
          if (!app || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(String(safeUrl || ''))) return undefined
          let on = true
          fetch(safeUrl, { mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(4000) }).then(() => {}, () => { if (on) setSilent(true) })
          return () => { on = false }
        }, [safeUrl, reloadKey])
        if (!app || !safeUrl) {
          return h('div', { style: { padding: '32px', opacity: 0.75, fontSize: '14px' } }, kbe('Pinned app not found.', 'App épinglée introuvable.'))
        }
        const ours = kbLauncherPin(app) // a tile of the Applications page: its name says enough
        const domain = ours ? null : kbPinnedDomainOf(safeUrl)
        const openLocalInNewTab = () => {
          try {
            if (localHtml === null) return
            const blob = new Blob([localHtml], { type: 'text/html;charset=utf-8' })
            const blobUrl = URL.createObjectURL(blob)
            window.open(blobUrl, '_blank', 'noopener,noreferrer')
            setTimeout(() => { try { URL.revokeObjectURL(blobUrl) } catch (e2) { /* already revoked */ } }, 60000)
          } catch (e) { /* ignore popup errors */ }
        }
        const topIcon = (name) => h('span', { className: 'kb-pin-topico', 'aria-hidden': 'true' }, Icon(name, 16))
        return h('div', { className: 'kb-pin-canvas', 'data-kb-pw-full': '', 'data-kb': 'pinned-app-canvas' },
          h('div', { className: 'kb-pin-topbar' },
            h('div', { className: 'kb-pin-topbar-left' },
              h(KbHomeButton),
              ours ? null : h('span', { 'aria-hidden': 'true', style: { fontSize: '14px', flexShrink: 0, display: 'inline-flex', alignItems: 'center' } }, kbPinnedIconOf(app)),
              h('span', { className: 'kb-pin-topbar-title', title: app.title }, app.title),
              domain ? h('span', { className: 'kb-pin-pill', title: safeUrl }, domain) : null),
            h('div', { className: 'kb-pin-topbar-right' },
              localHtml === null && isLocalRaw ? null : h(KbKabyMode, { id: 'app:' + app.id, title: app.title, target: frameRef, version: reloadKey }),
              h('span', { className: 'kb-pin-more' },
                h('button', { type: 'button', className: 'kb-pin-topbtn', 'data-kb': 'pinned-app-more', 'aria-haspopup': 'menu', 'aria-expanded': more ? 'true' : 'false', title: kbe('More actions', 'Plus d’actions'), 'aria-label': kbe('More actions', 'Plus d’actions'), onClick: () => setMore(!more) }, topIcon('more')),
                more ? h('div', { className: 'kb-pin-menu', role: 'menu', onClick: () => setMore(false), onKeyDown: (e) => { if (e.key === 'Escape') setMore(false) } },
                  h('button', { type: 'button', role: 'menuitem', 'data-kb': 'pinned-app-reload', onClick: () => setReloadKey((k) => k + 1) }, topIcon('refresh'), kbe('Reload', 'Recharger')),
                  // the CRM lives through its frame: alone in a tab it has no records to show
                  safeUrl === '/kybernos/apps/crm' ? null : isLocalRaw
                    ? h('button', { type: 'button', role: 'menuitem', 'data-kb': 'pinned-app-open', disabled: localHtml === null, onClick: openLocalInNewTab }, topIcon('externalLink'), kbe('Open in new tab', 'Ouvrir dans un nouvel onglet'))
                    : h('a', { href: safeUrl, target: '_blank', rel: 'noopener noreferrer', role: 'menuitem', 'data-kb': 'pinned-app-open' }, topIcon('externalLink'), kbe('Open in new tab', 'Ouvrir dans un nouvel onglet')),
                  h('button', { type: 'button', role: 'menuitem', 'data-kb': 'pinned-app-unpin', onClick: () => { void kbPinnedRemove(app.id); set({ view: 'applications', pinnedAppId: null }) } }, topIcon('x'), kbe('Unpin', 'Désépingler'))) : null))),
          isLocalRaw
            ? (loadErr
              ? h('div', { style: { padding: '24px', opacity: 0.8, fontSize: '13.5px' } }, kbe('Could not load creation preview: ', 'Aperçu de la création impossible à charger : ') + loadErr)
              : localHtml === null
                ? h('div', { style: { padding: '24px', opacity: 0.65, fontSize: '13.5px' } }, kbe('Loading preview…', 'Chargement de l’aperçu…'))
                : h('div', { className: 'kb-pin-framewrap' + (safeUrl === '/kybernos/apps/crm' ? ' kb-pin-stand' : '') }, h('iframe', {
                  ref: frameRef,
                  key: app.id + ':' + String(reloadKey),
                  className: 'kb-pin-frame',
                  srcDoc: frameDoc,
                  title: app.title,
                  sandbox: 'allow-scripts allow-forms allow-popups'
                }), dashSlot !== null && dashSlot.w > 0 && dashSlot.h > 0
                  ? h('div', { className: 'kb-pin-dash', 'data-kb': 'pinned-app-dashboard', style: { left: dashSlot.x + 'px', top: dashSlot.y + 'px', width: dashSlot.w + 'px', height: dashSlot.h + 'px' } }, dashSlot.rules ? h('iframe', { key: dashSlot.rules, src: dashSlot.rules, title: kbe('Rules', 'Règles'), style: { width: '100%', height: '100%', border: 0, display: 'block' } }) : h(dashSlot.View, { preset: dashSlot.preset }))
                  : null))
            : silent ? h('div', { className: 'kb-pin-silent', role: 'status', 'data-kb': 'pinned-app-stopped' },
              h('b', null, app.title + kbe(' is not running', ' n’est pas démarré')),
              h('p', null, kbe('It runs on its own, on this computer, and nothing answers at its address.', 'Cette app tourne à part, sur cet ordinateur, et rien ne répond à son adresse.')),
              h('div', null,
                typeof window.__KB_OPEN__?.chat === 'function' ? h('button', { type: 'button', className: 'kb-pin-btn primary', onClick: () => window.__KB_OPEN__.chat(kbLauncherRestart(app.title, safeUrl)) }, kbe('Ask Kaby to start it', 'Demander à Kaby de le démarrer')) : null,
                h('button', { type: 'button', className: 'kb-pin-btn', onClick: () => setReloadKey((k) => k + 1) }, kbe('Try again', 'Réessayer'))))
            : h('iframe', {
              ref: frameRef,
              key: app.id + ':' + String(reloadKey),
              className: 'kb-pin-frame',
              src: safeUrl,
              title: app.title,
              sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups'
            }))
      } catch (e) { return null }
    }

    // Register the Vault tile after the launcher and pinned-app components are defined.
    const kbVaultScreens = () => typeof window[Symbol.for('kybernos.vaultScope')] === 'function' && typeof window.__KB_TABLES__?.Vault === 'function' ? window.__KB_TABLES__.Vault : null
    const kbOpenVault = () => {
      if (!kbVaultScreens()) return false
      if (document.querySelector('[role="dialog"]:has(> [class$="_navTitle"])')) kbCloseSettings()
      set({ view: 'vault' })
      return true
    }
    ctx.effect(() => {
      let remove, tries = 0
      const mount = () => {
        if (typeof window[Symbol.for('kybernos.vaultScope')] === 'function') {
          remove = kbLauncherTiles.register({ id: 'vault', label: { en: 'Vault', fr: 'Coffre' }, art: 'vault', group: 3, order: 43, open: () => kbOpenVault() || kbOpenSettingsPage(['kybernos-vault']) })
        } else if (++tries < 60) timer = setTimeout(mount, 150)
      }
      let timer
      mount()
      return () => { clearTimeout(timer); if (remove) remove() }
    }, 'kybernos: Vault in Applications')
    const KbVaultView = (props) => {
      const screen = kbVaultScreens()
      React.useEffect(() => {
        if (!screen) return
        const chat = (op, args) => {
          if (op !== 'chat' || !Array.isArray(args) || typeof args[0] !== 'string' || !args[0]) return false
          try { uiWorkspaceSvc.openSession(args[0]); set({}); return true } catch (e) { return false }
        }
        window.__KB_VAULT_PAGE__ = chat
        return () => { if (window.__KB_VAULT_PAGE__ === chat) delete window.__KB_VAULT_PAGE__ }
      }, [screen])
      return h('div', { className: 'kbg-root', 'data-kb-page': 'vault', style: screen ? { padding: 0 } : undefined }, screen ? h(screen, { chat: kbScreenChat(props) }) : h('button', { type: 'button', className: 'btn', onClick: () => kbOpenSettingsPage(['kybernos-vault']) }, kbe('Open in Settings', 'Ouvrir dans les Réglages')))
    }
