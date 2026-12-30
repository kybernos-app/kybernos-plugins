#!/usr/bin/env node
// Tool profiles (2026-10-28): classification, core-tool preservation, conservative
// fallback, single decision per session, synchronous scoped installation, global-leak guard.
//
// No engine and no network: a fake host context carries only the seams the profiler uses
// (`agent/created`, `agent/inbox/claimed`, `agent.ctx.get('tools'|'systemPrompt')`), and a
// fake tool registry that mirrors the native `ToolRuntime`: a global view, a per-scope
// `restrict({ allow })` view, and an opt-in "not scoped" failure mode used to prove the
// global-leak guard. The last block applies the filter to the REAL tool universe of this
// machine's coding session (names read from a `request/header`, kept as data here) and
// measures how many tools a coding session keeps.
//
//   node packages/kybernos-plugin/test-tool-profiles.mjs   (exit 0 = all pass)
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  CORE_TOOLS, FRESH_START_SOURCES, LEAN_TOOLS, PROFILE_TOOLS, PROFILE_NAMES, TOOL_PROFILES_ENV, WORKER_TOOL_PREFIX, agentHasTool, claimedText, filterFor,
  isWorkerTool, looksLikeCodeWorkspace, mountToolProfiles, mountWorkerExecutionGuard, normalizeWorkerTool,
  profileFor, profileNote, readHarnessWorkerPolicy, resolveProvenAgentScope, unknownGlobalNames, withoutNames, NAMED_TOOLS, namedTools,
} from './tool-profiles.mjs'
import { memoryTidyPrompt, MEMORY_TIDY_TOOL } from './automation-core.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))

// ── The real tool universe of a coding session on this machine (80 names, from the
// `request/header` of a live session journal, 2026-10-28). Kept as data so the test can
// measure the profile without reading a personal session log. `apply_patch` was added for DSH 0.2.3-alpha.3.
const LIVE_TOOL_UNIVERSE = [
  'apply_patch', 'ask_user_question', 'automation_home', 'automation_suggest', 'bash', 'cordis_inspect_list', 'cordis_inspect_query',
  'create_goal', 'edit', 'enregistrer_entree', 'exit_plan_mode', 'get_goal', 'glob', 'grep', 'instructions_suggest',
  'interrupt_agent', 'job_kill', 'job_list', 'job_output', 'kaby_account', 'kaby_journal', 'kaby_knowledge',
  'lesson_search', 'lesson_write', 'list_agents', 'list_mcp_resource_templates', 'list_mcp_resources',
  'mcp__horloge__now', 'mcp__horloge__secret_probe', 'mcp__lsp__lsp_definition', 'mcp__lsp__lsp_diagnostics',
  'mcp__lsp__lsp_format', 'mcp__lsp__lsp_hover', 'mcp__lsp__lsp_references', 'mcp__lsp__lsp_symbols',
  'memory_search', 'memory_suggest', 'memory_write', 'plugin_manager', 'present', 'read', 'read_image',
  'read_mcp_resource', 'relancer_dsh', 'schedule_create', 'schedule_delete', 'schedule_list', 'schedule_update',
  'send_message', 'session_event_read', 'session_event_search', 'session_event_trace', 'session_search',
  'session_trace', 'skill', 'skill_improve', 'skill_propose', 'skill_scout', 'spawn_teammate', 'subagent',
  'subagent_claude_code', 'subagent_codex', 'subagent_fork', 'team_task_create', 'team_task_get', 'team_task_list',
  'team_task_update', 'terminal_close', 'terminal_list', 'terminal_open', 'terminal_read', 'terminal_send',
  'terminal_signal', 'todo_write', 'update_goal', 'wait_agent', 'web_fetch', 'web_search', 'workflow',
  'working_directory', 'write',
]

// Per-tool JSON schema characters from a real 59-tool coding `request/header` measured on
// 2026-12-30 (tool names and sizes only, no session content). The serialized array is 83,230 chars.
const LIVE_HEADER_SCHEMA_CHARS = {
  apply_patch: 1164, ask_user_question: 1419, bash: 2280, computer_do: 3056, computer_exec: 589,
  computer_list: 477, computer_read: 407, computer_stop: 326, computer_write: 653,
  connections_execute: 827, connections_list: 530, connections_search_tools: 683, cua: 19477,
  edit: 1151, get_goal: 170, glob: 750, grep: 702, hubspot_apply: 577, hubspot_record: 1256,
  job_kill: 370, job_list: 168, job_output: 615, list_agents: 889, list_subagent_models: 468,
  make_app: 3781, make_widget: 5686, maquette_comment_reply: 989, mcp__lsp__load_tools: 350,
  mcp__repomap__code_map: 581, mcp__repomap__code_read_symbol: 548, phone_calendar: 529, phone_open: 1646,
  present: 1006, read: 438, read_image: 389, send_message: 459, session_search: 1825,
  show_business_view: 2275, skill: 332, subagent: 1859, subagent_codex: 1382, subagent_fork: 1321,
  terminal_close: 265, terminal_open: 587, terminal_read: 449, terminal_send: 791, terminal_signal: 453,
  timeline_pull: 544, timeline_read: 1081, timeline_tasks: 2880, timeline_tree: 618, update_goal: 984,
  vault_feed: 3366, vault_http: 3141, vault_list: 483, vault_s3: 578, workspace_device: 1199,
  workspace_sources: 497, write: 854,
}

// ── A fake native tool registry: a global layer, per-scope `restrict({allow})` views, and
// a `leak` mode that shrinks the global layer instead (an engine without the caller-context
// shadow) so the guard can be proven. `own` names are registered in the agent's OWN layer, like
// `subagent` on the 0.2.2 engine: visible to the agent, exempt from any restriction, and NOT
// restrictable — `restrict` refuses a filter that names them, with the engine's own wording.
// Two engines: up to 0.2.3-alpha.2 the view is `schemas(scope)` and the refusal says « unknown global »; from 0.2.3-alpha.3
// the view is `getAll(scope)` (no `schemas` at all) and the refusal says « unknown inherited ».
const makeRegistry = (names, { own = [], alpha3 = false } = {}) => {
  const global = new Map(names.map((name) => [name, { name, description: 'fake ' + name, parameters: { type: 'object', properties: {} } }]))
  const ownDefinitions = own.map((name) => ({ name, description: 'fake ' + name, parameters: { type: 'object', properties: {} } }))
  const scoped = new Map()
  const layers = new Map()
  const state = { global, scoped, leak: false, calls: [] }
  const word = alpha3 === true ? 'inherited' : 'global'
  state.facadeFor = (agent) => ({
    [alpha3 === true ? 'getAll' : 'schemas']: (scope) => {
      if (scope === undefined) return [...global.values()]
      const allow = scoped.get(scope)
      const inherited = allow === undefined ? [...global.values()] : [...allow].map((name) => global.get(name)).filter((d) => d !== undefined)
      return inherited.concat(ownDefinitions)
    },
    restrict: (filter) => {
      state.calls.push(filter)
      if (filter === null || typeof filter !== 'object' || Array.isArray(filter.allow) === false) throw new Error('tools.restrict(): allow required')
      const unknown = filter.allow.filter((name) => global.has(name) === false)
      if (unknown.length > 0) throw new Error('tools.restrict() names unknown ' + word + ' tool' + (unknown.length > 1 ? 's' : '') + ' ' + unknown.map((n) => '"' + n + '"').join(', ') + '; known ' + word + ' tools: ' + [...global.keys()].sort().join(', '))
      if (state.leak === true) {
        const removed = []
        for (const name of [...global.keys()]) if (filter.allow.indexOf(name) < 0) { removed.push([name, global.get(name)]); global.delete(name) }
        return () => { for (const [name, definition] of removed) global.set(name, definition) }
      }
      // Keep one layer per restrict() call, like the native runtime: an old disposer
      // removes only its own layer and never the replacement installed after it.
      const own = layers.get(agent) ?? new Set()
      layers.set(agent, own)
      own.add(filter.allow)
      const update = () => {
        if (own.size === 0) { layers.delete(agent); scoped.delete(agent); return }
        scoped.set(agent, new Set([...global.keys()].filter((name) => [...own].every((allow) => allow.includes(name)))))
      }
      update()
      return () => { own.delete(filter.allow); update() }
    },
  })
  return state
}

const makeHost = () => {
  const handlers = new Map()
  return {
    handlers,
    ctx: { on: (event, handler) => { handlers.set(event, handler) } },
    emit: (event, payload) => {
      const handler = handlers.get(event)
      if (handler === undefined) return undefined
      return handler(payload)
    },
  }
}

const userMsg = (text) => ({ content: [{ type: 'text', text }], source: { kind: 'user' } })

const makeAgent = ({ id, cwd, requestHeader, registry }) => {
  const sections = []
  const prompt = { section: (section) => { sections.push(section); return () => {} } }
  const agent = { id, session: { cwd, header: cwd === undefined ? undefined : { cwd }, requestHeader }, ctx: undefined }
  agent.ctx = {
    get: (name) => {
      if (name === 'tools') return registry === undefined ? undefined : registry.facadeFor(agent)
      if (name === 'systemPrompt') return prompt
      return undefined
    },
  }
  return { agent, sections }
}

