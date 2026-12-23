# Business Cloud — isolated acceptance exercises

## Native tool acceptance (not deployed)

Run `python3 -B pilot/accept_native.py "$ENGINE" "$SERVER_CHECKOUT"` from the plugin checkout on the test Mac. This runs unit checks, the Cloud host suite, profile separation and the native Docker exercise in sequence. Explicit `--incus-beta` adds one Beta exercise after all local checks pass and requires the dedicated environment below. Stages stop at the first failure. A private temporary progress file records only stage names and states. No scheduler, automatic VM retry, live profile installation or unattended restart is involved. After an interrupted Beta run, reconcile the test inventory before starting again.

For an **authorized temporary Beta trial** without manual IP entry, use:

```sh
python3 -B pilot/accept_native.py "$ENGINE" "$SERVER_CHECKOUT" --browser --incus-beta-alias
```

The explicit alias mode uses the pre-enrolled `Host kim-beta` in the only private `~/.ssh/kim-beta.*/config` on the test Mac. It checks ownership, permissions, the literal IPv4, local identity path and pinned trust file. It does not execute SSH configuration, enumerate candidate addresses, learn a new host key or use the global agent. Missing, ambiguous and mixed sources fail closed. Keep both `KIM_BETA_*` variables unset for alias mode. Explicit `--incus-beta` still requires both variables; neither mode is a fallback. No remote operation is enabled by default.

In both modes the wrapper verifies the expected host and clean Incus inventory over independent, strictly authenticated connections before and after the single native Beta stage, including on stage failure. It compares instance names and volume types/names without logging those details. A mismatch or uncertain cleanup requires reconciliation, never a sweep or automatic retry. This pilot shortcut is not a fleet scheduler. At scale, use KIM's registered host agents and placement policy, not SSH alias discovery or a dependency on an operator's laptop. No host ordering or paid scaling is enabled here.

Use the wrapper rather than launching the Cloud host test from a live DSH environment. It sets a disposable `DSH_HOME` for every stage and a disposable `HOME` for the Cloud host. Only the local Docker supervisors need the normal home to locate the Desktop socket. DSH children always get their own clean homes. Only the Beta stage receives the two Beta settings.

Append `--browser` to add a **local attachment regression** after the direct HTTP check. Requires Python Playwright and installed Chrome. Two separate Docker trials exercise a successful click and a click after signing out through the server test harness. An opaque HttpOnly cookie binds the isolated browser to one synthetic login and chat. The form cannot select an identity, chat or file. The trial verifies the downloaded bytes, deletes the temporary download and denies replay. Another chat, a member, a separate workspace owner and an invalid origin must not obtain the file. The attachment page is a loopback fixture, **not** a native chat integration, real model turn or interactive Business sign-in. The browser flag never adds a Beta guest.

`native_trial.py` takes the same paths and one of `--docker` or `--incus-beta`. A disposable web profile loads the same `business_projects_report` registration used by Cloud. It is absent unless the host supplies `businessReports`. A test-only plugin resolves two real DSH agents from the registry and calls the registered definition directly, not through MCP or a model. Only the bound agent can request preparation on the inherited private channel. The host sees a readiness flag, never the download reference, CSV or account credential. The gateway binds the login from the authenticated chat creation request. POST `/sessions/{session}/report` checks the same worker, login, membership and one-time grant before returning a no-store attachment. The trial uses synthetic Kybernos Auth sessions and drops the in-memory maps on shutdown. Do not mount the probe on a shared host. A production service must manage binding lifetimes and cancellations, authenticate the actual signed-in chat, and support the user-facing download gesture. No live model or production deployment is tested here.

## Signed-in chat through the shared API (offline transport test)

```sh
python3 -B pilot/accept_native.py "$ENGINE" "$SERVER_CHECKOUT" --browser --chat-transport
```

