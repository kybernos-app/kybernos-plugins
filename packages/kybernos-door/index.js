// kybernos-door: the local MCP door. Claude Code (or any MCP client) on THIS computer gives the person's Kaby a task and reads the answer, through `POST /kybernos-door/mcp` on DSH's own web
// server. It is the same idea as the assistants' door of the Kybernos server (`kaby_do`), without the cloud: the task runs in this DSH, as a new conversation put under « ask first » before anything is sent
// (the core plugin's `kybernos.askSessions` seam; no seam, no task), and a step that needs a human yes waits for the person on the Kybernos screen.
//
// No engine patch: the route is a plugin route, the sessions are the engine's `sessionController` and `sessionPersistence` services, read when a request comes in. The plugin is off until the person
// switches it on; once on it makes a token in the profile (token.mjs) and nothing is reachable without it (door-http.mjs). Nothing here can stop DSH from starting: every step is behind a try/catch.
import { mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createMcp } from './mcp.mjs'
import { createHandler } from './door-http.mjs'
import { createToken } from './token.mjs'
import { createTasks } from './tasks.mjs'
import { createTools } from './tools.mjs'
import { createActivity } from './activity.mjs'
import { descendantsOf, stopTurn } from './stop.mjs'
import { createSetup, SETUP_ROUTE, TOKEN_ROUTE, ROTATE_ROUTE, JOURNAL_ROUTE } from './setup.mjs'
import { JOURNAL_MAX, summaryOf } from './journal.mjs'

export const name = 'kybernos-door'
export const ROUTE = '/kybernos-door/mcp'

const log = (text) => { try { console.log('[kybernos-door] ' + text) } catch (e) { /* no console */ } }

/** The DSH folder, resolved the way DSH does: a non-blank $DSH_HOME (a leading `~` expanded), else ~/.dsh. */
export function dshHome (env = process.env, osHome = homedir) {
  const raw = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (raw === '') return join(osHome(), '.dsh')
  if (raw === '~') return osHome()
  return resolve(raw.startsWith('~/') ? join(osHome(), raw.slice(2)) : raw)
}
export const doorDir = (home = dshHome()) => join(home, 'kybernos', 'door')
/** Where the tasks work: a folder of their own, beside the door's (which holds the token). Workspace Write holds a conversation's writes in its folder. */
export const taskDir = (home = dshHome()) => join(home, 'kybernos', 'kaby-mcp')
export const TASK_SPACE = 'Kaby MCP'

const INSTRUCTIONS = 'This is Kaby MCP, the way into Kaby, the assistant of the Kybernos app on this computer. '
  + 'When the person asks you to have Kaby do or find something (use its connected apps, its memory, its skills, read their files), call kaby_do with the task. '
  + 'A task is done by Kaby itself, with no outside worker, and writes its files in a folder of its own on this computer. '
  + 'A step that goes further (writing elsewhere, publishing, a connected app, the cloud, driving the computer, a restart) waits for the person\'s approval on the Kybernos screen; you cannot approve it for them. '
  + 'A task that is not finished in wait_seconds keeps running: call kaby_do again with its task_id.'

/** The engine's reply shape: `{ ok: false }` is a refusal, `{ value }` or the value itself is the answer. */
const unwrap = (res) => {
  if (res === null || typeof res !== 'object') return null
  if (res.ok === false) return null
  return res.value !== undefined && res.value !== null && typeof res.value === 'object' ? res.value : res
}

/** The real path of a folder, or its plain absolute one while it cannot be read. */
const realFolder = (path) => { try { return realpathSync(path) } catch (e) { return resolve(path) } }

/**
 * How to open a conversation in the folder of the tasks: in the « Kaby MCP » space that holds it when the engine keeps spaces, else in the folder itself. Never `{}`: a conversation given no
 * folder stands wherever DSH was started from, which can be `/`, and Workspace Write then lets it write over the whole disk. Throws when the folder cannot be made.
 */
async function placeIn (get, dir) {
  mkdirSync(dir, { recursive: true })
  try {
    const spaces = get('workspaceRegistry')
    if (spaces !== undefined && spaces !== null && typeof spaces.create === 'function') {
      // `create` returns the space that already holds the folder, so asking each time is safe.
      const before = typeof spaces.list === 'function' ? spaces.list().map((x) => x?.id ?? x?.workspaceId) : []
      const space = await spaces.create(dir, TASK_SPACE)
      const id = space?.id ?? space?.workspaceId
      // Just made beside others: the engine puts it first and would open the person's new chats there, so it goes last (R22-05).
      if (typeof id === 'string' && before.length > 0 && !before.includes(id)) try { await spaces.insertBefore?.(id) } catch (e) { /* its place is a detail */ }
      if (typeof id === 'string' && id !== '') return { workspaceId: id }
    }
  } catch (e) { log('the « ' + TASK_SPACE + ' » space could not be made, the folder is used alone: ' + String(e?.message ?? e)) }
  return { cwd: dir }
}

