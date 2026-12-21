// The words written in a picture, read by the computer itself: Vision on a Mac, Windows.Media.Ocr on Windows. Nothing is installed, nothing leaves.
// Both are reached with a script the system runs (JXA, PowerShell): no compiler, no module. Boxes are fractions of the picture, from its top left.
// The Windows half has never run on a Windows computer (2026-12-19). It knows neither how sure it is nor what kind of picture it reads, so it
// reports no doubtful zone and no unreadable document; a failure is a failure, as on a Mac.
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The first reading after a start of the Mac loads the system's model: 28 s measured, then 0.1 to 0.2 s.
const LIMIT_MS = 60000
const broken = () => Object.assign(new Error('cannot read this picture'), { code: 'PICTURE' })
const run = (cmd, args, { env, signal } = {}) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout: LIMIT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024, signal, env: env === undefined ? process.env : { ...process.env, ...env } }, (e, out, err) => {
    if (e === null) return resolve(String(out))
    const error = broken()
    if (e.signal === 'SIGSEGV' || String(err).includes('Error: not read')) error.visionFailed = true
    reject(error)
  })
})

// ── Mac ─────────────────────────────────────────────────────────────────────
const READ_JXA = `ObjC.import('Vision'); ObjC.import('AppKit')
function run (argv) {
  const box = (b) => [b.origin.x, 1 - b.origin.y - b.size.height, b.size.width, b.size.height]
  const data = $.NSData.dataWithContentsOfFile(argv[0])
  const rep = $.NSBitmapImageRep.imageRepWithData(data)
  if (rep.isNil()) throw new Error('not a picture')
  const each = (req, f) => { const out = []; const r = req.results; if (r.isNil()) return out; for (let i = 0; i < r.count; i++) { const v = f(r.objectAtIndex(i)); if (v !== null) out.push(v) } return out }
  const words = $.VNRecognizeTextRequest.alloc.init
  words.recognitionLevel = argv[1] === 'fast' ? 1 : 0; words.usesLanguageCorrection = false; words.recognitionLanguages = $(['fr-FR', 'en-US'])
  const shapes = $.VNDetectTextRectanglesRequest.alloc.init
  const kind = $.VNClassifyImageRequest.alloc.init
  const strokes = $.VNDetectContoursRequest.alloc.init
  strokes.maximumImageDimension = 512
  if (!$.VNImageRequestHandler.alloc.initWithDataOptions(data, $({})).performRequestsError($([words, shapes, kind, strokes]), null)) throw new Error('not read')
  const lines = each(words, (o) => {
    const c = o.topCandidates(1).objectAtIndex(0)
    const text = ObjC.unwrap(c.string)
    const parts = []
    const re = /\\S+/g
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      let b = null
      try { b = box(c.boundingBoxForRangeError($.NSMakeRange(m.index, m[0].length), null).boundingBox) } catch (e) { b = null }
      parts.push({ start: m.index, end: m.index + m[0].length, box: b })
    }
    return { text, sure: c.confidence, box: box(o.boundingBox), words: parts }
  })
  const pen = []
  const top = strokes.results.count > 0 ? strokes.results.objectAtIndex(0).topLevelContours : $([])
  for (let i = 0; i < top.count; i++) { const c = top.objectAtIndex(i); if (Number(c.childContourCount) === 0 && Number(c.pointCount) > 120) pen.push(box($.CGPathGetBoundingBox(c.normalizedPath))) }
  let page = 0
  each(kind, (o) => { const id = ObjC.unwrap(o.identifier); if (id === 'document' || id === 'printed_page') page = Math.max(page, o.confidence); return null })
  return JSON.stringify({ width: Number(rep.pixelsWide), height: Number(rep.pixelsHigh), page, lines, shapes: each(shapes, (o) => box(o.boundingBox)), pen })
}`
const COVER_JXA = `ObjC.import('AppKit')
function run (argv) {
  const from = $.NSBitmapImageRep.imageRepWithData($.NSData.dataWithContentsOfFile(argv[0]))
  if (from.isNil()) throw new Error('not a picture')
  const w = Number(from.pixelsWide); const h = Number(from.pixelsHigh)
  const to = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, w, h, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0)
  const pen = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(to)
  $.NSGraphicsContext.setCurrentContext(pen)
  if (!from.drawInRect($.NSMakeRect(0, 0, w, h))) throw new Error('not drawn')
  $.NSColor.blackColor.setFill
  for (const b of JSON.parse(argv[2])) { const y0 = Math.floor(b[1] * h); const y1 = Math.ceil((b[1] + b[3]) * h); const x0 = Math.floor(b[0] * w); const x1 = Math.ceil((b[0] + b[2]) * w); $.NSBezierPath.fillRect($.NSMakeRect(x0, h - y1, x1 - x0, y1 - y0)) }
  pen.flushGraphics
  const out = argv[3] === 'png' ? to.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})) : to.representationUsingTypeProperties($.NSBitmapImageFileTypeJPEG, $({ NSImageCompressionFactor: 0.92 }))
  if (!out.writeToFileAtomically(argv[1], false)) throw new Error('not written')
}`

