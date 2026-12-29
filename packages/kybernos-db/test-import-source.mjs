// kybernos-db `import_source`: a whole list of a connected app, page after page, into a prepared file, or no file at all.
// Hermetic: the connector is a fake, the files live in a temp folder, every record is invented.
//
//   node packages/kybernos-db/test-import-source.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IMPORT_ID, parseImport } from './agent/import.mjs'
import { SOURCES, SOURCE_NAMES, cellAt, refusalOf, sourceTools } from './agent/import-source.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-source-'))
let n = 0

const contact = (i) => ({ id: String(i), properties: { email: 'person' + i + '@example.test', firstname: 'Name' + i }, associations: { companies: { results: [{ id: 'c' + i, type: 'a' }, { id: 'c' + i, type: 'b' }] } } })
const many = (from, size) => Array.from({ length: size }, (_, i) => contact(from + i))
const page = (results, after, extra = {}) => ({ ok: true, data: { results, ...(after === undefined ? {} : { paging: { next: { after } } }), ...extra } })
const COLUMNS = { 'HubSpot ID': 'id', Email: 'properties.email', 'Company ID': 'associations.companies.results.*.id' }

/** Runs the tool over a list of answers; gives its result, the calls made and the files left. */
const run = async (pages, input = {}, exec) => {
  const dir = join(root, 'i' + (n++))
  const calls = []
  const seam = async (tool, args) => { calls.push({ tool, args }); const p = pages[calls.length - 1]; if (p instanceof Error) throw p; return p }
  const [tool] = sourceTools({ call: () => (pages === null ? null : seam), importsDir: () => dir })
  const r = await tool.execute({ tool: 'HUBSPOT_LIST_CONTACTS', columns: COLUMNS, ...input }, exec)
  return { r, calls, dir, files: existsSync(dir) ? readdirSync(dir) : [] }
}
const refused = async (label, error, pages, input, exec) => {
  const { r, files } = await run(pages, input, exec)
  assert.equal(r.ok, false, label)
  assert.equal(r.error, error, label + ': ' + r.detail)
  assert.deepEqual(files, [], label + ' leaves no file')
  return r
}

