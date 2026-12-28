// What the person lets their AI agents do with each app, tool and connector (the module « Apps »): who may use it, and for each action « allowed », « ask me first » or « off ».
//
//   rules   `kybernos/app-rules.json`   { version, apps: { <key>: { who?: 'pick', pick?: [<agent id> | 'kaby'], writes?: 'ask', acts?: { <action>: 'yes' | 'ask' | 'no' }, title?, about? } }, news?: 'off', fresh?: 'yes' }   written by the person's page only
//   calls   `kybernos/app-calls.json`   { version, days: { 'YYYY-MM-DD': { <key>: n } }, last: [{ k, a, by, at, ok }] }   what was used: names only, never what was sent nor what came back
//
// A key says where an action comes from: `app:gmail` (an app connected through Kybernos or Composio), `mcp:tavily` (an MCP server), `api:velo-parts` (an OpenAPI connector), `web` (Web Search).
// Nothing written: as before. « Allowed » never goes past the other gates: a chat that asks before it acts still asks. A rule of the agent itself (agent-limits.mjs) holds too: the strictest answer wins.
//
// The names of the apps and of the API connectors are known by kybernos-composio (`Symbol.for('kybernos.appNames')`); without it, the first word of an action is its app.
import { kindOfAction } from './agent-limits.mjs'
import { isConnectionId } from './connections.mjs'

const MODES = ['yes', 'ask', 'no']
const KEY = /^(?:web|(?:app|mcp|api|learn|src):[a-z0-9_][a-z0-9_.-]{0,79})$/i
const ACTION = /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,159}$/
const AGENT = /^[a-z0-9][a-z0-9-]{0,62}$/
const BAD = new Set(['__proto__', 'constructor', 'prototype'])
const personalId = id => typeof id === 'string' && /^ca_[A-Za-z0-9_-]{1,120}$/.test(id)
const accountId = id => isConnectionId(id) ? id.toLowerCase() : personalId(id) ? id : null
const APPS_MAX = 500
const ACTS_MAX = 600
const LAST_MAX = 1000
const DAYS_MAX = 30
/** The bundle's own servers: what they do is ruled by the agent's page, and they are not apps of the person. */
const OWN_SERVERS = new Set(['playwright-mcp', 'cua-driver-mcp', 'chrome-devtools-mcp'])

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '')
export const isAppKey = (v) => typeof v === 'string' && KEY.test(v) && !BAD.has(v.split(':').pop())
const isAction = (v) => typeof v === 'string' && ACTION.test(v) && !BAD.has(v)

/** One app's rules as kept: only what differs from « as before ». */
export function normalizeRule (given) {
  const g = plain(given) ? given : {}
  const out = {}
  // An unreadable restriction must never turn into unrestricted access.
  if (g.accounts !== undefined) {
    if (!plain(g.accounts) || Object.entries(g.accounts).some(([id, account]) => !AGENT.test(id) || BAD.has(id) || !accountId(account))) throw new Error('Invalid account restriction')
    if (Object.keys(g.accounts).length) out.accounts = g.accounts
  }
  if (g.who === 'pick') { out.who = 'pick'; out.pick = [...new Set((Array.isArray(g.pick) ? g.pick : []).filter((x) => typeof x === 'string' && AGENT.test(x)))].slice(0, 500) }
  if (g.writes === 'ask') out.writes = 'ask'
  const acts = Object.entries(plain(g.acts) ? g.acts : {}).filter(([a, m]) => isAction(a) && MODES.includes(m)).slice(0, ACTS_MAX)
  if (acts.length > 0) out.acts = Object.fromEntries(acts)
  if (text(g.title, 60) !== '') out.title = text(g.title, 60)
  if (text(g.about, 240) !== '') out.about = text(g.about, 240)
  return out
}

// ── what a call uses ────────────────────────────────────────────────────────────────────────────────────────

