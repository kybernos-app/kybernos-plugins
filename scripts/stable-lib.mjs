// The pure half of `stable.mjs`: re-pointing a DSH profile from one source tree to another, putting it back, and the small
// bookkeeping around versions. Nothing here starts, stops or downloads anything.
import { closeSync, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

/** The profile files a change may rewrite, kept aside before it so that going back is exact. */
export const PROFILE_FILES = ['package.json', 'pnpm-lock.yaml', join('node_modules', '.pnpm', 'lock.yaml'), 'cordis.patch.yml']

/** Batch sibling sources into one cp invocation. Never retry a partially copied directory:
 * a retry could overwrite a good snapshot with a newer version or follow a destination link. */
export function snapshotData (home, dest, run) {
  const skip = new Set(['backups', 'cache', 'chrome-debug', 'lifecycle', 'logs', 'profiles', 'speech-to-text', 'teams', 'kybernos'])
  const flags = process.platform === 'darwin' ? '-cRP' : '-RP'
  let failed = 0
  const group = (src, target, names) => {
    mkdirSync(target, { recursive: true, mode: 0o700 })
    for (let i = 0; i < names.length; i += 128) {
      const batch = names.slice(i, i + 128).map(name => join(src, name))
      if (run('cp', [flags, ...batch, target]).status !== 0) failed += 1
    }
  }
  group(home, dest, readdirSync(home).filter(name => !skip.has(name)))
  const kb = join(home, 'kybernos')
  if (existsSync(kb)) group(kb, join(dest, 'kybernos'), readdirSync(kb).filter(name => name !== 'moteur' && name !== 'paquets'))
  return failed
}

/** Read the new diagnostics only, including after log rotation. */
export function restartLog (path, offset) {
  let fd
  try {
    fd = openSync(path, 'r')
    const size = fstatSync(fd).size
    let pos = offset > size ? 0 : offset
    const buf = Buffer.allocUnsafe(size - pos)
    let used = 0
    while (pos < size) {
      const n = readSync(fd, buf, used, size - pos, pos)
      if (!n) break
      pos += n; used += n
    }
    return buf.toString('utf8', 0, used)
  } catch { return '' } finally { if (fd !== undefined) closeSync(fd) }
}

const LOCK_PAIR = /^(\s+)specifier: link:(.+)\n(\s+)version: link:(.+)$/gm

/** `abs` moved from one of `fromRoots` to the same place under `toRoot`, or null when it lives under none of them. Pure. */
export const moved = (abs, fromRoots, toRoot) => {
  for (const root of fromRoots) {
    if (abs === root) return toRoot
    if (abs.startsWith(root + '/')) return toRoot + abs.slice(root.length)
  }
  return null
}

/** Every package link of the profile: the entries of `node_modules` and of its `@scope` folders that are symbolic links. */
export const profileLinks = (profileDir) => {
  const base = join(profileDir, 'node_modules')
  const out = []
  const walk = (dir, depth) => {
    let entries = []
    try { entries = readdirSync(dir) } catch (e) { return }
    for (const entry of entries) {
      if (entry.startsWith('.')) continue
      const path = join(dir, entry)
      const stat = lstatSync(path)
      if (stat.isSymbolicLink()) out.push({ path, target: readlinkSync(path) })
      else if (depth === 0 && entry.startsWith('@') && stat.isDirectory()) walk(path, 1)
    }
  }
  walk(base, 0)
  return out
}

/**
 * The version folders (`<versionsDir>/<hash>`) the profile still links into, by reading its `package.json` and its package links.
 * A package linked into a version (the installer does it for `@local/kybernos-vault`) breaks when that version is pruned, so a
 * promotion re-points these too. The folder need not exist any more: only the spelling of the path counts. Pure but for reads.
 */
export const versionRoots = (profileDir, versionsDir) => {
  const found = new Set()
  const note = (abs) => {
    if (abs.startsWith(versionsDir + '/')) found.add(join(versionsDir, abs.slice(versionsDir.length + 1).split('/')[0]))
  }
  try {
    const deps = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8')).dependencies || {}
    for (const spec of Object.values(deps)) if (typeof spec === 'string' && spec.startsWith('link:')) note(resolve(profileDir, spec.slice(5)))
  } catch (e) { /* no readable package.json: the links below still tell */ }
  for (const { path, target } of profileLinks(profileDir)) note(resolve(dirname(path), target))
  return [...found]
}

/** What re-pointing the profile would change, computed without writing: `{ files: [{ path, next }], links: [{ path, was, next }] }`. */
export const planRelink = ({ profileDir, fromRoots, toRoot, checkoutRoots = fromRoots, checkoutPackages }) => {
  // Locally installed artifacts are not tracked in the promoted clone. Keep their
  // original paths in the manifest, both locks and node_modules as one unit.
  const packageTarget = (path) => {
    const next = moved(path, fromRoots, toRoot)
    if (next && moved(path, checkoutRoots, toRoot) && existsSync(join(path, 'package.json'))) {
      const [area, name] = relative(toRoot, next).split('/')
      if (area === 'artifacts' || (area === 'packages' && checkoutPackages && !checkoutPackages.has(name))) return null
    }
    return next
  }
  const files = []
  const keep = (path, was, next) => { if (was !== next) files.push({ path, next }) }
  const pkgPath = join(profileDir, 'package.json')
  const pkgText = readFileSync(pkgPath, 'utf8')
  const pkg = JSON.parse(pkgText)
  let touched = false
  for (const [name, spec] of Object.entries(pkg.dependencies || {})) {
    if (typeof spec !== 'string' || !spec.startsWith('link:')) continue
    const next = packageTarget(resolve(profileDir, spec.slice(5)))
    if (next !== null) { pkg.dependencies[name] = 'link:' + next; touched = true }
  }
  if (touched) keep(pkgPath, pkgText, JSON.stringify(pkg, null, 2) + '\n')
  for (const name of ['pnpm-lock.yaml', join('node_modules', '.pnpm', 'lock.yaml')]) {
    const path = join(profileDir, name)
    if (!existsSync(path)) continue
    const text = readFileSync(path, 'utf8')
    keep(path, text, text.replace(LOCK_PAIR, (whole, indent, spec, indent2) => {
      const next = packageTarget(resolve(profileDir, spec))
      return next === null ? whole : indent + 'specifier: link:' + next + '\n' + indent2 + 'version: link:' + relative(profileDir, next)
    }))
  }
  const links = []
  for (const { path, target } of profileLinks(profileDir)) {
    const next = packageTarget(resolve(dirname(path), target))
    if (next !== null) links.push({ path, was: target, next })
  }
  return { files, links }
}

const replaceLink = (path, target) => {
  const tmp = path + '.kb-new'
  rmSync(tmp, { force: true })
  symlinkSync(target, tmp)
  renameSync(tmp, path)
}

export const applyRelink = (plan) => {
  for (const f of plan.files) writeFileSync(f.path, f.next)
  for (const l of plan.links) replaceLink(l.path, l.next)
}

/** Keeps the profile as it is: its files, and where every package link points. */
export const saveProfile = (profileDir, dest) => {
  mkdirSync(dest, { recursive: true })
  const files = []
  for (const name of PROFILE_FILES) {
    const from = join(profileDir, name)
    if (!existsSync(from)) continue
    mkdirSync(dirname(join(dest, name)), { recursive: true })
    cpSync(from, join(dest, name))
    files.push(name)
  }
  writeFileSync(join(dest, 'saved.json'), JSON.stringify({ profileDir, files, links: profileLinks(profileDir) }, null, 2) + '\n', { mode: 0o600 })
}

/** Puts the profile back as `saveProfile` found it. Links that appeared since are removed (the link only, never what it points to). */
export const restoreProfile = (dest) => {
  const saved = JSON.parse(readFileSync(join(dest, 'saved.json'), 'utf8'))
  for (const name of saved.files) cpSync(join(dest, name), join(saved.profileDir, name))
  const wanted = new Map(saved.links.map((l) => [l.path, l.target]))
  for (const { path, target } of profileLinks(saved.profileDir)) {
    if (!wanted.has(path)) rmSync(path)
    else if (wanted.get(path) === target) wanted.delete(path)
  }
  for (const [path, target] of wanted) { mkdirSync(dirname(path), { recursive: true }); replaceLink(path, target) }
}

/**
 * Why the profile cannot run the version under `toRoot` by re-pointing alone, as readable lines. Empty means it can: every linked
 * package exists there, and every core package of that version is linked. Anything else needs the lifecycle installer.
 */
export const installerReasons = ({ profileDir, toRoot, core }) => {
  const pkg = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  const deps = pkg.dependencies || {}
  const reasons = []
  for (const [name, spec] of Object.entries(deps)) {
    if (typeof spec !== 'string' || !spec.startsWith('link:')) continue
    const target = resolve(profileDir, spec.slice(5))
    if (moved(target, [toRoot], toRoot) !== null && !existsSync(join(target, 'package.json'))) reasons.push(name + ' is gone from this version')
  }
  for (const name of core) if (deps[name] === undefined) reasons.push(name + ' is new and not linked yet')
  return reasons
}

/** Points `link` at `target` in one step: a reader sees the old version or the new one, never neither. */
export const pointAt = (link, target) => {
  mkdirSync(dirname(link), { recursive: true })
  replaceLink(link, target)
}

/** The folders that may be deleted: all but the newest `count`, and never one of `protect`. `names` are sorted oldest first. Pure. */
export const expired = (names, count, protect = []) => {
  const kept = new Set([...names.slice(-count), ...protect.filter(Boolean)])
  return names.filter((n) => !kept.has(n))
}

/** The number of entries DSH said it could not activate in a piece of its error log (0 when it said nothing). Pure. */
/** One address per plugin the app cannot do without. The engine starts without a plugin that fails and says so only in its log, which is not where we look when the app was started
 *  another way (R22-35): an address that stops answering is seen whatever the log. */
export const CORE_ROUTES = { kybernos: '/kybernos/onboarding', 'kybernos-hub': '/kybernos-hub/state', 'kybernos-models': '/kybernos-models/status', 'kybernos-guard': '/kybernos-guard/status', 'kybernos-cloud': '/kybernos-cloud/status' }
/** What must answer after a restart: what answered before it; when nothing did (the app was off), what the profile loads. Pure. */
export const mustAnswer = (answeredBefore, bundles) => {
  if (answeredBefore.length > 0) return answeredBefore
  const list = Array.isArray(bundles) ? bundles : []
  return Object.entries(CORE_ROUTES).filter(([name]) => list.includes('@local/' + name)).map(([, path]) => path)
}

export const notActivated = (log) => {
  const all = [...String(log).matchAll(/warning: (\d+) entr(?:y|ies) did not activate/g)]
  return all.length === 0 ? 0 : Number(all[all.length - 1][1])
}
