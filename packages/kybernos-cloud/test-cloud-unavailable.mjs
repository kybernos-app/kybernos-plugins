// The supplier behind Kybernos Cloud is never named in a chat (owner, 2026-12-18). Pure: no server, no network.
import { readFileSync } from 'node:fs'
import { cleanCloudStream, rewordFailure, CLOUD_UNAVAILABLE, CLOUD_UNAVAILABLE_TEXT } from './cloud-unavailable.mjs'
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))) }
const RAW = '400: {"message":"Team budget exceeded. Current spend: $50.01, limit: $50.00. To keep sending requests, a team owner or AI Gateway Budget Manager needs to raise the team budget in AI Gateway Budgets & Spend (https://vercel.com/d?to=x).","type":"invalid_request_error","param":null,"code":"upstream_rejected"}'
const end = (message, code = 'INVALID_REQUEST') => [{ type: 'finish', reason: { kind: 'error', failure: { message, code, status: 400, requestId: 'r1' } } }]
const run = async (provider, chunks) => { const out = []; const log = []; for await (const c of cleanCloudStream({ provider, model: 'm' }, () => (async function * () { yield * chunks })(), (l) => log.push(l))) out.push(c); return { out, log } }

const seen = await run('kybernos', [{ type: 'usage', usage: {} }, ...end(RAW)])
const shown = seen.out[1].reason.failure
check('the owner\'s error is said in plain words, under its own code', shown.code === CLOUD_UNAVAILABLE && shown.message === CLOUD_UNAVAILABLE_TEXT && shown.requestId === 'r1', shown)
check('no supplier, JSON, amount or address is left', !/vercel|gateway|[{}$]|http|budget/i.test(shown.message))
check('the raw text goes to the log', seen.log.length === 1 && seen.log[0].includes('Team budget exceeded'))
const own = '402: {"message":"Your budget for the last 30 days is used up.","code":"insufficient_quota"}'
check('the person\'s own budget keeps its words', (await run('kybernos', end(own, 'QUOTA'))).out[0].reason.failure.message === own)
check('an ordinary error is untouched', rewordFailure({ message: '400: bad tool schema', code: 'INVALID_REQUEST' }) === null && rewordFailure(null) === null && rewordFailure({}) === null)
check('another route (the person\'s own key) keeps its provider\'s words', (await run('my-gateway', end(RAW))).out[0].reason.failure.message === RAW)
const GPU_RAW = '500: {"message":"My GPU: the server refused the task (internal_error, 500).","type":"kybernos_gpu","code":"internal_error"}'
const gpu = (await run('kybernos-gpu', end(GPU_RAW, 'SERVER'))).out[0].reason.failure
check('« My GPU » says its sentence alone, without JSON or internal code', gpu.message === 'My GPU: the server refused the task.' && gpu.code === 'SERVER', gpu)
check('...a message that is not JSON is kept', (await run('kybernos-gpu', end('fetch failed', 'NETWORK'))).out[0].reason.failure.message === 'fetch failed')
// Recette 2026-12-22, R22-50 and R22-51.
const gone = (await run('my-gateway', [{ type: 'finish', reason: { kind: 'error', failure: { message: '404: {"message":"model faux-2 not found","type":"error"}', code: 'PI_AI_ERROR', status: 404 } } }])).out[0].reason.failure
check('a model its provider no longer serves is said in words', gone.code === 'MODEL_GONE' && !/[{}]|404/.test(gone.message), gone)
const quota = (await run('my-gateway', end('402: {"message":"insufficient_quota"}', 'QUOTA'))).out[0].reason.failure
check('another provider\'s quota has its own code, so it is not explained with the Kybernos allowance', quota.code === 'PROVIDER_QUOTA' && quota.message.includes('my-gateway'), quota)
const text = [{ type: 'text-delta', index: 0, text: 'Vercel AI Gateway budgets' }, { type: 'finish', reason: { kind: 'stop' } }]
check('an answer that talks about the supplier is untouched', JSON.stringify((await run('kybernos', text)).out) === JSON.stringify(text))
check('the bundle mounts it outermost', /ctx\.on\('llm\/stream', \(options, next\) => cleanCloudStream\([^\n]+\{ prepend: true \}\)/.test(readFileSync(new URL('./index.js', import.meta.url), 'utf8')))
console.log(failed === 0 ? 'ALL PASS' : failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
