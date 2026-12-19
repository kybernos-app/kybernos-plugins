// Remote computers against a REAL server (E2B or OpenSandbox), with the plugin's own code and no GUI: connect, run, files both ways, a long task across a restart, stop, idle, clean.
// It uses the server for a few minutes and leaves no computer on it. The key is read from a file, never from the command line.
//   node scripts/check-remote-computers-server.mjs --type opensandbox --address http://127.0.0.1:8080 --key-file <file> [--memory 32] [--cpu 4] [--gpu 1] [--image <image>] [--big <MB>]
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHost } from '../packages/kybernos-remote-computers/host.mjs'
import { createTools } from '../packages/kybernos-remote-computers/tools.mjs'

const args = process.argv.slice(2)
const opt = (name, dflt = '') => (args.includes('--' + name) ? args[args.indexOf('--' + name) + 1] : dflt)
if (opt('key-file') === '') { console.error('○ --key-file is needed'); process.exit(3) }
const key = readFileSync(opt('key-file'), 'utf8').trim()
const gpu = Number(opt('gpu', '0'))
let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 600))); if (!ok) failed += 1 }
const sha = (b) => createHash('sha256').update(b).digest('hex')
const dir = mkdtempSync(join(tmpdir(), 'kb-remote-real-'))
const chatDir = join(dir, 'chat')
mkdirSync(join(chatDir, 'data'), { recursive: true })
const kept = new Map()
const credentials = { resolve: async (n) => (kept.has(n) ? { value: kept.get(n) } : undefined), set: async (n, v) => { kept.set(n, v) }, unset: async (n) => { kept.delete(n) } }
const boot = () => {
  const host = createHost({ file: join(dir, 'state.json'), credentials: () => credentials })
  const tools = Object.fromEntries(createTools({ runtime: host.runtime, chatOf: () => 'real-check', folderOf: async () => chatDir, textResult: (t) => t }).map((t) => [t.name, t]))
  const route = async (name, body) => { try { return await host.routes.find((r) => r.path.endsWith('/' + name)).run(body ?? {}) } catch (e) { return { ok: false, error: e.code ?? String(e), detail: e.detail } } }
  return { host, route, use: (name, a, exec = {}) => tools[name].execute(a, exec) }
}
let k = boot()
const taskIn = (text) => (/Task (t[0-9a-f]+)/.exec(text) ?? [])[1]
try {
  const form = { type: opt('type', 'opensandbox'), name: 'Real', address: opt('address'), key, cpu: opt('cpu'), memoryGb: opt('memory'), gpu, image: opt('image') }
  const wrong = await k.route('save', { ...form, key: 'not-the-right-key' })
  check('a wrong key is refused', wrong.error === 'bad_key', wrong)
  const saved = await k.route('save', form)
  check('the right key connects', saved.ok === true, saved)
  if (saved.ok !== true) throw new Error('not connected')
  const tried = await k.route('try', { id: saved.id })
  check('« Try it » goes the whole way' + (gpu > 0 ? ' and sees the GPU' : ''), tried.ok === true && (gpu === 0 || tried.facts.gpu !== null), tried)
  await k.route('choose', { id: saved.id })
  const first = await k.use('computer_exec', { command: 'echo "hello $((40 + 2))"; uname -sr; echo oops >&2; exit 3' })
  check('a command gives its output and its exit code', /hello 42/.test(first.text) && /oops/.test(first.text) && /exit code 3/.test(first.text), first)
  if (gpu > 0) { const g = await k.use('computer_exec', { command: 'nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader' }); check('the GPU answers', /NVIDIA/.test(g.text) && /exit code 0/.test(g.text), g) }

  const mb = Number(opt('big', '50'))
  const big = randomBytes(mb * 1024 * 1024)
  writeFileSync(join(chatDir, 'data', 'big été.bin'), big)
  let t = Date.now()
  const sent = await k.use('computer_write', { files: ['data/big été.bin'], path: 'run.py', content: 'import hashlib,sys\nd=open("data/big été.bin","rb").read()\nprint(hashlib.sha256(d).hexdigest())\nopen("back.bin","wb").write(d[::-1])\n' })
  check(mb + ' MB go there', sent.ok === true, { ...sent, seconds: (Date.now() - t) / 1000 })
  const run = await k.use('computer_exec', { command: 'sha256sum "data/big été.bin"; tac run.py > /dev/null; cp "data/big été.bin" back.bin; mkdir -p out && echo ok > "out/a b.txt"' })
  check('and arrive whole', run.text.includes(sha(big)), run)
  t = Date.now()
  const back = await k.use('computer_read', { files: ['back.bin', 'out/a b.txt', 'ghost'] })
  const at = (n) => (new RegExp('(remote/[^,]*' + n + ')').exec(back.text) ?? [])[1]
  check('they come back whole, and a missing one is said', at('back\\.bin') !== undefined && sha(readFileSync(join(chatDir, at('back\\.bin')))) === sha(big) && /ghost/.test(back.text), { ...back, seconds: (Date.now() - t) / 1000 })

  const long = await k.use('computer_exec', { command: 'for i in $(seq 1 25); do echo step $i; sleep 1; done; echo finished', wait_s: 3 })
  const id = taskIn(long.text)
  check('a long task answers with its id', id !== undefined && /running/.test(long.text), long)
  k = boot() // Kybernos restarts
  const after = await k.use('computer_list', { task: id, wait_s: 60 })
  check('after a restart of Kybernos it is found again, finished', /finished$/m.test(after.text) && /exit code 0/.test(after.text), after.text.slice(0, 80))

  const stopMe = await k.use('computer_exec', { command: 'sleep 777 & sleep 778', wait_s: 0 })
  const stopped = await k.use('computer_stop', { task: taskIn(stopMe.text) })
  const left = await k.use('computer_exec', { command: 'ls /proc | grep -E "^[0-9]+$" | while read p; do tr "\\0" " " < /proc/$p/cmdline 2>/dev/null | grep -E "^sleep 77[78]"; done; echo looked' })
  check('a stopped task leaves nothing running', /stopped/.test(stopped.text) && /looked/.test(left.text) && !/sleep 77/.test(left.text), left)

  const stop = new AbortController()
  setTimeout(() => stop.abort(), 4000)
  t = Date.now()
  const cut = await k.use('computer_exec', { command: 'sleep 600' }, { signal: stop.signal })
  check('Stop in the chat stops the work', cut.ok === false && Date.now() - t < 30000, cut)
  const status = await k.route('status')
  check('the page shows one computer', status.computers.length === 1, status.computers)
  await k.host.runtime.tick()
  check('a computer in use is left alone', (await k.route('status')).computers.length === 1)
  k.host.store.get().computers[0].usedAt -= 11 * 60000
  await k.host.runtime.tick()
  const idle = (await k.route('status')).computers
  check('an idle one sleeps or is stopped', form.type === 'opensandbox' ? idle.length === 0 : idle[0]?.state === 'asleep', idle)
  if (form.type !== 'opensandbox') { const woke = await k.use('computer_exec', { command: 'cat "out/a b.txt"' }); check('it wakes with its files', /ok/.test(woke.text) && /exit code 0/.test(woke.text), woke) }
  const gone = await k.route('remove', { id: saved.id })
  check('removing the server stops everything', gone.ok === true && gone.stopped === true && kept.size === 0, gone)
} catch (e) { check('the check went to its end', false, String(e && e.message)) } finally {
  for (const s of k.host.store.get().servers) await k.route('remove', { id: s.id })
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
