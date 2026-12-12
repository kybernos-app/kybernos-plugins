// The stored projection values of a Session, read on DSH 0.3.0 (sessionProjections.getProjectionsFromCache) and on the
// engines before it (sessionProjectionCache.cachedSnapshot). Shapes taken from the 0.3.0-rc.1 and 0.2.3-alpha.4 sources.
import { cachedProjectionValues, canReadProjectionCache } from './projection-cache-read.mjs'

let total = 0
let echecs = 0
const ok = (nom, cond, detail) => { total += 1; if (cond) console.log('  ✓ ' + nom); else { echecs += 1; console.log('  ✗ ' + nom + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) } }

const header = { id: 'session-1', cwd: '/w' }
const vues = { tokenUsage: { uncachedInputTokens: 10, outputTokens: 5 }, title: 'Hello', modelSelection: { lastUsed: { provider: 'p', model: 'm' }, next: null } }

// DSH 0.3.0: the registry's face, called with the lower-format option; `cachedSnapshot` no longer exists.
{
  const appels = []
  const projections = { getProjectionsFromCache: (h, keys, options) => { appels.push({ h, keys, options }); return { asOfSeq: 7, values: vues, meta: {} } } }
  const vals = cachedProjectionValues({ projections, projCache: {}, header, keys: ['tokenUsage', 'title'] })
  ok('0.3.0: the values come from getProjectionsFromCache', vals !== null && vals.title === 'Hello' && vals.tokenUsage.outputTokens === 5, vals)
  ok('0.3.0: called with the header, the keys and acceptLowerFormatVersion', appels.length === 1 && appels[0].h === header && appels[0].keys.join() === 'tokenUsage,title' && appels[0].options.acceptLowerFormatVersion === true, appels)
  ok('0.3.0: the engine can read the cache without the old face', canReadProjectionCache({ projections, projCache: {} }) === true)
  ok('0.3.0: no stored rows (undefined) gives null, not an empty object', cachedProjectionValues({ projections: { getProjectionsFromCache: () => undefined }, projCache: null, header, keys: [] }) === null)
  ok('0.3.0: a throwing read gives null', cachedProjectionValues({ projections: { getProjectionsFromCache: () => { throw new Error('bad row') } }, projCache: null, header, keys: [] }) === null)
}

// DSH 0.2.3: the cache's own face, with TWO arguments (the old reads put an event count in second place).
{
  const appels = []
  const projCache = { cachedSnapshot: (...args) => { appels.push(args); return { asOfSeq: 3, values: vues } } }
  const vals = cachedProjectionValues({ projections: { register () {} }, projCache, header, keys: ['modelSelection'] })
  ok('0.2.3: the values come from cachedSnapshot when the registry has no cache read', vals !== null && vals.modelSelection.lastUsed.model === 'm', vals)
  ok('0.2.3: cachedSnapshot gets (header, keys), never a count', appels.length === 1 && appels[0].length === 2 && appels[0][0] === header && Array.isArray(appels[0][1]), appels)
  ok('0.2.3: a 0.3.0 registry that finds nothing falls back to the old face when it exists', cachedProjectionValues({ projections: { getProjectionsFromCache: () => undefined }, projCache, header, keys: [] }) !== null)
}

// Neither face, or no header: nothing is invented.
ok('no face at all: null, and canRead says no', cachedProjectionValues({ projections: null, projCache: null, header, keys: [] }) === null && canReadProjectionCache({ projections: null, projCache: undefined }) === false)
ok('no header: null', cachedProjectionValues({ projections: { getProjectionsFromCache: () => ({ values: vues }) }, projCache: null, header: undefined, keys: [] }) === null)

console.log(`\nPROJECTION CACHE READ — ${total} assertions, ${echecs} failure(s)`)
process.exit(echecs === 0 ? 0 : 1)
