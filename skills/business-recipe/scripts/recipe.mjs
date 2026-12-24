// One design per stdin stream. Never resolve a file name or execute code from the design.
import { constants as fs, closeSync, fstatSync, lstatSync, openSync, writeSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { plan } from '../plan.mjs'

// One byte per successful simulation. Concurrent appends do not race a read-modify-write.
function count (dir) {
  const folder = lstatSync(dir)
  if (!folder.isDirectory() || (folder.mode & 0o077) || !process.getuid || folder.uid !== process.getuid() || !fs.O_NOFOLLOW) throw Error()
  const file = join(realpathSync(dir), 'business-recipe-' + new Date().toISOString().slice(0, 10) + '.count')
  const fd = openSync(file, fs.O_WRONLY | fs.O_APPEND | fs.O_CREAT | fs.O_NOFOLLOW | fs.O_NONBLOCK, 0o600)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid() || (stat.mode & 0o077)) throw Error()
    if (writeSync(fd, '.') !== 1) throw Error()
  } finally { closeSync(fd) }
}

async function run (args) {
  if (args.length && !(args.length === 2 && args[0] === '--count-in' && args[1])) return { ok: false, issues: ['arguments'] }
  const chunks = []
  let bytes = 0
  for await (const chunk of process.stdin) {
    bytes += chunk.length
    if (bytes > 16384) return { ok: false, issues: ['too_large'] }
    chunks.push(chunk)
  }
  const result = plan(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))))
  if (!result.ok || !args.length) return result
  try { count(args[1]); return { ...result, counted: true } } catch { return { ...result, counted: false } }
}
const result = await run(process.argv.slice(2)).catch(() => ({ ok: false, issues: ['input'] }))
console.log(JSON.stringify(result))
process.exitCode = !result.ok ? 1 : result.counted === false ? 2 : 0
