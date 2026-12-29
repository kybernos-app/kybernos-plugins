// kybernos-db — host half.
//
// It gives the agents and the person their own databases (and live links to other apps: live_link_test, live_link_save, live_link_list, live_link_remove; a whole list of a connected app prepared for import: import_source): seventeen tools (db_list, db_create, object_define, field_add, relation_add, field_update, view_save,
// records_list, records_get, records_create, records_update, records_import, dashboard_share, records_delete, records_restore, db_archive, db_restore), the short block of their system prompt that names the
// databases, the `db-builder` skill that says how to design one, and the routes the Tables page reads and writes through. The data is a SQLite file per database under `<DSH home>/kybernos/kybernos-db/dbs`
// (store/), the rules are the pure ones of core/. Nothing here reaches the network by itself: the one thing that leaves, a shared dashboard (share/), goes through the `snapshots` port that
// the Kybernos account gives (`options.snapshots`), after a card, and without that port only a page to keep is made.
//
// The approval is the engine's own (`tools/pre-execute`): a change of structure, a write to a protected field and the reading of one in clear are put to the
// person on a card before they run; a session that never asks refuses them. A database that does not open (a newer Kybernos wrote it, `node:sqlite` is
// missing) is reported by the tools with its own code and never stops DSH from starting.
//
// An app can be PUBLISHED into a team space (remote/): the hosted copy becomes the truth, the folder here a read-only mirror, and the rows are written through the web app. The five
// publish routes, the poll that keeps the mirror fresh and the registry of published apps are built here, each guarded: a failure to build any of them leaves every db a plain local one
// and never stops DSH from starting. Publishing needs a hosting (remote/hosting.mjs, a port); without one nothing is offered.
//
// It also opens the point `kybernos/db#template` (template.mjs) for the themes that ship a ready database, and publishes the seam `Symbol.for('kybernos.db')` the core
// makes one through (instantiate.mjs): nothing is read or written until a template is installed.
import { homedir } from 'node:os'
import { rmSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeApi } from './api.mjs'
import { SECTION_NAME, SECTION_ORDER, renderBlock } from './agent/context.mjs'
import { makeService } from './agent/service.mjs'
import { NOT_HELD, approvalGate, tools as dbTools } from './agent/tools.mjs'
import { makeSigner } from './agent/signer.mjs'
import { businessOf, moduleGate, moduleTools } from './agent/module-tools.mjs'
import { joinThread, makeHeld } from './held.mjs'
import { makeRules } from './modules/rules.mjs'
import { makeModuleKnowledge } from './modules/module-knowledge.mjs'
import { makeSite } from './web/register.mjs'
import { makeCards } from './pay/cards.mjs'
import { makeAskOnce } from './agent/ask-once.mjs'
import { ruleTool } from './agent/rule-tools.mjs'
import { makeScreenComments } from './screen-comments.mjs'
import { makeScreenLayouts } from './screen-layouts.mjs'
import { stockTools } from './agent/stock-tools.mjs'
import { almTools } from './agent/alm-tools.mjs'
import { ALM, ALM_FIXES, activeIn } from './modules/alm.mjs'
import { APPOINTMENTS, GOODS, MONEY, OFFERED } from './modules/shipped.mjs'
import { makeContractDoor } from './modules/contract-door.mjs'
import { COURSES } from './modules/meet-rows.mjs'
import { LEAVE, PAYROLL } from './modules/team-rows.mjs'
import { teamTool } from './agent/team-tools.mjs'
import { slotTool } from './agent/slot-tool.mjs'
import { makeDocuments } from './agent/documents.mjs'
import { moneyTools } from './agent/finance-tools.mjs'
import { supplyTools } from './agent/supply-tools.mjs'
import { linkGate, linkTools } from './agent/link-tools.mjs'
import { esignGate, esignTools } from './agent/esign-tools.mjs'
import { isReserved, makeAccess } from './access/index.mjs'
import { makeLinks, seamCall } from './live/links.mjs'
import { sourceTools } from './agent/import-source.mjs'
import { importLinksTools } from './agent/import-links.mjs'
import { MARKER_FILE, readMarkers } from './instantiate.mjs'
import { installTemplateModule, migrateTemplateApps, pathsOf } from './modules/host.mjs'
import { contactsDoor } from './modules/contacts.mjs'
import { RECORD_CONTEXT, makeRecordChat } from './modules/record-chat.mjs'
import { makeTicketChat, mountChatContext, mountTicketContext } from './modules/ticket-chat.mjs'
import { makeSharing } from './share/service.mjs'
import { mountRightsRoutes, mountRoutes, projectReadHandler, projectChangeHandler, projectViewRoutes, ROUTE } from './routes.mjs'
import { makeProjectAssign } from './modules/project-assign.mjs'
import { makeProjectEdit } from './modules/project-edit.mjs'
import { projectViewSession } from './modules/project-views.mjs'
import { projectPreferences } from './modules/project-preferences.mjs'
import { projectActivity } from './modules/project-activity.mjs'
import { projectDiscussion } from './modules/project-discussion.mjs'
import { projectGrants } from './modules/project-grants.mjs'
import { isUlid } from './core/index.mjs'
import { seedSkills } from './seed-skills.mjs'
import { cloudHosting } from './remote/cloud-hosting.mjs'
import { envHosting, unavailableHosting } from './remote/hosting.mjs'
import { makePublisher } from './remote/publisher.mjs'
import { REGISTRY_FILE, openPublishedRegistry } from './remote/registry.mjs'
import { DB_TEMPLATE_POINT } from './template.mjs'
import { makeServices } from './connect/service.mjs'
import { makeLive } from './live/service.mjs'
import { mountLiveRoutes } from './live/routes.mjs'
import { makeSignatures } from './esign/index.mjs'
import { mountSignatureRoutes } from './esign/routes.mjs'
import { mountSigningRoutes } from './esign/sign-routes.mjs'

