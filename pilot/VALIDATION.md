# Cloud Business pilot — unattended validation handoff

Target only the `feat/cloud-business-pilot` worktree (`.worktrees/cloud-business-pilot` from the plugin repository). The server checkout is its sibling repository, `../../../kybernos-server` from the worktree. Read `pilot/README.md` first. Do not mount test plugins on an existing user profile. This is a preproduction pilot, not a production release.

**Current route: Kybernos Cloud only.** See [the platform pivot](#kybernos-cloud-platform-pivot--business-acceptance) below. Earlier supplier-specific estimates, team-key requirements and single-deployment plans are superseded. No live acceptance or deployment is implied.

## 2026-12-24 — one VM, three private test profiles (Golden Q.84–Q.93)

This explicitly authorized, isolated Beta pilot is separate from the historical disposable two-machine rehearsal below. It does not change the default authorization for future runs. Keep the existing pilot VM; never adopt it as a managed customer computer.

| Cases | Observed result and boundary |
| --- | --- |
| Q.84–86 | Local Chrome, real API routes and disposable PostgreSQL, fake machine provider. Owner and member 409 → 200; switched account 409 → 403. Local membership removal and reconnect refusal measured at 2.288 s. Tab cancellation covered by server UI tests. |
| Q.87–89 | One existing-host VM, 2 vCPU, 8 GiB RAM, 40 GiB root disk; three non-root containers, anonymous access refused. Three operator Mac SSH clients read private and shared markers, then reconnected. A separate in-guest temporary roster test observed EOF and two surviving shells. The shared directory is for SSH; it is not an authenticated shared chat. |
| Q.90–91 | Passed in Chrome with three synthetic accounts and a local console. Each ticket redeemed once, replay 410. The pinned operator driver reached three actual Beta Kaby instances; the runtime exchanged its own browser entry locally. HTTP assets and bidirectional WebSocket transport, three windows open at the final check. Reviewed 1120/900 light and 390 dark. The workspace chooser is visible; no workspace selected or prompt sent. |
| Q.92–93 | Not run. No deployed console binding, independent customer devices, production Gate, live payment or model call. No automatic restart or controller enrollment was tested. |

The operator bridge is a test adapter, not an authorization service. It maps only the three test slots after API validation; it does not follow live membership changes. Never publish its socket or hand out operator access. The guest uses DSH 0.2.2-rc.1, not the Mac engine. Recheck compatibility before changing images.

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

### Active goal — real signed-in Business report chat

- C1: Establish a fresh, dedicated Business test sign-in against disposable Kybernos Auth. Do not reuse the registration session or an operator account.
- C2: Tested temporary, digest-verified DeepSeek R1 Distill Qwen 7B Q4_K_M (4,683,073,504 bytes) with offline llama-server. Local inference responded; the free-choice probe reached 256 tokens without a native tool call. Not a successful agent turn. Sampled process RSS was 3.06 GiB, not total unified memory. Stopped the server and removed only the test weights when free disk space dropped to 3.79 GB (8.48 GB free after removal). Do not download again on this low-space machine. A verified tool-capable route is still needed.
- C3: Run an isolated native agent with only the registered report tool, genuine model choice and chat-bound authorization. Keep the existing probe separate.
- C4: Verify the actual chat, download and denials in a browser. Recheck cleanup and preserve evidence. Do not rerun the completed Beta campaign.

### Shared inference decision — business-acceptance

- D1: Identify the existing Kybernos server inference contract and an isolated, explicitly included model entitlement. No provider keys in guests, no personal login reuse and no model weights on client or guests.
- D2: Implement a bounded session-scoped route, with rejection of unauthorized model, tool, workspace and login changes. Exercise real service interfaces offline; keep transport tests separate from real model acceptance.
- D3: Verify C1, C3 and C4 through the shared route as far as authorization allows. Re-run local regression and record missing prerequisites.

Checkpoint: C1 reproduced independently. A generated password, real second-factor enrollment and verification in the test harness, new owner, real Ben membership, fresh login, revocation and new session all passed. Second factor is automated by the fixture, not collected by a public service. D2: macOS rejected a numeric sandbox address; use a single localhost port. A first scope check caught an extra agent-local Computer Use tool even after restricting inherited tools. Disabled it in the disposable profile; verified exactly one allowed tool and a clean request projection against a denying endpoint. No model used. No dedicated dev inference authorization in the environment or vault; a general server login is not permission to act as the Business test user.

- D1: The platform already provides workspace-aware `/v1/chat/completions`. An ordinary session with no workspace header defaults to personal billing. A Cloud Computer token is pinned to one workspace. Verified three targeted server tests in isolation (wrong workspace refused, ledger attribution, limits on free models). No server edits. A separate macOS sandbox probe connected to the dedicated port and was denied access to a second active loopback port.
- D2: The first integrated request returned HTTP 402: platform default limits do not apply to a team without a subscription. Configured explicit member and pool test limits in disposable PostgreSQL only. No credits purchased; only a zero-price scripted model exists there. Replayed successfully through the server route and actual DSH tool dispatch. Chrome submitted the test login, sent the synthetic prompt, downloaded the exact CSV and was denied replay. Inspected sign-in, composer and response screenshots at 1280 and 390 light and 320 dark. Simplified the narrow heading and made the permitted message visible before sending. No screenshots, passwords or reports committed.
- D3: Passed all seven local stages (`--browser --chat-transport`): 45 unit tests, Cloud host, profile isolation, native Docker, legacy attachment, fresh Business sign-in and signed-in chat transport. In each of two independent Chrome trials, exactly two successful zero-cost ledger rows belonged to the dedicated owner in the Business workspace. Verified browser-grant expiry, another chat, member, other owner, invalid origins, one-time download and revoked login with a still-live report. Independent check: no labeled Docker resources, no auth server process or local model weights. No new Beta run.

**Remaining: real inference and the corresponding live chat download.** This is a working offline API integration, not an enabled shared model. No dedicated entitlement was found after checking again. The test runner deliberately accepts only a fixture. Next: identify an authorized development workspace with included, tool-capable DeepSeek or Astra via OpenAI Codex and no paid fallback. Add a distinct live adapter and prove the model selects the tool independently. Do not send the local fixture bearer to another service. Keep the existing sandbox and cost controls.

### Conditional DeepSeek provisioning — business-acceptance

- E1: Verify whether Kybernos dev offers a tool-capable, included DeepSeek route with no extra cost or paid fallback. Check server policy and actual deployment evidence separately, without making a billable test call.
- E2: Only on positive proof, provision dedicated Business access on dev. No general user credential in the pilot, no price changes, no subscription changes and no production actions.
- E3: Only after E2, use a distinct live adapter, check tool selection, download, access denials and usage, then remove temporary access. Do not count the offline harness as a live pass.

2026-12-23 — E1: No eligible route verified. Read-only dev checks: readiness 200, anonymous model catalogue 401, public offers 200 without a DeepSeek-specific guarantee. The dev vault entry is a general login, not a dedicated workspace credential or provider contract. Rechecked for dedicated access; none supplied. No personal session reused. The server's `model-paging-schemas.ts` defines `included` as a count by access tier, not free use. `GET /v1/models` reports billed prices, not a guarantee of upstream cost. A team cap cannot establish that the provider will not charge.

The server's `docs/runbooks/llm-launch-models.md` records a previous dev deployment through DeepInfra. The [DeepInfra model card](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash) lists paid token rates. The [Vercel public model catalogue](https://ai-gateway.vercel.sh/v1/models) listed 17 DeepSeek entries, all with positive input and output prices. Neither public list establishes the terms of a private account. The server's `docs/runbooks/llm-providers-policy.md` excludes personal coding plans such as OpenCode Go from the shared platform. Do not use the owner's paid model probe to find out what a call would cost.

Independent review confirmed in `src/modules/llm/`: `cost.ts` computes cost from configured rates, not the upstream invoice; `reservations.ts` checks plan and budget separately; `failover.ts` allows switching deployments on provider errors. A zero local price is not proof. Once the upstream contract is confirmed, check the owner's read-only model and credential inventories for every enabled deployment, then check availability, tools, rates (including cache), budget and provider acceptance in the target workspace with a workspace-pinned credential. Require only approved deployments and no paid fallback.

E2 and E3: not run. No dev credential, workspace, plan, deployment, provider call or fallback was created or changed by this check. Resume only with evidence for a specific authorized provider account covering this shared use with no overage, and a dedicated dev workspace with no paid failover. Never send secrets in chat.

### One-cent exception — business-acceptance

The operator now allows at most USD 0.01 total for real DeepSeek inference through DeepInfra on dev, conditional on proving a hard bound before the first call. This replaces only the zero-cost inference constraint above. No automatic top-up, personal profile, unrelated spending, infrastructure or production changes.

- F1: Verify actual cost enforcement, including in-flight usage, provider pricing, fallback and retries. Distinguish an estimate or a local ledger limit from a guaranteed upstream ceiling.
- F2: Check for an isolated, approved access path; prepare a fail-closed preflight for the complete run. Stop without inference if any mandatory proof is absent.
- F3: Only after F1–F2 pass, run the signed-in real chat and download checks within the shared cap, verify costs and cleanup.

2026-12-23 — F1: [DeepInfra's model metadata](https://api.deepinfra.com/models/deepseek-ai/DeepSeek-V4.1-Flash) reports tool support and standard input/output rates of USD 0.20/0.60 per million tokens before discounts. Four calls at an assumed 4,096 input and 512 output tokens each would cost USD 0.0045056. This is not a hard ceiling: Kybernos estimates the input (`reservations.ts`), and a workspace key bills the provider directly. [Scoped JWTs](https://docs.deepinfra.com/account/authentication#scoped-jwt) offer a total USD limit, expiry and model restriction. The public text rejects over-budget tokens but does not explain how the last in-flight request is accounted for. No token minted.

F2: The dev plans endpoint lists BYOK on a Team component, not a guarantee of membership or an active DeepInfra deployment. No dedicated dev workspace access or DeepInfra authorization was available. Corrected the public preflight to check component-level features and replayed against both public endpoints. Exit 3 as intended (estimate fits, live access unverified). Local isolated validation: 49 pilot tests and 31 server BYOK tests passed, including denial across workspaces and no fallback to platform keys. No server edits. F3 remains blocked: no provisioning, live inference, top-up or spend. Do not retry until dedicated dev access and the upstream cap can be verified.

F1 final review: the server alone cannot guarantee this cap. Verified `src/modules/llm/index.ts:119-122` and `reservations.ts:19-31`: a paid workspace may admit one call beyond its remaining budget; even strict trials rely on a prompt estimate. Aborted requests can also be recorded at zero locally (`docs/runbooks/llm.md:48`). No dedicated provider access on recheck. Keep F3 closed pending a provider-enforced limit across all calls, including any in progress, and a dedicated dev workspace.

### Four-euro pilot — business-acceptance

The operator increased the total trial budget to EUR 4.00. This supersedes the one-cent amount only. No subscription, automatic top-up, production, personal billing, remote deployment or paid infrastructure. Do not spend the budget just to test access.

- G1: Identify an authorized, isolated development model access path and verify conservative whole-run costs with actual public pricing. Keep the report VM offline and do not copy credentials.
- G2: Prepare and test a separate bounded DeepSeek transport for the signed-in chat. Check genuine free tool choice, safe follow-up and denial paths independently of the scripted transport.
- G3: If access, cost and route checks pass, run live once and verify the download and accounting. Otherwise record exactly what is missing and how to resume securely.

G1 checkpoint: device pairing is account-wide, not workspace-scoped. Only an isolated team admin or owner identity may inspect a BYOK deployment; the generic dev login is not such proof. The public quote was replayed with an additional full-context calculation (USD 0.8400896 for all four calls at the default tier, excluding fees and retries). This is not authorization. No inference attempted.

### Ralph passes — business-acceptance

Fresh independent reviewers read this register and the worktree, not the previous reviewer's conversation. Bound: three reviews. No automatic retry of any paid call, even across passes. Stop on clean local evidence and a documented external gate, or on an unresolved safety failure. Never treat a simulation as G3.

- R1: Review the G2 contract for fail-closed behavior and exercise two signed-in chats locally. Correct issues and test regressions.
- R2: Re-read the corrected worktree independently. Verify native DSH events, browser, ledger checks and cleanup; fix and replay any failures.
- R3: If needed, review the final corrections and reconcile G3 access, remaining spend and release status.

R1 initial evidence: 70 isolated unit tests and the two new offline Chrome scenarios passed. Reviewed nine actual Chrome renders: login, prompt, ready at 1280 and 390 light and 320 dark. All controls and text fit. After the first pass, moved the scenario release past browser and server cleanup, added actor and catalog checks, made final ledger-check failure terminal and rejected unrelated usage. 72 isolated tests passed on replay. G3 still closed: no remote client, dev credential, provider grant, or actual inference. The dev branch advanced after the pilot edits started; no overlap in the pilot directory and no integration attempted.

R1 review: 8/8 local stages passed before independent challenge. Fixed a false-positive completion after a lost final response: only a matching native end event followed by authorization sets delivery. Bounded exchange by the remaining grant and 20 seconds, and the final check by 10 seconds. Invalid billing fields are denied. A second non-personal team is intentionally rejected because a device token is account-wide. Added HTTP denial, timeout and second-team regressions. R2: replay these changes and independently challenge the final state.

R2 replay: 75 isolated unit tests and all eight local stages passed, including both offline signed-in pairs. Verified no remaining containers with the trial label. Repository guard: zero errors and no pilot warnings. No Beta retest or new resources. The vault recheck found no dedicated Business or DeepInfra entry. G3 cannot proceed on a budget alone: a dedicated dev team identity, a single authorized model deployment and verified total provider limit are missing. No model was contacted by the pilot. Trial spend: EUR 0.

R2 independent static review: confirmed the delivery, timeout, ledger and isolation fixes in `c0c62fee`. No reproducible offline blocker found. Stop after two passes; R3 is not needed. G2 is validated offline only. G3 remains open: once the dedicated workspace and capped deployment are verified, connect the authenticated dev client, run once and reconcile actual upstream charges before declaring live acceptance. No merge, push or release.

### Development handoff — business-acceptance

- H1: Use the operator-requested Claude Code on Mac, pinned to Opus 5.6, to challenge the development client boundary. No fallback, repository access, tools, credentials or use as the Business inference provider.
- H2: Implement the workspace inspection and binding contract. Test with simulated HTTP replies, including account mismatch, workspace mismatch, redirects, stale credentials, quota and disconnect failures. No live paid entry point without the approved identity and verified cap.
- H3: Check readiness against the isolated dev prerequisites. Record the next external action or perform one authorized live campaign if every prerequisite is met. Do not treat local acceptance as a permanent deployment or fleet benchmark.

H1: Mac Claude Code reported exactly `claude-opus-5-6` on the design-only review, no fallback. It flagged ambiguous zero-price activity, incomplete usage windows, redirects/retries, identity checks and false revocation on HTTP 204. H2 will use a read-only HTTPS adapter and an independent 401 check for an already revoked device. The client must not initiate device enrollment, logout or inference. H2a: request a separate set of executable negative cases for the evidence boundary from the same pinned worker, then inspect and integrate locally.

H2: The second Mac worker run also reported only `claude-opus-5-6`. Integrated its six negative test groups with additional transport, history, catalog completeness, expiry and post-revocation tests. 87 isolated unit tests passed (12 new). Both Claude Code runs used the Max login for engineering only; the CLI reported USD 0.15186 combined API-equivalent usage, not a supplier invoice. No provider request for the pilot was made.

H3: Direct anonymous HTTPS checks on the fixed dev host returned 200 for readiness and 401 for both the profile and workspace list. No authenticated request, device creation or revocation took place. Only a general dev login was listed; no dedicated DeepInfra entry. Next: identify or provision the dedicated dev team identity and its capped, isolated deployment. Pair the new device with browser approval, then verify the exact expected account, team and device IDs before a live handoff. The inspection is read-only and cannot launch a model.

H2 replay: all eight local stages passed including Chrome, both scripted chat pairs and the new inspection tests. No trial containers remained. No release or remote configuration changes. Live acceptance is still open.

### Automatic handoff — business-acceptance

- I1: Check whether the newly authorized dev administrator login can be used without exporting any returned browser credential. Administration only, never the pilot identity. Keep browser MFA and the provider cap mandatory.
- I2: Exercise the device lifecycle and inspection against real server routes and disposable data, without any paid call. Independent Opus review of the handoff and cleanup. Fix contract mismatches and add a reproducible check.
- I3: Re-run isolated acceptance, verify cleanup and record which external steps, if any, still need operator interaction. No deployment, plan changes, personal inference or budget reset.

I1: Administration permission confirmed. The available vault login supports one HTTP request, without a protected chain for a new browser session and MFA challenge. A login response could carry a fresh credential. No login submitted, no admin cookie extracted, no remote writes. Opened the public dev account console in a fresh Chrome context, checked the sign-in form and resource loading. The provider recheck still found no dedicated DeepInfra entry. Independent Mac Claude Code design review (`claude-opus-5-6`, USD 0.041984 API equivalent on Max, not an invoice) agreed on separating administration from the pilot identity.

I2: The first local negative test assumed that a recent password alone could not qualify for pairing. The server also accepts fresh password authentication. A deliberately stale browser session now returns `401 reauth_required`; a new TOTP sign-in then approves the device. Verified the claimed device against its database UUID (different from the pairing identifier), one-time claim, mismatching actor/team/session refusal, two matching inspections, and an actual zero-price ledger row for one scripted response (11 input, 2 output tokens). Confirmed that the row blocks another fresh run, that a still-valid device cannot pass revocation, and that logout invalidates that device while preserving the browser session. In-process server routes, not an authenticated dev run. No model selection or upstream charge inferred from this evidence.

I3: 87 unit tests and 9/9 isolated stages passed, including the new device contract. No trial containers left. The public sign-in rendered correctly in Chrome at 1280 and 390 light and 320 dark, no failed page, script or stylesheet. Repository guard: zero errors. No deployment or DeepInfra spend. Live acceptance still requires interactive dev administration, an isolated MFA identity, a single deployment and a verified cumulative provider cap; the authenticated model transport is not enabled. No background task remains.

### Kybernos Cloud platform pivot — business-acceptance

The operator superseded the previous direct-provider prerequisite. Use Kybernos Cloud platform models and the server's allowed provider pool only; never require a team key or vendor-specific endpoint. Earlier BYOK notes above are historical, not instructions. The cumulative live budget and isolated test account requirement remain.

- J1: Verify actual Cloud Computer binding, gateway, platform budget, and failover semantics against the server checkout. Independent reviewer: identify mismatches and negative tests.
- J2: Replace vendor-specific Business gates with Cloud model, member and pool checks. Keep upstream secrets outside guests. Exercise per-user and shared quota denial, workspace isolation, nonzero usage and provider fallback on a disposable Kybernos server.
- J3: Re-run native acceptance and cleanup. Document what actually ran, remaining authenticated dev prerequisites and delivery status, without production changes or uncontrolled spend.

Checkpoint: The platform adapter and both Chrome JSON scenarios passed against the embedded server. The first quota trial failed on a test assumption (adding a member returns HTTP 200, not 201). After correction the device trial passed, including a 503 recovery and separate member and team denials. Extending it to cover a registered computer before the final suite.

J1 complete: independent DeepSeek V4.1 Flash review and source verification on server checkout `1c9194fc`. A computer is a device linked to a computer row, with the owner's user ID and a forced workspace. Its allowed catalog is `/v1/models`. The machine cannot inspect the workspace model or usage endpoints. The separate host-side owner inspection covers those. Never route a different member through the owner's computer. The machine model budget is distinct from compute hours.

J2 complete locally: replaced the supplier quote and key checks with platform admission, separate inspection and machine identities, finite budgets, and full-history token and cost reconciliation. Both DSH browser paths ran through registered test computers. A scripted primary 503 and backup success produced one platform ledger row per completed request, with provider, attempts, user, team, computer and device verified. Fixed a loopback query matcher that rejected normalized timestamp colons. The two-member trial verified individual refusal with another member still able to call, then shared refusal for both, then an independent monthly machine refusal with both windows open. A foreign workspace header failed with 403; omission still charged the correct team. Removing the member revoked the machine (401). No real VM or upstream inference, no direct-key client calls. The dev reservation interface is a prerequisite, not a deployed spending control.

J3 complete locally: 92 unit tests, 9/9 isolated stages passed with `--browser --chat-transport`. Inspected the login, composer and download in Chrome at 1280 and 390 light and 320 dark: readable, aligned, no clipping. Verified exact one-time CSV and denial after logout. No trial containers or pilot auth servers remained. Repository guard: zero errors, no pilot warnings. No Beta rerun, changes to the server checkout, push, merge or deployment. Pilot provider and infrastructure spend: EUR 0.

Live exit criteria 2–3 remain open. The dev recheck returned 200 on readiness and 401 on the anonymous model catalog. Only a general administrative login was available, not an isolated Business identity. Next: provision an isolated MFA owner and matching computer through a protected interactive dev session, verify the approved platform pool and a durable EUR 4 cumulative ceiling including outstanding calls and failover, then connect the supervisor. No administrator login submitted. No remote writes or pending tasks. A scripted tool call is not a real model decision or supplier invoice.

### K — Kybernos Business Beta onboarding — business-acceptance

- K1: Check safe dev access, dedicated identities and the prerequisites for two computers. Review existing server routes without exposing credentials or spending.
- K2: Prepare the two-user, two-computer pilot. Verify parallel requests, separation of owners, metering and independent revocation in a disposable rehearsal if remote access is unavailable. Never present rehearsal as provisioning.
- K3: Check readiness against the approved dev scope, record evidence, and identify any human-only step. No paid resources, plan changes, uncontrolled inference, production operations or provider keys.

K1 verified: independent DeepSeek V4.1 Flash review plus source checks on server `1c9194fc`. Only the signed-in team creator becomes its owner. Adding the other existing account requires a recent owner browser session and MFA. A shared team without a plan does not inherit a personal model allowance. The private batch preview checks every member and rolls back unless explicitly confirmed. The monthly estimate is not a hard cap. Dev returned HTTP 200 on readiness and `/account`, and 401 on anonymous identity, workspace and model reads. No authenticated dev access was attempted with the general administrator.

K2 rehearsal passed standalone: the disposable server issued distinct devices for two private computers via the batch API, not direct computer table inserts. Both owners signed in with MFA. The member could not request the batch. The preview left zero machines. Owners could obtain their own opening tickets but not each other's (404/403). Two concurrent model requests reached the scripted engine before either response was released. The two charges matched the expected team, users, devices, computers and distinct token volumes. Removing the member stopped that computer (401) while the other still saw its team. No call holds, machines or active devices remained. This does not prove a real microVM boot or live model response.

K3 local result: 92 unit tests and 10/10 stages passed with `--browser --chat-transport`. No trial containers or fixture servers remained. Guard: zero errors and no pilot warnings. Rechecked available dev access: only the general administrative login, no isolated owner session. The next step requires the two dedicated accounts and MFA in the dev console, then the team owner can add the member and check eligibility without confirming an order. No remote workspace, membership, computer, invitation, subscription or settings were created or changed by this run. No inference, spend or deployment on dev. Live acceptance is pending, including verified cumulative cost enforcement.
