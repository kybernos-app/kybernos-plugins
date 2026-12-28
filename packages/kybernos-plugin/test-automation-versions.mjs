import { strict as assert } from 'node:assert'
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { archiveEdit, forgetVersions, previousVersions, runRevision } from './automation-versions.mjs'

const dir = mkdtempSync(join(tmpdir(), 'kb-versions-'))
const file = join(dir, 'tasks.json')
const base = { id: '../../task', name: 'Report', createdAt: '2026-01-01T00:00:00Z', prompt: 'Read this', active: true, approvals: 'auto', homeSessionId: 'private', trigger: { secret: 'private' }, schedule: { mode: 'webhook', secret: 'private' } }
const next = { ...base, prompt: 'Read that', updatedAt: '2026-01-02T00:00:00Z' }
const pin = runRevision(base)
assert.match(pin, /^[a-f0-9]{24}$/)
assert.equal(runRevision({ ...base, updatedAt: next.updatedAt, nextRun: 'later', history: [{ status: 'error' }], trigger: { secret: 'rotated' }, active: false }), pin)
assert.notEqual(runRevision(next), pin)
assert.notEqual(runRevision({ ...base, approvals: 'ask' }), pin)
assert.notEqual(runRevision({ ...base, workspaceHint: 'new' }), pin)
assert.equal(runRevision({ ...base, needs: ['b', 'a'] }), runRevision({ ...base, needs: ['a', 'b'] }))
assert.deepEqual(previousVersions(file, base), [])
archiveEdit(file, { ...base, prompt: 'x'.repeat(4500) + ' token=private' }, next)
archiveEdit(file, { ...base, prompt: 'password=private' }, next)
archiveEdit(file, base, { ...base, active: false })
assert.deepEqual(previousVersions(file, next), [])
archiveEdit(file, base, next)
archiveEdit(file, base, next)
assert.equal(previousVersions(file, next).length, 1)
assert.equal(previousVersions(file, next)[0].revision, pin)
assert.deepEqual(previousVersions(file, { ...next, createdAt: 'other' }), [])
const folder = join(dir, 'automation-versions')
const archive = join(folder, readdirSync(folder)[0])
assert.equal(statSync(archive).mode & 0o777, 0o600)
assert.ok(!readFileSync(archive, 'utf8').includes('private'))
for (let n = 0; n < 25; n++) archiveEdit(file, { ...base, prompt: 'Report ' + n }, next)
const rows = previousVersions(file, next)
assert.equal(rows.length, 20)
assert.equal(rows[0].draft.prompt, 'Report 24')
rows[0].draft.prompt = 'changed'
writeFileSync(archive, JSON.stringify(rows))
assert.throws(() => previousVersions(file, next))
forgetVersions(file, base)
assert.deepEqual(previousVersions(file, next), [])
console.log('Version history: scope, redaction, permissions, retention, integrity and deletion passed')
