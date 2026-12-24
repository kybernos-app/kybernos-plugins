# Kaby routing timeline | 2026-12-24

Worktree snapshot, not a native Timeline update. Base: `dev` at `a62bed3a`. Active: `.local/decision-status` on `feat/decision-status`. No stable promotion.

Key: 🧭 Lead · ⚡ Subagent · 🧩 Agent Team · 🛰️ External reviewer · 🔬 Independent check

## Integrated in dev

### 🧭 Lead — 6 work profiles available outside Auto Mode · decision-strategy

`feat/decision-strategy` at `b287d61a`. The local reader or rules provide guidance, not a model or permission change.

### 🧭 Lead — 3 execution modes guarded · decision-location

`feat/decision-location` at `91c074e6`. Five simulated scenarios: three refused without sending, two allowed. No paid Cloud execution tested.

### 🧭 Lead — 5 stale delegation cases fixed · decision-tools

`feat/decision-tools` at `eea0fbd4`. Tool and skill hints respect admitted capabilities. The previous regression run covered 1,029 test files with no red and 32 skip categories. This does not cover the new Thinking changes.

## Active worktree

### 🛰️ Claude Code — 2 Thinking reviews · Opus 5.6 via Claude Max

- Host: expose only a planned status, never the request or private reasoning.
- Client: isolate each conversation and turn, ignore late replies, restore the original label.

### 🧭 Lead — 497 routing checks and 849 theme checks passed · decision-status

Host `60852ebb`, client `9a2ddc2d`. HTTP verified with Cordis and a test agent. Theme tests include React rendering and simulated turn changes, not live chat acceptance.

## Remaining acceptance gates, in order

- [ ] **Thinking / decision-status:** verify real chat rendering, narrow and wide, light and dark, session switches, cancellation and expiry. Distinguish planned actions from confirmed tool results.
- [ ] **Execution / next worktree from integrated dev:** prove or implement actual orchestration, worker selection, tool use, approved skill loading and Timeline creation/updates. Compare Auto on/off and manual overrides. Recommendations alone do not count.
- [ ] **End-to-end / isolated development instance:** correlate real turns with tool results, permissions, model choices and execution location. Test Home, Hybrid and Cloud within existing authorizations; record any untested remote path explicitly.
- [ ] **Integration / each pending branch:** merge current dev into the branch, run full regressions and package checks, record skips, fast-forward dev only if green, verify backup. Sync the native Timeline when accessible.

Verify integration with `git merge-base --is-ancestor <revision> dev`. A worktree or a passing unit test is not a deployment.
