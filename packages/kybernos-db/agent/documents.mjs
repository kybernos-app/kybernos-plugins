// kybernos-db — reading a receipt or an invoice (core/document.mjs), for the page and for Kaby alike:
//
//   documents.scan({ db, hash })   the page: a file just uploaded, or held by a row, gives { ok, kind, values, doubts, missing, by, row, twin }. Writes nothing.
//   documents.read(bytes, type)    { text, how } : a PDF by its own words, a photo by the reader of this computer. Nothing but these words is given to the model the person chose.
//   documents.sent(exec)           the files of the last messages of a chat that have some, the newest first: [{ name, type, bytes() }]
//
// The model is asked once, outside any chat, and may be absent: the words alone are then looked at (`by: 'words'`).

import { doubtText, promptOf, readDocument, rowOf, twinOf } from '../core/document.mjs'
import { languageOfDb } from '../modules/engine.mjs'
import { kept } from '../modules/finance.mjs'
import { hereToday } from '../modules/supply.mjs'

const PAGES_MAX = 6
const FILE_MAX = 25 * 1024 * 1024
const MODELS_SEAM = Symbol.for('kybernos.localModels')
const fail = (error, detail) => ({ ok: false, error, detail })
const isPdf = (b) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
const isPicture = (b) => (b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0x52 && b[8] === 0x57) || (b[0] === 0x47 && b[1] === 0x49) || (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70)
const localReader = async (bytes, signal) => { const c = globalThis[MODELS_SEAM]?.capabilities; return c ? c.run('ocr', bytes, { signal }) : { ok: false, error: 'none' } }

let pdfjs = null
async function pdfWords (bytes) {
  if (pdfjs === null) { pdfjs = await import('../vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href }
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false, verbosity: 0 })
  try {
    const pdf = await task.promise
    const out = []
    for (let n = 1; n <= Math.min(pdf.numPages, PAGES_MAX); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent()
      // the pieces of one line of the page are put back on one line: an amount stands far from its name
      const rows = new Map()
      for (const i of items) if (i.str.trim() !== '') { const y = Math.round(i.transform[5] / 3); const k = [y, y - 1, y + 1].find((x) => rows.has(x)) ?? y; rows.set(k, [...(rows.get(k) ?? []), i]) }
      out.push(...[...rows].sort((a, b) => b[0] - a[0]).map(([, l]) => l.sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join(' ')))
    }
    return out.join('\n')
  } finally { await task.destroy() }
}

/** `service` gives the bases, `ask(prompt)` the model or null, `ocr(bytes, signal)` the reader of pictures, `files()` the attachments of the chats. */
export function makeDocuments ({ service, ask = async () => null, ocr = localReader, files = () => undefined, today = hereToday, ms = 60000 }) {
  async function read (bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return { text: '', how: 'none' }
    if (isPdf(bytes)) { try { return { text: await pdfWords(bytes), how: 'pdf' } } catch (e) { return { text: '', how: 'broken' } } }
    if (!isPicture(bytes)) return { text: '', how: 'unknown' }
    try {
      const r = await ocr(bytes, AbortSignal.timeout(ms))
      if (!r.ok) return { text: '', how: r.error === 'none' ? 'no_reader' : 'broken' }
      return { text: (r.result.lines ?? []).filter((l) => typeof l.text === 'string').map((l) => l.text).join('\n'), how: 'picture' }
    } catch (e) { return { text: '', how: 'broken' } }
  }
  const WHY = { no_reader: 'this computer has no reader of pictures: turn it on in Local models, or type the fields', broken: 'the file could not be opened', unknown: 'a picture or a PDF is expected', pdf: 'this PDF holds no words: it is a scan', picture: 'nothing readable on this picture', none: 'the file is empty' }
  /** `{ ok, kind, values, doubts, missing, by }`, or why it was not read. */
  async function understand (bytes) {
    const { text, how } = await read(bytes)
    const prompt = promptOf(text)
    if (prompt === null) return fail(how === 'no_reader' ? 'no_reader' : 'unread', WHY[how])
    let answer = null
    try { answer = await ask(prompt) } catch (e) { /* no model: the words alone */ }
    const r = readDocument(text, { answer, today: today() })
    return r.ok ? r : fail(r.code, r.code === 'other' ? 'this is neither a receipt nor an invoice' : 'no amount and no date were found on it')
  }
  /** What was read, as the row it would make in this base, and the one that is already there. */
  function placed (db, r, more) {
    const object = r.kind === 'bill' && kept(db, 'supplier_invoice') ? 'supplier_invoice' : 'expense'
    const kind = object === 'expense' ? 'expense' : 'bill'
    if (!kept(db, object)) return fail('no_module', (object === 'expense' ? 'Expenses' : 'Invoicing') + ' is not on in this app')
    const lang = languageOfDb(db)
    const row = rowOf({ ...r, kind }, more, lang)
    const twin = twinOf(db.list(object).map((x) => ({ id: x.id, ...x.values })), kind, row)
    return { ok: true, object, kind, seller: r.values.title ?? null, row, twin: twin === null ? null : { id: twin.id, title: twin.title }, doubts: [...r.doubts, ...r.missing], doubt: doubtText([...r.doubts, ...r.missing], lang), by: r.by }
  }
  return {
    read, understand, placed,
    async scan (q) {
      const { db: id, hash, object } = q !== null && typeof q === 'object' ? q : {}
      const t = service.resolve(id)
      if (!t.ok) return fail(t.code, t.message)
      if (t.db.published === true) return fail('published', 'This app is published: work in the web app.')
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) return fail('invalid', 'say which file')
      const bytes = t.db.blobs.get(hash)
      if (bytes === null) return fail('missing', 'the file is not on this computer any more')
      const r = await understand(bytes)
      if (!r.ok) return r
      // the page has already chosen the form that is open
      return placed(t.db, object === 'expense' ? { ...r, kind: 'expense' } : object === 'supplier_invoice' ? { ...r, kind: 'bill' } : r)
    },
    sent (exec) {
      let messages
      try { messages = exec.agent.session.deriveMessages() } catch (e) { return [] }
      const store = (() => { try { return files() ?? null } catch (e) { return null } })()
      if (!Array.isArray(messages) || store === null) return []
      const parts = messages.filter((m) => m?.role === 'user' && Array.isArray(m.content)).reverse().flatMap((m) => m.content).filter((p) => (p?.type === 'image' || p?.type === 'file') && typeof p.attachment?.attachmentId === 'string')
      return parts.slice(0, 20).map(({ type, attachment: ref }) => ({
        name: typeof ref.name === 'string' ? ref.name.slice(0, 200) : type === 'image' ? 'photo' : 'document', type: ref.mediaType ?? ref.type ?? '',
        async bytes () {
          const signal = AbortSignal.timeout(ms)
          if (type === 'image') return new Uint8Array((await store.readImage(ref, signal)).data)
          const chunks = []
          let n = 0
          for await (const c of store.readFileStream(ref, signal)) { n += c.length; if (n > FILE_MAX) throw new Error('too large'); chunks.push(c) }
          return new Uint8Array(Buffer.concat(chunks))
        },
      }))
    },
  }
}
