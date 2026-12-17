import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { discoverClaudeModels, claudeModelArgs } from './claude-catalog.mjs'

const env = { PATH: '/bin', HOME: '/tmp', ANTHROPIC_API_KEY: 'private', NODE_OPTIONS: 'private' }
const success = (models, apiProvider = 'firstParty') => JSON.stringify({
  type: 'control_response', response: { subtype: 'success', request_id: 'catalog', response: { models, account: { apiProvider, email: 'private' } } }
})
const opus = { value: 'opus[1m]', resolvedModel: 'claude-opus-4-8[1m]', supportsEffort: true, supportedEffortLevels: ['low', 'high', 'high', 'private'] }

async function probe (answer) {
  let call, input = ''
  const found = await discoverClaudeModels(env, (bin, args, options, finish) => {
    call = { bin, args, options, files: readdirSync(options.cwd) }
    const stdin = new PassThrough()
    stdin.on('data', chunk => { input += chunk })
    stdin.once('finish', () => answer instanceof Error ? finish(answer) : finish(null, answer))
    return { stdin }
  })
  const { bin, args, options, files } = call
  assert.equal(bin, 'claude')
  assert.equal(options.shell, false)
  assert.ok(!Object.values(options.env).includes('private'))
  assert.ok(options.timeout > 0 && options.timeout <= 8000 && options.maxBuffer <= 131072)
  assert.deepEqual(files, [])
  assert.ok(!existsSync(options.cwd))
  assert.ok(!args.includes('--model'))
  for (const flag of ['--input-format', '--output-format']) assert.equal(args[args.indexOf(flag) + 1], 'stream-json')
  for (const flag of ['--tools', '--setting-sources']) assert.equal(args[args.indexOf(flag) + 1], '')
  for (const flag of ['--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']) assert.ok(args.includes(flag))
  assert.deepEqual(JSON.parse(input), { type: 'control_request', request_id: 'catalog', request: { subtype: 'initialize' } })
  return found
}

test('only official resolved versions and supported efforts, never raw metadata or duplicate defaults', async () => {
  const found = await probe(success([{ ...opus, value: 'default' }, opus,
    { resolvedModel: 'claude-sonnet-5', displayName: 'private', supportsEffort: true, supportedEffortLevels: ['xhigh', 'medium', 'max'] },
    { resolvedModel: 'claude-haiku-4-5-20251001', supportedEffortLevels: ['high'] },
    { resolvedModel: 'claude-opus-5 --help' }, { resolvedModel: 'claude-haiku-4-private' }, { value: 'haiku' }, null]))
  assert.equal(found.length, 8)
  assert.deepEqual(found[1], { id: 'claude-opus-4-8[1m]~low', name: 'Claude Opus 4.8 [1M] · Low' })
  assert.equal(found.at(-1).name, 'Claude Haiku 4.5 (20251001)')
  assert.ok(found.every(m => claudeModelArgs(m.id)))
  assert.ok(!JSON.stringify(found).includes('private'))
})

test('bounded discovery and safe fallback on protocol errors, process failure and third-party accounts', async () => {
  for (const data of ['', 'private', '{}', new Error('private'), success([opus], 'bedrock'), success([opus]).replace('catalog', 'other'), success({})]) assert.deepEqual(await probe(data), [])
  assert.equal((await probe(success(Array.from({ length: 75 }, (_, i) => ({ value: 'claude-opus-' + i }))))).length, 60)
})
