// The pure part of the Session panel tools: provider names, the jobs that call a provider, the words of a failure.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../sources/kybernos-plugin-client/25b-panel-tools.js', import.meta.url), 'utf8')
const block = src.slice(src.indexOf('// KB-PANEL-TOOLS-PURE-BEGIN'), src.indexOf('// KB-PANEL-TOOLS-PURE-END'))
const { name, job, failure } = new Function(block + '\nreturn { name: kbProviderNameOf, job: kbJobProviderOf, failure: kbFailureText }')()

assert.equal(name('claude-local', { claude: 'Max' }), 'Claude Max')
assert.equal(name('claude-local', {}), 'Claude subscription', 'the plan is not known yet')
assert.equal(name('openai-codex', { chatgpt: '' }), 'ChatGPT subscription')
assert.equal(name('my-own_route', null), 'My Own Route')
assert.equal(name('', null), '')

const bash = (label) => job({ kind: 'bash', label })
for (const [label, provider] of [
  ['claude -p "review this"', 'claude-local'],
  ['cd /tmp/x && FOO=1 timeout 900 /opt/bin/claude --print', 'claude-local'],
  ['nohup codex exec "fix it" > out.log', 'openai-codex'],
  ['cat prompt.txt | gemini', 'gemini'],
]) assert.equal(bash(label), provider, label)
for (const label of ['node run-tests.mjs', 'cat ~/.claude/settings.json', 'git commit -m "claude"', 'ls /srv/codex', 'grep claude notes.md', '']) assert.equal(bash(label), '', label)
assert.equal(job({ kind: 'claude-code', label: 'Review' }), 'claude-local', 'a job that is a provider by its kind')
assert.equal(job(null), '')

assert.equal(failure('400: {"message":"Credit too low.","type":"x"}'), 'Credit too low. (400)')
assert.equal(failure('{"error":{"message":"No key"}}'), 'No key')
assert.equal(failure('401 {broken'), '401 {broken')
assert.equal(failure('plain words'), 'plain words')

assert.match(src, /window\.CSS\.escape/, 'the bundle has a CSS constant of its own')
console.log('✓ panel tools: provider names, provider jobs, failure words')
