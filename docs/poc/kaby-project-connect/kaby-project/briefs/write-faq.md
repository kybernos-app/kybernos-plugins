# Brief — write-faq (owns faq.md)

## 1. Goal and your step

**Project**: give non-technical prospects one page and one FAQ that explain "Kybernos Connect" truthfully, from four plugin READMEs.
**Your step**: write `<project folder>/faq.md`, exactly 8 questions, in French.

## 2. Context you get

Read, in this order:

- `<project folder>/.kaby-project/PLAN.md`
- `<project folder>/.kaby-project/facts.md` — the shared truth, the only facts you may state
- `<project folder>/.kaby-project/BOARD.md` (start, and before each big change)
- `<repo>/packages/kybernos-kyber/README.md` — read only
- `<repo>/packages/kybernos-cloud/README.md` (the section "Kybernos connections", around line 499) — read only
- `<repo>/packages/messaging/README.md` and `.../kybernos-session-msg/README.md` — read only

Do not read `connect.html` (another thread's file; it may not exist yet). The board's "Shared truth" lines say what both deliverables must agree on.

## 3. You own

`<project folder>/faq.md`

Write nowhere else. If you need a change in another file, put it under **Needs** on the board and say it in your report; do not make it.

## 4. Done when

- Exactly **8** questions (`grep -c "^## "` gives 8), numbered `## 1. …` to `## 8. …`, each followed by its answer and nothing else.
- Markdown that reads well as plain text on GitHub: no tables, no badges, no images, no HTML.
- Questions a real prospect would ask, in their words, ordered from the most obvious to the most demanding. Cover, at least: what it is; which apps/channels; is it safe / who can touch my computer; what happens when my computer is off; what the assistant can do once connected; what happens to my data / what is stored where; the plan limits or what is not available yet; how long the setup takes.
- Each answer **under 90 words**, plain French, no jargon without a gloss (no "webhook", "MCP", "plugin", "token", "API", "Composio" — say "le service qui relie vos comptes").
- Truthful to `facts.md`: WhatsApp is **Beta** (24-hour reply window), WeChat and iMessage are **not available yet**, the assistant **asks before acting**, a messaging app never controls the computer on its own, a connected app acts **with the person's own account** and a write always asks. No invented price, date, country or commitment: where the answer depends on the plan, say "selon votre offre" instead of a number.
- A last line after the 8th answer (not a 9th question) inviting the reader to the page: `→ Pour la vue d'ensemble : [connect.html](connect.html)`.

## 5. Report

When done or blocked, overwrite `<project folder>/.kaby-project/reports/write-faq.md` with at most 8 lines:

```
Result: <one sentence>
Files changed: <paths>
Checks run: <command -> result>
State: done | blocked | needs review
Question for the person: <or "none">
```

Update your block on BOARD.md (Owns / Doing / Found / Needs), then send the coordinator one line: "report ready".

## 6. Boundaries

Do not ask the person anything; put any question in your report. Do not touch `kybernos-plugins` (read only) and do not touch `connect.html`.