`--chat-transport` adds a separate login regression and two signed-in Chrome exercises, without enabling Beta or a paid provider. The fixture creates a dedicated owner, a team and a real member in disposable PostgreSQL. It ends the setup sessions. Chrome submits the fresh test login; the fixture automates the second factor against the real test server. No browser cookie injection. The browser only gets an opaque HttpOnly, SameSite=Strict handle. This single-turn pilot client is neither the operator's GUI nor a general DSH proxy.

The host runs an isolated DSH profile with Computer Use, automatic title inference and retries disabled. The browser submits the one permitted synthetic prompt; the trusted gateway creates a session and uses `session/prompt`. Only the report tool may be declared and dispatched. A per-chat grant opens exactly one loopback inference port for two requests within 90 seconds. The gateway rebuilds the request without local system context and supplies the signed-in owner's session and explicit `x-kybernos-workspace` to the disposable Kybernos `/v1/chat/completions` route. No credentials enter the report guest. Do not remove the workspace header: an ordinary user session would otherwise default to personal billing.

**This is not live inference.** The server harness has one zero-price test model, `deepseek-business-test`, and an in-memory scripted engine. It returns a labeled fixture stream containing a tool call and, after readiness, a confirmation. DSH performs actual tool dispatch; the simulated engine makes no independent decision. The tool prepares the report in the existing offline Docker exercise. The gateway checks the owner, worker, chat and one-use download. The tests distinguish browser-grant expiry from a real test-server sign-out. Neither is proof of upstream model access or full production isolation.

For live acceptance, first provision a dedicated test entitlement on a shared, authenticated Kybernos development route. Require explicit proof of an included DeepSeek tool-capable deployment (or approved Astra via OpenAI Codex), no fallback to another model or personal billing, and a per-turn budget. Use a separate live adapter with independent event and usage checks. Never repurpose the scripted route by removing its fixture assertion, use the operator's account, install per-guest weights, or send disposable local credentials to a remote server. Long-lived Cloud Computers already use a workspace-pinned platform token via `services/computer-image/render-profile.sh`; the offline report guest is intentionally a different, networkless execution environment.

### Optional one-cent DeepInfra price check (no inference)

`python3 -B pilot/deepinfra_preflight.py` reads only the public dev plan and the DeepInfra model card. It never authenticates, provisions or calls a model. Exit 2 means metadata did not validate or the scenario exceeded the cap; exit 3 means the estimate fits but live execution remains blocked. Never use a quote as permission to spend. The prices are cents per token; the 4,096 input tokens per call are a planning assumption, not a provider limit. The calculation uses four sequential calls (two independent browser exercises), 512 output tokens each, default tier, one sequence, no retries, discounts or fallback. Do not select `auto` service tier: DeepInfra treats it as priority.

