# `@local/kybernos-vault`

A **local vault**: logins, API keys and cards sealed on the computer that runs the DSH, and never shown to the model. This is **lots 1 and 2 of 6** of
[`docs/dev/vault-and-payments-target.md`](../../docs/dev/vault-and-payments-target.md): the core and Hands, the process that holds the key. There is no screen, no route and no tool yet; the
bundle is off by default (it must be switched on) and does nothing at start-up.

## What is in it

| File | What it does |
|---|---|
| `vault-crypto.mjs` | AES-256-GCM sealing bound to a purpose and a record id (a copied value opens nowhere else), the key check, the recovery kit (`KBV1-…` with a checksum) |
| `key-store.mjs` | where the master key lives: a 0600 file (the floor), the environment, or a passphrase (scrypt; the key exists only in the memory of Hands) |
| `key-store-keychain.mjs`, `keychain-macos/` | the key in the macOS Keychain through a small native helper (`build.sh` builds it); never through `/usr/bin/security` |
| `hands.mjs`, `hands-server.mjs` | **Hands**: the one process that holds the unlocked key. Serves JSON lines on its stdin/stdout (nothing else can reach it) or on Unix sockets, each with a profile: `owner` (everything) or `agent` (summaries and masking, never a secret) |
| `hands-client.mjs` | the host's side: `call(op, params)`; holds no key; a request whose answer did not come fails with `hands_gone` and is **never** sent again |
| `deploy/linux/` | systemd unit and setup script for Hands as a service under its own user |
| `credentials-plan.mjs` | dry run of moving the engine's `.credentials.yaml` into the vault: lists names only, writes nothing |
| `vault-store.mjs` | the sealed entries (`login`, `apikey`, `secret`, `card`), the activity log, `withSecret` / `reveal`, the masker. **Fails closed**: a wrong or missing key stops the vault and writes nothing |
| `vault-origin.mjs` | a login is bound to an origin (protocol, host, port), never a path; the root and `www` host match, another subdomain, protocol or port does not |
| `vault-uses.mjs` | « one use, one result »: a private operation is claimed once, in a flushed file; `running` → `submitted` / `uncertain` / `not_entered`; after a restart what was running is `uncertain` and is never replayed |
| `vault-mask.mjs` | hides the known secret values (plain, URL-encoded, base64, JSON-escaped) in text the model could read |

Rules that the tests pin: no method returns a secret by default; the activity log, the ledger and the summaries never hold a value; a card's security code is
**refused**, whatever the field is called (it is typed for each payment); a wrong key leaves every byte of the vault as it was.

## Where it stores

`$DSH_HOME/kybernos/vault/`: `vault.json` (sealed), `key` (the floor key store, mode 0600), `activity.jsonl`, `uses.jsonl`. Nothing leaves the computer: there is **no copy on any
Kybernos server**. Losing the key and the recovery kit loses the vault.

## Honest limits

- A 0600 key file stops other users and a stolen disk, not an agent whose shell runs as the same user. Hands over stdio, with the key in the Keychain or a passphrase, is stronger; the Linux service is only a boundary if the model's shell runs as another user (`deploy/linux/README.md`).
- Not verified on screen: whether macOS asks before another program reads the Keychain item the helper created.
- The `kybernos-guard` rule that refuses tool calls naming the vault is a heuristic, not a boundary.
- The bundle stays off for everybody until lot 3 gives it something to do.

## Seam

`globalThis[Symbol.for('kybernos.vault')]` = `{ version: 2, dir, keySource(), hands() }`, read-only, published when the bundle loads and removed (with Hands) when it unloads.
`hands()` starts Hands on first use. The key source is `KYBERNOS_VAULT_KEY_SOURCE` (`file`, `env`, `passphrase`, `keychain`), else the Keychain on a Mac with the helper built, else a file;
`KYBERNOS_HANDS_SOCKET` makes it connect to a Hands a service manager keeps up.

## Tests

```bash
for t in packages/kybernos-vault/test*.mjs; do node "$t" || break; done   # KB_TEST_KEYCHAIN=1 also runs the real Keychain round trip

```

Credit: the sealing layout, the key check and the claim states follow the open vault of the Nod assistant (Apache-2.0); the code is ours.
