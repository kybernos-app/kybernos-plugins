// What the person lets each of their AI agents do: a pause, rules (yes, ask, no) and a monthly budget, applied on the host before a tool runs. The team page used to show such settings without applying them.
//
//   limits   `kybernos/agent-limits.json`   { version, agents: { <id>: { paused?: { at, all?, born? }, manager?: string | null, rules?: { <kind>: 'ask' | 'no' }, budget?: { usd, then: 'stop' | 'ask' } } } }   written by the person's page only
//   spend    `kybernos/agent-spend.json`    { version, month, agents: { <id>: { usd, tokens, unpriced, extra } } }   what each agent used this month, counted as its answers are written
//
// An agent is an entry of Agent Team (a `kyber.yml`), by its id. These settings are NOT in that file on purpose: it is a definition that is copied, shared and that an agent may be asked to edit, while
// nothing an agent does may move its own limits. Both files are named among the approval doors (approval-guard.mjs), and the route that writes them needs the person's own page.
//
// The manager is the person who answers for the agent. Nothing written: the owner of this computer. A name: somebody else. null: nobody, and the agent then does nothing until there is one again.
//
// An agent with nothing set is as before: nothing here asks or refuses. A session may belong to several agents (a role of one team started from another's conversation): the strictest answer holds.
//
// No I/O here but `load` / `save`; index.js finds which agents a session works for, and asks the person.

export const KINDS = Object.freeze(['send', 'pay', 'remove', 'change', 'files', 'commands', 'web', 'screen', 'machine'])
const MODES = ['yes', 'ask', 'no']
// Denials only: removing one never grants a capability the session lacks.
export const INTERNAL_TOOLS = Object.freeze(['read', 'glob', 'grep', 'write', 'edit', 'apply_patch', 'bash', 'web_search', 'web_fetch', 'subagent', 'subagent_fork', 'connections_execute'])
const AGENT_ID = /^[a-z0-9][a-z0-9-]{0,62}$/
/** One yes past the budget lets the agent go on for this share of it, then it asks again. */
export const EXTRA_SHARE = 0.25
const AGENTS_MAX = 500

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const amount = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

export const isAgentId = (v) => typeof v === 'string' && AGENT_ID.test(v) && v !== 'kaby' && v !== 'default'

/** One agent's limits as kept: only what differs from « as before ». */
export function normalizeLimit (given) {
  const g = plain(given) ? given : {}
  const out = {}
  if (plain(g.paused)) out.paused = { at: amount(g.paused.at), ...(g.paused.all === true ? { all: true } : {}), ...(g.paused.born === true ? { born: true } : {}) }
  if (g.manager === null) out.manager = null; else if (typeof g.manager === 'string' && g.manager.trim() !== '') out.manager = g.manager.replace(/\s+/g, ' ').trim().slice(0, 80)
  const rules = Object.fromEntries(KINDS.filter((k) => plain(g.rules) && (g.rules[k] === 'ask' || g.rules[k] === 'no')).map((k) => [k, g.rules[k]]))
  if (Object.keys(rules).length > 0) out.rules = rules
  const blocked = INTERNAL_TOOLS.filter(name => Array.isArray(g.blockedTools) && g.blockedTools.includes(name))
  if (blocked.length) out.blockedTools = blocked
  if (plain(g.budget) && amount(g.budget.usd) > 0) out.budget = { usd: Math.min(g.budget.usd, 1e6), then: g.budget.then === 'ask' ? 'ask' : 'stop' }
  return out
}

// ── which rule a call meets ─────────────────────────────────────────────────────────────────────────────────

