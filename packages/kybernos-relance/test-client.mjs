// ═══════════════════════════════════════════════════════════════════════════
// Tests for kybernos-relance/client.js, outside the browser.
//
// DSH 0.2.x removed the unauthenticated `/plugins/events` SSE endpoint and
// fixed the underlying restart-reload bug in `@deepseek-ai/dsh-client-hmr`
// (revisions are now keyed on artifact mtime/ctime/size, not a per-process
// random nonce, and graph sync runs over the authenticated `pluginEvents/follow`
// Remote stream). The client half of `kybernos-relance` must therefore stay a
// guarded no-op module and NEVER open an EventSource to `/plugins/events`
// (which returned 404 on every page visit — DSH-05).
//
// Usage: node packages/kybernos-relance/test-client.mjs
// ═══════════════════════════════════════════════════════════════════════════

import { readFileSync } from 'node:fs'

const SOURCE = new URL('./client.js', import.meta.url)

const openedUrls = []
class SpyEventSource {
  constructor (url) { openedUrls.push(String(url)) }
  addEventListener () {}
  close () {}
}

let reloads = 0
let definition
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } } }
globalThis.EventSource = SpyEventSource
globalThis.location = { reload: () => { reloads += 1 } }

const fail = (message) => { console.error(`✗ ${message}`); process.exitCode = 1 }
const check = (label, actual, expected) => {
  if (actual === expected) console.log(`✓ ${label} (${String(actual)})`)
  else fail(`${label}: expected ${String(expected)}, got ${String(actual)}`)
}

const code = readFileSync(SOURCE, 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n')
check('no dead /plugins/events URL in client code', code.includes('/plugins/events'), false)
check('no EventSource usage in client code', /\bEventSource\b/.test(code), false)

await import(SOURCE.href)
check('client bundle registers with ModuleLoader', typeof definition, 'object')
check('module identifier', definition.id, '@local/kybernos-relance')

const plugin = definition.factory({})
check('cordis contract: apply function', typeof plugin.apply, 'function')
check('cordis contract: empty inject array', JSON.stringify(plugin.inject), '[]')
check('cordis contract: plugin name', plugin.name, 'kybernos-relance')

let effectCalls = 0
plugin.apply({ effect: (fn) => { effectCalls += 1; if (typeof fn === 'function') return fn() } })
check('DSH-05: apply opens zero EventSource connections (no /plugins/events 404)', openedUrls.length, 0)
check('apply registers no unnecessary effects', effectCalls, 0)
check('apply triggers no page reload', reloads, 0)

if (process.exitCode !== 1) console.log('\nAll green.')
