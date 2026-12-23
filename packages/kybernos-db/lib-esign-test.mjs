// Test helper (not a test: the name does not start with "test"): invented PDFs, made in memory with the vendored pdf-lib, and invented signatures. No PDF file is in the repository
// (AGENTS.md, rule 4), and nothing here is a real document, a real person or a real signature.
import { PDFDocument, StandardFonts, degrees } from './vendor/pdf-lib.esm.min.js'

/** An invented quote: `pages` pages of `size`, optionally turned (`rotate`) or cropped (`crop`: [x, y, w, h]). */
export async function fixturePdf ({ pages = 1, size = [595.28, 841.89], rotate = 0, crop = null } = {}) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let n = 1; n <= pages; n += 1) {
    const page = doc.addPage(size)
    if (rotate !== 0) page.setRotation(degrees(rotate))
    if (crop !== null) page.setCropBox(...crop)
    page.drawText('SAMPLE QUOTE - NOT A REAL DOCUMENT', { x: 60, y: size[1] - 90, size: 16, font })
    ;['Example Workshop, 1 Sample Street', 'Page ' + n + ' of ' + pages, 'Repaint two rooms: 1 200.00', 'Materials: 300.00', 'Total: 1 500.00', '', 'Accepted by the customer:'].forEach((line, i) => page.drawText(line, { x: 60, y: size[1] - 140 - i * 24, size: 12, font }))
  }
  return Buffer.from(await doc.save())
}

export const TYPED = { mode: 'typed', text: 'Dana Example' }
export const DRAWN = { mode: 'drawn', ratio: 2.5, strokes: [[0.1, 0.6, 0.2, 0.2, 0.3, 0.7, 0.45, 0.3, 0.6, 0.65], [0.7, 0.5]] }