For this specific exception, USD 0.01 is the maximum across the entire run, not per login or attempt. Use a single fresh, provider-enforced allowance across both exercises. [DeepInfra scoped tokens](https://docs.deepinfra.com/account/authentication#scoped-jwt) support a model list, expiry and USD limit. Require verified enforcement including any final in-flight charge, restrict to `deepseek-ai/DeepSeek-V4.1-Flash`, and keep the signing key out of Kybernos. Use only a dedicated dev workspace with its own single deployment and no other users of the allowance. Verify its actual BYOK status, provider and budget before proceeding. A workspace-provided model can show zero cost in Kybernos while the provider charges separately. Never issue another token on an uncertain outcome. Do not place a token in a log, command line, URL or chat.

## P0: shared business boundary (deployment on hold)

`python3 -B pilot/p0.py "$SERVER_CHECKOUT"` runs the restricted test, using the Mac test dependencies below and Node 26. It does not import the native proxy or start DSH. It combines the temporary server's session and membership checks with one private SQLite service for one workspace. No user-provided code, secrets or executors belong in this service. Its Node permission policy limits reads to the business module and test data and writes to the disposable data directory. Network, child process, worker, inspector, native addon and FFI permissions must be absent. Node permissions are defense in depth, not a sandbox for untrusted code.

| Source | Allowed in this trial | Everything else |
|---|---|---|
| Owner | List projects with linked client names, rename a client | Deny |
| Member | List projects with linked client names | Deny |
| Assistant adapter, no model | List only, subject to current membership | Deny, including owner writes |
| No membership, unrecognized role, failed authority or missing service | Nothing | Deny, never dispatch locally |

Only the trusted gateway may provide identity or source over the private pipe. The human API is a synthetic bearer-authenticated route: do not hand that bearer to an agent. The separate assistant adapter is tested directly, not wired to a live agent. Do not retry a write on loss of the response: the caller must reconcile it first. Audit metadata is in memory only. This does not disable SSH or change policy on any existing computer.

Do not expose a raw DSH proxy, command runner, user plugins, MCP servers, browser, automation worker or vault on the shared machine. Before any remote trial: isolate data and execution under distinct service identities; enforce the host SSH and network policy independently; scope grants to actor, workspace, approved action and expiry; test revocation during a real job, audit durability and recovery. KIM execution remains off until a disposable guest can run without shared volumes, host control sockets or ambient credentials, with default-deny egress, resource caps, cancellation and verified teardown. No local execution fallback. The exercises below are separate regression tests, not the Business entry point.

Run from this worktree on macOS, with Node at `/opt/homebrew/bin/node`, Python 3 + aiohttp, the unpacked DSH npm runtime (tested with 0.3.0-rc.3), and an adjacent server checkout with its test dependencies and embedded Postgres already installed. No real accounts or cloud resources. Do not run these helpers as services.

```sh
python3 -B pilot/profiles.py "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT"
```

Pass the absolute root containing the engine's node_modules, not a user profile. The parent starts the server fixture privately over pipes. Never run the auth helper directly or save its output. It signs up two fictional teammates and an owner in a separate workspace in a disposable local database and uses the server's test harness for membership and authentication. The profile exercise only exposes create/list over HTTP. Workspace and person are resolved server-side before each operation; the aliases are fixture-specific. Each downstream process has a clean home and its own loopback port and HTTP cookie jar. A restart in the same trial preserves the homes. The trial ends by removing one member, checking both operations are denied for that member, and checking the owner still has access. At exit all test homes are disposable.

The pilot also opens a read-only WebSocket for each account. It only lists sessions, checks membership again before sending data, and rechecks idle clients every 0.5 seconds in this test. Removal closes the member channel with code 1008; the owner channel remains usable. This is not a general DSH reverse proxy. There is no interactive login, no native DSH WebSocket or GUI proxy, no guarantee about an operation already in flight, no agent run or model call, and no production tenant isolation. The two processes run under one macOS UID with additional sandbox-exec policies. The file probes are limited to synthetic markers. Do not give the test users real tools or secrets. Production requires separate OS identities or equivalent isolation, a controlled network boundary, authorization for live connections and queued jobs, and a lifecycle for secrets and storage.

The earlier CRM proof is independent: `node pilot/test-data.mjs` then `python3 -B pilot/browser.py` (Playwright and Chrome required). It uses synthetic identities rather than this server fixture. The two exercises must not be interpreted as a complete cloud deployment.

## Native client and private resources

`python3 -B pilot/native.py "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT" --disposable-ui-only` runs a separate, temporary gateway with native HTTP and WebSocket forwarding in two isolated Chrome contexts. Sessions are pre-established by the real server test harness, with opaque cookies provisioned by Playwright, not by an interactive login. The gateway revalidates membership periodically for each socket, and the trial page checks its own access to clear the view after removal. These are polling checks, not instantaneous revocation. Test accounts have no model credentials: the native provider onboarding prompt is expected. No inference, shared-browser account switching, remote execution, or in-flight cancellation is tested. This proxy is only for local synthetic acceptance, never expose it as a service.

`node pilot/resources.mjs` separately exercises the native local vault store, skills, team packages and team lessons, with synthetic fixtures and ephemeral keys. These checks do not imply that these plugins have been provisioned in the browser exercise.

## Shared Linux host test

With `node:24-bookworm-slim` available locally, run `bash pilot/linux.sh "$DSH_RUNTIME_ROOT"`. The host stages a disposable copy of the trusted npm runtime (no user profiles), fetching missing Linux binary packages from npm and verifying their SHA-512 digests against the runtime lock. The container runs offline, with a read-only root and no exposed ports. Only the test supervisor starts as root. The two DSH children use distinct, non-root UIDs/GIDs, empty supplementary groups, private mode-0700 homes and no effective capabilities. A temporary executable filesystem is required for the native loader's per-user cache. This is a local acceptance constraint, not advice to make a shared production temp directory executable.

The test checks both directions of synthetic file access, DSH HTTP session separation and session history after restarting both children within the same container. It does not cover persistence across container recreation, Kybernos Auth on Linux, remote Fly infrastructure, or containment of untrusted agent code. The processes share a kernel and loopback network. Never run this script in a live API service.

## Disposable missions: synthetic acceptance only

The trial supervisor is separate from the shared service. It runs locally on the operator's machine, never on a user-accessible computer. The default broker has no executor. Only `projects.summary` and the owner-only `projects.report` are accepted, not commands or caller-defined code. The guest receives only three possible project status values, not titles, customer details, credentials, or workspace and user identifiers. Auth is the local Kybernos test harness. The supervisor checks the caller before handing over input, during the job, before releasing the result and again after cleanup. Polling is not instantaneous revocation. The supervisor checks the two counts and the entire canonical CSV against the authorized projection. Summary callers do not receive the file.

- `python3 -B pilot/missions.py "$SERVER_CHECKOUT" --offline-docker-trial` uses the pinned local Docker Desktop image, no network or binds, an unprivileged user, read-only root, 256 MiB and half a CPU. This is a protocol test, not a VM.
- `python3 -B pilot/missions.py "$SERVER_CHECKOUT" --incus-beta-trial` is a **remote write** for authorized preproduction operators only. Requires `KIM_BETA_IPV4` and `KIM_BETA_SSH_DIR` with the separately verified host trust file and dedicated SSH identity. It sends a one-shot supervisor over strict SSH to the named beta host. It does not install or update the KIM service, use its persistent Computer golden, or order anything. The supervisor creates one ephemeral Incus VM at a time from the pinned local Ubuntu image, without a profile, NIC, user disk or shared directory. Each VM gets 1 vCPU, 1 GiB memory and a 10 GiB system disk. Its fixed guest computation runs under a transient unprivileged systemd unit. No user has SSH access via this trial.

Expect four jobs in either mode above: normal, membership removed while output is pending, forced timeout, and normal again. The timeout covers startup. Each run checks the original instance inventory and absence of its own trial disk. An existing `kb-trial-` instance other than the explicitly paired warm guest blocks new runs. On a lost connection or missing cleanup confirmation, check the exact name and `user.kb_trial` marker against the job ID before any operator cleanup. Never use wildcard deletion. There is no crash-proof host reconciler yet. This does not certify arbitrary code execution, production authorization, concurrency across supervisors, signed image provenance or a persistent KIM integration.

### Two prewarmed guests (beta only)

`python3 -B pilot/test_warm.py -v` checks the single-slot race, expiry, cancellation, dead worker and failed cleanup locally. `python3 -B pilot/missions.py "$SERVER_CHECKOUT" --warm-beta-trial` is a remote write with the same operator requirements. It creates two guests together, using separate host-local abstract socket locks. No workload data goes to a waiting guest. After the guest checks and distinct boot IDs, the broker has 35 seconds to claim each slot. A claim permanently consumes it even on failure. Two authenticated synthetic users run concurrently; both results are held until the trial confirms that a third request is refused. No waiting queue, automatic refill or persistent warm pool is enabled.

On 2026-12-23 the two slots took 45.444 and 46.130 seconds to prepare. From request through result receipt: 164 and 157 ms; through confirmed removal and final membership check: 1.142 and 1.143 s. These are two observations on a fixed status counter, not a latency percentile, a model benchmark or a throughput guarantee. A drained pool cannot mask cold start time. Each idle pair reserves two virtual CPUs, 2 GiB of configured memory and up to 20 GiB of system disk capacity.

### Bounded manager and worker recovery (beta only)

Run `python3 -B pilot/test_pool.py -v` and `python3 -B pilot/test_recovery.py -v` locally. Two additional modes of the same mission script are remote writes and require the dedicated beta identity above:

- `--managed-beta-trial`: one in-memory manager per test workspace, with two execution slots, one waiting place, at most two outstanding requests per person and a 180-second request lease. The manager checks the fixed action and workspace at admission, then rechecks identity before provisioning, at dispatch and before delivery. FIFO batches provision only as many new guests as needed, up to two, after full cleanup of the prior batch. A failed cleanup blocks the next batch and withholds results. Three requests exercised 2 → 1 → 0 with three different boot identities. Revoking another queued member before draining skipped provisioning entirely. This conserves idle capacity; it does not keep a standing reserve or hide cold starts on a burst. In the first trial the replacement guest took 45.555 s to prepare.
- `--recovery-beta-trial`: deliberately exit the trial worker after creating a stopped disposable guest. A separate parent holds the slot lock and verifies the exact VM name, marker, type, ephemeral flag, lack of profiles and root-only device in the expected pool before removing it. It verifies the original inventory and absence of the disk. Unknown trial instances or leftover disks block provisioning; the trial never sweeps unrelated guests. Failure of the parent itself or host reboot still requires operator reconciliation.

The final run used the exact instance definition instead of a list including guest telemetry. Preparation took 27.971–31.316 s across five guests, including 28.604 s for the replacement. The separate warm pair delivered in 1.029 and 1.081 s after verified deletion. Do not extrapolate these small samples to sustained load.

These exercises are not a persistent scheduler. No new daemon, external API, automatic order or production change is installed. Quotas apply to one test manager, not a distributed fleet. Do not hand a user session to a guest or persist the in-memory queue; a production dispatcher needs short-lived scoped grants and durable, independently reconciled leases.

### Native tool bridge: private CSV trial

Run `python3 -B pilot/test_report.py -v` locally. The following commands use Node 26 and the installed runtime's MCP SDK and `createMcpToolDefinition`. The second is a remote write with the beta-only prerequisites above.

```sh
node pilot/report_client.mjs "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT" --docker "$(command -v python3)"
node pilot/report_client.mjs "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT" --incus-beta "$(command -v python3)"
```

By default the test client invokes the two tool definitions automatically. Append `--member` for an authenticated negative test. Append `--chat-demo` for an interactive relay: the calling agent reads the discovered tool schemas and supplies one JSON object per turn (`name`, `arguments`) or `stop`. Only this mode saves the final synthetic CSV in a new private directory below the operator's working directory. The one-time retrieval expires after 60 seconds, not the saved copy. Never use real data here.

The operator fixture binds one synthetic principal per stdio connection before tool discovery; **never mount it on a shared service or expose it to users**. No token, tenant, path, code or command is supplied as a tool argument. `projects_report` takes no arguments and consumes the only grant on that connection. A fixed JavaScript (Docker) or Python (Incus) program writes and reads private CSV files inside the disposable guest. The caller receives a reference only after validation, cleanup and another membership check. `projects_read_report` returns canonical CSV text once on the same connection, with the same user, workspace and role. A second connection cannot use that reference even for the same principal. This relay is not native tool registration in the live chat profile; production needs a trusted launch binding from the actual authenticated chat session and a separate protected download channel.
