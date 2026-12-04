// Kaby's weekly review (self-review.mjs + the two host tools of index.js): the confidence is computed from the files, only
// lessons apply on their own, at 80 % or more, within a quota, and the rest are proposals. Real files in a temp folder.
//   node packages/kybernos-memory/test-self-review.mjs
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'kybernos-review-test-'))
const kybers = join(root, 'kybers')
const quality = join(root, 'quality')
mkdirSync(kybers, { recursive: true })
mkdirSync(quality, { recursive: true })
process.env.KYBERNOS_MEMORY_KYBERS = kybers
process.env.KYBERNOS_MEMORY_SETTINGS = join(root, 'kybernos-memory.json')

let fails = 0
let total = 0
const ok = (name, cond, detail) => { total++; if (cond) console.log('  ✓ ' + name); else { fails++; console.log('  ✗ ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 300) : '')) } }

const R = await import('./self-review.mjs')
const mod = await import('./index.js')
mod.reviewPaths.dir = () => quality
const mkKyber = (id) => mkdirSync(join(kybers, id, 'memory'), { recursive: true })
const lessons = (id) => { try { return readFileSync(join(kybers, id, 'memory', 'lessons.jsonl'), 'utf8').split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l)) } catch (e) { return [] } }
const now = Date.now()
const down = (s, m, ago = 1) => ({ at: now - ago * 3600000, sessionId: 'session-' + s, messageId: 'm' + m, vote: -1, excerpt: 'answer ' + m })
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n'

try {
  console.log('the incidents')
  {
    const { incidents, praised } = R.collectIncidents({
      feedback: [down('a', 1), down('b', 2), { ...down('c', 3), vote: 1 }, { ...down('d', 4, 2) }, { ...down('d', 4, 1), vote: 1 }],
      ratings: [{ at: now, sessionId: 'session-e', messageId: 'm5', note: 2, issue: 'verbose', comment: 'trop long' }, { at: now, sessionId: 'session-f', messageId: 'm6', note: 4 }],
    })
    ok('a thumb down and a rating of 2 or less are incidents; a thumb up and a 4 are not', incidents.map((i) => i.id).sort().join() === ['session-a/m1', 'session-b/m2', 'session-e/m5'].join())
    ok('the last word on a message wins: a thumb down changed to a thumb up is praise, not an incident', praised.has('session-d/m4') && !incidents.some((i) => i.id === 'session-d/m4'))
    ok('a rating keeps its note, issue and comment', incidents.find((i) => i.id === 'session-e/m5').comment === 'trop long' && incidents.find((i) => i.id === 'session-e/m5').note === 2)
    ok('older than the window, or already explained, is left out', R.collectIncidents({ feedback: [down('a', 1, 24 * 90), down('b', 2)], since: now - R.WINDOW_DAYS * 86400000, exclude: new Set(['session-b/m2']) }).incidents.length === 0)
    ok('a broken line never breaks the read', R.parseJsonl('{"a":1}\nnot json\n\n{"b":2}').length === 2)
  }

  console.log('the confidence is computed, never declared')
  {
    const seen = R.collectIncidents({ feedback: [down('a', 1), down('a', 2), down('b', 3), down('c', 4), down('d', 5), { ...down('e', 6), vote: 1 }] })
    const c = (o) => R.confidenceOf({ incidents: [], replay: 'passed', ...o }, seen)
    ok('two incidents of ONE chat count as one chat: below 3 chats it never reaches 80 %', c({ incidents: ['session-a/m1', 'session-a/m2', 'session-b/m3'] }).confidence < 0.8 && c({ incidents: ['session-a/m1', 'session-a/m2', 'session-b/m3'] }).reason === 'too-few-chats')
    ok('3 distinct chats, no counter-example, replay passed: 80 %', c({ incidents: ['session-a/m1', 'session-b/m3', 'session-c/m4'] }).confidence === 0.8)
    ok('the same without a replay stays at 60 %, under the bar', c({ incidents: ['session-a/m1', 'session-b/m3', 'session-c/m4'], replay: 'not-run' }).confidence === 0.6)
    ok('a failed replay caps it at 50 %', c({ incidents: ['session-a/m1', 'session-b/m3', 'session-c/m4', 'session-d/m5'], replay: 'failed' }).confidence === 0.5)
    ok('a counter-example brings it to 0', c({ incidents: ['session-a/m1', 'session-b/m3', 'session-c/m4'], counterExamples: ['session-e/m6'] }).confidence === 0)
    ok('an incident the files do not hold brings it to 0 (no invented evidence)', c({ incidents: ['session-a/m1', 'session-b/m3', 'session-z/m9'] }).reason === 'unknown-incident')
    ok('a declared confidence of 1 changes nothing', c({ incidents: ['session-a/m1', 'session-b/m3'], confidence: 1 }).confidence < 0.8)
  }

  console.log('the decision and the quota')
  {
    const seen = R.collectIncidents({ feedback: [1, 2, 3, 4, 5, 6].map((i) => down(String(i), i)) })
    const three = ['session-1/m1', 'session-2/m2', 'session-3/m3']
    const good = (t, k = 'default') => ({ text: t, kyber: k, incidents: three, replay: 'passed' })
    const team = { default: { count: 0, fromReview: 0 }, full: { count: 40, fromReview: 0 }, busy: { count: 5, fromReview: 10 } }
    const d = R.decide([good('A'), good('B'), good('C'), good('D')], seen, (k) => team[k] ?? null, { nearCount: 40 })
    ok('at most 3 lessons apply in one run; the 4th is proposed', d.filter((x) => x.action === 'apply').length === 3 && d.filter((x) => x.why === 'run-quota').length === 1)
    ok('a nearly full team only gets proposals (the review never evicts the person\'s lessons)', R.decide([good('A', 'full')], seen, (k) => team[k] ?? null, { nearCount: 40 })[0].why === 'team-nearly-full')
    ok('a team that already holds 10 review lessons only gets proposals', R.decide([good('A', 'busy')], seen, (k) => team[k] ?? null, { nearCount: 40 })[0].why === 'team-quota')
    ok('an unknown team only gets a proposal', R.decide([good('A', 'nope')], seen, (k) => team[k] ?? null, { nearCount: 40 })[0].why === 'unknown-team')
  }

  console.log('the host tools, on real files')
  {
    mkKyber('default')
    ok('nothing to review today: collect says so', (() => { const r = mod.selfReviewCollect(); return r.ok === true && r.incidents.length === 0 && /Nothing to review/.test(r.note) })())
    writeFileSync(join(quality, 'feedback.jsonl'), jsonl([down('a', 1), down('b', 2), down('c', 3), down('d', 4)]))
    writeFileSync(join(quality, 'rating.jsonl'), jsonl([{ at: now, sessionId: 'session-e', messageId: 'm5', note: 1, issue: 'wrong' }]))
    const col = mod.selfReviewCollect()
    ok('collect lists the incidents and the chats', col.ok === true && col.incidents.length === 5 && col.chats === 5 && col.teams.includes('default'))
    const r = mod.selfReviewApply([
      { text: 'Answer in five lines at most unless asked for detail.', incidents: ['session-a/m1', 'session-b/m2', 'session-c/m3'], replay: 'passed' },
      { text: 'Check the date before quoting a price.', incidents: ['session-d/m4', 'session-e/m5'], replay: 'passed' },
    ], now)
    const ls = lessons('default')
    ok('the lesson at 80 % is written, marked as coming from the review', r.applied === 1 && ls.length === 1 && ls[0].from === 'self-review' && ls[0].tags.includes('self-review'))
    ok('the lesson under 80 % is only a proposal, kept in review.json', r.proposed === 1 && JSON.parse(readFileSync(join(quality, 'review.json'), 'utf8')).proposals.some((p) => /Check the date/.test(p.text)))
    ok('the incidents the applied lesson explains are not shown to the next review', mod.selfReviewCollect().incidents.map((i) => i.id).sort().join() === 'session-d/m4,session-e/m5')
    writeFileSync(process.env.KYBERNOS_MEMORY_SETTINGS, JSON.stringify({ lessons: false }))
    ok('with lessons switched off, the review writes nothing', mod.selfReviewApply([{ text: 'x', incidents: [], replay: 'passed' }], now).error === 'lecons_desactivees' && lessons('default').length === 1)
  }

} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log('\n' + (total - fails) + '/' + total + ' passed')
process.exit(fails === 0 ? 0 : 1)
