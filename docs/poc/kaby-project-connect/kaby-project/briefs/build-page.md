# Brief — build-page (owns connect.html)

## 1. Goal and your step

**Project**: give non-technical prospects one page and one FAQ that explain "Kybernos Connect" truthfully, from four plugin READMEs.
**Your step**: write `<project folder>/connect.html`, the presentation page, in French.

## 2. Context you get

Read, in this order:

- `<project folder>/.kaby-project/PLAN.md`
- `<project folder>/.kaby-project/facts.md` — the shared truth, the only facts you may state
- `<project folder>/.kaby-project/BOARD.md` (start, and before each big change)
- `<repo>/packages/kybernos-kyber/README.md` — read only
- `<repo>/packages/kybernos-cloud/README.md` (the section "Kybernos connections", around line 499) — read only

Do not read `faq.md` while writing (it is another thread's file; it may not exist yet). The board's "Shared truth" lines say what both deliverables must agree on.

## 3. You own

`<project folder>/connect.html`

Write nowhere else. If you need a change in another file, put it under **Needs** on the board and say it in your report; do not make it.

## 4. Done when

- One file, opened by double-click, works offline: **no CDN, no Google font, no external CSS/JS, no external image URL, no build step**. System font stack only. SVG inline if you need drawings. Measured: `grep -nE "https?://|src=|@import|@font-face" connect.html` shows no network reference (a link in an `<a href>` to a placeholder is not a network load — say so in a comment).
- French, second person ("vous"), written for someone who has never installed a developer tool: no jargon without a plain-words gloss (no "webhook", "MCP", "plugin", "token", "API"). Where you need one, explain it in the sentence.
- The two halves are told as one story: **the channels** (Telegram now, WhatsApp Beta, WeChat and iMessage later) and **the apps** (Gmail, GitHub, the rest of the catalogue); then the promise that matters: **it asks before it acts**, and a messaging app never drives the computer on its own.
- A "how it works" in three steps, a short "what it never does" block, a closing block with one button (anchor `#commencer`, with an HTML comment saying where the real sign-up URL goes), and a link to `faq.md` ("Les 8 questions que l'on nous pose").
- Real quality, not a template: a considered type scale, generous spacing, one accent colour, subtle motion that respects `prefers-reduced-motion`, a light **and** dark rendering through `prefers-color-scheme`, semantic landmarks, `lang="fr"`, `<title>` and meta description, keyboard focus visible, contrast checked.
- Readable at 390 px and at 1440 px with no horizontal scroll; the page is one screen-to-scroll flow, no tabs, no carousel, no accordion.
- Nothing invented: no price, no plan name, no date, no country availability, no number that is not in `facts.md`.

## 5. Report

When done or blocked, overwrite `<project folder>/.kaby-project/reports/build-page.md` with at most 8 lines:

```
Result: <one sentence>
Files changed: <paths>
Checks run: <command or gesture -> result>
State: done | blocked | needs review
Question for the person: <or "none">
```

Update your block on BOARD.md (Owns / Doing / Found / Needs), then send the coordinator one line: "report ready".

## 6. Boundaries

Do not ask the person anything; put any question in your report. Do not touch `kybernos-plugins` (read only) and do not touch `faq.md`.