export const name = 'kybernos-db'

const pluginDir = dirname(fileURLToPath(import.meta.url))
/** The skills this bundle ships (`<bundle>/skills/<name>/SKILL.md`), seeded into the DSH home at host start. */
export const SKILLS_DIR = join(pluginDir, 'skills')
export const SEEDED_SKILLS = ['app-import', 'db-builder', 'live-link']

const say = (text) => { try { console.log('[kybernos-db] ' + text) } catch (e) { /* console unavailable */ } }
const why = (e) => String((e && e.message) || e)

/** `DSH_HOME` can move the home folder (a test aims it at a temporary one). */
export function dshHome () {
  const env = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : null
  return env !== null ? env : join(homedir(), '.dsh')
}
/** The folder that holds the databases. */
export const dbsDir = (home = dshHome()) => join(home, 'kybernos', 'kybernos-db', 'dbs')

/**
 * The service over the dbs folder, made when first asked (nothing is read at boot) and the same one after. A folder that cannot be read gives a service
 * that answers « no database » rather than throwing: the tools then say what is wrong when they are used.
 */
export function lazyService (dir, ports) {
  let service = null
  return () => {
    if (service === null) service = makeService({ dir, ports })
    return service
  }
}

// ── telling the registry ────────────────────────
const registrySeam = () => { try { const r = globalThis[Symbol.for('kybernos.registry')]; return r !== undefined && r !== null && r.version === 1 ? r : null } catch (e) { return null } }

/** Tells the registry the point this plugin owns. `true` when the registry was there to hear it (telling it twice changes nothing). */
export const tellPoint = () => {
  try {
    const registry = registrySeam()
    if (registry === null) return false
    registry.definePoint(DB_TEMPLATE_POINT)
    return true
  } catch (e) { return false }
}

/**
 * Tells the point now, and again after each delay until the registry has heard it: the registry mounts when DSH decides, maybe after this plugin
 * (measured in a sandbox: at boot the seam was not there yet, and nothing asked a question later). Never throws; the timers never hold DSH open.
 * `options.schedule` and `options.delays` are for the test.
 */
export function tellWhenReady (options = {}) {
  const schedule = options.schedule || setTimeout
  const delays = Array.isArray(options.delays) ? options.delays : [500, 1500, 4000, 10000, 30000]
  let told = tellPoint()
  let tries = 0
  const next = () => {
    if (told || tries >= delays.length) return
    const timer = schedule(() => { told = tellPoint(); next() }, delays[tries++])
    if (timer !== undefined && timer !== null && typeof timer.unref === 'function') timer.unref()
  }
  next()
  return () => told
}
// ── end of the telling ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

// ── the seam the core installs a template through ───────────────────────────────────────────────────────────
/** The key of the seam on `globalThis`: the core installs the sample of a shipped template through it, the way it reaches the business base. */
export const SEAM = Symbol.for('kybernos.db')

/** What tables there are and how they are made, never a row: `[{ id, name, objects: [{ key, label, fields: [{ key, label, type, options, protection }] }] }]`. The widgets a person asks for are checked against it. */
export function shapeOf (service) {
  try {
    const real = typeof service === 'function' ? service() : service
    return real.snapshot().map(({ id, name, objects }) => ({
      id, name,
      objects: objects.map((o) => ({ key: o.key, label: o.label, fields: o.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, protection: f.protection, ...(f.options ? { options: f.options.map(({ key, label }) => ({ key, label })) } : {}) })) }))
    }))
  } catch (e) { return [] }
}

