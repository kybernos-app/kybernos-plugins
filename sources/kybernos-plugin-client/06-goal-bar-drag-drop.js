// ── Barre « Ongoing Goal » : objectif sur deux lignes, hauteur libre
// Migre en CSS plugin (26/09/2026) les deux règles « barre » de la retouche
// moteur `goal-affichage` (dsh-client-ui-goal) : le patch écrivait dans le
// bundle `display:-webkit-box;-webkit-line-clamp:2` sur `.X_objective` et
// `min-height:36px;height:auto` sur la barre. Ici on fait la même chose DEPUIS
// le plugin : on découvre au runtime les préfixes de classes hachées (ils
// changent à chaque build DSH) en scannant les feuilles de style, puis on pose
// une surcharge <style> (même spécificité, feuille plus tardive => elle gagne).
// Zéro retouche moteur pour cette partie : survit aux mises à jour de DSH.
const KB_GOAL_CSS_TAG = 'kybernos-goal-bar-css'
const kbGoalBarCssScan = () => {
  if (typeof document === 'undefined' || document.head === null) return
  let styleTag = document.querySelector('style[data-kybernos=' + JSON.stringify(KB_GOAL_CSS_TAG) + ']')
  let objSel = null
  let barSel = null
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules = null
      try { rules = sheet.cssRules } catch (e) { continue }
      if (rules === null) continue
      for (const rule of Array.from(rules)) {
        if (rule === null || rule.selectorText === undefined || rule.style === undefined) continue
        // `style.cssText` est sérialisé AVEC espaces (« text-overflow: ellipsis »)
        // contrairement au bundle minifié : on normalise avant de comparer.
        const txt = (rule.style.cssText || '').replace(/:\s+/g, ':')
        // `.X_objective` : l'objectif coupé à une ligne (ellipsis + nowrap)
        if (objSel === null && /^\.[A-Za-z0-9_-]+_objective$/.test(rule.selectorText) === true
          && txt.includes('text-overflow:ellipsis') === true && txt.includes('white-space:nowrap') === true) {
          objSel = rule.selectorText
        }
        // la barre figée à 36px : hauteur fixe + ombre d'élévation
        if (barSel === null && txt.includes('height:36px') === true && txt.includes('box-shadow:var(--dsw-elevation-panel)') === true) {
          barSel = rule.selectorText
        }
        if (objSel !== null && barSel !== null) break
      }
      if (objSel !== null && barSel !== null) break
    }
  } catch (e) { /* feuille illisible : on retentera */ }
  if (objSel === null && barSel === null) return
  const morceaux = []
  if (objSel !== null) {
    morceaux.push(objSel + '{display:-webkit-box!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:2!important;white-space:normal!important;text-overflow:clip!important;line-height:18px!important;overflow-wrap:anywhere!important}')
  }
  if (barSel !== null) {
    morceaux.push(barSel + '{height:auto!important;min-height:36px!important}')
  }
  if (styleTag === null) {
    styleTag = document.createElement('style')
    styleTag.dataset.kybernos = KB_GOAL_CSS_TAG
    document.head.appendChild(styleTag)
  }
  const texte = morceaux.join('')
  if (styleTag.textContent !== texte) styleTag.textContent = texte
}
/** Rescan paresseux : les <style> des bundles DSH arrivent après notre boot,
 *  et les préfixes hachés changent à chaque version — on réobserve la tête du
 *  document tant que les deux cibles ne sont pas trouvées (max ~30 s). */
