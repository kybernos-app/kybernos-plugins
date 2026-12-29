// kybernos-db: a whole migration, end to end. A fake CRM is read by `import_source`, loaded by `records_import`, linked by `import_links_plan` then `records_update`.
// Hermetic: the connector is a fake, everything lives in a temp folder, every record is invented.
//
//   node packages/kybernos-db/test-import-links.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RELATION_NAMES, importLinksTools, planLinks } from './agent/import-links.mjs'
import { sourceTools } from './agent/import-source.mjs'
import { makeService } from './agent/service.mjs'
import { tools } from './agent/tools.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-import-links-'))
const imports = join(root, 'imports')
mkdirSync(imports)
const clock = () => { let t = Date.UTC(2026, 9, 30, 9, 0, 0); return () => (t += 1) }
const sequence = () => { let i = 0; return (len) => { i += 1; return Uint8Array.from({ length: len }, (_, k) => (i * 31 + k * 7 + 1) & 255) } }
const service = makeService({ dir: join(root, 'dbs'), ports: { now: clock(), random: sequence() } })

const TOTAL = 251
const crm = {
  HUBSPOT_LIST_COMPANIES: Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, properties: { name: 'Company ' + i } })),
  HUBSPOT_LIST_CONTACTS: Array.from({ length: TOTAL }, (_, i) => ({ id: 'p' + i, properties: { name: 'Person ' + i, email: 'p' + i + '@example.test' }, associations: { companies: { results: [{ id: 'c' + (i % 12) }] } } })),
}
let breakAt = null
const seam = async (tool, args) => {
  const start = Number(args.after ?? 0)
  if (breakAt === 'error' && start > 0) return { ok: false, error: 'rate limit' }
  const all = crm[tool]
  const results = all.slice(start, start + (breakAt === 'short' ? 40 : 100))
  const end = start + 100
  return { ok: true, data: { results, ...(end < all.length ? { paging: { next: { after: String(end) } } } : {}) } }
}
const T = Object.fromEntries([...tools(service, { importsDir: imports }), ...sourceTools({ call: () => seam, importsDir: () => imports }), ...importLinksTools(service)].map((t) => [t.name, t]))
const good = async (name, args) => { const r = await T[name].execute(args); assert.equal(r.ok, true, name + ': ' + JSON.stringify(r).slice(0, 600)); return r }
const total = async (object) => (await good('records_list', { object, limit: 1 })).total
const text = (key) => ({ key, type: 'text', label: key })
const CONTACTS = { tool: 'HUBSPOT_LIST_CONTACTS', args: { associations: ['companies'] }, columns: { ID: 'id', Name: 'properties.name', Email: 'properties.email', Company: 'associations.companies.results.*.id' } }
const load = async () => {
  const src = await good('import_source', CONTACTS)
  assert.equal(src.records, TOTAL)
  return good('records_import', { object: 'contact', import: src.import, columns: { ID: 'ref', Name: 'title', Email: 'email', Company: 'company_ref' }, key: 'ref' })
}
const PLAN = { object: 'contact', field: 'company', from: 'company_ref', key: 'ref' }

