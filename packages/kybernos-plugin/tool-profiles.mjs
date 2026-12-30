// Tool profiles (2026-10-28): show a task-appropriate tool set at session start,
// instead of every registered tool on every request.
// An optional `lean` profile (2026-12-30, opt-in via KYBERNOS_TOOL_PROFILES=lean)
// serves dev/test/fix sessions that only need files, shell, jobs, delegation and
// planning: it uses its own minimal allowlist instead of CORE_TOOLS, so heavy
// optional tools (computer use, vault, HubSpot, widgets/apps, phone, connections)
// stay out. code/office/automation and the auto defaults are unchanged.
//
// Measured baseline on this machine before writing this file (a live coding session,
// `request/header` of the session journal): 80 visible tool definitions, 58,165
// characters of JSON schemas, about 14.5k prompt tokens per request. The same session
// does not need the documents, memory-page, team or scheduler tools to read a file, edit
// it and run a test.
//
// The seam is the native per-agent restriction: `ctx.tools.restrict({ allow })` called
// from the agent's own scope (`agent.ctx.inject(['tools'], ...)`). It is not a bundle
// switch: plugin pages, routes and scheduled jobs stay exactly as they are, and only the
// agent's model-facing surface shrinks. `tools.restrict` constrains the tool surface a
// scope INHERITS (the global layer and every ancestor layer); a tool registered in the
// agent's own layer is never removed by it.
//
// The profile is chosen ONCE, at session start, from the workspace and the first user
// message. Only an explicit capability command can extend it: changing tools rewrites the
// prompt prefix and costs the provider cache. When the classification is not clear, the
// answer is `full` (today's behavior): a smaller surface must never cost a task.
//
// Recovery: the chosen profile is announced to the agent by a small, stable system-prompt
// section. When a task genuinely needs a hidden capability, the agent must say which
// profile/capability is missing; widening happens in a new session (or after the user
// explicitly asks for it), never through silent tool churn.
//
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Everything here is guarded: an absent service, an unreadable agent, a refused filter
// leaves the session on `full`, and the boot never depends on it.
//
// Rollback: delete the `mountToolProfiles` call in index.js (or set
// KYBERNOS_TOOL_PROFILES=full) and every session is back to the full tool set.

/** Environment switch: `full`/`off` disables restriction; `code`/`office`/`automation`/`lean` forces one profile. */
export const TOOL_PROFILES_ENV = 'KYBERNOS_TOOL_PROFILES'

/** Session start sources that begin a clean conversation (DSH 0.2.x uses 'fresh', DSH 0.3+ uses 'startup' and 'clear'). */
export const FRESH_START_SOURCES = new Set(['fresh', 'startup', 'clear'])

/**
 * The conservative core every profile keeps. Filesystem, search, bash (diagnostics and
 * tests run through it), job management and focused delegation: without these, no
 * profile can do its own job. Names that the deployment does not register are dropped
 * when the filter is built.
 */
export const CORE_TOOLS = [
  // `apply_patch` is the file editor DSH 0.2.3-alpha.3 adds next to `edit`; `working_directory` exists on the older
  // engines of the supported range only. A name the engine does not list is left out of the filter.
  'read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'bash',
  'job_list', 'job_output', 'job_kill', 'todo_write',
  'ask_user_question', 'present', 'skill', 'working_directory', 'subagent',
  'send_message', 'list_agents',
  // Both resolve the session's workspace on the host. A device still needs one foreground approval for every capture.
  'workspace_sources', 'workspace_device',
  // Keep the masked API path when mounted. Vault still enforces caller, origin and approval.
  // Do not widen command execution, browser sign-in or payment visibility here.
  'vault_list', 'vault_http', 'vault_s3',
  // A live card read with a key of the vault: one approval card, a GET only, numbers only. The card section of the prompt names it in every
  // chat, so it must be there too (live check 2026-12-18: hidden in a « code » session, the card could never be made).
  'vault_feed',
  // A HubSpot record shown in a card (kybernos-adaptive-ui): the card section of the prompt names both in every chat. The write asks its own approval.
  'hubspot_record', 'hubspot_apply',
  // The ready cards of a trade (kybernos-adaptive-ui): same reason, the prompt names it in every chat. It reads nothing and only returns the card to write.
  'show_business_view',
  // The widgets a person asks for, over their own Tables (kybernos-adaptive-ui): the prompt names it in every chat. It reads no row.
  'make_widget', 'make_app',
  // The answer to a comment left on a file or a page (kybernos-maquettes): a comment can arrive in any chat, a coding one
  // included, and its message asks for this tool by name (live check 2026-12-18: hidden in a « code » session, Kaby could not answer).
  'maquette_comment_reply',
  // What Kaby asks the person's phone to do (kybernos-mobile, phone-actions.mjs): « call Samir » can be said in any chat open in the phone app. The app opens filled in; the person makes the last gesture there.
  'phone_open', 'phone_calendar',
  // The person's connected apps (kybernos-cloud, registered only while signed in): « write to Samir » can be said in any chat, above all out loud in a call
  // opened in a coding one (hands-free trial of 2026-12-19: hidden, the message could never leave). Each send still asks.
  'connections_list', 'connections_search_tools', 'connections_execute',
  // Computer use: registered only while the person has it on, and held by kybernos-guard. A prompt that reads as « office » hid it
  // (trial with a real model, 2026-12-19), so the switch was on and the session had no tool.
  'cua', 'computer_do',
  // The remote computer the person chose in the composer (kybernos-remote-computers): registered only while that plugin is on, and the prompt names them in any chat.
  // Seen live on 2026-12-19: a chat in a code folder was told to work there and had no tool to do it.
  'computer_exec', 'computer_write', 'computer_read', 'computer_list', 'computer_stop',
  // The USB Android phone the person chose in Settings or the composer (kybernos-phone-usb): registered only while that plugin is on, and inert until a phone is chosen.
  'android_status', 'android_install', 'android_app', 'android_screen', 'android_interact', 'android_logs', 'android_shell',
]

/**
 * The desktop of a cloud computer (its driver registers 66 tools): those kybernos-guard lets through, and only where its rules hold the screen (`KYBERNOS_COMPUTER_GUARD=on`).
 * Seen on a real cloud computer on 2026-12-19: « write a message and save the draft » read as « office » and Kaby had no screen.
 */
export const SCREEN_TOOLS = ['list_windows', 'get_window_state', 'launch_app', 'click', 'double_click', 'right_click', 'type_text', 'set_value', 'press_key', 'hotkey', 'scroll', 'bring_to_front', 'drag', 'invoke_menu', 'get_desktop_state']
  .map((name) => 'mcp__cua-driver-mcp__' + name)
const screenTools = (env) => (env !== null && env !== undefined && env.KYBERNOS_COMPUTER_GUARD === 'on' ? SCREEN_TOOLS : [])

/** The workspace's @kaby.app addresses and numbers (`assets-tools.mjs`) and its CRM (`crm-store.mjs`): their prompt sections are always given, so their tools must be too. */
export const BUSINESS_TOOLS = [
  'kaby_assets_list', 'kaby_assets_list_events', 'kaby_assets_send_email', 'kaby_assets_reply_email', 'kaby_assets_call',
  'kaby_assets_set_spokesperson', 'kaby_assets_record_voice', 'kaby_assets_get_attachment',
  'crm_list_contacts', 'crm_upsert_contact', 'crm_delete_contact', 'crm_list_companies', 'crm_upsert_company',
  'crm_list_activities', 'crm_add_activity', 'crm_list_changes', 'crm_undo_change',
]