const kbGoalBarCss = () => {
  if (typeof document === 'undefined') return
  kbGoalBarCssScan()
  const styleTag = document.querySelector('style[data-kybernos=' + JSON.stringify(KB_GOAL_CSS_TAG) + ']')
  const complet = styleTag !== null && (styleTag.textContent.match(/\{/g) || []).length >= 2
  if (complet === true) return
  let essais = 0
  const relance = () => {
    essais += 1
    kbGoalBarCssScan()
    const tag = document.querySelector('style[data-kybernos=' + JSON.stringify(KB_GOAL_CSS_TAG) + ']')
    const fini = tag !== null && (tag.textContent.match(/\{/g) || []).length >= 2
    if (fini === true || essais >= 60) return
    setTimeout(relance, 500)
  }
  setTimeout(relance, 500)
}

// ── Carte « Continuing goal » : migration plugin de la retouche moteur (04/10) ─
// L'ancien `patch-dsh-goal-affichage.mjs` réécrivait le composant React
// `TurnTriggerNodeView` dans le bundle `dsh-client-ui-chat` pour rendre une carte
// (objectif, compteur de tours, instructions repliées) au lieu du corps BRUT
// `<goal_round>` dans un <pre> de 240 px. Ici on fait la même chose DEPUIS le
// plugin : un MutationObserver découvre au runtime l'élément de corps qui porte
// le texte `<goal_round`, le masque, et insère notre carte à sa place — aucune
// écriture moteur, survit aux mises à jour de DSH (les préfixes de classes
// hachés ne sont pas utilisés : la découverte est par SIGNATURE de texte).
const KB_GOAL_CARD_ATTR = 'data-kb-goal-card'
const kbGoalCardCss = () => {
  if (typeof document === 'undefined' || document.head === null) return
  if (document.querySelector('style[data-kybernos="kybernos-goal-card-css"]') !== null) return
  const style = document.createElement('style')
  style.dataset.kybernos = 'kybernos-goal-card-css'
  style.textContent = [
    '.kbg-gc{display:flex;flex-direction:column;gap:8px;min-width:0;margin:6px 0 2px}',
    '.kbg-gc-objwrap{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.kbg-gc-label{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);}',
    '.kbg-gc-obj{color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);line-height:19px;overflow-wrap:anywhere}',
    '.kbg-gc-meta{display:flex;align-items:center;gap:8px;min-width:0}',
    '.kbg-gc-chip{flex:none;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover);border-radius:999px;font:var(--dsw-font-xxs-12);line-height:16px;padding:1px 8px}',
    '.kbg-gc-bar{flex:1;min-width:40px;height:4px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);overflow:hidden}',
    '.kbg-gc-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-state-business-primary)}',
    '.kbg-gc-det{border-top:.5px solid var(--dsw-alias-border-l1);padding-top:6px;min-width:0}',
    '.kbg-gc-sum{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);cursor:pointer}',
    '.kbg-gc-raw{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-12);margin:6px 0 0}',
  ].join('')
  document.head.appendChild(style)
}

/** Même lecture que l'ancien `kyberGoalParts` du patch : objectif, tour, reste. */
const kbGoalCardParse = (brut) => {
  if (typeof brut !== 'string' || brut.indexOf('<goal_round') < 0) return null
  const corps = brut.replace(/<\/?goal_round[^>]*>/g, '').replace(/\r/g, '')
  let objectif = null
  let tour = null
  const reste = []
  for (const ligne of corps.split('\n')) {
    const l = ligne.trim()
    if (objectif === null && /^Objective\s*:/.test(l) === true) {
      objectif = l.replace(/^Objective\s*:\s*/, '').replace(/^"/, '').replace(/"$/, '').trim()
      continue
    }
    if (tour === null) {
      const m = l.match(/^Round\s*:\s*(\d+)\s*\/\s*(\d+)/)
      if (m !== null) { tour = { fait: Number(m[1]), total: Number(m[2]) }; continue }
    }
    reste.push(ligne)
  }
  if (objectif === null && tour === null) return null
  return { objectif, tour, reste: reste.join('\n').trim() }
}

/** La carte DOM d'un tour de Goal (vanilla, aucune dépendance React). */
const kbGoalCardBuild = (parts) => {
  const card = document.createElement('div')
  card.className = 'kbg-gc'
  card.setAttribute(KB_GOAL_CARD_ATTR, '')
  if (parts.objectif !== null) {
    const wrap = document.createElement('div')
    wrap.className = 'kbg-gc-objwrap'
    const label = document.createElement('span')
    label.className = 'kbg-gc-label'
    label.textContent = kbe('Objective')
    const obj = document.createElement('div')
    obj.className = 'kbg-gc-obj'
    obj.textContent = parts.objectif
    wrap.appendChild(label)
    wrap.appendChild(obj)
    card.appendChild(wrap)
  }
  if (parts.tour !== null) {
    const meta = document.createElement('div')
    meta.className = 'kbg-gc-meta'
    const pourcent = Math.max(0, Math.min(100, Math.round(parts.tour.fait / Math.max(1, parts.tour.total) * 100)))
    const chip = document.createElement('span')
    chip.className = 'kbg-gc-chip'
    chip.textContent = kbe('Round') + ' ' + String(parts.tour.fait) + '/' + String(parts.tour.total)
    const bar = document.createElement('span')
    bar.className = 'kbg-gc-bar'
    bar.setAttribute('aria-hidden', 'true')
    const fill = document.createElement('span')
    fill.className = 'kbg-gc-fill'
    fill.style.width = String(pourcent) + '%'
    bar.appendChild(fill)
    meta.appendChild(chip)
    meta.appendChild(bar)
    card.appendChild(meta)
  }
  if (parts.reste !== '') {
    const det = document.createElement('details')
    det.className = 'kbg-gc-det'
    const sum = document.createElement('summary')
    sum.className = 'kbg-gc-sum'
    sum.textContent = kbe('Instructions sent to the agent')
    const raw = document.createElement('div')
    raw.className = 'kbg-gc-raw'
    raw.textContent = parts.reste
    det.appendChild(sum)
    det.appendChild(raw)
    card.appendChild(det)
  }
  return card
}

/** Une passe : découvre les corps `<goal_round` non encore cartés, les masque,
 *  pose la carte. Idempotent ; sans effet hors chat avec notification de Goal. */
const kbGoalCardScan = () => {
  if (typeof document === 'undefined' || document.body === null) return
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const cibles = []
  let tn = null
  while ((tn = walker.nextNode()) !== null) {
    if ((tn.nodeValue || '').indexOf('<goal_round') < 0) continue
    // Le corps natif peut éclater le texte en runs <span> : on remonte (borné)
    // vers le conteneur de corps — par convention de module CSS DSH sa classe
    // finit en `_content`. Repli sur le parent immédiat si non trouvé. On ne
    // vise PAS le préfixe haché : seule la FIN de classe compte, robuste aux
    // changements de préfixe par build DSH.
    let el = tn.parentElement
    let conteneur = null
    for (let i = 0; el !== null && el !== document.body && i < 8; i += 1) {
      if (/(^|\s)[A-Za-z0-9_-]+_content(\s|$)/.test(el.className || '') === true) { conteneur = el; break }
      el = el.parentElement
    }
    const cible = conteneur !== null ? conteneur : tn.parentElement
    if (cible === null || cible === document.body) continue
    if (cible.closest('[' + KB_GOAL_CARD_ATTR + ']') !== null) continue
    if (cible.getAttribute('data-kybernos-goal-raw') === '1') continue
    if (cibles.includes(cible) === false) cibles.push(cible)
  }
  for (const el of cibles) {
    const parts = kbGoalCardParse(el.textContent || '')
    if (parts === null) continue
    el.setAttribute('data-kybernos-goal-raw', '1')
    el.style.display = 'none'
    const card = kbGoalCardBuild(parts)
    el.insertAdjacentElement('afterend', card)
  }
}

/** Observe le chat : les notifications arrivent (ou se re-rendent) à tout moment. */
const kbGoalCard = () => {
  if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return
  kbGoalCardCss()
  kbGoalCardScan()
  let pendu = null
  const relance = () => {
    if (pendu !== null) return
    pendu = setTimeout(() => { pendu = null; kbGoalCardScan() }, 250)
  }
  const obs = new MutationObserver(relance)
  obs.observe(document.body, { childList: true, subtree: true, characterData: true })
}

// ── Épingles de la sidebar : migration plugin du patch moteur (04/10)
// L'ancien `patch-dsh-workspace-pins.mjs` réécrivait le bundle
// `dsh-client-ui-workspace` (section Pinned dans l'arbre React, entrées de menu,
// rangées). Ici, zéro retouche moteur :
//   · l'entrée « Épingler/Détacher » du menu « … » d'une conversation passe par
//     le SLOT natif `sidebar.workspaces.session.menu.item` (reçoit
//     {sessionId, displayTitle}) ;
//   · la section « Pinned » est un DOM vanilla injecté en TÊTE du conteneur du
//     navigateur (classe finissant en `_listArea`, découverte au runtime — les
//     préfixes hachés changent à chaque build DSH) ;
//   · l'état reste l'hôte (`GET/POST /kybernos/pins`, `~/.dsh/.kyber-pins.json`)
//     avec le même miroir localStorage `dsh.kyber.pins.v1` : les épingles
//     existantes survivent telles quelles à la migration.
// Écarts assumés v1 (documentés au registre) : pas d'épinglage de DOSSIER
// (aucun slot sur le menu de dossier), pas de réordonnancement par glisser.
const KB_PINS_ATTR = 'data-kb-pins-section'
const KB_PINS_MIRROR = 'dsh.kyber.pins.v1'
const KB_PINS_UI = 'dsh.kyber.pins.v1.ui'
const kbPinsState = { loaded: false, host: false, workspaces: [], sessions: [], auto: false }
let kbPinsUiWorkspace = null
let kbPinsCtx = null
/** Le service uiWorkspace peut arriver APRÈS notre boot (constaté 30/09 : lu
 *  une fois au démarrage, il vaut undefined pour toujours) : on le résout à
 *  CHAQUE rendu depuis le ctx, avec repli sur la capture. */
const kbPinsSvc = () => {
  if (kbPinsCtx !== null) {
    try {
      const svc = kbPinsCtx.get('uiWorkspace')
      if (svc !== null && svc !== undefined) { kbPinsUiWorkspace = svc; return svc }
    } catch (e) { /* pas encore prêt : capture */ }
  }
  return kbPinsUiWorkspace
}
const kbPinsListeners = new Set()
const kbPinsEmit = () => { for (const fn of [...kbPinsListeners]) { try { fn() } catch (e) { try { console.warn('[kybers] a pinned-section subscriber failed (the others still run)', e) } catch (e2) { /* no console */ } } } }

const kbPinsIds = (v) => (Array.isArray(v) === true ? v.filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 160) : [])
const kbPinsMirrorRead = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(KB_PINS_MIRROR) || 'null')
    if (parsed === null || typeof parsed !== 'object') return { workspaces: [], sessions: [] }
    return { workspaces: kbPinsIds(parsed.workspaces), sessions: kbPinsIds(parsed.sessions) }
  } catch (e) { return { workspaces: [], sessions: [] } }
}
const kbPinsMirrorWrite = () => {
  try { localStorage.setItem(KB_PINS_MIRROR, JSON.stringify({ workspaces: kbPinsState.workspaces, sessions: kbPinsState.sessions })) } catch (e) { /* navigation privée */ }
}
const kbPinsReplie = () => {
  try { return (JSON.parse(localStorage.getItem(KB_PINS_UI) || 'null') || {}).replie === true } catch (e) { return false }
}
const kbPinsSetReplie = (v) => {
  try {
    const parsed = JSON.parse(localStorage.getItem(KB_PINS_UI) || 'null') || {}
    parsed.replie = v === true
    localStorage.setItem(KB_PINS_UI, JSON.stringify(parsed))
  } catch (e) { /* prefs best effort */ }
}

