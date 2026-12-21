// The whole way, for the two kinds of server, played by test/fake-servers.mjs: connect, run, long tasks, files both ways, a restart of Kybernos, a lost connection, idle computers.
//   node packages/kybernos-remote-computers/test-runtime.mjs
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHost } from './host.mjs'
import { KEY, fakeCredentials, fakeServer } from './test/fake-servers.mjs'
import { KILL, readFacts } from './runtime.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { createTools, promptText } from './tools.mjs'
import { whyNotStarted } from './provider-opensandbox.mjs'

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

check('what Docker refuses becomes a sentence; anything else keeps the server\'s words',
  whyNotStarted('Failed to pull image nope/none:1: 404 Client Error') === 'no_image' && whyNotStarted('range of CPUs is from 0.01 to 8.00, as there are only 8 CPUs available') === 'too_big' &&
  whyNotStarted('failed to create shim task: OCI runtime create failed: could not app') === 'too_big' && whyNotStarted('the quota is used up') === null)
for (const sh of ['/bin/sh', '/bin/dash', '/bin/bash'].filter((p) => existsSync(p))) {
  const job = mkdtempSync(join(tmpdir(), 'kb-remote-kill-'))
  const p = spawn('/bin/sh', ['-c', 'sleep 60 & echo $! > "$0/child"; wait', job], { detached: true, stdio: 'ignore' })
  for (let i = 0; i < 50 && !(existsSync(join(job, 'child')) && readFileSync(join(job, 'child'), 'utf8').trim() !== ''); i += 1) await sleep(50)
  const child = Number(readFileSync(join(job, 'child'), 'utf8'))
  writeFileSync(join(job, 'pid'), String(p.pid))
  spawnSync(sh, ['-c', KILL(job)])
  await sleep(100)
  let alive = true
  try { process.kill(child, 0) } catch (e) { alive = false }
  if (alive) process.kill(child, 'SIGKILL')
  check('stopping a task stops what it started, with ' + sh, !alive)
  rmSync(job, { recursive: true, force: true })
}
for (const kind of ['e2b', 'opensandbox']) {
  console.log('\n' + kind)
  const dir = mkdtempSync(join(tmpdir(), 'kb-remote-test-'))
  const chatDir = join(dir, 'chat')
  mkdirSync(join(chatDir, 'data'), { recursive: true })
  const file = join(dir, 'state', 'remote-computers.json')
  const fake = await fakeServer(kind)
  const credentials = fakeCredentials()
  const boot = () => {
    const host = createHost({ file, credentials: () => credentials })
    const tools = Object.fromEntries(createTools({ runtime: host.runtime, chatOf: (e) => e.chat ?? 'chat-1', folderOf: async (e) => (e.noFolder ? null : chatDir), textResult: (t) => t }).map((t) => [t.name, t]))
    return { host, use: (name, args, exec = {}) => tools[name].execute(args, exec), route: async (name, body) => { try { return await host.routes.find((r) => r.path.endsWith('/' + name)).run(body ?? {}) } catch (e) { return { ok: false, error: e.code, detail: e.detail } } } }
  }
  let k = boot()
  try {
    const form = { type: kind === 'e2b' ? 'e2b-own' : 'opensandbox', name: 'Lab', address: fake.url, key: KEY, cpu: 8, memoryGb: 64, gpu: 1 }
    const wrong = await k.route('save', { ...form, key: 'not-the-right-key' })
    check('a wrong key is refused, nothing is kept, and the key is not in the answer', wrong.error === 'bad_key' && k.host.store.get().servers.length === 0 && credentials.kept.size === 0 && !JSON.stringify(wrong).includes('not-the-right-key'), wrong)
    const saved = await k.route('save', form)
    check('the right key connects the server', saved.ok === true, saved)
    check('the key is in the credentials only: not in the file, not in the status', [...credentials.kept.values()][0] === KEY && !readFileSync(file, 'utf8').includes(KEY) && !JSON.stringify(await k.route('status')).includes(KEY))
    check('the file is the person\'s own (0600)', (statSync(file).mode & 0o777) === 0o600)
    check('another address with no key is refused: a key never goes to an address it was not given for', (await k.route('save', { ...form, id: saved.id, key: '', address: 'http://127.0.0.1:1' })).error === 'key_needed')
    check('the name can change without the key', (await k.route('save', { ...form, id: saved.id, key: '', name: 'Lab 2' })).ok === true)

    const before = await k.use('computer_exec', { command: 'echo hi' })
    check('no tool works before the person chose the server in « Run on »', before.ok === false && /Run on/.test(before.text) && fake.computers.size === 0, before)
    check('and the agent is told nothing', promptText(k.host.runtime.chosen('chat-1')) === '')
    await k.route('choose', { id: saved.id, sessionId: 'chat-1' })
    check('once chosen, the agent is told where the work goes', /Lab 2/.test(promptText(k.host.runtime.chosen('chat-1'))))
    check('another chat keeps its own choice', k.host.runtime.chosen('chat-2') === null && promptText(k.host.runtime.chosen('chat-2')) === '')
    // With « do the heavy work there », a real model ran a small calculation on this machine although the person had chosen the server (2026-12-19).
    check('for short work too, and it may not fall back here unasked', /even short ones/.test(promptText(k.host.runtime.chosen('chat-1'))) && /ask before doing the work here/.test(promptText(k.host.runtime.chosen('chat-1'))))

    const first = await Promise.all([k.use('computer_exec', { command: 'echo "hello $((40 + 2))"; echo oops >&2' }), k.use('computer_exec', { command: 'exit 3' })])
    check('a command answers with its output', first[0].ok === true && /hello 42/.test(first[0].text) && /oops/.test(first[0].text) && /exit code 0/.test(first[0].text), first[0])
    check('a failing one answers with its exit code', /exit code 3/.test(first[1].text), first[1])
    check('two commands at once share ONE computer', fake.computers.size === 1, fake.computers.size)
    const made = [...fake.computers.values()][0].made
    check('it is asked with the size the person set', kind === 'e2b' ? made.cpuCount === 8 && made.memoryMB === 65536 && made.autoPause === true : made.resourceLimits.gpu === '1' && made.resourceLimits.memory === '64Gi' && made.resourceLimits.cpu === '8', made)

    writeFileSync(join(chatDir, 'data', 'in.bin'), Buffer.from([0, 255, 1, 254, 10, 13]))
    writeFileSync(join(chatDir, '.env'), 'X=1')
    writeFileSync(join(dir, 'outside.txt'), 'no')
    symlinkSync(join(dir, 'outside.txt'), join(chatDir, 'link.txt'))
    const sent = await k.use('computer_write', { files: ['data/in.bin', '.env', '../outside.txt', 'link.txt', 'nope'], path: 'it\'s a script.sh', content: 'cat data/in.bin data/in.bin > "my result.bin"' })
    check('files go with their folder; a secret, a file outside, a link to the outside and a missing one stay', /data\/in\.bin/.test(sent.text) && /\.env \(looks like a secret\)/.test(sent.text) && /\.\.\/outside\.txt \(outside/.test(sent.text) && /link\.txt \(outside/.test(sent.text) && /nope \(not found\)/.test(sent.text), sent)
    check('and the command finds them', /exit code 0/.test((await k.use('computer_exec', { command: 'sh "it\'s a script.sh"' })).text))
    const back = await k.use('computer_read', { files: ['my result.bin', 'ghost.txt'] })
    const day = readdirSync(join(chatDir, 'remote'))[0]
    const got = readFileSync(join(chatDir, 'remote', day, 'my result.bin'))
    check('a binary file comes back byte for byte, under remote/', got.equals(Buffer.from([0, 255, 1, 254, 10, 13, 0, 255, 1, 254, 10, 13])) && /ghost\.txt \(not found\)/.test(back.text), back)
    await k.use('computer_read', { files: ['my result.bin'] })
    check('a second time, the first copy is not written over', existsSync(join(chatDir, 'remote', day, 'my result (2).bin')))
    check('a missing file does not lose the computer', fake.computers.size === 1 && k.host.store.get().computers.length === 1)

    const long = await k.use('computer_exec', { command: 'echo begun; sleep 3; echo ended; echo done > out.txt', wait_s: 0.5 })
    const id = /Task (t[0-9a-f]+)/.exec(long.text)?.[1]
    check('a long command is left running, with a task id', /running/.test(long.text) && id !== undefined, long)
    k = boot()
    const again = await k.use('computer_list', { task: id, wait_s: 20 })
    check('after a restart of Kybernos the task is found again, with its output', /finished/.test(again.text) && /begun\nended/.test(again.text), again)

    const starts = () => fake.calls.filter((c) => c.body.includes('nohup')).length
    const had = starts()
    fake.fail((req, res, url) => { if (/Start$|\/command$/.test(url.pathname)) { const last = fake.calls.at(-1).body; if (last.includes('nohup')) { res.destroy(); return true } } return false })
    const cut = await k.use('computer_exec', { command: 'echo never', wait_s: 0 })
    fake.fail()
    check('a connection lost while starting never starts the work twice', starts() === had + 1, { cut, n: starts() - had })
    const ctl = new AbortController()
    setTimeout(() => ctl.abort(), 800)
    const t0 = Date.now()
    const stopped = await k.use('computer_exec', { command: 'sleep 30' }, { signal: ctl.signal })
    check('Stop ends the wait and the work', stopped.ok === false && Date.now() - t0 < 15000 && k.host.store.get().computers[0].tasks.at(-1).state === 'stopped', stopped)

    const notChosen = await k.use('computer_exec', { command: 'ls' }, { chat: 'chat-2' })
    check('a chat with no choice of its own does not use the other chat\'s server', notChosen.ok === false && /Run on/.test(notChosen.text), notChosen)
    await k.route('choose', { id: saved.id, sessionId: 'chat-2' })
    const other = await k.use('computer_exec', { command: 'ls' }, { chat: 'chat-2' })
    check('another chat has its own computer and cannot see the first one\'s tasks', other.ok === true && fake.computers.size === 2 && /No such task/.test((await k.use('computer_list', { task: id }, { chat: 'chat-2' })).text), other)
    await k.route('stop', { id: k.host.runtime.computerOf('chat-2').id })
    check('the page stops a computer', fake.computers.size === 1)

    const computer = k.host.store.get().computers[0]
    for (const t of computer.tasks) if (t.state === 'running') t.state = 'lost'
    await k.use('computer_exec', { command: 'sleep 4', wait_s: 0 })
    computer.usedAt = 0
    computer.endsAt = Date.now() + 1000
    await k.host.runtime.tick()
    check('a computer that works is kept, and given more time', fake.computers.get(computer.id)?.renewed === 1)
    await sleep(4500)
    await k.host.runtime.tick()
    computer.usedAt = 0
    await k.host.runtime.tick()
    if (kind === 'e2b') {
      check('an idle one sleeps', fake.computers.get(computer.id).state === 'paused' && computer.state === 'asleep')
      const woken = await k.use('computer_exec', { command: 'cat out.txt' })
      check('and wakes up with its files', /done/.test(woken.text) && computer.state === 'awake', woken)
    } else check('an idle one is stopped', fake.computers.size === 0 && k.host.store.get().computers.length === 0)

    await k.use('computer_exec', { command: 'true' })
    for (const c of [...fake.computers.keys()]) fake.computers.delete(c)
    const gone = await k.use('computer_exec', { command: 'true' })
    check('a computer that is gone is said so, then forgotten', gone.ok === false && /no longer exists/.test(gone.text) && k.host.store.get().computers.length === 0, gone)
    check('and the next command starts a new one', (await k.use('computer_exec', { command: 'true' })).ok === true)
    const tried = await k.route('try', { id: saved.id })
    check('« Try it » starts a computer, reads it and stops it', tried.ok === true && typeof tried.facts.seconds === 'number' && fake.computers.size === 1, tried)

    fake.fail((req, res) => { res.writeHead(302, { location: 'http://127.0.0.1:1/' }); res.end(); return true })
    check('a redirect is refused: the key would follow it', (await k.route('check', { id: saved.id })).error === 'redirect')
    fake.fail((req, res) => { res.writeHead(200); res.end('<html>hello</html>'); return true })
    check('a web page is not a server', (await k.route('check', { id: saved.id })).error === 'not_this_service')
    fake.fail()
    const removed = await k.route('remove', { id: saved.id })
    check('removing a server stops its computers and forgets its key', removed.stopped === true && fake.computers.size === 0 && credentials.kept.size === 0 && Object.keys(k.host.store.get().chosenBySession).length === 0)
  } finally { fake.close(); rmSync(dir, { recursive: true, force: true }) }
}

console.log('\nwhat a computer is made of')
const f = readFacts('dir=/workspace\ncpu=32\nquota=800000 100000\nmem=131072000\ncap=68719476736\ngpu=NVIDIA A10G, 24564 MiB;')
check('the limits of the computer count, not those of the machine under it', f.cpu === 8 && f.memoryGb === 64 && f.gpu === 'NVIDIA A10G, 24564 MiB', f)
check('nothing readable is « not known », not zero', readFacts('dir=/w\ncpu=\nmem=\ngpu=').cpu === null)

console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
