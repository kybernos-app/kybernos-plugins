// The plugin registry (docs/dev/plugin-contract.md, sections 5, 6, 14 and 17): reads the Kybernos plugins DSH has installed, checks them, and gives the
// owner of an extension point what they contribute. Pure Node (fs, path), no DSH service: testable on a temp folder.
//
// The installing is DSH's own (its plugin manager: an npm name, a GitHub address, a tarball or a local directory, pnpm in the profile). This registry only
// READS what it left, never installs, never runs, never imports:
//   <profile>/package.json                    `dependencies` (what is installed, and from where) and `dsh.profile.bundles` (what is selected)
//   <profile>/node_modules/<name>/plugin.json the manifest of a Kybernos plugin (a package without one is not ours and is left alone)
//   <package>/<extends[].dir>/*.json          the contributions of a DATA plugin whose point takes JSON: one file each, checked by the point's own validator
//   <package>/<extends[].dir>/<folder>/**     a DATA plugin whose point takes folders: one folder each, its files read whole and checked by the point's validator
//   <stateFile>                                { consented: { "<id>": true } }: the person has read and accepted the instructions a plugin brings
//
// A data plugin is a DSH bundle whose patch is EMPTY (no entry names a module, so DSH loads no JavaScript), or a plain dependency. Anything that could make
// DSH load or run something of its own (a client entry, an install script, a bin, a patch with entries) makes it invalid. A symbolic link is followed only at
// the top, to the profile's own store or to the folder the person linked (`link:`/`file:`), and never inside a package. A folder that fails any check is
// listed as `invalid` with its reasons and left out; scanning can never throw to the caller.
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { manifestErrors } from './manifest.mjs'
import { compareVersions, satisfies } from './version.mjs'

export const LIMITS = { manifest: 64 * 1024, file: 256 * 1024, files: 32, plugins: 64, perPlugin: 64, profile: 1024 * 1024, patch: 16 * 1024, folderFiles: 50, folderBytes: 1024 * 1024, folderDepth: 4 }
/** What a plugin can be, in the order the card says it: only one is `ok`. */
export const STATUSES = ['ok', 'disabled', 'needs-consent', 'needs-dsh', 'needs-kybernos', 'missing-dependency', 'incompatible-point', 'revoked', 'invalid']

const NPM_NAME = /^(@[a-z0-9][a-z0-9._-]{0,63}\/)?[a-z0-9][a-z0-9._-]{0,63}$/
const OWNER = /^[a-z][a-z0-9-]{1,31}\/[a-z][a-z0-9-]{1,39}$/
const POINT = /^[a-z][a-z0-9-]{1,31}$/
const POINT_VERSION = /^\d+\.\d+$/
/** The name of one folder contribution: the family of the JSON filter below, without its extension. */
const FOLDER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
const lstat = (path) => { try { return lstatSync(path) } catch (e) { return null } }
/** A line of text from a file nobody vouches for: printable, bounded, so it can be shown and logged without surprise. */
const tidy = (v, max = 60) => (typeof v === 'string' ? Array.from(v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim()).slice(0, max).join('') : '')

/** Reads one file as bounded text. `{ text }` or `{ error }`. A symbolic link, a directory or a file over the bound is an error, never read. */
export function readBounded (path, max) {
  const st = lstat(path)
  if (st === null) return { error: 'is missing' }
  if (st.isSymbolicLink()) return { error: 'is a symbolic link' }
  if (!st.isFile()) return { error: 'is not a file' }
  if (st.size > max) return { error: 'is larger than ' + Math.round(max / 1024) + ' KiB' }
  try { return { text: readFileSync(path, 'utf8') } } catch (e) { return { error: 'cannot be read' } }
}

const readJson = (path, max) => { const r = readBounded(path, max); if (r.error !== undefined) return { error: r.error }; try { return { value: JSON.parse(r.text) } } catch (e) { return { error: 'is not valid JSON' } } }
/** Where a dependency came from: a folder the person pointed at (`file:`, `link:`, a path), or anything DSH fetched (a registry, GitHub, a tarball). */
const sourceOf = (spec) => (/^(file:|link:|\/|\.{1,2}\/)/.test(spec) ? 'local' : 'unlisted')

