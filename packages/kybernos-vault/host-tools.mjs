// kybernos-vault — the tools the model can call (`vault_list`, `vault_http`, `vault_run`), the approval of a use, and the masking of every tool result.
// Owned by the « tools » lot-3 work. `mountTools(ctx, seam)` never throws, never starts Hands at start-up, and logs one line for each engine seam that is missing.
//
// What it mounts, each on its own so that a missing seam takes down only its own half:
//   · the three tools on the engine's tool registry (`tools.register`), only once the approval gate is in place (a tool nobody can approve is not offered);
//   · `tools/pre-execute`: policy checks; native Vault cards are requested in dispatch;
//   · `tools/post-execute`: the masking of the result of ANY tool (below);
//   · `session/event`, `agent/inbox/claimed`, `agent/disposed`: what a task is (the owner's message starts one) and which turns an automation started (nobody to answer).
//
// Masking of every tool result. The values come from the vault itself, so the search is exact (vault-mask.mjs: plain, URL-encoded, base64, JSON-escaped). It costs one stat
// of the vault file for every result, and one round trip to Hands only when the vault has entries on disk and the result has text of at least MIN_LENGTH characters. Hands is
// started by the first such result, never at start-up. A locked key store or a Hands that does not answer leaves the result untouched and writes one line to the log (at most
// one a minute): there is nothing to hide with, or nothing that can be asked. This hook never throws into a turn.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { MIN_LENGTH } from './vault-mask.mjs'
import { createRuns, createVaultTools } from './vault-tools.mjs'
import { createEnterpriseTrialTool } from './enterprise-trial.mjs'
import { callerOf as cleanCaller } from './vault-access.mjs'
import { createLearnedTools } from './learned-tools.mjs'

export const MAX_MASK_CHARS = 400_000 // Hands reads one line of at most 1 MiB; past this the rest of a text is not shown (it is not checked, so it is not shown)
const OMITTED = '\n[kybernos-vault: the rest of this result was not shown: it is too large to be checked for secrets]'
const WARN_EVERY_MS = 60_000

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const why = (e) => String(e && e.message ? e.message : e)

