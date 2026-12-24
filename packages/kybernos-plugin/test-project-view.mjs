import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { makeDemo } from './launcher/demos.js'
import { parseView, proposeView, localView } from './project-view.mjs'

const input = { table: 'Projets', text: 'Liste les projets à risque, triés par budget décroissant.' }
const selection = { provider: 'fixture', model: 'fixture' }

test('only the view request reaches the selected model, never records or discussions', async () => {
  let call
  const llm = { async * stream (args) {
    call = args
    yield { type: 'text-delta', text: '{"name":"Suivi",' }
    yield { type: 'text-delta', text: '"filters":[["statut","=","À risque"]]}' }
  } }
  const result = await proposeView({ input: { ...input, records: ['secret1'], chat: 'secret2' }, llm, selection })
  assert.deepEqual(result, { ok: true, patch: { name: 'Suivi', filters: [['statut', '=', 'À risque']] } })
  assert.equal(call.purpose, 'kybernos-project-view')
  assert.equal(Object.hasOwn(call, 'sessionId'), false)
  assert.ok(call.messages[0].content[0].text.includes(input.text))
  assert.doesNotMatch(JSON.stringify(call), /secret[12]/)
})

test('OpenCode receives a fresh routing identity, never one supplied by the frame', async () => {
  const ids = new Set()
  const llm = { async * stream ({ sessionId }) {
    if (!sessionId) yield { type: 'finish', reason: { kind: 'error' } }
    else {
      ids.add(sessionId)
      yield { type: 'text-delta', text: '{"sort":[["date",1]]}' }
    }
  } }
  for (const provider of ['opencode-go', 'opencode-go', 'opencode']) {
    const result = await proposeView({ input: { ...input, sessionId: 'private' }, llm, selection: { provider, model: 'fixture' } })
    assert.deepEqual(result, { ok: true, patch: { sort: [['date', 1]] } })
  }
  assert.equal(ids.size, 3)
  assert.ok(!ids.has('private'))
})

test('invalid responses and requests cannot trigger local interpretation or a save', async () => {
  const llm = { async * stream () { yield { type: 'text-delta', text: '{"mode":0,"save":true}' } } }
  assert.equal((await proposeView({ input, selection, llm })).error, 'unsupported')
  assert.equal((await proposeView({ input })).error, 'no-model')
  for (const bad of [null, { ...input, table: '__proto__' }, { ...input, text: 'X'.repeat(701) }]) assert.equal((await proposeView({ input: bad })).error, 'invalid')
})

test('view schema rejects unknown fields, duplicates, impossible dates and mutations', () => {
  for (const patch of [{}, { name: 'a' }, { mode: 2 }, { name: '<img>', mode: 0 }, { name: ' ', mode: 1 }, { group: 'nom' }, { cols: ['nom', 'nom'] }, { cols: ['statut'] }, { sort: [['date', 0]] }, { sort: [['date', 1], ['date', -1]] }, { filters: [['statut', '=', 'unknown']] }, { filters: [['date', '>', '2027-02-29']] }, { filters: [['progress', '<', 101]] }, { filters: [['private', '=', 'x']] }, { filters: [['nom', '=', {}]] }, { mode: 0, records: [] }]) assert.equal(parseView(JSON.stringify(patch), 'Projets'), null)
  assert.equal(parseView('{"__proto__":{},"mode":0}', 'Projets'), null)
  assert.equal(parseView('{"sort":[["budget",1]]}', 'Tâches'), null)
  assert.deepEqual(parseView('{"filters":[["date",">","2028-02-29"]]}', 'Projets').filters[0], ['date', '>', '2028-02-29'])
})

test('explicit local mode handles both examples and rejects ambiguous changes', async () => {
  const result = await proposeView({ input: { ...input, local: true } })
  assert.equal(result.local, true)
  assert.deepEqual(result.patch.sort, [['budget', -1]])
  assert.deepEqual(result.patch.filters, [['statut', '=', 'À risque']])
  const tasks = text => localView({ table: 'Tâches', text })
  const cards = tasks('Montre les tâches bloquées en cartes, triées par échéance.')
  assert.equal(cards.mode, 5)
  assert.deepEqual(cards.sort, [['date', 1]])
  assert.deepEqual(cards.filters, [['statut', '=', 'Bloqué']])
  assert.deepEqual(tasks('Tâches finies').filters, [['statut', '=', 'Fini']])
  assert.equal(tasks('Supprime les tâches bloquées'), null)
  assert.equal(tasks('Tâches finies ou bloquées'), null)
})

