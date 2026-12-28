# Working rules (humans and agents)

Kybernos plugins for DSH. Open core: this repo is Apache-2.0; paid modules live in a private repo.

1. **Zero new engine patches.** Everything goes through plugin seams (`ctx.inject`, slots, `systemPrompt.context`).
   The patches in `scripts/patches.json` are legacy: each PR touching them must say how it gets them closer to removal.
2. **A bundle must never stop DSH from starting.** Guard every client factory with try/catch; declare `remote.*` as narrowly as possible.
3. **Dead-code rider.** Every PR deletes at least as much dead code as it can prove dead (grep, tests), or says why not.
4. **No media or personal paths in git.** No screenshots, videos or fonts; no `/Users/<name>` paths. `node scripts/garde-depot.mjs` enforces it (media = error, paths = warning to burn down). One exception, decided 2026-10-29: the cover picture of a shipped theme, a JPEG of at most 160 KB at `packages/kybernos-plugin/themes/<dir>/cover.jpg` (and `themes/_next/<id>.jpg` for the « next trades »), invented scenes only, no real person; the guard and `plugin-check` accept exactly that. Second exception, decided 2026-10-29 and widened the same day (high resolution): the sample pictures of a shipped theme's demo rows, the photographs of its items and the portraits of its sample people, JPEGs of at most 1280 px wide and 220 KB each at `themes/<dir>/demo/photos/<name>.jpg` (24 per theme at most, photographs and portraits together), made one by one with FLUX 2 by `scripts/theme-photos.mjs`, invented scenes and fictitious people only, never a real person. The twelve pictures of the Theme page, decided 2026-11-30, follow the cover rule: `packages/kybernos-theme/covers/<theme id>.jpg`, these twelve names only, invented scenes, no real person. Third exception, decided 2026-11-26: the default font, the four `figtree-latin*-wght-*.woff2` files of `packages/kybernos-theme/vendor/figtree/` (SIL OFL 1.1, `OFL.txt` beside them), at most 64 KB each, so that no page asks a font service for it; nothing else. A company logo is never a file: it is drawn in code (`Logo` of the business kit).
5. **Compat gate.** DSH range lives in `dsh-compat.json`. A bump is only valid if the lifecycle tests pass and the range is updated in the same PR.
6. **Language.** New code, comments and docs in English. Existing French files are translated when touched.
7. **No secrets.** Never commit `.env`, tokens, tester codes.
8. **A branch does not outlive its merge by more than a day.** After a merge into `dev`: `bash scripts/worktree-clean.sh --base dev` (dry run; `--apply` to do it) removes the worktrees and local branches whose work is in `dev`, after a verified bundle of every ref, and never anything that holds work `dev` does not have. A branch worth keeping becomes a tag (`git tag archive/<name> <branch>`), not a branch.
9. **The shared tree's `dev` has two copies.** `origin` is public, so the integration branch is also pushed to the private `backup` remote after every commit or merge on it (a `post-commit` and `post-merge` hook in `.git/hooks`, not versioned: reinstall them with the same two lines on a new machine). On GitHub, `dev` cannot be deleted or force-pushed (ruleset `protect-dev-light`).
10. **Answer short, summarise the output.** What the maintainer reads after a task is a few lines: the result first, what was checked (and what was skipped), and the one decision or action that is theirs. Command output, test logs and long reports are summarised, never pasted or recapped step by step; the detail lives in the commit message, the docs or memory, and is given on request. A maintainer who has to ask twice for this was not listened to the first time.
11. **Dev work: start from `dev`, in a worktree, land in `dev`.** Every branch is cut from the tip of `dev`, in its own worktree (a fresh worktree can come from `main`, far behind: `git rev-list --count HEAD..dev` must be 0 before the first edit, else `git merge --ff-only dev`). Commit on the branch. When the work is done, bring `dev` into the branch first (`git merge dev`), fix the conflicts there, run the gate below (`node scripts/run-all-tests.mjs --dev`, 0 red), then merge the branch into `dev`: that merge has nothing left to resolve, so `dev` never holds a conflict or an untested merge. Rules 8 and 9 follow (clean up the branch, `backup` copy).
12. **GitHub minutes are a budget.** The organisation is on the Team plan (3,000 minutes a month) and the server's CI alone ran 21 times on 2026-11-05, about 1,400 minutes: a full run is about 66 minutes, started by every push to a pull request branch and by every merge into the server's `dev`. Finish locally, push once per round, bring a branch up to date with `dev` only when a conflict or a stacked number (a migration) forces it, group work that touches the same generated files or the same migration journal, merge in a batch, and rerun only a failed job after reading its log. The details are in the server's `AGENTS.md` and `docs/runbooks/ci-cost.md`. Here CI runs on a pull request and on a push to `main` only: the shared tree's `dev` costs nothing, so what the gate below can prove locally does not need a pull request.
13. **The app the owner uses is not this tree.** It runs from a promoted copy (`~/.kybernos-stable/current`), so a merge into `dev` changes nothing for them; the development install (`scripts/dev-instance.sh`) is where `dev` is seen running. `node scripts/stable.mjs promote` only describes the change; `--apply` (it restarts their app) only on the owner's go. Details: [`docs/dev/stable-and-dev.md`](docs/dev/stable-and-dev.md).
14. **`packages/kybernos-plugin/client.js` also lives in pieces.** `sources/kybernos-plugin-client/` holds the same text cut by area (Agent Team sheet, automations, settings menu…), byte for byte. Read and edit the piece; then `node scripts/client-parts.mjs build`. Edited `client.js` itself, or merged a branch that did: `node scripts/client-parts.mjs split`. `scripts/test-client-parts.mjs` fails when they differ.
15. **Every commit on `dev` updates ALM.** A change landed on `dev` adds the test cases for its new or changed behaviour in ALM (`test_case`, module `issues` of `kybernos-db`; see `packages/kybernos-db/README.md`) or updates the existing cases it makes stale. If no test case is affected (docs only, for example), say why in the commit or merge message.

