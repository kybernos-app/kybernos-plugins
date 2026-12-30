#!/usr/bin/env node
// creator-share — verify a validated Orbite 30 creation, draft local captions and validate challenge codes.
// Plain Node.js, built-in modules only, no network, no publishing, no upload.
//
//   node share.mjs verify --file <game.html> --manifest <manifest.json> [--json]
//   node share.mjs code <CODE> [--manifest <manifest.json>] [--json]
//   node share.mjs captions --file <game.html> --manifest <manifest.json> --score <N> [--challenge <CODE>] [--json]
//   node share.mjs --check
//   node share.mjs --help
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SKILL_VERSION = '1.0.0'
export const SKILL_NAME = 'creator-share'
export const SCHEMA = 'kybernos.creator-manifest.v1'
export const GAME_IDENTITY = Object.freeze({ id: 'O30', revision: 1, rulesVersion: 1, rulesFingerprint: 'A4C9D231' })
export const STATIC_FILE_LIMIT_BYTES = 2 * 1024 * 1024
// Exact challenge code: game id - revision - rules version - rules fingerprint - 8 uppercase hex seed.
export const CHALLENGE_CODE_SOURCE = '^O30-1-1-A4C9D231-[0-9A-F]{8}$'
export const CHALLENGE_CODE_RE = new RegExp(CHALLENGE_CODE_SOURCE)
export const EXAMPLE_CODE = 'O30-1-1-A4C9D231-A1B2C3D4'

export class UsageError extends Error {}

// ---- local usage counter: counts only, never content (no paths, titles, scores, codes or arguments) ----
export const usageDir = () => process.env.KYBERNOS_SKILL_USAGE_DIR || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', 'skill-usage')