/** The tests and fixes of a project (kybernos-db, registered only once the base has the ALM module): in a coding chat they come with « Enable Tables Tools ». */
export const ALM_TOOLS = ['alm_run_start', 'alm_run_progress', 'alm_claim', 'alm_result', 'alm_campaign']

/** What an ordinary office request makes: a table and its records, a dashboard, a deck, a file handed over, an automation. Hidden, Kaby said the tool did not exist (recette 2026-12-22). */
export const MAKING_TOOLS = [
  'module_list', 'module_turn', ...ALM_TOOLS,
  'db_list', 'db_create', 'object_define', 'field_add', 'field_update', 'relation_add', 'view_save',
  'records_list', 'records_get', 'records_create', 'records_update', 'records_delete', 'records_restore', 'records_import', 'stock_count', 'stock_adjust',
  'make_widget', 'kybernos_dashboard', 'dashboard_share', 'create_deck', 'creer_slides', 'create_image', 'create_audio', 'deliver_files',
  'automation_home', 'automation_suggest', 'automation_save',
]

// Goal creation is available in the code profile when the engine mounts it: the Kybernos Goal guidance asks the agent
// to open a Goal for a real objective immediately. Timeline stays optional. Only planning controls are kept, not
// discussion replies. A Goal is never restored from a header alone; the native tool still checks human intent.
const GOAL_CONTROLS = ['get_goal', 'update_goal', 'create_goal']
const TIMELINE_CONTROLS = ['timeline_tree', 'timeline_tasks', 'timeline_read', 'timeline_pull']
const PROGRESS_CONTROLS = [...GOAL_CONTROLS, ...TIMELINE_CONTROLS]
const PLANNING = { goal: GOAL_CONTROLS, timeline: TIMELINE_CONTROLS }

/**
 * Minimal opt-in allowlist for code/QA work (`KYBERNOS_TOOL_PROFILES=lean`):
 * files, shell, jobs, focused delegation, terminals, docs lookup and planning controls.
 * It is complete on its own: filterFor uses it INSTEAD of {@link CORE_TOOLS}, so heavy
 * optional tools excluded here (cua, computer_*, vault_*, hubspot_*, widgets/apps,
 * phone_*, connections_*, workspace_device, android_*, ...) cannot come back through core.
 */
export const LEAN_TOOLS = [
  'read', 'write', 'edit', 'apply_patch', 'glob', 'grep',
  'bash',
  'job_list', 'job_output', 'job_kill',
  'ask_user_question', 'present', 'skill', 'subagent', 'send_message', 'list_agents', 'working_directory',
  'terminal_open', 'terminal_read', 'terminal_send', 'terminal_signal', 'terminal_close',
  'web_search', 'web_fetch', 'session_search',
  'mcp__lsp__load_tools', 'mcp__repomap__code_map', 'mcp__repomap__code_read_symbol',
  ...PROGRESS_CONTROLS,
  'subagent_fork', 'list_subagent_models',
]

/**
 * Tool sets per profile. `code`, `office` and `automation` add their sets on top of
 * {@link CORE_TOOLS}; `lean` is the complete minimal allowlist above. `full` is the
 * fallback: no restriction.
 */
export const PROFILE_TOOLS = {
  code: [
    'vault_enterprise_trial', // Only registered on an explicitly configured local host.
    ...PROGRESS_CONTROLS,
    // code intelligence, over local language servers (eager or on-demand) and lightweight AST/symbol repomap
    'mcp__lsp__load_tools',
    'mcp__lsp__lsp_definition', 'mcp__lsp__lsp_diagnostics', 'mcp__lsp__lsp_hover',
    'mcp__lsp__lsp_references', 'mcp__lsp__lsp_symbols', 'mcp__lsp__lsp_format',
    'mcp__repomap__code_map', 'mcp__repomap__code_read_symbol',
    // documentation lookups a coding task routinely needs
    'web_search', 'web_fetch', 'read_image',
    // a dev server or a REPL needs a persistent terminal
    'terminal_open', 'terminal_read', 'terminal_send', 'terminal_signal', 'terminal_close',
    // recall of an earlier decision in the same repository
    'session_search',
    // Let the lead inspect only child routes authorized by the native host.
    'subagent_fork', 'list_subagent_models',
  ],
  office: [
    'read_image', 'kaby_knowledge', 'kaby_journal', 'kaby_account',
    'memory_search', 'memory_write', 'memory_suggest', 'lesson_search', 'lesson_read', 'lesson_write', 'lesson_forget', 'memory_tidy',
    'web_search', 'web_fetch', 'schedule_create', 'schedule_list', 'schedule_update', 'schedule_delete',
    // the Skills section of the prompt names the four together
    'instructions_suggest', 'skill_propose', 'skill_find', 'skill_install', 'skill_change',
    // The workspace's own mailbox, numbers and CRM (recette 2026-12-07: « résume mes mails » found the tools described in the prompt and hidden from the session).
    ...BUSINESS_TOOLS,
    ...MAKING_TOOLS,
    // One-off migration is interactive. Scheduled work must not start a CRM export.
    'import_source', 'import_links_plan',
  ],
  automation: [
    'schedule_create', 'schedule_list', 'schedule_update', 'schedule_delete',
    // an automation that sorts the received mail or files a contact
    ...BUSINESS_TOOLS,
    ...MAKING_TOOLS,
    'web_search', 'web_fetch', 'read_image',
    'memory_search', 'lesson_search', 'lesson_read', 'lesson_write', 'memory_tidy',
    'terminal_open', 'terminal_read', 'terminal_send', 'terminal_signal', 'terminal_close',
    'subagent_fork',
  ],
  // Complete allowlist for the opt-in lean profile: filterFor never adds CORE_TOOLS to it.
  lean: LEAN_TOOLS,
}

/**
 * Host tools a shipped automation calls BY NAME: its prompt says "call the <name> tool" (the core automation "Tidy memory &
 * lessons" calls `memory_tidy`, the skill scout template calls `skill_scout`). They belong to no profile, so a restricted
 * session would hide the one tool the run exists for. A session whose first human message names one keeps it, whatever
 * its profile; a session that does not name it never sees it.
 */
export const NAMED_TOOLS = ['memory_tidy', 'skill_scout']

/**
 * The tools of {@link NAMED_TOOLS} that a text names as a whole word (`memory_tidy`, not `memory_tidy_old`).
 * @param {unknown} text the first human message
 * @returns {string[]}
 */
export const namedTools = (text) => {
  const t = typeof text === 'string' ? text : ''
  if (t === '') return []
  return NAMED_TOOLS.filter((name) => new RegExp('(^|[^A-Za-z0-9_])' + name + '($|[^A-Za-z0-9_])').test(t))
}

/**
 * The tools of the apps the person taught (kybernos-vault: `app_<app>_<action>`, and `app_lesson` during a lesson), by the exact names the vault registered.
 * Not a rule on the prefix: other tools start with `app_` (`app_comment_reply`). Empty without the vault or without a taught app: the filter is then the same.
 */
const learnedTools = () => {
  try {
    const names = globalThis[Symbol.for('kybernos.vault')]?.learnedToolNames?.()
    return Array.isArray(names) ? names.filter((n) => typeof n === 'string' && /^app_[a-z0-9_]+$/.test(n)) : []
  } catch (e) { return [] }
}

/** Every profile name the switch accepts. `lean` is opt-in only: profileFor never returns it. */
export const PROFILE_NAMES = ['code', 'office', 'automation', 'lean', 'full']

/** Prefix shared by delegated external worker tools (`subagent_codex`, `subagent_claude_code`, ...). */
export const WORKER_TOOL_PREFIX = 'subagent_'