try {
  await ok('only a listed action with its listed arguments is accepted', () => {
    for (const good of Object.keys(SOURCES)) assert.equal(refusalOf(good, SOURCES[good].includes('objectType') ? { objectType: 'deals' } : { limit: 50 }), null, good)
    for (const bad of ['HUBSPOT_CREATE_CONTACT', 'HUBSPOT_LIST_ANYTHING', 'GMAIL_GET_PROFILE', 'constructor', '', null]) assert.notEqual(refusalOf(bad), null, String(bad))
    for (const args of [{ url: 'x' }, { after: '5' }, { limit: 101 }, { limit: '50' }, [], null]) assert.notEqual(refusalOf('HUBSPOT_LIST_CONTACTS', args), null, JSON.stringify(args))
    for (const args of [{}, { objectType: 'users' }]) assert.notEqual(refusalOf('HUBSPOT_SEARCH_CRM_OBJECTS_BY_CRITERIA', args), null, JSON.stringify(args))
  })

  await ok('a cell is a value, or every distinct value of a list', () => {
    assert.deepEqual(cellAt(contact(1), 'associations.companies.results.*.id'), { ok: true, value: 'c1' })
    assert.deepEqual(cellAt({ tags: ['a', 'b', 'a'] }, 'tags.*'), { ok: true, value: 'a;b' })
    assert.deepEqual(cellAt({ id: '1' }, 'properties.email'), { ok: true, value: '' })
    assert.equal(cellAt(contact(1), 'properties').error, 'not_a_value')
    assert.equal(cellAt({ associations: { companies: { results: [{ id: '1' }], paging: { next: { after: '2' } } } } }, 'associations.companies.results.*.id').error, 'incomplete')
  })

  await ok('every page is read, and the file is one records_import reads', async () => {
    const { r, calls, dir, files } = await run([page(many(1, 100), '100'), page(many(101, 20))], { args: { properties: ['email'] } })
    assert.equal(r.ok, true, r.detail)
    assert.equal(r.records, 120)
    assert.equal(r.pages, 2)
    assert.deepEqual(r.columns.map((c) => c.filled), [120, 120, 120])
    assert.deepEqual(r.warnings, [])
    assert.deepEqual(calls.map((c) => c.args), [{ limit: 100, properties: ['email'] }, { limit: 100, properties: ['email'], after: '100' }])
    assert.match(r.import, IMPORT_ID)
    assert.deepEqual(files, [r.import + '.jsonl'])
    const file = join(dir, files[0])
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
    const read = parseImport(readFileSync(file, 'utf8'))
    assert.equal(read.ok, true, read.message)
    assert.equal(read.rows.length, 120)
    assert.deepEqual(read.rows[119].c, ['120', 'person120@example.test', 'c120'])
  })

  await ok('the answer never holds a value of a row', async () => {
    const { r } = await run([page(many(1, 3))])
    assert.equal(r.ok, true, r.detail)
    assert.ok(!JSON.stringify(r).includes('example.test'))
    const bad = await refused('an error of the app', 'incomplete', [{ ok: false, error: 'no access for boss@example.test, token sk-fake' }])
    for (const leak of ['example.test', 'sk-fake', 'no access']) assert.ok(!JSON.stringify(bad).includes(leak), leak)
  })

  await ok('the same source gives the same fingerprint', async () => {
    const a = (await run([page(many(1, 3))])).r
    const b = (await run([page(many(1, 3))])).r
    const c = (await run([page(many(1, 4))])).r
    assert.equal(a.fingerprint, b.fingerprint)
    assert.notEqual(a.fingerprint, c.fingerprint)
  })

  await ok('a source not read to its end leaves nothing', async () => {
    const full = page(many(1, 100), '100')
    await refused('second page refused', 'incomplete', [full, { ok: false, error: 'rate limit' }])
    await refused('second page throws', 'incomplete', [full, new Error('boom')])
    await refused('page cut short', 'incomplete', [page(many(1, 40), '40')])
    await refused('record seen twice', 'incomplete', [full, page(many(100, 5))])
    await refused('cursor that loops', 'incomplete', [full, page(many(101, 100), '100')])
    await refused('empty page with a next one', 'incomplete', [page([], '5')])
    await refused('next page without a cursor', 'incomplete', [{ ok: true, data: { results: many(1, 2), paging: { next: { link: 'x' } } } }])
    await refused('total that does not match', 'incomplete', [page(many(1, 3), undefined, { total: 9 })])
    await refused('no list', 'no_list', [{ ok: true, data: { message: 'hello' } }])
    await refused('no id', 'no_id', [page([{ properties: {} }])])
    await refused('nothing at all', 'empty', [page([])])
    await refused('stopped', 'stopped', [full], {}, { signal: AbortSignal.abort() })
  })

  await ok('a full last page is the end only when a total proves it; an empty column is said', async () => {
    await refused('full last page, no total', 'incomplete', [page(many(1, 100))])
    assert.equal((await run([page(many(1, 100), undefined, { total: 100 })])).r.ok, true)
    const { r } = await run([page(many(1, 3))], { columns: { ID: 'id', Phone: 'properties.phone' } })
    assert.equal(r.ok, true, r.detail)
    assert.equal(r.warnings.length, 1)
  })

  await ok('the first total still applies on later pages and a stable id must be mapped', async () => {
    const first = page(many(1, 100), '100', { total: 200 })
    await refused('short without total', 'incomplete', [first, page(many(101, 3))])
    await refused('changed total', 'incomplete', [first, page(many(101, 3), undefined, { total: 103 })])
    await refused('malformed total', 'incomplete', [page(many(1, 3), undefined, { total: '3' })])
    assert.ok((await run([first, page(many(101, 100))])).r.ok)
    const { r, calls } = await run([], { columns: { Name: 'properties.firstname' } })
    assert.equal(r.error, 'invalid')
    assert.equal(calls.length, 0)
  })

  await ok('a bad request makes no call', async () => {
    for (const input of [{ tool: 'HUBSPOT_CREATE_CONTACT' }, { columns: {} }, { columns: { A: 'a.*.b.*' } }, { args: { after: '5' } }, { args: [] }, { id: 'x.*' }]) {
      const { r, calls } = await run([page(many(1, 1))], input)
      assert.equal(r.error, 'invalid', JSON.stringify(input))
      assert.equal(calls.length, 0)
    }
    await refused('no connector', 'not_connected', null)
    assert.deepEqual(SOURCE_NAMES, ['import_source'])
  })
} finally {
  rmSync(root, { recursive: true, force: true })
}
console.log(count + ' checks passed')