/**
 * Publishes `{ version: 1, install, contacts, shape, read, rights }` and answers what takes it off again. `shape` and `read` follow the rights of whoever asks (`rights`, access/index.mjs);
 * `contacts` and `install` do not, and what offers them to a person or an agent asks `rights` first. The service is reached when a call comes, never at boot. Since 2026-12-07 a template is installed as a
 * MODULE of the business base (modules/host.mjs), with the same answer as before.
 */
export function publishSeam (service, api, access, rules, hold, more = {}) {
  const { service: seen, ...rights } = access === undefined ? { service } : { service: access.guardService(service), rights: access.seam }
  const named = access === undefined ? (fn) => fn() : access.unnamed
  const seam = Object.freeze({ version: 1, install: (args) => installTemplateModule({ ...args, service }), contacts: contactsDoor(service, { hold }), ...(rules === undefined ? {} : { rules }), shape: () => named(() => shapeOf(seen)), ...rights, ...more,
    // a copy of the person's setup that is taken back (kybernos-cloud, setup-store.mjs): the database it had brought is closed, then removed
    discard: (id) => (typeof service === 'function' ? service() : service).discard(id),
    // the reads of the Tables page, for the other modules of this host (the figures of the widgets a person keeps); nothing here writes
    ...(api ? { read: Object.freeze({ state: () => named(() => api().state()), records: (q) => named(() => api().records(q)) }) } : {}) })
  try { globalThis[SEAM] = seam } catch (e) { return () => {} }
  return () => { try { if (globalThis[SEAM] === seam) delete globalThis[SEAM] } catch (e) { /* already gone */ } }
}

/** The service with its methods looked up at each call, so the tools can be built before the folder is touched. */
export const deferred = (get) => ({
  get dir () { return get().dir },
  list: () => get().list(),
  byId: (id) => get().byId(id),
  resolve: (id) => get().resolve(id),
  raw: (id) => get().raw(id),
  recoveryPending: id => get().recoveryPending(id),
  replaceMirror: (id, folder, fingerprint) => get().replaceMirror(id, folder, fingerprint),
  create: (def) => get().create(def),
  discard: (id) => get().discard(id),
  archive: (id, by) => get().archive(id, by),
  unarchive: (id) => get().unarchive(id),
  remove: (id) => get().remove(id),
  snapshot: () => get().snapshot(),
  close: () => get().close(),
})

/** True when the agent can call `db_list` (or when the tool registry is unreadable / PTC, fail-open). */
function agentCanUseDb (agent) {
  try {
    const tools = agent !== null && agent !== undefined && agent.ctx !== null && agent.ctx !== undefined && typeof agent.ctx.get === 'function' ? agent.ctx.get('tools') : undefined
    if (tools === undefined || tools === null) return true
    if (typeof tools.get === 'function') {
      if (tools.get('run_code', agent) !== undefined) return true
      return tools.get('db_list', agent) !== undefined
    }
    const list = typeof tools.schemas === 'function' ? tools.schemas(agent) : (typeof tools.getAll === 'function' ? tools.getAll(agent) : null)
    if (Array.isArray(list) === false) return true
    return list.some((t) => t !== null && typeof t === 'object' && (t.name === 'db_list' || t.name === 'run_code'))
  } catch (e) { return true }
}

