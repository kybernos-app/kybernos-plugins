# Running a chat on the Cloud Computer — what exists, what does not

> 2026-11-23: the E2B plugin (`kybernos-computers`) named below was removed (2 uses in 1,094 chats). Its code is in the tag `archive/kybernos-computers-avant-suppression`. Where this note compares with « E2B », read it as history; the cloud plugin's own menu is the only one left.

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
- **DSH has no server-side conversation.** The route works on a *thread* (« one of your conversations with this kyber »); a DSH chat is a local
  session.

So a DSH chat cannot be *moved* to the Cloud Computer (its messages are not a server thread). What can be done is to hand it **missions**: each one is a message of
the person's own Kaby conversation, addressed to the chosen computer. That is what is built.

## The smallest change (step 1 done, steps 2 to 4 not built)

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

- **Approvals, the « mixed » rule** (owner, 2026-12-08): a mission sent from Kybernos carries `origin: "desktop"` in the dispatch (kybernos-server branch `feature/desktop-origin`,
  not deployed yet: an older server drops the field and the computer asks as for the phone app). The computer then runs its own commands, files, memory, skills and sub-agents with
  no question; what leaves it (connected apps, e-mail, payments, publishing, `mcp__*`) asks, as for Kaby's own turns (`isMixedTurn` of the host gate, channel `desktop` in the image's
  runner). The question waits on the server (`GET /v1/me/approvals`); a card above the message box (`KbComputerAsk`, routes `/kybernos-cloud/computer/approvals[/decide]`) shows the
  chosen computer's questions with Allow, Allow for the whole mission and Deny. The tool's « still working » answer says when a question waits.

## Step 2 — the mission package (design, 2026-12-08, not built yet)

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
- The server side is kybernos-server branch `feature/mission-files`.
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

## Step 3 — several cloud tasks at once, and a panel (design, 2026-12-08)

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
- It gets its own limit instead, `computer_max_in_flight_per_computer`, default 3, an owner setting like the others. Past it the answer is `computer_busy`, said in words by the tool.
- This is the only server change. It needs a deploy to dev, asked first.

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
