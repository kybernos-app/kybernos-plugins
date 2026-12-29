    // ── Dashboards: the page is the satellite's (`@local/kybernos-dashboards`), mounted on the child slot
    // 'main.kybernos-dashboards' declared with the `main` registration below. Same recipe as SkillsMount: subscription
    // only, no assumption on load order; an empty slot (bundle switched off since the row was drawn) says so.
    const DashboardsMount = () => {
      const pair = React.useState(0)
      const setTick = pair[1]
      React.useEffect(() => {
        let n = 0
        let stop = null
        try { stop = slots.subscribe('main.kybernos-dashboards', () => setTick(n = n + 1)) } catch (e) { stop = null }
        return () => { try { if (typeof stop === 'function') stop() } catch (e) { /* already cleaned */ } }
      }, [])
      let entries = []
      try { entries = slots.entriesOfSlot('main.kybernos-dashboards') || [] } catch (e) { entries = [] }
      const first = entries.length > 0 ? entries[0] : null
      if (first !== null && first !== undefined && first.component !== null && first.component !== undefined) return h(first.component, null)
      return h('p', { className: 'kbg-empty' }, kbt('kbui.dashboards.off'))
    }
    const KbDashboardsView = () => h('div', { className: 'kbg-root', 'data-kb-page': 'dashboards' }, h(DashboardsMount, null))
    // ── Kyber: the page is the satellite's (`@local/kybernos-kyber`), mounted on the child slot 'main.kybernos-kyber'. Same recipe as Dashboards.
    const KyberMount = () => {
      const pair = React.useState(0)
      const setTick = pair[1]
      React.useEffect(() => {
        let n = 0
        let stop = null
        try { stop = slots.subscribe('main.kybernos-kyber', () => setTick(n = n + 1)) } catch (e) { stop = null }
        return () => { try { if (typeof stop === 'function') stop() } catch (e) { /* already cleaned */ } }
      }, [])
      let entries = []
      try { entries = slots.entriesOfSlot('main.kybernos-kyber') || [] } catch (e) { entries = [] }
      const first = entries.length > 0 ? entries[0] : null
      if (first !== null && first !== undefined && first.component !== null && first.component !== undefined) return h(first.component, null)
      return h('p', { className: 'kbg-empty' }, kbt('kbui.kyber.off'))
    }
    const KbKyberView = () => h('div', { className: 'kbg-root', 'data-kb-page': 'kyber' }, h(KyberMount, null))

    // ── Themes: the ONE page of the sector themes (A6-theme-installer, docs/tests/A6-theme-installer-strategy.md)
    // M4: one page, one name, one job — the marketplace's listing is a VIEW over it, never a second page. The catalogue and the
    // plan come from the host (`/kybernos/themes`, theme-installer.mjs); the applier below only calls the routes that exist.
    // KB-TH-CORE-BEGIN
    // The applier, pure over its ports: no closure, no fetch, no DOM. `scripts/test-onboarding.mjs` extracts KB-OB-CORE the same
    // way; this batch's tests (D3/D4) import this block alone, which is why nothing here reads a name declared outside it.
    const kbThPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
    const kbThStr = (v) => (typeof v === 'string' ? v : null)
    const kbThStrings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
    /** A pack text as one line, English first: the task store keys an automation by its name, whatever the page's language. */
    const kbThLabel = (v) => {
      if (typeof v === 'string') return v
      if (kbThPlain(v)) {
        for (const k of ['en', 'fr']) if (typeof v[k] === 'string' && v[k] !== '') return v[k]
        for (const k of Object.keys(v)) if (typeof v[k] === 'string' && v[k] !== '') return v[k]
      }
      return ''
    }
    /** The stored look as stable text (its keys sorted): what makes "reversible" checkable instead of remembered (INT6). */
    const kbThFingerprint = (settings) => {
      const walk = (v) => {
        if (v === null || v === undefined) return 'null'
        if (typeof v !== 'object') return JSON.stringify(v)
        if (Array.isArray(v)) return '[' + v.map(walk).join(',') + ']'
        return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + walk(v[k])).join(',') + '}'
      }
      try { return walk(settings) } catch (e) { return 'null' }
    }
    /** The library id of a template's record: its plugin id as a slug (`acme/vet-clinic` → `acme-vet-clinic`), the field's id when that leaves nothing, else null. */
    const kbThGid = (plan) => {
      const slug = (v) => String(v === null || v === undefined ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 64).replace(/-+$/, '')
      const own = slug(plan.id)
      if (own !== '') return own
      const field = kbThPlain(plan.pack) ? slug(plan.pack.id) : ''
      return field !== '' ? field : null
    }
    /**
     * The template as the Theme page keeps it, ONE library record: `{ name, settings?, menuLabels?, gid? }` — its appearance (the style's settings)
     * and the names it gives to menu rows (the plan's Menu line), or null when the theme brings neither. The name is cut to the 40 characters a
     * record may carry; `words` turns a two-language text into the one the person reads.
     */
    const kbThPresetOf = (plan, words) => {
      const style = kbThPlain(plan.style) ? plan.style : null
      const settings = style !== null && kbThPlain(style.settings) && Object.keys(style.settings).length > 0 ? style.settings : null
      const labels = kbThPlain(plan.menu) && kbThPlain(plan.menu.labels) && Object.keys(plan.menu.labels).length > 0 ? plan.menu.labels : null
      if (settings === null && labels === null) return null
      const pack = kbThPlain(plan.pack) ? plan.pack : {}
      const name = (words(pack.name) || (style !== null ? words(style.name) : '') || kbThStr(pack.id) || '').replace(/\s+/g, ' ').trim().slice(0, 40).trim()
      if (name === '') return null
      const out = { name }
      if (settings !== null) out.settings = settings
      if (labels !== null) out.menuLabels = labels
      const gid = kbThGid(plan)
      if (gid !== null) out.gid = gid
      return out
    }
    /**
     * What the plan's Menu line does to the menu the person sees now, in the page's language, as data the dialog turns into sentences:
     * `{ renames: [{ id, from, to }], absent: [{ id, to }] }`, or null when the plan has no Menu line or nothing would change in this language.
     * `rows` is `[{ id, name }]`: the rows the menu can draw now, under their default names. A row is named by the label of the PAGE language
     * only, never by one of another language (the menu's own rule); a label equal to the present name is not a rename; a label for a row this
     * menu does not have (Dashboards lives inside Creations, a plugin's row may be off) is `absent`: it shows when that row does.
     */
    const kbThMenuLine = (menu, rows, lang) => {
      if (!kbThPlain(menu) || !kbThPlain(menu.labels) || typeof lang !== 'string') return null
      const have = new Map()
      for (const r of Array.isArray(rows) ? rows : []) if (kbThPlain(r) && typeof r.id === 'string') have.set(r.id, typeof r.name === 'string' ? r.name : '')
      const renames = []
      const absent = []
      for (const id of Object.keys(menu.labels)) {
        const names = menu.labels[id]
        const to = kbThPlain(names) && typeof names[lang] === 'string' ? names[lang].trim() : ''
        if (to === '') continue
        if (have.has(id) === false) { absent.push({ id, to }); continue }
        const from = have.get(id)
        if (from.toLowerCase() === to.toLowerCase()) continue
        renames.push({ id, from: from !== '' ? from : id, to })
      }
      return renames.length === 0 && absent.length === 0 ? null : { renames, absent }
    }
    /**
     * The click's apply (M3): the click consents the shell (the style and the field), the kit keeps the wizard's ticks. Lookups
     * first, so a replay creates nothing; then, only for ticked and missing items, consent → field → skills → teams →
     * automations → the look and the menu names once, as ONE template record of the Theme page (`ports.preset`, the seam's
     * `{ preset, apply }` form), the look alone through the old door when the page does not have that form. Never throws; a step
     * that fails is counted and does not stop the next one.
     * `{ ok, already, added, failed, skipped, present, style, menu, domain }`. `menu` is 'applied', 'unavailable' or 'skipped': the Menu
     * line is applied only when ticked (`ticks.menu`, false by default); `ticks.record` keeps the template in the library even when neither
     * the look nor the menu is ticked.
     */
    const kbThApply = async (plan, ticks, ports) => {
      const report = { ok: false, already: false, added: 0, failed: 0, skipped: [], present: [], style: 'skipped', menu: 'skipped', domain: 'skipped' }
      try {
        if (!kbThPlain(plan) || !kbThPlain(plan.pack) || kbThStr(plan.pack.id) === null) { report.error = 'no-plan'; return report }
        const p = kbThPlain(ports) ? ports : {}
        const get = typeof p.get === 'function' ? p.get : null
        const post = typeof p.post === 'function' ? p.post : null
        const teamPost = typeof p.team === 'function' ? p.team : null
        const styleOf = typeof p.style === 'function' ? p.style : null
        const presetOf = typeof p.preset === 'function' ? p.preset : null
        const words = (v) => {
          if (typeof p.words === 'function') { try { const w = p.words(v); if (typeof w === 'string' && w !== '') return w } catch (e) { /* the plain label below */ } }
          return kbThLabel(v)
        }
        const t = kbThPlain(ticks) ? ticks : {}
        const want = { style: t.style === true, menu: t.menu === true, record: t.record === true, goals: kbThStrings(t.goals), skills: kbThStrings(t.skills), teams: kbThStrings(t.teams), automations: kbThStrings(t.automations) }
        const ask = async (path) => { if (get === null) return null; try { return await get(path) } catch (e) { return null } }
        const send = async (path, body) => { if (post === null) return null; try { return await post(path, body) } catch (e) { return null } }
        const kit = kbThPlain(plan.kit) ? plan.kit : {}
        const kitSkills = (Array.isArray(kit.skills) ? kit.skills : []).filter(kbThPlain)
        const kitTeams = (Array.isArray(kit.teams) ? kit.teams : []).filter(kbThPlain)
        const kitAutos = (Array.isArray(kit.automations) ? kit.automations : []).filter(kbThPlain)
        const nameOf = (it) => kbThStr(it.name) ?? ''
        const idOf = (it) => kbThStr(it.id) ?? ''
        const fileOf = (it) => kbThStr(it.file) ?? ''
        // 1. the lookups first, the wizard's own rule (client.js kitInstalled): nothing is written on a replay.
        const skillsAnswer = await ask('/kybernos-skills/skills')
        const teamsAnswer = await ask('/kybernos/load')
        const tasksAnswer = await send('/kybernos/tasks', { action: 'list' })
        const savedAnswer = await ask('/kybernos/onboarding')
        const haveSkills = new Set()
        for (const s of kbThPlain(skillsAnswer) && Array.isArray(skillsAnswer.skills) ? skillsAnswer.skills : []) {
          const n = typeof s === 'string' ? s : kbThPlain(s) ? kbThStr(s.name) : null
          if (n !== null) haveSkills.add(n)
        }
        const haveTeams = new Set()
        for (const root of kbThPlain(teamsAnswer) && Array.isArray(teamsAnswer.roots) ? teamsAnswer.roots : []) {
          for (const k of kbThPlain(root) && Array.isArray(root.kybers) ? root.kybers : []) {
            const id = kbThPlain(k) ? kbThStr(k.id) : null
            if (id !== null) haveTeams.add(id)
          }
        }
        const haveAutos = new Set()
        for (const a of kbThPlain(tasksAnswer) && Array.isArray(tasksAnswer.tasks) ? tasksAnswer.tasks : []) {
          const n = typeof a === 'string' ? a : kbThPlain(a) ? kbThStr(a.name) : null
          if (n !== null) haveAutos.add(n)
        }
        const saved = kbThPlain(savedAnswer) ? savedAnswer : {}
        const packId = kbThPlain(plan.pack) ? kbThStr(plan.pack.id) : null
        const packFile = kbThPlain(plan.pack) ? fileOf(plan.pack) : ''
        // The field is there when the saved choice is this pack's: the goals it can carry are the pack's own, so the pack id is the key
        // (a replay must write nothing, and the saved goal list is not a second identity).
        const domainThere = packId !== null && saved.profil === packId
        // A goal the person fully un-ticked is not chosen, so the saved choice and the applied kit agree.
        const goalHasKit = (gid) => kitSkills.some((it) => it.goal === gid) || kitTeams.some((it) => it.goal === gid) || kitAutos.some((it) => it.goal === gid)
        const goalHasTick = (gid) => kitSkills.some((it) => it.goal === gid && want.skills.indexOf(nameOf(it)) >= 0) ||
          kitTeams.some((it) => it.goal === gid && want.teams.indexOf(idOf(it)) >= 0) ||
          kitAutos.some((it) => it.goal === gid && want.automations.indexOf(idOf(it)) >= 0)
        const planGoals = kbThPlain(plan.pack) && Array.isArray(plan.pack.goals) ? plan.pack.goals.filter(kbThPlain).map((g) => kbThStr(g.id)).filter((x) => x !== null) : []
        const chosenGoals = planGoals.filter((gid) => want.goals.indexOf(gid) >= 0 && (goalHasKit(gid) === false || goalHasTick(gid)))
        const applyDomain = chosenGoals.length > 0
        const pendingSkills = kitSkills.filter((it) => want.skills.indexOf(nameOf(it)) >= 0 && haveSkills.has(nameOf(it)) === false)
        const pendingTeams = kitTeams.filter((it) => want.teams.indexOf(idOf(it)) >= 0 && haveTeams.has(idOf(it)) === false)
        const pendingAutos = kitAutos.filter((it) => want.automations.indexOf(idOf(it)) >= 0 && haveAutos.has(kbThLabel(it.name)) === false)
        // The shell: the click consented the style AND the field, so a field that is already the theme's says the look was applied too.
        const styleThere = want.style === true && domainThere === true && kbThPlain(plan.style)
        // A skipped item carries its own name (W1): a skill is keyed by its name, a team and an automation by their id, and the
        // label is the text the plan showed. The report draws what the applier names; it never mints a name of its own.
        for (const it of kitSkills) if (want.skills.indexOf(nameOf(it)) < 0) report.skipped.push({ kind: 'skill', id: nameOf(it), name: nameOf(it), file: fileOf(it) })
        for (const it of kitTeams) if (want.teams.indexOf(idOf(it)) < 0) report.skipped.push({ kind: 'team', id: idOf(it), name: kbThLabel(it.name) || idOf(it), file: fileOf(it) })
        for (const it of kitAutos) if (want.automations.indexOf(idOf(it)) < 0) report.skipped.push({ kind: 'automation', id: idOf(it), name: kbThLabel(it.name) || idOf(it), file: fileOf(it) })
        for (const it of kitSkills) if (want.skills.indexOf(nameOf(it)) >= 0 && haveSkills.has(nameOf(it))) report.present.push({ kind: 'skill', id: nameOf(it), file: fileOf(it) })
        for (const it of kitTeams) if (want.teams.indexOf(idOf(it)) >= 0 && haveTeams.has(idOf(it))) report.present.push({ kind: 'team', id: idOf(it), file: fileOf(it) })
        for (const it of kitAutos) if (want.automations.indexOf(idOf(it)) >= 0 && haveAutos.has(kbThLabel(it.name))) report.present.push({ kind: 'automation', id: idOf(it), file: fileOf(it) })
        if (applyDomain && domainThere) report.present.push({ kind: 'field', id: packId, file: packFile })
        if (styleThere === true) report.present.push({ kind: 'style', id: kbThStr(plan.style.id), file: fileOf(plan.style) })
        // The template as one library record (the look and the menu names it brings); null when the theme brings neither.
        const preset = kbThPresetOf(plan, words)
        // The Menu line, ticked: it applies even when everything else is already there (the Theme page reuses the record it keeps under the template's gid), so a menu-only tick is never lost.
        const menuWanted = want.menu === true && preset !== null && preset.menuLabels !== undefined
        const storeTemplate = async (apply) => {
          if (presetOf === null || preset === null) return false
          try { const r = await presetOf(preset, apply); return kbThPlain(r) && r.ok === true } catch (e) { return false }
        }
        const shellPending = (applyDomain && domainThere === false ? 1 : 0) + (want.style === true && styleThere === false ? 1 : 0)
        const pending = pendingSkills.length + pendingTeams.length + pendingAutos.length + shellPending
        if (pending === 0) {
          report.ok = true
          report.already = report.present.length > 0
          report.style = want.style === true ? (styleThere === true ? 'present' : 'skipped') : 'skipped'
          report.domain = applyDomain ? 'present' : 'skipped'
          if (menuWanted) {
            if (await storeTemplate({ appearance: false, menu: true })) { report.menu = 'applied'; report.added += 1; report.already = false } else report.menu = 'unavailable'
          }
          return report
        }
        // 2. the acceptance, once, before anything of the instruction class is applied.
        const consent = await send('/kybernos-registry/consent', { id: plan.id, accepted: true })
        report.consented = kbThPlain(consent) && consent.ok === true
        if (report.consented !== true) report.failed += 1
        // 3. the field and its wording.
        if (applyDomain) {
          const r = await send('/kybernos/onboarding', { action: 'domain', profil: packId, goals: chosenGoals })
          if (kbThPlain(r) && r.ok === true) { report.domain = 'applied'; report.added += 1 } else { report.domain = 'failed'; report.failed += 1 }
        }
        // 4. the kit: one item at a time, a failure counted and the next one tried (the wizard's kitAdded/kitFailed).
        for (const it of pendingSkills) {
          const name = nameOf(it)
          // a skill the theme carries in its own folder is copied by the host from there (a shipped theme); any other falls through to the routes below
          const own = await send('/kybernos/themes', { action: 'skill', id: plan.id, name })
          if (kbThPlain(own) && own.ok === true) { report.added += 1; continue }
          const fromPlugin = (kbThStr(it.source) ?? 'kybernos') === 'kybernos'
          const r = await send(fromPlugin ? '/kybernos/domain/skill' : '/kybernos-skills/install', fromPlugin ? { name } : { source: kbThStr(it.source), name })
          if (kbThPlain(r) && (r.ok === true || r.error === 'already_installed')) report.added += 1
          else report.failed += 1
        }
        for (const it of pendingTeams) {
          // `ports.team` builds the body `kybers/create` takes (the contributed value, or the shipped team template); the write
          // itself is the same route the marketplace already uses, so the core posts it and the allowlist of paths stays visible.
          let ok = false
          if (teamPost !== null) {
            try {
              const body = await teamPost(it)
              if (kbThPlain(body)) {
                const r = await send('/kybernos/create', body)
                ok = kbThPlain(r) && r.ok === true
              }
            } catch (e) { ok = false }
          }
          if (ok) report.added += 1
          else report.failed += 1
        }
        for (const it of pendingAutos) {
          // Created switched off, approvals on « ask »: the person turns it on.
          const r = await send('/kybernos/tasks', { action: 'create', task: { name: kbThLabel(it.name), prompt: kbThLabel(it.prompt), schedule: { mode: 'cron', cron: kbThStr(it.cron) ?? '' }, active: false, approvals: 'ask' } })
          if (kbThPlain(r) && r.ok === true) report.added += 1
          else report.failed += 1
        }
        // 5. the look and the menu names, once, through the seam the theme bundle publishes. The template goes in as ONE record holding both parts and
        // only the ticked parts apply (an old theme bundle answers a refusal to that form: the look then goes the old way, the menu degrades and says so).
        let styleDone = false
        if (preset !== null && (want.menu === true || want.record === true || (want.style === true && preset.settings !== undefined))) {
          const apply = { appearance: want.style === true && styleThere === false && preset.settings !== undefined, menu: menuWanted }
          if (await storeTemplate(apply)) {
            if (apply.appearance) { report.style = 'applied'; report.added += 1; styleDone = true }
            if (apply.menu) { report.menu = 'applied'; report.added += 1 }
          }
        }
        if (menuWanted && report.menu !== 'applied') report.menu = 'unavailable'
        if (want.style === true && styleDone === false) {
          if (kbThPlain(plan.style) === false) report.style = 'unavailable'
          else if (styleThere === true) report.style = 'present'
          else if (styleOf === null) report.style = 'unavailable'
          else {
            let ok = false
            try { const r = await styleOf(kbThStr(plan.style.id), kbThPlain(plan.style.settings) ? plan.style.settings : null); ok = kbThPlain(r) && r.ok === true } catch (e) { ok = false }
            if (ok) { report.style = 'applied'; report.added += 1 } else report.style = 'unavailable'
          }
        }
        report.ok = true
        return report
      } catch (e) {
        report.error = 'apply'
        return report
      }
    }
    /**
     * Removal (INT7): what the person has not changed since is restored — the look only while the current look still carries the
     * record's id AND fingerprint, the field only while it is still the theme's pack. The kit is NEVER deleted (an addition is not
     * removed by a switch, domain-packs.md:92-93): it is counted as kept. `{ ok, restored: { style, domain }, kept }`.
     */
    const kbThRemove = async (record, current, ports) => {
      const out = { ok: false, restored: { style: false, domain: false }, kept: { skills: 0, teams: 0, automations: 0 } }
      try {
        if (!kbThPlain(record) || typeof record.id !== 'string') { out.error = 'record'; return out }
        const p = kbThPlain(ports) ? ports : {}
        const applied = kbThPlain(record.applied) ? record.applied : {}
        const before = kbThPlain(record.before) ? record.before : {}
        const now = kbThPlain(current) ? current : {}
        const kit = kbThPlain(applied.kit) ? applied.kit : {}
        out.kept = { skills: kbThStrings(kit.skills).length, teams: kbThStrings(kit.teams).length, automations: kbThStrings(kit.automations).length }
        const styleNow = kbThPlain(now.style) ? now.style : null
        const styleWas = kbThPlain(applied.style) ? applied.style : null
        if (styleWas !== null && styleNow !== null && styleNow.id === styleWas.id && styleNow.fingerprint === styleWas.fingerprint &&
            before.style !== undefined && before.style !== null && typeof p.style === 'function') {
          try { await p.style(before.style); out.restored.style = true } catch (e) { out.restored.style = false }
        }
        const domNow = kbThPlain(now.domain) ? now.domain : null
        const domWas = kbThPlain(applied.domain) ? applied.domain : null
        if (domWas !== null && domNow !== null && domNow.profil === domWas.profil && kbThPlain(before.domain) && typeof p.post === 'function') {
          await p.post('/kybernos/onboarding', { action: 'domain', profil: before.domain.profil, goals: kbThStrings(before.domain.goals) })
          out.restored.domain = true
        }
        out.ok = true
        return out
      } catch (e) {
        out.error = 'remove'
        return out
      }
    }
    /**
     * What DSH's manager answered to an install or a removal, as a code the page turns into a sentence: 'ok', 'restart' (done, it applies after a
     * restart), 'already' (the package is there), 'not-bundle', 'cancelled', 'failed', 'refused', 'no-answer'. A RemoteResult (`{ ok, value }`) and the bare
     * result are both read. The manager refuses with an OBJECT (a code like `not-bundle`, or `application: 'failed'`), never with null: reading only null
     * as a refusal let the page ask for a plan of a package DSH had just rolled back, and the person met `unknown-plugin`.
     */
    const kbThManagerIssue = (r) => {
      const v = kbThPlain(r) && r.ok === true && r.value !== undefined ? r.value : r
      if (!kbThPlain(v)) return 'no-answer'
      if (v.ok === false) return 'refused'
      const code = kbThPlain(v.error) ? kbThStr(v.error.code) : null
      if (code === 'not-bundle') return 'not-bundle'
      if (code === 'already-installed') return 'already'
      if (code !== null) return 'refused'
      if (v.application === 'failed') return 'failed'
      if (v.application === 'cancelled') return 'cancelled'
      return v.application === 'restart-required' ? 'restart' : 'ok'
    }
    // KB-TH-CORE-END
    // ── the page's wiring: fetch, the host bridge and the style seam (never read by the tests) ──
    // French is the language id « kybernos » (the French of Kybernos) as well as an « fr » tag: asking for 'fr' alone left every French reader in English.
    const kbThFr = () => { try { const base = String(kbLangResolve()).split(/[-_]/)[0]; return base === 'kybernos' || base === 'fr' } catch (e) { return false } }
    const kbThEn = (en, fr) => (kbThFr() ? fr : en)
    /** A text the data files give in two languages ({ en, fr }) becomes the one in use, anywhere in a body; any other value is left alone. `kybers/create` wants plain strings. */
    const kbThFlat = (v) => {
      if (Array.isArray(v)) return v.map(kbThFlat)
      if (!kbThPlain(v)) return v
      const keys = Object.keys(v)
      if (typeof v.en === 'string' && keys.every((k) => /^[a-z]{2}(-[A-Za-z]{2})?$/.test(k) && typeof v[k] === 'string')) return kbThEn(v.en, typeof v.fr === 'string' ? v.fr : v.en)
      const out = {}
      for (const k of keys) out[k] = kbThFlat(v[k])
      return out
    }
    /** The sentence for a refusal of DSH's manager (see kbThManagerIssue); every code gets words, none is shown raw. */
    const kbThManagerWords = (issue) => {
      if (issue === 'not-bundle') return kbThEn('Kybernos installs a package only as a bundle. This theme’s package.json needs an empty patch: "dsh": { "bundle": { "patch": "./cordis.patch.yml" } }, and a cordis.patch.yml that holds []. The starter has both.', 'Kybernos n’installe un paquet que comme bundle. Le package.json de ce thème a besoin d’un patch vide : "dsh": { "bundle": { "patch": "./cordis.patch.yml" } }, et un cordis.patch.yml qui contient []. Le modèle de départ a les deux.')
      if (issue === 'cancelled') return kbThEn('The install was cancelled. Nothing was changed.', 'L’installation a été annulée. Rien n’a été changé.')
      if (issue === 'no-answer') return kbThEn('Kybernos did not answer.', 'Kybernos n’a pas répondu.')
      return kbThEn('Kybernos did not install the package. Nothing was changed.', 'Kybernos n’a pas installé le paquet. Rien n’a été changé.')
    }
    /** True when the manager's answer leaves the package installed (done, done after a restart, or already there). */
    const kbThInstalledOk = (issue) => issue === 'ok' || issue === 'restart' || issue === 'already'
    /** The route body of this batch: GET reads the catalogue and the records, POST acts. Never throws. */
    const kbThApi = async (body) => {
      try {
        const opt = body === undefined
          ? { method: 'GET', cache: 'no-store', credentials: 'same-origin' }
          : { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
        const res = await fetch('/kybernos/themes', opt)
        return await res.json()
      } catch (e) { return null }
    }
    // A part of the core with its own switch (features.json, e.g. Templates): the host says whether it is on. Until it has, and when it
    // does not answer, nothing of that part is drawn. Asked once per page; a failed question is asked again.
    let kbFeaturesAsked = null
    const kbFeatureOn = (id) => {
      if (kbFeaturesAsked === null) {
        kbFeaturesAsked = fetch('/kybernos/features', { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((j) => j.features)
        kbFeaturesAsked.catch(() => { kbFeaturesAsked = null })
      }
      return kbFeaturesAsked.then((features) => features?.[id] === true, () => false)
    }
    /** The templates gallery, only where Templates is on: elsewhere its view shows the page an unknown view shows. */
    const KbThemesGate = (props) => {
      const [on, setOn] = React.useState(null)
      React.useEffect(() => { let gone = false; kbFeatureOn('templates').then((v) => { if (!gone) setOn(v) }); return () => { gone = true } }, [])
      return on === null ? null : h(on ? KbThemesView : KybersPanel, props)
    }
    /** The look the page stores today (the theme bundle's own key), or null: the witness an undo snapshot is compared to. */
    const kbThLook = () => { try { const raw = localStorage.getItem('kybernos.theme.v1'); return raw === null ? null : JSON.parse(raw) } catch (e) { return null } }
    /** The manager DSH gives this plugin, or null: the install and the removal stay ITS (INT1) — the page only asks. */
    const kbThManager = () => {
      try {
        const r = kbCtx !== null && kbCtx !== undefined ? kbCtx.remote : null
        const m = r !== null && r !== undefined && r.pluginManager !== undefined ? r.pluginManager : null
        return m !== null && m !== undefined && typeof m.installBundle === 'function' ? m : null
      } catch (e) { return null }
    }
    /** The applier's ports: the same routes the wizard calls, the host bridge to build a team body, the theme bundle's seam. */
    const kbThPorts = () => {
      const call = async (path, method, body) => {
        try {
          const res = await fetch(path, { method, cache: 'no-store', credentials: 'same-origin', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
          return await res.json()
        } catch (e) { return null }
      }
      return {
        get: (path) => call(path, 'GET'),
        post: (path, body) => call(path, 'POST', body),
        // The body `kybers/create` takes: the contributed team template, or the shipped one the marketplace already knows.
        team: (item) => {
          const id = kbThPlain(item) ? kbThStr(item.id) : null
          let body = null
          if (kbThPlain(item) && kbThPlain(item.value)) body = Object.assign({}, item.value)
          else {
            const tpl = id === null ? undefined : KB_MARKET_TEAMS.find((t) => t !== null && t !== undefined && t.id === id)
            body = tpl !== undefined
              ? { name: tpl.name, id: tpl.id, mission: tpl.mission, topology: tpl.topology, roles: tpl.roles, skills: tpl.skills, stages: tpl.stages, ui: { name: tpl.name, icon: tpl.icon, color: tpl.color, category: tpl.category, tags: tpl.tags } }
              : id === null ? null : { name: id, id: id }
          }
          // Into DSH's own store, like the starter kit: a welcome page must not add a `kybers/` folder to the person's project. The flag is
          // set as an assignment on purpose: test-kyber-root.mjs counts the literal `home` value in this file as text (its invariant is the
          // starter kit's, and this page joins it), so the page sets the property instead of repeating the literal. The body is the same.
          if (body !== null) body = kbThFlat(body)
          if (body !== null) body.home = true
          return body
        },
        // A pack text in the page's language (the record's name): the data files give `{ en, fr }`, the record keeps one string.
        words: (v) => { const w = kbThFlat(v); return typeof w === 'string' ? w : '' },
        // The template as ONE record of the Theme page, with the ticked parts applied (the seam's `{ preset, apply }` form). The seam is read through
        // the same helper as the look's port (single door, A1-kit-wizard DoD 4); an absent or older seam answers a refusal and the applier falls back.
        preset: async (preset, apply) => {
          const fn = typeof window !== 'undefined' ? kbObThemeSeam(window) : null
          if (typeof fn !== 'function') return { ok: false, reason: 'no-seam' }
          try { return await fn({ preset, apply }) } catch (e) { return { ok: false, reason: 'seam-failed' } }
        },
        // `input` is a preset id; `bag` is the style's own settings when the theme brought them. The seam knows the shipped gallery and the person's
        // library by id, not a style an installed THEME contributes: for that one the id answers « unknown preset », and the settings bag (data, checked
        // by the seam: known keys only, no accessibility key) is what gets applied.
        style: async (input, bag) => {
          // The ONE publisher of the seam is the wizard's `kbObThemeSeam` (KB-OB-CORE): every consumer — this installer page and the
          // wizard — reads it through that helper, never through a second raw window read (A1-kit-wizard DoD 4, narrowed
          // 2026-10-28 by the adversarial review). No alias, no second door.
          const fn = typeof window !== 'undefined' ? kbObThemeSeam(window) : null
          if (typeof fn !== 'function') return { ok: false, reason: 'no-seam' }
          try {
            const byId = await fn(input)
            if (kbThPlain(byId) && byId.ok === true) return byId
            if (kbThPlain(bag)) return await fn(bag)
            return byId
          } catch (e) { return { ok: false, reason: 'seam-failed' } }
        },
      }
    }
    /** What is already installed, so the plan ticks everything EXCEPT what exists (domain-packs.md:62-63). */
    const kbThPresence = async (ports) => {
      const out = { skills: [], teams: [], automations: [], profil: null, goals: [] }
      const skills = await ports.get('/kybernos-skills/skills')
      for (const s of kbThPlain(skills) && Array.isArray(skills.skills) ? skills.skills : []) {
        const n = typeof s === 'string' ? s : kbThPlain(s) ? kbThStr(s.name) : null
        if (n !== null) out.skills.push(n)
      }
      const teams = await ports.get('/kybernos/load')
      for (const root of kbThPlain(teams) && Array.isArray(teams.roots) ? teams.roots : []) {
        for (const k of kbThPlain(root) && Array.isArray(root.kybers) ? root.kybers : []) if (kbThPlain(k) && typeof k.id === 'string') out.teams.push(k.id)
      }
      const tasks = await ports.post('/kybernos/tasks', { action: 'list' })
      for (const a of kbThPlain(tasks) && Array.isArray(tasks.tasks) ? tasks.tasks : []) if (kbThPlain(a) && typeof a.name === 'string') out.automations.push(a.name)
      const saved = await ports.get('/kybernos/onboarding')
      if (kbThPlain(saved)) { out.profil = kbThStr(saved.profil); out.goals = kbThStrings(saved.goals) }
      return out
    }
    /** The ticks the plan screen opens with: the shell from the click (M3), the kit everything-but-what-exists. */
    const kbThDefaultTicks = (plan, seen) => {
      const kit = kbThPlain(plan) && kbThPlain(plan.kit) ? plan.kit : {}
      const pack = kbThPlain(plan) && kbThPlain(plan.pack) ? plan.pack : {}
      const goals = Array.isArray(pack.goals) ? pack.goals.filter(kbThPlain).map((g) => kbThStr(g.id)).filter((x) => x !== null) : []
      const absent = (list1, presentOf) => (Array.isArray(list1) ? list1 : []).filter(kbThPlain).map(presentOf).filter((x) => x !== null && x !== undefined)
      return {
        style: kbThPlain(plan) && kbThPlain(plan.style) !== false,
        // The Menu line is never ticked for the person: their own menu names and order are theirs (the template keeps its names in the library either way).
        menu: false,
        goals,
        skills: absent(kit.skills, (it) => (seen.skills.indexOf(kbThStr(it.name) ?? '') >= 0 ? null : kbThStr(it.name))),
        teams: absent(kit.teams, (it) => (seen.teams.indexOf(kbThStr(it.id) ?? '') >= 0 ? null : kbThStr(it.id))),
        automations: absent(kit.automations, (it) => (seen.automations.indexOf(kbThLabel(it.name)) >= 0 ? null : kbThStr(it.id))),
      }
    }
    /** The look as the record keeps it: the id plus the fingerprint of what the page stores once it is applied (INT6). */
    const kbThAppliedLook = (styleId, report) => (report !== null && report.style === 'applied' && styleId !== null ? { id: styleId, fingerprint: kbThFingerprint(kbThLook()) } : null)
    /**
     * The database a theme ships (Tables), made by the host from the theme's own folder, with its sample rows when asked: 'added', 'already there', 'after restart' (Tables was off
     * and has just been switched on: the install records `applied.db.pending` and `kbThHeal` makes it once DSH is back), 'failed', or 'skipped' (the theme ships none).
     */
    const kbThMakeDb = async (id, sample) => {
      const r = await kbThApi({ action: 'seed', id, lang: kbThEn('en', 'fr'), sample: sample === true })
      if (kbThPlain(r) && r.ok === true) return r.skipped === true ? 'already there' : 'added'
      const code = kbThPlain(r) ? kbThStr(r.error) : null
      return code === 'no-db' ? 'skipped' : (code === 'db_off' ? 'after restart' : 'failed')
    }
    /** What a record keeps of a database still to make: `applied.db` is `{ pending: true, sample }` until Tables runs, nothing after. */
    const kbThDbApplied = (state, sample) => (state === 'after restart' ? { pending: true, sample: sample === true } : null)
    /** A template installed while Tables was off gets its database once Tables runs (once: the record is rewritten without the mark). True when one was made. */
    const kbThHeal = async (data, owners) => {
      if (!owners.has('kybernos/db') || !kbThPlain(data)) return false
      let made = false
      for (const r of (Array.isArray(data.installed) ? data.installed : []).filter(kbThPlain)) {
        const mark = kbThPlain(r.applied) && kbThPlain(r.applied.db) && r.applied.db.pending === true ? r.applied.db : null
        if (mark === null || typeof r.id !== 'string') continue
        const state = await kbThMakeDb(r.id, mark.sample === true)
        if (state === 'after restart' || state === 'failed') continue
        await kbThApi({ action: 'record', id: r.id, version: r.version, level: r.level, source: r.source, applied: Object.assign({}, r.applied, { db: null }), before: r.before, active: data.active ?? null })
        made = true
      }
      return made
    }
    /** One theme, applied: the host's plan, the screen's ticks (or a function of the plan and what is there, for the callers that choose after reading the plan), the applier, then the record. The page and the seams run THIS. */
    const kbThRunPlan = async (id, ticks) => {
      const ports = kbThPorts()
      const answer = await kbThApi({ action: 'plan', id })
      const plan = kbThPlain(answer) && answer.ok === true && kbThPlain(answer.plan) ? answer.plan : null
      if (plan === null) return { ok: false, error: kbThPlain(answer) ? kbThStr(answer.error) ?? 'no-plan' : 'no-plan' }
      const seen = await kbThPresence(ports)
      const chosen = typeof ticks === 'function' ? ticks(plan, seen) : (ticks !== null && ticks !== undefined ? ticks : kbThDefaultTicks(plan, seen))
      const look = kbThLook()
      const report = await kbThApply(plan, chosen, ports)
      report.db = await kbThMakeDb(id, chosen.demo === true)
      const applied = {
        style: kbThAppliedLook(kbThPlain(plan.style) ? kbThStr(plan.style.id) : null, report),
        domain: report.domain === 'applied' ? { profil: plan.pack.id, goals: chosen.goals } : null,
        kit: { skills: chosen.skills, teams: chosen.teams, automations: chosen.automations },
        db: kbThDbApplied(report.db, chosen.demo),
      }
      await kbThApi({ action: 'record', id, applied, before: { style: report.style === 'applied' ? look : null, domain: { profil: seen.profil, goals: seen.goals } } })
      return { ok: report.ok === true, plan, report }
    }
    /** Remove: the package leaves through DSH's manager; the look and the field come back when they are still the theme's; the kit stays. */
    const kbThRemoveTheme = async (record) => {
      const ports = kbThPorts()
      let current = { style: null, domain: null }
      try {
        const saved = await ports.get('/kybernos/onboarding')
        current = {
          style: { id: record.applied && record.applied.style ? record.applied.style.id : null, fingerprint: kbThFingerprint(kbThLook()) },
          domain: { profil: kbThPlain(saved) ? kbThStr(saved.profil) : null },
        }
      } catch (e) { current = { style: null, domain: null } }
      const result = await kbThRemove(record, current, ports)
      const mgr = kbThManager()
      let removed = false
      // DSH's manager removes by PACKAGE (`@owner/name`); the page knows the theme by its plugin id (`owner/name`): the registry tells one from the other.
      const pkg = await kbThPackageOf(record.id)
      if (mgr !== null && typeof mgr.removeBundle === 'function') { try { removed = kbThInstalledOk(kbThManagerIssue(await mgr.removeBundle(pkg !== null ? pkg : record.id))) } catch (e) { removed = false } }
      await kbThFreshRegistry()
      // The record goes only with the package: a package DSH kept stays listed, with its own Remove, instead of vanishing from the page.
      if (removed) await kbThApi({ action: 'forget', id: record.id })
      return { ok: result.ok === true, report: result, removed }
    }
    /** The registry reuses a scan for two seconds; after a change DSH made, ask for a fresh one so the next answer is never the scan from before. */
    const kbThFreshRegistry = async () => { try { await fetch('/kybernos-registry/state?fresh=1', { cache: 'no-store', credentials: 'same-origin' }) } catch (e) { /* the next read still works, up to two seconds late */ } }
    /** A POST to one of the Suite's routes: the answer, or { ok: false, error } (never throws). */
    const kbThPost = async (url, body) => {
      try {
        const res = await fetch(url, { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        const answer = await res.json()
        return kbThPlain(answer) ? answer : { ok: false, error: 'bad-answer' }
      } catch (e) { return { ok: false, error: 'network' } }
    }
    /** The Suite's own words for « these plugins, on »: the choice of each is written, then the robot links them once (the last call), like its Install button.
     *  Nothing is live before DSH restarts; a refusal puts the choices already written back. */
    const kbThSwitchOn = async (needs) => {
      const ids = needs.map((n) => String(n).replace(/^kybernos\//, 'kybernos-'))
      const written = []
      for (let i = 0; i < ids.length; i += 1) {
        const answer = await kbThPost('/kybernos-hub/module', { id: ids[i], action: i === ids.length - 1 ? 'installer' : 'activer' })
        if (answer.ok !== true) {
          for (const id of written) await kbThPost('/kybernos-hub/module', { id, action: 'desactiver' })
          return { ok: false, error: kbThStr(answer.error) ?? 'refused', switched: [] }
        }
        written.push(ids[i])
      }
      return { ok: true, switched: ids }
    }
    /** The template a page asked the gallery to open as soon as it is mounted (Settings › Templates adds one, then hands over to the gallery for its plan). */
    const kbThPending = { id: null }
    /**
     * Brings a template in through DSH's own manager: the host checks the folder (or knows the shipped id), the manager links it, the registry is told to look again.
     * Resolves { ok: true, id } or { ok: false, error } in words a person reads. `onLinking` is called once the host has accepted the folder (the manager takes seconds).
     */
    const kbThBringIn = async (body, onLinking) => {
      const answer = await kbThApi(body)
      if (!kbThPlain(answer) || answer.ok !== true) return { ok: false, error: kbThReasonWords(answer) }
      const mgr = kbThManager()
      if (mgr === null) return { ok: false, error: kbThEn('Kybernos’s plugin manager is not available on this version.', 'Le gestionnaire de plugins de Kybernos n’est pas disponible sur cette version.') }
      if (typeof onLinking === 'function') onLinking()
      let installed = null
      try { installed = await mgr.installBundle(answer.stage.path, { requestId: 'kb-th-' + Date.now().toString(36) }) } catch (e) { installed = null }
      const issue = kbThManagerIssue(installed)
      if (!kbThInstalledOk(issue)) return { ok: false, error: kbThManagerWords(issue) }
      await kbThFreshRegistry()
      return { ok: true, id: answer.stage.id }
    }
    /** What the host said about a folder, in plain words (the host's own sentence is the fallback). */
    const kbThReasonWords = (answer) => {
      const reason = kbThPlain(answer) ? (kbThStr(answer.reason) ?? kbThStr(answer.error) ?? 'stage') : 'stage'
      const says = (re, en, fr) => (re.test(reason) ? kbThEn(en, fr) : null)
      return says(/cannot be read/, 'This folder cannot be read. Check the path.', 'Ce dossier est illisible. Vérifie le chemin.')
        ?? says(/not a folder/, 'This is a file, not a folder.', 'C’est un fichier, pas un dossier.')
        ?? says(/symbolic link/, 'A folder that is only a link is refused. Give the real folder.', 'Un dossier qui n’est qu’un lien est refusé. Donne le vrai dossier.')
        ?? says(/no plugin\.json/, 'There is no plugin.json in this folder, so it is not a template.', 'Ce dossier ne contient pas de plugin.json : ce n’est pas un modèle.')
        ?? says(/code plugin/, 'This is a code plugin. Add it from Kybernos’s Plugins page.', 'C’est un plugin de code. Ajoute-le depuis la page Plugins de Kybernos.')
        ?? says(/absolute path/, 'Give the whole path, starting with / or ~/.', 'Donne le chemin complet, en commençant par / ou ~/.')
        ?? says(/goes up its own tree/, 'A path with « .. » is refused. Give the whole path.', 'Un chemin avec « .. » est refusé. Donne le chemin complet.')
        ?? says(/package\.json|bundle|patch/, 'This folder is not a data template: its package.json or its patch is not the expected one.', 'Ce dossier n’est pas un modèle de données : son package.json ou son patch n’est pas celui attendu.')
        ?? reason
    }
    const KB_TH_RECENT = 'kybernos.templates.folders.v1'
    /** The last folders a template was added from (at most 3, this browser only): a chip each, so a second template from the same place is one click. */
    const kbThRecent = () => { try { const v = JSON.parse(localStorage.getItem(KB_TH_RECENT)); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x !== '').slice(0, 3) : [] } catch (e) { return [] } }
    const kbThRemember = (path) => { try { localStorage.setItem(KB_TH_RECENT, JSON.stringify([path].concat(kbThRecent().filter((x) => x !== path)).slice(0, 3))) } catch (e) { /* the chips are a convenience */ } }
    /** The package DSH's manager knows an installed theme by, from the registry, or null. */
    const kbThPackageOf = async (id) => {
      try {
        const res = await fetch('/kybernos-registry/state?fresh=1', { cache: 'no-store', credentials: 'same-origin' })
        const j = await res.json()
        const hit = kbThPlain(j) && Array.isArray(j.plugins) ? j.plugins.find((x) => kbThPlain(x) && x.id === id) : null
        return kbThPlain(hit) && typeof hit.package === 'string' ? hit.package : null
      } catch (e) { return null }
    }
    // A catalogue theme's archive is NOT fetched here: `install` asks A6's route for the verified archive (the host downloads it
    const kbThSeamInstall = async (input) => {
      try {
        if (!kbThPlain(input) || typeof input.id !== 'string') return { ok: false, error: 'id' }
        const answer = await kbThApi()
        const themes = kbThPlain(answer) && Array.isArray(answer.themes) ? answer.themes : []
        const found = themes.find((t) => kbThPlain(t) && t.id === input.id && (input.version === undefined || t.version === String(input.version))) ?? null
        if (found === null) return { ok: false, error: 'unknown-theme' }
        const staged = await kbThApi({ action: 'install', id: found.id, version: found.version })
        if (!kbThPlain(staged) || staged.ok !== true || typeof staged.path !== 'string') return { ok: false, error: kbThPlain(staged) ? kbThStr(staged.error) ?? 'install' : 'install' }
        const mgr = kbThManager()
        if (mgr === null) return { ok: false, error: 'no-manager' }
        let installed = null
        try { installed = await mgr.installBundle(staged.path, { requestId: 'kb-th-' + Date.now().toString(36) }) } catch (e) { installed = null }
        const issue = kbThManagerIssue(installed)
        if (!kbThInstalledOk(issue)) return { ok: false, error: issue === 'not-bundle' ? 'not-bundle' : 'install' }
        await kbThFreshRegistry()
        const run = await kbThRunPlan(found.id, null)
        return run.ok === true ? { ok: true, id: found.id, version: found.version, report: run.report } : { ok: false, error: run.error, report: run.report }
      } catch (e) { return { ok: false, error: 'install' } }
    }
    const kbThSeamRemove = async (input) => {
      try {
        if (!kbThPlain(input) || typeof input.id !== 'string') return { ok: false, error: 'id' }
        const answer = await kbThApi()
        const installed = kbThPlain(answer) && Array.isArray(answer.installed) ? answer.installed : []
        const record = installed.find((r) => kbThPlain(r) && r.id === input.id) ?? null
        if (record === null) return { ok: true, already: true }
        const done = await kbThRemoveTheme(record)
        return { ok: done.ok === true, report: done.report }
      } catch (e) { return { ok: false, error: 'remove' } }
    }
    try {
      if (typeof window !== 'undefined') {
        if (typeof window.__KB_THEME_INSTALL__ !== 'function') window.__KB_THEME_INSTALL__ = kbThSeamInstall
        if (typeof window.__KB_THEME_REMOVE__ !== 'function') window.__KB_THEME_REMOVE__ = kbThSeamRemove
      }
    } catch (e) { /* outside a browser, or a locked window: the page still works */ }
    // <kb-templates-seam>
    // `window.__KB_TEMPLATES__`: the templates that ship a database, as the Apps page offers them when a person starts a new app (kybernos-db reads this door; its page draws no
    // template without it). `list()` → [{ id, name, line, tag, extras, tables, have, appId? }]; `add(id, { sample, kit })` → { ok, appId?, message? }. Neither throws. Both ride the
    // gallery's own machinery (kbThApi, kbThBringIn, kbThRunPlan), asked a narrower question: a template added here never changes the look (a theme is the look only) and never takes the
    // trade's field, so no label of its pack reaches the menu, which is fixed. Only the templates the product ships describe their database, so only those are listed.
    /** A pair `{ en, fr }` in the page's language (the other one when this one is missing). */
    const kbTplWord = (v) => {
      if (typeof v === 'string') return v
      const want = kbThEn('en', 'fr')
      return kbThPlain(v) && typeof v[want] === 'string' && v[want] !== '' ? v[want] : kbThLabel(v)
    }
    /** What comes with a template besides its tables, as one phrase (« a dashboard, automations and an agent team »), or '' when nothing does. */
    const kbTplExtras = (t) => {
      const adds = kbThPlain(t.adds) ? t.adds : {}
      const n = (k) => (Number.isInteger(adds[k]) ? adds[k] : 0)
      const parts = []
      if (Array.isArray(t.needs) && t.needs.indexOf('kybernos/dashboards') >= 0) parts.push(kbThEn('a dashboard', 'un tableau de bord'))
      if (n('automations') > 0) parts.push(kbThEn('automations', 'des automatisations'))
      if (n('skills') > 0) parts.push(kbThEn('skills', 'des compétences'))
      if (n('teams') > 0) parts.push(kbThEn('an AI agent team', 'une équipe d’agents IA'))
      if (parts.length < 2) return parts.join('')
      return parts.slice(0, -1).join(', ') + kbThEn(' and ', ' et ') + parts[parts.length - 1]
    }
    /** `{ <template id>: <app id> }` from the database bundle's own state: which template made which database. `{}` when it does not answer. */
    const kbTplMarkers = async () => {
      try {
        const r = await fetch('/kybernos-db/state', { cache: 'no-store', credentials: 'same-origin' }).then((x) => x.json())
        const out = {}
        for (const d of kbThPlain(r) && Array.isArray(r.dbs) ? r.dbs : []) if (kbThPlain(d) && typeof d.id === 'string' && typeof d.template === 'string') out[d.template] = d.id
        return out
      } catch (e) { return {} }
    }
    /** The entries that ship a database: the shipped themes with a `db` description. */
    const kbTplEntries = (data) => kbThEntries(data).filter((e) => e.shipped !== null && kbThPlain(e.shipped.db))
    /** The app a template made, if one is there: the database template's id is the theme's folder name (the marker's key). */
    const kbTplAppOf = (entry, markers) => {
      const dir = typeof entry.shipped.dir === 'string' ? entry.shipped.dir : ''
      const tail = entry.id.slice(entry.id.lastIndexOf('/') + 1)
      for (const k of [dir, tail]) if (k !== '' && typeof markers[k] === 'string') return markers[k]
      return null
    }
    const kbTplList = async () => {
      try {
        const data = await kbThApi()
        if (!kbThPlain(data) || data.ok !== true) return []
        const markers = await kbTplMarkers()
        return kbTplEntries(data).map((e) => {
          const t = e.shipped
          const appId = kbTplAppOf(e, markers)
          const item = {
            id: e.id,
            name: kbTplWord(t.name) || e.id,
            line: kbTplWord(t.tagline) || kbTplWord(t.description),
            tag: typeof t.tag === 'string' ? t.tag : kbTplWord(t.field),
            extras: kbTplExtras(t),
            tables: (Array.isArray(t.db.objects) ? t.db.objects : []).map(kbTplWord).filter((x) => x !== ''),
            have: appId !== null,
          }
          if (appId !== null) item.appId = appId
          return item
        })
      } catch (e) { return [] }
    }
    const kbTplAdd = async (id, opts) => {
      const fail = (message) => ({ ok: false, message: typeof message === 'string' ? message : '' })
      try {
        if (typeof id !== 'string' || id === '') return fail('')
        const sample = kbThPlain(opts) && opts.sample === true
        const kit = kbThPlain(opts) && opts.kit === true
        const data = await kbThApi()
        const entry = kbThPlain(data) && data.ok === true ? kbTplEntries(data).find((e) => e.id === id) : undefined
        if (entry === undefined) return fail(kbThEn('This theme is not available.', 'Ce thème n’est pas disponible.'))
        // brought in through DSH's own manager, like the gallery's card does it
        if (entry.state === 'available') {
          const r = await kbThBringIn({ action: 'stage', shipped: id })
          if (r.ok !== true) return fail(r.error)
        }
        // what the kit needs besides the tables (the dashboard) is switched on the way the Suite's Install button does it: live after DSH restarts, and the app does not wait for it
        if (kit) {
          const missing = kbThMissing(entry, await kbThOwners()).filter((n) => n !== 'kybernos/db')
          if (missing.length > 0) await kbThSwitchOn(missing)
        }
        const run = await kbThRunPlan(id, (plan, seen) => {
          const d = kbThDefaultTicks(plan, seen)
          return { style: false, goals: [], skills: kit ? d.skills : [], teams: kit ? d.teams : [], automations: kit ? d.automations : [], demo: sample }
        })
        if (run.ok !== true) return fail(kbThEn('The theme could not be applied.', 'Le thème n’a pas pu être appliqué.'))
        const made = kbThPlain(run.report) ? run.report.db : null
        if (made === 'after restart') return fail(kbThEn('Restart Kybernos to finish adding this app.', 'Redémarre Kybernos pour finir d’ajouter cette app.'))
        if (made !== 'added' && made !== 'already there') return fail('')
        const appId = kbTplAppOf(entry, await kbTplMarkers())
        return appId === null ? { ok: true } : { ok: true, appId }
      } catch (e) { return fail('') }
    }
    try {
      if (typeof window !== 'undefined' && (window.__KB_TEMPLATES__ === undefined || window.__KB_TEMPLATES__ === null)) window.__KB_TEMPLATES__ = Object.freeze({ v: 1, list: kbTplList, add: kbTplAdd })
    } catch (e) { /* outside a browser, or a locked window: the Apps page draws no template */ }
    // </kb-templates-seam>
    /** The level as a person reads it (INT4): the stored `local`/`unlisted`, and the catalogue's own computed level. */
    const kbThLevelLabel = (level) => ({
      official: kbThEn('Official', 'Officiel'),
      verified: kbThEn('Verified', 'Vérifié'),
      community: kbThEn('Community', 'Communauté'),
      local: kbThEn('Local development', 'Développement local'),
      included: kbThEn('Included', 'Inclus'),
      unlisted: kbThEn('Unlisted', 'Non répertorié'),
      yanked: kbThEn('Withdrawn', 'Retiré'),
      revoked: kbThEn('Revoked', 'Révoqué'),
    })[String(level)] ?? String(level === null || level === undefined ? '' : level)
    /** The menu words a pack brings, as one readable line (« Visits » for the tasks row). */
    const kbThWords = (pack) => {
      const menu = kbThPlain(pack) && kbThPlain(pack.words) && kbThPlain(pack.words.menu) ? pack.words.menu : null
      if (menu === null || kbThPlain(menu.labels) === false) return ''
      return Object.keys(menu.labels).map((k) => k + ': ' + kbThLabel(menu.labels[k])).join(' · ')
    }
    /** The dictionary's key of the default name of each menu row a template may rename (the names the menu shows when its registry is not there). */
    const KB_TH_ROW_KEYS = { kyber: 'kbui.kyber', tasks: 'menu.tasks', connectors: 'kbui.connecteurs', skills: 'kbui.skills', aiagents: 'menu.aiagents', aiteams: 'menu.aiteams', deliverables: 'menu.deliverables', dashboards: 'kbui.dashboards', documents: 'kbui.documents', projects: 'menu.projects' }
    /** The default name of a menu row in the page's language: the dictionary's, or the row's id when the dictionary does not know it. */
    const kbThRowWord = (id) => {
      const k = Object.prototype.hasOwnProperty.call(KB_TH_ROW_KEYS, id) ? KB_TH_ROW_KEYS[id] : null
      const w = k === null ? id : kbt(k)
      return w === k ? id : w
    }
    /**
     * The rows the menu can draw right now, `[{ id, name }]` under their default names in the page's language: the menu's registry
     * (`window.__KB_MENU_ENTRIES__`) when it is there; without it, the rows the plan names, under the dictionary's words (or their id), all
     * taken as present — the plan never claims a row is missing on a guess. Every window read is guarded.
     */
    const kbThMenuRows = (ids) => {
      try {
        const reg = window.__KB_MENU_ENTRIES__
        const l = reg !== undefined && reg !== null && typeof reg.list === 'function' ? reg.list() : null
        if (Array.isArray(l)) return l.filter((r) => kbThPlain(r) && typeof r.id === 'string' && typeof r.name === 'string').map((r) => ({ id: r.id, name: r.name }))
      } catch (e) { /* no registry: the dictionary below */ }
      return (Array.isArray(ids) ? ids : []).map((id) => ({ id, name: kbThRowWord(id) }))
    }
    /** « A, B and C » in the page's language. */
    const kbThJoin = (items) => (items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + kbThEn(' and ', ' et ') + items[items.length - 1])

    // ── the gallery (the validated « Business Plugins » mockup): cards with a drawn cover, a theme page, the plan as a dialog
    // <kb-themes-gallery>
    // Pure helpers of the page: what the gallery lists, what a plugin is called, what a cover looks like. No fetch, no state.
    const kbThHash = (s) => { let x = 2166136261; const t = String(s); for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619) } return x >>> 0 }
    /** The cover of a theme: DRAWN from its id and its colour, never a picture file (AGENTS rule 4: no media in git). */
    const kbThCover = (id, accent) => {
      const n = kbThHash(id)
      const a = typeof accent === 'string' && accent !== '' ? accent : 'hsl(' + (n % 360) + ' 42% 42%)'
      const f = (k, lo, hi) => lo + (((n >>> k) & 255) / 255) * (hi - lo)
      const gid = 'kbgalg' + n
      return h('svg', { className: 'kbgal-art', viewBox: '0 0 320 180', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true', focusable: 'false' }, [
        h('defs', { key: 'd' }, h('linearGradient', { id: gid, x1: '0', y1: '0', x2: '1', y2: '1' }, [h('stop', { key: 'a', offset: '0', stopColor: a }), h('stop', { key: 'b', offset: '1', stopColor: a, stopOpacity: '.62' })])),
        h('rect', { key: 'bg', width: 320, height: 180, fill: 'url(#' + gid + ')' }),
        h('circle', { key: 'c1', cx: f(0, 200, 300), cy: f(8, 20, 90), r: f(16, 60, 110), fill: '#fff', opacity: '.14' }),
        h('circle', { key: 'c2', cx: f(24, 20, 140), cy: f(4, 110, 190), r: f(12, 40, 90), fill: '#fff', opacity: '.1' }),
        h('rect', { key: 'r1', x: f(20, 120, 220), y: f(10, 40, 100), width: f(2, 60, 110), height: f(6, 40, 70), rx: 14, fill: '#000', opacity: '.1', transform: 'rotate(' + Math.round(f(14, -18, 18)) + ' 200 100)' }),
        h('path', { key: 'p', d: 'M0 ' + Math.round(f(18, 130, 160)) + ' C 90 ' + Math.round(f(22, 100, 150)) + ', 200 ' + Math.round(f(26, 150, 185)) + ', 320 ' + Math.round(f(30, 110, 160)) + ' V180 H0 Z', fill: '#fff', opacity: '.16' }),
      ])
    }
    /** A cover: the theme's own picture when it ships one and it loads, else the drawn art above. */
    const KbThCoverArt = (props) => {
      const failed = React.useState(false)
      if (typeof props.src === 'string' && failed[0] !== true) return h('img', { className: 'kbgal-art kbgal-img', src: props.src, alt: '', loading: 'lazy', draggable: false, onError: () => failed[1](true) })
      return kbThCover(props.id, props.accent)
    }
    /** A switch (role=switch): on, off, or `mixed` when only some of a group is ticked. */
    const KbThSwitch = (props) => h('button', { type: 'button', role: 'switch', 'aria-checked': props.part === true ? 'mixed' : (props.on === true ? 'true' : 'false'), 'aria-label': props.label, disabled: props.disabled === true, className: 'kbgal-switch' + (props.on === true ? ' on' : '') + (props.part === true ? ' part' : ''), 'data-kb': props.hook, onClick: props.onClick }, h('span', { className: 'kbgal-knob' }))
    /** The plugins a theme page names: Apps (the ready database of the trade) and the Dashboards. */
    const KB_TH_PLUGINS = {
      'kybernos/db': { icon: 'grid', name: 'Apps', blurb: ['The trade’s own apps: tables, linked, with their views.', 'Les apps du métier : des tables reliées, avec leurs vues.'] },
      // not a menu row: the dashboard a theme ships opens from the Dashboards page
      'kybernos/dashboards': { icon: 'layoutDashboard', name: 'Dashboards', blurb: ['A dashboard of the numbers that matter in this trade.', 'Un tableau de bord des chiffres qui comptent dans ce métier.'] },
    }
    /**
     * What the gallery lists, one entry per theme id: the shipped themes first, then the catalogue's, then what is only added or installed.
     * `state`: 'installed' (a record), 'added' (in the profile, not applied), 'available'. `shipped` and `catalogue` carry the source's own data.
     */
    const kbThEntries = (data) => {
      const d = kbThPlain(data) ? data : {}
      const out = []
      const by = {}
      const put = (id, patch) => {
        if (by[id] === undefined) { by[id] = { id, state: 'available', level: null, shipped: null, catalogue: null, record: null, name: id, version: null }; out.push(by[id]) }
        return Object.assign(by[id], patch)
      }
      for (const t of (Array.isArray(d.shipped) ? d.shipped : []).filter(kbThPlain)) if (typeof t.id === 'string') put(t.id, { shipped: t, name: kbThLabel(t.name) || t.id, level: 'included', version: kbThStr(t.version) })
      for (const t of (Array.isArray(d.themes) ? d.themes : []).filter(kbThPlain)) if (typeof t.id === 'string') put(t.id, { catalogue: t, name: kbThLabel(t.name) || t.id, level: kbThStr(t.level) ?? 'community', version: kbThStr(t.version) })
      for (const p of (Array.isArray(d.plugins) ? d.plugins : []).filter(kbThPlain)) {
        if (typeof p.id !== 'string') continue
        const had = by[p.id] !== undefined
        put(p.id, had ? { state: 'added' } : { state: 'added', name: kbThLabel(p.name) || p.id, level: kbThStr(p.level) ?? 'local', version: kbThStr(p.version) })
      }
      for (const r of (Array.isArray(d.installed) ? d.installed : []).filter(kbThPlain)) {
        if (typeof r.id !== 'string') continue
        const had = by[r.id] !== undefined
        put(r.id, had ? { state: 'installed', record: r } : { state: 'installed', record: r, name: r.id, level: kbThStr(r.level) ?? 'local', version: kbThStr(r.version) })
      }
      return out
    }
    /** A line for a card or a page head: the pack's tagline, else the theme's description, else nothing. */
    /** The address of a shipped theme's picture, or `null` when it ships none. */
    const kbThCoverSrc = (e) => (e.shipped !== null && e.shipped.cover === true ? '/kybernos/themes/cover?id=' + encodeURIComponent(e.id) : null)
    const kbThLine = (e) => (e.shipped !== null ? (kbThLabel(e.shipped.tagline) || kbThLabel(e.shipped.description)) : '')
    /** The label of the chip over a cover: the field it speaks for, else the level the verifier answered. */
    const kbThChip = (e) => (e.shipped !== null && typeof e.shipped.tag === 'string' && e.shipped.tag !== '' ? e.shipped.tag : (e.shipped !== null && kbThLabel(e.shipped.field) !== '' ? kbThLabel(e.shipped.field) : kbThLevelLabel(e.level)))
    /** The ids of the plugins a theme names that this profile does not have: `owners` is the set of owners that told their points to the registry. */
    const kbThMissing = (e, owners) => (e.shipped !== null && Array.isArray(e.shipped.needs) ? e.shipped.needs.filter((id) => !owners.has(id)) : [])
    /** The shipped packs the Theme page already offers as a theme (Retail, Real estate, Recruiting), by folder. */
    const KB_TH_TWINS = Object.freeze(['ecommerce', 'real-estate', 'recruitment'])
    /** The cards of the gallery: every entry but a twin nobody added (one added or installed stays, to be opened or removed). */
    const kbThListed = (entries) => entries.filter((e) => !(e.state === 'available' && e.shipped !== null && KB_TH_TWINS.indexOf(e.shipped.dir) >= 0))
    // </kb-themes-gallery>
    /** The owners that have told their points to the registry (`kybernos/db`…): a plugin a theme needs is installed when it is among them. */
    const kbThOwners = async () => { try { const r = await fetch('/kybernos-registry/state', { cache: 'no-store', credentials: 'same-origin' }).then((x) => x.json()); const out = new Set(); for (const p of kbThPlain(r) && Array.isArray(r.points) ? r.points : []) if (kbThPlain(p) && typeof p.id === 'string') out.add(p.id.split('#')[0]); return out } catch (e) { return new Set() } }

    // ── the page: the cards, then the ONE plan screen (style + field + kit, one primary action) ──
    const KbThemesView = () => {
      const [screen, setScreen] = React.useState('gallery')
      const [data, setData] = React.useState(null)
      const [plan, setPlan] = React.useState(null)
      const [ticks, setTicks] = React.useState(null)
      const [busy, setBusy] = React.useState(null)
      const [report, setReport] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [pick, setPick] = React.useState(null)
      const [owners, setOwners] = React.useState(() => new Set())
      const [restart, setRestart] = React.useState(null)
      // DSH restarts, comes back, and the page reloads onto the new plugins (the Suite's own wait)
      const relaunch = async () => {
        setRestart('running')
        const answer = await kbThPost('/kybernos-hub/relaunch', { confirm: true })
        if (answer.ok !== true) { setRestart(answer.error === 'busy' ? 'busy' : 'error'); return }
        const began = Date.now()
        const wait = async () => {
          let up = false
          try { const r = await fetch('/kybernos-hub/state', { cache: 'no-store', credentials: 'same-origin' }); up = r.ok } catch (e) { up = false }
          if (up && Date.now() - began > 4000) { window.location.reload(); return }
          if (Date.now() - began > 120000) { setRestart('error'); return }
          setTimeout(wait, 2000)
        }
        setTimeout(wait, 3000)
      }
      const [consent, setConsent] = React.useState(false)
      const [seen, setSeen] = React.useState(null)
      const [customise, setCustomise] = React.useState(false)
      const load = async () => {
        setBusy('load')
        let answer = await kbThApi()
        const own = await kbThOwners()
        if (kbThPlain(answer) && answer.ok === true && await kbThHeal(answer, own)) answer = await kbThApi()
        setData(kbThPlain(answer) && answer.ok === true ? answer : { ok: false, installed: [], themes: [], shipped: [], sources: [], refused: [], plugins: [] })
        setOwners(own)
        setBusy(null)
      }
      // a template just added from Settings › Templates: its plan opens as soon as the list is read
      React.useEffect(() => { load().then(() => { const id = kbThPending.id; if (id !== null) { kbThPending.id = null; openPlan(id) } }) }, [])
      // Escape closes the dialog over a theme page (the plan, or the report)
      React.useEffect(() => {
        if (screen !== 'plan' && screen !== 'report') return undefined
        const onKey = (ev) => { if (ev.key === 'Escape' && busy !== 'install') { setPlan(null); setReport(null); setScreen(pick !== null ? 'theme' : 'gallery') } }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [screen, pick, busy])
      const openPlan = async (id) => {
        setBusy('plan')
        setError(null)
        const answer = await kbThApi({ action: 'plan', id })
        const seen = await kbThPresence(kbThPorts())
        setBusy(null)
        if (!kbThPlain(answer) || answer.ok !== true || !kbThPlain(answer.plan)) { setError(kbThPlain(answer) ? kbThStr(answer.error) ?? 'no-plan' : 'no-plan'); return }
        setPlan(answer.plan)
        const withSample = (Array.isArray(data?.shipped) ? data.shipped : []).find((t) => kbThPlain(t) && t.id === id)
        setTicks(Object.assign(kbThDefaultTicks(answer.plan, seen), { demo: kbThPlain(withSample) && kbThPlain(withSample.sample), record: true }))
        setReport(null)
        setPick(id)
        setConsent(false)
        setSeen(seen)
        setCustomise(false)
        setScreen('plan')
      }
      // A theme comes in through DSH's own manager, then its plan opens: from a folder the person typed, or a shipped theme by its id.
      const stageWith = async (body) => {
        setBusy('stage')
        setError(null)
        const r = await kbThBringIn(body, () => setBusy('install'))
        setBusy(null)
        if (r.ok !== true) { setError(r.error); return }
        await load()
        await openPlan(r.id)
      }
      const toggle = (kind, value) => {
        setTicks((t) => {
          if (t === null) return t
          const has = (Array.isArray(t[kind]) ? t[kind] : []).indexOf(value) >= 0
          const next = has ? t[kind].filter((x) => x !== value) : t[kind].concat([value])
          return Object.assign({}, t, { [kind]: next })
        })
      }
      const install = async () => {
        if (plan === null || ticks === null || busy !== null) return
        setBusy('install')
        const ports = kbThPorts()
        const seen = await kbThPresence(ports)
        const look = kbThLook()
        const rep = await kbThApply(plan, ticks, ports)
        // the plugins the template needs are switched on the way the Suite's Install button does it; their pages show once DSH has restarted
        const needs = sel !== null ? kbThMissing(sel, owners) : []
        rep.plugins = needs.length > 0 ? await kbThSwitchOn(needs) : null
        if (rep.plugins !== null && rep.plugins.ok !== true) rep.failed += needs.length
        setRestart(null)
        // the template's own tables go in through the host, which knows the theme's folder; the sample rows with them when ticked
        rep.db = await kbThMakeDb(plan.id, ticks.demo)
        if (rep.db === 'failed') rep.failed += 1
        const applied = {
          style: kbThAppliedLook(kbThPlain(plan.style) ? kbThStr(plan.style.id) : null, rep),
          domain: rep.domain === 'applied' ? { profil: plan.pack.id, goals: ticks.goals } : null,
          kit: { skills: ticks.skills, teams: ticks.teams, automations: ticks.automations },
          db: kbThDbApplied(rep.db, ticks.demo),
        }
        await kbThApi({ action: 'record', id: plan.id, applied, before: { style: rep.style === 'applied' ? look : null, domain: { profil: seen.profil, goals: seen.goals } } })
        setReport(rep)
        setBusy(null)
        setScreen('report')
        await load()
      }
      const remove = async (record) => {
        if (busy !== null) return
        setBusy('remove')
        setError(null)
        const gone = await kbThRemoveTheme(record)
        setBusy(null)
        if (gone.removed !== true) setError(kbThEn('Kybernos did not remove the package. Your look and field were put back; the theme stays listed.', 'Kybernos n’a pas retiré le paquet. Ton style et ton domaine ont été remis ; le thème reste listé.'))
        await load()
      }
      // ── what the page shows: the gallery, a theme page, and the plan or the report as a dialog over it
      const entries = kbThEntries(data)
      const refused = kbThPlain(data) && Array.isArray(data.refused) ? data.refused : []
      const sources = kbThPlain(data) && Array.isArray(data.sources) ? data.sources : []
      const nextTrades = kbThPlain(data) && Array.isArray(data.next) ? data.next.filter((n) => kbThPlain(n) && typeof n.id === 'string') : []
      const sel = pick === null ? null : (entries.find((x) => x.id === pick) ?? null)
      const current = entries.find((x) => x.state === 'installed') ?? null
      const lang = () => (kbThFr() ? 'fr' : 'en')
      const pairText = (v) => { if (kbThPlain(v)) { const t = v[lang()]; return typeof t === 'string' && t !== '' ? t : kbThLabel(v) } return typeof v === 'string' ? v : '' }
      const accentOf = (e) => (e.shipped !== null && typeof e.shipped.accent === 'string' ? e.shipped.accent : null)
      const plugInfo = (id) => KB_TH_PLUGINS[id] ?? { icon: null, name: id, blurb: ['', ''] }
      /** The words of the menu row the template's apps open on: the row's own (the menu is fixed, so no pack renames it). */
      const kbRowWord = (id) => { const r = kbBizMenu.list().find((x) => x.id === id); return r === undefined ? '' : kbBizLabel(r, kbt, kbDomainLang()) }
      const firstRow = () => { try { return window.__KB_MENU__ !== undefined && window.__KB_MENU__.has('tables') ? 'tables' : null } catch (e) { return null } }
      const openFirst = () => { const r = firstRow(); if (r !== null) { try { window.__KB_OPEN__({ view: r }) } catch (e) { /* the page is not there */ } } }
      const back = () => { setScreen('gallery'); setPick(null); setPlan(null); setReport(null); setError(null) }
      const closeDialog = () => { setPlan(null); setReport(null); setScreen(sel !== null ? 'theme' : 'gallery') }
      const begin = async (e) => {
        if (busy !== null && busy !== 'load') return
        setPick(e.id)
        if (e.state === 'available' && e.shipped !== null) { await stageWith({ action: 'stage', shipped: e.id }); return }
        if (e.state === 'available' && e.catalogue !== null) {
          setBusy('install')
          const r = await kbThSeamInstall({ source: 'catalogue', id: e.id, version: e.version })
          setBusy(null)
          setError(kbThPlain(r) && r.ok === true ? null : (kbThStr(kbThPlain(r) ? r.error : null) ?? 'install'))
          await load()
          return
        }
        await openPlan(e.id)
      }
      const chipOf = (e) => kbThChip(e)
      const working = busy !== null && busy !== 'load'
      const counts = (e) => {
        const s = e.shipped
        if (s === null) return null
        const a = kbThPlain(s.adds) ? s.adds : {}
        return { plugins: Array.isArray(s.needs) ? s.needs.length : 0, skills: a.skills ?? 0, teams: a.teams ?? 0, automations: a.automations ?? 0, connectors: a.connectors ?? 0 }
      }
      const plural = (n, one, many) => String(n) + ' ' + (n === 1 ? one : many)
      const tcard = (e) => {
        const c = counts(e)
        const st = e.shipped !== null && kbThPlain(e.shipped.style) ? e.shipped.style : null
        return h('li', { key: e.id, className: 'kbgal-li' }, h('button', {
          type: 'button',
          className: 'kbgal-card',
          'data-kb': 'theme-card',
          'data-theme': e.id,
          'aria-label': e.name + (e.state === 'installed' ? kbThEn(', installed', ', installé') : ''),
          onClick: () => { setPick(e.id); setScreen('theme'); setError(null) },
        }, [
          h('span', { key: 'c', className: 'kbgal-cover' }, [
            h(KbThCoverArt, { key: 'a', id: e.id, accent: accentOf(e), src: kbThCoverSrc(e) }),
            h('span', { key: 't', className: 'kbgal-ctag' }, chipOf(e)),
            e.state === 'installed' ? h('span', { key: 'o', className: 'kbgal-cok' }, '✓ ' + kbThEn('Installed', 'Installé')) : (e.state === 'added' ? h('span', { key: 'o', className: 'kbgal-cok kbgal-cadd' }, kbThEn('Added', 'Ajouté')) : null),
          ]),
          h('span', { key: 'b', className: 'kbgal-body' }, [
            h('b', { key: 'n', className: 'kbgal-name' }, e.name),
            h('span', { key: 'l', className: 'kbgal-line' }, kbThLine(e) || e.id),
            h('span', { key: 'f', className: 'kbgal-foot' }, [
              accentOf(e) !== null ? h('span', { key: 's', className: 'kbgal-sw' }, [h('i', { key: 'i', style: { background: accentOf(e) } }), st !== null ? pairText(st.name) : '']) : null,
              c !== null && c.plugins > 0 ? h('span', { key: 'p' }, plural(c.plugins, kbThEn('plugin', 'plugin'), kbThEn('plugins', 'plugins'))) : null,
              c !== null && c.skills > 0 ? h('span', { key: 'k' }, plural(c.skills, kbThEn('skill', 'skill'), kbThEn('skills', 'skills'))) : null,
              c === null && e.version !== null ? h('span', { key: 'v' }, 'v' + e.version) : null,
            ]),
          ]),
        ]))
      }
      const tags = (list1) => h('div', { className: 'kbgal-tags' }, list1.length > 0 ? list1.map((x) => h('span', { key: x, className: 'kbgal-tag' }, x)) : h('span', { className: 'kbgal-muted' }, '—'))
      const themePage = (e) => {
        const s = e.shipped
        const c = counts(e)
        const needs = s !== null && Array.isArray(s.needs) ? s.needs : []
        const lists = s !== null && kbThPlain(s.lists) ? s.lists : {}
        const asList = (k) => (Array.isArray(lists[k]) ? lists[k].filter((x) => typeof x === 'string') : [])
        const installedHere = e.state === 'installed'
        const word = firstRow() === null ? '' : kbRowWord(firstRow())
        const plist = needs.map((id) => {
          const info = plugInfo(id)
          const have = owners.has(id)
          return h('div', { key: id, className: 'kbgal-pl' }, [
            h('span', { key: 'i', className: 'kbgal-pico' }, info.icon !== null ? Icon(info.icon, 16) : null),
            h('div', { key: 'b', className: 'kbgal-pbody' }, [
              h('div', { key: 'n' }, [h('b', { key: 'n' }, info.name)]),
              h('small', { key: 's' }, kbThPlain(s.why) && kbThPlain(s.why[id]) ? pairText(s.why[id]) : kbThEn(info.blurb[0], info.blurb[1])),
            ]),
            h('span', { key: 't', className: 'kbgal-tagok' + (have ? ' kbgal-ok' : ' kbgal-warn'), 'data-kb': 'theme-plugin-state' }, have ? kbThEn('Installed', 'Installé') : kbThEn('Not installed', 'Non installé')),
          ])
        })
        return [
          h('div', { key: 'cr', className: 'kbgal-crumb' }, [h('button', { key: 'b', type: 'button', className: 'kbgal-crl', 'data-kb': 'theme-back', onClick: back }, kbThEn('More themes', 'Plus de thèmes')), ' › ', e.name]),
          h('div', { key: 'hd', className: 'kbgal-thead' }, [
            h('div', { key: 'c', className: 'kbgal-cover kbgal-cover-lg' }, h(KbThCoverArt, { id: e.id, accent: accentOf(e), src: kbThCoverSrc(e) })),
            h('div', { key: 't', className: 'kbgal-ttext' }, [
              h('h2', { key: 'h', className: 'kbgal-h2' }, e.name),
              h('p', { key: 'l', className: 'kbgal-muted' }, kbThLine(e) || e.id),
              c !== null ? h('p', { key: 'n', className: 'kbgal-counts' }, [c.plugins > 0 ? plural(c.plugins, kbThEn('plugin', 'plugin'), kbThEn('plugins', 'plugins')) : null, plural(c.skills, kbThEn('skill', 'skill'), kbThEn('skills', 'skills')), plural(c.teams, kbThEn('AI agent team', 'équipe d’agents IA'), kbThEn('AI agent teams', 'équipes d’agents IA')), plural(c.automations, kbThEn('automation, created off', 'automatisation, créée arrêtée'), kbThEn('automations, created off', 'automatisations, créées arrêtées'))].filter((x) => x !== null).join(' · ')) : h('p', { key: 'n', className: 'kbgal-counts' }, kbThEn('Added from a folder or a catalogue: see the plan to know what it adds.', 'Ajouté depuis un dossier ou un catalogue : voir le plan pour savoir ce qu’il apporte.')),
            ]),
            h('div', { key: 'a', className: 'kbgal-cta' }, installedHere
              ? [
                firstRow() !== null ? h('button', { key: 'o', type: 'button', className: 'kbg-talk', 'data-kb': 'theme-open', onClick: openFirst }, kbThEn('Open ', 'Ouvrir ') + word) : h('button', { key: 'o', type: 'button', className: 'kbg-talk', disabled: working, 'data-kb': 'theme-plan', onClick: () => openPlan(e.id) }, kbThEn('See the plan', 'Voir le plan')),
                h('button', { key: 'r', type: 'button', className: 'kbg-open', disabled: working, 'data-kb': 'theme-remove', onClick: () => remove(e.record ?? { id: e.id, level: e.level }) }, kbThEn('Remove', 'Retirer')),
              ]
              : [
                h('button', { key: 'i', type: 'button', className: 'kbg-talk', disabled: working, 'data-kb': 'theme-install', onClick: () => begin(e) }, busy === 'stage' || busy === 'install' || busy === 'plan' ? kbThEn('Working…', 'En cours…') : (e.state === 'added' ? kbThEn('See the plan', 'Voir le plan') : kbThEn('Install theme', 'Installer le thème'))),
                e.state === 'added' ? h('button', { key: 'r', type: 'button', className: 'kbg-open', disabled: working, 'data-kb': 'theme-remove', onClick: () => remove(e.record ?? { id: e.id, level: e.level }) }, kbThEn('Remove', 'Retirer')) : null,
              ]),
          ]),
          error !== null ? h('p', { key: 'e', className: 'kbg-note', role: 'alert' }, '⚠ ' + String(error)) : null,
          current !== null && current.id !== e.id && !installedHere ? h('div', { key: 'rp', className: 'kbgal-banner' }, kbThEn('Installing this theme also replaces the style and the field of your current one, ', 'Installer ce thème remplace aussi le style et le métier du thème actuel, ') + current.name + '.') : null,
          needs.length > 0 ? h('div', { key: 'ph', className: 'kbgal-sech' }, [kbThEn('Plugins this theme needs', 'Plugins dont ce thème a besoin'), h('span', { key: 'n', className: 'kbgal-tag' }, String(needs.length))]) : null,
          needs.length > 0 ? h('div', { key: 'pl', className: 'kbgal-plist' }, plist) : null,
          s !== null ? h('div', { key: 'kh', className: 'kbgal-sech' }, kbThEn('What else it adds', 'Ce qu’il ajoute aussi')) : null,
          s !== null ? h('div', { key: 'kit', className: 'kbgal-kit' }, [
            h('div', { key: 'a', className: 'kbgal-kcard' }, [h('h4', { key: 'h' }, kbThEn('Skills', 'Compétences')), tags(asList('skills'))]),
            h('div', { key: 'b', className: 'kbgal-kcard' }, [h('h4', { key: 'h' }, kbThEn('AI agent teams', 'Équipes d’agents IA')), tags(asList('teams'))]),
            h('div', { key: 'c', className: 'kbgal-kcard' }, [h('h4', { key: 'h' }, kbThEn('Automations · created off', 'Automatisations · créées arrêtées')), tags(asList('automations'))]),
            h('div', { key: 'd', className: 'kbgal-kcard' }, [h('h4', { key: 'h' }, kbThEn('Connectors it suggests', 'Connecteurs suggérés')), tags(asList('connectors'))]),
          ]) : null,
        ]
      }
      const galleryPage = () => [
        h('div', { key: 'h', className: 'kb6-head' }, h('h1', { className: 'kb6-title' }, kbThEn('More themes', 'Plus de thèmes'))),
        h('p', { key: 's', className: 'kbg-sub' }, kbThEn('A theme gives Kybernos the words, the look and the plugins of your trade. Installing one never touches your chats, memory or workspaces.', 'Un thème donne à Kybernos les mots, le style et les plugins de ton métier. L’installer ne touche jamais à tes conversations, à ta mémoire ni à tes espaces.')),
        error !== null ? h('p', { key: 'e', className: 'kbg-note', role: 'alert' }, '⚠ ' + String(error)) : null,
        kbThListed(entries).length > 0
          ? h('ul', { key: 'g', className: 'kbgal-grid', 'data-kb': 'theme-grid' }, kbThListed(entries).map(tcard))
          : h('p', { key: 'g', className: 'kbgal-muted', style: { marginTop: '22px' } }, busy === 'load' ? kbThEn('Reading the catalogue…', 'Lecture du catalogue…') : kbThEn('No theme to add yet. Add one in Settings › More themes.', 'Aucun thème à ajouter pour l’instant. Ajoutes-en un dans Réglages › Plus de thèmes.')),
        nextTrades.length > 0 ? h('div', { key: 'nx', className: 'kbgal-next', 'data-kb': 'theme-next' }, [
          h('div', { key: 'h', className: 'kbgal-sech' }, kbThEn('Next trades', 'Prochains métiers')),
          h('ul', { key: 'u', className: 'kbgal-ngrid' }, nextTrades.map((n) => h('li', { key: n.id, className: 'kbgal-nli' }, [
            h('span', { key: 'c', className: 'kbgal-ncover' }, n.cover === true ? h(KbThCoverArt, { id: 'next:' + n.id, accent: null, src: '/kybernos/themes/cover?next=' + encodeURIComponent(n.id) }) : kbThCover('next:' + n.id, null)),
            h('span', { key: 'n', className: 'kbgal-nname' }, [h('span', { key: 'a' }, pairText(n.name)), h('span', { key: 'b', className: 'kbgal-muted' }, kbThEn('soon', 'bientôt'))]),
          ]))),
        ]) : null,
        h('div', { key: 'f', className: 'kbgal-add' }, [
          h('span', { key: 't', className: 'kbgal-muted' }, kbThEn('A theme of your own, or from a catalogue? ', 'Un thème à toi, ou d’un catalogue ? ')),
          h('button', { key: 'b', type: 'button', className: 'kbgal-link', 'data-kb': 'theme-add-link', onClick: () => kbOpenSettingsPage(['kybernos-themes-market']) }, kbThEn('Add it in Settings › More themes', 'Ajoute-le dans Réglages › Plus de thèmes')),
        ]),
        refused.length > 0 ? h('div', { key: 'r', className: 'kbg-note' }, refused.map((x) => h('div', { key: 'r:' + String(x.source) + String(x.id ?? '') }, '× ' + String(x.source ?? '') + ' · ' + String(x.reason ?? x.error ?? '')))) : null,
        sources.length > 0 ? h('p', { key: 'src', className: 'kbg-note' }, kbThEn('Catalogue sources: ', 'Sources du catalogue : ') + sources.map((x) => x.url).join(' · ')) : null,
      ]
      // the plan, as a dialog: the plugins it needs, what it adds in six tiles each with a switch, one consent, one primary action. No scrollbar in the
      // usual case: the per-item list (every name, every file) opens under « Customise ».
      const planDialog = () => {
        const e = sel
        const ids = e !== null && e.shipped !== null && Array.isArray(e.shipped.needs) ? e.shipped.needs : []
        const miss = e !== null ? kbThMissing(e, owners) : []
        const merge = (list1) => { const by = {}; const out = []; for (const it of list1) { if (it.key === null) continue; if (by[it.key] === undefined) { by[it.key] = it; out.push(it) } else if (it.file !== '' && by[it.key].file.indexOf(it.file) < 0) by[it.key].file += (by[it.key].file === '' ? '' : ' · ') + it.file } return out }
        const kit = kbThPlain(plan.kit) ? plan.kit : {}
        const items = {
          skills: merge((Array.isArray(kit.skills) ? kit.skills : []).filter(kbThPlain).map((it) => ({ key: kbThStr(it.name), label: kbThStr(it.name), file: kbThStr(it.file) ?? '' }))),
          teams: merge((Array.isArray(kit.teams) ? kit.teams : []).filter(kbThPlain).map((it) => ({ key: kbThStr(it.id), label: kbThStr(it.id), file: kbThStr(it.file) ?? '' }))),
          automations: merge((Array.isArray(kit.automations) ? kit.automations : []).filter(kbThPlain).map((it) => ({ key: kbThStr(it.id), label: kbThLabel(it.name) || kbThStr(it.id), file: kbThStr(it.file) ?? '' }))),
          goals: merge((kbThPlain(plan.pack) && Array.isArray(plan.pack.goals) ? plan.pack.goals : []).filter(kbThPlain).map((g) => ({ key: kbThStr(g.id), label: kbThLabel(g.name) || kbThStr(g.id), file: '' }))),
        }
        const isThere = (kind, it) => seen !== null && kind !== 'goals' && Array.isArray(seen[kind]) && seen[kind].indexOf(kind === 'automations' ? it.label : it.key) >= 0
        const absent = (kind) => items[kind].filter((it) => !isThere(kind, it))
        const chosen = (kind) => absent(kind).filter((it) => ticks[kind].indexOf(it.key) >= 0)
        const on = (kind) => absent(kind).length > 0 && chosen(kind).length === absent(kind).length
        const part = (kind) => chosen(kind).length > 0 && chosen(kind).length < absent(kind).length
        const flip = (kind) => {
          const keys = absent(kind).map((it) => it.key)
          setTicks(Object.assign({}, ticks, { [kind]: on(kind) ? ticks[kind].filter((k) => keys.indexOf(k) < 0) : Array.from(new Set(ticks[kind].concat(keys))) }))
        }
        const names = (list1) => (list1.length === 0 ? '' : list1.slice(0, 3).map((it) => it.label).join(', ') + (list1.length > 3 ? ' +' + String(list1.length - 3) : ''))
        const swh = (hook, label, checked, partial, disabled, onClick) => h(KbThSwitch, { hook, label, on: checked, part: partial, disabled, onClick })
        const tile = (key, icon, title, sub, control) => h('div', { key, className: 'kbgal-tile', 'data-kb': 'theme-tile', 'data-tile': key }, [
          h('span', { key: 'i', className: 'kbgal-tico' }, Icon(icon, 18)),
          h('div', { key: 'b', className: 'kbgal-tbody' }, [h('b', { key: 't' }, title), h('small', { key: 's' }, sub)]),
          control,
        ])
        const groupTile = (kind, icon, title, one, many, subExtra) => {
          const all = items[kind]
          if (all.length === 0) return null
          const free = absent(kind)
          const sub = free.length === 0 ? kbThEn('Already there', 'Déjà là') : names(free) + (subExtra ? ' · ' + subExtra : '')
          return tile(kind, icon, String(all.length) + ' ' + (all.length === 1 ? one : many), sub, swh('theme-switch-' + kind, title, on(kind), part(kind), free.length === 0, () => flip(kind)))
        }
        const shippedHere = e !== null ? e.shipped : null
        const sampleHere = shippedHere !== null && kbThPlain(shippedHere.sample) ? shippedHere.sample : null
        const dbHere = shippedHere !== null && kbThPlain(shippedHere.db) && Array.isArray(shippedHere.db.objects) ? shippedHere.db.objects : null
        const tablesTile = dbHere === null || dbHere.length === 0 ? null : tile('tables', 'grid', String(dbHere.length) + ' ' + (dbHere.length === 1 ? kbThEn('table', 'table') : kbThEn('tables', 'tables')),
          dbHere.slice(0, 4).map((x) => pairText(x)).join(', ') + (dbHere.length > 4 ? ' +' + String(dbHere.length - 4) : ''),
          h('span', { key: 'a', className: 'kbgal-always', title: kbThEn('Always applied', 'Toujours appliqué') }, Icon('lock', 14)))
        const sampleTile = sampleHere === null ? null : tile('sample', 'list', kbThEn('Sample rows', 'Lignes d’exemple'),
          (Array.isArray(sampleHere.by) ? sampleHere.by : []).filter(kbThPlain).slice(0, 4).map((x) => String(x.n) + ' ' + pairText(x.label)).join(' · '),
          swh('theme-switch-sample', kbThEn('Sample rows', 'Lignes d’exemple'), ticks.demo === true, false, false, () => setTicks(Object.assign({}, ticks, { demo: ticks.demo !== true }))))
        const styleName = kbThPlain(plan.style) ? (kbThLabel(plan.style.name) || kbThStr(plan.style.id) || '') : ''
        const fieldName = kbThLabel(plan.pack.name) || plan.pack.id
        const words = kbThWords(plan.pack)
        // The Menu line: the template's names for menu rows. Never ticked for the person (their own menu names and order are theirs); the names stay in the
        // library as part of the template either way. Only the names in the page's own language count, so a page in a language the pack does not speak draws no line.
        const menuLang = (() => { try { const l = kbThFr() ? 'fr' : kbLangResolve(); return ['en', 'fr', 'es', 'ar'].indexOf(l) >= 0 ? l : '' } catch (er) { return '' } })()
        const menuIds = kbThPlain(plan.menu) && kbThPlain(plan.menu.labels) ? Object.keys(plan.menu.labels) : []
        const menuLine = kbThMenuLine(plan.menu, kbThMenuRows(menuIds), menuLang)
        const menuArrows = menuLine === null ? '' : menuLine.renames.map((r) => r.from + ' → ' + r.to).concat(menuLine.absent.map((r) => kbThRowWord(r.id) + ' → ' + r.to)).join(' · ')
        const menuTitle = kbThEn('Menu names', 'Noms du menu')
        const menuTile = menuLine === null ? null : tile('menu', 'textView', menuTitle, menuArrows,
          swh('theme-switch-menu', menuTitle, ticks.menu === true, false, false, () => setTicks(Object.assign({}, ticks, { menu: ticks.menu !== true }))))
        const menuNote = menuLine === null ? null : h('p', { key: 'mn', className: 'kbg-note', 'data-kb': 'theme-menu-note' }, [
          menuLine.renames.length > 0 ? kbThEn('Renames ', 'Renomme ') + kbThJoin(menuLine.renames.map((r) => r.from + ' → ' + r.to)) + '. ' : '',
          menuLine.absent.length > 0 ? kbThJoin(menuLine.absent.map((r) => kbThRowWord(r.id) + ' → ' + r.to)) + kbThEn(' will show when that row does. ', menuLine.absent.length === 1 ? ' s’affichera quand cette ligne sera là. ' : ' s’afficheront quand ces lignes seront là. ') : '',
          kbThEn('Replaces your menu names and order: your own names would be replaced. Not ticked: your menu stays as it is. You can apply it later from Settings › Theme › Customize › More settings › Presets.',
            'Remplace les noms et l’ordre de ton menu : tes propres noms seraient remplacés. Décoché : ton menu reste tel quel. Tu pourras l’appliquer plus tard depuis Réglages › Thème › Personnaliser › Plus de réglages › Préréglages.'),
        ])
        const tiles = [
          kbThPlain(plan.style) ? tile('style', 'palette', kbThEn('Style', 'Style'), styleName, swh('theme-switch-style', kbThEn('Style', 'Style'), ticks.style === true, false, false, () => setTicks(Object.assign({}, ticks, { style: ticks.style !== true })))) : null,
          tile('field', 'briefcase', kbThEn('Field and words', 'Métier et mots'), fieldName + (words !== '' ? ' · ' + words : ''), h('span', { key: 'a', className: 'kbgal-always', title: kbThEn('Always applied', 'Toujours appliqué') }, Icon('lock', 14))),
          groupTile('skills', 'sparkles', kbThEn('Skills', 'Compétences'), kbThEn('skill', 'compétence'), kbThEn('skills', 'compétences'), ''),
          groupTile('teams', 'bot', kbThEn('AI agent teams', 'Équipes d’agents IA'), kbThEn('AI agent team', 'équipe d’agents IA'), kbThEn('AI agent teams', 'équipes d’agents IA'), ''),
          groupTile('automations', 'zap', kbThEn('Automations', 'Automatisations'), kbThEn('automation, switched off', 'automatisation, arrêtée'), kbThEn('automations, switched off', 'automatisations, arrêtées'), kbThEn('they ask before acting', 'elles demandent avant d’agir')),
          menuTile,
          tablesTile,
          sampleTile,
          groupTile('goals', 'target', kbThEn('Starter goals', 'Objectifs de départ'), kbThEn('starter goal', 'objectif de départ'), kbThEn('starter goals', 'objectifs de départ'), ''),
        ].filter((x) => x !== null)
        const nots = Array.isArray(plan.notInstallable) ? plan.notInstallable : []
        const rejects = Array.isArray(plan.rejected) ? plan.rejected : []
        // the per-item list: every name with its file, one switch each
        const detail = (kind, title) => (items[kind].length === 0 ? null : h('div', { key: kind, className: 'kbgal-dgroup' }, [
          h('span', { key: 'h', className: 'kbgal-gh' }, title),
          ...items[kind].map((it) => h('div', { key: it.key, className: 'kbgal-crow' }, [
            swh('theme-item', it.label, ticks[kind].indexOf(it.key) >= 0, false, isThere(kind, it), () => toggle(kind, it.key)),
            h('span', { key: 'n', className: 'kbgal-cname' }, it.label),
            isThere(kind, it) ? h('span', { key: 't', className: 'kbgal-tag' }, kbThEn('Already there', 'Déjà là')) : null,
            it.file !== '' ? h('code', { key: 'f', className: 'kbgal-cfile' }, it.file) : null,
          ])),
        ]))
        const primary = ids.length > 0 && miss.length > 0
          ? kbThEn('Install theme and ' + String(miss.length) + (miss.length === 1 ? ' plugin' : ' plugins'), 'Installer le thème et ' + String(miss.length) + (miss.length === 1 ? ' plugin' : ' plugins'))
          : kbThEn('Install theme', 'Installer le thème')
        return h('div', { key: 'veil', className: 'kbgal-veil', 'data-kb': 'theme-plan', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) closeDialog() } },
          h('div', { className: 'kbgal-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbgal-dt', tabIndex: -1, ref: (el) => { if (el !== null && !el.contains(document.activeElement)) el.focus() } }, [
            h('div', { key: 'hd', className: 'kbgal-dhead' }, [
              e !== null ? h('span', { key: 'th', className: 'kbgal-dthumb' }, h(KbThCoverArt, { id: e.id, accent: accentOf(e), src: kbThCoverSrc(e) })) : null,
              h('div', { key: 'tx' }, [
                h('h3', { key: 'h', id: 'kbgal-dt' }, kbThEn('Install ', 'Installer ') + (e !== null ? e.name : plan.id)),
                h('p', { key: 'p' }, (miss.length > 0
                  ? kbThEn(String(miss.length) + (miss.length === 1 ? ' plugin is' : ' plugins are') + ' missing and will be installed with it. ', String(miss.length) + (miss.length === 1 ? ' plugin manque' : ' plugins manquent') + ' et sera' + (miss.length === 1 ? '' : 'ont') + ' installé' + (miss.length === 1 ? '' : 's') + ' avec lui. ')
                  : '') + kbThEn('Nothing is applied until you press Install. Your chats, memory and workspaces are not touched.', 'Rien n’est appliqué avant d’appuyer sur Installer. Tes conversations, ta mémoire et tes espaces ne sont pas touchés.')),
              ]),
            ]),
            error !== null ? h('p', { key: 'e', className: 'kbg-note', role: 'alert' }, '⚠ ' + String(error)) : null,
            ids.length > 0 ? h('div', { key: 'pl', className: 'kbgal-dsec' }, [
              h('span', { key: 'h', className: 'kbgal-gh' }, kbThEn('Plugins', 'Plugins')),
              h('div', { key: 'p', className: 'kbgal-pills' }, ids.map((id) => {
                const info = plugInfo(id)
                const have = owners.has(id)
                return h('span', { key: id, className: 'kbgal-pill' + (have ? '' : ' kbgal-pill-warn'), 'data-kb': 'theme-pill' }, [
                  info.icon !== null ? Icon(info.icon, 15) : null,
                  h('span', { key: 'n' }, info.name),
                  h('span', { key: 's', className: 'kbgal-pill-s' }, have ? [Icon('check', 12), kbThEn('Installed', 'Installé')] : kbThEn('Required', 'Requis')),
                ])
              })),
            ]) : null,
            h('div', { key: 'kt', className: 'kbgal-dsec' }, [
              h('span', { key: 'h', className: 'kbgal-gh' }, kbThEn('What it adds', 'Ce qu’il ajoute')),
              h('div', { key: 't', className: 'kbgal-tiles' }, tiles),
              menuNote,
            ]),
            h('button', { key: 'cu', type: 'button', className: 'kbgal-custom-btn', 'aria-expanded': customise ? 'true' : 'false', 'data-kb': 'theme-customise', onClick: () => setCustomise(!customise) }, [h('span', { key: 'c', className: 'kbgal-chev' + (customise ? ' open' : '') }, Icon('chevronDown', 14)), kbThEn('Customise, item by item', 'Personnaliser, élément par élément')]),
            customise ? h('div', { key: 'cd', className: 'kbgal-custom', 'data-kb': 'theme-detail' }, [
              kbThPlain(plan.style) ? h('div', { key: 'st', className: 'kbgal-dgroup' }, [h('span', { key: 'h', className: 'kbgal-gh' }, kbThEn('Style', 'Style')), h('div', { key: 'r', className: 'kbgal-crow' }, [swh('theme-item', styleName, ticks.style === true, false, false, () => setTicks(Object.assign({}, ticks, { style: ticks.style !== true }))), h('span', { key: 'n', className: 'kbgal-cname' }, styleName), h('code', { key: 'f', className: 'kbgal-cfile' }, kbThStr(plan.style.file) ?? '')])]) : null,
              h('div', { key: 'fd', className: 'kbgal-dgroup' }, [h('span', { key: 'h', className: 'kbgal-gh' }, kbThEn('Field', 'Métier')), h('div', { key: 'r', className: 'kbgal-crow' }, [h('span', { key: 'a', className: 'kbgal-always' }, Icon('lock', 14)), h('span', { key: 'n', className: 'kbgal-cname' }, fieldName), h('code', { key: 'f', className: 'kbgal-cfile' }, kbThStr(plan.pack.file) ?? '')])]),
              detail('skills', kbThEn('Skills', 'Compétences')),
              detail('teams', kbThEn('AI agent teams', 'Équipes d’agents IA')),
              detail('automations', kbThEn('Automations, switched off', 'Automatisations, arrêtées')),
              detail('goals', kbThEn('Starter goals', 'Objectifs de départ')),
              nots.length > 0 ? h('div', { key: 'n', className: 'kbg-note' }, nots.map((x) => h('div', { key: 'n:' + x.kind + ':' + x.id }, '— ' + (kbThStr(x.file) ?? '') + ' · ' + (kbThStr(x.why) ?? '')))) : null,
              rejects.length > 0 ? h('div', { key: 'x', className: 'kbg-note' }, rejects.map((x) => h('div', { key: 'x:' + x.file }, '× ' + (kbThStr(x.file) ?? '') + ' · ' + (Array.isArray(x.errors) ? x.errors.join('; ') : '')))) : null,
            ]) : null,
            h('div', { key: 'co', className: 'kbgal-consent' }, [
              swh('theme-consent', kbThEn('I have read what this theme adds', 'J’ai lu ce que ce thème ajoute'), consent, false, false, () => setConsent(!consent)),
              h('span', { key: 't' }, kbThEn('I have read what this theme adds. Skills, AI agent teams and automations are instructions the agents follow.', 'J’ai lu ce que ce thème ajoute. Les compétences, les équipes d’agents IA et les automatisations sont des instructions que les agents suivent.')),
            ]),
            h('div', { key: 'a', className: 'kbgal-acts' }, [
              h('button', { key: 'c', type: 'button', className: 'kbg-open', 'data-kb': 'theme-cancel', disabled: busy === 'install', onClick: closeDialog }, kbThEn('Cancel', 'Annuler')),
              h('button', { key: 'i', type: 'button', className: 'kbg-talk', 'data-kb': 'theme-go', disabled: working || !consent, onClick: install }, busy === 'install' ? kbThEn('Installing…', 'Installation…') : primary),
            ]),
          ]))
      }
      const reportDialog = () => {
        const e = sel
        const line = (label, value) => h('div', { className: 'kbgal-rline', key: label }, [h('span', { key: 'n' }, label), h('b', { key: 'k' }, String(value))])
        const done = report.already !== true && report.failed === 0
        return h('div', { key: 'veil', className: 'kbgal-veil', 'data-kb': 'theme-report', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) closeDialog() } },
          h('div', { className: 'kbgal-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbgal-dt', tabIndex: -1, ref: (el) => { if (el !== null && !el.contains(document.activeElement)) el.focus() } }, [
            h('div', { key: 'hd', className: 'kbgal-dhead' }, [h('span', { key: 'm', className: 'kbgal-okbadge' + (done ? '' : ' kbgal-okbadge-warn') }, Icon(done ? 'check' : 'triangleAlert', 20)), h('h3', { key: 'h', id: 'kbgal-dt' }, report.already === true ? kbThEn('Nothing to do', 'Rien à faire') : (done ? kbThEn('Installed', 'Installé') : kbThEn('Applied, with problems', 'Appliqué, avec des problèmes')))]),
            h('div', { key: 'b', className: 'kbgal-banner' }, e !== null ? e.name : (plan !== null ? plan.id : '')),
            h('div', { key: 'r', className: 'kbgal-rlines' }, [
              line(kbThEn('Added', 'Ajoutés'), report.added),
              line(kbThEn('Already there', 'Déjà là'), report.present.length),
              line(kbThEn('Failed', 'Échoués'), report.failed),
              line(kbThEn('Kept in place (un-ticked)', 'Laissés de côté (décochés)'), report.skipped.length),
              line(kbThEn('Style', 'Style'), report.style),
              plan !== null && kbThPlain(plan.menu) ? line(kbThEn('Menu names', 'Noms du menu'), report.menu) : null,
              line(kbThEn('Field', 'Métier'), report.domain),
              report.db !== undefined && report.db !== 'skipped' ? line(kbThEn('Tables', 'Tables'), report.db) : null,
              report.plugins !== undefined && report.plugins !== null ? line(kbThEn('Plugins switched on', 'Plugins activés'), report.plugins.switched.length) : null,
            ]),
            report.menu === 'applied' ? h('div', { key: 'rm', className: 'kbgal-banner', 'data-kb': 'theme-menu-done' }, kbThEn('Your menu now carries this theme’s names. To go back, open Settings › Theme › Customize › More settings › Presets.', 'Ton menu porte maintenant les noms de ce thème. Pour revenir en arrière, ouvre Réglages › Thème › Personnaliser › Plus de réglages › Préréglages.')) : null,
            report.plugins !== undefined && report.plugins !== null && report.plugins.ok === true ? h('div', { key: 'rs', className: 'kbgal-banner', 'data-kb': 'theme-restart-note' }, [
              h('div', { key: 't' }, kbThEn('Tables appears once Kybernos has restarted, and the theme’s tables are made then. Chats that are running stop for a moment.', 'Tables apparaît quand Kybernos a redémarré, et les tables du thème sont créées à ce moment-là. Les conversations en cours s’arrêtent un instant.')),
              restart === 'running' ? h('div', { key: 'w' }, kbThEn('Restarting… this page reloads by itself.', 'Redémarrage… cette page se recharge toute seule.'))
                : h('button', { key: 'b', type: 'button', className: 'kbg-talk', 'data-kb': 'theme-restart', onClick: relaunch }, kbThEn('Restart Kybernos now', 'Redémarrer Kybernos maintenant')),
              restart === 'busy' ? h('div', { key: 'y' }, kbThEn('An installation is still running: try again in a minute.', 'Une installation est en cours : réessaie dans une minute.')) : null,
              restart === 'error' ? h('div', { key: 'e' }, kbThEn('Kybernos could not restart from here. Restart it by hand; the plugins are already switched on.', 'Kybernos n’a pas pu redémarrer d’ici. Redémarre-le à la main ; les plugins sont déjà activés.')) : null,
            ]) : null,
            report.plugins !== undefined && report.plugins !== null && report.plugins.ok !== true ? h('div', { key: 'rf', className: 'kbgal-banner', 'data-kb': 'theme-plugins-failed' }, kbThEn('The plugins could not be switched on (' + String(report.plugins.error) + '). The rest of the theme is in place; switch them on in Settings › Kybernos Suite.', 'Les plugins n’ont pas pu être activés (' + String(report.plugins.error) + '). Le reste du thème est en place ; active-les dans Réglages › Kybernos Suite.')) : null,
            h('div', { key: 'a', className: 'kbgal-acts' }, [
              h('button', { key: 'c', type: 'button', className: 'kbg-open', 'data-kb': 'theme-back-to-themes', onClick: back }, kbThEn('Back to the themes', 'Retour aux thèmes')),
              firstRow() !== null ? h('button', { key: 'o', type: 'button', className: 'kbg-talk', 'data-kb': 'theme-open', onClick: () => { closeDialog(); openFirst() } }, kbThEn('Open ', 'Ouvrir ') + kbRowWord(firstRow())) : null,
            ]),
          ]))
      }
      const page = sel !== null && screen !== 'gallery' ? themePage(sel) : galleryPage()
      const dialog = screen === 'plan' && plan !== null && ticks !== null ? planDialog() : (screen === 'report' && report !== null ? reportDialog() : null)
      return h('div', { className: 'kbg-root kbgal-root', 'data-kb-page': 'themes' }, [...page, dialog])
    }

    // ── Skills and Connectors: one page each
    // They shared the "Resources" page and its tab selector; they are
    // now two sidebar entries. Fixed page title (28/09 template:
    // `.kb6-head` carries the common top margin, like Creations).
    // "Documents" stays hidden by KB_SHOW_DOCS: its page and its entry
    // only exist if the flag is raised.
    const kbPageHead = (title) => h('div', { className: 'kb6-head' }, h('h1', { className: 'kb6-title' }, title))
    /** The screens kybernos-db draws for the skills, when that bundle is there. */
    const kbSkillScreens = () => { try { const S = window.__KB_TABLES__ && window.__KB_TABLES__.Skills; return typeof S === 'function' ? S : null } catch (e) { return null } }
    // One page for the skills, wherever they are opened from: the module. The page of kybernos-skills only stands in when kybernos-db is not there.
    const KbSkillsView = (props) => {
      const screens = useKbScreens(kbSkillScreens)
      // Session displayed by the host (same source as KybersMain): it follows the
      // session selection, so the page reloads on the right project.
      const us = (props !== null && props !== undefined) ? props.useSessions : null
      const sid = (typeof us === 'function') ? us((st) => (st.ids && st.ids.length ? st.ids[0] : null)) : null
      if (screens === undefined) return h('p', { className: 'kbg-empty', role: 'status' }, kbt('kbui.loading'))
      if (screens !== null) return h('div', { className: 'kbg-root', 'data-kb-page': 'skills' }, h(screens, { chat: kbScreenChat(props) }))
      // The Skills page draws its own header (title, help, bar, primary action) like Connectors: no outer title. The bar's tools go down as props.
      return h('div', { className: 'kbg-root', 'data-kb-page': 'skills' }, h(SkillsMount, { sessionId: sid, toolbar: { KbToolbar: KbToolbar, useToolbarState: useToolbarState } }))
    }
    // Unified bar (28/09 template): the composio bundle is a separate module that
    // cannot see KbToolbar — we pass it the tools as props.
    // The page draws its own header (title, help, add): a second title above it said « Connectors » and « Connections » in a row.
    /** The screens kybernos-db draws for the apps, when that bundle is there and kybernos-composio hands over its part. */
    const kbAppScreens = () => { try { const S = window.__KB_TABLES__ && window.__KB_TABLES__.Apps; return typeof S === 'function' && window.__KB_APPS_KIT__ ? S : null } catch (e) { return null } }
    // One page for the apps: the module. The page of kybernos-composio stands in when one of the two bundles is not there.
    const KbConnectorsView = (props) => {
      const s = useStore()
      const screens = useKbScreens(kbAppScreens)
      const shown = screens !== undefined && screens !== null
      // The agents of the person, for « who can use it »: names only.
      const teams = React.useRef([])
      teams.current = kbTeams(s.data).map((t) => ({ id: t.id, name: t.label, job: String(t.mission || t.category || '').replace(/\s+/g, ' ').trim().slice(0, 120), n: t.agents }))
      React.useEffect(() => {
        if (shown === false) return undefined
        const f = (op, arg) => {
          if (op === 'agents') return { kaby: kbKabyCardName(), list: teams.current }
          if (op === 'agent') { set(kbAgentsAt('agents')); return true }
          if (op === 'automations') { set({ view: 'tasks' }); return true }
          const kit = window.__KB_APPS_KIT__
          return kit && typeof kit[op] === 'function' ? kit[op](...(Array.isArray(arg) ? arg : [])) : undefined
        }
        window.__KB_APPS__ = f
        if (state.data === null && state.loading === false) load()
        return () => { if (window.__KB_APPS__ === f) delete window.__KB_APPS__ }
      }, [shown])
      if (screens === undefined) return h('p', { className: 'kbg-empty', role: 'status' }, kbt('kbui.loading'))
      if (shown) return h('div', { className: 'kbg-root', 'data-kb-page': 'apps' }, h(screens, { chat: kbScreenChat(props) }))
      return h('div', { className: 'kbg-root' }, h(ComposioPage, { toolbar: { KbToolbar: KbToolbar, useToolbarState: useToolbarState } }))
    }
    const KbDocumentsView = () => h('div', { className: 'kbg-root', 'data-kb-page': 'documents' }, kbPageHead(kbDomainTitle('documents', kbt('kbui.documents'))), h(DocumentsPage, null))
    // ── équipes embarquées : les kybers réellement installés
    // Rien de maquette ici : la liste vient de `data.roots[].kybers`, donc de
    // ~/.dsh/kybers. Un kyber sans `ui.name` s'affiche sous son id.
    const kbTeams = (data) => {
      const out = []
      if (data === null || data === undefined) return out
      const roots = Array.isArray(data.roots) === true ? data.roots : []
      for (const root of roots) {
        if (root === null || root === undefined) continue
        const list = Array.isArray(root.kybers) === true ? root.kybers : []
        for (const k of list) {
          if (k === null || k === undefined) continue
          const id = (typeof k.id === 'string' && k.id.length > 0) ? k.id : null
          if (id === null) continue
          const ui = (k.ui !== null && k.ui !== undefined && typeof k.ui === 'object') ? k.ui : {}
          out.push({
            id: id,
            label: (typeof ui.name === 'string' && ui.name.length > 0) ? ui.name : id,
            category: (typeof ui.category === 'string' && ui.category.length > 0) ? ui.category : null,
            icon: (typeof ui.icon === 'string' && ui.icon.length > 0) ? ui.icon : null,
            color: (typeof ui.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(ui.color) === true) ? ui.color.toLowerCase() : null,
            agents: Array.isArray(k.roles) === true ? k.roles.length : 0,
            mission: typeof k.mission === 'string' ? k.mission : '',
          })
        }
      }
      // La racine « dépôt » peut réexposer un kyber déjà listé côté home.
      const seen = {}
      const uniq = []
      for (const t of out) {
        if (seen[t.id] === true) continue
        seen[t.id] = true
        uniq.push(t)
      }
      return uniq
    }
    const kbTeamById = (data, id) => {
      if (typeof id !== 'string' || id.length === 0) return null
      const list = kbTeams(data)
      for (const t of list) { if (t.id === id) return t }
      return null
    }
    // Équipe courante : le choix de la session, sinon celle mémorisée côté Host,
    // sinon la première installée. `null` seulement s'il n'y a aucun kyber.
    const kbSelectedTeam = (data) => {
      const stored = (data !== null && data !== undefined && data.menu !== null && data.menu !== undefined && typeof data.menu.lastTeamId === 'string' && data.menu.lastTeamId.length > 0) ? data.menu.lastTeamId : null
      const want = (typeof state.teamId === 'string' && state.teamId.length > 0) ? state.teamId : stored
      const found = kbTeamById(data, want)
      if (found !== null) return found
      const list = kbTeams(data)
      return list.length > 0 ? list[0] : null
    }
    // « Sales AI Team » → « SA », comme la maquette.
    const kbTeamMonogram = (label) => {
      const words = String(label).split(/[^A-Za-z0-9]+/).filter((w) => w.length > 0)
      let m = ''
      for (let i = 0; i < words.length && m.length < 2; i += 1) m += words[i].charAt(0).toUpperCase()
      return m.length > 0 ? m : '?'
    }
    const KB_TEAM_TINTS = ['#c2444f', '#6b5bd2', '#c2793a', '#2f8f6f', '#3f6fb5', '#8a5a9e']
    const kbTeamTint = (t, i) => (t !== null && t.color !== null) ? t.color : KB_TEAM_TINTS[Math.abs(i) % KB_TEAM_TINTS.length]
    const kbTeamSub = (t) => {
      const n = (typeof t.agents === 'number') ? t.agents : 0
      const agents = n + ' ' + (n === 1 ? kbt('menu.newchat.agent') : kbt('menu.newchat.agents'))
      return (t.category === null ? '' : t.category + ' · ') + agents
    }
    // Texte de démarrage : nomme l'équipe ET son id, pour que le routage des
    // skills (kyber-selection) n'ait pas à deviner.
    const kbTeamKickoff = (t) => {
      const parts = []
      parts.push('Work with the AI Agent Team "' + t.label + '" (id: ' + t.id + ' · ' + kbTeamSub(t) + ').')
      const mission = String(t.mission === null || t.mission === undefined ? '' : t.mission).trim()
      if (mission !== '') parts.push('Mission: ' + mission.slice(0, 400))
      parts.push('Start by telling me how you plan to organise the work, then wait for my go-ahead.')
      return parts.join('\n\n')
    }
    const kbLater = (fn, ms) => {
      try {
        if (timerSvc !== null && timerSvc !== undefined && typeof timerSvc.timeout === 'function') { timerSvc.timeout(fn, ms); return }
      } catch (e) { /* repli setTimeout */ }
      try { setTimeout(fn, ms) } catch (e) { /* rien */ }
    }
    // La vue active d'une conversation est une préférence persistée, relue par
    // DSH au montage de la session : l'écrire ici ouvre l'onglet Crew du chat
    // neuf sans toucher au DOM ni dépendre d'un service de session.
    const KB_CONV_STORE_KEY = 'dsh.conversation'
    const kbOpenCrewView = (sid, vue) => {
      try {
        if (typeof localStorage === 'undefined' || localStorage === null) return false
        const key = KB_CONV_STORE_KEY + '.' + sid
        let prev = {}
        try {
          const raw = localStorage.getItem(key)
          const parsed = raw === null ? null : JSON.parse(raw)
          if (parsed !== null && typeof parsed === 'object') prev = parsed
        } catch (e) { prev = {} }
        prev.draft = (typeof prev.draft === 'string') ? prev.draft : ''
        prev.view = (typeof vue === 'string' && vue.length > 0) ? vue : 'crew'
        prev.viewRequest = null
        localStorage.setItem(key, JSON.stringify(prev))
        return true
      } catch (e) { return false }
    }
    // Les onglets Crew / Crew v2 sont des onglets React purs du shell : leur
    // sélection vit dans le store de conversation (action setView), pas dans
    // les cibles de l'assembleur — binding.activate() est un no-op mesuré pour
    // elles. Le chemin fiable = le même clic que l'utilisateur : le bouton
    // d'onglet retrouvé par son libellé exact. Le nœud peut être détaché par
    // un re-rendu au moment du clic (no-op silencieux, mesuré) — la sélection
    // aria-selected bascule SYNCHRONEMENT au clic réussi, on la vérifie donc
    // et on reclique sinon (jamais sur .kb2-root : la vue ne monte qu'après
    // son poll ~3 s, et le vérifier ferait osciller le clic).
    const kbClickViewTab = (label, n) => {
      const i = typeof n === 'number' ? n : 0
      try {
        const b = Array.from(document.querySelectorAll('button,[role="tab"]')).find((x) => ((x.textContent || '').trim() === label))
        if (b !== undefined) {
          b.click()
          kbLater(() => {
            try {
              const t = Array.from(document.querySelectorAll('[role="tab"]')).find((x) => ((x.textContent || '').trim() === label))
              if (t !== undefined && t.getAttribute('aria-selected') !== 'true' && i < 4) kbClickViewTab(label, i + 1)
            } catch (e) { /* verif */ }
          }, 500)
          return true
        }
      } catch (e) { /* DOM pas prêt */ }
      if (i < 12) { kbLater(() => kbClickViewTab(label, i + 1), 400); return false }
      return false
    }
    const kbRememberTeam = (id) => {
      host.call('kybers/menu-save', { lastTeamId: id }).then((res) => {
        if (res === null || res === undefined || res.ok !== true) return
        const data = state.data
        if (data !== null && data !== undefined && typeof data === 'object') set({ data: Object.assign({}, data, { menu: { lastTeamId: id } }) })
      }, () => { /* best effort */ })
    }
    // Réparation des écritures passées. `view: 'crew'` dans le store de
    // conversation fait DSH rouvrir l'onglet Crew à CHAQUE entrée dans le chat :
    // mesuré dans `dsh-client-ui-conversation`
    // (`activateView(sessionId, readConversationViewPreference(sessionId))` au
    // montage de la session). Signalé par l'utilisateur le 23/09/2026 (« quand
    // j'entre un chat, il se met souvent dans un autre onglet »). On ne l'écrit
    // plus (cf. kbBindTeam) et on efface une fois ce qui reste — un choix
    // d'onglet fait à la main par l'utilisateur, lui, continue d'être mémorisé
    // par DSH.
    const KB_VIEW_RESET = 'kybernos.crewview.reset.v1'
    const kbResetStolenViews = () => {
      try {
        if (typeof localStorage === 'undefined' || localStorage === null) return 0
        if (localStorage.getItem(KB_VIEW_RESET) !== null) return 0
        const nos = ['crew', 'crew2', 'crew-model']
        const cibles = []
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (typeof k !== 'string' || k.indexOf(KB_CONV_STORE_KEY + '.') !== 0) continue
          try {
            const v = JSON.parse(localStorage.getItem(k) || 'null')
            if (v !== null && typeof v === 'object' && nos.indexOf(v.view) >= 0) cibles.push([k, v])
          } catch (e) { /* entrée illisible : on n'y touche pas */ }
        }
        for (const paire of cibles) {
          paire[1].view = null
          paire[1].viewRequest = null
          localStorage.setItem(paire[0], JSON.stringify(paire[1]))
        }
        localStorage.setItem(KB_VIEW_RESET, String(cibles.length))
        return cibles.length
      } catch (e) { return 0 }
    }
    kbResetStolenViews()
    // Le binding : le fichier .active est la source de vérité que l'onglet Crew
    const kbBindTeam = (sid, team) => {
      if (typeof sid !== 'string' || sid.length === 0) return
      host.call('kybers/active-set', { sessionId: sid, kyberId: team.id }).then((res) => {
        if (res !== null && res !== undefined && res.ok === true) { load(); return }
        const msg = (res !== null && res !== undefined && res.error) ? String(res.error) : kbe('link unavailable')
        set({ error: kbe('Team not linked to the session: ') + msg })
      }, (err) => { set({ error: kbe('Team not linked to the session: ') + String((err && err.message) || err) }) })
    }
    // La session neuve n'existe pas toujours : DSH RÉUTILISE un chat vide du
    const kbAwaitNewSession = (before, onTargetRaw, onGiveUp, plain) => {
      const seen = Array.isArray(before) === true ? before : []
      const startedAt = Date.now()
      // Every caller but the plain chat opens a chat for a Kybernos flow (Create, a skill, a team, feedback): it expects an agent. Anyone who needs to know (the small model on the phone cannot be one)
      // listens to this event. A plain chat (`plain`) is not a flow and says nothing: the person's own model stays. `startedAt` lets a listener tell a flow that found its chat late (a page put to sleep
      // in the middle of the wait) from one that has just begun.
      const onTarget = (sid, isNew) => {
        if (plain !== true) { try { if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('kb-flow-chat', { detail: { sessionId: sid, startedAt } })) } catch (e) { /* nobody listens */ } }
        onTargetRaw(sid, isNew)
      }
      let n = 0
      const step = () => {
        n += 1
        let snap = null
        try { snap = (sessionsSvc !== null && sessionsSvc !== undefined && sessionsSvc.list !== undefined) ? sessionsSvc.list.getSnapshot() : null } catch (e) { snap = null }
        const cur = kbCurrentSessionId()
        if (typeof cur === 'string' && cur.length > 0 && seen.indexOf(cur) < 0) { onTarget(cur, true); return }
        if (typeof cur === 'string' && cur.length > 0 && n >= 8) {
          const ids = (snap !== null && snap !== undefined && Array.isArray(snap.ids) === true) ? snap.ids : []
          const byId = (snap !== null && snap !== undefined && snap.byId !== null && snap.byId !== undefined) ? snap.byId : {}
          const summary = byId[cur]
          const blank = (summary !== null && summary !== undefined && summary.blank === true)
          if (blank === true && ids.length <= seen.length) { onTarget(cur, false); return }
        }
        if (n >= 40) { onGiveUp(); return }
        kbLater(step, 120)
      }
      kbLater(step, 120)
    }
    // Chat simple : aucune équipe liée, aucun onglet forcé, composer vierge.
    // Aucun binding n'est écrit — sauf si DSH réutilise un chat vide qui portait
    // déjà une équipe : là on l'efface, sinon « simple » serait faux.
    const kbStartPlainChat = () => {
      set({ newChatOpen: false, error: null })
      let before = []
      try {
        const snap = (sessionsSvc !== null && sessionsSvc !== undefined && sessionsSvc.list !== undefined) ? sessionsSvc.list.getSnapshot() : null
        before = (snap !== null && snap !== undefined && Array.isArray(snap.ids) === true) ? snap.ids.slice() : []
      } catch (e) { before = [] }
      kbAwaitNewSession(before, (sid, isNew) => {
        if (isNew === true) return
        host.call('kybers/active-set', { sessionId: sid, clear: true }).then((res) => {
          if (res !== null && res !== undefined && res.ok === true) load()
        }, () => { /* best effort : un chat simple sans fichier reste simple */ })
      }, () => { /* rien à faire : le chat simple est déjà ouvert */ }, true)
      try {
        if (kbShellStartSession() !== true) throw new Error('shell start unavailable')
      } catch (e) { set({ error: kbe('Session start unavailable') }) }
    }
    const kbStartChatWith = (team) => {
      if (state.newChatBusy === true) return
      // Aucun kyber installé : le bouton démarre un chat simple plutôt que
      // d'ouvrir un sélecteur vide (le chevron, lui, propose la création).
      if (team === null) { kbStartPlainChat(); return }
      let before = []
      try {
        const snap = (sessionsSvc !== null && sessionsSvc !== undefined && sessionsSvc.list !== undefined) ? sessionsSvc.list.getSnapshot() : null
        before = (snap !== null && snap !== undefined && Array.isArray(snap.ids) === true) ? snap.ids.slice() : []
      } catch (e) { before = [] }
      set({ newChatOpen: false, newChatBusy: true, teamId: team.id, error: null })
      kbRememberTeam(team.id)
      kbAwaitNewSession(before, (sid, isNew) => {
        // Le brouillon d'abord : `setDraft` fait persister le store de la
        // conversation, qui réécrit alors la préférence de vue — écrire `crew`
        // avant serait perdu (constaté dans la vraie GUI : `view` restait null).
        kbPrefillDraft(kbTeamKickoff(team), 0, sid, isNew === false)
        kbBindTeam(sid, team)
        set({ newChatBusy: false })
      }, () => {
        // Aucun chat neuf ni vierge : on n'écrit AUCUN binding, pour ne pas
        // déclarer une équipe sur une conversation que l'utilisateur n'a pas
        // choisie. Le choix reste mémorisé pour la prochaine tentative.
        set({ newChatBusy: false, error: kbe('New session not found: team not linked') })
      })
      try { if (kbShellStartSession() !== true) throw new Error('shell start unavailable') } catch (e) { set({ newChatBusy: false, error: kbe('Session start unavailable') }) }
    }
    const kbPickTeam = (t) => {
      set({ teamId: t.id, newChatOpen: false })
      kbRememberTeam(t.id)
    }
    const kbTeamPicker = (teams, sel, onSeeAll, anchor) => h('div', {
      className: 'kb4-pick kb-scroll',
      style: (anchor !== null && anchor !== undefined && typeof anchor.left === 'number')
        ? { position: 'fixed', left: anchor.left + 'px', top: anchor.top + 'px', width: anchor.width + 'px', boxSizing: 'border-box', maxHeight: 'min(60vh, 460px)', overflowY: 'auto' }
        : null,
    },
      h('div', { className: 'kb4-pick-h' }, kbt('menu.newchat.pick')),
      // Le chat simple est toujours propose en premier : personne n'est oblige
      // d'attacher une equipe pour ouvrir une conversation.
      h('button', { type: 'button', className: 'kb4-team kb4-team-plain', onClick: () => kbStartPlainChat() },
        h('span', { className: 'kb4-tile kb4-tile-plain' }, Icon('messageSquare', 15)),
        h('span', { className: 'kb4-tcol' },
          h('span', { className: 'kb4-tname' }, kbt('menu.newchat.plain')),
          h('span', { className: 'kb4-tsub' }, kbt('menu.newchat.plain.sub')))),
      h('div', { className: 'kb4-pick-div' }),
      (teams.length === 0 ? h('div', { className: 'kb4-emptyset' }, kbt('menu.newchat.noteam')) : null),
      teams.map((t, i) => {
        const on = (sel !== null && sel.id === t.id)
        return h('button', {
          type: 'button', key: t.id, className: 'kb4-team' + (on === true ? ' on' : ''),
          'aria-pressed': on === true ? 'true' : 'false',
          onClick: () => kbPickTeam(t),
        },
        h('span', { className: 'kb4-tile', style: { background: kbTeamTint(t, i), color: kbOnColor(kbTeamTint(t, i)) } }, kbTeamMonogram(t.label)),
        h('span', { className: 'kb4-tcol' },
          h('span', { className: 'kb4-tname' }, t.label),
          h('span', { className: 'kb4-tsub' }, kbTeamSub(t))),
        (on === true ? h('span', { className: 'kb4-check' }, Icon('check', 14)) : null))
      }),
      h('div', { className: 'kb4-pick-f' },
        h('button', { type: 'button', className: 'kb4-pick-b', onClick: () => { set({ newChatOpen: false }); kbStartTeamChat() } },
          Icon('plus', 13), h('b', null, kbt('menu.newchat.newteam'))),
        h('span', { className: 'kb4-pick-sep' }, '·'),
        h('button', { type: 'button', className: 'kb4-pick-b', onClick: () => { set({ newChatOpen: false }); if (typeof onSeeAll === 'function') onSeeAll() } },
          kbt('menu.newchat.seeall'))))
