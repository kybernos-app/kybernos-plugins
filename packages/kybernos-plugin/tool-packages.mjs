// Put the packages of an ability (Browser Use) in a DSH profile, the way its documentation says to: `dsh plugin --profile <profile> add <package>@<engine version>`.
// DSH's own page-side manager cannot: it takes back a package that is not a bundle. Nothing here is typed by a page: the names come from the catalogue of index.js, the version from
// the engine that runs. The profile's file is not touched: a package without its row changes nothing.
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** `{ bin, version }` of the engine this process runs, or null. */
export function engineOf (argv1 = process.argv[1]) {
  try {
    const bin = realpathSync(argv1)
    for (let dir = dirname(bin); dir !== dirname(dir); dir = dirname(dir)) {
      const file = join(dir, 'package.json')
      const info = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
      if (info !== null && info.name === '@deepseek-ai/dsh') return typeof info.version === 'string' ? { bin, version: info.version } : null
    }
  } catch (e) { /* no engine that can be named */ }
  return null
}

const running = new Map()

/** `{ ok: true }` once every package is in the profile, else `{ ok: false, error }` with the command to type. One run at a time for a profile. */
export function fetchPackages ({ profile, profileDir, packages, engine = engineOf(), run = execFile }) {
  const there = () => packages.every((name) => existsSync(join(profileDir, 'node_modules', ...name.split('/'), 'package.json')))
  if (there()) return Promise.resolve({ ok: true, already: true })
  if (engine === null) return Promise.resolve({ ok: false, error: 'This engine cannot be found on the disk: its packages cannot be fetched from here.' })
  if (running.has(profile)) return running.get(profile)
  const args = ['plugin', '--profile', profile, 'add', ...packages.map((name) => name + '@' + engine.version)]
  const work = new Promise((resolve) => {
    run(process.execPath, [engine.bin, ...args], { timeout: 5 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 }, () => {
      resolve(there() ? { ok: true } : { ok: false, error: 'The packages could not be fetched. In a terminal: dsh ' + args.join(' ') })
    })
  }).finally(() => running.delete(profile))
  running.set(profile, work)
  return work
}
