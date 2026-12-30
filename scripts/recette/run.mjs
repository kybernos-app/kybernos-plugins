#!/usr/bin/env node
// Recette continue — one tested entry point for proposals, on-demand runs and the always-on loop.
//
//   node scripts/recette/run.mjs propose [--json] [--days 14] [--db <id>] [--sandbox]
//   node scripts/recette/run.mjs run --pack parcours-client [--pack facturation-usage] [--json] [--db <id>] [--sandbox]
//   node scripts/recette/run.mjs auto [--json] [--days 14] [--max-age-hours 24] [--db <id>] [--sandbox]
//   node scripts/recette/run.mjs loop [--interval 30] [--cycles 3] [--days 14] [--max-age-hours 24] [--db <id>] [--sandbox]
//
// `--sandbox` installs a disposable ALM base under the system temp folder and never touches the owner's databases.
// A run names its packs explicitly or, for `auto` / `loop`, lets the planner choose the first due pack.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPacks, labelOf } from './lib/packs.mjs'
import { rankPacks, nextDue, proposals, DEFAULT_MAX_AGE_MS } from './lib/planner.mjs'
import { gitChanges, readAlmHistory } from './lib/journal.mjs'
import { runPack } from './lib/alm-runner.mjs'
import { openContext, defaultProjectId, writeLoopState } from './lib/context.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO = resolve(HERE, '..', '..')
const DAY = 24 * 3600 * 1000

export function parseArgs (argv) {
  const opts = { command: null, packs: [], json: false, sandbox: false, db: null, days: 14, maxAgeHours: 24, intervalSec: 30, cycles: Infinity, all: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') opts.json = true
    else if (a === '--sandbox') opts.sandbox = true
    else if (a === '--all') opts.all = true
    else if (a === '--db') opts.db = argv[++i] || null
    else if (a === '--pack') opts.packs.push(argv[++i])
    else if (a === '--packs') opts.packs.push(...String(argv[++i] || '').split(',').filter(Boolean))
    else if (a === '--days') opts.days = Number(argv[++i])
    else if (a === '--max-age-hours') opts.maxAgeHours = Number(argv[++i])
    else if (a === '--interval') opts.intervalSec = Number(argv[++i])
    else if (a === '--cycles') opts.cycles = Number(argv[++i])
    else if (a === '--help' || a === '-h') opts.command = 'help'
    else if (!a.startsWith('-') && opts.command === null) opts.command = a
    else throw new Error('unknown argument: ' + a)
  }
  if (opts.command === null) opts.command = 'help'
  if (!Number.isFinite(opts.days) || opts.days < 0 || opts.days > 365) throw new Error('--days must be 0..365')
  if (!Number.isFinite(opts.maxAgeHours) || opts.maxAgeHours < 0.1) throw new Error('--max-age-hours must be positive')
  if (!Number.isFinite(opts.intervalSec) || opts.intervalSec < 1) throw new Error('--interval must be at least 1 second')
  if (!(opts.cycles === Infinity || (Number.isInteger(opts.cycles) && opts.cycles > 0))) throw new Error('--cycles must be a positive integer')
  return opts
}

function usage () {
  return [
    'Recette continue — commandes :',
    '  propose [--json] [--days 14] [--db <id>]      classe les packs et explique pourquoi les lancer',
    '  run --pack <id> [--pack <id> ...]             exécute les packs demandés dans ALM',
    '  auto                                           lance le premier pack dû selon le planificateur',
    '  loop [--interval 30] [--cycles N]              boucle continue : détecte, exécute, attend, recommence',
    '  --sandbox : base ALM jetable (aucune donnée réelle touchée) · --json : sortie machine',
  ].join('\n')
}

const commitOf = (repo) => execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()

function rankedFor ({ repo, db, packs, now, days, maxAgeMs, lang = 'fr' }) {
  const changes = gitChanges(repo, { sinceMs: now - days * DAY, now })
  const history = readAlmHistory(db, packs)
  return { changes, history, ranked: rankPacks({ packs, changes, fixedBugs: history.fixedBugs, openBugs: history.openBugs, lastPlayed: history.lastPlayed, playCount: history.playCount, now, maxAgeMs, lang }) }
}

function printProposals (rows, stream = console.log) {
  for (const p of rows) {
    stream(String(p.rank) + '. ' + p.title + ' — priorité ' + p.lane + ', ' + p.caseCount + ' cas, score ' + p.score + (p.due ? ' · à faire' : ''))
    stream('   Pourquoi : ' + p.whyNow + (p.lastPlayedAt ? ' · dernier run ' + p.lastPlayedAt.slice(0, 16).replace('T', ' ') : ''))
    if (p.commits.length > 0) stream('   Changements : ' + p.commits.map((c) => c.sha + ' ' + c.subject).join(' ; '))
  }
}

