# kybernos-maintenance — the About page

A DSH bundle that adds one Settings section: **About** (French: **À propos**). It merges the identity of
Kybernos with the health of the installation. The section id is still `kybernos-maintenance` (order 13), so
stored state and tests keep working; only the visible label and title changed.

## What the page shows

- **Identity**: the Kybernos wordmark, `Version <VERSION>` (the shipped `VERSION` file), and a **Check now** button.
  The wordmark comes from `window.__KB_BRAND__.Wordmark` (shared brand component); when it is absent or
  throws, the page falls back to the plain text "Kybernos".
- **Status**: one block, green or orange (blue for "engine ahead", red for out of range), with a one-line
  verdict and, when an update is advised, **Copy the command** (`node scripts/dsh-lifecycle.mjs upgrade`).
- **Three numbers**: DSH engine (installed), Kybernos (the shipped `VERSION`, else the git hash), Tested zone
  (`dsh.min → dsh.max` of `dsh-compat.json`).
- **Links row**: licence, trademark policy, modules. Plain text on purpose: the archive ships `LICENSE` and `TRADEMARK.md`
  (`FICHIERS_DE_LICENCE` in `scripts/paquet.mjs`), but no host route serves them, and nothing in this repo jumps to another Settings section
  (`layout.selectPanel` opens panels, not Settings sections).
