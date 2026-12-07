// The imported catalogue is written again when DSH's live route no longer lists it (a cloud computer's start re-renders a one-model route
// over the whole llm-pi-ai entry: recette 2026-12-07, the trial computer's picker offered one model out of 138).
//
//   node packages/kybernos-cloud/test-route-live.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { routeIdsOf, routeHolds } from './route-live.mjs'

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail)); if (!ok) failed += 1 }
const forms = (models) => [{ ns: 'other', value: {} }, { ns: 'llm-pi-ai', value: { providers: { kybernos: { models } } } }]

check('the live ids are read from llm-pi-ai › providers › kybernos, sorted', JSON.stringify(routeIdsOf(forms([{ id: 'b' }, { id: 'a' }, null]), 'kybernos')) === '["a","b"]')
check('no settings form, no provider: DSH cannot say (undefined)', routeIdsOf([], 'kybernos') === undefined && routeIdsOf(forms([]).slice(0, 1), 'kybernos') === undefined && routeIdsOf(null, 'kybernos') === undefined)
check('the computer\'s one-model route does not hold the 138 imported: the catalogue is written again', routeHolds(['deepseek-v4.1-flash'], ['beam-contributor', 'deepseek-v4.1-flash']) === false)
check('the same ids in another order hold: nothing rewritten', routeHolds(['a', 'b'], ['b', 'a']) === true)
check('DSH cannot say: taken as holding (no rewrite for nothing)', routeHolds(undefined, ['a']) === true)
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.js'), 'utf8')
check('the « already imported » shortcut also asks the live route', /&& routeHolds\(liveRouteIds\(\), known\.ids\)\) \{/.test(src))

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
