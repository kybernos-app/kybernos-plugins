# `@local/kybernos-vault`

A **local vault**: logins, API keys and cards sealed on the computer that runs the DSH, and never shown to the model. This is **lots 1 to 5 of 6** of
[`docs/dev/vault-and-payments-target.md`](../../docs/dev/vault-and-payments-target.md): the core, Hands (the process that holds the key), the **Vault page** of Settings, the tools, and **the dedicated browser that signs in for the assistant** (lot 4) and **payments with a card**, approved in a panel beside the chat (lot 5). The bundle is off by
default (it must be switched on) and does nothing at start-up: Hands is only started when a request comes. What the page does, and its limits, is in [`docs/vault.md`](../../docs/vault.md).

## Scaleway Paris S3 configuration (local only)

In **Settings → Vault → Add → S3 bucket**, enter a display name, bucket, Access Key ID and Secret Key. The bucket and both keys are sealed together. Neither key can be shown, copied or used for generic requests. Leave both credential fields blank when editing the name or note. To change the bucket or rotate a key, supply the whole triple again. Keep keys out of names, notes and chat.

`vault_s3` requires the owner's local chat and a fresh approval for **one** signed GET to `https://s3.fr-par.scw.cloud` on the saved bucket. It reports versioning, Object Lock and default retention, active lifecycle rules and possible overlap with `kim/v1/`, or just the presence of a bucket policy. A denied read does not mean the configuration is absent. No object operations, IAM changes, automatic backups, team use or cloud relay. Saving a pair is not a permissions check.

Requires `/usr/bin/curl` with `--aws-sigv4` (credentials via stdin) and `/usr/bin/python3` with isolated standard-library XML parsing. Run `node test-s3.mjs` and `node test-s3-access.mjs` here for synthetic fixtures and a loopback-only signing check.

## What is in it

