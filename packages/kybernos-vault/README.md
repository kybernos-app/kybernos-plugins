# `@local/kybernos-vault`

A **local vault**: logins, API keys and cards sealed on the computer that runs the DSH, and never shown to the model. This is **lot 1 of 6** of
[`docs/dev/vault-and-payments-target.md`](../../docs/dev/vault-and-payments-target.md): the core only. There is no screen, no route, no tool and no hook yet; the
bundle is off by default (it must be switched on) and does nothing at start-up.

## What is in it

| File | What it does |
|---|---|
| `vault-crypto.mjs` | AES-256-GCM sealing bound to a purpose and a record id (a copied value opens nowhere else), the key check, the recovery kit (`KBV1-…` with a checksum) |
| `key-store.mjs` | where the master key lives: a 0600 file (the floor) or the environment. The stronger stores (a separate OS user on Linux, a native Keychain helper on macOS) are lot 2 |
| `vault-store.mjs` | the sealed entries (`login`, `apikey`, `secret`, `card`), the activity log, `withSecret` / `reveal`, the masker. **Fails closed**: a wrong or missing key stops the vault and writes nothing |
| `vault-origin.mjs` | a login is bound to an origin (protocol, host, port), never a path; the root and `www` host match, another subdomain, protocol or port does not |
| `vault-uses.mjs` | « one use, one result »: a private operation is claimed once, in a flushed file; `running` → `submitted` / `uncertain` / `not_entered`; after a restart what was running is `uncertain` and is never replayed |
| `vault-mask.mjs` | hides the known secret values (plain, URL-encoded, base64, JSON-escaped) in text the model could read |

Rules that the tests pin: no method returns a secret by default; the activity log, the ledger and the summaries never hold a value; a card's security code is
**refused**, whatever the field is called (it is typed for each payment); a wrong key leaves every byte of the vault as it was.

## Where it stores

`$DSH_HOME/kybernos/vault/`: `vault.json` (sealed), `key` (the floor key store, mode 0600), `activity.jsonl`, `uses.jsonl`. Nothing leaves the computer: there is **no copy on any
Kybernos server**. Losing the key and the recovery kit loses the vault.

## Honest limit of this lot

A 0600 key file stops other users and a stolen disk, not an agent whose shell runs as the same user. That gap is lot 2 (see section 5 of the design). Until then the bundle stays off
for everybody.

## Seam

`globalThis[Symbol.for('kybernos.vault')]` = `{ version: 1, dir, open(), openUses() }`, read-only, published when the bundle loads and removed when it unloads.

## Tests

```bash
node packages/kybernos-vault/test-vault.mjs && node packages/kybernos-vault/test-host.mjs
```

Credit: the sealing layout, the key check and the claim states follow the open vault of the Nod assistant (Apache-2.0); the code is ours.
