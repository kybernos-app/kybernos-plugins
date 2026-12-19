// The masking without any model: the rules, the tags, the call rewritten and the answer restored. Every name and number here is invented.
import { findByRules } from './rules.mjs'
import { NOTE, createVault, hideCall, settle, showStream, textsOf } from './mask.mjs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
const masked = (text, lang = 'en') => { const v = createVault(); for (const s of settle(text, findByRules(text))) v.add(s.kind, text.slice(s.start, s.end), lang); return { v, text: v.hide(text) } }

console.log('rules')
for (const [text, want] of [
  ['Écris à julie.moreau@example.com vite.', 'Écris à [EMAIL_1] vite.'],
  ['Appelle le 06 12 34 56 78, ou (555) 123-4567.', 'Appelle le [PHONE_1], ou [PHONE_2].'],
  ['Mon IBAN est FR76 3000 6000 0112 3456 7890 189, merci.', 'Mon IBAN est [NUMBER_1], merci.'],
  ['Carte 4242 4242 4242 4242, expire 12/27.', 'Carte [NUMBER_1], expire 12/27.'],
  ['Sécu : 1 85 05 78 006 084 36.', 'Sécu : [NUMBER_1].'],
  ['My SSN is 123-45-6789.', 'My SSN is [NUMBER_1].'],
  ['Livre au 12 rue des Lilas, 69003 Lyon.', 'Livre au [ADDRESS_1].'],
  ['passe au 8 rue de l’église demain matin', 'passe au [ADDRESS_1] demain matin'],
  ['Send it to 42 Maple Street today.', 'Send it to [ADDRESS_1] today.'],
  ['Mme Claire Fontaine attend.', 'Mme [PERSON_1] attend.'],
  ['Le patient David Ortiz attend.', 'Le patient [PERSON_1] attend.'],
  ['La clé sk-test-abcdefghij1234567890 marche.', 'La clé [SECRET_1] marche.'],
  ['mot de passe : Soleil2026 pour le wifi', 'mot de passe : [SECRET_1] pour le wifi']
]) { const r = masked(text); ok(want, r.text === want && r.v.back(r.text) === text, r.text) }
for (const text of ['Corrige l’erreur 500 sur POST /api/orders/42.', 'version 0.3.0-rc.3 du 2026-12-19', 'Commit 40287671 sur 127.0.0.1:3080', 'git@ ne marche pas', 'La population est de 1 234 567 890 habitants', 'Le Client Server est en panne', 'Il y a 2 routes et 1 place de parking']) ok('left alone: ' + text, masked(text).text === text, masked(text).text)
ok('the words are French in a French app', masked('Mme Claire Fontaine, 06 12 34 56 78', 'fr').text === 'Mme [PERSONNE_1], [TELEPHONE_1]')

console.log('what is kept of PII-Tracer')
{
  const t = 'Paul a fait un AVC, il gagne $85,000, dossier 12AB34567'
  const s = (kind, w) => ({ kind, start: t.indexOf(w), end: t.indexOf(w) + w.length })
  const got = settle(t, [], [s('person', 'Paul'), s('person', 'AVC'), s('other', '$85,000'), s('account', 'dossier'), s('other', '12AB34567')]).map((x) => t.slice(x.start, x.end))
  ok('a name and a file number yes; an acronym, an amount and a word no', JSON.stringify(got) === '["Paul","12AB34567"]', got)
  const k = 'open kybernos, write to a@b.fr'
  ok('an e-mail has its @: the model took « kybernos » for one', JSON.stringify(settle(k, [], [{ kind: 'email', start: 5, end: 13 }, { kind: 'email', start: 24, end: 30 }])) === '[{"kind":"email","start":24,"end":30}]')
  const kb = createVault(); kb.add('email', 'kybernos'); kb.add('other', 'Kaby')
  ok('the assistant and its makers are never hidden, whatever the kind', kb.size() === 0)
  const u = 'Son numéro est 06 12 34 56 78'
  ok('a number the rules know keeps its exact edges', settle(u, findByRules(u), [{ kind: 'account', start: 4, end: 29 }]).every((x) => x.start === 15))
}

console.log('tags')
{
  const v = createVault()
  for (const p of ['Marie Durand', 'Marie', 'Paul Petit', 'O’Neil (Jo)']) v.add('person', p)
  ok('a shorter form is the same person', v.hide('Marie Durand, Marie, Paul Petit') === '[PERSON_1], [PERSON_1b], [PERSON_2]', v.hide('Marie Durand, Marie, Paul Petit'))
  v.add('person', 'Marie Blanc'); v.add('person', 'Mariette')
  ok('a word that holds the name is another word', v.hide('Marie-Anne, Mariette, remarier') === '[PERSON_1b]-Anne, [PERSON_5], remarier', v.hide('Marie-Anne, Mariette, remarier'))
  ok('back and forth', v.back(v.hide('Marie Durand et O’Neil (Jo)')) === 'Marie Durand et O’Neil (Jo)')
  ok('an unknown tag and an ordinary bracket stay', v.back('[PERSON_99] [TODO] [1]') === '[PERSON_99] [TODO] [1]')
  ok('a tag a Markdown writer escaped is read', v.back('\\[PERSON\\_2\\]') === 'Paul Petit')
  v.add('person', 'Kaby'); v.add('person', 'X'); ok('Kaby is nobody’s name', v.hide('Kaby, X') === 'Kaby, X')
  const w = createVault(); w.add('person', 'Ana Ruiz', 'en', (tag) => tag === 'PERSON_1')
  ok('a tag the person typed themselves is never given to a value', w.hide('Ana Ruiz') === '[PERSON_2]')
}

