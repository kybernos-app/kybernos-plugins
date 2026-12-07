#!/usr/bin/env node
// packages/kybernos-plugin/client.js and its pieces (sources/kybernos-plugin-client/) say the same thing, byte for byte, and cutting is lossless.
// Usage: node scripts/test-client-parts.mjs   (exit 0 = all pass)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compare, cut, join_, readManifest, DIR } from './client-parts.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || !detail ? '' : '  -- ' + detail)); if (!cond) failed += 1 }

const manifest = readManifest()
const r = compare()
ok('client.js is the concatenation of its pieces (after editing a piece: node scripts/client-parts.mjs build; after editing client.js: … split)', r.same, r.detail)

const text = readFileSync(join(DIR, '..', '..', manifest.target), 'utf8')
let pieces = null
try { pieces = cut(text, manifest) } catch (e) { ok('every heading of parts.json is found exactly once in client.js, in order', false, e.message) }
if (pieces !== null) {
  ok('every heading of parts.json is found exactly once in client.js, in order', true)
  ok('cutting client.js and joining the pieces gives it back unchanged', join_(pieces) === text)
  ok('no piece is empty and none passes 6,000 lines (cut it in two in parts.json)', pieces.every((p) => p.text.length > 0 && p.text.split('\n').length <= 6000),
    pieces.filter((p) => p.text.split('\n').length > 6000).map((p) => p.file).join(', '))
}

const tiny = { parts: [{ file: 'a', from: null }, { file: 'b', from: '// ── B' }] }
ok('a missing heading is refused by name, never cut elsewhere', (() => { try { cut('x\n', tiny); return false } catch (e) { return /b: heading/.test(e.message) } })())
ok('a heading found twice is refused', (() => { try { cut('x\n// ── B\n  // ── B\n', tiny); return false } catch (e) { return /2 times/.test(e.message) } })())
ok('the cut keeps every byte, the last line without a newline included', join_(cut('a\n  // ── B one\nc', tiny)) === 'a\n  // ── B one\nc')

process.exit(failed ? 1 : 0)
