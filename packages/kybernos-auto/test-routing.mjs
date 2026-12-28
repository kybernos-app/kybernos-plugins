// AI Routing (Auto Mode): the reading of a request, the pick, the chat hooks and the routes.
//   node packages/kybernos-auto/test-routing.mjs
// Pure parts with fixtures; the chat hooks with a fake agent (DSH 0.2.3-alpha.4 face: model.current/select, send,
// session.requestHeader); the routes on a fake web server over a temporary DSH home. Never a real model call.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLocalReader, ollamaBase, questionsFor, readAnswer } from './local-reader.mjs'
import { FIELDS, LEVELS, STYLES, bullesParModele, decider, donneesPrivees, jsonDansTexte, lectureDecision, lectureSure, lireDemande, lireParRegles, questionsDecision, vueDecision } from './routing.mjs'
import { catalogue, calibrer, maxima, scoresTexte, scoreImage } from './scores.mjs'
import { carteDe, CARTE_MAX, catalogueAutorise, politiqueSure, chaineAvecChoix, createChatRouting, decideursDecision, modelesOllama, demanderTexte, effortDuStyle, decideursNuage, lireEquipes, lireReglagesRoutage, membreDuNom, recommandes, texteDesMessages, triangleOk, sansCache } from './chat.mjs'
import { lecteurEquipes, lireRoles, nomDuMembre } from './equipes.mjs'
import { mountRouting } from './index.js'
import { chatFacts, cheapestChat, creationEntry } from '../kybernos-cloud/index.js'
import { cloudComputerTaskTool, createComputerTurn } from '../kybernos-cloud/computer-turn.mjs'
import { creerPoolRoutage, ecrireCarte, lireCartes, lireReglagesAuto, listeEffective, CARTES_FICHIERS_MAX, fichierNuage, monterRoutesRoutage, noterCache, noterRequete, vueCache, vueRequete, workerPour } from './index.js'
import { browserHeaders, installSession } from './lib-session-test.mjs'
import { sonderUn } from './sonde.mjs'
import { sonderUn as sonderCerveau } from '../kybernos-sessions/brain-health.mjs'

let failed = 0
let passed = 0
const check = (name, ok, detail) => {
  if (ok) passed += 1; else failed += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 300)))
}

const sansAgentSur = ({ agentSur, ...r }) => r

const M = (cle, prix, scores, extra = {}) => ({ cle, route: cle.split('/')[0], id: cle.split('/').slice(1).join('/'), nom: cle.split('/').pop(), fournisseur: cle.split('/')[0], prix, scores, media: null, unite: 'M', ...extra })
const POOL = [
  M('kybernos/fable', 15, { generic: 95, finance: 96, coding: 94, legal: 93 }),
  M('kybernos/sonnet', 5, { generic: 90, finance: 88, coding: 92, legal: 85 }),
  M('kybernos/haiku', 1, { generic: 80, finance: 75, coding: 82, legal: 70 }),
  M('kybernos/flash', 0.4, { generic: 78, finance: 70, coding: 76, legal: 66 }),
  M('ollama-local/qwen', 0, { generic: 55, finance: 40, coding: 50, legal: 35 }, { local: true }),
  M('mistral/large', 3, { generic: 84, finance: 80, coding: 80, legal: 82 }, { zdr: true }),
  M('kybernos/muse-image', 0.04, { image: 90 }, { media: 'image', unite: 'image' }),
  M('kybernos/pixel-draft', 0.003, { image: 70 }, { media: 'image', unite: 'image' })
]

console.log('reading a request')
{
  check('a balance sheet with ratios is finance, expert', JSON.stringify(sansAgentSur(lireParRegles('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR'))) === '{"field":"finance","level":"expert","style":"thinking"}', lireParRegles('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR'))
  check('a logo draft is image, draft', JSON.stringify(sansAgentSur(lireParRegles('Brouillon de logo pour une boulangerie'))) === '{"field":"image","level":"draft","style":"agent"}')
  check('a bug is coding', lireParRegles('Corrige ce bug dans mon projet').field === 'coding')
  check('a short question is generic, draft', JSON.stringify(sansAgentSur(lireParRegles('Quelle heure est-il à Tokyo ?'))) === '{"field":"generic","level":"draft","style":"direct"}')
  check('an ID card is private data', donneesPrivees('Vérifie cette carte d’identité') !== null)
  check('an IBAN is private data', donneesPrivees('mon iban FR76 3000 6000 0112 3456 7890 189') !== null)
  check('a name of the private list is private data', donneesPrivees('le dossier de Martin Dupont', ['Martin Dupont']) === 'liste')
  check('a date is not a card number', donneesPrivees('rendez-vous le 12/03/2026 à 10h') === null)
  check('the whole reading carries the reason', lireDemande('ma fiche de paie de mars').sensible === true)
  check('a decision model\'s unknown field falls back to the rules', JSON.stringify(lectureSure({ field: 'astrology', level: 'expert' }, { field: 'generic', level: 'normal' })) === '{"field":"generic","level":"expert","style":"agent"}')
  check('the JSON inside a chatty answer is found', jsonDansTexte('Sure! {"field":"legal","level":"normal"} hope it helps').field === 'legal')
}

console.log('the pick')
{
  const r = decider({ field: 'finance', level: 'expert' }, POOL)
  check('expert finance: the bar is the top score minus 3', r.bar === 93, r.bar)
  check('…and only the best qualifies, so it is picked', r.pick.m.cle === 'kybernos/fable')
  const n = decider({ field: 'coding', level: 'normal' }, POOL)
  check('normal coding: several qualify, the cheapest above the bar is picked', n.pick.m.cle === 'kybernos/haiku' && n.bar === 82, [n.pick.m.cle, n.bar])
  // Recette 2026-12-22, R22-48: the dearest model, alone ahead, took « add this contact » (0.6 $ a message).
  {
    const l = [M('k/astra', 19.2, { generic: 100 }), M('k/opus', 9.6, { generic: 86.7 }), M('k/terra', 2.4, { generic: 78.7 }), M('k/mini', 0.3, { generic: 60 })]
    const de = (level, o = {}) => decider({ field: 'generic', level, style: 'agent', sensible: false }, l, o).pick.m.cle
    check('a dear model alone ahead does not take an ordinary request, only an expert one or a preference for « Better »', de('normal') === 'k/terra' && de('expert') === 'k/astra' && de('normal', { biais: 2 }) === 'k/astra', [de('normal'), de('expert'), de('normal', { biais: 2 })])
    const loin = [M('k/astra', 19.2, { generic: 100 }), M('k/mini', 0.3, { generic: 60 })]
    check('...and it keeps the request when the next model is far behind', decider({ field: 'generic', level: 'normal', style: 'agent', sensible: false }, loin, {}).pick.m.cle === 'k/astra')
  }
  check('fallbacks: the others above the bar cheapest first, then the best below', n.chain.map((x) => x.m.cle).join() === 'kybernos/haiku,kybernos/sonnet,kybernos/fable,mistral/large,kybernos/flash,ollama-local/qwen', n.chain.map((x) => x.m.cle))
  const better = decider({ field: 'coding', level: 'normal' }, POOL, { biais: 2 })
  check('leaning to Better raises the bar (fewer qualify)', better.bar > n.bar && better.n < n.n, [better.bar, better.n])
  const cheaper = decider({ field: 'coding', level: 'normal' }, POOL, { biais: -2 })
  check('leaning to Cheaper lowers it', cheaper.bar < n.bar && cheaper.pick.m.prix <= n.pick.m.prix)
  const p = decider({ field: 'legal', level: 'normal', sensible: true }, POOL)
  check('private data: only local or ZDR models (the local one is too weak here, the ZDR one answers)', p.list.every((x) => x.m.local || x.m.zdr) && p.chain[0].m.cle === 'mistral/large', p.chain.map((x) => x.m.cle))
  const pl = decider({ field: 'generic', level: 'draft', sensible: true }, POOL.concat([M('ollama-local/big', 0, { generic: 83 }, { local: true })]))
  check('private data: a local model good enough is preferred to a ZDR one', pl.pick.m.cle === 'ollama-local/big', pl.pick.m.cle)
  const off = decider({ field: 'legal', level: 'normal', sensible: true }, POOL, { prive: false })
  check('the private-data switch off: every model again', off.list.length === 6)
  const none = decider({ field: 'legal', level: 'normal', sensible: true }, POOL.filter((m) => !m.local && !m.zdr))
  check('private data and no local or ZDR model: no pick, Kaby asks', none.pick === null && none.raison === 'prive-aucun')
  const img = decider({ field: 'image', level: 'draft' }, POOL)
  check('a picture is made by a creation model, cheapest good enough for a draft', img.pick.m.cle === 'kybernos/pixel-draft' && img.list.every((x) => x.m.media === 'image'))
  const free = decider({ field: 'generic', level: 'draft' }, POOL, { mode: 'free' })
  check('Free first: a free model above the bar wins', free.pick.m.prix === 0 || free.ok.every((x) => x.m.prix > 0))
  const local = decider({ field: 'generic', level: 'normal' }, POOL, { mode: 'local' })
  check('Local only: nothing leaves the computer', local.list.every((x) => x.m.local === true))
  const pin = decider({ field: 'coding', level: 'normal' }, POOL, { epingles: { 'coding/normal': 'kybernos/sonnet' } })
  check('a pinned model wins its cell', pin.pick.m.cle === 'kybernos/sonnet' && pin.raison === 'epingle')
  const unknown = decider({ field: 'generic', level: 'draft' }, [M('a/known', 2, { generic: 80 }), M('b/unknown', null, { generic: 80 })])
  check('an unknown price is never taken for free', unknown.pick.m.cle === 'a/known')
  const v = vueDecision({ field: 'coding', level: 'normal' }, n)
  check('the view carries keys, not model objects', v.pick === 'kybernos/haiku' && typeof v.list[0].cle === 'string' && v.list[0].m === undefined && v.chain.length === n.chain.length)
  // Lot 2026-12-13 (1b): one bubble per model on the score × price map; the full offer list is untouched.
  const dupPool = [
    M('kybernos/claude-opus-5-5', 15, { generic: 90 }),
    M('openrouter/anthropic/claude-opus-5-5', 5, { generic: 90 }),
    M('anthropic/claude-opus-5-5', 9, { generic: 80 }),
    M('x/other-model', 1, { generic: 70 })
  ]
  const dup = vueDecision({ field: 'generic', level: 'normal' }, decider({ field: 'generic', level: 'normal' }, dupPool))
  check('one bubble per model: the cheapest offer at the best score represents it, the other offers stay in the list', dup.list.length === 4 && dup.bulles.length === 2 && dup.bulles.filter((x) => x.nom.split('/').pop() === 'claude-opus-5-5').length === 1 && dup.bulles[0].cle === 'openrouter/anthropic/claude-opus-5-5', dup.bulles.map((x) => x.cle))
  check('an unknown price never wins a bubble at equal score', bullesParModele([{ cle: 'a/m', nom: 'm', fournisseur: 'a', prix: null, score: 90 }, { cle: 'b/m', nom: 'm', fournisseur: 'b', prix: 3, score: 90 }]).map((x) => x.cle).join() === 'b/m')
  const dupPin = vueDecision({ field: 'generic', level: 'normal' }, decider({ field: 'generic', level: 'normal' }, dupPool, { epingles: { 'generic/normal': 'kybernos/claude-opus-5-5' } }))
  check('the pick always represents its model, even when a cheaper offer of the same model exists', dupPin.pick === 'kybernos/claude-opus-5-5' && dupPin.bulles.some((x) => x.cle === dupPin.pick) && dupPin.bulles.filter((x) => x.nom.split('/').pop() === 'claude-opus-5-5').length === 1, dupPin.bulles.map((x) => x.cle))
}

console.log('scores by field')
{
  const snap = {
    aa: { 'claude sonnet 5 5': { name: 'Claude Sonnet 5.5', suffix: 'Default', price1mInputTokens: 3, price1mOutputTokens: 15, cacheHitPrice: 0.3, intelligenceIndex: 70, evals: { 'harvey-lab-aa': 0.8, 'terminalbench-4-x': 0.5, 'livecodebench': 0.7 } } },
    benchlm: {},
    image: { 'muse image 1 0': { name: 'Muse Image 1.0', elo: 1200 }, 'other': { name: 'Other', elo: 1100 } }
  }
  const mx = maxima(snap)
  const s = scoresTexte(snap, mx, 'claude-sonnet-5.5')
  check('a model is found by its name and gets field scores', s !== null && Number.isFinite(s.scores.legal) && Number.isFinite(s.scores.coding), s)
  check('a field with no evaluation is estimated from the general score, and says so', s !== null && s.estimes !== undefined && Object.values(s.estimes).some((x) => x === true))
  check('image arena: the best Elo scores 100, a weaker one less', scoreImage(snap, 'Muse Image 1.0') === 100 && scoreImage(snap, 'Other') < 100)
  const cat = catalogue({ cles: ['kybernos/claude-sonnet-5.5', 'ollama-local/qwen3'], connus: [{ cle: 'ollama-local/qwen3', locale: true }], snap, nuage: { models: { prices: { 'claude-sonnet-5.5': ['3', '15'] }, creation: [{ id: 'muse-image-1.0', name: 'Muse Image 1.0', kind: 'image', unit: 'image', usd: 0.04 }] } } })
  const sonnet = cat.find((m) => m.cle === 'kybernos/claude-sonnet-5.5')
  check('a Kybernos Cloud price is blended (3 input + 1 output) / 4', sonnet !== undefined && sonnet.prix === 6, sonnet && sonnet.prix)
  check('a local model costs nothing', cat.find((m) => m.cle === 'ollama-local/qwen3').prix === 0)
  check('the full price: Kybernos Cloud input and output, its cache at the share Artificial Analysis gives (estimated)', sonnet.tarif.in === 3 && sonnet.tarif.out === 15 && sonnet.tarif.cache === 0.3 && sonnet.tarif.cacheEstime === true && sonnet.tarif.source === 'kybernos', sonnet.tarif)
  const cat3 = catalogue({ cles: ['kybernos/claude-sonnet-5.5'], connus: [], snap, nuage: { models: { prices: { 'claude-sonnet-5.5': ['3', '15', '0.25'] } } } })
  check('a cache price the server sends is taken as is', cat3[0].tarif.cache === 0.25 && cat3[0].tarif.cacheEstime === false)
  const cat4 = catalogue({ cles: ['other/claude-sonnet-5.5'], connus: [], snap, nuage: null })
  check('off Kybernos Cloud, the full price of Artificial Analysis', cat4[0].tarif.source === 'aa' && cat4[0].tarif.in === 3 && cat4[0].tarif.cache === 0.3)
  check('the creation models of Kybernos Cloud join the pool', cat.some((m) => m.media === 'image' && m.prix === 0.04))
  const dec = decideursNuage([{ ...M('kybernos/claude-haiku-5.5', 0.8, { generic: 70 }), nom: 'Claude Haiku 5.5' }, M('kybernos/claude-fable-5.2', 15, { generic: 95 }), M('kybernos/qwen-coder-flash', 0.2, { generic: 60 }), M('other/gemini-flash', 0.1, { generic: 80 })])
  const dec2 = decideursNuage([M('kybernos/deepseek-flash', 0.1, { generic: 90 }), M('kybernos/claude-haiku-4.5', 0.8, { generic: 60 }), M('kybernos/claude-haiku-5.5', 0.8, { generic: 70 })])
  check('language deciders: the cheapest first, no family preferred', dec2.map((x) => x.id).join() === 'deepseek-flash,claude-haiku-5.5,claude-haiku-4.5', dec2.map((x) => x.id))
  check('decision models: small and cheap Kybernos Cloud ones, no coder, no other route', dec.map((x) => x.cle).join() === 'kybernos/claude-haiku-5.5' && dec[0].nom === 'Claude Haiku 5.5', dec)
}

console.log('the settings and the cache')
{
  const r = lireReglagesRoutage({})
  check('defaults: Auto Mode on, Kybernos Cloud decides, balanced, best answer, private rule on', r.auto === true && r.decider === 'cloud' && r.biais === 0 && r.mode === 'best' && r.prive === true && r.localModel === 'qwen3.5:2b')
  check('a bias out of range is clamped', lireReglagesRoutage({ routingBias: 9 }).biais === 2)
  const dir = mkdtempSync(join(tmpdir(), 'kar-cache-'))
  const f = join(dir, 'c.json')
  const t = Date.parse('2026-12-08T10:00:00Z')
  noterCache(f, 'kybernos/x', 1000, 680, 2, t)
  noterCache(f, 'kybernos/x', 1000, 680, 2, t)
  const v = vueCache(JSON.parse(readFileSync(f, 'utf8')), t)
  check('the cache line: share of input read from the cache, and what it saved', v.hitPct === 68 && v.savingPct > 0 && v.savingPct < 68, v)
  check('no routed chat yet: no figure', vueCache({}, t).hitPct === null)
  rmSync(dir, { recursive: true, force: true })
}

console.log('the worker of a coding task')
{
  const ws = [{ id: 'claude-code', label: 'Claude Code', model: 'opus', usedPct: 62 }, { id: 'antigravity', label: 'Antigravity', usedPct: 91 }]
  check('a Claude model runs in Claude Code, on the plan', workerPour('kybernos/claude-sonnet-5.5', ws).label === 'Claude Code' && workerPour('kybernos/claude-sonnet-5.5', ws).ready === true)
  check('a Gemini model would run in Antigravity, but it is near its limit', workerPour('kybernos/gemini-3-pro', ws).ready === false)
  check('no worker for that family: none', workerPour('kybernos/deepseek-v4', ws) === null)
}

// ── the chat hooks ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const fakeAgent = (id, sel, { header } = {}) => {
  const a = { id, sel: { ...sel }, selects: [], sent: [] }
  a.session = { requestHeader: () => header }
  a.model = { current: () => a.sel, select: (s) => { a.selects.push(s.provider + '/' + s.model); a.sel = { ...s } } }
  a.send = (m, when, quiet) => { a.sent.push({ m, when, quiet }) }
  a.idle = Promise.resolve()
  a.whenIdle = () => a.idle
  return a
}
const routing = (opts = {}) => {
  const w = { decisions: {}, notes: [], off: opts.off || [], reg: opts.reg || {}, asked: [] }
  w.chat = createChatRouting({
    reglagesBruts: () => w.reg,
    catalogue: async () => POOL,
    llm: () => opts.llm || null,
    defaut: () => ({ provider: 'kybernos', model: 'default-model' }),
    sessionOff: (id) => w.off.indexOf(id) >= 0,
    decisions: () => w.decisions,
    ecrireDecisions: (d) => { w.decisions = JSON.parse(JSON.stringify(d)) },
    note: (cle, issue) => w.notes.push({ cle, issue }),
    sains: (chain) => chain,
    now: () => 1000,
    log: () => {},
    ...(opts.io || {})
  })
  return w
}
const msg = (text) => ({ id: 'm1', role: 'user', content: [{ type: 'text', text }] })
const DEFAULT = { provider: 'kybernos', model: 'default-model' }

