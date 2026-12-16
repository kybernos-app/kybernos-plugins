import {
  etatVide, normaliser, noterDemarrage, noterChargement, noterSante, verdict, echecsConsecutifs,
  recommandation, entrerSafe, sortirSafe, MAX_HISTORIQUE, SEUIL_ECHECS, noterCasse, nomsValides,
  diagnosticsValides
} from './boot-guard.mjs'

let total = 0; let echecs = 0
const ok = (nom, cond, detail = '') => { total++; if (cond) console.log('  ✓ ' + nom); else { echecs++; console.log('  ✗ ' + nom + (detail ? ' — ' + detail : '')) } }

const boot = (e, id, gui) => {
  let x = noterDemarrage(e, { id, date: '2026-10-03T10:00:00Z' })
  if (gui === 'loading' || gui === 'alive') x = noterChargement(x, id)
  if (gui === 'alive') x = noterSante(x, id)
  return x
}

console.log('── reading ──')
ok('null → empty state', JSON.stringify(normaliser(null)) === JSON.stringify(etatVide()))
ok('garbage → empty state', normaliser('x').demarrages.length === 0 && normaliser(42).safe.actif === false)
ok('invalid entries dropped', normaliser({ demarrages: [{ id: 'a', gui: 'alive' }, { gui: 'alive' }, null, 7] }).demarrages.length === 1)
ok('unknown gui value → none', normaliser({ demarrages: [{ id: 'a', gui: 'weird' }] }).demarrages[0].gui === 'none')
ok('history is capped', (() => { let e = etatVide(); for (let i = 0; i < 30; i++) e = noterDemarrage(e, { id: 'b' + i, date: null }); return e.demarrages.length === MAX_HISTORIQUE })())

console.log('── verdicts ──')
ok('alive → ok', verdict({ gui: 'alive' }) === 'ok')
ok('loading without alive → failed', verdict({ gui: 'loading' }) === 'echec')
ok('no GUI → neutral', verdict({ gui: 'none' }) === 'neutre')
ok('alive is never downgraded by a late loading', (() => { let e = boot(etatVide(), 'a', 'alive'); e = noterChargement(e, 'a'); return e.demarrages[0].gui === 'alive' })())
ok('same boot id recorded once', noterDemarrage(noterDemarrage(etatVide(), { id: 'a', date: 'x' }), { id: 'a', date: 'y' }).demarrages.length === 1)

console.log('── consecutive failures ──')
ok('empty → 0', echecsConsecutifs(etatVide()) === 0)
ok('two failures → 2', echecsConsecutifs(boot(boot(etatVide(), 'a', 'loading'), 'b', 'loading')) === 2)
ok('an ok boot resets the count', echecsConsecutifs(boot(boot(boot(etatVide(), 'a', 'loading'), 'b', 'alive'), 'c', 'loading')) === 1)
ok('neutral boots are skipped, not counted', echecsConsecutifs(boot(boot(boot(etatVide(), 'a', 'loading'), 'n', 'none'), 'b', 'loading')) === 2)
ok('neutral boots do not hide an older ok', echecsConsecutifs(boot(boot(boot(etatVide(), 'a', 'alive'), 'n', 'none'), 'b', 'loading')) === 1)
ok('the boot in progress can be excluded', echecsConsecutifs(boot(boot(etatVide(), 'a', 'loading'), 'now', 'loading'), { exclure: 'now' }) === 1)

console.log('── recommendation ──')
ok('threshold is 2', SEUIL_ECHECS === 2)
ok('one failure → normal', recommandation(boot(etatVide(), 'a', 'loading')).mode === 'normal')
ok('two failures → safe recommended', recommandation(boot(boot(etatVide(), 'a', 'loading'), 'b', 'loading')).mode === 'safe-recommande')
ok('recommendation carries the count and a reason', (() => { const r = recommandation(boot(boot(etatVide(), 'a', 'loading'), 'b', 'loading')); return r.echecs === 2 && r.raison.includes('2') })())
ok('a healthy boot after failures → normal', recommandation(boot(boot(boot(etatVide(), 'a', 'loading'), 'b', 'loading'), 'c', 'alive')).mode === 'normal')
ok('only neutral boots → normal', recommandation(boot(boot(etatVide(), 'a', 'none'), 'b', 'none')).mode === 'normal')

