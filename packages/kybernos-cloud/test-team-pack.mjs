// An AI Agent Team on its way to the cloud computer (team-pack.mjs, step 4): what is read of kyber.yml, what travels and what stays, the pack's digest, the first line of the mission,
// the unpacking on the computer, and the lead's instructions. Everything happens in a throw-away folder.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cloudRoles, hasTeam, leadLines, missingLine, missingTeamOf, packName, packTeam, readTeam, splitTeamLine, teamLine, unpackTeam } from './team-pack.mjs'

let passed = 0
const ok = (name) => { passed += 1; console.log('  ✓ ' + name) }
const here = dirname(fileURLToPath(import.meta.url))

const YML = `id: writers
name: "The Writers"
topology: pipeline
roles:
  - id: researcher
    role: scout
    provider: kybernos
    model: glm-5.3
    prompt: >-
      You find the facts. model: not-a-key
  - id: writer
    role: maker
    provider: ollama-cloud
    model: qwen-9
  - id: checker
skills:
  - house-style
  - kyber-routing
`
const put = (root, path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text) }

{
  const t = readTeam(YML)
  assert.equal(t.id, 'writers')
  assert.equal(t.name, 'The Writers')
  assert.deepEqual(t.roles, [{ id: 'researcher', kind: 'scout', provider: 'kybernos', model: 'glm-5.3' }, { id: 'writer', kind: 'maker', provider: 'ollama-cloud', model: 'qwen-9' }, { id: 'checker', kind: '', provider: '', model: '' }])
  assert.deepEqual(t.skills, ['house-style', 'kyber-routing'])
  assert.deepEqual(readTeam('skills: [a, "b", ../x]\nroles:\n- id: solo\n  model: m1\n').skills, ['a', 'b'])
  assert.equal(readTeam('roles:\n- id: solo\n  provider: kybernos\n  model: m1\n').roles[0].model, 'm1', 'a list at column 0 is read too')
  assert.deepEqual(cloudRoles(t.roles), [
    { id: 'researcher', kind: 'scout', provider: 'kybernos', model: 'glm-5.3', fellBack: false },
    { id: 'writer', kind: 'maker', provider: '', model: '', fellBack: true },
    { id: 'checker', kind: '', provider: '', model: '', fellBack: false },
  ], 'a role on a provider only the Mac has runs on the computer\'s default model; a role with no model is not a fallback')
  // Seen live 2026-12-09: a Kybernos role with no model was said to run « on the default model, its own is only on your Mac ».
  assert.deepEqual(cloudRoles([{ id: 'lead', kind: 'lead', provider: 'kybernos', model: '' }, { id: 'loose', kind: '', provider: '', model: 'm9' }]).map((r) => r.fellBack), [false, true], 'a Kybernos provider with no model is its own default; a model with no provider is not known here')
  ok('kyber.yml is read for its roles, models and skills; a Mac-only model falls back')
}

