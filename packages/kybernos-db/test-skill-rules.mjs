// kybernos-db: the business rules about skills. A skill is a file that kybernos-skills reads: the two meet through what `rules.skills` answers and the list it is given.
//
//   node packages/kybernos-db/test-skill-rules.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { checkSpec, missingOf, readRule, sayRule } from './core/business-rules.mjs'
import { readAnswer, rulePrompt } from './core/rule-model.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { makeRules } from './modules/rules.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-skill-rules-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const DAY = 86400000
let n = 0
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const examples = () => {
  const src = readFileSync(new URL('./screens/rules.js', import.meta.url), 'utf8')
  const at = src.indexOf('const REX = {')
  return new Function('const rkt = (fr, en) => [fr, en]; ' + src.slice(at, src.indexOf('\n};', at) + 3) + ' return REX')().skills.map(([x]) => x)
}

function world ({ rows = [], lang = 'fr' } = {}) {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang })
  const clock = { shift: 0 }
  const rules = makeRules({ service, paths, file: join(home, 'rules.json'), crm: () => null, skills: () => ({ rows: () => rows }), now: () => Date.now() + clock.shift })
  const act = (op, more = {}) => rules.act({ op, app: 'skills', lang, ...more }, { name: 'Nora' })
  return { db: b.db, rules, act, clock, rows, write (text) { const { card } = good(act('read', { text })); assert.deepEqual(card.missing, [], text); return good(act('create', { card, active: true })).rule } }
}
const fact = (more) => ({ name: 'seo', origin: 'public', github: true, ...more })

test('the examples of the page are read whole, in both languages, and mean the same thing', () => {
  const all = examples()
  assert.equal(all.length, 3)
  for (const [fr, en] of all) {
    const [a, b] = [fr, en].map((q) => readRule(q, { app: 'skills' }))
    for (const [r, q] of [[a, fr], [b, en]]) { assert.deepEqual(missingOf(r), [], q); assert.deepEqual(r.unread, [], q); assert.notEqual(checkSpec(r.spec), null, q) }
    assert.deepEqual({ ...a.spec, act: '' }, { ...b.spec, act: '' }, fr)
  }
  const cases = [['Empêcher Kaby d’installer un skill qui peut lancer des commandes', 'agents', ['install', 'runs']], ['Block a skill with fewer than 1,000 installs', 'all', ['installs']], ['Quand un skill est installé depuis GitHub, me prévenir', 'all', ['install', 'github']]]
  for (const [q, who, conds] of cases) { const r = readRule(q, { app: 'skills' }); assert.deepEqual([r.spec.who, r.spec.conds.map((c) => c.f ?? c.k), r.unread], [who, conds, []], q) }
  assert.equal(sayRule(readRule(cases[0][0], { app: 'skills' }).spec, 'fr'), 'Quand un skill est installé et qu’il peut lancer des commandes, empêcher l’installation (Kaby et les agents).')
})

test('the model reads the same form, with the subject of the skills only', () => {
  const words = { skill: { origin: [{ key: 'team', label: 'Équipe' }] } }
  const p = rulePrompt('x', { app: 'skills', words })
  assert.ok(p.includes('on "skill"') && p.includes('a number of installs') && !p.includes('on "product"'))
  const q = 'Empêcher un skill avec moins de 500 installations'
  assert.equal(readAnswer(JSON.stringify({ on: 'skill', ev: 'save', conds: [{ k: 'installs', op: '<', v: 500 }], eff: 'block', who: 'all' }), q, { app: 'skills', words }).spec.conds[0].v, 500)
})

test('the rules come with the page, in a base that has no other app with rules', () => {
  const w = world()
  assert.equal(w.rules.ensure(), null, 'nothing is put in on its own')
  assert.equal(w.act('list').error, 'no_rules')
  assert.deepEqual(good(w.act('open')).rules, [])
  assert.equal(w.rules.skills.needs(), null, 'no rule: nothing is fetched before an install')
  assert.equal(w.rules.skills.check(fact({ audit: 'fail' }), 'you'), null)
})

test('a rule stops an install, for whom it says, and is noted', () => {
  const w = world(); good(w.act('open'))
  const all = w.write('Empêcher d’installer un skill dont un contrôle de sécurité a échoué')
  assert.deepEqual(w.rules.skills.needs(), ['audit'])
  assert.equal(w.rules.skills.check(fact({ audit: 'fail' }), 'you').id, all.id)
  assert.equal(w.rules.skills.check(fact({ audit: 'fail' }), 'you', { look: true }).id, all.id, 'reading a repository shows the rule, and counts nothing (the count is below)')
  assert.equal(w.rules.skills.check(fact({ audit: 'warn' }), 'you'), null)
  w.write('Empêcher Kaby d’installer un skill qui peut lancer des commandes')
  assert.deepEqual(w.rules.skills.needs().sort(), ['audit', 'runs'])
  assert.equal(w.rules.skills.check(fact({ runs: true, audit: 'pass' }), 'you'), null)
  assert.match(w.rules.skills.check(fact({ runs: true, audit: 'pass' }), 'kaby').phrase, /commandes/)
  assert.deepEqual(w.act('list').runs.map((r) => [r.title, r.outcome]), [['seo', 'blocked'], ['seo', 'blocked']])
  good(w.act('pause', { id: all.id }))
  assert.equal(w.rules.skills.check(fact({ audit: 'fail' }), 'you'), null)
})

test('the trial shows the skills that are there; approval is already asked of Kaby', () => {
  const rows = [{ name: 'a', title: 'A', active: true, origin: 'public', github: true, runs: true, since: Date.now() - 90 * DAY }, { name: 'b', title: 'B', active: false, origin: 'mine', github: false, runs: false, since: Date.now() - 90 * DAY }]
  const w = world({ rows }); good(w.act('open'))
  const t = (text) => good(w.act('read', { text })).card
  assert.deepEqual([t('Empêcher d’installer un skill qui peut lancer des commandes').trial].map((x) => [x.past, x.n, x.of, x.records[0].title])[0], [false, 1, 2, 'A'])
  assert.equal(t('Si un skill n’a pas servi depuis 60 jours, me prévenir').trial.n, 1, 'a skill that is off is not unused')
  assert.deepEqual(t('Si Kaby installe un skill depuis GitHub, demander mon accord').missing, ['ask'])
})

test('something is left to do once it is installed, or once it has not been used', () => {
  const rows = [{ name: 'old', title: 'Old', active: true, origin: 'mine', since: Date.now() - 59 * DAY }]
  const w = world({ rows }); good(w.act('open')); w.rules.tick()
  w.write('Quand un skill est installé depuis GitHub, me prévenir'); w.write('Si un skill n’a pas servi depuis 60 jours, me prévenir')
  assert.equal(w.rules.skills.saved(fact({ github: false }), 'you'), 0)
  assert.equal(w.rules.skills.saved(fact(), 'you'), 1)
  assert.equal(w.rules.skills.saved(fact(), 'you'), 0, 'once per skill')
  w.clock.shift = 3 * DAY; w.rules.tick()
  assert.deepEqual(w.act('list').runs.map((r) => [r.title, r.outcome]).sort(), [['Old', 'todo'], ['seo', 'todo']])
})
