import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const home = mkdtempSync(join(tmpdir(), 'kyb-startup-test-'))
try {
  mkdirSync(join(home, 'kybernos'))
  const report = demarrages => {
    writeFileSync(join(home, 'kybernos', 'boot-state.json'), JSON.stringify({ demarrages }))
    return execFileSync(process.execPath, [fileURLToPath(new URL('./startup-report.mjs', import.meta.url))], { env: { ...process.env, DSH_HOME: home }, encoding: 'utf8' })
  }
  const boot = { id: 'private-id', gui: 'alive', date: '2026-01-01T12:00:00Z' }
  assert.equal(report([boot]), '')
  const text = report([{ ...boot, diagnostics: { jsErrors: 2, message: 'private-input' } }, { ...boot, id: 'private-second', gui: 'broken', echouees: ['@local/private'] }])
  assert(!text.includes('private'))
  const { incidents } = JSON.parse(text)
  assert.equal(incidents[0].jsErrors, 2)
  assert.equal(incidents[1].failedPlugins, 1)
} finally {
  if (home.startsWith(join(tmpdir(), 'kyb-startup-test-'))) rmSync(home, { recursive: true })
}
