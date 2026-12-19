// Private data with no #privacy note (owner, 2026-12-19): what the default rules see, what they leave alone, and where a held message may go.
//   node packages/kybernos-auto/test-private-data.mjs
// Every person, number and address is invented. Never a real model call.
import { detecterPrivees } from './detection-privee.mjs'
import { categoriesPrivees } from './routing.mjs'
import { createChatRouting } from './chat.mjs'

let failed = 0
let passed = 0
const check = (name, ok, detail) => { if (ok) passed += 1; else failed += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 300))) }

const VU = [
  ['health', 'Résume : Marie Exemple, née le 12/03/1971, diabétique sous metformine.'], ['identity', 'Résume : Marie Exemple, née le 12/03/1971.'],
  ['health', 'Marie Exemple a un cancer du sein, écris une lettre à son médecin'], ['health', 'J’ai le VIH, quels droits au travail ?'],
  ['health', 'I have type 2 diabetes, plan my meals'], ['health', 'Mon père a fait un AVC la semaine dernière'], ['health', 'Samir B., 45 ans, dépression sévère, rédige une note de suivi'],
  ['health', 'Write a letter to my employee Anna Smith about her sick leave'], ['contact', 'Marie Exemple habite 3 rue des Lilas à Lyon'], ['contact', 'Appelle le 06 12 34 56 78 demain'],
  ['contact', 'call me at (555) 123-4567'], ['contact', 'Ship it to 42 Maple Street, Springfield'], ['contact', 'Livraison 4 place du Marché 69001 Lyon'],
  ['bank', 'Vire sur FR7630006000011234567890189 merci'], ['bank', 'carte 4242 4242 4242 4242 exp 12/27'], ['social', '1 85 05 78 006 084 36'], ['social', 'my SSN is 123-45-6789'],
  ['identity', 'Vérifie cette carte d’identité'], ['payslip', 'voici ma fiche de paie, est-elle juste ?'], ['payslip', 'Le salaire de Paul Martin est de 3200 €, rédige son augmentation'],
  ['password', 'mon mot de passe est Soleil2024!'], ['identity', 'Born on March 12, 1971 in Lyon'], ['tax', 'Voici mon avis d’imposition'], ['health', 'Lis son dossier médical']
]
for (const [c, t] of VU) check('seen (' + c + '): ' + t, detecterPrivees(t).includes(c), detecterPrivees(t))

const ORDINAIRES = ['appelle Paul demain', 'rdv chez le dentiste mardi à 10h', 'Écris une fonction qui vérifie le mot de passe', 'const password: string = req.body.password',
  'Ajoute un champ date de naissance au formulaire', 'Comment soigner l’asthme ?', 'Sois patient, je t’explique', 'Diagnostique ce bug dans mon projet', 'C’est quoi un RIB ?',
  'Quels documents pour renouveler son passeport ?', 'Write an essay on cancer research by the World Health Organization', 'J’ai un exposé sur le cancer demain', 'Napoléon est né le 15 août 1769',
  'commande 1766146800000 livrée', 'version 1.2.3.4 et 192.168.1.10', 'uuid 550e8400-e29b-41d4-a716-446655440000', 'Il y a 1 place de parking libre', 'Écris un mail à Paul Martin pour décaler la réunion',
  'le 5 mai 2026 réunion avec Claire Durand', 'Analyse le bilan 2025 : ratio de liquidité et BFR', 'Crée un modèle de fiche de paie vierge dans Excel', 'Update the employee onboarding page with the sick leave policy',
  'Mon chat est malade', 'Prix : 12 500 000 € pour 3 ans', 'Planifie une campagne pour Octobre Rose sur le cancer du sein', 'pi = 3.14159265358979']
for (const t of ORDINAIRES) check('left alone: ' + t, detecterPrivees(t).length === 0, detecterPrivees(t))
check('a word of the private list counts, whatever its case', detecterPrivees('le dossier dupont', ['Dupont']).join() === 'list')
check('a #privacy note sees at least what the default rules see', VU.every(([c, t]) => categoriesPrivees(t).includes(c)))

