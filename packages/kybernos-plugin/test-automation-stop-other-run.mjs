// Stop on one automation's run never cancels another automation's turn in the same chat (bug hunt 2026-12-09, automations-02).
// Two runs share a chat (a home chat, a reminder): the turn going is t1's, t2's message waits in the queue.
//   node packages/kybernos-plugin/test-automation-stop-other-run.mjs
import { createRunGuard, RUN_REQUEST_PREFIX } from './automation-run-guard.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (label, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + label + (cond ? '' : ' — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const REQ_A = RUN_REQUEST_PREFIX + 't1-aaa'
const REQ_B = RUN_REQUEST_PREFIX + 't2-bbb'

const chatOf = (withUpdateQueue) => {
  const chat = { running: true, queue: [{ id: 'qB', rpcId: REQ_B }], cancels: 0, updates: [], timers: new Set() }
  const controller = {
    state: async () => ({ ok: true, value: { running: chat.running, queue: chat.queue.slice(), pendingInput: [] } }),
    wait: (o, signal) => new Promise((resolve, reject) => {
      const t = setInterval(() => {
        if (signal !== undefined && signal.aborted === true) { clearInterval(t); chat.timers.delete(t); reject(new Error('aborted')); return }
        if (chat.running !== true) { clearInterval(t); chat.timers.delete(t); resolve({ ok: true, value: { reason: 'idle' } }) }
      }, 5)
      chat.timers.add(t)
    }),
    cancel: async () => { chat.cancels += 1; setTimeout(() => { chat.running = false }, 10) },
  }
  if (withUpdateQueue) {
    controller.updateQueue = async (o) => {
      chat.updates.push({ id: o.itemId, kind: o.action.kind })
      const i = chat.queue.findIndex((q) => q.id === o.itemId)
      if (i >= 0) chat.queue.splice(i, 1)
    }
  }
  return { chat, controller }
}

console.log('Stop on a queued run that is not watched')
{
  const { chat, controller } = chatOf(true)
  const guard = createRunGuard({ controller: () => controller, pollMs: 6, graceMs: 40, settleMs: 60 })
  guard.begin({ sessionId: 's1', taskId: 't1', requestId: REQ_A, maxMinutes: 1, stopOnPerson: false })
  await sleep(30)
  const answer = await guard.stop('s1', 't2')
  check('the turn going (t1) is not cancelled', chat.cancels === 0, chat.cancels)
  check('t2\'s own queued message is removed', chat.updates.length === 1 && chat.updates[0].id === 'qB' && chat.updates[0].kind === 'remove', chat.updates)
  check('the answer names t2\'s request', answer.ok === true && answer.requestId === REQ_B, answer)
  chat.running = false
  for (const t of chat.timers) clearInterval(t)
}

console.log('Stop on a task with nothing in the chat while another run is watched')
{
  const { chat, controller } = chatOf(true)
  chat.queue = []
  const guard = createRunGuard({ controller: () => controller, pollMs: 6, graceMs: 40, settleMs: 60 })
  guard.begin({ sessionId: 's1', taskId: 't1', requestId: REQ_A, maxMinutes: 1, stopOnPerson: false })
  await sleep(30)
  const answer = await guard.stop('s1', 't3')
  check('nothing is cancelled and the answer is « not running »', chat.cancels === 0 && answer.ok === false && answer.error === 'not running', { cancels: chat.cancels, answer })
  chat.running = false
  for (const t of chat.timers) clearInterval(t)
}

console.log('An engine without updateQueue, Stop on a watched run still queued')
{
  const { chat, controller } = chatOf(false)
  const guard = createRunGuard({ controller: () => controller, pollMs: 6, graceMs: 40, settleMs: 60 })
  guard.begin({ sessionId: 's1', taskId: 't1', requestId: REQ_A, maxMinutes: 1, stopOnPerson: false })
  await sleep(20)
  guard.begin({ sessionId: 's1', taskId: 't2', requestId: REQ_B, maxMinutes: 1, stopOnPerson: false })
  await sleep(20)
  const answer = await guard.stop('s1', 't2')
  check('the turn going (t1) is not cancelled', chat.cancels === 0, chat.cancels)
  check('the answer says the run is only queued', answer.ok === false && answer.error === 'queued', answer)
  chat.running = false
  for (const t of chat.timers) clearInterval(t)
}

console.log('The single-run case still works: Stop on the only run going, not watched')
{
  const { chat, controller } = chatOf(true)
  chat.queue = []
  const guard = createRunGuard({ controller: () => controller, pollMs: 6, graceMs: 40, settleMs: 60 })
  const answer = await guard.stop('s1', 't1')
  check('the turn is cancelled', chat.cancels === 1 && answer.ok === true, { cancels: chat.cancels, answer })
}

console.log('Stop on the run going, watched as its own task')
{
  const { chat, controller } = chatOf(true)
  chat.queue = []
  const guard = createRunGuard({ controller: () => controller, pollMs: 6, graceMs: 40, settleMs: 60 })
  const why = guard.begin({ sessionId: 's1', taskId: 't1', requestId: REQ_A, maxMinutes: 1, stopOnPerson: false })
  await sleep(30)
  const answer = await guard.stop('s1', 't1')
  const ended = await Promise.race([why, sleep(1000).then(() => 'still going')])
  check('it is cancelled and its watch ends « stopped »', chat.cancels === 1 && answer.ok === true && answer.requestId === REQ_A && ended === 'stopped', { cancels: chat.cancels, answer, ended })
}

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
