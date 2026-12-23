# Cloud Business pilot — unattended validation handoff

Target only the `feat/cloud-business-pilot` worktree (`.worktrees/cloud-business-pilot` from the plugin repository). The server checkout is its sibling repository, `../../../kybernos-server` from the worktree. Read `pilot/README.md` first. Do not mount test plugins on an existing user profile. This is a preproduction pilot, not a production release.

## Exit criteria

1. Reproduce the local unit, Cloud host, profile isolation, and native Docker checks. Run the existing Beta acceptance only with the dedicated approved Beta settings, one VM campaign at a time. Confirm cleanup independently. Never infer authorization from a missing variable.
2. Verify a real chat turn with an approved model (Astra via OpenAI Codex or DeepSeek), a dedicated signed-in Business test account, and the native registered report tool. No scripted tool selection, direct `execute()` call, or terminal relay counts as a model turn. Keep the fixture-only path for regression. Never copy a personal profile or extract a credential to supply the test.
3. Prove a signed-in owner can obtain the correct private CSV from that chat. Check access from another chat, member, workspace, expired or revoked login and after one download. Never put the CSV, bearer, paths or private references in model output. Verify the actual rendered download interaction before claiming UI completion.
4. Record what was actually tested, outstanding blockers, changed files and the next smallest action below. A green acceptance script alone does not close steps 2–3. Stop on success, missing authorization or unavailable prerequisites rather than repeating an unchanged run.

## Boundaries

No production, Fly changes, permanent deployment, stable promotion, merge, push, paid infrastructure, profile changes, engine patches, shared shell, arbitrary guest code or broad cleanup. Only the tagged disposable Beta guests created for the trial may be removed by the existing guarded teardown. Do not log secrets or include personal paths in commits. Use only synthetic business data. Keep test accounts isolated. Report a precise blocker if a necessary service cannot be provided safely.

## Evidence and next action

- Baseline `2e34b90e`: two native DSH agents, direct definition invocation, synthetic Kybernos Auth sessions, one-time authenticated HTTP download. The probe is not a real LLM turn or user-facing download.
- Next: establish an authorized model route and dedicated Business login in an isolated test environment; check that a normal agent turn can see the tool and that only the session-bound service can prepare the report. Do not use the global account as the chat identity.

### 2026-12-23 — acceptance ledger (business-acceptance)

- A1: First pass on `6934196f`: 27 unit tests, Cloud host, profile isolation, native Docker passed. Independent Docker label inventory: zero. Do not rely on that pass for Cloud host isolation: the wrapper inherited the default `DSH_HOME`. The door task index mtime fell in the test window; attribution or content changes cannot be established from metadata. No manual index edits. Isolate the stage environment and rerun.
- A2: Initially blocked before inventory: neither `KIM_BETA_IPV4` nor `KIM_BETA_SSH_DIR` supplied in the process or launch environment. Resolved by the dedicated alias follow-up below.
- A3: Blocked. Independent review confirmed the isolated web child has no provider settings or outbound network. Synthetic server sign-ups are not a signed-in Business chat. No approved isolated provider bridge or dedicated login supplied; the operator profile and scripted turns are excluded.
- A4: Local attachment fixture added. Initial Chrome form submission failed: isolated reproduction confirmed `Origin: null` with `no-referrer`. After switching to `same-origin`, the browser click and signed-out refusal passed with strict POST origin checks. Live acceptance remains open.
- Second pass: 30 unit tests plus Cloud host, profiles and Docker with Chrome passed. Separate direct HTTP trial passed. No remaining labelled containers or stage directories; operator index predates this pass. Two warnings showed the Cloud test double did not implement system prompt sections. Add assertions for the team memory guard and rerun the combined gate.
- A5: Reviewed and reran `python3 -B pilot/accept_native.py "$ENGINE" "$SERVER_CHECKOUT" --browser` on macOS, Node 26.13.1, Python 3.9.6, DSH 0.3.0-rc.3. Final local result: 5/5 stages passed (30 unit tests, Cloud host without section warnings, profile isolation, direct native Docker, browser attachment). Checked the private progress record, zero labelled Docker containers, zero leftover stage/auth directories and unchanged operator index timestamp during the reruns. No VM, production operation, deployment, merge or push.
- Observed in the fixture: canonical one-time CSV from Chrome, no unauthenticated, wrong-chat, member, other-workspace owner, foreign/null-origin or replay access. A separate fresh run signed out through Kybernos Auth before clicking: HTTP 403 while the report was still unconsumed and unexpired, with session list/create also denied. Grant expiry and simultaneous clicks were unit-tested. Visually inspected the local attachment in Chrome at 1280 px light and 320 px dark. This is not evidence of the actual chat UI.
- Changed files: `pilot/accept_native.py`, `pilot/test_accept_native.py` (isolated stage environments and browser flag); `packages/kybernos-cloud/test-cloud-host.mjs` (test-only system sections and team guard assertions); `pilot/auth/start.mjs`, `pilot/profiles.py`, `pilot/native_trial.py`, `pilot/report_browser.py` (synthetic identities, sign-out and private attachment regression); `pilot/report_gateway.py`, `pilot/report_tool.py`, `pilot/test_report_gateway.py` (availability, expiry and concurrent delivery); `pilot/README.md` and this ledger.

Both missing Beta settings were separately tested offline with dispatch mocked: each omission stopped the environment-based command before any stage.

### A2 follow-up — eliminate manual IP entry

- B1: Verified an explicit dedicated `kim-beta` alias and pinned trust entry. Read-only preflight confirmed the expected hostname and no residual trial instances or volumes. No IP selection from the trust file. Reviewed the separate KIM fleet control plane: host enrollment exists; paid capacity management is outside this pilot and was not enabled.
- B2: `pilot/beta_target.py` and `pilot/accept_native.py` implement opt-in `--incus-beta-alias` and independent inventory checks for both Beta modes. `pilot/missions.py` shares strict SSH options and no longer prints raw remote diagnostics. `pilot/test_beta_target.py` adds eight offline checks. The original two-variable gate remains strict; no default remote action. Usage in `pilot/README.md`.
- B3: Passed all 6 stages using `--browser --incus-beta-alias` (38 unit tests, Cloud host, profile isolation, native Docker, local Chrome attachment, native Beta). One authorized campaign on the existing Beta host, one disposable guest, no retry. The supervisor confirmed removal. Independent SSH connections verified identical instance and volume inventories with no remaining trial resources. Progress file checked; zero local trial containers. No server order, permanent deployment or production change.

**Overall: blocked on A3 and live A4, not accepted.** No manual Beta address input or further VM campaign needed. Provision a signed-in Business test account and a no-extra-cost isolated provider route for Astra via OpenAI Codex or DeepSeek. Bind a normal native turn to that login without the direct probe, verify that the model selects the registered tool and receives only readiness, then repeat the download and denial checks from the actual rendered chat. Do not copy credentials, grant generic network access or treat the local browser fixture as that proof.
