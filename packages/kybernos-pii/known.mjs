// The people the person already knows: the contacts of the business base, else the CRM's own file. Their names are hidden by default, with or
// without a model, in capitals or not. Read on this computer, kept in memory a minute, never written or logged.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DB_SEAM = Symbol.for('kybernos.db')
const KEEP_MS = 60 * 1000
/** First names that are more often a month, a verb or a place: alone, they are left to the model. */
const ALSO_A_WORD = new Set(['may', 'april', 'june', 'august', 'will', 'mark', 'art', 'grace', 'hope', 'faith', 'joy', 'summer', 'paris', 'florence', 'sydney', 'austin', 'dallas', 'milan', 'chelsea', 'avril', 'mars', 'noel', 'france', 'lourdes', 'victoria', 'claude'])
const WORD = /[\p{L}\p{N}\p{M}]+/gu
const fold = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** The names of the persons in the contacts. The CRM's file is read as it is: its own reader writes sample people when the file is empty. */
export function readPeople ({ home, db = () => globalThis[DB_SEAM], read = (f) => readFileSync(f, 'utf8') }) {
  let names = []
  let linked = false
  try {
    const r = db().contacts.list()
    if (r.ok === true) { linked = true; names = r.records.map((x) => x.values).filter((v) => v !== null && typeof v === 'object' && v.kind !== 'company').map((v) => v.name) }
  } catch (e) { /* no business base here */ }
  if (!linked) { try { names = JSON.parse(read(join(home(), 'kybernos', 'crm-data.json'))).contacts.map((c) => c.name) } catch (e) { /* no CRM here */ } }
  return names.filter((n) => typeof n === 'string' && n.trim() !== '')
}

/** `find(text)` answers the spans where one of these people is named: the whole name in any case and either order, or the first name alone when it has its
 *  capital inside a sentence. A surname alone is left to the model: too many are also a town or a trade. */
export function createKnown ({ people, now = Date.now }) {
  let at = -Infinity
  let whole = new Map() // first word → the names that start with it, the longest first
  let first = new Set()
  const load = () => {
    if (now() - at < KEEP_MS) return
    at = now()
    whole = new Map()
    first = new Set()
    let list = []
    try { list = people() } catch (e) { /* none */ }
    for (const name of list) {
      const words = (name.match(WORD) ?? []).map(fold)
      if (words.length === 0 || words.length > 6) continue
      if (words[0].length >= 3 && !ALSO_A_WORD.has(words[0]) && !/\d/.test(words[0])) first.add(words[0])
      if (words.length < 2 || words.join('').length < 5) continue
      for (const w of words.length === 2 ? [words, [words[1], words[0]]] : [words]) whole.set(w[0], (whole.get(w[0]) ?? []).concat([w]))
    }
    for (const l of whole.values()) l.sort((a, b) => b.length - a.length)
  }
  return {
    find (text) {
      load()
      if (first.size === 0 && whole.size === 0) return []
      const words = [...text.matchAll(WORD)].map((m) => ({ raw: m[0], word: fold(m[0]), start: m.index, end: m.index + m[0].length }))
      const joined = (i) => /^[ \t\u00a0'’.-]{1,2}$/.test(text.slice(words[i - 1].end, words[i].start))
      const out = []
      for (let i = 0; i < words.length; i++) {
        const name = (whole.get(words[i].word) ?? []).find((n) => i + n.length <= words.length && n.every((w, k) => words[i + k].word === w && (k === 0 || joined(i + k))))
        if (name !== undefined) { out.push({ kind: 'person', start: words[i].start, end: words[i + name.length - 1].end }); i += name.length - 1; continue }
        if (first.has(words[i].word) && /^\p{Lu}\p{Ll}/u.test(words[i].raw) && /[^\s.!?:\n«"“>*#-][ \t\u00a0]+$/u.test(text.slice(Math.max(0, words[i].start - 8), words[i].start))) out.push({ kind: 'person', start: words[i].start, end: words[i].end })
      }
      return out
    }
  }
}