/** Known external subagent worker IDs accepted as shorthand by {@link normalizeWorkerTool}. */
export const KNOWN_WORKER_IDS = ['claude-code', 'codex', 'gemini', 'antigravity', 'opencode', 'qwen', 'hermes']

/**
 * True for a delegated external worker tool (`subagent_<worker>`), false for core in-process tools
 * (`subagent`, `subagent_fork`).
 * @param {unknown} name
 * @returns {boolean}
 */
export const isWorkerTool = (name) =>
  typeof name === 'string' && name.startsWith(WORKER_TOOL_PREFIX) && name.length > WORKER_TOOL_PREFIX.length && name !== 'subagent_fork'

/**
 * Normalises either a known worker ID (`claude-code`, `codex`) or a full worker tool name (`subagent_claude_code`,
 * `subagent_<custom>`) to its canonical worker tool name. Returns null for any non-worker tool (e.g. `bash`,
 * `memory_write`, `subagent_fork`) or malformed input.
 * @param {unknown} value
 * @returns {string|null}
 */
export const normalizeWorkerTool = (value) => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed === '' || !/^[A-Za-z0-9_-]+$/.test(trimmed)) return null
  if (trimmed.startsWith(WORKER_TOOL_PREFIX)) return isWorkerTool(trimmed) ? trimmed : null
  if (KNOWN_WORKER_IDS.indexOf(trimmed) < 0) return null
  return WORKER_TOOL_PREFIX + trimmed.replace(/-/g, '_')
}

/**
 * Resolves only the PROVEN identity scopes of an agent from real DSH runtime seams (Phase 0 contract).
 * Never invents a team or role ID when the runtime does not supply one.
 *
 * Proven seams on DSH 0.2.3-alpha.2:
 *   - `automation:<id>` / `automation` when supplied by the host's explicit automation session tracker
 *   - `preset:<agentPreset>` from the durable `agent.session.header.agentPreset`
 *   - `default` fallback
 *
 * @param {object|null|undefined} agent
 * @param {{automationScope?: (agent: object) => string|boolean|null|undefined}} [options]
 * @returns {{scope: string, scopes: string[], presetId: string|null, automationId: string|null}}
 */
export const resolveProvenAgentScope = (agent, options = {}) => {
  const scopes = []
  let automationId = null
  if (typeof options.automationScope === 'function' && agent !== null && agent !== undefined) {
    try {
      const auto = options.automationScope(agent)
      if (typeof auto === 'string' && auto.trim() !== '') {
        automationId = auto.trim()
        scopes.push('automation:' + automationId)
        scopes.push('automation')
      } else if (auto === true) {
        scopes.push('automation')
      }
    } catch (e) { /* unreadable tracker: stay conservative */ }
  }
  let presetId = null
  try {
    const raw = agent?.session?.header?.agentPreset
    if (typeof raw === 'string' && raw.trim() !== '') {
      presetId = raw.trim()
      scopes.push('preset:' + presetId)
    }
  } catch (e) { /* unreadable session header */ }
  scopes.push('default')
  return { scope: scopes[0], scopes, presetId, automationId }
}

const normalizeWorkerSet = (list) => {
  const out = new Set()
  if (!Array.isArray(list)) return out
  for (const item of list) {
    const t = normalizeWorkerTool(item)
    if (t !== null) out.add(t)
  }
  return out
}

/** What the agent is told about its own profile: one stable paragraph, no timestamp, no per-turn noise. */
export const PROFILE_NOTE_HEAD = '[KYBERNOS TOOL PROFILE]'
const PROFILE_SECTION = 'kybernos:tool-profile'

// Only these exact names may be added by a specialist command. No wildcards,
// worker tools, or execution proxies: the native registry and guards still decide.
const SPECIALISTS = {
  memory: ['memory_search', 'memory_write', 'lesson_search', 'lesson_read', 'lesson_write'],
  history: ['session_search', 'session_trace', 'session_event_search', 'session_event_read', 'session_event_trace'],
  tables: ['db_list', 'records_list', 'records_get', 'records_create', 'records_update', ...ALM_TOOLS],
  automation: ['automation_home', 'automation_suggest', 'automation_save', 'schedule_list', 'schedule_create', 'schedule_update', 'schedule_delete'],
}

/**
 * The note registered as a system-prompt section for a restricted session. It is
 * byte-identical across the whole session, so it never invalidates the prompt cache.
 * @param {string} profile an applied profile name (`full` contributes nothing)
 * @returns {string} the note, or '' for `full`
 */
export const profileNote = (profile) => {
  if (typeof profile !== 'string' || profile === '' || profile === 'full' || PROFILE_NAMES.indexOf(profile) < 0) return ''
  const base = PROFILE_NOTE_HEAD + ' This session runs the "' + profile + '" tool profile chosen at session start: tools that belong to other tasks are hidden to keep the prompt small. For mounted browser or desktop capabilities the user can send a standalone message: "Enable Browser Use" or "Enable Computer Use" (translate the verb for French). These commands do not install a driver. A late Playwright attachment is visible only on a subsequent model step. Tools shows profile configuration, not readiness in this chat. If tools are absent, do not ask the user to repeat the command or change language. Disable cancels a pending browser request and reverses inherited tools; switch off agent-local drivers in Tools. Visibility is not permission to act. Verify availability in the current tool list. Never call or describe a tool that is not in your tool list.'
  const guidance = base + ' For specialist tools the user can send "Enable Memory Tools" (or History, Tables, Automation); Disable removes only the added tools.'
  if (profile === 'code') {
    return guidance + ' In a root Code chat, Goal controls are available when mounted: create a Goal only for a real objective, and read it before editing; preserve its ID and use its latest revision. "Enable Timeline Tools" requests mounted Timeline controls separately; "Disable Goal Tools" hides the Goal controls and "Enable Goal Tools" restores them.'
      + ' For coding subagents via subagent, pass agent_preset: "code-worker" and prefer a fast model; prefer mcp__repomap__code_map / code_read_symbol, mcp__lsp__*, grep/glob and batched parallel tool calls over serial reads.'
  }
  return guidance
}