// ── tool registration (the recipe of the other tool-carrying bundles) ─────────────────────────────────────────────────────────────────────
const dshHome = () => process.env.DSH_HOME || join(homedir(), '.dsh')
const candidates = (home) => [
  join(home, 'profiles', 'web', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
  '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  // The engine of a cloud computer (packages/kybernos-gate/docker: from a lock, else a global install under ~/.npm-global).
  '/home/node/engine/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/home/node/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js'
]
async function loadDefineTool (say) {
  for (const file of candidates(dshHome())) {
    if (!existsSync(file)) continue
    try {
      const m = await import(file)
      if (typeof m?.defineTool === 'function') return m.defineTool
    } catch (e) { say('defineTool unreadable from ' + file + ': ' + why(e)) }
  }
  return undefined
}

/** `required: true` on a property of the spec becomes the `required` list of a plain JSON schema (what the registry reads when dsh-tools cannot be imported). */
export function literalDefinition (o) {
  const properties = {}
  const required = []
  for (const [k, v] of Object.entries(o.parameters)) {
    const { required: r, ...rest } = v
    properties[k] = rest
    if (r === true) required.push(k)
  }
  return { name: o.name, description: o.description, parameters: { type: 'object', properties, ...(required.length > 0 ? { required } : {}) }, output: { schema: {}, render: (args, value) => o.render(args, value) }, execute: o.execute }
}
export const specDefinition = (o) => ({ name: o.name, description: o.description, parameters: o.parameters, output: { schema: { type: 'json' }, render: (args, value) => o.render(args, value) }, execute: o.execute })

// ── the masking of a result ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** `entriesOnDisk()`: does the vault file hold at least one sealed entry (a stat per call, a parse only when the file changed). */
function createEntriesProbe (dir) {
  const file = join(dir, 'vault.json')
  let seen = null
  return function entriesOnDisk () {
    try {
      const st = statSync(file)
      if (seen !== null && seen.mtimeMs === st.mtimeMs && seen.size === st.size) return seen.n > 0
      const doc = JSON.parse(readFileSync(file, 'utf8'))
      seen = { mtimeMs: st.mtimeMs, size: st.size, n: Array.isArray(doc.entries) ? doc.entries.length : 0 }
      return seen.n > 0
    } catch (e) { return false } // no file, no vault, nothing to hide
  }
}

/** `(text) -> text`, hiding what the vault holds. Never throws. `stats` counts, for the tests and for anyone who wants to see the cost. */
export function createResultMasker ({ seam, log, now = () => Date.now() }) {
  const entriesOnDisk = createEntriesProbe(seam.dir)
  const stats = { results: 0, skipped: 0, asked: 0, changed: 0, failed: 0, ms: 0 }
  let lastWarn = 0
  const warn = (line) => { if (now() - lastWarn >= WARN_EVERY_MS) { lastWarn = now(); try { log(line) } catch (e) { /* a log line is never worth a result */ } } }

  async function maskText (text) {
    if (typeof text !== 'string' || text.length < MIN_LENGTH) return text
    if (!entriesOnDisk()) { stats.skipped += 1; return text }
    const started = Date.now()
    try {
      const head = text.length > MAX_MASK_CHARS ? text.slice(0, MAX_MASK_CHARS) : text
      stats.asked += 1
      const client = await seam.hands()
      const masked = (await client.call('maskText', { text: head }, { timeoutMs: 8000 })).text
      if (typeof masked !== 'string') throw new Error('Hands answered with no text.')
      const out = head.length < text.length ? masked + OMITTED : masked
      if (out !== text) stats.changed += 1
      return out
    } catch (e) {
      stats.failed += 1
      warn('results not masked: ' + (e && e.code === 'locked' ? 'the vault is locked (nothing to hide with yet)' : 'Hands did not answer (' + String(e && e.code ? e.code : 'error') + ')'))
      return text
    } finally { stats.ms += Date.now() - started }
  }

  /** The post-execute decision for a result, or null when nothing changed. `upstream` is what the hooks after ours decided. */
  async function decide (result, upstream) {
    stats.results += 1
    if (isObj(upstream) && Object.hasOwn(upstream, 'value')) return null // a replaced value is rendered by the engine: not ours to cut
    const blocking = isObj(upstream) && upstream.kind === 'block'
    const blocks = blocking ? upstream.feedback : (isObj(upstream) && Array.isArray(upstream.content) ? upstream.content : (isObj(result) ? result.content : undefined))
    if (!Array.isArray(blocks) || !blocks.some((b) => isObj(b) && typeof b.text === 'string' && b.text.length >= MIN_LENGTH)) { stats.skipped += 1; return null }
    let changed = false
    const next = []
    for (const b of blocks) {
      if (isObj(b) && typeof b.text === 'string') {
        const t = await maskText(b.text)
        if (t !== b.text) { changed = true; next.push({ ...b, text: t }); continue }
      }
      next.push(b)
    }
    if (!changed) return null
    return blocking ? { ...upstream, feedback: next } : { ...(isObj(upstream) ? upstream : {}), kind: 'accept', content: next }
  }

  return { maskText, decide, stats }
}

// ── the mount ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The chat a call belongs to: the top of its `parentSession` chain (a sub-agent works inside its parent's task), or '' when it cannot be told. */
const chatRootOf = (ctx, id) => {
  let current = id
  let root = ''
  for (let depth = 0; depth < 8 && typeof current === 'string' && current !== ''; depth += 1) {
    root = current
    let sessions
    try { sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined } catch (e) { sessions = undefined }
    const live = sessions !== undefined && sessions !== null && typeof sessions.get === 'function' ? sessions.get(current) : undefined
    const parent = live && live.header ? live.header.parentSession : undefined
    current = typeof parent === 'string' && parent !== '' ? parent : undefined
  }
  return root
}
const agentId = (agent) => { try { return typeof agent.id === 'string' ? agent.id : agent.session.id } catch (e) { return undefined } }

// ── who is calling (vault-access.mjs) ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Where the last message a session claimed came from, by its request id: the door (`kb-door-`), the owner's own bot (`kb-tg-`), an automation (`kb-task-`), else the owner. */
export const viaOfRpc = (rpc) => (typeof rpc !== 'string' ? null : rpc.startsWith('kb-door-') ? 'door' : rpc.startsWith('kb-tg-') ? 'messaging' : rpc.startsWith('kb-task-') ? 'automation' : 'direct')
/** On a cloud computer: the platform put its id (or the pool slot it was made as) in the machine's environment, which the agent cannot change. */
export const onCloudComputer = (env = process.env) => (typeof env.KYBERNOS_COMPUTER_ID === 'string' && env.KYBERNOS_COMPUTER_ID !== '') || (typeof env.KYBERNOS_POOL_SLOT === 'string' && env.KYBERNOS_POOL_SLOT !== '')

/** The names of `<DSH home>/kybers/.active/<name>` for a session (the core plugin writes `session-<uuid>`, older files are `<uuid>`). */
const activeNames = (sid) => {
  const names = [sid]
  const uuid = (/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(sid) || [])[1]
  if (typeof uuid === 'string') { if (!names.includes('session-' + uuid)) names.push('session-' + uuid); if (!names.includes(uuid)) names.push(uuid) }
  return names.map((n) => n.replace(/[^A-Za-z0-9._-]/g, '_')).slice(0, 3)
}
/** The AI Agent Teams active in a session (both formats of the core plugin: `kybers: [{ id }]` and the older `kyber`). Never throws. */
export function activeTeams (home, sid) {
  if (typeof sid !== 'string' || sid === '') return []
  for (const name of activeNames(sid)) {
    try {
      const j = JSON.parse(readFileSync(join(home, 'kybers', '.active', name), 'utf8'))
      if (!isObj(j)) continue
      const out = []
      if (Array.isArray(j.kybers)) for (const e of j.kybers) if (isObj(e) && typeof e.id === 'string' && e.id !== '') out.push(e.id.toLowerCase())
      if (typeof j.kyber === 'string' && j.kyber !== '') out.push(j.kyber.toLowerCase())
      if (out.length > 0) return [...new Set(out)]
    } catch (e) { /* the next name */ }
  }
  return []
}
/** The DSH workspace a session belongs to (`<DSH home>/storages/workspace.json`, the table the core plugin reads too), or null when none or several claim it. Ambiguous claims never default to the first owner. Never throws. */
export function workspaceOf (home, sid) {
  try {
    const j = JSON.parse(readFileSync(join(home, 'storages', 'workspace.json'), 'utf8'))
    const table = isObj(j) && isObj(j.tables) && isObj(j.tables.workspaces) ? j.tables.workspaces : {}
    const owners = []
    for (const [id, w] of Object.entries(table)) if (isObj(w) && Array.isArray(w.sessionIds) && w.sessionIds.includes(sid)) owners.push(id)
    if (owners.length === 1) return owners[0]
  } catch (e) { /* no table */ }
  return null
}
/** A team's name for the card (its editor sidecar), or its id. */
export function teamNameOf (home, id) {
  try { const j = JSON.parse(readFileSync(join(home, 'kybers', '.kyber-ui.json'), 'utf8')); const n = isObj(j) && isObj(j[id]) ? j[id].name : undefined; if (typeof n === 'string' && n.trim() !== '') return n.trim().slice(0, 60) } catch (e) { /* the id */ }
  return id
}

/**
 * `(exec) -> caller` (vault-access.mjs). `vias`: the session id -> where its last claimed message came from; `isDoor(sid)`: the core plugin's seam (a task from outside, or the bot's
 * chat); `unattended(exec)`: a scheduled run. A session whose origin was not seen since the start (a restart) is the owner's chat unless the door seam says otherwise.
 */
export function createCallerResolver ({ ctx, home, vias, unattended = () => false, env = process.env }) {
  const isDoor = (sid) => { try { const s = globalThis[Symbol.for('kybernos.askSessions')]; return s !== null && typeof s === 'object' && typeof s.isDoor === 'function' && s.isDoor(sid) === true } catch (e) { return false } }
  return (exec) => {
    const session = agentId(exec && exec.agent) ?? ''
    const root = chatRootOf(ctx, session) || session
    let via = unattended(exec) === true ? 'automation' : onCloudComputer(env) ? 'cloud' : (vias.get(root) ?? null)
    if (via === null || (via === 'direct' && isDoor(root))) via = isDoor(root) ? 'door' : 'direct'
    const teams = [...new Set([...activeTeams(home, root), ...(session !== root ? activeTeams(home, session) : [])])]
    return cleanCaller({ via, sub: session !== '' && root !== '' && session !== root, teams, workspace: workspaceOf(home, root) })
  }
}

/** The relay through kybernos-cloud's seam, looked up at each call (the bundles load in any order). Each call answers `{ status, body }`; no seam is status 0. */
export function cloudRelay (target = globalThis) {
  const call = async (path, options) => {
    try {
      const seam = target[Symbol.for('kybernos.cloud')]
      if (seam === null || typeof seam !== 'object' || typeof seam.computer !== 'function') return { status: 0, body: null, error: 'no_cloud_seam' }
      return await seam.computer(path, options)
    } catch (e) { return { status: 0, body: null, error: 'unreachable' } }
  }
  return {
    items: (team) => call('/v1/computer/vault/items' + (typeof team === 'string' && team !== '' ? '?team=' + encodeURIComponent(team) : ''), { method: 'GET' }),
    ask: (body) => call('/v1/computer/vault/requests', { method: 'POST', body }),
    state: (id) => call('/v1/computer/vault/requests/' + encodeURIComponent(String(id)), { method: 'GET' })
  }
}

/**
 * `options`: `{ log, defineTool }` for the tests (`defineTool: null` means « do not look for dsh-tools »). Returns what was mounted:
 * `{ gate, mask, tools, masker, vault }` (booleans and the objects the tests look at). Never throws.
 */
export function mountTools (ctx, seam, options = {}) {
  const say = typeof options.log === 'function' ? options.log : (line) => console.log('[kybernos-vault] ' + line)
  const out = { gate: false, mask: false, tools: false, masker: null, vault: null }
  try {
    if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') { say('tools not mounted: the engine has no hook seam (ctx.on)'); return out }
    if (seam === null || seam === undefined || typeof seam.hands !== 'function') { say('tools not mounted: the vault seam is not there'); return out }
    const own = (off, label) => { if (typeof off === 'function' && typeof ctx.effect === 'function') ctx.effect(() => off, 'kybernos-vault: ' + label) }
    const hook = (event, fn, opts, label) => {
      try { own(opts === undefined ? ctx.on(event, fn) : ctx.on(event, fn, opts), label); return true } catch (e) { say(label + ' not mounted: ' + why(e)); return false }
    }

    const runs = createRuns()
    const vias = new Map() // session id -> where its last claimed message came from (viaOfRpc)
    const automationRun = (agent) => { try { const r = globalThis[Symbol.for('kybernos.automationRuns')]; return r !== null && typeof r === 'object' && typeof r.local === 'function' && r.local(agent) === true } catch (e) { return false } }
    const chatOf = (exec) => chatRootOf(ctx, agentId(exec && exec.agent))
    const home = typeof options.home === 'string' ? options.home : dshHome()
    const callerOf = typeof options.callerOf === 'function' ? options.callerOf : createCallerResolver({ ctx, home, vias, unattended: (exec) => runs.isRun(chatOf(exec)) || automationRun(exec && exec.agent) })
    const guards = {
      callerOf: (exec) => { try { return callerOf(exec) } catch (e) { return cleanCaller({ via: 'door' }) } }, // unknown is never the owner's chat
      isUnattended: (exec) => runs.isRun(chatOf(exec)) || automationRun(exec && exec.agent),
      neverAsks: (exec) => { try { const a = ctx.get('approval'); return a !== undefined && a !== null && typeof a.effectivePolicy === 'function' && a.effectivePolicy(exec.agent.session) === 'never' } catch (e) { return false } }
    }
    const vault = createVaultTools({
      ...guards,
      automation: {
        async verify (exec, client, listing) {
          const sessionId = chatOf(exec), rpcId = runs.rpc(sessionId)
          if (!sessionId || !rpcId || agentId(exec.agent) !== sessionId || !tracksTasks || !tracksRuns || !tracksDisposal || !out.mask || onCloudComputer(options.env ?? process.env)) return null
          const gate = globalThis[Symbol.for('kybernos.vaultAutomation')]
          if (!gate) return null
          const stop = () => runs.rpc(sessionId) === rpcId && gate.stop({ sessionId, rpcId })
          let task
          try { task = await gate.verify({ sessionId, rpcId }) } catch { task = null }
          if (rpcId !== runs.rpc(sessionId) || !runs.isRun(sessionId) || vias.get(sessionId) !== 'automation') return null
          let token
          if (task && !listing) {
            try { token = await gate.ticket({ sessionId, rpcId }, client) } catch { token = null }
            if (runs.rpc(sessionId) !== rpcId || !token) return { stop }
          }
          return { task, runId: rpcId, sessionId, token, stop }
        }
      },
      hands: () => seam.hands(),
      browser: seam.browser ?? null,
      chatOf,
      teamName: (id) => teamNameOf(home, id),
      // On a cloud computer the vault is the owner's own computer's (vault lot 2): kybernos-cloud carries the requests with the computer's token, which it never hands out.
      relay: onCloudComputer(options.env ?? process.env) ? cloudRelay() : null,
      feeds: options.feeds ?? null,
      requestHttpApproval: request => ctx.get('approval').request(request),
      requestBrowserApproval: request => ctx.get('approval').request(request),
      requestRunApproval: request => ctx.get('approval').request(request),
      log: say
    })
    out.vault = vault

    // HTTP, commands and sign-ins ask the native service inside dispatch. Keep the entire guard chain intact.
    out.gate = hook('tools/pre-execute', async (exec, next) => {
      const g = await vault.gate(exec)
      return g === null ? (typeof next === 'function' ? next() : { kind: 'allow' }) : g
    }, undefined, 'approval gate')

    // What a task is, and which turns nobody answers.
    const ownerMessages = new WeakSet()
    const tracksTasks = hook('session/event', (session, event) => {
      try {
        // Stop: a payment request of this chat ends with the turn the owner stopped.
        if (isObj(event) && event.type === 'turn/end' && isObj(event.data) && isObj(event.data.reason) && event.data.reason.kind === 'aborted') {
          const stopped = chatRootOf(ctx, session && session.id)
          if (stopped !== '') { vault.tasks.revoke(stopped); vault.cancelPayments(stopped, 'stopped'); options.feeds?.revokeChat(stopped) }
          return
        }
        if (!isObj(event) || event.type !== 'user/message' || !isObj(event.data) || !isObj(event.data.source) || event.data.source.kind !== 'user') return
        const chat = chatRootOf(ctx, session && session.id)
        if (chat !== '' && chat === session.id) {
          vault.tasks.begin(chat)
          ownerMessages.add(vault.tasks.epoch(chat))
          const content = event.data.content
          const text = Array.isArray(content) ? content.map(part => part?.text ?? '').join('') : content
          if (typeof text === 'string' && /^(?:révoquer le coffre|revoke vault)[.!]?$/iu.test(text.trim())) { vault.tasks.revoke(chat); options.feeds?.revokeChat(chat) }
        }
      } catch (e) { /* a message is not held up by this */ }
    }, undefined, 'task tracking')
    const tracksRuns = hook('agent/inbox/claimed', ({ agent, message, turn } = {}) => {
      try {
        const sid = agentId(agent)
        runs.noteClaim(sid, turn, message)
        const via = viaOfRpc(isObj(message) && isObj(message.source) ? message.source.rpcId : undefined)
        if (typeof sid === 'string' && sid !== '' && via !== null) { vias.delete(sid); vias.set(sid, via); if (vias.size > 500) vias.delete(vias.keys().next().value) }
      } catch (e) { /* never break a turn */ }
    }, undefined, 'run tracking')
    const tracksDisposal = hook('agent/disposed', ({ agent } = {}) => { try { const id = agentId(agent); vault.tasks.forget(id); runs.forget(id); vias.delete(id) } catch (e) { /* gone */ } }, undefined, 'tracking clean-up')

    // The masking of every result, outermost: it sees what the other hooks decided, and has the last word.
    const masker = createResultMasker({ seam, log: say })
    out.masker = masker
    out.mask = hook('tools/post-execute', async (exec, result, next) => {
      const upstream = typeof next === 'function' ? await next() : { kind: 'accept' }
      try { return (await masker.decide(result, upstream)) ?? upstream } catch (e) { return upstream }
    }, { prepend: true }, 'result masking')

    // The tools, only when someone can approve them.
    if (out.gate) {
      const env = options.env ?? process.env
      if (tracksTasks && tracksRuns && tracksDisposal && out.mask && !onCloudComputer(env)) {
        const trial = createEnterpriseTrialTool({
          ...guards, env, dir: seam.dir, hands: () => seam.hands(), tasks: vault.tasks, chatOf, approval: () => ctx.get('approval'),
          localOwner: exec => {
            const chat = chatOf(exec)
            return !onCloudComputer(env) && agentId(exec.agent) === chat && vias.get(chat) === 'direct' && ownerMessages.has(vault.tasks.epoch(chat))
          }
        })
        if (trial) vault.definitions[trial.name] = trial
      }
      const register = (c) => {
        try {
          const registry = c !== undefined && c !== null && typeof c.get === 'function' ? c.get('tools') : undefined
          if (registry === undefined || registry === null || typeof registry.register !== 'function') { say('tools not registered: the engine has no tool registry'); return }
          const load = options.defineTool === undefined ? loadDefineTool(say) : Promise.resolve(options.defineTool === null ? undefined : options.defineTool)
          out.registered = load.then((defineTool) => {
            for (const def of Object.values(vault.definitions)) {
              const off = registry.register(defineTool !== undefined ? defineTool(specDefinition(def)) : literalDefinition(def))
              own(off, 'tool ' + def.name)
            }
            out.tools = true
            say('tools registered: ' + Object.keys(vault.definitions).join(', '))
            // The apps the person taught (learned-tools.mjs): their tools come and go with the list. Not on a cloud computer: the browser and its sessions are on the person's own.
            if (!onCloudComputer(options.env ?? process.env)) {
              const learned = createLearnedTools({
                dir: seam.dir, hands: () => seam.hands(), ...guards, teamName: (id) => teamNameOf(home, id),
                requestApproval: (request) => ctx.get('approval').request(request), chatName: chatOf, log: say,
                register: (def) => registry.register(defineTool !== undefined ? defineTool(specDefinition(def)) : literalDefinition(def))
              })
              out.learned = learned
              own(() => learned.stop(), 'tools of the learned apps')
            }
          }).catch((e) => say('tools not registered: ' + why(e)))
        } catch (e) { say('tools not registered: ' + why(e)) }
      }
      let present
      try { present = typeof ctx.get === 'function' ? ctx.get('tools') : undefined } catch (e) { present = undefined }
      if (present !== undefined && present !== null) register(ctx)
      else if (typeof ctx.inject === 'function') ctx.inject(['tools'], register)
      else say('tools not registered: the engine has no tool registry')
    } else say('tools not registered: no approval gate')
  } catch (e) {
    say('tools disabled: ' + why(e))
  }
  return out
}
