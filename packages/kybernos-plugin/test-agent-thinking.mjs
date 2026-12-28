// The thinking level of an AI agent: read from its role, put on a member as it is created, never on anyone else.  node packages/kybernos-plugin/test-agent-thinking.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { createThinking, levelFor, levelsOf, rolesOfNames } from './agent-thinking.mjs'

const ROLE = { id: 'writer', provider: 'p', model: 'big', fallback: 'small', reasoningEffort: 'high', fallbackReasoningEffort: 'off' }
const TEAMS = [{ id: 'shop', roles: [ROLE, { ...ROLE, id: 'writer-seo', reasoningEffort: 'low' }] }, { id: 'shop-news', roles: [{ ...ROLE, reasoningEffort: 'max' }] }]
const list = () => TEAMS.map((t) => ({ id: t.id, roles: t.roles.map((r) => r.id) }))
const llm = { resolveModelInfo: async (p, m) => (m === 'mute' ? {} : { reasoning: { defaultEffort: 'low', efforts: ['off', 'low', 'high'].map((id) => ({ id, name: id })) } }) }
const run = async ({ name, label, model = 'big', source = 'startup', parent = 'chat', at = {} }) => {
  const picked = []
  const t = createThinking({ llm: () => llm, teams: () => ({ list, resolve: (id) => TEAMS.find((x) => x.id === id) }) })
  assert.equal(await t.call({ name: 'subagent', agent: { id: 'chat' }, arguments: { name, description: label } }, async () => 'next'), 'next')
  await t.created({ source, agent: { session: { header: { parentSession: parent }, ownEvents: () => [{ type: 'subagent/descriptor', data: { label } }] }, model: { current: () => ({ provider: 'p', model, ...at }), select: (s) => picked.push(s.reasoningEffort) } } })
  return picked
}

test('the level goes with the model the role names', () => {
  assert.equal(levelFor(ROLE, { provider: 'p', model: 'big' }), 'high')
  assert.equal(levelFor(ROLE, { provider: 'q', model: 'small' }), 'off')
  assert.equal(levelFor(ROLE, { provider: 'p', model: 'other' }), '')
})
test('the names a lead gives', () => {
  const of = (...n) => rolesOfNames(n, list()).map((x) => x.team + '/' + x.role)
  assert.deepEqual(of('shop-writer'), ['shop/writer'])
  assert.deepEqual(of('shop-writer-seo'), ['shop/writer-seo'])
  assert.deepEqual(of('shop-news-writer'), ['shop-news/writer'])
  assert.deepEqual(of('[shop] writer: the page'), ['shop/writer'])
  assert.deepEqual(of('shop-news'), ['shop-news/writer'])
  assert.deepEqual(of('writer'), ['shop/writer', 'shop-news/writer'])
  assert.deepEqual(of('shop'), [])
  assert.deepEqual(of('writers'), [])
})
test('a member is given its level; anyone else keeps what the engine gave', async () => {
  assert.deepEqual(await run({ name: 'shop-writer', label: 'Write the page' }), ['high'])
  assert.deepEqual(await run({ label: 'shop-writer' }), ['high'])
  assert.deepEqual(await run({ label: 'shop-writer', model: 'small' }), ['off'])
  assert.deepEqual(await run({ name: 'helper', label: 'Write the page' }), [])
  assert.deepEqual(await run({ label: 'shop-writer', at: { reasoningEffort: 'high' } }), [], 'already there')
  assert.deepEqual(await run({ label: 'shop-writer', source: 'resume' }), [], 'one that comes back keeps what it had')
  assert.deepEqual(await run({ label: 'shop-writer', parent: null }), [])
})
test('a level the model does not have, or two teams that disagree: nothing is changed', async () => {
  assert.deepEqual(await run({ label: 'shop-news-writer' }), [])
  assert.deepEqual(await run({ label: 'writer' }), [])
})
test('the levels of a model', async () => {
  assert.deepEqual((await levelsOf(llm, 'p', 'big')).normal, 'low')
  assert.deepEqual(await levelsOf(llm, 'p', 'mute'), { levels: [], normal: '' })
  assert.deepEqual(await levelsOf({ resolveModelInfo: async () => { throw new Error('gone') } }, 'p', 'big'), { levels: [], normal: '' })
})
