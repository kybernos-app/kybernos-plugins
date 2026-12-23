// The signature a person adopts, typed or drawn: what a valid one is, and where its ink goes. Pure, no import: the signing page (esign/page/) runs this very file, so what
// the signer sees on the page is placed by the same rules as what the host stamps on the PDF.
//
//   typed   { mode: 'typed', text }                       the name, written in an italic hand
//   drawn   { mode: 'drawn', ratio, strokes: [[x, y, x, y, …], …] }   the pad's width / height, and each stroke as points from 0 to 1 (y goes down)
//
// A drawing is points and never a picture: there is no image to decode on the host, its size is bounded, and it prints sharp at any scale.

export const TYPED_MAX = 80
export const STROKES_MAX = 200
export const POINTS_MAX = 4000
/** How much ink makes a drawing: under this total length (in pad widths) it is a slip of the finger, not a signature. */
export const INK_MIN = 0.08

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
/** A line of text as it is kept: composed (NFC), no control characters, single spaces, trimmed. */
export const cleanLine = (v) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim() : '')
const round = (n) => Math.round(n * 10000) / 10000

/** The signature as it is kept (only the known fields, numbers rounded), or null when it is not one. */
export function readSignature (value) {
  if (!isPlain(value)) return null
  if (value.mode === 'typed') {
    const text = cleanLine(value.text)
    return text === '' || text.length > TYPED_MAX ? null : { mode: 'typed', text }
  }
  if (value.mode !== 'drawn') return null
  const { ratio, strokes } = value
  if (typeof ratio !== 'number' || !(ratio >= 0.5 && ratio <= 10)) return null
  if (!Array.isArray(strokes) || strokes.length === 0 || strokes.length > STROKES_MAX) return null
  let points = 0
  let ink = 0
  const kept = []
  for (const s of strokes) {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2 !== 0) return null
    points += s.length / 2
    if (points > POINTS_MAX) return null
    for (const n of s) if (typeof n !== 'number' || !(n >= 0 && n <= 1)) return null
    for (let i = 2; i < s.length; i += 2) ink += Math.hypot(s[i] - s[i - 2], (s[i + 1] - s[i - 1]) / ratio)
    kept.push(s.map(round))
  }
  return ink < INK_MIN ? null : { mode: 'drawn', ratio: round(ratio), strokes: kept }
}

/**
 * The strokes of a drawing placed in a box of `w` by `h`: cropped to the ink, scaled to fit with its proportions kept, centred. Points keep y going down from the top of the box.
 * Answers `[[x, y, …], …]` in the box's own units.
 */
export function placeInk ({ ratio, strokes }, w, h, margin = 0.06) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity
  for (const s of strokes) {
    for (let i = 0; i < s.length; i += 2) {
      const x = s[i] * ratio
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (s[i + 1] < y0) y0 = s[i + 1]
      if (s[i + 1] > y1) y1 = s[i + 1]
    }
  }
  const inkW = Math.max(x1 - x0, 0.001)
  const inkH = Math.max(y1 - y0, 0.001)
  const pad = Math.min(w, h) * margin
  const scale = Math.min((w - 2 * pad) / inkW, (h - 2 * pad) / inkH)
  const dx = (w - inkW * scale) / 2
  const dy = (h - inkH * scale) / 2
  return strokes.map((s) => s.map((n, i) => (i % 2 === 0 ? (n * ratio - x0) * scale + dx : (n - y0) * scale + dy)))
}

/** The width of the pen for a box of that height. */
export const penWidth = (h) => Math.max(0.6, Math.min(2.2, h * 0.035))
