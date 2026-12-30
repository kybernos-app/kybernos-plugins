#!/usr/bin/env node
// creator-game — build standalone offline games from templates/frame.html and engines/*.js.
// Plain Node.js, built-in modules only, no network, no install, no browser.
//
//   node scripts/build.mjs all <new-dir> [--seed <uint32>] [--level <1-3>]
//   node scripts/build.mjs <puzzle|fusion|arcade> <new-dir> [--title "<display title>"] [--seed <uint32>] [--level <1-3>]
//   node scripts/build.mjs --help
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordUsage, validateTitle } from './game.mjs'

export const BUILD_VERSION = '1.0.0'
export const MAX_UINT32 = 0xffffffff
export const DEFAULT_LEVEL = 2
export const LEVELS = [1, 2, 3]
const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_DIR = resolve(HERE, '..')
const TEMPLATE_PATH = join(SKILL_DIR, 'templates', 'frame.html')
const ENGINES_DIR = join(SKILL_DIR, 'engines')

// Accent and base are real CSS colours: they feed both the template variables and
// the share canvas (config.color / config.base) read by templates/frame.html.
// Accents are gold, mint and peach; bases are dark navy, dark green and dark plum.
export const VARIANTS = Object.freeze({
  puzzle: Object.freeze({
    type: 'puzzle',
    title: 'Phare de nuit',
    accentName: 'gold', color: '#ffd166',
    baseName: 'navy', base: '#0b1730',
    guide: 'Touchez les tuiles pour les faire tourner et guider la lumière jusqu’au phare.',
    hint: 'Touchez une tuile pour la tourner · Objectif : allumer le phare.',
    file: 'puzzle.html',
  }),
  fusion: Object.freeze({
    type: 'fusion',
    title: 'Jardin lunaire',
    accentName: 'mint', color: '#8ff0c0',
    baseName: 'green', base: '#0b2a21',
    guide: 'Plantez dans les cases vides. Reliez au moins trois fleurs identiques par les côtés pour les faire fusionner.',
    hint: 'Touchez une case vide pour planter · Trois fleurs identiques voisines éclosent.',
    file: 'fusion.html',
  }),
  arcade: Object.freeze({
    type: 'arcade',
    title: 'Canyon solaire',
    accentName: 'peach', color: '#ffb38a',
    baseName: 'plum', base: '#24122e',
    guide: 'Pilotez l’avion au doigt ou avec les flèches, évitez les barrières et traversez les médaillons centraux.',
    hint: 'Glissez pour piloter · Flèches gauche/droite · Évitez les barrières, visez les médaillons.',
    file: 'arcade.html',
  }),
})
export const BUILD_ORDER = Object.freeze(['puzzle', 'fusion', 'arcade'])
const REQUIRED_MARKERS = ['TITLE', 'COLOR', 'BASE', 'ENGINE', 'CONFIG']

export class UsageError extends Error {}
export class BuildError extends Error {}

/** ASCII-only slug tag prefix for a type: PUZZLE, FUSION, ARCADE. */
export const tagPrefix = (type) => type.toUpperCase()

/** First 8 uppercase hex digits of SHA-256 over the exact engine source bytes. */
export const engineFingerprint = (engineSource) =>
  createHash('sha256').update(engineSource, 'utf8').digest('hex').slice(0, 8).toUpperCase()

/**
 * Challenge tag stored in config.tag and checked by the frame's join form:
 * <TYPE letters>-1-<8 uppercase hex derived from the engine source>.
 */
export const makeTag = (type, engineSource) => {
  if (!(type in VARIANTS)) throw new BuildError('unknown game type: ' + type)
  const tag = tagPrefix(type) + '-1-' + engineFingerprint(engineSource)
  if (!/^[A-Z]+-1-[A-F0-9]{8}$/.test(tag)) throw new BuildError('invalid tag: ' + tag)
  return tag
}

