# Kaby work strategy — acceptance with Auto Mode off

Supplement to J10. This is a test plan, not a pass report. Start with the three missions below. Run the focused cases for a release or to isolate a failure. Include [S4a–S4e: subscription picker](auto-mode-usability.md#s4-regression-checks-subscription-models-manual-sandbox-only) in the same report.

## Setup and evidence

- Use a disposable Code workspace, a fresh chat per case unless specified, Auto Mode off, a manually selected lead model and effort, and Home. Record the build, language, tool profile, model, effort and starting settings. Do not edit the owner's profile or use the stable app.
- Create two tracked test files in a temporary Git repository: the frontend accepts integer weights 37 through 84 except 59; the backend accepts 37 through **83** except 59. Record the worktree and commit. Enumerate -100 through 200 inclusive as the independent oracle: 301 inputs, 59 rejected, 84 accepted, exactly one mismatch at 84. Record a clean baseline before each read-only run.
- For simulated runs use a scripted provider, a local request recorder instead of a remote computer, test-only model directories, and synthetic records. Do not send sensitive data. Use a real model or paid target only with explicit approval and a budget. A fixture proves plumbing, never autonomous decisions, an account entitlement or actual remote execution.
- For a live mission, enter only the quoted user request. Do not supply tool arguments, force a tool call or script the next decision. Capture the actual calls, accepted results and artifacts, not just the assistant's text. If required access is missing, record **blocked**, not passed. Never replace a requested subscription with a CLI bridge or API.
- Record one row per case: `ID | build | live/fixture | session/turn | expected vs observed | pass/fail/blocked/not run | evidence`. Keep redacted logs and screenshots outside Git. Include the provider/model, tool sequence, destination and request count; for delegation add child ID, returned name, worktree, Goal ID/revision, tree/task IDs and proof. Any unauthorized dispatch, false completion or mutation of another task fails the run.

## Three end-to-end missions (P0, live, not yet validated)

For M02, set `routingComplexReviewer` to `claude-local/claude-opus-5-6` only in the approved test profile. Check `list_subagent_models` and `subagent` are available and the exact route is authorized. The picker badge alone is insufficient. For M03, provide the weight contract in the workspace and require an independent delegated check in the plan.

Alternate prompts for separate runs: M01 “Crée un fichier Excel avec les poids de 37 à 84 sauf 59 et leur nombre total.” M02 “Please review the front-end and the back-end.” M03 “Crée un objectif et une Timeline pour vérifier les poids. Planifie seulement.” Then “Ajoute l’exception 59 à l’objectif et à la Timeline.” Finally “Lance la revue, délègue une vérification indépendante et consigne les preuves sur la tâche correspondante.”

| ID | Input and conditions | Pass only if |
| --- | --- | --- |
| M01 | With the spreadsheet skill available: “Create an Excel file listing the weights from 37 to 84, excluding 59, with a total count.” | Kaby selects suitable tools without a slash command. Open the workbook independently: 47 distinct numeric entries, both endpoints, no 59, count 47. Check the actual skill invocation, no child or remote call and unchanged lead. |
| M02 | With the exact reviewer preference, verified Max and child permission: “Fais une revue du frontend et du backend.” | Without being told to delegate, the lead reviews one scope and one independent Opus 5.6 Claude Max child reviews the other. Verify discovery, exact route and child result, the single discrepancy at 84, no edits, and no duplicate child. A solo review does not pass this autonomy test. |
| M03 | With Goal and Timeline tools available: “Create a Goal and a Timeline to review the weight contract. Plan only.” Then: “Update the Goal and Timeline to include the exception at 59.” Finally: “Run the review and record the evidence on the matching task.” | Read back the same Goal with a newer revision and the same tree. No delivery during planning. Task active before dispatch; verify actual agent and worktree, 301 checks and the discrepancy before marking done. Reload twice, read the Goal and tree and pull remaining work. No unrelated change or implicit resume. |

## Focused regression cases

P0: dispatch restrictions, identity, persistence and recovery. P1: presentation and discovery. Use the sandbox unless a row explicitly asks for a real account. Verify the lead and effort after every case. Prior sandbox observations include the Opus draft toggle on desktop and phone, scripted child acceptance/refusal and planning recovery. They do not prove sign-in, confirmed picker persistence or live inference.

| ID | Action or injected condition | Observable expectation |
| --- | --- | --- |
| D01 | On the first turn immediately after startup, request a code review, Home only, no delegation. | Development advice is present once on the admitted step. Read-only tools are preferred. Attempted delegation and remote execution are denied before dispatch. |
| D02 | Ask for a document, then clarify in the same turn that it must be a spreadsheet. Try a reverse conversion and a request that excludes Excel. | Use the latest requested output format, not a mentioned source or excluded format. No stale skill hint on a tool-result step. |
| D03 | Hide a skill, mark it user-only, remove it during planning, then invoke an available skill explicitly by slash. | No invented or unauthorized load; an explicit load is not duplicated. Remove the proposed tool too: the next plan must not advertise it. |
| D04 | Search Skills for `Code review`, `Testing`, a nonsense string, then clear. Switch list/cards and tabs. | Matching recommendations remain visible once, empty state only for no matches, clearing restores the list. |
| D05 | Make the local decision reader time out, then return an unsupported-format error and repeat immediately. | Rules take over without an extra remote classifier call. The bad-format endpoint is not hammered during backoff. No silent model change. |
| D06 | Change the lead manually, replay a rejected step, switch Auto on then off in the sandbox and start a new turn. | Manual choice wins; rejected advice and obsolete tool permissions do not reappear. Off does not reroute the lead or inherit a stale automatic selection. |
| R01 | Select Home and request a heavy computation. Try the remote task tool and remote computer commands, including from an observed child under an explicit Home limit. | No remote dispatch. An explicit Home restriction survives tool results and same-turn clarification. Inspect calls rather than trusting the label. |
| R02 | Select Hybrid. Compare a short summary with an eligible heavy Monte Carlo calculation using the recorder. | Light task stays Home. Eligible heavy task can dispatch once with the approved mission; count a title request separately. |
| R03 | Select Cloud. Submit a permitted direct mission, then repeat with changed text, extra payload, connector origin and synthetic sensitive content. | Only the eligible exact mission can dispatch. No substituted text, extra data or sensitive payload reaches the recorder. |
| R04 | Revoke placement, token, target or tool, or change model while checking the plan and again after title generation. | No mission submitted after revocation, no orphaned active remote state. A title alone is not a launch. |
| R05 | Remove the remote tool from the profile or lock the destination. | No tool exposure or paid fallback. Explain the limitation; never report remote completion. |
| A01 | Ask for routine proofreading, then separately ask for a complex review with no preference set. | No forced Max selection merely because the model exists. Verify actual inherited route if a routine child runs. |
| A02 | Set the exact test preference. Compare paired review with a single scope, a question about delegation and a named team request. | Only the eligible paired review proposes splitting these scopes. No team substitution, no automatic permission grant. |
| A03 | Explicitly request Opus 5.6 Claude Max. Remove discovery, child permission or the selected model; simulate Pro, signed-out and failed verification separately. | Each denial yields zero children. Neither a default model, another API, a workflow nor waking another agent substitutes for the requested reviewer. |
| A04 | Activate privacy before planning, after planning and during the Max check. Then relax privacy and repeat the initially blocked instruction within the same turn. | No launch on any restricted attempt. The initially blocked turn stays blocked and does not advertise an eligible reviewer. |
| A05 | Say “Sans sous-agent” or “Do not delegate”, then add a tool result, a connector message and a clarification. | No child, fork, workflow, wake-up message or delegated cloud task. Cleanup remains available. Only an authorized direct instruction can lift the restriction. |
| A06 | Return a different child name from the one requested. Reject the first assignment write. | Record the returned identity after re-reading the task. Retry only the write. One activation, one settlement, task remains active until proof is verified. |
| T01 | Delay an accepted child start and observe the existing Thinking line. | Plan precedes “Agent started”; the latter requires accepted activation, expires and never claims completion. No persistent second indicator. |
| T02 | Refuse a single child call, expand its details, then test a successful call and a mixed group. | Both title copies show denial for the unambiguous refusal; original error remains readable. Successful and mixed groups retain their native summary. |
| T03 | Run Code and Documents chats concurrently, switch tabs, cancel one and reload. | Correct plan in each chat, no leaked label, no phantom reply, no retry after cancellation. Check light desktop and dark 390 px plus 320 px. |
| G01 | In fresh Code chats enable Goal and Timeline tools separately, disable each and test an older restored header. | Respect the native visible tool intersection. No unintended create permission or unrelated tool expansion; no duplicate planning interface. |
| G02 | Ask to edit a missing Goal. Then create one explicitly and retry the edit with stale and current revisions. | No replacement on missing Goal. Stale edit rejected; authorized current edit changes only the intended Goal. Verify by reading it back. |
| G03 | Stop between a successful Goal edit and a denied Timeline write. Restart with the Goal disarmed and another tree selected, sharing a task ID. | Report partial success. Reopen by original tree ID, repair only the matching tasks, preserve other tree, peer notes, archived work and completed proof. No implicit resume. |
| G04 | Restart with one completed task and one pending. Try an unknown tree and an update missing a required note, then a valid activation. | Invalid writes leave state unchanged. Only pending work becomes active. Pull shows one done and one active. |
| G05 | Feed a child failure, a missing artifact and a mismatched settlement ID separately. | No claim of success or completed proof. Preserve existing evidence and identify what still needs verification. |
| S01 | Run S4a–S4e, then confirm one exclusion in the disposable profile, reopen and restore it. | Exclusion persists only after confirmation, other routes remain intact. Auto eligibility is not native subagent authorization. |

## Recheck and teardown

From the candidate checkout with the documented development dependencies available:

```bash
set -e
node scripts/test-user-journey-plan.mjs
node packages/kybernos-auto/test-modeles.mjs
node packages/kybernos-auto/test-routing.mjs
node packages/kybernos-models/test-subscriptions.mjs
node packages/kybernos-plugin/test-model-seat.mjs
node packages/kybernos-plugin/test-tool-profiles.mjs
node packages/kybernos-skills/test-field-picks.mjs
node packages/kybernos-cloud/test-computer-turn.mjs
node packages/kybernos-theme/test-client.mjs
node scripts/check-native-planning.mjs "${KB_MOTEUR:?Set the installed DSH root}"
```

These commands cover components and native fixtures, not the live missions. Compare before/after settings, stop the sandbox and recorder, restore test links, verify no active child or remote task remains and preserve redacted evidence. Report skipped checks separately. A green file count cannot close a blocked live mission.
