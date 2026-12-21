#!/usr/bin/env node
// Brings into a computer's profile the bundles that a newer image carries and its profile does not (vault lot 2, 2026-12-11).
//
// The profile lives on the volume and is seeded from the image's copy (/opt/dsh-seed) ONCE, at the first boot (entrypoint.sh). The code of a bundle already in the profile
// follows the image (its link points into /opt/kybernos-plugins), but a bundle that a later image switches on never reaches a computer made before it: measured on Fly dev,
// a computer moved onto the image that carries the vault booted without it. For each bundle of ON_A_COMPUTER that the seed profile holds and the live one lacks, this adds
// what the install would have written: its `link:` dependency, its name in `dsh.profile.bundles` and its link in node_modules/@local. Nothing else of the profile is touched,
// nothing is removed, and a bundle the person's profile already has (or the seed lacks) is left alone. Idempotent; run before DSH starts (post-claim.sh).
//
//   node profile-bundles.mjs [<seed profile dir> <live profile dir>]   (defaults: /opt/dsh-seed/profiles/web and $DSH_HOME/profiles/web)
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const STUDIO = '@local/kybernos-studio'
export const ON_A_COMPUTER = ['@local/kybernos-vault', STUDIO]

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { return null } }
const isLink = (path) => { try { return lstatSync(path).isSymbolicLink() } catch (e) { return false } }
const exists = (path) => { try { lstatSync(path); return true } catch (e) { return false } }

/** Adds the missing bundles; returns the names it added. Never throws: a profile it cannot read is left as it is. */
export function addMissingBundles ({ seed, live, names = ON_A_COMPUTER }) {
  const seedPkg = readJson(join(seed, 'package.json'))
  const livePkg = readJson(join(live, 'package.json'))
  if (seedPkg === null || livePkg === null || typeof livePkg !== 'object') return []
  const seedBundles = Array.isArray(seedPkg?.dsh?.profile?.bundles) ? seedPkg.dsh.profile.bundles : []
  livePkg.dependencies = livePkg.dependencies && typeof livePkg.dependencies === 'object' ? livePkg.dependencies : {}
  livePkg.dsh = livePkg.dsh && typeof livePkg.dsh === 'object' ? livePkg.dsh : {}
  livePkg.dsh.profile = livePkg.dsh.profile && typeof livePkg.dsh.profile === 'object' ? livePkg.dsh.profile : {}
  livePkg.dsh.profile.bundles = Array.isArray(livePkg.dsh.profile.bundles) ? livePkg.dsh.profile.bundles : []
  const added = []
  for (const name of names) {
    const dep = seedPkg?.dependencies?.[name]
    const from = join(seed, 'node_modules', ...name.split('/'))
    // Only what the seed itself installed: a link dependency, listed, and linked in its node_modules.
    if (typeof dep !== 'string' || !dep.startsWith('link:') || !seedBundles.includes(name) || !isLink(from)) continue
    if (livePkg.dsh.profile.bundles.includes(name)) continue
    const to = join(live, 'node_modules', ...name.split('/'))
    try {
      if (!exists(to)) { mkdirSync(join(to, '..'), { recursive: true }); symlinkSync(readlinkSync(from), to) } else if (!isLink(to)) continue // something of the person's own is there: leave it
    } catch (e) { continue }
    livePkg.dependencies[name] = dep
    livePkg.dsh.profile.bundles.push(name)
    added.push(name)
  }
  if (added.length > 0) {
    const file = join(live, 'package.json')
    writeFileSync(file + '.kb-tmp', JSON.stringify(livePkg, null, 2) + '\n')
    renameSync(file + '.kb-tmp', file)
  }
  return added
}

// Image build only, before any user volume is attached. Use an absolute link
// like the other seed bundles so it still works after the boot-time copy.
export async function seedStudio (seed, target) {
  const file = join(seed, 'package.json'), pkg = readJson(file)
  if (!Array.isArray(pkg?.dsh?.profile?.bundles) || readJson(join(target, 'package.json'))?.name !== STUDIO ||
      typeof (await import(join(target, 'index.js'))).apply !== 'function') throw new Error('Invalid Studio seed')
  const link = join(seed, 'node_modules', ...STUDIO.split('/'))
  mkdirSync(join(link, '..'), { recursive: true })
  if (!exists(link)) symlinkSync(target, link)
  if (!isLink(link) || readlinkSync(link) !== target) throw new Error('Unexpected Studio seed link')
  pkg.dependencies ??= {}
  pkg.dependencies[STUDIO] = 'link:' + target
  if (!pkg.dsh.profile.bundles.includes(STUDIO)) pkg.dsh.profile.bundles.push(STUDIO)
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--seed-studio') {
  await seedStudio('/opt/dsh-seed/profiles/web', '/opt/kybernos-plugins/packages/kybernos-studio')
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const seed = process.argv[2] || '/opt/dsh-seed/profiles/web'
  const live = process.argv[3] || join(process.env.DSH_HOME || '/data/dsh', 'profiles', 'web')
  if (existsSync(seed) && existsSync(live)) {
    const added = addMissingBundles({ seed, live })
    if (added.length > 0) console.log('[computer] bundles brought into the profile from the image: ' + added.join(', '))
  }
}
