// Main-session failover: the chat moves to the next whitelist model when its own cannot answer.
//   node packages/kybernos-auto/test-failover.mjs
// Driven with fake `agent/request-error` / `agent/assistant-stream` payloads, a fake agent whose model is selected
// (DSH 0.2.3-alpha.4: the model of a step is fixed before `agent/request`), a fake clock and the REAL breaker.
import { IMMEDIATE_CODES, TRANSIENT_CODES, createFailover, issueOf, routeKey } from './failover.mjs'
import { apresIssue, etatDisjoncteur, PAUSE_MIN_MS, PAUSE_MAX_MS } from './resilience.mjs'
import { mountFailover, mountRouting } from './index.js'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}

const WHITELIST = ['zai/glm-5', 'openrouter/qwen/qwen-coder', 'ollama-local/llama3']
const PRIMARY = { provider: 'deepseek', model: 'deepseek-chat' }

const world = (opts = {}) => {
  const w = { t: 1_000_000, enabled: opts.enabled !== false, whitelist: opts.whitelist || WHITELIST, health: {}, notes: [], logs: [], skipped: opts.skipped || [] }
  w.fo = createFailover({
    settings: () => ({ enabled: w.enabled }),
    health: () => w.health,
    note: (model, issue) => { w.notes.push({ model, issue }); w.health[model] = apresIssue(w.health[model], issue, w.t) },
    fallbacks: () => w.whitelist,
    skip: (id) => w.skipped.indexOf(id) >= 0,
    now: () => w.t,
    log: (l) => w.logs.push(l)
  })
  return w
}
const makeAgent = (id = 'agent-1', sel = PRIMARY) => {
  const a = { id, sel: { ...sel }, selects: [] }
  a.model = { current: () => a.sel, select: (s) => { a.selects.push(routeKey(s)); a.sel = { ...s } } }
  return a
}
const failure = (w, agent, code, { signal = new AbortController().signal, downstream } = {}) => {
  let nextCalls = 0
  const p = w.fo.onRequestError({ agent, turn: 1, step: 1, failure: { code, message: code + ' happened' }, signal }, async () => { nextCalls += 1; return downstream })
  return p.then((action) => ({ action, nextCalls }))
}
const answered = (w, agent) => w.fo.onStream({ agent, frame: { type: 'end', outcome: { kind: 'committed', eventType: 'assistant/message' } } })

console.log('off by default')
{
  const w = world({ enabled: false })
  const a = makeAgent()
  const r = await failure(w, a, 'AUTH')
  check('a failure is handed to the engine untouched (next called once)', r.action === undefined && r.nextCalls === 1)
  check('nothing is recorded, nothing selected', w.notes.length === 0 && a.selects.length === 0)
}

console.log('a refused key (cannot be fixed by waiting)')
{
  const w = world()
  const a = makeAgent()
  const r = await failure(w, a, 'AUTH')
  check('the engine\'s own retries are not consulted, the failure stays terminal', r.action === undefined && r.nextCalls === 0, r)
  check('the failed model is noted with its real classification', w.notes.length === 1 && w.notes[0].model === 'deepseek/deepseek-chat' && w.notes[0].issue.etat === 'erreur', w.notes)
  check('its breaker is open for a long pause', etatDisjoncteur(w.health['deepseek/deepseek-chat'], w.t) === 'open' && w.health['deepseek/deepseek-chat'].openUntil - w.t >= PAUSE_MAX_MS)
  check('the first whitelist model is selected for the next attempt', a.selects.join() === 'zai/glm-5', a.selects)
  check('the page can say where it went and why', w.fo.view().last.from === 'deepseek/deepseek-chat' && w.fo.view().last.to === 'zai/glm-5' && w.fo.view().last.code === 'AUTH')
}

console.log('a transient failure goes through the engine\'s own retries first')
{
  const w = world()
  const a = makeAgent()
  const retried = await failure(w, a, 'SERVER', { downstream: { kind: 'retry' } })
  check('when the engine retries the same model, nothing moves', retried.action.kind === 'retry' && retried.nextCalls === 1 && w.notes.length === 0 && a.selects.length === 0)
  const gaveUp = await failure(w, a, 'SERVER', { downstream: undefined })
  check('when the engine gives up, the next model is selected', gaveUp.action === undefined && gaveUp.nextCalls === 1 && a.selects.join() === 'zai/glm-5')
  check('the failed model is set aside for one minute, cause kept', w.health['deepseek/deepseek-chat'].openUntil - w.t === PAUSE_MIN_MS && w.health['deepseek/deepseek-chat'].lastError.code === 'SERVER')
}

console.log('the primary comes back, it is never sticky')
{
  const w = world()
  const a = makeAgent()
  await failure(w, a, 'TIMEOUT')
  check('moved to the fallback', routeKey(a.sel) === 'zai/glm-5')
  answered(w, a)
  check('while its pause runs, an answer keeps the fallback', routeKey(a.sel) === 'zai/glm-5')
  w.t += PAUSE_MIN_MS + 1000
  answered(w, a)
  check('once the pause ends, the next answer selects the person\'s model back', routeKey(a.sel) === 'deepseek/deepseek-chat', a.selects)
}

