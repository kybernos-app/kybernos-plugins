# Sharing local test capacity

Use Node 22.13+ with built-in SQLite (24+ for the server). In the plugins checkout:

```sh
node scripts/run-all-tests.mjs                 # full gate
node scripts/run-all-tests.mjs --only test-local-capacity --jobs 1
node scripts/local-capacity.mjs status         # slots=0 means waiting
```

In the server checkout, use the absolute path to the plugins launcher (example for sibling checkouts; keep the same absolute path in worktrees):

```sh
queue="$(cd ../kybernos-plugins && pwd)/scripts/local-capacity.mjs"
node "$queue" test test/computers-pricing.test.ts
node "$queue" ci:fast
node "$queue" ci
```

Only participating commands share the queue. Direct pnpm, older checkouts and standalone scripts do not. No daemon. SQLite stores tickets, not source or test results, under `~/.cache/kybernos/test-capacity/<host>` for the current OS user. Use a local home directory. A full plugins run can reuse its existing checkout-local cache; use `--no-cache` to force a fresh run. Never copy cached results across worktrees.

One heavy run at a time (up to three worker slots); only filtered plugin checks requesting one worker are light. Vitest 5 receives `VITEST_MAX_WORKERS`. Normal budget: four slots, two on small machines or under warning pressure, one at critical pressure. New admissions adapt; running tests are not killed. This limits parallel test files, not RAM bytes, database processes or arbitrary subprocesses. Waiting expires after one hour. Dead owners are reclaimed on the next queue operation once the tracked pnpm child is gone; untracked descendants can outlive a force-killed launcher. Prefer a normal interrupt.
