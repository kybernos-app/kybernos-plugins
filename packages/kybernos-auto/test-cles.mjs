// A provider key that is refused (owner's app, 2026-12-18: five new chats in a row ended in red on the same dead key). No network, no real key.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creerClesRefusees, empreinteDeCle, nomRoute, refusAcces, refusCle } from './cles.mjs'
import { createChatRouting } from './chat.mjs'
import { cleDeRoute } from './modeles.mjs'
import { decider } from './routing.mjs'
let passed = 0, failed = 0
const check = (name, ok, d) => { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || d === undefined ? '' : '  — ' + JSON.stringify(d))) }
const RAW = '401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"},"request_id":"req_1"}'
const PLAN = '403: {"message":"The model `m` is not included in this workspace\'s plan.","type":"permission_error"}'

console.log('what is a refused key')
check('a 401 and the engine\'s AUTH are; a 429 is not', refusCle('anthropic', { code: 'AUTH', message: RAW }) && refusCle('x', { message: '401: no' }) && !refusAcces({ code: 'RATE_LIMIT', message: '429' }) && !refusAcces(null))
check('a 403 about one model is access refused, not the key', refusAcces({ code: 'AUTH', message: PLAN }) && !refusCle('openai', { code: 'AUTH', message: PLAN }) && refusCle('openai', { code: 'AUTH', message: '403 invalid API key' }))
check('Kybernos Cloud has no key to check', !refusCle('kybernos', { code: 'AUTH', message: RAW }))
check('the name a person reads', nomRoute('anthropic') === 'Anthropic' && nomRoute('opencode-go') === 'Opencode Go')

console.log('the provider stays out until the key changes')
const dir = mkdtempSync(join(tmpdir(), 'kb-cles-'))
const fichier = join(dir, 'refused-keys.json')
let cle = 'secret-key-one', t = 1000
const registre = () => creerClesRefusees({ lire: () => { try { return JSON.parse(readFileSync(fichier, 'utf8')) } catch (e) { return {} } }, ecrire: (o) => writeFileSync(fichier, JSON.stringify(o)), empreinte: async (r) => empreinteDeCle(r, cle), now: () => t })
await registre().refuser('anthropic')
t += 30 * 86400_000
check('a month and a restart later, still out', (await registre().routes()).has('anthropic'))
check('the file holds no key', !readFileSync(fichier, 'utf8').includes('secret'), readFileSync(fichier, 'utf8'))
check('said once', (await registre().aDire()).length === 1 && registre().dit('anthropic') && (await registre().aDire()).length === 0)
await registre().refuser('anthropic')
check('...the same key refused again is not said again', (await registre().aDire()).length === 0)
cle = 'secret-key-two'
check('a new key gives the provider back', !(await registre().routes()).has('anthropic'))
await registre().refuser('anthropic')
check('...a new key refused too is said', (await registre().aDire())[0].name === 'Anthropic')
registre().marche('anthropic')
check('an answer gives it back', (await registre().routes()).size === 0)
cle = ''
await registre().refuser('anthropic')
const avant = (await registre().routes()).has('anthropic'); t += 3601_000
check('no key to compare: another try after an hour', avant && !(await registre().routes()).has('anthropic'))
const svc = { settings: { describe: async () => [{ ns: 'llm-pi-ai', value: { providers: { anthropic: { apiKeyEnv: 'A_KEY' }, bare: {} } } }] }, credentials: { resolve: async (r) => ({ value: 'v-' + r }) } }
check('the key is the one the profile names', await cleDeRoute(svc, 'anthropic') === 'v-A_KEY' && await cleDeRoute(svc, 'bare') === null && await cleDeRoute({}, 'anthropic') === null)

