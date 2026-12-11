// The flow canvas of an AI Agent Team, Node-RED-like: Start, one node per stage, a decision node (« If ») where stages branch on a condition,
// a loop node after a stage that repeats (« done » goes on, « again » goes back), End; wires from output ports to input ports.
// Plain SVG and DOM, nothing downloaded: served by the host at /kybernos-technique/team-flow.js and imported by the core plugin's client
// (KbTeamFlow) only when a Workflow page opens. The graph, the layout and the edits are the pure team-flow-model.mjs (tested in Node).
//
//   const api = mount(el, props); api.update(props); api.destroy()
//   props: { stages, trigger, roles: [{ id, model }], t(en, fr), selected, onSelect(id|null), onChange(stages)|null (null = read only) }
import {
  buildFlow, layoutFlow, portIn, portOut, wirePath, normStages, isElse, addDecision, addBranch, makeLoop, unLoop, connect, disconnect, lintFlow,
  START, END, ifId, loopId,
} from './team-flow-model.mjs'

const NS = 'http://www.w3.org/2000/svg'
const K_MIN = 0.4
const K_MAX = 1.6
const VIEW_MAX_H = { LR: 560, TB: 900 }
const DIR_KEY = 'kybernos.teamflow.dir'
// Left to right (Node-RED's way) while it reads at 80 % or more; else top to bottom, which a long team or a phone reads without panning.
const LR_MIN_K = 0.8

// 24-px line icons (the shapes of the icon set the app uses: play, bot, split, repeat, flag, users).
const ICONS = {
  start: 'M7 4v16l13-8z',
  agent: 'M12 8V4H8 M5 8h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z M2 13h2 M20 13h2 M9 12v2 M15 12v2',
  many: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  refute: 'M8 3 4 7l4 4 M4 7h16 M16 21l4-4-4-4 M20 17H4',
  if: 'M16 3h5v5 M8 3H3v5 M12 22v-8.3a4 4 0 0 0-1.2-2.8L3 3 M15 9l6-6',
  loop: 'm17 2 4 4-4 4 M3 11v-1a4 4 0 0 1 4-4h14 M7 22l-4-4 4-4 M21 13v1a4 4 0 0 1-4 4H3',
  end: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z M4 22v-7',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  fit: 'M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7',
  lr: 'M5 12h14 M13 6l6 6-6 6',
  tb: 'M12 5v14 M6 13l6 6 6-6',
}

