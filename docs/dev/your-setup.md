# « Your setup »: copying what a computer holds

Settings › My account › « Your setup ». Agent teams, skills, lessons and instructions, workspaces, databases, automations and the AI routing choices go from one computer of the account
to another, or into a `.kybernos` file. One copy, asked for by the person: nothing is kept in step afterwards. (« Export my data », just above it, is what the account's SERVER holds.)

## The files

| File (`packages/kybernos-cloud/`) | What it does |
| --- | --- |
| `setup-pack.mjs` | The file: header, manifest, compressed files, a digest of each; sealed with a passphrase (scrypt, AES-256-GCM) when there is one. 500 MB at most |
| `setup-store.mjs` | What is taken, how it is put in place, how it is taken back |
| `setup-host.mjs` | The jobs and the routes: a file, a direct copy, a look inside a cloud computer, an undo |
| `computer-turn.mjs`, `runJob` | Sends a job to a cloud computer through the mission files and dispatch of the server |
| `client.js`, `useSetup` | The section and its steps |
| `services/computer-image/runner.mjs`, `runSetup` | On the cloud computer: hands the job to the plugin, never to a model |

## The rules

- **An allow-list.** What is not named in `setup-store.mjs` stays: chats, goals, the files of a workspace, the vault, connections, local models. Each stay is said on the page.
- **No secret.** A file or an automation that looks like it holds a key is left out and listed.
- **Nothing overwritten.** The same thing is recognised and skipped; two things with one name are both kept. A database changed on both sides becomes two. A database changed at its source
  after a first copy arrives as a second one.
- **Automations arrive paused, and at `draft` in the certification gate.** « Run on X » at the end of a copy is the « Run on » of the Automations page: `cloud-link` first (it asks this
  computer's gate), then the publish. The copy already over there is known by `published.ref`, is replaced, and leaves its draft record.
- **It can be taken back.** A safety copy is made first, each change is written to a journal before the next, a failure half way takes everything back, and « Undo » keeps what the person
  changed since. After a restart, an unfinished import is taken back (`recover`).

## The direct copy

The page's computer drives it. Parts of 24 MB go up as mission files (kept encrypted by the server, deleted once taken), with a message whose only line is `[kybernos-setup …]`. The runner
sees that line in a turn that comes from the person's own app, and calls `POST /kybernos-cloud/setup/job` with the computer's token. A chat cannot send such a line: `run` refuses any mission
that starts with `[kybernos-`. A computer says it can do this with the capability `setup`; without it the page says that it needs its next update.

From one cloud computer to another the files pass through the computer the page is on, so it must stay on.

No server change is needed.

## Tests

`test-setup-pack.mjs`, `test-setup-store.mjs`, `test-setup-host.mjs`, `test-computer-turn.mjs`, and `services/computer-image/runner.test.mjs`.
