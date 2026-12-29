// Who is asking, and with which rights. While the rights are off (policy.mjs: nobody turned them on), nothing here does anything and every door opens as it always did.
//
// A request of the page or a call of an agent is run « as » somebody (`asPage`, `asAgent`); inside it, `service` gives apps seen with their rights (guard.mjs). What runs as nobody is the
// host's own work, which no person asked for (a shop's order that comes in, a timer, the signature of a customer): it keeps the store's own handles.
//
//   the owner of this Kybernos    an administrator, always. The rights can be damaged or badly written: the owner is never locked out
//   a person                      the profiles the policy gives to their id; somebody it does not list has no rights
//   an agent                      its profile, under the rights of the person it works for
//
// WHO AN AGENT WORKS FOR. The engine does not say who typed in a chat. While the owner is the only person here it is the owner. As soon as the policy lists somebody who is not an
// administrator, it could be any of them: an agent then has only what ALL of them have, and changes no structure. It is less than it could do, and never more than the person at the keyboard.

import { AsyncLocalStorage } from 'node:async_hooks'
import { EVERYTHING, NOTHING, agentProfiles, agentRights, emptyPolicy, isAdministrator, isPlain, narrowest, normalizePolicy, rightsOf } from '../core/index.mjs'
import { accountPerson, makeSigner } from '../agent/signer.mjs'
import { pagePerson, pageSeat } from '../page-person.mjs'
import { forbidden, guardDb } from './guard.mjs'
import { changesBetween, openRightsLog } from './log.mjs'
import { openPolicy } from './policy.mjs'

export { openPolicy } from './policy.mjs'

const no = (code, message) => ({ ok: false, code, message })
const quiet = (fn) => { try { return fn() } catch (e) { return undefined } }

