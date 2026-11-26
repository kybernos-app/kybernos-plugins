// A plugin route that is called without DSH's browser session must declare it (`auth`, DSH 0.2.3-alpha.2 and later), and no other route may.
//
//   node scripts/test-route-auth.mjs
//
// 1. the rule itself (packages/*/route-auth.mjs): who it admits, and every copy is identical;
// 2. every bundle is mounted (scripts/audit-routes.mjs --json) and compared with scripts/route-auth-table.mjs;
// 3. the judge is shown to refuse: a listed route that loses its `auth`, an unlisted one that gains it, a local route opened to anyone.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localProgram } from '../packages/kybernos-plugin/route-auth.mjs'
import { SESSIONLESS } from './route-auth-table.mjs'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  -- ' + detail))
  if (!ok) failed += 1
}

console.log('the rule: a program of this computer')
const asked = (host, peer, headers) => localProgram({ headers: headers ?? { host }, method: 'GET', socket: peer === undefined ? undefined : { remoteAddress: peer } })
for (const [host, peer] of [['127.0.0.1:3080', '127.0.0.1'], ['localhost:3080', '::1'], ['[::1]:3080', '::1'], ['LOCALHOST', '::ffff:127.0.0.1'], ['127.0.0.1', '127.0.0.2']]) {
  check('admitted without a session: Host ' + host + ' from ' + peer, asked(host, peer) === 'anonymous')
}
check('admitted when the headers come as a Headers object', asked(undefined, '127.0.0.1', new Headers({ host: '127.0.0.1:3080' })) === 'anonymous')
for (const [why, host, peer] of [
  ['a machine of the network', '127.0.0.1:3080', '192.168.1.20'], ['a public name kept by a proxy on this computer', 'dsh.example.com', '127.0.0.1'],
  ['a name that starts like the loopback', '127.0.0.1.evil.example', '127.0.0.1'], ['a name that ends like it', 'evil.localhost:3080', '127.0.0.1'],
  ['userinfo in the Host', 'evil.example@127.0.0.1', '127.0.0.1'], ['no Host', '', '127.0.0.1'], ['the network address of this computer', '192.168.1.20:3080', '192.168.1.20'],
]) {
  check('asked for the session: ' + why, asked(host, peer) === 'required')
}
check('asked for the session when there is no socket to judge', asked('127.0.0.1:3080', undefined) === 'required')
check('asked for the session when there is nothing at all', localProgram(undefined) === 'required' && localProgram({}) === 'required')

console.log('the copies')
const packages = join(REPO, 'packages')
const copies = readdirSync(packages).filter((p) => existsSync(join(packages, p, 'route-auth.mjs'))).sort()
const reference = readFileSync(join(packages, 'kybernos-plugin', 'route-auth.mjs'), 'utf8')
check('every route-auth.mjs is identical (' + copies.join(', ') + ')', copies.length >= 7 && copies.every((p) => readFileSync(join(packages, p, 'route-auth.mjs'), 'utf8') === reference))
const importers = copies.filter((p) => readdirSync(join(packages, p)).some((f) => /\.(js|mjs)$/.test(f) && readFileSync(join(packages, p, f), 'utf8').includes("from './route-auth.mjs'")))
check('every copy is imported by its bundle (no copy left behind)', importers.length === copies.length, copies.filter((p) => !importers.includes(p)).join(', '))

