// Isolated store + host + Hands. Curl is redirected by the test seam to a loopback fixture only.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { openVault } from './vault-store.mjs'
import { openUses } from './vault-uses.mjs'
import { createVaultTools } from './vault-tools.mjs'
import { makeToolOps } from './hands-ops-tools.mjs'
import { check } from './vault-checker.mjs'
import { readS3Config } from './vault-s3.mjs'

const base = realpathSync(tmpdir())
const dir = mkdtempSync(join(base, 'vault-s3-test-'))
const key = randomBytes(32)
const keyStore = { id: 'memory', getKey: async () => key }
const pair = { bucket: 'paris-fixture', accessKeyId: 'SCWTESTONLY123456789', secretAccessKey: 'fixture-only-1234567890' }
const clean = v => { for (const k of [pair.accessKeyId, pair.secretAccessKey]) assert.ok(!JSON.stringify(v).includes(k), 'credential disclosure') }
const owner = { via: 'direct', sub: false, teams: [], workspace: 'local' }
const seen = []
const server = createServer((req, res) => {
  seen.push([req.method, req.url, /^AWS4-HMAC-SHA256 Credential=SCWTESTONLY123456789\/\d{8}\/fr-par\/s3\/aws4_request,.*Signature=[a-f0-9]{64}$/.test(req.headers.authorization || '')])
  res.end('<VersioningConfiguration><Status>Enabled</Status></VersioningConfiguration>')
})
try {
  const file = join(dir, 'vault.json')
  const store = await openVault({ dir, keyStore })
  const row = await store.add({ kind: 's3', name: 'Test', secret: pair, note: 'Owner only' })
  const { id } = row
  const vault = await openVault({ dir, keyStore })
  assert.deepEqual(vault.list(), [row])
  assert.equal(row.bucket, pair.bucket)
  assert.equal(row.hint, '')
  assert.deepEqual(vault.reveal(id), { note: 'Owner only' })
  clean(vault.list()); clean(vault.masker()(pair.accessKeyId + ':' + pair.secretAccessKey))
  await assert.rejects(vault.withSecret(id, {}, () => assert.fail()), { code: 's3_only' })
  for (const bad of [{ access: ['chats', 'team:qa'] }, { access: ['workspace:here', 'chats'] }, { origins: ['https://example.org'] },
    { secret: { bucket: pair.bucket } }, { secret: { ...pair, bucket: 'x/y' } }, { name: pair.accessKeyId }, { note: pair.secretAccessKey },
    { name: pair.secretAccessKey, secret: { ...pair, secretAccessKey: pair.secretAccessKey + '2' } }]) {
    await assert.rejects(vault.update(id, { name: 'Changed', ...bad }))
    assert.deepEqual(vault.list(), [row])
  }
  for (const url of [undefined, 'https://s3.fr-par.scw.cloud']) assert.equal(check({ entries: [row], entryId: id, url, caller: owner }).code, 's3_only')
  const uses = openUses({ path: join(dir, 'uses.jsonl') })
  const wire = []
  const ops = makeToolOps({ vault: () => vault, uses: () => uses }, { readS3: (creds, operation) => {
    assert.deepEqual(creds, pair)
    return readS3Config(creds, operation, { exec: async (argv, input) => {
      clean(argv)
      const target = argv.at(-1)
      assert.equal(target, 'https://s3.fr-par.scw.cloud/paris-fixture?versioning=')
      // Keep curl's signing, stdin and method; replace HTTPS with a loopback-only fixture.
      const args = argv.slice(1, -1)
      args[args.indexOf('=https')] = '=http'
      args.push(`http://127.0.0.1:${server.address().port}/paris-fixture?versioning=`)
      return new Promise((resolve) => {
        const child = execFile(argv[0], args, { env: { LC_ALL: 'C' }, encoding: 'buffer', timeout: 5000 }, (err, out) => resolve({ code: err ? 1 : 0, out }))
        child.stdin.end(input)
      })
    } })
  } })
  const hands = async () => ({ call: async (op, params) => {
    if (op === 'list') return vault.list()
    wire.push(params); clean(params)
    return ops[op](params)
  } })
  let time = 0; let n = 0; let caller = owner; let decision = () => 'allowed-once'
  const asks = []
  const settings = { hands, chatOf: e => e.agent.id, callerOf: () => caller, now: () => time,
    requestHttpApproval: async q => { clean(q); asks.push(q); return decision() } }
  const tools = createVaultTools(settings)
  const make = extra => ({ agent: { id: 'qa' }, name: 'vault_s3', callId: String(++n), arguments: { entry: id, operation: 'versioning', ...extra } })
  const run = (e = make(), t = tools) => t.definitions.vault_s3.execute(e.arguments, e)
  const list = async () => (await tools.definitions.vault_list.execute({ kind: 's3' }, make())).entries
  const [item] = await list(); clean(item); assert.deepEqual(item.fields, []); assert.ok(!JSON.stringify(item).includes(pair.bucket))
  for (caller of [null, { ...owner, sub: undefined }, { ...owner, teams: '' }, { ...owner, sub: true }, { ...owner, teams: ['qa'] }, ...['cloud', 'automation', 'messaging', 'door'].map(via => ({ ...owner, via }))]) {
    assert.deepEqual(await list(), []); assert.equal((await run()).ok, false)
  }
  caller = owner
  assert.deepEqual((await createVaultTools({ ...settings, isUnattended: () => true }).definitions.vault_list.execute({}, make())).entries, [])
  for (const override of [{ requestHttpApproval: null }, { relay: {} }, { neverAsks: () => true }, { isUnattended: () => true }]) assert.equal((await run(make(), createVaultTools({ ...settings, ...override }))).ok, false)
  for (const fields of [{ entry: 'Test' }, { operation: 'list' }, { url: 'https://example.org' }, { bucket: 'other' }, { headers: {} }, { operation: 'policy&delete' }]) assert.equal((await run(make(fields))).ok, false)
  assert.equal(asks.length, 0)
  for (const answer of ['rejected', 'cancelled', 'allowed-always']) {
    decision = () => answer; assert.equal((await run()).status, 'not_approved')
  }
  for (const change of [e => { e.arguments.operation = 'policy' }, () => { time += 3600001 }, () => tools.tasks.begin('qa'),
    () => { caller = { ...owner, workspace: 'elsewhere' } }, e => { e.signal = { aborted: true } },
    () => vault.update(id, { secret: { ...pair, bucket: 'another-test' } }), () => vault.update(id, { secret: pair })]) {
    const e = make(); decision = async () => { await change(e); return 'allowed-once' }
    assert.equal((await run(e)).status, 'not_approved'); caller = owner
  }
  decision = () => 'allowed-once'
  for (const drift of [() => { caller = { ...owner, sub: true } }, () => { time += 3600001 }]) {
    let connections = 0
    const late = createVaultTools({ ...settings, hands: async () => { if (++connections === 3) drift(); return hands() } })
    assert.equal((await run(make(), late)).status, 'not_approved'); caller = owner
  }
  assert.equal(wire.length, 0)
  console.log('PASS: sealed storage, mask, generic rejection, approval refusal, expiry, cancellation and drift')
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const count = asks.length
  const e = make()
  for (const call of [e, make()]) {
    assert.equal(await tools.gate(call), null)
    const answer = await run(call); clean(answer); assert.equal(answer.s3?.status, 'enabled')
    assert.match(asks.at(-1).displayReason.fr, /GET https:\/\/s3\.fr-par\.scw\.cloud\/paris-fixture\?versioning=/)
  }
  assert.equal((await run(e)).ok, false)
  assert.equal(asks.length, count + 2)
  await assert.rejects(ops.s3(wire[0]), { code: 'already_used' })
  for (const bad of [{ caller: null }, { caller: { ...owner, via: 'cloud' } }, { version: 1 }, { bucket: 'different' }, { operation: 'objects' }, { url: 'https://example.org' }]) {
    await assert.rejects(ops.s3({ ...wire[0], ...bad, useId: 'bad-test-' + ++n }))
  }
  assert.deepEqual(seen, Array(2).fill(['GET', '/paris-fixture?versioning=', true]))
  const disk = readFileSync(file, 'utf8'); clean([disk, uses.list(), vault.activity(), asks, wire]); assert.ok(!disk.includes(pair.bucket))
  const altered = JSON.parse(disk); altered.entries[0].kind = 'secret'; writeFileSync(file, JSON.stringify(altered))
  assert.equal((await openVault({ dir, keyStore })).list()[0].status, 'cannot_be_opened')
  console.log('PASS: two distinct approvals, two signed local reads, no replay, no relabeling or plaintext')
} finally {
  server.close()
  assert.equal(realpathSync(dir), dir); assert.ok(dir.startsWith(join(base, 'vault-s3-test-')))
  rmSync(dir, { recursive: true })
}