/** Charge l'état : l'hôte fait autorité dès qu'il répond (les sessions natives
 *  y sont fusionnées avec l'ordre de notre fichier), le miroir le remplace. */
const kbPinsFetch = async () => {
  try {
    const r = await fetch('/kybernos/pins', { headers: { accept: 'application/json' } })
    const j = (r.ok === true) ? await r.json() : null
    const p = (j !== null && typeof j === 'object' && j.pins !== null && typeof j.pins === 'object') ? j.pins : j
    if (p !== null && typeof p === 'object') {
      kbPinsState.host = true
      kbPinsState.workspaces = kbPinsIds(p.workspaces)
      kbPinsState.sessions = kbPinsIds(p.sessions)
      kbPinsState.auto = p.auto === true
      kbPinsMirrorWrite()
    }
  } catch (e) { /* hôte muet : miroir */ }
  if (kbPinsState.host !== true) {
    const miroir = kbPinsMirrorRead()
    kbPinsState.workspaces = miroir.workspaces
    kbPinsState.sessions = miroir.sessions
  }
  kbPinsState.loaded = true
  kbPinsEmit()
}

/** Writes to the host (contract {kind, id, pinned} or {kind, order}) then adopts the state
 *  it returns: it is authoritative. Silent if the host does not answer (the mirror holds the state). */