const argsOf = (v) => { if (typeof v === 'string') { try { v = JSON.parse(v) } catch (e) { return {} } } return plain(v) ? v : {} }
const wordsAfter = (slug, app) => (slug.toLowerCase().startsWith(app + '_') ? slug.slice(app.length + 1) : slug.split('_').slice(1).join('_'))

/**
 * The app actions a call runs: `[{ key, act, write }]`, empty for a call that is about no app. `key: 'app:*'` is a program that can run any connected app without saying which.
 * @param {string} name @param {any} given @param {{ names?: { app?: (slug: string) => string, api?: (tool: string) => { name: string, id: string, write: boolean } | null }, safe?: (name: string) => boolean }} [io]
 */
export function usesOf (name, given, { names = {}, safe = () => false } = {}) {
  const args = argsOf(given)
  const action = (raw) => {
    const slug = String(raw ?? '').trim()
    if (!isAction(slug)) return null
    let app = ''
    try { app = String(names.app?.(slug) ?? '') } catch (e) { app = '' }
    if (app === '') app = slug.split('_')[0]
    app = app.toLowerCase()
    return { key: 'app:' + app, act: slug.toUpperCase(), write: kindOfAction(wordsAfter(slug, app)) !== null }
  }
  if (name === 'web_search') return [{ key: 'web', act: 'web_search', write: false }]
  if (name === 'connections_execute') {
    const use = action(args.tool_slug)
    if (use && isConnectionId(args.connection_id)) use.account = args.connection_id.toLowerCase()
    return use ? [use] : []
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name)
  if (mcp !== null) {
    if (/^COMPOSIO_(?:MULTI_)?EXECUTE_TOOLS?$/i.test(mcp[2])) return (Array.isArray(args.tools) ? args.tools : [args]).map(t => {
      const entry = argsOf(t), use = action(entry.tool_slug)
      if (use && mcp[1] === 'composio' && mcp[2] === 'COMPOSIO_MULTI_EXECUTE_TOOL' && Array.isArray(args.tools) && personalId(entry.connected_account_id)) use.account = entry.connected_account_id
      return use
    }).filter(Boolean)
    if (/^COMPOSIO_REMOTE_/i.test(mcp[2])) return [{ key: 'app:*', act: mcp[2].toUpperCase(), write: true }]
    if (/^COMPOSIO_/i.test(mcp[2]) || OWN_SERVERS.has(mcp[1])) return []
    const key = 'mcp:' + mcp[1]
    const uses = isAppKey(key) && isAction(mcp[2]) ? [{ key, act: mcp[2], write: !safe(name) && kindOfAction(mcp[2]) !== null }] : []
    if (mcp[1] === 'composio' && isAction(mcp[2])) uses.push(action(mcp[2]))
    return uses
  }
  if (name.startsWith('api_')) {
    let own = null
    try { own = names.api?.(name) ?? null } catch (e) { own = null }
    return own !== null && isAppKey('api:' + own.name) ? [{ key: 'api:' + own.name, act: own.id, write: own.write === true }] : []
  }
  return []
}

// ── the rules and the calls ─────────────────────────────────────────────────────────────────────────────────

const dayOf = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

