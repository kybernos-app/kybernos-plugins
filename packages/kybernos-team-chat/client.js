// kybernos-team-chat, client half: the « Team chat » tab of the right sidebar. The person reads; to step in, they talk to Kaby in the chat.
window.__ModuleLoader__.load({
  id: '@local/kybernos-team-chat',
  factory (require) {
    // A fault here disables this plugin, never the page (AGENTS.md rule 2).
    const off = (e) => { console.error('[kybernos-team-chat] load failed: plugin disabled, GUI preserved', e); return { name: 'kybernos-team-chat/client', apply () { /* disabled after a load error */ } } }
    let React
    try { React = require('react') } catch (e) { return off(e) }
    const h = React.createElement
    const ID = 'kybernos-team-chat'
    const lang = () => { try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (document.documentElement.lang || 'en')) } catch (e) { return 'en' } }
    const kt = (fr, en) => {
      const l = lang()
      if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
      if (l === 'en') return en
      try { const a = window.__KB_I18N_ACTIVE__; if (a && a.dict && typeof a.dict[fr] === 'string') return a.dict[fr] } catch (e) { /* none */ }
      return en
    }
    // A member of an installed Agent Team wears the name and the portrait it has in AI Agents (the core's seam); Kaby, those the person chose. Anyone else gets one of the characters the core draws, never the one Kaby wears, then its initial.
    const teams = () => { try { return globalThis[Symbol.for('kybernos.agentTeams')] || null } catch (e) { return null } }
    const member = (n) => { try { return teams().member(String(n).split('/').pop()) } catch (e) { return null } }
    const kaby = () => { try { return window.__KB_KABY__.profile() || {} } catch (e) { return {} } }
    const drawn = (id) => { try { const f = window.__KB_KABY_FACE__; return f.svg(document, id === undefined ? f.who() : { face: id, portrait: null }).outerHTML } catch (e) { return '' } }
    const characters = () => { try { const f = window.__KB_KABY_FACE__; const mine = f.who().face; return f.ids().filter((id) => id !== mine) } catch (e) { return [] } }
    const nice = (n) => (n === 'lead' ? kaby().name || 'Kaby' : (member(n) ? member(n).name : String(n).split('/').pop()).replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()))
    // One character each, as long as there are enough of them: the name picks, so a teammate keeps its face from one look to the next.
    const faces = (agents) => {
      const left = characters(); const out = {}
      for (const a of agents) if (a.name !== 'lead' && !(member(a.name) && member(a.name).portrait) && left.length > 0) out[a.name] = left.splice([...a.name].reduce((n, c) => n + c.charCodeAt(0), 0) % left.length, 1)[0]
      return out
    }
    const glyph = (cls, ...d) => h('svg', { className: cls, width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, d.map((x) => h('path', { key: x, d: x })))
    const cup = () => glyph('kbtk-g', 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z', 'M16 10h1.5a2.5 2.5 0 0 1 0 5H16', 'M8 3v3', 'M12 3v3')
    const sheet = () => glyph('kbtk-g', 'M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6', 'M9 16h6')
    const sound = () => glyph('kbtk-g', 'M9 18V5l10-2v13', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', 'M19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z')
    const CSS = `.kbtk-w{height:100%;display:flex;flex-direction:column}.kbtk-bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px;padding:8px 16px 4px;color:var(--dsw-alias-label-secondary);font-size:13px}
.kbtk-s{display:flex;align-items:center;gap:8px;padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer}.kbtk-s:disabled{opacity:.6;cursor:default}.kbtk-s i{width:30px;height:18px;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent);position:relative;transition:background .15s}.kbtk-s i::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}.kbtk-s[aria-checked=true] i{background:var(--dsw-alias-brand-kybernos,#f2372a)}.kbtk-s[aria-checked=true] i::after{left:14px}
.kbtk{flex:1;min-height:0;overflow:auto;box-sizing:border-box;padding:2px 16px 20px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.45}
.kbtk-m{display:grid;grid-template-columns:28px minmax(0,1fr);gap:0 10px;padding-top:12px}.kbtk-m.same{padding-top:3px}
.kbtk-a{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;font-size:13px;font-weight:600;background:color-mix(in srgb,var(--dsw-alias-label-primary) 9%,transparent)}img.kbtk-a{object-fit:cover}.kbtk-a svg{width:22px;height:22px}
.kbtk-h{display:flex;gap:6px;align-items:baseline}.kbtk-h b{font-weight:600}.kbtk-h small,.kbtk-t{color:var(--dsw-alias-label-secondary);font-size:12.5px}
.kbtk p{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}.kbtk-j{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kbtk-r{margin:16px 0 0;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}.kbtk-r b{display:block;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}.kbtk-q{display:block;margin:2px 0 3px;padding-left:8px;border-left:2px solid color-mix(in srgb,var(--dsw-alias-label-primary) 25%,transparent);color:var(--dsw-alias-label-secondary);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kbtk-e{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 2px}.kbtk-e span{padding:1px 7px;border-radius:99px;font-size:12.5px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 9%,transparent)}.kbtk-f{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px}.kbtk-f button{display:flex;align-items:center;gap:8px;max-width:100%;padding:7px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent);border-radius:10px;background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer;text-align:left}.kbtk-f button:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}.kbtk-f button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kbtk-f small{color:var(--dsw-alias-label-secondary);white-space:nowrap}.kbtk-f img,.kbtk-f video{display:block;max-width:min(100%,320px);max-height:220px;border-radius:10px;cursor:pointer}.kbtk-to{color:var(--dsw-alias-link,#4d93f8);font-weight:500}
.kbtk-t{padding:8px 0 0 38px}.kbtk-g{flex:none;vertical-align:-3px;color:var(--dsw-alias-label-secondary)}.kbtk-0{height:100%;display:grid;place-items:center;text-align:center;color:var(--dsw-alias-label-secondary);padding:24px}`
    function Face ({ name, character }) {
      const url = name === 'lead' ? kaby().portrait && kaby().portrait.url : member(name) && member(name).portrait
      const [broken, setBroken] = React.useState('')
      if (url && broken !== url) return h('img', { className: 'kbtk-a', src: url, alt: '', 'data-kb': 'team-chat-portrait', onError: () => setBroken(url) })
      const svg = name === 'lead' ? drawn() : character ? drawn(character) : ''
      return svg ? h('span', { className: 'kbtk-a', 'aria-hidden': true, dangerouslySetInnerHTML: { __html: svg } }) : h('span', { className: 'kbtk-a', 'aria-hidden': true }, nice(name).slice(0, 1))
    }
    // KB-TABICON-BEGIN
    const KB_TAB_ICON = (props) => { const px = (props !== null && props !== undefined && typeof props.size === 'number') ? props.size : 22; return React.createElement('svg', { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', className: props ? props.className : undefined, 'aria-hidden': true }, React.createElement('path', { d: 'M4 5h11v8H8l-4 3z' }), React.createElement('path', { d: 'M18 9h2v11l-4-3h-6v-1' }), React.createElement('path', { d: 'M7.5 9h4' })) }
    // KB-TABICON-END
    return {
      name: 'kybernos-team-chat/client',
      inject: ['slots', 'sidebarRightTabs', 'uiSession'],
      apply (ctx) {
        const chatId = () => { try { return ctx.get('uiSession').adapter.current.getSnapshot().key } catch (e) { return '' } }
        // A file opens where the app opens every file: the preview tab of this same pane.
        const open = (f) => { try { ctx.get('sidebarRight').openResource('dsh-resource://file/session/' + encodeURIComponent(chatId()) + '/' + f.path.split('/').map(encodeURIComponent).join('/')) } catch (e) { console.warn('kybernos-team-chat: cannot open the file', e) } }
        const size = (n) => (n < 1024 ? n + ' ' + kt('o', 'B') : n < 1048576 ? Math.round(n / 1024) + ' ' + kt('Ko', 'KB') : (n / 1048576).toFixed(1) + ' ' + kt('Mo', 'MB'))
        const File = (f) => {
          const src = '/api/file?path=' + encodeURIComponent(f.path) + '&at=' + f.at
          if (f.kind === 'image') return h('img', { key: f.path, src, alt: f.name, title: f.name, loading: 'lazy', onClick: () => open(f) })
          if (f.kind === 'video') return h('video', { key: f.path, src, title: f.name, controls: true, preload: 'metadata' })
          return h('button', { key: f.path, type: 'button', title: f.name, onClick: () => open(f) }, f.kind === 'audio' ? sound() : sheet(), h('span', null, f.name), h('small', null, size(f.size)))
        }
        // Team mode lives in the engine's own model menu, which Kybernos replaces: this switch is where a person turns it on for the chat.
        let team = null
        try { ctx.inject(['sessions', 'remote', 'remote.agentTeams'], (scope) => { team = scope; scope.effect(() => () => { team = null }, 'kybernos-team-chat: team mode') }) } catch (e) { /* an engine without Team mode: no switch */ }
        const modeNow = () => { try { const m = team.sessions.list.getSnapshot().projectionsBySession[chatId()].values.agentTeam; return m === undefined ? null : m.enabled === true } catch (e) { return null } }
        function Mode () {
          const [on, setOn] = React.useState(modeNow)
          const [busy, setBusy] = React.useState(false)
          const [fault, setFault] = React.useState('')
          React.useEffect(() => { const timer = setInterval(() => setOn(modeNow()), 700); return () => clearInterval(timer) }, [])
          if (on === null) return h('span')
          const flip = async () => {
            setBusy(true); setFault('')
            try { const done = await team.remote.agentTeams.setEnabled(chatId(), !on); if (done && done.ok === false) setFault(String(done.error && done.error.message)); else setOn(!on) } catch (e) { setFault(String(e && e.message)) }
            setBusy(false)
          }
          return h('button', { type: 'button', role: 'switch', className: 'kbtk-s', 'data-kb': 'team-chat-mode', 'aria-checked': on, disabled: busy, onClick: flip, title: fault || kt('Dans ce chat, les agents peuvent se parler et se passer des tâches. Consomme plus de tokens.', 'In this chat, the agents can talk to each other and hand over tasks. Uses more tokens.') }, h('i', { 'aria-hidden': true }), fault ? kt('Mode Team : échec, réessaie', 'Team mode: failed, try again') : kt('Mode Team', 'Team mode'))
        }
        function TeamChat () {
          const [data, setData] = React.useState(null)
          const box = React.useRef(null)
          const stick = React.useRef(true)
          React.useEffect(() => {
            let on = true; let last = ''
            const look = async () => {
              if (document.visibilityState !== 'visible') return
              try {
                const r = await fetch('/kybernos-team-chat/messages?chat=' + encodeURIComponent(chatId()), { credentials: 'same-origin' })
                const text = await r.text()
                if (on && r.ok && text !== last) { last = text; setData(JSON.parse(text)) }
              } catch (e) { /* the next look tries again */ }
            }
            try { if (teams().list().length === 0) teams().refresh() } catch (e) { /* the core is older or absent: characters or initials */ }
            look(); const timer = setInterval(look, 2000)
            return () => { on = false; clearInterval(timer) }
          }, [])
          React.useLayoutEffect(() => { const b = box.current; if (b && stick.current) b.scrollTop = b.scrollHeight }, [data])
          const items = (data ? data.items : []).filter((m) => !m.task || (m.act === 'add' && m.from !== 'lead')) // the board is already in Environment: here, only work a teammate hands over
          const face = faces(data ? data.agents : [])
          const job = Object.fromEntries((data ? data.agents : []).map((a) => [a.name, a.job]))
          const body = items.length === 0
            ? h('div', { className: 'kbtk-0' }, data === null ? '…' : kt('Les agents n’ont encore rien échangé dans ce chat.', 'The agents have not talked in this chat yet.'))
            : items.map((m, i) => {
              if (m.task) return h('div', { key: m.id, className: 'kbtk-t' }, nice(m.from) + ' ' + ({ add: kt('ajoute la tâche', 'added the task'), take: kt('prend la tâche', 'took the task'), done: kt('a fini la tâche', 'finished the task') })[m.act] + ' « ' + m.task + ' »')
              const p = items[i - 1]
              const same = p && !p.task && p.from === m.from
              return h('div', { key: m.id, className: 'kbtk-m' + (same ? ' same' : '') },
                same ? h('span') : h(Face, { name: m.from, character: face[m.from] }),
                h('div', null, same ? null : h('div', { className: 'kbtk-h' }, h('b', null, nice(m.from)), job[m.from] && job[m.from] !== m.from ? h('small', { className: 'kbtk-j' }, job[m.from]) : null, h('small', null, new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))),
                  m.reply ? h('span', { className: 'kbtk-q' }, nice(m.reply.from) + ' : ' + m.reply.text) : null,
                  h('p', null, m.pause ? h('span', { title: kt('Pause', 'Break') }, cup()) : h('span', { className: 'kbtk-to' }, '@' + nice(m.to)), ' ' + m.text),
                  m.files ? h('div', { className: 'kbtk-f' }, m.files.map(File)) : null,
                  m.reactions ? h('div', { className: 'kbtk-e' }, m.reactions.map((r) => h('span', { key: r.emoji, title: r.by.map(nice).join(', '), 'aria-label': r.emoji + ' ' + r.by.map(nice).join(', ') }, r.emoji + (r.by.length > 1 ? ' ' + r.by.length : '')))) : null))
            })
          return h(React.Fragment, null, h('style', null, CSS), h('div', { className: 'kbtk-w' }, h('div', { className: 'kbtk-bar' }, h(Mode), typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-team-chat' }) : null), h('div', { className: 'kbtk', 'data-kb': 'team-chat', ref: box, onScroll: (e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60 } }, body, data && data.recap ? h('div', { className: 'kbtk-r' }, h('b', null, kt('En bref', 'In short')), h('p', null, data.recap)) : null)))
        }
        try {
        ctx.effect(() => ctx.get('sidebarRightTabs').register({ id: ID, kind: 'team-chat', title: () => 'Team chat', guide: [{ id: 'team-chat', title: () => 'Team chat', description: () => kt('Ce que les agents se disent.', 'What the agents say to each other.'), icon: KB_TAB_ICON }] }), 'kybernos-team-chat: tab type')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID }, TeamChat)), 'kybernos-team-chat: tab body')
        } catch (e) { console.warn('kybernos-team-chat: no tab', e) }
      }
    }
  }
})
