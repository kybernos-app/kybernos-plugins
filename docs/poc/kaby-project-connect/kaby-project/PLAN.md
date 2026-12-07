# Project: Kybernos Connect — presentation page and FAQ

## Goal

Give non-technical prospects one page they can read (connect.html) and one FAQ of 8 questions (faq.md) that explain Kybernos Connect truthfully, from the plugin READMEs only.

## Scope

- `<project folder>` — the only place we write (deliverables + `.kaby-project/`).
- `<repo>/packages/kybernos-kyber/README.md` — read only.
- `<repo>/packages/kybernos-cloud/README.md` — read only.
- `<repo>/packages/messaging/README.md` — read only.
- `<repo>/packages/kybernos-session-msg/README.md` — read only.

Nothing is edited in `kybernos-plugins`.

## Product perimeter (decided, person may overturn at the go)

"Kybernos Connect" is presented as one story with two halves, because that is what the four sources cover:

- **the channels**: Telegram, WhatsApp (Beta), WeChat/iMessage later — Kaby answers where the person already writes; a channel never drives this computer without an explicit OK.
- **the apps**: Gmail, GitHub and the rest of the catalogue — connected once through the account, then usable by every agent.

Language: French (the audience is non-technical clients), canonical product names kept in English (Kybernos Connect, Kaby).

## Steps

### 1. Source facts — `swarm` (read-only)
- **Runs as**: swarm (one subagent, read-only)
- **Owns**: nothing; its answer is saved to `.kaby-project/facts.md` by the coordinator.
- **Depends on**: none
- **Done when**: a digest of at most 40 lines, each fact with its README and line, plus "Unsure:" lines.

### 2. connect.html — `owner` (build-page)
- **Runs as**: owner
- **Owner**: `build-page`
- **Owns**: `connect.html`
- **Depends on**: step 1
- **Done when**: one self-contained file (no CDN, no external font, no image URL, no build step), French, opens by double-click, readable at 390 px and at 1440 px, and every factual claim traces to `facts.md` or a README line.

### 3. faq.md — `owner` (write-faq)
- **Runs as**: owner
- **Owner**: `write-faq`
- **Owns**: `faq.md`
- **Depends on**: step 1
- **Done when**: exactly 8 questions, plain French, each answer under 90 words, no invented price, delay or commitment, no promise the READMEs do not make.

### 4. Fresh review — `single`
- **Runs as**: single (one subagent that never saw the build)
- **Owns**: nothing; reports problems.
- **Depends on**: steps 2 and 3
- **Done when**: at most 10 lines of problems, each with its file and a fix; the coordinator sends them to the owning thread.

### 5. Delivery check — `single` (coordinator)
- **Runs as**: single
- **Owns**: `.kaby-project/reports/`
- **Depends on**: step 4
- **Done when**: the page is opened in a real browser and looked at (desktop + phone width), the 8 questions are counted, the no-external-dependency rule is measured on the file, and both files are in the project folder.

## Rules for every thread

- Read only the files named in your brief.
- Never invent a number, a price, a delay, a country or a promise.
- French for the deliverables; the board and the reports stay in English.
- Only the owner writes its file; ask the coordinator for anything else.
