// A connection given to an agent or a team is answered BY it (KPM R23-103: it used to be a name on the page while Kaby answered): what its conversation is told, a conversation of its
// own per agent, its model, and Kaby when the team is gone.   node packages/kybernos-kyber/test-local-agents.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TMP = mkdtempSync(join(tmpdir(), 'kbky-agents-'))
process.env.DSH_HOME = join(TMP, 'dsh')
const { agentChoices, agentOf, agentText, mountAgentText, AGENT_CHUNK } = await import('./local-agents.mjs')
const { conversationOf, runTurn, turnsFacade } = await import('./local-turns.mjs')
const { createStore } = await import('./local-store.mjs')
const { createConnections } = await import('./local-connections.mjs')
const { say } = await import('./local-words.mjs')

let fail = 0
const ok = (n, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + n + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const SEAM = Symbol.for('kybernos.agentTeams')
const TEAMS = {
  shop: {
    id: 'shop', name: 'Shop team', mission: 'Answer the customers.', skills: ['returns'], file: '/h/kybers/shop/kyber.yml',
    roles: [
      { id: 'boss', kind: 'lead', provider: 'p1', model: 'm1', prompt: 'You decide.' },
      { id: 'writer', kind: 'writer', provider: 'p2', model: 'm2', prompt: 'You write.' },
      { id: 'checker', kind: 'reviewer', provider: null, model: null, prompt: 'x'.repeat(40000) },
    ],
    stages: [{ id: 'draft', roles: ['writer'], gate: false }, { id: 'check', roles: ['checker'], gate: true }],
  },
  solo: { id: 'solo', name: 'Solo', mission: '', skills: [], file: '/h/kybers/solo/kyber.yml', roles: [{ id: 'me', kind: 'writer', provider: 'p3', model: 'm3', prompt: 'You are a poet.' }], stages: [] },
}
const teams = { ...TEAMS }
globalThis[SEAM] = { version: 1, list: () => Object.values(teams).map((t) => ({ id: t.id, name: t.name, members: t.roles.length, color: '#f60' })), resolve: (id) => teams[id] ?? null }

console.log('who answers')
{
  ok('Kaby is told nothing more, and keeps the person\'s own model', agentOf('kaby').text === '' && agentOf('kaby').route === null && agentOf(undefined).id === 'kaby')
  const shop = agentOf('shop')
  ok('a team answers under its name, on its lead\'s model', shop.id === 'shop' && shop.name === 'Shop team' && shop.route.provider === 'p1' && shop.route.model === 'm1')
  for (const part of ['« Shop team »', 'you lead it', 'Answer the customers.', 'You decide.', 'returns', 'writer', 'provider p2, model m2', 'You write.', 'subagent tool', 'draft (writer)', 'the person says yes before it goes on']) ok('the team\'s conversation is told: ' + part, shop.text.includes(part))
  ok('the lead is not one of the roles to start', !shop.text.includes('- boss'))
  ok('very long instructions are cut, with the file that has the rest', shop.text.length < 26000 && shop.text.includes('the rest is in /h/kybers/shop/kyber.yml'), String(shop.text.length))
  const solo = agentOf('solo')
  ok('an agent alone answers itself: no team to lead', solo.text.includes('You are a poet.') && !solo.text.includes('subagent') && solo.route.model === 'm3')
  const gone = agentOf('deleted')
  ok('a team that is gone: Kaby answers, and it is said', gone.id === 'kaby' && gone.name === 'Kaby' && gone.gone === true && gone.text === '')
  ok('the choices are the teams, never Kaby twice', agentChoices().map((a) => a.id).join() === 'shop,solo' && agentChoices()[0].members === 3)
  ok('the text is safe on a team without skills or stages', typeof agentText({ ...TEAMS.solo }) === 'string')
}

console.log('a conversation per agent')
{
  const store = createStore({ home: () => join(TMP, 'h1') })
  store.patch({ session: 'session-old' })
  const conv = conversationOf(store)
  ok('a conversation kept before agents existed is Kaby\'s', conv.get('kaby') === 'session-old' && conv.get('shop') === null)
  const made = []
  const models = []
  const engine = {
    create: async () => { const id = 'session-' + (made.length + 1); made.push(id); return id }, exists: async () => true, askFirst: () => ({ ok: true }),
    prompt: async () => true, state: async () => ({ running: false, queue: [], pendingInput: [] }), events: async () => [], model: async (id, r) => { models.push(id + ':' + r.provider + '/' + r.model); return true },
  }
  const turn = (agent) => runTurn({ facade: () => engine, agent: agentOf(agent), session: conv, send: async () => {}, say: (k, v) => say(k, 'en', v), text: 'hi', sleep: async () => {}, pollMs: 1, quietMs: 1, gapMs: 0, now: (() => { let t = 0; return () => (t += 60000) })() })
  await turn('kaby')
  ok('Kaby goes on in the same conversation, no model touched', made.length === 0 && models.length === 0)
  await turn('shop')
  ok('given to a team, a new conversation opens on the team\'s model', made.length === 1 && conv.get('shop') === 'session-1' && conv.get('kaby') === null && models.join() === 'session-1:p1/m1')
  await turn('shop')
  ok('and it goes on in it', made.length === 1 && models.length === 1)
  teams.shop = { ...TEAMS.shop, roles: [{ ...TEAMS.shop.roles[0], reasoningEffort: 'high' }, ...TEAMS.shop.roles.slice(1)] }
  await turn('shop'); await turn('shop')
  ok('a level the person changed since is given once, in the same conversation', made.length === 1 && models.length === 2 && JSON.parse(conv.route()).reasoningEffort === 'high')
  teams.shop = TEAMS.shop
}

console.log('the conversation is told who it is')
{
  const home = join(TMP, 'h2')
  const conns = createConnections({ home: () => home, facade: () => null, newId: () => 'a1' })
  const { id } = conns.add('telegram')
  conns.runner(id).store.patch({ session: 'session-shop', agent: 'shop' })
  ok('the agent of a connection\'s conversation is known', conns.agentOfSession('session-shop') === 'shop')
  ok('another chat of this DSH is none of ours', conns.agentOfSession('session-mine') === null && conns.agentOfSession('') === null)
  let chunk = null
  mountAgentText({ inject: (names, fn) => fn({ systemPrompt: { context: (c) => { chunk = c } } }) }, (sid) => conns.agentOfSession(sid))
  const told = (sid) => chunk.text({ agent: { session: { id: sid } } })
  ok('the block is mounted, its braces kept literal', chunk.name === AGENT_CHUNK && chunk.interpolate === false)
  ok('the team\'s conversation gets it, no other chat does', told('session-shop').includes('Shop team') && told('session-mine') === '' && chunk.text({}) === '')
  delete teams.shop
  ok('once the team is gone the conversation is told nothing', told('session-shop') === '')
  teams.shop = TEAMS.shop
  ok('the agent is written beside the conversation', JSON.parse(readFileSync(join(home, 'kybernos', 'kaby-connect', 'c', id, 'telegram.json'), 'utf8')).agent === 'shop')
}

console.log('the model')
{
  const asked = []
  const sc = { create: async () => null, prompt: async () => null, state: async () => null, selectModel: async (r) => { asked.push(r); if (r.model === 'bad') throw new Error('unknown'); return { ok: r.model !== 'no' && r.reasoningEffort !== 'none' } } }
  const f = turnsFacade((n) => (n === 'sessionController' ? sc : undefined), { folder: () => TMP })()
  ok('the engine is asked for it', await f.model('s', { provider: 'p', model: 'm' }) === true && asked[0].sessionId === 's' && asked[0].provider === 'p')
  ok('its thinking level goes with it, and a level it refuses does not lose the model', await f.model('s', { provider: 'p', model: 'm', reasoningEffort: 'high' }) === true && asked.at(-1).reasoningEffort === 'high' && await f.model('s', { provider: 'p', model: 'm', reasoningEffort: 'none' }) === true && !('reasoningEffort' in asked.at(-1)) && asked.at(-1).model === 'm')
  ok('a model it refuses is not an error for the person', await f.model('s', { provider: 'p', model: 'no' }) === false && await f.model('s', { provider: 'p', model: 'bad' }) === false)
}

console.log('the bot\'s words')
ok('the bot says who it is', say('claimed', 'fr', { name: 'Shop team' }).includes('Je suis Shop team') && say('claimed', 'en', { name: 'Kaby' }).includes('I am Kaby') && !/\{name\}/.test(say('needStart', 'en', { name: 'Kaby' })))

delete globalThis[SEAM]
ok('without Agent Team there is only Kaby', agentChoices().length === 0 && agentOf('shop').gone === true)
rmSync(TMP, { recursive: true, force: true })
console.log(fail === 0 ? '\nall ok' : '\n' + fail + ' failed')
process.exit(fail === 0 ? 0 : 1)
