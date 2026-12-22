// kybernos-guard — client half: the banner « Kaby is using your Mac », its Stop button and its shortcut (Control + Option + S while a Kybernos page is in front).
// It only shows what the host says (`GET /kybernos-guard/computer`) and asks it to stop (`POST /kybernos-guard/computer/stop`): the rules live on the host, so a page that
// is closed or broken takes nothing away from them.
window.__ModuleLoader__.load(((m) => {
  // A fault here disables this plugin, never the page (AGENTS.md rule 2; test-client-factory-guard.mjs).
  const make = m.factory
  const off = (e) => { try { console.error('[' + m.id + '] load failed: plugin disabled, GUI preserved', e) } catch (e2) { /* no console */ } }
  m.factory = (...given) => {
    try {
      const made = make(...given)
      const start = made.apply
      if (typeof start === 'function') made.apply = function (...ctx) { try { return start.apply(this, ctx) } catch (e) { off(e) } }
      return made
    } catch (e) { off(e); return { apply () { /* disabled after a load error */ } } }
  }
  return m
})({
  id: '@local/kybernos-guard',
  factory: () => {
    const NAME = 'kybernos-guard'
    const STATE = '/kybernos-guard/computer'
    const lang = () => {
      try {
        const s = String((window.__KB_LANG_RESOLVE__ && window.__KB_LANG_RESOLVE__()) || '')
        return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
      } catch { return 'en' }
    }
    const kt = (fr, en) => (lang() === 'fr' ? fr : en)
    const money = (usd) => '$' + Number(usd).toFixed(2)

    /** The small line under the title: the app, the steps, what it has cost so far. Pure (test-computer-client.mjs). */
    const detailOf = (s) => [
      s.app ? String(s.app) : null,
      kt('étape ', 'step ') + s.steps + '/' + s.maxSteps,
      s.usd === null || s.usd === undefined ? kt('coût inconnu', 'cost unknown') : money(s.usd) + kt(' sur ', ' of ') + money(s.maxUsd)
    ].filter(Boolean).join(' · ')
    /** Why Kaby paused by itself, or null. */
    const pauseOf = (s) => {
      if (s === null || !s.paused) return null
      const app = s.app || kt('une app', 'an app')
      return s.paused === 'front'
        ? [kt('Kaby s’est mis en pause', 'Kaby paused'), app + kt(' est passée devant et a pu prendre ton clavier.', ' came to the front and may have taken your keyboard.')]
        : [kt('Kaby s’est mis en pause : tu utilises ', 'Kaby paused: you are using ') + app, kt('Ce que tu viens d’écrire n’a pas été envoyé. Si tu lui réponds, il relira la fenêtre.', 'What you just wrote was not sent. If you answer, it reads the window again.')]
    }
    /** How long until the next look: often while it drives, seldom while Computer use is off. */
    const waitOf = (s) => (s === null ? 15000 : s.active ? 1000 : s.on ? 2000 : 15000)
    const machineOf = (s) => (s !== null && s.cloud === true ? kt('ton ordinateur cloud', 'your cloud computer') : kt('ton Mac', 'your Mac'))
    const isShortcut = (e) => e.ctrlKey === true && e.altKey === true && e.metaKey !== true && e.code === 'KeyS'

    const apply = (ctx) => {
      ctx.effect(() => {
        let timer = null
        let over = false
        let bar = null
        let note = null // a sentence that stays a moment after Stop
        let state = null

        const draw = () => {
          const shown = note !== null || (state !== null && (state.active === true || pauseOf(state) !== null))
          if (!shown) { if (bar !== null) { bar.remove(); bar = null } return }
          if (bar === null) {
            bar = document.createElement('div')
            bar.setAttribute('data-kb', 'computer-banner')
            bar.setAttribute('role', 'status')
            bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;justify-content:space-between;gap:12px;box-sizing:border-box;padding:8px 8px 8px 14px;border-radius:12px;font-size:13px;font-weight:500;line-height:1.35;color:var(--dsw-alias-label-primary,#111);background:linear-gradient(var(--dsw-alias-bg-overlay,transparent),var(--dsw-alias-bg-overlay,transparent)),var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));box-shadow:0 6px 24px rgba(0,0,0,.18)'
            // On a phone: the whole width, under the title band of the phone layout, with a button a thumb can hit.
            const phone = window.matchMedia('(max-width: 640px)').matches
            bar.style.top = phone ? 'calc(env(safe-area-inset-top, 0px) + 62px)' : '10px'
            bar.style[phone ? 'width' : 'maxWidth'] = 'calc(100vw - 24px)'
            const text = document.createElement('div')
            text.style.cssText = 'min-width:0'
            const title = document.createElement('div')
            title.setAttribute('data-kb', 'computer-title')
            const detail = document.createElement('div')
            detail.setAttribute('data-kb', 'computer-detail')
            detail.style.cssText = 'font-weight:400;font-size:12px;color:var(--dsw-alias-label-secondary,#666);overflow:hidden;text-overflow:ellipsis;white-space:nowrap'
            text.append(title, detail)
            const button = document.createElement('button')
            button.type = 'button'
            button.setAttribute('data-kb', 'computer-stop')
            button.style.cssText = 'flex:none;padding:0 14px;border:0;border-radius:8px;font:inherit;cursor:pointer;color:#fff;background:var(--dsw-alias-state-error-primary);min-height:' + (phone ? '44px' : '32px')
            button.addEventListener('click', stop)
            bar.append(text, button)
            document.body.append(bar)
          }
          const set = (name, value) => { const el = bar.querySelector('[data-kb="' + name + '"]'); if (el.textContent !== value) el.textContent = value; return el }
          const paused = pauseOf(state)
          set('computer-title', note !== null ? note : paused !== null ? paused[0] : kt('Kaby utilise ', 'Kaby is using ') + machineOf(state))
          set('computer-detail', note !== null ? '' : paused !== null ? paused[1] : detailOf(state))
          bar.querySelector('[data-kb="computer-detail"]').style.whiteSpace = paused !== null ? 'normal' : 'nowrap'
          const b = set('computer-stop', kt('Arrêter', 'Stop'))
          b.title = kt('Arrêter (Contrôle + Option + S)', 'Stop (Control + Option + S)')
          b.style.display = state !== null && state.active === true ? '' : 'none'
        }
        const say = (text) => { note = text; draw(); setTimeout(() => { if (note === text) { note = null; draw() } }, 4000) }

        const look = async () => {
          clearTimeout(timer)
          try {
            const r = await fetch(STATE, { cache: 'no-store' })
            const s = r.ok ? await r.json() : null
            state = s !== null && s.ok === true ? s : null
          } catch { state = null }
          if (over) return
          draw()
          clearTimeout(timer)
          timer = setTimeout(look, waitOf(state))
        }
        async function stop () {
          let ok = false
          try {
            const r = await fetch(STATE + '/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
            ok = r.ok && (await r.json()).ok === true
          } catch { ok = false }
          if (ok && state !== null) state = { ...state, active: false }
          say(ok ? kt('Arrêté. Kaby ne touche plus à ', 'Stopped. Kaby no longer touches ') + machineOf(state) + '.' : kt('L’arrêt a échoué : réessaie, ou quitte Kybernos.', 'Stopping failed: try again, or quit Kybernos.'))
          look()
        }
        const onKey = (e) => { if (isShortcut(e) && state !== null && state.active === true) { e.preventDefault(); e.stopPropagation(); stop() } }
        const onShow = () => { if (document.visibilityState === 'visible') look() }
        window.addEventListener('keydown', onKey, true)
        document.addEventListener('visibilitychange', onShow)
        look()
        return () => {
          over = true
          clearTimeout(timer)
          window.removeEventListener('keydown', onKey, true)
          document.removeEventListener('visibilitychange', onShow)
          if (bar !== null) bar.remove()
        }
      }, 'kybernos-guard: computer use banner')
    }
    // __test: for test-computer-client.mjs; the loader ignores it.
    return { name: NAME, inject: [], apply, __test: { detailOf, pauseOf, waitOf, isShortcut, machineOf } }
  }
}))
