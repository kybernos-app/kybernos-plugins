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

## Limits — still required before any compatibility bump or promotion

- The storage test switched synthetic bundle links between engines, not the installer or its CLI rollback.
  It does not cover dependency installation, custom storage, or a full profile upgrade.
- The 102-case GUI campaign with its 41 screenshots, read at sidebar/mobile and dark/light, and an
  independent replay.
- A real chat turn, subagent dispatch and Browser Use round trip: the synthetic profile has no
  credentials and made no model call. Browser Use restart was covered only by host/scheduler tests.
- Native host wiring of the independent orchestrator (`orchestrator/`): only unit/synthetic adapter
  tests exist. It is not the default execution path.
- Cloud Business multi-machine execution, billing attribution and shared storage. No Cloud
  infrastructure was created or changed.
- Auxiliary models (titles, reports, translation) are now pinned to the conversation's route (`model: primary`)
  by the core bundle patch on 0.4, confirmed by `--dump-config` on the synthetic alpha profile; rc.3 boots
  unchanged with those rows absent. The pi-ai catalog changes still need a decision before promoting.
