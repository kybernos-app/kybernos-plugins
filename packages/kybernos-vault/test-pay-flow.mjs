// Lot 5: the WHOLE payment, end to end, with the real parts in a row and nothing faked but the shop (a local fixture) and the person:
//   the two tools (vault_pay_prepare, vault_pay) -> the real Hands (temp folder, owner profile) -> a real Chrome -> the fixture shop,
//   and the owner's side through the real panel routes (pay/pending, pay/approve, pay/cancel) with the signed session of a browser.
// Test card numbers only (the networks' published ones); no real shop, no real payment, nothing of the owner's.
//
// The seeded-secret test: the card number, the holder, the code the owner types in the panel and the code saved on a card are put in, and NONE of them may appear in any tool result,
// any log line of the host, any answer of a route, any line of the journal (activity.jsonl) or of the ledger (uses.jsonl), nor in an error. The shop alone receives them.
//   node packages/kybernos-vault/test-pay-flow.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createHandsServer } from './hands-server.mjs'
import { createVaultRoutes } from './vault-routes.mjs'
import { createVaultTools, TOOLS } from './vault-tools.mjs'
import { sessionSource } from './session-guard.mjs'
import { AUTHORITY, SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
import { fileKeyStore } from './key-store.mjs'
import { findChrome } from './browser-chrome.mjs'
import { navigate, openPage } from './browser-fill.mjs'
import { startFixtures } from './lib-browser-fixtures.mjs'

sessionSource.secret = () => SESSION_SECRET

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500))); if (!cond) failed += 1 }

if (findChrome() === null) {
  console.log('SKIPPED: no Chrome installed on this machine: test-pay-flow.mjs did not run')
  process.exit(0)
}

const NUMBER = '4242424242424242'
const HOLDER = 'Ada Seedholder'
const TYPED = '4417' // typed by the « owner » in the panel
const SAVED = '737' // saved on a card
// What a text may hold of random digits (ids, times, sealed text) is taken out before looking for a 3 or 4 digit code: such a code can sit in them by chance.
const clean = (text) => String(text)
  .replace(/pay-[0-9a-f]{24}/g, 'ID').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'ID').replace(/\d{8,}/g, 'T')
  .replace(/"(ciphertext|keyCheck|iv|tag|nonce|salt)":"[^"]*"/g, '"$1":0')
const holds = (text, value) => clean(text).includes(value)

const dir = mkdtempSync(join(tmpdir(), 'kbpayflow-'))
const fx = await startFixtures()
let service = null
const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), browser: { proxy: { allow: ['127.0.0.1:' + fx.pa, 'localhost:' + fx.pb] }, supervisor: { extra: ['--headless=new'] }, pay: { allowInsecure: true }, expose: (s) => { service = s } } })
const hands = {
  async call (op, params = {}) {
    const r = await handle({ id: 1, op, params }, 'owner')
    if (r.ok !== true) throw Object.assign(new Error(r.error?.message ?? op + ' failed'), { code: r.error?.code ?? 'error' })
    return r.result
  }
}
const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => hands } })
const answers = [] // every text a route answered
const route = async (path, { method = 'GET', body } = {}) => {
  const [p, q] = path.split('?')
  const text = body === undefined ? '' : JSON.stringify(body)
  const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
  Object.assign(req, { method, url: p + (q ? '?' + q : ''), headers: { host: AUTHORITY, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...browserHeaders() }, socket: { localPort: 3080 } })
  let status = 0
  let out = ''
  await routes[p].handle(req, { writeHead (s) { status = s }, end (t) { out = t } })
  answers.push(out)
  return { status, json: JSON.parse(out) }
}

const logs = []
const results = []
const vault = createVaultTools({ hands: async () => hands, chatOf: (exec) => exec.agent.id, isUnattended: () => false, neverAsks: () => false, log: (l) => logs.push(String(l)), payPollMs: 25, payWaitMs: 20000 })
let n = 0
const exec = (name, args, chat, signal) => ({ name, arguments: args, callId: 'call-' + (++n) + '-abcdef12', agent: { id: chat, session: { id: chat } }, ...(signal !== undefined ? { signal } : {}) })
const run = async (name, args, chat = 'chat-1', signal) => {
  const e = exec(name, args, chat, signal)
  const g = await vault.gate(e)
  const value = await vault.definitions[name].execute(args, e)
  results.push(JSON.stringify(value))
  return { value, gate: g }
}
const prepare = (card, extra = {}, chat) => run(TOOLS.payPrepare, { card, amount: 49.9, currency: 'EUR', ...extra }, chat)
const pay = (request, chat, signal) => run(TOOLS.pay, { request }, chat, signal)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(25) } }

