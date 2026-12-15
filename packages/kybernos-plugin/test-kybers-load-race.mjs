// The Kybers sidebar's shared store draws only the answer of the last load asked for, and an older load settling does not free the slot
// of the newer one (bug hunt 2026-12-09, client-01). The real `load` is sliced out of client.js and played with a stand-in host.
//   node packages/kybernos-plugin/test-kybers-load-race.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')
const start = src.indexOf('    const load = (sidArg, force) => {')
const end = src.indexOf('    // (01/10) Le pont host appelle ceci', start)
if (start < 0 || end < start) { console.log('  ✗ the load() block of the shared store was not found in client.js'); process.exit(1) }

let failed = 0
const check = (label, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + label + (cond ? '' : ' — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const calls = []
const pending = []
const ctx = vm.createContext({
  console: { log () {}, error () {} },
  kbt: (k) => k,
  kbAgentTeamsFill: () => {},
  kbStoreArtifacts: async () => [],
  host: { call: (name, args) => new Promise((resolve, reject) => { calls.push(args.sessionId); pending.push({ sid: args.sessionId, resolve, reject }) }) },
})
vm.runInContext([
  'let inflight = null', 'let inflightSid = null', 'let activeSid = null',
  'let state = { loading: false, data: null, loadedSid: null, error: null }',
  'const set = (patch) => { state = Object.assign({}, state, patch) }',
  src.slice(start, end),
  'globalThis.api = { load, peek: () => ({ busy: inflight !== null, data: state.data, loadedSid: state.loadedSid, error: state.error, loading: state.loading }) }',
].join('\n'), ctx)
const api = ctx.api
const tick = async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0)) }
const answer = (id) => ({ ok: true, kybers: [{ id }], sessionId: id })
const take = (sid) => pending.splice(pending.findIndex((p) => p.sid === sid), 1)[0]

console.log('a load overtaken by a chat switch')
api.load('A'); await tick()
api.load('B'); await tick()
take('B').resolve(answer('B')); await tick()
take('A').resolve(answer('A')); await tick()
check('the chat on screen (B) stays drawn when the chat left (A) answers last', api.peek().data.kybers[0].id === 'B' && api.peek().loadedSid === 'B', api.peek())

console.log('an older load failing late')
api.load('C'); await tick()
api.load('D'); await tick()
take('D').resolve(answer('D')); await tick()
take('C').reject(new Error('late failure')); await tick()
check('its error is not drawn over the newer answer', api.peek().error === null && api.peek().data.kybers[0].id === 'D', api.peek())

console.log('an older load settling while the newer one runs')
api.load('E'); await tick()
api.load('F'); await tick()
take('E').resolve(answer('E')); await tick()
check('the slot still holds the newer load', api.peek().busy === true, api.peek())
const before = calls.length
api.load('F'); await tick()
check('asking again for F joins the load in flight instead of sending a second one', calls.length === before, calls.slice(before))
take('F').resolve(answer('F')); await tick()
check('F is drawn and the slot is free once it answered', api.peek().data.kybers[0].id === 'F' && api.peek().busy === false && api.peek().loading === false, api.peek())

console.log('a forced read after a write')
api.load('G'); await tick()
const beforeG = calls.length
api.load('G', true); await tick()
check('a forced read starts a fresh request instead of joining the one in flight', calls.length === beforeG + 1, calls.slice(beforeG))
take('G').resolve(answer('G-old')); await tick()
take('G').resolve(answer('G-new')); await tick()
check('the forced answer wins and the earlier one is ignored', api.peek().data.kybers[0].id === 'G-new' && api.peek().busy === false, api.peek())

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