// ── Windows ─────────────────────────────────────────────────────────────────
// The paths travel in the environment, never inside the command.
const READ_PS = `$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]; $null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]; $null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
$as=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
function Wait-Op($op,$t){$k=$as.MakeGenericMethod($t).Invoke($null,@($op));$null=$k.Wait(-1);$k.Result}
$f=Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:KB_IN)) ([Windows.Storage.StorageFile])
$s=Wait-Op ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$d=Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
$b=Wait-Op ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$e=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages(); if($null -eq $e){throw 'no language'}
$r=Wait-Op ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
$w=[double]$b.PixelWidth; $h=[double]$b.PixelHeight
$l=@($r.Lines|%{,@($_.Words|%{@{t=$_.Text;b=@(($_.BoundingRect.X/$w),($_.BoundingRect.Y/$h),($_.BoundingRect.Width/$w),($_.BoundingRect.Height/$h))}})})
ConvertTo-Json -Compress -Depth 6 @{width=[int]$w;height=[int]$h;lines=$l}`
const COVER_PS = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing; $i=[System.Drawing.Image]::FromFile($env:KB_IN); $b=New-Object System.Drawing.Bitmap($i.Width,$i.Height); $g=[System.Drawing.Graphics]::FromImage($b); $g.DrawImage($i,0,0,$i.Width,$i.Height)
foreach($z in (ConvertFrom-Json $env:KB_BOXES)){$x=[math]::Floor($z[0]*$b.Width);$y=[math]::Floor($z[1]*$b.Height);$g.FillRectangle([System.Drawing.Brushes]::Black,[int]$x,[int]$y,[int]([math]::Ceiling(($z[0]+$z[2])*$b.Width)-$x),[int]([math]::Ceiling(($z[1]+$z[3])*$b.Height)-$y))}
$g.Dispose(); $f=[System.Drawing.Imaging.ImageFormat]::Png; if($env:KB_TYPE -ne 'png'){$f=[System.Drawing.Imaging.ImageFormat]::Jpeg}; $b.Save($env:KB_OUT,$f)`

/** Windows gives words with their boxes: the same lines as a Mac's. */
export const linesOfWindows = (raw) => (Array.isArray(raw.lines) ? raw.lines : []).map((l) => {
  const list = (Array.isArray(l) ? l : [l]).filter((w) => w !== null && typeof w === 'object' && typeof w.t === 'string' && Array.isArray(w.b))
  let text = ''
  const words = list.map((w) => { const start = text.length; text += w.t + ' '; return { start, end: start + w.t.length, box: w.b } })
  return { text: text.trimEnd(), sure: 1, box: around(list.map((w) => w.b)), words }
}).filter((l) => l.text !== '')

// ── what is kept of a reading ───────────────────────────────────────────────
const around = (boxes) => {
  const x = Math.min(...boxes.map((b) => b[0])); const y = Math.min(...boxes.map((b) => b[1]))
  return [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y]
}
/** How much of `a` is inside the boxes of `list`, 0 to 1 (the best one). */
const inside = (a, list) => Math.max(0, ...list.map((b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])) / (a[2] * a[3] || 1)))
const letters = (t) => (t.match(/[\p{L}\p{N}]/gu) || []).length
const SIGNED = /\b(?:sign(?:ature|atures|ed|er)?|paraphe|initials|firma)\b|\bsigné/iu

/**
 * The lines read for sure, the zones that hold writing nobody could read (a line the system itself doubts, writing it saw and did not read, pen strokes
 * on a page that asks for a signature), and whether this is a page of text with nothing readable on it.
 */
export function sortOut (raw) {
  const lines = raw.lines.filter((l) => letters(l.text) > 0)
  // An icon or a logo is often « read » as one or two doubtful signs: that is not writing.
  const doubt = lines.filter((l) => l.sure < 0.4 && letters(l.text) >= 3)
  const read = lines.filter((l) => l.sure >= 0.4)
  const known = lines.map((l) => l.box)
  // On a photograph the system takes a shoulder or a window for writing (measured on 18 of them): only a page of text has zones.
  const page = (raw.page ?? 0) >= 0.25
  const unread = page ? (raw.shapes ?? []).filter((b) => b[2] > 0.03 && b[3] > 0.012 && b[3] < 0.25 && inside(b, known) < 0.5) : []
  const pen = page && read.some((l) => SIGNED.test(l.text)) ? (raw.pen ?? []).filter((b) => b[2] > 0.06 && b[3] > 0.025 && b[3] < 0.4 && inside(b, known) < 0.5 && inside(b, unread) < 0.5) : []
  return {
    width: raw.width, height: raw.height,
    lines: read.concat(doubt.map((l) => ({ ...l, doubt: true }))).map(({ text, box, words, doubt: d }) => ({ text, box, words, ...(d ? { doubt: true } : {}) })),
    zones: unread.concat(pen),
    unreadable: page && read.every((l) => letters(l.text) < 3)
  }
}

const SUPPORTED = ['darwin', 'win32']
export const canReadText = (platform = process.platform) => SUPPORTED.includes(platform)
const inFolder = async (f) => { const dir = mkdtempSync(join(tmpdir(), 'kb-picture-')); try { return await f(dir) } finally { rmSync(dir, { recursive: true, force: true }) } }

/** `bytes` of a PNG, JPEG, WebP or GIF → { width, height, lines, zones, unreadable } (see sortOut). */
export const readText = (bytes, { signal, platform = process.platform, exec = run } = {}) => inFolder(async (dir) => {
  const from = join(dir, 'in')
  writeFileSync(from, bytes, { mode: 0o600 })
  if (!canReadText(platform)) throw broken()
  let said, fallback = false
  if (platform === 'darwin') {
    // On macOS 27 the accurate model can fail inside Vision, even for a valid PNG.
    // Retry once in a fresh local process. Never retry a bad picture or a cancellation.
    const read = mode => exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', READ_JXA, from, mode], { signal })
    try { said = await read('accurate') } catch (error) {
      if (!error?.visionFailed || signal?.aborted) throw error
      fallback = true
      said = await read('fast')
    }
  } else said = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', READ_PS], { env: { KB_IN: from }, signal })
  let raw
  try { raw = JSON.parse(said) } catch (e) { throw broken() }
  if (fallback && (!Array.isArray(raw?.lines) || !raw.lines.length || raw.lines.some(l => typeof l?.text !== 'string'))) throw broken()
  const result = sortOut(platform === 'darwin' ? raw : { ...raw, lines: linesOfWindows(raw) })
  // A fast reading is not trusted for redaction: cover the whole of each detected line.
  if (fallback) {
    // Keep even short, uncertain observations that the normal icon filter discards.
    result.lines = raw.lines.map(({ text, box, words }) => ({ text, box, words, doubt: true }))
  }
  return result
})

/** The same picture with these boxes painted black: { data, mediaType }. The pixels under them are gone. */
export const coverBoxes = ({ bytes, mediaType, boxes }, { signal, platform = process.platform, exec = run } = {}) => inFolder(async (dir) => {
  const from = join(dir, 'in'); const to = join(dir, 'out')
  const type = mediaType === 'image/jpeg' ? 'jpeg' : 'png'
  writeFileSync(from, bytes, { mode: 0o600 })
  if (!canReadText(platform)) throw broken()
  if (platform === 'darwin') await exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', COVER_JXA, from, to, JSON.stringify(boxes), type], { signal })
  else await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', COVER_PS], { env: { KB_IN: from, KB_OUT: to, KB_BOXES: JSON.stringify(boxes), KB_TYPE: type }, signal })
  return { data: new Uint8Array(readFileSync(to)), mediaType: 'image/' + type }
})
