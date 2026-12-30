    // ── Page Tâches planifiées
    // Créer / modifier / déclencher. Le host tourne le tick (30 s) et ouvre la
    // session via sessionController ; sans ce service il marque pendingFire et
    // c'est CETTE page qui consomme le drapeau : startSession + draft prérempli.
    // The label helpers live in the tested block at the top of the file; these read a task.
    const kbScheduleLabel = (t, withHook) => {
      const p = kbTriggerParts(t, kbt, kbBoardLocale(), kbMachineTz())
      return withHook === true && p.hooked === true ? p.label + ' + ' + kbt('tasks.trigger.webhook') : p.label
    }
    // When a run happened or will: the one way every view of the page writes it (the board's own, « Yesterday · 08:00 » or
    // « Sat, Oct 17 · 10:00 »), in the person's zone and language. A schedule in another zone says its zone on its own label.
    const kbWhenOf = (iso) => {
      const ms = Date.parse(iso)
      return Number.isFinite(ms) === true ? kbBoardWhen(ms, Date.now(), kbMachineTz(), kbBoardLocale()) : '—'
    }
    const KbTaskModal = (propsM) => {
      const t0 = (propsM.task !== null && propsM.task !== undefined && typeof propsM.task === 'object') ? propsM.task : {}
      const namePair = React.useState(typeof t0.name === 'string' ? t0.name : '')
      const name = namePair[0]; const setName = namePair[1]
      const promptPair = React.useState(typeof t0.prompt === 'string' ? t0.prompt : '')
      const prompt = promptPair[0]; const setPrompt = promptPair[1]
      const sc0 = (t0.schedule !== null && typeof t0.schedule === 'object') ? t0.schedule : {}
      const once0 = sc0.mode === 'once'
      // A webhook-only automation stays one when it is edited; the zone is the automation's own, the
      // browser's only for a new one (the host would otherwise apply its default and silently change it).
      const hook0 = sc0.mode === 'webhook'
      const tz0 = typeof sc0.tz === 'string' && sc0.tz.length > 0 ? sc0.tz : kbMachineTz()
      const at0 = once0 === true && typeof sc0.at === 'string' ? sc0.at.slice(0, 16) : ''
      const modePair = React.useState(hook0 === true ? 'webhook' : (once0 === true ? 'once' : 'cron'))
      const mode = modePair[0]; const setMode = modePair[1]
      const cronPair = React.useState(typeof sc0.cron === 'string' && once0 === false ? sc0.cron : '0 8 * * 1')
      const cron = cronPair[0]; const setCron = cronPair[1]
      // « Every N hours »: the schedule is an hour window at a fixed minute (kbCronWindow); null for a time of day or any other expression.
      const win = mode === 'cron' ? kbCronWindow(cron) : null
      const atPair = React.useState(at0)
      const at = atPair[0]; const setAt = atPair[1]
      const activePair = React.useState(t0.active !== false)
      const active = activePair[0]; const setActive = activePair[1]
      const approvalsPair = React.useState(t0.approvals === 'auto' ? 'auto' : 'ask')
      const approvals = approvalsPair[0]; const setApprovals = approvalsPair[1]
      // What the person asks over a run (the host's automation-run-guard.mjs): a time box in minutes (0 = none) and what their own message in the run's chat does.
      const maxPair = React.useState(Number.isInteger(t0.maxMinutes) === true && t0.maxMinutes > 0 ? t0.maxMinutes : 0)
      const maxMin = maxPair[0]; const setMaxMin = maxPair[1]
      const onWritePair = React.useState(t0.onPersonWrites === 'stop' ? 'stop' : 'finish')
      const onWrite = onWritePair[0]; const setOnWrite = onWritePair[1]
      // Where the runs land: '' is the dedicated workspace (the host makes it), else the id of one of the person's workspaces.
      const wsPair = React.useState(() => { const c = kbWsChoice(t0.workspaceHint, kbPinsSnapshots().items); return c.kind === 'dedicated' ? '' : (typeof t0.workspaceHint === 'string' ? t0.workspaceHint : '') })
      const wsHint = wsPair[0]; const setWsHint = wsPair[1]
      const errPair = React.useState(null)
      const err = errPair[0]; const setErr = errPair[1]
      // One request at a time: a second click used to create the automation twice.
      const busyPair = React.useState(false)
      const busy = busyPair[0]; const setBusy = busyPair[1]
      // The date is only rewritten when the user changed it: the field cuts seconds and offsets.
      const atTouchedPair = React.useState(false)
      const atTouched = atTouchedPair[0]; const setAtTouched = atTouchedPair[1]
      React.useEffect(() => {
        const onKey = (e) => { if (e !== null && e.key === 'Escape' && typeof propsM.onClose === 'function') { e.stopPropagation(); propsM.onClose() } }
        document.addEventListener('keydown', onKey, true)
        return () => { document.removeEventListener('keydown', onKey, true) }
      }, [])
      // A preset sets the DAYS (the weekday field); the time of day is the time field's, so pressing « Every day » no longer
      // overwrites a 09:15 with 08:00.
      const presets = [
        { id: 'mon', days: '1', label: kbt('tasks.preset.mon') },
        { id: 'weekdays', days: '1-5', label: kbt('tasks.preset.weekdays') },
        { id: 'daily', days: '*', label: kbt('tasks.preset.daily') },
        { id: 'fri', days: '5', label: kbt('tasks.preset.fri') },
        { id: 'once', days: null, label: kbt('tasks.preset.once') },
        { id: 'webhook', days: null, label: kbt('tasks.preset.webhook') },
      ]
      // (The form only writes a fixed time of day, so it can never make the schedule that runs more often than every 5 minutes
      // that the host refuses without a confirmation: see kbFrequentRefusal.)
      const submit = async () => {
        if (busy === true) return
        if (name.trim().length === 0) { setErr(kbt('tasks.needname')); return }
        if (prompt.trim().length === 0) { setErr(kbt('tasks.needprompt')); return }
        if (mode === 'cron' && win !== null && win.ok !== true) { setErr(kbt('tasks.hours.bad')); return }
        const task = {
          name: name.trim(),
          prompt: prompt.trim(),
          active: active === true,
          approvals,
          maxMinutes: maxMin === 0 ? null : maxMin,
          onPersonWrites: onWrite,
          workspaceHint: wsHint === '' ? null : wsHint,
          runsOn: 'local',
          schedule: mode === 'webhook' ? { mode: 'webhook', tz: tz0 } : (mode === 'once' ? { mode: 'once', at: (atTouched === true || typeof sc0.at !== 'string') ? at : sc0.at, tz: tz0 } : { mode: 'cron', cron: cron.trim(), tz: tz0 }),
        }
        setBusy(true)
        try {
          const r = await host.call('kybers/tasks', t0.id !== null && t0.id !== undefined
            ? { action: 'update', id: t0.id, task, ...(typeof t0.updatedAt === 'string' ? { expectedUpdatedAt: t0.updatedAt } : {}) }
            : { action: 'create', task })
          if (r !== null && r !== undefined && r.ok === true) {
            // A new webhook-only automation has no schedule: its URL is the next thing it needs, so it is
            // created now and the page opens on it.
            let openWebhookOf
            if (mode === 'webhook' && (t0.id === null || t0.id === undefined) && r.task !== null && r.task !== undefined && typeof r.task.id === 'string') {
              try { const g = await host.call('kybers/tasks', { action: 'hook-generate', id: r.task.id }); if (g !== null && g !== undefined && g.ok === true) openWebhookOf = r.task.id } catch (e3) { /* the URL can be created from the page */ }
            }
            propsM.onSaved(t0.id !== null && t0.id !== undefined ? kbt('tasks.updated') : kbt('tasks.saved'), openWebhookOf !== undefined ? { openWebhookOf } : undefined)
          } else { setBusy(false); setErr((r !== null && r !== undefined && typeof r.error === 'string') ? kbTaskError(r.error, kbt) : 'error') }
        } catch (e) { setBusy(false); setErr(String((e !== null && typeof e === 'object' && e.message !== undefined) ? e.message : e)) }
      }
      const presetOn = (pr) => (pr.id === 'webhook' ? mode === 'webhook' : (pr.id === 'once' ? mode === 'once' : (mode === 'cron' && kbCronMinuteHour(cron) !== null && cron.trim().split(/\s+/).slice(2).join(' ') === '* * ' + pr.days)))
      // The time field edits a schedule that has ONE time of day; a custom expression (every 6 hours, a list) has none.
      const timeOf = mode === 'cron' ? kbCronTime(cron) : null
      const hm = (hh, mi) => String(hh).padStart(2, '0') + ':' + String(mi).padStart(2, '0')
      const pickFixed = () => { if (win !== null) setCron(String(win.mi) + ' ' + String(win.from) + ' * * ' + win.days) }
      // From a time of day: that hour and 12 later (the window of the day), every 4 hours; a late hour starts the day over at 08:00.
      const pickEvery = () => { if (timeOf !== null) setCron(kbCronWindowOf(timeOf.mi, timeOf.hh <= 19 ? timeOf.hh : 8, timeOf.hh <= 19 ? Math.min(23, timeOf.hh + 12) : 20, 4, cron.trim().split(/\s+/)[4])) }
      const setWin = (patch) => { if (win !== null) { const n = Object.assign({}, win, patch); setCron(kbCronWindowOf(n.mi, n.from, n.to, n.step, n.days)) } }
      const timeParts = (value) => { const m = /^(\d{2}):(\d{2})$/.exec(String(value)); return m === null ? null : { hh: Number(m[1]), mi: Number(m[2]) } }
      const maxOptions = Array.from(new Set([0, 5, 10, 20, 60, maxMin])).sort((a, b) => a - b)
      const maxLabel = (n) => (n === 0 ? kbt('tasks.maxmin.none') : (n === 60 ? kbt('tasks.maxmin.hour') : kbt('tasks.maxmin.min').replace('{n}', String(n))))
      return h('div', { className: 'kb-task-modal-scrim', onMouseDown: (e) => { if (e !== null && e.target === e.currentTarget && typeof propsM.onClose === 'function') propsM.onClose() } },
        h('div', { className: 'kb-task-modal', role: 'dialog', 'aria-modal': 'true' },
          h('h3', null, Icon('calendar-clock', 16), t0.id !== null && t0.id !== undefined ? kbt('tasks.edit') : kbt('tasks.form.title')),
          h('div', { className: 'kb-task-f' },
            h('label', null, kbt('tasks.name')),
            h('input', { type: 'text', value: name, autoFocus: true, maxLength: 120, onChange: (e) => setName(e.target.value), placeholder: kbt('tasks.name.placeholder') })),
          h('div', { className: 'kb-task-f' },
            h('label', null, kbt('tasks.prompt')),
            h('textarea', { value: prompt, maxLength: 8000, onChange: (e) => setPrompt(e.target.value), placeholder: kbe('What the AI Agent Team must do on every trigger…') }),
            // The field stops at 8000 characters (as the host does): near the end, the counter says so instead of cutting silently.
            (prompt.length >= 7200 ? h('span', { className: 'kb-task-muted', 'data-kb': 'prompt-count', title: kbt('tasks.prompt.max') }, String(prompt.length) + ' / 8000') : null)),
          h('div', { className: 'kb-task-f' },
            h('label', null, kbt('tasks.repeats')),
            h('div', { className: 'kb-task-chips' }, presets.map((pr) => h('button', { type: 'button', key: pr.id, className: 'kb-task-chip' + (presetOn(pr) === true ? ' on' : ''), onClick: () => { if (pr.id === 'webhook') { setMode('webhook') } else if (pr.id === 'once') { setMode('once') } else { setMode('cron'); setCron(kbCronOnDays(cron, pr.days)) } } }, pr.label)))),
          (mode === 'webhook'
            ? h('div', { className: 'kb-task-hint' }, kbt('tasks.webhook.hint'))
            : mode === 'cron'
            ? h(React.Fragment, null,
                // One time of day, or every N hours between two times: both are a schedule at a fixed minute, which keeps two runs at least an hour apart.
                (timeOf !== null || win !== null ? h('div', { className: 'kb-task-f' },
                  h('label', null, kbt('tasks.time')),
                  h('div', { className: 'kb-task-chips' },
                    h('button', { type: 'button', 'data-kb': 'task-hours-fixed', className: 'kb-task-chip' + (win === null ? ' on' : ''), onClick: pickFixed }, kbt('tasks.hours.fixed')),
                    h('button', { type: 'button', 'data-kb': 'task-hours-every', className: 'kb-task-chip' + (win !== null ? ' on' : ''), onClick: pickEvery }, kbt('tasks.hours.every')))) : null),
                h('div', { className: 'kb-task-row', style: { flexWrap: 'wrap', alignItems: 'center', gap: '8px 10px' } },
                  (timeOf !== null ? h('input', { type: 'time', 'aria-label': kbt('tasks.time'), 'data-kb': 'task-time', value: hm(timeOf.hh, timeOf.mi),
                    onChange: (e) => { const m = /^(\d{2}):(\d{2})$/.exec(String(e.target.value)); const next = m === null ? null : kbCronAt(cron, Number(m[1]), Number(m[2])); if (next !== null) setCron(next) } }) : null),
                  (win !== null ? h('span', { className: 'kb-task-muted' }, kbt('tasks.hours.all')) : null),
                  (win !== null ? h('select', { className: 'kb-task-select', 'data-kb': 'task-hours-step', value: String(win.step), onChange: (e) => setWin({ step: Number(e.target.value) }) },
                    Array.from(new Set([1, 2, 3, 4, 6, 8, 12, win.step])).sort((a, b) => a - b).map((n) => h('option', { key: n, value: String(n) }, n === 1 ? kbt('tasks.hours.one') : kbt('tasks.hours.n').replace('{n}', String(n))))) : null),
                  (win !== null ? h('span', { className: 'kb-task-muted' }, kbt('tasks.hours.from')) : null),
                  (win !== null ? h('input', { type: 'time', 'aria-label': kbt('tasks.hours.from'), 'data-kb': 'task-hours-from', value: hm(win.from, win.mi),
                    onChange: (e) => { const p = timeParts(e.target.value); if (p !== null) setWin({ from: p.hh, mi: p.mi }) } }) : null),
                  (win !== null ? h('span', { className: 'kb-task-muted' }, kbt('tasks.hours.to')) : null),
                  (win !== null ? h('input', { type: 'time', 'aria-label': kbt('tasks.hours.to'), 'data-kb': 'task-hours-to', value: hm(win.to, win.mi),
                    onChange: (e) => { const p = timeParts(e.target.value); if (p !== null) setWin({ to: p.hh }) } }) : null)),
                h('div', { className: 'kb-task-row', style: { flexWrap: 'wrap', alignItems: 'baseline' } },
                  (win !== null && win.ok !== true
                    ? h('span', { className: 'kb-task-err', 'data-kb': 'task-hours-bad' }, kbt('tasks.hours.bad'))
                    : h('span', { className: 'kb-task-muted', title: cron.trim() }, kbCronHuman(cron, kbt, kbBoardLocale()))),
                  h('span', { className: 'grow' }),
                  h('span', { className: 'kb-task-muted' }, kbt('tasks.timezone') + ' · ' + tz0)))
            : h('div', { className: 'kb-task-f' },
                h('label', null, kbt('tasks.preset.once')),
                h('input', { type: 'datetime-local', value: at, onChange: (e) => { setAtTouched(true); setAt(e.target.value) } }),
                h('span', { className: 'kb-task-muted' }, kbt('tasks.timezone') + ' · ' + tz0))),
          h('div', { className: 'kb-task-f' },
            h('label', null, kbt('tasks.runson')),
            h('div', { className: 'kb-task-row' },
              h('span', { className: 'kb-task-chip on' }, Icon('monitor', 12), ' ', kbt('tasks.local')),
              h('span', { className: 'kb-task-chip kb-task-disabled', title: kbt('tasks.cloud.soon') }, Icon('cloud', 12), ' ', kbt('tasks.cloud')))),
          h('div', { className: 'kb-task-f' },
            h('label', null, kbt('tasks.ws.label')),
            h('select', { className: 'kb-task-select', 'data-kb': 'task-workspace', value: wsHint, onChange: (e) => setWsHint(e.target.value) },
              kbWsOptions(kbPinsSnapshots().items, wsHint).map((o) => h('option', { key: o.id === '' ? '__dedicated' : o.id, value: o.id }, o.kind === 'dedicated' ? kbt('tasks.ws.dedicated') : (o.kind === 'gone' ? kbt('tasks.ws.gone') : o.name)))),
            h('span', { className: 'kb-task-muted' }, kbt('tasks.ws.hint'))),
          h('div', { className: 'kb-task-row' },
            h('span', { className: 'kb-task-f', style: { flex: '1' } },
              h('label', null, kbt('tasks.active')),
              h('div', { className: 'kb-task-chips' },
                h('button', { type: 'button', className: 'kb-task-chip' + (active === true ? ' on' : ''), onClick: () => setActive(true) }, kbt('tasks.yes')),
                h('button', { type: 'button', className: 'kb-task-chip' + (active === false ? ' on' : ''), onClick: () => setActive(false) }, kbt('tasks.no')))),
            h('span', { className: 'grow' })),
          // What the person asks over a run, for any automation: a time box, and (for one that works in a chat) what their own message there does.
          h('div', { className: 'kb-task-f', 'data-kb': 'task-run-options' },
            h('label', null, kbt('tasks.during')),
            h('div', { className: 'kb-task-row', style: { flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px' } },
              h('span', { style: { flex: '1 1 220px', minWidth: 0 } }, h('span', { style: { display: 'block', fontSize: 13, fontWeight: 600 } }, kbt('tasks.maxmin')), h('span', { className: 'kb-task-muted' }, kbt('tasks.maxmin.hint'))),
              h('select', { className: 'kb-task-select', 'data-kb': 'task-maxmin', 'aria-label': kbt('tasks.maxmin'), style: { width: 'auto', minWidth: 190, flex: '0 0 auto' }, value: String(maxMin), onChange: (e) => setMaxMin(Number(e.target.value)) },
                maxOptions.map((n) => h('option', { key: n, value: String(n) }, maxLabel(n))))),
            (t0.sessionMode === 'home'
              ? h('div', { className: 'kb-task-row', style: { flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px' } },
                  h('span', { style: { flex: '1 1 220px', minWidth: 0 } }, h('span', { style: { display: 'block', fontSize: 13, fontWeight: 600 } }, kbt('tasks.onwrite')), h('span', { className: 'kb-task-muted' }, kbt('tasks.onwrite.hint'))),
                  h('select', { className: 'kb-task-select', 'data-kb': 'task-onwrite', 'aria-label': kbt('tasks.onwrite'), style: { width: 'auto', minWidth: 190, flex: '0 0 auto' }, value: onWrite, onChange: (e) => setOnWrite(e.target.value === 'stop' ? 'stop' : 'finish') },
                    h('option', { value: 'stop' }, kbt('tasks.onwrite.stop')),
                    h('option', { value: 'finish' }, kbt('tasks.onwrite.finish'))))
              : null)),
          h('div', { className: 'kb-task-f' },
            h('label', null, kbt('tasks.details')),
            h('div', { className: 'kb-task-row', style: { flexWrap: 'wrap', gap: '10px 18px' } },
              h('span', { className: 'kb-task-chips' },
                h('button', { type: 'button', className: 'kb-task-chip' + (approvals === 'ask' ? ' on' : ''), onClick: () => setApprovals('ask') }, kbt('tasks.ask')),
                h('button', { type: 'button', className: 'kb-task-chip' + (approvals === 'auto' ? ' on' : ''), onClick: () => setApprovals('auto') }, kbt('tasks.auto'))))),
          (err !== null ? h('div', { className: 'kb-task-err' }, err) : null),
          h('div', { className: 'kb-task-foot' },
            h('button', { type: 'button', className: 'kb-task-btn', onClick: propsM.onClose }, kbt('tasks.cancel')),
            h('button', { type: 'button', className: 'kb8-primary', 'data-kb': 'task-save', style: { padding: '9px 18px', borderRadius: '10px', fontSize: '13px' }, disabled: busy === true, onClick: submit },
              Icon('calendar-clock', 14), t0.id !== null && t0.id !== undefined ? kbt('tasks.save') : kbt('tasks.schedule')))))
    }
    // ── Automations : compte réel partagé (barre latérale + page)
    let KB_TASKS_COUNT = null
    // What the sidebar rows show about the work around them: a ring that turns while something works, a dot that pulses while something waits for the person.
    // Pages and background watchers publish, the rows draw. `window.__KB_MENU_STATE__` lets the other bundles publish too (Connectors, Dashboards).
    const KB_MENU_STATE = (() => {
      const vals = {}
      const subs = new Set()
      const api = {
        get: (k) => (vals[k] !== undefined ? vals[k] : null),
        set: (k, v) => {
          if (JSON.stringify(vals[k]) === JSON.stringify(v)) return
          vals[k] = v
          subs.forEach((f) => { try { f() } catch (e) { /* a row that is gone */ } })
        },
        subscribe: (f) => { subs.add(f); return () => { subs.delete(f) } },
      }
      try { window.__KB_MENU_STATE__ = api } catch (e) { /* no window */ }
      return api
    })()
    // The Automations count and the number of suggestions waiting, from the host's list.
    const kbPublishTasks = (raw) => {
      KB_TASKS_COUNT = kbTasksList(raw).length
      const prev = KB_MENU_STATE.get('tasks')
      // `review` is what is NEW since the person last had the Suggestions tab on screen (the dot of the row); `waiting` is every suggestion that waits (the count in the tab).
      const waiting = kbSuggestedList(raw)
      KB_MENU_STATE.set('tasks', Object.assign({}, prev !== null ? prev : {}, { count: KB_TASKS_COUNT, review: kbSugUnseen(waiting, kbSugSeenRead()), waiting: waiting.length, needs: kbTasksNeeds(raw), needsKind: kbTasksNeedsKind(raw) }))
    }
    // Requests in flight, so a double click never starts the same action twice.
    const kbActInflight = {}
    let kbHookBusy = false

    // Interprétation générique du texte d'une tâche : étapes numérotées →
    // nœuds de flow + pseudo-code en lecture seule (port maquette v3).
    const kbTaskSteps = (t) => {
      const lines = String((t !== null && typeof t.prompt === 'string') ? t.prompt : '').split('\n')
      const steps = []
      for (const l of lines) {
        const m = l.match(/^\s*(\d+)[.)]\s*(.+)$/)
        if (m !== null) steps.push({ n: parseInt(m[1], 10), text: m[2].trim() })
      }
      return steps
    }
    const kbTaskStepIsAi = (txt) => /(r[ée]dig|r[ée]sum|[ée]crit|analys|classif|classer|veille|traduis|propose|g[ée]n[èe]re|v[ée]rifi)/i.test(txt)
    // Plus de coupe à 26 caractères : le nœud replie son titre sur deux
    // lignes (CSS) — on ne garde qu'un garde-fou pour les prompts interminables.
    const kbTaskStepShort = (txt) => { const t = String(txt).replace(/[.]$/, ''); return t.length > 84 ? t.slice(0, 83) + '…' : t }
    // The cards of the workflow canvas: the schedule, the webhook when there is one, the numbered steps of the text, and the record of the run.
    // A text with no numbered step is one card: its whole instruction. `full` is the whole instruction (the title is cut), `how` is what the
    // Code view calls for it, `guard` marks a check that must pass first. A card is told by its id, so adding a webhook moves none of the others.
    const kbTaskNodes = (t) => {
      const steps = kbTaskSteps(t)
      const tr = (t !== null && t.trigger !== null && t.trigger !== undefined && typeof t.trigger === 'object') ? t.trigger : null
      const nodes = [{ id: 'schedule', l: kbt('tasks.flow.schedule'), s: kbScheduleLabel(t), c: 'trg', ic: '◷', full: kbScheduleLabel(t), how: 'trg', guard: false }]
      if (tr !== null && tr.type === 'webhook') nodes.push({ id: 'hook', l: kbt('tasks.tab.hook'), s: kbt('tasks.flow.hook.sub'), c: 'hook', ic: '⇄', full: '', how: 'hook', guard: false })
      const lead = nodes.length
      const text = String((t !== null && typeof t.prompt === 'string') ? t.prompt : '').trim()
      if (steps.length === 0 && text !== '') nodes.push({ id: 's1', l: kbTaskStepShort(text.split('\n')[0]), s: kbt('tasks.flow.step') + ' 1', c: 'ai', ic: '1', full: text, how: 'ai', guard: false })
      steps.forEach((st, i) => nodes.push({ id: 's' + (i + 1), l: kbTaskStepShort(st.text), s: kbt('tasks.flow.step') + ' ' + st.n, c: kbTaskStepIsAi(st.text) ? 'ai' : 'act', ic: String(st.n), full: st.text, how: kbTaskStepIsAi(st.text) ? 'ai' : 'act', guard: /^(preflight|pre-flight|garde|guard)\b/i.test(st.text) }))
      if (nodes.length > lead) nodes.push({ id: 'log', l: kbt('tasks.flow.log'), s: kbt('tasks.flow.log.sub'), c: 'gry', ic: '≡', full: '', how: 'log', guard: false })
      // The triggers all start the first step; the steps follow one another, the last one is recorded.
      const links = []
      if (nodes.length > lead) {
        for (let i = 0; i < lead; i += 1) links.push({ from: nodes[i].id, to: nodes[lead].id })
        for (let i = lead; i < nodes.length - 1; i += 1) links.push({ from: nodes[i].id, to: nodes[i + 1].id })
      }
      return { nodes, links }
    }
    // What a step names of what the runs used: a skill, an app or a teammate of the Agent Team whose name is in the step's text.
    const kbStepMentions = (text, uses) => {
      const hay = String(text).toLowerCase()
      const named = (name) => { const n = String(name).toLowerCase(); return n.length >= 3 && hay.indexOf(n) >= 0 }
      return { skills: uses.skills.filter((x) => named(x.name)), apps: uses.apps.filter((x) => named(x.name)), agents: uses.agents.filter((x) => named(x.name)) }
    }
    // What the canvas draws for each card: its kind, its title, the model of the runs, what the step names, and more in the styles that say more.
    const kbTaskCards = (nodes, uses) => nodes.map((n) => {
      const kind = kbt('tasks.flow.kind.' + n.c)
      const isStep = n.c === 'ai' || n.c === 'act'
      // The model of the LATEST run, as the Sessions tab says it; the most used one over the last runs was shown before and went on naming a model the last run no longer used.
      const model = isStep ? (typeof uses.latest === 'string' && uses.latest !== '' ? uses.latest : (uses.models.length > 0 ? uses.models[0].name : '')) : ''
      const men = isStep ? kbStepMentions(n.full, uses) : { skills: [], apps: [], agents: [] }
      const named = men.skills.map((x) => x.name).concat(men.apps.map((x) => x.name), men.agents.map((x) => x.name))
      const chips = [n.s].concat(model !== '' ? [model] : [], named.slice(0, 1))
      const cells = isStep ? [[kbt('tasks.flow.cell.type'), kind], [kbt('tasks.flow.cell.step'), n.ic]].concat(model !== '' ? [[kbt('tasks.uses.model'), model]] : []) : [[kbt('tasks.flow.cell.type'), kind]]
      return { id: n.id, trg: n.c === 'trg' || n.c === 'hook', kind: n.c, icon: n.ic, title: n.l, kindLabel: kind, sub: n.c === 'trg' || n.c === 'hook' ? '' : n.s, chips, st: null, desc: n.c === 'trg' || n.c === 'hook' || n.full === '' ? '' : n.full, cells }
    })
    // The strip above the canvas: what the newest runs used, by kind. Every name comes from a journal that was read; nothing is guessed.
    const kbUsesStrip = (uses, logos) => {
      const group = (key, icon, items) => (items.length === 0 ? null : h('span', { key, className: 'kba-ug', 'data-kb': 'uses-' + key },
        h('span', { className: 'kba-uk' }, Icon(icon, 13), kbt('tasks.uses.' + key)),
        items))
      const chip = (k, label, title, n) => h('span', { key: k, className: 'kba-use', title }, label, (n > 1 ? h('i', null, '×' + n) : null))
      const modelTip = (m) => (m.provider !== '' ? m.provider + ' · ' : '') + kbt(uses.chosen === true ? 'tasks.uses.chosen' : 'tasks.uses.default')
      return h('div', { className: 'kba-uses', 'data-kb': 'uses-strip' },
        (uses.read === 0
          ? h('span', { className: 'kba-ug dim' }, kbt('tasks.uses.none'))
          : [h('span', { key: 'hd', className: 'kba-ug dim' }, kbt('tasks.uses.title').replace('{n}', String(uses.read))),
            group('model', 'cpu', uses.models.map((m) => chip(m.name, m.name, modelTip(m), 0))),
            group('agents', 'users', uses.agents.map((a) => chip(a.name, a.name + (a.model !== '' ? ' · ' + a.model : ''), a.name, 0))),
            group('skills', 'zap', uses.skills.map((x) => chip(x.name, x.name, x.name, x.count))),
            group('apps', 'plug', uses.apps.map((x) => h('span', { key: x.name, className: 'kbtd-appchip kba-appuse', title: x.name }, kbTplApp(x.name, logos), x.name, (x.count > 1 ? h('i', null, '×' + x.count) : null)))),
            group('tools', 'terminal', uses.tools.map((x) => chip(x.name, x.name, x.name, x.count)))]))
    }
    const kbTaskCode = (t) => {
      const steps = kbTaskSteps(t)
      const out = ['// generated from Text — read-only', 'export default automation({', '  id: "task-' + String(t.id) + '",', '  runsOn: "local",', kbTaskTriggerCode(t.schedule), '  async run(event, { ai, tools }) {']
      for (const st of steps) {
        const call = kbTaskStepIsAi(st.text) ? 'await ai.run' : 'await tools.call'
        out.push('    ' + call + '("' + kbTaskStepShort(st.text).replace(/"/g, '\\"') + '", { step: ' + st.n + ', instruction: ' + JSON.stringify(st.text) + ' });')
      }
      out.push('  },', '});')
      return out
    }
    // The « more » menu of the page of an automation: the actions that are not the one a person comes for (Run now stays on the page).
    const KbMoreMenu = (props) => {
      const openPair = React.useState(false)
      const open = openPair[0]
      const setOpen = openPair[1]
      const boxRef = React.useRef(null)
      React.useEffect(() => {
        if (open !== true) return undefined
        const onDown = (e) => { if (boxRef.current !== null && boxRef.current.contains(e.target) !== true) setOpen(false) }
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true) }
      }, [open])
      return h('span', { className: 'kba-more', ref: boxRef },
        h('button', { type: 'button', className: 'kba-btn kba-morebtn', 'aria-haspopup': 'menu', 'aria-expanded': open === true ? 'true' : 'false', 'aria-label': props.label, title: props.label, 'data-kb': 'detail-more', onClick: () => setOpen(open !== true) }, Icon('more', 15)),
        (open === true ? h('div', { className: 'kba-dmenu', role: 'menu' }, props.items.map((it, i) => (it === null ? h('hr', { key: i }) : h('button', { key: i, type: 'button', role: 'menuitem', className: 'kba-dmi' + (it.danger === true ? ' danger' : ''), 'data-kb': it.kb, onClick: () => { setOpen(false); it.run() } }, it.icon, it.label)))) : null))
    }
    // A confirmation for what cannot be undone: deleting an automation, regenerating or revoking its webhook URL.
    const KbConfirm = (p) => {
      const busyPair = React.useState(false)
      const busy = busyPair[0]; const setBusy = busyPair[1]
      React.useEffect(() => {
        const onKey = (e) => { if (e !== null && e.key === 'Escape') { e.stopPropagation(); p.onClose() } }
        document.addEventListener('keydown', onKey, true)
        return () => { document.removeEventListener('keydown', onKey, true) }
      }, [])
      const go = async () => {
        if (busy === true) return
        setBusy(true)
        try { await p.onConfirm() } catch (e) { /* the action reports its own failure */ }
        p.onClose()
      }
      return h('div', { className: 'kb-task-modal-scrim', onMouseDown: (e) => { if (e !== null && e.target === e.currentTarget) p.onClose() } },
        h('div', { className: 'kb-task-modal kb-task-confirm', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kb-confirm-title' },
          h('h3', { id: 'kb-confirm-title' }, p.title),
          h('p', { className: 'kb-task-body' }, p.body),
          h('div', { className: 'kb-task-foot' },
            h('button', { type: 'button', className: 'kb-task-btn', autoFocus: true, onClick: p.onClose }, kbt('tasks.cancel')),
            h('button', { type: 'button', className: 'kb-task-btn danger', disabled: busy === true, onClick: go }, p.confirmLabel))))
    }
    // ── The Columns and Calendar views of the Automations page
    // What decides which run is in which column, and what a day holds, is the KB-AUTOBOARD block at the top of
    // this file (tested). This part fetches what that block needs, and draws it: the host's plan of the next
    // runs, the engine's own status of the sessions, and the actions of a run. It invents no state: a session
    // this page cannot see is « started » and the card says it does not know more.
    const kbBoardLocale = () => { const l = String(kbLangResolve()); return l === 'kybernos' ? 'fr' : (l.split(/[-_]/)[0] || 'en') }
    // Its own fetch, not host.call: a host that predates the route answers 404, and host.call reads a 404 as
    // « this host has no routes at all » and switches every other route of the page off until it is reloaded.
    const kbBoardFetchPlan = async (fromIso, toIso) => {
      try {
        const res = await fetch(kbApiBase() + '/tasks/occurrences?from=' + encodeURIComponent(fromIso) + '&to=' + encodeURIComponent(toIso), { method: 'GET' })
        if (res.status === 404) return { ok: false, error: 'unavailable' }
        let json = null
        if ((res.headers.get('content-type') || '').indexOf('application/json') >= 0) { try { json = await res.json() } catch (e) { json = null } }
        if (json !== null && typeof json === 'object') return json
        return { ok: false, error: 'HTTP ' + String(res.status) }
      } catch (e) { return { ok: false, error: errText(e) } }
    }
    // How the last turn of some sessions ended (the host reads the engine's own `turn/end` reason). Same own-fetch rule as above;
    // a host without the route, or any failure, gives {} : no verdict is claimed.
    const kbBoardFetchOutcomes = async (ids) => {
      try {
        const res = await fetch(kbApiBase() + '/tasks/outcomes?ids=' + encodeURIComponent(ids.join(',')), { method: 'GET' })
        if (res.ok !== true) return {}
        const json = await res.json()
        return json !== null && typeof json === 'object' && json.ok === true && json.outcomes !== null && typeof json.outcomes === 'object' ? json.outcomes : {}
      } catch (e) { return {} }
    }
    // ── The canvas of a workflow and of a run: cards you can drag, wires routed between them, nine styles
    // The layout, the wires and what a drag keeps are the pure KB-AUTOFLOW block at the top of this file (tested). This draws them. The
    // style is one choice for the whole page (the two canvases, the workflow and a run, share it); the arrangement is kept per
    // automation, in this browser: a card keeps an offset from its default place, so it survives a change of style.
    const KB_FLOW_STYLE_KEY = 'kybernos.flowstyle'
    const KB_FLOW_POS2 = 'kybernos.flowpos2.'
    let kbFlowStyleNow = null
    const kbFlowStyleSubs = []
    const kbFlowStyleGet = () => {
      if (kbFlowStyleNow === null) {
        let raw = null
        try { raw = localStorage.getItem(KB_FLOW_STYLE_KEY) } catch (e) { /* storage unavailable: the first style */ }
        kbFlowStyleNow = kbFlowStyleOf(raw).id
      }
      return kbFlowStyleNow
    }
    const kbFlowStyleSet = (id) => {
      kbFlowStyleNow = kbFlowStyleOf(id).id
      try { localStorage.setItem(KB_FLOW_STYLE_KEY, kbFlowStyleNow) } catch (e) { /* storage unavailable: kept for this page only */ }
      for (const f of kbFlowStyleSubs.slice()) { try { f() } catch (e) { /* a canvas that is gone */ } }
    }
    const kbFlowPosLoad2 = (key, ids) => {
      try { const raw = localStorage.getItem(KB_FLOW_POS2 + key); return kbFlowOffsetsClean(raw !== null ? JSON.parse(raw) : null, ids) } catch (e) { return {} }
    }
    const kbFlowPosSave2 = (key, offsets) => {
      try {
        if (Object.keys(offsets).length === 0) localStorage.removeItem(KB_FLOW_POS2 + key)
        else localStorage.setItem(KB_FLOW_POS2 + key, JSON.stringify(offsets))
      } catch (e) { /* storage unavailable */ }
    }
    // A small drawing of a style for the menu: the canvas colours, two cards and a wire of its kind. It takes its colours from the
    // style's own class, so it can never drift from the canvas.
    const kbFlowSample = (s) => h('svg', { className: 'kbfc-sample kbfc-th-' + s.id, viewBox: '0 0 46 28', width: 46, height: 28, 'aria-hidden': 'true' },
      h('rect', { className: 'bg', width: 46, height: 28 }),
      h('rect', { className: 'nd', x: 4, y: 4.5, width: 13, height: 9, rx: 2.5 }),
      h('rect', { className: 'nd', x: 30, y: 15.5, width: 13, height: 9, rx: 2.5 }),
      h('path', { className: 'wr', d: s.wire === 'bez' ? 'M17 9 C26 9 21 20 30 20' : 'M17 9 H23 V20 H30', fill: 'none', strokeDasharray: s.dash }))
    // ── The editor of a team's workflow
    // The Workflow section reads the team file; this draws the same graph from a DRAFT the person changes: the shape, the steps (who
    // works in each, how, what it receives, whether it refutes), steps added, renamed, moved or removed. The plain-language reading and the
    // engine's own check (kbWfTraducteur.valider) follow every change; "Save" sends the draft to `kybers/save`, which patches only
    // `topology:` and `stages:` in kyber.yml (kyber-workflow.mjs: comments and other keys stay) and keeps a backup. Nothing here adds a
    // key the engine does not read: several workflows per team, triggers and approval gates are not in the team file's format.
    const KB_WF_SHAPES = [
      ['pipeline', 'Pipeline', 'Pipeline'], ['pool', 'Pool', 'Pool'], ['adversarial', 'Adversarial', 'Contradictoire'],
      ['mapreduce', 'Map-reduce', 'Map-reduce'], ['loop', 'Loop', 'Boucle']
    ]
    const KB_WF_MODE_WORDS = [['once', 'Once', 'Une fois'], ['forEach', 'Per item', 'Par élément'], ['untilConverged', 'Until agreement', 'Jusqu’à accord']]
    const kbWfSlug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
    // The Node-RED-like flow of a team: team-flow/ (JS + CSS), served by the host out of client.js, loaded on the first Workflow page.
    let kbTfMod = null
    const kbTfLoad = () => {
      if (kbTfMod === null) {
        kbTfMod = import('/kybernos-technique/team-flow.js').catch(() => null)
        try { if (!document.getElementById('kb-team-flow-css')) document.head.appendChild(Object.assign(document.createElement('link'), { id: 'kb-team-flow-css', rel: 'stylesheet', href: '/kybernos-technique/team-flow.css' })) } catch (e) { /* no document */ }
      }
      return kbTfMod
    }
    const KbTeamFlow = (props) => {
      const ref = React.useRef(null)
      const api = React.useRef(null)
      const pr = React.useRef(props)
      pr.current = props
      const bad = React.useState(false)
      React.useEffect(() => {
        let gone = false
        kbTfLoad().then((m) => { if (gone || ref.current === null) return; if (m === null || typeof m.mount !== 'function') bad[1](true); else api.current = m.mount(ref.current, pr.current) })
        return () => { gone = true; if (api.current !== null) api.current.destroy(); api.current = null }
      }, [])
      React.useEffect(() => { if (api.current !== null) api.current.update(props) })
      return bad[0] ? props.fallback : h('div', { ref: ref, 'data-kb': 'team-flow' })
    }
    const KbWfEditor = (props) => {
      const roles = (Array.isArray(props.roles) ? props.roles : []).filter((r) => r !== null && r !== undefined && typeof r.id === 'string')
      const roleIds = roles.map((r) => r.id)
      const init = () => ({
        topology: typeof props.topo.topology === 'string' ? props.topo.topology : 'pipeline',
        stages: (props.topo.stages || []).map((s) => ({ id: String(s.id || ''), roles: (s.roles || []).slice(), mode: s.mode || 'once', inputs: (s.inputs || []).slice(), maxRounds: (typeof s.maxRounds === 'number' ? s.maxRounds : null), adversarial: s.adversarial === true, when: s.when || '', until: s.until || '', loopBack: s.loopBack || '' }))
      })
      const draftPair = React.useState(init)
      const draft = draftPair[0]
      const setDraft = draftPair[1]
      const pickPair = React.useState(null)
      const pick = pickPair[0]
      const setPick = pickPair[1]
      const savePair = React.useState(null)
      const save = savePair[0]
      const setSave = savePair[1]
      const idText = React.useState('')
      const topo = { topology: draft.topology, stages: draft.stages, roles: roleIds }
      const check = kbWfTraducteur.valider(topo)
      const noModel = []
      for (const st of draft.stages) {
        for (const rid of st.roles) {
          const r = roles.find((x) => x.id === rid)
          if (r !== undefined && (typeof r.model !== 'string' || r.model === '')) noModel.push(kbe('“{step}”: {role} has no model, this step will fail.', '« {step} » : {role} n’a pas de modèle, cette étape échouera.').replace('{step}', st.id).replace('{role}', rid))
        }
      }
      const dirty = JSON.stringify(init()) !== JSON.stringify(draft)
      const setStage = (id, patch) => setDraft((d) => Object.assign({}, d, { stages: d.stages.map((s) => (s.id === id ? Object.assign({}, s, patch) : s)) }))
      const flip = (list, v) => (list.indexOf(v) >= 0 ? list.filter((x) => x !== v) : list.concat([v]))
      const st = draft.stages.find((s) => s.id === pick) || null
      const idx = st !== null ? draft.stages.indexOf(st) : -1
      const rename = (oldId, raw) => {
        const nid = kbWfSlug(raw)
        idText[1](raw)
        if (nid === '' || nid === oldId || draft.stages.some((s) => s.id === nid)) return
        setDraft((d) => Object.assign({}, d, { stages: d.stages.map((s) => Object.assign({}, s, { id: s.id === oldId ? nid : s.id, inputs: s.inputs.map((i) => (i === oldId ? nid : i)) })) }))
        setPick(nid)
      }
      const add = () => {
        let n = draft.stages.length + 1
        while (draft.stages.some((s) => s.id === 'step-' + String(n))) n += 1
        const id = 'step-' + String(n)
        const last = draft.stages.length > 0 ? draft.stages[draft.stages.length - 1].id : null
        setDraft((d) => Object.assign({}, d, { stages: d.stages.concat([{ id: id, roles: roleIds.length > 0 ? [roleIds[0]] : [], mode: 'once', inputs: last !== null ? [last] : [], maxRounds: null, adversarial: false }]) }))
        setPick(id)
        idText[1](id)
      }
      const remove = (id) => {
        setDraft((d) => Object.assign({}, d, { stages: d.stages.filter((s) => s.id !== id).map((s) => Object.assign({}, s, { inputs: s.inputs.filter((i) => i !== id) })) }))
        setPick(null)
      }
      const move = (id, by) => setDraft((d) => {
        const a = d.stages.slice()
        const i = a.findIndex((s) => s.id === id)
        const j = i + by
        if (i < 0 || j < 0 || j >= a.length) return d
        const t = a[i]; a[i] = a[j]; a[j] = t
        return Object.assign({}, d, { stages: a })
      })
      const doSave = async () => {
        if (check.erreurs.length > 0 || dirty !== true) return
        setSave({ state: 'saving' })
        const stages = draft.stages.map((s) => ({ id: s.id, roles: s.roles, mode: s.mode, inputs: s.inputs, maxRounds: s.mode === 'untilConverged' ? s.maxRounds : null, adversarial: s.adversarial, when: s.when || undefined, until: s.until || undefined, loopBack: s.loopBack || undefined }))
        let res = null
        try { res = await props.onSave({ topology: draft.topology, stages: stages }) } catch (e) { res = { ok: false, error: String(e && e.message ? e.message : e) } }
        if (res !== null && res !== undefined && res.ok === true) { setSave({ state: 'ok', backup: res.backup }); props.onSaved() }
        else setSave({ state: 'err', error: (res !== null && res !== undefined && typeof res.error === 'string') ? res.error : kbe('write refused', 'écriture refusée') })
      }
      const graphe = kbWfTraducteur.versGraphe(topo)
      const seg = (items, cur, onPick, kb) => h('div', { className: 'kb8-wfe-seg', role: 'group' }, items.map((x) => h('button', { type: 'button', key: x[0], className: cur === x[0] ? 'on' : '', 'aria-pressed': String(cur === x[0]), 'data-kb': kb, 'data-v': x[0], onClick: () => onPick(x[0]) }, kbe(x[1], x[2]))))
      const row = (label, body) => h('div', { className: 'kb8-wfe-row' }, h('span', { className: 'kb8-wfe-k' }, label), h('div', { className: 'kb8-wfe-v' }, body))
      const form = st === null
        ? h('p', { className: 'kb8-sub' }, kbe('Click a step in the graph to change it, or add one.', 'Clique une étape du graphe pour la changer, ou ajoutes-en une.'))
        : h('div', { className: 'kb8-wfe-form', 'data-kb': 'team-wf-step', 'data-step': st.id },
          h('div', { className: 'kb8-wfe-head' },
            h('strong', null, kbe('Step {n}', 'Étape {n}').replace('{n}', String(idx + 1))),
            h('span', { style: { flex: 1 } }),
            h('button', { type: 'button', className: 'kb8-chip', disabled: idx <= 0, 'aria-label': kbe('Move up', 'Monter'), onClick: () => move(st.id, -1) }, '↑'),
            h('button', { type: 'button', className: 'kb8-chip', disabled: idx >= draft.stages.length - 1, 'aria-label': kbe('Move down', 'Descendre'), onClick: () => move(st.id, 1) }, '↓'),
            h('button', { type: 'button', className: 'kb8-chip', 'aria-label': kbe('Close', 'Fermer'), onClick: () => setPick(null) }, Icon('x', 14))),
          row(kbe('Name', 'Nom'), h('input', { className: 'kb8-wfe-in', 'data-kb': 'team-wf-step-id', value: idText[0] !== '' && kbWfSlug(idText[0]) === st.id ? idText[0] : st.id, onChange: (e) => rename(st.id, e.target.value), 'aria-label': kbe('Step name', 'Nom de l’étape') })),
          row(kbe('Roles', 'Rôles'), h('div', { className: 'kb8-chips' }, roleIds.map((r) => h('button', { type: 'button', key: r, className: 'kb8-chip' + (st.roles.indexOf(r) >= 0 ? ' on' : ''), 'aria-pressed': String(st.roles.indexOf(r) >= 0), 'data-kb': 'team-wf-role', 'data-role': r, onClick: () => setStage(st.id, { roles: flip(st.roles, r) }) }, r)))),
          row(kbe('How', 'Comment'), seg(KB_WF_MODE_WORDS, st.mode, (m) => setStage(st.id, { mode: m, maxRounds: m === 'untilConverged' ? (st.maxRounds || 3) : null }), 'team-wf-mode')),
          (st.mode === 'untilConverged' ? row(kbe('At most', 'Au plus'), h('span', { className: 'kb8-wfe-inl' }, h('input', { className: 'kb8-wfe-in kb8-wfe-num', type: 'number', min: 1, max: 50, value: st.maxRounds === null ? '' : String(st.maxRounds), 'data-kb': 'team-wf-rounds', onChange: (e) => { const n = parseInt(e.target.value, 10); setStage(st.id, { maxRounds: Number.isFinite(n) ? Math.max(1, Math.min(50, n)) : null }) } }), h('span', { className: 'kb8-sub' }, kbe('rounds', 'tours')))) : null),
          (draft.stages.length > 1 ? row(kbe('Receives', 'Reçoit'), h('div', { className: 'kb8-chips' }, draft.stages.filter((p) => p.id !== st.id).map((p) => h('button', { type: 'button', key: p.id, className: 'kb8-chip' + (st.inputs.indexOf(p.id) >= 0 ? ' on' : ''), 'aria-pressed': String(st.inputs.indexOf(p.id) >= 0), 'data-kb': 'team-wf-input', 'data-input': p.id, onClick: () => setStage(st.id, { inputs: flip(st.inputs, p.id) }) }, p.id)))) : null),
          row(kbe('Refutes', 'Réfute'), h('label', { className: 'kb8-wfe-inl' }, h('input', { type: 'checkbox', checked: st.adversarial, 'data-kb': 'team-wf-adv', onChange: (e) => setStage(st.id, { adversarial: e.target.checked }) }), h('span', { className: 'kb8-sub' }, kbe('This step tries to break what the step it receives produced.', 'Cette étape cherche à casser ce qu’a produit l’étape qu’elle reçoit.')))),
          h('div', { className: 'kb8-wfe-foot' }, h('button', { type: 'button', className: 'kb8-chip kb8-wfe-del', 'data-kb': 'team-wf-remove', onClick: () => remove(st.id) }, Icon('trash', 14), ' ' + kbe('Remove step', 'Retirer l’étape'))))
      const issues = check.erreurs.map((x) => ['bad', x]).concat(noModel.map((x) => ['bad', x]), check.avertissements.map((x) => ['warn', x]))
      const plain = kbWfTraducteur.traduire(topo)
      const shapeLine = String(plain.split('\n')[0] || '')
      const shapeSays = shapeLine.indexOf(': ') >= 0 ? shapeLine.slice(shapeLine.indexOf(': ') + 2) : ''
      const reset = () => { setDraft(init()); setPick(null); setSave(null); idText[1]('') }
      return h('div', { className: 'kb8-wfe kb8-wfe-v5', 'data-kb': 'team-wf-editor' },
        h('div', { className: 'kb8-wfe-top' },
          h('span', { className: 'kb8-wfe-title' }, typeof props.title === 'string' ? props.title : kbe('Main workflow', 'Workflow principal')),
          h('span', { className: 'kb8-wfe-file' }, typeof props.fileNote === 'string' ? props.fileNote : kbe('in the team file', 'dans le fichier de l’équipe')),
          h('span', { style: { flex: 1 } }),
          h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'team-wf-add', onClick: add }, Icon('plus', 14), ' ' + kbe('Add a step', 'Ajouter une étape')),
          // Recette 2026-12-12 (U-38): a test run of a workflow is not built; it was a button disabled for good with its reason in a tooltip.
          // It is now a label that says so in words, out of the tab order.
          h('span', { className: 'kb8-chip kb8-wfe-soon', 'data-kb': 'team-wf-test-soon' }, Icon('play', 14), ' ' + kbe('Test run', 'Essai'), ' ', kbSoonChip())),
        h('div', { className: 'kb8-wfe-cfg' },
          h('div', { className: 'kb8-wfe-row' }, h('span', { className: 'kb8-wfe-k' }, kbe('Starts', 'Démarre')),
            h('div', { className: 'kb8-wfe-inl' }, kbSoonSeg([['inbound', kbe('Inbound message', 'Message entrant')], ['scheduled', kbe('Scheduled', 'Planifié')], ['manual', kbe('Manual', 'Manuel')], ['conversation', kbe('From a conversation', 'Depuis une conversation')]], typeof props.trigger === 'string' ? props.trigger : 'conversation'), kbSoonChip())),
          h('div', { className: 'kb8-wfe-row' }, h('span', { className: 'kb8-wfe-k' }, kbe('Shape', 'Forme')),
            h('div', { className: 'kb8-wfe-inl kb8-wfe-wrap' }, seg(KB_WF_SHAPES, draft.topology, (t) => setDraft((d) => Object.assign({}, d, { topology: t })), 'team-wf-shape'),
              (shapeSays !== '' ? h('span', { className: 'kb8-sub' }, shapeSays) : null)))),
        h('div', { className: 'kb8-wfe-canvas' },
          h(KbTeamFlow, {
            stages: draft.stages, trigger: props.trigger, roles: roles, t: kbe, selected: pick,
            onSelect: (id) => { setPick(id === null ? null : String(id)); idText[1]('') },
            onChange: (st) => setDraft((d) => Object.assign({}, d, { stages: st })),
            fallback: h(KbFlowCanvas, { nodes: kbWfCards(graphe), links: graphe.aretes.map((e) => ({ from: e.from, to: e.to, label: null, tone: null })), selId: pick, onSelect: (id) => setPick(String(id)), storeKey: 'team.' + String(props.kyberId), fitHeight: 400 }) })),
        h('div', { className: 'kb8-wfe-cols' },
          h('div', { className: 'kb8-wfe-main' }, (st === null ? h('p', { className: 'kb8-wfe-hint' }, kbe('Click a node to edit its step.', 'Clique sur une étape pour la modifier.')) : form),
            h('details', { className: 'kb8-wfe-raw' },
              h('summary', null, kbe('kyber.yml — raw text', 'kyber.yml — texte brut')),
              h('pre', { className: 'kb8-wfe-read' }, plain),
              (typeof props.yml === 'string' && props.yml !== '' ? h('pre', { className: 'kb8-wfe-read' }, props.yml) : null))),
          h('div', { className: 'kb8-wfe-side' },
            h('span', { className: 'kb8-wfe-k' }, kbe('To check', 'À vérifier')),
            (issues.length === 0
              ? h('div', { className: 'kb8-wfe-lint ok' }, Icon('check', 14), h('span', null, kbe('Nothing to report.', 'Rien à signaler.')))
              : issues.map((x, i) => h('div', { key: i, className: 'kb8-wfe-lint ' + x[0] }, Icon('triangleAlert', 14), h('span', null, x[1])))))),
        (dirty === true || (save !== null && save.state !== 'ok') ? h('div', { className: 'kb8-wfe-actions kb8-wfe-sticky' },
          h('span', { className: 'kb8-sub' },
            save !== null && save.state === 'err' ? h('span', { className: 'kb8-wfe-err' }, '✗ ' + save.error)
              : kbe('Unsaved changes. Saving changes only the shape and the steps in the team file; a backup is kept.', 'Modifications non enregistrées. Enregistrer ne change que la forme et les étapes du fichier de l’équipe ; une copie est gardée.')),
          h('span', { style: { flex: 1 } }),
          h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'team-wf-cancel', onClick: () => { reset(); if (typeof props.onCancel === 'function') props.onCancel() } }, kbe('Discard', 'Annuler')),
          h('button', { type: 'button', className: 'kb8-primary', 'data-kb': 'team-wf-save', disabled: dirty !== true || check.erreurs.length > 0 || (save !== null && save.state === 'saving'), onClick: doSave },
            save !== null && save.state === 'saving' ? kbe('Saving…', 'Enregistrement…') : kbe('Save', 'Enregistrer'))) : null))
    }
    // props: nodes [{ id, trg, kind, icon, title, kindLabel, sub, chips[], st, desc, cells[[label, value]], tip }], links [{ from, to, label, tone }],
    // selId, onSelect(id), storeKey (what the arrangement is kept under), height (CSS), extra (more buttons, after the style button).
    const KbFlowCanvas = (props) => {
      const stylePair = React.useState(kbFlowStyleGet())
      const styleId = stylePair[0]
      React.useEffect(() => {
        const f = () => stylePair[1](kbFlowStyleGet())
        kbFlowStyleSubs.push(f)
        return () => { const i = kbFlowStyleSubs.indexOf(f); if (i >= 0) kbFlowStyleSubs.splice(i, 1) }
      }, [])
      const style = kbFlowStyleOf(styleId)
      const ids = props.nodes.map((n) => n.id)
      const idsKey = ids.join('|')
      const offPair = React.useState(() => kbFlowPosLoad2(props.storeKey, ids))
      const offsets = offPair[0]
      const setOffsets = offPair[1]
      const offRef = React.useRef(offsets)
      offRef.current = offsets
      React.useEffect(() => { const o = kbFlowPosLoad2(props.storeKey, ids); offRef.current = o; setOffsets(o) }, [props.storeKey, idsKey])
      const menuPair = React.useState(false)
      const menu = menuPair[0]
      const setMenu = menuPair[1]
      const hintPair = React.useState(true)
      const sizePair = React.useState({ w: 0, h: 0 })
      const size = sizePair[0]
      const rootRef = React.useRef(null)
      // Measured before the first paint, so the canvas is never shown at the wrong scale for a frame.
      React.useLayoutEffect(() => {
        const el = rootRef.current
        if (el === null) return undefined
        const measure = () => sizePair[1]((p) => (p.w === el.clientWidth && p.h === el.clientHeight ? p : { w: el.clientWidth, h: el.clientHeight }))
        measure()
        let ro = null
        try { ro = new ResizeObserver(measure); ro.observe(el) } catch (e) { window.addEventListener('resize', measure) }
        return () => { if (ro !== null) ro.disconnect(); else window.removeEventListener('resize', measure) }
      }, [])
      const dragRef = React.useRef(null)
      const quietRef = React.useRef(false)
      const cards = props.nodes.map((n) => ({ id: n.id, trg: n.trg === true }))
      const lay = kbFlowCoords(cards, props.links, { style, offsets })
      // `fitHeight` (px): the frame is as tall as the canvas needs, up to that, instead of a fixed height (a run of four cards is not shown in a big empty frame).
      const kFit = props.fitHeight > 0 ? (size.w > 0 ? Math.max(KB_FLOW_MIN_SCALE, Math.min(1, (size.w - 8) / lay.W)) : 1) : null
      const kAuto = kFit !== null ? kFit : kbFlowScale(lay.W, lay.H, size.w, size.h)
      // The person's own zoom (+ / −) wins over the fit until « fit » is pressed.
      const zoomPair = React.useState(null)
      const k = zoomPair[0] !== null ? zoomPair[0] : kAuto
      const zoomTo = (z) => zoomPair[1](Math.max(0.4, Math.min(1.4, Math.round(z * 100) / 100)))
      const frameH = kFit !== null ? Math.min(props.fitHeight, Math.max(220, Math.round(lay.H * k) + 16)) : props.height
      const layRef = React.useRef(lay)
      layRef.current = lay
      const kRef = React.useRef(k)
      kRef.current = k
      React.useEffect(() => {
        if (props.selId === null || props.selId === undefined || rootRef.current === null) return
        const el = rootRef.current.querySelector('[data-id="' + String(props.selId).replace(/"/g, '') + '"]')
        try { if (el !== null && el.scrollIntoView !== undefined) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (e) { /* no scrolling */ }
      }, [props.selId])
      const onDown = (e, n) => {
        if (e.button !== undefined && e.button > 0) return
        dragRef.current = { id: n.id, sx: e.clientX, sy: e.clientY, start: layRef.current.pos[n.id], moved: false, pid: e.pointerId }
      }
      const onMove = (e) => {
        const d = dragRef.current
        if (d === null) return
        const dx = (e.clientX - d.sx) / kRef.current
        const dy = (e.clientY - d.sy) / kRef.current
        if (d.moved === false) {
          if (Math.hypot(dx, dy) * kRef.current < 5) return
          d.moved = true
          try { e.currentTarget.setPointerCapture(d.pid) } catch (er) { /* pointer capture unavailable */ }
        }
        const next = Object.assign({}, offRef.current, { [d.id]: kbFlowDragOffset(layRef.current.base[d.id], d.start, dx, dy) })
        offRef.current = next
        setOffsets(next)
      }
      const onUp = () => {
        const d = dragRef.current
        dragRef.current = null
        if (d === null || d.moved === false) return
        quietRef.current = true
        setTimeout(() => { quietRef.current = false }, 0)
        hintPair[1](false)
        kbFlowPosSave2(props.storeKey, offRef.current)
      }
      const tidy = () => { offRef.current = {}; setOffsets({}); kbFlowPosSave2(props.storeKey, {}) }
      const pick = (n) => { if (quietRef.current === true) return; props.onSelect(n.id) }
      const hasOut = (id) => props.links.some((l) => l.from === id)
      const hasIn = (id) => props.links.some((l) => l.to === id)
      const wires = []
      const labels = []
      props.links.forEach((l, i) => {
        const w = lay.wires[i]
        if (w === null) return
        const src = props.nodes.filter((n) => n.id === l.from)[0]
        const cls = 'kbfc-k-' + (src !== undefined ? src.kind : 'gry') + (l.tone === 'ok' ? ' ok' : (l.tone === 'bad' ? ' bad' : (l.tone === 'wait' ? ' wait' : (l.tone === 'dim' ? ' dim' : ''))))
        wires.push(h('path', { key: 'w' + i, className: 'kbfc-wire ' + cls, d: w.d }))
        if (style.arrow === true) wires.push(h('path', { key: 'a' + i, className: 'kbfc-arr ' + cls, d: 'M' + (w.x2 - 10) + ' ' + (w.y2 - 5.5) + ' L' + w.x2 + ' ' + w.y2 + ' L' + (w.x2 - 10) + ' ' + (w.y2 + 5.5) + 'Z' }))
        if (l.label !== null && l.label !== undefined && l.label !== '') labels.push(h('span', { key: 'l' + i, className: 'kbfc-el' + (l.tone === 'bad' ? ' bad' : '') + (l.tone === 'ok' ? ' ok' : ''), style: { left: w.mid[0], top: w.mid[1] } }, l.label))
      })
      const card = (n) => {
        const p = lay.pos[n.id]
        const kind = n.kindLabel
        // 'ok' and 'bad' as before; 'wait' (needs someone) and 'skip' (did not run) are drawn too.
        const stc = n.st === 'bad' || n.st === 'skip' || n.st === 'wait' ? n.st : ''
        return h('div', {
          key: n.id, role: 'button', tabIndex: 0, 'data-kb': 'flow-card', 'data-id': n.id, 'aria-label': n.title,
          className: 'kbfc-nd kbfc-k-' + n.kind + (props.selId === n.id ? ' sel' : '') + (stc !== '' ? ' ' + stc : '') + (n.dim === true ? ' dim' : ''),
          style: { left: p.x, top: p.y, width: KB_FLOW_NW, height: style.nh },
          title: n.tip !== undefined ? n.tip : undefined,
          onPointerDown: (e) => onDown(e, n), onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp,
          onClick: () => pick(n),
          onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(n) } },
        },
          hasIn(n.id) ? h('i', { className: 'kbfc-pt pi' }) : null,
          hasOut(n.id) ? h('i', { className: 'kbfc-pt po' }) : null,
          h('span', { className: 'kbfc-kl' }, h('span', { className: 'kbfc-g' }, n.icon), kind),
          h('span', { className: 'kbfc-top' },
            // `logo` = the SVG of an app (the connectors catalogue's own), drawn on a white tile; without it the icon or the initial.
            (typeof n.logo === 'string' ? h('span', { className: 'kbfc-ic logo', dangerouslySetInnerHTML: { __html: n.logo } }) : h('span', { className: 'kbfc-ic' }, n.icon)),
            h('span', { className: 'kbfc-tt' }, h('b', null, n.title), h('em', { className: 'kbfc-kd' }, n.sub !== '' ? kind + ' · ' + n.sub : kind))),
          h('span', { className: 'kbfc-ds' }, h('span', { className: 'kbfc-r' }, h('span', null, String(kind).toUpperCase()), n.chips.length > 0 ? h('span', null, n.chips[0]) : null), n.desc !== '' ? h('em', { className: 'kbfc-dx' }, n.desc) : null),
          h('span', { className: 'kbfc-st3' }, n.cells.map((c, i) => h('span', { key: i }, h('i', null, c[0]), h('strong', null, c[1])))),
          h('span', { className: 'kbfc-ft' }, n.chips.map((c, i) => h('span', { key: i, className: 'kbfc-ch' }, n.st !== null && i === 0 ? h('i', { className: 'kbfc-dot ' + stc }) : null, c))),
          n.st !== null ? h('i', { className: 'kbfc-sd ' + stc }) : null)
      }
      const arranged = Object.keys(offsets).length > 0
      return h('div', { className: 'kbfc kbfc-th-' + style.id, ref: rootRef, 'data-kb': 'flow-canvas', 'data-style': style.id, style: { height: frameH } },
        h('div', { className: 'kbfc-scr' },
          h('div', { className: 'kbfc-vpw', style: { width: Math.round(lay.W * k), height: Math.round(lay.H * k) } },
            h('div', { className: 'kbfc-vp', style: { width: lay.W, height: lay.H, transform: 'scale(' + k + ')' } },
              h('svg', { className: 'kbfc-wires', width: lay.W, height: lay.H, 'aria-hidden': 'true' }, wires),
              h('div', { className: 'kbfc-labs' }, labels),
              props.nodes.map(card)))),
        h('div', { className: 'kbfc-tools' },
          (arranged === true ? h('button', { type: 'button', className: 'kbfc-tb', 'data-kb': 'flow-reset', title: kbt('flow.tidy'), onClick: tidy }, Icon('rotateCcw', 13), h('span', null, kbt('flow.tidy'))) : null),
          h('button', { type: 'button', className: 'kbfc-tb', 'data-kb': 'flow-zoom-in', 'aria-label': kbe('Zoom in'), title: kbe('Zoom in'), onClick: () => zoomTo(k + 0.1) }, '+'),
          h('button', { type: 'button', className: 'kbfc-tb', 'data-kb': 'flow-zoom-out', 'aria-label': kbe('Zoom out'), title: kbe('Zoom out'), onClick: () => zoomTo(k - 0.1) }, '−'),
          (zoomPair[0] !== null ? h('button', { type: 'button', className: 'kbfc-tb', 'data-kb': 'flow-zoom-fit', 'aria-label': kbe('Fit to the window'), title: kbe('Fit to the window'), onClick: () => zoomPair[1](null) }, Icon('maximize2', 13)) : null),
          h('button', { type: 'button', className: 'kbfc-tb', 'data-kb': 'flow-style', 'aria-expanded': menu === true ? 'true' : 'false', title: kbt('flow.style.title'), onClick: () => setMenu(!menu) }, Icon('palette', 13), h('span', null, kbt('flow.style.' + style.id))),
          props.extra !== undefined ? props.extra : null),
        (menu === true ? h('div', { className: 'kbfc-menu', role: 'menu', 'data-kb': 'flow-style-menu' },
          KB_FLOW_STYLES.map((s) => h('button', { key: s.id, type: 'button', role: 'menuitemradio', 'aria-checked': s.id === style.id ? 'true' : 'false', 'data-style': s.id, className: s.id === style.id ? 'on' : '', onClick: () => { kbFlowStyleSet(s.id); setMenu(false) } },
            kbFlowSample(s), h('span', null, h('b', null, kbt('flow.style.' + s.id)), h('small', null, kbt('flow.style.' + s.id + '.d')))))) : null),
        (typeof props.note === 'string' && props.note !== '' ? h('div', { className: 'kbfc-note top', 'data-kb': 'flow-note' }, props.note) : null),
        (hintPair[0] === true && arranged === false ? h('div', { className: 'kbfc-hint' }, kbt('flow.hint.drag')) : null))
    }

    // ── The runs of one automation: Sessions (executions, graph, logs) and Journal (the story of one run)
    // Read-only. The history comes from tasks.json; what each run did comes from the engine's journals through
    // GET /kybernos/tasks/runs (the pure part is the KB-AUTORUNS block at the top of this file). Own fetch, not host.call: a host that
    // predates the route answers 404, and host.call reads a 404 as « this host has no routes at all » and switches every other route
    // of the page off until it is reloaded. Without the route the list still shows every run, with what tasks.json knows (time,
    // status, failure) and says the rest is not read.
    const kbRunsCache = new Map()
    const kbRunsFetch = async (ids, detail) => {
      try {
        const res = await fetch(kbApiBase() + '/tasks/runs?ids=' + encodeURIComponent(ids.join(',')) + (detail === true ? '&detail=1' : ''), { method: 'GET' })
        if (res.ok !== true) return {}
        const json = await res.json()
        return json !== null && typeof json === 'object' && json.ok === true && json.runs !== null && typeof json.runs === 'object' ? json.runs : {}
      } catch (e) { return {} }
    }
    // Reads the journals of `ids` that are not cached yet, five per call, and hands each batch to `onGot`; returns what stops it. A run still
    // open is not kept: it is read again next time.
    const kbRunsRead = (ids, onGot) => {
      let alive = true
      const need = ids.filter((id) => kbRunsCache.has(id) === false)
      ;(async () => {
        for (let i = 0; i < need.length; i += 5) {
          const got = await kbRunsFetch(need.slice(i, i + 5), false)
          if (alive !== true) return
          const add = {}
          for (const id of Object.keys(got)) {
            add[id] = got[id]
            if (got[id] !== null && typeof got[id] === 'object' && got[id].outcome !== null && typeof got[id].outcome === 'object' && got[id].outcome.state !== 'open') kbRunsCache.set(id, got[id])
          }
          if (Object.keys(add).length > 0) onGot(add)
        }
      })()
      return () => { alive = false }
    }
    // The journals of the newest runs of an automation, read into the page's cache (five per call), for what the Workflow tab says the runs used.
    const kbUseRunSums = (history, limit) => {
      const pair = React.useState(() => { const o = {}; kbRunsCache.forEach((v, k) => { o[k] = v }); return o })
      const ids = kbRunsOf(history).slice(0, limit).map(kbRunLookup).filter(Boolean)
      const key = ids.join(',')
      React.useEffect(() => kbRunsRead(ids, (add) => pair[1]((prev) => Object.assign({}, prev, add))), [key])
      return pair[0]
    }
    const kbRevisionLabel = revision => typeof revision === 'string' && /^[a-f0-9]{24}$/.test(revision)
      ? h('small', { className: 'kbrn-mono', 'data-kb': 'run-revision', title: revision }, kbt('tasks.versions.ref') + ' ' + revision.slice(0, 8)) : null
    const KB_RUN_ICONS = { bash: '>_', skill: '✦', read: '▤', write: '✎', edit: '✎', job_output: '⧗', lesson_write: '✎' }
    const kbRunIcon = (kind) => (KB_RUN_ICONS[kind] !== undefined ? KB_RUN_ICONS[kind] : String(kind).slice(0, 1).toUpperCase())
    const kbRunStateText = (state, dur, run) => {
      if (state === 'failed') return dur === '—' ? kbt('tasks.runs.failed') : kbt('tasks.runs.failedin').replace('{d}', dur)
      if (state === 'completed') return kbt('tasks.runs.completedin').replace('{d}', dur)
      if (state === 'running') return kbt('tasks.runs.running')
      if (state === 'stopped') return dur === '—' ? kbt('tasks.runs.stopped') : kbt('tasks.runs.stoppedin').replace('{d}', dur)
      return run.status === 'queued' ? kbt('tasks.status.queued') : kbt('tasks.runs.unread')
    }
    // ── The sheet of an automation (its Overview tab)
    // What it is and how it runs, on one page: the prompt, when it starts, where its runs land, who does it, what it used, what it may do, what it cost.
    // Everything is read from the automation, its newest runs and their journals; nothing is guessed. Where a thing can already be edited (the schedule's
    // panel, « Edit in chat »), the card sends the person there: an edit of the definition voids its certification, so it is never a side effect of a click.
    const kbAutoSheetCosts = new Map()
    const KbAutoSheet = (props) => {
      const t = props.task
      // A subset of the cards can be drawn alone (the Safety tab reuses the safety and cost cards unchanged).
      const only = Array.isArray(props.only) ? props.only : null
      const wants = (k) => only === null || only.indexOf(k) >= 0
      const f = kbAutoSheetOf(t)
      const uses = props.uses
      const sums = props.sums !== null && typeof props.sums === 'object' ? props.sums : {}
      const locale = kbBoardLocale()
      const runs = kbRunsOf(t.history)
      // Session-level spend also includes human turns. Never bill it to a shared run.
      const measured = runs.filter(r => r.sessionId !== null).slice(0, KB_ASHEET_RUNS)
      const sharedCosts = measured.some(r => r.shared || t.sessionMode === 'home')
      const ids = sharedCosts ? [] : Array.from(new Set(measured.map(kbRunLookup)))
      const key = ids.join(',')
      const fullPair = React.useState(false)
      // The Where card opens on the publishing controls (this computer or a cloud computer); it opens by itself for an automation that is already on a cloud computer, to show how it is going.
      const whereOpenPair = React.useState(f.cloud !== null)
      const costTick = React.useState(0)
      React.useEffect(() => {
        let alive = true
        const todo = ids.filter((id) => kbAutoSheetCosts.has(id) !== true)
        const read = async () => {
          for (const id of todo) {
            let st = null
            try { const r = await fetch('/kybernos/journal?sessionId=' + encodeURIComponent(id)); const j = r.ok === true ? await r.json() : null; st = j !== null && j !== undefined && j.ok === true && j.story !== null && j.story !== undefined && j.story.stats !== null && typeof j.story.stats === 'object' ? j.story.stats : null } catch (e) { st = null }
            const tk = st !== null && st.tokens !== null && typeof st.tokens === 'object' ? (Number(st.tokens.input) || 0) + (Number(st.tokens.output) || 0) + (Number(st.tokens.crews) || 0) : 0
            kbAutoSheetCosts.set(id, st === null ? null : { costEur: typeof st.costEur === 'number' ? st.costEur : null, tokens: tk, unpriced: typeof st.unpriced === 'number' ? st.unpriced : 0 })
            if (alive !== true) return
            costTick[1]((n) => n + 1)
          }
        }
        read()
        return () => { alive = false }
      }, [key])
      const costs = {}
      for (const id of ids) costs[id] = kbAutoSheetCosts.has(id) === true ? kbAutoSheetCosts.get(id) : undefined
      const cost = kbAutoSheetCostOf(ids, costs)
      const stats = kbRunStats(runs, sums)
      // The verdict of a run is its journal's when it was read, the history's otherwise (kbRunState): the bars and the figures say the same.
      const bars = runs.slice(0, 10).map((r) => kbRunState(r, kbRunSummary(r, sums))).filter((state) => state === 'completed' || state === 'failed').reverse()
      const last = runs.length > 0 ? runs[0] : null
      const lastSum = kbRunSummary(last, sums)
      const kv = (k, label, val, first) => h('div', { key: k, className: 'kba-sk' + (first === true ? ' first' : ''), 'data-kb': 'sheet-' + k },
        h('span', { className: 'kba-sk-k' }, label), h('span', { className: 'kba-sk-v' }, val))
      const small = (k, text) => h('small', { key: k }, text)
      const btn = (k, label, onClick) => h('button', { key: k, type: 'button', className: 'kba-btn', 'data-kb': 'sheet-' + k, onClick }, label)
      const chip = (name, n, title) => h('span', { key: name, className: 'kba-use', title: title || name }, name, (n > 1 ? h('i', null, '×' + n) : null))
      const none = (k, text) => small(k, text)
      const card = (k, icon, title, hint, actions, children, wide) => h('section', { key: k, className: 'kba-card kba-sheet-card' + (wide === true ? ' wide' : ''), 'data-kb': 'sheet-card-' + k },
        h('div', { className: 'kba-sheet-ch' }, Icon(icon, 15), h('span', null, title), (hint !== '' ? h('span', { className: 'kba-sheet-hint' }, hint) : null), h('span', { style: { flex: 1 } }), actions),
        children)
      const full = fullPair[0] === true
      const prompt = card('prompt', 'fileText', kbe('Prompt'), '',
        [btn('edit-chat', kbe('Edit in chat'), props.onEditChat), btn('edit-text', kbe('Edit text'), props.onEditText)],
        [h('pre', { key: 'p', className: 'kba-sheet-prompt' + (full ? ' full' : ''), 'data-kb': 'sheet-prompt-text' }, full ? String(t.prompt || '') : f.head.join('\n')),
          (f.more > 0 ? h('button', { key: 'm', type: 'button', className: 'kba-sheet-more', 'data-kb': 'sheet-prompt-more', 'aria-expanded': full ? 'true' : 'false', onClick: () => fullPair[1](!full) },
            full ? kbe('Show less') : '… ' + f.more + ' ' + kbe('more lines')) : null),
          h('div', { key: 'n', className: 'kba-sheet-note' }, kbe('The text is the source. The model may follow it differently each run, so the steps are only what we read in it.'))])
      const trigger = f.mode === 'webhook' ? kbe('Webhook') : (f.mode === 'once' ? kbe('One time') : kbe('On a schedule'))
      const when = card('when', 'clock', kbe('When'), '', btn('edit-when', kbe('Edit'), props.onEdit), [
        kv('trigger', kbe('Trigger'), trigger, true),
        kv('repeat', kbe('Repeat'), f.mode === 'webhook' ? '—' : [props.scheduleLabel, small('r', f.mode === 'once' ? kbe('once') : kbe('repeats'))]),
        kv('zone', kbe('Time zone'), f.zone === '' ? '—' : [f.zone, (f.zone === props.machineTz ? small('z', kbe('system')) : null)]),
        kv('next', kbe('Next run'), props.nextRun !== '' ? props.nextRun : '—'),
        kv('webhook', kbe('Webhook'), f.hooked ? [kbe('Yes'), btn('hook-show', kbe('Show address'), props.onShowHook)] : [kbe('None'), btn('hook-create', kbe('Create webhook'), props.onCreateHook)])])
      // The page hands over the publishing controls as an element (`whereBody`): they call the platform, the sheet never does.
      const hasWhereBody = props.whereBody !== null && props.whereBody !== undefined
      const whereOpen = hasWhereBody && whereOpenPair[0] === true
      const whereToggle = hasWhereBody ? h('button', { key: 'edit-where', type: 'button', className: 'kba-btn', 'data-kb': 'sheet-edit-where', 'aria-expanded': whereOpen ? 'true' : 'false', onClick: () => whereOpenPair[1](whereOpen !== true) }, whereOpen ? kbe('Hide') : kbe('Change')) : null
      const where = card('where', 'folder', kbe('Where it runs'), '', whereToggle, [
        kv('computer', kbe('Computer'), f.cloud !== null ? f.cloud : kbe('This computer'), true),
        kv('folder', kbe('Folder'), props.folderText),
        kv('chat', kbe('Chat'), f.chat === 'home' ? kbe('Always the same chat') : kbe('A new chat each run')),
        kv('chat-note', '', small('c', f.chat === 'home' ? kbe('Every run is posted in one conversation. To change it, use “Edit in chat”.') : kbe('Each run opens its own chat in this folder. To change it, use “Edit in chat”.'))),
        (whereOpen ? h('div', { key: 'wb', className: 'kba-sheet-where', 'data-kb': 'sheet-where-body' }, props.whereBody) : null)], whereOpen)
      const others = uses.models.filter((m) => m.name !== uses.latest)
      const who = card('who', 'cpu', kbe('Who does it'), '', null, uses.read === 0
        ? [kv('model', kbe('Model'), none('m', runs.length === 0 ? kbe('Not run yet') : kbe('No run read yet')), true)]
        : [kv('model', kbe('Model'), uses.latest !== '' ? [h('span', { key: 'm', className: 'kba-use mono' }, uses.latest), small('c', uses.chosen === true ? kbe('chosen for this automation') : kbe('profile default, none chosen'))] : none('m', kbe('None seen')), true),
          (others.length > 0 ? kv('also', kbe('Also seen'), others.map((m) => h('span', { key: m.name, className: 'kba-use mono' }, m.name))) : null),
          (uses.agents.length > 0 ? kv('team', kbe('AI agent team'), uses.agents.map((a) => chip(a.name + (a.model !== '' ? ' · ' + a.model : ''), 0, a.name))) : null)])
      const seenHint = uses.read > 0 ? kbe('seen in the last {n} runs').replace('{n}', () => String(uses.read)) : ''
      const canUse = card('uses', 'plug', kbe('What it can use'), seenHint, null, [
        kv('apps', kbe('Apps'), uses.apps.length > 0 ? uses.apps.map((x) => h('span', { key: x.name, className: 'kbtd-appchip kba-appuse', title: x.name }, kbTplApp(x.name, props.logos), x.name, (x.count > 1 ? h('i', null, '×' + x.count) : null))) : none('a', kbe('None seen')), true),
        (f.needs.length > 0 ? kv('needs', kbe('Asked for'), f.needs.map((n) => h('span', { key: n, className: 'kbtd-appchip kba-appuse', title: n }, kbTplApp(n, props.logos), n))) : null),
        kv('skills', kbe('Skills'), uses.skills.length > 0 ? uses.skills.map((x) => chip(x.name, x.count)) : none('s', kbe('None seen'))),
        kv('tools', kbe('Tools'), uses.tools.length > 0 ? uses.tools.map((x) => h('span', { key: x.name, className: 'kba-use mono', title: x.name }, x.name, (x.count > 1 ? h('i', null, '×' + x.count) : null))) : none('t', kbe('None seen')))])
      const safety = card('safety', 'lock', kbe('Safety'), '', btn('edit-safety', kbe('Edit'), props.onEdit), [
        kv('approvals', kbe('Approvals'), f.approvals === 'auto' ? kbt('tasks.auto') : kbt('tasks.ask'), true),
        kv('limit', kbe('Time limit'), f.maxMinutes > 0 ? f.maxMinutes + ' ' + kbe('min') : kbe('None')),
        kv('onwrite', kbe('If I write in it'), f.onWrite === 'stop' ? kbe('The run stops') : kbe('The run finishes'))])
      const calls = measured.map((run) => { const s = kbRunSummary(run, sums); return s !== undefined && s !== null && typeof s.nodeCount === 'number' ? s.nodeCount : null })
      const costBig = cost.pending > 0 || cost.read === 0 || cost.eur === null ? '—' : kbFmtMoney(cost.eur, 'EUR', 2)
      const costSub = sharedCosts ? kbt('tasks.runs.sharedCost') : ids.length === 0 ? kbe('Not run yet') : (cost.pending > 0 ? kbe('Reading the journals…') : cost.read === 0 ? kbe('No journal could be read')
        : (cost.tokens > 0 ? kbFmtNum(cost.tokens) + ' ' + kbe('tokens') : kbe('No model call')) + (cost.unpriced > 0 || (cost.eur === null && cost.tokens > 0) ? ' · ' + kbe('not priced') : ''))
      const costCard = card('cost', 'chart', kbe('Cost'), ids.length > 0 ? kbe('last {n} sessions').replace('{n}', () => String(ids.length)) : '', null, [
        h('div', { key: 'b', className: 'kba-sheet-bigrow' }, h('span', { className: 'kba-sheet-big', 'data-kb': 'sheet-cost-total' }, costBig), h('span', { className: 'kba-sheet-note' }, costSub)),
        (calls.some((n) => n !== null) ? h('div', { key: 'c', className: 'kba-sheet-note', 'data-kb': 'sheet-calls' }, kbe('Tool calls per run') + ': ' + calls.map((n) => (n === null ? '—' : String(n))).join(' · ')) : null)])
      const doneN = stats.completed
      const runsLine = stats.runs === 0 ? kbe('Not run yet')
        : kbe('{a} of {b} completed').replace('{a}', () => String(doneN)).replace('{b}', () => String(stats.runs))
          + (stats.median !== null ? ' · ' + kbe('median') + ' ' + kbRunFmtDur(stats.median) : '')
          + (last !== null && last.at !== '' ? ' · ' + kbe('last run') + ' ' + kbRunFmtDT(last.at, locale) + (lastSum !== undefined && lastSum !== null && typeof lastSum.durationMs === 'number' ? ', ' + kbRunFmtDur(lastSum.durationMs) : '') : '')
      const recent = card('runs', 'waypoints', kbe('Recent runs'), '', btn('all-sessions', kbe('All {n} sessions').replace('{n}', () => String(stats.runs)) + ' ›', props.onSessions), [
        h('div', { key: 'l', className: 'kba-sheet-runs' },
          (bars.length > 0 ? h('span', { className: 'kba-sheet-bars', role: 'img', 'aria-label': runsLine }, bars.map((b, i) => h('i', { key: i, className: b === 'failed' ? 'bad' : '' }))) : null),
          h('span', { className: 'kba-sheet-note', 'data-kb': 'sheet-runs-line' }, runsLine)),
        (props.steps > 0 ? h('div', { key: 's', className: 'kba-sheet-fold', 'data-kb': 'sheet-steps' },
          h('span', null, kbe('{n} steps found in the text').replace('{n}', () => String(props.steps))), h('span', { className: 'kba-sheet-note' }, kbe('indicative: what really happened is in each session')),
          h('span', { style: { flex: 1 } }), btn('steps-show', kbe('Show'), props.onWorkflow)) : null)])
      // The cards share one grid (1, 2 or 3 columns by the width of the sheet). « What it can use » holds long lists of chips, so it takes a whole row.
      return h('div', { className: 'kba-sheet', 'data-kb': 'automation-sheet' },
        wants('prompt') ? prompt : null,
        wants('prompt') && typeof globalThis[Symbol.for('kybernos.vaultScope')] === 'function' && t.id ? globalThis[Symbol.for('kybernos.vaultScope')](h, { scope: 'automation', id: t.id }) : null,
        h('div', { className: 'kba-sheet-grid' },
          wants('when') ? when : null,
          wants('where') ? where : null,
          wants('who') ? who : null,
          wants('uses') ? canUse : null,
          wants('safety') ? safety : null,
          wants('cost') ? costCard : null,
          wants('runs') ? recent : null))
    }
    // The chat's Journal shell, set by the workflows-v2 block further down (it stays null if that block did not start): the Sessions pane reads a run with it.
    let kbJournalShell = null
    const KbRunsPane = (props) => {
      const runs = props.runs
      const locale = kbBoardLocale()
      const sumPair = React.useState(() => { const o = {}; kbRunsCache.forEach((v, k) => { o[k] = v }); return o })
      const sums = sumPair[0]
      const setSums = sumPair[1]
      const detPair = React.useState({})
      const det = detPair[0]
      const setDet = detPair[1]
      // The card chosen in the graph: undefined = the default (the first one that failed), null = none, a number = that card.
      const nodePair = React.useState(undefined)
      const nodeIdx = nodePair[0]
      const setNodeIdx = nodePair[1]
      const rawPair = React.useState(false)
      const raw = rawPair[0]
      const setRaw = rawPair[1]
      const moreRunsPair = React.useState(false)
      const moreRuns = moreRunsPair[0]
      const setMoreRuns = moreRunsPair[1]
      // Lessons: how far the automation is from becoming a skill, and the skill if it was written (GET /kybernos/automation-skills).
      const lessonPair = React.useState(undefined)
      const lessonErrPair = React.useState('')
      React.useEffect(() => {
        if (typeof props.taskId !== 'string') return undefined
        let alive = true
        fetch(kbApiBase() + '/automation-skills?id=' + encodeURIComponent(props.taskId), { method: 'GET', cache: 'no-store' })
          .then((r) => (r.ok === true ? r.json() : null)).then((j) => { if (alive === true) lessonPair[1](j !== null && typeof j === 'object' && j.ok === true ? j.lesson : null) })
          .catch(() => { if (alive === true) lessonPair[1](null) })
        return () => { alive = false }
      }, [props.taskId, runs.length])
      const createSkill = () => {
        lessonErrPair[1]('')
        fetch(kbApiBase() + '/automation-skills', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: props.taskId }) })
          .then((r) => r.json().catch(() => null)).then((j) => {
            if (j !== null && typeof j === 'object' && j.ok === true) lessonPair[1](j.lesson)
            else lessonErrPair[1](kbt('tasks.lesson.err').replace('{why}', () => (j !== null && typeof j === 'object' && typeof j.error === 'string' ? j.error : '?')))
          }).catch(() => lessonErrPair[1](kbt('tasks.lesson.err').replace('{why}', () => '?')))
      }
      const keys = runs.map((run, index) => kbRunKey(run, index, runs))
      const selKey = props.sel !== null && keys.indexOf(props.sel) >= 0 ? props.sel : (keys.length > 0 ? keys[0] : null)
      const selRun = selKey !== null ? runs[keys.indexOf(selKey)] : null
      const selId = selRun !== null ? selRun.sessionId : null
      const selLookup = kbRunLookup(selRun)
      const ids = runs.slice(0, 20).map(kbRunLookup).filter(Boolean)
      const idsKey = ids.join(',')
      // What each run did: five journals per call, so the list fills in as they are read. A run still open is read again next time.
      React.useEffect(() => kbRunsRead(ids, (add) => setSums((prev) => Object.assign({}, prev, add))), [idsKey])
      // The input and output of the steps of the run that is open, asked for that one run only.
      React.useEffect(() => {
        if (selLookup === null || (det[selLookup] !== undefined && det[selLookup] !== 'loading')) return undefined
        let alive = true
        setDet((prev) => Object.assign({}, prev, { [selLookup]: 'loading' }))
        kbRunsFetch([selLookup], true).then((got) => { if (alive === true) setDet((prev) => Object.assign({}, prev, { [selLookup]: got[selLookup] !== undefined ? got[selLookup] : 'none' })) })
        return () => { alive = false }
      }, [selLookup])
      if (runs.length === 0) return h('div', { className: 'kba-sesscroll' }, h('div', { className: 'kba-empty' }, props.emptyText))
      const sumOf = (r) => kbRunSummary(r, sums) ?? null
      const sel = sumOf(selRun)
      const state = kbRunState(selRun, sel)
      const stats = kbRunStats(runs, sums)
      const model = sel !== null && Array.isArray(sel.models) === true && sel.models.length > 0 ? sel.models[0] : null
      const durOf = (s) => kbRunFmtDur(s !== null ? s.durationMs : null)
      const failNote = selRun.status === 'error' && selRun.error !== null ? h('div', { className: 'kbrn-xerr' }, kbRunWhy(selRun.error, kbt)) : null
      const openChat = selId !== null ? h('button', { type: 'button', className: 'kba-btn', onClick: () => props.onOpenChat(selId) }, kbt('tasks.sessions.openchat') + ' ›') : null
      const readNote = sel === null && selId !== null ? h('div', { className: 'kba-hint' }, kbt('tasks.runs.noread')) : null

      // Sessions: the executions on the left; on the right the one that is open: what it says about itself, its graph, an inspector for the
      // card that is chosen, and what it used.
      const g = kbRunGraph(sel, state === 'failed')
      const startLabel = kbt(selId === null ? (state === 'failed' ? 'tasks.runs.attempt' : 'tasks.runs.pending') : 'tasks.runs.started')
      const nodeView = g.nodes.map((n) => {
        if (n.type === 'start') return { kind: 'trg', icon: '▶', title: startLabel, sub: kbRunFmtHm(selRun.at, locale), st: null }
        if (n.type === 'more') return { kind: 'gry', icon: '…', title: kbt('tasks.runs.more').replace('{n}', String(n.n)), sub: kbt('tasks.runs.moresub'), st: null }
        if (n.type === 'final') return { kind: 'gry', icon: '≡', title: kbt('tasks.runs.final'), sub: kbRunFmtDur(n.thinkMs), st: n.ok === false ? 'bad' : 'ok' }
        // What the call stands for (a skill, an app, a teammate of the Agent Team, a plain tool); a host that does not say reads the kind.
        const rt = n.ref !== null && n.ref !== undefined ? n.ref.type : (n.kind === 'skill' ? 'skill' : 'tool')
        const rn = n.ref !== null && n.ref !== undefined ? n.ref.name : n.kind
        return { kind: rt === 'skill' || rt === 'agent' ? 'ai' : (rt === 'app' ? 'conn' : 'act'), rt, rn, icon: rt === 'app' ? String(rn).charAt(0).toUpperCase() : (rt === 'agent' ? '@' : kbRunIcon(n.kind)), title: n.label, sub: kbRunFmtDur((n.thinkMs || 0) + (n.runMs || 0)) + ' · ' + rn, st: n.ok === false ? 'bad' : 'ok' }
      })
      const failedIx = nodeView.findIndex((v) => v.st === 'bad')
      const ix = nodeIdx === undefined ? (failedIx >= 0 ? failedIx : null) : (nodeIdx !== null && nodeIdx < g.nodes.length ? nodeIdx : null)
      const kindName = (v) => (v.rt !== undefined ? kbt('tasks.uses.' + v.rt) : kbt('tasks.flow.kind.' + v.kind))
      // The same canvas as the workflow: a card per step of this run, a wire per hand-over (labelled with what the step handed on).
      const runCards = g.nodes.map((n, i) => { const v = nodeView[i]; return { id: 'n' + i, trg: i === 0, kind: v.kind, icon: v.icon, title: v.title, kindLabel: kindName(v), sub: v.sub, chips: [v.sub], st: v.st, desc: '', cells: [[kbt('tasks.runs.duration'), v.sub.split(' · ')[0]], [kbt('tasks.flow.cell.type'), kindName(v)]] } })
      const runLinks = g.nodes.slice(1).map((n, i) => ({ from: 'n' + i, to: 'n' + (i + 1), label: g.labels[i] !== null && g.labels[i] !== undefined ? kbRunFmtBytes(g.labels[i]) : null, tone: nodeView[i + 1].st === 'bad' ? 'bad' : (nodeView[i].st !== 'bad' && nodeView[i + 1].st === 'ok' ? 'ok' : null) }))
      const graph = h(KbFlowCanvas, { nodes: runCards, links: runLinks, selId: ix === null ? null : 'n' + ix, onSelect: (id) => { const i = Number(String(id).slice(1)); setNodeIdx(ix === i ? null : i); setRaw(false) }, storeKey: 'run.' + String(props.taskId), fitHeight: 480 })
      // The inspector of the card that is chosen: how that step went, what it did, what it got and gave, and what it used.
      const detail = selId !== null && det[selLookup] !== undefined && det[selLookup] !== 'loading' && det[selLookup] !== 'none' ? det[selLookup] : null
      const toolNode = ix !== null && g.nodes[ix] !== undefined && g.nodes[ix].type === 'tool' ? g.nodes[ix] : null
      const exact = detail !== null && Array.isArray(detail.nodes) === true && toolNode !== null ? detail.nodes[ix - 1] : null
      const oneLine = (v) => { const t = String(v).replace(/\s+/g, ' ').trim(); return t.length > 160 ? t.slice(0, 159) + '…' : t }
      const kv = (k, v) => h('div', { key: k, className: 'kbrn-kv' }, h('span', { className: 'kbrn-k' }, k), h('span', { className: 'kbrn-v' }, v))
      const isec = (key, title, body) => h('div', { key, className: 'kbrn-is' }, h('span', { className: 'kbrn-ik' }, title), body)
      const insp = ix === null ? null : (() => {
        const v = nodeView[ix]
        const n = g.nodes[ix]
        const rows = [kv(kbt('tasks.runs.status'), v.st === 'bad' ? h('span', { className: 'kbrn-badge bad' }, kbt('tasks.runs.statusbad')) : (v.st === 'ok' ? h('span', { className: 'kbrn-badge ok' }, kbt('tasks.runs.statusok')) : '—'))]
        if (n.type === 'tool') {
          rows.push(kv(kbt('tasks.runs.duration'), kbt('tasks.runs.think') + ' ' + kbRunFmtDur(n.thinkMs) + ' · ' + kbt('tasks.runs.run') + ' ' + kbRunFmtDur(n.runMs)))
          if (typeof n.outBytes === 'number') rows.push(kv(kbt('tasks.runs.outsize'), kbRunFmtBytes(n.outBytes)))
          if (typeof n.approval === 'string') rows.push(kv(kbt('tasks.journal.approval'), n.approval))
        } else if (n.type === 'final') rows.push(kv(kbt('tasks.runs.think'), kbRunFmtDur(n.thinkMs)))
        else if (n.type === 'start') rows.push(kv(startLabel, kbRunFmtHm(selRun.at, locale)))
        const body = [isec('run', kbt('tasks.runs.thisrun'), rows)]
        if (n.type === 'tool') {
          body.push(isec('did', kbt('tasks.runs.whatdid'), h('p', { className: 'kbrn-p' }, n.label)))
          body.push(isec('io', kbt('tasks.runs.input') + ' · ' + kbt('tasks.runs.output'),
            (selId !== null && det[selLookup] === 'loading') ? h('span', { className: 'kbrn-dim' }, kbt('tasks.runs.reading'))
              : (exact === null || exact === undefined || typeof exact.in !== 'string') ? h('span', { className: 'kbrn-dim' }, kbt('tasks.runs.noio'))
                : h('div', { className: 'kbrn-io' },
                  kv(kbt('tasks.runs.input'), oneLine(exact.in)),
                  kv(kbt('tasks.runs.output'), oneLine(typeof exact.out === 'string' && exact.out.length > 0 ? exact.out : '—')),
                  h('button', { type: 'button', className: 'kbrn-lnk', 'data-kb': 'run-raw', onClick: () => setRaw(raw !== true) }, kbt(raw === true ? 'tasks.runs.hideraw' : 'tasks.runs.showraw')),
                  (raw === true ? h('pre', { className: 'kbrn-pre' }, exact.in + '\n\n' + (typeof exact.out === 'string' ? exact.out : '')) : null))))
          body.push(isec('uses', kbt('tasks.uses.panel'), [kv(kindName(v), v.rn), (model !== null ? kv(kbt('tasks.uses.model'), model.model + (model.provider !== '' ? ' (' + model.provider + ')' : '')) : null)]))
        }
        return h('aside', { className: 'kbrn-insp', 'data-kb': 'run-inspector' },
          h('div', { className: 'kbrn-ih' }, h('span', { className: 'kba-cc cc-' + v.kind }, v.icon), h('div', { className: 'kbrn-it' }, h('b', null, v.title), h('small', null, kindName(v))),
            h('button', { type: 'button', className: 'kba-nc-x', 'aria-label': kbt('tasks.flow.close'), onClick: () => setNodeIdx(null) }, '✕')),
          body)
      })()
      // What the Journal tab used to say, under the run it is about: what it used, the approvals that were asked, and what the runs teach.
      const row = (k, v) => h('div', { key: k, className: 'kbrn-kv' }, h('span', { className: 'kbrn-k' }, k), h('span', { className: 'kbrn-v' }, v))
      const su = sel !== null && sel.uses !== null && typeof sel.uses === 'object' ? sel.uses : null
      const listOf = (items, counted) => items.map((x) => x.name + (counted === true && x.count > 1 ? ' ×' + x.count : '') + (typeof x.model === 'string' && x.model !== '' ? ' · ' + x.model : '')).join(', ')
      const usesRows = su === null ? [] : [['agents', su.agents, false], ['skills', su.skills, true], ['apps', su.apps, true], ['tools', su.tools, true]].filter((x) => Array.isArray(x[1]) === true && x[1].length > 0).map((x) => row(kbt('tasks.uses.' + x[0]), listOf(x[1], x[2])))
      const asked = sel !== null && Array.isArray(sel.approvals) === true ? sel.approvals : []
      const about = h('div', { className: 'kbrn-about', 'data-kb': 'run-about' },
        usesRows.length === 0 ? null : h('div', { className: 'kba-card kbrn-card', 'data-kb': 'run-used' },
          h('span', { className: 'kba-tabver mono' }, kbt('tasks.uses.run')),
          usesRows),
        asked.length === 0 ? null : h('div', { className: 'kba-card kbrn-card' },
          h('span', { className: 'kba-tabver mono' }, kbt('tasks.journal.approvals')),
          asked.map((a, i) => h('div', { key: i, className: 'kbrn-step' }, h('span', { className: 'kba-kdot ' + (a.outcome === 'asked' ? 'wait' : 'ok') }), h('span', { className: 'kbrn-sl' }, h('b', null, a.toolName), h('span', { className: 'dim' }, ' · ' + a.outcome))))))
      // What the runs teach belongs to the automation, not to one run: it stays under the open run whichever way the run is read.
      const lessonCard = (() => {
        const lesson = lessonPair[0]
        if (lesson === undefined || lesson === null || typeof lesson !== 'object') return null
        const made = lesson.skill !== null && lesson.skill !== undefined ? lesson.skill : null
        return h('div', { className: 'kba-card kbrn-card', 'data-kb': 'journal-lesson' },
          h('span', { className: 'kba-tabver mono' }, kbt('tasks.lesson.title')),
          (made !== null
            ? h('div', null, kbt(made.state === 'pending' ? 'tasks.lesson.pending' : (made.how === 'manual' ? 'tasks.lesson.made.manual' : 'tasks.lesson.made.auto')).replace('{skill}', () => made.skill).replace('{n}', String(made.runs)))
            : (lesson.streak >= lesson.stableAfter
              ? h('div', { className: 'kbrn-lesson' },
                h('span', null, kbt('tasks.lesson.stable').replace('{n}', String(lesson.streak))),
                h('button', { type: 'button', className: 'kba-btn pri', 'data-kb': 'lesson-create', onClick: createSkill }, kbt('tasks.lesson.create')),
                h('span', { className: 'dim' }, kbt(lesson.autoSkill === true ? 'tasks.lesson.soon' : 'tasks.lesson.hint')))
              : h('div', null, kbt('tasks.lesson.progress').replace('{k}', String(lesson.streak)).replace('{n}', String(lesson.stableAfter))))),
          (lessonErrPair[0] !== '' ? h('div', { className: 'kbrn-badtxt' }, lessonErrPair[0]) : null))
      })()
      // The list of executions: a dot, the date, how it ended. The newest eight; the rest are one press away, and the chosen run is always shown.
      const idxShown = runs.map((r, i) => i).filter((i) => moreRuns === true || i < 8 || keys[i] === selKey)
      const listCol = h('div', { className: 'kbrn-runs', 'data-kb': 'runs-list' },
        idxShown.map((i) => { const r = runs[i]; const s = sumOf(r); const st = kbRunState(r, s); return h('button', { key: keys[i], type: 'button', 'data-kb': 'run-row', className: 'kbrn-run' + (keys[i] === selKey ? ' on' : ''), onClick: () => { props.onSelect(keys[i]); setNodeIdx(undefined); setRaw(false) } },
          h('span', { className: 'kbrn-ra' }, h('i', { className: 'kbrn-dot ' + (st === 'failed' ? 'bad' : (st === 'completed' ? 'ok' : 'idle')) }), kbRunFmtDT(r.at, locale)),
          h('span', { className: 'kbrn-rb' + (st === 'failed' ? ' bad' : '') }, kbRunStateText(st, durOf(s), r) + (s !== null ? ' · ' + kbt('tasks.runs.tools').replace('{n}', String(s.toolCalls)) : ''))) }),
        idxShown.length < runs.length ? h('button', { type: 'button', className: 'kbrn-run kbrn-more', 'data-kb': 'runs-all', onClick: () => setMoreRuns(true) }, '… ' + kbt('tasks.runs.moreruns').replace('{n}', String(runs.length - idxShown.length))) : null)
      // The open run, in a line or two: when, how it ended, who ran (the model and why), how long, how many calls, whether anything asked.
      const meta = h('div', { className: 'kbrn-meta' },
        (model !== null ? h('span', { key: 'm' }, kbt('tasks.runs.ranwith') + ' ', h('b', { className: 'kbrn-mono' }, model.model), (model.provider !== '' ? ' · ' + model.provider : ''), ' · ' + kbt('tasks.journal.why').toLowerCase() + ': ' + (sel.selected === true ? kbt('tasks.journal.why.set') : kbt('tasks.journal.why.default'))) : null),
        (sel !== null ? h('span', { key: 'd' }, kbt('tasks.runs.duration') + ' ' + durOf(sel) + ' · ' + kbt('tasks.runs.tools').replace('{n}', String(sel.toolCalls))) : null),
        (sel !== null ? h('span', { key: 'a' }, asked.length === 0 ? kbt('tasks.runs.noapproval') : kbt('tasks.runs.approvalsn').replace('{n}', String(asked.length))) : null))
      const badge = h('span', { className: 'kbrn-badge ' + (state === 'failed' ? 'bad' : (state === 'completed' ? 'ok' : 'idle')) }, kbRunStateText(state, durOf(sel), selRun))
      const stage = h('div', { className: 'kbrn-stage' + (insp !== null ? ' insp' : '') }, h('div', { className: 'kbrn-main' }, graph, about), insp)
      // The run is read as the chat's Journal (Story, Flow); « Advanced » is this pane's own view of it (who ran, the graph, the inspector, the cards).
      // A run with no chat, or a host where the Journal did not start, keeps that view as it was.
      const asJournal = selId !== null && kbJournalShell !== null && !selRun.shared
      return h('div', { className: 'kba-sesscroll', 'data-kb': 'runs-sessions' },
        h('div', { className: 'kbrn-strip', 'data-kb': 'runs-strip' }, [[kbt('tasks.runs.stat.runs'), String(stats.runs), false], [kbt('tasks.runs.stat.failed'), String(stats.failed), stats.failed > 0], [kbt('tasks.runs.stat.median'), kbRunFmtDur(stats.median), false], [kbt('tasks.runs.stat.slowest'), kbRunFmtDur(stats.slowest), false]].map((x, k) => h('span', { key: k, className: x[2] === true ? 'bad' : '' }, x[0] + ' ', h('b', null, x[1])))),
        h('div', { className: 'kbrn-sess' }, listCol,
          h('div', { className: 'kbrn-xp' },
            h('div', { className: 'kbrn-xph' }, h('div', { className: 'kbrn-xpt' }, h('h3', null, kbRunFmtDT(selRun.at, locale), badge), kbRevisionLabel(selRun.revision), asJournal ? null : meta), openChat),
            failNote, readNote,
            asJournal ? h(kbJournalShell, { key: selId, sessionId: selId, embedded: true, classic: h(React.Fragment, null, meta, stage) }) : stage,
            lessonCard)),
        h('div', { className: 'kba-hint' }, kbt('tasks.runs.hint')))
    }
    // ── Discover: ready-made starting points (the pure part is the KB-AUTOTPL block at the top of this file)
    // Compact cards in the grid; the cover is drawn only on the page of one template. Nothing here runs an automation: « Import » opens a
    // NEW chat where the automation-creator skill asks the questions of the template (kbTplChatText), the way « Create » does.
    const kbTplPick = (p) => kbe(p[0], p[1])
    const kbTplCat = (id) => KB_TPL_CATS.filter((c) => c.id === id)[0] || KB_TPL_CATS[0]
    const kbTplIconTile = (tpl) => h('span', { className: 'kbtd-ico', style: { '--kbtd-c': kbTplCat(tpl.cat).color } }, Icon(tpl.icon, 20))
    // The logos are the connectors catalogue's own (the Connections page's): one GET of what the host already serves, kept for the session. Without it
    // (the connectors plugin is off, the host answers nothing) every app keeps its initial in a round tile.
    let kbTplLogoCache = null
    let kbTplLogoPending = null
    const kbTplLogosLoad = () => {
      if (kbTplLogoCache !== null) return Promise.resolve(kbTplLogoCache)
      if (kbTplLogoPending === null) {
        kbTplLogoPending = fetch(kbApiBase() + '/composio/catalog', { method: 'GET' })
          .then((r) => (r.ok === true ? r.json() : []))
          .then((list) => { kbTplLogoCache = kbTplLogos(list); return kbTplLogoCache })
          .catch(() => { kbTplLogoPending = null; return {} })
      }
      return kbTplLogoPending
    }
    // The logos of the connectors catalogue, once the page has asked for them (the same ones the templates show).
    const kbUseAppLogos = () => {
      const pair = React.useState(kbTplLogoCache)
      React.useEffect(() => { let alive = true; kbTplLogosLoad().then((l) => { if (alive === true) pair[1](l) }); return () => { alive = false } }, [])
      return pair[0]
    }
    const kbTplApp = (name, logos) => {
      const svg = logos !== null && logos !== undefined && typeof logos === 'object' ? logos[kbTplSlug(name)] : undefined
      return typeof svg === 'string'
        ? h('span', { key: name, className: 'kbtd-app logo', title: name, dangerouslySetInnerHTML: { __html: svg } })
        : h('span', { key: name, className: 'kbtd-app', title: name }, String(name).charAt(0))
    }
    // The cover of a template, drawn in code (two inks on paper, halftone dots, a misregistered glyph): the repository holds no images.
    const kbTplCover = (tpl) => {
      const cat = kbTplCat(tpl.cat)
      const inkB = { social: '#e0457b', prospecting: '#f2c230', support: '#2a6fdb' }[tpl.cat] || '#2a6fdb'
      const n = tpl.id.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7)
      const x1 = 470 + (n % 90)
      const r1 = 118 + (n % 26)
      const rot = -12 + (n % 24)
      const pid = 'kbtd-dots-' + tpl.id
      return h('svg', { viewBox: '0 0 800 230', preserveAspectRatio: 'xMidYMid slice', className: 'kbtd-cover-svg', 'aria-hidden': 'true', focusable: 'false' },
        h('defs', null, h('pattern', { id: pid, width: 11, height: 11, patternUnits: 'userSpaceOnUse' }, h('circle', { cx: 5.5, cy: 5.5, r: 2.4, fill: '#241f1a' }))),
        h('rect', { width: 800, height: 230, fill: '#f3ecdd' }),
        h('rect', { x: 0, y: 0, width: 800, height: 230, fill: 'url(#' + pid + ')', opacity: 0.08 }),
        h('circle', { cx: x1, cy: 118, r: r1, fill: cat.color, style: { mixBlendMode: 'multiply' } }),
        h('rect', { x: x1 - 150, y: 42, width: 250, height: 150, rx: 26, fill: inkB, transform: 'rotate(' + rot + ' ' + x1 + ' 118)', style: { mixBlendMode: 'multiply' } }),
        h('circle', { cx: x1 + 70, cy: 150, r: 70, fill: 'url(#' + pid + ')', opacity: 0.55 }),
        h('g', { transform: 'translate(' + (x1 - 52) + ' 66) scale(4.4)', color: '#241f1a', opacity: 0.9 }, tpl.icon !== undefined && LUCIDE[tpl.icon] !== undefined ? LUCIDE[tpl.icon].map((d, i) => (d.charCodeAt(0) === 126 ? h('path', { key: i, d: d.slice(1), fill: '#241f1a', fillOpacity: 0.14, stroke: 'none' }) : h('path', { key: i, d: d, fill: 'none', stroke: '#241f1a', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))) : null))
    }
    const KbDiscover = (props) => {
      const catPair = React.useState('all')
      const selPair = React.useState(null)
      const qPair = React.useState('')
      const cat = catPair[0]
      const sel = selPair[0]
      const q = qPair[0]
      const T = kbTplPick
      const logoPair = React.useState(kbTplLogoCache)
      const logos = logoPair[0]
      React.useEffect(() => {
        let alive = true
        if (kbTplLogoCache === null) kbTplLogosLoad().then((m) => { if (alive === true) logoPair[1](m) })
        return () => { alive = false }
      }, [])
      const tpl = sel !== null ? KB_TPLS.filter((x) => x.id === sel)[0] || null : null
      if (tpl !== null) {
        const c = kbTplCat(tpl.cat)
        return h('div', { className: 'kbtd kbtd-detail', 'data-kb': 'tpl-detail' },
          h('div', { className: 'kba-subhead' },
            h('button', { type: 'button', className: 'kba-crumb', 'data-kb': 'tpl-back', onClick: () => selPair[1](null) }, kbt('tasks.tab.discover')),
            h('span', null, '/'),
            h('span', { style: { color: 'var(--dsw-alias-label-primary)' } }, T(tpl.title))),
          h('div', { className: 'kbtd-cover' }, kbTplCover(tpl), h('span', { className: 'kbtd-ctag' }, T(c.title))),
          h('div', { className: 'kbtd-dhead' },
            kbTplIconTile(tpl),
            h('div', { className: 'kbtd-dtitle' }, h('h1', null, T(tpl.title)), h('p', null, T(tpl.desc))),
            h('button', { type: 'button', className: 'kb8-primary kba-new-btn', 'data-kb': 'tpl-use', onClick: () => props.onUse(tpl) }, kbt('tasks.tpl.use'))),
          h('div', { className: 'kbtd-meta' },
            h('span', { className: 'kbtd-cm' }, Icon('clock', 12), h('span', null, T(tpl.cadence))),
            h('span', { className: 'kbtd-tgs' }, tpl.tags.map((x, i) => h('span', { key: i, className: 'kbtd-tg' }, T(x))))),
          (tpl.apps.length > 0 ? h('section', { className: 'kba-card kbtd-sec kbtd-integ', 'data-kb': 'tpl-apps' },
            h('span', { className: 'kba-tabver mono' }, kbt('tasks.tpl.sec.apps')),
            h('div', { className: 'kbtd-appchips' }, tpl.apps.map((a) => h('span', { key: a, className: 'kbtd-appchip' }, kbTplApp(a, logos), h('span', null, a))))) : null),
          h('div', { className: 'kbtd-grid' },
            h('section', { className: 'kba-card kbtd-sec' },
              h('span', { className: 'kba-tabver mono' }, kbt('tasks.tpl.sec.steps')),
              tpl.steps.map((s, i) => h('div', { key: i, className: 'kbtd-step' },
                h('span', { className: 'kba-cc cc-' + kbTplStepKind(s) }, String(i + 1)),
                h('span', { className: 'kbtd-st' }, T(s[1])),
                h('span', { className: 'kbtd-sk' }, kbt('tasks.tpl.kind.' + kbTplStepKind(s)))))),
            h('section', { className: 'kba-card kbtd-sec' },
              h('span', { className: 'kba-tabver mono' }, kbt('tasks.tpl.sec.ask')),
              tpl.ask.map((x, i) => h('div', { key: i, className: 'kbtd-q' }, h('b', null, String(i + 1) + '. ' + T(x.q)), h('span', { className: 'kbtd-qo' }, x.o.map((o) => T(o)).join(' · '))))),
            h('section', { className: 'kba-card kbtd-sec' },
              h('span', { className: 'kba-tabver mono' }, kbt('tasks.tpl.sec.needs')),
              h('ul', { className: 'kbtd-ul' }, tpl.needs.map((n, i) => h('li', { key: i }, T(n))))),
            h('section', { className: 'kba-card kbtd-sec' },
              h('span', { className: 'kba-tabver mono' }, kbt('tasks.tpl.sec.guard')),
              h('ul', { className: 'kbtd-ul' }, tpl.guard.map((g, i) => h('li', { key: i }, T(g)))))),
          h('div', { className: 'kba-hint' }, kbt('tasks.tpl.note')))
      }
      const shown = kbTplFilter(KB_TPLS, cat, q, T)
      return h('div', { className: 'kbtd', 'data-kb': 'tpl-discover' },
        h('section', { className: 'kbtd-how', 'aria-label': kbt('tasks.tpl.how.title') },
          h('b', null, kbt('tasks.tpl.how.title')),
          [1, 2, 3].map((i) => h('span', { key: i, className: 'kbtd-hs' }, h('span', { className: 'kbtd-hn' }, String(i)), kbt('tasks.tpl.how.' + i)))),
        h('div', { className: 'kbtd-bar' },
          h('span', { className: 'kbtd-chips' },
            [{ id: 'all', title: [kbt('tasks.filter.all'), kbt('tasks.filter.all')] }].concat(KB_TPL_CATS).map((c) => h('button', { key: c.id, type: 'button', className: 'kbtd-chip' + (cat === c.id ? ' on' : ''), 'data-kb': 'tpl-cat-' + c.id, 'aria-pressed': cat === c.id ? 'true' : 'false', onClick: () => catPair[1](c.id) }, c.id === 'all' ? c.title[0] : T(c.title)))),
          h('input', { className: 'kbtd-search', type: 'search', 'aria-label': kbt('tasks.tpl.search'), placeholder: kbt('tasks.tpl.search'), value: q, onChange: (e) => qPair[1](e.target === null || e.target === undefined ? '' : e.target.value) })),
        (shown.length === 0
          ? h('div', { className: 'kba-card' }, h('div', { className: 'kba-empty' }, kbt('tasks.tpl.empty')))
          : h('div', { className: 'kbtd-gridcards' }, shown.map((t) => h('article', {
            key: t.id, className: 'kbtd-card', tabIndex: 0, role: 'button', 'data-kb': 'tpl-card', 'data-tpl': t.id, 'aria-label': T(t.title),
            onClick: () => selPair[1](t.id),
            onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selPair[1](t.id) } },
          },
            h('div', { className: 'kbtd-ch' }, kbTplIconTile(t), h('h3', null, T(t.title)),
              h('button', { type: 'button', className: 'kba-btn kbtd-imp', 'data-kb': 'tpl-import', onClick: (e) => { e.stopPropagation(); props.onUse(t) } }, kbt('tasks.tpl.import'))),
            h('p', { className: 'kbtd-cd' }, T(t.desc)),
            h('div', { className: 'kbtd-cm' }, Icon('clock', 12), h('span', null, T(t.cadence))),
            h('div', { className: 'kbtd-cf' },
              h('span', { className: 'kbtd-tgs' }, h('span', { className: 'kbtd-tg' }, T(t.tags[0])), (t.tags.length > 1 ? h('span', { className: 'kbtd-tg' }, '+' + (t.tags.length - 1)) : null)),
              h('span', { className: 'kbtd-apps' }, t.apps.map((a) => kbTplApp(a, logos)))))))))
    }
    // ── Cards: one card per automation, with what its runs say (the pure part is in the KB-AUTORUNS block)
    // Last run, success, runs, duration and tools are read from the history and from the journal of the NEWEST run of each automation (one
    // journal per card). There is no token or budget figure: the journals hold no token count and nothing here spends money.
    const KbAutoCards = (props) => {
      const locale = kbBoardLocale()
      const sumPair = React.useState(() => { const o = {}; kbRunsCache.forEach((v, k) => { o[k] = v }); return o })
      const sums = sumPair[0]
      const [requested, setPage] = React.useState(1)
      const { tasks, page, pages } = kbAutoCardPage(props.tasks, requested)
      React.useEffect(() => { if (requested !== page) setPage(page) }, [requested, page])
      const lastIds = tasks.map((t) => { const r = kbRunsOf(t.history)[0]; return kbRunLookup(r) }).filter((x) => x !== null)
      const idsKey = lastIds.join(',')
      React.useEffect(() => kbRunsRead(lastIds, (add) => sumPair[1]((prev) => Object.assign({}, prev, add))), [idsKey])
      const now = Date.now()
      const runIds = (KB_MENU_STATE.get('tasks') !== null && Array.isArray(KB_MENU_STATE.get('tasks').ids) === true) ? KB_MENU_STATE.get('tasks').ids : []
      return h('div', { className: 'kbcc', 'data-kb': 'cards-view' },
        pages > 1 ? h('div', { className: 'kbcc-pages', 'data-kb': 'card-pages' },
          h('button', { type: 'button', className: 'kba-btn', disabled: page === 1, onClick: () => setPage(page - 1) }, kbt('tasks.flow.prev')),
          h('span', { role: 'status' }, page + ' / ' + pages),
          h('button', { type: 'button', className: 'kba-btn', disabled: page === pages, onClick: () => setPage(page + 1) }, kbt('tasks.flow.next'))) : null,
        h('div', { className: 'kbcc-grid' }, tasks.map((t) => {
          const f = kbRunCardFigures(t.history, sums)
          const attn = f.lastState === 'failed'
          const weight = kbLdRowWeight(props.load, t, runIds.indexOf(t.id) >= 0, now)
          const fig = (k, v, bad) => h('div', { key: k, className: 'kbcc-fig' + (bad === true ? ' bad' : '') }, h('span', { className: 'kbcc-fk' }, kbt('tasks.cards.' + k)), h('span', { className: 'kbcc-fv' }, v))
          return h('article', { key: t.id, className: 'kbcc-card' + (attn ? ' attn' : '') + (t.active === false ? ' off' : ''), tabIndex: 0, role: 'button', 'data-kb': 'auto-card', 'data-id': t.id, 'aria-label': t.name || t.id,
            onClick: () => props.onOpen(t.id), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onOpen(t.id) } } },
            h('div', { className: 'kbcc-head' },
              h('span', { className: 'kba-trigger-icon' }, Icon('zap', 14)),
              h('div', { className: 'kbcc-title' }, h('b', null, t.name || t.id), h('span', null, kbScheduleLabel(t, true) + ' · ' + (t.approvals === 'auto' ? kbt('tasks.auto') : kbt('tasks.ask')))),
              h('span', { role: 'switch', 'aria-checked': t.active !== false ? 'true' : 'false', 'aria-label': kbt('tasks.toggle.aria'), 'data-kb': 'card-toggle', className: 'kba-toggle' + (t.active !== false ? ' on' : ''), tabIndex: 0,
                onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (kbGateToggleIntent(kbGateOf(t), t) === 'review') props.onGateReview(t); else props.onToggle(t) } },
                onClick: (e) => { e.stopPropagation(); if (kbGateToggleIntent(kbGateOf(t), t) === 'review') props.onGateReview(t); else props.onToggle(t) } }, h('span', { className: 'kba-toggle-knob' }))),
            (attn || t.active === false || kbGateBadge(kbGateOf(t)) !== '' || kbGateCountChip(kbGateOf(t)) !== null ? h('div', { className: 'kbcc-badges' }, attn ? h('span', { className: 'kbcc-badge warn' }, kbt('tasks.cards.toreview')) : null, h(KbGateBadge, { gate: kbGateOf(t), hidden: t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' }), h(KbGateCount, { gate: kbGateOf(t), hidden: t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' }), t.active === false ? h('span', { className: 'kbcc-badge' }, kbOnceDone(t) === true ? kbe('Done') : kbt('tasks.cards.paused')) : null) : null),
            weight !== null ? kbLdBlock(weight, kbt('tasks.board.chip.running')) : null,
            h('div', { className: 'kbcc-figs' },
              fig('last', f.lastMs !== null ? (kbRunAgo(f.lastMs, now, locale) || kbWhenOf(f.lastAt)) : kbt('tasks.cards.never')),
              fig('success', f.success === null ? '—' : f.success + ' % (' + f.decided + '/' + f.runs + ')', f.success !== null && f.success < 70),
              fig('runs', String(f.runs)),
              fig('duration', kbRunFmtDur(f.lastDurationMs))),
            h('div', { className: 'kbcc-tools' }, h('span', { className: 'kbcc-fk' }, kbt('tasks.cards.tools')),
              (f.tools.length === 0
                ? h('span', { className: 'dim' }, '—')
                : h('span', { className: 'kbcc-tl' }, f.tools.slice(0, 4).map((k) => h('span', { key: k, className: 'kbcc-tool', title: k }, h('i', null, kbRunIcon(k)), k)), f.tools.length > 4 ? h('span', { className: 'kbcc-tool' }, '+' + (f.tools.length - 4)) : null))))
        })),
        h('div', { className: 'kba-hint' }, kbt('tasks.cards.hint')))
    }
    // <kbgate-ui>
    // The visible half of the certification gate (pillar A) and of the initiative queue (pillar B), on the Automations page.
    // Three components, pure over their props: they draw what the host sent in `task.gate` — the checks, the proof of a trial, the
    // recorded approval — and every gesture is a callback the page passes. Nothing here calls the host, reads storage, opens a
    // window or sets a timer, and nothing fires on mount: the only way to an approval is the person's click on `gate-approve`,
    // which the page turns into ONE body carrying the record's own revision. The labels are `kbt` keys, whole: a badge key is
    // handed over complete by `kbGateBadge` and never assembled from a prefix.
    const KB_GATE_ST_KEY = {
      draft: 'tasks.gate.st.draft', 'static-failed': 'tasks.gate.st.static-failed', 'static-passed': 'tasks.gate.st.static-passed',
      'trial-done': 'tasks.gate.st.trial-done', 'awaiting-approval': 'tasks.gate.st.awaiting-approval', approved: 'tasks.gate.st.approved',
      refused: 'tasks.gate.st.refused', activated: 'tasks.gate.st.activated', unknown: 'tasks.gate.st.unknown',
    }
    const KB_GATE_HINT_KEY = {
      'static-failed': 'tasks.gate.hint.static-failed', 'awaiting-approval': 'tasks.gate.hint.awaiting-approval',
      approved: 'tasks.gate.hint.approved', refused: 'tasks.gate.hint.refused', unknown: 'tasks.gate.hint.unknown',
    }
    const KB_GATE_STEP_KEY = { review: 'tasks.gate.review', approve: 'tasks.gate.approve', activate: 'tasks.gate.st.activated' }
    const KB_GATE_SEV_KEY = { blocker: 'tasks.gate.severity.blocker', warn: 'tasks.gate.severity.warn', info: 'tasks.gate.severity.info' }
    const KB_GATE_ERR_KEY = {
      'unknown-action': 'tasks.gate.err.unknown-action', approval: 'tasks.gate.err.approval', 'not-found': 'tasks.gate.err.not-found',
      signin: 'tasks.gate.err.signin', phone: 'tasks.gate.err.phone', other: 'tasks.gate.err.other',
    }
    const KB_INIT_RISK_KEY = { low: 'tasks.init.risk.low', medium: 'tasks.init.risk.medium', high: 'tasks.init.risk.high' }
    const KB_INIT_REV_KEY = { trivial: 'tasks.init.rev.trivial', easy: 'tasks.init.rev.easy', hard: 'tasks.init.rev.hard' }
    const KB_INIT_STATUS_KEY = { proposed: 'tasks.init.status.proposed', asked: 'tasks.init.status.asked', added: 'tasks.init.status.added', dropped: 'tasks.init.status.dropped' }
    const KB_PROOF_ACCESS_KEY = { read: 'tasks.proof.access.read', write: 'tasks.proof.access.write' }
    const KB_PROOF_OUTCOME_KEY = { ok: 'tasks.proof.outcome.ok', error: 'tasks.proof.outcome.failed', 'refused-as-write': 'tasks.proof.outcome.refused' }

    /** The badge of a row or of a card, or nothing: the full key comes from `kbGateBadge`, this draws it and nothing else. */
    // The count chip beside the status badge: « 2 to fix » / « 1 warning » (kbGateCountChip).
    const KbGateCount = (props) => {
      const chip = props.hidden === true ? null : kbGateCountChip(props.gate)
      if (chip === null) return null
      return h('span', { className: 'kbgate-badge ' + chip.tone, 'data-kb': 'gate-summary', 'data-kb-i18n': chip.key, 'data-tone': chip.tone }, kbt(chip.key).replace('{n}', () => String(chip.n)))
    }
    const KbGateBadge = (props) => {
      const key = kbGateBadge(props.gate)
      if (key === '' || props.hidden === true) return null
      const tone = kbGateTone(kbGatePlain(props.gate) === true ? props.gate.status : 'unknown')
      return h('span', { className: 'kbgate-badge ' + tone, 'data-kb': 'gate-badge', 'data-kb-i18n': key, 'data-tone': tone }, kbt(key))
    }

    /** The proof of a trial: what was called, what was refused, and whether anything left the machine. Text only, bounded. */
    const KbProofBlock = (props) => {
      const p = props.proof
      const running = props.running === true
      const state = p.present !== true ? 'none' : (running === true || p.outcome.state === 'open' ? 'running' : 'done')
      const sideKey = p.sideEffectFree === true ? 'tasks.proof.sideeffect.ok' : (p.sideEffectFree === false ? 'tasks.proof.sideeffect.bad' : 'tasks.proof.sideeffect.unknown')
      const trialFailed = p.present === true && p.outcome.state === 'failed'
      // « Nothing left the machine » stays true of a trial that never got to act, but it is not good news next to a failure: no green.
      const sideTone = p.sideEffectFree === true ? (trialFailed === true ? 'idle' : 'ok') : (p.sideEffectFree === false ? 'bad' : 'idle')
      const row = (key, value) => h('div', { key: key, className: 'kbgate-prow' }, h('span', { className: 'kbgate-plab' }, value))
      return h('div', { className: 'kbgate-proof', 'data-kb': 'gate-proof', 'data-state': state, 'data-sideeffect': p.sideEffectFree === true ? 'true' : (p.sideEffectFree === false ? 'false' : 'unknown') },
        h('div', { className: 'kbgate-proof-h' },
          h('span', { className: 'kbgate-sub-t', 'data-kb-i18n': 'tasks.proof.title' }, kbt('tasks.proof.title')),
          (p.durationMs !== null ? h('span', { className: 'kbgate-dim' }, kbt('tasks.proof.duration').replace('{d}', () => kbRunFmtDur(p.durationMs))) : null)),
        (trialFailed === true ? h('p', { className: 'kbgate-fail', role: 'alert', 'data-kb': 'gate-proof-failed' }, (kbProofReason(p.outcome.message) !== '' ? kbt('tasks.proof.failed').replace('{why}', () => kbProofReason(p.outcome.message)) : kbt('tasks.proof.failed.plain'))) : null),
        h('span', { className: 'kbgate-side ' + sideTone, 'data-kb-i18n': sideKey }, kbt(sideKey)),
        h('div', { className: 'kbgate-sub' }, h('span', { 'data-kb-i18n': 'tasks.proof.tools.title' }, kbt('tasks.proof.tools.title'))),
        (p.toolRows.length === 0
          ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.proof.tools.none' }, kbt('tasks.proof.tools.none'))
          : h('div', { className: 'kbgate-tools' }, p.toolRows.map((r, i) => h('div', { key: i, className: 'kbgate-tool', 'data-kb': 'gate-proof-tool', 'data-access': r.access, 'data-outcome': r.outcome },
            h('span', { className: 'kbgate-tool-n', title: r.toolName }, r.toolName),
            h('span', { className: 'kbgate-chip' }, kbt(KB_PROOF_ACCESS_KEY[r.access])),
            h('span', { className: 'kbgate-chip ' + (r.outcome === 'ok' ? 'ok' : (r.outcome === 'refused-as-write' ? 'warn' : 'bad')) }, kbt(KB_PROOF_OUTCOME_KEY[r.outcome])))))),
        (p.refused > 0 ? h('span', { className: 'kbgate-dim' }, kbt('tasks.proof.refused').replace('{n}', () => String(p.refused))) : null),
        h('div', { className: 'kbgate-sub' }, h('span', { 'data-kb-i18n': 'tasks.proof.effects.title' }, kbt('tasks.proof.effects.title'))),
        (p.effects.length === 0
          ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.proof.effects.none' }, kbt('tasks.proof.effects.none'))
          : h('ul', { className: 'kbgate-list' }, p.effects.map((e, i) => h('li', { key: i }, h('span', null, e), null)))),
        (p.effectsHidden > 0 ? h('span', { className: 'kbgate-dim' }, kbt('tasks.proof.effects.more').replace('{n}', () => String(p.effectsHidden))) : null),
        (p.errors.length === 0 ? null : h('div', { className: 'kbgate-sub' }, h('span', { 'data-kb-i18n': 'tasks.proof.errors.title' }, kbt('tasks.proof.errors.title')))),
        (p.errors.length === 0
          ? null
          : h('ul', { className: 'kbgate-list' }, p.errors.map((e, i) => h('li', { key: i }, h('span', null, (e.where !== '' ? e.where + ' · ' : '') + kbProofReason(e.message)), null)))),
        (p.errorsHidden > 0 ? h('span', { className: 'kbgate-dim' }, kbt('tasks.proof.errors.more').replace('{n}', () => String(p.errorsHidden))) : null))
    }

    /** The gate panel of one automation: collapsed strip (status, ladder, next step) and the full evidence on demand. */
    const KbGatePanel = (props) => {
      const g = props.gate
      const open = props.open === true
      const phase = typeof props.phase === 'string' ? props.phase : null
      const busy = phase !== null
      const running = props.running === true
      const cloud = props.cloud === true
      const locked = cloud === true || g.known !== true
      const proof = kbProofOf(g)
      // A trial that did not finish keeps the rung `trial-done` on the record (it is not clean, so nothing climbs), but the chip must not read as a good result.
      const trialFailed = g.status === 'trial-done' && proof.present === true && proof.outcome.state === 'failed'
      const statusKey = trialFailed === true ? 'tasks.gate.st.trial-failed' : KB_GATE_ST_KEY[g.status]
      const statusTone = trialFailed === true ? 'bad' : kbGateTone(g.status)
      const steps = kbGateSteps(g)
      const findings = kbGateFindings(g)
      const hintKey = KB_GATE_HINT_KEY[g.status] !== undefined ? KB_GATE_HINT_KEY[g.status] : ''
      // A verdict must not change under an approval nobody re-took: the checks are offered before a decision, never after it.
      const checkable = g.status === 'draft' || g.status === 'static-failed' || g.status === 'static-passed' || g.status === 'refused'
      // The phase the page passes is the action being called ('gate-check', 'trial-start', 'approve', 'toggle').
      const checkLabel = phase === 'gate-check' ? 'tasks.gate.checking' : 'tasks.gate.check'
      const btn = (kb, label, disabled, onClick, pri) => h('button', { type: 'button', className: 'kba-btn kbgate-btn' + (pri === true ? ' pri' : ''), 'data-kb': kb, disabled: disabled === true, onClick: onClick }, label)
      return h('div', { className: 'kbgate-header-block kbgate', 'data-kb': 'gate-panel', 'data-open': open === true ? 'true' : 'false', 'data-status': g.status, 'data-known': g.known === true ? 'true' : 'false', role: 'region', 'aria-label': kbt('tasks.gate.panel.title') },
        h('div', { className: 'kbgate-head' },
          h('span', { className: 'kbgate-title', 'data-kb-i18n': 'tasks.gate.panel.title' }, kbt('tasks.gate.panel.title')),
          h('span', { className: 'kbgate-status ' + statusTone, 'data-kb-i18n': statusKey }, kbt(statusKey)),
          (findings.blockers > 0 ? h('span', { className: 'kbgate-chip bad', title: kbt('tasks.gate.severity.blocker') }, String(findings.blockers)) : null),
          h('span', { className: 'kbgate-ladder' }, steps.steps.map((s) => h('button', {
            key: s.id, type: 'button', className: 'kbgate-step' + (s.done === true ? ' done' : '') + (s.blocked === true ? ' blocked' : ''),
            'data-kb': 'gate-step-' + s.id, 'aria-current': steps.next === s.id ? 'step' : undefined, disabled: locked === true,
            onClick: () => props.onOpen(true),
          }, kbt(KB_GATE_STEP_KEY[s.id])))),
          btn(open === true ? 'gate-collapse' : 'gate-review', kbt(open === true ? 'tasks.gate.collapse' : 'tasks.gate.review'), locked === true, () => props.onOpen(open !== true), false)),
        // A host that does not check says it once, in the line below: the « unknown » hint would repeat it.
        (hintKey === '' || (locked === true && g.known !== true) ? null : h('p', { className: 'kbgate-hint', 'data-kb-i18n': hintKey }, kbt(hintKey))),
        (locked === true ? h('p', { className: 'kbgate-warn', 'data-kb-i18n': 'tasks.gate.unavailable' }, kbt('tasks.gate.unavailable')) : null),
        (open !== true || locked === true ? null : h('div', { className: 'kbgate-body' },
          h('p', { className: 'kbgate-intro', 'data-kb-i18n': 'tasks.gate.panel.intro' }, kbt('tasks.gate.panel.intro')),
          (g.updatedAt === null
            ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.gate.checked.never' }, kbt('tasks.gate.checked.never'))
            : h('span', { className: 'kbgate-dim' }, kbt('tasks.gate.checked.at').replace('{when}', () => kbRunFmtDT(g.updatedAt, kbBoardLocale(), false)))),
          h('div', { className: 'kbgate-acts' },
            (checkable === true ? btn('gate-check', kbt(checkLabel), busy === true, () => props.onCheck(), false) : null),
            btn('gate-refuse', kbt('tasks.gate.refuse'), kbGateCanRefuse(g) !== true || busy === true, () => props.onRefuse(), false),
            btn('gate-approve', kbt('tasks.gate.approve'), kbGateCanApprove(g) !== true || busy === true, () => props.onApprove(), true),
            // « Switch on » is greyed until the host's own condition holds (a granted approval on an approved record): the
            // same click as the switch, never a way around it. Not drawn on an automation that is already on.
            (kbGatePlain(props.task) === true && props.task.active === false && typeof props.onActivate === 'function'
              ? btn('gate-activate', kbt('tasks.gate.activate'), kbGateCanActivate(g) !== true || busy === true, () => props.onActivate(), true)
              : null),
            h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.gate.approve.hint' }, kbt('tasks.gate.approve.hint'))),
          h('div', { className: 'kbgate-sub' }, h('span', { 'data-kb-i18n': 'tasks.gate.findings.title' }, kbt('tasks.gate.findings.title'))),
          (findings.rows.length === 0
            ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.gate.findings.none' }, kbt('tasks.gate.findings.none'))
            : h('ul', { className: 'kbgate-findings' }, findings.rows.map((f, i) => h('li', { key: i, className: 'kbgate-finding ' + f.severity, 'data-kb': 'gate-finding', 'data-severity': f.severity },
              h('span', { className: 'kbgate-sev', 'data-kb-i18n': KB_GATE_SEV_KEY[f.severity] }, kbt(KB_GATE_SEV_KEY[f.severity])),
              h('span', { className: 'kbgate-fmsg', title: f.message }, f.message),
              (f.field !== '' ? h('code', { className: 'kbgate-field' }, f.field) : null))))),
          (findings.hidden > 0 ? h('span', { className: 'kbgate-dim', 'data-kb': 'gate-findings-more' }, kbt('tasks.gate.findings.more').replace('{n}', () => String(findings.hidden))) : null),
          h('div', { className: 'kbgate-trial' },
            h('span', { className: 'kbgate-sub-t', 'data-kb-i18n': 'tasks.gate.trial.title' }, kbt('tasks.gate.trial.title')),
            (g.verdict !== 'pass'
              ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.gate.trial.blocked' }, kbt('tasks.gate.trial.blocked'))
              : (running === true
                ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.gate.trial.running' }, kbt('tasks.gate.trial.running'))
                : btn('gate-trial-start', kbt(proof.present === true ? 'tasks.gate.trial.done' : 'tasks.gate.trial.start'), busy === true, () => props.onTrial(), false))),
            h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.gate.trial.supervised' }, kbt('tasks.gate.trial.supervised'))),
          h(KbProofBlock, { proof: proof, running: running }))))
    }

    /** The initiative queue: at most three cards, each a draft with its proof; a card never creates or switches anything on. */
    const KbInitiativeCards = (props) => {
      const view = props.view
      const expanded = props.expanded === true
      const shown = expanded === true ? view.items : view.items.slice(0, KB_INIT_VISIBLE)
      const more = view.items.length - shown.length
      const chip = (tone, key) => h('span', { className: 'kbgate-chip ' + tone, 'data-kb-i18n': key }, kbt(key))
      return h('div', { className: 'kba-card kba-lcard kbgate-init', 'data-kb': 'initiative-block', role: 'region', 'aria-label': kbt('tasks.init.title') },
        h('div', { className: 'kbgate-head' }, h('span', { className: 'kbgate-title', 'data-kb-i18n': 'tasks.init.title' }, kbt('tasks.init.title'))),
        h('p', { className: 'kbgate-intro', 'data-kb-i18n': 'tasks.init.intro' }, kbt('tasks.init.intro')),
        (props.unavailable === true
          ? h('span', { className: 'kbgate-dim', 'data-kb': 'initiative-unavailable', 'data-kb-i18n': 'tasks.init.unavailable' }, kbt('tasks.init.unavailable'))
          : (view.items.length === 0
            ? h('span', { className: 'kbgate-dim', 'data-kb-i18n': 'tasks.init.empty' }, kbt('tasks.init.empty'))
            : shown.map((it) => h('div', { key: it.id, className: 'kbgate-initcard', 'data-kb': 'initiative-card', 'data-id': it.id, 'data-usable': it.usable === true ? 'true' : 'false' },
              h('div', { className: 'kbgate-initmain' },
                h('span', { className: 'kbgate-inittitle', title: it.title }, it.title),
                h('span', { className: 'kbgate-dim' }, kbt('tasks.init.evidence').replace('{n}', () => String(it.evidence.n)).replace('{span}', () => it.evidence.span).replace('{where}', () => it.evidence.where)),
                h('span', { className: 'kbgate-dim kbgate-nextsum' }, it.nextAction.summary),
                h('span', { className: 'kbgate-chips' },
                  chip('idle', KB_INIT_RISK_KEY[it.risk]),
                  chip('idle', KB_INIT_REV_KEY[it.reversibility]),
                  chip('idle', KB_INIT_STATUS_KEY[it.status]),
                  (it.usable === true ? null : chip('warn', 'tasks.init.notdraft')))),
              h('div', { className: 'kbgate-initacts' },
                (it.usable === true
                  ? h('button', { type: 'button', className: 'kba-btn kbgate-btn', 'data-kb': 'initiative-ask', 'data-id': it.id, disabled: props.busy === true, onClick: () => props.onAsk(it) },
                    kbt(it.status === 'asked' ? 'tasks.init.asked' : 'tasks.init.ask'))
                  : null),
                h('button', { type: 'button', className: 'kba-btn kbgate-btn', 'data-kb': 'initiative-drop', 'data-id': it.id, disabled: props.busy === true || it.status === 'dropped', onClick: () => props.onDrop(it) },
                  kbt(it.status === 'dropped' ? 'tasks.init.dropped' : 'tasks.init.drop'))))))),
        (more > 0 ? h('button', { type: 'button', className: 'kba-btn kbgate-btn', 'data-kb': 'initiative-more', onClick: () => props.onMore(true) }, kbt('tasks.init.more').replace('{n}', () => String(view.items.length))) : null),
        (expanded === true && view.items.length > KB_INIT_VISIBLE ? h('button', { type: 'button', className: 'kba-btn kbgate-btn', 'data-kb': 'initiative-more', onClick: () => props.onMore(false) }, kbt('tasks.init.showless')) : null))
    }
    // </kbgate-ui>
    const kbBoardBones = (rows) => h('div', { className: 'kbbd-cols' }, [0, 1, 2, 3].map((c) => h('div', { key: c, className: 'kbbd-col' },
      h('div', { className: 'kbbd-colhead' }, kbBone('46%', 13)),
      h('div', { className: 'kbbd-cards' }, [0, 1].slice(0, rows === undefined ? 2 : rows).map((i) => h('div', { key: i, className: 'kbbd-card' },
        h('div', { className: 'kbbd-top' }, kbBone('42%', 12)),
        h('div', { style: { marginTop: 10 } }, kbBone(i === 0 ? '78%' : '64%', 14)),
        h('div', { style: { marginTop: 8 } }, kbBone('58%', 11))))))))
    const kbBoardSkeleton = (view) => kbSkelWrap(kbt('tasks.loading'), 'kbbd-skel',
      view === 'calendar'
        ? h('div', { className: 'kbbd-week' }, [0, 1, 2, 3, 4, 5, 6].map((d) => h('div', { key: d, className: 'kbbd-day' },
          h('div', { style: { marginBottom: 8 } }, kbBone('44%', 12)),
          h('div', { style: { display: 'grid', gap: 5 } }, [0, 1].map((i) => kbBone('100%', 30, undefined, 8))))))
        : kbBoardBones(2))
    // A view that fails to draw must not take the page down: the person is sent back to the List.
    class KbBoardBoundary extends React.Component {
      constructor(p) { super(p); this.state = { err: false } }
      static getDerivedStateFromError() { return { err: true } }
      componentDidCatch(e) { try { console.error('KYBERNOS board:', e !== null && e !== undefined && e.message ? e.message : e) } catch (e2) { /* console */ } }
      render() {
        if (this.state.err === true) {
          return h('div', { className: 'kba-card' }, h('div', { className: 'kba-empty', 'data-kb': 'board-crash' }, kbt('tasks.board.crash'),
            h('div', { style: { marginTop: 12 } }, h('button', { type: 'button', className: 'kba-btn', onClick: () => { try { this.props.onList() } catch (e) { /* nothing more to do */ } } }, kbt('tb.view.list')))))
        }
        return this.props.children
      }
    }
    // props: view ('columns' | 'calendar'), tasks (the automations to draw, already filtered by the toolbar),
    // rawTasks (what the host last gave: a new array at each poll), loadErr, onRetry, act(action, id),
    // openSession(sessionId), openTask(taskId), toast(text).
    const KbAutoBoard = (props) => {
      const view = props.view === 'calendar' ? 'calendar' : 'columns'
      const calPair = React.useState({ mode: 'week', offset: 0, sel: null })
      const cal = calPair[0]
      const setCal = calPair[1]
      const nowPair = React.useState(() => Date.now())
      const nowMs = nowPair[0]
      const setNowMs = nowPair[1]
      const planPair = React.useState(null)
      const plan = planPair[0]
      const setPlan = planPair[1]
      const planErrPair = React.useState(null)
      const planErr = planErrPair[0]
      const setPlanErr = planErrPair[1]
      const seenPair = React.useState(() => Date.now())
      const seenAt = seenPair[0]
      const setSeenAt = seenPair[1]
      const bump = React.useState(0)[1]
      const zone = kbMachineTz()
      const locale = kbBoardLocale()
      const tasks = kbTasksList(props.tasks)
      React.useEffect(() => {
        const iv = setInterval(() => setNowMs(Date.now()), 30000)
        return () => { clearInterval(iv) }
      }, [])
      // The time of the last list the host gave: what the banner says the page is showing when it stops answering.
      React.useEffect(() => { if (props.loadErr === null || props.loadErr === undefined) setSeenAt(Date.now()) }, [props.rawTasks])
      // The engine's own view of the sessions (running, waiting for a person): any change draws the board again.
      React.useEffect(() => {
        const off = []
        try {
          const status = kbPinsStatusSource()
          if (status !== null) off.push(status.subscribe(() => bump((n) => n + 1)))
        } catch (e) { /* without it, runs read as started */ }
        try {
          if (sessionsSvc !== undefined && sessionsSvc !== null && sessionsSvc.list !== undefined && typeof sessionsSvc.list.subscribe === 'function') off.push(sessionsSvc.list.subscribe(() => bump((n) => n + 1)))
        } catch (e) { /* same */ }
        return () => { for (const f of off) { try { if (typeof f === 'function') f() } catch (e) { /* already gone */ } } }
      }, [])
      const todayKey = kbBoardDayKey(nowMs, zone)
      const weekKeys = view === 'calendar' && cal.mode === 'week' ? kbBoardWeekKeys(todayKey, cal.offset) : null
      const grid = view === 'calendar' && cal.mode === 'month' ? kbBoardMonthGrid(todayKey, cal.offset) : null
      const visible = weekKeys !== null ? weekKeys : (grid !== null ? [].concat.apply([], grid.weeks) : [])
      // The plan: what the scheduler's own matcher says will run, for the days on screen (the columns ask for a week).
      React.useEffect(() => {
        let dead = false
        const t0 = Date.now()
        let fromMs = t0
        let toMs = t0 + 8 * 86400000
        if (view === 'calendar' && visible.length > 0) {
          fromMs = Math.max(t0, kbBoardKeyUtc(visible[0]) - 14 * 3600000)
          toMs = kbBoardKeyUtc(visible[visible.length - 1]) + 86400000 + 14 * 3600000
        }
        if (toMs <= fromMs) { setPlan({ occurrences: [], cannotFire: [], truncated: [] }); setPlanErr(null); return undefined }
        kbBoardFetchPlan(new Date(fromMs).toISOString(), new Date(toMs).toISOString()).then((r) => {
          if (dead === true) return
          if (r !== null && r !== undefined && r.ok === true) { setPlan(r); setPlanErr(null) } else setPlanErr(r !== null && r !== undefined && typeof r.error === 'string' ? r.error : 'error')
        })
        return () => { dead = true }
      }, [view, cal.mode, cal.offset, todayKey, props.rawTasks])
      let listSnap = null
      try { listSnap = sessionsSvc.list.getSnapshot() } catch (e) { listSnap = null }
      let statusMap = null
      try { statusMap = kbPinsStatusSource().getSnapshot() } catch (e) { statusMap = null }
      const liveOf = kbBoardLiveOf(listSnap, statusMap)
      const byId = new Map()
      for (const t of tasks) byId.set(t.id, t)
      // Sessions the engine lists as done: did their last turn fail? Asked once per session (a session that runs again is forgotten, to be
      // asked again when it ends). No answer for a session means no verdict, and the run stays `ended` without a claim of success.
      const verdicts = React.useRef(new Map())
      const settled = kbBoardRuns(tasks, liveOf, nowMs, null)
      for (const r of settled) { if ((r.state === 'running' || r.state === 'waiting') && r.sessionId !== null) verdicts.current.delete(r.sessionId) }
      const toAsk = settled.filter((r) => r.state === 'ended' && r.sessionId !== null && verdicts.current.has(r.sessionId) !== true && nowMs - r.atMs <= KB_BOARD_WINDOW_DAYS * KB_BOARD_DAY_MS).map((r) => r.sessionId)
      const askKey = toAsk.slice(0, 20).join(',')
      React.useEffect(() => {
        if (askKey === '') return undefined
        let dead = false
        const ids = askKey.split(',')
        kbBoardFetchOutcomes(ids).then((got) => {
          if (dead === true) return
          for (const id of ids) verdicts.current.set(id, Object.prototype.hasOwnProperty.call(got, id) === true ? got[id] : null)
          bump((n) => n + 1)
        })
        return () => { dead = true }
      }, [askKey])
      const runs = kbBoardRuns(tasks, liveOf, nowMs, (sid) => (verdicts.current.has(sid) === true ? verdicts.current.get(sid) : null))
      const C = kbBoardColumns(tasks, runs, plan, nowMs)
      const nameOf = (id) => { const t = byId.get(id); return t !== undefined ? String(t.name || t.id) : String(id) }
      const openSession = (sid) => { if (typeof sid === 'string' && sid.length > 0) props.openSession(sid) }
      // Answer the request the ENGINE holds for that session: the same call its own approval panel makes.
      // `shownKey` is the identity of the request the card was showing: a newer request of the same session is not answered blind.
      const answerOf = async (sid, outcome, shownKey) => {
        let pending = null
        try { pending = kbBoardLiveOf(sessionsSvc.list.getSnapshot(), kbPinsStatusSource().getSnapshot())(sid).pending } catch (e) { pending = null }
        if (pending === null || typeof pending.answer !== 'function' || pending.answerable === false || pending.key !== shownKey) { props.toast(kbt('tasks.board.answer.err')); return }
        try { await pending.answer(outcome); props.toast(kbt(outcome === 'rejected' ? 'tasks.board.refused' : 'tasks.board.approved')) } catch (e) { props.toast(kbt('tasks.board.answer.err')) }
      }
      const btn = (key, action, label, onClick, pri, icon) => h('button', { key: key, type: 'button', className: 'kba-btn kbbd-btn' + (pri === true ? ' pri' : ''), 'data-kb': 'board-action', 'data-act': action, onClick: (e) => { try { e.stopPropagation() } catch (e2) { /* synthetic */ } onClick() } }, (icon !== undefined ? icon : null), label)
      // The actions of a run, by its state. Nothing is offered that the page cannot do.
      const actionsOf = (it) => {
        const out = []
        const sid = it.sessionId
        if (it.state === 'planned') out.push(btn('launch', 'launch', kbt('tasks.runnow'), () => props.act('run-now', it.taskId), false, Icon('play', 12)))
        if (it.state === 'waiting' && it.live !== null && it.live.waiting === 'approval') {
          out.push(btn('approve', 'approve', kbt('tasks.board.act.approve'), () => answerOf(sid, 'allowed-once', it.live.pending.key), true))
          out.push(btn('refuse', 'refuse', kbt('tasks.board.act.refuse'), () => answerOf(sid, 'rejected', it.live.pending.key), false))
        }
        if (it.state === 'waiting' && sid !== null) out.push(btn('see', 'see', kbt('tasks.board.act.see'), () => openSession(sid), false))
        if (it.state === 'running' && sid !== null) out.push(btn('session', 'session', kbt('tasks.board.act.session'), () => openSession(sid), false))
        if (it.state === 'failed') {
          out.push(btn('retry', 'retry', kbt('tasks.board.act.retry'), () => props.act('run-now', it.taskId), false))
          out.push(btn('journal', 'journal', kbt('tasks.board.act.journal'), () => props.openTask(it.taskId), false))
        }
        // A session the page cannot see (deleted, or not in the list) is not offered: the button would lead nowhere.
        if ((it.state === 'ended' || it.state === 'stopped') && sid !== null) out.push(btn('session', 'session', kbt('tasks.board.act.session'), () => openSession(sid), false))
        return out
      }
      const kbClip160 = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 160 ? t.slice(0, 159) + '…' : t }
      const whyOf = (it) => {
        if (it.state === 'waiting') {
          if (it.live !== null && it.live.waiting === 'approval') { const r = kbBoardReason(it.live.pending, locale); return r !== '' ? r : kbt('tasks.board.st.approval') }
          return kbt(it.live !== null && it.live.waiting === 'plan-review' ? 'tasks.board.st.plan' : 'tasks.board.st.question')
        }
        if (it.state === 'running') return kbt('tasks.board.st.running')
        if (it.state === 'failed') { const why = kbClip160(kbRunWhy(it.error, kbt)); return why !== '' ? kbt('tasks.board.st.failed').replace('{why}', why) : kbt('tasks.board.st.failed.plain') }
        if (it.state === 'ended') return kbt('tasks.board.st.ended')
        if (it.state === 'stopped') return kbt('tasks.board.st.stopped')
        if (it.state === 'started') return kbt('tasks.board.st.started')
        return ''
      }
      const CHIP = { planned: 'tasks.board.chip.planned', mixed: 'tasks.board.chip.planned', running: 'tasks.board.chip.running', waiting: 'tasks.board.chip.waiting', failed: 'tasks.board.chip.failed', ended: 'tasks.board.chip.ended', stopped: 'tasks.board.chip.stopped', started: 'tasks.board.chip.started' }
      const CHIPCLS = { running: 'run', waiting: 'warn', failed: 'err', ended: 'ok' }
      const stateChip = (state) => h('span', { className: 'kbbd-chip ' + (CHIPCLS[state] || ''), 'data-state': state }, kbt(CHIP[state] || 'tasks.board.chip.started'))
      const cadence = (t) => {
        const p = kbTriggerParts(t, kbt, locale, zone)
        const label = p.label + (p.hooked === true ? ' ' + kbt('tasks.trigger.plushook') : '')
        const hook = t.schedule !== null && typeof t.schedule === 'object' && t.schedule.mode === 'webhook'
        return h('span', { className: 'kbbd-chip', title: p.tip !== '' ? label + ' · ' + p.tip : label }, Icon(hook === true ? 'zap' : 'clock', 11), h('span', { className: 'kbbd-chip-t' }, label))
      }
      const whoOf = (t, it) => (t.approvals === 'auto' ? kbt('tasks.auto') : kbt('tasks.ask')) + (it !== null && it.via === 'webhook' ? ' · ' + kbt('tasks.trigger.webhook') : '')
      // The cap (automation-load.mjs) is what holds the due runs: the computer is busy, or every slot is taken. Then « due » must not say
      // that the scheduler will start the run on its next pass.
      const ml = props.load
      const heldByLoad = ml !== null && ml !== undefined && typeof ml === 'object' && ml.waiting > 0 && (ml.level === 'busy' || ml.level === 'high' || ml.inFlight >= ml.allowed)
      // One card. `col` is the column; `it` a run, or { taskId, atMs, due } for the upcoming column.
      const card = (col, it) => {
        const t = byId.get(it.taskId)
        if (t === undefined) return null
        let cls = 'kbbd-card'
        let status = ''
        let acts = []
        let top = null
        // The weight of a run going, or the place in line of a due run the machine holds back: instead of the plain status line.
        const weight = (col === 'upcoming' && it.due === true) || (col !== 'upcoming' && it.state === 'running') ? kbLdRowWeight(props.load, t, col !== 'upcoming', nowMs) : null
        if (col === 'upcoming') {
          status = it.due === true ? kbt(heldByLoad === true ? 'tasks.board.st.load' : 'tasks.board.st.due') : kbBoardIn(it.atMs, nowMs, locale)
          acts = actionsOf({ state: 'planned', taskId: it.taskId, sessionId: null, live: null })
        } else {
          status = whyOf(it)
          acts = actionsOf(it)
          if (it.state === 'waiting') cls += ' waiting'
          if (it.state === 'failed') cls += ' fail'
          if (it.state === 'running') top = h('span', { className: 'kbbd-pulse', 'aria-hidden': 'true' })
        }
        return h('article', { key: col + ':' + (it.key || it.taskId), className: cls, 'data-kb': 'board-card', 'data-col': col, 'data-state': col === 'upcoming' ? 'planned' : it.state, 'data-task': it.taskId },
          h('div', { className: 'kbbd-top' }, cadence(t), h('span', { className: 'kbbd-when' }, top, kbBoardWhen(it.atMs, nowMs, zone, locale))),
          h('h4', null, nameOf(it.taskId)),
          h('div', { className: 'kbbd-who' }, whoOf(t, col === 'upcoming' ? null : it)),
          (weight !== null ? kbLdBlock(weight, kbt('tasks.board.chip.running')) : (status !== '' ? h('p', { className: 'kbbd-st' }, status) : null)),
          (acts.length > 0 ? h('div', { className: 'kbbd-acts' }, acts) : null))
      }
      // The banner: the host stopped answering, or the scheduler is behind (an automation overdue by more than 3 minutes).
      const banner = (() => {
        if (props.loadErr !== null && props.loadErr !== undefined && props.rawTasks !== null) {
          return h('div', { className: 'kbbd-banner err', role: 'alert', 'data-kb': 'board-banner' },
            Icon('triangleAlert', 16),
            h('div', { className: 'kbbd-bt' }, h('b', null, kbt('tasks.board.banner.title')), h('span', null, kbt('tasks.board.banner.body').replace('{when}', kbBoardHm(seenAt, zone)))),
            h('button', { type: 'button', className: 'kba-btn', 'data-kb': 'board-retry', onClick: () => { try { props.onRetry() } catch (e) { /* the next poll retries */ } } }, kbt('tasks.retry')))
        }
        if (C.overdue.length > 0) {
          // Held by the cap: the scheduler is running, say what it waits for.
          if (heldByLoad === true) {
            return h('div', { className: 'kbbd-banner warn', role: 'status', 'data-kb': 'board-banner', 'data-reason': 'load' },
              Icon('clock', 16),
              h('div', { className: 'kbbd-bt' }, h('b', null, kbt('tasks.board.load.title')), h('span', null, kbt('tasks.board.load.body').replace('{n}', String(C.overdue.length)))),
              h(KbLoadGauge, { load: ml }))
          }
          return h('div', { className: 'kbbd-banner warn', role: 'status', 'data-kb': 'board-banner' },
            Icon('triangleAlert', 16),
            h('div', { className: 'kbbd-bt' }, h('b', null, kbt('tasks.board.overdue.title')), h('span', null, kbt('tasks.board.overdue.body').replace('{n}', String(C.overdue.length)))))
        }
        return null
      })()
      const hooksRow = (key) => (C.hooks.length === 0 ? null : h('div', { className: 'kbbd-hooks', 'data-kb': 'board-hooks' },
        h('span', null, kbt(key)),
        C.hooks.map((x) => h('button', { key: x.taskId, type: 'button', className: 'kbbd-chip hook', title: nameOf(x.taskId), onClick: () => props.openTask(x.taskId) },
          Icon('zap', 11), h('span', { className: 'kbbd-chip-t' }, nameOf(x.taskId) + ' · ' + (x.lastAtMs !== null ? kbt('tasks.board.hook.last').replace('{when}', kbBoardWhen(x.lastAtMs, nowMs, zone, locale)) : kbt('tasks.board.hook.never')))))))
      if (view === 'columns') {
        const col = (id, titleKey, emptyKey, entries, extra) => h('section', { key: id, className: 'kbbd-col c-' + id + (id === 'approve' && entries.length > 0 ? ' attn' : ''), 'data-kb': 'board-col', 'data-col': id, 'aria-label': kbt(titleKey) },
          h('h3', { className: 'kbbd-colhead' }, h('span', { className: 'kbbd-dot' }), kbt(titleKey), h('span', { className: 'kbbd-cnt' }, String(entries.length))),
          h('div', { className: 'kbbd-cards' }, entries.length > 0 ? entries.map((it) => card(id, it)) : h('div', { className: 'kbbd-emptycol' }, kbt(emptyKey)), extra))
        const cannot = C.cannotFire.map((c) => h('div', { key: c.id, className: 'kbbd-note', 'data-kb': 'board-cannot' }, Icon('triangleAlert', 12), h('span', null, kbt('tasks.board.cannot').replace('{name}', nameOf(c.id)).replace('{why}', kbTaskError(c.error, kbt)))))
        const more = C.doneMore > 0 ? h('div', { className: 'kbbd-emptycol' }, kbt('tasks.board.more').replace('{n}', String(C.doneMore))) : null
        return h('div', { className: 'kbbd-root', 'data-kb': 'board-columns' },
          banner,
          hooksRow('tasks.board.hooks'),
          h('div', { className: 'kbbd-cols' },
            col('upcoming', 'tasks.board.cols.upcoming', 'tasks.board.empty.upcoming', C.upcoming, cannot),
            col('running', 'tasks.board.cols.running', 'tasks.board.empty.running', C.running, null),
            col('approve', 'tasks.board.cols.approve', 'tasks.board.empty.approve', C.approve, null),
            col('done', 'tasks.board.cols.done', 'tasks.board.empty.done', C.done, more)),
          h('p', { className: 'kbbd-foot' }, (C.paused > 0 ? kbt(C.paused === 1 ? 'tasks.board.paused.one' : 'tasks.board.paused.many').replace('{n}', String(C.paused)) + ' ' : '') + kbt('tasks.board.foot')))
      }
      // ── Calendar: a week of day columns, or a month of status dots
      const days = kbBoardDays(runs.concat(kbBoardPlanned(tasks, plan)), visible, zone)
      let selected = null
      if (cal.sel !== null) { for (const gs of days.values()) { for (const g of gs) { if (g.key === cal.sel) selected = g } } }
      const sign = (state) => {
        if (state === 'failed') return h('span', { className: 'kbbd-sgn err' }, Icon('x', 13))
        if (state === 'ended') return h('span', { className: 'kbbd-sgn ok' }, Icon('check', 13))
        if (state === 'waiting') return h('span', { className: 'kbbd-sgn warn' }, Icon('pause', 13))
        if (state === 'running') return h('span', { className: 'kbbd-sgn' }, h('span', { className: 'kbbd-pulse' }))
        if (state === 'stopped') return h('span', { className: 'kbbd-sgn' }, Icon('square', 12))
        if (state === 'started') return h('span', { className: 'kbbd-sgn idle' }, h('span', { className: 'kbbd-pip' }))
        return null
      }
      const evBtn = (g) => {
        const t = byId.get(g.taskId)
        const nm = nameOf(g.taskId) + (g.n > 1 ? ' ×' + String(g.n) : '')
        const hm = kbBoardHm(g.atMs, zone)
        // What a run going weighs (slots, sub-agents, lighter): in the tooltip, and a leaf under the sign when the machine has it work lighter.
        const wt = g.state === 'running' && t !== undefined ? kbLdRowWeight(props.load, t, true, nowMs) : null
        const wtip = wt !== null && wt.kind === 'run' ? [wt.run.sessions > 1 ? kbt('kbld.chip.slots').replace('{n}', String(wt.run.sessions)) : kbt('kbld.chip.slot'), wt.run.subagents > 0 ? kbLdSubs(wt.run.subagents) : '', wt.run.lighter === true ? kbt('kbld.chip.lighter') : ''].filter((x) => x !== '').join(' · ') : ''
        return h('button', { key: g.key, type: 'button', className: 'kbbd-ev ' + (g.state === 'mixed' ? 'planned' : g.state) + (cal.sel === g.key ? ' sel' : ''), 'data-kb': 'board-event', 'data-state': g.state, 'data-task': g.taskId, 'aria-pressed': cal.sel === g.key ? 'true' : 'false', 'data-kbld-level': wt !== null ? wt.level : undefined,
          'aria-label': nm + ', ' + hm + ', ' + kbt(CHIP[g.state] || 'tasks.board.chip.started') + (wtip !== '' ? ', ' + wtip : ''), title: nm + (t !== undefined ? ' · ' + kbTriggerParts(t, kbt, locale, zone).label : '') + (wtip !== '' ? ' · ' + wtip : ''),
          onClick: () => setCal((c) => Object.assign({}, c, { sel: c.sel === g.key ? null : g.key })) },
          (g.n > 1 ? null : h('span', { className: 'kbbd-tm' }, hm)), h('span', { className: 'kbbd-nm' }, nm), sign(g.state === 'mixed' ? 'planned' : g.state),
          wt !== null && wt.kind === 'run' && wt.run.lighter === true ? h('span', { className: 'kbbd-lt', 'data-kb': 'event-lighter', 'aria-hidden': 'true' }, kbLdIcon('leaf', 'currentColor')) : null)
      }
      let body = null
      let title = ''
      if (weekKeys !== null) {
        title = kbBoardWeekTitle(weekKeys, locale)
        body = h('div', { className: 'kbbd-week', 'data-kb': 'board-week' }, weekKeys.map((key) => {
          const gs = days.get(key) || []
          return h('div', { key, className: 'kbbd-day' + (key === todayKey ? ' today' : ''), 'data-kb': 'board-day', 'data-day': key },
            h('h5', null, kbBoardDayName(key, locale), ' ', h('b', null, String(Number(key.slice(8))))),
            h('div', { className: 'kbbd-evs' }, gs.length > 0 ? gs.map(evBtn) : h('span', { className: 'kbbd-when' }, kbt('tasks.board.cal.nothing'))))
        }))
      } else if (grid !== null) {
        title = kbBoardMonthTitle(grid, locale)
        const head = grid.weeks[0].map((key) => h('div', { key: 'h' + key, className: 'kbbd-mh' }, kbBoardDayName(key, locale)))
        const cells = []
        for (const wk of grid.weeks) {
          for (const key of wk) {
            const gs = days.get(key) || []
            const seen = new Set()
            const dots = []
            for (const g of gs) {
              for (const it of g.items) {
                const k = it.taskId + ':' + it.state
                if (seen.has(k) === true) continue
                seen.add(k)
                dots.push(h('i', { key: k, className: it.state === 'failed' ? 'err' : (it.state === 'waiting' ? 'warn' : (it.state === 'running' ? 'run' : (it.state === 'planned' ? 'planned' : (it.state === 'ended' ? 'ok' : 'idle')))), title: nameOf(it.taskId) }))
              }
            }
            cells.push(h('button', { key, type: 'button', className: 'kbbd-mc' + (key === todayKey ? ' today' : '') + (key >= grid.first && key <= grid.last ? '' : ' out'), 'data-kb': 'board-mcell', 'data-day': key,
              title: kbt('tasks.board.cal.openday').replace('{day}', kbBoardDayLong(key, locale)),
              onClick: () => setCal({ mode: 'week', offset: kbBoardWeekOffset(todayKey, key), sel: null }) },
            h('b', null, String(Number(key.slice(8)))), h('span', { className: 'kbbd-dots' }, dots)))
          }
        }
        body = h('div', { className: 'kbbd-month', 'data-kb': 'board-month' }, head, cells)
      }
      const nav = (delta) => setCal((c) => Object.assign({}, c, { offset: c.offset + delta, sel: null }))
      const bar = h('div', { className: 'kbbd-calbar' },
        h('div', { className: 'kbbd-ctl' },
          h('button', { type: 'button', className: 'kba-btn kbbd-btn', 'data-kb': 'board-prev', 'aria-label': kbt('tasks.board.cal.prev'), title: kbt('tasks.board.cal.prev'), onClick: () => nav(-1) }, Icon('chevronLeft', 14)),
          h('button', { type: 'button', className: 'kba-btn kbbd-btn', 'data-kb': 'board-today', onClick: () => setCal((c) => Object.assign({}, c, { offset: 0, sel: null })) }, kbt('tasks.board.cal.today')),
          h('button', { type: 'button', className: 'kba-btn kbbd-btn', 'data-kb': 'board-next', 'aria-label': kbt('tasks.board.cal.next'), title: kbt('tasks.board.cal.next'), onClick: () => nav(1) }, Icon('chevronRight', 14)),
          h('span', { className: 'kbbd-caltitle', 'data-kb': 'board-title' }, title)),
        h('span', { className: 'kbbd-seg', role: 'group', 'aria-label': kbt('tasks.board.cal.scale') },
          ['week', 'month'].map((mode) => h('button', { key: mode, type: 'button', 'data-kb': 'board-mode', 'data-v': mode, 'aria-pressed': cal.mode === mode ? 'true' : 'false', onClick: () => setCal({ mode, offset: 0, sel: null }) }, kbt(mode === 'week' ? 'tasks.board.cal.week' : 'tasks.board.cal.month')))))
      const legend = h('div', { className: 'kbbd-legend' }, [['ok', 'ended'], ['warn', 'waiting'], ['err', 'failed'], ['run', 'running'], ['idle', 'stopped'], ['idle', 'started'], ['planned', 'planned']].map((x) => h('span', { key: x[1] }, h('i', { className: x[0] }), kbt(CHIP[x[1]]))))
      let detail = h('p', { className: 'kbbd-foot' }, kbt('tasks.board.cal.hint'))
      if (selected !== null) {
        const t = byId.get(selected.taskId)
        const taz = t !== undefined && t.schedule !== null && typeof t.schedule === 'object' && typeof t.schedule.tz === 'string' && t.schedule.tz !== '' && t.schedule.tz !== zone ? t.schedule.tz : ''
        detail = h('div', { className: 'kbbd-detail', 'data-kb': 'board-detail' },
          h('div', { className: 'kbbd-detail-head' }, h('h4', null, nameOf(selected.taskId)), (selected.n > 1 ? h('span', { className: 'kbbd-when' }, kbt('tasks.board.cal.runs').replace('{n}', String(selected.n))) : null)),
          selected.items.map((it) => {
            const row = h('div', { key: it.key, className: 'kbbd-detail-row' },
              h('span', { className: 'kbbd-detail-when' }, kbBoardWhen(it.atMs, nowMs, zone, locale) + (taz !== '' ? ' · ' + kbt('tasks.board.cal.inzone').replace('{time}', kbBoardHm(it.atMs, taz)).replace('{zone}', taz) : '')),
              stateChip(it.state),
              h('span', { className: 'kbbd-detail-why' }, whyOf(it) + (it.via === 'webhook' ? ' · ' + kbt('tasks.trigger.webhook') : '')),
              h('span', { className: 'kbbd-detail-acts' }, actionsOf(it)))
            // A run going weighs something; a run that is due and held back by the machine says so, with its place in line.
            const w = t !== undefined && (it.state === 'running' || (it.state === 'planned' && it.atMs <= nowMs)) ? kbLdRowWeight(props.load, t, it.state === 'running', nowMs) : null
            return h(React.Fragment, { key: it.key }, row, w !== null ? kbLdBlock(w, kbt('tasks.board.chip.running')) : null)
          }))
      }
      const truncated = plan !== null && Array.isArray(plan.truncated) === true && plan.truncated.length > 0
      return h('div', { className: 'kbbd-root', 'data-kb': 'board-calendar' },
        banner,
        hooksRow('tasks.board.hooks.cal'),
        bar,
        body,
        legend,
        (planErr !== null ? h('p', { className: 'kbbd-foot', 'data-kb': 'board-noplan' }, kbt('tasks.board.cal.noplan')) : null),
        (truncated === true ? h('p', { className: 'kbbd-foot', 'data-kb': 'board-truncated' }, kbt('tasks.board.cal.truncated')) : null),
        detail,
        (C.paused > 0 ? h('p', { className: 'kbbd-foot' }, kbt(C.paused === 1 ? 'tasks.board.paused.one' : 'tasks.board.paused.many').replace('{n}', String(C.paused))) : null))
    }
    // <kbta-block>
