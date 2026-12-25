// Pilot data: real SQLite business base in a throwaway folder, invented rows only, no network.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createData } from './data.mjs'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { readBusiness } from '../packages/kybernos-db/modules/engine.mjs'
import { pathsOf } from '../packages/kybernos-db/modules/host.mjs'

let count = 0
const ok = (label, fn) => { fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-pilot-data-'))
process.on('exit', () => rmSync(root, { recursive: true, force: true }))
const dir = join(root, 'pilot')
const owner = { id: 'owner-1', role: 'owner' }
const reader = { id: 'reader-1', role: 'reader' }
const throws = (fn, hint) => assert.throws(fn, Error, hint)

const data = createData(dir)

ok('the base is a real SQLite kybernos-db on the new folder, with fictional seed rows only', () => {
  assert.equal(existsSync(join(dir, 'kybernos-db', 'dbs')), true)
  const ids = readdirSync(join(dir, 'kybernos-db', 'dbs')).filter((n) => /^[0-9A-Z]{26}$/.test(n))
  assert.equal(ids.length, 1, 'one business base')
  const file = join(dir, 'kybernos-db', 'dbs', ids[0], 'db.sqlite')
  assert.equal(existsSync(file), true, 'SQLite file exists')
  assert.equal(readFileSync(file).subarray(0, 16).toString('latin1'), 'SQLite format 3\u0000')
})

ok('owner and reader see 2 invented contacts and 3 projects, one linked at least to Atelier Lune', () => {
  const snap = data.snapshot(owner)
  assert.equal(snap.contacts.length, 2)
  const lune = snap.contacts.find((c) => c.name === 'Atelier Lune')
  assert.ok(lune, 'Atelier Lune is there')
  assert.equal(snap.projects.length, 3)
  assert.ok(snap.projects.some((p) => p.customer === lune.id), 'a project belongs to Atelier Lune')
  assert.ok(snap.projects.some((p) => p.customer === null), 'one project has no customer')
  for (const c of snap.contacts) assert.deepEqual(Object.keys(c).sort(), ['id', 'name'])
  for (const p of snap.projects) {
    assert.deepEqual(Object.keys(p).sort(), ['customer', 'id', 'status', 'title'])
    assert.ok(p.customer === null || typeof p.customer === 'string')
  }
  assert.deepEqual(data.snapshot(reader), snap, 'the reader sees the same safe view')
})

ok('no private field leaks: no email, kind, type or other values in the snapshot', () => {
  const text = JSON.stringify(data.snapshot(owner))
  for (const hidden of ['contact@atelier-lune.example', 'email', 'kind', 'type', 'crm_stage', 'deal_value']) assert.equal(text.includes(hidden), false, hidden + ' must not be exposed')
})

ok('only the owner renames; the reader is refused and nothing changes', () => {
  const lune = data.snapshot(owner).contacts.find((c) => c.name === 'Atelier Lune')
  throws(() => data.rename(reader, lune.id, 'Hacked'), 'reader rename refused')
  assert.equal(data.snapshot(owner).contacts.find((c) => c.id === lune.id).name, 'Atelier Lune')
  data.rename(owner, lune.id, 'Atelier Lune & Co')
  const after = data.snapshot(owner)
  assert.equal(after.contacts.find((c) => c.id === lune.id).name, 'Atelier Lune & Co')
  assert.equal(after.contacts.filter((c) => c.id === lune.id).length, 1, 'renamed in place, no duplicate')
  assert.ok(after.projects.some((p) => p.customer === lune.id), 'the project still points at the same contact id')
  assert.deepEqual(data.snapshot(reader).contacts.find((c) => c.id === lune.id).name, 'Atelier Lune & Co', 'the reader sees the new name')
  throws(() => data.rename(owner, 'no-such-id', 'X'), 'unknown contact refused')
  throws(() => data.rename(owner, lune.id, '   '), 'empty name refused')
})

ok('malformed or unknown actors are refused on both calls', () => {
  const bad = [null, undefined, 'owner', [], {}, { id: '', role: 'owner' }, { id: 'x', role: 'admin' }, { id: 7, role: 'owner' }, { id: 'x' }, { role: 'reader' }, { id: 'x', role: 'Owner' }]
  for (const actor of bad) {
    throws(() => data.snapshot(actor), 'snapshot refuses ' + JSON.stringify(actor))
    throws(() => data.rename(actor, 'anything', 'Name'), 'rename refuses ' + JSON.stringify(actor))
  }
})

ok('close is idempotent and a closed base refuses calls', () => {
  data.close()
  data.close()
  throws(() => data.snapshot(owner), 'closed')
})

ok('after close, the real app profile and SQLite rows survive; the reader role is read-only and personal fields stay hidden', () => {
  const dbsDir = join(dir, 'kybernos-db', 'dbs')
  const service = makeService({ dir: dbsDir })
  try {
    const dbId = readBusiness(pathsOf(dbsDir).business).db
    const db = service.byId(dbId).db
    const profile = db.profiles().find((p) => p.id === 'reader')
    assert.ok(profile, 'reader profile stored in the database')
    assert.deepEqual(profile.grants, [{ object: 'contact', do: ['read'] }, { object: 'project', do: ['read'] }])
    assert.equal(db.list('contact').length, 2)
    assert.equal(db.list('project').length, 3)
    assert.ok(db.list('contact').find((c) => c.values.name === 'Atelier Lune & Co'), 'rename was committed to SQLite')
    const api = makeApi({ service })
    const door = api.as({ kind: 'member', role: 'reader', id: 'reader-1' })
    const contacts = door.records({ db: dbId, object: 'contact' })
    assert.equal(contacts.ok, true, JSON.stringify(contacts))
    for (const r of contacts.records) {
      assert.equal('email' in r.values, false, 'personal email hidden by the real profile')
      assert.equal('phone' in r.values, false)
    }
    assert.equal(door.write({ db: dbId, object: 'contact', op: 'update', id: db.list('contact')[0].id, values: { name: 'Nope' } }).ok, false, 'the member door refuses a write')
    assert.equal(api.as({ kind: 'member', role: 'writer', id: 'x' }).records({ db: dbId, object: 'contact' }).ok, false, 'no profile, no read')
  } finally {
    service.close()
  }
})

console.log(`\n${count} checks passed`)