console.log('five new chats, one dead key')
const M = (k, prix, extra = {}) => ({ cle: k, route: k.split('/')[0], id: k.split('/')[1], nom: k.split('/')[1], fournisseur: k.split('/')[0], prix, scores: { generic: 80, coding: 80, writing: 80, finance: 80, medical: 80, legal: 80 }, media: null, unite: 'M', ...extra })
const POOL = [M('anthropic/haiku', 0.1), M('anthropic/opus', 0.2), M('kybernos/luna', 1, { zdr: true }), M('deepinfra/ling', 2)]
const DEF = { provider: 'kybernos', model: 'default-model' }
const monde = (opts = {}) => {
  const w = { decisions: {}, appels: [], fichier: {}, cle: 'k1', notes: [] }
  const cles = creerClesRefusees({ lire: () => JSON.parse(JSON.stringify(w.fichier)), ecrire: (o) => { w.fichier = o }, empreinte: async (r) => empreinteDeCle(r, w.cle) })
  w.cles = cles
  const repond = (o) => (async function * () {
    w.appels.push(o.provider + '/' + o.model)
    if (o.provider === 'anthropic' && w.cle === 'k1') { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: RAW } } }; return }
    if (opts.plan === o.provider + '/' + o.model) { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: PLAN } } }; return }
    yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }
  })()
  w.chat = createChatRouting({
    reglagesBruts: () => ({ routingDecider: 'rules', ...(opts.reg || {}) }), catalogue: async () => opts.pool || POOL, llm: () => ({ resolveModelInfo: async () => ({}), stream: repond }), defaut: () => DEF,
    sessionOff: () => false, decisions: () => w.decisions, ecrireDecisions: (d) => { w.decisions = JSON.parse(JSON.stringify(d)) }, note: (c, i) => w.notes.push([c, i.code]), sains: (c) => c, now: () => Date.now(), log: () => {},
    clesRefusees: () => cles.routes(), refuserCle: (r) => cles.refuser(r), cleMarche: (r) => cles.marche(r), ...(opts.io || {})
  })
  w.envoyer = async (id, texte = 'Bonjour, présente-toi') => {
    const a = { id, sel: { ...DEF }, model: { select: (s) => { a.sel = { ...s } }, current: () => a.sel }, session: { header: {}, requestHeader: () => undefined }, send: () => {}, once: () => {}, on: () => {}, whenIdle: async () => {} }
    const messages = [{ id: 'm', role: 'user', content: [{ type: 'text', text: texte }] }]
    await w.chat.onPreStep({ agent: a, step: 1, messages, modelSelection: DEF }, async () => 'next')
    const o = { sessionId: id, provider: a.sel.provider, model: a.sel.model, tools: [{ name: 'x' }], messages }
    const out = []
    for await (const c of w.chat.onLlmStream(o, () => repond(o))) out.push(c)
    return { a, out, texte: out.filter((c) => c.type === 'text-delta').map((c) => c.text).join(''), fin: out[out.length - 1] }
  }
  return w
}
const w = monde()
const r = []
for (let i = 1; i <= 5; i++) r.push(await w.envoyer('c' + i))
check('all five are answered at their first message, no error', r.every((x) => x.texte === 'ok' && x.fin.reason.kind === 'stop'), r.map((x) => x.fin))
check('the dead key is called once, not five times', w.appels.filter((x) => x.indexOf('anthropic/') === 0).length === 1, w.appels)
check('the first chat says who was replaced, and the next ones who was left out', w.decisions.c1.notice.code === 'KEY_REFUSED' && w.decisions.c1.notice.from === 'anthropic/haiku' && w.decisions.c2.sansCle.join() === 'anthropic' && w.decisions.c5.pick === 'kybernos/luna', w.decisions.c2)
w.cle = 'k2'
const neuf = await w.envoyer('c6')
check('a new key: the provider is picked again', neuf.texte === 'ok' && neuf.a.sel.provider === 'anthropic')
const p = monde({ reg: { routingPrimary: 'anthropic/haiku' } })
await p.envoyer('p1'); await p.envoyer('p2')
check('a model set in AI Routing on that key is passed over too', p.appels.filter((x) => x.indexOf('anthropic/') === 0).length === 1, p.appels)
const main = monde({ io: { defaut: () => ({ provider: 'other', model: 'x' }) } })
const choisi = { sessionId: 'h', provider: 'anthropic', model: 'haiku', tools: [{ name: 'x' }], messages: [] }
main.decisions.h = { routed: false, cause: 'chosen' }
const vu = []
for await (const c of main.chat.onLlmStream(choisi, () => (async function * () { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: RAW } } } })())) vu.push(c)
const dit = vu[vu.length - 1].reason.failure
check('a model picked by hand: nobody answers in its place, one plain sentence under its own code', main.appels.length === 0 && dit.code === 'KEY_REFUSED' && dit.message === 'The Anthropic key was refused. Check it in AI Providers and Models.', dit)
const sonde = []
for await (const c of main.chat.onLlmStream({ provider: 'anthropic', model: 'haiku', messages: [] }, () => (async function * () { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: RAW } } } })())) sonde.push(c)
check('a probe keeps the engine\'s own code', sonde[0].reason.failure.code === 'AUTH')
const seul = monde({ pool: POOL.slice(0, 2) })
const rien = await seul.envoyer('s1')
check('nothing else to answer: the plain sentence, no JSON', rien.fin.reason.kind === 'error' && !/[{}]|request_id/.test(rien.fin.reason.failure.message), rien.fin)
const plan = monde({ pool: [M('kybernos/gros', 0.1), M('kybernos/luna', 1)], plan: 'kybernos/gros' })
const pl = await plan.envoyer('q1')
check('a 403 on one model: another model of the same provider answers, and the provider stays in', pl.texte === 'ok' && pl.a.sel.model === 'luna' && (await plan.cles.routes()).size === 0, plan.appels)
const prive = monde({ io: { notesMemoire: () => ({ regles: [{ id: 'n', text: 'x', rule: { when: 'any', require: ['zdr'] } }], recettes: [] }) }, pool: [M('anthropic/haiku', 0.1, { zdr: true }), M('deepinfra/ling', 0.5), M('kybernos/luna', 1, { zdr: true })] })
const pr = await prive.envoyer('z1', 'Résume le dossier médical de ma patiente, diagnostic diabète')
check('a #privacy note still holds when a key fails: the zero-retention model answers, not the cheaper one', pr.texte === 'ok' && pr.a.sel.model === 'luna' && prive.appels.indexOf('deepinfra/ling') < 0, prive.appels)
const gratuit = monde({ reg: { routingFreeOnly: true }, pool: [M('anthropic/haiku', 0), M('deepinfra/ling', 1), M('kybernos/libre', 0)] })
const g = await gratuit.envoyer('g1')
check('the Free filter too', g.texte === 'ok' && g.a.sel.model === 'libre' && gratuit.appels.indexOf('deepinfra/ling') < 0, gratuit.appels)
const d = decider({ field: 'coding', level: 'normal', style: 'agent' }, [M('anthropic/opus', 5), M('deepinfra/ling', 0.1), M('kybernos/opus', 9)], { recette: { id: 'r', familles: ['opus'] } })
check('a #routing recipe: the next model is another one it names', d.chain.map((x) => x.m.cle).join() === 'anthropic/opus,kybernos/opus,deepinfra/ling', d.chain.map((x) => x.m.cle))
rmSync(dir, { recursive: true, force: true })
console.log('\n' + passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
