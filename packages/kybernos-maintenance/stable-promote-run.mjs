// The runner of the one-click update of a promoted copy. Started DETACHED by stable-update.mjs, so that it outlives the app it restarts:
//
//   node stable-promote-run.mjs <stable root> <path of stable.mjs> <port> [force]
//
// It plays `stable.mjs promote --apply --no-gate --port <port>` (the tests of the version ran when it was merged into dev, and take minutes: not under a click) and writes
// what happened to `<root>/app-promote.json` (the page reads it again once the app is back) and the output to `<root>/app-promote.log`, readable by its owner only.
// `--force` only with `force`, sent when the person chose « stop the running chats and update »; otherwise a running chat makes the promote refuse and the page says so.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const [root, script, port, force, candidate] = process.argv.slice(2)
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
  // A local candidate has not passed the dev merge gate. Never force it, never skip
  // the clone tests, and never replace a version that changed while waiting for idle.
  const pinned = force === 'candidate'
  if (pinned) {
    if (!/^[a-f0-9]{40}$/.test(candidate) || debut.to !== candidate) throw new Error('Invalid candidate')
    const deadline = Date.now() + 15 * 60 * 1000
    while (true) {
      if (basename(realpathSync(join(root, 'current'))) !== debut.from || lire().pid !== process.pid) throw new Error('Update superseded')
      const active = spawnSync(process.execPath, [join(dirname(script), 'dsh-relance.mjs'), 'actives', '--json', '--port', port], { encoding: 'utf8', timeout: 15000 })
      if (active.status !== 0) throw new Error('Cannot tell whether a chat is running')
      const state = JSON.parse(active.stdout)
      if (state.current === null && Array.isArray(state.others) && !state.others.length) break
      if (Date.now() >= deadline) throw new Error('chat(s) running; no update')
      await delay(15000)
    }
  }
  const argv = pinned ? ['promote', candidate, '--apply', '--port', String(port)] : ['promote', '--apply', '--no-gate', '--port', String(port), ...(force === 'force' ? ['--force'] : [])]
  const r = spawnSync(process.execPath, [script, ...argv], { encoding: 'utf8', env: process.env, maxBuffer: 32 * 1024 * 1024 })
  sortie = String(r.stdout ?? '') + String(r.stderr ?? '')
  code = r.status === null ? 1 : r.status
} catch (e) { sortie = String(e?.message ?? e) }
try { writeFileSync(join(root, 'app-promote.log'), sortie, { mode: 0o600 }) } catch (e) { /* the result below still tells */ }

const occupe = /chat\(s\) running|Cannot tell whether a chat/.test(sortie)
const manuel = /Restart Kybernos to load it/.test(sortie)
ecrire({ ...debut, state: code === 0 ? 'done' : 'failed', pid: process.pid, code, finishedAt: Date.now(), why: code === 0 ? (manuel ? 'restart-needed' : null) : (occupe ? 'busy' : 'failed') })
