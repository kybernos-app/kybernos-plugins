    // ── Right pane: its Start page and the Browser's comments (owner, 2026-12-25)
    // Start page: the tools of a chat stay as cards. A view made with « Create a plugin » (its tab kind or its provider is `@dsh-local/…`) belongs to a subject of its
    // own, not to the chat beside it: its card goes and it is opened from « More tools », so nothing is lost.
    // <right-pane:begin> pure parts (test-right-pane.mjs plays this block)
    const KB_RP_MADE = /^@dsh-local\//
    const kbRpIsMade = (entry) => entry !== null && typeof entry === 'object' && (KB_RP_MADE.test(String(entry.kind || '')) || KB_RP_MADE.test(String(entry.providerId || '')))
    /** The style that hides the cards of these kinds, their cells included (an empty cell would leave a hole in the column). */
    const kbRpHideCss = (kinds) => kinds.map((k) => '[data-sidebar-right-guide]>div:has([data-sidebar-right-guide-entry="' + String(k).replace(/["\\\n]/g, '') + '"]){display:none!important}').join('\n')
    /** The message for the chat: the page, then one numbered line per comment, with where it was put and what was under it when the page can say. */
    const kbRpMessage = (url, notes, say) => [
      say('Changes to make on ', 'Changements à faire sur ') + url,
      '',
      ...notes.map((n, i) => {
        const where = say(n.x + ' % from the left, ' + n.y + ' % from the top of the visible page (' + n.w + ' × ' + n.h + ' px)', 'à ' + n.x + ' % de la gauche et ' + n.y + ' % du haut de la partie visible (' + n.w + ' × ' + n.h + ' px)')
        const on = n.on !== null && n.on !== undefined && typeof n.on.path === 'string' ? '`' + n.on.path + '`' + (n.on.text ? ' « ' + n.on.text + ' »' : '') + ', ' : ''
        return (i + 1) + '. ' + n.text.trim() + '\n   (' + on + where + ')'
      }),
    ].join('\n')
    // <right-pane:end>
    const kbRpGuide = () => {
      try { const list = ctx.get('sidebarRightTabs').guide(); return Array.isArray(list) ? list : [] } catch (e) { return [] }
    }
    const KbRpMadeRows = (props) => {
      const made = kbRpGuide().filter(kbRpIsMade)
      if (made.length === 0) return null
      const rows = Array.isArray(props.entries) ? props.entries : []
      return h(React.Fragment, null, made.map((e) => {
        const id = e.kind + ':' + e.id
        const row = rows.find((r) => r.id === id)
        const label = row !== undefined ? row.label : (() => { try { return String(e.title()) } catch (x) { return e.kind } })()
        return h('button', { key: id, type: 'button', role: 'menuitem', className: 'kbrgt-row', 'data-kb': 'start-made', onClick: () => { props.onDismiss(); props.onOpen(id) } },
          h('span', { className: 'kbrgt-ic' }, typeof e.icon === 'function' ? h(e.icon, { size: 16 }) : Icon('box', 16)), h('span', null, label))
      }))
    }
    ctx.effect(() => {
      const el = document.createElement('style')
      el.setAttribute('data-kb-start', '')
      document.head.appendChild(el)
      let last = ''
      const paint = () => { const css = kbRpHideCss(kbRpGuide().filter(kbRpIsMade).map((e) => e.kind)); if (css !== last) { last = css; el.textContent = css } }
      paint()
      // The registry says when a view comes or goes; an engine without that call is looked at from time to time.
      let off = null
      try { off = ctx.get('sidebarRightTabs').subscribe(paint) } catch (e) { off = null }
      const timer = typeof off === 'function' ? null : setInterval(paint, 2000)
      return () => { if (typeof off === 'function') off(); if (timer !== null) clearInterval(timer); el.remove() }
    }, 'kybernos: Start page of the right pane')
    ctx.effect(() => slots.inject('sidebar.right.tab.guide.actions', () => slots.register({ name: 'sidebar.right.tab.guide.actions', id: 'kybernos-made-views', order: -10 }, KbRpMadeRows)), 'kybernos: made views under More tools')

    // The Browser tab: « Comment » lays a sheet over the page; a click puts a numbered note, « Add to the chat » writes them all in the message field (never sent alone).
    // The page of a frame cannot be read from here (the browser forbids it), so a note says where it is; the live view and the desktop app also say what is under it.
    const kbRpUnder = async (seat, e, x, y) => {
      if (seat.live !== null) return seat.live.under(e)
      const frame = seat.frame
      if (frame === null) return null
      if (frame.dataset.sidebarBrowserFrame !== 'webview' || typeof frame.executeJavaScript !== 'function') return null
      try {
        const r = await frame.executeJavaScript('(function(){var e=document.elementFromPoint(' + Math.round(x) + ',' + Math.round(y) + ');if(!e)return null;var p=[];for(var n=e;n&&n.nodeType===1&&p.length<4;n=n.parentElement){var s=n.tagName.toLowerCase();if(n.id){p.unshift(s+"#"+n.id);break}var c=(typeof n.className==="string"?n.className:"").trim().split(/\\s+/)[0];p.unshift(c?s+"."+c:s)}return{path:p.join(" > "),text:(e.innerText||"").trim().slice(0,60)}})()')
        return r !== null && typeof r === 'object' && typeof r.path === 'string' ? { path: r.path.slice(0, 200).replace(/`/g, ''), text: String(r.text || '').replace(/\s+/g, ' ') } : null
      } catch (e) { return null }
    }
    const kbRpUrl = (seat) => {
      if (seat.live !== null) return seat.live.url()
      try { if (typeof seat.frame.getURL === 'function') return seat.frame.getURL() } catch (e) { /* not ready */ }
      const typed = seat.bar.querySelector('input')
      return typed !== null && /^https?:/i.test(typed.value) || seat.frame === null ? typed.value : seat.frame.src
    }
    const KbRpSheet = ({ seat }) => {
      const [on, setOn] = React.useState(false)
      const [notes, setNotes] = React.useState([])
      const [draft, setDraft] = React.useState(null) // { x, y, w, h, on, text, edit }
      const [pass, setPass] = React.useState(0)
      const field = React.useRef(null)
      React.useEffect(() => { if (draft !== null && field.current !== null) field.current.focus() }, [draft !== null && draft.key])
      const toggle = () => { if (on) setDraft(null); else setPass(pass + 1); setOn(!on) }
      const keep = () => {
        if (draft === null) return notes
        const text = draft.text.trim()
        const next = draft.edit !== undefined ? (text === '' ? notes.filter((n, i) => i !== draft.edit) : notes.map((n, i) => (i === draft.edit ? { ...n, text } : n))) : text === '' ? notes : notes.concat({ ...draft, text })
        setNotes(next); setDraft(null)
        return next
      }
      const place = (e) => {
        if (e.target !== e.currentTarget) return
        keep()
        const r = e.currentTarget.getBoundingClientRect()
        const at = { x: Math.round((e.clientX - r.left) / r.width * 100), y: Math.round((e.clientY - r.top) / r.height * 100), w: Math.round(r.width), h: Math.round(r.height) }
        const key = Date.now()
        setDraft({ ...at, text: '', on: null, pass, key })
        kbRpUnder(seat, { clientX: e.clientX, clientY: e.clientY }, e.clientX - r.left, e.clientY - r.top).then((under) => { if (under !== null) { setDraft((d) => (d !== null && d.key === key ? { ...d, on: under } : d)); setNotes((l) => l.map((n) => (n.key === key ? { ...n, on: under } : n))) } })
      }
      const send = () => {
        const all = keep()
        if (all.length === 0) return
        const ok = kbPrefillDraft(kbRpMessage(kbRpUrl(seat), all, kbe), 0, kbCurrentSessionId(), true) !== false
        if (!ok) return
        setNotes([]); setOn(false)
        kbChatToast(kbe('Added to your message', 'Ajouté à ton message'), 'ok', 3000)
      }
      const count = notes.length + (draft !== null && draft.edit === undefined && draft.text.trim() !== '' ? 1 : 0)
      const label = kbe('Comment', 'Commenter')
      return h(React.Fragment, null,
        seat.frame !== null || seat.live !== null ? kbPortal(h('button', { type: 'button', className: 'kbrgt-btn', 'data-kb': 'browser-comment', 'aria-pressed': on, title: label, onClick: toggle }, Icon('messageSquare', 15), h('span', null, label), count > 0 && !on ? h('b', null, count) : null), seat.button) : null,
        on ? kbPortal(h('div', { className: 'kbrgt-sheet', 'data-kb': 'browser-sheet', onClick: place, onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (draft !== null) setDraft(null); else setOn(false) } } },
          // The page was moved since an earlier round of notes: their place no longer means anything on screen, they stay in the count and in the message.
          notes.map((n, i) => (n.pass !== pass ? null : h('button', { key: i, type: 'button', className: 'kbrgt-pin', style: { left: n.x + '%', top: n.y + '%' }, title: n.text, onClick: () => { setDraft({ ...n, edit: i, key: Date.now() }) } }, i + 1))),
          draft !== null ? h('form', { className: 'kbrgt-note', 'data-side': (draft.x > 55 ? 'l' : 'r') + (draft.y > 60 ? 't' : 'b'), style: { left: draft.x + '%', top: draft.y + '%' }, onSubmit: (e) => { e.preventDefault(); keep() } },
            h('textarea', { ref: field, rows: 2, value: draft.text, 'aria-label': kbe('What should change here?', 'Que faut-il changer ici ?'), placeholder: kbe('What should change here?', 'Que faut-il changer ici ?'), onChange: (e) => { const text = e.target.value; setDraft((d) => (d === null ? d : { ...d, text })) }, onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); keep() } } }),
            h('div', null,
              draft.edit !== undefined ? h('button', { type: 'button', className: 'kbrgt-icon', title: kbe('Delete', 'Supprimer'), 'aria-label': kbe('Delete', 'Supprimer'), onClick: () => { setNotes(notes.filter((n, i) => i !== draft.edit)); setDraft(null) } }, Icon('trash', 14)) : null,
              h('button', { type: 'submit', className: 'kbrgt-icon', title: kbe('Keep the note', 'Garder la note'), 'aria-label': kbe('Keep the note', 'Garder la note'), disabled: draft.text.trim() === '' }, Icon('check', 14)))) : null,
          h('div', { className: 'kbrgt-foot', onClick: (e) => { e.stopPropagation() } },
            count === 0 ? h('span', null, kbe('Click the page where something should change', 'Clique sur la page, là où il faut changer quelque chose')) : h('span', null, count + ' ' + (count > 1 ? kbe('comments', 'commentaires') : kbe('comment', 'commentaire'))),
            count > 0 ? h('button', { type: 'button', className: 'kbrgt-send', 'data-kb': 'browser-send', onClick: send }, kbe('Add to the chat', 'Ajouter au chat')) : null,
            h('button', { type: 'button', className: 'kbrgt-icon', title: kbe('Close', 'Fermer'), 'aria-label': kbe('Close', 'Fermer'), onClick: toggle }, Icon('x', 14)))), seat.layer) : null)
    }
    let kbRpSeq = 0
    const KbRpBrowsers = () => {
      const [seats, setSeats] = React.useState([])
      const held = React.useRef([])
      React.useEffect(() => {
        const drop = (s) => { try { s.tools.remove(); s.button.remove(); s.live0.remove(); s.layer.remove(); s.bar.removeAttribute('data-kb-live') } catch (e) { /* gone with its tab */ } }
        const look = () => {
          // One seat per Browser tab on screen, by its address bar: a tab with no page yet has no frame.
          const tabs = Array.from(document.querySelectorAll('[data-plugin="@deepseek-ai/dsh-client-ui-sidebar-browser"] form')).map((bar) => ({ bar, frame: bar.parentElement.querySelector('[data-sidebar-browser-frame]'), host: bar.parentElement.lastElementChild }))
          const now = held.current
          const next = []
          let moved = false
          for (const { bar, frame, host } of tabs) {
            if (host === bar) continue
            const same = now.find((s) => s.host === host && s.button.isConnected && s.layer.isConnected)
            // The page loaded again in the same tab: same notes, the new frame.
            if (same !== undefined) { if (same.frame !== frame) { same.frame = frame; moved = true; if (frame !== null && typeof same.onFrame === 'function') same.onFrame(frame) } next.push(same); continue }
            const button = document.createElement('span')
            const layer = document.createElement('div')
            const tools = document.createElement('span')
            const live0 = document.createElement('div')
            button.className = 'kbrgt-seat'; layer.className = 'kbrgt-layer'; tools.className = 'kbrgt-seat kblv-seat'; live0.className = 'kblv-live'
            bar.append(tools, button)
            if (window.getComputedStyle(host).position === 'static') host.style.position = 'relative'
            host.append(live0, layer)
            next.push({ id: ++kbRpSeq, frame, host, bar, button, layer, tools, live0, live: null, onFrame: null, redraw: () => { setSeats(held.current.slice()) } })
          }
          const gone = now.filter((s) => !next.includes(s))
          if (gone.length === 0 && next.length === now.length && !moved) return
          gone.forEach(drop)
          held.current = next
          setSeats(next)
        }
        look()
        const timer = setInterval(look, 700)
        return () => { clearInterval(timer); held.current.forEach(drop); held.current = [] }
      }, [])
      const pages = useKbLvPages(seats.length > 0)
      return kbPortal === null ? null : h(React.Fragment, null, seats.map((s) => h(React.Fragment, { key: s.id }, h(KbLvTab, { seat: s, pages }), h(KbRpSheet, { seat: s }))))
    }
    ctx.effect(() => slots.inject('shell.overlay', () => slots.register({ name: 'shell.overlay', id: 'kybernos-browser-comments', order: 61 }, KbRpBrowsers)), 'kybernos: comments on the Browser tab')
    ctx.effect(() => styles.insert(`
.kbrgt-row{display:flex;align-items:center;gap:10px;width:100%;min-height:34px;padding:6px 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.kbrgt-row:hover,.kbrgt-row:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:0}
.kbrgt-ic{display:inline-flex;flex:none;width:18px;justify-content:center;color:var(--dsw-alias-label-secondary)}
.kbrgt-seat{display:inline-flex;flex:none}
.kbrgt-btn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;cursor:pointer}
.kbrgt-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kbrgt-btn[aria-pressed="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 16%,transparent);color:var(--dsw-alias-label-primary)}
.kbrgt-btn b{min-width:16px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-bg-layer-3);font-size:10.5px;line-height:16px;text-align:center}
.kbrgt-layer:empty{display:none}
.kbrgt-layer{position:absolute;inset:0;z-index:3}
.kbrgt-sheet{position:absolute;inset:0;overflow:hidden;cursor:crosshair;box-shadow:inset 0 0 0 2px var(--dsw-alias-state-business-primary)}
.kbrgt-pin{position:absolute;width:24px;height:24px;margin:-12px 0 0 -12px;padding:0;border:2px solid #fff;border-radius:50% 50% 50% 4px;background:var(--dsw-alias-state-business-primary);color:#fff;font:600 11px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.35);cursor:pointer}
.kbrgt-note{position:absolute;z-index:2;display:flex;flex-direction:column;gap:4px;width:min(260px,calc(100% - 24px));padding:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 10px 30px rgba(0,0,0,.3);cursor:default}
.kbrgt-note[data-side="lt"]{transform:translate(-100%,calc(-100% - 14px))}
.kbrgt-note[data-side="lb"]{transform:translate(-100%,14px)}
.kbrgt-note[data-side="rt"]{transform:translate(0,calc(-100% - 14px))}
.kbrgt-note[data-side="rb"]{transform:translate(0,14px)}
.kbrgt-note textarea{width:100%;box-sizing:border-box;border:0;outline:0;resize:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.45;field-sizing:content;max-height:140px}
.kbrgt-note>div{display:flex;justify-content:flex-end;gap:4px}
.kbrgt-icon{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbrgt-icon:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kbrgt-icon:disabled{opacity:.4;cursor:default}
.kbrgt-foot{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100% - 24px);box-sizing:border-box;padding:6px 6px 6px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12.5px;box-shadow:0 8px 26px rgba(0,0,0,.28);cursor:default}
.kbrgt-send{height:28px;padding:0 12px;border:0;border-radius:9px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font:inherit;font-weight:600;white-space:nowrap;cursor:pointer}
@media (pointer:coarse){.kbrgt-icon{width:40px;height:40px}.kbrgt-send,.kbrgt-btn{height:40px}.kbrgt-pin{width:32px;height:32px;margin:-16px 0 0 -16px}}
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"]{height:auto;min-height:44px;padding:6px 8px 6px var(--dsh-dockkit-strip-inline-start,10px);align-items:center;flex-wrap:wrap;box-sizing:border-box}
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] > [class*="_stripTabs"]{flex:0 1 auto;min-width:0;max-width:100%;overflow-x:auto;overflow-y:hidden;mask-image:none!important;-webkit-mask-image:none!important;animation:none!important;scroll-padding-inline:0}
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] [data-dockkit-tab]{height:44px;min-height:44px;max-width:100%;padding-right:48px;box-sizing:border-box}
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] [class*="_tabTitle"]{mask-image:none!important;-webkit-mask-image:none!important}
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] [class*="_tabClose"]{width:44px;height:44px;top:0;right:0;justify-content:center;align-items:center}
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] button,
[data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] [role="button"]{min-width:44px;min-height:44px}
@media (max-width:390px){
  [data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"]{row-gap:4px;align-content:flex-start}
  [data-sidebar-right-panel] [role="tablist"][class*="_tabStrip"] > [class*="_stripTabs"]{flex:1 0 100%;width:100%}
}
`), 'kybernos: right pane styles')
