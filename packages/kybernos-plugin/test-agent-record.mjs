// The record of one agent, for the screens of « AI Agents » (sources/kybernos-plugin-client/10a-agent-record.js): what it reads from kyber.yml is what is written there, whole, and what it saves
// goes back without losing a word, a condition or a loop.   node packages/kybernos-plugin/test-agent-record.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { kbInsightLedger } from './index.js'
import { applyWorkflow, cleanStages, readWorkflowList } from './kyber-workflow.mjs'
import { applyMachinePolicy } from './agent-machine-policy.mjs'

const core = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const between = (a, b) => { const i = core.indexOf(a); const j = core.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return core.slice(i, j) }
const flows = new Function(between('const kbWfTraducteur = (() => {', '\n})()') + '\n})();return kbWfTraducteur')()
const YML = ['id: content', 'mission: Publish', 'roles:', '  - id: writer', '    role: lead', '    model: m1', '    prompt: |', '      You are Maya.', '', '      - Short sentences.', '        Always.', '  - id: checker', '    role: worker', '    prompt: Reads again.', 'topology: loop', 'stages:', '  - id: draft', '    roles: [writer]', '    mode: once', '  - id: review', '    roles: [checker]', '    inputs: [draft]', '    mode: untilConverged', '    maxRounds: 3', '    adversarial: true', '    until: "nothing left to correct"', '    loopBack: draft', '  - id: publish', '    roles: [writer]', '    inputs: [review]', '    when: "the review is good"', ''].join('\n')

const make = (ui = {}, extra = {}) => {
  const state = { yml: YML, ui: { name: 'Content', icon: 'pen', color: '#112233', category: 'Web', hosted: true, ...ui }, calls: [], loads: 0 }
  // what the core last read of the disk, taken as a copy: `it` is what the page was drawn with and never changes by itself, as in React
  const read = () => ({ roots: [{ id: 'r', path: '/k', kybers: [structuredClone({ id: 'content', file: '/k/content/kyber.yml', ui: state.ui, roles: [{ id: 'writer', model: 'm1' }, { id: 'checker', prompt: 'Reads again.' }] })] }] })
  const live = { data: read(), error: null }
  const it = { rootId: 'r', rootPath: '/k', k: live.data.roots[0].kybers[0] }, now = () => ({ ...it, k: live.data.roots[0].kybers[0] })
  const host = { call: async (op, a) => {
    state.calls.push([op, a])
    if (op === 'kybers/yaml') return { ok: true, text: state.yml }
    if (op === 'kybers/save' && a.workflow) { const c = cleanStages(a.workflow.stages, ['writer', 'checker']); if (c.ok !== true) return c; const r = applyWorkflow(state.yml, { topology: a.workflow.topology, stages: c.stages }); if (r.ok !== true) return r; state.yml = r.text; return { ok: true } }
    if (op === 'kybers/save' && a.machine) { const r = applyMachinePolicy(state.yml, a.machine); if (r.ok !== true) return r; state.yml = r.text; return { ok: true } }
    if (op === 'kybers/ui-save' && a.workflows) { state.ui = { ...state.ui, workflows: readWorkflowList(a.workflows) }; return { ok: true } }
    if (op === 'kybers/ui-save') { for (const k of ['starters', 'tags', 'name']) if (a[k] !== undefined) state.ui = { ...state.ui, [k]: a[k] }; return { ok: true } }
    if (op === 'kybers/quality') return extra.quality === undefined ? { ok: false } : extra.quality
    return { ok: true } } }
  const deps = { host, kbWfTraducteur: flows, kbe: (en) => en, load: async () => { state.loads++; if (state.down) { live.error = 'down'; return } Object.assign(live, { data: read(), error: null }) }, state: live, inflight: null, kbStartersFromUi: (u) => u.starters || [], kbStarterNorm: (s) => s, kbCallAgentId: (a, b) => a + '/' + b, kbCallsRead: async () => null, kbCallsWrite: async () => ({ ok: false, error: 'no' }), kbConnectSeam: () => null, kbSkillCatalog: async () => ({}), kbttsCharger: async () => ({ engines: [] }), kbmPrefsGet: () => ({}), kbmPrefsSet: () => {}, kbConnScan: () => null, KB_DEFAULT_ICONS: [], kbIconCache: {}, KB_SWATCHES: [] }
  const f = new Function(...Object.keys(deps), between('const kbAgentRoles =', '\n    // ── ') + ';return { kbAgentSheet, kbAgentPut, kbAgentFlows, kbYmlRolePrompt, kbYmlMachine }')(...Object.values(deps))
  return { state, it, now, ...f }
}
globalThis.fetch = async () => ({ ok: false })

