#!/usr/bin/env node
// The leaderboard formats AI Routing reads, from hand-written fragments (no network): the AA model objects of late November 2026,
// the AA text-to-image arena, and the daily refresh schedule.
//
//   node packages/kybernos-models/test-scores-aa.mjs
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'kbm-aa-'))
const { kbScoreAaObjects, kbScoreAaFromHtml, kbScoreImageFromHtml, kbScoresSchedule } = await import('./index.js')

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok) pass += 1; else fail += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 300)))
}
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const model = (n, short, suffix, scores, extra = {}) => JSON.stringify({ id: U(n), release: { slug: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' }, name: 'Claude Sonnet 5.5 ' + suffix, shortName: short, suffix, intelligenceIndex: 60 + n, outputSpeed: 80, scores, ...extra })
const blob = '[' + model(1, 'Claude Sonnet 5.5 (max)', 'Max', { 'harvey-lab-aa': 0.31, 'gpqa-diamond': 0.82, 'terminalbench-4-0': 0.4 }) + ',' + model(2, 'Claude Sonnet 5.5', 'Default', { 'gpqa-diamond': 0.79 }) + ']'

// The page carries its data as Next.js flight chunks: `self.__next_f.push([1,"<json string>"])`.
const asPage = (payload) => '<script>self.__next_f.push([1,' + JSON.stringify(payload) + '])</script>'
const objs = kbScoreAaObjects(blob)
check('each variant of a release is read with its own slug', objs.length === 2 && objs[0].slug !== objs[1].slug, objs.map((o) => o.slug))
check('the release slug is kept beside it (what the routing matches on)', objs.every((o) => o.release === 'claude-sonnet-5-5'))
check('the whole evaluation map is kept (legal, coding… for AI Routing)', objs[0].evals['harvey-lab-aa'] === 0.31)
check('the old flat keys are filled from it, so the model sheet keeps its lines', objs[0].gpqa === 0.82 && objs[0].terminalBench40 === 0.4)
check('the speed keeps its old name', objs[0].medianOutputTokensPerSecond === 80)
check('a broken object is skipped, not thrown on', kbScoreAaObjects('{"id":"' + U(9) + '","release":{"slug":') .length === 0)
const page = kbScoreAaFromHtml(asPage(blob))
check('the page reader takes the new format', page !== null && Object.keys(page).length === 2 && Object.values(page).some((o) => o.evals && o.evals['harvey-lab-aa'] === 0.31), page && Object.keys(page))
check('a page with no model at all reads as nothing (null), not as an empty ranking', kbScoreAaFromHtml('<html>nothing</html>') === null)

const img = kbScoreImageFromHtml(asPage('[{"id":"' + U(3) + '","slug":"muse-image-1-0","name":"Muse Image 1.0","url":"/x","elo":1210},{"id":"' + U(4) + '","slug":"muse-image-1-0","name":"Muse Image 1.0","url":"/y","elo":900},{"id":"' + U(5) + '","slug":"pixel","name":"Pixel","url":"","elo":1100}]'))
check('image arena: one Elo per model, the first table wins', img !== null && Object.keys(img).length === 2 && Object.values(img).find((x) => x.name === 'Muse Image 1.0').elo === 1210, img)

// The schedule: a snapshot under a day old is left alone; an older one (or none) is refreshed; KB_SCORES_AUTO=0 turns it off.
{
  const timers = []
  const realT = globalThis.setTimeout
  const realI = globalThis.setInterval
  const waits = []
  globalThis.setTimeout = (fn, ms) => { timers.push(fn); waits.push(ms); return { unref () {} } }
  globalThis.setInterval = (fn) => { timers.push(fn); return { unref () {} } }
  let refreshed = 0
  const now = 10 * 86400000
  const stopFresh = kbScoresSchedule({ refresh: async () => { refreshed += 1 }, read: () => ({ at: now - 3600000 }), now: () => now })
  for (const t of timers.splice(0)) t()
  await new Promise((r) => realT(r, 5))
  check('a snapshot an hour old is not refreshed', refreshed === 0)
  const stopOld = kbScoresSchedule({ refresh: async () => { refreshed += 1 }, read: () => ({ at: now - 25 * 3600000 }), now: () => now })
  timers.splice(0)[0]()
  await new Promise((r) => realT(r, 5))
  check('a snapshot over a day old is refreshed', refreshed === 1)
  const stopNone = kbScoresSchedule({ refresh: async () => { refreshed += 1 }, read: () => null, now: () => now })
  timers.splice(0)[0]()
  await new Promise((r) => realT(r, 5))
  check('no snapshot yet: refreshed', refreshed === 2)
  check('the first look: 10 minutes after the start, 20 seconds when there is nothing to rank with', waits.join() === '600000,600000,20000', waits)
  process.env.KB_SCORES_AUTO = '0'
  kbScoresSchedule({ refresh: async () => { refreshed += 1 }, read: () => null, now: () => now })
  check('KB_SCORES_AUTO=0: no timer at all', timers.length === 0)
  delete process.env.KB_SCORES_AUTO
  globalThis.setTimeout = realT
  globalThis.setInterval = realI
  stopFresh(); stopOld(); stopNone()
}

console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
