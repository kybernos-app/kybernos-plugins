// A plain text on A4 pages: the title, the paragraphs, the page numbers, and at the end the places where each side signs. For a contract written in Kybernos, and for a letter.
//
// The fonts are the built-in ones (pdf.mjs says why): they write Latin text only. A text they cannot write is refused, never written with something else in the place of a letter.

import { PDFDocument, StandardFonts, rgb } from '../vendor/pdf-lib.esm.min.js'

const [W, H] = [595.28, 841.89]
const [SIDE, TOP, FOOT] = [64, 72, 64]
const INK = rgb(0.09, 0.1, 0.11)
const GREY = rgb(0.4, 0.42, 0.45)
export const TEXT_MAX = 200000
const BOX = 84

/**
 * `{ ok, bytes, places }`: `places` has one signature box for each name of `signers`, in percent of its page as esign/pdf.mjs wants it. Else `{ ok: false, code, message }`:
 * 'empty', 'too-big' or 'characters'.
 */
export async function textPdf ({ title, text, signers = [], at }) {
  const body = String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u00a0\u202f\u2009]/g, ' ').trim()
  if (body === '') return { ok: false, code: 'empty', message: 'there is no text to put on paper yet' }
  if (body.length > TEXT_MAX) return { ok: false, code: 'too-big', message: 'this text is too long' }
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const known = new Set(font.getCharacterSet())
  const bad = [...(String(title ?? '') + body + signers.join(''))].find((c) => c !== '\n' && !known.has(c.codePointAt(0)))
  if (bad !== undefined) return { ok: false, code: 'characters', message: 'this character cannot be printed: ' + bad }

  let page = null
  let y = 0
  const turn = () => { page = doc.addPage([W, H]); y = H - TOP }
  const room = (h) => { if (page === null || y - h < FOOT) turn() }
  const wide = W - 2 * SIDE
  const cut = (line, f, size) => {
    const out = []
    let now = ''
    for (let word of line.split(' ')) {
      while (f.widthOfTextAtSize(word, size) > wide) { // one word longer than the line
        let n = word.length - 1
        while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > wide) n--
        if (now !== '') { out.push(now); now = '' }
        out.push(word.slice(0, n))
        word = word.slice(n)
      }
      const next = now === '' ? word : now + ' ' + word
      if (f.widthOfTextAtSize(next, size) > wide) { out.push(now); now = word } else now = next
    }
    return [...out, now]
  }
  const say = (line, { f = font, size = 11, lead = 16 } = {}) => { for (const part of cut(line, f, size)) { room(lead); page.drawText(part, { x: SIDE, y: y - size, size, font: f, color: INK }); y -= lead } }

  turn()
  if (title) { say(String(title).replace(/\s+/g, ' '), { f: bold, size: 17, lead: 23 }); y -= 12 }
  for (const line of body.split('\n')) if (line.trim() === '') y -= 9; else say(line.trimEnd())

  const places = []
  if (signers.length > 0) {
    y -= 22
    const half = (wide - 24) / 2
    for (let i = 0; i < signers.length; i += 2) {
      room(BOX + 34)
      for (const [k, who] of signers.slice(i, i + 2).entries()) {
        const x = SIDE + k * (half + 24)
        page.drawText(cut(who, bold, 10.5)[0], { x, y: y - 11, size: 10.5, font: bold, color: INK, maxWidth: half })
        page.drawLine({ start: { x, y: y - BOX }, end: { x: x + half, y: y - BOX }, thickness: 0.7, color: GREY })
        places.push({ signerIndex: i + k, kind: 'signature', page: doc.getPageCount(), x: x / W * 100, y: (H - y + 20) / H * 100, w: half / W * 100, h: (BOX - 24) / H * 100 })
      }
      y -= BOX + 18
    }
  }
  const pages = doc.getPages()
  if (pages.length > 1) pages.forEach((p, i) => { const t = 'Page ' + (i + 1) + ' / ' + pages.length; p.drawText(t, { x: W - SIDE - font.widthOfTextAtSize(t, 9), y: 34, size: 9, font, color: GREY }) })
  if (title) doc.setTitle(String(title))
  if (at instanceof Date) { doc.setCreationDate(at); doc.setModificationDate(at) }
  return { ok: true, bytes: await doc.save(), places }
}