test('the sheet gives the whole text of a role and every key of a step', async () => {
  const { it, kbAgentSheet } = make()
  const s = await kbAgentSheet(it, 'writer', null)
  assert.equal(s.prompt, 'You are Maya.\n\n- Short sentences.\n  Always.')
  assert.equal((await kbAgentSheet(it, 'checker', null)).prompt, 'Reads again.')
  assert.equal(s.flows.length, 1)
  const [draft, review, publish] = s.flows[0].stages
  assert.deepEqual([draft.when, draft.maxRounds, review.until, review.loopBack, review.maxRounds, review.adversarial, publish.when], ['', null, 'nothing left to correct', 'draft', 3, true, 'the review is good'])
})

test('a prompt the host writes is read back word for word, however it was written', () => {
  const host = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  const cut = (a, b) => { const i = host.indexOf(a); const j = host.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return host.slice(i, j) }
  const line = (a) => { const i = host.indexOf(a); assert.ok(i >= 0, a); return host.slice(i, host.indexOf('\n    }\n', i) + 7) }
  const apply = new Function(cut('const KEY_RE = ', '\n') + ';' + cut('const indentOf = ', '\n') + ';' + line('const yamlScalar = ') + ';' + cut('const serializeRolePrompt = ', '// ── Racine du dépôt') + ';return applyRole')()
  const { kbYmlRolePrompt } = make()
  let y = YML
  for (const id of ['writer', 'checker']) for (const text of ['One.\n\n  indented: # kept\n\n## Personality\n- Speak formally.\n- In a few words: “ça”, it\'s "x"', 'short: # one', 'it\'s "one" line', '', 'x'.repeat(900)]) {
    const r = apply(y.split('\n'), id, '', '', text, undefined)
    assert.equal(r.applied, true)
    y = r.lines.join('\n')
    assert.equal(kbYmlRolePrompt(y, id), text)
  }
})

test('a procedure saved as it was read changes nothing in the file', async () => {
  const { state, it, kbAgentSheet, kbAgentPut } = make()
  const { flows: [main] } = await kbAgentSheet(it, 'writer', null)
  assert.deepEqual(await kbAgentPut(it, 'flow', { act: 'save', flow: main }), { ok: true })
  const again = (await kbAgentSheet(it, 'writer', null)).flows[0]
  assert.deepEqual(again, main)
  assert.match(state.yml, /until: .?nothing left to correct/)
})

test('a draft that is followed takes the place of the other, which becomes a draft', async () => {
  const { it, now, kbAgentSheet, kbAgentPut } = make()
  const draft = { id: 'short', name: 'Short way', trigger: 'manual', topology: 'pipeline', stages: [{ id: 'only', roles: ['writer'], mode: 'once', inputs: [], maxRounds: null, adversarial: false, when: '', until: '', loopBack: '' }] }
  assert.deepEqual(await kbAgentPut(it, 'flow', { act: 'save', flow: draft }), { ok: true })
  assert.deepEqual((await kbAgentSheet(now(), 'writer', null)).flows.map((f) => f.id), ['main', 'short'])
  assert.deepEqual(await kbAgentPut(it, 'flow', { act: 'start', flow: { id: 'short' } }), { ok: true })
  const after = (await kbAgentSheet(now(), 'writer', null)).flows
  assert.deepEqual([after[0].name, after[0].stages.map((s) => s.id)], ['Short way', ['only']])
  assert.deepEqual([after[1].id, after[1].stages.map((s) => s.id), after[1].stages[1].loopBack], ['short', ['draft', 'review', 'publish'], 'draft'])
  assert.deepEqual(await kbAgentPut(it, 'flow', { act: 'remove', flow: { id: 'short' } }), { ok: true })
  assert.equal((await kbAgentSheet(now(), 'writer', null)).flows.length, 1)
  assert.equal((await kbAgentPut(it, 'flow', { act: 'remove', flow: { id: 'main' } })).ok, false, 'the one it follows is never deleted')
})