/** Mounts the system prompt block for every agent; returns what to undo. Same two paths as kybernos-memory: a section per agent, the durable context as the last resort. */
function mountPrompt (ctx, snapshotFor, guide = () => [], productsDbFor = () => undefined) {
  const fibers = new WeakMap()
  let fallback = null
  let installed = 0
  let attached = false
  const offs = []
  const textFor = (agent) => () => {
    try {
      if (agent !== undefined && agentCanUseDb(agent) === false) return ''
      return renderBlock(snapshotFor(agent), guide(), productsDbFor(agent?.session?.id))
    } catch (e) { return '' }
  }
  const disposeFallback = () => {
    if (fallback === null) return
    const f = fallback
    fallback = null
    try { const task = typeof f.dispose === 'function' ? f.dispose() : undefined; if (task !== undefined && typeof task.catch === 'function') task.catch(() => {}) } catch (e) { /* already gone */ }
  }
  const installFallback = () => {
    if (fallback !== null || installed > 0) return
    fallback = ctx.inject(['systemPrompt'], (scope) => {
      scope.systemPrompt.context({
        name: SECTION_NAME,
        order: SECTION_ORDER,
        text: (context) => textFor(context?.agent)(),
      })
    })
  }
  const install = (agent) => {
    if (agent === null || typeof agent !== 'object' || fibers.has(agent)) return
    const agentCtx = agent.ctx
    if (agentCtx === null || typeof agentCtx !== 'object' || typeof agentCtx.inject !== 'function') { installFallback(); return }
    try {
      fibers.set(agent, agentCtx.inject(['systemPrompt'], (scope) => { scope.systemPrompt.section({ name: SECTION_NAME, order: SECTION_ORDER, text: textFor(agent) }) }))
      installed += 1
    } catch (e) {
      if (installed === 0) installFallback()
      say('prompt section not installed for an agent: ' + why(e))
    }
  }
  const dispose = (agent) => {
    const fiber = fibers.get(agent)
    if (fiber === undefined) return
    fibers.delete(agent)
    try { const task = typeof fiber.dispose === 'function' ? fiber.dispose() : undefined; if (task !== undefined && typeof task.catch === 'function') task.catch(() => {}) } catch (e) { /* the agent is going away */ }
  }
  const attachAgents = (agents) => {
    if (attached === true) return false
    if (agents === null || agents === undefined || typeof ctx.on !== 'function') return false
    const live = typeof agents.list === 'function' ? agents.list() : (typeof agents[Symbol.iterator] === 'function' ? [...agents] : null)
    if (Array.isArray(live) === false) return false
    attached = true
    disposeFallback()
    try { for (const agent of live) install(agent) } catch (e) { /* no list of running agents: new ones are caught below */ }
    for (const [event, fn] of [['agent/created', ({ agent }) => install(agent)], ['agent/disposed', ({ agent }) => dispose(agent)]]) {
      try { const off = ctx.on(event, fn); if (typeof off === 'function') offs.push(off) } catch (e) { /* an engine without this event */ }
    }
    if (offs.length === 0 && installed === 0) installFallback()
    return true
  }
  let agents = null
  try { agents = ctx.get('agents') } catch (e) { agents = null }
  if (attachAgents(agents) !== true) {
    installFallback()
    if (typeof ctx.inject === 'function' && typeof ctx.on === 'function') {
      try {
        ctx.inject(['agents'], (scope) => {
          if (scope !== null && typeof scope === 'object') attachAgents(scope.agents)
        })
      } catch (e) { /* stay on fallback */ }
    }
  }
  return () => {
    disposeFallback()
    for (const off of offs.splice(0)) { try { off() } catch (e) { /* already gone */ } }
  }
}

/**
 * The hosting a host process uses: the one it was given, else one pointed at a space somebody runs (two environment variables, development and self-hosting), else the person's own
 * cloud computers through their Kybernos account (`cloudHosting`: it offers nothing while no account is signed in or the server cannot host). Never throws.
 */
export function chooseHosting (given, env = process.env, cloud = cloudHosting) {
  try {
    if (given !== undefined && given !== null && typeof given.available === 'function') return given
    const own = envHosting(env)
    return own.available() ? own : cloud()
  } catch (e) { return unavailableHosting() }
}

/**
 * The publisher over a DSH home, or null when it cannot be built (then every db stays a local one). `holder.publisher` is what the service asks, through `ports.published` and
 * `ports.facade`, so the service can be made before the publisher exists.
 */
export function buildPublisher ({ home, service, options, holder }) {
  try {
    const root = dirname(dbsDir(home))
    const remote = options.remote !== null && typeof options.remote === 'object' ? options.remote : {}
    const registry = openPublishedRegistry({ file: join(root, REGISTRY_FILE) })
    const tmpRoot = join(root, 'tmp')
    try { rmSync(tmpRoot, { recursive: true, force: true }) } catch (e) { /* nothing left over from a cut-short pull */ }
    holder.publisher = makePublisher({ service, registry, hosting: chooseHosting(remote.hosting), tmpRoot, ports: { fetch: remote.fetch, now: remote.now, store: options.ports, log: say, timers: remote.timers } })
    return holder.publisher
  } catch (e) {
    holder.publisher = null
    say('publishing not available: ' + why(e))
    return null
  }
}

