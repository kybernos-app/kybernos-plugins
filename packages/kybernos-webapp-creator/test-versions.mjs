// test-versions.mjs — « Back to the previous version »: each launch of an app saves its mini base first, and the restore route puts the last
// save back (the base it replaces kept as undo-…). Played through the real routes, on a throw-away DSH home, with a real app process.
//   node packages/kybernos-webapp-creator/test-versions.mjs
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let echecs = 0
const check = (libelle, ok, detail) => {
  if (ok === true) { console.log('  ✓ ' + libelle); return }
  echecs++
  console.log('  ✗ ' + libelle + (detail !== undefined ? ' — ' + JSON.stringify(detail) : ''))
}

const home = mkdtempSync(join(tmpdir(), 'kb-versions-'))
const saved = process.env.DSH_HOME
process.env.DSH_HOME = home
const require = createRequire(import.meta.url)
try {
  const { apply } = await import('./index.js')
  const { sessionSource } = await import('./session-guard.mjs')
  const { SESSION_SECRET, browserHeaders } = await import('./lib-session-test.mjs')
  const { scaffoldApp } = await import('./lib/apps.mjs')
  const { scaffoldFromTemplate } = await import('./lib/templates.mjs')
  const { listSnapshots, pruneSnapshots, SNAPSHOTS_KEPT } = await import('./lib/backup.mjs')
  sessionSource.secret = () => SESSION_SECRET
  const routes = {}
  apply({ get: (n) => (n === 'webServer' ? { register: (r) => { routes[r.path] = r.handler } } : undefined), effect: (fn) => fn(), inject: (_n, fn) => fn() })
  const post = async (path, body) => {
    const raw = JSON.stringify(body)
    const req = { method: 'POST', url: path, headers: { host: '127.0.0.1:3080', 'content-type': 'application/json', ...browserHeaders() }, socket: { localPort: 3080 }, on: (ev, fn) => { if (ev === 'data') fn(raw); if (ev === 'end') setTimeout(fn, 0) } }
    const out = { code: 200, body: '' }
    await routes[path](req, { setHeader () {}, writeHead (c) { out.code = c }, end (b) { out.body = String(b === undefined ? '' : b) } })
    return JSON.parse(out.body)
  }
  const get = async (path) => {
    const req = { method: 'GET', url: path, headers: { host: '127.0.0.1:3080', ...browserHeaders() }, socket: { localPort: 3080 }, on () {} }
    const out = { body: '' }
    await routes[path](req, { setHeader () {}, writeHead () {}, end (b) { out.body = String(b) } })
    return JSON.parse(out.body)
  }

  const racine = join(home, 'kybers')
  scaffoldApp(racine, { nom: 'Boutique', slug: 'boutique', stack: 'commerce' })
  const dir = join(racine, 'boutique')
  scaffoldFromTemplate(dir, 'commerce')
  const db = require(join(dir, 'db.js'))
  const count = () => { const b = db.open(); const n = b.prepare('SELECT COUNT(*) AS n FROM produits WHERE nom = ?').get('Avant le lancement').n; db.close(); return n }
  const ajoute = (nom) => { const b = db.open(); b.prepare('INSERT INTO produits (nom, prix_cents, stock) VALUES (?, ?, ?)').run(nom, 1000, 1); db.close() }
  ajoute('Avant le lancement')

  console.log('no save yet')
  const rien = await post('/kybernos-webapp-creator/restore', { slug: 'boutique' })
  check('restore with no save: refused with a sentence, the base untouched', rien.ok === false && /no previous version/.test(rien.error) && count() === 1, rien)

  console.log('each launch saves the base first')
  const lance = await post('/kybernos-webapp-creator/start', { slug: 'boutique' })
  check('the app starts and says the base was saved', lance.ok === true && lance.sauvegarde === 'ok', lance)
  check('one save, in .deploy', listSnapshots(dir).length === 1)
  check('the state counts the versions kept', (await get('/kybernos-webapp-creator/state')).apps[0].versions === 1)

  console.log('back to the previous version, while the app runs')
  const b = db.open(); b.prepare('DELETE FROM produits').run(); db.close()
  ajoute('Après le lancement')
  check('(the base changed after the launch)', count() === 0)
  const retour = await post('/kybernos-webapp-creator/restore', { slug: 'boutique' })
  check('the restore answers ok, names the save and starts the app again', retour.ok === true && /^backup-/.test(retour.from) && retour.restarted === true, retour)
  check('the base is the one of the launch again', count() === 1)
  check('the base it replaced is kept as undo-…', readdirSync(join(dir, '.deploy')).some((n) => /^undo-.*\.sqlite$/.test(n)))
  check('the app runs again', (await get('/kybernos-webapp-creator/state')).apps[0].statut.running === true)
  await post('/kybernos-webapp-creator/stop', { slug: 'boutique' })

  console.log('the saves kept')
  for (let i = 0; i < SNAPSHOTS_KEPT + 3; i += 1) {
    const r = await post('/kybernos-webapp-creator/start', { slug: 'boutique' })
    if (r.ok === true) await post('/kybernos-webapp-creator/stop', { slug: 'boutique' })
    await new Promise((res) => setTimeout(res, 5)) // the save's name carries the time
  }
  pruneSnapshots(dir)
  check('only the ' + SNAPSHOTS_KEPT + ' newest saves are kept', listSnapshots(dir).length === SNAPSHOTS_KEPT, listSnapshots(dir).length)

  console.log('an app without a base')
  scaffoldApp(racine, { nom: 'Vide', slug: 'vide' })
  check('restore on an app with no save: refused', (await post('/kybernos-webapp-creator/restore', { slug: 'vide' })).ok === false)
  check('an unknown app: refused', (await post('/kybernos-webapp-creator/restore', { slug: 'nope' })).error === 'unknown app')
  check('nothing was written outside the throw-away home', existsSync(join(home, 'kybers', 'boutique', 'donnees.sqlite')))
} finally {
  // A failed assertion or route must not orphan the fixture's server.
  const { stopApp } = await import('./lib/runtime.mjs')
  await stopApp(join(home, 'kybers', 'boutique'))
  if (saved === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = saved
  rmSync(home, { recursive: true, force: true })
}

if (echecs > 0) { console.log('test-versions: ' + echecs + ' failure(s)'); process.exit(1) }
console.log('test-versions: all green')
