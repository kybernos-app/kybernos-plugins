// Workspace environments: the private store, what is refused, and the text that goes with a cloud task.   node packages/kybernos-plugin/test-workspace-environments.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_ENVIRONMENTS, cleanBranch, cleanEnvironment, cleanRepo, createWorkspaceEnvironments, renderBrief } from './workspace-environments.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const COMPUTER = '11111111-2222-4333-8444-555555555555'
const base = (o = {}) => ({ name: 'Website', computer: { id: COMPUTER, name: 'Studio' }, repos: [{ repo: 'north/web', branch: 'main' }], variables: [{ name: 'NODE_ENV', value: 'test' }], script: 'npm ci', ...o })

for (const raw of ['north/web', 'https://github.com/north/web', 'https://github.com/north/web.git', 'github.com/north/web/', 'git@github.com:north/web.git']) assert.equal(cleanRepo(raw), 'north/web', raw)
for (const raw of ['web', 'https://evil.example/north/web', 'north/web/tree/main', "north/we'b", 'north/..', '-x/web', 'north/web; rm', '', null]) assert.equal(cleanRepo(raw), null, String(raw))
ok('a repository is owner/name, or its GitHub address; anything else is refused')
for (const b of ['main', 'release/2.4', 'feat/a_b-c']) assert.equal(cleanBranch(b), b)
assert.equal(cleanBranch(''), '')
for (const b of ['-x', 'a..b', 'a b', 'a;b', '$(x)', 'a/', "a'b", 'x.lock', '/a', 'a//b']) assert.equal(cleanBranch(b), null, b)
ok('a branch carries nothing a shell or git would read as something else')

const refused = (o, error) => assert.equal(cleanEnvironment(base(o)).error, error)
refused({ name: '  ' }, 'name-required'); refused({ computer: null }, 'computer-required'); refused({ computer: { id: 'x' } }, 'computer-required')
refused({ repos: [{ repo: 'x' }] }, 'bad-repo'); refused({ repos: [{ repo: 'a/b', branch: '--x' }] }, 'bad-branch'); refused({ repos: [{ repo: 'a/b' }, { repo: 'A/B' }] }, 'repo-twice')
refused({ variables: [{ name: '1X', value: '' }] }, 'bad-variable'); refused({ variables: [{ name: 'X', value: 'a\nb' }] }, 'bad-value'); refused({ variables: [{ name: 'X', value: '1' }, { name: 'X', value: '2' }] }, 'variable-twice')
for (const v of [['STRIPE_KEY', 'x'], ['DB_PASSWORD', 'x'], ['GH', 'ghp_' + 'a'.repeat(30)], ['DB', 'postgres://me:pw@db.example/x']]) refused({ variables: [{ name: v[0], value: v[1] }] }, 'looks-secret')
refused({ script: 'x'.repeat(4001) }, 'bad-script'); refused({ script: 'export A=ghp_' + 'a'.repeat(30) }, 'script-secret')
ok('names, computers, repositories, variables and scripts are checked; what looks like a secret is refused')

