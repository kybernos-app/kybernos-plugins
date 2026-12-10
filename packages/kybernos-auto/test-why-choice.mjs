// Lot 7: AI Routing says briefly why it picked a model (journal, composer chip, and the pick list of create_image / create_video).
// Usage: node packages/kybernos-auto/test-why-choice.mjs   (exit 0 = all pass)
import { phrasePourquoi, pourquoiChoix } from './routing.mjs'

let fail = 0
const ok = (name, cond, detail) => { if (cond) console.log('  ✓ ' + name); else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' → ' + JSON.stringify(detail))) } }

const vue = {
  field: 'image', level: 'medium', pick: 'b', raison: 'score',
  list: [
    { cle: 'a', score: 85, prix: 0.04, unite: 'image', auDessus: true },
    { cle: 'b', score: 80, prix: 0.018, unite: 'image', auDessus: true },
    { cle: 'c', score: 40, prix: 0.001, unite: 'image', auDessus: false },
  ],
}
const b = pourquoiChoix(vue, 'b')
ok('the cheapest model good enough is said cheapest, with the best score beside it', b !== null && b.code === 'cheapest' && b.n === 2 && b.best === 85 && b.field === 'image', b)
ok('its sentence gives the reason, the quality and the price per image', phrasePourquoi(b) === 'lowest price among the 2 models good enough for this request (best quality is 85/100) — quality 80/100, $0.018 per image', phrasePourquoi(b))
ok('the best one is said best quality', pourquoiChoix(vue, 'a').code === 'top')
ok('a model under the bar is a fallback', pourquoiChoix(vue, 'c').code === 'below')
ok('a pinned pick says so', pourquoiChoix({ ...vue, raison: 'epingle' }, 'b').code === 'pinned')
ok('private data says why', pourquoiChoix({ ...vue, raison: 'prive' }, 'b').code === 'private')
ok('an unknown model or no view: nothing invented', pourquoiChoix(vue, 'zz') === null && pourquoiChoix(null, 'a') === null && phrasePourquoi(null) === '')
ok('a free model reads free', phrasePourquoi({ code: 'top', score: 70, prix: 0, unite: 'M', best: 70, n: 1 }).endsWith('quality 70/100, free'))

if (fail > 0) { console.log(fail + ' failed'); process.exit(1) }
console.log('all passed')
