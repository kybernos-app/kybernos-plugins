# Domain packs: Kybernos set up by field of work and by goal

A **domain pack** is one JSON file per field of work (Education, Health, Real estate, Law…). It does not run anything. It names what
Kybernos already knows how to do (skills, agent teams, automations, menu wording, new-chat templates) and groups it under the **goals** a person
can tick. The first run (a conversation with Kaby) reads the packs, the person picks a field and one goal, and the kit is applied through the routes that exist today.

```
pack JSON (data) ──▶ host validates ──▶ GET /kybernos/domains ──▶ first run: field, goal, kit, first task ──▶ existing routes
                                                              └──▶ menu wording and home order read at boot
```

Design study and mockups: private artifacts of 2026-10-21 (v1 by field, v2 by goals and by team), archived outside git.

Building one? The developer page is [`sector-bundles.md`](sector-bundles.md) — « Build a theme »: the five frozen
interfaces, the starter template `docs/dev/templates/acme-vet-clinic/` and the conformance tool
`node scripts/plugin-check.mjs <folder>`.

## Why goals, not only a field

Two people in the same field want different things (a physio who wants fewer missed appointments, a clinic that wants faster notes). The field
sets the vocabulary and the defaults; **the goals decide what is installed**. Nothing is installed for a goal that is not ticked.

## What a pack contains

`packages/kybernos-plugin/domains/<id>.json`, checked by `domain-pack.mjs` (known keys only, bounded sizes, plain values; an invalid file is skipped
and logged, it never stops the host).

| Field | Meaning |
|---|---|
| `v`, `id`, `order` | format version `1`; `^[a-z][a-z0-9-]{1,23}$`, the file name without `.json`; a number 1 to 99, the order fields are listed in (the catch-all is 99) |
| `accent`, `icon` | the field's colour (`#rrggbb`) and one of the icons the first run draws (`cap heart house scales trend bag mega code wand users`) |
| `name`, `tagline` | the words of the field's card here and on the Theme page (a test refuses a drift); texts `{ "en": "…", "fr": "…" }`: `en` required, another language falls back to `en` (the shipped packs also write `es` and `ar` for the names, taglines, goal titles, first questions and automation names) |
| `ai.guidance` | optional, English, at most 600 characters, plain text: how Kaby should work in this field. Added to the system prompt of new chats once the first run is finished; the person reads it (« How Kaby works for you ») and edits or removes it under My account. It is an instruction, never a guarantee |
| `keywords` | lower-case words (no accents) that point a sentence to this field (« kiné en libéral à Lyon » finds health): matched at the start of a word |
| `home` | ids of the new-chat templates this field wants first (`doc sheet slides automation website plugin…`) |
| `legacyJobs` | ids the old 12-profession step stored (`soft`, `etudes`…): a saved `profil` of that id reads as this field |
| `menu.labels`, `menu.hide` | rename our menu rows (`kyber dashboards aiteams projects deliverables tasks skills connectors documents`, and the row of the « Business » group, `tables`: `docs/dev/business-menu.md`); hide only `documents` |
| `mode`, `agents` | the display mode the field starts from (`bureau`, or `code` for Development) and how much its agents may do alone by default: `{ preset: prudent / balanced / auto, why: text }` (the reason is shown under the choice) |
| `goals[]` | `id`, `search`, `name`, `title`, `desc`, `skills`, `teams`, `connectors`, `automations`, `soon`, `starter` |
| `goals[].search` | one or two **search phrases** for the skill scout (`docs/dev/learned-skills.md`): lowercase English words, 2 to 32 characters (`support ticket triage`, `inventory management`), none twice inside a pack. The public index matches words, not sentences, so a title such as « Sort customer requests » finds nothing useful: write what a skill would be called. Checked in `test-domain-pack.mjs`; measured against the real index on 2026-10-23 (some fields have little above 1,000 installs) |
| `goals[].skills` | `{ source, name, d }`. `source` is a GitHub `owner/repo` (installed through `/kybernos-skills/install`, which refuses a pair that does not exist) or `kybernos` for a skill this plugin ships in `domains/skills/<name>/SKILL.md` |
| `goals[].teams` | ids of the Agent Teams of the marketplace (`studencik`, `research-desk`, `inbound-closer`), created through `kybers/create` |
| `goals[].connectors` | slugs of apps of the Connectors catalogue (`packages/kybernos-composio/catalog.js`, at most 4, a test checks each exists): **suggested**, never connected for the person (each needs their own authorisation) |
| `goals[].automations` | `{ id, name, prompt, cron }` (texts per language, five cron fields): created **switched off** through `/kybernos/tasks`, approvals on « ask » |
| `goals[].soon` | names of things planned and not installable yet: listed greyed, never installed |
| `goals[].starter` | the first task the first run proposes for that goal |

