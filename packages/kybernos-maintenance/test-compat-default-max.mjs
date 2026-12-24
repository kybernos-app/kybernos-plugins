// Host-side compatibility and update-advice policy for compat.dsh.defaultMax.
// Pure checks only: no profile, engine, network or filesystem writes.   node test-compat-default-max.mjs
let pass = 0
const check = (label, cond, detail) => {
  if (!cond) {
    console.log('  ✗ ' + label + (detail === undefined ? '' : ' — ' + JSON.stringify(detail)))
    process.exitCode = 1
    return
  }
  pass += 1
  console.log('  ✓ ' + label)
}

const { evaluerCompatibilite, composerMaj } = await import('./index.js')

const dsh = (max = '0.4.0-alpha.2', extra = {}) => ({
  min: '0.3.0-rc.1',
  defaultMax: '0.3.0-rc.3',
  max,
  testees: ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.4.0-alpha.1'],
  ...extra,
})
const distant = (derniere = '0.4.0-alpha.1') => ({
  ok: true,
  latest: '0.3.0-rc.3',
  next: '0.3.0-rc.3',
  alpha: derniere,
  derniere,
  canal: 'alpha',
})

{
  const compat = { dsh: { min: '0.3.0-rc.1', max: '0.4.0-alpha.2', testees: ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.4.0-alpha.1'] } }
  const r = evaluerCompatibilite({ global: '0.3.0-rc.2', compat, distant: distant() })
  check('field absent: highest testee stays the reference', r.testee === '0.4.0-alpha.1', r.testee)
  check('field absent: existing level and advice are unchanged', r.niveau === 'Partial' && r.maj.niveau === 'Recommended' && r.maj.cible === '0.4.0-alpha.1', r.maj)
}

{
  const compat = { dsh: dsh() }
  const older = evaluerCompatibilite({ global: '0.3.0-rc.2', compat, distant: distant() })
  check('stable ceiling: the tested default is the reference', older.testee === '0.3.0-rc.3' && older.niveau === 'Partial', { testee: older.testee, niveau: older.niveau })
  check('newer opt-in published: advice stays at or below defaultMax', older.maj.niveau === 'Recommended' && older.maj.cible === '0.3.0-rc.3', older.maj)
  const top = evaluerCompatibilite({ global: '0.3.0-rc.3', compat, distant: distant() })
  check('the displayed continuous range ends before the gap', top.compat.max === '0.3.0-rc.3', top.compat)
  check('the matrix lists the separate opt-in pin', top.versions.some(r => r.v === '0.4.0-alpha.1' && r.detail.includes('opt-in')), top.versions)
  check('installed defaultMax stays Perfect and is not advised to move to opt-in', top.niveau === 'Perfect' && top.maj.niveau === 'None' && top.maj.cible === null, top.maj)
}

{
  const compat = { dsh: dsh() }
  const r = evaluerCompatibilite({ global: '0.4.0-alpha.1', compat, distant: distant('0.4.0-alpha.2') })
  check('exact opt-in testee is Compatible, not Perfect or out of range', r.horsZone === false && r.niveau === 'Compatible', { horsZone: r.horsZone, niveau: r.niveau })
  check('eligible opt-in: no downgrade or upgrade to opt-in recommended', r.maj.niveau === 'None' && r.maj.cible === null, r.maj)
  const noDowngrade = evaluerCompatibilite({ global: '0.4.0-alpha.1', compat, distant: { ...distant('0.3.0-rc.3'), alpha: null, canal: 'latest' } })
  check('eligible opt-in: a newer stable does not trigger a downgrade', noDowngrade.maj.niveau === 'None' && noDowngrade.maj.cible === null, noDowngrade.maj)
}

{
  const compat = { dsh: dsh() }
  const r = evaluerCompatibilite({ global: '0.4.0-alpha.0', compat, distant: distant() })
  check('untested intermediate is Out of range', r.horsZone === true && r.niveau === 'Out of range', { horsZone: r.horsZone, niveau: r.niveau })
  check('untested intermediate advice falls back to the stable ceiling', r.maj.niveau === 'Recommended' && r.maj.cible === '0.3.0-rc.3', r.maj)
  const near = evaluerCompatibilite({ global: '0.4.0-alpha.01', compat, distant: distant() })
  check('opt-in eligibility is exact string equality, not version comparison', near.horsZone === true && near.niveau === 'Out of range', { horsZone: near.horsZone, niveau: near.niveau })
  const rows = evaluerCompatibilite({ global: '0.3.0-rc.3', compat, distant: distant() }).versions
  const byVersion = Object.fromEntries(rows.map(row => [row.v, row.niveau]))
  check('matrix marks the opt-in testee Compatible, never Perfect', byVersion['0.4.0-alpha.1'] === 'Compatible' && byVersion['0.3.0-rc.3'] === 'Perfect', byVersion)
  const rowsIntermediate = evaluerCompatibilite({ global: '0.3.0-rc.3', compat, distant: distant('0.4.0-alpha.0') }).versions
  check('matrix marks an untested intermediate Out of range', Object.fromEntries(rowsIntermediate.map(row => [row.v, row.niveau]))['0.4.0-alpha.0'] === 'Out of range', rowsIntermediate)
}

{
  const pack = { joignable: true, latest: '1.0.0-beta.1' }
  const etat = (cible) => ({
    global: '0.3.0-rc.2',
    distant: { derniere: '0.4.0-alpha.1' },
    compat: { min: '0.3.0-rc.1', max: '0.4.0-alpha.2', defaultMax: '0.3.0-rc.3' },
    maj: { niveau: 'Recommended', cible, note: 'x' },
  })
  const above = composerMaj({ pack, installee: '1.0.0-beta.1', etat: etat('0.4.0-alpha.1'), git: false, quand: 'T' })
  check('composer never announces an opt-in target above defaultMax', above.pending === null && above.moteur.cible === null, above)
  const stable = composerMaj({ pack, installee: '1.0.0-beta.1', etat: etat('0.3.0-rc.3'), git: false, quand: 'T' })
  check('composer still announces a target at or below defaultMax', stable.pending?.kind === 'moteur' && stable.pending.cible === '0.3.0-rc.3', stable.pending)
}

console.log('\n' + pass + ' checks passed')