/** The background jobs still going that belong to one of `owners` (the engine's `jobs` registry; none while it cannot be read). A command a shell detached itself (`&`) is not a job. */
function jobsOf (get, owners) {
  const out = []
  for (const owner of owners) {
    try {
      for (const job of get('jobs')?.list(owner) ?? []) {
        if (job.owner === owner && (job.status === 'running' || job.status === 'stopping')) out.push({ id: job.id, owner })
      }
    } catch (e) { /* the sessions still say what runs */ }
  }
  return out
}

/** The agent preset of a task, from the core plugin (`kybernos.askSessions`.toolset), or null: the conversation then takes the person's own default. */
async function taskPreset () {
  try {
    const seam = globalThis[Symbol.for('kybernos.askSessions')]
    if (seam === undefined || seam === null || typeof seam.toolset !== 'function') return null
    const id = await seam.toolset()
    return typeof id === 'string' && id !== '' ? id : null
  } catch (e) { return null }
}

/**
 * Whether the task waits on a question another bundle holds itself (kybernos-cloud, `kybernos.connectorAsks`): a sub-agent's step after web content is asked that way, in the task's
 * conversation, and the engine's `pendingInput` does not list it. Without this the assistant would be told « running » while the person is awaited.
 */
function askedElsewhere (sessionId) {
  try { return globalThis[Symbol.for('kybernos.connectorAsks')]?.waits?.(sessionId) === true } catch (e) { return false }
}

/** The few things the door needs from the engine's `sessionController`, in the plain words of tools.mjs. `get(service)` is read at each call: the engine may not have it yet. */
export function sessionsFacade (get, { folder = () => taskDir() } = {}) {
  return () => {
    const sc = get('sessionController')
    if (sc === undefined || sc === null || typeof sc.create !== 'function' || typeof sc.prompt !== 'function' || typeof sc.state !== 'function') return null
    const look = async (sessionId) => {
      const st = unwrap(await sc.state({ sessionId }, new AbortController().signal))
      if (st === null) return null
      return { running: st.running === true, queue: Array.isArray(st.queue) ? st.queue : [], pendingInput: Array.isArray(st.pendingInput) ? st.pendingInput : [] }
    }
    return {
      /** A new conversation in the folder of the tasks, or null. */
      async create () {
        try {
          const dir = folder()
          const preset = await taskPreset()
          const place = await placeIn(get, dir)
          const v = unwrap(await sc.create(preset === null ? place : { ...place, agentPreset: preset }))
          const id = v !== null && typeof v.sessionId === 'string' ? v.sessionId : null
          if (id === null) return null
          // Fail closed: a conversation the engine opened somewhere else is not used.
          const cwd = get('sessions')?.get?.(id)?.header?.cwd
          return typeof cwd === 'string' && realFolder(cwd) !== realFolder(dir) ? null : id
        } catch (e) {
          log('no conversation could be opened for a task: ' + String(e?.message ?? e))
          return null
        }
      },
      /** The core plugin's « ask first » seam (kybernos-plugin, `kybernos.askSessions`): absent or refusing means the task must not start. */
      async askFirst (sessionId) {
        try {
          const seam = globalThis[Symbol.for('kybernos.askSessions')]
          if (seam === undefined || seam === null || typeof seam.begin !== 'function') return { ok: false, error: 'seam_missing' }
          const r = seam.begin(sessionId, { door: true })
          return r !== null && typeof r === 'object' && r.ok === true ? { ok: true } : { ok: false, error: r !== null && typeof r === 'object' && typeof r.error === 'string' ? r.error : 'failed' }
        } catch (e) { return { ok: false, error: 'failed' } }
      },
      async prompt (sessionId, text) {
        const ack = await sc.prompt({
          requestId: 'kb-door-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text }],
        }, new AbortController().signal)
        return !(ack !== null && typeof ack === 'object' && ack.ok === false)
      },
      /** Stops the task's session and every sub-agent below it, and removes what waits in their queues (stop.mjs): `{ ok, stopped }` or `{ ok: false, error }`. */
      async stop (sessionId) {
        // Their background jobs first: the cancel does not reach them, and one that ended later would wake the task again.
        for (const job of jobsOf(get, [sessionId, ...descendantsOf(get('sessions'), sessionId)])) {
          try { get('jobs').kill(job.id, job.owner, 'stopped by the assistant') } catch (e) { /* over meanwhile */ }
        }
        return stopTurn({ sc, sessions: get('sessions'), sessionId })
      },
      /** Where the task's own conversation stands, and `background`: how many sub-agents and background jobs of it are still going. */
      async state (sessionId) {
        const own = await look(sessionId)
        if (own === null) return null
        const below = descendantsOf(get('sessions'), sessionId)
        let background = jobsOf(get, [sessionId, ...below]).length
        for (const id of below) {
          try {
            const child = await look(id)
            if (child !== null && (child.running || child.queue.length > 0)) background += 1
          } catch (e) { /* a conversation that is gone runs nothing */ }
        }
        const pendingInput = askedElsewhere(sessionId) && !own.pendingInput.includes('approval') ? [...own.pendingInput, 'approval'] : own.pendingInput
        return { ...own, pendingInput, background }
      },
    }
  }
}

