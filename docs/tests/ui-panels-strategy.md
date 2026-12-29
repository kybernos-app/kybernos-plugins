# UI panels — right-pane strip, widgets language, Test runs, search, Modeleur

Scope: six panel issues plus Modeleur pressed state. Use the dev sandbox and offline synthetic data, never the owner's profile. Regenerate the shared client from its pieces and the widgets client from source.

unit: `node scripts/test-ui-panels.mjs` (pure Node): Modeleur speed presets 0.5/1/2/4 and Grid/view/Spin/drawing toggles carry `aria-pressed` following state (at least 11 occurrences), no manual `classList.toggle('on')`; search picks full or short placeholder `Chercher chats, skills…`/`Search chats, skills…` from measured width via a disconnecting `ResizeObserver`; db tab and heading use `kt('Recette continue', 'Test runs')`, `no_module` gets a human explanation, raw concatenation and `Continuous recette` absent; strip rules scoped under `[data-sidebar-right-panel]` handle `_tabStrip` at max-width 390 with full-width tabs, 48px right padding, 44px close and `mask-image:none!important`; adaptive widgets route visible strings through `wt()` with expected EN keys; no personal home paths.

e2e: Isolated sandbox only (`source scripts/sandbox/env.sh`; `http://127.0.0.1:3141`, never port 3080 or owner profile/stable). After refresh, check each of six tabs manually at 1440, 1090, 390, 320 in light/dark, fresh context per panel. At 320/390 titles are complete without fade, strip uses two rows when needed, close stays clear, all actions reachable at 44px, no viewport overflow. English profile shows no French adaptive controls/help. Db shows `Test runs` with a plain explanation (no raw code); search placeholder readable, never mid-word at 320; Modeleur Grid/speed pressed state matches DOM/appearance.

Regression cases: run `node scripts/test-ui-modeleur.mjs` and `node scripts/test-ui-widget-language.mjs`. In a populated fixture verify French and English size, chart, feedback and full-screen controls. Filter rows and dismiss the dialog. The original names and card identity must survive language changes. Toggle Grid and Spin rapidly inside the 100 ms publish window: check class and pressed state after each click, including the last one.

vision: Session model reads light/dark captures at 320/390 and desktop 1440: titles and buttons legible, two-row strip aligned, no clipped controls, pressed states visible, dark contrast sound.

capture: Save light/dark screenshots and geometry per width outside the repository; no media in git.

maquette: Real sandbox host DOM/CSS is the contract; two-row strip is measured in-browser, not imitated.

DoD: Unit exits 0; relevant package tests pass; manual checks pass all widths and themes; vision review confirms captures; db and search fixes hold; no engine, host, hash or private-selector changes.
