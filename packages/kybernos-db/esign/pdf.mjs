// The PDF half of the e-signature: is this a document we can sign, does a value fit where it goes, and the sealed copy (the original, the signers' ink, the certificate).
//
// pdf-lib (vendor/NOTICES.md) runs here, on the host, never in the signer's browser: the page sends values, the host stamps them. Nothing in this file reads a store, a clock or
// a key; it is given facts and gives back bytes.
//
// A field's place is a percentage of the page AS IT IS SEEN (its crop box, turned the way the reader shows it), from the top left corner, which is also how pdf.js draws it on
// the signing page: a scanned page kept on its side takes the ink where the person saw the box.
//
// The built-in fonts write Latin text only (WinAnsi), and no font file is in this repository (AGENTS.md, rule 4). A value they cannot write is refused before the signature
// (`printable`), never replaced: a contract must not hold a « ? » the signer did not write. On the certificate a name they cannot write is shown with « ? » and stands exactly in
// the attached certificate.json, and the page says so.

import {
  PDFArray, PDFDict, PDFDocument, PDFName, PDFStream, StandardFonts, concatTransformationMatrix, popGraphicsState, pushGraphicsState, setLineCap, setLineJoin, setLineWidth, setStrokingColor, moveTo, lineTo, stroke, rgb,
} from '../vendor/pdf-lib.esm.min.js'
import { penWidth, placeInk } from './ink.mjs'

const INK = rgb(0.07, 0.11, 0.36)
const DARK = rgb(0.09, 0.1, 0.11)
const GREY = rgb(0.36, 0.39, 0.42)
const LINE = rgb(0.85, 0.85, 0.83)
const A4 = [595.28, 841.89]
/** Under this size a stamped line cannot be read: the value is refused as too long for its box. */
export const TEXT_MIN_PT = 5
const TEXT_MAX_PT = 14
const SIGN_MAX_PT = 40

const name = (key) => PDFName.of(key)
/** Whether an object of the file is, or directly holds, a digital signature or a time stamp: a signature dictionary names the bytes it covers (`ByteRange`). */
const holdsSignature = (o, depth = 0) => {
  if (depth > 20) return false
  if (o instanceof PDFArray) return o.asArray().some((x) => holdsSignature(x, depth + 1))
  const dict = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : null
  if (dict === null) return false
  const type = dict.get(name('Type'))
  return dict.has(name('ByteRange')) || ((type === name('Sig') || type === name('DocTimeStamp')) && dict.has(name('Contents'))) || dict.values().some((x) => holdsSignature(x, depth + 1))
}

/**
 * Opens a PDF this module can stamp: `{ ok, doc }`, or `{ ok: false, code }`: 'document' (not a PDF, damaged, or locked by a password) or 'already-signed'. A digital signature covers the
 * bytes of the file, and pdf-lib writes the whole file again: stamping would always break it, so a signed document is refused rather than quietly stripped of its signature. An empty
 * signature box that nobody signed is no obstacle.
 */
export async function openPdf (bytes) {
  try {
    if (Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 1024)).indexOf('%PDF-') < 0) return { ok: false, code: 'document' }
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    if (doc.getPageCount() === 0) return { ok: false, code: 'document' }
    return doc.context.enumerateIndirectObjects().some(([, o]) => holdsSignature(o)) ? { ok: false, code: 'already-signed' } : { ok: true, doc }
  } catch (e) { return { ok: false, code: 'document' } }
}

/** How a page is seen: its size once turned, and the matrix that takes a point of that view (origin bottom left) to the page's own space. */
function viewOf (page) {
  const { x, y, width: w, height: h } = page.getCropBox()
  const turn = ((page.getRotation().angle % 360) + 360) % 360
  if (turn === 90) return { w: h, h: w, matrix: [0, 1, -1, 0, x + w, y] }
  if (turn === 180) return { w, h, matrix: [-1, 0, 0, -1, x + w, y + h] }
  if (turn === 270) return { w: h, h: w, matrix: [0, -1, 1, 0, x, y + h] }
  return { w, h, matrix: [1, 0, 0, 1, x, y] }
}
/** A field's box on that view, in points, from the bottom left. */
const boxOf = (field, view) => ({ x: field.x / 100 * view.w, y: view.h - (field.y + field.h) / 100 * view.h, w: field.w / 100 * view.w, h: field.h / 100 * view.h })