/**
 * What could make DSH load or run something of a "data" package on its own. Returns the reasons (empty = a data package is what it says).
 * The patch must be an empty list (`[]`, comments allowed): an entry that names a module is code DSH would load. A browser entry, an install script, a
 * command or any other `dsh` key is refused for the same reason.
 */
export function dataPackageProblems (pkg, packageDir) {
  const out = []
  const dsh = plain(pkg.dsh) ? pkg.dsh : {}
  for (const k of Object.keys(dsh)) if (k !== 'bundle') out.push('package.json dsh.' + k + ' would make DSH load code')
  if (plain(dsh.bundle)) {
    for (const k of Object.keys(dsh.bundle)) if (k !== 'patch') out.push('package.json dsh.bundle.' + k + ' is not allowed in a data plugin')
    if (typeof dsh.bundle.patch === 'string') {
      if (!/^(?!\/)(?!.*\.\.)[A-Za-z0-9._/-]{1,120}$/.test(dsh.bundle.patch)) out.push('dsh.bundle.patch is not a path inside the package')
      else {
        const r = readBounded(join(packageDir, dsh.bundle.patch), LIMITS.patch)
        if (r.error !== undefined) out.push('the patch ' + r.error)
        else if (r.text.replace(/#[^\n]*/g, '').replace(/\s+/g, '') !== '[]' && r.text.replace(/#[^\n]*/g, '').trim() !== '') out.push('the patch names modules DSH would load: a data plugin has an empty patch')
      }
    } else if (dsh.bundle.patch !== undefined) out.push('dsh.bundle.patch is not a path')
  }
  if (plain(pkg.scripts)) for (const k of ['preinstall', 'install', 'postinstall', 'prepare']) if (pkg.scripts[k] !== undefined) out.push('package.json scripts.' + k + ' would run on install')
  if (pkg.bin !== undefined) out.push('package.json bin would put a command on the path')
  return out
}

/**
 * The Kybernos plugins DSH installed in `profileDir`, as records `{ id, package, spec, source, level, selected, hasBundle, folder, manifest, errors, info }`.
 * `manifest` is set only when the manifest and the package passed every check. A package without a `plugin.json` is not a Kybernos plugin: it is not listed.
 */
export function scanProfile (profileDir) {
  const records = []
  const read = readJson(join(profileDir, 'package.json'), LIMITS.profile)
  if (read.error !== undefined || !plain(read.value)) return records
  const deps = plain(read.value.dependencies) ? read.value.dependencies : {}
  const bundles = Array.isArray(read.value.dsh?.profile?.bundles) ? read.value.dsh.profile.bundles : []
  for (const name of Object.keys(deps).sort()) {
    if (records.length >= LIMITS.plugins) break
    if (!NPM_NAME.test(name) || name.startsWith('@local/') || name.startsWith('@deepseek-ai/')) continue // our own modules and the engine's are not plugins of this kind
    const rec = readPackage(profileDir, name, typeof deps[name] === 'string' ? deps[name] : '', bundles.includes(name))
    if (rec !== null) records.push(rec)
  }
  return records
}

function readPackage (profileDir, name, spec, selected) {
  const modules = join(profileDir, 'node_modules')
  const link = join(modules, ...name.split('/'))
  if (lstat(link) === null) return null
  const source = sourceOf(spec)
  const rec = { id: null, package: name, spec: tidy(spec, 120), source, level: source === 'local' ? 'local' : 'unlisted', selected, hasBundle: false, folder: link, manifest: null, errors: [], info: {} }
  let real
  try { real = realpathSync(link) } catch (e) { return null }
  let store
  try { store = realpathSync(modules) } catch (e) { return null }
  // pnpm links an installed package into its store (inside node_modules); only a folder the person deliberately linked may lead anywhere else
  if (!real.startsWith(store + sep) && source !== 'local') { rec.id = name; rec.errors.push('resolves outside the profile'); return rec }
  return inspectPackage(real, rec, name, source)
}

/**
 * What a package folder is, as a Kybernos plugin: its manifest, its package.json and the rules of a data package. Fills `rec` (`id`, `info`, `hasBundle`, `errors`,
 * `manifest`) and returns it, or returns null when the folder has no `plugin.json` (not a Kybernos plugin). Shared by what DSH installed and by the drafts.
 */
function inspectPackage (real, rec, name, source) {
  const m = readBounded(join(real, 'plugin.json'), LIMITS.manifest)
  if (m.error === 'is missing') return null // not a Kybernos plugin
  rec.id = name
  if (m.error !== undefined) { rec.errors.push('plugin.json ' + m.error); return rec }
  let raw
  try { raw = JSON.parse(m.text) } catch (e) { rec.errors.push('plugin.json is not valid JSON'); return rec }
  if (!plain(raw)) { rec.errors.push('plugin.json is not an object'); return rec }
  if (typeof raw.id === 'string' && OWNER.test(raw.id)) rec.id = raw.id
  rec.info = { name: tidy(raw.name?.en, 40), version: tidy(raw.version, 40) }
  const pj = readJson(join(real, 'package.json'), LIMITS.manifest)
  const pkg = pj.error === undefined && plain(pj.value) ? pj.value : null
  rec.hasBundle = pkg !== null && plain(pkg.dsh?.bundle) && pkg.dsh.bundle.patch !== undefined
  const errors = manifestErrors(raw, { local: source === 'local', ...(raw.kind === 'code' && pkg !== null ? { packageJson: pkg } : {}) })
  if (errors.length === 0) {
    if (raw.kind === 'data') errors.push(...(pkg === null ? ['package.json ' + (pj.error ?? 'is not an object')] : dataPackageProblems(pkg, real)))
    else if (pkg !== null && pkg.name !== name) errors.push('the package is "' + String(pkg.name) + '" but was installed as "' + name + '"')
  }
  rec.errors = errors.slice(0, 8)
  if (errors.length === 0) rec.manifest = raw
  return rec
}

/**
 * The plugins somebody (the AI, the person) prepared in `draftsDir`, one folder each, NOT installed: `{ name, path, id, summary, errors, ok }`. The path is what DSH's
 * manager is given to install it. A folder that is not a plugin, or leaves the drafts folder through a link, is not listed.
 */
export function scanDrafts (draftsDir) {
  const out = []
  let entries = []
  try { entries = readdirSync(draftsDir, { withFileTypes: true }).sort(byName) } catch (e) { return out }
  let base
  try { base = realpathSync(draftsDir) } catch (e) { return out }
  for (const d of entries) {
    if (out.length >= LIMITS.plugins) break
    if (!d.isDirectory() || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(d.name)) continue
    let real
    try { real = realpathSync(join(draftsDir, d.name)) } catch (e) { continue }
    if (!real.startsWith(base + sep)) continue
    const pj = readJson(join(real, 'package.json'), LIMITS.manifest)
    const pkgName = pj.error === undefined && plain(pj.value) && typeof pj.value.name === 'string' && NPM_NAME.test(pj.value.name) ? pj.value.name : d.name
    const rec = { id: null, package: pkgName, spec: 'file:' + real, source: 'local', level: 'local', selected: false, hasBundle: false, folder: real, manifest: null, errors: [], info: {} }
    const r = inspectPackage(real, rec, pkgName, 'local')
    if (r === null) continue
    out.push({ name: d.name, path: real, package: pkgName, id: r.manifest !== null ? r.id : null, title: r.info.name || d.name, version: r.info.version || null, description: r.manifest !== null ? r.manifest.description.en : '', kind: r.manifest !== null ? r.manifest.kind : null, ok: r.manifest !== null, errors: r.errors })
  }
  return out
}

const pointRef = (def) => def.owner + '#' + def.name

/**
 * @param {object} o
 * @param {string} o.profileDir     the DSH profile whose installed packages are read (<DSH home>/profiles/web)
 * @param {string} o.stateFile      where the person's acceptances are kept
 * @param {string|null} [o.draftsDir]   where plugins prepared by the AI wait to be installed (<DSH home>/kybernos/plugin-drafts)
 * @param {string|null} [o.kybernosVersion]   the suite's version, when known (`requires.kybernos` is not enforced without it)
 * @param {string|null} [o.dshVersion]        DSH's version, when known (`requires.dsh` is not enforced without it)
 * @param {number} [o.ttlMs]        how long a scan is reused (a folder dropped in shows up after at most this long)
 * @param {() => number} [o.now]
 */
export function createRegistry ({ profileDir, stateFile, draftsDir = null, kybernosVersion = null, dshVersion = null, ttlMs = 2000, now = Date.now }) {
  const points = new Map()
  const listeners = new Set()
  let cache = null
  let cachedAt = 0
  const warned = new Set()

  const readState = () => {
    const r = readBounded(stateFile, 64 * 1024)
    if (r.error !== undefined) return { consented: {} }
    try {
      const j = JSON.parse(r.text)
      const consented = {}
      if (plain(j) && plain(j.consented)) for (const [k, v] of Object.entries(j.consented)) if (OWNER.test(k) && v === true) consented[k] = true
      return { consented }
    } catch (e) { return { consented: {} } }
  }
  const writeState = (state) => {
    mkdirSync(dirname(stateFile), { recursive: true, mode: 0o700 })
    const tmp = stateFile + '.tmp-' + process.pid
    writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, stateFile)
    try { chmodSync(stateFile, 0o600) } catch (e) { /* exotic filesystem */ }
  }
  const emit = () => { for (const fn of [...listeners]) { try { fn() } catch (e) { /* a listener cannot break the registry */ } } }

  /** The owner's point: `{ owner, ownerVersion, name, version "1.0", kind "data", class, files? "json"|"folder" (default "json"), validate(raw, fileId) → { ok, value } | { ok:false, errors }, max? }`. Idempotent. */
  function definePoint (def) {
    const files = plain(def) && def.files !== undefined ? def.files : 'json'
    if (!plain(def) || !OWNER.test(String(def.owner)) || !POINT.test(String(def.name)) || !POINT_VERSION.test(String(def.version)) || def.kind !== 'data' ||
        !['inert', 'instruction'].includes(def.class) || typeof def.validate !== 'function' || !['json', 'folder'].includes(files)) throw new Error('registry: a point needs owner, name, version "x.y", kind "data", class, files "json" or "folder", and validate()')
    const ownerVersion = /^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$/.test(String(def.ownerVersion)) ? String(def.ownerVersion) : '0.0.0'
    const next = { owner: def.owner, ownerVersion, name: def.name, version: def.version, kind: 'data', class: def.class, files, validate: def.validate, max: Number.isInteger(def.max) && def.max > 0 && def.max <= LIMITS.perPlugin ? def.max : LIMITS.files }
    const prev = points.get(pointRef(def))
    // Owners may call this at every request (their own bundle may mount before or after this one): the same definition changes nothing and keeps the scan.
    if (prev !== undefined && Object.keys(next).every((k) => prev[k] === next[k])) return
    points.set(pointRef(def), next)
    cache = null
  }

  /** Why a plugin cannot be `ok`, if it cannot: `{ status, reason }` or null. The first thing wrong, in the order of the contract's statuses. */
  function problem (m) {
    if (m.requires.kybernos !== undefined && kybernosVersion !== null && !satisfies(kybernosVersion, m.requires.kybernos)) return { status: 'needs-kybernos', reason: 'needs Kybernos ' + m.requires.kybernos + ' (this is ' + kybernosVersion + ')' }
    if (m.requires.dsh !== undefined && dshVersion !== null && (compareVersions(dshVersion, m.requires.dsh.min) < 0 || compareVersions(dshVersion, m.requires.dsh.max) > 0)) return { status: 'needs-dsh', reason: 'needs DSH ' + m.requires.dsh.min + ' to ' + m.requires.dsh.max + ' (this is ' + dshVersion + ')' }
    const owners = new Map()
    for (const p of points.values()) owners.set(p.owner, p.ownerVersion)
    for (const [dep, range] of Object.entries(m.requires.plugins ?? {})) {
      if (!owners.has(dep)) return { status: 'missing-dependency', reason: 'needs ' + dep + ', which is not available' }
      if (!satisfies(owners.get(dep), range)) return { status: 'missing-dependency', reason: 'needs ' + dep + ' ' + range + ' (this is ' + owners.get(dep) + ')' }
    }
    if (m.kind === 'data') {
      for (const e of m.extends ?? []) {
        const p = points.get(e.point)
        // an optional extension of a point that is not there (or not at this version) is skipped, it does not make the plugin unusable
        if (e.optional === true && (p === undefined || !satisfies(p.version + '.0', e.range))) continue
        if (p === undefined) return { status: 'missing-dependency', reason: 'extends ' + e.point + ', which is not available' }
        if (!satisfies(p.version + '.0', e.range)) return { status: 'incompatible-point', reason: e.point + ' is version ' + p.version + ', this plugin wants ' + e.range }
      }
    }
    return null
  }

  /** The contributions of one extension: each JSON file of its folder, or each sub-folder of it, through the point's validator. */
  function readExtension (rec, ext, point) {
    const out = { contributions: [], rejected: [] }
    if (ext.dir === undefined) return out
    const dir = join(rec.folder, ext.dir)
    const st = lstat(dir)
    if (st === null || st.isSymbolicLink() || !st.isDirectory()) { out.rejected.push({ file: ext.dir, errors: ['is not a folder of this plugin'] }); return out }
    if (point.files === 'folder') readFolders(rec, ext, dir, point, out)
    else readFiles(rec, ext, dir, point, out)
    return out
  }

  /** A JSON point: one flat `*.json` file per contribution, over the cap in files. */
  function readFiles (rec, ext, dir, point, out) {
    let files = []
    try { files = readdirSync(dir).filter((f) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.json$/.test(f)).sort() } catch (e) { out.rejected.push({ file: ext.dir, errors: ['cannot be listed'] }); return }
    if (files.length > point.max) { out.rejected.push({ file: ext.dir, errors: ['holds more than ' + point.max + ' files: only the first ' + point.max + ' are read'] }); files = files.slice(0, point.max) }
    for (const f of files) {
      const r = readBounded(join(dir, f), LIMITS.file)
      if (r.error !== undefined) { out.rejected.push({ file: f, errors: [r.error] }); continue }
      let raw
      try { raw = JSON.parse(r.text) } catch (e) { out.rejected.push({ file: f, errors: ['is not valid JSON'] }); continue }
      let v
      try { v = point.validate(raw, f.replace(/\.json$/, '')) } catch (e) { v = { ok: false, errors: ['the check itself failed'] } }
      if (v !== null && typeof v === 'object' && v.ok === true) out.contributions.push({ plugin: rec.id, level: rec.level, class: point.class, file: ext.dir + '/' + f, value: v.value })
      else out.rejected.push({ file: f, errors: Array.isArray(v?.errors) ? v.errors.slice(0, 6).map((x) => tidy(String(x), 200)) : ['was refused'] })
    }
  }

  /**
   * A folder point: one immediate sub-folder per contribution, read whole under the bounds of LIMITS. A link, an entry that is not a folder and a folder
   * whose name cannot be shown are named in `rejected` rather than dropped unseen; the cap counts folders, not files.
   */
  function readFolders (rec, ext, dir, point, out) {
    let entries = []
    try { entries = readdirSync(dir).sort() } catch (e) { out.rejected.push({ file: ext.dir, errors: ['cannot be listed'] }); return }
    const folders = []
    for (const entry of entries) {
      const file = ext.dir + '/' + tidy(entry, 80)
      const st = lstat(join(dir, entry))
      if (st === null) continue
      if (st.isSymbolicLink()) { out.rejected.push({ file, errors: ['is a symbolic link'] }); continue }
      if (!st.isDirectory()) { out.rejected.push({ file, errors: ['is not a folder'] }); continue }
      if (!FOLDER_NAME.test(entry)) { out.rejected.push({ file, errors: ['is not a valid folder name'] }); continue }
      folders.push(entry)
    }
    if (folders.length > point.max) { out.rejected.push({ file: ext.dir, errors: ['holds more than ' + point.max + ' folders: only the first ' + point.max + ' are read'] }); folders.length = point.max }
    for (const name of folders) {
      const contribution = readContribution(dir, ext, name, out)
      if (contribution === null) continue
      let v
      try { v = point.validate(contribution, name) } catch (e) { v = { ok: false, errors: ['the check itself failed'] } }
      const file = ext.dir + '/' + name
      if (v !== null && typeof v === 'object' && v.ok === true) out.contributions.push({ plugin: rec.id, level: rec.level, class: point.class, file, value: v.value })
      else out.rejected.push({ file, errors: Array.isArray(v?.errors) ? v.errors.slice(0, 6).map((x) => tidy(String(x), 200)) : ['was refused'] })
    }
  }

  /**
   * The files of one folder contribution, read whole: `{ name, files: [{ path, content }] }`. A contribution is kept whole or refused whole: a link, a file over a
   * bound or a folder too deep inside it refuses the contribution, with what was wrong inside it, and returns null.
   */
  function readContribution (dir, ext, name, out) {
    const files = []
    const errors = []
    let bytes = 0
    let stop = false
    const walk = (base, prefix, depth) => {
      let entries = []
      try { entries = readdirSync(base).sort() } catch (e) { errors.push(prefix + 'cannot be listed'); stop = true; return }
      for (const entry of entries) {
        if (stop) return
        if (errors.length >= 6) { stop = true; return }
        const rel = prefix + entry
        const path = join(base, entry)
        const st = lstat(path)
        if (st === null) continue
        if (st.isSymbolicLink()) { errors.push(rel + ' is a symbolic link'); continue }
        if (st.isDirectory()) {
          if (depth >= LIMITS.folderDepth) { errors.push(rel + ' is deeper than ' + LIMITS.folderDepth + ' folders'); continue }
          walk(path, rel + '/', depth + 1)
          continue
        }
        if (!st.isFile()) { errors.push(rel + ' is not a file'); continue }
        if (files.length >= LIMITS.folderFiles) { errors.push('holds more than ' + LIMITS.folderFiles + ' files'); stop = true; return }
        const r = readBounded(path, LIMITS.file)
        if (r.error !== undefined) { errors.push(rel + ' ' + r.error); continue }
        bytes += Buffer.byteLength(r.text, 'utf8')
        if (bytes > LIMITS.folderBytes) { errors.push('holds more than ' + Math.round(LIMITS.folderBytes / 1024) + ' KiB of files'); stop = true; return }
        files.push({ path: rel, content: r.text })
      }
    }
    walk(join(dir, name), '', 1)
    if (errors.length > 0) { out.rejected.push({ file: ext.dir + '/' + name, errors: errors.slice(0, 6) }); return null }
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    return { name, files }
  }

  function load () {
    if (cache !== null && now() - cachedAt < ttlMs) return cache
    const state = readState()
    const plugins = []
    const contributions = new Map()
    const recs = new Map()
    const seen = new Map()
    for (const rec of scanProfile(profileDir)) {
      // A plain dependency has no switch in DSH: it is on. A bundle is on when DSH has it selected (the person's own switch in DSH's plugin page).
      const on = rec.hasBundle ? rec.selected : true
      if (rec.manifest !== null && seen.has(rec.id)) { rec.manifest = null; rec.errors = ['the id "' + rec.id + '" is already provided by the package "' + seen.get(rec.id) + '"'] }
      const base = { id: rec.id, package: rec.package, spec: rec.spec, source: rec.source, level: rec.level, enabled: on, consented: state.consented[rec.id] === true, errors: rec.errors, name: rec.info.name || rec.package, version: rec.info.version || null }
      if (rec.manifest === null) { plugins.push({ ...base, status: 'invalid', reason: rec.errors[0] ?? 'cannot be read', extends: [] }); warnOnce(rec.package, rec.errors); continue }
      seen.set(rec.id, rec.package)
      recs.set(rec.id, rec)
      const m = rec.manifest
      // The French texts ride along (the Suite's Plugins page in French read the English ones: recette 2026-12-11, M.19); the page picks.
      const detail = { ...base, description: m.description.en, name: m.name.en, descriptionFr: typeof m.description.fr === 'string' ? m.description.fr : null, nameFr: typeof m.name.fr === 'string' ? m.name.fr : null, kind: m.kind, version: m.version, pricing: m.pricing, license: m.license, author: m.author, permissions: m.permissions ?? [], requires: m.requires, extends: [] }
      const why = problem(m)
      if (why !== null) { plugins.push({ ...detail, ...why }); continue }
      // What the person has to accept before an instruction reaches their agents: any point of the instruction class this plugin contributes to.
      const brings = m.kind === 'data' && m.extends.some((e) => points.get(e.point)?.class === 'instruction')
      const status = !on ? 'disabled' : brings && !base.consented ? 'needs-consent' : 'ok'
      for (const e of m.extends ?? []) {
        if (status !== 'ok' || m.kind !== 'data') { detail.extends.push({ point: e.point, contributions: 0, rejected: [] }); continue }
        const owner = points.get(e.point)
        if (e.optional === true && (owner === undefined || !satisfies(owner.version + '.0', e.range))) { detail.extends.push({ point: e.point, contributions: 0, rejected: [], skipped: 'the owner of this point is not available' }); continue }
        const r = readExtension({ ...rec, folder: rec.folder }, e, points.get(e.point))
        for (const c of r.contributions) { if (!contributions.has(e.point)) contributions.set(e.point, []); contributions.get(e.point).push(c) }
        detail.extends.push({ point: e.point, contributions: r.contributions.length, rejected: r.rejected })
        for (const x of r.rejected) warnOnce(rec.package + ':' + x.file, x.errors)
      }
      plugins.push({ ...detail, status })
    }
    cache = { plugins, contributions, recs }
    cachedAt = now()
    return cache
  }
  function warnOnce (key, errors) {
    const line = key + ': ' + errors.join('; ')
    if (warned.has(line)) return
    warned.add(line)
    console.warn('[kybernos-registry] left out: ' + line)
  }

  return {
    version: 1,
    definePoint,
    /** The points owners have defined, without their functions. */
    points: () => [...points.values()].map((p) => ({ id: pointRef(p), owner: p.owner, name: p.name, version: p.version, kind: p.kind, class: p.class, files: p.files, contributions: (load().contributions.get(pointRef(p)) ?? []).length })),
    /**
     * What an installed plugin brings, for the person to read BEFORE they accept it: every file of every extension through the point's check, whatever the plugin's
     * status. `[{ point, class, files: [{ file, value }], rejected }]`, or null for a plugin that is not installed or whose manifest is not valid. Never contributes anything.
     */
    preview: (id) => {
      try {
        const rec = load().recs.get(id)
        if (rec === undefined || rec.manifest === null || rec.manifest.kind !== 'data') return null
        return rec.manifest.extends.filter((e) => points.has(e.point)).map((e) => {
          const point = points.get(e.point)
          const r = readExtension(rec, e, point)
          return { point: e.point, class: point.class, files: r.contributions.map((c) => ({ file: c.file, value: c.value })), rejected: r.rejected }
        })
      } catch (e) { return null }
    },
    /** The drafts waiting to be installed, each marked `installed` when a plugin with the same id is already in the profile. */
    drafts: () => {
      try {
        if (draftsDir === null) return []
        const have = new Set(load().plugins.map((p) => p.id))
        return scanDrafts(draftsDir).map((d) => ({ ...d, installed: d.id !== null && have.has(d.id) }))
      } catch (e) { return [] }
    },
    /** Every Kybernos plugin DSH has installed, with its status (never throws). */
    plugins: () => { try { return load().plugins.map((p) => ({ ...p })) } catch (e) { return [] } },
    /** What the enabled, valid plugins contribute to one point ("owner/name#point"): `[{ plugin, level, class, file, value }]`. */
    contributions: (ref) => { try { return (load().contributions.get(ref) ?? []).map((c) => ({ ...c })) } catch (e) { return [] } },
    /** Records that the person has read and accepted (or withdrawn) what a plugin brings. Returns false for an id nobody installed. Switching a plugin on or off is DSH's. */
    setConsent: (id, accepted) => {
      if (!OWNER.test(String(id)) || typeof accepted !== 'boolean') return false
      cache = null
      if (!load().plugins.some((p) => p.id === id && p.status !== 'invalid')) return false
      const state = readState()
      if (accepted) state.consented[id] = true
      else delete state.consented[id]
      writeState(state)
      cache = null
      emit()
      return true
    },
    /** Forgets the last scan: the next question reads the folder again. */
    refresh: () => { cache = null; emit() },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
  }
}
