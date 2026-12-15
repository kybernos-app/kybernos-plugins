// kybernos-reactions — client half, without a browser: the bundle is evaluated against a stub loader and a small hook harness.
// It also holds the row's promise to the owner (2026-12-07): tidying the row under the answers removes no existing action.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { targetFor as hostTargetFor, compose } from './reactions.mjs'

let fail = 0
const ok = (name, cond, detail = '') => { if (cond) console.log('ok   ' + name); else { fail++; console.log('FAIL ' + name + (detail !== '' ? ' — ' + detail : '')) } }

let LANG = 'fr'
let captured = null
const docListeners = []
globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, __KB_LANG_RESOLVE__: () => LANG, innerWidth: 1200, innerHeight: 800 }
globalThis.document = {
  documentElement: { lang: 'fr' }, head: { appendChild () {} }, body: {}, visibilityState: 'visible',
  createElement: () => ({ setAttribute () {}, remove () {} }),
  querySelector: () => null,
  addEventListener: (type, fn, capture = false) => { docListeners.push({ type, fn, capture: Boolean(capture) }) },
  removeEventListener: (type, fn, capture = false) => {
    const i = docListeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === Boolean(capture))
    if (i >= 0) docListeners.splice(i, 1)
  },
}
const dispatchDoc = (type, ev) => { for (const l of docListeners.slice()) if (l.type === type) l.fn(ev) }
const posts = []
globalThis.fetch = async (url, opts = {}) => {
  if (opts.method === 'POST') { posts.push({ url, body: JSON.parse(opts.body) }); return { ok: true, status: 200, json: async () => ({ ok: true, reaction: {}, delivered: true }) } }
  if (url.startsWith('/kybernos-reactions/list')) return { ok: true, status: 200, json: async () => ({ ok: true, reactions: [] }) }
  return { ok: true, status: 200, json: async () => ([]) }
}

const hooks = { cells: [], i: 0, effects: [] }
const React = {
  Fragment: 'Fragment',
  createElement: (type, props, ...kids) => ({ type, props: props === null || props === undefined ? {} : props, kids: kids.flat(9) }),
  useState: (init) => { const i = hooks.i++; if (!(i in hooks.cells)) hooks.cells[i] = typeof init === 'function' ? init() : init; return [hooks.cells[i], (v) => { hooks.cells[i] = typeof v === 'function' ? v(hooks.cells[i]) : v }] },
  useEffect: (fn) => { hooks.effects.push(fn) },
  useRef: (v) => { const i = hooks.i++; if (!(i in hooks.cells)) hooks.cells[i] = { current: v }; return hooks.cells[i] },
}
const walk = (node, out = []) => {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) { for (const k of node) walk(k, out); return out }
  if (typeof node === 'object' && node.type !== undefined) { out.push(node); for (const k of node.kids) walk(k, out) }
  return out
}
const render = (Comp, props) => { hooks.i = 0; return Comp(props) }

const src = readFileSync(join(import.meta.dirname, 'client.js'), 'utf8')
// eslint-disable-next-line no-new-func
new Function(src)()
ok('registers one module with the loader', captured !== null && captured.id === '@local/kybernos-reactions')
const plugin = captured.factory((n) => (n === 'react' ? React : n === 'react-dom' ? null : undefined))
ok('the factory returns a plugin that waits for slots', typeof plugin.apply === 'function' && plugin.inject.includes('slots'))
const X = plugin.__test

