# Sharing local test capacity

Use Node 22.13+ with built-in SQLite (24+ for the server). In the plugins checkout:

```sh
node scripts/run-all-tests.mjs --dev --list   # preview; not a verdict
node scripts/run-all-tests.mjs --dev          # committed merge candidate, after merging dev
node scripts/run-all-tests.mjs --shared       # one full run for a combined batch
node scripts/run-all-tests.mjs --only test-local-capacity --jobs 1
node scripts/local-capacity.mjs status         # slots=0 means waiting
```

Use exact tests or `--only` while editing. `--dev` compares HEAD with local dev (including both sides of renames), runs repository tests plus whole affected components and transitive literal consumers. Shared paths, sensitive changes, empty diffs and components without tests fall back to full. A dirty tree, stale base or changed candidate is not a verdict. Only fast-forward the tested commit. Both gate modes bypass the checkout cache.

Static analysis cannot infer computed imports, message routes or implicit data contracts. When those cross components or scope is unclear, choose `--shared`. For parallel changes one lead combines reviewed commits in a dedicated integration worktree, merges dev there and runs `--shared` once instead of asking every agent for a full run. Share the log and exact SHA. Overlapping full requests in that checkout can join after queue admission if HEAD and Node match; no reuse across worktrees, red, flaky, cached or earlier runs. Do not edit dependencies or change test environments during a batch. A new request after completion runs again. Promotion always runs a fresh full gate on the clone.

In the server checkout, use the absolute path to the plugins launcher (example for sibling checkouts; keep the same absolute path in worktrees):

```sh
queue="$(cd ../kybernos-plugins && pwd)/scripts/local-capacity.mjs"
node "$queue" test test/computers-pricing.test.ts
node "$queue" ci:fast
node "$queue" ci
```

Only participating commands share the queue. Direct pnpm, older checkouts and standalone scripts do not. No daemon. SQLite stores tickets, not source or test results, under `~/.cache/kybernos/test-capacity/<host>` for the current OS user. Use a local home directory. A full plugins run can reuse its existing checkout-local cache; use `--no-cache` to force a fresh run. Never copy cached results across worktrees.

Up to two heavy runs at a time (two worker slots each); only filtered plugin checks requesting one worker are light. Vitest 5 receives `VITEST_MAX_WORKERS`. Normal budget: four slots. On small machines or under warning pressure, allow one heavy run and two total slots; at critical pressure, only one slot. New admissions adapt; running tests are not killed. Older launchers using the same queue retain their admission rules, but their slots count toward the budget. This limits parallel test files, not RAM bytes, database processes or arbitrary subprocesses. Waiting expires after one hour. Dead owners are reclaimed on the next queue operation once the tracked pnpm child is gone; untracked descendants can outlive a force-killed launcher. Prefer a normal interrupt.