console.log('a trial that answers closes the breaker')
{
  const w = world()
  const a = makeAgent()
  await failure(w, a, 'AUTH')
  w.health['zai/glm-5'] = apresIssue(undefined, { etat: 'bascule', code: 'TIMEOUT', message: '' }, w.t - PAUSE_MIN_MS - 1)
  const before = w.notes.length
  answered(w, a)
  check('the committed answer of a model on trial is noted as a success', w.notes.length === before + 1 && w.notes[w.notes.length - 1].issue.etat === 'ok')
  const quiet = world()
  const b = makeAgent('b')
  answered(quiet, b)
  check('an agent that never failed writes nothing (no I/O per message)', quiet.notes.length === 0)
  quiet.fo.onStream({ agent: b, frame: { type: 'chunk' } })
  check('chunks are ignored', quiet.notes.length === 0)
}

console.log('what must never move')
{
  const w = world()
  const a = makeAgent()
  const ctl = new AbortController(); ctl.abort()
  const cancelled = await failure(w, a, 'AUTH', { signal: ctl.signal })
  check('a turn the person cancelled', cancelled.action === undefined && cancelled.nextCalls === 1 && w.notes.length === 0)
  for (const code of ['CONTEXT_WINDOW_EXCEEDED', 'INVALID_REQUEST', 'SOMETHING_NEW']) {
    const r = await failure(w, a, code)
    check('failure ' + code + ' is not about the model', r.action === undefined && r.nextCalls === 1 && w.notes.length === 0, r)
  }
  const routed = world({ skipped: ['routed'] })
  const c = makeAgent('routed')
  const r = await failure(routed, c, 'AUTH')
  check('a chat Auto Mode routed (it has its own chain)', r.nextCalls === 1 && c.selects.length === 0 && routed.notes.length === 0)
  const noSelect = await failure(w, { id: 'old', model: { current: () => PRIMARY } }, 'AUTH')
  check('an agent without model.select', noSelect.nextCalls === 1 && w.notes.length === 0)
}

console.log('the chain is finite')
{
  const w = world({ whitelist: ['zai/glm-5', 'ollama-local/llama3'] })
  const a = makeAgent()
  for (let i = 0; i < 6; i += 1) await failure(w, a, 'AUTH')
  check('every model is selected once, then the engine\'s own error stands', a.selects.join() === 'zai/glm-5,ollama-local/llama3', a.selects)
  const w2 = world({ whitelist: [] })
  const b = makeAgent()
  await failure(w2, b, 'AUTH')
  check('an empty whitelist: nothing selected', b.selects.length === 0 && w2.notes.length === 1)
}

console.log('the classification')
{
  check('a refused key keeps its real class', issueOf('AUTH', 'bad key').etat === 'erreur')
  check('a rate limit keeps the limit pause', issueOf('RATE_LIMIT', '').etat === 'limite')
  check('a model that said it is not a language model is set aside for an hour', issueOf('INVALID_REQUEST', 'This is not a language model').etat === 'hors-jeu')
  check('a server error, a timeout or a missing adapter is "could not serve just now"', ['SERVER', 'TIMEOUT', 'TRANSPORT', 'NO_ADAPTER'].every((c) => issueOf(c, '').etat === 'bascule'))
  check('the two lists do not overlap', IMMEDIATE_CODES.every((c) => TRANSIENT_CODES.indexOf(c) < 0))
}

console.log('mounting')
{
  const registered = []
  const ctx = {
    effect: (fn, label) => { const d = fn(); registered.push({ label, d }); return d },
    on: (event, handler, options) => { registered.push({ event, handler, options }); return () => {} }
  }
  const w = world()
  mountFailover(ctx, w.fo)
  const events = registered.filter((r) => r.event !== undefined)
  check('both engine generations and stream are hooked, never agent/request', events.map((e) => e.event).sort().join() === 'agent/assistant-stream,agent/request-error,agent/request-finish', events)
  const finish = events.find(e => e.event === 'agent/request-finish')
  check('finish hook precedes native retries', finish?.options?.prepend === true)
  const agent = makeAgent()
  const ctrl = new AbortController()
  const attempt = (kind, code = 'AUTH') => ({ agent, config: PRIMARY, signal: ctrl.signal, reason: { kind, failure: { code } } })
  let calls = 0
  const next = async () => { calls++ }
  if (finish) {
    for (const kind of ['stop', 'length', 'tool_calls', 'aborted', 'unknown']) await finish.handler(attempt(kind), next)
    check('success and abort pass through exactly once without breaker changes', calls === 5 && !w.notes.length && !agent.selects.length)
    await finish.handler(attempt('error', 'SERVER'), async () => { ctrl.abort() })
    check('cancellation during downstream handling stops failover', !w.notes.length && !agent.selects.length)
    await finish.handler({ ...attempt('error'), signal: new AbortController().signal }, next)
    check('finish error selects one fallback without resending', agent.selects.length === 1 && w.notes.length === 1 && calls === 5)
  }
  registered.length = 0
  const seen = []
  mountRouting(ctx, { onRequestError: p => seen.push(p) })
  const route = registered.find(e => e.event === 'agent/request-finish')
  const fresh = new AbortController().signal
  for (const kind of ['stop', 'aborted', 'error']) await route?.handler({ ...attempt(kind), signal: fresh }, next)
  check('Auto routing receives only normalized failures', seen.length === 1 && seen[0].failure.code === 'AUTH' && seen[0].provider === PRIMARY.provider)
  check('the request-error hook runs first in line', events.find((e) => e.event === 'agent/request-error').options.prepend === true)
  const broken = { effect: () => { throw new Error('no effect service') }, on: () => () => {} }
  let threw = null
  const realError = console.error
  console.error = () => {}
  try { mountFailover(broken, w.fo) } catch (e) { threw = e } finally { console.error = realError }
  check('a DSH that cannot hook an event does not stop here', threw === null)
}

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
