#!/usr/bin/env node
// creator-game — scaffold, rename and verify the standalone Orbite 30 HTML game.
// Plain Node.js, built-in modules only, no network, no install.
//
//   node game.mjs scaffold <new.html> [--title "<display title>"] [--template <file>] [--manifest <file>] [--json]
//   node game.mjs verify <file.html> [--manifest <file>] [--json]
//   node game.mjs --check
//   node game.mjs --help
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SKILL_VERSION = '1.0.0'
export const SKILL_NAME = 'creator-game'
export const SCHEMA = 'kybernos.creator-manifest.v1'
export const ORIGINAL_TITLE = 'Orbite 30'
export const GAME_IDENTITY = Object.freeze({ id: 'O30', revision: 1, rulesVersion: 1, rulesFingerprint: 'A4C9D231' })
export const PILOT_TARGET_BYTES = 1024 * 1024
export const STATIC_FILE_LIMIT_BYTES = 2 * 1024 * 1024
export const STATIC_TOTAL_LIMIT_BYTES = 4 * 1024 * 1024
export const STATIC_FILE_COUNT_LIMIT = 50
export const MAX_TITLE_LENGTH = 60
const HERE = dirname(fileURLToPath(import.meta.url))
export const DEFAULT_TEMPLATE = resolve(HERE, '..', 'templates', 'Orbite-30.html')

// ---- local usage counter: counts only, never content (no paths, titles, scores or arguments) ----
export const usageDir = () => process.env.KYBERNOS_SKILL_USAGE_DIR || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', 'skill-usage')

