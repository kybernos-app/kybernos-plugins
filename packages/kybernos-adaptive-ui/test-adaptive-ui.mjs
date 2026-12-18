// Runs the package's node:test suites from CI, which installs no package dependencies.
// Suites that import React run only when React resolves (after `npm ci` in this folder); the others always run.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let react = true
try { require.resolve('react') } catch { react = false }

const files = ['host.test.js', ...readdirSync('src').filter((f) => f.endsWith('.test.js')).map((f) => 'src/' + f),
  ...readdirSync('.').filter((f) => f.endsWith('.test.mjs'))]
const needsReact = (f) => /from ["']react["']|require\(["']react["']\)/.test(readFileSync(f, 'utf8'))
const run = files.filter((f) => react || !needsReact(f))
const skipped = files.filter((f) => !run.includes(f))
if (skipped.length) console.log('SKIPPED (React not installed here): ' + skipped.join(', '))

const r = spawnSync(process.execPath, ['--test', ...run], { stdio: 'inherit' })
process.exit(r.status ?? 1)
