# Workspace environments

An environment says how a cloud computer works on a workspace: which of the person's cloud computers, which GitHub repositories and from which branch,
which parts of the workspace's context go along, plain variables, a setup script. It is a recipe, not a machine.

| Piece | Where |
|---|---|
| Store, checks, and the text sent with a task | `packages/kybernos-plugin/workspace-environments.mjs`, `<DSH home>/kybernos/workspace-environments.json` (0600) |
| Route | `GET` and `POST /kybernos/workspace-environments` (`op`: `save`, `remove`, `choose`), same guards as the other workspace routes plus the signed session |
| Seam for the cloud bundle | `globalThis[Symbol.for('kybernos.workspaceEnvironments')]`: `forSession(sessionId)`, `briefOf(sessionId, environmentId)` |
| The tab | `sources/kybernos-plugin-client/14j-workspace-environment.js` |
| Default place of the workspace's chats | the Execution card of the Devices tab, `packages/kybernos-multi-device/client.js` |
| Place of one chat | « Works on » in the composer's panel; each environment is a place named `env:<id>` ([composer-panel.md](composer-panel.md)) |
| When the computer is awake, its network | `packages/kybernos-cloud/computer-settings.mjs`, `GET /kybernos-cloud/computers/settings`, `POST …/settings/set` |

## Where a chat works

`choiceInWorkspace` (`packages/kybernos-cloud/computer-turn.mjs`) decides, on every read:

1. The chat chose a place: it is kept. In an environment, the computer is the one the environment names **now**. An environment that was deleted leaves its computer.
2. The chat chose nothing: the default environment when the person turned « Kybernos hosted » on for the workspace, else this computer.

In a workspace whose chats work in the cloud, « this computer » is a choice and is stored (`{ "mode": "local" }`). Deleting the default environment brings the chats back
to this computer: work never moves to another environment by itself.

## What goes with a task

`cloud_computer_task` adds the text of the environment after the mission: clone from the chosen branch into a new folder, work on a new `kaby/…` branch, never merge, push the
branch or hand back a patch; the variables, quoted for a shell; the setup script; the instructions and the notes, read from their own stores at that moment. What the
person wrote in it passes the same rule as the mission (`kybernos/work-location`) before anything leaves the machine.

## Which requests go there

Kaby's work rules (`packages/kybernos-auto/work-strategy.mjs`) keep almost every request that speaks of a repo or a file on this computer. In a chat whose environment holds
repositories they are wider (`codePlacement`): the person named the code and the computer, so a code request goes there, in Cloud and in Hybrid. Still on this computer:
planning, « yourself », an explicit « on this Mac » or « no cloud », medical, legal and financial matter, passwords and keys, private matter, a path of this machine, a request with
attachments, and all of it when a privacy setting (private, Europe, zero retention, local or free only) is on. Taking the environment away takes this permission away at once.

These are instructions to the agent on the computer, not a sandbox: the server does not enforce the branch rule. Protect the base branch on GitHub where it matters.

## Limits

- Being awake and the network belong to the **whole computer**. The tab says so, sends only what changed, and a new network starts the computer again.
- A variable is plain text the agent reads. Names and values that look like secrets are refused: they belong in the Vault.
- The computer has no GitHub credential of its own: a private repository needs an access already set up there.
- Documents and local folders are not sent. A task lasts 10 minutes at most, setup included.
- « One per task » (a new machine for each task) is shown greyed: the server has no such machine yet.
