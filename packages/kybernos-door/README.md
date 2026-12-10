# Kaby MCP (`kybernos-door`)

Claude Code (or any MCP client) on **this computer** gives your Kaby a task and reads its answer. It is the same idea as the assistants'
door of the Kybernos server (`kaby_do`, [`docs/dev/mcp-kaby-contract.md`](../../docs/dev/mcp-kaby-contract.md)), without the cloud: the
task runs in **this** DSH, as a new conversation of your Kybernos, **put under "ask first"** before anything is sent to it, done by Kaby
itself in a folder of its own.

Off by default (Suite › Plugins). No engine patch: it is one plugin route and the engine's own services (`sessionController`,
`sessionPersistence`, `sessions`, `workspaceRegistry`, `jobs`, and `agentPresets` through the core plugin).

## Connect an assistant

The assistant must run **on this computer** (Claude Code, Codex, another that can add an MCP server). Claude Cowork and claude.ai work from the
cloud and cannot reach this computer: for them, use Kaby MCP with a cloud computer.

1. Switch the module on in Suite › Plugins and restart Kybernos. The plugin makes a secret token in your profile.
2. Open **Settings › Kaby MCP** (`client.js`). Press **Copy the message** and paste it into your assistant: it adds the MCP server with its own
   tools, so nothing here is specific to one assistant. The message carries the address and the PLACE of the token file, never the token.
3. The page says when an assistant has connected ("Last call 2 min ago", read from the last authenticated call).
4. Ask your assistant to have Kaby do something.

Doing it by hand is in the fold of the same page (a snippet for Claude Code, Codex and a generic JSON file, the address, a button that copies the
token without showing it, and a button that changes it). The same from a terminal: `node scripts/door-local.mjs` prints the Claude Code command
with the token in it (keep it to yourself); `--port N` if your Kybernos is not on 3080; `--check` asks the running door for its tools (it sends the header `x-kaby-check`, so the page does not count it as an assistant connecting);
`--rotate` makes a new token. The old token stops working at once (it is read again at every request).

The page's own routes (`setup.mjs`) are `GET /kybernos-door/setup`, `GET /kybernos-door/setup/tasks`, `POST /kybernos-door/setup/token` and
`POST /kybernos-door/setup/rotate`. They are for the page, not for assistants: each needs the right Origin and DSH's signed browser session (`session-guard.mjs`, the copy every
bundle that guards a write carries).

### The task journal (2026-12-09, commit c2c1229d)

`GET /kybernos-door/setup/tasks` answers `{ ok: true, items }`: the last 12 tasks given through the door (`JOURNAL_MAX`), drawn on the Kaby MCP page
and its Connect panel. Each item is made by `journal.mjs` (pure) from the door's own record, the task's session events, and Auto Mode's record
of that session (`<DSH home>/kybernos/routing-decisions.json`). It says: the first line of the request, the status (`done`, `running`, `waiting`,
`failed`, `stopped`, `unknown`), how the turn ended, a failure code, the models used with their steps and tokens (input, output, cache read),
the tools called by name (40 at most) and their count, and why Auto Mode picked the model (field, level, style) or why it did not. It never
carries the words of the answer nor a tool's arguments. The page prices the tokens from the models catalogue; a Kybernos model is shown as
counted by the plan, never priced. Same guard as the other page routes. Tested in `test-door.mjs`.

## The tools

| Tool | What it does |
|---|---|
| `kaby_do { task, idempotency_key?, wait_seconds? }` | starts a task (a new conversation in Kybernos) and waits up to `wait_seconds` (default 30, at most 45) for the answer |
| `kaby_do { task_id, wait_seconds? }` | comes back to a task: waits for it, starts nothing |
| `list_tasks { limit? }` | the tasks given through this door, most recent first, and whether each is still going |
| `kaby_stop { task_id }` | stops a task that is going: Kaby, the agents it started and its background jobs are stopped, what waits in their queues is removed, and the id then says `canceled`. A finished task is not touched; what a stopped task already did is not undone |

A task has a status: `done` (with its `answer`), `running` (call again with the `task_id`), `waiting_approval` or `waiting_answer` (Kaby is
asking you something on the Kybernos screen), `canceled` (after `kaby_stop`), or `failed` (with a `reason` code: `model_429`, `no_answer`, …).

