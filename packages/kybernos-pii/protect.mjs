// One call to a model, protected: read the texts, find what is private, hide it, send, put it back. It is ADDED to « Private data » (AI
// Routing, kybernos-auto), which decides on the real words whether a message may leave at all, and never stands in for it: see ORIGINAL.
import { createHash } from 'node:crypto'
import { findByRules } from './rules.mjs'
import { createVault, hideCall, newMessages, picturesOf, settle, showStream, textsOf } from './mask.mjs'
import { boxesOf, wordsIn } from './pictures.mjs'

/**
 * On a masked call: the real call it stands for. A masked call goes through the engine's `llm/stream` again, so a listener that judges the
 * words must judge the real ones (kybernos-auto holds a private message on them, whatever the order of the plugins), and a listener that acts
 * on the answer must not act twice (kybernos-guard). Not enumerable: it never travels to a provider.
 */
export const ORIGINAL = Symbol.for('kybernos.pii.original')

/** On a masked call: what a listener calls when it holds that call instead of letting it go (kybernos-auto, « Private data »). Nothing left, so nothing
 *  is said to have left hidden. */
export const HELD = Symbol.for('kybernos.pii.held')

const MAX_VAULTS = 300
const MAX_READ = 3000
const MAX_MESSAGES = 500
/** Goes instead of a picture whose boxes could not be painted: it never leaves as it is. */
const WITHHELD = { type: 'text', text: '[A picture was attached here. It holds personal details that could not be covered, so it was not sent.]' }

/** `isLocal(options)`: does the call stay on this computer? `names`: null, or { find(text, signal) }, the model that reads names. `known`: { find(text) },
 *  the contacts. `lang()`: 'fr' | 'en'. `pictures`: null, or the reader of the attached pictures
 *  (pictures.mjs). */
