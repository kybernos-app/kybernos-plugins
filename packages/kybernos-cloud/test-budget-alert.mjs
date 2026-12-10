#!/usr/bin/env node
// What is left of a person's own budgets (client.js, <budget-words>): the alert above the message box, the account menu's line, and how
// both are wired. The budgets are the server's answers as the host reduces them (subscription.mjs); the page is seen on a sandbox.
//
//   node packages/kybernos-cloud/test-budget-alert.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { offersDocument } from './lib-offers-test.mjs'
import { offersView } from './pay.mjs'
import { budgetsView } from './subscription.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')
const between = (from, to) => {
  const a = source.indexOf(from)
  const b = source.indexOf(to, a)
  assert.ok(a >= 0 && b > a, 'block not found: ' + from)
  return source.slice(a, b)
}
let passed = 0
const test = (name, run) => { run(); passed += 1; console.log('  ✓ ' + name) }

const words = between('// <budget-words>', '// </budget-words>')
const money = between('// <share-said>', '// </share-said>') + between('// <subscription-words>', '// </subscription-words>') + between('// <pay-words>', '// </pay-words>')
const lib = new Function(money + words + '\nreturn { budgetAlert, budgetLine, budgetView }')()

const NOW = Date.parse('2026-11-30T12:00:00.000Z')
const month = (limit, spent) => ({ limit_usd: limit, spent_usd: spent })
const pot = (state, more = {}) => ({ state, returns_at: null, topup_helps: false, month: month('13.00', '4.20'), ...more })
/** A subscriber's budgets; `models`: the AI pot. */
const paid = (models = pot('ok'), more = {}) => budgetsView({ billed: true, pots: { models, cloud: pot('ok'), connectors: pot('ok') }, added_budget: { remaining_usd: '0.00' }, welcome: null, ...more })
/** A Free account: three pots of nothing, and what it has is the welcome budget or an added one (contract § 5). */
const free = (state, welcome, added = '0.00') => {
  const none = pot(state, { topup_helps: state === 'exhausted', month: month('0.00', '0.00') })
  return budgetsView({ billed: true, pots: { models: none, cloud: none, connectors: none }, added_budget: { remaining_usd: added }, welcome })
}
const gift = (remaining, expires = '2027-01-15T00:00:00.000Z') => ({ granted_usd: '0.50', remaining_usd: remaining, expires_at: expires })
const TOPUP = { price: '10.00', currency: 'EUR' }
const PRO = { key: 'studio', name: 'Pro' }
const alert = (budgets, more = {}, later = null) => lib.budgetAlert({ budgets, up: PRO, topup: TOPUP, ...more }, NOW, later)
const ids = (a) => a.actions.map((x) => x.id + '/' + x.tone)
const usd = (m) => ({ m, c: 'USD' })

test('nothing to say: no budgets, not billed, a subscriber with budget, a Free account with enough of its welcome', () => {
  assert.equal(lib.budgetAlert(null, NOW, null), null)
  assert.equal(alert(budgetsView({ billed: false, pots: {}, added_budget: null, welcome: null })), null)
  assert.equal(alert(paid()), null)
  assert.equal(alert(paid(pot('added'), { added_budget: { remaining_usd: '5.00' } })), null, 'added budget is paying: the person goes on')
  assert.equal(alert(free('added', gift('0.32'))), null, '64 % left')
  assert.equal(alert(free('added', gift('0.10'))), null, '20 % is not under 20 %')
  assert.equal(alert(free('added', gift('0.05'), '25.00')), null, 'the person bought budget: the end of the welcome one is no news')
})

test('Free, under 20 % of the welcome budget: how much is used, the plans, and « Later » for good', () => {
  const a = alert(free('added', gift('0.08')))
  assert.deepEqual([a.kind, a.tone, a.title, a.text, a.link], ['low', 'warn', ['bgLowPct', { pct: { n: 84 } }], ['bgLowText', {}], null])
  assert.deepEqual(alert(free('added', gift('0.001'))), null, 'less than a cent is nothing left')
  assert.deepEqual(ids(a), ['plans/main', 'later/plain'])
  assert.equal(a.actions[0].level, undefined, 'a Free account chooses on the offers page')
  assert.equal(alert(free('added', gift('0.08')), {}, a.actions[1].dismiss), null)
  assert.equal(alert(free('added', gift('0.08', '2027-03-01T00:00:00.000Z')), {}, a.actions[1].dismiss).kind, 'low', 'another welcome budget is another question')
  assert.equal(alert(free('added', gift('0.08', '2026-11-01T00:00:00.000Z'))), null, 'an expired welcome budget is not « left »')
})

