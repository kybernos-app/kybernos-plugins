// The runner of the one-click update of a promoted copy. Started DETACHED by stable-update.mjs, so that it outlives the app it restarts:
//
//   node stable-promote-run.mjs <stable root> <path of stable.mjs> <port> [force]
//
// It plays `stable.mjs promote --apply --no-gate --port <port>` (the tests of the version ran when it was merged into dev, and take minutes: not under a click) and writes
// what happened to `<root>/app-promote.json` (the page reads it again once the app is back) and the output to `<root>/app-promote.log`, readable by its owner only.
// `--force` only with `force`, sent when the person chose « stop the running chats and update »; otherwise a running chat makes the promote refuse and the page says so.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [root, script, port, force] = process.argv.slice(2)
const fichier = join(root, 'app-promote.json')
const lire = () => { try { return JSON.parse(readFileSync(fichier, 'utf8')) } catch (e) { return {} } }
const ecrire = (objet) => {
  mkdirSync(root, { recursive: true })
  const tmp = fichier + '.tmp-' + process.pid
  writeFileSync(tmp, JSON.stringify(objet) + '\n', { mode: 0o600 })
  renameSync(tmp, fichier)
}
const debut = lire()
ecrire({ ...debut, state: 'running', pid: process.pid })

let sortie = ''
let code = 1
try {
  const r = spawnSync(process.execPath, [script, 'promote', '--apply', '--no-gate', '--port', String(port), ...(force === 'force' ? ['--force'] : [])], { encoding: 'utf8', env: process.env, maxBuffer: 32 * 1024 * 1024 })
  sortie = String(r.stdout ?? '') + String(r.stderr ?? '')
  code = r.status === null ? 1 : r.status
} catch (e) { sortie = String(e?.message ?? e) }
try { writeFileSync(join(root, 'app-promote.log'), sortie, { mode: 0o600 }) } catch (e) { /* the result below still tells */ }

const occupe = /chat\(s\) running|Cannot tell whether a chat/.test(sortie)
const manuel = /Restart Kybernos to load it/.test(sortie)
ecrire({ ...debut, state: code === 0 ? 'done' : 'failed', pid: process.pid, code, finishedAt: Date.now(), why: code === 0 ? (manuel ? 'restart-needed' : null) : (occupe ? 'busy' : 'failed') })