export const recordUsage = (command) => {
  if (process.env.KYBERNOS_SKILL_USAGE === '0') return
  try {
    const cmd = ['verify', 'code', 'captions'].includes(command) ? command : 'other'
    const dir = usageDir()
    mkdirSync(dir, { recursive: true })
    const file = join(dir, SKILL_NAME + '.json')
    let state = { skill: SKILL_NAME, calls: 0, byCommand: {}, firstUsedAt: null, lastUsedAt: null }
    try {
      const prev = JSON.parse(readFileSync(file, 'utf8'))
      if (prev && prev.skill === SKILL_NAME && Number.isInteger(prev.calls) && prev.calls >= 0) {
        state = {
          skill: SKILL_NAME,
          calls: prev.calls,
          byCommand: prev.byCommand && typeof prev.byCommand === 'object' ? Object.fromEntries(Object.entries(prev.byCommand).filter(([, v]) => Number.isInteger(v) && v >= 0)) : {},
          firstUsedAt: typeof prev.firstUsedAt === 'string' ? prev.firstUsedAt : null,
          lastUsedAt: typeof prev.lastUsedAt === 'string' ? prev.lastUsedAt : null,
        }
      }
    } catch { /* first call or unreadable counter: start over */ }
    const now = new Date().toISOString()
    state.calls += 1
    state.byCommand[cmd] = (state.byCommand[cmd] || 0) + 1
    if (!state.firstUsedAt) state.firstUsedAt = now
    state.lastUsedAt = now
    const tmp = file + '.' + process.pid + '.tmp'
    writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n')
    renameSync(tmp, file)
  } catch { /* the counter must never break the command */ }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** Validate a challenge code against the exact fixed format. Never trims; never evaluates code. */
export const validateChallengeCode = (raw, manifest) => {
  const reasons = []
  if (typeof raw !== 'string' || raw.length === 0) return { ok: false, code: raw === undefined ? null : String(raw), reasons: [{ code: 'CODE_MISSING', message: 'challenge code is missing' }] }
  if (raw !== raw.trim()) return { ok: false, code: raw, reasons: [{ code: 'CODE_FORMAT_INVALID', message: 'challenge code must not contain leading, trailing or internal whitespace' }] }
  const parts = raw.split('-')
  if (parts.length === 5) {
    const [id, revision, rulesVersion, fingerprint, seed] = parts
    if (id !== GAME_IDENTITY.id) reasons.push({ code: 'GAME_ID_MISMATCH', message: 'challenge code game id must be ' + GAME_IDENTITY.id })
    if (revision !== String(GAME_IDENTITY.revision)) reasons.push({ code: 'REVISION_MISMATCH', message: 'challenge code revision must be ' + GAME_IDENTITY.revision })
    if (rulesVersion !== String(GAME_IDENTITY.rulesVersion)) reasons.push({ code: 'RULES_VERSION_MISMATCH', message: 'challenge code rules version must be ' + GAME_IDENTITY.rulesVersion })
    if (fingerprint !== GAME_IDENTITY.rulesFingerprint) reasons.push({ code: 'RULES_FINGERPRINT_MISMATCH', message: 'challenge code rules fingerprint must be ' + GAME_IDENTITY.rulesFingerprint })
    if (!/^[0-9A-F]{8}$/.test(seed)) reasons.push({ code: 'SEED_FORMAT_INVALID', message: 'challenge code seed must be exactly 8 uppercase hexadecimal characters' })
  } else {
    reasons.push({ code: 'CODE_FORMAT_INVALID', message: 'challenge code must have the form O30-1-1-A4C9D231-XXXXXXXX' })
  }
  if (manifest !== undefined) {
    const m = manifestReasons(manifest, { needFile: false })
    for (const r of m.reasons) reasons.push({ code: 'MANIFEST_' + r.code, message: 'manifest cannot authorize this challenge: ' + r.message })
    if (m.ok && !reasons.some((r) => r.code.startsWith('GAME_ID') || r.code.startsWith('REVISION') || r.code.startsWith('RULES_'))) {
      const g = manifest.game
      if (g.id !== parts[0] || g.revision !== Number(parts[1]) || g.rulesVersion !== Number(parts[2]) || g.rulesFingerprint !== parts[3]) {
        reasons.push({ code: 'CODE_MANIFEST_MISMATCH', message: 'challenge code does not match the manifest game identity' })
      }
    }
  }
  if (reasons.length > 0) return { ok: false, code: raw, reasons }
  const seed = parts[4]
  return { ok: true, code: raw, fields: { gameId: parts[0], revision: Number(parts[1]), rulesVersion: Number(parts[2]), rulesFingerprint: parts[3], seed }, reasons: [] }
}

/** Validate manifest structure and fixed identity. Returns { ok, reasons, warnings }. */
export const manifestReasons = (manifest, { needFile = true } = {}) => {
  const reasons = []
  const bad = (code, message) => reasons.push({ code, message })
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { ok: false, reasons: [{ code: 'MANIFEST_NOT_OBJECT', message: 'manifest is not a JSON object' }], warnings: [] }
  if (manifest.schema !== SCHEMA) bad('SCHEMA_MISMATCH', 'manifest schema is not ' + SCHEMA)
  const game = manifest.game && typeof manifest.game === 'object' ? manifest.game : {}
  if (game.id === undefined) bad('MANIFEST_ID_MISSING', 'manifest game.id is missing')
  else if (game.id !== GAME_IDENTITY.id) bad('GAME_ID_MISMATCH', 'manifest game.id must be ' + GAME_IDENTITY.id)
  if (game.revision === undefined) bad('MANIFEST_REVISION_MISSING', 'manifest game.revision is missing')
  else if (game.revision !== GAME_IDENTITY.revision) bad('REVISION_MISMATCH', 'manifest game.revision must be ' + GAME_IDENTITY.revision)
  if (game.rulesVersion === undefined) bad('MANIFEST_RULES_VERSION_MISSING', 'manifest game.rulesVersion is missing')
  else if (game.rulesVersion !== GAME_IDENTITY.rulesVersion) bad('RULES_VERSION_MISMATCH', 'manifest game.rulesVersion must be ' + GAME_IDENTITY.rulesVersion)
  if (game.rulesFingerprint === undefined) bad('MANIFEST_FINGERPRINT_MISSING', 'manifest game.rulesFingerprint is missing')
  else if (game.rulesFingerprint !== GAME_IDENTITY.rulesFingerprint) bad('RULES_FINGERPRINT_MISMATCH', 'manifest game.rulesFingerprint must be ' + GAME_IDENTITY.rulesFingerprint)
  if (typeof game.title !== 'string' || game.title.trim().length === 0) bad('MANIFEST_TITLE_MISSING', 'manifest game.title is missing')
  if (needFile) {
    const file = manifest.file && typeof manifest.file === 'object' ? manifest.file : {}
    if (typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(file.sha256)) bad('MANIFEST_SHA256_MISSING', 'manifest file.sha256 is missing or malformed')
    if (!Number.isInteger(file.bytes) || file.bytes < 0) bad('MANIFEST_BYTES_MISSING', 'manifest file.bytes is missing')
    if (typeof file.name !== 'string' || file.name.length === 0 || /[\\/]/.test(file.name)) bad('MANIFEST_NAME_MISSING', 'manifest file.name must be a plain file name')
    if (!manifest.offline || manifest.offline.ready !== true) bad('OFFLINE_NOT_READY', 'manifest does not certify offline readiness')
    if (!manifest.limits || manifest.limits.staticChannelCompatible !== true) bad('STATIC_LIMIT_NOT_MET', 'manifest does not certify the 2 MiB static-channel file limit')
  }
  return { ok: reasons.length === 0, reasons, warnings: [] }
}

/** Read actual file + manifest, verify identity, sha256, bytes, readiness and limits. */
export const verifyCreation = (filePath, manifestPath) => {
  const reasons = []
  const warnings = []
  const add = (code, message) => reasons.push({ code, message })
  let bytes
  let actualName
  try {
    const st = statSync(filePath)
    if (!st.isFile()) throw new Error('not a regular file')
    bytes = readFileSync(filePath)
    actualName = basename(filePath)
  } catch (e) {
    return { ok: false, reasons: [{ code: 'FILE_UNREADABLE', message: 'game file cannot be read: ' + String(e.code || e.message) }], warnings, file: null, manifest: null }
  }
  let manifest = null
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (e) {
    return { ok: false, reasons: [{ code: 'MANIFEST_UNREADABLE', message: 'manifest cannot be read or parsed: ' + String(e.code || 'invalid JSON') }], warnings, file: { name: actualName, bytes: bytes.length, sha256: sha256(bytes) }, manifest: null }
  }
  const mr = manifestReasons(manifest, { needFile: true })
  for (const r of mr.reasons) reasons.push(r)
  const file = { name: actualName, bytes: bytes.length, sha256: sha256(bytes) }
  if (bytes.length > STATIC_FILE_LIMIT_BYTES) add('OVER_STATIC_FILE_LIMIT', 'actual file exceeds the 2 MiB static-channel per-file limit')
  if (bytes.length === 0) add('EMPTY_FILE', 'actual file is empty')
  if (bytes.length > 0) {
    const mf = manifest.file && typeof manifest.file === 'object' ? manifest.file : {}
    if (typeof mf.sha256 === 'string' && /^[0-9a-f]{64}$/.test(mf.sha256) && mf.sha256 !== file.sha256) add('SHA256_MISMATCH', 'manifest file.sha256 does not match the actual file (tampered or different result)')
    if (Number.isInteger(mf.bytes) && mf.bytes !== file.bytes) add('BYTES_MISMATCH', 'manifest file.bytes does not match the actual file size')
    if (typeof mf.name === 'string' && mf.name.length > 0 && !/[\\/]/.test(mf.name) && mf.name !== actualName) warnings.push({ code: 'NAME_DIFFERS', message: 'manifest file.name differs from the actual file name; identity is resolved by game id, revision and SHA256, not by title or file name' })
  }
  const title = manifest && manifest.game && typeof manifest.game.title === 'string' ? manifest.game.title : null
  if (title !== null) {
    const t = title.trim()
    if (t.length === 0 || t.length > 60 || /[\r\n\t<>]/.test(t) || /:\/\/|\/|\\/.test(t)) add('TITLE_UNSAFE_FOR_CAPTION', 'manifest game.title contains characters or URL/path fragments that are not allowed in a caption')
  }
  return {
    ok: reasons.length === 0,
    reasons,
    warnings,
    file,
    identity: manifest && manifest.game ? { id: manifest.game.id, revision: manifest.game.revision, rulesVersion: manifest.game.rulesVersion, rulesFingerprint: manifest.game.rulesFingerprint } : null,
    title,
    manifest,
  }
}

/** Two editable local caption drafts. Never includes a local path, URL, signature or private data. */
export const buildCaptionDrafts = ({ title, score, challenge }) => {
  const drafts = challenge
    ? [
        `J'ai marqué ${score} points sur ${title} en 30 secondes. Tu fais mieux ? Défi : ${challenge}`,
        `${score} points en 30 secondes sur ${title}. Même défi, même graine, à toi de jouer : ${challenge}`,
      ]
    : [
        `J'ai marqué ${score} points sur ${title} en 30 secondes. Tu fais mieux ?`,
        `${score} points en 30 secondes sur ${title}. Qui bat mon score ?`,
      ]
  return drafts.map((text, i) => ({ id: i + 1, text }))
}

const parseArgs = (argv) => {
  const pos = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') { pos.push(...argv.slice(i + 1)); break }
    if (a.startsWith('--')) {
      const name = a.slice(2)
      if (name === 'json' || name === 'help' || name === 'check') { flags[name] = true; continue }
      if (['file', 'manifest', 'score', 'challenge'].includes(name)) {
        const v = argv[++i]
        if (v === undefined) throw new UsageError('missing value for --' + name)
        flags[name] = v
        continue
      }
      throw new UsageError('unknown option --' + name)
    }
    pos.push(a)
  }
  return { pos, flags }
}

