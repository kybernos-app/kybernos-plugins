# Business Cloud — isolated acceptance exercises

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

Pass the absolute root containing the engine's node_modules, not a user profile. The parent starts the server fixture privately over pipes. Never run the auth helper directly or save its output. It signs up two fictional identities in a disposable local database and uses the server's test harness for membership and authentication. The single HTTP endpoint only exposes create/list. Workspace and person are resolved server-side before each operation; the two aliases are fixture-specific. Each downstream process has a clean home and its own loopback port and HTTP cookie jar. A restart in the same trial preserves the homes. The trial ends by removing one member, checking both operations are denied for that member, and checking the owner still has access. At exit all test homes are disposable.

The pilot also opens a read-only WebSocket for each account. It only lists sessions, checks membership again before sending data, and rechecks idle clients every 0.5 seconds in this test. Removal closes the member channel with code 1008; the owner channel remains usable. This is not a general DSH reverse proxy. There is no interactive login, no native DSH WebSocket or GUI proxy, no guarantee about an operation already in flight, no agent run or model call, and no production tenant isolation. The two processes run under one macOS UID with additional sandbox-exec policies. The file probes are limited to synthetic markers. Do not give the test users real tools or secrets. Production requires separate OS identities or equivalent isolation, a controlled network boundary, authorization for live connections and queued jobs, and a lifecycle for secrets and storage.

The earlier CRM proof is independent: `node pilot/test-data.mjs` then `python3 -B pilot/browser.py` (Playwright and Chrome required). It uses synthetic identities rather than this server fixture. The two exercises must not be interpreted as a complete cloud deployment.

## Native client and private resources

`python3 -B pilot/native.py "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT" --disposable-ui-only` runs a separate, temporary gateway with native HTTP and WebSocket forwarding in two isolated Chrome contexts. Sessions are pre-established by the real server test harness, with opaque cookies provisioned by Playwright, not by an interactive login. The gateway revalidates membership periodically for each socket, and the trial page checks its own access to clear the view after removal. These are polling checks, not instantaneous revocation. Test accounts have no model credentials: the native provider onboarding prompt is expected. No inference, shared-browser account switching, remote execution, or in-flight cancellation is tested. This proxy is only for local synthetic acceptance, never expose it as a service.

`node pilot/resources.mjs` separately exercises the native local vault store, skills, team packages and team lessons, with synthetic fixtures and ephemeral keys. These checks do not imply that these plugins have been provisioned in the browser exercise.

## Shared Linux host test

With `node:24-bookworm-slim` available locally, run `bash pilot/linux.sh "$DSH_RUNTIME_ROOT"`. The host stages a disposable copy of the trusted npm runtime (no user profiles), fetching missing Linux binary packages from npm and verifying their SHA-512 digests against the runtime lock. The container runs offline, with a read-only root and no exposed ports. Only the test supervisor starts as root. The two DSH children use distinct, non-root UIDs/GIDs, empty supplementary groups, private mode-0700 homes and no effective capabilities. A temporary executable filesystem is required for the native loader's per-user cache. This is a local acceptance constraint, not advice to make a shared production temp directory executable.

The test checks both directions of synthetic file access, DSH HTTP session separation and session history after restarting both children within the same container. It does not cover persistence across container recreation, Kybernos Auth on Linux, remote Fly infrastructure, or containment of untrusted agent code. The processes share a kernel and loopback network. Never run this script in a live API service.
