// team-tools.mjs: the tools an AI Agent Team's mission is not offered (tokens, 2026-12-09).
import assert from 'node:assert/strict'
import { teamDeny } from './team-tools.mjs'

const ON_THE_COMPUTER = ['ask_user_question', 'automation_home', 'bash', 'connections_execute', 'create_image', 'crm_list_contacts', 'db_create', 'deliver_files', 'edit', 'job_output',
  'kaby_assets_list', 'kybernos_dashboard', 'lesson_write', 'list_agents', 'mcp__notion__search', 'memory_search', 'memory_write', 'module_apply', 'plugin_manager', 'read', 'records_list',
  'relancer_dsh', 'schedule_create', 'send_message', 'shop_stock', 'site_publish', 'site_remove', 'skill', 'skill_scout', 'subagent', 'subagent_fork', 'web_fetch', 'web_search', 'workflow', 'write']

// The lead keeps the work tools, the web, the person's connected apps, the files, publishing, its skills and what runs the team; the house's records and upkeep go.
const lead = teamDeny(ON_THE_COMPUTER)
for (const kept of ['bash', 'read', 'write', 'edit', 'web_search', 'web_fetch', 'connections_execute', 'mcp__notion__search', 'site_publish', 'deliver_files', 'skill', 'create_image', 'memory_search', 'job_output', 'subagent', 'list_agents', 'send_message', 'workflow', 'ask_user_question']) assert.ok(!lead.includes(kept), 'lead keeps ' + kept)
for (const gone of ['crm_list_contacts', 'db_create', 'records_list', 'module_apply', 'shop_stock', 'schedule_create', 'automation_home', 'lesson_write', 'memory_write', 'plugin_manager', 'relancer_dsh', 'kybernos_dashboard', 'kaby_assets_list', 'skill_scout', 'site_remove']) assert.ok(lead.includes(gone), 'lead loses ' + gone)
console.log('ok   the lead keeps the work tools and loses the house\'s records and upkeep')

// A role started by the lead also loses what starts or steers other agents.
const member = teamDeny(ON_THE_COMPUTER, { member: true })
for (const gone of ['subagent', 'subagent_fork', 'list_agents', 'send_message', 'workflow']) assert.ok(member.includes(gone), 'member loses ' + gone)
for (const kept of ['bash', 'write', 'site_publish', 'web_search', 'connections_execute']) assert.ok(!member.includes(kept), 'member keeps ' + kept)
console.log('ok   a role does not start other agents')

// Never a name it was not given; anything odd is ignored.
assert.deepEqual(teamDeny(['bash', '', null, 7, 'crm_x']), ['crm_x'])
assert.deepEqual(teamDeny(undefined), [])
assert.deepEqual(teamDeny(['subagent'], {}), [])
console.log('ok   only names it was given, nothing on a bad list')
