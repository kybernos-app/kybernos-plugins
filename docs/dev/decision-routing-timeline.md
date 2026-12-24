# Kaby routing timeline | 2026-12-24

Worktree snapshot, not a native Timeline update. Base: `dev` at `661ac8b9`. Candidate: `.local/decision-office-skills` on `fix/decision-office-skills`, tested at `0b12332c`. Separate GUI baseline: `.local/decision-status` at `c649bcb5`. No stable promotion.

Key: 🧭 Lead · ⚡ Subagent · 🧩 Agent Team · 🛰️ External reviewer · 🔬 Independent check

## Updated objective | In progress

Make Kaby's Decision Model turn each request into an executable plan, with Auto Mode both on and off. Select the work profile, permitted tools and skills, orchestrator, executors, delegation boundaries, planning steps and execution location (Home, Hybrid or Cloud). Execute authorized steps, not just recommendations. Preserve explicit model, effort, worker, team and location choices; never expand permissions, privacy limits or spending authority.

Use the existing Thinking label to distinguish plans from verified actions, without adding UI or disclosing private reasoning. Create or reuse the native Timeline for multi-step work and keep each task linked to its executor, worktree, revision, evidence and blockers. Delegate complex reviews to Opus 5.6 via Claude Max within the user's authorization.

**Next checkpoint:** complete the uncached repository run and isolated GUI campaign when disk capacity permits. Check the exact native child-model authorization before testing autonomous delegation. Parent access to Claude Max does not authorize a child route.

**Completion rule:** close only after all four gates below have evidence. Include a real delegated task, an authorized skill invocation, a manual override, a denied action with no side effect, and a Timeline update. Record simulated results separately; a missing authorization or an unverified execution path remains open.

## Integrated in dev

### 🧭 Lead — 6 work profiles available outside Auto Mode · decision-strategy

`feat/decision-strategy` at `b287d61a`. The local reader or rules provide guidance, not a model or permission change.

### 🧭 Lead — 3 execution modes guarded · decision-location

`feat/decision-location` at `91c074e6`. Five simulated scenarios: three refused without sending, two allowed. No paid Cloud execution tested.

### 🧭 Lead — 5 stale delegation cases fixed · decision-tools

`feat/decision-tools` at `eea0fbd4`. Tool and skill hints respect admitted capabilities. The previous regression run covered 1,029 test files with no red and 32 skip categories. This does not cover the new Thinking changes.

## Integrated profile controls | Historical tests

### 🛰️ Claude Code — 3 permission invariants reviewed · Opus 5.6 via Claude Max

Separate opt-ins, preserve external restrictions and test reversal. Creation differs from the review suggestion: the explicit Goal opt-in includes mounted creation to meet the requested scope, never by default. The native direct-human and revision checks remain authoritative.

### 🧭 Lead — 30 profile checks passed and 2 native Goal revisions verified · decision-progress

`.local/decision-progress` on `feat/decision-progress`, `570ee77a`. Root Code chats only: separate standalone requests for Goal and Timeline, in French or English. No grant on automatic continuation. Disabling restores the current load's baseline. Creation is not restored from the header.

Detached DSH Session, Cordis, native GoalService and Timeline tools, test agent and temporary event journal: create, edit, read back the same ID; rejected stale revision and automatic edit with only two Goal writes. Repeated tree start with same call ID yielded one tree. Two tasks saved, one updated with revision evidence and worktree preserved; pull returned one done and one pending. This is not the owner's Timeline. Live conversation acceptance is still open.

Native registry test with fixture declarations: 67 of 76 tools initially visible. Both opt-ins preserved an external denial of Goal editing and disabling restored the original surface. Repository guard: 0 errors, 61 warnings. Lifecycle: 160 assertions; package: 112. Full uncached regression: 1,033 green files, 0 red, 32 skip categories, 551 seconds. Fast-forward and private backup verified. This run excludes the separate Thinking branch.

## Integrated resume fixes

### 🛰️ Claude Code — 2 false-positive checks proposed for restored chats · Opus 5.6 via Claude Max

