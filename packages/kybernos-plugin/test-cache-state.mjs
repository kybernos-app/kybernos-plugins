#!/usr/bin/env node
// « Cache hit » of the Session panel (Auto Mode lot 6, 2026-12-18): warm or cold from the time since the chat's last model call; minutes left
// only where the provider's rule is fixed. Runs the pure block of the shipped client.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')
const a = src.indexOf('// KB-CACHE-PURE-BEGIN')
const b = src.indexOf('// KB-CACHE-PURE-END')
let fail = 0
const ok = (name, cond, detail) => { if (cond) console.log('  ✓ ' + name); else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' → ' + JSON.stringify(detail))) } }
ok('the pure block is in the client', a > 0 && b > a)
const kbCacheState = new Function(src.slice(a, b) + '\nreturn kbCacheState')()
const T = 10_000_000
const min = 60 * 1000
ok('no call seen in this page: nothing said', kbCacheState(undefined, T, 'anthropic') === null)
ok('a call 2 min ago at Anthropic: warm, ~3 min left', JSON.stringify(kbCacheState(T - 2 * min, T, 'anthropic')) === JSON.stringify({ state: 'warm', left: 3 }))
ok('...elsewhere: warm, no time left given', JSON.stringify(kbCacheState(T - 2 * min, T, 'openai')) === JSON.stringify({ state: 'warm', left: null }))
ok('between 5 min and an hour: not known', kbCacheState(T - 20 * min, T, 'anthropic') === null)
ok('over an hour: cold', kbCacheState(T - 61 * min, T, 'kybernos').state === 'cold')
if (fail > 0) { console.log(fail + ' failed'); process.exit(1) }
console.log('all passed')
