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

`--chat-transport` adds a separate login regression and two pairs of signed-in Chrome exercises, without enabling Beta or a paid provider. The fixture creates a dedicated owner, a team and a real member in disposable PostgreSQL. It ends the setup sessions. Chrome submits the fresh test login; the fixture automates the second factor against the real test server. No browser cookie injection. The browser only gets an opaque HttpOnly, SameSite=Strict handle. This single-turn pilot client is neither the operator's GUI nor a general DSH proxy.

The host runs an isolated DSH profile with Computer Use, automatic title inference and retries disabled. The browser submits the one permitted synthetic prompt; the trusted gateway creates a session and uses `session/prompt`. Only the report tool may be declared and dispatched. A per-chat grant opens exactly one loopback port for two requests within 90 seconds. The gateway rebuilds the request without local system context. The signed-in owner authorizes the action. The fixture checks the login and `x-kybernos-workspace`, then calls the real Kybernos `/v1/chat/completions` route as that owner's registered test computer. No machine or provider credentials enter the browser, DSH or the offline Docker report guest.

**This is not live inference.** The server harness registers a fake computer in disposable PostgreSQL, not a remote microVM. Its platform alias `business-cloud-test` has two scripted deployments and synthetic, nonzero prices. The first returns 503; Kybernos routes to the backup. The two successful requests must produce exactly two charges in the test ledger with the right owner, team, computer, device, model, provider and token costs. No team key or vendor-specific endpoint is needed. The fixture header remains mandatory. The simulated model emits a tool call and a confirmation, not an independent decision. DSH dispatches the actual tool. The gateway checks the owner, worker, chat and one-use download, including browser expiry and a real test-server logout.

Long-lived Cloud Computers use a workspace-pinned platform token via `services/computer-image/render-profile.sh`. A computer spends against its **owner**, not whoever is looking at the screen. Do not share one owner's token between members. The server rejects a different workspace even when the owner belongs to it. An ordinary device is account-wide and must never stand in for the computer. The operator's machine hosts these tests only; it is not a fleet dependency.

### Second offline pair: Cloud JSON contract

`chat-contract` runs two independent disposable servers in sequence (download, then revocation). Unlike the streaming regression, it reads the workspace catalog, budgets and detailed ledger through HTTP. `dev_chat.py` pins the account, non-personal team, role, platform model UUID and alias, rates, accepted provider set and finite member/pool rules. It reconciles the complete usage since team creation, including decimal USD cost and tokens before and after each request. Catalog drift, wrong attribution or an ambiguous call stops the campaign; the client never retries. Only the server may fail over within the pool. `live_completion.py` converts a validated answer to SSE, strips reasoning, and never creates an action from text. The follow-up must echo the actual call ID and readiness result. The DSH end event and visible confirmation must match the validated text.

There is **no live launcher**. The host adapter separates the inspection device (owner MFA, `/v1/workspaces/:id/llm/models`, detailed usage) from the owner's computer (one visible team, `/v1/models`, model POST). The computer is not allowed to read the workspace catalog or detailed ledger. Before enabling dev, a trusted supervisor must supply two fresh matching inspections, the separate machine identity, an approved tool-capable platform alias, a matching authenticated report session and a durable external reservation. Never forward disposable local credentials, give a guest the inspection identity, or replace the reservation with an unconditional success.

### Read-only development inspection

`dev_inspection.inspect_device` takes an in-memory device bearer and an independently verified `Binding` (account, team and current device session UUIDs, **not** the pairing code, and the platform alias). There is no CLI, login lookup or automatic enrollment. The supervisor must call it off the event loop. It reads only fixed paths on the dev HTTPS host. It checks active MFA, a device less than ten minutes old, team membership before and after the read, finite member and pool budgets, a complete catalog and empty detailed usage since team creation. Workspaces older than 399 days cannot be checked in one request and are refused. Each connection is closed, with no redirects, ambient proxies, cookies or application retries.

An observation is not permission to spend. Compare it to a fresh inspection within 30 seconds; never persist either object. Independently confirm the provider allowance before enabling inference. Once the authorized host revokes its newly paired device, `confirm_revoked` tests that the same bearer now gets HTTP 401 on `/v1/me`. It does not revoke a device or accept a logout response as proof. `test_dev_inspection.py` uses synthetic responses only.

