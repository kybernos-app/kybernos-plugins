// Private, per-account database. Open only where metering is supported; never
// import SQLite from the plugin bootstrap. All inputs are server-side facts.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, openSync, closeSync, chmodSync } from 'node:fs'
import { dirname } from 'node:path'
import { budgetPreflight, validBudget } from './automation-budget.mjs'

const id = value => typeof value === 'string' && /^[a-zA-Z0-9._:-]{1,160}$/.test(value)
const stop = reason => ({ action: 'stop', reason })
const scopes = ['globalPlan', 'agentMonthly', 'cloudMonthly']
const integer = n => Number.isSafeInteger(n) && n >= 0

// One effect key must survive retries and restarts. A lost acknowledgement
// leaves its full reservation charged. Only a verified receipt can reduce it.
export function openReservations(file) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  closeSync(openSync(file, 'a', 0o600))
  chmodSync(file, 0o600)
  const db = new DatabaseSync(file)
  try {
    db.exec(`PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS effects (
        task TEXT NOT NULL, effect TEXT NOT NULL, run TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('held','settled')),
        PRIMARY KEY(task,effect)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS charges (
        task TEXT NOT NULL, effect TEXT NOT NULL, scope TEXT NOT NULL,
        bucket TEXT NOT NULL, unit TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0),
        PRIMARY KEY(task,effect,scope), FOREIGN KEY(task,effect) REFERENCES effects(task,effect)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS charge_bucket ON charges(scope,bucket);`)
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      db.exec(`BEGIN IMMEDIATE;
        UPDATE charges SET scope = unit || ':' || scope WHERE scope IN ('run','day') AND unit != 'model_calls';
        PRAGMA user_version = 1;
        COMMIT;`)
    }
  } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); db.close(); throw e }
  const atomic = fn => {
    try {
      db.exec('BEGIN IMMEDIATE')
      const decision = fn()
      db.exec(decision.action === 'allow' || decision.action === 'settled' ? 'COMMIT' : 'ROLLBACK')
      return decision
    } catch (e) {
      try { db.exec('ROLLBACK') } catch { /* transaction never started */ }
      return stop('storage_unavailable')
    }
  }
  const total = db.prepare('SELECT COALESCE(SUM(amount),0) AS spent, MIN(unit) AS lo, MAX(unit) AS hi FROM charges WHERE scope=? AND bucket=?')
  const insert = db.prepare('INSERT INTO charges VALUES(?,?,?,?,?,?)')
  const lookup = db.prepare('SELECT state, run FROM effects WHERE task=? AND effect=?')
  // Shared bucket IDs identify the owner AND accounting period. Limits are
  // ceilings net of unrelated spend, never headroom already debited here.
  const prepare = (input, rows) => {
    const { task, run, effect, day, caps, estimate, metered, shared } = input ?? {}
    if (![task, run, effect].every(id) || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day || !validBudget(caps)) return stop('invalid_request')
    if (!shared || Object.keys(shared).some(k => !scopes.includes(k))) return stop('invalid_scope')
    const used = { unit: caps.unit }, remaining = {}
    for (const scope of ['run', 'day', ...scopes]) {
      const local = scope === 'run' || scope === 'day'
      const entry = local ? { bucket: JSON.stringify([task, scope === 'run' ? run : day]), unit: caps.unit, estimate: estimate?.value } : shared[scope]
      if (!local && entry === 'not_applicable') { remaining[scope] = entry; continue }
      if (!local && (!entry || !id(entry.bucket) || !integer(entry.limit))) return stop('unmetered')
      const { bucket, unit } = entry
      // Preserve the original count buckets. Currency has its own namespaces,
      // so toggling a second limit cannot reset or poison existing usage.
      const slot = local && unit !== 'model_calls' ? unit + ':' + scope : scope
      const { spent, lo, hi } = total.get(slot, bucket)
      if (!integer(spent) || (lo !== null && (lo !== unit || hi !== unit))) return stop('inconsistent_usage')
      if (local) used[scope] = spent
      else remaining[scope] = { unit, value: entry.limit - spent, estimate: entry.estimate }
      rows.push([task, effect, slot, bucket, unit, entry.estimate])
    }
    return budgetPreflight({ caps, estimate, metered, remaining, used })
  }
  const reserve = input => atomic(() => {
    const { task, effect, run, money } = input ?? {}
    if (![task, run, effect].every(id)) return stop('invalid_request')
    if (lookup.get(task, effect)) return stop('already_reserved')
    const rows = []
    const decision = prepare(input, rows)
    if (decision.action !== 'allow') return decision
    if (money !== undefined) {
      if (input.caps.unit !== 'model_calls' || money?.caps?.unit !== 'usd_micros') return stop('invalid_caps')
      const priced = prepare({ ...input, caps: money.caps, estimate: money.estimate,
        shared: Object.fromEntries(scopes.map(key => [key, 'not_applicable'])) }, rows)
      if (priced.action !== 'allow') return { ...priced, unit: 'usd_micros' }
    }
    db.prepare("INSERT INTO effects VALUES(?,?,?,'held')").run(task, effect, run)
    for (const row of rows) insert.run(...row)
    return decision
  })
  const settle = input => atomic(() => {
    const { task, effect, run, actual } = input ?? {}
    if (![task, effect, run].every(id)) return stop('invalid_request')
    const record = lookup.get(task, effect)
    if (!record || record.run !== run) return stop('missing_reservation')
    if (record.state !== 'held') return stop('already_settled')
    const rows = db.prepare('SELECT scope,unit,amount FROM charges WHERE task=? AND effect=?').all(task, effect)
    if (!rows.length || !actual || rows.some(r => !Object.hasOwn(actual, r.unit) || !integer(actual[r.unit]) || actual[r.unit] > r.amount)) return stop('invalid_receipt')
    const update = db.prepare('UPDATE charges SET amount=? WHERE task=? AND effect=? AND scope=?')
    for (const row of rows) update.run(actual[row.unit], task, effect, row.scope)
    db.prepare("UPDATE effects SET state='settled' WHERE task=? AND effect=?").run(task, effect)
    return { action: 'settled' }
  })
  return { reserve, settle, close: () => db.close() }
}