/** The events of a session, read from the engine's persistence. */
export function eventsReader (get) {
  return async (sessionId) => {
    const persistence = get('sessionPersistence')
    if (persistence === undefined || persistence === null || typeof persistence.open !== 'function') return []
    const handle = await persistence.open(sessionId, 'read')
    try {
      const read = await handle.read()
      return read !== null && read !== undefined && Array.isArray(read.events) ? read.events : []
    } finally {
      try { if (handle !== null && handle !== undefined && typeof handle.close === 'function') await handle.close() } catch (e) { /* already closed */ }
    }
  }
}

/** What the plugin builds from a way to read the engine's services; exported so the host test can drive the whole door without DSH. */
export function buildDoor (get, { home = dshHome } = {}) {
  const token = createToken({ file: () => join(doorDir(home()), 'token') })
  const tasks = createTasks({ file: () => join(doorDir(home()), 'tasks.json') })
  const activity = createActivity({ file: () => join(doorDir(home()), 'activity.json') })
  const events = eventsReader(get)
  // The page's journal: the last tasks, each read from its session and from Auto Mode's record of why it picked that model (kybernos-auto, routing-decisions.json).
  const journal = async () => {
    let decisions = {}
    try { decisions = JSON.parse(readFileSync(join(home(), 'kybernos', 'routing-decisions.json'), 'utf8')) } catch (e) { decisions = {} }
    const out = []
    for (const rec of tasks.recent(JOURNAL_MAX)) {
      let list = []
      try { list = await events(rec.session) } catch (e) { list = [] }
      out.push(summaryOf(rec, list, decisions !== null && typeof decisions === 'object' ? decisions[rec.session] : undefined))
    }
    return out
  }
  const setup = createSetup({ token, activity, journal, tokenFile: () => join(doorDir(home()), 'token') })
  const tools = createTools({ facade: sessionsFacade(get, { folder: () => taskDir(home()) }), events, tasks })
  const mcp = createMcp({ info: { name: 'kaby-mcp', version: '0.1.0' }, instructions: INSTRUCTIONS, tools })
  return { token, tasks, activity, setup, mcp, handler: createHandler({ mcp, token: () => token.current(), onCall: () => activity.touch() }) }
}

export function apply (ctx) {
  try {
    const door = buildDoor((service) => ctx.get(service))
    try { door.token.ensure() } catch (e) { log('no token could be made, the door stays off: ' + String(e?.message ?? e)) }
    const mount = (webServer) => {
      try {
        // `auth: 'anonymous'`: since engine 0.2.3 a route that does not say so needs a browser session, and an assistant has none. This route has its own locks (door-http.mjs), and the engine
        // still applies its trusted-Host check to it. Older engines ignore the field.
        ctx.effect(() => webServer.register({ kind: 'exact', path: ROUTE, auth: 'anonymous', handler: door.handler }), 'kybernos-door: route')
        // The Settings page's own routes (signed browser session needed, session-guard.mjs): the state, the token for the copy button, a new token.
        ctx.effect(() => webServer.register({ kind: 'exact', path: SETUP_ROUTE, handler: door.setup.state }), 'kybernos-door: setup state')
        ctx.effect(() => webServer.register({ kind: 'exact', path: TOKEN_ROUTE, handler: door.setup.token }), 'kybernos-door: setup token')
        ctx.effect(() => webServer.register({ kind: 'exact', path: JOURNAL_ROUTE, handler: door.setup.tasks }), 'kybernos-door: task journal')
        ctx.effect(() => webServer.register({ kind: 'exact', path: ROTATE_ROUTE, handler: door.setup.rotate }), 'kybernos-door: setup rotate')
        log('route mounted')
      } catch (e) { log('route not mounted: ' + String(e?.message ?? e)) }
    }
    if (ctx.get('webServer') !== undefined) mount(ctx.get('webServer'))
    else ctx.inject(['webServer'], (host) => mount(host.webServer))
  } catch (e) {
    log('disabled: ' + String(e?.message ?? e))
  }
}