export const recordUsage = (command) => {
  if (process.env.KYBERNOS_SKILL_USAGE === '0') return
  try {
    const cmd = ['scaffold', 'verify'].includes(command) ? command : 'other'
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

export class UsageError extends Error {}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const decodeEntities = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&')

const escapeHtmlText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const TITLE_ALLOWED = /^[\p{L}\p{M}\p{N} '’\-–—:!?,().·«»+&]+$/u

/** Validate a cosmetic display title. Returns { ok, title, reason }. */
export const validateTitle = (raw) => {
  if (typeof raw !== 'string') return { ok: false, reason: 'TITLE_MUST_BE_TEXT' }
  const title = raw.trim().replace(/\s+/g, ' ')
  const chars = [...title]
  if (chars.length === 0) return { ok: false, reason: 'TITLE_EMPTY' }
  if (chars.length > MAX_TITLE_LENGTH) return { ok: false, reason: 'TITLE_TOO_LONG' }
  if (!TITLE_ALLOWED.test(title)) return { ok: false, reason: 'TITLE_HAS_UNSAFE_CHARACTERS' }
  return { ok: true, title }
}

export const extractTitle = (text) => {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(text)
  return m ? decodeEntities(m[1]).trim() : null
}

/**
 * Inspect HTML text for offline readiness. Pure function; no browser, no network.
 * Returns { ready, issues:[{code,message}], warnings:[{code,message}], features:{...} }.
 */
export const checkOffline = (text) => {
  const issues = []
  const warnings = []
  const add = (code, message) => { if (!issues.some((i) => i.code === code)) issues.push({ code, message }) }
  const stripped = String(text)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\bxmlns(?::[\w-]+)?\s*=\s*("[^"]*"|'[^']*')/gi, '')

  if (/<script\b[^>]*\bsrc\s*=/i.test(stripped)) add('EXTERNAL_SCRIPT', 'a script tag loads an external file')
  if (/<link\b[^>]*\bhref\s*=\s*(?!["']?\s*(?:data:|#))/i.test(stripped)) add('EXTERNAL_LINK', 'a link tag loads an external resource')
  if (/<(?:iframe|frame|object|embed)\b/i.test(stripped)) add('EMBEDDED_RESOURCE', 'an iframe, frame, object or embed tag is present')
  if (/@import\b/i.test(stripped)) add('CSS_IMPORT', 'CSS @import is present')
  if (/(?<![-\w])url\(\s*['"]?(?!\s*(?:data:|#))/i.test(stripped)) add('EXTERNAL_CSS_URL', 'CSS url() points outside the file')
  if (/\b(?:fetch|importScripts)\s*\(/i.test(stripped) || /\bnew\s+(?:XMLHttpRequest|WebSocket|EventSource)\b/i.test(stripped) || /\bsendBeacon\s*\(/i.test(stripped)) {
    add('NETWORK_API', 'script code calls a network API (fetch, XHR, WebSocket, EventSource, sendBeacon or importScripts)')
  }
  if (/\b(?:https?|wss?|ftp):\/\//i.test(stripped)) add('EXTERNAL_URL', 'an absolute http(s)/ws(s)/ftp URL is present outside XML namespaces')
  if (/\b(?:href|src|action|srcset)\s*=\s*["']\s*\/\//i.test(stripped)) add('PROTOCOL_RELATIVE_URL', 'an attribute uses a protocol-relative // URL')
  if (/<meta\b[^>]*http-equiv\s*=\s*["']?refresh/i.test(stripped)) add('META_REFRESH', 'a meta refresh tag is present')

  const hasInlineScript = /<script\b(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(stripped)
  if (!hasInlineScript) add('NO_INLINE_SCRIPT', 'no non-empty inline <script> block was found')
  const hasCanvas = /<canvas\b/i.test(stripped) || /createElement\s*\(\s*['"]canvas['"]\s*\)/i.test(stripped)
  if (!hasCanvas) warnings.push({ code: 'NO_CANVAS_MARKUP', message: 'no <canvas> element or createElement("canvas") call was found' })
  const features = {
    hasInlineScript,
    hasCanvas,
    hasGameIdToken: /\bO30\b/.test(stripped),
    hasFingerprintToken: /A4C9D231/.test(stripped),
    bytes: Buffer.byteLength(text, 'utf8'),
  }
  if (!features.hasGameIdToken || !features.hasFingerprintToken) {
    warnings.push({ code: 'IDENTITY_TOKENS_NOT_LITERAL', message: 'the fixed challenge identity O30 / A4C9D231 was not found as literal text in the HTML (computed values may still be present)' })
  }
  return { ready: issues.length === 0, issues, warnings, features }
}

/** Analyse raw file bytes: UTF-8, title, byte limits, offline readiness. */
export const analyseHtml = (bytes) => {
  const issues = []
  const warnings = []
  let text = ''
  let validUtf8 = true
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { validUtf8 = false; text = bytes.toString('utf8') }
  if (!validUtf8 || text.includes('\uFFFD')) issues.push({ code: 'INVALID_UTF8', message: 'file is not valid UTF-8' })
  const bytesCount = bytes.length
  if (bytesCount === 0) issues.push({ code: 'EMPTY_FILE', message: 'file is empty' })
  if (bytesCount > STATIC_FILE_LIMIT_BYTES) issues.push({ code: 'OVER_STATIC_FILE_LIMIT', message: 'file exceeds the 2 MiB static-channel per-file limit (' + bytesCount + ' bytes)' })
  else if (bytesCount > PILOT_TARGET_BYTES) warnings.push({ code: 'OVER_PILOT_TARGET', message: 'file exceeds the 1 MiB pilot target (' + bytesCount + ' bytes)' })
  const title = validUtf8 ? extractTitle(text) : null
  if (!title) issues.push({ code: 'MISSING_TITLE', message: 'no non-empty <title> element was found' })
  const offline = validUtf8 ? checkOffline(text) : { ready: false, issues: [], warnings: [], features: {} }
  for (const i of offline.issues) issues.push(i)
  for (const w of offline.warnings) warnings.push(w)
  const limits = {
    pilotTargetBytes: PILOT_TARGET_BYTES,
    staticFileLimitBytes: STATIC_FILE_LIMIT_BYTES,
    staticTotalLimitBytes: STATIC_TOTAL_LIMIT_BYTES,
    staticFileCountLimit: STATIC_FILE_COUNT_LIMIT,
    pilotTargetMet: bytesCount <= PILOT_TARGET_BYTES,
    staticChannelCompatible: bytesCount <= STATIC_FILE_LIMIT_BYTES,
  }
  return { ok: issues.length === 0, issues, warnings, title, validUtf8, limits, offline }
}

/** Build the portable manifest (no absolute paths, no timestamps except createdAt). */
export const buildManifest = ({ bytes, name, title }) => {
  const analysis = analyseHtml(bytes)
  return {
    schema: SCHEMA,
    generator: { skill: SKILL_NAME, version: SKILL_VERSION },
    createdAt: new Date().toISOString(),
    game: {
      id: GAME_IDENTITY.id,
      revision: GAME_IDENTITY.revision,
      rulesVersion: GAME_IDENTITY.rulesVersion,
      rulesFingerprint: GAME_IDENTITY.rulesFingerprint,
      title,
      originalTitle: ORIGINAL_TITLE,
    },
    file: { name, mime: 'text/html', bytes: bytes.length, sha256: sha256(bytes) },
    limits: analysis.limits,
    offline: { ready: analysis.offline.ready, issues: analysis.offline.issues, warnings: analysis.offline.warnings },
  }
}

/** Check an existing manifest object against fixed identity and actual bytes. Returns { ok, reasons, warnings }. */
export const checkManifestAgainstFile = (manifest, bytes, actualName) => {
  const reasons = []
  const warnings = []
  const bad = (code, message) => reasons.push({ code, message })
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { ok: false, reasons: [{ code: 'MANIFEST_NOT_OBJECT', message: 'manifest is not a JSON object' }], warnings }
  if (manifest.schema !== SCHEMA) bad('MANIFEST_SCHEMA_MISMATCH', 'manifest schema is not ' + SCHEMA)
  const game = manifest.game && typeof manifest.game === 'object' ? manifest.game : {}
  if (game.id !== GAME_IDENTITY.id) bad('GAME_ID_MISMATCH', 'manifest game.id must be ' + GAME_IDENTITY.id)
  if (game.revision !== GAME_IDENTITY.revision) bad('REVISION_MISMATCH', 'manifest game.revision must be ' + GAME_IDENTITY.revision)
  if (game.rulesVersion !== GAME_IDENTITY.rulesVersion) bad('RULES_VERSION_MISMATCH', 'manifest game.rulesVersion must be ' + GAME_IDENTITY.rulesVersion)
  if (game.rulesFingerprint !== GAME_IDENTITY.rulesFingerprint) bad('RULES_FINGERPRINT_MISMATCH', 'manifest game.rulesFingerprint must be ' + GAME_IDENTITY.rulesFingerprint)
  const file = manifest.file && typeof manifest.file === 'object' ? manifest.file : {}
  const actualSha = sha256(bytes)
  if (typeof file.sha256 !== 'string' || file.sha256.length === 0) bad('MANIFEST_SHA256_MISSING', 'manifest file.sha256 is missing')
  else if (file.sha256 !== actualSha) bad('SHA256_MISMATCH', 'manifest file.sha256 does not match the actual file bytes')
  if (!Number.isInteger(file.bytes) || file.bytes < 0) bad('MANIFEST_BYTES_MISSING', 'manifest file.bytes is missing')
  else if (file.bytes !== bytes.length) bad('BYTES_MISMATCH', 'manifest file.bytes does not match the actual file size')
  if (typeof file.name !== 'string' || file.name.length === 0) bad('MANIFEST_NAME_MISSING', 'manifest file.name is missing')
  else if (file.name !== actualName) warnings.push({ code: 'NAME_DIFFERS', message: 'manifest file.name differs from the actual file name; identity is checked by game id, revision and SHA256' })
  const htmlTitle = extractTitle(new TextDecoder('utf-8', { fatal: false }).decode(bytes))
  if (typeof game.title !== 'string' || game.title.length === 0) bad('MANIFEST_TITLE_MISSING', 'manifest game.title is missing')
  else if (htmlTitle !== null && game.title !== htmlTitle) bad('TITLE_MISMATCH', 'manifest game.title does not match the HTML <title>')
  if (!manifest.offline || manifest.offline.ready !== true) bad('OFFLINE_NOT_READY', 'manifest does not certify offline readiness')
  if (!manifest.limits || manifest.limits.staticChannelCompatible !== true) bad('STATIC_LIMIT_NOT_MET', 'manifest does not certify the 2 MiB static-channel file limit')
  return { ok: reasons.length === 0, reasons, warnings, actualSha, actualBytes: bytes.length }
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
      if (['title', 'template', 'manifest'].includes(name)) {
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

const readFileStrict = (path, label) => {
  try {
    const st = statSync(path)
    if (!st.isFile()) throw new Error(label + ' is not a regular file')
    return readFileSync(path)
  } catch (e) {
    throw new UsageError(label + ' cannot be read: ' + path + ' (' + e.code + ')')
  }
}

/** Rename ONLY the text of the HTML <title> element. Scripts, styles and visible markup are never touched. */
export const renameTitleInHtml = (text, newTitle) => {
  const escaped = escapeHtmlText(newTitle)
  let count = 0
  const html = text.replace(/(<title\b[^>]*>)([\s\S]*?)(<\/title\s*>)/i, (whole, open, inner, close) => {
    if (!inner.includes(ORIGINAL_TITLE)) return whole
    count = inner.split(ORIGINAL_TITLE).length - 1
    return open + inner.split(ORIGINAL_TITLE).join(escaped) + close
  })
  return { html, count }
}

const scaffold = (pos, flags) => {
  if (pos.length !== 1) throw new UsageError('usage: scaffold <new.html> [--title "<display title>"] [--template <file>] [--manifest <file>] [--json]')
  const outPath = resolve(pos[0])
  const templatePath = resolve(flags.template || DEFAULT_TEMPLATE)
  if (!/\.html?$/i.test(outPath)) throw new UsageError('output path must end with .html')
  if (existsSync(outPath)) throw new UsageError('refusing to overwrite existing path: ' + pos[0])
  if (resolve(outPath) === resolve(templatePath)) throw new UsageError('output path must differ from the template path')
  const templateBytes = readFileStrict(templatePath, 'template')
  if (!templateBytes.equals(readFileStrict(DEFAULT_TEMPLATE, 'bundled template'))) throw new UsageError('This pilot only assigns O30 identity to the bundled game. Use verify for other HTML files.')
  const analysis = analyseHtml(templateBytes)
  if (!analysis.validUtf8) throw new UsageError('template is not valid UTF-8')
  if (templateBytes.length === 0) throw new UsageError('template is empty')
  if (!analysis.title) throw new UsageError('template has no non-empty <title> element')
  let html = templateBytes.toString('utf8')
  let title = analysis.title
  let replaced = 0
  if (flags.title !== undefined) {
    const v = validateTitle(flags.title)
    if (!v.ok) throw new UsageError('invalid title: ' + v.reason)
    title = v.title
    if (title !== ORIGINAL_TITLE) {
      const r = renameTitleInHtml(html, title)
      if (r.count === 0) throw new UsageError('HTML <title> does not contain the literal "' + ORIGINAL_TITLE + '"; refusing a silent no-op rename')
      html = r.html
      replaced = r.count
    }
  }
  const outBytes = Buffer.from(html, 'utf8')
  const outAnalysis = analyseHtml(outBytes)
  if (!outAnalysis.ok) throw new UsageError('scaffolded game fails verification: ' + outAnalysis.issues.map((i) => i.code).join(', '))
  const manifestPath = resolve(flags.manifest || outPath.replace(/\.html?$/i, '') + '.manifest.json')
  if (existsSync(manifestPath)) throw new UsageError('refusing to overwrite existing manifest: ' + manifestPath)
  const manifest = buildManifest({ bytes: outBytes, name: basename(outPath), title: outAnalysis.title })
  mkdirSync(dirname(outPath), { recursive: true })
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(outPath, outBytes, { flag: 'wx' })
  try {
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  } catch (e) {
    try { unlinkSync(outPath) } catch { /* best effort */ }
    throw new UsageError('could not write manifest: ' + e.code)
  }
  return {
    ok: true,
    command: 'scaffold',
    file: { path: pos[0], name: basename(outPath), bytes: outBytes.length, sha256: manifest.file.sha256 },
    manifest: { path: flags.manifest || outPath.replace(/\.html?$/i, '') + '.manifest.json' },
    game: manifest.game,
    titleReplaced: replaced,
    limits: manifest.limits,
    offline: { ready: manifest.offline.ready, warnings: manifest.offline.warnings },
  }
}

const verify = (pos, flags) => {
  if (pos.length !== 1) throw new UsageError('usage: verify <file.html> [--manifest <file>] [--json]')
  const filePath = resolve(pos[0])
  const bytes = readFileStrict(filePath, 'game file')
  const analysis = analyseHtml(bytes)
  const result = {
    ok: analysis.ok,
    command: 'verify',
    file: { name: basename(filePath), bytes: bytes.length, sha256: sha256(bytes) },
    title: analysis.title,
    game: { ...GAME_IDENTITY, title: analysis.title },
    limits: analysis.limits,
    offline: { ready: analysis.offline.ready, issues: analysis.offline.issues, warnings: analysis.offline.warnings },
    features: analysis.offline.features || {},
    issues: [...analysis.issues],
    warnings: [...analysis.warnings],
    manifest: null,
  }
  if (flags.manifest !== undefined) {
    let manifest
    try { manifest = JSON.parse(readFileSync(resolve(flags.manifest), 'utf8')) } catch (e) {
      result.issues.push({ code: 'MANIFEST_UNREADABLE', message: 'manifest cannot be read or parsed: ' + flags.manifest })
      manifest = null
    }
    if (manifest !== null) {
      const cm = checkManifestAgainstFile(manifest, bytes, basename(filePath))
      result.manifest = { path: flags.manifest, ok: cm.ok, reasons: cm.reasons, warnings: cm.warnings }
      for (const r of cm.reasons) result.issues.push(r)
      for (const w of cm.warnings) result.warnings.push(w)
    }
    result.ok = result.issues.length === 0
  }
  return result
}

const printHuman = (r) => {
  if (r.command === 'scaffold') {
    console.log('OK  scaffolded ' + r.file.name + ' (' + r.file.bytes + ' bytes)')
    console.log('    sha256   ' + r.file.sha256)
    console.log('    title    ' + r.game.title + (r.titleReplaced ? ' (' + r.titleReplaced + ' literal replacement' + (r.titleReplaced === 1 ? '' : 's') + ')' : ''))
    console.log('    manifest ' + r.manifest.path)
    console.log('    limits   pilot target ' + (r.limits.pilotTargetMet ? 'met' : 'EXCEEDED') + ', static channel ' + (r.limits.staticChannelCompatible ? 'compatible' : 'INCOMPATIBLE'))
    console.log('    offline  ' + (r.offline.ready ? 'ready' : 'NOT READY'))
    for (const w of r.offline.warnings) console.log('    warning  ' + w.code + ': ' + w.message)
    return
  }
  console.log((r.ok ? 'OK  ' : 'FAIL ') + r.file.name + ' (' + r.file.bytes + ' bytes, sha256 ' + r.file.sha256 + ')')
  console.log('    title    ' + (r.title === null ? '(none)' : r.title))
  console.log('    identity ' + r.game.id + ' rev ' + r.game.revision + ' rules v' + r.game.rulesVersion + ' fp ' + r.game.rulesFingerprint)
  console.log('    limits   pilot target ' + (r.limits.pilotTargetMet ? 'met' : 'EXCEEDED') + ', static channel ' + (r.limits.staticChannelCompatible ? 'compatible' : 'INCOMPATIBLE'))
  console.log('    offline  ' + (r.offline.ready ? 'ready' : 'NOT READY'))
  if (r.manifest) console.log('    manifest ' + (r.manifest.ok ? 'matches' : 'DOES NOT MATCH') + ' ' + r.manifest.path)
  for (const i of r.issues) console.log('    ISSUE    ' + i.code + ': ' + i.message)
  for (const w of r.warnings) console.log('    warning  ' + w.code + ': ' + w.message)
}

// ---- self test ----
const runCheck = () => {
  const tmp = mkdtempSync(join(tmpdir(), 'creator-game-check-'))
  const usage = join(tmp, 'usage')
  const env = { ...process.env, KYBERNOS_SKILL_USAGE_DIR: usage }
  const script = fileURLToPath(import.meta.url)
  const run = (...args) => {
    const r = spawnSyncNode(script, args, env)
    return r
  }
  let passed = 0
  const failures = []
  const check = (name, cond, detail) => {
    if (cond) { passed += 1; console.log('PASS ' + name) } else { failures.push(name + (detail ? ': ' + detail : '')); console.log('FAIL ' + name + (detail ? ': ' + detail : '')) }
  }
  const fixture = [
    '<!doctype html>',
    '<html lang="fr"><head><meta charset="utf-8">',
    '<title>Orbite 30</title>',
    '<style>body{margin:0}canvas{display:block}</style>',
    '</head><body>',
    '<h1>Orbite 30</h1>',
    '<canvas id="c" width="360" height="640"></canvas>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"></svg>',
    '<script>',
    "const SAVE_KEY = 'Orbite 30'; const GAME_ID = 'O30'; const RULES = 'A4C9D231';",
    'function draw(){ const ctx = document.getElementById("c").getContext("2d"); ctx.fillRect(0,0,10,10); }',
    'draw();',
    '</script>',
    '</body></html>',
    '',
  ].join('\n')
  try {
    const original = readFileSync(DEFAULT_TEMPLATE, 'utf8')
    writeFileSync(join(tmp, 'fixture.html'), original)
    writeFileSync(join(tmp, 'other.html'), fixture)
    check('unrelated games cannot receive O30 identity', run('scaffold', join(tmp, 'wrong.html'), '--template', join(tmp, 'other.html')).status !== 0)
    // 1. scaffold default title
    let r = run('scaffold', join(tmp, 'a.html'), '--template', join(tmp, 'fixture.html'), '--json')
    let j = r.status === 0 ? JSON.parse(r.stdout) : null
    check('scaffold exits 0', r.status === 0, r.stderr)
    check('scaffold copies template byte for byte when title is unchanged', j !== null && readFileSync(join(tmp, 'a.html')).equals(readFileSync(join(tmp, 'fixture.html'))))
    const manifestA = JSON.parse(readFileSync(join(tmp, 'a.manifest.json'), 'utf8'))
    check('manifest carries fixed game identity', manifestA.game.id === 'O30' && manifestA.game.revision === 1 && manifestA.game.rulesVersion === 1 && manifestA.game.rulesFingerprint === 'A4C9D231')
    check('manifest SHA256 matches actual file', manifestA.file.sha256 === sha256(readFileSync(join(tmp, 'a.html'))) && manifestA.file.bytes === readFileSync(join(tmp, 'a.html')).length)
    check('manifest has no absolute path', !JSON.stringify(manifestA).includes(tmp) && manifestA.file.name === 'a.html')
    check('manifest certifies limits and offline readiness', manifestA.offline.ready === true && manifestA.limits.pilotTargetMet === true && manifestA.limits.staticChannelCompatible === true)
    // 2. verify matches
    r = run('verify', join(tmp, 'a.html'), '--manifest', join(tmp, 'a.manifest.json'), '--json')
    check('verify exits 0 on untampered scaffold', r.status === 0, r.stdout + r.stderr)
    // 3. rename outside script/style only
    r = run('scaffold', join(tmp, 'b.html'), '--title', 'Orbite 31 — Nuit', '--template', join(tmp, 'fixture.html'), '--json')
    j = r.status === 0 ? JSON.parse(r.stdout) : null
    const renamed = readFileSync(join(tmp, 'b.html'), 'utf8')
    check('rename exits 0', r.status === 0, r.stderr)
    check('rename changes only <title> text, never visible markup', renamed === original.replace('<title>Orbite 30</title>', '<title>Orbite 31 — Nuit</title>'))
    check('rename leaves script literals and fixed identity untouched', renamed.includes('O30-1-1-A4C9D231-'))
    check('rename keeps manifest identity fixed and updates title', j !== null && j.game.id === 'O30' && j.game.revision === 1 && j.game.rulesVersion === 1 && j.game.rulesFingerprint === 'A4C9D231' && j.game.title === 'Orbite 31 — Nuit')
    r = run('verify', join(tmp, 'b.html'), '--manifest', join(tmp, 'b.manifest.json'), '--json')
    check('verify exits 0 after cosmetic rename', r.status === 0, r.stdout + r.stderr)
    // 3b. HTML escaping in title
    r = run('scaffold', join(tmp, 'c.html'), '--title', 'A & B', '--template', join(tmp, 'fixture.html'))
    const cHtml = readFileSync(join(tmp, 'c.html'), 'utf8')
    check('title ampersand is HTML-escaped', r.status === 0 && cHtml.includes('<title>A &amp; B</title>'))
    r = run('verify', join(tmp, 'c.html'), '--manifest', join(tmp, 'c.manifest.json'))
    check('verify decodes escaped title and matches manifest', r.status === 0, r.stdout + r.stderr)
    // 4. refusals
    r = run('scaffold', join(tmp, 'a.html'), '--template', join(tmp, 'fixture.html'))
    check('scaffold refuses existing output path', r.status !== 0 && readFileSync(join(tmp, 'a.html')).length > 0)
    r = run('scaffold', join(tmp, 'd.html'), '--title', '<script>alert(1)</script>', '--template', join(tmp, 'fixture.html'))
    check('scaffold refuses unsafe title', r.status !== 0 && !existsSync(join(tmp, 'd.html')))
    r = run('scaffold', join(tmp, 'e.html'), '--title', 'x'.repeat(61), '--template', join(tmp, 'fixture.html'))
    check('scaffold refuses overlong title', r.status !== 0 && !existsSync(join(tmp, 'e.html')))
    writeFileSync(join(tmp, 'no-title.html'), '<html><body>nothing</body></html>')
    r = run('scaffold', join(tmp, 'f.html'), '--template', join(tmp, 'no-title.html'))
    check('scaffold refuses template without title', r.status !== 0 && !existsSync(join(tmp, 'f.html')))
    // 5. tamper detection
    writeFileSync(join(tmp, 'tampered.html'), Buffer.concat([readFileSync(join(tmp, 'a.html')), Buffer.from(' ')]))
    r = run('verify', join(tmp, 'tampered.html'), '--manifest', join(tmp, 'a.manifest.json'), '--json')
    check('verify rejects a modified file against manifest', r.status !== 0 && (() => { try { return JSON.parse(r.stdout).issues.some((i) => i.code === 'SHA256_MISMATCH') } catch { return false } })())
    r = run('verify', join(tmp, 'a.html'), '--manifest', join(tmp, 'c.manifest.json'))
    check('verify rejects mismatched manifest title', r.status !== 0)
    // 6. offline failures
    const online = fixture.replace('<title>Orbite 30</title>', '<title>Orbite 30</title><script src="https://cdn.example/x.js"></script>')
    writeFileSync(join(tmp, 'online.html'), online)
    r = run('verify', join(tmp, 'online.html'), '--json')
    check('verify rejects external script URL', r.status !== 0 && JSON.parse(r.stdout).issues.some((i) => i.code === 'EXTERNAL_SCRIPT'))
    const online2 = fixture.replace('function draw(){', 'fetch("https://example.test/score"); function draw(){')
    writeFileSync(join(tmp, 'online2.html'), online2)
    r = run('verify', join(tmp, 'online2.html'), '--json')
    check('verify rejects fetch call and URL', r.status !== 0 && JSON.parse(r.stdout).issues.some((i) => i.code === 'NETWORK_API') && JSON.parse(r.stdout).issues.some((i) => i.code === 'EXTERNAL_URL'))
    // 7. byte limits
    const big = fixture.replace('</body>', '<!--' + 'x'.repeat(1100000) + '--></body>')
    writeFileSync(join(tmp, 'over-pilot.html'), big)
    r = run('verify', join(tmp, 'over-pilot.html'), '--json')
    j = JSON.parse(r.stdout)
    check('between 1 and 2 MiB: passes with pilot target warning', r.status === 0 && j.limits.pilotTargetMet === false && j.limits.staticChannelCompatible === true && j.warnings.some((w) => w.code === 'OVER_PILOT_TARGET'))
    const huge = fixture.replace('</body>', '<!--' + 'x'.repeat(2 * 1024 * 1024 + 10) + '--></body>')
    writeFileSync(join(tmp, 'over-2mib.html'), huge)
    r = run('verify', join(tmp, 'over-2mib.html'), '--json')
    j = JSON.parse(r.stdout)
    check('above 2 MiB: rejected before any transfer', r.status !== 0 && j.limits.staticChannelCompatible === false && j.issues.some((i) => i.code === 'OVER_STATIC_FILE_LIMIT'))
    // 8. usage counter: local, counts only, no content
    const counter = JSON.parse(readFileSync(join(usage, 'creator-game.json'), 'utf8'))
    const rawCounter = readFileSync(join(usage, 'creator-game.json'), 'utf8')
    check('usage counter counts calls and commands locally', counter.skill === 'creator-game' && counter.calls >= 4 && counter.byCommand.scaffold >= 2 && counter.byCommand.verify >= 2)
    check('usage counter stores no content or paths', !rawCounter.includes(tmp) && !rawCounter.includes('Orbite 31') && !rawCounter.includes('fixture') && Object.keys(counter).sort().join(',') === 'byCommand,calls,firstUsedAt,lastUsedAt,skill')
  } catch (e) {
    failures.push('exception: ' + (e && e.stack ? e.stack : String(e)))
    console.log('FAIL exception: ' + (e && e.stack ? e.stack : String(e)))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  // 9. bundled real template, when present
  if (existsSync(DEFAULT_TEMPLATE)) {
    const bytes = readFileSync(DEFAULT_TEMPLATE)
    const a = analyseHtml(bytes)
    check('bundled template: valid UTF-8, within 2 MiB static limit', a.validUtf8 && a.limits.staticChannelCompatible, a.issues.map((i) => i.code).join(','))
    check('bundled template: offline ready', a.offline.ready, a.offline.issues.map((i) => i.code).join(','))
    check('bundled template: <title> carries literal Orbite 30', renameTitleInHtml(bytes.toString('utf8'), 'X').count > 0)
    check('bundled template: under 1 MiB pilot target', a.limits.pilotTargetMet)
    console.log('INFO bundled template ' + DEFAULT_TEMPLATE + ': ' + bytes.length + ' bytes, sha256 ' + sha256(bytes) + ', title "' + a.title + '", pilot target ' + (a.limits.pilotTargetMet ? 'met' : 'EXCEEDED'))
    if (a.warnings.length) console.log('INFO bundled template warnings: ' + a.warnings.map((w) => w.code).join(', '))
  } else {
    console.log('SKIP bundled template not present yet at ' + DEFAULT_TEMPLATE + ' (synthetic fixture checks ran)')
  }
  console.log('SUMMARY ' + passed + ' passed, ' + failures.length + ' failed')
  return failures.length === 0 ? 0 : 1
}

const spawnSyncNode = (script, args, env) => {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env })
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
}

const HELP = `creator-game ${SKILL_VERSION} — standalone Canvas game scaffolder and verifier (Node builtins only)

Usage:
  node scripts/game.mjs scaffold <new.html> [--title "<display title>"] [--template <file>] [--manifest <file>] [--json]
      Copy the bundled template templates/Orbite-30.html to a new path, optionally change the cosmetic
      display title by replacing the HTML <title> text only (literal "Orbite 30"; never scripts,
      styles or visible markup; fixed challenge identity untouched),
      verify byte limits and offline readiness, and write a SHA256 manifest next to the HTML.
  node scripts/game.mjs verify <file.html> [--manifest <file>] [--json]
      Verify UTF-8, non-empty <title>, offline readiness, the 1 MiB pilot target (warning) and the
      2 MiB static-channel per-file limit (hard). With --manifest, also match game id/revision/rules/
      SHA256/bytes/title against the actual file.
  node scripts/game.mjs --check
      Self-test in a temporary folder (synthetic fixture, plus the bundled template when present).
  node scripts/game.mjs --help

Fixed challenge identity: O30 · revision 1 · rules version 1 · rules fingerprint A4C9D231
Limits: pilot target 1,048,576 bytes (warning only), static per-file limit 2,097,152 bytes (hard),
        static batch 4 MiB / 50 files.
Manifest: <new.html without .html>.manifest.json (or --manifest), schema ${SCHEMA}.
Usage counter: local ${'<usage-dir>'}/creator-game.json, counts only (no paths, titles, scores or arguments).`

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
    if (cmd === 'scaffold') result = scaffold(pos.slice(1), flags)
    else if (cmd === 'verify') result = verify(pos.slice(1), flags)
    else throw new UsageError('unknown command: ' + cmd)
    recordUsage(cmd)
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
