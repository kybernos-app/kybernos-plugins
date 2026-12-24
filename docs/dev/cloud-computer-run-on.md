# Running a chat on the Cloud Computer — what exists, what does not

> **Status (2026-12-10).** Steps 2, 3 and 4 below are built in this repository's `dev` (e4686d5e): `kybernos-cloud/mission-files.mjs` and
> `mission-transfer.mjs` (step 2), `kybernos-cloud/cloud-tasks.mjs`, a thread per task and up to `KYBERNOS_RUNNER_PARALLEL` (default 3) turns
> on the computer (step 3), `team-pack.mjs` and `POST /kybernos-cloud/computer/team-task` (step 4, built 2026-12-09). Server side, in the
> server's `dev` (read at `78d040c6`): the dispatch's `origin: "desktop"` (`hosted/routes.ts`), the mission files (`computers/mission-files.ts`,
> `computers/routes-mission-files.ts`, migration `0125_mission_files.sql`) and the per-computer ceiling `computers_max_in_flight_per_computer`
> (default 3, `billing/settings.ts`). Whether these are deployed on Fly dev or prod: not checked.

> 2026-11-23: the E2B plugin (`kybernos-computers`) named below was removed (2 uses in 1,094 chats). Its code is in the tag `archive/kybernos-computers-avant-suppression`. Where this note compares with « E2B », read it as history; the cloud plugin's own menu is the only one left.

