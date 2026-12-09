// The Dashboards routes need DSH's signed session, reads included (bug hunt 2026-12-09, data-02): DSH before 0.2.3 serves plugin routes before its own
// sign-in and an Origin header is forgeable by any local program, so an unsigned POST /kybernos-dashboards/save wrote a dashboard as the person.
// Same guard as kybernos-db (session-guard.mjs, the terminal's code, copied here).
//
//   node packages/kybernos-dashboards/test-write-guard.mjs
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'kb-dashboards-guard-'))
process.env.DSH_HOME = home
const { createHost } = await import('./dashboard-host.mjs')
const { mountRoutes } = await import('./index.js')
const { sessionSource } = await import('./session-guard.mjs')
const { OTHER_SECRET, SESSION_SECRET, sessionCookie } = await import('./lib-session-test.mjs')
sessionSource.secret = () => SESSION_SECRET

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }

const PORT = 3080
const OWN = '127.0.0.1:' + PORT
const routes = new Map()
mountRoutes({ register ({ path, handler }) { routes.set(path, handler); return () => {} } }, createHost({ fs: fsp, home, now: () => Date.now(), log: () => {}, presets: () => [] }))
const call = async (suffix, method, headers, body) => {
  const text = body === undefined ? '' : JSON.stringify(body)
  const req = {
    method, url: '/kybernos-dashboards/' + suffix,
    headers: { host: OWN, ...(text !== '' ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text)) } : {}), ...headers },
    socket: { localPort: PORT },
    async * [Symbol.asyncIterator] () { if (text !== '') yield Buffer.from(text) },
  }
  const res = { status: 0, out: '', setHeader () {}, writeHead (code) { this.status = code }, end (t) { this.out = String(t || '') } }
  await routes.get('/kybernos-dashboards/' + suffix)(req, res)
  return res
}
const file = (id) => join(home, 'kybernos', 'dashboards', 'files', id + '.miniapp.json')
const save = (id) => ({ id, dashboard: { name: id, desc: '', widgets: [] } })
const ORIGIN = 'http://' + OWN

check('every route of the bundle is mounted', routes.size > 5, routes.size)
const a = await call('save', 'POST', { origin: ORIGIN }, save('unsigned'))
check('an unsigned save with the right Origin is refused 401 and writes nothing', a.status === 401 && !existsSync(file('unsigned')), [a.status, a.out])
const b = await call('save', 'POST', { origin: ORIGIN, cookie: sessionCookie(OWN, { secret: OTHER_SECRET }) }, save('forged'))
check('a forged cookie is refused 401 and writes nothing', b.status === 401 && !existsSync(file('forged')), b.status)
const c = await call('save', 'POST', { origin: 'http://evil.example', cookie: sessionCookie(OWN) }, save('foreign'))
check('a foreign Origin is refused 403 even with the cookie', c.status === 403 && !existsSync(file('foreign')), c.status)
const d = await call('save', 'POST', { origin: ORIGIN, cookie: sessionCookie(OWN) }, save('signed'))
check('the signed page saves', d.status === 200 && existsSync(file('signed')), [d.status, d.out])
for (const [path] of routes) {
  const suffix = path.slice('/kybernos-dashboards/'.length)
  const r = await call(suffix, 'GET', {})
  const p = await call(suffix, 'POST', { origin: ORIGIN }, {})
  check(suffix + ': no session, GET and POST are both refused (401, or 405 for the other method)', [401, 405].includes(r.status) && [401, 405].includes(p.status) && (r.status === 401 || p.status === 401), [r.status, p.status])
}
const list = await call('list', 'GET', { cookie: sessionCookie(OWN) })
check('the signed page reads the list', list.status === 200, [list.status, list.out.slice(0, 80)])

rmSync(home, { recursive: true, force: true })
console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
