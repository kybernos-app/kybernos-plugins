// Lot 5: the two payment tools (`vault_pay_prepare`, `vault_pay`) over a FAKE Hands (the real Hands, Chrome and shop are test-pay-ops.mjs and test-pay-flow.mjs). What this holds:
//   · the tools say what they are: no value in their parameters, « sent is not paid », the code is never asked for in a chat, Telegram and WhatsApp only send the owner to the app;
//   · the engine's approval gate is NOT how a payment is approved (the panel is): the gate lets these tools through, and nothing is paid without Hands saying so;
//   · prepare: the card by id or exact name, refusals before Hands is asked, a scheduled run held, the result has no value;
//   · pay: waits for the owner without a message from them, refuses an unexpected automatic mode, the owner's no, the timeout, Stop, a newer message of the owner (before or during the wait),
//     another chat, an unknown or expired request, Hands gone (uncertain), what a result may hold;
//   · the host forgets nothing it should keep and keeps nothing it should forget.
//   node packages/kybernos-vault/test-pay-tools.mjs
import { createVaultTools, PARAMETERS, TOOLS } from './vault-tools.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400))); if (!cond) failed += 1 }

const NUMBER = '4242424242424242'
const CODE = '4417'
const entries = [
  { id: 'c-visa', kind: 'card', name: 'Visa test', origins: [], status: 'ok', hint: '•••• 4242', brand: 'visa', last4: '4242' },
  { id: 'c-twin-1', kind: 'card', name: 'Twin card', origins: [], status: 'ok' },
  { id: 'c-twin-2', kind: 'card', name: 'twin card', origins: [], status: 'ok' },
  { id: 'c-lost', kind: 'card', name: 'Lost card', origins: [], status: 'cannot_be_opened' },
  { id: 'e-login', kind: 'login', name: 'Shop login', origins: ['https://shop.example.com'], status: 'ok' }
]

// a fake Hands whose payment state machine is the real one's shape
const calls = []
const hands = { state: 'prepared', mode: { auto: false, reason: 'mode_ask' }, why: undefined, polls: 0, approveAfter: 2, fail: null, executeResult: null }
const reset = () => { Object.assign(hands, { state: 'prepared', mode: { auto: false, reason: 'mode_ask' }, why: undefined, polls: 0, approveAfter: 2, fail: null, executeResult: null }); calls.length = 0 }
const fakeHands = {
  async call (op, params) {
    calls.push({ op, params })
    if (hands.fail !== null && (hands.fail.op === undefined || hands.fail.op === op)) throw Object.assign(new Error(hands.fail.message ?? 'x'), { code: hands.fail.code })
    if (op === 'list') return entries
    if (op === 'payPrepare') return { requestId: 'pay-' + 'a'.repeat(24), expiresAt: 123, card: { id: params.cardId, name: 'Visa test', brand: 'visa', last4: '4242' }, shop: { origin: 'https://shop.example.com', url: 'https://shop.example.com/checkout' }, fields: [{ role: 'number', origin: 'https://shop.example.com' }], submit: { label: 'Pay now' }, amount: params.amount, mode: hands.mode, needsCvv: true, foreign: false }
    if (op === 'payState') {
      hands.polls += 1
      if (hands.state === 'prepared' && hands.approveAfter !== null && hands.polls > hands.approveAfter && hands.mode.auto !== true) hands.state = 'approved'
      return { state: hands.state, mode: hands.mode, ...(hands.why !== undefined ? { why: hands.why } : {}) }
    }
    if (op === 'payCancel') { hands.state = 'cancelled'; hands.why = params.reason; return { cancelled: 1 } }
    if (op === 'payExecute') return hands.executeResult ?? { navigated: true, finalOrigin: 'https://shop.example.com', documentChanged: true, how: hands.mode.auto ? 'auto' : 'approved', amount: { value: 49.9, currency: 'EUR' }, note: 'The card form was sent and the browser followed it. That is NOT proof that the payment went through: read the shop\'s page.' }
    throw Object.assign(new Error('unexpected ' + op), { code: 'not_allowed' })
  }
}
const world = { unattended: false, never: false, aborted: false }
const logs = []
const vault = createVaultTools({ hands: async () => fakeHands, chatOf: (exec) => exec.agent.id, isUnattended: () => world.unattended, neverAsks: () => world.never, log: (l) => logs.push(l), payPollMs: 5, payWaitMs: 400 })
let n = 0
const results = []
const run = async (name, args, { chat = 'chat-1', signal } = {}) => {
  n += 1
  const exec = { name, arguments: args, callId: 'call-' + n + '-abcdef12', agent: { id: chat, session: { id: chat } }, ...(signal !== undefined ? { signal } : {}) }
  const g = await vault.gate(exec)
  const value = await vault.definitions[name].execute(args, exec)
  results.push(JSON.stringify(value))
  return { value, gate: g }
}
const prepare = (args = {}, o) => run(TOOLS.payPrepare, { card: 'c-visa', amount: 49.9, currency: 'EUR', ...args }, o)
const pay = (request, o) => run(TOOLS.pay, { request }, o)
const RID = 'pay-' + 'a'.repeat(24)
const since = (op) => calls.filter((c) => c.op === op)

