// The Agent Teams read by another bundle on the host (kybernos.agentTeams).   node packages/kybernos-plugin/test-agent-teams-host.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TEAMS_SEAM, createTeamsSeam, publishTeamsSeam } from './agent-teams-host.mjs'

const dir = mkdtempSync(join(tmpdir(), 'kybernos-teams-host-'))
const [a, b] = [join(dir, 'a'), join(dir, 'b')]
const put = (root, id, text) => { mkdirSync(join(root, id), { recursive: true }); writeFileSync(join(root, id, 'kyber.yml'), text) }
const LONG = 'line of the role. '.repeat(60).trim()
/** Stands for index.js's reader: ids, and a role's prompt folded and cut as it does. */
const parse = (text) => {
  if (text.includes('BROKEN')) throw new Error('bad')
  return { id: 'x', mission: /mission: (.*)/.exec(text)?.[1] ?? '', topology: 'pipeline', skills: ['s1'], roles: [...text.matchAll(/- id: (\w+)\n {4}role: (\w+)/g)].map((m) => ({ id: m[1], kind: m[2], provider: 'p', model: 'm', prompt: 'short' })), stages: [{ id: 'one', roles: ['lead'], gate: true }, { id: null, roles: [] }] }
}
try {
  put(a, 'shop', 'id: shop\nmission: Sell\nroles:\n  - id: lead\n    role: lead\n    prompt: |\n      ' + LONG + '\n      second line\n')
  put(b, 'shop', 'id: shop\nmission: Other\n')
  put(b, 'news', 'id: news\nmission: Read\n')
  put(b, 'kaby', 'id: kaby\n'); put(b, 'default', 'id: default\n'); put(b, 'broken', 'BROKEN')
  writeFileSync(join(a, '.kyber-ui.json'), JSON.stringify({ shop: { name: 'The shop', icon: 'bag', color: '#f60' } }))
  let t = 0
  const seam = createTeamsSeam({ roots: () => [a, b, a, join(dir, 'nowhere')], parse, now: () => t })
  assert.deepEqual(seam.list(), [{ id: 'shop', name: 'The shop', icon: 'bag', color: '#f60', members: 1, roles: ['lead'] }, { id: 'news', name: 'news', icon: null, color: null, members: 0, roles: [] }], 'the first root wins; kaby, default and an unreadable team are not there')
  const shop = seam.resolve('shop')
  assert.equal(shop.mission, 'Sell')
  assert.equal(shop.roles[0].prompt, LONG + '\nsecond line', 'the whole block, not the page\'s short summary')
  assert.deepEqual(shop.stages, [{ id: 'one', roles: ['lead'], gate: true }])
  assert.equal(shop.file, join(a, 'shop', 'kyber.yml'))
  assert.equal(seam.resolve('kaby'), null); assert.equal(seam.resolve(undefined), null)
  put(a, 'new', 'id: new\n')
  assert.equal(seam.resolve('new'), null, 'read at most every two seconds')
  t = 3000
  assert.notEqual(seam.resolve('new'), null)
  assert.deepEqual(createTeamsSeam({ roots: () => { throw new Error('x') }, parse }).list(), [], 'never throws')
  const back = publishTeamsSeam({ roots: () => [a], parse })
  assert.equal(globalThis[TEAMS_SEAM].list().length, 2)
  back()
  assert.equal(globalThis[TEAMS_SEAM], undefined)
  console.log('agent teams host seam: all ok')
} finally { rmSync(dir, { recursive: true, force: true }) }
