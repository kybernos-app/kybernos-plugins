---
name: dsh-update-recette
description: Use when DSH is updated, when a Kybernos plugin changes, or when the owner asks for a complete acceptance pass. Runs the DSH update recipe end to end: static gate, boot, shell and navigation, composer and chat, pages and plugins, responsive 320–1400 px, i18n and theme, interactions, vision and safety. Records every required screenshot in an interactive HTML checklist, then drives a test → fix → test loop with an independent validator.
---

**Golden source (since 2026-12-09):** the 102 cases below stay this skill's battery. The full recette lives in the doc
https://claude.ai/artifact/6sSS8ssec6tc8Uv3ReZTtg and its list `docs/recette/cases-golden.json`: also run the cases whose `skills` contain
`dsh-update-recette` (phases C.10, C.11, H, K, V) and record them under the doc's step id.


# DSH update acceptance recipe

A DSH update can break the bundles, the shell, the composer, Settings, the plugin pages or the mobile layout without failing a single unit test. This skill is the repeatable pass that catches that. It is not a design review and not a code review: it proves what a person sees and does, then the loop fixes the smallest cause.

The owner's rule: **a DSH update is not accepted on a green gate alone.** The gate is one case out of 102.

## When to use

- After any DSH version bump, even a patch.
- After a change to `packages/kybernos-plugin`, `packages/kybernos-mobile`, `packages/kybernos-sessions`, `packages/kybernos-log`, or `scripts/dsh-pins-client.js`.
- Before a merge into `dev` that touches the shell, the menu, the composer, Settings, or a mobile stylesheet.
- When the owner says "refais la recette" or "vérifie que la mise à jour n'a rien cassé".

## Non-negotiables

1. **Sandbox for every write.** `:3080` is read-only: screenshots and DOM reads only, never a click that changes a setting.
2. **No push, no merge to `origin`.** Commits stay local; the merge into `dev` waits for the full gate.
3. **One fix = one commit.** `git add` file by file; never `git add -A`.
4. **Never touch another session's files**, especially `packages/kybernos-plugin/economie-contexte.mjs` and `packages/kybernos-plugin/test-economie-contexte.mjs`.
5. **Every finding has a replayable proof**: a command, a DOM measure, a dated screenshot, or a console/network extract. A finding without one is `not verifiable`, never `OK`.
6. **The validator is independent.** The person who fixes never declares the fix valid.
7. **Keep the handoff invariants**: no blue attention dot in the menu, collapsed rail clean, Simple mode keeps approvals/questions/connection cards, no dead `where` button, chosen text size respected, `kyby-identity` files byte-identical.

## Files

| File | Role |
|---|---|
| `recette-dsh-2026-11-25/recette-dsh.html` | Interactive checklist: 102 cases, 41 screenshots, 12 decisions, JSON export, localStorage. |
| `recette-dsh-2026-11-25/cases.json` | The same cases in machine-readable form, for the AI team and scripts. |
| `recette-dsh-2026-11-25/captures/` | Expected screenshots, named `<case-or-shot-id>.png`. |
| `generate-recette.py` | Regenerates the HTML from the case list. Edit this, not the HTML. |
| `test-recette-html.mjs` | Smoke test of the HTML in headless Chrome (rendering, clicks, persistence). |
| `~/.dsh/kybers/equipe-testeur-dsh/kyber.yml` | AI team: pilote → testeur → correcteur/validateur → rapport. |

## Procedure

### 0. Frame the campaign (10 min)

Write `campagne.md` in the campaign folder:

```
Périmètre: <surface touched by the update>
Environnement: sandbox <port>; :3080 read-only
Version DSH: <installed>
Commit: <kybernos-plugin commit>
Navigateur: <Chrome version>
OS: <macOS/Linux/Windows>
Règles: no push, no :3080 writes, one fix = one commit
Ordre des suites: PRE, BOOT, NAV, COMP, PAGE, RESP, I18N, INT, VIS, SAFE, REG
Critères d'arrêt: P0/P1 = 0, or 3 rounds with the remaining list
```

If the version is outside the `dsh-compat.json` range, stop and write the exact gap. Do not test a version the repo does not claim.