const cmdVerify = (flags) => {
  if (!flags.file || !flags.manifest) throw new UsageError('usage: verify --file <game.html> --manifest <manifest.json> [--json]')
  const v = verifyCreation(resolve(flags.file), resolve(flags.manifest))
  return {
    ok: v.ok,
    command: 'verify',
    file: v.file,
    identity: v.identity,
    title: v.title,
    reasons: v.reasons,
    warnings: v.warnings,
    notice: 'Local verification only. Nothing was sent, published or uploaded.',
  }
}

const cmdCode = (pos, flags) => {
  if (pos.length !== 1) throw new UsageError('usage: code <CODE> [--manifest <manifest.json>] [--json]')
  let manifest
  if (flags.manifest !== undefined) {
    try { manifest = JSON.parse(readFileSync(resolve(flags.manifest), 'utf8')) } catch (e) {
      return { ok: false, command: 'code', code: pos[0], reasons: [{ code: 'MANIFEST_UNREADABLE', message: 'manifest cannot be read or parsed: ' + String(e.code || 'invalid JSON') }] }
    }
  }
  const c = validateChallengeCode(pos[0], manifest)
  return { ok: c.ok, command: 'code', code: c.code, format: 'O30-1-1-A4C9D231-XXXXXXXX', fields: c.fields || null, reasons: c.reasons, notice: 'Code validated as data only; never executed.' }
}

