import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'

for (const mode of ['same-id', 'empty', 'partial', 'invalid', 'unrelated']) test('pending mirror: ' + mode, t => {
  const dir = mkdtempSync(join(tmpdir(), 'swap-recovery-'))
  const svc = makeService({ dir })
  t.after(() => { svc.close(); rmSync(dir, { recursive: true, force: true }) })
  const { db } = svc.create({ name: 'Original', by: 'agent' })
  const id = db.info().id
  const live = join(dir, id)
  const saved = join(dir, '.old-' + id + '-0123abcd')
  const other = svc.create({ name: 'Other', by: 'agent' }).db.info().id
  svc.close()
  renameSync(live, saved)
  const bytes = readFileSync(join(saved, 'db.sqlite'))
  if (mode === 'same-id') assert.equal(svc.create({ id, name: 'Conflict', by: 'agent' }).code, 'exists')
  else mkdirSync(live)
  if (mode === 'partial') writeFileSync(join(live, 'note'), 'keep')
  if (mode === 'invalid') writeFileSync(join(live, 'db.sqlite'), 'broken')
  if (mode === 'unrelated') renameSync(join(dir, other, 'db.sqlite'), join(live, 'db.sqlite'))
  for (let n = 0; n < 2; n++) {
    const restarted = makeService({ dir })
    try {
      if (mode === 'empty' || mode === 'same-id') {
        assert.equal(restarted.raw(id).db.info().name, 'Original')
        assert.equal(existsSync(saved), false)
      } else {
        assert.deepEqual(readFileSync(join(saved, 'db.sqlite')), bytes)
        if (mode === 'partial') assert.equal(readFileSync(join(live, 'note'), 'utf8'), 'keep')
      }
    } finally { restarted.close() }
  }
})
