// Handing a task to a cloud computer from a chat (computer-turn.mjs): the dispatch, the bounded wait, each refusal in words, the prompt section and the tool.
// Nothing leaves the machine: the server, the clock and the token are fakes.
import assert from 'node:assert/strict'
import { choiceInWorkspace, computerChoiceOf, nextComputerChoice, storedComputerChoice } from './computer-turn.mjs'
import { ANSWER_MAX, MAX_WAIT_MS, MISSION_MAX, POLL_MS, cloudComputerTaskTool, createComputerAsks, createComputerTurn, isPaidPlan, renderTargetPrompt, sheetFilesFolder, targetOf } from './computer-turn.mjs'

let passed = 0
const ok = (name) => { passed += 1; console.log('  ✓ ' + name) }

const COMPUTER = '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01'
const KYBER = 'kyby_abc123'
const THREAD = '7a6b5c4d-1111-4222-8333-444455556666'

/** A fake server and a fake clock: `routes` answers by `METHOD path-prefix`, `now` moves by the sleeps. */
const world = (routes, opts = {}) => {
  const calls = []
  let clock = 1_000_000
  let turns = 0
  const deps = {
    apiCall: async (path, options) => {
      calls.push({ path, method: options.method, token: options.token, body: options.body })
      for (const [key, answer] of Object.entries(routes)) {
        const [method, prefix] = key.split(' ')
        if (options.method === method && path.startsWith(prefix)) return typeof answer === 'function' ? answer(path, options, calls) : answer
      }
      return { status: 404, body: { error: 'not_found' } }
    },
    token: () => (opts.signedOut === true ? null : 'tok-secret'),
    target: () => (opts.target === undefined ? COMPUTER : opts.target),
    ...(opts.model !== undefined ? { model: () => opts.model } : {}),
    ...(opts.asks !== undefined ? { asksWaiting: async () => opts.asks } : {}),
    ...(opts.paid !== undefined ? { paid: async () => (typeof opts.paid === 'function' ? opts.paid() : opts.paid) } : {}),
    sleep: async (ms) => { clock += ms },
    now: () => clock,
    turnId: () => 'dshct_test' + String((turns += 1)),
  }
  return { calls, turn: createComputerTurn(deps), clock: () => clock }
}