const VERBS = [
  ['pay', /^(?:pay|pays|charge|refund|payout|purchase|buy|checkout|transfer|subscribe)$/],
  ['remove', /^(?:delete|remove|trash|purge|destroy|cancel|revoke|unpublish|archive|drop)$/],
  ['send', /^(?:send|reply|forward|post|publish|tweet|message|invite|comment|share|call|dial|sms|notify|broadcast|dm|email)$/],
]
const READS = /^(?:get|list|search|fetch|find|read|retrieve|query|count|view|lookup|check|download|describe)$/
/** The kind of an action from the words of its name; null for one that only reads. `GMAIL_SEND_EMAIL` sends, `GMAIL_FETCH_EMAILS` reads. */
export function kindOfAction (name) {
  const words = String(name ?? '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  // The verb is what counts: « list comments » reads. Without a reading verb, the first word that acts says what it is.
  const read = words.findIndex((w) => READS.test(w))
  const acts = words.findIndex((w) => VERBS.some(([, re]) => re.test(w)))
  if (read >= 0 && (acts < 0 || read < acts)) return null
  if (acts >= 0) return VERBS.find(([, re]) => re.test(words[acts]))[0]
  return 'change'
}

const COMMANDS = new Set(['bash', 'pwsh', 'terminal_send', 'terminal_open', 'android_shell'])
const FILES = new Set(['write', 'edit', 'apply_patch'])
const WEB = new Set(['web_fetch', 'web_search'])
/** What an agent notes for itself, or how it organises its work: never the subject of a rule. */
const INNER = /^(?:memory|lesson|team_task|goal|todo|subagent|workflow|session|job)(?:_|$)/
const OWN = Object.freeze({ site_publish: 'send', site_remove: 'remove', phone_open: 'send', create_image: 'pay', create_video: 'pay', create_audio: 'pay' })
/**
 * The rule a call meets (`KINDS`), or null when no rule is about it: a reading, a sub-agent, a note to itself. `safe(name)` says a tool only reads.
 * @param {string} name @param {any} args @param {{ safe?: (name: string) => boolean }} [io]
 */
export function kindOf (name, args, { safe = () => false } = {}) {
  const a = plain(args) ? args : {}
  if (COMMANDS.has(name)) return 'commands'
  if (FILES.has(name)) return 'files'
  if (name === 'str_replace_editor') return a.command === 'view' ? null : 'files'
  if (WEB.has(name) || name.startsWith('mcp__playwright-mcp__')) return 'web'
  if (name.startsWith('mcp__cua-driver-mcp__') || name.startsWith('android_')) return 'screen'
  if (/^(?:cloud_computer|computer|gpu)_/.test(name)) return /_(?:list|status|read|look|get)$/.test(name) ? null : 'machine'
  if (Object.hasOwn(OWN, name)) return OWN[name]
  if (name === 'connections_execute') return kindOfAction(String(a.tool_slug ?? '').split('_').slice(1).join('_'))
  if (name.startsWith('mcp__')) return safe(name) ? null : kindOfAction(name.split('__').slice(2).join('_'))
  if (safe(name) || INNER.test(name)) return null
  return kindOfAction(name)
}

// ── the limits and the spend ────────────────────────────────────────────────────────────────────────────────

const monthOf = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') }

/** `files`: `{ limits: { load, save }, spend: { load, save } }`; `load` gives the parsed file, null when there is none, and throws when it cannot be read. */
export function createAgentLimits ({ files, now = Date.now }) {
  let spend = null

  /** The limits, read each time (a small file): the page may have changed them a second ago. A file that cannot be read is said (`broken`), never taken for « no limit ». */
  const read = () => {
    try {
      const v = files.limits.load()
      if (v === null) return { agents: {}, broken: false }
      if (!plain(v) || !plain(v.agents)) return { agents: {}, broken: true }
      return { agents: Object.fromEntries(Object.entries(v.agents).filter(([id]) => isAgentId(id)).map(([id, l]) => [id, normalizeLimit(l)])), broken: false }
    } catch (e) { return { agents: {}, broken: true } }
  }
  const book = () => {
    if (spend === null) { let v = null; try { v = files.spend.load() } catch (e) { v = null } spend = plain(v) && plain(v.agents) && typeof v.month === 'string' ? { month: v.month, agents: v.agents } : { month: monthOf(now()), agents: {} } }
    if (spend.month !== monthOf(now())) spend = { month: monthOf(now()), agents: {} }
    return spend
  }
  const spentOf = (id) => { const s = book().agents[id]; return { usd: amount(s?.usd), tokens: amount(s?.tokens), unpriced: amount(s?.unpriced), extra: amount(s?.extra) } }
  const keep = () => { try { files.spend.save({ version: 1, ...spend }) } catch (e) { /* counted in memory until the next write */ } }

  const over = (id, l) => l.budget !== undefined && spentOf(id).usd >= l.budget.usd + spentOf(id).extra

  return {
    /** What the page shows. */
    view () {
      const { agents, broken } = read()
      const ids = new Set([...Object.keys(agents), ...Object.keys(book().agents)])
      return { ok: true, month: book().month, broken, agents: Object.fromEntries([...ids].filter(isAgentId).map((id) => [id, { ...(agents[id] ?? {}), spent: spentOf(id), over: over(id, agents[id] ?? {}) }])) }
    },
    /** One change by the person: `{ id, paused?: boolean, manager?: 'owner' | name | null, rules?: { kind: mode }, budget?: { usd, then } | null }`, or `{ all: 'pause' | 'resume', ids }`. */
    set (body) {
      const { agents, broken } = read()
      if (broken) return { ok: false, error: 'unreadable' }
      if (!plain(body)) return { ok: false, error: 'invalid_request' }
      if (body.all === 'pause' || body.all === 'resume') {
        const ids = body.all === 'pause' ? (Array.isArray(body.ids) ? body.ids.filter(isAgentId) : []) : Object.keys(agents)
        for (const id of ids) {
          const l = agents[id] ?? {}
          // « Resume all » gives back what « Pause all » took: an agent the person had paused on its own stays paused.
          if (body.all === 'pause') { if (l.paused === undefined) agents[id] = { ...l, paused: { at: now(), all: true } } } else if (l.paused?.all === true) { const { paused, ...rest } = l; agents[id] = rest }
        }
      } else {
        if (!isAgentId(body.id)) return { ok: false, error: 'invalid_request' }
        const l = { ...(agents[body.id] ?? {}) }
        if (body.tool !== undefined || body.blocked !== undefined) {
          if (!INTERNAL_TOOLS.includes(body.tool) || typeof body.blocked !== 'boolean') return { ok: false, error: 'invalid_request' }
          const names = new Set(l.blockedTools)
          if (body.blocked) names.add(body.tool); else names.delete(body.tool)
          l.blockedTools = [...names]
        }
        if (body.paused !== undefined) {
          if (typeof body.paused !== 'boolean') return { ok: false, error: 'invalid_request' }
          if (body.paused) l.paused = { at: now() }; else delete l.paused
        }
        if (body.manager !== undefined) {
          // `owner` is the way back to « nothing written »: the owner of this computer
          if (body.manager !== null && (typeof body.manager !== 'string' || body.manager.trim() === '')) return { ok: false, error: 'invalid_request' }
          if (body.manager === 'owner') delete l.manager; else l.manager = body.manager
        }
        if (body.rules !== undefined) {
          if (!plain(body.rules) || Object.entries(body.rules).some(([k, m]) => !KINDS.includes(k) || !MODES.includes(m))) return { ok: false, error: 'invalid_request' }
          l.rules = { ...(l.rules ?? {}), ...body.rules }
        }
        if (body.budget !== undefined) {
          if (body.budget !== null && (!plain(body.budget) || amount(body.budget.usd) === 0)) return { ok: false, error: 'invalid_request' }
          if (body.budget === null) delete l.budget; else l.budget = body.budget
        }
        agents[body.id] = normalizeLimit(l)
      }
      const kept = Object.fromEntries(Object.entries(agents).filter(([, l]) => Object.keys(l).length > 0))
      if (Object.keys(kept).length > AGENTS_MAX) return { ok: false, error: 'too_many' }
      try { files.limits.save({ version: 1, agents: kept }) } catch (e) { return { ok: false, error: 'not_saved' } }
      return this.view()
    },
    /** An agent somebody's words just made starts paused: the person starts it when they have read it. Only a pause is added, and only to an agent nothing was ever set for. */
    born (id) {
      const { agents, broken } = read()
      if (broken || !isAgentId(id) || agents[id] !== undefined || Object.keys(agents).length >= AGENTS_MAX) return false
      try { files.limits.save({ version: 1, agents: { ...agents, [id]: { paused: { at: now(), born: true } } } }); return true } catch (e) { return false }
    },
    /** An agent the person deleted: its rules and its budget go with it. A pause stays under its id, so that one made later with the same name, or this one taken back from the trash, never starts with nothing set. */
    gone (id) {
      const { agents, broken } = read()
      if (broken || !isAgentId(id) || agents[id] === undefined) return false
      try { files.limits.save({ version: 1, agents: { ...agents, [id]: { paused: { at: now(), born: true } } } }); return true } catch (e) { return false }
    },
    /** What an answer of a model cost, for each agent it was made for. `usd` null: no known price, its tokens are counted apart. */
    note (ids, { usd, tokens }) {
      const b = book()
      for (const id of ids) {
        if (!isAgentId(id)) continue
        const s = spentOf(id)
        b.agents[id] = { usd: s.usd + amount(usd), tokens: s.tokens + amount(tokens), unpriced: s.unpriced + (usd === null ? amount(tokens) : 0), extra: s.extra }
      }
      if (ids.length > 0) keep()
    },
    /** The person said yes past the budget: a little more, then it asks again. */
    extend (id) {
      const l = read().agents[id]
      if (l?.budget === undefined) return
      const s = spentOf(id)
      book().agents[id] = { ...s, extra: Math.max(0, s.usd - l.budget.usd) + l.budget.usd * EXTRA_SHARE }
      keep()
    },
    /**
     * May these agents do this? `{ go: 'yes' }`, or `{ go: 'no' | 'ask', id, why }`, `why` being `unreadable`, `paused`, `manager`, `budget` or a kind. Without `kind`, whether they may start or go on at all.
     */
    check (ids, kind = null, { tool, trial = false } = {}) {
      if (ids.length === 0) return { go: 'yes' }
      const { agents, broken } = read()
      if (broken) return { go: 'no', id: ids[0], why: 'unreadable' }
      const of = ids.map((id) => [id, agents[id] ?? {}])
      const first = (test) => of.find(([id, l]) => test(l, id))?.[0]
      let id = first((l) => l.paused !== undefined)
      if (!trial && id !== undefined) return { go: 'no', id, why: 'paused' }
      id = first((l) => l.manager === null)
      if (id !== undefined) return { go: 'no', id, why: 'manager' }
      id = first((l, x) => over(x, l) && (trial || l.budget.then === 'stop'))
      if (id !== undefined) return { go: 'no', id, why: 'budget' }
      id = first(l => l.blockedTools?.includes(tool))
      if (id !== undefined) return { go: 'no', id, why: 'tool' }
      if (kind !== null) { id = first((l) => l.rules?.[kind] === 'no'); if (id !== undefined) return { go: 'no', id, why: kind } }
      id = first((l, x) => over(x, l))
      if (id !== undefined) return { go: 'ask', id, why: 'budget' }
      if (kind !== null) { id = first((l) => l.rules?.[kind] === 'ask'); if (id !== undefined) return { go: 'ask', id, why: kind } }
      return { go: 'yes' }
    },
  }
}

// ── whose work a session is ─────────────────────────────────────────────────────────────────────────────────

/**
 * The agents a sub-agent works for, from the name its lead gave it: `<team>-<role>` or `[<team>] …` (what the teams' protocol asks for), else the exact id of a role of a team this chat turned on.
 * `teams`: `[{ id, roles: [id] }]`, `active`: the ids this chat turned on.
 */
export function agentsOfName (name, { teams, active }) {
  const n = String(name ?? '').trim().toLowerCase()
  if (n === '') return []
  const tag = /^\[([a-z0-9-]+)\]/.exec(n)?.[1]
  // The longest id first: « shop » must not take what « shop-support-lead » gave to « shop-support ».
  const named = teams.filter((t) => t.id === tag || t.id === n || n.startsWith(t.id + '-') || n.startsWith(t.id + ':')).sort((a, b) => b.id.length - a.id.length)[0]
  if (named !== undefined) return [named.id]
  return teams.filter((t) => active.includes(t.id) && t.roles.some((r) => String(r).toLowerCase() === n)).map((t) => t.id)
}

// ── the words ───────────────────────────────────────────────────────────────────────────────────────────────

const ACTS = {
  tool: ['use this internal tool', 'utiliser cet outil interne'],
  send: ['send or publish something', 'envoyer ou publier quelque chose'], pay: ['spend money', 'dépenser de l’argent'], remove: ['delete something', 'supprimer quelque chose'], change: ['change something in an app', 'modifier quelque chose dans une app'],
  files: ['change a file on this computer', 'modifier un fichier sur cet ordinateur'], commands: ['run a command', 'lancer une commande'], web: ['use the web', 'aller sur le web'], screen: ['use the screen', 'utiliser l’écran'], machine: ['use a cloud computer', 'utiliser un ordinateur cloud'],
}
const SPENT = [' has used its budget for this month. Let it go on a little?', ' a utilisé son budget du mois. Le laisser continuer un peu ?']
/** Why the person is asked, for the card and « To approve ». */
export const askText = (name, why, shown) => (why === 'budget'
  ? { en: name + SPENT[0], fr: name + SPENT[1] }
  : { en: name + ' wants to ' + ACTS[why][0] + ': ' + shown, fr: name + ' veut ' + ACTS[why][1] + ' : ' + shown })
/** What the agent is told. */
export const refusal = (name, why) => {
  const said = why === 'paused' ? name + ' is paused by the person: it does nothing until they start it again.'
    : why === 'manager' ? name + ' has no human manager: it does nothing until the person names one.'
    : why === 'budget' ? name + ' has used its budget for this month.'
      : why === 'unreadable' ? 'The limits the person set for ' + name + ' cannot be read right now, so nothing is done.'
        : 'The person does not let ' + name + ' ' + ACTS[why][0] + '.'
  return 'NOT DONE. ' + said + ' Do not try another way and do not try again: ' + (KINDS.includes(why) ? 'go on without it, and say so in your answer.' : 'stop here and say so in one short sentence.')
}
