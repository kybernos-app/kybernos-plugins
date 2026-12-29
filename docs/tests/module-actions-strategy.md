# Native list actions — focused acceptance

e2e: Run `KB_SANDBOX_PORT=3141 KB_SANDBOX_TTL=1600 scripts/sandbox/start.sh` with an isolated home. Open the real `/kybernos-db/screens/` documents in Chrome with a signed sandbox cookie. Use local GET fixtures for the Notes schema, empty lists, Skills shelves, owner and restricted seats; block business writes. Navigate Notes → graph → boards, Skills → catalogue → log, Memory with both seats, Rights → members → roles → requests → activity. Test the menu without sending, saving or inviting.

vision: Inspect headings, action order, icons, contrast, initial loads and narrow layouts at 1440, 390 and 320 px in light and dark. Require no clipped actions or page overflow. Compare enabled actions and accessible labels with the old renderer.

Graph follow-up: the reference clips a command on the default graph row. At 262, 320 and 390 px check visibility of all four default controls, keep their accessible names, and toggle the graph list. Keep the extra controls of a selected path scrollable. Run `bash ../../artifacts/harmonize-2912/run graph5 after5 dark` and the light equivalent.

capture: From the candidate run `bash ../../artifacts/harmonize-2912/run actions5 before5 light` before changes, then `for theme in light dark; do bash ../../artifacts/harmonize-2912/run actions5 after5 "$theme" || exit 1; done`. The local driver and captures stay outside git. In a fresh checkout replay the journeys above using Playwright `page.screenshot` and the same viewports.

maquette: The sandbox running the current native scripts and CSS is the interactive reference. Preserve split Add for Notes and Skills, single Add for boards, roles and owner Memory, Invite for members, none for requests, activity or restricted Memory. Graph omits refresh and more. Skills alone has Create with Kaby; keep title help, catalogue actions, scanning state and log status. List overrides must not leak into records, Home or siblings. Retain the distinct empty-state and filter-clear behaviors.

unit: Run `node --test --test-concurrency=1 packages/kybernos-db/test-{harmony-business,notes,skills-screens,rights,kaby-window}.mjs` and `node scripts/test-recette-continue.mjs`. Exercise the real isolated adapters and shared renderer. Include synthetic post-render mutations that must fail, conditional options on redraw, and escaping of labels.

DoD: `node packages/kybernos-db/test-harmony-business.mjs` must reject the old list rewrites and pass the new action matrix. `git diff --check` must be clean. Verify all four screens in both themes and obtain independent review. This is not authorization to merge, promote, or substitute focused tests for the full integration gate.
