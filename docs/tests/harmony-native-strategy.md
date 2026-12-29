# Native Products integration and narrow embedded menus

e2e: Use the isolated sandbox. Open Products Home, the drawer and its Kaby action. Check the folded desktop sidebar, Products list sorting, Chat → select → draft → Chat → select, secondary views, Escape and focus restoration. Do not submit a request. Also test the legacy CRM and Sales panels. Native Products keeps optional Home, shortcuts, filters and its secondary actions; other database screens keep their tabs and existing no-chat fallback.

vision: Inspect light and dark screenshots in English and French. Verify the whole launcher, not just its text, fits the actual iframe, including at a 320px host width. Confirm one visible Chat switch and one selection control, clear hierarchy and no cropped controls.

capture: From the worktree run `bash ../../artifacts/harmonize-2912/run menu3 proof3 light` and repeat with `dark`. Capture the open menu before entering chat and the draft after restoration. Keep all media outside version control.

maquette: Use the interactive local Products screen itself with the real styles, prepared sample records and the existing narrow host frame. The visual contract is an intact right edge without hiding overflow; no separate replica or external assets.

unit: Run `node packages/kybernos-db/test-kaby-window.mjs`, `node packages/kybernos-db/test-harmony-business.mjs` and `node packages/kybernos-db/test-commerce-screens.mjs`. Retain both sets of behavior tests, including no sends, target identity, native actions and English fallback.

DoD: `git ls-files -u` is empty, the tested base is an ancestor of the candidate, and both languages in both themes show the drawer and launcher's left and right bounds inside the frame at 320px. The previous Home launcher extended 7px beyond its right edge. Require zero failed files on a fresh `node scripts/run-all-tests.mjs --shared` before considering the candidate validated.