const cmdCaptions = (flags) => {
  if (!flags.file || !flags.manifest || flags.score === undefined) throw new UsageError('usage: captions --file <game.html> --manifest <manifest.json> --score <N> [--challenge <CODE>] [--json]')
  if (!/^\d+$/.test(String(flags.score).trim())) throw new UsageError('--score must be a non-negative integer')
  const score = Number(String(flags.score).trim())
  if (!Number.isSafeInteger(score)) throw new UsageError('--score is too large')
  const v = verifyCreation(resolve(flags.file), resolve(flags.manifest))
  if (!v.ok) {
    return {
      ok: false,
      command: 'captions',
      file: v.file,
      reasons: v.reasons,
      warnings: v.warnings,
      drafts: [],
      notice: 'Verification failed: no caption draft was produced. Nothing was sent, published or uploaded.',
    }
  }
  let challenge = null
  if (flags.challenge !== undefined) {
    const c = validateChallengeCode(flags.challenge, v.manifest)
    if (!c.ok) {
      return {
        ok: false,
        command: 'captions',
        file: v.file,
        identity: v.identity,
        reasons: c.reasons,
        warnings: v.warnings,
        drafts: [],
        notice: 'Challenge code rejected: no caption draft was produced. Nothing was sent, published or uploaded.',
      }
    }
    challenge = c.code
  }
  const drafts = buildCaptionDrafts({ title: v.title, score, challenge })
  return {
    ok: true,
    command: 'captions',
    file: { name: v.file.name, bytes: v.file.bytes, sha256: v.file.sha256 },
    identity: v.identity,
    title: v.title,
    score,
    challenge: challenge ? { code: challenge, seed: challenge.slice(-8) } : null,
    drafts,
    warnings: v.warnings,
    notice: 'Draft captions are local and editable. Nothing is sent, published, uploaded or signed.',
  }
}

