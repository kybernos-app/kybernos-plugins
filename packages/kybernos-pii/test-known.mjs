// The names of the contacts: found in any case and order, with no model; an everyday word is left alone. Invented people.
import { createKnown, readPeople } from './known.mjs'
import { createProtection } from './protect.mjs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
const list = ['Margaux Delorme', 'Antoine Le Goff', 'Élodie Paris', 'Rose Martin', 'Will Baker', 'Maman', 'Bo']
const k = createKnown({ people: () => list })
const hits = (t) => k.find(t).map((s) => t.slice(s.start, s.end))
ok('a whole name, in any case, without its accents, either order', hits('margaux delorme, elodie PARIS et Delorme Margaux').join('|') === 'margaux delorme|elodie PARIS|Delorme Margaux', hits('margaux delorme, elodie PARIS et Delorme Margaux'))
ok('a name of three words', hits('appelle antoine le goff demain').join() === 'antoine le goff')
ok('an accent written as a separate mark', hits('pour E\u0301lodie Paris').join() === 'E\u0301lodie Paris')
ok('a first name alone, with its capital, inside a sentence', hits('demande à Margaux et à Maman').join() === 'Margaux,Maman')
ok('a town, a flower, a verb are left', hits('Un week-end à Paris, une rose, Will you come? I Will. rose').length === 0, hits('Un week-end à Paris, une rose, Will you come? I Will. rose'))
ok('a sentence that starts with a first name is left to the model', hits('Rose pâle ou rouge ?').length === 0)
ok('a part of a word is not a name', hits('les Margauxine').length === 0)
let t = 0; let reads = 0
const timed = createKnown({ people: () => { reads++; return list }, now: () => t })
timed.find('a'); timed.find('b'); t = 61000; timed.find('c')
ok('the contacts are read again after a minute, not at each message', reads === 2)
ok('contacts that cannot be read stop nothing', createKnown({ people: () => { throw new Error('x') } }).find('Margaux Delorme').length === 0)
const file = JSON.stringify({ contacts: [{ name: 'Hugo Testard' }, { name: 3 }] })
const door = (r) => () => ({ contacts: { list: () => r } })
ok('the business base first, its companies aside', readPeople({ home: () => '/h', read: () => file, db: door({ ok: true, records: [{ values: { name: 'Ana Ruiz', kind: 'person' } }, { values: { name: 'Acme SA', kind: 'company' } }] }) }).join() === 'Ana Ruiz')
ok('no base linked: the CRM’s file; neither: nobody', readPeople({ home: () => '/h', read: () => file, db: door({ ok: false, error: 'not_linked' }) }).join() === 'Hugo Testard' && readPeople({ home: () => '/h', read: () => { throw new Error('x') }, db: () => undefined }).length === 0)
{
  const p = createProtection({ isLocal: async () => false, names: null, known: k })
  ok('no model at all: the contact is hidden all the same', await p.maskText('écris à margaux delorme') === 'écris à [PERSON_1]')
}
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
