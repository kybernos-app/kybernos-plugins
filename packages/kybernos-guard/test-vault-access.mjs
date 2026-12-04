// The guard keeps the model's tools away from the vault (kybernos-vault): its folder, the Keychain helper, the key variable, Hands.
//   node packages/kybernos-guard/test-vault-access.mjs
import { evaluatePreExecute, scanVaultAccess } from './guard-rules.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const verdict = (name, args) => evaluatePreExecute({ name, arguments: args })
const blocked = (name, args) => { const v = verdict(name, args); return v.action === 'block' && v.kind === 'self-protection' ? v.ruleId : null }

ok('a shell that lists the vault folder is blocked', blocked('bash', { command: 'ls -la ~/.dsh/kybernos/vault/' }) === 'vault-dir')
ok('cat of the sealed file is blocked', blocked('bash', { command: 'cat $DSH_HOME/kybernos/vault/vault.json' }) === 'vault-dir')
ok('a file read tool on the key is blocked', blocked('read_file', { path: '/home/a/.dsh/kybernos/vault/key' }) === 'vault-dir')
ok('a search of the folder is blocked', blocked('grep', { pattern: 'password', path: '/Users/a/.dsh/kybernos/vault' }) === 'vault-dir')
ok('a Windows path is blocked', blocked('read_file', { path: 'C:\\Users\\a\\.dsh\\kybernos\\vault\\vault.json' }) === 'vault-dir')
ok('a write to the vault is blocked too', blocked('write_file', { file_path: '/home/a/.dsh/kybernos/vault/uses.jsonl', content: 'x' }) === 'vault-dir')
ok('the Keychain helper is blocked', blocked('bash', { command: './kybernos-keychain get --service app.kybernos.vault --account master-key-v1' }) === 'vault-keychain-helper')
ok('the vault key read with `security` is blocked', blocked('bash', { command: 'security find-generic-password -s app.kybernos.vault -w' }) === 'vault-keychain-item')
ok('the key variable is blocked', blocked('bash', { command: 'echo $KYBERNOS_VAULT_KEY' }) === 'vault-key-env')
ok('Hands and its socket are blocked', blocked('bash', { command: 'nc -U /run/kybernos-hands/hands.sock' }) === 'vault-hands-socket' && blocked('bash', { command: 'node packages/kybernos-vault/hands.mjs --dir /tmp/x' }) === 'vault-hands-socket')
ok('the rule cannot be allow-listed', (() => { const v = evaluatePreExecute({ name: 'bash', arguments: { command: 'ls ~/.dsh/kybernos/vault' } }, { mode: 'enforce', allowRules: ['vault-dir'] }); return v.action === 'block' })())

ok('working on the vault source in a repository is allowed (a hyphen is not the folder)', blocked('write_file', { file_path: '/work/kybernos-plugins/packages/kybernos-vault/vault-store.mjs', content: 'x' }) === null && blocked('bash', { command: 'node packages/kybernos-vault/test-vault.mjs' }) === null)
ok('the Swift source of the helper can be edited', blocked('write_file', { file_path: '/work/packages/kybernos-vault/keychain-macos/kybernos-keychain.swift', content: 'x' }) === null)
ok('other kybernos folders are untouched by the rule', blocked('read_file', { path: '/home/a/.dsh/kybernos/guard/settings.json' }) === null && blocked('bash', { command: 'ls ~/.dsh/kybernos/memory' }) === null)
ok('an ordinary command is allowed', verdict('bash', { command: 'ls -la' }).action === 'allow')
ok('scanVaultAccess is null for no arguments and for a value that cannot be serialised', scanVaultAccess(undefined) === null && scanVaultAccess((() => { const a = {}; a.a = a; return a })()) === null)
ok('the message says the vault is used through its own tools, in French too', (() => { const v = verdict('bash', { command: 'ls ~/.dsh/kybernos/vault' }); return /own tools/.test(v.reason.en) && /propres outils/.test(v.reason.fr) })())

process.exit(failed === 0 ? 0 : 1)
