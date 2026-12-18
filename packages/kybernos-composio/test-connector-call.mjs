// The connector seam (makeConnectorCall, used by kybernos-db live links): COMPOSIO_MULTI_EXECUTE_TOOL
// synced to the workbench first (unsynced, HUBSPOT_LIST_CONTACTS came back « no result » on
// 15/12/2026 while the agent connector tools read the rows), the direct slug call as fallback
// (that MCP server answers « tool not found » for toolkit slugs). No network: transport faked.
// The two Composio channels must never be confused (15/12/2026): a toolkit connected through
// the chat/server link reads « initiated, 0 accounts » for the local key the live links use —
// an INITIATED toolkit anchors no account, an ACTIVE one anchors its active account only.
//
//   node test-connector-call.mjs
import assert from 'node:assert/strict'
import { makeConnectorCall, toolkitOfTool } from './index.js'

let count = 0
const ok = (label, cond) => { assert.ok(cond, label); count++; console.log('ok  ', label) }

const ctx = { get: (name) => name === 'credentials' ? { resolve: async () => ({ value: 'ck_test', source: 'store' }) } : undefined }
// mcpPost answers the whole JSON-RPC reply; the seam must unwrap `result` (measured live 15/12/2026).
const mcp = (payload) => ({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } })

{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool, args) => {
    calls.push({ tool, args })
    if (tool === 'COMPOSIO_MANAGE_CONNECTIONS') return mcp({ data: [{ toolkit: { slug: 'hubspot' }, status: 'ACTIVE', connected_account_id: 'ca_123' }] })
    return mcp({ data: { results: [{ response: { successful: true, data: { results: [{ id: '42' }] } } }] } })
  })
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('multi synced: active account resolved first, rows returned, sync asked', r.ok === true && r.data.results[0].id === '42' && calls[0].tool === 'COMPOSIO_MANAGE_CONNECTIONS' && calls[1].tool === 'COMPOSIO_MULTI_EXECUTE_TOOL' && calls[1].args.sync_response_to_workbench === true && calls[1].args.tools[0].tool_slug === 'HUBSPOT_LIST_CONTACTS' && calls[1].args.tools[0].connected_account_id === 'ca_123')
}

{
  const call = makeConnectorCall(ctx, async (key, tool) => {
    if (tool === 'COMPOSIO_MULTI_EXECUTE_TOOL') return mcp({ data: { results: [] } })
    return mcp([{ id: '9' }])
  })
  const r = await call('SOME_TOOL_X', { limit: 5 })
  ok('fallback: empty multi answer, the direct call supplies the rows', r.ok === true && Array.isArray(r.data) && r.data[0].id === '9')
}

{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool) => {
    calls.push(tool)
    if (tool === 'COMPOSIO_MULTI_EXECUTE_TOOL') throw new Error('timeout')
    return mcp([{ id: '9' }])
  })
  const r = await call('HUBSPOT_UPDATE_X', {}, { once: true })
  ok('once: a write whose answer is lost is not sent a second way, and says it is not sure', r.ok === false && r.unsure === true && calls.filter((t) => t !== 'COMPOSIO_MANAGE_CONNECTIONS').length === 1)
}

{
  const call = makeConnectorCall(ctx, async (key, tool) => tool === 'COMPOSIO_MULTI_EXECUTE_TOOL'
    ? mcp({ data: [{ response: { successful: true, data: { results: [{ id: '7' }] } } }] })
    : mcp({ successful: false, data: null, error: 'tool not found' }))
  const r = await call('SOME_TOOL_Y', {})
  ok('multi: a bare data array of result items is read too', r.ok === true && r.data.results[0].id === '7')
}

{
  const call = makeConnectorCall(ctx, async (key, tool) => tool === 'COMPOSIO_MULTI_EXECUTE_TOOL'
    ? mcp({ error: 'boom-multi' })
    : mcp({ successful: false, data: null, error: 'boom-direct' }))
  const r = await call('SOME_TOOL_Z', {})
  ok('failure: both paths failing is an error carrying a message', r.ok === false && typeof r.error === 'string' && r.error.length > 0)
}

// Real manage-connections shape: toolkit+status on the parent, account ids in accounts[].
const manageHub = (status, accounts) => ({ successful: true, data: { results: { hubspot: { toolkit: 'hubspot', status, accounts } }, summary: {} } })
const multiOk = (key, tool, args, calls) => { calls.push({ tool, args }); return mcp({ data: { results: [{ response: { successful: true, data: { results: [{ id: '1' }] } } }] } }) }

{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manageHub('initiated', [{ id: 'ca_server_only', status: 'INITIATED' }]))
    : multiOk(key, tool, args, calls))
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('ux connections: initiated only (server/chat channel) sends no connected_account_id', r.ok === true && !('connected_account_id' in calls[0].args.tools[0]))
}

{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manageHub('active', [{ id: 'ca_old', status: 'INITIATED' }, { id: 'ca_new' }]))
    : multiOk(key, tool, args, calls))
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('ux connections: the active account is chosen, never the initiated one before it', r.ok === true && calls[0].args.tools[0].connected_account_id === 'ca_new')
}

