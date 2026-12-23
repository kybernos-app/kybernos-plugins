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
