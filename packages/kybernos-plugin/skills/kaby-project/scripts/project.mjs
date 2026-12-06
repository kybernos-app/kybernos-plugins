#!/usr/bin/env node
// kaby-project: the files of a project run by a coordinator (plan, shared board, briefs, reports)
// and the ownership check the coordinator runs after each report. Pure node:fs, no dependency.
//
//   node project.mjs init  <projectDir> [goal]
//   node project.mjs board <projectDir> <thread> [--owns a,b] [--doing ...] [--found ...] [--needs ...]
//   node project.mjs check <projectDir> <thread> <changedFile...>
//
// `check` prints JSON { thread, outside: [files this thread does not own], owners: { file: owningThread } }
// and exits 2 when a file is outside, so a clash cannot be missed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FIELDS = ['Owns', 'Doing', 'Found', 'Needs']
const dirOf = (root) => join(root, '.kaby-project')

export function init(root, goal = '') {
  const d = dirOf(root)
  for (const sub of ['', 'briefs', 'reports']) mkdirSync(join(d, sub), { recursive: true })
  const made = []
  const put = (name, text) => { const f = join(d, name); if (!existsSync(f)) { writeFileSync(f, text); made.push(name) } }
  put('PLAN.md', '# Plan\n\nGoal: ' + goal + '\n\n## Scope\n\n## Steps\n\n| # | Step | Runs as | Owner | Owns | Depends on |\n|---|---|---|---|---|---|\n')
  put('BOARD.md', '# Board\n\nOne block per thread. Each thread updates only its own block.\n')
  return made
}

/** The blocks of BOARD.md: { thread: { Owns, Doing, Found, Needs } }. */
export function readBoard(text) {
  const out = {}
  let cur = null
  for (const line of text.split('\n')) {
    const h = /^## (.+?)\s*$/.exec(line)
    if (h) { cur = h[1]; out[cur] = {}; continue }
    const f = /^- (Owns|Doing|Found|Needs): ?(.*)$/.exec(line)
    if (cur !== null && f) out[cur][f[1]] = f[2]
  }
  return out
}

export function writeBoard(blocks, head = '# Board\n\nOne block per thread. Each thread updates only its own block.\n') {
  return head + Object.entries(blocks).map(([t, b]) => '\n## ' + t + '\n' + FIELDS.map((k) => '- ' + k + ': ' + (b[k] ?? '')).join('\n') + '\n').join('')
}

export function updateBoard(root, thread, fields) {
  const f = join(dirOf(root), 'BOARD.md')
  const blocks = existsSync(f) ? readBoard(readFileSync(f, 'utf8')) : {}
  blocks[thread] = { ...(blocks[thread] || {}), ...fields }
  writeFileSync(f, writeBoard(blocks))
  return blocks[thread]
}

const norm = (p) => p.trim().replace(/^\.\//, '').replace(/\/+$/, '')
/** Does a path match an owned entry? `dir/**`, `dir/` and `dir` own everything below; `*.ext` matches a name in one folder. */
export function owns(entry, file) {
  const e = norm(entry), p = norm(file)
  if (e === '' || e === 'nothing' || e.startsWith('nothing')) return false
  const base = e.replace(/\/\*\*$/, '')
  if (!base.includes('*')) return p === base || p.startsWith(base + '/')
  const re = new RegExp('^' + base.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$')
  return re.test(p)
}
const ownedList = (b) => (b && b.Owns ? b.Owns.split(',').map((s) => s.trim()).filter(Boolean) : [])

export function check(blocks, thread, changed) {
  const mine = ownedList(blocks[thread])
  const outside = changed.filter((f) => !mine.some((e) => owns(e, f)))
  const owners = {}
  for (const f of outside) {
    const o = Object.entries(blocks).find(([t, b]) => t !== thread && ownedList(b).some((e) => owns(e, f)))
    owners[f] = o ? o[0] : null
  }
  return { thread, outside, owners }
}

function cli(argv) {
  const [cmd, root, ...rest] = argv
  if (cmd === 'init' && root) { console.log(JSON.stringify({ created: init(root, rest.join(' ')) })); return 0 }
  if (cmd === 'board' && root && rest[0]) {
    const fields = {}
    for (let i = 1; i < rest.length; i += 2) {
      const k = /^--(owns|doing|found|needs)$/.exec(rest[i])
      if (!k || rest[i + 1] === undefined) { console.error('expected --owns|--doing|--found|--needs <text>'); return 1 }
      fields[k[1][0].toUpperCase() + k[1].slice(1)] = rest[i + 1]
    }
    console.log(JSON.stringify(updateBoard(root, rest[0], fields))); return 0
  }
  if (cmd === 'check' && root && rest[0]) {
    const f = join(dirOf(root), 'BOARD.md')
    const r = check(existsSync(f) ? readBoard(readFileSync(f, 'utf8')) : {}, rest[0], rest.slice(1))
    console.log(JSON.stringify(r)); return r.outside.length > 0 ? 2 : 0
  }
  console.error('usage: project.mjs init <dir> [goal] | board <dir> <thread> [--owns a,b] [--doing t] [--found t] [--needs t] | check <dir> <thread> <file...>')
  return 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(cli(process.argv.slice(2)))