Require a proven Code profile and a disallowed control tool; test the previous header both with and without temporary creation. The regression reproduced loss of four opted-in tools and unintended desktop exposure.

### 🧭 Lead — 32 profile checks and 495 routing checks passed · decision-resume

`fix/decision-resume` at `28ace912`. Fixed the temporary creation case and a second case where Timeline masks the historic todo tool. Run `node scripts/check-native-planning.mjs <DSH installation directory>` to replay native dispatch. With Auto off, the scoped registry exposed 66 of 76 tools before opt-in. Verified a Goal edit, one tree after a repeated start, attribution, evidence, one pending leaf and refusal of stale, restricted and automatic edits. Native Session and dispatcher, fixture historical header, agent, model calls and in-memory persistence. This is not a GUI acceptance run.

### 🛰️ Claude Code — 6 model-selected native calls verified · decision-resume

Opus 5.6 via Claude Max used the Claude harness protocol in an isolated synthetic session, Auto off. The model chose `get_goal`, `update_goal`, `timeline_read`, `timeline_tasks`, `timeline_read`, `get_goal`. Independent readback verified revision 3 with the original ID, the active task attributed to Claude Code / decision-resume and the completed task unchanged. Initial creation was scripted. No owner session or browser was involved.

Full suite at `28ace912`: 1,033 green files, 0 red, 32 skip categories in 512 seconds. Repository guard: 0 errors, 61 warnings. Lifecycle and packaging: 160 and 112 assertions passed. Private backup confirmed; native dispatch check passed again on dev.

### 🛰️ Claude Code — 7 native calls created 1 Goal and 1 Timeline · decision-resume

Opus 5.6 via Claude Max, separate empty fixture session, Auto off. After explicit simulated opt-ins the model selected `get_goal`, `create_goal`, `timeline_read`, `timeline_tree`, `timeline_tasks`, `timeline_read`, `get_goal`. Independent readback: one Goal write at revision 1, one tree, two distinct pending tasks (`backend-tests`: Lead / decision-resume; `interface-verification`: Claude Code / decision-status). These are planned assignments, not executed work. The test supplied a synthetic context snapshot and only the seven planning tools. Nothing was written to the owner's chat.

## Integrated Thinking changes | Historical tests

### 🧭 Lead — 2 Claude context clipping cases covered · decision-status

`c0c2e1d5`: reproduced a missing strategy after 21,000 characters. Tests now cover both the per-message and aggregate limits, clearing, redaction and no duplicate in short snapshots. The native planning check now runs DSH SystemPrompt assembly and refresh, renders the real sections and checks the Claude adapter with all projected fixture tools. The message envelope remains synthetic. Routing and context economy checks passed. Full regression and GUI preflight deferred: 3.1 GiB free with another heavy suite running.

### 🛰️ Claude Code — 2 Thinking reviews · Opus 5.6 via Claude Max

- Host: expose only a planned status, never the request or private reasoning.
- Client: isolate each conversation and turn, ignore late replies, restore the original label.

### 🛰️ Claude Code — 1 missing-route regression identified · decision-status

Opus 5.6 via Claude Max proposed the missing-plugin test. Lead reproduced nine 404 requests across two turns and a remount. `a7df6c63` reduced them to one, with a successful retry check after 61 simulated seconds. Unknown sessions return 200 and do not trigger this cooldown. The server already clears the preceding status before admission.

### 🧭 Lead — 507 routing checks and 851 theme checks passed · decision-status

Host `60852ebb`, client `9a2ddc2d`. HTTP verified with Cordis and a test agent. Theme tests include React rendering and simulated turn changes, not live chat acceptance.

## Isolated acceptance | Not the owner's chat

### 🧭 Lead — 19 native calls linked to 1 review · decision-status