console.log('the call')
{
  const v = createVault(); v.add('person', 'Marie "Mimi" Durand'); v.add('person', 'Paul Petit')
  const deepFreeze = (o) => { if (o !== null && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze) } return o }
  const image = { type: 'image', attachment: { id: 'i' } }
  const call = deepFreeze({ provider: 'p', model: 'm', tools: [{ name: 'write' }], system: 'Notes: Paul Petit.', messages: [
    { role: 'user', content: [{ type: 'text', text: 'Écris à Marie "Mimi" Durand' }, image] },
    { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'reasoning', text: 'plain' }, { type: 'tool-call', id: 't', name: 'write', arguments: '{ "to": "Marie \\"Mimi\\" Durand", "n": 1 }' }, { type: 'tool-call', id: 'u', name: 'ls', arguments: '{ "a": 1 }' }] },
    { role: 'tool', toolCallId: 't', content: [{ type: 'text', text: 'sent to Paul Petit' }] },
    { role: 'user', content: [{ type: 'text', text: 'merci' }] }] })
  const out = hideCall(call, v)
  const text = JSON.stringify(out)
  ok('no name is left anywhere in what leaves', !/Durand|Mimi|Petit/.test(text), text)
  ok('arguments stay valid JSON', JSON.parse(out.messages[1].content[1].arguments).to === '[PERSON_1]' && JSON.parse(out.messages[1].content[1].arguments).n === 1)
  ok('what holds nothing is the same object (the provider’s cache and signatures)', out.messages[3] === call.messages[3] && out.messages[1].content[0] === call.messages[1].content[0] && out.messages[1].content[2] === call.messages[1].content[2] && out.messages[0].content[1] === image)
  ok('the model is told what the tags are, once', out.system.endsWith(NOTE) && text.split('Privacy: personal').length === 2)
  ok('a call with nothing to hide is the call itself', hideCall({ ...call, system: 'x', messages: [call.messages[3]] }, v).messages[0] === call.messages[3] && hideCall(call, createVault()) === call)
  const sys = hideCall({ messages: [{ role: 'system', content: [{ type: 'text', text: 'Be kind.' }] }, call.messages[0]] }, v)
  ok('the note goes in the system message when the system is one', sys.system === undefined && sys.messages[0].content.length === 2 && sys.messages[0].content[1].text.includes(NOTE))
  const t = textsOf({ ...call, messages: call.messages.concat([{ role: 'user', source: { kind: 'agent-instructions' }, content: [{ type: 'text', text: 'rules' }] }]) })
  ok('names are searched in the person’s words and the results, not in the app’s own messages', t.filter((x) => !x.names).map((x) => x.text).join('|') === 'Notes: Paul Petit.|rules', t)
}

console.log('the answer')
{
  const v = createVault(); v.add('person', 'Zoé "Z" Roy'); v.add('email', 'z@example.com')
  const run = async (chunks) => { const out = []; for await (const c of showStream((async function * () { yield * chunks })(), v)) out.push(c); return out }
  const whole = 'Bonjour [PERSON_1], ton adresse [EMAIL_1] [note] est \\[PERSON\\_1\\]. [PERS'
  const want = 'Bonjour Zoé "Z" Roy, ton adresse z@example.com [note] est Zoé "Z" Roy. [PERS'
  let all = true
  for (let n = 1; n <= 12; n++) {
    const d = []; for (let i = 0; i < whole.length; i += n) d.push({ type: 'text-delta', index: 0, text: whole.slice(i, i + n) })
    const out = await run([{ type: 'block-start', index: 0, blockType: 'text' }, ...d, { type: 'block-end', index: 0, block: { type: 'text', text: whole } }, { type: 'finish', reason: { kind: 'stop' } }])
    const said = out.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')
    if (said !== want || out.find((c) => c.type === 'block-end').block.text !== want || out.at(-1).type !== 'finish') { all = false; console.log(n, said) }
  }
  ok('a tag cut anywhere in the stream is put back, and nothing is lost', all)
  const args = '{"to":"[EMAIL_1]","body":"Cher [PERSON_1] \\\\[x]"}'
  let good = true
  for (let n = 1; n <= 9; n++) {
    const d = []; for (let i = 0; i < args.length; i += n) d.push({ type: 'tool-call-delta', index: 1, id: 't', ...(i === 0 ? { name: 'mail' } : {}), argumentsDelta: args.slice(i, i + n) })
    const out = await run([...d, { type: 'block-end', index: 1, block: { type: 'tool-call', id: 't', name: 'mail', arguments: args } }])
    const j = out.filter((c) => c.type === 'tool-call-delta').map((c) => c.argumentsDelta).join('')
    const o = JSON.parse(j)
    if (o.body !== 'Cher Zoé "Z" Roy \\[x]' || o.to !== 'z@example.com' || out.at(-1).block.arguments !== j || out[0].name !== 'mail') { good = false; console.log(n, j) }
  }
  ok('the arguments of a tool call hold the real values, as valid JSON', good)
  const r = await run([{ type: 'reasoning-delta', index: 0, text: 'about [PERSON_1]' }, { type: 'text-delta', index: 1, text: 'end [PERSON_1' }, { type: 'finish', reason: { kind: 'stop' } }])
  ok('the thinking keeps its tags (a provider signs it); what was held at the end is written', r[0].text === 'about [PERSON_1]' && r.filter((c) => c.type === 'text-delta').map((c) => c.text).join('') === 'end [PERSON_1')
}
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
