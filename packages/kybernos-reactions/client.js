// ═══════════════════════════════════════════════════════════════════════════
// kybernos-reactions — client half.
//
// 1. React (`conversation.chat.assistant-actions`): a button in the row under each answer opens the full emoji picker (search, recent,
//    categories, the whole Unicode list). Reactions show in one WhatsApp-style capsule (distinct emojis + total) under the answer on the left
//    and the agent receives each reaction as a short answer to that message (host route /kybernos-reactions/react). Clicking an emoji toggles it.
// 2. The agent's reactions (`conversation.chat.user-actions`): what the agent put on the person's messages (tool `react`) shows in the same
//    capsule straddling the bottom-left edge of the user bubble (nothing shown when a message has zero reactions).
// 3. Silent reaction prompts (`conversation.user.text.node` rule `kb-react`, plus `QueueGuard` in `conversation.input.dock`): the internal
//    `[[kb-react …]]` prompt still reaches the agent, but renders only a hidden sentinel so the chat row and the queue dock stay silent
//    and the emoji capsule on the target message is the sole visible trace.
// 4. Reply quotes (`conversation.user.text.node` rule `kb-quote`, native `[data-quote-preview]` in user bubbles, plus leading blockquotes in
//    assistant answers): a tinted quote card at the top of the bubble/reply with a 3px coloured left bar (blue for Kaby, green for You), author
//    name and one-line truncated excerpt; clicking scrolls to and briefly highlights the original message.
// 5. Composer reply banner (`conversation.input.dock`): when replying, lifts the raw `> …` quote out of the editor into a compact « Replying to … »
//    banner above the box (with × and Escape to cancel) and re-attaches the `> …` prefix synchronously on send (Enter or Send click).
// 6. The row, tidied (desktop only, CSS + one « … » entry): React and Reply first, then Copy, Read aloud and the person's actions, the rating
//    as one star that opens the five, « Add an action » and « Branch » in « … », the time last and quieter. Nothing is removed: the hidden
//    buttons are the engine's and the other bundles' own, and « … » clicks them.
// Every registration is guarded: a slot this build lacks never calls us, a missing route leaves the chat as it was.
window.__ModuleLoader__.load({
  id: '@local/kybernos-reactions',
  factory (require) {
    try {
      const React = require('react')
      let ReactDOM = null
      try { ReactDOM = require('react-dom') } catch (e) { ReactDOM = null }
      const h = React.createElement

      // ── language ───────────────────────────────────────────────────────────
      const lang = () => { try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (document.documentElement.lang || 'en')) } catch (e) { return 'en' } }
      const kt = (fr, en) => {
        const l = lang()
        if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
        if (l === 'en') return en
        try { const a = window.__KB_I18N_ACTIVE__; if (a && a.dict && typeof a.dict[fr] === 'string') return a.dict[fr] } catch (e) { /* none */ }
        return en
      }
      const S = {
        react: ['Réagir', 'React'],
        reactions: ['Réactions', 'Reactions'],
        search: ['Chercher un emoji', 'Search emoji'],
        recent: ['Récents', 'Recent'],
        loading: ['Chargement des emojis…', 'Loading emojis…'],
        failed: ['Les emojis n’ont pas pu se charger.', 'The emojis could not load.'],
        none: ['Aucun emoji pour « {q} ».', 'No emoji for “{q}”.'],
        results: ['Résultats', 'Results'],
        you: ['Toi', 'You'],
        agent: ['Kaby', 'Kaby'],
        remove: ['Retirer ta réaction', 'Remove your reaction'],
        queuedOne: ['1 message en file d’attente', '1 queued message'],
        queuedMany: ['{n} messages en file d’attente', '{n} queued messages'],
        seeOriginal: ['Voir le message d’origine', 'See original message'],
        replyingTo: ['Réponse à {author}', 'Replying to {author}'],
        cancelReply: ['Annuler la réponse', 'Cancel reply'],
        more: ['Plus', 'More'],
        addAction: ['Ajouter une action', 'Add an action'],
        branch: ['Brancher la conversation ici', 'Branch the conversation here'],
        notSent: ['Réaction gardée, mais Kaby ne l’a pas reçue.', 'Reaction kept, but Kaby did not get it.'],
        teamTitle: ['Discussion de l’équipe', 'Team discussion'],
        teamBadge: ['Rapporté', 'Reported'],
        teamNote: ['Résumé déclaré dans la réponse par l’équipe, non vérifié.', 'Self-reported team summary from the answer, not independently verified.'],
        g0: ['Smileys et émotions', 'Smileys & emotion'], g1: ['Personnes et corps', 'People & body'], g3: ['Animaux et nature', 'Animals & nature'],
        g4: ['Nourriture et boissons', 'Food & drink'], g5: ['Voyages et lieux', 'Travel & places'], g6: ['Activités', 'Activities'],
        g7: ['Objets', 'Objects'], g8: ['Symboles', 'Symbols'], g9: ['Drapeaux', 'Flags'],
      }
      const T = (key, p) => { const pair = S[key]; const t = pair === undefined ? key : kt(pair[0], pair[1]); return p === undefined ? t : t.replace(/\{(\w+)\}/g, (m, k) => (p[k] !== undefined ? String(p[k]) : m)) }
      const GROUPS = [[0, '\u{1F600}'], [1, '\u{1F44B}'], [3, '\u{1F43B}'], [4, '\u{1F354}'], [5, '\u{1F697}'], [6, '\u{26BD}'], [7, '\u{1F4A1}'], [8, '\u{1F523}'], [9, '\u{1F3F3}\u{FE0F}']]

      // ── host calls ─────────────────────────────────────────────────────────
      const post = async (url, body) => {
        const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        let data = null
        try { data = await res.json() } catch (e) { data = null }
        if (data === null || data.ok !== true) throw new Error(data !== null && data.error ? String(data.error) : 'HTTP ' + res.status)
        return data
      }
      const getJson = async (url) => { const res = await fetch(url, { credentials: 'same-origin' }); if (!res.ok) throw new Error('HTTP ' + res.status); return res.json() }

      // ── the emoji list (loaded once, on first open) ─────────────────────────
      const emojiData = { list: null, names: new Map(), promise: null, failed: false }
      const loadEmojis = () => {
        if (emojiData.list !== null) return Promise.resolve(emojiData.list)
        if (emojiData.promise !== null) return emojiData.promise
        emojiData.promise = getJson('/kybernos-reactions/emojis').then((d) => {
          const list = Array.isArray(d) ? d.filter((x) => Array.isArray(x) && typeof x[0] === 'string') : []
          emojiData.list = list
          for (const x of list) emojiData.names.set(x[0], String(x[2] || ''))
          return list
        }).catch((e) => { emojiData.failed = true; emojiData.promise = null; throw e })
        return emojiData.promise
      }
      const RECENT_KEY = 'kb-reactions-recent'
      const recentOf = () => { try { const r = JSON.parse(localStorage.getItem(RECENT_KEY) || 'null'); if (Array.isArray(r) && r.length > 0) return r.filter((x) => typeof x === 'string').slice(0, 16) } catch (e) { /* none */ } return [[0x1F44D], [0x2764, 0xFE0F], [0x1F602], [0x1F389], [0x1F440], [0x1F64F], [0x2705], [0x1F914]].map((c) => String.fromCodePoint(...c)) }
      const pushRecent = (em) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([em, ...recentOf().filter((x) => x !== em)].slice(0, 16))) } catch (e) { /* private mode */ } }
      const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      /** Search on the French name, the keywords and, in English, the first word of the name: pure, tested. */
      const searchEmojis = (list, q) => { const v = norm(q).trim(); if (v === '') return []; return list.filter((x) => norm(x[2] + ' ' + (x[3] || '')).includes(v)).slice(0, 200) }

      // ── reactions of each chat, shared by every button and chip of that chat ──
      const stores = new Map()
      const storeOf = (sessionId) => {
        const sid = String(sessionId || '')
        let s = stores.get(sid)
        if (s === undefined) {
          s = { sid, rows: [], listeners: new Set(), users: new Map(), timer: null, busy: false }
          stores.set(sid, s)
        }
        return s
      }
      const tell = (s) => { for (const fn of Array.from(s.listeners)) { try { fn() } catch (e) { /* one bad listener */ } } }
      const refresh = async (s) => {
        if (s.sid === '' || s.busy === true) return
        s.busy = true
        try {
          const d = await getJson('/kybernos-reactions/list?sessionId=' + encodeURIComponent(s.sid))
          s.rows = Array.isArray(d.reactions) ? d.reactions : []
          await bindAgentReactions(s)
          tell(s)
        } catch (e) { /* route missing: nothing shows */ } finally { s.busy = false }
      }
      const subscribe = (s, fn) => {
        s.listeners.add(fn)
        if (s.listeners.size === 1) {
          refresh(s)
          s.timer = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh(s) }, 5000)
        }
        return () => { s.listeners.delete(fn); if (s.listeners.size === 0 && s.timer !== null) { clearInterval(s.timer); s.timer = null } }
      }
      const useRows = (sessionId) => {
        const s = storeOf(sessionId)
        const [, force] = React.useState(0)
        React.useEffect(() => subscribe(s, () => force((n) => n + 1)), [s])
        return s
      }

      // ── text of a message, as seen ──────────────────────────────────────────
      const ACTIONS = '[data-clock],[data-kb^="reactions"],[data-kb="reply-quote"],[data-quote-preview],.kbrx-chips,.kbrx-quote,blockquote[data-kb-quote],[data-turn-process-inline]'
      const textOf = (el) => {
        try { const c = el.cloneNode(true); for (const x of Array.from(c.querySelectorAll(ACTIONS))) x.remove(); return String(c.innerText || c.textContent || '').replace(/ /g, ' ').trim() } catch (e) { return '' }
      }
      /** The answer a row under it belongs to: the steps of the same turn before the tail. */
      const answerText = (tailRow) => {
        const out = []
        try {
          const tour = tailRow.getAttribute('data-chat-turn')
          for (let n = tailRow.previousElementSibling; n !== null && n.getAttribute('data-chat-turn') === tour; n = n.previousElementSibling) {
            if (n.getAttribute('data-chat-flow-kind') === 'assistant-step') { const t = textOf(n); if (t !== '') { out.unshift(t); break } }
          }
        } catch (e) { /* nothing */ }
        return out.join('\n')
      }

      /**
       * Pure: which of the person's messages an agent reaction goes on. `messages` = `{ messageId, text }` in chat order. With a quote, the
       * latest message holding those words; else the latest message. Mirrors `targetFor` of reactions.mjs (tested on both sides).
       */
      const targetFor = (quote, messages) => {
        const list = (Array.isArray(messages) ? messages : []).filter((m) => m && typeof m.messageId === 'string' && m.messageId !== '')
        if (list.length === 0) return ''
        const n = (t) => norm(t).replace(/\s+/g, ' ').trim()
        const q = n(quote)
        if (q !== '') for (let i = list.length - 1; i >= 0; i--) if (n(list[i].text).includes(q)) return list[i].messageId
        return list[list.length - 1].messageId
      }
      const bindAgentReactions = async (s) => {
        const loose = s.rows.filter((r) => r.by === 'agent' && (r.messageId === '' || r.messageId === undefined))
        if (loose.length === 0) return
        const mine = Array.from(s.users.entries())
          .filter(([, el]) => el.isConnected && el.querySelector('[data-kb="reactions-line"]') === null)
          .sort((a, b) => (a[1].compareDocumentPosition(b[1]) & 4 ? -1 : 1))
          .map(([messageId, el]) => ({ messageId, text: textOf(el) }))
        if (mine.length === 0) return
        for (const r of loose) {
          const target = targetFor(r.quote || '', mine)
          if (target === '') continue
          r.messageId = target
          try { await post('/kybernos-reactions/bind', { sessionId: s.sid, id: r.id, messageId: target }) } catch (e) { /* kept locally */ }
        }
      }

      // ── a small container of ours, appended at the end of a block React owns (never inside its children) ──
      const findUserBubble = (el) => {
        const row = el !== null && typeof el.closest === 'function' ? el.closest('[data-chat-flow-kind="user"]') : null
        if (row === null) return null
        return (typeof row.querySelector === 'function' && (row.querySelector('[data-message-bubble]') || row.querySelector('[data-message-attachments]'))) || row
      }
      const useAnchor = (ref, hostOf, cls) => {
        const [box, setBox] = React.useState(null)
        React.useEffect(() => {
          const el = ref.current
          const host = typeof hostOf === 'function'
            ? hostOf(el)
            : (el !== null && typeof el.closest === 'function' ? el.closest(hostOf) : null)
          if (host === null || host === undefined) return undefined
          const d = document.createElement('div')
          d.className = 'kbrx-chips ' + cls
          host.appendChild(d)
          setBox(d)
          return () => { try { d.remove() } catch (e) { /* gone */ } }
        }, [])
        return box
      }
      const portal = (node, box) => (box !== null && ReactDOM !== null && typeof ReactDOM.createPortal === 'function' ? ReactDOM.createPortal(node, box) : null)

      /** Pure: the chips of one message, grouped by emoji: `[{ emoji, count, mine, byAgent }]` in first-seen order. */
      const groupChips = (rows, messageId) => {
        const out = []
        for (const r of rows) {
          if (r.messageId !== messageId) continue
          let g = out.find((x) => x.emoji === r.emoji)
          if (g === undefined) { g = { emoji: r.emoji, count: 0, mine: false, byAgent: false }; out.push(g) }
          g.count += 1
          if (r.by === 'person') g.mine = true
          if (r.by === 'agent') g.byAgent = true
        }
        return out
      }
      /** WhatsApp-style single capsule: distinct emojis + total count; renders nothing when empty. */
      const Chips = ({ groups, onToggle }) => {
        const list = Array.isArray(groups) ? groups.filter((g) => g && g.count > 0) : []
        const total = list.reduce((sum, g) => sum + g.count, 0)
        if (list.length === 0 || total === 0) return null
        return h('div', { className: 'kbrx-pill', role: 'group', 'aria-label': T('reactions'), 'data-kb': 'reactions-chips' },
          list.map((g) => h('button', {
            key: g.emoji, type: 'button', className: 'kbrx-chip' + (g.mine ? ' mine' : ''), disabled: onToggle === null,
            'aria-pressed': g.mine ? 'true' : 'false',
            title: g.mine ? T('remove') : (onToggle !== null ? T('react') : T('agent')),
            'aria-label': g.emoji + ' ' + (g.mine ? T('you') : T('agent')),
            onClick: onToggle !== null ? () => onToggle(g.emoji) : undefined,
          }, h('span', { className: 'kbrx-em' }, g.emoji))),
          h('span', { className: 'kbrx-total', 'data-kb': 'reactions-total' }, String(total)))
      }

      // ── the picker ─────────────────────────────────────────────────────────
      const Picker = ({ anchor, onPick, onClose }) => {
        const [list, setList] = React.useState(emojiData.list)
        const [q, setQ] = React.useState('')
        const [hint, setHint] = React.useState('')
        const [failed, setFailed] = React.useState(false)
        const body = React.useRef(null)
        const input = React.useRef(null)
        const root = React.useRef(null)
        React.useEffect(() => { if (list === null) loadEmojis().then(setList).catch(() => setFailed(true)); setTimeout(() => { try { input.current.focus() } catch (e) { /* gone */ } }, 0) }, [])
        React.useEffect(() => {
          const away = (ev) => { if (root.current !== null && !root.current.contains(ev.target) && !(anchor && anchor.contains(ev.target))) onClose() }
          const esc = (ev) => { if (ev.key === 'Escape') onClose() }
          document.addEventListener('pointerdown', away, true)
          document.addEventListener('keydown', esc, true)
          return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true) }
        }, [])
        const r = anchor !== null && typeof anchor.getBoundingClientRect === 'function' ? anchor.getBoundingClientRect() : { left: 16, top: 400, bottom: 420 }
        const W = Math.min(360, window.innerWidth - 16)
        const H = Math.min(440, window.innerHeight - 24)
        const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8))
        const above = r.top - H - 8 >= 8
        const style = { left: left + 'px', width: W + 'px', height: H + 'px', top: (above ? r.top - H - 8 : Math.min(r.bottom + 8, window.innerHeight - H - 8)) + 'px' }
        const grid = (items) => h('div', { className: 'kbrx-grid' }, items.map((x) => h('button', {
          key: x[0], type: 'button', className: 'kbrx-cell', 'data-e': x[0], title: x[2] || x[0], 'aria-label': x[2] || x[0],
          onMouseEnter: () => setHint(x[0] + '  ' + (x[2] || '')), onFocus: () => setHint(x[0] + '  ' + (x[2] || '')),
          onClick: () => onPick(x[0], x[2] || ''),
        }, x[0])))
        let content
        if (failed) content = h('p', { className: 'kbrx-empty' }, T('failed'))
        else if (list === null) content = h('p', { className: 'kbrx-empty' }, T('loading'))
        else if (q.trim() !== '') {
          const hits = searchEmojis(list, q)
          content = hits.length === 0 ? h('p', { className: 'kbrx-empty' }, T('none', { q: q.trim() })) : [h('h4', { key: 'h' }, T('results')), h('div', { key: 'g' }, grid(hits))]
        } else {
          content = [h('h4', { key: 'rh', 'data-g': 'r' }, T('recent')), h('div', { key: 'rg' }, grid(recentOf().map((e) => [e, -1, emojiData.names.get(e) || e])))]
          for (const [g] of GROUPS) {
            content.push(h('h4', { key: 'h' + g, 'data-g': String(g) }, T('g' + g)))
            content.push(h('div', { key: 'g' + g }, grid(list.filter((x) => x[1] === g))))
          }
        }
        const jump = (g) => { setQ(''); setTimeout(() => { const el = body.current !== null ? body.current.querySelector('h4[data-g="' + g + '"]') : null; if (el !== null) body.current.scrollTop = el.offsetTop - body.current.offsetTop }, 0) }
        return h('div', { ref: root, className: 'kbrx-pick', role: 'dialog', 'aria-label': T('react'), 'data-kb': 'reactions-picker', style },
          h('label', { className: 'kbrx-search' },
            h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': 'true' }, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'm20 20-4-4' })),
            h('input', { ref: input, value: q, placeholder: T('search'), 'aria-label': T('search'), autoComplete: 'off', onChange: (e) => setQ(e.target.value) })),
          h('div', { ref: body, className: 'kbrx-body' }, content),
          h('div', { className: 'kbrx-hint' }, hint),
          h('nav', { className: 'kbrx-tabs' }, GROUPS.map(([g, icon]) => h('button', { key: g, type: 'button', title: T('g' + g), 'aria-label': T('g' + g), onClick: () => jump(g) }, icon))))
      }

      const ICON_REACT = [h('circle', { key: 1, cx: 11, cy: 13, r: 8 }), h('path', { key: 2, d: 'M8 15c1.6 1.8 4.4 1.8 6 0M8.5 11h.01M13.5 11h.01M19 2v5M16.5 4.5h5' })]
      const svg = (paths, size = 18) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, paths)

      // ── 1. React, under an answer ───────────────────────────────────────────
      const ReactButton = (props) => {
        const p = props || {}
        const sid = String(p.sessionId || '')
        const mid = String(p.messageId || '')
        const s = useRows(sid)
        const btn = React.useRef(null)
        const [open, setOpen] = React.useState(false)
        const [note, setNote] = React.useState('')
        const box = useAnchor(btn, '[data-turn-tail]', 'kbrx-under-answer')
        if (sid === '' || mid === '') return null
        const send = async (emoji, label) => {
          setOpen(false)
          pushRecent(emoji)
          const tail = btn.current !== null ? btn.current.closest('[data-chat-flow-kind="turn-tail"]') : null
          const excerpt = tail !== null ? answerText(tail) : ''
          const before = s.rows
          const existing = s.rows.find((r) => r.by === 'person' && r.messageId === mid && r.emoji === emoji)
          s.rows = existing !== undefined ? s.rows.filter((r) => r !== existing) : s.rows.concat([{ id: 'local', by: 'person', emoji, messageId: mid }])
          tell(s)
          try {
            const d = await post('/kybernos-reactions/react', { sessionId: sid, messageId: mid, emoji, name: label || emojiData.names.get(emoji) || '', excerpt })
            setNote(d.removed !== true && d.delivered === false ? T('notSent') : '')
            refresh(s)
          } catch (e) { s.rows = before; tell(s); setNote(String(e.message || e)) }
        }
        return h(React.Fragment, null,
          h('button', { ref: btn, type: 'button', className: 'kbrx-btn', 'data-kb': 'reactions-react', title: T('react'), 'aria-label': T('react'), 'aria-expanded': open ? 'true' : 'false', 'data-action-ongoing': open ? '1' : undefined, onClick: () => setOpen(!open) }, svg(ICON_REACT)),
          open && ReactDOM !== null ? ReactDOM.createPortal(h(Picker, { anchor: btn.current, onPick: send, onClose: () => setOpen(false) }), document.body) : null,
          portal(h(React.Fragment, null, h(Chips, { groups: groupChips(s.rows, mid), onToggle: (em) => send(em, '') }), note !== '' ? h('span', { className: 'kbrx-note' }, note) : null), box))
      }

      // ── 2. The agent's reactions, under the person's messages ───────────────
      const UserChips = (props) => {
        const p = props || {}
        const sid = String(p.sessionId || '')
        const mid = String(p.messageId || '')
        const s = useRows(sid)
        const probe = React.useRef(null)
        const box = useAnchor(probe, findUserBubble, 'kbrx-under-mine')
        React.useEffect(() => {
          const row = probe.current !== null ? probe.current.closest('[data-chat-flow-kind="user"]') : null
          if (row === null || mid === '') return undefined
          s.users.set(mid, row)
          return () => { if (s.users.get(mid) === row) s.users.delete(mid) }
        }, [mid])
        if (sid === '' || mid === '') return null
        return h(React.Fragment, null, h('span', { ref: probe, className: 'kbrx-probe', 'data-kb': 'reactions-probe', 'aria-hidden': 'true' }),
          portal(h(Chips, { groups: groupChips(s.rows.filter((r) => r.by === 'agent'), mid), onToggle: null }), box))
      }

      // ── 3. Silent reaction prompts (hidden in the chat flow and in the queue dock) ──
      const MARKER_RE = /^\[\[kb-react\s+([^\]]*)\]\]\s*\n?/
      const REACTION_BODY_RE = /\breacted\s+\S+[\s\S]*\bto your message(?:\.|:\s*«)/
      const parseReaction = (text) => {
        const raw = String(text === undefined || text === null ? '' : text)
        const m = MARKER_RE.exec(raw)
        if (m === null) return null
        const a = {}
        for (const part of m[1].matchAll(/([a-z-]+)="([^"]*)"/g)) a[part[1]] = part[2]
        const rest = raw.slice(m[0].length)
        if (!a.emoji || !REACTION_BODY_RE.test(rest)) return null
        const q = /« ([\s\S]*?) »/.exec(rest)
        return { emoji: a.emoji, name: a.name || '', messageId: a.msg || '', excerpt: q === null ? '' : q[1] }
      }
      const isReactionText = (text) => parseReaction(text) !== null
      const reactionRule = {
        id: 'kb-react',
        order: 1,
        match (text, from) {
          if (from !== 0) return undefined
          const data = parseReaction(text)
          if (data === null || data.emoji === '') return undefined
          return { id: 'kb-react', start: 0, end: String(text).length, data }
        },
      }
      /** Hidden sentinel: keeps `[data-kb="reactions-line"]` in the DOM so CSS hides the enclosing chat row and queue item, with zero visible text. */
      const ReactionLine = () => h('span', { className: 'kbrx-line', 'data-kb': 'reactions-line', hidden: true, 'aria-hidden': 'true' })
      const EMPTY_ARR = []
      const extractInboxText = (content) => {
        if (!Array.isArray(content)) return ''
        let out = ''
        for (const b of content) if (b && b.type === 'text' && typeof b.text === 'string') out += b.text
        return out
      }
      /** Pure: count reaction vs real user items in the composer queue (`inbox['next-turn']` + local queued `pendingSubmissions`). */
      const classifyQueue = (inbox, pendingSubmissions) => {
        const rawRows = inbox && Array.isArray(inbox['next-turn']) ? inbox['next-turn'] : EMPTY_ARR
        const subs = Array.isArray(pendingSubmissions) ? pendingSubmissions : EMPTY_ARR
        const inChat = new Set(subs.filter((it) => it && it.placement === 'transcript').map((it) => it.requestId))
        const rows = inChat.size === 0 ? rawRows : rawRows.filter((r) => {
          const src = r && r.source
          return !src || src.kind !== 'user' || !('rpcId' in src) || !inChat.has(src.rpcId)
        })
        const admitted = new Set(rows.flatMap((r) => (r && r.source && r.source.kind === 'user' && 'rpcId' in r.source ? [r.source.rpcId] : [])))
        const pending = subs.filter((s) => s && s.placement === 'queued' && !admitted.has(s.requestId))
        let reactions = 0
        let real = 0
        for (const r of rows) {
          if (isReactionText(extractInboxText(r && r.content))) reactions += 1
          else real += 1
        }
        for (const s of pending) {
          if (isReactionText(s && s.text)) reactions += 1
          else real += 1
        }
        return { total: reactions + real, reactions, real }
      }
      const clearQueueDockLabel = (dock) => {
        if (dock === null || dock === undefined) return
        try { dock.removeAttribute('data-kb-queue-mixed') } catch (e) { /* gone */ }
        try { if (dock.style && typeof dock.style.removeProperty === 'function') dock.style.removeProperty('--kbrx-q-label') } catch (e) { /* gone */ }
      }
      /**
       * Keeps `[data-queue-dock]` silent for queued reactions even when 2+ items collapse its list (so `<ul>` has no rendered `<li>` yet),
       * and adjusts the collapsed header count when real messages and reactions share the queue.
       */
      const QueueGuard = (props) => {
        const p = props !== null && props !== undefined ? props : {}
        const useProj = typeof p.useProjection === 'function' ? p.useProjection : null
        const useSess = typeof p.useSession === 'function' ? p.useSession : null
        const inbox = useProj !== null ? useProj('inbox') : undefined
        const pending = useSess !== null ? useSess((s) => (s && Array.isArray(s.pendingSubmissions) ? s.pendingSubmissions : EMPTY_ARR)) : EMPTY_ARR
        const stats = classifyQueue(inbox, pending)
        const ref = React.useRef(null)
        const mixed = stats.reactions > 0 && stats.real > 0
        const label = mixed ? (stats.real === 1 ? T('queuedOne') : T('queuedMany', { n: stats.real })) : ''
        React.useEffect(() => {
          if (!mixed) return undefined
          const el = ref.current
          const scope = el !== null && typeof el.closest === 'function'
            ? (el.closest('[data-slot="conversation.input.dock"]') || el.closest('[data-composer-seat]'))
            : null
          const dock = scope !== null && typeof scope.querySelector === 'function' ? scope.querySelector('[data-queue-dock]') : null
          if (dock === null) return undefined
          try { dock.setAttribute('data-kb-queue-mixed', '1') } catch (e) { /* gone */ }
          try { if (dock.style && typeof dock.style.setProperty === 'function') dock.style.setProperty('--kbrx-q-label', JSON.stringify(label)) } catch (e) { /* gone */ }
          return () => { clearQueueDockLabel(dock) }
        }, [mixed, label])
        if (stats.reactions === 0) return null
        return h('span', {
          ref,
          className: 'kbrx-qguard',
          'data-kb': 'reactions-queue-guard',
          'data-kb-queue-all-reactions': stats.real === 0 ? '1' : undefined,
          hidden: true,
          'aria-hidden': 'true',
        })
      }

      // ── 3b. Reply quote blocks (WhatsApp style, inside user bubbles and assistant replies) ──
      /** Pure: extract a leading Markdown blockquote (`> …`) when followed by non-empty reply text. */
      const parseLeadingQuote = (text) => {
        const raw = String(text === undefined || text === null ? '' : text)
        if (!raw.startsWith('>')) return null
        const lineRe = /^>([^\r\n]*)(?:\r?\n|$)/
        let pos = 0
        const lines = []
        while (pos < raw.length) {
          const m = lineRe.exec(raw.slice(pos))
          if (m === null) break
          lines.push(m[1].replace(/^>*/, '').replace(/^[ \t]/, '').trim())
          pos += m[0].length
        }
        if (lines.length === 0) return null
        let bodyStart = pos
        while (bodyStart < raw.length) {
          const blank = /^[ \t]*\r?\n/.exec(raw.slice(bodyStart))
          if (blank === null) break
          bodyStart += blank[0].length
        }
        if (bodyStart >= raw.length || raw.slice(bodyStart).trim() === '') return null
        const quote = lines.filter((l) => l !== '').join(' ').replace(/\s+/g, ' ').trim()
        if (quote === '') return null
        return { start: 0, end: bodyStart, quote }
      }
      const quoteRule = {
        id: 'kb-quote',
        order: -20,
        match (text, from) {
          if (from !== 0) return undefined
          const parsed = parseLeadingQuote(text)
          if (parsed === null) return undefined
          return { id: 'kb-quote', start: parsed.start, end: parsed.end, data: { quote: parsed.quote } }
        },
      }
      const normQuote = (t) => norm(t).replace(/[«»""''`*_#>]/g, ' ').replace(/\s+/g, ' ').trim()
      /** Pure: find the latest preceding message matching `quote`. `candidates` = `[{ kind: 'user'|'assistant', text, el? }]` in chat order. */
      const matchQuoteTarget = (quote, candidates) => {
        const list = (Array.isArray(candidates) ? candidates : []).filter((c) => c && typeof c.text === 'string' && c.text.trim() !== '')
        const q = normQuote(quote).replace(/(?:\u2026|\.{3})$/, '').trim()
        if (q === '' || list.length === 0) return null
        const normed = list.map((c) => ({ c, n: normQuote(c.text) }))
        for (let i = normed.length - 1; i >= 0; i--) {
          if (normed[i].n !== '' && normed[i].n.includes(q)) return normed[i].c
        }
        if (q.length >= 16) {
          const head = q.slice(0, Math.min(q.length, 48)).trim()
          for (let i = normed.length - 1; i >= 0; i--) {
            if (normed[i].n === '') continue
            if (head.length >= 12 && normed[i].n.includes(head)) return normed[i].c
            if (normed[i].n.length >= 8 && q.includes(normed[i].n)) return normed[i].c
          }
        }
        const words = [...new Set(q.split(' ').filter((w) => w.length >= 3))]
        if (words.length >= 3) {
          let best = null
          let bestScore = 0
          for (let i = normed.length - 1; i >= 0; i--) {
            if (normed[i].n === '') continue
            const hits = words.filter((w) => normed[i].n.includes(w)).length
            const score = hits / words.length
            if (hits >= 3 && score >= 0.75 && score > bestScore) { bestScore = score; best = normed[i].c }
          }
          if (best !== null) return best
        }
        return null
      }
      const FLOW_ROW_SEL = '[data-chat-flow-kind="user"],[data-chat-flow-kind="steering"],[data-chat-flow-kind="assistant-step"]'
      const findSourceRow = (quote, fromRow) => {
        if (fromRow === null || fromRow === undefined || quote === '') return null
        const scope = (typeof fromRow.closest === 'function' && fromRow.closest('[data-slot="conversation.chat.flow"]')) || fromRow.parentElement
        if (scope === null || scope === undefined || typeof scope.querySelectorAll !== 'function') return null
        const candidates = []
        for (const el of Array.from(scope.querySelectorAll(FLOW_ROW_SEL))) {
          if (el === fromRow) break
          if (typeof el.compareDocumentPosition === 'function' && (el.compareDocumentPosition(fromRow) & 4) === 0) continue
          if (typeof el.getAttribute === 'function') {
            if (el.getAttribute('data-turn-process-hidden') !== null) continue
            if (el.getAttribute('data-chat-group-part') === 'reasoning') continue
          }
          if (typeof el.querySelector === 'function' && el.querySelector('[data-kb="reactions-line"]') !== null) continue
          const kind = typeof el.getAttribute === 'function' && el.getAttribute('data-chat-flow-kind') === 'assistant-step' ? 'assistant' : 'user'
          const text = textOf(el)
          if (text !== '') candidates.push({ kind, text, el })
        }
        return matchQuoteTarget(quote, candidates)
      }
      const flashTimers = new WeakMap()
      const flashTarget = (el) => {
        if (el === null || el === undefined) return
        const kind = typeof el.getAttribute === 'function' ? el.getAttribute('data-chat-flow-kind') : null
        const target = (kind === 'user' || kind === 'steering') && typeof el.querySelector === 'function'
          ? (el.querySelector('[data-message-bubble]') || el)
          : el
        try {
          const reduced = Boolean(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
          if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
        } catch (e) { /* detached */ }
        try {
          if (target.classList && typeof target.classList.add === 'function') {
            const prev = flashTimers.get(target)
            if (prev !== undefined) clearTimeout(prev)
            target.classList.add('kbrx-flash')
            const id = setTimeout(() => {
              try { target.classList.remove('kbrx-flash') } catch (e) { /* gone */ }
              flashTimers.delete(target)
            }, 1500)
            if (id !== null && typeof id === 'object' && typeof id.unref === 'function') id.unref()
            flashTimers.set(target, id)
          }
        } catch (e) { /* no classList */ }
      }
      const QuoteBlock = (props) => {
        const node = props && props.node ? props.node : null
        const d = node && node.data && typeof node.data === 'object' ? node.data : {}
        const quote = String(d.quote || '')
        const btnRef = React.useRef(null)
        const [fromKind, setFromKind] = React.useState('assistant')
        React.useEffect(() => {
          const el = btnRef.current
          const row = el !== null && typeof el.closest === 'function' ? el.closest('[data-chat-flow-kind]') : null
          if (row === null || quote === '') return undefined
          const hit = findSourceRow(quote, row)
          if (hit !== null && hit.kind !== fromKind) setFromKind(hit.kind)
          return undefined
        }, [quote])
        if (quote === '') return null
        const isUser = fromKind === 'user'
        const author = isUser ? T('you') : T('agent')
        const onJump = (ev) => {
          if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation()
          const el = btnRef.current
          const row = el !== null && typeof el.closest === 'function' ? el.closest('[data-chat-flow-kind]') : null
          if (row === null) return
          const hit = findSourceRow(quote, row)
          if (hit !== null) flashTarget(hit.el)
        }
        return h('button', {
          ref: btnRef, type: 'button',
          className: 'kbrx-quote' + (isUser ? ' from-user' : ''),
          'data-kb': 'reply-quote', 'data-quote-from': isUser ? 'user' : 'assistant',
          title: T('seeOriginal'), 'aria-label': author + ' : ' + quote,
          onClick: onJump,
        },
          h('span', { className: 'kbrx-rq-bar', 'aria-hidden': 'true' }),
          h('span', { className: 'kbrx-rq-body' },
            h('span', { className: 'kbrx-rq-name' }, author),
            h('span', { className: 'kbrx-rq-text' }, quote)))
      }
      const clearQuoteAttrs = (el) => {
        for (const a of ['data-kb-quote', 'data-kb-quote-author', 'data-kb-quote-sig', 'role', 'tabindex', 'title', 'aria-label']) {
          try { el.removeAttribute(a) } catch (e) { /* gone */ }
        }
      }
      const quoteTextOfEl = (el) => {
        if (el === null || el === undefined) return ''
        const src = typeof el.querySelector === 'function' ? el.querySelector('[data-quote-preview-text]') : null
        return String((src !== null ? src.textContent : el.textContent) || '').replace(/\s+/g, ' ').trim()
      }
      /** Upgrade leading blockquotes in assistant answers when they quote an earlier message of the chat. Zero DOM mutation inside React children. */
      const scanAssistantQuotes = (root) => {
        if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return 0
        let count = 0
        const curLang = lang()
        for (const bq of Array.from(root.querySelectorAll('[data-chat-flow-kind="assistant-step"] blockquote'))) {
          try {
            if (bq.parentElement === null || bq.parentElement.firstElementChild !== bq) { if (bq.getAttribute('data-kb-quote') !== null) clearQuoteAttrs(bq); continue }
            if (bq.nextElementSibling === null) { if (bq.getAttribute('data-kb-quote') !== null) clearQuoteAttrs(bq); continue }
            if (typeof bq.closest === 'function' && bq.closest('[data-streaming="true"],li,td,th,pre,[data-turn-process-inline],[data-disclosure-row]') !== null) continue
            if (typeof bq.parentElement.closest === 'function' && bq.parentElement.closest('blockquote') !== null) continue
            const bqText = String(bq.textContent || '').replace(/\s+/g, ' ').trim()
            if (bqText === '') { if (bq.getAttribute('data-kb-quote') !== null) clearQuoteAttrs(bq); continue }
            const sig = curLang + '|' + bqText
            if (bq.getAttribute('data-kb-quote-sig') === sig) { count += 1; continue }
            const row = typeof bq.closest === 'function' ? bq.closest('[data-chat-flow-kind="assistant-step"]') : null
            const hit = row !== null ? findSourceRow(bqText, row) : null
            if (hit === null) { if (bq.getAttribute('data-kb-quote') !== null) clearQuoteAttrs(bq); continue }
            const isUser = hit.kind === 'user'
            const author = isUser ? T('you') : T('agent')
            bq.setAttribute('data-kb-quote', isUser ? 'user' : 'assistant')
            bq.setAttribute('data-kb-quote-author', author)
            bq.setAttribute('data-kb-quote-sig', sig)
            bq.setAttribute('role', 'button')
            bq.setAttribute('tabindex', '0')
            bq.setAttribute('title', T('seeOriginal'))
            bq.setAttribute('aria-label', author + ' : ' + bqText)
            count += 1
          } catch (e) { /* one node */ }
        }
        return count
      }
      const USER_QUOTE_SEL = '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview],[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]'
      /** Upgrade DSH native `[data-quote-preview]` nodes inside user bubbles (same WhatsApp card as assistant quotes; zero mutation of React children). */
      const scanUserQuotes = (root) => {
        if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return 0
        let count = 0
        const curLang = lang()
        for (const qp of Array.from(root.querySelectorAll(USER_QUOTE_SEL))) {
          try {
            if (qp.getAttribute('data-removable') !== null) continue
            const qText = quoteTextOfEl(qp)
            if (qText === '') { if (qp.getAttribute('data-kb-quote') !== null) clearQuoteAttrs(qp); continue }
            const matchedSig = curLang + '|m|' + qText
            if (qp.getAttribute('data-kb-quote-sig') === matchedSig) { count += 1; continue }
            const row = typeof qp.closest === 'function' ? qp.closest('[data-chat-flow-kind="user"],[data-chat-flow-kind="steering"]') : null
            const hit = row !== null ? findSourceRow(qText, row) : null
            const isUser = hit !== null && hit.kind === 'user'
            const author = isUser ? T('you') : T('agent')
            qp.setAttribute('data-kb-quote', isUser ? 'user' : 'assistant')
            qp.setAttribute('data-kb-quote-author', author)
            qp.setAttribute('data-kb-quote-sig', hit !== null ? matchedSig : curLang + '|u|' + qText)
            qp.setAttribute('role', 'button')
            qp.setAttribute('tabindex', '0')
            qp.setAttribute('title', T('seeOriginal'))
            qp.setAttribute('aria-label', author + ' : ' + qText)
            count += 1
          } catch (e) { /* one node */ }
        }
        return count
      }

      // ── 3c. Composer reply banner (lifts `> …` quotes out of the editor, restores on send) ──
      const collapseQuoteLines = (block) => {
        const lines = String(block || '').split(/\r?\n/).map((l) => l.replace(/^[ \t]{0,3}>+/, '').replace(/^[ \t]/, '').trim())
        return lines.filter((l) => l !== '').join(' ').replace(/\s+/g, ' ').trim()
      }
      /** Pure: extract a reply blockquote (`> …\n\n`) from a composer draft — either leading or appended at the end by Reply. */
      const extractDraftQuote = (draft) => {
        const raw = String(draft === undefined || draft === null ? '' : draft)
        if (raw === '' || MARKER_RE.test(raw)) return null
        // 1. Leading quote block followed by a blank line (e.g. `> line\n\n` or `> line\n\nreply`)
        const lead = /^([ \t]{0,3}>[^\r\n]*(?:\r?\n[ \t]{0,3}>[^\r\n]*)*)\r?\n[ \t]*\r?\n([\s\S]*)$/.exec(raw)
        if (lead !== null) {
          const quote = collapseQuoteLines(lead[1])
          if (quote !== '') {
            const rawPrefix = lead[1].replace(/\r\n?/g, '\n') + '\n\n'
            return { rawPrefix, quote, body: lead[2], position: 'leading' }
          }
        }
        // 2. Trailing quote block appended after existing draft text (e.g. `existing\n\n> line\n\n`)
        const trail = /^([\s\S]+?)\r?\n[ \t]*\r?\n([ \t]{0,3}>[^\r\n]*(?:\r?\n[ \t]{0,3}>[^\r\n]*)*)\r?\n[ \t]*\r?\n$/.exec(raw)
        if (trail !== null) {
          const quote = collapseQuoteLines(trail[2])
          if (quote !== '' && trail[1].trim() !== '') {
            const rawPrefix = trail[2].replace(/\r\n?/g, '\n') + '\n\n'
            return { rawPrefix, quote, body: trail[1], position: 'trailing' }
          }
        }
        return null
      }
      /** Pure: combine the stored blockquote prefix and the user's reply text right before sending. */
      const composePendingSend = (rawPrefix, body) => {
        const prefix = String(rawPrefix || '')
        const text = String(body === undefined || body === null ? '' : body)
        if (prefix === '') return text
        if (text.trim() === '') return prefix.trimEnd()
        return prefix + text
      }
      const pendingReplies = new Map()
      const replyListeners = new Map()
      const getReply = (sid) => (sid !== '' ? (pendingReplies.get(sid) || null) : null)
      const notifyReply = (sid) => {
        const set = replyListeners.get(sid)
        if (set === undefined) return
        for (const fn of Array.from(set)) { try { fn() } catch (e) { /* one bad listener */ } }
      }
      const setReply = (sid, item) => {
        if (sid === '') return
        if (item === null || item === undefined) pendingReplies.delete(sid)
        else pendingReplies.set(sid, item)
        notifyReply(sid)
      }
      const clearReply = (sid) => { setReply(sid, null) }
      const subscribeReply = (sid, fn) => {
        if (sid === '') return () => {}
        let set = replyListeners.get(sid)
        if (set === undefined) { set = new Set(); replyListeners.set(sid, set) }
        set.add(fn)
        return () => { set.delete(fn); if (set.size === 0) replyListeners.delete(sid) }
      }
      let lastCite = null
      const findLatestQuoteSource = (quote, seatEl) => {
        if (quote === '' || typeof document === 'undefined') return null
        const content = seatEl !== null && seatEl !== undefined && typeof seatEl.closest === 'function'
          ? seatEl.closest('[data-conversation-content]')
          : null
        const scope = (content !== null && typeof content.querySelector === 'function' && content.querySelector('[data-slot="conversation.chat.flow"]'))
          || (typeof document.querySelector === 'function' ? document.querySelector('[data-slot="conversation.chat.flow"]') : null)
        if (scope === null || scope === undefined || typeof scope.querySelectorAll !== 'function') return null
        const candidates = []
        for (const el of Array.from(scope.querySelectorAll(FLOW_ROW_SEL))) {
          if (typeof el.getAttribute === 'function') {
            if (el.getAttribute('data-turn-process-hidden') !== null) continue
            if (el.getAttribute('data-chat-group-part') === 'reasoning') continue
          }
          if (typeof el.querySelector === 'function' && el.querySelector('[data-kb="reactions-line"]') !== null) continue
          const kind = typeof el.getAttribute === 'function' && el.getAttribute('data-chat-flow-kind') === 'assistant-step' ? 'assistant' : 'user'
          const text = textOf(el)
          if (text !== '') candidates.push({ kind, text, el })
        }
        return matchQuoteTarget(quote, candidates)
      }
      const isSendButton = (el) => {
        if (el === null || el === undefined || typeof el.closest !== 'function') return false
        const btn = el.closest('[data-composer-card] button[aria-busy]')
        if (btn === null) return false
        if (btn.disabled === true || btn.getAttribute('aria-busy') === 'true') return false
        // Stop icon renders a <rect>; Send renders an arrow <path>.
        if (typeof btn.querySelector === 'function' && btn.querySelector('rect') !== null) return false
        return true
      }
      const hasOpenOverlay = () => {
        if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false
        return document.querySelector('[data-kb="reactions-picker"],[data-composer-overlay] [role="listbox"],[data-composer-overlay] [role="menu"]') !== null
      }
      const ReplyBanner = (props) => {
        const p = props !== null && props !== undefined ? props : {}
        const sid = typeof p.sessionId === 'string' ? p.sessionId : ''
        const input = p.input !== null && p.input !== undefined ? p.input : null
        const draft = input !== null && typeof input.draft === 'string' ? input.draft : ''
        const phase = input !== null && typeof input.phase === 'string' ? input.phase : 'plain'
        const hasAttachments = input !== null && Array.isArray(input.attachmentIds) && input.attachmentIds.length > 0
        const inputActions = p.inputActions !== null && p.inputActions !== undefined ? p.inputActions : null
        const [, force] = React.useState(0)
        const rootRef = React.useRef(null)
        const sendingUntilRef = React.useRef(0)
        const liveRef = React.useRef({ sid, draft, phase, hasAttachments, inputActions })
        liveRef.current = { sid, draft, phase, hasAttachments, inputActions }
        React.useEffect(() => subscribeReply(sid, () => force((n) => n + 1)), [sid])
        const pending = getReply(sid)
        React.useEffect(() => {
          if (sid === '' || inputActions === null || typeof inputActions.setDraft !== 'function') return undefined
          if (draft === '') { sendingUntilRef.current = 0; return undefined }
          if (Date.now() < sendingUntilRef.current) return undefined
          const parsed = extractDraftQuote(draft)
          if (parsed === null) return undefined
          const seat = rootRef.current !== null && typeof rootRef.current.closest === 'function' ? rootRef.current.closest('[data-composer-seat]') : null
          const card = seat !== null && typeof seat.querySelector === 'function'
            ? seat.querySelector('[data-composer-card]')
            : (typeof document !== 'undefined' && typeof document.querySelector === 'function' ? document.querySelector('[data-composer-card]') : null)
          if (card !== null && typeof card.querySelector === 'function' && card.querySelector('[data-composer-quote]') !== null) return undefined
          const recentCite = lastCite !== null && Date.now() - lastCite.ts < 3000 ? lastCite : null
          const hit = findLatestQuoteSource(parsed.quote, seat)
          if (recentCite === null && parsed.position === 'leading' && parsed.body.trim() !== '' && hit === null) return undefined
          const authorKind = recentCite !== null ? recentCite.kind : (hit !== null ? hit.kind : 'assistant')
          const sourceEl = recentCite !== null && recentCite.sourceEl ? recentCite.sourceEl : (hit !== null ? hit.el : null)
          lastCite = null
          setReply(sid, { rawPrefix: parsed.rawPrefix, quote: parsed.quote, authorKind, sourceEl })
          try { inputActions.setDraft(parsed.body) } catch (e) { /* keep draft */ }
          try {
            const ed = card !== null && typeof card.querySelector === 'function' ? card.querySelector('[contenteditable="true"]') : null
            if (ed !== null && typeof ed.focus === 'function') ed.focus({ preventScroll: true })
          } catch (e) { /* focus best effort */ }
          return undefined
        }, [sid, draft])
        React.useEffect(() => {
          if (sid === '' || pending === null || typeof document === 'undefined') return undefined
          const inSameSeat = (target) => {
            const seat = rootRef.current !== null && typeof rootRef.current.closest === 'function' ? rootRef.current.closest('[data-composer-seat]') : null
            if (seat === null) return true
            return typeof seat.contains === 'function' ? seat.contains(target) : true
          }
          const commitPending = () => {
            const live = liveRef.current
            const cur = getReply(live.sid)
            if (cur === null || live.inputActions === null || typeof live.inputActions.setDraft !== 'function') return false
            if (live.phase !== 'plain') return false
            if (live.draft.trim() === '' && !live.hasAttachments) return false
            sendingUntilRef.current = Date.now() + 800
            clearReply(live.sid)
            try { live.inputActions.setDraft(composePendingSend(cur.rawPrefix, live.draft)) } catch (e) { /* keep */ }
            return true
          }
          const onKeyDown = (ev) => {
            if (ev === null || ev === undefined) return
            if (ev.isComposing === true || ev.keyCode === 229) return
            if (ev.key === 'Escape') {
              if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return
              if (hasOpenOverlay()) return
              if (getReply(liveRef.current.sid) === null) return
              if (typeof ev.preventDefault === 'function') ev.preventDefault()
              clearReply(liveRef.current.sid)
              return
            }
            if (ev.key !== 'Enter' || ev.shiftKey || ev.altKey || ev.repeat) return
            if ((ev.ctrlKey && ev.metaKey) || (ev.shiftKey && (ev.ctrlKey || ev.metaKey))) return
            const target = ev.target
            if (target === null || target === undefined || typeof target.closest !== 'function') return
            if (target.closest('[data-composer-card] [contenteditable="true"]') === null) return
            if (!inSameSeat(target)) return
            if (hasOpenOverlay()) return
            commitPending()
          }
          const onClick = (ev) => {
            const target = ev && ev.target
            if (target === null || target === undefined || !isSendButton(target)) return
            if (!inSameSeat(target)) return
            commitPending()
          }
          document.addEventListener('keydown', onKeyDown, true)
          document.addEventListener('click', onClick, true)
          return () => {
            document.removeEventListener('keydown', onKeyDown, true)
            document.removeEventListener('click', onClick, true)
          }
        }, [sid, pending !== null])
        if (sid === '' || pending === null) return null
        const isUser = pending.authorKind === 'user'
        const author = isUser ? T('you') : T('agent')
        const onJump = () => {
          const seat = rootRef.current !== null && typeof rootRef.current.closest === 'function' ? rootRef.current.closest('[data-composer-seat]') : null
          const src = pending.sourceEl && pending.sourceEl.isConnected !== false ? pending.sourceEl : null
          if (src !== null) { flashTarget(src); return }
          const hit = findLatestQuoteSource(pending.quote, seat)
          if (hit !== null) flashTarget(hit.el)
        }
        const onCancel = (ev) => {
          if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation()
          clearReply(sid)
        }
        return h('div', {
          ref: rootRef,
          className: 'kbrx-reply-bar' + (isUser ? ' from-user' : ''),
          'data-kb': 'reply-banner',
          'data-quote-from': isUser ? 'user' : 'assistant',
        },
          h('span', { className: 'kbrx-rq-bar', 'aria-hidden': 'true' }),
          h('button', {
            type: 'button', className: 'kbrx-reply-body',
            title: T('seeOriginal'), 'aria-label': T('replyingTo', { author }) + ' : ' + pending.quote,
            onClick: onJump,
          },
            h('span', { className: 'kbrx-rq-name' }, T('replyingTo', { author })),
            h('span', { className: 'kbrx-rq-text' }, pending.quote)),
          h('button', {
            type: 'button', className: 'kbrx-reply-close',
            'data-kb': 'reply-cancel', title: T('cancelReply'), 'aria-label': T('cancelReply'),
            onClick: onCancel,
          },
            h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true' },
              h('path', { d: 'M4 4l8 8M12 4l-8 8' }))))
      }

      // ── 4. « … »: the row's rarer actions, still there ──────────────────────
      const BRANCH = ':scope > button:not(:first-child):not([data-kb])'
      const MoreMenu = () => {
        const btn = React.useRef(null)
        const [open, setOpen] = React.useState(false)
        const [items, setItems] = React.useState([])
        const row = () => (btn.current !== null ? btn.current.closest('[data-clock="end"]') : null)
        const scan = () => {
          const r = row()
          if (r === null) return []
          const out = []
          const add = r.querySelector('.kbsl-abtn-add')
          if (add !== null) out.push({ key: 'add', label: T('addAction'), el: add })
          const branch = r.querySelector(BRANCH)
          if (branch !== null && branch.getAttribute('aria-disabled') !== 'true') out.push({ key: 'branch', label: T('branch'), el: branch })
          return out
        }
        React.useEffect(() => {
          if (!open) return undefined
          const away = (ev) => { if (btn.current !== null && !btn.current.parentElement.contains(ev.target)) setOpen(false) }
          document.addEventListener('pointerdown', away, true)
          return () => document.removeEventListener('pointerdown', away, true)
        }, [open])
        return h('span', { className: 'kbrx-more', 'data-kb': 'reactions-more' },
          h('button', { ref: btn, type: 'button', className: 'kbrx-btn', title: T('more'), 'aria-label': T('more'), 'aria-expanded': open ? 'true' : 'false', 'data-action-ongoing': open ? '1' : undefined, onClick: () => { setItems(scan()); setOpen(!open) } },
            h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' }, h('circle', { cx: 5, cy: 12, r: 1.5 }), h('circle', { cx: 12, cy: 12, r: 1.5 }), h('circle', { cx: 19, cy: 12, r: 1.5 }))),
          open && items.length > 0 ? h('div', { className: 'kbrx-menu', role: 'menu' }, items.map((it) => h('button', { key: it.key, type: 'button', role: 'menuitem', onClick: () => { setOpen(false); try { it.el.click() } catch (e) { /* gone */ } } }, it.label))) : null)
      }

      // ── 7. Team discussion (`conversation.chat.markdown.fence`, lang `kaby-team`) ──
      // The backend prompt asks for a final fenced block of `Name: short status` lines. This layer renders
      // those declared lines as a collapsed native <details>, labelled as reported and not verified. While
      // streaming, or when the fence is malformed, the engine's plain code block is kept: nothing is invented.
      const TEAM_FENCE_LANG = 'kaby-team'
      const TEAM_MAX_ROWS = 12
      const TEAM_MAX_NAME = 60
      const TEAM_MAX_STATUS = 280
      const TEAM_LINE = /^([^:\n]{1,60}?)\s*:\s*(.{1,280})$/
      /** Pure: parse `Name: status` lines; returns null when any non-empty line does not fit, so callers fall back to raw. */
      const parseTeamFence = (code) => {
        const raw = String(code === undefined || code === null ? '' : code).replace(/\r\n?/g, '\n').trim()
        if (raw === '') return null
        const lines = raw.split('\n').map((line) => line.trim().replace(/^[-*•]\s+/, '')).filter((line) => line !== '')
        if (lines.length === 0 || lines.length > TEAM_MAX_ROWS) return null
        const rows = []
        for (const line of lines) {
          const m = TEAM_LINE.exec(line)
          if (m === null) return null
          const name = m[1].trim()
          const status = m[2].trim()
          if (name === '' || name.length > TEAM_MAX_NAME || status === '' || status.length > TEAM_MAX_STATUS) return null
          rows.push({ name, status })
        }
        return rows.length > 0 ? rows : null
      }
      function TeamDiscussion (props) {
        const code = props !== null && props !== undefined ? props.code : ''
        const streaming = props !== null && props !== undefined && props.streaming === true
        const fallback = props !== null && props !== undefined && props.children !== undefined ? props.children : null
        if (streaming) return fallback
        const rows = parseTeamFence(code)
        if (rows === null) return fallback
        return h('details', { className: 'kbrx-team', 'data-kb': 'team-discussion', 'data-kb-reported': '1' },
          h('summary', { className: 'kbrx-team-summary' },
            h('span', { className: 'kbrx-team-title' }, T('teamTitle')),
            h('span', { className: 'kbrx-team-badge' }, T('teamBadge')),
            h('span', { className: 'kbrx-team-count' }, String(rows.length))),
          h('div', { className: 'kbrx-team-body' },
            h('ul', { className: 'kbrx-team-list' }, rows.map((row, i) => h('li', { key: String(i), className: 'kbrx-team-row' },
              h('span', { className: 'kbrx-team-name' }, row.name),
              h('span', { className: 'kbrx-team-status' }, row.status)))),
            h('p', { className: 'kbrx-team-note' }, T('teamNote'))))
      }

      // ── styles ─────────────────────────────────────────────────────────────
      const DESK = 'html:not([data-kb-msg-actions="tap"]) [data-clock="end"]'
      const USER_FLOW_ROW = '[data-slot="conversation.chat.flow"] > :is([data-chat-flow-kind="user"],[data-chat-flow-kind="steering"],[data-pending-steering],[data-submission-echo])'
      const CSS = [
        // User bubbles: align flush with the composer card (16px wider than the chat text column on each side, desktop & mobile)
        // and drop DSH's ~70% cap on the user stack so long bubbles and reply quotes can span the full composer width.
        USER_FLOW_ROW + '{width:auto;margin-inline:-16px}',
        USER_FLOW_ROW + ' div:has(> [data-message-bubble],> [data-message-attachments]){max-width:100%}',
        USER_FLOW_ROW + ' [data-message-bubble]{box-sizing:border-box;min-width:0;max-width:100%}',
        '.kbrx-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:5px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a93);cursor:pointer}',
        '.kbrx-btn:hover,.kbrx-btn:focus-visible,.kbrx-btn[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,inherit);outline:none}',
        '.kbrx-chips:empty{display:none}',
        '.kbrx-under-answer{order:-1;display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:-4px;margin-bottom:-8px}',
        '.kbrx-under-mine{display:flex;justify-content:flex-end;margin-top:4px}',
        '[data-chat-flow-kind="user"] [data-message-bubble]:has(> .kbrx-under-mine:not(:empty)){position:relative;padding-bottom:16px;margin-bottom:10px}',
        '[data-chat-flow-kind="user"] [data-message-attachments]:has(> .kbrx-under-mine:not(:empty)){position:relative;margin-bottom:10px}',
        '[data-chat-flow-kind="user"] [data-message-bubble] > .kbrx-under-mine,[data-chat-flow-kind="user"] [data-message-attachments] > .kbrx-under-mine{position:absolute;left:0;bottom:-12px;z-index:6;margin-top:0}',
        '.kbrx-pill{display:inline-flex;align-items:center;gap:1px;height:24px;padding:0 8px 0 6px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.22));border-radius:999px;background:var(--dsw-alias-bg-base,#ffffff);box-shadow:0 1px 2px rgba(0,0,0,.1),0 4px 10px rgba(0,0,0,.1);font-size:13px;line-height:1;white-space:nowrap;user-select:none}',
        '.kbrx-chip{display:inline-flex;align-items:center;justify-content:center;height:20px;padding:0 2px;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1;cursor:default}',
        '.kbrx-chip:not(:disabled){cursor:pointer}',
        '.kbrx-chip:not(:disabled):active{transform:scale(.94)}',
        '.kbrx-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:1px}',
        '.kbrx-em{font-size:16px;line-height:1}',
        '.kbrx-pill .kbrx-em{font-size:13px;line-height:1}',
        '.kbrx-total{margin-left:4px;font-size:11.5px;font-weight:500;color:var(--dsw-alias-label-tertiary,#81858c);font-variant-numeric:tabular-nums}',
        '.kbrx-quote{display:flex;align-items:stretch;gap:8px;box-sizing:border-box;width:100%;min-width:0;max-width:100%;margin:0 0 6px;padding:6px 10px 6px 8px;border:0;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 9%,transparent);font:inherit;color:inherit;text-align:left;cursor:pointer;white-space:normal;transition:background-color .1s ease}',
        '.kbrx-quote:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 14%,transparent)}',
        '.kbrx-quote:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:2px}',
        '.kbrx-rq-bar{flex:none;width:3px;border-radius:2px;background:var(--kbrx-rq,var(--dsw-alias-brand-primary-new-color,#4176e6))}',
        '.kbrx-rq-body{display:flex;flex-direction:column;min-width:0;flex:1}',
        '.kbrx-rq-name{font-size:12px;font-weight:600;line-height:16px;color:var(--kbrx-rq,var(--dsw-alias-brand-primary-new-color,#4176e6))}',
        '.kbrx-rq-text{display:block;font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary,#61666b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbrx-quote.from-user{--kbrx-rq:var(--dsw-alias-state-success-primary,#22c55e)}',
        '.kbrx-reply-bar.from-user{--kbrx-rq:var(--dsw-alias-state-success-primary,#22c55e)}',
        '[data-slot="conversation.input.dock"] .kbrx-quote{display:inline-flex;width:auto;max-width:240px;margin:0 6px 0 0;padding:1px 8px 1px 6px;vertical-align:middle}',
        '[data-slot="conversation.input.dock"] .kbrx-quote .kbrx-rq-name{display:none}',
        '[data-chat-flow-kind="user"] [data-message-bubble] :has(> [data-quote-preview]:not([data-removable])),[data-chat-flow-kind="steering"] [data-message-bubble] :has(> [data-quote-preview]:not([data-removable])){display:block;width:100%;min-width:0;margin:0}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable]),[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable]){position:relative;display:flex;flex-direction:column;align-items:stretch;gap:0;box-sizing:border-box;width:100%;min-width:0;max-width:100%;margin:0 0 6px;padding:6px 10px 6px 19px;border:0;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 9%,transparent);color:var(--dsw-alias-label-secondary,#61666b);font-size:13px;line-height:18px;text-align:left;cursor:pointer;white-space:normal;transition:background-color .1s ease}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable]):hover,[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable]):hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 14%,transparent)}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable]):focus-visible,[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable]):focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:2px}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable])::after,[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable])::after{content:"";position:absolute;left:8px;top:6px;bottom:6px;width:3px;border-radius:2px;background:var(--kbrx-rq,var(--dsw-alias-brand-primary-new-color,#4176e6))}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview][data-kb-quote-author]:not([data-removable])::before,[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview][data-kb-quote-author]:not([data-removable])::before{content:attr(data-kb-quote-author);display:block;font-size:12px;font-weight:600;line-height:16px;color:var(--kbrx-rq,var(--dsw-alias-brand-primary-new-color,#4176e6))}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview][data-kb-quote="user"],[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview][data-kb-quote="user"]{--kbrx-rq:var(--dsw-alias-state-success-primary,#22c55e)}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable]) > [aria-hidden="true"]:not([data-quote-preview-text]),[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable]) > [aria-hidden="true"]:not([data-quote-preview-text]){display:none}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable]) [data-quote-preview-text],[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable]) [data-quote-preview-text]{display:block;min-width:0;max-width:100%;font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary,#61666b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '[data-chat-flow-kind="user"] [data-message-bubble] [data-quote-preview]:not([data-removable]):not(:has([data-quote-preview-text])),[data-chat-flow-kind="steering"] [data-message-bubble] [data-quote-preview]:not([data-removable]):not(:has([data-quote-preview-text])){display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbrx-reply-bar{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;max-width:var(--dsh-composer-card-max-width,748.8px);min-width:0;margin:0 auto 6px;padding:7px 8px 7px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.2));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 7%,var(--dsw-alias-bg-base,#ffffff));color:var(--dsw-alias-label-primary,inherit)}',
        '.kbrx-reply-bar > .kbrx-rq-bar{align-self:stretch}',
        '.kbrx-reply-body{display:flex;flex-direction:column;gap:1px;flex:1;min-width:0;padding:0;border:0;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}',
        '.kbrx-reply-body:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:2px;border-radius:6px}',
        '.kbrx-reply-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a93);cursor:pointer}',
        '.kbrx-reply-close:hover,.kbrx-reply-close:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,inherit);outline:none}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote]{position:relative;display:flex;flex-direction:column;gap:0;box-sizing:border-box;max-width:520px;margin:4px 0 8px!important;padding:6px 10px 6px 19px!important;border:0!important;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 9%,transparent);cursor:pointer;transition:background-color .1s ease}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote]:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 14%,transparent)}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:2px}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote]::after{content:"";position:absolute;left:8px;top:6px;bottom:6px;width:3px;border-radius:2px;background:var(--kbrx-rq,var(--dsw-alias-brand-primary-new-color,#4176e6))}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote]::before{content:attr(data-kb-quote-author);display:block;font-size:12px;font-weight:600;line-height:16px;color:var(--kbrx-rq,var(--dsw-alias-brand-primary-new-color,#4176e6))}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote="user"]{--kbrx-rq:var(--dsw-alias-state-success-primary,#22c55e)}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote] > :first-child{margin:0!important;font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary,#61666b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '[data-chat-flow-kind="assistant-step"] blockquote[data-kb-quote] > :not(:first-child){display:none}',
        '.kbrx-flash{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary-new-color,#4176e6) 65%,transparent);outline-offset:6px;border-radius:14px}',
        '.kbrx-note{display:block;margin-top:4px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a93)}',
        '.kbrx-probe{display:none}',
        '.kbrx-pick{position:fixed;z-index:1200;display:flex;flex-direction:column;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:14px;background:var(--dsw-alias-bg-layer-1,#1c1c1f);color:var(--dsw-alias-label-primary,inherit);box-shadow:0 14px 40px rgba(0,0,0,.35)}',
        '.kbrx-search{display:flex;align-items:center;gap:8px;margin:10px;padding:0 10px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.4));border-radius:10px;color:var(--dsw-alias-label-tertiary,#8a8a93)}',
        '.kbrx-search:focus-within{border-color:var(--dsw-alias-brand-primary,#3b82f6)}',
        '.kbrx-search input{flex:1;min-width:0;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:15px;padding:8px 0}',
        '.kbrx-body{flex:1;overflow-y:auto;padding:0 8px 8px;overscroll-behavior:contain}',
        '.kbrx-body h4{position:sticky;top:0;z-index:1;margin:0;padding:6px 6px 4px;font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary,#a1a1aa);background:var(--dsw-alias-bg-layer-1,#1c1c1f)}',
        '.kbrx-grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr))}',
        '.kbrx-cell{height:40px;padding:0;border:0;border-radius:8px;background:transparent;font-size:24px;line-height:1;cursor:pointer}',
        '.kbrx-cell:hover,.kbrx-cell:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));outline:none}',
        '.kbrx-empty{padding:16px 8px;font-size:13px;color:var(--dsw-alias-label-tertiary,#8a8a93)}',
        '.kbrx-hint{min-height:22px;padding:2px 12px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a93);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbrx-tabs{display:flex;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));padding:4px 6px}',
        '.kbrx-tabs button{flex:1;height:36px;border:0;border-radius:8px;background:transparent;font-size:17px;cursor:pointer;filter:grayscale(1);opacity:.75}',
        '.kbrx-tabs button:hover,.kbrx-tabs button:focus-visible{filter:none;opacity:1;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));outline:none}',
        '.kbrx-line,.kbrx-qguard{display:none}',
        ':is([data-chat-flow-kind="user"],[data-chat-flow-kind="steering"]):has([data-kb="reactions-line"]),[data-slot="conversation.chat.flow"] > :is([data-pending-steering],[data-submission-echo]):has([data-kb="reactions-line"]){display:none!important}',
        '[data-queue-dock] li:has([data-kb="reactions-line"]){display:none!important}',
        '[data-queue-dock]:has(li [data-kb="reactions-line"]):not(:has(li:not(:has([data-kb="reactions-line"])))){display:none!important}',
        '[data-slot="conversation.input.dock"]:has([data-kb-queue-all-reactions="1"]) [data-queue-dock]{display:none!important}',
        '[data-queue-dock][data-kb-queue-mixed="1"] > div > button[aria-controls] > span:nth-child(2){font-size:0}',
        '[data-queue-dock][data-kb-queue-mixed="1"] > div > button[aria-controls] > span:nth-child(2)::after{content:var(--kbrx-q-label);font-size:13px}',
        '.kbrx-more{position:relative;display:inline-flex}',
        '.kbrx-menu{position:absolute;bottom:34px;left:0;z-index:30;display:flex;flex-direction:column;min-width:220px;padding:4px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:10px;background:var(--dsw-alias-bg-layer-1,#1c1c1f);box-shadow:0 8px 24px rgba(0,0,0,.25)}',
        '.kbrx-menu button{padding:8px 10px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13.5px;text-align:left;cursor:pointer}',
        '.kbrx-menu button:hover,.kbrx-menu button:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));outline:none}',
        '.kbrx-team{box-sizing:border-box;width:100%;max-width:100%;margin:2px 0 12px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.22));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 4%,transparent);color:var(--dsw-alias-label-primary,inherit);overflow:hidden}',
        '.kbrx-team-summary{display:flex;align-items:center;gap:8px;padding:8px 12px;list-style:none;cursor:pointer;font-size:13px;line-height:18px;user-select:none}',
        '.kbrx-team-summary::-webkit-details-marker{display:none}',
        '.kbrx-team-summary::before{content:"";flex:none;width:6px;height:6px;margin-right:2px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(-45deg);opacity:.6;transition:transform .12s ease}',
        '.kbrx-team[open]> .kbrx-team-summary::before{transform:rotate(45deg)}',
        '.kbrx-team-summary:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}',
        '.kbrx-team-summary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:-2px}',
        '.kbrx-team-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}',
        '.kbrx-team-badge{flex:none;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 8%,transparent);color:var(--dsw-alias-label-secondary,#61666b);font-size:11px;font-weight:600;letter-spacing:.02em;text-transform:uppercase}',
        '.kbrx-team-count{margin-left:auto;flex:none;font-size:12px;font-weight:500;color:var(--dsw-alias-label-tertiary,#81858c);font-variant-numeric:tabular-nums}',
        '.kbrx-team-body{padding:8px 12px 10px 28px;border-top:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 8%,transparent)}',
        '.kbrx-team-list{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none}',
        '.kbrx-team-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;min-width:0;font-size:13px;line-height:19px}',
        '.kbrx-team-name{flex:none;max-width:100%;font-weight:600;overflow-wrap:anywhere}',
        '.kbrx-team-status{flex:1 1 200px;min-width:0;color:var(--dsw-alias-label-secondary,#61666b);overflow-wrap:anywhere}',
        '.kbrx-team-note{margin:8px 0 0;font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-tertiary,#81858c)}',
        // The tidied row, on a computer only (the phone's tap row keeps its own order and sizes).
        DESK + ' [data-kb="reactions-react"]{order:-3}',
        DESK + ' [data-kb="msg-cite"]{order:-2}',
        DESK + ' > button:first-child{order:-1}',
        DESK + ' .kbq-rating{order:5;margin:0;padding:0;border:0;background:transparent}',
        DESK + ' [data-kb="reactions-more"]{order:6}',
        DESK + ' > span:last-child{order:9;margin-left:auto;opacity:.6}',
        DESK + ' .kbq-rating-question{display:none}',
        DESK + ' .kbq-rating:not(:hover):not(:focus-within) .kbq-rating-etoile:not(:first-child){display:none}',
        DESK + ' .kbsl-awrap:has(> .kbsl-abtn-add){display:none}',
        DESK + ' > button:not(:first-child):not([data-kb]){display:none}',
        'html[data-kb-msg-actions="tap"] [data-kb="reactions-more"]{display:none}',
      ].join('\n')

      function apply (ctx) {
        ctx.effect(() => {
          if (typeof document === 'undefined' || document.head === null) return undefined
          const el = document.createElement('style')
          el.setAttribute('data-plugin', '@local/kybernos-reactions')
          el.textContent = CSS
          document.head.appendChild(el)
          return () => { try { el.remove() } catch (e) { /* gone */ } }
        }, 'kybernos-reactions: styles')
        const withSession = (sessionId) => ({ sessionId })
        try {
          ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register(
            { name: 'conversation.chat.assistant-actions', id: 'kybernos-reactions-react', order: 1, label: 'React', inject: withSession }, ReactButton)), 'kybernos-reactions: react under an answer')
          ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register(
            { name: 'conversation.chat.assistant-actions', id: 'kybernos-reactions-more', order: 90, label: 'More' }, MoreMenu)), 'kybernos-reactions: more menu')
        } catch (e) { /* no action row: nothing to add */ }
        try {
          ctx.effect(() => ctx.slots.inject('conversation.chat.user-actions', () => ctx.slots.register(
            { name: 'conversation.chat.user-actions', id: 'kybernos-reactions-mine', order: 1, label: 'Reactions', inject: withSession }, UserChips)), 'kybernos-reactions: agent reactions under the person\'s messages')
        } catch (e) { /* no user row */ }
        try {
          const registerRule = (c) => {
            try {
              const ui = c !== null && c !== undefined && typeof c.get === 'function' ? c.get('uiConversation') : null
              if (ui && ui.userText && typeof ui.userText.register === 'function') {
                ctx.effect(() => ui.userText.register(reactionRule), 'kybernos-reactions: user-text rule kb-react')
                ctx.effect(() => ui.userText.register(quoteRule), 'kybernos-reactions: user-text rule kb-quote')
              }
            } catch (e) { /* plain rendering */ }
          }
          let direct = null
          try { direct = typeof ctx.get === 'function' ? ctx.get('uiConversation') : null } catch (e) { direct = null }
          if (direct !== null && direct !== undefined) registerRule(ctx)
          else if (typeof ctx.inject === 'function') ctx.inject(['uiConversation'], registerRule)
          ctx.effect(() => ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register(
            { name: 'conversation.user.text.node', key: 'kb-react', priority: 200 }, ReactionLine)), 'kybernos-reactions: reaction line')
          ctx.effect(() => ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register(
            { name: 'conversation.user.text.node', key: 'kb-quote', priority: 200 }, QuoteBlock)), 'kybernos-reactions: reply quote block')
        } catch (e) { /* plain rendering */ }
        try {
          ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
            { name: 'conversation.input.dock', id: 'kybernos-reactions-queue-guard', order: 19 }, QueueGuard)), 'kybernos-reactions: queue guard')
          ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
            { name: 'conversation.input.dock', id: 'kybernos-reactions-reply', order: 95 }, ReplyBanner)), 'kybernos-reactions: composer reply banner')
        } catch (e) { /* no input dock */ }
        try {
          ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register(
            { name: 'conversation.chat.markdown.fence', key: TEAM_FENCE_LANG, id: 'kybernos-reactions-team' }, TeamDiscussion)), 'kybernos-reactions: team discussion fence')
        } catch (e) { /* no fence layer: plain code block */ }
        try {
          ctx.effect(() => {
            if (typeof document === 'undefined' || document.body === null) return undefined
            let timer = null
            const run = () => { timer = null; scanAssistantQuotes(document); scanUserQuotes(document) }
            const schedule = () => {
              if (timer !== null) return
              timer = setTimeout(run, 80)
              if (timer !== null && typeof timer === 'object' && typeof timer.unref === 'function') timer.unref()
            }
            const onCiteTrack = (ev) => {
              const target = ev && ev.target
              if (target === null || target === undefined || typeof target.closest !== 'function') return
              const citeBtn = target.closest('[data-kb="msg-cite"]')
              if (citeBtn === null) return
              const tail = citeBtn.closest('[data-chat-flow-kind="turn-tail"]')
              let srcEl = null
              if (tail !== null) {
                const tour = tail.getAttribute('data-chat-turn')
                for (let n = tail.previousElementSibling; n !== null && n.getAttribute('data-chat-turn') === tour; n = n.previousElementSibling) {
                  if (n.getAttribute('data-chat-flow-kind') === 'assistant-step') { srcEl = n; break }
                }
              }
              lastCite = { ts: Date.now(), kind: 'assistant', sourceEl: srcEl }
            }
            const onActivate = (ev) => {
              const target = ev && ev.target
              if (target === null || target === undefined || typeof target.closest !== 'function') return
              const qEl = target.closest('blockquote[data-kb-quote],[data-quote-preview][data-kb-quote]')
              if (qEl === null) return
              if (ev.type === 'keydown') {
                if (ev.key !== 'Enter' && ev.key !== ' ') return
                ev.preventDefault()
              }
              const isNative = qEl.getAttribute('data-quote-preview') !== null
              const row = qEl.closest(isNative ? '[data-chat-flow-kind="user"],[data-chat-flow-kind="steering"]' : '[data-chat-flow-kind="assistant-step"]')
              const qText = isNative ? quoteTextOfEl(qEl) : String(qEl.textContent || '').replace(/\s+/g, ' ').trim()
              const hit = row !== null ? findSourceRow(qText, row) : null
              if (hit !== null) flashTarget(hit.el)
            }
            document.addEventListener('click', onCiteTrack, true)
            document.addEventListener('click', onActivate)
            document.addEventListener('keydown', onActivate)
            let observer = null
            if (typeof MutationObserver === 'function') {
              observer = new MutationObserver(schedule)
              try { observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-streaming'] }) } catch (e) { observer = null }
            }
            scanAssistantQuotes(document)
            scanUserQuotes(document)
            return () => {
              if (timer !== null) clearTimeout(timer)
              if (observer !== null) { try { observer.disconnect() } catch (e) { /* gone */ } }
              document.removeEventListener('click', onCiteTrack, true)
              document.removeEventListener('click', onActivate)
              document.removeEventListener('keydown', onActivate)
            }
          }, 'kybernos-reactions: reply quotes')
        } catch (e) { /* plain blockquotes */ }
      }

      const plugin = { name: 'kybernos-reactions', inject: ['slots'], apply }
      plugin.__test = { S, T, CSS, GROUPS, parseReaction, isReactionText, reactionRule, classifyQueue, QueueGuard, parseLeadingQuote, quoteRule, matchQuoteTarget, findSourceRow, flashTarget, scanAssistantQuotes, scanUserQuotes, quoteTextOfEl, extractDraftQuote, composePendingSend, getReply, setReply, clearReply, isSendButton, ReplyBanner, findUserBubble, targetFor, groupChips, Chips, searchEmojis, ReactButton, UserChips, MoreMenu, ReactionLine, QuoteBlock, Picker, parseTeamFence, TeamDiscussion, TEAM_FENCE_LANG }
      return plugin
    } catch (e) {
      try { console.error('[kybernos-reactions] client disabled:', e) } catch (e2) { /* console gone */ }
      return { name: 'kybernos-reactions', inject: [], apply: () => {} }
    }
  },
})
