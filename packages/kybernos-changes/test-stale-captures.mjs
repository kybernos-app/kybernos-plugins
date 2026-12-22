// Which abandoned folders of the engine are removed at the start. Real folders in a temp directory, with a clock of our own.
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sweepStaleCaptures, IDLE_MS } from './stale-captures.mjs'
let failed = 0
const check = (name, ok) => { if (!ok) failed += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name) }
const root = mkdtempSync(join(tmpdir(), 'kb-stale-'))
try {
  const make = (name) => { mkdirSync(join(root, name, 'objects'), { recursive: true }); writeFileSync(join(root, name, 'objects', 'a'), 'x'); return join(root, name) }
  const old = make('dsh-workspace-changes-AbC123')
  const other = make('dsh-workspace-changes-notes')
  const project = make('my-project')
  const target = make('kept-target')
  symlinkSync(target, join(root, 'dsh-workspace-changes-LinkLn'))
  const later = Date.now() + IDLE_MS + 60000
  check('a folder used in the last two days is kept', (await sweepStaleCaptures({ root, startedAt: later })).length === 0 && existsSync(old))
  check('a folder made since this engine started is kept', (await sweepStaleCaptures({ root, now: later, startedAt: 0 })).length === 0 && existsSync(old))
  check('someone else\'s folder is kept', (await sweepStaleCaptures({ root, now: later, startedAt: later, uid: -5 })).length === 0 && existsSync(old))
  const gone = await sweepStaleCaptures({ root, now: later, startedAt: later })
  check('an abandoned one is removed', gone.length === 1 && gone[0] === 'dsh-workspace-changes-AbC123' && !existsSync(old))
  check('nothing else is touched: another name, a project, what a link points at', existsSync(other) && existsSync(project) && existsSync(join(target, 'objects', 'a')))
  check('a temp directory that cannot be read removes nothing', (await sweepStaleCaptures({ root: join(root, 'absent') })).length === 0)
} finally { rmSync(root, { recursive: true, force: true }) }
console.log(failed === 0 ? 'ALL PASS' : failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)