`--chat-transport` also runs `device-contract`. To exercise only that stage run `python3 -B pilot/device_contract.py /absolute/path/to/kybernos-server`. The test substitutes a private Unix socket for HTTPS. It verifies TOTP, a unique device, one-time pairing, actual server catalog and ledger writes, and revocation without ending the browser session. The owner hits an individual limit while another member can still use their own computer. After that call the shared pool blocks both members. Separately, a machine with no remaining monthly model budget is refused even when both windows are open. Removing the member revokes the machine token. No upstream network or remote provisioning is involved.

For remote administration, use the development account console with an interactive session, not a single-request password injection. Do not copy the disposable server's global billing settings or test key. A distinct test account with MFA must own or administer only the designated team. The operator's administrator identity must not be paired as that device. A fresh password may qualify as recent authentication on the server; the inspection still requires MFA. Never reuse a pairing label: a new claim can revoke an earlier device with the same client and label.

### Two private computers: rehearsal and dev handoff

`--chat-transport` includes `fleet-contract`. To run it alone use `node pilot/auth/start.mjs "$SERVER_CHECKOUT" --fleet-contract` with an absolute checkout path. This mode starts no HTTP listener. Two non-admin users complete password signup, email verification via the server's in-memory mailer, and fresh MFA sign-in without operator input. The test uses a synthetic two-seat entitlement on an embedded database and the in-memory computer provider. It previews both assignments, checks that the preview made nothing, then creates the pair through the test server's batch API. The server issues the device credentials. Both owners must get their own opening ticket, neither the other's. The simulated model waits for both requests before replying. Different token counts must reach the right ledger rows. Removing the member must not sign the owner out. The fixture checks that the two machines and active device credentials are gone before dropping its database. No remote email delivery, real VM boots or provider billing are tested.

For `Kybernos Business Beta` on **dev only**, use the existing `/account` console. Do not replay the fixture's billing or policy writes.

1. Use two dedicated accounts, verify their addresses if required, and enable two-step verification on both. Sign in freshly as the intended team owner. Creating a workspace assigns ownership to the caller, so do not create it from a platform administrator or a personal session.
2. Select the existing team or create it once from the team selector. Stop on any purchase prompt. Add only the second account as `member` by its verified user ID in the browser, without sending invitations. Check the two roles. Team creation alone does not grant model usage.
3. Check the existing computer policy, provider availability, free places and model budgets. If eligible, choose private computers for both members and **See the price** only. The batch preview omits `confirm`; require `made: false`, two distinct expected members and null machine IDs. Stop on existing assignments, refusal or uncertainty. Do not change plans, enable services, order computers or send emails.
4. A sleep-mode quote estimates a month at 50 awake hours; it is not an enforceable spending ceiling. Keep deployment and inference disabled until the compute placement, actual provider pool, trusted supervisor and cumulative spend controls are independently verified and authorized. Never transfer an account session or second factor through chat.

### Spending boundary

The operator's limit is **EUR 4 total** across the entire acceptance campaign, not per login, machine, failover or restart. No live call without verified enforcement including in-flight charges, failover, fees and conversion. Exposed model prices are not supplier invoices. Some quota windows admit the last call that crosses the limit. The four-call client guard and the post-response token checks are not a spending guarantee. Never top up, buy seats, run a personal model probe or put a token in a log, command line, URL or chat. Seats, shared model consumption and compute time are separate plan dimensions; the test prices do not define a commercial plan.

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

## One persistent Business guest, three private runtimes (not deployed)

This is **not** the two-user experiment below or the disposable mission pool. Keep one persistent guest on the explicitly pinned dev host. Neither a passing local test nor the presence of a host in inventory authorizes creation, ordering, resizing or changes on that host.

* The pilot needs an explicit entitlement for one shared computer, not one computer per seat. The tested plan fixture has `shared_computer: { shape: "p2x8g", disk_gb: 10 }` and no per-seat computer. This is a test disk size, not a storage forecast. A standard paid cap of 4 GiB is insufficient. Never raise a plan cap, buy an extra or enable autoscaling to make this work.
* The pinned server path requires at least 8192 MiB nominal memory. At startup the guest separately checks `MemAvailable` for at least 6400 MiB: three 1536 MiB Kaby runtimes, three 256 MiB shell containers and 1024 MiB headroom. The example has two vCPUs; the individual CPU limits are ceilings, **not** a performance guarantee. Measure concurrent load before accepting that shape.
* The existing single-user image service is not the team supervisor. Do not start it alongside the team runtimes. `member_supervisor.linux_team` requires pre-seeded, disjoint private profiles and work directories on the two verified volumes, a local image digest, an authorized three-member roster, distinct session bindings supplied by an approved integration, a trusted Gate factory and a private relay directory. The loopback Gate is a fixture, not a deployed service. Never copy an operator profile or give member containers the machine token or Docker socket.
* Before accepting the guest, verify actual mounts and namespace changes, three independent browser histories and SSH sessions before and after a restart, selective retirement without SSH traffic, and removal of detached shell descendants. Check inventory for unacknowledged creates. On failure, stop admission and preserve the persistent volumes; do not retry on a different host. Enrollment, durable revocation, provider accounting and recovery still require independent evidence.