const printHuman = (r) => {
  if (r.command === 'verify') {
    console.log((r.ok ? 'OK  ' : 'BLOCKED ') + (r.file ? r.file.name + ' (' + r.file.bytes + ' bytes, sha256 ' + r.file.sha256 + ')' : 'no file'))
    if (r.identity) console.log('    identity ' + [r.identity.id, 'rev ' + r.identity.revision, 'rules v' + r.identity.rulesVersion, 'fp ' + r.identity.rulesFingerprint].join(' · ') + ' · "' + r.title + '"')
    for (const x of r.reasons) console.log('    REJECT   ' + x.code + ': ' + x.message)
    for (const w of r.warnings) console.log('    warning  ' + w.code + ': ' + w.message)
    console.log('    ' + r.notice)
    return
  }
  if (r.command === 'code') {
    console.log((r.ok ? 'OK  ' : 'REJECTED ') + r.code)
    if (r.ok) console.log('    ' + JSON.stringify(r.fields))
    for (const x of r.reasons) console.log('    REJECT   ' + x.code + ': ' + x.message)
    return
  }
  if (r.command === 'captions') {
    if (!r.ok) {
      console.log('BLOCKED no caption draft produced')
      for (const x of r.reasons) console.log('    REJECT   ' + x.code + ': ' + x.message)
      console.log('    ' + r.notice)
      return
    }
    console.log('OK  verified ' + r.file.name + ' (sha256 ' + r.file.sha256 + ') · ' + r.title + ' · score ' + r.score)
    console.log('')
    for (const d of r.drafts) console.log('Draft ' + d.id + ' (editable):\n  ' + d.text + '\n')
    console.log(r.notice)
  }
}