/** Default seed: the UTC calendar date as YYYYMMDD, a uint32 (changes daily at 00:00 UTC). */
export const dailySeed = (now = new Date()) =>
  now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate()

export const parseSeed = (raw) => {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) throw new UsageError('--seed must be an unsigned 32-bit integer (0..4294967295)')
  const n = Number(raw.trim())
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_UINT32) throw new UsageError('--seed must be an unsigned 32-bit integer (0..4294967295)')
  return n
}

export const parseLevel = (raw) => {
  if (typeof raw !== 'string' || !/^[123]$/.test(raw.trim())) throw new UsageError('--level must be 1, 2 or 3')
  return Number(raw.trim())
}

const escapeHtml = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

// JSON embedded in an inline <script>: escape characters that could close the tag or
// break old parsers. The decoded JS value stays exactly the same.
const jsonForScript = (value) => JSON.stringify(value)
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

const readTextStrict = (path, label) => {
  try {
    const st = statSync(path)
    if (!st.isFile()) throw new Error('not a regular file')
    return readFileSync(path, 'utf8')
  } catch (e) {
    throw new BuildError(label + ' cannot be read: ' + path + ' (' + (e.code || e.message) + ')')
  }
}

/** Read the shared frame and check every required %%MARKER%% is present. */
export const loadTemplate = (path = TEMPLATE_PATH) => {
  const template = readTextStrict(path, 'template')
  if (template.length === 0) throw new BuildError('template is empty: ' + path)
  for (const marker of REQUIRED_MARKERS) {
    if (!template.includes('%%' + marker + '%%')) throw new BuildError('template is missing placeholder %%' + marker + '%%')
  }
  return template
}

/**
 * Pure renderer. Substitutes template placeholders in one pass so engine or config text
 * is never itself treated as a placeholder. Returns { html, config, tag, bytes }.
 */
export const renderGame = ({ type, template, engineSource, now = new Date(), seed, level, title }) => {
  const v = VARIANTS[type]
  if (!v) throw new BuildError('unknown game type: ' + type)
  if (typeof engineSource !== 'string' || engineSource.trim().length === 0) throw new BuildError('engine source is empty for ' + type)
  if (/<\/script/i.test(engineSource)) throw new BuildError('engine source contains a closing script tag: ' + type)
  const resolvedTitle = title === undefined ? v.title : title
  const tag = makeTag(type, engineSource)
  const config = {
    type: v.type,
    base: v.base,
    color: v.color,
    tag,
    seed: seed === undefined ? dailySeed(now) : seed,
    level: level === undefined ? DEFAULT_LEVEL : level,
    guide: v.guide,
    hint: v.hint,
  }
  const replacements = {
    TITLE: escapeHtml(resolvedTitle),
    COLOR: v.color,
    BASE: v.base,
    ENGINE: engineSource,
    CONFIG: jsonForScript(config),
  }
  const used = new Set()
  const html = template.replace(/%%([A-Z][A-Z0-9_]*)%%/g, (_whole, key) => {
    if (!(key in replacements)) throw new BuildError('template has an unknown placeholder: %%' + key + '%%')
    used.add(key)
    return replacements[key]
  })
  for (const marker of REQUIRED_MARKERS) {
    if (!used.has(marker)) throw new BuildError('template placeholder was not substituted: %%' + marker + '%%')
  }
  return { html, config, tag, bytes: Buffer.byteLength(html, 'utf8') }
}

const parseArgs = (argv) => {
  const pos = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') { pos.push(...argv.slice(i + 1)); break }
    if (a === '--help' || a === '-h') { flags.help = true; continue }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      const name = eq === -1 ? a.slice(2) : a.slice(2, eq)
      if (!['title', 'seed', 'level'].includes(name)) throw new UsageError('unknown option --' + name)
      if (Object.prototype.hasOwnProperty.call(flags, name)) throw new UsageError('option --' + name + ' was given more than once')
      let value
      if (eq !== -1) value = a.slice(eq + 1)
      else {
        value = argv[++i]
        if (value === undefined) throw new UsageError('missing value for --' + name)
      }
      flags[name] = value
      continue
    }
    pos.push(a)
  }
  return { pos, flags }
}

