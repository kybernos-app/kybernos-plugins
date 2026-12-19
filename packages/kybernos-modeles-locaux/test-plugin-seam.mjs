// The seam other plugins use to ask for a model on this computer: globalThis[Symbol.for('kybernos.localModels')]. Nothing is installed here:
// every request below is one that must be refused, or runs on an `ollama` that does not exist (an empty PATH).
import { apply, LOCAL_MODELS_SEAM } from './index.js'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
process.env.PATH = '/nonexistent'
const offs = []
const ctx = { effect: (f) => { const off = f(); if (typeof off === 'function') offs.push(off) }, inject: (_n, f) => f({ get: () => ({ register: () => () => {} }), effect: (g) => g() }) }
apply(ctx)
const seam = globalThis[Symbol.for('kybernos.localModels')]
ok('it is published under its name', LOCAL_MODELS_SEAM === Symbol.for('kybernos.localModels') && ['machine', 'job', 'install'].every((k) => typeof seam[k] === 'function'))
ok('no job yet', seam.job() === null)
for (const [model, error] of [['', 'cible-absente'], [undefined, 'cible-absente'], ['a b; rm', 'id-invalide'], ['../x', 'id-invalide'], ['a/../b', 'id-invalide'], ['gpt-oss:120b-cloud', 'id-cloud'], ['hf.co/perplexity-ai/PII-Tracer-GGUF', 'ollama-absent']]) {
  const r = await seam.install({ model, by: 'test' })
  ok('« ' + model + ' » is refused: ' + error, r.ok === false && r.error === error && seam.job() === null, r)
}
ok('asked with nothing at all, it refuses too', (await seam.install()).ok === false)
offs.forEach((f) => f())
ok('switched off, the seam goes', globalThis[LOCAL_MODELS_SEAM] === undefined)
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