console.log('work strategy independent from model selection')
{
  const scoped = (id, sel = DEFAULT) => {
    const a = fakeAgent(id, sel)
    a.visible = ['read', 'skill', 'subagent', 'get_goal', 'timeline_tree', 'timeline_tasks']
    a.ctx = { get: key => key === 'subagentModelSelection' ? a.selectionPolicy : ({
      getAll: scope => scope === a ? a.visible.map(name => ({ name })) : []
    }) }
    return a
  }
  const step = (w, agent, messages, step = 1) => {
    agent.prompt = () => w.chat.workContext.text({ scope: agent, agent })
    agent.prompt() // assembly, before pre-step; admission refresh is after pre-step
    return w.chat.onPreStep({ agent, messages, step, modelSelection: agent.sel }, async () => 'next')
  }
  let calls = 0
  let external = 0
  const io = {
    politique: async () => { external++ },
    lecteurLocal: { reader: async () => 'local', ask: async () => {
      calls++
      return { body: { answers: ['coding', 'expert', 'agent'].map((choice, i) => ({ name: ['field', 'level', 'style'][i], choice, probabilities: [] })), private: null } }
    } }
  }
  for (const [id, options] of Object.entries({
    disabled: { reg: { routingAuto: false } }, session: { off: ['session'] }, chosen: {},
    worker: { io: { workerActif: () => ({ workerId: 'bound', sessionId: 'worker' }) } },
    fixed: { reg: { routingPrimary: 'kybernos/default-model', routingFallback: 'none' } }
  })) {
    const w = routing({ ...options, io: { ...io, ...options.io } })
    const a = scoped(id, { ...DEFAULT, ...(id === 'chosen' ? { model: 'chosen' } : {}), reasoningEffort: 'high' })
    const before = calls
    const m = msg('Create the deliverable SECRET_MARKER')
    await step(w, a, [m])
    await step(w, a, [m])
    const prompt = a.prompt()
    check(id + ': local decision once, scoped advice, no change to model or effort', calls === before + 1 && external === 0 && prompt.includes('development') && prompt.includes('Timeline') && prompt.includes('Goal') && !/SECRET_MARKER|bash|apply_patch/.test(prompt) && !a.selects.length && !a.sent.length && a.sel.reasoningEffort === 'high', prompt)
    if (['worker', 'disabled', 'session'].includes(id)) check(id + ': no routing history', !w.decisions[id])
    check(id + ': task attribution without undeclared read or pull', prompt.includes('executor and applicable worktree') && !/timeline_read|timeline_pull/.test(prompt))
    a.visible.push('timeline_read', 'timeline_pull')
    check(id + ': verify persisted progress when admitted', /timeline_read.*timeline_pull/.test(a.prompt()))
    a.visible = []
    check(id + ': revoked tools are not recommended', !/Timeline|Goal|specialists|Relevant tools/.test(a.prompt()))
  }
  const w = routing({ reg: { routingAuto: false }, io })
  const a = scoped('one'), b = scoped('two')
  const before = calls
  for (const kind of ['goal', 'tool', 'schedule', 'retry', 'team-message']) await step(w, a, [{ ...msg('Run tests'), source: { kind } }])
  await step(w, a, [{ ...msg('Run tests'), source: { kind: 'user', form: 'snapshot' } }])
  check('synthetic turns do not read or add advice', calls === before && !a.prompt())
  await Promise.all([step(w, a, [msg('Create a DSH plugin')]), step(w, b, [msg('Schedule this every week')])])
  check('same message id, separate agents and strategies', a.prompt().includes('creator') && b.prompt().includes('automation'))
  w.reg.routingDecider = 'rules'
  let context
  const hooks = new Map()
  mountRouting({ effect: f => f(), on: (key, fn) => hooks.set(key, fn), inject: (_, f) => f({ systemPrompt: { context: value => { context = value } } }) }, w.chat)
  const first = scoped('first')
  const admission = () => context.text({ agent: first, scope: first })
  check('work context is registered before the first step', admission() === '')
  await w.chat.onPreStep({ agent: first, step: 1, messages: [msg('Ajoute une fonctionnalité à Kybernos')] }, async () => 'next')
  check('first admission refresh sees creator advice only in its own scope', admission().includes('creator') && !context.text({ agent: first, scope: b }))
  const task = scoped('catalog')
  const skill = Object.freeze({ name: 'skill' }), read = Object.freeze({ name: 'read' })
  const declarations = Object.freeze([read, skill])
  let live = [skill, read, { name: 'bash' }]
  task.ctx.get = () => ({ getAll: () => live })
  const refreshed = () => context.text({ scope: task, agent: task })
  const catalog = (...names) => ({ source: { kind: 'skill-catalog', form: 'catalog', entries: names.map(name => ({ name, description: 'NEVER_COPY' })) } })
  const request = async (id, extra, text = 'Create an Excel file') => {
    context.text({ scope: task, agent: task, toolStep: { agent: task, declarations } })
    const user = { ...msg(text), id }
    const decision = { kind: 'enter', messages: [user, ...extra] }
    const out = await w.chat.onPreStep({ agent: task, step: 1, messages: [user] }, async () => decision)
    check('unchanged admission ' + id, out === decision && declarations[0] === read && declarations[1] === skill)
    return refreshed()
  }
  const firstCatalog = await request('cat1', [catalog('xlsx', 'unrelated')])
  check('new catalog selects the exact skill without catalog prose', firstCatalog.includes('skills: xlsx') && !/NEVER_COPY|unrelated/.test(firstCatalog))
  live = [{ name: 'skill' }, read]
  check('same-name replacement cannot use an old step declaration', !refreshed().includes('xlsx'))
  live = [skill, read, { name: 'bash' }]
  task.session.surface = { nodes: [2] }
  task.session.eventAt = i => ({ type: 'user/message', data: catalog(i === 2 ? 'xlsx' : 'docx') })
  check('unchanged visible catalog applies', (await request('cat2', [])).includes('skills: xlsx'))
  check('empty update supersedes history', !(await request('cat3', [catalog()])).includes('xlsx'))
  check('native invocation is not repeated', !(await request('cat4', [{ source: { kind: 'skill-invocation', name: 'xlsx' } }])).includes('xlsx'))
  const creator = await request('cat5', [catalog('dsh-doc')], 'Create a DSH plugin')
  check('only admitted tools and matching skills appear', creator.includes('skills: dsh-doc') && !/feature-plugin-dsh|bash|xlsx/.test(creator))
  const formats = catalog('xlsx', 'docx', 'office', 'pdf', 'xlsx-helper')
  for (const [text, expected] of [
    ['Create a spreadsheet of sales', 'xlsx'], ['Crée un tableur de ventes', 'xlsx'],
    ['Create a Word document', 'docx'], ['Crée un document Word', 'docx'],
    ['Create a spreadsheet and a Word document', 'xlsx, docx'],
    ['Crée un document Word au lieu du tableur', 'docx'],
    ['Create a spreadsheet instead of a Word document', 'xlsx'],
    ['Crée un tableur, pas un document Word', 'xlsx'],
    ['Create a Word document, not a spreadsheet', 'docx'],
    ['Crée un document Word sans PDF ni tableur', 'docx'],
    ['Create a spreadsheet without a PDF', 'xlsx'],
    ['Convert a Word document to a spreadsheet', 'xlsx, docx'],
    ['Create a spreadsheet and a Word document, not a PDF', 'xlsx, docx'],
    ['Create a spreadsheet without macros and a Word document', 'xlsx, docx'],
    ['Crée une présentation PowerPoint', 'office'], ['Crée un rapport PDF', 'pdf'],
    ['Quelle est la définition de tableur ?', ''], ['Write a 300 word summary', ''],
    ['Create a spreadsheet app', ''], ['Create a crossword puzzle', '']
  ]) {
    const advice = await request('format-' + text, [formats], text)
    check('infer deliverable: ' + text, (advice.match(/Matching catalog skills: ([^.]+)/)?.[1] || '') === expected && !task.selects.length, advice)
  }
  check('latest empty catalog removes earlier recommendation', !(await request('withdrawn', [formats, catalog()])).includes('skills:'))
  check('latest catalog replaces earlier empty list', (await request('restored', [catalog(), formats])).includes('skills: xlsx'))
  await step(w, a, [{ ...msg('Create an Excel file'), id: 'm2' }], 2)
  check('steered request changes strategy, not model', a.prompt().includes('office') && !a.selects.length)
  await step(w, a, [{ ...msg('Hello'), id: 'm3' }])
  check('simple request clears prior advice', !a.prompt() && calls === before + 2)
  const auto = routing({ io })
  const c = scoped('auto')
  await step(auto, c, [msg('Create a deliverable')])
  if (c.sent.length) await step(auto, c, c.sent.map(s => s.m))
  check('Auto and model-switch replay share one classification', calls === before + 3 && c.prompt().includes('development') && c.selects.length === 1)
  const failed = routing({ reg: { routingAuto: false }, io: { lecteurLocal: { reader: async () => { throw Error('offline') } } } })
  const d = scoped('offline')
  await step(failed, d, [msg('Fix the code and run tests')])
  check('reader failure falls back to local rules', d.prompt().includes('development') && !d.selects.length)
  const where = hooks.get('kybernos/work-location')()
  const lead = scoped('parallel')
  const parallel = 'Build a CRM frontend and backend in parallel with team Atlas on Opus'
  const advise = async text => {
    await step(w, lead, [{ ...msg(text), id: text, source: { kind: 'user' } }])
    return lead.prompt()
  }
  const advice = await advise(parallel)
  check('independent scopes, no copied choices or model change', advice.includes('Orchestrator:') && advice.includes('chosen team, worker') && !/Atlas|Opus/.test(advice) && !lead.selects.length && !lead.sent.length, advice)
  lead.visible = ['subagent', 'list_subagent_models']
  check('discovery only for authorized child choices', lead.prompt().includes('list_subagent_models') && lead.prompt().includes('leave the lead unchanged') && !/Atlas|Opus/.test(lead.prompt()))
  lead.visible = ['list_subagent_models']
  check('discovery alone is not delegation', !lead.prompt().includes('list_subagent_models'))
  lead.visible = ['workflow']
  check('no replacement channel after revocation', !lead.prompt().includes('Orchestrator:'))
  lead.visible = ['subagent', 'cloud_computer_task']
  check('no delegation hint for solo or one task', !(await advise(parallel + ' without delegation')).includes('Orchestrator:') && !(await advise('Build a CRM')).includes('Orchestrator:'))
  const review = 'Delegate an independent code review. No edits, no remote computers.'
  const revue = 'Délègue une revue indépendante du code sans modifier les fichiers.'
  lead.visible.push('list_subagent_models')
  const namedReview = 'Délègue la revue complexe du code à Opus 5.6 Claude Max.'
  const reviewRoute = { provider: 'claude-local', model: 'claude-opus-5-6' }
  lead.selectionPolicy = { allowedRoutes: () => [reviewRoute] }
  for (const text of [namedReview, 'Délègue à Opus 5.6 Claude Max une revue complexe du code.', 'Delegate a complex code review to Opus 5.6 Claude Max.']) {
    const hint = await advise(text)
    check('explicit complex review checks the requested subscription: ' + text, hint.includes('Execution: Home') && hint.includes('Orchestrator:') && hint.includes('list_subagent_models') && hint.includes('verify the requested subscription') && !/Opus|Claude Max/.test(hint) && !lead.selects.length && !lead.sent.length)
    for (const visible of [['subagent'], ['list_subagent_models'], []]) {
      lead.visible = visible
      check('missing review capability never suggests an alternate route: ' + visible, lead.prompt().includes('Do not dispatch') && !/Orchestrator:|list_subagent_models/.test(lead.prompt()))
    }
    lead.visible = ['subagent', 'cloud_computer_task', 'list_subagent_models']
  }
  for (const text of ['Explain how to delegate a complex code review to Opus 5.6 Claude Max.', namedReview + ' Sans sous-agent.', namedReview + ' Private records.', 'Délègue la revue complexe du code à une autre équipe.']) {
    check('no inferred subscription mandate: ' + text, !(await advise(text)).includes('verify the requested subscription'))
  }
  for (const text of [review, revue, 'Please delegate an independent review of the tests without editing files.', 'Délègue une revue indépendante des tests, sans ordinateur distant.']) {
    const hint = await advise(text)
    check('read-only review retains local coordination: ' + text, hint.includes('Execution: Home') && hint.includes('Orchestrator:') && hint.includes('list_subagent_models') && !lead.selects.length && !lead.sent.length)
  }
  for (const text of [review + ' Do not delegate.', revue + ' Sans sous-agent.', 'Don’t delegate an independent review.', 'Ne délègue rien en parallèle.', review + ' Private records.', 'Review code in parallel. No edits.', 'Delegate an independent review without editing files or using subagents.']) {
    check('no broadened review scope: ' + text, !(await advise(text)).includes('Orchestrator:'))
  }
  lead.ctx.bail = () => () => 'cloud'
  const remote = await advise('Build an app frontend and backend in parallel')
  check('remote mission has no second delegation path', remote.includes('verbatim') && !remote.includes('Orchestrator:'), remote)
  for (const mode of ['local', 'hybrid', 'cloud']) {
    const owner = scoped('solo-' + mode)
    owner.status = 'running'
    owner.visible.push('cloud_computer_task', 'list_subagent_models')
    owner.ctx.bail = () => () => mode
    let position = 0
    const steer = async text => {
      const render = () => context.text({ scope: owner, agent: owner })
      render()
      const messages = [{ ...msg(text), id: 'steer-' + ++position, source: { kind: 'user' } }]
      await w.chat.onPreStep({ agent: owner, messages, turn: 1, step: position, modelSelection: owner.sel }, async () => ({ kind: 'enter', messages }))
      return render()
    }
    const job = 'Build a Monte Carlo simulation with frontend and backend in parallel'
    const normal = async () => {
      const advice = await steer(job)
      return where(owner, mode, job) === mode && (mode === 'local' ? advice.includes('Orchestrator:') : advice.includes('verbatim'))
    }
    check('initial coordination ' + mode, await normal())
    for (const limit of ['solo', 'by yourself', 'on your own', 'avoid delegation', 'no subagents', 'seul', 'toi-même', 'sans déléguer', 'sans sous-agent', 'sans aucune délégation', 'ne délègue rien']) {
      const text = job + '. ' + limit
      const advice = await steer(text)
      check('solo steering ' + mode + ': ' + limit, advice.includes('Execution: Home') && !/Orchestrator:|list_subagent_models|verbatim/.test(advice) && where(owner, mode, text) === 'local' && where(owner, mode, job) === 'local')
    }
    check('parallel work alone cannot revoke a delegation veto ' + mode, !(await steer(job)).includes('Orchestrator:') && where(owner, mode, job) === 'local')
    await steer('Tu peux déléguer.')
    check('explicit permission restores coordination ' + mode, await normal() && !owner.selects.length && !owner.sent.length)
  }
  const t = scoped('location')
  t.visible.push('cloud_computer_task')
  let ceiling = 'hybrid'
  t.ctx.bail = (scope, key) => scope === t.ctx && key === 'kybernos/computer-mode' ? () => ceiling : undefined
  const heavy = 'Build a Monte Carlo simulation with 1000000 iterations'
  const light = 'Build a dashboard'
  let serial = 0
  t.status = 'running'
  t.prompt = () => w.chat.workContext.text({ scope: t, agent: t })
  const enter = async (request, mode) => {
    ceiling = mode
    t.prompt()
    const messages = [{ ...msg(request), source: { kind: 'user' }, id: 'where' + ++serial }]
    await w.chat.onPreStep({ agent: t, messages, turn: serial, step: 1, modelSelection: t.sel }, async () => ({ kind: 'enter', messages }))
    check('no dispatch before refresh ' + serial, where(t, mode, request) === 'local')
    return t.prompt()
  }
  const beforeTool = hooks.get('tools/pre-execute')
  const planner = scoped('planning-only')
  planner.session.id = planner.id
  planner.status = 'running'
  planner.visible.push('create_goal', 'update_goal', 'cloud_computer_task')
  planner.ctx.bail = () => () => 'cloud'
  for (const [request, expected] of [
    ['Create a Goal to build an app frontend and backend in parallel.', 'create_goal'],
    ['Créer un objectif : produire un rapport.', 'create_goal'],
    ['Mets à jour l’objectif pour développer une application.', 'update_goal'],
    ['Edit my Goal.', 'update_goal'],
    ['Create a Timeline for a dashboard.', 'Timeline'],
    ['Actualise la Timeline.', 'Timeline']
  ]) {
    const messages = [{ ...msg(request), id: request, source: { kind: 'user' } }]
    const render = () => w.chat.workContext.text({ scope: planner, agent: planner })
    render()
    await w.chat.onPreStep({ agent: planner, turn: ++serial, step: 1, messages, modelSelection: planner.sel }, async () => ({ kind: 'enter', messages }))
    const plan = render()
    check('planning only: ' + request, plan.includes(expected) && plan.includes('Do not execute the described deliverable') && !/Orchestrator:|Inspect the project|verbatim/.test(plan))
    check('planning stays Home: ' + request, where(planner, 'cloud', request) === 'local' && w.chat.workStatus(planner.id)?.location === 'local' && !planner.selects.length)
  }
  // Compare the admitted plan, not the rejected first turn of a model switch.
  for (const [request, mode, location, hint, veto] of [
    [heavy, 'hybrid', 'hybrid', 'verbatim'],
    [light, 'cloud', 'cloud', 'verbatim'],
    [light, 'hybrid', 'local', 'Execution: Home'],
    ['Build an app frontend and backend in parallel', 'local', 'local', 'list_subagent_models'],
    ['Create a spreadsheet of sales', 'local', 'local', 'Matching catalog skills: xlsx'],
    [heavy + '. Home only. Do not delegate.', 'cloud', 'local', 'Execution: Home', true]
  ]) {
    let reference
    for (const variant of ['off', 'auto', 'chosen', 'session-off']) {
      const id = 'compare-' + variant
      const setup = routing({ reg: { routingAuto: variant !== 'off', routingDecider: 'rules' }, off: variant === 'session-off' ? [id] : [] })
      const actor = scoped(id, variant === 'chosen' ? { ...DEFAULT, model: 'chosen', reasoningEffort: 'high' } : DEFAULT)
      actor.session.id = id
      actor.status = 'running'
      actor.visible.push('cloud_computer_task', 'list_subagent_models', 'timeline_read', 'timeline_pull')
      actor.ctx.bail = (scope, key) => scope === actor.ctx && key === 'kybernos/computer-mode' ? () => mode : undefined
      const render = () => setup.chat.workContext.text({ agent: actor, scope: actor })
      const enterTurn = async (turn, messages) => {
        render()
        return setup.chat.onPreStep({ agent: actor, turn, step: 1, messages, modelSelection: actor.sel }, async () => ({ kind: 'enter', messages: [...messages, catalog('xlsx')] }))
      }
      let turn = 1
      let result = await enterTurn(turn, [{ ...msg(request), source: { kind: 'user' } }])
      if (result.kind === 'reject') {
        check('switch not published before replay: ' + request, setup.chat.workStatus(id) === null && actor.sent.length === 1)
        setup.chat.endWork(actor.session, { type: 'turn/end', data: { turn } })
        result = await enterTurn(++turn, actor.sent.map(s => s.m))
      }
      const prompt = render(), summary = setup.chat.workStatus(id)
      const label = variant + ' / ' + request
      check('admitted strategy ' + label, result.kind === 'enter' && summary?.turn === turn && summary.location === location && setup.chat.workLocation(actor, mode, request) === location && prompt.includes(hint), prompt)
      if (variant === 'off') reference = prompt
      check('same strategy ' + label, reference === prompt)
      check('model selection ' + label, variant === 'auto'
        ? actor.selects.length === 1 && turn === 2 && actor.sel.model !== DEFAULT.model
        : !actor.selects.length && !actor.sent.length && (variant === 'chosen'
            ? actor.sel.model === 'chosen' && actor.sel.reasoningEffort === 'high'
            : actor.sel.model === DEFAULT.model))
      for (const tool of ['computer_exec', 'subagent']) check('execution veto ' + tool + ' ' + label, Boolean(setup.chat.workDenial(actor, tool)) === Boolean(veto))
      setup.chat.endWork(actor.session, { type: 'turn/end', data: { turn } })
      check('clear after turn ' + label, !render() && setup.chat.workStatus(id) === null && !setup.chat.workDenial(actor, 'computer_exec'))
    }
  }
  // Capture a new ToolStep on replay. A same-name replacement after capture is not declared.
  for (const [request, mode, tool, marker] of [
    [heavy, 'hybrid', 'cloud_computer_task', 'verbatim'],
    [light, 'cloud', 'cloud_computer_task', 'verbatim'],
    ['Build an app frontend and backend in parallel', 'local', 'subagent', 'Orchestrator:'],
    ['Create a spreadsheet of sales', 'local', 'skill', 'Matching catalog skills: xlsx']
  ]) {
    const changes = ['renewed', 'hidden', 'replaced', ...(tool === 'skill' ? ['catalog removed', 'invoked'] : [])]
    for (const change of changes) {
      const label = tool + ' / ' + mode + ' / ' + change
      const { chat } = routing({ reg: { routingAuto: true, routingDecider: 'rules' } })
      const agent = scoped('replay-' + change)
      agent.session.id = agent.id
      agent.status = 'running'
      let live = [{ name: tool }, { name: 'list_subagent_models' }]
      agent.ctx.get = () => ({ getAll: () => live })
      agent.ctx.bail = (_, key) => key === 'kybernos/computer-mode' ? () => mode : undefined
      const render = toolStep => chat.workContext.text({ scope: agent, agent, toolStep })
      const run = (turn, messages, extra) => chat.onPreStep({ agent, turn, step: 1, messages, modelSelection: agent.sel },
        async () => ({ kind: 'enter', messages: [...messages, ...extra] }))
      render({ agent, declarations: live })
      const first = await run(1, [{ ...msg(request), source: { kind: 'user' } }], [])
      check('switch before dispatch ' + label, first.kind === 'reject' && agent.sent.length === 1 && chat.workLocation(agent, mode, request) === 'local')
      chat.endWork(agent.session, { type: 'turn/end', data: { turn: 1 } })
      live = live.map(item => ({ ...item }))
      render({ agent, declarations: change === 'hidden' ? live.slice(1) : live })
      if (change === 'replaced') live = live.map(item => ({ ...item }))
      const extra = [catalog('xlsx')]
      if (change === 'catalog removed') extra.push(catalog('docx'))
      if (change === 'invoked') extra.push({ source: { kind: 'skill-invocation', name: 'xlsx' } })
      const replay = await run(2, agent.sent.map(s => s.m), extra)
      const prompt = render(), allowed = change === 'renewed'
      const location = allowed ? mode : 'local'
      check('refresh tool advice ' + label, replay.kind === 'enter' && prompt.includes(marker) === allowed && agent.selects.length === 1)
      check('refresh placement ' + label, chat.workStatus(agent.id)?.location === location && chat.workLocation(agent, mode, request) === location)
      if (tool === 'subagent') check('refresh model discovery ' + label, prompt.includes('list_subagent_models') === allowed)
    }
  }
  const attempt = (name, agent = t) => beforeTool ? beforeTool({ name, agent }, async () => ({ kind: 'passed' })) : { kind: 'passed' }
  const launch = (args, next = async () => ({ kind: 'passed' })) => beforeTool({ agent: t, name: 'subagent', arguments: args }, next)
  await enter(namedReview, 'cloud')
  check('missing discovery blocks even the named route', (await launch(reviewRoute)).kind === 'deny')
  t.visible.push('list_subagent_models')
  for (const [label, policy] of [
    ['absent', undefined], ['disabled', { allowedRoutes: () => undefined }], ['empty', { allowedRoutes: () => [] }],
    ['unavailable', { allowedRoutes: () => { throw Error('unavailable') } }],
    ['mismatched pairs', { allowedRoutes: () => [{ ...reviewRoute, provider: 'api' }, { ...reviewRoute, model: 'other' }] }]
  ]) {
    t.selectionPolicy = policy
    check('visible tools alone cannot authorize a reviewer: ' + label, t.prompt().includes('Do not dispatch') && (await launch(reviewRoute)).kind === 'deny')
  }
  t.selectionPolicy = lead.selectionPolicy
  check('authorized reviewer can be proposed', t.prompt().includes('Orchestrator:'))
  t.selectionPolicy = { allowedRoutes: () => [] }
  check('revocation after planning prevents dispatch', (await launch(reviewRoute)).kind === 'deny')
  t.selectionPolicy = lead.selectionPolicy
  for (const args of [undefined, {}, { model: reviewRoute.model }, { ...reviewRoute, provider: 'api' }, { ...reviewRoute, model: 'claude-opus-5-5' }]) {
    check('no implicit or substitute reviewer: ' + JSON.stringify(args), (await launch(args)).kind === 'deny')
  }
  for (const name of ['workflow', 'send_message', 'subagent_fork', 'subagent_codex', 'cloud_computer_task']) check('no alternate review channel: ' + name, (await attempt(name)).kind === 'deny')
  const refusal = { kind: 'deny', reason: 'child not authorized' }
  const previousBail = t.ctx.bail
  check('missing subscription check denies a pinned review', (await launch(reviewRoute)).kind === 'deny')
  let maxCheck = async () => false
  t.ctx.bail = (scope, key) => key === 'kybernos/max-reviewer' ? maxCheck : previousBail(scope, key)
  check('no Max subscription, no dispatch', (await launch(reviewRoute)).kind === 'deny')
  maxCheck = async () => { throw Error('unavailable') }
  check('failed subscription check denies dispatch', (await launch(reviewRoute)).kind === 'deny')
  maxCheck = async () => { t.selectionPolicy = { allowedRoutes: () => [] }; return true }
  check('revoked during subscription probe', (await launch(reviewRoute)).kind === 'deny')
  t.selectionPolicy = lead.selectionPolicy
  maxCheck = async () => true
  check('exact route still needs downstream authorization', await launch(reviewRoute, async () => refusal) === refusal && (await launch(reviewRoute)).kind === 'passed')
  w.reg.routingPrivateAll = true
  check('a fresh prompt does not advertise a newly restricted route', t.prompt().includes('Do not dispatch') && !t.prompt().includes('Orchestrator:'))
  check('privacy enabled after named planning prevents review', (await launch(reviewRoute)).kind === 'deny')
  delete w.reg.routingPrivateAll
  maxCheck = async () => { w.reg.routingPrivateAll = true; return true }
  check('privacy enabled during named subscription probe prevents review', (await launch(reviewRoute)).kind === 'deny')
  delete w.reg.routingPrivateAll
  t.ctx.bail = previousBail
  check('review discovery and interrupt remain available', (await attempt('list_subagent_models')).kind === 'passed' && (await attempt('interrupt_agent')).kind === 'passed')
  await w.chat.onPreStep({ agent: t, messages: [], turn: serial, step: 2, modelSelection: t.sel }, async () => ({ kind: 'enter', messages: [] }))
  check('tool results cannot release the named route', (await launch({})).kind === 'deny')
  w.reg.routingPrivateAll = true
  const restrictedReview = await enter(namedReview, 'local')
  delete w.reg.routingPrivateAll
  check('restricted review retains a dispatch veto after privacy is relaxed', restrictedReview.includes('Do not dispatch') && (await launch({})).kind === 'deny')
  for (const name of ['workflow', 'subagent_fork', 'send_message', 'cloud_computer_task']) check('restricted review also blocks ' + name, (await attempt(name)).kind === 'deny')
  {
    const messages = [{ ...msg(namedReview), id: 'repeat-review', source: { kind: 'user' } }]
    await w.chat.onPreStep({ agent: t, messages, turn: serial, step: 3, modelSelection: t.sel }, async () => ({ kind: 'enter', messages }))
    const hint = t.prompt()
    check('a same-turn repeat must not advertise a blocked reviewer', hint.includes('Do not dispatch') && !hint.includes('Orchestrator:') && (await launch(reviewRoute)).kind === 'deny')
  }
  await enter(namedReview, 'local')
  t.visible.pop()
  check('discovery revocation blocks the named route', (await launch(reviewRoute)).kind === 'deny')
  await enter(light, 'local')
  check('unrelated next turn keeps default delegation', (await launch({})).kind === 'passed')
  const remoteCalls = ['computer_exec', 'computer_read', 'computer_write', 'cloud_computer_task']
  // A disappearing Thinking label must not lift admitted user limits before turn/end.
  for (const phase of ['abort', 'reject', 'pending release']) {
    const agent = scoped('limit-' + phase)
    agent.session.id = agent.id
    agent.status = 'running'
    const controller = new AbortController()
    const render = () => w.chat.workContext.text({ scope: agent, agent })
    const submit = (step, text, next) => {
      render()
      const messages = [{ ...msg(text), id: 'limit-' + step, source: { kind: 'user' } }]
      return w.chat.onPreStep({ agent, turn: 3, step, messages, signal: controller.signal, modelSelection: agent.sel }, next || (async () => ({ kind: 'enter', messages })))
    }
    const restricted = async label => {
      for (const name of [...remoteCalls, 'subagent', 'subagent_fork']) check(label + ' retains veto: ' + name, (await attempt(name, agent)).kind === 'deny')
      check(label + ' permits cleanup', (await attempt('computer_stop', agent)).kind === 'passed')
    }
    await submit(1, 'Home only. Do not delegate.')
    render()
    if (phase === 'abort') controller.abort()
    else await submit(2, 'You may delegate.', async () => {
      if (phase === 'pending release') await restricted(phase)
      return { kind: 'reject' }
    })
    w.chat.endWork(agent.session, { type: 'turn/end', data: { turn: 2 } })
    check('hide inactive plan: ' + phase, w.chat.workStatus(agent.id) === null)
    await restricted('after ' + phase)
    w.chat.endWork(agent.session, { type: 'turn/end', data: { turn: 3 } })
    check('retire both limits: ' + phase, !render() && (await attempt('computer_exec', agent)).kind === 'passed' && (await attempt('subagent', agent)).kind === 'passed')
  }
  for (const limit of ['No remote computers.', 'Home only.', 'Sans ordinateur distant.', 'Uniquement en local.', 'Sans cloud.']) {
    const request = heavy + '. ' + limit
    await enter(request, 'cloud')
    check('explicit Home also blocks hosted task: ' + limit, where(t, 'cloud', request) === 'local')
    for (const name of remoteCalls) {
      check('explicit Home denies ' + name + ': ' + limit, (await attempt(name)).kind === 'deny')
    }
    check('stop, local reads and sibling stay independent', (await attempt('computer_stop')).kind === 'passed' && (await attempt('read')).kind === 'passed' && (await attempt('computer_exec', lead)).kind === 'passed')
  }
  await enter(heavy, 'cloud')
  check('new unrestricted request defers to downstream policy', (await attempt('computer_exec')).kind === 'passed')
  for (const [step, messages] of [[2, [{ ...msg('Home only.'), id: 'short-home', source: { kind: 'user' } }]], [3, []]]) {
    t.prompt()
    await w.chat.onPreStep({ agent: t, messages, turn: serial, step, modelSelection: t.sel }, async () => ({ kind: 'enter', messages }))
    check('short Home instruction persists through step ' + step, t.prompt().includes('Execution: Home') && (await attempt('computer_write')).kind === 'deny' && (await attempt('computer_list')).kind === 'passed')
  }
  await enter(light, 'local')
  check('Home by default does not veto Run on', (await attempt('computer_exec')).kind === 'passed')
  for (const limit of ['Sans sous-agent.', 'Sans déléguer.', 'Ne délègue pas.', 'No subagents.', 'Do not delegate.', 'Avoid delegation.', 'Sans aucune délégation.', 'Ne délègue rien.',
    'Ne délègue surtout pas.', 'N’utilise jamais les sous-agents.', 'Ne lance pas un sous-agent.', 'Sans utiliser de sous-agents.',
    'Do not use subagents.', 'Don’t spawn a sub-agent.', 'Never launch any subagents.', 'Without using subagents.']) {
    const request = heavy + '. ' + limit
    await enter(request, 'cloud')
    check('explicit solo keeps hosted task local: ' + limit, where(t, 'cloud', request) === 'local')
    check('solo advice excludes assignments: ' + limit, t.prompt().includes('Work alone.') && !/before delegation|each assignment|coordination and delegation|Orchestrator:/.test(t.prompt()))
    for (const name of ['subagent', 'subagent_fork', 'subagent_codex', 'subagent_custom', 'workflow', 'cloud_computer_task', 'send_message']) {
      check('explicit solo denies ' + name + ': ' + limit, (await attempt(name)).kind === 'deny')
    }
    check('solo alone keeps direct computer tools available: ' + limit, (await attempt('computer_exec')).kind === 'passed')
    check('solo permits interrupt and wait: ' + limit, (await attempt('interrupt_agent')).kind === 'passed' && (await attempt('wait_agent')).kind === 'passed')
    check('solo keeps listing, local work and sibling independent', (await attempt('list_agents')).kind === 'passed' && (await attempt('read')).kind === 'passed' && (await attempt('subagent', lead)).kind === 'passed')
  }
  for (const request of ['Build a solo game', 'Crée un seul tableau de bord', 'Delegate an independent code review. No edits, no remote computers.',
    'Do not use a remote computer. Delegate an independent code review.', 'Ne lance pas les tests. Délègue la revue du code.', 'Use subagents for the review.']) {
    await enter(request, 'local')
    check('no hard delegation veto: ' + request, (await attempt('subagent')).kind === 'passed')
    check('no false solo instruction: ' + request, !t.prompt().includes('Work alone.'))
    check('local workflow still available: ' + request, (await attempt('workflow')).kind === 'passed')
  }
  const downstream = { kind: 'deny', reason: 'worker policy' }
  check('allowing local review cannot override worker policy', await beforeTool({ name: 'subagent_codex', agent: t }, async () => downstream) === downstream)
  await enter('Sans sous-agent.', 'local')
  check('short solo instruction alone blocks launches', (await attempt('subagent')).kind === 'deny' && (await attempt('list_subagent_models')).kind === 'passed')
  await enter('Home only. Do not delegate.', 'cloud')
  let follow = 1
  const amend = async (text, source = 'user', kind = 'enter') => {
    t.prompt()
    const messages = [{ ...msg(text), source: { kind: source }, id: 'follow-' + ++follow }]
    await w.chat.onPreStep({ agent: t, messages, turn: serial, step: follow, modelSelection: t.sel }, async () => ({ kind, messages }))
    return t.prompt()
  }
  for (const [text, source] of [['Ajoute les tests.'], [namedReview], ['Tu peux déléguer.', 'connector'], ['Use the remote computer.', 'connector'], ['Explain why I said “You may delegate.”'], [heavy]]) {
    const advice = await amend(text, source)
    check('retain solo advice: ' + text, advice.includes('Work alone.'))
    check('retain both limits: ' + text, advice.includes('Execution: Home') && where(t, 'cloud', text) === 'local' && (await attempt('computer_exec')).kind === 'deny' && (await attempt('subagent')).kind === 'deny')
  }
  await amend('You may delegate.', 'user', 'reject')
  await w.chat.onPreStep({ agent: t, messages: [], turn: serial, step: ++follow, modelSelection: t.sel }, async () => ({ kind: 'enter', messages: [] }))
  t.prompt()
  check('empty step cannot admit rejected permission', (await attempt('subagent')).kind === 'deny')
  await amend('Continue.')
  check('rejected release has no effect', (await attempt('subagent')).kind === 'deny')
  check('rejected release cannot restart an idle agent', (await attempt('send_message')).kind === 'deny')
  await amend('You may delegate.')
  check('remove solo advice on release', !t.prompt().includes('Work alone.'))
  check('explicit release defers messaging to downstream policy', await beforeTool({ name: 'send_message', agent: t }, async () => downstream) === downstream)
  await amend(heavy)
  check('only Home remains', where(t, 'cloud', heavy) === 'local' && (await attempt('computer_write')).kind === 'deny' && (await attempt('subagent')).kind === 'passed')
  check('Home allows local workflows but not cloud workers', (await attempt('workflow')).kind === 'passed' && (await attempt('cloud_computer_task')).kind === 'deny')
  await amend('Use the remote computer.')
  await amend(heavy)
  check('both limits explicitly lifted', where(t, 'cloud', heavy) === 'cloud' && (await attempt('computer_exec')).kind === 'passed')
  t.session.id = t.id
  await enter('Delegate an independent code review. No edits, no remote computers.', 'cloud')
  const member = (id, parentSession) => {
    const child = scoped(id)
    child.status = 'running'
    Object.assign(child.session, { id, header: { origin: 'subagent', parentSession, delegationDepth: 1 } })
    return child
  }
  const childStep = async (agent, turn = 1, step = 1) => {
    const messages = [msg('Use the remote computer.')]
    await w.chat.onPreStep({ agent, messages, turn, step, modelSelection: agent.sel }, async () => ({ kind: 'enter', messages }))
  }
  const reviewer = member('local-reviewer', t.id)
  const nested = member('nested-reviewer', reviewer.id)
  const unrelated = member('separate-reviewer', 'other-session')
  await childStep(reviewer); await childStep(nested); await childStep(unrelated)
  for (const name of remoteCalls) {
    check('child inherits Home: ' + name, (await attempt(name, reviewer)).kind === 'deny' && (await attempt(name, nested)).kind === 'deny')
    check('unrelated child independent: ' + name, (await attempt(name, unrelated)).kind === 'passed')
  }
  check('Home review keeps local tools', (await attempt('read', reviewer)).kind === 'passed' && (await attempt('computer_stop', reviewer)).kind === 'passed' && !reviewer.selects.length)
  w.chat.endWork(t.session, { type: 'turn/end', data: { turn: serial } })
  await childStep(reviewer, 1, 2)
  for (const name of remoteCalls) check('child retains Home after parent finishes: ' + name, (await attempt(name, reviewer)).kind === 'deny')
  w.chat.endWork(reviewer.session, { type: 'turn/end', data: { turn: 1 } })
  await childStep(reviewer, 2)
  for (const name of remoteCalls) check('new child turn does not inherit stale restrictions: ' + name, (await attempt(name, reviewer)).kind === 'passed')
  for (const [request, mode, expected] of [
    [heavy, 'local', 'local'], [heavy, 'hybrid', 'hybrid'], [heavy, 'cloud', 'cloud'],
    [light, 'hybrid', 'local'], [light, 'cloud', 'cloud'], ['Crée une application sur mon Mac', 'cloud', 'local'],
    ['Build a dashboard for this private repo', 'cloud', 'local'], ['Explain this simulation', 'cloud', 'local'],
    ['Build a dashboard with my IBAN', 'cloud', 'local'], [heavy, 'other', 'local']
  ]) {
    const prompt = await enter(request, mode)
    check('manual placement: ' + request + ' / ' + mode, where(t, mode, request) === expected && !t.selects.length, prompt)
    if (expected !== 'local') check('admission names the selected location', t.prompt().toLowerCase().includes('execution: ' + expected))
  }
  for (const [from, to] of [['local', 'cloud'], ['hybrid', 'cloud'], ['cloud', 'hybrid']]) {
    await enter(heavy, from)
    ceiling = to
    t.prompt()
    check('no mid-step switch ' + from + ' to ' + to, where(t, to, heavy) === 'local')
    await enter(heavy, to)
    check('new admission permits ' + to, where(t, to, heavy) === to)
  }
  // A chat in an environment that holds repositories: ordinary code requests go there; what is private, sensitive or asked to stay does not.
  {
    let environment = true
    const usual = t.ctx.bail
    t.ctx.bail = (scope, key) => key === 'kybernos/computer-environment' ? () => environment : usual(scope, key)
    const code = ['Fix the login bug in the repo, it does not open on the phone', 'Corrige le bug du menu dans le code, il ne se ferme pas', 'Refactor the /cart function in this file and add tests']
    for (const request of code) for (const mode of ['cloud', 'hybrid']) {
      await enter(request, mode)
      check('in an environment, code goes there: ' + request + ' / ' + mode, where(t, mode, request) === mode && t.prompt().toLowerCase().includes('execution: ' + mode))
      check('the text of the environment passes the privacy rules too', where(t, mode, request, 'my IBAN is FR7630006000011234567890189') === 'local' && where(t, mode, request, 'npm ci') === mode)
      environment = false
      check('an environment taken away takes its permission: ' + mode, where(t, mode, request) === 'local')
      await enter(request, mode)
      check('without one, as before: ' + request + ' / ' + mode, where(t, mode, request) === 'local')
      environment = true
    }
    for (const request of ['Fix the bug in the code, on this Mac only', 'Fix the code that reads the password', 'Fix the code but do not send it to the cloud', 'Corrige le code sans cloud', 'Fix the code in ~/Projects/shop', 'Fix the code yourself', 'Summarise my last three contracts']) {
      await enter(request, 'cloud')
      check('stays Home in an environment: ' + request, where(t, 'cloud', request) === 'local')
    }
    await enter(code[0], 'local')
    check('Home stays Home', where(t, 'local', code[0]) === 'local')
    t.ctx.bail = usual
    await enter(heavy, 'hybrid')
  }
  check('a light or sensitive replacement cannot use a heavy hybrid decision', [light, heavy + ' with password', heavy + ' from this repo'].every(x => where(t, 'hybrid', x) === 'local'))
  check('a sibling agent cannot inherit authorization', where({}, 'cloud', heavy) === 'local')
  check('a different heavy job cannot reuse the decision', where(t, 'hybrid', heavy + ' and build another application') === 'local')
  w.reg.routingPrivateAll = true
  check('privacy revocation after admission blocks dispatch', where(t, 'hybrid', heavy) === 'local')
  w.reg.routingPrivateAll = false
  // Exercise the tool itself with a captured declaration and a fake transport.
  const computer = '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01'
  for (const mode of ['hybrid', 'cloud']) {
    for (const stage of ['before', 'plan', 'identity', 'title', 'stable']) {
      const posts = []
      let tools, clock = 100000
      const revoke = at => { if (stage === at) tools = at === 'identity' ? [{ name: 'cloud_computer_task' }] : [] }
      const tool = cloudComputerTaskTool(createComputerTurn({
        token: () => 'fixture', target: () => computer, mode: () => ceiling,
        allowed: (exec, m, q, extras) => !extras && where(exec.agent, m, q) === m,
        paid: async () => { revoke('plan'); return true },
        now: () => clock, sleep: async ms => { clock += ms }, turnId: () => 'test_tool',
        apiCall: async (path, { method, body }) => {
          if (method === 'POST') posts.push(body)
          if (path === '/v1/me/kyby') {
            revoke('identity')
            return { status: 200, body: { kyber_id: 'kyby_abc123', thread_id: computer } }
          }
          if (path === '/v1/threads') { revoke('title'); return { status: 201, body: { id: computer } } }
          if (path.endsWith('/dispatch')) return { status: 202, body: { message: { position: 7 } } }
          return { status: 200, body: { messages: [{ role: 'assistant', content: 'fixture answer' }] } }
        }
      }), x => x)
      tools = [tool]
      t.ctx.get = () => ({ getAll: () => tools })
      context.text({ scope: t, agent: t, toolStep: { agent: t, declarations: [tool] } })
      await enter(heavy, mode)
      check(mode + ' tool initially admitted: ' + stage, where(t, mode, heavy) === mode)
      revoke('before')
      const result = await tool.execute({ mission: heavy }, { agent: t })
      const expected = stage === 'before' ? 'home_required' : 'cloud_selection_changed'
      check(mode + ' tool dispatch: ' + stage, stage === 'stable'
        ? result.ok && result.answer === 'fixture answer' && posts.length === 2 && posts[1].message === heavy
        : result.error === expected && posts.length === (stage === 'title' ? 1 : 0), { result, posts })
    }
  }
}

