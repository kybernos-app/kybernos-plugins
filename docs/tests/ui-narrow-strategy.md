# UI narrow strategy — Team sheet #34/#52 and workspace dialog #42

- **unit:** From repo root, after `node scripts/client-parts.mjs build`, run `node scripts/test-ui-narrow.mjs`, `node packages/kybernos-plugin/test-phone-width.mjs`, `node packages/kybernos-multi-device/test-client.mjs`, `node scripts/test-client-parts.mjs`, `node scripts/garde-depot.mjs`; all exit 0. Guards: role-card track `minmax(min(320px,100%),1fr)`, wrapping team header with `max-width:100%` h1, wrapping workspace row with natural-width short path, base path wrapping without context ellipsis.
- **e2e:** In the local dev sandbox at 1440/390/320 px, light and dark, open the two-role `Harmonize Probe Team` sheet and workspace dialog with `/demo/alpha`, `/demo/beta`. At 320 role/add cards and chevrons end before the 16px right gutter; full team name fits with pill intact or wrapped; `/demo/alpha` stays one unbroken line, chip/default/remove controls reachable, remove right-aligned when wrapped. At 390/1440 rows stay single-line with both paths complete.
- **vision:** Read all screenshots; confirm no clipped text or controls, no h1/pill overlap, matching light/dark geometry.
- **capture:** Save `team-{theme}-{1440,390,320}.png` and `workspace-{theme}-{1440,390,320}.png` outside git.
- **maquette:** Real sandbox renders with the synthetic two-role team and workspace paths; no static HTML copies.
- **DoD:** Unit commands exit 0; manual geometry and visual checks hold in both themes; CSS-only changes, no new ellipsis/i18n, base `.kbmd-path` and `.kbmd-sug` rules unchanged.