test('Free with nothing left: the welcome budget is over, or there never was one; plans, budget, and the own key', () => {
  const a = alert(free('exhausted', gift('0.00')))
  assert.deepEqual([a.kind, a.tone, a.title, a.text], ['over', 'plain', ['bgGiftOver', {}], ['bgOverText', {}]])
  assert.deepEqual(ids(a), ['plans/main', 'topup/plain'])
  assert.deepEqual(a.actions[1].label, ['bgAdd', { price: { m: '10.00', c: 'EUR' } }])
  assert.equal(a.link.id, 'key')
  assert.deepEqual(alert(free('exhausted', null)).title, ['bgNone', {}])
  assert.deepEqual(ids(alert(free('exhausted', gift('0.00')), { topup: null })), ['plans/main'], 'no budget on sale: none is offered')
  const blocked = free('exhausted', null)
  blocked.pots[0].topup_helps = false
  assert.deepEqual(ids(alert(blocked)), ['plans/main'], 'the server says buying would not help')
})

test('a subscriber’s AI budget is used up: when it comes back, what still works, budget first and the next level beside it', () => {
  const a = alert(paid(pot('exhausted', { returns_at: '2026-12-14T08:00:00.000Z', topup_helps: true })))
  assert.deepEqual([a.kind, a.tone, a.title], ['out', 'bad', ['bgOut', {}]])
  assert.deepEqual(a.text, ['bgOutBack', { date: { d: '2026-12-14T08:00:00.000Z' } }])
  assert.deepEqual(a.rest, ['bgRestBoth', {}])
  assert.deepEqual(ids(a), ['topup/main', 'plans/plain'])
  assert.deepEqual([a.actions[1].label, a.actions[1].level], [['paDoLevel', { name: 'Pro' }], 'studio'], 'the button names the level and opens its question')
  assert.deepEqual(ids(alert(paid(pot('exhausted')))), ['plans/main'], 'budget would not help: the next level is the red button')
  assert.deepEqual(alert(paid(pot('exhausted'))).text, ['bgOutText', {}])
  assert.deepEqual(ids(alert(paid(pot('exhausted')), { up: null })), ['key/plain'], 'nothing to sell: the own key is still a way')
  const cloudOnly = budgetsView({ billed: true, pots: { models: pot('exhausted'), cloud: pot('ok'), connectors: pot('exhausted') } })
  assert.deepEqual(alert(cloudOnly).rest, ['bgRestCloud', {}])
  const nothingElse = budgetsView({ billed: true, pots: { models: pot('exhausted'), cloud: pot('paused'), connectors: pot('exhausted') } })
  assert.equal(alert(nothingElse).rest, null, 'what does not work is not said to work')
})

test('a short limit: when Kaby comes back, today by the hour; budget lifts it when the server says so', () => {
  const soon = alert(paid(pot('paused', { returns_at: '2026-11-30T14:40:00.000Z', topup_helps: true })))
  assert.deepEqual([soon.kind, soon.tone, soon.title], ['paused', 'warn', ['bgPaused', {}]])
  assert.deepEqual(soon.text, ['bgPausedAt', { time: { h: '2026-11-30T14:40:00.000Z' } }])
  assert.deepEqual(ids(soon), ['topup/plain', 'plans/plain', 'key/plain'])
  assert.deepEqual(alert(paid(pot('paused', { returns_at: '2026-12-03T14:40:00.000Z' }))).text, ['bgPausedUntil', { date: { t: '2026-12-03T14:40:00.000Z' } }])
  assert.deepEqual(alert(paid(pot('paused', { returns_at: '2026-11-30T09:00:00.000Z' }))).text, ['bgPausedText', {}], 'a time already past says nothing it cannot keep')
  assert.deepEqual(ids(alert(paid(pot('paused')), { up: null })), ['key/plain'])
})

test('the menu line says what is used in percent; money a person added stays in dollars', () => {
  const line = (b) => lib.budgetLine({ budgets: b }, NOW)
  const used = (n) => ({ pct: { n } })
  assert.equal(lib.budgetLine(null, NOW), null)
  assert.equal(line(budgetsView({ billed: false, pots: {} })), null)
  assert.deepEqual(line(free('added', gift('0.32'))), ['bgLineGiftPct', used(36)])
  assert.deepEqual(line(free('exhausted', gift('0.00'))), ['bgLineGiftOver', {}])
  assert.deepEqual(line(free('exhausted', gift('0.20', '2026-11-01T00:00:00.000Z'))), ['bgLineGiftOver', {}], 'run out: not « 60 % used »')
  assert.deepEqual(line(free('added', gift('0.32'), '25.00')), ['bgLineAdded', { left: usd('24.68') }], 'the money added, without the welcome budget in it')
  assert.deepEqual(line(free('exhausted', null)), ['bgLineAdded', { left: usd('0.00') }])
  assert.equal(line(free('added', { granted_usd: '0.00', remaining_usd: '0.10', expires_at: null })), null, 'nothing to divide by: no line, no invented figure')
  assert.deepEqual(line(paid()), ['bgLineAiPct', used(32)])
  assert.deepEqual(line(paid(pot('exhausted', { month: month('13.00', '13.40') }))), ['bgLineAiPct', used(103)], 'it may pass 100 %')
  assert.deepEqual(line(paid(pot('added'), { added_budget: { remaining_usd: '9.50' } })), ['bgLineAdded', { left: usd('9.50') }])
  assert.deepEqual(line(paid(pot('added'), { added_budget: { remaining_usd: '9.80' }, welcome: gift('0.30') })), ['bgLineAdded', { left: usd('9.50') }])
  assert.deepEqual(line(paid(pot('added'), { added_budget: { remaining_usd: '0.30' }, welcome: gift('0.30') })), ['bgLineGiftPct', used(40)], 'only the welcome budget pays: in percent')
  assert.equal(line(paid(pot('ok', { month: null }))), null)
})