export function createProtection ({ isLocal, names = null, known = null, pictures = null, lang = () => 'en', budgetMs = 12000, now = Date.now, log = () => {} }) {
  const vaults = new Map() // chat → its vault
  const read = new Map() // print of a text → the values found in it by the model
  const seen = new Map() // chat → { masked, partial, model, left: tag → its value, messages: id of a message → { items, pictures, partial, model } as it first left }
  const last = { at: null, partial: 0, calls: 0 }
  const keep = (map, key, value, max) => { map.delete(key); map.set(key, value); if (map.size > max) map.delete(map.keys().next().value); return value }
  const vaultOf = (id) => (typeof id === 'string' && id !== '' ? keep(vaults, id, vaults.get(id) ?? createVault(), MAX_VAULTS) : createVault())
  const print = (t) => createHash('sha256').update(t).digest('base64')

  /** Reads what is new, the person's own words first, then the latest results, within the time allowed. True when everything was read. */
  async function readNames (texts, signal) {
    const todo = texts.map((x, i) => ({ ...x, i, key: print(x.text) })).filter((x) => x.names && !read.has(x.key)).sort((a, b) => (b.person - a.person) || (b.i - a.i))
    if (todo.length === 0) return true
    if (names === null) return false
    const limit = AbortSignal.timeout(budgetMs)
    const until = signal === undefined ? limit : AbortSignal.any([signal, limit])
    for (const x of todo) {
      if (until.aborted) return false
      let done
      const stop = new Promise((resolve) => { done = () => resolve(null); until.addEventListener('abort', done, { once: true }) })
      const found = await Promise.race([Promise.resolve().then(() => names.find(x.text, until)).catch(() => null), stop])
      until.removeEventListener('abort', done)
      if (found === null) return false
      keep(read, x.key, found.map((s) => ({ kind: s.kind, start: s.start, end: s.end })), MAX_READ)
    }
    return true
  }
  /** Puts in the vault everything these texts hold. */
  async function learn (vault, texts, signal) {
    const whole = await readNames(texts, signal)
    const held = (tag) => texts.some((x) => x.text.includes('[' + tag + ']'))
    const l = lang()
    for (const x of texts) {
      const found = settle(x.text, known === null ? findByRules(x.text) : findByRules(x.text).concat(known.find(x.text)), x.names ? read.get(print(x.text)) : undefined)
      for (const s of found) for (const line of x.text.slice(s.start, s.end).split('\n')) vault.add(s.kind, line.trim(), l, held)
    }
    return whole
  }

  /** The pictures of a call, read: [{ ref, reading }]. Their words are searched with the texts, and so are the names of their files. */
  const readPictures = (options) => (pictures === null ? [] : Promise.all(picturesOf(options).map(async (ref) => ({ ref, reading: await pictures.look(ref) }))))
  const wordsOfPictures = (list) => list.flatMap(({ ref, reading }) => [wordsIn(reading), typeof ref.name === 'string' ? ref.name : '']).filter((t) => t.trim() !== '').map((text) => ({ text, names: true, person: true }))
  /** What goes instead of each picture, and what is under its boxes: id → { state, boxes, block, covered }. */
  async function coverPictures (chat, list, vault) {
    const out = new Map()
    for (const { ref, reading } of list) {
      const id = ref.attachmentId
      if (reading.unsafe) {
        out.set(id, { state: 'withheld', boxes: [], block: WITHHELD, covered: false })
        continue
      }
      const boxes = boxesOf(reading, vault).filter((b) => !pictures.isOpen(chat, id, b.key))
      const name = typeof ref.name === 'string' ? { name: vault.hide(ref.name) } : {}
      const mine = { state: reading.state, boxes, block: name.name === ref.name ? undefined : { type: 'image', attachment: { ...ref, ...name } }, covered: boxes.length > 0 }
      if (boxes.length > 0) {
        try { mine.block = { type: 'image', attachment: { ...await pictures.cover(ref, boxes), ...name } } } catch (e) { log('a picture was not sent: its boxes could not be painted'); Object.assign(mine, { state: 'withheld', block: WITHHELD, covered: false }) }
      }
      out.set(id, mine)
    }
    return out
  }

  /** Keeps what this call sends hidden, for the person's screen. Answers the way to forget it, for a call that is held after all. */
  function remember (options, vault, partial, covers) {
    const id = options.sessionId
    const before = seen.get(id)
    const model = options.provider + '/' + options.model
    const left = new Map(before?.left)
    for (const x of textsOf(options)) for (const v of vault.list(x.text)) left.set(v.tag, v)
    const underBoxes = (ids) => ids.flatMap((i) => (covers.get(i)?.boxes ?? []).map((b) => ({ value: b.value, kind: b.kind, tag: b.tag, box: i + ' ' + b.key })))
    for (const x of underBoxes([...covers.keys()])) left.set(x.box, x)
    const messages = new Map(before?.messages)
    for (const m of newMessages(options)) {
      if (messages.has(m.id)) continue
      const shown = m.pictures.filter((i) => covers.has(i)).map((i) => { const c = covers.get(i); return { state: c.state, boxes: c.boxes.map(({ box, kind, sure }) => ({ box, kind, sure })) } })
      keep(messages, m.id, { items: vault.list(m.text).concat(underBoxes([...new Set(m.pictures)])), pictures: shown, partial, model }, MAX_MESSAGES)
    }
    const mine = { masked: vault.counts(), partial, model, left, messages }
    keep(seen, id, mine, MAX_VAULTS)
    return () => { if (seen.get(id) !== mine) return; if (before === undefined) seen.delete(id); else seen.set(id, before) }
  }

  /** `llm/stream`: `send(options)` starts a new call of the engine, `next()` goes on with this one. */
  function onStream (options, next, send) {
    if (options === null || typeof options !== 'object' || options[ORIGINAL] !== undefined) return next()
    return (async function * () {
      if (await isLocal(options)) { yield * next(); return }
      const vault = vaultOf(options.sessionId)
      const seenPictures = await readPictures(options)
      const whole = await learn(vault, textsOf(options).concat(wordsOfPictures(seenPictures)), options.signal)
      if (options.signal !== undefined && options.signal.aborted) { yield * next(); return }
      const covers = await coverPictures(options.sessionId, seenPictures, vault)
      const masked = hideCall(options, vault, new Map([...covers].filter(([, c]) => c.block !== undefined)))
      last.at = now(); last.calls++; if (!whole) last.partial++
      const undo = typeof options.sessionId === 'string' ? remember(options, vault, !whole, covers) : () => {}
      if (masked === options) { yield * next(); return }
      // A signal of its own: the engine's timeline knows the chat's call by its signal, and must keep the real one.
      if (options.signal !== undefined) masked.signal = AbortSignal.any([options.signal])
      Object.defineProperty(masked, ORIGINAL, { value: options, enumerable: false })
      Object.defineProperty(masked, HELD, { value: undo, enumerable: false })
      log('a call to ' + options.provider + ' left with ' + vault.size() + ' value(s) hidden' + (whole ? '' : ', rules only for part of it'))
      yield * showStream(send(masked), vault)
    })()
  }
  return {
    onStream,
    /** A picture before it is sent: the boxes it would leave with, in this chat. { state, boxes: [{ key, box, kind, sure, open }] }. */
    preview: async (chat, ref) => {
      const reading = await pictures.look(ref)
      if (reading.unsafe) return { state: 'withheld', boxes: [] }
      const vault = vaultOf(chat)
      await learn(vault, wordsOfPictures([{ ref: { ...ref, name: undefined }, reading }]))
      return { state: reading.state, boxes: boxesOf(reading, vault).map(({ key, box, kind, sure }) => ({ key, box, kind, sure, open: pictures.isOpen(chat, ref.attachmentId, key) })) }
    },
    /** The same protection for a text that leaves by another way than a model call (the decision models). */
    maskText: async (text, signal) => { const v = createVault(); await learn(v, [{ text, names: true, person: true }], signal); return v.hide(text) },
    /** What was hidden in a chat, as counts: never a value. */
    chat: (id) => { const c = seen.get(id); return c === undefined ? null : { masked: c.masked, partial: c.partial } },
    /** What was hidden in a chat, message by message and in all, with the values: for the person's own screen only. */
    hidden: (id) => { const c = seen.get(id); return c === undefined ? null : { all: [...c.left.values()], partial: c.partial, model: c.model, messages: Object.fromEntries(c.messages) } },
    stats: () => ({ ...last })
  }
}