console.log('── safe mode ──')
const avant = ['@local/kybernos-models', '@local/kybernos-cloud']
const s1 = entrerSafe(etatVide(), { activesAvant: avant, date: '2026-10-03T11:00:00Z' })
ok('enter: active, dated, list saved', s1.safe.actif === true && s1.safe.depuis === '2026-10-03T11:00:00Z' && s1.safe.activesAvant.length === 2)
const s2 = entrerSafe(s1, { activesAvant: [], date: '2026-10-03T12:00:00Z' })
ok('entering twice keeps the FIRST saved list', s2.safe.activesAvant.length === 2 && s2.safe.depuis === '2026-10-03T11:00:00Z')
ok('while safe, recommendation says safe', recommandation(s1).mode === 'safe')
const out = sortirSafe(s1)
ok('exit: returns the list to restore', JSON.stringify(out.aRestaurer) === JSON.stringify(avant))
ok('exit: state is clean and history is reset', out.etat.safe.actif === false && out.etat.demarrages.length === 0)
ok('exit from a non-safe state restores nothing', sortirSafe(etatVide()).aRestaurer.length === 0)
ok('input states are never mutated', (() => { const e = boot(etatVide(), 'a', 'loading'); const snap = JSON.stringify(e); noterSante(e, 'a'); entrerSafe(e, { activesAvant: ['x'], date: 'd' }); return JSON.stringify(e) === snap })())

console.log('── broken screen (bundles named by the browser) ──')
const casse = (e, id, noms) => noterCasse(noterChargement(noterDemarrage(e, { id, date: 'd' }), id), id, noms)
ok('broken counts as a failed boot', verdict(casse(etatVide(), 'a', ['@local/x']).demarrages[0]) === 'echec')
ok('broken is recorded with the bundle names', casse(etatVide(), 'a', ['@local/x']).demarrages[0].echouees[0] === '@local/x')
ok('alive never overrides broken', (() => { const e = noterSante(casse(etatVide(), 'a', ['@local/x']), 'a'); return e.demarrages[0].gui === 'broken' })())
ok('broken overrides alive (a page can break after it looked fine)', (() => { const e = noterCasse(boot(etatVide(), 'a', 'alive'), 'a', ['@local/x']); return e.demarrages[0].gui === 'broken' })())
ok('names from a browser are validated: junk, duplicates, long names dropped', JSON.stringify(nomsValides(['@local/a', '@local/a', 'pas un nom', '<script>', '@x/' + 'y'.repeat(100), 42, null])) === JSON.stringify(['@local/a']))
ok('at most 8 names kept', nomsValides(Array.from({ length: 20 }, (_, i) => '@local/b' + i)).length === 8)
ok('non-array → empty', nomsValides('x').length === 0 && nomsValides(undefined).length === 0)
{
  const e = casse(casse(etatVide(), 'a', ['@local/theme', '@local/x']), 'b', ['@local/theme'])
  const r = recommandation(e)
  ok('two broken boots → safe recommended', r.mode === 'safe-recommande' && r.echecs === 2)
  ok('suspects = bundles named in EVERY failed boot', JSON.stringify(r.suspects) === JSON.stringify(['@local/theme']), JSON.stringify(r.suspects))
  ok('the reason names the culprit', r.raison.includes('@local/theme'))
  ok('one broken boot → normal, suspects already visible', (() => { const r1 = recommandation(casse(etatVide(), 'a', ['@local/theme'])); return r1.mode === 'normal' && r1.suspects[0] === '@local/theme' })())
  ok('a boot that failed without naming anyone gives no suspects', recommandation(boot(boot(etatVide(), 'a', 'loading'), 'b', 'loading')).suspects.length === 0)
  ok('old states (no echouees field) are read fine', normaliser({ demarrages: [{ id: 'a', gui: 'loading' }] }).demarrages[0].echouees.length === 0)
}

