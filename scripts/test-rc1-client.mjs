import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = name => readFileSync(new URL(`../packages/${name}/client.js`, import.meta.url), 'utf8')
const main = source('kybernos-plugin')
const slash = source('kybernos-slash')
const composio = source('kybernos-composio')
assert.doesNotMatch(composio, /inject: \['timer'/, 'Composio must not require a timer it never calls')
const helpers = main.slice(main.indexOf('const kbScope ='), main.indexOf('const kbListDir ='))
const list = main.slice(main.indexOf('const kbListDir =')).split('\n}')[0] + '\n}'
const dependencies = main.match(/inject: (\[[^\n]+['"]uiWorkspace['"]\])/)[1]
const timer = main.match(/const timerSvc = (.*)/)[1]
const retry = slash.match(/const timer = ctxRef !== null \? (.*) : null/)[1]
for (const [version, modern] of [['0.3.0-rc.3', false], ['0.4.0-alpha.1', false], ['0.4.0-rc.1', true], ['0.4.0', true]]) {
  const service = modern ? 'std:timer' : 'timer'
  const ctx = { get: key => key === service ? 'active' : undefined }
  const scope = { window: { __DSH_BOOT__: { release: { version } } }, ctx, ctxRef: ctx, kbSid: 's' }
  const result = vm.runInNewContext(`${helpers}\n${list}\n;({ kbReadText, kbListDir, inject: ${dependencies}, timer: ${timer}, retry: ${retry} })`, scope)
  assert.ok(result.inject.includes(service))
  assert.equal(result.timer, 'active')
  assert.equal(result.retry, 'active')
  const expected = modern ? { path: '/test' } : '/test'
  const calls = []
  const wf = { read: async (...args) => { calls.push(args.slice(0, 2)); return { text: 'ok' } }, list: async (...args) => { calls.push(args); return [] } }
  assert.equal(await result.kbReadText(wf, '/test'), 'ok')
  await result.kbListDir(wf, '/test')
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['s', expected], ['s', expected]])
  console.log(version, 'timer, slash, read, list OK')
}
