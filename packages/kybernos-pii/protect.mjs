// One call to a model, protected: read the texts, find what is private, hide it, send, put it back. It is ADDED to « Private data » (AI
// Routing, kybernos-auto), which decides on the real words whether a message may leave at all, and never stands in for it: see ORIGINAL.
import { createHash } from 'node:crypto'
import { findByRules } from './rules.mjs'
import { createVault, hideCall, settle, showStream, textsOf } from './mask.mjs'

/**
 * On a masked call: the real call it stands for. A masked call goes through the engine's `llm/stream` again, so a listener that judges the
 * words must judge the real ones (kybernos-auto holds a private message on them, whatever the order of the plugins), and a listener that acts
 * on the answer must not act twice (kybernos-guard). Not enumerable: it never travels to a provider.
 */
export const ORIGINAL = Symbol.for('kybernos.pii.original')

const MAX_VAULTS = 300
const MAX_READ = 3000

/** `isLocal(options)`: does the call stay on this computer? `names`: null, or { find(text, signal) }, the model that reads names. `known`: { find(text) },
 *  the contacts. `lang()`: 'fr' | 'en'. */
export function createProtection ({ isLocal, names = null, known = null, lang = () => 'en', budgetMs = 12000, now = Date.now, log = () => {} }) {
  const vaults = new Map() // chat → its vault
  const read = new Map() // print of a text → the values found in it by the model
  const seen = new Map() // chat → { masked, partial }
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

  /** `llm/stream`: `send(options)` starts a new call of the engine, `next()` goes on with this one. */
  function onStream (options, next, send) {
    if (options === null || typeof options !== 'object' || options[ORIGINAL] !== undefined) return next()
    return (async function * () {
      if (await isLocal(options)) { yield * next(); return }
      const vault = vaultOf(options.sessionId)
      const whole = await learn(vault, textsOf(options), options.signal)
      if (options.signal !== undefined && options.signal.aborted) { yield * next(); return }
      const masked = hideCall(options, vault)
      last.at = now(); last.calls++; if (!whole) last.partial++
      if (typeof options.sessionId === 'string') keep(seen, options.sessionId, { masked: vault.counts(), partial: !whole }, MAX_VAULTS)
      if (masked === options) { yield * next(); return }
      // A signal of its own: the engine's timeline knows the chat's call by its signal, and must keep the real one.
      if (options.signal !== undefined) masked.signal = AbortSignal.any([options.signal])
      Object.defineProperty(masked, ORIGINAL, { value: options, enumerable: false })
      log('a call to ' + options.provider + ' left with ' + vault.size() + ' value(s) hidden' + (whole ? '' : ', rules only for part of it'))
      yield * showStream(send(masked), vault)
    })()
  }
  return {
    onStream,
    /** The same protection for a text that leaves by another way than a model call (the decision models). */
    maskText: async (text, signal) => { const v = createVault(); await learn(v, [{ text, names: true, person: true }], signal); return v.hide(text) },
    /** What was hidden in a chat, as counts: never a value. */
    chat: (id) => seen.get(id) ?? null,
    stats: () => ({ ...last })
  }
}
