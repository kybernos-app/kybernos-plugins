// POST /kybernos-maintenance/stable replaces the code the app runs and restarts it. DSH before 0.2.3 serves plugin routes before its own login and an Origin header is
// forgeable by any local program, so the right Origin alone is not enough: the route also needs DSH's signed session (session-guard.mjs, the terminal's rule). The only
// caller is the page. The tree this test points at is NOT a promoted copy, so even the real pair launches nothing: the route answers `not-promoted`.
//
// In this order: no Origin and no cookie · a foreign Origin (even with the real cookie) · the right Origin and no cookie (what a local program sends) · the right Origin and
// a forged cookie · the right Origin and the real cookie (the page). The GET (a read) answers with the Origin only.
//
//   node packages/kybernos-maintenance/test-write-guard.mjs
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from './index.js'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, browserHeaders, sessionCookie } from './lib-session-test.mjs'

let echecs = 0
const ok = (label, cond, detail) => {
  if (cond) console.log(`✓ ${label}${detail === undefined ? '' : ` (${detail})`}`)
  else { console.error(`✗ ${label}${detail === undefined ? '' : ` — ${detail}`}`); echecs += 1 }
}
sessionSource.secret = () => SESSION_SECRET
// A root with no state.json: whatever the guard lets through, nothing can be started.
const vide = mkdtempSync(join(tmpdir(), 'kb-maint-guard-'))
process.env.KB_STABLE_ROOT = vide
// No `effect` on the context: the host-level janitor is not mounted (this test never reaches the real ~/.dsh), only the routes.
process.env.DSH_HOME = join(vide, 'dsh')

const routes = {}
apply({ get: (n) => (n === 'webServer' ? { register: (r) => { routes[r.path] = r.handler } } : undefined), inject: (_n, fn) => fn() })

const hit = async (method, headers, body) => {
  const raw = JSON.stringify(body)
  const req = { method, url: '/kybernos-maintenance/stable', headers: { host: '127.0.0.1:3080', 'content-type': 'application/json', ...headers }, socket: { localPort: 3080 }, [Symbol.asyncIterator]: async function * () { yield raw } }
  const out = { code: 200, body: '' }
  await routes['/kybernos-maintenance/stable'](req, { setHeader () {}, writeHead (c) { out.code = c }, end (b) { out.body = String(b === undefined ? '' : b) } })
  return out
}

const path = '/kybernos-maintenance/stable'
const body = { confirm: true }
try {
  ok(path + ' is mounted', typeof routes[path] === 'function')
  ok('POST: no Origin and no cookie -> 403', (await hit('POST', {}, body)).code === 403)
  ok('POST: a foreign Origin -> 403, even with the real cookie', (await hit('POST', { ...browserHeaders(), origin: 'http://evil.example' }, body)).code === 403)
  ok('POST: the right Origin and no cookie -> 401 (what a local program sends)', (await hit('POST', { origin: 'http://127.0.0.1:3080' }, body)).code === 401)
  ok('POST: the right Origin and a forged cookie -> 401', (await hit('POST', { origin: 'http://127.0.0.1:3080', cookie: sessionCookie(undefined, { secret: OTHER_SECRET }) }, body)).code === 401)
  const real = await hit('POST', browserHeaders(), body)
  ok('POST: the right Origin and the real cookie -> the route answers, and starts nothing on a tree that is not a promoted copy', real.code === 409 && /not-promoted/.test(real.body), real.code + ' ' + real.body.slice(0, 60))
  const lecture = await hit('GET', { origin: 'http://127.0.0.1:3080' }, undefined)
  ok('GET: a read, the right Origin is enough, and it says this is not a promoted copy', lecture.code === 200 && /"promoted":false/.test(lecture.body), lecture.code + ' ' + lecture.body.slice(0, 60))
  ok('GET: a foreign Origin -> 403', (await hit('GET', { origin: 'http://evil.example' }, undefined)).code === 403)
} finally { rmSync(vide, { recursive: true, force: true }) }

console.log(echecs === 0 ? '\nall green' : `\n✗ ${echecs} failure(s)`)
process.exit(echecs === 0 ? 0 : 1)