### 1. Pre-flight (PRE)

```bash
cd "$(git rev-parse --show-toplevel)"
git status --short --branch
git log -1 --oneline
node scripts/garde-depot.mjs
node scripts/test-lifecycle-engine.mjs
node scripts/test-paquet.mjs
nohup node scripts/run-all-tests.mjs > /tmp/dsh-gate.log 2>&1 &
# read /tmp/dsh-gate.log until the final count; 0 red is required
```

Check `dsh-compat.json` against the installed DSH. Check that `economie-contexte.mjs` and its test are untouched.

### 2. Start a disposable sandbox

```bash
export KB_WORKTREE="$(git rev-parse --show-toplevel)"
export KB_SANDBOX_ROOT="$HOME/.kybernos-sandbox/recette-$(date +%Y%m%d-%H%M%S)"
env -i HOME="$HOME" PATH="$PATH" KB_WORKTREE="$KB_WORKTREE" KB_SANDBOX_ROOT="$KB_SANDBOX_ROOT" \
  bash --noprofile --norc -c 'cd "$KB_WORKTREE"; KB_SANDBOX_TTL=5400 bash scripts/sandbox/start.sh'
```

Then, for every live check:

```bash
export KB_WORKTREE="$(git rev-parse --show-toplevel)"
export KB_SANDBOX_ROOT="<the same root>"
source scripts/sandbox/env.sh
echo "$KB_HOST"   # must not be 127.0.0.1:3080
```

### 3. Execute the suites in order

Open `recette-dsh.html`, set version/commit/date/environment, and work top to bottom. Mark `OK`, `KO` or `N/A`; for a `KO`, choose P0–P3 and write the proof in the note.

| Suite | What it proves | Typical commands |
|---|---|---|
| PRE | Gate, repo guards, compatibility, git safety, sandbox | `run-all-tests`, `garde-depot`, `test-lifecycle-engine`, `test-paquet` |
| BOOT | DSH starts, bundles mount, first paint, state survives | sandbox log, Settings › Plugins |
| NAV | Menu, rail 800, mobile drawer, titles, back, Pinned, `where` | `live-page.mjs`, screenshots |
| COMP | Composer visible at 320/390/844×390, send, model, attach, approvals, draft | DOM measures + screenshots |
| PAGE | Creations, Skills, Apps, Automations, Teams, Documents, Dashboards, Theme, Plugins, help | `check-dead-clicks-live`, screenshots |
| RESP | 320→1400, landscape, tap 44 px, input 16 px, text size 125/150 % | `check-mobile-visual`, `check-phone-width-live` |
| I18N | EN/FR complete, light/dark, contrast, keyboard, Escape, labels | `audit-i18n-live`, screenshots |
| INT | 0 dead click, 0 covered control, dialogs, destructive confirm, no secret | `check-dead-clicks-live`, console/network |
| VIS | Human/vision reading of every key screenshot | `read_image`, baseline compare |
| SAFE | `:3080` read-only, no secret, sandbox cleanup, no push, permissions | git status, process list |
| REG | failing test first, smallest fix, targeted + neighbours + full gate, independent verdict | test + commit + `run-all-tests` |

### 4. Capture every screenshot

The HTML lists 41 shots. Use the exact names in `captures/<id>.png`. The minimum set:

- Desktop 1400×900: home, menu, Creations, Skills, Apps, Automations, AI Agent Teams, chat, message actions, approval, Settings General/Theme/Plugins/Help.
- Rail 800×900; tablet 768×1024.
- Mobile 390×844: home, drawer, Apps, composer, attach sheet, create sheet, model picker, chat, message actions, Settings, empty state.
- Mobile 320×568: home, composer, Settings.
- Landscape 844×390: home, chat.
- Light theme 1400 and 390; FR and EN 390; loading, error, destructive confirmation.

A screenshot is not a proof by itself: write what it proves in the case note. If a state cannot be reached, mark `N/A` and say why.

### 5. Log a finding

