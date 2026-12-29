import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const home = mkdtempSync(join(tmpdir(), 'team-cache-'))
process.env.HOME = process.env.DSH_HOME = home
process.env.KYBERNOS_CLOUD_STATE = join(home, 'fixture.json')
const mod = await import('./index.js')
const state = id => ({ token: 'fixture', user: { plan: 'team' }, active_workspace_id: id,
  workspaces: ['alpha', 'beta'].map(id => ({ id, name: id, personal: false })) })
const a = state('alpha'), b = state('beta')
const prompt = s => mod.renderTeamPrompt(s, 'test')

for (const variant of ['switch success', 'switch failure', 'logout', 'unavailable', 'removed', 'TTL and fallback']) {
  test('team cache: ' + variant, { timeout: 5000 }, async t => {
    mod.emptyTeamCache()
    writeFileSync(mod.stateFile(), JSON.stringify(a))
    const gate = Promise.withResolvers(), started = Promise.withResolvers()
    let delay = false, status = 200, reads = 0
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      const path = new URL(url).pathname
      if (path === '/v1/session' && opts.method === 'DELETE') return new Response(null, { status: 204 })
      const [, team] = path.match(/^\/v1\/workspaces\/(alpha|beta)\/lessons$/)
      reads++
      const code = status
      if (delay) { started.resolve(); await gate.promise }
      return Response.json({ role: 'member', lessons: [{ id: 1, status: 'approved', text: 'NOTE_' + team }] }, { status: code })
    })
    if (variant === 'TTL and fallback') {
      await mod.refreshTeamCache(a, true)
      await mod.refreshTeamCache(b, false)
      status = 503
      await mod.refreshTeamCache(b, false)
      assert.equal(reads, 2)
      mod.teamCache.at = 0
      await mod.refreshTeamCache(b, false)
      assert.equal(mod.teamCache.error, 'refus_503')
      assert.match(prompt(b), /NOTE_beta/)
      assert.equal(prompt(a), '')
      return
    }
    if (variant !== 'unavailable') {
      await mod.refreshTeamCache(a, true)
      assert.match(prompt(a), /NOTE_alpha/)
    }
    delay = true
    if (variant === 'switch failure') status = 503
    const pending = mod.refreshTeamCache(a, true)
    await started.promise
    delay = false
    status = 200
    if (variant === 'logout') {
      mod.teamPickStore.set('test', { ids: [1] })
      assert.equal((await mod.ROUTES.find(r => r.path === '/kybernos-cloud/disconnect').run()).revoked, true)
    } else if (variant === 'unavailable') await mod.refreshTeamCache(null, false)
    else if (variant === 'removed') { status = 404; await mod.refreshTeamCache(a, true) }
    else { await mod.refreshTeamCache(b, true); assert.match(prompt(b), /NOTE_beta/) }
    const snapshot = structuredClone(mod.teamCache)
    gate.resolve()
    await pending
    assert.equal(prompt(a), '')
    if (variant.startsWith('switch')) assert.match(prompt(b), /NOTE_beta/)
    else if (variant === 'removed') assert.equal(mod.teamCache.error, 'espace_introuvable')
    else { assert.equal(mod.teamCache.workspaceId, null); assert.equal(mod.teamPickStore.size, 0) }
    assert.deepEqual(mod.teamCache, snapshot)
  })
}
