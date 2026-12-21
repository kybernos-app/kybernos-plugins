/** Offline KPM interchange. Never connects to a database or executes case text. */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function prepare(suite, input = {}) {
  const index = new Map()
  const golden_case = [...suite.cases, ...suite.backlog].map(({id, phase, tier, lifecycle, runner, origin}) => {
    if (index.has(id)) throw Error('Duplicate case')
    index.set(id, lifecycle)
    const row = {ref:id, phase, tier, lifecycle, runner}
    if (/^R21-(PLG|IMP)-\d{2}$/.test(origin)) row.source_ref = origin
    return row
  })
  const seen = new Set()
  const totals = new Map()
  const test_run = (input.test_run ?? []).map(({campaign, golden_case, verdict, sha_plugins, sha_server, proof_sha256}) => {
    if (!/^[\w.-]{1,80}$/.test(campaign ?? '') || typeof campaign !== 'string' || index.get(golden_case) !== 'active') throw Error('Unknown or inactive case, or invalid campaign')
    const ref = `${campaign}:${golden_case}`
    if (seen.has(ref)) throw Error('Duplicate campaign/case')
    seen.add(ref)
    if (!['pass','fail','blocked'].includes(verdict) || ![sha_plugins,sha_server].every(v => /^[a-f0-9]{40}$/.test(v ?? '')) || !/^[a-f0-9]{64}$/.test(proof_sha256 ?? '')) throw Error('Invalid verdict or missing evidence')
    const counts = totals.get(campaign) ?? {campaign, eligible:suite.cases.length, pass:0, fail:0, blocked:0}
    counts[verdict]++
    totals.set(campaign, counts)
    return {ref, campaign, golden_case, verdict, sha_plugins, sha_server, proof_sha256}
  })
  for (const b of input.bug ?? []) {
    if (!b.ref || !['p1','p2','p3'].includes(b.severity) || !b.nature || !index.has(b.golden_case) || (b.nature === 'ux' && b.status === 'open' && b.avis !== 'attente')) throw Error('Incomplete bug or unreviewed UX')
  }
  for (const p of input.case_proposal ?? []) {
    if (!p.ref || !['add','change','remove'].includes(p.kind) || (p.kind !== 'add' && !index.has(p.target_case))) throw Error('Invalid proposal')
  }
  return {golden_case, test_run, campaigns:[...totals.values()]}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const suite = read(new URL('../../docs/recette/cases-golden.json', import.meta.url))
  const data = process.argv[2] ? read(process.argv[2]) : {}
  console.log(JSON.stringify(prepare(suite, data)))
}
