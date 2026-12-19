// PII-Tracer's last layer, without the model: the heads file, the legal paths, the places in the text, the long texts cut in pieces.
import { decode, findByTracer, loadHeads, offsets, pieces, spans } from './tracer.mjs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }

const real = loadHeads()
ok('the vendored heads load: 37 labels on 1,024 numbers', real.labels.length === 37 && real.size === 1024 && real.weight.length === 37 * 1024)

// Toy heads: one number per label, so a vector says its label by itself.
const labels = ['O', 'B-private_person', 'I-private_person', 'E-private_person', 'S-private_person', 'B-private_date', 'E-private_date']
const toy = { labels, size: 7, bias: new Float32Array(7), weight: Float32Array.from({ length: 49 }, (_, i) => (i % 8 === 0 ? 1 : 0)) }
const v = (l, x = 5) => labels.map((k) => (k === l ? x : 0))
ok('a clean path is read as it is', decode(['O', 'B-private_person', 'E-private_person', 'O'].map((l) => v(l)), toy).join() === 'O,B-private_person,E-private_person,O')
ok('an unfinished name is closed, never left open', /[ES]-private_person$/.test(decode([v('O'), v('B-private_person'), v('I-private_person')], toy).join()))
ok('a name never ends as a date', decode([v('B-private_person'), v('E-private_date', 4)], toy).join() !== 'B-private_person,E-private_date')
ok('no token, no label', decode([], toy).length === 0)

// Words for tokens, as the engine gives them; a character cut in two comes as bytes.
const cut = (text) => text.match(/ ?[^ ]+| /g).map((piece) => ({ piece }))
const t = 'Écris à Zoé 👩‍⚕️ Müller.'
const emoji = [...Buffer.from(' 👩‍⚕️')]
const tok = [{ piece: 'Écris' }, { piece: ' à' }, { piece: ' Zoé' }, { piece: emoji.slice(0, 3) }, { piece: emoji.slice(3) }, { piece: ' Müller' }, { piece: '.' }]
const at = offsets(t, tok)
ok('the places follow accents and an emoji cut in two', t.slice(...at[2]) === ' Zoé' && t.slice(...at[5]) === ' Müller' && t.slice(at[3][0], at[4][1]) === ' 👩‍⚕️', at)
let said = ''; try { offsets('Bonjour', [{ piece: 'Bon' }, { piece: 'soir' }]) } catch (e) { said = e.message }
ok('pieces that are not the text are refused', /do not add up/.test(said))
ok('the edges lose their spaces and stops; a date is left out', JSON.stringify(spans('« Ana Ruiz, » 3 mai', ['B-private_person', 'E-private_person', 'B-private_date', 'E-private_date'], [[0, 5], [5, 12], [12, 15], [15, 19]])) === '[{"kind":"person","start":2,"end":10}]')

const long = ('Une ligne sans rien.\n'.repeat(60) + 'Ici Ana.\n').repeat(3)
const parts = pieces(long, 1000)
ok('a long text is cut on its lines and nothing is lost', parts.map((p) => p.text).join('') === long && parts.every((p) => p.text.length <= 1000 && p.text.endsWith('\n')))
ok('a word with no space is cut all the same, never inside a character', pieces('é😀'.repeat(900), 1000).every((p) => !/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(p.text)))
const read = async (text) => {
  if (text.length > 600) { const e = new Error('long'); e.code = 'TOO_LONG'; throw e }
  const tokens = cut(text)
  return { tokens, vectors: tokens.map((x) => v(/Ana/.test(x.piece) ? 'S-private_person' : 'O')) }
}
const found = await findByTracer(long, read, toy, 1000)
ok('a piece too long for the engine is cut again, and the places are those of the whole text', found.length === 3 && found.every((s) => long.slice(s.start, s.end).includes('Ana')), found)
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
