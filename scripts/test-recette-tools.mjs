#!/usr/bin/env node
// The recette tools (scripts/recette/) without any network: the case list holds together, the mailbox refuses what it must refuse before
// it runs anything, the report escapes what it shows and counts open P0/P1. The live half (a real code read on the dev machine) is
// PRE-02 of the recette itself, never run here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkAddress, runRemote, REMOTE_READER } from './recette/kaby-mailbox.mjs'
import { testAddress } from './recette/flydev-account.mjs'
import { CASES, counts, readResults, renderHtml, SEVERITIES } from './recette/report.mjs'
import { pay, REMOTE as PAY_REMOTE } from './recette/stripe-test-pay.mjs'

let n = 0
const check = (name, fn) => { fn(); n++; console.log('ok', name) }

const plan = JSON.parse(readFileSync(CASES, 'utf8'))
check('every case has an id, a thread F0-F8, a block, a priority, a runner, a title and what is expected', () => {
  for (const k of plan.cases) {
    assert.match(k.id, /^[A-Z]+-?\d+$/, k.id)
    assert.match(k.thread, /^F[0-8]$/, k.id)
    assert.ok(SEVERITIES.includes(k.priority), k.id)
    assert.ok(['script', 'agent', 'owner', 'vision'].includes(k.runner), k.id)
    for (const f of ['block', 'title', 'expect']) assert.ok(String(k[f] ?? '').trim(), `${k.id} ${f}`)
  }
})
check('case ids are unique', () => {
  const ids = plan.cases.map((k) => k.id)
  assert.equal(new Set(ids).size, ids.length)
})
check('the plan only targets the dev server', () => assert.equal(plan.server, 'https://kybernos-dev-server.fly.dev'))

check('a test address must be <name>@kaby.app', () => {
  assert.equal(checkAddress('Essai-1@KABY.app'), 'essai-1@kaby.app')
  for (const bad of ['x@gmail.com', 'x@kaby.app.evil.com', "x';rm -rf /;'@kaby.app", '@kaby.app', 'a b@kaby.app', '']) assert.equal(checkAddress(bad), null, bad)
})
check('the mailbox refuses another app or address before running anything', () => {
  let ran = false
  const exec = () => { ran = true; return '' }
  assert.throws(() => runRemote({ app: 'kybernos-server', mode: 'ping', exec }), /only the dev server/)
  assert.throws(() => runRemote({ mode: 'code', to: 'x@gmail.com', exec }), /kaby\.app/)
  assert.throws(() => runRemote({ mode: 'read', to: 'x@kaby.app', since: 'yesterday', exec }), /ISO/)
  assert.equal(ran, false)
})
check('the mailbox reads the reader\'s one line and never prints the key', () => {
  const exec = (cmd, args) => {
    assert.equal(cmd, 'fly')
    assert.deepEqual(args.slice(0, 4), ['ssh', 'console', '-a', 'kybernos-dev-server'])
    assert.match(args[5], /node \/tmp\/kmb\.mjs code essai-x@kaby\.app /)
    return 'Connecting…\nKMB {"count":1,"mails":[{"code":"123456"}]}\n'
  }
  assert.equal(runRemote({ mode: 'code', to: 'essai-x@kaby.app', exec }).mails[0].code, '123456')
  assert.doesNotMatch(REMOTE_READER, /console\.log\([^)]*key/)
})
check('a generated address passes the mailbox\'s check', () => {
  const a = testAddress('A1 / weird', new Date('2026-12-07T19:05:00Z'))
  assert.match(a, /^essai-20261207-1905-a1weird-[a-z0-9]{1,4}@kaby\.app$/)
  assert.equal(checkAddress(a), a)
})

check('the report keeps the last result of a case and skips broken lines', () => {
  const { byId, bad } = readResults('{"id":"A1","status":"ko"}\nnot json\n{"id":"A1","status":"ok","proof":"x"}\n')
  assert.equal(byId.get('A1').status, 'ok')
  assert.equal(bad, 1)
})
check('the report counts open P0 and P1, the severity of a result first', () => {
  const cases = [{ id: 'A1', priority: 'P0' }, { id: 'A2', priority: 'P2' }, { id: 'A3', priority: 'P1' }]
  const byId = new Map([['A1', { status: 'ko' }], ['A2', { status: 'ko', sev: 'P1' }]])
  const c = counts(cases, byId)
  assert.deepEqual([c.openP0, c.openP1, c.todo, c.ko], [1, 1, 1, 2])
})
check('the report escapes what it shows', () => {
  const html = renderHtml({ campaign: 'c', server: 's', strategy: 'x', cases: [{ id: 'A1', thread: 'F1', block: 'b', priority: 'P0', title: '<img src=x onerror=alert(1)>', expect: 'e' }] },
    new Map([['A1', { status: 'ko', proof: '"><script>x</script>' }]]), { at: 't' })
  assert.doesNotMatch(html, /<img src=x|<script>x<\/script>/)
  assert.match(html, /P0 ouverts 1/)
})

check('the test payment refuses any app but dev, any id that is not a test one, and an unknown card, before any call', () => {
  const exec = () => { throw new Error('no call expected') }
  assert.equal(pay({ session: 'cs_test_abc', app: 'kybernos-server', exec }).code, 2)
  assert.equal(pay({ session: 'cs_live_abc', exec }).code, 2)
  assert.equal(pay({ session: 'cs_test_abc; rm -rf /', exec }).code, 2)
  assert.equal(pay({ session: 'cs_test_abc', card: '4242424242424242', exec }).code, 2)
  assert.equal(pay({ session: 'sub_123', op: 'pay', exec }).code, 2)
  assert.equal(pay({ session: 'cs_test_abc', op: 'recover', exec }).code, 2)
})
check('the test payment runs only with a Stripe test key, on the machine, and reads the answer of a failed command', () => {
  assert.match(PAY_REMOTE, /startsWith\('sk_test_'\)/)
  let seen
  const res = pay({ session: 'cs_test_abc', card: 'declined', exec: (bin, args) => { seen = [bin, ...args]; const e = new Error('exit 1'); e.stdout = '{"paid":false,"error":"card_declined"}\n'; throw e } })
  assert.deepEqual(res, { paid: false, error: 'card_declined' })
  assert.deepEqual(seen.slice(0, 4), ['fly', 'ssh', 'console', '-a'])
  assert.match(seen.at(-1), /CARD=pm_card_chargeDeclined/)
})

console.log(`${n} checks passed`)