console.log('standalone Kaby text requests')
{
  const w = routing({ reg: { routingAuto: true, routingFallback: 'none' } })
  const text = 'Analyse le bilan et le budget'
  const auto = await w.chat.selectTextModel(text)
  check('same pick as chat without creating a chat', auto && auto.provider + '/' + auto.model === (await w.chat.decide(text)).vue.pick && !Object.keys(w.decisions).length, auto)
  w.reg.routingPrimary = 'kybernos/flash'
  check('live fixed primary', (await w.chat.selectTextModel(text))?.model === 'flash')
  w.reg.routingPrimary = 'absent/unavailable'
  check('no silent default', await w.chat.selectTextModel(text) === null)
  w.reg.routingFallback = 'kybernos/haiku'
  check('configured fallback only', (await w.chat.selectTextModel(text))?.model === 'haiku')
  w.reg.routingAuto = false
  check('no parent chat in manual mode', await w.chat.selectTextModel(text) === null)
  const pinned = routing({ reg: { routingAuto: true, routingPrimary: 'custom/org/text', routingFallback: 'none' },
    io: { catalogue: async () => [M('custom/org/text', 1, {})] } })
  check('unscored fixed model keeps nested id', (await pinned.chat.selectTextModel(text))?.model === 'org/text')
  pinned.reg.routingLocalOnlyAuto = true
  check('fixed model cannot bypass local policy', await pinned.chat.selectTextModel(text) === null)
  const cards = await routing({ reg: { routingAuto: true, routingDecider: 'rules' } }).chat.selectTextModel('Affiche les projets à risque en cartes, triés par budget décroissant.')
  check('card views never select an image generator', cards && !['muse-image', 'pixel-draft'].includes(cards.model), cards)
  const flash = 'opencode-go/deepseek-v4.1-flash'
  const project = routing({ reg: { routingAuto: true, routingPrimary: 'kybernos/sonnet' },
    io: { catalogue: async () => [...POOL, M(flash, 1, {})] } })
  const plan = await project.chat.selectTextModel(text, flash)
  check('cancelled Project call cannot select any model', await project.chat.selectTextModel(text, flash, { signal: AbortSignal.abort() }) === null)
  check('Project keeps Kaby first and Flash second', plan.model === 'sonnet' && plan.fallback?.model === 'deepseek-v4.1-flash')
  project.reg.routingPrimary = flash
  check('never retry Flash on itself', !(await project.chat.selectTextModel(text, flash)).fallback)
  project.reg.routingPrimary = 'gone/unavailable'
  check('Flash takes over when the primary is absent', (await project.chat.selectTextModel(text, flash))?.provider === 'opencode-go')
  project.reg.routingFallback = 'none'
  check('explicit opt-out wins', await project.chat.selectTextModel(text, flash) === null)
  project.reg.routingFallback = 'auto'
  project.reg.routingLocalOnlyAuto = true
  check('no external backup for local-only requests', await project.chat.selectTextModel(text, flash) === null)
  const cloudFlash = 'kybernos/deepseek-v4.1-flash'
  const cloud = routing({ reg: { routingAuto: true, routingPrimary: 'kybernos/sonnet' },
    io: { catalogue: async () => [...POOL, M(cloudFlash, 1, {})] } })
  const routes = [flash, cloudFlash]
  const selected = await cloud.chat.selectTextModel(text, routes)
  check('Cloud Flash can back up Kaby without OpenCode', selected.model === 'sonnet' && selected.fallback?.provider === 'kybernos' && selected.fallback.model === 'deepseek-v4.1-flash')
  cloud.reg.routingFallback = 'none'
  check('no backup route overrides opt-out', !(await cloud.chat.selectTextModel(text, routes)).fallback)
  cloud.reg.routingLocalOnlyAuto = true
  cloud.reg.routingFallback = 'auto'
  check('both Flash routes respect local-only', await cloud.chat.selectTextModel(text, routes) === null)
}

console.log('Agent Teams in AI Routing: a teammate starts on the model its role needs')
{
  const YML = 'name: inbound-closer\nroles:\n  - id: qualifier\n    provider: kybernos\n    model: flash\n    prompt: |\n      Qualify inbound leads.\n      Fix the bug in their code sample.\n  - id: closer\n    prompt: Write the closing e-mail\n    needs:\n      modality: image\n  - id: data-analyst\n    prompt: |\n      Analyse the figures\nworkflow:\n  - x\n'
  const r = lireRoles(YML)
  check('the roles of a kyber.yml: ids, block and one-line prompts, modality', r.ids.join() === 'qualifier,closer,data-analyst' && r.roles.qualifier.prompt === 'Qualify inbound leads.\nFix the bug in their code sample.' && r.roles.closer.prompt === 'Write the closing e-mail' && r.roles.closer.modality === 'image' && r.roles['data-analyst'].prompt === 'Analyse the figures', r)
  const eq = lireEquipes({ 'inbound-closer': { roles: ['*'], biais: 1 }, 'Bad Id': { roles: ['*'] }, empty: { roles: [] } })
  check('the routed teams: a valid id with roles only', JSON.stringify(eq) === JSON.stringify({ 'inbound-closer': { roles: ['*'], biais: 1 } }), eq)
  const ids = () => ['qualifier', 'closer', 'data-analyst']
  check('a teammate name is its team and role, a second run too, a dashed role kept whole', JSON.stringify(membreDuNom('inbound-closer-qualifier', eq, ids)) === JSON.stringify({ team: 'inbound-closer', role: 'qualifier' }) && membreDuNom('inbound-closer-qualifier-2', eq, ids).role === 'qualifier' && membreDuNom('root/inbound-closer-data-analyst', eq, ids).role === 'data-analyst')
  check('another team or an unknown role is no member', membreDuNom('audit-qualifier', eq, ids) === null && membreDuNom('inbound-closer-boss', eq, ids) === null && membreDuNom('', eq, ids) === null)

  const dir = mkdtempSync(join(tmpdir(), 'kar-teams-'))
  mkdirSync(join(dir, 'kybers', 'inbound-closer'), { recursive: true })
  writeFileSync(join(dir, 'kybers', 'inbound-closer', 'kyber.yml'), YML)
  const lect = lecteurEquipes(dir)
  check('the team reader: the ids, a role, an unknown team', lect('inbound-closer', null).ids.length === 3 && lect('inbound-closer', 'qualifier').prompt.indexOf('Qualify') === 0 && lect('nope', null) === null && lect('../x', null) === null)

  // A child session as DSH makes it: its parent records its name in a « subagent/catalog » event.
  const LEAD = { provider: 'kybernos', model: 'flash' }
  const enfant = (id, nom) => {
    const a = fakeAgent(id, LEAD)
    const parent = { session: { ownEvents: () => [{ type: 'subagent/catalog', data: { childId: id, name: nom } }] } }
    a.session.header = { origin: 'subagent', parentSession: 'lead', delegationDepth: 1 }
    a.session.ownEvents = () => []
    a.ctx = { agents: { get: (pid) => (pid === 'lead' ? parent : undefined) } }
    return a
  }
  check('the name comes from the parent\'s catalog', await nomDuMembre(enfant('c0', 'inbound-closer-qualifier')) === 'inbound-closer-qualifier')
  const io = { nomDuMembre: (a) => nomDuMembre(a, { essais: 1, pause: 0 }), roleDeLEquipe: lect }
  const w = routing({ reg: { routingDecider: 'rules', routingTeams: { 'inbound-closer': { roles: ['*'], biais: 0 } } }, io })
  const c1 = enfant('c1', 'inbound-closer-qualifier')
  const out = await w.chat.onPreStep({ agent: c1, step: 1, messages: [msg('Here is the lead: ACME')], modelSelection: LEAD }, async () => 'next')
  check('a teammate in AI Routing: its role and task are read, it starts on the pick (coding here)', out !== 'next' && out.kind === 'reject' && c1.selects.join() === 'kybernos/haiku' && w.decisions.c1.team === 'inbound-closer' && w.decisions.c1.role === 'qualifier' && w.decisions.c1.sig.field === 'coding' && w.decisions.c1.from === 'kybernos/flash', { sel: c1.selects, d: w.decisions.c1 })
  check('its chain is kept, so a failed model moves to the next one as for Kaby', Array.isArray(w.decisions.c1.chain) && w.decisions.c1.chain[0] === 'kybernos/haiku' && w.decisions.c1.chain.length > 1)
  const c2 = enfant('c2', 'inbound-closer-closer')
  check('a role that makes pictures keeps the Lead\'s model', await w.chat.onPreStep({ agent: c2, step: 1, messages: [msg('x')], modelSelection: LEAD }, async () => 'next') === 'next' && c2.selects.length === 0 && w.decisions.c2.cause === 'role')
  const c3 = enfant('c3', 'audit-qualifier')
  const o3 = await w.chat.onPreStep({ agent: c3, step: 1, messages: [msg('x')], modelSelection: LEAD }, async () => 'next')
  check('a child of a team that is not routed is a plain delegation, as before (the Lead\'s model is kept)', o3 === 'next' && c3.selects.length === 0 && w.decisions.c3.cause === 'delegation')
  const w2 = routing({ reg: { routingDecider: 'rules', routingTeams: { 'inbound-closer': { roles: ['closer'], biais: 0 } } }, io })
  const c4 = enfant('c4', 'inbound-closer-qualifier')
  check('a role left in manual (per role) keeps the Lead\'s model', await w2.chat.onPreStep({ agent: c4, step: 1, messages: [msg('x')], modelSelection: LEAD }, async () => 'next') === 'next' && c4.selects.length === 0)
  const w3 = routing({ reg: { routingDecider: 'rules', routingAuto: false, routingTeams: { 'inbound-closer': { roles: ['*'], biais: 0 } } }, io })
  const c5 = enfant('c5', 'inbound-closer-qualifier')
  await w3.chat.onPreStep({ agent: c5, step: 1, messages: [msg('x')], modelSelection: LEAD }, async () => 'next')
  check('a team\'s own setting holds even with Auto Mode off for Kaby\'s chats', c5.selects.length === 1)
  rmSync(dir, { recursive: true, force: true })
}

