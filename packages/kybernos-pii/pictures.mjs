// The pictures a person attaches: their words are read on this computer (« Local models »: `ocr`), searched like any text, and what is private is covered
// with black boxes in the copy that leaves (`picture.cover`). The picture in the chat stays whole. A zone that holds writing nobody could read is
// covered too, by default; the person takes a box off from the composer, for that chat.
// States: 'read'; 'unread', a page of text with nothing readable on it, or a reading that failed; 'none', this computer has no reader.
import { createHash } from 'node:crypto'

const MAX_READ = 200
const FAILED = { state: 'unread', lines: [], zones: [] }
const validBox = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[0] >= 0 && b[0] < 1 && b[1] >= 0 && b[1] < 1 && b[2] >= 0.0001 && b[3] >= 0.0001
const maskable = r => r && Number.isFinite(r.width) && r.width > 0 && Number.isFinite(r.height) && r.height > 0 &&
  Array.isArray(r.zones) && r.zones.every(validBox) && Array.isArray(r.lines) && r.lines.every(l =>
    l && typeof l.text === 'string' && validBox(l.box) && (l.doubt || (Array.isArray(l.words) && l.words.every(w => w && (w.box === null || validBox(w.box))))))
const round = (n) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000
/** A box with a little air around it, inside the picture. `tall`: height over width of the picture. */
const grow = ([x, y, w, h], tall) => {
  const dy = h * 0.12; const dx = h * tall * 0.12
  const x0 = round(x - dx); const y0 = round(y - dy)
  return [x0, y0, round(round(x + w + dx) - x0), round(round(y + h + dy) - y0)]
}
const around = (boxes) => { const x = Math.min(...boxes.map((b) => b[0])); const y = Math.min(...boxes.map((b) => b[1])); return [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y] }
const keyOf = (box) => box.join(',')

/** The text of a reading, as it is searched: its sure lines. */
export const wordsIn = (reading) => reading.lines.filter((l) => !l.doubt).map((l) => l.text).join('\n')

/** The boxes of a reading, once its values are known: [{ key, box, kind, tag, value, sure }], from the top. Pure. */
export function boxesOf (reading, vault) {
  const tall = reading.width > 0 ? reading.height / reading.width : 1
  const out = []
  let at = 0
  const spans = vault.spans(wordsIn(reading))
  const push = (box, more) => { const b = grow(box, tall); out.push({ key: keyOf(b), box: b, ...more }) }
  for (const l of reading.lines) {
    if (l.doubt) { push(l.box, { kind: 'unsure', tag: '', value: l.text, sure: false }); continue }
    for (const s of spans) {
      const start = s.start - at; const end = s.end - at
      if (end <= 0 || start >= l.text.length) continue
      // A word whose place is not known: the whole line.
      const words = l.words.filter((w) => w.start < end && start < w.end)
      const { kind, value } = vault.entry(s.tag)
      push(words.length > 0 && words.every((w) => w.box !== null) ? around(words.map((w) => w.box)) : l.box, { kind, tag: s.tag, value, sure: true })
    }
    at += l.text.length + 1
  }
  for (const z of reading.zones) push(z, { kind: 'unsure', tag: '', value: '', sure: false })
  return out.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])
}

/** `run(capability, input, { signal })`: « Local models ». `store()`: the app's attachment service, or undefined. */
export function createPictures ({ run, store, budgetMs = 60000, log = () => {} }) {
  const readings = new Map() // id of a picture → the promise of its reading
  const copies = new Map() // id and boxes → the promise of the covered copy's reference
  const open = new Map() // chat + id → the keys of the boxes the person took off
  const keep = (map, key, value) => { map.delete(key); map.set(key, value); if (map.size > MAX_READ) map.delete(map.keys().next().value); return value }
  const bytesOf = async (ref, signal) => (await store().readImage(ref, signal)).data
  const read = async (ref) => {
    const signal = AbortSignal.timeout(budgetMs)
    const r = await run('ocr', await bytesOf(ref, signal), { signal })
    // A malformed success is not a missing reader: never offer the original as a substitute.
    if (r.ok && !maskable(r.result)) return { ...FAILED, unsafe: true }
    if (r.ok) return { ...r.result, state: r.result.unreadable ? 'unread' : 'read' }
    if (r.error === 'none') return { ...FAILED, state: 'none' }
    throw new Error(r.error)
  }
  /** One reading per picture, whoever asks: the composer first, then every call that holds it. A failure is tried again at the next call. */
  const look = (ref) => {
    const id = ref.attachmentId
    const known = readings.get(id)
    if (known !== undefined) return keep(readings, id, known)
    const p = read(ref).catch((e) => { log('a picture was not read: ' + String(e && e.message)); if (readings.get(id) === p) readings.delete(id); return FAILED })
      .then((r) => { if (r.state === 'none' && readings.get(id) === p) readings.delete(id); return r })
    return keep(readings, id, p)
  }
  const chatKey = (chat, id) => String(chat) + '\n' + id
  return {
    look,
    /** Puts a picture the person is attaching in the app's own store (the app does it too: same bytes, same reference). */
    admit: (data, mediaType) => store().saveImage({ data, mediaType }),
    choose: (chat, id, keys) => { keep(open, chatKey(chat, id), new Set(keys)) },
    isOpen: (chat, id, key) => open.get(chatKey(chat, id))?.has(key) === true,
    /** The reference of the copy that leaves. Never the picture itself: when the boxes cannot be painted, it throws. */
    cover: (ref, boxes) => {
      const key = ref.attachmentId + ' ' + createHash('sha256').update(boxes.map((b) => b.key).join(' ')).digest('base64')
      const known = copies.get(key)
      if (known !== undefined) return keep(copies, key, known)
      const p = (async () => {
        const signal = AbortSignal.timeout(budgetMs)
        const r = await run('picture.cover', { bytes: await bytesOf(ref, signal), mediaType: ref.mediaType, boxes: boxes.map((b) => b.box) }, { signal })
        if (!r.ok) throw new Error(r.error)
        return store().saveImage(r.result)
      })()
      p.catch(() => { if (copies.get(key) === p) copies.delete(key) })
      return keep(copies, key, p)
    }
  }
}