function printRunEnd (r, stream = console.log) {
  const c = r.progress
  stream('  ' + r.runId + ' → ' + r.runStatus + ' · ' + c.passed + ' passés, ' + c.failed + ' échoués, ' + c.blocked + ' bloqués, ' + c.not_run + ' restants' + (r.bugs?.found ? ' · ' + r.bugs.found + ' bug(s)' : ''))
}

async function runSelection ({ selected, ctx, repo, opts, stream, projectId, commit, environment = 'local-isolated' }) {
  let failed = 0
  for (const pack of selected) {
    if (!opts.json) stream('\n▶ ' + labelOf(pack.title, 'fr') + ' · ' + commit.slice(0, 7))
    const onEvent = opts.json ? () => {} : (e) => {
      if (e.type === 'case-start') stream('  … ' + e.ref + ' ' + e.title)
      else if (e.type === 'case-end') stream((e.verdict === 'passed' ? '  ✓ ' : e.verdict === 'failed' ? '  ✗ ' : '  ! ') + e.ref + ' ' + e.verdict + (e.verdict === 'passed' ? '' : ' — ' + e.note))
    }
    const r = await runPack({ db: ctx.db, dbId: ctx.dbId, root: ctx.root, repo, pack, commit, environment, projectId, recetteDir: ctx.recetteDir, onEvent, guard: opts.guard })
    if (r.results.some((x) => x.verdict !== 'passed')) failed += 1
    if (!opts.json) printRunEnd(r, stream)
    else stream(JSON.stringify({ ok: r.results.every((x) => x.verdict === 'passed'), packId: pack.id, commit, ...r }))
  }
  return failed
}

async function sleep (ms, stopped) {
  const end = Date.now() + ms
  while (!stopped() && Date.now() < end) await new Promise((r) => setTimeout(r, Math.min(250, Math.max(1, end - Date.now()))))
}

async function acquireLoopLock (recetteDir) {
  mkdirSync(recetteDir, { recursive: true, mode: 0o700 })
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(join(recetteDir, 'loop-lock.sqlite'))
  db.exec('PRAGMA busy_timeout = 0')
  try { db.exec('BEGIN IMMEDIATE') } catch (e) { try { db.close() } catch { /* closed */ } throw new Error('une boucle de recette tourne déjà (verrou ' + join(recetteDir, 'loop-lock.sqlite') + ')') }
  return db
}