console.log('── startup diagnostics ──')
const tousDiagnostics = { jsErrors: 1, rejections: 2, failedRequests: 1, repeatedRequests: 50, slowRequests: 1, loadMs: 5000, longTaskMs: 1000 }
ok('all seven anomalous fields accepted at their threshold', JSON.stringify(diagnosticsValides(tousDiagnostics)) === JSON.stringify(tousDiagnostics))
ok('600000 is accepted and 600001 is dropped', diagnosticsValides({ jsErrors: 600000 }).jsErrors === 600000 && diagnosticsValides({ jsErrors: 600001 }) === null)
ok('values below thresholds or non-positive are dropped', diagnosticsValides({ jsErrors: 0, rejections: 0, failedRequests: 0, repeatedRequests: 49, slowRequests: 0, loadMs: 4999, longTaskMs: 999 }) === null)
ok('malformed values are dropped', diagnosticsValides({ jsErrors: '3', rejections: -1, failedRequests: 1.5, slowRequests: NaN, loadMs: Infinity, longTaskMs: true }) === null)
ok('non-object diagnostics → null', diagnosticsValides(null) === null && diagnosticsValides([]) === null && diagnosticsValides('jsErrors: 5') === null && diagnosticsValides(42) === null)
const diagnosticsMixtes = diagnosticsValides({ jsErrors: 3, loadMs: 10, token: 'secret', password: 'hunter2', cookie: 'a=b', nested: { secret: 1 } })
ok('secret-like extra fields and non-anomalous values are dropped', JSON.stringify(diagnosticsMixtes) === JSON.stringify({ jsErrors: 3 }), JSON.stringify(diagnosticsMixtes))
{
  const base = noterDemarrage(etatVide(), { id: 'a', date: 'd' })
  const alive = noterSante(base, 'a', { jsErrors: 2, loadMs: 6000, token: 'x' })
  ok('alive stores sanitized diagnostics on the current boot', JSON.stringify(alive.demarrages[0].diagnostics) === JSON.stringify({ jsErrors: 2, loadMs: 6000 }), JSON.stringify(alive.demarrages[0]))
  const merged = noterSante(alive, 'a', { jsErrors: 5, failedRequests: 1, loadMs: 5500 })
  ok('two clients merge maxima per field, not sums', JSON.stringify(merged.demarrages[0].diagnostics) === JSON.stringify({ jsErrors: 5, failedRequests: 1, loadMs: 6000 }), JSON.stringify(merged.demarrages[0].diagnostics))
  const clean = noterSante(merged, 'a', { loadMs: 100, password: 'x' })
  ok('a later clean or malformed beacon keeps existing diagnostics', JSON.stringify(clean.demarrages[0].diagnostics) === JSON.stringify({ jsErrors: 5, failedRequests: 1, loadMs: 6000 }))
  const none = noterSante(base, 'a', { jsErrors: 0, token: 'x' })
  ok('nothing anomalous → no diagnostics field at all', none.demarrages[0].gui === 'alive' && !Object.prototype.hasOwnProperty.call(none.demarrages[0], 'diagnostics'))
  ok('plain alive beacon without diagnostics still works', !('diagnostics' in noterSante(base, 'a').demarrages[0]))
  ok('diagnostics do not change verdict or recommendation', verdict(alive.demarrages[0]) === 'ok' && recommandation(alive).mode === 'normal')
}
{
  const casseDiag = noterCasse(noterDemarrage(etatVide(), { id: 'b', date: 'd' }), 'b', ['@local/theme'], { jsErrors: 4, secret: 'x' })
  ok('broken stores diagnostics and keeps the failed bundles', casseDiag.demarrages[0].gui === 'broken' && casseDiag.demarrages[0].echouees[0] === '@local/theme' && casseDiag.demarrages[0].diagnostics.jsErrors === 4)
  const apres = noterSante(casseDiag, 'b', { jsErrors: 9 })
  ok('broken still beats alive and merges diagnostics by maximum', apres.demarrages[0].gui === 'broken' && apres.demarrages[0].diagnostics.jsErrors === 9)
  const baseC = noterDemarrage(etatVide(), { id: 'c', date: 'd' })
  const noms = noterCasse(noterCasse(baseC, 'c', ['@local/a']), 'c', [])
  ok('a repeated broken report with an empty list keeps known bundle names', JSON.stringify(noms.demarrages[0].echouees) === JSON.stringify(['@local/a']), JSON.stringify(noms.demarrages[0].echouees))
  const nomsPlus = noterCasse(noterCasse(baseC, 'c', ['@local/a']), 'c', ['@local/b', '@local/a'])
  ok('a repeated broken report merges and deduplicates bundle names', JSON.stringify(nomsPlus.demarrages[0].echouees) === JSON.stringify(['@local/a', '@local/b']), JSON.stringify(nomsPlus.demarrages[0].echouees))
}
{
  const charge = normaliser({ demarrages: [{ id: 'a', date: 'd', gui: 'alive', diagnostics: { jsErrors: 3, loadMs: 100, password: 'hunter2', repeatedRequests: 50 } }] })
  ok('normaliser sanitizes diagnostics loaded from disk', JSON.stringify(charge.demarrages[0].diagnostics) === JSON.stringify({ jsErrors: 3, repeatedRequests: 50 }), JSON.stringify(charge.demarrages[0]))
  ok('normaliser omits loaded diagnostics with nothing anomalous or malformed', !('diagnostics' in normaliser({ demarrages: [{ id: 'a', diagnostics: { jsErrors: 0, loadMs: '9999', token: 'x' } }] }).demarrages[0]))
  ok('normaliser omits non-object loaded diagnostics', !('diagnostics' in normaliser({ demarrages: [{ id: 'a', diagnostics: ['jsErrors'] }] }).demarrages[0]))
}

console.log(`\nBOOT GUARD — ${total} assertions, ${echecs} failure(s)`)
process.exit(echecs === 0 ? 0 : 1)
