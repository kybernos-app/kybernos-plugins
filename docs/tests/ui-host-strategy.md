# UI Host Harmonization Strategy

Acceptance checks for the 16 host screens. Nothing here changes product code, activates a module, changes permissions or accounts, reads real user data, contacts an external service, or claims a test result.

## Modes
- **sandbox**: real running app; open views through Settings search/UI, `__KB_OPEN__` or right-pane tabs, with synthetic read-only replies where noted; refuse non-GET writes and abort external requests. Interactions are focus, search, tab or synthetic toggle only.
- **isolated**: blank offline page styled with the sandbox's DSH tokens/CSS; mount a real shipped bundle/component or real gate HTML with in-memory context, mock and fetch. Proves the component render, not full host integration.

## 16 screens (inventory name → condition → anchor and asserted action)
- `Bienvenue` → isolated fixture: standalone real welcome component, `select_option('fr')` on `.kb-ob-lang` changes `.kb-ob` text; anchor `.kb-ob`.
- `Coffre · module natif` → sandbox: requires `vaultScope` + `__KB_TABLES__.Vault`, `__KB_OPEN__({view:'vault'})`, focus first read-only control in the vault iframe; anchor `[data-kb-page="vault"]`; unknown if seam or iframe stays empty.
- `Connexion` → isolated fixture: real login HTML with real gate CSS, empty submit focuses `#user` and shows `#msg.err`; anchor `.card`.
- `Démarrage` → isolated fixture: real starting HTML, `.ok h1` has text and `.spin` animation runs before reload; anchor `section.card`.
- `Enseigner à Kaby` → sandbox: open right-pane Teach Kaby tab, reject `[data-kb="lesson-off"]` and `.kblv-wait`, focus `[data-kb="lesson-goal"]`, never record; anchor `[data-kb="lesson"]`. If unavailable, an isolated fixture mounts the shipped preview and types a goal without recording.
- `Fiche d’équipe · configuration et onglets` → sandbox: synthetic read-only team replies, `__KB_OPEN__({view:'teaminfo',detailPath})`, search Skills for `inventory` then clear, open Members and check two `[data-kb="role-card"]`; anchor `.kbm-members`; nothing saved.
- `Édition d’une équipe` → sandbox: real team editor on the synthetic team, open the Quality tab and expand `details.adv`; anchor `details.adv`; no proposal sent.
- `Lecteur MiniApp` → isolated fixture: real MiniApp component with synthetic flashcards, Enter flips the first card `aria-pressed` to true; anchor `[data-kb=miniapp]`.
- `Navigateur` → isolated fixture: real live-browser screen with an in-memory 640×360 JPEG frame, focus `.kblv-keys`, assert image `naturalWidth===640`; anchor `[data-kb=live-screen][data-ready=true]`.
- `Nouvel espace` → isolated fixture: multi-device plugin with a synthetic two-workspace snapshot, change default folder via `[data-act=make-default]`, assert rows changed; anchor `.kbmd-dialog`; no workspace created.
- `Salle d’appel` → isolated fixture: shipped call client patched only in memory with an ended-call fixture, expand `[data-act=panel-full]`, Escape restores; anchor `[data-kb=kybernos-call-panel]`; zero network.
- `Sous-agents` → isolated fixture: real team/agents component with a two-agent synthetic session, click `[data-kb=subagents-errors]` and check expanded non-empty `.eq-comp-list`; anchor `[data-kb=equipe]`.
- `AI Routing` → sandbox: open real page via Settings search (`[data-kb=routing-page]`); all configuration GET and POST responses are stubbed with synthetic values, so no real settings are read or written and no provider is contacted; toggle `button[role=switch][aria-label="Private data"]` true→false against the stub.
- `Atlas` → isolated Settings slot: real Atlas settings section mounted in a cloned settings slot with real CSS; title `Atlas`, click `.kbat-help` to open the "How to read the Atlas" dialog and close it; anchor `[data-kb="atlas"]`; offline replies only, no source read or write.
- `Built-in plugins · gestionnaire natif` → sandbox: Settings → `Plugins` → native manager (`[data-kb=suite-native]`) → `Plugins` heading → search field filled `Computer` shows `Computer use` visibly, then clear it; never install, enable or change a plugin.
- `Templates` (More themes) → isolated Settings slot: real core plugin with synthetic `features:{templates:true}` and empty themes replies mounts the "More themes" section; heading `[data-kb="kb-market"]` shows More themes, selecting `[data-kb=kb-tpl-tab-catalogue]` moves `aria-selected` false→true and the folder tab true→false; nothing installed or activated.

e2e: Run the sandbox app locally. For sandboxed real views, drive the running app through its normal Settings, right-pane or public UI navigation to each anchor above, perform only the listed focus/search/tab/toggle action with synthetic replies and refused writes. For offline fixtures, open a blank offline page styled with the sandbox DSH tokens/CSS, mount the real shipped component with in-memory context and mocks, then run the listed action. Repeat light and dark at 1440, 390 and 320 and capture each cell.
unit: Only the owning packages' permanent repository unit tests count as unit tests; no provisional harness, fixture run or inline gate is a unit test. Eligibility of a screen stays with e2e evidence: 6 cells, >15 theme tokens, no page errors, `overflowX<=0`, `local<=1`, no geometry issues, non-zero width and height.
vision: Lead-only review: inspect every verified screen in both light and dark at 1440/390/320 for hierarchy, clipping, overlap, contrast and correct surface; any visible defect rejects the screen.
capture: Per-screen PNGs for both themes and three widths plus a JSON record per screen with mode, selector, asserted interaction, matrix geometry, screenshots, page errors and reason when unknown.
maquette: No mockup styling or copied markup. Isolated fixtures mount real shipped components or CSS with synthetic data on an offline page and prove component rendering only; sandbox views come from the running app. Never present fixture evidence as live sandbox evidence.
DoD: (1) sandbox healthy and no product files edited; (2) complete the light and dark manual passes; (3) evidence covers all 16 inventory names with status verified (any unknown with reason is incomplete, not a pass), real non-fallback selector, asserted interaction, all 6 eligible cells and non-empty PNGs; (4) lead vision review passes; (5) zero activations, permission/account changes, real data access, external requests or service-contacting calls.
