// A ratchet on the installed skills folder: what cannot be tested may only shrink, never grow. The skills kept in this repository
// (skills/) are held to the rule itself, with no baseline, on every machine.
//
//   node scripts/test-skills-ratchet.mjs            # the checks
//   node scripts/test-skills-ratchet.mjs --update   # rewrite scripts/skills-ratchet-baseline.json from the folder as it is
//
// Decision of 2026-11-01 (docs/dev/skills-vs-plugins.md): a creation enters the catalogue as a skill only when it carries an
// executable script and a use counter. Until the counter exists, this file holds two numbers that may not get worse:
//  - R1  a skill with no executable in its folder is a notice of nothing: 85 of the 91 installed on 2026-11-01. The prop is
//        that the script is the product and the skill is its manual, and that "a skill does not break at test time" is true
//        because nothing tests it. A new one is a document, not a skill: keep it out of the folder.
//        A notice accepted from the Skills page lands in the same folder. Since 2026-12-09 (owner's decision) R1 and R2 only
//        WARN about the installed folder: it is the person's own, any skill they or a session install there used to stop every
//        promotion of the app. The repository's own skills (R3, R4) stay hard checks. KB_SKILLS_STRICT=1 makes R1/R2 fail again.
//  - R2  a skill that names a tool only this harness provides (read_image, subagent, kybernos_dashboard, creer_slides,
//        modeliser, creer_motion) is a plugin client written in prose: it cannot run on another harness, and no test of the
//        498 in this repo sees it. The prop that skills are portable is measured here, and it is false for 13 of 91.
//  - R3  a skill of the repository has its SKILL.md, a script, and a test of it that the gate runs (scripts/run-all-tests.mjs).
//  - R4  a skill of the repository names no harness-only tool.
// The baseline holds names, not a total: a rename shows up as one name in and one name out, which is what the reviewer reads.
// A name that leaves the baseline is free and is reported, so the ceiling gets lowered instead of forgotten.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

// KB_SKILLS_ROOT points the scan at another folder (to prove a check fails on a tree that has the defect).
const HERE = dirname(fileURLToPath(import.meta.url))
const SKILLS = process.env.KB_SKILLS_ROOT || join(homedir(), '.dsh', 'skills')
// KB_REPO_SKILLS_ROOT does the same for the repository's own skills.
const REPO_SKILLS = process.env.KB_REPO_SKILLS_ROOT || join(HERE, '..', 'skills')
const BASELINE = join(HERE, 'skills-ratchet-baseline.json')
const UPDATE = process.argv.includes('--update')
const STRICT = process.env.KB_SKILLS_STRICT === '1'

// Tools this harness registers and no other one does. A skill that calls one of them is not a procedure: it is a client.
// The list is deliberately short and named: it is the coupling that was measured on 2026-11-01, not every DSH-adjacent word.
const HARNESS_TOOLS = ['read_image', 'subagent', 'kybernos_dashboard', 'creer_slides', 'creer_motion', 'modeliser']

const dirsOf = (root) => {
  try { return readdirSync(root).filter((n) => { try { return statSync(join(root, n)).isDirectory() } catch (e) { return false } }).sort() } catch (e) { return [] }
}

/** The runnable files of a skill folder, two levels deep, by their path inside the folder. */
const runnableOf = (root, name) => {
  const walk = (dir, rel, depth) => {
    let entries
    try { entries = readdirSync(dir) } catch (e) { return [] }
    return entries.flatMap((e) => {
      const full = join(dir, e)
      let st
      try { st = statSync(full) } catch (err) { return [] }
      if (st.isDirectory()) return depth > 0 ? walk(full, rel + e + '/', depth - 1) : []
      return /\.(mjs|cjs|js|py|sh)$/.test(e) ? [rel + e] : []
    })
  }
  return walk(join(root, name), '', 1)
}

/** The text of the skill: its SKILL.md, else every markdown file of the folder. Empty when it holds no text at all. */
const textOf = (root, name) => {
  const read = (f) => { try { return readFileSync(join(root, name, f), 'utf8') } catch (e) { return null } }
  const main = read('SKILL.md')
  if (main !== null) return main
  const md = readdirSync(join(root, name)).filter((f) => /\.md$/i.test(f))
  return md.map(read).filter((t) => t !== null).join('\n')
}

const namesHarnessTool = (text) => HARNESS_TOOLS.some((tool) => new RegExp('\\b' + tool + '\\b').test(text))

