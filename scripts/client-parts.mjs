#!/usr/bin/env node
// The core page bundle (packages/kybernos-plugin/client.js, ~49,000 lines) kept as readable pieces in sources/kybernos-plugin-client/, one per area of the app.
// DSH loads ONE factory from client.js, and every piece shares that factory's scope, so the pieces are plain consecutive slices of the file (not modules):
// client.js is their concatenation, byte for byte. Nothing is rewritten, so splitting or building can never change what runs.
//
//   node scripts/client-parts.mjs build     pieces -> client.js   (after editing a piece)
//   node scripts/client-parts.mjs split     client.js -> pieces   (after editing client.js directly, or merging a branch that did)
//   node scripts/client-parts.mjs check     exit 1 when they differ (scripts/test-client-parts.mjs runs it in the gate)
//
// The cut points are heading comments named in parts.json (`from`): moving or renaming one of those headings makes `split` fail by name, never cut elsewhere.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const DIR = join(REPO, 'sources', 'kybernos-plugin-client')

export const readManifest = (dir = DIR) => JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8'))

/** Cuts `text` at the manifest's headings: `[{ file, text }]`, or throws naming the heading that is missing or not unique. */
export function cut (text, manifest) {
  const lines = text.split('\n')
  const starts = manifest.parts.map((p, i) => {
    if (i === 0) { if (p.from !== null) throw new Error('the first piece starts at line 1 (from: null)'); return 0 }
    const hits = []
    lines.forEach((l, n) => { const t = l.trimStart(); if (t.startsWith(p.from)) hits.push(n) })
    if (hits.length !== 1) throw new Error(p.file + ': heading « ' + p.from + ' » found ' + hits.length + ' times (needs exactly 1)')
    return hits[0]
  })
  starts.forEach((s, i) => { if (i > 0 && s <= starts[i - 1]) throw new Error(manifest.parts[i].file + ': its heading comes before the previous piece\'s') })
  return manifest.parts.map((p, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : lines.length
    const slice = lines.slice(starts[i], end).join('\n')
    return { file: p.file, text: i + 1 < starts.length ? slice + '\n' : slice }
  })
}

export const join_ = (pieces) => pieces.map((p) => p.text).join('')

const readPieces = (manifest, dir) => manifest.parts.map((p) => ({ file: p.file, text: readFileSync(join(dir, p.file), 'utf8') }))

// The React host and the native iframe cannot share a JS scope. Keep their
// renderer identical at build time, without runtime fetching or evaluation.
const framePiece = '16b-module-frame.js'
export function sharedFrame (repo = REPO) {
  const app = readFileSync(join(repo, 'packages/kybernos-db/screens/app.js'), 'utf8')
  const blocks = [...app.matchAll(/^\/\/ <shared-module-frame>[^\n]*\n([\s\S]*?)^\/\/ <\/shared-module-frame>$/gm)]
  if (blocks.length !== 1) throw new Error('Expected one shared module frame in screens/app.js')
  return '    // ── Shared module frame — generated from kybernos-db/screens/app.js; do not edit here.\n' + blocks[0][1].replace(/^(.+)/gm, '    $1')
}

/** `{ same, detail }` for the files on disk. */
export function compare (dir = DIR, repo = REPO) {
  const manifest = readManifest(dir)
  const target = readFileSync(join(repo, manifest.target), 'utf8')
  const missing = manifest.parts.filter((p) => !existsSync(join(dir, p.file))).map((p) => p.file)
  if (missing.length > 0) return { same: false, detail: 'missing pieces: ' + missing.join(', ') }
  if (manifest.parts.some(p => p.file === framePiece) && readFileSync(join(dir, framePiece), 'utf8') !== sharedFrame(repo)) {
    return { same: false, detail: 'Shared module frame is stale; run node scripts/client-parts.mjs build' }
  }
  const built = join_(readPieces(manifest, dir))
  if (built === target) return { same: true, detail: '' }
  let n = 0; while (n < built.length && built[n] === target[n]) n++
  const line = target.slice(0, n).split('\n').length
  return { same: false, detail: 'client.js and the pieces differ from line ' + line + ' of client.js' }
}

const main = (cmd) => {
  const manifest = readManifest()
  const targetPath = join(REPO, manifest.target)
  if (cmd === 'build') {
    writeFileSync(join(DIR, framePiece), sharedFrame())
    writeFileSync(targetPath, join_(readPieces(manifest, DIR)))
    console.log('built ' + manifest.target + ' from ' + manifest.parts.length + ' pieces')
  } else if (cmd === 'split') {
    const text = readFileSync(targetPath, 'utf8')
    const pieces = cut(text, manifest)
    if (join_(pieces) !== text) throw new Error('internal: the pieces do not add up to client.js')
    const keep = new Set(manifest.parts.map((p) => p.file).concat(['parts.json', 'README.md']))
    for (const f of readdirSync(DIR)) if (!keep.has(f)) rmSync(join(DIR, f))
    mkdirSync(DIR, { recursive: true })
    for (const p of pieces) writeFileSync(join(DIR, p.file), p.text)
    console.log('split ' + manifest.target + ' into ' + pieces.length + ' pieces')
  } else if (cmd === 'check') {
    const r = compare()
    if (!r.same) { console.error('FAIL ' + r.detail + '. After editing a piece: node scripts/client-parts.mjs build; after editing client.js: node scripts/client-parts.mjs split'); process.exit(1) }
    console.log('ok   client.js is the ' + manifest.parts.length + ' pieces of sources/kybernos-plugin-client/, byte for byte')
  } else {
    console.error('usage: node scripts/client-parts.mjs build|split|check'); process.exit(2)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2])
