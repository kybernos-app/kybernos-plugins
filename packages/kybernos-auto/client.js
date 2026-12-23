// ═══════════════════════════════════════════════════════════════════════════
// kybernos-auto — client half.
//
// TWO surfaces, wired to /kybernos-auto/* (mock-up models-routing v9):
//   1. « Auto Mode », the first line of the composer's model menu: on by default, off for one chat when the person
//      picks another model, with one line on what Kaby picked there;
//   2. the « AI Routing » Settings page: decision model, cheaper/better slider, mode, rules, « Try it » (reading,
//      score × price map, ranking, pick and fallbacks), the scores' source line; the delegations' settings and the
//      model health folded under « Advanced settings ».
//
// i18n: the kbt/kbf bridge lives in @local/kybernos, which exposes
// window.__KB_LANG_RESOLVE__ — reused here (en/fr, falls back to fr).
// ═══════════════════════════════════════════════════════════════════════════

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
  id: '@local/kybernos-auto',
  factory (require) {
    const React = require('react')
    const h = React.createElement
    // The « Why this model » pane goes to the page's body (a phone's shell frame would clip it and draw its header over it).
    const portail = (() => { try { const d = require('react-dom'); if (d && typeof d.createPortal === 'function') return d.createPortal } catch (e) { /* no react-dom */ } return null })()

    const lang = () => {
      try {
        const l = window.__KB_LANG_RESOLVE__ ? window.__KB_LANG_RESOLVE__() : localStorage.getItem('kybernos.theme.lang') // the stored choice when the resolver is not there yet (this bundle may load first)
        const s = String(l || '')
        // French only when the resolved language IS French (the 'kybernos' default
        // or a fr base); every other language — translated (es…) or not — gets
        // English, never French.
        return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
      } catch { return 'en' }
    }
    const kt = (fr, en) => lang() === 'fr' ? fr : en
    // True where the Suite's « ? » card (window.__KB_HELP__.Help) does not exist: only then is the page's description drawn under its title (it lives in the card otherwise). Read at render time, never at load.
    const helpAbsent = () => { try { return !(typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help) } catch (e) { return true } }
    /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
    const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
    // Why a model is skipped, in the words of the Models tab's health chip (the host keeps the cause with the outcome).
    const CAUSES_TXT = {
      key: ['clé refusée', 'key refused'], gone: ['retiré chez le fournisseur', 'gone from the provider'],
      refused: ['refusé par le fournisseur', 'refused by the provider'], text: ['ne prend pas de requête texte', 'cannot take a text request'],
      silent: ['ne répond pas', 'not answering'], limit: ['limite de débit', 'rate limited'],
      'not-chat': ['pas un modèle de langage', 'not a language model'], other: ['échec', 'failing']
    }
    const causeTxt = (c) => { const t = CAUSES_TXT[c] || CAUSES_TXT.other; return kt(t[0], t[1]) }
    // The two outcomes the probe makes up itself (the host keeps the code; the sentence is the page's, in its language). Any other
    // error is the provider's own message. An older state on disk still holds the French sentence: the code decides, not the text.
    const PROBE_TXT = {
      TIMEOUT: ['aucune réponse dans le délai', 'no answer within the time limit'],
      'SANS-REPONSE': ['le flux s’est terminé sans verdict', 'the stream ended without a verdict']
    }
    const pourquoiTxt = (e) => { const t = PROBE_TXT[e.code]; return e.code + ' — ' + (t !== undefined ? kt(t[0], t[1]) : e.message) }
    const heureTxt = (ts) => { try { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) } catch (e) { return '' } }
    const statutTxt = (s, maintenant) => {
      if (s.etat === 'jamais') return kt('pas encore vérifié', 'not checked yet')
      if (s.etat === 'down') return kt('En pause · ', 'Paused · ') + causeTxt(s.cause) + (s.jusqua ? kt(' · réessai à ', ' · retry at ') + heureTxt(s.jusqua) : '')
      if (s.etat === 'degrade') return kt('À l’essai · ', 'On trial · ') + causeTxt(s.cause)
      const age = s.sonde && s.sonde.at ? Math.max(0, Math.round((maintenant - s.sonde.at) / 1000)) : null
      return kt('Sain', 'Healthy') + (age !== null ? kt(' · a répondu il y a ', ' · answered ') + age + (lang() === 'en' ? ' s ago' : ' s') : '')
    }

        // The app does NOT put the session id in the URL: it keeps it in
        // localStorage « dsh.sessions.current ». The URL is only a fallback.
    const sessionIdCourante = () => {
      try {
        const j = JSON.parse(localStorage.getItem('dsh.sessions.current') || 'null')
        if (j !== null && typeof j === 'object' && typeof j.sessionId === 'string' && j.sessionId !== '') return j.sessionId
      } catch { /* illisible : repli URL */ }
      const m = (location.hash || '').match(/session-[a-f0-9-]{10,}/)
      return m ? m[0] : 'home'
    }

    const lireEtat = (sessionId) => fetch('/kybernos-auto/state?sessionId=' + encodeURIComponent(sessionId || ''))
      .then((r) => r.json()).catch(() => null)

        // ── 1. « Auto Mode », the first line of the composer's model menu ─────────
        // The native menu (role=menu, position:fixed, managed by React) holds Model and Effort. OUR row is put first:
        // « Auto Mode » with a switch for this chat, and one line on what Kaby did here (the model it picked, a switch after
        // a failure). Picking another model in the menu turns Auto Mode off for this chat only. A foreign child survives
        // React renders; the tick puts it back if the menu was recreated.
    let panneau = null
    let etatPanneau = null
    let chargement = false

    const lireRoutageSession = (sessionId) => fetch('/kybernos-auto/routing/session?sessionId=' + encodeURIComponent(sessionId || ''))
      .then((r) => r.json()).catch(() => null)
    const autoIci = (etat) => etat !== null && etat.auto === true && etat.off !== true
    const nomCourt = (cle) => String(cle || '').split('/').pop()

    // Two menus: the Kybernos model seat (`.kbmsl-menu`, the composer's picker since DSH alpha.4) and the engine's own
    // menu (Model + Effort), kept for a profile where the seat is not mounted.
    const menuOuvert = () => {
      const seat = document.querySelector('.kbmsl-menu')
      if (seat !== null && seat.getBoundingClientRect().width > 40) return seat
      const menus = [...document.querySelectorAll('[role="menu"], [class*="_menu"], .kbm-menu-list')]
      for (const m of menus) {
        const r = m.getBoundingClientRect()
        if (r.width > 40 && r.height >= 60 && (m.innerText || '').indexOf('Effort') !== -1) return m
      }
      return null
    }

    // Where the row goes: in the seat, first line of the model list (under its search field); in the engine's menu, first child.
    const estSeat = (menu) => menu.classList.contains('kbmsl-menu')
    let visibilityObserver = null
    let observedMenu = null
    const detachMenu = () => {
      visibilityObserver?.disconnect()
      if (observedMenu?.classList.contains('kbmsl-v5')) {
        delete observedMenu.dataset.autoMounted
        delete observedMenu.dataset.autoEnabled
      }
      visibilityObserver = observedMenu = null
    }
    const placer = (menu) => {
      const compact = estSeat(menu) && menu.classList.contains('kbmsl-v5')
      const syncVisibility = () => { panneau.hidden = compact && menu.dataset.showAuto !== 'true' }
      if (observedMenu !== menu) {
        detachMenu()
        observedMenu = menu
        if (compact) menu.dataset.autoMounted = 'true'
        if (compact && typeof MutationObserver !== 'undefined') {
          visibilityObserver = new MutationObserver(syncVisibility)
          visibilityObserver.observe(menu, { attributes: true, attributeFilter: ['data-show-auto'] })
        }
      }
      syncVisibility()
      if (estSeat(menu)) {
        const mid = menu.querySelector('.kbmsl-mid')
        if (mid === null) return
        const rech = mid.querySelector('.kbmsl-search')
        const apres = rech !== null ? rech.nextSibling : mid.firstChild
        if (panneau.parentElement !== mid || panneau.previousSibling !== rech) mid.insertBefore(panneau, apres)
        return
      }
      if (panneau.parentElement !== menu || menu.firstChild !== panneau) menu.insertBefore(panneau, menu.firstChild)
    }
    const dansMenu = (menu) => panneau !== null && menu.contains(panneau)

    // Lift the menu only as far as it still covers the model picker (measured, not assumed: the engine re-places it).
    const decaler = (menu) => {
      if (panneau === null || !dansMenu(menu) || estSeat(menu)) return
      const bouton = document.querySelector('button[aria-label^="Select model"]')
      menu.style.transform = ''
      if (bouton === null) return
      const m = menu.getBoundingClientRect()
      const b = bouton.getBoundingClientRect()
      const recouvre = m.top < b.top ? m.bottom - b.top + 8 : 0
      if (recouvre > 0) menu.style.transform = 'translateY(' + (-Math.round(recouvre)) + 'px)'
    }

    const ecrireSessionAuto = async (on) => {
      // null = back to the default (Auto Mode on); false = off for this chat.
      const request = { sessionId: sessionIdCourante(), on: on ? null : false }
      await fetch('/kybernos-auto/session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      }).catch(() => null)
      const state = await lireRoutageSession(request.sessionId)
      if (!state?.ok || request.sessionId !== sessionIdCourante()) return
      garderEtat(state)
      if (panneau !== null) rendrePanneau()
      else appliquerChipAuto(autoIci(state), state)
      if (on && autoIci(state) && observedMenu?.classList.contains('kbmsl-v5')) observedMenu.dispatchEvent(new CustomEvent('kbmsl:auto-selected', { bubbles: true }))
    }

    const openAutoSettings = () => {
      // In the picker (lot 3, 2026-12-18): the sliders button shows the « Auto Mode settings » pane on the right of the list. The Settings
      // page stays the way for the engine's own menu, or a seat that has no such pane.
      if (observedMenu !== null && observedMenu.classList.contains('kbmsl-v5') && observedMenu.isConnected !== false && observedMenu.dataset.autoPane === 'true') {
        observedMenu.dispatchEvent(new CustomEvent('kbmsl:auto-pane', { bubbles: true }))
        return
      }
      try {
        if (typeof window.__KB_SETTINGS_PAGE__ === 'function') window.__KB_SETTINGS_PAGE__(['kybernos-auto', 'ai routing'])
        else document.querySelector('[data-kb="settings-open"], [aria-label*="Settings"]')?.click()
      } catch { /* no settings opener */ }
    }

    const autoIcon = (d) => {
      const ns = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(ns, 'svg')
      const path = document.createElementNS(ns, 'path')
      for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value)
      path.setAttribute('d', d)
      svg.append(path)
      return svg
    }

    const construirePanneau = () => {
      const el = document.createElement('div')
      el.setAttribute('data-kb', 'auto-popover')
      el.className = 'kaa-pop'
      // The native menu reacts to pointer / keyboard: nothing that happens in our row must bubble up to it.
      for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) el.addEventListener(ev, (e) => e.stopPropagation())
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        // « Auto » is picked like any model (owner, 2026-12-08: no switch): a click on the row turns it on for this chat; picking another model turns it off.
        const b = e.target.closest ? e.target.closest('[data-kb="auto-chip-toggle"]') : null
        if (b === null || b.getAttribute('aria-disabled') === 'true' || etatPanneau === null || autoIci(etatPanneau)) return
        ecrireSessionAuto(true)
      })
      return el
    }

    // The row is built ONCE then updated in place: rebuilding it removed the focused button and the native menu closed.
    let refs = null
    const construireRangee = () => {
      panneau.textContent = ''
      const compact = observedMenu?.classList.contains('kbmsl-v5') === true
      // The row itself is the choice, like a model of the list: « Auto », what Kaby did in this chat, a check mark when it is the one in use.
      const ligne = document.createElement('button')
      ligne.type = 'button'
      ligne.className = 'kaa-pop-row kaa-pop-pick'
      ligne.setAttribute('data-kb', 'auto-chip-toggle')
      ligne.setAttribute('role', 'menuitemradio')
      const txt = document.createElement('div')
      const t = document.createElement('b')
      // « Auto Mode », as the mock-up and the pane name it (owner, 2026-12-18): « Auto » alone read as a model.
      t.textContent = 'Auto Mode'
      const sous = document.createElement('small')
      sous.setAttribute('data-kb', 'auto-mode-line')
      txt.append(t, sous)
      const coche = document.createElement('span')
      coche.className = 'kaa-pop-check'
      coche.setAttribute('aria-hidden', 'true')
      if (compact) {
        ligne.append(autoIcon('M3 19 15 7l3 3L6 22zM12 10l3 3M5 3v6M2 6h6M19 2v4m-2-2h4M18 15v6m-3-3h6'))
        coche.append(autoIcon('m4 12 5 5L20 6'))
      } else coche.textContent = '✓'
      // The row must not take the focus on a mouse press: the focus stays in the menu.
      ligne.addEventListener('mousedown', (e) => e.preventDefault())
      ligne.append(txt, coche)
      // Inline links on the Auto block: « How it works » (toggles a short explanation) and « Settings » (opens Settings › AI Routing).
      const links = document.createElement('div')
      links.className = 'kaa-pop-links'
      links.style.cssText = 'display:flex;align-items:center;gap:10px;padding:2px 10px 6px;font-size:11px;opacity:.8'
      const helpBtn = document.createElement('button')
      helpBtn.type = 'button'
      helpBtn.setAttribute('data-kb', 'auto-how-it-works')
      helpBtn.textContent = kt('Comment ça marche', 'How it works')
      helpBtn.style.cssText = 'border:0;background:transparent;color:var(--dsw-alias-state-business-primary);font:inherit;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:2px'
      const setBtn = document.createElement('button')
      setBtn.type = 'button'
      setBtn.setAttribute('data-kb', 'auto-open-settings')
      setBtn.textContent = kt('Réglages', 'Settings')
      setBtn.style.cssText = 'border:0;background:transparent;color:var(--dsw-alias-state-business-primary);font:inherit;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:2px'
      const helpBox = document.createElement('div')
      helpBox.setAttribute('data-kb', 'auto-how-box')
      helpBox.hidden = true
      helpBox.style.cssText = 'margin:0 10px 6px;padding:7px 9px;border-radius:8px;background:var(--dsw-alias-bg-module-platform,rgba(128,128,128,.12));font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary)'
      helpBox.textContent = kt('En mode Auto, Kaby choisit à chaque message le meilleur modèle selon la tâche, le coût et tes règles de confidentialité (local, Europe, ZDR).', 'In Auto mode, Kaby picks the best model for each message based on the task, cost, and your privacy rules (local, Europe, ZDR).')
      helpBtn.addEventListener('mousedown', (e) => e.preventDefault())
      helpBtn.setAttribute('aria-expanded', 'false')
      helpBtn.addEventListener('click', (e) => { e.stopPropagation(); helpBox.hidden = !helpBox.hidden; helpBtn.setAttribute('aria-expanded', String(!helpBox.hidden)) })
      setBtn.addEventListener('mousedown', (e) => e.preventDefault())
      setBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        openAutoSettings()
      })
      if (compact) {
        for (const [button, label, icon] of [
          [helpBtn, kt('Comment fonctionne Auto', 'How Auto works'), 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.5'],
          [setBtn, kt('Réglages Auto', 'Auto settings'), 'M3 5h4m4 0h10M9 2v6m-6 4h11m4 0h3m-5-3v6M3 19h4m4 0h10M9 16v6']
        ]) {
          button.style.cssText = ''
          button.title = label
          button.setAttribute('aria-label', label)
          button.replaceChildren(autoIcon(icon))
        }
        panneau.append(ligne, helpBtn, setBtn, helpBox)
      } else {
        links.append(helpBtn, setBtn)
        panneau.append(ligne, links, helpBox)
      }
      refs = { sous, sw: ligne, coche, compact }
    }

    /** Why AI Routing picked the model, in one short phrase (the host keeps the facts: routing.mjs `pourquoiChoix`). '' when unknown. */
    const raisonChoixTxt = (w) => {
      if (w === null || typeof w !== 'object') return ''
      const n = w.n
      const quoi = {
        pinned: kt('épinglé dans Routage IA', 'pinned in AI Routing'),
        private: kt('données privées : seul un modèle local ou sans conservation peut les voir', 'private data: only a local or no-retention model may see it'),
        budget: kt('ton quota est épuisé : le meilleur modèle gratuit répond', 'your quota is used up: the best free model answers'),
        'top-cheapest': kt('la meilleure qualité au prix le plus bas', 'best quality at the lowest price'),
        cheapest: kt('le moins cher des ' + n + ' modèles assez bons pour cette demande', 'the cheapest of the ' + n + ' models good enough for this request'),
        top: kt('la meilleure qualité pour cette demande', 'the best quality for this request'),
        below: kt('un repli, sous le niveau de qualité visé', 'a fallback, below the quality bar'),
        balance: kt('assez bon pour cette demande, choisi pour le prix et la vitesse', 'good enough for this request, chosen for price and speed')
      }[w.code] || ''
      const champ = { coding: kt('code', 'code'), writing: kt('rédaction', 'writing'), finance: kt('finance', 'finance'), legal: kt('juridique', 'legal'), medical: kt('médical', 'medical'), image: kt('image', 'picture'), video: kt('vidéo', 'video'), generic: '' }[w.field] || ''
      return (champ !== '' ? champ.charAt(0).toUpperCase() + champ.slice(1) + kt(' : ', ': ') : '') + quoi + (typeof w.score === 'number' ? ' (' + kt('qualité ', 'quality ') + Math.round(w.score) + '/100)' : '')
    }

    /** One line on what Auto Mode does in this chat. */
    const ligneAuto = (etat) => {
      if (etat.auto !== true) return kt('Éteint dans Routage IA (Réglages)', 'Off in AI Routing (Settings)')
      if (etat.off === true) return kt('Kaby choisit le modèle pour toi', 'Kaby picks the model for you')
      const d = etat.decision
      if (d && d.notice && d.notice.to) return (d.notice.code === 'KEY_REFUSED' ? whyCles({}, d, kt)[0] + ' → ' : nomCourt(d.notice.from) + kt(' n’a pas répondu → ', ' did not answer → ')) + nomCourt(d.notice.to)
      if (d && d.routed === true && d.pick && whySuiteTxt(d, null, kt) !== '') return whySuiteTxt(d, null, kt)
      if (d && d.routed === true && d.pick) return kt('Kaby a choisi ', 'Kaby picked ') + nomCourt(d.pick) + (raisonChoixTxt(d.pourquoi) !== '' ? ' — ' + raisonChoixTxt(d.pourquoi) : '')
      if (d && d.routed === true && d.pick === null && d.raison === 'local-aucun') return kt('Local seulement : aucun modèle sur cet ordinateur, rien n’est envoyé', 'Local only: no model on this computer, nothing is sent')
      if (d && d.routed === true && d.pick === null && d.raison === 'zdr-aucun') return kt('ZDR seulement : aucun modèle local ou ZDR, rien n’est envoyé', 'ZDR only: no local or ZDR model, nothing is sent')
      if (d && d.routed === true && d.pick === null && d.raison === 'europe-aucun') return kt('Europe seulement : aucun modèle hébergé en Europe, rien n’est envoyé', 'Europe only: no model hosted in Europe, nothing is sent')
      if (d && d.routed === true && d.pick === null && d.raison === 'prive-aucun') return kt('Données privées : aucun modèle local ou ZDR, rien n’est envoyé', 'Private data: no local or ZDR model, nothing is sent')
      if (d && d.cause === 'media') return kt('Image ou vidéo : faite par les outils de création', 'Picture or video: made by the creation tools') + (d.suggested && raisonChoixTxt(d.pourquoi) !== '' ? kt(' — conseillé : ', ' — suggested: ') + nomCourt(d.suggested) + ', ' + raisonChoixTxt(d.pourquoi) : '')
      return kt('Kaby choisit le modèle à ton prochain message', 'Kaby picks the model at your next message')
    }

    const rendrePanneau = () => {
      if (panneau === null || etatPanneau === null) return
      if (refs === null || panneau.contains(refs.sw) === false || refs.compact !== observedMenu?.classList.contains('kbmsl-v5')) construireRangee()
      const on = autoIci(etatPanneau)
      if (refs.compact) observedMenu.dataset.autoEnabled = String(on)
      refs.sw.title = ligneAuto(etatPanneau)
      refs.sous.textContent = refs.compact && etatPanneau.auto === true ? kt('Kaby choisit pour le chat et ses tâches', 'Kaby chooses for the chat and its tasks') : refs.sw.title
      refs.sw.setAttribute('aria-checked', String(on))
      refs.sw.setAttribute('aria-disabled', String(etatPanneau.auto !== true))
      refs.sw.className = 'kaa-pop-row kaa-pop-pick' + (on ? ' on' : '')
      refs.coche.style.visibility = on ? 'visible' : 'hidden'
      appliquerChipAuto(on)
      const menu = menuOuvert()
      if (menu !== null) decaler(menu)
    }

    // « Auto » on the native chip for as long as Auto Mode is on in this chat, also after Kaby picked a model (owner, 2026-12-08: the chip showed
    // the picked model as if it were a choice; what Kaby picked is said in the menu's Auto Mode line). The original text is kept
    // in a dataset and given back. A React re-render can bring back the model's name, so the tick re-applies it.
    // The seat's own label is never written to: it is hidden, and « Auto » is a label of ours beside it. Writing « Auto » into React's text
    // node detached it, so the model picked by hand afterwards showed the PREVIOUS name (recette AR-14, 2026-12-08: « one pick behind »).
    // The chip always reads « Auto · <model> · <thinking> » (owner, 2026-12-10: the model and its thinking mode must show in Auto too, they
    // « sometimes disappear »). They did, for two reasons: the 300 ms tick applied the state read when the menu was last opened, which could be
    // ANOTHER chat's or one from before Kaby picked, and fought the 5 s read of the current chat; and with no decision yet the model was left out.
    // Now the state is kept with the chat it belongs to (`etatChip`), read again when the chat changes, and the model shown is the one Kaby
    // picked, else the chat's current model (the one that will answer).
    const appliquerChipAuto = (on, etat = etatPanneau) => {
      const seat = document.querySelector('[data-kb="model-seat"] .kbmsl-label:not([data-kb="auto-seat-label"])') || document.querySelector('[data-kb="model-seat"] .kbmsl-label')
      if (seat === null || seat.parentElement === null) return
      const eff = seat.parentElement.querySelector('.kbmsl-effort')
      let lab = seat.parentElement.querySelector('[data-kb="auto-seat-label"]')
      if (on === true) {
        if (lab === null) {
          lab = document.createElement('span')
          lab.className = seat.className
          lab.setAttribute('data-kb', 'auto-seat-label')
          seat.after(lab)
        }
        const d = etat !== null && etat !== undefined ? etat.decision : null
        const choisi = d && d.notice && d.notice.to ? d.notice.to : (d && d.routed === true && d.pick ? d.pick : null)
        // The seat's own (hidden) label names the chat's current model: after a pick it is the picked one.
        const nomSiege = (seat.textContent || '').trim()
        const siegeOk = nomSiege !== '' && nomSiege !== 'Auto' && !/^(select model|choisir un modèle)$/i.test(nomSiege)
        const nomModele = siegeOk ? nomSiege : (choisi !== null ? nomCourt(choisi) : '')
        // The thinking mode: the seat's own caption (« High », « Off »), said so that « Off » never reads as Auto switched off.
        const effTxt = eff !== null ? (eff.textContent || eff.getAttribute('data-kb-eff') || '').trim() : ''
        if (eff !== null && effTxt !== '') eff.setAttribute('data-kb-eff', effTxt)
        const reflexion = effTxt === '' ? '' : (/^(off|none|aucun|désactiv)/i.test(effTxt) ? kt('sans réflexion', 'no thinking') : kt('réflexion ', 'thinking ') + effTxt.toLowerCase())
        const pourquoi = d && d.routed === true ? raisonChoixTxt(d.pourquoi) : ''
        const titre = (choisi !== null ? kt('Kaby a choisi ', 'Kaby picked ') + nomModele : kt('Mode Auto · modèle de ce chat : ', 'Auto Mode · this chat\'s model: ') + (nomModele || '—')) + (reflexion !== '' ? ' · ' + reflexion : '') + (pourquoi !== '' ? '\n' + pourquoi : '')
        const etroit = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth <= 480
        const fin = [nomModele, reflexion].filter((x) => x !== '').join(' · ')
        const texte = 'Auto|' + (etroit ? nomModele : fin) + '|' + titre
        if (lab.getAttribute('data-txt') !== texte) {
          lab.setAttribute('data-txt', texte)
          lab.textContent = 'Auto'
          if (fin !== '') {
            const m = document.createElement('span')
            m.setAttribute('data-kb', 'auto-seat-model')
            m.style.cssText = 'opacity:.6;font-size:12px;font-weight:400;margin-left:4px'
            m.textContent = '· ' + fin
            if (etroit === true && nomModele !== '') m.textContent = '· ' + nomModele
            lab.appendChild(m)
          }
          lab.title = titre
        }
        seat.parentElement.setAttribute('data-kb-auto', '1')
        seat.parentElement.title = titre
        seat.style.display = 'none'
        if (eff !== null) eff.style.display = 'none'
      } else {
        if (lab !== null) lab.remove()
        seat.parentElement.removeAttribute('data-kb-auto')
        seat.style.display = ''
        if (eff !== null) eff.style.display = ''
      }
    }

    // « 100 % privé »: a badge beside the model picker of the composer, while the switch is on (nothing then leaves the person's machines).
    const appliquerBadgePrive = (on) => {
      const siege = document.querySelector('[data-kb="model-seat"]')
      let b = document.querySelector('[data-kb="private-all-badge"]')
      if (on !== true || siege === null || siege.parentElement === null) { if (b !== null) b.remove(); return }
      if (b === null) {
        b = document.createElement('span')
        b.setAttribute('data-kb', 'private-all-badge')
        b.className = 'kaa-privebadge'
        b.setAttribute('role', 'status')
        b.textContent = kt('100 % privé', '100 % private')
        b.title = kt('Aucun appel IA ne sort de tes machines : Mon GPU et cet ordinateur seulement (Réglages › Routage IA).', 'No AI call leaves your machines: My GPU and this computer only (Settings › AI Routing).')
      }
      if (b.previousSibling !== siege) siege.after(b)
    }

    // The routing state of the chat on screen, kept WITH its chat id: a state of another chat is never applied.
    let etatChip = null
    let lectureChip = null
    const lireChip = (sid) => {
      if (lectureChip === sid) return
      lectureChip = sid
      lireRoutageSession(sid).then((st) => {
        if (lectureChip === sid) lectureChip = null
        if (st && st.ok === true) {
          appliquerBadgePrive(st.privateAll === true)
          etatChip = { sid, etat: st }
          if (sid === sessionIdCourante()) {
            if (refs?.compact) { etatPanneau = st; rendrePanneau() }
            else appliquerChipAuto(autoIci(st), st)
          }
        }
      }).catch(() => { if (lectureChip === sid) lectureChip = null })
    }
    const garderEtat = (j) => { etatPanneau = j; etatChip = { sid: sessionIdCourante(), etat: j } }

    const retirerPanneau = () => {
      detachMenu()
      if (panneau !== null) { panneau.remove(); panneau = null }
      etatPanneau = null
      refs = null
    }

    // Picking another model in the native menu: Auto Mode goes off for this chat (the engine keeps that model).
    // The Effort choices and the two submenu openers are not a model pick.
    const EFFORT = /^(effort|model|modèle|auto|low|medium|high|max|minimal|none|off|faible|moyen|élevé|default)\b/i
    // V5 rows preview the model. Only the successful commit is a manual choice.
    const modelConfirmed = (event) => {
      if (event?.detail?.sessionId && event.detail.sessionId !== sessionIdCourante()) return
      const state = etatChip?.sid === sessionIdCourante() ? etatChip.etat : null
      if (state === null || autoIci(state)) ecrireSessionAuto(false)
    }
    const surChoixModele = (e) => {
      try {
        if (etatPanneau === null || !autoIci(etatPanneau)) return
        if (e.target?.closest?.('.kbmsl-menu.kbmsl-v5')) return
        const it = e.target && e.target.closest ? e.target.closest('[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],[role="menuitem"]') : null
        if (it === null || (panneau !== null && panneau.contains(it)) || it.getAttribute('aria-haspopup')) return
        if (it.closest('[role="menu"]') === null) return
        const t = (it.textContent || '').trim()
        if (t === '' || EFFORT.test(t)) return
        ecrireSessionAuto(false)
      } catch (err) { /* never in the way of the menu */ }
    }

    const tictacComposer = () => {
      try {
        const sidIci = sessionIdCourante()
        if (etatChip !== null && etatChip.sid === sidIci) appliquerChipAuto(autoIci(etatChip.etat), etatChip.etat)
        else lireChip(sidIci)
        const menu = menuOuvert()
        if (menu === null) { if (panneau !== null) retirerPanneau(); return }
        // De-duplication: several instances of the client (hot reloads) may each attach their panel; only ours is kept.
        for (const ex of menu.querySelectorAll('[data-kb="auto-popover"]')) if (ex !== panneau) ex.remove()
        if (!dansMenu(menu)) {
          if (chargement === true) return
          chargement = true
          lireRoutageSession(sessionIdCourante()).then((j) => {
            chargement = false
            const m = menuOuvert()
            if (j === null || j.ok !== true || m === null || sidIci !== sessionIdCourante()) return
            garderEtat(j)
            if (panneau === null) panneau = construirePanneau()
            placer(m)
            rendrePanneau()
          }).catch(() => { chargement = false })
        } else {
          placer(menu)
          decaler(menu)
        }
      } catch (e) { /* DOM in transition: next tick */ }
    }

        // ── 2. the dedicated Settings section ───────────────────────────────
    // The page shows the first rows of the health table and folds the rest (« all models » can list a hundred).
    const SANTE_VISIBLE = 8
    // Why the host refused a typed list, in the person's language (it answers with a code and the entries at fault).
    const refusTxt = (j) => {
      const code = j !== null && typeof j === 'object' ? String(j.code || '') : ''
      const brut = j !== null && typeof j === 'object' && Array.isArray(j.cles) && j.cles.length > 0 ? String(j.cles[0]) : ''
      const x = brut.length > 60 ? brut.slice(0, 57) + '…' : brut
      if (code === 'liste-forme') return kt('« ' + x + ' » n’est pas de la forme fournisseur/modèle (par exemple openrouter/anthropic/claude-sonnet-4.5).', '“' + x + '” is not a provider/model name (for example openrouter/anthropic/claude-sonnet-4.5).')
      if (code === 'liste-inconnu') return kt('« ' + x + ' » n’est pas un modèle que tu as configuré. Choisis-en un dans la liste, ou ajoute-le d’abord dans Fournisseur IA et modèles.', '“' + x + '” is not a model you have configured. Pick one from the list, or add it first in AI Providers and Models.')
      if (code === 'liste') return kt('La liste est trop longue (200 au plus) ou contient un doublon.', 'The list is too long (200 at most) or has a duplicate.')
      if (code === 'exclus') return kt('Trop de modèles retirés d’Auto Mode, ou un doublon.', 'Too many models left out of Auto Mode, or a duplicate.')
      if (code === 'liste-type') return kt('La liste doit être une suite de noms de modèles (200 caractères au plus chacun).', 'The list must be a series of model names (200 characters at most each).')
      // The other refusals of the settings route: the host sends a code and an English sentence, the page words the code (L1-06).
      if (code === 'scope') return kt('Ce choix n’existe pas : prends « Tous les modèles », « Modèles gratuits » ou « Ma liste ».', 'That choice does not exist: pick “All models”, “Free models” or “My list”.')
      if (code === 'routage') return kt('Le routage automatique attend « activé » ou « désactivé ».', 'Automatic routing expects on or off.')
      if (code === 'failover') return kt('Le repli du chat attend « activé » ou « désactivé ».', 'Chat fallback expects on or off.')
      if (code === 'classifieur') return kt('Le classifieur attend un nom de modèle de 200 caractères au plus.', 'The classifier expects a model name of 200 characters at most.')
      if (code === 'settings-illisible') return kt('Rien n’a été enregistré : settings.json est illisible ou n’est pas un objet JSON valide. Répare-le ou supprime-le (une copie du fichier abîmé est gardée à côté quand c’est possible), puis enregistre à nouveau.', 'Nothing was saved: settings.json cannot be read or is not a valid JSON object. Fix or remove it (a copy of the damaged file is kept next to it when possible), then save again.')
      if (['decider', 'decider-model', 'local-model', 'bias', 'triangle', 'mode', 'pins', 'routingPrivate', 'routingAskPaidMedia', 'routingAuto', 'routingZdr', 'routingPrivateList', 'routingZdrAll', 'routingEuOnly'].indexOf(code) >= 0) return kt('Ce réglage du routage n’accepte pas cette valeur.', 'This routing setting does not take that value.')
      if (code === 'texte') return kt('Tape une demande d’abord.', 'Type a request first.')
      if (code === 'ecriture') return kt('Réglage non enregistré : ', 'Setting not saved: ') + (typeof j.erreur === 'string' ? j.erreur : '')
      if (code === 'llm-indisponible') return kt('Le service de modèles de Kybernos n’est pas disponible : rien à vérifier pour l’instant.', 'Kybernos’s model service is not available: nothing can be checked right now.')
      // A code this page does not know (a newer host) keeps the host's own sentence; no sentence at all is a plain refusal.
      return j !== null && typeof j === 'object' && j.erreur ? String(j.erreur) : kt('Refusé.', 'Rejected.')
    }
    /** The delegations' settings (routing of delegated tasks, chat fallback, classifier, model health), folded under « Advanced
     *  settings » of the AI Routing page: no head of its own. */
    const KbAutoSettings = () => {
      const etatPair = React.useState(null)
      const etat = etatPair[0]
      const setEtat = etatPair[1]
      const ajouterPair = React.useState('')
      const ajouter = ajouterPair[0]
      const setAjouter = ajouterPair[1]
      const msgPair = React.useState('')
      const msg = msgPair[0]
      const setMsg = msgPair[1]
      // The typed list says why an entry was refused, under its own field (the banner at the bottom of the page is for the rest).
      const refusPair = React.useState('')
      const refus = refusPair[0]
      const setRefus = refusPair[1]
      // The models of the profile, for the picker and the check of what is typed.
      const modelesPair = React.useState(null)
      const modeles = modelesPair[0]
      const setModeles = modelesPair[1]
      const toutPair = React.useState(false)
      const toutVoir = toutPair[0]
      const setToutVoir = toutPair[1]

      const maintenantPair = React.useState(Date.now())
      const maintenant = maintenantPair[0]
      const setMaintenant = maintenantPair[1]
      const sondagePair = React.useState(false)
      const sondage = sondagePair[0]
      const setSondage = sondagePair[1]
      // The state could not be read (the host half does not answer: DSH not restarted after an update, a route that fails):
      // the page used to stay on a bare « … » for ever. `echec` turns it into a sentence with a Retry.
      const echecPair = React.useState(false)
      const echec = echecPair[0]
      const setEchec = echecPair[1]
      const lire = () => lireEtat('').then((j) => { if (j && j.ok === true) { setEtat(j); setEchec(false) } else setEchec(true) })
      // Re-read every 60 s (intervalS) + a one-second clock for « Last check N s ago ».
      React.useEffect(() => {
        lire()
        fetch('/kybernos-auto/models').then((r) => r.json()).then((j) => { if (j && j.ok === true && Array.isArray(j.models)) setModeles(j.models) }).catch(() => { /* a host without the route: the picker is empty */ })
        const relecture = setInterval(lire, 60000)
        const horloge = setInterval(() => setMaintenant(Date.now()), 1000)
        return () => { clearInterval(relecture); clearInterval(horloge) }
      }, [])

      if (etat === null && echec === true) {
        return h('div', { className: 'kaa-embed', 'data-kb': 'auto-settings' },
          h('div', { className: 'kaa-down', 'data-kb': 'auto-down', role: 'alert' },
            h('span', null, kt(
              'L’assistant de cette page ne répond pas. Si l’appli vient d’être mise à jour, redémarre-la, puis appuie sur Réessayer.',
              'This page’s helper is not answering. If the app was just updated, restart it, then press Retry.')),
            h('button', { type: 'button', className: 'kaa-ajout-btn', 'data-kb': 'auto-retry', onClick: () => { setEchec(false); lire() } }, kt('Réessayer', 'Retry'))))
      }
      if (etat === null) return h('div', { className: 'kaa-embed', 'data-kb': 'auto-settings' }, '…')

      const ecrire = (patch) => {
        fetch('/kybernos-auto/settings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch)
        }).then((r) => r.json()).then((j) => {
          if (j && j.ok === true) { setEtat(j); setMsg('') } else setMsg(refusTxt(j))
        }).catch((e) => setMsg(String(e && e.message ? e.message : e)))
      }
      // The typed list: the answer comes back to the field that asked, with the host's reason in the person's language.
      const ecrireListe = (patch) => fetch('/kybernos-auto/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch)
      }).then((r) => r.json()).then((j) => {
        if (j && j.ok === true) { setEtat(j); setMsg(''); setRefus(''); return true }
        setRefus(refusTxt(j))
        return false
      }).catch((e) => { setRefus(String(e && e.message ? e.message : e)); return false })
      // "Check now": the host asks every whitelist model a real, tiny question (the verdict cache is bypassed); a model whose
      // problem was fixed (a key, say) comes back at once instead of waiting for its pause to end.
      const sonder = () => {
        setSondage(true)
        setMsg('')
        fetch('/kybernos-auto/probe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
          // A DSH started before the probe route existed answers 404: say what to do instead of a JSON parse error.
          .then((r) => (r.status === 404 ? Promise.reject(new Error(kt('L’appli n’a pas encore chargé cette version : redémarre-la.', 'The app has not loaded this version yet: restart it.'))) : r.json()))
          .then((j) => { setSondage(false); if (j && j.ok === true) setEtat(j); else setMsg(refusTxt(j)) })
          .catch((e) => { setSondage(false); setMsg(String(e && e.message ? e.message : e)) })
      }
      const scope = etat.scope === 'free' || etat.scope === 'custom' ? etat.scope : 'all'
      const typee = Array.isArray(etat.explicite) ? etat.explicite : (scope === 'custom' ? etat.whitelist : [])
      const retirer = (m) => ecrireListe({ autoWhitelist: typee.filter((x) => x !== m) })
      const ajouterModele = () => {
        const m = ajouter.trim()
        if (m === '') return
        if (typee.indexOf(m) !== -1) { setRefus(kt('« ' + m + ' » est déjà dans la liste.', '“' + m + '” is already in the list.')); return }
        // The profile is known: say at once what is not in it, before asking the host (which says the same, and judges the form).
        if (Array.isArray(modeles) && modeles.length > 0 && modeles.every((x) => x.cle !== m)) { setRefus(refusTxt({ code: 'liste-inconnu', cles: [m] })); return }
        ecrireListe({ autoWhitelist: typee.concat([m]) }).then((fait) => { if (fait) setAjouter('') })
      }
      const choisirScope = (s) => {
        if (s === scope) return
        setRefus('')
        ecrire({ autoScope: s })
      }

      const failoverInfo = etat.failover !== undefined && etat.failover !== null ? etat.failover : { enabled: false, last: null }
      const failoverOn = failoverInfo.enabled === true
      const failoverLast = failoverInfo.last !== undefined ? failoverInfo.last : null
      const total = typeof etat.total === 'number' ? etat.total : etat.sante.length
      const disponibles = typeof etat.disponibles === 'number' ? etat.disponibles : etat.sante.filter((v) => v.etat !== 'down').length
      const lignes = toutVoir ? etat.sante : etat.sante.slice(0, SANTE_VISIBLE)
      const scopes = [['all', kt('Tous les modèles', 'All models')], ['free', kt('Modèles gratuits', 'Free models')], ['custom', kt('Ma liste', 'My list')]]
      const scopeAide = {
        all: kt('Tous les modèles des fournisseurs que tu as connectés. Un modèle ajouté plus tard est pris en compte tout seul.', 'Every model of the providers you connected. A model you add later is included by itself.'),
        free: kt('Seulement ceux qui ne coûtent rien : les modèles Free LLMs, ceux marqués « :free » et les modèles locaux.', 'Only the ones that cost nothing: the Free LLMs models, the ones marked “:free” and local models.'),
        custom: kt('Seulement les modèles que tu choisis ci-dessous. L’ordre de la liste est l’ordre de repli.', 'Only the models you pick below. The list order is the fallback order.')
      }
      const etatCourt = scope !== 'custom' && total === 0
        ? kt('Aucun modèle connecté pour l’instant : connecte Kybernos Cloud ou ajoute un fournisseur (Fournisseur IA et modèles), Auto s’en servira.', 'No model is connected yet: connect Kybernos Cloud or add a provider (AI Providers and Models) and Auto will use it.')
        : (total === 0
          ? kt('Ta liste est vide : le modèle de la session sera utilisé.', 'Your list is empty: the session model will be used.')
          : total + (total > 1 ? kt(' modèles autorisés', ' models allowed') : kt(' modèle autorisé', ' model allowed')) + ' · ' + disponibles + kt(' répondent', ' answering'))
      return h('div', { className: 'kaa-embed', 'data-kb': 'auto-settings' },
        h('div', { className: 'kaa-ligne' },
          h('div', { className: 'kaa-ligne-txt' },
            h('b', null, kt('Routage des tâches déléguées', 'Routing of delegated tasks')),
            h('span', null, kt('Activé : les tâches déléguées passent par le routage dans toutes les sessions. Désactivé : elles gardent le modèle choisi.', 'On: delegated tasks go through routing in every session. Off: they keep the chosen model.'))),
          h('button', {
            type: 'button', className: 'kaa-switch-btn' + (etat.global === true ? ' on' : ''), 'data-kb': 'auto-global-toggle', role: 'switch',
            'aria-checked': String(etat.global === true), 'aria-label': kt('Routage automatique', 'Automatic routing'),
            onClick: () => ecrire({ autoRouting: etat.global !== true })
          }, h('span', null))),
        h('div', { className: 'kaa-ligne kaa-ligne-modeles' },
          h('div', { className: 'kaa-ligne-txt' },
            h('b', null, kt('Modèles qu’Auto peut utiliser', 'Models Auto may use')),
            h('span', { 'data-kb': 'auto-scope-help' }, scopeAide[scope]),
            h('span', { className: 'kaa-etat', 'data-kb': 'auto-state-line' }, etatCourt)),
          h('div', { className: 'kaa-chips-col' },
            h('div', { className: 'kaa-seg', role: 'radiogroup', 'aria-label': kt('Modèles qu’Auto peut utiliser', 'Models Auto may use'), 'data-kb': 'auto-scope' },
              scopes.map((x) => h('button', {
                key: x[0], type: 'button', role: 'radio', 'aria-checked': String(scope === x[0]), className: 'kaa-seg-btn' + (scope === x[0] ? ' on' : ''),
                'data-kb': 'auto-scope-' + x[0], onClick: () => choisirScope(x[0])
              }, x[1]))),
            scope === 'custom'
              ? h(React.Fragment, null,
                h('div', { className: 'kaa-chips', 'data-kb': 'auto-whitelist-chips' },
                  typee.length === 0
                    ? h('span', { className: 'kaa-vide' }, kt('Aucun modèle — le modèle de session sera utilisé', 'No model — the session model will be used'))
                    : typee.map((m) => h('span', { className: 'kaa-chip', key: m },
                      m, h('button', { type: 'button', 'data-kb': 'auto-whitelist-remove', onClick: () => retirer(m), 'aria-label': 'Remove ' + m }, '×')))),
                h('div', { className: 'kaa-ajout' },
                  h('input', {
                    className: 'kaa-ajout-in', 'data-kb': 'auto-whitelist-add', type: 'text', list: 'kaa-modeles', autoComplete: 'off', spellCheck: false,
                    'aria-invalid': refus !== '' ? 'true' : 'false', 'aria-describedby': refus !== '' ? 'kaa-refus' : undefined,
                    // Short enough for the field (the old text was cut after "pick from the"); the whole hint is the tooltip.
                    placeholder: kt('fournisseur/modèle — cherche', 'provider/model — search'),
                    title: kt('Tape pour chercher parmi tes modèles configurés, ou écris fournisseur/modèle.', 'Type to search your configured models, or write provider/model.'), value: ajouter,
                    onChange: (ev) => { setAjouter(ev.target.value); if (refus !== '') setRefus('') },
                    onKeyDown: (ev) => { if (ev.key === 'Enter') ajouterModele() }
                  }),
                  h('datalist', { id: 'kaa-modeles' }, (Array.isArray(modeles) ? modeles : []).filter((x) => typee.indexOf(x.cle) === -1).map((x) => h('option', { key: x.cle, value: x.cle }))),
                  // Add does nothing with an empty field: it says so (greyed, with the reason) instead of looking pressable and staying silent.
                  h('button', {
                    type: 'button', className: 'kaa-ajout-btn', 'data-kb': 'auto-whitelist-add-btn', onClick: ajouterModele, disabled: ajouter.trim() === '',
                    title: ajouter.trim() === '' ? kt('Choisis ou tape un modèle d’abord', 'Pick or type a model first') : undefined
                  }, kt('Ajouter', 'Add'))),
                refus !== '' ? h('p', { className: 'kaa-refus', id: 'kaa-refus', role: 'alert', 'data-kb': 'auto-whitelist-error' }, refus) : null)
              : null)),
        h('div', { className: 'kaa-avance', 'data-kb': 'auto-advanced-body' },
          h('div', { className: 'kaa-cache' },
            h('span', { 'aria-hidden': 'true' }, '⚡ '),
            h('span', null, kt('Optimisé cache : ', 'Cache-optimized: '), kt(
              "le modèle de session n'est jamais changé ; seules les délégations sont routées (sauf si le repli du chat, plus bas, est activé). Auto garde le modèle dont le cache est chaud et ne bascule que sur meilleur choix ou panne.",
              "the session model is never switched; only delegated work is routed (unless the chat fallback, below, is on). Auto keeps the warm-cache model and only switches on a clearly better fit or failure."))),
          h('div', { className: 'kaa-ligne' },
            h('div', { className: 'kaa-ligne-txt' },
              h('b', null, kt('Repli du chat', 'Chat fallback')),
              h('span', null, kt(
                'Activé : quand le modèle de ton chat ne peut pas répondre (clé refusée, fournisseur en panne), le chat passe au modèle suivant de la liste dès l\'essai suivant, puis le tien revient après une pause. Le modèle de repli peut avoir un autre coût. Un chat choisi par Auto Mode a ses propres replis. Désactivé par défaut.',
                'On: when your chat\'s own model cannot answer (key refused, provider down), the chat moves to the next model of the list from the next attempt, then yours comes back after a pause. The fallback model may cost differently. A chat Auto Mode picked for has its own fallbacks. Off by default.')),
              failoverOn && failoverLast !== null
                ? h('span', { className: 'kaa-why', 'data-kb': 'auto-failover-last' },
                  kt('Dernier repli : ', 'Last fallback: '), failoverLast.from, ' → ', failoverLast.to, ' (', failoverLast.code, ') · ',
                  Math.max(0, Math.round((maintenant - failoverLast.at) / 1000)) + ' s', kt(' plus tôt', ' ago'))
                : null),
            h('button', {
              type: 'button', className: 'kaa-switch-btn' + (failoverOn ? ' on' : ''), 'data-kb': 'auto-failover-toggle', role: 'switch',
              'aria-checked': String(failoverOn), 'aria-label': kt('Repli du chat', 'Chat fallback'),
              onClick: () => ecrire({ autoFailover: !failoverOn })
            }, h('span', null))),
          h('div', { className: 'kaa-ligne' },
            h('div', { className: 'kaa-ligne-txt' },
              h('b', null, kt('Classifieur', 'Classifier')),
              h('span', null, kt('Le modèle local qui choisit la classe avant routage — il ne voit que le message courant, jamais l\'historique. Vide par défaut : les règles décident, et un message qu\'elles ne reconnaissent pas est traité comme du chat.', 'The local model that picks the class before routing — it only sees the current message, never the history. Empty by default: the rules decide, and a message they do not recognise is routed as chat.'))),
            h('input', {
              className: 'kaa-classifier', 'data-kb': 'auto-classifier-input', type: 'text',
              placeholder: 'ollama-local/tev1:0.8b', value: etat.classifier,
              onChange: (ev) => setEtat({ ...etat, classifier: ev.target.value }),
              onBlur: () => ecrire({ autoClassifier: etat.classifier })
            })),
          h('div', { className: 'kaa-sante', 'data-kb': 'auto-health' },
            h('div', { className: 'kaa-sante-tete' },
              h('b', null, kt('Santé locale', 'Local health'))),
            etat.sante.length === 0
              ? h('p', { className: 'kaa-vide' }, kt('Aucun modèle dans la liste.', 'No model in the list.'))
              : h('table', { className: 'kaa-table' },
                h('thead', null, h('tr', null,
                  h('th', null, kt('Modèle', 'Model')), h('th', null, kt('Latence', 'Latency')),
                  h('th', null, kt('Erreurs', 'Errors')), h('th', null, kt('Cache hit', 'Cache hit')))),
                h('tbody', null, lignes.map((s) => h('tr', { key: s.modele, className: s.etat === 'down' ? 'out' : '' },
                  h('td', null,
                    h('span', { className: 'kaa-dot ' + (s.etat === 'down' ? 'down' : (s.etat === 'degrade' ? 'warn' : 'ok')) }),
                    ' ', s.modele.split('/').pop(),
                    etat.chaud === s.modele ? h('span', { className: 'kaa-warm', 'data-kb': 'auto-warm-cache' }, kt('cache chaud', 'warm cache')) : null,
                    h('small', { 'data-kb': 'auto-health-status' },
                      statutTxt(s, maintenant),
                      s.calls > 0 ? ' · ' + s.calls + ' ' + (s.calls > 1 ? kt('appels', 'calls') : kt('appel', 'call')) : ''),
                    s.etat !== 'ok' && s.etat !== 'jamais' && s.lastError && s.lastError.message
                      ? h('small', { className: 'kaa-why', 'data-kb': 'auto-health-why', title: pourquoiTxt(s.lastError) }, pourquoiTxt(s.lastError))
                      : null),
                  h('td', null, s.lastLatencyMs !== null && s.lastLatencyMs !== undefined ? (s.lastLatencyMs / 1000).toFixed(1) + ' s' : '—'),
                  h('td', null, s.erreurPct !== null ? s.erreurPct + '%' : '—'),
                  h('td', null, s.cacheHitPct !== null && s.cacheHitPct !== undefined
                    ? h('span', null, s.cacheHitPct + '%', h('span', { className: 'kaa-bar' }, h('i', { style: { width: s.cacheHitPct + '%' } })))
                    : '—'))))),
            etat.sante.length > SANTE_VISIBLE
              ? h('button', { type: 'button', className: 'kaa-recheck', 'data-kb': 'auto-health-more', onClick: () => setToutVoir(!toutVoir) },
                toutVoir ? kt('Voir moins', 'Show fewer') : kt('Voir les ' + etat.sante.length + ' modèles', 'Show all ' + etat.sante.length + ' models'))
              : null,
            h('div', { className: 'kaa-meta' },
              h('span', { 'data-kb': 'auto-last-check' }, kt('Dernière lecture il y a ', 'Last check '),
                Math.max(0, Math.round((maintenant - (etat.checkedAt || maintenant)) / 1000)) + ' s',
                kt(' · toutes les ', ' ago · every '), (etat.intervalS || 60) + ' s'),
              h('button', { type: 'button', className: 'kaa-recheck', 'data-kb': 'auto-health-recheck', disabled: sondage, onClick: sonder }, sondage ? kt('Vérification…', 'Checking…') : kt('Vérifier maintenant', 'Check now'))),
            h('p', { className: 'kaa-note' }, kt(
              'Avant de choisir, Auto interroge les candidats (une vraie question minuscule, verdict gardé ' + (etat.ttlSondeS || 60) + ' s) et ne propose que des modèles qui répondent, avec jusqu’à ' + (etat.plafond || 10) + ' replis ordonnés. « Vérifier maintenant » interroge les ' + (etat.sondeMax || 20) + ' premiers de la liste. Latence, erreurs et cache hit viennent des délégations qui rapportent leur issue ; « — » tant qu’aucune n’a rapporté.',
              'Before choosing, Auto asks the candidates a real, tiny question (the verdict is kept for ' + (etat.ttlSondeS || 60) + ' s) and only offers models that answer, with up to ' + (etat.plafond || 10) + ' ordered fallbacks. “Check now” asks the first ' + (etat.sondeMax || 20) + ' of the list. Latency, errors and cache hit come from delegations that report their outcome; "—" until one has.')))),
        msg !== '' ? h('p', { className: 'kaa-err' }, msg) : null)
    }

        // ── 2. the « AI Routing » Settings page ─────────────────────────────────
    const CHAMPS = { generic: ['Général', 'General'], finance: ['Finance', 'Finance'], legal: ['Juridique', 'Legal'], medical: ['Médical', 'Medical'], coding: ['Code', 'Coding'], writing: ['Rédaction', 'Writing'], image: ['Image', 'Image'], video: ['Vidéo', 'Video'] }
    const NIVEAUX = { draft: ['Brouillon', 'Draft'], normal: ['Normal', 'Normal'], expert: ['Expert', 'Expert'] }
    const champTxt = (f) => { const t = CHAMPS[f] || CHAMPS.generic; return kt(t[0], t[1]) }
    const niveauTxt = (l) => { const t = NIVEAUX[l] || NIVEAUX.normal; return kt(t[0], t[1]) }
    const exemples = () => [
      kt('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR', 'Analyse my company’s 2025 balance sheet: liquidity ratio and working capital'),
      kt('Brouillon de logo pour une boulangerie', 'Draft a logo for a bakery'),
      kt('Quelle heure est-il à Tokyo ?', 'What time is it in Tokyo?'),
      kt('Corrige ce bug dans mon projet', 'Fix this bug in my project'),
      kt('Relis ce contrat de bail commercial, clauses à risque', 'Review this commercial lease, risky clauses'),
      kt('Vérifie cette carte d’identité', 'Check this identity card')
    ]
    const prixTxt = (x) => {
      if (x.tarif !== null && x.tarif !== undefined && x.tarif.source === 'gpu') return kt('Mon GPU', 'My GPU')
      if (x.prix === null || x.prix === undefined) return '—'
      if (x.unite === 'image') return '$' + x.prix.toFixed(x.prix < 0.01 ? 3 : 2) + kt(' / image', ' an image')
      if (x.unite === 'second') return '$' + x.prix.toFixed(2) + ' / s'
      if (x.abonnement) return kt('abonnement', 'plan')
      if (x.prix === 0) return '$0'
      return (x.prixEstime ? '~' : '') + '$' + (x.prix < 1 ? x.prix.toFixed(2) : x.prix.toFixed(1)) + ' / M'
    }
    const usd = (v) => (v === 0 ? '$0' : (v < 0.001 ? '$' + v.toFixed(5) : (v < 0.1 ? '$' + v.toFixed(4) : (v < 10 ? '$' + v.toFixed(3) : '$' + v.toFixed(1)))))
    /** What one question costs on a model (owner, 2026-12-08: « the price of the question, and the full price input, output, cache »): the median request of
     *  this computer's chats (its whole context, the part read from the cache, the answer) at the model's full price. Null when the price is unknown. */
    const coutQuestion = (x, rq) => {
      const t = x !== null && x !== undefined ? x.tarif : null
      if (t === null || t === undefined || rq === null || rq === undefined || x.unite !== 'M') return null
      if (x.abonnement) return 0
      const lus = Math.min(rq.input, rq.cached || 0)
      return ((rq.input - lus) * t.in + lus * (t.cache !== null && t.cache !== undefined ? t.cache : t.in) + (rq.output || 0) * t.out) / 1e6
    }
    // « Mon GPU » has no price per token: the task is billed by the second from the credits, never « $0 ».
    const estGpu = (x) => x !== null && x !== undefined && x.tarif !== null && x.tarif !== undefined && x.tarif.source === 'gpu'
    const parQuestion = (x, rq) => (estGpu(x) ? kt('à la seconde, sur tes crédits', 'by the second, from your credits') : coutTxt(x, rq) + kt(' la question', ' a question'))
    const coutTxt = (x, rq) => { if (estGpu(x)) return kt('facturé à la seconde sur tes crédits', 'billed by the second from your credits'); const c = coutQuestion(x, rq); return c === null ? prixTxt(x) : ((x.tarif.source === 'aa' || x.tarif.cacheEstime ? '~' : '') + usd(c)) }
    const tarifTxt = (x) => {
      const t = x !== null && x !== undefined ? x.tarif : null
      if (t === null || t === undefined) return ''
      if (t.source === 'gpu') return kt('Mon GPU : payé sur tes crédits, à la seconde', 'My GPU: paid from your credits, by the second')
      if (t.source === 'local' || t.source === 'free') return t.source === 'local' ? kt('Sur cet ordinateur : gratuit', 'On this computer: free') : kt('Gratuit', 'Free')
      const m = (v) => (v === null || v === undefined ? '—' : '$' + (v < 0.1 ? v.toFixed(3) : v.toFixed(2)))
      return kt('Entrée ', 'Input ') + m(t.in) + ' · ' + kt('Sortie ', 'Output ') + m(t.out) + ' · ' + kt('Cache ', 'Cache ') + (t.cacheEstime ? '~' : '') + m(t.cache) + ' / M' +
        (t.source === 'kybernos' ? kt(' · facturé par Kybernos', ' · billed by Kybernos') : kt(' · prix Artificial Analysis', ' · Artificial Analysis price'))
    }
    const requeteTxt = (rq) => rq === null || rq === undefined ? '' : (rq.n > 0
      ? kt('Une question = ta demande médiane sur cet ordinateur : ' + Math.round(rq.input / 1000) + ' k jetons envoyés (contexte compris), ' + Math.round((rq.cached || 0) / 1000) + ' k lus du cache, ' + rq.output + ' reçus (' + rq.n + ' demandes).', 'One question = the median request on this computer: ' + Math.round(rq.input / 1000) + 'k tokens sent (context included), ' + Math.round((rq.cached || 0) / 1000) + 'k read from the cache, ' + rq.output + ' received (' + rq.n + ' requests).')
      : kt('Une question = un premier message typique : 60 k jetons envoyés (le contexte de Kybernos), 300 reçus. Mesuré sur tes chats dès qu’il y en a.', 'One question = a typical first message: 60k tokens sent (Kybernos’s context), 300 received. Measured on your chats once there are some.'))
    const raisonTxt = (d) => {
      const r = d.raison
      if (r === 'prive-aucun') return kt('Données privées et aucun modèle local ou ZDR : Kaby te demande avant d’envoyer quoi que ce soit.', 'Private data and no local or ZDR model: Kaby asks you before sending anything.')
      if (r === 'zdr-aucun') return kt('Option « ZDR seulement » : aucun modèle de cet ordinateur ni fournisseur ZDR, donc rien n’est choisi ni envoyé.', '“ZDR only” option: no model on this computer and no ZDR provider, so nothing is picked or sent.')
      if (r === 'europe-aucun') return kt('Option « Hébergé en Europe » : aucun modèle de cet ordinateur ni fournisseur européen, donc rien n’est choisi ni envoyé.', '“Hosted in Europe” option: no model on this computer and no European provider, so nothing is picked or sent.')
      if (r === 'local-aucun') return kt('Mode « local seulement » : aucun des modèles que le routage peut prendre ne tourne sur cet ordinateur, donc rien n’est choisi.', '“Local only” mode: none of the models AI Routing may pick runs on this computer, so nothing is picked.')
      if (r === 'aucun') return kt('Aucun modèle noté pour ce domaine : le modèle du chat reste.', 'No scored model for this field: the chat keeps its model.')
      if (r === 'epingle') return kt('Modèle épinglé pour ce domaine et ce niveau.', 'Pinned model for this field and level.')
      if (r === 'prive') return kt('Données privées : seulement cet ordinateur ou un fournisseur ZDR.', 'Private data: only this computer or a ZDR provider.')
      if (r === 'budget') return kt('Ton quota est épuisé : seuls les modèles gratuits peuvent répondre, Kaby prend le meilleur.', 'Your quota is used up: only the free models can answer, Kaby takes the best one.')
      if (d.vite >= 0.5) return kt(d.n + ' modèle(s) au-dessus de la barre (' + d.bar + ') : Kaby prend le plus rapide.', d.n + ' model(s) above the bar (' + d.bar + '): Kaby takes the fastest.')
      if (d.vite > 0) return kt(d.n + ' modèle(s) au-dessus de la barre (' + d.bar + ') : Kaby pèse le prix et la vitesse.', d.n + ' model(s) above the bar (' + d.bar + '): Kaby weighs price and speed.')
      return kt(d.n + ' modèle(s) au-dessus de la barre (' + d.bar + ') : Kaby prend le moins cher.', d.n + ' model(s) above the bar (' + d.bar + '): Kaby takes the cheapest.')
    }
    const viaTxt = (via, tr) => {
      const v = String(via || '')
      // The decision model of this computer did not answer in time: what read the request instead comes after.
      if (tr && tr.ici && typeof tr.ici.model === 'string') return kt(tr.ici.model + ' n’a pas répondu à temps sur cet ordinateur. ', tr.ici.model + ' did not answer in time on this computer. ') + viaTxt(v, { ...tr, ici: undefined })
      // The decision model set was refused (its provider to accept, an unknown model): Jev read the request instead.
      if (tr && tr.repli && v.indexOf('decision:') === 0) return (tr.repli.code === 'provider_not_accepted' ? kt(nomCourt(tr.repli.from) + ' est servi par un fournisseur que ton espace doit d’abord accepter. ', nomCourt(tr.repli.from) + ' is served by a provider your workspace must accept first. ') : kt(nomCourt(tr.repli.from) + ' a refusé la demande. ', nomCourt(tr.repli.from) + ' refused the request. ')) + kt('Lu par ', 'Read by ') + nomCourt(v.slice(9)) + kt(' à sa place.', ' in its place.')
      if (v === 'prive') return kt('Lu sur cet ordinateur (données privées).', 'Read on this computer (private data).')
      if (v === 'person') return kt('Corrigé par toi.', 'Corrected by you.')
      if (v.indexOf('decision:') === 0) return kt('Lu par ', 'Read by ') + nomCourt(v.slice(9)) + kt(' (modèle de décision).', ' (decision model).')
      if (v.indexOf('cloud:') === 0) return kt('Lu par ', 'Read by ') + nomCourt(v.slice(6)) + '.'
      if (v.indexOf('local:') === 0) return kt('Lu sur cet ordinateur par ', 'Read on this computer by ') + v.slice(6) + '.'
      if (v === 'rules-fallback') return kt('Le modèle de décision n’a pas répondu : règles simples.', 'The decision model did not answer: simple rules.')
      return kt('Lu par les règles simples.', 'Read by the simple rules.')
    }
    const pastille = (x, s) => h('span', { className: 'kar-logo' + (x.local ? ' loc' : ''), style: { width: s, height: s, fontSize: Math.round(s * 0.45) } }, (x.local ? 'L' : String(x.fournisseur || x.nom || '?')[0] || '?').toUpperCase())
    const ilYa = (ts) => {
      if (typeof ts !== 'number') return kt('jamais', 'never')
      const m = Math.max(0, Math.round((Date.now() - ts) / 60000))
      if (m < 60) return kt('il y a ' + m + ' min', m + ' min ago')
      const hh = Math.round(m / 60)
      return hh < 48 ? kt('il y a ' + hh + ' h', hh + ' h ago') : kt('il y a ' + Math.round(hh / 24) + ' j', Math.round(hh / 24) + ' days ago')
    }

    /** The score × price map of the request (B of the mock-up): green zone above the bar, the pick in red, fallbacks numbered. */
    const Carte = ({ d, sources, rq, chaud }) => {
      // A dot is pointed at or clicked: its card shows under the chart (owner, 2026-12-08: « the chart is a picture, nothing to select »).
      const [vu, setVu] = React.useState(null)
      const W = 440, H = 300, L = 40, B = 34, T = 14
      const media = d.field === 'image' || d.field === 'video'
      const lo = media ? 0.002 : 0.1, hi = media ? 1 : 40
      // One bubble per model (lot 2026-12-13, 1b): `d.bulles` keeps, per model, the best score then the cheapest offer
      // (the pick always represents its model); a decision kept before that field draws its whole list as before.
      const bulles = (Array.isArray(d.bulles) === true && d.bulles.length > 0 ? d.bulles : d.list)
      const smin = Math.max(0, Math.min(...d.list.map((x) => x.score), d.bar) - 6)
      // Zoom (wheel, the + and − buttons) and move (drag) (owner, 2026-12-08): the view is a window on log price × score.
      const base = { a: Math.log10(lo), b: Math.log10(hi), c: smin, e: 100 }
      const [v, setV] = React.useState(base)
      const refSvg = React.useRef(null)
      const glisse = React.useRef(null)
      const X = (p) => L + (Math.log10(Math.max(p || 0, media ? 0.0001 : 0.001)) - v.a) / (v.b - v.a) * (W - L - 20)
      const Y = (s) => T + (v.e - s) / Math.max(0.5, v.e - v.c) * (H - B - T)
      const versVue = (ev) => { const r = refSvg.current.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H] }
      const zoomer = (f, px, py) => setV((o) => {
        const ux = (Math.min(W - 20, Math.max(L, px)) - L) / (W - L - 20), uy = (Math.min(H - B, Math.max(T, py)) - T) / (H - B - T)
        const mx = o.a + ux * (o.b - o.a), my = o.e - uy * (o.e - o.c)
        const n = { a: mx - (mx - o.a) * f, b: mx + (o.b - mx) * f, c: my - (my - o.c) * f, e: my + (o.e - my) * f }
        return n.b - n.a > base.b - base.a ? base : (n.b - n.a < 0.05 || n.e - n.c < 1 ? o : n)
      })
      React.useEffect(() => {
        const s = refSvg.current
        if (s === null) return undefined
        const roue = (ev) => { ev.preventDefault(); const [px, py] = versVue(ev); zoomer(ev.deltaY < 0 ? 0.8 : 1.25, px, py) }
        s.addEventListener('wheel', roue, { passive: false })
        return () => s.removeEventListener('wheel', roue)
      }, [])
      const appui = (ev) => { if (ev.button !== 0) return; glisse.current = { x: ev.clientX, y: ev.clientY, v, bouge: false } }
      const bouge = (ev) => {
        const g = glisse.current
        if (g === null) return
        const r = refSvg.current.getBoundingClientRect()
        const dx = (ev.clientX - g.x) / r.width * W, dy = (ev.clientY - g.y) / r.height * H
        if (!g.bouge && Math.abs(dx) + Math.abs(dy) < 4) return
        // Captured only once it moves: a plain click still reaches the dot under the pointer.
        if (!g.bouge) { try { refSvg.current.setPointerCapture(ev.pointerId) } catch (e) { /* no capture */ } }
        g.bouge = true
        const kx = (g.v.b - g.v.a) / (W - L - 20), ky = (g.v.e - g.v.c) / (H - B - T)
        setV({ a: g.v.a - dx * kx, b: g.v.b - dx * kx, c: g.v.c + dy * ky, e: g.v.e + dy * ky })
      }
      const lache = () => { glisse.current = null }
      const zoome = v.a !== base.a || v.b !== base.b || v.c !== base.c || v.e !== base.e
      const p10 = (l) => { const p = Math.pow(10, l); return p < 0.01 ? '$' + p.toFixed(3) : (p < 1 ? '$' + p.toFixed(2) : '$' + p.toFixed(p < 10 ? 1 : 0)) }
      const kids = [
        h('defs', { key: 'df' }, h('clipPath', { id: 'kar-clip' }, h('rect', { x: L - 11, y: T - 11, width: W - L - 20 + 22, height: H - B - T + 22 }))),
        h('rect', { key: 'z', className: 'kar-zone', x: L, y: Math.max(T, Math.min(H - B, Y(v.e))), width: W - L - 20, height: Math.max(0, Math.min(H - B, Y(d.bar)) - Math.max(T, Y(v.e))) }),
        Y(d.bar) >= T && Y(d.bar) <= H - B ? h('line', { key: 'b', className: 'kar-barl', x1: L, x2: W - 20, y1: Y(d.bar), y2: Y(d.bar) }) : null,
        h('line', { key: 'ax', className: 'kar-ax', x1: L, x2: W - 20, y1: H - B, y2: H - B }),
        h('text', { key: 'x0', className: 'kar-ts', x: L, y: H - 10 }, p10(v.a)),
        h('text', { key: 'x1', className: 'kar-ts', x: W - 20, y: H - 10, textAnchor: 'end' }, p10(v.b) + (media ? '' : ' / M') + kt(' · prix →', ' · price →')),
        h('text', { key: 'y', className: 'kar-ts', x: 8, y: 20 }, '↑ ' + champTxt(d.field) + (zoome ? ' ' + Math.round(v.e) : '')),
        zoome ? h('text', { key: 'y0', className: 'kar-ts', x: 8, y: H - B - 4 }, String(Math.round(v.c))) : null
      ]
      const points = []
      // Drawn from the back to the front (owner, 2026-12-08: the pick was hidden under the crowd): the other models small and faint, then
      // the fallbacks numbered, then the pick on top. Only the pick is named, inside the frame, on a backing so no dot crosses its words.
      const rang = (x) => (x.cle === d.pick ? 2 : (d.chain.indexOf(x.cle) > 0 ? 1 : 0))
      const ordre = bulles.map((x, i) => ({ x, i })).sort((a, b) => rang(a.x) - rang(b.x))
      let etiquette = null
      let labPos = null
      ordre.forEach(({ x, i }) => {
        const me = x.cle === d.pick
        const ci = d.chain.indexOf(x.cle)
        const cx = X(x.prix), cy = Y(x.score)
        const sel = vu === x.cle
        // The provider is named on hover (the native title, the aria label and the detail line under the map).
        const survol = [x.nom, x.fournisseur, Math.round(x.score), prixTxt(x)].filter((v) => v !== '' && v !== undefined && v !== null).join(' · ')
        points.push(h('g', { key: 'd' + i, className: 'kar-dot' + (me ? ' me' : '') + (ci > 0 ? ' fb' : (me ? '' : ' bg')) + (x.auDessus ? '' : ' below') + (sel ? ' sel' : ''), tabIndex: 0, role: 'button', 'aria-label': survol, onMouseEnter: () => setVu(x.cle), onFocus: () => setVu(x.cle), onClick: () => setVu(x.cle) },
          h('title', null, survol),
          // A wider invisible target: the small dots are hard to point at.
          h('circle', { className: 'kar-hit', cx, cy, r: 9 }),
          h('circle', { cx, cy, r: me ? 10 : (ci > 0 ? 8 : (sel ? 6 : 3.5)) })))
        if (ci > 0) points.push(h('text', { key: 'n' + i, className: 'kar-dn', x: cx, y: cy + 3.5, textAnchor: 'middle' }, String(ci + 1)))
        if (me) {
          const mot = '1 · ' + x.nom
          const larg = Math.min(W - L - 24, 12 + mot.length * 6.4)
          const ex = Math.max(L + 2, Math.min(W - 22 - larg, cx - larg / 2))
          const ey = cy - 34 < 16 ? cy + 16 : cy - 34
          labPos = { x1: ex, x2: ex + larg, y: ey }
          etiquette = h('g', { key: 'lab', className: 'kar-lab' }, h('rect', { x: ex, y: ey, width: larg, height: 20, rx: 6 }), h('text', { className: 'kar-ts', x: ex + larg / 2, y: ey + 14, textAnchor: 'middle' }, mot))
        }
      })
      // The « Why » pane (2026-12-18): with a warm cache, what the pick really cost per million tokens, beside its list price, on the same line.
      const pickRow = bulles.find((m) => m.cle === d.pick) || d.list.find((m) => m.cle === d.pick)
      const marque = chaud && Number.isFinite(chaud.prix) && pickRow ? (() => {
        const cx = X(chaud.prix), px = X(pickRow.prix), cy = Y(pickRow.score)
        const mot = kt('prix réel, cache chaud', 'real price, warm cache')
        const larg = 12 + mot.length * 6.2
        const ex = Math.max(L + 2, Math.min(W - 22 - larg, cx - larg / 2))
        const ey = cy + 14 > H - B - 22 ? cy - 36 : cy + 14
        return h('g', { key: 'chaud', className: 'kar-warm', 'data-kb': 'routing-warm' },
          h('line', { x1: cx, x2: px, y1: cy, y2: cy }),
          h('circle', { cx, cy, r: 8 }),
          h('rect', { x: ex, y: ey, width: larg, height: 20, rx: 6 }),
          h('text', { className: 'kar-ts', x: ex + larg / 2, y: ey + 14, textAnchor: 'middle' }, mot))
      })() : null
      kids.push(h('g', { key: 'pts', clipPath: 'url(#kar-clip)' }, points, marque, etiquette))
      // The bar's words never sit under the pick's label (the « Why » pane, 2026-12-18: « bar for this request · 86 » was cut by it).
      if (Y(d.bar) >= T && Y(d.bar) <= H - B - 20) {
        const mot = kt('barre pour cette demande · ', 'bar for this request · ') + d.bar
        const larg = mot.length * 6.2
        let by = Y(d.bar) + 16
        const croise = (x1) => labPos !== null && x1 < labPos.x2 && x1 + larg > labPos.x1 && by > labPos.y - 4 && by - 14 < labPos.y + 20
        let bx = L + 6, ancre = 'start'
        if (croise(bx)) { if (!croise(W - 26 - larg)) { bx = W - 26; ancre = 'end' } else by = labPos.y + 36 }
        kids.push(h('text', { key: 'bt', className: 'kar-ts kar-bart', x: bx, y: by, textAnchor: ancre }, mot))
      }
      const cle = vu !== null ? vu : d.pick
      const x = bulles.find((m) => m.cle === cle) || d.list.find((m) => m.cle === cle) || null
      const ci = x === null ? -1 : d.chain.indexOf(x.cle)
      const src = sources !== null && typeof sources === 'object' ? sources : {}
      const lien = (k, nom) => src[k] && typeof src[k].url === 'string' && /^https:\/\//.test(src[k].url) ? h('a', { href: src[k].url, target: '_blank', rel: 'noopener noreferrer' }, nom) : nom
      const quand = src.aa && typeof src.aa.at === 'number' ? new Date(src.aa.at).toLocaleDateString() : null
      return h('div', { className: 'kar-mapw' },
        h('div', { className: 'kar-zoom' },
          h('button', { type: 'button', 'data-kb': 'routing-zoom-in', 'aria-label': kt('Zoomer', 'Zoom in'), onClick: () => zoomer(0.67, L + (W - L - 20) / 2, T + (H - B - T) / 2) }, '+'),
          h('button', { type: 'button', 'data-kb': 'routing-zoom-out', 'aria-label': kt('Dézoomer', 'Zoom out'), onClick: () => zoomer(1.5, L + (W - L - 20) / 2, T + (H - B - T) / 2) }, '−'),
          zoome ? h('button', { type: 'button', 'data-kb': 'routing-zoom-reset', onClick: () => setV(base) }, kt('Tout voir', 'Show all')) : null),
        h('svg', { ref: refSvg, className: 'kar-map' + (zoome ? ' zoomed' : ''), viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': kt('Scores et prix des modèles · molette pour zoomer, glisser pour déplacer', 'Model scores and prices · wheel to zoom, drag to move'), onMouseLeave: () => setVu(null), onPointerDown: appui, onPointerMove: bouge, onPointerUp: lache, onPointerCancel: lache, onDoubleClick: () => setV(base) }, kids),
        x === null ? null : h('div', { className: 'kar-mapd', 'data-kb': 'routing-map-detail', 'aria-live': 'polite' },
          pastille(x, 22),
          h('span', { className: 'kar-mapd-n' }, x.nom, h('small', null, x.fournisseur + (x.estime ? kt(' · score estimé', ' · estimated score') : '') + (Number.isFinite(x.vitesse) ? ' · ' + x.vitesse + kt(' jetons/s', ' tokens/s') : ''))),
          h('span', null, kt('Score ', 'Score ') + Math.round(x.score)),
          h('span', { title: tarifTxt(x) }, parQuestion(x, rq)),
          h('span', { className: 'kar-mapd-s' }, x.cle === d.pick ? kt('Choisi', 'Picked') : (ci > 0 ? kt('Essai n° ', 'Try no. ') + (ci + 1) : (x.auDessus ? kt('Au-dessus de la barre', 'Above the bar') : kt('Sous la barre', 'Below the bar')))),
          x.tarif ? h('span', { className: 'kar-mapd-t' }, tarifTxt(x)) : null),
        h('p', { className: 'kar-src', 'data-kb': 'routing-sources' },
          kt('Sources · scores : ', 'Sources · scores: '), lien('aa', 'Artificial Analysis'), ', ', lien('benchlm', 'BenchLM'), ', ', h('a', { href: 'https://epoch.ai/benchmarks', target: '_blank', rel: 'noopener noreferrer' }, 'Epoch AI'), ' (CC BY 4.0)', (quand !== null ? kt(' (mis à jour le ', ' (updated ') + quand + ')' : ''),
          kt(' · prix : Kybernos Cloud (facturé), sinon Artificial Analysis (~) · vitesse : Artificial Analysis. ', ' · prices: Kybernos Cloud (billed), else Artificial Analysis (~) · speed: Artificial Analysis. '),
          kt('Molette : zoom · glisser : déplacer · double-clic : tout voir.', 'Wheel: zoom · drag: move · double-click: show all.')))
    }

    /** The routing triangle (owner, 2026-12-08): one cursor between Better, Cheaper and Faster. Its weights are whole percents adding up
     *  to 100; it is saved when the cursor is let go. Keyboard: the arrows move it by 5 points. */
    const Triangle = ({ valeur, onChange }) => {
      const W = 220, H = 196, P = 18
      const A = [W / 2, P], B = [P, H - P], C = [W - P, H - P] // Better (top), Cheaper (left), Faster (right)
      const [t, setT] = React.useState(valeur)
      const refSvg = React.useRef(null)
      const tire = React.useRef(false)
      React.useEffect(() => { if (!tire.current) setT(valeur) }, [valeur[0], valeur[1], valeur[2]])
      const pt = (w) => [(w[0] * A[0] + w[1] * B[0] + w[2] * C[0]) / 100, (w[0] * A[1] + w[1] * B[1] + w[2] * C[1]) / 100]
      const versPoids = (x, y) => {
        const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        let a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d
        let b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d
        let c = 1 - a - b
        a = Math.max(0, a); b = Math.max(0, b); c = Math.max(0, c)
        const s = a + b + c || 1
        const w = [Math.round(a / s * 100), Math.round(b / s * 100)]
        return [w[0], w[1], 100 - w[0] - w[1]]
      }
      const depuis = (e) => {
        const r = refSvg.current.getBoundingClientRect()
        return versPoids((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H)
      }
      const fin = (w) => { tire.current = false; onChange(w) }
      const clavier = (e) => {
        const pas = { ArrowUp: [5, -2.5, -2.5], ArrowDown: [-5, 2.5, 2.5], ArrowLeft: [-2.5, 5, -2.5], ArrowRight: [-2.5, -2.5, 5] }[e.key]
        if (pas === undefined) return
        e.preventDefault()
        const [x, y] = pt(t.map((v, i) => v + pas[i]))
        const w = versPoids(x, y)
        setT(w); onChange(w)
      }
      const [cx, cy] = pt(t)
      const coin = (p, txt, ancre, dy) => h('text', { className: 'kar-tri-l', x: p[0], y: p[1] + dy, textAnchor: ancre }, txt)
      return h('div', { className: 'kar-tri', 'data-kb': 'routing-triangle' },
        h('svg', { ref: refSvg, viewBox: '0 0 ' + W + ' ' + (H + 18), role: 'slider', tabIndex: 0, 'aria-label': kt('Meilleur, moins cher ou plus rapide', 'Better, cheaper or faster'), 'aria-valuetext': kt('Meilleur ', 'Better ') + t[0] + ' %, ' + kt('moins cher ', 'cheaper ') + t[1] + ' %, ' + kt('plus rapide ', 'faster ') + t[2] + ' %',
          onPointerDown: (e) => { tire.current = true; e.currentTarget.setPointerCapture(e.pointerId); setT(depuis(e)) },
          onPointerMove: (e) => { if (tire.current) setT(depuis(e)) },
          onPointerUp: (e) => { if (tire.current) fin(depuis(e)) },
          onKeyDown: clavier },
          h('polygon', { className: 'kar-tri-z', points: [A, B, C].map((p) => p.join(',')).join(' ') }),
          h('line', { className: 'kar-tri-g', x1: cx, y1: cy, x2: A[0], y2: A[1] }),
          h('line', { className: 'kar-tri-g', x1: cx, y1: cy, x2: B[0], y2: B[1] }),
          h('line', { className: 'kar-tri-g', x1: cx, y1: cy, x2: C[0], y2: C[1] }),
          h('circle', { className: 'kar-tri-c', cx, cy, r: 9 }),
          coin(A, kt('Meilleur', 'Better'), 'middle', -4),
          coin(B, kt('Moins cher', 'Cheaper'), 'start', 16),
          coin(C, kt('Plus rapide', 'Faster'), 'end', 16)),
        h('div', { className: 'kar-tri-v' }, [[kt('Meilleur', 'Better'), t[0]], [kt('Moins cher', 'Cheaper'), t[1]], [kt('Plus rapide', 'Faster'), t[2]]].map(([l, v]) => h('span', { key: l }, l, h('b', null, v + ' %')))))
    }
    /** One line on where the cursor stands. */
    const triTxt = (t) => {
      const [b, c, f] = t
      if (Math.max(b, c, f) - Math.min(b, c, f) <= 20) return kt('Équilibré entre qualité, prix et vitesse.', 'Balanced between quality, price and speed.')
      if (Math.abs(b - c) <= 20 && f < Math.min(b, c)) return kt('Entre qualité et prix, sans regarder la vitesse.', 'Between quality and price, speed left aside.')
      if (f >= b && f >= c) return kt('Surtout rapide : parmi les modèles assez bons, le plus rapide.', 'Mostly fast: among the good enough models, the fastest.')
      if (b >= c) return kt('Surtout la qualité : seuls les meilleurs scores passent.', 'Mostly quality: only the top scores qualify.')
      return kt('Surtout le prix : assez bon pour la demande, puis le moins cher.', 'Mostly price: good enough for the request, then the cheapest.')
    }

    /** The decision model: its menu and the line under it, shared by Settings › AI Routing and the picker's Auto Mode pane (lot 3, 2026-12-18). */
    const decideurVue = (info, reg, ecrire) => {
      // The decision model: Kybernos Cloud models fit to decide, the local one, or the simple rules (also the fallback).
      const decideurs = Array.isArray(info.decideurs) ? info.decideurs : []
      // The decision models (Jev…): made to classify, not to write. The default when Kybernos Cloud has some.
      const decisions = Array.isArray(info.decisions) ? info.decisions : []
      // The models Ollama has: a local decider is one of them (the first one when the one set is not installed).
      const locaux = Array.isArray(info.ollama) ? info.ollama : []
      const localEff = locaux.length > 0 && locaux.indexOf(reg.localModel) < 0 ? locaux[0] : reg.localModel
      // « Local only »: nothing leaves this computer, so the request is read here too, whatever decision model is set.
      const localForce = reg.mode === 'local' && reg.decider !== 'rules'
      // The text models of « Mon GPU »: they read a request without it leaving the person's own GPUs.
      const gpus = Array.isArray(info.gpu) ? info.gpu : []
      const gpuEff = gpus.find((x) => x.cle === reg.gpuModel) || gpus[0]
      // « Private » mode (and « 100 % privé »): Kybernos Cloud never reads the request; a cloud choice reads as « Mon GPU », else this computer.
      const priveForce = reg.mode === 'private' && reg.decider === 'cloud'
      const nomGpu = (cle) => String(cle || '').split('/').pop().replace(/@[0-9a-f-]{36}$/i, '')
      // Nothing chosen and the decision model of this computer is installed: it reads, the one above only when it does not answer.
      const ici = reg.decider === 'cloud' && reg.deciderModel === '' && typeof info.ici === 'string' ? info.ici : ''
      const relais = decisions[0] ? decisions[0].nom : ''
      const valeurDec = reg.decider === 'rules' ? 'rules'
        : ici !== '' ? 'local:' + ici
        : (reg.decider === 'gpu' || (priveForce && gpuEff !== undefined)) ? 'gpu:' + (gpuEff ? gpuEff.cle : '')
        : (reg.decider === 'local' || localForce || priveForce ? 'local:' + localEff : 'cloud:' + (reg.deciderModel || (decisions[0] ? decisions[0].cle : (decideurs[0] ? decideurs[0].cle : ''))))
      const choisirDec = (v) => {
        if (v === 'rules') ecrire({ routingDecider: 'rules' })
        else if (v.indexOf('gpu:') === 0) ecrire({ routingDecider: 'gpu', routingGpuModel: v.slice(4) })
        else if (v.indexOf('local:') === 0) ecrire({ routingDecider: 'local', routingLocalModel: v.slice(6) })
        else ecrire({ routingDecider: 'cloud', routingDeciderModel: v.slice(6) })
      }
      const decCourant = decideurs.find((x) => 'cloud:' + x.cle === valeurDec)
      const decDecision = decisions.find((x) => 'cloud:' + x.cle === valeurDec)
      const decLigne = ici !== ''
          ? kt('Sur cet ordinateur · gratuit · la demande n’est pas envoyée pour être triée. ', 'On this computer · free · the request is not sent anywhere to be sorted. ') + (relais !== '' && reg.mode !== 'private' && reg.mode !== 'local' ? kt('S’il ne répond pas, ' + relais + ' prend le relais.', 'If it does not answer, ' + relais + ' takes over.') : kt('S’il ne répond pas, les règles simples prennent le relais.', 'If it does not answer, the simple rules take over.'))
        : valeurDec.indexOf('gpu:') === 0
          ? kt('Mon GPU · la demande ne sort pas de tes GPU · payé sur tes crédits. Tant que le GPU se réveille, les règles simples décident.', 'My GPU · the request does not leave your GPUs · paid from your credits. While the GPU wakes up, the simple rules decide.')
        : priveForce
          ? kt('Mode « Privé » : la demande est lue sur cet ordinateur (Ollama), Kybernos Cloud ne la voit pas.', '“Private” mode: the request is read on this computer (Ollama); Kybernos Cloud does not see it.')
        : reg.decider === 'rules'
        ? kt('Mots en français et en anglais · instantané · sans modèle. C’est aussi le repli quand le modèle de décision ne répond pas.', 'Words in French and English · instant · no model. Also the fallback when the decision model does not answer.')
        : localForce && reg.decider !== 'local'
          ? kt('Mode « Local seulement » : la demande est lue sur cet ordinateur (Ollama), rien ne sort. Repasse en « Meilleure réponse » pour un modèle de Kybernos Cloud.', '“Local only” mode: the request is read on this computer (Ollama), nothing leaves. Switch back to “Best answer” for a Kybernos Cloud model.')
        : reg.decider === 'local'
          ? kt('Sur cet ordinateur (Ollama) · gratuit · rien ne sort de la machine pour trier.', 'On this computer (Ollama) · free · nothing leaves the machine to be sorted.')
          : decDecision !== undefined
            ? kt('Kybernos Cloud · un modèle de décision : il classe la demande (domaine, niveau) avec une probabilité, il n’écrit rien', 'Kybernos Cloud · a decision model: it classifies the request (field, level) with a probability, it writes nothing') + (typeof decDecision.prix === 'number' ? ' · ~$' + (decDecision.prix * 0.0008).toFixed(5) + kt(' par choix', ' per choice') : '') + '.'
          : kt('Kybernos Cloud · un modèle fait pour décider : rapide, peu cher, suit un format strict', 'Kybernos Cloud · a model suited to deciding: fast, cheap, follows a strict format') + (decCourant ? ' · ~$' + (decCourant.prix * 0.0003).toFixed(4) + kt(' par choix', ' per choice') : '') + '.'
      const select = h('label', { className: 'kar-sel' },
                h('select', { 'data-kb': 'routing-decider', 'aria-label': kt('Modèle de décision', 'Decision model'), value: valeurDec, disabled: localForce && reg.decider !== 'local', onChange: (e) => choisirDec(e.target.value) },
                  h('optgroup', { label: kt('Mon GPU', 'My GPU') },
                    gpus.length === 0
                      ? h('option', { value: 'gpu:', disabled: true }, kt('aucun : pas de modèle texte sur tes GPU', 'none: no text model on your GPUs'))
                      : gpus.map((x) => h('option', { key: x.cle, value: 'gpu:' + x.cle }, nomGpu(x.cle)))),
                  decisions.length > 0 ? h('optgroup', { label: kt('Kybernos Cloud · modèles de décision', 'Kybernos Cloud · decision models') + (reg.mode === 'private' ? kt(' (pas en mode Privé)', ' (not in Private mode)') : '') },
                    decisions.map((x) => h('option', { key: x.cle, value: 'cloud:' + x.cle, disabled: reg.mode === 'private' }, x.nom))) : null,
                  // Only the decision models of the server (owner, 2026-12-08): a language model is offered here only by a server that has none,
                  // or when it is the one already chosen (kept visible so the menu does not lie about what reads).
                  decisions.length === 0
                    ? h('optgroup', { label: kt('Kybernos Cloud · modèles faits pour décider', 'Kybernos Cloud · models suited to deciding') },
                      decideurs.length === 0 ? h('option', { value: 'cloud:', disabled: true }, kt('aucun : connecte Kybernos Cloud', 'none: connect Kybernos Cloud')) : decideurs.map((x) => h('option', { key: x.cle, value: 'cloud:' + x.cle, disabled: reg.mode === 'private' }, x.nom)))
                    : (decCourant !== undefined && decDecision === undefined ? h('optgroup', { label: kt('Choix actuel · modèle de langage', 'Current choice · language model') }, h('option', { value: 'cloud:' + decCourant.cle }, decCourant.nom)) : null),
                  h('optgroup', { label: kt('Sur cet ordinateur (Ollama)', 'On this computer (Ollama)') },
                    locaux.length === 0
                      ? h('option', { value: 'local:' + reg.localModel, disabled: true }, kt('aucun : Ollama n’a pas de modèle', 'none: Ollama has no model'))
                      : locaux.map((n) => h('option', { key: n, value: 'local:' + n }, n))),
                  h('optgroup', { label: kt('Sans modèle', 'No model') }, h('option', { value: 'rules' }, kt('Règles simples', 'Simple rules')))))
      return { select, ligne: decLigne }
    }

    /** « Kaby leans to » presets in the picker's Auto Mode pane (lot 3, 2026-12-18): one click puts the triangle's cursor there.
     *  Weights are the triangle's own: [better, cheaper, faster], whole percents adding up to 100. */
    const PENCHANTS = [['better', [80, 10, 10]], ['balanced', [34, 33, 33]], ['cheaper', [10, 80, 10]], ['faster', [10, 10, 80]]]
    const penchantNom = (k) => ({ better: kt('Meilleur', 'Better'), balanced: kt('Équilibré', 'Balanced'), cheaper: kt('Moins cher', 'Cheaper'), faster: kt('Plus rapide', 'Faster') })[k] || ''
    /** Where the cursor leans, in one word: the preset it sits on, else the weight that leads (balanced when all are within 20 points). */
    const penchantDe = (t) => {
      const p = PENCHANTS.find(([, w]) => w[0] === t[0] && w[1] === t[1] && w[2] === t[2])
      if (p !== undefined) return p[0]
      if (Math.max(t[0], t[1], t[2]) - Math.min(t[0], t[1], t[2]) <= 20) return 'balanced'
      return t[0] >= t[1] && t[0] >= t[2] ? 'better' : (t[1] >= t[2] ? 'cheaper' : 'faster')
    }
    /** The triangle a profile has; one that only has the old Cheaper–Better slider starts from its position, with no speed (as the page does). */
    const triangleDe = (reg) => Array.isArray(reg && reg.triangle) && reg.triangle.length === 3 ? reg.triangle
      : (() => { const bb = Math.max(0, Math.min(100, 50 + (Number(reg && reg.biais) || 0) * 25)); return [bb, 100 - bb, 0] })()
    /** The pane's summary in one sentence. n: the models with the A badge Auto Mode can reach (null: not known). */
    const phraseAuto = (n, contraintes, penche) => {
      const c = contraintes !== null && typeof contraintes === 'object' ? contraintes : {}
      const noms = [['free', kt('gratuits', 'free')], ['local', kt('sur mes machines', 'on my machines')], ['zdr', kt('sans conservation des données', 'no data kept')], ['europe', kt('hébergés en Europe', 'hosted in Europe')]]
        .filter(([k]) => c[k] === true).map(([, t]) => t)
      const mot = (k) => ({ better: kt('la qualité', 'better'), balanced: kt('l’équilibre', 'balanced'), cheaper: kt('le prix', 'cheaper'), faster: kt('la vitesse', 'faster') })[k] || ''
      // The cursor itself (an array): the weights within 10 points of the first lead together (50/50/0 is « better and cheaper », not « better »).
      const vers = Array.isArray(penche) ? (() => {
        const ks = ['better', 'cheaper', 'faster']
        const top = Math.max(penche[0], penche[1], penche[2])
        const tete = ks.filter((k, i) => penche[i] >= top - 10)
        return tete.length === 3 || penchantDe(penche) === 'balanced' ? mot('balanced') : tete.map(mot).join(kt(' et ', ' and '))
      })() : mot(penche)
      const combien = Number.isInteger(n)
        ? (n === 1 ? kt('Auto Mode choisit parmi 1 modèle à pastille A', 'Auto Mode picks among 1 model with the A badge') : kt('Auto Mode choisit parmi {n} modèles à pastille A', 'Auto Mode picks among {n} models with the A badge').replace('{n}', String(n)))
        : kt('Auto Mode choisit parmi les modèles à pastille A', 'Auto Mode picks among the models with the A badge')
      return combien + (noms.length > 0 ? ' (' + noms.join(', ') + ')' : '') + kt(', et penche vers ', ', and leans to ') + vers + kt('. Pour tous les chats.', '. For every chat.')
    }
    // The memory's notes as AI Routing applies them (lot 4, 2026-12-18): a #privacy note is a fixed rule, a #routing note a recipe.
    const CATS = { identity: ['identité', 'identity'], bank: ['bancaires', 'bank'], payslip: ['de paie', 'payslip'], social: ['de sécurité sociale', 'social security'], tax: ['fiscales', 'tax'], health: ['de santé', 'health'], contact: ['d’adresse et de téléphone', 'address and phone'], password: ['de mots de passe', 'password'], list: ['de ta liste privée', 'private list'] }
    const FAMS = { opus: 'Claude Opus', sonnet: 'Claude Sonnet', haiku: 'Claude Haiku', fable: 'Claude Fable', claude: 'Claude', gpt: 'GPT', codex: 'Codex', deepseek: 'DeepSeek', qwen: 'Qwen', mistral: 'Mistral', magistral: 'Magistral', codestral: 'Codestral', llama: 'Llama', gemini: 'Gemini', gemma: 'Gemma', kimi: 'Kimi', glm: 'GLM', flint: 'Flint', liquid: 'Liquid', grok: 'Grok', minimax: 'MiniMax', jev: 'Jev' }
    const CHAMPS_RECETTE = { finance: ['Finance', 'Finance'], legal: ['Juridique', 'Legal'], medical: ['Santé', 'Medical'], coding: ['Code', 'Coding'], writing: ['Rédaction', 'Writing'], image: ['Images', 'Images'], video: ['Vidéos', 'Videos'] }
    /** A frozen #privacy rule in one sentence: « Health data → this computer, My GPU or ZDR only. » Pure. */
    const regleTxt = (r) => {
      const o = r !== null && typeof r === 'object' ? r : {}
      const req = Array.isArray(o.require) ? o.require : ['local_or_zdr']
      const quoi = o.when === 'any' || !Array.isArray(o.when) || o.when.length === 0 ? kt('Données privées', 'Private data')
        : o.when.map((c) => (CATS[c] ? kt('données {c}', '{c} data').replace('{c}', kt(CATS[c][0], CATS[c][1])) : c)).join(', ')
      const ou = []
      if (req.indexOf('local') >= 0) ou.push(kt('cet ordinateur ou My GPU seulement', 'this computer or My GPU only'))
      else if (req.indexOf('zdr') >= 0 || req.indexOf('local_or_zdr') >= 0) ou.push(kt('cet ordinateur, My GPU ou ZDR seulement', 'this computer, My GPU or ZDR only'))
      if (req.indexOf('eu') >= 0) ou.push(kt('hébergé en Europe', 'hosted in Europe'))
      return quoi.charAt(0).toUpperCase() + quoi.slice(1) + ' → ' + ou.join(' + ') + kt('. Un chat ne peut pas l’assouplir.', '. A chat cannot loosen it.') + (o.check === true ? kt(' À vérifier : la note n’est pas claire, la règle la plus stricte est prise.', ' To check: the note is not clear, the strictest rule is taken.') : '')
    }
    /** A frozen #routing recipe in one sentence: « Coding → Claude Opus leads, DeepSeek for subagents and team members. » Pure. */
    const recetteTxt = (r) => {
      if (r === null || typeof r !== 'object') return kt('Recette pas encore lue : ouvre la mémoire.', 'Recipe not read yet: open Memory.')
      const nom = (l) => (Array.isArray(l) ? l : []).map((f) => FAMS[f] || f).join(', ')
      const champs = Array.isArray(r.fields) && r.fields.length > 0 ? r.fields.map((f) => (CHAMPS_RECETTE[f] ? kt(CHAMPS_RECETTE[f][0], CHAMPS_RECETTE[f][1]) : f)).join(', ') : kt('Toute demande', 'Any request')
      const morceaux = []
      if (Array.isArray(r.main) && r.main.length > 0) morceaux.push(kt('{m} mène', '{m} leads').replace('{m}', nom(r.main)))
      if (Array.isArray(r.tasks) && r.tasks.length > 0) morceaux.push(kt('{m} pour les subagents et membres d’équipe', '{m} for subagents and team members').replace('{m}', nom(r.tasks)))
      if (morceaux.length === 0) return kt('Aucun modèle nommé : Auto Mode ne peut pas suivre cette recette telle quelle.', 'No model named: Auto Mode cannot follow this recipe as it is.')
      return champs + ' → ' + morceaux.join(', ') + '.'
    }
    /** The notes of /kybernos-auto/routing/memory as the pane lists them: the rules first, then the recipes with their use count. Pure. */
    const notesRoutage = (j) => {
      const o = j !== null && typeof j === 'object' ? j : {}
      const court = (t) => (t.length > 160 ? t.slice(0, 159) + '…' : t)
      const regles = (Array.isArray(o.regles) ? o.regles : []).filter((x) => x && typeof x.text === 'string')
        .map((x) => ({ tag: '#privacy', text: court(x.text), how: regleTxt(x.rule), check: !!(x.rule && x.rule.check), uses: null }))
      const recettes = (Array.isArray(o.recettes) ? o.recettes : []).filter((x) => x && typeof x.text === 'string')
        .map((x) => ({ tag: '#routing', text: court(x.text), how: recetteTxt(x.recipe), check: !x.recipe || x.recipe.check === true, uses: Number.isFinite(x.uses) ? x.uses : 0 }))
      return regles.concat(recettes).slice(0, 8)
    }
    /** « ▶ Watch Auto Mode in a chat » (lot 6): a demo replayed in a normal chat. */
    const AUTO_REGARDER = true

    /** The picker's « Auto Mode settings » pane (lot 3, 2026-12-18). The seat shows it on the right when the Auto Mode row is selected or its
     *  sliders button is pressed, and gives the number of « A » models and the constraints. Everything else is the routing's own settings
     *  (the ones of Settings › AI Routing): the triangle and the decision model are the page's, not copies. */
    const KbAutoPane = ({ n, contraintes, onUse }) => {
      const [info, setInfo] = React.useState(null)
      const [echec, setEchec] = React.useState(false)
      const [msg, setMsg] = React.useState('')
      const [aide, setAide] = React.useState('')
      const [notes, setNotes] = React.useState(null)
      const [demoOuvert, setDemoOuvert] = React.useState(false)
      const vivant = React.useRef(true)
      const lire = () => fetch('/kybernos-auto/routing').then((r) => r.json())
        .then((j) => { if (!vivant.current) return; if (j && j.ok === true) { setInfo(j); setEchec(false) } else setEchec(true) })
        .catch(() => { if (vivant.current) setEchec(true) })
      React.useEffect(() => {
        vivant.current = true
        lire()
        fetch('/kybernos-auto/routing/memory').then((r) => r.json()).then((j) => { if (vivant.current) setNotes(notesRoutage(j)) }).catch(() => { if (vivant.current) setNotes([]) })
        return () => { vivant.current = false }
      }, [])
      const ecrire = (patch) => fetch('/kybernos-auto/routing/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
        .then((r) => r.json()).then((j) => { if (!vivant.current) return; if (j && j.ok === true) { setInfo((i) => ({ ...(i || {}), reglages: j.reglages })); setMsg('') } else setMsg(refusTxt(j)) })
        .catch((e) => { if (vivant.current) setMsg(String(e && e.message ? e.message : e)) })
      const reg = info !== null && info.reglages ? info.reglages : null
      const tri = reg !== null ? triangleDe(reg) : PENCHANTS[1][1]
      const penche = penchantDe(tri)
      const bouton = (k, label) => h('button', { type: 'button', className: 'kap-i' + (aide === k ? ' on' : ''), 'data-kb': 'auto-pane-i-' + k, 'aria-expanded': String(aide === k), 'aria-label': label, title: label, onClick: () => setAide(aide === k ? '' : k) }, h('span', { 'aria-hidden': 'true' }, 'i'))
      const bulle = (k, titre, ...textes) => aide !== k ? null : h('div', { className: 'kap-tip', role: 'note', 'data-kb': 'auto-pane-tip-' + k },
        h('b', null, titre), ...textes.map((t, i) => h('span', { key: i }, t)),
        h('button', { type: 'button', onClick: () => setAide('') }, kt('Compris', 'Got it')))
      const titre = (txt, k, label) => h('div', { className: 'kap-h' }, h('b', null, txt), k ? bouton(k, label) : null)
      const ouvrirMemoire = () => { try { if (typeof window.__KB_SETTINGS_PAGE__ === 'function') window.__KB_SETTINGS_PAGE__(['kybernos-memory', 'memory']) } catch (e) { /* no settings opener */ } }
      return h('div', { className: 'kap', 'data-kb': 'auto-pane' },
        h('div', { className: 'kap-niv', 'data-kb': 'auto-pane-levels' },
          h('div', { className: 'kap-h' }, h('span', null, kt('Deux niveaux', 'Two levels')), bouton('levels', kt('Ce que sont les deux niveaux', 'What the two levels are'))),
          h('ol', null,
            h('li', null, h('b', null, kt('Chat principal', 'Main chat')), h('span', null, kt('un modèle par message, le même tant que son cache est chaud', 'a model per message, the same one while its cache is warm'))),
            h('li', null, h('b', null, kt('Tâches', 'Tasks')), h('span', null, kt('un modèle par subagent et par membre d’équipe', 'a model per subagent and per team member'))))),
        bulle('levels', kt('Auto Mode travaille à deux niveaux', 'Auto Mode works at two levels'),
          kt('1 · Chat principal : le modèle qui te répond et mène le travail. Auto Mode le choisit à chaque message, et garde le même tant que son cache sert encore.', '1 · Main chat: the model that answers you and leads the work. Auto Mode picks it for each message, and keeps the same one while its cache still helps.'),
          kt('2 · Tâches : les aides qu’il lance, un subagent pour une tâche, une équipe pour un plus gros travail. Auto Mode choisit un modèle pour chacun, souvent moins cher.', '2 · Tasks: the helpers it starts, a subagent for one task, a team for bigger work. Auto Mode picks a model for each, often a cheaper one.')),
        h('p', { className: 'kap-phrase', 'data-kb': 'auto-pane-summary' }, phraseAuto(n, contraintes, tri)),
        h('div', { className: 'kap-scope' },
          h('span', { className: 'kap-dim' }, kt('S’applique à', 'Applies to')),
          h('div', { className: 'kaa-seg', role: 'radiogroup', 'data-kb': 'auto-pane-scope' },
            h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', disabled: true, className: 'kaa-seg-btn', 'data-kb': 'auto-pane-scope-chat', title: kt('Bientôt : le routage garde un seul jeu de réglages pour tous les chats.', 'Not yet: the routing keeps one set of settings for every chat.') }, kt('Ce chat', 'This chat')),
            h('button', { type: 'button', role: 'radio', 'aria-checked': 'true', className: 'kaa-seg-btn on', 'data-kb': 'auto-pane-scope-all', title: kt('Les réglages du routage, pour tous les chats de cette appli.', 'The routing settings, for every chat of this app.') }, kt('Tous les chats', 'All chats'))),
          bouton('scope', kt('Ce chat ou tous les chats', 'This chat or every chat'))),
        bulle('scope', kt('Ce chat, ou tous les chats', 'This chat, or every chat'),
          kt('Aujourd’hui le routage a un seul jeu de réglages, pour tous les chats. Un réglage propre à un chat viendra plus tard.', 'Today the routing has one set of settings, for every chat. A setting of its own for one chat will come later.')),
        info === null
          ? h('div', { className: 'kap-dim', 'data-kb': 'auto-pane-wait' }, echec
            ? h(React.Fragment, null, kt('Routage IA ne répond pas. ', 'AI Routing is not answering. '), h('button', { type: 'button', className: 'kap-lien', onClick: () => { setEchec(false); lire() } }, kt('Réessayer', 'Retry')))
            : '…')
          : h(React.Fragment, null,
            titre(kt('Kaby penche vers', 'Kaby leans to'), 'lean', kt('Ce que veut dire « penche vers »', 'What “leans to” means')),
            bulle('lean', kt('Ce qui compte quand deux modèles suffisent', 'What matters most when two models are good enough'),
              kt('Meilleur : le meilleur score. Moins cher : le prix le plus bas. Plus rapide : le plus de jetons par seconde. Kaby ne descend jamais sous le niveau de qualité de la demande.', 'Better: the highest score. Cheaper: the lowest price. Faster: the most tokens per second. Kaby never goes below the quality bar of the request.')),
            h('div', { className: 'kap-lean', 'data-kb': 'auto-pane-lean' },
              h(Triangle, { valeur: tri, onChange: (w) => { setInfo((i) => ({ ...i, reglages: { ...i.reglages, triangle: w } })); ecrire({ routingTriangle: w }) } }),
              h('div', { className: 'kap-presets', role: 'radiogroup', 'aria-label': kt('Kaby penche vers', 'Kaby leans to') }, PENCHANTS.map(([k, w]) =>
                h('button', { key: k, type: 'button', role: 'radio', 'aria-checked': String(w.join() === tri.join()), className: 'kaa-seg-btn' + (w.join() === tri.join() ? ' on' : ''), 'data-kb': 'auto-pane-lean-' + k,
                  onClick: () => { setInfo((i) => ({ ...i, reglages: { ...i.reglages, triangle: w } })); ecrire({ routingTriangle: w }) } }, penchantNom(k))))),
            titre(kt('Modèle de décision', 'Decision model'), 'decider', kt('Ce qu’est le modèle de décision', 'What the decision model is')),
            bulle('decider', kt('Le petit modèle qui lit chaque message d’abord', 'The small model that reads each message first'),
              kt('Il dit à Auto Mode le domaine (code, finance…), le niveau (brouillon, expert) et s’il y a des données sensibles. Il n’écrit rien.', 'It tells Auto Mode the field (coding, finance…), the level (draft, expert) and whether there is sensitive data. It writes nothing.')),
            h('div', { className: 'kap-dec', 'data-kb': 'auto-pane-decider' }, decideurVue(info, reg, ecrire).select)),
        h('div', { className: 'kap-mem', 'data-kb': 'auto-pane-memory' },
          h('div', { className: 'kap-h' }, h('b', null, kt('Depuis la mémoire', 'From memory')), h('span', { className: 'kap-dim' }, kt('règles que Kaby suit, sans réglage', 'rules Kaby follows, no setting needed'))),
          notes === null ? h('span', { className: 'kap-dim' }, '…')
            : notes.length === 0 ? h('span', { className: 'kap-dim', 'data-kb': 'auto-pane-memory-empty' }, kt('Pas encore de note de routage.', 'No routing notes yet.'))
              : h('ul', null, notes.map((x, i) => h('li', { key: i, 'data-kb': 'auto-pane-memory-note' },
                h('span', { className: 'kap-tag' + (x.tag === '#privacy' ? ' p' : '') }, x.tag === '#privacy' ? h('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }), h('path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' })) : null, x.tag),
                h('span', { className: 'kap-note' }, h('span', null, '« ' + x.text + ' »'),
                  h('span', { className: 'kap-how', 'data-kb': 'auto-pane-memory-how' }, x.how + (x.uses !== null ? ' · ' + kt('recette · {n}×', 'recipe · {n}×').replace('{n}', String(x.uses)) : '')))))),
          h('button', { type: 'button', className: 'kap-lien', 'data-kb': 'auto-pane-open-memory', onClick: ouvrirMemoire }, kt('Ouvrir la mémoire ›', 'Open Memory ›'))),
        AUTO_REGARDER ? h('button', { type: 'button', className: 'kap-lien', 'data-kb': 'auto-pane-watch', 'aria-expanded': demoOuvert, onClick: () => setDemoOuvert(!demoOuvert) }, kt('▶ Voir Auto Mode dans un chat', '▶ Watch Auto Mode in a chat')) : null,
        AUTO_REGARDER && demoOuvert ? h(KbDemoChoix, { onDone: () => setDemoOuvert(false) }) : null,
        msg !== '' ? h('div', { className: 'kap-err', role: 'alert' }, msg) : null,
        // Kept in view at the bottom whatever the height (owner, 2026-12-18: on a laptop the pane stopped under « Decision model », nothing said
        // there was more, and « Use Auto Mode » could not be found).
        h('div', { className: 'kap-foot' }, h('button', { type: 'button', className: 'primary kap-use', 'data-kb': 'auto-pane-use', onClick: onUse }, kt('Utiliser Auto Mode', 'Use Auto Mode'))))
    }

    const KbRoutingPage = () => {
      const [info, setInfo] = React.useState(null)
      const [echec, setEchec] = React.useState(false)
      const [texte, setTexte] = React.useState(exemples()[0])
      const [sig, setSig] = React.useState(null)
      const [res, setRes] = React.useState(null)
      const [calcul, setCalcul] = React.useState(false)
      const [msg, setMsg] = React.useState('')
      const [rafraichi, setRafraichi] = React.useState('')
      const [avance, setAvance] = React.useState(false)
      const lire = () => fetch('/kybernos-auto/routing').then((r) => r.json()).then((j) => { if (j && j.ok === true) { setInfo(j); setEchec(false) } else setEchec(true) }).catch(() => setEchec(true))
      React.useEffect(() => { lire() }, [])
      // Right after a start the host may not know its models yet: an empty list of decision models is read once more.
      const [relu, setRelu] = React.useState(false)
      React.useEffect(() => {
        if (info === null || relu || (Array.isArray(info.decideurs) && info.decideurs.length > 0)) return undefined
        setRelu(true)
        const t = setTimeout(lire, 3000)
        return () => clearTimeout(t)
      }, [info])
      // Try it: the request is read only when the person presses Try (or Enter, or an example), on the whole text. A change of
      // the settings or a corrected label re-ranks the same reading without asking the decision model again.
      const [demande, setDemande] = React.useState(exemples()[0])
      const reg = info !== null ? info.reglages : null
      const lancer = (t) => { const v = String(t).trim(); if (v === '') return; setSig(null); setDemande(v); setTexte(v); setTour((n) => n + 1) }
      const [tour, setTour] = React.useState(0)
      const [lu, setLu] = React.useState('')
      const [trace, setTrace] = React.useState(null)
      const [details, setDetails] = React.useState(false)
      React.useEffect(() => {
        if (info === null || demande === '') return undefined
        let fini = false
        setCalcul(true)
        fetch('/kybernos-auto/routing/try', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texte: demande, sig }) })
          .then((r) => r.json()).then((j) => { if (!fini) { setCalcul(false); if (j && j.ok === true) { setRes(j); if (sig === null) { setLu(j.via); setTrace(j.trace || null) } } else setMsg(refusTxt(j)) } })
          .catch((e) => { if (!fini) { setCalcul(false); setMsg(String(e && e.message ? e.message : e)) } })
        return () => { fini = true }
      }, [demande, sig, tour, info === null ? 0 : JSON.stringify(info.reglages)])

      const entete = () => {
        const intro = kt(
          'Auto Mode choisit le modèle de chaque nouveau chat : il lit la demande (domaine, niveau, données privées), garde les modèles assez bons et prend le moins cher. Le chat garde ensuite ce modèle, pour le cache.',
          'Auto Mode picks the model of each new chat: it reads the request (field, level, private data), keeps the models good enough for it and takes the cheapest. The chat then keeps that model, for the cache.')
        return [
          h('div', { key: 'h', className: 'kaa-titrerow' }, pageHead({ id: 'kybernos-auto', lead: intro, title: kt('Routage IA', 'AI Routing') })),
          helpAbsent() ? h('p', { key: 'i', className: 'kaa-intro' }, intro) : null
        ]
      }
      if (info === null && echec !== true) return h('div', { className: 'kaa-page kar-page', 'data-kb': 'routing-page' }, '…')
      if (info === null) {
        return h('div', { className: 'kaa-page kar-page', 'data-kb': 'routing-page' }, ...entete(),
          h('div', { className: 'kaa-down', 'data-kb': 'auto-down', role: 'alert' },
            h('span', null, kt('L’assistant de cette page ne répond pas. Si l’appli vient d’être mise à jour, redémarre-la, puis appuie sur Réessayer.', 'This page’s helper is not answering. If the app was just updated, restart it, then press Retry.')),
            h('button', { type: 'button', className: 'kaa-ajout-btn', 'data-kb': 'auto-retry', onClick: () => { setEchec(false); lire() } }, kt('Réessayer', 'Retry'))))
      }
      const ecrire = (patch) => fetch('/kybernos-auto/routing/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
        .then((r) => r.json()).then((j) => { if (j && j.ok === true) { if (res !== null && sig === null) setSig({ field: res.sig.field, level: res.sig.level, sensible: res.sig.sensible === true }); setInfo({ ...info, reglages: j.reglages }); setMsg('') } else setMsg(refusTxt(j)) })
        .catch((e) => setMsg(String(e && e.message ? e.message : e)))
      const rafraichir = () => {
        setRafraichi(kt('lecture des classements…', 'reading the rankings…'))
        fetch('/kybernos-models/scores/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force: true }) })
          .then((r) => r.json()).then((j) => { setRafraichi(j && j.ok !== false ? '' : kt('échec : ', 'failed: ') + String(j && (j.erreur || j.error) || '')); lire() })
          .catch((e) => setRafraichi(kt('échec : ', 'failed: ') + String(e && e.message ? e.message : e)))
      }
      const interrupteur = (on, cle, label, aide) => h('button', { type: 'button', role: 'switch', title: aide, 'aria-checked': String(on), 'aria-label': label, 'data-kb': 'routing-' + cle, className: 'kaa-switch-btn' + (on ? ' on' : ''), onClick: () => ecrire({ [cle]: !on }) }, h('span', null))
      const ligne = (titre, texteL, droite, extra, empile) => h('div', { className: 'kaa-ligne' + (empile ? ' kar-l2' : '') }, h('div', { className: 'kaa-ligne-txt' }, h('b', null, titre), h('span', null, texteL, extra || null)), droite || null)

      const { select: decSelect, ligne: decLigne } = decideurVue(info, reg, ecrire)
      const cache = info.cache || {}
      const cacheTxt = typeof cache.hitPct === 'number'
        ? cache.hitPct + ' % cache hit' + (typeof cache.savingPct === 'number' ? ' · −' + cache.savingPct + kt(' % sur l’entrée', ' % on input') : '')
        : kt('pas encore de chat routé', 'no routed chat yet')

      // Try it.
      const d = res !== null ? res.decision : null
      const s = res !== null ? res.sig : null
      const cycle = (o, v) => { const k = Object.keys(o); return k[(k.indexOf(v) + 1) % k.length] }
      const corriger = (k) => {
        if (s === null) return
        const base = { field: s.field, level: s.level, style: s.style || 'agent', sensible: s.sensible === true }
        if (k === 'style') base.style = cycle({ direct: 1, thinking: 1, agent: 1 }, base.style)
        if (k === 'field') base.field = cycle(CHAMPS, s.field)
        if (k === 'level') base.level = cycle(NIVEAUX, s.level)
        if (k === 'sensible') base.sensible = !base.sensible
        setSig(base)
        setLu('person')
      }
      const puce = (k, petit, grand) => h('button', { type: 'button', className: 'kar-sig', 'data-kb': 'routing-sig-' + k, title: kt('Clique pour corriger', 'Click to correct'), onClick: () => corriger(k) }, h('small', null, petit), h('b', null, grand))
      const parCle = d !== null ? Object.fromEntries(d.list.map((x) => [x.cle, x])) : {}
      const choisi = d !== null && d.pick ? parCle[d.pick] : null
      const w = res !== null ? res.worker : null
      const resultat = d === null ? null : h('div', { className: 'kar-m6', 'data-kb': 'routing-result' },
        h('div', { className: 'kar-col kar-ca' },
          h('div', { className: 'kar-h' }, h('span', null, '1'), kt('Kaby lit la demande', 'Kaby reads it'),
            h('button', { type: 'button', className: 'kar-det', 'data-kb': 'routing-details', 'aria-expanded': String(details), onClick: () => setDetails(!details) }, kt('Détails', 'Details'), h('span', { 'aria-hidden': 'true' }, details ? ' ▾' : ' ▸'))),
          h('div', { className: 'kar-sigs' },
            puce('field', kt('Domaine', 'Field'), champTxt(s.field)),
            puce('level', kt('Niveau', 'Level'), niveauTxt(s.level)),
            puce('style', kt('Réponse', 'Answer'), s.style === 'direct' ? kt('Directe', 'Direct') : (s.style === 'thinking' ? kt('Réflexion', 'Thinking') : kt('Agent', 'Agent'))),
            puce('sensible', kt('Données privées', 'Private data'), s.sensible ? kt('Oui', 'Yes') : kt('Non', 'No'))),
          h('p', { className: 'kar-note' }, viaTxt(lu, trace), ' ', kt('Clique une étiquette pour la corriger.', 'Click a label to correct it.')),
          // The decision model's answer behind « Details »; the chart takes the room (Miled, 2026-12-08).
          details ? h('div', { className: 'kar-json', 'data-kb': 'routing-json' },
            h('div', { className: 'kar-json-h' }, kt('Réponse du modèle de décision', 'Decision model answer')),
            h('pre', null, JSON.stringify({
              read_by: lu || null,
              decision_model: trace !== null ? trace.model : null,
              // What it was sent (owner, 2026-12-08: « where is the prompt? »): it classifies the request; it never names a model.
              sent: trace !== null ? trace.request : null,
              time_ms: trace !== null ? trace.ms : null,
              answer: trace !== null ? trace.answer : null,
              ...(trace !== null && trace.raw ? { raw: trace.raw } : {}),
              rules: trace !== null ? trace.rules : null,
              used: { field: s.field, level: s.level, private_data: s.sensible === true }
            }, null, 2))) : null,
          h('div', { className: 'kar-h kar-h2' }, h('span', null, '2'), kt('Scores ', '') + champTxt(d.field) + kt(' × prix', ' scores × price')),
          d.list.length > 0 ? h(Carte, { d, sources: info.scores ? info.scores.sources : null, rq: info.requete || null }) : h('p', { className: 'kar-note' }, raisonTxt(d))),
        d.list.length === 0 ? null : h('details', { className: 'kar-col kar-cb kar-rkd' },
          d.list.length > 0 ? h('summary', { className: 'kar-rkh' }, kt('Classement · ' + d.list.length + ' modèles · numéros = ordre d’essai', 'Ranking · ' + d.list.length + ' models · numbers = order of try') + (d.sansScore > 0 ? kt(' · ' + d.sansScore + ' sans score', ' · ' + d.sansScore + ' without a score') : '')) : null,
          h('p', { className: 'kar-note' }, requeteTxt(info.requete)),
          h('div', { className: 'kar-rks', 'data-kb': 'routing-ranking' }, (() => {
            // The order of try first (the pick is no. 1), then the other models by score (owner, 2026-12-08: « the first ones are not shown »).
            const essais = d.chain.map((c) => d.list.find((x) => x.cle === c)).filter(Boolean)
            return essais.concat(d.list.filter((x) => essais.indexOf(x) < 0)).slice(0, Math.max(14, essais.length))
          })().map((x) => {
            const ci = d.chain.indexOf(x.cle)
            return h('div', { key: x.cle, className: 'kar-rk' + (x.cle === d.pick ? ' me' : '') + (x.auDessus ? '' : ' below') },
              ci >= 0 ? h('span', { className: 'kar-nb' + (ci === 0 ? ' one' : '') }, String(ci + 1)) : h('span', null),
              pastille(x, 22),
              h('span', { className: 'kar-rk-n', title: x.cle }, x.nom, h('small', null, x.fournisseur + (x.estime ? kt(' · score estimé', ' · estimated score') : ''))),
              h('span', { className: 'kar-rk-bar' }, h('i', { style: { width: Math.max(0, Math.min(100, x.score)) + '%' } }), h('em', { style: { left: Math.max(0, Math.min(100, d.bar)) + '%' } })),
              h('span', { className: 'kar-rk-s' }, String(Math.round(x.score))),
              h('span', { className: 'kar-rk-p', title: tarifTxt(x) }, coutTxt(x, info.requete), h('small', null, prixTxt(x))))
          }))),
        h('div', { className: 'kar-col kar-cc' },
          h('div', { className: 'kar-h' }, h('span', null, '3'), kt('Kaby choisit', 'Kaby picks')),
          choisi !== null && choisi !== undefined
            ? h('div', { className: 'kar-pick', 'data-kb': 'routing-pick' }, pastille(choisi, 40), h('b', null, choisi.nom), h('small', null, choisi.fournisseur),
              h('div', { className: 'kar-pick-c', 'data-kb': 'routing-pick-cost' }, kt('Cette question : ', 'This question: ') + coutTxt(choisi, info.requete)),
              choisi.tarif ? h('small', { className: 'kar-pick-t' }, tarifTxt(choisi)) : null,
              w !== null && w.ready ? h('div', { className: 'kar-pick-c', 'data-kb': 'routing-worker' }, 'Worker : ' + w.label + kt(' · 0 $ en plus · ton abonnement', ' · $0 extra · your plan')) : null)
            : h('div', { className: 'kar-pick no' }, '—'),
          h('p', { className: 'kar-note' }, raisonTxt(d), (d.field === 'image' || d.field === 'video') ? kt(' Le chat garde son modèle : l’image ou la vidéo est faite par les outils de création de Kaby.', ' The chat keeps its model: the picture or video is made by Kaby’s creation tools.') : ''),
          d.raison === 'local-aucun' ? h('button', { type: 'button', className: 'kar-linkb', 'data-kb': 'routing-mode-best', onClick: () => ecrire({ routingMode: 'best' }) }, kt('Revenir à « Meilleure réponse »', 'Back to “Best answer”')) : null,
          // A better model the « ZDR only » or « Europe only » option left out: named, with the way to let it back in (Miled, 2026-12-09).
          d.ecarte ? h('p', { className: 'kar-note', 'data-kb': 'routing-left-out' },
            (d.ecarte.cause === 'zdr' ? kt('« ZDR only » : ', '“ZDR only”: ') : d.ecarte.cause === 'gratuit' ? kt('« Gratuit » : ', '“Free”: ') : d.ecarte.cause === 'machines' ? kt('« Sur mes machines » : ', '“On my machines”: ') : kt('« Europe only » : ', '“Europe only”: ')) + nomCourt(d.ecarte.cle) + kt(' (' + Math.round(d.ecarte.score) + ') ferait mieux, mais il est écarté', ' (' + Math.round(d.ecarte.score) + ') would do better, but it is left out') + (d.ecarte.cause === 'zdr' ? kt(' : son fournisseur garde les données. ', ': its provider keeps the data. ') : d.ecarte.cause === 'gratuit' ? kt(' : il est payant. ', ': it is not free. ') : d.ecarte.cause === 'machines' ? kt(' : il ne tourne pas sur tes machines. ', ': it does not run on your machines. ') : kt(' : il n’est pas hébergé en Europe. ', ': it is not hosted in Europe. ')),
            h('button', { type: 'button', className: 'kar-linkb', 'data-kb': 'routing-left-out-off', onClick: () => ecrire(d.ecarte.cause === 'zdr' ? { routingZdrAll: false } : d.ecarte.cause === 'gratuit' ? { routingFreeOnly: false } : d.ecarte.cause === 'machines' ? { routingLocalOnlyAuto: false } : { routingEuOnly: false }) }, d.ecarte.cause === 'zdr' ? kt('Désactiver « ZDR only »', 'Turn off “ZDR only”') : d.ecarte.cause === 'gratuit' ? kt('Désactiver « Gratuit »', 'Turn off “Free”') : d.ecarte.cause === 'machines' ? kt('Désactiver « Sur mes machines »', 'Turn off “On my machines”') : kt('Désactiver « Europe only »', 'Turn off “Europe only”'))) : null,
          w !== null && !w.ready ? h('p', { className: 'kar-note' }, w.label + kt(' est près de sa limite : une longue tâche de code ira au modèle ci-dessus.', ' is near its limit: a long coding task goes to the model above.')) : null,
          d.chain.length > 1 ? h('div', { className: 'kar-fb', 'data-kb': 'routing-fallbacks' },
            h('div', { className: 'kar-fb-h' }, kt('S’il ne répond pas', 'If it does not answer')),
            d.chain.slice(1, 6).map((c, i) => { const x = parCle[c] || { cle: c, nom: nomCourt(c), fournisseur: '', score: 0 }; return h('div', { key: c, className: 'kar-fbr' + (x.auDessus === false ? ' low' : '') }, h('span', { className: 'kar-nb' }, String(i + 2)), pastille(x, 20), h('span', { title: tarifTxt(x) }, x.nom, h('small', null, Math.round(x.score) + ' · ' + parQuestion(x, info.requete) + (x.auDessus === false ? kt(' · sous la barre', ' · below the bar') : '')))) }),
            h('div', { className: 'kar-fbr end' }, h('span', { className: 'kar-nb' }, '…'), h('span', null, kt('puis Kaby te demande', 'then Kaby asks you')))) : null))

      const sc = info.scores || {}
      return h('div', { className: 'kaa-page kar-page', 'data-kb': 'routing-page' },
        ...entete(),
        // Settings on the left, narrow; « Try it » and its result on the right, where the chart has room (Miled, 2026-12-08).
        h('div', { className: 'kar-cols' },
          h('div', { className: 'kar-left', 'data-kb': 'routing-settings' },
            // The old Auto mode's typed list limits the models AI Routing picks from: said here, with the way out in one click.
            info.portee && info.portee.scope !== 'all' ? h('div', { className: 'kaa-cache kar-scope', 'data-kb': 'routing-scope', role: 'note' },
              h('span', null, info.portee.scope === 'custom' && info.portee.reachable === 0
                ? kt('Les ' + info.portee.count + ' modèles de ta liste ne répondent plus : le routage choisit parmi tous tes modèles connectés.', 'The ' + info.portee.count + ' models of your list no longer answer: AI Routing picks among all your connected models.')
                : info.portee.scope === 'custom'
                ? kt('Le routage ne choisit que parmi les ' + info.portee.count + ' modèles de ta liste (Réglages avancés › Modèles).', 'AI Routing only picks among the ' + info.portee.count + ' models of your list (Advanced settings › Models).')
                : kt('Le routage ne choisit que parmi les modèles gratuits.', 'AI Routing only picks among the free models.')),
              h('button', { type: 'button', className: 'kar-linkb', 'data-kb': 'routing-scope-all', onClick: () => fetch('/kybernos-auto/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoScope: 'all' }) }).then((r) => r.json()).then((j) => { if (j && j.ok !== false) lire(); else setMsg(refusTxt(j)) }).catch((e) => setMsg(String(e && e.message ? e.message : e))) },
                kt('Utiliser tous les modèles connectés', 'Use all connected models'))) : null,
            ligne('Mode', kt('La meilleure réponse, les modèles gratuits d’abord, cet ordinateur seulement, ou privé : Mon GPU et cet ordinateur.', 'Best answer, free models first, this computer only, or private: My GPU and this computer.'),
              h('div', { className: 'kaa-seg', role: 'radiogroup', 'data-kb': 'routing-mode' }, [['best', kt('Meilleure réponse', 'Best answer')], ['free', kt('Gratuit d’abord', 'Free first')], ['local', kt('Local seulement', 'Local only')], ['private', kt('Privé', 'Private')]].map(([k, l]) =>
                h('button', { key: k, type: 'button', role: 'radio', 'aria-checked': String(reg.mode === k), disabled: reg.privateAll === true && k !== 'private', title: reg.privateAll === true && k !== 'private' ? kt('Coupe « 100 % privé » pour changer de mode', 'Turn “100 % private” off to change the mode') : undefined, className: 'kaa-seg-btn' + (reg.mode === k ? ' on' : ''), onClick: () => ecrire({ routingMode: k }) }, l))), null, true),
            ligne(kt('100 % privé', '100 % private'), kt('Aucun appel IA ne sort de tes machines : seulement Mon GPU et les modèles de cet ordinateur. Tout autre modèle est bloqué avant l’envoi, même choisi à la main. Un badge le rappelle dans la zone de saisie.', 'No AI call leaves your machines: only My GPU and the models of this computer. Any other model is held before sending, even picked by hand. A badge says so in the composer.'),
              interrupteur(reg.privateAll === true, 'routingPrivateAll', kt('100 % privé', '100 % private'))),
            // One cursor between Better, Cheaper and Faster (owner, 2026-12-08), in place of the Cheaper–Better slider. A profile that only
            // has the old slider starts from its position, with no speed.
            (() => {
              const tri = Array.isArray(reg.triangle) ? reg.triangle : (() => { const bb = Math.max(0, Math.min(100, 50 + reg.biais * 25)); return [bb, 100 - bb, 0] })()
              return ligne(kt('Kaby penche vers', 'Kaby leans to'), triTxt(tri),
                h(Triangle, { valeur: tri, onChange: (w) => { setInfo({ ...info, reglages: { ...reg, triangle: w } }); ecrire({ routingTriangle: w }) } }), null, true)
            })(),
            ligne(kt('Demander avant une image ou une vidéo payante', 'Ask before a paid image or video'), kt('Montre le prix d’abord et attend ton oui.', 'Shows the price first and waits for your yes.'),
              interrupteur(reg.askMedia === true, 'routingAskPaidMedia', kt('Demander avant une image ou une vidéo payante', 'Ask before a paid image or video'))),
            ligne(kt('Données privées', 'Private data'), kt('Un message qui contient une date de naissance, la santé de quelqu’un, une adresse, un téléphone, un RIB, une fiche de paie ou un nom de ta liste privée ne va que vers cet ordinateur, Mon GPU ou un fournisseur qui ne garde rien (ZDR). Cela vaut aussi pour un modèle choisi à la main et pour les tâches. Le message est lu sur cet ordinateur, avant tout envoi. Des règles simples le lisent : un nom seul n’est pas reconnu.', 'A message with a birth date, someone’s health, an address, a phone number, bank details, a payslip or a name of your private list only goes to this computer, My GPU or a provider that keeps nothing (ZDR). This holds for a model picked by hand and for tasks too. The message is read on this computer, before anything is sent. Simple rules read it: a name alone is not recognised.'),
              interrupteur(reg.prive === true, 'routingPrivate', kt('Données privées', 'Private data'), reg.prive === true
                ? kt('Allumé : un message privé n’est jamais envoyé à un modèle qui garde les données. Éteins pour tout envoyer sans contrôle ; tes notes #privacy continuent de s’appliquer.', 'On: a private message is never sent to a model that keeps data. Turn it off to send everything unchecked; your #privacy notes still apply.')
                : kt('Éteint : tes messages privés peuvent partir vers n’importe quel modèle. Seules tes notes #privacy s’appliquent.', 'Off: your private messages may go to any model. Only your #privacy notes apply.'))),
            // The rest is for the person who knows what they want: closed until asked for.
            h('details', { className: 'kar-more', 'data-kb': 'routing-more' }, h('summary', null, kt('Plus de règles', 'More rules')),
            // No « Auto Mode » switch here (owner, 2026-12-08): Auto is always there, picked in the composer like any model.
            ligne(kt('Modèle qui lit ta demande', 'Model that reads your request'), decLigne,
              decSelect, null, true),
            ligne(kt('Garder le même modèle dans un chat', 'Keep the same model in a chat'), kt('Kaby relit chaque message : le chat monte si la demande est plus difficile, et garde sinon son modèle tant que le cache du fournisseur est chaud.', 'Kaby reads every message: the chat moves up when a request is harder, and otherwise keeps its model while the provider’s cache is warm.'), null,
              h('span', { className: 'kar-cmini', 'data-kb': 'routing-cache' }, cacheTxt)),
            ligne(kt('Fournisseurs qui ne gardent rien (ZDR)', 'Providers that keep nothing (ZDR)'), kt('Auto ne prend que cet ordinateur et les fournisseurs qui ne gardent aucune donnée (ceux que tu as déclarés ZDR, et les modèles Kybernos Cloud que le serveur dit ZDR). Moins de modèles au choix.', 'Auto only takes this computer and the providers that keep no data (the ones you declared ZDR, and the Kybernos Cloud models the server says are ZDR). Fewer models to choose from.'),
              interrupteur(reg.zdrTout === true, 'routingZdrAll', kt('ZDR seulement', 'ZDR only'))),
            ligne(kt('Hébergé en Europe seulement', 'Hosted in Europe only'), kt('Auto ne prend que cet ordinateur et les fournisseurs hébergés en Europe (Mistral, Scaleway, OVHcloud, IONOS, Infomaniak…). Un modèle Kybernos Cloud compte quand le serveur le dit hébergé en Europe.', 'Auto only takes this computer and the providers hosted in Europe (Mistral, Scaleway, OVHcloud, IONOS, Infomaniak…). A Kybernos Cloud model counts when the server says it is hosted in Europe.'),
              interrupteur(reg.europe === true, 'routingEuOnly', kt('Hébergé en Europe seulement', 'Hosted in Europe only'))),
            h('div', { className: 'kar-src', 'data-kb': 'routing-source' },
              kt('Scores : Artificial Analysis + BenchLM + Epoch AI, par domaine · rafraîchis chaque jour tout seuls · dernière lecture ', 'Scores: Artificial Analysis + BenchLM + Epoch AI, by field · refreshed every day by itself · last: ') + ilYa(sc.at) + ' · ',
              h('button', { type: 'button', className: 'kar-linkb', 'data-kb': 'routing-refresh', onClick: rafraichir }, kt('Rafraîchir maintenant', 'Refresh now')),
              rafraichi !== '' ? ' · ' + rafraichi : null))),
          h('div', { className: 'kar-right', 'data-kb': 'routing-tryit' },
            h('div', { className: 'kar-sec' }, kt('Essayer', 'Try it')),
            h('div', { className: 'kar-tryrow' },
              h('div', { className: 'kar-try' },
                h('input', { 'data-kb': 'routing-try', 'aria-label': kt('Essaie une demande', 'Try a request'), placeholder: kt('Tape une demande, puis Essayer', 'Type a request, then Try'), value: texte, onChange: (e) => setTexte(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') lancer(texte) } })),
              h('button', { type: 'button', className: 'kaa-ajout-btn kar-trybtn', 'data-kb': 'routing-try-btn', disabled: calcul || texte.trim() === '', onClick: () => lancer(texte) }, calcul ? kt('Lecture…', 'Reading…') : kt('Essayer', 'Try'))),
            h('div', { className: 'kar-exs' }, exemples().map((e) => h('button', { key: e, type: 'button', className: 'kar-tag' + (e === demande ? ' on' : ''), title: e, onClick: () => lancer(e) }, e))),
            resultat,
            msg !== '' ? h('p', { className: 'kaa-err' }, msg) : null)),
        h('button', { type: 'button', className: 'kaa-pli', 'data-kb': 'auto-advanced', 'aria-expanded': String(avance), onClick: () => setAvance(!avance) },
          h('span', { 'aria-hidden': 'true' }, avance ? '▾ ' : '▸ '), kt('Réglages avancés', 'Advanced settings'), h('small', null, kt(' · tâches déléguées, repli du chat, santé des modèles', ' · delegated tasks, chat fallback, model health'))),
        avance ? h(KbAutoSettings, { embedded: true }) : null)
    }

    // ── 3. AI Routing in the agents' sheets (validated mock-up agent-model-routing, 2026-12-08) ─────────────────
    // Lent to the Agent Team sheet (kybernos-plugin) through window.__KB_AUTO__: `KabyModel` is Kaby's Model page, `Reco` the
    // « Recommended » group at the top of a role's model picker. Without this plugin the sheet keeps its own page.
    // What Kaby is asked, for its two recommended models (Kaby's instructions are the person's own and vary too much to read).
    const KABY_TACHE = 'Personal assistant: e-mails, calendar, documents, research, small tasks on the computer'
    const nomDe = (cle) => String(cle || '').split('/').slice(1).join('/') || String(cle || '')
    const recoCache = new Map()
    const lireReco = (texte) => {
      const t = String(texte || '').trim()
      if (t === '') return Promise.resolve(null)
      if (recoCache.has(t)) return recoCache.get(t)
      const p = fetch('/kybernos-auto/routing/recommend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texte: t }) })
        .then((r) => r.json()).then((j) => (j && j.ok === true ? j : null)).catch(() => null)
      recoCache.set(t, p)
      p.then((j) => { if (j === null) recoCache.delete(t) })
      return p
    }
    const lectureTxt = (j) => [champTxt(j.sig.field), kt('niveau ', 'level ') + niveauTxt(j.sig.level).toLowerCase(), j.sig.sensible ? kt('données privées', 'private data') : kt('pas de données privées', 'no private data')].join(' · ')
    const radio = (on, onPick, ic, titre, sous, fin, kb) => h('div', {
      role: 'radio', tabIndex: 0, 'aria-checked': String(on), className: 'kb8-sp-row kam-r' + (on ? ' on' : ''), 'data-kb': kb,
      onClick: (ev) => { if (ev.target.closest && ev.target.closest('select,button')) return; onPick() },
      onKeyDown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onPick() } }
    }, h('span', { className: 'kam-dot', 'aria-hidden': 'true' }), h('span', { className: 'kb8-sp-ic', 'aria-hidden': 'true' }, ic), h('span', { className: 'kb8-sp-tx' }, h('strong', null, titre), sous ? h('span', { className: 'sub' }, sous) : null), fin || null)
    const ICS = { auto: '✦', fixe: '▣', non: '✕', chat: '◌' }

    const KabyModel = (props) => {
      const [info, setInfo] = React.useState(null)
      const [reco, setReco] = React.useState(null)
      const [modeles, setModeles] = React.useState([])
      const [choix, setChoix] = React.useState(null)
      const [reglagesOuverts, setReglagesOuverts] = React.useState(false)
      const [msg, setMsg] = React.useState('')
      React.useEffect(() => {
        fetch('/kybernos-auto/routing').then((r) => r.json()).then((j) => { if (j && j.ok === true) setInfo(j) }).catch(() => setMsg(kt('Routage IA ne répond pas.', 'AI Routing is not answering.')))
        fetch('/kybernos-auto/models').then((r) => r.json()).then((j) => { if (j && j.ok === true) setModeles((j.models || []).filter((m) => m.connecte === true).map((m) => m.cle).sort()) }).catch(() => {})
        lireReco(KABY_TACHE).then(setReco)
      }, [])
      const ecrire = (patch) => fetch('/kybernos-auto/routing/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
        .then((r) => r.json()).then((j) => { if (j && j.ok === true) { setInfo((o) => ({ ...(o || {}), reglages: j.reglages })); setMsg(''); setChoix(null) } else setMsg(refusTxt(j)) }).catch(() => setMsg(kt('Non enregistré.', 'Not saved.')))
      const tete = h('div', { className: 'ph', 'data-kb': 'agent-page-head' },
        h('div', { className: 'grow' }, h('h2', null, kt('Modèle', 'Model')), h('p', null, kt('Le modèle avec lequel ' + props.name + ' parle, et son secours.', 'The model ' + props.name + ' talks with, and its fallback.'))),
        h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline kb9v-ib', 'aria-label': kt('Réglages des modèles', 'Model settings'), title: kt('Réglages des modèles', 'Model settings'), 'aria-pressed': String(reglagesOuverts), 'data-kb': 'agent-model-settings', onClick: () => setReglagesOuverts(!reglagesOuverts) }, '⚙'))
      if (info === null) return h('div', { className: 'kb8-sp', 'data-kb': 'agent-model-page' }, tete, h('p', { className: 'sub' }, msg !== '' ? msg : kt('Chargement…', 'Loading…')))
      const reg = info.reglages
      const modeP = reg.auto !== true ? 'chat' : (reg.primary !== '' ? 'fixe' : 'auto')
      const modeF = reg.fallback === 'auto' ? 'auto' : (reg.fallback === 'none' ? 'non' : 'fixe')
      const liste = (val, onVal) => h('select', { className: 'field kam-sel', 'data-kb': 'agent-model-select', value: val, onChange: (e) => onVal(e.target.value), 'aria-label': kt('Modèle', 'Model') },
        h('option', { value: '' }, kt('Choisir un modèle…', 'Pick a model…')), modeles.map((c) => h('option', { key: c, value: c }, c)))
      const changer = (qui, actuel) => choix === qui
        ? liste(actuel, (v) => { if (v !== '') ecrire(qui === 'p' ? { routingAuto: true, routingPrimary: v } : { routingFallback: v }) })
        : h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'agent-model-change', onClick: () => setChoix(qui) }, kt('Changer…', 'Change…'))
      const valeur = reco && reco.value ? reco.value : null
      const carte = (x, genre, pick) => x === null ? null : h('div', { className: 'kam-reco' + (reg.primary === x.cle || reg.fallback === x.cle ? ' used' : ''), key: genre, 'data-kb': 'agent-model-reco', 'data-model': x.cle },
        h('div', { className: 'kam-rh' }, h('span', { className: 'kam-kind' }, genre), pick ? h('span', { className: 'kam-badge' }, kt('Le choix de Kaby', 'Kaby’s pick')) : null),
        h('div', { className: 'kam-rm' }, h('span', { className: 'kar-logo', style: { width: '30px', height: '30px' } }, String(x.fournisseur || '?').charAt(0).toUpperCase()), h('span', null, h('strong', { className: 'kam-mono' }, x.nom), h('span', { className: 'sub' }, x.fournisseur))),
        h('div', { className: 'kam-rs' }, h('span', null, champTxt(reco.sig.field) + ' ', h('b', null, String(x.score)), x.estime ? kt(' (estimé)', ' (estimated)') : ''), h('span', null, h('b', null, prixTxt(x)))),
        h('div', { className: 'kam-ra' },
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm ' + (reg.primary === x.cle ? 'kbm-btn-outline' : 'kbm-btn-primary'), 'data-kb': 'agent-model-use-primary', disabled: reg.primary === x.cle && reg.auto === true, onClick: () => ecrire({ routingAuto: true, routingPrimary: x.cle }) }, reg.primary === x.cle && reg.auto === true ? kt('✓ Principal', '✓ Primary') : kt('Utiliser comme principal', 'Use as primary')),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kb': 'agent-model-use-fallback', disabled: reg.fallback === x.cle, onClick: () => ecrire({ routingFallback: x.cle }) }, reg.fallback === x.cle ? kt('✓ Secours', '✓ Fallback') : kt('Utiliser comme secours', 'Use as fallback'))))
      const seg = (opts, val, onVal, kb) => h('div', { className: 'kb8-sp-seg kam-seg', role: 'radiogroup', 'data-kb': kb }, opts.map((o) => h('button', { type: 'button', key: o[0], role: 'radio', 'aria-checked': String(o[0] === val), className: o[0] === val ? 'on' : '', onClick: () => onVal(o[0]) }, o[1])))
      const pente = reg.biais < 0 ? 'cost' : (reg.biais > 0 ? 'quality' : 'balanced')
      return h('div', { className: 'kb8-sp', 'data-kb': 'agent-model-page' }, tete,
        h('section', { className: 'c4', 'data-kb': 'agent-model-primary' },
          h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kt('Principal', 'Primary')), h('span', { className: 'sub' }, kt('Le modèle avec lequel Kaby répond.', 'The model Kaby answers with.')))),
          h('div', { className: 'kb8-sp-list kam-radios', role: 'radiogroup' },
            radio(modeP === 'auto', () => ecrire({ routingAuto: true, routingPrimary: '' }), ICS.auto, kt('Auto Mode · Routage IA', 'Auto Mode · AI Routing'),
              kt('Kaby choisit le modèle de chaque nouveau chat selon ta demande : le moins cher qui suffit.', 'Kaby picks the model of each new chat from what you ask: the cheapest one good enough for the request.') + (valeur ? kt(' Pour son travail habituel : ', ' Kaby’s usual work today: ') + valeur.nom + '.' : ''), null, 'agent-model-auto'),
            radio(modeP === 'fixe', () => { if (reg.primary !== '') ecrire({ routingAuto: true }); else setChoix('p') }, ICS.fixe, kt('Toujours le même modèle', 'Always the same model'),
              reg.primary !== '' ? reg.primary : kt('Aucun choisi pour l’instant.', 'None picked yet.'), changer('p', reg.primary), 'agent-model-fixed'),
            radio(modeP === 'chat', () => ecrire({ routingAuto: false }), ICS.chat, kt('Choisi dans le chat', 'Picked in the chat'),
              kt('Le sélecteur de modèle du chat, comme avant : Auto Mode est éteint pour tous les chats.', 'The chat’s model selector, as before: Auto Mode is off for every chat.'), null, 'agent-model-chat'))),
        h('section', { className: 'c4' + (modeP === 'chat' ? ' kam-dim' : ''), 'data-kb': 'agent-model-fallback' },
          h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kt('Secours', 'Fallback')), h('span', { className: 'sub' }, modeP === 'chat'
            ? kt('Pour les chats que Kaby route (Auto Mode ou un modèle fixe). Le repli d’un modèle choisi dans le chat est dans Routage IA › Réglages avancés.', 'For the chats Kaby routes (Auto Mode or a fixed model). The fallback of a model picked in the chat is in AI Routing › Advanced settings.')
            : kt('Le modèle qui prend le relais quand le principal ne répond pas.', 'The model that takes over when the primary does not answer.')))),
          h('div', { className: 'kb8-sp-list kam-radios', role: 'radiogroup' },
            radio(modeF === 'auto', () => ecrire({ routingFallback: 'auto' }), ICS.auto, kt('Le modèle suivant du routage', 'The routing’s next model'), kt('Le suivant au-dessus de la barre, le moins cher d’abord. Kaby le dit dans le chat, puis revient au principal.', 'The next one above the bar, cheapest first. Kaby says so in the chat, then goes back to the primary.'), null, 'agent-model-fb-auto'),
            radio(modeF === 'fixe', () => { if (modeF !== 'fixe') setChoix('f') }, ICS.fixe, kt('Toujours le même modèle', 'Always the same model'), modeF === 'fixe' ? reg.fallback : kt('Aucun choisi pour l’instant.', 'None picked yet.'), changer('f', modeF === 'fixe' ? reg.fallback : ''), 'agent-model-fb-fixed'),
            radio(modeF === 'non', () => ecrire({ routingFallback: 'none' }), ICS.non, kt('Pas de secours', 'No fallback'), kt('Kaby s’arrête et te le dit quand le principal tombe.', 'Kaby stops and tells you when the primary fails.'), null, 'agent-model-fb-none'))),
        h('section', { className: 'c4', 'data-kb': 'agent-model-recos' },
          h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kt('Modèles recommandés', 'Recommended models')),
            h('span', { className: 'sub' }, reco === null ? kt('Le routage lit le travail de Kaby…', 'The routing reads Kaby’s work…') : kt('Pour le travail de Kaby, lu par le routage : ', 'For Kaby’s work, read by the routing: ') + lectureTxt(reco)))),
          reco !== null && (reco.best || reco.value) ? h('div', { className: 'kam-recos' }, carte(reco.best, kt('Meilleure réponse', 'Best answer'), false), carte(reco.value, kt('Meilleur rapport', 'Best value'), true)) : null,
          h('p', { className: 'kam-src' }, kt('Scores : Artificial Analysis + BenchLM + Epoch AI, mis à jour chaque jour.', 'Scores: Artificial Analysis + BenchLM + Epoch AI, refreshed every day.'))),
        reglagesOuverts ? h('section', { className: 'c4', 'data-kb': 'agent-model-settings-card' },
          h('div', { className: 'c4h' }, h('span', { className: 'grow' }, h('strong', null, kt('Réglages des modèles', 'Model settings')), h('span', { className: 'sub' }, kt('Les mêmes que Réglages › Routage IA.', 'The same as Settings › AI Routing.')))),
          h('div', { className: 'kb8-sp-form' },
            h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kt('Qui choisit les modèles', 'Who picks the models')), seg([['auto', kt('Auto (Routage IA)', 'Auto (AI Routing)')], ['manual', kt('Manuel', 'Manual')]], reg.auto === true ? 'auto' : 'manual', (v) => ecrire({ routingAuto: v === 'auto' }), 'agent-model-who')),
            h('div', { className: 'kb8-sp-field' }, h('span', { className: 'kb8-sp-lbl' }, kt('Kaby penche vers', 'Kaby leans to')), seg([['cost', kt('Moins cher', 'Cheaper')], ['balanced', kt('Équilibré', 'Balanced')], ['quality', kt('Meilleur', 'Better')]], pente, (v) => ecrire({ routingBias: v === 'cost' ? -1 : (v === 'quality' ? 1 : 0) }), 'agent-model-lean')),
            h('div', { className: 'kb8-sp-row kam-swrow' }, h('span', { className: 'kb8-sp-tx' }, h('strong', null, kt('Remplacer un modèle en panne par le suivant', 'Replace a failed model with the next one')), h('span', { className: 'sub' }, kt('Quand un modèle ne répond plus, Kaby passe au secours, le dit dans le chat, et revient quand il répond à nouveau.', 'When a model stops answering, Kaby moves to the fallback, says so in the chat, and goes back once it answers again.'))),
              h('button', { type: 'button', role: 'switch', className: 'sw' + (reg.fallback !== 'none' ? ' on' : ''), 'aria-checked': String(reg.fallback !== 'none'), 'data-kb': 'agent-model-replace', 'aria-label': kt('Remplacer un modèle en panne', 'Replace a failed model'), onClick: () => ecrire({ routingFallback: reg.fallback === 'none' ? 'auto' : 'none' }) })))) : null,
        msg !== '' ? h('p', { className: 'kaa-err' }, msg) : null)
    }

    // The « Recommended for <role> » group at the top of a role's model picker: the role's prompt read by the routing, then its
    // best answer and its best value, drawn as the picker's own rows (click to look, double-click to use).
    const Reco = (props) => {
      const [j, setJ] = React.useState(null)
      React.useEffect(() => { let vivant = true; lireReco(props.text).then((r) => { if (vivant) setJ(r) }); return () => { vivant = false } }, [props.text])
      if (j === null || (!j.best && !j.value)) return null
      const pool = Array.isArray(props.pool) ? props.pool : []
      const trouver = (x) => { const route = x.cle.split('/')[0]; const id = nomDe(x.cle); return pool.find((m) => m.provider === route && m.id === id) || pool.find((m) => m.id === id) || null }
      const rangee = (x, genre, pick) => {
        if (x === null) return null
        const m = trouver(x)
        return h('div', { key: x.cle, role: 'option', 'aria-selected': String(m !== null && props.sel === m), 'aria-disabled': String(m === null), className: 'kbm-pk-row kam-rr' + (m !== null && props.sel === m ? ' pick' : '') + (m === null ? ' dis' : ''), 'data-kb': 'model-picker-reco', 'data-model': x.cle,
          title: m === null ? kt('Pas dans cette liste (fournisseur non connecté ou autre type de modèle)', 'Not in this list (provider not connected, or another kind of model)') : '',
          onClick: () => { if (m !== null) props.pick(m) }, onDoubleClick: () => { if (m !== null) props.use(m) } },
        h('span', { className: 'kbm-pk-tile', 'aria-hidden': 'true' }, String(x.fournisseur || '?').charAt(0).toUpperCase()),
        h('span', { className: 'kbm-pk-rn' }, h('span', { className: 'kbm-mono kbm-pk-id' }, x.nom),
          h('span', { className: 'kbm-pk-caps' }, h('span', { className: 'kbm-pk-prov' }, x.fournisseur), h('span', { className: 'kam-kind2' }, genre), h('span', { className: 'kam-score' }, champTxt(j.sig.field) + ' ' + x.score), pick ? h('span', { className: 'kam-badge' }, kt('Le choix de Kaby', 'Kaby’s pick')) : null)),
        h('span', { className: 'kbm-mono kbm-pk-meta' }, m !== null && m.short ? m.short : prixTxt(x)))
      }
      return h(React.Fragment, null,
        h('div', { className: 'kbm-cb-grp kam-rg', role: 'presentation' }, h('span', null, kt('Recommandés pour ', 'Recommended for ') + (props.role || '') + ' · ' + kt('Routage IA', 'AI Routing')), h('span', null, '2')),
        h('div', { className: 'kam-why' }, kt('Lu dans le prompt du rôle : ', 'Read from the role’s prompt: ') + lectureTxt(j) + ' · ' + kt('barre ', 'bar ') + j.bar),
        rangee(j.best, kt('Meilleure réponse', 'Best answer'), false), rangee(j.value, kt('Meilleur rapport', 'Best value'), true))
    }
    try { if (typeof window !== 'undefined') window.__KB_AUTO__ = Object.assign(window.__KB_AUTO__ || {}, { KabyModel, Reco }) } catch (e) { /* no window */ }

    // ── « Why this model » (lot 6, 2026-12-18) ─────────────────────────────────────────────────────────────────────────────────────────
    // The Session panel's rows (Model, Cache hit, Private data), the « why › » of each subagent and team member, and the demo chat open one
    // pane: what Auto Mode recorded for that chat or that task, turn by turn. Only what the record holds: a figure it does not have is not drawn.
    // KB-WHY-PURE-BEGIN
    const WHY_FIELD = { generic: ['général', 'general'], finance: ['finance', 'finance'], legal: ['juridique', 'legal'], medical: ['médical', 'medical'], coding: ['code', 'coding'], writing: ['écriture', 'writing'], image: ['image', 'image'], video: ['vidéo', 'video'] }
    const WHY_LEVEL = { draft: ['brouillon', 'draft'], normal: ['normal', 'normal'], expert: ['expert', 'expert'] }
    const WHY_STYLE = { direct: ['réponse directe', 'direct answer'], thinking: ['réflexion', 'thinking'], agent: ['agent, avec outils', 'agent, with tools'] }
    const whyMot = (table, k, kt) => { const t = table[k]; return t ? kt(t[0], t[1]) : (typeof k === 'string' ? k : '') }
    /** A model's name as the pane shows it: the demo's recorded name, else the last part of its key. */
    const whyNom = (cle, noms) => (noms !== null && typeof noms === 'object' && typeof noms[cle] === 'string' ? noms[cle] : String(cle || '').split('/').pop())
    /** The price of a pick as recorded (its list price per unit), or '' when the record has none. */
    const whyPrix = (p, kt) => {
      if (p === null || typeof p !== 'object' || typeof p.prix !== 'number' || !Number.isFinite(p.prix)) return ''
      if (p.prix === 0) return kt('gratuit', 'free')
      const u = p.unite === 'M' || p.unite === undefined ? kt('M tokens', 'M tokens') : String(p.unite)
      return '$' + (p.prix < 1 ? String(Math.round(p.prix * 1000) / 1000) : String(Math.round(p.prix * 100) / 100)) + ' / ' + u + kt(' (prix catalogue, 3 parts d’entrée pour 1 de sortie)', ' (list price, 3 parts input to 1 output)')
    }
    /** Why this pick, in one sentence, from the record's own facts. */
    const whyPhrase = (t, kt) => {
      const p = t.pourquoi !== null && typeof t.pourquoi === 'object' ? t.pourquoi : null
      if (t.raison === 'cache' && t.retour) return kt('Retour au modèle 1 de ce chat : son cache est chaud, le contexte est relu à prix réduit.', 'Back to model 1 of this chat: its cache is warm, the context is read again at a lower price.')
      if (t.raison === 'memoire') return kt('Une note #privacy de ta mémoire couvre ce message : seuls les modèles qu’elle permet comptaient.', 'A #privacy note of your memory covers this message: only the models it allows counted.')
      if (t.raison === 'recette') return kt('Une recette #routing de ta mémoire choisit ce modèle pour ce travail.', 'A #routing recipe of your memory picks this model for this work.')
      if (t.raison === 'fixed') return kt('Le modèle fixé dans AI Routing.', 'The model set in AI Routing.')
      if (p === null) return ''
      const bar = Number.isFinite(t.bar) ? kt(' (barre de qualité {b})', ' (quality bar {b})').replace('{b}', String(t.bar)) : ''
      if (p.code === 'top' || p.code === 'top-cheapest') return kt('Le meilleur score pour cette demande : {s}/100.', 'The best score for this request: {s}/100.').replace('{s}', String(p.score))
      if (p.code === 'cheapest') return kt('Le moins cher des {n} modèles assez bons{b} ; score {s}/100, le meilleur était {m}.', 'The cheapest of the {n} models good enough{b}; score {s}/100, the best was {m}.').replace('{n}', String(p.n)).replace('{b}', bar).replace('{s}', String(p.score)).replace('{m}', String(p.best))
      if (p.code === 'balance') return kt('Au-dessus de la barre{b}, choisi pour son prix et sa vitesse ; score {s}/100.', 'Above the bar{b}, picked for its price and speed; score {s}/100.').replace('{b}', bar).replace('{s}', String(p.score))
      if (p.code === 'private') return kt('Données privées : seulement un modèle de tes machines ou sans conservation ; score {s}/100.', 'Private data: only a model of your machines or with zero retention; score {s}/100.').replace('{s}', String(p.score))
      if (p.code === 'pinned') return kt('Épinglé dans AI Routing pour ce domaine et ce niveau.', 'Pinned in AI Routing for this field and level.')
      if (p.code === 'below') return kt('Repli : sous la barre de qualité, les meilleurs ne répondaient pas.', 'Fallback: under the quality bar, the better ones did not answer.')
      return ''
    }
    /** A turn not routed by Auto Mode, in one sentence. */
    const whyCause = (t, kt) => {
      if (t.cause === 'chosen') return kt('Modèle choisi à la main : Auto Mode n’a pas choisi.', 'Model picked by hand: Auto Mode did not choose.')
      if (t.cause === 'delegation') return kt('Comme le chat principal : la tâche garde le modèle de son chat.', 'Same as main chat: the task keeps its chat’s model.')
      if (t.cause === 'given') return kt('Modèle choisi au lancement de la tâche, pas celui du chat principal ({m}). Auto Mode ne change pas ce choix.', 'Model picked when the task started, not the main chat’s ({m}). Auto Mode leaves that choice alone.').replace('{m}', whyNom(t.parentModel, null))
      if (t.cause === 'role') return kt('Son rôle d’équipe nomme son modèle.', 'Its team role names its model.')
      if (t.cause === 'media') return kt('Image ou vidéo : Auto Mode ne choisit pas ici.', 'Picture or video: Auto Mode does not pick here.')
      if (t.cause === 'none') return kt('Aucun modèle de la liste A ne répondait : le modèle donné est gardé.', 'No model of the A list answered: the given model is kept.')
      return ''
    }
    /** « why › » of a subagent or a team member, short: who picked its model. */
    const whyCourt = (r, kt) => {
      if (r === null || typeof r !== 'object') return ''
      const note = Array.isArray(r.memoire) && r.memoire.length > 0 ? ' · #privacy' : (typeof r.recette === 'string' ? ' · #routing' : '')
      if (r.routed === true) return kt('Auto Mode', 'Auto Mode') + note
      if (r.cause === 'delegation') return kt('Comme le chat principal', 'Same as main chat')
      if (r.cause === 'given') return kt('Choisi au lancement de la tâche', 'Picked when the task started')
      if (r.cause === 'role' || (typeof r.team === 'string' && r.routed !== true)) return kt('Rôle d’équipe', 'Team role')
      if (r.cause === 'chosen') return kt('Choisi à la main', 'Picked by hand')
      return ''
    }
    /** The pane's view of one turn: what Kaby read, the filters and the A list, the note used, the pick and its price, the warm-cache return,
     *  the members. Each part is null when the record does not hold it. */
    const whyVue = (t, ctx, kt) => {
      if (t === null || typeof t !== 'object') return null
      const noms = ctx && ctx.noms ? ctx.noms : null
      const notes = ctx && ctx.notes ? ctx.notes : {}
      const sig = t.sig !== null && typeof t.sig === 'object' ? t.sig : null
      const lu = sig === null ? null : [
        [kt('Domaine', 'Field'), whyMot(WHY_FIELD, sig.field, kt)],
        [kt('Niveau', 'Level'), whyMot(WHY_LEVEL, sig.level, kt)],
        sig.style ? [kt('Réponse', 'Answer'), whyMot(WHY_STYLE, sig.style, kt)] : null,
        [kt('Données privées', 'Private data'), sig.sensible === true ? kt('oui', 'yes') : (t.raison === 'memoire' ? kt('selon ta note', 'as your note says') : kt('non', 'no'))]
      ].filter(Boolean)
      const f = t.filtres !== null && typeof t.filtres === 'object' ? t.filtres : null
      // The routing triangle the bar came from (Better against Cheaper sets how close to the best model a pick must be).
      const tri = f !== null && Array.isArray(f.triangle) && f.triangle.length === 3 ? kt('Meilleur {a} · Moins cher {b} · Plus rapide {c}', 'Better {a} · Cheaper {b} · Faster {c}').replace('{a}', String(f.triangle[0])).replace('{b}', String(f.triangle[1])).replace('{c}', String(f.triangle[2])) : null
      const chips = f === null ? null : [f.free ? kt('Gratuit', 'Free') : null, f.local ? kt('Sur mes machines', 'On my machines') : null, f.zdr ? 'ZDR' : null, f.europe ? kt('En Europe', 'In Europe') : null, f.privateAll ? kt('100 % privé', '100 % private') : null].filter(Boolean)
      const filtres = f === null && !Number.isFinite(t.candidats) ? null : {
        chips: chips === null ? null : (chips.length > 0 ? chips.join(' · ') : kt('aucun filtre', 'no filter')),
        triangle: tri,
        liste: Number.isFinite(t.candidats) ? kt('{n} modèles de la liste A pesés', '{n} models of the A list weighed').replace('{n}', String(t.candidats)) + (Number.isFinite(t.bar) ? kt(' · barre {b}', ' · bar {b}').replace('{b}', String(t.bar)) : '') : null
      }
      const demoNotes = ctx && Array.isArray(ctx.demoNotes) ? ctx.demoNotes : []
      const ids = (Array.isArray(t.memoire) ? t.memoire : []).concat(typeof t.recette === 'string' ? [t.recette] : [])
      const note = ids.map((id) => (id === 'demo' ? demoNotes[0] : notes[id]) || null).filter(Boolean)[0] || null
      const routed = t.routed === true
      const pick = routed && typeof t.pick === 'string' ? { nom: whyNom(t.pick, noms), prix: whyPrix(t.pourquoi, kt), phrase: whyPhrase(t, kt) } : null
      const retour = t.retour !== null && typeof t.retour === 'object' && typeof t.retour.model === 'string'
        ? (typeof t.suite === 'string' ? kt('Retour à {m}, déjà utilisé dans ce chat : son cache est encore chaud{t}.', 'Back to {m}, used earlier in this chat: its cache is still warm{t}.') : kt('Retour au modèle 1 ({m}) pour son cache chaud{t}.', 'Back to model 1 ({m}) for its warm cache{t}.')).replace('{m}', whyNom(t.retour.model, noms)).replace('{t}', Number.isFinite(t.retour.tokens) ? kt(' : {k} tokens relus du cache', ': {k} tokens read from the cache').replace('{k}', String(t.retour.tokens)) : '')
        : null
      const membres = Array.isArray(t.membres) ? t.membres.map((m) => ({ role: String(m.role || ''), nom: whyNom(m.pick, noms), why: m.why === 'recipe' ? kt('recette #routing', '#routing recipe') : String(m.why || '') })) : null
      return { lu, filtres, note, pick, retour, membres, cause: routed ? '' : whyCause(t, kt), from: typeof t.from === 'string' ? whyNom(t.from, noms) : '' }
    }
    /** « Anthropic key refused, skipped »: the providers left out because their key was refused, when the turn was decided or while it was
     *  answered (the record's notice). Pure. */
    const whyCles = (t, rec, kt) => {
      const routes = (t !== null && typeof t === 'object' && Array.isArray(t.sansCle) ? t.sansCle : []).filter((r) => typeof r === 'string')
      const n = rec !== null && typeof rec === 'object' && rec.notice !== null && typeof rec.notice === 'object' ? rec.notice : null
      if (n !== null && n.code === 'KEY_REFUSED' && typeof n.from === 'string') { const r = n.from.slice(0, n.from.indexOf('/')); if (routes.indexOf(r) < 0) routes.push(r) }
      return routes.map((r) => kt('Clé {p} refusée, fournisseur écarté', '{p} key refused, skipped').replace('{p}', r.split(/[-_]/).filter((x) => x !== '').map((x) => x[0].toUpperCase() + x.slice(1)).join(' ')))
    }
    /** What Auto Mode did with a later message of a chat, and why (routing.mjs, `suiteDuChat`). '' for a first message. Pure. */
    const whySuiteTxt = (t, noms, kt) => {
      if (t === null || typeof t !== 'object' || typeof t.suite !== 'string') return ''
      const a = whyNom(t.from, noms), b = whyNom(t.pick, noms)
      const mot = {
        harder: kt('Monté de {a} à {b} : demande plus difficile.', 'Moved up from {a} to {b}: harder request.'),
        below: kt('Passé de {a} à {b} : {a} est sous la barre pour cette demande.', 'Moved from {a} to {b}: {a} is under the bar for this request.'),
        unscored: kt('Passé de {a} à {b} : {a} n’a pas de score dans ce domaine.', 'Moved from {a} to {b}: {a} has no score in this field.'),
        privacy: t.priveAvant === true
          ? kt('Forcé sur {b} : un message plus haut contient des données privées, et le modèle relit tout le chat.', 'Forced to {b}: an earlier message holds private data, and the model reads the whole chat.')
          : kt('Forcé sur {b} : ce message contient des données privées, que {a} ne doit pas lire.', 'Forced to {b}: this message holds private data that {a} may not read.'),
        'left-out': kt('Passé de {a} à {b} : {a} n’est plus proposé à Auto Mode (liste A, filtres ou fournisseur en panne).', 'Moved from {a} to {b}: {a} is no longer open to Auto Mode (A list, filters or provider down).'),
        budget: kt('Passé de {a} à {b} : ton quota est utilisé, {b} est gratuit.', 'Moved from {a} to {b}: your quota is used up, {b} is free.'),
        pinned: kt('Passé de {a} à {b}, épinglé pour ce domaine et ce niveau.', 'Moved from {a} to {b}, pinned for this field and level.'),
        recipe: kt('Passé de {a} à {b} : une recette #routing le demande pour ce travail.', 'Moved from {a} to {b}: a #routing recipe asks for it for this work.'),
        uncached: kt('Passé de {a} à {b} : {a} ne garde pas ce chat en cache chez ce fournisseur, donc le garder ne faisait rien gagner, et {b} convient mieux à cette demande.', 'Moved from {a} to {b}: {a} does not keep this chat in a cache at this provider, so staying saved nothing, and {b} suits this request better.'),
        cold: kt('Passé de {a} à {b} : le cache de {a} a expiré et {b} convient mieux à cette demande.', 'Moved from {a} to {b}: the cache of {a} expired and {b} suits this request better.'),
        effort: kt('{b} gardé, avec plus de réflexion : demande plus difficile.', '{b} kept, with more thinking: harder request.'),
        warm: kt('{b} gardé : assez bon pour cette demande, et son cache est chaud.', '{b} kept: good enough for this request, and its cache is warm.'),
        same: kt('{b} gardé : c’est aussi le bon choix pour cette demande.', '{b} kept: it is the right pick for this request too.'),
        stuck: kt('{b} gardé : les modèles plus adaptés ne répondent pas.', '{b} kept: the models that suit better do not answer.'),
        media: kt('{b} gardé : une image ou une vidéo est faite par les outils de création.', '{b} kept: a picture or a video is made by the creation tools.'),
        fixed: kt('{b} gardé : c’est le modèle fixé dans AI Routing.', '{b} kept: it is the model set in AI Routing.')
      }[t.suite]
      return mot === undefined ? '' : mot.split('{a}').join(a).split('{b}').join(b)
    }
    /** Whether that reason is a change of model (the pick's own reason then follows it). Pure. */
    const whyBouge = (t) => t !== null && typeof t === 'object' && typeof t.suite === 'string' && typeof t.pick === 'string' && t.from !== t.pick
    /** Whether question `i` was answered on the reading of an earlier one (a chat older than the reading of every message, a picture alone). Pure. */
    const whySuite = (tours, questions, i, parQ) => parQ === true && i > 0 && whyTourDe(tours, questions[i]) !== null && whyTourDe(tours, questions[i]) === whyTourDe(tours, questions[i - 1])
    /** The questions of a chat (Q1, Q2…), as Auto Mode recorded them. Pure. */
    const whyQuestions = (rec) => (rec !== null && typeof rec === 'object' && Array.isArray(rec.questions) ? rec.questions.filter((q) => q !== null && typeof q === 'object') : [])
    /** The decision a question was answered under: the last turn taken before it (its routing, or a later switch). Pure. */
    const whyTourDe = (tours, q) => {
      if (!Array.isArray(tours) || tours.length === 0) return null
      // A question that names its decision: that one, or the switch made while it was answered.
      if (q !== null && q !== undefined && Number.isFinite(q.tour)) { const sien = tours.filter((t) => t.at === q.tour); if (sien.length > 0) return sien[sien.length - 1] }
      if (q === null || q === undefined || !Number.isFinite(q.at)) return tours[tours.length - 1]
      const avant = tours.filter((t) => Number.isFinite(t.at) && t.at <= q.at + 2000)
      return avant.length > 0 ? avant[avant.length - 1] : tours[0]
    }
    /** What a question cost on a price per million tokens (input, output, cache): with the cache it read, and at list price (no cache).
     *  Null when the provider reported no tokens or the price is not known. Pure. */
    const whyCout = (q, t) => {
      if (q === null || typeof q !== 'object' || t === null || typeof t !== 'object' || !Number.isFinite(t.in) || !Number.isFinite(t.out)) return null
      const entree = Number(q.input) || 0, sortie = Number(q.output) || 0
      if (entree <= 0 && sortie <= 0) return null
      const lus = Math.min(entree, Number(q.cached) || 0)
      const cache = Number.isFinite(t.cache) ? t.cache : t.in
      return { reel: ((entree - lus) * t.in + lus * cache + sortie * t.out) / 1e6, liste: (entree * t.in + sortie * t.out) / 1e6, lus }
    }
    /** A later question on a warm cache, in one sentence: with the cache, is the model now the cheapest of the models above the bar? Pure. */
    const whyChaud = (q, cout, carte, nom, kt) => {
      if (cout === null || carte === null || typeof carte !== 'object' || !(cout.lus > 0)) return ''
      const dessus = (Array.isArray(carte.list) ? carte.list : []).filter((x) => x && x.auDessus)
      const n = Number.isFinite(carte.n) ? carte.n : dessus.length
      const autres = dessus.filter((x) => x.cle !== q.model && x.tarif && Number.isFinite(x.tarif.in) && Number.isFinite(x.tarif.out))
      const moinsCher = autres.every((x) => (q.input * x.tarif.in + q.output * x.tarif.out) / 1e6 >= cout.reel)
      const debut = kt('{n} modèle(s) au-dessus de la barre ({b}) : ', '{n} model(s) above the bar ({b}): ').replace('{n}', String(n)).replace('{b}', String(carte.bar))
      return debut + (moinsCher
        ? kt('avec son cache chaud, {m} est maintenant le moins cher d’entre eux.', 'with its warm cache, {m} is now the cheapest of them.').replace('{m}', nom)
        : kt('le chat garde {m} pour son cache chaud ({k} k tokens relus du cache).', 'the chat keeps {m} for its warm cache ({k}k tokens read from the cache).').replace('{m}', nom).replace('{k}', String(Math.round(cout.lus / 1000))))
    }
    /** The question the pane shows: the one walked to, else the one of the message it was opened from, else the last. -1 when that message has
     *  none (an older chat, a model picked by hand): another question's routing would not be its own. Pure. */
    const whyIndex = (n, nb, questions, message) => (n >= 0 && n < nb ? n : message !== '' ? questions.findIndex((q) => q.message === message) : nb - 1)
    /** What was hidden before sending, as the pane lists it: of the question shown, or of the whole chat. Null when nothing is known. Pure. */
    const whyMasque = (m, message, toutLeChat) => {
      if (m === null || typeof m !== 'object' || m.ok !== true) return null
      const x = toutLeChat ? (Array.isArray(m.all) ? { items: m.all, partial: m.partial, model: m.model, pictures: Object.values(m.messages || {}).flatMap((y) => y.pictures || []) } : null) : (m.messages && message !== '' ? m.messages[message] : null)
      if (!x || !Array.isArray(x.items)) return null
      // A picture that left with no box because nothing could be read on it: 'unread', 'none' (no reader on this computer), or 'withheld' (it did not leave).
      const etats = (Array.isArray(x.pictures) ? x.pictures : []).map((p) => p.state)
      return { items: x.items, partial: x.partial === true, model: typeof x.model === 'string' ? x.model : '', image: ['withheld', 'unread', 'none'].find((e) => etats.includes(e)) || '' }
    }
    // KB-WHY-PURE-END

    /** Read what Auto Mode recorded for a chat (and some of its children). Null when the route is not there. */
    const lireWhy = (sessionId, children) => fetch('/kybernos-auto/routing/why?sessionId=' + encodeURIComponent(sessionId || '') + (Array.isArray(children) && children.length > 0 ? '&children=' + encodeURIComponent(children.join(',')) : ''), { cache: 'no-store', headers: { accept: 'application/json' } })
      .then((r) => (r && r.ok ? r.json() : null)).catch(() => null)
    /** What kybernos-pii hid in a chat, with the values (its door, window.__KB_MASKED__). Null without it. */
    const lireMasque = (sessionId) => { try { const d = window.__KB_MASKED__; return d && typeof d.read === 'function' ? Promise.resolve(d.read(sessionId, true)).catch(() => null) : Promise.resolve(null) } catch (e) { return Promise.resolve(null) } }
    const MASQUE = { person: ['nom', 'name'], email: ['e-mail', 'e-mail'], phone: ['téléphone', 'phone number'], address: ['adresse', 'address'], account: ['numéro', 'number'], secret: ['clé ou mot de passe', 'key or password'], other: ['donnée privée', 'private detail'], unsure: ['incertain, caché par précaution', 'doubtful, hidden to be safe'] }
    const IMAGE = {
      unread: ['Une image était illisible et tu as choisi de l’envoyer.', 'A picture could not be read and you chose to send it.'],
      none: ['Cet ordinateur ne sait pas lire les images : celle-ci est partie telle quelle.', 'This computer cannot read pictures: this one left as it is.'],
      withheld: ['Les caches n’ont pas pu être posés sur une image : elle n’est pas partie.', 'The boxes could not be painted on a picture: it did not leave.']
    }
    const WHY_EVENT = 'kbwhy:open'
    const ouvrirWhy = (detail) => { try { window.dispatchEvent(new CustomEvent(WHY_EVENT, { detail: detail || {} })) } catch (e) { /* no window */ } }

    /** The pane. Desktop: a sheet on the right; a phone (narrow screen): the whole screen. */
    const KbWhyPane = () => {
      const [ouvert, setOuvert] = React.useState(null)
      const [data, setData] = React.useState(null)
      const [masques, setMasques] = React.useState(null)
      const [n, setN] = React.useState(-1)
      const [details, setDetails] = React.useState(false)
      const [seulsDessus, setSeulsDessus] = React.useState(false)
      React.useEffect(() => {
        const surOuvrir = (e) => { const d = e && e.detail ? e.detail : {}; setOuvert({ sessionId: String(d.sessionId || ''), focus: d.focus || 'model', cache: d.cache || null, label: d.label || '', message: typeof d.message === 'string' ? d.message : '' }); setData(null); setMasques(null); setN(-1); setDetails(false); setSeulsDessus(false) }
        window.addEventListener(WHY_EVENT, surOuvrir)
        return () => window.removeEventListener(WHY_EVENT, surOuvrir)
      }, [])
      React.useEffect(() => {
        if (ouvert === null || ouvert.sessionId === '') return undefined
        let parti = false
        const lire = () => Promise.all([lireWhy(ouvert.sessionId), lireMasque(ouvert.sessionId)]).then(([j, m]) => { if (!parti) { setMasques(m); setData(j || { ok: false }) } })
        lire()
        const tic = setInterval(lire, 4000)
        return () => { parti = true; clearInterval(tic) }
      }, [ouvert])
      React.useEffect(() => {
        if (ouvert === null) return undefined
        const surTouche = (e) => { if (e.key === 'Escape') setOuvert(null) }
        document.addEventListener('keydown', surTouche)
        return () => document.removeEventListener('keydown', surTouche)
      }, [ouvert])
      if (ouvert === null) return null
      const rec = data && data.decision && typeof data.decision === 'object' ? data.decision : null
      const tours = rec !== null && Array.isArray(rec.tours) ? rec.tours : (rec !== null && Object.prototype.hasOwnProperty.call(rec, 'routed') ? [rec] : [])
      // Q1, Q2…: each question of the chat with the decision it was answered under (owner, 2026-12-18: the mock-up's « < Q3 of 3 > »).
      // A chat recorded before questions were kept moves through its turns as before.
      const questions = whyQuestions(rec)
      const parQ = questions.length > 0
      const nb = parQ ? questions.length : tours.length
      const i = whyIndex(n, nb, questions, ouvert.message)
      const q = parQ && i >= 0 ? questions[i] : null
      const t = i < 0 ? null : parQ ? whyTourDe(tours, q) : tours[i]
      const toutLeChat = ouvert.focus === 'masked' && ouvert.message === '' && n < 0
      const masque = whyMasque(masques, q !== null ? q.message || '' : ouvert.message, toutLeChat)
      const demo = rec !== null && rec.demo !== null && typeof rec.demo === 'object' ? rec.demo : null
      const v = whyVue(t, { noms: data ? data.noms : null, notes: data ? data.notes : null, demoNotes: demo ? demo.notes : null }, kt)
      const prive = rec !== null && rec.prive !== null && typeof rec.prive === 'object' && rec.prive.held > 0 ? rec.prive : null
      const notePrive = prive && data && data.notes ? (prive.notes || []).map((id) => data.notes[id]).filter(Boolean)[0] : null
      const carte = t !== null && data && data.cartes && typeof data.cartes === 'object' && Number.isFinite(t.at) ? data.cartes[String(t.at)] || null : null
      const noms = data && data.noms ? data.noms : {}
      const bloc = (k, num, titre, corps, extra) => h('section', { key: k, className: 'kwy-b', 'data-kb': 'why-' + k }, h('div', { className: 'kwy-bh' }, num !== null ? h('span', { className: 'kwy-n' }, num) : null, h('b', null, titre), extra || null), corps)
      const lignes = (rows) => h('dl', { className: 'kwy-dl' }, rows.map((r, j) => h('div', { key: j }, h('dt', null, r[0]), h('dd', null, r[1]))))
      const corps = []
      // What left hidden: the values, read on this computer only, and the tag the model read instead of each.
      const sousCache = masque === null ? 0 : masque.items.filter((x) => x.box).length
      const quiALu = () => (masque.model !== '' ? whyNom(masque.model, noms) : kt('Le modèle', 'The model'))
      const blocMasque = masque === null || (masque.items.length === 0 && masque.image === '') ? null : bloc('masked', null, masque.items.length === 0 ? kt('Rien n’a été masqué', 'Nothing was hidden') : toutLeChat ? kt('Masqué dans ce chat', 'Hidden in this chat') : kt('Masqué avant l’envoi', 'Hidden before sending'), h('div', null,
        masque.items.map((x) => h('div', { key: x.box || x.tag, className: 'kwy-mk', 'data-kb': 'why-masked-item' }, h('span', null, x.value !== '' ? x.value : kt('Zone non lue', 'Unread zone'), h('small', null, MASQUE[x.kind] ? kt(MASQUE[x.kind][0], MASQUE[x.kind][1]) : '')), h('code', null, x.box ? kt('cache noir', 'black box') : '[' + x.tag + ']'))),
        masque.items.length > sousCache ? h('p', { className: 'kwy-dim' }, kt('{m} n’a vu que les étiquettes. Les vrais mots sont remis ici, sur ton ordinateur.', '{m} only saw the tags. The real words are put back here, on your computer.').replace('{m}', quiALu)) : null,
        sousCache > 0 ? h('p', { className: 'kwy-dim' }, kt('{m} a reçu l’image avec ces caches.', '{m} got the picture with these boxes.').replace('{m}', quiALu)) : null,
        masque.image !== '' ? h('p', { className: 'kwy-dim', 'data-kb': 'why-picture' }, kt(IMAGE[masque.image][0], IMAGE[masque.image][1])) : null,
        masque.partial ? h('p', { className: 'kwy-dim', 'data-kb': 'why-masked-partial' }, kt('Les noms n’ont pas tous été cherchés : le petit modèle local manquait ou n’a pas répondu à temps.', 'Not every name was looked for: the small local model was missing or did not answer in time.')) : null))
      if (data === null) corps.push(h('p', { key: 'w', className: 'kwy-dim' }, '…'))
      else if (t === null && prive === null && ouvert.cache === null && blocMasque === null) corps.push(h('p', { key: 'e', className: 'kwy-dim', 'data-kb': 'why-empty' }, kt('Auto Mode n’a encore rien enregistré pour ce chat.', 'Auto Mode has recorded nothing for this chat yet.')))
      let masquePose = false
      if (toutLeChat && blocMasque !== null) { corps.push(blocMasque); masquePose = true }
      if (v !== null) {
        // The steps are numbered when Auto Mode chose; a model kept as it was (Same as main chat, a role, a pick by hand) went through no filter
        // (real profile, 2026-12-18: a subagent's pane read « 2 Filters » alone).
        const choisi = v.pick !== null
        let pas = 0
        const num = () => { pas += 1; return String(pas) }
        if (q !== null && typeof q.texte === 'string' && q.texte !== '') corps.push(h('p', { key: 'qt', className: 'kwy-q', 'data-kb': 'why-question' }, '« ' + q.texte + ' »'))
        // 1 · Kaby reads it: the four labels, who read them, and the record behind « Details ».
        if (v.lu !== null) {
          corps.push(bloc('read', choisi ? num() : null, kt('Kaby lit la demande', 'Kaby reads it'), h('div', null,
            h('div', { className: 'kwy-sigs' }, v.lu.map((r, j) => h('div', { key: j, className: 'kwy-sig' }, h('small', null, r[0]), h('b', null, j === v.lu.length - 1 && masque !== null && !toutLeChat && masque.items.length === 0 && masque.image !== '' ? kt('non lues', 'not read') : j === v.lu.length - 1 && masque !== null && !toutLeChat && masque.items.length > 0 ? kt('{n} masquée(s)', '{n} hidden').replace('{n}', String(masque.items.length)).replace('(s)', masque.items.length > 1 ? 's' : '') : r[1])))),
            t.via ? h('p', { className: 'kwy-dim', 'data-kb': 'why-read-by' }, viaTxt(t.via, null)) : null,
            whySuite(tours, questions, i, parQ) ? h('p', { className: 'kwy-dim', 'data-kb': 'why-kept' }, kt('Lu sur une question précédente.', 'Read on an earlier question.')) : null,
            details ? h('pre', { className: 'kwy-json', 'data-kb': 'why-json' }, JSON.stringify({ via: t.via || null, sig: t.sig || null, filters: t.filtres || null, weighed: t.candidats ?? null, bar: t.bar ?? null, reason: t.raison || null }, null, 2)) : null),
          h('button', { type: 'button', className: 'kwy-det', 'data-kb': 'why-details', 'aria-expanded': String(details), onClick: () => setDetails(!details) }, kt('Détails', 'Details'), h('span', { 'aria-hidden': 'true' }, details ? ' ▾' : ' ▸'))))
          if (blocMasque !== null && !masquePose) { corps.push(blocMasque); masquePose = true }
        }
        const sansCle = whyCles(t, rec, kt)
        if (sansCle.length > 0) corps.push(h('p', { key: 'cles', className: 'kwy-note', 'data-kb': 'why-key-refused' }, sansCle.join(' · ') + (rec && rec.notice && rec.notice.code === 'KEY_REFUSED' && typeof rec.notice.to === 'string' ? ' → ' + whyNom(rec.notice.to, noms) : '')))
        if (v.note !== null) corps.push(bloc('note', null, kt('Depuis ta mémoire', 'From your memory'), h('p', { className: 'kwy-note' }, h('span', { className: 'kwy-tag' }, v.note.tag), ' « ' + v.note.text + ' »')))
        // What this question cost, from the provider's own count of tokens, at the price of the model that answered.
        const repondant = q !== null && typeof q.model === 'string' ? q.model : (typeof t.pick === 'string' ? t.pick : null)
        const ligneRep = repondant === null ? null : ((carte && Array.isArray(carte.list) ? carte.list.find((x) => x.cle === repondant) : null) || (data && data.tarifs && data.tarifs[repondant] ? { cle: repondant, nom: noms[repondant] || whyNom(repondant, noms), fournisseur: data.tarifs[repondant].fournisseur || '', prix: data.tarifs[repondant].prix, unite: data.tarifs[repondant].unite || 'M', tarif: data.tarifs[repondant] } : null))
        const cout = q !== null && ligneRep && ligneRep.tarif ? whyCout(q, ligneRep.tarif) : null
        const rqQ = q !== null && (Number(q.input) > 0 || Number(q.output) > 0) ? { input: Number(q.input) || 0, cached: 0, output: Number(q.output) || 0, n: 1 } : (data && data.requete ? data.requete : null)
        // 2 · The score × price chart of AI Routing (the same component), the bar of this request, the pick, the warm cache, and the
        // models above the bar with what this question costs on each.
        if (choisi && carte !== null && Array.isArray(carte.list) && carte.list.length > 0) {
          const rows = seulsDessus ? carte.list.filter((x) => x.auDessus || x.cle === carte.pick) : carte.list
          const dCarte = { ...carte, list: rows, bulles: rows }
          const chaud = cout !== null && cout.lus > 0 && Number.isFinite(ligneRep.prix) && cout.liste > 0 ? { prix: ligneRep.prix * cout.reel / cout.liste } : null
          const total = data && Number.isFinite(data.total) ? data.total : null
          const listeTxt = (seulsDessus ? kt('Au-dessus de la barre · ', 'Above the bar · ') : '') + kt('Ma liste · {n}', 'My list · {n}').replace('{n}', String(carte.weighed)) + (total !== null && total >= carte.weighed ? kt(' sur {m}', ' of {m}').replace('{m}', String(total)) : '') + (seulsDessus ? kt(' · tout voir', ' · show all') : kt(' · au-dessus de la barre', ' · above the bar only'))
          const dessus = carte.list.filter((x) => x.auDessus).sort((a, b) => {
            const ia = carte.chain.indexOf(a.cle), ib = carte.chain.indexOf(b.cle)
            if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
            return (a.prix ?? Infinity) - (b.prix ?? Infinity)
          })
          corps.push(bloc('chart', num(), kt('{f} : scores × prix', '{f} scores × price').replace('{f}', champTxt(carte.field)), h('div', null,
            v.filtres !== null ? h('p', { className: 'kwy-dim', 'data-kb': 'why-filters' }, [v.filtres.chips, v.filtres.triangle].filter(Boolean).join(' · ')) : null,
            h(Carte, { key: 'c' + t.at + (seulsDessus ? 'd' : 't'), d: dCarte, sources: null, rq: rqQ, chaud }),
            h('div', { className: 'kwy-cands', 'data-kb': 'why-candidates' },
              h('div', { className: 'kwy-cands-h' }, kt('{n} modèle(s) au-dessus de la barre ({b})', '{n} model(s) above the bar ({b})').replace('{n}', String(Number.isFinite(carte.n) ? carte.n : dessus.length)).replace('{b}', String(carte.bar)), h('span', null, kt('par question', 'a question'))),
              dessus.slice(0, 12).map((x) => h('div', { key: x.cle, className: 'kwy-cand' + (x.cle === repondant ? ' me' : ''), 'data-kb': 'why-candidate' },
                pastille(x, 20), h('span', { className: 'kwy-cand-n', title: x.cle }, x.nom, h('small', null, x.fournisseur)),
                h('span', { className: 'kwy-cand-s' }, String(Math.round(x.score))),
                h('span', { className: 'kwy-cand-p', title: tarifTxt(x) }, coutTxt(x, rqQ)),
                x.cle === repondant ? h('b', { className: 'kwy-picked' }, kt('Choisi', 'Picked')) : h('span', { className: 'kwy-picked' }))),
              dessus.length > 12 ? h('p', { className: 'kwy-dim' }, kt('… et {n} autres', '… and {n} more').replace('{n}', String(dessus.length - 12))) : null)),
          h('button', { type: 'button', className: 'kwy-det', 'data-kb': 'why-list-toggle', 'aria-pressed': String(seulsDessus), onClick: () => setSeulsDessus(!seulsDessus) }, listeTxt)))
        } else if (v.filtres !== null && choisi) {
          corps.push(bloc('filters', num(), kt('Filtres et liste A', 'Filters and the A list'), h('div', null, lignes([v.filtres.chips !== null ? [kt('Filtres', 'Filters'), v.filtres.chips] : null, v.filtres.triangle ? [kt('Curseur', 'Slider'), v.filtres.triangle] : null, v.filtres.liste !== null ? [kt('Liste A', 'A list'), v.filtres.liste] : null].filter(Boolean)),
            h('p', { className: 'kwy-dim', 'data-kb': 'why-no-chart' }, demo
              ? kt('Une démo enregistrée n’a pas de graphe : dans un vrai chat, les modèles pesés s’affichent ici.', 'A recorded demo has no chart: in a real chat, the models weighed show here.')
              : kt('Le graphe n’a pas été gardé pour cette décision (elle est plus ancienne que lui).', 'The chart was not kept for this decision (it is older than the chart).')))))
        }
        // 3 · Kaby picks: the model, what THIS question cost (with the cache, and at list price), its prices, and why.
        if (choisi) {
          const nomRep = repondant !== null ? (ligneRep && ligneRep.nom ? ligneRep.nom : whyNom(repondant, noms)) : v.pick.nom
          const estime = cout === null && ligneRep ? coutTxt(ligneRep, data && data.requete ? data.requete : null) : null
          const suite = whySuiteTxt(t, noms, kt)
          const phrase = suite !== '' ? suite + (whyBouge(t) && t.suite !== 'pinned' && t.suite !== 'recipe' && t.suite !== 'privacy' && !t.retour ? ' ' + v.pick.phrase : '') : i > 0 && cout !== null && cout.lus > 0 ? whyChaud(q, cout, carte, nomRep, kt) : ''
          corps.push(bloc('pick', num(), kt('Kaby choisit', 'Kaby picks'), h('div', { className: 'kwy-pickc' },
            h('div', { className: 'kwy-pickh' }, ligneRep ? pastille(ligneRep, 34) : null, h('span', null, h('b', { className: 'kwy-pick', 'data-kb': 'why-pick-name' }, nomRep), ligneRep && ligneRep.fournisseur ? h('small', null, ligneRep.fournisseur) : null)),
            cout !== null ? h('p', { className: 'kwy-cost', 'data-kb': 'why-question-cost' }, kt('Cette question : ', 'This question: '), h('b', null, usd(cout.reel)),
              cout.lus > 0 ? h('span', { className: 'kwy-warm' }, kt(' · cache chaud · prix catalogue {p}', ' · warm cache · list price {p}').replace('{p}', usd(cout.liste))) : null)
              : (estime !== null ? h('p', { className: 'kwy-cost', 'data-kb': 'why-question-cost' }, kt('Cette question, estimée : ', 'This question, estimated: '), h('b', null, estime)) : (v.pick.prix !== '' ? h('p', { className: 'kwy-dim' }, kt('Coût estimé : ', 'Estimated cost: ') + v.pick.prix) : null)),
            q !== null && (Number(q.input) > 0 || Number(q.output) > 0) ? h('p', { className: 'kwy-dim', 'data-kb': 'why-tokens' }, kt('{i} k tokens envoyés, dont {c} k lus du cache · {o} reçus', '{i}k tokens sent, {c}k read from the cache · {o} received').replace('{i}', String(Math.round((Number(q.input) || 0) / 1000))).replace('{c}', String(Math.round((Number(q.cached) || 0) / 1000))).replace('{o}', String(Number(q.output) || 0))) : null,
            ligneRep && ligneRep.tarif ? h('p', { className: 'kwy-dim', 'data-kb': 'why-prices' }, tarifTxt(ligneRep)) : null,
            h('p', { 'data-kb': 'why-pick-phrase' }, phrase !== '' ? phrase : v.pick.phrase),
            typeof t.effort === 'string' && t.effort !== '' ? h('p', { className: 'kwy-dim', 'data-kb': 'why-effort' }, kt('Réflexion : {e}', 'Thinking: {e}').replace('{e}', t.effort === 'off' ? kt('coupée', 'off') : t.effort)) : null)))
        } else if (v.cause !== '') corps.push(bloc('kept', null, kt('Modèle', 'Model'), h('p', null, (v.from !== '' ? v.from + ' · ' : '') + v.cause)))
        // Routed, and nothing could take it (local only with no local model, private data with no ZDR provider…): said, not left blank.
        else if (t.routed === true && typeof t.raison === 'string') corps.push(bloc('none', null, kt('Aucun modèle choisi', 'No model picked'), h('p', { 'data-kb': 'why-none' }, raisonTxt({ raison: t.raison, n: 0, bar: t.bar, vite: 0 }))))
        if (v.retour !== null) corps.push(bloc('cache-return', null, kt('Cache chaud', 'Warm cache'), h('p', { 'data-kb': 'why-cache-return' }, v.retour)))
        if (v.membres !== null && v.membres.length > 0) corps.push(bloc('members', null, kt('Membres de l’équipe', 'Team members'), h('ul', { className: 'kwy-ul' }, v.membres.map((m, j) => h('li', { key: j }, h('b', null, m.role), ' · ' + m.nom + (m.why !== '' ? ' · ' + m.why : ''))))))
      }
      if (blocMasque !== null && !masquePose) corps.push(blocMasque)
      if (ouvert.cache !== null) corps.push(bloc('cache', null, kt('Cache', 'Cache'), h('p', null, ouvert.cache)))
      if (prive !== null) corps.push(bloc('private', null, kt('Données privées', 'Private data'), h('p', { 'data-kb': 'why-private' }, kt('{n} message(s) retenu(s) : rien n’est parti vers {m}.', '{n} message(s) held: nothing went to {m}.').replace('{n}', String(prive.held)).replace('{m}', String(prive.to || '?')) + (Array.isArray(prive.categories) && prive.categories.length > 0 ? kt(' Vu dans le message : données ', ' Seen in the message: ') + prive.categories.map((c) => (CATS[c] ? kt(CATS[c][0], CATS[c][1]) : c)).join(', ') + '.' : '') + (notePrive ? ' ' + notePrive.tag + ' « ' + notePrive.text + ' »' : ''))))
      const etroit = typeof window !== 'undefined' && window.innerWidth < 700
      const vue = h('div', { className: 'kwy-veil' + (etroit ? ' full' : ''), onClick: (e) => { if (e.target === e.currentTarget) setOuvert(null) } },
        h('aside', { className: 'kwy' + (data && data.cartes && Object.keys(data.cartes).length > 0 ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': kt('Pourquoi ce modèle', 'Why this model'), 'data-kb': 'why-pane' },
          h('header', { className: 'kwy-h' },
            h('b', null, kt('Pourquoi ce modèle', 'Why this model')),
            demo !== null ? h('span', { className: 'kwy-demo', 'data-kb': 'why-demo' }, kt('démo', 'demo')) : null,
            nb > 1 ? h('span', { className: 'kwy-nav' },
              h('button', { type: 'button', 'data-kb': 'why-prev', 'aria-label': parQ ? kt('Question précédente', 'Previous question') : kt('Tour précédent', 'Previous turn'), disabled: i <= 0, onClick: () => setN(i - 1) }, '‹'),
              h('span', { 'data-kb': 'why-turn' }, (parQ || demo ? kt('Q{i} sur {n}', 'Q{i} of {n}') : kt('Tour {i}/{n}', 'Turn {i}/{n}')).replace('{i}', String(i + 1)).replace('{n}', String(nb))),
              h('button', { type: 'button', 'data-kb': 'why-next', 'aria-label': parQ ? kt('Question suivante', 'Next question') : kt('Tour suivant', 'Next turn'), disabled: i >= nb - 1, onClick: () => setN(i + 1) }, '›')) : null,
            h('button', { type: 'button', className: 'kwy-x', 'data-kb': 'why-close', 'aria-label': kt('Fermer', 'Close'), onClick: () => setOuvert(null) }, '×')),
          ouvert.label !== '' ? h('p', { className: 'kwy-dim kwy-sub' }, ouvert.label) : null,
          h('div', { className: 'kwy-body' }, corps)))
      return portail !== null && typeof document !== 'undefined' && document.body ? portail(vue, document.body) : vue
    }

    // ── « ▶ Watch Auto Mode in a chat » (lot 6) ──────────────────────────────────────────────────────────────────────────────────────────
    /** Arm a scenario and send its first question in a new chat (the shell's own door, window.__KB_SEND__). */
    const lancerDemo = async (scenario) => {
      try {
        const r = await fetch('/kybernos-auto/demo', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ scenario, lang: lang() }) })
        const j = await r.json()
        if (!j || j.ok !== true) return false
        if (typeof window.__KB_SEND__ !== 'function') return false
        // The picker closes once the demo chat is open and its first question sent (owner, 2026-12-18: the picker closed and nothing
        // happened). When the shell could only leave the question as a draft, the pane stays and says so.
        const envoye = await new Promise((resolve) => {
          let fini = false
          const fin = (v) => { if (!fini) { fini = true; resolve(v) } }
          setTimeout(() => fin(null), 15000)
          try { window.__KB_SEND__(j.first, (sid) => fin(typeof sid === 'string' && sid !== '' ? sid : null)) } catch (e) { fin(null) }
        })
        if (envoye === null) return false
        try { document.dispatchEvent(new CustomEvent('kbmsl:close')) } catch (e) { /* the seat closes on its own */ }
        return true
      } catch (e) { return false }
    }
    /** The scenarios under the link: the person picks one. */
    const KbDemoChoix = ({ onDone }) => {
      const [liste, setListe] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [rate, setRate] = React.useState(false)
      React.useEffect(() => {
        let parti = false
        fetch('/kybernos-auto/demo?lang=' + lang(), { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (!parti) setListe(j && Array.isArray(j.scenarios) ? j.scenarios : []) }).catch(() => { if (!parti) setListe([]) })
        return () => { parti = true }
      }, [])
      return h('div', { className: 'kap-demo', 'data-kb': 'auto-pane-demo' },
        h('span', { className: 'kap-dim' }, kt('Rejoué dans un chat normal marqué « démo », sans appel de modèle.', 'Played in a normal chat marked “demo”, with no model call.')),
        liste === null ? h('span', { className: 'kap-dim' }, '…') : liste.map((s) => h('button', { key: s.id, type: 'button', className: 'kap-demo-s', 'data-kb': 'auto-pane-demo-' + s.id, disabled: busy, onClick: async () => { setBusy(true); setRate(false); const ok = await lancerDemo(s.id); setBusy(false); if (ok && typeof onDone === 'function') onDone(); else if (!ok) setRate(true) } },
          h('b', null, s.title), h('span', { className: 'kap-dim' }, busy ? kt('ouverture du chat…', 'opening the chat…') : kt('{n} questions', '{n} questions').replace('{n}', String(s.steps))))),
        rate ? h('span', { className: 'kap-demo-err', role: 'alert', 'data-kb': 'auto-pane-demo-err' }, kt('La démo n’a pas pu s’ouvrir dans un nouveau chat. Si sa question est dans la zone de saisie, envoie-la.', 'The demo could not open in a new chat. If its question is in the message box, send it.')) : null)
    }
    /** In a demo chat, over the composer: it says « demo », where the scenario is, and sends the next recorded question. */
    const KbDemoBar = (props) => {
      const p = props || {}
      const sid = typeof p.sessionId === 'string' ? p.sessionId : ''
      const [rec, setRec] = React.useState(null)
      const [qs, setQs] = React.useState(null)
      React.useEffect(() => {
        if (sid === '') return undefined
        let parti = false
        // Every chat has this bar, a demo is rare: a chat that is not one is asked again every 15 seconds, and never before the last answer (R22-24).
        let tic = 0
        const lire = async () => {
          const j = await lireWhy(sid).catch(() => null)
          if (parti) return
          const d = j && j.decision ? j.decision : null
          setRec(d)
          tic = setTimeout(lire, d !== null && d.demo !== null && typeof d.demo === 'object' ? 2500 : 15000)
        }
        void lire()
        return () => { parti = true; clearTimeout(tic) }
      }, [sid])
      const demo = rec !== null && rec.demo !== null && typeof rec.demo === 'object' ? rec.demo : null
      React.useEffect(() => {
        if (demo === null || qs !== null) return
        fetch('/kybernos-auto/demo?lang=' + (demo.lang === 'fr' ? 'fr' : 'en'), { cache: 'no-store' })
          .then((r) => r.json()).then((j) => { const sc = j && Array.isArray(j.scenarios) ? j.scenarios.find((x) => x.id === demo.scenario) : null; setQs(sc && Array.isArray(sc.questions) ? sc.questions : []) }).catch(() => setQs([]))
      }, [demo && demo.scenario])
      if (demo === null) return null
      const step = Number.isFinite(demo.step) ? demo.step : 0
      const total = qs !== null ? qs.length : (Number.isFinite(demo.steps) ? demo.steps : 0)
      const suivante = qs !== null && step < qs.length ? qs[step] : null
      const envoyer = () => {
        if (suivante === null) return
        try {
          const act = p.inputActions
          if (act && typeof act.setDraft === 'function' && typeof act.submit === 'function') { act.setDraft(suivante); act.submit() }
        } catch (e) { /* the person can type it */ }
      }
      return h('div', { className: 'kdemo', 'data-kb': 'demo-bar', role: 'status' },
        h('span', { className: 'kdemo-tag' }, kt('démo', 'demo')),
        h('span', { className: 'kdemo-t' }, kt('Rejoué, aucun modèle appelé · étape {i}/{n}', 'Replayed, no model called · step {i}/{n}').replace('{i}', String(step)).replace('{n}', String(total))),
        h('button', { type: 'button', className: 'kdemo-why', 'data-kb': 'demo-bar-why', onClick: () => ouvrirWhy({ sessionId: sid }) }, kt('Pourquoi ›', 'Why ›')),
        suivante !== null ? h('button', { type: 'button', className: 'kdemo-next', 'data-kb': 'demo-bar-next', title: suivante, onClick: envoyer }, kt('Question suivante ›', 'Next question ›')) : h('span', { className: 'kdemo-t', 'data-kb': 'demo-bar-done' }, kt('Fin de la démo', 'End of the demo')))
    }

    const CSS = [
      '[data-kb=auto-popover]{position:relative;z-index:1;margin-top:4px;padding:4px 0 6px;border-top:0.5px solid var(--dsw-alias-border-l2);font:inherit;cursor:default}',
      '.kaa-pop-row{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:10px 12px;border-radius:10px;font-size:13px}',
      '.kaa-pop-row b{display:flex;align-items:center;gap:6px;font-weight:500;font-size:13.5px;color:var(--dsw-alias-label-primary)}',
      '.kaa-pop-row small{display:block;color:var(--dsw-alias-label-tertiary);font-size:12px;margin-top:2px}',
      '.kaa-pop-pick{width:100%;border:0;background:transparent;text-align:left;cursor:pointer;font:inherit;color:inherit}',
      '.kaa-pop-pick:hover,.kaa-pop-pick:focus-visible{background:var(--dsw-alias-fill-l2,rgba(127,127,127,.12))}',
      '.kaa-pop-pick[aria-disabled="true"]{cursor:default;opacity:.6}',
      '.kaa-pop-check{flex:none;font-size:14px;color:var(--dsw-alias-label-primary)}',
      '[data-auto-mounted="true"] .kaa-pop:not([hidden]){display:flex;align-items:center;flex-wrap:wrap;flex:none;gap:2px;margin-top:0;border-top:0;padding:9px 13px;border-bottom:1px solid var(--line);container-type:inline-size}',
      '[data-auto-mounted="true"] .kaa-pop[hidden],[data-auto-mounted="true"] .kaa-pop-pick:not(.on) .kaa-pop-check{display:none}',
      '[data-auto-mounted="true"] .kaa-pop button{display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:6px;border:0;border-radius:9px;background:transparent;color:var(--muted);cursor:pointer}',
      '[data-auto-mounted="true"] .kaa-pop button:hover{background:var(--soft)}',
      '[data-auto-mounted="true"] .kaa-pop button:focus-visible{outline:2px solid var(--orange);outline-offset:-2px}',
      '[data-auto-mounted="true"] .kaa-pop svg{width:17px;height:17px;flex:none;vertical-align:middle}',
      '[data-auto-mounted="true"] .kaa-pop .kaa-pop-pick{flex:1;min-width:0;justify-content:flex-start;padding:6px 8px;gap:10px;color:inherit}',
      '[data-auto-mounted="true"] .kaa-pop .kaa-pop-pick.on{background:var(--tint)}',
      '[data-auto-mounted="true"] .kaa-pop-pick svg{width:21px;height:21px;color:var(--orange)}',
      '[data-auto-mounted="true"] .kaa-pop-pick>div{display:contents}',
      '[data-auto-mounted="true"] .kaa-pop-pick b{font:inherit;font-weight:600}',
      '[data-auto-mounted="true"] .kaa-pop-pick small{font-size:12px;margin:0;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '[data-auto-mounted="true"] [data-kb="auto-how-box"]{flex-basis:100%}',
      '@container (max-width:400px){[data-auto-mounted="true"] .kaa-pop .kaa-pop-pick{gap:6px}[data-auto-mounted="true"] .kaa-pop-pick small{font-size:11px}}',
      // Narrow (a phone): « Auto Mode » on its line, what it does under it in full, never cut (usability scenario, 2026-12-18).
      '@container (max-width:400px){[data-auto-mounted="true"] .kaa-pop-pick>div{display:flex;flex-direction:column;align-items:flex-start;flex:1;min-width:0;text-align:start}[data-auto-mounted="true"] .kaa-pop-pick b{white-space:nowrap}[data-auto-mounted="true"] .kaa-pop-pick small{white-space:normal;overflow:visible;line-height:1.3}}',
      '@media(max-width:630px){[data-auto-mounted="true"] .kaa-pop:not([hidden]){padding:6px}}',
      '.kaa-switch-btn{width:34px;height:20px;border:0;border-radius:999px;cursor:pointer;position:relative;flex:none;background:var(--dsw-alias-border-l3)}',
      '.kaa-switch-btn::before{content:"";position:absolute;inset:-2px 0}',
      '.kaa-switch-btn:disabled{cursor:default;opacity:.7}',
      '.kaa-switch-btn.on{background:var(--dsw-alias-state-warn-primary)}',
      '.kaa-switch-btn span{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:left 120ms ease}',
      '.kaa-switch-btn.on span{left:16px;background:var(--dsw-alias-label-primary-foreground)}',
      '.kaa-warm{font-size:10.5px;font-weight:500;margin-inline-start:6px;padding:1px 6px;border-radius:6px;white-space:nowrap;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-brand-primary)}',
      '.kaa-bar{display:block;height:6px;margin-top:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);overflow:hidden}',
      '.kaa-bar i{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary)}',
      '.kaa-meta{display:flex;justify-content:space-between;align-items:center;margin:10px 0 0;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kaa-dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}',
      '.kaa-dot.ok{background:var(--dsw-alias-state-success-primary)}',
      '.kaa-dot.warn{background:var(--dsw-alias-state-warn-primary)}',
      '.kaa-dot.down{background:var(--dsw-alias-state-error-primary)}',
      '.kaa-page{padding:0;max-width:720px;font-size:14px;line-height:normal}',
      '/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */',
      'body:not([data-ds-dark-theme]) :is(.kaa-page,.kaa-pop){--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}',
      '.kaa-titrerow{margin:0 0 10px}',
      // The description sits in the « ? » card; this line is the fallback where there is no Suite: -10px cancels the title row's own 10px, so it stays right under the title as before.
      '.kaa-intro{margin:-10px 0 10px;color:var(--dsw-alias-label-secondary);font-size:13px}',
      '.kaa-cache{display:flex;gap:8px;align-items:flex-start;background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);',
      'border-radius:10px;padding:9px 12px;margin-bottom:14px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
      '.kaa-ligne{display:flex;gap:16px;align-items:flex-start;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}',
      '.kaa-ligne-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}',
      '.kaa-ligne-txt b{font-size:14px;font-weight:400}',
      '.kaa-ligne-txt span{font-size:13px;color:var(--dsw-alias-label-tertiary);line-height:1.45}',
      '.kaa-privebadge{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;line-height:18px;white-space:nowrap;color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);border:0.5px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 40%,transparent)}',
      '.kaa-privebadge::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}',
      '.kaa-chips-col{flex:none;width:320px;display:flex;flex-direction:column;gap:8px}',
      '.kaa-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;min-height:40px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}',
      '.kaa-vide{font-size:12.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kaa-chip{font-size:12px;font-family:ui-monospace,Menlo,monospace;display:inline-flex;align-items:center;gap:6px;padding:2px 4px 2px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}',
      '.kaa-chip button{border:0;background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer;font-size:14px;padding:0 4px;line-height:1}',
      '.kaa-chip button{position:relative}',
      '.kaa-chip button::before{content:"";position:absolute;inset:-5px -4px}',
      '.kaa-chip button:hover{color:var(--dsw-alias-label-primary)}',
      '.kaa-ajout{display:flex;gap:6px}',
      '.kaa-seg{display:flex;gap:2px;padding:2px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}',
      '.kaa-seg-btn{flex:1;min-width:0;height:28px;padding:0 8px;border:0;border-radius:8px;cursor:pointer;font:inherit;font-size:12.5px;color:var(--dsw-alias-label-secondary);background:transparent}',
      '.kaa-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.kaa-seg-btn.on{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3);box-shadow:0 0 0 .5px var(--dsw-alias-border-l4)}',
      '.kaa-seg-btn:focus-visible,.kaa-pli:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.kaa-etat{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin-top:4px}',
      '.kaa-refus{margin:0;font-size:12px;line-height:1.4;color:var(--dsw-alias-state-error-primary)}',
      '.kaa-pli{display:flex;align-items:baseline;gap:2px;width:100%;margin:6px 0 0;padding:14px 0;border:0;border-bottom:0.5px solid var(--dsw-alias-border-l2);background:none;cursor:pointer;font:inherit;font-size:14px;color:var(--dsw-alias-label-primary);text-align:start}',
      '.kaa-pli small{font-size:12.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kaa-avance .kaa-cache{margin:14px 0 0}',
      '.kaa-ajout-in{flex:1;min-width:0;height:30px;padding:0 10px;font:500 12.5px ui-monospace,Menlo,monospace;color:var(--dsw-alias-label-primary);',
      'background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px}',
      '.kaa-ajout-btn{flex:none;height:30px;padding:0 12px;border:0;border-radius:8px;cursor:pointer;font:inherit;font-size:12.5px;font-weight:600;',
      'background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}',
      '.kaa-ajout-btn:disabled{opacity:.5;cursor:default}',
      '.kaa-classifier{flex:none;width:280px;height:34px;padding:0 12px;font:500 13px ui-monospace,Menlo,monospace;color:var(--dsw-alias-label-primary);',
      'background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px}',
      // the browser's default placeholder is a mid grey: 3.4:1 on the dark layer
      '.kaa-ajout-in::placeholder,.kaa-classifier::placeholder{color:var(--dsw-alias-label-secondary)}',
      '.kaa-sante{margin:14px 0 0}',
      '.kaa-sante-tete{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}',
      '.kaa-sante-tete b{font-size:14px;font-weight:600}',
      '.kaa-recheck{border:0;background:none;color:var(--dsw-alias-brand-primary);cursor:pointer;font:inherit;font-size:12.5px;padding:0}',
      '.kaa-recheck:disabled{opacity:.6;cursor:default}',
      '.kaa-table small.kaa-why{font-family:ui-monospace,Menlo,monospace;font-size:11px;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.kaa-table{width:100%;border-collapse:collapse;font-size:13px}',
      '.kaa-table th{text-align:start;font-size:11px;color:var(--dsw-alias-label-tertiary);',
      'padding:0 8px 6px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2);font-weight:500}',
      '.kaa-table td{padding:9px 8px 9px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2);font-variant-numeric:tabular-nums}',
      '.kaa-table tr.out td{opacity:.55}',
      '.kaa-table small{display:block;margin-inline-start:16px;color:var(--dsw-alias-label-tertiary);font-size:11.5px}',
      '.kaa-note{margin:8px 0 0;font-size:12px;color:var(--dsw-alias-label-tertiary)}',
      '.kaa-vide{font-size:12.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kaa-err{margin:10px 0 0;font-size:12px;color:var(--dsw-alias-state-error-primary)}',
      // The page cannot reach its host half: one sentence and a Retry, in the place of the body.
      '.kaa-down{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 12px;padding:10px 12px;border-radius:10px;font-size:12.5px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-label-primary)}',
      '.kaa-down span{flex:1;min-width:200px}',
      // ── AI Routing page (v9) ──
      // The frame of the Settings pages keeps every page at 720 px; this one needs the room for its two columns (as the Theme page).
      '.kaa-page.kar-page[data-kb="routing-page"]{max-width:1280px;width:100%}',
      '.kar-page>.kaa-pli{max-width:760px}',
      // Two columns: the settings, narrow, on the left; « Try it » on the right. One column under 1180px (the sidebar takes ~280px).
      '.kar-cols{display:grid;grid-template-columns:minmax(260px,320px) minmax(0,1fr);gap:28px;align-items:start}',
      '.kar-left .kaa-ligne{padding:12px 0;gap:12px}',
      '.kar-left .kaa-ligne-txt span{font-size:12px}',
      '.kar-l2{flex-direction:column;align-items:stretch}',
      '.kar-l2 .kar-sel{width:100%;min-width:0;box-sizing:border-box}',
      '.kar-l2 .kaa-seg-btn{white-space:nowrap;padding:0 10px;flex:0 0 auto}',
      '.kar-tri{display:flex;flex-direction:column;align-items:center;gap:6px;width:100%;max-width:260px;margin:4px auto 0;user-select:none;-webkit-user-select:none}',
      '.kar-tri svg{width:100%;height:auto;touch-action:none;cursor:pointer;overflow:visible}',
      '.kar-tri svg:focus{outline:none}.kar-tri svg:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:4px;border-radius:8px}',
      '.kar-tri-z{fill:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);stroke:var(--dsw-alias-border-l3);stroke-width:1.5;stroke-linejoin:round}',
      '.kar-tri-g{stroke:var(--dsw-alias-border-l3);stroke-dasharray:3 3}',
      '.kar-tri-c{fill:var(--dsw-alias-label-primary);stroke:var(--dsw-alias-bg-layer-1);stroke-width:3}',
      '.kar-tri-l{font-size:11.5px;fill:var(--dsw-alias-label-secondary)}',
      '.kar-tri-v>*{white-space:nowrap}.kar-tri-v{display:flex;gap:12px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}.kar-tri-v b{margin-left:4px;color:var(--dsw-alias-label-primary);font-weight:600}',
      '.kar-l2 .kar-bias input{flex:1;width:auto;min-width:0}',
      '.kar-l2 .kaa-seg{align-self:flex-start;max-width:100%}',
      '.kar-left .kar-src{margin-top:12px}',
      '.kar-left .kaa-seg{flex-wrap:wrap;height:auto}.kar-more{margin-top:12px}.kar-more>summary{cursor:pointer;font-size:13px;font-weight:600;padding:8px 0;color:var(--dsw-alias-label-primary)}',
      '.kar-scope{flex-direction:column;gap:6px;margin:0 0 4px}',
      '.kar-right>.kar-sec:first-child{margin-top:0}',
      '.kar-json{margin-top:12px}',
      '.kar-det{margin-left:auto;font:inherit;font-size:12px;font-weight:400;padding:2px 10px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.kar-det:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary)}',
      '.kar-h2{margin-top:16px}',
      '.kar-json-h{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:4px}',
      '.kar-json pre{margin:0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:1.45;white-space:pre-wrap;word-break:break-word;max-height:320px;overflow:auto;color:var(--dsw-alias-label-primary)}',
      '.kaa-embed{max-width:760px}',
      '.kar-sec{margin:22px 0 4px;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.kar-sel{display:inline-flex;align-items:center;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:10px;background:var(--dsw-alias-bg-layer-1);min-width:210px;flex:none}',
      '.kar-sel select{border:0;background:transparent;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);flex:1;cursor:pointer;outline:none}',
      '.kar-sel:focus-within{border-color:var(--dsw-alias-brand-primary)}',
      '.kar-bias{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-tertiary);flex:none}',
      '.kar-bias input{width:160px;accent-color:var(--dsw-alias-label-primary)}',
      '.kar-cmini{display:inline-block;margin-left:6px;font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
      '.kar-tryrow{display:flex;gap:8px;align-items:center;margin:10px 0 0}',
      '.kar-try{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:0 12px;height:42px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1)}',
      '.kar-try input{flex:1;min-width:0;border:0;background:none;font:inherit;font-size:14.5px;color:var(--dsw-alias-label-primary);outline:none}',
      '.kar-trybtn{height:42px;padding:0 18px;font-size:13.5px}',
      '.kar-exs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 12px}',
      '.kar-tag{font:inherit;font-size:11.5px;line-height:22px;padding:0 10px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer;max-width:330px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.kar-tag.on{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-foreground);border-color:var(--dsw-alias-label-primary)}',
      // The result: what Kaby read, its chart (the decision model's JSON behind « Details ») and its pick side by side, then the ranking.
      '.kar-m6{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);grid-template-areas:"a c" "b b";gap:14px;align-items:start}',
      '.kar-ca{grid-area:a}.kar-cb{grid-area:b}.kar-cc{grid-area:c}',
      '.kar-ca .kar-sigs{flex-direction:row;flex-wrap:wrap}.kar-ca .kar-sig{width:auto;flex:1 1 90px}',
      '.kar-col{padding:14px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.kar-h{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;margin-bottom:10px;color:var(--dsw-alias-label-primary)}',
      '.kar-h>span:first-child{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-foreground);font-size:11px}',
      '.kar-note{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);margin:10px 0 0}',
      '.kar-sigs{display:flex;flex-direction:column;gap:6px}',
      '.kar-sig{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;padding:6px 10px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);font:inherit;cursor:pointer;color:var(--dsw-alias-label-primary);text-align:start}',
      '.kar-sig small{font-size:10.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kar-sig b{font-size:13px}',
      '.kar-sig:hover{border-color:var(--dsw-alias-label-primary)}',
      '.kar-map{display:block;width:100%;height:auto;margin:4px 0}',
      '.kar-ts{font-size:12px;fill:var(--dsw-alias-label-secondary)}',
      '.kar-zone{fill:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent)}',
      '.kar-barl{stroke:var(--dsw-alias-state-error-primary);stroke-width:1.5;stroke-dasharray:5 4}',
      '.kar-ax{stroke:var(--dsw-alias-border-l3)}',
      '.kar-dot circle{fill:var(--dsw-alias-state-success-primary);stroke:var(--dsw-alias-bg-layer-1);stroke-width:2}',
      '.kar-dot.below circle{fill:var(--dsw-alias-label-tertiary);opacity:.5}',
      '.kar-dot.below text{opacity:.5}',
      '.kar-dot.fb circle{fill:var(--dsw-alias-state-warn-primary)}',
      '.kar-dot.me circle{fill:var(--dsw-alias-state-error-primary);stroke:color-mix(in srgb,var(--dsw-alias-state-error-primary) 30%,transparent);stroke-width:8}',
      '.kar-dot.me text{font-weight:600}',
      '.kar-dot.bg circle{opacity:.45;stroke-width:0}',
      '.kar-dot{cursor:pointer;outline:none}.kar-dot .kar-hit{fill:transparent;stroke:none}',
      '.kar-dot.sel circle:not(.kar-hit){opacity:1;stroke:var(--dsw-alias-label-primary);stroke-width:2}',
      '.kar-mapd{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
      '.kar-mapd-n{display:flex;flex-direction:column;font-weight:600;color:var(--dsw-alias-label-primary);flex:1;min-width:120px}.kar-mapd-n small{font-weight:400;color:var(--dsw-alias-label-tertiary)}',
      '.kar-mapd-s{font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.kar-mapd-t{flex-basis:100%;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kar-mapw{position:relative}.kar-map{touch-action:none;cursor:grab}.kar-map.zoomed{cursor:move}',
      '.kar-zoom{position:absolute;top:0;right:0;display:flex;gap:4px;z-index:1}.kar-zoom button{min-width:26px;height:24px;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12.5px;cursor:pointer}',
      '.kar-src{margin:6px 0 0;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary)}.kar-src a{color:inherit;text-decoration:underline}',
      '.kar-pick-t{display:block;margin-top:6px;font-size:11px;line-height:1.4;color:inherit;opacity:.75}',
      '.kar-rk-p{display:flex;flex-direction:column;align-items:flex-end;line-height:1.15}.kar-rk-p small{font-size:10.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kar-lab rect{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-state-error-primary);stroke-width:1}',
      '.kar-lab text{font-weight:600;fill:var(--dsw-alias-label-primary)}',
      '.kar-rkd>summary{cursor:pointer;list-style:revert}',
      '.kar-dn{font-size:10px;font-weight:700;fill:var(--dsw-alias-label-primary-foreground);pointer-events:none}',
      '.kar-rkh{font-size:12px;color:var(--dsw-alias-label-tertiary);margin:6px 0}',
      '.kar-rks{display:flex;flex-direction:column;gap:5px}',
      '.kar-rk{display:grid;grid-template-columns:18px 22px minmax(70px,1.6fr) minmax(24px,1fr) 22px 74px;gap:6px;align-items:center;font-size:12.5px;padding:3px 4px;border-radius:8px}',
      '.kar-rk-n{line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.kar-rk-n small{display:block;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kar-rk-bar{position:relative;height:8px;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}',
      '.kar-rk-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:var(--dsw-alias-state-success-primary)}',
      '.kar-rk-bar em{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--dsw-alias-state-error-primary)}',
      '.kar-rk-s{font-variant-numeric:tabular-nums;font-weight:600;text-align:right}',
      '.kar-rk-p{font-size:11.5px;color:var(--dsw-alias-label-tertiary);text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.kar-rk.below{opacity:.42}.kar-rk.below .kar-rk-bar i{background:var(--dsw-alias-label-tertiary)}',
      '.kar-rk.me{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent)}',
      '.kar-nb{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;font-size:10.5px;font-weight:700;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 22%,transparent);color:var(--dsw-alias-label-primary);flex:none}',
      '.kar-nb.one{background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-label-primary-foreground)}',
      '.kar-logo{display:inline-grid;place-items:center;border-radius:8px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-weight:700;flex:none}',
      '.kar-logo.loc{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 18%,transparent)}',
      '.kar-pick{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:12px;border-radius:12px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-foreground)}',
      '.kar-pick b{font-size:16px;word-break:break-word}.kar-pick small{font-size:12px;opacity:.75}',
      '.kar-pick .kar-logo{background:var(--dsw-alias-label-primary-foreground);color:var(--dsw-alias-label-primary)}',
      '.kar-pick-c{margin-top:6px;font-size:12px;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary-foreground) 16%,transparent)}',
      '.kar-pick.no{align-items:center;font-size:20px}',
      '.kar-fb{margin-top:12px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l2)}',
      '.kar-fb-h{font-size:12.5px;font-weight:600;margin-bottom:6px}',
      '.kar-fbr{display:flex;align-items:center;gap:8px;font-size:12.5px;padding:4px 0;min-width:0}',
      '.kar-fbr>span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.kar-fbr small{display:block;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}',
      '.kar-fbr.low{opacity:.7}.kar-fbr.end{color:var(--dsw-alias-label-tertiary)}.kar-fbr.end .kar-nb{background:none}',
      '.kar-src{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin:12px 2px 0;font-size:12px;color:var(--dsw-alias-label-tertiary)}',
      '.kar-linkb{border:0;background:none;padding:0;font:inherit;color:var(--dsw-alias-label-primary);text-decoration:underline;cursor:pointer}',
      '.kam-radios{display:flex;flex-direction:column;gap:6px}',
      '.kam-r{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;cursor:pointer;flex-wrap:nowrap}',
      '.kam-r.on{border-color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent)}',
      '.kam-r .kb8-sp-tx{flex:1;min-width:0}.kam-r .kb8-sp-tx .sub{overflow-wrap:anywhere}',
      '.kam-r:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}',
      '.kam-dot{width:16px;height:16px;border-radius:50%;border:1.5px solid var(--dsw-alias-label-tertiary);flex:0 0 auto;position:relative}',
      '.kam-r.on .kam-dot{border-color:var(--dsw-alias-label-primary)}.kam-r.on .kam-dot::after{content:"";position:absolute;inset:3px;border-radius:50%;background:var(--dsw-alias-label-primary)}',
      '.kam-sel{max-width:280px;min-width:0}',
      '.kam-dim .kam-radios{opacity:.55}',
      '.kam-mono{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}',
      '.kam-recos{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '@media (max-width:700px){.kam-recos{grid-template-columns:1fr}.kam-r{flex-wrap:wrap}}',
      '.kam-reco{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}',
      '.kam-reco.used{border-color:var(--dsw-alias-state-success-primary)}',
      '.kam-rh{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.kam-kind{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}',
      '.kam-badge{font-size:11px;padding:2px 8px;border-radius:999px;margin-left:6px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 16%,transparent);color:var(--dsw-alias-state-success-primary);white-space:nowrap}',
      '.kam-rm{display:flex;align-items:center;gap:10px;min-width:0}.kam-rm .sub{display:block}.kam-rm strong{overflow-wrap:anywhere}',
      '.kam-rs{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}.kam-rs b{color:var(--dsw-alias-label-primary)}',
      '.kam-ra{display:flex;gap:6px;flex-wrap:wrap}',
      '.kam-src{font-size:12px;color:var(--dsw-alias-label-tertiary);margin:10px 0 0}',
      '.kam-swrow{padding:10px 0}.kam-swrow .kb8-sp-tx{flex:1}',
      '.kam-rg{color:var(--dsw-alias-state-success-primary)}',
      '.kam-rr{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,transparent)}',
      '.kam-kind2{font-size:11px;font-weight:600;margin-left:6px}',
      '.kam-score{font-size:11.5px;margin-left:6px;opacity:.8}',
      '.kam-why{font-size:12px;color:var(--dsw-alias-label-tertiary);padding:2px 12px 6px}',
      // The picker's Auto Mode pane (lot 3): inside the seat, so its colours are the seat's own variables.
      '.kap{display:flex;flex-direction:column;gap:10px;font-size:12.5px;line-height:1.45;color:var(--ink,var(--dsw-alias-label-primary))}',
      '.kap-h{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.kap-h b{font-size:13px}',
      '.kap-dim{color:var(--muted,var(--dsw-alias-label-secondary));font-size:12px}',
      // The ⓘ: a round mark inside a plain button, so a phone's 44 px touch target does not stretch the circle.
      '.kap-i{display:inline-flex;align-items:center;justify-content:center;flex:none;border:0;background:none;padding:0 2px;cursor:pointer;color:var(--muted,var(--dsw-alias-label-secondary))}',
      '.kap-i span{width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:1px solid var(--line,var(--dsw-alias-border-l2));font:italic 10.5px/14px Georgia,serif;text-align:center}',
      '.kap-i.on span{background:var(--ink,var(--dsw-alias-label-primary));color:var(--paper,var(--dsw-alias-bg-layer-1));border-color:transparent}',
      '.kap-tip{display:flex;flex-direction:column;gap:5px;padding:9px 10px;border-radius:10px;background:var(--paper,var(--dsw-alias-bg-layer-1));border:1px solid var(--line,var(--dsw-alias-border-l2));font-size:12px}',
      '.kap-tip button{align-self:flex-end;border:0;border-radius:8px;padding:2px 10px;font:inherit;font-size:11.5px;background:var(--tint,var(--dsw-alias-bg-layer-3));color:inherit;cursor:pointer}',
      '.kap-niv{display:flex;flex-direction:column;gap:6px;border:1px solid var(--line,var(--dsw-alias-border-l2));border-radius:10px;padding:8px 10px}',
      '.kap-niv ol{margin:0;padding:0 0 0 18px;display:flex;flex-direction:column;gap:4px}.kap-niv li b{margin-right:5px}.kap-niv li span{color:var(--muted,var(--dsw-alias-label-secondary))}',
      '.kap-phrase{margin:0;padding:8px 10px;border-radius:10px;background:var(--tint,var(--dsw-alias-bg-layer-3));border:1px solid var(--line,var(--dsw-alias-border-l2))}',
      '.kap-scope{display:flex;align-items:center;gap:4px 6px;flex-wrap:wrap}.kap-scope>.kap-dim{flex-basis:100%}.kap-scope .kaa-seg{flex:1;min-width:0}.kap-scope .kaa-seg-btn{white-space:nowrap;padding:0 6px}.kap-scope .kaa-seg-btn:disabled{opacity:.5;cursor:not-allowed}',
      '.kap-lean{display:flex;align-items:center;gap:8px}.kap-lean .kar-tri{width:120px;max-width:120px;margin:0;flex:none}.kap-lean .kar-tri-v{display:none}',
      // The seat sizes every svg of its own as an icon (17 px): the triangle takes its width back.
      '.kap .kap-lean .kar-tri svg{width:120px;height:auto;flex:none}',
      '.kap-presets{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}.kap-presets .kaa-seg-btn{flex:none;height:26px;text-align:left}',
      '.kap-dec .kar-sel,.kap-dec select{width:100%;min-width:0;box-sizing:border-box}',
      '.kap-mem{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--line,var(--dsw-alias-border-l2));padding-top:9px}',
      '.kap-mem ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px}.kap-mem li{display:flex;gap:6px;align-items:flex-start}',
      '.kap-note{display:flex;flex-direction:column;gap:2px;min-width:0}.kap-how{font-size:12px;color:var(--muted,var(--dsw-alias-label-secondary))}',
      '.kap .kap-tag{display:inline-flex;align-items:center;gap:3px}.kap .kap-tag svg{width:11px;height:11px;flex:none}',
      '.kap-tag{flex:none;font-size:11px;border-radius:7px;padding:0 6px;background:var(--tint,var(--dsw-alias-bg-layer-3));color:var(--accent,var(--dsw-alias-brand-primary))}',
      '.kap-lien{align-self:flex-start;border:0;background:none;padding:0;font:inherit;font-size:12px;color:var(--accent,var(--dsw-alias-brand-primary));cursor:pointer}',
      '.kap-err{color:var(--dsw-alias-state-error-primary);font-size:12px}',
      '.kap-use{cursor:pointer;width:100%}',
      '.kap-foot{position:sticky;bottom:0;margin-top:auto;padding:10px 0 12px;background:var(--wash,var(--dsw-alias-bg-layer-1));box-shadow:0 -1px 0 var(--line,var(--dsw-alias-border-l2)),0 -10px 14px -10px rgba(0,0,0,.35);z-index:2}',
      '.review .kap-foot{background:var(--paper,var(--dsw-alias-bg-layer-1))}',
      '.kap-demo-err{font-size:12px;color:var(--accent,var(--dsw-alias-brand-primary))}',
      '.kap-custom{font-size:11.5px;color:var(--muted,var(--dsw-alias-label-secondary))}',
      '.kap-i:focus-visible,.kap-lien:focus-visible,.kap-use:focus-visible{outline:2px solid var(--accent,var(--dsw-alias-brand-primary));outline-offset:2px}',
      '@media (max-width:1180px){.kar-cols{grid-template-columns:1fr}}',
      '@media (max-width:900px){.kar-m6{grid-template-columns:1fr;grid-template-areas:"a" "c" "b"}.kar-sigs{flex-direction:row;flex-wrap:wrap}.kar-sig{width:auto}}',
      '@media (max-width:640px){.kaa-ligne{flex-direction:column;gap:8px}.kaa-chips-col,.kaa-classifier{width:100%}.kar-tryrow{flex-wrap:wrap}}',
      // « Why this model » (lot 6): a sheet on the right; the whole screen on a phone.
      '.kwy-veil{position:fixed;inset:0;z-index:1150;background:rgba(0,0,0,.32);display:flex;justify-content:flex-end}',
      '.kwy{width:min(420px,100%);height:100%;overflow:auto;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-left:0.5px solid var(--dsw-alias-border-l2);box-shadow:-12px 0 32px rgba(0,0,0,.25);display:flex;flex-direction:column}',
      '.kwy-veil.full .kwy{width:100%;max-width:none !important;border-left:0;box-shadow:none}',
      '.kwy-h{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:0.5px solid var(--dsw-alias-border-l2);position:sticky;top:0;background:inherit}',
      '.kwy-h>b{font-size:15px;font-weight:600;flex:1}',
      '.kwy-demo,.kdemo-tag{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-fill-l2,rgba(127,127,127,.16));color:var(--dsw-alias-label-secondary)}',
      '.kwy-nav{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kwy-nav button,.kwy-x{min-width:32px;min-height:32px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:16px;cursor:pointer}',
      '.kwy-nav button:disabled{opacity:.35;cursor:default}',
      '.kwy-nav button:hover:not(:disabled),.kwy-x:hover{background:var(--dsw-alias-fill-l2,rgba(127,127,127,.12))}',
      '.kwy-veil.full .kwy-nav button,.kwy-veil.full .kwy-x{min-width:44px;min-height:44px}',
      '.kwy-sub{padding:8px 16px 0;margin:0}',
      '.kwy-body{padding:6px 16px 24px;display:flex;flex-direction:column}',
      '.kwy-b{padding:12px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2);font-size:13px;line-height:1.45}',
      '.kwy-b p{margin:4px 0 0}',
      '.kwy-bh{display:flex;align-items:center;gap:8px;margin-bottom:6px}',
      '.kwy-bh b{font-weight:600;font-size:13px}',
      '.kwy-n{width:18px;height:18px;border-radius:50%;border:0.5px solid var(--dsw-alias-border-l2);display:inline-flex;align-items:center;justify-content:center;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.kwy-dl{margin:0;display:grid;gap:4px}',
      '.kwy-dl>div{display:flex;justify-content:space-between;gap:12px}',
      '.kwy-dl dt{color:var(--dsw-alias-label-secondary)}',
      '.kwy-dl dd{margin:0;text-align:right}',
      '.kwy-pick{font-weight:600;font-size:14px}',
      '.kwy.wide{width:min(600px,100%)}',
      '.kwy-h{position:sticky;top:0;z-index:3;background:var(--dsw-alias-bg-layer-1)}',
      '.kwy .kar-mapw{max-width:470px;margin:0 auto}',
      '.kwy .kar-mapd{margin-top:6px}',
      '.kwy-q{margin:6px 0 0;font-style:italic;color:var(--dsw-alias-label-secondary)}',
      '.kwy-bh .kwy-det{margin-left:auto}',
      '.kwy-det{border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;padding:6px 4px;min-height:32px;text-decoration:underline;text-underline-offset:2px}',
      '.kwy-veil.full .kwy-det{min-height:44px}',
      '.kwy-sigs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}',
      '.kwy-sig{border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;min-width:0}',
      '.kwy-sig small{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.kwy-sig b{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.kwy-veil.full .kwy-sigs{grid-template-columns:repeat(2,minmax(0,1fr))}',
      '.kwy-json{font-size:11px;white-space:pre-wrap;word-break:break-word;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));padding:8px;border-radius:8px;margin:8px 0 0}',
      '.kwy-cands{display:flex;flex-direction:column;gap:2px;margin-top:6px}',
      '.kwy-cands-h{display:flex;justify-content:space-between;font-size:12px;color:var(--dsw-alias-label-secondary);padding:4px 0}',
      '.kwy-cand{display:grid;grid-template-columns:20px minmax(0,1fr) 34px auto 54px;gap:8px;align-items:center;padding:5px 6px;border-radius:8px;min-height:36px}',
      '.kwy-cand.me{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}',
      '.kwy-cand-n{display:flex;flex-direction:column;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
      '.kwy-cand-n small{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.kwy-cand-s{text-align:right;font-variant-numeric:tabular-nums}',
      '.kwy-cand-p{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
      // On a phone the model's name wraps instead of being cut (2026-12-18: « anthropic/claude-sonnet » lost its version).
      '@media (max-width:640px){.kwy-cand-n{white-space:normal;overflow-wrap:anywhere}.kwy-cand{grid-template-columns:20px minmax(0,1fr) 28px auto auto;gap:6px}}',
      '.kwy-picked{font-size:11px;text-align:right}',
      '.kwy-pickh{display:flex;align-items:center;gap:10px}',
      '.kwy-pickh>span{display:flex;flex-direction:column}',
      '.kwy-pickh small{font-size:11.5px;color:var(--dsw-alias-label-secondary)}',
      // A change of model ends a turn with nothing in it and sends the message again: that « Completed in 1s » above the message is not shown.
      '[data-chat-flow-kind="turn-process"]:first-child:has(+[data-chat-flow-kind="turn-tail"]),:not([data-chat-flow-kind="user"]):not([data-chat-flow-kind="steering"])+[data-chat-flow-kind="turn-process"]:has(+[data-chat-flow-kind="turn-tail"]){display:none}',
      '.kwy-mk{display:flex;align-items:center;gap:10px;padding:7px 0}',
      '.kwy-mk+.kwy-mk{border-top:0.5px solid var(--dsw-alias-border-l1)}',
      '.kwy-mk span{flex:1;min-width:0;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary)}',
      '.kwy-mk small{display:block;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kwy-mk code{flex:none;font-size:12px;padding:2px 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}',
      '.kwy-cost{font-size:13.5px}',
      '.kwy-warm{color:var(--dsw-alias-state-info-primary)}',
      '.kar-warm line{stroke:var(--dsw-alias-state-info-primary);stroke-width:2;stroke-dasharray:4 4}',
      '.kar-warm circle{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-state-info-primary);stroke-width:2.5}',
      '.kar-warm rect{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-state-info-primary);stroke-width:1}',
      '.kar-warm text{fill:var(--dsw-alias-label-primary)}',
      '.kwy-dim{color:var(--dsw-alias-label-secondary)}',
      '.kwy-tag{font-size:11px;padding:1px 6px;border-radius:6px;background:var(--dsw-alias-fill-l2,rgba(127,127,127,.16))}',
      '.kwy-ul{margin:0;padding-left:18px;display:grid;gap:3px}',
      // The demo: the scenarios under the link, and the bar over the composer of a demo chat.
      '.kap-demo{display:flex;flex-direction:column;gap:6px;margin:2px 0 6px}',
      '.kap-demo-s{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:40px;padding:8px 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer}',
      '.kap-demo-s:hover:not(:disabled){background:var(--dsw-alias-fill-l2,rgba(127,127,127,.12))}',
      '.kdemo{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 6px;padding:7px 10px;border:0.5px dashed var(--dsw-alias-border-l2);border-radius:12px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
      '.kdemo-t{flex:1;min-width:140px}',
      '.kdemo-why,.kdemo-next{min-height:32px;padding:4px 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}',
      '@media (pointer:coarse){.kdemo-why,.kdemo-next,.kap-demo-s{min-height:44px}}',
    ].join('\n')

    return {
      // The two pages, for the tests (they render them with a fake React): the « AI Routing » page and its folded delegations part.
      pages: { routing: KbRoutingPage, delegations: KbAutoSettings, autoPane: KbAutoPane },
      // The pane's pure pieces, for the tests.
      autoPane: { PENCHANTS, penchantDe, triangleDe, phraseAuto, notesRoutage, regleTxt, recetteTxt, AUTO_REGARDER },
      // « Why this model » and the demo (lot 6), for the tests.
      why: { whyVue, whyCourt, whyPhrase, whyPrix, whyCause, whyNom, whyQuestions, whyTourDe, whySuite, whySuiteTxt, whyBouge, whyCles, whyCout, whyChaud, whyIndex, whyMasque, KbWhyPane, KbDemoBar, KbDemoChoix },
      inject: ['slots'],
      apply (ctx) {
        const slots = ctx.slots
        if (slots === undefined || slots === null) {
          try { console.error('[kybernos-auto] service slots indisponible : pas d interface') } catch (e) { /* */ }
          return
        }
        // L1-03: what the client starts, it stops. The stylesheet and the two timers are effects of the plugin: when DSH unmounts it (or hot
        // reloads the client) the tag goes, the timers stop, and the panel this instance put in the menu goes with them.
        const effet = (fn, label) => { try { if (typeof ctx.effect === 'function') ctx.effect(fn, label); else fn() } catch (e) { /* un effet ne doit pas empêcher le montage */ } }
                // CSS: a dedicated tag (no styles service required — same technique as
                // the other bundles that own their stylesheet).
        effet(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = '@local/kybernos-auto'
          tag.textContent = CSS
          document.head.append(tag)
          return () => { tag.remove() }
        }, 'kybernos-auto: styles')
        effet(() => {
          const tic = setInterval(tictacComposer, 300)
          if (typeof document.addEventListener === 'function') document.addEventListener('click', surChoixModele, true)
          document.addEventListener?.('kbmsl:model-confirmed', modelConfirmed)
          document.addEventListener?.('kbmsl:auto-settings', openAutoSettings)
          // The pane's « Use Auto Mode » (lot 3): the same as a click on the Auto Mode row.
          const autoUse = () => { ecrireSessionAuto(true) }
          document.addEventListener?.('kbmsl:auto-use', autoUse)
          // The seat renders the « Auto Mode settings » pane from here: the triangle and the decision model stay the AI Routing page's own.
          if (typeof window !== 'undefined') window.__KB_AUTO_PANE__ = KbAutoPane
          return () => {
            document.removeEventListener?.('kbmsl:auto-use', autoUse)
            if (typeof window !== 'undefined' && window.__KB_AUTO_PANE__ === KbAutoPane) delete window.__KB_AUTO_PANE__
            clearInterval(tic)
            if (typeof document.removeEventListener === 'function') document.removeEventListener('click', surChoixModele, true)
            document.removeEventListener?.('kbmsl:model-confirmed', modelConfirmed)
            document.removeEventListener?.('kbmsl:auto-settings', openAutoSettings)
            // A menu left open keeps what this instance did to it: the greyed-out rows and the lift. Give them back before the panel goes.
            try { const m = menuOuvert(); if (m !== null) m.style.transform = '' } catch (e) { /* the menu is gone with its DOM */ }
            retirerPanneau(); appliquerChipAuto(false); appliquerBadgePrive(false)
          }
        }, 'kybernos-auto: composer tick')
        // « Why this model » (lot 6): the pane, its door for the Session panel (window.__KB_WHY__), and the bar of a demo chat.
        try {
          effet(() => slots.inject('shell.overlay', () => slots.register({ name: 'shell.overlay', id: 'kybernos-auto-why', order: 40 }, KbWhyPane)), 'kybernos-auto: why this model pane')
          effet(() => slots.inject('conversation.input.dock', () => slots.register({ name: 'conversation.input.dock', id: 'kybernos-auto-demo', order: 20 }, KbDemoBar)), 'kybernos-auto: demo chat bar')
          effet(() => {
            const porte = { open: ouvrirWhy, read: lireWhy, court: (r) => whyCourt(r, kt) }
            window.__KB_WHY__ = porte
            return () => { if (window.__KB_WHY__ === porte) delete window.__KB_WHY__ }
          }, 'kybernos-auto: why door')
        } catch (e) { console.error('[kybernos-auto] why pane not mounted', e) }
        try {
            slots.inject('settings.section', () => slots.register(
            { name: 'settings.section', id: 'kybernos-auto-page', order: 14, label: () => kt('Routage IA', 'AI Routing') },
            () => h(KbRoutingPage)))
                // « Auto » label from the mount: the current session's state is read
                // without waiting for the menu to open (defect T6 of the 02/10 pass).
        try {
          // Read again every few seconds: Kaby's pick lands after the first message.
          const appliquerAuMontage = () => { try { lireChip(sessionIdCourante()) } catch (e4) { /* no page yet */ } }
          // While no chat works (`__KB_BUSY__`) and the same chat stays on screen, nothing can change it but the menu, which reads for itself: one time in five (R22-24).
          effet(() => {
            appliquerAuMontage()
            let tour = 0
            const tic = setInterval(() => {
              if (document.visibilityState === 'hidden') return
              tour += 1
              let calme = false
              try { calme = window.__KB_BUSY__() === false && etatChip !== null && etatChip.sid === sessionIdCourante() } catch (e5) { calme = false }
              if (!calme || tour % 5 === 0) appliquerAuMontage()
            }, 3000)
            const ecoute = typeof window.addEventListener === 'function' && typeof window.removeEventListener === 'function'
            if (ecoute) window.addEventListener('kybernos:busy', appliquerAuMontage)
            return () => { clearInterval(tic); if (ecoute) window.removeEventListener('kybernos:busy', appliquerAuMontage) }
          }, 'kybernos-auto: mount state')
        } catch (e3) { /* sans DOM */ }
        } catch (e) { console.error('[kybernos-auto] montage client impossible', e) }
      }
    }
  }
}))