const kbPinsPost = (body) => fetch('/kybernos/pins', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}).then((r) => (r.ok === true ? r.json() : null)).then((j) => {
  const p = (j !== null && typeof j === 'object' && j.pins !== null && typeof j.pins === 'object') ? j.pins : null
  if (p !== null) {
    kbPinsState.workspaces = kbPinsIds(p.workspaces)
    kbPinsState.sessions = kbPinsIds(p.sessions)
    kbPinsState.auto = p.auto === true
    kbPinsMirrorWrite()
    kbPinsEmit()
  }
}).catch(() => { /* host silent: the mirror holds the local state */ })

/** A toggle: optimistic on screen, the host decides (for a SESSION it delegates
 *  to DSH's NATIVE pinning, our file only holds the order). Returns the
 *  promise of the write. */
const kbPinsToggle = (kind, id, pinned) => {
  const champ = kind === 'workspace' ? 'workspaces' : 'sessions'
  const sans = kbPinsState[champ].filter((x) => x !== id)
  // DSH moves a new pin to the top of the list: the optimistic update does the same.
  kbPinsState[champ] = pinned === true ? [id, ...sans] : sans
  kbPinsMirrorWrite()
  kbPinsEmit()
  return kbPinsPost({ kind, id, pinned })
}

/** « Pin the chats I write in »: the host pins them (it hears every message); returns the promise of the write. */
const kbPinsSetAuto = (on) => { kbPinsState.auto = on === true; return kbPinsPost({ kind: 'auto', on: on === true }) }

/** Reorders the session pins (`order` = the complete desired list). */
const kbPinsReorder = (order) => {
  kbPinsState.sessions = order
  kbPinsMirrorWrite()
  kbPinsEmit()
  return kbPinsPost({ kind: 'session', order })
}

/** `order` with `id` moved: before/after the `cible` row, or 'top' / 'end'. */
const kbPinsPlaced = (order, id, cible, apres) => {
  const rest = order.filter((x) => x !== id)
  let i = rest.length
  if (cible === 'top') i = 0
  else if (typeof cible === 'string' && cible !== 'end') {
    const at = rest.indexOf(cible)
    if (at >= 0) i = at + (apres === true ? 1 : 0)
  }
  return rest.slice(0, i).concat([id], rest.slice(i))
}

/** Dropping a session on the section: already pinned → we move it; otherwise we
 *  pin it (the host puts it on top) then slide it to the targeted spot. */
const kbPinsDropSession = (id, cible, apres) => {
  if (cible === id) return
  const place = () => {
    const next = kbPinsPlaced(kbPinsState.sessions, id, cible, apres)
    if (next.join(',') !== kbPinsState.sessions.join(',')) kbPinsReorder(next)
  }
  if (kbPinsState.sessions.includes(id) === true) place()
  else kbPinsToggle('session', id, true).then(place)
}

/** Résout titres et conteneurs depuis le service uiWorkspace (best effort). */
const kbPinsSnapshots = () => {
  const svc = kbPinsSvc()
  if (svc === null || svc === undefined) return { items: [], byId: {}, pinned: null, archived: [] }
  try {
    const w = (svc.workspaces && svc.workspaces.list && typeof svc.workspaces.list.getSnapshot === 'function') ? svc.workspaces.list.getSnapshot() : null
    const s = (svc.sessions && svc.sessions.list && typeof svc.sessions.list.getSnapshot === 'function') ? svc.sessions.list.getSnapshot() : null
    return {
      items: (w !== null && Array.isArray(w.items) === true) ? w.items : [],
      byId: (s !== null && s.byId && typeof s.byId === 'object') ? s.byId : {},
      // The session pins held by DSH (0.1.7+); `null` = engine without native pinning.
      pinned: (w !== null && Array.isArray(w.pinnedSessionIds) === true) ? w.pinnedSessionIds.map(String) : null,
      archived: (w !== null && Array.isArray(w.archivedSessionIds) === true) ? w.archivedSessionIds.map(String) : [],
    }
  } catch (e) { return { items: [], byId: {}, pinned: null, archived: [] } }
}

/** DSH remains the owner of session pins: a pin made through ITS menu or
 *  through the row icon must reach the section without waiting for a re-fetch.
 *  We only take over MEMBERSHIP (the order comes from the host): pins that
 *  are gone are removed, new ones go on top, as in DSH. */
const kbPinsAdoptNative = () => {
  const { pinned } = kbPinsSnapshots()
  if (pinned === null) return
  const bare = (id) => id.replace(/^session-/, '')
  const cur = kbPinsState.sessions
  const keep = cur.filter((id) => pinned.some((p) => bare(p) === bare(id)))
  const added = pinned.filter((p) => cur.some((id) => bare(id) === bare(p)) !== true)
  const next = added.concat(keep)
  if (next.join(',') === cur.join(',')) return
  kbPinsState.sessions = next
  kbPinsMirrorWrite()
  kbPinsEmit()
}

