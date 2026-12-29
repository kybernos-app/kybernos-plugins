# UI dialogs — Settings popup and Providers

Scope: five overflowing Settings popup pages at 320 and Providers opening from Apps search or fresh chat without a hidden Settings dialog. Modified sources: `25a-settings-popup.js`, `14m-model-screens.js`, `30-sidebar-footer.js`, `packages/kybernos-{language,remote-computers,memory}/client.js`. Workers is unchanged; Memory uses the same h2 as the other settings pages. Rebuild generated bundles before acceptance.

unit: `node scripts/test-ui-dialogs.mjs` (pure Node): native h2 and 700 weight (verify computed 27px/700 in the live test); scoped body fits with top close band and narrow padding `calc(58px + env(safe-area-inset-top)) 16px 16px`; no hidden/clip on popup rules; Escape closes only the popup and restores focus; Automations footer wraps at 560px; Language keeps a border-box 46px indent at 601–640px, drops it at 600px and below and wraps page/progress; Remote page/header shrink; Memory has no `.kbmem-h1` override; Providers uses native close, selects `kybers`, keeps absent-screen fallback, synthesizes no Escape.

e2e: Optional guarded live run: `source scripts/sandbox/env.sh && node scripts/test-ui-dialogs.mjs --live`. It refuses exit 2 unless `KB_HOST=127.0.0.1:3141` and resolved `DSH_HOME` is the isolated sandbox home; never port 3080, owner profile or stable installs. Manually at 1440/390/320 in light/dark: navigate the five popup pages from Apps/Settings; focus enters and stays trapped; Escape clears search, closes only the top dialog and restores focus; Workers wizard Escape closes only it; no body horizontal overflow, buttons inside content bounds and clear of close. Providers from Apps search opens AI Providers and Models in `kybers` with no Settings dialog; from fresh chat use the visible default-model/provider control, or the hook only if a function; otherwise report the missing entry. Escape reveals nothing; session unchanged.

vision: Session model reads light/dark captures: titles/help legible, close clear, buttons complete, no clipping, no Settings remnant on Providers.

capture: Save light/dark screenshots and measurements at 1440/390/320 outside the repository; no media in git.

maquette: Actual isolated DSH UI at `http://127.0.0.1:3141`; no static HTML, mocked CSS or alternate profile.

DoD: Unit and guarded live runs exit 0; manual checks pass geometry/focus/Escape and both Providers journeys; vision review confirms captures; nothing clipped or hidden by overflow.