test('only valid nonlocal requests consult Kaby, without frame overrides or chat history', async () => {
  const seen = []
  const selectModel = text => { seen.push(text); return selection }
  const llm = { async * stream ({ provider, model }) {
    seen.push({ provider, model })
    yield { type: 'text-delta', text: '{"mode":5}' }
  } }
  for (const data of [null, { ...input, local: true }, { ...input, provider: 'other', model: 'other', chat: 'secret' }]) {
    await proposeView({ input: data, llm, selectModel })
  }
  assert.deepEqual(seen, [input.text, selection])
  assert.equal((await proposeView({ input, llm, selectModel: () => null, selection })).error, 'no-model')
})

test('one bounded Flash retry on failure, never on a rejected patch', async () => {
  const calls = []
  const selectModel = (text, key) => {
    assert.deepEqual(key, ['opencode-go/deepseek-v4.1-flash', 'kybernos/deepseek-v4.1-flash'])
    return { ...selection, fallback: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } }
  }
  const llm = { async * stream (args) {
    calls.push(args)
    if (calls.length === 1) throw Error('unavailable')
    yield { type: 'text-delta', text: calls.length === 2 ? '{"mode":5}' : '{"save":true}' }
  } }
  assert.deepEqual(await proposeView({ input, llm, selectModel }), { ok: true, patch: { mode: 5 } })
  assert.equal((await proposeView({ input, llm, selectModel })).error, 'unsupported')
  assert.deepEqual(calls.map(x => x.model), ['fixture', 'deepseek-v4.1-flash', 'fixture'])
  assert.deepEqual(calls[0].messages, calls[1].messages)
  assert.ok(calls[1].sessionId)
})

const turn = () => new Promise(resolve => setImmediate(resolve))

/** The real message handler of the launcher, with a stand-in React, window and fetch. Each fetch settles only when the test says so, even once aborted. */
function launcher (t) {
  const calls = [], refs = [], effects = []
  let listen
  t.mock.method(globalThis, 'fetch', (url, options) => {
    if (url !== '/kybernos/project/view') return Promise.resolve(new Response(''))
    return new Promise((resolve, reject) => calls.push({
      signal: options.signal, body: JSON.parse(options.body), reject,
      answer: result => resolve({ status: 200, json: async () => result })
    }))
  })
  globalThis.window = { addEventListener: (_, fn) => { listen = fn }, removeEventListener () {} }
  globalThis.document = { body: { hasAttribute: () => false } }
  const React = {
    createElement: () => null,
    useState: value => [value, () => {}],
    useRef: current => { const ref = { current }; refs.push(ref); return ref },
    useEffect: fn => effects.push(fn)
  }
  makeDemo({ React, kbe: en => en })({ id: 'projects', close () {}, open () {} })
  const contentWindow = {}
  refs[0].current = { contentWindow } // the frame
  const stop = effects[0]()
  t.after(async () => {
    stop()
    for (const call of calls) call.reject(Error('aborted'))
    await turn()
    delete globalThis.window; delete globalThis.document
  })
  const send = (data, ports = [], source = contentWindow) => listen({ source, data, ports })
  const ask = call => {
    const got = []
    send({ kbView: true, ...input, local: false, call }, [{ postMessage: x => got.push(x), close () {} }])
    return got
  }
  return { calls, send, ask, stop }
}

