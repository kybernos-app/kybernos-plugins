# `@local/kybernos-guard`

Deterministic Pass 1 security guard for DSH tools. Runs locally in the host process with zero LLM calls, < 2 ms latency, linear-time regexes only, and no engine patches.

## What it protects against

1. **Secret leaks (`tools/pre-execute`)**: blocks outbound tools (`web_fetch`, `mcp__*`, `connections_execute`, `browser_*`) and network shell commands (`curl`, `wget`, `scp`, `nc`…) containing API keys, tokens, private keys, or sensitive credential files (`.env`, `~/.ssh/id_*`, `~/.aws/credentials`).
2. **Destructive commands (`tools/pre-execute`)**:
   - **Hard block**: recursive root/home `rm -rf`, disk wipes (`mkfs`, `dd of=/dev/...`, `diskutil eraseDisk`), `curl|sh` / `wget|bash`, fork bombs, `chmod 777 /`, and self-tampering of `kybernos/guard/*`.
   - **Human confirmation (`{ kind: 'ask' }`)**: `git push --force`, `git reset --hard` / `git clean -fd`, SQL `DROP`/`TRUNCATE`, `sudo`, and recursive `rm -rf` inside a workspace.
3. **Protected writes (`tools/pre-execute`)**: blocks file-write tools targeting `~/.ssh`, `/etc`, `/System`, `/usr/bin`, or `kybernos/guard/*`.
4. **Prompt-injection defense (`tools/post-execute`)**: scans untrusted external tool outputs (`web_fetch`, `web_search`, `mcp__*`, `browser_*`) and attaches a structured `additionalContexts` warning when injection markers are detected.
5. **Browser tools (`tools/pre-execute`, Playwright MCP / Chrome DevTools MCP)**: refuses addresses that are not the public web (loopback in every spelling, private and link-local ranges, `169.254.169.254`, the app ports 3080/3098/3099, a short list of well-known loopback names; a pure rule, no DNS: a name that merely resolves to a private address is not seen); refuses reading cookies or stored tokens (script text or cookie/storage tools); asks before any code run in a page (`evaluate`, `run_code_unsafe`…), before changing sign-ins, before sending a file from disk (credential files refused) and before showing one request's headers.

## Computer use (Beta): `computer-guard.mjs`

The engine's `cua` tool on macOS. Unlike the rest of this package it **fails closed** (what is not recognised, or an error in the rules, is refused) and it ignores the mode (`audit` and `off` do not open it). It remembers the accessibility trees it saw go by, because a call names an element by a number only.

- **Several steps in one call**: `computer_do` (`computer-steps.mjs`), there only while the switch is on. Each step is an ordinary `cua` call, with every rule below. The first steps run while the model is still writing the call (`computer-stream.mjs`), and a request as plain as « scroll down » or « press Refresh in Notes » needs no model (`computer-instant.mjs`).
- **Never twice**: what was pressed or typed for a request is not done again by a later plan of the same request; when only the person can tell, a card asks them.
- **A plan, then an executor**: the chat's model sends the steps; each one is matched with the window (`computer-match.mjs`), done and checked without a model. A name that fits nothing goes to a small fast model (`computer-decide.mjs`), which may only pick one of the window's elements; a plan that fails goes back to the chat's model, twice at most. `computerDecisionModel` in the settings: empty = the fast model of the chat's own provider (`deepseek-v4.1-flash-fast` on OpenCode Go), else the chat's model; `off`; or `provider/model`.
- **A goal instead of steps**: a planner that sees the window writes the steps and they run as they are written; what sends, deletes, pays or confirms waits for the end of the plan. `computerPlannerModel`: empty = the chat's model, or `provider/model` (any provider set up in Kybernos: it then sees what that window says). Both are set through `POST /kybernos-guard/settings`; there is no page for them.
- **Recipes** (`computer-recipes.mjs`, `computerRecipes: false`): plans that worked, proposed again for the same request, application and version. Prepared, off.
- **Never shown**: what a password field holds (declared secure, or named so by its words, its identifier or the words before it) is taken out of every window reading, `cua` called directly included; while one can be read, no screenshot. A password shown as a plain sentence elsewhere is not recognised.
- **Refused**: programs (`cua_run_code`: their Node code can start `osascript` without any tool hook seeing it), any other Computer use driver, forbidden applications (password managers, Keychain, banks, System Settings, terminals and script runners, Kybernos itself) and sites (banks, payment, password vaults, the Kybernos page), password fields, typing when the focused field is not known or was read more than a minute ago, anything in a browser whose site cannot be read, and a task past 120 steps or 15 minutes (a new message of the person starts a new allowance).
- **Asked**: controls whose words send, delete, pay or confirm (about ten languages), Enter outside a search or address field, Cmd+Enter, Delete outside a text, clicks by coordinates, drags, held keys or buttons, a control with no name. With approvals off the engine turns these into refusals.
- **The keyboard is the person's**: nothing brings an application to the front (`activate`, `AXRaise`, the real mouse and keyboard are refused). When somebody else writes in a window Kaby works in, the task pauses until the person's next message, and the reading that shows those words is kept from the model. Two signs: a text field changed in a way Kaby did not cause, and the driver's own notice of a foreign key or click (it ends the turn before the next model call).
- **Not covered**: words typed into an empty field just after Kaby pressed something, when the driver cannot watch the keyboard either; words already in a window when a task starts; an application that activates itself when it is launched; `osascript` typed in a shell tool, and what a page's button really does behind an innocent label.

- **Limits**: 120 steps, 15 minutes and $2 a task (`computerMaxUsd`), helpers included. An approval card runs out after 3 minutes.
- **Stop**: `client.js` shows « Kaby is using your Mac » with a Stop button (or Control + Option + S); `GET /kybernos-guard/computer`, `POST /kybernos-guard/computer/stop` (the one write a phone may make here).
- **Shells**: while Computer use is on, commands that drive applications (`osascript`, `shortcuts run`, `automator`…) are refused, and writing such a script asks.

The driver's row waits for the guard (`inject: [computerGuard]`), so without it there is no Computer use at all. The profile rows are in [`docs/dev/computer-use/prototype.md`](../../docs/dev/computer-use/prototype.md).

## Host routes

Under `/kybernos-guard/`, behind the Host fence and Origin guard (`POST` also requires DSH's signed session cookie and a 16 KiB body cap):

| Route | Does |
| --- | --- |
| `GET /kybernos-guard/status` | current policy (`enforce` / `audit` / `off`, switches, `allowRules`) and aggregate counters |
| `GET /kybernos-guard/events?limit=100&kind=&action=` | recent sanitised audit events (metadata only — never raw secrets, commands, or content) |
| `POST /kybernos-guard/settings` | updates policy atomically in `$DSH_HOME/kybernos/guard/settings.json` (`0600`) |

## Host seam

Publishes read-only `globalThis[Symbol.for('kybernos.guard')]` (`{ version: 1, evaluatePreExecute, scanSecrets, scanCommand, scanPromptInjection, stats }`) for peer bundles.

## Tests

```bash
cd packages/kybernos-guard && node test-guard.mjs && node test-computer-guard.mjs && node test-computer-steps.mjs && node test-write-guard.mjs && node test-computer-client.mjs
```

## The vault

A tool call that names the vault folder, its key, the macOS Keychain item or helper, the key environment variable or Hands' socket is blocked (`self-protection`, not allow-listable): the vault is used through its own tools. It is a heuristic on the model's tool arguments, not a boundary (`packages/kybernos-vault/README.md`, « Honest limits »).