const formatBytes = (n) => n.toLocaleString('en-US')

/**
 * Build the selected games into outDir. Refuses to overwrite any existing output and
 * validates every input and rendering before the first write.
 */
export const build = ({ target, outDir, title, seed, level, now = new Date(), templatePath = TEMPLATE_PATH, enginesDir = ENGINES_DIR }) => {
  const key = typeof target === 'string' ? target.toLowerCase() : ''
  const types = key === 'all' ? [...BUILD_ORDER] : (key in VARIANTS ? [key] : null)
  if (!types) throw new UsageError('game must be all, puzzle, fusion or arcade')
  if (title !== undefined && key === 'all') throw new UsageError('--title only applies to a single game type (puzzle, fusion or arcade)')
  if (typeof outDir !== 'string' || outDir.trim() === '') throw new UsageError('missing output directory <new-dir>')
  const dir = resolve(outDir)
  const resolvedSeed = seed === undefined ? dailySeed(now) : seed
  const resolvedLevel = level === undefined ? DEFAULT_LEVEL : level
  if (!Number.isSafeInteger(resolvedSeed) || resolvedSeed < 0 || resolvedSeed > MAX_UINT32) throw new UsageError('seed must be a uint32')
  if (!LEVELS.includes(resolvedLevel)) throw new UsageError('level must be 1, 2 or 3')

  let resolvedTitle
  if (title !== undefined) {
    const checked = validateTitle(title)
    if (!checked.ok) throw new UsageError('invalid --title: ' + checked.reason)
    resolvedTitle = checked.title
  }

  // Inputs first: nothing is written when an engine is missing or the template is invalid.
  const template = loadTemplate(templatePath)
  const prepared = types.map((type) => {
    const v = VARIANTS[type]
    const enginePath = join(enginesDir, type + '.js')
    const engineSource = readTextStrict(enginePath, 'engine ' + type)
    const rendered = renderGame({
      type, template, engineSource, now,
      seed: resolvedSeed, level: resolvedLevel,
      title: type === key ? resolvedTitle : undefined,
    })
    return { type, v, enginePath, engineFingerprint: engineFingerprint(engineSource), ...rendered, outPath: join(dir, v.file) }
  })

  // Output guards before writing anything.
  if (existsSync(dir) && !statSync(dir).isDirectory()) throw new BuildError('output path exists and is not a directory: ' + dir)
  for (const item of prepared) {
    if (existsSync(item.outPath)) throw new BuildError('refusing to overwrite existing file: ' + item.outPath)
  }
  mkdirSync(dir, { recursive: true })
  const written = []
  try {
    for (const item of prepared) {
      // 'wx' is an extra race guard: exclusive create, refuses an existing target.
      try {
        writeFileSync(item.outPath, item.html, { encoding: 'utf8', flag: 'wx' })
      } catch (e) {
        if (e.code === 'EEXIST') throw new BuildError('refusing to overwrite existing file: ' + item.outPath)
        throw new BuildError('cannot write ' + item.outPath + ': ' + (e.code || e.message))
      }
      written.push(item.outPath)
    }
  } catch (e) {
    // Roll back only the files this invocation created; never touch pre-existing files.
    for (const p of written) { try { unlinkSync(p) } catch { /* best effort */ } }
    throw e
  }
  return {
    outDir: dir,
    seed: resolvedSeed,
    level: resolvedLevel,
    games: prepared.map(({ type, v, config, tag, bytes, html, outPath, engineFingerprint: fp }) => ({
      type, title: type === key && resolvedTitle !== undefined ? resolvedTitle : v.title,
      path: outPath, file: v.file, bytes, sha256: createHash('sha256').update(html, 'utf8').digest('hex'),
      tag, fingerprint: fp, seed: config.seed, level: config.level, accent: v.accentName, base: v.baseName,
    })),
  }
}