/** Normalised text used by the classification (accents and case ignored). */
const words = (text) => String(text === undefined || text === null ? '' : text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const CODE_WORDS = ['code', 'bug', 'fix', 'test', 'tests', 'refactor', 'commit', 'merge', 'branch', 'lint', 'build', 'compile', 'error', 'stack', 'trace', 'regex', 'function', 'module', 'api', 'endpoint', 'typescript', 'javascript', 'python', 'rust', 'sql', 'docker', 'ci', 'patch', 'diff', 'pull request', 'repo', 'repository', 'git']
const OFFICE_WORDS = ['document', 'documents', 'word', 'docx', 'excel', 'xlsx', 'spreadsheet', 'csv', 'slide', 'slides', 'presentation', 'deck', 'report', 'letter', 'mail', 'email', 'invoice', 'contract', 'note', 'notes', 'meeting', 'appointment', 'appointments', 'knowledge', 'memory', 'resume', 'cv', 'translation', 'translate', 'crm', 'hubspot', 'contact', 'customer', 'client', 'prospect', 'lead', 'company', 'quote', 'dashboard', 'table', 'database']
const AUTOMATION_WORDS = ['schedule', 'scheduled', 'cron', 'automation', 'automate', 'pipeline', 'collect', 'scrape', 'scraping', 'monitor', 'watch', 'background', 'every day', 'every hour', 'every week', 'routine']

// The person's own language. These are DATA, not user-facing text: they sit in a JSON file next to this module so the
// language gate (scripts/test-no-french-literals.mjs, which reads code files) keeps its rule — French lives in data, not
// in code. A missing or malformed file degrades to the English words only; it never breaks the boot.
const TASK_KEYWORDS_FILE = join(dirname(fileURLToPath(import.meta.url)), 'task-keywords.json')
const frenchTaskWords = () => {
  try {
    const raw = JSON.parse(readFileSync(TASK_KEYWORDS_FILE, 'utf8'))
    const list = (v) => (Array.isArray(v) ? v.filter((w) => typeof w === 'string' && w.trim() !== '') : [])
    return { office: list(raw.office), automation: list(raw.automation) }
  } catch (e) { return { office: [], automation: [] } }
}
const FRENCH_TASK_WORDS = frenchTaskWords()
const OFFICE_TERMS = OFFICE_WORDS.concat(FRENCH_TASK_WORDS.office)
const AUTOMATION_TERMS = AUTOMATION_WORDS.concat(FRENCH_TASK_WORDS.automation)

/**
 * How many distinct keywords of a list the text holds, as whole words (a plural counts). Not as pieces of words: « ci » is in « société » and « merci », « api » in « rapide »,
 * and two such pieces made an ordinary French request a coding session, without the CRM (recette 2026-12-22).
 */
const PATTERNS = new Map()
const patternOf = (word) => {
  if (!PATTERNS.has(word)) PATTERNS.set(word, new RegExp('(?:^|[^a-z0-9])' + word.replace(/[^a-z0-9]+/g, '[^a-z0-9]+') + '(?:s|es|x)?(?![a-z0-9])'))
  return PATTERNS.get(word)
}
const hits = (text, list) => {
  let n = 0
  for (const word of list) if (patternOf(word).test(text)) n += 1
  return n
}

/** True when the working directory looks like a code checkout, not a documents folder. */
export const looksLikeCodeWorkspace = (cwd, options = {}) => {
  const exists = typeof options.exists === 'function' ? options.exists : existsSync
  const path = typeof cwd === 'string' ? cwd.trim() : ''
  if (path === '') return false
  try {
    for (const marker of ['package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'Makefile', '.git', 'tsconfig.json']) {
      if (exists(path.replace(/[\\/]+$/, '') + '/' + marker) === true) return true
    }
  } catch (e) { /* an unreadable workspace is not a code workspace */ }
  return false
}

/** The chat an app keeps (kybernos-db, screen-comments.mjs) starts in this folder. */
const APP_CHAT = /[\\/]kybernos-db[\\/]apps[\\/]*$/

/**
 * Which profile a session starts on. Deterministic, local, and conservative: `full`
 * unless the workspace or the first task says clearly otherwise.
 *
 * @param {{cwd?: string, text?: string, exists?: (path: string) => boolean}} input
 *   the session's working directory, the first human message, and an optional stat probe
 * @returns {'code'|'office'|'automation'|'full'}
 */
export const profileFor = (input = {}) => {
  try {
    // One chat per app, kept for good: its first message says nothing of the next ones, and the tools of the app must all be there.
    if (typeof input.cwd === 'string' && APP_CHAT.test(input.cwd)) return 'full'
    const text = words(input.text)
    const code = hits(text, CODE_WORDS)
    const office = hits(text, OFFICE_TERMS)
    const automation = hits(text, AUTOMATION_TERMS)
    // Two clear task signals beat the workspace: a coding checkout is often used to
    // write a report, and a documents folder can hold a script.
    if (office >= 2 && office > code && office > automation) return 'office'
    if (automation >= 2 && automation > code && automation > office) return 'automation'
    if (code >= 2 && code > office && code > automation) return 'code'
    // A checkout is a coding workspace unless the request speaks of office work or an automation and of no code at all.
    if ((code > 0 || (office === 0 && automation === 0)) && looksLikeCodeWorkspace(input.cwd, { exists: input.exists }) === true) return 'code'
    if (office >= 1 && office >= code && office >= automation) return 'office'
    if (automation >= 1 && automation > code && automation > office) return 'automation'
    return 'full'
  } catch (e) {
    return 'full'
  }
}

/** A filter that keeps fewer tools than this is a bug, not an economy. */
const MIN_ALLOWED = 5

/**
 * The single-pass restriction filter for one profile composed with an optional worker policy over the tools
 * the agent can actually see.
 *
 * Intersecting with the visible names is what keeps `tools.restrict` from throwing on an unknown name in a
 * deployment that does not mount every tool. Worker policy can ONLY add or remove `subagent_<worker>` tools:
 * it never broadens non-worker task capabilities, and revocations always win over additions.
 *
 * @param {string} profile the wanted profile
 * @param {string[]} visibleNames the tool names currently visible to that agent
 * @param {string[]} [named] tools the session's first message names ({@link namedTools}): kept too when visible
 * @param {{allow?: string[], deny?: string[]}|null} [workerPolicy] optional per-scope worker policy composed in the same pass
 * @param {string[]} [learned] the tools of the taught apps ({@link learnedTools}): kept too when visible
 * @returns {{allow: string[]}|null} the filter, or null when nothing should be restricted
 */
export const filterFor = (profile, visibleNames, named = [], workerPolicy = null, learned = []) => {
  if (PROFILE_NAMES.indexOf(profile) < 0) return null
  if (!Array.isArray(visibleNames)) return null
  const visibleList = visibleNames.filter((n) => typeof n === 'string' && n !== '')
  const visible = new Set(visibleList)
  const workerAllow = workerPolicy !== null && workerPolicy !== undefined ? normalizeWorkerSet(workerPolicy.allow) : new Set()
  const workerDeny = workerPolicy !== null && workerPolicy !== undefined ? normalizeWorkerSet(workerPolicy.deny) : new Set()
  if (profile === 'full') {
    if (workerDeny.size === 0) return null
    const hasRevokedVisible = [...workerDeny].some((name) => visible.has(name))
    if (!hasRevokedVisible) return null
    const allow = visibleList.filter((name, idx) => !workerDeny.has(name) && visibleList.indexOf(name) === idx)
    if (allow.length < MIN_ALLOWED) return null
    return { allow }
  }
  // The lean profile keeps named automation tools, but never re-adds computer-use screen tools.
  const extra = Array.isArray(named)
    ? named.filter((n) => NAMED_TOOLS.indexOf(n) >= 0 || (profile !== 'lean' && SCREEN_TOOLS.indexOf(n) >= 0))
    : []
  const base = profile === 'lean'
    ? LEAN_TOOLS
    : CORE_TOOLS.concat(PROFILE_TOOLS[profile] === undefined ? [] : PROFILE_TOOLS[profile])
  const wanted = base.concat(extra, [...workerAllow], learned)
  const allow = []
  for (const name of wanted) {
    if (workerDeny.has(name)) continue
    if (visible.has(name) && allow.indexOf(name) < 0) allow.push(name)
  }
  // A filter that keeps almost nothing is a bug, not an economy: fall back to full.
  if (allow.length < MIN_ALLOWED) return null
  return { allow }
}

/**
 * The tool names the engine refused as unknown in a `tools.restrict()` error.
 *
 * `restrict` only accepts tools the agent INHERITS (the global layer and its ancestors). A tool registered in the
 * agent's own layer (`subagent` on the 0.2.2 engine) is visible to the agent but is not restrictable, so a filter
 * naming it is refused whole: `names unknown global tool "subagent"; known global tools: ...` up to DSH
 * 0.2.3-alpha.2, `names unknown inherited tool "subagent"; known inherited tools: ...` from 0.2.3-alpha.3.
 *
 * @param {unknown} error what `tools.restrict()` threw
 * @returns {string[]} the refused names, or [] when the error is not that refusal
 */
export const unknownGlobalNames = (error) => {
  try {
    const text = String(error !== null && typeof error === 'object' && error.message !== undefined ? error.message : error)
    const quoted = /names unknown (?:global|inherited) tools? ((?:"[^"]*"(?:, )?)+);/.exec(text)
    if (quoted === null) return []
    return [...quoted[1].matchAll(/"([^"]*)"/g)].map((m) => m[1])
  } catch (e) { return [] }
}

/**
 * A filter without the given names. Those names are not lost: a tool the engine does not let us name is exempt from
 * the restriction and stays visible anyway.
 *
 * @param {{allow: string[]}} filter a filter built by {@link filterFor}
 * @param {string[]} names the names to drop
 * @returns {{allow: string[]}|null} the narrowed filter, or null when what is left is too small
 */
export const withoutNames = (filter, names) => {
  const dropped = new Set(names)
  const allow = filter.allow.filter((name) => !dropped.has(name))
  return allow.length < MIN_ALLOWED ? null : { allow }
}

const readMode = (env) => {
  const raw = env !== null && env !== undefined && typeof env[TOOL_PROFILES_ENV] === 'string' ? env[TOOL_PROFILES_ENV].trim().toLowerCase() : ''
  if (raw === '' || raw === 'on' || raw === 'auto') return 'auto'
  if (raw === 'off' || raw === 'full' || raw === 'none') return 'off'
  return PROFILE_NAMES.indexOf(raw) >= 0 ? raw : 'auto'
}

/** The human text of a claimed message; injected runtime context and file notices are not a task. */
export const claimedText = (message) => {
  try {
    // Only a human/agent prompt decides the profile. Goal rounds, steering notices and
    // runtime-context injections carry text too, and are not the session's task.
    if (message?.source?.kind !== 'user') return ''

    const blocks = Array.isArray(message?.content) ? message.content : []
    return blocks.filter((b) => b !== null && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').slice(0, 4000)
  } catch (e) { return '' }
}

/**
 * The names in the engine's tool list, as one agent sees it, or in the unscoped view when no agent is given. Up to DSH
 * 0.2.3-alpha.2 the list is `tools.schemas(scope)`; from 0.2.3-alpha.3 `schemas` is gone and it is `tools.getAll(scope)`.
 * On the new engine's programmatic preset the list of an agent is its single program entry, too small to filter, so
 * that session keeps its full surface.
 *
 * @returns {string[]|null} null when the service gives no list
 */
const listedNames = (tools, ...scope) => {
  try {
    const list = typeof tools.schemas === 'function' ? tools.schemas(...scope) : tools.getAll(...scope)
    return Array.isArray(list) ? list.map((s) => (s !== null && typeof s === 'object' ? s.name : undefined)).filter((n) => typeof n === 'string') : null
  } catch (e) { return null }
}

/**
 * True when `toolName` is visible to `agent` (or when the tool registry is unreadable or uses PTC `run_code`,
 * fail-open). Lets prompt context blocks stay silent when a tool profile or lean preset hides their tools.
 * @param {unknown} agent
 * @param {string} toolName
 * @returns {boolean}
 */
export const agentHasTool = (agent, toolName) => {
  if (agent === null || agent === undefined || typeof toolName !== 'string' || toolName === '') return true
  try {
    const tools = agent.ctx !== null && agent.ctx !== undefined && typeof agent.ctx.get === 'function' ? agent.ctx.get('tools') : undefined
    if (tools === undefined || tools === null) return true
    if (typeof tools.get === 'function') {
      if (tools.get('run_code', agent) !== undefined) return true
      return tools.get(toolName, agent) !== undefined
    }
    const list = listedNames(tools, agent)
    if (list === null) return true
    return list.indexOf(toolName) >= 0 || list.indexOf('run_code') >= 0
  } catch (e) { return true }
}

const alreadyRequested = (agent) => {
  try {
    return typeof agent.session.requestHeader === 'function' && agent.session.requestHeader() !== undefined
  } catch (e) {
    return true   // unreadable session: do not touch it
  }
}

/**
 * True when a `resume` event opens a pre-seeded/empty draft session that has never sent any request
 * and has zero surface messages yet (e.g. a blank tab or pooled session opened by the Web UI).
 * Requires an explicitly empty `session.surface.nodes` so older engines and mocks stay conservative.
 */
const isBlankResumedSession = (agent) => {
  if (alreadyRequested(agent) === true) return false
  try {
    const nodes = agent?.session?.surface?.nodes
    return Array.isArray(nodes) && nodes.length === 0
  } catch (e) { return false }
}

// Never infer consent from a keyword, a quoted example, an attachment or truncated text.
const capabilityCommand = (message) => {
  if (message?.source?.kind !== 'user' || !Array.isArray(message.content) || message.content.length !== 1) return null
  const block = message.content[0]
  if (block?.type !== 'text' || typeof block.text !== 'string') return null
  const text = block.text.trim().toLowerCase()
  const planning = /^(active|désactive|desactive|activer|désactiver|desactiver) +les +outils +(goal|objectif|timeline)[.!]?$/.exec(text)
  if (planning) return { family: planning[2] === 'timeline' ? 'timeline' : 'goal', enable: planning[1].startsWith('active') }
  const french = /^(active|désactive|desactive) +les +outils +(mémoire|memoire|historique|tables|automatisation)[.!]?$/.exec(text)
  if (french) {
    const family = { 'mémoire': 'memory', memoire: 'memory', historique: 'history', tables: 'tables', automatisation: 'automation' }[french[2]]
    return { family, enable: french[1] === 'active' }
  }
  const match = /^(active|désactive|desactive|enable|disable) +(?:(browser|computer) +use|([a-z]+) +tools)[.!]?$/.exec(text)
  if (!match || (!match[2] && !Object.hasOwn(SPECIALISTS, match[3]) && !Object.hasOwn(PLANNING, match[3]))) return null
  return { family: match[2] || match[3], enable: match[1] === 'active' || match[1] === 'enable' }
}

const capabilityOf = (name) => {
  if (/^mcp__playwright-mcp__(?!.*__)[A-Za-z0-9_-]{1,80}$/.test(name)) return 'browser'
  if (name === 'cua' || name === 'cua_run_code' || /^(?:mcp__cua-driver-mcp__|cua_driver_native__)(?!.*__)[A-Za-z0-9_-]{1,80}$/.test(name)) return 'computer'
  for (const [family, names] of Object.entries(SPECIALISTS)) if (names.includes(name)) return family
  return null
}

// DSH commits system sections incrementally. Read only their surface nodes,
// newest first, never prompt-shaped user text or an entire conversation log.
async function savedProfile(session) {
  const nodes = session.surface?.systemNodes
  if (!Array.isArray(nodes) || typeof session.readEvents !== 'function') return
  for (let i = nodes.length - 1; i >= 0; --i) {
    const { seq } = nodes[i]
    const [event] = await session.readEvents(seq, seq + 1)
    const message = event?.data?.message
    if (event?.type !== 'system/message' || message?.source?.kind !== 'system-prompt' || !Array.isArray(message.source.sections)) return
    const section = message.source.sections.find(s => s.name === PROFILE_SECTION)
    if (section) {
      if (section.state !== 'active') return
      const block = message.content?.[section.contentIndex]
      if (block?.type !== 'text') return
      return PROFILE_NAMES.find(p => p !== 'full' && block.text.startsWith(`${PROFILE_NOTE_HEAD} This session runs the "${p}" tool profile chosen at session start:`))
    }
    if (message.source.reset) return
  }
}

// The Playwright provider binds one client per agent at creation. When Tools loads
// the provider later, only agents already live at that point missed initialization.
// Observe the driver's own registration, never replay the general creation event.
function watchBrowserMount(ctx, reconcile) {
  let mount
  const requests = new WeakMap()
  const lifetime = new AbortController()
  ctx.effect?.(() => () => lifetime.abort())
  const initializeAgent = async (agent, request) => {
    const driver = request.driver
    try {
      if (!driver?.eligible.has(agent) || driver !== mount) return
      const combined = AbortSignal.any([request.signal, request.expiry, driver.stop.signal, lifetime.signal, request.cancel.signal, AbortSignal.timeout(10000)])
      if (combined.aborted || ctx.get('agents').get(agent.id) !== agent || ctx.get('browserUse')?.providerName !== 'playwright-mcp') return
      reconcile(agent)
      const names = listedNames(agent.ctx.get('tools'), agent)
      if (!names || names.some(n => capabilityOf(n) === 'browser')) return
      await driver.initialize({ agent, signal: combined })
      if (mount !== driver || combined.aborted || ctx.get('agents').get(agent.id) !== agent) return
      reconcile(agent) // Some hosts publish inherited tools during initialization.
      const visible = listedNames(agent.ctx.get('tools'), agent)
      if (visible?.some(n => capabilityOf(n) === 'browser')) driver.eligible.delete(agent)
      else console.warn('[browser-attach] driver returned without visible tools')
    } catch { console.warn('[browser-attach] native initialization unavailable; no fallback driver started') }
    finally { if (requests.get(agent) === request) requests.delete(agent) }
  }
  const attach = (agent, request) => {
    if (requests.get(agent) === request) return request.ready ??= initializeAgent(agent, request)
  }
  ctx.on('internal/listener', function (event, initialize) {
    try {
      if (event !== 'agent/created' || this.fiber?.runtime?.name !== 'experimental-browser-use-playwright-mcp') return
      const live = ctx.get('agents').list()
      const eligible = new WeakSet(live)
      const stop = new AbortController()
      const current = { eligible, initialize, stop }
      this.effect(() => () => {
        stop.abort()
        if (mount === current) mount = undefined
      })
      mount = current
      // Bind once, even if this driver is unloaded before its registration
      // finishes. Never transfer an opt-in to a replacement driver.
      for (const agent of live) {
        const request = requests.get(agent)
        if (!request || request.driver) continue
        request.driver = current
        if (request.signal) queueMicrotask(() => attach(agent, request))
      }
    } catch { /* No compatible lifecycle: leave native creation alone. */ }
  })
  ctx.on('agent/pre-step', async ({ agent, turn, signal }, next) => {
    const request = requests.get(agent)
    if (request) {
      try {
        if (!request.signal) {
          if (request.turn !== turn || signal.aborted || (!request.driver && ctx.get('browserUse')?.providerName)) requests.delete(agent)
          else request.signal = signal
        }
        if (request.driver) await attach(agent, request)
        else if (request.expiry.aborted || request.signal?.aborted) requests.delete(agent)
      } catch { requests.delete(agent) }
    }
    return next()
  })
  return (agent, turn, enable) => {
    const pending = requests.get(agent)
    if (enable && pending?.ready && pending.driver === mount) return
    pending?.cancel.abort()
    requests.delete(agent)
    if (enable && (!mount || mount.eligible.has(agent))) {
      requests.set(agent, { driver: mount, turn, expiry: AbortSignal.timeout(120000), cancel: new AbortController() })
    }
  }
}

/**
 * Mounts the profiler on a host context. Never throws: every listener body is guarded and
 * a refused restriction leaves the session on `full`.
 *
 * Registration is SYNCHRONOUS and scoped: `agent.ctx.get('tools').restrict(filter)` — the
 * service accessor is shadowed by Cordis with the calling context (the mechanism an
 * `agent.ctx.inject` callback relies on), so the restriction belongs to the agent's scope and
 * is visible in the very next assembly, including the first one of the session. A
 * `ctx.inject(...)` callback is scheduled on a later microtask and would miss that first
 * assembly; a same-tick install is what makes "chosen once at session start" true.
 *
 * The registration is an effect of the agent's own context: it is disposed with the agent,
 * so a disposed session cannot keep a restriction alive.
 *
 * Safety: the restrict path is proven scoped before it is trusted. An older Cordis without
 * the caller-context shadow would register the filter on the GLOBAL layer and shrink every
 * session; the code compares the global tool count before/after, and undoes the filter and
 * keeps `full` when it changed.
 *
 * @param {object} ctx the plugin's cordis host context
 * @param {{env?: object, exists?: (path: string) => boolean}} [options] injected for tests
 * @returns {{mode: string, profiles: Map<string, string>}} a small diagnostic handle
 */
export function mountToolProfiles(ctx, options = {}) {
  const mode = readMode(options.env === undefined ? process.env : options.env)
  const profiles = new Map()
  const decided = new WeakSet()
  // What was installed on an agent (profile, filter, undo), so that a first message naming a NAMED_TOOLS tool can widen a
  // restriction made at creation, once, before the first request.
  const installed = new WeakMap()
  const lastTurn = new WeakMap()
  if (mode === 'off') return { mode, profiles }
  if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') return { mode: 'unavailable', profiles }
  let requestBrowser

  const serviceOf = (agent, name) => {
    try { return agent.ctx.get(name) } catch (e) { return undefined }
  }
  const globalCount = (tools) => {
    const all = listedNames(tools)
    return all === null ? -1 : all.length
  }

  const policyOf = (agent) => {
    if (typeof options.workerPolicyFor !== 'function') return null
    try {
      const scopeInfo = resolveProvenAgentScope(agent, options)
      return options.workerPolicyFor(agent, scopeInfo) ?? null
    } catch (e) { return null }
  }

  const install = (agent, profile, text, withNote = true, previous = null) => {
    if (profile === null || profile === undefined) return false
    const workerPolicy = policyOf(agent)
    if (profile === 'full' && (workerPolicy === null || !Array.isArray(workerPolicy.deny) || workerPolicy.deny.length === 0)) return false
    const tools = serviceOf(agent, 'tools')
    if (tools === undefined || tools === null || typeof tools.restrict !== 'function') return false
    if (!previous && alreadyRequested(agent) === true) return false
    const visible = listedNames(tools, agent) ?? []
    const screen = screenTools(options.env === undefined ? process.env : options.env)
    let filter = filterFor(profile, visible, namedTools(text).concat(screen), workerPolicy, learnedTools())
    if (filter === null) return false
    if (previous) {
      // Do not widen a previously recorded coding/lean profile on resume.
      if (profile === 'code' || profile === 'lean') filter.allow = filter.allow.filter(name =>
        (!PROGRESS_CONTROLS.includes(name) && name !== 'list_subagent_models') || previous.has(name))
      // Rebuild from today's profile and worker policy. Never replay arbitrary names
      // from a header (it may itself have been recorded after a broken restart).
      const inherited = new Set(listedNames(tools) ?? [])
      // Creation is temporary; the native Timeline may also mask a former todo_write.
      // Recognize both here without replaying either from the header.
      const clean = inherited.size > 0 && ![...previous].some(name => inherited.has(name) && !filter.allow.includes(name) &&
        !((profile === 'code' || profile === 'lean') && (name === 'create_goal' || (name === 'todo_write' && !visible.includes(name)))) &&
        !isWorkerTool(name) && !NAMED_TOOLS.includes(name) && !capabilityOf(name))
      // An unrelated removed tool can invalidate replay, never a recorded omission.
      filter.allow = filter.allow.filter(name => capabilityOf(name) !== 'computer' || previous.has(name))
      if (clean) {
        for (const name of visible) {
          if (!previous.has(name) || filter.allow.includes(name)) continue
          if (SCREEN_TOOLS.includes(name) && !screen.includes(name)) continue
          if (NAMED_TOOLS.includes(name) || capabilityOf(name)) filter.allow.push(name)
        }
        if (filter.allow.length < MIN_ALLOWED) return false
      }
    }
    // Prove the filter is scoped BEFORE trusting it: a global leak would copy this economy
    // rule onto every chat. Undo it and keep the full surface when the global count moves.
    const root = listedNames(tools)
    const before = root?.length ?? -1
    let undo
    let exempt = 0
    try {
      undo = tools.restrict(filter)
    } catch (e) {
      // The engine refuses the WHOLE filter when it names a tool of the agent's own layer. Those tools are exempt
      // from any restriction anyway, so name only the others and ask once more.
      const refused = unknownGlobalNames(e)
      const narrowed = refused.length === 0 ? null : withoutNames(filter, refused)
      try {
        if (narrowed === null) throw e
        undo = tools.restrict(narrowed)
        exempt = filter.allow.length - narrowed.allow.length
        filter = narrowed
      } catch (retryError) {
        // Still refused (an unknown or scope-local name in another deployment): the session keeps its
        // full surface, the safe fallback.
        console.error('[kybernos] tool profile "' + profile + '" not applied: ' + String((retryError && retryError.message) || retryError))
        return false
      }
    }
    const after = globalCount(tools)
    if (before >= 0 && after >= 0 && after !== before) {
      try { if (typeof undo === 'function') undo() } catch (e) { /* nothing more to do */ }
      console.error('[kybernos] tool profile "' + profile + '" refused: the restriction was not scoped, full surface kept')
      return false
    }
    profiles.set(String(agent.id === undefined ? '' : agent.id), profile)
    // The Web preset can inherit Goal and Timeline tools absent from the root registry.
    // Remember only initially visible names; the native restrictions still intersect.
    const preset = visible.filter(name => root && !root.includes(name) &&
      (capabilityOf(name) || PLANNING.goal.includes(name) || PLANNING.timeline.includes(name)))
    installed.set(agent, { profile, filter, undo, visible, preset, initial: new Set(filter.allow) })
    const sid = (() => { try { return String(agent.session.id || '') } catch (e) { return '' } })()
    console.warn('[kybernos] tool profile "' + profile + '" on ' + (sid === '' ? 'an agent' : sid) + ': ' + String(filter.allow.length + exempt) + ' of ' + String(visible.length) + ' tools kept')
    if (withNote !== true) return true
    // The stable note that tells the agent its own profile (and how to recover). Same
    // synchronous scoped path, so it is present from the first request too.
    try {
      const prompt = serviceOf(agent, 'systemPrompt')
      const note = profileNote(profile)
      if (note !== '' && prompt !== undefined && prompt !== null && typeof prompt.section === 'function') {
        prompt.section({ name: PROFILE_SECTION, order: 9600, interpolate: false, text: () => note })
      }
    } catch (e) { /* the restriction is what matters; the note is guidance */ }
    return true
  }

  // DSH intersects restrictions. Register the replacement BEFORE removing our own old
  // layer, so a refused update never opens the registry, even for one synchronous tick.
  const changeCapability = (agent, was, command) => {
    if (!was || was.profile === 'full' || typeof was.undo !== 'function') return
    const planning = PLANNING[command.family]
    if (planning && ((was.profile !== 'code' && was.profile !== 'lean') || agent.session.header?.origin === 'subagent' || agent.session.header?.delegationDepth > 0 ||
      resolveProvenAgentScope(agent, options).scopes.includes('automation'))) return
    const tools = serviceOf(agent, 'tools')
    const registered = listedNames(tools)
    if (!registered) return
    // Preset tools can be inherited without appearing in the unscoped root. Keep the
    // original allow-list intact; only reconcile the optional capability entries.
    const live = new Set([...registered, ...was.preset])
    const denied = normalizeWorkerSet(policyOf(agent)?.deny)
    const baseline = PROFILE_TOOLS[was.profile]
    const allow = was.filter.allow.filter(name => {
      if (planning?.includes(name)) return command.enable && (was.initial.has(name) || live.has(name))
      const family = capabilityOf(name)
      return !denied.has(name) && (family === null || baseline.includes(name) || (family !== command.family && live.has(name)))
    })
    if (command.enable) {
      const additions = [...live].filter(name => !allow.includes(name) && (planning
        ? planning.includes(name) && was.visible.includes(name)
        : capabilityOf(name) === command.family))
      if (!additions.length) return
      allow.push(...additions)
    }
    if (allow.length === was.filter.allow.length && allow.every(name => was.filter.allow.includes(name))) return
    if (allow.length < MIN_ALLOWED) return
    const filter = { allow }
    const undo = tools.restrict(filter)
    if (typeof undo !== 'function') return
    try {
      if (globalCount(tools) !== registered.length) { undo(); return }
      was.undo()
    } catch (error) { undo(); throw error }
    installed.set(agent, { ...was, filter, undo, widened: true })
  }

  try {
    requestBrowser = watchBrowserMount(ctx, agent => {
      changeCapability(agent, installed.get(agent), { family: 'browser', enable: true })
    })
  } catch { /* optional lifecycle */ }

  const cwdOf = (agent) => {
    try {
      if (typeof agent.session.cwd === 'string') return agent.session.cwd
      if (typeof agent.session.header?.cwd === 'string') return agent.session.header.cwd
    } catch (e) { /* unreadable session: classify on the task only */ }
    return undefined
  }
  const classify = (agent, text) => {
    if (mode !== 'auto') return mode
    return profileFor({ cwd: cwdOf(agent), text, exists: options.exists })
  }

  // A fresh session whose WORKSPACE already says what it is (a code checkout) is restricted
  // at creation, long before its first step. When the workspace is not decisive, the profile
  // waits for the first human message and is installed in the same synchronous tick, before
  // the first assembly: still a start-of-session decision, never a mid-session switch.
  const onCreated = async (payload) => {
    try {
      const agent = payload === null || payload === undefined ? undefined : payload.agent
      if (agent === null || agent === undefined || decided.has(agent)) return
      if (payload.source === 'resume' && !isBlankResumedSession(agent)) {
        decided.add(agent)
        const schemas = agent.session.requestHeader?.()?.tools
        if (!Array.isArray(schemas) || schemas.length < MIN_ALLOWED || !schemas.every(s => typeof s?.name === 'string')) return
        // agent/created is serial: the host awaits this read before admitting work.
        const profile = await savedProfile(agent.session)
        if (!profile || payload.signal?.aborted) return
        const selected = mode === 'auto' ? profile : mode
        install(agent, selected, '', true, selected === profile ? new Set(schemas.map(s => s.name)) : new Set())
        return
      }
      if (payload.source !== undefined && payload.source !== 'resume' && !FRESH_START_SOURCES.has(payload.source)) { decided.add(agent); return }
      if (alreadyRequested(agent) === true) { decided.add(agent); return }
      const profile = classify(agent, '')
      if (profile === 'full') {
        const wp = policyOf(agent)
        if (wp === null || !Array.isArray(wp.deny) || wp.deny.length === 0) return
        decided.add(agent)
        install(agent, 'full', '', false)
        return
      }
      decided.add(agent)
      install(agent, profile)
    } catch (e) { /* never break agent creation */ }
  }
  const onClaimed = (payload) => {
    try {
      const agent = payload === null || payload === undefined ? undefined : payload.agent
      if (agent === null || agent === undefined || payload.message?.source?.kind !== 'user') return
      const turn = payload.turn
      // Separate user messages can share a turn. Allow standalone specialist
      // commands in order, but keep the first-message guard for other opt-ins.
      const last = lastTurn.get(agent) ?? -1
      const command = capabilityCommand(payload.message)
      const cancelBrowser = command?.family === 'browser' && !command.enable
      const specialist = command && Object.hasOwn(SPECIALISTS, command.family)
      if (Number.isSafeInteger(turn) && turn >= 0 && (turn > last || (turn === last && (specialist || cancelBrowser)))) {
        lastTurn.set(agent, turn)
        if (command) {
          if (command.family === 'browser') requestBrowser?.(agent, turn, command.enable)
          if (!decided.has(agent)) {
            decided.add(agent)
            install(agent, classify(agent, ''))
          }
          changeCapability(agent, installed.get(agent), command)
          return
        }
      }
      if (decided.has(agent)) {
        // Restricted at creation (a code workspace) before any message: when the first human message names a tool the
        // run exists for, the restriction is made again with it, once, while no request has been sent yet.
        const was = installed.get(agent)
        if (was === undefined || was.widened === true) return
        const text = claimedText(payload.message)
        if (text === '') return
        was.widened = true
        // A lesson begins after its chat was made: what was taught since then comes in here too.
        const there = listedNames(serviceOf(agent, 'tools')) ?? []
        const missing = namedTools(text).filter((name) => was.visible.indexOf(name) >= 0)
          .concat(learnedTools().filter((name) => there.indexOf(name) >= 0))
          .filter((name) => was.filter.allow.indexOf(name) < 0)
        if (missing.length === 0 || alreadyRequested(agent) === true) return
        try { if (typeof was.undo === 'function') was.undo() } catch (e) { return }
        if (install(agent, was.profile, text, false) === true) installed.get(agent).widened = true
        else installed.delete(agent)
        return
      }
      const text = claimedText(payload.message)
      if (text === '') return
      decided.add(agent)
      install(agent, classify(agent, text), text)
    } catch (e) { /* never break a turn */ }
  }
  try { ctx.on('agent/created', onCreated) } catch (e) { /* optional seam */ }
  try { ctx.on('agent/inbox/claimed', onClaimed) } catch (e) { /* optional seam */ }
  return { mode, profiles }
}

let harnessPolicyCache = { path: '', mtimeMs: -1, data: null }

/**
 * Reads the active worker policy for a proven DSH scope (`automation` -> `preset:<id>` -> `default`)
 * from `$DSH_HOME/kybernos-workers/harness.json`. Never throws; returns null when absent or empty.
 *
 * @param {{scopes?: string[]}|null|undefined} scopeInfo output of {@link resolveProvenAgentScope}
 * @param {string} [dshHome] optional DSH home override (tests)
 * @returns {{allow: string[], deny: string[]}|null}
 */
export const readHarnessWorkerPolicy = (scopeInfo, dshHome) => {
  try {
    const scopes = scopeInfo !== null && scopeInfo !== undefined && Array.isArray(scopeInfo.scopes) ? scopeInfo.scopes : ['default']
    const root = typeof dshHome === 'string' && dshHome !== '' ? dshHome : (process.env.DSH_HOME || join(homedir(), '.dsh'))
    const filePath = join(root, 'kybernos-workers', 'harness.json')
    const automated = scopes.includes('automation')
    let mtimeMs = -1
    try { mtimeMs = statSync(filePath).mtimeMs } catch (e) {
      if (automated && e.code !== 'ENOENT') return { unavailable: true }
    }
    let parsed = null
    if (mtimeMs < 0) {
      harnessPolicyCache = { path: filePath, mtimeMs: -1, data: null }
    } else if (!automated && harnessPolicyCache.path === filePath && harnessPolicyCache.mtimeMs === mtimeMs) {
      parsed = harnessPolicyCache.data
    } else {
      try { parsed = JSON.parse(readFileSync(filePath, 'utf8')) } catch (e) { parsed = null }
      harnessPolicyCache = { path: filePath, mtimeMs, data: parsed }
    }
    const policies = parsed !== null && typeof parsed === 'object' && parsed.policies !== null && typeof parsed.policies === 'object' ? parsed.policies : null
    if (automated && mtimeMs >= 0 && (!policies || Array.isArray(policies))) return { unavailable: true }
    let allow = []
    let deny = []
    if (policies !== null) {
      for (const sc of scopes) {
        const pol = policies[sc]
        if (automated && pol !== undefined && (!pol || typeof pol !== 'object' || Array.isArray(pol))) return { unavailable: true }
        if (pol !== null && pol !== undefined && typeof pol === 'object') {
          const a = Array.isArray(pol.allow) ? pol.allow : []
          const d = Array.isArray(pol.deny) ? pol.deny : []
          // A task-specific exception must not override a broader revocation.
          if (automated) {
            if (pol.deny !== undefined && (!Array.isArray(pol.deny) || pol.deny.some(name => typeof name !== 'string' || !name))) return { unavailable: true }
            for (const worker of d) deny.push(worker)
            continue
          }
          if (a.length > 0 || d.length > 0) { allow = a.slice(); deny = d.slice(); break }
        }
      }
    }
    if (automated) return deny.length ? { allow: [], deny: [...new Set(deny)] } : null
    // Also expose the user's explicitly selected Composer external worker (if not denied by scope policy).
    try {
      const activePath = join(root, 'kybernos-workers', 'active-worker.json')
      if (existsSync(activePath)) {
        const active = JSON.parse(readFileSync(activePath, 'utf8'))
        const toolName = normalizeWorkerTool(active?.toolName ?? active?.driverId)
        const deniedSet = normalizeWorkerSet(deny)
        if (toolName !== null && !deniedSet.has(toolName) && allow.indexOf(toolName) < 0) allow.push(toolName)
      }
    } catch (e) { /* missing or unreadable active-worker.json is ignored */ }
    if (allow.length > 0 || deny.length > 0) return { allow, deny }
  } catch (e) { /* missing or unreadable harness policy degrades to default */ }
  return null
}

/**
 * Execution-time revocation guard for delegated external workers (`tools/pre-execute`).
 * Complements the start-of-session single-pass `tools.restrict()` filter so revoking a worker also blocks
 * the next delegation in an already-open session or an unrestricted (`full`) session without mutating the
 * prompt prefix or spawning a subprocess.
 *
 * @param {object} ctx the plugin's cordis host context
 * @param {{workerPolicyFor?: (agent: object, scopeInfo: object) => ({allow?: string[], deny?: string[]}|null), automationScope?: (agent: object) => string|boolean|null|undefined}} [options]
 * @returns {boolean} true when the listener was installed
 */
export function mountWorkerExecutionGuard(ctx, options = {}) {
  if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') return false
  if (typeof options.workerPolicyFor !== 'function') return false
  try {
    ctx.on('tools/pre-execute', async (exec, next) => {
      try {
        if (exec !== null && exec !== undefined && isWorkerTool(exec.name)) {
          const scopeInfo = resolveProvenAgentScope(exec.agent, options)
          const policy = options.workerPolicyFor(exec.agent, scopeInfo)
          if (policy?.unavailable === true) return { kind: 'deny', reason: 'Automation worker policy unavailable.' }
          const denied = policy !== null && policy !== undefined ? normalizeWorkerSet(policy.deny) : new Set()
          if (denied.has(exec.name)) {
            return {
              kind: 'deny',
              reason: 'Worker tool "' + exec.name + '" is disabled for scope "' + scopeInfo.scope + '" by the current Workers policy.',
            }
          }
        }
      } catch (e) { /* never block unrelated tools on a policy read failure */ }
      return next()
    })
    return true
  } catch (e) { return false }
}