console.log('Auto Mode at the first message of a chat')
{
  const w = routing({ reg: { routingDecider: 'rules' } })
  const a = fakeAgent('s1', DEFAULT)
  let idle
  a.idle = new Promise((r) => { idle = r })
  let nexts = 0
  const out = await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => { nexts += 1 })
  check('the picked model is selected before any call', a.selects.join() === 'kybernos/haiku', a.selects)
  check('the message is not sent again while the rejected turn still runs (it would never be claimed)', a.sent.length === 0)
  idle(); await a.idle; await Promise.resolve()
  check('the message is sent again for the new model once the agent is idle (a new id, next turn, waking)', a.sent.length === 1 && a.sent[0].m.id !== 'm1' && a.sent[0].when === 'next-turn' && a.sent[0].quiet === true)
  check('this step is rejected: no step opens, so no ghost turn on the old model (AR-01)', out !== undefined && out.kind === 'reject' && nexts === 0, out)
  check('the decision is kept for the composer and the failover', w.decisions.s1.routed === true && w.decisions.s1.pick === 'kybernos/haiku' && w.decisions.s1.via === 'rules')
  const again = await w.chat.onPreStep({ agent: a, step: 1, messages: [a.sent[0].m], modelSelection: a.sel }, async () => 'next')
  check('the message sent again is not read a second time', again === 'next' && a.selects.length === 1 && w.asked.length === 0)
}
{
  const w = routing({ reg: { routingDecider: 'rules' } })
  const a = fakeAgent('s2', { provider: 'openrouter', model: 'picked-by-me' })
  const out = await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Corrige ce bug')], modelSelection: a.sel }, async () => 'next')
  check('a model the person picked is never replaced', out === 'next' && a.selects.length === 0 && w.decisions.s2.cause === 'chosen')
  {
    // « On my machines » is a rule of Auto Mode only (owner, 2026-12-18): a cloud model picked by hand is kept and its calls go out.
    const wm = routing({ reg: { routingDecider: 'rules', routingLocalOnlyAuto: true } })
    const am = fakeAgent('sm', { provider: 'openrouter', model: 'cloud-by-hand' })
    const o = await wm.chat.onPreStep({ agent: am, step: 1, messages: [msg('Corrige ce bug')], modelSelection: am.sel }, async () => 'next')
    check('« On my machines »: a cloud model picked by hand is kept', o === 'next' && am.selects.length === 0 && wm.decisions.sm.cause === 'chosen')
    let calls = 0
    const nx = () => { calls += 1; return (async function * () { yield { type: 'finish', reason: { kind: 'stop' } } })() }
    for await (const c of wm.chat.onLlmStream({ sessionId: 'sm', provider: 'openrouter', tools: [{ name: 'x' }] }, nx)) void c
    check('« On my machines »: its call to the cloud goes through (not held like « 100 % private »)', calls === 1)
  }
  const off = routing({ off: ['s3'] })
  const b = fakeAgent('s3', DEFAULT)
  check('Auto Mode off for this chat: nothing happens', await off.chat.onPreStep({ agent: b, step: 1, messages: [msg('x')], modelSelection: DEFAULT }, async () => 'next') === 'next' && b.selects.length === 0)
  const glob = routing({ reg: { routingAuto: false } })
  const c = fakeAgent('s4', DEFAULT)
  check('Auto Mode off in Settings: nothing happens', await glob.chat.onPreStep({ agent: c, step: 1, messages: [msg('x')], modelSelection: DEFAULT }, async () => 'next') === 'next' && c.selects.length === 0)
  // 2026-12-15 (session afdb6401): a worker picked in the Composer keeps the chat's model; routing selected the same
  // model with another effort, that model/selection cleared the worker binding, and the lead answered instead of delegating.
  const wk = routing({ io: { workerActif: () => ({ workerId: 'codex', driverId: 'codex', modelId: 'gpt-6.3-astra', sessionId: 'sw' }) } })
  const cw = fakeAgent('sw', DEFAULT)
  check('a Composer worker bound to this chat: Auto stands down (no model/selection that would clear it)', await wk.chat.onPreStep({ agent: cw, step: 1, messages: [msg('Corrige ce bug')], modelSelection: DEFAULT }, async () => 'next') === 'next' && cw.selects.length === 0 && wk.decisions.sw === undefined, { sel: cw.selects, d: wk.decisions.sw })
  const wkOther = routing({ io: { workerActif: () => ({ workerId: 'codex', driverId: 'codex', sessionId: 'autre-chat' }) } })
  const cw2 = fakeAgent('sw2', DEFAULT)
  await wkOther.chat.onPreStep({ agent: cw2, step: 1, messages: [msg('Corrige ce bug')], modelSelection: DEFAULT }, async () => 'next')
  check('a Composer worker bound to another chat does not stop this chat\'s routing', wkOther.decisions.sw2 !== undefined && wkOther.decisions.sw2.routed === true, wkOther.decisions.sw2)
  const sub = fakeAgent('s5', DEFAULT, { header: { provider: 'x' } })
  sub.session.header = { origin: 'subagent', delegationDepth: 1 }
  check('a delegation is left alone', await w.chat.onPreStep({ agent: sub, step: 1, messages: [msg('Corrige ce bug')], modelSelection: DEFAULT }, async () => 'next') === 'next' && sub.selects.length === 0)
  // 2026-12-09: five subagents spawned from a chat on a free model inherited it (= the default) and were each routed to a paid model.
  const kid = fakeAgent('s5b', DEFAULT)
  kid.session.header = { origin: 'subagent', parentSession: 'lead', delegationDepth: 1 }
  check('a subagent on the default model keeps it: no routing, no paid model', await w.chat.onPreStep({ agent: kid, step: 1, messages: [msg('You are lane 5 of a platform test campaign. Fix the failing tests')], modelSelection: DEFAULT }, async () => 'next') === 'next' && kid.selects.length === 0 && w.decisions.s5b.cause === 'delegation', w.decisions.s5b)
  const d = fakeAgent('s6', DEFAULT)
  check('step 2 is never routed', await w.chat.onPreStep({ agent: d, step: 2, messages: [msg('Corrige ce bug')], modelSelection: DEFAULT }, async () => 'next') === 'next')
  const m = fakeAgent('s7', DEFAULT)
  const pic = await w.chat.onPreStep({ agent: m, step: 1, messages: [msg('Brouillon de logo pour une boulangerie')], modelSelection: DEFAULT }, async () => 'next')
  check('a picture request keeps the chat model (the creation tools make it), the suggestion is kept', pic === 'next' && m.selects.length === 0 && w.decisions.s7.cause === 'media' && w.decisions.s7.suggested === 'kybernos/pixel-draft')
}
{
  // Private data is read on this computer: the cloud decision model is never asked.
  let asked = 0
  const llm = { stream: async function * () { asked += 1; yield { type: 'text-delta', text: '{"field":"legal","level":"normal"}' } } }
  const w = routing({ llm })
  const a = fakeAgent('p1', DEFAULT)
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Vérifie cette carte d’identité')], modelSelection: DEFAULT }, async () => 'next')
  check('private data: the cloud decision model is not asked, a local or ZDR model is picked', asked === 0 && a.selects.join() === 'mistral/large' && w.decisions.p1.via === 'prive', [asked, a.selects])
  const b = fakeAgent('p2', DEFAULT)
  await w.chat.onPreStep({ agent: b, step: 1, messages: [msg('Relis ce texte')], modelSelection: DEFAULT }, async () => 'next')
  check('otherwise the Kybernos Cloud decision model reads the request', asked === 1 && w.decisions.p2.sig.field === 'legal' && w.decisions.p2.via.indexOf('cloud:') === 0, w.decisions.p2)
  const silent = routing({ llm: { stream: async function * () { throw new Error('down') } } })
  const c = fakeAgent('p3', DEFAULT)
  await silent.chat.onPreStep({ agent: c, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  check('a decision model that fails: the simple rules decide', silent.decisions.p3.via === 'rules-fallback' && silent.decisions.p3.sig.field === 'coding', silent.decisions.p3)
  const vide = routing({ llm: { stream: async function * () { yield { type: 'error', error: 'budget_held' } } } })
  const v = fakeAgent('p4', DEFAULT)
  await vide.chat.onPreStep({ agent: v, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  check('an empty answer is no answer: « did not answer », not « unreadable »', vide.decisions.p4.via === 'rules-fallback', vide.decisions.p4)
}
{
  const w = routing({ reg: { routingDecider: 'rules' } })
  const a = fakeAgent('f1', DEFAULT)
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  const r = await w.chat.onRequestError({ agent: a, failure: { code: 'QUOTA', message: 'quota' }, signal: new AbortController().signal }, async () => undefined)
  check('a routed chat whose model fails moves to the next of its chain', r === undefined && a.sel.model === 'sonnet' && w.decisions.f1.notice.to === 'kybernos/sonnet' && w.decisions.f1.notice.from === 'kybernos/haiku', w.decisions.f1)
  check('the failed model is noted for the cool-down', w.notes.length === 1 && w.notes[0].cle === 'kybernos/haiku')
  const kept = await w.chat.onRequestError({ agent: a, failure: { code: 'SERVER' }, signal: new AbortController().signal }, async () => ({ kind: 'retry' }))
  check('while the engine still retries, nothing moves', kept.kind === 'retry' && a.sel.model === 'sonnet')
  const ctx = await w.chat.onRequestError({ agent: a, failure: { code: 'CONTEXT_WINDOW_EXCEEDED' }, signal: new AbortController().signal }, async () => 'engine')
  check('a failure not about the model is the engine\'s', ctx === 'engine' && a.sel.model === 'sonnet')
  const b = fakeAgent('f9', DEFAULT)
  await w.chat.onPreStep({ agent: b, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  const chaine = w.decisions.f9.chain
  await w.chat.onRequestError({ agent: b, failure: { code: 'RATE_LIMIT', message: '429: {"message":"The rest of your budget for the last 7 days is held","code":"budget_held"}' }, signal: new AbortController().signal }, async () => undefined)
  const versAutre = chaine.slice(1).find((c) => c.indexOf('kybernos/') !== 0)
  check('the account budget held: no move to a dearer model of the same route, only to another route (or none)', b.sel.provider !== 'kybernos' ? b.sel.provider + '/' + b.sel.model === versAutre : (versAutre === undefined && b.selects.length === 1), { chaine, sel: b.sel, n: w.decisions.f9.notice })
  // The owner's real profile, 2026-12-18: the Kybernos Cloud gateway's own budget was spent, every kybernos/* model answered a 400
  // INVALID_REQUEST « Team budget exceeded ». The chat moves to another route, never to the next kybernos model; new chats avoid the route.
  {
    const g = routing({ reg: { routingDecider: 'rules', routingBias: 2 } })
    const c = fakeAgent('g1', DEFAULT)
    await g.chat.onPreStep({ agent: c, step: 1, messages: [msg('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR')], modelSelection: DEFAULT }, async () => 'next')
    const avant = g.decisions.g1.pick
    const GW = '400: {"message":"Team budget exceeded. Current spend: $50.01, limit: $50.00. To keep sending requests, a team owner or AI Gateway Budget Manager needs to raise the team budget in AI Gateway Budgets & Spend.","type":"invalid_request_error","code":"upstream_rejected"}'
    await g.chat.onRequestError({ agent: c, failure: { code: 'INVALID_REQUEST', message: GW }, signal: new AbortController().signal }, async () => undefined)
    const apres = g.decisions.g1.notice
    check('a gateway whose own budget is spent: the chat moves to another route, not to the next model of the same one', avant.indexOf('kybernos/') === 0 && apres !== null && apres.from === avant && (apres.to === null || apres.to.indexOf('kybernos/') !== 0), { avant, apres, chain: g.decisions.g1.chain })
    const d2 = fakeAgent('g2', DEFAULT)
    await g.chat.onPreStep({ agent: d2, step: 1, messages: [msg('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR')], modelSelection: DEFAULT }, async () => 'next')
    check('...and the next new chat routes around that route', typeof g.decisions.g2.pick === 'string' && g.decisions.g2.pick.indexOf('kybernos/') !== 0, g.decisions.g2.pick)
    const nb = routing({ reg: { routingDecider: 'rules' } })
    const e2 = fakeAgent('g3', DEFAULT)
    await nb.chat.onPreStep({ agent: e2, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
    const pris = nb.decisions.g3.pick
    await nb.chat.onRequestError({ agent: e2, failure: { code: 'PI_AI_ERROR', message: 'Provider is not configured: ' + pris.split('/')[0] }, signal: new AbortController().signal }, async () => undefined)
    check('a provider that is not signed in: the chat leaves its whole route', nb.decisions.g3.notice.from === pris && (nb.decisions.g3.notice.to === null || nb.decisions.g3.notice.to.split('/')[0] !== pris.split('/')[0]), nb.decisions.g3.notice)
    // Seen in the recette of 2026-12-22: the only scored model sat on a subscription that was signed out. Every message then failed on it.
    {
      const un = [{ ...POOL.find((m) => m.cle === pris), cle: 'openai-codex/gpt-x', route: 'openai-codex' }, M('mine/m1', null, {})]
      const sc = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => un, defaut: () => ({ provider: 'mine', model: 'm1' }) } })
      const c4 = fakeAgent('g4', { provider: 'mine', model: 'm1' })
      await sc.chat.onPreStep({ agent: c4, step: 1, messages: [msg('Bonjour')], modelSelection: c4.sel }, async () => 'next')
      const parti = c4.sel.provider
      await sc.chat.onRequestError({ agent: c4, failure: { code: 'PI_AI_ERROR', message: 'Provider is not configured: openai-codex' }, signal: new AbortController().signal }, async () => undefined)
      await sc.chat.onPreStep({ agent: c4, step: 1, messages: [{ ...msg('Et ensuite ?'), id: 'm2' }], modelSelection: c4.sel }, async () => 'next')
      check('...and with no scored model left, its next message goes back to the model it had', parti === 'openai-codex' && c4.sel.provider === 'mine' && sc.decisions.g4.pick === 'mine/m1', { parti, sel: c4.sel, pick: sc.decisions.g4.pick, raison: sc.decisions.g4.raison })
    }
    const h = routing({ reg: { routingDecider: 'rules' } })
    const e = fakeAgent('h1', DEFAULT)
    await h.chat.onPreStep({ agent: e, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
    const r400 = await h.chat.onRequestError({ agent: e, failure: { code: 'INVALID_REQUEST', message: '400: bad tool schema' }, signal: new AbortController().signal }, async () => 'engine')
    check('...an ordinary 400 is still the engine\'s', r400 === 'engine' && h.decisions.h1.notice === null)
  }
  // Owner, 2026-12-18: the chat moved to another route, but only for his NEXT message, and this one ended in red on the supplier's raw text.
  {
    const GW = '400: {"message":"Team budget exceeded. Current spend: $50.01, limit: $50.00. (https://supplier.example/d)","code":"upstream_rejected"}'
    const ko = (message = GW, code = 'INVALID_REQUEST') => (async function * () { yield { type: 'usage', usage: {} }; yield { type: 'finish', reason: { kind: 'error', failure: { message, code, status: 400 } } } })
    const tout = async (it) => { const out = []; for await (const x of it) out.push(x); return out }
    const texte = (out) => out.filter((x) => x.type === 'text-delta').map((x) => x.text).join('')
    const Q = 'Corrige ce bug dans mon projet'
    /** A routed chat whose supplier is spent; `rep` says how each other model answers. */
    const scene = async (rep, { id = 'rel', reg = {}, off = [] } = {}) => {
      const appels = []
      const llm = { resolveModelInfo: async () => ({}), stream: (o) => { appels.push(o); return rep(o) } }
      const w = routing({ reg: { routingDecider: 'rules', ...reg }, llm, off })
      const a = fakeAgent(id, DEFAULT)
      await w.chat.onPreStep({ agent: a, step: 1, messages: [msg(Q)], modelSelection: DEFAULT }, async () => 'next')
      return { w, a, appels, opts: { sessionId: id, provider: a.sel.provider, model: a.sel.model, maxTokens: 128000, tools: [{ name: 'x' }], messages: [msg(Q)] } }
    }
    const bon = (o) => (async function * () { yield { type: 'block-start', index: 0, blockType: 'text' }; yield { type: 'text-delta', index: 0, text: 'ok ' + o.model }; yield { type: 'finish', reason: { kind: 'stop' } } })()
    const un = await scene(bon)
    const avant = un.opts.provider + '/' + un.opts.model
    const out = await tout(un.w.chat.onLlmStream(un.opts, ko()))
    check('a spent supplier: the next model of the chain answers in the same turn, no error reaches the chat', avant.indexOf('kybernos/') === 0 && /^ok /.test(texte(out)) && !JSON.stringify(out).includes('budget') && out.filter((x) => x.type === 'finish').length === 1, out)
    check('...on another route, once, with its own token limit', un.appels.length === 1 && un.appels[0].provider !== 'kybernos' && un.appels[0].maxTokens === undefined && un.appels[0].tools.length === 1, un.appels)
    const cle = un.appels[0].provider + '/' + un.appels[0].model
    check('...the chat stays on it, and « Why » knows who replaced whom', un.a.sel.provider + '/' + un.a.sel.model === cle && un.w.decisions.rel.pick === cle && un.w.decisions.rel.notice.from === avant && un.w.decisions.rel.notice.to === cle, un.w.decisions.rel.notice)
    let deux0 = 0
    const deux = await scene((o) => (deux0++ === 0 ? ko('boom', 'SERVER')() : bon(o)))
    const out2 = await tout(deux.w.chat.onLlmStream(deux.opts, ko('worded', 'CLOUD_UNAVAILABLE')))
    check('a model that cannot take over leaves its place to the following one (and the worded code counts as a spent supplier)', deux.appels.length === 2 && /^ok /.test(texte(out2)), deux.appels.map((o) => o.provider + '/' + o.model))
    const rien = await scene(ko('boom', 'SERVER'))
    const out3 = await tout(rien.w.chat.onLlmStream(rien.opts, ko()))
    check('nobody can take over: the failure stays, once, for kybernos-cloud to word', out3.filter((x) => x.type === 'finish').length === 1 && out3[out3.length - 1].reason.kind === 'error' && rien.a.sel.provider === 'kybernos')
    const passe = await scene(bon)
    const passeDe = passe.opts.provider + '/' + passe.opts.model
    const essais = []
    for (let i = 0; i < 3; i++) essais.push(await tout(passe.w.chat.onLlmStream(passe.opts, ko('500: boom', 'SERVER'))))
    check('out of order for a moment (500): the engine tries again twice, then the next model answers this very message', essais.slice(0, 2).every((o) => o[o.length - 1].reason.kind === 'error') && /^ok /.test(texte(essais[2])) && essais[2].filter((x) => x.type === 'finish').length === 1 && passe.w.decisions.rel.notice.from === passeDe && passe.w.decisions.rel.notice.code === 'SERVER', { texte: texte(essais[2]), notice: passe.w.decisions.rel.notice })
    const alterne = await scene(bon)
    for (const r of [ko('500: boom', 'SERVER'), ko('500: boom', 'SERVER'), () => bon(alterne.opts), ko('500: boom', 'SERVER')]) essais.push(await tout(alterne.w.chat.onLlmStream(alterne.opts, r)))
    const budget = await scene(bon)
    for (let i = 0; i < 4; i++) essais.push(await tout(budget.w.chat.onLlmStream(budget.opts, ko('429: budget_held', 'RATE_LIMIT'))))
    check('...an answer in between starts the count again, and a budget refusal is not an outage', alterne.appels.length === 0 && budget.appels.length === 0)
    const ecrit = await scene(bon)
    const out4 = await tout(ecrit.w.chat.onLlmStream(ecrit.opts, () => (async function * () { yield { type: 'text-delta', index: 0, text: 'half' }; yield * ko()() })()))
    check('an answer already begun is never continued by another model', ecrit.appels.length === 0 && texte(out4) === 'half' && out4[out4.length - 1].reason.kind === 'error')
    const autre = await scene(bon)
    const out5 = await tout(autre.w.chat.onLlmStream(autre.opts, ko('400: bad tool schema')))
    check('an ordinary 400 is left alone', autre.appels.length === 0 && out5[out5.length - 1].reason.failure.message === '400: bad tool schema')
    const main = await scene(bon)
    await tout(main.w.chat.onLlmStream({ ...main.opts, model: 'picked-by-hand' }, ko()))
    main.w.off.push('rel')
    await tout(main.w.chat.onLlmStream(main.opts, ko()))
    check('a model picked by hand, or Auto Mode off in the chat: no other model answers in its place', main.appels.length === 0)
    // Routing recette, 2026-12-18: a patient message sent to « My GPU » waited for five retries of a 500, then ended in red.
    const G = [M('kybernos-gpu/flash', 0, { generic: 70, coding: 80, writing: 70 }, { local: true, gpu: true }), M('kybernos/cher', 20, { generic: 95, coding: 95, writing: 95 }, { zdr: true }), M('kybernos/doux', 1, { generic: 92, coding: 92, writing: 92 }, { zdr: true }), M('kybernos/garde', 0.1, { generic: 94, coding: 94, writing: 94 })]
    const vue = decider({ field: 'coding', level: 'draft', style: 'agent' }, G, { memoire: { local: false, zdr: true, eu: false, notes: ['n'] } })
    check('a #privacy note: My GPU first, then the cheapest model good enough that keeps nothing, never one that keeps data', vue.chain.map((x) => x.m.cle).join() === 'kybernos-gpu/flash,kybernos/doux,kybernos/cher', vue.chain.map((x) => x.m.cle))
    check('a patient message is read as medical by the simple rules, « Mme Test » does not make it code', lireDemande('Mme Test, patiente diabétique sous metformine : résume son dossier en une phrase.', {}).field === 'medical')
    const gpuKo = await scene(bon, { id: 'gpu' })
    gpuKo.w.decisions.gpu.pick = 'kybernos-gpu/flash'
    gpuKo.w.decisions.gpu.chain = ['kybernos-gpu/flash', 'kybernos/sonnet']
    const outG = await tout(gpuKo.w.chat.onLlmStream({ ...gpuKo.opts, provider: 'kybernos-gpu', model: 'flash' }, ko('500: {"message":"My GPU: the server refused the task (internal_error, 500).","type":"kybernos_gpu","code":"internal_error"}', 'SERVER')))
    check('My GPU does not start: the next model of the chain answers in the same turn', gpuKo.appels.length === 1 && texte(outG) === 'ok sonnet' && gpuKo.w.decisions.gpu.notice.from === 'kybernos-gpu/flash', outG)
    const stop = new AbortController(); stop.abort()
    const arret = await scene(bon)
    await tout(arret.w.chat.onLlmStream({ ...arret.opts, signal: stop.signal }, ko()))
    check('a turn the person stopped is not taken over', arret.appels.length === 0)
    const titre = await scene(bon)
    const { tools, ...sans } = titre.opts
    await tout(titre.w.chat.onLlmStream(sans, ko()))
    check('a side request (a title) is answered by another model without moving the chat', titre.appels.length === 1 && titre.a.sel.provider === 'kybernos')
    const local = await scene(bon, { id: 'prv', reg: { routingMode: 'local' } })
    check('Local only: the chain holds local models only, so no cloud model can take over', (local.w.decisions.prv.chain || []).every((x) => x.indexOf('ollama-local/') === 0), local.w.decisions.prv.chain)
  }
  // Golden recette 2026-12-09, K.27: a Free account (no card: a hard ceiling) asks for Sonnet with Kaby's long prompt; the server refuses it
  // because its worst case does not fit in what is left (402 insufficient_quota, « budget for the last 30 days is used up »), while a cheaper
  // model of the same route fits. The chat must move to a CHEAPER model of that route, never stay without a fallback and never go dearer.
  // Only the Kybernos route answers on this account (no key of its own, no local model), as on the recette's Free account.
  const k = routing({ reg: { routingDecider: 'rules', routingPrimary: 'kybernos/sonnet' }, io: { sains: (chain) => chain.filter((x) => x.indexOf('kybernos/') === 0) } })
  const c = fakeAgent('k27', DEFAULT)
  await k.chat.onPreStep({ agent: c, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  check('K.27 setup: the chat starts on Sonnet, with dearer and cheaper models of the same route in its chain', c.sel.model === 'sonnet' && k.decisions.k27.chain.indexOf('kybernos/haiku') > 0, k.decisions.k27)
  await k.chat.onRequestError({ agent: c, failure: { code: 'QUOTA', message: '402: {"message":"Your budget for the last 30 days is used up.","type":"insufficient_quota","code":"insufficient_quota"}' }, signal: new AbortController().signal }, async () => undefined)
  const prixDe = (cle) => POOL.find((m) => m.cle === cle).prix
  const vers = c.sel.provider + '/' + c.sel.model
  check('K.27: refused for the budget, the chat moves to a cheaper model of the same route', c.sel.provider === 'kybernos' && vers !== 'kybernos/sonnet' && prixDe(vers) < prixDe('kybernos/sonnet') && k.decisions.k27.notice.to === vers, { vers, n: k.decisions.k27.notice })
  await k.chat.onRequestError({ agent: c, failure: { code: 'QUOTA', message: '402: {"message":"Your budget for the last 30 days is used up.","code":"insufficient_quota"}' }, signal: new AbortController().signal }, async () => undefined)
  const vers2 = c.sel.provider + '/' + c.sel.model
  check('K.27: refused again, it goes cheaper still (never back to a dearer one)', vers2 === vers || prixDe(vers2) < prixDe(vers), { vers, vers2 })
}
console.log('a used-up quota routes to a free model (recette 2026-12-12, I.14)')
{
  const FREE = POOL.concat([M('kybernos/muse-free', 0, { generic: 72, finance: 60, coding: 70, legal: 55 }), M('kybernos/flint-free', 0, { generic: 60, finance: 50, coding: 58, legal: 45 })])
  const bv = decider({ field: 'finance', level: 'expert' }, FREE, { budgetVide: true })
  check('the budget refuses paid calls: an expert request goes to the BEST free model, whatever the bar', bv.pick.m.cle === 'kybernos/muse-free' && bv.raison === 'budget', [bv.pick.m.cle, bv.raison])
  const pinned = decider({ field: 'coding', level: 'normal' }, FREE, { budgetVide: true, epingles: { 'coding/normal': 'kybernos/sonnet' } })
  check('…and a paid pin does not hold while the quota is used up', pinned.pick.m.prix === 0, pinned.pick.m.cle)
  const sansGratuit = decider({ field: 'finance', level: 'expert' }, POOL.filter((m) => m.prix !== 0), { budgetVide: true })
  check('no free model at all: the pick is as before', sansGratuit.pick.m.cle === 'kybernos/fable' && sansGratuit.raison !== 'budget', sansGratuit.pick.m.cle)

  let asked = 0
  const w = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => FREE, budgetVide: async () => { asked += 1; return true } } })
  const a = fakeAgent('i14', DEFAULT)
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR')], modelSelection: DEFAULT }, async () => 'next')
  check('I.14: a new chat on Auto with the quota used up starts on a free model, and the decision says why', a.sel.model === 'muse-free' && w.decisions.i14.budget === 'used_up' && w.decisions.i14.pourquoi.code === 'budget', { sel: a.sel, d: w.decisions.i14 })
  const b = fakeAgent('i14b', DEFAULT)
  await w.chat.onPreStep({ agent: b, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  check('the account is asked at most once a minute', asked === 1 && b.sel.model.indexOf('free') > 0, { asked, sel: b.sel })

  const ok = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => FREE, budgetVide: async () => false } })
  const c = fakeAgent('i14c', DEFAULT)
  await ok.chat.onPreStep({ agent: c, step: 1, messages: [msg('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR')], modelSelection: DEFAULT }, async () => 'next')
  check('a budget with room: the routing is unchanged', c.sel.model === 'fable' && ok.decisions.i14c.budget === undefined, c.sel)
  const unk = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => FREE, budgetVide: async () => { throw new Error('down') } } })
  const e = fakeAgent('i14e', DEFAULT)
  await unk.chat.onPreStep({ agent: e, step: 1, messages: [msg('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR')], modelSelection: DEFAULT }, async () => 'next')
  check('a budget that cannot be read changes nothing', e.sel.model === 'fable', e.sel)

  // A refusal for the budget on a chain with no free model in it: the free models of the catalogue come after the chain.
  const r = routing({ reg: { routingDecider: 'rules', routingPrimary: 'kybernos/sonnet' }, io: { catalogue: async () => FREE, sains: (chain) => chain.filter((x) => x.indexOf('kybernos/') === 0 && x !== 'kybernos/haiku' && x !== 'kybernos/flash') } })
  const g = fakeAgent('i14g', DEFAULT)
  await r.chat.onPreStep({ agent: g, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  await r.chat.onRequestError({ agent: g, failure: { code: 'QUOTA', message: '402: {"message":"Your budget for the last 7 days is used up.","code":"budget_exhausted"}' }, signal: new AbortController().signal }, async () => undefined)
  check('refused for the budget with no cheaper paid model left: the chat moves to a free one', g.sel.model === 'muse-free' || g.sel.model === 'flint-free', { sel: g.sel, n: r.decisions.i14g.notice })
}
console.log('Kaby’s Model page: primary, fallback, recommended models')
{
  const r0 = lireReglagesRoutage({})
  check('defaults: Auto Mode picks the primary, the routing gives the fallbacks', r0.primary === '' && r0.fallback === 'auto')
  const r1 = lireReglagesRoutage({ routingPrimary: 'kybernos/sonnet', routingFallback: 'none' })
  check('a fixed primary and no fallback are read back', r1.primary === 'kybernos/sonnet' && r1.fallback === 'none')
  check('a value that is not route/model is ignored', lireReglagesRoutage({ routingPrimary: 'sonnet', routingFallback: 'x y' }).primary === '' && lireReglagesRoutage({ routingFallback: 'x y' }).fallback === 'auto')
  const vue = { pick: 'k/b', chain: ['k/b', 'k/c', 'k/a'] }
  check('Auto Mode: the routing’s pick and chain', JSON.stringify(chaineAvecChoix({ primary: '', fallback: 'auto' }, vue)) === JSON.stringify({ pick: 'k/b', chain: ['k/b', 'k/c', 'k/a'] }))
  check('a fixed primary goes first, the routing’s next models follow (without it twice)', chaineAvecChoix({ primary: 'k/a', fallback: 'auto' }, vue).chain.join() === 'k/a,k/b,k/c')
  check('a fixed fallback is the only one; « none » leaves the primary alone', chaineAvecChoix({ primary: '', fallback: 'x/y' }, vue).chain.join() === 'k/b,x/y' && chaineAvecChoix({ primary: 'k/a', fallback: 'none' }, null).chain.join() === 'k/a')
  const list = [{ cle: 'k/a', nom: 'a', score: 90, prix: 8 }, { cle: 'k/b', nom: 'b', score: 83, prix: 2 }, { cle: 'k/c', nom: 'c', score: 90, prix: 4 }]
  const rec = recommandes({ pick: 'k/b', list })
  check('recommended: the best answer (highest score, cheaper on a tie) and the best value (the pick)', rec.best.cle === 'k/c' && rec.value.cle === 'k/b', rec)
  const same = recommandes({ pick: 'k/c', list })
  check('when the pick is also the best score, the best answer is the next one, never the same model twice', same.value.cle === 'k/c' && same.best.cle === 'k/a', same)
  check('no list: no recommendation', recommandes({ pick: null, list: [] }).best === null)
  // A fixed primary in a chat: selected with no decision call at all.
  let asked = 0
  const llm = { stream: async function * () { asked += 1; yield { type: 'text-delta', text: '{}' } } }
  const w = routing({ llm, reg: { routingPrimary: 'kybernos/sonnet', routingFallback: 'none' } })
  const a = fakeAgent('k1', DEFAULT)
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  check('a fixed primary is selected at the first message, no decision model asked', a.selects.join() === 'kybernos/sonnet' && asked === 0 && w.decisions.k1.via === 'fixed' && w.decisions.k1.chain.join() === 'kybernos/sonnet', w.decisions.k1)
  const r = await w.chat.onRequestError({ agent: a, failure: { code: 'QUOTA' }, signal: new AbortController().signal }, async () => undefined)
  check('« no fallback »: a failure moves nowhere, the chat says so', r === undefined && a.sel.model === 'sonnet' && w.decisions.k1.notice.to === null, w.decisions.k1)
  const f = routing({ reg: { routingDecider: 'rules', routingFallback: 'openrouter/fixed-one' } })
  const b = fakeAgent('k2', DEFAULT)
  await f.chat.onPreStep({ agent: b, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  await f.chat.onRequestError({ agent: b, failure: { code: 'QUOTA' }, signal: new AbortController().signal }, async () => undefined)
  check('a fixed fallback takes over after the routing’s pick', b.selects.join() === 'kybernos/haiku,openrouter/fixed-one', b.selects)
}
check('the text of the messages leaves context snapshots out', texteDesMessages([msg('a'), { content: [{ type: 'text', text: 'snap' }], source: { form: 'snapshot' } }]) === 'a')

console.log('a typed list of the old Auto mode')
{
  const home = mkdtempSync(join(tmpdir(), 'kar-scope-'))
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  const reglagesFichier = join(home, 'kybernos', 'settings.json')
  writeFileSync(reglagesFichier, JSON.stringify({ autoScope: 'custom', autoWhitelist: ['mistral/large'] }))
  const connus = POOL.filter((m) => !m.media).map((m) => ({ cle: m.cle, route: m.route, id: m.id, connecte: true, locale: m.local === true }))
  const pool = creerPoolRoutage({ home, univers: { lire: async () => connus, cache: () => connus }, reglagesFichier })
  const liste = await pool.lire()
  const tout = await pool.lireTout()
  check('the routing picks among the typed list only', liste.length === 1 && liste[0].cle === 'mistral/large', liste.map((m) => m.cle))
  check('but the decision models come from every connected model', tout.length === connus.length && tout.some((m) => m.cle === 'kybernos/haiku'))
  check('and the page is told so (scope and count)', JSON.stringify(pool.portee()) === JSON.stringify({ scope: 'custom', count: 1, reachable: 1 }))
  // Miled, 2026-12-08: his list named ollama-cloud and claude-code routes the engine no longer has; the turn failed.
  writeFileSync(reglagesFichier, JSON.stringify({ autoScope: 'custom', autoWhitelist: ['ollama-cloud/deepseek-v4.1-flash', 'mistral/large'] }))
  const llm = () => ({ resolveModelInfo: async (p) => { if (p === 'ollama-cloud') throw new Error('no adapter registered for provider "ollama-cloud"'); return {} } })
  const pool2 = creerPoolRoutage({ home, univers: { lire: async () => connus.concat([{ cle: 'ollama-cloud/deepseek-v4.1-flash', route: 'ollama-cloud', id: 'deepseek-v4.1-flash', connecte: true }]), cache: () => connus }, reglagesFichier, llm })
  check('a typed route the engine cannot reach is left out of the pool', (await pool2.lire()).map((m) => m.cle).join() === 'mistral/large')
  writeFileSync(reglagesFichier, JSON.stringify({ autoScope: 'custom', autoWhitelist: ['ollama-cloud/deepseek-v4.1-flash'] }))
  const pool3 = creerPoolRoutage({ home, univers: { lire: async () => connus, cache: () => connus }, reglagesFichier, llm })
  check('nothing of the list reachable: Auto works among the connected models', (await pool3.lire()).length === connus.length)
  check('and the page is told the list no longer answers', pool3.portee().reachable === 0)
  let pret = false
  let maintenant = 1000
  const llmLent = () => ({ resolveModelInfo: async () => { if (!pret) throw new Error('no adapter registered yet'); return {} } })
  writeFileSync(reglagesFichier, JSON.stringify({}))
  const pool4 = creerPoolRoutage({ home, univers: { lire: async () => connus, cache: () => connus }, reglagesFichier, llm: llmLent, horloge: () => maintenant })
  const avant = (await pool4.lire()).length
  pret = true; maintenant += 6000
  check('just after a start (engine not ready) the pool fills again within seconds, not a minute', avant === 0 && (await pool4.lire()).length === connus.length)
  rmSync(home, { recursive: true, force: true })
}

console.log('the routes')
{
  const home = mkdtempSync(join(tmpdir(), 'kar-home-'))
  // The write guard reads DSH's session secret from the DSH home: a temporary one, never the real profile.
  process.env.DSH_HOME = home
  installSession(home)
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  const reglagesFichier = join(home, 'kybernos', 'settings.json')
  writeFileSync(reglagesFichier, '{}')
  const w = routing({ reg: { routingDecider: 'rules' } })
  const routes = {}
  const ws = { register: (r) => { routes[r.path] = r.handler } }
  const fichiers = { reglagesFichier, sessionsFichier: join(home, 'kybernos', 'auto-sessions.json'), decisionsFichier: join(home, 'kybernos', 'routing-decisions.json'), cacheFichier: join(home, 'kybernos', 'routing-cache.json') }
  monterRoutesRoutage(ws, { chat: { ...w.chat, reglages: () => lireReglagesRoutage(JSON.parse(readFileSync(reglagesFichier, 'utf8'))) }, pool: { lire: async () => POOL, scores: () => ({ at: 1, aa: {}, benchlm: {} }), nuage: () => null }, fichiers }, { home })
  const call = (path, method, body, headers = {}) => new Promise((resolve) => {
    const req = { method, url: path, socket: { localPort: 3080 }, headers: { host: '127.0.0.1:3080', 'content-type': 'application/json', ...browserHeaders(), ...headers }, on: (ev, fn) => { if (ev === 'data' && body !== undefined) fn(Buffer.from(JSON.stringify(body))); if (ev === 'end') fn() } }
    const res = { statusCode: 200, writeHead (c) { this.statusCode = c }, setHeader () {}, end (t) { let j = null; try { j = JSON.parse(t) } catch (e) { j = t } resolve({ status: this.statusCode, body: j }) } }
    routes[path.split('?')[0]](req, res)
  })
  check('the page, the settings, Try it and the composer each have a route', ['/kybernos-auto/routing', '/kybernos-auto/routing/settings', '/kybernos-auto/routing/try', '/kybernos-auto/routing/session'].every((p) => typeof routes[p] === 'function'))
  {
    const live = routing({ reg: { routingAuto: false, routingDecider: 'rules' } })
    const handlers = {}
    monterRoutesRoutage({ register: r => { handlers[r.path] = r.handler } }, { chat: live.chat, fichiers }, { home })
    const controller = new AbortController()
    const run = async (id, turn, text, cloud, kind = 'enter') => {
      const a = fakeAgent(id, DEFAULT)
      a.status = 'running'
      a.session.id = id
      a.ctx = { get: () => ({ getAll: () => cloud ? [{ name: 'cloud_computer_task' }] : [] }), bail: () => () => 'cloud' }
      const refresh = () => live.chat.workContext.text({ scope: a, agent: a })
      refresh()
      const messages = [{ ...msg(text), source: { kind: 'user' } }]
      await live.chat.onPreStep({ agent: a, turn, step: 1, signal: controller.signal, messages }, async () => ({ kind, messages }))
      check('status waits for context refresh: ' + id, live.chat.workStatus(id) === null)
      refresh()
      return a
    }
    const path = '/kybernos-auto/routing/session'
    const get = async (id, view = 'work') => {
      let body, cache
      await handlers[path]({ method: 'GET', url: path + '?view=' + view + '&sessionId=' + id, headers: { host: '127.0.0.1:3080', ...browserHeaders() }, socket: { localPort: 3080 } }, {
        setHeader: (k, v) => { if (k === 'Cache-Control') cache = v }, writeHead () {}, end: s => { body = JSON.parse(s) }
      })
      return cache === 'no-store' ? body : undefined
    }
    const a = await run('one', 7, 'Build an app named NEVER_COPY', true)
    const b = await run('two', 8, 'Build an app named PRIVATE_MARKER', false)
    const rejected = await run('reject', 9, 'Build an app', true, 'reject')
    const cancel = await run('cancel', 10, 'Build an app', true)
    check('missing tool prevents dispatch', live.chat.workLocation(b, 'cloud', 'Build an app named PRIVATE_MARKER') === 'local')
    check('rejection prevents dispatch', live.chat.workLocation(rejected, 'cloud', 'Build an app') === 'local')
    check('active dispatch before cancellation', live.chat.workLocation(cancel, 'cloud', 'Build an app') === 'cloud')
    check('status: only planned constants, no mission or routing history', JSON.stringify(await get('one')) === JSON.stringify({ work: { turn: 7, profile: 'development', location: 'cloud', state: 'planned' } }), await get('one'))
    check('status: unavailable tool means Home', (await get('two')).work?.location === 'local')
    check('status: unknown, rejected and invalid view stay empty', (await get('unknown')).work === null && (await get('reject')).work === null && (await get('one', 'bad')).work === null)
    live.chat.endWork({ id: a.id }, { type: 'turn/end', data: { turn: 7 } })
    check('status: foreign session object cannot clear a live turn', (await get('one')).work?.turn === 7)
    live.chat.endWork(a.session, { type: 'turn/end', data: { turn: 6 } })
    check('status: late end of a previous turn cannot clear the current one', (await get('one')).work?.turn === 7)
    live.chat.endWork(a.session, { type: 'turn/end', data: { turn: 7 } })
    check('status: admitted mission is retired with the turn', live.chat.workLocation(a, 'cloud', 'Build an app named NEVER_COPY') === 'local')
    check('status: ending one turn leaves the other intact', (await get('one')).work === null && (await get('two')).work?.turn === 8)
    b.status = 'idle'
    check('status: idle agent has no label', (await get('two')).work === null)
    b.status = 'running'
    controller.abort()
    check('cancellation prevents dispatch', live.chat.workLocation(cancel, 'cloud', 'Build an app') === 'local')
    check('status: cancellation immediately hides the plan', (await get('two')).work === null)
  }
  const page = await call('/kybernos-auto/routing', 'GET')
  {
    const choose = routingComplexReviewer => call('/kybernos-auto/routing/settings', 'POST', { routingComplexReviewer })
    const route = 'claude-local/claude-opus-5-6'
    check('no default complex reviewer', page.body.reglages.complexReviewer === '')
    check('exact subscription preference accepted', (await choose(route)).body.reglages.complexReviewer === route)
    for (const invalid of [true, null, 'api/claude-opus-5-6', 'claude-local/opus']) {
      const bad = await choose(invalid)
      check('reject invalid reviewer without replacing preference: ' + invalid, bad.status === 400 && bad.body.code === 'complex-reviewer' && (await call('/kybernos-auto/routing', 'GET')).body.reglages.complexReviewer === route)
    }
    const cleared = (await choose('')).body.reglages
    check('clear reviewer without changing task or lead routing', cleared.complexReviewer === '' && cleared.taches === page.body.reglages.taches && cleared.auto === page.body.reglages.auto)
  }
  check('GET /routing: settings, decision models, cache, workers, scores', page.status === 200 && page.body.ok === true && page.body.reglages.auto === true && Array.isArray(page.body.decideurs) && page.body.cache !== undefined && Array.isArray(page.body.workers), page)
  const set = await call('/kybernos-auto/routing/settings', 'POST', { routingBias: 1, routingMode: 'free' })
  check('a setting is written and read back', set.status === 200 && set.body.reglages.biais === 1 && set.body.reglages.mode === 'free', set)
  const bad = await call('/kybernos-auto/routing/settings', 'POST', { routingBias: 7 })
  check('a value out of range is refused with a code', bad.status === 400 && bad.body.code === 'bias')
  const team = await call('/kybernos-auto/routing/settings', 'POST', { routingTeam: { id: 'inbound-closer', roles: ['*'], biais: -1 } })
  check('a team in AI Routing is written, with its priority', team.status === 200 && JSON.stringify(team.body.reglages.teams['inbound-closer']) === JSON.stringify({ roles: ['*'], biais: -1 }), team.body)
  const teamOff = await call('/kybernos-auto/routing/settings', 'POST', { routingTeam: { id: 'inbound-closer', roles: [] } })
  check('no role: the team is no longer routed', teamOff.status === 200 && teamOff.body.reglages.teams['inbound-closer'] === undefined)
  check('a bad team id is refused', (await call('/kybernos-auto/routing/settings', 'POST', { routingTeam: { id: '../x', roles: ['*'] } })).body.code === 'team')
  {
    const put = async (routingCreations) => call('/kybernos-auto/routing/settings', 'POST', { routingCreations })
    check('creations: Ask me for each kind while nothing is set', JSON.stringify(set.body.reglages.creations.video) === JSON.stringify({ mode: 'ask', models: null, one: '' }))
    const auto = await put({ image: { mode: 'auto', models: ['kybernos/flux', 'kybernos-gpu/qwen-image-2512', 'kybernos/flux'] } })
    check('creations: Auto and its « A » list are written, without a duplicate', auto.status === 200 && auto.body.reglages.creations.image.mode === 'auto' && auto.body.reglages.creations.image.models.length === 2, auto.body)
    const one = await put({ audio: { mode: 'one', one: 'kybernos-gpu/kokoro-82m' } })
    check('creations: another kind changed on its own keeps the first', one.body.reglages.creations.audio.one === 'kybernos-gpu/kokoro-82m' && one.body.reglages.creations.image.mode === 'auto', one.body)
    check('creations: an empty « A » list is kept as empty, not as never set', (await put({ image: { models: [] } })).body.reglages.creations.image.models.length === 0)
    for (const wrong of [null, [], { image: { mode: 'never' } }, { sculpture: { mode: 'ask' } }, { image: { models: ['flux'] } }, { image: { models: 'x' } }, { video: { mode: 'one' } }, { video: { mode: 'one', one: 'openrouter/x' } }]) check('creations: refused ' + JSON.stringify(wrong), (await put(wrong)).body.code === 'creations')
  }
  const tried = await call('/kybernos-auto/routing/try', 'POST', { texte: 'Corrige ce bug dans mon projet' })
  check('Try it answers the reading and the decision', tried.status === 200 && tried.body.sig.field === 'coding' && typeof tried.body.decision.pick === 'string', tried.body)
  check('Try it carries the trace of the reading (the rules, the decision model, its answer)', tried.body.trace !== null && typeof tried.body.trace === 'object' && tried.body.trace.rules.field === 'coding' && 'answer' in tried.body.trace && 'model' in tried.body.trace, tried.body.trace)
  const fixed = await call('/kybernos-auto/routing/try', 'POST', { texte: 'x', sig: { field: 'legal', level: 'expert', sensible: false } })
  check('a corrected reading is used as it is', fixed.body.via === 'person' && fixed.body.trace === null && fixed.body.decision.field === 'legal' && fixed.body.decision.level === 'expert')
  const reco = await call('/kybernos-auto/routing/recommend', 'POST', { texte: 'Corrige ce bug dans mon projet' })
  check('POST /routing/recommend: the reading, the best answer and the best value', reco.status === 200 && reco.body.sig.field === 'coding' && reco.body.value !== null && reco.body.best !== null && reco.body.best.cle !== reco.body.value.cle, reco.body)
  check('recommend needs instructions', (await call('/kybernos-auto/routing/recommend', 'POST', { texte: '' })).body.code === 'texte')
  check('recommend is POST only', (await call('/kybernos-auto/routing/recommend', 'GET')).status === 405)
  const pf = await call('/kybernos-auto/routing/settings', 'POST', { routingPrimary: 'kybernos/sonnet', routingFallback: 'none' })
  check('the primary and the fallback of Kaby’s Model page are written', pf.status === 200 && pf.body.reglages.primary === 'kybernos/sonnet' && pf.body.reglages.fallback === 'none', pf.body)
  check('a primary that is not route/model is refused', (await call('/kybernos-auto/routing/settings', 'POST', { routingPrimary: 'sonnet' })).body.code === 'primary')
  check('« auto » brings the routing back', (await call('/kybernos-auto/routing/settings', 'POST', { routingPrimary: '', routingFallback: 'auto' })).body.reglages.primary === '')
  const fo = await call('/kybernos-auto/routing/settings', 'POST', { routingFreeOnly: true, routingEuOnly: true })
  check('the « Free » and « Hosted in Europe » chips are written as settings', fo.status === 200 && fo.body.reglages.gratuitSeul === true && fo.body.reglages.europe === true, fo.body)
  check('a chip that is not a boolean is refused', (await call('/kybernos-auto/routing/settings', 'POST', { routingFreeOnly: 1 })).body.code === 'routingFreeOnly')
  check('the picker has its read-only route', typeof routes['/kybernos-auto/seat'] === 'function' && (await call('/kybernos-auto/seat', 'POST', {})).status === 405)
  const seatR = await call('/kybernos-auto/seat', 'GET')
  check('GET /seat: the scope, the « A » list, the four constraints, the limit', seatR.status === 200 && seatR.body.ok === true && seatR.body.scope === 'all' && Array.isArray(seatR.body.whitelist) && seatR.body.max === 200 &&
    JSON.stringify(seatR.body.contraintes) === JSON.stringify({ free: true, local: false, zdr: false, europe: true }) && Array.isArray(seatR.body.models), seatR.body)
  check('...and the routing\'s own settings, for the priority the picker shows at once', JSON.stringify(seatR.body.reglages) === JSON.stringify((await call('/kybernos-auto/routing', 'GET')).body.reglages))
  await call('/kybernos-auto/routing/settings', 'POST', { routingFreeOnly: false, routingEuOnly: false })
  const empty = await call('/kybernos-auto/routing/try', 'POST', { texte: '  ' })
  check('an empty request is refused', empty.status === 400 && empty.body.code === 'texte')
  rmSync(home, { recursive: true, force: true })
}

console.log('Local only: the local decider is a model Ollama has')
{
  const asked = []
  const w = routing({ reg: { routingMode: 'local' }, io: { ollama: async (m) => { asked.push(m); return '{"field":"coding","level":"normal"}' }, modelesOllama: async () => ['tev1:0.8b'] } })
  const r = await w.chat.decide('Fix the bug in this function')
  check('the default qwen3.5:2b is not installed: the first model Ollama has decides', asked.join() === 'tev1:0.8b' && r.via === 'local:tev1:0.8b' && r.trace.model === 'local:tev1:0.8b', { asked, via: r.via })
  const asked2 = []
  const w2 = routing({ reg: { routingMode: 'local', routingLocalModel: 'qwen3:4b' }, io: { ollama: async (m) => { asked2.push(m); return null }, modelesOllama: async () => ['tev1:0.8b', 'qwen3:4b'] } })
  await w2.chat.decide('Fix the bug in this function')
  check('the model set is kept when Ollama has it', asked2.join() === 'qwen3:4b', asked2)
}

console.log('Creations: AI Routing ranks inside the models Auto may use, a GPU one included')
{
  const row = (id, score, prix) => ({ cle: 'kybernos/' + id, route: 'kybernos', id, nom: id, fournisseur: 'kybernos', local: false, zdr: false, media: 'image', unite: 'image', prix, scores: { image: score }, estimes: {}, sources: null })
  const cat = [row('best', 95, 0.2), row('good', 90, 0.04), row('low', 40, 0.001)]
  const w = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => cat } })
  const snap = { image: { q: { slug: 'qwen-image', name: 'Qwen Image', elo: 1200 }, z: { slug: 'top', name: 'Top', elo: 1220 } } }
  monterRoutesRoutage({ register () {} }, { chat: w.chat, pool: { lire: async () => cat, scores: () => snap, nuage: () => null }, fichiers: {} }, { home: tmpdir() })
  const rank = globalThis[Symbol.for('kybernos.recommendMedia')]
  const all = await rank('image', 'a loaf')
  check('without options, as before: every model, three at most, ids without the route', all.length === 3 && all.every((id) => !id.includes('/')), all)
  const some = await rank('image', 'a loaf', { among: ['kybernos/best', 'kybernos/low'] })
  check('only the models given', some.length === 2 && !some.includes('good'), some)
  const gpu = await rank('image', 'a loaf', { among: ['kybernos/low', 'kybernos-gpu/qwen-image'], extra: [{ id: 'kybernos-gpu/qwen-image', name: 'Qwen Image', model: 'qwen-image' }], limit: 9 })
  check('a GPU model the rankings know is weighed with the others, with its reason', gpu[0] === 'kybernos-gpu/qwen-image' && gpu.why['kybernos-gpu/qwen-image'].includes('price unknown'), gpu)
  delete globalThis[Symbol.for('kybernos.recommendMedia')]
}

console.log('Decision models (Jev…): Kybernos Cloud classifies the request, a language model only when there is none')
{
  const nuage = { models: { creation: [
    { id: 'd1.3-ultra', name: 'D1.3 Ultra', kind: 'decision', unit: 'million_input_tokens', usd: '0.10' },
    { id: 'seedream', name: 'Seedream', kind: 'image', unit: 'image', usd: '0.04' },
    { id: 'jev', name: 'Jev', kind: 'decision', unit: 'million_input_tokens', usd: '0.042' }] } }
  const dd = decideursDecision(nuage)
  check('the decision models only, Jev first', dd.map((x) => x.cle).join() === 'kybernos/jev,kybernos/d1.3-ultra' && dd[0].prix === 0.042 && dd[0].decision === true, dd)
  check('no catalogue, no decision model', decideursDecision(null).length === 0 && decideursDecision({ models: {} }).length === 0)
  const q = questionsDecision()
  check('three choice questions: the fields, the levels and how to answer', q.length === 3 && q[2].choices.map((c) => c.value).join() === STYLES.join() && q[0].type === 'choice' && q[0].choices.map((c) => c.value).join() === FIELDS.join() && q[1].choices.map((c) => c.value).join() === LEVELS.join() && q.every((x) => x.choices.every((c) => typeof c.description === 'string' && c.description !== '')))
  check('the answers read as a field and a level', JSON.stringify(lectureDecision({ answers: [{ name: 'field', choice: 'coding', confidence: 0.9 }, { name: 'level', choice: 'expert' }] })) === JSON.stringify({ field: 'coding', level: 'expert' }) && lectureDecision({ answers: [] }) === null && lectureDecision(null) === null)

  const sent = []
  const ask = async (body) => { sent.push(body); return { status: 200, body: { model: 'jev', answers: [{ name: 'field', choice: 'coding', confidence: 0.93, probabilities: [{ value: 'coding', probability: 0.93 }] }, { name: 'level', choice: 'expert', confidence: 0.7 }], usage: { input_tokens: 310 } } } }
  const w = routing({ io: { decideursDecision: () => dd, demanderDecision: ask, llm: () => { throw new Error('no language model may be asked') } } })
  const r = await w.chat.decide('Rewrite our invoice parser in Rust and add tests')
  check('Jev reads the request: one call, the model id and the three questions', sent.length === 1 && sent[0].model === 'jev' && sent[0].questions.length === 3 && sent[0].input.indexOf('invoice parser') >= 0, sent)
  check('its answer is used, and kept for Details with the probabilities', r.via === 'decision:kybernos/jev' && r.sig.field === 'coding' && r.sig.level === 'expert' && r.trace.model === 'decision:kybernos/jev' && r.trace.answer.answers[0].probabilities[0].probability === 0.93 && r.trace.answer.usage.input_tokens === 310, r)
  // The owner's policy from the server admin (Miled, 2026-12-08): his words for the questions, his list of the models Auto may pick.
  const qOwner = questionsDecision().map((x) => ({ ...x, instructions: 'OWNER ' + x.instructions }))
  let lectures = 0
  const wp = routing({ io: { decideursDecision: () => dd, demanderDecision: ask, politique: async () => { lectures += 1; return { status: 200, body: { questions: qOwner, allowed_models: ['flash', 'mistral/large'], updated_at: '2026-12-08T19:00:00Z' } } } } })
  const rp = await wp.chat.decide('Draft a tweet')
  const envoi = sent[sent.length - 1]
  check('the owner\'s questions are what the decision model is sent, and Details shows them', envoi.questions[0].instructions.startsWith('OWNER ') && rp.trace.request.questions[0].instructions.startsWith('OWNER '))
  check('Auto picks among the owner\'s list only (a plain id is a Kybernos Cloud model)', rp.vue.chain.every((c) => c === 'kybernos/flash' || c === 'mistral/large' || POOL.find((m) => m.cle === c && m.local === true)), rp.vue.chain)
  await wp.chat.decide('Draft a tweet')
  check('the policy is read once, not at every message (10 minutes)', lectures === 1)
  check('a question with a value the app does not know is not taken', politiqueSure({ questions: [{ type: 'choice', name: 'field', instructions: 'x', choices: [{ value: 'astrology' }] }] }).questions === null)
  check('a question set with a value missing is not taken either', politiqueSure({ questions: [{ type: 'choice', name: 'level', instructions: 'x', choices: [{ value: 'draft' }, { value: 'expert' }] }] }).questions === null)
  check('null keeps the app\'s own', JSON.stringify(politiqueSure({ questions: null, allowed_models: null })) === JSON.stringify({ questions: null, allowed: null }))
  check('a list naming none of the connected models is not applied', catalogueAutorise(POOL, ['nobody/here']).applique === false && catalogueAutorise(POOL, ['nobody/here']).cat.length === POOL.length)
  const wf = routing({ io: { decideursDecision: () => dd, demanderDecision: ask, politique: async () => { throw new Error('offline') } } })
  const rf = await wf.chat.decide('Draft a tweet')
  check('the server cannot be reached: the app\'s own questions and every model', sent[sent.length - 1].questions[0].instructions === questionsDecision()[0].instructions && rf.vue.pick !== null)
  const w2 = routing({ reg: { routingDeciderModel: 'kybernos/d1.3-ultra' }, io: { decideursDecision: () => dd, demanderDecision: ask } })
  await w2.chat.decide('Draft a tweet')
  check('the decision model set is the one asked', sent[sent.length - 1].model === 'd1.3-ultra', sent[sent.length - 1])
  // 2026-12-09: Liquid d1.3 Ultra answered 403 provider_not_accepted and the simple rules read the request: Jev reads it instead.
  const refus = async (body) => { sent.push(body); return body.model === 'd1.3-ultra' ? { status: 403, body: { error: { type: 'permission_error', code: 'provider_not_accepted' } } } : ask(body) }
  const wr = routing({ reg: { routingDeciderModel: 'kybernos/d1.3-ultra' }, io: { decideursDecision: () => dd, demanderDecision: refus } })
  const rr = await wr.chat.decide('Rewrite our invoice parser in Rust')
  check('a decision model refused at once: Jev reads the request in its place, and Details says why', rr.via === 'decision:kybernos/jev' && rr.sig.field === 'coding' && rr.trace.repli.from === 'kybernos/d1.3-ultra' && rr.trace.repli.code === 'provider_not_accepted' && rr.trace.repli.status === 403, rr)
  const w3 = routing({ io: { decideursDecision: () => dd, demanderDecision: async () => ({ status: 402, body: { error: 'budget_held' } }) } })
  const r3 = await w3.chat.decide('Fix the bug in this function')
  check('a refused or failed call: the simple rules, and nothing invented', r3.via === 'rules-fallback' && r3.trace.answer === null && r3.sig.field === 'coding', r3.via)
  const w4 = routing({ io: { decideursDecision: () => dd, demanderDecision: () => new Promise(() => {}), delaiMs: 30 } })
  const r4 = await w4.chat.decide('Fix the bug in this function')
  check('a decision model that never answers: the rules after the wait', r4.via === 'rules-fallback', r4.via)
}

console.log('A decision model of this computer (d1:3b) reads first')
{
  const tags = (...models) => ({ ok: true, json: async () => ({ models }) })
  const D1 = { name: 'd1:3b', capabilities: ['decision', 'vision'] }
  const answers = (o = {}) => ({ ok: true, json: async () => ({ model: 'd1:3b', usage: { input_tokens: 400 }, answers: {
    field: { type: 'choice', choice: o.field || 'legal', confidence: 0.912, probabilities: { legal: 0.95111, generic: 0.04 } },
    level: { type: 'choice', choice: o.level || 'normal', confidence: 0.5, probabilities: {} }, style: { type: 'choice', choice: o.style || 'direct', confidence: 0.5, probabilities: {} },
    ...(o.none === undefined ? {} : { private: { type: 'choice', choice: 'justice', confidence: 0.8, probabilities: { none: o.none, justice: 0.7, health: 0.1 } } }) } }) })
  const jev = () => { const sent = []; return { sent, io: { decideursDecision: () => [{ cle: 'kybernos/jev', id: 'jev', nom: 'Jev' }], demanderDecision: async (b) => { sent.push(b); return { status: 200, body: { answers: [{ name: 'field', choice: 'coding' }, { name: 'level', choice: 'expert' }] } } } } } }
  const local = (models, reply, o = {}) => { const calls = []; return { calls, r: createLocalReader({ base: () => 'http://127.0.0.1:1', fetch: async (u, i) => { if (u.endsWith('/api/tags')) return tags(...models); calls.push(JSON.parse(i.body)); return reply(calls.length) }, ...o }) } }

  let l = local([D1], () => answers({ none: 0.9 })); let j = jev()
  let d = await routing({ io: { ...j.io, lecteurLocal: l.r } }).chat.decide('Combien coûte un divorce ?')
  check('installed and nothing else chosen: it reads, the cloud’s decision model is never called', d.via === 'local:d1:3b' && d.sig.field === 'legal' && j.sent.length === 0 && l.calls.length === 1 && d.sig.sensible === false, d.via)
  check('the same questions as the cloud’s, plus the private data; Details keeps request and answer', Object.keys(l.calls[0].questions).join() === 'field,level,style,private' && Object.keys(l.calls[0].questions.field.criteria).join() === FIELDS.join() && d.trace.request.questions.length === 3 && d.trace.answer.answers[0].probabilities[0].probability === 0.95, d.trace)

  l = local([D1], () => answers({ none: 0.1, style: 'direct' })); j = jev()
  d = await routing({ io: { ...j.io, lecteurLocal: l.r } }).chat.decide('Paul Invente a été condamné en 2019, puis-je lui répondre ?')
  check('private data the rules did not see: treated as private, with the tools', d.sig.sensible === true && d.sig.prive === 'identity' && d.sig.style === 'agent' && d.vue.chain.every((c) => { const m = POOL.find((x) => x.cle === c); return m.local === true || m.zdr === true }), d.sig)
  d = await routing({ reg: { routingPrivate: false }, io: { ...j.io, lecteurLocal: l.r } }).chat.decide('Paul Invente a été condamné en 2019')
  check('« Private data » off: not asked, not said', d.sig.sensible === false && l.calls.at(-1).questions.private === undefined)
  l = local([D1], () => answers({ none: 0.99 })); j = jev()
  d = await routing({ io: { ...j.io, lecteurLocal: l.r } }).chat.decide('mon iban FR76 3000 6000 0112 3456 7890 189')
  check('what the rules saw stays private whatever it says; it reads the field', d.sig.sensible === true && d.via === 'local:d1:3b' && d.sig.field === 'legal')
  l = local([D1], () => ({ ok: false })); d = await routing({ io: { ...j.io, lecteurLocal: l.r } }).chat.decide('mon iban FR76 3000 6000 0112 3456 7890 189')
  check('it fails on private data: the rules, never the cloud', d.via === 'prive' && j.sent.length === 0 && d.trace.ici.code === 'error')

  {
    const between = (p) => ({ ok: true, json: async () => ({ answers: { field: { type: 'choice', choice: 'generic', confidence: 0.4, probabilities: { generic: 0.6, ...p } } } }) })
    const read = async (p, text) => (await routing({ io: { lecteurLocal: local([D1], () => between(p)).r } }).chat.decide(text)).sig.field
    check('it hesitates and the plain words name the field: they settle it, never for a picture', await read({ finance: 0.35 }, 'Analyse le bilan de ma société') === 'finance' && await read({ finance: 0.1 }, 'Analyse le bilan de ma société') === 'generic' && await read({ image: 0.37 }, 'Où voir des photos de Saturne ?') === 'generic')
  }

  l = local([D1], () => new Promise(() => {})); j = jev()
  const slow = { ...l.r, ask: (m, t, o) => l.r.ask(m, t, { ...o, waitMs: 20 }) }
  const w = routing({ io: { ...j.io, lecteurLocal: slow } })
  d = await w.chat.decide('Combien coûte un divorce ?')
  check('too slow: Jev reads, and Details says why', d.via === 'decision:kybernos/jev' && d.trace.ici.code === 'late' && j.sent.length === 1, d.trace.ici)
  d = await w.chat.decide('Et une séparation ?')
  check('while it is still loading, the next message does not wait', d.trace.ici.code === 'busy' && l.calls.length === 1)
  {
    let t = 0
    const s = local([D1], (n) => new Promise((resolve) => setTimeout(() => resolve(answers()), n < 3 ? 25 : 0)), { now: () => t })
    const codes = []
    for (let i = 0; i < 2; i++) { codes.push((await s.r.ask('d1:3b', 'x', { waitMs: 5 })).code); await new Promise((r) => setTimeout(r, 40)) }
    codes.push((await s.r.ask('d1:3b', 'x', { waitMs: 500 })).code); t = 11 * 60_000
    codes.push((await s.r.ask('d1:3b', 'x', { waitMs: 500 })).body !== undefined)
    check('late twice running: left alone for ten minutes, then tried again', codes.join() === 'late,late,paused,true', codes)
  }
  for (const [why, models, reg] of [['not installed', [{ name: 'qwen3.5:2b', capabilities: ['completion'] }], {}], ['a decision model nobody measured', [{ name: 'tev1:0.8b', capabilities: ['decision'] }], {}], ['Jev picked by hand', [D1], { routingDeciderModel: 'kybernos/jev' }]]) {
    l = local(models, () => answers()); j = jev()
    d = await routing({ reg, io: { ...j.io, lecteurLocal: l.r } }).chat.decide('Combien coûte un divorce ?')
    check(why + ': the cloud’s decision model, as before', d.via === 'decision:kybernos/jev' && l.calls.length === 0 && d.trace.ici === undefined, d.via)
  }
  l = local([{ name: 'tev1:0.8b', capabilities: ['decision'] }], () => answers()); j = jev()
  d = await routing({ reg: { routingDecider: 'local', routingLocalModel: 'tev1:0.8b' }, io: { ...j.io, lecteurLocal: l.r, modelesOllama: async () => ['tev1:0.8b'], ollama: () => { throw new Error('a prompt') } } }).chat.decide('Combien coûte un divorce ?')
  check('another decision model picked by hand is asked its own way, not with a prompt', d.via === 'local:tev1:0.8b' && l.calls[0].model === 'tev1:0.8b')
  {
    let t = 0
    const bad = { ok: false, status: 400, json: async () => ({ error: "'tev1:0.8b' was downloaded in a format that is no longer supported. To re-download, run 'ollama pull tev1:0.8b'" }) }
    const s = local([D1], n => n === 1 ? bad : answers(), { now: () => t })
    const ask = model => s.r.ask(model, 'Synthetic request', {})
    const first = await ask('tev1:0.8b')
    const other = await ask(D1.name)
    const next = await ask('tev1:0.8b')
    check('unsupported Ollama format: spare repeat requests only for this model', first.code === 'error' && other.body && next.code === 'paused' && s.calls.length === 2)
    t = 31000
    check('retry the replaced model after the catalog interval', (await ask('tev1:0.8b')).body && s.calls.length === 3)
    const transient = local([D1], n => n === 1 ? { ...bad, json: async () => ({ error: 'invalid input' }) } : answers())
    await transient.r.ask(D1.name, 'x', {})
    check('other HTTP 400 responses do not pause the model', !!(await transient.r.ask(D1.name, 'y', {})).body)
  }
  const note = [{ id: 'n1', rule: { when: 'any', require: ['zdr'], check: false } }]
  l = local([D1], () => answers()); j = jev()
  d = await routing({ io: { ...j.io, lecteurLocal: l.r, notesMemoire: () => ({ regles: note, recettes: [] }) } }).chat.decide('mon iban FR76 3000 6000 0112 3456 7890 189')
  check('a #privacy note still holds, and the request may be read here', d.via === 'local:d1:3b' && d.mem.notes.join() === 'n1' && j.sent.length === 0)

  check('never another machine, never a model Ollama runs in its cloud', ollamaBase({ OLLAMA_HOST: 'gpu.example:11434' }) === 'http://127.0.0.1:11434' && ollamaBase({ OLLAMA_HOST: '127.0.0.1:11600' }) === 'http://127.0.0.1:11600' && await local([{ ...D1, remote_host: 'https://ollama.com' }], () => answers()).r.reader() === null && (await modelesOllama('http://x', async () => tags({ name: 'clef:cloud' }, { name: 'qwen3:4b' }))).join() === 'qwen3:4b')
  const long = 'a'.repeat(5000) + ' Fix the mistakes.'
  const body = questionsFor('d1:3b', long)
  check('a long text: its two ends', body.state.length < 1400 && body.state.endsWith('Fix the mistakes.') && readAnswer({}) === null && readAnswer({ answers: {} }) === null)
}

console.log('A language model that keeps the stream open past the wait')
{
  const lent = { stream: () => ({ async * [Symbol.asyncIterator] () { await new Promise((r) => setTimeout(r, 2000)); yield { type: 'text-delta', text: '{"field":"coding"}' } } }) }
  const t0 = Date.now()
  const r = await demanderTexte(lent, 'kybernos/haiku', 'x', 50)
  check('the wait ends at the delay, the engine ignoring the abort or not', r === null && Date.now() - t0 < 1000, Date.now() - t0)
}

console.log('The catalogue of the active Kybernos server')
{
  const h = mkdtempSync(join(tmpdir(), 'kar-srv-'))
  check('no registry: the built-in server file', fichierNuage(h) === join(h, 'kybernos-cloud.json'))
  mkdirSync(join(h, 'kybernos'), { recursive: true })
  writeFileSync(join(h, 'kybernos', 'servers.json'), JSON.stringify({ active: 'kybernos-kybernos-dev-server-fly-dev' }))
  check('another server active: its own file', fichierNuage(h) === join(h, 'kybernos-cloud-kybernos-kybernos-dev-server-fly-dev.json'))
  writeFileSync(join(h, 'kybernos', 'servers.json'), JSON.stringify({ active: '../x' }))
  check('a strange id: the built-in file, never a path', fichierNuage(h) === join(h, 'kybernos-cloud.json'))
  rmSync(h, { recursive: true, force: true })
}

console.log('A plain question on two subscription models (Miled, 2026-12-08: « quelle heure à Tokyo » went to Sonnet)')
{
  const snap = { at: 1, aa: {}, benchlm: {} }
  const cat = catalogue({ cles: ['claude-code/claude-sonnet-5-5', 'ollama-cloud/deepseek-v4.1-flash'], connus: [], snap, nuage: null })
  check('a subscription route costs nothing more: $0, « in your plan »', cat.every((m) => m.prix === 0 && m.abonnement === true), cat.map((m) => [m.cle, m.prix, m.abonnement]))
  const two = [M('claude-code/claude-sonnet-5-5', 0, { generic: 84 }, { abonnement: true }), M('ollama-cloud/deepseek-v4.1-flash', 0, { generic: 75 }, { abonnement: true })]
  const r = decider({ field: 'generic', level: 'draft' }, two)
  check('both clear the bar at the same price: the lighter one is picked', r.pick.m.cle === 'ollama-cloud/deepseek-v4.1-flash', r.pick.m.cle)
  const rules = lireDemande('Quelle heure est-il à Tokyo ?')
  check('a short plain question is a draft for the rules', rules.level === 'draft', rules)
  check('a small model saying « normal » does not lift it; « expert » does', lectureSure({ field: 'generic', level: 'normal' }, rules).level === 'draft' && lectureSure({ field: 'generic', level: 'expert' }, rules).level === 'expert')
}

console.log('How to answer: direct, thinking or agent (Miled, 2026-12-08: « bonjour ça va » needs no thinking)')
{
  check('the effort of a style among what the model offers', effortDuStyle('direct', ['off', 'low', 'medium', 'high']) === 'off' && effortDuStyle('direct', ['low', 'high']) === 'low' && effortDuStyle('thinking', ['low', 'medium', 'high']) === 'high' && effortDuStyle('thinking', ['low', 'medium']) === 'medium' && effortDuStyle('agent', ['off', 'high']) === undefined && effortDuStyle('direct', []) === undefined)
  check('acting needs the tools: a decision model saying « direct » for a mail keeps agent', lectureSure({ style: 'direct' }, { field: 'generic', level: 'draft', style: 'agent' }).style === 'agent' && lectureSure({ style: 'thinking' }, { field: 'generic', level: 'normal', style: 'agent' }).style === 'thinking')
  const long = 'Corrige les fautes de ce texte. ' + 'Il etait une fois un village au bord de la mer, ou les gens vivaient en paix. '.repeat(4) + 'Notre page de contact et le site sont en ligne, envoyez un mail a l equipe. '.repeat(4) + 'Et la vie continuait tranquillement dans le village. '.repeat(5)
  const rl = lireParRegles(long)
  check('AR-04: a long pasted text with « page », « mail » inside is not an action of its own', rl.agentSur === false, rl)
  check('AR-04: the decision model\'s « direct » wins over the rules\' default agent', lectureSure({ style: 'direct' }, rl).style === 'direct')
  const appel = lireParRegles('bonjour, appelle tous mes contacts')
  check('AR-05: a greeting followed by an order (call my contacts) is agent, and sure', appel.style === 'agent' && appel.agentSur === true, appel)
  check('AR-05: a decision model saying « direct » for it keeps agent', lectureSure({ style: 'direct' }, appel).style === 'agent')
  check('a plain greeting is still direct', lireParRegles('bonjour ça va ?').style === 'direct')
  check('private data keeps agent sure', lireDemande('quel est mon IBAN', { prives: [] }).agentSur !== undefined)
  const efforts = { 'kybernos/haiku': ['off', 'low', 'high'] }
  const llm = { resolveModelInfo: async (p, m) => ({ provider: p, id: m, name: m, reasoning: { efforts: (efforts[p + '/' + m] || ['off', 'low', 'high']).map((id) => ({ id, name: id })) } }) }
  const w = routing({ reg: { routingDecider: 'rules' }, llm })
  const a = fakeAgent('st1', DEFAULT)
  const seen = []
  a.model.select = (s) => { seen.push(s); a.sel = { ...s } }
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Bonjour, ça va ?')], modelSelection: DEFAULT }, async () => 'next')
  check('« Bonjour, ça va ? »: a direct answer, thinking off', seen.length === 1 && seen[0].reasoningEffort === 'off' && w.decisions.st1.sig.style === 'direct', seen)
  const b = fakeAgent('st2', DEFAULT)
  const seen2 = []
  b.model.select = (s) => { seen2.push(s); b.sel = { ...s } }
  await w.chat.onPreStep({ agent: b, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  check('an action keeps the model\'s own effort (agent)', seen2.length === 1 && seen2[0].reasoningEffort === undefined, seen2)
}

console.log('A route the engine cannot reach is never switched to (Miled, 2026-12-08: « no adapter registered for provider ollama-cloud »)')
{
  const ok = { resolveModelInfo: async (p, m) => ({ provider: p, id: m, name: m }) }
  const w0 = routing({ reg: { routingDecider: 'rules' }, llm: ok })
  const a0 = fakeAgent('nr0', DEFAULT)
  await w0.chat.onPreStep({ agent: a0, step: 1, messages: [msg('Bonjour, ça va ?')], modelSelection: DEFAULT }, async () => 'next')
  const dead = w0.decisions.nr0.pick
  const chain0 = w0.decisions.nr0.chain
  const gone = { resolveModelInfo: async (p, m) => { if (p + '/' + m === dead) { const e = new Error('no adapter registered for provider "' + p + '"'); e.code = 'NO_ADAPTER'; throw e } return { provider: p, id: m, name: m } } }
  const w = routing({ reg: { routingDecider: 'rules' }, llm: gone })
  const a = fakeAgent('nr1', DEFAULT)
  const seen = []
  a.model.select = (s) => { seen.push(s); a.sel = { ...s } }
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Bonjour, ça va ?')], modelSelection: DEFAULT }, async () => 'next')
  check('the unreachable pick is skipped for the next model of the chain', chain0.length > 1 && w.decisions.nr1.pick === chain0[1] && seen.every((x) => x.provider + '/' + x.model !== dead) && w.decisions.nr1.chain.indexOf(dead) === -1, [dead, w.decisions.nr1.pick, chain0])
}

console.log('Local only with no local model: nothing reaches a model, the chat says why (recette AR-12)')
{
  const w = routing({ reg: { routingMode: 'local' } })
  w.decisions = { s9: { routed: true, pick: null, raison: 'local-aucun' }, s8: { routed: true, pick: 'kybernos/haiku', raison: 'normal' }, s7: { routed: true, pick: null, raison: 'prive-aucun' } }
  let appels = 0
  const next = () => { appels += 1; return (async function * () { yield { type: 'finish', reason: { kind: 'stop' } } })() }
  const lire = async (it) => { const out = []; for await (const c of it) out.push(c); return out }
  const bloque = await lire(w.chat.onLlmStream({ sessionId: 's9', tools: [{ name: 'x' }] }, next))
  check('a chat in Local only with no local model never calls the model', appels === 0)
  const texte = bloque.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')
  check('it answers one plain line that says nothing was sent and what to do', /Local seulement/.test(texte) && /nothing was sent to the cloud/.test(texte) && bloque.some((c) => c.type === 'finish' && c.reason.kind === 'stop'), texte)
  await lire(w.chat.onLlmStream({ sessionId: 's8', tools: [{ name: 'x' }] }, next))
  check('a routed chat with a pick goes to its model', appels === 1)
  await lire(w.chat.onLlmStream({ sessionId: 's9' }, next))
  check('a side request with no tools (the title) goes on', appels === 2)
  const prive = await lire(w.chat.onLlmStream({ sessionId: 's7', tools: [{ name: 'x' }] }, next))
  check('private data with no local or ZDR model: nothing sent either', appels === 2 && /données privées/.test(prive.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')))
  w.reg = { routingMode: 'best' }
  await lire(w.chat.onLlmStream({ sessionId: 's9', tools: [{ name: 'x' }] }, next))
  check('back on « Best answer », the chat answers again', appels === 3)
}

console.log('A model whose provider the workspace has not accepted is never picked (golden recette H.2 and K.27, 2026-12-09)')
{
  // The rows of GET /v1/models as the server writes them (ModelProvider: `acceptance` required, accepted or not_required, server ADR 0048).
  const row = (id, acceptance, kind = 'chat', price = '0.1') => ({ id, object: 'model', kind, pricing: { input_usd_per_million: price, output_usd_per_million: price }, unit_pricing: kind === 'image' ? { unit: 'image', usd: '0.04' } : undefined, provider: { region: 'us', retains_inputs: 'yes', trains_on_inputs: 'no', zero_retention: 'no', providers: [{ id: acceptance === 'not_required' ? 'openai' : 'vercel-gateway-retained', name: null, acceptance }], acceptance } })
  const chats = [row('gpt-6.2-sol', 'required', 'chat', '0.01'), row('gemini-4-neon', 'required', 'chat', '0.02'), row('qwen3.7-flash', 'not_required', 'chat', '0.05'), row('claude-haiku-5.5', 'accepted', 'chat', '0.2')]
  const facts = chatFacts(chats)
  check('the server\'s « acceptance: required » is kept as blocked, an accepted or free one is not', facts['gpt-6.2-sol'].blocked === true && facts['gemini-4-neon'].blocked === true && (facts['qwen3.7-flash'] || {}).blocked !== true && (facts['claude-haiku-5.5'] || {}).blocked !== true, facts)
  check('a new account never starts on a model it cannot call: the cheapest usable one', cheapestChat(chats) === 'qwen3.7-flash', cheapestChat(chats))
  const creation = [row('d1.3-ultra', 'required', 'decision'), row('jev', 'not_required', 'decision'), row('flux-vercel', 'required', 'image'), row('flux-free', 'not_required', 'image')].map(creationEntry)
  check('a creation or decision model waiting for an acceptance says so', creation[0].blocked === true && creation[1].blocked === undefined && creation[2].blocked === true && creation[3].blocked === undefined, creation)
  const nuageA = { models: { prices: {}, facts, creation } }
  const cles = chats.map((c) => 'kybernos/' + c.id)
  const cat = catalogue({ cles, connus: [], snap: null, nuage: nuageA })
  check('Auto\'s catalogue leaves out the chat models of a provider not accepted', cat.filter((m) => !m.media).map((m) => m.cle).join() === 'kybernos/qwen3.7-flash,kybernos/claude-haiku-5.5', cat.map((m) => m.cle))
  check('and the picture models too', cat.filter((m) => m.media).map((m) => m.cle).join() === 'kybernos/flux-free', cat.filter((m) => m.media).map((m) => m.cle))
  check('no decision model of a provider not accepted reads the request', decideursDecision(nuageA).map((d) => d.id).join() === 'jev', decideursDecision(nuageA))
  const pick = decider({ field: 'generic', level: 'draft', style: 'direct' }, cat.filter((m) => !m.media).map((m) => Object.assign({}, m, { scores: { generic: 80 }, vitesse: 150 })))
  check('the pick is a model the workspace may call', pick.pick !== null && ['kybernos/qwen3.7-flash', 'kybernos/claude-haiku-5.5'].indexOf(pick.pick.m.cle) >= 0, pick.pick)
  const accepte = chatFacts(chats.map((c) => Object.assign({}, c, { provider: Object.assign({}, c.provider, { acceptance: c.provider.acceptance === 'required' ? 'accepted' : c.provider.acceptance }) })))
  check('once accepted, they are picked again', catalogue({ cles, connus: [], snap: null, nuage: { models: { prices: {}, facts: accepte } } }).length === 4)
}

console.log('ZDR only and Hosted in Europe only (Miled, 2026-12-08, both off by default)')
{
  const pool = [M('deepinfra/cheap', 0.05, { generic: 80 }, { vitesse: 200 }), M('mistral/small', 0.3, { generic: 80 }, { vitesse: 150, europe: true }), M('together/zdr-one', 0.4, { generic: 80 }, { vitesse: 150, zdr: true }), M('ollama/qwen', 0, { generic: 60 }, { local: true, europe: true })]
  const sig = { field: 'generic', level: 'draft', style: 'direct' }
  check('off by default: the cheapest provider', decider(sig, pool.slice(0, 3)).pick.m.cle === 'deepinfra/cheap')
  const z = decider(sig, pool, { zdrTout: true })
  check('ZDR only: only ZDR providers and this computer', z.list.every((x) => x.m.zdr === true || x.m.local === true) && z.list.length === 2, z.list.map((x) => x.m.cle))
  const e = decider(sig, pool, { europe: true })
  check('Europe only: only European hosting and this computer', e.list.every((x) => x.m.europe === true) && e.list.some((x) => x.m.cle === 'mistral/small') && e.list.length === 2, e.list.map((x) => x.m.cle))
  check('nothing left: no pick, and the reason says which option', decider(sig, [pool[0]], { zdrTout: true }).raison === 'zdr-aucun' && decider(sig, [pool[0]], { europe: true }).raison === 'europe-aucun' && decider(sig, [pool[0]], { europe: true }).pick === null)
  const cat = catalogue({ cles: ['mistral/mistral-small', 'deepinfra/x'], connus: [{ cle: 'mistral/mistral-small', route: 'mistral', id: 'mistral-small', connecte: true }, { cle: 'deepinfra/x', route: 'deepinfra', id: 'x', connecte: true }], snap: null, nuage: null })
  const nuageF = { models: { prices: {}, facts: { 'mistral-small': { zdr: true, region: 'eu' }, 'gpt-6-luna': { region: 'us' } } } }
  const catN = catalogue({ cles: ['kybernos/mistral-small', 'kybernos/gpt-6-luna', 'kybernos/qwen'], connus: [], snap: null, nuage: nuageF })
  const f = (c) => catN.find((m) => m.cle === c)
  check('a Kybernos Cloud model the server says is ZDR and in the EU counts for both options (Fly dev v321)', f('kybernos/mistral-small').zdr === true && f('kybernos/mistral-small').europe === true)
  check('one in the US or unknown counts for neither', f('kybernos/gpt-6-luna').europe === false && f('kybernos/gpt-6-luna').zdr === false && f('kybernos/qwen').europe === false && f('kybernos/qwen').zdr === false)
  check('a Mistral route is hosted in Europe, a DeepInfra one is not', cat.find((m) => m.route === 'mistral').europe === true && cat.find((m) => m.route === 'deepinfra').europe === false)
  const w = routing({ reg: { routingZdrAll: true } })
  w.decisions = { z1: { routed: true, pick: null, raison: 'zdr-aucun' } }
  let appels = 0
  const next = () => { appels += 1; return (async function * () { yield { type: 'finish', reason: { kind: 'stop' } } })() }
  const lire = async (it) => { const out = []; for await (const c of it) out.push(c); return out }
  const out = await lire(w.chat.onLlmStream({ sessionId: 'z1', tools: [{ name: 'x' }] }, next))
  check('ZDR only with nothing allowed: nothing is sent, the chat says why', appels === 0 && /ZDR seulement/.test(out.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')))
  w.reg = {}
  await lire(w.chat.onLlmStream({ sessionId: 'z1', tools: [{ name: 'x' }] }, next))
  check('the option turned off, the chat answers again', appels === 1)
}

console.log('The size of a question, measured on this computer (Miled, 2026-12-08)')
{
  const dir = mkdtempSync(join(tmpdir(), 'kb-req-'))
  const f = join(dir, 'routing-requests.json')
  check('no request yet: a typical first message (60k sent, 300 received)', JSON.stringify(vueRequete({})) === JSON.stringify({ input: 60000, cached: 0, output: 300, n: 0 }))
  for (let i = 0; i < 45; i++) noterRequete(f, 1000 * (i + 1), 500 * i, 10 * i)
  noterRequete(f, 0, 0, 0)
  const v = vueRequete(JSON.parse(readFileSync(f, 'utf8')))
  check('the median of the last 40 requests, an empty one ignored', v.n === 40 && v.input === 26000 && v.cached === 12500 && v.output === 250, v)
  rmSync(dir, { recursive: true, force: true })
}

console.log('The routing triangle: Better, Cheaper, Faster (Miled, 2026-12-08)')
{
  const tortue = [M('k/tortue', 0.02, { generic: 80 }, { vitesse: 30 }), M('k/lievre', 0.1, { generic: 80 }, { vitesse: 200 })]
  check('a model slower than 50 tokens a second is not the cheap pick (Gemma 4 31B at 30 t/s, 2026-12-08)', decider({ field: 'generic', level: 'draft', style: 'direct' }, tortue).pick.m.cle === 'k/lievre')
  check('alone above the bar, a slow model still answers', decider({ field: 'generic', level: 'draft' }, [tortue[0]]).pick.m.cle === 'k/tortue')
  const snap0 = { at: '2026-12-08', aa: { 'g-31b': { slug: 'g-31b', name: 'G 31B', gpqa: 0.8, price1mInputTokens: 0, price1mOutputTokens: 0, medianOutputTokensPerSecond: 30 } } }
  const c0 = catalogue({ cles: ['deepinfra/g-31b'], connus: [{ cle: 'deepinfra/g-31b', route: 'deepinfra', id: 'g-31b', nom: 'G 31B', connecte: true }], snap: snap0, nuage: null })
  check('0 and 0 at Artificial Analysis is an unknown price, not free', c0.length === 1 && c0[0].prix === null && c0[0].tarif === null, c0[0] && { prix: c0[0].prix, tarif: c0[0].tarif })
  const pool = [M('k/cheap-slow', 0.05, { generic: 80 }, { vitesse: 60 }), M('k/mid-fast', 0.3, { generic: 80 }, { vitesse: 300 }), M('k/dear-mid', 2, { generic: 80 }, { vitesse: 120 })]
  check('no Faster weight: the cheapest above the bar', decider({ field: 'generic', level: 'normal' }, pool).pick.m.cle === 'k/cheap-slow')
  check('mostly Faster: the fastest above the bar', decider({ field: 'generic', level: 'normal' }, pool, { vite: 0.8 }).pick.m.cle === 'k/mid-fast')
  check('a third Faster: price still counts', decider({ field: 'generic', level: 'normal' }, pool, { vite: 0.3 }).pick.m.cle === 'k/cheap-slow')
  check('a triangle is three whole percents adding up to 100', triangleOk([40, 40, 20]) && !triangleOk([40, 40, 30]) && !triangleOk([40.5, 39.5, 20]) && !triangleOk('x'))
  const w = routing({ reg: { routingTriangle: [10, 30, 60] } })
  const r = w.chat.reglages()
  check('the settings read Better against Cheaper as the bias and Faster as the speed share', r.biais === -1 && r.vite === 0.6 && r.triangle.join() === '10,30,60', r)
}

console.log('A plain reply goes to the cheapest decent model, Claude or not (Miled, 2026-12-08)')
{
  const pool = [M('kybernos/claude-haiku-5.5', 0.2, { generic: 62 }), M('kybernos/qwen3.7-flash', 0.055, { generic: 45 }), M('kybernos/opus', 8, { generic: 90 }), M('kybernos/tiny', 0.01, { generic: 20 })]
  const r = decider({ field: 'generic', level: 'draft', style: 'direct' }, pool)
  check('« bonjour »: the cheapest model above an absolute bar, not a near-top one', r.pick.m.cle === 'kybernos/qwen3.7-flash' && r.bar <= 35, [r.pick.m.cle, r.bar])
  const r2 = decider({ field: 'generic', level: 'draft', style: 'agent' }, pool)
  check('an agent turn keeps the relative bar', r2.pick.m.cle === 'kybernos/claude-haiku-5.5', r2.pick.m.cle)
  check('private data is never a plain reply', lireDemande('Vérifie cette carte d’identité').style === 'agent')
}

console.log('Field scores: a guessed score never outranks a measured one (2026-12-09: « legal » picked GPT-6.1 Sol, never measured there, over GPT-6.2 Sol)')
{
  const m = (id, generic, legal) => ({ id, sources: { aa: id, benchlm: null }, scores: { generic, legal: legal === null ? generic : legal }, estimes: legal === null ? { legal: true } : {} })
  const liste = [m('a', 96, 79), m('b', 90, 66), m('c', 84, 64), m('d', 70, 60), m('guess', 87, null)]
  calibrer(liste)
  const g = liste[4].scores.legal
  check('the guess is brought onto the field\'s scale, under the median measured score', g <= 65 && g > 40, g)
  check('so the best measured models rank first', liste.slice(0, 2).every((x) => x.scores.legal > g))
  const peu = [m('a', 96, 20), m('guess', 87, null)]
  calibrer(peu)
  check('with fewer than 3 measured models the guess is left as it was', peu[1].scores.legal === 87)
  const snap = { aa: { 'gpt-6-2-sol-max': { slug: 'gpt-6-2-sol-max', name: 'GPT-6.2 Sol (Max)', release: 'gpt-6-2-sol', intelligenceIndex: 57, evals: { 'harvey-lab-aa': 0.11, 'omniscience-accuracy': 0.62 } } } }
  const cat = catalogue({ cles: ['kybernos/gpt-6.2-sol', 'kybernos/gpt-6.2-sol-batch'], connus: [], snap, nuage: null })
  check('a « -batch » model is never in the pool (a provider to accept first, meant for batch jobs)', cat.length === 1 && cat[0].id === 'gpt-6.2-sol', cat.map((x) => x.id))
  check('legal reads Harvey and AA-Omniscience accuracy', cat[0].estimes.legal !== true && cat[0].scores.legal === 100)
}

console.log('Epoch AI in the field scores (SimpleQA Verified for legal and medical, MirrorCode for coding)')
{
  const aa = {}
  const ep = {}
  // Four models measured on both Harvey (hard, low) and SimpleQA (easier, high), one on SimpleQA only.
  const both = [['m-a', 60, 0.20, 0.90], ['m-b', 55, 0.15, 0.80], ['m-c', 50, 0.12, 0.75], ['m-d', 45, 0.10, 0.70]]
  for (const [id, ii, h, sq] of both) { aa[id] = { slug: id, name: id, release: id, intelligenceIndex: ii, evals: { 'harvey-lab-aa': h } }; ep[id] = { slug: id, name: id, evals: { 'simpleqa-verified': sq } } }
  aa['m-easy'] = { slug: 'm-easy', name: 'm-easy', release: 'm-easy', intelligenceIndex: 50, evals: {} }
  ep['m-easy'] = { slug: 'm-easy', name: 'm-easy', evals: { 'simpleqa-verified': 0.75 } }
  const cat = catalogue({ cles: ['x/m-a', 'x/m-b', 'x/m-c', 'x/m-d', 'x/m-easy'], connus: [], snap: { aa, epoch: ep }, nuage: null })
  const by = Object.fromEntries(cat.map((m) => [m.id, m]))
  check('an Epoch score counts in legal', by['m-easy'].estimes.legal !== true && by['m-easy'].detail.legal['ep:simpleqa-verified'] > 0, by['m-easy'].detail)
  check('a model measured on the easy test only does not outrank its equal measured on both', Math.abs(by['m-easy'].scores.legal - by['m-c'].scores.legal) < 6, [by['m-easy'].scores.legal, by['m-c'].scores.legal])
  check('the best measured stays first', cat.slice().sort((x, y) => y.scores.legal - x.scores.legal)[0].id === 'm-a')
}

console.log('A better model the ZDR or Europe option left out is named (2026-12-09: « ZDR only » hid every GPT-6.2)')
{
  const mk = (cle, legal, zdr, europe) => ({ cle, nom: cle, prix: 1, unite: 'M', zdr, europe, scores: { generic: legal, legal }, estimes: {} })
  const ms = [mk('x/best', 80, false, false), mk('x/zdr-ok', 60, true, false), mk('x/eu', 70, true, true)]
  const sig = { field: 'legal', level: 'expert', style: 'thinking', sensible: false }
  const r = decider(sig, ms, { zdrTout: true })
  check('ZDR only: the pick is among ZDR models, the better one left out is named with its cause', r.pick.m.cle === 'x/eu' && r.ecarte.cle === 'x/best' && r.ecarte.cause === 'zdr' && vueDecision(sig, r).ecarte.score === 80, r.ecarte)
  check('no option on: nothing left out', decider(sig, ms, {}).ecarte === null)
  const e = decider(sig, ms, { europe: true })
  check('Europe only: the better one outside Europe is named', e.ecarte.cle === 'x/best' && e.ecarte.cause === 'europe')
  check('a left-out model no better than the pick is not named', decider(sig, [mk('x/low', 50, false, false), mk('x/z', 60, true, false)], { zdrTout: true }).ecarte === null)
}

console.log('Auto Mode in the model picker: the « A » list and the four chips as constraints (lot 2, 2026-12-18)')
{
  // The pool is the « A » list (what the picker's badge writes); the chips' settings filter it. Every pick must be in both.
  const mk = (cle, sc, o) => ({ cle, nom: cle, prix: 1, unite: 'M', local: false, zdr: false, europe: false, scores: { generic: sc, coding: sc }, estimes: {}, ...o })
  const all = [mk('x/top', 95), mk('x/free', 70, { prix: 0 }), mk('mistral/eu', 80, { europe: true }), mk('x/zdr', 75, { zdr: true }), mk('ollama/mine', 50, { local: true, prix: 0, europe: true }), mk('x/zdr-eu', 85, { zdr: true, europe: true })]
  const sig = { field: 'coding', level: 'normal', style: 'thinking', sensible: false }
  const reg = (extra) => lireReglagesRoutage({ routingMode: 'best', ...extra })
  const run = (list, extra) => { const r = reg(extra); return decider(sig, list, { mode: r.mode, zdrTout: r.zdrTout, europe: r.europe, gratuitSeul: r.gratuitSeul }) }
  check('routingFreeOnly is read (off by default)', reg({}).gratuitSeul === false && reg({ routingFreeOnly: true }).gratuitSeul === true && reg({ routingFreeOnly: 'yes' }).gratuitSeul === false)
  const A = all.filter((m) => ['x/top', 'x/free', 'mistral/eu', 'ollama/mine'].indexOf(m.cle) >= 0)
  const inA = (r) => r.list.every((x) => A.indexOf(x.m) >= 0) && r.chain.every((x) => A.indexOf(x.m) >= 0) && (r.pick === null || A.indexOf(r.pick.m) >= 0)
  const none = run(A, {})
  check('no chip: the pick is the best « A » model, never one outside the list', none.pick.m.cle === 'x/top' && inA(none))
  const free = run(A, { routingFreeOnly: true })
  check('« Free »: only « A » models that cost nothing more (a model of my machines included)', free.pick !== null && free.list.every((x) => x.m.prix === 0) && inA(free), free.list.map((x) => x.m.cle))
  const eu = run(A, { routingEuOnly: true })
  check('« Hosted in Europe »: only « A » models hosted in Europe or on my machines', eu.list.every((x) => x.m.europe === true || x.m.local === true) && eu.pick.m.cle === 'mistral/eu' && inA(eu), eu.list.map((x) => x.m.cle))
  const zdr = run(A, { routingZdrAll: true })
  check('« No data kept »: only « A » models of a ZDR route or on my machines (x/zdr is not in « A »)', zdr.list.every((x) => x.m.zdr === true || x.m.local === true) && zdr.pick.m.cle === 'ollama/mine' && inA(zdr), zdr.list.map((x) => x.m.cle))
  const run2 = (list, extra) => { const r = reg(extra); return decider(sig, list, { mode: r.mode, zdrTout: r.zdrTout, europe: r.europe, gratuitSeul: r.gratuitSeul, machinesSeul: r.machinesSeul }) }
  check('routingLocalOnlyAuto is read, and never turns « 100 % private » on', reg({ routingLocalOnlyAuto: true }).machinesSeul === true && reg({ routingLocalOnlyAuto: true }).privateAll === false && reg({ routingLocalOnlyAuto: true }).mode === 'best' && reg({}).machinesSeul === false)
  const mine = run2(A, { routingLocalOnlyAuto: true })
  check('« On my machines »: Auto Mode never leaves my machines (only « A » models of this computer or My GPU)', mine.list.every((x) => x.m.local === true) && mine.pick.m.cle === 'ollama/mine' && inA(mine), mine.list.map((x) => x.m.cle))
  const gpuA = A.concat([mk('kybernos-gpu/qwen', 60, { local: true, gpu: true, prix: 0.5 })])
  check('« On my machines »: My GPU counts as one of my machines', run2(gpuA, { routingLocalOnlyAuto: true }).list.some((x) => x.m.cle === 'kybernos-gpu/qwen') && run2(gpuA, {}).list.every((x) => x.m.cle !== 'kybernos-gpu/qwen'))
  const noMine = run2(A.filter((m) => m.local !== true), { routingLocalOnlyAuto: true })
  check('« On my machines » with no model of mine in « A »: no pick, the reason names the chip', noMine.pick === null && noMine.raison === 'machines-aucun', noMine.raison)
  const both = run(A, { routingFreeOnly: true, routingEuOnly: true })
  check('two chips at once: every constraint holds', both.list.every((x) => x.m.prix === 0 && (x.m.europe === true || x.m.local === true)) && both.pick.m.cle === 'ollama/mine')
  const nothing = run(A.filter((m) => m.prix !== 0), { routingFreeOnly: true })
  check('nothing in « A » passes: no pick, and the reason names the chip', nothing.pick === null && nothing.raison === 'gratuit-aucun', nothing.raison)
  check('a better model the « Free » chip left out is named with its cause', run(A, { routingFreeOnly: true }).ecarte.cle === 'x/top' && run(A, { routingFreeOnly: true }).ecarte.cause === 'gratuit')
  check('« Free first » stays a preference, « Free » a rule', decider(sig, A.filter((m) => m.prix !== 0), { mode: 'free' }).pick !== null)

  // The whole chain: the typed « A » list in settings.json, the pool built from it, the decision with the chip on.
  const home = mkdtempSync(join(tmpdir(), 'kar-amode-'))
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  const reglagesFichier = join(home, 'kybernos', 'settings.json')
  const connus = [['x', 'top'], ['x', 'free-model-free'], ['mistral', 'large'], ['opencode-free', 'big-pickle']].map(([r, i]) => ({ cle: r + '/' + i, route: r, id: i, connecte: true, locale: false }))
  writeFileSync(reglagesFichier, JSON.stringify({ autoScope: 'custom', autoWhitelist: ['x/top', 'mistral/large'], routingFreeOnly: true, routingZdr: ['mistral'] }))
  const pool = creerPoolRoutage({ home, univers: { lire: async () => connus, cache: () => connus }, reglagesFichier })
  const cat = await pool.lire()
  check('the pool is the « A » list', cat.map((m) => m.cle).sort().join() === 'mistral/large,x/top', cat.map((m) => m.cle))
  check('the picker reads the list Auto Mode routes among now', (await pool.effective()).join() === 'x/top,mistral/large')
  const fl = await pool.drapeaux()
  const f = (c) => fl.find((m) => m.cle === c)
  check('the picker reads each connected model\'s facts (free, mine, ZDR, Europe)', fl.length === 4 && f('opencode-free/big-pickle').free === true && f('mistral/large').europe === true && f('mistral/large').zdr === true && f('x/top').free === false, fl)
  const r = decider(sig, cat, { gratuitSeul: true })
  check('« Free » on and no free model in « A »: nothing outside « A » is picked', r.pick === null && r.raison === 'gratuit-aucun')
  rmSync(home, { recursive: true, force: true })
}

console.log('« Mon GPU » and « 100 % privé » (step 4, 2026-12-11)')
{
  const INST = '3f2a5b6c-1d2e-4f50-8a9b-0c1d2e3f4a5b'
  // Recette 2026-12-22, R22-36: the space's balance cannot start a Kybernos GPU task, so it is no pick; a GPU the space rents itself still is.
  {
    const cles = ['kybernos-gpu/qwen4-35b-a3b', 'kybernos-gpu/qwen4-35b-a3b@' + INST, 'kybernos/claude-sonnet-5.5']
    const noms = (o) => catalogue({ cles, connus: [], snap: null, nuage: o }).map((m) => m.cle)
    check('a Kybernos GPU the balance cannot start is never a pick', noms({ gpu_blocked: true }).join() === cles.slice(1).join() && noms({ gpu_blocked: false }).length === 3 && noms(null).length === 3, noms({ gpu_blocked: true }))
  }
  // The catalogue: « Mon GPU » is the kybernos-gpu route at this DSH's own address, so the host sees it as local; an instance model keeps its model's scores.
  const snap = { aa: { 'qwen4-35b-a3b': { slug: 'qwen4-35b-a3b', name: 'Qwen4 35B A3B', intelligenceIndex: 40, evaluations: {} } } }
  const cat = catalogue({ cles: ['kybernos-gpu/qwen4-35b-a3b@' + INST, 'ollama/qwen3.5:2b', 'kybernos/claude-sonnet-5.5'], connus: [{ cle: 'kybernos-gpu/qwen4-35b-a3b@' + INST, route: 'kybernos-gpu', id: 'qwen4-35b-a3b@' + INST, locale: true }, { cle: 'ollama/qwen3.5:2b', route: 'ollama', id: 'qwen3.5:2b', locale: true }], snap, nuage: null })
  const g = cat.find((m) => m.route === 'kybernos-gpu')
  check('a GPU model is private, flagged, priced by its credits, and its id on an instance is read as the model', g.local === true && g.gpu === true && g.tarif.source === 'gpu' && cat.find((m) => m.route === 'ollama').gpu === false, g)
  const mk = (cle, sc, o) => ({ cle, nom: cle, prix: 1, unite: 'M', scores: sc === null ? {} : { generic: sc, writing: sc }, estimes: {}, ...o })
  const ms = [mk('kybernos/sonnet', 80, {}), mk('kybernos-gpu/qwen', null, { local: true, gpu: true, prix: 0 }), mk('ollama/tiny', 30, { local: true, prix: 0 })]
  const sig = { field: 'writing', level: 'normal', style: 'agent', sensible: false }
  check('« Best answer »: an ordinary request never goes to « Mon GPU »', decider(sig, ms, { mode: 'best' }).chain.every((x) => x.m.gpu !== true))
  check('« Local only »: this computer, not « Mon GPU »', decider(sig, ms, { mode: 'local' }).pick.m.cle === 'ollama/tiny' && decider(sig, ms, { mode: 'local' }).chain.length === 1)
  const p = decider(sig, ms, { mode: 'private' })
  check('« Private »: « Mon GPU » and this computer only, an unscored GPU model still answers', p.chain.length === 2 && p.chain.every((x) => x.m.local === true) && p.chain.some((x) => x.m.gpu === true), p.chain.map((x) => x.m.cle))
  check('private data in « Best answer » may go to « Mon GPU »', decider({ ...sig, sensible: true }, ms, { mode: 'best' }).chain.some((x) => x.m.gpu === true))
  check('« Private » with nothing private: nothing picked, the reason says so', decider(sig, [ms[0]], { mode: 'private' }).raison === 'private-aucun')

  // The decision model: « Mon GPU » reads the request in Private mode, the cloud never; a GPU asleep leaves it to the rules.
  const POOL_GPU = [{ cle: 'kybernos-gpu/qwen', nom: 'qwen', local: true, gpu: true, prix: 0, scores: { generic: 50, writing: 50 }, estimes: {} }]
  const asked = []
  const llmAnswers = (txt) => ({ stream: undefined, complete: async (o) => { asked.push(o.provider + '/' + o.model); return { text: txt } } })
  const wg = routing({ reg: { routingMode: 'private', routingDecider: 'cloud' }, io: { catalogue: async () => POOL_GPU, demanderDecision: async () => { asked.push('cloud-decision'); return null }, decideursDecision: () => [{ cle: 'kybernos/jev', id: 'jev' }] } })
  const d1 = await wg.chat.decide('Rédige un courrier à mon bailleur')
  check('in « Private » a cloud decision model is never asked', asked.indexOf('cloud-decision') < 0 && /^(gpu:|rules)/.test(d1.via) && d1.trace.model === 'gpu:kybernos-gpu/qwen', [d1.via, d1.trace.model, asked])
  check('a GPU that does not answer in time: the rules decide', d1.via === 'rules-fallback')
  const flux = { stream: (o) => { asked.push('stream:' + o.provider + '/' + o.model); return (async function * () { yield { type: 'text-delta', text: '{"field":"legal","level":"normal","style":"agent"}' } })() } }
  const wg2 = routing({ reg: { routingMode: 'private', routingDecider: 'cloud' }, llm: flux, io: { catalogue: async () => POOL_GPU, demanderDecision: async () => { asked.push('cloud-decision'); return null }, decideursDecision: () => [{ cle: 'kybernos/jev', id: 'jev' }] } })
  const d2 = await wg2.chat.decide('Rédige un courrier à mon bailleur')
  check('an awake GPU reads the request itself', d2.via === 'gpu:kybernos-gpu/qwen' && d2.sig.field === 'legal' && asked.indexOf('stream:kybernos-gpu/qwen') >= 0 && asked.indexOf('cloud-decision') < 0, [d2.via, asked])

  // « 100 % privé »: fail-closed on every streaming call.
  const lire = async (it) => { const out = []; for await (const c of it) out.push(c); return out }
  let appels = 0
  const next = () => { appels += 1; return (async function * () { yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } } })() }
  const prives = new Set(['ollama', 'kybernos-gpu'])
  const wt = routing({ reg: { routingPrivateAll: true, routingMode: 'best' }, io: { routePrivee: async (r) => prives.has(r) } })
  check('« 100 % privé » forces « Private » mode', wt.chat.reglages().mode === 'private' && wt.chat.reglages().privateAll === true)
  const held = await lire(wt.chat.onLlmStream({ provider: 'kybernos', model: 'claude', sessionId: 'p1', tools: [{ name: 'x' }] }, next))
  check('a chat turn to Kybernos Cloud is held, never sent, and says why', appels === 0 && /100 % privé/.test(held.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')))
  let threw = false
  try { await lire(wt.chat.onLlmStream({ provider: 'anthropic', model: 'x' }, next)) } catch (e) { threw = /100 % private/.test(e.message) }
  check('a side call (a title, a summary) to an outside provider fails instead of going out', threw && appels === 0)
  const passe = await lire(wt.chat.onLlmStream({ provider: 'kybernos-gpu', model: 'qwen', sessionId: 'p1', tools: [{ name: 'x' }] }, next))
  await lire(wt.chat.onLlmStream({ provider: 'ollama', model: 'tiny' }, next))
  check('« Mon GPU » and this computer go through', appels === 2 && passe.some((c) => c.text === 'ok'))
  const wu = routing({ reg: { routingPrivateAll: true }, io: {} })
  threw = false
  try { await lire(wu.chat.onLlmStream({ provider: 'ollama', model: 'tiny' }, next)) } catch (e) { threw = true }
  check('a route it cannot tell is private is held (fail-closed)', threw && appels === 2)
  // The health probes never open a paid GPU task (seen live 2026-12-11: one « ping » per GPU model at each round).
  let sondes = 0
  const llmS = { stream: () => { sondes += 1; return (async function * () { yield { type: 'finish', reason: { kind: 'stop' } } })() } }
  const s1 = await sonderUn(llmS, 'kybernos-gpu/qwen4-35b-a3b', 1000, () => 0)
  const s2 = await sonderCerveau(llmS, 'kybernos-gpu/qwen4-35b-a3b', 1000, () => 0)
  check('the Auto and Study health probes skip « Mon GPU »: nothing is sent, it counts as healthy', sondes === 0 && s1.etat === 'ok' && s2.etat === 'ok' && s1.code === 'NOT_PROBED')
}

console.log('the memory steers Auto Mode: #privacy rules and #routing recipes (lot 4)')
{
  const { reglesApplicables, recetteApplicable, categoriesPrivees, regleSure, PRIVATE_CATEGORIES: CATS_ROUTE, REQUIRES } = await import('./routing.mjs')
  const memNotes = await import('../kybernos-memory/routing-notes.mjs')
  const { notesDesLecons, lecteurNotes, empreinte } = await import('./memoire.mjs')
  check('the categories and requirements are the same on both sides (kybernos-memory freezes, kybernos-auto applies)', CATS_ROUTE.join() === memNotes.PRIVATE_CATEGORIES.join() && REQUIRES.join() === memNotes.REQUIRES.join())
  check('...and so is the fingerprint of a note', empreinte('  Les données  de MES patients ') === memNotes.empreinte('les donnees de mes patients'))
  const SANTE = [{ id: 'k:sante', rule: { when: ['health'], require: ['local_or_zdr'] } }]
  check('a message with health words falls under a health rule; one without does not', reglesApplicables('Résume le dossier de ma patiente Mme Durand', SANTE).zdr === true && reglesApplicables('Écris un poème sur la mer', SANTE) === null)
  check('...a rule about payslips does not cover health data', reglesApplicables('ordonnance de Mme Durand', [{ id: 'p', rule: { when: ['payslip'], require: ['local'] } }]) === null)
  check('...an IBAN is bank data, a social security number social data, words of the private list the list', categoriesPrivees('FR76 3000 6000 0112 3456 7890 189').indexOf('bank') >= 0 && categoriesPrivees('1 85 05 78 006 084 36').indexOf('social') >= 0 && categoriesPrivees('le dossier Martin', ['martin']).indexOf('list') >= 0)
  check('a stored rule that does not read is the strictest one, « to check »', JSON.stringify(regleSure({ when: 'everything', require: ['cloud'] })) === JSON.stringify({ when: 'any', require: ['local_or_zdr'], check: true }) && regleSure(null).check === true)

  // Hardening only: whatever the rule, the models left are a subset of the ones without it.
  const sigS = { field: 'medical', level: 'normal', style: 'agent', sensible: false }
  const POOLM = POOL.concat([M('scaleway/eu', 2, { medical: 80, generic: 80 }, { europe: true }), M('kybernos/med', 4, { medical: 92, generic: 90 })])
  const POOLX = POOLM.map((m) => (m.scores.medical === undefined ? { ...m, scores: { ...m.scores, medical: m.scores.generic } } : m))
  const sans = decider(sigS, POOLX, {})
  const cles = (r) => r.list.map((x) => x.m.cle).sort().join()
  for (const req of [['local'], ['zdr'], ['local_or_zdr'], ['eu'], ['zdr', 'eu']]) {
    const mem = reglesApplicables('ordonnance pour un patient', [{ id: 'n', rule: { when: 'any', require: req } }])
    const avec = decider(sigS, POOLX, { memoire: mem })
    check('a #privacy rule (' + req.join('+') + ') only takes models away, never adds one', avec.list.every((x) => sans.list.some((y) => y.m.cle === x.m.cle)) && avec.list.length < sans.list.length, cles(avec))
  }
  const zdrOn = decider(sigS, POOLX, { zdrTout: true })
  const zdrEu = decider(sigS, POOLX, { zdrTout: true, memoire: reglesApplicables('patient', [{ id: 'n', rule: { when: 'any', require: ['eu'] } }]) })
  check('a rule never loosens a setting already on: « ZDR only » + a Europe rule keeps both', zdrEu.list.every((x) => zdrOn.list.some((y) => y.m.cle === x.m.cle)) && zdrEu.list.every((x) => x.m.local === true || (x.m.zdr === true && x.m.europe === true)), cles(zdrEu))
  check('...turning the page\'s private-data switch off does not turn a memory rule off', decider(sigS, POOLX, { prive: false, memoire: reglesApplicables('patient', SANTE) }).list.every((x) => x.m.local === true || x.m.zdr === true))
  const vide = decider(sigS, POOLX.filter((m) => m.local !== true && m.zdr !== true), { memoire: reglesApplicables('patient', SANTE) })
  check('no model the rule allows: no pick, the reason names the memory', vide.pick === null && vide.raison === 'memoire-aucun', vide.raison)

  // A PII message, through the whole decision: routed to this computer or a ZDR provider, never to a cloud decision model.
  const lecons = [
    { ts: '2026-12-12T10:00:00.000Z', text: 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.', tags: ['privacy'], uses: 0, lastUsed: null },
    { ts: '2026-12-02T10:00:00.000Z', text: 'Pour le code, je préfère Opus qui pilote des workers DeepSeek.', tags: ['routing', 'code'], uses: 0, lastUsed: null }
  ]
  for (const l of lecons) memNotes.figerRegles(l)
  const notes = notesDesLecons('default', lecons)
  check('the frozen rule and recipe are read back from the lessons as stored', notes.regles.length === 1 && notes.regles[0].pending === false && notes.regles[0].rule.when.join() === 'health' && notes.recettes[0].recipe.main.join() === 'opus' && notes.recettes[0].recipe.tasks.join() === 'deepseek', notes)
  const stale = notesDesLecons('default', [{ ...lecons[0], text: lecons[0].text + ' Sauf les noms.' }])
  check('a rule frozen from an older text counts as the strictest rule until it is read again', stale.regles[0].pending === true && stale.regles[0].rule.when === 'any' && stale.regles[0].rule.require.join() === 'local_or_zdr')
  const unread = notesDesLecons('default', [{ ts: 'x', text: 'mes clients', tags: ['privacy'] }, { ts: 'y', text: 'Opus pour tout', tags: ['routing'] }])
  check('a #privacy note never read is the strictest rule; a #routing one never read is not used', unread.regles[0].rule.check === true && unread.recettes[0].recipe === null)
  let decisionsAsked = 0
  const POOLC = POOLX.concat([M('kybernos/claude-opus-5-5', 15, { coding: 97, generic: 96, medical: 90 }), M('kybernos/deepseek-v4-flash', 0.3, { coding: 80, generic: 78, medical: 60 })])
  const wm = routing({ io: { catalogue: async () => POOLC, notesMemoire: () => notes, decideursDecision: () => [{ cle: 'kybernos/jev', id: 'jev' }], demanderDecision: async () => { decisionsAsked += 1; return { answers: [{ name: 'field', choice: 'coding' }] } } } })
  const dp = await wm.chat.decide('Prépare le compte rendu de ma patiente Mme Durand : diagnostic et ordonnance.')
  check('a message with patient data is routed to this computer or a ZDR provider (the rule of the note)', dp.r.pick !== null && (dp.r.pick.m.local === true || dp.r.pick.m.zdr === true) && dp.r.list.every((x) => x.m.local === true || x.m.zdr === true) && dp.r.memoire.join() === notes.regles[0].id, dp.r.pick && dp.r.pick.m.cle)
  check('...it is read on this computer only: no decision model is asked', decisionsAsked === 0 && dp.via === 'memoire')
  check('...the decision keeps which note applied', dp.vue.memoire.join() === notes.regles[0].id && dp.vue.raison === 'memoire')

  // The recipe is passed to the pick, inside the « A » list and every constraint.
  check('the recipe of a field: the chat\'s families, the helpers\' ones, another field none', recetteApplicable('coding', notes.recettes).familles.join() === 'opus' && recetteApplicable('coding', notes.recettes, true).familles.join() === 'deepseek' && recetteApplicable('legal', notes.recettes) === null)
  const dc = await wm.chat.decide('Corrige le bug de paiement dans le code du checkout')
  check('a coding request follows the recipe: Opus leads the chat', dc.r.recette === notes.recettes[0].id && /opus/.test(dc.r.pick.m.cle) && dc.vue.raison === 'recette', dc.r.pick && dc.r.pick.m.cle)
  const da = await wm.chat.decide('Corrige le bug de paiement dans le code du checkout', { aide: true })
  check('...its subagents and team members get DeepSeek', /deepseek/.test(da.r.pick.m.cle) && da.r.recette === notes.recettes[0].id, da.r.pick && da.r.pick.m.cle)
  const dsansOpus = decider({ field: 'coding', level: 'normal', style: 'agent' }, POOLC.filter((m) => !/opus/.test(m.cle)), { recette: recetteApplicable('coding', notes.recettes) })
  check('...a recipe naming no model left (outside « A » or a chip) changes nothing', dsansOpus.recette === null && dsansOpus.pick !== null)
  const dfree = decider({ field: 'coding', level: 'normal', style: 'agent' }, POOLC, { gratuitSeul: true, recette: recetteApplicable('coding', notes.recettes) })
  check('...a recipe never breaks a constraint (« Free » on: no Opus)', dfree.pick === null || !/opus/.test(dfree.pick.m.cle))
  const dpin = decider({ field: 'coding', level: 'normal', style: 'agent' }, POOLC, { epingles: { 'coding/normal': 'kybernos/haiku' }, recette: recetteApplicable('coding', notes.recettes) })
  check('...a pin of the page wins over a recipe', dpin.pick.m.cle === 'kybernos/haiku' && dpin.recette === null)

  // The reader of every team's lessons, read again only when a file changes; the count of a recipe followed by a chat.
  const home = mkdtempSync(join(tmpdir(), 'kar-mem-'))
  mkdirSync(join(home, 'kybers', 'default', 'memory'), { recursive: true })
  const f = join(home, 'kybers', 'default', 'memory', 'lessons.jsonl')
  writeFileSync(f, lecons.map((l) => JSON.stringify(l)).join('\n') + '\n{broken\n')
  const lire = lecteurNotes(join(home, 'kybers'))
  const v1 = lire()
  check('the reader finds the rule and the recipe, a broken line skipped', v1.regles.length === 1 && v1.recettes.length === 1 && lire() === v1)
  writeFileSync(f, JSON.stringify(lecons[1]) + '\n')
  check('...and reads again when the file changes', lire().regles.length === 0)
  const counts = {}
  const wc = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => POOLC, notesMemoire: () => notes, recetteUtilisee: (id) => { counts[id] = (counts[id] || 0) + 1 } } })
  const ag = fakeAgent('rc1', DEFAULT)
  await wc.chat.onPreStep({ agent: ag, step: 1, modelSelection: DEFAULT, messages: [msg('Corrige le bug de paiement dans le code du checkout')] }, async () => 'next')
  check('a chat routed by a recipe counts one use of it', counts[notes.recettes[0].id] === 1 && wc.decisions.rc1 && wc.decisions.rc1.recette === notes.recettes[0].id, { counts, d: wc.decisions.rc1 })
  rmSync(home, { recursive: true, force: true })
}

console.log('level 2: the tasks of a chat, subagents and team members (lot 5)')
{
  const { notesDesLecons } = await import('./memoire.mjs')
  const memNotes = await import('../kybernos-memory/routing-notes.mjs')
  const MANUEL = { provider: 'kybernos', model: 'sonnet' }
  // A parent chat (its agent, as DSH keeps it) and a child it starts on its own model, or on a model it names.
  const tache = (id, parentId, parentSel, childSel, opts = {}) => {
    const a = fakeAgent(id, childSel)
    a.session.header = { origin: 'subagent', parentSession: parentId, delegationDepth: 1 }
    a.session.ownEvents = () => []
    const parent = { model: { current: () => parentSel }, session: { ownEvents: () => (opts.nom ? [{ type: 'subagent/catalog', data: { childId: id, name: opts.nom } }] : []) } }
    a.ctx = { agents: { get: (pid) => (pid === parentId ? parent : undefined) } }
    return a
  }
  const pas = async (w, a, sel, texte) => w.chat.onPreStep({ agent: a, step: 1, messages: [msg(texte)], modelSelection: sel }, async () => 'next')
  const CODE = 'Fix the bug in the checkout code and run the tests'
  check('the setting: « same » unless « auto » is written', lireReglagesRoutage({}).taches === 'same' && lireReglagesRoutage({ routingTasks: 'auto' }).taches === 'auto' && lireReglagesRoutage({ routingTasks: 'x' }).taches === 'same')

  // A chat on a model picked by hand, « Tasks: same as main chat » (the default): the rule of 2026-12-09, a subagent keeps the model.
  const w1 = routing({ reg: { routingDecider: 'rules' } })
  w1.decisions.chat = { routed: false, cause: 'chosen' }
  const s1 = tache('s1', 'chat', MANUEL, MANUEL)
  check('« Same as main chat »: a subagent runs on the chat\'s model', await pas(w1, s1, MANUEL, CODE) === 'next' && s1.selects.length === 0 && w1.decisions.s1.cause === 'delegation')
  const m1 = tache('m1', 'chat', MANUEL, MANUEL, { nom: 'audit-reviewer' })
  check('...and so does a team member', await pas(w1, m1, MANUEL, CODE) === 'next' && m1.selects.length === 0)

  // « Tasks: Auto Mode »: the same children are routed like a request.
  const w2 = routing({ reg: { routingDecider: 'rules', routingTasks: 'auto' } })
  w2.decisions.chat = { routed: false, cause: 'chosen' }
  const s2 = tache('s2', 'chat', MANUEL, MANUEL)
  const o2 = await pas(w2, s2, MANUEL, CODE)
  check('« Auto Mode »: a subagent of a chat on a model picked by hand is routed by Auto Mode', o2 !== 'next' && s2.selects.length === 1 && w2.decisions.s2.routed === true && w2.decisions.s2.task === true && w2.decisions.s2.sig.field === 'coding', w2.decisions.s2)
  const m2 = tache('m2', 'chat', MANUEL, MANUEL, { nom: 'audit-reviewer' })
  check('...and so is a team member running on the chat\'s model', await pas(w2, m2, MANUEL, CODE) !== 'next' && m2.selects.length === 1 && w2.decisions.m2.task === true)
  const m3 = tache('m3', 'chat', MANUEL, { provider: 'kybernos', model: 'haiku' }, { nom: 'audit-reviewer' })
  check('...a model a team\'s role names (not the chat\'s) is kept', await pas(w2, m3, { provider: 'kybernos', model: 'haiku' }, CODE) === 'next' && m3.selects.length === 0)
  // R23-84: the main chat named another model for its subagent; the pane said « Same as main chat ».
  const HAIKU = { provider: 'kybernos', model: 'haiku' }
  const s3 = tache('s3', 'chat', MANUEL, HAIKU)
  check('...a subagent started on a model of its own keeps it, and the record says so, with both models', await pas(w2, s3, HAIKU, CODE) === 'next' && s3.selects.length === 0 && w2.decisions.s3.cause === 'given' && w2.decisions.s3.from === 'kybernos/haiku' && w2.decisions.s3.tours[0].parentModel === 'kybernos/sonnet', w2.decisions.s3)
  const s4 = tache('s4', 'chat', null, MANUEL)
  s4.ctx = { agents: { get: () => undefined } }
  check('...a parent whose model cannot be read: the child keeps its model', await pas(w2, s4, MANUEL, CODE) === 'next' && s4.selects.length === 0)

  // A chat on Auto Mode: its tasks are always routed, whatever « Tasks » says.
  const w3 = routing({ reg: { routingDecider: 'rules' } })
  w3.decisions.chat = { routed: true, pick: 'kybernos/fable' }
  const s5 = tache('s5', 'chat', { provider: 'kybernos', model: 'fable' }, { provider: 'kybernos', model: 'fable' })
  check('a chat on Auto Mode: its subagent is routed even with « Same as main chat »', await pas(w3, s5, { provider: 'kybernos', model: 'fable' }, CODE) !== 'next' && w3.decisions.s5.task === true)
  const m5 = tache('m5', 'chat', { provider: 'kybernos', model: 'fable' }, { provider: 'kybernos', model: 'fable' }, { nom: 'audit-reviewer' })
  check('...and its team member too', await pas(w3, m5, { provider: 'kybernos', model: 'fable' }, CODE) !== 'next' && w3.decisions.m5.task === true)
  check('Auto Mode switched off (« routingAuto »: false): nothing is routed', await pas(routing({ reg: { routingAuto: false, routingTasks: 'auto' } }), tache('s6', 'chat', MANUEL, MANUEL), MANUEL, CODE) === 'next')
  for (const reason of ['changed', 'off', 'missing', 'during', 'child']) {
    const child = tache('guard', 'chat', MANUEL, MANUEL)
    if (reason === 'missing') child.ctx.agents.get = () => undefined
    let reads = 0
    const w = routing({ reg: { routingDecider: 'rules' }, io: { catalogue: async () => {
      reads++
      if (reason === 'during') w.off.push('chat')
      if (reason === 'child') child.sel = HAIKU
      return POOL
    } } })
    w.decisions.chat = { routed: true, pick: reason === 'changed' ? 'kybernos/fable' : 'kybernos/sonnet' }
    if (reason === 'off') w.off.push('chat')
    const out = await pas(w, child, MANUEL, CODE)
    check('stale delegation: ' + reason, out === 'next' && !child.selects.length && !child.sent.length && !w.decisions.guard?.routed && (['during', 'child'].includes(reason) ? reads > 0 : reads === 0))
  }

  // A #privacy rule holds for the tasks; the helpers' side of a #routing recipe goes to them.
  const lecons = [{ ts: 'a', text: 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.', tags: ['privacy'] }, { ts: 'b', text: 'Pour le code, je préfère Opus qui pilote des workers DeepSeek.', tags: ['routing'] }]
  for (const l of lecons) memNotes.figerRegles(l)
  const notes = notesDesLecons('default', lecons)
  const POOLT = POOL.concat([M('kybernos/claude-opus-5-5', 15, { coding: 97, generic: 96, medical: 90 }), M('kybernos/deepseek-v4-flash', 0.3, { coding: 80, generic: 78, medical: 60 })])
  const w4 = routing({ reg: { routingDecider: 'rules', routingTasks: 'auto' }, io: { catalogue: async () => POOLT, notesMemoire: () => notes } })
  w4.decisions.chat = { routed: false, cause: 'chosen' }
  const s7 = tache('s7', 'chat', MANUEL, MANUEL)
  await pas(w4, s7, MANUEL, 'Résume le dossier de ma patiente Mme Durand : diagnostic et ordonnance.')
  const p7 = POOLT.find((m) => m.cle === w4.decisions.s7.pick)
  check('a task with patient data follows the #privacy rule: this computer or a ZDR provider', p7 !== undefined && (p7.local === true || p7.zdr === true) && w4.decisions.s7.memoire.join() === notes.regles[0].id, w4.decisions.s7)
  const s8 = tache('s8', 'chat', MANUEL, MANUEL)
  await pas(w4, s8, MANUEL, CODE)
  check('a coding task gets the helpers\' side of the recipe (DeepSeek)', /deepseek/.test(w4.decisions.s8.pick) && w4.decisions.s8.recette === notes.recettes[0].id, w4.decisions.s8)
}

console.log('a #privacy rule holds everywhere, a model picked by hand included (owner, 2026-12-18)')
{
  const { notesDesLecons } = await import('./memoire.mjs')
  const memNotes = await import('../kybernos-memory/routing-notes.mjs')
  const lecons = [{ ts: 'a', text: 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.', tags: ['privacy'] }]
  for (const l of lecons) memNotes.figerRegles(l)
  const notes = notesDesLecons('default', lecons)
  const lire = async (it) => { const out = []; for await (const c of it) out.push(c); return out }
  let sent = 0
  const next = () => (async function * () { sent += 1; yield { type: 'text-delta', index: 0, text: 'answer' } })()
  const w = routing({ io: { notesMemoire: () => notes, routePrivee: async (p) => p === 'ollama-local' } })
  const um = (t) => ({ role: 'user', content: [{ type: 'text', text: t }] })
  const SYS = { role: 'system', content: [{ type: 'text', text: 'Never print a password or a patient file you were not asked for.' }] }
  const PAT = 'Résume le dossier de ma patiente Mme Durand : diagnostic et ordonnance.'
  const texte = (out) => out.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')
  const o1 = await lire(w.chat.onLlmStream({ sessionId: 'c1', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [SYS, um(PAT)] }, next))
  check('a cloud model picked by hand, a message with patient data: nothing is sent, the chat says why', sent === 0 && /nothing was sent to kybernos\/sonnet/.test(texte(o1)) && /Les données de mes patients/.test(texte(o1)), texte(o1))
  check('...and names models that fit (this computer, ZDR)', /Pick for example (qwen|large)/.test(texte(o1)), texte(o1))
  const o2 = await lire(w.chat.onLlmStream({ sessionId: 'c1', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [SYS, um('Écris un poème sur la mer')] }, next))
  check('the same model, a message without such data: it goes (the system prompt\'s own words do not count)', sent === 1 && texte(o2) === 'answer')
  const o3 = await lire(w.chat.onLlmStream({ sessionId: 'c1', provider: 'mistral', model: 'large', tools: [{ name: 'x' }], messages: [SYS, um(PAT)] }, next))
  check('a model that meets the rule (ZDR), picked by hand: it goes', sent === 2 && texte(o3) === 'answer')
  await lire(w.chat.onLlmStream({ sessionId: 'c1', provider: 'ollama-local', model: 'qwen', tools: [{ name: 'x' }], messages: [um(PAT)] }, next))
  check('...and so does a model of this computer', sent === 3)
  const o4 = await lire(w.chat.onLlmStream({ sessionId: 't1', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [um('Earlier: ' + PAT), { role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, um('continue')] }, next))
  check('a task (a subagent, a team member) or a later turn: the data anywhere in the person\'s messages holds the call', sent === 3 && /nothing was sent/.test(texte(o4)))
  let threw = false
  try { await lire(w.chat.onLlmStream({ provider: 'kybernos', model: 'sonnet', messages: [um(PAT)] }, next)) } catch (e) { threw = /#privacy rule/.test(e.message) }
  check('a side call (a title, a summary) with that data fails instead of going out', threw && sent === 3)
  const wn = routing({ io: { notesMemoire: () => ({ regles: [], recettes: [] }) } })
  await lire(wn.chat.onLlmStream({ sessionId: 'c2', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [um(PAT)] }, next))
  check('no #privacy note: « Private data » holds it all the same (owner, 2026-12-19)', sent === 3)
  const wo = routing({ reg: { routingPrivate: false }, io: { notesMemoire: () => ({ regles: [], recettes: [] }) } })
  await lire(wo.chat.onLlmStream({ sessionId: 'c3', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [um(PAT)] }, next))
  check('...and the switch off, with no note, lets it go', sent === 4)
}

console.log('« Why this model » and the demo (lot 6): what a chat records')
{
  const { SCENARIOS, listeScenarios } = await import('./demo.mjs')
  const { TOURS_MAX } = await import('./chat.mjs')
  // Each decision goes to the chat's turns, with the filters it was taken under.
  const w = routing({ reg: { routingDecider: 'rules', routingFreeOnly: true } })
  const a = fakeAgent('t1', DEFAULT)
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Fix the bug in the checkout code and run the tests')], modelSelection: DEFAULT }, async () => 'next')
  const r = w.decisions.t1
  check('a routed chat records its turn: the pick, what was read, why, the filters, how many models were weighed', r.routed === true && Array.isArray(r.tours) && r.tours.length === 1 && r.tours[0].pick === r.pick && r.tours[0].sig.field === 'coding' && r.tours[0].filtres.free === true && Number.isFinite(r.tours[0].candidats) && r.tours[0].candidats > 0, r)
  const wc = routing({ reg: { routingDecider: 'rules' } })
  const c = fakeAgent('t2', { provider: 'kybernos', model: 'sonnet' })
  await wc.chat.onPreStep({ agent: c, step: 1, messages: [msg('hello')], modelSelection: { provider: 'kybernos', model: 'sonnet' } }, async () => 'next')
  check('a model picked by hand is a turn too (« chosen »)', wc.decisions.t2.tours.length === 1 && wc.decisions.t2.tours[0].routed === false && wc.decisions.t2.tours[0].cause === 'chosen')

  // A message a #privacy note holds is counted on its chat, with the note.
  const { notesDesLecons } = await import('./memoire.mjs')
  const memNotes = await import('../kybernos-memory/routing-notes.mjs')
  const lecons = [{ ts: 'a', text: 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.', tags: ['privacy'] }]
  for (const l of lecons) memNotes.figerRegles(l)
  const notes = notesDesLecons('default', lecons)
  const wp = routing({ io: { notesMemoire: () => notes } })
  const lire = async (it) => { const out = []; for await (const x of it) out.push(x); return out }
  const um = (t) => ({ role: 'user', content: [{ type: 'text', text: t }] })
  const nx = () => (async function * () { yield { type: 'text-delta', index: 0, text: 'x' } })()
  await lire(wp.chat.onLlmStream({ sessionId: 'p1', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [um('Résume le dossier de ma patiente Mme Durand.')] }, nx))
  await lire(wp.chat.onLlmStream({ sessionId: 'p1', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [um('Résume le dossier de ma patiente Mme Durand.'), um('et son ordonnance')] }, nx))
  // Its side calls (a title, no tools) and the same message held again count nothing (real profile: one message read « 3 blocked »).
  await lire(wp.chat.onLlmStream({ sessionId: 'p1', provider: 'kybernos', model: 'sonnet', messages: [um('Résume le dossier de ma patiente Mme Durand.'), um('et son ordonnance')] }, nx)).catch(() => null)
  await lire(wp.chat.onLlmStream({ sessionId: 'p1', provider: 'kybernos', model: 'sonnet', tools: [{ name: 'x' }], messages: [um('Résume le dossier de ma patiente Mme Durand.'), um('et son ordonnance')] }, nx))
  // Real profile, 2026-12-18: a name, a birth date and a diagnosis with no « patient » word went to a cloud model.
  const { categoriesPrivees } = await import('./routing.mjs')
  check('a birth date and a diagnosis read as private data (identity, health)', (() => { const c = categoriesPrivees('Mme Test, née le 01/01/1970, diabète : résume son dossier.'); return c.indexOf('health') >= 0 && c.indexOf('identity') >= 0 })())
  check('...« traitement de texte », a date alone or « dossier » alone do not', categoriesPrivees('Le traitement de texte du dossier du 01/01/1970').length === 0)
  check('the chat counts the messages a #privacy note held, once each, and names the note and the model', wp.decisions.p1.prive.held === 2 && wp.decisions.p1.prive.notes.join() === notes.regles[0].id && wp.decisions.p1.prive.to === 'kybernos/sonnet', wp.decisions.p1)
  check('...a hold is no decision: no turn is added', wp.decisions.p1.tours === undefined)

  // The cap on turns: a chat that already holds TOURS_MAX turns keeps the last ones.
  const wt = routing({ reg: { routingDecider: 'rules' } })
  wt.decisions.tc = { demo: { scenario: 'dev-then-question', lang: 'en', step: 0 }, tours: Array.from({ length: TOURS_MAX }, (_, i) => ({ at: i, pick: 'old/' + i })) }
  const lire0 = async (it) => { for await (const x of it) void x }
  await lire0(wt.chat.onLlmStream({ sessionId: 'tc', tools: [{ name: 'x' }], messages: [um('Redo the session panel: the Subagents and Teams sections.')] }, nx))
  check('the turns are capped: the oldest goes', wt.decisions.tc.tours.length === TOURS_MAX && wt.decisions.tc.tours[0].pick === 'old/1' && wt.decisions.tc.tours[TOURS_MAX - 1].pick === 'demo/strong-coder')

  // The demo: armed, played by the next new chat whose first message is its first question, with no model call.
  check('three recorded scenarios, each in both languages', SCENARIOS.length === 3 && listeScenarios('fr').every((x) => x.title !== '' && x.first !== '') && listeScenarios('en')[0].first.indexOf('Redo') === 0)
  const wd = routing({ reg: { routingDecider: 'rules' } })
  check('an unknown scenario is refused', wd.chat.armerDemo('nope', 'en') === null)
  const arm = wd.chat.armerDemo('dev-then-question', 'en')
  check('arming gives the questions to type', arm.steps === 3 && arm.first === SCENARIOS[0].turns[0].q.en && arm.questions.length === 3)
  const other = fakeAgent('o1', DEFAULT)
  await wd.chat.onPreStep({ agent: other, step: 1, messages: [msg('something else')], modelSelection: DEFAULT }, async () => 'next')
  check('another new chat is not the demo', !(wd.decisions.o1 && wd.decisions.o1.demo))
  const da = fakeAgent('d1', DEFAULT)
  const pre = await wd.chat.onPreStep({ agent: da, step: 1, messages: [msg(arm.first)], modelSelection: DEFAULT }, async () => 'next')
  check('the chat whose first message is the first question plays the demo, and is never routed', pre === 'next' && da.selects.length === 0 && wd.decisions.d1.demo.scenario === 'dev-then-question' && wd.decisions.d1.routed === undefined)
  // Confirm in the picker notes the still empty chat (« take Auto Mode back »): it is a new chat all the same. The demo used to go to a real, billed model (2026-12-23).
  const wConf = routing({ reg: { routingDecider: 'rules' } })
  const armC = wConf.chat.armerDemo('dev-then-question', 'en')
  wConf.chat.reprendre('dc')
  const dc = fakeAgent('dc', DEFAULT)
  await wConf.chat.onPreStep({ agent: dc, step: 1, messages: [msg(armC.first)], modelSelection: DEFAULT }, async () => 'next')
  check('a new chat where Auto Mode was just confirmed plays the demo too, never routed', dc.selects.length === 0 && !!wConf.decisions.dc.demo && wConf.decisions.dc.routed === undefined && wConf.decisions.dc.adopter === undefined)
  let calls = 0
  const real = () => (async function * () { calls += 1; yield { type: 'text-delta', index: 0, text: 'real' } })()
  const t1 = await lire(wd.chat.onLlmStream({ sessionId: 'd1', provider: 'kybernos', model: 'default-model', tools: [{ name: 'x' }], messages: [um(arm.first)] }, real))
  const txt = (o) => o.filter((x) => x.type === 'text-delta').map((x) => x.text).join('')
  check('turn 1: the recorded answer, no model called', calls === 0 && txt(t1) === SCENARIOS[0].turns[0].a.en, txt(t1))
  check('...its decision is a turn of the chat, marked demo', wd.decisions.d1.tours.length === 1 && wd.decisions.d1.tours[0].pick === 'demo/strong-coder' && wd.decisions.d1.tours[0].via === 'demo' && wd.decisions.d1.demo.step === 1)
  check('...with the recorded usage', t1.find((x) => x.type === 'usage').usage.inputTokens === SCENARIOS[0].turns[0].usage.in)
  const q = SCENARIOS[0].turns.map((x) => um(x.q.en))
  await lire(wd.chat.onLlmStream({ sessionId: 'd1', tools: [{ name: 'x' }], messages: q.slice(0, 2) }, real))
  await lire(wd.chat.onLlmStream({ sessionId: 'd1', tools: [{ name: 'x' }], messages: q }, real))
  const tours = wd.decisions.d1.tours
  check('turns 2 and 3: a small model for the simple question, then back to model 1 for its warm cache', tours.length === 3 && tours[1].pick === 'demo/small-fast' && tours[2].pick === 'demo/strong-coder' && tours[2].retour.model === 'demo/strong-coder' && tours[2].raison === 'cache')
  const fin = await lire(wd.chat.onLlmStream({ sessionId: 'd1', tools: [{ name: 'x' }], messages: q.concat([um('more')]) }, real))
  check('a fourth question: the demo says it is over, still no model call', calls === 0 && /demo is over/.test(txt(fin)))
  const titre = await lire(wd.chat.onLlmStream({ sessionId: 'd1', messages: [um(arm.first)] }, real))
  check('a side call (the title): « Demo · … », no model call', calls === 0 && txt(titre).indexOf('Demo · ') === 0)
  const wd2 = routing({ reg: { routingDecider: 'rules' } })
  const a2 = wd2.chat.armerDemo('patient-privacy', 'fr')
  const pa = fakeAgent('d2', DEFAULT)
  await wd2.chat.onPreStep({ agent: pa, step: 1, messages: [msg(a2.first)], modelSelection: DEFAULT }, async () => 'next')
  await lire(wd2.chat.onLlmStream({ sessionId: 'd2', tools: [{ name: 'x' }], messages: [um(a2.first)] }, real))
  check('the patient scenario: a #privacy note applied, in French', wd2.decisions.d2.tours[0].memoire.join() === 'demo' && wd2.decisions.d2.demo.notes[0].tag === '#privacy' && /patients/.test(wd2.decisions.d2.demo.notes[0].text))
  const wd3 = routing({ reg: { routingDecider: 'rules' } })
  const a3 = wd3.chat.armerDemo('recipe-team', 'en')
  await wd3.chat.onPreStep({ agent: fakeAgent('d3', DEFAULT), step: 1, messages: [msg(a3.first)], modelSelection: DEFAULT }, async () => 'next')
  await lire(wd3.chat.onLlmStream({ sessionId: 'd3', tools: [{ name: 'x' }], messages: [um(a3.first)] }, real))
  check('the team scenario: a #routing recipe and the members with their models', wd3.decisions.d3.tours[0].recette === 'demo' && wd3.decisions.d3.tours[0].membres.length === 3)
  let horloge = 1000
  const wd4 = routing({ reg: { routingDecider: 'rules' }, io: { now: () => horloge } })
  const a4 = wd4.chat.armerDemo('dev-then-question', 'en')
  horloge += 5 * 60 * 1000 + 1
  await wd4.chat.onPreStep({ agent: fakeAgent('d4', DEFAULT), step: 1, messages: [msg(a4.first)], modelSelection: DEFAULT }, async () => 'next')
  check('an arming older than five minutes plays nothing', !(wd4.decisions.d4 && wd4.decisions.d4.demo))
  horloge = 1000
  wd4.chat.armerDemo('dev-then-question', 'en')
  await wd4.chat.onPreStep({ agent: fakeAgent('d5', DEFAULT), step: 1, messages: [msg(a4.first)], modelSelection: DEFAULT }, async () => 'next')
  await wd4.chat.onPreStep({ agent: fakeAgent('d6', DEFAULT), step: 1, messages: [msg(a4.first)], modelSelection: DEFAULT }, async () => 'next')
  check('...and one arming plays one chat only', wd4.decisions.d5.demo !== undefined && !(wd4.decisions.d6 && wd4.decisions.d6.demo))
}

console.log('Auto Mode reads every message again (owner, 2026-12-19): up when harder, kept while warm, #privacy first')
{
  const RULE = { id: 'patients', text: 'Patient files', rule: { when: 'any', require: ['local_or_zdr'] } }
  const DUR = 'Analyse le bilan 2025 de ma société : ratio de liquidité et BFR'
  /** A chat played message by message: `dit` sends one, lets the switch send it again, and answers it with a usage on the model it is on. */
  const chat = (id, { reg = {}, io = {}, off = [], sel = DEFAULT, efforts = [], parDefaut, cache = true } = {}) => {
    const t = { now: 1_000_000 }
    // A provider that keeps a cache reads the chat from it as soon as the same model answers again.
    let dernier = null
    const w = routing({ reg: { routingDecider: 'rules', ...reg }, off, llm: { resolveModelInfo: async () => ({ reasoning: { efforts: efforts.map((e) => ({ id: e })), defaultEffort: parDefaut } }) }, io: { now: () => t.now, ...io } })
    const a = fakeAgent(id, sel)
    let n = 0
    const dit = async (texte, { source, repond = true } = {}) => {
      const avant = { m: a.sel.provider + '/' + a.sel.model, e: a.sel.reasoningEffort }
      const m = { id: 'u' + (n += 1), role: 'user', content: [{ type: 'text', text: texte }], ...(source ? { source } : {}) }
      const envois = a.sent.length
      let out = await w.chat.onPreStep({ agent: a, step: 1, messages: [m], modelSelection: a.sel }, async () => 'next')
      await new Promise((resolve) => setTimeout(resolve, 2))
      const renvoye = a.sent.length > envois
      if (renvoye) out = await w.chat.onPreStep({ agent: a, step: 1, messages: a.sent.slice(envois).map((x) => x.m), modelSelection: a.sel }, async () => 'next')
      const ici = a.sel.provider + '/' + a.sel.model
      if (repond) w.chat.onStream({ agent: a, frame: { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 5000, cacheReadTokens: cache && dernier === ici ? 4000 : 0, outputTokens: 10 } } } })
      dernier = ici
      a.session.requestHeader = () => ({ provider: a.sel.provider, model: a.sel.model })
      t.now += 20_000
      const rec = w.decisions[id]
      return { out, model: a.sel.provider + '/' + a.sel.model, effort: a.sel.reasoningEffort, renvoye, change: avant.m !== a.sel.provider + '/' + a.sel.model, suite: rec && rec.suite, rec }
    }
    return { w, a, t, dit }
  }

  {
    const c = chat('r3')
    const q1 = await c.dit('Quelle heure est-il à Tokyo ?')
    const q2 = await c.dit(DUR)
    check('an easy question, then a hard one: the chat moves up, and says why', q2.change && q2.out === 'next' && q2.suite === 'harder' && c.w.decisions.r3.sig.level === 'expert' && q2.model !== q1.model, q2)
    const q3 = await c.dit('merci')
    const q4 = await c.dit('Quelle est la capitale de l’Espagne ?')
    const q5 = await c.dit('Analyse le bilan 2024 aussi : ratio de marge et BFR')
    check('easy questions in between keep the strong model while its cache is warm, and the hard one finds it again', [q3, q4, q5].every((q) => q.model === q2.model && !q.renvoye && q.suite === 'warm') && c.a.selects.length === 2, [q3.suite, q4.suite, q5.suite, c.a.selects])
    const r = c.w.decisions.r3
    check('each question has its own turn, with its own reading and reason', r.questions.length === 5 && new Set(r.questions.map((q) => q.tour)).size === 5 && r.tours.map((x) => x.suite).join() === ',harder,warm,warm,warm' && r.tours[2].sig.level === 'draft' && r.tours[1].sig.field === 'finance', r.tours.map((x) => x.suite))
    await c.dit('merci')
    check('the same short message sent twice is two questions', c.w.decisions.r3.questions.length === 6)
    c.t.now += 6 * 60_000
    const q7 = await c.dit('Quelle heure est-il à Tokyo ?')
    check('the cache gone, an easy question goes back to the model that suits it', q7.model === q1.model && q7.suite === 'cold', q7.suite)
  }
  {
    const c = chat('r3n', { cache: false })
    const q1 = await c.dit('Quelle heure est-il à Tokyo ?')
    const q2 = await c.dit(DUR)
    const q3 = await c.dit('merci')
    const q4 = await c.dit('Quelle est la capitale de l’Espagne ?')
    check('a provider that serves no cache: seen at the second answer, the next easy question leaves the dear model', q3.model === q2.model && q4.model === q1.model && q4.suite === 'uncached', [q3.suite, q4.suite])
    const q5 = await c.dit(DUR)
    check('...and a hard one comes back up', q5.model === q2.model && q5.suite === 'harder', q5.suite)
    const q = (model, at, input, cached) => ({ model, at, fin: at + 1000, input, cached })
    check('sansCache: one answer says nothing, the latest pair decides, a short or late one does not count', !sansCache({}, 'a/x') && !sansCache({ c: { questions: [q('a/x', 0, 9000, 0)] } }, 'a/x') &&
      sansCache({ c: { questions: [q('a/x', 0, 9000, 0), q('a/x', 5000, 9000, 0)] } }, 'a/x') && !sansCache({ c: { questions: [q('a/x', 0, 9000, 0), q('a/x', 5000, 9000, 0)] }, d: { questions: [q('a/x', 10000, 9000, 0), q('a/x', 20000, 9000, 8000)] } }, 'a/x') &&
      !sansCache({ c: { questions: [q('a/x', 0, 900, 0), q('a/x', 5000, 900, 0)] } }, 'a/x') && !sansCache({ c: { questions: [q('a/x', 0, 9000, 0), q('a/x', 400_000, 9000, 0)] } }, 'a/x') && !sansCache(null, 'a/x'))
  }
  {
    const c = chat('r4', { io: { notesMemoire: () => ({ regles: [RULE], recettes: [] }), catalogue: async () => POOL.filter((m) => m.local !== true).map((m) => ({ ...m, scores: { ...m.scores, medical: m.scores.generic } })) } })
    const q1 = await c.dit('Quelle heure est-il à Tokyo ?')
    const q2 = await c.dit('Résume ce dossier de patient : Marie Exemple, 54 ans')
    check('a message under a #privacy rule moves the chat to a model the rule allows, cache or not', q1.model !== 'mistral/large' && q2.model === 'mistral/large' && q2.suite === 'privacy', q2)
    const q3 = await c.dit('Quelle heure est-il à Tokyo ?')
    c.t.now += 6 * 60_000
    const q4 = await c.dit(DUR)
    check('...and every later message stays on such a model: it reads the covered one too', [q3, q4].every((q) => q.model === 'mistral/large') && q4.rec.priveAvant === true && q4.rec.couvert.join() === 'patients', [q3.model, q4.model])
    const n = chat('r5', { io: { notesMemoire: () => ({ regles: [RULE], recettes: [] }), catalogue: async () => POOL.filter((m) => m.local !== true && m.zdr !== true) } })
    const m1 = await n.dit('Quelle heure est-il à Tokyo ?')
    const m2 = await n.dit('Résume ce dossier de patient : Marie Exemple, 54 ans')
    check('no model the rule allows: nothing is picked, and the chat says so', m2.suite === 'none' && m2.rec.pick === null && m2.rec.raison === 'memoire-aucun' && m2.model === m1.model, m2)
  }
  {
    const c = chat('r6')
    const q1 = await c.dit('Quelle heure est-il à Tokyo ?')
    c.a.sel = { provider: 'kybernos', model: 'picked-by-me' }
    const q2 = await c.dit(DUR)
    const q3 = await c.dit(DUR + ' encore')
    check('...and « Why » has a line for those questions too', q3.rec.questions.length === 3 && q3.rec.tours[q3.rec.tours.length - 1].at === q3.rec.questions[2].tour, q3.rec.questions)
    check('a model picked by hand in the middle of the chat is never replaced', q1.rec.routed === true && q2.model === 'kybernos/picked-by-me' && q3.model === q2.model && q3.rec.cause === 'chosen' && c.a.selects.length === 1, q3)
    c.w.chat.reprendre('r6')
    const q4 = await c.dit(DUR)
    check('...until Auto Mode is turned on again for the chat', q4.change && q4.rec.routed === true && q4.rec.adopter === undefined, q4)
    const h = chat('r7', { sel: { provider: 'openrouter', model: 'mine' } })
    await h.dit(DUR); await h.dit(DUR)
    check('...nor one picked before the first message', h.a.selects.length === 0)
    const o = chat('r8', { off: ['r8'] })
    await o.dit(DUR)
    check('Auto Mode off for the chat: nothing is read', o.a.selects.length === 0 && o.w.decisions.r8 === undefined)
    const off = []
    const p = chat('r8b', { off })
    const p1 = await p.dit('Quelle heure est-il à Tokyo ?')
    off.push('r8b')
    p.a.sel = { provider: 'kybernos', model: 'picked-by-me' }
    const p2 = await p.dit(DUR)
    check('...turned off in the middle: the question answered by hand is its own, the one before keeps its model and its cost', p2.rec.questions.length === 2 && p2.rec.questions[0].model === p1.model && p2.rec.questions[0].input === 5000 && p2.rec.questions[1].model === 'kybernos/picked-by-me' && p2.rec.cause === 'chosen', p2.rec.questions)
  }
  {
    const c = chat('r9', { efforts: ['off', 'low', 'high'], reg: { routingPrimary: '' } })
    const q1 = await c.dit('Hello')
    const q2 = await c.dit(DUR)
    const q3 = await c.dit('merci')
    check('thinking goes with the request: off for a greeting, on for expert work, not lowered for an easy question', q1.effort === 'off' && q2.effort === 'high' && q3.effort === 'high' && !q3.renvoye, [q1.effort, q2.effort, q3.effort])
    const d = chat('r10', { efforts: ['off', 'low', 'high'], io: { catalogue: async () => POOL.filter((m) => m.cle === 'kybernos/fable') } })
    const e1 = await d.dit('Hello')
    const e2 = await d.dit(DUR)
    check('the same model, more thinking: only the effort changes, and the reason says it', e1.effort === 'off' && e2.effort === 'high' && !e2.change && e2.renvoye && e2.suite === 'effort', e2)
    d.a.sel = { ...d.a.sel, reasoningEffort: 'low' }
    const e3 = await d.dit('merci')
    const e4 = await d.dit(DUR)
    const f = chat('r10b', { efforts: ['off', 'high'], parDefaut: 'off', io: { catalogue: async () => POOL.filter((m) => m.cle === 'kybernos/fable') } })
    await f.dit('Hello')
    const f2 = await f.dit('Corrige ce bug dans mon projet')
    check('...a model whose default is the level it is on: nothing is sent again, and no « more thinking » is claimed', f2.effort === 'off' && !f2.renvoye && f2.suite === 'warm', f2.suite)
    check('an effort set by hand stays', e3.effort === 'low' && e4.effort === 'low' && !e4.renvoye, [e3.effort, e4.effort])
  }
  {
    const c = chat('r11')
    await c.dit('Quelle heure est-il à Tokyo ?')
    const n = c.w.decisions.r11.questions.length
    const j = await c.dit('The background job ended. ' + DUR, { source: { kind: 'tool', form: 'notice' } })
    check('a job\'s notice is no request: not read, not counted', !j.renvoye && c.w.decisions.r11.questions.length === n)
    const im = await c.dit('Brouillon de logo pour une boulangerie')
    check('a picture is made from the chat\'s own model', !im.change && im.suite === 'media' && im.rec.routed === true, im)
    const ap = await c.dit(DUR)
    check('...and the next message is read as usual', ap.change && ap.suite === 'harder', ap)
  }
  {
    const c = chat('r12')
    const suite = []
    c.a.inbox = { nextTurn: [{ id: 'later', role: 'user', content: [{ type: 'text', text: 'two' }] }], remove (id) { const k = this.nextTurn.findIndex((m) => m.id === id); if (k < 0) return false; this.nextTurn.splice(k, 1); return true } }
    await c.w.chat.onPreStep({ agent: c.a, step: 1, messages: [msg(DUR)], modelSelection: c.a.sel }, async () => 'next')
    await new Promise((resolve) => setTimeout(resolve, 2))
    for (const s of c.a.sent) suite.push(s.m.content[0].text)
    check('a message written during the switch comes after the one being switched', suite.join('|') === DUR + '|two' && c.a.sent[1].quiet === true && c.a.sent[0].quiet === false, c.a.sent)
  }
}

console.log('« Why this model » like the mock-up (2026-12-18): the map of each decision, each question and what it cost')
{
  const cartes = []
  const w = routing({ reg: { routingDecider: 'rules' }, io: { ecrireCarte: (id, at, c) => cartes.push({ id, at, c }) } })
  const a = fakeAgent('w1', DEFAULT)
  await w.chat.onPreStep({ agent: a, step: 1, messages: [msg('Corrige ce bug dans mon projet')], modelSelection: DEFAULT }, async () => 'next')
  const r = w.decisions.w1
  check('the decision keeps its map, under the time of its turn', cartes.length === 1 && cartes[0].id === 'w1' && cartes[0].at === r.tours[r.tours.length - 1].at && cartes[0].c.pick === r.pick && cartes[0].c.bar === r.bar, cartes)
  check('...with the pick, its chain and the models above the bar', cartes[0].c.list.some((x) => x.cle === r.pick) && r.chain.every((c) => cartes[0].c.list.some((x) => x.cle === c)) && cartes[0].c.list.every((x) => typeof x.score === 'number'))
  check('the first message is Q1, its words kept', Array.isArray(r.questions) && r.questions.length === 1 && r.questions[0].texte === 'Corrige ce bug dans mon projet' && r.questions[0].input === 0)
  // The switch to the routed model sends the same message again: still Q1.
  await new Promise((resolve) => setTimeout(resolve, 5))
  await w.chat.onPreStep({ agent: a, step: 1, messages: [a.sent[0].m], modelSelection: a.sel }, async () => 'next')
  check('...the same message sent again by the switch is not a new question', w.decisions.w1.questions.length === 1)
  w.chat.onStream({ agent: a, frame: { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 60000, cacheReadTokens: 0, outputTokens: 300 } } } })
  w.chat.onStream({ agent: a, frame: { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 61000, cacheReadTokens: 59000, outputTokens: 200 } } } })
  const q1 = w.decisions.w1.questions[0]
  check('the provider\'s usage adds up on the question, with the model that answered', q1.input === 121000 && q1.cached === 59000 && q1.output === 500 && q1.model === r.pick, q1)
  const m2 = { id: 'm2', role: 'user', content: [{ type: 'text', text: 'c’est quoi un GPS ?' }] }
  await w.chat.onPreStep({ agent: a, step: 1, messages: [m2], modelSelection: a.sel }, async () => 'next')
  check('the next message is Q2', w.decisions.w1.questions.length === 2 && w.decisions.w1.questions[1].texte === 'c’est quoi un GPS ?')
  const m3 = { id: 'm3', role: 'user', content: [{ type: 'text', text: 'Vérifie cette carte d’identité de Jean Dupont' }] }
  await w.chat.onPreStep({ agent: a, step: 1, messages: [m3], modelSelection: a.sel }, async () => 'next')
  check('...a question with private data keeps no words', w.decisions.w1.questions.length === 3 && w.decisions.w1.questions[2].texte === null)
  const vue = { list: Array.from({ length: 400 }, (_, i) => ({ cle: 'p/m' + i, nom: 'M' + i, score: 100 - i / 5, prix: (i % 37) + 0.1, auDessus: i < 30 })), bar: 94, n: 30, field: 'generic' }
  const c = carteDe(vue, 'p/m200', ['p/m200', 'p/m5'])
  check('a map of 400 models keeps ' + CARTE_MAX + ': the pick and its chain first, the models above the bar, a sample of the rest', c.list.length === CARTE_MAX && c.list[0].cle === 'p/m200' && c.list[1].cle === 'p/m5' && c.list.filter((x) => x.auDessus).length === 30 && c.weighed === 400)
  const dir = mkdtempSync(join(tmpdir(), 'kar-maps-'))
  for (let k = 0; k < 35; k++) ecrireCarte(dir, 'session-a', 1000 + k, { bar: k, list: [] })
  const lus = lireCartes(dir, 'session-a')
  check('a chat keeps the maps of its last 30 turns', Object.keys(lus).length === 30 && lus['1034'].bar === 34 && lus['1004'] === undefined)
  check('...an id cannot reach outside the folder', (() => { ecrireCarte(dir, '../../evil', 1, { bar: 1, list: [] }); return Object.keys(lireCartes(dir, '../../evil')).length === 1 })() && readFileSync(join(dir, '.._.._evil.json'), 'utf8').length > 0)
  check('...and the folder keeps the most recent chats only', CARTES_FICHIERS_MAX === 300)
  rmSync(dir, { recursive: true, force: true })
}

console.log('the A badge on « every model »: models left out, the scope kept (owner, 2026-12-18)')
{
  const dir = mkdtempSync(join(tmpdir(), 'kar-excl-'))
  const f = join(dir, 'settings.json')
  writeFileSync(f, JSON.stringify({ autoScope: 'all', autoExclude: ['r/b'] }))
  const reg = lireReglagesAuto(f)
  const univ = { lire: async () => [{ route: 'r', id: 'a', connecte: true }, { route: 'r', id: 'b', connecte: true }, { route: 'r', id: 'c', connecte: true }], cache: () => null }
  const l = await listeEffective(reg, univ)
  check('a left-out model is not in the list Auto routes among', Array.isArray(l) && l.indexOf('r/b') < 0 && l.indexOf('r/a') >= 0 && l.indexOf('r/c') >= 0, l)
  writeFileSync(f, JSON.stringify({ autoScope: 'custom', autoWhitelist: ['r/b'], autoExclude: ['r/b'] }))
  check('...a typed list ignores it', (await listeEffective(lireReglagesAuto(f), univ)).join() === 'r/b')
  writeFileSync(f, JSON.stringify({ autoScope: 'all', autoExclude: 'r/b' }))
  check('...a broken value is no exclusion', lireReglagesAuto(f).exclus.length === 0)
  rmSync(dir, { recursive: true, force: true })
}

console.log('\n' + passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
