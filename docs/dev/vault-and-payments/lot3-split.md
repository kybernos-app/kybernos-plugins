# Lot 3 of the vault, split in three (2026-12-04)

Target design: [`../vault-and-payments-target.md`](../vault-and-payments-target.md) (sections 3, 4, 6, 10, 11). What the owner validated: the playable maquette in
[`maquette-lot3/`](maquette-lot3/) (read its README first; run it with `python3 -m http.server 8765 --bind 127.0.0.1 --directory docs/dev/vault-and-payments/maquette-lot3`).
Lots 1 and 2 are in `dev` (`packages/kybernos-vault/`: sealing, Hands, key stores, guard rule). This split gives every piece its own files so that the three can be built
at the same time and merged without a conflict.

| Piece | Owns (and only these) | Contract |
|---|---|---|
| **Data operations** | `hands-ops-data.mjs`, new `vault-totp.mjs`, `vault-csv.mjs`, `vault-brand.mjs`, `vault-favicon.mjs`, their `test-*.mjs` | the signatures at the top of `hands-ops-data.mjs` |
| **Tools and approval** | `hands-ops-tools.mjs`, `host-tools.mjs`, new `vault-checker.mjs`, `vault-tools.mjs`, their `test-*.mjs` | the signatures at the top of `hands-ops-tools.mjs`; tools `vault_list`, `vault_http`, `vault_run`; the engine's `ask` card; masking of every tool result |
| **Vault page** | `host-routes.mjs`, new `vault-routes.mjs`, `client.js`, `test-routes.mjs`, `test-client.mjs`, `docs/vault.md` (the user documentation the (i) help links to) | the maquette; talks to Hands only through `seam.hands()` and the operations of `hands-server.mjs` (the data operations may still say `not_implemented`: code against the documented signatures and test with a fake client) |

Shared files nobody else edits for you: `hands-server.mjs`, `index.js`, `README.md` of the package, `help.json`, the registration tables. If you need a change there, make
the smallest one and say so in your final report. `plugin.json` is the one file two pieces touch (permissions, entry): edit only your own lines.

Rules that hold for all three (AGENTS.md): zero new engine patches; a bundle never stops DSH from starting (every mount is in try/catch, never opens or starts anything at
start-up); English code, comments and docs (the UI is French and English); no media, no `/Users/<name>` path, no secret; every behaviour has an executable test; the
secrets never appear in a tool result, a log, an error message or the activity file. Run `node scripts/run-all-tests.mjs` before you report (0 red); `catalog.json` is
generated (`node scripts/build-catalog.mjs`), never edited by hand, and a conflict in it is resolved by regenerating it.