test('what may be offered comes from the server: the smallest top-up in the account’s currency, and the level above', () => {
  const offers = offersView(offersDocument())
  const sub = (more = {}) => ({ state: 'active', managed_by: 'web', level_key: 'solo', currency: 'EUR', actions: { change: true }, ...more })
  const read = (o, s, preferred = 'EUR') => lib.budgetView('budgets', o, s, 'fr', preferred)
  assert.deepEqual(read(offers, sub()).up, PRO)
  assert.deepEqual(read(offers, sub()).topup, TOPUP)
  assert.equal(read(offers, sub({ currency: 'USD' })).topup.currency, 'USD', 'the account pays in dollars')
  assert.deepEqual(read(offers, sub({ level_key: 'studio' })).up, { key: 'max', name: 'Max' }, 'Pro leads to Max, the first size of the shared budget')
  assert.equal(read(offers, sub({ level_key: 'max-500' })).up, null, 'already at the top')
  for (const s of [sub({ managed_by: 'app_store' }), sub({ actions: { change: false } }), sub({ state: 'none', managed_by: null, level_key: null, actions: {} }), null]) assert.equal(read(offers, s).up, null)
  assert.deepEqual(read({ ...offers, sells: false }, sub()), { budgets: 'budgets', up: null, topup: null })
  assert.deepEqual(read(null, null), { budgets: 'budgets', up: null, topup: null })
})

test('every sentence exists in French and English, says « tu » and never « credits »', () => {
  const dictionary = (from, to) => {
    const out = {}
    for (const m of between(from, to).matchAll(/(?:^ {8}|, )((?:bg|pa)[A-Z][A-Za-z0-9_]*|menuPlanCta): '((?:\\.|[^'\\])*)'/gm)) out[m[1]] = m[2]
    return out
  }
  const fr = dictionary('      fr: {', '      en: {')
  const en = dictionary('      en: {', '\n      },')
  const said = new Set((words.match(/'(bg[A-Z][A-Za-z0-9]*|paDoLevel|menuPlanCta)'/g) || []).map((x) => x.slice(1, -1)))
  said.add('bgAlert')
  const written = Object.keys(en).filter((k) => k.startsWith('bg'))
  for (const k of said) assert.ok(en[k] !== undefined && fr[k] !== undefined, 'said but not written: ' + k)
  for (const k of written) assert.ok(said.has(k), 'written but never said: ' + k)
  const blanks = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join()
  for (const k of said) {
    assert.equal(blanks(fr[k]), blanks(en[k]), 'blanks of ' + k)
    assert.equal(/cr[ée]dit/i.test(fr[k] + en[k]), false, k)
    assert.equal(/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(fr[k]), false, k)
  }
  assert.equal(/'\d+(\.\d+)? ?[€$]|[€$] ?\d/.test(words), false, 'no price is written in the page')
})

test('the card: above the message box, only for the person’s own space on a Kybernos model, never in the phone app', () => {
  assert.ok(source.includes("{ name: 'conversation.input.dock', id: 'kybernos-cloud-budget', order: 18 }"))
  assert.ok(source.includes("ctx.inject(['slots', 'modelDirectories', 'remote.session'], (scope) => {"), 'the engine’s model directory is only reachable from an inject')
  assert.ok(source.includes('if (inPhoneApp === true || models === null || models === undefined'), 'not in the phone app')
  assert.ok(source.includes("const mine = props.provider === 'kybernos'") && source.includes('if (mine !== true) return undefined'), 'an own API key is not paid from these budgets: nothing is even read')
  assert.ok(source.includes('r.ok === true && r.active === true ? r.budgets : null'), 'a team’s space has its own notices')
  assert.ok(source.includes("if (action.id === 'key') door.settings()") && source.includes("else if (action.id === 'topup') door.open('topup')"))
})

test('the account menu: the line replaces « Usage limits » for the person’s own space and opens « My subscription »', () => {
  assert.ok(source.includes("const left = card.team !== true && budgetsPair[0] !== null && typeof props.onSubscription === 'function' ? budgetLine({ budgets: budgetsPair[0] }, Date.now()) : null"))
  assert.ok(source.includes("'data-kb': 'menu-budget', onClick: closeThen(props.onSubscription)"))
  assert.ok(source.includes('if (inPhoneApp === true || inApp === true) return undefined'), 'the phone app keeps its own meter')
})

console.log('\nkybernos-cloud budget alert and menu line — ' + passed + ' checks OK')
