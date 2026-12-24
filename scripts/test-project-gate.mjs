import test from 'node:test'
import assert from 'node:assert/strict'
import { projectLab } from './lib-project-gate-test.mjs'

for (const enabled of [false, true]) test(`Project through Gate: exact signed GET opt-in=${enabled}`, { skip: process.platform === 'win32' }, async t => {
  const lab = await projectLab(enabled)
  t.after(lab.close)
  const route = '/kybernos-db/projects'
  async function login (role) {
    const response = await fetch(lab.link(role))
    assert.equal(response.status, 200)
    const nonce = response.headers.get('content-security-policy').match(/style-src 'nonce-([^']+)'/)[1]
    assert.ok((await response.text()).includes(`<style nonce="${nonce}">`))
    const cookie = response.headers.getSetCookie().map(s => s.split(';')[0]).join('; ')
    return (path = route) => fetch(lab.origin + path, { headers: { cookie, 'x-kybernos-person': 'untrusted' } })
  }
  const read = await login('reader')
  for (const [path, type] of [['/projects', 'text/html'], ['/project-view.css', 'text/css'], ['/project-view.mjs', 'text/javascript'], ['/project-core/project-summary.mjs', 'text/javascript']]) {
    const asset = await read(path)
    assert.equal(asset.status, 200)
    assert.equal(asset.headers.get('content-type').split(';')[0], type)
    assert.equal(asset.headers.get('cache-control'), 'no-store')
    assert.match(asset.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.ok((await asset.text()).length > 0)
    assert.deepEqual(lab.seen.at(-1), [path, false])
  }
  const result = await read()
  assert.deepEqual(lab.seen.at(-1), [route, enabled])
  assert.equal(result.status, enabled ? 200 : 403)
  if (!enabled) return
  const data = await result.json()
  assert.equal(data.projects.length, 3)
  assert.equal(data.tasks, null)
  assert.doesNotMatch(JSON.stringify(data), /17293|budget|EUR|Revue/)
  for (const path of ['/kybernos-db/records', '/kybernos-db/write', route + '?role=owner', route + '/']) {
    assert.equal((await read(path)).status, 404)
    assert.deepEqual(lab.seen.at(-1), [path, false])
  }
  const owner = await login('owner')
  const all = await (await owner()).json()
  assert.ok(all.projects.some(p => p.values.budget === 17293))
  assert.equal(all.tasks.length, 3)
  lab.revoke()
  assert.equal((await read()).status, 403)
  assert.equal((await owner()).status, 200)
  assert.equal(lab.unchanged(), true)
})
