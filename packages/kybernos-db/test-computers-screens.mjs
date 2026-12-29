import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-computers-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
test.after(() => rmSync(home, { recursive: true, force: true }))
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const serve = screensHandler()
async function get(file, headers = browserHeaders()) {
  const result = { status: 200 }
  await serve({ method: 'GET', url: SCREENS_ROUTE + file, headers: { host: AUTHORITY, ...headers },
    socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, {
    setHeader() {}, writeHead(code) { result.status = code }, end(body) { result.body = String(body ?? '') },
  })
  return result
}
test('the computer module and all of its assets require a session', async () => {
  const file = 'computers.html?app=computers&lang=fr'
  const page = await get(file)
  assert.equal(page.status, 200)
  assert.match(page.body, /src="computers.js"/)
  assert.match(page.body, /href="computers.css"/)
  for (const name of [file, ...Array.from(page.body.matchAll(/(?:src|href)="([^"]+)"/g), m => m[1])]) {
    assert.equal((await get(name)).status, 200, name)
    assert.equal((await get(name, {})).status, 401, name)
  }
})
