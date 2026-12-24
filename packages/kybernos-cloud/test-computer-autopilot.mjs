// Autopilot and run modes per chat: storage stays backward compatible and ignores stale autopilot flags, while autopilot itself is supplied only by the live native Goal of the exact agent.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  AUTOPILOT_PROMPT, AUTOPILOT_PROMPT_MAX, computerChoiceOf, createComputerTurn, nextComputerChoice,
  renderComputerPrompt, renderTargetPrompt, storedComputerChoice,
} from './computer-turn.mjs'

let passed = 0
const ok = (name) => { passed += 1; console.log('  ✓ ' + name) }

const COMPUTER = '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01'
const KYBER = 'kyby_abc123'
const THREAD = '7a6b5c4d-1111-4222-8333-444455556666'
const IDENTITY = { status: 200, body: { kyber_id: KYBER, thread_id: THREAD } }
const ACCEPTED = { status: 202, body: { job: { id: 'j1' }, thread_id: THREAD, message: { id: 41, position: 7, role: 'user' }, deduplicated: false } }

{
  // Storage: legacy entries keep their old meaning, defaults are local, stale autopilot fields are ignored, and the compact shape on disk is unchanged for ordinary cloud picks.
  assert.deepEqual(computerChoiceOf(null), { target: null, mode: 'local' })
  assert.deepEqual(computerChoiceOf({}), { target: null, mode: 'local' })
  assert.deepEqual(computerChoiceOf({ autopilot: true }), { target: null, mode: 'local' }, 'a stale local autopilot flag is ignored')
  assert.deepEqual(computerChoiceOf({ computer_id: COMPUTER, name: 'Home' }), { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, 'a legacy target reads as cloud delegation, as before')
  assert.deepEqual(computerChoiceOf({ computer_id: COMPUTER, name: 'Home', autopilot: true }), { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, 'a stale stored autopilot flag is ignored')
  assert.deepEqual(computerChoiceOf({ computer_id: COMPUTER, name: 'Home', mode: 'hybrid', autopilot: true }), { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'hybrid' })
  assert.deepEqual(computerChoiceOf({ computer_id: COMPUTER, name: 'Home', mode: 'local', autopilot: true }), { target: null, mode: 'local' }, 'local never keeps a target')
  assert.deepEqual(storedComputerChoice({ target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud', autopilot: true }), { computer_id: COMPUTER, name: 'Home' }, 'plain cloud keeps the legacy file shape and never writes autopilot')
  assert.deepEqual(storedComputerChoice({ target: null, mode: 'local', autopilot: true }), {}, 'local autopilot is not persisted')
  assert.deepEqual(storedComputerChoice({ target: { computer_id: COMPUTER, name: 'Home' }, mode: 'hybrid', autopilot: true }), { computer_id: COMPUTER, name: 'Home', mode: 'hybrid' })
  const roundTrip = computerChoiceOf(storedComputerChoice({ target: { computer_id: COMPUTER, name: 'Home' }, mode: 'hybrid' }))
  assert.deepEqual(roundTrip, { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'hybrid' })
  ok('legacy choices read as before, stale autopilot flags are ignored, and plain cloud keeps the compact on-disk shape')
}

{
  // Request validation and merge rules: legacy bodies keep their old defaults, autopilot is never accepted or rejected from the body, and remote picks always ask for the paid check.
  const local = computerChoiceOf(null)
  const legacyPick = nextComputerChoice(local, { computer_id: COMPUTER, name: 'Home' })
  assert.deepEqual(legacyPick, { ok: true, choice: { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, requiresPaid: true }, 'a legacy pick still means cloud and keeps the paid guard')
  const localStale = nextComputerChoice(local, { computer_id: null, name: '', mode: 'local', autopilot: true })
  assert.deepEqual(localStale, { ok: true, choice: { target: null, mode: 'local' }, requiresPaid: false }, 'stale autopilot in a local body is ignored and needs no plan')
  const nonBooleanStale = nextComputerChoice(local, { computer_id: null, name: '', mode: 'local', autopilot: 'yes' })
  assert.deepEqual(nonBooleanStale, { ok: true, choice: { target: null, mode: 'local' }, requiresPaid: false }, 'even a malformed stale flag is ignored')
  const hybridStale = nextComputerChoice(local, { computer_id: COMPUTER, name: 'Home', mode: 'hybrid', autopilot: true })
  assert.equal(hybridStale.ok, true)
  assert.deepEqual(hybridStale.choice, { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'hybrid' })
  assert.equal(hybridStale.requiresPaid, true, 'hybrid needs the paid guard')
  const backLocal = nextComputerChoice(hybridStale.choice, { computer_id: null, name: '', mode: 'local', autopilot: true })
  assert.deepEqual(backLocal, { ok: true, choice: { target: null, mode: 'local' }, requiresPaid: false }, 'taking the computer away keeps local routing and needs no plan')
  const stalePick = nextComputerChoice(hybridStale.choice, { computer_id: COMPUTER, name: 'Home', mode: 'local', autopilot: true })
  assert.deepEqual(stalePick, { ok: true, choice: { target: null, mode: 'local' }, requiresPaid: false }, 'local clears a stale computer and spends nothing')
  for (const [current, raw, error] of [
    [local, { sessionId: 's', computer_id: null, mode: 'turbo', autopilot: true }, 'mode_invalide'],
    [local, { sessionId: 's', mode: 'hybrid', autopilot: true }, 'ordinateur_requis'],
    [local, { sessionId: 's', computer_id: null, mode: 'cloud', autopilot: true }, 'ordinateur_requis'],
    [local, { sessionId: 's', computer_id: 'not-a-uuid', mode: 'cloud', autopilot: false }, 'ordinateur_invalide'],
    [local, { sessionId: 's', autopilot: true }, 'ordinateur_invalide'],
    [local, {}, 'ordinateur_invalide'],
  ]) {
    const refused = nextComputerChoice(current, raw)
    assert.equal(refused.ok, false)
    assert.equal(refused.error, error)
    assert.deepEqual(current, local, 'a refused body never mutates the current choice')
  }
  ok('legacy and new bodies validate cleanly: stale flags are ignored, remote choices keep the paid flag, and refusals change nothing')
}

{
  // Prompt: mode instructions plus the bounded autopilot block only when the caller passes the derived active+armed Goal signal.
  assert.equal(renderComputerPrompt(null), '')
  assert.equal(renderComputerPrompt({ target: null, mode: 'local' }), '')
  assert.equal(renderComputerPrompt({ target: null, mode: 'local' }, false), '')
  assert.equal(renderComputerPrompt({ target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, false), renderTargetPrompt({ computer_id: COMPUTER, name: 'Home' }), 'cloud prompt stays byte-identical to the legacy one')
  assert.ok(renderTargetPrompt({ computer_id: COMPUTER, name: 'Home' }, 'cloud').includes('Do not tell the user they can close this Mac until the cloud task is confirmed accepted'), 'cloud mode waits for confirmed acceptance before saying the Mac can close')
  const dual = renderTargetPrompt({ computer_id: COMPUTER, name: 'Home' }, 'hybrid')
  assert.ok(dual.includes('hybrid') && dual.includes('cloud_computer_task') && dual.includes('heavy subtask') && dual.includes('do not retry'), 'hybrid delegates only heavy subtasks and keeps budget guidance')
  assert.ok(!dual.includes('instead of doing it on this machine'), 'hybrid does not tell the local agent to hand over the whole task')
  const localAuto = renderComputerPrompt({ target: null, mode: 'local' }, true)
  assert.equal(localAuto, AUTOPILOT_PROMPT, 'local autopilot is the fixed block with no cloud delegation instruction')
  assert.ok(!localAuto.includes('cloud_computer_task'))
  const cloudAuto = renderComputerPrompt({ target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, true)
  assert.ok(cloudAuto.includes('cloud_computer_task') && cloudAuto.includes(AUTOPILOT_PROMPT), 'cloud autopilot keeps both blocks')
  assert.ok(AUTOPILOT_PROMPT.length > 1000 && AUTOPILOT_PROMPT.length <= AUTOPILOT_PROMPT_MAX, 'autopilot prompt is bounded')
  for (const phrase of ['active, armed native Goal', 'deliverable', 'Use AI Agent Teams or agents', 'Verify the result', 'no extra privileges', 'Never bypass approvals', 'Never invent progress', '```kaby-team', 'Name: short friendly status', '```', 'actually reported', 'private reasoning', 'omit the whole block']) {
    assert.ok(AUTOPILOT_PROMPT.includes(phrase), 'autopilot prompt mentions: ' + phrase)
  }
  assert.ok(!AUTOPILOT_PROMPT.includes('turned on by the person'), 'autopilot is no longer described as a stored per-chat flag')
  assert.ok(!AUTOPILOT_PROMPT.includes('[KABY_TEAM]') && !AUTOPILOT_PROMPT.includes('[/KABY_TEAM]'), 'the old bracket delimiters are gone')
  assert.ok(AUTOPILOT_PROMPT.indexOf('```kaby-team') < AUTOPILOT_PROMPT.indexOf('Name: short friendly status') && AUTOPILOT_PROMPT.indexOf('Name: short friendly status') < AUTOPILOT_PROMPT.lastIndexOf('```'), 'team status block opens then closes in order')
  ok('autopilot prompt is bounded, tied to an active armed Goal, covers task/delegation/verification/privileges/approvals/honesty, and uses the kaby-team fenced final paragraph')
}

{
  // Remote mission: when the exact agent's live Goal makes autopilot true, the bounded instructions travel in the same dispatch, once; off and errors keep the mission safe.
  const runFake = async (autopilot) => {
    const calls = []
    const autoCalls = []
    const turn = createComputerTurn({
      apiCall: async (path, options) => {
        calls.push({ path, method: options.method, body: options.body })
        if (options.method === 'GET' && path.startsWith('/v1/me/kyby')) return IDENTITY
        if (options.method === 'POST' && path.includes('/threads/dispatch')) return ACCEPTED
        if (options.method === 'GET' && path.startsWith('/v1/threads/')) return { status: 200, body: { messages: [{ role: 'assistant', content: 'Done.', position: 8 }] } }
        return { status: 404, body: { error: 'not_found' } }
      },
      token: () => 'tok-secret', target: () => COMPUTER,
      ...(autopilot === undefined ? {} : { autopilot: (exec) => { autoCalls.push([exec]); return typeof autopilot === 'function' ? autopilot(exec) : autopilot } }),
      sleep: async () => {}, now: () => 1_000_000, turnId: () => 'dshct_autopilot',
    })
    const exec = { agent: { session: { id: 'session-auto' } }, signal: new AbortController().signal }
    const input = { mission: 'Prepare the report.', context: 'Use the quarterly figures.', sessionId: 'session-auto' }
    const out = await turn.run(input, exec)
    return { out, calls, autoCalls, exec, input }
  }
  const on = await runFake(true)
  assert.equal(on.out.ok, true)
  const dispatches = on.calls.filter((c) => c.method === 'POST' && c.path.includes('/threads/dispatch'))
  assert.equal(dispatches.length, 1, 'autopilot never adds a second dispatch')
  assert.equal(on.autoCalls.length, 1, 'autopilot is read once for the mission')
  assert.equal(on.autoCalls[0].length, 1, 'the decision receives only the exact exec')
  assert.equal(on.autoCalls[0][0], on.exec)
  const message = dispatches[0].body.message
  assert.ok(message.startsWith('Prepare the report.'), 'the mission stays first')
  assert.ok(message.includes('What the person\'s chat already settled (for context):\nUse the quarterly figures.'), 'the context stays intact')
  assert.ok(message.includes('## Autopilot for this delegated mission\n') && message.includes(AUTOPILOT_PROMPT), 'the bounded instructions travel with the mission')
  assert.ok(message.includes('complete only this mission and its deliverable, and do not take over the larger task'), 'a delegated heavy subtask does not ask the remote agent to take over the larger mission')
  assert.equal(message.split(AUTOPILOT_PROMPT).length - 1, 1, 'the block is sent exactly once')

  const off = await runFake(false)
  const offMessage = off.calls.find((c) => c.method === 'POST' && c.path.includes('/threads/dispatch')).body.message
  assert.equal(offMessage, 'Prepare the report.\n\nWhat the person\'s chat already settled (for context):\nUse the quarterly figures.', 'autopilot off leaves the mission and context byte-identical')

  const noGoalService = await runFake(undefined)
  const noGoalMessage = noGoalService.calls.find((c) => c.method === 'POST' && c.path.includes('/threads/dispatch')).body.message
  assert.equal(noGoalMessage, offMessage, 'without any goal seam the remote mission is unchanged')

  const corrupt = await runFake(() => { throw new Error('GOAL_STATE_CORRUPT') })
  assert.equal(corrupt.out.ok, true, 'a corrupt Goal read cannot stop the task')
  const corruptDispatches = corrupt.calls.filter((c) => c.method === 'POST' && c.path.includes('/threads/dispatch'))
  assert.equal(corruptDispatches.length, 1, 'a corrupt Goal read still dispatches once, without autopilot instructions')
  assert.equal(corruptDispatches[0].body.message, offMessage)

  const refusedCalls = []
  let refusedAuto = 0
  const paidRefused = createComputerTurn({
    apiCall: async (path, options) => { refusedCalls.push({ path, options }); return { status: 404, body: {} } },
    token: () => 'tok-secret', target: () => COMPUTER, paid: async () => false,
    autopilot: () => { refusedAuto += 1; return true },
    sleep: async () => {}, now: () => 1_000_000, turnId: () => 'dshct_free',
  })
  assert.equal((await paidRefused.run({ mission: 'x' })).error, 'abonnement_requis', 'paid guard runs before any autopilot propagation')
  assert.equal(refusedCalls.length, 0)
  assert.equal(refusedAuto, 0)
  ok('remote missions carry autopilot once in the existing single dispatch only when the live Goal signal is true; off, absent, and corrupt reads stay safe; paid guard runs first')
}

{
  // Host routes: per-chat persistence, top-level target and mode only, stale stored flags ignored, no cross-session leak, paid guard on remote picks, and local routing without any cloud account.
  const home = mkdtempSync(join(tmpdir(), 'kb-computer-autopilot-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const { sessionSource } = await import('./session-guard.mjs')
    const { SESSION_SECRET, browserHeaders, installSession } = await import('./lib-session-test.mjs')
    sessionSource.secret = () => SESSION_SECRET
    installSession(home)
    const routes = new Map()
    const promptContexts = new Map()
    const fakeSystemPrompt = {
      context: (entry) => {
        if (Number.isFinite(entry.order) !== true) throw new Error('order must be finite')
        promptContexts.set(entry.name, entry)
      },
      section: () => {},
    }
    const fakeTools = {
      register: (definition) => {
        if (definition.output === undefined || typeof definition.output.render !== 'function') throw new TypeError('tool without output.render')
        if (definition.parameters === null || definition.parameters.type !== 'object') throw new TypeError('tool without object parameters')
        return () => {}
      },
    }
    const webServer = { register: (r) => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } }
    const ctx = {
      get: (name) => name === 'webServer' ? webServer : name === 'systemPrompt' ? fakeSystemPrompt : name === 'tools' ? fakeTools : undefined,
      inject: (_list, cb) => cb(ctx),
      effect: (fn) => { void fn() },
      on: () => {},
      systemPrompt: fakeSystemPrompt,
      tools: fakeTools,
    }
    const mod = await import('./index.js')
    mod.MEMORY_TUNING.writeRefreshMs = -1
    mod.MEMORY_TUNING.tickMs = 3600000
    mod.ROUTE_REPAIR_TUNING.delaysMs = []
    mod.PROFILE_REFRESH_TUNING.firstMs = 3600000
    mod.PROFILE_REFRESH_TUNING.tickMs = 3600000
    const targetFile = join(home, 'kybernos-cloud-' + 'computer.json')
    writeFileSync(targetFile, JSON.stringify({ version: 2, sessions: {
      'stale-local': { autopilot: true },
      'stale-cloud': { computer_id: COMPUTER, name: 'Home', autopilot: true },
    } }), { mode: 0o600 })
    mod.apply(ctx)
    const hit = async (path, method, body, origin) => {
      const handler = routes.get(path.split('?')[0])
      assert.ok(handler !== undefined, 'route registered: ' + path)
      const headers = { host: '127.0.0.1:3080' }
      if (method === 'POST' && origin === undefined) Object.assign(headers, browserHeaders())
      if (origin !== undefined) headers.origin = origin
      const req = {
        method, url: path, headers,
        async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) },
      }
      if (method === 'POST') req.socket = { localPort: 3080 }
      const res = {
        status: 0, headers: null, body: null,
        writeHead(status, h) { this.status = status; this.headers = h },
        end(payload) { this.body = payload === undefined || payload === '' ? null : JSON.parse(payload) },
      }
      await handler(req, res)
      return res
    }
    const SID = 'host-autopilot-1'
    const OTHER = 'host-autopilot-2'
    assert.deepEqual((await hit('/kybernos-cloud/computer/target?session=stale-local', 'GET')).body, { ok: true, target: null, mode: 'local', paid: false }, 'a stale stored local autopilot flag is ignored and absent from the API')
    assert.deepEqual((await hit('/kybernos-cloud/computer/target?session=stale-cloud', 'GET')).body, { ok: true, target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud', paid: false }, 'a stale stored cloud autopilot flag is ignored and absent from the API')
    assert.deepEqual((await hit('/kybernos-cloud/computer/target?session=' + SID, 'GET')).body, { ok: true, target: null, mode: 'local', paid: false }, 'signed out: local defaults, paid false')
    const localStale = await hit('/kybernos-cloud/computer/target/set', 'POST', { sessionId: SID, computer_id: null, name: '', mode: 'local', autopilot: true })
    assert.deepEqual(localStale.body, { ok: true, target: null, mode: 'local' }, 'local routing ignores a stale autopilot body flag and returns no autopilot field')
    assert.equal(existsSync(targetFile), true, 'the pre-existing stale file remains until a write touches its canonical sessions')
    assert.deepEqual((await hit('/kybernos-cloud/computer/target?session=' + SID, 'GET')).body, { ok: true, target: null, mode: 'local', paid: false }, 'GET returns only target, mode and paid')
    assert.deepEqual((await hit('/kybernos-cloud/computer/target?session=' + OTHER, 'GET')).body, { ok: true, target: null, mode: 'local', paid: false }, 'another chat keeps its own defaults')
    const malformedStale = await hit('/kybernos-cloud/computer/target/set', 'POST', { sessionId: SID, computer_id: null, name: '', mode: 'local', autopilot: 'yes' })
    assert.deepEqual(malformedStale.body, { ok: true, target: null, mode: 'local' }, 'a malformed stale flag is ignored rather than validated')
    const section = promptContexts.get('kybernos:cloud-computer-target')
    assert.ok(section !== undefined && typeof section.text === 'function', 'prompt section is mounted')
    assert.equal(section.text({ agent: { session: { id: SID } } }), '', 'without a goals service the stored flags never enable autopilot')
    const refusedHybrid = await hit('/kybernos-cloud/computer/target/set', 'POST', { sessionId: SID, computer_id: COMPUTER, name: 'Home', mode: 'hybrid', autopilot: true })
    assert.deepEqual(refusedHybrid.body, { ok: false, error: 'abonnement_requis' }, 'a remote mode still requires a paid plan')
    assert.deepEqual((await hit('/kybernos-cloud/computer/target?session=' + SID, 'GET')).body, { ok: true, target: null, mode: 'local', paid: false }, 'a refused remote choice changes nothing')
    for (const [body, error] of [
      [{ sessionId: SID, computer_id: null, mode: 'turbo', autopilot: true }, 'mode_invalide'],
      [{ sessionId: SID, mode: 'cloud', autopilot: true }, 'ordinateur_requis'],
      [{ sessionId: SID, computer_id: 'not-a-uuid', mode: 'cloud', autopilot: true }, 'ordinateur_invalide'],
      [{ sessionId: SID, autopilot: true }, 'ordinateur_invalide'],
      [{ sessionId: 'bad session', computer_id: null, mode: 'local', autopilot: true }, 'session_requise'],
    ]) {
      const r = await hit('/kybernos-cloud/computer/target/set', 'POST', body)
      assert.deepEqual(r.body, { ok: false, error }, 'refusal: ' + error)
    }
    const foreign = await hit('/kybernos-cloud/computer/target/set', 'POST', { sessionId: SID, computer_id: null, mode: 'local', autopilot: false }, 'https://evil.example')
    assert.notEqual(foreign.body.ok, true, 'a foreign origin cannot change the chat choice')
    const staleLocalOn = await hit('/kybernos-cloud/computer/target/set', 'POST', { sessionId: 'stale-local', computer_id: null, mode: 'local' })
    assert.deepEqual(staleLocalOn.body, { ok: true, target: null, mode: 'local' })
    const staleCloudOff = await hit('/kybernos-cloud/computer/target/set', 'POST', { sessionId: 'stale-cloud', computer_id: null, mode: 'local' })
    assert.deepEqual(staleCloudOff.body, { ok: true, target: null, mode: 'local' })
    assert.equal(existsSync(targetFile), false, 'canonical writes drop stale autopilot entries and remove the empty file')
    ok('host GET/POST expose target and mode only, stale stored/body flags are ignored, per-chat defaults stay separate, and remote picks keep the paid and origin guards')
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = previousHome
    rmSync(home, { recursive: true, force: true })
  }
}

console.log('\ncomputer-autopilot: ' + passed + ' groups of checks OK')
