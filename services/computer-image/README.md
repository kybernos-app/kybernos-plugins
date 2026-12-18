# The cloud computer image (`services/computer-image`)

A person's cloud computer is a Fly machine that runs this image. It is the hosted Kybernos image (DSH and the plugins, built from
`packages/kybernos-gate/docker`) plus a few small processes that tie the machine to the Kybernos platform: they take the turns addressed to
this computer, report what it runs, and keep its outbound traffic in check. DSH runs as the unprivileged `node` user, on the loopback.

The bigger picture (how a computer is made, woken, put to sleep, updated, and what the platform offers) is in
[`docs/dev/computers.md`](../../docs/dev/computers.md). Delegation from the desktop app is in
[`docs/dev/cloud-computer-run-on.md`](../../docs/dev/cloud-computer-run-on.md).

Status (2026-12-10): written from this repository's `dev` (e4686d5e).

## Files

Shipped in the image (copied to `/usr/local/lib/kybernos-computer/`, except the entrypoint):

| File | What |
|---|---|
| `Dockerfile` | the image: the base image (`BASE`), the plugins, the optional WhatsApp bridge stage, the files below. Build commands are in its header |
| `entrypoint.sh` | as root: owns the volume, applies `egress.sh`, runs `profile-action.sh`, seeds the profile, waits in `pool-hold.sh` if the machine is a pool slot, then runs `post-claim.sh` as `node` |
| `egress.sh` | the outbound policy (nftables), from `KYBERNOS_EGRESS_MODE` and `KYBERNOS_EGRESS_ALLOW` |
| `profile-action.sh` | what the platform asked of the profile with a change of version: set aside, put back, or start afresh (once per ask) |
| `render-profile.sh` | writes the model route into the DSH profile, from the environment; writes only when it changes (a write is a hot reload) |
| `pool-hold.sh` | a pool slot before its claim: DSH up and warm, no person's data, `claimer.mjs` waiting for an identity |
| `claimer.mjs` | a pool slot's claimer: says « ready », polls for a claim, writes the identity to the volume, tells DSH |
| `identity.mjs`, `computer-identity.mjs` | read and write the machine's identity on the volume (for a pool slot claimed after boot) |
| `post-claim.sh` | once the machine is someone's: model route, account link, gate ticket address, then starts `reporter.mjs`, `runner.mjs`, `whatsapp-own.mjs` and the gate image's own entrypoint |
| `link-account.mjs` | links the computer's DSH to its owner's Kybernos account (`kybernos-cloud.json` in the DSH home) |
| `boot-settings.mjs` | at each start, reads the variables its person gave the computer and the login and password they chose (`GET /v1/computer/variables`), prints them as `export` lines for DSH and the gate, and makes the gate's session key from the computer's token and the moment its doors last changed |
| `runner.mjs` | takes the jobs addressed to this computer and runs them in DSH (see « Job kinds ») |
| `reporter.mjs` | says the computer is up and busy, sends its automations and ended runs, applies the automation definitions the person published |
| `mission-files.mjs` | what files of a mission may travel (same file, byte for byte, as `packages/kybernos-cloud/mission-files.mjs`) |
| `team-pack.mjs` | packs and unpacks an AI Agent Team (same file, byte for byte, as `packages/kybernos-cloud/team-pack.mjs`) |
| `kyby-identity.mjs` | Kaby's identity text for a turn's prompt |
| `whatsapp-own.mjs` | starts and stops the person's own WhatsApp bridge, as the platform says (server ADR 0082) |
| `loopback-listen.mjs` | preloaded into the WhatsApp bridge so every server it opens listens on the loopback only |

Build-time and tools (not run on the machine):

| File | What |
|---|---|
| `Dockerfile.dockerignore` | what the build context leaves out |
| `patch-console.mjs` | patches `kybernos-plugin/client.js` in the image at build time |
| `fetch-whatsapp-bridge.sh`, `whatsapp-bridge.pin.json` | make the build context `whatsapp-bridge` from the server repository at the pinned commit. Without it the image has no bridge |
| `push-image.sh` | pushes the image to a Fly organisation's registry |

Tests (`*.test.mjs`, node test runner): `claimer`, `egress`, `profile-action`, `render-profile`, `reporter`, `reporter-apply`, `runner`,
`wake`, `whatsapp-own`.

