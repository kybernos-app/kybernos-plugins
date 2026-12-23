// Fixed workload, shipped by the test supervisor. No source code or commands from callers.
const fs = require('node:fs')
const os = require('node:os')
const assert = require('node:assert/strict')
const read = path => fs.readFileSync(path, 'utf8').trim()
assert.equal(process.getuid(), 21001)
assert.equal(process.getgid(), 21001)
assert(/^CapEff:\s+0+$/m.test(read('/proc/self/status')))
assert(/^NoNewPrivs:\s+1$/m.test(read('/proc/self/status')))
assert(Object.keys(os.networkInterfaces()).every(name => name === 'lo'))
assert.equal(read('/sys/fs/cgroup/memory.max'), String(256 * 1024 * 1024))
assert.equal(read('/sys/fs/cgroup/pids.max'), '48')
const [quota, period] = read('/sys/fs/cgroup/cpu.max').split(' ').map(Number)
assert.equal(quota / period, 0.5)
assert(fs.statfsSync('/').blocks > 0)
assert(read('/proc/self/mountinfo').split('\n').some(line => line.split(' ')[4] === '/' && line.split(' ')[5].split(',').includes('ro')))
assert(!fs.existsSync('/var/run/docker.sock'))
assert(!fs.existsSync('/tmp/mission'))
fs.writeFileSync('/tmp/mission', 'running', {flag: 'wx'})
process.stdout.write('READY\n')
const lines = require('node:readline').createInterface({input:process.stdin})
let phase = 0
let summary
lines.on('line', line => {
  if (phase === 0) {
    const states = JSON.parse(line)
    assert(Array.isArray(states) && states.length <= 1000 && states.every(s => ['planned','in_progress','done'].includes(s)))
    summary = {total:states.length, completed:states.filter(s => s === 'done').length}
    phase++
    process.stdout.write('COMPUTED\n')
  } else {
    assert.equal(phase++, 1)
    assert.equal(line, 'RELEASE')
    process.stdout.write(JSON.stringify(summary)+'\n')
    lines.close()
  }
})