export function makeAccess ({ file, account = accountPerson, seat = (req) => pageSeat(req, account), signer = makeSigner({ person: account }) }) {
  const store = openPolicy(file)
  const log = openRightsLog(file.replace(/\.json$/, '') + '-log.jsonl')
  const context = new AsyncLocalStorage()

  /** `{ kind: 'person', id?, name?, owner, admin, profiles }`; `where` is what pageSeat says. */
  const personOf = (policy, where) => {
    if (where === null) return { kind: 'person', owner: false, admin: false, profiles: [] }
    const id = where.person?.id
    const listed = policy.people.find((p) => p.id === id)
    const profiles = listed?.profiles ?? []
    return { kind: 'person', id, name: listed?.name ?? where.person?.name, owner: where.owner, admin: where.owner || isAdministrator(policy, profiles), profiles }
  }
  const agentOf = (policy, exec) => {
    const sign = quiet(() => signer(exec)) ?? {}
    const others = policy.people.filter((p) => p.id !== quiet(account)?.id && !isAdministrator(policy, p.profiles))
    const alone = others.length === 0
    return { kind: 'agent', id: sign.agent?.name ?? sign.agent?.id ?? 'agent', admin: false, alone, others, person: alone ? { ...sign.person, owner: true } : null }
  }

  const levels = (policy, actor, db, object) => {
    if (actor.kind === 'person') return actor.admin ? EVERYTHING : rightsOf(policy, actor.profiles, db, object)
    const mine = rightsOf(policy, agentProfiles(policy, actor.id), db, object)
    return agentRights(mine, actor.others.reduce((all, p) => narrowest(all, rightsOf(policy, p.profiles, db, object)), EVERYTHING))
  }

  /** The one who is asking now, or null: the rights are off, or it is the host's own work, or an administrator, for whom nothing is limited. */
  const limitedActor = () => { const a = context.getStore(); return a === undefined || a.admin ? null : a }

  const guarded = (db) => {
    const actor = limitedActor()
    if (actor === null || db.limited === true) return db
    const { policy } = store.read()
    const id = db.info().id
    const known = new Map()
    const rights = (object) => {
      if (typeof object !== 'string') return NOTHING
      if (!known.has(object)) known.set(object, levels(policy, actor, id, object))
      return known.get(object)
    }
    const who = actor.kind === 'agent' ? actor.person : actor
    const mine = who === null || (who.id === undefined && !who.owner) ? null : { id: who.id, owner: who.owner === true, names: [who.name].filter((n) => typeof n === 'string').map((n) => n.trim().toLowerCase()) }
    return guardDb({ db, rights, mine })
  }

  /** The service of apps (agent/service.mjs) as the one who asks sees it. */
  const guardService = (service) => {
    const see = (r) => {
      if (!r.ok || limitedActor() === null) return r
      const db = guarded(r.db)
      return db.objects({ all: true }).length > 0 ? { ok: true, db } : no('unknown_db', 'no such database')
    }
    const byId = (id) => see(service.byId(id))
    const list = () => (limitedActor() === null ? service.list() : service.list().filter((d) => byId(d.id).ok))
    const own = (fn) => (...args) => (limitedActor() === null ? fn(...args) : forbidden('only an administrator changes this'))
    return {
      get dir () { return service.dir },
      list,
      byId,
      resolve (id) {
        if (limitedActor() === null) return service.resolve(id)
        if (id !== undefined && id !== null) return see(service.resolve(id))
        // « the only one there is » is the only one they see
        const all = list().filter((d) => d.archived === null)
        if (all.length === 0) return no('no_db', 'There is no database you may see here.')
        return all.length === 1 ? byId(all[0].id) : no('which_db', 'There are several databases: pass `db` with one of these ids: ' + all.map((d) => d.id + ' (' + d.name + ')').join(', ') + '.')
      },
      raw: (id) => (limitedActor() === null ? service.raw(id) : byId(id)),
      recoveryPending: id => limitedActor() !== null || service.recoveryPending(id),
      snapshot () {
        const all = service.snapshot()
        return limitedActor() === null ? all : all.map((s) => ({ ...s, objects: s.objects.filter((o) => { const r = byId(s.id); return r.ok && r.db.objects().some((x) => x.key === o.key) }) })).filter((s) => s.objects.length > 0)
      },
      create: own((def) => service.create(def)),
      archive: own((id, by) => service.archive(id, by)),
      unarchive: own((id) => service.unarchive(id)),
      remove: own((id) => service.remove(id)),
      discard: (id) => { if (limitedActor() === null) service.discard(id) },
      replaceMirror: (id, folder, fingerprint) => (limitedActor() === null ? service.replaceMirror(id, folder, fingerprint) : forbidden()),
      close: () => service.close(),
    }
  }

  const run = (actorFor, fn) => {
    const now = store.read()
    // a turn of an agent can start inside somebody's request: what that request ran as never follows it
    if (now.state === 'off') return context.run(undefined, fn)
    return context.run(actorFor(now.policy), fn)
  }
  const asPage = (req, fn) => run((policy) => personOf(policy, seat(req)), fn)
  /**
   * A tool that builds (tables, modules, links with other apps, signatures) is not about rows: it belongs to an administrator, who approves it on the card the call shows them. It runs with
   * the whole app in hand while the owner is the only person here, and is refused as soon as somebody else could be the one asking.
   */
  const asAgent = (exec, fn, refused = () => null) => run((policy) => agentOf(policy, exec), () => {
    const a = limitedActor()
    if (a === null || !BUILDS.test(exec?.name ?? '')) return fn()
    return a.alone ? context.run(undefined, fn) : refused()
  })

  const limitedHere = () => { const { state, policy } = store.read(); return state === 'broken' || (state === 'on' && agentOf(policy, undefined).others.length > 0) }
  /**
   * What the other bundles of this host are handed with the seam (index.js, publishSeam): their own routes and tools reach the apps by it, and nothing in such a call says who asks.
   *   as(req, fn)     runs `fn` as the person of a request         run(exec, fn)   as an agent's call
   *   closed(req)     true when this person is not an administrator and the rights are on: for a screen that has no rights of its own and is therefore an administrator's (the CRM)
   *   shared()        true when somebody here is limited: an agent's tool of such a screen is then refused, since nobody can say for whom it is called
   */
  const seam = Object.freeze({
    as: asPage,
    run: asAgent,
    closed: (req) => { const { state, policy } = store.read(); return state !== 'off' && !personOf(policy, seat(req)).admin },
    shared: limitedHere,
  })

  return {
    asPage,
    asAgent,
    guardService,
    seam,
    /** A read of the seam that says nobody: the host's own work while everybody here may see everything, and nobody's, who sees nothing, as soon as somebody here is limited. */
    unnamed: (fn) => (context.getStore() === undefined && limitedHere() ? context.run(personOf(emptyPolicy(), null), fn) : fn()),
    /** The web server as the rest of this bundle uses it: each request is run as the person who made it, and a route `reserved(path)` says so answers an administrator only. */
    guardServer: (webServer, reserved = () => false) => ({
      register: (route) => webServer.register(route.auth === 'anonymous' ? route : {
        ...route,
        handler: (req, res) => asPage(req, () => {
          if (limitedActor() === null || !reserved(route.path)) return route.handler(req, res)
          res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          return res.end(JSON.stringify({ ok: false, ...FORBIDDEN }))
        }),
      }),
    }),
    /** The publisher (remote/publisher.mjs) without its two shortcuts to a web app: a limited person's write goes through the door above, which knows their rights. */
    guardPublisher: (publisher) => ({
      ...publisher,
      forwardWrite: (b) => (limitedActor() === null ? publisher.forwardWrite(b) : null),
      forwardUpload: (a) => (limitedActor() === null ? publisher.forwardUpload(a) : null),
    }),
    /** A tool whose every call is run as the agent that makes it. */
    guardTool: (tool) => ({
      ...tool,
      execute: async (args, exec) => asAgent({ ...exec, name: tool.name, agent: exec?.agent }, () => tool.execute(args, exec), () => ({ ok: false, error: 'forbidden', detail: 'only an administrator may do this, and somebody else could be asking you: tell the person to do it themselves on the Apps page' })),
    }),
    /** Who answers in the « To approve » thread: the person, and whether they are the owner once the rights are on. */
    approver: (req) => { if (store.read().state === 'off') return pagePerson(req, account); const s = seat(req); return s === null ? undefined : { ...s.person, ...(s.owner ? { owner: true } : {}) } },
    /** The name an administrator gave to this person, for a request that only knows their id. */
    nameOf: (id) => store.read().policy.people.find((p) => p.id === id)?.name,
    /** May this person (`approver`) set the rules of what waits? */
    isAdmin (by) { const { state, policy } = store.read(); return state === 'off' || personOf(policy, by === undefined ? null : { owner: by.owner === true, person: by }).admin },
    /** May this person (`approver`) answer a request that writes in these tables of this app? */
    mayApprove (by, db, objects) {
      const { state, policy } = store.read()
      if (state === 'off') return true
      const who = personOf(policy, by === undefined ? null : { owner: by.owner === true, person: by })
      return who.admin || (objects.length > 0 && objects.every((o) => { const r = levels(policy, who, db, o); return r.approve[1] === 2 && r.see[1] === 2 }))
    },

    /** What the page shows: who is there, and the whole policy for an administrator. */
    view (req) {
      const { state, policy, revision } = store.read()
      const me = personOf(policy, seat(req))
      return { ok: true, on: state !== 'off', broken: state === 'broken', me: { id: me.id ?? null, name: me.name ?? null, administrator: me.admin, owner: me.owner }, ...(me.admin ? { policy, revision } : {}) }
    },
    /** Every change of the rights (log.mjs), for an administrator. */
    history (req, q) {
      const where = seat(req)
      return where !== null && personOf(store.read().policy, where).admin ? log.read(q) : { ok: false, ...FORBIDDEN }
    },
    /** The whole policy, written by an administrator at the page. Turning the rights on takes the owner: they are the one it cannot lock out. */
    save (req, body) {
      const where = seat(req)
      const { state, policy } = store.read()
      const admin = where !== null && personOf(policy, where).admin && (state !== 'off' || where.owner)
      if (!admin) return { ok: false, ...FORBIDDEN }
      const next = isPlain(body.policy) ? normalizePolicy(body.policy) : { ok: false, errors: [] }
      if (next.ok && next.policy.on && next.policy.agents.default.length === 0) return { ok: false, error: 'invalid', message: 'say which profile the AI agents have before turning the rights on' }
      const r = store.save(body.policy, body.revision)
      const logged = !r.ok || log.add({ id: where.person?.id ?? null, name: personOf(policy, where).name ?? null, owner: where.owner }, changesBetween(policy, r.policy))
      return r.ok ? { ok: true, ...(logged ? {} : { unlogged: true }), on: r.state !== 'off', policy: r.policy, revision: r.revision } : { ok: false, error: r.code, message: r.message, ...(r.errors ? { errors: r.errors.slice(0, 8) } : {}) }
    },
  }
}

/** The routes that are an administrator's: the app itself, its publication, the feeds and links with other apps, the services that send invoices and take payments, the signatures. */
export const isReserved = (path) => /^\/kybernos-db\/(?:app|module|impact|publish-check|publish|unpublish|open-web|pages|page|refresh|layout|alm-live|live|live-secret|services|contract|esign\/(?!owner\.mjs$).*)$/.test(path)
const FORBIDDEN = Object.freeze({ error: 'forbidden', message: 'only an administrator may do this' })
/** The tools that build. */
const BUILDS = /^(?:db_(?:create|archive|restore)|object_define|field_add|field_update|relation_add|view_\w+|module_\w+|live_link_\w+|import_source|signature_\w+|app_screen_layout)$/
