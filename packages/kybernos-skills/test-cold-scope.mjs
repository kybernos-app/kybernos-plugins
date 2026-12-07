#!/usr/bin/env node
/** « Mine » with no live agent (bug of 2026-12-07 on the development install): the list was EMPTY although ~/.dsh/skills held 25 skills.
 *  With no session and no live agent, the catalogue asks the default preset for its mount key, without which DSH's registry reads only its
 *  global layer (no provider, no skill). The code asked `agentPresets.standingKeyFor`, which no engine since 0.2.2 has: they offer
 *  `acquireScope(id)`, a lease `{ key, [Symbol.asyncDispose] }`. This test plays an engine shaped like 0.2.3-alpha.4 (a fake registry that
 *  answers only for the preset's key) and checks the list, the lease being given back, and the older seam still working.
 *
 *  Usage: node packages/kybernos-skills/test-cold-scope.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const home = mkdtempSync(join(tmpdir(), 'kb-cold-scope-'))
const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, DSH_HOME: process.env.DSH_HOME }
process.env.HOME = home
process.env.USERPROFILE = home
process.env.DSH_HOME = join(home, '.dsh')
const dshSkills = join(home, '.dsh', 'skills')
const names = ['frontend-design', 'shop-brief']
for (const n of names) {
  mkdirSync(join(dshSkills, n), { recursive: true })
  writeFileSync(join(dshSkills, n, 'SKILL.md'), '---\nname: ' + n + '\ndescription: "d"\n---\n\n# ' + n + '\n')
}

// DSH's registry: only the preset's scope carries the filesystem provider; any other scope (undefined included) sees nothing.
const KEY = { preset: 'default' }
const registry = {
  async snapshot ({ scope }) {
    if (scope !== KEY) return { skills: [], complete: true }
    return { skills: names.map((n) => ({ name: n, path: join(dshSkills, n, 'SKILL.md'), source: 'user-dsh', description: 'd' })), complete: true }
  }
}
const ctxWith = (presets) => ({ get: (name) => name === 'skills' ? registry : name === 'agentPresets' ? presets : undefined })

try {
  const mod = await import('./index.js')
  const config = { home }

  // 1. the engine of today: acquireScope only, and the lease must be given back.
  let held = 0
  let asked = 0
  const leasing = {
    async acquireScope (id) {
      assert.equal(id, undefined, 'the default preset is asked for')
      asked += 1
      held += 1
      let gone = false
      return { key: KEY, [Symbol.asyncDispose]: async () => { if (!gone) { gone = true; held -= 1 } } }
    }
  }
  const cat = await mod.catalogueOf(ctxWith(leasing), config)
  assert.deepEqual(cat.skills.map((s) => s.name).sort(), names, JSON.stringify(cat.skills))
  assert.ok(cat.skills.every((s) => s.writable === true && s.active === true))
  ok('with no live agent, « Mine » lists the skills of ~/.dsh/skills through the preset lease (acquireScope)')
  assert.equal(asked, 1)
  assert.equal(held, 0, 'the lease is disposed after the read')
  ok('the preset lease is given back once the snapshot is read')

  // 2. a snapshot that throws still gives the lease back.
  const broken = { get: (name) => name === 'skills' ? { snapshot: async () => { throw new Error('boom') } } : name === 'agentPresets' ? leasing : undefined }
  await assert.rejects(mod.catalogueOf(broken, config), /boom/)
  assert.equal(held, 0)
  ok('a failing snapshot does not leak the lease')

  // 3. an older engine: standingKeyFor still works.
  const older = { async standingKeyFor () { return KEY } }
  assert.deepEqual((await mod.catalogueOf(ctxWith(older), config)).skills.map((s) => s.name).sort(), names)
  ok('an engine that only has standingKeyFor still gets its list')

  // 4. no preset service at all: an empty list, no throw (the host's global layer).
  assert.deepEqual((await mod.catalogueOf(ctxWith(undefined), config)).skills, [])
  ok('with no preset service, the list is empty and nothing throws')
} finally {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  rmSync(home, { recursive: true, force: true })
}
console.log('\n' + pass + ' checks passed')