/** Icons: pin and archive reuse the 16 px paths of DSH's native rows;
 *  the others come from LUCIDE. */
const KB_PINS_GLYPHS = {
  pin: { stroke: ['M9.96976 1.70572L13.1554 3.93629L10.9019 8.12317L11.5158 11.605L10.7192 12.7427L2.52767 7.00693L3.3243 5.86922L6.80612 5.25528L9.96976 1.70572Z'], fill: ['M6.05285 9.47511C6.27284 9.16094 6.70586 9.08458 7.02003 9.30457C7.3342 9.52455 7.41055 9.95757 7.19057 10.2717L3.98587 14.4708L3.21223 13.9291L6.05285 9.47511Z'] },
  archive: { stroke: ['M13.5 2.5H2.5a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-1a1 1 0 0 0-1-1Z', 'M2.5 5.5v8a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-8', 'M6.5 8.5h3'], fill: [] },
}
const kbPinsIcon = (name, size) => {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  const own = KB_PINS_GLYPHS[name]
  const lucide = own === undefined ? LUCIDE[name] : null
  const set = (el, attrs) => { for (const k of Object.keys(attrs)) el.setAttribute(k, attrs[k]) }
  set(svg, { width: String(size), height: String(size), viewBox: own !== undefined ? '0 0 16 16' : '0 0 24 24', fill: 'none', 'aria-hidden': 'true' })
  const path = (d, attrs) => { const el = document.createElementNS(NS, 'path'); set(el, Object.assign({ d }, attrs)); svg.appendChild(el) }
  if (own !== undefined) {
    for (const d of own.stroke) path(d, { stroke: 'currentColor', 'stroke-width': '1', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
    for (const d of own.fill) path(d, { fill: 'currentColor' })
  } else if (Array.isArray(lucide) === true) {
    for (const d of lucide) {
      if (d.charCodeAt(0) === 126) path(d.slice(1), { fill: 'currentColor', 'fill-opacity': '0.14', stroke: 'none' })
      else path(d, { stroke: 'currentColor', 'stroke-width': name === 'more' ? '2.6' : '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
    }
  }
  return svg
}

const kbPinsOpen = (id) => {
  const svc = kbPinsSvc()
  if (svc !== null && svc !== undefined && typeof svc.openSession === 'function') {
    try { svc.openSession(id) } catch (e) { /* navigation unavailable */ }
  }
}

/** Duplicate: the native service (same call as the "Fork session" entry). */
const kbPinsFork = (id) => {
  const svc = kbPinsSvc()
  if (svc === null || svc === undefined || typeof svc.forkSession !== 'function') return
  try { Promise.resolve(svc.forkSession(id)).catch(() => { /* refused: nothing to undo */ }) } catch (e) { /* unavailable */ }
}

/** Archive: the native service; a running session asks for confirmation
 *  (DSH refuses with `workspace/session-active`, like its own box). */
const kbPinsArchive = (id) => {
  const svc = kbPinsSvc()
  if (svc === null || svc === undefined || typeof svc.archiveSession !== 'function') return
  const done = () => { try { if (typeof svc.notify === 'function') svc.notify({ kind: 'archived', sessionId: id }) } catch (e) { /* toast best effort */ } }
  const run = (options) => { try { return Promise.resolve(svc.archiveSession(id, options)) } catch (e) { return Promise.reject(e) } }
  run({}).then(done, (reason) => {
    const active = reason instanceof Error && reason.name === 'WorkspaceArchiveError' && reason.rpcError !== undefined && reason.rpcError.code === 'workspace/session-active'
    if (active !== true) { try { console.warn('[kybers] archive refused', reason) } catch (e) { /* console */ } return }
    if (typeof window.confirm === 'function' && window.confirm(kbe('This session is still running. Stop it and archive it?')) === true) run({ stopActivity: true }).then(done, () => { /* refused: nothing to undo */ })
  })
}

/** Rename: same call as the native box (`session.rename` via the sessions service). */
// <pins-rename:begin> the title shown while a rename is pending, and the reason when the engine refuses it (test-pinned-rows.mjs plays this block on its own)
/** How long the title the person typed is held while the store still shows the old one, and how long a refusal stays under its row. */
const KB_PINS_HOLD_MS = 30000
const KB_PINS_NOTICE_MS = 9000
const kbPinsHolds = new Map() // bare id → { title, until }
const kbPinsNotices = new Map() // bare id → { text, until }
const kbPinsBare = (id) => String(id).replace(/^session-/, '')
/** The title to draw for a chat: the one just typed while the store has not caught up (released as soon as the store shows it, or when the hold runs out), else the store's. */
const kbPinsHeldTitle = (id, stored, now) => {
  const k = kbPinsBare(id)
  const h = kbPinsHolds.get(k)
  if (h === undefined) return stored
  if (stored === h.title || now >= h.until) { kbPinsHolds.delete(k); return stored }
  return h.title
}
/** The refusal kept for a chat (text), or null once it has been shown long enough. */
const kbPinsNoticeOf = (id, now) => {
  const k = kbPinsBare(id)
  const n = kbPinsNotices.get(k)
  if (n === undefined) return null
  if (now >= n.until) { kbPinsNotices.delete(k); return null }
  return n.text
}
/** A short, plain reason from whatever a refused rename threw: its message on one line, cut to 140 characters; never a stack or an object. */
const kbPinsReason = (e) => {
  const raw = e !== null && e !== undefined && typeof e === 'object' && typeof e.message === 'string' ? e.message : (typeof e === 'string' ? e : '')
  const t = raw.replace(/\s+/g, ' ').trim()
  return t.length > 140 ? t.slice(0, 139) + '…' : t
}
/**
 * One rename. The new title is on screen at once (`emit` redraws); `call(id, title)` is the engine call. A refusal puts the old title back and keeps `say(reason)` under the row
 * until it has been seen. Resolves true when the engine accepted, false when it refused; never throws and never stays silent.
 */
const kbPinsRenameRun = async (id, title, call, emit, say, now, later) => {
  const k = kbPinsBare(id)
  kbPinsNotices.delete(k)
  kbPinsHolds.set(k, { title, until: now() + KB_PINS_HOLD_MS })
  emit()
  try {
    await call(id, title)
    later(emit, KB_PINS_HOLD_MS + 50)
    return true
  } catch (e) {
    kbPinsHolds.delete(k)
    kbPinsNotices.set(k, { text: say(kbPinsReason(e)), until: now() + KB_PINS_NOTICE_MS })
    emit()
    later(emit, KB_PINS_NOTICE_MS + 50)
    return false
  }
}
// <pins-rename:end>
const kbPinsRenameCall = async (id, title) => {
  const sessions = kbPinsCtx !== null ? kbPinsCtx.get('sessions') : undefined
  if (sessions === undefined || sessions === null || typeof sessions.using !== 'function') throw new Error(kbt('kbpin.rename.noservice'))
  const result = await sessions.using(id, { source: 'workspaceOperation' }, (reference) => reference.binding.session.rename(title))
  if (result !== null && typeof result === 'object' && result.ok === false) throw new Error((result.error && result.error.message) || kbt('kbpin.rename.refused'))
}
/** What is said under a row when a rename is refused. */
const kbPinsSayRename = (reason) => (reason === '' ? kbt('kbpin.rename.failed.plain') : kbt('kbpin.rename.failed').replace('{reason}', reason))

let kbPinsEditing = null
/** Inline title editing: Enter confirms, Esc cancels, losing focus confirms. */
const kbPinsRename = (row, id, titre) => {
  const open = row.querySelector('.kbpin_open')
  if (open === null || kbPinsEditing !== null) return
  kbPinsEditing = id
  const input = document.createElement('input')
  input.type = 'text'
  input.className = 'kbpin_edit'
  input.value = titre
  input.setAttribute('aria-label', kbe('Rename'))
  let fini = false
  const finish = (commit) => {
    if (fini === true) return
    fini = true
    const value = input.value.trim()
    kbPinsEditing = null
    input.remove()
    open.style.display = ''
    if (commit === true && value !== '' && value !== titre) {
      kbPinsRenameRun(id, value, kbPinsRenameCall, kbPinsEmit, kbPinsSayRename, () => Date.now(), (fn, ms) => setTimeout(fn, ms))
    }
    kbPinsEmit()
  }
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true) } else if (e.key === 'Escape') { e.preventDefault(); finish(false) }
    e.stopPropagation()
  })
  input.addEventListener('blur', () => finish(true))
  input.addEventListener('click', (e) => e.stopPropagation())
  open.style.display = 'none'
  open.after(input)
  input.focus()
  input.select()
}

