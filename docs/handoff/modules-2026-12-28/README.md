# Modules on the new view: handoff, 2026-12-28

## Done
Apps, Workspaces, Creations, AI Providers & Models: coded, in local `dev`, installed on 3080 (`bec9ef0b`). Nothing is pushed.
Go back on 3080: `node scripts/stable.mjs rollback --apply` (previous version `89641c27`).
Not tried: the installed screens with real data, real subscriptions and keys, a phone.

## To do, in this order
1. Miled reviews three mockups. They are NOT approved yet and nothing of them is coded:
   - Automations: https://claude.ai/artifact/51eiQMt1VJ5rJBQmpzP6qy
   - Cloud & Computers: https://claude.ai/artifact/AUcVBQatcBFtTP4PWdmiqm
   - Vault: https://claude.ai/artifact/FHqd3mTdWWqdQi2VrJ7pst
   The links open only with Miled's account. The same pages and their sources are in the archive `modules-2026-12-28.zip` given to Miled (open `pages/<name>/index.html`; the module name, top left, switches the examples).
2. Once approved, code them on a branch. Start from the existing code, and copy how `packages/kybernos-db/screens/provs.js` and `14m-model-screens.js` do it:
   - Automations: `sources/kybernos-plugin-client/17-automations-page.js`, `18-team-automations.js`, `packages/kybernos-plugin/automation-*.mjs`
   - Cloud & Computers: `packages/kybernos-cloud` (`computers-view.mjs`, `computer-settings.mjs`, `gpu-route.mjs`), `kybernos-remote-computers`, `kybernos-phone-usb`, `kybernos-servers`
   - Vault: `packages/kybernos-vault/client.js`, rules in `docs/vault.md`
   After a change in `sources/`: `node scripts/client-parts.mjs build`.

## In the mockups but not in the app
- Automations: one list of all the runs with search; « always the same chat » in one click.
- Cloud & Computers: creating, resizing or deleting a computer or a GPU (kybernos-server only today); a member's request answered by an admin; budget by task. On premises nothing is created at Kybernos: the server shows only what it can create, else « Connect a server ».
- Vault: a payment approved from Home; reminders; the list of sites where Kaby's browser is signed in. From the linked phone the vault is read only and approves no payment.

## Miled's rules
- Start from the real screens. English and French in the code. Edit in place, by a click.
- One column, short pages, tabs when there is too much; no setting shown twice (Overview and Settings); help behind « i ».
- Six menu entries at most. Home: « Waiting for You », then two Kaby suggestions at most, which can be refused.
- Long lists: pages and search. Light, dark and phone. Never show a setting that does nothing.
- Kybernos plan models are shown in %, never in $. A model's health comes from its last use, never from an automatic test.
- Test with real clicks, side menu included.

## Before touching the Mac
- Installing on 3080 needs Miled's written approval naming the commit. It restarts the app and stops running chats.
- A commit on `dev` runs a hook that pushes to the backup and restarts the test server: use `git -c core.hooksPath=/dev/null`.
- Leave alone the uncommitted files of others and the `grid25` worktrees.
- Known unstable test: `test-learn-ops` (red in parallel, green alone).