let count = 0
const failed = []
const ok = (label, fn) => {
  try { fn(); count += 1; console.log('ok  ', label) } catch (e) { failed.push(label); console.log('FAIL', label, '-', String(e.message).split('\n')[0].slice(0, 200)) }
}
// R1/R2 look at the person's installed folder: a finding is said, not failed, unless KB_SKILLS_STRICT=1.
const warns = []
const advise = (label, fn) => {
  if (STRICT) return ok(label, fn)
  try { fn(); count += 1; console.log('ok  ', label) } catch (e) { warns.push(label); console.log('WARN', label, '-', String(e.message).split('\n')[0].slice(0, 200)) }
}
const finish = (scanned) => {
  console.log('\n' + count + ' tests passed' + (failed.length > 0 ? ', ' + failed.length + ' failed' : '') + (warns.length > 0 ? ', ' + warns.length + ' warning(s) on the installed folder' : '') + ' — ' + scanned)
  process.exit(failed.length > 0 ? 1 : 0)
}

const own = dirsOf(REPO_SKILLS)
ok('R3: each skill of the repository has its SKILL.md, a script and a test of it (skills/<name>/scripts/test*.mjs)', () => {
  const bare = own.filter((n) => {
    const files = runnableOf(REPO_SKILLS, n)
    const test = (f) => /^scripts\/test[^/]*\.mjs$/.test(f)
    return !existsSync(join(REPO_SKILLS, n, 'SKILL.md')) || !files.some(test) || !files.some((f) => !test(f))
  })
  assert.deepEqual(bare, [], 'incomplete: ' + bare.join(', '))
})
ok('R4: no skill of the repository names a harness-only tool', () => {
  const tied = own.filter((n) => namesHarnessTool(textOf(REPO_SKILLS, n)))
  assert.deepEqual(tied, [], 'named in: ' + tied.join(', '))
})

// An installed skills folder may not exist at all (CI, a fresh machine): a skip, not a pass, and never a red file.
if (!existsSync(SKILLS) || !statSync(SKILLS).isDirectory()) {
  console.log('SKIPPED: no skills folder at ' + SKILLS + ' — the installed skills were not checked')
  finish(own.length + ' skills of the repository')
}

const dirs = dirsOf(SKILLS)
const prose = dirs.filter((n) => runnableOf(SKILLS, n).length === 0)
const coupled = dirs.filter((n) => namesHarnessTool(textOf(SKILLS, n)))

if (UPDATE) {
  const body = {
    note: 'Written by scripts/test-skills-ratchet.mjs --update. A name may leave this file at any time; it may only enter it in a reviewed diff.',
    prose,
    coupled,
    harnessTools: HARNESS_TOOLS
  }
  writeFileSync(BASELINE, JSON.stringify(body, null, 2) + '\n')
  console.log('baseline written: ' + prose.length + ' prose, ' + coupled.length + ' harness-coupled, from ' + dirs.length + ' skills')
  process.exit(0)
}

if (!existsSync(BASELINE)) {
  console.log('FAIL: no ' + BASELINE + ' — run with --update once, and read the diff')
  process.exit(1)
}
const base = JSON.parse(readFileSync(BASELINE, 'utf8'))

advise('R1: no skill is added without an executable (a notice of nothing is a document, not a skill)', () => {
  const fresh = prose.filter((n) => !(base.prose || []).includes(n))
  assert.deepEqual(fresh, [], 'added: ' + fresh.join(', ') + ' — give it a script, or do not put it in the skills folder')
})

advise('R2: no skill starts naming a tool only this harness provides (it would stop being portable, and nothing here tests it)', () => {
  const fresh = coupled.filter((n) => !(base.coupled || []).includes(n))
  assert.deepEqual(fresh, [], 'added: ' + fresh.join(', ') + ' — write the procedure so it names the job, not the tool')
})

{
  // not a check: what the baseline could shed today, said once so that the ceiling gets lowered
  const shed = []
  const goneProse = (base.prose || []).filter((n) => !prose.includes(n))
  const goneCoupled = (base.coupled || []).filter((n) => !coupled.includes(n))
  if (goneProse.length > 0) shed.push(goneProse.length + ' prose (' + goneProse.slice(0, 3).join(', ') + (goneProse.length > 3 ? ', …' : '') + ')')
  if (goneCoupled.length > 0) shed.push(goneCoupled.length + ' coupled (' + goneCoupled.slice(0, 3).join(', ') + (goneCoupled.length > 3 ? ', …' : '') + ')')
  if (shed.length > 0) console.log('note: the baseline holds what is gone (' + shed.join('; ') + '): node scripts/test-skills-ratchet.mjs --update lowers it')
}

finish(own.length + ' skills of the repository, ' + dirs.length + ' installed skills scanned at ' + SKILLS)