| File | What it does |
|---|---|
| `vault-crypto.mjs` | AES-256-GCM sealing bound to a purpose and a record id (a copied value opens nowhere else), the key check, the recovery kit (`KBV1-…` with a checksum) |
| `key-store.mjs` | where the master key lives: a 0600 file (the floor), the environment, or a passphrase (scrypt; the key exists only in the memory of Hands) |
| `key-store-keychain.mjs`, `keychain-macos/` | the key in the macOS Keychain through a small native helper (`build.sh` builds it); never through `/usr/bin/security` |
| `hands.mjs`, `hands-server.mjs` | **Hands**: the one process that holds the unlocked key. Serves JSON lines on its stdin/stdout (nothing else can reach it) or on Unix sockets, each with a profile: `owner` (everything) or `agent` (summaries and masking, never a secret) |
| `hands-client.mjs` | the host's side: `call(op, params)`; holds no key; a request whose answer did not come fails with `hands_gone` and is **never** sent again |
| `vault-routes.mjs`, `host-routes.mjs`, `session-guard.mjs` | the routes under `/kybernos-vault/` (status, list, add, update, remove, reveal, totp, import, icon, activity, unlock, lock, kit, recover): same origin and a signed session, no write from the phone tunnel, `{ ok, … }` answers whose errors never hold a value |
| `client.js` | the Vault page (a Settings section): list, forms, the confirmation before a reveal, shown for 10 s, clipboard cleared after 30 s, Activity, documentation |
| `deploy/linux/` | systemd unit and setup script for Hands as a service under its own user |
| `credentials-plan.mjs` | dry run of moving the engine's `.credentials.yaml` into the vault: lists names only, writes nothing |
| `vault-store.mjs` | the sealed entries (`login`, `apikey`, `secret`, `card`, `s3`), the activity log, `withSecret` / `withS3` / `reveal`, the masker. **Fails closed**: a wrong or missing key stops the vault and writes nothing |
| `vault-s3.mjs` | fixed-endpoint SigV4 requests and bounded configuration summaries for `vault_s3` |
| `vault-origin.mjs` | a login is bound to an origin (protocol, host, port), never a path; the root and `www` host match, another subdomain, protocol or port does not |
| `vault-uses.mjs` | « one use, one result »: a private operation is claimed once, in a flushed file; `running` → `submitted` / `uncertain` / `not_entered`; after a restart what was running is `uncertain` and is never replayed |
| `vault-mask.mjs` | hides the known secret values (plain, URL-encoded, base64, JSON-escaped) in text the model could read |
| `vault-tools.mjs`, `host-tools.mjs`, `vault-checker.mjs` | the tools `vault_list`, `vault_http`, `vault_run`, `vault_signin`, `vault_owner_signin`, the engine's `ask` card before each first use in a task, the checker, the masking of every tool result |
| `browser-chrome.mjs`, `browser-cdp.mjs` | the dedicated Chrome (the installed one, its own profile folder, `--remote-debugging-pipe`: no TCP port), a raw CDP client over the pipe, restart supervision (3 a minute at most) |
| `browser-fill.mjs` | the private fill: field origins per frame from the browser, isolated-world write with the page's scripts paused, document identity, a disabled button waited for and never forced, a native submit, wipe if the page did not navigate, reload as a navigation |
| `browser-proxy.mjs` | the public-addresses-only forward proxy (resolves once, refuses any non-public answer, dials the checked address); `KYBERNOS_BROWSER_ALLOW` names the owner's own sites it may reach (read by Hands, not settable by the model) |
| `browser-relay.mjs`, `browser-ws.mjs` | the relay the model's Browser Use attaches to: loopback WebSocket, random token path (new at each browser start), no `Origin`, one driver, session ownership, deny-list (cookies, POST bodies, close, `file:`…), Hands' hidden world, scrubbed events, hold during private steps |
| `browser-use-wiring.mjs`, `profile-patch.mjs` | points the profile's Browser Use row at the relay (`mode: attach`) and switches it on or off: dated backup, atomic write, read-back; `profile-patch.mjs` is byte-equal to `kybernos-plugin/tools-patch.mjs` (a test keeps them so) |
| `hands-ops-view.mjs` | the live view of the right pane: one page as pictures, the person's mouse, keys and text sent back; a page the person opens is hidden from the model, and a private step sends no picture |
| `hands-ops-browser.mjs`, `host-browser.mjs` | the Hands operations on the browser (sign in through the one-use ledger, the owner's own window, save what was typed, forget) and the host side (connect, disconnect, status) |
| `vault-pay-amount.mjs`, `vault-pay-text.mjs` | pure: the amounts of a page and the rule for « may this go without asking » (`decideMode`), and the owner's words for a payment request |
| `browser-pay.mjs`, `hands-ops-pay.mjs` | the card form found and filled in one step with the page's scripts paused; the request's life in Hands (`payPrepare`, `payPending`, `payApprove`, `payCancel`, `payExecute`) |
| `lib-browser-fixtures.mjs` | not a test: two local fixture sites on two origins, for the browser tests and `scripts/check-vault-browser-live.mjs` |

Rules that the tests pin: no method returns a secret by default; the activity log, the ledger and the summaries never hold a value; a card's security code is
**optional** (sealed in the card only when the owner types it, refused on every other kind and under any other name, never in a summary, a tool result or the log;
a card's `payMode` `ask` | `auto`, `autoLimit` and `currency` are stored sealed and applied by the payment step, which pays without the owner's yes only when the card says so); a wrong key leaves every byte of the vault as it was.

## Learned apps: an app without an API

The person shows something once in the vault's browser, and the assistant can do it again (Apps, « Teach Kaby an app »).

- **Files.** `learn-shape.mjs` (pure: which exchange is the gesture, what is private, what changes), `learn-page.mjs` (what runs in the page), `hands-ops-learn.mjs` (the lesson, the store, one use), `learned-tools.mjs` (one tool per kept action, and `app_lesson` while a lesson is on). The screens are `25e-app-lesson.js` (kybernos-plugin) and the Apps page (kybernos-composio).
- **What is kept.** `<vault dir>/learned-apps.json` (0600): names in clear, each action sealed with the vault's key. No cookie, no session header, no form ticket: they are read again from a page of the site at each use. The form of a value is told (« YYYY-MM »), never the value shown.
- **Changes of data.** During a lesson the request is stopped in the browser before it leaves. Afterwards the person is asked every time, and a use is claimed once: a lost answer is never sent again. A scheduled run never writes.
- **When the site changes.** The action stops and says so. A reading can be looked for again in the page (`learnedRepair`), compared and tried before it replaces the old one, which is kept.
- **Terms that forbid it.** The sentence is shown and the person accepts the risk; nothing is blocked (owner, 2026-12-26).
- **Limits.** What a site sends through a WebSocket cannot be held (the review says so). A file upload is kept as steps on the screen. Not from the phone, not on a cloud computer. A chat that is already open may not have a new action.
- **The whole path** in a real Chrome, on a site of our own: `scripts/check-learned-apps.mjs`.

## Where it stores

`$DSH_HOME/kybernos/vault/`: `vault.json` (sealed), `key` (the floor key store, mode 0600), `activity.jsonl`, `uses.jsonl`. Nothing leaves the computer: there is **no copy on any
Kybernos server**. Losing the key and the recovery kit loses the vault.

## Honest limits

- A 0600 key file stops other users and a stolen disk, not an agent whose shell runs as the same user. Hands over stdio, with the key in the Keychain or a passphrase, is stronger; the Linux service is only a boundary if the model's shell runs as another user (`deploy/linux/README.md`).
- Not verified on screen: whether macOS asks before another program reads the Keychain item the helper created.
- The `kybernos-guard` rule that refuses tool calls naming the vault is a heuristic, not a boundary.
- The dedicated browser is only as separate as its user: a program running as you can read its folder. Session-only cookies are lost when it restarts; a login with no `<form>` is refused; the cookies and local storage a site leaves readable by its scripts can be read by the assistant's page scripts. Real sites other than the local fixtures were not tried; Linux Chromium was not tried (details: `docs/vault.md` §5).

## Seam

`globalThis[Symbol.for('kybernos.vault')]` = `{ version: 2, dir, keySource(), hands(), browser }` (`browser`: host-browser.mjs, for this bundle's own tools and routes), read-only, published when the bundle loads and removed (with Hands) when it unloads.
`hands()` starts Hands on first use. The key source is `KYBERNOS_VAULT_KEY_SOURCE` (`file`, `env`, `passphrase`, `keychain`), else the Keychain on a Mac with the helper built, else a file;
`KYBERNOS_HANDS_SOCKET` makes it connect to a Hands a service manager keeps up.

## Tests

```bash
for t in packages/kybernos-vault/test*.mjs; do node "$t" || break; done   # KB_TEST_KEYCHAIN=1 also runs the real Keychain round trip; the browser tests need Chrome (they print SKIPPED without it)
node scripts/check-vault-browser-live.mjs   # on the sandbox only: see the header of the script

```

Credit: the sealing layout, the key check and the claim states follow the open vault of the Nod assistant (Apache-2.0); the code is ours.
