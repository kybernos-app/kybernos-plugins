// One call through the whole protection, with fakes: what the provider reads, what the chat reads, and every way the reading of names fails.
import { HELD, ORIGINAL, createProtection } from './protect.mjs'
import { providerReader, staysHere } from './local-route.mjs'
import { createNames } from './index.js'
import { EngineError } from './ollama-engine.mjs'

const alive = setInterval(() => {}, 1000) // the time limits do not keep a process alive by themselves
let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
const user = (text) => ({ role: 'user', content: [{ type: 'text', text }] })
const call = (messages, more = {}) => Object.freeze({ provider: 'cloud', model: 'm', sessionId: 's', tools: [], messages: Object.freeze(messages), ...more })
const find = (people) => async (text) => people.flatMap((p) => [...text.matchAll(new RegExp(p, 'g'))].map((m) => ({ kind: 'person', start: m.index, end: m.index + p.length })))
/** The engine: a masked call goes through the same listener again before it reaches the provider. */
const world = (more = {}) => {
  const logs = []
  const sent = []
  const p = createProtection({ isLocal: async (o) => o.provider === 'ollama', names: { find: find(['Ana Ruiz', 'Paul Petit']) }, log: (l) => logs.push(l), ...more })
  const answer = more.answer ?? ((o) => 'You said: ' + o.messages.at(-1).content[0].text)
  const stream = (o) => p.onStream(o, () => (async function * () { sent.push(o); yield { type: 'text-delta', index: 0, text: answer(o) }; yield { type: 'finish', reason: { kind: 'stop' } } })(), stream)
  const say = async (o) => { let t = ''; for await (const c of stream(o)) if (c.type === 'text-delta') t += c.text; return t }
  return { p, say, sent, logs }
}
{
  const w = world()
  const first = [user('Write to Ana Ruiz at ana@example.com')]
  const c = call(first, { signal: new AbortController().signal })
  const said = await w.say(c)
  ok('the provider reads tags, the chat reads the real values', w.sent[0].messages[0].content[0].text === 'Write to [PERSON_1] at [EMAIL_1]' && said === 'You said: Write to Ana Ruiz at ana@example.com', said)
  ok('the masked call carries the real one for the listeners that judge, and nothing a provider could copy', w.sent[0][ORIGINAL] === c && { ...w.sent[0] }[ORIGINAL] === undefined && !JSON.stringify(w.sent[0]).includes('Ruiz'))
  ok('its signal is another one, so the engine’s timeline keeps the real call', w.sent[0].signal !== c.signal && w.sent[0].signal instanceof AbortSignal)
  await w.say(call(first.concat([user('And Paul Petit, then Ana Ruiz')])))
  ok('the next message keeps the tags of the first', w.sent[1].messages[1].content[0].text === 'And [PERSON_2], then [PERSON_1]' && w.sent[1].messages[0].content[0].text === w.sent[0].messages[0].content[0].text)
  ok('the chat’s counts hold no value', JSON.stringify(w.p.chat('s')) === '{"masked":{"person":2,"email":1},"partial":false}', w.p.chat('s'))
  const h = w.p.hidden('s')
  ok('nothing is claimed about a message the app gave no id', JSON.stringify(h.messages) === '{}' && h.all.length === 3 && h.all[0].value === 'Ana Ruiz' && h.all[0].tag === 'PERSON_1' && h.model === 'cloud/m', h)
  ok('no value is logged', w.logs.length === 2 && !/Ruiz|Petit|ana@/.test(w.logs.join()))
  await w.say(call([user('Ana Ruiz')], { provider: 'ollama' }))
  ok('a model of this computer reads the real words', w.sent[2].messages[0].content[0].text === 'Ana Ruiz')
  const plain = call([user('Hello')], { sessionId: 'other' })
  await w.say(plain)
  ok('an ordinary message goes as it is, the same object', w.sent[3] === plain)
  await w.say(call([user('Ana Ruiz')], { sessionId: undefined }))
  ok('a call with no chat (a title) is protected too', w.sent[4].messages[0].content[0].text === '[PERSON_1]')
  ok('the seam hides a text for another plugin', await w.p.maskText('Ana Ruiz, 06 12 34 56 78') === '[PERSON_1], [PHONE_1]')
}
{
  const w = world()
  const mine = (id, text, source) => ({ id, ...user(text), ...(source ? { source: { kind: source } } : {}) })
  const reply = { role: 'assistant', content: [{ type: 'text', text: 'ok' }] }
  const one = [mine('m1', 'Paul Petit and Ana Ruiz, then Paul Petit'), mine('ctx', 'Ana Ruiz', 'runtime-context'), mine('job', 'Ana Ruiz', 'background-task')]
  await w.say(call(one))
  const list = (id) => w.p.hidden('s').messages[id]
  ok('each message of the person keeps what it left without, each value once, in its order; a text of the app is not theirs', list('m1').items.map((x) => x.value + '=' + x.tag).join() === 'Paul Petit=PERSON_1,Ana Ruiz=PERSON_2' && list('ctx') === undefined && list('job') === undefined, w.p.hidden('s').messages)
  await w.say(call(one.concat([reply, mine('m2', 'Hello')])))
  ok('a message with nothing to hide is known, and empty', list('m2').items.length === 0 && list('m1').items.length === 2)
  await w.say(call([mine('old', 'Ana Ruiz'), reply, mine('new', 'Ana Ruiz')], { sessionId: 'again' }))
  const again = w.p.hidden('again').messages
  ok('nothing is claimed about a message sent before this run of the app', again.old === undefined && again.new.items.length === 1)
  await w.say(call([mine('here', 'Ana Ruiz')], { sessionId: 'local', provider: 'ollama' }))
  ok('a chat that stayed on this computer has no list', w.p.hidden('local') === null)
  // « Private data » inside this plugin: it holds the masked call and says so.
  const held = world()
  const gate = (o) => held.p.onStream(o, () => (async function * () { o[HELD]?.(); yield { type: 'finish', reason: { kind: 'stop' } } })(), gate)
  for await (const c of gate(call([mine('h', 'Ana Ruiz')], { sessionId: 'held' }))) void c
  ok('a message that was held did not leave: nothing is said of it', held.p.hidden('held') === null, held.p.hidden('held'))
  await held.say(call([mine('h', 'Ana Ruiz')], { sessionId: 'held' }))
  ok('sent later, it is', held.p.hidden('held').messages.h.items.length === 1 && held.p.hidden('held').all.length === 1)
  let ready = false
  const late = world({ names: { find: async (t) => { if (!ready) throw new Error('x'); return find(['Ana Ruiz'])(t) } } })
  await late.say(call([mine('m', 'Ana Ruiz')])); ready = true; await late.say(call([mine('m', 'Ana Ruiz')]))
  ok('what is said of a message is how it first left, not what would be hidden now', late.p.hidden('s').messages.m.items.length === 0 && late.p.hidden('s').messages.m.partial === true && late.p.hidden('s').all.length === 1)
}
for (const [label, names] of [['no PII-Tracer', null], ['PII-Tracer fails', { find: async () => { throw new Error('x') } }], ['PII-Tracer never answers', { find: () => new Promise(() => {}) }]]) {
  const w = world({ names, budgetMs: 40 })
  const said = await w.say(call([user('Ana Ruiz, ana@example.com')]))
  ok(label + ': the rules work alone, the call goes, and the chat is marked partial', w.sent[0].messages[0].content[0].text === 'Ana Ruiz, [EMAIL_1]' && said.includes('ana@example.com') && w.p.chat('s').partial === true)
}
{
  const read = []
  const w = world({ names: { find: async (t) => { read.push(t); return [] } } })
  const m = [user('one'), { role: 'assistant', content: [{ type: 'text', text: 'two' }] }, { role: 'tool', content: [{ type: 'text', text: 'three' }] }, user('four')]
  await w.say(call(m)); await w.say(call(m.concat([user('five')])))
  ok('the person’s words are read first, and a text is read once', read.join() === 'four,one,three,two,five', read)
}
console.log('local or not')
{
  const p = { ollama: { baseURL: 'http://127.0.0.1:11434/v1' }, gpu: { baseURL: 'http://localhost:3080/x' }, cloud: { baseURL: 'https://api.example.com' }, trap: { baseURL: 'https://127.0.0.1.example.com' }, bare: {} }
  ok('a loopback address stays; a web address, a look-alike, no address and an unknown route leave', staysHere({ provider: 'ollama', model: 'qwen3:4b' }, p) && staysHere({ provider: 'gpu', model: 'x' }, p) && !['cloud', 'trap', 'bare', 'nope'].some((r) => staysHere({ provider: r, model: 'x' }, p)))
  ok('a model Ollama hosts in its cloud leaves', !staysHere({ provider: 'ollama', model: 'glm-5.3:cloud' }, p) && !staysHere({ provider: 'ollama', model: 'gpt-oss:120b-cloud' }, p))
  ok('the profiles are read from the engine’s settings; unreadable settings make every route an online one', (await providerReader(() => ({ describe: async () => [{ ns: 'llm-pi-ai', value: { providers: p } }] }))()).gpu === p.gpu && Object.keys(await providerReader(() => undefined)()).length === 0)
}
console.log('the model that reads names')
{
  let t = 0
  let calls = 0
  const broken = createNames({ heads: {}, now: () => t, locate: () => '/x', model: async () => '/m', engine: { read: async () => { calls++; throw new EngineError('EMBEDDINGS_CHANGED', 'x') }, stop () {} } })
  const tryIt = () => broken.find('a text').then(() => 'read', () => 'failed')
  await tryIt(); await tryIt()
  ok('after a failure the engine is not asked again for a minute, and the state says why', calls === 1 && await broken.state() === 'EMBEDDINGS_CHANGED')
  t = 61000; await tryIt()
  ok('then it is', calls === 2)
  const absent = createNames({ locate: () => { throw new EngineError('OLLAMA_ABSENT', 'x') } })
  ok('no model is said as such', await absent.state() === 'MODEL_ABSENT')
  const { createCapabilities } = await import('../kybernos-modeles-locaux/capabilities.mjs')
  const c = createCapabilities()
  let small = false
  c.provide({ capability: 'pii.detect', id: 'small', rank: 20, ready: () => small, run: async (text) => [{ kind: 'person', start: 0, end: text.length }] })
  let up = false
  const n = createNames({ capabilities: () => c, locate: () => { if (!up) throw new EngineError('OLLAMA_ABSENT', 'x') }, model: async () => '/m', engine: { read: async () => { throw new EngineError('TOOL', 'x') }, stop () {} } })
  ok('« Local models » with nothing installed: MODEL_ABSENT, whatever Ollama is', await n.state() === 'MODEL_ABSENT' && await n.find('Ana').catch((e) => e.code) === 'MODEL_ABSENT')
  up = true
  ok('PII-Tracer, already in Ollama, joins and answers for pii.detect', await n.state() === 'READY' && (await c.best('pii.detect')).id === 'PII-Tracer')
  small = true; n.retry()
  ok('the best one installed answers', (await n.find('Ana Ruiz'))[0].end === 8 && (await c.best('pii.detect')).id === 'small')
  n.stop(); small = false
  ok('switched off, PII-Tracer leaves the list', (await c.list()).length === 1)
}
clearInterval(alive)
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
