// The tools an AI Agent Team's mission on the cloud computer is NOT offered (2026-12-09). Every model call of every role carries the description of every tool it is offered:
// 112 tools on the computer, about 131,000 characters (some 33,000 tokens) per call, measured on the real image with play-team.mjs, for a mission that writes a report.
// A team mission works on files, the web and the person's connected apps; the house's own records (CRM, data, shop, automations, memory upkeep, skills upkeep, the plugin manager,
// the dashboard…) are Kaby's daily work, not a mission's, so they are taken out of the lead's and its roles' lists. A member also loses what starts or steers other agents:
// only the lead runs the team. Pure: the host applies it to each agent of a team mission (`agent.ctx.tools.restrict`).

/** Families left out by their name's start. */
const PREFIXES = ['crm_', 'db_', 'records_', 'module_', 'shop_', 'field_', 'schedule_', 'automation_', 'lesson_', 'self_review_', 'initiative_', 'kaby_assets_']
/** Single tools left out. */
const NAMES = new Set([
  'object_define', 'relation_add', 'view_save', 'dashboard_share', 'kybernos_dashboard', 'front_desk', 'enregistrer_entree', 'modeliser',
  'memory_tidy', 'memory_suggest', 'memory_write', 'instructions_suggest', 'skill_improve', 'skill_propose', 'skill_scout', 'plugin_manager', 'relancer_dsh',
  'kaby_account', 'kaby_journal', 'session_msg_propose', 'cloud_computer_task', 'react', 'create_goal', 'get_goal', 'update_goal', 'site_remove',
])
/** What only the lead keeps: starting, listing and steering the roles. */
const LEAD_ONLY = new Set(['subagent', 'subagent_fork', 'interrupt_agent', 'list_agents', 'list_subagent_models', 'send_message', 'workflow'])

/** Of the tool names an agent is offered, those to take out: `member` is true for a role started by the lead. Never a name that is not in `names`. */
export function teamDeny (names, { member = false } = {}) {
  const out = []
  for (const n of Array.isArray(names) ? names : []) {
    if (typeof n !== 'string' || n === '') continue
    if (NAMES.has(n) || PREFIXES.some((p) => n.startsWith(p)) || (member && LEAD_ONLY.has(n))) out.push(n)
  }
  return out
}