/** `files`: `{ rules: { load, save }, calls: { load, save } }`, as agent-limits' `jsonFile`. */
export function createAppRules ({ files, now = Date.now }) {
  let book = null
  /** Read each time: the page may have changed them a second ago. A file that cannot be read is said (`broken`), never taken for « no rule ». */
  const read = () => {
    try {
      const v = files.rules.load()
      if (v === null) return { apps: {}, broken: false }
      if (!plain(v) || !plain(v.apps)) return { apps: {}, broken: true }
      return { apps: Object.fromEntries(Object.entries(v.apps).filter(([k]) => isAppKey(k)).map(([k, r]) => [k, normalizeRule(r)])), news: v.news === 'off' ? 'off' : undefined, fresh: v.fresh === 'yes' ? 'yes' : undefined, broken: false }
    } catch (e) { return { apps: {}, broken: true } }
  }
  const calls = () => {
    if (book === null) { let v = null; try { v = files.calls.load() } catch (e) { v = null } book = plain(v) && plain(v.days) && Array.isArray(v.last) ? { days: v.days, last: v.last } : { days: {}, last: [] } }
    return book
  }
  const save = (s) => { const { broken, ...rest } = s; files.rules.save({ version: 1, ...rest, apps: Object.fromEntries(Object.entries(s.apps).filter(([, r]) => Object.keys(r).length > 0)) }) }
  const fresh = () => { const from = dayOf(now() - (DAYS_MAX - 1) * 86400000); const b = calls(); for (const d of Object.keys(b.days)) if (d < from) delete b.days[d]; return b }

  return {
    /** What the page shows. `n`: how many calls in 30 days, by key. */
    view () {
      const s = read()
      const b = fresh()
      const n = {}
      for (const d of Object.values(b.days)) if (plain(d)) for (const [k, v] of Object.entries(d)) if (isAppKey(k) && Number.isFinite(v)) n[k] = (n[k] ?? 0) + v
      return { ok: true, broken: s.broken, apps: s.apps, news: s.news !== 'off', fresh: s.fresh === 'yes' ? 'yes' : 'ask', n, last: b.last.slice(0, 300) }
    },
    /** One change by the person: `{ key, who?, pick?, writes?, acts?: { action: mode }, title?, about?, gone?: true }`, or `{ news }`, `{ fresh }` for every app. */
    set (body) {
      const s = read()
      if (s.broken) return { ok: false, error: 'unreadable' }
      if (!plain(body)) return { ok: false, error: 'invalid_request' }
      if (body.key === undefined) {
        if (typeof body.news !== 'boolean' && !['yes', 'ask'].includes(body.fresh)) return { ok: false, error: 'invalid_request' }
        if (typeof body.news === 'boolean') s.news = body.news ? undefined : 'off'
        if (body.fresh !== undefined) s.fresh = body.fresh === 'yes' ? 'yes' : undefined
      } else {
        if (!isAppKey(body.key)) return { ok: false, error: 'invalid_request' }
        const was = s.apps[body.key] ?? {}
        const next = { ...was }
        if (body.account !== undefined) {
          const { agent, account } = body
          if (!body.key.startsWith('app:') || typeof agent !== 'string' || !AGENT.test(agent) || BAD.has(agent) || (account !== null && !accountId(account))) return { ok: false, error: 'invalid_request' }
          next.accounts = { ...was.accounts }
          if (account === null) delete next.accounts[agent]
          else next.accounts[agent] = accountId(account)
          if (Object.keys(next.accounts).length > 500) return { ok: false, error: 'too_many' }
        }
        if (body.who !== undefined) { if (!['all', 'pick'].includes(body.who)) return { ok: false, error: 'invalid_request' }; if (body.who === 'all') { delete next.who; delete next.pick } else next.who = 'pick' }
        if (body.pick !== undefined) { if (!Array.isArray(body.pick) || body.pick.some((x) => typeof x !== 'string' || !AGENT.test(x))) return { ok: false, error: 'invalid_request' }; next.pick = body.pick }
        if (body.writes !== undefined) { if (!['ask', 'yes'].includes(body.writes)) return { ok: false, error: 'invalid_request' }; if (body.writes === 'ask') next.writes = 'ask'; else delete next.writes }
        if (body.acts !== undefined) { if (!plain(body.acts) || Object.entries(body.acts).some(([a, m]) => !isAction(a) || !MODES.includes(m))) return { ok: false, error: 'invalid_request' }; next.acts = { ...(was.acts ?? {}), ...body.acts } }
        for (const f of ['title', 'about']) if (body[f] !== undefined) { if (typeof body[f] !== 'string') return { ok: false, error: 'invalid_request' }; next[f] = body[f] }
        if (body.gone === true) delete s.apps[body.key]; else s.apps[body.key] = normalizeRule(next)
        if (Object.keys(s.apps).length > APPS_MAX) return { ok: false, error: 'too_many' }
      }
      try { save(s) } catch (e) { return { ok: false, error: 'not_saved' } }
      return this.view()
    },
    /** May these agents (Kaby when none) run this? `{ go: 'yes' }`, or `{ go: 'no' | 'ask', why, use }`, `why` being `unreadable`, `access`, `off` or `ask`. */
    check (uses, ids) {
      if (uses.length === 0) return { go: 'yes' }
      const s = read()
      if (s.broken) return { go: 'no', why: 'unreadable', use: uses[0] }
      const by = ids.length > 0 ? ids : ['kaby']
      let ask = null
      for (const use of uses) {
        if (use.key === 'app:*') {
          if (Object.values(s.apps).some(r => by.some(id => Object.hasOwn(r.accounts ?? {}, id)))) return { go: 'no', why: 'account', use }
          // It does not say what it runs: with any app under a rule, the person looks at it first.
          if (Object.entries(s.apps).some(([k, r]) => k.startsWith('app:') && (r.who === 'pick' || r.writes === 'ask' || Object.values(r.acts ?? {}).some((m) => m !== 'yes')))) ask ??= use
          continue
        }
        const r = s.apps[use.key]
        if (r === undefined) continue
        if (by.some(id => Object.hasOwn(r.accounts ?? {}, id) && accountId(r.accounts[id]) !== use.account)) return { go: 'no', why: 'account', use }
        if (r.who === 'pick' && !by.every((x) => (r.pick ?? []).includes(x))) return { go: 'no', why: 'access', use }
        const mode = r.acts?.[use.act] ?? (use.write && r.writes === 'ask' ? 'ask' : 'yes')
        if (mode === 'no') return { go: 'no', why: 'off', use }
        if (mode === 'ask') ask ??= use
      }
      return ask === null ? { go: 'yes' } : { go: 'ask', why: 'ask', use: ask }
    },
    /** What was used: the name of the action, who asked for it and whether it worked. */
    note (uses, { by, ok }) {
      const real = uses.filter((u) => isAppKey(u.key))
      if (real.length === 0) return
      const b = fresh()
      const day = (b.days[dayOf(now())] ??= {})
      for (const u of real) { day[u.key] = (day[u.key] ?? 0) + 1; b.last.unshift({ k: u.key, a: u.act, ...(accountId(u.account) ? { account: u.account } : {}), by: text(by, 80), at: now(), ok: ok === true }) }
      b.last.length = Math.min(b.last.length, LAST_MAX)
      try { files.calls.save({ version: 1, days: b.days, last: b.last }) } catch (e) { /* counted in memory until the next write */ }
    },
  }
}

