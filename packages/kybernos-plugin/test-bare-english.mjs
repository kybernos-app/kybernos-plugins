#!/usr/bin/env node
/** No new bare English in the core client (recette 2026-12-12, « axe 7.1 »).
 *
 *  The defect the campaign found was never the translation mechanism (1,098 calls go through `kbe`, the dictionaries are at parity): it was the BARE
 *  literal, an English sentence written straight into a label, an aria-label, a placeholder or a title, which a French screen shows as it is (the
 *  « Pin an app » dialog, the model picker of a role, the avatar hint). This test reads the pieces of client.js and counts those literals by shape:
 *
 *    - the last child of an `h(...)` call that is a capitalised English word or sentence: `}, 'Save')`
 *    - `'aria-label': 'Close'`, and a `placeholder:` / `title:` that is a sentence of two words or more.
 *
 *  It is a ratchet, like test-skills-ratchet: the count may only go down. A new bare literal fails here; write `kbe('English', 'Français')` instead.
 *  When you remove some, lower CEILING to the new count. The surfaces the campaign named are held at zero by name (FIXED), so they cannot come back.
 *
 *  Usage: node packages/kybernos-plugin/test-bare-english.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const partsDir = join(here, '..', '..', 'sources', 'kybernos-plugin-client')

// The count on 2026-12-12 after the recette fixes. It may only go down.
const CEILING = 69

const SHAPES = [
  /\}, '([A-Z][a-z]+(?: [^'\n]*)?)'\)/g,
  /'aria-label': '([A-Z][a-z][^'\n]*)'/g,
  /placeholder: '([A-Z][a-z][^'\n]* [^'\n]*)'/g,
  /title: '([A-Z][a-z][^'\n]* [^'\n]*)'/g
]
const hits = []
for (const f of readdirSync(partsDir).filter((n) => n.endsWith('.js')).sort()) {
  const lines = readFileSync(join(partsDir, f), 'utf8').split('\n')
  lines.forEach((l, i) => { for (const re of SHAPES) for (const m of l.matchAll(re)) hits.push({ f, line: i + 1, text: m[1] }) })
}
assert.ok(hits.length > 0, 'the scan reads the pieces (a count of 0 means the pieces were not found)')
assert.ok(hits.length <= CEILING, 'bare English literals in the client: ' + hits.length + ' (ceiling ' + CEILING + '). New ones:\n  ' +
  hits.slice(-Math.max(1, hits.length - CEILING)).map((x) => x.f + ':' + x.line + ' ' + JSON.stringify(x.text.slice(0, 60))).join('\n  ') +
  '\nWrite kbe(\'English\', \'Français\') instead.')
ok('bare English literals: ' + hits.length + ' (ceiling ' + CEILING + ', may only go down)')
if (hits.length < CEILING) console.log('    note: lower CEILING to ' + hits.length + ' in this file')

// The surfaces the campaign named: none of their sentences is bare any more.
const src = (f) => readFileSync(join(partsDir, f), 'utf8')
const FIXED = [
  ['13-team-skills.js', ['Pin an app to sidebar', 'Edit pinned app', 'Another pinned app already uses this link.', 'Or enter an address', 'Icon and title', 'No HTML creations found yet']],
  ['20-team-members-tab.js', ['Your plans', 'No model on this route.', '↑↓ move · ⏎ pick · esc close', 'Optional Kybernos (Built-in) LLM fallback', 'Driver native model']],
  ['12-team-quality-score.js', ['PNG, JPG, WebP, GIF or SVG · max 3 MB.']]
]
for (const [f, phrases] of FIXED) {
  const s = src(f)
  for (const p of phrases) {
    // every string literal that starts with the phrase is the English half of a kbe call (a comment may quote it freely)
    for (let at = s.indexOf("'" + p); at >= 0; at = s.indexOf("'" + p, at + 1)) {
      // the English half of kbe('…', '…'), or the English of a bilingual table row ['id', 'English', 'Français']
      assert.ok(s.slice(Math.max(0, at - 4), at) === 'kbe(' || /\['[a-z]+', $/.test(s.slice(Math.max(0, at - 30), at)), f + ': « ' + p + ' » is written bare (not as the English half of kbe)')
    }
  }
}
ok('the dialogs the campaign named (pin an app, the role\'s model picker, the avatar hint) speak through kbe')

console.log('\n' + pass + ' checks passed')