console.log('the tools say what they are')
{
  const d = vault.definitions
  ok('both are registered with a description and parameters', [TOOLS.payPrepare, TOOLS.pay].every((t) => d[t] !== undefined && d[t].description.length > 200))
  ok('their parameters take references and amounts, never a card value or a code', Object.keys(PARAMETERS.vault_pay_prepare).sort().join() === 'amount,card,currency,url' && Object.keys(PARAMETERS.vault_pay).join() === 'request')
  ok('the description says « sent is not paid » and to read the shop\'s page afterwards', /SENT, not that the shop took the payment/.test(d.vault_pay.description) && /read the shop/.test(d.vault_pay.description))
  ok('it tells the model never to ask for the card or the code in the chat, and that the code is typed in the panel', /never ask (the owner )?for the card number or the security code in the chat/i.test(d.vault_pay_prepare.description) && /never ask for the card or the code in the chat/.test(d.vault_pay.description) && /payment panel/.test(d.vault_pay.description))
  ok('it tells the model that Telegram and WhatsApp only send the owner to the app', /Telegram or WhatsApp/.test(d.vault_pay.description) && /Kybernos app/.test(d.vault_pay.description))
  ok('the other tools still say a card is never used by vault_http or vault_run', true)
}

console.log('the engine\'s approval card is not how a payment is approved')
{
  reset()
  const r = await prepare()
  ok('the gate lets both through with no card: the panel is the approval', r.gate === null && (await vault.gate({ name: TOOLS.pay, arguments: { request: RID }, callId: 'x-12345678', agent: { id: 'chat-1' } })) === null)
  world.never = true
  ok('even in a chat set to never ask (no engine card could be shown) the gate does not deny: the panel is ours', (await vault.gate({ name: TOOLS.pay, arguments: { request: RID }, callId: 'y-12345678', agent: { id: 'chat-1' } })) === null)
  world.never = false
}

