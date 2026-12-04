// The credentials dry run lists names only and never carries a value.
//   node packages/kybernos-vault/test-credentials-plan.mjs
import { listNames, planMigration } from './credentials-plan.mjs'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

const VALUE_A = 'sk-test-AAAA1111'
const VALUE_B = 'tok-BBBB2222'
const VALUE_C = 'sess-CCCC3333'
const yaml = `version: 1
refs:
  OPENAI_API_KEY: ${VALUE_A}
  DSH_TELEGRAM_BOT_TOKEN_ABC: ${VALUE_B}
  "QUOTED_API_KEY": "${VALUE_A}"
records:
  client-connection/browser-session:
    kind: browser-session
    payload:
      version: 1
      secret: ${VALUE_C}
`
const names = listNames(yaml)
ok('names of references and records', names.refs.join() === 'OPENAI_API_KEY,DSH_TELEGRAM_BOT_TOKEN_ABC,QUOTED_API_KEY' && names.records.join() === 'client-connection/browser-session', names)
const plan = planMigration(yaml)
ok('keys become apikey, the rest secret', plan.entries.map((e) => e.kind).join() === 'apikey,secret,apikey')
ok('engine records stay where they are', plan.left.length === 1 && plan.writes === 0)
ok('no value appears anywhere in the plan', ![VALUE_A, VALUE_B, VALUE_C].some((v) => JSON.stringify(plan).includes(v)))
ok('empty or odd input gives an empty plan', planMigration('').entries.length === 0 && planMigration('# nothing\n').left.length === 0)

const dir = mkdtempSync(join(tmpdir(), 'kbcred-'))
const file = join(dir, 'c.yaml')
writeFileSync(file, yaml)
const r = spawnSync(process.execPath, [new URL('./credentials-plan.mjs', import.meta.url).pathname, file], { encoding: 'utf8' })
ok('the command prints names and no value', r.status === 0 && r.stdout.includes('OPENAI_API_KEY') && ![VALUE_A, VALUE_B, VALUE_C].some((v) => r.stdout.includes(v)), r.stdout)
rmSync(dir, { recursive: true, force: true })
process.exit(failed === 0 ? 0 : 1)