/** « GMAIL_SEND_EMAIL » in words, for the card and the answer. */
export const actWords = (use) => { const app = use.key.split(':').pop(); const a = String(use.act); const words = (use.key.startsWith('app:') && use.key !== 'app:*' ? wordsAfter(a, app) : a).replace(/[_-]+/g, ' ').trim().toLowerCase(); return words === '' ? a : words }
const both = (fr, en) => ({ en, fr })
export const askWords = (title, who, use, shown) => both(`${title} : ${who} veut lancer « ${actWords(use)} ». ${shown}`, `${title}: ${who} wants to run « ${actWords(use)} ». ${shown}`)
export const refusalWords = (title, who, v) => 'NOT DONE. ' + (v.why === 'account' ? 'An explicit permitted account is required for ' + title + '. No default account can be used.' : v.why === 'access' ? 'The person does not let ' + who + ' use ' + title + '.' : v.why === 'off' ? 'The person turned « ' + actWords(v.use) + ' » off in ' + title + ', for every agent.' : v.why === 'refused' ? 'The person said no to « ' + actWords(v.use) + ' » in ' + title + ', or did not answer.' : 'The rules the person set for their apps cannot be read right now.') +
  ' Do not try another way and do not try again: go on without it, and say so in your answer. The person changes this in Apps.'

