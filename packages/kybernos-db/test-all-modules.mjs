// kybernos-db: every app of the Applications page, turned on in one base. Each module is tried alone elsewhere: here they share the tables, the fields and the limits of the same base.
//
//   node packages/kybernos-db/test-all-modules.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { OFFERED, installShipped } from './modules/shipped.mjs'
import { MAX_FIELDS, MAX_OBJECTS } from './store/index.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-all-modules-'))
test.after(() => rmSync(root, { recursive: true, force: true }))

for (const [name, ids] of [['in the order of the page', [...OFFERED]], ['the other way round', [...OFFERED].reverse()]]) {
  test('every app goes in the same base, ' + name, () => {
    const service = makeService({ dir: join(root, String(ids[0]), 'kybernos-db', 'dbs') })
    const paths = pathsOf(service.dir)
    const { db } = ensureBusiness({ service, file: paths.business, lang: 'fr' })
    for (const id of ids) { const r = installShipped(service, { id, lang: 'fr', snapshots: paths.snapshots }); assert.equal(r.ok, true, id + ': ' + JSON.stringify(r)) }
    const active = new Set(db.modules().filter((m) => m.state === 'active').map((m) => m.id))
    assert.deepEqual(ids.filter((id) => !active.has(id)), [])
    const objects = db.objects({ all: true })
    assert.ok(objects.length <= MAX_OBJECTS / 2, 'as much room again for the tables of the person: ' + objects.length)
    assert.deepEqual(objects.filter((o) => o.fields.length > MAX_FIELDS - 10).map((o) => o.key + ' ' + o.fields.length), [], 'room for fields of the person')
  })
}