/** What is wrong between the mounted routes and the table; empty when they agree. */
export const judgeAuth = (rows, table) => {
  const problems = []
  const listed = new Map()
  for (const entry of table) {
    for (const path of entry.paths ?? [entry.path]) {
      const key = entry.bundle + ' ' + path
      if (listed.has(key)) problems.push(key + ': listed twice')
      if (['local', 'anyone'].includes(entry.who) === false) problems.push(key + ': `who` must be local or anyone')
      if (['secret', 'token', 'origin', 'host', 'published', 'public'].includes(entry.fence) === false) problems.push(key + ': no fence named')
      if (typeof entry.reason !== 'string' || entry.reason.length < 20) problems.push(key + ': no reason written')
      listed.set(key, entry)
    }
  }
  const mounted = new Map(rows.map((r) => [r.bundle + ' ' + r.path, r]))
  for (const [key, row] of mounted) {
    if (row.auth !== undefined && listed.has(key) === false) problems.push(key + ': declares `auth` (no browser session asked) and is not in scripts/route-auth-table.mjs')
  }
  for (const [key, entry] of listed) {
    const row = mounted.get(key)
    if (row === undefined) { problems.push(key + ': listed and not mounted by its bundle'); continue }
    if (row.auth === undefined) { problems.push(key + ': is called without a browser session and declares no `auth`: DSH 0.2.3 answers 401 before the handler'); continue }
    for (const [method, answers] of Object.entries(row.auth.rule)) {
      const open = entry.methods === undefined || entry.methods.includes(method)
      const want = { local: open ? 'anonymous' : 'required', remote: open && entry.who === 'anyone' ? 'anonymous' : 'required' }
      want.proxied = want.remote
      for (const [caller, policy] of Object.entries(want)) {
        if (answers[caller] !== policy) problems.push(key + ' ' + method + ' from a ' + caller + ' caller: the rule says ' + answers[caller] + ', the table says ' + policy)
      }
    }
    if (entry.fence === 'public') continue
    for (const [method, status] of Object.entries(row.auth.outsider)) {
      if (status === 0 || (status >= 200 && status < 300)) problems.push(key + ' ' + method + ': an outsider (foreign Host and Origin, no cookie, no token) is answered ' + status + ' by a route whose fence is « ' + entry.fence + ' »')
    }
  }
  return problems
}

console.log('the mounted routes against scripts/route-auth-table.mjs')
const audit = spawnSync(process.execPath, [join(REPO, 'scripts', 'audit-routes.mjs'), '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 200000 })
let mountedRoutes = null
try { mountedRoutes = JSON.parse(audit.stdout) } catch (e) { mountedRoutes = null }
check('the route audit ran', audit.status === 0 && mountedRoutes !== null, 'status ' + audit.status + ' ' + String(audit.stderr).slice(-300))
if (mountedRoutes !== null) {
  const { rows, problems } = mountedRoutes
  check('every bundle mounted (' + rows.length + ' routes)', problems.length === 0 && rows.length > 400, problems.join(' · '))
  const wrong = judgeAuth(rows, SESSIONLESS)
  check('the routes that ask for no session are exactly the listed ones (' + rows.filter((r) => r.auth !== undefined).length + ')', wrong.length === 0, '\n       ' + wrong.join('\n       '))

  console.log('the judge refuses')
  const copy = () => structuredClone(rows)
  const at = (list, path) => list.find((r) => r.path === path)
  const one = (change, path) => { const list = copy(); change(list); return judgeAuth(list, SESSIONLESS).some((p) => p.includes(path)) }
  check('a webhook receiver that loses its `auth`', one((list) => { delete at(list, '/kybernos/hooks').auth }, '/kybernos/hooks'))
  check('a route that gains `auth` without being listed', one((list) => { at(list, '/kybernos/create').auth = structuredClone(at(list, '/kybernos/hooks').auth) }, '/kybernos/create'))
  check('a route for local programs that is opened to anyone', one((list) => { at(list, '/kybernos/tasks/apply').auth = structuredClone(at(list, '/kybernos/hooks').auth) }, '/kybernos/tasks/apply'))
  check('a fenced handler that answers an outsider', one((list) => { at(list, '/kybernos-cloud/turn').auth.outsider.POST = 200 }, '/kybernos-cloud/turn'))
}

console.log(failed === 0 ? '\nALL PASS' : '\n' + failed + ' check(s) FAILED')
process.exit(failed === 0 ? 0 : 1)