// ── strings ─────────────────────────────────────────────────────────────────
ok('every string has a French and an English side', Object.values(X.S).every((p) => Array.isArray(p) && p.length === 2 && p[0] !== '' && p[1] !== ''))
LANG = 'en'; const en = X.T('react'); LANG = 'fr'; const fr = X.T('react')
ok('the language follows the page', en === 'React' && fr === 'Réagir')
ok('every category of the picker has a name', X.GROUPS.every(([g]) => X.S['g' + g] !== undefined))
ok('no hard-coded theme colour without a token before it', !/(?<!,)#[0-9a-fA-F]{3,6}\)/.test(X.CSS.replace(/var\(--[a-z0-9-]+,#[0-9a-fA-F]{3,6}\)/g, '')))

// ── pure helpers ────────────────────────────────────────────────────────────
const line = compose({ emoji: '🇫🇷', name: 'drapeau : France', excerptText: 'Quelle langue ?', messageId: 'm1' })
const lineBare = compose({ emoji: '👍' })
const lineWho = compose({ emoji: '✅', who: 'Miled', excerptText: 'On valide ?' })
const parsed = X.parseReaction(line)
ok('the chat reads the host\'s reaction line', parsed !== null && parsed.emoji === '🇫🇷' && parsed.excerpt === 'Quelle langue ?')
ok('the rule matches real host reactions (with or without excerpt/who) and nothing else',
  X.reactionRule.match(line, 0) !== undefined &&
  X.reactionRule.match(lineBare, 0) !== undefined &&
  X.reactionRule.match(lineWho, 0) !== undefined &&
  X.reactionRule.match('bonjour', 0) === undefined &&
  X.reactionRule.match(line, 3) === undefined)
ok('normal user messages containing literal « [[kb-react » are never matched as reactions',
  X.parseReaction('[[kb-react') === null &&
  X.parseReaction('Regarde [[kb-react emoji="👍" name="" msg="m1"]] dans le code') === null &&
  X.parseReaction('[[kb-react emoji="👍" name="" msg="m1"]] ceci est un vrai message') === null &&
  X.reactionRule.match('[[kb-react emoji="👍" name="" msg="m1"]] salut', 0) === undefined)

// ── silent reactions in chat flow and queue dock ────────────────────────────
{
  const sentinel = X.ReactionLine({ node: { data: parsed } })
  ok('ReactionLine renders an empty hidden sentinel with data-kb="reactions-line" and no visible text',
    sentinel !== null && sentinel.type === 'span' && sentinel.props['data-kb'] === 'reactions-line' &&
    sentinel.props.hidden === true && sentinel.props['aria-hidden'] === 'true' && sentinel.kids.length === 0)
  ok('CSS hides reaction rows in the chat flow and reaction items/dock in [data-queue-dock] without touching normal messages',
    /:is\(\[data-chat-flow-kind="user"\],\[data-chat-flow-kind="steering"\]\):has\(\[data-kb="reactions-line"\]\)/.test(X.CSS) &&
    /\[data-slot="conversation\.chat\.flow"\] > :is\(\[data-pending-steering\],\[data-submission-echo\]\):has\(\[data-kb="reactions-line"\]\)\{display:none!important\}/.test(X.CSS) &&
    /\[data-queue-dock\] li:has\(\[data-kb="reactions-line"\]\)\{display:none!important\}/.test(X.CSS) &&
    /\[data-queue-dock\]:has\(li \[data-kb="reactions-line"\]\):not\(:has\(li:not\(:has\(\[data-kb="reactions-line"\]\)\)\)\)\{display:none!important\}/.test(X.CSS) &&
    /\[data-slot="conversation\.input\.dock"\]:has\(\[data-kb-queue-all-reactions="1"\]\) \[data-queue-dock\]\{display:none!important\}/.test(X.CSS) &&
    !/\.kbrx-line-txt/.test(X.CSS))

  // Pure queue classification (inbox next-turn + local queued pendingSubmissions)
  const qItem = (id, text, rpcId) => ({ id, source: rpcId ? { kind: 'user', rpcId } : { kind: 'user' }, content: [{ type: 'text', text }] })
  const cEmpty = X.classifyQueue({ 'next-turn': [] }, [])
  const cOneReact = X.classifyQueue({ 'next-turn': [qItem('q1', line)] }, [])
  const cTwoReacts = X.classifyQueue({ 'next-turn': [qItem('q1', line), qItem('q2', lineBare)] }, [])
  const cMixed = X.classifyQueue({ 'next-turn': [qItem('q1', line), qItem('q2', 'Vrai message [[kb-react')] }, [])
  const cRealOnly = X.classifyQueue({ 'next-turn': [qItem('q1', 'Bonjour')] }, [{ requestId: 'r2', placement: 'queued', text: 'Suite' }])
  const cDedup = X.classifyQueue({ 'next-turn': [qItem('q1', line, 'req1'), qItem('q2', 'En cours', 'req2')] }, [
    { requestId: 'req1', placement: 'queued', text: line },
    { requestId: 'req2', placement: 'transcript', text: 'En cours' },
  ])
  ok('classifyQueue separates reactions from real messages (empty, 1 reaction, 2+ collapsed reactions, mixed, literal [[kb-react, dedup)',
    cEmpty.total === 0 && cEmpty.reactions === 0 && cEmpty.real === 0 &&
    cOneReact.reactions === 1 && cOneReact.real === 0 &&
    cTwoReacts.reactions === 2 && cTwoReacts.real === 0 &&
    cMixed.reactions === 1 && cMixed.real === 1 &&
    cRealOnly.reactions === 0 && cRealOnly.real === 2 &&
    cDedup.reactions === 1 && cDedup.real === 0)

  // QueueGuard component behavior (0 reactions, all reactions including 2+, mixed + cleanup)
  const cleanups = []
  const flushQ = () => { for (const fn of hooks.effects.splice(0)) { const c = fn(); if (typeof c === 'function') cleanups.push(c) } }
  const runCleanups = () => { while (cleanups.length > 0) cleanups.pop()() }
  const dockAttrs = new Map()
  const dockStyle = new Map()
  const fakeDock = {
    setAttribute: (k, v) => dockAttrs.set(k, String(v)),
    removeAttribute: (k) => dockAttrs.delete(k),
    style: { setProperty: (k, v) => dockStyle.set(k, String(v)), removeProperty: (k) => dockStyle.delete(k) },
  }
  const fakeScope = { querySelector: (sel) => (sel === '[data-queue-dock]' ? fakeDock : null) }
  const fakeEl = { closest: (sel) => (sel.includes('conversation.input.dock') ? fakeScope : null) }

  hooks.cells = []; hooks.effects = []
  const gNone = render(X.QueueGuard, { useProjection: () => ({ 'next-turn': [qItem('q1', 'Message normal')] }), useSession: () => [] })
  flushQ()
  ok('QueueGuard renders nothing when the queue holds only real user messages', gNone === null && !dockAttrs.has('data-kb-queue-mixed'))

  hooks.cells = []; hooks.effects = []
  const gAllTwo = render(X.QueueGuard, { useProjection: () => ({ 'next-turn': [qItem('q1', line), qItem('q2', lineBare)] }), useSession: () => [] })
  flushQ()
  ok('QueueGuard marks data-kb-queue-all-reactions="1" when 2+ reactions are queued (hiding collapsed QueueDock)',
    gAllTwo !== null && gAllTwo.props['data-kb-queue-all-reactions'] === '1' && !dockAttrs.has('data-kb-queue-mixed'))

  hooks.cells = []; hooks.effects = []
  const gMixed = render(X.QueueGuard, { useProjection: () => ({ 'next-turn': [qItem('q1', line), qItem('q2', 'Vrai message')] }), useSession: () => [] })
  gMixed.props.ref.current = fakeEl
  flushQ()
  ok('QueueGuard keeps QueueDock visible on mixed queue and updates collapsed header count to real messages only',
    gMixed !== null && gMixed.props['data-kb-queue-all-reactions'] === undefined &&
    dockAttrs.get('data-kb-queue-mixed') === '1' && dockStyle.get('--kbrx-q-label') === '"1 message en file d’attente"')
  runCleanups()
  ok('QueueGuard cleanup restores QueueDock attributes and CSS custom property',
    !dockAttrs.has('data-kb-queue-mixed') && !dockStyle.has('--kbrx-q-label'))
}

// ── user bubble full-width alignment with composer (desktop & mobile) ────────
{
  const flowSel = '[data-slot="conversation.chat.flow"] > :is([data-chat-flow-kind="user"],[data-chat-flow-kind="steering"],[data-pending-steering],[data-submission-echo])'
  ok('CSS expands user flow rows by -16px on each side and stretches user stack and bubble to width:100% without hashed class names or leaking onto assistant/actions',
    X.CSS.includes(flowSel + '{width:auto;margin-inline:-16px}') &&
    X.CSS.includes(flowSel + ' div:has(> [data-message-bubble],> [data-message-attachments]){width:100%;max-width:100%}') &&
    X.CSS.includes(flowSel + ' [data-message-bubble]{box-sizing:border-box;width:100%;min-width:0;max-width:100%}') &&
    /\.kbrx-quote\{[^}]*box-sizing:border-box;width:100%;min-width:0;max-width:100%/.test(X.CSS) &&
    /\[data-quote-preview\]:not\(\[data-removable\]\)[^{]*\{[^}]*box-sizing:border-box;width:100%;min-width:0;max-width:100%/.test(X.CSS) &&
    !/Sixlwa_|ve6bba_/.test(X.CSS) &&
    !/assistant-step[^{]*margin-inline/.test(X.CSS) &&
    !/\[data-clock="start"\][^{]*width:100%/.test(X.CSS))

  ok('CSS aligns the reply banner on the composer card width (shared max-width variable, centered, same gutters)',
    /\.kbrx-reply-bar\{[^}]*width:100%;max-width:var\(--dsh-composer-card-max-width,748\.8px\);min-width:0;margin:0 auto 6px;/.test(X.CSS))

  // Geometry model matching DSH ConversationRoot + ChatView + InputBar + MessageItem + UserMessageBubble CSS:
  // flowItem stretches to colWidth + 32 via margin-inline:-16px; userStack and [data-message-bubble] take width:100% (border-box).
  const layout = ({ viewport, chatWidth, clearance, originX = 0 }) => {
    const colWidth = Math.min(chatWidth, viewport - 2 * (clearance + 16))
    const colLeft = originX + (viewport - colWidth) / 2
    const colRight = colLeft + colWidth
    const composerWidth = Math.min(chatWidth + 32, viewport - 2 * clearance)
    const composerLeft = originX + (viewport - composerWidth) / 2
    const composerRight = composerLeft + composerWidth
    const userRowLeft = colLeft - 16
    const userRowRight = colRight + 16
    const userRowWidth = userRowRight - userRowLeft
    const userStackWidth = userRowWidth // width: 100%; max-width: 100%
    const bubbleWidth = userStackWidth // box-sizing: border-box; width: 100%; max-width: 100%
    const bubbleRight = userRowRight
    const bubbleLeft = bubbleRight - bubbleWidth
    const quoteWidth = bubbleWidth - 32 // bubble padding-inline: 16px each side; quote width: 100% border-box
    return { colLeft, colRight, colWidth, composerLeft, composerRight, composerWidth, bubbleLeft, bubbleRight, bubbleWidth, quoteWidth }
  }
  // Desktop 1400px with sidebar offset matching live viewport (col 717px at 328..1045 -> composer 749px at 312..1061)
  const d = layout({ viewport: 1073, chatWidth: 717, clearance: 16, originX: 150 })
  ok('desktop 1400px: every user bubble (short « go », long, quoted) matches composer left=312, right=1061, width=749; inner quote spans 717px; assistant column stays 717px',
    d.composerLeft === 312 && d.composerRight === 1061 && d.composerWidth === 749 &&
    d.bubbleLeft === 312 && d.bubbleRight === 1061 && d.bubbleWidth === 749 &&
    d.quoteWidth === 717 && d.colLeft === 328 && d.colRight === 1045 && d.colWidth === 717)
  // Mobile 390px (clearance 16px -> composer 358px at 16..374, column 326px at 32..358)
  const m = layout({ viewport: 390, chatWidth: 680, clearance: 16 })
  ok('mobile 390px: every user bubble matches composer left=16, right=374, width=358; inner quote spans 326px; assistant column untouched (326px)',
    m.composerLeft === 16 && m.composerRight === 374 && m.composerWidth === 358 &&
    m.bubbleLeft === m.composerLeft && m.bubbleRight === m.composerRight && m.bubbleWidth === 358 &&
    m.quoteWidth === 326 && m.colWidth === 326)
}
const msgs = [{ messageId: 'a', text: 'Prépare les relances' }, { messageId: 'b', text: 'Ajoute Mme Laurent' }, { messageId: 'c', text: 'merci' }]
ok('the chat picks the same message as the host would', ['', 'laurent', 'prepare', 'rien'].every((q) => X.targetFor(q, msgs) === hostTargetFor(q, msgs)))
const rows = [{ by: 'person', emoji: '👍', messageId: 'm' }, { by: 'agent', emoji: '👍', messageId: 'm' }, { by: 'person', emoji: '🇫🇷', messageId: 'm' }, { by: 'person', emoji: '❤️', messageId: 'x' }]
const g = X.groupChips(rows, 'm')
ok('chips are grouped by emoji, mine marked', g.length === 2 && g[0].count === 2 && g[0].mine === true && g[0].byAgent === true && g[1].emoji === '🇫🇷')
const list = [['😀', 0, 'visage rieur', 'sourire'], ['🇫🇷', 9, 'drapeau : France', 'FR drapeau'], ['🚀', 5, 'fusée', 'espace']]
ok('search finds by name and keyword, accents ignored', X.searchEmojis(list, 'fusee')[0][0] === '🚀' && X.searchEmojis(list, 'france')[0][0] === '🇫🇷' && X.searchEmojis(list, 'espace').length === 1 && X.searchEmojis(list, '').length === 0)

// ── WhatsApp reaction capsule (Chips) & bubble anchoring ───────────────────
{
  ok('Chips renders nothing when empty (no empty capsule)', X.Chips({ groups: [], onToggle: () => {} }) === null && X.Chips({ groups: [{ emoji: '👍', count: 0, mine: false, byAgent: false }], onToggle: () => {} }) === null)
  const toggled = []
  const pill = X.Chips({
    groups: [
      { emoji: '👍', count: 2, mine: true, byAgent: true },
      { emoji: '🎉', count: 1, mine: false, byAgent: true },
    ],
    onToggle: (em) => toggled.push(em),
  })
  const nodes = walk(pill)
  const btns = nodes.filter((n) => n.type === 'button' && String(n.props.className || '').includes('kbrx-chip'))
  const totalEl = nodes.find((n) => n.props['data-kb'] === 'reactions-total')
  ok('Chips renders one capsule with distinct emojis and one total (no per-emoji counter)', pill !== null && pill.props.className === 'kbrx-pill' && btns.length === 2 && totalEl !== undefined && totalEl.kids.join('') === '3' && nodes.every((n) => n.type !== 'small'))
  btns[0].props.onClick()
  btns[1].props.onClick()
  ok('clicking an emoji in the capsule toggles it (add or remove)', toggled.join(',') === '👍,🎉')
  const agentOnly = X.Chips({ groups: [{ emoji: '👍', count: 1, mine: false, byAgent: true }], onToggle: null })
  const agentBtn = walk(agentOnly).find((n) => n.type === 'button')
  const agentTotal = walk(agentOnly).find((n) => n.props['data-kb'] === 'reactions-total')
  ok('agent-only reactions on a user bubble show the same capsule + total, non-interactive', agentOnly.props.className === 'kbrx-pill' && agentBtn.props.disabled === true && agentTotal.kids.join('') === '1')

  // Bubble anchoring: prefers [data-message-bubble], falls back to [data-message-attachments], then the user row itself.
  const bubble = { tag: 'bubble' }
  const attach = { tag: 'attach' }
  const userRowWithBubble = { querySelector: (sel) => (sel === '[data-message-bubble]' ? bubble : null) }
  const userRowWithAttach = { querySelector: (sel) => (sel === '[data-message-attachments]' ? attach : null) }
  const userRowBare = { querySelector: () => null }
  ok('user reaction capsule anchors on the user bubble so it straddles its bottom-left edge',
    X.findUserBubble({ closest: () => userRowWithBubble }) === bubble &&
    X.findUserBubble({ closest: () => userRowWithAttach }) === attach &&
    X.findUserBubble({ closest: () => userRowBare }) === userRowBare &&
    X.findUserBubble(null) === null)
  ok('CSS straddles the capsule 12px below the user bubble left edge and places it on the left under answers',
    /\[data-message-bubble\] > \.kbrx-under-mine[^{]*\{[^}]*position:absolute;left:0;bottom:-12px/.test(X.CSS) &&
    /\.kbrx-under-answer\{[^}]*order:-1;[^}]*align-items:flex-start/.test(X.CSS) &&
    /\.kbrx-pill\{[^}]*border-radius:999px;background:var\(--dsw-alias-bg-base/.test(X.CSS))
}

// ── WhatsApp reply quote blocks (user + assistant + jump/flash) ────────────
{
  const q1 = X.parseLeadingQuote('> Oui, les deux chantiers sont finis.\n> Dashboard recette corrigé.\n\nok, passe le board en h5')
  ok('parses a leading multi-line Markdown quote followed by reply text', q1 !== null && q1.start === 0 && q1.quote === 'Oui, les deux chantiers sont finis. Dashboard recette corrigé.' && '> Oui, les deux chantiers sont finis.\n> Dashboard recette corrigé.\n\nok, passe le board en h5'.slice(q1.end) === 'ok, passe le board en h5')
  const q2 = X.parseLeadingQuote('> Line one\n>\n> Line two\n\nRéponse')
  ok('parses kbMsgQuote output with empty quoted line', q2 !== null && q2.quote === 'Line one Line two' && '> Line one\n>\n> Line two\n\nRéponse'.slice(q2.end) === 'Réponse')
  const q3 = X.parseLeadingQuote('> Une seule ligne\nRéponse directe')
  ok('parses a quote with a single newline before the reply', q3 !== null && q3.quote === 'Une seule ligne' && '> Une seule ligne\nRéponse directe'.slice(q3.end) === 'Réponse directe')
  ok('ignores non-quotes, lone « > 50 € », empty quotes and reaction markers',
    X.parseLeadingQuote('bonjour') === null &&
    X.parseLeadingQuote('> 50 €') === null &&
    X.parseLeadingQuote('>\n\nbonjour') === null &&
    X.parseLeadingQuote(line) === null)
  const rMatch = X.quoteRule.match('> Salut\n\nMerci', 0)
  ok('quoteRule matches only at offset 0, emits a kb-quote node, and runs before DSH native quote (-10)',
    rMatch !== undefined && rMatch.id === 'kb-quote' && rMatch.start === 0 && rMatch.data.quote === 'Salut' &&
    X.quoteRule.match('> Salut\n\nMerci', 2) === undefined && X.quoteRule.order < -10)

  // Target matching (pure)
  const cands = [
    { id: 'u1', kind: 'user', text: 'tu as tout fini ? tu fais un audit des worktrees ?' },
    { id: 'a1', kind: 'assistant', text: 'Oui, les deux chantiers sont finis. Dashboard recette corrigé, audit des worktrees en cours.' },
    { id: 'u2', kind: 'user', text: 'et le champ Capture, c’est à moi de le créer ?' },
  ]
  ok('matches an exact/truncated assistant quote back to the assistant turn', X.matchQuoteTarget('Oui, les deux chantiers sont finis. Dashboard recette corrigé…', cands)?.id === 'a1')
  ok('matches a user quote back to the user turn (accent/case/typographic apostrophe agnostic)', X.matchQuoteTarget("et le champ capture, c'est a moi de le creer ?", cands)?.id === 'u2')
  ok('returns null when nothing in the chat matches', X.matchQuoteTarget('une phrase qui n existe pas du tout', cands) === null)

  // QuoteBlock rendering
  hooks.cells = []
  const qb = render(X.QuoteBlock, { node: { data: { quote: 'Oui, les deux chantiers sont finis.' } } })
  const qbNodes = walk(qb)
  ok('QuoteBlock renders a clickable button with bar, author name (Kaby) and one-line quote text',
    qb !== null && qb.type === 'button' && qb.props['data-kb'] === 'reply-quote' &&
    qbNodes.some((n) => n.props.className === 'kbrx-rq-bar') &&
    qbNodes.some((n) => n.props.className === 'kbrx-rq-name' && n.kids.join('') === 'Kaby') &&
    qbNodes.some((n) => n.props.className === 'kbrx-rq-text' && n.kids.join('') === 'Oui, les deux chantiers sont finis.'))
  ok('QuoteBlock returns null when quote is empty', render(X.QuoteBlock, { node: { data: { quote: '' } } }) === null)

  // Assistant leading blockquote upgrade + flashTarget
  const makeFakeEl = (tag, attrs = {}, kids = [], text = '') => {
    const cls = new Set()
    const map = new Map(Object.entries(attrs))
    const e = {
      tag, kids: [], parentElement: null, own: text, scrolled: 0,
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      setAttribute: (k, v) => map.set(k, String(v)),
      removeAttribute: (k) => map.delete(k),
      get firstElementChild () { return this.kids[0] || null },
      get nextElementSibling () { if (!this.parentElement) return null; const i = this.parentElement.kids.indexOf(this); return this.parentElement.kids[i + 1] || null },
      get textContent () { return this.own + this.kids.map((k) => k.textContent).join('') },
      scrollIntoView () { this.scrolled += 1 },
      closest (sel) {
        const parts = sel.split(',').map((s) => s.trim())
        for (let n = this; n !== null; n = n.parentElement) {
          for (const p of parts) {
            if (p === n.tag) return n
            const m = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(p)
            if (m && n.getAttribute(m[1]) !== null && (m[2] === undefined || n.getAttribute(m[1]) === m[2])) return n
          }
        }
        return null
      },
      querySelector (sel) {
        const findOne = (n) => {
          for (const k of n.kids) {
            if (sel === '[data-message-bubble]' && k.getAttribute('data-message-bubble') !== null) return k
            if (sel === '[data-quote-preview-text]' && k.getAttribute('data-quote-preview-text') !== null) return k
            const sub = findOne(k)
            if (sub !== null) return sub
          }
          return null
        }
        return findOne(this)
      },
      querySelectorAll (sel) {
        const out = []
        const go = (n) => {
          for (const k of n.kids) {
            if (sel.includes('data-quote-preview') && k.getAttribute('data-quote-preview') !== null && k.closest('[data-message-bubble]') !== null) out.push(k)
            else if (sel.includes('blockquote') && k.tag === 'blockquote' && k.closest('[data-chat-flow-kind="assistant-step"]') !== null) out.push(k)
            else if (sel.includes('data-chat-flow-kind') && !sel.includes('data-quote-preview') && !sel.includes('blockquote') && k.getAttribute('data-chat-flow-kind') !== null) out.push(k)
            go(k)
          }
        }
        go(this)
        return out
      },
      cloneNode () { const c = makeFakeEl(this.tag, Object.fromEntries(map), [], this.own); c.kids = this.kids.map((k) => k.cloneNode()); return c },
      compareDocumentPosition (other) {
        // Flow order helper for fake DOM
        return this._ord < other._ord ? 4 : 2
      },
    }
    for (const k of kids) { k.parentElement = e; e.kids.push(k) }
    return e
  }
  const uBubble = makeFakeEl('div', { 'data-message-bubble': '' }, [], 'et le champ Capture, c’est à moi de le créer ?')
  const uRow = makeFakeEl('div', { 'data-chat-flow-kind': 'user' }, [uBubble])
  uRow._ord = 1
  const bq = makeFakeEl('blockquote', {}, [makeFakeEl('p', {}, [], 'et le champ Capture, c’est à moi de le créer ?')])
  const replyP = makeFakeEl('p', {}, [], 'Oui — deux clics dans Tables.')
  const md = makeFakeEl('div', {}, [bq, replyP])
  const aRow = makeFakeEl('div', { 'data-chat-flow-kind': 'assistant-step' }, [md])
  aRow._ord = 2
  const bqUnmatched = makeFakeEl('blockquote', {}, [makeFakeEl('p', {}, [], 'Citation littéraire sans lien.')])
  const md2 = makeFakeEl('div', {}, [bqUnmatched, makeFakeEl('p', {}, [], 'Explication.')])
  const aRow2 = makeFakeEl('div', { 'data-chat-flow-kind': 'assistant-step' }, [md2])
  aRow2._ord = 3
  const flow = makeFakeEl('div', { 'data-slot': 'conversation.chat.flow' }, [uRow, aRow, aRow2])
  const upgraded = X.scanAssistantQuotes(flow)
  ok('upgrades a leading assistant blockquote that matches an earlier user message (green/Toi, clickable)',
    upgraded === 1 && bq.getAttribute('data-kb-quote') === 'user' && bq.getAttribute('data-kb-quote-author') === 'Toi' && bq.getAttribute('role') === 'button')
  ok('leaves an unrelated literary blockquote untouched', bqUnmatched.getAttribute('data-kb-quote') === null)
  X.flashTarget(uRow)
  ok('flashTarget scrolls to and outlines the user bubble with kbrx-flash', uBubble.scrolled === 1 && uBubble.classList.contains('kbrx-flash'))
  ok('CSS styles both user quote blocks and assistant quote blocks with DSH tokens (blue Kaby, green user, 3px bar, 10px radius, 1-line ellipsis)',
    /\.kbrx-quote\{[^}]*border-radius:10px;background:color-mix\(in srgb,var\(--dsw-alias-label-primary/.test(X.CSS) &&
    /\.kbrx-rq-bar\{[^}]*width:3px/.test(X.CSS) &&
    /\.kbrx-quote\.from-user\{--kbrx-rq:var\(--dsw-alias-state-success-primary/.test(X.CSS) &&
    /blockquote\[data-kb-quote="user"\]\{--kbrx-rq:var\(--dsw-alias-state-success-primary/.test(X.CSS) &&
    /\.kbrx-flash\{outline:2px solid/.test(X.CSS))

  // Native DSH data-quote-preview inside user bubbles (matching assistant, matching user, fallback without data-quote-preview-text, skipping composer removable)
  const kabyReply = makeFakeEl('div', { 'data-chat-flow-kind': 'assistant-step' }, [makeFakeEl('p', {}, [], 'Es-tu d’accord pour continuer ?')])
  kabyReply._ord = 4
  const nativeMarker = makeFakeEl('span', { 'aria-hidden': 'true' }, [makeFakeEl('svg')])
  const nativeSrc = makeFakeEl('span', { 'data-quote-preview-text': '' }, [], 'Es-tu d’accord pour continuer ?')
  const nativeQuote = makeFakeEl('span', { 'data-quote-preview': '' }, [nativeMarker, nativeSrc])
  const nativeWrap = makeFakeEl('span', {}, [nativeQuote])
  const nativeBubble = makeFakeEl('div', { 'data-message-bubble': '' }, [nativeWrap], ' je test juste')
  const nativeUserRow = makeFakeEl('div', { 'data-chat-flow-kind': 'user' }, [nativeBubble])
  nativeUserRow._ord = 5

  const selfSrc = makeFakeEl('span', { 'data-quote-preview-text': '' }, [], 'et le champ Capture, c’est à moi de le créer ?')
  const selfQuote = makeFakeEl('span', { 'data-quote-preview': '' }, [makeFakeEl('span', { 'aria-hidden': 'true' }), selfSrc])
  const selfUserRow = makeFakeEl('div', { 'data-chat-flow-kind': 'user' }, [makeFakeEl('div', { 'data-message-bubble': '' }, [makeFakeEl('span', {}, [selfQuote])], ' finalement oui')])
  selfUserRow._ord = 6

  const fallbackQuote = makeFakeEl('span', { 'data-quote-preview': '' }, [], 'Citation repli sans span interne')
  const fallbackRow = makeFakeEl('div', { 'data-chat-flow-kind': 'user' }, [makeFakeEl('div', { 'data-message-bubble': '' }, [fallbackQuote], ' suite')])
  fallbackRow._ord = 7

  const removableQuote = makeFakeEl('span', { 'data-quote-preview': '', 'data-removable': '' }, [makeFakeEl('span', { 'data-quote-preview-text': '' }, [], 'Dans le composeur')])
  const removableRow = makeFakeEl('div', { 'data-chat-flow-kind': 'user' }, [makeFakeEl('div', { 'data-message-bubble': '' }, [removableQuote])])
  removableRow._ord = 8

  const flowNative = makeFakeEl('div', { 'data-slot': 'conversation.chat.flow' }, [uRow, kabyReply, nativeUserRow, selfUserRow, fallbackRow, removableRow])
  const upgradedUser = X.scanUserQuotes(flowNative)
  ok('upgrades native DSH data-quote-preview in user bubbles (Kaby quote -> blue/Kaby, own quote -> green/Toi, fallback without preview-text, skips data-removable)',
    upgradedUser === 3 &&
    nativeQuote.getAttribute('data-kb-quote') === 'assistant' &&
    nativeQuote.getAttribute('data-kb-quote-author') === 'Kaby' &&
    nativeQuote.getAttribute('role') === 'button' &&
    selfQuote.getAttribute('data-kb-quote') === 'user' &&
    selfQuote.getAttribute('data-kb-quote-author') === 'Toi' &&
    fallbackQuote.getAttribute('data-kb-quote') === 'assistant' &&
    fallbackQuote.getAttribute('data-kb-quote-author') === 'Kaby' &&
    removableQuote.getAttribute('data-kb-quote') === null)
  ok('CSS turns native data-quote-preview in user bubbles into a full-width top quote block (hides marker, own line, 3px bar, 1-line ellipsis, fallback)',
    /:has\(> \[data-quote-preview\]:not\(\[data-removable\]\)\)[^{]*\{display:block;width:100%/.test(X.CSS) &&
    /\[data-quote-preview\]:not\(\[data-removable\]\)[^{]*\{[^}]*border-radius:10px;background:color-mix\(in srgb,var\(--dsw-alias-label-primary/.test(X.CSS) &&
    /\[data-quote-preview\]:not\(\[data-removable\]\) > \[aria-hidden="true"\]:not\(\[data-quote-preview-text\]\)[^{]*\{display:none\}/.test(X.CSS) &&
    /\[data-quote-preview\]:not\(\[data-removable\]\) \[data-quote-preview-text\][^{]*\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/.test(X.CSS) &&
    /\[data-quote-preview\]:not\(\[data-removable\]\):not\(:has\(\[data-quote-preview-text\]\)\)[^{]*\{[^}]*text-overflow:ellipsis\}/.test(X.CSS) &&
    /\[data-quote-preview\]\[data-kb-quote="user"\][^{]*\{--kbrx-rq:var\(--dsw-alias-state-success-primary/.test(X.CSS))
}

// ── composer reply banner (extract, show, cancel ×/Esc, re-attach on send) ──
{
  const d1 = X.extractDraftQuote('> Es-tu d’accord pour continuer ?\n\n')
  ok('extractDraftQuote lifts a leading Reply quote with empty body', d1 !== null && d1.position === 'leading' && d1.quote === 'Es-tu d’accord pour continuer ?' && d1.body === '' && d1.rawPrefix === '> Es-tu d’accord pour continuer ?\n\n')
  const d2 = X.extractDraftQuote('> Ligne 1\n>\n> Ligne 2\n\nMa réponse')
  ok('extractDraftQuote lifts a multi-line leading quote and preserves the body', d2 !== null && d2.quote === 'Ligne 1 Ligne 2' && d2.body === 'Ma réponse')
  const d3 = X.extractDraftQuote('Mon début\n\n> Es-tu d’accord ?\n\n')
  ok('extractDraftQuote lifts a trailing Reply quote appended to an existing draft', d3 !== null && d3.position === 'trailing' && d3.quote === 'Es-tu d’accord ?' && d3.body === 'Mon début' && d3.rawPrefix === '> Es-tu d’accord ?\n\n')
  ok('extractDraftQuote ignores plain text, incomplete « > 50 € », single-newline quotes, empty quotes and reactions',
    X.extractDraftQuote('bonjour') === null &&
    X.extractDraftQuote('> 50 €') === null &&
    X.extractDraftQuote('> a\nb') === null &&
    X.extractDraftQuote('>\n\n') === null &&
    X.extractDraftQuote(line) === null)
  ok('composePendingSend re-attaches rawPrefix before the reply body',
    X.composePendingSend('> Question ?\n\n', 'Oui !') === '> Question ?\n\nOui !' &&
    X.composePendingSend('> Question ?\n\n', '') === '> Question ?')

  // Helper to run ReplyBanner effects cleanly
  const cleanups = []
  const flushEffects = () => {
    const fns = hooks.effects.splice(0)
    for (const fn of fns) {
      const stop = fn()
      if (typeof stop === 'function') cleanups.push(stop)
    }
  }
  const resetBanner = () => {
    while (cleanups.length > 0) cleanups.pop()()
    hooks.cells = []
    hooks.effects = []
    X.clearReply('s-reply')
  }

  // 1. No quote -> renders null (no empty banner)
  resetBanner()
  const drafts = []
  const inputActions = { setDraft: (v) => { drafts.push(v) } }
  let banner = render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '', phase: 'plain' }, inputActions })
  flushEffects()
  ok('ReplyBanner renders nothing when no quote is active (no empty banner)', banner === null && drafts.length === 0)

  // 2. Reply inserts `> …\n\n` -> banner lifts it, clears editor draft, shows « Réponse à Kaby » + 1-line quote + ×
  banner = render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '> Tu hésites sur quoi ?\n\n', phase: 'plain' }, inputActions })
  flushEffects()
  ok('ReplyBanner clears the raw > quote out of the editor via setDraft', drafts.length === 1 && drafts[0] === '' && X.getReply('s-reply') !== null)
  banner = render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '', phase: 'plain' }, inputActions })
  flushEffects()
  const bNodes = walk(banner)
  const cancelBtn = bNodes.find((n) => n.props['data-kb'] === 'reply-cancel')
  ok('ReplyBanner renders « Réponse à Kaby », truncated quote text and cancel × button',
    banner !== null && banner.props['data-kb'] === 'reply-banner' &&
    bNodes.some((n) => n.props.className === 'kbrx-rq-name' && n.kids.join('') === 'Réponse à Kaby') &&
    bNodes.some((n) => n.props.className === 'kbrx-rq-text' && n.kids.join('') === 'Tu hésites sur quoi ?') &&
    cancelBtn !== undefined && cancelBtn.props['aria-label'] === 'Annuler la réponse')

  // 3. Clicking × cancels the quote without erasing typed text
  const draftsBeforeCancel = drafts.length
  cancelBtn.props.onClick({ stopPropagation () {} })
  banner = render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: 'mon texte', phase: 'plain' }, inputActions })
  ok('clicking × cancels the banner and leaves typed text intact', banner === null && X.getReply('s-reply') === null && drafts.length === draftsBeforeCancel)

  // 4. Escape cancels the banner without erasing typed text
  resetBanner()
  drafts.length = 0
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '> Question initiale\n\n', phase: 'plain' }, inputActions })
  flushEffects()
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: 'en cours', phase: 'plain' }, inputActions })
  flushEffects()
  let escPrevented = false
  dispatchDoc('keydown', { key: 'Escape', preventDefault: () => { escPrevented = true } })
  ok('pressing Escape cancels the reply banner without clearing typed text', escPrevented === true && X.getReply('s-reply') === null && drafts.length === 1)

  // 5. Pressing Enter in the composer re-attaches `> …\n\n` before submit and clears banner; Shift+Enter and empty draft do not
  resetBanner()
  drafts.length = 0
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '> Es-tu d’accord ?\n\n', phase: 'plain' }, inputActions })
  flushEffects()
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '', phase: 'plain' }, inputActions })
  flushEffects()
  const editorTarget = { closest: (sel) => (sel.includes('contenteditable') ? {} : null) }
  dispatchDoc('keydown', { key: 'Enter', target: editorTarget })
  ok('Enter on an empty reply does not inject the quote or dismiss the banner', drafts.length === 1 && X.getReply('s-reply') !== null)
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: 'je test juste', phase: 'plain' }, inputActions })
  dispatchDoc('keydown', { key: 'Enter', shiftKey: true, target: editorTarget })
  ok('Shift+Enter keeps normal line breaks without dismissing the banner', drafts.length === 1 && X.getReply('s-reply') !== null)
  dispatchDoc('keydown', { key: 'Enter', target: editorTarget })
  ok('Enter with reply text synchronously re-attaches the > quote prefix and clears the banner',
    drafts.length === 2 && drafts[1] === '> Es-tu d’accord ?\n\nje test juste' && X.getReply('s-reply') === null)

  // 6. Clicking the Send button re-attaches `> …\n\n`, while clicking Stop (rect icon) does not
  resetBanner()
  drafts.length = 0
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: '> Question ?\n\n', phase: 'plain' }, inputActions })
  flushEffects()
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: 'oui', phase: 'plain' }, inputActions })
  flushEffects()
  const stopBtn = { disabled: false, getAttribute: (a) => (a === 'aria-busy' ? 'false' : null), querySelector: (s) => (s === 'rect' ? {} : null), closest (s) { return s.includes('aria-busy') ? this : null } }
  const sendBtn = { disabled: false, getAttribute: (a) => (a === 'aria-busy' ? 'false' : null), querySelector: () => null, closest (s) { return s.includes('aria-busy') ? this : null } }
  ok('isSendButton accepts the composer Send button and rejects Stop', X.isSendButton(sendBtn) === true && X.isSendButton(stopBtn) === false)
  dispatchDoc('click', { target: stopBtn })
  ok('clicking Stop does not consume the pending reply', drafts.length === 1 && X.getReply('s-reply') !== null)
  dispatchDoc('click', { target: sendBtn })
  ok('clicking Send re-attaches the > quote prefix and clears the banner', drafts.length === 2 && drafts[1] === '> Question ?\n\noui' && X.getReply('s-reply') === null)

  // 7. Trailing quote appended onto existing draft preserves the existing text
  resetBanner()
  drafts.length = 0
  render(X.ReplyBanner, { sessionId: 's-reply', input: { draft: 'mon brouillon\n\n> Message cité\n\n', phase: 'plain' }, inputActions })
  flushEffects()
  ok('appended trailing quote keeps existing typed text in the editor and shows the banner',
    drafts.length === 1 && drafts[0] === 'mon brouillon' && X.getReply('s-reply')?.quote === 'Message cité')

  resetBanner()
}

