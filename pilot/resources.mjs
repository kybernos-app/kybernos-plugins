// Cloud Business pilot — resource isolation between two throw-away DSH_HOME folders.
//
// Native modules, not look-alike files:
//   vault   packages/kybernos-vault/vault-store.mjs        openVault (AES-256-GCM, fail closed)
//   skills  packages/kybernos-skills/index.js              createSkill, packSkill
//   agents  packages/kybernos-cloud/team-pack.mjs          packTeam, unpackTeam, hasTeam, readTeam
//           packages/kybernos-plugin/agent-teams-prompt.mjs listTeams
//   memory  packages/kybernos-memory/lessons-store.mjs     addLesson, readLessons
//
// Limits this proof states instead of hiding:
//   · Agent Teams have no standalone exported creator (creation lives in the DSH plugin); the native
//     storage format kyber.yml is written as the fixture, then listed, read, packed and unpacked natively.
//   · Both homes run under the same OS user in one Node process. This is application-level isolation,
//     not an OS, sandbox or network tenant boundary.
//   · Vault keys are in memory only: no Keychain, Hands, relay or real credential store is touched.
//   · lessons-store reads KYBERNOS_MEMORY_KYBERS globally: the proof swaps it sequentially, not in parallel.
//
// Run standalone: node pilot/resources.mjs

import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as fsp from 'node:fs/promises'

import { openVault } from '../packages/kybernos-vault/vault-store.mjs'
import { newKey } from '../packages/kybernos-vault/vault-crypto.mjs'
import { configOf, createSkill, packSkill } from '../packages/kybernos-skills/index.js'
import { hasTeam, packTeam, readTeam, unpackTeam } from '../packages/kybernos-cloud/team-pack.mjs'
import { listTeams } from '../packages/kybernos-plugin/agent-teams-prompt.mjs'
import { addLesson, readLessons } from '../packages/kybernos-memory/lessons-store.mjs'

export const TEAM_ID = 'pilot-team'
export const SKILL_A = 'pilot-notes'
export const SKILL_B = 'pilot-notes-b'
const LESSON_A = 'Pilot A only: the synthetic invoice is fictional.'
const LESSON_B = 'Pilot B only: the synthetic warehouse is fictional.'
const FAKE_USER = 'pilot-a@example.invalid'
const FAKE_PASSWORD = 'synthetic-password-a'

const memoryKeyStore = (key) => ({ id: 'memory', configured: true, getKey: async () => Buffer.from(key) })

const teamYaml = (label) => [
  'id: ' + TEAM_ID,
  'name: "Pilot ' + label + '"',
  'mission: "Synthetic mission for the isolated resources proof."',
  'topology: pipeline',
  'roles:',
  '  - id: scout',
  '    role: scout',
  '    provider: kybernos',
  '    model: synthetic-model',
  'skills:',
  '  - ' + SKILL_A,
  '',
].join('\n')

const withMemoryHome = (dsh, fn) => {
  const prior = process.env.KYBERNOS_MEMORY_KYBERS
  process.env.KYBERNOS_MEMORY_KYBERS = join(dsh, 'kybers')
  try { return fn() } finally {
    if (prior === undefined) delete process.env.KYBERNOS_MEMORY_KYBERS
    else process.env.KYBERNOS_MEMORY_KYBERS = prior
  }
}

const makeHome = async (base, label) => {
  const dir = join(base, label)
  const dsh = join(dir, 'dsh-home')
  const osHome = join(dir, 'os-home')
  const vaultDir = join(dsh, 'kybernos', 'vault')
  mkdirSync(vaultDir, { recursive: true, mode: 0o700 })
  mkdirSync(osHome, { recursive: true })
  const key = newKey()
  const config = configOf({ home: osHome, dsh })
  const vault = await openVault({ dir: vaultDir, keyStore: memoryKeyStore(key) })
  return { label, dir, dsh, osHome, vaultDir, key, config, vault }
}

const makeSkill = async (home, name, marker) => {
  const made = await createSkill({
    root: join(home.dsh, 'skills'),
    name,
    description: 'Synthetic skill for the Cloud Business isolation proof',
    whenToUse: 'Only inside pilot/resources.mjs, on invented data.',
    body: '# ' + name + '\n\nSynthetic marker: ' + marker + '.\n',
    config: home.config,
  })
  return made
}

const errorText = (e) => {
  const code = e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code + ': ' : ''
  const message = e !== null && typeof e === 'object' && typeof e.message === 'string' ? e.message : String(e)
  return (code + message).slice(0, 240)
}