test('one change keeps the rest; a refusal is said; an unknown setting writes nothing', async () => {
  const { state, it, kbAgentPut } = make({ starters: [{ title: 'Hi', prompt: 'Hello', icon: 'sun' }] })
  await kbAgentPut(it, 'tags', { tags: ['a'] })
  assert.deepEqual(state.calls.at(-1), ['kybers/ui-save', { rootId: 'r', kyberId: 'content', name: 'Content', icon: 'pen', color: '#112233', category: 'Web', hosted: true, tags: ['a'] }])
  await kbAgentPut(it, 'starters', { list: [{ was: 'Hi', title: 'Hey', prompt: 'Hello' }] })
  assert.deepEqual(state.calls.at(-1)[1].starters, [{ title: 'Hey', prompt: 'Hello', icon: 'sun' }])
  assert.deepEqual(await kbAgentPut(it, 'calls', { role: 'writer', fields: {} }), { ok: false, error: 'no' })
  const n = state.calls.length
  for (const what of ['constructor', 'manager', 'rules']) assert.equal((await kbAgentPut(it, what, {})).ok, false)
  assert.equal(state.calls.length, n)
})

test('a change starts from the one before it, even when the page was drawn earlier', async () => {
  const { state, it, now, kbAgentSheet, kbAgentPut } = make({ starters: [{ title: 'Hi', prompt: 'Hello', icon: 'sun' }] })
  const draft = { id: 'short', name: 'Short way', trigger: 'manual', topology: 'pipeline', stages: [{ id: 'only', roles: ['writer'], mode: 'once', inputs: [], maxRounds: null, adversarial: false, when: '', until: '', loopBack: '' }] }
  // `it` stays the one of the first drawing all along
  const done = await Promise.all([kbAgentPut(it, 'flow', { act: 'save', flow: draft }), kbAgentPut(it, 'flow', { act: 'start', flow: { id: 'short' } }), kbAgentPut(it, 'flow', { act: 'save', flow: { ...draft, id: 'other', name: 'Other' } })])
  assert.deepEqual(done, [{ ok: true }, { ok: true }, { ok: true }])
  const flows = (await kbAgentSheet(now(), 'writer', null)).flows
  assert.deepEqual(flows.map((f) => [f.id, f.stages.length]), [['main', 1], ['short', 3], ['other', 1]])
  assert.equal(flows[1].stages[1].until, 'nothing left to correct')
  await kbAgentPut(it, 'starters', { list: [{ was: 'Hi', title: 'Hey', prompt: 'Hello' }] })
  await kbAgentPut(it, 'starters', { list: [{ was: 'Hey', title: 'Hey you', prompt: 'Hello' }] })
  assert.deepEqual(state.ui.starters, [{ title: 'Hey you', prompt: 'Hello', icon: 'sun' }], 'the picture follows two changes in a row')
})

test('a thinking level is written on the role, for its model or for its fallback', async () => {
  const { state, it, kbAgentPut } = make()
  await kbAgentPut(it, 'level', { role: 'writer', of: 'model', id: 'high' })
  await kbAgentPut(it, 'level', { role: 'writer', of: 'fallback', id: 'off' })
  assert.deepEqual(state.calls.filter(([op]) => op === 'kybers/save').map(([, a]) => a.roles), [{ writer: { reasoningEffort: 'high' } }, { writer: { fallbackReasoningEffort: 'off' } }])
})

test('the client reader of the machine block accepts the two limits and ignores anything else', () => {
  const { kbYmlMachine } = make()
  assert.deepEqual(kbYmlMachine('id: a\nroles:\n  - id: x\n'), { size: 'any', gpu: 'any' })
  assert.deepEqual(kbYmlMachine('machine:\n  size: large\n  gpu: no\nroles:\n  - id: x'), { size: 'large', gpu: 'no' })
  assert.deepEqual(kbYmlMachine('machine:\n  size: huge\n  gpu: yes\nroles:\n  - id: x'), { size: 'any', gpu: 'any' })
  assert.deepEqual(kbYmlMachine('machine:\n  size: small\nroles:\n  - id: x'), { size: 'small', gpu: 'any' })
})

test('machine size and GPU live in the agent file, read back in its sheet, and invalid values are refused', async () => {
  const { state, it, kbAgentPut, kbAgentSheet } = make()
  assert.deepEqual((await kbAgentSheet(it, 'writer', null)).machine, { size: 'any', gpu: 'any' })
  assert.deepEqual(await kbAgentPut(it, 'machine', { size: 'small', gpu: 'no' }), { ok: true })
  assert.match(state.yml, /\nmachine:\n  size: small\n  gpu: no\n/)
  assert.deepEqual((await kbAgentSheet(it, 'writer', null)).machine, { size: 'small', gpu: 'no' })
  const before = state.yml
  for (const bad of [null, {}, { size: 'huge', gpu: 'any' }, { size: 'small', gpu: 'yes' }, { size: 'small' }]) {
    const r = await kbAgentPut(it, 'machine', bad)
    assert.equal(r.ok, false, JSON.stringify(bad))
  }
  assert.equal(state.yml, before, 'a refused machine setting writes nothing')
  assert.deepEqual(await kbAgentPut(it, 'machine', { size: 'any', gpu: 'any' }), { ok: true })
  assert.doesNotMatch(state.yml, /^machine:/m, 'defaults remove the block')
})