A pack never contains code, a URL to fetch, a key or a number about the person. An automation's prompt says that it drafts and never sends (a test
checks it) and says what it needs when no app is connected.

## What the person sees

One conversation with Kaby: each question is a message, its choices sit under it and fold into a reply the person can tap to change.

1. **Sign in** (skipped when a model already answers): Google, Apple, e-mail (a way the server does not offer says so), « Other ways to start » (free models behind « I understand », an own key, a model on this computer).
2. **Field** (« What do you do? »): one card per pack, all ten at once: the photograph of its theme (`/kybernos-theme/covers/<id>.jpg`, `general` showing Assistant's; the pack's icon when the picture cannot load), its name and tagline (`general`: « The basic theme »), « Write my answer ». « Skip » is in the header. With a model that answers, the person's words are matched to a pack by one bounded call (`/kybernos/onboarding/suggest`, 8 s); without one the packs' keywords may only offer a field.
3. **Confidential fields** (`droit`, `sante`) on free models: told before any task that prompts may be kept, with the other ways to a model.
4. **Goal**: the pack's goals, « Your own goal ».
5. **Kit and first task**: the skills (with their source), at most one team, the automations, the suggested apps (never connected), the field's instruction. « See what I'll add » opens one switch per item. **Nothing is installed before the tap on the first task or « Continue ».**