Before pushing: `node scripts/garde-depot.mjs && node scripts/test-lifecycle-engine.mjs && node scripts/test-paquet.mjs`.

**All agents:** during development use `node scripts/run-all-tests.mjs --only <text> --jobs 1` or an exact test. Before a dev merge run `node scripts/run-all-tests.mjs --dev` on the committed candidate after merging dev; require 0 red and fast-forward only the tested HEAD. Never use `--only` or `--list` as proof. For dynamic dependencies, shared contracts or uncertain scope, use `--shared` instead. One lead groups ready changes in an isolated integration worktree and runs one `node scripts/run-all-tests.mjs --shared` per batch, not one full run per agent. A full fallback counts for that batch. Before stable promotion the entire suite runs fresh on the clone, with no bypass. See `docs/dev/local-test-capacity.md`. There is no « known red »: a red file you did not break is still red on your merge, so it is fixed in the same session or ticketed that day, and the merge message says which.

Testing what a user sees (a page, a translation, a layout) needs a running GUI, and for work not promoted yet that is the development install or the sandbox, never the owner's app (rule 13): `docs/dev/live-testing.md` explains the sign-in (signed session cookie, not the stale token URL) and the helpers (`scripts/live-page.mjs`, `scripts/audit-i18n-live.mjs`).

What may enter the catalogue — a skill or a plugin — is decided in [`docs/dev/skills-vs-plugins.md`](docs/dev/skills-vs-plugins.md) (2026-11-01): nothing without an executable test and a use counter, a plugin carries a contract gate per package, a skill is the manual of a tested script. `scripts/test-skills-ratchet.mjs` holds the two numbers that may only shrink.

## Switching a plugin in development back on (« réallumer un plugin »)

Four are off, and shown greyed « Experimental » in Kybernos Suite: `kybernos-auto`, `kybernos-knowledge`, `kybernos-pulse`, `templates`.
These commands write the real profile (`~/.dsh`): run them only when the owner asks, naming only what was asked for, and look at the plan first. They are run from the promoted copy, never from a checkout (rule 13).

```bash
~/.kybernos-stable/current/kybernos-update --dry
```

```bash
node ~/.kybernos-stable/current/scripts/dsh-lifecycle.mjs satellites --activer kybernos-auto kybernos-knowledge kybernos-pulse templates
```

```bash
~/.kybernos-stable/current/kybernos-update
```

Then restart Kybernos. Details: [`docs/dev/plugins-in-development.md`](docs/dev/plugins-in-development.md).
