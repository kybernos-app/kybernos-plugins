import test from 'node:test'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'chats-generation-'))
process.env.HOME = process.env.DSH_HOME = home
process.env.KYBERNOS_CLOUD_STATE = join(home, 'fixture.json')
const { ROUTES, stateFile } = await import('./index.js')
const dir = join(home, 'sessions', '--trial--', 'session-sample')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'fixture.zstd'), 'fixture')
const run = path => ROUTES.find(r => r.path === '/kybernos-cloud/' + path).run()
const save = token => writeFileSync(stateFile(), JSON.stringify({ token, keep: true }))

test('unavailable coordination storage refuses before posting', async t => {
  process.env.KYBERNOS_CLOUD_STATE = join(home, 'unavailable.json')
  save('fixture-a')
  mkdirSync(stateFile() + '.push.sqlite')
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ pushed: 1 }) })
  assert.deepEqual(await run('chats/push'), { ok: false, error: 'push_status_unavailable' })
  assert.equal(calls, 0)
  assert.equal((await run('chats')).last_push, null)
})

for (const mode of ['same session', 'new push', 'logout and reconnect', 'rotated session', 'changed file', 'other process', 'interrupted process']) {
  test('late session directory status: ' + mode, { timeout: 4000 }, async t => {
    process.env.KYBERNOS_CLOUD_STATE = join(home, 'fixture.json')
    save('fixture-a')
    const gate = Promise.withResolvers(), started = Promise.withResolvers()
    let posts = 0
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      if (opts.method === 'DELETE') return new Response(null, { status: 204 })
      assert.equal(new URL(url).pathname, '/v1/dsh/sessions')
      if (++posts === 1) {
        started.resolve()
        await gate.promise
        return Response.json({ error: 'late' }, { status: 503 })
      }
      return Response.json({ pushed: 1 })
    })
    const first = run('chats/push')
    await started.promise
    if (mode === 'new push') assert.equal((await run('chats/push')).ok, true)
    if (mode.endsWith('process')) {
      const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
        const { ROUTES } = await import(${JSON.stringify(new URL('./index.js', import.meta.url).href)})
        globalThis.fetch = async () => {
          if (${mode === 'interrupted process'}) process.exit(23)
          return Response.json({ pushed: 1 })
        }
        const result = await ROUTES.find(r => r.path === '/kybernos-cloud/chats/push').run()
        if (!result.ok) process.exitCode = 1
      `], { timeout: 3000, encoding: 'utf8' })
      assert.equal(child.status, mode === 'other process' ? 0 : 23, child.stderr)
      if (mode === 'other process') assert.equal((await run('chats')).last_push.ok, true)
    }
    if (mode === 'logout and reconnect') { assert.equal((await run('disconnect')).revoked, true); save('fixture-a') }
    if (mode === 'rotated session') save('fixture-b')
    if (mode === 'changed file') { process.env.KYBERNOS_CLOUD_STATE = join(home, 'other.json'); save('fixture-a') }
    const before = readFileSync(stateFile(), 'utf8')
    gate.resolve()
    assert.equal((await first).status, 503)
    assert.equal(posts, mode === 'new push' ? 2 : 1)
    if (mode === 'same session') assert.equal((await run('chats')).last_push.error, 'late')
    else assert.equal(readFileSync(stateFile(), 'utf8'), before)
    if (mode === 'interrupted process') {
      assert.equal((await run('chats/push')).ok, true)
      assert.equal((await run('chats')).last_push.ok, true)
    }
  })
}