> 2026-12-19: `kybernos-remote-computers` (the company's own servers, E2B or OpenSandbox) raises `window.__KB_ENV_SELECTOR__` while a server is connected: its menu then lists this machine, these
> servers and the cloud computers, and the cloud plugin's own menu steps aside. With no server connected, nothing changes. See `remote-computers.md`.

> 2026-12-24: the choice moved into the composer's one panel (`composer-panel.md`): « Works on » replaces this plugin's button, which stays mounted and hidden, and lends its state and its writes.
> A task sent to a computer now uses the chat's own model when it is a Kybernos Cloud one (`computerTaskModel`), else the fast one as before.

The new-chat page shows the Cloud Computer and can wake it, put it to sleep and open it (`/kybernos-cloud/computer/{resume,suspend,open}`).
Since 2026-11-03 the composer's environment menu also lists the person's cloud computers and **lets them choose one, like E2B** (see « How it is built » below):
the chat stays a local session, and the agent hands missions to that computer. Checked on 2026-10-15 in the server's code (`kybernos-server`, ADR 0052 and 0053); re-checked on 2026-10-24 against its `origin/dev` and on 2026-11-03: what moved is marked below.

## What exists

| Door | What it runs | Who can start it |
|---|---|---|
| Telegram | a **turn** addressed to the person's Home computer: the channels module calls `hosted.dispatch(userId, kyberId, { threadId, message, clientTurnId, computerId, source: 'telegram' })`; the computer's runner takes the job (`services/computer-image/runner.mjs`), its own DSH answers, the answer goes back to the chat | the person, in the bot's chat; **behind the owner's switch `channel_computer_turns_enabled`** (0 by default) |
| Schedule | an automation already on the computer (`tasks.json`), at its time | nobody; the platform wakes the computer (`next_wake_at`) |
| Webhook | designed (ADR 0052), **not served yet**: the console mints the URL `POST /v1/hooks/{hook_id}?secret=…`, but no server route answers it (2026-10-24). The receiver on the computer, `/kybernos/hooks`, exists: it runs **an existing automation** with the event appended to its prompt | whoever holds the secret, once the ingress is served |
| Page | the computer's own DSH, opened by a single-use ticket (`POST …/computers/{id}/ticket`) | who may open it (its owner; owners and admins when its access allows) |

Since 2026-10-15 the public dispatch route takes a computer: `POST /v1/kybers/{id}/threads/dispatch` (`hosted/routes.ts`) accepts an optional
`computer_id` besides `thread_id`, `message`, `client_turn_id`, `model`, passes it to the service as `computerId` (which checks
`computerServes(userId, workspaceId, computerId)` and runs the turn on that computer instead of a platform runner), and answers
`computer_unavailable` for one that is not the person's or cannot take a turn.

## What does not exist

- **No route on `origin/dev` writes to a computer's `tasks.json`.** The outbox (`PUT/GET /v1/workspaces/{id}/computers/{id}/tasks`) is on
  the pushed branch `feature/computers-page-and-outbox`, not merged. An automation exists on a computer because the person made it in its page.
  (2026-12-10: no longer true. The outbox `/v1/workspaces/{workspaceId}/computers/{computerId}/tasks` and the computer's
  `GET /v1/computer/tasks/pending` are in the server's `dev` 78d040c6; the image's reporter fetches the pending definitions and hands each to
  the plugin's `POST /kybernos/tasks/apply`.)
- **DSH has no server-side conversation.** The route works on a *thread* (« one of your conversations with this kyber »); a DSH chat is a local
  session.

So a DSH chat cannot be *moved* to the Cloud Computer (its messages are not a server thread). What can be done is to hand it **missions**: each one is a message of
the person's own Kaby conversation, addressed to the chosen computer. That is what is built.

## The smallest change (2026-10-15 plan: step 1 done; its steps 2 to 4 were replaced by « How it is built » below)

1. **Server** (done 2026-10-15): an optional `computer_id` in the body of `POST /v1/kybers/{id}/threads/dispatch`, passed to `service.dispatch` as `computerId`.
   Everything else is the path Telegram already uses: the same job, the same tool gate, the same approvals, the same owner switch.
2. **DSH host** (`kybernos-cloud`): `POST /kybernos-cloud/computer/turn` — strict same origin, the body is the prompt only; the host finds
   the Home computer (as for wake, sleep and open), keeps one thread with the person's kyber for this, dispatches, and relays the answer
   by reading the thread, bounded.
3. **DSH page**: the option becomes selectable when the computer is awake or asleep (a wake is part of the turn). The turn is sent from the
   composer and its answer is shown as the answer of another machine; it does not make a local session.
4. **Decisions that are the owner's**: whether such a turn counts against the run hours or the budget (ADR 0052 § 23); whether it is
   offered on every plan; what an approval looks like when the person is in DSH rather than in Telegram; and the owner's switch itself.

## How it is built (2026-11-03): the E2B way, because no plugin can take over « Enter »

The engine gives a plugin no way to divert what is typed in the composer (checked in 0.2.2-alpha.2, `dsh-client-ui-conversation`): the submit is *adjudication* (a `/` line goes to
the input-trigger sources) and then the *default sink*, which the hub owns. So nothing here pretends to turn « Enter » into « send to that computer ». The E2B selector shows
the way, and the cloud computer follows it:

- **The menu** (`kybernos-computers/client.js`, `EnvSelector`): one row per cloud computer of the person (the list the Automations page draws, `GET /kybernos-cloud/computers`),
  with its state in words; awake or asleep can be chosen (the server wakes a sleeping one for the task), one being set up or off cannot. Choosing a row stores it in the host;
  choosing « This machine » or E2B clears it, and choosing a cloud computer puts E2B off. A computer that left the list clears the choice.
- **Without the E2B plugin** (`kybernos-cloud/client.js`, `RunOn`, composer slot order 61): the cloud plugin draws the same menu with « This machine » and the cloud computers only, so the choice does not depend on
  E2B being enabled. Where the E2B menu is up it raises `window.__KB_ENV_SELECTOR__` (and the event `kybernos-env-selector`), and the cloud menu draws nothing: never two buttons.
- **The choice** (`kybernos-cloud/index.js`): `GET /kybernos-cloud/computer/target` and `POST /kybernos-cloud/computer/target/set` (`{ computer_id, name }`, or `{ computer_id: null }`),
  kept in `kybernos-cloud-computer.json` in the DSH home (mode 0600). The write needs the same session cookie and origin as every write of the bundle.
- **The prompt section** `kybernos:cloud-computer-target` (order 8710, after E2B's 8700): empty while nothing is chosen, so a chat that never chose one is unchanged. Chosen, it
  tells the agent where the person wants their work done and to use the tool below, unless the person says otherwise or the work only touches files on this machine.
- **The tool** `cloud_computer_task` (`kybernos-cloud/computer-turn.mjs`): one parameter, the mission (the model never names a computer, the person chose it). It reads Kaby's
  conversation (`GET /v1/me/kyby`), dispatches `POST /v1/kybers/{kyber_id}/threads/dispatch` with the `computer_id` and a fresh `client_turn_id`, and reads the answer back from
  `GET /v1/threads/{thread_id}/messages?after=<position>` for about two minutes. A task still running is said so (« its answer will arrive in your Kaby conversation ») and is
  never sent twice.
- **The model**: the server asks for one (`model_required`) when Kaby's crew names none, and Kaby's has none. The host sends a fast, inexpensive model of the account's own list
  (`computerTaskModel` in `kybernos-cloud/index.js`: `deepseek-v4.1-flash`, else `claude-haiku-5.5`, else the first of the list; an older model such as `gpt-4.1-mini` is never preferred). Found by the first live try on 2026-11-03.
- **One conversation, one task at a time**: a hosted turn goes into Kaby's single conversation (`GET /v1/me/kyby`, there is no route to make another thread), and the server refuses a
  second one while a job of that thread waits (`turn_pending`), whoever sent it (Telegram included).
- **Refusals in words**: `extra_cap_exhausted` (the member's extra budget, kybernos-server ADR 0066), `insufficient_quota`, `feature_not_in_plan`, `computer_unavailable`, `turn_pending`,
  `personal_workspace`, `rate_limited`, `hosted_busy`, `queue_full`. The server decides everything that is a decision (plan, budget, extra budget, waking); the host carries and bounds.

- **A beta for paid plans** (owner, 2026-12-08): every cloud row of the menu carries a « Beta » badge, and is greyed with « Available with a subscription » unless the host says the
  account's plan is paid (`paid` of `GET /kybernos-cloud/computer/target`: the personal space's plan, `GET /v1/workspaces/{id}/plan`; `free` — the trial included —, `none` and a
  `trialing` subscription are not paid). The host refuses the choice (`abonnement_requis`) and the tool sends nothing unless the plan is known to be paid: the server does not refuse a
  free plan by itself (its feature `hosted_runs` is in every plan until an owner publishes one without it). The menu shows as soon as the person has a cloud computer; from 2026-12-04
  to 12-08 it only showed once a computer was already the target, which nothing else could set, so nobody could reach it.

- **Approvals, the « mixed » rule** (owner, 2026-12-08): a mission sent from Kybernos carries `origin: "desktop"` in the dispatch (written on kybernos-server branch `feature/desktop-origin`,
  now in the server's `dev`; deployment not checked: an older server drops the field and the computer asks as for the phone app). The computer then runs its own commands, files, memory, skills and sub-agents with
  no question; what leaves it (connected apps, e-mail, payments, publishing, `mcp__*`) asks, as for Kaby's own turns (`isMixedTurn` of the host gate, channel `desktop` in the image's
  runner). The question waits on the server (`GET /v1/me/approvals`); a card above the message box (`KbComputerAsk`, routes `/kybernos-cloud/computer/approvals[/decide]`) shows the
  chosen computer's questions with Allow, Allow for the whole mission and Deny. The tool's « still working » answer says when a question waits.

## Step 2 — the mission package (design 2026-12-08, built: see « Built » below)

Today `cloud_computer_task` sends one line of text. The computer sees neither the chat it came from nor any file, so the person has to retell everything.
Step 2 sends a **package**: the mission, a short summary of the local chat, and files, then brings back the files the computer made.

**What goes.**
- `mission`: as today.
- `context`: the agent writes at most 2,000 characters summing up what the chat already settled. The tool asks for it, and the host clips it.
- `files`: paths inside the chat's workspace folders, which the agent picks when the person names or attaches them. Each file is read by the host, never by the model.
- Refused, and named in the chat: a path outside the workspace, a symbolic link that leads out, a folder (zip it first), and a secret-looking file. Secret-looking means `.env*`, `*.pem`, `*.key`, `id_rsa*`/`id_ed25519*`, `*.tfvars`, `*credentials*`, `*.p12`/`*.pfx`, `.npmrc`/`.pypirc`/`.netrc`, plus any text file in which the existing secret scan finds a key.
- The tool answers « sent: a, b; left here: .env (secret), x (outside the folder) », so the chat always says what was left out.

**Limits (proposed).** 25 MB a file, 100 MB a mission, 20 files. Files are kept 7 days at most, and deleted as soon as the computer has fetched them.
The server has no object storage: bytes live in Postgres like artifacts (`BlobStore`). So 100 MB is a ceiling, not a target. A bucket would plug in behind the same three verbs.

**How it travels (server, new tables `mission_files`).**
1. The host uploads each file to `POST /v1/kybers/{id}/mission-files`, in slices.
2. The server encrypts each file with a key of the platform's keyring (AES-256-GCM, one data key per file), answers an id, and stores it with its owner, size, sha256 and an expiry.
3. The dispatch carries `file_ids`. The server checks they are the person's, not yet sent, not expired, and puts them in the job context.
4. On the computer, the runner fetches each file with its computer token (`GET /v1/computer/mission-files/{id}`) into `<work folder>/missions/<job>/in/`, checks the sha256, and then the server deletes the bytes.
5. The prompt line tells the agent where the files are.

**How results come back.**
- What the agent writes under `<work folder>/missions/<job>/out/` is uploaded by the runner after the turn, within the same limits and the same secret filter. That is the outbox: kept 7 days, deleted once the host has fetched it.
- The answer lists the files. The local tool, or the next look at the thread for a mission over 2 min, downloads them into the chat's Créations folder (`Créations/cloud/<date>-<mission>/`) and says where they are.

**Built (plugins side, branch `claude/cloud-delegation-step2`).**
- `mission-files.mjs`: what may travel. It is shared byte for byte with the image.
- `mission-transfer.mjs`: up, back, withdrawing the files of a refused dispatch, and a look every minute for a mission that answered late.
- `cloud_computer_task`: gains `context` and `files`. The answer says `files_sent`, `files_left_here` (with the reason) and `files_back`.
- The runner: `receiveMission` and `sendBack`, plus a line in the prompt saying where the files are.
- The server side was kybernos-server branch `feature/mission-files`; it is now in the server's `dev` (migration `0125_mission_files.sql`).
- A restart forgets which missions still owe files. Those files wait on the server and expire after 7 days.

**Not in step 2.**
- Folders synced both ways.
- Files bigger than 25 MB.
- A file picker of its own: the existing attach and @-file of the composer are what the person uses.
- Telegram attachments (already handled elsewhere).

**Tests.**
- Host: package building, secret filter, path escape, limits, the « left here » wording.
- Server: upload, encryption at rest (bytes in the DB differ from the file), ownership, expiry sweep, delete-after-fetch, computer download only for its own job.
- Image: runner fetch with sha256 check, out/ upload.
- A local play script runs the whole loop against a local server.

First live run, 2026-12-08 (Fly dev, a sandbox DSH, a free trial account whose budget was used up): the local agent (free model) called `cloud_computer_task`, the server refused with
`insufficient_quota` before waking the computer, and the refusal came back in words. A run that the computer actually answers was not made: no paid test account had a computer.

What is **not** known: the public dispatch with a `computer_id` is not behind the owner's switch `channel_computer_turns_enabled` (that one is read by the messenger module only, `channels/service.ts`;
the hosted service checks the plan's `feature_not_in_plan` and `computerServes`). Read in the code on 2026-11-03, **not run against a real server and computer**: the first live turn is the check. Not built: sending
a document to the computer (the dispatch carries text only; a document needs a server feature).

Rejected: a webhook automation seeded on the image to run « whatever the event says » — it turns the event into instructions, which is
what the webhook prompt is built to prevent (`kbHookPrompt`), and the hook secret would have to be kept on this computer.

## Step 3 — several cloud tasks at once, and a panel (design 2026-12-08, built: `cloud-tasks.mjs`, `KYBERNOS_RUNNER_PARALLEL`)

Today every mission goes into the person's one Kaby thread, and the server lets a thread hold only one turn at a time (`jobs_turn_pending_uq`).
A second mission sent while the first runs is refused with `turn_pending`. The computer's runner also claims one job at a time. Step 3 lifts both limits and shows the tasks.

**One thread per task (plugin, no new server route).** `cloud_computer_task` creates a thread first (`POST /v1/threads`, with the person's kyber and the title « ☁ <mission, 60 characters> »), then dispatches into it.
- The task id is the job id. The thread is where its answer lands.
- The person's Kaby thread no longer fills up with missions.

**Several turns on the computer (image).**
- The runner claims up to `KYBERNOS_RUNNER_PARALLEL` jobs (default 3).
- Each job runs in its own DSH session, exactly as today, in a loop of its own. A job's stop or lease loss touches only that job.

**Server: computer turns count apart.**
- A turn addressed to the person's own computer runs on their machine, not on the platform. It stops counting toward `hosted_max_in_flight_per_user` (2).
- It gets its own limit instead, `computers_max_in_flight_per_computer` (the name in the server's code), default 3, an owner setting like the others. Past it the answer is `computer_busy`, said in words by the tool.
- This is the only server change. It is in the server's `dev` (78d040c6); deployment not checked.

**The panel « Tâches dans le cloud » (plugin).** It is a card above the composer, the same slot as the approval card. It shows while a task is running or finished in the last hour, collapsed to one line (« 2 tâches dans le cloud · 1 en cours »).
- **Opened, each task shows:**
  - its title;
  - its state (en attente, en cours, terminée, échouée, arrêtée) and how long it has been running;
  - its last steps, read from `GET /v1/workspaces/{ws}/runner/jobs/{id}/events`;
  - the files that came back, each opening in Créations.
- **« Arrêter »** calls `POST /v1/workspaces/{ws}/runner/jobs/{id}/cancel`. The runner already stops the DSH session on a cancel.
- **At the end**, the card says so in words. A system banner appears if the person allowed notifications in the browser (the same permission as Pulse, never asked from here). The answer is added to the chat that sent the task, the next time that chat is open.
- **Where the list lives:** in the host's memory, which is already where pending file returns are kept (20 tasks, 24 h), and in a small file in the profile so that a restart keeps it. The host polls a task only while it is not finished: every 10 s while the panel is open, otherwise every 60 s.

**Not in step 3:** tasks of team computers, a « reprendre » button, and a full page of past tasks (the threads already keep them).

**Tests.**
- The tool creates a thread and dispatches into it; two missions in a row both go out.
- `computer_busy` is said in words.
- The runner runs 3 jobs side by side and a cancel stops only its own.
- Server: a computer turn does not count as a hosted turn, and the 4th is refused.
- The panel renders, « Arrêter » calls cancel, and the end is announced once.

## Step 4 — an AI Agent Team on the cloud computer (design 2026-12-08, BUILT 2026-12-09, now in `dev`; deployment not checked)

**What exists today** (read 2026-12-08):
- **The team.** An AI Agent Team is a folder `<DSH home>/kybers/<id>/` with a `kyber.yml`: its roles (prompt, provider/model, tools), topology and stages, budget, `skills:`.
- **How it runs.** The chat's agent is the team lead and starts one teammate per role (`spawn_teammate`, named `<team>-<role>`). Teammates are separate sessions and run side by side. The rules are in the `kyber-*` skills of the person's profile.
- **Per-role model.** It is the role's own model; AI Routing can switch it on a teammate's first step.
- **Billing.** There is none per role: everything goes to the space of the DSH that runs it. The Journal shows each member's cost after the run.
- **The cloud computer has none of this.** Its profile is the install seed: no `kybers/`, no `kyber-*` skills, no `kyber` preset.
- **Missions are always Kaby's.** `cloud_computer_task` always dispatches to Kaby's server kyber, and no route copies a local team to the server.
- **Steps.** They carry `{agent, who}`, where `who` is « Agent n », never a role name.

**1. How the team reaches the computer: with the mission, every time (no background sync).**
- When a mission names a team, the plugin packs the team folder: `kyber.yml`, plus the skills its `skills:` list names that live in the person's profile.
  - It sends the pack as one more mission file (step 2's encrypted `mission_files`, 7 days at most), with its content hash.
  - Portraits, `.kyber-ui.json` drafts and `.active/` are left out.
  - A file that looks secret is refused by the step 2 filter, as today.
- On the computer, the plugin unpacks it into `<computer DSH home>/kybers/<id>/` before the turn starts. It replaces an older copy only when the hash differs.
  - The computer keeps that copy, so a later mission with the same hash sends only the hash.
  - An edit made on the computer is not sent back: the person's own Kybernos is the only source.
- **The image** gains the three `kyber-*` skills (brought into this repo first: today they live only in the owner's profile) and the `kyber` preset. This needs a new computer image, not a server change.

**2. How a mission names a team.**
- **From the chat (« Run on » a cloud computer).** When the chat has an active team, the mission carries it. The tool gains an optional `team`, which can only be one of the person's own team ids (the roster). The model never invents one.
- **From the Agent Team page.** A « Run in the cloud » button on the team's sheet opens a short box: the mission, the files, which computer. It sends the same dispatch.
- **From an automation: not in step 4.** Automations have no team field today (`04-agent-teams-seam-load.js:465`), and an automation published to a computer carries only its prompt. Naming the team in the prompt keeps working once the team is on the computer.

**3. How the roles run there.**
- The turn's session starts with the `kyber` preset and the team's roster. The prompt line says « you lead team X; start one teammate per role as its topology says ».
- **Side by side.** Roles run in parallel exactly as on the Mac (teammates are separate sessions of the same turn).
- **One place.** A team mission takes one of the computer's three places (step 3); a role is not a place.
- **Per-role model.** Each role uses its `kyber.yml` model through the computer's Kybernos route.
  - A role set to a provider whose key is only on the Mac (a personal key) falls back to the person's default Kybernos model.
  - The card says which roles fell back.
- **Billing.** Everything goes to the person's space, as any computer turn: there is no new money path. After the end, the card shows the cost per role, read from the Journal of the turn (display only).

**4. Progress per role in « Cloud tasks ».**
- On the computer, the step log names a teammate by its role. It reads `spawn_teammate`'s answer (`<team>-<role>`) and links the child session to it, so `who` becomes « Writer » instead of « Agent 2 ».
- The runner already carries `who` (60 characters) in the step event, so this needs no server change.
- **Opened, a team task shows one line per role:** its name, its state (working, waiting, done) and its last step in words.

**5. Approvals: the same mixed rule.**
- A teammate's call is attributed to the root turn (`turnRootOf`). So work on the computer runs at once, and what leaves it (connected apps, mail, publishing, shop, `mcp__*`) asks the person.
- The ask names the role that wants it (« Writer wants to send a mail »).
- The limits stay: 3 questions per turn, 5 minutes each.

**Server changes:** none needed. Optional later: a role field on usage rows, for a real per-role bill.

**Out of scope:** two-way team sync; the team's memory on the computer; teams of a human team space; automations bound to a team; Telegram or calls starting a team.

**Tests (when built):**
- the pack is made, refuses secrets, and is unpacked only when its hash changed;
- the tool refuses a team the person does not have;
- the step log maps a teammate to its role;
- the card groups the steps by role;
- the ask names the role;
- live: a 3-role team on a temporary computer, then the computer is deleted.

**Questions for Miled (with my recommendation):**
1. **The team goes with each mission** (recommended: always current, nothing to keep in sync), or a copy kept on the computer and updated when the team changes?
2. **Where to start a team in the cloud:** from the chat and from the team's sheet (recommended), automations later?
3. **A team mission counts as one task** among the three at once (recommended), or as many tasks as it has roles?
4. **A role whose model needs a personal key:** fall back to your default Kybernos model and say so (recommended), or refuse to send the mission?
5. **Cost per role:** shown in the card after the end (recommended, display only), or a real per-role bill (needs a server change)?

### Built (2026-12-09), with Miled's five choices

- **What travels.** `team-pack.mjs` (the same file in `packages/kybernos-cloud/` and `services/computer-image/`) packs `kybers/<id>/kyber.yml`, the team's own `skills/`, and the skills it names plus the three method skills; never `memory/`, `sessions/`, hidden files or a secret. The pack goes as a mission file only when its sha256 differs from what this computer last got (`kybernos/cloud-team-sent.json`); the first line of the message is `[kybernos-team id=… sha256=…]`.
- **On the computer.** The runner takes that line out, installs the pack under `$DSH_HOME/kybers/<id>/` (checked digest, only `team/` and `skills/<name>/` paths) and tells the lead the roles. A role of kind `lead` is the lead itself (Kaby); every other role is started with `subagent`, its `description` set to the role id (DSH 0.2.2-rc.1, the image's engine, has no `name` parameter; alpha.4 has one, and the lines ask for both). A team the computer does not hold is answered with `[kybernos-team-missing id=…]` and no turn runs; the Mac forgets its digest and sends the pack with the next mission.
- **Shown.** Each work line carries `who` (the role, from the sub-agent's catalog name or its descriptor label); the « Cloud tasks » card draws one line per role (the lead's lines are Kaby's). After the work the runner posts one `role_usage` line per role: the model and the tokens read from the engine's own events. Money per role is not computed (the server bills the whole task as before).
- **Asked.** A member's outward action asks with the role first: « writer: Publish a page on the internet at … ».
- **Mac-only model.** A role whose provider is not `kybernos` runs on the computer's default model, and the card and the answer say so.
- **Launch.** From a chat with the team active (`Run on` → the cloud computer), or « Run in the cloud » on the team's sheet (`POST /kybernos-cloud/computer/team-task`). A team task is one of the three parallel tasks.

Played on the real image, locally (2026-12-09, amd64 image on base `fe4266ed` = DSH 0.2.2-rc.1, emulated on arm64; stand-in platform and stand-in model): `node services/computer-image/play-team.mjs <image>` — 16/16: pack fetched, installed and kept out of the person's files; lead told the team and that it is the lead role; two roles started together and overlapping; work lines per role; the writer's `site_publish` asked « writer: … » while its shell command asked nothing; `role_usage` per role before the answer; job `done`; a second mission with no pack runs; an unknown team gets the missing line. Not played: a deployed computer, a real model choosing to follow the lead lines, alpha.4's `name` parameter on a computer.


## Tokens of a team mission (2026-12-09)

Measured on the real image (`play-team.mjs`, `SIZES=<file>`): every model call of a team mission carried 112 tool descriptions, about 131,000 characters (some 33,000 tokens), before the conversation itself.
Now the lead and its roles are offered the work tools only (`packages/kybernos-cloud/team-tools.mjs`, applied with `agent.ctx.tools.restrict` when each agent is created; the runner says `team: true`): 34 tools (42,000 characters) for the lead, 27 (33,000) for a role, which no longer starts other agents. The lead is told to brief each role whole, not to redo a role's work, to leave the computer once, and to wait 60 s between looks.
Live on P1 (dev), same team and mission (three linen suppliers, a report, a page put online): before 1,884,909 tokens in 4 min 38 s (lead 788,580, researcher 166,391, writer 929,938); after 336,675 in about 2 min (159,179 / 48,618 / 128,878) and 357,877 on a second run. At the model's list price ($0.20 per million read) that is about $0.38 before and $0.07 after, an upper bound (cached reads cost less).
Not done: a team whose `kyber.yml` needs the house's records (CRM, shop) does not get those tools on the computer yet; a `tools:` family in the team's file could lift them.