export async function main (argv = process.argv.slice(2), io = { out: console.log, err: console.error }) {
  const opts = parseArgs(argv)
  const stream = opts.json ? (line) => io.out(line) : io.out
  if (opts.command === 'help') { io.out(usage()); return 0 }
  const repo = io.repo || REPO
  const packs = loadPacks(repo)
  const byId = new Map(packs.map((p) => [p.id, p]))
  if (opts.command === 'run') {
    if (opts.packs.length === 0) { io.err('run: donne au moins un --pack <id> (connus : ' + packs.map((p) => p.id).join(', ') + ')'); return 2 }
    const unknown = [...new Set(opts.packs)].filter((id) => !byId.has(id))
    if (unknown.length > 0) { io.err('run: pack inconnu ' + unknown.join(', ') + ' (connus : ' + packs.map((p) => p.id).join(', ') + ')'); return 2 }
  }
  if (!['propose', 'run', 'auto', 'loop'].includes(opts.command)) { io.err('commande inconnue : ' + opts.command + '\n' + usage()); return 2 }
  let ctx = null
  let lock = null
  try {
    ctx = openContext({ sandbox: opts.sandbox, dbId: opts.db })
    const now = Date.now()
    const maxAgeMs = opts.maxAgeHours * 3600 * 1000
    const commit = commitOf(repo)
    const projectId = defaultProjectId(ctx.db)
    if (opts.command === 'propose') {
      const { ranked } = rankedFor({ repo, db: ctx.db, packs, now, days: opts.days, maxAgeMs })
      const rows = proposals(ranked, opts.all ? ranked.length : 4)
      if (opts.json) io.out(JSON.stringify({ ok: true, db: ctx.dbId, now: new Date(now).toISOString(), proposals: rows }))
      else printProposals(rows, io.out)
      return 0
    }
    if (opts.command === 'run') {
      const selected = [...new Set(opts.packs)].map((id) => byId.get(id))
      const failed = await runSelection({ selected, ctx, repo, opts, stream, projectId, commit })
      return failed > 0 ? 1 : 0
    }
    if (opts.command === 'auto') {
      if (io.guard) {
        lock = await acquireLoopLock(ctx.recetteDir)
        opts.guard = io.guard
      }
      const { ranked } = rankedFor({ repo, db: ctx.db, packs, now, days: opts.days, maxAgeMs })
      const pick = nextDue(ranked)
      if (pick === null) {
        if (opts.json) io.out(JSON.stringify({ ok: true, due: null, db: ctx.dbId, message: 'Aucun pack dû pour le moment.' }))
        else io.out('Aucun pack dû pour le moment. Les propositions restent disponibles avec `propose`.')
        return 0
      }
      const failed = await runSelection({ packs, selected: [byId.get(pick.packId)], ctx, repo, opts, stream, projectId, commit })
      return failed > 0 ? 1 : 0
    }
    // loop
    lock = await acquireLoopLock(ctx.recetteDir)
    let stopped = false
    const stop = () => { stopped = true }
    process.once('SIGINT', stop); process.once('SIGTERM', stop)
    const intervalMs = opts.intervalSec * 1000
    let cycles = 0
    const base = { packId: null, intervalMs, pid: process.pid, sandbox: ctx.sandbox === true, nextAt: null, lastRunId: null }
    writeLoopState(ctx.root, { ...base, state: 'sleeping', nextAt: now + intervalMs })
    try {
      while (!stopped && cycles < opts.cycles) {
        cycles += 1
        const t0 = Date.now()
        const { ranked } = rankedFor({ repo, db: ctx.db, packs, now: t0, days: opts.days, maxAgeMs })
        const pick = nextDue(ranked)
        if (pick === null) {
          const nextAt = t0 + intervalMs
          writeLoopState(ctx.root, { ...base, state: 'sleeping', nextAt })
          if (!opts.json) io.out(new Date(t0).toISOString().slice(11, 19) + ' · rien à faire, prochaine vérification à ' + new Date(nextAt).toISOString().slice(11, 19))
        } else {
          writeLoopState(ctx.root, { ...base, state: 'running', packId: pick.packId, nextAt: null })
          if (!opts.json) { io.out(new Date(t0).toISOString().slice(11, 19) + ' · lance ' + pick.title + ' — ' + pick.whyNow); printProposals([{ ...pick, rank: 1 }], io.out) }
          const failed = await runSelection({ selected: [byId.get(pick.packId)], ctx, repo, opts, stream, projectId, commit })
          // remember the run on the next state write below (runSelection already wrote results to ALM)
          if (!opts.json && failed > 0) io.out('  (échec enregistré en bug ALM ; la boucle continue)')
          const nextAt = Date.now() + intervalMs
          // find the run id just created for the pack's latest run for the heartbeat
          let lastRunId = null
          try {
            const planRow = ctx.db.list('test_plan').find((p) => typeof p.values.notes === 'string' && p.values.notes.split(/\r?\n/).some((l) => l.trim() === 'recette-pack:' + pick.packId))
            const runs = planRow ? ctx.db.list('test_run').filter((r) => Array.isArray(r.values.plans) && r.values.plans.includes(planRow.id)).sort((a, b) => String(b.created?.at || '').localeCompare(String(a.created?.at || ''))) : []
            lastRunId = runs[0]?.id || null
          } catch { /* heartbeat only */ }
          writeLoopState(ctx.root, { ...base, state: 'sleeping', packId: pick.packId, lastRunId, nextAt })
        }
        if (cycles < opts.cycles && !stopped) await sleep(intervalMs, () => stopped)
      }
    } finally {
      writeLoopState(ctx.root, { ...base, state: 'idle', nextAt: null })
      process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop)
      if (opts.json) io.out(JSON.stringify({ ok: true, loop: 'stopped', cycles, db: ctx.dbId, sandbox: ctx.sandbox === true }))
    }
    return 0
  } catch (e) {
    io.err('recette: ' + String((e && e.message) || e))
    return 1
  } finally {
    if (lock !== null) { try { lock.exec('ROLLBACK') } catch { /* no transaction */ } try { lock.close() } catch { /* closed */ } }
    if (ctx !== null) ctx.cleanup()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code }).catch((e) => { console.error('recette: ' + String((e && e.stack) || e)); process.exitCode = 1 })
}
