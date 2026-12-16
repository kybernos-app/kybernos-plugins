import assert from 'node:assert/strict'
import { sessionConnectorProjection as projection } from './index.js'

const call = (name, args, callId = 'c0', seq = 2) => ({ type: 'tool/call', seq, data: { name, arguments: JSON.stringify(args), callId } })
const result = (callId, isError) => ({ type: 'tool/result', seq: 5, data: { message: { source: { callId }, isError, content: 'not-for-ui' } } })
const empty = projection.init({}, 2)
const view = state => projection.wire.viewSchema.parse(projection.wire.view(projection.stateSchema.parse(state)))
for (const ignored of [call('connections_list', {}), call('connections_search_tools', { toolkit: 'gmail' }), call('connections_execute', { tool_slug: 'not a slug' }), call('mcp__github__read', {}, 'inherited', 1), call('mcp__composio__COMPOSIO_SEARCH_TOOLS', {}), call('bash', {})]) {
  assert.equal(projection.apply(empty, ignored), empty)
}
const one = projection.apply(empty, call('connections_execute', { tool_slug: 'MICROSOFT_TEAMS_LIST_TEAMS', params: { token: 'not-for-ui' } }))
assert.deepEqual(view(one), [{ slug: 'microsoft_teams', count: 1, status: 'called' }])
const two = projection.apply(one, call('mcp__microsoft_teams__read', {}, 'second'))
assert.equal(projection.apply(two, result('c0', false)), two)
assert.deepEqual(view(projection.apply(two, result('second', true))), [{ slug: 'microsoft_teams', count: 2, status: 'error' }])
const multi = projection.apply(empty, call('mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'GITHUB_CREATE_AN_ISSUE' }, { tool_slug: 'FIGMA_GET_FILE' }] }))
assert.deepEqual(view(projection.apply(multi, result('c0', false))), [{ slug: 'github', count: 1, status: 'returned' }, { slug: 'figma', count: 1, status: 'returned' }])
assert.deepEqual(view(empty), [])
console.log('Session connectors: scope, calls, status and minimal wire view passed')