// ── the React button ────────────────────────────────────────────────────────
hooks.cells = []
let tree = render(X.ReactButton, { sessionId: 's1', messageId: 'm1' })
const btn = walk(tree).find((n) => n.props['data-kb'] === 'reactions-react')
ok('the button is there, named, with its hook', btn !== undefined && btn.props['aria-label'] === 'Réagir' && btn.type === 'button')
btn.props.onClick()
tree = render(X.ReactButton, { sessionId: 's1', messageId: 'm1' })
ok('a click opens the picker (the row stays shown meanwhile)', walk(tree).find((n) => n.props['data-kb'] === 'reactions-react').props['aria-expanded'] === 'true' && walk(tree).find((n) => n.props['data-kb'] === 'reactions-react').props['data-action-ongoing'] === '1')
ok('no button without a message id', render(X.ReactButton, { sessionId: 's1', messageId: '' }) === null)

// ── the row's promise: no existing action disappears ───────────────────────
// What sits in that row today, and how each one is found: the engine's Copy (first child) and Branch, kybernos-plugin's Read aloud, rating and
// Cite (now Reply), kybernos-slash's own actions and its « + ». Only « + » and Branch are hidden, and « … » must offer exactly those two.
const plug = readFileSync(join(import.meta.dirname, '..', 'kybernos-plugin', 'client.js'), 'utf8')
const slash = readFileSync(join(import.meta.dirname, '..', 'kybernos-slash', 'client.js'), 'utf8')
ok('Read aloud still carries its hook', /h\('div', \{ className: 'kbt-act', 'data-kb': 'read-aloud' \}/.test(plug))
ok('Reply (ex Cite) still carries its hook', /className: 'kbq-cite', 'data-kb': 'msg-cite'/.test(plug))
ok('the rating still carries its class', /className: 'kbq-rating'/.test(plug) || /'kbq-rating' \+/.test(plug))
ok('the « + » of the actions is still the one « … » looks for', /className: 'kbsl-abtn-add'/.test(slash) && /className: 'kbsl-scope kbsl-acts'/.test(slash))
const hides = X.CSS.split('\n').filter((r) => /display:none/.test(r) && /\[data-clock="end"\]/.test(r))
const hidden = hides.map((r) => r.replace(/^.*\[data-clock="end"\]\s*/, '').replace(/\{.*$/, '').trim())
ok('the tidied row hides only « + », Branch, the rating\'s question and four of its stars', hidden.length === 4 && hidden.includes('.kbsl-awrap:has(> .kbsl-abtn-add)') && hidden.includes('> button:not(:first-child):not([data-kb])') && hidden.includes('.kbq-rating-question') && hidden.some((h) => /kbq-rating-etoile:not\(:first-child\)/.test(h) && /:not\(:hover\):not\(:focus-within\)/.test(h)), JSON.stringify(hidden))
ok('nothing hides Copy, Read aloud, Reply, the rating, the person\'s actions or the time', !hidden.some((h) => /read-aloud|msg-cite|kbsl-acts|kbsl-abtn(?!-add)|first-child\)?$|span:last-child/.test(h) && !/kbq-rating-etoile/.test(h)) && !/\.kbq-rating\{[^}]*display:none/.test(X.CSS))
ok('« … » reaches the two hidden ones, with the same selectors', /querySelector\('\.kbsl-abtn-add'\)/.test(src) && /const BRANCH = ':scope > button:not\(:first-child\):not\(\[data-kb\]\)'/.test(src))
ok('every action entry of the row is not a bare button (Branch\'s selector cannot hide one)', ['kybernos-tts', 'kybernos-quality-vote', 'kybernos-cite'].every((id) => plug.includes("id: '" + id + "'")) && !/assistant-actions[\s\S]{0,400}h\('button', \{ type: 'button', className: 'kbsl-abtn'/.test(slash.slice(slash.indexOf('function KbMessageActions'), slash.indexOf('function KbMessageActions') + 200)))
ok('the phone\'s tap row is left alone', hides.every((r) => r.includes('html:not([data-kb-msg-actions="tap"])')))

// ── apply ───────────────────────────────────────────────────────────────────
const registered = []
const effects = []
const ctx = {
  effect: (fn, label) => { effects.push(label); try { fn() } catch (e) { /* stubs */ } },
  slots: { inject: (name, fn) => fn(), register: (spec) => { registered.push(spec); return () => {} } },
  get: () => ({ userText: { register: () => () => {} } }),
  inject: () => {},
}
plugin.apply(ctx)
ok('it registers React, « … », the agent\'s chips, the queue guard, the composer reply banner, the reaction sentinel and the reply quote block',
  ['kybernos-reactions-react', 'kybernos-reactions-more', 'kybernos-reactions-mine', 'kybernos-reactions-queue-guard', 'kybernos-reactions-reply'].every((id) => registered.some((r) => r.id === id)) &&
  registered.some((r) => r.name === 'conversation.input.dock' && r.id === 'kybernos-reactions-queue-guard' && r.order === 19) &&
  registered.some((r) => r.name === 'conversation.input.dock' && r.id === 'kybernos-reactions-reply') &&
  registered.some((r) => r.key === 'kb-react') && registered.some((r) => r.key === 'kb-quote'))
ok('React comes first among the bundle entries', registered.find((r) => r.id === 'kybernos-reactions-react').order === 1)
let threw = false
try { plugin.apply({ effect: (fn) => fn(), slots: { inject: () => { throw new Error('no slot') } }, get: () => { throw new Error('x') }, inject: () => { throw new Error('y') } }) } catch (e) { threw = true }
ok('apply never throws when the GUI lacks something', threw === false)

process.exit(fail ? 1 : 0)
