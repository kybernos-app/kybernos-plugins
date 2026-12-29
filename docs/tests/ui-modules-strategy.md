# Six module regressions (sandbox-only)

Scope: no engine patch, profile, network, auth, layout migration or unrelated page changes. Modified sources: `packages/kybernos-front-desk/client.js`; `sources/kybernos-plugin-client/28-workspace-settings.js`; `packages/kybernos-kyber/client.js`; `packages/kybernos-plugin/launcher/home.css`; `packages/kybernos-studio/ui/shell.js` and regenerated `packages/kybernos-studio/client.js`. References only (not modified): `18-team-automations.js`, `10-agent-connect.js`, `launcher/home.js`, `launcher-layout.mjs`.

- Front Desk: `.kbfd-title` 22px/500, compact 17px/500, wrapping head keeping buttons, no 26px/800; actions usable at 320.
- Automations Home/Rules: scoped `.kba-home .kba-card` 16px corners, no entrance animation; `.kba-home .kba-btn` 36px, zero external margin, 40px compact target; legacy rule/mount kept.
- Kaby promo: `.kbky-page h1` 22/500, compact 17px; help pill stays with identity when status wraps.
- Launcher: real `.khh-grid` keeps 8 desktop/4 phone columns; phone labels wrap with hyphenation at 12px minimum, never mid-word; IDs, capacity (8×6 desktop, 4×6 phone, 12 pages), dock and reorder stay on the shared layout model.
- Spokesperson: subtitle and section tabs wrap only in `spokes-sheet`; other sheets and section changes unchanged.
- Studio: shared header, Home, Actions and Help kept; phone header reserves 88px via `:has(>.kb-home)`; generated client carries the rule.

unit: `node scripts/test-ui-modules.mjs && node packages/kybernos-studio/build-client.mjs --check`. Covers every bullet, `launcher-layout.mjs` capacity checks and Studio generated match; both exit 0. Run `node scripts/test-client-parts.mjs` after integration.

e2e: In the isolated sandbox (`source scripts/sandbox/env.sh`; `http://127.0.0.1:3141`, never 3080/owner profile/stable), after rebuild inspect the real UI in light/dark at 1440/390/320 and launcher at tablet width. Using sidebar navigation: check Front Desk actions; Automations Home→Rules 16px corners, no entrance animation, 36px desktop Rules button, 40px compact targets; launcher keeps Maintenance, Manufacturing, Appointments readable without mid-word breaks, all apps, dock/widgets/reorder working; Spokesperson subtitle and Website tab visible, other sheets unchanged; Studio `My projects` fits without ellipsis, all actions present. Verify controls and heading bounds from DOM.

vision: Session model reads both themes at 1440/390/320 and launcher tablet width for clipping, spacing, hierarchy, contrast on Front Desk, Kaby promo, Studio header, Spokesperson tabs.

capture: Save light/dark screenshots and geometry per width outside the repository; no media in git.

maquette: Interactive isolated DSH with real component CSS compared with earlier state; no replica or mocked CSS.

DoD: Both unit commands exit 0; integration checks pass; manual light/dark checks pass all six modules; vision confirms captures; no forbidden selectors, engine or unrelated page changes; report failing/skipped checks without claiming success.
