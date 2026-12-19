// The masking itself: what was found becomes a tag (« [PERSON_1] ») in what leaves, and every tag of the answer becomes the real value again.
// One `createVault()` per chat: the same value always has the same tag, so the model follows who is who and its cache stays good. The vault
// lives in memory only; it is never written, sent or logged. Pure: no file, no network, no clock.

/** The word of each tag, in the language of the app when the value is first seen. Capitals and no accent: a model copies it as it is. */
const WORDS = {
  person: { fr: 'PERSONNE', en: 'PERSON' }, email: { fr: 'EMAIL', en: 'EMAIL' }, phone: { fr: 'TELEPHONE', en: 'PHONE' }, address: { fr: 'ADRESSE', en: 'ADDRESS' },
  account: { fr: 'NUMERO', en: 'NUMBER' }, secret: { fr: 'SECRET', en: 'SECRET' }, other: { fr: 'DONNEE', en: 'DATA' }
}
const TAG = /\[([A-Z]+_\d+[a-z]?)\]/g
// Markdown may escape the brackets and the underscore of a tag.
const TAG_MD = /\\?\[([A-Z]+)\\?_(\d+[a-z]?)\\?\]/g
/** The end of a text that may be the start of a tag: held until the next words. */
const OPEN = /\[(?:[A-Z]+(?:_(?:\d+[a-z]?)?)?)?$/
const OPEN_MD = /\\?\[(?:[A-Z]+(?:\\|\\?_(?:\d+[a-z]?\\?)?)?)?$|\\$/
/** The assistant and its makers are not the person's acquaintances. */
const NOT_SOMEONE = /^(?:kaby|kybernos|claude|chatgpt|gemini|mistral|grok|deepseek|siri|alexa)$/i

/** What the model is told when tags are in what it reads. */
export const NOTE = 'Privacy: personal details in this conversation were replaced by tags such as [PERSON_1], [EMAIL_1] or [PHONE_1] before they reached you. Each tag stands for one real value, and the app puts the real values back in your answer and in your tool calls. Use a tag exactly as it is written, brackets included, wherever you would write the value; [PERSON_1b] is the person [PERSON_1], named another way. Never guess a value, and never mention the tags.'

/** What the model is told when a picture it reads was covered. */
export const NOTE_PICTURE = 'Privacy: black boxes in the attached pictures hide personal details. Work without them, never guess what is under a box, and say what is missing only when the answer needs it.'

const wordsOf = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '')
const within = (a, b) => a.every((w) => b.includes(w))
const escape = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const edge = /[\p{L}\p{N}]/u

export function createVault () {
  const byValue = new Map() // value → tag
  const byTag = new Map() // tag → { value, kind, base, words }
  const count = {}
  let re = null
  /** Gives a value its tag. `taken(tag)` says a tag the text already holds by itself. */
  const add = (kind, value, lang = 'en', taken = () => false) => {
    if (byValue.has(value) || !Object.hasOwn(WORDS, kind) || value.length < 2 || /\n/.test(value)) return
    if (NOT_SOMEONE.test(value) || (kind === 'person' && !/\p{L}{2}/u.test(value))) return
    const words = wordsOf(value)
    let tag = ''
    let base = ''
    if (kind === 'person') {
      // « Marie » after « Marie Durand » is the same person, when only one person bears that name.
      const groups = new Map()
      for (const x of byTag.values()) if (x.kind === 'person') groups.set(x.base, (groups.get(x.base) ?? []).concat([x.words]))
      const same = [...groups].filter(([, all]) => all.every((w) => within(words, w) || within(w, words))).map(([g]) => g)
      if (same.length === 1) {
        base = same[0]
        for (let i = 1; i < 26 && tag === ''; i++) { const t = base + String.fromCharCode(97 + i); if (!byTag.has(t) && !taken(t)) tag = t }
      }
    }
    if (tag === '') {
      const w = (WORDS[kind][lang] || WORDS[kind].en) + '_'
      do { count[w] = (count[w] || 0) + 1; tag = w + count[w] } while (byTag.has(tag) || taken(tag))
      base = tag
    }
    byValue.set(value, tag)
    byTag.set(tag, { value, kind, base, words })
    re = null
  }
  const pattern = () => {
    if (re === null) {
      re = new RegExp([...byValue.keys()].sort((a, b) => b.length - a.length)
        .map((v) => (edge.test(v[0]) ? '(?<![\\p{L}\\p{N}])' : '') + escape(v) + (edge.test(v[v.length - 1]) ? '(?![\\p{L}\\p{N}])' : '')).join('|'), 'gu')
    }
    return re
  }
  const hide = (text) => (byValue.size === 0 ? text : text.replace(pattern(), (v) => '[' + byValue.get(v) + ']'))
  const back = (text, json = false) => (byTag.size === 0
    ? text
    : text.replace(json ? TAG : TAG_MD, (raw, a, b) => {
      const x = byTag.get(json ? a : a + '_' + b)
      return x === undefined ? raw : json ? JSON.stringify(x.value).slice(1, -1) : x.value
    }))
  const entry = (tag) => ({ value: byTag.get(tag).value, kind: byTag.get(tag).kind, tag })
  /** What is hidden, each value once, in the order it is met in this text. */
  const list = (text) => (byValue.size === 0 ? [] : [...new Set([...text.matchAll(pattern())].map((m) => byValue.get(m[0])))].map(entry))
  /** Where the hidden values are in this text: [{ start, end, tag }]. */
  const spans = (text) => (byValue.size === 0 ? [] : [...text.matchAll(pattern())].map((m) => ({ start: m.index, end: m.index + m[0].length, tag: byValue.get(m[0]) })))
  return { add, hide, back, list, spans, entry, size: () => byValue.size, counts: () => { const o = {}; for (const x of byTag.values()) o[x.kind] = (o[x.kind] || 0) + 1; return o } }
}

const AMOUNT = /[$€£¥%]|\b(?:eur|usd|gbp|chf)\b/i
/** A span of the model worth hiding. An illness, a pay or an acronym names nobody once the name is hidden, and the answer needs them. */
const useful = (text, s) => {
  const v = text.slice(s.start, s.end)
  if (s.kind === 'person') return !/^\p{Lu}{1,4}$/u.test(v)
  if (s.kind === 'email') return v.includes('@')
  if (s.kind === 'account' || s.kind === 'phone') return /\d/.test(v)
  if (s.kind === 'address') return /[\p{Lu}\d]/u.test(v)
  return s.kind !== 'other' || (v.replace(/\D/g, '').length >= 5 && !AMOUNT.test(v))
}
/** What is kept of the two readings, in the order of the text. A shape the rules know (a number, an e-mail) has exact edges and wins; for a
 *  name or an address the longest reading wins. */
export const settle = (text, byRules, byTracer = []) => {
  const out = []
  const exact = (s) => (s.kind === 'person' || s.kind === 'address' ? 0 : 1)
  const all = byRules.map((s) => ({ ...s, rank: exact(s) })).concat(byTracer.filter((s) => useful(text, s)).map((s) => ({ ...s, rank: 0 })))
  for (const s of all.sort((a, b) => b.rank - a.rank || (b.end - b.start) - (a.end - a.start))) if (!out.some((o) => s.start < o.end && o.start < s.end)) out.push(s)
  return out.sort((a, b) => a.start - b.start).map(({ kind, start, end }) => ({ kind, start, end }))
}

const deep = (v, f) => (typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f)) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [f(k), deep(x, f)])) : v)
/** The arguments of a past tool call are JSON: masked value by value, and left byte for byte when nothing in them changes. */
export const hideArguments = (raw, hide) => {
  let o
  try { o = JSON.parse(raw) } catch (e) { return hide(raw) }
  const masked = JSON.stringify(deep(o, hide))
  return masked === JSON.stringify(o) ? raw : masked
}
const strings = (raw) => { const out = []; try { deep(JSON.parse(raw), (s) => { out.push(s); return s }) } catch (e) { out.push(raw) } return out }

