// Removes the chats a trial left in a sandbox: with Computer use they hold what the windows of real apps showed.
//   node scripts/sandbox/purge-chats.mjs <sandbox home> <since, in ms>          lists what would go
//   node scripts/sandbox/purge-chats.mjs <sandbox home> <since, in ms> --apply  removes it
// Only folders under ~/.kybernos-sandbox, only chats started at or after `since`, never through a link.
import { lstatSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export function chatsSince (home, since, { root = join(homedir(), '.kybernos-sandbox') } = {}) {
  if (!Number.isFinite(since) || since <= 0) throw Error('since: a time in ms is needed')
  const real = realpathSync(home)
  if (!real.startsWith(realpathSync(root) + sep)) throw Error('not a sandbox: ' + home)
  const list = (dir) => { try { return lstatSync(dir).isDirectory() ? readdirSync(dir).map((n) => join(dir, n)) : [] } catch { return [] } }
  const isDir = (p) => lstatSync(p).isDirectory()
  const all = [...list(join(real, '.dsh', 'sessions')).filter(isDir).flatMap(list).filter(isDir), ...list(join(real, '.dsh', 'storages', 'session_projcache', 'sessions')).filter((p) => lstatSync(p).isFile())]
  return all.filter((p) => /^session-[0-9a-f-]+(?:\.json)?$/.test(p.split(sep).pop()) && lstatSync(p).birthtimeMs >= since)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const found = chatsSince(process.argv[2] || '', Number(process.argv[3])), apply = process.argv.includes('--apply')
  if (apply) for (const p of found) rmSync(p, { recursive: true })
  console.log((apply ? 'removed ' : 'would remove ') + found.length + ' chat file(s) and folder(s)')
}
