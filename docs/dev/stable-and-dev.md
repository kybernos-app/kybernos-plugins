# The app you use, and the app you change

Kybernos is built with Kybernos, so the app a developer works in must not be the code they are editing. There are two
installs on one machine:

| | Stable: you work in it | Dev: you change it |
|---|---|---|
| DSH home | `~/.dsh` (your chats, memory, keys, account) | `~/.kybernos-dev/home/.dsh` (none of yours is copied) |
| Code | a clone of one validated commit, `~/.kybernos-stable/current` | the main checkout, as it is right now |
| Address | `127.0.0.1:3080` | `127.0.0.1:3098` |
| Changes when | you promote a version | any file changes (restart it for host code) |

Two DSH **profiles** in one home would not do this: a profile only separates the plugins and their settings. Chats,
memory, skills, automations, messaging, the account and the keys belong to the home and are shared by its profiles.

## Putting a version in the app you use

```bash
node scripts/stable.mjs status
```

```bash
node scripts/stable.mjs promote
```

```bash
node scripts/stable.mjs promote --apply
```

Without `--apply` nothing is written. With it, the command:

1. refuses while a chat is running (`--force` goes on), and asks again just before touching the app;
2. clones the commit (default: `dev`) into `~/.kybernos-stable/versions/<commit>`;
3. runs the full suite without cache (`--jobs 8`, still subject to local test admission) and the three repository
   checks on that clone. The suite is skipped only when a valid full-suite gate certificate from `dev-merge` covers
   the same commit, tree (`HEAD^{tree}`) and runtime (`node`, `platform`, `arch`), merged less than 24 h earlier: a
   certificate whose gate ran an impacted subset (`full:false`) is refused and the full suite runs. `dev-merge.mjs`
   writes it to the source repository's git common directory as `kybernos-gates/<sha>.json`. The three repository
   checks still run. `--fresh-gate` forces the full suite even when a valid certificate exists; `--no-gate` is
   refused. A failure stops the switch;
4. saves the profile and copies your data to `~/.kybernos-stable/backups/<stamp>` (on macOS an APFS clone: instant, no
   space taken until files change; readable by you only, since it holds your keys);
5. points `current` at the clone and the profile at `current`;
6. runs `dsh-lifecycle.mjs upgrade` only if the set of packages changed;
7. restarts DSH, then checks that it answers a signed-in request, that its plugins answer, and that no more entries
   fail to start than before. Any of these failing puts the previous version back.

`stage` is an explicit test of a new clone, so it always runs the full suite and does not use a certificate. The
certificate lifetime is `GATE_CERTIFICATE_TTL_MS` (24 h, in `scripts/worktree-governance.mjs`). The local admission
guard (`scripts/local-capacity.mjs`) may grant fewer workers than the requested `--jobs 8` (currently 2 for a heavy
ticket on macOS): the request is 8, the guard stays in charge.

## The menu-bar widget

On a Mac whose profile loads `kybernos-pulse`, `promote --apply` and `rollback --apply` end by building the menu-bar app (`packages/kybernos-pulse/helper`)
into `~/.kybernos-stable/pulse/` (again only when its sources changed) and starting it when it is not running. `node scripts/stable.mjs pulse` does only
that step. Before, the app was built by hand inside a version folder and nothing started it again after a promotion.

## Going back

```bash
node scripts/stable.mjs rollback
```

```bash
node scripts/stable.mjs rollback --apply
```

It restores the profile and the code that ran before the last promotion. **Your data stays as it is.** If a version
changed a data format and the older one cannot read it, the copy made before the promotion is in the backup folder
named by the command; restoring it loses everything done since, so it is done by hand.

## Restarting

Run updates from Maintenance (its independent runner survives the restart), or use an external
terminal for promotion or rollback. A hosted chat can inspect status and run previews, but the CLI
refuses `promote --apply` and `rollback --apply` when `DSH_SESSION_ID` is set, even with `--force`.
Otherwise the chat can disappear between switching the version and recording the health check.
If interrupted, compare the live link with the recorded version and verify the backup before any retry.

Starting DSH depends on the machine (a login item, a terminal, keys held in the environment), so the command does not
guess. It runs `~/.kybernos-stable/restart` when that file is executable. Without it, `promote` puts the version in
place and asks you to restart, and nothing is checked.

On macOS, `scripts/stable-restart-dsh.py` is the program to use (copy it beside `restart`, which runs
`python3 -I "$(dirname "$0")/restart-dsh.py" --apply`). A `dsh web` started on its own is restarted with the same binary,
arguments, environment and logs. A `dsh web` started by the Kybernos app (its parent is a `.app`) is restarted by
quitting the app and opening it again (2026-12-08: before that, every « Update and restart » of an app-started copy failed
and went back). If somebody opened the app again while the old server was stopping, that window has no server: the
program closes it before opening the app, and closes and opens it once more when no server came after 30 s (R25-05,
2026-12-25). A fix to this file reaches the promoted app only when the copy beside `restart` is replaced. Without
`--apply` it only says what it would do.

The page's « Update and restart » never cuts a running chat on its own: it names them and offers « Stop these chats and
update », which sends `force` (the promote then runs with `--force`; the chats stop where they are, their history stays).

## The development install

```bash
scripts/dev-instance.sh start
```

```bash
scripts/dev-instance.sh open
```

`open` requires Google Chrome and Python Playwright (`python3 -E -c 'import playwright'`).
Each invocation opens a fresh, disposable Chrome session. Leave the command running until you close
the windows, or press Ctrl+C. This does not stop the dev server. There is no default-browser fallback:
cookies on the same host are shared across ports. Do not copy the sign-in link into your daily profile.
Use this command for acceptance work, not the desktop launcher with a custom port: the desktop launcher
opens the default browser. Test isolation with `python3 -E -B scripts/sandbox/test_isolated_browser.py`.

```bash
scripts/dev-instance.sh stop
```

It is the [test sandbox](live-testing.md) under a fixed folder, with no auto-stop. It starts with no model key and no
account: add a test key in its own Settings. Having no data of yours, it runs none of your automations and answers none
of your messaging channels. `scripts/dev-instance.sh refresh` rebuilds its profile after a package was added or removed.

## Rules

- A merge into `dev` does not change the app you use. Promoting is a decision of its owner.
- Work in progress is looked at on the development install, never on `3080`: the app you use does not load it.
- Commands that write the real profile (`kybernos-update`, `dsh-lifecycle.mjs satellites`) are run **from
  `~/.kybernos-stable/current`**. Run from a development checkout, they link the app you use back to code being edited.
- `~/.kybernos-stable/versions/` is never edited. A fix goes to `dev`, then is promoted.
- When DSH itself changes (an engine update), try it on the development install first.