const runCheck = () => {
  const tmp = mkdtempSync(join(tmpdir(), 'creator-share-check-'))
  const usage = join(tmp, 'usage')
  const env = { ...process.env, KYBERNOS_SKILL_USAGE_DIR: usage }
  const script = fileURLToPath(import.meta.url)
  const run = (...args) => {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env })
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
  }
  let passed = 0
  const failures = []
  const check = (name, cond, detail) => {
    if (cond) { passed += 1; console.log('PASS ' + name) } else { failures.push(name + (detail ? ': ' + detail : '')); console.log('FAIL ' + name + (detail ? ': ' + detail : '')) }
  }
  const jsonOf = (r) => { try { return JSON.parse(r.stdout) } catch { return null } }
  try {
    const html = Buffer.from('<!doctype html><html><head><title>Orbite 30</title></head><body><canvas></canvas><script>/*O30 A4C9D231*/</script></body></html>\n', 'utf8')
    const game = join(tmp, 'orbite.html')
    writeFileSync(game, html)
    const manifest = {
      schema: SCHEMA,
      generator: { skill: 'creator-game', version: '1.0.0' },
      createdAt: new Date().toISOString(),
      game: { id: 'O30', revision: 1, rulesVersion: 1, rulesFingerprint: 'A4C9D231', title: 'Orbite 30', originalTitle: 'Orbite 30' },
      file: { name: 'orbite.html', mime: 'text/html', bytes: html.length, sha256: sha256(html) },
      limits: { pilotTargetBytes: 1048576, staticFileLimitBytes: 2097152, staticTotalLimitBytes: 4194304, staticFileCountLimit: 50, pilotTargetMet: true, staticChannelCompatible: true },
      offline: { ready: true, issues: [], warnings: [] },
    }
    const mf = join(tmp, 'orbite.manifest.json')
    writeFileSync(mf, JSON.stringify(manifest, null, 2))
    // 1. verify happy path
    let r = run('verify', '--file', game, '--manifest', mf, '--json')
    let j = jsonOf(r)
    check('verify exits 0 for matching manifest and file', r.status === 0 && j && j.ok === true, r.stdout + r.stderr)
    check('verify reports fixed identity and sha', j && j.identity && j.identity.id === 'O30' && j.identity.revision === 1 && j.file.sha256 === manifest.file.sha256)
    // 2. S1 identity: same title/other id -> block; tampered bytes -> block; missing field -> block
    const writeManifest = (name, mutate) => { const m = JSON.parse(JSON.stringify(manifest)); mutate(m); const p = join(tmp, name); writeFileSync(p, JSON.stringify(m)); return p }
    for (const [label, mutate, code] of [
      ['other game id', (m) => { m.game.id = 'O31' }, 'GAME_ID_MISMATCH'],
      ['other revision', (m) => { m.game.revision = 2 }, 'REVISION_MISMATCH'],
      ['other rules version', (m) => { m.game.rulesVersion = 2 }, 'RULES_VERSION_MISMATCH'],
      ['other rules fingerprint', (m) => { m.game.rulesFingerprint = '12345678' }, 'RULES_FINGERPRINT_MISMATCH'],
      ['missing game id', (m) => { delete m.game.id }, 'MANIFEST_ID_MISSING'],
      ['missing revision', (m) => { delete m.game.revision }, 'MANIFEST_REVISION_MISSING'],
      ['missing fingerprint', (m) => { delete m.game.rulesFingerprint }, 'MANIFEST_FINGERPRINT_MISSING'],
      ['missing sha256', (m) => { delete m.file.sha256 }, 'MANIFEST_SHA256_MISSING'],
      ['wrong sha256', (m) => { m.file.sha256 = '0'.repeat(64) }, 'SHA256_MISMATCH'],
      ['wrong byte count', (m) => { m.file.bytes = m.file.bytes + 1 }, 'BYTES_MISMATCH'],
      ['not offline ready', (m) => { m.offline.ready = false }, 'OFFLINE_NOT_READY'],
      ['static limit not met', (m) => { m.limits.staticChannelCompatible = false }, 'STATIC_LIMIT_NOT_MET'],
      ['unsafe title with path', (m) => { m.game.title = '/Users/x/Orbite 30' }, 'TITLE_UNSAFE_FOR_CAPTION'],
      ['unsafe title with url', (m) => { m.game.title = 'https://example.test' }, 'TITLE_UNSAFE_FOR_CAPTION'],
    ]) {
      const p = writeManifest('bad-' + code.toLowerCase() + '-' + label.replace(/\W+/g, '-') + '.json', mutate)
      r = run('verify', '--file', game, '--manifest', p, '--json')
      j = jsonOf(r)
      check('verify blocks: ' + label, r.status === 1 && j && j.ok === false && j.reasons.some((x) => x.code === code), r.stdout)
    }
    const tampered = join(tmp, 'tampered.html')
    const tamperedBytes = Buffer.concat([html, Buffer.from(' '), Buffer.from('<!-- tampered -->')])
    writeFileSync(tampered, tamperedBytes)
    r = run('verify', '--file', tampered, '--manifest', mf, '--json')
    check('verify blocks a file modified after manifest', r.status === 1 && jsonOf(r).reasons.some((x) => x.code === 'SHA256_MISMATCH'))
    const homonym = join(tmp, 'orbite.html') // same name in another dir, different bytes
    mkdirSync(join(tmp, 'other'))
    const homonymPath = join(tmp, 'other', 'orbite.html')
    writeFileSync(homonymPath, Buffer.from('<!doctype html><title>Orbite 30</title><canvas></canvas><script>/*O30 A4C9D231*/</script>different'))
    r = run('verify', '--file', homonymPath, '--manifest', mf, '--json')
    check('homonymous result with same title/name is blocked by sha256', r.status === 1 && jsonOf(r).reasons.some((x) => x.code === 'SHA256_MISMATCH'))
    // renamed copy with identical bytes is accepted, warned by name only
    const renamed = join(tmp, 'copie-orbite.html')
    writeFileSync(renamed, html)
    r = run('verify', '--file', renamed, '--manifest', mf, '--json')
    check('identical bytes under another file name accepted by id/rev/sha with name warning', r.status === 0 && jsonOf(r).warnings.some((w) => w.code === 'NAME_DIFFERS'))
    // 3. challenge code exact format
    for (const good of ['O30-1-1-A4C9D231-A1B2C3D4', 'O30-1-1-A4C9D231-DEADBEEF', 'O30-1-1-A4C9D231-00000000']) {
      r = run('code', good, '--json')
      j = jsonOf(r)
      check('code accepted: ' + good, r.status === 0 && j && j.ok === true && j.fields.seed === good.slice(-8), r.stdout)
    }
    for (const [bad, code] of [
      ['O30-1-1-A4C9D231-a1b2c3d4', 'SEED_FORMAT_INVALID'],
      ['O30-1-1-A4C9D231-DEADBEE', 'SEED_FORMAT_INVALID'],
      ['O30-1-1-A4C9D231-DEADBEEF0', 'SEED_FORMAT_INVALID'],
      ['O30-1-1-A4C9D231-DEADBEEG', 'SEED_FORMAT_INVALID'],
      ['O30-2-1-A4C9D231-DEADBEEF', 'REVISION_MISMATCH'],
      ['O30-1-2-A4C9D231-DEADBEEF', 'RULES_VERSION_MISMATCH'],
      ['O30-1-1-12345678-DEADBEEF', 'RULES_FINGERPRINT_MISMATCH'],
      ['O31-1-1-A4C9D231-DEADBEEF', 'GAME_ID_MISMATCH'],
      ['O30-1-1-A4C9D231-DEADBEEF-EXTRA', 'CODE_FORMAT_INVALID'],
      ['O30-1-1-A4C9D231', 'CODE_FORMAT_INVALID'],
      [' O30-1-1-A4C9D231-DEADBEEF', 'CODE_FORMAT_INVALID'],
      ['O30-1-1-A4C9D231-DEADBEEF/O30-1-1-A4C9D231-DEADBEEF', 'CODE_FORMAT_INVALID'],
      ['', 'CODE_MISSING'],
    ]) {
      r = run('code', bad, '--json')
      j = jsonOf(r)
      check('code rejected: ' + JSON.stringify(bad), r.status === 1 && j && j.ok === false && j.reasons.some((x) => x.code === code), r.stdout)
    }
    r = run('code', 'O30-1-1-A4C9D231-DEADBEEF', '--manifest', mf, '--json')
    check('code accepted with matching manifest', r.status === 0)
    r = run('code', 'O30-1-1-A4C9D231-DEADBEEF', '--manifest', join(tmp, 'bad-revision-mismatch-other-revision.json'), '--json')
    check('code rejected when manifest identity is mismatched', r.status === 1 && jsonOf(r).ok === false)
    // 4. captions
    r = run('captions', '--file', game, '--manifest', mf, '--score', '42', '--json')
    j = jsonOf(r)
    check('captions exits 0 and returns exactly two editable drafts', r.status === 0 && j && j.ok === true && j.drafts.length === 2 && j.drafts[0].text.includes('42') && j.drafts[1].text.includes('Orbite 30'), r.stdout + r.stderr)
    check('captions contain no local path, URL, code or signature', j && j.drafts.every((d) => !d.text.includes(tmp) && !/https?:\/\/|file:|\/Users\//.test(d.text) && !d.text.includes('O30-1-1-A4C9D231') && d.text.length < 300))
    r = run('captions', '--file', game, '--manifest', mf, '--score', '0')
    check('zero score accepted and human output labels drafts', r.status === 0 && /Draft 1/.test(r.stdout) && /Draft 2/.test(r.stdout) && r.stdout.includes('Nothing is sent'))
    r = run('captions', '--file', game, '--manifest', mf, '--score', '42', '--challenge', 'O30-1-1-A4C9D231-A1B2C3D4', '--json')
    j = jsonOf(r)
    check('valid challenge code is included in both drafts', r.status === 0 && j.ok === true && j.drafts.every((d) => d.text.includes('O30-1-1-A4C9D231-A1B2C3D4')) && j.challenge.seed === 'A1B2C3D4')
    r = run('captions', '--file', game, '--manifest', mf, '--score', '42', '--challenge', 'O30-2-1-A4C9D231-A1B2C3D4', '--json')
    j = jsonOf(r)
    check('mismatched challenge code rejects and produces no drafts', r.status === 1 && j.ok === false && j.drafts.length === 0 && j.reasons.some((x) => x.code === 'REVISION_MISMATCH'))
    r = run('captions', '--file', game, '--manifest', mf, '--score', '-1')
    check('negative score rejected as usage error', r.status === 2)
    r = run('captions', '--file', tampered, '--manifest', mf, '--score', '42', '--json')
    j = jsonOf(r)
    check('tampered file blocks captions', r.status === 1 && j.ok === false && j.drafts.length === 0 && j.reasons.some((x) => x.code === 'SHA256_MISMATCH'))
    // 5. usage counter: local, counts only, no content
    const rawCounter = readFileSync(join(usage, 'creator-share.json'), 'utf8')
    const counter = JSON.parse(rawCounter)
    check('usage counter counts calls and commands locally', counter.skill === 'creator-share' && counter.calls >= 5 && counter.byCommand.verify >= 2 && counter.byCommand.code >= 2 && counter.byCommand.captions >= 2)
    check('usage counter stores no content, paths, titles, scores or codes', !rawCounter.includes(tmp) && !rawCounter.includes('Orbite') && !rawCounter.includes('A1B2C3D4') && !rawCounter.includes('DEADBEEF') && Object.keys(counter).sort().join(',') === 'byCommand,calls,firstUsedAt,lastUsedAt,skill')
  } catch (e) {
    failures.push('exception: ' + (e && e.stack ? e.stack : String(e)))
    console.log('FAIL exception: ' + (e && e.stack ? e.stack : String(e)))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  console.log('SUMMARY ' + passed + ' passed, ' + failures.length + ' failed')
  return failures.length === 0 ? 0 : 1
}

const HELP = `creator-share ${SKILL_VERSION} — local verification, caption drafts and challenge-code validation (Node builtins only)

Usage:
  node scripts/share.mjs verify --file <game.html> --manifest <manifest.json> [--json]
      Verify the manifest against the actual file: fixed game identity (O30, revision 1, rules v1,
      fingerprint A4C9D231), SHA256, byte count, offline readiness, 2 MiB limit, safe title.
      Blocks on any missing or changed identity field; never resolves by title or file name alone.
      Local only: nothing is sent, published or uploaded.
  node scripts/share.mjs code <CODE> [--manifest <manifest.json>] [--json]
      Validate a challenge code against the exact format ${CHALLENGE_CODE_SOURCE}
      (example ${EXAMPLE_CODE}). Rejects wrong game, revision, rules version, fingerprint,
      lowercase/short/non-hex seed, extra fields or whitespace. Validated as data, never executed.
  node scripts/share.mjs captions --file <game.html> --manifest <manifest.json> --score <N> [--challenge <CODE>] [--json]
      After verification succeeds, print two editable local caption drafts for the challenge.
      With --challenge, the code must pass exact validation first; invalid codes produce no draft.
      Drafts never contain paths, URLs, signatures or automatic hashtags.
  node scripts/share.mjs --check
      Self-test in a temporary folder.
  node scripts/share.mjs --help

Limits (v1): local export and copy of captions only; no publication, no promotional link, no automatic
signature, no engagement score, no upload. Remix stays off unless the author allows it separately.
Usage counter: local <usage-dir>/${SKILL_NAME}.json, counts only (no paths, titles, scores, codes or arguments).`

const main = (argv) => {
  let parsed
  try { parsed = parseArgs(argv) } catch (e) {
    console.error('ERROR ' + e.message)
    return 2
  }
  const { pos, flags } = parsed
  const cmd = pos[0]
  if (flags.help || cmd === 'help' || cmd === undefined) {
    if (flags.check && cmd === undefined) return runCheck()
    console.log(HELP)
    return flags.help || cmd === 'help' ? 0 : 2
  }
  if (flags.check) return runCheck()
  try {
    let result
    if (cmd === 'verify') result = cmdVerify(flags)
    else if (cmd === 'code' || cmd === 'validate-code') { result = cmdCode(pos.slice(1), flags); result.command = 'code' }
    else if (cmd === 'captions') result = cmdCaptions(flags)
    else throw new UsageError('unknown command: ' + cmd)
    recordUsage(result.command)
    if (flags.json) console.log(JSON.stringify(result, null, 2))
    else printHuman(result)
    return result.ok ? 0 : 1
  } catch (e) {
    if (e instanceof UsageError) {
      console.error('ERROR ' + e.message)
      return 2
    }
    console.error('ERROR ' + (e && e.message ? e.message : String(e)))
    return 1
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
