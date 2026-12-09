# An AI Agent Team's automation on the cloud computer (design and build, 2026-12-09)

Step 5 of « Run on »: an automation that runs **an AI Agent Team** on the person's cloud computer, at its time, with the Mac off. It joins two paths that exist and are tested:
the automation outbox (`docs/dev/computers.md` « What the person's laptop publishes here »: publish, apply, the reporter's runs, `ask` approvals) and the team
mission (step 4, `cloud-computer-run-on.md`: the team pack, the lead lines, the lean tool list, the role names). Nothing new on screen but one row and a few words.

## What the person does

1. In an automation's sheet, a **Team** row (next to « Where it runs »): « Kaby alone » (today) or one of their AI Agent Teams. A team's sheet gets the same thing from
   the other side: its **Wake-ups** page (a mock-up today) lists the automations that run it and opens a new one with the team already chosen.
2. « Where it runs » → their cloud computer, as today. The approvals choice stays the automation's own rule (`ask`, the default; `auto` only on their say-so).
3. At its time, the computer wakes (`next_wake_at`), the run starts, the lead starts the roles, they work side by side. A step that leaves the computer asks them
   (platform approval, phone notice as today) with the role's name in the question: « writer: Publish a page on the internet at … ».
4. In the Automations page, the run's row says it ran with the team, its outcome, its time, and what each role used (model, tokens), as the Cloud tasks card does.

## How it is built (all through the existing seams, no engine patch)

- **Definition.** One more published field, `team: { id, hash }` (the pack's sha256), read by `automation-published.mjs` next to the six it reads now; a team the
  definition names is checked against `/^[a-z0-9][a-z0-9_-]{0,63}$/`. A definition with a team and `auto` is accepted only when the person turned `auto` on themselves.
- **The team reaches the computer before the first run.** The outbox carries definitions, not files. On publish, the Mac sends the pack the way a mission sends it
  (a team-task job with the pack as its file), with a first line `[kybernos-team-install id=… sha256=…]`: the runner installs the pack (`installTeam`, already
  tested) and acknowledges the job **without starting a model turn** (no tokens). The apply door then refuses a definition whose team is not installed with that hash
  (`team_missing`), and the Mac re-sends the pack and publishes again; an edit of the team (new hash) re-sends it the same way.
- **The run.** When the core plugin fires a published task with a team, it adds the lead lines (`leadLines` of `team-pack.mjs`, the same words as a mission) above
  the automation's prompt, and tells the cloud plugin that run's session is a team mission (the same `Symbol.for('kybernos.automationRuns')` seam gets a `team` flag):
  the lean tool list applies to the lead and every role (`team-tools.mjs`), and the steps keep each role's name.
- **Approvals.** `automationGate` already puts the question to the platform and refuses at once; it gets the role's name the way `turnGate` does (`memberNameOf`) and
  puts it before the action's words. Three questions per run at most, as today; « allow for this run » covers the whole team.
- **Results and files.** Today a run's details never leave the computer. A team's automation is made to bring something back, so its run ends as a mission does: the
  answer and the files the team wrote in `out/` go to the platform, and the Mac puts them in Créations (`cloud/<date>-<automation>/`). **This is the one server
  change**: a run report may carry a result (the answer, 100,000 characters at most) and files, with the missions' limits (size, count, secret filter, encrypted, 7 days).
- **Run history.** The « Latest runs, reported by Home » list already exists; a team's run adds its role lines (`role_usage`, sent with the run report) and a link
  to the files in Créations.
- **Cost.** A run is capped by the automation's time box (default 15 min for a team, 240 max) and by the person's budget (the platform refuses a run with none left);
  with the lean tools a mission like the test one costs about 0.35 M tokens (2026-12-09).

## Tests before anything live

Unit: the published field, the apply refusals (`team_missing`, a bad id), the install line (no turn), the lead lines added to a fired run, the gate's question with a role.
Played on the real image (`play-team.mjs` grows a fired automation): the run starts the roles side by side, asks with the role's name, reports the run with role lines,
sends the files. Live, only with the owner's yes: one temporary computer on P1 (dev), one automation every 5 minutes, two runs, then deleted.

## Decided (the owner, 2026-12-09 08:35Z) and built

1. Results come back to the Mac, into Creations. 2. A team automation asks first by default; « without asking » (`auto`) stays possible. 3. 15 minutes per run by default.

What was built (plugins branch `claude/cloud-team-automations`, server branch of the same name):
- **Install job**: `[kybernos-team-install id=… sha256=…]` alone, with the pack as its one file; the runner installs it with no model turn and answers
  `[kybernos-team-installed id=…]` (`runner.mjs` `installJobOf`). The Mac sends it from publishing (`computer-turn.mjs` `installTeam`), once per computer and pack.
- **Published field**: the definition carries `team: { id, hash }` and `maxMinutes` (15 when a team is named). The computer stores it as `agentTeam`
  (a task's `team` is already the mark of a copy of a workspace Team automation). The apply door refuses `team_missing` when the pack is not there.
- **Run**: `kbFireTask` asks `Symbol.for('kybernos.teamRuns')` (kybernos-cloud) to `begin` the run: lead lines + the out folder
  `<DSH home>/automation-runs/<session>/out`, lean tools for every session of it, steps and role usage noted as a mission's. `automationGate` names the role
  and lets pass what stays on the computer (`teamRunPasses`, the mission's rule); a team that is gone fails the run (`team_missing` in its error).
- **Results**: the reporter sends `answer.md` (the answer, then « Who did the work » with each role's model and tokens) and the out files to
  `POST /v1/computer/mission-files?run_key=<session>` BEFORE reporting the run. The Mac looks every 2 minutes at the computers that received a team,
  and brings the files of each ended run of a team automation into `<Creations>/cloud/<day>-<automation>/` (`collectRunFiles`, `mission-transfer.mjs` `bringRun`).
- **Server**: migration 0129 (`mission_files.run_key`, an out file of a run has a computer and no job), `uploadRunOut`/`listRunOut`
  (20 files and 100 MiB a run, 200 run files a computer, 7 days), `taskDefinition.team` and `maxMinutes`.
- **Page**: a « Team » row in « Where it runs » when the cloud is chosen (`/kybernos-cloud/teams`, action `team-set`); the automations page's CSS
  moved to `team-automations.css` (client.js was over the 4 MB cap).
- **Played on the real image**: `services/computer-image/play-team-automation.mjs <image>`.

Live on Fly dev (2026-12-09, a temporary P1 computer, two runs): passed, and showed three defects, fixed the same day: the time box now counts the
time a run works (paused while it waits for an answer, the rest watched again when it goes on, one minute at least); a run « without asking » names
each role in its answer (its steps are noted too); a team's run has its roles side by side on a computer that reads « busy » (every 1 GB cloud
computer), only « very busy » holds it to one sub-agent.

Not done: the run history of the page does not draw the role lines itself (they are at the end of `answer.md` in Creations); a computer whose disk was
renewed loses the team, and its runs fail until the automation is published again.

## Open for the owner (answered above)

1. Results back to the Mac (the server change above), or results stay on the computer and are opened in its page? Recommended: back to the Mac.
2. May a team automation be set to `auto` (no questions at all)? Recommended: `ask` by default, `auto` allowed when the person picks it.
3. Default time box of a team run: 15 minutes?