Only the designated dev workspace is reserved for named, team-wide creation. The pin must be in effect before any private machine exists. It does not migrate or retire machines already attached to a provider. The reservation does not apply to ordinary unpinned plans.

`member_seed.seed(members)` is a separate, one-time root operation for an authorized, offline guest, **never** a boot hook. The operator must ensure exclusive access, no member containers, no single-user service and no applications disk writer. Both volumes must be empty (even `lost+found` or `.applications.img` causes refusal). Never clear an existing volume to satisfy the check. It creates private directories only, not sessions, configuration or credentials. After interruption preserve both volumes for inspection; do not retry assignment. On restart use `prepared` with the original UUID/UID mapping, not `seed`.

**Do not use the stock golden image for this path.** Its installer enables both `kybernos-computer.service` and `kybernos-apps.service`; the Incus driver explicitly starts the former and also targets it during rotation and restart. A separate Business image and matching host lifecycle are required before routing traffic. Masking the stock services alone would break that driver. Do not mask them on an existing computer.

Both seeding and `linux_team` hold the same guest-local advisory lock through completion, including cleanup. Admission requires both stock services masked, inactive and dead, and the system Docker inventory empty, even of stopped containers. Check failures stop admission without removing anything. Preserve orphaned containers for operator review. The lock is not a fleet lease and does not prevent independent root actions. These checks do not install a boot service, configure egress or establish session bindings.

Offline checks from the plugin checkout (synthetic identities, local sockets, no Docker daemon):

```sh
python3 -B -m unittest discover -s pilot -p 'test_member*.py'
node --test packages/kybernos-gate/test/*.test.mjs pilot/member_store.test.mjs
```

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

`--team-beta-trial` is a remote write with the same operator and inventory requirements as the managed trial. It submits one summary per distinct synthetic workspace principal (one owner and two members), rejects an outsider and a fourth request, and checks three delivered job IDs, three actors and three boots. It also checks revocation before provisioning. Authentication and dispatch remain local; only the disposable guests run on Beta. This does not test a persistent team VM, interactive SSH or private home directories.

These exercises are not a persistent scheduler. No new daemon, external API, automatic order or production change is installed. Quotas apply to one test manager, not a distributed fleet. Do not hand a user session to a guest or persist the in-memory queue; a production dispatcher needs short-lived scoped grants and durable, independently reconciled leases.

### Native tool bridge: private CSV trial

Run `python3 -B pilot/test_report.py -v` locally. The following commands use Node 26 and the installed runtime's MCP SDK and `createMcpToolDefinition`. The second is a remote write with the beta-only prerequisites above.

```sh
node pilot/report_client.mjs "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT" --docker "$(command -v python3)"
node pilot/report_client.mjs "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT" --incus-beta "$(command -v python3)"
```

By default the test client invokes the two tool definitions automatically. Append `--member` for an authenticated negative test. Append `--chat-demo` for an interactive relay: the calling agent reads the discovered tool schemas and supplies one JSON object per turn (`name`, `arguments`) or `stop`. Only this mode saves the final synthetic CSV in a new private directory below the operator's working directory. The one-time retrieval expires after 60 seconds, not the saved copy. Never use real data here.

The operator fixture binds one synthetic principal per stdio connection before tool discovery; **never mount it on a shared service or expose it to users**. No token, tenant, path, code or command is supplied as a tool argument. `projects_report` takes no arguments and consumes the only grant on that connection. A fixed JavaScript (Docker) or Python (Incus) program writes and reads private CSV files inside the disposable guest. The caller receives a reference only after validation, cleanup and another membership check. `projects_read_report` returns canonical CSV text once on the same connection, with the same user, workspace and role. A second connection cannot use that reference even for the same principal. This relay is not native tool registration in the live chat profile; production needs a trusted launch binding from the actual authenticated chat session and a separate protected download channel.