const charsets = new WeakMap()
const charsetOf = (font) => { let s = charsets.get(font); if (s === undefined) { s = new Set(font.getCharacterSet()); charsets.set(font, s) } return s }
const writes = (font, text) => { const set = charsetOf(font); for (const c of text) if (!set.has(c.codePointAt(0))) return false; return true }
/** A text the font can write: accents it lacks are dropped, anything else it lacks is « ? ». For the certificate only. */
const spell = (font, text) => {
  const set = charsetOf(font)
  let out = ''
  for (const c of String(text ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')) {
    if (set.has(c.codePointAt(0))) { out += c; continue }
    const base = c.normalize('NFD').replace(/\p{M}/gu, '')
    out += base !== '' && writes(font, base) ? base : '?'
  }
  return out
}

/** The size a line takes in a box, or 0 when it would be too small to read. */
const sizeFor = (font, text, w, h, max) => {
  const one = font.widthOfTextAtSize(text, 1)
  const size = Math.min(max, h * 0.72, one > 0 ? (w * 0.96) / one : max)
  return size >= TEXT_MIN_PT ? size : 0
}

/**
 * The document of one request, opened once: `{ pages, check(field, value), seal({ fields, certificate }) }`, or null when it cannot be stamped.
 *   check   why a value cannot be stamped in its field: 'page' | 'characters' | 'too-long' | null. `value` is a text, or the signature as readSignature gives it
 *   seal    the bytes of the signed copy; `certificate` is the plain object kept with the request (store.mjs `certificateOf`)
 */
export async function openForSigning (bytes) {
  const opened = await openPdf(bytes)
  if (!opened.ok) return null
  const { doc } = opened
  const text = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const hand = await doc.embedFont(StandardFonts.TimesRomanItalic)
  const originals = doc.getPages()

  const check = (field, value) => {
    const page = field.page === 0 ? null : originals[field.page - 1] // page 0: a signature that has no box in the document stands on the certificate only
    if (page === undefined) return 'page'
    const typed = field.kind === 'signature'
    if (typed && value.mode === 'drawn') return null
    const line = typed ? value.text : value
    const font = typed ? hand : text
    if (!writes(font, line)) return 'characters'
    if (page === null || field.kind === 'date') return null // a date is ours, not the signer's: a box too small for it never stops them
    const box = boxOf(field, viewOf(page))
    return sizeFor(font, line, box.w, box.h, typed ? SIGN_MAX_PT : TEXT_MAX_PT) === 0 ? 'too-long' : null
  }

  const drawInk = (page, box, signature) => {
    if (signature.mode === 'typed') {
      const line = spell(hand, signature.text)
      const size = sizeFor(hand, line, box.w, box.h, SIGN_MAX_PT) || TEXT_MIN_PT
      page.drawText(line, { x: box.x + (box.w - hand.widthOfTextAtSize(line, size)) / 2, y: box.y + (box.h - size * 0.62) / 2, size, font: hand, color: INK })
      return
    }
    const ops = [pushGraphicsState(), setStrokingColor(INK), setLineWidth(penWidth(box.h)), setLineCap(1), setLineJoin(1)]
    for (const s of placeInk(signature, box.w, box.h)) {
      ops.push(moveTo(box.x + s[0], box.y + box.h - s[1]))
      if (s.length === 2) ops.push(lineTo(box.x + s[0], box.y + box.h - s[1])) // a dot: a line of no length with a round cap
      for (let i = 2; i < s.length; i += 2) ops.push(lineTo(box.x + s[i], box.y + box.h - s[i + 1]))
      ops.push(stroke())
    }
    page.pushOperators(...ops, popGraphicsState())
  }

  const stamp = (field) => {
    if (field.page === 0) return
    const page = originals[field.page - 1]
    const view = viewOf(page)
    const box = boxOf(field, view)
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...view.matrix))
    if (field.kind === 'signature') drawInk(page, box, JSON.parse(field.value))
    else {
      const size = sizeFor(text, field.value, box.w, box.h, TEXT_MAX_PT) || TEXT_MIN_PT
      page.drawText(field.value, { x: box.x + box.w * 0.02, y: box.y + (box.h - size * 0.7) / 2, size, font: text, color: INK })
    }
    page.pushOperators(popGraphicsState())
  }

  /** The certificate, in English and French, on as many A4 pages as the signers need. */
  const certify = (cert) => {
    const left = 48
    const width = A4[0] - 2 * left
    let page = null
    let y = 0
    const turnPage = () => { page = doc.addPage(A4); y = A4[1] - 56 }
    const room = (h) => { if (y - h < 48) turnPage() }
    const wrap = (font, line, size, max) => {
      const out = []
      let now = ''
      for (const word of spell(font, line).split(' ')) {
        let rest = word
        while (font.widthOfTextAtSize(rest, size) > max) { // a hash or an address longer than the line is cut where it fills it
          let n = rest.length
          while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > max) n -= 1
          if (now !== '') { out.push(now); now = '' }
          out.push(rest.slice(0, n))
          rest = rest.slice(n)
        }
        const next = now === '' ? rest : now + ' ' + rest
        if (font.widthOfTextAtSize(next, size) > max) { out.push(now); now = rest } else now = next
      }
      if (now !== '') out.push(now)
      return out
    }
    const say = (line, { font = text, size = 9.5, color = DARK, x = left, max = width - (x - left), after = 4 } = {}) => {
      for (const l of wrap(font, line, size, max)) { room(size + 4); page.drawText(l, { x, y: y - size, size, font, color }); y -= size + 3.5 }
      y -= after
    }
    const fact = (label, value) => { room(30); say(label, { size: 8, color: GREY, after: 0 }); say(value === null || value === undefined || value === '' ? '-' : String(value), { after: 6 }) }
    const rule = () => { room(14); page.drawLine({ start: { x: left, y: y - 2 }, end: { x: left + width, y: y - 2 }, thickness: 0.7, color: LINE }); y -= 14 }

    const both = (fr, en) => en + ' / ' + fr
    turnPage()
    say('Signature certificate', { font: bold, size: 19, after: 0 })
    say('Certificat de signature', { size: 13, color: GREY, after: 10 })
    fact('Document', cert.title)
    fact(both('Demande', 'Request'), cert.request_id)
    fact(both('du document original', 'SHA-256 of the original document'), cert.doc_sha256)
    fact(both('Terminé (UTC)', 'Completed (UTC)'), cert.completed_at)
    fact(both('Dernière ligne du journal de preuve', 'Last line of the audit journal (SHA-256)'), cert.last_audit_hash)
    rule()
    cert.signers.forEach((s, i) => {
      room(150)
      say('Signer ' + (i + 1) + ' / Signataire ' + (i + 1), { font: bold, size: 11, after: 4 })
      const top = y
      const box = { x: left + width - 190, y: top - 70, w: 190, h: 66 }
      page.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, borderColor: LINE, borderWidth: 0.7 })
      drawInk(page, { x: box.x + 8, y: box.y + 6, w: box.w - 16, h: box.h - 12 }, s.signature)
      const beside = { max: width - 206, after: 5 }
      say(both('Nom', 'Name'), { size: 8, color: GREY, max: beside.max, after: 0 }); say(s.name || '-', beside)
      say('Email', { size: 8, color: GREY, max: beside.max, after: 0 }); say(s.email || '-', beside)
      say(both('Signé (UTC)', 'Signed (UTC)'), { size: 8, color: GREY, max: beside.max, after: 0 }); say(s.signed_at, beside)
      if (y > top - 78) y = top - 78
      fact(both('Adresse réseau', 'Network address'), s.ip)
      fact(both('Navigateur', 'Browser'), s.user_agent)
      fact(both('Consentement', 'Consent'), s.consent)
      rule()
    })
    const integrityNote = { en: 'Before sealing, this Kybernos installation checked that the original document and every line of the audit journal were unchanged.', fr: 'Avant de sceller, cette installation de Kybernos a vérifié que le document original et chaque ligne du journal de preuve étaient inchangés.' }
    say(integrityNote.en, { size: 8.5, after: 2 })
    say(integrityNote.fr, { size: 8.5, color: GREY, after: 6 })
    const scopeNote = { en: 'This is a simple electronic signature (eIDAS). The seal over this file was made with a key that belongs to this Kybernos installation, not to a certification authority. No identity check was made.', fr: "Ceci est une signature électronique simple (eIDAS). Le sceau de ce fichier est fait avec une clé qui appartient à cette installation de Kybernos, pas à une autorité de certification. L'identité n'a pas été contrôlée." }
    say(scopeNote.en, { size: 8.5, after: 2 })
    say(scopeNote.fr, { size: 8.5, color: GREY, after: 6 })
    say(both('Les données exactes sont jointes à ce PDF (certificate.json) ; une lettre que cette page ne sait pas imprimer est remplacée par « ? ».', 'The exact record is attached to this PDF as certificate.json; a letter this page cannot print is shown as « ? ».'), { size: 8, color: GREY, after: 6 })
    say(both('Clé de cette installation', 'Key of this installation (Ed25519, public)'), { size: 8, color: GREY, after: 0 })
    say(cert.installation_key, { size: 8 })
  }

  return {
    pages: originals.length,
    check,
    async seal ({ fields, certificate }) {
      for (const f of fields) if (f.value !== null) stamp(f)
      certify(certificate)
      await doc.attach(Buffer.from(JSON.stringify(certificate, null, 2), 'utf8'), 'certificate.json', { mimeType: 'application/json', description: 'Signature certificate' })
      return Buffer.from(await doc.save({ addDefaultPage: false, updateFieldAppearances: false }))
    },
  }
}

/** Why the fields of a new request cannot be placed on the document, or null: each on a page that exists, its box inside the page. */
export function fieldProblem (fields, pages) {
  for (const f of fields) {
    if (!Number.isInteger(f.page) || f.page < 1 || f.page > pages) return 'a field is on a page of the document (1 to ' + pages + ')'
    const nums = [f.x, f.y, f.w, f.h]
    if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0) || f.w <= 0 || f.h <= 0 || f.x + f.w > 100.01 || f.y + f.h > 100.01) return 'a field sits inside its page (percentages from 0 to 100)'
  }
  return null
}