export function apply (ctx, options = {}) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return // no services to mount on: nothing to do, nothing to say
    const home = typeof options.home === 'string' && options.home !== '' ? options.home : dshHome()
    const holder = { publisher: null }
    const storePorts = {
      ...options.ports,
      published: (id) => { try { return holder.publisher !== null && holder.publisher.isPublished(id) } catch (e) { return false } },
      facade: (id, rawOf) => (holder.publisher === null ? null : holder.publisher.facade(id, rawOf)),
    }
    const service = deferred(lazyService(dbsDir(home), storePorts))
    // Who may do what (access/). `service` is the host's own way in; `seen` is the apps as whoever asks may see them, and it is what the page and the agents' tools are given. Off until an
    // administrator turns the rights on: both are then the same.
    const access = makeAccess({ file: join(dirname(dbsDir(home)), 'rights.json'), signer: makeSigner({ get: (name) => ctx.get(name) }), ...options.accessPorts })
    const seen = access.guardService(service)
    let held = null
    const retraits = []
    // The business rules (modules/rules.mjs): what the store refuses, what waits for the person, what is done once a record is written.
    const rules = makeRules({ service, access, paths: pathsOf(dbsDir(home)), file: join(dirname(dbsDir(home)), 'rules.json'), four: () => held?.kept() ?? null, ask: makeAskOnce({ get: (name) => ctx.get(name), purpose: 'kybernos-rule-read' }), log: say })
    // Receipts and invoices, read once whether they are dropped on the page or sent in a chat (agent/documents.mjs).
    const documents = makeDocuments({ service: seen, ask: makeAskOnce({ get: (name) => ctx.get(name), purpose: 'kybernos-document-read', ms: 40000 }), files: () => ctx.get('attachments'), ...options.documentPorts })
    const publisher = buildPublisher({ home, service, options, holder })
    tellWhenReady(options)
    retraits.push(publishSeam(service, () => api, access, { ...rules.deals, skills: rules.skills }, (...args) => (held === null ? NOT_HELD : held.call(...args)), {
      administrator: (person) => access.isAdmin(person),
    }))
    // The apps the templates made before modules existed move into the business base once, a few seconds after start (owner decision 2026-12-07). A timer that never holds DSH open.
    if (options.migrate !== false) {
      const timer = setTimeout(() => { try { migrateTemplateApps({ service, log: say }) } catch (e) { say('migration not run: ' + why(e)) } try { rules.ensure() } catch (e) { say('the business rules are not there: ' + why(e)) } }, Number.isFinite(options.migrateAfterMs) ? options.migrateAfterMs : 3000)
      if (timer !== undefined && timer !== null && typeof timer.unref === 'function') timer.unref()
      retraits.push(() => clearTimeout(timer))
    }
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        for (const retrait of retraits.splice(0).reverse()) { try { retrait() } catch (e) { /* already gone */ } }
        try { service.close() } catch (e) { /* never opened, or already closed */ }
      }, 'kybernos-db: tools, prompt block and approvals')
    }

    // The routes of the Tables page (routes.mjs): every data route needs DSH's signed session.
    const remote = publisher === null ? undefined : { info: (id) => publisher.info(id), hosting: () => publisher.hostingState() }
    let moduleAdded = () => {} // the tools of a module, once the tools are there
    const cards = makeCards({ file: join(dirname(dbsDir(home)), 'cards.json') })
    const api = makeApi({ service: seen, ports: { cards, paths: pathsOf(dbsDir(home)), deals: () => globalThis[Symbol.for('kybernos.crm')]?.deals?.() ?? [], added: (id) => moduleAdded(id), hold: (...args) => (held === null ? NOT_HELD : held.call(...args)), markers: () => readMarkers(join(dirname(dbsDir(home)), MARKER_FILE)), remote, ...options.toolPorts } })
    // The usual Tables listener serves owner routes. Never offer it as a
    // member gateway. Only a trusted host can inject a separate registrar,
    // an explicit database and its administrator-managed policy file.
    try {
      const { server, db, file } = options.projectRead || {}
      const ownerServer = ctx.get('webServer')
      if (ownerServer && server && server !== ownerServer && typeof server.register === 'function' && typeof ctx.effect === 'function' && isUlid(db) && typeof file === 'string' && isAbsolute(file)) {
        const lookup = projectGrants({ file, db, home })
        let enabled = false
        const changes = {}
        const mountChange = (key, make, required) => {
          const ports = options.projectRead[key]
          if (!ports || !['lookupGrant', 'isPublished', ...required].every(k => typeof ports[k] === 'function')) return
          let writable = false
          const door = make({ service, api, db, space: ports.space, lookupMember: ports.lookupMember, listPeople: ports.listPeople, isPublished: ports.isPublished,
            listCustomers: ports.listCustomers, participants: ports.participants, propose: ports.propose, manage: ports.manage === true, store: ports.store, views: changes.views,
            lookupGrant (q) {
              if (!enabled || !writable) return null
              const read = lookup(q)
              if (!read) return null
              const grant = ports.lookupGrant(q)
              if (typeof grant?.then === 'function') return grant
              return grant?.kind === read.kind && grant.role === read.role ? grant : null
            } })
          const path = ROUTE + 'project-' + key
          const handler = projectChangeHandler(key, door, () => enabled && writable)
          const remove = server.register({ kind: 'exact', path, handler })
          if (typeof remove !== 'function') return
          retraits.push(() => { writable = false; remove() })
          writable = true
          changes[key] = door
        }
        const handler = projectReadHandler({ service, api, db, changes, lookupGrant: request => enabled ? lookup(request) : null })
        const off = server.register({ kind: 'exact', path: ROUTE + 'projects', handler })
        if (typeof off === 'function') {
          retraits.push(() => { enabled = false; off() })
          enabled = true
          mountChange('assignment', makeProjectAssign, ['lookupMember', 'listPeople'])
          mountChange('edit', makeProjectEdit, [])
          mountChange('views', projectViewSession, ['propose'])
          mountChange('activity', projectActivity, [])
          if (typeof options.projectRead.discussion?.store?.exchange === 'function') mountChange('discussion', projectDiscussion, ['participants'])
          const store = options.projectRead.preferences?.store
          if (typeof store?.load === 'function' && typeof store?.replace === 'function') mountChange('preferences', projectPreferences, [])
          if (options.projectRead.view === true) {
            for (const route of projectViewRoutes(() => enabled)) {
              const remove = server.register(route)
              if (typeof remove === 'function') retraits.push(remove)
            }
          }
        }
      }
    } catch { say('project reads not mounted') }
    // A dashboard shared as a snapshot (share/): it reads the same two routes the Dashboards page reads, through this door, and publishes through `options.snapshots` when the account gives one.
    const share = makeSharing({ api, dashboardsDir: join(home, 'kybernos', 'dashboards', 'files'), sharesDir: join(home, 'kybernos', 'shares'), snapshots: options.snapshots })
    // Live orders (live/): a shop writes into a table by API with no model in the way, the page hears every change at once, and an order that ships calls the shop back.
    let live = null
    try {
      live = makeLive({ service, log: say })
      try { live.links = makeLinks({ service, call: options.connectorCall || null, log: say }) } catch (e) { live.links = null; say('live links not available: ' + why(e)) }
      const timer = setInterval(() => { try { live.tick() } catch (e) { /* the next tick tries again */ } try { if (live.links) live.links.tick() } catch (e) { /* the same */ } }, Number.isFinite(options.liveTickMs) ? options.liveTickMs : 1000)
      if (timer !== undefined && timer !== null && typeof timer.unref === 'function') timer.unref()
      retraits.push(() => clearInterval(timer))
    } catch (e) { live = null; say('live orders not available: ' + why(e)) }
    // The e-invoicing platform and the card payments (connect/): asked on a click, and what they answered looked at again from time to time.
    let services = null
    try {
      services = makeServices({ service, cards, ...options.servicePorts })
      const timer = setInterval(() => { services.tick().catch((e) => say('the invoicing services could not be looked at: ' + why(e))) }, Number.isFinite(options.servicesEveryMs) ? options.servicesEveryMs : 600000)
      if (typeof timer.unref === 'function') timer.unref()
      retraits.push(() => clearInterval(timer))
    } catch (e) { services = null; say('invoicing services not available: ' + why(e)) }
    // Native e-signature (esign/): the evidence store is the truth, the business `signature_requests` table its mirror, kept in step by an outbox. Opened lazily on the
    // first request or delivery; a failure to build it leaves every other route in place and never stops DSH from starting.
    let signatures = null
    try {
      signatures = makeSignatures({ service, paths: pathsOf(dbsDir(home)), log: say })
      // the start-up replay of whatever a crash left undelivered, then a steady push to the mirror; neither timer holds DSH open
      const replay = setTimeout(() => { try { signatures.deliver() } catch (e) { /* the interval tries again */ } }, Number.isFinite(options.esignReplayMs) ? options.esignReplayMs : 3000)
      if (replay !== undefined && replay !== null && typeof replay.unref === 'function') replay.unref()
      const tick = setInterval(() => { try { signatures.deliver() } catch (e) { /* the next tick tries again */ } }, Number.isFinite(options.esignTickMs) ? options.esignTickMs : 5000)
      if (tick !== undefined && tick !== null && typeof tick.unref === 'function') tick.unref()
      retraits.push(() => clearTimeout(replay), () => clearInterval(tick), () => signatures.close())
    } catch (e) { signatures = null; say('e-signature not available: ' + why(e)) }
    const fingerprintOf = (id) => { try { const r = service.byId(id); return r.ok ? r.db.fingerprint() : null } catch (e) { return null } }
    // What an agent may not change alone in the products waits for the person in the one « To approve » thread (held.mjs).
    try { held = makeHeld({ service, access, file: join(dirname(dbsDir(home)), 'approvals.json'), rules, heard: rules.waiting }); retraits.push(joinThread({ ...held.source, who: access.approver })) } catch (e) { say('changes that wait for a person not available: ' + why(e)) }
    // Comments on the screens of an app, sent to a chat and taken back (screen-comments.mjs).
    const layouts = makeScreenLayouts({ service: seen, file: join(dirname(dbsDir(home)), 'layouts.json') })
    // What Kaby is told in the chat of one app, written by an administrator (modules/module-knowledge.mjs).
    const knowledge = makeModuleKnowledge({ service: seen, access, file: join(dirname(dbsDir(home)), 'module-knowledge.json') })
    const comments = makeScreenComments({ service: seen, layouts, recall: knowledge.recall, file: join(dirname(dbsDir(home)), 'comments.json'), folder: join(dirname(dbsDir(home)), 'apps'), controller: () => ctx.get('sessionController'), archived: () => ctx.get('workspaceRegistry')?.archivedSessionIds ?? [], waiting: () => (held === null ? [] : held.source.list().items) })
    // What of an app is published, and its pages (web/register.mjs); the files for Kaby go where the chats of the apps work.
    const site = makeSite({ service: seen, owner: service, file: join(dirname(dbsDir(home)), 'site.json'), folder: join(dirname(dbsDir(home)), 'apps') })
    // The chat of a ticket is a session of DSH, one per ticket (modules/ticket-chat.mjs).
    const tickets = makeTicketChat({ service, seen, folder: join(dirname(dbsDir(home)), 'helpdesk'), controller: () => ctx.get('sessionController'), archived: () => ctx.get('workspaceRegistry')?.archivedSessionIds ?? [] })
    mountTicketContext(ctx, tickets, access.asAgent, say)
    // So is the chat of a channel or of a call (modules/record-chat.mjs).
    const talks = makeRecordChat({ service, seen, folder: join(dirname(dbsDir(home)), 'discussions'), controller: () => ctx.get('sessionController'), archived: () => ctx.get('workspaceRegistry')?.archivedSessionIds ?? [] })
    mountChatContext(ctx, { name: RECORD_CONTEXT, chat: talks, asAgent: access.asAgent, log: say })
    mountChatContext(ctx, { name: 'kybernos:app-chat', chat: comments, asAgent: access.asAgent, log: say })
    const mountWeb = (c) => {
      try {
        const own = c.get('webServer')
        const webServer = own === undefined ? undefined : access.guardServer(own, isReserved)
        if (webServer !== undefined) retraits.push(...mountRightsRoutes(webServer, access), ...mountRoutes(webServer, api, publisher === null ? undefined : access.guardPublisher(publisher), comments, layouts, tickets, rules, site, makeContractDoor({ api, service, signatures }), talks, cards, documents, services ?? undefined, (b, req) => knowledge.act(b, access.approver(req))))
        if (webServer !== undefined && live !== null) retraits.push(...mountLiveRoutes(webServer, live, fingerprintOf))
        if (webServer !== undefined && signatures !== null) retraits.push(...mountSignatureRoutes(webServer, signatures), ...mountSigningRoutes(webServer, signatures))
      } catch (e) { say('routes not mounted: ' + why(e)) }
    }
    // the mirror of a published app is kept fresh on a timer that never holds DSH open and is taken off with everything else
    if (publisher !== null) {
      try { publisher.start({ ...(options.remote && options.remote.pollMs ? { everyMs: options.remote.pollMs } : {}), ...(options.remote && options.remote.firstPollMs ? { firstMs: options.remote.firstPollMs } : {}) }); retraits.push(() => publisher.stop()) } catch (e) { say('the mirror is not kept fresh: ' + why(e)) }
    }
    // what a rule does once a record is written is done from the journal, a moment later, whoever wrote
    if (options.rulesEveryMs !== 0) {
      let told = '', beats = 0
      const beat = setInterval(() => { try { rules.tick(); if (++beats % 10 === 1) site.tick() } catch (e) { const t = why(e); if (t !== told) { told = t; say('the rules could not act: ' + t) } } }, Number.isFinite(options.rulesEveryMs) ? options.rulesEveryMs : 3000)
      if (typeof beat.unref === 'function') beat.unref()
      retraits.push(() => clearInterval(beat))
    }
    if (ctx.get('webServer') !== undefined) mountWeb(ctx)
    else ctx.inject(['webServer'], mountWeb)

    const mountTools = (c) => {
      try {
        const registry = c.get('tools')
        if (registry === undefined) return
        const signer = makeSigner({ get: (name) => ctx.get(name) })
        const hold = held === null ? undefined : held.call
        const put = (tool) => { const retrait = registry.register(access.guardTool(tool)); if (typeof retrait === 'function') retraits.push(retrait) }
        // these tools cost words in every chat: they are there only once the base has a module they serve
        const there = new Set()
        const once = (name, tools) => { if (!there.has(name)) { there.add(name); for (const tool of tools()) put(tool) } }
        const toolsFor = (id) => { once('layout', () => [layouts.tool()]); if (id === ALM || id === ALM_FIXES) once('alm', () => almTools(seen, { signer })); if (id === APPOINTMENTS) once('slots', () => [slotTool(seen)]); if (GOODS.includes(id)) once('supply', () => supplyTools(seen, { signer, hold })); if (MONEY.includes(id)) once('money', () => moneyTools(seen, { signer, hold, documents })); if (id === LEAVE || id === PAYROLL || id === COURSES) once('team', () => [teamTool(seen, { signer })]) }
        moduleAdded = toolsFor
        for (const tool of [...dbTools(seen, { importsDir: join(home, 'kybernos', 'imports'), share, signer, hold, ...options.toolPorts }), ...moduleTools(seen, { paths: pathsOf(dbsDir(home)), added: toolsFor }), ...stockTools(seen, { signer, hold }), comments.tool(signer), ruleTool(rules, signer), ...(live !== null && live.links ? linkTools(live.links) : []), ...(signatures !== null ? esignTools(signatures) : [])]) put(tool)
        for (const tool of [...sourceTools({ call: () => options.connectorCall || seamCall(), importsDir: () => join(home, 'kybernos', 'imports') }), ...importLinksTools(seen)]) put(tool)
        const base = businessOf(service, pathsOf(dbsDir(home)))
        if (!base.err) for (const id of OFFERED) if (activeIn(base.db, id)) toolsFor(id)
      } catch (e) { say('tools not registered: ' + why(e)) }
    }
    if (ctx.get('tools') !== undefined) mountTools(ctx)
    else ctx.inject(['tools'], mountTools)

    // The approval of a change of structure, of a write to a protected field and of reading one in clear: the engine asks the person before the tool runs.
    if (typeof ctx.on === 'function') {
      const retrait = ctx.on('tools/pre-execute', async (exec, next) => {
        const gateOf = (fn) => access.asAgent(exec, fn)
        let gate = null
        try { gate = gateOf(() => approvalGate(seen, exec)) } catch (e) { gate = null }
        if (gate === null) { try { gate = gateOf(() => moduleGate(seen, exec, pathsOf(dbsDir(home)))) } catch (e) { gate = null } }
        if (gate === null) { try { gate = gateOf(() => linkGate(seen, exec)) } catch (e) { gate = null } }
        if (gate === null && signatures !== null) { try { gate = gateOf(() => esignGate(signatures, exec)) } catch (e) { gate = null } }
        return gate === null ? next() : gate
      })
      if (typeof retrait === 'function') retraits.push(retrait)
      const heard = ctx.on('session/event', (session, event) => { try { comments.heard(session?.id, event) } catch (e) { /* never break a session */ } })
      if (typeof heard === 'function') retraits.push(heard)
    }

    try { retraits.push(mountPrompt(ctx, (agent) => access.asAgent({ agent }, () => seen.snapshot()), rules.guide, comments.productsDbFor)) } catch (e) { say('prompt block not mounted: ' + why(e)) }

    // The skill that says how to design a database is shipped here and seeded into <dsh home>/skills (a skill the user edited is never overwritten).
    try {
      for (const r of seedSkills({ home, sourceDir: SKILLS_DIR, names: SEEDED_SKILLS })) {
        if (r.action === 'created' || r.action === 'updated') say('skill ' + r.name + ' ' + r.action)
        else if (r.action === 'error' || r.action === 'no-source' || r.action === 'invalid-name') say('skill ' + r.name + ' not installed: ' + (r.error !== undefined ? r.error : r.action))
      }
    } catch (e) { say('skills not installed: ' + why(e)) }
  } catch (e) {
    say('host disabled: ' + why(e))
  }
}
