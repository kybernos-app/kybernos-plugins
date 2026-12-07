// Reactions and quoted replies through the person's own bots (Telegram, WhatsApp), in the same words as in the chat.
//
// Coming in: a reaction under one of Kaby's messages becomes the line kybernos-reactions/reactions.mjs `compose` writes (test-local-react.mjs keeps the two equal), and a
// message that answers one of Kaby's starts with a `> ` quote of it. Going out: an answer of Kaby that starts with a quote line is sent as a native reply to the person's message
// it quotes, and a reaction Kaby makes with the `react` tool (announced on the `kybernos.reactions` bus) becomes a native reaction.
//
// Pure: no network, no disk. What was said is kept in memory only (the last few messages each way), never written: after a restart a reaction to an older message reaches
// Kaby without its excerpt, and still as a reaction.

export const EXCERPT_MAX = 280
export const KEEP = 40

const INVISIBLE = /[\u200b-\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u00ad]/g
const clean = (value) => String(value === undefined || value === null ? '' : value).replace(INVISIBLE, '')

/** A short excerpt of a message, on one line. */
export function excerpt (text, max = EXCERPT_MAX) {
  const flat = clean(text).replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim() + '…'
}

const attr = (value) => clean(value).replace(/["[\]\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)

/** The same text as kybernos-reactions' `compose`: the marker line the chat draws small, then the sentence the agent reads. */
export function compose ({ emoji, name = '', excerptText = '', messageId = '', who = '' }) {
  const label = attr(name)
  const quote = excerpt(excerptText)
  const person = attr(who) || 'The person'
  const marker = `[[kb-react emoji="${attr(emoji)}" name="${label}" msg="${attr(messageId)}"]]`
  const said = `${person} reacted ${emoji.trim()}${label !== '' ? ` (${label})` : ''} to your message${quote !== '' ? `: « ${quote} »` : '.'}`
  return marker + '\n' + said + '\nRead this reaction as their answer to that message, and act on it. If its meaning there is unclear, ask in one short question.'
}

/** A message that answers another one: the quoted words first, as a `> ` line, then the message. */
export function withQuote (text, quotedText) {
  const q = excerpt(quotedText)
  return q === '' ? text : '> ' + q + '\n\n' + text
}

/** An answer of Kaby that opens with `> ` lines: `{ quote, body }`; otherwise the quote is empty and the body is the answer. */
export function splitQuote (answer) {
  const lines = String(answer === undefined || answer === null ? '' : answer).replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length && /^\s*>/.test(lines[i])) i += 1
  if (i === 0) return { quote: '', body: String(answer ?? '') }
  const body = lines.slice(i).join('\n').trim()
  if (body === '') return { quote: '', body: String(answer ?? '') }
  return { quote: lines.slice(0, i).map((l) => l.replace(/^\s*>\s?/, '')).join(' ').trim(), body }
}

const norm = (t) => clean(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u00ab\u00bb"\u201c\u201d\u2026]/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * The last few messages of one chat, each way, in memory: `add(dir, id, text)` with dir `in` (the person's) or `out` (Kaby's), `text(id)`, and `find(quote)`: the id of
 * the person's message those words come from (its start, or words inside it), else their latest message. Ids are what the app gives (a number for Telegram, a string for WhatsApp).
 */
export function createLog (keep = KEEP) {
  const rows = []
  return {
    add (dir, id, text) {
      if (id === undefined || id === null || id === '') return
      rows.push({ dir, id: String(id), text: String(text ?? '') })
      if (rows.length > keep * 2) rows.splice(0, rows.length - keep * 2)
    },
    text (id) { const r = rows.find((x) => x.id === String(id)); return r === undefined ? '' : r.text },
    find (quote) {
      const mine = rows.filter((r) => r.dir === 'in')
      if (mine.length === 0) return null
      const q = norm(String(quote ?? '').replace(/\u2026$/, ''))
      if (q !== '') {
        for (let i = mine.length - 1; i >= 0; i--) { const t = norm(mine[i].text); if (t.startsWith(q) || (q.length >= 8 && t.includes(q))) return mine[i].id }
      }
      return mine[mine.length - 1].id
    },
  }
}

/** Listens to Kaby's reactions (kybernos-reactions' bus) for one conversation. Returns the function that stops listening. */
export function onKabyReaction (sessionOf, act) {
  const KEY = Symbol.for('kybernos.reactions')
  try {
    if (globalThis[KEY] === undefined || globalThis[KEY] === null || !(globalThis[KEY].listeners instanceof Set)) globalThis[KEY] = { listeners: new Set() }
    const listen = (e) => {
      if (e === null || typeof e !== 'object' || e.by !== 'agent' || typeof e.emoji !== 'string') return
      const sid = sessionOf()
      if (sid === null || sid === undefined || e.sessionId !== sid) return
      Promise.resolve().then(() => act(e)).catch(() => { /* a native reaction is only a nicety */ })
    }
    globalThis[KEY].listeners.add(listen)
    return () => { try { globalThis[KEY].listeners.delete(listen) } catch (e) { /* gone */ } }
  } catch (e) { return () => {} }
}