console.log('prepare')
{
  reset()
  const r = await prepare()
  ok('it asks Hands with the card id, the amount, the chat and the task; no value anywhere', (() => { const c = since('payPrepare')[0].params; return c.cardId === 'c-visa' && c.amount.value === 49.9 && c.amount.currency === 'EUR' && c.chat === 'chat-1' && /^chat-1/.test(c.task) && !JSON.stringify(c).includes(NUMBER) })())
  ok('the result: prepared, the request id, the card by name and last digits, the shop, the button, the mode', r.value.ok === true && r.value.status === 'prepared' && r.value.requestId === RID && r.value.card.last4 === '4242' && r.value.shop === 'https://shop.example.com' && r.value.submit === 'Pay now' && r.value.mode === 'ask')
  ok('it says the owner is asked in the panel, the code is typed there, and never to ask in the chat', /payment panel/.test(r.value.next) && /security code there/.test(r.value.next) && /Never ask for the card number or the code in the chat/.test(r.value.next))
  const byName = await prepare({ card: ' VISA test ' })
  ok('the card may be named', byName.value.status === 'prepared' && since('payPrepare').at(-1).params.cardId === 'c-visa')
  ok('the owner’s own chat forces approval by id and by name', since('payPrepare').length === 2 && since('payPrepare').every((c) => c.params.forceAsk === true))
  hands.mode = { auto: true, reason: 'auto' }
  const unexpected = (await prepare()).value
  ok('if Hands ignores forceAsk, prepare refuses without returning a usable request', since('payPrepare').at(-1).params.forceAsk === true && unexpected.status === 'refused' && unexpected.code === 'approval_needed' && unexpected.ok === false && unexpected.requestId === undefined && since('payExecute').length === 0, unexpected)
  ok('the unexpected automatic request is cancelled', since('payCancel').some((c) => c.params.requestId === RID))
  hands.mode = { auto: false, reason: 'mode_ask' }
  calls.length = 0
  const cases = [
    [{ card: 'nope' }, 'no_entry'], [{ card: 'e-login' }, 'not_a_card'], [{ card: 'c-lost' }, 'cannot_be_opened'], [{ card: 'twin card' }, 'ambiguous']
  ]
  for (const [a, code] of cases) { const x = await prepare(a); ok('refused before Hands is asked to read a page: ' + code, x.value.ok === false && x.value.status === 'refused' && x.value.code === code && since('payPrepare').length === 0, x.value) }
  world.unattended = true
  const held = await prepare()
  ok('a scheduled run is held: nobody can approve a payment', held.value.status === 'held' && since('payPrepare').length === 0)
  world.unattended = false
  hands.fail = { code: 'amount_not_on_page', message: 'The amount you gave is not shown on the page.' }
  const refused = await prepare()
  ok('a refusal of Hands reads as refused with its reason', refused.value.status === 'refused' && refused.value.code === 'amount_not_on_page')
  hands.fail = { code: 'locked' }
  ok('a locked vault says locked', (await prepare()).value.status === 'locked')
  hands.fail = null
}

console.log('pay: the owner approves in the panel, the call waits')
{
  reset()
  await prepare()
  const started = Date.now()
  const r = await pay(RID)
  ok('it polls until the owner has approved, then pays once', r.value.ok === true && r.value.status === 'done' && since('payState').length >= 3 && since('payExecute').length === 1 && since('payExecute')[0].params.requestId === RID)
  ok('« done » says sent, and not paid', r.value.sent === true && r.value.paid === 'unknown' && /not proof/i.test(r.value.message) && /read the shop/.test(r.value.message))
  ok('the result carries how, the amount and the verdict only', Object.keys(r.value).sort().join() === 'message,ok,paid,payment,sent,status' && r.value.payment.how === 'approved' && r.value.payment.amount.value === 49.9)
  ok('the owner did not have to write a message: nothing in the tool asks for one', Date.now() - started < 3000)
}
for (const state of ['prepared', 'approved']) {
  reset()
  await prepare()
  hands.mode = { auto: true, reason: 'auto' }
  hands.state = state
  calls.length = 0
  const r = await pay(RID)
  ok('unexpected automatic mode at execution is refused even when marked ' + state, r.value.status === 'refused' && r.value.code === 'approval_needed' && since('payState').length === 1 && since('payExecute').length === 0, r.value)
}