console.log('classification')
assert.equal(PROFILE_NAMES.join(','), 'code,office,automation,lean,full')
assert.equal(PROFILE_TOOLS.full, undefined, 'full is the fallback, not a tool set')
assert.equal(PROFILE_TOOLS.lean, LEAN_TOOLS, 'lean is the complete minimal allowlist')
assert.equal(profileFor({ cwd: join(here, '..', '..'), text: 'fix the failing test and commit the patch' }), 'code', 'auto classification never picks lean')
assert.equal(profileFor({ cwd: '/tmp', text: '' }), 'full', 'nothing to go on: full')
assert.equal(profileFor({ cwd: join(here, '..', '..') }), 'code', 'a code checkout (package.json + .git) is a coding workspace')
assert.equal(looksLikeCodeWorkspace(here), true)
assert.equal(looksLikeCodeWorkspace('/tmp/nope'), false)
assert.equal(profileFor({ cwd: '/tmp', text: 'fix the failing test and commit the patch' }), 'code')
assert.equal(profileFor({ cwd: '/tmp', text: 'write a report on the supplier contract as a spreadsheet' }), 'office')
assert.equal(profileFor({ cwd: '/tmp', text: 'schedule a cron automation that collects prospects every day' }), 'automation')
assert.equal(profileFor({ cwd: '/tmp', text: 'what is the weather' }), 'full', 'an unclear task stays on the full surface')
assert.equal(profileFor({ cwd: join(here, '..', '..'), text: 'write a report as a spreadsheet' }), 'office', 'two office signals beat the code checkout')
assert.equal(profileFor({ cwd: '/tmp', text: 'schedule the automation' }), 'automation')
for (const text of ['écris la facture du contrat', 'fix the failing test and commit the patch']) assert.equal(profileFor({ cwd: '/h/.dsh/kybernos/kybernos-db/apps', text }), 'full', 'the kept chat of an app has every tool, whatever its first message')
for (const n of ['skill_propose', 'skill_find', 'skill_install', 'skill_change']) assert.ok(PROFILE_TOOLS.office.includes(n), n + ' goes with the Skills section of the prompt')
// The person's language comes from the data file next to the module (task-keywords.json): a French task is classified too.
assert.equal(profileFor({ cwd: '/tmp', text: 'écris le compte rendu de la réunion et la facture du contrat' }), 'office')
assert.equal(profileFor({ cwd: '/tmp', text: 'relance la collecte nocturne de prospection' }), 'automation')
// Recette 2026-12-22: keywords were found inside words (« ci » in « société », « api » in « rapide ») and ordinary French became a coding session.
for (const text of ['Merci d’ajouter ce contact et sa société, rapidement', 'Ajoute Nora Petit de la société Halles dans le CRM, c’est rapide', 'Add this contact to the CRM: a special customer, rapid follow-up', 'Crée une présentation de 3 diapos sur une boulangerie', 'Crée un tableau de bord de mes devis']) {
  for (const cwd of ['/tmp', join(here, '..', '..')]) assert.equal(profileFor({ cwd, text }), 'office', text + ' in ' + cwd)
}
assert.equal(profileFor({ cwd: '/tmp', text: 'Merci, fais vite, c’est rapide et facile' }), 'full', 'a piece of a word is not a keyword')
assert.equal(profileFor({ cwd: '/tmp', text: 'Crée une automatisation : chaque lundi à 9 h, résume mes ventes' }), 'automation')
assert.equal(profileFor({ cwd: '/tmp', text: 'fix the bugs and run the tests' }), 'code', 'a plural counts')
for (const profile of ['office', 'automation']) for (const tool of ['crm_upsert_contact', 'db_create', 'records_create', 'make_widget', 'kybernos_dashboard', 'creer_slides', 'create_deck', 'automation_save']) assert.ok(PROFILE_TOOLS[profile].includes(tool), profile + ' keeps ' + tool)
// A migration from a spreadsheet or HubSpot starts on the office tools, even when the chat was opened in a checkout; code work on the same names stays code.
for (const cwd of ['/tmp', join(here, '..', '..')]) {
  for (const text of ['Move my HubSpot into Kybernos', 'I track my customers in Excel']) assert.equal(profileFor({ cwd, text }), 'office', text)
  assert.equal(profileFor({ cwd, text: 'fix the HubSpot api bug' }), 'code')
}
for (const tool of ['skill', 'ask_user_question', 'connections_execute', 'records_create', 'records_import']) assert.ok(CORE_TOOLS.concat(PROFILE_TOOLS.office).includes(tool), 'a migration needs ' + tool)
for (const tool of ['import_source', 'import_links_plan']) {
  assert.ok(filterFor('office', [...LIVE_TOOL_UNIVERSE, tool]).allow.includes(tool))
  assert.ok(!filterFor('automation', [...LIVE_TOOL_UNIVERSE, tool]).allow.includes(tool))
}
assert.equal(profileFor({}), 'full', 'an empty input never fails')
assert.equal(profileFor(undefined), 'full')
ok('code/office/automation from the task, code from the workspace, full when uncertain')

console.log('filter')
{
  const code = filterFor('code', LIVE_TOOL_UNIVERSE)
  assert.ok(code !== null)
  assert.ok(!code.allow.includes('vault_enterprise_trial'))
  assert.ok(filterFor('code', [...LIVE_TOOL_UNIVERSE, 'vault_enterprise_trial']).allow.includes('vault_enterprise_trial'))
  const vault = ['vault_list', 'vault_http', 'vault_s3', 'vault_feed']
  const withVault = [...LIVE_TOOL_UNIVERSE, ...vault, 'maquette_comment_reply', 'phone_open', 'phone_calendar', 'connections_list', 'connections_search_tools', 'connections_execute', 'hubspot_record', 'hubspot_apply', 'show_business_view', 'make_widget', 'make_app', 'cua', 'computer_do', 'computer_exec', 'computer_write', 'computer_read', 'computer_list', 'computer_stop', 'android_status', 'android_install', 'android_app', 'android_screen', 'android_interact', 'android_logs', 'android_shell', 'vault_run', 'vault_signin', 'vault_owner_signin', 'vault_pay_prepare', 'vault_pay', 'vault_unknown']
  const mounted = filterFor('code', [...withVault, 'workspace_sources', 'workspace_device'])
  for (const core of CORE_TOOLS) assert.ok(mounted.allow.includes(core), 'core tool kept: ' + core)
  // A comment left on a page can reach a coding chat: its answer tool stays (live check 2026-12-18).
  assert.ok(mounted.allow.includes('maquette_comment_reply'), 'the comment answer tool is kept in a code session')
  for (const profile of ['code', 'office', 'automation']) {
    const allowed = (names) => filterFor(profile, names).allow.filter(name => name.startsWith('vault_'))
    assert.deepEqual(allowed(withVault), vault, profile + ' keeps only the masked Vault API tools (list, one request, S3 configuration, a live feed)')
    assert.deepEqual(allowed(LIVE_TOOL_UNIVERSE), [], profile + ' never injects an absent Vault')
    assert.deepEqual(allowed([...LIVE_TOOL_UNIVERSE, 'vault_list']), ['vault_list'], profile + ' respects partial registration')
  }
  assert.equal(filterFor('full', withVault), null, 'full visibility remains unchanged')
  assert.equal(mounted.allow.length, code.allow.length + 31, 'only the 29 optional tools and two scoped workspace tools are added when mounted')
  for (const profile of ['code', 'office', 'automation']) assert.ok(filterFor(profile, withVault).allow.includes('cua') && !filterFor(profile, LIVE_TOOL_UNIVERSE).allow.includes('cua'), profile + ' keeps Computer use when it is on, and only then')
  assert.ok(!filterFor('lean', withVault).allow.includes('cua'), 'lean never keeps Computer use')
  assert.ok(code.allow.indexOf('mcp__lsp__lsp_diagnostics') >= 0)
  assert.ok(code.allow.indexOf('memory_write') < 0, 'an office tool is hidden from a coding session')
  assert.ok(code.allow.indexOf('schedule_create') < 0)
  const discovery = 'list_subagent_models'
  for (const profile of ['code', 'office', 'automation', 'lean']) {
    assert.equal(filterFor(profile, [...LIVE_TOOL_UNIVERSE, discovery]).allow.includes(discovery), profile === 'code' || profile === 'lean')
  }
  const controls = ['get_goal', 'update_goal', 'create_goal']
  const withoutGoals = LIVE_TOOL_UNIVERSE.filter(name => !controls.includes(name))
  const baseCode = filterFor('code', withoutGoals).allow
  assert.ok(baseCode.length <= 34, 'keep the existing non-goal footprint')
  for (const available of [[], ['get_goal'], ['update_goal'], ['create_goal'], controls]) {
    const actual = filterFor('code', [...withoutGoals, ...available]).allow
    assert.deepEqual(new Set(actual), new Set([...baseCode, ...available]))
  }
  for (const profile of ['office', 'automation']) assert.ok(!filterFor(profile, LIVE_TOOL_UNIVERSE).allow.some(name => controls.includes(name)))
  ok('code keeps every mounted native Goal control, including create_goal; hidden names stay hidden')
  const steps = ['timeline_tree', 'timeline_tasks', 'timeline_read', 'timeline_pull']
  for (const available of [[], ['timeline_read'], steps]) {
    const names = [...LIVE_TOOL_UNIVERSE, 'timeline_reply', ...available]
    assert.deepEqual(new Set(filterFor('code', names).allow), new Set([...code.allow, ...available]))
    for (const profile of ['office', 'automation']) assert.deepEqual(filterFor(profile, names), filterFor(profile, LIVE_TOOL_UNIVERSE))
  }
  ok('only mounted Timeline planning tools enter code; discussion and other profiles stay unchanged')
  const office = filterFor('office', LIVE_TOOL_UNIVERSE)
  assert.ok(office.allow.indexOf('memory_write') >= 0)
  assert.ok(office.allow.indexOf('kaby_knowledge') >= 0)
  assert.ok(office.allow.indexOf('mcp__lsp__lsp_diagnostics') < 0)
  const automation = filterFor('automation', LIVE_TOOL_UNIVERSE)
  assert.ok(automation.allow.indexOf('schedule_create') >= 0)
  assert.ok(automation.allow.indexOf('automation_suggest') >= 0)
  // the lessons index points the model at lesson_read, and the daily core automation calls memory_tidy: both must survive a profile
  for (const p of ['office', 'automation']) {
    const f = filterFor(p, [...LIVE_TOOL_UNIVERSE, 'lesson_read', 'memory_tidy'])
    assert.ok(f.allow.indexOf('lesson_read') >= 0 && f.allow.indexOf('memory_tidy') >= 0, p + ' keeps lesson_read and memory_tidy')
  }
  // The mailbox and the CRM: their prompt sections are always there, so an office or automation session keeps their tools (recette 2026-12-07)
  for (const p of ['office', 'automation']) {
    const f = filterFor(p, [...LIVE_TOOL_UNIVERSE, 'kaby_assets_list_events', 'kaby_assets_reply_email', 'crm_list_contacts'])
    for (const t of ['kaby_assets_list_events', 'kaby_assets_reply_email', 'crm_list_contacts']) assert.ok(f.allow.indexOf(t) >= 0, p + ' keeps ' + t)
  }
  assert.ok(filterFor('code', [...LIVE_TOOL_UNIVERSE, 'kaby_assets_list_events']).allow.indexOf('kaby_assets_list_events') < 0, 'a coding session does not see the mailbox')
  assert.equal(filterFor('full', LIVE_TOOL_UNIVERSE), null, 'full means no filter')
  assert.equal(filterFor('nonsense', LIVE_TOOL_UNIVERSE), null)
  // A deployment missing almost every tool: the filter would keep too little, so no
  // restriction at all (a task must never lose its shell to an economy rule).
  assert.equal(filterFor('code', ['read', 'bash']), null)
  // Unknown names in the wanted list are dropped, never passed to restrict (it throws).
  const partial = filterFor('code', ['read', 'write', 'edit', 'glob', 'grep', 'bash', 'job_list', 'todo_write', 'ask_user_question', 'present', 'skill', 'working_directory', 'subagent'])
  assert.ok(partial !== null)
  assert.deepEqual(partial.allow, ['read', 'write', 'edit', 'glob', 'grep', 'bash', 'job_list', 'todo_write', 'ask_user_question', 'present', 'skill', 'working_directory', 'subagent'])
  // The engine's refusal of a name it does not treat as global is machine-readable: the names come back quoted.
  assert.deepEqual(unknownGlobalNames(new Error('tools.restrict() names unknown global tool "subagent"; known global tools: bash, read')), ['subagent'])
  assert.deepEqual(unknownGlobalNames(new Error('tools.restrict() names unknown global tools "subagent", "x y"; known global tools: bash')), ['subagent', 'x y'])
  assert.deepEqual(unknownGlobalNames(new Error('scope-local name in filter')), [])
  assert.deepEqual(unknownGlobalNames(new Error('tools.restrict() names unknown inherited tools "subagent", "x y"; known inherited tools: bash')), ['subagent', 'x y'], 'the 0.2.3-alpha.3 wording')
  assert.deepEqual(unknownGlobalNames(undefined), [])
  assert.deepEqual(withoutNames({ allow: ['a', 'b', 'c', 'd', 'e', 'f'] }, ['a', 'zz']), { allow: ['b', 'c', 'd', 'e', 'f'] })
  assert.equal(withoutNames({ allow: ['a', 'b', 'c', 'd', 'e', 'f'] }, ['a', 'b']), null, 'a narrowed filter that keeps too little is no filter')
  assert.equal(profileNote('full'), '')
  assert.match(profileNote('code'), /tool profile chosen at session start/)
  ok('intersection with visible tools, core kept, other-task tools hidden, full/short-universe fallback')
}

