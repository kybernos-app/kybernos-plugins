# kybernos-multi-device

Workspaces like Claude projects: a name, what to work on, and a **context** of several folders. A DSH workspace is a
directory and its path never changes, so that directory is always a private folder this bundle creates for the person under
`<Documents>/Kybernos/<name>`: Kaby's own folder (memory, plans, the files it makes). The folders the person picks are the
workspace's context, kept by the core bundle (`/kybernos/workspace-context`, `workspace-context.mjs`) and sent to Kaby with
each prompt; Kaby chooses which ones each sub-agent gets. No engine patch, nothing is copied anywhere.

It is a satellite: switch it off in the Suite and Create goes back to DSH's native folder chooser.

## What the user sees

- **One dialog, three entrances** (like Claude's « New project »): name, « What do you want to work on? » (the description),
  and Context with the folders of the other workspaces suggested. From the **Create** button of the Workspaces page, the
  sidebar **+**, and the empty-chat workspace picker. Name, description and context are applied once DSH has registered the
  workspace, whichever entrance created it.
- **Details tab of a workspace.** A *Context* section: the folders (first = default, « Set as default » on the others, in the create dialog too), a missing one shown
  with « Link… » (the path is replaced in the SAME workspace: threads and history stay), « Add a folder », and Kaby's own
  folder. An older workspace with no list yet shows its own directory as its one folder.
- **Settings** in the « … » menu of a workspace in the sidebar (`ctx.contextMenus`, target `workspace`): opens its page on
  the Details tab.
- **Devices tab.** What exists today for the phone (a live window on the computer, not a copy; every workspace; the computer
  must be on; no queue), then two cards side by side. *Execution*: where the chats of the workspace work when they chose
  nothing, this computer or one of the workspace's environments (kept by the core bundle, `/kybernos/workspace-environments`;
  the environments are made in the Environment tab). *Devices* (which device sees a workspace, and may send) is greyed: a
  preview, nothing in it changes anything. The core bundle draws the tab only when this bundle is there.

## How it works

| Piece | Where | Notes |
|---|---|---|
| `POST /kybernos-multi-device/private-folder` `{ name }` | `multi-device-host.mjs` | Takes a NAME, never a path. Refuses `/ \ : * ? " < > \|`, control characters, leading or trailing dots, Windows reserved names, more than 80 characters. Creates `<Documents>/Kybernos` then the leaf **without** `recursive`: an existing folder is a 409, never reused. Same-origin strict + Host fence. |
| `GET /kybernos-multi-device/status` | same | `{ root, rootDisplay }`: lets the page tell a private folder from another one. |
| `directoryFlow` slots, priority -1 | `client.js` | `conversation.hero.workspace.directoryFlow` and `sidebar.workspaces.directoryFlow` are `single` slots: a lower number renders first. If this component throws, the slot retires it and DSH's native occupant takes over. |
| `globalThis[Symbol.for('kybernos.multiDevice')]` | `client.js` | `choose()` → a path or `null`; `detailsExtras({ part, path, workspaceId, openEnvironments })` → the `folder` part (the Context section), or the `devices` body. The core bundle (`kybernos-plugin`) reads it and falls back to its old behaviour when it is absent or fails. |

Documents is `~/Documents`, or the answer of `xdg-user-dir DOCUMENTS` on Linux (ignored when it is `$HOME`). The
environment variable `KYBERNOS_DOCUMENTS_DIR` overrides it (tests, the sandbox).

## What it stores

Nothing of its own. The private folders are ordinary folders in Documents; deleting a workspace in DSH keeps them. The
context list lives in the core bundle's store, `<DSH home>/kybernos/workspace-context.json`.

## What it does not do (on purpose)

- Move a conversation to another folder: a session keeps the directory it started in; the context is how Kaby reaches the others.
- Choose which device sees a workspace: a preview only.

## Tests

```bash
cd packages/kybernos-multi-device && for t in test*.mjs; do node "$t" || exit 1; done
node scripts/test-route-hosts.mjs && node scripts/test-trusted-guards.mjs
```
