// A cloud computer and the person's secrets (2026-12-10): the vault's tools always ask on a computer, and a run there is told never to take a secret in the chat.
// Read from the source: index.js is a bundle entry that starts timers on import.
//   node packages/kybernos-cloud/test-computer-secrets.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let failed = 0
const ok = (name, cond) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name); if (!cond) failed += 1 }
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.js'), 'utf8')

const vault = /const VAULT_ASKED_TOOLS = \[([^\]]*)\]/.exec(src)
const names = vault === null ? [] : [...vault[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1])
ok('every vault tool that uses a secret is in the computer\'s « always ask » list', ['vault_http', 'vault_run', 'vault_signin', 'vault_owner_signin', 'vault_pay_prepare', 'vault_pay', 'vault_feed', 'vault_s3', 'vault_enterprise_trial'].every((n) => names.includes(n)))
ok('… and that list is part of DOOR_ASKED_TOOLS', /const DOOR_ASKED_TOOLS = new Set\(\[[^\]]*\.\.\.VAULT_ASKED_TOOLS\]\)/.test(src))
const text = /export const COMPUTER_SECRETS_TEXT = \[([\s\S]*?)\]\.join/.exec(src)
ok('a run on a computer is told never to ask for or accept a secret in the chat, and where the secret belongs', text !== null && /Never ask the person to type or paste a password, an API key/.test(text[1]) && /Settings › Vault/.test(text[1]))
ok('the instruction is a system-prompt section shown on a computer only', /name: 'kybernos:computer-secrets'[^\n]*computerSelf\(\)\.id !== '' \? COMPUTER_SECRETS_TEXT : ''/.test(src))
// Vault lot 2: on a computer, vault_http is asked on the person's own computer (the relay), so the turn gate does not ask a second time; nothing else of the vault passes.
const gate = /const turnGate = \(ctx\) => async \(exec, next\) => \{([\s\S]*?)\n\}\n/.exec(src)
ok('the turn gate lets vault_list and vault_http through (the person\'s own computer asks), and no other vault tool', gate !== null && /if \(name === 'vault_list' \|\| name === 'vault_http'\) return next\(\)/.test(gate[1]) && !/vault_(run|signin|pay)/.test(gate[1]))
ok('a run on a computer is told the vault tools ask the person\'s own computer', text !== null && /own computer without showing it: that computer asks them/.test(text[1]))
process.exit(failed === 0 ? 0 : 1)
