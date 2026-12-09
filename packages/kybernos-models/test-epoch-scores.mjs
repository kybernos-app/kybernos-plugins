// Epoch AI's benchmark ZIP read with no dependency: the entries kept, the CSV, the best version of a model, a failed fetch.
//   node packages/kybernos-models/test-epoch-scores.mjs
import { deflateRawSync } from 'node:zlib'
import { EPOCH_FILES, epochFromCsv, loadEpoch, parseCsv, unzipText } from './epoch-scores.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(detail))); if (!cond) failed += 1 }

/** A ZIP of the given { name: text } entries, deflated or stored, as Epoch's is made. */
const zip = (entries, store = []) => {
  const locals = []
  const centrals = []
  let off = 0
  for (const [name, text] of Object.entries(entries)) {
    const raw = Buffer.from(text, 'utf8')
    const stored = store.indexOf(name) >= 0
    const data = stored ? raw : deflateRawSync(raw)
    const n = Buffer.from(name, 'utf8')
    const l = Buffer.alloc(30)
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(stored ? 0 : 8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(stored ? 0 : 8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42)
    locals.push(l, n, data)
    centrals.push(c, n)
    off += 30 + n.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const e = Buffer.alloc(22)
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(entries).length, 8); e.writeUInt16LE(Object.keys(entries).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16)
  return Buffer.concat([...locals, cd, e])
}

const SIMPLEQA = 'Model version,mean_score,Release date,Organization\n' +
  'gpt-6.2-sol_max,0.708,2026-11-17,OpenAI\n' +
  'gpt-6.2-sol_high,0.65,2026-11-17,OpenAI\n' +
  '"claude-fable-5-2_max",0.94,2026-11-09,"Anthropic, PBC"\n' +
  'broken,not-a-number,2026-01-01,X\n'
const MIRROR = 'Model version,mean_score\r\ngpt-6.2-sol_max,0.7\r\n'
const z = zip({ 'simpleqa_verified.csv': SIMPLEQA, 'mirrorcode.csv': MIRROR, 'terminalbench_external.csv': 'Model version,mean_score\nx,0.9\n', 'epoch_capabilities_index/eci_scores.csv': 'a,b\n1,2\n' }, ['mirrorcode.csv'])

const files = unzipText(z, Object.keys(EPOCH_FILES))
ok('only Epoch\'s own files are read (an external one and a sub-folder are left out), deflated and stored', Object.keys(files).sort().join() === 'mirrorcode.csv,simpleqa_verified.csv' && files['simpleqa_verified.csv'] === SIMPLEQA, Object.keys(files))
ok('a quoted field with a comma reads whole', parseCsv(SIMPLEQA)[2].Organization === 'Anthropic, PBC')
const e = epochFromCsv(files)
ok('a model keeps the best of its versions, under its name without the effort', e['gpt-6-2-sol'].evals['simpleqa-verified'] === 0.708 && e['gpt-6-2-sol'].evals.mirrorcode === 0.7 && e['gpt-6-2-sol'].name === 'gpt-6.2-sol', e['gpt-6-2-sol'])
ok('a score that does not read is left out', e.broken === undefined)
ok('nothing read is null, never an empty snapshot that would erase the last one', epochFromCsv({}) === null && Object.keys(unzipText(Buffer.from('not a zip'), ['a.csv'])).length === 0)

const real = globalThis.fetch
globalThis.fetch = async () => new Response(z, { status: 200 })
ok('the daily read: the ZIP fetched and turned into scores', (await loadEpoch())['claude-fable-5-2'].evals['simpleqa-verified'] === 0.94)
globalThis.fetch = async () => new Response('gone', { status: 404 })
ok('Epoch unreachable: null (the snapshot keeps the last one)', await loadEpoch() === null)
globalThis.fetch = async () => { throw new Error('offline') }
ok('no network: null, nothing thrown', await loadEpoch() === null)
globalThis.fetch = real

console.log(failed === 0 ? 'all green' : failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