{
  const home = mkdtempSync(join(tmpdir(), 'kb-team-home-'))
  put(home, 'kybers/writers/kyber.yml', YML)
  put(home, 'kybers/writers/skills/own-skill/SKILL.md', '# own')
  put(home, 'kybers/writers/memory/lessons.jsonl', '{"secret":"memory"}')
  put(home, 'kybers/writers/sessions/s1.jsonl', 'log')
  put(home, 'kybers/writers/.kyber-ui.json', '{}')
  put(home, 'kybers/writers/notes.md', 'not part of the definition')
  put(home, 'kybers/writers/skills/own-skill/.env', 'API_KEY=1')
  put(home, 'kybers/writers/skills/own-skill/keys.md', 'token sk-abcdefghijklmnopqrstuvwxyz123456')
  put(home, 'skills/house-style/SKILL.md', '# house')
  put(home, 'skills/kyber-routing/SKILL.md', '# routing')
  put(home, 'skills/kyber-topology/SKILL.md', '# topology')
  put(home, 'skills/unrelated/SKILL.md', '# not named')
  const p = await packTeam({ home, id: 'writers', io: fsp })
  assert.equal(p.ok, true)
  assert.equal(p.name, 'The Writers')
  const body = JSON.parse(p.bytes.toString('utf8'))
  assert.deepEqual(body.files.map((f) => f.path).sort(), ['skills/house-style/SKILL.md', 'skills/kyber-routing/SKILL.md', 'skills/kyber-topology/SKILL.md', 'team/kyber.yml', 'team/skills/own-skill/SKILL.md'])
  assert.deepEqual(p.left.map((l) => l.why).sort(), ['secret'], 'a key in a skill stays; hidden files, memory, sessions and drafts are never even looked at')
  assert.equal(p.hash.length, 64)
  assert.equal((await packTeam({ home, id: 'writers', io: fsp })).hash, p.hash, 'the same team gives the same digest')
  assert.equal((await packTeam({ home, id: 'ghost', io: fsp })).error, 'team_unknown')
  assert.equal((await packTeam({ home, id: '../etc', io: fsp })).error, 'team_unknown')
  assert.equal((await packTeam({ home, id: 'default', io: fsp })).error, 'team_unknown')
  ok('the pack holds the definition and the skills it names, never memory, sessions, drafts or a secret, and its digest is stable')

  const computer = mkdtempSync(join(tmpdir(), 'kb-team-computer-'))
  put(computer, 'kybers/writers/memory/lessons.jsonl', 'kept')
  assert.equal(await hasTeam({ home: computer, id: 'writers', hash: p.hash, io: fsp }), false)
  assert.equal((await unpackTeam({ home: computer, bytes: p.bytes, hash: 'b'.repeat(64), io: fsp })).error, 'pack_digest', 'a pack whose digest does not match is not unpacked')
  const u = await unpackTeam({ home: computer, bytes: p.bytes, hash: p.hash, io: fsp })
  assert.deepEqual(u, { ok: true, id: 'writers', files: 5 })
  assert.equal(readFileSync(join(computer, 'kybers/writers/kyber.yml'), 'utf8'), YML)
  assert.equal(readFileSync(join(computer, 'skills/house-style/SKILL.md'), 'utf8'), '# house')
  assert.equal(readFileSync(join(computer, 'kybers/writers/memory/lessons.jsonl'), 'utf8'), 'kept', 'the team\'s memory on the computer is kept')
  assert.equal(await hasTeam({ home: computer, id: 'writers', hash: p.hash, io: fsp }), true)
  // A forged pack cannot write outside the team or the skills.
  const evil = Buffer.from(JSON.stringify({ format: 'kybernos-team-pack/1', id: 'writers', files: [{ path: 'team/kyber.yml', b64: Buffer.from('id: x').toString('base64') }, { path: 'team/../../evil', b64: 'eA==' }, { path: 'profiles/web/x', b64: 'eA==' }, { path: 'skills/../x', b64: 'eA==' }, { path: 'team/memory/x', b64: 'eA==' }] }))
  const forged = await unpackTeam({ home: computer, bytes: evil, hash: (await import('node:crypto')).createHash('sha256').update(evil).digest('hex'), io: fsp })
  assert.deepEqual(forged, { ok: true, id: 'writers', files: 1 })
  assert.equal(existsSync(join(computer, 'evil')) || existsSync(join(computer, 'profiles')), false)
  ok('the computer unpacks only a pack with the right digest, keeps the team\'s memory, and nothing lands outside the team and the skills')
}

{
  const line = teamLine('writers', 'c'.repeat(64))
  assert.deepEqual(splitTeamLine(line + '\nDo the thing'), { team: { id: 'writers', hash: 'c'.repeat(64) }, text: 'Do the thing' })
  assert.deepEqual(splitTeamLine('Do the thing\n' + line), { team: null, text: 'Do the thing\n' + line }, 'only a first line counts')
  assert.equal(missingTeamOf(missingLine('writers') + '\nsay it'), 'writers')
  assert.equal(missingTeamOf('nothing'), null)
  assert.equal(packName('writers'), 'kybernos-team-writers.json')
  const lines = leadLines({ home: '/data/dsh', id: 'writers', name: 'The Writers', roles: cloudRoles(readTeam(YML).roles) }).join('\n')
  assert.ok(lines.includes('/data/dsh/kybers/writers/kyber.yml'))
  assert.ok(lines.includes('- researcher (scout): provider kybernos, model glm-5.3') && lines.includes('- writer (maker): no model given'))
  assert.ok(/`description` to the role id exactly, and `name` too/.test(lines) && /same step/.test(lines))
  // A role of kind `lead` is the lead itself (Kaby on the computer): it is not listed among the sub-agents to start.
  const led = leadLines({ home: '/data/dsh', id: 'desk', name: 'Desk', roles: cloudRoles(readTeam('roles:\n  - id: boss\n    kind: lead\n  - id: helper\n    kind: subagent\n').roles) }).join('\n')
  assert.ok(/You are the role « boss » yourself/.test(led) && led.includes('- helper (subagent)') && !led.includes('- boss'))
  ok('the mission\'s first line names the team, a lost team is read from the answer, and the lead is told the roles and their models')
}

{
  assert.equal(readFileSync(join(here, 'team-pack.mjs'), 'utf8'), readFileSync(join(here, '../../services/computer-image/team-pack.mjs'), 'utf8'), 'services/computer-image/team-pack.mjs is the same file')
  ok('the computer image carries the same file, byte for byte')
}

console.log('\nteam-pack: ' + passed + ' groups of checks OK')
