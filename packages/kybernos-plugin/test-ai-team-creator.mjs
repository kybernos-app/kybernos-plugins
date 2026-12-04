// The skill the « Create with AI » button of the Agent Teams page starts (`/skill-ai-team-creator`, client.js) is shipped by this plugin, and
// the tool it calls is registered by it: before 2026-12-04 the skill lived only in one person's DSH home, so the button started an unknown
// command on every other machine, and its curl to /kybernos/create was refused by the route's own guards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const index = readFileSync(join(here, 'index.js'), 'utf8')
const client = readFileSync(join(here, 'client.js'), 'utf8')
const skill = readFileSync(join(here, 'skills', 'ai-team-creator', 'SKILL.md'), 'utf8')
let n = 0
const check = (what, fn) => { fn(); n++; console.log('  ✓ ' + what) }

check('the button starts the skill this plugin ships', () => {
  assert.match(client, /'\/skill-ai-team-creator /)
  const shipped = /const KB_SHIPPED_SKILLS = \[([^\]]*)\]/.exec(index)
  assert.ok(shipped !== null)
  assert.match(shipped[1], /'ai-team-creator'/)
})

check('the skill is named as its folder and says when to load it', () => {
  const head = /^---\n([\s\S]*?)\n---\n/.exec(skill)
  assert.ok(head !== null, 'front matter')
  assert.match(head[1], /^name: ai-team-creator$/m)
  assert.match(head[1], /^description: \S/m)
  assert.match(head[1], /^whenToUse: \S/m)
})

check('the skill calls the tool the plugin registers, never the page route or a file of its own', () => {
  assert.match(skill, /`kybernos_create_team`/)
  assert.match(index, /name: 'kybernos_create_team'/)
  assert.doesNotMatch(skill, /curl /)
  assert.doesNotMatch(skill, /127\.0\.0\.1/)
})

check('no built-in model: a role names one only when the person asked', () => {
  assert.doesNotMatch(skill, /ollama|glm-|deepseek|kimi|gpt-|claude-/i)
})

check('the tool writes through createKyber into the person\'s own folder', () => {
  const at = index.indexOf("name: 'kybernos_create_team'")
  const body = index.slice(at, at + 3000)
  assert.match(body, /await createKyber\(\{/)
  assert.match(body, /home: true/)
})

console.log('\n' + n + ' checks passed')
