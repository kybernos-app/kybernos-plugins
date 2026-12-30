# Continuous acceptance (recette continue)

The continuous recette tests Kybernos modules with real repository test scripts, records every verdict and proof in ALM, and never lets a model invent or replay a command from a record. One planner serves both the always-on loop and the on-demand proposals.

## Standing priorities

The lanes are ordered by the owner's priority and are not configurable per run:

1. **Client journey** — team spaces, members, attribution, the plan an admin or member sees.
2. **Usage billing** — consumption ledger, per-agent budgets, offer and payment routes, budget alerts, always simulated.
3. **Access security** — roles, shared links, session guard, fleet access.
4. **Base features** — Models & Providers, Memory, Skills, Cloud Computer, then the chat that traverses them.

Within a lane, the planner adds points for recent repository changes touching the pack, recently fixed ALM bugs covering its cases, open bugs, time since the last play, and a never-run pack. A pack is **due** when it never ran, has a fresh change or fixed bug, or is older than `--max-age-hours` (24 h by default).

## Packs

`scripts/recette/packs/*.json` are versioned plans. A pack names its lane, the product path prefixes it watches, and its deterministic cases. Every case is a script in this repository, run with Node in an isolated HOME, TMPDIR and DSH_HOME with a per-case timeout.

Current pilot packs (19 cases):

| Pack id | Cases | What it proves |
| --- | --- | --- |
| `parcours-client` | 6 | workspace members, team menu, request attribution, team launch, account state |
| `facturation-usage` | 6 | answer ledger, agent limits, payment/offer routes, budget alerts, fleet spending, automation budget |
| `securite-acces` | 7 | roles/profiles, business rules, shared dashboards, share race/service, fleet access, signed-session guard copies |

Each run attaches to an `alm_version` named after the commit and to one `test_plan`. Every result carries evidence: the script, commit, exit code, SHA-256 of the log, and the log path under `<kybernos-db>/recette/runs/<run>/<ref>.log`. A failed case opens one ALM bug per case (or reuses an existing one); the ALM bug rule links its scenario. A passing case verifies its `to_verify` bug.

## Commands

Run from the repository root:

```sh
# Rank packs and explain why (on-demand: show these to the owner; they choose)
node scripts/recette/run.mjs propose

# Play the chosen packs (repeatable)
node scripts/recette/run.mjs run --pack parcours-client --pack facturation-usage

# Let the planner pick the first due pack
node scripts/recette/run.mjs auto

# Always-on loop: detect, run, wait, repeat (one instance, lock-protected)
node scripts/recette/run.mjs loop --interval 30 --max-age-hours 24
```

Common options: `--json` for machine output, `--db <id>` to name an ALM base, `--sandbox` for a disposable base that never touches the owner's data, `--days` for the change window, `--cycles` to bound a loop.

`propose` never writes. `run` names packs explicitly. `auto` and `loop` follow the planner and the standing lanes; they do not ask for confirmation on every pack. A failure is recorded and the loop moves on; it never spins on one stubborn case.

## Idle-only scheduler (macOS, opt-in, instead of `loop`)

```sh
node scripts/recette/idle.mjs --check                     # one read-only diagnostic, no recipe
node scripts/recette/idle.mjs --interval 300 --from 22 --until 7
node ~/.dsh/tools/tests-broker.mjs run --name recette-idle --class medium --timeout 600 --cwd "$PWD" -- node scripts/test-recette-idle.mjs
```

Hours are local, start inclusive and end exclusive (default 0–24). The foreground scheduler checks every `--interval` seconds (300) after each attempt. It requires the caller's console session, `--idle` seconds without HID input or recent wake (minimum 600), no display/system sleep prevention assertion, normal memory pressure and no other active lease (including light jobs without Chrome). Defaults: `--load 1.3` per core, `--cpu 75` percent, `--memory 3072` MiB available, `--disk 15` decimal GB free (minimum 15). Unknown probes defer. The governor still enforces its own limits.

