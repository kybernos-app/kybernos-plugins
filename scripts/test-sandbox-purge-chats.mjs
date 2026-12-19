// The chats of a trial go, the older ones and everything outside a sandbox stay.
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chatsSince } from './sandbox/purge-chats.mjs'

let bad = 0
const check = (name, ok) => { console.log('  ' + (ok ? '✓ ' : '✗ ') + name); if (!ok) bad += 1 }
const fails = (f) => { try { f(); return false } catch { return true } }
const dir = mkdtempSync(join(tmpdir(), 'purge-chats-'))
try {
  const root = join(dir, 'root'), home = join(root, 'a', 'home'), chats = join(home, '.dsh', 'sessions', 'p'), cache = join(home, '.dsh', 'storages', 'session_projcache', 'sessions')
  mkdirSync(join(chats, 'session-0a'), { recursive: true }); mkdirSync(cache, { recursive: true })
  await new Promise((r) => setTimeout(r, 30)); const since = Date.now(); await new Promise((r) => setTimeout(r, 30))
  mkdirSync(join(chats, 'session-0b')); mkdirSync(join(chats, 'other')); writeFileSync(join(cache, 'session-0b.json'), '{}'); writeFileSync(join(cache, 'index.json'), '{}')
  mkdirSync(join(dir, 'real')); symlinkSync(join(dir, 'real'), join(chats, 'session-0c'))
  const names = chatsSince(home, since, { root }).map((p) => p.split('/').slice(-1)[0]).sort()
  check('only the chats of the trial, and their copy', names.join() === 'session-0b,session-0b.json')
  check('it lists, it removes nothing by itself', existsSync(join(chats, 'session-0b')))
  check('a folder outside the sandboxes is refused, so is a missing time', fails(() => chatsSince(join(dir, 'real'), since, { root })) && fails(() => chatsSince(home, NaN, { root })) && fails(() => chatsSince(home, 0, { root })))
} finally { rmSync(dir, { recursive: true }) }
if (bad) process.exit(1)