export async function proveIsolation () {
  const prefix = join(realpathSync(tmpdir()), 'kb-business-resources-')
  const base = mkdtempSync(prefix)
  const checks = []
  const check = async (name, fn) => {
    try {
      await fn()
      checks.push({ name, ok: true })
    } catch (e) {
      checks.push({ name, ok: false, detail: errorText(e) })
    }
  }

  // Any attempt to leave this machine fails the proof instead of quietly reaching the network.
  const realFetch = globalThis.fetch
  let fetchCalls = 0
  globalThis.fetch = () => {
    fetchCalls += 1
    throw new Error('network is forbidden in the resource proof')
  }

  let A
  let B
  let aPack
  let cleaned = false

  try {
    A = await makeHome(base, 'a')
    B = await makeHome(base, 'b')

    const madeA = await makeSkill(A, SKILL_A, 'A')
    const madeB = await makeSkill(B, SKILL_B, 'B')
    assert.equal(madeA.ok, true, 'native createSkill A: ' + JSON.stringify(madeA.error || madeA))
    assert.equal(madeB.ok, true, 'native createSkill B: ' + JSON.stringify(madeB.error || madeB))

    // Agent Team fixture: the native storage file, then every operation below is a native module.
    mkdirSync(join(A.dsh, 'kybers', TEAM_ID), { recursive: true })
    writeFileSync(join(A.dsh, 'kybers', TEAM_ID, 'kyber.yml'), teamYaml('A'))
    assert.equal(readTeam(readFileSync(join(A.dsh, 'kybers', TEAM_ID, 'kyber.yml'), 'utf8')).id, TEAM_ID, 'fixture is readable by the native reader')

    const lessonA = withMemoryHome(A.dsh, () => addLesson(TEAM_ID, { text: LESSON_A }))
    assert.equal(lessonA.ok, true, 'native addLesson A: ' + JSON.stringify(lessonA.error || lessonA))

    const aEntry = await A.vault.add({
      kind: 'login',
      name: 'Pilot A login',
      origin: 'https://example.invalid',
      secret: { username: FAKE_USER, password: FAKE_PASSWORD },
    })

    await check('the two DSH_HOME folders are distinct temporary folders', () => {
      assert.notEqual(resolve(A.dsh), resolve(B.dsh))
      assert.ok(resolve(A.dsh).startsWith(resolve(base)))
      assert.ok(resolve(B.dsh).startsWith(resolve(base)))
    })

    await check('vault: A has its fake login, B has none', () => {
      assert.equal(A.vault.list().length, 1)
      assert.equal(B.vault.list().length, 0)
    })

    await check('vault: A reveals its own entry; B cannot reveal A\'s entry by id', () => {
      assert.equal(A.vault.reveal(aEntry.id).password, FAKE_PASSWORD)
      assert.throws(() => B.vault.reveal(aEntry.id), (e) => e !== null && typeof e === 'object' && e.code === 'not_found')
    })

    await check('vault: B\'s key cannot open A\'s vault file', async () => {
      await assert.rejects(
        () => openVault({ dir: A.vaultDir, keyStore: memoryKeyStore(B.key) }),
        (e) => e !== null && typeof e === 'object' && e.code === 'wrong_key',
      )
    })

    await check('vault: A\'s vault file contains no plaintext of the fake login', () => {
      const raw = readFileSync(join(A.vaultDir, 'vault.json'), 'utf8')
      assert.equal(raw.includes(FAKE_PASSWORD), false)
      assert.equal(raw.includes(FAKE_USER), false)
    })

    await check('skills: A\'s native skill packs in A and is not found in B', () => {
      const packed = packSkill({ root: join(A.dsh, 'skills'), name: SKILL_A, config: A.config })
      assert.equal(packed.ok, true, JSON.stringify(packed.error || packed))
      assert.ok(packed.files.some((f) => f.content.includes('Synthetic marker: A')))
      const missing = packSkill({ root: join(B.dsh, 'skills'), name: SKILL_A, config: B.config })
      assert.deepEqual([missing.ok, missing.error], [false, 'skill_not_found'])
    })

    await check('skills: B\'s own skill is invisible from A', () => {
      const packedB = packSkill({ root: join(B.dsh, 'skills'), name: SKILL_B, config: B.config })
      assert.equal(packedB.ok, true, JSON.stringify(packedB.error || packedB))
      const fromA = packSkill({ root: join(A.dsh, 'skills'), name: SKILL_B, config: A.config })
      assert.deepEqual([fromA.ok, fromA.error], [false, 'skill_not_found'])
    })

    await check('agents: A lists its team; B lists none', () => {
      assert.deepEqual(listTeams(join(A.dsh, 'kybers')), [TEAM_ID])
      assert.deepEqual(listTeams(join(B.dsh, 'kybers')), [])
    })

    await check('agents: packing A\'s team works; the same id in B is team_unknown', async () => {
      const fromA = await packTeam({ home: A.dsh, id: TEAM_ID, io: fsp })
      assert.equal(fromA.ok, true, JSON.stringify(fromA.error || fromA))
      const fromB = await packTeam({ home: B.dsh, id: TEAM_ID, io: fsp })
      assert.deepEqual([fromB.ok, fromB.error], [false, 'team_unknown'])
    })

    await check('agents pack: definition and skills travel; A\'s memory lesson never does', async () => {
      aPack = await packTeam({ home: A.dsh, id: TEAM_ID, io: fsp })
      assert.equal(aPack.ok, true, JSON.stringify(aPack.error || aPack))
      const body = JSON.parse(Buffer.from(aPack.bytes).toString('utf8'))
      const paths = body.files.map((f) => f.path)
      assert.ok(paths.includes('team/kyber.yml'))
      assert.ok(paths.includes('skills/' + SKILL_A + '/SKILL.md'))
      assert.equal(paths.some((p) => p.includes('memory')), false)
      const texts = body.files.map((f) => Buffer.from(f.b64, 'base64').toString('utf8'))
      assert.equal(texts.some((t) => t.includes(LESSON_A)), false)
    })

    await check('memory: A has its lesson; B has none and cannot write before a team exists', () => {
      assert.deepEqual(withMemoryHome(A.dsh, () => readLessons(TEAM_ID)).map((l) => l.text), [LESSON_A])
      assert.deepEqual(withMemoryHome(B.dsh, () => readLessons(TEAM_ID)), [])
      const denied = withMemoryHome(B.dsh, () => addLesson(TEAM_ID, { text: LESSON_B }))
      assert.equal(denied.ok, false)
      assert.equal(denied.error, 'kyber_inconnu')
    })

    await check('explicit transfer: B does not hold A\'s pack before unpacking', async () => {
      assert.equal(await hasTeam({ home: B.dsh, id: TEAM_ID, hash: aPack.hash, io: fsp }), false)
    })

    await check('explicit transfer: unpacking installs team and skill into B, never A\'s memory', async () => {
      const made = await unpackTeam({ home: B.dsh, bytes: aPack.bytes, hash: aPack.hash, io: fsp })
      assert.equal(made.ok, true, JSON.stringify(made.error || made))
      assert.equal(await hasTeam({ home: B.dsh, id: TEAM_ID, hash: aPack.hash, io: fsp }), true)
      assert.deepEqual(withMemoryHome(B.dsh, () => readLessons(TEAM_ID)), [])
      const bSkill = packSkill({ root: join(B.dsh, 'skills'), name: SKILL_A, config: B.config })
      assert.equal(bSkill.ok, true, JSON.stringify(bSkill.error || bSkill))
      assert.ok(bSkill.files.some((f) => f.content.includes('Synthetic marker: A')))
      assert.equal(readTeam(readFileSync(join(B.dsh, 'kybers', TEAM_ID, 'kyber.yml'), 'utf8')).name, 'Pilot A')
      assert.equal(packSkill({ root: join(A.dsh, 'skills'), name: SKILL_B, config: A.config }).error, 'skill_not_found')
    })

    await check('memory: B now writes its own lesson under the same team id; A is untouched', () => {
      const added = withMemoryHome(B.dsh, () => addLesson(TEAM_ID, { text: LESSON_B }))
      assert.equal(added.ok, true, JSON.stringify(added.error || added))
      assert.deepEqual(withMemoryHome(B.dsh, () => readLessons(TEAM_ID)).map((l) => l.text), [LESSON_B])
      assert.deepEqual(withMemoryHome(A.dsh, () => readLessons(TEAM_ID)).map((l) => l.text), [LESSON_A])
    })

    await check('network: no fetch call was attempted', () => {
      assert.equal(fetchCalls, 0)
    })
  } finally {
    globalThis.fetch = realFetch
    assert.ok(realpathSync(base) === base && base.startsWith(prefix))
    rmSync(base, { recursive: true, force: true })
    cleaned = !existsSync(base)
  }

  checks.push({ name: 'cleanup: both temporary DSH_HOME trees are gone', ok: cleaned })
  const passed = checks.filter((c) => c.ok).length
  return { checks, passed, total: checks.length }
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const report = await proveIsolation()
  for (const c of report.checks) console.log((c.ok ? 'ok  ' : 'FAIL') + ' ' + c.name + (c.ok ? '' : ' — ' + c.detail))
  console.log('\n' + report.passed + '/' + report.total + ' checks passed')
  if (report.passed !== report.total) process.exitCode = 1
}