console.log('lean profile (opt-in)')
{
  const lean = filterFor('lean', LIVE_TOOL_UNIVERSE)
  const code = filterFor('code', LIVE_TOOL_UNIVERSE)
  assert.ok(lean !== null && code !== null)
  const essentials = [
    'read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'bash',
    'job_list', 'job_output', 'job_kill', 'ask_user_question', 'present', 'skill',
    'subagent', 'send_message', 'list_agents', 'working_directory',
    'terminal_open', 'terminal_read', 'terminal_send', 'terminal_signal', 'terminal_close',
    'web_search', 'web_fetch', 'session_search', 'subagent_fork',
  ]
  for (const name of essentials) assert.ok(lean.allow.includes(name), 'lean keeps ' + name)
  assert.ok(lean.allow.length < code.allow.length, 'lean keeps fewer tools than code')
  assert.deepEqual(lean.allow.filter((name) => !code.allow.includes(name)), [], 'lean is a subset of code on the live universe')
  assert.ok(!lean.allow.includes('todo_write') && !lean.allow.includes('read_image'), 'lean drops todo_write and read_image')
  for (const name of ['mcp__lsp__lsp_diagnostics', 'mcp__lsp__lsp_hover', 'mcp__lsp__lsp_symbols']) assert.ok(!lean.allow.includes(name), 'lean loads LSP tools on demand only')

  const timeline = ['timeline_tree', 'timeline_tasks', 'timeline_read', 'timeline_pull']
  const leanUniverse = [...new Set([
    ...LIVE_TOOL_UNIVERSE, ...timeline, 'timeline_reply',
    'cua', 'computer_do', 'computer_exec', 'computer_write', 'computer_read', 'computer_list', 'computer_stop',
    'vault_list', 'vault_http', 'vault_s3', 'vault_feed', 'vault_enterprise_trial',
    'hubspot_record', 'hubspot_apply', 'show_business_view', 'make_widget', 'make_app', 'maquette_comment_reply',
    'phone_open', 'phone_calendar', 'connections_list', 'connections_search_tools', 'connections_execute',
    'workspace_sources', 'workspace_device', 'android_status', 'android_install', 'android_app', 'android_screen',
    'android_interact', 'android_logs', 'android_shell',
    'memory_search', 'memory_write', 'schedule_create', 'db_list', 'records_create', 'kaby_knowledge', 'crm_list_contacts',
    'mcp__cua-driver-mcp__click', 'mcp__cua-driver-mcp__get_window_state', 'mcp__playwright-mcp__browser_navigate',
  ])]
  const widened = filterFor('lean', leanUniverse)
  for (const name of widened.allow) assert.ok(LEAN_TOOLS.includes(name), 'lean keeps only allowlisted tools: ' + name)
  for (const name of ['get_goal', 'update_goal', 'create_goal', ...timeline]) assert.ok(widened.allow.includes(name), 'lean keeps planning control ' + name)
  assert.ok(!widened.allow.includes('timeline_reply'), 'lean hides timeline discussion replies')
  for (const name of [
    'cua', 'computer_exec', 'vault_http', 'hubspot_record', 'show_business_view', 'make_widget', 'make_app',
    'phone_open', 'connections_execute', 'workspace_device', 'android_shell',
    'mcp__cua-driver-mcp__click', 'mcp__playwright-mcp__browser_navigate', 'read_image', 'todo_write', 'memory_search',
  ]) assert.ok(!widened.allow.includes(name), 'lean excludes ' + name)
  // A named automation tool stays; computer-use screen tools never enter lean, even with the guard on.
  const namedLean = filterFor('lean', [...leanUniverse, 'memory_tidy', 'mcp__cua-driver-mcp__get_desktop_state'], ['memory_tidy', 'mcp__cua-driver-mcp__get_desktop_state'], null, [])
  assert.ok(namedLean.allow.includes('memory_tidy') && !namedLean.allow.includes('mcp__cua-driver-mcp__get_desktop_state'))

  // Unknown names are ignored; too small a surface falls back to full.
  assert.deepEqual(filterFor('lean', ['read', 'write', 'edit', 'glob', 'bash', 'mcp__lsp__load_tools', 'cua']).allow, ['read', 'write', 'edit', 'glob', 'bash', 'mcp__lsp__load_tools'])
  assert.equal(filterFor('lean', ['read', 'write', 'edit', 'bash']), null, 'below MIN_ALLOWED falls back to full')
  // Worker policy composes in the same pass on lean: explicit allow works, deny always wins.
  const composed = filterFor('lean', LIVE_TOOL_UNIVERSE, [], { allow: ['codex', 'claude-code', 'memory_write', 'plugin_manager'], deny: ['claude-code'] })
  assert.ok(composed.allow.includes('subagent_codex'))
  assert.ok(!composed.allow.includes('subagent_claude_code'))
  assert.ok(!composed.allow.includes('memory_write') && !composed.allow.includes('plugin_manager'))
  const denied = filterFor('lean', [...LIVE_TOOL_UNIVERSE, 'subagent_codex'], [], { deny: ['codex'] })
  assert.ok(!denied.allow.includes('subagent_codex'))
  assert.equal(filterFor('full', LIVE_TOOL_UNIVERSE), null, 'full stays unchanged')
  assert.equal(profileNote('full'), '')
  assert.match(profileNote('lean'), /^\[KYBERNOS TOOL PROFILE\] This session runs the "lean" tool profile chosen at session start:/)
  assert.equal(profileNote('lean'), profileNote('lean'), 'the lean note is stable')
  ok('lean keeps only essentials and planning, excludes heavy optional families, composes workers and falls back safely')
}