The scheduler holds `idle-lock.sqlite` in the profile's recette directory. It requests a unique `heavy --chrome --wait 0` lease and rechecks before calling `auto` under the existing loop lock. Watch stdout/stderr for timestamped decisions, group IDs and exits. Ctrl-C stops the scheduler. During a run an external one-second poll withdraws admission on activity, a conflicting lease, a monitoring gap or an unsafe measurement. The worker group gets TERM then KILL after 1.5 s. Completed results stay; pending cases become `blocked` with `idle-interrupted:` evidence, not product failures. The interrupted run does not refresh the pack's due date; retry waits at least the idle threshold.

Only the governor-validated leader signals its own group. It stays alive through escalation so its PID cannot be reassigned. The scheduler never signals a PID from a file or a foreign lease. The runner samples HID again inside each verdict transaction before commit, rolling back associated bug changes on activity or missing data.

Requires the local governor CLI, readable lease database, working macOS probes and permission to signal the worker. No LaunchAgent is installed or enabled. No checks run during sleep; reaction is on resume, not real-time. Presentation detection relies on power assertions. Pending requests are detected by `pgrep` for live `node agents-gov.mjs run` and `node tests-broker.mjs run` commands; other wrappers and unmanaged work may not be visible. Detached descendants that create their own session escape group signals. An abrupt scheduler kill or inaccessible ALM can prevent finalization; inspect the run before restarting.

## Live in the right pane

The DB bundle registers a **Test runs / Recette** tab in `sidebar.right.pane.tab`. It polls `GET /kybernos-db/recette` every 2 s (signed session, same guard as the other DB routes) and shows:

- loop state: running, sleeping until the next check, or inactive (stale heartbeat is never shown as running);
- latest recette runs, newest first, with pack title and commit;
- the current case while the disposable `alm-live.json` activity pulse is fresh;
- progress bar and counts: done, failed, blocked, left;
- status: Running, Green, Failed, Incomplete, Queued, Stopped.

A run is green only when every case passed, nothing is blocked or left, and no failure was recorded. A missing result is never a pass.

## Loop heartbeat and locking

`loop` keeps a SQLite write lock at `<kybernos-db>/recette/loop-lock.sqlite` so only one loop runs per base. It writes `<kybernos-db>/recette/loop.json` (mode 0600, atomic rename) with `state`, active pack, next check, last run and PID. A stale heartbeat older than three intervals is displayed as inactive.

The loop is started by the owner or by a service definition; the repository does not install a launch agent by itself. The node process must stay alive for the heartbeat to remain fresh.

## Autonomy boundaries

- Tests use synthetic identities and local fixtures; billing uses simulated webhooks and clocks. No real payment, production write, external message, purchase or live provider call.
- The runner executes only scripts named by repository packs. ALM records cannot supply a command, URL or model.
- The loop writes ALM plans, cases, runs, results, evidence and bugs, and local logs under the ALM data folder. It does not edit product code.
- Product fixes are a separate step: the existing correction teams/agents take the P1/P2 bugs with a worktree, and the independent verifier replays the case before the bug may move to verified. The pilot records bugs and proves the re-test lifecycle; it does not yet launch the correction crew automatically.

## Adding a case or a pack

1. Add a deterministic test script under `packages/` or `scripts/` (no network, no real account).
2. Add its case to a pack in `scripts/recette/packs/`, with `ref` starting `REC-`, a bilingual title, script path, severity and level.
3. Run `node scripts/test-recette-continue.mjs` (schema, ranking, red → green loop) and the pack itself with `--sandbox`.
4. Keep the case small and stable. A flaky script belongs in quarantine, never in a green pack.

## Tests

```sh
node scripts/test-recette-continue.mjs
node packages/kybernos-db/test-recette-status.mjs
node packages/kybernos-db/test-client.mjs
```

The first covers pack validation, ranking, a red → fix → green loop in a disposable ALM base, bug verification, hashed evidence and CLI refusals. The second covers the read-only status model, live current case, stale heartbeat and owner API. The client test covers the right-pane registration and tone rules.