/**
 * The host half: the gate every tool call goes through after the limits of the agents, and what was used.
 * `io`: `rules` (createAppRules), `names()`, `safe(name)`, `agentsOf(sessionId)`, `nameOf(id)`, `titleOf(key)`, `shown(exec)`, `policy(exec)`, `asksItself(exec)` (async: the next gate asks about this very call), `ask({ exec, text, agent, turn })`.
 */
export function createAppGate (io) {
  const { rules } = io
  /** « Until this work ends »: session + app + action, forgotten when the turn ends. */
  const granted = new Set()
  const uses = (exec) => usesOf(String(exec?.name ?? ''), exec?.arguments, { names: io.names(), safe: io.safe })
  const whoOf = (ids) => (ids.length > 0 ? io.nameOf(ids[0]) : 'Kaby')
  const gate = async (exec, next) => {
    if (!plain(exec) || typeof exec.agent?.id !== 'string') return next()
    const l = uses(exec)
    if (l.length === 0) return next()
    const ids = io.agentsOf(exec.agent.id)
    const v = rules.check(l, ids)
    if (v.go === 'yes') return next()
    const title = v.use.key === 'app:*' ? 'Composio' : io.titleOf(v.use.key)
    const who = whoOf(ids)
    if (v.go === 'no') return { kind: 'deny', reason: refusalWords(title, who, v) }
    const mark = exec.agent.id + '|' + JSON.stringify(l)
    if (granted.has(mark) || await io.asksItself(exec) === true) return next()
    const said = askWords(title, who, v.use, io.shown(exec))
    if (io.policy(exec) !== 'never') {
      // The chat has the engine's own cards. A later gate that refuses or asks about this very call knows more about it: the person reads one card.
      const later = await next()
      return plain(later) && (later.kind === 'deny' || later.kind === 'ask') ? later : { kind: 'ask', reason: said.en, displayReason: said }
    }
    const outcome = await io.ask({ exec, text: said, agent: who, turn: true })
    if (outcome !== 'allowed' && outcome !== 'allowed_turn') return { kind: 'deny', reason: refusalWords(title, who, { why: 'refused', use: v.use }) }
    if (outcome === 'allowed_turn') { granted.add(mark); if (granted.size > 500) granted.delete(granted.values().next().value) }
    // The person may have been away for a while: a rule changed meanwhile holds.
    const again = rules.check(l, ids)
    return again.go === 'no' ? { kind: 'deny', reason: refusalWords(title, who, again) } : next()
  }
  const result = (exec, r) => {
    if (!plain(exec) || typeof exec.agent?.id !== 'string') return
    const l = uses(exec)
    if (l.length > 0) rules.note(l, { by: whoOf(io.agentsOf(exec.agent.id)), ok: !(plain(r) && r.isError === true) })
  }
  const event = (session, e) => { if (e?.type === 'turn/end') for (const m of granted) if (m.startsWith(session?.id + '|')) granted.delete(m) }
  return { gate, result, event }
}

/** The actions of an app, from what the server answered to a search: `[{ id, name, about, write }]`, whatever it calls its fields. */
export function actionsOf (answer, app) {
  let v = answer
  if (typeof v === 'string') { try { v = JSON.parse(v) } catch (e) { return null } }
  const l = Array.isArray(v) ? v : plain(v) ? [v.tools, v.actions, v.items, v.results].find(Array.isArray) : undefined
  if (l === undefined) return null
  return l.filter(plain).map((t) => ({ id: String(t.tool_slug ?? t.slug ?? t.name ?? '').trim(), name: text(t.display_name ?? t.title ?? (t.slug || t.tool_slug ? t.name : ''), 120), about: text(t.description, 300), read: t.read_only ?? t.readOnly ?? t.annotations?.readOnlyHint }))
    .filter((t) => isAction(t.id)).map(({ read, ...t }) => ({ ...t, id: t.id.toUpperCase(), name: t.name === t.id ? '' : t.name, write: typeof read === 'boolean' ? !read : kindOfAction(wordsAfter(t.id, app)) !== null }))
}