```
id: P-001
case: COMP-02
suite: Compositeur
gravity: P0
expected: Send button fully inside the 320×568 viewport
observed: button bottom 582 for a 568 px viewport; page does not scroll
proof: capture mobile-320-composer.png; rect 534→582; window.scrollTo stays 0
environment: DSH <version>, commit <sha>, Chrome <version>, 320×568, dark, EN
reproduction: 1) open home 2) emulate 320×568 3) measure [data-composer-input] and Send
status: open
```

Write the same object into `constats.json`. `constats.json` is the source the corrector and validator read; the HTML is the human view.

### 6. Run the test → fix → test loop

1. **Testeur**: executes the suites, writes `constats.json`, never fixes.
2. **Correcteur**: takes P0 then P1, writes a failing test first, fixes the smallest cause, runs the targeted test, then neighbours, then the full gate. One commit per fix. Escalates anything touching payments, webhooks, migrations, access rules, the server, the native layer, or more than two unrelated files.
3. **Validateur**: independent, fresh sandbox, replays the case and the neighbours, returns `corrigé`, `non corrigé` or `régression introduite` with proof. Never rewrites a fix.
4. **Pilote**: after each round, decides new round / stop / escalate. Stops at P0/P1 = 0 or 3 rounds, and lists the rest.

### 7. Finalise

- Fill `recette-finale.html` (copy of the checklist with verdicts, or the exported JSON rendered).
- Ensure every `KO` has a gravity and a proof.
- Ensure the decisions section is validated by the owner (12 questions in the HTML).
- Export the JSON (`Télécharger le JSON`) and keep it next to the captures.
- Stop the sandbox:

```bash
bash scripts/sandbox/stop.sh
```

- Check no orphan Chrome, no leftover temp profile, no push.

## Acceptance metrics

- **Task success and time to first message sent**, on a real phone, portrait and landscape, keyboard open.
- **Send button fully inside the viewport and hit-testable** (`getBoundingClientRect` + `elementFromPoint`) at 320×568, 375×667, 390×844, 844×390, at 100/125/150 % text size.
- **0 covered control** on Simple screens (Connectors was 40).
- **0 dead click** (145-press baseline).
- **CLS < 0.1** on home.
- **Primary targets ≥ 44×44**, **content text ≥ 12 px**, **inputs ≥ 16 px**.
- **No i18n leak**: no hardcoded string outside the catalogue.
- **Handoff invariants**: no blue dot, clean rail, approvals/questions in Simple, `kyby-identity` identical.

Do not use raw button counts as a CI gate: they reward hiding complexity. Keep them as a review diagnostic.

## Pitfalls

- `check-composer-viewport-live.mjs` currently fails on 320×568 and 844×390: that is the regression it exists to catch, not a flaky test.
- The full gate is long: run it with `nohup` and read the output file, not the terminal.
- `jsdom` is not installed: some rendered tests are skipped, and a skip is not a green.
- `live-page.mjs` signs in with the browser-session cookie, never the stale token URL.
- On `:3080`, never click anything that writes; use the sandbox for interactions.
- `.kb4-menu .kb-ping{display:none}` also hides the learned-skills dot: that is intended.
- The Pinned spinner is drawn by DSH (`kbm-dsh-state-dot-spin`), not by `kbpin_*`.
- A 401 on the PWA manifest may be a load-order false positive; reproduce with an authenticated `fetch` before filing it.
- Naive probes (`gridTemplateColumns.split(' ')`, a wrong `span`, `badge-constant`, `order`) produce false positives: a finding needs a capture or a measurement, not a probe line.
- A client bundle edit needs a page reload; a host edit needs a DSH restart.
- The sandbox profile is cloned from the real one: the app may show real-looking sessions. Never write to them outside the sandbox.

## Definition of done

- All 102 cases are `OK`, `KO` with proof, or `N/A` with a reason.
- Every P0/P1 is fixed and validated by the independent validator; P2/P3 are listed.
- The full gate is 0 red.
- The owner has validated the 12 decisions and the final HTML.
- The sandbox is stopped, no secret is in a capture, and nothing was pushed.

## AI team

`equipe-testeur-dsh` (AI Agent Teams) implements this skill as a `loop`: pilote → testeur → correcteur/validateur → rapport. Use it when the owner wants the pass run without babysitting; use this skill directly when you are the one running it.
