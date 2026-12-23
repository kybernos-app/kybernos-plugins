# DSH 0.4 migration — synthetic boot evidence (NO GO)

Snapshot: `06ea6565` on `chore/dsh-040-business-sidecar` (document committed separately). `dsh-compat.json` is unchanged.
No promotion, main server restart or Cloud pilot action. Incidental live profile writes cannot be ruled out.
One incidental invocation of `dsh web --help` used the default DSH_HOME before the synthetic setup was in place;
it loaded the live profile with the alpha runtime and exited. After that, every engine and acceptance run used a
fresh `env -i` with synthetic HOME/DSH_HOME/TMPDIR. These checks are boot evidence, not migration certification.

## What was exercised

1. **Host test suite.** Disposable clone of `06ea6565`, `env -i` with fresh `HOME`, `DSH_HOME` and `TMPDIR`,
   `node scripts/run-all-tests.mjs --jobs 4 --timeout 240 --no-cache`.
   Result: **1010 files, 1010 green, 0 red**, 39 skip categories (a skip is not a pass).
   An earlier run inside `sandbox-exec` with the network denied and fresh directories produced
   9 failures because Chrome could not create its socket directory; the same tests pass outside that
   sandbox with synthetic directories. That run also showed 132 listen refusals on the first attempt
   (loopback itself was blocked). None of those were product regressions; they are isolation limits.
2. **Alpha boot with 64 bundles total.** Copied the alpha engine (`0.4.0-alpha.1`) and 62 local
   bundles into a temporary directory, composed a synthetic `profiles/web` whose
   `dsh.profile.bundles` is `dsh-base`, `dsh-web-app` plus those bundles, linked engine packages into
   the synthetic `node_modules`, and started `dsh --profile web --no-open --port 0` inside
   `sandbox-exec` (network denied except loopback; `/Users` data reads denied; synthetic HOME).
   The process stayed up, logged **no "did not activate" entry**, and `GET /` (with the token cookie)
   returned 200 with the DSH/Kybernos shell. A real Chrome served from a fresh temporary profile
   loaded the shell with **no HTTP >= 400 responses**; onboarding can be dismissed and the home
   screen renders (`Ready when you are`, workspace picker, model picker, composer, tiles).
3. **Reference rc.3 boot.** Same synthetic profile and the same candidate packages, engine
   `0.3.0-rc.3`: started cleanly, no inactive entries, `GET /` 200, same onboarding/home rendering
   with no failed requests.
4. **Read routes on both.** `kybernos/load`, `kybernos/domains`, `kybernos/features`,
   `kybernos/onboarding`, `kybernos/runs-index`, `kybernos/workspaces-health`,
   `kybernos-auto/state`, `kybernos-sessions/state`, `kybernos-vault/status`,
   `kybernos-cloud/status`, `modeles-locaux/machine`, `kybernos-workers/state` all answered 200 on both
   engines. These probes did not compare every response field.
5. **Paired storage round trip at `f4405788`.** Booted rc.3 with a synthetic workspace and a paused
   2099 task targeting its directory, stopped the server and called `sauvegarderStockageMigration`.
   Booted alpha over the same stores and renamed the task through `schedule.remoteEdit` to force a write.
   Both units reached v3. The workspace kept its ID and directory through its environment; the paused
   task now targeted that workspace ID. With alpha stopped, `restaurerStockageMigration` restored both
   v2 files byte-for-byte and kept byte-identical v3 recovery copies. A final rc.3 boot read the original
   paused task. All three boots returned HTTP 200 and reported the same existing workspace directory.
   The v2 pair still matched after shutdown. An unrelated file was unchanged; no restore stages remained.

## Offline integration checks (December 23)

- At `59359b69` the CLI rehearsal passed 65/65 checks using deterministic engine and package
  manager substitutes with networking denied. It installed rc.1, upgraded to rc.3 and rolled
  back to rc.1. The pre-upgrade and restored manifest, lockfile and Cordis patch had identical
  hashes. Alpha install, upgrade and dry upgrade all refused before mutation. This proves gate
  enforcement and **in-range** rollback, not alpha installation or alpha rollback.
