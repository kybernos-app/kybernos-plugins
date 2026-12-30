# Shared frame and host capabilities

e2e: From the worktree run `bash scripts/sandbox/start.sh`, then `source scripts/sandbox/env.sh && python3 scripts/check-three-frame.py /tmp/frame-proof`. Use the real three entries, sandbox only. Check populated Skills, no send, no execution. A missing host must not acquire chat.

vision: Inspect shared header, single navigation and named Kaby row under Home in light and dark on desktop and phone, including the opened drawer.

capture: Use the e2e command before and after. Keep screenshots outside git. Temporarily reorder icon and text in one shared template and restore; check all three positions and unchanged labels and actions.

maquette: Interactive Skills sandbox plus the two Dec 28 interactive references. The shared template governs Kaby placement; the prototypes govern content. Reuse shared sidebar row order and header structure through native and React rendering adapters, not copied HTML. Check generated parity if needed.

unit: `node --test packages/kybernos-db/test-harmony-business.mjs packages/kybernos-db/test-screen-comments.mjs` and `node scripts/test-three-frame.mjs`. Check escaped titles, action slots, standalone chat allowlist and hosted no-database case.

DoD: Both commands and the e2e pass. Before edits each route must fail for its own observed structural defect. Require one reversible change on three routes, without editing individual modules. No delivery to stable.

References: `artifacts/revue-opus-28/{Automations,Cloud-Computers}.html` in the primary checkout. The command above must exit 1 initially: Skills (120 rows) lacks `#side [data-a=kabyopen]` after Home, tasks lacks `[data-kb=module-side]`, computers has `.cc-grid` on Home. Exit 0 requires one header, Home immediately followed by the labelled chat action, no page overflow and no default performance detail. Test byte parity of the renderer shared by app.js and the host piece, plus the assembled client. Reverse icon/label order once in the canonical renderer, rebuild, measure `h1 .hi` to the right of `h1 span` on each route, then restore and verify original positions.
