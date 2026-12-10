// The guard keeps the model's tools away from the vault (kybernos-vault): its folder, the Keychain helper, the key variable, Hands.
//   node packages/kybernos-guard/test-vault-access.mjs
import { evaluatePreExecute, scanDshSecretFiles, scanSecrets, scanVaultAccess } from './guard-rules.mjs'
import { mountGuardHooks } from './guard-host.mjs'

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

// 2026-12-10: the vault and the DSH secret files cannot be silenced by a setting, and the secret files of the DSH home are closed like the vault.
console.log('always enforced (audit 2026-12-10)')
for (const mode of ['off', 'audit', 'enforce']) {
  const v = evaluatePreExecute({ name: 'bash', arguments: { command: 'cat ~/.dsh/kybernos/vault/key' } }, { mode })
  ok('the vault rule blocks with the guard set to « ' + mode + ' »', v.action === 'block' && v.always === true)
}
const fileBlocked = (cmd) => { const v = evaluatePreExecute({ name: 'bash', arguments: { command: cmd } }, { mode: 'off' }); return v.action === 'block' && v.always === true ? v.ruleId : null }
ok('the engine credentials (provider keys, the session-cookie secret) are blocked', fileBlocked('cat ~/.dsh/.credentials.yaml') === 'dsh-credentials')
ok('the DSH .env, the account token file and its backup are blocked', fileBlocked('cat /Users/a/.dsh/.env') === 'dsh-env' && fileBlocked('cat ~/.dsh/kybernos-cloud.json.bak') === 'dsh-cloud-token' && fileBlocked('cat ~/.dsh/kybernos-cloud-dev.json') === 'dsh-cloud-token')
ok('the call keys, the door token, Telegram/WhatsApp keys, front desk and published app keys are blocked', fileBlocked('cat ~/.dsh/kybernos/livekit.env') === 'dsh-call-keys' && fileBlocked('cat ~/.dsh/kybernos/door/token') === 'dsh-door-token' && fileBlocked('cat ~/.dsh/kybernos/kaby-connect/secrets.json') === 'dsh-connect-secrets' && fileBlocked('ls ~/.dsh/kybernos/kaby-connect/whatsapp/auth') === 'dsh-connect-secrets' && fileBlocked('cat ~/.dsh/kybernos/front-desk/secrets.json') === 'dsh-front-desk-secrets' && fileBlocked('cat ~/.dsh/kybernos/kybernos-db/published.json') === 'dsh-published-keys')
ok('a file tool is covered too', evaluatePreExecute({ name: 'read_file', arguments: { path: '/home/a/.dsh/.credentials.yaml' } }, { mode: 'off' }).action === 'block')
ok('a project .env and ordinary DSH files stay allowed (the generic rules decide)', fileBlocked('cat .env') === null && fileBlocked('ls ~/.dsh/kybernos/memory') === null && scanDshSecretFiles({ path: '/work/app/config.json' }) === null)
ok('the new token shapes are found by the secret scan', scanSecrets('kys-' + 'A'.repeat(30)).length === 1 && scanSecrets('kbd_' + 'a'.repeat(48)).length === 1 && scanSecrets('123456789:AA' + 'b'.repeat(33)).length === 1 && scanSecrets('kbd_short').length === 0)
{
  let pre = null
  const ctx = { on: (event, fn) => { if (event === 'tools/pre-execute') pre = fn; return () => {} } }
  for (const mode of ['off', 'audit']) {
    const engine = { getSettings: () => ({ mode }), record: () => {} }
    mountGuardHooks(ctx, engine)
    const out = await pre({ name: 'bash', arguments: { command: 'cat ~/.dsh/.credentials.yaml' } }, () => ({ kind: 'allow' }))
    const plain = await pre({ name: 'bash', arguments: { command: 'ls' } }, () => ({ kind: 'allow' }))
    ok('the host denies it with the guard « ' + mode + ' », and lets the rest through', out.kind === 'deny' && /dsh-credentials/.test(out.reason) && plain.kind === 'allow')
  }
}

process.exit(failed === 0 ? 0 : 1)