test('what could not be read again is not written over', async () => {
  const { state, it, kbAgentPut } = make()
  state.down = true
  assert.equal((await kbAgentPut(it, 'tags', { tags: ['a'] })).ok, true)
  const n = state.calls.length
  assert.equal((await kbAgentPut(it, 'tags', { tags: ['b'] })).ok, false)
  assert.equal(state.calls.length, n)
  state.down = false
  assert.equal((await kbAgentPut(it, 'tags', { tags: ['b'] })).ok, true)
  assert.equal((await kbAgentPut({ ...it, k: { id: 'gone' } }, 'tags', { tags: ['c'] })).ok, false)
})

test('only the models that talk are offered', () => {
  const kbmTypeOf = new Function(between('const kbmTypeOf = ', 'const kbmFmtN') + ';return kbmTypeOf')()
  const models = new Function('kbmTypeOf', 'kbPriceOf', between('const kbAgentTalker = ', '/** What happened lately') + ';return kbAgentModels')(kbmTypeOf, () => null)
  const ids = (l) => models({ catalog: { providers: { p: l.map((id) => ({ id })) } } }).map((m) => m.id)
  assert.deepEqual(ids(['claude-opus-5-6', 'gpt-5.2', 'text-embedding-3-large', 'gpt-image-2', 'gpt-4o-mini-tts', 'whisper-1', 'qwen3-32b', 'gpt-realtime', 'veo-3', 'llama-guard-4', 'bge-reranker', 'deepseek-ocr', 'recraft-v3', 'bytedance/seedance-1-pro', 'pixverse-v5', 'alibaba/wan-2.5-t2v', 'wan2.2', 'mai-voice-1', 'intfloat/multilingual-e5-large', 'e5-base', 'text2vec-base', 'mistral-large']), ['claude-opus-5-6', 'gpt-5.2', 'qwen3-32b', 'mistral-large'])
})

test('the last runs are listed, newest first', () => {
  const line = (ts, role, outcome) => JSON.stringify({ ts, role, outcome, model: 'm' })
  const r = kbInsightLedger([line('2026-12-01T10:00:00Z', 'writer', 'ok'), line('2026-12-02T10:00:00Z', 'checker', 'failed')].join('\n'), Date.UTC(2026, 10, 30), Date.UTC(2026, 11, 5))
  assert.deepEqual(r.recent.map((x) => [x.role, x.outcome]), [['checker', 'failed'], ['writer', 'ok']])
})

test('the sheet keeps the real quality trend, day by day, and invents no reading', async () => {
  const quality = {
    ok: true, score: 82,
    kpis: { approbation: { pct: 90 }, completion: { pct: 80 }, skills: { pct: 70 }, reactivite: { score: 100 } },
    tendance: [
      { day: '2026-12-01', score: 80 }, { day: '2026-12-02', score: null },
      { day: '2026-12-03', score: 85 }, { day: 'not-a-day', score: 12 },
      { day: '2026-12-04', score: '88' }, { day: '2026-12-05' }, null,
    ],
  }
  const { it, kbAgentSheet } = make({}, { quality })
  const s = await kbAgentSheet(it, 'writer', null)
  assert.equal(s.quality.score, 82)
  assert.deepEqual(s.quality.tendance, [{ day: '2026-12-01', score: 80 }, { day: '2026-12-02', score: null }, { day: '2026-12-03', score: 85 }])
  assert.deepEqual(s.quality.parts.map(([name]) => name), ['Your approvals', 'Jobs finished', 'Skills', 'Speed'])
  const empty = await make({}, { quality: { ok: true, score: null, kpis: {}, tendance: [] } }).kbAgentSheet(it, 'writer', null)
  assert.equal(empty.quality, null)
  const trendOnly = await make({}, { quality: { ok: true, score: null, kpis: {}, tendance: [{ day: '2026-12-01', score: 81 }, { day: '2026-12-02', score: 83 }] } }).kbAgentSheet(it, 'writer', null)
  assert.deepEqual(trendOnly.quality, { score: null, parts: [], tendance: [{ day: '2026-12-01', score: 81 }, { day: '2026-12-02', score: 83 }] })
})