const IDENTITY = { status: 200, body: { kyber_id: KYBER, thread_id: THREAD } }
assert.deepEqual(computerChoiceOf({ computer_id: COMPUTER, mode: 'invalid' }), { mode: 'local', target: null })
{
  const calls = []
  const turn = createComputerTurn({
    target: () => COMPUTER, mode: () => 'hybrid', token: () => 'fixture',
    allowed: (exec, mode, mission, extras) => !extras && mission === 'heavy' && mode === 'hybrid' && exec.agent.id === 'owner',
    paid: () => { calls.push('paid'); return true }, apiCall: () => { calls.push('network'); return IDENTITY }
  })
  for (const input of [{ mission: 'light' }, { mission: 'heavy', files: ['extra'] }, { mission: 'heavy', context: 'extra' }, { mission: 'heavy', team: 'writers' }]) {
    assert.equal((await turn.run(input, { agent: { id: 'owner' } })).error, 'home_required')
  }
  assert.equal((await turn.run({ mission: 'heavy' }, { agent: { id: 'other' } })).error, 'home_required')
  assert.deepEqual(calls, [])
  ok('Home restriction precedes plan lookup, thread creation and uploads')
}
// The environment of a workspace.
{
  const OTHER = '4f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b02'
  const ENV = 'env_aaaaaaaaaaaa'
  const space = (o = {}) => ({ environments: [{ id: ENV, name: 'Website', computer: { id: OTHER, name: 'Studio' }, repos: [{ repo: 'north/web', branch: 'main' }] }], default: ENV, cloud: false, ...o })
  const inEnv = { target: { computer_id: OTHER, name: 'Studio' }, mode: 'cloud', environment: ENV }
  assert.deepEqual(choiceInWorkspace(undefined, null), { target: null, mode: 'local' })
  assert.deepEqual(choiceInWorkspace(undefined, space()), { target: null, mode: 'local' }, 'an environment alone moves no chat')
  assert.deepEqual(choiceInWorkspace(undefined, space({ cloud: true })), inEnv, 'a chat that chose nothing takes the default of its workspace')
  assert.deepEqual(choiceInWorkspace({ mode: 'local' }, space({ cloud: true })), { target: null, mode: 'local' }, 'this machine, chosen by hand, stays')
  assert.deepEqual(choiceInWorkspace({ computer_id: COMPUTER, name: 'Home' }, space({ cloud: true })), { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, 'a computer chosen alone has no environment')
  assert.deepEqual(choiceInWorkspace({ computer_id: COMPUTER, name: 'Home', mode: 'hybrid', environment: ENV }, space()), { ...inEnv, mode: 'hybrid' }, 'the computer is the one the environment names now')
  assert.deepEqual(choiceInWorkspace({ computer_id: COMPUTER, name: 'Home', environment: ENV }, null), { target: { computer_id: COMPUTER, name: 'Home' }, mode: 'cloud' }, 'an environment that is gone leaves the computer')
  const next = nextComputerChoice(null, { computer_id: OTHER, name: 'Studio', environment: ENV }).choice
  assert.deepEqual(next, inEnv)
  assert.deepEqual(storedComputerChoice(next), { computer_id: OTHER, name: 'Studio', environment: ENV })
  assert.equal(nextComputerChoice(next, { computer_id: COMPUTER, name: 'Home' }).choice.environment, undefined, 'another computer leaves the environment')
  assert.equal(nextComputerChoice(next, { mode: 'hybrid' }).choice.environment, ENV)
  assert.equal(nextComputerChoice(next, { computer_id: null }).choice.environment, undefined)
  assert.equal(computerChoiceOf({ computer_id: COMPUTER, environment: '../x' }).environment, undefined)
  const said = renderTargetPrompt({ computer_id: OTHER, name: 'Studio' }, 'cloud', space().environments[0])
  assert.ok(said.includes('“Website”') && said.includes('north/web from main'))
  ok('a chat in an environment follows its computer; no choice takes the default only when it was turned on')

  const seen = []
  const sent = []
  const turnOf = (allow) => createComputerTurn({
    token: () => 'fixture', target: () => COMPUTER, environment: () => ({ id: ENV, name: 'Website', text: '## The environment', own: 'secret project' }),
    allowed: (exec, mode, text, extras, own) => { seen.push([text, extras, own]); return allow(own) }, paid: () => true, now: () => 1, sleep: async () => {}, turnId: () => 'dshct_env',
    apiCall: async (path, o) => { sent.push(o.body); return path.startsWith('/v1/me/kyby') || o.body === undefined ? IDENTITY : { status: 500, body: {} } },
  })
  assert.equal((await turnOf(() => false).run({ mission: 'fix it' })).error, 'home_required')
  assert.deepEqual([seen[0], sent], [['fix it', false, 'secret project'], []], 'the rule gets the mission as it is, and what the person wrote in the environment, before anything leaves')
  const why = await turnOf((own) => own === '').run({ mission: 'fix it' })
  assert.ok(why.error === 'home_required' && /environment “Website”/.test(why.hint) && sent.length === 0, 'the environment alone is what stays here: said')
  await turnOf(() => true).run({ mission: 'fix it' })
  assert.ok(sent.some((b) => JSON.stringify(b ?? null).includes('fix it\\n\\n## The environment')), 'the environment goes with the mission')
  ok('the environment goes with the mission, once the rules that keep work here have read it')
}
{
  // Gap 2: an environment requested for this chat is re-read before every outbound
  // boundary. Revocation, removal, a moved workspace or changed instructions cancel
  // the dispatch; the brief is never logged and never leaks into the refusal.
  const ENV = 'env_aaaaaaaaaaaa'
  const SECRET = 'PRIVATE-WORKSPACE-INSTRUCTIONS-MARKER'
  const INITIAL = '## The environment\n' + SECRET + '\nUse the staging branch.'
  for (const [stage, drift] of [
    ['plan', 'removed'],
    ['identity', 'moved'],
    ['title', 'changed-instructions'],
    ['pick', 'removed'],
    ['first file', 'changed-instructions'],
    ['autopilot', 'removed']
  ]) {
    let current = { workspaceId: 'ws-1', id: ENV, name: 'Website', text: INITIAL, own: 'secret project' }
    const posts = [], uploads = [], withdrawn = []
    const logs = []
    const saved = { log: console.log, error: console.error, warn: console.warn }
    console.log = (...a) => logs.push(a)
    console.error = (...a) => logs.push(a)
    console.warn = (...a) => logs.push(a)
    let result
    try {
      const turn = createComputerTurn({
        token: () => 'fixture', target: () => COMPUTER, mode: () => 'cloud', model: () => 'initial',
        environment: () => current,
        allowed: () => true, paid: async () => { if (stage === 'plan') current = null; return true },
        now: () => 100000, turnId: () => 'test_env_drift', sleep: async () => {},
        apiCall: async (path, opts) => {
          if (opts.method === 'POST') posts.push(path)
          if (path === '/v1/me/kyby') {
            if (stage === 'identity') current = { ...current, workspaceId: 'ws-2' }
            return IDENTITY
          }
          if (path === '/v1/threads') {
            if (stage === 'title') current = { ...current, text: '## The environment\nCHANGED instructions' }
            return { status: 201, body: { id: THREAD } }
          }
          if (path.endsWith('/dispatch')) return ACCEPTED
          return { status: 200, body: { messages: [{ role: 'assistant', content: 'done' }] } }
        },
        transfer: {
          pick: async files => { if (stage === 'pick') current = null; return { files, left: [] } },
          upload: async (_, files) => { uploads.push(...files); if (stage === 'first file') current = { ...current, text: '## The environment\nCHANGED instructions' }; return { ids: files, left: [] } },
          withdraw: async (_, ids) => withdrawn.push(...ids)
        },
        autopilot: async () => { if (stage === 'autopilot') current = null; return false }
      })
      result = await turn.run({ mission: 'test', files: stage === 'pick' || stage === 'first file' ? ['a', 'b'] : [] })
    } finally {
      console.log = saved.log; console.error = saved.error; console.warn = saved.warn
    }
    assert.equal(result.error, 'cloud_selection_changed', stage + ' (' + drift + ')')
    assert.equal(posts.filter((p) => p.endsWith('/dispatch')).length, 0, stage + ': no dispatch')
    if (stage === 'first file') {
      assert.deepEqual(uploads, ['a'], 'the staged upload is reported')
      assert.deepEqual(withdrawn, ['a'], 'a stage already uploaded is withdrawn on drift')
    } else {
      assert.deepEqual(uploads, [], stage + ': no upload after drift')
    }
    assert.ok(!JSON.stringify(result).includes(SECRET), stage + ': refusal carries no context')
    assert.ok(!JSON.stringify(result).includes('CHANGED instructions'), stage + ': refusal carries no changed context')
    assert.ok(logs.every((a) => !JSON.stringify(a).includes(SECRET) && !JSON.stringify(a).includes('CHANGED instructions')), stage + ': the brief is never logged')
  }
  ok('a requested workspace environment is revalidated before outbound boundaries: drift, removal, moved workspace or changed instructions cancels and is never logged')
}
for (const mode of ['hybrid', 'cloud']) {
  for (const [initial, next] of [['first', 'second'], ['first', null], [null, 'second']]) {
    let model = initial
    const calls = []
    const plan = Promise.withResolvers()
    const turn = createComputerTurn({
      token: () => 'fixture', target: () => COMPUTER, mode: () => mode, model: () => model,
      paid: () => plan.promise,
      apiCall: async path => { calls.push(path); return IDENTITY },
      now: () => 100000, turnId: () => 'test_plan_model'
    })
    const pending = turn.run({ mission: 'test' })
    model = next
    plan.resolve(true)
    const result = await pending
    assert.deepEqual(calls, [], mode + ': model changed during plan lookup')
    assert.equal(result.error, 'cloud_selection_changed')
  }
  ok(mode + ': a model change, removal or addition during plan lookup stops before identity lookup')
}
for (const stage of ['plan', 'identity', 'title', 'pick', 'first file', 'autopilot', 'computer', 'account', 'model']) {
  let mode = 'cloud', target = COMPUTER, token = 'first', model = 'initial'
  const posts = [], uploads = [], withdrawn = []
  const turn = createComputerTurn({
    token: () => token, target: () => target, mode: () => mode, model: () => model,
    now: () => 100000, turnId: () => 'test',
    paid: async () => { if (stage === 'plan') mode = 'local'; return true },
    apiCall: async (path, opts) => {
      if (opts.method === 'POST') posts.push(path)
      if (stage === 'identity') mode = 'hybrid'
      if (stage === 'title' && path === '/v1/threads') mode = 'local'
      return IDENTITY
    },
    transfer: {
      pick: async files => { if (stage === 'pick') mode = 'local'; return { files, left: [] } },
      upload: async (_, files) => {
        uploads.push(...files)
        if (stage === 'first file') mode = 'local'
        return { ids: files, left: [] }
      },
      withdraw: async (_, ids) => withdrawn.push(...ids)
    },
    autopilot: async () => {
      if (stage === 'autopilot') mode = 'hybrid'
      if (stage === 'computer') target = THREAD
      if (stage === 'account') token = 'second'
      if (stage === 'model') model = 'other'
      return false
    }
  })
  const result = await turn.run({ mission: 'test', files: ['a', 'b'] })
  assert.equal(result.error, 'cloud_selection_changed', stage)
  assert.deepEqual(posts, ['plan', 'identity'].includes(stage) ? [] : ['/v1/threads'], stage)
  assert.deepEqual(uploads, ['plan', 'identity', 'title', 'pick'].includes(stage) ? [] : stage === 'first file' ? ['a'] : ['a', 'b'], stage)
  assert.deepEqual(withdrawn, uploads, stage)
  ok('selection change stops further sends and withdraws staged files: ' + stage)
}
const ACCEPTED = { status: 202, body: { job: { id: 'j1' }, thread_id: THREAD, message: { id: 41, position: 7, role: 'user' }, deduplicated: false } }

// One account, two chats: only the earlier request saw the old model. Complete
// plan reads in both orders to catch a snapshot shared across concurrent turns.
async function concurrentPlan(order, paid, currentMode) {
  const plans = order.map(() => Promise.withResolvers())
  const posts = [], calls = []
  let model = 'first', reads = 0, clock = 100000
  const turn = createComputerTurn({
    token: () => 'fixture', model: () => model, paid: () => plans[reads++].promise,
    mode: exec => exec.agent.mode, target: exec => exec.agent.computer,
    now: () => clock, turnId: () => 'test_parallel', sleep: async ms => { clock += ms },
    apiCall: async (path, { method, body }) => {
      calls.push(path)
      if (method === 'POST') posts.push(body)
      if (path === '/v1/me/kyby') return IDENTITY
      if (path === '/v1/threads') return { status: 201, body: { id: THREAD } }
      if (path.endsWith('/dispatch')) return ACCEPTED
      return { status: 200, body: { messages: [{ role: 'assistant', content: 'new answer' }] } }
    }
  })
  const stale = turn.run({ mission: 'old task' }, { agent: { mode: currentMode === 'cloud' ? 'hybrid' : 'cloud', computer: THREAD } })
  model = 'second'
  const current = turn.run({ mission: 'new task' }, { agent: { mode: currentMode, computer: COMPUTER } })
  assert.equal(reads, 2)
  for (const i of order) {
    plans[i].resolve(i === 0 ? true : paid)
    await [stale, current][i]
  }
  assert.equal((await stale).error, 'cloud_selection_changed')
  if (paid !== true) {
    assert.equal((await current).error, paid === false ? 'abonnement_requis' : 'offre_inconnue')
    assert.deepEqual(calls, [])
    return
  }
  assert.deepEqual(await current, { ok: true, answer: 'new answer' })
  assert.equal(posts.length, 2)
  assert.equal(posts[0].title, '☁ new task')
  assert.deepEqual(posts[1], { thread_id: THREAD, message: 'new task', client_turn_id: 'test_parallel', computer_id: COMPUTER, origin: 'desktop', model: 'second' })
}
for (const order of [[0, 1], [1, 0]]) {
  for (const mode of ['hybrid', 'cloud']) {
    for (const paid of [true, false, null]) await concurrentPlan(order, paid, mode)
  }
  ok('concurrent model snapshots stay independent, plan completion order ' + order.join(' then '))
}

{
  // The happy path: the mission goes to the chosen computer, the answer is read after the person's message.
  let reads = 0
  const w = world({
    'GET /v1/me/kyby': IDENTITY,
    'POST /v1/kybers/': ACCEPTED,
    'GET /v1/threads/': () => { reads += 1; return reads < 3 ? { status: 200, body: { messages: [] } } : { status: 200, body: { messages: [{ role: 'assistant', content: 'Done: 3 files.', position: 8 }] } } },
  })
  const out = await w.turn.run({ mission: '  Count the files.  ' })
  assert.deepEqual(out, { ok: true, answer: 'Done: 3 files.' })
  const sent = w.calls.find((c) => c.method === 'POST' && c.path.includes('/dispatch'))
  assert.equal(sent.path, '/v1/kybers/' + KYBER + '/threads/dispatch')
  assert.deepEqual(sent.body, { thread_id: THREAD, message: 'Count the files.', client_turn_id: 'dshct_test1', computer_id: COMPUTER, origin: 'desktop' })
  assert.equal(sent.token, 'tok-secret')
  assert.ok(w.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/v1/threads/')).every((c) => c.path === '/v1/threads/' + THREAD + '/messages?after=7&limit=5'), 'the answer is read after the person\'s message')
  assert.equal(reads, 3, 'it asks again every few seconds until the answer is there')
  assert.equal(w.clock() - 1_000_000, 3 * POLL_MS, 'the wait is the polls, nothing else')
  ok('the mission goes to the chosen computer and the answer is read back after it')
}

{
  // The model: sent when the host picked one (the server asks for it when Kaby's crew names none), never a malformed one; its refusal is in words.
  const routes = { 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': ACCEPTED, 'GET /v1/threads/': { status: 200, body: { messages: [{ role: 'assistant', content: 'ok' }] } } }
  const withModel = world(routes, { model: 'deepseek-v4.1-flash' })
  await withModel.turn.run({ mission: 'go' })
  assert.equal(withModel.calls.find((c) => c.method === 'POST' && c.path.includes('/dispatch')).body.model, 'deepseek-v4.1-flash')
  for (const bad of ['', 'a b', '<x>', 5, null]) {
    const w = world(routes, { model: bad })
    await w.turn.run({ mission: 'go' })
    assert.equal('model' in w.calls.find((c) => c.method === 'POST' && c.path.includes('/dispatch')).body, false, 'no model sent for ' + JSON.stringify(bad))
  }
  const none = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': { status: 400, body: { error: 'model_required' } } }, { model: null })
  assert.ok(/no model/.test((await none.turn.run({ mission: 'go' })).hint))
  ok('the model is sent when the host picked a good one, left out otherwise, and its refusal is in words')
}

{
  // Only the first answer after the message counts, and a long one is cut.
  const w = world({
    'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': ACCEPTED,
    'GET /v1/threads/': { status: 200, body: { messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'a'.repeat(ANSWER_MAX + 50) }] } },
  })
  const out = await w.turn.run({ mission: 'go' })
  assert.equal(out.ok, true)
  assert.equal(out.answer.length, ANSWER_MAX)
  ok('a long answer is cut, the first assistant message after the person\'s is the answer')
}

