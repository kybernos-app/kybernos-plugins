# Dedicated Vault — one integrated module, five work areas

e2e: Run `KB_SANDBOX_PORT=3194 bash scripts/sandbox/start.sh`, then `export KB_SANDBOX_PORT=3194; source scripts/sandbox/env.sh; HOME="$KB_REAL_HOME" python3 scripts/sandbox/vault-module.py`. Use only the empty isolated profile and invented data. From Applications, enter Vault without opening Settings. Inspect the 5 menu destinations, open an item, change an item and verify via the list endpoint and reload. Confirm cancellation, permissions, activity, deletion and no unauthorised reveal. No real payment, login, provider call or rollout.

vision: The session model compares actual Chrome screenshots with the supplied menu-home, menu-items, item-stripe-key-who-can-use-it, phone-home and dark-home. Check text, clipping, visual hierarchy, columns, drawer and focus. No delegation of vision.

capture: The e2e command saves screenshots in KB_SANDBOX_STATE, outside Git. Run against the same candidate after each UI correction. Never capture a revealed value.

maquette: Port the owner’s vault-2026-12-28 interactive archive (c2ad602b), not its fixtures. Opened offline in Chrome. Contract: shared kit, Home, Items, Activity, Kaby’s Browser, Security and contextual subnavigation. Compare 37 page states and 24 windows against supported operations. Keep tested safety decisions: no autonomous payments, scope widening asks, no general automated access, no demo-only operations. Settings is a fallback. No copy of the store.

unit: `node packages/kybernos-db/test-vault-screens.mjs`, `node packages/kybernos-vault/test-client.mjs`, `node packages/kybernos-vault/test-routes.mjs`, `node packages/kybernos-vault/test-automation-read.mjs`, `node scripts/test-client-parts.mjs`, `node packages/kybernos-sessions/garde.mjs --check`. Run the repository gate before any integration.

DoD: Old revision returns 404 for `/kybernos-db/screens/vault.html?app=vault`; new authenticated route must return 200 and anonymous request must be denied. The actual Applications entry must open the Vault iframe; all five destinations must work in the sandbox. Report unsupported states and unverified checks separately. Keep work on the branch.

## Contracts

1. Launcher: expose `__KB_TABLES__.Vault`, app `vault`, `vault.html?app=vault`, `chat=1` when available. Wire Applications, fallback and `__KB_VAULT_PAGE__('chat', [id])` to open a chat. No generic capability or values via the parent.
2. Core: provide `vault.js` then `vault-items.js`, `vault-forms.js`, `vault-security.js` then `vault-start.js` in the shared kit. Tables `sec` and `use`. `vt(fr,en)` translates. `VLT` contains `status`, `readonly`, `scopes` (teams, workspaces), `notices`, `browser`. `MK.recs.sec` contains raw list summaries; `MK.recs.use` contains activity rows, each with a string id. `vItem(id)`, `vKind(item)` localized string, `vBox(item,size)` icon markup, `vAgo(at)`, `vEventLine(event)` markup, `vCall(path,body?)` GET or POST returns JSON with `ok` boolean, no throws, `vRefresh()` rereads and redraws, `vOpen(id,tab='use')` opens an item. Every POST blocked in readonly. No values in kit records, drafts, URLs, logs or chat. Core owns home, lists, event detail, CSS, boot, routes allowlist, model registration, read-only status.
3. Item pages: implement `PARTS.page.sec`, tabs `use`, `pay`, `who`, `act`, `set`; live access and exact pilot grants. `vAccessReset()` clears stale picker/cache on refresh. Never expand access silently.
4. Private forms: `A.vanew()`, `A.vachg(id)`, `A.vasadd(id)`, `A.vadel(id)`, `A.vaimp()`, `A.vasee('id|field')`, `A.vacopy('id|field')`, `vClearPrivate()` (navigation, visibility, lock). Confirm and clear reveals, no secret in HTML strings. Same routes and validation as existing Vault, no fake success.
5. Security: kit pages `vsec`, `vbra`, `vlok`, `A.vakit()`, `vClearKit()`; recovery and lock, browser controls only if supported. Read-only and unavailable states never pretend to operate. Preserve the existing approval surface in chat.