const el = (tag, attrs, kids) => {
  const e = document.createElement(tag)
  for (const k of Object.keys(attrs || {})) {
    const v = attrs[k]
    if (v === null || v === undefined || v === false) continue
    if (k === 'text') e.textContent = String(v)
    else if (k.indexOf('on') === 0 && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v)
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of (kids || [])) if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c)
  return e
}
const sv = (tag, attrs, kids) => {
  const e = document.createElementNS(NS, tag)
  for (const k of Object.keys(attrs || {})) {
    const v = attrs[k]
    if (v === null || v === undefined || v === false) continue
    if (k === 'text') e.textContent = String(v)
    else e.setAttribute(k, String(v))
  }
  for (const c of (kids || [])) if (c) e.appendChild(c)
  return e
}
const icon = (name, size) => {
  const s = sv('svg', { viewBox: '0 0 24 24', width: size || 14, height: size || 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })
  s.appendChild(sv('path', { d: ICONS[name] || ICONS.agent }))
  return s
}
// SVG text has no ellipsis: a label is cut to what its box holds (about 6.6 px per character at 12.5 px), the full text goes in a <title>.
const fit = (text, px, per) => {
  const s = String(text === null || text === undefined ? '' : text)
  const n = Math.max(3, Math.floor(px / (per || 6.6)))
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

export function mount (root, first) {
  let props = first
  let pref = 'auto'
  try { const v = localStorage.getItem(DIR_KEY); if (v === 'LR' || v === 'TB') pref = v } catch (e) { /* no storage: automatic */ }
  const state = { k: null, fitMode: true, tx: 0, ty: 0, sel: null, dir: 'LR', vw: 0, drag: null, wire: null }
  const host = el('div', { class: 'kbtf', 'data-kb': 'team-flow-canvas' })
  root.appendChild(host)
  const T = (en, fr) => (typeof props.t === 'function' ? props.t(en, fr) : en)
  const editable = () => typeof props.onChange === 'function'
  const stages = () => normStages(props.stages)
  const change = (next, select) => {
    if (!editable()) return
    props.onChange(next)
    if (typeof select === 'string' && typeof props.onSelect === 'function') props.onSelect(select)
  }
  const word = (w) => {
    if (w === 'done') return T('done', 'fini')
    if (w === 'again') return T('again', 'encore')
    if (isElse(w)) return T('else', 'sinon')
    return w
  }
  const triggerWord = (tr) => ({
    manual: T('Manual', 'Manuel'), conversation: T('Conversation', 'Conversation'), inbound: T('Message in', 'Message reçu'), scheduled: T('Scheduled', 'Planifié'),
  })[tr] || T('Start', 'Début')

  // ── The frame: toolbar, view, inspector, warnings
  const bar = el('div', { class: 'kbtf-bar' })
  const view = el('div', { class: 'kbtf-view', tabindex: '-1' })
  const svg = sv('svg', { class: 'kbtf-svg', role: 'img' })
  const defs = sv('defs')
  defs.appendChild(sv('marker', { id: 'kbtf-arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, [sv('path', { d: 'M0 0 L10 5 L0 10 z', class: 'kbtf-arrhead' })]))
  svg.appendChild(defs)
  const world = sv('g', { class: 'kbtf-world' })
  svg.appendChild(world)
  view.appendChild(svg)
  const hint = el('div', { class: 'kbtf-hint' })
  const insp = el('div', { class: 'kbtf-insp' })
  const lint = el('div', { class: 'kbtf-lint' })
  host.appendChild(bar)
  host.appendChild(view)
  host.appendChild(hint)
  host.appendChild(insp)
  host.appendChild(lint)

  let graph = null
  let lay = null

  const applyTransform = () => {
    world.setAttribute('transform', 'translate(' + Math.round(state.tx) + ' ' + Math.round(state.ty) + ') scale(' + state.k + ')')
    const z = bar.querySelector('.kbtf-zv')
    if (z) z.textContent = String(Math.round(state.k * 100)) + '%'
  }
  const clampPan = () => {
    const vw = view.clientWidth
    const vh = view.clientHeight
    const w = lay.W * state.k
    const h = lay.H * state.k
    state.tx = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, state.tx))
    state.ty = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, state.ty))
  }
  // Fit to the width, never smaller than readable (0.72) in the wide layout: a long team is then panned, not shrunk to dots.
  const fitK = (all) => {
    const vw = Math.max(1, view.clientWidth || state.vw)
    const byW = (vw - 12) / lay.W
    if (all === true) return Math.max(K_MIN, Math.min(1, byW, (VIEW_MAX_H[state.dir] - 12) / lay.H))
    return state.dir === 'TB' ? Math.max(K_MIN, Math.min(1, byW)) : Math.max(LR_MIN_K, Math.min(1, byW))
  }

  // ── Toolbar
  const btn = (label, ic, kb, onClick, opts) => {
    const b = el('button', { type: 'button', class: 'kbtf-btn' + ((opts && opts.cls) || ''), 'data-kb': kb, title: (opts && opts.title) || label, 'aria-label': label, disabled: opts && opts.disabled, onClick: onClick })
    if (ic) b.appendChild(icon(ic, 14))
    if (opts && opts.iconOnly) return b
    b.appendChild(el('span', { text: label }))
    return b
  }
  const zoomBy = (f) => {
    const vw = view.clientWidth
    const vh = view.clientHeight
    const k2 = Math.max(K_MIN, Math.min(K_MAX, Math.round(state.k * f * 100) / 100))
    const cx = vw / 2
    const cy = vh / 2
    state.tx = cx - (cx - state.tx) * (k2 / state.k)
    state.ty = cy - (cy - state.ty) * (k2 / state.k)
    state.k = k2
    state.fitMode = false
    sizeView()
    clampPan()
    applyTransform()
  }
  const drawBar = () => {
    bar.textContent = ''
    const sel = selectedStage()
    if (editable()) {
      const roleId = (Array.isArray(props.roles) && props.roles[0] && props.roles[0].id) || (sel !== null ? sel.roles[0] : '')
      bar.appendChild(btn(T('Decision', 'Décision'), 'if', 'team-flow-add-if', () => {
        const st = stages()
        const after = sel !== null ? sel.id : (st.length > 0 ? st[st.length - 1].id : null)
        const r = addDecision(st, after, roleId, { condition: T('condition', 'condition') })
        change(r.stages, r.select)
      }, { title: T('Add an if / else after the selected step (or the last one)', 'Ajouter un si / sinon après l’étape choisie (ou la dernière)') }))
      const looping = sel !== null && sel.mode === 'untilConverged'
      bar.appendChild(btn(looping ? T('Stop the loop', 'Arrêter la boucle') : T('Loop', 'Boucle'), 'loop', 'team-flow-add-loop', () => {
        if (sel === null) return
        change(looping ? unLoop(stages(), sel.id) : makeLoop(stages(), sel.id, T('approved', 'validé'), 3), sel.id)
      }, { disabled: sel === null, title: sel === null ? T('Select a step first', 'Choisis d’abord une étape') : T('Repeat the selected step until a condition is met', 'Répéter l’étape choisie jusqu’à une condition') }))
    }
    bar.appendChild(el('span', { class: 'kbtf-legend' }, [
      el('i', { class: 'kbtf-lg kbtf-lg-agent' }), T('step', 'étape'),
      el('i', { class: 'kbtf-lg kbtf-lg-if' }), T('decision', 'décision'),
      el('i', { class: 'kbtf-lg kbtf-lg-loop' }), T('loop', 'boucle'),
    ]))
    bar.appendChild(el('span', { class: 'kbtf-sp' }))
    const other = state.dir === 'LR' ? 'TB' : 'LR'
    bar.appendChild(btn(other === 'TB' ? T('Top to bottom', 'De haut en bas') : T('Left to right', 'De gauche à droite'), other === 'TB' ? 'tb' : 'lr', 'team-flow-dir', () => {
      pref = other
      try { localStorage.setItem(DIR_KEY, other) } catch (e) { /* kept for this page */ }
      state.fitMode = true
      render()
    }, { iconOnly: true }))
    bar.appendChild(btn(T('Zoom out', 'Dézoomer'), 'minus', 'team-flow-zoom-out', () => zoomBy(1 / 1.15), { iconOnly: true }))
    bar.appendChild(el('span', { class: 'kbtf-zv', 'aria-live': 'polite' }))
    bar.appendChild(btn(T('Zoom in', 'Zoomer'), 'plus', 'team-flow-zoom-in', () => zoomBy(1.15), { iconOnly: true }))
    bar.appendChild(btn(T('Fit', 'Ajuster'), 'fit', 'team-flow-fit', () => { state.k = fitK(true); state.fitMode = false; sizeView(); clampPan(); applyTransform() }, { title: T('Show the whole flow', 'Voir tout le flux') }))
  }

  const selectedStage = () => {
    const id = typeof props.selected === 'string' ? props.selected : null
    if (id === null) return null
    return stages().find((s) => s.id === id) || null
  }

  // ── Drawing
  const roleModel = (rid) => {
    const r = (Array.isArray(props.roles) ? props.roles : []).find((x) => x && x.id === rid)
    return r && typeof r.model === 'string' ? r.model : ''
  }
  const drawNode = (nd) => {
    const p = lay.pos[nd.id]
    const s = nd.stage || null
    let kind = nd.kind
    let ic = nd.kind
    let title = ''
    let sub = ''
    let badge = ''
    if (nd.kind === 'start') { title = triggerWord(nd.label); sub = '' }
    else if (nd.kind === 'end') { title = T('End', 'Fin') }
    else if (nd.kind === 'agent') {
      title = nd.label
      const model = s.roles.length === 1 ? roleModel(s.roles[0]) : ''
      sub = s.roles.join(', ') + (model !== '' ? ' · ' + model : '')
      if (s.roles.length > 1) ic = 'many'
      if (s.adversarial) { ic = 'refute'; kind = 'agent adv'; badge = T('refutes', 'réfute') }
      else if (s.mode === 'forEach') { kind = 'agent each'; badge = T('per item', 'par élément') }
      if (s.mode === 'untilConverged') kind += ' looped'
    } else if (nd.kind === 'if') {
      title = T('If', 'Si')
      sub = (nd.outs.length === 1 ? T('1 branch', '1 branche') : T('{n} branches', '{n} branches')).replace('{n}', String(nd.outs.length))
    } else if (nd.kind === 'loop') {
      title = nd.label !== '' ? T('Until {c}', 'Jusqu’à {c}').replace('{c}', nd.label) : T('Until agreement', 'Jusqu’à accord')
      sub = T('at most {n} rounds', '{n} tours au plus').replace('{n}', String(nd.sub || '?'))
    }
    const selId = nd.kind === 'agent' ? (props.selected === nd.id) : (state.sel !== null && state.sel.id === nd.id)
    const g = sv('g', { class: 'kbtf-node kbtf-' + kind + (selId ? ' sel' : ''), transform: 'translate(' + p.x + ' ' + p.y + ')', 'data-node': nd.id, 'data-kind': nd.kind, tabindex: nd.kind === 'start' || nd.kind === 'end' ? null : 0, role: nd.kind === 'start' || nd.kind === 'end' ? null : 'button', 'aria-label': title + (sub ? ', ' + sub : '') })
    const pill = nd.kind === 'start' || nd.kind === 'end'
    g.appendChild(sv('rect', { class: 'kbtf-body', width: p.w, height: p.h, rx: pill ? p.h / 2 : 8 }))
    const icW = pill ? 0 : 30
    if (!pill) {
      g.appendChild(sv('path', { class: 'kbtf-icbox', d: 'M8 0 H' + icW + ' V' + p.h + ' H8 A8 8 0 0 1 0 ' + (p.h - 8) + ' V8 A8 8 0 0 1 8 0 Z' }))
      g.appendChild(sv('line', { class: 'kbtf-icsep', x1: icW, y1: 0, x2: icW, y2: p.h }))
    }
    const ig = sv('g', { class: 'kbtf-ic', transform: 'translate(' + (pill ? 14 : 8) + ' ' + (p.h / 2 - 7) + ')' })
    ig.appendChild(icon(ic, 14))
    g.appendChild(ig)
    const tx = pill ? 36 : icW + 10
    const room = p.w - tx - (badge !== '' ? 8 : 10)
    if (sub !== '') {
      g.appendChild(sv('text', { class: 'kbtf-t', x: tx, y: p.h / 2 - 4, text: fit(title, room, 7.2) }))
      g.appendChild(sv('text', { class: 'kbtf-s', x: tx, y: p.h / 2 + 12, text: fit(sub, room - (badge !== '' ? 64 : 0), 6.1) }))
    } else {
      g.appendChild(sv('text', { class: 'kbtf-t', x: tx, y: p.h / 2 + 4.5, text: fit(title, room, 7.2) }))
    }
    if (badge !== '') {
      const bw = Math.round(badge.length * 6 + 12)
      g.appendChild(sv('rect', { class: 'kbtf-badge', x: p.w - bw - 8, y: p.h - 20, width: bw, height: 15, rx: 7.5 }))
      g.appendChild(sv('text', { class: 'kbtf-badget', x: p.w - bw / 2 - 8, y: p.h - 9, 'text-anchor': 'middle', text: badge }))
    }
    g.appendChild(sv('title', { text: title + (sub !== '' ? ' — ' + sub : '') }))
    // Ports: one input (not on Start), one output per branch / per loop exit (none on End). Node-RED's small rounded squares.
    if (nd.kind !== 'start') {
      const a = portIn({ x: 0, y: 0, w: p.w, h: p.h }, lay.dir)
      g.appendChild(sv('rect', { class: 'kbtf-port in', x: a.x - 5, y: a.y - 5, width: 10, height: 10, rx: 3, 'data-port-in': nd.id }))
    }
    nd.outs.forEach((o, i) => {
      const b = portOut(nd, { x: 0, y: 0, w: p.w, h: p.h }, i, lay.dir)
      g.appendChild(sv('rect', { class: 'kbtf-port out' + (nd.kind === 'loop' && i === 1 ? ' again' : '') + (editable() ? ' live' : ''), x: b.x - 5, y: b.y - 5, width: 10, height: 10, rx: 3, 'data-port-out': nd.id, 'data-port': i }))
    })
    return g
  }
  const labelAt = (x, y, text, cls, wireId) => {
    const t = fit(text, 150, 6.4)
    const w = Math.round(t.length * 6.4 + 14)
    const g = sv('g', { class: 'kbtf-wl ' + (cls || ''), transform: 'translate(' + Math.round(x - w / 2) + ' ' + Math.round(y - 9) + ')', 'data-wire': wireId })
    g.appendChild(sv('rect', { width: w, height: 18, rx: 9 }))
    g.appendChild(sv('text', { x: w / 2, y: 12.5, 'text-anchor': 'middle', text: t }))
    if (t !== text) g.appendChild(sv('title', { text: text }))
    return g
  }
  const draw = () => {
    graph = buildFlow({ stages: props.stages, trigger: props.trigger })
    const vw = view.clientWidth || state.vw || 800
    if (pref !== 'auto') state.dir = pref
    else if (vw < 560) state.dir = 'TB'
    else state.dir = (vw - 12) / layoutFlow(graph, 'LR').W >= LR_MIN_K ? 'LR' : 'TB'
    lay = layoutFlow(graph, state.dir)
    host.setAttribute('data-dir', state.dir)
    world.textContent = ''
    const byId = {}
    for (const nd of graph.nodes) byId[nd.id] = nd
    const gW = sv('g', { class: 'kbtf-wires' })
    const gL = sv('g', { class: 'kbtf-labels' })
    let lane = 0
    for (const w of graph.wires) {
      const a = portOut(byId[w.from], lay.pos[w.from], w.port, lay.dir)
      const b = portIn(lay.pos[w.to], lay.dir)
      const d = wirePath(a, b, lay.dir, w.back, w.back ? lane : 0, lay.backBase)
      const sel = state.sel !== null && state.sel.kind === 'wire' && state.sel.id === w.id
      const cls = 'kbtf-wire' + (w.back ? ' back' : '') + (byId[w.from].kind === 'if' ? ' branch' : '') + (sel ? ' sel' : '')
      gW.appendChild(sv('path', { class: 'kbtf-hit', d: d, 'data-wire': w.id }))
      gW.appendChild(sv('path', { class: cls, d: d, 'marker-end': w.back ? 'url(#kbtf-arr)' : null, 'data-wire-line': w.id }))
      if (w.label !== '') {
        let x
        let y
        if (w.back) {
          if (lay.dir === 'TB') { x = lay.backBase + 14 + 16 * lane; y = (a.y + b.y) / 2 } else { x = (a.x + b.x) / 2; y = lay.backBase + 14 + 16 * lane }
        } else if (byId[w.from].kind === 'if') {
          // A branch's label sits on its wire, a third of the way, so two branches never share one spot.
          x = a.x + (b.x - a.x) * 0.45
          y = a.y + (b.y - a.y) * 0.45
        } else { x = (a.x + b.x) / 2; y = (a.y + b.y) / 2 }
        gL.appendChild(labelAt(x, y, word(w.label), (w.back ? 'back' : '') + (byId[w.from].kind === 'if' ? ' branch' + (isElse(w.label) ? ' else' : '') : '') + (sel ? ' sel' : ''), w.id))
      }
      if (w.back) lane += 1
    }
    world.appendChild(gW)
    const gN = sv('g', { class: 'kbtf-nodes' })
    for (const nd of graph.nodes) gN.appendChild(drawNode(nd))
    world.appendChild(gN)
    world.appendChild(gL)
    const tmp = sv('path', { class: 'kbtf-wire temp', d: '' })
    world.appendChild(tmp)
    svg.setAttribute('aria-label', T('Flow of the team: {n} steps', 'Flux de l’équipe : {n} étapes').replace('{n}', String(stages().length)))
    if (state.fitMode || state.k === null) state.k = fitK(false)
    sizeView()
    clampPan()
    applyTransform()
    const wide = lay.W * state.k > view.clientWidth + 2 || lay.H * state.k > view.clientHeight + 2
    hint.textContent = [wide ? T('Drag the background to move around, Ctrl + wheel to zoom.', 'Glisse le fond pour te déplacer, Ctrl + molette pour zoomer.') : '', editable() ? T('Drag from a port onto a step to link them; click a wire to remove it.', 'Tire depuis un port jusqu’à une étape pour les relier ; clique un fil pour le retirer.') : ''].filter((x) => x !== '').join(' ')
  }
  const sizeView = () => {
    const h = Math.max(160, Math.min(VIEW_MAX_H[state.dir], Math.round(lay.H * state.k) + 8))
    view.style.height = h + 'px'
    svg.setAttribute('width', '100%')
    svg.setAttribute('height', String(h))
  }

  // ── The inspector: the flow keys of what is selected (the step form above keeps roles, mode, inputs)
  const field = (label, input, help) => el('label', { class: 'kbtf-f' }, [el('span', { class: 'kbtf-fk', text: label }), input, help ? el('span', { class: 'kbtf-fh', text: help }) : null])
  const textIn = (value, kb, placeholder, onCommit) => {
    const i = el('input', { class: 'kbtf-in', type: 'text', value: value, 'data-kb': kb, placeholder: placeholder, maxlength: 80 })
    i.value = value
    const go = () => { if (i.value.trim() !== value) onCommit(i.value) }
    i.addEventListener('change', go)
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go() } })
    return i
  }
  const loopFields = (s) => {
    const st = stages()
    const idx = st.findIndex((x) => x.id === s.id)
    const sel = el('select', { class: 'kbtf-in', 'data-kb': 'team-flow-loopback' })
    st.slice(0, idx + 1).forEach((x) => { const o = el('option', { value: x.id === s.id ? '' : x.id, text: x.id === s.id ? T('itself ({id})', 'elle-même ({id})').replace('{id}', x.id) : x.id }); if ((s.loopBack || '') === (x.id === s.id ? '' : x.id)) o.selected = true; sel.appendChild(o) })
    sel.addEventListener('change', () => change(st.map((x) => (x.id === s.id ? Object.assign({}, x, { loopBack: sel.value }) : x)), s.id))
    const num = el('input', { class: 'kbtf-in kbtf-num', type: 'number', min: 1, max: 50, value: String(s.maxRounds || 3), 'data-kb': 'team-flow-rounds' })
    num.addEventListener('change', () => { const n = parseInt(num.value, 10); if (Number.isFinite(n)) change(st.map((x) => (x.id === s.id ? Object.assign({}, x, { maxRounds: Math.max(1, Math.min(50, n)) }) : x)), s.id) })
    return [
      field(T('Repeat until', 'Répéter jusqu’à'), textIn(s.until, 'team-flow-until', T('e.g. the reviewer approves', 'ex. le relecteur valide'), (v) => change(st.map((x) => (x.id === s.id ? Object.assign({}, x, { until: v.trim() }) : x)), s.id)), T('Judged by this step’s own check, not by the one that produces.', 'Jugé par le contrôle de cette étape, pas par celle qui produit.')),
      el('div', { class: 'kbtf-row' }, [field(T('At most', 'Au plus'), num, T('rounds', 'tours')), field(T('Each new round starts from', 'Chaque tour recommence à'), sel)]),
    ]
  }
  const drawInsp = () => {
    if (insp.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return
    insp.textContent = ''
    if (!editable()) { insp.hidden = true; return }
    const s = selectedStage()
    const st = stages()
    let body = []
    let head = ''
    if (state.sel !== null && state.sel.kind === 'if') {
      const nd = graph.nodes.find((n) => n.id === state.sel.id)
      if (nd !== undefined) {
        head = T('Decision', 'Décision') + (nd.inputs.length > 0 ? ' — ' + T('after {s}', 'après {s}').replace('{s}', nd.inputs.join(', ')) : '')
        body = nd.branches.map((b) => {
          const bs = st.find((x) => x.id === b)
          return el('div', { class: 'kbtf-br' }, [
            el('span', { class: 'kbtf-brk', text: isElse(bs.when) ? T('else →', 'sinon →') : T('if', 'si') }),
            isElse(bs.when) ? el('span', { class: 'kbtf-fh', text: T('when no other branch matches', 'quand aucune autre branche ne correspond') }) : textIn(bs.when, 'team-flow-branch-when', T('condition', 'condition'), (v) => change(st.map((x) => (x.id === b ? Object.assign({}, x, { when: v.trim() === '' ? 'condition' : v.trim() }) : x)))),
            el('span', { class: 'kbtf-brto', text: '→ ' + b }),
          ])
        })
        body.push(el('div', { class: 'kbtf-acts' }, [
          btn(T('Add a branch', 'Ajouter une branche'), 'plus', 'team-flow-add-branch', () => { const r = addBranch(st, nd.branches[0], (props.roles && props.roles[0] && props.roles[0].id) || '', T('condition', 'condition')); state.sel = null; change(r.stages, r.select) }),
          nd.branches.every((b) => !isElse(st.find((x) => x.id === b).when)) ? btn(T('Add an else', 'Ajouter un sinon'), 'plus', 'team-flow-add-else', () => { const r = addBranch(st, nd.branches[0], '', 'else'); state.sel = null; change(r.stages, r.select) }) : null,
        ]))
      }
    } else if (state.sel !== null && state.sel.kind === 'loop') {
      const ls = st.find((x) => loopId(x.id) === state.sel.id)
      if (ls !== undefined) {
        head = T('Loop of “{id}”', 'Boucle de « {id} »').replace('{id}', ls.id)
        body = loopFields(ls).concat([el('div', { class: 'kbtf-acts' }, [btn(T('Stop the loop', 'Arrêter la boucle'), 'minus', 'team-flow-unloop', () => { state.sel = null; change(unLoop(st, ls.id), ls.id) })])])
      }
    } else if (state.sel !== null && state.sel.kind === 'wire') {
      const w = graph.wires.find((x) => x.id === state.sel.id)
      if (w !== undefined) {
        const name = (id) => (id === START ? T('Start', 'Début') : (id === END ? T('End', 'Fin') : (id.indexOf('@if:') === 0 ? T('the decision', 'la décision') : (id.indexOf('@loop:') === 0 ? T('the loop of {id}', 'la boucle de {id}').replace('{id}', id.slice(6)) : id))))
        head = T('Link from {a} to {b}', 'Lien de {a} vers {b}').replace('{a}', name(w.from)).replace('{b}', name(w.to))
        const can = w.link !== null && (w.link.when === true || w.link.from !== null)
        body = [el('div', { class: 'kbtf-acts' }, [
          can ? btn(w.link.when === true ? T('Remove the condition', 'Retirer la condition') : T('Remove this link', 'Retirer ce lien'), 'minus', 'team-flow-unlink', () => { state.sel = null; change(disconnect(st, w.link), w.to) }) : el('span', { class: 'kbtf-fh', text: w.back ? T('This is the way back of a loop: change it on the loop.', 'C’est le retour d’une boucle : change-le sur la boucle.') : T('This link is drawn from the steps’ order; change what the next step receives.', 'Ce lien vient de l’ordre des étapes ; change ce que reçoit l’étape suivante.') }),
        ])]
      }
    } else if (s !== null) {
      head = T('Flow of “{id}”', 'Flux de « {id} »').replace('{id}', s.id)
      body = [field(T('Runs only if', 'S’exécute seulement si'), textIn(s.when, 'team-flow-when', T('always — e.g. the request is urgent, or “else”', 'toujours — ex. la demande est urgente, ou « sinon »'), (v) => change(st.map((x) => (x.id === s.id ? Object.assign({}, x, { when: v.trim() }) : x)), s.id)), T('Steps that receive from the same step and have a condition share one decision.', 'Les étapes qui reçoivent de la même étape et ont une condition partagent une décision.'))]
      if (s.mode === 'untilConverged') body = body.concat(loopFields(s))
    }
    if (head === '') {
      insp.hidden = false
      insp.appendChild(el('p', { class: 'kbtf-fh', text: T('Click a step, a decision, a loop or a wire to change the flow.', 'Clique une étape, une décision, une boucle ou un fil pour changer le flux.') }))
      return
    }
    insp.hidden = false
    insp.appendChild(el('div', { class: 'kbtf-ih' }, [el('strong', { text: head })]))
    for (const b of body) insp.appendChild(b)
  }
  const drawLint = () => {
    lint.textContent = ''
    const out = lintFlow(props.stages, T)
    lint.hidden = out.length === 0
    for (const x of out) lint.appendChild(el('div', { class: 'kbtf-warn', text: x }))
  }
  const render = () => { draw(); drawBar(); applyTransform(); drawInsp(); drawLint() }

  // ── Pointer: select, pan, rewire
  const toWorld = (e) => {
    const r = svg.getBoundingClientRect()
    return { x: (e.clientX - r.left - state.tx) / state.k, y: (e.clientY - r.top - state.ty) / state.k }
  }
  const nodeAt = (e) => {
    const t = document.elementFromPoint(e.clientX, e.clientY)
    const g = t && t.closest ? t.closest('[data-node]') : null
    return g ? g.getAttribute('data-node') : null
  }
  const fromOfPort = (nodeId, port) => {
    const nd = graph.nodes.find((n) => n.id === nodeId)
    if (nd === undefined) return null
    if (nd.kind === 'start') return { kind: 'start' }
    if (nd.kind === 'agent') return nd.stage.mode === 'untilConverged' ? null : { kind: 'stage', id: nd.id }
    if (nd.kind === 'loop') return port === 0 ? { kind: 'stage', id: nd.stage.id } : null
    if (nd.kind === 'if') return { kind: 'if', inputs: nd.inputs, when: nd.outs[port] ? nd.outs[port].label : '' }
    return null
  }
  const onDown = (e) => {
    if (e.button !== undefined && e.button > 0) return
    const port = e.target && e.target.getAttribute ? e.target.getAttribute('data-port-out') : null
    if (port !== null && editable()) {
      const from = fromOfPort(port, parseInt(e.target.getAttribute('data-port'), 10))
      if (from !== null) {
        const nd = graph.nodes.find((n) => n.id === port)
        const a = portOut(nd, lay.pos[port], parseInt(e.target.getAttribute('data-port'), 10), lay.dir)
        state.wire = { from: from, a: a, pid: e.pointerId }
        try { view.setPointerCapture(e.pointerId) } catch (er) { /* no capture */ }
        e.preventDefault()
        return
      }
    }
    state.drag = { sx: e.clientX, sy: e.clientY, tx: state.tx, ty: state.ty, moved: false, pid: e.pointerId, target: e.target }
  }
  const onMove = (e) => {
    if (state.wire !== null) {
      const p = toWorld(e)
      const tmp = world.querySelector('.kbtf-wire.temp')
      if (tmp) tmp.setAttribute('d', wirePath(state.wire.a, p, lay.dir, false, 0, 0))
      const over = nodeAt(e)
      world.querySelectorAll('.kbtf-node.drop').forEach((n) => n.classList.remove('drop'))
      if (over !== null && graph.nodes.some((n) => n.id === over && n.kind === 'agent')) { const g = world.querySelector('[data-node="' + over.replace(/"/g, '') + '"]'); if (g) g.classList.add('drop') }
      return
    }
    const d = state.drag
    if (d === null) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved) { d.moved = true; try { view.setPointerCapture(d.pid) } catch (er) { /* no capture */ } view.classList.add('panning') }
    state.tx = d.tx + dx
    state.ty = d.ty + dy
    clampPan()
    applyTransform()
  }
  const onUp = (e) => {
    if (state.wire !== null) {
      const over = nodeAt(e)
      const from = state.wire.from
      state.wire = null
      const tmp = world.querySelector('.kbtf-wire.temp')
      if (tmp) tmp.setAttribute('d', '')
      world.querySelectorAll('.kbtf-node.drop').forEach((n) => n.classList.remove('drop'))
      if (over !== null && graph.nodes.some((n) => n.id === over && n.kind === 'agent')) change(connect(stages(), from, over), over)
      return
    }
    const d = state.drag
    state.drag = null
    view.classList.remove('panning')
    if (d === null || d.moved) return
    click(d.target)
  }
  const click = (target) => {
    const g = target && target.closest ? target.closest('[data-node]') : null
    const w = target && target.closest ? target.closest('[data-wire]') : null
    if (g !== null) {
      const id = g.getAttribute('data-node')
      const kind = g.getAttribute('data-kind')
      if (kind === 'agent') { state.sel = null; if (typeof props.onSelect === 'function') props.onSelect(props.selected === id ? null : id); render(); return }
      if (kind === 'if' || kind === 'loop') { state.sel = (state.sel !== null && state.sel.id === id) ? null : { kind: kind, id: id }; if (typeof props.onSelect === 'function' && props.selected) props.onSelect(null); render(); return }
      return
    }
    if (w !== null) { const id = w.getAttribute('data-wire'); state.sel = (state.sel !== null && state.sel.id === id) ? null : { kind: 'wire', id: id }; render(); return }
    if (state.sel !== null || props.selected) { state.sel = null; if (typeof props.onSelect === 'function') props.onSelect(null); render() }
  }
  const onKey = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('data-node')) { e.preventDefault(); click(e.target) }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.sel !== null && state.sel.kind === 'wire' && editable() && e.target === view) {
      const w = graph.wires.find((x) => x.id === state.sel.id)
      if (w && w.link && (w.link.when === true || w.link.from !== null)) { state.sel = null; change(disconnect(stages(), w.link), w.to) }
    }
  }
  const onWheel = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    const r = svg.getBoundingClientRect()
    const k2 = Math.max(K_MIN, Math.min(K_MAX, state.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))
    const cx = e.clientX - r.left
    const cy = e.clientY - r.top
    state.tx = cx - (cx - state.tx) * (k2 / state.k)
    state.ty = cy - (cy - state.ty) * (k2 / state.k)
    state.k = k2
    state.fitMode = false
    sizeView()
    clampPan()
    applyTransform()
  }
  view.addEventListener('pointerdown', onDown)
  view.addEventListener('pointermove', onMove)
  view.addEventListener('pointerup', onUp)
  view.addEventListener('pointercancel', () => { state.drag = null; state.wire = null; view.classList.remove('panning') })
  view.addEventListener('keydown', onKey)
  view.addEventListener('wheel', onWheel, { passive: false })
  let ro = null
  let lastW = -1
  const onResize = () => {
    const w = view.clientWidth
    if (w === lastW) return
    lastW = w
    state.vw = w
    if (graph !== null) draw()
  }
  try { ro = new ResizeObserver(onResize); ro.observe(view) } catch (e) { window.addEventListener('resize', onResize) }

  render()
  return {
    update (next) {
      props = next
      if (state.sel !== null && state.sel.kind === 'loop' && !stages().some((s) => loopId(s.id) === state.sel.id)) state.sel = null
      if (state.sel !== null && state.sel.kind === 'if' && !buildFlow({ stages: props.stages }).nodes.some((n) => n.id === state.sel.id)) state.sel = null
      render()
    },
    destroy () {
      if (ro !== null) ro.disconnect(); else window.removeEventListener('resize', onResize)
      try { root.removeChild(host) } catch (e) { /* gone */ }
    },
    // For tests and the live check: the graph as drawn.
    graph: () => graph,
    ifId: ifId,
  }
}