console.log('mount')
{
  // A code workspace is decided at agent creation, BEFORE the first step: the restriction is
  // in place for the very first assembly (no first-request window on the full surface).
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  const mounted = mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
  assert.equal(mounted.mode, 'auto')
  const { agent, sections } = makeAgent({ id: 'a1', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.ok(registry.scoped.has(agent), 'the restriction is installed at session start')
  const allow = [...registry.scoped.get(agent)]
  assert.ok(allow.indexOf('bash') >= 0)
  assert.ok(allow.indexOf('memory_write') < 0)
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'kybernos:tool-profile')
  assert.equal(sections[0].text(), profileNote('code'), 'the note is byte-identical on every assembly')
  // no re-decision on later turns (no mid-session tool churn)
  host.emit('agent/inbox/claimed', { agent, message: userMsg('now write a report as a spreadsheet'), turn: 1 })
  assert.equal(registry.calls.length, 1, 'the profile is decided once')
  ok('code workspace: one restriction at creation, one stable note, no later change')
}
{
  // A workspace that does not say what the session is: the first human message decides, in
  // the same synchronous tick (before the first assembly), and never changes afterwards.
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  const { agent, sections } = makeAgent({ id: 'a2', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.equal(registry.scoped.has(agent), false, 'an unclear workspace waits for the task')
  host.emit('agent/inbox/claimed', { agent, message: userMsg('write a report on the supplier contract as a spreadsheet'), turn: 1 })
  assert.ok(registry.scoped.has(agent))
  assert.ok([...registry.scoped.get(agent)].indexOf('memory_write') >= 0, 'office profile chosen from the first message')
  assert.equal(sections.length, 1)
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test'), turn: 2 })
  assert.equal(registry.calls.length, 1, 'the profile is decided once')
  ok('unclear workspace: decided on the first human message, same tick, then fixed')
}
{
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  const mounted = mountToolProfiles(host.ctx, { env: { [TOOL_PROFILES_ENV]: 'office' }, exists: () => false })
  assert.equal(mounted.mode, 'office')
  const { agent } = makeAgent({ id: 'a3', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix a bug'), turn: 1 })
  assert.ok([...registry.scoped.get(agent)].indexOf('memory_write') >= 0, 'the switch forces the profile')
  ok('KYBERNOS_TOOL_PROFILES forces a profile')
}
{
  const host = makeHost()
  const registry = makeRegistry([...LIVE_TOOL_UNIVERSE, 'cua', 'vault_list', 'make_widget'])
  const mounted = mountToolProfiles(host.ctx, { env: { [TOOL_PROFILES_ENV]: 'lean' }, exists: () => false })
  assert.equal(mounted.mode, 'lean')
  const { agent, sections } = makeAgent({ id: 'lean1', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.ok(registry.scoped.has(agent), 'lean applies at creation')
  const allow = [...registry.scoped.get(agent)]
  assert.ok(allow.includes('bash') && allow.includes('read') && allow.includes('apply_patch'))
  assert.ok(!allow.includes('cua') && !allow.includes('vault_list') && !allow.includes('make_widget'))
  for (const name of allow) assert.ok(LEAN_TOOLS.includes(name), 'lean mount keeps only allowlisted tools: ' + name)
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'kybernos:tool-profile')
  assert.equal(sections[0].text(), profileNote('lean'))
  const stable = sections[0].text()
  host.emit('agent/inbox/claimed', { agent, message: userMsg('write a report on the supplier contract as a spreadsheet'), turn: 1 })
  assert.equal(registry.calls.length, 1, 'lean is decided once')
  assert.deepEqual([...registry.scoped.get(agent)], allow)
  assert.equal(sections.length, 1, 'the lean note is added once')
  assert.equal(sections[0].text(), stable, 'the lean note stays byte-identical')
  ok('KYBERNOS_TOOL_PROFILES=lean applies the minimal profile, one stable note, no mid-session widening')
}
{
  const host = makeHost()
  const registry = makeRegistry([...LIVE_TOOL_UNIVERSE, 'subagent_codex', 'subagent_claude_code'])
  mountToolProfiles(host.ctx, {
    env: { [TOOL_PROFILES_ENV]: 'lean' },
    exists: () => false,
    workerPolicyFor: () => ({ allow: ['codex'], deny: ['claude-code'] }),
  })
  const { agent } = makeAgent({ id: 'lean2', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  const seen = [...registry.scoped.get(agent)]
  assert.equal(registry.calls.length, 1, 'lean + workers compose in one restrict pass')
  assert.ok(seen.includes('subagent_codex') && seen.includes('bash'))
  assert.ok(!seen.includes('subagent_claude_code') && !seen.includes('memory_write'))
  ok('lean + worker policy: enabled worker enters, denied worker stays out')
}
{
  const names = [...new Set([...LIVE_TOOL_UNIVERSE, 'cua', 'vault_list', 'make_widget', 'subagent_codex'])]
  const registry = makeRegistry(names, { alpha3: true })
  const host = makeHost()
  const { profiles } = mountToolProfiles(host.ctx, { env: {}, exists: () => false, workerPolicyFor: () => ({ deny: ['codex'] }) })
  const saved = filterFor('lean', names, [], { allow: ['codex'] }).allow.filter((name) => name !== 'subagent_codex')
  const requestHeader = () => ({ tools: [...saved, 'subagent_codex'].map((name) => ({ name })) })
  const { agent, sections } = makeAgent({ id: 'lean-resume', registry, requestHeader })
  agent.session.surface = { nodes: [1, 10], systemNodes: [{ seq: 1 }] }
  const section = { name: 'kybernos:tool-profile', state: 'active', order: 9600, contentIndex: 0 }
  agent.session.readEvents = async () => [{ type: 'system/message', data: { message: {
    source: { kind: 'system-prompt', sections: [section] },
    content: [{ type: 'text', text: profileNote('lean') }],
  } } }]
  await host.emit('agent/created', { agent, source: 'resume' })
  assert.equal(profiles.get('lean-resume'), 'lean', 'saved lean note is recognized on resume')
  assert.deepEqual(registry.scoped.get(agent), new Set(saved), 'resume restores lean and drops the denied worker')
  assert.equal(registry.calls.length, 1)
  assert.equal(sections.length, 1)
  assert.equal(sections[0].text(), profileNote('lean'))
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test'), turn: 1 })
  assert.equal(registry.calls.length, 1, 'no widening after resume')
  assert.deepEqual(registry.scoped.get(agent), new Set(saved))
  ok('lean resume: saved profile recognized, denied worker stays out, no later widening')
}
{
  const host = makeHost()
  const registry = makeRegistry([...LIVE_TOOL_UNIVERSE, 'memory_search', 'lesson_search', 'lesson_write'])
  mountToolProfiles(host.ctx, { env: { [TOOL_PROFILES_ENV]: 'lean' }, exists: () => false })
  const { agent } = makeAgent({ id: 'lean-cap', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  const base = [...registry.scoped.get(agent)]
  assert.ok(base.includes('get_goal') && base.includes('update_goal') && base.includes('create_goal'))
  host.emit('agent/inbox/claimed', { agent, message: userMsg('Désactive les outils Goal'), turn: 1 })
  assert.ok(!registry.scoped.get(agent).has('get_goal') && !registry.scoped.get(agent).has('create_goal'))
  host.emit('agent/inbox/claimed', { agent, message: userMsg('Active les outils Goal'), turn: 2 })
  assert.deepEqual([...registry.scoped.get(agent)], base, 'lean planning toggle restores its base')
  host.emit('agent/inbox/claimed', { agent, message: userMsg('Enable Memory Tools'), turn: 3 })
  assert.ok(registry.scoped.get(agent).has('memory_search') && registry.scoped.get(agent).has('lesson_search'))
  assert.ok(!registry.scoped.get(agent).has('cua'))
  host.emit('agent/inbox/claimed', { agent, message: userMsg('Disable Memory Tools'), turn: 4 })
  assert.deepEqual([...registry.scoped.get(agent)], base)
  ok('lean honors explicit planning and specialist opt-ins without automatic widening')
}
// The desktop of a cloud computer: shown in a restricted chat where the guard holds the screen, the checked tools only, and nowhere else (real computer, 2026-12-19).
for (const [env, want] of [[{ KYBERNOS_COMPUTER_GUARD: 'on' }, true], [{}, false]]) {
  const host = makeHost()
  const registry = makeRegistry([...LIVE_TOOL_UNIVERSE, 'mcp__cua-driver-mcp__click', 'mcp__cua-driver-mcp__get_window_state', 'mcp__cua-driver-mcp__run_script'])
  mountToolProfiles(host.ctx, { env, exists: () => false })
  const { agent } = makeAgent({ id: 'screen' + want, cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/inbox/claimed', { agent, message: userMsg('write the mail and save the draft'), turn: 1 })
  const seen = [...registry.scoped.get(agent)]
  assert.equal(seen.includes('mcp__cua-driver-mcp__click') && seen.includes('mcp__cua-driver-mcp__get_window_state'), want)
  assert.equal(seen.includes('mcp__cua-driver-mcp__run_script'), false, 'what the guard refuses is not shown')
}
ok('the screen of a cloud computer is there when its guard is on')
{
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  const mounted = mountToolProfiles(host.ctx, { env: { [TOOL_PROFILES_ENV]: 'full' }, exists: () => false })
  assert.equal(mounted.mode, 'off')
  assert.equal(host.handlers.has('agent/created'), false, 'no listener when disabled')
  ok('KYBERNOS_TOOL_PROFILES=full disables the profiler')
}
{
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  // Without an attributed profile, never reclassify an existing conversation.
  const { agent, sections } = makeAgent({ id: 'a4', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'resume' })
  assert.equal(registry.scoped.has(agent), false)
  const { agent: sent, sections: sentSections } = makeAgent({ id: 'a5', cwd: join(here, '..', '..'), requestHeader: () => ({ config: {}, tools: [] }), registry })
  host.emit('agent/created', { agent: sent, source: 'fresh' })
  assert.equal(registry.scoped.has(sent), false, 'a session that already sent a request is left alone')
  assert.equal(sections.length + sentSections.length, 0)
  ok('unattributed resumed and already-requesting sessions are left alone')
}
{
  const host = makeHost()
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  // No `tools` service at all (a bare composition): the profiler must not throw.
  const { agent } = makeAgent({ id: 'a6', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry: undefined })
  host.emit('agent/created', { agent, source: 'fresh' })
  ok('no tools service: the session keeps every tool, nothing throws')
}
{
  // 2026-11-02 regression (dsh-web.err.log): on the 0.2.2 engine `subagent` lives in the agent's own layer. It is in
  // CORE_TOOLS and visible to the agent, so it went into the allow list, and `tools.restrict()` refused the WHOLE filter
  // ("names unknown global tool subagent"): the `code` profile never applied. The profiler must drop the names the
  // engine calls unknown and ask again, and the own-layer tool stays visible (exempt from restriction).
  const host = makeHost()
  const universe = LIVE_TOOL_UNIVERSE.filter((name) => name !== 'subagent')
  const registry = makeRegistry(universe, { own: ['subagent'] })
  mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
  const { agent, sections } = makeAgent({ id: 'a10', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.ok(registry.scoped.has(agent), 'the profile applies although subagent is not restrictable')
  const allow = [...registry.scoped.get(agent)]
  assert.equal(allow.indexOf('subagent'), -1, 'the own-layer name is not passed to restrict')
  for (const name of ['web_search', 'web_fetch', 'read', 'write', 'edit', 'glob', 'grep', 'bash', 'skill', 'subagent_fork']) assert.ok(allow.indexOf(name) >= 0, 'kept: ' + name)
  assert.equal(allow.indexOf('memory_write'), -1, 'the other-task tools are hidden again')
  const seen = registry.facadeFor(agent).schemas(agent).map((d) => d.name)
  assert.ok(seen.indexOf('subagent') >= 0, 'subagent stays visible to the agent (own layer)')
  assert.equal(registry.calls.length, 2, 'refused once, accepted on the narrowed retry')
  assert.equal(sections.length, 1)
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test'), turn: 1 })
  assert.equal(registry.calls.length, 2, 'still decided once')
  ok('own-layer tool in the allow list: the filter is narrowed and re-sent, the profile applies')
}
{
  // A refusal that names nothing we can drop (or that keeps failing) still ends on the full surface.
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  const real = registry.facadeFor
  let attempts = 0
  registry.facadeFor = (agent) => ({ ...real(agent), restrict: () => { attempts += 1; throw new Error('tools.restrict() names unknown global tool "subagent"; known global tools: bash') } })
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  const { agent, sections } = makeAgent({ id: 'a11', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test'), turn: 1 })
  assert.equal(attempts, 2, 'one retry, no loop')
  assert.equal(sections.length, 0)
  ok('a refusal that survives the retry: full surface kept, no loop, no note')
}
{
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  const { agent, sections } = makeAgent({ id: 'a7', cwd: '/tmp', requestHeader: () => undefined, registry })
  const refused = { schemas: () => LIVE_TOOL_UNIVERSE.map((name) => ({ name })), restrict: () => { throw new Error('scope-local name in filter') } }
  agent.ctx.get = (name) => (name === 'tools' ? refused : undefined)
  host.emit('agent/created', { agent, source: 'fresh' })
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test'), turn: 1 })
  assert.equal(sections.length, 0, 'a refused filter adds no note either: the session is simply unrestricted')
  ok('a refused restriction is a safe fallback (full surface), never a boot failure')
}
{
  // An engine whose `ctx.get(service).restrict(...)` is NOT scoped would shrink EVERY
  // session: the guard must detect it, undo it, and keep the full surface.
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  registry.leak = true
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  const { agent, sections } = makeAgent({ id: 'a8', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test'), turn: 1 })
  assert.equal(registry.global.size, LIVE_TOOL_UNIVERSE.length, 'the global surface is kept whole')
  assert.equal(registry.scoped.has(agent), false)
  assert.equal(sections.length, 0)
  ok('global-leak guard: an unscoped restriction is undone, full surface kept')
}
{
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  mountToolProfiles(host.ctx, { env: {}, exists: () => false })
  const { agent } = makeAgent({ id: 'a9', cwd: '/tmp', requestHeader: () => undefined, registry })
  // Injected context and goal rounds must not decide the profile: only a human prompt does.
  host.emit('agent/inbox/claimed', { agent, message: { content: [{ type: 'image', data: 'x' }], source: { kind: 'user' } }, turn: 1 })
  assert.equal(registry.scoped.has(agent), false)
  assert.equal(claimedText({ content: [{ type: 'text', text: 'continue the goal' }], source: { kind: 'goal' } }), '')
  host.emit('agent/inbox/claimed', { agent, message: userMsg('fix the failing test and commit'), turn: 2 })
  assert.ok(registry.scoped.has(agent))
  ok('a message without human text does not decide the profile; the next human one does')
}

console.log('named tools (a shipped automation calls its one tool by name)')
{
  // The core automation "Tidy memory & lessons" runs a prompt that calls `memory_tidy`; the skill scout calls `skill_scout`.
  // Neither belongs to a profile, so without this a restricted run hid the one tool it exists for.
  const universe = LIVE_TOOL_UNIVERSE.concat([MEMORY_TIDY_TOOL])
  const prompt = memoryTidyPrompt()
  assert.deepEqual(NAMED_TOOLS, ['memory_tidy', 'skill_scout'])
  assert.deepEqual(namedTools(prompt), ['memory_tidy'], 'the core prompt names its tool')
  assert.deepEqual(namedTools('Call the skill_scout tool once'), ['skill_scout'])
  assert.deepEqual(namedTools('memory_tidy_old or xmemory_tidy are other names'), [], 'a whole word only')
  assert.deepEqual([namedTools(''), namedTools(undefined), namedTools(7)], [[], [], []])
  // The office and automation profiles list memory_tidy themselves (a person may ask a chat to tidy the lessons); the code profile does not, and naming it is what keeps it there.
  assert.equal(filterFor('code', universe).allow.indexOf('memory_tidy'), -1, 'code: hidden when not named')
  for (const profile of ['code', 'office', 'automation', 'lean']) {
    assert.ok(filterFor(profile, universe, ['memory_tidy']).allow.indexOf('memory_tidy') >= 0, profile + ': kept when named')
  }
  assert.equal(filterFor('lean', universe).allow.indexOf('memory_tidy'), -1, 'lean: hidden when not named')
  for (const profile of ['office', 'automation']) assert.ok(filterFor(profile, universe).allow.indexOf('memory_tidy') >= 0, profile + ': in the profile itself')
  assert.equal(filterFor('code', LIVE_TOOL_UNIVERSE, ['memory_tidy']).allow.indexOf('memory_tidy'), -1, 'named but not registered: not passed to restrict (it throws)')
  assert.equal(filterFor('code', universe, ['memory_write', 'plugin_manager']).allow.indexOf('plugin_manager'), -1, 'only NAMED_TOOLS can be widened by a message')
  ok('a named tool is kept in every profile when visible, and only NAMED_TOOLS')
}
{
  // An unclear workspace: the run's first message (the core prompt) decides, and the tool it names stays.
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE.concat([MEMORY_TIDY_TOOL]))
  mountToolProfiles(host.ctx, { env: { [TOOL_PROFILES_ENV]: 'code' }, exists: () => false })
  const { agent } = makeAgent({ id: 'n1', cwd: '/tmp', requestHeader: () => undefined, registry })
  host.emit('agent/inbox/claimed', { agent, message: userMsg(memoryTidyPrompt()), turn: 1 })
  assert.ok(registry.scoped.has(agent))
  assert.ok([...registry.scoped.get(agent)].indexOf('memory_tidy') >= 0, 'the run keeps memory_tidy')
  assert.equal(registry.calls.length, 1)
  ok('restricted at the first message: the named tool is in the filter')
}
{
  // A code workspace is restricted at creation, before any message: the first message naming the tool widens it once.
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE.concat([MEMORY_TIDY_TOOL]))
  mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
  const { agent, sections } = makeAgent({ id: 'n2', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.equal([...registry.scoped.get(agent)].indexOf('memory_tidy'), -1, 'hidden at creation')
  host.emit('agent/inbox/claimed', { agent, message: userMsg(memoryTidyPrompt()), turn: 1 })
  const allow = [...registry.scoped.get(agent)]
  assert.ok(allow.indexOf('memory_tidy') >= 0, 'widened with the named tool')
  assert.ok(allow.indexOf('bash') >= 0 && allow.indexOf('memory_write') < 0, 'same profile otherwise')
  assert.equal(registry.calls.length, 2)
  assert.equal(sections.length, 1, 'the note is not added twice')
  host.emit('agent/inbox/claimed', { agent, message: userMsg('Call the skill_scout tool once'), turn: 2 })
  assert.equal(registry.calls.length, 2, 'widened once, never mid-session')
  ok('restricted at creation: the first message naming the tool widens the filter once')
}
{
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE.concat([MEMORY_TIDY_TOOL]))
  mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
  let sent = false
  const { agent } = makeAgent({ id: 'n3', cwd: join(here, '..', '..'), requestHeader: () => (sent === true ? { tools: [] } : undefined), registry })
  host.emit('agent/created', { agent, source: 'fresh' })
  sent = true
  host.emit('agent/inbox/claimed', { agent, message: userMsg(memoryTidyPrompt()), turn: 1 })
  assert.equal(registry.calls.length, 1, 'a session that already sent a request is not changed')
  assert.equal([...registry.scoped.get(agent)].indexOf('memory_tidy'), -1)
  ok('no implicit widening once a request was sent')
}

// Match the native registry: restrictions intersect and each disposer removes only its own layer.
{
  const browser = 'mcp__playwright-mcp__browser_navigate'
  const computer = 'cua_run_code'
  const host = makeHost()
  const registry = makeRegistry([...LIVE_TOOL_UNIVERSE, computer, browser + '__spoof', 'list_subagent_models'], { alpha3: true })
  const facade = registry.facadeFor
  const layers = new Map()
  let reject = false
  registry.facadeFor = (scope) => ({
    ...facade(scope),
    // The global root does not list tools inherited from the active agent preset.
    getAll: viewer => facade(scope).getAll(viewer).filter(tool => viewer !== undefined ||
      !['bash', 'create_goal', 'get_goal', 'update_goal'].includes(tool.name) && !tool.name.startsWith('timeline_')),
    restrict: ({ allow }) => {
      if (reject) throw Error('refused')
      const filters = layers.get(scope) ?? new Set()
      layers.set(scope, filters)
      const update = () => registry.scoped.set(scope, new Set([...registry.global.keys()].filter(n => [...filters].every(f => f.includes(n)))))
      filters.add(allow)
      update()
      return () => { filters.delete(allow); update() }
    },
  })
  mountToolProfiles(host.ctx, { env: { KYBERNOS_TOOL_PROFILES: 'code' } })
  let sent = false
  const open = id => {
    const { agent } = makeAgent({ id, registry, requestHeader: () => sent ? {} : undefined })
    host.emit('agent/created', { agent, source: 'fresh' })
    return agent
  }
  const agent = open('one'), other = open('two')
  const base = [...registry.scoped.get(agent)]
  assert.ok(base.includes('bash'))
  const send = (turn, text, message = userMsg(text)) => host.emit('agent/inbox/claimed', { agent, message, turn })
  send(1, 'fix a bug')
  sent = true
  registry.global.set(browser, { name: browser })
  send(1, 'Active Browser Use')
  send(2, 'Explain “Active Browser Use”')
  send(3, '', { ...userMsg('Active Browser Use'), source: { kind: 'runtime-context' } })
  send(4, 'Active Browser Use', userMsg('Active Browser Use\n' + ' '.repeat(4000) + 'not a command'))
  assert.deepEqual([...registry.scoped.get(agent)], base)
  reject = true
  send(5, 'Active Browser Use')
  assert.deepEqual([...registry.scoped.get(agent)], base)
  reject = false
  send(6, 'Active Browser Use')
  assert.deepEqual([...registry.scoped.get(agent)], [...base, browser])
  assert.deepEqual([...registry.scoped.get(other)], base)
  send(7, 'Enable Computer Use')
  assert.ok(registry.scoped.get(agent).has(computer))
  send(8, 'Désactive Browser Use')
  assert.equal(registry.scoped.get(agent).has(browser), false)
  assert.ok(registry.scoped.get(agent).has(computer))
  registry.global.delete(computer)
  send(9, 'Disable Computer Use')
  assert.deepEqual([...registry.scoped.get(agent)], base)
  send(10, 'Explain Enable Memory Tools')
  send(11, 'Enable Worker Tools')
  send(12, 'Enable Memory Tools', { ...userMsg('Enable Memory Tools'), source: { kind: 'runtime-context' } })
  assert.deepEqual([...registry.scoped.get(agent)], base)
  send(13, 'Enable Memory Tools')
  const tables = ['db_list', 'records_list', 'records_get', 'records_create', 'records_update']
  for (const name of tables) registry.global.set(name, { name })
  const memoryOnly = [...registry.scoped.get(agent)]
  send(13, '“Enable Tables Tools”')
  send(13, 'Enable Tables Tools\nEnable History Tools')
  send(13, '', { ...userMsg('Enable Tables Tools'), source: { kind: 'runtime-context' } })
  send(13, 'Enable Computer Use')
  send(13, 'Enable Goal Tools')
  send(12, 'Enable Tables Tools')
  assert.deepEqual([...registry.scoped.get(agent)], memoryOnly)
  send(13, 'Enable Tables Tools')
  assert.deepEqual([...registry.scoped.get(agent)], [...memoryOnly, ...tables])
  assert.deepEqual([...registry.scoped.get(other)], base)
  send(13, 'Désactive les outils tables')
  assert.deepEqual([...registry.scoped.get(agent)], memoryOnly)
  ok('separate specialist commands in one turn accumulate and revoke only the requested family')
  send(14, 'Enable History Tools')
  assert.ok(registry.scoped.get(agent).has('lesson_search'))
  assert.ok(registry.scoped.get(agent).has('session_event_read'))
  assert.ok(!registry.scoped.get(agent).has('plugin_manager'))
  assert.deepEqual([...registry.scoped.get(other)], base)
  send(15, 'Disable Memory Tools')
  send(16, 'Disable History Tools')
  send(17, 'Active les outils mémoire')
  assert.ok(registry.scoped.get(agent).has('lesson_search'))
  send(18, 'Désactive les outils mémoire')
  assert.deepEqual([...registry.scoped.get(agent)], base, 'history off preserves the built-in session_search')
  assert.equal(layers.get(agent).size, 1)
  ok('explicit capability changes are turn-bound, scoped, reversible and atomic')

  assert.ok(base.includes('create_goal'))
  assert.ok(registry.facadeFor(agent).getAll(agent).some(t => t.name === 'create_goal'))
  send(19, 'Désactive les outils Goal')
  assert.ok(!registry.scoped.get(agent).has('create_goal') && !registry.scoped.get(agent).has('get_goal') && !registry.scoped.get(agent).has('update_goal'))
  assert.deepEqual([...registry.scoped.get(other)], base)
  send(20, 'Active les outils Goal')
  assert.deepEqual([...registry.scoped.get(agent)], base)
  const timeline = ['timeline_tree', 'timeline_tasks', 'timeline_pull']
  for (const name of [...timeline, 'timeline_reply']) registry.global.set(name, { name })
  assert.ok(base.includes('list_subagent_models'))
  const old = base.filter(n => !n.endsWith('_goal') && !n.startsWith('timeline_') && n !== 'list_subagent_models')
  const { agent: legacy } = makeAgent({ id: 'legacy-code', registry, requestHeader: () => ({ tools: old.map(name => ({ name })) }) })
  legacy.session.surface = { nodes: [1], systemNodes: [{ seq: 1 }] }
  legacy.session.readEvents = async () => [{ type: 'system/message', data: { message: {
    source: { kind: 'system-prompt', sections: [{ name: 'kybernos:tool-profile', state: 'active', contentIndex: 0 }] },
    content: [{ type: 'text', text: profileNote('code').split(' In a root Code chat')[0] }],
  } } }]
  await host.emit('agent/created', { agent: legacy, source: 'resume' })
  const claim = (turn, text, kind = 'user') => host.emit('agent/inbox/claimed', { agent: legacy, turn, message: { ...userMsg(text), source: { kind } } })
  claim(1, 'Enable Goal Tools', 'runtime-context')
  claim(2, 'Explain Enable Timeline Tools')
  legacy.session.header = { delegationDepth: 1 }
  claim(3, 'Enable Goal Tools')
  legacy.session.header = {}
  assert.deepEqual(registry.scoped.get(legacy), new Set(old))
  claim(4, 'Active les outils Timeline')
  assert.deepEqual(registry.scoped.get(legacy), new Set([...old, ...timeline]))
  const release = registry.facadeFor(legacy).restrict({ allow: [...old, ...timeline, 'get_goal', 'update_goal'] })
  claim(5, 'Enable Goal Tools')
  assert.deepEqual(registry.scoped.get(legacy), new Set([...old, ...timeline, 'get_goal', 'update_goal']))
  claim(6, 'Disable Timeline Tools')
  claim(7, 'Disable Goal Tools')
  release()
  assert.deepEqual(registry.scoped.get(legacy), new Set(old))
  assert.deepEqual([...registry.scoped.get(other)], base)
  ok('Goal and Timeline opt-ins preserve native restrictions, legacy defaults and other chats')

  // The pending command can outlive its turn. A driver publishing an inherited
  // name during initialization must widen only the requesting agent's layer.
  registry.global.delete(browser)
  const live = new Map([[agent.id, agent], [other.id, other]])
  const browserUse = {}
  host.ctx.get = name => ({ browserUse, agents: { list: () => [...live.values()], get: id => live.get(id) } })[name]
  const preStep = turn => host.handlers.get('agent/pre-step')({ agent, turn, signal: new AbortController().signal }, () => {})
  send(21, 'Active Browser Use')
  await preStep(21)
  send(22, 'ordinary message')
  await preStep(22)
  browserUse.providerName = 'playwright-mcp'
  const driver = { fiber: { runtime: { name: 'experimental-browser-use-playwright-mcp' } }, effect: fn => fn() }
  host.handlers.get('internal/listener').call(driver, 'agent/created', async () => registry.global.set(browser, { name: browser }))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...registry.scoped.get(agent)], [...base, browser])
  assert.deepEqual([...registry.scoped.get(other)], base)
  send(23, 'Désactive Browser Use')
  assert.deepEqual([...registry.scoped.get(agent)], base)
  assert.equal(layers.get(agent).size, 1)
  ok('late inherited Playwright tools reconcile across turns without altering the control agent')
}

{
  // Reproduce a 52-tool profile on a 195-tool host without a personal log.
  const browser = 'mcp__playwright-mcp__browser_navigate'
  const base = [...new Set(['create_goal', 'get_goal', 'update_goal', 'timeline_tree', 'timeline_tasks', 'timeline_read', 'timeline_pull', ...CORE_TOOLS, ...PROFILE_TOOLS.code])].slice(0, 52)
  const names = [...new Set([...base, browser, 'plugin_manager', 'subagent_codex', 'skill_scout', 'records_list', 'lesson_read', 'cua_run_code', 'memory_search', 'create_goal'])]
  while (names.length < 195) names.push('extra_' + names.length)
  const registry = makeRegistry(names, { alpha3: true })
  const host = makeHost()
  const { profiles } = mountToolProfiles(host.ctx, { env: {}, exists: () => false, workerPolicyFor: () => ({ deny: ['codex'] }) })
  const section = { name: 'kybernos:tool-profile', state: 'active', order: 9600, contentIndex: 0 }
  const event = (sections, reset = false) => ({ type: 'system/message', data: { message: {
    source: { kind: 'system-prompt', sections, reset }, content: [{ type: 'text', text: profileNote('code') }],
  } } })
  const resume = async (id, prior, latest = event([]), signal) => {
    const requestHeader = () => ({ tools: prior.map(name => ({ name })) })
    const { agent, sections } = makeAgent({ id, registry, requestHeader })
    agent.session.surface = { nodes: [1, 200], systemNodes: [{ seq: 1 }, { seq: 200 }] }
    agent.session.readEvents = async (start, end) => {
      assert.equal(end, start + 1)
      return [start === 1 ? event([section]) : latest]
    }
    await host.emit('agent/created', { agent, source: 'resume', signal })
    return { agent, sections, kept: registry.scoped.get(agent) }
  }
  const restored = await resume('restored', base)
  assert.equal(profiles.get('restored'), 'code')
  assert.deepEqual(restored.kept, new Set(base))
  const beforeTimeline = base.filter(name => !name.startsWith('timeline_'))
  assert.deepEqual((await resume('before-timeline', beforeTimeline)).kept, new Set(beforeTimeline), 'no new Timeline controls on resume')
  const legacy = base.filter(name => name !== 'get_goal' && name !== 'update_goal' && name !== 'create_goal')
  assert.deepEqual((await resume('legacy', legacy)).kept, new Set(legacy), 'old profiles do not gain goal controls on resume')
  assert.equal(restored.sections.length, 1)
  assert.equal(registry.global.size, 195)
  const inflated = await resume('inflated', names)
  assert.deepEqual(inflated.kept, new Set(base), 'a full snapshot is not explicit widening')
  const expanded = [...base.filter(n => n !== 'cua' && n !== 'create_goal'), browser, 'records_list', 'skill_scout']
  const widened = await resume('widened', [...expanded, 'subagent_codex', 'unmounted_tool'])
  assert.deepEqual(widened.kept, new Set(expanded), 'restore explicit changes but not revoked workers or unmounted tools')
  const remembered = [...expanded, 'memory_search']
  for (const extra of [[], ['create_goal']]) {
    const resumed = await resume('after-goal-' + extra.length, [...remembered, ...extra])
    assert.deepEqual(resumed.kept, new Set([...remembered, ...extra]), 'a recorded Goal control is restored without resetting other opt-ins or re-enabling Computer Use')
  }
  ok('restoring a session that used create_goal keeps unrelated opt-ins and revocations')
  const incompatible = await resume('untrusted-extra', [...remembered, 'plugin_manager'])
  assert.ok(!incompatible.kept.has('cua') && !incompatible.kept.has('memory_search') && !incompatible.kept.has('plugin_manager'))
  ok('an incompatible header does not reinstate omitted desktop tools')
  for (const latest of [event([{ ...section, state: 'retired' }]), event([], true), event([{ ...section, name: 'other' }], true),
    { ...event([section]), type: 'user/message' }]) {
    assert.equal((await resume('unproven', base, latest)).kept, undefined)
  }
  assert.equal((await resume('cancelled', base, event([]), AbortSignal.abort())).kept, undefined)
  ok('synthetic restart: 195 → 52 tools; trusted attribution, explicit widening, worker revocations and cancellation')
}

console.log('Phase 0: worker policy single-pass composition, proven scopes and execution guard')
{
  // Pin current default worker visibility across task profiles (without explicit worker policy)
  for (const p of ['code', 'office', 'automation', 'lean']) {
    const f = filterFor(p, LIVE_TOOL_UNIVERSE)
    assert.equal(f.allow.indexOf('subagent_claude_code'), -1, p + ' hides subagent_claude_code by default')
    assert.equal(f.allow.indexOf('subagent_codex'), -1, p + ' hides subagent_codex by default')
  }
  assert.equal(filterFor('full', LIVE_TOOL_UNIVERSE), null, 'full keeps all visible worker tools when no revocation exists')
  assert.equal(WORKER_TOOL_PREFIX, 'subagent_')
  assert.equal(isWorkerTool('subagent_codex'), true)
  assert.equal(isWorkerTool('subagent_claude_code'), true)
  assert.equal(isWorkerTool('subagent'), false)
  assert.equal(isWorkerTool('subagent_fork'), false)
  assert.equal(normalizeWorkerTool('claude-code'), 'subagent_claude_code')
  assert.equal(normalizeWorkerTool('subagent_codex'), 'subagent_codex')
  assert.equal(normalizeWorkerTool('bash'), null)
  assert.equal(normalizeWorkerTool('subagent_fork'), null)

  // Single-pass composition: add enabled workers, drop revoked workers, never broaden non-worker tools
  const composed = filterFor('code', LIVE_TOOL_UNIVERSE, [], {
    allow: ['codex', 'claude-code', 'memory_write', 'plugin_manager'],
    deny: ['claude-code'],
  })
  assert.ok(composed.allow.indexOf('subagent_codex') >= 0, 'explicitly allowed worker enters the code allowlist')
  assert.equal(composed.allow.indexOf('subagent_claude_code'), -1, 'deny wins over allow in the same pass')
  assert.equal(composed.allow.indexOf('memory_write'), -1, 'workerPolicy can never widen non-worker tools')
  assert.equal(composed.allow.indexOf('plugin_manager'), -1, 'workerPolicy can never widen host admin tools')

  // Full profile with explicit worker revocation still produces a single-pass restriction
  const fullRevoked = filterFor('full', LIVE_TOOL_UNIVERSE, [], { deny: ['codex'] })
  assert.ok(fullRevoked !== null)
  assert.equal(fullRevoked.allow.indexOf('subagent_codex'), -1, 'revoked worker dropped from full profile')
  assert.ok(fullRevoked.allow.indexOf('subagent_claude_code') >= 0, 'unrelated worker kept in full profile')
  assert.ok(fullRevoked.allow.indexOf('memory_write') >= 0, 'non-worker tools untouched in full profile')
  assert.equal(filterFor('full', LIVE_TOOL_UNIVERSE, [], { deny: ['hermes'] }), null, 'revoking an absent worker does not restrict full')

  // Proven scope resolution: only durable preset + explicit automation tracker + default (never guesses team/role)
  const scopePreset = resolveProvenAgentScope({ id: 's1', session: { header: { agentPreset: 'standard' } } })
  assert.deepEqual(scopePreset, { scope: 'preset:standard', scopes: ['preset:standard', 'default'], presetId: 'standard', automationId: null })
  const scopeAuto = resolveProvenAgentScope(
    { id: 's2', session: { header: { agentPreset: 'standard' } } },
    { automationScope: () => 'nightly-audit' },
  )
  assert.deepEqual(scopeAuto, {
    scope: 'automation:nightly-audit',
    scopes: ['automation:nightly-audit', 'automation', 'preset:standard', 'default'],
    presetId: 'standard',
    automationId: 'nightly-audit',
  })
  const scopeDefault = resolveProvenAgentScope({ id: 's3', session: { header: {} } })
  assert.deepEqual(scopeDefault, { scope: 'default', scopes: ['default'], presetId: null, automationId: null })

  // Mount: single restrict() call composes profile + worker policy at creation
  const host = makeHost()
  const registry = makeRegistry(LIVE_TOOL_UNIVERSE)
  mountToolProfiles(host.ctx, {
    env: {},
    exists: (p) => existsSync(p),
    workerPolicyFor: (_agent, scopeInfo) => (scopeInfo.presetId === 'standard' ? { allow: ['codex'], deny: ['claude-code'] } : null),
  })
  const { agent } = makeAgent({ id: 'w1', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  agent.session.header.agentPreset = 'standard'
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.equal(registry.calls.length, 1, 'one single tools.restrict() pass')
  assert.ok(registry.scoped.get(agent).has('subagent_codex'), 'codex enabled in that single pass')
  assert.equal(registry.scoped.get(agent).has('subagent_claude_code'), false, 'claude-code absent in that single pass')

  // Mount: full profile + worker revocation restricts at creation without adding a task-profile note
  const hostFull = makeHost()
  const registryFull = makeRegistry(LIVE_TOOL_UNIVERSE)
  mountToolProfiles(hostFull.ctx, {
    env: {},
    exists: () => false,
    workerPolicyFor: () => ({ deny: ['claude-code'] }),
  })
  const { agent: fullAgent, sections: fullSections } = makeAgent({ id: 'w2', cwd: '/tmp', requestHeader: () => undefined, registry: registryFull })
  hostFull.emit('agent/created', { agent: fullAgent, source: 'fresh' })
  assert.equal(registryFull.calls.length, 1, 'full profile revocation applied in one pass at creation')
  assert.equal(registryFull.scoped.get(fullAgent).has('subagent_claude_code'), false)
  assert.equal(registryFull.scoped.get(fullAgent).has('subagent_codex'), true)
  assert.equal(fullSections.length, 0, 'no task-profile system prompt note on full sessions')

  // Execution-time guard (`tools/pre-execute`): blocks revoked worker in an already-open session without touching unrelated tools
  const guardHost = makeHost()
  let revoked = false
  const mountedGuard = mountWorkerExecutionGuard(guardHost.ctx, {
    workerPolicyFor: () => (revoked ? { deny: ['codex'] } : null),
  })
  assert.equal(mountedGuard, true)
  const hook = guardHost.handlers.get('tools/pre-execute')
  const openAgent = { id: 'open-1', session: { header: { agentPreset: 'standard' } } }
  const allowed = await hook({ name: 'subagent_codex', agent: openAgent }, async () => ({ kind: 'allow' }))
  assert.equal(allowed.kind, 'allow')
  revoked = true
  const denied = await hook({ name: 'subagent_codex', agent: openAgent }, async () => ({ kind: 'allow' }))
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /subagent_codex.*preset:standard/)
  const otherTool = await hook({ name: 'bash', agent: openAgent }, async () => ({ kind: 'allow' }))
  assert.equal(otherTool.kind, 'allow', 'unrelated tools pass through')
  const coreSubagent = await hook({ name: 'subagent', agent: openAgent }, async () => ({ kind: 'allow' }))
  assert.equal(coreSubagent.kind, 'allow', 'core in-process subagent is not treated as an external worker')
  ok('single-pass worker composition, proven scope resolution, and pre-execute revocation guard')

  // Phase 1: readHarnessWorkerPolicy reads $DSH_HOME/kybernos-workers/harness.json by proven scope priority
  const tmpDsh = mkdtempSync(join(tmpdir(), 'kb-tp-harness-'))
  try {
    assert.equal(readHarnessWorkerPolicy({ scopes: ['preset:standard', 'default'] }, tmpDsh), null, 'missing harness.json returns null')
    mkdirSync(join(tmpDsh, 'kybernos-workers'), { recursive: true })
    writeFileSync(join(tmpDsh, 'kybernos-workers', 'harness.json'), JSON.stringify({
      version: 1,
      policies: {
        default: { allow: ['codex'], deny: [] },
        'preset:standard': { allow: ['claude-code'], deny: ['hermes'] }
      }
    }), 'utf8')
    const stdPol = readHarnessWorkerPolicy({ scopes: ['preset:standard', 'default'] }, tmpDsh)
    assert.deepEqual(stdPol, { allow: ['claude-code'], deny: ['hermes'] }, 'preset scope overrides default')
    const defPol = readHarnessWorkerPolicy({ scopes: ['preset:other', 'default'] }, tmpDsh)
    assert.deepEqual(defPol, { allow: ['codex'], deny: [] }, 'falls back to default when preset has no entry')
    writeFileSync(join(tmpDsh, 'kybernos-workers', 'active-worker.json'), JSON.stringify({ driverId: 'claude-code' }))
    const autoScope = { scopes: ['automation:st-test', 'automation', 'preset:standard', 'default'] }
    assert.deepEqual(readHarnessWorkerPolicy(autoScope, tmpDsh), { allow: [], deny: ['hermes'] }, 'the active chat worker cannot add automation privileges')
    const policyPath = join(tmpDsh, 'kybernos-workers', 'harness.json')
    writeFileSync(policyPath, JSON.stringify({ policies: { default: { deny: ['codex'] }, 'preset:standard': { allow: ['codex'] }, automation: { deny: ['hermes'] } } }))
    assert.deepEqual(readHarnessWorkerPolicy(autoScope, tmpDsh), { allow: [], deny: ['hermes', 'codex'] }, 'a preset allow does not override a default automation denial')
    writeFileSync(policyPath, JSON.stringify({ policies: { automation: { deny: 'codex' } } }))
    assert.equal(readHarnessWorkerPolicy(autoScope, tmpDsh).unavailable, true, 'invalid deny entries do not mean unrestricted')
    ok('readHarnessWorkerPolicy resolves proven scopes from harness.json and degrades cleanly when missing')
  } finally {
    rmSync(tmpDsh, { recursive: true, force: true })
  }
}

console.log('measure')
{
  const before = LIVE_TOOL_UNIVERSE.length
  const code = filterFor('code', LIVE_TOOL_UNIVERSE)
  const office = filterFor('office', LIVE_TOOL_UNIVERSE)
  const automation = filterFor('automation', LIVE_TOOL_UNIVERSE)
  const lean = filterFor('lean', LIVE_TOOL_UNIVERSE)
  console.log('    full: ' + before + ' tools')
  console.log('    code: ' + code.allow.length + ' tools')
  console.log('    lean: ' + lean.allow.length + ' tools')
  console.log('    office: ' + office.allow.length + ' tools')
  console.log('    automation: ' + automation.allow.length + ' tools')
  assert.ok(code.allow.length <= 37 && code.allow.includes('get_goal') && code.allow.includes('update_goal') && code.allow.includes('create_goal'), '34 existing tools plus three goal controls')
  assert.ok(lean.allow.length < code.allow.length, 'lean keeps fewer tools than code')
  assert.ok(lean.allow.every((name) => code.allow.includes(name)), 'lean is a strict subset of code on the live universe')
  ok('measured on the real tool universe: lean ' + lean.allow.length + ', code ' + code.allow.length + ', full ' + before)
}

{
  // Schema-weight measurement on the real 59-tool header: lean drops the heavy optional families
  // (cua alone is 19,477 chars, make_widget 5,686, computer_* ~5.8k, vault_* ~7.6k, ...).
  const names = Object.keys(LIVE_HEADER_SCHEMA_CHARS)
  const total = Object.values(LIVE_HEADER_SCHEMA_CHARS).reduce((sum, n) => sum + n, 0)
  const charsOf = (allow) => allow.reduce((sum, name) => sum + (LIVE_HEADER_SCHEMA_CHARS[name] || 0), 0)
  const code = filterFor('code', names)
  const lean = filterFor('lean', names)
  const codeChars = charsOf(code.allow)
  const leanChars = charsOf(lean.allow)
  const reduction = Math.round((1 - leanChars / codeChars) * 1000) / 10
  console.log('    live header: code ' + code.allow.length + ' tools / ' + codeChars + ' schema chars; lean ' + lean.allow.length + ' tools / ' + leanChars + ' schema chars (-' + reduction + '%)')
  assert.equal(names.length, 59)
  assert.equal(code.allow.length, 58, 'code keeps 58 of the 59 live tools without a worker policy')
  assert.equal(lean.allow.length, 33, 'lean keeps 33 of the 59 live tools')
  assert.ok(lean.allow.length < code.allow.length, 'lean keeps fewer tools on the live header')
  assert.ok(leanChars < codeChars * 0.4, 'lean cuts over 60% of schema chars against code')
  assert.ok(total > 0)
  ok('measured on the real 59-tool header: -' + reduction + '% schema chars vs code')
}

{
  // DSH 0.2.3-alpha.3: `schemas()` is gone and the refusal changed. The profile still applies, keeps the new
  // `apply_patch` editor, drops the own-layer name on the retry, and the leak guard still counts the unscoped view.
  assert.ok(CORE_TOOLS.indexOf('apply_patch') >= 0 && CORE_TOOLS.indexOf('edit') >= 0, 'both file editors are core')
  const universe = LIVE_TOOL_UNIVERSE.filter((name) => name !== 'subagent')
  const host = makeHost()
  const registry = makeRegistry(universe, { own: ['subagent'], alpha3: true })
  mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
  const { agent, sections } = makeAgent({ id: 'b1', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  assert.equal(typeof registry.facadeFor(agent).schemas, 'undefined', 'the new engine has no schemas()')
  host.emit('agent/created', { agent, source: 'fresh' })
  assert.ok(registry.scoped.has(agent), 'the profile applies on the new registry')
  const allow = [...registry.scoped.get(agent)]
  for (const name of ['read', 'edit', 'apply_patch', 'bash', 'web_search']) assert.ok(allow.indexOf(name) >= 0, 'kept: ' + name)
  assert.equal(allow.indexOf('subagent'), -1, 'the own-layer name is not passed to restrict')
  assert.equal(allow.indexOf('memory_write'), -1, 'the other-task tools are hidden')
  assert.equal(registry.calls.length, 2, 'refused once, accepted on the narrowed retry')
  assert.equal(sections.length, 1)
  const leaky = makeHost()
  const shrinking = makeRegistry(universe, { alpha3: true })
  shrinking.leak = true
  mountToolProfiles(leaky.ctx, { env: {}, exists: () => false })
  const other = makeAgent({ id: 'b2', cwd: '/tmp', requestHeader: () => undefined, registry: shrinking })
  leaky.emit('agent/inbox/claimed', { agent: other.agent, message: userMsg('fix the failing test'), turn: 1 })
  assert.equal(other.sections.length, 0, 'a restriction that shrinks every session is undone')
  assert.equal(shrinking.global.size, universe.length, 'the global layer is whole again')
  ok('0.2.3-alpha.3 registry: profile applied with apply_patch, narrowed retry, unscoped leak still caught')
}

{
  // DSH 0.3.0-rc.1: SessionStartSource is 'startup' | 'resume' | 'clear' | 'compact' (never 'fresh').
  // Both 'startup' and 'clear' must restrict a fresh coding session (parent and subagent), while 'resume'
  // and 'compact' must leave existing sessions untouched. Subagent messaging tools stay in CORE_TOOLS.
  assert.ok(FRESH_START_SOURCES.has('fresh') && FRESH_START_SOURCES.has('startup') && FRESH_START_SOURCES.has('clear'))
  assert.equal(FRESH_START_SOURCES.has('resume'), false)
  assert.equal(FRESH_START_SOURCES.has('compact'), false)
  assert.ok(CORE_TOOLS.indexOf('send_message') >= 0 && CORE_TOOLS.indexOf('list_agents') >= 0, 'subagent messaging tools stay in core')
  const universe = LIVE_TOOL_UNIVERSE.filter((name) => name !== 'subagent')
  const host = makeHost()
  const registry = makeRegistry(universe, { own: ['subagent'], alpha3: true })
  mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
  for (const source of ['startup', 'clear']) {
    const { agent } = makeAgent({ id: 'rc1-' + source, cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
    host.emit('agent/created', { agent, source })
    assert.ok(registry.scoped.has(agent), '0.3.0-rc.1 source "' + source + '" applies the code profile')
    const allow = [...registry.scoped.get(agent)]
    assert.ok(allow.indexOf('send_message') >= 0 && allow.indexOf('list_agents') >= 0, source + ' keeps subagent messaging')
    assert.equal(allow.indexOf('memory_write'), -1, source + ' hides non-code tools')
  }
  for (const source of ['resume', 'compact']) {
    const { agent } = makeAgent({ id: 'rc1-' + source, cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
    host.emit('agent/created', { agent, source })
    assert.equal(registry.scoped.has(agent), false, '0.3.0-rc.1 source "' + source + '" leaves existing session untouched')
  }
  // A blank draft session pre-created by the Web UI and opened via `resume` (zero requests, empty surface.nodes) MUST restrict.
  const blankDraft = makeAgent({ id: 'rc1-blank-resume', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  blankDraft.agent.session.surface = { nodes: [] }
  host.emit('agent/created', { agent: blankDraft.agent, source: 'resume' })
  assert.ok(registry.scoped.has(blankDraft.agent), 'blank resumed draft (0 requests, empty surface) applies the code profile')
  // A resumed session with existing surface nodes stays untouched even if requestHeader is absent.
  const nonEmptyResume = makeAgent({ id: 'rc1-nonempty-resume', cwd: join(here, '..', '..'), requestHeader: () => undefined, registry })
  nonEmptyResume.agent.session.surface = { nodes: [1, 2] }
  host.emit('agent/created', { agent: nonEmptyResume.agent, source: 'resume' })
  assert.equal(registry.scoped.has(nonEmptyResume.agent), false, 'non-empty resumed session stays untouched')
  ok('0.3.0-rc.1 SessionStartSource: startup/clear and blank resumed drafts restrict; non-empty resume/compact untouched')
}

{
  // agentHasTool: hides prompt blocks when a tool is hidden by a profile, fails open for PTC or unreadable context.
  assert.equal(agentHasTool(undefined, 'crm_list_contacts'), true, 'no agent: fail-open')
  assert.equal(agentHasTool({ ctx: { get: () => undefined } }, 'crm_list_contacts'), true, 'no tools service: fail-open')
  const nativeAgent = {
    ctx: { get: () => ({ get: (name) => (name === 'bash' ? { name } : undefined) }) },
  }
  assert.equal(agentHasTool(nativeAgent, 'bash'), true)
  assert.equal(agentHasTool(nativeAgent, 'crm_list_contacts'), false, 'hidden tool returns false')
  const ptcAgent = {
    ctx: { get: () => ({ get: (name) => (name === 'run_code' ? { name } : undefined) }) },
  }
  assert.equal(agentHasTool(ptcAgent, 'crm_list_contacts'), true, 'PTC root fails open')
  ok('agentHasTool gates hidden tools on native roots and fails open on PTC or missing context')
}

{
  // The apps the person taught (kybernos-vault): the exact names the vault registered reach every profile, never the `app_` prefix.
  const VAULT = Symbol.for('kybernos.vault')
  const base = LIVE_TOOL_UNIVERSE.filter((name) => name !== 'subagent').concat('app_comment_reply')
  const learned = ['app_lumen_list', 'app_lumen_order', 'app_lesson']
  const cases = { code: 'fix the failing test and commit the patch', office: 'write a report on the supplier contract as a spreadsheet', automation: 'schedule a cron automation that collects prospects every day', lean: 'fix the failing test and commit the patch' }
  const had = globalThis[VAULT]
  const allowOf = (names, profile, taught) => {
    globalThis[VAULT] = { learnedToolNames: () => taught }
    const host = makeHost(); const registry = makeRegistry(names, { own: ['subagent'], alpha3: true })
    mountToolProfiles(host.ctx, { env: profile === 'lean' ? { [TOOL_PROFILES_ENV]: 'lean' } : {}, exists: (p) => existsSync(p) })
    const { agent } = makeAgent({ id: 'taught-' + profile, cwd: '/tmp', requestHeader: () => undefined, registry })
    host.emit('agent/created', { agent, source: 'startup' })
    host.emit('agent/inbox/claimed', { agent, message: userMsg(cases[profile]) })
    return [...registry.scoped.get(agent)]
  }
  try {
    for (const profile of ['code', 'office', 'automation', 'lean']) {
      const without = allowOf(base, profile, [])
      const kept = allowOf(base.concat(learned), profile, learned)
      assert.deepEqual(kept.filter((n) => n.startsWith('app_')).sort(), [...learned].sort(), profile + ' keeps the taught tools, and no other app_ tool')
      assert.deepEqual(kept.filter((n) => !learned.includes(n)), without, profile + ': nothing else moves')
      assert.deepEqual(allowOf(base.concat(learned), profile, []), without, profile + ': a look-alike name the vault did not register stays hidden')
      assert.deepEqual(allowOf(base, profile, learned), without, profile + ': a name that is not a tool is left out')
    }
    for (const bad of [null, 'app_lumen_list', ['bash_all', 'memory_write', 7]]) assert.equal(allowOf(base, 'code', bad).includes('memory_write'), false, 'a wrong list opens nothing')
    ok('the taught apps reach code, office, automation and lean by exact name; nothing changes without one')

    // The lesson chat in a code folder: restricted when it is created, before the lesson registers its tool.
    const host = makeHost(); const registry = makeRegistry(base, { own: ['subagent'], alpha3: true }); let taught = []
    globalThis[VAULT] = { learnedToolNames: () => taught }
    mountToolProfiles(host.ctx, { env: {}, exists: (p) => existsSync(p) })
    let requested
    const { agent } = makeAgent({ id: 'lesson-chat', cwd: join(here, '..', '..'), requestHeader: () => requested, registry })
    host.emit('agent/created', { agent, source: 'startup' })
    assert.equal(registry.scoped.get(agent).has('app_lesson'), false)
    registry.global.set('app_lesson', { name: 'app_lesson' }); taught = ['app_lesson']
    host.emit('agent/inbox/claimed', { agent, message: userMsg('look at the lesson') })
    assert.ok(registry.scoped.get(agent).has('app_lesson'), 'the first message picks up what was taught since the chat was opened')
    registry.global.set('app_lumen_list', { name: 'app_lumen_list' }); taught = ['app_lesson', 'app_lumen_list']; requested = {}
    host.emit('agent/inbox/claimed', { agent, message: userMsg('and now') })
    assert.equal(registry.scoped.get(agent).has('app_lumen_list'), false, 'a chat that already sent a request keeps its tools')
    ok('a chat opened before the lesson has app_lesson at its first message; a running chat does not change')
  } finally { if (had === undefined) delete globalThis[VAULT]; else globalThis[VAULT] = had }
}

console.log('\n' + pass + ' checks passed')
