# Standalone CRM and classic Sales — action adapters

e2e: Run `KB_SANDBOX_PORT=3141 KB_SANDBOX_TTL=1600 scripts/sandbox/start.sh` with an isolated home. Use a signed Chrome session, not a token URL. Pin the built-in CRM through a fixture for the pinned list and load its real srcdoc. Open Tables with a Sales selection for an orders fixture (active core, no active sales module, no order_line). Mock business data and automatic sync, block writes. Open and cancel both creation forms. Never submit, install, publish or persist a change.

vision: Inspect light and dark headers and actions on desktop and at 390 and 320 px. Check initial load, legibility, spacing, focus, wrapping and visibility of New separately from renewal. Scrolling inside a table does not excuse a clipped toolbar.

capture: In the local verification workspace run `node ../../artifacts/harmonize-2912/schema6.mjs > ../../artifacts/harmonize-2912/schema6.json` once for disposable fixtures. Compare the original layouts with `for theme in light dark; do bash ../../artifacts/harmonize-2912/run legacy6 after6 "$theme" || exit 1; done`. Do not commit browser artifacts, auth state or private paths.

maquette: Existing CRM and classic Sales screens are the visual reference. Use the same slot semantics as native lists without crossing the iframe boundary. Preserve one top CRM action, no duplicate empty Add, and independent Sales toolbar, empty and renewal actions. Filters still clear without creating anything.

unit: Run `node packages/kybernos-db/test-harmony-business.mjs`, `node packages/kybernos-db/test-client.mjs`, `node packages/kybernos-plugin/test-harmony-crm.mjs` and related CRM, module and recipe tests. A swapped action id, missing accessible name, stale state or enabling a restricted action must fail. Preserve native, published, non-solo and log routes.

DoD: Require module syntax, `git diff --check`, focused checks, Chrome verification and independent review before the local commit. Run `node scripts/run-all-tests.mjs --shared` once on the combined clean commit. Only a final passing verdict on that exact revision counts. No integration, promotion or deployment.
