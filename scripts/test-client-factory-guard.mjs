#!/usr/bin/env node
// AGENTS.md rule 2, for every page bundle: a factory that throws replaces the whole Kybernos page with « Failed to load plugins », so a factory whose modules are missing, and an `apply` on a
// broken context, must each end in a disabled plugin and a line in the console, never in a throw (R21-PLG-06).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const boom = () => { throw new Error('injected fault') }
const broken = () => new Proxy(function () {}, { get: (t, k) => (typeof k === 'symbol' ? undefined : boom()), apply: boom })
let fail = 0
let n = 0
const quiet = { ...console, error: () => {}, warn: () => {}, log: () => {}, info: () => {}, debug: () => {} }
for (const dir of readdirSync(join(ROOT, 'packages')).sort()) {
  const file = join(ROOT, 'packages', dir, 'client.js')
  if (!existsSync(file)) continue
  let taken = null
  const window = { __ModuleLoader__: { load: (m) => { taken = m } } }
  const said = []
  try { new Function('window', 'globalThis', 'self', 'console', readFileSync(file, 'utf8'))(window, window, window, quiet) } catch (e) { said.push('the script itself throws: ' + e.message) }
  if (taken === null) { if (said.length === 0) continue } else {
    n += 1
    let made
    try { made = taken.factory(boom) } catch (e) { said.push('its factory throws when a module is missing') }
    // a factory that asks for nothing is applied as it is; one that does was disabled just above
    if (made !== undefined && typeof (made.apply ?? made) === 'function') { try { (made.apply ?? made).call(made, broken()) } catch (e) { said.push('its apply throws on a broken context') } }
  }
  if (said.length > 0) { fail += 1; console.log('  ✗ ' + dir + ' — ' + said.join('; ')) }
}
console.log(fail === 0 ? `✓ ${n} page bundles: a fault disables the plugin, never the page` : `${fail} of ${n} page bundles can take the page down`)
process.exit(fail === 0 ? 0 : 1)
