// The owner's AI Routing policy end to end, without the real server: a local HTTP server stands in for Kybernos Cloud (GET /v1/routing/policy and
// POST /v1/decisions), kybernos-cloud's own seam function carries the calls, and the routing of the chats reads what it brings (Miled, 2026-12-08:
// the admin's questions and list of models, tested here because only the owner may save them on Fly dev).
import { createServer } from 'node:http'
import { publishDecideSeam, DECIDE_SEAM, POLICY_SEAM, chatFacts } from '../kybernos-cloud/index.js'
import { createChatRouting } from './chat.mjs'
import { questionsDecision } from './routing.mjs'

let failed = 0
let passed = 0
const check = (name, ok, detail) => {
  if (ok) passed += 1; else failed += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 300)))
}

const M = (cle, prix, generic, extra = {}) => ({ cle, route: cle.split('/')[0], id: cle.split('/').slice(1).join('/'), nom: cle, fournisseur: cle.split('/')[0], prix, scores: { generic, finance: generic, coding: generic, legal: generic, medical: generic, writing: generic }, media: null, unite: 'M', vitesse: 150, ...extra })
const POOL = [M('kybernos/qwen3.7-flash', 0.05, 80), M('kybernos/claude-haiku-5.5', 0.2, 85), M('deepinfra/google/gemma-4-31B-it', 0.02, 80), M('kybernos/gpt-6-luna', 0.15, 82)]

let politique = null
const recus = []
let lecturesPolitique = 0
const serveur = createServer((req, res) => {
  let corps = ''
  req.on('data', (c) => { corps += c })
  req.on('end', () => {
    if (req.headers.authorization !== 'Bearer test-token') { res.writeHead(401); res.end('{}'); return }
    if (req.method === 'GET' && req.url === '/v1/routing/policy') { lecturesPolitique += 1; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(politique)); return }
    if (req.method === 'POST' && req.url === '/v1/decisions') {
      recus.push(JSON.parse(corps))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ model: 'jev', answers: [{ name: 'field', choice: 'writing', confidence: 0.9 }, { name: 'level', choice: 'draft', confidence: 0.8 }, { name: 'style', choice: 'direct', confidence: 0.9 }], usage: { input_tokens: 200 } }))
      return
    }
    res.writeHead(404); res.end('{}')
  })
})
await new Promise((r) => serveur.listen(0, '127.0.0.1', r))
const base = 'http://127.0.0.1:' + serveur.address().port
// The same shape as kybernos-cloud's `call` (status and parsed body), with the token it keeps to itself.
const call = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  let b = null
  try { b = await r.json() } catch (e) { b = null }
  return { status: r.status, body: b }
}
const cible = {}
const retirer1 = publishDecideSeam((body) => call('POST', '/v1/decisions', body), cible)
const retirer2 = publishDecideSeam(() => call('GET', '/v1/routing/policy'), cible, POLICY_SEAM)

let maintenant = 1000
const routage = () => createChatRouting({
  reglagesBruts: () => ({ routingDecider: 'cloud' }),
  catalogue: async () => POOL,
  llm: () => null,
  defaut: () => ({ provider: 'kybernos', model: 'default-model' }),
  sessionOff: () => false,
  decisions: () => ({}),
  ecrireDecisions: () => {},
  note: () => {},
  sains: (c) => c,
  now: () => maintenant,
  log: () => {},
  decideursDecision: () => [{ cle: 'kybernos/jev', id: 'jev', nom: 'Jev', prix: 0.04, decision: true }],
  demanderDecision: (body) => cible[DECIDE_SEAM](body),
  politique: () => cible[POLICY_SEAM]()
})

try {
  console.log('What /v1/models says of a provider (Fly dev v321): zero retention and region, left out when unknown')
  check('kept when known, an unknown region or a missing answer left out', JSON.stringify(chatFacts([{ id: 'a', zero_retention: true, region: 'eu' }, { id: 'b', region: 'mars' }, { id: 'c' }, { id: 'd', zero_retention: false }])) === JSON.stringify({ a: { zdr: true, region: 'eu' }, d: { zdr: false } }))
  console.log('No policy saved (null, null): the app keeps its own')
  politique = { questions: null, allowed_models: null, updated_at: null }
  let w = routage()
  let r = await w.decide('Écris un merci à Paul')
  check('the app\'s own questions are sent', JSON.stringify(recus[recus.length - 1].questions) === JSON.stringify(questionsDecision()))
  check('every model may be picked: the cheapest wins', r.vue.pick === 'deepinfra/google/gemma-4-31B-it', r.vue.pick)

  console.log('The owner saved his words and his list')
  const qOwner = questionsDecision().map((x) => (x.name === 'field' ? { ...x, instructions: '[TEST] ' + x.instructions } : x))
  politique = { questions: qOwner, allowed_models: ['qwen3.7-flash', 'claude-haiku-5.5'], updated_at: '2026-12-08T19:50:00Z' }
  w = routage()
  r = await w.decide('Écris un merci à Paul')
  check('his questions are what the decision model receives over HTTP', recus[recus.length - 1].questions[0].instructions.startsWith('[TEST] '))
  check('and Details shows them', r.trace.request.questions[0].instructions.startsWith('[TEST] '))
  check('Auto picks among his list only (Gemma is out)', r.vue.chain.every((c) => c === 'kybernos/qwen3.7-flash' || c === 'kybernos/claude-haiku-5.5') && r.vue.pick === 'kybernos/qwen3.7-flash', r.vue.chain)
  const avant = lecturesPolitique
  await w.decide('Et un autre merci')
  check('read once every 10 minutes, not at every message', lecturesPolitique === avant)
  maintenant += 601000
  await w.decide('Encore un')
  check('read again after 10 minutes', lecturesPolitique === avant + 1)

  console.log('A list for another account, a value the app does not know, a server that refuses')
  politique = { questions: [{ type: 'choice', name: 'field', instructions: 'x', choices: [{ value: 'astrology' }] }], allowed_models: ['nobody/here'], updated_at: null }
  w = routage()
  r = await w.decide('Écris un merci à Paul')
  check('an unknown value: the app\'s own questions', JSON.stringify(recus[recus.length - 1].questions) === JSON.stringify(questionsDecision()))
  check('a list naming none of these models is not applied', r.vue.pick === 'deepinfra/google/gemma-4-31B-it', r.vue.pick)
  serveur.close()
  w = routage()
  r = await w.decide('Écris un merci à Paul')
  check('no server: the rules read it, and Auto still picks', r.vue.pick !== null, r.via)
} finally {
  retirer1(); retirer2()
  try { serveur.close() } catch (e) { /* already closed */ }
}
console.log(passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