for (const late of ['reject', 'answer']) {
  test(`a cancelled view request frees the lock at once and never disturbs the next one (late ${late})`, async t => {
    const { calls, send, ask } = launcher(t)
    const first = ask(1)
    assert.deepEqual(ask(2), [{ ok: false, error: 'busy' }], 'a duplicate is still refused')
    send({ kbViewCancel: 2 })
    send({ kbViewCancel: 1 }, [], {})
    assert.equal(calls[0].signal.aborted, false, 'neither a refused duplicate nor another window cancels the call')

    send({ kbViewCancel: 1 })
    assert.equal(calls[0].signal.aborted, true)
    const third = ask(3)
    assert.equal(calls.length, 2, 'the next request starts before the old one settles')

    calls[0][late](late === 'answer' ? { ok: true, patch: { mode: 0 } } : Error('aborted'))
    await turn()
    send({ kbViewCancel: 1 })
    assert.deepEqual(first, [])
    assert.equal(calls[1].signal.aborted, false)
    assert.deepEqual(ask(4), [{ ok: false, error: 'busy' }], 'the lock belongs to the running call')

    calls[1].answer({ ok: true, patch: { mode: 5 } })
    await turn()
    assert.deepEqual(third, [{ patch: { mode: 5 }, local: false }])
    send({ kbViewCancel: 3 })
    ask(5)
    assert.equal(calls.length, 3, 'a finished call frees the lock')
  })
}

test('leaving the module aborts the running view request', t => {
  const { calls, ask, stop } = launcher(t)
  ask(1)
  stop()
  assert.equal(calls[0].signal.aborted, true)
})

test('closing the real dialog while Kaby works lets a new one ask immediately', async t => {
  const { calls, send } = launcher(t)
  const source = await readFile(new URL('./launcher/demo/projects.html', import.meta.url), 'utf8')
  const start = source.indexOf('let viewCalls = 0'), end = source.indexOf('function listHTML()')
  assert.ok(start > 0 && end > start)
  const dialogs = [], posted = []
  const createElement = () => {
    const parts = new Map()
    const dialog = {
      open: false, setAttribute () {}, remove () {}, showModal () { this.open = true },
      // As in a browser, the close event comes after close() has returned.
      close () { this.open = false; queueMicrotask(() => this.onclose()) },
      querySelector (key) {
        if (!parts.has(key)) parts.set(key, { value: '', focus () {}, replaceChildren () {} })
        return parts.get(key)
      }
    }
    dialogs.push(dialog)
    return dialog
  }
  class Channel {
    constructor () {
      this.port1 = { close: () => { this.closed = true } }
      this.port2 = { close () {}, postMessage: data => { if (!this.closed) this.port1.onmessage({ data }) } }
    }
  }
  const frame = vm.createContext({
    panel: '', table: input.table, v: { name: 'Toutes' }, draw () {}, isP: () => true, ico: () => '', esc: String, cp: structuredClone,
    document: { createElement, body: { append () {} } }, MessageChannel: Channel, setTimeout, clearTimeout,
    parent: { postMessage: (data, _, ports) => { posted.push(Object.keys(data)[0]); send(data, ports) } }
  })
  vm.runInContext(source.slice(start, end), frame)
  const open = () => {
    frame.askView()
    const dialog = dialogs.at(-1)
    dialog.querySelector('#ai-text').value = input.text
    dialog.querySelector('#ai-ask').onclick()
    return dialog
  }

  const first = open()
  first.querySelector('#ai-close').onclick()
  const second = open()
  assert.equal(calls[0].signal.aborted, true)
  assert.equal(calls.length, 2)
  calls[0].reject(Error('aborted'))
  await turn()
  assert.equal(calls[1].signal.aborted, false)

  second.close() // Escape: only the close event tells
  await turn()
  assert.equal(calls[1].signal.aborted, true)
  const third = open()
  assert.equal(calls.length, 3)
  calls[2].answer({ error: 'unsupported' })
  await turn()
  assert.match(third.querySelector('#ai-status').textContent, /non reconnue/)
  assert.equal(third.querySelector('#ai-ask').disabled, false)
  assert.deepEqual([...new Set(posted)], ['kbView', 'kbViewCancel'])
})

test('host checks origin and session before reading a bounded request', async () => {
  const code = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const route = code.split("path: '/kybernos/project/view'")[1].split('kybernos: propose a Project view')[0]
  assert.match(route, /kybernos\/text-model/)
  assert.doesNotMatch(route, /agentDefaultModel/)
  assert.match(route, /req.method !== 'POST'[\s\S]+sameOriginStrict\(req\)[\s\S]+writeRefused\(req, res\)[\s\S]+readJsonBody\(req, 4096\)[\s\S]+await proposeView/)
})
