import { execFile } from 'node:child_process'
import { access, constants, realpath, stat } from 'node:fs/promises'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const windows = process.platform === 'win32'
const filename = windows ? 'claude.exe' : 'claude'

async function candidate (path) {
  try {
    const target = await realpath(path)
    const file = await stat(target)
    if (!file.isFile()) return null
    await access(target, constants.X_OK)
    if (!windows) {
      for (const item of [file, await stat(dirname(target)), await stat(dirname(path))]) {
        if (![0, process.getuid()].includes(item.uid) || (item.mode & 0o002)) return null
      }
    }
    return target
  } catch { return null }
}

// Compare the normal PATH winner with standard install locations only. Never
// execute shadowed programs from arbitrary directories later in PATH.
export async function resolveClaude (env, run = execute, roots = windows ? [] : ['/usr/local/bin', '/opt/homebrew/bin']) {
  const paths = new Map()
  for (const dir of new Set(env.PATH.split(delimiter).filter(isAbsolute))) {
    const path = join(dir, filename)
    const target = await candidate(path)
    if (target) { paths.set(target, path); break }
  }
  for (const dir of [join(env.HOME, '.local', 'bin'), ...roots]) {
    const path = join(dir, filename)
    const target = await candidate(path)
    if (target && !paths.has(target)) paths.set(target, path)
  }
  const bins = [...paths.values()]
  if (!bins.length) throw Object.assign(new Error('Claude Code not installed.'), { code: 'ENOENT' })
  if (bins.length === 1) return bins[0]
  const versions = await Promise.all(bins.map(async bin => {
    try {
      const { stdout } = await run(bin, ['--version'], {
        cwd: env.HOME, env, shell: false, windowsHide: true, timeout: 3000,
        killSignal: 'SIGKILL', maxBuffer: 4096, encoding: 'utf8'
      })
      const match = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5}) \(Claude Code\)$/.exec(stdout.trim())
      if (match) return match.slice(1).map(Number)
    } catch { /* An unavailable installation must not hide a working one. */ }
    return null
  }))
  let best = 0
  for (const [i, version] of versions.entries()) {
    if (!version) continue
    const current = versions[best]
    const diff = current && version.findIndex((n, k) => n !== current[k])
    if (!current || (diff >= 0 && version[diff] > current[diff])) best = i
  }
  return bins[best]
}