{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manageHub('initiated', []))
    : multiOk(key, tool, args, calls))
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('ux connections: zero accounts sends no connected_account_id', r.ok === true && !('connected_account_id' in calls[0].args.tools[0]))
}


// C15-PLUG-5: several ACTIVE accounts — the default one wins, else the first ACTIVE.
{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manageHub('active', [{ id: 'ca_personal', status: 'ACTIVE', is_default: false }, { id: 'ca_company', status: 'ACTIVE', is_default: true }]))
    : multiOk(key, tool, args, calls))
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('several active accounts: the default account is chosen, never the first non-default one', r.ok === true && calls[0].args.tools[0].connected_account_id === 'ca_company')
}

{
  const calls = []
  const call = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manageHub('active', [{ id: 'ca_first', status: 'ACTIVE', isDefault: false }, { id: 'ca_second', status: 'ACTIVE', isDefault: false }]))
    : multiOk(key, tool, args, calls))
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('several active accounts without a default: the first active one stays the choice', r.ok === true && calls[0].args.tools[0].connected_account_id === 'ca_first')
}

// C15-REV-5: underscore toolkits beyond the local 100-app catalogue resolve too (full public catalogue list).
{
  ok('toolkitOfTool: microsoft_teams and other underscore toolkits beyond the 100-app local catalogue', toolkitOfTool('MICROSOFT_TEAMS_LIST_TEAMS') === 'microsoft_teams' && toolkitOfTool('AZURE_DEVOPS_LIST_REPOS') === 'azure_devops' && toolkitOfTool('GOOGLE_ANALYTICS_GET_REPORT') === 'google_analytics' && toolkitOfTool('BRAVE_SEARCH_WEB') === 'brave_search')
  const calls = []
  const manage = { successful: true, data: { results: { microsoft_teams: { toolkit: 'microsoft_teams', status: 'ACTIVE', accounts: [{ id: 'ca_teams', status: 'ACTIVE', is_default: true }] } }, summary: {} } }
  const call = makeConnectorCall(ctx, async (key, tool, args) => {
    if (tool === 'COMPOSIO_MANAGE_CONNECTIONS') { calls.push({ tool, args }); return mcp(manage) }
    calls.push({ tool, args })
    return mcp({ data: { results: [{ response: { successful: true, data: { results: [{ id: 'team_1' }] } } }] } })
  })
  const r = await call('MICROSOFT_TEAMS_LIST_TEAMS', {})
  ok('microsoft_teams: manage lists microsoft_teams and passes its active account to multi-execute', r.ok === true && calls[0].args.toolkits[0].name === 'microsoft_teams' && calls[1].args.tools[0].connected_account_id === 'ca_teams')
}

// C15-REV-6: an EXPIRED account's nested auth_config.id/status is never read as the connected account id.
{
  const calls = []
  const nested = { id: 'ca_expired', status: 'EXPIRED', auth_config: { id: 'auth_internal', status: 'ACTIVE' } }
  const manage = (accounts) => ({ successful: true, data: { results: { hubspot: { toolkit: 'hubspot', status: 'ACTIVE', accounts } }, summary: {} } })
  const call = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manage([nested, { id: 'ca_default', status: 'ACTIVE', is_default: true }]))
    : multiOk(key, tool, args, calls))
  const r = await call('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('an expired account containing an ACTIVE-looking nested object does not win over a real ACTIVE default account', r.ok === true && calls[0].args.tools[0].connected_account_id === 'ca_default', calls[0] && calls[0].args.tools[0])
  const calls2 = []
  const call2 = makeConnectorCall(ctx, async (key, tool, args) => tool === 'COMPOSIO_MANAGE_CONNECTIONS'
    ? mcp(manage([nested]))
    : multiOk(key, tool, args, calls2))
  const r2 = await call2('HUBSPOT_LIST_CONTACTS', { limit: 5 })
  ok('an expired account alone: its nested auth_config id never becomes the connected_account_id', r2.ok === true && !('connected_account_id' in calls2[0].args.tools[0]))
}

// C15-PLUG-8: underscore toolkits resolve from the catalogue's longest prefix (active_campaign), not the first segment (active).
{
  const calls = []
  const manage = (toolkits) => ({ successful: true, data: { results: { active_campaign: { toolkit: 'active_campaign', status: 'ACTIVE', accounts: [{ id: 'ca_ac', status: 'ACTIVE', is_default: true }] } } } })
  const call = makeConnectorCall(ctx, async (key, tool, args) => {
    if (tool === 'COMPOSIO_MANAGE_CONNECTIONS') { calls.push({ tool, args, manage: manage(args) }); return mcp(manage(args)) }
    calls.push({ tool, args })
    return mcp({ data: { results: [{ response: { successful: true, data: { results: [{ id: 'ac_1' }] } } }] } })
  })
  const r = await call('ACTIVE_CAMPAIGN_ADD_CONTACT_NOTE', { contactId: 7 })
  ok('underscore toolkit: manage lists active_campaign and the active account is passed to multi-execute', r.ok === true && calls[0].args.toolkits[0].name === 'active_campaign' && calls[1].args.tools[0].connected_account_id === 'ca_ac')
}

console.log(`connector-call: ${count} ok`)