const M = (cle, extra) => ({ cle, route: cle.split('/')[0], id: cle, nom: cle.split('/')[1], fournisseur: cle.split('/')[0], prix: 1, scores: { generic: 90, medical: 90 }, media: null, unite: 'M', ...extra })
const POOL = [M('cloud/keeps'), M('cloud/zdr', { zdr: true }), M('ollama-local/mine', { local: true, prix: 0 })]
const monde = (reg = {}, notes = null) => {
  const w = { d: {}, asked: 0 }
  w.chat = createChatRouting({
    reglagesBruts: () => reg, catalogue: async () => POOL, llm: () => null, defaut: () => ({ provider: 'cloud', model: 'keeps' }), sessionOff: () => false, decisions: () => w.d,
    ecrireDecisions: (d) => { w.d = JSON.parse(JSON.stringify(d)) }, note: () => {}, sains: (c) => c, now: () => 1000, log: () => {},
    decideursDecision: () => [{ cle: 'kybernos/jev', id: 'jev' }], demanderDecision: async () => { w.asked += 1; return { answers: [] } }, ...(notes === null ? {} : { notesMemoire: () => notes })
  })
  return w
}
const um = (text, source) => ({ role: 'user', content: [{ type: 'text', text }], ...(source ? { source } : {}) })
const appel = async (w, provider, model, messages, tools = [{ name: 'x' }]) => {
  let sent = false
  let text = ''
  for await (const c of w.chat.onLlmStream({ sessionId: 'c', provider, model, tools, messages }, () => (async function * () { sent = true; yield { type: 'finish', reason: { kind: 'stop' } } })())) if (c.type === 'text-delta') text += c.text
  return { sent, text }
}
const PAT = 'Marie Exemple, née le 12/03/1971, est diabétique : écris à son médecin.'
{
  const w = monde()
  const r = await appel(w, 'cloud', 'keeps', [um(PAT)])
  check('a model picked by hand that keeps data gets nothing', r.sent === false)
  check('...the chat says what was seen, names models that fit and where the setting is', /santé/.test(r.text) && /health/.test(r.text) && /mine/.test(r.text) && /zdr/.test(r.text) && /Réglages › Routage IA/.test(r.text) && !/#privacy/.test(r.text), r.text)
  check('...« Why » counts it, with the kinds', w.d.c.prive.held === 1 && w.d.c.prive.categories.includes('health'), w.d.c)
  check('a model that keeps nothing, or of this computer, answers', (await appel(w, 'cloud', 'zdr', [um(PAT)])).sent && (await appel(w, 'ollama-local', 'mine', [um(PAT)])).sent)
  check('a later turn of that chat is held too', (await appel(w, 'cloud', 'keeps', [um(PAT), um('merci')])).sent === false)
  check('a task given that data by the chat is held too', (await appel(w, 'cloud', 'keeps', [um('Task: ' + PAT, { kind: 'subagent' })])).sent === false)
  let e = ''
  try { await appel(w, 'cloud', 'keeps', [um(PAT)], []) } catch (x) { e = x.message }
  check('a title or a summary with that data fails instead of going out', /^private data/.test(e), e)
  check('an everyday message goes', (await appel(w, 'cloud', 'keeps', [um('appelle Paul demain')])).sent)
  check('a name in one message and an illness in another make nobody', (await appel(w, 'cloud', 'keeps', [um('Écris à Paul Martin'), um('Quels sont les symptômes du diabète ?')])).sent)
  check('the project\'s own instructions are not the person\'s words', (await appel(w, 'cloud', 'keeps', [um('Support: 06 12 34 56 78', { kind: 'agent-instructions' }), um('bonjour')])).sent)
  const d = await w.chat.decide(PAT)
  check('Auto Mode: no cloud decision model reads it, a model that fits is picked', w.asked === 0 && d.via === 'prive' && ['cloud/zdr', 'ollama-local/mine'].includes(d.vue.pick), [w.asked, d.via, d.vue.pick])
  await w.chat.decide('Écris une fonction en JavaScript qui trie une liste')
  check('...an everyday message is read by it as before', w.asked === 1)
}
{
  const off = monde({ routingPrivate: false })
  check('« Private data » off: nothing is held', (await appel(off, 'cloud', 'keeps', [um(PAT)])).sent)
  const regle = { regles: [{ id: 'n', text: 'Patients: my machines only', rule: { when: ['health'], require: ['local'] } }], recettes: [] }
  const n = monde({}, regle)
  const z = await appel(n, 'cloud', 'zdr', [um(PAT)])
  check('a #privacy note only makes it stricter (here: this computer, a ZDR provider is not enough)', z.sent === false && /#privacy/.test(z.text) && (await appel(n, 'ollama-local', 'mine', [um(PAT)])).sent)
  const eu = monde({}, { regles: [{ id: 'n', text: 'Patients: hosted in Europe', rule: { when: ['health'], require: ['eu'] } }], recettes: [] })
  check('...and a note about Europe does not loosen the default', (await appel(eu, 'cloud', 'zdr', [um(PAT)])).sent === false && (await appel(eu, 'cloud', 'keeps', [um(PAT)])).sent === false)
  check('the switch off, the note still holds', (await appel(monde({ routingPrivate: false }, regle), 'cloud', 'keeps', [um(PAT)])).sent === false)
}
{
  // kybernos-pii hides the names, then sends the call again: the hold reads the real words, whichever of the two plugins stands outside.
  const { createProtection } = await import('../kybernos-pii/protect.mjs')
  const pii = () => createProtection({ isLocal: async () => false, names: { find: async (t) => ['Marie Exemple', 'Paul Martin'].filter((n) => t.includes(n)).map((n) => ({ kind: 'person', start: t.indexOf(n), end: t.indexOf(n) + n.length })) } })
  const through = async (order, text) => {
    const w = monde()
    const p = pii()
    let sent = null
    const stream = (o) => {
      const hooks = { auto: (next) => w.chat.onLlmStream(o, next), pii: (next) => p.onStream(o, next, stream) }
      const go = (i) => (i === order.length ? (async function * () { sent = o.messages[0].content[0].text; yield { type: 'finish', reason: { kind: 'stop' } } })() : hooks[order[i]](() => go(i + 1)))
      return go(0)
    }
    for await (const c of stream({ sessionId: 'c', provider: 'cloud', model: 'keeps', tools: [{ name: 'x' }], messages: [{ ...um(text), id: 'm' }] })) void c
    return { sent, held: w.d.c?.prive?.held ?? 0, said: p.hidden('c')?.messages.m?.items.length ?? null }
  }
  for (const order of [['auto', 'pii'], ['pii', 'auto']]) {
    const a = await through(order, PAT)
    const b = await through(order, 'Écris à Paul Martin')
    check('...and « 1 detail hidden » is said of the one that left, never of the one held (' + order.join(' then ') + ')', a.said === null && b.said === 1, [a, b])
    check('with the masking plugin (' + order.join(' then ') + '): private data is still held, once; an ordinary message goes with its name hidden', a.sent === null && a.held === 1 && b.sent === 'Écris à [PERSON_1]' && b.held === 0, [a, b])
  }
}
console.log('\n' + passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
