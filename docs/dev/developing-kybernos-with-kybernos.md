# Developing Kybernos with Kybernos

> State: proposal, 2026-12-01. This document describes the loop, its gates and its numbers.
> It does not claim the loop runs: it says what stops it, with measurements.

## The principle, in one sentence

Kybernos is already its own first user — 37 kybers, 125 test files, 10 audit folders — but **the loop is
not closed**: a user's remark ends up in a conversation, not in an executed proof. The whole strategy is
one rule:

> **A chantier enters the loop with its definition of done written first, and leaves it only through a
> command that ran.** Not "it's done" — the output of the test.

## The loop — six stages, six gates

| # | Stage | Who | Input | Output | Gate (what blocks) |
|---|---|---|---|---|---|
| 1 | **Finding** | the owner, a tester, an agent, a campaign | a sentence, a capture, a journal | one dated line in `artifacts/bugs-<date>/index.html` | verbatim + surface + date; never reworded |
| 2 | **Framing** | one agent (triage) | the finding | `docs/handoff/chantier/<slug>/chantier.md` | the definition of done is **a command**, not an intention |
| 3 | **Batch** | kyber `dev-team` | the sheet | disjoint branches, worktrees | explicit GO; one batch = one proof; never two batches on one hot file |
| 4 | **Implementation** | `doer` agents in a worktree | the batch | a diff that touches that batch only | `garde-depot`, `test-lifecycle-engine`, no engine patch (AGENTS.md §1) |
| 5 | **Proof** | `tester`, `checker`, then the gate | the diff | `node scripts/run-all-tests.mjs --dev` at 0 red + captures looked at | a capture nobody opened is not a proof; "it should work" is refused |
| 6 | **Feedback** | the owner | the delivery | `feedback.md` (verbatim + outcome) and, for a bug, one "Recette" line | every line has an outcome: `fixed`, `to decide`, `refused` |

Stage 6 is a **finding**: the loop closes on itself, it does not stop.

## Where it lives on disk

| Object | Path | Role |
|---|---|---|
| The finding | `artifacts/bugs-<date>/index.html` | dated journal, one standalone page, with its summary |
| The framing | `docs/handoff/chantier/<slug>/chantier.md` | what is asked, and what proves it is finished |
| The mockup | `docs/handoff/<subject>/maquette-vN/` | `cadrage.md`, `index.html`, `feedback.md`, `README.md`, `regard.md` |
| The campaign | `audits/<date>/` | one full pass, with its captures and its verdict |
| The remarks | `docs/handoff/lifecycle/recette-intake.md` | the single list of remarks to process (created 2026-12-01) |

## The five gates that already exist

They are in the repository; the strategy does not reinvent them, it **plugs them in**:

1. `node scripts/garde-depot.mjs` — no media, no personal path in git.
2. `node scripts/test-lifecycle-engine.mjs` and `test-paquet.mjs` — a bundle that stops DSH from booting is refused.
3. `node scripts/run-all-tests.mjs --dev` — impacted tests or full fallback; use `--shared` for the integrated batch (see local-test-capacity.md). **0 red before a merge into `dev`.**
4. `kybernos-sessions/garde.mjs` — isolate a chantier, and claim a hot file before writing it.
5. Rules 8, 9, 11 and 12 of `AGENTS.md` — a branch does not outlive its merge by a day; `dev` has two copies; start from `dev` in a worktree; CI minutes are a budget.

## What blocks today — measured on 2026-12-01

| Finding | Measurement | Effect |
|---|---|---|
| Remarks are captured nowhere | `quality/feedback.jsonl`: **3 events, one session, one message**, all written in the same second; last write **27/09** | nothing is learned from one session to the next |
| The remarks list did not exist | `docs/handoff/lifecycle/recette-intake.md` **missing**, the folder too | the `/recette-intake` entry started from zero, with no history |
| Branches pile up | **10 worktrees, 11 branches**, of which 4 are `claude/*` (3 already merged, 0 commits ahead) | invisible work, and a review that costs more than it gives |
| Proofs are not the problem | 125 test files, 4 campaigns, 10 audit folders | the production of proofs works; their **centralisation** does not |

The work started in Claude is not lost: on disk it is **mostly merged**. What is worth keeping from it is
its campaigns (`campagne-*`) and its worktrees, taken as **sources of findings** — not as parallel chantiers.

## The five measurements of dogfooding

One number a month, or the strategy becomes a belief:

1. **Findings closed by a proof** — journal lines that moved from `open` to `fixed`, with the command that proves it.
2. **Finding → proof delay** — in days, median. Not measurable today (no finding has a gate).
3. **Live worktrees** — must stay under 5 outside running chantiers. Today: 10.
4. **Red at merge** — must stay 0. The gate exists; the measurement makes it visible.
5. **Remarks with an outcome** — share of `feedback.md` lines no longer "to decide". Today: 0 %.

## The three pilot chantiers

Chosen because they are **already measured** in the journal, differ in size, and each carries a proof that
cannot be argued with.

| Chantier | Finding | Expected proof (the command or the gesture) | Kyber | Size |
|---|---|---|---|---|
| **A. `create_video`** | DSH-08: 2 video models activated, no tool at all | one video produced, price announced before the call, file written | `dev-team` | 1 batch, 1 day |
| **B. "Publish online" button** | AME-07: `site_publish` exists, no button | page published from the preview, link returned, removal possible | `dev-team` + `maquette` | 2 batches, 2 days |
| **C. One-click update** | AME-01: three developer steps in the dialog | update done from the UI, no terminal, rollback verified | `dev-team` (+ engine for the restart) | 2 batches, 3 days |

**A first**: the smallest, the most measurable, and it closes a defect that blocks a real use.

## What the strategy refuses

- **A chantier with no executable definition of done.** "Improve the UX" does not enter; "a button that publishes and returns a link" does.
- **A declared proof.** A capture not opened, a test not run, an "it looks fine": refused.
- **Two chantiers on one hot file.** The lock exists; use it.
- **Decorative dogfooding.** An agent writing code nobody reviews is not a developer; it is a diff generator. Human review of the diff stays the rule.

## The first week, concretely

1. `docs/handoff/lifecycle/recette-intake.md` — **done**, seeded with the three pilot findings.
2. Write chantier A's sheet (`docs/handoff/chantier/create-video/chantier.md`) from the template.
3. Run `dev-team` on batch A, with its proof written first.
4. Fill a `feedback.md` at delivery, even a nearly empty one.
5. Re-read the journal: every `open` line that has a proof moves to `fixed`, with the command quoted.