At `d593c18d`, the scripted sandbox conversation created a one-round Goal, paused it and edited it to revision 3. A separate manual request started a review without resuming the Goal. The `parcel-limits` task recorded the Goal ID and revision in its description, not a native foreign key. Its active event preceded delegation to `parcel-checker`; the done event followed the child response. The child loaded `fixture-boundary` and checked 301 inputs. Journal replay verified the parent and child worktree, exact result, persisted note and final pull. Ten corrupted copies failed verification. This demonstrates native execution with scripted decisions, not autonomous selection.

Two simultaneous sandbox chats showed distinct Thinking labels; only the Documents turn was cancelled. The separate GUI campaign at `c649bcb5` has 26 passes, one navigation discrepancy and 75 outstanding cases. Do not count those results as a GUI pass for the candidate.

## Candidate | Not merged into dev

### 🧭 Lead — 1102 routing checks passed · decision-office-skills

`7d8ec91c` combined office skill inference and remote dispatch checks. `b54eed82` handles excluded formats and conversions. Through `0897cde0`, explicit Home and no-delegation limits survive same-turn amendments. Observed child turns inherit the Home veto on remote computer execution and transfers. This does not isolate all network traffic or prove late-starting external workers inherit the restriction. Hybrid and Cloud transport tests used doubles.

Through `c77827e8`, explicit solo instructions block worker launches, workflows and messages that can wake workers, while retaining interruption and observation. From `f519f5c9`, direct planning commands in the tested English and French forms receive local planning guidance rather than instructions to build the described deliverable. This is advice, not a transactional execution policy.

### 🧭 Lead — 1 Goal restored at revision 2 across processes · decision-office-skills

`b08bc10d` and `92988313`: run `node scripts/check-native-planning.mjs <DSH installation directory>`. Native DSH services use a serialized fixture journal. The fresh process reads the same disarmed Goal at revision 2, completed task, pending task and worktree attribution. A missing change note is rejected; only the pending task is activated after a documented update. No live chat or model invocation.

At `0b12332c`, a second restart scenario interrupts the sequence after the Goal edit but before the Timeline update. The scripted caller reads the original tree by ID and updates two task descriptions in one authorized write. A second tree with a matching task ID, a peer task, completed evidence and the Goal remain unchanged. The two services do not share an atomic commit.

### 🧭 Lead — 117 test files green across 10 packages · decision-office-skills

At `0b12332c`: Subagent 4, Workers 8, Kyber 7, Flow 3, Guard 8, PII 8, Remote Computers 3, Sessions 26, Skills 31 and Auto 19. Serial uncached runs, no reported skips. Use `KB_MOTEUR` for engine discovery: adding the engine's dependencies to `NODE_PATH` invalidates the missing-engine and ordered-resolution fixtures. Remote tests used fake servers. Auto overlaps the earlier run below; the two runs cover 512 distinct files across different revisions, not a single full pass.

### 🧭 Lead — 414 test files green across 5 packages · decision-office-skills

At `af1d565a` after restoring the full checkout: Auto 19, Cloud 100, Models 42, Theme 11, Plugin 242. Serial runs without cache, local dependencies including jsdom. Cloud used local HTTP, a fake Study model and temporary account state; the CAD toolchain check was skipped. Repository guard: 0 errors, 61 warnings. Lifecycle: 160; packaging: 112. These runs do not replace the required full 1,052-file gate.

## Remaining acceptance gates, in order

- [ ] **Thinking / candidate:** complete the GUI campaign, including narrow and wide layouts, light and dark, session switches, cancellation and expiry. Distinguish planned actions from confirmed tool results.
- [ ] **Execution / candidate:** demonstrate autonomous worker selection, authorized skill loading and native planning together. Compare Auto on/off and manual overrides. Recommendations and scripted tool calls alone do not count.
- [ ] **End-to-end / isolated development instance:** correlate real turns with tool results, permissions, model choices and execution location. Test Home, Hybrid and Cloud within existing authorizations; record any untested remote path explicitly.
- [ ] **Integration / each pending branch:** merge current dev into the branch, run full regressions and package checks, record skips, fast-forward dev only if green, verify backup. Sync the native Timeline when accessible.

Verify integration with `git merge-base --is-ancestor <revision> dev`. A worktree or a passing unit test is not a deployment.