/** The "…" menu of a row: same actions as the native menu (unpin,
 *  rename, duplicate, archive). Placed on the body: theme tokens resolve
 *  there, and it is never clipped by the sidebar. */
let kbPinsMenu = null
const kbPinsMenuClose = () => {
  if (kbPinsMenu === null) return
  const m = kbPinsMenu
  kbPinsMenu = null
  m.off()
  m.el.remove()
  if (m.row !== null) m.row.removeAttribute('data-kbpin-menu')
}
const kbPinsMenuOpen = (anchor, row, id, titre) => {
  const reouvre = kbPinsMenu !== null && kbPinsMenu.row === row
  kbPinsMenuClose()
  if (reouvre === true) return
  const el = document.createElement('div')
  el.className = 'kbpin_menu'
  el.setAttribute('role', 'menu')
  const items = [
    { icon: 'pin', label: kbe('Unpin session'), run: () => kbPinsToggle('session', id, false) },
    { icon: 'pencil', label: kbe('Rename'), run: () => setTimeout(() => kbPinsRename(row, id, titre), 0) },
    { icon: 'gitBranch', label: kbe('Fork session'), run: () => kbPinsFork(id) },
    { icon: 'archive', label: kbe('Archive session'), run: () => kbPinsArchive(id) },
  ]
  for (const it of items) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'kbpin_mi'
    b.setAttribute('role', 'menuitem')
    const ico = document.createElement('span')
    ico.className = 'kbpin_mi_ico'
    ico.appendChild(kbPinsIcon(it.icon, 16))
    const lab = document.createElement('span')
    lab.textContent = it.label
    b.appendChild(ico)
    b.appendChild(lab)
    b.addEventListener('click', () => { kbPinsMenuClose(); it.run() })
    el.appendChild(b)
  }
  document.body.appendChild(el)
  const a = anchor.getBoundingClientRect()
  const w = el.offsetWidth
  const h = el.offsetHeight
  let left = Math.min(Math.max(8, a.right - w), window.innerWidth - w - 8)
  let top = a.bottom + 4
  if (top + h > window.innerHeight - 8) top = Math.max(8, a.top - h - 4)
  el.style.left = left + 'px'
  el.style.top = top + 'px'
  const onDown = (e) => { if (el.contains(e.target) !== true && anchor.contains(e.target) !== true) kbPinsMenuClose() }
  const onKey = (e) => {
    const btns = Array.from(el.querySelectorAll('.kbpin_mi'))
    const i = btns.indexOf(document.activeElement)
    if (e.key === 'Escape') { e.preventDefault(); kbPinsMenuClose(); try { anchor.focus() } catch (e2) { /* focus */ } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus() }
  }
  const onFar = () => kbPinsMenuClose()
  document.addEventListener('pointerdown', onDown, true)
  document.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', onFar)
  window.addEventListener('blur', onFar)
  document.addEventListener('scroll', onFar, true)
  row.setAttribute('data-kbpin-menu', 'true')
  kbPinsMenu = {
    el, row,
    off: () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onFar)
      window.removeEventListener('blur', onFar)
      document.removeEventListener('scroll', onFar, true)
    },
  }
  const first = el.querySelector('.kbpin_mi')
  if (first !== null) first.focus()
}

