# Settings title harmonization — host sections and Theme studio

Scope: align Models, Agent presets, Remote connection, Cloud GPU and Theme editor titles without moving General, About or nested headers. Modified sources: `26-chat-header-tools.js` and `packages/kybernos-theme/studio/polish.css`. Target: 18px/500, line-height 1.3, desktop y22 (x272; GPU x296 keeping its 24px icon); Theme title same role at y22. Below 761px the host banner is unchanged. Rebuild generated bundles before acceptance.

unit: `node scripts/test-ui-titles.mjs` (static Node): one shared 18px/500 rule (line-height 1.3, letter-spacing -.01em, margin 0) keeps class selectors; classless GPU title only via both top-level `header:has(>div>div>h2)>div>div>h2` paths under `[class$="_options"] [data-slot="settings.section"]`, each matched directly and through `:where([data-slot-item])`, no bare descendant or private class; offsets only in `@media (min-width:761px)`: 10px padding on the tag-free Models/Agent presets header and GPU header paths, 10px margin-top only on Remote direct `>section>h2`; General/nested unchanged; `polish.css` `header h1` 18/500/1.3, margin 0, old 24px gone, desktop-only `header{padding-top:7px}`. Guards: `node scripts/test-page-titles.mjs`, `node scripts/test-settings-names.mjs`, `node packages/kybernos-theme/test-studio-page.mjs`, after rebuild `node scripts/test-client-parts.mjs`.

e2e: On the isolated sandbox (`source scripts/sandbox/env.sh`; `http://127.0.0.1:3141` only, never port 3080, owner profile or stable installs), after rebuild open Settings manually at 1440/390/320 light/dark: Models, Agent presets, Remote connection, Cloud GPU, Theme editor inside its iframe, General and About. At 1440 check computed 18px/500, y22 ±1, x272 (GPU x296); pointer/keyboard/focus-visible controls work with unchanged hit sizes; Remote content clears its heading; no clipped text or horizontal overflow. At 390/320 no offset leaks, banner stays 20/600 at y0, nothing overlaps, clips or overflows.

vision: Session model reviews light/dark captures: titles match ordinary sections in size, weight and baseline; GPU icon aligns; Theme hierarchy is correct; no clipped glyphs or controls; dark contrast and narrow wrapping are sound.

capture: Save light/dark screenshots and measurements at 1440/390/320 outside the repository; no media in git.

maquette: Real sandbox Settings sections and Theme iframe with production CSS; no replica.

DoD: Unit and guard commands exit 0 after rebuild; manual DOM measurements meet targets; no overlap, clipping or overflow; vision review confirms captures.
