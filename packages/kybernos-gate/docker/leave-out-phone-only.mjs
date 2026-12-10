#!/usr/bin/env node
// Leaves out of a hosted image the bundles that are for the phone app only.
//
// `@local/kybernos-no-process` swaps the engine's real program launcher for an in-app one, which a computer has and needs; its README says « leave it off on a computer ».
// A fresh profile activates every package the lifecycle links, so the bundle would load, miss `@deepseek-ai/dsh-subprocess`, leave nine entries inactive and make the installer
// roll the whole build back. The image never carries it: the folder goes, and its row in `scripts/lifecycle-packages.json` with it.
//
// It also switches ON the bundles a computer needs that a desktop install leaves off by default (ON_ON_A_COMPUTER): the vault (vault lot 2, 2026-12-11), whose tools
// on a computer hold no secret and ask the owner's own computer to make the call (kybernos-vault/relay-host.mjs). Its `defaut` in docs/beta/satellites.json
// becomes « actif » in the image's copy only, so the install links and activates it.
//
//   node leave-out-phone-only.mjs <the plugins folder>
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PHONE_ONLY = ['kybernos-no-process']

const isRowOf = (item) => item !== null && typeof item === 'object' && PHONE_ONLY.includes(item.dir)
const strip = (node) => {
  if (Array.isArray(node)) return node.filter((item) => !isRowOf(item)).map(strip)
  if (node !== null && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, strip(value)]))
  return node
}

/** Removes the folders and the lifecycle rows of the phone-only bundles under `root`; returns what was left out. */
export const leaveOut = (root) => {
  const left = []
  for (const dir of PHONE_ONLY) {
    const folder = join(root, 'packages', dir)
    if (existsSync(folder)) { rmSync(folder, { recursive: true, force: true }); left.push(dir) }
  }
  const file = join(root, 'scripts', 'lifecycle-packages.json')
  if (existsSync(file)) {
    const before = readFileSync(file, 'utf8')
    const after = JSON.stringify(strip(JSON.parse(before)), null, 2) + '\n'
    if (after !== before) { writeFileSync(file, after); if (!left.length) left.push('lifecycle rows only') }
  }
  return left
}

export const ON_ON_A_COMPUTER = ['kybernos-vault']

/** Marks the bundles of ON_ON_A_COMPUTER « actif » in `root`'s docs/beta/satellites.json; returns the ones it changed. */
export const switchOn = (root) => {
  const file = join(root, 'docs', 'beta', 'satellites.json')
  if (!existsSync(file)) return []
  const changed = []
  const walk = (node) => {
    if (Array.isArray(node)) return node.map(walk)
    if (node !== null && typeof node === 'object') {
      const out = Object.fromEntries(Object.entries(node).map(([key, value]) => [key, walk(value)]))
      if (ON_ON_A_COMPUTER.includes(out.dir) && typeof out.defaut === 'string' && out.defaut !== 'actif') { out.defaut = 'actif'; changed.push(out.dir) }
      return out
    }
    return node
  }
  const after = walk(JSON.parse(readFileSync(file, 'utf8')))
  if (changed.length) writeFileSync(file, JSON.stringify(after, null, 2) + '\n')
  return changed
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2]
  if (!root) { console.error('usage: leave-out-phone-only.mjs <the plugins folder>'); process.exit(2) }
  const left = leaveOut(root)
  console.log(left.length ? 'left out of the image: ' + left.join(', ') : 'nothing phone-only in ' + root)
  const on = switchOn(root)
  console.log(on.length ? 'switched on for a computer: ' + on.join(', ') : 'nothing to switch on in ' + root)
}
