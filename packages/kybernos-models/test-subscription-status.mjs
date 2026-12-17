import assert from 'node:assert/strict'
import { subscriptionStatus } from './subscription-status.mjs'

const disconnected = { installed: true, connected: false, plan: '', models: [], quotas: [] }
const commands = []
const fixture = replies => async (binary, args, options) => {
  const command = [binary, ...args].join(' ')
  commands.push(command)
  assert.equal(options.shell, false)
  assert.ok(options.timeout > 0 && options.timeout <= 10000)
  assert.ok(options.maxBuffer <= 65536)
  assert.ok(!Object.keys(options.env).some(k => /KEY|TOKEN|SECRET/.test(k)))
  const value = replies[command]
  if (value instanceof Error) throw value
  return { stdout: value, stderr: 'private' }
}
const claude = data => subscriptionStatus('claude-local', fixture({ 'claude auth status --json': JSON.stringify(data) }))
const signedIn = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max', email: 'private' }
const status = await claude(signedIn)
assert.equal(status.connected, true)
assert.equal(status.plan, 'Max')
assert.deepEqual(status.quotas, [])
assert.deepEqual(status.models.map(m => m.id), ['sonnet', 'opus', 'haiku'])
assert.ok(status.models.every(m => m.name.includes('alias')))
const authRunner = fixture({ 'claude auth status --json': JSON.stringify(signedIn) })
const discovered = await subscriptionStatus('claude-local', authRunner, async () => [{ id: 'claude-sonnet-5~high', name: 'Sonnet 5 (High)' }])
assert.equal(discovered.models[0].name, 'Sonnet 5 (High) · Anthropic')
assert.deepEqual(discovered.models.slice(1), status.models)
assert.deepEqual(await subscriptionStatus('claude-local', authRunner, async () => { throw new Error('offline') }), status)
assert.ok(!JSON.stringify(status).includes('private'))
assert.equal((await claude({ ...signedIn, subscriptionType: 'private' })).plan, '')
for (const override of [{ loggedIn: false }, { authMethod: 'apiKey' }, { apiProvider: 'bedrock' }]) {
  assert.deepEqual(await claude({ ...signedIn, ...override }), disconnected)
}
const missing = Object.assign(new Error('private'), { code: 'ENOENT' })
for (const result of [missing, new Error('private'), '{broken']) {
  assert.deepEqual(await subscriptionStatus('claude-local', fixture({ 'claude auth status --json': result })), { ...disconnected, installed: result !== missing })
}
const gemini = 'gemini-4-neon-low\tGemini 4 Neon (Low)'
const catalog = [gemini, gemini, 'claude-opus-5-5-high\tClaude Opus 5.5 (High)', 'claude-unsafe\tGemini Fake', 'gemini-unsafe\tGemini <script>', 'private'].join('\r\n')
const usage = [
  'Gemini Models\tWeekly Limit Remaining\t0%\t2026-12-21T00:35:16Z',
  'Gemini Models\tFive Hour Limit Remaining\t100%\t',
  'Claude and GPT models\tWeekly Limit Remaining\t70%\t',
  'Gemini Models\tWeekly Limit Remaining\t101%\tprivate'
].join('\n')
const agy = (models, limits) => subscriptionStatus('agy-local', fixture({ 'agy models': models, 'agy usage': limits }))
assert.deepEqual(await agy(catalog, usage), {
  installed: true, connected: true, plan: '', models: [{ id: 'gemini-4-neon-low', name: 'Gemini 4 Neon (Low)' }, { id: 'claude-opus-5-5-high', name: 'Claude Opus 5.5 (High) · Google' }],
  quotas: [{ group: 'Gemini', label: 'Weekly', remainingPct: 0, resetAt: '2026-12-21T00:35:16Z' }, { group: 'Gemini', label: '5-hour', remainingPct: 100, resetAt: null }, { group: 'Claude / GPT', label: 'Weekly', remainingPct: 70, resetAt: null }]
})
assert.deepEqual(await agy('Sign in required', usage), disconnected)
assert.deepEqual(await agy(missing, missing), { ...disconnected, installed: false })
assert.deepEqual((await agy(gemini, new Error('private'))).quotas, [])
assert.equal((await agy(Array.from({ length: 70 }, (_, i) => `gemini-${i}\tGemini ${i}`).join('\n'), '')).models.length, 64)
await assert.rejects(subscriptionStatus('other', fixture({})), TypeError)
assert.deepEqual([...new Set(commands)], ['claude auth status --json', 'agy models', 'agy usage'])
console.log('subscription status: OK')