// ── Drag and drop
// Two sources: a row of OUR section (reorder) and a conversation from
// DSH's native tree (pin it at the targeted spot). During `dragover` the
// browser does not let us read `dataTransfer`: so we track the source at
// `dragstart` (document, capture) instead of reading `text/plain`.
let kbPinsDragId = null
let kbPinsNativeDrag = null
const kbPinsDragActive = () => kbPinsDragId !== null || kbPinsNativeDrag !== null

const kbPinsRow = (kind, id, titre) => {
  const row = document.createElement('div')
  row.className = 'kbpin_row'
  row.setAttribute('data-kbpin-kind', kind)
  row.setAttribute('data-kbpin-id', id)
  // On a hand-held phone a long press is the row's menu (below), so the row is not draggable there: a drag would take the press.
  let finger = false
  try { finger = window.matchMedia('(max-width: 600px) and (pointer: coarse), (max-height: 500px) and (pointer: coarse)').matches === true } catch (e) { /* no matchMedia */ }
  row.draggable = !finger
  row.addEventListener('dragstart', (e) => {
    if (kbPinsEditing !== null) { e.preventDefault(); return }
    kbPinsDragId = id
    kbPinsMenuClose()
    if (e.dataTransfer !== null) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id) }
    requestAnimationFrame(() => row.classList.add('kbpin_dragging'))
  })
  row.addEventListener('dragend', () => { kbPinsDragId = null; row.classList.remove('kbpin_dragging'); kbPinsEmit() })
  const open = document.createElement('div')
  open.className = 'kbpin_open'
  open.setAttribute('role', 'button')
  open.tabIndex = 0
  open.textContent = titre
  // The icon rail has no room for a title: a pinned session there is a tile with the title's first letter (the tooltip below carries the title).
  open.setAttribute('data-kbpin-initial', (Array.from(String(titre).trim())[0] || '•').toLocaleUpperCase())
  // The label is the resolved title; the tooltip carries the short id too, so two sessions with the same title stay tellable apart
  // and an unresolved row always has an identifier to go on (A-01).
  open.title = kind === 'session' ? titre + ' · ' + String(id).replace(/^session-/, '').slice(0, 8) : titre
  open.addEventListener('click', () => { kbPinsMenuClose(); if (kind === 'session') kbPinsOpen(id) })
  // As a row of the chats' list: a right click, or a long press on a touch screen, opens the row's menu.
  open.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); kbPinsMenuClose(); kbPinsMenuOpen(open, row, id, titre) })
  open.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && kind === 'session') { e.preventDefault(); kbPinsOpen(id) } })
  open.addEventListener('dblclick', (e) => { e.stopPropagation(); if (kind === 'session') kbPinsRename(row, id, titre) })
  row.appendChild(open)
  const acts = document.createElement('span')
  acts.className = 'kbpin_actions'
  const act = (cls, label, icon, size, fn) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'kbpin_act ' + cls
    b.setAttribute('aria-label', label)
    b.title = label
    b.appendChild(kbPinsIcon(icon, size))
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(b) })
    acts.appendChild(b)
    return b
  }
  const more = act('kbpin_more', kbe('Session actions') + ' · ' + titre, 'more', 16, (b) => kbPinsMenuOpen(b, row, id, titre))
  more.setAttribute('aria-haspopup', 'menu')
  act('kbpin_archive', kbe('Archive session'), 'archive', 14, () => kbPinsArchive(id))
  act('kbpin_unpin', kbe('Unpin session'), 'pin', 14, () => kbPinsToggle(kind, id, false))
  row.appendChild(acts)
  return row
}