try {
  const add = async (name, extra) => (await hands.call('add', { kind: 'card', name, secret: { holder: HOLDER, number: NUMBER, expiry: '08/29', ...extra } }))
  await add('Flow ask', {})
  await add('Flow auto 60', { cvv: SAVED, payMode: 'auto', autoLimit: 60, currency: 'EUR' })
  await add('Flow auto 40', { cvv: SAVED, payMode: 'auto', autoLimit: 40, currency: 'EUR' })
  ok('the browser starts', (await hands.call('browserStart')).state === 'running')
  const cdp = service.supervisor.cdp
  const tabs = []
  const openTab = async (path) => {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
    const pg = await openPage(cdp, targetId)
    await navigate(pg, fx.a + path)
    await pg.detach()
    const t = { targetId, close: async () => { await cdp.send('Target.closeTarget', { targetId }).catch(() => {}); tabs.splice(tabs.indexOf(t), 1) } }
    tabs.push(t)
    return t
  }
  const pending = async (chat) => (await route('/kybernos-vault/pay/pending?session=' + chat)).json.requests

  console.log('the owner types the code in the panel; the assistant never has it')
  {
    const t = await openTab('/checkout')
    const prep = (await prepare('Flow ask')).value
    ok('prepare: the request is bound and nothing was typed on the shop yet', prep.status === 'prepared' && /^pay-[0-9a-f]{24}$/.test(prep.requestId) && fx.stats.pays.length === 0, prep)
    const waiting = pay(prep.requestId)
    const list = await until(async () => { const l = await pending('chat-1'); return l.length === 1 ? l : null })
    ok('vault_pay waits, and the request shows in the panel of that chat only, with its words and no value', list !== null && list[0].needsCvv === true && list[0].view.title.en === 'Pay 49.90 EUR to ' + fx.a.replace('http://', '') + '?' && (await pending('chat-2')).length === 0 && !holds(JSON.stringify(list), NUMBER) && !holds(JSON.stringify(list), HOLDER), list)
    await sleep(150)
    ok('while it waits nothing is paid', fx.stats.pays.length === 0)
    const noCode = await route('/kybernos-vault/pay/approve', { method: 'POST', body: { requestId: prep.requestId } })
    ok('the panel cannot approve without the code the card needs', noCode.status === 400 && noCode.json.error === 'cvv_required')
    const yes = await route('/kybernos-vault/pay/approve', { method: 'POST', body: { requestId: prep.requestId, cvv: TYPED } })
    ok('the owner types the code and approves', yes.status === 200 && yes.json.approved === true)
    const done = (await waiting).value
    ok('vault_pay returns sent, not paid, how and how much', done.status === 'done' && done.sent === true && done.paid === 'unknown' && done.payment.how === 'approved' && done.payment.amount.value === 49.9, done)
    const body = fx.stats.pays.at(-1)?.body ?? ''
    ok('the shop (and only the shop) received the number, the holder and the code the owner typed', fx.stats.pays.length === 1 && body.includes('cardnumber=' + NUMBER) && body.includes('cvc=' + TYPED) && body.includes('cardname=Ada+Seedholder'), body)
    ok('the panel list is empty afterwards', (await pending('chat-1')).length === 0)
    ok('a second vault_pay on the same request does not pay again', (await pay(prep.requestId)).value.status !== 'done' && fx.stats.pays.length === 1)
    await t.close()
  }

  console.log('even an automatic card within its limit needs the owner’s approval in the panel')
  {
    const t = await openTab('/checkout')
    const prep = (await prepare('Flow auto 60')).value
    ok('prepare requires the panel even below the limit', prep.status === 'prepared' && prep.mode === 'ask', prep)
    const waiting = pay(prep.requestId)
    const request = await until(async () => (await pending('chat-1')).find((r) => r.requestId === prep.requestId))
    ok('the owner sees the request in this chat only, with no code to type', request?.needsCvv === false && (await pending('chat-2')).length === 0, request)
    await sleep(150)
    ok('the saved code and limit do not authorize a submission', fx.stats.pays.length === 1 && (await hands.call('payState', { requestId: prep.requestId })).state === 'prepared')
    const yes = await route('/kybernos-vault/pay/approve', { method: 'POST', body: { requestId: prep.requestId } })
    ok('the owner approves without entering the saved code', yes.status === 200 && yes.json.approved === true)
    const done = (await waiting).value
    ok('only after approval does the vault submit the saved code once', done.status === 'done' && done.payment.how === 'approved' && fx.stats.pays.length === 2 && fx.stats.pays.at(-1).body.includes('cvc=' + SAVED), done)
    ok('the panel is clear and the approval cannot be reused', (await pending('chat-1')).length === 0 && (await pay(prep.requestId)).value.status !== 'done' && fx.stats.pays.length === 2)
    await t.close()
  }

  console.log('above the limit it asks, and the owner says no')
  {
    const t = await openTab('/checkout')
    const prep = (await prepare('Flow auto 40')).value
    ok('prepare says it asks', prep.status === 'prepared' && prep.mode === 'ask', prep)
    const waiting = pay(prep.requestId)
    const list = await until(async () => { const l = await pending('chat-1'); return l.length === 1 ? l : null })
    ok('it is in the panel, with the reason (above the owner\'s maximum), and no code asked (one is saved)', list !== null && list[0].needsCvv === false && /above the maximum/.test(JSON.stringify(list[0].view.why)), list)
    const no = await route('/kybernos-vault/pay/cancel', { method: 'POST', body: { requestId: prep.requestId } })
    ok('the owner presses « Do not pay »', no.status === 200 && no.json.cancelled === 1)
    const r = (await waiting).value
    ok('vault_pay says not approved and not to insist; nothing was typed on the shop', r.status === 'not_approved' && r.code === 'declined' && /Do not try again/.test(r.message) && fx.stats.pays.length === 2, r)
    await t.close()
  }

  console.log('Stop, an edited card, and a newer message: nothing is paid')
  {
    const t = await openTab('/checkout')
    const ctl = new AbortController()
    const prep = (await prepare('Flow auto 40')).value
    const waiting = pay(prep.requestId, 'chat-1', ctl.signal)
    await until(async () => (await pending('chat-1')).length === 1)
    ctl.abort()
    const r = (await waiting).value
    ok('Stop while it waits: not approved, the request leaves the panel', r.status === 'not_approved' && r.code === 'stopped' && (await pending('chat-1')).length === 0 && fx.stats.pays.length === 2, r)

    const prep2 = (await prepare('Flow auto 40')).value
    const waiting2 = pay(prep2.requestId)
    await until(async () => (await pending('chat-1')).length === 1)
    const card = (await hands.call('list')).find((e) => e.name === 'Flow auto 40')
    await hands.call('update', { id: card.id, secret: { expiry: '09/30' } })
    const r2 = (await waiting2).value
    const approveLate = await route('/kybernos-vault/pay/approve', { method: 'POST', body: { requestId: prep2.requestId } })
    ok('editing the card cancels the request: the tool says so, the panel refuses a late yes', r2.status !== 'done' && approveLate.status >= 400 && fx.stats.pays.length === 2, [r2, approveLate.json])

    const prep3 = (await prepare('Flow auto 40')).value
    vault.tasks.begin('chat-1') // the owner writes a new message in the chat
    await sleep(20)
    const r3 = (await pay(prep3.requestId)).value
    ok('a newer message of the owner in the same chat: refused as superseded, nothing paid', r3.status === 'refused' && r3.code === 'superseded' && fx.stats.pays.length === 2, r3)
    await t.close()
  }

  console.log('the page is gone before the payment: nothing is paid (a changed page and a grown amount are in test-pay-ops.mjs)')
  {
    const t = await openTab('/checkout')
    const prep = (await prepare('Flow auto 60')).value
    await t.close() // the prepared page is gone
    const yes = await route('/kybernos-vault/pay/approve', { method: 'POST', body: { requestId: prep.requestId } })
    ok('the owner approves, so the vanished page must still be checked at execution', yes.status === 200 && yes.json.approved === true)
    const r = (await pay(prep.requestId)).value
    ok('the prepared page is gone: not paid, and said so', r.status === 'refused' && fx.stats.pays.length === 2, r)
  }

  console.log('the seeded secrets are nowhere the assistant, the host or the journal can see')
  {
    const act = readFileSync(join(dir, 'activity.jsonl'), 'utf8')
    const ledger = readFileSync(join(dir, 'uses.jsonl'), 'utf8')
    const vaultFile = readFileSync(join(dir, 'vault.json'), 'utf8')
    const sets = [['every tool result', results.join('\n')], ['every log line of the host', logs.join('\n')], ['every answer of a route', answers.join('\n')], ['the journal', act], ['the ledger', ledger]]
    for (const [what, text] of sets) {
      ok(what + ': no card number, no holder, no code typed in the panel, no saved code', !holds(text, NUMBER) && !holds(text, HOLDER) && !holds(text, TYPED) && !holds(text, SAVED) && !text.replace(/\s/g, '').includes(NUMBER.replace(/(\d{4})/g, '$1-').slice(0, -1)), what)
    }
    ok('the vault file holds neither in clear', !vaultFile.includes(NUMBER) && !vaultFile.includes(HOLDER) && !vaultFile.includes('"cvv"'))
    const lines = act.trim().split('\n').map((l) => JSON.parse(l))
    ok('the journal has the payments (card name, shop, how and how much) and the use of the card for « card »', lines.filter((l) => l.action === 'pay').length === 2 && lines.some((l) => l.action === 'use' && l.purpose === 'card') && lines.filter((l) => l.action === 'pay').every((l) => l.origin !== null && l.itemId !== null))
    const uses = ledger.trim().split('\n').map((l) => JSON.parse(l))
    const ended = uses.filter((u) => u.status !== undefined)
    ok('the ledger: a start line (id, kind, shop, card, task, amount) then an end line (status) per attempt; two were sent, the one whose page was gone was not', uses.every((u) => Object.keys(u).every((k) => ['type', 'id', 'kind', 'origin', 'itemId', 'task', 'payment', 'status', 'at'].includes(k))) && ended.filter((u) => u.status === 'submitted').length === 2 && ended.every((u) => ['submitted', 'not_entered', 'uncertain'].includes(u.status)), uses.map((u) => u.status ?? u.kind))
    ok('the shop was paid exactly twice in all', fx.stats.pays.length === 2)
  }
} finally {
  try { await hands.call('browserStop') } catch (e) { /* stopped */ }
  fx.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