// The app writes user messages of its own beside the person's (the date, the project's instructions, a skill): long, the same at each call,
// and about nobody in general. The rules and the values already known apply to them; the names are not searched there.
const OF_THE_APP = ['runtime-context', 'time-context', 'agent-instructions', 'working-directory', 'system-prompt', 'skill', 'context', 'tool-registry']
const ofTheApp = (m) => m.source !== null && typeof m.source === 'object' && OF_THE_APP.includes(m.source.kind)
/** Written by the person, their automation or their linked chat app: the same rule as `messagesDeLaPersonne` (kybernos-auto, chat.mjs). */
const ofThePerson = (m) => m.source === null || typeof m.source !== 'object' || m.source.kind === undefined || ['user', 'connector', 'schedule'].includes(m.source.kind)
/** The pictures the person attached, each once: the app's own references. A picture a tool brought back is not theirs. */
export function picturesOf (options) {
  const out = new Map()
  for (const m of Array.isArray(options.messages) ? options.messages : []) {
    if (m === null || typeof m !== 'object' || m.role !== 'user' || !Array.isArray(m.content) || !ofThePerson(m)) continue
    for (const id of imagesIn(m.content)) if (!out.has(id)) out.set(id, m.content.find((b) => idOf(b) === id).attachment)
  }
  return [...out.values()]
}
const idOf = (b) => (b !== null && typeof b === 'object' && b.type === 'image' && b.attachment !== null && typeof b.attachment === 'object' && typeof b.attachment.attachmentId === 'string' ? b.attachment.attachmentId : null)
const imagesIn = (content) => (Array.isArray(content) ? content : []).map(idOf).filter((id) => id !== null)
/** The person's messages this call sends for the first time (after the last answer): { id, text, pictures: ids }. An older one may have left before this
 *  app was started, with more or less hidden than now: nothing is claimed about it. */
