# Business Cloud — isolated acceptance exercises

Run from this worktree on macOS, with Node at `/opt/homebrew/bin/node`, Python 3 + aiohttp, the unpacked DSH npm runtime (tested with 0.3.0-rc.3), and an adjacent server checkout with its test dependencies and embedded Postgres already installed. No real accounts or cloud resources. Do not run these helpers as services.

```sh
python3 -B pilot/profiles.py "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT"
```

Pass the absolute root containing the engine's node_modules, not a user profile. The parent starts the server fixture privately over pipes. Never run the auth helper directly or save its output. It signs up two fictional identities in a disposable local database and uses the server's test harness for membership and authentication. The single HTTP endpoint only exposes create/list. Workspace and person are resolved server-side before each operation; the two aliases are fixture-specific. Each downstream process has a clean home and its own loopback port and HTTP cookie jar. A restart in the same trial preserves the homes. The trial ends by removing one member, checking both operations are denied for that member, and checking the owner still has access. At exit all test homes are disposable.

The pilot also opens a read-only WebSocket for each account. It only lists sessions, checks membership again before sending data, and rechecks idle clients every 0.5 seconds in this test. Removal closes the member channel with code 1008; the owner channel remains usable. This is not a general DSH reverse proxy. There is no interactive login, no native DSH WebSocket or GUI proxy, no guarantee about an operation already in flight, no agent run or model call, and no production tenant isolation. The two processes run under one macOS UID with additional sandbox-exec policies. The file probes are limited to synthetic markers. Do not give the test users real tools or secrets. Production requires separate OS identities or equivalent isolation, a controlled network boundary, authorization for live connections and queued jobs, and a lifecycle for secrets and storage.

The earlier CRM proof is independent: `node pilot/test-data.mjs` then `python3 -B pilot/browser.py` (Playwright and Chrome required). It uses synthetic identities rather than this server fixture. The two exercises must not be interpreted as a complete cloud deployment.

## Native client and private resources

`python3 -B pilot/native.py "$DSH_RUNTIME_ROOT" "$SERVER_CHECKOUT"` runs a separate, temporary gateway with native HTTP and WebSocket forwarding in two isolated Chrome contexts. Sessions are pre-established by the real server test harness, with opaque cookies provisioned by Playwright, not by an interactive login. The gateway revalidates membership periodically for each socket, and the trial page checks its own access to clear the view after removal. These are polling checks, not instantaneous revocation. Test accounts have no model credentials: the native provider onboarding prompt is expected. No inference, shared-browser account switching, remote execution, or in-flight cancellation is tested. This proxy is only for local synthetic acceptance, never expose it as a service.

`node pilot/resources.mjs` separately exercises the native local vault store, skills, team packages and team lessons, with synthetic fixtures and ephemeral keys. These checks do not imply that these plugins have been provisioned in the browser exercise.
