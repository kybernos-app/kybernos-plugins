// The four data operations through Hands (the real server and its profiles) and, for the icon, through makeDataOps with an icon store on a stubbed network.
//   node packages/kybernos-vault/test-data-ops.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandsServer, PROFILES } from './hands-server.mjs'
import { makeDataOps, DATA_OPS } from './hands-ops-data.mjs'
import { createIconStore } from './vault-favicon.mjs'
import { fileKeyStore } from './key-store.mjs'

let failed = 0
let total = 0
const ok = (name, cond, detail) => {
  total += 1
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const tmp = () => mkdtempSync(join(tmpdir(), 'kbdata-'))
const PW = 'Correct-Horse-Battery-9'
const SEED = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)])

console.log('through Hands')
{
  const dir = tmp()
  let t = Date.UTC(1970, 0, 1, 0, 0, 59) // T = 59 s: the RFC 6238 SHA-1 vector, 8 digits 94287082
  const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), now: () => t })
  const call = async (op, params, profile = 'owner') => handle({ id: 1, op, params }, profile)
  ok('the four operations are in the owner profile and not in the agent one', DATA_OPS.every((op) => PROFILES.owner.has(op) && !PROFILES.agent.has(op)))
  const added = (await call('add', { kind: 'login', name: 'Mail', origins: ['https://mail.example.com', 'https://www.example.org'], secret: { username: 'ada@example.com', password: PW }, totp: 'otpauth://totp/Mail:ada?secret=' + SEED + '&digits=8', note: 'a note' })).result
  ok('add takes origins, a note and a 2FA key and the summary shows only hasTotp and the origins', added.hasTotp === true && added.origins.length === 2 && !JSON.stringify(added).includes(SEED) && !JSON.stringify(added).includes('a note'))
  const r = await call('totp', { id: added.id })
  ok('totp answers a code and the seconds left', r.ok === true && r.result.code === '94287082' && r.result.expiresIn === 1, r)
  ok('the answer holds no seed and the activity log gets a totp line', !JSON.stringify(r).includes(SEED) && (await call('activity')).result.some((a) => a.action === 'totp' && a.itemId === added.id) && !JSON.stringify((await call('activity')).result).includes(SEED))
  ok('totp for an unknown id, with no id, and for a login with no seed', (await call('totp', { id: 'nope' })).error.code === 'not_found' && (await call('totp', {})).error.code === 'bad_params' && await (async () => { const l = (await call('add', { kind: 'login', name: 'Plain', origin: 'plain.example.com', secret: { username: 'u', password: 'pass-1234' } })).result; return (await call('totp', { id: l.id })).error.code === 'no_totp' })())
  ok('the agent channel cannot ask for a code', (await call('totp', { id: added.id }, 'agent')).error.code === 'not_allowed')

  const csv = 'name,url,username,password,note\nFiles,https://files.example.com/login,ada,' + PW + '-files,shared\n'
  const dry = await call('importCsv', { text: csv, dryRun: true })
  ok('importCsv dry run: the plan, nothing added, no password', dry.ok && dry.result.items.length === 1 && dry.result.added === 0 && (await call('list')).result.length === 2 && !JSON.stringify(dry).includes(PW))
  const real = await call('importCsv', { text: csv })
  ok('importCsv adds through the vault and the result holds no password', real.ok && real.result.added === 1 && (await call('list')).result.length === 3 && !JSON.stringify(real).includes(PW) && real.result.format === 'chrome')
  ok('the files on disk hold no password and no seed', (() => { const disk = readFileSync(join(dir, 'vault.json'), 'utf8') + readFileSync(join(dir, 'activity.jsonl'), 'utf8'); return !disk.includes(PW) && !disk.includes(SEED) })())
  ok('importCsv errors have a code: no text, an unknown format, a file too large, a broken file', (await call('importCsv', {})).error.code === 'bad_params' && (await call('importCsv', { text: 'a,b\n1,2' })).error.code === 'unknown_format' && (await call('importCsv', { text: 'x'.repeat(5 * 1024 * 1024 + 1) })).error.code === 'too_large' && (await call('importCsv', { text: 'name,url,username,password\n"a' })).error.code === 'bad_csv')
  ok('importCsv is refused to the agent channel', (await call('importCsv', { text: csv }, 'agent')).error.code === 'not_allowed')

  ok('icon for an entry on an address of this computer asks nothing and says not found', await (async () => { const l = (await call('add', { kind: 'login', name: 'Local', origin: 'http://localhost:4310', secret: { username: 'u', password: 'pass-1234' } })).result; const x = await call('icon', { id: l.id }); return x.ok && x.result.found === false })())
  ok('icon for a card or an unknown id, and iconGet for an unknown site', await (async () => { const c = (await call('add', { kind: 'card', name: 'Card', secret: { holder: 'A', number: '4242424242424242', expiry: '08/29' } })).result; return (await call('icon', { id: c.id })).result.found === false && (await call('icon', { id: 'nope' })).error.code === 'not_found' && (await call('iconGet', { origin: 'https://nothing.example.com' })).result.dataUri === null && (await call('iconGet', {})).error.code === 'bad_params' })())
  ok('the data operations leave the key and every secret out of their answers', !JSON.stringify([dry, real, r]).includes(PW))
  rmSync(dir, { recursive: true, force: true })
}

console.log('the icon operations on a stubbed network')
{
  const dir = tmp()
  const calls = []
  const icons = createIconStore({
    dir,
    lookup: async (h) => [{ address: h === 'one.example.com' ? '10.0.0.9' : '93.184.216.34', family: 4 }],
    transport: async ({ url, address }) => { calls.push(url.href + '@' + address); return url.href === 'https://two.example.com/favicon.ico' ? { status: 200, headers: {}, body: PNG, truncated: false } : { status: 404, headers: {}, body: Buffer.alloc(0), truncated: false } }
  })
  let vaultCalls = 0
  const entries = [{ id: 'a', origins: ['https://one.example.com', 'https://two.example.com'] }, { id: 'b', origins: [] }, { id: 'c', origins: ['https://three.example.com'] }]
  const ops = makeDataOps({ dir, now: () => 1, icons, vault: async () => { vaultCalls += 1; return { list: () => entries } } })
  ok('icon tries each website of the entry until one has an icon, never connecting to the private one', (await ops.icon({ id: 'a' })).found === true && calls.every((c) => !c.endsWith('@10.0.0.9')) && calls.some((c) => c === 'https://two.example.com/favicon.ico@93.184.216.34'), calls)
  ok('iconGet gives the data URI of that website', (await ops.iconGet({ origin: 'https://two.example.com' })).dataUri === 'data:image/png;base64,' + PNG.toString('base64'))
  ok('the first website\'s own icon is not confused with the second\'s', (await ops.iconGet({ origin: 'https://one.example.com' })).dataUri === null)
  ok('an entry with no website and one with no icon say found false', (await ops.icon({ id: 'b' })).found === false && (await ops.icon({ id: 'c' })).found === false)
  ok('iconGet does not open the vault', await (async () => { const before = vaultCalls; await ops.iconGet({ origin: 'https://two.example.com' }); return vaultCalls === before })())
  rmSync(dir, { recursive: true, force: true })
}

console.log('\n' + (total - failed) + ' ✓  ' + failed + ' ✗')
process.exit(failed === 0 ? 0 : 1)
