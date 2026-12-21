// The words of a picture and the black boxes: what is kept of a reading, the Windows shape, and on a Mac a real picture, written then covered.
//   node packages/kybernos-modeles-locaux/test-read-text.mjs
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canReadText, coverBoxes, linesOfWindows, readText, sortOut } from './read-text.mjs'

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const l = (text, box, sure = 1) => ({ text, box, sure, words: [] })
const raw = (more) => ({ width: 900, height: 600, page: 0.4, lines: [l('Signature du client', [0.1, 0.6, 0.2, 0.04]), l('A quote', [0.1, 0.1, 0.2, 0.04])], shapes: [], pen: [], ...more })

console.log('what is kept of a reading')
{
  const r = sortOut(raw({ shapes: [[0.1, 0.1, 0.2, 0.04], [0.5, 0.3, 0.2, 0.05], [0.5, 0.3, 0.01, 0.01]] }))
  check('writing seen and not read is a zone; what was read and the specks are not', r.zones.length === 1 && r.zones[0][0] === 0.5 && r.unreadable === false, r.zones)
  check('pen strokes count on a page that asks for a signature', sortOut(raw({ pen: [[0.1, 0.7, 0.3, 0.08]] })).zones.length === 1 && sortOut(raw({ pen: [[0.1, 0.7, 0.3, 0.08]], lines: [l('A quote', [0.1, 0.1, 0.2, 0.04])] })).zones.length === 0)
  check('on a photograph nothing is a zone', sortOut(raw({ page: 0.05, lines: [], shapes: [[0.3, 0, 0.3, 0.2]] })).zones.length === 0)
  const doubt = sortOut(raw({ lines: [l('Anna Rv1z', [0, 0, 0.1, 0.1], 0.3), l('88', [0.5, 0, 0.02, 0.02], 0.3), l('• —', [0, 0, 0.1, 0.1])] }))
  check('a line the system doubts is kept as such; an icon read as two signs is not writing', doubt.lines.length === 1 && doubt.lines[0].doubt === true, doubt.lines)
  check('a page with nothing readable says so; a photograph with no word does not', sortOut(raw({ lines: [] })).unreadable === true && sortOut(raw({ lines: [], page: 0.1 })).unreadable === false)
}
console.log('Windows')
{
  const w = { t: 'Ana', b: [0.1, 0.1, 0.1, 0.05] }; const v = { t: 'Ruiz', b: [0.21, 0.1, 0.1, 0.06] }
  const lines = linesOfWindows({ lines: [[w, v], w, []] })
  check('its words make the same lines', lines.length === 2 && lines[0].text === 'Ana Ruiz' && lines[0].words[1].start === 4 && lines[0].words[1].end === 8 && Math.abs(lines[0].box[2] - 0.21) < 1e-9, lines)
  const asked = []
  const exec = async (cmd, args, o) => { asked.push({ cmd, args, env: o.env }); return JSON.stringify({ width: 10, height: 10, lines: [[w, v]] }) }
  const r = await readText(new Uint8Array([1]), { platform: 'win32', exec })
  check('read by PowerShell; the path travels beside the command, not in it', r.lines[0].text === 'Ana Ruiz' && r.unreadable === false && asked[0].cmd === 'powershell.exe' && !asked[0].args.join().includes(asked[0].env.KB_IN))
}
console.log('elsewhere, and what goes wrong')
{
  const code = async (f) => { try { await f(); return '' } catch (e) { return e.code } }
  check('no reader on Linux: said, not thrown at the person', canReadText('linux') === false && await code(() => readText(new Uint8Array(), { platform: 'linux' })) === 'PICTURE')
  check('an answer that is not one', await code(() => readText(new Uint8Array(), { platform: 'darwin', exec: async () => 'oops' })) === 'PICTURE')
  const modes = []
  const controller = new AbortController()
  const exec = async (cmd, args) => {
    modes.push(args.at(-1))
    if (args.at(-1) === 'accurate') throw Object.assign(new Error(), { code: 'PICTURE', visionFailed: true })
    return JSON.stringify(raw())
  }
  const read = () => readText(new Uint8Array([1]), { platform: 'darwin', exec, signal: controller.signal })
  const fallback = await read()
  const retry = data => readText(new Uint8Array([1]), { platform: 'darwin', exec: async (_, args) => {
    if (args.at(-1) === 'accurate') throw Object.assign(new Error(), { visionFailed: true })
    return JSON.stringify(data)
  } })
  const short = [0.6, 0.6, 0.1, 0.05]
  const mixed = await retry(raw({ lines: [...raw().lines, l('42', short, 0.1)], shapes: [short] }))
  check('a short uncertain number is still covered beside readable lines', mixed.lines.some(line => line.text === '42' && line.doubt))
  const alone = await retry(raw({ lines: [l('42', short, 0.1)] }))
  check('a lone uncertain number retains both its mask and unreadable warning', alone.unreadable && alone.lines.length === 1 && alone.lines[0].doubt && alone.lines[0].box.join() === short.join())
  check('empty and malformed fallback observations remain reading failures', (await Promise.all([[], null, [null]].map(lines => code(() => retry(raw({ lines })))))).every(c => c === 'PICTURE'))
  check('a Vision failure retries once locally; even confident fallback lines need full coverage', modes.join() === 'accurate,fast' && fallback.lines.length === 2 && fallback.lines.every(line => line.doubt))
  controller.abort()
  check('an aborted read never starts the fallback', await code(read) === 'PICTURE' && modes.filter(mode => mode === 'fast').length === 1)
}
if (process.platform === 'darwin') {
  console.log('this Mac')
  const dir = mkdtempSync(join(tmpdir(), 'kb-read-text-'))
  const draw = `ObjC.import('AppKit')
function run (argv) { const r = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, 800, 300, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0)
  $.NSGraphicsContext.setCurrentContext($.NSGraphicsContext.graphicsContextWithBitmapImageRep(r)); $.NSColor.whiteColor.setFill; $.NSBezierPath.fillRect($.NSMakeRect(0, 0, 800, 300))
  const a = $({ NSFont: $.NSFont.systemFontOfSize(34) }); $('Client: Ana Ruiz').drawAtPointWithAttributes($.NSMakePoint(40, 200), a); $('A quote for the kitchen').drawAtPointWithAttributes($.NSMakePoint(40, 80), a)
  r.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})).writeToFileAtomically(argv[0], false) }`
  try {
    execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', draw, join(dir, 'a.png')])
    const bytes = new Uint8Array(readFileSync(join(dir, 'a.png')))
    const r = await readText(bytes)
    const name = r.lines.find((x) => /Ana Ruiz/.test(x.text))
    check('it reads two lines, with the place of each word from the top', r.lines.length === 2 && name !== undefined && name.box[1] < 0.35 && name.words.length === 3 && name.words[2].box[0] > name.words[0].box[0], r.lines)
    for (const mediaType of ['image/png', 'image/jpeg']) {
      const c = await coverBoxes({ bytes, mediaType, boxes: [name.box] })
      const after = await readText(c.data)
      check('covered (' + mediaType + '): the same size, that line gone, the other still there', c.mediaType === mediaType && after.width === 800 && after.height === 300 && !after.lines.some((x) => /Ana|Ruiz/.test(x.text)) && after.lines.some((x) => /kitchen/.test(x.text)), after.lines.map((x) => x.text))
    }
    let threw = ''
    try { await readText(new Uint8Array([1, 2, 3])) } catch (e) { threw = e.code }
    check('bytes that are no picture: an error, not an empty reading', threw === 'PICTURE')
  } finally { rmSync(dir, { recursive: true, force: true }) }
} else console.log('  · the Mac reader is not tried here')
console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
