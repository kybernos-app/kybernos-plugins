// kybernos-usage — browser half.
//
// The session panel shows context pressure in Chat metrics and the rolling limits in their own section.
// The composer retains its invisible usage probe and its limit strip.
//  - a Settings page (slot settings.section): the plan as the server sees it, then the person's own keys and
//    local models priced here, by day, by model and by session.
//
// Where the numbers come from, and why there are two sources:
//  - the PLAN comes from the server through /kybernos-cloud/quota and /kybernos-cloud/status. The server counts the
//    plan as a percentage of rolling windows and never shows money: neither does this plugin for a Kybernos model;
//  - OWN KEYS and LOCAL MODELS never pass through the server, so only this machine can count them: tokens come from
//    the session projection `tokenUsage`, are booked by the host (/kybernos-usage/observe) and priced here with the
//    models.dev index kept by @local/kybernos-models.
//
// No engine patch: it reads projections through the props the dock slot hands to a component (useProjection,
// useSessions), the same way the core's usage probe does. Loaded through window.__ModuleLoader__.load; the factory
// RETURNS a plugin object and, on any error, a disabled one, so the GUI is preserved.
window.__ModuleLoader__.load({
  id: '@local/kybernos-usage',
  factory (require) {
    try {
      const React = require('react')
      const h = React.createElement
      const NB = ' '

      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }

      // ── language: French is the source, English the pair; a translated language is looked up by its French text ──
      const lang = () => {
        try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (document.documentElement.lang || 'en')) } catch (e) { return 'en' }
      }
      const kt = (fr, en) => {
        const l = lang()
        if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
        if (l === 'en') return en
        try {
          const a = window.__KB_I18N_ACTIVE__
          if (a !== null && a !== undefined && a.dict !== null && typeof a.dict === 'object' && typeof a.dict[fr] === 'string') return a.dict[fr]
        } catch (e) { /* no dictionary: English */ }
        return en
      }
      const fill = (text, p) => (p === undefined ? text : text.replace(/\{(\w+)\}/g, (m, k) => (p[k] !== undefined ? String(p[k]) : m)))
      // [fr, en] pairs, by key, in ONE table so that a test can check both sides of every pair.
      const S = {
        title: ['Usage', 'Usage'],
        rolling: ['Fenêtres glissantes : l’usage ancien en sort peu à peu.', 'Rolling windows: older use drops out gradually.'],
        balance: ['Budget ajouté', 'Added budget'],
        gift: ['Budget offert', 'Free budget'],
        giftUsed: ['{pct}\u00a0% restant', '{pct}% left'],
        giftOver: ['fini', 'used up'],
        window5h: ['Fenêtre glissante de {n} h', 'Rolling {n} h window'],
        windowDays: ['{n} jours', '{n} days'],
        windowDays1: ['{n} jour', '{n} day'],
        windowHours: ['{n} h', '{n} h'],
        teamPool: ['Équipe · {w} (partagé)', 'Team · {w} (shared)'],
        whenOpens: ['Rouvre le {date} à {time}', 'Opens again {date}, {time}'],
        whenUnder: ['Repasse sous 100\u00a0% le {date} à {time}', 'Back under 100% {date}, {time}'],
        whenRelease: ['Se libère en partie le {date} à {time}', 'Partly frees up {date}, {time}'],
        rowPlan: ['Usage du plan', 'Plan usage'],
        expandLimits: ['Toutes les limites ›', 'See all limits ›'],
        reduceLimits: ['Réduire ‹', 'Show fewer limits ‹'],
        partIn: ['Libération dans {time}', 'Frees in {time}'],
        reopenIn: ['Retour dans {time}', 'Opens in {time}'],
        underIn: ['Sous 100 % dans {time}', 'Under 100% in {time}'],
        localTokens: ['Tokens Kybernos · 30 j sur cet appareil', 'Kybernos tokens · 30 days on this device'],
        rowContext: ['Contexte', 'Context'],
        ctxInUse: ['Utilisés', 'In use'],
        ctxAvailable: ['Disponibles', 'Available'],
        ctxPrompt: ['Prompt système', 'System prompt'],
        ctxToolDefs: ['Définitions d’outils', 'Tool definitions'],
        ctxMessages: ['Messages', 'Messages'],

        pageLead: ['Le serveur compte ton plan Kybernos, en pourcentage. Tes propres clés et tes modèles locaux sont calculés sur cet ordinateur : rien n’est envoyé.', 'The server counts your Kybernos plan, as a percentage. Your own keys and local models are worked out on this computer: nothing is sent.'],
        limitsTitle: ['Usage des modèles Kybernos', 'Kybernos models usage'],
        limitsLead: ['Ton plan limite seulement les modèles Kybernos, et le serveur les compte. Tes propres clés et tes modèles locaux sont dans l’onglet suivant.', 'Your plan limits Kybernos models only, and the server counts them. Your own keys and local models are in the next tab.'],
        updatedNow: ['Mis à jour à l’instant', 'Updated just now'],
        updatedAgo: ['Mis à jour il y a {n} min', 'Updated {n} min ago'],
        winHours: ['Fenêtre de {n} h', '{n}-hour window'],
        winDays: ['Fenêtre de {n} jours', '{n}-day window'],
        seePlans: ['Changer de plan', 'Upgrade plan'],
        buyCredits: ['Ajouter du budget', 'Add budget'],
        seeAll: ['Tout voir →', 'See all →'],
        usedUp: ['Épuisée', 'Used up'],
        usedPct: ['{pct} utilisé', '{pct} used'],
        otherLimits: ['Autres limites', 'Other limits'],
        addedInfo: ['Il prend le relais quand une limite de ton plan est atteinte.', 'It takes over when a limit of your plan is reached.'],
        signIn: ['Se connecter', 'Sign in'],
        tabChats: ['Chats', 'Chats'],
        chatsEmpty: ['Aucun chat sur cette période', 'No chat in this period'],
        periodLabel: ['Période', 'Period'],
        infoLabel: ['Plus d’informations', 'More information'],
        close: ['Fermer', 'Close'],
        ownInfo: ['Calculé sur cet ordinateur : rien n’est envoyé.', 'Worked out on this computer: nothing is sent.'],
        budgetMonth: ['{b} par mois', '{b} a month'],
        budgetSet: ['Fixer un budget', 'Set a budget'],
        budgetEdit: ['Modifier', 'Edit'],
        saveFail: ['Impossible d’enregistrer le budget.', 'The budget could not be saved.'],
        leftPct: ['{pct} restant', '{pct} left'],
        ownCard: ['Tes clés', 'Your own keys'],
        noAllowance: ['aucun quota', 'no allowance'],
        onCreditLine: ['Les appels sont payés sur ton budget.', 'Calls are paid from your budget.'],
        limitNone: ['Ton plan n’a pas de quota propre.', 'Your plan has no allowance of its own.'],
        limitNoneCap: ['Un plafond fixé dans cette équipe ne te laisse aucun quota.', 'A cap set in this team gives you no allowance.'],
        planConnect: ['Connecte un compte Kybernos pour voir ton plan', 'Sign in to a Kybernos account to see your plan'],
        planUnavailable: ['Le serveur ne répond pas. Les chiffres du plan reviendront avec lui.', 'The server is not answering. The plan’s figures will come back with it.'],
        planSec: ['Modèles Kybernos', 'Kybernos models'],
        planPerDay: ['Tokens par jour', 'Tokens per day'],
        planEmpty: ['Aucun appel d’un modèle Kybernos sur cette période.', 'No call to a Kybernos model in this period.'],
        planNote: ['Le pourcentage des fenêtres vient du serveur ; ces tokens sont ceux que cette machine a vus passer.', 'The windows’ percentages come from the server; these tokens are the ones this machine saw go by.'],
        pToday: ['Aujourd’hui', 'Today'],
        p7: ['7 jours', '7 days'],
        p30: ['30 jours', '30 days'],
        kCost: ['Coût de tes clés', 'Cost on your keys'],
        kTokens: ['Tokens traités', 'Tokens processed'],
        kCache: ['Lu dans le cache', 'Read from cache'],
        kSaved: ['environ {saved} évités', 'about {saved} saved'],
        perDay: ['Coût par jour', 'Cost per day'],
        byModel: ['Par modèle', 'By model'],
        viaPlanChip: ['via le plan', 'on the plan'],
        unknownChip: ['prix inconnu', 'price unknown'],
        freeChip: ['gratuit', 'free'],
        unknownNote: ['Les tokens des modèles sans prix ne sont pas dans le total. Ajoute leur prix dans Modèles pour les compter.', 'Tokens of models without a price are not in the total. Add their price in Models to count them.'],
        beforeNote: ['{tokens} tokens avaient déjà été utilisés avant la première mesure : ils ne sont pas datés et pas dans ces chiffres.', '{tokens} tokens had already been used before the first measure: they are undated and not in these figures.'],
        sinceNote: ['Mesuré depuis le {day}.', 'Measured since {day}.'],
        emptyTitle: ['Aucun usage de tes clés sur cette période', 'No use of your keys in this period'],
        emptyLine: ['Le coût apparaît après le premier message envoyé avec une de tes clés. Les modèles locaux et gratuits sont comptés à 0 $.', 'The cost appears after the first message sent with one of your keys. Local and free models count as $0.'],
        loading: ['Lecture en cours…', 'Reading…'],
        readFail: ['Impossible de lire le journal d’usage.', 'The usage ledger could not be read.'],
        retry: ['Réessayer', 'Retry'],
        budget: ['Budget mensuel de tes clés', 'Monthly budget for your keys'],
        budgetNone: ['Aucun', 'None'],
        budgetLabel: ['Budget', 'Budget'],
        budgetPerMonth: ['$ par mois', '$ per month'],
        budgetAlert: ['Me prévenir à 80 % du budget', 'Warn me at 80% of the budget'],
        budgetNote: ['Le budget prévient, il ne bloque rien. Il ne concerne pas ton plan Kybernos, qui a ses propres limites.', 'The budget warns, it blocks nothing. It does not concern your Kybernos plan, which has its own limits.'],
        budgetOver: ['Budget mensuel de tes clés dépassé : {spent} sur {b}.', 'Monthly budget for your keys exceeded: {spent} of {b}.'],
        budgetNear: ['{pct} du budget mensuel de tes clés est utilisé.', '{pct} of the monthly budget for your keys is used.'],
        save: ['Enregistrer', 'Save'],
        limitNear: ['{pct} de ta fenêtre de {window} est utilisée.', '{pct} of your {window} window is used.'],
        limitPitch: ['{name} donne {n} fois plus.', '{name} gives you {n} times more.'],
        limitPlans: ['Voir les plans', 'See the plans'],
        limitHide: ['Masquer ce message', 'Hide this message'],
        freeOnPlan: ['{model} est gratuit : il ne touche pas ton budget.', '{model} is free: it does not touch your budget.'],
        limitOut: ['Ta fenêtre de {window} est épuisée.', 'Your {window} window is used up.'],
        limitBack: ['Retour le {date} à {time}.', 'Back {date}, {time}.'],
        limitUpgrade: ['Passer à {name}', 'Switch to {name}'],
        limitUpgradeYear: ['{price} par mois, facturé à l’année', '{price} a month, billed yearly'],
        limitUpgradeMonth: ['{price} par mois', '{price} a month'],
        limitUpgradeMore: ['{price} · {n} fois plus', '{price} · {n} times more'],
        limitOwn: ['Utiliser ma propre clé ou un modèle gratuit', 'Use my own key or a free model'],
        limitOwnSub: ['Réglages › Fournisseur IA et modèles', 'Settings › AI Providers and Models'],
        limitAsk: ['Demande à un administrateur de ton équipe de choisir un plan.', 'Ask an admin of your team to choose a plan.'],
        pageFor: ['Il couvre tous les modèles utilisés ici : un modèle du plan Kybernos, une clé à toi ou un modèle local. La console Kybernos garde le détail du plan par membre et par jour.', 'It covers every model you use here: a Kybernos plan model, a key of your own or a local model. The Kybernos console keeps the plan’s detail per member and per day.'],
        ctxBreakdown: ['Composition du contexte', 'Context breakdown'],
        ctxTools: ['Sorties d’outils', 'Tool outputs'],
        ctxChat: ['Conversation', 'Conversation'],
        ctxInjected: ['Contexte injecté', 'Injected context'],
        ctxSystem: ['Système & outils', 'System & tools'],
        ctxTopTools: ['Outils les plus lourds : {list}', 'Heaviest tools: {list}'],
        ctxCompactions: ['{n} compactages dans cette session', '{n} compactions in this session'],
        ctxCompactions1: ['1 compactage dans cette session', '1 compaction in this session'],
        ctxCompressed: ['{n} sorties shell compressées', '{n} shell outputs compressed'],
        ctxCompressed1: ['1 sortie shell compressée', '1 shell output compressed'],
      }
      const L = (key, p) => { const v = S[key]; return v === undefined ? key : fill(kt(v[0], v[1]), p) }

      // ── pure helpers (exposed in __test) ──────────────────────────────────────────────────────────────────────
      const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
      const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : null }
      const isFrench = () => lang().slice(0, 2) === 'fr' || lang() === 'kybernos'
      const decimal = (s) => (isFrench() ? s.replace('.', ',') : s)
      // Money, locale-aware (F23): French writes « 5,64 $ », English writes
      // « $5.64 » — the unit follows the locale, not one fixed layout.
      const fmtMoney = (n) => {
        if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
        const fr = lang().slice(0, 2) === 'fr' || lang() === 'kybernos'
        if (n > 0 && n < 0.01) return fr ? decimal('<0,01') + NB + '$' : '<$0.01'
        const amount = decimal(n.toFixed(2))
        return fr ? amount + NB + '$' : '$' + amount
      }
      const fmtTok = (n) => {
        if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
        if (n >= 1e6) return decimal((Math.round(n / 1e4) / 100).toString()) + NB + 'M'
        if (n >= 1e3) return Math.round(n / 1e3) + NB + 'k'
        return String(Math.round(n))
      }
      const fmtPct = (ratio) => Math.round(ratio * 100) + (isFrench() ? NB : '') + '%'
      const FREE_PROVIDERS = { 'opencode-free': 'free', ollama: 'local', lmstudio: 'local', llamacpp: 'local', 'llama.cpp': 'local', local: 'local' }
      /** The price (USD per million tokens) out of a /kybernos-models/modelsdev `match`, or null. */
      const priceOf = (match) => {
        if (!isObj(match)) return null
        const i = num(match.costIn); const o = num(match.costOut)
        if (i === null && o === null) return null
        return { in: i === null ? 0 : i, out: o === null ? 0 : o, cr: num(match.cacheRead), cw: num(match.cacheWrite) }
      }
      const costOf = (t, p) => (p === null ? null : (t.u * p.in + t.o * p.out + t.cr * (p.cr === null ? p.in : p.cr) + t.cw * (p.cw === null ? p.in : p.cw)) / 1e6)
      const saved = (t, p) => (p === null || p.cr === null ? 0 : t.cr * Math.max(0, p.in - p.cr) / 1e6)
      const splitKey = (key) => { const i = String(key).indexOf('/'); return i < 0 ? { provider: '', model: String(key) } : { provider: key.slice(0, i), model: key.slice(i + 1) } }
      /** plan: a Kybernos model (counted by the server, in percent) · free: local or free offer · priced · unknown. */
      const kindOf = (key, price) => {
        const { provider } = splitKey(key)
        const p = provider.toLowerCase()
        if (p === 'kybernos') return 'plan'
        if (FREE_PROVIDERS[p] !== undefined) return 'free'
        if (price === null || price === undefined) return 'unknown'
        return price.in === 0 && price.out === 0 ? 'free' : 'priced'
      }
      const tsum = (t) => t.u + t.o + t.cr + t.cw
      const zero = () => ({ u: 0, o: 0, cr: 0, cw: 0 })
      const addTo = (a, b) => { a.u += b.u; a.o += b.o; a.cr += b.cr; a.cw += b.cw; return a }
      /**
       * Prices a /kybernos-usage/summary. `prices` maps "provider/model" to a price or null. Plan tokens are counted
       * but never priced; unknown-price tokens are counted apart so the total never pretends to include them.
       */
      const aggregate = (summary, prices) => {
        const out = { cost: 0, tokens: 0, ownTokens: 0, cacheShare: 0, saved: 0, unknownTokens: 0, rows: [], daily: [], peak: 0 }
        if (!isObj(summary) || !isObj(summary.models)) return out
        let cr = 0; let inp = 0
        for (const key of Object.keys(summary.models)) {
          const t = summary.models[key]
          const price = prices[key] === undefined ? null : prices[key]
          const kind = kindOf(key, price)
          const c = kind === 'priced' ? costOf(t, price) : 0
          out.rows.push({ key, kind, tokens: tsum(t), cost: kind === 'priced' ? c : null, ...splitKey(key) })
          out.tokens += tsum(t)
          if (kind === 'priced') { out.cost += c; out.saved += saved(t, price) }
          if (kind === 'unknown') out.unknownTokens += tsum(t)
          if (kind !== 'plan') { cr += t.cr; inp += t.u + t.cr; out.ownTokens += tsum(t) }
        }
        out.cacheShare = inp > 0 ? cr / inp : 0
        out.rows.sort((a, b) => (b.cost === null ? -1 : b.cost) - (a.cost === null ? -1 : a.cost) || b.tokens - a.tokens)
        for (const d of summary.daily || []) {
          let c = 0
          for (const key of Object.keys(d.models || {})) {
            const price = prices[key] === undefined ? null : prices[key]
            if (kindOf(key, price) === 'priced') c += costOf(d.models[key], price)
          }
          out.daily.push({ day: d.day, cost: c })
          if (c > out.peak) out.peak = c
        }
        return out
      }
      /**
       * The plan's models of a summary, in tokens (pilot U.8, I.4: the page showed the plan only in percent, never by model or by day).
       * The plan is never priced here: what a call costs on the plan is the server's business.
       */
      const planUse = (summary) => {
        const out = { tokens: 0, rows: [], daily: [], peak: 0 }
        if (!isObj(summary) || !isObj(summary.models)) return out
        for (const key of Object.keys(summary.models)) {
          if (kindOf(key, null) !== 'plan') continue
          const n = tsum(summary.models[key])
          if (n > 0) { out.rows.push({ key, tokens: n, ...splitKey(key) }); out.tokens += n }
        }
        out.rows.sort((a, b) => b.tokens - a.tokens)
        for (const d of summary.daily || []) {
          let n = 0
          for (const key of Object.keys(d.models || {})) if (kindOf(key, null) === 'plan') n += tsum(d.models[key])
          out.daily.push({ day: d.day, tokens: n })
          if (n > out.peak) out.peak = n
        }
        return out
      }
      const sessionCost = (models, prices) => {
        let c = 0; let unknown = 0; let tokens = 0
        for (const key of Object.keys(models || {})) {
          const price = prices[key] === undefined ? null : prices[key]
          const kind = kindOf(key, price)
          tokens += tsum(models[key])
          if (kind === 'priced') c += costOf(models[key], price)
          if (kind === 'unknown') unknown += tsum(models[key])
        }
        return { cost: c, unknown, tokens }
      }
      /** A server budget window as a row: label, percent, and when it frees up (only given once it is used up). */
      const windowView = (w, serverNow) => {
        if (!isObj(w)) return null
        const secs = num(w.window_seconds)
        const pct = num(w.used_percent)
        if (secs === null || pct === null) return null
        let label
        if (secs % 86400 === 0) { const d = secs / 86400; label = d === 1 ? L('windowDays1', { n: d }) : L('windowDays', { n: d }) }
        else if (secs % 3600 === 0 && secs <= 6 * 3600) label = L('window5h', { n: secs / 3600 })
        else label = L('windowHours', { n: Math.round(secs / 3600) })
        if (w.kind === 'pool') label = L('teamPool', { w: label })
        let backAt = null
        const now = serverNow !== null && serverNow !== undefined ? Date.parse(serverNow) : Date.now()
        // A server time on THIS computer's clock (the server's clock minus this page's is taken out), or null when it is absent or already past.
        const local = (iso) => { const at = typeof iso === 'string' ? Date.parse(iso) : NaN; return Number.isFinite(at) && Number.isFinite(now) && at > now ? Date.now() + (at - now) : null }
        // `resets_at`: when a window at 100 % has room again. Given while it is used up, and also while a top-up lets calls through past it (`lifted`).
        const lifted = w.lifted === true || w.lifted_by_topup === true
        if (w.exhausted === true || lifted) {
          backAt = local(w.resets_at)
        }
        // `next_release_at` (asked of the server, not sent yet): when the oldest use still in the window drops out of it. Shown once the server gives it.
        const releaseAt = local(w.next_release_at)
        // `empty`: a limit of zero. Nothing fills and nothing comes back: such a window is told in words, never as a share used. `cap`: a team's admin set it.
        return { label, short: windowShort(secs), pct: Math.min(100, Math.max(0, pct)), backAt, releaseAt, lifted, exhausted: w.exhausted === true, empty: w.empty === true, cap: w.scope === 'team', kind: w.kind === 'pool' ? 'pool' : 'member', seconds: secs }
      }
      /** A window named in a sentence: « 5 h », « 24 h », « 7 jours ». */
      const windowShort = (secs) => (secs <= 48 * 3600 ? L('windowHours', { n: Math.round(secs / 3600) }) : L('windowDays', { n: Math.round(secs / 86400) }))
      // From this share of a window on, the chip turns amber and the strip under the composer says so (the same 75 % as the account menu and the quota notice).
      const LIMIT_NEAR = 75
      const tone = (pct) => (pct >= 100 ? 'err' : (pct >= LIMIT_NEAR ? 'warn' : 'ok'))
      /** The windows that have something in them: the only ones with a share to tell. */
      const filled = (windows) => windows.filter((w) => w.empty !== true)
      /**
       * The window that counts now. Calls are turned away until EVERY used-up window has room again, so among the used-up ones it is the one that opens LAST
       * (the web console and the quota notice name it the same way); with none used up, the busiest (the longer on a tie).
       */
      const bindingWindow = (windows) => {
        if (!Array.isArray(windows) || windows.length === 0) return null
        // A used-up window of nothing never opens, so it comes before any that will.
        const out = windows.filter((w) => w.exhausted === true).sort((a, b) => (b.empty === true ? 1 : 0) - (a.empty === true ? 1 : 0) || (b.backAt === null ? 0 : b.backAt) - (a.backAt === null ? 0 : a.backAt) || b.seconds - a.seconds)
        if (out.length > 0) return out[0]
        return filled(windows).sort((a, b) => b.pct - a.pct || b.seconds - a.seconds)[0] || null
      }
      /** 'out' while calls are turned away, 'near' from LIMIT_NEAR, 'ok' otherwise; null when there is nothing to say (signed out, no plan, payment, no figure). */
      const limitState = (plan) => {
        if (!isObj(plan) || plan.connected !== true || plan.noPlan === true || plan.blocked === true) return null
        const w = bindingWindow(plan.windows)
        if (w === null) return null
        return w.exhausted === true ? 'out' : (w.pct >= LIMIT_NEAR ? 'near' : 'ok')
      }
      /** A moment as a local date and time, in the person's language and time zone: « 12 déc. » and « 14:30 », « Dec 12 » and « 2:30 PM ». */
      const whenAt = (ms) => {
        const d = new Date(ms); const l = lang()
        const loc = isFrench() ? 'fr-FR' : (l === 'en' ? 'en-US' : l)
        try { return { date: d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }), time: d.toLocaleTimeString(loc, { hour: /^h2[34]$/.test(new Intl.DateTimeFormat(loc, { hour: 'numeric' }).resolvedOptions().hourCycle || '') ? '2-digit' : 'numeric', minute: '2-digit' }) } } catch (e) { /* an unknown locale: English */ }
        return { date: d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }), time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) }
      }
      /** The sentence that says when the binding window opens, or null when the server gave no time. */
      const backSentence = (w) => (!isObj(w) || typeof w.backAt !== 'number' ? null : L('limitBack', whenAt(w.backAt)))
      /** When a window renews, on every surface: when it opens again (used up), goes back under 100 % (a top-up lets calls through), or when its oldest use drops out
       *  (only once the server gives that time). Null when there is no time to tell: a window with room has none from today's server. */
      const whenSentence = (w) => {
        if (!isObj(w) || w.empty === true) return null
        if (typeof w.backAt === 'number') return w.exhausted === true ? L('whenOpens', whenAt(w.backAt)) : L('whenUnder', whenAt(w.backAt))
        if (typeof w.releaseAt === 'number' && w.pct > 0) return L('whenRelease', whenAt(w.releaseAt))
        return null
      }
      /** A window as a card of the Usage page names it: « 5-hour window », « 30-day window »; a team's shared one says so. */
      const windowName = (w) => {
        const name = w.seconds <= 48 * 3600 ? L('winHours', { n: Math.round(w.seconds / 3600) }) : L('winDays', { n: Math.round(w.seconds / 86400) })
        return w.kind === 'pool' ? L('teamPool', { w: name }) : name
      }
      /** A phone's screen is at most 600 px wide: the rule of the phone styles above. */
      const wideScreen = () => { try { return !(typeof window.matchMedia === 'function' && window.matchMedia('(max-width:600px)').matches) } catch (e) { return true } }
      // The « once per window » line at LIMIT_NEAR is hidden for good by its cross, until that window has gone back under LIMIT_NEAR. Remembered in this browser (the
      // convenience of one person), with a copy in memory for when the browser refuses storage.
      const DISMISS_KEY = 'kybernos-usage:limit-hidden'
      const hidden = {}
      const readHidden = () => {
        try { const raw = window.localStorage.getItem(DISMISS_KEY); const j = raw === null ? null : JSON.parse(raw); if (isObj(j)) return Object.assign({}, j, hidden) } catch (e) { /* storage refused: the memory copy */ }
        return Object.assign({}, hidden)
      }
      const writeHidden = (all) => { try { window.localStorage.setItem(DISMISS_KEY, JSON.stringify(all)) } catch (e) { /* storage refused: the memory copy holds */ } }
      const isHidden = (seconds) => readHidden()[String(seconds)] === true
      const hide = (seconds) => { hidden[String(seconds)] = true; writeHidden(readHidden()) }
      /** A window that has room again earns its line back: forget the cross of every window under LIMIT_NEAR. */
      const forgetHidden = (windows) => {
        const all = readHidden(); let changed = false
        for (const w of windows) { if (w.pct < LIMIT_NEAR && all[String(w.seconds)] === true) { delete all[String(w.seconds)]; delete hidden[String(w.seconds)]; changed = true } }
        if (changed) writeHidden(all)
      }

      // ── data (module scope: one cache for the chip and the page) ─────────────────────────────────────────────
      const getJson = (url) => fetch(url, { headers: { accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      const postJson = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      const priceCache = new Map()
      const loadPrice = (key) => {
        if (priceCache.has(key)) return priceCache.get(key)
        const { provider, model } = splitKey(key)
        const kind = kindOf(key, null)
        const p = (kind === 'plan' || kind === 'free')
          ? Promise.resolve(null)
          : getJson('/kybernos-models/modelsdev?route=' + encodeURIComponent(provider) + '&id=' + encodeURIComponent(model)).then((j) => priceOf(j !== null && isObj(j) ? j.match : null))
        priceCache.set(key, p)
        return p
      }
      const loadPrices = async (keys) => {
        const out = {}
        await Promise.all(keys.map(async (k) => { out[k] = await loadPrice(k) }))
        return out
      }
      // ── the welcome budget: not money the person paid, so it is told as a share used, never in dollars (owner, 2026-11-30) ──
      /** How much of `whole` is `part`: null when there is nothing to divide by; 0 only for nothing, 100 only for all of it. The twin of kybernos-cloud's. */
      const shareSaid = (part, whole) => {
        const p = Number(part)
        const w = Number(whole)
        if (!Number.isFinite(p) || !(w > 0)) return null
        if (p <= 0) return 0
        const said = Math.round((p / w) * 100)
        return p < w ? Math.min(99, Math.max(1, said)) : Math.max(100, said)
      }
      /** What is left beside the plan, as two things. `gift`, the welcome budget: `{ over: true }` once none of it can be spent, else `{ over: false, used }` (`used` null:
       *  nothing to divide by); null when the account has none, or none left beside added money. `added`: the money the person added that is left (the server counts the
       *  welcome budget in that balance too), or null. When the budgets tell nothing, the balance `usd` is all there is to say, as money. */
      const besideOf = (answer, usd, now) => {
        const budgets = isObj(answer) && answer.ok === true && answer.active === true && isObj(answer.budgets) ? answer.budgets : null
        const w = budgets !== null && isObj(budgets.welcome) ? budgets.welcome : null
        if (w === null) return { gift: null, added: usd }
        const cents = (x) => Math.round(Number(x) * 100)
        const left = w.expires_at === null || Date.parse(w.expires_at) > now ? cents(w.remaining) : 0
        // Both figures from the same answer, so that they were true at the same moment.
        const money = Math.max(0, cents(isObj(budgets.added) ? budgets.added.remaining : usd) - left)
        const gift = left > 0 ? { over: false, used: shareSaid(cents(w.granted) - left, cents(w.granted)) } : (money === 0 ? { over: true } : null)
        return { gift, added: money > 0 ? money / 100 : null }
      }
      /** The Kybernos models the server prices at nothing (a free model with its own quota): they never touch the plan's budget. Read from the imported
       *  catalogue (`state.models.prices`, an older host at the top), the same test as the model picker's « Free models » group. */
      const freeIdsOf = (status) => {
        try {
          const top = isObj(status) && isObj(status.models) ? status.models : null
          const st = isObj(status) && isObj(status.state) && isObj(status.state.models) ? status.state.models : null
          const prices = isObj((top || st || {}).prices) ? (top || st).prices : {}
          return Object.keys(prices).filter((id) => { const v = prices[id]; return Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string' && /^0+(\.0+)?$/.test(x.trim())) })
        } catch (e) { return [] }
      }
      /** A Kybernos model the plan gives for free (its own quota, not the budget). */
      /** A model id said as a name: « muse-ember-1.1 » → « Muse Ember 1.1 ». */
      const nameOfId = (id) => String(id || '').split(/[-_]/).filter((w) => w !== '').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
      const isFreeOnPlan = (plan, model) => isObj(plan) && Array.isArray(plan.free) && typeof model === 'string' && plan.free.indexOf(model) >= 0
      const planStore = { at: 0, value: undefined, inflight: null }
      const loadPlan = (force) => {
        if (force !== true && planStore.value !== undefined && Date.now() - planStore.at < 45000) return Promise.resolve(planStore.value)
        if (planStore.inflight !== null) return planStore.inflight
        planStore.inflight = Promise.all([getJson('/kybernos-cloud/quota'), getJson('/kybernos-cloud/status')]).then(async ([quota, status]) => {
          let v = null
          if (isObj(quota) && quota.ok === true) {
            // The host answers { ok, connected, state: { …, space_plan } } (kybernos-cloud's statusRoute): the plan of the active space lives under `state`. Read at the top of the
            // answer it was never found, and « Credits left » never appeared (recette L2-36). A balance the server did not give is `null` there: no row, not « 0 credits ».
            const st = isObj(status) && isObj(status.state) ? status.state : null
            const sp = st !== null && isObj(st.space_plan) ? st.space_plan : null
            const now = typeof quota.server_time === 'string' ? quota.server_time : null
            const ws = isObj(quota.workspace) ? quota.workspace : {}
            v = {
              connected: true,
              name: sp !== null && typeof sp.label === 'string' ? sp.label : null,
              // Dollars, as the server gives them (`credit_balance_usd`): the person never sees the internal « credits » unit. A balance the server gave only in credits draws no row.
              usd: sp !== null && typeof sp.credit_balance_usd === 'number' && Number.isFinite(sp.credit_balance_usd) ? sp.credit_balance_usd : null,
              blocked: quota.payment_blocked === true,
              noPlan: quota.no_plan === true,
              // Who is asking decides what the strip may offer: a person buys for a personal space, an admin for a team, a member of a team only asks.
              personal: ws.personal !== false,
              role: typeof ws.role === 'string' ? ws.role : null,
              workspaceId: typeof ws.id === 'string' ? ws.id : null,
              spacePlan: sp,
              windows: (Array.isArray(quota.usage) ? quota.usage : []).map((w) => windowView(w, now)).filter((w) => w !== null),
              free: freeIdsOf(status),
            }
            // The budgets are only read for the person's own space (the route's), and only where there is a balance to say.
            v.beside = v.usd === null ? null : (v.personal ? besideOf(await getJson('/kybernos-cloud/budgets'), v.usd, Date.now()) : { gift: null, added: v.usd })
          } else if (isObj(quota) && quota.connected === false) v = { connected: false, windows: [] }
          planStore.value = v; planStore.at = Date.now(); planStore.inflight = null
          return v
        })
        return planStore.inflight
      }
      // The next level of the plan (name, price per month, how many times more), asked to the cloud bundle that owns the Upgrade dialog so that the strip says what the dialog says:
      // `window.__KB_UPGRADE__.pitch()`. undefined: not read · null: nothing to offer, or the cloud bundle is not there · the pitch.
      const pitchStore = { value: undefined }
      const loadPitch = () => {
        try {
          const u = window.__KB_UPGRADE__
          if (isObj(u) && typeof u.pitch === 'function') return Promise.resolve(u.pitch()).then((v) => { pitchStore.value = isObj(v) ? v : null; return pitchStore.value }).catch(() => null)
        } catch (e) { /* no cloud bundle: nothing to offer */ }
        return Promise.resolve(null)
      }
      const summaryStore = { at: 0, value: null, inflight: null }
      const loadSummary = (days, force) => {
        if (days === 31 && force !== true && summaryStore.value !== null && Date.now() - summaryStore.at < 30000) return Promise.resolve(summaryStore.value)
        if (days === 31 && summaryStore.inflight !== null && force !== true) return summaryStore.inflight
        const p = getJson('/kybernos-usage/summary?days=' + days).then((j) => (isObj(j) && j.ok === true ? j : null))
        if (days === 31) { summaryStore.inflight = p; p.then((v) => { summaryStore.value = v; summaryStore.at = Date.now(); summaryStore.inflight = null }) }
        return p
      }

      // ── styles: one <style data-plugin>, tokens with fallbacks, prefix kbus- ─────────────────────────────────
      const CSS = `
.kbus-pill{position:relative;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:24px;background:transparent;color:var(--dsw-alias-label-secondary,#cfd3d6);font:inherit;font-size:12.5px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap}
.kbus-pill:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.kbus-pill:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:1px}
.kbus-pill[aria-expanded="true"]{border-color:var(--dsw-alias-state-business-primary,#4176e6);color:var(--dsw-alias-label-primary,#e8eaec)}
.kbus-pill .kbus-ico{display:inline-flex;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-pill .kbus-n{font-weight:600;font-variant-numeric:tabular-nums;color:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-pill.is-muted .kbus-n{color:var(--dsw-alias-label-tertiary,#8a9096);font-weight:500}
.kbus-pill.is-warn .kbus-n{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-pill.is-free .kbus-n{color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbus-free b{display:block;font-size:14px;font-weight:600;color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbus-free p{margin:4px 0 0;font-size:13px}
.kbus-pill.is-err .kbus-n{color:var(--dsw-alias-state-error-primary,#f87171)}
.kbus-inline{display:grid;gap:6px;min-width:0;padding:2px 8px 6px;font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--blue:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-inline .kbus-q{padding:3px 0;--accent:var(--blue)}
.kbus-inline .kbus-q.warn{--accent:var(--dsw-alias-state-warn-primary,#c78614)}
.kbus-inline .kbus-q.err{--accent:var(--dsw-alias-state-error-primary,#d24844)}
.kbus-q summary{cursor:pointer;list-style:none}
.kbus-q summary::-webkit-details-marker{display:none}
.kbus-inline .kbus-qr{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 6px;font-weight:500}
.kbus-qr small{margin-left:auto;font-size:11.5px;color:var(--muted);font-weight:400}
.kbus-qr b{font-weight:600;color:var(--accent);white-space:nowrap}
.kbus-q .kbus-meter{display:block;height:4px}
.kbus-inline .kbus-q .kbus-meter i{background:var(--accent)}
.kbus-inline .kbus-line,.kbus-inline .kbus-when,.kbus-inline .kbus-r{color:var(--muted);font-size:11.5px;margin:3px 0}
.kbus-inline .kbus-more{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;color:var(--muted);margin:0}
.kbus-inline .kbus-more button{font:inherit;font-size:11.5px;color:inherit;cursor:pointer;background:none;border:0;padding:4px 0}
.kbus-inline .kbus-more button:hover{color:var(--blue)}
.kbus-inline .kbus-actions{display:flex;flex-wrap:wrap;gap:5px}
.kbus-inline .kbus-actions button{flex:1 1 98px;font-size:11.5px;line-height:1.3;padding:6px 4px;min-height:30px;height:auto;white-space:normal}
.kbus-history{display:flex;align-items:end;gap:1px;height:60px}
.kbus-history button{display:flex;align-items:end;height:100%;flex:1;min-width:0;cursor:pointer;border:none;background:none;padding:0}
.kbus-history i{display:block;width:100%;background:var(--blue);opacity:.55;border-radius:2px}
.kbus-history [aria-pressed=true] i{opacity:1}
.kbus-history button:hover,.kbus-history [aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover)}
.kbus-sep{height:1px;background:var(--dsw-alias-border-l1,rgba(255,255,255,.06));margin:12px 0}
.kbus-lim{display:grid;gap:12px;margin:6px 0 0;min-width:0}
.kbus-r{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:4px 10px;min-width:0;font-size:13.5px}
.kbus-r .kbus-v{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#cfd3d6);white-space:nowrap}
.kbus-r .kbus-v b{color:var(--dsw-alias-label-primary,#e8eaec);font-weight:600}
.kbus-meter{height:6px;border-radius:3px;background:var(--dsw-alias-border-l2,rgba(255,255,255,.10));overflow:hidden;margin:5px 0 0}
.kbus-meter i{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-meter.ok i{background:var(--dsw-alias-state-success-primary,#22c55e)}
.kbus-meter.warn i{background:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-meter.err i{background:var(--dsw-alias-state-error-primary,#f87171)}
.kbus-when{margin:4px 0 0;font-size:12px;line-height:1.35;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-line{margin:12px 0 0;font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-hd{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:13px;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-split{display:flex;height:6px;border-radius:3px;overflow:hidden;gap:2px;background:var(--dsw-alias-border-l2,rgba(255,255,255,.10));margin:12px 0 10px}
.kbus-split i{display:block;height:100%}
.kbus-leg{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.kbus-leg li{display:grid;grid-template-columns:10px 1fr auto auto;gap:8px;align-items:center;font-size:13px;color:var(--dsw-alias-label-secondary,#cfd3d6)}
.kbus-leg .d{width:8px;height:8px;border-radius:50%}
.kbus-leg .t{color:var(--dsw-alias-label-tertiary,#8a9096);font-variant-numeric:tabular-nums}
.kbus-leg .c{min-width:52px;text-align:right;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#e8eaec)}
.kbus-btn{margin-top:14px;width:100%;height:40px;border:0;border-radius:12px;background:var(--dsw-alias-button-primary-fill,#f9fafb);color:var(--dsw-alias-label-primary-foreground,#0f1115);font:inherit;font-weight:600;cursor:pointer}
.kbus-link{color:var(--dsw-alias-link,#7aaaff);font-size:12.5px;text-decoration:none}
.kbus-link:hover{text-decoration:underline}

.kbus-pill .kbus-ico .kbus-ring{display:block;color:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-pill.is-warn .kbus-ico .kbus-ring{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-pill.is-err .kbus-ico .kbus-ring{color:var(--dsw-alias-state-error-primary,#f87171)}
[data-composer-dock]:has(.kbus-strip){flex-wrap:wrap}
.kbus-strip{flex:0 0 100%;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;margin:2px 0 0;padding:9px 12px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:14px;background:var(--dsw-alias-bg-layer-2,transparent);font-size:13px;line-height:1.4;color:var(--dsw-alias-label-secondary,#cfd3d6);text-align:left}
.kbus-strip.near{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 55%,transparent)}
.kbus-strip.out{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f87171) 60%,transparent)}
.kbus-strip-row{display:flex;align-items:center;gap:10px;min-width:0}
.kbus-strip .kbus-ring{flex:none;color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-strip.out .kbus-ring{color:var(--dsw-alias-state-error-primary,#f87171)}
.kbus-strip-t{flex:1;min-width:0}
.kbus-strip-t b{color:var(--dsw-alias-label-primary,#e8eaec);font-weight:600}
.kbus-strip-act{flex:none;height:28px;padding:0 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));background:transparent;color:var(--dsw-alias-label-primary,#e8eaec);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer}
.kbus-strip-act:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.kbus-strip-x{flex:none;width:24px;height:24px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a9096);cursor:pointer}
.kbus-strip-x:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.kbus-strip :is(button):focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:1px}
.kbus-paths{display:grid;gap:8px}
.kbus-path{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;min-height:44px;padding:9px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));background:transparent;color:var(--dsw-alias-label-primary,#e8eaec);font:inherit;text-align:left;cursor:pointer}
.kbus-path:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.kbus-path.primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill,#f9fafb);color:var(--dsw-alias-label-primary-foreground,#0f1115)}
.kbus-path.primary:hover{opacity:.92;background:var(--dsw-alias-button-primary-fill,#f9fafb)}
.kbus-path b{font-weight:600;font-size:13.5px}
.kbus-path small{font-size:12px;opacity:.75}
.kbus-strip .kbus-lim{grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 16px;margin:0}
.kbus-strip-ask{margin:0;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-page{padding:0 0 32px;max-width:860px;color:var(--dsw-alias-label-primary,#e8eaec)}
.kbus-badge{display:inline-flex;align-items:center;padding:2px 9px;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));border-radius:9px;background:var(--dsw-alias-bg-layer-2,rgba(255,255,255,.06));font-size:12.5px;font-weight:500}
.kbus-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.kbus-end{margin-inline-start:auto}
.kbus-tabs{display:flex;gap:22px;margin-top:14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));overflow-x:auto;scrollbar-width:none}
.kbus-tabs button{flex:none;padding:9px 0;border:0;border-bottom:2px solid transparent;background:none;color:var(--dsw-alias-label-secondary,#cfd3d6);font:inherit;font-weight:500;cursor:pointer}
.kbus-tabs button[aria-selected="true"]{color:var(--dsw-alias-label-primary,#e8eaec);border-color:currentColor}
.kbus-top{margin:18px 0 14px}
.kbus-wins{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.kbus-win{display:block;width:100%;color:inherit;font:inherit;text-align:start;cursor:pointer}
.kbus-win:hover{border-color:var(--dsw-alias-border-l3,rgba(255,255,255,.16));background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2,transparent))}
.kbus-win .kbus-r{align-items:center;flex-wrap:nowrap;color:var(--dsw-alias-label-secondary,#cfd3d6)}
.kbus-win .left{display:block;margin:6px 0 10px;font-size:26px;line-height:1.1;font-weight:650;font-variant-numeric:tabular-nums}
.kbus-win .left.none{font-size:18px}
.kbus-win .left.warn{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-win .left.err,.kbus-line.err{color:var(--dsw-alias-state-error-primary,#f87171)}
.kbus-win :is(.kbus-meter,.kbus-when){display:block}
.kbus-win .kbus-when{margin-top:8px}
.kbus-win svg{flex:none}
.kbus-ib{display:inline-grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:9px;background:none;color:var(--dsw-alias-label-secondary,#cfd3d6);cursor:pointer}
.kbus-ib:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.kbus-info{position:relative;display:inline-flex}
.kbus-tip{position:absolute;z-index:5;top:calc(100% + 4px);box-sizing:border-box;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:12px;background:var(--dsw-alias-bg-layer-1,Canvas);box-shadow:0 10px 30px rgba(0,0,0,.3);color:var(--dsw-alias-label-primary,#e8eaec);font-size:13px;font-weight:400;line-height:1.45;white-space:normal}
/* Shares of the window, not vw: a phone's Settings page is zoomed (the text size) and vw would be too. */
.kbus-sheet{box-sizing:border-box;width:calc(100% - 24px);max-width:520px;max-height:calc(100% - 40px);margin:auto;padding:0;overflow:auto;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:18px;background:var(--dsw-alias-bg-base,Canvas);color:inherit}
.kbus-sheet::backdrop{background:rgba(0,0,0,.45)}
.kbus-sheet[data-kb="kybernos-usage-budget-edit"]{max-width:400px}
.kbus-sheet-in{padding:12px 20px 20px}
.kbus-sheet header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 -8px 8px 0}
.kbus-sheet header h3{margin:0;font-size:17px;font-weight:600}
.kbus-sheet .kbus-field+.kbus-field{margin-top:14px}
.kbus-page :is(button,input):focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:2px}
.kbus-btn:disabled{opacity:.5;cursor:default}
/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */
body:not([data-ds-dark-theme]) .kbus-page{--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}
.kbus-lead{margin:6px 0 0;color:var(--dsw-alias-label-tertiary,#8a9096);max-width:62ch}
.kbus-sec{margin:26px 0 0}
.kbus-sec>h3{margin:0 0 10px;min-height:28px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:14px;font-weight:600}
.kbus-sec>h3 small{font-size:12px;font-weight:400;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-card{box-sizing:border-box;min-width:0;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:14px;background:var(--dsw-alias-bg-layer-2,transparent);padding:14px 16px}
.kbus-card.warn{border-color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-card.err{border-color:var(--dsw-alias-state-error-primary,#f87171)}
.kbus-card h4{margin:0;font-size:14px;font-weight:600}
.kbus-seg{display:inline-flex;padding:2px;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:10px}
.kbus-seg button{border:0;background:transparent;padding:5px 10px;border-radius:8px;font:inherit;font-size:12.5px;cursor:pointer;color:var(--dsw-alias-label-secondary,#cfd3d6)}
.kbus-seg button[aria-pressed="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));color:var(--dsw-alias-label-primary,#e8eaec);font-weight:600}
.kbus-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0 0}
.kbus-kpi{border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:14px;background:var(--dsw-alias-bg-layer-2,transparent);padding:12px 14px;min-width:0}
.kbus-kpi .l{font-size:12px;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-kpi .v{margin-top:4px;font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.15}
.kbus-kpi .s{margin-top:2px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-chart{border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:14px;background:var(--dsw-alias-bg-layer-2,transparent);padding:14px 14px 10px}
.kbus-bars{height:132px;display:flex;align-items:flex-end;gap:3px;background-image:linear-gradient(var(--dsw-alias-border-l1,rgba(255,255,255,.06)) 1px,transparent 1px);background-size:100% 33.33%}
.kbus-bars .b{flex:1;min-width:2px;border-radius:3px 3px 0 0;background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 42%,transparent)}
.kbus-bars .b.today{background:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-axis{display:flex;justify-content:space-between;margin-top:6px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a9096);font-variant-numeric:tabular-nums}
.kbus-chart+.kbus-list{margin-top:10px}
.kbus-list{border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10));border-radius:14px;background:var(--dsw-alias-bg-layer-2,transparent)}
.kbus-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) auto;gap:14px;align-items:center;padding:11px 14px;border-top:1px solid var(--dsw-alias-border-l1,rgba(255,255,255,.06))}
.kbus-row:first-child{border-top:0}
.kbus-row.two{display:flex;min-height:54px;box-sizing:border-box}
.kbus-row.two .nm{flex:1;display:flex;align-items:center;gap:4px;overflow:visible}
.kbus-row.two b{font-weight:600;font-variant-numeric:tabular-nums}
.kbus-row .nm{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbus-row .nm small{display:block;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-row .sh{height:6px;border-radius:3px;background:var(--dsw-alias-border-l2,rgba(255,255,255,.10));overflow:hidden}
.kbus-row .sh i{display:block;height:100%;background:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-row .am{min-width:96px;text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.kbus-chip{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:10px;font-size:11.5px;font-weight:500;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));color:var(--dsw-alias-label-secondary,#cfd3d6);white-space:nowrap}
.kbus-chip.warn{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.kbus-chip.free{color:var(--dsw-alias-state-success-primary,#22c55e)}
.kbus-empty{border:1px dashed var(--dsw-alias-border-l3,rgba(255,255,255,.16));border-radius:14px;padding:36px 20px;text-align:center;color:var(--dsw-alias-label-tertiary,#8a9096)}
.kbus-empty b{display:block;margin-bottom:6px;color:var(--dsw-alias-label-primary,#e8eaec);font-size:15px}
.kbus-banner{margin:16px 0 0;padding:11px 14px;border-radius:12px;border:1px solid var(--dsw-alias-state-warn-primary,#f59e0b);display:flex;gap:10px;justify-content:space-between;align-items:center}
.kbus-btn2{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;height:32px;padding:0 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));background:transparent;font:inherit;font-size:13px;font-weight:500;cursor:pointer;color:inherit}
.kbus-btn2:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}
.kbus-metrics{margin-top:6px}
.kbus-mrow dd{overflow:visible!important}
.kbus-pill.kbus-mpill{height:22px;padding:0 7px;gap:6px;font-size:12px}
.kbus-mpill .kbus-of{color:var(--dsw-alias-label-tertiary,#8a9096);font-weight:400;font-variant-numeric:tabular-nums}
.kbus-ctx{padding:4px 0 2px}
.kbus-ctx .kbus-capacity{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbus-ctx .kbus-meter{margin-bottom:8px}
.kbus-mpill:after{content:'';width:5px;height:5px;flex:none;border-right:1px solid;border-bottom:1px solid;transform:rotate(-45deg)}
.kbus-mpill[aria-expanded=true]:after{transform:rotate(45deg)}
.kbus-ctx .kbus-leg li{font-size:12px}
/* DSH's own context gauge under the composer: the chat's metrics say the same thing now (owner, 2026-12-11). */
[data-composer-dock]>span:has(>button[aria-haspopup="dialog"]){display:none!important}
.kbus-field{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.kbus-field input[type=number]{width:110px;height:34px;border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.16));border-radius:10px;background:var(--dsw-alias-bg-base,transparent);color:inherit;padding:0 10px;font:inherit}
.kbus-sw{position:relative;width:38px;height:22px;border-radius:11px;border:0;background:var(--dsw-alias-border-l2,rgba(255,255,255,.10));cursor:pointer;padding:0;flex:none}
.kbus-sw::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-secondary,#cfd3d6);transition:inset-inline-start .15s}
.kbus-sw[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#4176e6)}
.kbus-sw[aria-checked="true"]::after{inset-inline-start:19px;background:#fff}
@media (prefers-reduced-motion:reduce){.kbus-sw::after{transition:none}}
/* The app of a phone with no plans screen of its own offers no plan (the account menu hides its « Upgrade » the same way). */
html[class~="kb-app"]:not([data-kbmob-caps~="plans"]) .kbus-need{display:none}
@media (max-width:760px){.kbus-page{padding:0 0 24px}.kbus-kpis{grid-template-columns:minmax(0,1fr)}.kbus-row{grid-template-columns:minmax(0,1fr) auto}.kbus-row .sh{display:none}}
/* A phone: full-width cards, controls a finger can hit, and the dialogs as a sheet from the bottom. */
@media (max-width:600px){.kbus-tabs{gap:18px}.kbus-page .kbus-btn2,.kbus-tabs button{min-height:44px}.kbus-page .kbus-seg button{min-height:36px}.kbus-page .kbus-wins{grid-template-columns:minmax(0,1fr)}.kbus-page .kbus-ib{width:36px;height:36px}.kbus-page :is(.kbus-when,.kbus-line,.kbus-badge,.kbus-kpi .l,.kbus-kpi .s,.kbus-row small,.kbus-axis,.kbus-chip,.kbus-seg button){font-size:var(--kbmob-t-min,13px)}.kbus-page .kbus-sheet{width:100%;max-width:none;margin:auto 0 0;border-radius:20px 20px 0 0;border-width:1px 0 0;padding-bottom:var(--kb-sab,env(safe-area-inset-bottom,0px))}}
`
      const placeCss = () => {
        if (document.querySelector('style[data-plugin="@local/kybernos-usage"]') !== null) return
        const s = document.createElement('style'); s.setAttribute('data-plugin', '@local/kybernos-usage'); s.textContent = CSS; document.head.appendChild(s)
      }
      const svg = (path, size) => h('svg', { width: size || 15, height: size || 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: path } })
      const ICON = {
        coin: '<circle cx="8" cy="8" r="6"/><path d="M9.8 6.2C9.4 5.7 8.8 5.5 8 5.5c-1 0-1.7.5-1.7 1.2 0 1.8 3.6.7 3.6 2.5 0 .7-.8 1.3-1.9 1.3-.8 0-1.5-.3-1.9-.8M8 4v1.5m0 5V12"/>',
        gauge: '<path d="M2.5 11.5a5.5 5.5 0 1 1 11 0"/><path d="M8 11l2.6-3.6"/>',
        x: '<path d="M4 4l8 8M12 4l-8 8"/>',
        plus: '<path d="M8 3v10M3 8h10"/>',
        go: '<path d="m6 3.5 4.5 4.5L6 12.5"/>',
        info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.4v3.4M8 5.2h.01"/>',
      }

      // ── shared pieces ────────────────────────────────────────────────────────────────────────────────────────
      const useLangTick = () => {
        const [, set] = React.useState(0)
        React.useEffect(() => {
          const f = () => set((n) => n + 1)
          window.addEventListener('kybernos-lang-change', f)
          return () => window.removeEventListener('kybernos-lang-change', f)
        }, [])
      }
      /** « Older use drops out » is true of a window that fills: with windows of nothing only, nothing ever comes back. */
      const rollingShown = (windows) => !(windows.length > 0 && windows.every((w) => w.empty === true))
      const RollingNote = ({ windows }) => (rollingShown(windows) ? h('p', { className: 'kbus-line' }, L('rolling')) : null)
      const LimitRows = ({ windows }) => h('div', { className: 'kbus-lim' }, windows.map((w, i) => {
        const when = whenSentence(w)
        return h('div', { key: i },
          h('div', { className: 'kbus-r' }, h('span', null, w.label), h('span', { className: 'kbus-v' }, h('b', null, w.empty === true ? L('noAllowance') : w.pct + NB + '%'))),
          w.empty === true ? null : h('div', { className: 'kbus-meter ' + tone(w.pct), 'data-kb': 'kybernos-usage-window' }, h('i', { style: { width: w.pct + '%' } })),
          when !== null ? h('div', { className: 'kbus-when', 'data-kb': 'kybernos-usage-when' }, when) : null)
      }))
      const dollars = (n) => { try { return new Intl.NumberFormat(lang().slice(0, 2) === 'fr' || lang() === 'kybernos' ? 'fr-FR' : 'en-US', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }).format(n) } catch (e) { return '$' + n.toFixed(2) } }
      /** The added budget the page draws, in dollars, or null for no row. It is prepaid money, not a rolling quota: beside a window at 55 % a line « $0.00 » reads as « you are out »,
       *  which it does not say, so a balance of zero draws nothing, unless the payment is blocked (`payment_blocked`): then « $0.00 » is the reason the person is stopped (UX-08). */
      const addedShown = (beside, blocked) => {
        if (!isObj(beside)) return null
        const added = typeof beside.added === 'number' && Number.isFinite(beside.added) ? beside.added : 0
        // Money is counted in whole cents, as the dollars drawn are: under half a cent the row would say « $0.00 », which is zero.
        return Math.round(added * 100) > 0 ? added : (blocked === true ? 0 : null)
      }
      /** Is there anything for `BalanceRow` to draw? The strips that wrap it (a separator, a card) ask, so that none is left empty. */
      const balanceShown = (plan) => isObj(plan) && isObj(plan.beside) && (isObj(plan.beside.gift) || addedShown(plan.beside, plan.blocked) !== null)
      /** What is left beside the plan (see `besideOf`): the welcome budget as a share used, and the added budget, which is money. */
      const BalanceRow = ({ beside, blocked }) => {
        if (!isObj(beside)) return null
        // `data-kb` names each row (« kybernos-usage-gift », « kybernos-usage-added »): a live check reads the DOM for them, never a picture.
        const row = (key, name, value) => h('div', { className: 'kbus-lim', key, 'data-kb': 'kybernos-usage-' + key }, h('div', { className: 'kbus-r' }, h('span', null, name), h('span', { className: 'kbus-v' }, h('b', null, value))))
        const gift = beside.gift
        const added = addedShown(beside, blocked)
        return h(React.Fragment, null,
          isObj(gift) ? row('gift', L('gift'), gift.over === true ? L('giftOver') : (gift.used === null ? '—' : L('giftUsed', { pct: Math.max(0, 100 - gift.used) }))) : null,
          added !== null ? row('added', L('balance'), dollars(added)) : null)
      }

      // ── the chip and its card ────────────────────────────────────────────────────────────────────────────────
      // The store also contains the entire idle chat history. Keep its first readings local until a chat
      // opens or its counters move, then send the baseline first so the host can book the first delta.
      const SEND_EVERY_MS = 8000
      const sent = new Map() // sessionId → { at, sig }
      const deferred = new Map()
      const reportAll = (state, activeId) => {
        try {
          const byId = state !== null && state !== undefined && isObj(state.byId) ? state.byId : {}
          for (const sid of deferred.keys()) if (!byId[sid]) deferred.delete(sid)
          for (const sid of Object.keys(byId)) {
            const s = byId[sid]; const pv = s !== null && s !== undefined && isObj(s.projectionValues) ? s.projectionValues : null
            if (pv === null || !isObj(pv.tokenUsage) || !isObj(pv.modelSelection) || !isObj(pv.modelSelection.lastUsed)) continue
            reportOne(sid, pv.tokenUsage, pv.modelSelection.lastUsed, typeof s.title === 'string' ? s.title : '', sid !== activeId)
          }
        } catch (e) { /* the store is not ours to break */ }
      }
      /**
       * What changes in the store when any session's counters move. It decides the re-render AND the report, so it must carry every counter
       * `reportOne` compares (L5-06): it left out `cacheWriteTokens`, so an update where only the cache write advanced was neither drawn nor sent.
       */
      const storeSignature = (st) => {
        let sig = ''
        try { for (const id of Object.keys(st.byId)) { const pv = st.byId[id].projectionValues; if (pv && pv.tokenUsage) { const u = pv.tokenUsage; sig += id.slice(-4) + (u.uncachedInputTokens | 0) + ':' + (u.outputTokens | 0) + ':' + (u.cacheReadTokens | 0) + ':' + (u.cacheWriteTokens | 0) + ';' } } } catch (e) { /* unexpected store */ }
        return sig
      }
      const reportOne = (sid, usage, model, title, background = false) => {
        const sig = [usage.uncachedInputTokens, usage.outputTokens, usage.cacheReadTokens, usage.cacheWriteTokens, model.provider, model.model].join('|')
        const first = deferred.get(sid)
        if (first) {
          if (background && first.sig === sig) return
          deferred.delete(sid)
          if (first.sig !== sig) reportOne(sid, first.usage, first.model, title)
        } else if (background && !sent.has(sid)) {
          deferred.set(sid, { sig, usage: { ...usage }, model: { ...model } })
          return
        }
        const prev = sent.get(sid)
        if (prev !== undefined && prev.sig === sig) return
        const wait = prev === undefined ? 0 : Math.max(0, SEND_EVERY_MS - (Date.now() - prev.at))
        const go = () => {
          sent.set(sid, { at: Date.now(), sig })
          postJson('/kybernos-usage/observe', { sessionId: sid, provider: String(model.provider || ''), model: String(model.model || ''), title, usage })
        }
        if (wait === 0) go()
        else {
          if (prev !== undefined && prev.timer !== undefined) clearTimeout(prev.timer)
          const t = setTimeout(go, wait)
          sent.set(sid, Object.assign({}, prev, { timer: t }))
        }
      }

      /** The plan's windows as the server counts them, read on mount and then every 90 s, and again as soon as the footer or a refused call asks (`kybernos-cloud:quota-read`). */
      const usePlan = (active) => {
        const [plan, setPlan] = React.useState(planStore.value)
        React.useEffect(() => {
          if (active !== true) return undefined
          let alive = true
          const apply = (v) => { if (alive) setPlan(v) }
          const read = () => loadPlan(false).then(apply)
          const again = () => loadPlan(true).then(apply)
          read()
          const timer = setInterval(read, 90000)
          window.addEventListener('kybernos-cloud:quota-read', again)
          return () => { alive = false; clearInterval(timer); window.removeEventListener('kybernos-cloud:quota-read', again) }
        }, [active])
        return plan
      }
      /** A ring that fills with the share of the binding window; amber from LIMIT_NEAR, red once calls are turned away (the colour comes from the chip's state). */
      const Ring = ({ pct, size }) => {
        const r = 6; const c = 2 * Math.PI * r
        const filled = Math.min(100, Math.max(0, pct)) / 100 * c
        return h('svg', { className: 'kbus-ring', width: size || 16, height: size || 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
          h('circle', { cx: 8, cy: 8, r, stroke: 'currentColor', strokeWidth: 2, opacity: 0.25 }),
          h('circle', { cx: 8, cy: 8, r, stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeDasharray: filled.toFixed(2) + ' ' + c.toFixed(2), transform: 'rotate(-90 8 8)' }))
      }

      /**
       * Under the composer: nothing to see any more (owner, 2026-12-11: the usage ring and the context gauge moved into the Chat metrics of the Session panel). The dock is
       * still the one place that hands over every session of the store, so this invisible probe keeps booking what each one used (`/kybernos-usage/observe`).
       */
      function Reporter (props) {
        const p = props || {}
        const up = typeof p.useProjection === 'function' ? p.useProjection : null
        const latestStore = React.useRef(null)
        const usage = up !== null ? up('tokenUsage') : undefined
        const selection = up !== null ? up('modelSelection') : undefined
        // Re-render (and report) when any session of the store gets new counters: the sub-agents live there.
        const storeSig = typeof p.useSessions === 'function' ? p.useSessions((st) => { latestStore.current = st; return storeSignature(st) }) : ''
        const model = isObj(selection) && isObj(selection.lastUsed) ? selection.lastUsed : null
        const key = model === null ? '' : String(model.provider || '') + '/' + String(model.model || '')
        React.useEffect(() => { placeCss() }, [])
        React.useEffect(() => { reportAll(latestStore.current, p.sessionId); if (typeof p.sessionId === 'string' && isObj(usage) && model !== null) reportOne(p.sessionId, usage, model, '') }, [storeSig, usage, key, p.sessionId])
        return null
      }

      // Rolling windows have no fixed start or reset. Only display release times actually reported by the host.
      function panelWhen (w, now) {
        const at = w.backAt ?? w.releaseAt
        if (!(at > now) || w.empty || (!w.backAt && !(w.pct > 0))) return null
        const mins = Math.ceil((at - now) / 60000)
        const hours = Math.floor(mins / 60); const days = Math.floor(hours / 24)
        const time = [days && days + (isFrench() ? 'j' : 'd'), hours % 24 && hours % 24 + 'h', !days && mins % 60 && mins % 60 + 'm'].filter(Boolean).join(' ')
        const short = !w.backAt ? L('partIn', { time }) : (w.exhausted ? L('reopenIn', { time }) : L('underIn', { time }))
        return { short, full: whenSentence(w) }
      }
      function PlanHistory () {
        const [history, setHistory] = React.useState(undefined)
        const [index, setIndex] = React.useState(null)
        React.useEffect(() => {
          let alive = true
          loadSummary(31, false).then((s) => {
            if (alive) setHistory(isObj(s) && Array.isArray(s.daily) ? planUse({ models: {}, daily: s.daily.slice(-30) }) : null)
          })
          return () => { alive = false }
        }, [])
        if (!history || !history.peak) return null
        const selected = index ?? history.daily.length - 1
        const label = (day) => day.day + ' · ' + fmtTok(day.tokens)
        return h('details', { 'data-kb': 'plan-history' }, h('summary', { style: { cursor: 'pointer' } }, L('localTokens')),
          h('div', { className: 'kbus-history' }, history.daily.map((day, i) => h('button', {
            key: day.day, type: 'button', title: label(day), 'aria-label': label(day), 'aria-pressed': selected === i,
            tabIndex: selected === i ? 0 : -1,
            onFocus: () => setIndex(i), onClick: () => setIndex(i), onMouseEnter: () => setIndex(i),
            onKeyDown: e => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const target = e.key === 'ArrowLeft' ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling
              target?.focus()
            }
          }, h('i', { style: { height: (day.tokens / history.peak * 100) + '%' } })))),
          h('div', { className: 'kbus-when' }, label(history.daily[selected])))
      }
      function PlanSection (props) {
        const selection = typeof props.useProjection === 'function' ? props.useProjection('modelSelection') : undefined
        const model = isObj(selection) && isObj(selection.lastUsed) ? selection.lastUsed : null
        const key = model === null ? '' : (model.provider ? model.provider + '/' : '') + String(model.model || '')
        const onPlan = splitKey(key).provider.toLowerCase() === 'kybernos'
        const plan = usePlan(onPlan)
        const [expanded, setExpanded] = React.useState(false)
        const [pinned, setPinned] = React.useState(null)
        const [hovered, setHovered] = React.useState(null)
        const [, refreshClock] = React.useState(0)
        useLangTick()
        React.useEffect(() => { placeCss() }, [])
        React.useEffect(() => {
          if (!onPlan || !plan?.windows?.some((w) => panelWhen(w, Date.now()))) return undefined
          const timer = setInterval(() => refreshClock((n) => n + 1), 60000)
          return () => clearInterval(timer)
        }, [onPlan, plan])
        if (!onPlan || !plan?.connected) return null
        const windows = plan.windows || []
        const free = isFreeOnPlan(plan, splitKey(key).model)
        if (!windows.length && !free && !balanceShown(plan)) return null
        const canBuy = plan.personal === true || plan.role === 'owner' || plan.role === 'admin'
        const visible = expanded ? windows : windows.filter((w) => w.seconds === 18000 || w.seconds === 604800 || (w.seconds === 86400 && w.pct >= LIMIT_NEAR)) // the 24-hour one shows once it is nearly spent, or the panel would say « 0 % » under a notice that says 75 %
        const now = Date.now()
        return h('div', { className: 'kbus-inline', 'data-kb': 'kybernos-usage-card' },
          free ? h('div', { className: 'kbus-line' }, L('freeOnPlan', { model: nameOfId(splitKey(key).model) })) : null,
          visible.map(w => {
            const id = w.kind + ':' + w.seconds
            const when = panelWhen(w, now)
            const short = w.seconds === 18000 ? '5h' : w.seconds === 86400 ? '24h' : (isFrench() ? '7j' : '7d')
            const name = expanded ? w.label : (w.kind === 'pool' ? L('teamPool', { w: short }) : short)
            const pct = w.pct + (isFrench() ? NB : '') + '%'
            const detail = w.empty ? L(w.cap ? 'limitNoneCap' : 'limitNone') : [L('leftPct', { pct: (100 - w.pct) + (isFrench() ? NB : '') + '%' }), when?.full].filter(Boolean).join(' · ')
            return h('details', { key: id, open: (hovered ?? pinned) === id, className: 'kbus-q ' + (w.exhausted ? 'err' : (w.pct >= LIMIT_NEAR ? 'warn' : 'ok')),
              onPointerEnter: e => { if (e.pointerType === 'mouse') setHovered(id) },
              onPointerLeave: () => setHovered(null),
              onKeyDown: e => { if (e.key === 'Escape') { setHovered(null); setPinned(null) } }
            },
              h('summary', { onClick: e => { e.preventDefault(); setHovered(null); setPinned(pinned === id ? null : id) } }, h('span', { className: 'kbus-qr' }, h('span', null, name), when ? h('small', null, when.short) : null, h('b', null, w.empty ? L('noAllowance') : pct)),
                w.empty ? null : h('span', { className: 'kbus-meter', 'data-kb': 'kybernos-usage-window' }, h('i', { style: { width: w.pct + '%' } }))),
              h('div', { className: 'kbus-when' }, detail))
          }),
          h('div', { className: 'kbus-more' }, h('span', null, plan.name || ''),
            h('button', { type: 'button', 'data-kb': 'kybernos-usage-pill', 'data-act': 'toggle-limits', 'aria-expanded': expanded, onClick: () => setExpanded(!expanded) }, expanded ? L('reduceLimits') : L('expandLimits'))),
          expanded ? h(React.Fragment, null,
            windows.length && windows.every((w) => w.empty && !w.exhausted) ? h('div', { className: 'kbus-line' }, L('onCreditLine')) : null,
            windows.length ? h(RollingNote, { windows }) : null,
            balanceShown(plan) ? h(BalanceRow, { beside: plan.beside, blocked: plan.blocked }) : null,
            h(PlanHistory),
            h('div', { className: 'kbus-more' }, h('button', { type: 'button', 'data-act': 'see-all', onClick: () => openUsageSettings() }, L('seeAll'))),
            canBuy ? h('div', { className: 'kbus-actions' },
              h('button', { type: 'button', className: 'kbus-btn2', 'data-act': 'buy-credits', onClick: () => openTopup(plan) }, L('buyCredits')),
              h('button', { type: 'button', className: 'kbus-btn2', 'data-act': 'upgrade-plan', onClick: () => openPlans(plan) }, L('seePlans'))) : null) : null)
      }

      /** The context window as a row of the chat's metrics (what DSH's gauge under the composer said: its share, its tokens, what fills it); a click unfolds the detail. */
      function ContextRow (props) {
        const up = typeof props.useProjection === 'function' ? props.useProjection : null
        const pressure = up !== null ? up('contextPressure') : undefined
        const breakdown = up !== null ? up('contextBreakdown') : undefined
        const sessionId = props.sessionId
        const [open, setOpen] = React.useState(false)
        const [insight, setInsight] = React.useState(null)
        useLangTick()
        React.useEffect(() => {
          if (!open || typeof sessionId !== 'string' || sessionId === '') return undefined
          let alive = true
          getJson('/kybernos-usage/context?session=' + encodeURIComponent(sessionId)).then((d) => { if (alive && isObj(d) && d.ok === true) setInsight(d) })
          return () => { alive = false }
        }, [open, sessionId])
        const c = contextOf(pressure)
        if (c === null) return null
        const parts = isObj(breakdown) ? [[L('ctxPrompt'), num(breakdown.systemTokens)], [L('ctxToolDefs'), num(breakdown.toolsTokens)], [L('ctxMessages'), num(breakdown.messageTokens)]].filter((x) => x[1] !== null && x[1] > 0) : []
        const label = L('rowContext') + ' ' + c.percent + NB + '%'
        return h(React.Fragment, null,
          h('div', { className: 'kbcm-row kbus-mrow', 'data-kb': 'context-row' },
            h('dt', null, L('rowContext')),
            h('dd', null, h('button', { type: 'button', className: 'kbus-pill kbus-mpill' + (c.percent >= 90 ? ' is-err' : (c.percent >= LIMIT_NEAR ? ' is-warn' : '')), 'aria-expanded': open ? 'true' : 'false', 'data-act': 'context', 'aria-label': label, title: label, onClick: () => setOpen(!open) },
              h('span', { className: 'kbus-ico' }, h(Ring, { pct: c.percent })), h('span', { className: 'kbus-n' }, c.percent + NB + '%'), h('span', { className: 'kbus-of' }, '~' + fmtTok(c.used) + ' / ' + fmtTok(c.window))))),
          open ? h('div', { className: 'kbus-ctx', 'data-kb': 'context-detail' },
            h('div', { className: 'kbus-capacity' }, h('span', null, L('ctxInUse')), h('strong', null, fmtTok(c.used) + ' tokens')),
            h('div', { className: 'kbus-capacity' }, h('span', null, L('ctxAvailable')), h('strong', null, fmtTok(Math.max(0, c.window - c.used)) + ' tokens')),
            h('div', { className: 'kbus-meter', 'aria-hidden': true }, h('i', { style: { width: c.percent + '%' } })),
            parts.length > 0 ? h('ul', { className: 'kbus-leg' }, parts.map((x, i) => h('li', { key: i }, h('span', { className: 'd', style: { background: ['var(--dsw-static-neutral-500,#8a9096)', 'var(--dsw-static-amber-500,#f59e0b)', 'var(--dsw-static-deepseek-500,#4176e6)'][i] } }), h('span', null, x[0]), h('span', { className: 't' }, fmtTok(x[1])), h('span', { className: 'c' }, fmtPct(x[1] / Math.max(1, c.window)))))) : null,
            h(ContextInsightBlock, { insight })) : null)
      }
      /** DSH's own reading of the context window (contextOccupancy of dsh-client-ui-conversation): the projected tokens, else the measured ones, over the window. */
      const contextOf = (p) => {
        if (!isObj(p)) return null
        const used = num(p.projectedTokens) !== null ? num(p.projectedTokens) : num(p.pressureTokens)
        const win = num(p.contextWindow)
        if (used === null || win === null || win <= 0) return null
        return { percent: Math.min(100, Math.round(used / win * 100)), used, window: win }
      }
      /** What the chat's metrics (Session panel, core bundle) draw after their own rows: context only. */
      function Metrics (props) {
        const p = isObj(props) ? props : {}
        return h('dl', { className: 'kbcm-grid kbus-metrics', 'data-kb': 'usage-metrics' }, h(ContextRow, p))
      }

      /** Read-only context composition breakdown for the active session window. */
      function ContextInsightBlock ({ insight }) {
        if (!isObj(insight) || !isObj(insight.active) || !(insight.active.totalTokens > 0)) return null
        const a = insight.active
        const total = a.totalTokens
        const rows = [
          [L('ctxTools'), a.toolTokens | 0, 'var(--dsw-static-amber-500,#f59e0b)'],
          [L('ctxChat'), a.conversationTokens | 0, 'var(--dsw-static-deepseek-500,#4176e6)'],
          [L('ctxInjected'), a.injectedTokens | 0, 'var(--dsw-static-green-500,#22c55e)'],
          [L('ctxSystem'), a.systemTokens | 0, 'var(--dsw-static-neutral-500,#8a9096)']
        ].filter((r) => r[1] > 0)
        if (rows.length === 0) return null
        const topTools = Array.isArray(a.topTools) ? a.topTools.slice(0, 3).filter((t) => isObj(t) && t.tokens > 0) : []
        const topText = topTools.map((t) => String(t.name) + ' ' + fmtPct(t.tokens / total)).join(' · ')
        const compN = isObj(insight.compactions) ? (insight.compactions.count | 0) : 0
        const compShell = isObj(insight.compression) ? (insight.compression.compressedCount | 0) : 0
        return h('div', { style: { marginTop: 10 }, 'data-kb': 'kybernos-context-insight' },
          h('div', { className: 'kbus-hd' }, h('span', null, L('ctxBreakdown'))),
          h('div', { className: 'kbus-split', 'aria-hidden': 'true' },
            rows.map((r, i) => h('i', { key: i, style: { flex: Math.max(1, r[1]), background: r[2] } }))),
          h('ul', { className: 'kbus-leg' },
            rows.map((r, i) => h('li', { key: i },
              h('span', { className: 'd', style: { background: r[2] } }),
              h('span', null, r[0]),
              h('span', { className: 't' }, fmtTok(r[1])),
              h('span', { className: 'c' }, fmtPct(r[1] / total))))),
          topText !== '' ? h('p', { className: 'kbus-line', style: { marginTop: 6 } }, L('ctxTopTools', { list: topText })) : null,
          compN > 0 ? h('p', { className: 'kbus-line', style: { marginTop: 4 } }, compN === 1 ? L('ctxCompactions1') : L('ctxCompactions', { n: compN })) : null,
          compShell > 0 ? h('p', { className: 'kbus-line', style: { marginTop: 4 } }, compShell === 1 ? L('ctxCompressed1') : L('ctxCompressed', { n: compShell })) : null)
      }

      // ── the Settings page ────────────────────────────────────────────────────────────────────────────────────
      // Three tabs (owner's mock-up of 2026-12-25): what the plan has left, what the person's own keys cost, and the chats. The figures come first; what they mean is
      // behind an (i), and the use of the Kybernos models by day and by model opens from the window it belongs to.
      const PERIODS = { today: 1, 7: 7, 30: 30 }
      const mayBuy = (plan) => plan.personal === true || plan.role === 'owner' || plan.role === 'admin'
      /** The windows the page opens on: 5 hours, 7 days, a team's shared one, and any other that is close or used up. The rest is in the window's details. A plan with neither
       *  of the first two shows all it has. */
      const frontWindows = (windows) => {
        const front = windows.filter((w) => w.kind === 'pool' || w.seconds === 18000 || w.seconds === 604800 || w.exhausted === true || w.pct >= LIMIT_NEAR)
        return front.length > 0 ? front : windows
      }
      const leftOf = (w) => (w.empty === true ? L('noAllowance') : (w.pct >= 100 ? L('usedUp') : L('leftPct', { pct: (100 - w.pct) + (isFrench() ? NB : '') + '%' })))
      const barTone = (w) => (w.exhausted === true || w.pct >= 100 ? 'err' : (w.pct >= LIMIT_NEAR ? 'warn' : ''))
      /** Escape closes what is on top and leaves the Settings screen behind it alone: that one listens in capture too, so the event stops here. */
      const useEscape = (on, close) => React.useEffect(() => {
        if (on !== true) return undefined
        const key = (e) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopImmediatePropagation(); close() }
        window.addEventListener('keydown', key, true)
        return () => window.removeEventListener('keydown', key, true)
      }, [on])
      /** The (i) after a title: its text opens on a press, and closes on a press elsewhere or on Escape. */
      function Info ({ text }) {
        const [at, setAt] = React.useState(null)
        const box = React.useRef(null)
        const close = () => setAt(null)
        useEscape(at !== null, close)
        React.useEffect(() => {
          if (at === null) return undefined
          const away = (e) => { if (box.current !== null && !box.current.contains(e.target)) close() }
          document.addEventListener('pointerdown', away, true)
          return () => document.removeEventListener('pointerdown', away, true)
        }, [at])
        // The text hangs from the button, pulled back so that it never leaves the window.
        const open = () => {
          const r = box.current === null ? { left: 0, width: 0 } : box.current.getBoundingClientRect()
          const zoom = r.width > 0 && box.current.offsetWidth > 0 ? r.width / box.current.offsetWidth : 1 // a phone's Settings page is zoomed
          const width = Math.min(300, (window.innerWidth - 24) / zoom)
          setAt({ width, left: Math.min(0, (window.innerWidth - 12 - r.left) / zoom - width) })
        }
        return h('span', { className: 'kbus-info', ref: box },
          h('button', { type: 'button', className: 'kbus-ib', 'data-act': 'info', 'aria-label': L('infoLabel'), 'aria-expanded': at !== null ? 'true' : 'false', onClick: () => (at === null ? open() : close()) }, svg(ICON.info, 15)),
          at !== null ? h('span', { className: 'kbus-tip', role: 'note', style: { width: at.width + 'px', left: at.left + 'px' } }, text) : null)
      }
      /** A dialog over the page: the browser's own (it keeps the focus and stands above the Settings screen), a sheet from the bottom on a phone. */
      function Sheet ({ title, onClose, children, name }) {
        const ref = React.useRef(null)
        useEscape(true, onClose)
        React.useEffect(() => { try { if (ref.current !== null && !ref.current.open) ref.current.showModal() } catch (e) { /* no modal dialogs here: it is drawn in the page */ } }, [])
        return h('dialog', { ref, className: 'kbus-sheet', 'data-kb': name, 'aria-label': title, onCancel: (e) => { e.preventDefault(); onClose() }, onClick: (e) => { if (e.target === e.currentTarget) onClose() } },
          h('div', { className: 'kbus-sheet-in' },
            h('header', null, h('h3', null, title), h('button', { type: 'button', className: 'kbus-ib', 'data-act': 'close', 'aria-label': L('close'), onClick: onClose }, svg(ICON.x, 14))),
            children))
      }
      const periodSeg = (period, setPeriod) => h('span', { className: 'kbus-seg', role: 'group', 'aria-label': L('periodLabel') },
        [['today', L('pToday')], ['7', L('p7')], ['30', L('p30')]].map((x) => h('button', { key: x[0], type: 'button', 'data-act': 'period-' + x[0], 'aria-pressed': period === x[0] ? 'true' : 'false', onClick: () => setPeriod(x[0]) }, x[1])))
      const barChart = (label, daily, peak, valueOf, say, today) => h('div', { className: 'kbus-chart' },
        h('div', { className: 'kbus-bars', role: 'img', 'aria-label': label },
          daily.map((d) => h('span', { key: d.day, className: 'b' + (d.day === today ? ' today' : ''), title: d.day + ' · ' + say(valueOf(d)), style: { height: Math.max(2, peak > 0 ? valueOf(d) / peak * 100 : 2) + '%' } }))),
        h('div', { className: 'kbus-axis' }, h('span', null, daily.length > 0 ? daily[0].day.slice(5) : ''), h('span', null, L('pToday'))))
      /** A line of a list: a name (and its (i)), a figure, an action. */
      const lineRow = (key, name, value, action, info) => h('div', { className: 'kbus-row two', key, 'data-kb': key },
        h('div', { className: 'nm' }, name, info !== undefined ? h(Info, { text: info }) : null), h('b', null, value), action || null)
      const noteCard = (text) => h('div', { className: 'kbus-card kbus-top' }, h('p', { className: 'kbus-line', style: { margin: 0 } }, text))
      /** The ledger is being read, or could not be: what a tab says then; null once it is there. */
      const ledgerState = (summary, retry) => (summary === undefined ? noteCard(L('loading'))
        : (summary === null ? h('div', { className: 'kbus-banner', role: 'alert' }, h('span', null, L('readFail')), h('button', { type: 'button', className: 'kbus-btn2', 'data-act': 'retry', onClick: retry }, L('retry'))) : null))

      /** Tab 1: what is left of the plan, and the money beside it. `openWindow(w)` shows the details of a window. */
      function PlanTab ({ plan, openWindow }) {
        if (plan === undefined) return noteCard(L('loading'))
        if (plan === null) return noteCard(L('planUnavailable'))
        if (plan.connected === false) {
          return h('div', { className: 'kbus-card kbus-top' }, h('h4', null, L('planConnect')),
            h('button', { type: 'button', className: 'kbus-btn2', 'data-act': 'sign-in', style: { marginTop: 12 }, onClick: () => { try { window.dispatchEvent(new CustomEvent('kybernos-cloud:open')) } catch (e) { /* the cloud window is not mounted */ } } }, L('signIn')))
        }
        const canBuy = mayBuy(plan)
        const addBudget = () => h('button', { type: 'button', className: 'kbus-btn2', 'data-act': 'buy-credits', onClick: () => openTopup(plan) }, svg(ICON.plus, 13), L('buyCredits'))
        const near = limitState(plan) === 'near' ? bindingWindow(plan.windows) : null
        const minutes = planStore.at > 0 ? Math.floor((Date.now() - planStore.at) / 60000) : 0
        const beside = isObj(plan.beside) ? plan.beside : {}
        const gift = isObj(beside.gift) ? beside.gift : null
        const added = addedShown(plan.beside, plan.blocked)
        // Zero is « None », not « $0.00 »: beside a window at 55 % that figure read as « you are out » (UX-08). `addedShown` keeps it for a blocked payment, where it is the reason.
        const addedText = added !== null ? dollars(added) : (isObj(plan.beside) ? L('budgetNone') : '—')
        return h('div', { 'data-kb': 'kybernos-usage-plan' },
          near !== null ? h('div', { className: 'kbus-banner', role: 'status' }, h('span', null, L('limitNear', { pct: near.pct + (isFrench() ? NB : '') + '%', window: near.short })), canBuy ? addBudget() : null) : null,
          h('section', { className: 'kbus-sec', 'data-kb': 'kybernos-usage-limits' },
            h('h3', null, L('limitsTitle'), h(Info, { text: L('limitsLead') + ' ' + (minutes < 1 ? L('updatedNow') : L('updatedAgo', { n: minutes })) + '.' })),
            h('div', { className: 'kbus-wins' }, frontWindows(plan.windows).map((w) => {
              const when = whenSentence(w)
              return h('button', { key: w.kind + w.seconds, type: 'button', className: 'kbus-card kbus-win', 'data-act': 'open-window', onClick: () => openWindow(w) },
                h('span', { className: 'kbus-r' }, h('span', null, windowName(w)), svg(ICON.go, 13)),
                h('b', { className: 'left ' + (w.empty === true ? 'none' : barTone(w)) }, leftOf(w)),
                w.empty === true ? null : h('span', { className: 'kbus-meter ' + barTone(w), 'data-kb': 'kybernos-usage-window' }, h('i', { style: { width: w.pct + '%' } })),
                when !== null ? h('span', { className: 'kbus-when', 'data-kb': 'kybernos-usage-when' }, when) : null)
            }))),
          h('section', { className: 'kbus-sec' },
            h('h3', null, L('budgetLabel')),
            h('div', { className: 'kbus-list' },
              lineRow(added !== null ? 'kybernos-usage-added' : 'kybernos-usage-no-added', L('balance'), addedText, canBuy ? addBudget() : null, L('addedInfo')),
              gift !== null ? lineRow('kybernos-usage-gift', L('gift'), gift.over === true ? L('giftOver') : (gift.used === null ? '—' : L('giftUsed', { pct: Math.max(0, 100 - gift.used) }))) : null),
            canBuy ? null : h('p', { className: 'kbus-line kbus-need' }, L('limitAsk'))))
      }

      /** The details of one window: how much, when it frees up, the Kybernos models by day and by model, and the plan's other limits. */
      function WindowSheet ({ w, plan, summary, use, period, setPeriod, retry, onClose }) {
        const when = whenSentence(w)
        const shown = frontWindows(plan.windows)
        const others = plan.windows.filter((x) => shown.indexOf(x) < 0)
        const state = ledgerState(summary, retry)
        const top = use === null ? 1 : Math.max(1, ...use.rows.map((r) => r.tokens))
        return h(Sheet, { title: windowName(w), onClose, name: 'kybernos-usage-window-details' },
          h('div', { className: 'kbus-r' }, h('span', null, w.empty === true ? L('noAllowance') : L('usedPct', { pct: w.pct + (isFrench() ? NB : '') + '%' })), when !== null ? h('span', { className: 'kbus-when' }, when) : null),
          w.empty === true ? null : h('div', { className: 'kbus-meter ' + barTone(w) }, h('i', { style: { width: w.pct + '%' } })),
          h('section', { className: 'kbus-sec' },
            h('h3', null, L('planSec'), h(Info, { text: L('planNote') + (rollingShown(plan.windows) ? ' ' + L('rolling') : '') }), h('span', { className: 'kbus-end' }, periodSeg(period, setPeriod))),
            state !== null ? state : (use.tokens === 0 ? h('p', { className: 'kbus-line', 'data-kb': 'kybernos-usage-plan-empty' }, L('planEmpty')) : h('div', { 'data-kb': 'kybernos-usage-plan-models' },
              use.daily.length > 1 ? barChart(L('planPerDay'), use.daily, use.peak, (d) => d.tokens, (n) => fmtTok(n) + ' tokens', summary.period.to) : null,
              h('div', { className: 'kbus-list', 'data-kb': 'kybernos-usage-plan-list' }, use.rows.map((r) => h('div', { className: 'kbus-row', key: r.key },
                h('div', { className: 'nm', title: r.model }, r.model),
                h('div', { className: 'sh' }, h('i', { style: { width: (r.tokens / top * 100) + '%' } })),
                h('div', { className: 'am' }, fmtTok(r.tokens)))))))),
          others.length > 0 ? h('section', { className: 'kbus-sec', 'data-kb': 'kybernos-usage-other-limits' },
            h('h3', null, L('otherLimits')),
            h('div', { className: 'kbus-list' }, others.map((x) => lineRow('w' + x.kind + x.seconds, windowName(x), leftOf(x))))) : null)
      }

      /** Tab 2: what the person's own keys and local models cost, counted on this computer. */
      function OwnTab ({ summary, agg, period, setPeriod, budget, used, editBudget, retry }) {
        const state = ledgerState(summary, retry)
        const limit = budget.usd === '' ? null : Number(budget.usd)
        const monthly = h('section', { className: 'kbus-sec', 'data-kb': 'kybernos-usage-budget' },
          h('h3', null, L('budget')),
          h('div', { className: 'kbus-list' }, lineRow('kybernos-usage-monthly', limit === null ? L('budgetNone') : L('budgetMonth', { b: fmtMoney(limit) }), used === null ? '' : L('usedPct', { pct: fmtPct(used) }),
            h('button', { type: 'button', className: 'kbus-btn2', 'data-act': 'edit-budget', onClick: editBudget }, limit === null ? L('budgetSet') : L('budgetEdit')), L('budgetNote'))))
        if (state !== null) return state
        const head = h('div', { className: 'kbus-top' }, periodSeg(period, setPeriod))
        if (agg.ownTokens === 0) return h('div', null, head, h('div', { className: 'kbus-empty', 'data-kb': 'kybernos-usage-empty' }, h('b', null, L('emptyTitle')), L('emptyLine')), monthly)
        const rows = agg.rows.filter((r) => r.kind !== 'plan')
        const top = Math.max(0.000001, ...rows.map((r) => (r.cost === null ? 0 : r.cost)))
        const before = Object.keys(summary.before || {}).reduce((n, k) => n + tsum(summary.before[k]), 0)
        const about = [L('ownInfo'), agg.unknownTokens > 0 ? L('unknownNote') : '', before > 0 ? L('beforeNote', { tokens: fmtTok(before) }) : '', summary.since !== null ? L('sinceNote', { day: summary.since }) : ''].filter((x) => x !== '').join(' ')
        const kpi = (label, value, sub) => h('div', { className: 'kbus-kpi' }, h('div', { className: 'l' }, label), h('div', { className: 'v' }, value), sub ? h('div', { className: 's' }, sub) : null)
        return h('div', null, head,
          h('div', { className: 'kbus-kpis' }, kpi(L('kCost'), fmtMoney(agg.cost)), kpi(L('kTokens'), fmtTok(agg.ownTokens)), kpi(L('kCache'), fmtPct(agg.cacheShare), L('kSaved', { saved: fmtMoney(agg.saved) }))),
          agg.daily.length > 1 ? h('section', { className: 'kbus-sec' }, h('h3', null, L('perDay')), barChart(L('perDay'), agg.daily, agg.peak, (d) => d.cost, fmtMoney, summary.period.to)) : null,
          h('section', { className: 'kbus-sec' },
            h('h3', null, L('byModel'), h(Info, { text: about })),
            h('div', { className: 'kbus-list', 'data-kb': 'kybernos-usage-list' }, rows.map((r) => h('div', { className: 'kbus-row', key: r.key },
              h('div', { className: 'nm', title: r.model }, r.model, h('small', null, fmtTok(r.tokens) + ' tokens · ' + (r.provider || '—'))),
              h('div', { className: 'sh' }, r.kind === 'priced' ? h('i', { style: { width: (r.cost / top * 100) + '%' } }) : null),
              h('div', { className: 'am' }, r.kind === 'priced' ? fmtMoney(r.cost) : (r.kind === 'free' ? h('span', { className: 'kbus-chip free' }, L('freeChip')) : h('span', { className: 'kbus-chip warn' }, L('unknownChip')))))))),
          monthly)
      }

      /** Tab 3: the chats of the period, the latest first, each with its tokens and what it cost on the person's own keys. */
      function ChatsTab ({ chats, prices, period, setPeriod, retry }) {
        const state = ledgerState(chats, retry)
        const list = state !== null ? [] : (chats.sessions || []).map((s) => ({ s, c: sessionCost(s.models, prices), onPlan: Object.keys(s.models).some((k) => kindOf(k, null) === 'plan') }))
        const top = Math.max(1, ...list.map((x) => x.c.tokens))
        const chip = (x) => (x.c.unknown > 0 ? L('unknownChip') : (x.onPlan ? L('viaPlanChip') : L('freeChip')))
        return h('div', null,
          h('div', { className: 'kbus-top' }, periodSeg(period, setPeriod)),
          state !== null ? state : (list.length === 0 ? h('div', { className: 'kbus-empty' }, h('b', null, L('chatsEmpty'))) : h('div', { className: 'kbus-list', 'data-kb': 'kybernos-usage-chats' }, list.map((x) => h('div', { className: 'kbus-row', key: x.s.id },
            h('div', { className: 'nm', title: x.s.title || undefined }, x.s.title !== '' ? x.s.title : x.s.id.slice(0, 8), h('small', null, fmtTok(x.c.tokens) + ' tokens')),
            h('div', { className: 'sh' }, h('i', { style: { width: (x.c.tokens / top * 100) + '%' } })),
            h('div', { className: 'am' }, x.c.cost > 0 ? fmtMoney(x.c.cost) : h('span', { className: 'kbus-chip' }, chip(x))))))))
      }

      /** The monthly budget of the person's keys: the amount and the warning, saved together. `save` answers whether the host took it. */
      function BudgetSheet ({ budget, save, onClose }) {
        const [draft, setDraft] = React.useState(budget)
        const [failed, setFailed] = React.useState(false)
        const [busy, setBusy] = React.useState(false)
        const go = async () => { setBusy(true); setFailed(false); const done = await save(draft); setBusy(false); if (done) onClose(); else setFailed(true) }
        return h(Sheet, { title: L('budget'), onClose, name: 'kybernos-usage-budget-edit' },
          h('div', { className: 'kbus-field' },
            h('label', { htmlFor: 'kbus-budget' }, L('budgetLabel')),
            h('input', { id: 'kbus-budget', type: 'number', min: 0, step: 1, value: draft.usd, onChange: (e) => setDraft(Object.assign({}, draft, { usd: e.target.value })) }),
            h('span', null, L('budgetPerMonth'))),
          h('div', { className: 'kbus-field' },
            h('button', { type: 'button', className: 'kbus-sw', role: 'switch', 'aria-checked': draft.alert ? 'true' : 'false', 'aria-label': L('budgetAlert'), 'data-act': 'alert', onClick: () => setDraft(Object.assign({}, draft, { alert: !draft.alert })) }),
            h('span', null, L('budgetAlert'))),
          failed ? h('p', { className: 'kbus-line err', role: 'alert' }, L('saveFail')) : null,
          h('button', { type: 'button', className: 'kbus-btn', 'data-act': 'save-budget', disabled: busy, onClick: () => { void go() } }, L('save')))
      }

      function Page () {
        const [period, setPeriod] = React.useState('7')
        const [tab, setTab] = React.useState('plan')
        const [summary, setSummary] = React.useState(undefined) // undefined: loading · null: failed
        const [chats, setChats] = React.useState(undefined) // the summary of the chosen period, for its chats
        const [prices, setPrices] = React.useState({})
        const [plan, setPlan] = React.useState(planStore.value)
        const [budget, setBudget] = React.useState({ usd: '', alert: true })
        const [sheet, setSheet] = React.useState(null) // 'budget' · { seconds, kind } of a window
        const [, setTick] = React.useState(0)
        useLangTick()
        const days = PERIODS[period]
        const load = React.useCallback(() => {
          let alive = true
          setSummary(undefined)
          loadSummary(31, true).then(async (s) => {
            if (!alive) return
            if (s === null) { setSummary(null); return }
            const p = await loadPrices([...new Set(Object.keys(s.models).concat(...(s.sessions || []).map((x) => Object.keys(x.models))))])
            if (!alive) return
            setPrices(p); setSummary(s)
            setBudget({ usd: s.budget && s.budget.usd !== null ? String(s.budget.usd) : '', alert: !(s.budget && s.budget.alert === false) })
          })
          loadPlan(true).then((v) => { if (alive) setPlan(v) })
          return () => { alive = false }
        }, [])
        React.useEffect(() => { placeCss(); return load() }, [load])
        const loadChats = React.useCallback(() => {
          let alive = true
          setChats(undefined)
          loadSummary(days, true).then((s) => { if (alive) setChats(s) })
          return () => { alive = false }
        }, [days])
        React.useEffect(() => (tab === 'chats' ? loadChats() : undefined), [tab, loadChats])
        // The plan is read again every minute and as soon as a turn ends or a call is refused: « Updated … » stays true.
        React.useEffect(() => {
          let alive = true
          const read = (force) => loadPlan(force).then((v) => { if (alive) { setPlan(v); setTick((n) => n + 1) } })
          const timer = setInterval(() => { read(false) }, 60000)
          const again = () => { read(true) }
          window.addEventListener('kybernos-cloud:quota-read', again)
          return () => { alive = false; clearInterval(timer); window.removeEventListener('kybernos-cloud:quota-read', again) }
        }, [])

        // The 31-day summary is cut down to the chosen period here, so switching periods costs no request.
        const view = React.useMemo(() => {
          if (!isObj(summary)) return { agg: null, use: null }
          const cut = summary.daily.slice(summary.daily.length - days)
          const models = {}
          for (const d of cut) for (const k of Object.keys(d.models)) models[k] = addTo(models[k] === undefined ? zero() : models[k], d.models[k])
          return { agg: aggregate({ daily: cut, models }, prices), use: planUse({ daily: cut, models }) }
        }, [summary, prices, days])

        const saveBudget = async (asked) => {
          const usd = asked.usd === '' ? null : Number(asked.usd)
          const r = await postJson('/kybernos-usage/budget', { usd: usd === null || !Number.isFinite(usd) ? null : usd, alert: asked.alert })
          if (r === null || r.ok !== true) return false
          setBudget(asked)
          return true
        }
        // Budget: month to date against the figure the person set.
        const monthSpent = (() => {
          if (!isObj(summary)) return 0
          const ym = String(summary.period.to).slice(0, 7)
          let s = 0
          for (const d of summary.daily) { if (String(d.day).slice(0, 7) !== ym) continue; for (const k of Object.keys(d.models)) { if (kindOf(k, prices[k]) === 'priced') s += costOf(d.models[k], prices[k]) } }
          return s
        })()
        const b = budget.usd === '' ? null : Number(budget.usd)
        const used = b !== null && b > 0 ? monthSpent / b : null
        const overText = used === null || !budget.alert || used < 0.8 ? null : (used >= 1 ? L('budgetOver', { spent: fmtMoney(monthSpent), b: fmtMoney(b) }) : L('budgetNear', { pct: fmtPct(used) }))

        // The page's two description paragraphs live in the « ? » card (the Suite's Help takes them as `lead`); only without the Suite are they drawn under the title.
        const leadFallback = (cls, text) => { try { return typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? null : h('p', { className: cls }, text) } catch (e) { return h('p', { className: cls }, text) } }
        const on = isObj(plan) && plan.connected === true
        const opened = isObj(sheet) && on ? plan.windows.find((w) => w.seconds === sheet.seconds && w.kind === sheet.kind) : undefined
        const tabs = [['plan', L('planSec')], ['own', L('ownCard')], ['chats', L('tabChats')]]
        return h('div', { className: 'kbus-page', 'data-kb': 'kybernos-usage-page' },
          // The title and the Suite's « ? How it works » button (its card is help.json), in the one head every Settings page shares. The plan's name and « Upgrade plan » stand
          // beside it, not in its `after`: with a help button the shared head draws no `after`, and the plan's name was never seen.
          h('div', { className: 'kbus-head' },
            pageHead({ id: 'kybernos-usage', lead: [L('pageLead'), L('pageFor')], title: L('title') }),
            on && typeof plan.name === 'string' && plan.name !== '' ? h('span', { className: 'kbus-badge' }, plan.name) : null,
            on && mayBuy(plan) ? h('button', { type: 'button', className: 'kbus-btn2 kbus-end', 'data-act': 'see-plans', onClick: () => openPlans(plan) }, L('seePlans')) : null),
          leadFallback('kbus-lead', L('pageLead')),
          leadFallback('kbus-lead kbus-for', L('pageFor')),
          h('div', { className: 'kbus-tabs', role: 'tablist', 'aria-label': L('title') }, tabs.map((x) => h('button', { key: x[0], type: 'button', role: 'tab', 'data-act': 'tab-' + x[0], 'aria-selected': tab === x[0] ? 'true' : 'false', onClick: () => setTab(x[0]) }, x[1]))),
          overText !== null ? h('div', { className: 'kbus-banner', role: 'status' }, h('span', null, overText)) : null,
          h('div', { role: 'tabpanel' },
            tab === 'plan' ? h(PlanTab, { plan, openWindow: (w) => setSheet({ seconds: w.seconds, kind: w.kind }) }) : null,
            tab === 'own' ? h(OwnTab, { summary, agg: view.agg, period, setPeriod, budget, used, editBudget: () => setSheet('budget'), retry: load }) : null,
            tab === 'chats' ? h(ChatsTab, { chats, prices, period, setPeriod, retry: loadChats }) : null),
          opened !== undefined ? h(WindowSheet, { w: opened, plan, summary, use: view.use, period, setPeriod, retry: load, onClose: () => setSheet(null) }) : null,
          sheet === 'budget' ? h(BudgetSheet, { budget, save: saveBudget, onClose: () => setSheet(null) }) : null)
      }

      // ── the limit strip: under the composer, only when the plan's busiest window is close or used up ────────────────────────────
      // From LIMIT_NEAR: one line that says how much of which window is used (and what the next level of the plan gives), with a cross that hides it until that window has
      // room again. Used up: a panel that says when it opens again and the ways on (the next level, a key of one's own or a free model) beside the four windows.
      // It reads the same plan as the chip and asks the footer's meter to read again at the end of a turn (`kybernos-cloud:quota-read`), so neither lags behind the call.
      const TURN_SETTLE_MS = 2000
      const openPlans = (plan) => {
        // A phone app that lists a plans screen of its own draws the offers itself, as its account menu does (kybernos-mobile): a store subscription is never sold by the page.
        try { if (String(document.documentElement.getAttribute('data-kbmob-caps') || '').split(' ').indexOf('plans') >= 0) { window.location.assign('kybernos://plans'); return } } catch (e) { /* no document: the dialog below */ }
        try { const u = window.__KB_UPGRADE__; if (isObj(u) && typeof u.open === 'function') { u.open(); return } } catch (e) { /* the dialog is not mounted: the account page is next */ }
        try { window.dispatchEvent(new CustomEvent('kybernos-cloud:plan', { detail: { workspace_id: isObj(plan) ? plan.workspaceId : null } })) } catch (e) { /* no window events */ }
      }
      const openTopup = (plan) => {
        try { const u = window.__KB_UPGRADE__; if (isObj(u) && typeof u.open === 'function') { u.open('topup'); return } } catch (e) { /* fallback to plans */ }
        openPlans(plan)
      }
      const openUsageSettings = () => {
        try { if (typeof window.__KB_SETTINGS_PAGE__ === 'function') { window.__KB_SETTINGS_PAGE__(['kybernos-usage', 'usage']); return } } catch (e) { /* fallback */ }
        try { const f = window.__kbOpenDshSettings; if (typeof f === 'function') f() } catch (e) { /* closed */ }
      }
      const openOwnKey = () => {
        try { const u = window.__KB_UPGRADE__; if (isObj(u) && typeof u.settings === 'function' && u.settings() === true) return } catch (e) { /* the page is not reachable that way */ }
        try { const f = window.__kbOpenDshSettings; if (typeof f === 'function') f() } catch (e) { /* the Settings dialog stays closed */ }
      }
      function LimitStrip (props) {
        const up = typeof props.useProjection === 'function' ? props.useProjection : null
        const selection = up !== null ? up('modelSelection') : undefined
        const usage = up !== null ? up('tokenUsage') : undefined
        const model = isObj(selection) && isObj(selection.lastUsed) ? selection.lastUsed : null
        const onPlan = model !== null && String(model.provider || '').toLowerCase() === 'kybernos'
        const plan = usePlan(onPlan)
        const [, bump] = React.useState(0)
        const [pitch, setPitch] = React.useState(pitchStore.value) // undefined: not read · null: nothing to offer · the next level
        useLangTick()
        // On a free Kybernos model the chat goes on whatever the budget says: no strip (owner, 2026-12-09).
        const state = onPlan && !isFreeOnPlan(plan, String(model.model || '')) ? limitState(plan) : null
        const shown = state === 'out' || state === 'near'
        React.useEffect(() => { placeCss() }, [])
        React.useEffect(() => { if (isObj(plan) && Array.isArray(plan.windows)) forgetHidden(plan.windows) }, [plan])
        // The next level is asked for only when there is something to say, and again when the plan changes (a purchase moves the person up).
        const planKey = isObj(plan) && isObj(plan.spacePlan) ? String(plan.spacePlan.key) + '|' + String(plan.spacePlan.label) : ''
        React.useEffect(() => {
          if (!shown) return undefined
          let alive = true
          loadPitch().then((v) => { if (alive) setPitch(v) })
          return () => { alive = false }
        }, [shown, planKey])
        // The end of a turn: the counters of the chat stop moving. Not at mount, and only on a Kybernos model (an own key is not counted by the server).
        const sig = isObj(usage) ? [usage.uncachedInputTokens, usage.outputTokens, usage.cacheReadTokens, usage.cacheWriteTokens].join('|') : ''
        const seen = React.useRef(null)
        React.useEffect(() => {
          if (!onPlan) { seen.current = null; return undefined }
          if (seen.current === null) { seen.current = sig; return undefined }
          if (seen.current === sig) return undefined
          seen.current = sig
          const id = setTimeout(() => { try { window.dispatchEvent(new Event('kybernos-cloud:quota-read')) } catch (e) { /* no window events */ } }, TURN_SETTLE_MS)
          return () => clearTimeout(id)
        }, [sig, onPlan])
        if (!shown) return null

        const w = bindingWindow(plan.windows)
        const canBuy = plan.personal === true || plan.role === 'owner' || plan.role === 'admin'
        const offer = canBuy && isObj(pitch) ? pitch : null
        const times = offer !== null && offer.times !== null ? decimal(String(offer.times)) : null

        if (state === 'near') {
          if (isHidden(w.seconds)) return null
          const text = L('limitNear', { pct: w.pct + NB + '%', window: w.short }) + (times !== null ? ' ' + L('limitPitch', { name: offer.name, n: times }) : '')
          return h('div', { className: 'kbus-strip near', role: 'status', 'data-kb': 'limit-strip', 'data-state': 'near' },
            h('div', { className: 'kbus-strip-row' },
              h(Ring, { pct: w.pct }),
              h('span', { className: 'kbus-strip-t' }, text),
              offer !== null ? h('button', { type: 'button', className: 'kbus-strip-act', 'data-kb': 'limit-plans', onClick: () => openPlans(plan) }, L('limitPlans')) : null,
              h('button', { type: 'button', className: 'kbus-strip-x', 'data-kb': 'limit-hide', 'aria-label': L('limitHide'), title: L('limitHide'), onClick: () => { hide(w.seconds); bump((n) => n + 1) } }, svg(ICON.x, 12))))
        }

        const back = backSentence(w)
        const price = offer === null || offer.price === null ? null
          : (offer.yearly ? L('limitUpgradeYear', { price: offer.price }) : L('limitUpgradeMonth', { price: offer.price }))
        const upgradeSub = price === null ? null : (times !== null ? L('limitUpgradeMore', { price, n: times }) : price)
        return h('div', { className: 'kbus-strip out', role: 'status', 'data-kb': 'limit-strip', 'data-state': 'out' },
          h('div', { className: 'kbus-strip-row' },
            h(Ring, { pct: 100 }),
            h('span', { className: 'kbus-strip-t' }, h('b', null, w.empty !== true ? L('limitOut', { window: w.short }) : (w.cap === true ? L('limitNoneCap') : L('limitNone'))), w.empty !== true && back !== null ? ' ' + back : '')),
          h('div', { className: 'kbus-paths' },
            offer !== null ? h('button', { type: 'button', className: 'kbus-path primary', 'data-kb': 'limit-upgrade', onClick: () => openPlans(plan) },
              h('b', null, L('limitUpgrade', { name: offer.name })), upgradeSub !== null ? h('small', null, upgradeSub) : null) : null,
            h('button', { type: 'button', className: 'kbus-path', 'data-kb': 'limit-own', onClick: openOwnKey },
              h('b', null, L('limitOwn')), h('small', null, L('limitOwnSub')))),
          canBuy ? null : h('p', { className: 'kbus-strip-ask', 'data-kb': 'limit-ask' }, L('limitAsk')),
          // The four windows by their short names (« 5 h », « 24 h », « 7 jours »): the card's long « rolling window » label would wrap in the half-width columns.
          h(LimitRows, { windows: plan.windows.map((x) => (x.kind === 'pool' ? x : Object.assign({}, x, { label: x.short }))) }))
      }

      return {
        name: 'kybernos-usage',
        inject: ['slots'],
        __test: { S, L, kt, fmtMoney, fmtTok, fmtPct, priceOf, costOf, saved, kindOf, aggregate, planUse, sessionCost, windowView, tone, splitKey, FREE_PROVIDERS, CSS, panelWhen, contextOf, Metrics, PlanSection, PlanHistory, ContextRow, Reporter, freeIdsOf, isFreeOnPlan, nameOfId, reportOne, storeSignature, ContextInsightBlock, PlanTab, OwnTab, ChatsTab, WindowSheet, BudgetSheet, frontWindows, loadPlan, planStore, BalanceRow, balanceShown, LIMIT_NEAR, bindingWindow, limitState, LimitRows, RollingNote, whenAt, whenSentence, backSentence, isHidden, hide, forgetHidden, pitchStore, LimitStrip, TURN_SETTLE_MS },
        apply (ctx) {
          // The dock keeps an invisible probe that books what every session used. The id must NOT be `kybernos-usage`: the core's usage probe already registers
          // that id in this slot. Context pressure is drawn in the chat's metrics of the Session panel (owner, 2026-12-11), which the core bundle owns: it draws
          // `window.__KB_USAGE_METRICS__` after its own rows, with the panel's props (useProjection, sessionId).
          ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'kybernos-usage-chip', order: 6 },
            (props) => { try { return h(Reporter, props || {}) } catch (e) { return null } }
          )), 'kybernos-usage: usage probe in the composer dock')
          ctx.effect(() => {
            window.__KB_USAGE_METRICS__ = Metrics
            return () => { if (window.__KB_USAGE_METRICS__ === Metrics) delete window.__KB_USAGE_METRICS__ }
          }, 'kybernos-usage: context in the chat metrics')
          ctx.effect(() => ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register(
            { name: 'conversation.session.panel.section', id: 'kybernos-plan-usage', order: 14, label: () => L('rowPlan') },
            (props) => h(PlanSection, props || {})
          )), 'kybernos-usage: inline plan limits')
          // The strip comes last in the row (after the pills of the other bundles, order 85 to 91) and takes a line of its own while it shows.
          ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'kybernos-usage-limit', order: 99 },
            (props) => { try { return h(LimitStrip, props || {}) } catch (e) { return null } }
          )), 'kybernos-usage: limit strip in the composer dock')
          ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register(
            { name: 'settings.section', id: 'kybernos-usage', order: 32, label: 'Usage' },
            () => { try { return h(Page) } catch (e) { return null } }
          )), 'kybernos-usage: settings page')
        }
      }
    } catch (error) {
      try { console.error('[kybernos-usage] load failed — plugin disabled, GUI preserved', error) } catch (e) { /* no console */ }
      return { apply () { /* disabled after a load error */ } }
    }
  }
})
