#!/usr/bin/env node
/** The Kybernos skill catalogue, the disk half (index.js): installing a skill the server published, checked against its content hash, and the
 *  revocation list switching off what the server revoked. On a throw-away HOME; nothing here touches the user's real ~/.dsh or ~/.agents.
 *
 *  Usage: node packages/kybernos-skills/test-catalogue.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { skillVersion } from './team-skills.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const skillMd = (name, description = 'A catalogue skill') => '---\nname: ' + name + '\ndescription: "' + description + '"\n---\n\n# ' + name + '\n'

const home = mkdtempSync(join(tmpdir(), 'kb-catalogue-'))
const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, DSH_HOME: process.env.DSH_HOME }
process.env.HOME = home
process.env.USERPROFILE = home
process.env.DSH_HOME = join(home, '.dsh')
const dshSkills = join(home, '.dsh', 'skills')
mkdirSync(dshSkills, { recursive: true })
try {
  const mod = await import('./index.js')
  const config = { home }
  const ctx = { get: () => undefined }
  const files = [{ path: 'SKILL.md', content: skillMd('pdf-tidy') }, { path: 'examples/one.md', content: 'é\n' }]
  const hash = skillVersion(files)
  const ids = { versionId: '11111111-2222-4333-8444-555555555555', skillId: '66666666-7777-4888-9999-000000000000', source: 'acme/skills' }

  // 1. install
  const wrong = await mod.installCatalogueSkill({ ctx, name: 'pdf-tidy', contentHash: 'a'.repeat(64), files, config, ...ids })
  assert.equal(wrong.error, 'version_mismatch')
  assert.equal((await mod.installCatalogueSkill({ ctx, name: 'pdf-tidy', contentHash: 'nothex', files, config, ...ids })).error, 'version_mismatch')
  assert.equal(existsSync(join(dshSkills, 'pdf-tidy')), false)
  ok('files whose SHA-256 is not the content hash the catalogue published are refused, and nothing is written')

  const done = await mod.installCatalogueSkill({ ctx, name: 'pdf-tidy', contentHash: hash, files, config, ...ids })
  assert.equal(done.ok, true, JSON.stringify(done))
  for (const f of files) assert.equal(readFileSync(join(dshSkills, 'pdf-tidy', f.path), 'utf8'), f.content)
  const mark = mod.readCatalogueMark(join(dshSkills, 'pdf-tidy'))
  assert.deepEqual([mark.contentHash, mark.versionId, mark.skillId, mark.source, mark.revokedAt], [hash, ids.versionId, ids.skillId, ids.source, null])
  assert.deepEqual(readdirSync(dshSkills).filter((n) => n.startsWith('.')), [], 'no staging folder is left')
  ok('install writes the files byte for byte into ~/.dsh/skills, with a hidden mark naming the content hash, version and source')

  // 2. never over the person's own skill; an untouched catalogue install may be updated
  mkdirSync(join(dshSkills, 'mine'), { recursive: true })
  writeFileSync(join(dshSkills, 'mine', 'SKILL.md'), skillMd('mine', 'my own'))
  const mineFiles = [{ path: 'SKILL.md', content: skillMd('mine') }]
  assert.equal((await mod.installCatalogueSkill({ ctx, name: 'mine', contentHash: skillVersion(mineFiles), files: mineFiles, config, replace: true, ...ids })).error, 'exists')
  assert.equal(readFileSync(join(dshSkills, 'mine', 'SKILL.md'), 'utf8'), skillMd('mine', 'my own'))
  ok('a skill of the same name that did not come from the catalogue is never replaced, even when asked')

  const v2 = [{ path: 'SKILL.md', content: skillMd('pdf-tidy', 'Version two') }]
  assert.equal((await mod.installCatalogueSkill({ ctx, name: 'pdf-tidy', contentHash: skillVersion(v2), files: v2, config, ...ids })).error, 'exists', 'no replace without asking')
  const updated = await mod.installCatalogueSkill({ ctx, name: 'pdf-tidy', contentHash: skillVersion(v2), files: v2, config, replace: true, ...ids })
  assert.equal(updated.ok, true, JSON.stringify(updated))
  assert.equal(mod.readCatalogueMark(join(dshSkills, 'pdf-tidy')).contentHash, skillVersion(v2))
  assert.equal(existsSync(join(dshSkills, 'pdf-tidy', 'examples')), false, 'the old version is gone whole')
  writeFileSync(join(dshSkills, 'pdf-tidy', 'SKILL.md'), skillMd('pdf-tidy', 'Edited by hand'))
  assert.equal((await mod.installCatalogueSkill({ ctx, name: 'pdf-tidy', contentHash: hash, files, config, replace: true, ...ids })).error, 'modified')
  assert.equal(readFileSync(join(dshSkills, 'pdf-tidy', 'SKILL.md'), 'utf8'), skillMd('pdf-tidy', 'Edited by hand'))
  ok('an untouched catalogue install is updated when asked; one edited by hand is left as it is (modified)')

  // 3. revocations
  const other = [{ path: 'SKILL.md', content: skillMd('csv-check') }]
  assert.equal((await mod.installCatalogueSkill({ ctx, name: 'csv-check', contentHash: skillVersion(other), files: other, config, ...ids })).ok, true)
  const none = mod.applyCatalogueRevocations({ ctx, hashes: [], config })
  assert.deepEqual(none.disabled, [])
  const swept = mod.applyCatalogueRevocations({ ctx, hashes: [skillVersion(other), skillVersion(mineFiles), 'junk'], config })
  assert.deepEqual(swept.disabled.map((d) => d.name), ['csv-check'])
  assert.equal(existsSync(join(dshSkills, 'csv-check', 'SKILL.md')), false)
  assert.equal(existsSync(join(dshSkills, 'csv-check', 'SKILL.md.disabled')), true)
  assert.match(String(mod.readCatalogueMark(join(dshSkills, 'csv-check')).revokedAt), /^\d{4}-/)
  assert.equal(existsSync(join(dshSkills, 'mine', 'SKILL.md')), true, 'a skill without the catalogue mark is never touched, whatever its hash')
  ok('a revoked catalogue skill is switched off (renamed, not deleted) and its mark says when; other skills are never touched')

  writeFileSync(join(dshSkills, 'csv-check', 'SKILL.md'), readFileSync(join(dshSkills, 'csv-check', 'SKILL.md.disabled')))
  rmSync(join(dshSkills, 'csv-check', 'SKILL.md.disabled'))
  assert.deepEqual(mod.applyCatalogueRevocations({ ctx, hashes: [skillVersion(other)], config }).disabled, [])
  assert.equal(existsSync(join(dshSkills, 'csv-check', 'SKILL.md')), true)
  ok('a skill the person switched back on after its revocation is not switched off again by the next sweep')

  assert.equal(typeof mod.CATALOGUE_SEAM, 'symbol')
  assert.equal(mod.CATALOGUE_SEAM, Symbol.for('kybernos.skill-catalogue'))
  ok('the seam kybernos-cloud calls is Symbol.for(\'kybernos.skill-catalogue\')')
} finally {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  rmSync(home, { recursive: true, force: true })
}
console.log(pass + ' verifications OK')
