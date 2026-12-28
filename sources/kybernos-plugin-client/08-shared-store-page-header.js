    // ── store partagé ──
    const subs = new Set()
    let state = { loading: false, data: null, loadedSid: null, error: null, expanded: {}, query: '', issuesOnly: false, drawer: true, nav: 'kybers', kybernosMode: true, view: 'gallery', projectId: null, skillWiz: false, crewSid: null, crewKyberId: null, newChatOpen: false, newChatBusy: false, teamId: null, skillsSel: null, skillsErr: null, skillsBusy: false, connPick: null, connPickErr: null, connPickBusy: false, teamSkillsSel: null, teamSkillsErr: null, teamSkillsBusy: false }
    const set = (patch) => {
      state = Object.assign({}, state, patch)
      // Instantané des abonnés : un abonné peut se (ré)inscrire PENDANT la
      // notification — le harnais de tests re-rend et rejoue les effets en
      // synchrone dès qu'un poseur de state tourne — et il ne doit pas être
      // revisité par la même notification, sinon boucle infinie.
      const liste = Array.from(subs)
      for (const fn of liste) { try { fn() } catch (e) { console.error('[kybers] subscriber', e) } }
    }
    const useStore = () => {
      const pair = React.useState(0)
      const bump = pair[1]
      React.useEffect(() => {
        const fn = () => { bump((n) => n + 1) }
        subs.add(fn)
        return () => { subs.delete(fn) }
      }, [])
      return state
    }

    let inflight = null
    let inflightSid = null
    let activeSid = null
    // Session courante, selon la convention de DSH lui-même : la session retenue
    const kbCurrentSessionId = () => {
      // 1) La navigation est la source autoritaire dans cette version : le store des
      //    sessions n'a que {ids, byId, phase, ...} et PAS de champ `current`
      //    (constate dans la vraie GUI). `mainReference` porte la session ouverte,
      //    et `selection` est sa selection persistee (cle `dsh.sessions.current`).
      try {
        const svc = (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined) ? uiWorkspaceSvc : null
        if (svc !== null) {
          const ref = svc.mainReference
          if (ref !== null && ref !== undefined && typeof ref.sessionId === 'string' && ref.sessionId.length > 0) return ref.sessionId
          const sel = (svc.selection !== null && svc.selection !== undefined && typeof svc.selection.getSnapshot === 'function') ? svc.selection.getSnapshot() : svc.selection
          if (sel !== null && sel !== undefined && typeof sel.sessionId === 'string' && sel.sessionId.length > 0) return sel.sessionId
        }
      } catch (e) { /* service sans mainReference */ }
      // 2) La persistence de l'app, meme valeur que `selection`.
      try {
        const raw = window.localStorage.getItem('dsh.sessions.current')
        if (typeof raw === 'string' && raw.length > 0) {
          const parsed = JSON.parse(raw)
          if (parsed !== null && parsed !== undefined && typeof parsed.sessionId === 'string' && parsed.sessionId.length > 0) return parsed.sessionId
        }
      } catch (e2) { /* pas de persistance lisible */ }
      // 3) Repli sur le store des sessions (versions qui ont `current`, puis la
      //    session retenue par la vue principale, puis la plus recente connue).
      try {
        const snap = sessionsSvc.list.getSnapshot()
        if (snap === null || snap === undefined) return null
        if (typeof snap.current === 'string' && snap.current.length > 0) return snap.current
        const byId = snap.byId
        if (byId !== null && byId !== undefined && typeof byId === 'object') {
          const keys = Object.keys(byId)
          for (let i = 0; i < keys.length; i++) {
            const s = byId[keys[i]]
            if (s === null || s === undefined) continue
            const rb = s.retainedBy
            if (rb !== null && rb !== undefined && typeof rb === 'object' && (typeof rb.mainView === 'number' ? rb.mainView : 0) > 0) return keys[i]
          }
        }
        const ids = Array.isArray(snap.ids) ? snap.ids : []
        return (ids.length > 0 && typeof ids[0] === 'string') ? ids[0] : null
      } catch (e) { return null }
    }
    // Pluriel lisible : « 4 agents », « 1 agent », « 3 membres ». Le « (s) »
    // mecanique se lisait mal et DSH ecrit deja « 4 agents » cote natif.
    const kbPlural = (n, singular, plural) => {
      const num = (typeof n === 'number' && isFinite(n)) ? n : 0
      return String(num) + ' ' + (num === 1 ? singular : (plural !== undefined ? plural : singular + 's'))
    }
    // Description courte d'une carte : la premiere phrase de la mission, bornee.
    const kbMoney = (n, currency) => kbFmtMoney(n, currency)
    const kbShortDesc = (text, fallback) => {
      const flat = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim()
      if (flat === '') return String(fallback === undefined ? '' : fallback)
      const end = flat.search(/[.!?](\s|$)/)
      const first = end >= 0 ? flat.slice(0, end + 1) : flat
      return first.length > 170 ? first.slice(0, 167).trimEnd() + '…' : first
    }
    // Couleur de texte lisible SUR une couleur choisie par l'utilisateur (tuile,
    // monogramme, avatar). Ni un blanc en dur ni `--dsw-alias-bg-base` ne marchent :
    // le premier ne s'adapte pas a la couleur, le second suit le THEME et non la
    // couleur (blanc sur tuile claire en theme clair, noir sur tuile sombre en
    // theme sombre). On prend la meilleure des deux par luminance relative
    // (contraste WCAG) ; une valeur non analysable (jeton CSS) garde le jeton de
    // contraste du theme.
    const kbOnColor = (value) => {
      const raw = String(value === null || value === undefined ? '' : value).trim().toLowerCase()
      let r = null
      let g = null
      let b = null
      const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw)
      if (hexMatch !== null) {
        let hex = hexMatch[1]
        if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2)
        r = parseInt(hex.slice(0, 2), 16); g = parseInt(hex.slice(2, 4), 16); b = parseInt(hex.slice(4, 6), 16)
      } else {
        const rgbMatch = /^rgba?\(\s*([0-9.]+)[ ,]+([0-9.]+)[ ,]+([0-9.]+)/.exec(raw)
        const hslMatch = /^hsla?\(\s*([0-9.]+)[ ,]+([0-9.]+)%[ ,]+([0-9.]+)%/.exec(raw)
        if (rgbMatch !== null) { r = Number(rgbMatch[1]); g = Number(rgbMatch[2]); b = Number(rgbMatch[3]) } else if (hslMatch !== null) {
          const h = ((Number(hslMatch[1]) % 360) + 360) % 360
          const sat = Number(hslMatch[2]) / 100
          const lig = Number(hslMatch[3]) / 100
          const c = (1 - Math.abs(2 * lig - 1)) * sat
          const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
          const m = lig - c / 2
          const seg = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6]
          r = (seg[0] + m) * 255; g = (seg[1] + m) * 255; b = (seg[2] + m) * 255
        }
      }
      if (r === null || g === null || b === null || isFinite(r) === false || isFinite(g) === false || isFinite(b) === false) return 'var(--dsw-alias-label-primary-foreground)'
      const lin = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }
      const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
      const onWhite = 1.05 / (L + 0.05)
      const onBlack = (L + 0.05) / 0.05
      return onBlack >= onWhite ? '#0f1115' : '#ffffff'
    }
    // ── Livrables du magasin (phase A)
    // La page Livrables ne montrait que les fichiers trouvés **sur le disque**
    const KB_STORE_EXT = {
      html: 'html', js: 'js', doc: 'md', note: 'md', page: 'html', plan: 'engine',
      engine: 'engine', quiz: 'quiz', cards: 'cards', flashcards: 'cards',
      deck: 'deck', exam: 'exam', pdf: 'pdf', sketchnote: 'sketch',
    }
    // The web app of the server this DSH talks to (Select server): the address of the shared pages and of the account page. The built-in Kybernos Cloud is
    // the answer until the cloud plugin has told us otherwise; a server that is not the default arrives through
    // /kybernos-cloud/server (packages/kybernos-cloud/server-profile.mjs), and a page opened later reads what was loaded last.
    // GO-LIVE: the built-in server is the NEW one. This literal cannot import server-profile.mjs (a browser script), so it repeats
    // BUILTIN_API from there; scripts/test-no-legacy-hosts.mjs fails when the two differ.
    const KB_BUILTIN_API = 'https://server.kybernos.app'
    const kbServer = { web: KB_BUILTIN_API }
    const kbServerLoad = () => {
      if (typeof fetch !== 'function') return Promise.resolve(kbServer)
      return fetch('/kybernos-cloud/server', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => {
        if (j !== null && j !== undefined && j.ok === true && j.server !== null && typeof j.server === 'object' && typeof j.server.web === 'string' && j.server.web !== '') kbServer.web = j.server.web
        return kbServer
      })
    }
    try { void kbServerLoad() } catch (e) { /* no network layer: the defaults stand */ }

    const kbStoreArtifacts = async () => {
      try {
        const res = await fetch('/kybernos-cloud/artifacts?limit=200')
        if (res.ok !== true) return []
        const out = await res.json()
        if (out === null || out === undefined || out.ok !== true || Array.isArray(out.artifacts) !== true) return []
        return out.artifacts.map((a) => {
          const id = String((a !== null && a.id !== undefined && a.id !== null) ? a.id : '')
          const title = String((a !== null && a.title) ? a.title : id)
          const dtype = String((a !== null && a.deliverable_type) ? a.deliverable_type : '')
          const kind = String((a !== null && a.kind) ? a.kind : '')
          const ext = KB_STORE_EXT[dtype] || KB_STORE_EXT[kind] || 'md'
          return {
            path: 'store:' + id,
            // A title that already ends in its extension keeps it once (recette GAP-APP-30: « notes.md.md »).
            name: title.toLowerCase().endsWith('.' + ext) ? title : title + '.' + ext,
            size: (a !== null && typeof a.bytes === 'number') ? a.bytes : null,
            mtimeMs: (a !== null && a.created_at) ? Date.parse(a.created_at) : Date.now(),
            workspaceId: null,
            workspace: kbt('menu.deliverables'),
            store: true,
            storeId: id,
            storeKind: kind,
          }
        })
      } catch (e) { return [] }
    }
    // `force` starts a fresh read even when a request is still in flight: after a
    // write, reusing the in-flight answer would re-apply the state from before it.
    const load = (sidArg, force) => {
      let sid = typeof sidArg === 'string' && sidArg.length > 0 ? sidArg : null
      if (sid === null) sid = activeSid
      try {
        if (sid === null) sid = kbCurrentSessionId()
      } catch (e) { /* session courante inconnue: host en garde */ }
      if (inflight !== null && force !== true) {
        if (sid === null || sid === inflightSid) return inflight
      }
      set({ loading: true, error: null })
      activeSid = sid
      inflightSid = sid
      // Only the answer of the LAST load asked for is drawn (bug hunt 2026-12-09, client-01): a load overtaken by a chat switch would otherwise land last
      // and draw the chat the person just left. The slot `inflight` names the last load; an answer whose load no longer holds it is dropped.
      let own = null
      const stale = () => inflight !== own
      own = inflight = host.call('kybers/load', { sessionId: sid === null ? null : sid }).then(async (res) => {
        if (stale()) return
        if (res !== null && res !== undefined && res.ok === true) {
          // Debug: log workspaceRoot et artifact count
          try { console.log('[kybernos] artifactTrace:', JSON.stringify(res.artifactTrace || {})) } catch (e) {}
          // Les livrables poussés vers l'app rejoignent ceux du disque.
          const storeArts = await kbStoreArtifacts()
          if (stale()) return
          if (storeArts.length > 0) {
            res.artifacts = (Array.isArray(res.artifacts) ? res.artifacts : []).concat(storeArts)
          }
          set({ loading: false, data: res, loadedSid: sid, error: null })
          kbAgentTeamsFill(res)
        } else {
          const message = res !== null && res !== undefined && res.error ? String(res.error) : kbt('ui.hostresponse')
          // On CONSERVE la dernière charge utile valide. La jeter (`data: null`)
          // vidait la liste des livrables et faisait retomber les pages sur la
          // maquette jusqu'au rechargement suivant — l'échec transitoire se
          // voyait donc comme une disparition.
          set({ loading: false, data: state.data, loadedSid: state.loadedSid, error: message })
        }
      }, (err) => {
        if (stale()) return
        set({ loading: false, data: state.data, error: String((err && err.message) || err) })
      })
      // Frees the slot only if it is still this load's: an older load settling must not free the slot of the newer one still running.
      const settle = () => { if (inflight === own) { inflight = null; inflightSid = null } }
      own.then(settle, settle)
      return own
    }
    // (01/10) Le pont host appelle ceci après kybers/create / kybers/save :
    // le badge sidebar et la page relisent le MÊME collect, recompté.
    kbStoreReload = () => { try { load() } catch (e) { /* best-effort */ } }
    const toggleCard = (key) => {
      const next = Object.assign({}, state.expanded)
      if (next[key] === true) delete next[key]
      else next[key] = true
      set({ expanded: next })
    }
    // « AI Agents » and « Teams » are two entries of one page: `agentsAt` is the list it stands on, `agentsGo` moves each time somebody asks for one.
    const kbAgentsAt = (at) => ({ nav: 'kybers', view: 'gallery', detailPath: null, detailRoot: null, agentsAt: at === 'teams' ? 'teams' : 'agents', agentsGo: (state.agentsGo || 0) + 1 })
    const openPanel = () => {
      set({ nav: 'kybers', view: 'gallery', detailPath: null, detailRoot: null })
      try { if (layoutSvc !== undefined && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function') layoutSvc.selectPanel('kybers') } catch (e) { }
      if (state.data === null && state.loading === false) load()
    }
    // ── sections de la maquette
    const BudgetSection = (data) => {
      const budget = data.budget;
      const usage = data.usage;
      const hasBudget = budget !== null && budget !== undefined && typeof budget === 'object' && typeof budget.total === 'number' && budget.total > 0;
      const hasUsage = usage !== null && usage !== undefined && typeof usage === 'object' && usage.totalTokens !== null;
      if (hasBudget === false && hasUsage === false) return null;
      const bits = [];
      if (hasBudget) {
        const spent = typeof budget.spentEur === 'number' ? budget.spentEur : 0;
        const remainingPct = typeof budget.remainingPct === 'number' ? budget.remainingPct : null;
        const spentPct = remainingPct === null ? null : Math.max(0, Math.min(100, 100 - remainingPct));
        const over = budget.overBudget === true;
        bits.push(h('div', { className: 'kb2-amount', key: 'amt' },
          h('span', { className: 'kb2-big' }, fmtEur(spent, budget.currency)),
          h('span', { className: 'kb2-total' }, kbt('ui.budget.of').replace('{total}', fmtEur(budget.total, budget.currency)))));
        if (spentPct !== null) {
          bits.push(h('div', { className: 'kb2-bar', key: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(spentPct) },
            h('div', { className: 'kb2-fill' + (over ? ' kb2-fill-over' : ''), style: { width: Math.max(spentPct, spent > 0 ? 2 : 0) + '%' } })));
        }
        const sub = [];
        if (remainingPct !== null) sub.push(Math.round(remainingPct) + '% restants');
        const dl = deadlineBits(budget.daysLeft);
        if (dl !== null) sub.push(dl);
        if (sub.length > 0) bits.push(h('div', { className: 'kb2-sub', key: 'sub' }, sub.join(' · ')));
        if (budget.kyberId !== null && budget.kyberId !== undefined) bits.push(h('div', { className: 'kb2-note', key: 'src', title: budget.deadline === null || budget.deadline === undefined ? '' : String(budget.deadline) }, kbt('ui.budget.declared') + budget.kyberId + kbt('ui.budget.rates') + (function () { const fx = typeof budget.usdEur === 'number' ? budget.usdEur : usage.fx; return typeof fx === 'number' ? kbFmtNum(fx, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(fx) })()));
      } else if (hasUsage) {
        bits.push(h('div', { className: 'kb2-amount', key: 'amt2' },
          h('span', { className: 'kb2-big' }, typeof usage.totalTokens === 'number' ? fmtTok(usage.totalTokens) : '—'),
          h('span', { className: 'kb2-total' }, kbe('tokens for this task'))));
        if (typeof usage.spentEur === 'number') bits.push(h('div', { className: 'kb2-sub', key: 'sub2' }, '≈ ' + fmtEur(usage.spentEur) + kbt('ui.budget.spent')));
        // m2 : les colonnes vides sont expliquées par le nombre de lignes sans
        // mesure lisible (le journal ne couvre pas toutes les sous-sessions).
        if (typeof usage.unmeasuredSessions === 'number' && usage.unmeasuredSessions > 0) bits.push(h('div', { className: 'kb2-note', key: 'unm', title: kbt('ui.notmeasured.title') }, kbt('ui.unmeasured') + String(usage.unmeasuredSessions)));
      }
      return h('div', { className: 'kb2-budget' }, bits);
    };

    const AgentRow = (row, kindHint) => {
      // The host names the row of the session itself 'This session' (English); the page words it.
      const name = row.name === null || row.name === undefined ? 'agent' : (String(row.name) === 'This session' ? kbe('This session') : String(row.name));
      let badge = null;
      if (typeof kindHint === 'string' && kindHint.length > 0) badge = kindHint.toUpperCase();
      else if (row.role === 'lead') badge = 'LEAD';
      const hue = hueOf(name);
      // m1 : `row.model` est le modèle MESURÉ ; `row.modelShown` retombe sur le
      // modèle annoncé (marqué « annoncé », jamais présenté comme actif).
      const modeleVu = fmtModelLabel(row.provider, row.model);
      const model = modeleVu !== null ? modeleVu : fmtModelLabel(null, row.modelShown);
      const annonce = modeleVu === null && row.modelIsDeclared === true;
      const cost = typeof row.costEur === 'number' ? fmtEur(row.costEur) : (row.tokens !== null ? '' : null);
      const tok = row.tokens !== null && row.tokens !== undefined ? fmtTok(row.tokens.total) : null;
      return h('div', { className: 'kb2-agent', key: (row.sessionId ?? name ?? 'a') },
        h('span', { className: 'kb2-avatar', style: { background: 'hsl(' + hue + ', 42%, 44%)', color: kbOnColor('hsl(' + hue + ', 42%, 44%)') } }, initialOf(name)),
        h('div', { style: { minWidth: 0 } },
          h('div', { className: 'kb2-aname' },
            h('span', null, name),
            badge !== null ? h('span', { className: 'kb2-badge' + (badge === 'LEAD' ? ' kb2-badge-lead' : '') }, badge) : null),
          h('div', { className: 'kb2-amodel' },
            model !== null ? model : null,
            annonce === true ? h('span', { className: 'kb2-atok', title: kbt('ui.model.declared.title') }, kbt('ui.model.declared')) : null,
            tok !== null ? h('span', null, (model !== null || annonce === true ? ' · ' : '') + tok) : null,
            model === null && annonce !== true && tok === null ? kbt('ui.nousage') : null)),
        h('div', null,
          h('div', { className: 'kb2-acost' }, cost === null ? '—' : (cost.length === 0 ? '·' : cost)),
          row.priced === false && row.tokens !== null ? h('div', { className: 'kb2-atok', title: kbt('ui.noprice') }, kbe('unpriced')) : null,
          row.tokens === null && row.tokens !== undefined ? h('div', { className: 'kb2-atok', title: kbt('ui.notmeasured.title') }, kbt('ui.notmeasured')) : null));
    }

    const AgentsSection = (data) => {
      const team = data.team;
      if (team === null || team === undefined || team.members === null || team.members === undefined || team.members.length === 0) return null;
      const kids = [];
      const rows = team.members;
      const kindBy = {};
      for (const root of data.roots || []) {
        for (const k of root.kybers || []) {
          for (const r of k.roles || []) {
            const id = String(r.id).toLowerCase();
            if (kindBy[id] === undefined && typeof r.kind === 'string') kindBy[id] = r.kind;
          }
        }
      }
      for (let i = 0; i < rows.length; i += 1) {
        const hint = kindBy[String(rows[i].name ?? '').toLowerCase()] ?? null;
        kids.push(AgentRow(rows[i], hint));
      }
      const notes = [];
      if (team.source === null && team.hasLiveAgent === false) notes.push(kbt('ui.noteam'));
      for (const n of team.notes || []) notes.push(String(n));
      return h('div', null,
        h('div', { className: 'kb2-sect' }, kbt('ui.teamagents')),
        kids,
        notes.length > 0 ? h('div', { className: 'kb2-note' }, notes.join(' · ')) : null);
    }

    const ArtifactsSection = (data) => {
      const arts = data.artifacts;
      if (arts === null || arts === undefined || arts.length === 0) return null;
      let now = null;
      try { now = Date.now() } catch (e) { now = null }
      const kids = [];
      for (const a of arts) {
        kids.push(h('div', { className: 'kb2-art', key: a.path, title: a.path },
          h('span', { className: 'kb2-ficon' }, h(FileIcon, null)),
          h('span', { className: 'kb2-fname' }, a.name),
          h('span', { className: 'kb2-fage' }, fmtAge(a.mtimeMs, now))));
      }
      return h('div', null,
        h('div', { className: 'kb2-sect' }, kbt('kbui.artefacts.produced')),
        kids);
    }
    // ── listing des kybers (reprise compacte du panneau v1)
    const RoleRow = (role) => {
      const needs = role.needs || {};
      const bits = [];
      if (needs.modality) bits.push(needs.modality);
      if (needs.tier) bits.push(needs.tier);
      if (needs.context && needs.context !== 'standard') bits.push(needs.context);
      const notes = [];
      if (role.declared === false) notes.push(kbt('ui.role.undeclared'));
      else if (role.unchecked === true) { /* the model list could not be read here: no verdict on the model */ }
      else if (role.providerKnown === false) notes.push(kbe('provider unknown to llm-pi-ai.providers'));
      else if (role.inCatalog === false) notes.push(kbt('ui.role.notinharness'));
      if (role.imageRequired === true && role.image === false) notes.push(kbt('ui.role.noimage'));
      if (role.stages.length === 0) notes.push(kbt('ui.role.unreachable'));
      if (role.status === 'fail' && role.probeNote) notes.push(role.probeNote);
      return h('div', { className: 'kb2-role', key: role.id },
        h('span', { className: 'kb2-dot kb2-' + role.status, title: kbStatusLabel(role.status) || role.status }),
        h('div', { style: { minWidth: 0 } },
          h('div', null,
            h('span', { className: 'kb2-rid' }, role.id),
            role.kind ? h('span', { className: 'kb2-kind' }, role.kind) : null),
          h('div', { className: 'kb2-model' }, (role.provider || '?') + ' / ' + (role.model || '?')),
          notes.length > 0 ? h('div', { className: 'kb2-warnline' }, notes.join(' · ')) : null),
        h('div', { className: 'kb2-needs' }, bits.length > 0 ? bits.join(' · ') : '—'));
    }

    const KyberCard = (props) => {
      const k = props.kyber;
      const shown = props.roles;
      const total = k.roles.length;
      const anomalies = k.roles.filter((r) => r.status !== 'ok').length;
      const badges = [];
      if (k.topology) badges.push(h('span', { className: 'kb2-badge2 kb2-badge2-brand', key: 'topo' }, k.topology));
      badges.push(h('span', { className: 'kb2-badge2', key: 'st' }, k.stages.length + kbt('ui.steps')));
      badges.push(h('span', { className: 'kb2-badge2', key: 'ro' }, total + ' agents'));
      if (k.budget !== null && k.budget !== undefined && typeof k.budget.total === 'number') badges.push(h('span', { className: 'kb2-badge2', key: 'bud' }, kbt('ui.budget.pill').replace('{amount}', fmtEur(k.budget.total, k.budget.currency))));
      const shape = [];
      if (k.elucidation) shape.push('elucidation: ' + k.elucidation);
      if (k.maxDepth !== null) shape.push('maxDepth: ' + k.maxDepth);
      const gates = k.stages.filter((s) => s.gate).map((s) => s.id);
      if (gates.length > 0) shape.push('gate: ' + gates.join(', '));
      const caps = k.stages.filter((s) => s.cap !== null).map((s) => s.cap);
      if (caps.length > 0) shape.push('cap: ' + caps.join('/'));
      const children = [];
      if (k.mission && k.mission.length > 0) children.push(h('div', { className: 'kb2-mission', key: 'm' }, k.mission));
      if (shape.length > 0) children.push(h('div', { className: 'kb2-shape', key: 's' }, shape.join(' · ')));
      for (const role of shown) children.push(RoleRow(role));
      if (shown.length < total) children.push(h('div', { className: 'kb2-note', key: 'f' }, '+' + kbPlural(total - shown.length, 'agent') + (total - shown.length === 1 ? kbt('ui.hidden.one') : kbt('ui.hidden.many'))));
      if (k.stageRolesMissing.length > 0) children.push(h('div', { className: 'kb2-warnline', key: 'miss' }, kbt('ui.cited') + k.stageRolesMissing.join(', ')));
      if (k.stages.length > 0) {
        const line = k.stages.map((s) => s.id + (s.mode ? ' (' + s.mode + ')' : '') + (s.gate ? ' ⟂' : '')).join(' → ');
        children.push(h('div', { className: 'kb2-stages', key: 'stages' }, line));
      }
      return h('div', { className: 'kb2-card' },
        h('button', { type: 'button', className: 'kb2-cardhead', 'aria-expanded': props.expanded ? 'true' : 'false', onClick: props.onToggle },
          h('span', { className: 'kb2-kid' }, k.id),
          badges,
          h('span', { className: 'kb2-counts' },
            anomalies > 0 ? h('span', { className: 'kb2-badge2', title: kbt('ui.unconfirmed') }, '⚠ ' + anomalies) : null,
            h('span', { className: 'kb2-badge2' }, props.expanded ? '▾' : '▸'))),
        props.expanded ? h('div', { className: 'kb2-cardbody' }, children) : null);
    }

    const KybersListing = (s) => {
      const data = s.data;
      if (data === null || data === undefined) return null;
      const query = s.query.trim().toLowerCase();
      const body = [];
      body.push(h('div', { className: 'kb2-sect' }, kbt('ui.list.title')));
      if (data.catalogErrors && data.catalogErrors.length > 0) {
        body.push(h('div', { className: 'kb2-warn', key: 'cat' }, kbt('ui.resolution') + data.catalogErrors.join(' · ')));
      }
      for (const root of data.roots) {
        const cards = [];
        for (const k of root.kybers) {
          const roles = k.roles.filter((r) => {
            if (s.issuesOnly && r.status === 'ok') return false;
            if (query.length === 0) return true;
            const hay = [k.id, r.id, r.kind || '', r.provider || '', r.model || '', (r.stages || []).join(' ')].join(' ').toLowerCase();
            return hay.indexOf(query) >= 0;
          });
          if (roles.length === 0) continue;
          const cardKey = root.id + '/' + k.id;
          cards.push(h(KyberCard, { key: cardKey, kyber: k, roles, expanded: s.expanded[cardKey] === true, onToggle: () => toggleCard(cardKey) }));
        }
        const block = [];
        block.push(h('div', { className: 'kb2-roothead', key: 'head' },
          h('span', null, root.label + (root.exists === false ? kbt('ui.absentmid') : '')),
          h('span', { className: 'kb2-path', title: root.path }, root.path)));
        if (root.error !== null && root.error !== undefined) block.push(h('div', { className: 'kb2-err', key: 'rerr' }, kbe('cannot read: ') + root.error));
        if (root.notes && root.notes.length > 0) {
          for (let i = 0; i < root.notes.length; i += 1) block.push(h('div', { className: 'kb2-note', key: 'n' + i }, root.notes[i]));
        }
        if (root.probe !== null && root.probe !== undefined) {
          const n = Object.keys(root.probe.results).length;
          block.push(h('div', { className: 'kb2-note', key: 'probe' }, kbt('ui.realprobe') + (root.probe.probedAt || kbe('unknown date')) + ' — ' + n + kbt('ui.targets')));
        }
        if (cards.length === 0) {
          block.push(h('div', { className: 'kb2-empty', key: 'none' }, root.kybers.length === 0 ? kbt('ui.noyaml') : kbt('ui.nomatch')));
        }
        for (const card of cards) block.push(card);
        body.push(h('div', { key: root.id }, block));
      }
      if (data.warnings && data.warnings.length > 0) {
        for (let i = 0; i < data.warnings.length; i += 1) body.push(h('div', { className: 'kb2-note', key: 'w' + i }, '⚠ ' + data.warnings[i]));
      }
      const sum = data.summary;
      if (sum !== null && sum !== undefined) {
        body.push(h('div', { className: 'kb2-note', key: 'sum' }, sum.kybers + ' AI agent teams · ' + sum.roles + kbt('kbui.frag.agents3') + sum.ok + kbt('kbui.frag.ok') + sum.fail + kbt('ui.failedmid') + sum.declared + kbt('ui.unprobedmid') + sum.absent + ' absents'));
      }
      return h('div', null, body);
    }

    // ── corps de l'onglet sidebar droite
    const TabBody = (props) => {
      const s = useStore();
      const sid = props !== null && props !== undefined && typeof props.sessionId === 'string' && props.sessionId.length > 0 ? props.sessionId : null;
      if (sid !== null) activeSid = sid;
      React.useEffect(() => { load(sid) }, []);
      React.useEffect(() => {
        let alive = true;
        let cancel = null;
        const schedule = () => {
          if (timerSvc !== undefined && timerSvc !== null && typeof timerSvc.timeout === 'function') {
            try { cancel = timerSvc.timeout(tick, 30000) } catch (e) { cancel = null; alive = false }
            return;
          }
          alive = false;
        };
        const tick = () => {
          if (alive === false) return;
          try { load() } catch (e) { /* pas de rechargement possible */ }
          schedule();
        };
        schedule();
        return () => { alive = false; if (cancel !== null) { try { cancel() } catch (e) { /* deja nettoye */ } } };
      }, []);
      const data = s.data;
      const kids = [];
      if (s.error !== null) kids.push(h('div', { className: 'kb2-err', key: 'err' }, kbt('kbui.error') + s.error));
      if (s.loading && data === null) kids.push(h('div', { className: 'kb2-empty', key: 'load' }, kbt('ui.loading')));
      if (data !== null && data !== undefined) {
        const budget = BudgetSection(data);
        if (budget !== null) kids.push(h('div', { className: 'kb2-sect', key: 'bh' }, kbt('ui.taskbudget')), budget);
        const agents = AgentsSection(data);
        if (agents !== null) kids.push(agents);
        const arts = ArtifactsSection(data);
        if (arts !== null) kids.push(arts);
      }
      kids.push(h('div', { className: 'kb2-tools', key: 'tools' },
        h('input', { className: 'kb2-input', type: 'search', placeholder: kbt('ui.filter'), value: s.query, onChange: (e) => set({ query: e.target.value }) }),
        h('button', { type: 'button', className: 'kb2-chip' + (s.issuesOnly ? ' kb2-chip-on' : ''), onClick: () => set({ issuesOnly: !s.issuesOnly }) }, 'anomalies'),
        h('button', { type: 'button', className: 'kb2-chip', onClick: () => {
          const next = {};
          if (data !== null && data !== undefined) {
            for (const root of data.roots) { for (const k of root.kybers) next[root.id + '/' + k.id] = true; }
          }
          set({ expanded: next });
        } }, kbt('ui.expandall'))));
      kids.push(KybersListing(s));
      if (data !== null && data !== undefined && data.pricing !== null && data.pricing !== undefined) {
        const p = data.pricing;
        const bits = [];
        if (p.fetchedAt !== null && p.fetchedAt !== undefined) bits.push(kbt('ui.ratesrefreshed') + String(p.fetchedAt).slice(11, 16) + ' UTC');
        if (p.error !== null && p.error !== undefined) bits.push('⚠ ' + p.error);
        if (bits.length > 0) kids.push(h('div', { className: 'kb2-note', key: 'price' }, bits.join(' · ')));
      }
      return h('div', { style: { display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' } },
        h('div', { className: 'kb2-head' },
          h('span', { className: 'kb2-title' }, kbt('ui.team.title')),
          h('button', { type: 'button', className: 'kb2-hbtn', title: kbt('kbui.relire'), onClick: () => load() }, Icon('refresh', 13))),
        h('div', { className: 'kb2-body' }, kids));
    };

    // ── enregistrements
    // The icon of this tab in the « Start » picker of the right sidebar: the engine draws a grey cube for a type that gives none, and nine tabs of the suite looked the same (V-25).
    // A line icon in the ink of the picker, one per plugin; the engine calls it as a component with { size, className }.
    // KB-TABICON-BEGIN
    const KB_TAB_ICON = (props) => { const px = (props !== null && props !== undefined && typeof props.size === 'number') ? props.size : 22; return React.createElement('svg', { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', className: (props !== null && props !== undefined) ? props.className : undefined }, ['m10.586 5.414-5.172 5.172', 'm18.586 13.414-5.172 5.172', 'M6 12h12', 'M10 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M10 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M18 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M2 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z'].map((d, i) => React.createElement('path', { key: i, d }))) }
    // KB-TABICON-END
    if (sidebarTabs !== undefined && sidebarTabs !== null && typeof sidebarTabs.register === 'function') {
      ctx.effect(() => sidebarTabs.register({
        id: TYPE_ID,
        kind: KIND,
        title: () => kbt('ui.team.title2'),
        // Hidden from the right-hand Start pane shortcuts (user request: not relevant there).
        guide: [],
      }), 'kybers: right sidebar tab type');
    }
    ctx.effect(() => slots.register({ name: 'sidebar.right.pane.tab', key: TYPE_ID }, TabBody), 'kybers: right sidebar tab body');

    // ── galerie des kybers (rangée de menu + panneau principal)
    const sessionForKyber = (rootId, kyber) => {
      if (state.data === null || state.data === undefined) return null;
      const wanted = {};
      for (const r of kyber.roles || []) wanted[String(r.id).toLowerCase()] = true;
      let found = null;
      for (const m of (state.data.team !== null && state.data.team !== undefined && state.data.team.members !== undefined ? state.data.team.members : [])) {
        if (wanted[String(m.name).toLowerCase()] === true && typeof m.sessionId === 'string' && m.sessionId.length > 0) { found = m.sessionId; break; }
      }
      return found;
    };
    const kbLeadSessionId = (sid) => {
      try {
        const sessions = ctx.get('sessions')
        const b = (sessions !== null && sessions !== undefined && typeof sessions.binding === 'function') ? sessions.binding(sid) : null
        const snap = (b !== null && b !== undefined && b.session !== undefined) ? b.session.getSnapshot() : null
        const addr = (snap !== null && snap !== undefined && snap.subagent !== null && snap.subagent !== undefined) ? snap.subagent.address : null
        return (addr !== null && addr !== undefined && typeof addr.parentSessionId === 'string') ? addr.parentSessionId : sid
      } catch (e) { return sid }
    }
    // Le remote « agentTeams » rend la vue tantot debruitee ({ members }), tantot enveloppee
    // ({ ok, value: { members } } ou { result: { value: { members } } }) selon le chemin d'appel.
    // Mesure CDP du 2026-09-18 : le panneau natif recoit la forme debruitee, notre plugin la forme
    // enveloppee -> le roster etait lu vide et la vue Crew affichait « 0 / 8 sieges ». On accepte les deux.
    const kbRosterOf = (view) => {
      if (view === null || view === undefined) return []
      if (Array.isArray(view.members) === true) return view.members
      const a = (view.value !== null && view.value !== undefined) ? view.value : null
      if (a !== null && Array.isArray(a.members) === true) return a.members
      const b = (view.result !== null && view.result !== undefined && view.result.value !== null && view.result.value !== undefined) ? view.result.value : null
      if (b !== null && Array.isArray(b.members) === true) return b.members
      return []
    }
    // <kb-paged-view>
    const usePagedView = (count, perPage, extMode, extSetMode) => {
      const pair = React.useState(0)
      const page = pair[0]
      const setPage = pair[1]
      const pair2 = React.useState('cards')
      const internalMode = pair2[0]
      const internalSetMode = pair2[1]
      const mode = (typeof extMode === 'string') ? extMode : internalMode
      const setMode = (typeof extSetMode === 'function') ? extSetMode : internalSetMode
      // A grid of cards fills its width (auto-fill): 9 cards in 4 columns leave one card alone on the last row while another page
      // still follows. The grid reports its column count (`gridRef`, put on the first grid of the page) and a page then holds whole
      // rows, about `perPage` cards. Lists, and a grid that has not been measured yet, keep `perPage`.
      const colsPair = React.useState(0)
      const setCols = colsPair[1]
      const watcher = React.useRef(null)
      const gridRef = React.useCallback((el) => {
        if (watcher.current !== null) { watcher.current.disconnect(); watcher.current = null }
        if (el === null || el === undefined || typeof ResizeObserver === 'undefined') return
        const read = () => { try { const n = String(getComputedStyle(el).gridTemplateColumns).split(' ').filter((t) => t.length > 0).length; setCols(n >= 1 ? n : 0) } catch (e) { /* keep the base size */ } }
        read()
        watcher.current = new ResizeObserver(read)
        watcher.current.observe(el)
      }, [])
      const cols = colsPair[0]
      const per = (mode === 'cards' && cols > 0) ? cols * Math.max(2, Math.round(perPage / cols)) : perPage
      const pages = Math.max(1, Math.ceil(count / per))
      const p2 = Math.min(page, pages - 1)
      React.useEffect(() => { if (page !== p2) setPage(p2) }, [p2, page])
      return { page: p2, setPage: setPage, pages: pages, mode: mode, setMode: setMode, per: per, gridRef: gridRef, slice: (rows) => rows.slice(p2 * per, p2 * per + per) }
    }
    // </kb-paged-view>
    // ── Skeleton screens: ONE helper for every list
    // While a list is being read for the first time (no earlier data to show), the page draws bones in the SAME
    // boxes as its real rows (same classes, so the same heights and columns: nothing moves when the data lands),
    // with a soft shimmer. Real rows then fade in (about 200 ms, the first screenful only, so a 500-row list does not
    // animate for seconds). `prefers-reduced-motion: reduce` turns the shimmer and the movement off.
    // Rules a caller keeps: show bones only while a request is in flight AND nothing is known yet (a refresh keeps the
    // list it has); an error or an empty answer replaces the bones with the real state, never leaves them.
    // Other bundles (Skills…) read the same helper from window.__KB_SKEL__ and fall back to a plain « Loading… ».
    const KB_SKEL_CSS = `
@keyframes kb-sk-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
@keyframes kb-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.kb-sk-bone{display:block;flex:none;max-width:100%;min-height:8px;border-radius:6px;background:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-label-primary,#888) 7%,transparent) 25%,color-mix(in srgb,var(--dsw-alias-label-primary,#888) 15%,transparent) 50%,color-mix(in srgb,var(--dsw-alias-label-primary,#888) 7%,transparent) 75%);background-size:200% 100%;animation:kb-sk-shimmer 1.5s ease-in-out infinite}
.kb-sk-bone.round{border-radius:50%}
.kb-sk-bone.pill{border-radius:999px}
.kb-sk{pointer-events:none;user-select:none}
.kb-sk-line{display:flex;align-items:center;width:100%}
.kb-sk-row{cursor:default!important}
/* backwards: rows wait in their first state during their stagger delay, and are left untouched (no lingering transform) once played */
.kb-in{animation:kb-in .2s ease-out backwards}
.kb-in:nth-child(2){animation-delay:25ms}.kb-in:nth-child(3){animation-delay:50ms}.kb-in:nth-child(4){animation-delay:75ms}.kb-in:nth-child(5){animation-delay:100ms}.kb-in:nth-child(6){animation-delay:125ms}.kb-in:nth-child(7){animation-delay:150ms}.kb-in:nth-child(8){animation-delay:175ms}.kb-in:nth-child(9){animation-delay:200ms}.kb-in:nth-child(10){animation-delay:225ms}.kb-in:nth-child(11){animation-delay:250ms}.kb-in:nth-child(12){animation-delay:275ms}.kb-in:nth-child(n+13){animation-delay:300ms}
@media (prefers-reduced-motion:reduce){.kb-sk-bone{animation:none}.kb-in{animation:none}}
`
    ctx.effect(() => styles.insert(KB_SKEL_CSS), 'kybers: styles skeleton')
    const KB_APPEAR_MAX = 12
    /** A bone: `w` and `hgt` are CSS sizes (a number is px), `extra` an optional modifier ('round', 'pill'), `radius` a px radius. */
    const kbBone = (w, hgt, extra, radius) => h('span', { className: 'kb-sk-bone' + (typeof extra === 'string' ? ' ' + extra : ''), 'aria-hidden': 'true', style: Object.assign({ width: w, height: hgt === undefined ? 10 : hgt }, typeof radius === 'number' ? { borderRadius: radius } : null) })
    /** A line of text as a bone: the box has the height of the text line (`lineH`), the bone itself is shorter (`boneH`). */
    const kbBoneLine = (w, lineH, boneH) => h('span', { className: 'kb-sk-line', 'aria-hidden': 'true', style: { height: lineH } }, kbBone(w, boneH === undefined ? 10 : boneH))
    /** The wrapper of a skeleton: announces « loading » once to assistive tech, the bones themselves stay silent. */
    const kbSkelWrap = (label, className, children) => h('div', { className: 'kb-sk' + (typeof className === 'string' && className.length > 0 ? ' ' + className : ''), role: 'status', 'aria-live': 'polite', 'aria-busy': 'true', 'aria-label': label, 'data-kb': 'skeleton' }, children)
    /** Class suffix that makes the i-th real row fade in: only the first screenful (12) animates. */
    const kbIn = (i) => (typeof i === 'number' && i >= 0 && i < KB_APPEAR_MAX ? ' kb-in' : '')
    try { if (typeof window !== 'undefined') window.__KB_SKEL__ = { bone: kbBone, line: kbBoneLine, wrap: kbSkelWrap, appear: kbIn, max: KB_APPEAR_MAX } } catch (e) { /* outside a browser */ }
    // ── « A short automatic state + a Customize fold »: ONE helper for every settings page (audit N-08)
    // Simple and automatic by default, customisable on demand. A page opens on what already runs by itself (one sentence and one status)
    // and keeps its knobs under ONE fold that is shut until the person opens it, and that remembers the choice. A page of another bundle reads the rest
    // from window.__KB_CUSTOMIZE__ (like __KB_SKEL__ above) and falls back to its own markup when the core plugin is not there.
    //   h(window.__KB_CUSTOMIZE__.Fold, { id: 'memory', state: 'Memory is on and tidies itself.', tone: 'on' }, …the knobs…)
    //   props: id (the store key), state (the sentence), tone ('on' green dot, 'off' grey, 'warn' amber), label (default « Customize »),
    //   defaultOpen (when the person never chose: shut by default).
    const KB_CZ_STORE = 'kybernos.fold.'
    const KB_CZ_CHEV = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'
    const kbCzMem = {}
    /** What the person chose for a fold: true (open), false (shut), or null when they never chose. */
    const kbCzRead = (id) => {
      if (typeof kbCzMem[id] === 'boolean') return kbCzMem[id]
      try {
        const v = window.localStorage.getItem(KB_CZ_STORE + id)
        if (v === '1') return true
        if (v === '0') return false
      } catch (e) { /* storage refused: the fold keeps its default */ }
      return null
    }
    const kbCzWrite = (id, open) => {
      kbCzMem[id] = open === true // a browser that keeps nothing still remembers until the page is closed
      try { window.localStorage.setItem(KB_CZ_STORE + id, open === true ? '1' : '0') } catch (e) { /* storage refused: the memory above is enough for now */ }
    }
    /** The Customize fold of a page: the state sentence on top, then a button that shows or hides what the page lets people change. */
    const KbCustomize = (props) => {
      const id = String(props.id)
      const pair = React.useState(() => { const saved = kbCzRead(id); return saved === null ? props.defaultOpen === true : saved })
      const open = pair[0]
      const tone = props.tone === 'off' || props.tone === 'warn' ? props.tone : 'on'
      return h('section', { className: 'kb-cz', 'data-kb': 'customize', 'data-open': open ? '1' : '0' },
        h('p', { className: 'kb-cz-state', role: 'status' }, h('span', { className: 'kb-cz-dot ' + tone, 'aria-hidden': 'true' }), props.state),
        h('button', { type: 'button', className: 'kb-cz-toggle', 'aria-expanded': open ? 'true' : 'false', onClick: () => { kbCzWrite(id, !open); pair[1](!open) } },
          h('span', { className: 'kb-cz-chev', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: KB_CZ_CHEV } }),
          typeof props.label === 'string' ? props.label : kbt('kbcz.customize')),
        open ? h('div', { className: 'kb-cz-body' }, props.children) : null)
    }
    ctx.effect(() => styles.insert(`
.kb-cz{display:flex;flex-direction:column;gap:10px;min-width:0}
.kb-cz-state{margin:0;display:flex;align-items:center;gap:8px;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kb-cz-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-idle-primary,var(--dsw-alias-label-tertiary))}
.kb-cz-dot.on{background:var(--dsw-alias-state-success-primary)}
.kb-cz-dot.warn{background:var(--dsw-alias-state-warn-primary)}
.kb-cz-toggle{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;margin:0;padding:2px 6px 2px 0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:500;line-height:22px;cursor:pointer}
.kb-cz-toggle:hover{color:var(--dsw-alias-label-primary)}
.kb-cz-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kb-cz-chev{display:inline-flex;flex:none;transition:transform .15s}
.kb-cz-toggle[aria-expanded="true"] .kb-cz-chev{transform:rotate(90deg)}
html[dir="rtl"] .kb-cz-chev{transform:scaleX(-1)}
html[dir="rtl"] .kb-cz-toggle[aria-expanded="true"] .kb-cz-chev{transform:scaleX(-1) rotate(90deg)}
@media (prefers-reduced-motion:reduce){.kb-cz-chev{transition:none}}
`), 'kybers: styles customize')
    try { if (typeof window !== 'undefined') window.__KB_CUSTOMIZE__ = { Fold: KbCustomize, read: kbCzRead, write: kbCzWrite } } catch (e) { /* outside a browser */ }
    // Deux icones voisines ne suffisaient pas a lire le mode courant : le
    // selecteur est un groupe segmente, le mode actif porte son libelle et
    // chaque bouton expose son etat (`aria-pressed`) aux lecteurs d'ecran.
    const KbViewCtl = (props) => h('div', { className: 'kb6-viewctl', role: 'group', 'aria-label': kbt('ui.view.cards') + ' / ' + kbt('ui.view.list') },
      h('button', { type: 'button', className: 'kb6-viewbtn' + (props.mode === 'cards' ? ' on' : ''), title: kbt('ui.view.cards'), 'aria-label': kbt('ui.view.cards'), 'aria-pressed': props.mode === 'cards' ? 'true' : 'false', 'data-kb': 'view-cards', onClick: () => props.setMode('cards') }, Icon('grid', 14), h('span', { className: 'kb6-viewlab' }, kbt('ui.view.cards'))),
      h('button', { type: 'button', className: 'kb6-viewbtn' + (props.mode === 'list' ? ' on' : ''), title: kbt('ui.view.list'), 'aria-label': kbt('ui.view.list'), 'aria-pressed': props.mode === 'list' ? 'true' : 'false', 'data-kb': 'view-list', onClick: () => props.setMode('list') }, Icon('list', 14), h('span', { className: 'kb6-viewlab' }, kbt('ui.view.list'))))
    // ── Barre unifiée Search-Filter-Order
    // Hook de persistance localStorage pour les préférences de barre d'outils.
    // Clé : kybernos.toolbar.[pageId] → JSON { search, sort, viewMode, filters, favoritesOnly }
    // ── Barre unifiée Search · Sort(dir) · Facettes · Vue — maquette « Bureau » ──
    // Hook d'état persistant. Snapshot : { query, sort, dir, types[], period, fav,
    // viewMode }. Migration silencieuse des anciennes clés localStorage
    // ({search→query, filters[0]→types[], favoritesOnly→fav, sort 'date'→'modified'}).
    const kbTbSanitize = (raw, sorts) => {
      const out = {}
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw) === true) return out
      const okSorts = Array.isArray(sorts) === true ? sorts : []
      if (typeof raw.query === 'string') out.query = raw.query.slice(0, 200)
      else if (typeof raw.search === 'string') out.query = raw.search.slice(0, 200)
      let sort = typeof raw.sort === 'string' ? raw.sort : null
      if (sort === 'date') sort = 'modified'
      if (sort !== null && (okSorts.length === 0 || okSorts.indexOf(sort) >= 0)) out.sort = sort
      if (raw.dir === 'asc' || raw.dir === 'desc') out.dir = raw.dir
      // Marque « l'utilisateur a exprimé un sens ». Sans elle, la page Projets ne
      // saurait pas distinguer un « descendant » choisi du sens par défaut de la
      // barre (desc) hérité d'anciens états, et imposerait Z → A à un tri par nom.
      if (raw.dirTouched === true) out.dirTouched = true
      if (Array.isArray(raw.types) === true) out.types = raw.types.filter((x) => typeof x === 'string').slice(0, 40)
      else if (Array.isArray(raw.filters) === true && raw.filters.length > 0 && raw.filters[0] !== 'all' && raw.filters[0] !== 'pinned') out.types = [String(raw.filters[0])]
      // The picks of a page with several groups of filters: `{ <group>: [option, …] }`. A group with nothing picked is not kept.
      if (raw.groups !== null && typeof raw.groups === 'object' && Array.isArray(raw.groups) === false) {
        out.groups = Object.fromEntries(Object.entries(raw.groups).slice(0, 20)
          .map(([id, picks]) => [id, Array.isArray(picks) === true ? picks.filter((x) => typeof x === 'string').slice(0, 40) : []]).filter(([, picks]) => picks.length > 0))
      }
      if (raw.period === '7' || raw.period === '30' || raw.period === 'all') out.period = raw.period
      if (typeof raw.fav === 'boolean') out.fav = raw.fav
      else if (typeof raw.favoritesOnly === 'boolean') out.fav = raw.favoritesOnly
      if (raw.viewMode === 'list' || raw.viewMode === 'cards' || raw.viewMode === 'columns' || raw.viewMode === 'calendar' || raw.viewMode === 'map') out.viewMode = raw.viewMode
      // Vue du filtre personnalisée (Livrables, 29/09) : liste d'ids de tuiles
      // affichées. Absente → la page retombe sur sa vue par défaut.
      // `visMode: 'hidden'` says the list is the HIDDEN tiles (format v2). It was dropped here, so a saved choice was read back as an old « shown » list
      // and came back inverted after a reload (the choice « did not save »): it is kept with its list, and only with it.
      if (Array.isArray(raw.vis) === true) { out.vis = raw.vis.filter((x) => typeof x === 'string').slice(0, 80); if (raw.visMode === 'hidden') out.visMode = 'hidden' }
      return out
    }
    // Automation catalogue: presentation, reusable conditions and portable layouts.
    const avModes = ['columns', 'calendar', 'cards', 'list']
    const avFields = ['trigger', 'state', 'success', 'sessions']
    const avSorts = ['name', 'sessions', 'recent']
    const avOps = { name: ['contains', 'not'], team: ['contains', 'not'], trigger: ['contains', 'not'], sessions: ['>', '=', '<'], active: ['yes', 'no'], failed: ['yes', 'no'], favorite: ['yes', 'no'] }
    const avOrder = s => [{ sort: s.sort, dir: s.dir }, ...(s.thenBy || [])]
    const avValidOrder = list => Array.isArray(list) && list.length > 0 && list.length <= 3 && list.every(x => x && avSorts.includes(x.sort) && ['asc', 'desc'].includes(x.dir)) && new Set(list.map(x => x.sort)).size === list.length
    const avLayout = s => ({ viewMode: s.viewMode, sort: s.sort, dir: s.dir, thenBy: (s.thenBy || []).map(({ sort, dir }) => ({ sort, dir })), hidden: (s.hidden || []).slice() })
    const avValidLayout = s => !!s && avModes.includes(s.viewMode) && (!s.thenBy || Array.isArray(s.thenBy)) && avValidOrder(avOrder(s)) && (s.hidden === undefined || (Array.isArray(s.hidden) && s.hidden.length <= avFields.length && s.hidden.every(x => avFields.includes(x))))
    const avConditions = s => ({ types: (s.types || []).filter(t => ['active', 'attention'].includes(t)), fav: s.fav === true, logic: s.logic === 'or' ? 'or' : 'and', rules: s.rules || [] })
    const avValidConditions = s => !!s && Array.isArray(s.types) && s.types.every(t => typeof t === 'string') && (s.rules === undefined || (Array.isArray(s.rules) && s.rules.length <= 8 && s.rules.every(g => g && ['and', 'or'].includes(g.logic) && Array.isArray(g.rows) && g.rows.length && g.rows.length <= 10 && g.rows.every(r => r && Object.hasOwn(avOps, r.field) && avOps[r.field].includes(r.op) && typeof r.value === 'string' && r.value.length <= 120))))
    const avMatches = (a, s, favorite) => {
      const test = r => {
        const x = r.field === 'favorite' ? favorite : a[r.field]
        if (r.op === 'yes' || r.op === 'no') return Boolean(x) === (r.op === 'yes')
        if (!r.value.trim()) return true
        if (r.field === 'sessions') return r.op === '>' ? x > Number(r.value) : r.op === '<' ? x < Number(r.value) : x === Number(r.value)
        return kbNorm(x).includes(kbNorm(r.value.trim())) === (r.op === 'contains')
      }
      const groups = (s.rules || []).map(g => ({ logic: g.logic, rows: g.rows.filter(r => ['yes', 'no'].includes(r.op) || r.value.trim()) })).filter(g => g.rows.length)
      return !groups.length || groups[s.logic === 'or' ? 'some' : 'every'](g => g.rows[g.logic === 'or' ? 'some' : 'every'](test))
    }
    const avRead = kind => {
      try {
        const d = JSON.parse(localStorage.getItem('kybernos.bar.v2.automations.' + kind))
        if (d && Array.isArray(d.items)) return { start: d.start, items: d.items.filter(i => i && typeof i.name === 'string' && (kind === 'views' ? avValidLayout(i.value) && (!i.value.filters || avValidConditions(i.value.filters)) : avValidConditions(i.value))) }
      } catch (e) { /* private browsing */ }
      return { items: [], start: null }
    }
    const avInitial = saved => {
      const d = avRead('views')
      const initial = d.items.find(i => i.name === d.start)
      const clean = { ...saved, ...avConditions({}), query: '' }
      return initial ? { ...clean, ...avLayout(initial.value), ...avConditions(initial.value.filters || {}), dirTouched: true } : clean
    }
    // Never transmit a task, a title, search text, condition values or the default preference.
    const avShare = s => JSON.stringify({ schema: 'kybernos.automations.layout/1', layout: avLayout(s) }, null, 2)
    const avImport = text => {
      if (text.length > 4096) return null
      try {
        const d = JSON.parse(text)
        if (d.schema === 'kybernos.automations.layout/1' && avValidLayout(d.layout)) return avLayout(d.layout)
      } catch (e) { /* invalid document */ }
      return null
    }
    const AvPanel = ({ kind, state: s, update, close, options, shown, total }) => {
      const views = kind === 'views'
      const [data, setData] = React.useState(() => avRead(kind))
      const [name, setName] = React.useState('')
      const [include, setInclude] = React.useState(false)
      const [start, setStart] = React.useState(false)
      const [error, setError] = React.useState('')
      const [share, setShare] = React.useState(null)
      const t = id => kbt('av.' + id)
      const fields = { name: kbt('kbui.name'), team: t('team'), active: t('active'), failed: t('failed'), favorite: t('favorite') }
      for (const id of avFields) fields[id] = kbt('tasks.col.' + id)
      const btn = (label, click, icon, cls = '') => h('button', { type: 'button', className: 'av-btn ' + cls, onClick: click, title: label, 'aria-label': label }, icon ? Icon(icon, 15) : label)
      const check = (label, value, set) => h('label', { className: 'av-check' }, h('input', { type: 'checkbox', checked: value, onChange: e => set(e.target.checked) }), label)
      const select = (label, values, value, set, text) => h('select', { 'aria-label': label, value, onChange: e => set(e.target.value) }, values.map(v => h('option', { key: v, value: v }, text(v))))
      const line = (...children) => h('div', { className: 'av-line' }, ...children)
      const head = label => h('strong', { className: 'av-head' }, label)
      const store = next => {
        try {
          localStorage.setItem('kybernos.bar.v2.automations.' + kind, JSON.stringify(next))
          setData(next); setError(''); setName(''); setStart(false); setInclude(false)
        } catch (e) { setError(kbt('tb.save.error')) }
      }
      const save = () => {
        const title = name.trim()
        if (!title || data.items.some(i => i.name === title)) return setError(t('unique'))
        const value = views ? avLayout(s) : avConditions(s)
        if (views && include) value.filters = avConditions(s)
        store({ start: views && start ? title : data.start, items: [{ name: title, value }, ...data.items] })
      }
      const load = v => {
        update(views ? { ...avLayout(v), ...(v.filters ? avConditions(v.filters) : {}) } : avConditions(v))
        close()
      }
      const order = avOrder(s)
      const setOrder = ([first, ...thenBy]) => update({ ...first, thenBy })
      const change = (a, i, v) => a.map((x, j) => i === j ? v : x)
      const remove = (a, i) => a.filter((_, j) => j !== i)
      if (kind === 'order') return h('div', { className: 'av-edit' }, head(kbt('tb.sort.by')),
        order.map(({ sort, dir }, i) => h('div', { key: i, className: 'av-line' }, String(i + 1),
          select(kbt('tb.sort.by'), avSorts, sort, id => {
            const other = order.findIndex(x => x.sort === id)
            if (other !== -1) order[other] = order[i]
            order[i] = { sort: id, dir: id === 'name' ? 'asc' : 'desc' }
            setOrder(order)
          }, id => id === 'name' ? fields.name : options.find(o => o.id === id).label),
          btn(dir === 'asc' ? '↑' : '↓', () => setOrder(change(order, i, { sort, dir: dir === 'asc' ? 'desc' : 'asc' })), null),
          i ? btn(kbt('tb.remove'), () => setOrder(remove(order, i)), 'x') : null)),
        order.length < avSorts.length ? btn(t('addSort'), () => setOrder([...order, { sort: avSorts.find(f => !order.some(x => x.sort === f)), dir: 'desc' }])) : null,
        h('small', null, t('priority')), btn(t('done'), close, null, 'av-primary'))
      const rules = s.rules || []
      const setRules = rows => update({ rules: rows.filter(g => g.rows.length) })
      const blank = field => ({ field, op: avOps[field][0], value: field === 'sessions' ? '0' : '' })
      const logic = (value, set) => select(t('logic'), ['and', 'or'], value || 'and', set, t)
      const filterEditor = () => h(React.Fragment, null,
        line(head(kbt('tb.filters') + ' · ' + shown + ' / ' + total), btn(kbt('tb.reset'), () => update(avConditions({})))),
        check(kbt('kbui.favorites.only'), !!s.fav, fav => update({ fav })),
        select(kbt('tb.filters'), ['all', 'active', 'attention'], s.types[0] || 'all', id => update({ types: id === 'all' ? [] : [id] }), id => kbt('tasks.filter.' + id)),
        rules.length ? h('small', null, t('also')) : null,
        rules.map((g, i) => {
          const edit = patch => setRules(change(rules, i, { ...g, ...patch }))
          return h('div', { key: i }, i ? logic(s.logic, value => update({ logic: value })) : null,
            h('div', { className: 'av-group' }, line(head(t('group') + ' ' + (i + 1)), g.rows.length > 1 ? logic(g.logic, value => edit({ logic: value })) : null),
              g.rows.map((r, j) => {
                const patch = v => edit({ rows: change(g.rows, j, v) })
                return h('div', { key: j, className: 'av-rule' },
                  select(t('field'), Object.keys(avOps), r.field, field => patch(blank(field)), id => fields[id]),
                  select(t('operator'), avOps[r.field], r.op, op => patch({ ...r, op }), id => id.length === 1 ? id : t(id)),
                  btn(kbt('tb.remove'), () => edit({ rows: remove(g.rows, j) }), 'x'),
                  !['yes', 'no'].includes(r.op) ? h('input', { 'aria-label': t('value'), type: r.field === 'sessions' ? 'number' : 'text', placeholder: t('value'), maxLength: 120, value: r.value, onChange: e => patch({ ...r, value: e.target.value.slice(0, 120) }) }) : null)
              }), g.rows.length < 10 ? btn(t('condition'), () => edit({ rows: [...g.rows, blank('name')] })) : null))
        }), rules.length < 8 ? btn(t('addGroup'), () => setRules([...rules, { logic: 'and', rows: [blank('name')] }])) : null)
      const hidden = s.hidden || []
      return h('div', { className: 'av-edit' },
        views ? h(React.Fragment, null, head(t('fields')), h('div', { className: 'av-fields' }, avFields.map(id => h('div', { key: id }, check(fields[id], !hidden.includes(id), on => update({ hidden: on ? hidden.filter(x => x !== id) : [...hidden, id] }))))),
          h('small', null, t('hint'))) : filterEditor(),
        head(kbt(views ? 'tb.views.saved' : 'tb.filters.saved')),
        data.items.map(item => h('div', { key: item.name, className: 'av-line' },
          btn(item.name + (item.value.filters ? ' · ' + kbt('tb.filters') : ''), () => load(item.value), null, 'av-name'),
          views ? btn(kbt('tb.default'), () => store({ ...data, start: item.name === data.start ? null : item.name }), 'star', item.name === data.start ? 'av-star' : '') : null,
          btn(kbt('tb.remove'), () => store({ items: data.items.filter(i => i !== item), start: data.start === item.name ? null : data.start }), 'x'))),
        h('input', { 'aria-label': kbt('kbui.name'), placeholder: kbt('kbui.name'), value: name, maxLength: 60, onChange: e => setName(e.target.value) }),
        views ? check(t('default'), start, setStart) : null,
        views ? check(t('include'), include, setInclude) : null,
        line(btn(kbt('kbui.save.now'), save, null, 'av-primary'), btn(t('done'), close)),
        views ? btn(t('share'), () => setShare(share === null ? avShare(s) : null)) : null,
        share !== null ? h(React.Fragment, null, h('small', null, t('safe')), h('textarea', { value: share, maxLength: 4096, 'aria-label': t('share'), onFocus: e => e.target.select(), onChange: e => setShare(e.target.value) }), btn(t('import'), () => {
          const layout = avImport(share)
          if (!layout) return setError(t('invalid'))
          setShare(null); setError(''); update(layout)
        })) : null,
        error ? h('small', { role: 'alert' }, error) : null)
    }
    const useToolbarState = (pageId, defaults) => {
      const storageKey = 'kybernos.toolbar.' + pageId
      const base = {
        query: '', sort: (defaults && typeof defaults.sort === 'string' && defaults.sort !== 'date') ? defaults.sort : 'modified',
        dir: 'desc', types: [], period: 'all', fav: false,
        viewMode: (defaults && (defaults.viewMode === 'list' || defaults.viewMode === 'columns' || defaults.viewMode === 'calendar' || defaults.viewMode === 'map')) ? defaults.viewMode : 'cards',
      }
      const saved = React.useMemo(() => {
        try {
          if (typeof localStorage === 'undefined' || localStorage === null) return null
          const raw = localStorage.getItem(storageKey)
          if (raw === null) return null
          return kbTbSanitize(JSON.parse(raw), [])
        } catch (e) { return null }
      }, [storageKey])
      const merged = Object.assign({}, base, saved || {})
      const pair = React.useState(() => defaults && defaults.initial ? defaults.initial(merged) : merged)
      const tbState = pair[0]
      const setTbState = pair[1]
      const update = React.useCallback((patch) => {
        setTbState((prev) => {
          const next = Object.assign({}, prev, patch)
          try {
            if (typeof localStorage !== 'undefined' && localStorage !== null) localStorage.setItem(storageKey, JSON.stringify(defaults && defaults.initial ? { viewMode: next.viewMode, sort: next.sort, dir: next.dir, dirTouched: next.dirTouched } : next))
          } catch (e) { /* quota ou mode privé */ }
          return next
        })
      }, [storageKey])
      return [tbState, update]
    }
    // Normalisation de recherche : minuscules + accents retirés (maquette norm()).
    const kbNorm = (x) => String(x === null || x === undefined ? '' : x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    // Composant KbToolbar v4 « épurée » (maquette v2 du 29/09 soir) : la barre
    // vit dans la rangée d'en-tête, À DROITE du bloc titre+sous-titre
    // (`.kb6-headrow`). Rangée : loupe GHOST ronde qui déplie la recherche en
    // pilule (× vide puis referme), étoile GHOST (favoris), groupe de vue en
    // pilule (cartes/liste/calendar via `views`), bouton sliders GHOST
    // (pastille orange si filtre de facette actif) ouvrant un menu
    // Filters (+compteurs, Clear) / Sort by / Sort direction. Puis trailing et
    // action primaire. Le contenu varie par page, le design et la position
    // (droite du titre) ne varient jamais.
    // Props :
    //   state {query,sort,dir,types,groups,period,fav,viewMode}, onUpdate(patch), onReset(),
    //   searchPlaceholder, sortOptions[{id,label}], facets{type:{options:[{id,label,count}]}, period:true},
    //   views:['cards','list','calendar','columns','map'], facets.type.label (the heading of the first facet, « Type » by default),
    //   facets.groups:[{id,label,options:[{id,label,count}]}] (one heading each, picks in state.groups: a row must match every group that has picks, and any pick inside a group), viewLabels:true (names beside the icons), hideSort:true (a view that is not an ordered
    //   list), total, shown, showFav:false, hideView:true, onAdd, addLabel, trailing,
    //   page:true (the bar has a row of its own under the header: the tools at the left, the search open, the actions at the right), viewSwitch and tools (a page's own view switch and
    //   buttons, where the bar draws its own: the saved views of a table)
    // Only the four catalogue pages opt in. Never persist search terms in presets.
    const KbBarPresets = ({ scope, kind, current, apply, close, valid }) => {
      const key = 'kybernos.bar.v2.' + scope + '.' + kind
      const [data, setData] = React.useState(() => {
        try {
          const parsed = JSON.parse(localStorage.getItem(key))
          if (parsed && Array.isArray(parsed.items) && parsed.items.every(i => i && typeof i.name === 'string' && valid(i.value))) return parsed
        } catch (e) { /* storage disabled */ }
        return { items: [], start: null }
      })
      const [name, setName] = React.useState('')
      const [error, setError] = React.useState(false)
      const store = next => {
        try { localStorage.setItem(key, JSON.stringify(next)); setData(next); setError(false); setName('') }
        catch (e) { setError(true) }
      }
      React.useEffect(() => {
        if (kind !== 'views' || !data.start) return
        const initial = data.items.find(i => i.name === data.start)
        if (initial) apply(initial.value, true)
      }, [key])
      const title = kbt(kind === 'views' ? 'tb.views.saved' : 'tb.filters.saved')
      return h('div', { className: 'kb-bar-presets' },
        h('div', { className: 'kb6-tb-pophead' }, title),
        data.items.map(item => h('div', { className: 'kb-catalog-line', key: item.name },
          h('button', { type: 'button', className: 'kb6-tb-popitem', onClick: () => { apply(item.value); close() } }, item.name),
          kind === 'views' ? h('button', { type: 'button', className: 'kb6-tb-ghost', title: kbt('tb.default'), 'aria-label': kbt('tb.default') + ': ' + item.name, 'aria-pressed': item.name === data.start, onClick: () => store({ ...data, start: item.name === data.start ? null : item.name }) }, Icon('star', 15)) : null,
          h('button', { type: 'button', className: 'kb6-tb-ghost', title: kbt('tb.remove'), 'aria-label': kbt('tb.remove') + ': ' + item.name, onClick: () => store({ items: data.items.filter(i => i !== item), start: data.start === item.name ? null : data.start }) }, Icon('x', 14)))),
        h('form', { className: 'kb-catalog-line', onSubmit: e => {
          e.preventDefault()
          if (!name.trim() || !valid(current)) return
          store({ ...data, items: [{ name: name.trim(), value: current }, ...data.items.filter(i => i.name !== name.trim())] })
        } }, h('input', { value: name, maxLength: 60, placeholder: kbt('kbui.name'), 'aria-label': title, onChange: e => setName(e.target.value) }),
        h('button', { type: 'submit', className: 'kb6-tb-ghost', disabled: !name.trim(), title: kbt('kbui.save.now'), 'aria-label': kbt('kbui.save.now') }, Icon('plus', 16))),
        error ? h('div', { role: 'alert' }, kbt('tb.save.error')) : null)
    }
    const KbToolbar = (props) => {
      const st = (props.state !== null && typeof props.state === 'object') ? props.state : {}
      const upd = typeof props.onUpdate === 'function' ? props.onUpdate : (() => {})
      const query = typeof st.query === 'string' ? st.query : ''
      const sort = typeof st.sort === 'string' ? st.sort : 'modified'
      const dir = st.dir === 'asc' ? 'asc' : 'desc'
      const types = Array.isArray(st.types) === true ? st.types : []
      const picks = (st.groups !== null && typeof st.groups === 'object') ? st.groups : {}
      const picked = (id) => (Array.isArray(picks[id]) === true ? picks[id] : [])
      const period = st.period === '7' || st.period === '30' ? st.period : 'all'
      const fav = st.fav === true
      // Certaines pages n'ont aucune notion de favori : leur étoile restait
      // cliquable et sans effet. `showFav: false` la retire. `hideView: true`
      // masque la section Vue du menu pour les pages qui n'ont qu'une mise en
      // page (Connecteurs) — le viewMode persisté y reste sans effet.
      const showFav = props.showFav !== false
      const hideView = props.hideView === true
      const viewMode = (st.viewMode === 'list' || st.viewMode === 'columns' || st.viewMode === 'calendar' || st.viewMode === 'map') ? st.viewMode : 'cards'
      // `hideSort`: a page whose views are not an ordered list (the Automations board) has no sort to offer.
      // `viewLabels`: the switch shows the name of each view beside its icon (a three-way choice is not guessed from icons).
      const hideSort = props.hideSort === true
      const viewLabels = props.viewLabels === true && !props.barScope
      const sortOptions = Array.isArray(props.sortOptions) === true ? props.sortOptions : []
      const facets = (props.facets !== null && typeof props.facets === 'object') ? props.facets : {}
      const menuPair = React.useState(null)
      const menu = menuPair[0]
      const setMenu = menuPair[1]
      const searchPair = React.useState(false)
      const searchOpen = searchPair[0]
      const setSearchOpen = searchPair[1]
      const page = props.page === true
      const pinned = page === true && kbNarrowPhone() !== true // the field stays open
      const searchShown = pinned === true || searchOpen === true || query.trim().length > 0
      const wrapRef = React.useRef(null)
      // The field is not displayed until the magnifier is pressed: once it is, it takes the focus, so typing goes into it.
      const searchInputRef = React.useRef(null)
      React.useEffect(() => {
        if (searchOpen !== true) return
        try { if (searchInputRef.current !== null) searchInputRef.current.focus() } catch (e) { /* no focus API: the person clicks the field */ }
      }, [searchOpen])
      React.useEffect(() => {
        if (menu === null) return undefined
        const onDown = (e) => {
          try {
            const el = wrapRef !== null ? wrapRef.current : null
            if (el !== null && el !== undefined && e !== null && typeof e.target.closest === 'function' && e.target.closest('.kb6-tb-mwrap') !== null) return
          } catch (e2) { /* cible exotique */ }
          setMenu(null)
        }
        const onKey = (e) => { if (e !== null && e.key === 'Escape') setMenu(null) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true) }
      }, [menu])
      // Le menu reste ouvert après un choix (maquette : on règle filtres ET tri
      // ET vue dans la même visite) ; il se ferme par clic extérieur ou Échap.
      const pickSort = (id) => { upd({ sort: id, dir: id === 'name' ? 'asc' : 'desc' }) }
      const toggleType = (id) => {
        const nx = types.indexOf(id) >= 0 ? types.filter((x) => x !== id) : types.concat([id])
        upd({ types: nx })
      }
      const togglePick = (group, id) => {
        const now = picked(group)
        const nx = Object.assign({}, picks, { [group]: now.indexOf(id) >= 0 ? now.filter((x) => x !== id) : now.concat([id]) })
        if (nx[group].length === 0) delete nx[group]
        upd({ groups: nx })
      }
      // A group stays while something is picked in it, even with no option left: the person must see what filters the page, and be able to take it off.
      const groups = (Array.isArray(facets.groups) === true ? facets.groups : []).filter((g) => (Array.isArray(g.options) === true && g.options.length > 0) || picked(g.id).length > 0)
      const hasTypeFacet = facets.type !== null && facets.type !== undefined && Array.isArray(facets.type.options) === true && facets.type.options.length > 0
      const showPeriod = facets.period === true
      // v2 de la maquette (29/09 soir) : le menu ne porte PLUS que Filtres et
      const showFilters = hasTypeFacet === true || showPeriod === true || groups.length > 0
      const filterCount = types.length + (period !== 'all' ? 1 : 0) + groups.reduce((n, g) => n + picked(g.id).length, 0)
      const filterActive = filterCount > 0
      const hasMenu = showFilters === true || (hideSort !== true && sortOptions.length > 0)
      const viewIds = (Array.isArray(props.views) === true && props.views.length > 0) ? props.views.filter((v) => v === 'cards' || v === 'list' || v === 'calendar' || v === 'columns' || v === 'map') : ['cards', 'list']
      const viewIcon = (id) => (id === 'cards' ? Icon('grid', 16) : (id === 'calendar' ? Icon('calendar', 16) : (id === 'columns' ? Icon('columns', 16) : (id === 'map' ? Icon('map', 16) : Icon('list', 16)))))
      const viewLabel = (id) => (id === 'cards' ? kbt('tb.view.cards') : (id === 'calendar' ? kbt('tb.view.calendar') : (id === 'columns' ? kbt('tb.view.columns') : (id === 'map' ? kbt('tb.view.map') : kbt('tb.view.list')))))
      const popItem = (key, label, on, onClick, extra) => h('button', { type: 'button', key: key, className: 'kb6-tb-popitem' + (on === true ? ' on' : ''), onClick: onClick, 'aria-pressed': on === true ? 'true' : 'false' },
        h('span', { className: 'kb6-tb-popcheck' }, on === true ? Icon('check', 13) : null),
        h('span', { className: 'kb6-tb-poplab' }, label),
        (extra !== null && extra !== undefined ? h('span', { className: 'kb6-tb-popcount' }, String(extra)) : null))
      const segBtn = (key, label, on, onClick) => h('button', { type: 'button', key: key, className: 'kb6-tb-seg' + (on === true ? ' on' : ''), onClick: onClick, 'aria-pressed': on === true ? 'true' : 'false' }, label)
      const menuKids = []
      if (showFilters === true) {
        menuKids.push(h('div', { key: 'fh', className: 'kb6-tb-pophead row' },
          h('span', null, kbt('tb.filters')),
          (filterCount > 0 ? h('button', { type: 'button', className: 'kb6-tb-reset', onClick: () => upd(groups.length > 0 ? { types: [], period: 'all', groups: {} } : { types: [], period: 'all' }) }, Icon('rotate-ccw', 11), kbt('tb.reset')) : null)))
        if (hasTypeFacet === true) {
          if (!props.barScope || facets.type.label) menuKids.push(h('div', { key: 'ftl', className: 'kb6-tb-facetlabel' }, typeof facets.type.label === 'string' && facets.type.label !== '' ? facets.type.label : kbt('tb.type')))
          for (const o of facets.type.options) menuKids.push(popItem(o.id, o.label, types.indexOf(o.id) >= 0, () => toggleType(o.id), o.count))
        }
        for (const g of groups) {
          const options = Array.isArray(g.options) === true ? g.options : []
          const gone = picked(g.id).filter((id) => options.some((o) => o.id === id) === false).map((id) => ({ id: id, label: id, count: 0 }))
          menuKids.push(h('div', { key: 'g:' + g.id, className: 'kb6-tb-facetlabel' }, g.label))
          for (const o of options.concat(gone)) menuKids.push(popItem('g:' + g.id + ':' + o.id, o.label, picked(g.id).indexOf(o.id) >= 0, () => togglePick(g.id, o.id), o.count))
        }
        if (showPeriod === true) {
          menuKids.push(h('div', { key: 'fpl', className: 'kb6-tb-facetlabel' }, kbt('tb.modified')))
          menuKids.push(h('div', { key: 'fpb', className: 'kb6-tb-segwrap' },
            segBtn('pa', kbt('tb.period.all'), period === 'all', () => { upd({ period: 'all' }) }),
            segBtn('p7', kbt('tb.period.7'), period === '7', () => { upd({ period: '7' }) }),
            segBtn('p30', kbt('tb.period.30'), period === '30', () => { upd({ period: '30' }) })))
        }
        menuKids.push(h('div', { key: 's1', className: 'kb6-tb-popsep' }))
      }
      if (!props.barScope && sortOptions.length > 0 && hideSort !== true) {
        menuKids.push(h('div', { key: 'sh', className: 'kb6-tb-pophead' }, kbt('tb.sort.by')))
        for (const o of sortOptions) menuKids.push(popItem('s:' + o.id, o.label, sort === o.id, () => pickSort(o.id)))
        menuKids.push(h('div', { key: 's2', className: 'kb6-tb-popsep' }))
      }
      if (!props.barScope && hideSort !== true) {
        menuKids.push(h('div', { key: 'dh', className: 'kb6-tb-pophead' }, kbt('kbui.sort') + ' \u2192'))
        menuKids.push(h('div', { key: 'db', className: 'kb6-tb-segwrap' },
          segBtn('da', kbt('tb.dir.asc'), dir === 'asc', () => { upd({ dir: 'asc' }) }),
          segBtn('dd', kbt('tb.dir.desc'), dir === 'desc', () => { upd({ dir: 'desc' }) })))
      }
      const viewButtons = (hideView === true ? null : h('div', { className: 'kb6-tb-viewgrp', role: 'group', 'aria-label': kbt('tb.view') },
              viewIds.map((id) => h('button', { type: 'button', key: id, className: 'kb6-tb-vbtn' + (viewMode === id ? ' on' : '') + (viewLabels === true ? ' lab' : ''), 'data-kb': 'view-' + id, 'aria-label': viewLabel(id), 'aria-pressed': viewMode === id ? 'true' : 'false', title: viewLabel(id), onClick: () => upd({ viewMode: id }) }, viewIcon(id), (viewLabels === true ? h('span', { className: 'kb6-tb-vlab' }, viewLabel(id)) : null)))))
      if (props.barScope) {
        const scope = props.barScope
        const close = () => setMenu(null)
        const glyph = path => h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: path }))
        const pilot = props.automationViews === true
        const control = (key, title, icon, text, children) => h('div', { className: 'kb6-tb-mwrap', 'data-kb': key },
          h('button', { type: 'button', className: 'kb-bar-trigger', title, 'aria-label': title, 'aria-expanded': menu === key, onClick: () => setMenu(menu === key ? null : key) }, icon, text),
          h('div', { className: 'kb6-tb-pop wide kb-bar-panel', hidden: menu !== key }, pilot ? (menu === key ? h(AvPanel, { kind: key === 'view-settings' ? 'views' : key === 'order-control' ? 'order' : 'filters', state: st, update: upd, options: sortOptions, close, shown: props.shown, total: props.total }) : null) : children))
        const presets = (kind, current, valid, apply) => h(KbBarPresets, { key: scope + kind, scope, kind, current, valid, apply, close })
        const currentSort = sortOptions.find(o => o.id === sort) || sortOptions[0]
        const sortLabel = currentSort && currentSort.id === 'name' ? kbt('kbui.name') : currentSort && currentSort.label
        const direction = kbt(dir === 'asc' ? 'tb.dir.desc' : 'tb.dir.asc')
        const count = filterCount + (showFav && fav ? 1 : 0) + (pilot ? (st.rules || []).reduce((n, g) => n + g.rows.filter(r => ['yes', 'no'].includes(r.op) || r.value.trim()).length, 0) : 0)
        // The bar of Products (kybernos-db/screens/smart.js): on the row of the title, how many are shown, then the views, the filter and the page's own action at the far right; on the row under it, the search at
        // the left and the order at the right. The pages only say what they list: a change here is a change on all of them.
        const total = Number.isFinite(props.total) ? props.total : null
        const shown = Number.isFinite(props.shown) ? props.shown : total
        return h(React.Fragment, null,
          total !== null ? h('span', { className: 'kb-bar-count' }, shown === total ? String(total) : kbe('{n} of {total}', '{n} sur {total}').replace('{n}', String(shown)).replace('{total}', String(total))) : null,
          h('div', { className: 'kb6-toolbar kb-bar kb-bar-top', 'data-kb': 'toolbar', 'data-bar': scope, ref: wrapRef },
            !hideView ? viewButtons : null,
            !hideView ? control('view-settings', kbt('tb.views.saved'), glyph('M6 4h12v16l-6-4-6 4z'), null,
              presets('views', { viewMode, sort, dir }, v => v && viewIds.includes(v.viewMode), (v, opening) => {
                const patch = { viewMode: v.viewMode }
                if (opening) Object.assign(patch, { query: '', types: [], fav: false })
                if (sortOptions.some(o => o.id === v.sort)) Object.assign(patch, { sort: v.sort, dir: v.dir === 'asc' ? 'asc' : 'desc' })
                upd(patch)
              })) : null,
            showFilters || showFav ? control('filter-control', kbt('tb.filters'), glyph('M3 6h18M6 12h12M10 18h4'), count ? h('b', null, String(count)) : null,
              [showFav ? popItem('fav', kbt('kbui.favorites.only'), fav, () => upd({ fav: !fav })) : null, ...menuKids,
                presets('filters', { types, fav }, v => v && Array.isArray(v.types) && v.types.every(t => typeof t === 'string'), v => { upd({ types: v.types, fav: showFav && v.fav === true }); close() })]) : null,
            props.trailing ? h('div', { className: 'kb6-tb-trailing' }, props.trailing) : null),
          h('div', { className: 'kb-bar kb-bar-line', 'data-kb': 'toolbar-line', 'data-bar': scope },
            h('label', { className: 'kb-bar-search' }, Icon('search', 16), h('input', { type: 'search', value: query, onChange: e => upd({ query: e.target.value }), placeholder: props.searchPlaceholder || kbt('tb.search.toggle') + '…', 'aria-label': props.searchPlaceholder || kbt('tb.search.toggle') })),
            !hideSort && currentSort ? h('div', { className: 'kb-bar-order' },
              control('order-control', kbt('tb.sort.by') + ': ' + sortLabel, h('span', null, sortLabel, pilot && st.thenBy && st.thenBy.length ? ' +' + st.thenBy.length : ''), [h('i', { key: 'o', className: 'kb-bar-lines' }, glyph('M4 6h16M4 12h11M4 18h6')), h('i', { key: 'c' }, glyph('m7 10 5 5 5-5'))],
                sortOptions.map(o => popItem(o.id, o.label, o.id === sort, () => { pickSort(o.id); close() }))),
              h('button', { type: 'button', className: 'kb-bar-trigger', 'data-kb': 'direction', title: direction, 'aria-label': direction, onClick: () => upd({ dir: dir === 'asc' ? 'desc' : 'asc' }) }, glyph(dir === 'asc' ? 'M12 20V4m-7 7 7-7 7 7' : 'M12 4v16m-7-7 7 7 7-7'))) : null))
      }
      return h('div', { className: 'kb6-toolbar' + (page === true ? ' page' : ''), 'data-kb': 'toolbar', ref: wrapRef },
        h('div', { className: 'kb6-tb-row' },
          h('div', { className: 'kb6-tb-tools' },
            // On a phone the magnifier stays where it is while the search is open (pressed look, the field on a row of its own below the controls), so the controls never move; it then closes the search, or puts the cursor back in the field when something is typed.
            (searchShown === false || kbNarrowPhone() === true ? h('button', { type: 'button', 'data-kb': 'toggle-search', className: 'kb6-tb-ghost' + (searchShown === true ? ' open' : ''), title: kbt('tb.search.toggle'), 'aria-label': kbt('tb.search.toggle'), 'aria-expanded': searchShown === true ? 'true' : 'false', onClick: () => { if (searchShown !== true) setSearchOpen(true); else if (query.trim().length > 0) { try { if (searchInputRef.current !== null) searchInputRef.current.focus() } catch (e) { /* no focus API */ } } else setSearchOpen(false) } }, Icon('search', 17)) : null),
            h('div', { className: 'kb6-search kb6-search-inline kb6-tb-search' + (searchShown === true ? '' : ' closed'), role: 'search' },
              Icon('search', 14),
              h('input', { ref: searchInputRef, type: 'search', value: query, onChange: (e) => upd({ query: e.target.value }), placeholder: props.searchPlaceholder || 'Search\u2026', 'aria-label': props.searchPlaceholder || 'Search' }),
              (searchShown === true && (pinned !== true || query.length > 0) ? h('button', { type: 'button', className: 'kb6-tb-clear', 'aria-label': query.length > 0 ? kbt('tb.clear.search') : kbt('tb.search.toggle'), title: query.length > 0 ? kbt('tb.clear.search') : kbt('tb.search.toggle'), onClick: () => { if (query.length > 0) upd({ query: '' }); else setSearchOpen(false) } }, Icon('x', 12)) : null)),
            (showFav === true ? h('button', { type: 'button', 'data-kb': 'toggle-favorites', className: 'kb6-tb-ghost' + (fav === true ? ' on' : ''), title: fav === true ? kbt('kbui.showall') : kbt('kbui.favorites.only'), 'aria-label': kbt('kbui.toggle.favorites'), 'aria-pressed': fav === true ? 'true' : 'false', onClick: () => upd({ fav: !(fav === true) }) }, Icon('star', 17)) : null),
            props.viewSwitch || null,
            viewButtons,
            (hasMenu === true ? h('div', { className: 'kb6-tb-mwrap', 'data-kb': 'order-control' },
              h('button', { type: 'button', className: 'kb6-tb-ghost' + (menu === 'main' ? ' open' : ''), 'aria-label': kbt('tb.menu.aria'), title: kbt('tb.menu.aria'), 'aria-expanded': menu === 'main' ? 'true' : 'false', 'aria-haspopup': 'menu', onClick: () => setMenu(menu === 'main' ? null : 'main') },
                Icon('sliders-horizontal', 17),
                (filterActive === true ? h('span', { className: 'kb6-tb-dot' }) : null)),
              (menu === 'main' ? h('div', { className: 'kb6-tb-pop wide' + (groups.length > 0 ? ' groups' : ''), role: 'menu' }, menuKids) : null)) : null),
            props.tools || null),
          (props.trailing !== null && props.trailing !== undefined ? h('div', { className: 'kb6-tb-trailing' }, props.trailing) : null),
          (typeof props.onAdd === 'function' ? h('button', { type: 'button', className: 'kb8-primary kb6-tb-add', onClick: props.onAdd }, Icon('plus', 14), props.addLabel || ('+ ' + kbt('kbui.new'))) : null)))
    }
    // ── Page header template: the help and the primary action
    // One implementation for every page: the « ? How it works » pill sits in
    // `.kb6-titlerow`, next to the title, and is the same pill the Suite draws on the
    // other pages (window.__KB_HELP__.Help, class kbhp-btn): one form, one label.
    // The primary action goes in the `trailing` of KbToolbar. No page reinvents either.
    // `title` is the tooltip (what the panel it opens is about); the visible words are the label.
    const KbHelpButton = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const label = p.title === undefined ? kbt('kbui.helpdocs') : p.title
      return h('button', {
        type: 'button',
        className: 'kb6-helpbtn' + (p.open === true ? ' on' : ''),
        'data-kb': p.dataKb === undefined ? 'page-help' : p.dataKb,
        title: label,
        'aria-label': kbt('kbui.howitworks'),
        'aria-expanded': p.open === true ? 'true' : 'false',
        onClick: typeof p.onClick === 'function' ? p.onClick : (() => {}),
      }, h('span', { className: 'kb6-helpq', 'aria-hidden': 'true' }, Icon('info', 18)))
    }
    // The same pill for a page card of this bundle (help.json `pages`): the Suite draws it; nothing when the Suite is not there or the card is not (A5-19).
    // `lead` is the page's own description and `title` its name: the card shows the description first, and the page no longer draws it under its title.
    const kbPagePill = (page, lead, title) => { try { return typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-plugin', page: page, lead: lead, title: title }) : null } catch (e) { return null } }
    // The phone layer's own condition (the one of kybernos-mobile/mobile.css): what only a phone needs is drawn only there.
    // The width at which the phone layer's page rules apply (600 px): the toolbar keeps its magnifier there.
    const kbNarrowPhone = () => { try { return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 600px)').matches === true } catch (e) { return false } }
    const kbOnPhone = () => { try { return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse)').matches === true } catch (e) { return false } }
    // The head of a Settings page: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there.
    const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
    // Where the help cannot be drawn (no Suite), the description stays under the title, as it always was.
    const kbSubFallback = (cls, text, tag, key) => { try { return typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? null : h(tag === undefined ? 'p' : tag, { key: key, className: cls }, text) } catch (e) { return h(tag === undefined ? 'p' : tag, { key: key, className: cls }, text) } }
    // Menu « Nouveau Kyber » (le bouton et ses quatre entrées) : défini ici pour
    // que l'action primaire de la page Kybers vive en `trailing` de la barre,
    // comme « Create with AI » des Livrables.
    const KbNewKyberMenu = (props) => {
      const p = (props !== null && props !== undefined) ? props : {}
      const item = (key, icon, title, sub, onClick, soon) => h('button', {
        type: 'button', key: key, className: 'kb8-newmenu-item' + (soon === true ? ' soon' : ''),
        disabled: soon === true, title: soon === true ? kbt('kbui.comingsoon') : title,
        onClick: onClick === undefined || onClick === null ? (() => {}) : onClick,
      },
        Icon(icon, 16),
        h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, textAlign: 'left' } },
          h('span', { style: { fontSize: '14px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, title),
          h('span', { className: 'kb8-parent' }, sub)),
        (soon === true ? h('span', { className: 'kb8-soon' }, kbt('kbat.soon')) : null))
      const call = (fn) => { if (typeof p.onClose === 'function') p.onClose(); if (typeof fn === 'function') fn() }
      return h('div', { className: 'kb8-newmenu-wrap' },
        h('button', { type: 'button', className: 'kb8-primary', 'data-kb': 'new-kyber', onClick: () => { if (typeof p.onToggle === 'function') p.onToggle() } }, Icon('plus', 16), kbt('kbui.create'), Icon('chevronDown', 14)),
        (p.open === true ? h('div', { className: 'kb8-newmenu', onClick: (e) => e.stopPropagation() },
          item('chat', 'sparkles', kbt('kbui.create.kyber'), kbt('kbui.guidedchat'), () => call(p.onGuided)),
          h('button', { type: 'button', key: 'spokes', className: 'kb8-newmenu-item', 'data-kb': 'new-spokesperson', onClick: () => call(p.onSpokes) },
            Icon('phone', 16),
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, textAlign: 'left' } },
              h('span', { style: { fontSize: '14px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, kbe('A spokesperson', 'Un porte-parole')),
              h('span', { className: 'kb8-parent' }, kbe('Answers your clients on the phone and your website. See how it will be set.', 'Répond à tes clients au téléphone et sur ton site. Vois comment il se réglera.'))),
            h('span', { className: 'kb8-soon' }, kbe('Preview', 'Aperçu'))),
          item('market', 'store', kbt('kbui.hire.kyber'), kbt('kbui.kybers.built'), () => call(p.onMarket))) : null))
    }
    const KbPager = (props) => (props.pages <= 1 ? null : h('div', { className: 'kb6-pager' },
      h('button', { type: 'button', className: 'kb6-pgbtn', 'aria-label': kbe('Previous page', 'Page précédente'), title: kbe('Previous page', 'Page précédente'), disabled: props.page <= 0, onClick: () => props.setPage(props.page - 1) }, '‹'),
      h('span', { className: 'kb6-pglabel' }, kbt('kbui.page') + (props.page + 1) + '/' + props.pages),
      h('button', { type: 'button', className: 'kb6-pgbtn', 'aria-label': kbe('Next page', 'Page suivante'), title: kbe('Next page', 'Page suivante'), disabled: props.page >= props.pages - 1, onClick: () => props.setPage(props.page + 1) }, '›')))
    // <kb-empty-state>
    // An empty list teaches (UX audit 2026-10-20): a small drawing, what lives here, and the way to add the first one.
    // Pure: `o` = { kb, title, text?, action?: { act, label, run } }.
    const KbEmptyState = (o) => h('div', { className: 'kb9-emptyx', 'data-kb': o.kb === undefined ? 'empty-state' : o.kb },
      h('svg', { className: 'kb9-emptyx-art', viewBox: '0 0 84 62', 'aria-hidden': 'true' },
        h('rect', { className: 'f', x: 10, y: 14, width: 46, height: 38, rx: 6 }),
        h('rect', { className: 'l', x: 22, y: 8, width: 46, height: 38, rx: 6 }),
        h('path', { className: 'l', d: 'M32 20h26M32 28h18M32 36h22' }),
        h('circle', { className: 'a', cx: 66, cy: 46, r: 11 }),
        h('path', { className: 'p', d: 'M66 41v10M61 46h10' })),
      h('div', { className: 'kb9-emptyx-t' }, o.title),
      (typeof o.text === 'string' && o.text.length > 0 ? h('p', { className: 'kb9-emptyx-p' }, o.text) : null),
      (o.action !== undefined && o.action !== null ? h('button', { type: 'button', className: 'kb8-primary kb9-emptyx-b', 'data-act': o.action.act, onClick: o.action.run }, o.action.label) : null))
    // </kb-empty-state>
    const KybersPanel = (p0) => {
      const compact = p0 !== null && p0 !== undefined && p0.compact === true;
      const s = useStore();
      React.useEffect(() => { if (state.data === null && state.loading === false) load(); }, []);
      const data = s.data;
      const items = [];
      if (data !== null && data !== undefined) {
        for (const root of data.roots || []) {
          for (const k of root.kybers || []) items.push({ rootId: root.id, kyber: k });
        }
      }
      const q = typeof s.pq === 'string' ? s.pq.toLowerCase() : '';
      const chip = typeof s.pchip === 'string' ? s.pchip : 'all';
      const favs = (s.pfavs !== null && s.pfavs !== undefined && typeof s.pfavs === 'object') ? s.pfavs : {};
      const kinds = [];
      for (const it of items) {
        const kd = String(it.kyber.topology || 'other');
        if (kinds.indexOf(kd) < 0) kinds.push(kd);
      }
      const match = (it) => {
        const key = it.rootId + '/' + it.kyber.id;
        if (chip === 'favs' && favs[key] !== true) return false;
        if (chip !== 'all' && chip !== 'favs' && String(it.kyber.topology || 'other') !== chip) return false;
        if (q !== '') {
          const hay = (it.kyber.id + ' ' + (it.kyber.mission || '')).toLowerCase();
          if (hay.indexOf(q) < 0) return false;
        }
        return true;
      };
      const shown = items.filter(match);
      const pins = (s.ppins !== null && s.ppins !== undefined && typeof s.ppins === 'object') ? s.ppins : {};
      shown.sort((a, b) => ((pins[a.rootId + '/' + a.kyber.id] === true ? 0 : 1) - (pins[b.rootId + '/' + b.kyber.id] === true ? 0 : 1)));
      const vp = usePagedView(shown.length, 9)
      const pageShown = (vp.mode === 'cards') ? vp.slice(shown) : shown
      const kids = [];
      for (const it of pageShown) {
        const k = it.kyber;
        const key = it.rootId + '/' + k.id;
        const initials = String(k.id).slice(0, 2).toUpperCase();
        let hue = 0;
        for (const ch of String(k.id)) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
        const ui = (k.ui !== null && k.ui !== undefined) ? k.ui : {};
        const dname = (typeof ui.name === 'string' && ui.name.length > 0) ? ui.name : k.id;
        const avBg = (typeof ui.color === 'string' && ui.color.length > 0) ? ui.color : 'hsl(' + hue + ',42%,40%)';
        const avTxt = (typeof ui.icon === 'string' && ui.icon.length > 0) ? ui.icon : initials;
        const open = s.expanded !== null && s.expanded !== undefined && s.expanded[key] === true;
        const sid = sessionForKyber(it.rootId, k);
        const roles = k.roles || [];
        let okCount = 0;
        for (const r of roles) { if (r.probeOk === true) okCount += 1 }
        const roleRows = [];
        if (open === true) {
          for (const r of roles) {
            roleRows.push(h('div', { className: 'kbg-role', key: 'r' + r.id },
              h('span', { className: 'kbg-roleid' }, r.id),
              h('span', { className: 'kbg-rolenote' }, (r.provider || '?') + ' / ' + (r.model || '?')),
              h('span', { className: 'kbg-roleok' + (r.probeOk === true ? ' ok' : '') }, r.probeOk === true ? kbe('probe OK') : (r.declared === false ? kbt('ui.notdeclared') : kbt('ui.notprobed')))));
          }
        }
        const budgetPill = (k.budget !== null && k.budget !== undefined && typeof k.budget.total === 'number' ? h('span', { className: 'kbg-pill' }, kbt('ui.budget.pill').replace('{amount}', fmtEur(k.budget.total, k.budget.currency))) : null);
        const openTeam = () => { set({ view: 'teaminfo', detailPath: k.file, detailRoot: it.rootId }); try { if (layoutSvc !== undefined && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function') layoutSvc.selectPanel('kybers') } catch (e) { } }
        // Recette 2026-12-12 (U-40): the card opens the team, so the keyboard and a screen reader reach it too (the inner buttons stop their own clicks).
        const onCardKey = (ev) => { if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openTeam() } }
        kids.push(h('div', { className: 'kbg-card', key: key, role: 'button', tabIndex: 0, 'aria-label': dname, onKeyDown: onCardKey, onClick: openTeam, title: kbt('ui.showteam'), style: { cursor: 'pointer' } },
          h('div', { className: 'kbg-cardhead', title: kbt('ui.viewedit'), style: { cursor: 'pointer' } },
                        h('div', { className: 'kbg-avatar', style: { background: avBg } }, avTxt),
            h('div', { className: 'kbg-cardheadtxt' },
              h('div', { className: 'kbg-kname' }, dname),
              h('div', { className: 'kbg-kmeta' }, String(k.topology || kbe('team')).toUpperCase() + ' · ' + roles.length + kbt('kbui.frag.agents') + k.id))),
          h('div', { className: 'kbg-desc' }, k.mission || (kbt('ui.team.word') + (k.topology || '') + ' de ' + roles.length + kbt('ui.roles.count'))),
          h('div', { className: 'kbg-stats' },
            budgetPill,
            h('span', { className: 'kbg-pill' }, okCount + '/' + roles.length + kbt('ui.probedok')),
            h('button', { type: 'button', className: 'kbg-fav' + (favs[key] === true ? ' on' : ''), title: kbt('kbui.favori'), 'aria-label': kbt('kbui.favori'), 'aria-pressed': favs[key] === true ? 'true' : 'false', onClick: (e2) => { e2.stopPropagation(); const next = Object.assign({}, favs); if (next[key] === true) delete next[key]; else next[key] = true; set({ pfavs: next }) } }, favs[key] === true ? '★' : '☆'),
            h('button', { type: 'button', className: 'kbg-pin' + (pins[key] === true ? ' on' : ''), title: pins[key] === true ? kbt('ui.unpin') : kbt('ui.pin'), 'aria-label': pins[key] === true ? kbt('ui.unpin') : kbt('ui.pin'), 'aria-pressed': pins[key] === true ? 'true' : 'false', onClick: (e2) => { e2.stopPropagation(); const next = Object.assign({}, pins); if (next[key] === true) delete next[key]; else next[key] = true; set({ ppins: next }) } }, '📌')),
          (open === true ? h('div', { className: 'kbg-roles' }, roleRows) : null),
          h('div', { className: 'kbg-cta' },
            h('button', { type: 'button', className: 'kbg-open', onClick: (e2) => { e2.stopPropagation(); const next = Object.assign({}, s.expanded); next[key] = !open; set({ expanded: next }) } }, open ? kbt('ui.hideroles') : kbt('ui.showroles')),
            (sid !== null ? h('button', { type: 'button', className: 'kbg-talk', onClick: (e2) => { e2.stopPropagation(); try { if (sessionsSvc !== undefined && sessionsSvc !== null && typeof sessionsSvc.open === 'function') sessionsSvc.open(sid) } catch (e) { /* session inconnue */ } } }, kbt('ui.opensession.verb')) : null))));
      }
      const chipLabel = (c) => (c === 'all' ? kbe('All', 'Tous') : (c === 'favs' ? kbe('Favourites') : (c === 'other' ? kbe('other') : c)));
      const chips = ['all', 'favs'].concat(kinds);
      return h('div', { className: 'kbg-root' },
        (compact !== true ? h('div', { className: 'kbg-head' },
          h('div', { className: 'kbg-title' }, kbt('kbui.kybers')),
          h('div', { className: 'kbg-sub' }, kbt('ui.panel.sub'))) : null),
        h('div', { className: 'kbg-search' },
          h('input', { type: 'search', placeholder: kbe('Search an AI Agent Team…'), value: s.pq || '', onChange: (e) => set({ pq: e.target.value }) })),
        h('div', { className: 'kbg-chipsrow' },
          h('div', { className: 'kbg-chips' },
            chips.map((c) => h('button', { type: 'button', key: 'c' + c, className: 'kbg-chip' + (chip === c ? ' kbg-chip-on' : ''), onClick: () => set({ pchip: c }) }, chipLabel(c)))),
          h(KbViewCtl, { mode: vp.mode, setMode: vp.setMode })),
        (vp.mode === 'list'
          ? h('div', { className: 'kb6-lrows' }, pageShown.map((it) => {
              const k = it.kyber
              const key2 = it.rootId + '/' + k.id
              const ui2 = (k.ui !== null && k.ui !== undefined) ? k.ui : {}
              const dn = (typeof ui2.name === 'string' && ui2.name.length > 0) ? ui2.name : k.id
              const roles2 = k.roles || []
              let ok2 = 0
              for (const r of roles2) { if (r.probeOk === true) ok2 += 1 }
              const openRow = () => set({ view: 'teaminfo', detailPath: k.file, detailRoot: it.rootId })
              return h('div', { className: 'kb6-lrow', key: 'lr' + key2, role: 'button', tabIndex: 0, 'aria-label': dn, onKeyDown: (ev) => { if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openRow() } }, onClick: openRow },
                h('div', { className: 'kbg-avatar', style: { width: 26, height: 26, fontSize: 10 } }, (typeof ui2.icon === 'string' && ui2.icon.length > 0) ? ui2.icon : String(k.id).slice(0, 2).toUpperCase()),
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('div', { className: 'kb6-lrowname' }, dn),
                  h('div', { className: 'kb6-lrowsub' }, String(k.topology || kbe('team')).toUpperCase() + ' · ' + roles2.length + kbt('kbui.frag.agents2') + k.id)),
                h('span', { className: 'kbg-pill' }, ok2 + '/' + roles2.length + ' OK'),
                h('button', { type: 'button', className: 'kbg-fav' + (favs[key2] === true ? ' on' : ''), title: kbt('kbui.favori'), 'aria-label': kbt('kbui.favori'), 'aria-pressed': favs[key2] === true ? 'true' : 'false', onClick: (e2) => { e2.stopPropagation(); const next = Object.assign({}, favs); if (next[key2] === true) delete next[key2]; else next[key2] = true; set({ pfavs: next }) } }, favs[key2] === true ? '★' : '☆'),
                h('button', { type: 'button', className: 'kbg-pin' + (pins[key2] === true ? ' on' : ''), title: pins[key2] === true ? kbt('ui.unpin') : kbt('ui.pin'), 'aria-label': pins[key2] === true ? kbt('ui.unpin') : kbt('ui.pin'), 'aria-pressed': pins[key2] === true ? 'true' : 'false', onClick: (e2) => { e2.stopPropagation(); const next = Object.assign({}, pins); if (next[key2] === true) delete next[key2]; else next[key2] = true; set({ ppins: next }) } }, '📌'))
            }))
          : null),
        (vp.mode === 'cards' ? h('div', { className: 'kbg-grid' },
          kids) : null),
        h(KbPager, { page: vp.page, setPage: vp.setPage, pages: vp.pages }),
        (vp.mode === 'cards' ? h('div', { className: 'kbg-add', key: 'add' },
            h('div', { className: 'kbg-addplus' }, '+'),
            h('div', { className: 'kbg-addtitle' }, kbt('ui.addkyber')),
            h('div', { className: 'kbg-adddesc' }, kbt('ui.readonly'))) : null),
        (s.loading === true && data === null ? h('div', { className: 'kbg-note' }, kbe('Reading the team files…')) : null),
        (s.error !== null ? h('div', { className: 'kbg-err' }, kbt('kbui.error') + s.error) : null),
        (data !== null && data !== undefined && data.pricing !== null && data.pricing !== undefined && typeof data.pricing.fetchedAt === 'string' ? h('div', { className: 'kbg-note' }, kbt('ui.ratesrefreshed') + data.pricing.fetchedAt) : null));
    };
    const KybersTeamInfo = (props) => {
      const s = useStore()
      React.useEffect(() => { if (state.data === null && state.loading === false) load() }, [])
      // The hooks come before the early return below: when the team is not found, or found again, the component keeps the same hooks (React error #300 / #310).
      const livePair = React.useState({ state: 'init', members: null })
      const live = livePair[0]
      const setLive = livePair[1]
      React.useEffect(() => {
        let dead = false
        const run = async () => {
          try {
            const remote = (ctx !== null && ctx !== undefined && ctx.remote !== null && ctx.remote !== undefined && ctx.remote.agentTeams !== null && ctx.remote.agentTeams !== undefined) ? ctx.remote : null
            if (remote === null) { if (dead === false) setLive({ state: 'absent' }); return }
            const sessionsSvc2 = ctx.get('sessions')
            let sid2 = null
            if (sessionsSvc2 !== null && sessionsSvc2 !== undefined) { try { sid2 = sessionsSvc2.list.getSnapshot().current } catch (e2) { sid2 = null } }
            if (sid2 === null || sid2 === undefined) { if (dead === false) setLive({ state: 'absent' }); return }
            const view = await remote.agentTeams.view(kbLeadSessionId(String(sid2)))
            if (dead === false) setLive({ state: 'ok', members: kbRosterOf(view) })
          } catch (e) { if (dead === false) setLive({ state: 'absent' }) }
        }
        run()
        return () => { dead = true }
      }, [])
      const data = s.data
      let kyber = null
      if (data !== null && data !== undefined && typeof s.detailPath === 'string') {
        for (const root of data.roots || []) {
          for (const k of root.kybers || []) { if (k.file === s.detailPath) { kyber = k; break } }
          if (kyber !== null) break
        }
      }
      if (kyber === null) return h('div', { className: 'kbg-root' },
        h('button', { type: 'button', className: 'kbg-back', onClick: () => set({ view: 'gallery' }) }, '← ' + kbt('kbui.team.backall')),
        h('div', { className: 'kbg-empty' }, kbt('ui.teamnotfound')))
      const ui = (kyber.ui !== null && kyber.ui !== undefined) ? kyber.ui : {}
      const dname = (typeof ui.name === 'string' && ui.name.length > 0) ? ui.name : kyber.id
      const roles = kyber.roles || []
      let okCount = 0
      for (const r of roles) { if (r.probeOk === true) okCount += 1 }
      const b = (kyber.budget !== null && kyber.budget !== undefined) ? kyber.budget : {}
      const budgetTxt = (typeof b.total === 'number') ? fmtEur(b.total, b.currency) : null
      const stages = (kyber.stages || []).map((st) => st.id).join(', ')
      const sid = sessionForKyber(null, kyber)
      return h('div', { className: 'kbg-root' },
        h('button', { type: 'button', className: 'kbg-back', onClick: () => set({ view: 'gallery' }) }, '← ' + kbt('kbui.team.backall')),
        h('div', { className: 'kb6-tinfo' },
          h('div', { className: 'kb6-tinfohead' },
            h('div', { className: 'kbg-avatar', style: { background: (typeof ui.color === 'string' && ui.color.length > 0) ? ui.color : '#6b7280', color: kbOnColor((typeof ui.color === 'string' && ui.color.length > 0) ? ui.color : '#6b7280') } }, (typeof ui.icon === 'string' && ui.icon.length > 0) ? ui.icon : String(kyber.id).slice(0, 2).toUpperCase()),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'kb6-tinfoname' }, dname),
              h('div', { className: 'kbg-kmeta' }, String(kyber.topology || kbe('team')).toUpperCase() + ' · ' + roles.length + kbt('kbui.frag.agents') + kyber.id))),
          (kyber.mission ? h('div', { className: 'kb6-tinfomission' }, kyber.mission) : null),
          h('div', { className: 'kb6-tinfostats' },
            (budgetTxt !== null ? h('span', { className: 'kbg-pill' }, 'budget ' + budgetTxt) : null),
            h('span', { className: 'kbg-pill' }, okCount + '/' + roles.length + kbt('ui.probedok')),
            (typeof b.deadline === 'string' && b.deadline !== '' ? h('span', { className: 'kbg-pill' }, kbt('kbui.team.due') + b.deadline) : null)),
          (roles.length > 0 ? h('div', { className: 'kb6-tinforoles' },
            roles.map((r, i) => h('div', { className: 'kbg-role', key: 'r' + i },
              h('span', { className: 'kbg-roleid' }, r.id || '—'),
              h('span', { className: 'kbg-rolenote' }, (r.provider || '?') + ' / ' + (r.model || '?')),
              h('span', { className: 'kbg-roleok' + (r.probeOk === true ? ' ok' : '') }, r.probeOk === true ? kbe('probe OK') : (r.declared === false ? kbt('ui.notdeclared') : kbt('ui.notprobed')))))) : null),
          (live.state === 'ok' && live.members !== null && live.members.length > 0 ? h('div', { className: 'kb6-tinfosec' },
            h('div', { className: 'kb6-tinfolabel' }, kbt('ui.liveteam.head')),
            live.members.map((m, i) => h('div', { className: 'kbg-docrow', key: 'tm' + i },
              h('span', { className: 'kbg-docico' }, m.role === 'lead' ? Icon('star', 13) : Icon('bot', 13)),
              h('div', { style: { minWidth: 0 } },
                h('div', { className: 'kbg-docname' }, m.name || '—'),
                h('div', { className: 'kbg-dockey' }, m.model || '')),
              h('span', { className: 'kbg-pill' }, m.status || '?')))) : null),
          (stages !== '' ? h('div', { className: 'kbg-note' }, kbt('ui.steps.colon') + stages) : null),
          h('div', { className: 'kb6-tinfoactions' },
            (sid !== null ? h('button', { type: 'button', className: 'kbg-talk', onClick: () => { try { if (sessionsSvc !== undefined && sessionsSvc !== null && typeof sessionsSvc.open === 'function') sessionsSvc.open(sid) } catch (e2) { /* session inconnue */ } } }, kbt('kbui.discuter')) : null))))
    }
    // ── Fiche « Partager » — un popover ancré, une implémentation, trois surfaces ─
    // Workspaces (kind 'workspace' → variante PROJET), Livrables ('deliverable')
    // et Kybers ('kyber') → variante FICHIER. Le niveau d'accès choisi vit dans
    // `.kyber-shares.json` (route /kybernos/share, vérité LOCALE) ; ce qui est
    // CONFIRMÉ par le Cloud est lu à l'ouverture et badgé « Synchronisé » :
    //  - livrable → Accès public : réel (push artefact + audience 'link', puis
    //    révocation au retour Privé), relu au chargement (GET shares) ;
    //  - Accès équipe (livrable, kyber, projet) : l'API ne distingue pas équipe /
    //    privé (push.workspace_id n'est qu'une provenance) → rôle enregistré
    //    localement, badge « Local » — jamais présenté comme appliqué ;
    //  - kyber / projet → Accès public : aucune route → ligne désactivée « Bientôt » ;
    //  - membres du projet : routes /kybernos-cloud/members* ; une route absente
    //    (host non redémarré) ou refusée rend « indisponible » sans casser la fiche.
    // Le TYPE d'espace (perso / équipe) vient de /kybernos-cloud/status : le
    // PREMIER espace est le perso créé à la connexion.
    // Portail dans body : l'overlay doit échapper aux transforms des pages
    // (un ancêtre transformé re-ancrerait le position:fixed). react-dom est
    // résolu ICI (requirable) — il n'existe pas comme symbole de portée.
    const kbPortalDe = (el) => {
      if (typeof document === 'undefined' || document.body === null || document.body === undefined) return el
      try {
        const dom = require('react-dom')
        if (dom !== null && dom !== undefined && typeof dom.createPortal === 'function') return dom.createPortal(el, document.body)
      } catch (e) { /* react-dom non requirable : rendu embarqué */ }
      return el
    }
    // Ancre d'un bouton : un rectangle figé au clic (le bouton peut disparaître,
    // p. ex. l'entrée d'un menu qui se referme).
    const kbAncreDe = (el) => {
      try {
        if (el === null || el === undefined || typeof el.getBoundingClientRect !== 'function') return null
        const r = el.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) return null
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      } catch (e) { return null }
    }
    const kbSpJson = (r) => r.json().catch(() => null)
    const kbSpPost = (url, corps) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) })
    // The origin THIS page is served from: the host that serves a shared file locally (`/kybernos/s/<token>`).
    const origineKb = () => {
      try { return String(window.location.origin).replace(/\/+$/, '') } catch (e) { return '' }
    }
    const KbShareDialog = (p0) => {
      const item = p0.item
      const onClose = p0.onClose
      const projet = item.kind === 'workspace'
      const livrable = item.kind === 'deliverable'
      const T = (cle, vars) => {
        let s = kbt(cle)
        if (vars !== undefined) for (const n of Object.keys(vars)) s = s.split('{' + n + '}').join(String(vars[n]))
        return s
      }
      const accPair = React.useState({ access: 'me', role: 'view' })
      const acc = accPair[0]
      const setAcc = accPair[1]
      const cloudPair = React.useState(null)
      const cloud = cloudPair[0]
      const setCloud = cloudPair[1]
      const srvPair = React.useState({ state: 'idle', share: null, artId: null, error: null })
      const srv = srvPair[0]
      const setSrv = srvPair[1]
      const memPair = React.useState({ state: 'idle', list: [], error: null })
      const mem = memPair[0]
      const setMem = memPair[1]
      const notePair = React.useState(null)
      const note = notePair[0]
      const setNote = notePair[1]
      const busyPair = React.useState(false)
      const busy = busyPair[0]
      const setBusy = busyPair[1]
      const infoPair = React.useState(null)
      const info = infoPair[0]
      const setInfo = infoPair[1]
      const tickPair = React.useState(0)
      const setTick = tickPair[1]
      // Recette SH-06: what the server saw in the file before making its public link. `alerte` stops the link (a key, a token) until the person
      // says « Share anyway »; `vus` is what the public page shows once it is made (an e-mail address, or what was acknowledged).
      const alertePair = React.useState(null)
      const alerte = alertePair[0]
      const setAlerte = alertePair[1]
      const vusPair = React.useState([])
      const vus = vusPair[0]
      const setVus = vusPair[1]
      const cardRef = React.useRef(null)

      const etat = cloud !== null && cloud.state !== null && typeof cloud.state === 'object' ? cloud.state : {}
      const espaces = Array.isArray(etat.workspaces) ? etat.workspaces : []
      const connecte = cloud !== null && cloud.connected === true
      let actif = null
      for (const w of espaces) { if (w !== null && w.id === etat.active_workspace_id) { actif = w; break } }
      if (actif === null && espaces.length > 0) actif = espaces[0]
      const perso = connecte === true && (espaces.length <= 1 || (actif !== null && espaces[0] !== null && actif.id === espaces[0].id))
      const equipe = connecte === true && perso !== true
      const nomEspace = (actif !== null && typeof actif.name === 'string' && actif.name !== '') ? actif.name : kbt('kbui.team')
      const moi = (etat.user !== null && etat.user !== undefined && typeof etat.user === 'object') ? etat.user : {}

      // Chargement : accès local, état du Cloud.
      React.useEffect(() => {
        let vivant = true
        fetch('/kybernos/share').then((r) => r.json()).then((j) => {
          if (vivant !== true || j === null || j.ok !== true || j.shares === null || typeof j.shares !== 'object') return
          const e = j.shares[item.kind + ':' + item.id]
          if (e !== null && e !== undefined) setAcc({ access: e.access, role: e.role, token: typeof e.token === 'string' ? e.token : null })
        }).catch(() => { /* fichier absent : accès privé par défaut */ })
        fetch('/kybernos-cloud/status').then((r) => r.json()).then((j) => {
          if (vivant !== true) return
          setCloud(j !== null && typeof j === 'object' ? j : { connected: false })
        }).catch(() => { if (vivant === true) setCloud({ connected: false }) })
        return () => { vivant = false }
      }, [])
      // Fermeture : Échap (en capture, pour que le visualiseur dessous ne se
      // ferme pas avec) et redimensionnement (recalcul de la position).
      React.useEffect(() => {
        const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); onClose() } }
        const onResize = () => setTick((n) => n + 1)
        window.addEventListener('keydown', onKey, true)
        window.addEventListener('resize', onResize)
        try { if (cardRef.current !== null) cardRef.current.focus() } catch (e) { /* focus */ }
        return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize) }
      }, [])
      // Livrable : l'état RÉEL du lien public, relu côté serveur. L'artefact est
      // retrouvé par son titre dans la liste du compte — aucune poussée ici.
      React.useEffect(() => {
        if (livrable !== true || connecte !== true) return undefined
        let vivant = true
        setSrv({ state: 'loading', share: null, artId: null, error: null })
        ;(async () => {
          try {
            // Does this server have public links at all? Asked first, with an id that exists nowhere: a server without them (paused on the new
            // server) answers « not on this server », and the control says so instead of offering something that cannot work.
            const sonde = await fetch('/kybernos-cloud/shares?resource_type=artifact&resource_id=probe').then(kbSpJson)
            if (sonde !== null && sonde.ok !== true && sonde.error === 'not_on_this_server') { if (vivant === true) setSrv({ state: 'unavail', share: null, artId: null, error: null }); return }
            const l = await fetch('/kybernos-cloud/artifacts?limit=200').then(kbSpJson)
            if (l === null || l.ok !== true || !Array.isArray(l.artifacts)) throw new Error(l !== null && l.error ? String(l.error) : 'lecture')
            const hits = l.artifacts.filter((a) => a !== null && typeof a === 'object' && a.title === item.titre).slice(0, 5)
            let trouve = null
            let artId = hits.length > 0 ? hits[0].id : null
            for (const a of hits) {
              const g = await fetch('/kybernos-cloud/shares?resource_type=artifact&resource_id=' + encodeURIComponent(a.id)).then(kbSpJson)
              // Lecture refusée (route absente côté serveur : 404, etc.) ≠ « pas de lien » :
              // l'état n'est pas confirmé, on le dit au lieu de supposer privé.
              // The server has no public links at all (paused on the new server): said plainly below, the control is off.
              if (g !== null && g.ok !== true && g.error === 'not_on_this_server') { if (vivant === true) setSrv({ state: 'unavail', share: null, artId: null, error: null }); return }
              if (g === null || g.ok !== true) throw new Error(((g !== null && g.error) ? String(g.error) : kbe('unreadable')) + ((g !== null && g.status) ? ' (HTTP ' + g.status + ')' : ''))
              if (g.share !== null && g.share !== undefined && g.share.audience !== 'only_me' && typeof g.share.slug === 'string') { trouve = g.share; artId = a.id; break }
            }
            if (vivant === true) setSrv({ state: 'ok', share: trouve, artId: artId, error: null })
          } catch (e) { if (vivant === true) setSrv({ state: 'err', share: null, artId: null, error: String((e && e.message) || e) }) }
        })()
        return () => { vivant = false }
      }, [connecte])
      // Projet : membres de l'espace actif.
      const chargerMembres = async () => {
        setMem((m) => Object.assign({}, m, { state: 'loading' }))
        try {
          const r = await fetch('/kybernos-cloud/members')
          const j = await kbSpJson(r)
          if (r.status === 404 || r.status === 405 || (j !== null && j.error === 'indisponible')) { setMem({ state: 'unavail', list: [], error: null }); return }
          if (j === null || j.ok !== true) { setMem({ state: 'err', list: [], error: (j !== null && j.error) ? String(j.error) : 'HTTP ' + r.status }); return }
          setMem({ state: 'ok', list: Array.isArray(j.members) ? j.members : [], error: null, space: typeof j.workspace_id === 'string' ? j.workspace_id : null })
        } catch (e) { setMem({ state: 'err', list: [], error: String((e && e.message) || e) }) }
      }
      React.useEffect(() => { if (projet === true && equipe === true) chargerMembres() }, [equipe, projet])

      const dire = (kind, text) => {
        setNote({ kind: kind, text: text })
        if (kind === 'ok') { try { timerSvc.timeout(() => setNote(null), 5000) } catch (e2) { /* pas de timer */ } }
      }
      const poserLocal = async (access, role) => {
        const avant = acc
        setAcc({ access: access, role: role || 'view' })
        try {
          const r = await kbSpPost('/kybernos/share', { kind: item.kind, id: item.id, access: access, role: role || 'view' })
          const j = await kbSpJson(r)
          if (j === null || j.ok !== true) { setAcc(avant); dire('err', T('kbsd.err.save', { m: (j !== null && j.error) ? j.error : '?' })); return false }
          // The host mints the token of the link (and keeps it when the level changes): it is what /kybernos/s/<token> serves.
          const tok = (j.partage !== null && j.partage !== undefined && typeof j.partage.token === 'string') ? j.partage.token : null
          setAcc({ access: access, role: role || 'view', token: access === 'me' ? null : tok })
          return true
        } catch (e) { setAcc(avant); dire('err', T('kbsd.err.save', { m: String((e && e.message) || e) })); return false }
      }
      const b64Utf8 = (txt) => {
        const octets = new TextEncoder().encode(txt)
        let sortie = ''
        for (let i = 0; i < octets.length; i += 32768) sortie += String.fromCharCode.apply(null, octets.subarray(i, i + 32768))
        return btoa(sortie)
      }
      const kindDe = (nom) => {
        const n = String(nom === undefined || nom === null ? '' : nom).toLowerCase()
        const d = n.lastIndexOf('.')
        const e = d > 0 ? n.slice(d) : ''
        if (e === '.html' || e === '.htm') return 'page'
        if (e === '.pdf') return 'pdf'
        if (e === '.pptx' || e === '.ppt') return 'deck'
        return 'note'
      }
      // Publication RÉELLE d'un livrable : lecture locale → push (idempotent par
      // sha256) → audience 'link'. Rend le lien, ou null (le motif est affiché).
      const publier = async (sachant) => {
        if (typeof item.path !== 'string') { dire('err', T('kbsd.err.nopath')); return null }
        // 1) The cloud, when it has the route AND the account: the link is then served by the web app. The server's /v1/shares is
        //    paused (ADR 0007 § 7), so an answer `not_on_this_server` is not a failure: the host below serves the file instead.
        if (connecte === true && srv.state !== 'unavail') {
          const lu = await host.call('kybers/art-read', { path: item.path }).catch(() => null)
          if (lu !== null && lu !== undefined && lu.ok === true) {
            const pousse = await kbSpPost('/kybernos-cloud/artifacts/push', { title: item.titre, filename: item.titre, kind: kindDe(item.titre), content_b64: b64Utf8(lu.text) }).then(kbSpJson)
            const cle = (pousse !== null && pousse.ok === true && pousse.artifact !== null && pousse.artifact !== undefined) ? pousse.artifact.id : null
            if (cle !== null) {
              const pose = await kbSpPost('/kybernos-cloud/shares/set', Object.assign({ resource_type: 'artifact', resource_id: cle, audience: 'link' }, sachant === true ? { acknowledge_secrets: true } : {})).then(kbSpJson)
              // A key or a token in the file: the server made no link, and neither does this computer (its own link would publish the same file
              // silently). The warning says what was found; « Share anyway » asks again with acknowledge_secrets.
              if (pose !== null && pose.ok !== true && pose.error === 'share_has_secrets') {
                setAlerte({ kinds: Array.isArray(pose.kinds) ? pose.kinds : [] })
                return null
              }
              const slug = (pose !== null && pose.ok === true && pose.share !== null && pose.share !== undefined) ? pose.share.slug : null
              if (slug !== null && slug !== undefined) {
                setAlerte(null)
                setVus(Array.isArray(pose.warnings) ? pose.warnings : [])
                setSrv({ state: 'ok', share: { slug: slug, audience: 'link' }, artId: cle, error: null })
                return kbServer.web.replace(/\/+$/, '') + '/s/' + slug
              }
              if (pose !== null && pose.ok !== true && pose.error === 'not_on_this_server') setSrv({ state: 'unavail', share: null, artId: null, error: null })
            }
          }
        }
        // A creation of the cloud store (`store:<id>`) has no file here: the host's link would answer 415 to everyone (recette GAP-APP-29).
        if (item.path.indexOf('store:') === 0) { dire('err', T('kbsd.err.storeonly')); return null }
        // 2) This host: /kybernos/share mints the token, /kybernos/s/<token> serves the file to anyone holding it, with no session.
        const j = await kbSpPost('/kybernos/share', { kind: item.kind, id: item.id, access: 'public', role: acc.role }).then(kbSpJson)
        if (j === null || j.ok !== true) { dire('err', T('kbsd.err.save', { m: (j !== null && j.error) ? j.error : '?' })); return null }
        const tok = (j.partage !== null && j.partage !== undefined && typeof j.partage.token === 'string') ? j.partage.token : null
        if (tok === null) { dire('err', T('kbsd.err.share', { m: 'no token' })); return null }
        setAcc({ access: 'public', role: acc.role, token: tok })
        return origineKb() + '/kybernos/s/' + tok
      }
      const revoquer = async () => {
        if (srv.share === null || srv.artId === null) return true
        const r = await kbSpPost('/kybernos-cloud/shares/revoke', { resource_type: 'artifact', resource_id: srv.artId }).then(kbSpJson)
        if (r === null || r.ok !== true) { dire('err', T('kbsd.err.revoke', { m: (r !== null && r.error) ? r.error : '?' })); return false }
        setSrv({ state: 'ok', share: null, artId: srv.artId, error: null })
        setVus([])
        return true
      }

      // Niveau EFFECTIF (variante fichier) : le serveur fait foi pour le public.
      const lectureOk = srv.state === 'ok'
      const publicReel = livrable === true && lectureOk === true && srv.share !== null
      let niveau = acc.access === 'team' ? 'team' : 'me'
      if (publicReel === true) niveau = 'public'
      // A link of THIS host (no cloud share) is public too: without it the sheet showed Private and « Private » did nothing (recette GAP-APP-33).
      else if (acc.access === 'public' && livrable === true) niveau = 'public'
      const publicConfirme = publicReel === true
      // A file can always be shared by a link of THIS host (the cloud's share route is paused server-side): the token is minted by
      // /kybernos/share, kept across a change of level, and deleted when the sheet goes back to Private.
      const lienLocal = livrable === true && acc.access !== 'me' && typeof acc.token === 'string' && acc.token !== '' ? origineKb() + '/kybernos/s/' + acc.token : null
      const peutPublic = livrable === true
      const peutEquipe = equipe === true
      const lienPublic = publicReel === true ? kbServer.web.replace(/\/+$/, '') + '/s/' + srv.share.slug : null
      const lienAffiche = lienPublic !== null ? lienPublic : lienLocal

      const poserNiveau = async (cible, sachant) => {
        const ECHEC = { ok: false, lien: null }
        if (busy === true || cible === niveau) return ECHEC
        setBusy(true)
        setNote(null)
        if (cible !== 'public') setAlerte(null)
        try {
          if (cible === 'public') {
            if (peutPublic !== true) return ECHEC
            const lien = await publier(sachant)
            if (lien === null) return ECHEC
            dire('ok', lien.indexOf('/kybernos/s/') > 0 ? T('kbsd.ok.local') : T('kbsd.ok.public'))
            return { ok: true, lien: lien }
          }
          // Quitter le public : la révocation réelle d'abord ; sans elle, rien ne change.
          if (livrable === true && connecte === true && srv.state === 'err' && acc.access === 'public') { dire('err', T('kbsd.err.norevoke')); return ECHEC }
          if (livrable === true && connecte === true && srv.share !== null) { if (await revoquer() !== true) return ECHEC }
          if (cible === 'team') {
            if (peutEquipe !== true) return ECHEC
            if (await poserLocal('team', acc.role) !== true) return ECHEC
            dire('ok', T('kbsd.ok.team'))
            return { ok: true, lien: null }
          }
          if (await poserLocal('me', acc.role) !== true) return ECHEC
          dire('ok', srv.share !== null ? T('kbsd.ok.revoked') : T('kbsd.ok.private'))
          return { ok: true, lien: null }
        } finally { setBusy(false) }
      }
      const copierTexte = async (cible) => {
        try { await navigator.clipboard.writeText(cible); dire('ok', T('kbsd.copied') + ' — ' + cible) } catch (e) { dire('ok', cible) }
      }
      const webUrl = connecte === true && typeof etat.web_url === 'string' ? etat.web_url : null
      // « Share anyway »: the same public link, asked again with the person's knowing yes, then copied like the footer button does.
      const partagerSachant = async () => {
        if (busy === true) return
        setAlerte(null)
        const res = await poserNiveau('public', true)
        if (res.ok === true && res.lien !== null) await copierTexte(res.lien)
      }
      // The kinds the server names, in words; one it names that has no word here reads as « a key or a token ».
      const MOTS_SECRETS = ['email_address', 'openai_key', 'anthropic_key', 'github_pat', 'private_key_block']
      const motsDe = (kinds) => {
        const mots = []
        for (const k of kinds) {
          const mot = T('kbsd.secret.kind.' + (MOTS_SECRETS.indexOf(k) >= 0 ? k : 'other'))
          if (mots.indexOf(mot) < 0) mots.push(mot)
        }
        return mots.join(', ')
      }
      const actionPied = async () => {
        if (busy === true) return
        if (niveau === 'me') {
          const meilleur = peutPublic === true ? 'public' : (peutEquipe === true ? 'team' : null)
          if (meilleur === null) return
          const res = await poserNiveau(meilleur)
          // Échec (motif déjà affiché) : on ne copie rien, jamais de faux succès.
          if (res.ok !== true) return
          const cible = res.lien !== null ? res.lien : webUrl
          if (cible !== null) await copierTexte(cible)
          return
        }
        const cible = lienAffiche !== null ? lienAffiche : webUrl
        if (cible === null) { dire('err', T('kbsd.err.nolink')); return }
        await copierTexte(cible)
      }

      // ── Rendu ──
      const titre = projet === true ? T('kbsd.title.project') : (livrable === true ? T('kbsd.title.file') : T('kbsd.title.kyber'))
      const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1200
      const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 800
      const a = item.anchor
      const ancre = a !== null && a !== undefined && vw > 600
      let styleCarte
      if (ancre === true) {
        const w = Math.min(380, vw - 24)
        const left = Math.max(12, Math.min(a.right - w, vw - w - 12))
        const placeSous = vh - a.bottom - 20
        styleCarte = (placeSous < 320 && a.top > placeSous)
          ? { left: left, width: w, bottom: vh - a.top + 8, maxHeight: Math.max(240, a.top - 20) }
          : { left: left, width: w, top: a.bottom + 8, maxHeight: Math.max(240, placeSous) }
      }
      const badge = (kind, texte) => h('span', { className: 'kbsp-badge kbsp-b-' + kind, 'data-kb': 'share-badge-' + kind }, texte)
      const bbLocal = () => badge('local', T('kbsd.badge.local'))
      const bbSoon = () => h('span', { className: 'kbsp-soon', 'data-kb': 'share-soon' }, T('kbsd.soon'))
      const boutonConnecter = h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary kbsp-wide', 'data-kb': 'share-connect', onClick: () => { try { window.dispatchEvent(new Event('kybernos-cloud:open')) } catch (e) { /* pas d'évènement */ } onClose() } }, T('kbsd.connect'))
      const blocNonConnecte = (cloud !== null && connecte !== true) ? h('div', { className: 'kbsp-box', 'data-kb': 'share-notconnected' }, h('div', { className: 'kbsp-boxtxt' }, T('kbsd.notconnected')), boutonConnecter) : null
      const blocPerso = perso === true ? h('div', { className: 'kbsp-box', 'data-kb': 'share-personal' }, h('div', { className: 'kbsp-boxtxt' }, T('kbsd.personal'))) : null
      const blocNote = note !== null ? h('div', { className: 'kbsp-msg kbsp-msg-' + note.kind, role: 'status', 'data-kb': 'share-note' }, note.text) : null
      const enTete = h('div', { className: 'kbsp-head' },
        h('div', { className: 'kbsp-headtxt' },
          h('h3', { className: 'kbsp-title' }, titre),
          h('div', { className: 'kbsp-sub', title: item.titre || item.id }, item.titre || item.id)),
        (projet !== true ? h('button', { type: 'button', className: 'kbsp-ibtn' + (info === 'help' ? ' on' : ''), 'data-kb': 'share-help', title: T('kbsd.help'), 'aria-label': T('kbsd.help'), 'aria-expanded': info === 'help', onClick: () => setInfo(info === 'help' ? null : 'help') }, Icon('circleHelp', 16)) : null),
        h('button', { type: 'button', className: 'kbsp-ibtn', 'data-kb': 'share-close', title: kbt('kbui.close'), 'aria-label': kbt('kbui.close'), onClick: onClose }, Icon('x', 16)))

      let corps
      let pied
      if (projet !== true) {
        // ── Variante FICHIER / KYBER ──
        const ligne = (id, ico, lab, sous, on, disabled, badges) => h('button', { type: 'button', key: id, className: 'kbsp-row' + (on === true ? ' on' : ''), disabled: disabled === true || busy === true, 'data-kb': 'share-level-' + id, 'aria-pressed': on === true ? 'true' : 'false', onClick: () => poserNiveau(id) },
          h('span', { className: 'kbsp-tile' }, ico),
          h('span', { className: 'kbsp-txt' }, h('span', { className: 'kbsp-lab' }, lab, badges), h('span', { className: 'kbsp-rsub' }, sous)),
          on === true ? h('span', { className: 'kbsp-chk' }, Icon('check', 16)) : null)
        const initiale = nomEspace.trim().slice(0, 1).toUpperCase()
        const teamSous = peutEquipe === true ? T('kbsd.team.sub', { team: nomEspace }) : (connecte === true ? T('kbsd.team.sub.personal') : T('kbsd.team.sub.off'))
        const pubSous = livrable !== true ? T('kbsd.public.sub.soon') : (publicReel === true ? T('kbsd.public.sub') : T('kbsd.public.sub.local'))
        const chargement = livrable === true && connecte === true && srv.state === 'loading'
        corps = h('div', { className: 'kbsp-body' },
          (info === 'help' ? h('div', { className: 'kbsp-box kbsp-help', 'data-kb': 'share-help-body' }, h('div', { className: 'kbsp-boxtxt' }, T(livrable === true ? 'kbsd.help.file' : 'kbsd.help.kyber'))) : null),
          blocNonConnecte,
          blocPerso,
          h('div', { className: 'kbsp-rows' },
            ligne('me', Icon('lock', 18), T('kbsd.private'), T('kbsd.private.sub'), niveau === 'me', false, null),
            ligne('team', initiale !== '' && peutEquipe === true ? h('span', { className: 'kbsp-ini' }, initiale) : Icon('users', 18), T('kbsd.team'), teamSous, niveau === 'team', peutEquipe !== true, bbLocal()),
            ligne('public', Icon('globe', 18), T('kbsd.public'), pubSous, niveau === 'public', peutPublic !== true,
              livrable !== true ? bbSoon() : (publicConfirme === true ? badge('sync', T('kbsd.badge.synced')) : (niveau === 'public' ? bbLocal() : null)))),
          (chargement === true ? h('div', { className: 'kbsp-hint', 'data-kb': 'share-loading' }, T('kbsd.loading')) : null),
          (livrable === true && connecte === true && srv.state === 'err' ? h('div', { className: 'kbsp-msg kbsp-msg-err', 'data-kb': 'share-readerr' }, T('kbsd.err.readstate', { m: srv.error })) : null),
          (niveau === 'team' ? h('div', { className: 'kbsp-hint' }, T('kbsd.local.note')) : null),
          (alerte !== null ? h('div', { className: 'kbsp-box', role: 'alert', 'data-kb': 'share-secrets' },
            h('div', { className: 'kbsp-boxh' }, T('kbsd.secrets.title')),
            h('div', { className: 'kbsp-boxtxt' }, T('kbsd.secrets.body', { list: motsDe(alerte.kinds) })),
            h('button', { type: 'button', className: 'kb6-btn kbsp-wide', 'data-kb': 'share-secrets-cancel', disabled: busy === true, onClick: () => setAlerte(null) }, T('kbsd.secrets.cancel')),
            h('button', { type: 'button', className: 'kb6-btn kbsp-wide', 'data-kb': 'share-secrets-anyway', disabled: busy === true, onClick: partagerSachant }, T('kbsd.secrets.anyway'))) : null),
          (lienAffiche !== null ? h('div', { className: 'kbsp-link', 'data-kb': 'share-link', title: lienAffiche }, lienAffiche) : null),
          (publicReel === true && vus.length > 0 ? h('div', { className: 'kbsp-hint', 'data-kb': 'share-warned' }, T('kbsd.secrets.warned', { list: motsDe(vus) })) : null),
          blocNote)
        const meilleurDispo = peutPublic === true || peutEquipe === true
        const libelle = niveau === 'me' ? T('kbsd.sharenow') : kbt('kbui.copylink')
        const inactif = busy === true || (niveau === 'me' && meilleurDispo !== true) || (niveau !== 'me' && lienAffiche === null && webUrl === null)
        pied = h('div', { className: 'kbsp-foot' },
          h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary kbsp-wide', 'data-kb': 'share-copy-link', disabled: inactif, onClick: actionPied }, niveau === 'me' ? Icon('share', 14) : Icon('link', 14), ' ', libelle),
          // V1-27: a disabled button that explains nothing. When the reason is « nothing to share yet », say it, once.
          (inactif === true && busy !== true && niveau === 'me' && meilleurDispo !== true)
            ? h('div', { className: 'kbsp-hint', 'data-kb': 'share-link-none' }, T('kbsd.link.none'))
            : null,
          // Same rule, other reason: with no account there is no server to share through, and the button must say it
          // rather than sit there greyed (person, 2026-10-30, « même remarque pour share creation »).
          (inactif === true && busy !== true && cloud === null)
            ? h('div', { className: 'kbsp-hint', 'data-kb': 'share-no-cloud' }, T('kbsd.nocloud'))
            : null)
      } else {
        // ── Variante PROJET ──
        const liste = mem.list
        const monLigne = liste.find((m) => m !== null && m.user_id === moi.id)
        const monRole = monLigne !== undefined ? monLigne.role : null
        const admin = monRole === 'owner' || monRole === 'admin'
        // The server's roles, as words. Anything it names that is neither the owner nor an administrator reads as a member: the lesser one.
        const roleWord = (r) => T(r === 'owner' ? 'kbsd.owner' : (r === 'admin' ? 'kbsd.role.admin' : 'kbsd.role.member'))
        // A team is changed on the website only: the server refuses a device (`403 managed_on_web`), so that a stolen one cannot change it. The Cloud
        // host opens the members page there, signed in; with no browser of its own it hands back an address it checked is on the account's server.
        const ouvrirLeSite = async () => {
          if (busy === true) return
          setBusy(true)
          setNote(null)
          const space = typeof mem.space === 'string' ? mem.space : (actif !== null ? actif.id : null)
          let opened = false
          try {
            const j = await kbSpPost('/kybernos-cloud/console/link', Object.assign({ section: 'members', open: true }, space !== null ? { workspace_id: space } : {})).then(kbSpJson)
            if (j !== null && j.ok === true && j.opened === true) opened = true
            else if (j !== null && j.ok === true && typeof j.url === 'string') {
              // Opened plainly, and the link to this page cut after: `noopener` would hide a blocked tab.
              const tab = window.open(j.url, '_blank')
              opened = tab !== null && tab !== undefined
              if (opened) { try { tab.opener = null } catch (e1) { /* another origin already */ } }
            }
          } catch (e2) { opened = false } finally { setBusy(false) }
          dire(opened ? 'ok' : 'err', T(opened ? 'kbsd.members.web.opened' : 'kbsd.members.web.failed'))
        }
        // The server names its members (`name`, `email`); the id is only the last resort, for one it names no further.
        const nomMembre = (m) => (m.user_id === moi.id ? (moi.name || moi.email || T('kbsd.you')) : (m.name || m.email || T('kbsd.member') + ' ' + String(m.user_id).slice(0, 8)))
        const tri = liste.slice().sort((x, y) => (x.role === 'owner' ? 0 : 1) - (y.role === 'owner' ? 0 : 1))
        const accesEquipe = acc.access === 'team' ? (acc.role === 'edit' ? 'edit' : 'view') : 'off'
        const equipeOk = equipe === true
        const raison = equipeOk !== true ? null : (mem.state === 'unavail' ? T('kbsd.members.unavail') : (mem.state === 'ok' && admin !== true ? T('kbsd.members.adminonly') : null))
        corps = h('div', { className: 'kbsp-body' },
          h('div', { className: 'kbsp-whatrow' },
            h('button', { type: 'button', className: 'kbsp-what' + (info === 'what' ? ' on' : ''), 'data-kb': 'share-whats', 'aria-expanded': info === 'what', onClick: () => setInfo(info === 'what' ? null : 'what') }, Icon('info', 14), ' ', T('kbsd.whats'))),
          (info === 'what' ? h('div', { className: 'kbsp-box kbsp-help', 'data-kb': 'share-whats-body' },
            h('div', { className: 'kbsp-boxh' }, T('kbsd.shared.h')),
            h('div', { className: 'kbsp-boxtxt' }, T('kbsd.shared.b')),
            h('div', { className: 'kbsp-boxh' }, T('kbsd.personal.h')),
            h('div', { className: 'kbsp-boxtxt' }, T('kbsd.personal.b'))) : null),
          blocNonConnecte,
          blocPerso,
          (equipeOk === true && mem.state === 'loading' ? h('div', { className: 'kbsp-hint', 'data-kb': 'share-loading' }, T('kbsd.loading')) : null),
          (equipeOk === true && mem.state === 'err' ? h('div', { className: 'kbsp-msg kbsp-msg-err', 'data-kb': 'share-members-err' }, T('kbsd.err.members', { m: mem.error })) : null),
          (equipeOk === true && mem.state === 'ok' ? h('div', { className: 'kbsp-members', 'data-kb': 'share-members' }, tri.map((m) => h('div', { className: 'kbsp-member', key: m.user_id, 'data-kb': 'share-member' },
            h('span', { className: 'kbsp-av' }, nomMembre(m).trim().slice(0, 1).toUpperCase()),
            h('span', { className: 'kbsp-mname', title: m.user_id }, nomMembre(m), m.user_id === moi.id && (moi.name || moi.email) ? h('span', { className: 'kbsp-you' }, ' · ' + T('kbsd.you')) : null),
            h('span', { className: 'kbsp-mrole', 'data-kb': 'share-member-role' }, roleWord(m.role))))) : null),
          (raison !== null ? h('div', { className: 'kbsp-hint', 'data-kb': 'share-members-reason' }, raison) : null),
          (equipeOk === true ? h('button', { type: 'button', className: 'kb6-btn kbsp-wide', 'data-kb': 'share-members-web', disabled: busy === true, onClick: ouvrirLeSite }, T('kbsd.members.web'), h('span', { 'aria-hidden': 'true' }, ' ↗')) : null),
          h('div', { className: 'kbsp-teamrow' + (equipeOk !== true ? ' off' : ''), 'data-kb': 'share-team-access' },
            h('span', { className: 'kbsp-tile' }, Icon('users', 18)),
            h('span', { className: 'kbsp-txt' },
              h('span', { className: 'kbsp-lab' }, T('kbsd.team'), bbLocal()),
              h('span', { className: 'kbsp-rsub' }, equipeOk === true ? T('kbsd.team.everyone', { team: nomEspace }) : (connecte === true ? T('kbsd.team.sub.personal') : T('kbsd.team.sub.off')))),
            h('select', { className: 'kbsp-sel', value: accesEquipe, disabled: equipeOk !== true || busy === true, 'data-kb': 'share-team-select', onChange: async (e) => {
              const v = e.target.value
              setNote(null)
              if (await (v === 'off' ? poserLocal('me', 'view') : poserLocal('team', v === 'edit' ? 'edit' : 'view')) === true) dire('ok', v === 'off' ? T('kbsd.ok.private') : T('kbsd.ok.team'))
            } },
              h('option', { value: 'off' }, T('kbsd.team.off')),
              h('option', { value: 'view' }, T('kbsd.role.view')),
              h('option', { value: 'edit' }, T('kbsd.role.edit')))),
          (equipeOk === true && accesEquipe !== 'off' ? h('div', { className: 'kbsp-hint' }, T('kbsd.local.note')) : null),
          blocNote)
        pied = h('div', { className: 'kbsp-foot' },
          h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary kbsp-wide', 'data-kb': 'share-copy-link', disabled: equipeOk !== true || webUrl === null, onClick: () => { if (webUrl !== null) copierTexte(webUrl) } }, Icon('link', 14), ' ', kbt('kbui.copylink')))
      }
      const fiche = h('div', { className: 'kbsp-overlay' + (ancre === true ? ' anch' : ' center'), 'data-kb': 'share-dialog', onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'kbsp-card', ref: cardRef, role: 'dialog', 'aria-label': titre, tabIndex: -1, style: styleCarte, 'data-kb': 'share-card', 'data-variant': projet === true ? 'project' : 'file', onMouseDown: (e) => e.stopPropagation() },
          enTete, corps, pied))
      return kbPortalDe(fiche)
    }

