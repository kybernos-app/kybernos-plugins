import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runBot } from './meeting-bot.mjs'

const root = mkdtempSync(join(tmpdir(), 'meeting-launch-'))
const old = process.env.TMPDIR
const count = process.listenerCount('exit')
try {
  process.env.TMPDIR = root
  for (const [label, chrome] of [['missing', join(root, 'missing-browser')], ['invalid', 'bad\0path']]) {
    const out = join(root, label)
    const logs = []
    await runBot({ url: 'http://127.0.0.1:12345/', chrome, out, log: line => logs.push(line) })
    const status = JSON.parse(readFileSync(join(out, 'status.json'), 'utf8'))
    assert.equal(status.state, 'error')
    assert.equal(status.bot.step, 'no-chrome')
    assert.equal(logs.length, 1)
    assert.ok(!JSON.stringify([status, logs]).includes(chrome))
    assert.deepEqual(readdirSync(root).filter(n => n.startsWith('kb-bot-')), [])
    assert.equal(process.listenerCount('exit'), count)
    console.log('PASS', label, status.error)
  }
} finally {
  if (old === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = old
  rmSync(root, { recursive: true, force: true })
}