/** Where a drop would land: before/after the hovered row, otherwise at the top (header) or at the end. */
const kbPinsDropTarget = (section, e) => {
  const t = e.target
  const row = (t !== null && t.nodeType === 1 && typeof t.closest === 'function') ? t.closest('.kbpin_row') : null
  if (row !== null && section.contains(row) === true) {
    const r = row.getBoundingClientRect()
    return { cible: row.getAttribute('data-kbpin-id'), apres: e.clientY > r.top + r.height / 2, row }
  }
  const head = (t !== null && t.nodeType === 1 && typeof t.closest === 'function') ? t.closest('.kbpin_header') : null
  return { cible: head !== null ? 'top' : 'end', apres: head === null, row: null }
}
const kbPinsClearMarks = (section) => {
  section.removeAttribute('data-kbpin-drop')
  for (const el of Array.from(section.querySelectorAll('[data-kbpin-drop]'))) el.removeAttribute('data-kbpin-drop')
}
const kbPinsMarks = (section, tgt) => {
  kbPinsClearMarks(section)
  const rows = Array.from(section.querySelectorAll('.kbpin_row'))
  if (tgt.row !== null) tgt.row.setAttribute('data-kbpin-drop', tgt.apres === true ? 'after' : 'before')
  else if (rows.length === 0) section.setAttribute('data-kbpin-drop', 'empty')
  else if (tgt.cible === 'top') rows[0].setAttribute('data-kbpin-drop', 'before')
  else rows[rows.length - 1].setAttribute('data-kbpin-drop', 'after')
}
/** Wires the drop onto a section. `stopPropagation`: without it the native tree's
 *  React handlers would see a drop that is not meant for them. */
const kbPinsWireDrop = (section) => {
  section.addEventListener('dragover', (e) => {
    if (kbPinsDragActive() !== true) return
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer !== null) e.dataTransfer.dropEffect = 'move'
    kbPinsMarks(section, kbPinsDropTarget(section, e))
  })
  section.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null || section.contains(e.relatedTarget) !== true) kbPinsClearMarks(section)
  })
  section.addEventListener('drop', (e) => {
    if (kbPinsDragActive() !== true) return
    e.preventDefault()
    e.stopPropagation()
    const id = kbPinsDragId !== null ? kbPinsDragId : kbPinsNativeDrag
    const tgt = kbPinsDropTarget(section, e)
    kbPinsClearMarks(section)
    kbPinsDragId = null
    kbPinsNativeDrag = null
    kbPinsDropSession(id, tgt.cible, tgt.apres)
    kbPinsEmit()
  })
}

/** What the section displays, titles resolved: used for rendering AND for its signature.
 *  Rebuilding an identical DOM on every mutation made clicks get lost
 *  (mousedown and mouseup landed on two different nodes). */
const kbPinsModel = () => {
  const { items, byId, archived } = kbPinsSnapshots()
  const bare = (id) => id.replace(/^session-/, '')
  const archivees = new Set(archived.map(bare))
  const wsById = new Map(items.map((it) => [it.workspaceId, it]))
  const sessionTitle = (sid) => {
    // 1) le store (clé UUID nu ou préfixé — mesuré : les deux formes coexistent)
    const s = byId[sid] !== undefined ? byId[sid] : byId[sid.replace(/^session-/, '')]
    if (s !== null && s !== undefined && typeof s.displayTitle === 'string' && s.displayTitle !== '' && s.displayTitle !== s.id) return s.displayTitle
    if (s !== null && s !== undefined && typeof s.title === 'string' && s.title !== '') return s.title
    // 2) le DOM : la rangée de la session dans l'arbre porte le titre affiché
    // (le snapshot est PARTIEL — 13 entrées mesurées — les sessions d'autres
    // workspaces ou archivées n'y sont pas, mais leur rangée existe dans l'arbre)
    try {
      const row = document.querySelector('[data-row-key="session:' + sid.replace(/^session-/, '') + '"], [data-row-key="session:' + sid + '"]')
      const titre = row !== null ? (row.querySelector('[class*="title"]') || row.querySelector('span')) : null
      if (titre !== null && (titre.textContent || '').trim() !== '') return titre.textContent.trim()
    } catch (e) { /* DOM indisponible */ }
    // Last resort: the short id, WITHOUT the technical « session- » prefix (A-01: the section showed « session-… » five times in a
    // row). `bare` is the same normalisation the rest of the section uses, so the label matches the id in the DOM.
    return bare(sid).slice(0, 8) + '…'
  }
  const wsDe = (sid) => {
    const cle = byId[sid] !== undefined ? sid : sid.replace(/^session-/, '')
    for (const it of items) {
      if (Array.isArray(it.sessionIds) === true && it.sessionIds.includes(sid) === true) return it
    }
    // les items référencent peut-être aussi l'UUID nu
    for (const it of items) {
      if (Array.isArray(it.sessionIds) === true && it.sessionIds.includes(cle) === true) return it
    }
    return null
  }
  // pinned folders first (their pinned sessions inside), then pinned sessions
  // outside a pinned folder
  const groups = []
  const byWid = new Map()
  for (const wid of kbPinsState.workspaces) {
    const it = wsById.get(wid)
    const group = { title: (it !== null && it !== undefined && typeof it.title === 'string' && it.title !== '') ? it.title : wid.slice(0, 8) + '…', rows: [] }
    byWid.set(wid, group)
    groups.push(group)
  }
  let libres = null
  for (const sid of kbPinsState.sessions) {
    if (archivees.has(bare(sid)) === true) continue // archived: the row leaves the section
    const it = wsDe(sid)
    let group = (it !== null && byWid.has(it.workspaceId) === true) ? byWid.get(it.workspaceId) : null
    if (group === null) {
      if (libres === null) { libres = { title: null, rows: [] }; groups.push(libres) }
      group = libres
    }
    group.rows.push({ id: sid, titre: kbPinsHeldTitle(sid, sessionTitle(sid), Date.now()), notice: kbPinsNoticeOf(sid, Date.now()) })
  }
  return groups
}