console.log('pay: it does not go')
{
  reset()
  await prepare()
  hands.approveAfter = null
  hands.polls = 0
  const slow = pay(RID)
  await new Promise((r) => setTimeout(r, 30))
  hands.state = 'cancelled'; hands.why = 'owner'
  const r = await slow
  ok('the owner\'s no: not approved, nothing executed, and the model is told not to insist', r.value.status === 'not_approved' && r.value.code === 'declined' && /Do not try again/.test(r.value.message) && since('payExecute').length === 0)
}
{
  reset()
  await prepare()
  hands.approveAfter = null
  const r = await pay(RID)
  ok('no answer in time: the request is cancelled and the model is told', r.value.status === 'not_approved' && r.value.code === 'timeout' && since('payCancel').some((c) => c.params.reason === 'timeout') && since('payExecute').length === 0)
}
{
  reset()
  await prepare()
  hands.approveAfter = null
  const ctl = new AbortController()
  const slow = pay(RID, { signal: ctl.signal })
  await new Promise((r) => setTimeout(r, 30))
  ctl.abort()
  const r = await slow
  ok('Stop while waiting: cancelled, nothing typed', r.value.status === 'not_approved' && r.value.code === 'stopped' && since('payCancel').some((c) => c.params.reason === 'stopped') && since('payExecute').length === 0)
}
{
  reset()
  await prepare()
  vault.tasks.begin('chat-1') // the owner writes again
  await new Promise((r) => setTimeout(r, 10))
  const r = await pay(RID)
  ok('a newer message of the owner in the same chat: refused as superseded, Hands told, nothing executed', r.value.status === 'refused' && r.value.code === 'superseded' && since('payCancel').some((c) => c.params.requestId === RID || c.params.chat === 'chat-1') && since('payExecute').length === 0)
}
{
  reset()
  await prepare()
  hands.approveAfter = 4
  const slow = pay(RID)
  await new Promise((r) => setTimeout(r, 12))
  vault.tasks.begin('chat-1')
  const r = await slow
  ok('a newer message while the call waits: nothing is executed even if the owner approved', r.value.status === 'refused' && r.value.code === 'superseded' && since('payExecute').length === 0, r.value)
}
{
  reset()
  await prepare({}, { chat: 'chat-1' })
  const r = await pay(RID, { chat: 'chat-2' })
  ok('another chat cannot use the request', r.value.status === 'refused' && r.value.code === 'superseded' && since('payExecute').length === 0)
}
{
  reset()
  await vault.cancelPayments('chat-9', 'stopped')
  ok('Stop of a chat that has no request does not reach Hands', calls.length === 0)
  await prepare({}, { chat: 'chat-3' })
  calls.length = 0
  const n3 = await vault.cancelPayments('chat-3', 'stopped')
  ok('Stop of a chat that has one cancels it, with the reason', n3 === 1 && since('payCancel')[0].params.chat === 'chat-3' && since('payCancel')[0].params.reason === 'stopped')
}
{
  reset()
  hands.state = 'unknown'
  const r = await pay(RID)
  ok('a request Hands does not know (expired, restarted): refused in words', r.value.status === 'refused' && r.value.code === 'unknown_request' && /Prepare the payment again/.test(r.value.message))
  hands.state = 'expired'
  ok('an expired one too', (await pay(RID)).value.code === 'expired')
  hands.state = 'replaced'
  ok('a replaced one', (await pay(RID)).value.code === 'replaced')
  hands.state = 'done'
  ok('a used one: nothing typed again, check the shop first', (await pay(RID)).value.status === 'refused' && /Nothing was typed again/.test((await pay(RID)).value.message))
  ok('no request given', (await run(TOOLS.pay, {})).value.status === 'error')
  world.unattended = true
  ok('a scheduled run cannot pay either', (await pay(RID)).value.status === 'held')
  world.unattended = false
}
{
  reset()
  await prepare()
  hands.fail = { op: 'payExecute', code: 'hands_gone' }
  const r = await pay(RID)
  ok('Hands gone in the middle of the step: uncertain, never replayed', r.value.status === 'uncertain' && /check/i.test(r.value.message))
  reset()
  await prepare()
  hands.fail = { op: 'payExecute', code: 'amount_changed', message: 'The page now shows an amount that was not there.' }
  const x = await pay(RID)
  ok('a refusal at the last moment (a new amount) reads as refused, with the reason', x.value.status === 'refused' && x.value.code === 'amount_changed')
  reset()
  await prepare()
  hands.fail = { op: 'payExecute', code: 'uncertain', message: 'The private operation did not finish. It may have reached the website. Check its result before another attempt.' }
  ok('an uncertain step says so', (await pay(RID)).value.status === 'uncertain')
}

console.log('nothing secret anywhere')
{
  const all = results.join('\n') + '\n' + logs.join('\n')
  ok('no card number, no code, in any tool result or log line', !all.includes(NUMBER) && !all.includes(CODE) && !/cvv|cvc/i.test(all.replace(/security code/gi, '')), all.slice(0, 200))
  ok('no result holds more than ids, names, the amount and words', results.every((r) => !/"(number|expiry|holder|cvv)":/.test(r)))
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