- At `609e1b2e` the uncached suite passed 1,010 files in 446 s. Two needed isolated retries
  (temporary calls and local text reading); 39 skip categories are not passes. An independent
  verifier rehearsal rejected a silent process, an immediate exit after advertising its URL and
  an activation error; it accepted a surviving process. All four children stopped.
- The native alpha headless CLI and a deterministic in-process model completed a parent/child
  exchange with two persisted sessions. Adding the core bundle exposed a broken `--json` stream:
  diagnostic lines preceded the first event. At `59359b69` the same check parsed every stdout
  line, observed `PARENT_DONE SUBAGENT_OK` and a title request on the primary model even with
  an unavailable shared auxiliary route. Targeted host-output and tool-profile tests passed.
- Chrome (1400×900, light) on the synthetic 64-bundle alpha profile: selecting a migrated
  workspace and sending a message showed the title, a completed native subagent and the final
  parent answer. No page error or HTTP error response was recorded on that run. The mock also
  saw a `kybernos-decision` request. First-run onboarding can interrupt this path in a fresh
  profile. This is a diagnostic trace, not a GUI campaign pass.
- An isolated test tool invoked the repository's `runTeam` and `createDshAdapter` on the real
  alpha host. One authorized `spawn` activation, caller delivery, one validated `TEAM_OK`,
  `PLAN_COMPLETE`, matching module hashes and distinct parent/child logs. No paid inference.
- The browser relay rehearsal passed 18 checks, including endpoint rotation. A direct Playwright
  MCP client listed tabs and evaluated a deterministic expression before and after restart.
  It did not exercise DSH's per-session tool registration.

## Candidate safeguards and reruns (December 23)

- The clean clone at `a1a2e373` passed the repository guard, lifecycle and package gates,
  then 1,012 test files with zero red in 347 seconds. There were 39 categories of skips.
  Subsequent plugin-range and permission changes were tested separately.
- A dependency replacement fixture reproduced both upgrade and automatic recovery checking
  a stale copy. The installer now checks the refreshed copy. A manual rollback that printed
  success after a failing compatibility check now reports failure. Lifecycle: 160 assertions;
  storage/CLI: 60 assertions; archive: 62 checks. The injected failure used a synthetic CLI.
- With a synthetic `defaultMax` set to rc.3, the installer ignored all three newer registry tags,
  including the tested opt-in alpha. Explicit intermediate versions were refused. Maintenance
  did not suggest the alpha. A plugin cannot declare a continuous range crossing that gap.
  This does not change the actual shipping contract.
- A read-only probe of the running web permission service found full access set to `never`:
  the base bundle supplies a preset table rather than relying on the package default. A partial
  table failed validation. The core bundle now supplies all three sandbox/approval pairs. Both
  unmodified engines exposed `ask` on all three presets. This is not a test of interactive
  prompt delivery or of later user overrides. No new engine patch is needed.
- A real Vault plugin in a synthetic lifecycle host started a dedicated Chrome, disposed its
  relay, then resumed with a new endpoint in a fresh process. On **each** relay an isolated
  native alpha session loaded the pinned browser provider and evaluated a constant in the
  blank tab. The completed tool result (2216) was also in session storage. All 18 checks passed,
  including a failed Chrome restart disabling the stale row. The harness relayed the endpoint
  to the headless profile; it does not prove web hot reload or child-agent isolation.

## Limits — still required before migration

- The storage test switched synthetic bundle links between engines, not the installer or its CLI rollback.
  It does not cover dependency installation, custom storage, or a full profile upgrade.
- The 102-case GUI campaign with its 41 screenshots, read at sidebar/mobile and dark/light, and an
  independent replay.
- Browser Use in the same web host after hot reload, with scoped tool availability and ownership checks.
- Production wiring of the independent orchestrator, including stop, recovery and answer delivery.
  The test tool is not the production execution path.
- Cloud Business multi-machine execution, billing attribution and shared storage. No Cloud
  infrastructure was created or changed.
- Auxiliary models (titles, reports, translation) are now pinned to the conversation's route (`model: primary`)
  by the core bundle patch on 0.4, confirmed by `--dump-config` on the synthetic alpha profile; rc.3 boots
  unchanged with those rows absent. The pi-ai catalog changes still need a decision before promoting.