{
  const env = { id: 'env_aaaaaaaaaaaa', ...cleanEnvironment(base({ variables: [{ name: 'A', value: "it's; $(touch pwned) `x`" }], script: 'echo ```\nnpm ci' })).environment }
  const b = renderBrief('Shop "x"', env, { instructions: 'Answer in French.', notes: ['Ship on Friday\nnever'] })
  assert.ok(b.text.includes("git clone --branch 'main' 'https://github.com/north/web.git'") && b.text.includes('kaby/') && b.text.includes('a person approves the merge'))
  assert.ok(b.text.includes('Answer in French.') && b.text.includes('- Ship on Friday never') && b.text.includes('````sh\necho ```'), 'a script cannot close its block')
  assert.ok(b.own.includes('Answer in French.') && b.own.includes('north/web') && !b.own.includes('Never commit'), 'own: only what the person wrote')
  const dir = mkdtempSync(join(tmpdir(), 'kb-env-sh-'))
  try {
    const line = b.text.split('\n').find((l) => l.startsWith('export A='))
    assert.equal(execFileSync('sh', ['-c', line + '; printf %s "$A"'], { cwd: dir, encoding: 'utf8' }), "it's; $(touch pwned) `x`")
    assert.equal(existsSync(join(dir, 'pwned')), false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
  const bare = renderBrief('Shop', { ...env, repos: [], variables: [], script: '' })
  assert.ok(!/### /.test(bare.text) && bare.own === '')
  assert.ok(renderBrief('x', env, { instructions: 'y'.repeat(50000), notes: ['z'] }).text.length < 12000)
  ok('the text: code, branch rule, variables quoted for a real shell, setup, instructions and notes, bounded')
}

const home = mkdtempSync(join(tmpdir(), 'kb-wsenv-'))
try {
  const file = join(home, 'kybernos', 'workspace-environments.json')
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: { path: home, title: 'Shop', sessionIds: ['s1'] }, w2: { path: home, title: 'Other', sessionIds: ['s2'] } } } }))
  let notes = ['one']
  const e = createWorkspaceEnvironments({ home, instructions: (id) => 'for ' + id, notes: () => notes })
  assert.equal(e.get('nope').error, 'unknown-workspace')
  assert.equal(e.save({ workspaceId: 'nope', environment: base() }).error, 'unknown-workspace')
  assert.deepEqual([e.get('w1').environments, e.get('w1').default, e.get('w1').cloud, e.forSession('s1')], [[], null, false, null])
  assert.equal(e.choose({ workspaceId: 'w1', cloud: true }).error, 'unknown-environment')
  assert.equal(existsSync(file), false, 'reading and refusing write nothing')
  ok('no environment: nothing changes for a chat, nothing is written')

  const a = e.save({ workspaceId: 'w1', environment: base() })
  assert.equal(a.ok, true); assert.equal(a.default, a.saved); assert.equal(a.cloud, false, 'making one does not move the chats')
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.equal(e.save({ workspaceId: 'w1', environment: base({ name: 'website' }) }).error, 'name-taken')
  assert.equal(e.save({ workspaceId: 'w1', environment: base({ id: 'env_zzzzzzzzzzzz', name: 'B' }) }).error, 'unknown-environment')
  const b = e.save({ workspaceId: 'w1', environment: base({ name: 'Nightly', context: { instructions: false, memory: true } }) })
  assert.equal(b.environments.length, 2)
  assert.equal(e.save({ workspaceId: 'w1', environment: base({ id: a.saved, name: 'Site' }) }).environments[0].name, 'Site')
  assert.deepEqual(e.get('w2').environments, [], 'another workspace sees none of it')
  assert.equal(e.forSession('s2'), null)
  ok('saved privately (0600), one name once, edited in place, each workspace its own')

  assert.equal(e.choose({ workspaceId: 'w1', id: b.saved, cloud: true }).cloud, true)
  assert.deepEqual([e.forSession('s1').default, e.forSession('s1').cloud, e.forSession('s1').title], [b.saved, true, 'Shop'])
  const t = e.briefOf('s1', b.saved).text
  assert.ok(t.includes('- one') && !t.includes('for w1'), 'only the context that was ticked')
  assert.ok(e.briefOf('s1', a.saved).text.includes('for w1'))
  for (const allowContext of [() => false, () => { throw new Error('unreadable policy') }]) {
    let reads = 0
    const restricted = createWorkspaceEnvironments({ home, allowContext, instructions: () => { reads++; return 'secret' }, notes: () => { reads++; return ['secret'] } })
    assert.equal(restricted.briefOf('s1', a.saved).workspaceId, 'w1')
    assert.doesNotMatch(restricted.briefOf('s1', b.saved).text, /secret/)
    assert.equal(reads, 0)
  }
  ok('an excluded chat never reads notes or instructions for a cloud brief')
  notes = []
  assert.ok(!e.briefOf('s1', b.saved).text.includes('- one'), 'the context is read when a task leaves')
  assert.equal(e.briefOf('s1', 'env_none'), null); assert.equal(e.briefOf('s2', b.saved), null, 'not from a chat of another workspace')
  ok('the text of an environment is made for the chats of its workspace only, from the context of the moment')

  const gone = e.remove({ workspaceId: 'w1', id: b.saved })
  assert.deepEqual([gone.default, gone.cloud], [a.saved, false], 'work never moves to another environment by itself')
  e.remove({ workspaceId: 'w1', id: a.saved })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).items, {})
  for (let i = 0; i < MAX_ENVIRONMENTS; i++) assert.equal(e.save({ workspaceId: 'w1', environment: base({ name: 'E' + i }) }).ok, true)
  assert.equal(e.save({ workspaceId: 'w1', environment: base({ name: 'one more' }) }).error, 'too-many-environments')
  ok('deleting the default brings the chats back on this computer; at most ' + MAX_ENVIRONMENTS)

  const j = JSON.parse(readFileSync(file, 'utf8'))
  j.items.w1.list[0].repos = [{ repo: 'a/b', branch: '$(x)' }]
  writeFileSync(file, JSON.stringify(j) + '  ')
  assert.equal(e.get('w1').environments.length, MAX_ENVIRONMENTS - 1, 'an environment broken by hand is left out')
  writeFileSync(file, '{ broken')
  assert.equal(e.get('w1').error, 'store-unreadable')
  assert.equal(e.save({ workspaceId: 'w1', environment: base() }).error, 'store-unreadable')
  assert.equal(readFileSync(file, 'utf8'), '{ broken', 'never written over')
  assert.equal(e.forSession('s1'), null)
  ok('a broken file is no environment in a chat, and is never written over')
} finally { rmSync(home, { recursive: true, force: true }) }
console.log(pass + ' checks passed')
