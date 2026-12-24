// Real Gate, plugin, SQLite and loopback sockets. Only the ticket issuer and the identities are fixtures.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { projectDiscussionStore } from '../packages/kybernos-db/modules/project-discussion.mjs'
import { DatabaseSync } from 'node:sqlite'
import { projectPreferenceStore } from '../packages/kybernos-db/modules/project-preferences.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../packages/kybernos-gate/core/config.mjs'
import { createGate } from '../packages/kybernos-gate/core/server.mjs'
import { apply, dbsDir } from '../packages/kybernos-db/index.js'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { projectTasksDoor } from '../packages/kybernos-db/modules/project-tasks.mjs'
import { installSession, SESSION_SECRET } from '../packages/kybernos-db/lib-session-test.mjs'
import { sessionSource } from '../packages/kybernos-db/session-guard.mjs'

const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const person = role => 'fixture-' + role
const random = () => randomBytes(24).toString('base64url')
export async function projectLab (enabled = true, withAssignments = false, withEdits = false, withCustomers = false, withRules = false, propose, { calendar = false, hideDue = false, personal = false, manage = false, history = false, chat = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'kb-project-gate-'))
  const home = join(root, 'home')
  const file = join(root, 'policy.json')
  const dispose = [() => rmSync(root, { recursive: true, force: true })]
  const close = async () => { for (const fn of dispose.splice(0).reverse()) await fn() }
  async function listen (handler) {
    const server = createServer(handler)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    dispose.push(() => { server.closeAllConnections(); server.close() })
    return 'http://127.0.0.1:' + server.address().port
  }
  try {
    installSession(home)
    const svc = makeService({ dir: dbsDir(home) })
    const db = ok(projectsDoor(svc).link({ lang: 'fr' })).db
    ok(projectTasksDoor(svc).link())
    const store = ok(svc.byId(db)).db
    const grants = [{ object: 'project', do: ['read'], fields: { budget: 'hidden', currency: 'hidden' } }]
    if (hideDue) grants.push({ object: 'project_task', do: ['read'], fields: { due_date: 'hidden' } })
    ok(store.setProfiles([{ id: 'reader', label: 'Reader', grants }], 'test'))
    const contacts = withCustomers ? ['Studio Azur', 'Maison Alba', 'Maison Alba', 'Not listed'].map(name => ok(store.create('contact', { name }, 'test')).record.id) : []
    for (const [title, status, health, progress, budget] of [['Atelier Horizon', 'in_progress', 'at_risk', 42, 17293], ['Portail partenaires', 'planned', 'on_track', 0, 900], ['Identité visuelle', 'done', 'on_track', 100, 3200]]) {
      const link = calendar && withCustomers ? { customer: contacts[status === 'done' ? 2 : 1] } : {}
      const project = ok(store.create('project', { title, status, health, progress, budget, currency: 'EUR', ...link, ...(calendar ? { end_date: '2028-02-14' } : {}) }, 'test')).record.id
      if (calendar) {
        const dates = status === 'in_progress' ? [['Validation <test>', '2028-02-29'], ['Livraison', '2028-03-01'], ['Cadrage', '2028-02-01'], ['À planifier', null]]
          : status === 'planned' ? [['Atelier client', '2028-02-29'], ['Préparation', '2028-02-09']] : []
        for (const [name, due_date] of dates) ok(store.create('project_task', { title: name, project, status: 'todo', due_date }, 'test'))
        continue
      }
      const task = ok(store.create('project_task', { title: 'Revue du dossier', project, status: status === 'done' ? 'done' : 'todo', due_date: '2027-01-21' }, 'test')).record.id
      if (history && status === 'in_progress') {
        const by = 'Private operator'
        ok(store.update('project', project, { progress: 51, budget: 65829 }, by))
        ok(store.remove('project', project, by)); ok(store.restore('project', project, by))
        for (let i = 0; i < 22; i++) ok(store.update('project', project, { budget: 66000 + i }, by))
        ok(store.update('project_task', task, { due_date: '2027-02-02' }, by))
        ok(store.update('project_task', task, { status: 'in_progress' }, by))
      }
    }
    if (propose) ok(store.create('project', { title: 'Studio Atlas', status: 'planned', health: 'at_risk', progress: 5, budget: 24000, currency: 'EUR' }, 'test'))
    if (withRules) {
      const rule = (id, event, field, value, message, object = 'project') => ({ id, object, event, action: event.startsWith('before') ? 'block' : 'hint', when: { field, op: 'eq', value }, message })
      ok(store.replaceRules('project', [
        rule('open', 'load', 'progress', 42, 'Vérifie les étapes restantes.'),
        rule('edit', 'change', 'progress', 0, 'Vérifie le point de départ <test>.'),
        rule('deny', 'beforeCreate', 'progress', 13, 'Server only'),
        rule('stop', 'beforeUpdate', 'progress', 100, 'Server only'),
      ], store.fingerprint(), 'test'))
      ok(store.replaceRules('project_task', [rule('task', 'change', 'status', 'done', 'Relis le dossier.', 'project_task')], store.fingerprint(), 'test'))
    }
    const before = store.fingerprint()
    svc.close()
    const policy = (status, ownerStatus = 'active') => writeFileSync(file, JSON.stringify({ version: 1, db, grants: [
      { id: person('reader'), kind: 'member', role: 'reader', status }, { id: person('owner'), kind: 'person', role: 'owner', status: ownerStatus },
    ] }), { mode: 0o600 })
    policy('active')
    const authority = Symbol.for('kybernos.trustedAuthority')
    const old = globalThis[authority]
    const secret = sessionSource.secret
    dispose.push(() => { sessionSource.secret = secret; if (old === undefined) delete globalThis[authority]; else globalThis[authority] = old })
    sessionSource.secret = () => SESSION_SECRET
    const routes = new Map()
    const server = { register (r) { routes.set(r.path, r.handler); return () => routes.delete(r.path) } }
    const main = { register: () => () => {} }
    const people = [{ id: 'member-001', name: 'Lina Martin' }, { id: 'member-002', name: 'Sam Noël' }, { id: 'member-003', name: 'Former member' }]
    const access = { active: true, allowed: true, visible: true }
    const rights = {
      space: 'fixture-space', isPublished: id => id !== db,
      lookupGrant: q => q.id === person('owner') && access.allowed ? { ...q, kind: 'person', role: 'owner', status: 'active', write: true } : null,
    }
    const edit = !withEdits ? undefined : !withCustomers ? rights : {
      ...rights, listCustomers: q => q.actor === person('owner') && q.db === db && q.space === rights.space && access.visible ? contacts.slice(0, 3) : [],
    }
    const assignment = withAssignments ? {
      ...rights,
      lookupMember: q => ({ ...q, status: access.active && people.slice(0, 2).some(p => p.id === q.id) ? 'active' : 'revoked' }),
      listPeople: () => access.visible ? people : [],
    } : undefined
    const views = propose ? { ...rights, propose, manage } : undefined
    let preferences
    if (personal) {
      const sql = new DatabaseSync(join(root, 'personal.sqlite'))
      dispose.push(() => sql.close())
      preferences = { ...rights, store: projectPreferenceStore(sql), lookupGrant: q => !access.active ? null : {
        ...q, ...(q.id === person('owner') ? { kind: 'person', role: 'owner' } : { kind: 'member', role: 'reader' }), status: 'active', preferences: true,
      } }
    }
    const activity = history ? { ...rights, isPublished: id => id !== db || access.publishing === true,
      lookupGrant: q => !access.active ? null : {
        ...q, ...(q.id === person('owner') ? { kind: 'person', role: 'owner' } : { kind: 'member', role: 'reader' }), status: 'active', activity: true,
      } } : undefined
    let discussion
    if (chat) {
      const path = join(root, 'discussion.sqlite')
      const sql = new DatabaseSync(path)
      dispose.push(() => sql.close())
      access.messages = () => {
        const check = new DatabaseSync(path, { readOnly: true })
        try { return check.prepare('SELECT count(*) AS n FROM project_messages').get().n } finally { check.close() }
      }
      access.epoch = randomUUID()
      access.people = [{ id: person('owner'), name: 'Lina Martin' }, { id: person('reader'), name: 'Sam Noël' }]
      discussion = { ...rights, store: projectDiscussionStore(sql), isPublished: id => id !== db || access.publishing === true,
        lookupGrant: q => !access.active ? null : {
          ...q, ...(q.id === person('owner') ? { kind: 'person', role: 'owner' } : { kind: 'member', role: 'reader' }),
          status: 'active', discussion: true, post: access.allowed && q.id === person('owner'),
        },
        participants: q => {
          const epoch = access.epoch
          if (access.rotate) access.epoch = randomUUID()
          return access.visible ? { ...q, epoch, people: access.people } : null
        },
      }
    }
    apply({ get: k => k === 'webServer' ? main : undefined, inject () {}, on () {}, effect: fn => dispose.push(fn()) }, { home, delays: [], migrate: false, projectRead: { server, db, file, view: true, assignment, edit, views, preferences, activity, discussion } })
    const seen = []
    const upstream = await listen((req, res) => {
      seen.push([req.url, Boolean(req.headers['x-kybernos-person'])])
      const handler = routes.get(req.url)
      if (!handler) { res.writeHead(404); res.end(); return }
      handler(req, res)
    })
    const tickets = new Map()
    const issuer = await listen(async (req, res) => {
      let body = ''
      for await (const chunk of req) body += chunk
      const { ticket, person: who } = JSON.parse(body)
      const id = tickets.get(ticket)
      tickets.delete(ticket)
      res.writeHead(id || who ? 200 : 410, { 'content-type': 'application/json' })
      res.end(JSON.stringify(id ? { person: id } : { allowed: [person('owner'), person('reader')].includes(who) }))
    })
    const config = await loadConfig({ DSH_HOME: home, KYBERNOS_GATE_PORT: '0', KYBERNOS_GATE_UPSTREAM: upstream, KYBERNOS_GATE_TICKET_URL: issuer + '/v1/computer/tickets/redeem', KYBERNOS_GATE_TICKET_TOKEN: random(), KYBERNOS_GATE_PROJECT_READ: enabled ? '1' : '0' })
    const gate = createGate(config, { log () {} })
    const { port } = await gate.listen()
    dispose.push(() => gate.close())
    const host = '127.0.0.1:' + port
    globalThis[authority] = h => h === host
    const origin = 'http://' + host
    return { origin, seen, close, access, revoke: () => policy('revoked'), revokeOwner: () => policy('active', 'revoked'), restoreGrants: () => policy('active'), disableRules () {
      const again = makeService({ dir: dbsDir(home) })
      try { const base = ok(again.byId(db)).db; ok(base.replaceRules('project', [], base.fingerprint(), 'test')) } finally { again.close() }
    }, viewState () {
      const again = makeService({ dir: dbsDir(home) })
      try {
        const base = ok(again.byId(db)).db
        return { views: base.listViews('project'), records: base.list('project') }
      } finally { again.close() }
    }, changes () {
      const again = makeService({ dir: dbsDir(home) })
      try { return ok(again.byId(db)).db.journal().filter(o => o.kind === 'update').length } finally { again.close() }
    }, unchanged () {
      const again = makeService({ dir: dbsDir(home) })
      try { return ok(again.byId(db)).db.fingerprint() === before } finally { again.close() }
    }, link (role) {
      const key = random()
      tickets.set(key, person(role))
      return origin + '/__gate/ticket?t=' + key + '&next=/projects'
    } }
  } catch (e) { await close(); throw e }
}