export const HELP = `creator-game build ${BUILD_VERSION} — standalone offline Canvas games from one shared frame

Usage:
  node scripts/build.mjs all <new-dir> [--seed <uint32>] [--level <1-3>]
      Build puzzle.html, fusion.html and arcade.html in <new-dir>.

  node scripts/build.mjs <puzzle|fusion|arcade> <new-dir> [--title "<display title>"] [--seed <uint32>] [--level <1-3>]
      Build one game, <type>.html, in <new-dir>.

Options:
  --title   Only with a single type. Trimmed, spaces collapsed, at most 60 characters,
            restricted to letters, digits, spaces and ' ’ - – — : ! ? , ( ) . · « » + &.
            Unsafe or empty titles are refused. HTML-escaped in <title> and <h1>.
            Defaults: puzzle "Phare de nuit", fusion "Jardin lunaire", arcade "Canyon solaire".
  --seed    Unsigned 32-bit integer 0..4294967295. Default: UTC date as YYYYMMDD.
  --level   1 (Découverte), 2 (Classique, default) or 3 (Expert).
  --help, -h  Show this help.

Outputs in <new-dir> (never overwritten; existing targets refuse the whole build):
  puzzle.html  Phare de nuit   — tap tiles to rotate them and light the lighthouse
  fusion.html  Jardin lunaire  — plant in an empty cell next to 3 identical blooms, cascade
  arcade.html  Canyon solaire  — steer the aircraft by tap/drag or arrows, avoid barriers,
                                 cross the central medallions

Challenge tag (config.tag): <TYPE>-1-<8 uppercase hex>, the first 8 hex digits of the
SHA-256 of the exact engine source. Challenge code shown by the game: TAG-LEVEL-SEEDHEX.

Usage counting: recordUsage from scripts/game.mjs (counts only, no paths/titles/arguments).
Exit codes: 0 success, 1 build failure (missing input, refused overwrite), 2 usage error.`

const main = (argv) => {
  let parsed
  try { parsed = parseArgs(argv) } catch (e) {
    console.error('ERROR ' + e.message)
    return 2
  }
  const { pos, flags } = parsed
  if (flags.help) { console.log(HELP); return 0 }
  try {
    if (pos.length !== 2) throw new UsageError('expected <all|puzzle|fusion|arcade> <new-dir>')
    const [target, outDir] = pos
    const seed = flags.seed === undefined ? undefined : parseSeed(flags.seed)
    const level = flags.level === undefined ? undefined : parseLevel(flags.level)
    const result = build({ target, outDir, title: flags.title, seed, level })
    recordUsage('build')
    console.log('OK  built ' + result.games.length + ' game' + (result.games.length === 1 ? '' : 's') + ' in ' + result.outDir + ' (seed ' + result.seed + ', level ' + result.level + ')')
    for (const g of result.games) {
      console.log('    ' + g.file + '  ' + g.title)
      console.log('      ' + formatBytes(g.bytes) + ' bytes, sha256 ' + g.sha256)
      console.log('      tag ' + g.tag + '  accent ' + g.accent + '  base ' + g.base + '  seed ' + g.seed + '  level ' + g.level)
    }
    return 0
  } catch (e) {
    if (e instanceof UsageError) {
      console.error('ERROR ' + e.message)
      return 2
    }
    console.error('ERROR ' + (e && e.message ? e.message : String(e)))
    return 1
  }
}

// Canonicalise both sides: /var, /tmp and some project paths are symlinks, and
// import.meta.url carries the real path while argv[1] keeps the invoked one.
const invokedAsMain = (() => {
  if (!process.argv[1]) return false
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
  }
})()

if (invokedAsMain) {
  process.exitCode = main(process.argv.slice(2))
}