**The answer is a theme** (Settings › Theme). At the end the first run takes it through `window.__KB_THEMES__` (a field's own theme, else Assistant), only where that does not load the page again; otherwise only the field's colours are worn, so a person who replays the welcome from Cowork or Creator keeps their display. A person on a computer who never chose a display is put in Assistant before the first run opens (the page loads once more, once per tab).

The chat then opens with the task sent. After its first answer, one card at a time above the box: « Tell Kaby about you » (website, public profile, anything else; « Learn my business » only if ticked), then once, with an account and never in the phone app, a quiet card to the plans (no price, no card form). Skipping leads to « Where to start? ».

The kit is the union of the skills, teams and automations of the chosen goal (a skill by name, a team by id, an automation by name in any language of the pack is never added twice).

## What applying a pack does

1. **Skills**: from GitHub through the Skills page route, or, for `source: "kybernos"`, `POST /kybernos/domain/skill` copies the shipped `SKILL.md`
   into `<DSH home>/skills` with the careful seeding of `seed-skills.mjs` (never over a skill the person wrote or edited, never back over one they
   switched off). Only a name some pack lists as bundled is accepted.
2. **Teams**: `kybers/create`, into DSH's own home.
3. **Automations**: `POST /kybernos/tasks {action:"create"}` with `active:false`. Replays create nothing twice (the name is looked up first).
4. **Saved choice**: `profil` (the field id), `goals`, `customField` (the person's own words, 60 characters), `agents` (the preset, recorded only) and `about` (what was typed after the first answer, bounded, kept in this local file; the public GET never carries it, only a strict same-origin request from the page gets it back, so a replay shows it) in `~/.dsh/kybernos/onboarding.json` (the version stays `1`: older files read the new
   field as empty). `POST /kybernos/onboarding {action:"domain"}` records a choice without finishing the wizard (the starter kit opened on its own).
5. **Wording and highlights, read from the saved field**: the menu rows take the pack's labels (only in a language the pack writes), and the
   new-chat page lists the pack's `home` templates first (`kbNcChapters(bootIds, first)`).

### On the pages

The saved field and goals also shape the pages the person opens, with no engine patch. `kybernos-plugin` publishes a read-only seam,
`window.__KB_DOMAIN__` (same idiom as `__KB_SKEL__`, `__KB_CUSTOMIZE__`): `field()`, `label(rowId)`, `skills()`, `connectors()`, `installSkill(name)`,
`openKit()`, `subscribe(fn)`. The bundles that draw the Skills, Connectors and Dashboards pages read it at each draw and redraw on a change; without
it (or with no saved field) they draw exactly what they drew before.

| Page | What the field changes |
|---|---|
| Every page that has a menu row | its **title is the menu's word** (`Deeds and notes`, `Deadlines`, `My firm`, `Legal team`), in a language the pack writes, else the page's own title |
| Creations | the **type tiles** come in the field's order: its `home` templates read as tiles (`doc`→Documents, `sheet`→Spreadsheets, `slides`→Slides, `image`→Images, `video`→Audio & Video, `website`→Websites, `miniapp`→Mini-app), the others keep their order; the Customize panel lists the same order. No new pack key |
| Skills › Featured | a section **For your field · Law** above the categories: every skill of the pack once, the ticked goals' first, each with its goal as a tag. A skill from GitHub goes through the usual install confirmation; one the plugin ships is a plain copy (`installSkill`), shown as installed at once. Drawn as the same cards, or rows, as the picks below (whichever view the tab is on), with Details, Use / Install and the star; no cover and no audit of its own, no install count. Not drawn on a category or a search |
| Connectors › Discover | the same section above « Popular », with the same cards tagged by goal (an app shown there is not repeated below); not drawn on a search or a filter |
| Connectors › Yours | with nothing connected, one line naming the field's apps and a button to Discover |

Switching to another field later follows three rules: **replaces** the menu wording, the home order and the saved choice (reversible); **adds
only** skills, teams and automations (never removed by a switch); **never touches** sessions, memory, workspaces or anything the person made.

## Seams, and what is wired

| Part of a pack | Seam | State |
|---|---|---|
| Field, goal, kit, first task | first run (`KB-OB`), `kbObKitRows` | **wired** |
| Instruction of the field | `ai.guidance`, `systemPrompt.context` (`onboarding-assist.mjs`) | **wired** |
| Skills (GitHub and shipped) | `/kybernos-skills/install`, `/kybernos/domain/skill`, `seed-skills.mjs` | **wired** |
| Teams | `kybers/create` | **wired** |
| Automations (off) | `/kybernos/tasks` | **wired** |
| Menu wording, hidden rows | `SalesMenu` rows (our own component, no engine patch) | **wired** |
| Home order | `kbNcChapters(bootIds, first)` in `KbNewChatCards` | **wired** |
| Page titles, Creations tiles | `kbDomainTitle`, `kbObTileSort` (one subscription in `KybersMain`) | **wired** |
| Skills and Connectors sections | `window.__KB_DOMAIN__` read by `kybernos-skills` and `kybernos-composio` | **wired** |
| Saved choice | `onboarding.json` | **wired** |
| Theme per field | the Theme page's theme of that field (`window.__KB_THEMES__`); where taking it would load the page again, only its preset (`theme-presets.json`, plain data) through `__KB_THEME_APPLY__` (`applyPreset`, `packages/kybernos-theme/preset-store.mjs`). Done at the end of the first run; changed in Settings › Theme | **wired** |
| « What do you want to see first » | order of the menu and the home | next |
| Dashboards | `*.miniapp.json` and `presets.mjs`. Sources are internal only; tiles fed by a connected app need a new source kind. Until then a dashboard shows samples marked as such | next |
| Connectors | suggested in the Connectors page (Discover section, Yours line); each needs the person's authorisation | **wired** (suggest only) |
| Page descriptions in the field's words, a nudge on Automations for the switched-off ones the kit made | the page's own sentence | next |
| Per team | see below | next |

## Per team (not wired yet)

Creating an Agent Team should run a short onboarding of its own: purpose and goals, colour and icon, the indicators to watch, the apps it may read,
then a page that says what is inherited from the field and what is the team's own. The workspace store already holds the name, icon, colour,
description, selected skills (`/kybernos/workspace-skills`) and instructions. Still to create: the team's goals, its dashboard, the automations
suggested for it. Limiting an app to one calendar or folder for a team is not studied: connections belong to the account.

## The skills this plugin ships

Eleven skills in `domains/skills/` (quiz-builder, consult-notes, patient-reminders, literature-watch, listing-writer, property-valuation,
rent-reminders, case-law-watch, deadline-check, invoice-reminders, stock-check). Each is a plain `SKILL.md` that says when to use it, works from the
person's own material, never invents a figure or a reference, and drafts without sending. A test checks the frontmatter, that every folder is used by
a pack and that every skill an automation names exists.

## Safety

- A pack is data, bounded (12 goals, 8 skills per goal, 3 automations per goal, 160 characters per text, 900 per prompt), and checked on load; a bad
  file is skipped.
- `GET /kybernos/domains` is public data (`no-store`). The routes that write (`/kybernos/onboarding`, `/kybernos/domain/skill`) need a strict same
  origin; `/kybernos/tasks` also needs the signed session, as before.
- Nothing is installed without the person ticking it. Automations are created off.
- Health and law should recommend a local model (the way to keep content on the computer), never force it. A `privacy` text in the pack is the
  planned seam; it is not wired.

## Tests

- `node packages/kybernos-plugin/test-domain-pack.mjs`: format and limits, the shipped packs, every GitHub skill pair is one the starter kits verified,
  every shipped skill has its `SKILL.md`, every team exists in the marketplace, every automation is complete and drafts only.
- `node packages/kybernos-plugin/test-onboarding-state.mjs`: the saved fields, an older file still reads as done.
- `node scripts/test-onboarding.mjs`: the first run's pure core (texts, kit, sentence matching, colours, cron labels, menu wording, chat cards).
- `node scripts/test-onboarding-flow.mjs`: the first run on a DOM (needs jsdom): nothing installed before the tap, confidential warning, failed item, replay.
- `node packages/kybernos-plugin/test-onboarding-assist.mjs`: own field, field instruction, the bounded suggestion, the starting model.
- `node packages/kybernos-plugin/test-newchat.mjs`: the home order.
- `node packages/kybernos-skills/test-picks.mjs`, `node packages/kybernos-composio/test-connectors-ui.mjs`: the Skills and Connectors sections (source level).
- Live, sandbox only: `node scripts/check-onboarding-live.mjs`.

## Open decisions

- Which fields ship first (nine here: education, health, real estate, law, finance, commerce, marketing, development, general).
- One field per profile or several at once.
- Packs by other authors: a pack is a **data plugin** of the point `kybernos/core#domain-pack` ([`plugin-contract.md`](plugin-contract.md), phase 2). Built: a package installed with DSH's own
  plugin manager (an npm name, a GitHub address, a tarball or a local directory) that holds a `plugin.json` and a `domains/` folder, and a patch that is an empty list, is read by
  `kybernos-registry`; each file goes through `validatePack`, and once the person has accepted the plugin (a pack carries prompts) its packs join the shipped ones in
  `GET /kybernos/domains` (marked `from`, ordered after ours, an id or a legacy job already taken is refused). A plugin also ships skill folders, through the point `kybernos/skills#skill`: one folder per contribution, read whole by `kybernos-registry` and checked by `validateTeamSkill` (`packages/kybernos-skills/team-skills.mjs:188`).
- Who writes the content marked soon (teams): us, or the Marketplace community. A signed catalogue (like themes and local models) is the way to
  ship packs without a release; the files stay bundled until then.
- **Reading the site and the profile** (the « Understood » step: facts tagged Instruction or Memory, removable): not built. A public page reads easily; LinkedIn and Facebook often need a login, so a « paste a summary » fallback is planned. Today what was typed is stored and written into the person's memory as typed.
- **Enforcing the agents preset**: only the approval of each automation and the usage alert exist today; the rest of a preset is words the agents read until a Settings › Agent rules page can enforce them.
