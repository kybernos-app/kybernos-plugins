// kybernos-reactions — the pure part: what a reaction is, how it is stored, what the agent reads. No DSH, no network: the disk is injected,
// so test-host.mjs runs it without the engine.
//
// A reaction is an answer. The person puts any emoji on one of the agent's messages; the agent receives one short message that names the emoji,
// what it is called, and the words it was put on, and decides itself what it means there (🇫🇷 under a language question = French). No emoji
// has a fixed meaning in code. The agent can react too (tool `react`), on one of the person's messages.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const MAX_PER_SESSION = 300
export const EXCERPT_MAX = 280
const INVISIBLE = /[​-‌‎‏‪-‮⁠-⁤⁦-⁩﻿­]/g

/** Text with the invisible and bidi characters taken out (they can hide words from the person reading the chat). ZWJ (U+200D) stays: emojis use it. */
export const clean = (value) => String(value === undefined || value === null ? '' : value).replace(INVISIBLE, '')

/** One emoji, or a few (a flag is two characters, a family several joined ones): pictographs only, no letters, no markup. */
export function isEmoji (value) {
  if (typeof value !== 'string') return false
  const v = value.trim()
  if (v === '' || v.length > 32) return false
  if (/[A-Za-z0-9<>"'`\\\s[\]{}]/.test(v)) return false
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(v)
}

/** A short excerpt on one line, cut on a word, with an ellipsis when cut. */
export function excerpt (text, max = EXCERPT_MAX) {
  const flat = clean(text).replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim() + '…'
}

/** Attribute-safe: cannot close the marker or start a line. */
const attr = (value) => clean(value).replace(/["[\]\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)

const MARKER_RE = /^\[\[kb-react\s+([^\]]*)\]\]\s*\n?/

/**
 * The exact text handed to the session: a machine line the chat turns into a small reaction line, then the sentence the agent reads.
 * Same words whatever the channel (chat, WhatsApp, Telegram): `who` is the person's name when the channel knows it.
 */
export function compose ({ emoji, name = '', excerptText = '', messageId = '', who = '' }) {
  const label = attr(name)
  const quote = excerpt(excerptText)
  const person = attr(who) || 'The person'
  const marker = `[[kb-react emoji="${attr(emoji)}" name="${label}" msg="${attr(messageId)}"]]`
  const said = `${person} reacted ${emoji.trim()}${label !== '' ? ` (${label})` : ''} to your message${quote !== '' ? `: « ${quote} »` : '.'}`
  return marker + '\n' + said + '\nRead this reaction as their answer to that message, and act on it. If its meaning there is unclear, ask in one short question.'
}

/** Back from the text (the chat's rendering and the tests). `null` when it is not a reaction. */
export function parseReaction (text) {
  const raw = String(text === undefined || text === null ? '' : text)
  const m = MARKER_RE.exec(raw)
  if (m === null) return null
  const attrs = {}
  for (const part of m[1].matchAll(/([a-z-]+)="([^"]*)"/g)) attrs[part[1]] = part[2]
  const rest = raw.slice(m[0].length)
  const q = /« ([\s\S]*?) »/.exec(rest)
  return { emoji: attrs.emoji || '', name: attrs.name || '', messageId: attrs.msg || '', excerpt: q === null ? '' : q[1] }
}

/** The one sentence every session reads, so a reaction and a quoted reply mean the same thing on every channel. */
export const CONTEXT_TEXT = [
  'Reactions and replies (Kybernos): the person can put any emoji on one of your messages. You then receive « The person reacted <emoji> (<its name>) to your message: « … » ».',
  'Treat it as their answer to that message, in that context (a flag under a language question chooses that language, a thumbs up under a plan approves it), not as a new topic.',
  'You can react too, with the `react` tool, when a short acknowledgement says enough (👍 received, 👀 looking at it); do not react to every message.',
  'To answer one specific earlier message of the person, start your answer with one Markdown quote line of their words (> …), then your answer. Only for an earlier message: never quote the message you are answering now, and never quote a reaction.',
].join(' ')

// ── the store: one small JSON file, keyed by session ─────────────────────────
/**
 * Kaby's own reactions are announced on a bus other bundles may listen to (Kybernos Connect turns one into a native WhatsApp or Telegram reaction).
 * A plain set of functions on a global symbol: no import between bundles, and a listener that throws never stops the reaction.
 */
export const BUS = Symbol.for('kybernos.reactions')
export function bus () {
  if (globalThis[BUS] === undefined || globalThis[BUS] === null || !(globalThis[BUS].listeners instanceof Set)) globalThis[BUS] = { listeners: new Set() }
  return globalThis[BUS]
}
export function announce (event) {
  for (const listen of [...bus().listeners]) { try { listen(event) } catch (e) { /* a listener never stops a reaction */ } }
}

export function storePath (home) { return join(home, 'kybernos', 'kybernos-reactions', 'reactions.json') }

export function createStore ({ home, now = Date.now, newId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), fs = { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } } = {}) {
  const file = storePath(home)
  const read = () => {
    try { if (!fs.existsSync(file)) return {} ; const d = JSON.parse(fs.readFileSync(file, 'utf8')); return d !== null && typeof d === 'object' && !Array.isArray(d) ? d : {} } catch (e) { return {} }
  }
  const write = (all) => {
    fs.mkdirSync(join(home, 'kybernos', 'kybernos-reactions'), { recursive: true })
    const tmp = file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 })
    fs.renameSync(tmp, file)
  }
  const listOf = (all, sessionId) => (Array.isArray(all[sessionId]) ? all[sessionId] : [])
  return {
    list (sessionId) { return listOf(read(), String(sessionId)) },
    /** Add one; the same emoji by the same author on the same message is a toggle and comes back as `{ removed }`. */
    toggle (sessionId, entry) {
      const all = read()
      const sid = String(sessionId)
      const rows = listOf(all, sid)
      const same = rows.findIndex((r) => r.by === entry.by && r.emoji === entry.emoji && r.messageId !== '' && r.messageId === entry.messageId)
      if (same >= 0) {
        const [gone] = rows.splice(same, 1)
        all[sid] = rows
        write(all)
        return { removed: gone }
      }
      const row = { id: newId(), at: now(), by: entry.by, emoji: entry.emoji, name: entry.name || '', messageId: entry.messageId || '', quote: entry.quote || '' }
      rows.push(row)
      all[sid] = rows.slice(-MAX_PER_SESSION)
      write(all)
      return { added: row }
    },
    /** The chat ties an agent reaction to the message it found for it (by its words, or the latest one). Once tied, it stays. */
    bind (sessionId, id, messageId) {
      const all = read()
      const rows = listOf(all, String(sessionId))
      const row = rows.find((r) => r.id === id)
      if (row === undefined) return null
      if (row.messageId === '') { row.messageId = String(messageId); write(all) }
      return row
    },
  }
}

/**
 * Which of the person's messages an agent reaction goes on, from the chat's side: `messages` are `{ messageId, text }` in chat order.
 * With a quote, the latest message holding those words; without one (or no match), the latest message. `''` when there is none.
 */
export function targetFor (quote, messages) {
  const list = Array.isArray(messages) ? messages.filter((m) => m !== null && typeof m === 'object' && typeof m.messageId === 'string' && m.messageId !== '') : []
  if (list.length === 0) return ''
  const norm = (t) => clean(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
  const q = norm(quote)
  if (q !== '') {
    for (let i = list.length - 1; i >= 0; i--) if (norm(list[i].text).includes(q)) return list[i].messageId
  }
  return list[list.length - 1].messageId
}
