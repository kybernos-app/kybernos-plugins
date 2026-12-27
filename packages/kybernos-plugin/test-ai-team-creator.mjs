// The skill the « Create with AI » button of the Agent Teams page starts (`/skill-ai-team-creator`, client.js) is shipped by this plugin, and
// the tool it calls is registered by it: before 2026-12-04 the skill lived only in one person's DSH home, so the button started an unknown
// command on every other machine, and its curl to /kybernos/create was refused by the route's own guards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { teamCreateTool, mountTeamCreateTool, listOf } from './team-create-tool.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const index = readFileSync(join(here, 'index.js'), 'utf8')
const client = readFileSync(join(here, 'client.js'), 'utf8')
const skill = readFileSync(join(here, 'skills', 'ai-team-creator', 'SKILL.md'), 'utf8')
let n = 0
const check = (what, fn) => { fn(); n++; console.log('  ✓ ' + what) }

check('the button starts the skill this plugin ships', () => {
  assert.match(client, /'\/skill-ai-team-creator /)
  const shipped = /const KB_SHIPPED_SKILLS = \[([^\]]*)\]/.exec(index)
  assert.ok(shipped !== null)
  assert.match(shipped[1], /'ai-team-creator'/)
})

check('the skill is named as its folder and says when to load it', () => {
  const head = /^---\n([\s\S]*?)\n---\n/.exec(skill)
  assert.ok(head !== null, 'front matter')
  assert.match(head[1], /^name: ai-team-creator$/m)
  assert.match(head[1], /^description: \S/m)
  assert.match(head[1], /^whenToUse: \S/m)
})

check('the skill calls the tool the plugin registers, never the page route or a file of its own', () => {
  assert.match(skill, /`kybernos_create_team`/)
  assert.equal(teamCreateTool(async () => ({ ok: true })).name, 'kybernos_create_team')
  assert.doesNotMatch(skill, /curl /)
  assert.doesNotMatch(skill, /127\.0\.0\.1/)
})

check('no built-in model: a role names one only when the person asked', () => {
  assert.doesNotMatch(skill, /ollama|glm-|deepseek|kimi|gpt-|claude-/i)
})

// Golden recette 2026-12-09, H.13: the tool was registered on a `harness` global the engine does not give a plugin, so the guided chat said « unknown tool ».
check('index.js mounts the tool through the tools seam, with the host\'s own createKyber, and never through a harness global', () => {
  assert.match(index, /import \{ mountTeamCreateTool \} from '\.\/team-create-tool\.mjs'/)
  assert.match(index, /mountTeamCreateTool\(ctx, createKyber,/)
  assert.doesNotMatch(index, /kbTeamHarness/)
})

check('mounting registers the tool on the tools seam; a missing seam is logged, never thrown', () => {
  const registered = []
  mountTeamCreateTool({ inject: (names, fn) => { assert.deepEqual(names, ['tools']); fn({ tools: { register: (t) => registered.push(t.name) } }) } }, async () => ({ ok: true }))
  assert.deepEqual(registered, ['kybernos_create_team'])
  const logged = []
  mountTeamCreateTool({ inject: () => { throw new Error('no seam') } }, async () => ({ ok: true }), (m) => logged.push(m))
  assert.equal(logged.length, 1)
  mountTeamCreateTool({ inject: (names, fn) => fn({}) }, async () => ({ ok: true }))
})

const calls = []
const tool = teamCreateTool(async (args) => { calls.push(args); return { ok: true, id: 'recette-tri', path: '/home/kybers/recette-tri/kyber.yml' } })
const roles = [{ id: 'trieur', role: 'doer', prompt: 'Sort by urgency.' }, { id: 'redacteur', role: 'doer', prompt: 'Draft a reply.' }]

await (async () => {
  const made = await tool.execute({ name: 'recette-tri', mission: 'Sort and draft.', roles, category: 'Operations', tags: ['email'] }, {})
  check('the tool writes through createKyber into the person\'s own folder, with the UI card', () => {
    assert.deepEqual(calls[0], { name: 'recette-tri', mission: 'Sort and draft.', roles, home: true, ui: { name: 'recette-tri', category: 'Operations', tags: ['email'] } })
    assert.deepEqual(made, { ok: true, id: 'recette-tri', path: '/home/kybers/recette-tri/kyber.yml' })
    assert.equal(tool.output.render({}, made)[0].text, 'AI Agent Team created: recette-tri. It is on the AI Agents page.')
  })
  // what the model sent in the recette: the lists as JSON text
  await tool.execute({ name: 'recette-tri', mission: 'Sort and draft.', roles: JSON.stringify(roles), tags: '["email", "clients"]' }, {})
  check('roles and tags sent as JSON text are read as the lists they mean', () => {
    assert.deepEqual(calls[1].roles, roles)
    assert.deepEqual(calls[1].ui.tags, ['email', 'clients'])
  })
  // with the limits of kybernos-cloud there, it starts paused and the chat is told
  const seam = Symbol.for('kybernos.agentLimits')
  globalThis[seam] = { born: (id) => id === 'recette-tri' }
  const born = await tool.execute({ name: 'recette-tri', mission: 'Sort and draft.', roles }, {})
  delete globalThis[seam]
  assert.equal(born.paused, true)
  const none = await tool.execute({ name: 'x', mission: 'y', roles: 'not a list' }, {})
  check('no role is refused before anything is written, in words the agent can act on', () => {
    assert.equal(none.ok, false)
    assert.equal(calls.length, 2)
    assert.match(tool.output.render({}, none)[0].text, /^AI Agent Team not created: roles: /)
  })
  const refused = await teamCreateTool(async () => ({ ok: false, error: 'name required' })).execute({ name: '', mission: 'y', roles }, {})
  const thrown = await teamCreateTool(async () => { throw new Error('disk full') }).execute({ name: 'a', mission: 'y', roles }, {})
  check('a refusal or a throw of createKyber is said, never thrown', () => {
    assert.deepEqual(refused, { ok: false, error: 'name required' })
    assert.deepEqual(thrown, { ok: false, error: 'disk full' })
  })
  check('the schema is strict and asks for name, mission and roles', () => {
    assert.equal(tool.parameters.type, 'object')
    assert.equal(tool.parameters.additionalProperties, false)
    assert.deepEqual(tool.parameters.required, ['name', 'mission', 'roles'])
    assert.equal(tool.parameters.properties.roles.type, 'array')
  })
  check('listOf reads a list, a JSON list, and nothing else', () => {
    assert.deepEqual([listOf([1]), listOf('[2]'), listOf('{"a":1}'), listOf('nope'), listOf(''), listOf(null)], [[1], [2], undefined, undefined, undefined, undefined])
  })
})()

console.log('\n' + n + ' checks passed')
