# Worktree governance for parallel dev sessions

Several sessions work on the same repository at once. Without a shared contract they leave unmerged worktrees behind, branch from an old `dev`, and repeat or skip the gate. The governance is local and deliberately small: a read-only board, a lease per worktree, a WIP limit, and one merge command that runs the real gate itself.

## Rules

1. **One session = one worktree = one branch = one lease.** Claim it when work starts, with an objective and a deadline (24 h by default). Another owner cannot take a live lease; an expired lease can be taken over.
2. **WIP limit: 3 active worktrees.** `worktree-board new` is refused while three worktrees are active (a live lease, commits ahead of `dev`, or a dirty tree counts as active). Drain, merge or release a slot before opening a new front.
3. **Handoff instead of silence.** When the session stops before landing: `worktree-board release <branch> --note "done / left / blocker"`. The branch and commits stay; the board shows the release.
4. **Only `dev-merge` lands on `dev`.** It checks the lease, the clean tree and the `dev` base, merges `dev` into the branch, runs the full gate itself, verifies the exact candidate and that `dev` did not move, then fast-forwards `dev`. A conflict, dirty tree, missing/expired lease, red gate or changed `dev` leaves `dev` untouched.
5. **Cleanup after landing.** `dev-merge` marks the lease `merged` and runs `worktree-clean.sh --base dev --apply` (unless `--no-clean`). The branch does not outlive its merge by more than a day (AGENTS rule 8).

## Commands

Run from the repository root, or from the worktree whose script is used when claiming it.

```sh
# Read-only board: owner, lease, ahead/behind, dirt, gate proof, warnings
node scripts/worktree-board.mjs
node scripts/worktree-board.mjs --json

# Claim or renew an existing linked worktree
node scripts/worktree-board.mjs claim ui/harmonize-2912 --owner alice --objective "Finish UI harmonisation"

# Open a new worktree from dev (refused at WIP 3)
node scripts/worktree-board.mjs new feat/my-topic --owner alice --objective "Fix the thing" --hours 24

# Release a lease with a handoff note (does not delete the branch)
node scripts/worktree-board.mjs release feat/my-topic --note "tests red: parser; next: fix token"

# Land a branch (or omit the branch if run from its worktree)
node scripts/dev-merge.mjs ui/harmonize-2912
```

## What `dev-merge` checks, in order

1. The main working tree has `dev` checked out; the target is a linked worktree with an active, unexpired lease; its tree is clean.
2. A SQLite lock in the common git directory (`.git/kybernos-dev-merge.sqlite`) is taken for the whole merge + gate. A second `dev-merge` is refused without running tests.
3. `dev` is merged into the branch inside its worktree. A conflict aborts the merge and leaves the worktree clean; resolve it in the branch and retry.
4. The gate is `node scripts/run-all-tests.mjs --dev` run by the tool on the candidate. The result is written to `.git/kybernos-gates/<sha>.json` (`ok`, branch, base, date, duration). A red gate records `ok:false` and stops; the lease stays active.
5. After green: HEAD is still the tested SHA, the worktree is still clean, `dev` is still the base that was merged. Then `dev` fast-forwards to that exact SHA. Nothing is merged when any of these moved.
6. The lease becomes `merged`; `worktree-clean.sh --base dev --apply` removes merged, clean worktrees and branches after a refs bundle.

## Board semantics

- Worktrees come from `git worktree list --porcelain` (the main working tree first).
- `ahead`/`behind` compare the worktree HEAD with local `dev`.
- `tracked/untracked` count `git status --porcelain` lines.
- A lease is stored in `.worktrees/.coordination/<url-encoded branch>.json` (ignored, mode 0600), with `owner`, `objective`, `startedAt`, `dueAt`, `state`. States: `active`, `released`, `merged`.
- A gate proof exists only for a SHA that `dev-merge` tested. Worktrees landed before this tool show no proof until they are run through `dev-merge`; the warning is honest, not a failure.
- Warnings: no active lease, expired lease, behind `dev`, tracked/untracked changes, no gate proof for HEAD, last gate failed, no commit for 2+ days.
- With more than 3 active worktrees the board prints `OVER LIMIT`; existing worktrees can still be claimed, merged or released, but `worktree-board new` is refused.

## What this does not do

- It does not push, create PRs, or touch GitHub. The repository's `post-commit`/`post-merge` hooks keep the `backup` remote in step as before.
- It does not decide product priorities or replace the recette continue. It guarantees that the branch landing on `dev` passed the full gate and had an owner.
- It does not delete unmerged work. `worktree-clean` removes only branches already contained in `dev` and clean worktrees; anything else stays and is listed on the board.
- It does not use a bypass flag: the only path is a live lease + clean tree + full gate run by `dev-merge`.

## Tests

`node scripts/test-worktree-governance.mjs` builds disposable repositories and covers: empty board, WIP limit, lease conflicts/expiry/release, CLI claim, refusal before gate for missing lease or dirt, red gate, green fast-forward, `dev` moving during the gate, merge lock, and board JSON.
