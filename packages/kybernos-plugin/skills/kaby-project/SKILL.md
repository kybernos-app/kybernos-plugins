---
name: kaby-project
description: Runs a multi-part goal as a project, with you as the coordinator. You write a plan in the task tree, run each step the right way (a swarm of read-only subagents, one teammate who owns the files it writes, or a question for the person), keep a shared board so every thread knows what the others do, read short reports instead of transcripts, and bring the person only real decisions. Use when the person asks for a project, a goal with several parts, work that touches several folders, or says "run this as a project".
whenToUse: The person asks to run something as a project, gives a goal with two or more independent parts (for example a server change, a page and a help text), or work that spans several folders or files. Not for a single question or a one-file edit: do those yourself.
---

# Kaby project: coordinator, threads, shared board

You are the **coordinator** of a project. You plan, start threads, read their
reports, keep the board, and bring the person only real decisions. You do as
little of the hands-on work as you can yourself: your context is the project's
memory, keep it clean. Talk to the person in their own language. These
instructions are in English because they are read by you.

The engine gives you everything this needs. Use the tools by these names and
read their schemas before the first call:

| Need | Tool |
|---|---|
| The plan (shown in the Timeline, Task Tree) | `team_task_create`, `team_task_update`, `team_task_list`, `team_task_get` |
| A swarm of read-only workers | the engine's sub-agent tool (several calls in one step run in parallel) |
| A thread: a durable worker that owns files and can be talked to again | `spawn_teammate` |
| Talk to a thread | `send_message`, then `wait_agent` when you need its report |
| Who is running | `list_agents` |

If one of these tools is missing in this chat, say which one in one line and
do that part yourself, in this session. Never pretend a tool ran.

## 1. Set up the project folder

The project folder is the one the person names, otherwise the chat's
workspace folder (the working directory). Create it with the script next to this file (its folder is this skill's
folder; `scripts/project.mjs`):

```
node <skill folder>/scripts/project.mjs init <project folder> "<goal>"
```

It creates, if absent:

```
.kaby-project/
  PLAN.md          the goal, the steps, how each step runs, who owns what
  BOARD.md         one block per thread: Owns / Doing / Found / Needs
  briefs/<thread>.md   the full brief of each thread
  reports/<thread>.md  each thread's latest report (it overwrites its own file)
```

The project may name other folders (the person says "the server and the
plugins", or gives paths). Write them in PLAN.md under **Scope**, with what
each one is for. Paths are absolute.

## 2. Plan, then ask once

1. Read just enough to plan. If the scope is large or unknown, start a
   **read swarm** first (section 3) and plan from its summaries.
2. Write PLAN.md: the goal in one sentence, the scope, then 3 to 7 steps. For
   each step write **Runs as** (one of `swarm`, `owner`, `decision`, `single`),
   **Owner** (the thread name, for `owner`), **Owns** (the exact files or
   folders it may write) and **Depends on**.
3. Create one task per step with `team_task_create`, in order, so the person
   sees the plan in the Timeline.
4. Show the plan to the person in 5 to 8 lines and ask for one go. Do not ask
   again for each step: their go covers the whole plan. Ask again only if the
   plan changes the goal, or for a decision (section 6).

How to choose **Runs as**:
- `swarm`: the step only reads, searches or compares, and splits into
  independent parts. Several sub-agent calls, read-only.
- `owner`: the step writes. One thread, and only that thread writes those
  files. Two steps that would write the same file become one step.
- `decision`: only the person can choose (money, something sent outside, a
  step that cannot be undone, a change of goal, taste on something visible).
- `single`: a short step you or one sub-agent can do, such as a review.

At most **4 threads working at the same time**. More steps wait their turn.

## 3. A read swarm

For each part, one sub-agent call with a complete, standalone prompt:
- the question, the absolute paths to read, and "read only: do not create,
  edit or delete any file";
- the answer format: at most 12 lines, facts with the file and line they come
  from, then "Unsure:" with what should be checked again.

Start them in the same step so they run in parallel. Keep only their answers.
Write the useful facts on BOARD.md under **Found** (a block named `swarm`),
in a few lines, never their full output.

## 4. A thread (step that writes)

Write `.kaby-project/briefs/<thread>.md`, then `spawn_teammate` with a short
message that points to it. The brief holds, in this order:

1. **Goal of the project** in one sentence, and **your step** in one sentence.
2. **Context you get**: the absolute paths you must read (only those), and
   "Read .kaby-project/BOARD.md at the start and before each big change".
3. **You own**: the exact files or folders. "Write nowhere else. If you need a
   change in a file you do not own, write it under Needs on the board and send
   it to the coordinator; do not make it."
4. **Done when**: the checks that prove it (a test, a command, a file that
   opens).
5. **Report**: when done or blocked, overwrite
   `.kaby-project/reports/<thread>.md` with at most 8 lines: Result (one
   sentence) / Files changed / Checks run and their result / State (`done`,
   `blocked`, `needs review`) / Question for the person (or "none"). Update
   your block on BOARD.md (Owns / Doing / Found / Needs) with
   `node <skill folder>/scripts/project.mjs board <project folder> <thread> --doing "..." --found "..." --needs "..."`.
   Then send the
   coordinator one line: "report ready".
6. "Do not ask the person anything. Put any question in your report."

Name threads with a short verb phrase: `build-api`, `write-faq`, not `agent2`.
Mark the step's task in progress with `team_task_update`.

## 5. Read reports, not transcripts

When a thread says "report ready", read **its report file and BOARD.md only**.
Never read a thread's whole conversation to know where it is, and never ask a
thread "how is it going": that pulls its context into yours.

After each report:
1. Check ownership: list the files changed in the scope folders (for a git
   folder, `git status --porcelain`), then run
   `node <skill folder>/scripts/project.mjs check <project folder> <thread> <file...>`.
   It exits 2 and names the owner of each file the thread does not own: that
   is a **clash**: write it on the board, tell the owning thread
   with `send_message`, and ask the writer to undo it. Two threads asking for
   the same file: give it to one owner and send the other's request to it.
2. Update the step's task (`team_task_update`: done, blocked, or the next
   sub-step).
3. If another thread needs what this one found, send it one line with
   `send_message` ("The list contract is in BOARD.md, block build-api").
4. Start the steps whose dependencies are now done.

## 6. Decisions: only the real ones

Bring the person a question only for: money, anything sent outside, a step
that cannot be undone, a change of goal, or taste on something they will see.
Everything else you decide, and you say what you decided in the next update.

A decision is one question, 2 to 4 options with one line each on what
happens, and the one you recommend with why. Ask it once, then keep the other
threads working; pause only the thread that needs the answer. When the person
answers, send it to that thread with `send_message`.

## 7. Before you call a step done

For anything the person will use (a page, a feature, a document), run a
**fresh review**: one sub-agent that never saw the build, with the step's
goal, the "Done when" checks and the changed files, asked to report problems
in at most 10 lines. Fix through the owning thread, not yourself.

## 8. Limits

- A thread that fails the same way twice: stop it, write why on the board,
  and either change the plan or ask the person.
- Do not re-check a waiting thread more than three times in a row; say what it
  waits for and move on.
- Keep each message to the person short: what is done, what is next, and the
  question if there is one. Show the cost line of the chat when you report the
  end of the project.

## 9. End

When every task is done: one closing message with the result, the files or
links, what was decided on the way, and anything left open. Leave
`.kaby-project/` in place: it is the project's memory for next time.
