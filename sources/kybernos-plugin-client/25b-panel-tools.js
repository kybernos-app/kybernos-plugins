    // ── Session panel tools: provider names, a card on hover, and the jobs that call an AI provider
    // The panel is narrow: a row shows the least it can, and the rest is one hover (a tap or Enter as well) away.
    // KB-PANEL-TOOLS-PURE-BEGIN
    const KB_PROVIDER_NAMES = { kybernos: 'Kybernos Cloud', 'kybernos-gpu': 'Kybernos GPU', 'claude-local': 'Claude subscription', 'agy-local': 'Antigravity subscription', 'openai-codex': 'ChatGPT subscription', openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google', gemini: 'Google', deepseek: 'DeepSeek', openrouter: 'OpenRouter', opencode: 'OpenCode', xai: 'xAI', groq: 'Groq', mistral: 'Mistral', ollama: 'Ollama', lmstudio: 'LM Studio', moonshotai: 'Moonshot', zai: 'Z.ai', minimax: 'MiniMax', deepinfra: 'DeepInfra', huggingface: 'Hugging Face', copilot: 'GitHub Copilot', cursor: 'Cursor', hermes: 'Hermes', qwen: 'Qwen Code' }
    /** A provider as a person knows it: « Claude Max », not « claude-local ». `plans` holds the plan of the signed-in subscriptions ({ claude: 'Max' }). */
    const kbProviderNameOf = (id, plans) => {
      const key = typeof id === 'string' ? id.trim() : ''
      if (key === '') return ''
      if (key === 'claude-local' && plans && typeof plans.claude === 'string' && plans.claude !== '') return 'Claude ' + plans.claude
      if (key === 'openai-codex' && plans && typeof plans.chatgpt === 'string' && plans.chatgpt !== '') return 'ChatGPT ' + plans.chatgpt
      if (Object.prototype.hasOwnProperty.call(KB_PROVIDER_NAMES, key)) return KB_PROVIDER_NAMES[key]
      return key.split(/[-_]/).filter((x) => x !== '').map((x) => x[0].toUpperCase() + x.slice(1)).join(' ')
    }
    // The command-line tools that call a provider, and the provider each one speaks for.
    const KB_PROVIDER_CLIS = { claude: 'claude-local', codex: 'openai-codex', agy: 'agy-local', gemini: 'gemini', qwen: 'qwen', opencode: 'opencode', hermes: 'hermes', copilot: 'copilot', 'cursor-agent': 'cursor' }
    /** The provider a background job calls, or ''. Only a command that STARTS such a tool counts: a path or a word that names it does not. */
    const kbJobProviderOf = (job) => {
      const kind = job && typeof job.kind === 'string' ? job.kind.toLowerCase() : ''
      if (kind !== '' && kind !== 'bash' && kind !== 'pwsh') {
        const named = Object.keys(KB_PROVIDER_CLIS).find((c) => kind === c || kind.startsWith(c + '-'))
        if (named !== undefined) return KB_PROVIDER_CLIS[named]
      }
      const text = job && typeof job.label === 'string' ? job.label.slice(0, 4000) : ''
      for (const part of text.split(/&&|\|\||[;|&\n(`]/)) {
        const words = part.trim().split(/\s+/)
        let i = 0
        while (i < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]) || /^(env|exec|nohup|nice|time|command|npx|bunx|caffeinate|stdbuf|sudo|do|then|timeout|gtimeout)$/.test(words[i]) || (i > 0 && /^(-\S*|\d+[smh]?)$/.test(words[i])))) i += 1
        const tool = (words[i] || '').replace(/^["']|["']$/g, '').split('/').pop().replace(/\.(exe|cmd|js)$/, '')
        if (Object.prototype.hasOwnProperty.call(KB_PROVIDER_CLIS, tool)) return KB_PROVIDER_CLIS[tool]
      }
      return ''
    }
    /** The words of a failure: a provider often answers « 400: {"message":"…"} », and only its message says something. */
    const kbFailureText = (text) => {
      const s = typeof text === 'string' ? text.trim() : ''
      const i = s.indexOf('{')
      if (i < 0) return s
      try { const j = JSON.parse(s.slice(i)); const m = j && (typeof j.message === 'string' ? j.message : j.error && typeof j.error.message === 'string' ? j.error.message : ''); return m ? m + (i > 0 ? ' (' + s.slice(0, i).replace(/[\s:]+$/, '') + ')' : '') : s } catch (e) { return s }
    }
    // KB-PANEL-TOOLS-PURE-END
    // The plan of each signed-in subscription, read once (again after ten minutes) and only when a name needs it.
    const kbPlans = { at: 0, by: {}, subs: new Set() }
    const kbProviderName = (id) => {
      if ((id === 'claude-local' || id === 'openai-codex') && Date.now() - kbPlans.at > 600000) {
        kbPlans.at = Date.now()
        fetch(['', 'kybernos-models', 'plan-limits'].join('/'), { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            for (const p of j !== null && Array.isArray(j.providers) ? j.providers : []) if (p && p.connected === true && typeof p.plan === 'string') kbPlans.by[p.id] = p.plan
            for (const fn of Array.from(kbPlans.subs)) { try { fn() } catch (e) { /* gone */ } }
          }).catch(() => null)
      }
      return kbProviderNameOf(id, kbPlans.by)
    }
    const kbUsePlans = () => {
      const [, bump] = React.useState(0)
      React.useEffect(() => { const fn = () => bump((n) => n + 1); kbPlans.subs.add(fn); return () => { kbPlans.subs.delete(fn) } }, [])
    }
    try { if (typeof window !== 'undefined') window.__KB_PROVIDER_NAME__ = kbProviderName } catch (e) { /* outside a browser */ }

    /** A button whose detail shows in a card: on hover with a mouse, on a tap or Enter everywhere. `card` is drawn only while it is open. */
    const KbHoverCard = (props) => {
      const [at, setAt] = React.useState(null)
      const btn = React.useRef(null)
      const box = React.useRef(null)
      const timer = React.useRef(null)
      const later = (fn, ms) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms) }
      const show = () => {
        clearTimeout(timer.current)
        if (btn.current === null) return
        const r = btn.current.getBoundingClientRect()
        setAt({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })
        if (typeof props.onOpen === 'function') props.onOpen()
      }
      const hide = () => { clearTimeout(timer.current); setAt(null) }
      React.useEffect(() => () => clearTimeout(timer.current), [])
      React.useEffect(() => {
        if (at === null) return undefined
        const out = (ev) => { if (!(btn.current && btn.current.contains(ev.target)) && !(box.current && box.current.contains(ev.target))) hide() }
        const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); hide() } }
        document.addEventListener('pointerdown', out, true)
        document.addEventListener('keydown', key, true)
        return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true) }
      }, [at !== null])
      // Placed under the button, or above it when the window ends there; never outside the window.
      React.useLayoutEffect(() => {
        const el = box.current
        if (at === null || el === null) return
        const w = el.offsetWidth, hh = el.offsetHeight
        el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, at.right - w)) + 'px'
        el.style.top = (at.bottom + 6 + hh > window.innerHeight - 8 ? Math.max(8, at.top - hh - 6) : at.bottom + 6) + 'px'
      })
      const mouse = (ev) => ev.pointerType === 'mouse'
      return h(React.Fragment, null,
        h('button', { ref: btn, type: 'button', className: props.className, 'data-kb': props.dataKb, 'data-tone': props.tone, 'aria-label': props.label, 'aria-expanded': at !== null, onPointerEnter: (ev) => { if (mouse(ev)) later(show, 120) }, onPointerLeave: (ev) => { if (mouse(ev)) later(hide, 200) }, onClick: (ev) => { ev.stopPropagation(); if (at === null) show(); else if (ev.detail === 0) hide() } }, props.children),
        at === null ? null : kbPortalDe(h('div', { ref: box, className: 'kbhov', role: 'group', 'aria-label': props.label, 'data-kb': (props.dataKb || 'hover') + '-card', onPointerEnter: () => clearTimeout(timer.current), onPointerLeave: (ev) => { if (mouse(ev)) later(hide, 200) }, onClick: (ev) => ev.stopPropagation() }, props.card(hide))))
    }

    // Why a subagent failed: the engine's own reason, read when the person asks (kept for the page's life).
    const kbFailures = {}
    const KbErrorTag = (props) => {
      const [, bump] = React.useState(0)
      const key = props.id + ':' + (props.at || '')
      const read = () => {
        if (kbFailures[key] !== undefined) return
        kbFailures[key] = null
        fetch('/kybernos/tasks/outcomes?ids=' + encodeURIComponent(props.id), { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => { const o = j !== null && j.outcomes && typeof j.outcomes === 'object' ? j.outcomes[props.id] : null; kbFailures[key] = o && typeof o === 'object' ? o : {} })
          .catch(() => { delete kbFailures[key]; return null })
          .then(() => bump((n) => n + 1))
      }
      const why = kbFailures[key]
      const text = why === null || why === undefined ? '…' : why.message ? kbFailureText(why.message) : why.stopped === true ? kbe('Stopped before the end.', 'Arrêté avant la fin.') : why.code ? why.code : kbe('No reason was recorded.', 'Aucune raison n’a été enregistrée.')
      return h(KbHoverCard, { className: 'eq-tag eq-err', tone: 'danger', dataKb: 'subagent-error', label: kbe('Error: why', 'Erreur : pourquoi'), onOpen: read, card: () => h(React.Fragment, null,
        h('b', null, kbe('Error', 'Erreur')),
        Number.isFinite(props.at) ? h('time', { dateTime: new Date(props.at).toISOString() }, new Date(props.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })) : null,
        h('p', { 'data-kb': 'subagent-error-reason' }, text)) }, kbe('Error', 'Erreur'))
    }

    // Background jobs that call a provider (Claude, Codex…) get their own section; the engine keeps every other job in its own.
    // The engine's section cannot be filtered from outside, so the rows moved here are hidden there by their ids.
    const KB_JOBS_ID = 'kybernos-provider-jobs'
    const kbJobLive = (j) => j.status === 'running' || j.status === 'stopping'
    try {
      ctx.inject(['sessionPanelActivities', 'jobs'], (scope) => {
        const jobs = scope.jobs
        const rowsOf = (sid) => { const r = jobs.state.getSnapshot().rows[sid]; return Array.isArray(r) ? r : [] }
        const held = new Map() // the chats whose panel is on screen → how many panels show each
        let sheet = null
        const hideMoved = () => {
          if (sheet === null) { sheet = document.createElement('style'); sheet.dataset.kb = 'provider-jobs'; document.head.append(sheet) }
          const ids = [], whole = []
          for (const sid of held.keys()) {
            const rows = rowsOf(sid), mine = rows.filter((j) => kbJobProviderOf(j) !== '')
            for (const j of mine) ids.push(String(j.id))
            if (mine.length > 0 && mine.length === rows.length) whole.push(sid)
          }
          const css = ids.map((id) => '[data-session-panel-section="background-jobs"] [data-activity-item="' + window.CSS.escape(id) + '"]{display:none!important}')
            .concat(whole.map((sid) => '#' + window.CSS.escape('dsh-session-panel-' + sid) + ' [data-session-panel-section="background-jobs"]{display:none!important}')).join('\n')
          if (sheet.textContent !== css) sheet.textContent = css
        }
        scope.effect(() => {
          const off = scope.sessionPanelActivities.register({
            id: KB_JOBS_ID, order: 290, title: () => kbe('AI provider jobs', 'Tâches des fournisseurs d’IA'),
            observe: (sessionId) => {
              const sid = String(sessionId)
              let seen = null, plans = '', cached = []
              return {
                getSnapshot: () => {
                  const rows = rowsOf(sid), now = JSON.stringify(kbPlans.by) + kbe('en', 'fr')
                  if (rows === seen && now === plans) return cached
                  seen = rows; plans = now
                  const mine = rows.map((job) => ({ job, provider: kbJobProviderOf(job) })).filter((x) => x.provider !== '')
                  cached = mine.map(({ job, provider }) => {
                    const live = kbJobLive(job)
                    const failed = job.status === 'failed' || (job.status === 'completed' && Number.isFinite(job.exitCode) && job.exitCode !== 0)
                    return {
                      id: String(job.id), status: failed ? 'failed' : live ? 'running' : job.status === 'killed' ? 'canceled' : 'done', text: kbProviderName(provider) + ' · ' + job.label,
                      time: live ? job.startedAt : (job.finishedAt ?? job.startedAt), weight: live ? undefined : 0,
                      action: live || (job.output && job.output.total > 0) ? { kind: 'expand' } : undefined,
                      onStop: job.status === 'running' ? async () => (await jobs.kill(sessionId, job.id)).ok : undefined,
                      details: { title: kbProviderName(provider), statusText: failed && Number.isFinite(job.exitCode) ? kbe('Exit code ', 'Code de sortie ') + job.exitCode : job.status, usage: live ? undefined : { durationMs: Math.max(0, (job.finishedAt ?? job.startedAt) - job.startedAt) } },
                    }
                  })
                  return cached
                },
                subscribe: (fn) => {
                  const again = () => { fn(); hideMoved() }
                  const offs = [jobs.state.subscribe(again), jobs.watchRows(sessionId)]
                  kbPlans.subs.add(again)
                  held.set(sid, (held.get(sid) || 0) + 1)
                  hideMoved()
                  return () => { for (const o of offs) o(); kbPlans.subs.delete(again); const n = held.get(sid) - 1; if (n > 0) held.set(sid, n); else held.delete(sid); hideMoved() }
                },
              }
            },
          })
          return () => { off(); if (sheet !== null) sheet.remove(); sheet = null }
        }, 'kybers: provider jobs of the Session panel')
        const useRows = (sid) => { const [, bump] = React.useState(0); React.useEffect(() => jobs.state.subscribe(() => bump((n) => n + 1)), [sid]); return rowsOf(sid) }
        /** The heading counts what runs NOW (the engine's badge counts every job of the chat). */
        const count = (mine) => (props) => {
          const ref = React.useRef(null)
          const [sid, setSid] = React.useState(typeof props.sessionId === 'string' ? props.sessionId : '')
          React.useEffect(() => { const panel = ref.current && ref.current.closest('[data-session-panel]'); if (sid === '' && panel) setSid(panel.id.replace(/^dsh-session-panel-/, '')) }, [])
          const n = useRows(sid).filter((j) => kbJobLive(j) && (kbJobProviderOf(j) !== '') === mine).length
          return h('span', { ref, className: 'eq-count kb-jobs-live', hidden: n === 0, title: kbe('Running now', 'En cours') }, String(n))
        }
        const Output = (props) => {
          const id = String(props.itemId)
          const [, bump] = React.useState(0)
          React.useEffect(() => { const a = jobs.state.subscribe(() => bump((n) => n + 1)); const b = jobs.observe(props.sessionId, id); return () => { a(); if (typeof b === 'function') b() } }, [props.sessionId, id])
          const job = rowsOf(String(props.sessionId)).find((j) => String(j.id) === id)
          const view = jobs.state.getSnapshot().observed[id]
          return h('pre', { className: 'kb-job-out', 'data-kb': 'provider-job-output' }, '$ ' + (job ? job.label : '') + '\n' + (view && typeof view.text === 'string' ? view.text : '…'))
        }
        const JobIcon = () => Icon('bot', 16)
        for (const [name, key, component] of [
          ['conversation.session.panel.section.actions', 'background-jobs', count(false)],
          ['conversation.session.panel.section.actions', KB_JOBS_ID, count(true)],
          ['conversation.session.panel.activity.icon', KB_JOBS_ID, JobIcon],
          ['conversation.session.panel.activity.item.content', KB_JOBS_ID, Output],
        ]) scope.effect(() => slots.inject(name, () => slots.register({ name, key }, component)), 'kybers: ' + key + ' ' + name)
      })
    } catch (e) { /* an engine without the jobs of the panel: its own section stays as it is */ }
    ctx.effect(() => styles.insert(`
.kbhov{position:fixed;z-index:1200;box-sizing:border-box;width:max-content;min-width:180px;max-width:min(320px,calc(100vw - 16px));max-height:min(420px,calc(100vh - 16px));overflow:auto;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);box-shadow:0 10px 30px rgba(0,0,0,.28);font-size:12.5px;line-height:1.45}
.kbhov time{display:block;color:var(--dsw-alias-label-secondary);font-size:12px}
.kbhov p{margin:4px 0 0;overflow-wrap:anywhere;white-space:pre-wrap}
.eq-err{border:0;font:inherit;font-size:11px;cursor:pointer}
[data-session-panel-section="background-jobs"] [data-activity-badges],[data-session-panel-section="${KB_JOBS_ID}"] [data-activity-badges]{display:none}
.kb-jobs-live{font:600 11px/17px var(--ds-font-family-code,monospace);padding:0 6px;border-radius:6px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,currentColor 10%,transparent)}
.kb-jobs-live[hidden]{display:none}
.kb-job-out{margin:0 6px 6px;padding:8px 10px;max-height:288px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-layer-1);font:11.5px/18px var(--ds-font-family-code,monospace);white-space:pre-wrap;overflow-wrap:anywhere}
`), 'kybers: session panel tools styles')
