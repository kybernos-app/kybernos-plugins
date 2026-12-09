// The viewer's four routes need DSH's signed session (bug hunt 2026-12-09, data-03): they read the Tables apps too, and run any SELECT, so an
// unsigned GET with the right Host read a `secret` field (an IBAN) in clear while kybernos-db refuses the same request. DSH before 0.2.3 serves plugin
// routes before its own sign-in. Same guard as kybernos-db (session-guard.mjs, the terminal's code, copied here).
//
//   node packages/dsh-db-viewer/test-write-guard.mjs
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'kb-viewer-guard-home-'))
const root = mkdtempSync(join(tmpdir(), 'kb-viewer-guard-'))
const kybernosHome = join(root, 'kybernos')
const { createDb } = await import('../kybernos-db/store/db.mjs')
const { monterRoutes } = await import('./index.js')
const { sessionSource } = await import('./session-guard.mjs')
const { OTHER_SECRET, SESSION_SECRET, sessionCookie } = await import('./lib-session-test.mjs')
sessionSource.secret = () => SESSION_SECRET

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const IBAN = 'FR7630006000011234567890189'

const made = createDb(join(root, 'seed', 'db.sqlite'), { name: 'Clients', by: 'person', objects: [{ key: 'client', label: 'Clients', title: 'name', fields: [{ key: 'name', type: 'text', label: 'Name' }, { key: 'iban', type: 'text', label: 'IBAN', protection: 'secret' }] }] })
const id = made.db.info().id
made.db.create('client', { name: 'Ada Lovelace', iban: IBAN }, 'person')
made.db.close()
mkdirSync(join(kybernosHome, 'kybernos-db', 'dbs', id), { recursive: true })
cpSync(join(root, 'seed', 'db.sqlite'), join(kybernosHome, 'kybernos-db', 'dbs', id, 'db.sqlite'))

const routes = new Map()
monterRoutes({ register ({ path, handler }) { routes.set(path, handler); return () => {} } }, { kybersHome: join(root, 'kybers'), kybernosHome, silencieux: true })
const PORT = 3080
const OWN = '127.0.0.1:' + PORT
const call = async (path, query, headers) => {
  const req = { method: 'GET', url: path + '?' + query, headers: { host: OWN, ...headers }, socket: { localPort: PORT } }
  const res = { status: 0, out: '', setHeader () {}, writeHead (code) { this.status = code }, end (t) { this.out = String(t || '') } }
  await routes.get(path)(req, res)
  return res
}
const base = 'tables-' + id.toLowerCase()
const queries = { '/dsh-db-viewer/bases': '', '/dsh-db-viewer/rows': 'base=' + base + '&table=r_client&limit=5', '/dsh-db-viewer/query': 'base=' + base + '&sql=' + encodeURIComponent('SELECT name, iban FROM r_client') }

check('the viewer mounts its four routes', routes.size === 4, [...routes.keys()])
for (const path of routes.keys()) {
  const q = queries[path] !== undefined ? queries[path] : 'base=' + base
  const none = await call(path, q, {})
  const forged = await call(path, q, { cookie: sessionCookie(OWN, { secret: OTHER_SECRET }) })
  check(path + ': no cookie 401 · forged cookie 401 · nothing of the table in the answer', none.status === 401 && forged.status === 401 && !none.out.includes(IBAN) && !none.out.includes('Ada'), [none.status, forged.status])
}
const signed = await call('/dsh-db-viewer/rows', queries['/dsh-db-viewer/rows'], { cookie: sessionCookie(OWN) })
check('the signed page reads the rows', signed.status === 200 && signed.out.includes('Ada Lovelace'), [signed.status, signed.out.slice(0, 80)])

rmSync(root, { recursive: true, force: true })
console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