{
  // The wait is bounded: no answer means « still running », said so, with no second send.
  const w = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': ACCEPTED, 'GET /v1/threads/': { status: 200, body: { messages: [] } } })
  const out = await w.turn.run({ mission: 'long job' })
  assert.equal(out.ok, false)
  assert.equal(out.error, 'toujours_en_cours')
  assert.equal(out.pending, true)
  assert.ok(/Kaby conversation/.test(out.hint) && /do not send the task again/.test(out.hint))
  assert.equal(w.calls.filter((c) => c.method === 'POST' && c.path.includes('/dispatch')).length, 1, 'one dispatch only')
  assert.ok(w.clock() - 1_000_000 >= MAX_WAIT_MS && w.clock() - 1_000_000 <= MAX_WAIT_MS + POLL_MS, 'it gives up at the bound')
  ok('the wait is bounded and a task still running is said so, never sent twice')
}

{
  // Each refusal of the server is carried in words, the member's extra budget first.
  const cases = [
    [402, 'extra_cap_exhausted', /extra budget/],
    [402, 'insufficient_quota', /budget of this workspace is used up/],
    [403, 'feature_not_in_plan', /does not include running a task/],
    [409, 'computer_unavailable', /cannot take a task/],
    [409, 'turn_pending', /already has a task waiting/],
    [409, 'personal_workspace', /not offered in a personal workspace/],
    [429, 'rate_limited', /Too many tasks/],
    [500, 'weird_new_code', /weird_new_code/],
  ]
  for (const [status, code, words] of cases) {
    const w = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': { status, body: { error: code } } })
    const out = await w.turn.run({ mission: 'go' })
    assert.equal(out.ok, false)
    assert.equal(out.error, code)
    assert.ok(words.test(out.hint), code + ': ' + out.hint)
    assert.equal(w.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/v1/threads/')).length, 0, 'a refused task is not waited for')
  }
  const odd = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': { status: 502, body: null } })
  assert.equal((await odd.turn.run({ mission: 'go' })).error, 'http_502', 'a body that is not JSON still gives a code')
  const evil = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': { status: 400, body: { error: '<script>alert(1)</script>' } } })
  assert.equal((await evil.turn.run({ mission: 'go' })).error, 'http_400', 'a code that is not a word is never echoed')
  ok('every refusal of the server comes back in words (the member\'s extra budget included), and nothing odd is echoed')
}

{
  // What is checked before the network is touched.
  const none = world({}, { signedOut: true })
  assert.equal((await none.turn.run({ mission: 'go' })).error, 'compte_kybernos_non_connecte')
  const noComputer = world({}, { target: null })
  assert.equal((await noComputer.turn.run({ mission: 'go' })).error, 'aucun_ordinateur_choisi')
  const badTarget = world({}, { target: 'not-a-uuid' })
  assert.equal((await badTarget.turn.run({ mission: 'go' })).error, 'aucun_ordinateur_choisi')
  const empty = world({})
  assert.equal((await empty.turn.run({ mission: '   ' })).error, 'mission_vide')
  assert.equal((await empty.turn.run({})).error, 'mission_vide')
  assert.equal((await empty.turn.run({ mission: 'x'.repeat(MISSION_MAX + 1) })).error, 'mission_trop_longue')
  for (const w of [none, noComputer, badTarget, empty]) assert.equal(w.calls.length, 0, 'no call before the checks pass')
  const oldServer = world({ 'GET /v1/me/kyby': { status: 404, body: { error: 'not_found' } } })
  assert.equal((await oldServer.turn.run({ mission: 'go' })).error, 'assistant_indisponible')
  const noPos = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': { status: 202, body: { message: {} } } })
  assert.equal((await noPos.turn.run({ mission: 'go' })).error, 'reponse_inattendue')
  ok('signed out, no computer, an empty or huge mission, an older server and an answer with no position are refused before or without a wait')
}

{
  // Kaby's conversation is read once and reused; a 404 on the dispatch makes the next call read it again.
  let identityReads = 0
  const w = world({
    'GET /v1/me/kyby': () => { identityReads += 1; return IDENTITY },
    'POST /v1/kybers/': ACCEPTED,
    'GET /v1/threads/': { status: 200, body: { messages: [{ role: 'assistant', content: 'ok' }] } },
  })
  await w.turn.run({ mission: 'one' })
  await w.turn.run({ mission: 'two' })
  assert.equal(identityReads, 1, 'the conversation is read once')
  ok('Kaby\'s conversation is read once and reused')
}

{
  // The tool: the model gives a mission and nothing else; it never names a computer.
  const w = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': ACCEPTED, 'GET /v1/threads/': { status: 200, body: { messages: [{ role: 'assistant', content: 'All good' }] } } })
  const tool = cloudComputerTaskTool(w.turn, (text) => [{ type: 'text', text }])
  assert.equal(tool.name, 'cloud_computer_task')
  assert.deepEqual(Object.keys(tool.parameters.properties), ['mission', 'context', 'team', 'files'], 'the model chooses no computer')
  assert.equal(tool.parameters.additionalProperties, false)
  assert.deepEqual(tool.parameters.required, ['mission'])
  const value = await tool.execute({ mission: 'do it' })
  assert.deepEqual(tool.output.render({ mission: 'do it' }, value), [{ type: 'text', text: 'All good' }])
  const refused = { ok: false, error: 'extra_cap_exhausted', hint: 'The member\'s extra budget of this workspace is used up for this month: an owner or an admin can allow more.' }
  assert.ok(/did not answer: The member/.test(tool.output.render({}, refused)[0].text))
  assert.deepEqual(await tool.execute({}), { ok: false, error: 'mission_vide', hint: 'The mission is empty.' })
  ok('the tool takes a mission and nothing else, and renders both an answer and a refusal')
}

{
  // The choice on disk, and the prompt that follows it.
  assert.equal(targetOf(null), null)
  assert.equal(targetOf({ computer_id: 'nope' }), null)
  assert.deepEqual(targetOf({ computer_id: COMPUTER.toUpperCase(), name: '  Home' + String.fromCharCode(0x2028) + ' office  ' }), { computer_id: COMPUTER, name: 'Home office' })
  assert.equal(targetOf({ computer_id: COMPUTER, name: 'x'.repeat(200) }).name.length, 60)
  assert.equal(targetOf({ computer_id: COMPUTER, name: 5 }).name, '')
  assert.equal(renderTargetPrompt(null), '', 'no choice: no section, nothing changes in a chat')
  const text = renderTargetPrompt({ computer_id: COMPUTER, name: 'Home' })
  assert.ok(text.includes('“Home”') && text.includes('cloud_computer_task') && text.includes('do not send that task again') && text.includes('a budget is used up'))
  assert.ok(renderTargetPrompt({ computer_id: COMPUTER, name: '' }).includes('their cloud computer'))
  ok('the chosen computer is read safely from disk and told to the agent; no choice, no section')
}

{
  // A beta for paid plans (owner, 2026-12-08): what counts as paid, and the tool sends nothing unless the plan is known to be paid.
  assert.equal(isPaidPlan(null), null, 'no reading: unknown')
  assert.equal(isPaidPlan({ key: 'free', status: 'free' }), false, 'the free plan, the trial included')
  assert.equal(isPaidPlan({ key: 'none', status: 'none' }), false, 'no plan at all')
  assert.equal(isPaidPlan({ key: '', status: 'active' }), false)
  assert.equal(isPaidPlan({ key: 'solo', status: 'trialing' }), false, 'a paid plan still in its trial')
  assert.equal(isPaidPlan({ key: 'solo', status: 'active' }), true)
  assert.equal(isPaidPlan({ key: 'team', status: 'active' }), true)
  assert.equal(isPaidPlan({ key: 'solo', status: 'past_due' }), true, 'a failed payment is the server\'s refusal (payment_past_due), not this one')
  for (const [paid, code] of [[false, 'abonnement_requis'], [null, 'offre_inconnue'], [undefined, 'offre_inconnue'], ['yes', 'offre_inconnue']]) {
    const w = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': ACCEPTED }, { paid: () => paid })
    const out = await w.turn.run({ mission: 'List the folder.' })
    assert.equal(out.ok, false)
    assert.equal(out.error, code, String(paid) + ' → ' + code)
    assert.ok(typeof out.hint === 'string' && out.hint.length > 20, 'said in words')
    assert.equal(w.calls.length, 0, 'nothing is read or sent to the server')
  }
  let reads = 0
  const w = world({
    'GET /v1/me/kyby': IDENTITY,
    'POST /v1/kybers/': ACCEPTED,
    'GET /v1/threads/': () => { reads += 1; return { status: 200, body: { messages: [{ role: 'assistant', content: 'ok', position: 8 }] } } },
  }, { paid: true })
  assert.deepEqual(await w.turn.run({ mission: 'List the folder.' }), { ok: true, answer: 'ok' }, 'a paid plan: the task goes')
  const signedOut = world({}, { paid: false, signedOut: true })
  assert.equal((await signedOut.turn.run({ mission: 'x' })).error, 'compte_kybernos_non_connecte', 'signed out is said first, as before')
  ok('the beta is for paid plans: free, no plan, a trial and an unknown plan send nothing and say why; a paid plan sends')
}

{
  // What the chosen computer asks before an action that leaves it: only its own questions, cleaned, and the answer carried to the server.
  const OTHER = '9f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b09'
  const ASK = 'a1b2c3d4-1111-4222-8333-444455556666'
  const calls = []
  let answer = { status: 200, body: { approvals: [
    { id: ASK, computer_id: COMPUTER.toUpperCase(), kind: 'connector', summary: 'Send the quote to ' + 'x'.repeat(500), created_at: 'a', expires_at: '2026-12-08T18:00:00.000Z' },
    { id: 'b1b2c3d4-1111-4222-8333-444455556666', computer_id: OTHER, kind: 'shell', summary: 'ls', created_at: 'a', expires_at: 'b' },
    { id: 'not-a-uuid', computer_id: COMPUTER, kind: 'shell', summary: 'x' },
    { id: 'c1b2c3d4-1111-4222-8333-444455556666', computer_id: COMPUTER, kind: 'teleport', summary: 7 },
  ] } }
  let target = COMPUTER
  let token = 'tok-secret'
  const asks = createComputerAsks({
    apiCall: async (path, o) => { calls.push({ path, method: o.method, body: o.body, token: o.token }); return typeof answer === 'function' ? answer(path) : answer },
    token: () => token,
    target: () => target,
  })
  const got = await asks.list()
  assert.equal(got.ok, true)
  assert.deepEqual(got.approvals.map((a) => a.id), [ASK, 'c1b2c3d4-1111-4222-8333-444455556666'], 'another computer\'s question and a broken one are left out')
  assert.equal(got.approvals[0].kind, 'connector')
  assert.equal(got.approvals[0].summary.length, 400)
  assert.equal(got.approvals[1].kind, 'other', 'an unknown kind is said as « other »')
  assert.equal(got.approvals[1].summary, '')
  assert.deepEqual(calls[0], { path: '/v1/me/approvals', method: 'GET', body: undefined, token: 'tok-secret' })
  target = null
  assert.deepEqual(await asks.list(), { ok: true, approvals: [] }, 'no computer chosen: nothing is asked')
  target = COMPUTER
  token = null
  assert.deepEqual(await asks.list(), { ok: true, approvals: [] }, 'signed out: nothing is asked')
  token = 'tok-secret'
  answer = { status: 500, body: null }
  assert.deepEqual(await asks.list(), { ok: false, error: 'unreachable' })
  answer = { status: 404, body: { error: 'not_found' } }
  assert.deepEqual(await asks.list(), { ok: true, approvals: [] }, 'an older server with no such route: nothing waits')
  calls.length = 0
  answer = { status: 200, body: { ok: true } }
  assert.deepEqual(await asks.decide({ id: ASK, decision: 'allowed_turn' }), { ok: true, state: 'allowed_turn' })
  assert.deepEqual(calls[0], { path: '/v1/me/approvals/' + ASK + '/decision', method: 'POST', body: { decision: 'allowed_turn' }, token: 'tok-secret' })
  for (const bad of [null, {}, { id: ASK, decision: 'maybe' }, { id: '../x', decision: 'allowed' }]) assert.deepEqual(await asks.decide(bad), { ok: false, error: 'invalid_request' })
  assert.equal(calls.length, 1, 'a bad answer is not sent')
  answer = { status: 409, body: { error: 'late' } }
  assert.deepEqual(await asks.decide({ id: ASK, decision: 'denied' }), { ok: false, error: 'late' })
  answer = { status: 404, body: { error: 'not_found' } }
  assert.deepEqual(await asks.decide({ id: ASK, decision: 'denied' }), { ok: false, error: 'unknown' })
  answer = async () => { throw new Error('down') }
  assert.deepEqual(await asks.decide({ id: ASK, decision: 'denied' }), { ok: false, error: 'refused' })
  token = null
  assert.deepEqual(await asks.decide({ id: ASK, decision: 'denied' }), { ok: false, error: 'not_connected' })
  ok('the chosen computer\'s questions are listed alone and answered on the server; a bad, late or unknown answer is said')
}

{
  // Still working and waiting for the person's OK: the hint says where they answer.
  const w = world({
    'GET /v1/me/kyby': IDENTITY,
    'POST /v1/kybers/': ACCEPTED,
    'GET /v1/threads/': { status: 200, body: { messages: [] } },
  }, { asks: 1 })
  const out = await w.turn.run({ mission: 'Send the quote.' })
  assert.equal(out.error, 'toujours_en_cours')
  assert.ok(out.hint.includes('card above the message box'), out.hint)
  const quiet = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/kybers/': ACCEPTED, 'GET /v1/threads/': { status: 200, body: { messages: [] } } }, { asks: 0 })
  assert.ok(!(await quiet.turn.run({ mission: 'x' })).hint.includes('card above'), 'nothing waits: the hint stays as it was')
  ok('a mission that waits for the person\'s OK says where they answer it')
}

{
  // Step 3: each task gets a thread of its own (several at once), is added to the card's list, and a computer that runs as many as it may is said in words.
  const OWN = '9a9b9c9d-2222-4333-8444-555566667777'
  const WS = '01a2522d-7a4b-74bc-8189-8f676be01143'
  const added = []
  const files = []
  const routes = {
    'GET /v1/me/kyby': IDENTITY,
    'POST /v1/threads': { status: 201, body: { id: OWN, title: 'x' } },
    'POST /v1/kybers/': { status: 202, body: { job: { id: 'b7c0e3f2-1111-4222-8333-444455556666', workspace_id: WS }, thread_id: OWN, message: { position: 1 } } },
    'GET /v1/threads/': { status: 200, body: { messages: [] } },
  }
  const w = world(routes)
  const turn = createComputerTurn({ ...(() => { const d = {}; return d })(), apiCall: async (path, o) => { w.calls.push({ path, method: o.method, body: o.body }); for (const [k, a] of Object.entries(routes)) { const [m, pre] = k.split(' '); if (o.method === m && path.startsWith(pre)) return a } return { status: 404, body: {} } }, token: () => 'tok', target: () => COMPUTER, sleep: async () => {}, now: (() => { let t = 0; return () => (t += 5000) })(), turnId: () => 'dshct_step3', tasks: { add: (t) => added.push(t), filesBack: (id, f) => files.push([id, f]) } })
  const out = await turn.run({ mission: 'Make the monthly report\nwith the sales of November and December, then send it back to me as a PDF please' })
  const made = w.calls.find((c) => c.path === '/v1/threads')
  assert.equal(made.body.kyber_id, KYBER)
  assert.ok(made.body.title.startsWith('☁ Make the monthly report with the sales'), 'the title is the mission\'s first words on one line')
  assert.ok(made.body.title.length <= 62)
  assert.equal(w.calls.find((c) => c.path.includes('/dispatch')).body.thread_id, OWN, 'the task goes into its own thread, not the Kaby conversation')
  assert.equal(added.length, 1)
  assert.deepEqual({ id: added[0].id, workspace: added[0].workspace, thread: added[0].thread }, { id: 'b7c0e3f2-1111-4222-8333-444455556666', workspace: WS, thread: OWN })
  assert.equal(out.error, 'toujours_en_cours')
  assert.ok(/Cloud tasks/.test(out.hint) && /up to three/.test(out.hint), 'the person is told where to follow it, and that another may go')
  const busy = world({ 'GET /v1/me/kyby': IDENTITY, 'POST /v1/threads': { status: 201, body: { id: OWN } }, 'POST /v1/kybers/': { status: 429, body: { error: 'computer_busy' } } })
  const b = await busy.turn.run({ mission: 'one more' })
  assert.equal(b.error, 'computer_busy')
  assert.ok(/three/.test(b.hint) && /Cloud tasks/.test(b.hint))
  ok('each task has a thread of its own, is added to the card, and a computer that runs three at once is said in words')
}

{
  // Step 4: an AI Agent Team goes with the mission. Its pack is uploaded once per computer; the same pack again is named in the first line only; a team the model invents is refused;
  // a role whose model is only on the Mac is said; a computer that lost the team makes the next mission send it again.
  const OWN = '9a9b9c9d-2222-4333-8444-555566667777'
  const WS = '01a2522d-7a4b-74bc-8189-8f676be01143'
  const HASH = 'a'.repeat(64)
  const added = []
  const uploads = []
  const sent = {}
  let answer = 'The team did it.'
  const routes = {
    'GET /v1/me/kyby': IDENTITY,
    'POST /v1/threads': { status: 201, body: { id: OWN } },
    'POST /v1/kybers/': { status: 202, body: { job: { id: 'b7c0e3f2-1111-4222-8333-444455556666', workspace_id: WS }, thread_id: OWN, message: { position: 1 } } },
    'GET /v1/threads/': () => ({ status: 200, body: { messages: [{ role: 'assistant', content: answer }] } }),
  }
  const calls = []
  const pack = { ok: true, id: 'writers', name: 'Writers', hash: HASH, bytes: Buffer.from('{}'), roles: [{ id: 'boss', kind: 'lead', fellBack: false }, { id: 'researcher', fellBack: false }, { id: 'writer', fellBack: true }] }
  const turn = createComputerTurn({
    apiCall: async (path, o) => { calls.push({ path, method: o.method, body: o.body }); for (const [k, a] of Object.entries(routes)) { const [m, pre] = k.split(' '); if (o.method === m && path.startsWith(pre)) return typeof a === 'function' ? a() : a } return { status: 404, body: {} } },
    token: () => 'tok', target: () => COMPUTER, sleep: async () => {}, now: (() => { let t = 0; return () => (t += 1000) })(), turnId: () => 'dshct_team',
    tasks: { add: (t) => added.push(t), filesBack: () => {} },
    transfer: { pick: async () => ({ root: '/chat', files: [], left: [] }), upload: async (tok, files) => { uploads.push(files[0].name); return { ids: ['f0e1d2c3-1111-4222-8333-444455556666'], left: [] } }, withdraw: async () => {}, remember: () => {}, finish: async () => ({ saved: [], failed: 0 }) },
    teams: {
      active: async () => 'writers',
      pack: async (id) => (id === 'writers' ? pack : { ok: false, error: 'team_unknown' }),
      sent: async (c, id) => (sent[c + '/' + id] || null),
      remember: async (c, id, h) => { if (h === null) delete sent[c + '/' + id]; else sent[c + '/' + id] = h },
    },
  })
  const one = await turn.run({ mission: 'Write the launch note' })
  let d = calls.filter((c) => c.path.includes('/dispatch')).pop()
  assert.ok(d.body.message.startsWith('[kybernos-team id=writers sha256=' + HASH + ']\nWrite the launch note'), 'the first line names the team')
  assert.deepEqual(d.body.file_ids, ['f0e1d2c3-1111-4222-8333-444455556666'], 'the pack goes as a mission file')
  assert.deepEqual(uploads, ['kybernos-team-writers.json'])
  assert.equal(sent[COMPUTER + '/writers'], HASH, 'the pack this computer holds is remembered')
  assert.equal(one.team, 'Writers')
  assert.deepEqual(one.roles_on_default_model, ['writer'], 'a role whose model is only on the Mac is said')
  assert.ok(/default Kybernos model: writer/.test(cloudComputerTaskTool(turn, (x) => x).output.render({}, one)))
  assert.deepEqual(added[0].team, { id: 'writers', name: 'Writers', roles: [{ id: 'boss', fellBack: false, lead: true }, { id: 'researcher', fellBack: false }, { id: 'writer', fellBack: true }] }, 'the lead role is marked: its lines are Kaby\'s')
  assert.equal(added[0].computer, COMPUTER)
  assert.ok(added[0].title.startsWith('Writers · '))
  await turn.run({ mission: 'Again' })
  d = calls.filter((c) => c.path.includes('/dispatch')).pop()
  assert.equal(uploads.length, 1, 'the same pack is not sent twice to the same computer')
  assert.equal(d.body.file_ids, undefined)
  assert.ok(d.body.message.startsWith('[kybernos-team id=writers'))
  answer = '[kybernos-team-missing id=writers]\nThe AI Agent Team is not on this cloud computer.'
  await turn.run({ mission: 'Once more' })
  assert.equal(sent[COMPUTER + '/writers'], undefined, 'a computer that lost the team: it is sent again next time')
  assert.deepEqual(await turn.run({ mission: 'x', team: 'Nope!' }), { ok: false, error: 'team_unknown', hint: 'There is no AI Agent Team by that id on this machine: name one of the person\'s own teams, or send the mission without a team.' })
  assert.equal((await turn.run({ mission: 'x', team: 'ghost' })).error, 'team_unknown')
  const quick = await turn.run({ mission: 'From the sheet', team: 'writers', wait: false, root: '/docs/Kybernos/Cloud' })
  assert.deepEqual({ ok: quick.ok, pending: quick.pending, task_id: quick.task_id }, { ok: true, pending: true, task_id: 'b7c0e3f2-1111-4222-8333-444455556666' }, 'from the sheet it does not wait')
  ok('a team goes with the mission once per computer, an invented team is refused, a Mac-only model is said, a lost team is sent again')
  // An automation of the team (2026-12-09): the pack is put on the computer by a job that runs no model turn, once per computer and pack.
  delete sent[COMPUTER + '/writers']
  uploads.length = 0
  answer = '[kybernos-team-installed id=writers]\nThe AI Agent Team « writers » is on this cloud computer.'
  assert.deepEqual(await turn.installTeam({ computer: COMPUTER, team: 'writers' }), { ok: true, team: { id: 'writers', hash: HASH } })
  d = calls.filter((c) => c.path.includes('/dispatch')).pop()
  assert.equal(d.body.message, '[kybernos-team-install id=writers sha256=' + HASH + ']', 'the job is the install line alone')
  assert.deepEqual([uploads, d.body.file_ids, d.body.origin], [['kybernos-team-writers.json'], ['f0e1d2c3-1111-4222-8333-444455556666'], 'desktop'])
  assert.equal(sent[COMPUTER + '/writers'], HASH)
  const before = calls.length
  assert.deepEqual(await turn.installTeam({ computer: COMPUTER, team: 'writers' }), { ok: true, team: { id: 'writers', hash: HASH } })
  assert.equal(calls.length, before, 'a computer that has it is not asked again')
  delete sent[COMPUTER + '/writers']
  answer = '[kybernos-team-missing id=writers]\ncould not be installed'
  assert.equal((await turn.installTeam({ computer: COMPUTER, team: 'writers' })).error, 'team_unpackable')
  assert.equal((await turn.installTeam({ computer: COMPUTER, team: 'ghost' })).error, 'team_unknown')
  assert.equal((await turn.installTeam({ computer: 'nope', team: 'writers' })).error, 'invalid_request')
  ok('a team is put on a computer for its automations with a job of its own, once per pack')
}

{
  // A mission from a team's sheet brings its files to the folder Creations reads for the chat the person was in (seen live 2026-12-09: they went to Documents and were not listed).
  const fallback = () => '/Docs/Kybernos/Cloud'
  const asked = []
  const creationsFolder = async (sid) => { asked.push(sid); return sid === 'session-abc' ? '/work/shop' : sid === null ? '/home/me' : null }
  assert.equal(await sheetFilesFolder('session-abc', { creationsFolder, fallback }), '/work/shop')
  assert.equal(await sheetFilesFolder('../x', { creationsFolder, fallback }), '/home/me', 'an id that is not one is not passed on')
  assert.equal(asked[1], null)
  assert.equal(await sheetFilesFolder('other', { creationsFolder, fallback }), '/Docs/Kybernos/Cloud', 'no folder known: Documents')
  assert.equal(await sheetFilesFolder('s', { creationsFolder: async () => 'relative/dir', fallback }), '/Docs/Kybernos/Cloud')
  assert.equal(await sheetFilesFolder('s', { creationsFolder: async () => '/a/../etc', fallback }), '/Docs/Kybernos/Cloud')
  assert.equal(await sheetFilesFolder('s', { creationsFolder: async () => { throw new Error('x') }, fallback }), '/Docs/Kybernos/Cloud')
  assert.equal(await sheetFilesFolder('s', { creationsFolder: undefined, fallback }), '/Docs/Kybernos/Cloud', 'kybernos-plugin absent')
  ok('a mission from a team\'s sheet brings its files where Creations looks')
}

{
  // A job for the computer itself (« Your setup »): no model turn, waited for through a network that comes and goes, and never one a chat can ask for.
  const LINE = '[kybernos-setup look]'
  const FILE = 'f0e1d2c3-1111-4222-8333-444455556666'
  const JOB = 'b7c0e3f2-1111-4222-8333-444455556666'
  const job = (over = {}) => {
    const calls = []
    const gone = []
    let clock = 1000
    let turns = 0
    let uploads = 0
    let sends = 0
    let reads = 0
    const turn = createComputerTurn({
      token: () => (over.token === undefined ? 'tok' : over.token), target: () => null, now: () => clock, sleep: async (ms) => { clock += ms }, turnId: () => 'dshct_job' + String(turns += 1),
      transfer: { upload: async () => { uploads += 1; return over.upload !== undefined ? over.upload(uploads) : { ids: [FILE], left: [] } }, withdraw: async (token, ids) => { gone.push(...ids) }, waiting: () => 0 },
      apiCall: async (path, { method, body }) => {
        calls.push({ path, method, body })
        if (path === '/v1/me/kyby') return IDENTITY
        if (path.endsWith('/dispatch')) { sends += 1; return over.send !== undefined ? over.send(sends) : { status: 202, body: { job: { id: JOB }, message: { position: 3 } } } }
        if (path.includes('/messages?')) { reads += 1; return over.read !== undefined ? over.read(reads) : { status: 200, body: { messages: [{ role: 'assistant', content: 'done' }] } } }
        return { status: 404, body: {} }
      },
    })
    const input = { computer: COMPUTER, title: 'Your setup', line: LINE, files: [{ name: 'a.part', size: 1, sha256: 'x', read: async () => Buffer.from('a') }], waitMs: 60_000, ...over.input }
    return { calls, gone, sent: () => calls.filter((c) => c.path.endsWith('/dispatch')), run: () => turn.runJob(input), turn }
  }
  const plain = job()
  assert.deepEqual(await plain.run(), { ok: true, answer: 'done', jobId: JOB })
  assert.deepEqual([plain.sent()[0].body.message, plain.sent()[0].body.file_ids, plain.sent()[0].body.computer_id], [LINE, [FILE], COMPUTER])
  const flaky = job({
    upload: (n) => (n === 1 ? { ids: [], left: [{ path: 'a.part', why: 'refused' }] } : { ids: [FILE], left: [] }),
    send: (n) => (n === 1 ? { status: 0, body: null } : { status: 202, body: { job: { id: JOB }, message: { position: 3 } } }),
    read: (n) => (n < 3 ? { status: 0, body: null } : { status: 200, body: { messages: [{ role: 'assistant', content: 'done' }] } }),
  })
  assert.equal((await flaky.run()).ok, true)
  assert.equal(new Set(flaky.sent().map((c) => c.body.client_turn_id)).size, 1, 'sent again under the same turn id: the server keeps one')
  assert.equal(flaky.sent().length, 2)
  assert.equal((await job({ token: null }).run()).error, 'not_connected')
  assert.equal((await job({ input: { computer: 'nope' } }).run()).error, 'no_computer')
  const old = job({ upload: () => ({ ids: [], left: [{ path: 'a.part', why: 'unsupported' }] }) })
  assert.deepEqual([(await old.run()).error, old.sent().length], ['update_server', 0])
  const refused = job({ send: () => ({ status: 403, body: { error: 'feature_not_in_plan' } }) })
  assert.equal((await refused.run()).ok, false)
  assert.deepEqual([refused.sent().length, refused.gone], [1, [FILE]], 'a refusal is an answer, and its files are withdrawn')
  assert.equal((await job({ read: () => ({ status: 200, body: { messages: [] } }) }).run()).error, 'not_answering')
  let asked = 0
  const stopped = job({ input: { stopped: () => (asked += 1) > 1 } })
  assert.deepEqual([(await stopped.run()).error, stopped.sent().length, stopped.gone], ['stopped', 0, [FILE]])
  const chat = job()
  assert.equal((await chat.turn.run({ mission: LINE })).ok, false)
  assert.equal(chat.sent().length, 0, 'a mission of a chat can never be such a line')
  ok('a job for the computer itself: retried under one turn id, stopped, given up on, its files withdrawn, never asked for by a chat')
}

console.log('\ncomputer-turn: ' + passed + ' groups of checks OK')