export function newMessages (options) {
  const all = Array.isArray(options.messages) ? options.messages : []
  return all.slice(all.findLastIndex((m) => m !== null && typeof m === 'object' && m.role === 'assistant') + 1)
    .filter((m) => m !== null && typeof m === 'object' && m.role === 'user' && typeof m.id === 'string' && m.id !== '' && ofThePerson(m))
    .map((m) => ({ id: m.id, text: typeof m.content === 'string' ? m.content : (Array.isArray(m.content) ? m.content : []).filter((b) => b !== null && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n'), pictures: imagesIn(m.content) }))
}
/** Every text of a call, in order: { text, names: is it worth a search for names, person: did the person write it }. */
export function textsOf (options) {
  const out = []
  const push = (text, names, person) => { if (typeof text === 'string' && text.trim() !== '') out.push({ text, names, person }) }
  push(options.system, false, false)
  for (const m of Array.isArray(options.messages) ? options.messages : []) {
    if (m === null || typeof m !== 'object') continue
    const app = m.role === 'system' || m.role === 'developer' || ofTheApp(m)
    if (typeof m.content === 'string') { push(m.content, !app, m.role === 'user'); continue }
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b === null || typeof b !== 'object') continue
      if (b.type === 'text') push(b.text, !app, m.role === 'user')
      else if (b.type === 'tool-call' && typeof b.arguments === 'string') for (const s of strings(b.arguments)) push(s, !app, false)
    }
  }
  return out
}

/** The same call with its values hidden and the note for the model, or the call itself when it holds nothing to hide. Never edits its input.
 *  `pictures`: id of a picture → { block, covered }: what goes instead of it, and whether it carries black boxes. */
export function hideCall (options, vault, pictures = new Map()) {
  let touched = false
  let covered = false
  const hide = (t) => { const r = vault.hide(t); if (r !== t) touched = true; return r }
  const block = (b) => {
    if (b === null || typeof b !== 'object') return b
    if (b.type === 'image') { const other = pictures.get(idOf(b)); if (other === undefined) return b; if (other.covered) covered = true; touched = touched || !other.covered; return other.block }
    if ((b.type === 'text' || b.type === 'reasoning') && typeof b.text === 'string') { const text = hide(b.text); return text === b.text ? b : { ...b, text } }
    if (b.type === 'tool-call' && typeof b.arguments === 'string') { const a = hideArguments(b.arguments, hide); return a === b.arguments ? b : { ...b, arguments: a } }
    return b
  }
  const messages = (Array.isArray(options.messages) ? options.messages : []).map((m) => {
    if (m === null || typeof m !== 'object') return m
    if (typeof m.content === 'string') { const content = hide(m.content); return content === m.content ? m : { ...m, content } }
    if (!Array.isArray(m.content)) return m
    const content = m.content.map(block)
    return content.every((b, i) => b === m.content[i]) ? m : { ...m, content }
  })
  const out = { ...options, messages }
  if (typeof options.system === 'string') out.system = hide(options.system)
  if (!touched && !covered) return options
  const note = [touched ? NOTE : '', covered ? NOTE_PICTURE : ''].filter(Boolean).join('\n\n')
  const at = messages.findIndex((m) => m !== null && typeof m === 'object' && m.role === 'system')
  if (typeof out.system === 'string' || at < 0) out.system = (out.system ? out.system + '\n\n' : '') + note
  else {
    const c = messages[at].content
    messages[at] = { ...messages[at], content: typeof c === 'string' ? c + '\n\n' + note : c.concat([{ type: 'text', text: '\n\n' + note }]) }
  }
  return out
}

/** The answer with the real values back, as it is written: the words, the arguments of the tool calls and the finished blocks. The model's own
 *  thinking keeps its tags: a provider signs it, and a signed text must come back unchanged. */
export async function * showStream (stream, vault) {
  const held = new Map() // block index → { text, id?, name? }
  const flush = function * (index) {
    const h = held.get(index)
    held.delete(index)
    if (h === undefined || h.text === '') return
    yield h.tool ? { type: 'tool-call-delta', index, id: h.id, argumentsDelta: vault.back(h.text, true) } : { type: 'text-delta', index, text: vault.back(h.text) }
  }
  for await (const c of stream) {
    const type = c !== null && typeof c === 'object' ? c.type : ''
    if (type === 'text-delta' || type === 'tool-call-delta') {
      const tool = type === 'tool-call-delta'
      const all = (held.get(c.index)?.text ?? '') + (tool ? c.argumentsDelta : c.text)
      const open = (tool ? OPEN : OPEN_MD).exec(all)
      const cut = open === null ? all.length : open.index
      held.set(c.index, { text: all.slice(cut), tool, id: c.id })
      const now = vault.back(all.slice(0, cut), tool)
      if (tool) { if (now !== '' || c.name !== undefined || c.argumentsDelta === '') yield { ...c, argumentsDelta: now } } else if (now !== '') yield { ...c, text: now }
      continue
    }
    if (type === 'block-end') {
      yield * flush(c.index)
      const b = c.block
      if (b !== null && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string') { yield { ...c, block: { ...b, text: vault.back(b.text) } }; continue }
      if (b !== null && typeof b === 'object' && b.type === 'tool-call' && typeof b.arguments === 'string') { yield { ...c, block: { ...b, arguments: vault.back(b.arguments, true) } }; continue }
    }
    if (type === 'finish') for (const i of [...held.keys()]) yield * flush(i)
    yield c
  }
}