try {
  await good('db_create', { name: 'Desk' })
  await good('object_define', { key: 'company', label: 'Companies', title: 'title', fields: [text('title'), text('ref')] })
  await good('object_define', { key: 'contact', label: 'Contacts', title: 'title', fields: [text('title'), text('ref'), text('email'), text('company_ref')] })
  await good('relation_add', { object: 'contact', key: 'company', label: 'Company', to: 'company' })

  await ok('251 contacts imported twice make 251 records; a changed one is updated, not added', async () => {
    const src = await good('import_source', { tool: 'HUBSPOT_LIST_COMPANIES', columns: { ID: 'id', Name: 'properties.name' } })
    await good('records_import', { object: 'company', import: src.import, columns: { ID: 'ref', Name: 'title' }, key: 'ref' })
    const first = await load()
    assert.deepEqual([first.created, first.updated, first.unchanged], [TOTAL, 0, 0])
    const again = await load()
    assert.deepEqual([again.created, again.updated, again.unchanged], [0, 0, TOTAL])
    crm.HUBSPOT_LIST_CONTACTS[7].properties.email = 'new@example.test'
    const changed = await load()
    assert.deepEqual([changed.created, changed.updated, changed.unchanged], [0, 1, TOTAL - 1])
    assert.equal(await total('contact'), TOTAL)
  })

  await ok('a source that fails or is cut short prepares nothing and changes nothing', async () => {
    const files = readdirSync(imports).length
    for (const how of ['error', 'short']) {
      breakAt = how
      const r = await T.import_source.execute(CONTACTS)
      assert.deepEqual([r.ok, r.error, r.import], [false, 'incomplete', undefined], how)
    }
    breakAt = null
    assert.equal(readdirSync(imports).length, files)
    assert.equal(await total('contact'), TOTAL)
  })

  await ok('only certain links are planned, and planning writes nothing', async () => {
    await good('records_create', { object: 'company', records: [{ title: 'Twin', ref: 'c9' }] })
    const other = (await good('records_list', { object: 'company', q: 'Company 1' })).records.find((r) => r.values.ref === 'c1')
    const c0 = (await good('records_list', { object: 'contact', limit: 100, filter: undefined })).records.find((r) => r.values.company_ref === 'c0')
    await good('records_update', { object: 'contact', updates: [{ id: c0.id, values: { company: other.id } }] })
    const of = (...n) => crm.HUBSPOT_LIST_CONTACTS.filter((_, i) => n.includes(i % 12)).length
    const p = await good('import_links_plan', PLAN)
    assert.deepEqual(p.counts, { ready: of(0, 1, 2, 3, 4, 5, 6, 7, 8) - 1, linked: 0, empty: 0, missing: of(10, 11), ambiguous: of(9), several: 0, conflict: 1 })
    assert.equal(p.updates.length, 50)
    assert.deepEqual((await good('import_links_plan', PLAN)).counts, p.counts)
    assert.match(T.import_links_plan.output.render({}, p)[0].text, /nothing written/)
  })

  await ok('the batches go through records_update until nothing is left, and the conflict is untouched', async () => {
    const before = (await good('import_links_plan', PLAN)).counts
    let rounds = 0
    for (;;) {
      const p = await good('import_links_plan', PLAN)
      if (p.counts.ready === 0) break
      assert.ok(++rounds < 10, 'the batches end')
      await good('records_update', { object: 'contact', updates: p.updates })
    }
    const after = (await good('import_links_plan', PLAN)).counts
    assert.deepEqual(after, { ...before, ready: 0, linked: before.ready })
    const again = await load()
    assert.deepEqual([again.created, again.updated], [0, 0], 'importing again keeps the links')
    assert.deepEqual((await good('import_links_plan', PLAN)).counts, after)
  })

  await ok('a many link takes every key or none; a single link refuses several', () => {
    const targets = [{ id: 'A', values: { ref: '1' } }, { id: 'B', values: { ref: 2 } }]
    const go = (many, ref, now) => planLinks({ sources: [{ id: 's', values: { ref, link: now } }], targets, field: { key: 'link', many }, from: 'ref', key: 'ref' })
    assert.deepEqual(go(true, '1;2', ['A']).updates, [{ id: 's', values: { link: ['A', 'B'] } }])
    assert.equal(go(true, '1;2', ['B', 'A']).counts.linked, 1)
    assert.equal(go(true, '1;3', []).counts.missing, 1)
    assert.equal(go(true, '1', ['A', 'B']).counts.conflict, 1)
    assert.equal(go(false, '1;2', null).counts.several, 1)
    assert.equal(go(false, '', null).counts.empty, 1)
  })

  await ok('a request that does not fit, or a protected field, is refused', async () => {
    await good('field_add', { object: 'contact', field: { key: 'private_ref', type: 'text', label: 'Private', protection: 'personal' } })
    for (const [bad, error] of [[{ object: 'nope' }, 'unknown_object'], [{ field: 'email' }, 'unknown_field'], [{ from: 'nope' }, 'invalid_key'], [{ key: 'nope' }, 'invalid_key'], [{ from: 'private_ref' }, 'protected']]) {
      assert.equal((await T.import_links_plan.execute({ ...PLAN, ...bad })).error, error, JSON.stringify(bad))
    }
    assert.deepEqual(RELATION_NAMES, ['import_links_plan'])
  })
} finally {
  service.close?.()
  rmSync(root, { recursive: true, force: true })
}
console.log(count + ' checks passed')
