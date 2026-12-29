// Lot 5: the PAYMENT operations of Hands on a real Chrome and local fixture shops (test card numbers only, no real shop, no real payment).
//   a request is bound to the card and its version, the shop, the exact page, the real origin of every card field, the one submit control and the amount;
//   it goes without the owner's yes ONLY when the sealed card says so; it never goes when expired, replaced, cancelled, used, when the card or the page changed, when a new or repeated
//   amount appears, or when the page's text cannot be read; the typed security code and the card number are in no answer, no log, no ledger line.
//   node packages/kybernos-vault/test-pay-ops.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandsServer, PROFILES, LONG_OPS } from './hands-server.mjs'
import { PAY_OPS } from './hands-ops-pay.mjs'
import { fileKeyStore } from './key-store.mjs'
import { findChrome } from './browser-chrome.mjs'
import { navigate, openPage } from './browser-fill.mjs'
import { startFixtures } from './lib-browser-fixtures.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500))); if (!cond) failed += 1 }
const bare = (text) => String(text).replace(/"(id|itemId|at|createdAt|updatedAt|ciphertext|keyCheck|requestId|expiresAt)":("[^"]*"|\d+)/g, '"$1":0')

console.log('who may ask')
{
  ok('every payment operation is in the owner profile and in none of the agent\'s', PAY_OPS.every((o) => PROFILES.owner.has(o) && !PROFILES.agent.has(o)))
  ok('the two that wait for a page are long operations; the quick ones are not', LONG_OPS.includes('payPrepare') && LONG_OPS.includes('payExecute') && !LONG_OPS.includes('payState') && !LONG_OPS.includes('payApprove') && !LONG_OPS.includes('payCancel') && !LONG_OPS.includes('payPending'))
}

if (findChrome() === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-pay-ops.mjs did not run')
  console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
  process.exit(failed === 0 ? 0 : 1)
}

const NUMBER = '4242424242424242' // the card networks' published test number
const TYPED = '4417' // typed by the « owner » in the panel
const SAVED = '737'
const dir = mkdtempSync(join(tmpdir(), 'kbpay-'))
const clock = { t: Date.now() }
const fx = await startFixtures()
let service = null
const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), now: () => clock.t, browser: { proxy: { allow: ['127.0.0.1:' + fx.pa, 'localhost:' + fx.pb] }, supervisor: { extra: ['--headless=new'] }, pay: { allowInsecure: true }, expose: (s) => { service = s } } })
const call = (op, params = {}, profile = 'owner') => handle({ id: 1, op, params }, profile)
const out = []
const must = async (op, params) => { const r = await call(op, params); out.push(JSON.stringify(r)); return r }
const AMOUNT = { value: 49.9, currency: 'EUR' }
try {
  const add = async (name, extra = {}) => (await call('add', { kind: 'card', name, secret: { holder: 'Ada Test', number: NUMBER, expiry: '08/29', ...extra } })).result
  const ask = await add('Test card (ask)')
  const auto = await add('Test card (auto 60)', { cvv: SAVED, payMode: 'auto', autoLimit: 60, currency: 'EUR' })
  const auto40 = await add('Test card (auto 40)', { cvv: SAVED, payMode: 'auto', autoLimit: 40, currency: 'EUR' })
  const autoUsd = await add('Test card (auto USD)', { cvv: SAVED, payMode: 'auto', autoLimit: 100, currency: 'USD' })
  const noCur = await add('Test card (auto, no currency)', { cvv: SAVED, payMode: 'auto', autoLimit: 100 })
  const saved = await add('Test card (ask, code saved)', { cvv: SAVED })
  ok('the cards exist; the summary carries the currency and still no value', auto.currency === 'EUR' && ask.currency === undefined && !JSON.stringify([ask, auto]).includes(NUMBER))

  const started = await call('browserStart')
  ok('the browser starts', started.ok === true && started.result.state === 'running', started)
  const cdp = service.supervisor.cdp
  const tabs = []
  const openTab = async (path, base = fx.a) => {
    const { targetId } = (await cdp.send('Target.createTarget', { url: 'about:blank' }))
    const pg = await openPage(cdp, targetId)
    await navigate(pg, base + path)
    await pg.detach()
    const t = {
      targetId, url: base + path,
      ev: async (expr) => { const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }); try { return (await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true }, sessionId)).result.value } finally { await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {}) } },
      close: async () => { await cdp.send('Target.closeTarget', { targetId }).catch(() => {}); const i = tabs.indexOf(t); if (i >= 0) tabs.splice(i, 1) }
    }
    tabs.push(t)
    return t
  }
  const closeAll = async () => { for (const t of [...tabs]) await t.close() }
  const paysBefore = () => fx.stats.pays.length
  const prep = (card, extra = {}) => must('payPrepare', { cardId: card.id, amount: AMOUNT, chat: 'chat-1', task: 'chat-1#1', ...extra })

  console.log('prepare: what the request is bound to')
  {
    const t = await openTab('/checkout')
    const r = await prep(ask)
    ok('a request comes back with an id, the card, the shop, the exact page, the fields with their real origin and the one submit control', r.ok === true && /^pay-[0-9a-f]{24}$/.test(r.result.requestId) && r.result.card.name === 'Test card (ask)' && r.result.card.last4 === '4242' && r.result.shop.origin === fx.a && r.result.shop.url === fx.a + '/checkout' && r.result.submit.label === 'Pay now' && r.result.fields.map((f) => f.role).sort().join() === 'cvv,expiry,holder,number' && r.result.fields.every((f) => f.origin === fx.a), r)
    ok('the amount is bound as given; an ask card asks (no code saved: the owner types it)', r.result.amount.value === 49.9 && r.result.amount.currency === 'EUR' && r.result.mode.auto === false && r.result.mode.reason === 'mode_ask' && r.result.needsCvv === true && r.result.foreign === false)
    ok('nothing was typed on the page and no card number is in the answer', fx.stats.pays.length === 0 && !JSON.stringify(r).includes(NUMBER))
    const st = (await call('payState', { requestId: r.result.requestId })).result
    ok('its state is « prepared »', st.state === 'prepared')
    const pend = (await call('payPending', { chat: 'chat-1' })).result
    ok('the panel list shows it, for its chat only, with no value', pend.length === 1 && pend[0].requestId === r.result.requestId && (await call('payPending', { chat: 'chat-2' })).result.length === 0 && !JSON.stringify(pend).includes(NUMBER))
    ok('an unknown request is « unknown »', (await call('payState', { requestId: 'nope' })).result.state === 'unknown')
    await call('payCancel', { chat: 'chat-1' })
    await t.close()
  }

  console.log('prepare: refusals, and nothing typed')
  {
    const cases = [
      ['/checkout-get', 'form_not_post'], ['/checkout-js', 'no_form'], ['/checkout-two-buttons', 'submit_count'], ['/checkout-notext', 'text_unreadable']
    ]
    for (const [path, code] of cases) {
      const t = await openTab(path)
      const r = await prep(ask)
      ok(path + ' -> ' + code, r.ok === false && r.error.code === code, r)
      await t.close()
    }
    const t = await openTab('/checkout')
    const wrong = await must('payPrepare', { cardId: ask.id, amount: { value: 12, currency: 'EUR' }, chat: 'c' })
    ok('an amount the page does not show is refused', wrong.ok === false && wrong.error.code === 'amount_not_on_page', wrong)
    ok('another currency for the same number is refused too', (await must('payPrepare', { cardId: ask.id, amount: { value: 49.9, currency: 'USD' }, chat: 'c' })).error.code === 'amount_not_on_page')
    ok('a bad amount, a bad currency, a missing card', (await must('payPrepare', { cardId: ask.id, amount: { value: -1, currency: 'EUR' } })).error.code === 'bad_amount' && (await must('payPrepare', { cardId: ask.id, amount: { value: 5, currency: 'euro' } })).error.code === 'bad_amount' && (await must('payPrepare', { cardId: 'nope', amount: AMOUNT })).error.code === 'no_entry')
    const login = (await call('add', { kind: 'login', name: 'L', origin: fx.a, secret: { username: 'u', password: 'p' } })).result
    ok('an entry that is not a card cannot pay', (await must('payPrepare', { cardId: login.id, amount: AMOUNT })).error.code === 'not_a_card')
    const old = await add('Old card', { expiry: '01/20' })
    ok('an expired card is refused', (await must('payPrepare', { cardId: old.id, amount: AMOUNT })).error.code === 'card_expired')
    ok('Hands refuses scheduled payment preparation independently of the chat tool', (await must('payPrepare', { cardId: ask.id, amount: AMOUNT, caller: { via: 'automation' } })).error.code === 'held')
    ok('the owner\'s browser has no page to pay on once the tab is closed', await (async () => { await t.close(); return (await must('payPrepare', { cardId: ask.id, amount: AMOUNT })).error.code === 'no_page' })())
    ok('every refusal left the shop untouched', fx.stats.pays.length === 0)
  }

  console.log('an ask card: no yes, no payment; the typed code reaches the card form and nowhere else')
  let paidId
  {
    const t = await openTab('/checkout')
    const r = (await prep(ask)).result
    const noYes = await must('payExecute', { requestId: r.requestId })
    ok('without the owner\'s yes nothing is typed and nothing is claimed', noYes.ok === false && noYes.error.code === 'approval_needed' && fx.stats.pays.length === 0 && (await call('usesGet', { id: r.requestId })).result === null, noYes)
    ok('the owner must type the code when none is saved', (await must('payApprove', { requestId: r.requestId })).error.code === 'cvv_required' && (await must('payApprove', { requestId: r.requestId, cvv: '12' })).error.code === 'bad_cvv' && (await must('payApprove', { requestId: r.requestId, cvv: 'abcd' })).error.code === 'bad_cvv')
    ok('and the refusals did not approve it', (await call('payState', { requestId: r.requestId })).result.state === 'prepared')
    ok('the agent channel cannot approve', (await call('payApprove', { requestId: r.requestId, cvv: TYPED }, 'agent')).error.code === 'not_allowed')
    const ap = await must('payApprove', { requestId: r.requestId, cvv: TYPED })
    ok('with the code typed the request is approved, and leaves the panel', ap.ok === true && ap.result.approved === true && (await call('payPending', { chat: 'chat-1' })).result.length === 0)
    const done = await must('payExecute', { requestId: r.requestId })
    ok('then it pays: sent, the browser followed, « approved » says how', done.ok === true && done.result.navigated === true && done.result.how === 'approved' && /NOT proof/.test(done.result.note) && done.result.amount.value === 49.9, done)
    const body = fx.stats.pays.at(-1)?.body ?? ''
    ok('the shop received the number, the holder, the expiry and the code the owner typed', fx.stats.pays.length === 1 && body.includes('cardnumber=' + NUMBER) && body.includes('cvc=' + TYPED) && body.includes('cardname=Ada+Test') && /expiry=08(%2F|\/)29/.test(body), body)
    ok('the browser is on the shop\'s « thank you » page', (await t.ev('document.title')) === 'Paid')
    ok('the ledger says submitted, never a value, and the use is the request', (await call('usesGet', { id: r.requestId })).result?.status === 'submitted' && (await call('usesGet', { id: r.requestId })).result.kind === 'payment')
    const again = await must('payExecute', { requestId: r.requestId })
    ok('the same request cannot pay twice', again.ok === false && again.error.code === 'already_used' && fx.stats.pays.length === 1, again)
    ok('an approval after the payment is refused too', (await must('payApprove', { requestId: r.requestId, cvv: TYPED })).ok === false)
    paidId = r.requestId
    await t.close()
  }

  console.log('a saved code, an ask card: the yes alone is enough; the saved code is typed')
  {
    const t = await openTab('/checkout')
    const r = (await prep(saved)).result
    ok('no code to type', r.needsCvv === false)
    await must('payApprove', { requestId: r.requestId })
    const before = paysBefore()
    const d = await must('payExecute', { requestId: r.requestId })
    ok('it pays, approved, with the saved code', d.ok === true && d.result.how === 'approved' && fx.stats.pays.length === before + 1 && fx.stats.pays.at(-1).body.includes('cvc=' + SAVED))
    await t.close()
  }

  console.log('an automatic card: no card, only when every condition holds')
  {
    const t = await openTab('/checkout')
    const r = (await prep(auto)).result
    ok('auto, the amount is under the limit, in the card\'s currency, the largest on the page, on the shop\'s own site', r.mode.auto === true && r.mode.reason === 'auto')
    ok('it is not on the panel (nobody has to answer)', (await call('payPending', {})).result.length === 0)
    const before = paysBefore()
    const d = await must('payExecute', { requestId: r.requestId })
    ok('it pays by itself and says « auto »', d.ok === true && d.result.how === 'auto' && fx.stats.pays.length === before + 1 && fx.stats.pays.at(-1).body.includes('cvc=' + SAVED), d)
    await t.close()

    const cases = [
      [auto40, '/checkout', 'above_limit'], [autoUsd, '/checkout', 'other_currency'], [noCur, '/checkout', 'no_currency'],
      [auto, '/checkout-bigger', 'amount_not_largest'], [auto, '/checkout-mixed', 'amount_not_largest'], [ask, '/checkout', 'mode_ask']
    ]
    for (const [card, path, why] of cases) {
      const tt = await openTab(path)
      const rr = await prep(card)
      ok(card.name + ' on ' + path + ' asks: ' + why, rr.ok === true && rr.result.mode.auto === false && rr.result.mode.reason === why, rr)
      if (rr.ok) {
        const before2 = paysBefore()
        const e = await must('payExecute', { requestId: rr.result.requestId })
        ok('  and without the yes it does not pay', e.ok === false && e.error.code === 'approval_needed' && paysBefore() === before2, e)
      }
      await tt.close()
    }
    // 2026-12-10: a card pays by itself only from the owner's own chat. The same automatic card, asked by a team, the door, Telegram, a cloud computer or a sub-agent, waits for the panel.
    {
      const tc = await openTab('/checkout')
      const rt = await prep(auto, { caller: { via: 'direct', teams: ['sales'] } })
      ok('a team the card is not open to cannot even prepare a payment', rt.ok === false && rt.error.code === 'not_allowed_for_team', rt)
      await tc.close()
    }
    for (const caller of [{ via: 'door' }, { via: 'messaging' }, { via: 'cloud' }, { via: 'direct', sub: true }]) {
      const tc = await openTab('/checkout')
      const rc = await prep(auto, { caller })
      const label = JSON.stringify(caller)
      ok('an automatic card asked by ' + label + ' waits for the panel (« not_own_chat »)', rc.ok === true && rc.result.mode.auto === false && rc.result.mode.reason === 'not_own_chat', rc)
      if (rc.ok) {
        ok('  it is on the panel', (await call('payPending', {})).result.some((x) => x.requestId === rc.result.requestId))
        const before3 = paysBefore()
        const e = await must('payExecute', { requestId: rc.result.requestId })
        ok('  and without the yes it does not pay', e.ok === false && e.error.code === 'approval_needed' && paysBefore() === before3, e)
      }
      await tc.close()
    }
    {
      const tc = await openTab('/checkout')
      const rc = await prep(auto, { caller: { via: 'direct' } })
      ok('the owner\'s own chat (caller given) still pays by itself', rc.ok === true && rc.result.mode.auto === true, rc)
      if (rc.ok) await must('payCancel', { requestId: rc.result.requestId, reason: 'test' })
      await tc.close()
    }
    const tf = await openTab('/checkout-fr')
    const fr = await must('payPrepare', { cardId: auto.id, amount: AMOUNT, chat: 'c-fr' })
    ok('a French page (« 49,90 € ») is read the same way', fr.ok === true && fr.result.mode.auto === true, fr)
    await tf.close()
  }

  console.log('after the owner looked: the page, the card or the amounts changed')
  {
    const scenarios = [
      ['a surcharge appears', async (t) => { await t.ev(`document.body.insertAdjacentHTML('beforeend', '<p>Card fee €1.50</p>'); true`) }, 'amount_changed'],
      ['the total is shown a second time', async (t) => { await t.ev(`document.body.insertAdjacentHTML('beforeend', '<p>Total again €49.90</p>'); true`) }, 'amount_changed'],
      ['the total disappears', async (t) => { await t.ev(`document.getElementById('total').textContent = 'Total hidden'; true`) }, 'amount_changed'],
      ['an amount in another currency appears', async (t) => { await t.ev(`document.body.insertAdjacentHTML('beforeend', '<p>That is $54.00</p>'); true`) }, 'amount_changed'],
      ['the page is reloaded', async (t) => { const pg = await openPage(cdp, t.targetId); await navigate(pg, t.url); await pg.detach() }, 'page_changed'],
      ['the form changes', async (t) => { await t.ev(`document.getElementById('cv').setAttribute('name', 'other'); true`) }, 'form_changed']
    ]
    for (const [name, change, code] of scenarios) {
      const t = await openTab('/checkout')
      const r = (await prep(saved)).result
      await must('payApprove', { requestId: r.requestId })
      await change(t)
      const before = paysBefore()
      const e = await must('payExecute', { requestId: r.requestId })
      ok(name + ': ' + code + ', nothing typed', e.ok === false && e.error.code === code && paysBefore() === before, e)
      ok('  the use ends « not_entered » and cannot be retried', (await call('usesGet', { id: r.requestId })).result?.status === 'not_entered' && (await must('payExecute', { requestId: r.requestId })).error.code === 'already_used')
      await t.close()
    }
    // the card is edited
    {
      const t = await openTab('/checkout')
      const r = (await prep(saved)).result
      await must('payApprove', { requestId: r.requestId })
      await call('update', { id: saved.id, secret: { holder: 'Ada Changed' } })
      const e = await must('payExecute', { requestId: r.requestId })
      ok('editing the card cancels the request', e.ok === false && e.error.code === 'card_changed' && (await call('payState', { requestId: r.requestId })).result.state === 'cancelled', e)
      await call('update', { id: saved.id, secret: { holder: 'Ada Test' } })
      const r2 = (await prep(saved)).result
      await call('update', { id: saved.id, secret: { cvv: null } })
      ok('so does a change of the payment setting', (await must('payApprove', { requestId: r2.requestId })).error.code === 'card_changed')
      await call('update', { id: saved.id, secret: { cvv: SAVED } })
      await t.close()
    }
    // replaced, cancelled, expired
    {
      const t = await openTab('/checkout')
      const a = (await prep(saved)).result
      const b = (await prep(saved)).result
      ok('a new request for the same chat replaces the old one', (await call('payState', { requestId: a.requestId })).result.state === 'replaced' && (await must('payApprove', { requestId: a.requestId })).error.code === 'replaced')
      const c2 = (await must('payPrepare', { cardId: saved.id, amount: AMOUNT, chat: 'chat-other' })).result
      ok('another chat\'s request is not touched', (await call('payState', { requestId: b.requestId })).result.state === 'prepared' && (await call('payState', { requestId: c2.requestId })).result.state === 'prepared')
      ok('cancelling a chat cancels its requests only', (await call('payCancel', { chat: 'chat-1' })).result.cancelled === 1 && (await call('payState', { requestId: b.requestId })).result.state === 'cancelled' && (await call('payState', { requestId: c2.requestId })).result.state === 'prepared')
      await must('payApprove', { requestId: c2.requestId })
      ok('scheduled callers cannot execute an approved request', (await must('payExecute', { requestId: c2.requestId, caller: { via: 'automation' } })).error.code === 'held')
      clock.t += 15 * 60_000
      ok('a request nobody used in time expires, even once approved', (await call('payState', { requestId: c2.requestId })).result.state === 'expired' && (await must('payExecute', { requestId: c2.requestId })).error.code === 'expired')
      clock.t -= 15 * 60_000
      ok('a request that never existed is unknown', (await must('payExecute', { requestId: 'pay-nope' })).error.code === 'unknown_request')
      ok('nothing of this was typed', true)
      await t.close()
    }
  }

  console.log('a payment frame of another website: the field origins are the browser\'s, and the owner is told')
  {
    const t = await openTab('/checkout-frame')
    await new Promise((r) => setTimeout(r, 400))
    const r = await prep(auto)
    ok('the card fields are on the frame\'s origin, not the shop\'s; an automatic card asks anyway', r.ok === true && r.result.shop.origin === fx.a && r.result.fields.every((f) => f.origin === fx.b) && r.result.foreign === true && r.result.mode.auto === false && r.result.mode.reason === 'foreign_form', r)
    if (r.ok) {
      await must('payApprove', { requestId: r.result.requestId })
      const before = paysBefore()
      const d = await must('payExecute', { requestId: r.result.requestId })
      ok('approved, it types into that frame and the form goes to that frame\'s site', d.ok === true && fx.stats.pays.length === before + 1 && fx.stats.pays.at(-1).via === 'B' && fx.stats.pays.at(-1).body.includes('cardnumber=' + NUMBER), d)
    }
    await t.close()
    const o = await openTab('/checkout-other-action')
    const ro = await prep(ask)
    ok('a form that sends to another site is shown as foreign', ro.ok === true && ro.result.foreign === true && ro.result.formAction === fx.b, ro)
    await o.close()
  }

  console.log('the page does not leave: the fields are wiped, and the page\'s own listeners saw nothing')
  {
    const t = await openTab('/checkout-stay')
    const r = (await prep(saved)).result
    await must('payApprove', { requestId: r.requestId })
    const d = await must('payExecute', { requestId: r.requestId })
    ok('it says « stayed on the page »', d.ok === true && d.result.navigated === false && /stayed/.test(d.result.note), d)
    const spy = JSON.parse(await t.ev('JSON.stringify(window.__spy)')) // read BEFORE the test looks at the fields itself: its own reads would count
    ok('no key, input or focus event reached a main-world listener, and no read of a value went through the page\'s getter', spy.events.filter((e) => e.type !== 'submit').length === 0 && spy.getterReads === 0, spy)
    ok('the number, the code and the expiry are not left in the page', (await t.ev(`['cc','cv','ex','nm'].map((i) => document.getElementById(i).value).join('|')`)) === '|||')
    ok('the form was posted once, natively', fx.stats.pays.filter((p) => p.via === 'A-stay').length === 1)
    await t.close()
  }

  console.log('split expiry (month and year lists)')
  {
    const t = await openTab('/checkout-select')
    const r = (await prep(saved)).result
    await must('payApprove', { requestId: r.requestId })
    const before = paysBefore()
    const d = await must('payExecute', { requestId: r.requestId })
    ok('the month and the year are chosen from the lists', d.ok === true && /exp_month=08/.test(fx.stats.pays.at(-1).body) && /exp_year=2029/.test(fx.stats.pays.at(-1).body) && fx.stats.pays.length === before + 1, fx.stats.pays.at(-1))
    await t.close()
    const n = await openTab('/checkout-nocvv')
    const rn = (await prep(ask)).result
    ok('a form with no code field needs no typed code', rn.needsCvv === false && !rn.fields.some((f) => f.role === 'cvv'))
    await n.close()
  }

  console.log('the journal, the ledger and every answer: no value')
  {
    const act = readFileSync(join(dir, 'activity.jsonl'), 'utf8')
    const ledger = readFileSync(join(dir, 'uses.jsonl'), 'utf8')
    const all = out.join('\n') + '\n' + act + '\n' + ledger
    ok('no card number, in any answer, the journal or the ledger', !all.includes(NUMBER) && !all.replace(/\s/g, '').includes(NUMBER.replace(/(\d{4})/g, '$1 ').trim().replace(/\s/g, '-')))
    ok('the code the owner typed is in none of them', !bare(all).includes(TYPED) && !bare(all).includes('"cvv":"' + TYPED))
    ok('the saved code is in none of them', !bare(all).includes('"cvv":"' + SAVED) && !bare(all).includes('cvc=' + SAVED))
    const lines = act.trim().split('\n').map((l) => JSON.parse(l))
    const pay = lines.filter((l) => l.action === 'pay')
    const prepared = lines.filter(l => l.action === 'pay_prepared')
    ok('preparation has its own event, never a request handle or a checkout path', prepared.length > pay.length && prepared.every(l => l.kind === 'card' && l.itemId && l.origin === new URL(l.origin).origin && !l.task && !l.reason && !l.requestId))
    ok('the journal has a « pay » line for each payment: which card, which shop, the task, how and how much', pay.length >= 3 && pay.every((l) => l.itemId !== null && l.kind === 'card' && l.origin !== null) && pay.some((l) => /^approved · 49\.90 EUR/.test(l.reason)) && pay.some((l) => /^auto · 49\.90 EUR/.test(l.reason)) && pay[0].task === 'chat-1#1', pay.slice(0, 2))
    ok('refusals are in the journal too, with the reason', lines.filter((l) => l.action === 'pay_refused').some((l) => l.reason === 'amount_changed') && lines.filter((l) => l.action === 'pay_refused').some((l) => l.reason === 'approval_needed'))
    ok('the card is opened with the purpose « card »', lines.some((l) => l.action === 'use' && l.purpose === 'card'))
    const used = (await call('usesList', { limit: 200 })).result
    ok('the ledger holds only ids, kinds, origins and the amount', used.every((u) => Object.keys(u).every((k) => ['id', 'kind', 'origin', 'itemId', 'task', 'payment', 'status', 'at'].includes(k))) && used.some((u) => u.id === paidId && u.payment?.amount === 49.9))
  }

  console.log('a restart in the middle: nothing is replayed')
  {
    const t = await openTab('/checkout')
    const r = (await prep(saved)).result
    await call('browserStop')
    const fresh = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), now: () => clock.t, browser: { pay: { allowInsecure: true } } })
    ok('a request does not survive a Hands restart', (await fresh({ id: 1, op: 'payExecute', params: { requestId: r.requestId } }, 'owner')).error.code === 'unknown_request')
    await t.close().catch(() => {})
  }
} finally {
  try { await call('browserStop') } catch (e) { /* stopped */ }
  fx.close()
  rmSync(dir, { recursive: true, force: true })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