`done` means nothing more will come: its conversation, its sub-agents and its background jobs (the engine's `jobs` registry) are quiet, and still
so a moment later. While only background work is left, the status stays `running` and carries the words said so far as `answer_so_far`; a job
that never ends keeps the task `running` until `kaby_stop`.

**Not followed:** a command Kaby leaves running by itself, detached with `&` or
typed in a terminal. The door cannot see it: the task can be `done` while it still runs, and `kaby_stop` does not end it. It stays held in the
folder like the rest of the task (checked on macOS with engine 0.2.3-alpha.2: its write outside the folder was refused).

## What a task can and cannot do

Connecting an assistant is the whole permission: nothing else has to be switched on or signed. A task is then held like this.

- **It has the same tools whatever your chats use.** The conversation is opened with the preset **Kaby MCP**, which the core plugin
  (`kybernos-plugin`, `door-preset.mjs`) makes from the engine's « Standard » by a closed list: shell, file tools, background jobs, web search,
  skills, a to-do list, and Kaby's own sub-agents. Not given: planning work for later, goals, workflows, code that runs inside Kybernos, and
  plugin management. The preset appears in the preset picker once the door has been used, and stays there (past conversations carry its id).
  If the engine cannot give it, the task opens with your own default preset, under the same rules.
- **It stays with Kaby.** The outside workers (`subagent_claude_code`, `subagent_codex`, any other `subagent_*` that is not Kaby's own) are
  refused to it and to its sub-agents, and the "delegate to the worker chosen in the Composer" order is not given to it. Such a worker has its
  own permissions, which the rules below do not reach.
- **It works in a folder of its own**, `<DSH home>/kybernos/kaby-mcp` (the **Kaby MCP** space in your list), in Workspace Write: no card for
  what it writes there. Its commands and file tools cannot write elsewhere (the temporary folder aside) without your approval, and it cannot
  move to another folder. A conversation the engine opens anywhere else is not used.
- **What leaves the folder or the computer waits for you**, on the Kybernos screen, worded as "Task from an outside assistant": a connected app
  or MCP tool that may write, publishing or taking down a page or a dashboard, your shop, your cloud computer, a program that can act on the whole
  computer (computer use), a script the folder does not hold in (`workflow`), the plugins and a restart. This is a closed list (`door-gate.mjs` of
  `kybernos-plugin`): a new tool that acts outside the folder has to be added to it.
- **It cannot approve anything.** The door only reads that a task is waiting. In a sub-agent, which the engine never lets ask, such a step is
  refused.
- **After web content.** Once a task has searched or read the web, the Kybernos protection for that case (`kybernos-cloud`,
  `untrusted-turn.mjs`) asks before a command, a write outside the folder or a fetch of an address nobody gave. In a sub-agent that question is
  not refused: it waits on the screen, in the task's conversation, and the task says `waiting_approval` (`kybernos.connectorAsks`).
- **What the folder does not hold.** A task reads files and reaches the network as any chat with Kaby does, and it uses Kaby's own data:
  memory, lessons, tables, dashboards, commands and skills (which keep their own cards where they have one). That is the point of the door, and
  the reason it is off until you switch it on.
- **Always under "ask first".** Whatever your profile's default is (it may be one that never asks), the core plugin (`kybernos-plugin`) puts the
  session under the asking preset before the task is sent, through its `kybernos.askSessions` seam; if the seam is missing, or no preset asks for
  approval, the task is **not started** and the assistant is told `approvals_unavailable`.
- **These rules last as long as Kybernos runs.** After a restart, the conversation of an old task is an ordinary conversation of yours (still in
  its folder and in Workspace Write); an assistant can read it, never write to it.
- **The task text is yours, relayed.** It is sent as written, with nothing added.

## How it is fenced

An assistant has no browser session, so this route is open without DSH's own sign-in: older engines serve plugin routes before it, and since
engine 0.2.3 (which asks for a session by default) the route declares `auth: 'anonymous'`. Without that line the engine answers a plain
`unauthorized` before the door is reached. So the route is its own fence (`door-http.mjs`): the `Host` header must be this listener's own
loopback address (a DNS-rebinding page fails), there must be **no** `Origin` header (a browser always sends one; Claude Code sends none), and
the `Authorization: Bearer` token must match, compared in constant time. With no token on disk the door answers 503 and nothing else.
The route audit (`node scripts/audit-routes.mjs`) classes it `closed`, so it needs no entry in the route exceptions.

## What it stores, and where

`<DSH home>/kybernos/door/token` (the secret), `tasks.json` (task id → session, 200 tasks, 7 days) and `activity.json` (the time of the last call, nothing else): all `0600`, written atomically,
never fatal (a file that cannot be written means the task is not started, never a crash).

## Not built (said here so nobody assumes it)

- Starting one of your **automations** and reading a run (`run_automation`, `get_run`, `list_runs` of the server door): they need the
  assistant-callable seam of `docs/dev/mcp-kaby-contract.md`, which does not exist in this repository yet.
- A link from a task to the Kybernos Journal page. (The door's own task journal on the Kaby MCP page is built: see « The task journal » above.)
- A one-press button per assistant (Claude Code, Codex): each has its own command and changes it, so the pasted message is the way for now.
- A client other than one that sends `Authorization` headers; OAuth is the server door's, not this one's.

## Tests

`node test-door.mjs` (no DSH, no network beyond a loopback listener on a free port, and a temporary profile).