Play scripts (run by hand against a built image or locally, with a stand-in platform and a stand-in model; not part of the test gate):
`play-ask.mjs` (an automation that asks first), `play-stop.mjs` (a stop during a model call), `play-mission-files.mjs` (a mission's files,
no Docker), `play-team.mjs` (an AI Agent Team mission), `play-team-automation.mjs` (an AI Agent Team's automation).

## Boot sequence

1. **`entrypoint.sh`, as root.** Makes `/data/dsh` and `/data/work`, gives the volume to `node` once (`/data/.owned`), sets `DSH_HOME`
   (`/data/dsh`), `KYBERNOS_WORKSPACE` (`/data/work`) and `DSH_PORT` (3081).
2. **Outbound policy.** `egress.sh`, before anything of the agent runs.
3. **Profile.** `profile-action.sh` (as root), then the profile is seeded from `/opt/dsh-seed` if `profiles/web` is missing (as `node`).
4. **Pool slot only** (no `KYBERNOS_COMPUTER_TOKEN`, but `KYBERNOS_POOL_TOKEN` and `KYBERNOS_POOL_SLOT`): `pool-hold.sh` as `node`. It renders
   the model route, starts DSH on the loopback without the pool token, and runs `claimer.mjs`: `POST /v1/pool/ready`, then
   `POST /v1/pool/claim` until it is claimed. The identity is written to the volume. Exit 3 means DSH did not take the token: DSH is stopped
   so it restarts with the identity.
5. **`post-claim.sh`, as `node`, without the pool token.** Reads the identity (`identity.mjs env`), renders the model route, links the
   account (`link-account.mjs`), sets the gate ticket address (`/v1/computer/tickets/redeem`). If DSH is already up, waits for the route by hot
   reload (`claimer.mjs route`), else lets it restart.
6. **Side processes.** `reporter.mjs`, `runner.mjs` and `whatsapp-own.mjs` start in the background.
7. **DSH and the gate.** `exec` of `packages/kybernos-gate/docker/entrypoint.sh`: DSH on the loopback, restarted if it stops, then the gate.

A restart, a cold start and a wake run steps 1 to 7 again; each step is idempotent.

## Job kinds the runner claims

`claimOnce` asks `POST /v1/runner/claim` for `CLAIMED_KINDS` (`agent_turn`, `journal_link`, `automation_run`, `webhook_run`), up to `KYBERNOS_RUNNER_PARALLEL` jobs at once
(default 3, at most 8), each with a lease of `KYBERNOS_RUNNER_LEASE_SECONDS` (120).

- **`agent_turn`**: a message for this computer (phone, Telegram, WhatsApp, an assistant through the platform's MCP door, or a mission
  from the desktop app). The runner reads the job's context, fetches the mission files, installs a team pack if the message carries one,
  runs the turn in DSH, posts steps, beats every 5 s (`{ cancel }` stops the turn in DSH), sends back the files of `out/`, and acknowledges.
  A turn has 10 minutes (`KYBERNOS_RUNNER_TURN_TIMEOUT_MS`).
- **`journal_link`**: a new link to the Journal page of a finished task. No model, no turn.
- **`automation_run`** (an outside assistant's `run_automation`) and **`webhook_run`** (the platform's webhook edge, `POST /v1/hooks/{hook_id}`), from 2026-12-10: `runAutomation` reads the context (the automation's reported id, the input as untrusted data), fires it through the plugin's `POST /kybernos/tasks/fire` (the `apply-token` door, the plugin's own rules: active, approved, the gate), waits for the session while it heartbeats, and acknowledges `done` with `{ outcome, reason?, result_line? }`. A refusal of the plugin is `outcome: error` with its code. The run is written in the task's history with `job: true`, and the reporter does not report it again.

The platform pins the computer's token to its own jobs: the server lets a computer claim `agent_turn`, `automation_run`, `webhook_run` and `journal_link`
only (`COMPUTER_KINDS` in the server's `runner/service.ts`).

## Platform routes it calls

All with the computer's own token (`KYBERNOS_COMPUTER_TOKEN`), except the pool routes (pool token).

| Process | Routes |
|---|---|
| `runner.mjs` | `POST /v1/runner/claim`; `POST /v1/runner/jobs/{id}/context`, `/events`, `/heartbeat`, `/ack`; `GET` and `DELETE /v1/computer/mission-files/{id}`; `POST /v1/computer/mission-files?job_id=…&name=…` |
| `reporter.mjs` | `POST /v1/computer/ready`, `POST /v1/computer/heartbeat`, `PUT /v1/computer/schedule`, `POST /v1/computer/runs`, `GET /v1/computer/tasks/pending`, `POST /v1/computer/tasks/{op_id}/ack`, `POST /v1/computer/mission-files?run_key=…&name=…` |
| `claimer.mjs` | `POST /v1/pool/ready`, `POST /v1/pool/claim` |
| `whatsapp-own.mjs` | `GET /v1/computer/whatsapp/own` |
| `post-claim.sh` (for the gate) | `/v1/computer/tickets/redeem` (set as `KYBERNOS_GATE_TICKET_URL`; called by the gate) |

## DSH routes it calls (loopback)

| Process | Routes |
|---|---|
| `runner.mjs` | `POST /kybernos-cloud/turn`, `/turn/continue`, `/turn/answer`, `/turn/stop`, `/turn/journal` (the computer's token and a same-origin call) |
| `reporter.mjs` | `POST /kybernos-cloud/turn/answer`; `GET /kybernos/automation-load`; `POST /kybernos/tasks/apply` (with its own `x-kybernos-apply-token`) |
| `claimer.mjs` | `/kybernos-cloud/computer/claimed`, `/kybernos-cloud/computer/route` |

## Environment it reads

| Variable | Read by | What |
|---|---|---|
| `KYBERNOS_API` | runner, reporter, claimer, link-account, whatsapp-own, scripts | the platform's address |
| `KYBERNOS_COMPUTER_TOKEN` | scripts, runner, reporter, link-account, whatsapp-own | the computer's restricted token |
| `KYBERNOS_COMPUTER_ID` | `computer-identity.mjs` | the computer's id (a pool slot gets id and token from the volume) |
| `KYBERNOS_COMPUTER_MODEL` | `render-profile.sh` | the model sessions start on (`auto` by default) |
| `KYBERNOS_POOL_TOKEN`, `KYBERNOS_POOL_SLOT` | entrypoint, claimer | a pool slot's token and id |
| `KYBERNOS_PUBLIC_HOST` | `pool-hold.sh` | the machine's host name (`--trusted-host`) |
| `KYBERNOS_EGRESS_MODE`, `KYBERNOS_EGRESS_ALLOW`, `KYBERNOS_EGRESS_GUARD`, `KYBERNOS_EGRESS_RULES_FILE`, `KYBERNOS_RESOLV_CONF` | `egress.sh` | the outbound policy |
| `KYBERNOS_PROFILE_ACTION` | `profile-action.sh` | what the platform asked of the profile |
| `KYBERNOS_DATA`, `DSH_HOME`, `KYBERNOS_WORKSPACE`, `DSH_PORT` | all | the volume (`/data`), the profile, the workspace, DSH's port (3081) |
| `KYBERNOS_IMAGE_VERSION` | reporter, claimer | the build name, sent once (set by the Dockerfile from `VERSION`) |
| `KYBERNOS_GATE_TICKET_URL` | `post-claim.sh`, the gate | the gate's ticket check |
| `KYBERNOS_GATE_PORT` | `egress.sh` | the gate's listening port (3080) |
| `KYBERNOS_RUNNER_PARALLEL`, `_LEASE_SECONDS`, `_TURN_TIMEOUT_MS`, `_BEAT_MS`, `_STOP_SETTLE_MS`, `_CLAIM_TIMEOUT_MS`, `_IDLE_MS`, `_STEP_EVERY_MS` | runner | tuning |
| `KYBERNOS_MISSIONS_DIR` | runner | where mission files go (`$HOME/missions` by default) |
| `KYBERNOS_REPORT_EVERY_MS`, `KYBERNOS_REPORT_BEAT_TIMEOUT_MS` | reporter | beat every 30 s, 6 s timeout |
| `KYBERNOS_WHATSAPP_BRIDGE`, `KYBERNOS_WHATSAPP_POLL_MS` | whatsapp-own | the bridge's folder, the poll (15 s) |

The play scripts also read test-only variables (`KEEP`, `SIZES`, `MODEL_DELAY_MS`, `CANCEL_AFTER_MS`…).

## Tests

```bash
cd services/computer-image && node --test *.test.mjs
```

- Locally, `node scripts/run-all-tests.mjs` runs them as one job (`services/computer-image/*.test.mjs`).
- In CI, `.github/workflows/ci.yml` runs `node --test *.test.mjs` in every `services/*/` folder that has test files (on a pull request and a
  push to `main`).
- `.github/workflows/computer-image.yml` runs no test: on every push to `dev` (and by hand) it builds the base and the computer image for
  `linux/amd64`, pushes them to the Fly registry and points the development server at the new image. It needs the secrets
  `FLY_REGISTRY_TOKEN` and `FLY_DEV_TOKEN` (and `SERVER_READ_TOKEN` for the WhatsApp bridge); without them it builds nothing and says so.
  `computer-image-release.yml` builds a release image.