- **Parts filed by other bundles** (`window.__KB_ABOUT_EXTRA__`, drawn right after the links row, before the automatic-check switch): About is where a person finds what the app is and how to reach its own parts, so a bundle that has such a
  part does not register a Settings page of its own. It pushes `{ id, order, component }` (a React component, hooks allowed; `order` defaults to 100, ties keep the order of arrival) and sends the window event `kb-about-extra` when it adds
  the entry and when it takes it back. The array belongs to whoever comes first (load order is not promised), an entry without an id or a component is ignored, a component that throws is cut off and the rest stays, and the parts are drawn
  even when the engine's state cannot be read. Today's only user is `kybernos-mobile` in Simple (« The Kybernos app » of 2026-11-23: notifications, where Kaby works, account and plan, help and report, « Need more? », app settings,
  licences, automations on this phone; owner's list, item 28).
- **Technical details**: one collapsed disclosure (open or closed is kept in `localStorage`
  key `kybernos.maintenance.details`, closed by default) holding the four stat cards, the last operation,
  earlier updates, the update procedure, the plugin contract, the per-version compatibility matrix and the
  engine surfaces audit.

## Host routes

`GET /kybernos-maintenance/state` (`index.js`). Other methods get 405; an `Origin` header that is not the
local host and port gets 403.
The routes measure and never write: `dsh --version`, `git rev-parse --short HEAD`, `npm root -g`, and
`npm view @deepseek-ai/dsh version dist-tags` (cached for 10 minutes). The answer carries `global` (engine),
`plugin` (git hash), `version` (shipped semver or null), `problemes`, `niveau`, `compat`, `maj`, `distant`,
`versions`, `surfaces`, `serveur`, `journal`. The sentences and the level words (`Perfect`, `Compatible`, `Partial`,
`Out of range`, `Unknown`, `None`, `Possible`, `Recommended`, `Required`) are English: the host has no French. A French page
shows them through the client's French tables (`FR_HOST`, `FR_HOST_RX`, `FR_LEVEL`); every other language reads the English.

`GET /kybernos-maintenance/update` is the update notice: the Kybernos version published on GitHub (cached 1 h) and the DSH
engine measure above. The page asks it ~15 s after it opens, every 6 h and when the tab comes back (`?auto=1`), and the person
asks it with **Check now** (no `auto`).

`GET|POST /kybernos-maintenance/settings` is the one switch of this bundle, **Check for updates automatically** (card on the
About page, ON by default): `{ autoCheck: boolean }` in `$DSH_HOME/kybernos/update-check.json`, written atomically, nothing else.
A POST needs the browser's `Origin`. OFF, a scheduled check (`auto=1`) answers `{ ok: true, desactive: true }` without asking
anybody and the page then skips the Suite's catalogue refresh too; **Check now** and the Suite's own button always ask. What leaves
the machine, and when: [`docs/privacy.md`](../../docs/privacy.md).
When a press does not go through (a refusal, no answer, an answer that is not JSON) the switch goes back to what it was and a
`role="alert"` under the card says "Setting not saved: <reason>" (the host's own `erreur`, else what the page saw); the next press clears it.

## Files it reads

- Repo root (two levels above the bundle): `dsh-compat.json`, `VERSION`, `scripts/lifecycle-packages.json`.
  `scripts/paquet.mjs` writes `VERSION` at the archive root, so a tester without a git checkout still has it.
  `version.mjs` accepts it only if it is a semver.
- `$DSH_HOME` (default `~/.dsh`): `profiles/web/package.json`, the mtimes of `profiles/web/pnpm-lock.yaml` and
  `profiles/web/node_modules/.modules.yaml`, and `lifecycle/journal.jsonl` (the 12 newest entries).
- The installed engine under `npm root -g`: its `package.json` mtime, and the package files probed by
  `surfaces.mjs` (plus the `*.orig` backups our patches leave next to them).

## Files

`index.js` host route · `client.js` page (React, bilingual: `FR`/`EN` tables, `kt(fr, en)`, `FR_HOST`/`FR_HOST_RX`/
`FR_LEVEL` for the host's sentences and levels) · `surfaces.mjs` engine audit (also used by `scripts/dsh-lifecycle.mjs`) · `version.mjs`
reads `VERSION` · `janitor.mjs` the memory/lesson janitor · `test-about.mjs`, `test-janitor.mjs` tests · `cordis.patch.yml`, `package.json` bundle wiring.
The bundle is an optional satellite (`obligatoire: false` in `docs/beta/satellites.json`).

## The update dialog (no terminal)

The account menu, the card at launch and the *Update available* dialog share `window.__kbUpdate`. What the dialog offers:

- **A newer signed Suite release** (and this install can apply it: not a git checkout, not hosted): ONE button, *Update and restart* →
  the hub downloads, verifies, snapshots, installs (`POST /kybernos-hub/update`, followed on `GET /kybernos-hub/update/status`, drawn on a
  progress bar), the dialog restarts the app through `/kybernos-hub/relaunch`, waits for it to answer again and reloads the page. A restart
  that never shows (a minute and a half), or an app that never comes back (five minutes), is told in words, and the page is never
  reloaded in a loop. The account menu line carries a matching *Update* button wherever one click can do all this (`window.__kbUpdate.mode`
  is `suite`, `moteur`, `ordinateur` or `promu`); it opens this dialog.
- **A promoted copy** (`~/.kybernos-stable/versions/<sha>`, the app the owner uses, see `docs/dev/stable-and-dev.md`): `mode` is `promu`,
  ONE button *Update and restart*. `GET /kybernos-maintenance/stable` reads the copy against the source tree it was cloned from
  (`stable-update.mjs`: how far behind, the latest subjects) and `POST` starts `stable-promote-run.mjs`, DETACHED so that it outlives the
  restart it causes: `stable.mjs promote --apply --no-gate` (the tests ran when the version was merged into `dev`, and take minutes: not under
  a click), never `--force`. A chat that is running makes the promote refuse; the page says so (*busy*) and nothing is cut. The answer is left
  in `<root>/app-promote.json` (output in `app-promote.log`, both 0600) and read again once the app is back. The POST needs the right `Origin`,
  DSH's signed session (`session-guard.mjs`, the terminal's rule: a local program that only sends an Origin is refused, `test-write-guard.mjs`) and `confirm: true`;
  on any tree that is not a promoted copy it starts nothing (`not-promoted`).
- **A development checkout** (a git working tree that is not a promoted copy): no button can update it from here, it is
  updated with git. The dialog says so in one sentence; `git pull` and the lifecycle command are kept folded under *For developers*,
  and the only button is *Close*.
- **The engine is outside the zone this plugin was tested with** (an `moteur` item with a target): *Fix automatically* →
  `POST /kybernos-hub/engine { confirm: true, version }`. The hub accepts only a version inside the `dsh-compat.json` zone, runs the
  lifecycle robot (`upgrade <version>`: snapshot first, boot check, automatic rollback), then the dialog restarts DSH through
  `/kybernos-hub/relaunch`, exactly like the Suite update. The terminal command stays in a folded *For developers* section.
- **A cloud computer** (Kybernos's own, whose software is its image): the registry's engine and suite say nothing there, so they are
  never announced. The cloud plugin answers `GET /kybernos-cloud/computer/update` (the platform's own word: a newer image is ready or
  not) and the notice follows it: *Update my cloud computer* → `POST /kybernos-cloud/computer/update/start` → the platform moves the
  machine onto the newest image (chats, files and settings kept, about a minute), the dialog follows the restart and reloads the page.
- Any other hosted instance (server, container) is rebuilt, never patched: it keeps the instructions (redeploy it), never a terminal
  command, no button.

Tests: `test-engine-dialog.mjs` (the words and the wiring), `test-stable-update.mjs` (the host half of the promoted copy), `scripts/test-stable.mjs` (the runner against a real promote on throw-away folders), `test-computer-update.mjs` (the dialog rendered on a tiny DOM, the click, the
progress bar, the restart and the wait for the app to come back), `packages/kybernos-cloud/test-footer-update.mjs` (the menu button), and `packages/kybernos-hub/test-engine-route.mjs` (the route). The cloud half is `packages/kybernos-cloud/computer-update.mjs`.

## Memory and lesson janitor (`janitor.mjs`)

One host-level scheduler (never one timer per chat) that, every five hours while DSH runs — and once after a
boot catch-up — calls the public cleaning seam of the account memories (`kybernos-cloud`) and of the local
lessons (`kybernos-memory`). It only looks at a store whose revision changed since the last successful
inspection; memory off skips the janitor entirely. Pass 1 (deterministic duplicates) and pass 2 (semantic,
through the store's existing Study-model tidy path) stay the stores' work: this bundle is the schedule, the
one inter-session lock, the bounds, the backup, the bounded report and the retry/circuit breaker around them.

**Scan-only by default.** A real cleaning run needs the user's explicit approval, through the environment
variable `KYBERNOS_JANITOR=apply` or `{"apply": true}` in the state file below. `KYBERNOS_JANITOR=off` stops
the scheduler from being mounted at all. Nothing is ever cleaned on boot without that approval.

Everything lives under `KYBERNOS_JANITOR_DIR`, default `<DSH home>/kybernos/janitor/`:

| file | what it holds |
| --- | --- |
| `state.json` | last success, last revisions, consecutive failures, circuit, the `apply` flag |
| `report.jsonl` | one line per run, bounded to the last 200 lines / 256 KiB |
| `notices.jsonl` | local notifications, change or failure only |
| `lock` | the inter-session lock (PID + time, reclaimed after one interval or a dead PID) |
| `backups/` | timestamped snapshot written before any change, pruned to the last 40 |

**Rollback.** In scan-only mode no store content is ever written: delete the janitor directory and the
schedule restarts from the same scan-only default. Once apply mode was approved, a backup is written before
every change (the store also keeps its own archive and Undo): put the backup content back through the store's
restore path, and delete the janitor directory to stop the schedule.

Tests: `node test-janitor.mjs` — fixture stores only, every path under a temporary directory, never `~/.dsh`.

## Tests

```bash
cd packages/kybernos-maintenance && node test-about.mjs
```

It runs the real `client.js` against a tiny React stand-in (no dependency) and checks the label, the
above-the-fold content, the disclosure and its memory, that nothing from the old page is lost, and that a
missing or broken brand component, throwing storage or a failed fetch never crash the page. With `react` and
`react-dom` on `NODE_PATH` it also renders the page with the real React. Also relevant:
`node scripts/test-layout.mjs` (repo-root files this bundle reads) and `node scripts/test-paquet.mjs`.
