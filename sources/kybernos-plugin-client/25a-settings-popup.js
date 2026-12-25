    // ── Settings popup: one page of Settings, drawn in a window where it is used (owner, 2026-12-25)
    // `kbOpenSettingsPage(['kybernos-language'])` (or `window.__KB_SETTINGS_PAGE__`) opens it for the pages of KB_SETTINGS_POPUPS. The page is the section the
    // plugin registered, found by its id: it draws its own title and its own help. Over an open Settings window it is drawn INSIDE it (that window is modal: what is
    // outside cannot be clicked), else in the page.
    const KbSettingsPopup = () => {
      const pair = React.useState(null)
      const cur = pair[0]
      const box = React.useRef(null)
      const entryOf = (id) => {
        try { return (slots.entriesOfSlot('settings.section') || []).find((e) => e !== null && e !== undefined && ((e.options !== undefined && e.options !== null && e.options.id === id) || e.id === id)) || null } catch (e) { return null }
      }
      React.useEffect(() => {
        const open = (id) => {
          if (entryOf(id) === null) return false
          let host = null
          try { host = Array.from(document.querySelectorAll('[role="dialog"]')).find((d) => d.querySelector('[class*="navList"]') !== null) || null } catch (e) { host = null }
          pair[1]({ id: id, host: host, back: document.activeElement })
          return true
        }
        kbSettingsPopupOpen = open
        window.__KB_SETTINGS_POPUP__ = open
        return () => { if (kbSettingsPopupOpen === open) kbSettingsPopupOpen = null; if (window.__KB_SETTINGS_POPUP__ === open) delete window.__KB_SETTINGS_POPUP__ }
      }, [])
      const close = () => {
        const back = cur === null ? null : cur.back
        pair[1](null)
        try { if (back !== null && back.isConnected) back.focus() } catch (e) { /* the button is gone */ }
      }
      React.useEffect(() => {
        if (cur === null) return undefined
        // Escape closes this window only, not the Settings under it; a menu or a window the page itself opened has the key first.
        const onKey = (ev) => {
          if (ev.key !== 'Escape' || box.current === null) return
          const top = Array.from(document.querySelectorAll('[aria-modal="true"]')).filter((x) => x.getClientRects().length > 0).pop()
          if (top !== undefined && top !== box.current && !top.contains(box.current)) return
          ev.stopPropagation(); ev.preventDefault(); close()
        }
        window.addEventListener('keydown', onKey, true)
        try { if (box.current !== null) box.current.focus() } catch (e) { /* no layout */ }
        // The Settings window it was drawn in can close under it (a page that leaves Settings): then this one goes too.
        const watch = cur.host === null ? null : setInterval(() => { if (!cur.host.isConnected) pair[1](null) }, 400)
        return () => { window.removeEventListener('keydown', onKey, true); if (watch !== null) clearInterval(watch) }
      }, [cur])
      if (cur === null || kbPortal === null) return null
      const entry = entryOf(cur.id)
      if (entry === null || entry.component === null || entry.component === undefined) return null
      const label = (() => { try { const l = entry.options.label; return String(typeof l === 'function' ? l() : l) } catch (e) { return '' } })()
      return kbPortal(h('div', { className: 'kbsp-back', 'data-kb': 'settings-popup', 'data-page': cur.id, onMouseDown: (ev) => { if (ev.target === ev.currentTarget) close() } },
        h('div', { className: 'kbsp', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabIndex: -1, ref: box, 'data-kb': 'settings-popup-box' },
          h('button', { type: 'button', className: 'kbsp-x', 'data-kb': 'settings-popup-close', title: kbe('Close', 'Fermer'), 'aria-label': kbe('Close', 'Fermer'), onClick: close }, Icon('x', 16)),
          h('div', { className: 'kbsp-body', 'data-slot': 'settings.section' }, h(entry.component, { key: cur.id })))), cur.host !== null && cur.host.isConnected ? cur.host : document.body)
    }
    ctx.effect(() => slots.inject('shell.overlay', () => slots.register({ name: 'shell.overlay', id: 'kybernos-settings-popup', order: 60 }, KbSettingsPopup)), 'kybers: settings popup')
    /** The gear of a page whose settings are such a window (`page`: the section id). */
    const KbSettingsGear = (props) => h('button', { type: 'button', className: 'kb6-tb-ghost kbsp-gear', 'data-kb': props.dataKb, title: kbe('Settings', 'Réglages'), 'aria-label': kbe('Settings', 'Réglages'), 'aria-haspopup': 'dialog', onClick: () => kbOpenSettingsPage([props.page]) }, Icon('settings', 17))
    try { if (typeof window !== 'undefined') window.__KB_SETTINGS_GEAR__ = KbSettingsGear } catch (e) { /* outside a browser */ }
    ctx.effect(() => styles.insert(`
.kbsp-back{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.4)}
.kbsp{position:relative;display:flex;flex-direction:column;width:min(860px,100%);max-height:min(820px,100%);min-height:220px;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 20px 60px rgba(0,0,0,.3);outline:none;overflow:hidden}
.kbsp .kbsp-body{flex:1;min-height:0;overflow:auto;padding:24px;--kb-settings-corner:56px}
.kbsp-x{position:absolute;top:14px;inset-inline-end:14px;z-index:2;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border:0;border-radius:8px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbsp-x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
@media (max-width:700px),(max-height:500px) and (pointer:coarse){.kbsp-back{padding:0}.kbsp{width:100%;height:100%;max-height:none;border:0;border-radius:0}.kbsp .kbsp-body{padding:16px;padding-top:calc(16px + env(safe-area-inset-top))}.kbsp-x{width:44px;height:44px;top:calc(6px + env(safe-area-inset-top));inset-inline-end:6px}}
`), 'kybers: settings popup styles')
