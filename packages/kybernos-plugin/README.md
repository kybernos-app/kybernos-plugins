# `@local/kybernos` (`packages/kybernos-plugin`)

The core Kybernos bundle: agent teams (each one defined by a `kyber.yml`) with their crew views, a run journal, automations, a tools catalog, voice, a
language runtime and ~85 host routes. `client.js` (~40k lines) and `index.js` (~12k) are too big to read linearly: this page comes
from slot registrations, route tables, section banners and the tests.

It is the **socle**: `socle: true` in `packages/kybernos-hub/catalog.json`, always on, its switch locked in the Suite panel.
Socle = `kybernos-plugin`, `kybernos-hub`, `kybernos-theme`, `kybernos-sessions`, `kybernos-skills`. Satellites (switchable):
`kybernos-language`, `-models`, `-slash`, `-auto`, `-relance`, `-flow`, `-composio`, `-cloud`, `-maintenance`, `-bricks`,
`-slides`, `-modeleur`, `-miniapps`, `-computers`, `-workers`, `-modeles-locaux`, `-refs`, `dsh-mermaid`, `dsh-db-viewer`,
`dsh-media-player`.

## What the user sees

- Sidebar entry **Kybernos** (`sidebar.panellist`) opening a main panel: **Agent Teams** (gallery and Marketplace tabs, create / edit / info pages,
  Insight, Quality Score), **Workspaces**, **Creations**, **Automations** (cron, one-time and webhook tasks, as **Columns**, **Calendar** or **List**) and **Resources**
  (Connectors tab only when `@local/kybernos-composio` is booted, with each app's real logo on its row through that bundle's `window.__KB_APP_LOGOS__` seam and the two first letters when it is absent, Skills tab, Documents tab off via `KB_SHOW_DOCS`). The "Kybernos Hosted" page is gone (it promised a trial and prices that do not exist). The Skills tab mounts the slot `main.kybernos-skills`, with a core page as fallback. The **Business** group (collapsible, drawn only while a plugin has declared a row in `window.__KB_MENU__`) mounts its pages on the keyed slot `main.kybernos-business`: `docs/dev/business-menu.md`. The group holds two rows, **Tables** (`kybernos-db`) and **Overview** (`kybernos-dashboards`); several sector templates can be installed side by side, each one a database of its own (`docs/dev/business-visuals.md`). The **Themes** page is a gallery of cards (a cover drawn from the theme's colour, a chip, a name, a line, what it brings), then a page per theme (the plugins it needs, what else it adds) and the plan as a dialog with one consent (`docs/dev/themes-gallery.md`); it lists the themes the product ships (`themes/<dir>/`), the ones a catalogue offers — the level the verifier answered (Official, Verified, Community, Local development, Included), the author, the version and the licence — and the ones added from a folder, and the same listing is the **Themes** Settings section. On the project page the Details tab is one card laid out like the Identity tab of an Agent Team (name and description side by side, the working folder row of `kybernos-multi-device`, icon and colour side by side, a one-line danger zone; Auto-save and Save now sit in the page header), and the old folded « Advanced » block is the **Devices** tab (drawn only when `kybernos-multi-device` is there). The Goals tab lists the goals of the project's chats: the ones running in this DSH and the ones the engine kept in the session logs (`goal/change` events, read by `project-goals.mjs`; the log is the engine's only store of a goal, so a goal survives a restart), each with its phase, round count, chat and, when blocked, why; its empty state says to type `/goal` in a chat. The Skills sheet (i) shows what the Skills page knows of a skill (description, when to use it, origin, folder, date, instructions on demand), and the Connectors tab lets the owner tick the apps the project works with (saved by `/kybernos/workspace-connectors` under `connectors` in `.kyber-workspaces.json`, next to the skills; by app, not by account). Ticked apps and those the project's agent teams declare (ticked and locked, with « Used by <team> ») come first under « Selected for this project », then the rest of the account. Apps are named as the Composio catalogue names them (« Google Calendar », through `window.__KB_APP_LOGOS__.name`), made from the slug when it does not know them. Removing an account is armed in words (« Disconnect everywhere? ») because it is global.
- In the chat: a **Journal** tab (`conversation.view`, runs derived from session events), team-call cards
  (a board task that belongs to no team of ours, with no `[team]` tag and no call the host knows, is one line, its state and its subject, not a card),
  composer extras (token usage, starters, widget chip, voice dictation, artifact selector), read-aloud
  buttons, share / chat-id actions. Also pinned conversations, the Kybernos brand mark and sidebar footer tools.
- Settings sections **Tools**, **Voice** and **Themes** (there is no Appearance page: the light / dark / system mode is on three cards at the top of the **Theme** page); a first-run **onboarding** wizard (see
  « First-run onboarding » below). The account's **My account** and **Referral** pages are kybernos-cloud's (the **Account** fold); Security,
  data and support are the server's pages, opened in the browser.
- **The Settings menu is grouped, and ordered for everyone** (`GROUPES` in `client.js`, by the section id each cell carries, so it holds in every
  language). **General** is a row of its own; nine **folds** follow, one open at a time (an accordion): **Account** (My account, Referral), **Models & routing** (AI Providers and Models,
  AI Routing, Free LLMs, Ollama local models, Usage), **Agents** (Agent presets, Workers, Automations, Commands), **Skills & tools** (Skills, Tools,
  Connectors, Web Search), **Memory & context** (Memory & Lessons, Kybernos, Atlas), **Voice & calls**, **Interface** (Theme, Language),
  **Devices & cloud** (remote connection, widget; not drawn when empty), **System** (Kybernos Suite, Built-in plugins, Servers, About, which closes the list). A group
  opens by itself when the person lands on a page inside it (a deep link, a help pointer, a search result, a click on a row of the Suite) and the open
  one is remembered (`kybernos.settings.open-group` in the browser). To move a page, move its title inside `mots`; a page not listed falls to the tail,
  before About. One icon table (`ICONES`, keyed by the page's title) draws every entry and every group header, and `test-settings-icons.mjs` checks that
  no two pages share a drawing. An always-on **language runtime** (`<kb-lang-runtime>`) keeps translated languages registered in DSH's locale
  service even when `kybernos-language` is off.
- **The main menu follows the chat's text size** (General › Font size, 12 to 17 px: the engine keeps it in `--dsh-content-font-size` on `<body>`).
  The menu's rows (`.kb4-*`), the account card (`.kbfp-*`, in kybernos-cloud) and the shell's blocks around them (logo row, Workspaces header, workspace
  and session rows, measured by `scripts/check-menu-density-live.mjs`) are drawn in em or in `calc(var(--kb-u) * n)`, so a smaller text gives a denser
  menu, and it wastes no room: at 13px the first entry starts at 97px instead of 126px, a row is 29px instead of 34px, and 11 of 21 rows of the
  workspace list show without scrolling instead of 8. *New chat* is one line (the agent it starts with follows, in a smaller size). Touch screens keep
  their 44px targets, and the collapsed rail keeps its own 36px sizes. `test-menu-density.mjs` pins the CSS.
- **Search in the Settings** reads the content of the pages, not only their titles (`<kb-settings-search>` in `client.js`: `KB_SS_INDEX`, the
  settings of every page, and `kbSsSearch`, plain functions that `test-settings-search.mjs` runs alone). It matches the label, the description, the
  words of the control, the words people use (French, English, Spanish: « police » finds *Font size*), forgives a typo in words of five letters or
  more, and shows one result for a setting that two pages both show (the mode, the text size). While a query runs the menu opens the groups with a
  match and counts them, and a panel over the page lists the settings, the page and tab they are on, and why each matched; a result opens the page,
  goes to the row and makes it blink. **Adding a page or a setting: add its rows to `KB_SS_INDEX`** with the label exactly as the page draws it (the
  last field, optional, is the text to scroll to when the page does not draw the label itself). `scripts/check-settings-search-live.mjs` opens every
  page and fails when a row's text is not there (`--lang fr` does it in French, on the sandbox only: switching the language is DSH's own setting). **Results
  read as the pages do in the language of the day**: French from `KB_SS_FR` (page|label → label, description, text to go to; the rows DSH draws in English
  even in French, such as General's Permission or Font size, keep their English text, which is what the page shows; a new row without its French line
  fails `test-settings-search.mjs`), any other translated language from a pack the index publishes to the Language page's corpus
  (`kybernos-settingsidx`, French is the source, keys from the page and the label), and English when the pack has nothing. The English words stay
  searchable in every language, a page's title is the one drawn in the menu.
- **« A short automatic state + a Customize fold »**, one helper for every settings page (`window.__KB_CUSTOMIZE__`, like `__KB_SKEL__`): a page opens on
  what already runs by itself (one sentence, one status dot) and keeps its knobs under one fold that is shut until the person opens it and that remembers the
  choice. `h(window.__KB_CUSTOMIZE__.Fold, { id: 'memory', state: 'Memory is on and tidies itself.', tone: 'on' }, …the knobs…)`;
  `read(id)` / `write(id, open)` are its store. A page of another bundle falls back to its own markup when the helper is not there.
- **The person's field of work on the pages** (`window.__KB_DOMAIN__`, read-only, see `docs/dev/domain-packs.md`): `field()`, `label(rowId)` (the menu's word for a row),
  `skills()` and `connectors()` (what the saved field and goals put forward), `installSkill(name)` (a skill this plugin ships), `openKit()`, `subscribe(fn)`.
  The Skills, Connectors and Dashboards bundles read it at each draw; without it, or with no saved field, their pages are unchanged.

## Host routes

All under `/kybernos/` (plus `/kybernos-technique/{renderer,vendor/three}.js`). Most writes check `sameOriginStrict` (loopback
`Origin`/`Referer` against the real socket port). Also an agent tool `kybernos_report_feedback` and the projection `kybernos.calls`.

| Family | Routes |
| --- | --- |
| Teams, projects | `load` `yaml` `save` `create` `ui-save` `menu-save` `active-set` `project-data` `workspace-ui-save` `workspace-skills` `workspace-connectors` `pins` `share` `avatar*` `member-*` `team-portraits` `team-cap` `yml-proposer` `yml-appliquer` |
| Runs, insight | `runs` `runs-index` `calls` `calls-index` `search-content` `insight` `insight-save` `quality*` `aa` `starters-suggest` `salary-detect` (purpose not verified) |
| Deliverables | `art-origin\|read\|previews\|reveal\|raw\|action\|progress\|load` `doc-raw` |
| Automations | `tasks` (POST; scheduler ticks every 30 s), `tasks/apply` (POST, a cloud computer's reporter only: applies one automation published from the person's laptop, with a token kept in the profile and no signed session; `automation-published.mjs`, `docs/dev/computers.md`), `automation-load` (GET: how loaded the machine is and how many runs may start, see "The cap on runs started at once"), `tasks/occurrences` (GET `?from=&to=`, read-only: when the active scheduled automations will run, see "The Automations board"), `tasks/runs` (GET `?ids=&detail=1`, read-only: what each run did, read from the engine's session journals, see "The runs of an automation"), `automation-skills` (GET `?id=`: how far an automation is from becoming a skill; POST `{id}`: write it, see "Stable automations become skills"), `hooks` (public webhook: secret + 60/h default limit) |
| Tools catalog | `tools/state` (per tool: mounted, `disabled`, `canSwitch`), `tools/apply` (`install` with dry run, `revert`, `disable` / `enable`; dated backup of the profile patch, restore) |
| Voice, TTS | `voice/{config,transcribe,save}` `voice-sample*` `tts/{config,voices,speak,cache,cache-trim}` (engines: `say`, `piper`, `supertonic`, `edge`, and `models`, the speaking models of the user's own providers) `models/audio` `models/audio/{probe,speak,listen}` (the audio models of the providers set up in Models, how each is asked, and using it) `image-models` (live calls moved to `@local/kybernos-call`, which speaks through `tts/speak`) |
| Widget, gateway | `widget.js` `widget/api/{config,conversations,message,account,history-delete,reply}` `gateway/{status,approvals,approvals/decision}` |
| Feedback box | `feedback` (POST: one line appended to `kybernos/feedback.jsonl`), `feedback/export` (GET: the file's content), `feedback/send` (POST: the same form posted to the linked server's relay with the device token). Strict write guard on all three (same-origin AND DSH's signed session, `session-guard.mjs`); Save and Copy send nothing, see "The feedback box" below |
| Language, static | `i18n-{translate,models,store,job,quality,packs}` `languages-pubkey.json` `icons` `icon` `onboarding` `vendor/leaflet.*` `kb-places.js` |
| Page texts | `i18n` (GET/HEAD, `?lang=fr,en`: the two files of `i18n/` as `{ ok, langs: { fr, en }, missing }`, ETag, no guard: public static strings; `i18n-files.mjs`) |

## The texts of the pages (`i18n/fr.json`, `i18n/en.json`)

Every text of the core's pages is a key of `kbt('some.key')` and lives in two flat JSON files, one per language: `i18n/fr.json` (the French of Kybernos, which the code calls `kybernos`) and `i18n/en.json`. They are not in `client.js` any more (they were 2,330 lines of it).

- **Add or change a text**: edit the SAME key in both files (one entry per line, `"tasks.x.title": "…"`; `{name}` placeholders must match in both). `node packages/kybernos-plugin/test-i18n-files.mjs` fails on a key that is in one file only, an empty text, a placeholder that differs, a key twice, and a `kbt('literal')` of `client.js` that has no text.
- **How the page gets them**: the host puts both files in every page, as a data block `<script type="application/json" id="kybernos-i18n">` in `<head>` (DSH's `webserver/index-inject`, `i18nIndexRows`). The first thing the client's factory does (`kbDictLoad`) is read it and build `KB_T = { key: { kybernos, en } }`, the shape the table always had (`window.__KB_T__`, read by the language plugin, is the same object). A page with no usable block makes ONE synchronous `GET /kybernos/i18n?lang=fr,en` instead. Both are immediate on purpose: `kbt` is called while the factory is still being evaluated (menus, side tabs, view registration), and a plugin client is a single script the engine runs in one go, so a later answer would leave those first texts as bare keys. The block is what a phone on the phone link reads: its requests go through a service worker, which a synchronous request bypasses (it showed bare keys until 2026-11-29).
- **When a file cannot be read** (no route yet because the host half was not restarted, a corrupt file, no network): the block and the route leave that language out and the client keeps what it got. `kbt` then falls back to the other language (English first, then French) and only then to the bare key; DSH starts in every case. After a change of `index.js` or `i18n-files.mjs`, restart DSH once: the route lives in the host half.
- **Tests that need a text** read it through `lib-i18n-test.mjs` (`entry(key)`, `hasEntry(key)`, `table()`), never by matching lines of `client.js`.

## The Automations board

The Automations page has four views behind one switch in the shared toolbar: **Columns**, **Calendar**, **Cards** and **List**. The List is the
screen that was there before and is still the default; the choice is kept per browser (`kybernos.toolbar.automations`). Search, facets
and favourites of the toolbar apply to all four; the sort applies to the List and to the Cards.

- **Cards**: one card per automation with its name, what starts it, its mode, an on/off switch and four figures: **Last run** (relative
  time), **Success** (the share of the last 20 runs that are not recorded as failed), **Runs**, **Duration** of the last run; and the
  **Tools** the last run used. The first three come from `tasks.json`; duration and tools come from the journal of the NEWEST run of each
  automation only (one journal per card, through `GET /kybernos/tasks/runs`). A failed last run puts an orange outline and « To review »
  on the card. There is no token and no budget figure: the journals hold no token count and nothing here spends money (the Usage plugin
  owns tokens, and only for what a browser watched).

- **Columns** are states of RUNS, not a ranking (nothing is draggable): *Upcoming* (the stored next run of each active scheduled
  automation), *Running*, *To approve* (a run the engine holds for a person, then the last run of an automation when it failed, 7
  days) and *Done, last 7 days*. A webhook-only automation has no time: it is a chip above the columns. Paused ones are counted in a
  footnote, not drawn. Actions: Run now (the existing `run-now`), See session, Approve / Refuse, Retry, See journal.
- **Calendar**: a week (default) or a month of days in the browser's zone. Past runs come from each automation's `history`, planned
  runs from `GET /kybernos/tasks/occurrences`; several runs of one automation in a day fold into "name ×N". A click opens a strip with
  the run, its state and the same actions. A day of the month grid opens its week.
- **States**: skeleton while the host has not answered; the existing first-automation screen when there is none (it names the
  `automation-creator` interview); a banner with a retry when the host stops answering or when an automation is more than three
  minutes overdue (the scheduler is not running); columns and week stack on a narrow panel, the month stays a grid.

What it knows, and where from (nothing is invented; what it cannot know it says):

| Fact | Source | When it is not known |
| --- | --- | --- |
| a run, its time, "failed" and its reason | `history` of `tasks.json` (last 20 entries per automation) | a day with no entry has no run: a past slot is never drawn as done |
| a future run | `tasks/occurrences`, expanded with the scheduler's own matcher (`kbComputeNextRun`, same code as the tick) | the page shows the past and each stored next run; a note says the plan is unavailable |
| "can never fire" (a date that passed, `0 0 31 2 *`) | the same matcher, `kbNeverRuns`, with the scheduler's own message | |
| running, waiting for an approval, a question, a plan review | the engine's session status in the browser (`uiSession.sessionStatus` and `sessions.list`), the data its own sidebar shows; played live against a real engine with a stub model (`check-automations-board-live.mjs --stub-model`) | a session the page cannot see (deleted, not listed yet) is "started": no outcome is claimed and no button leads nowhere |
| ended | the engine lists the session and it is neither running nor waiting | said as "the session has ended", never as "succeeded": the board cannot read the result |

Not available: the Agent Team an automation belongs to (`tasks.json` has no such field, so the card shows its approval mode),
costs (a separate plugin will own them), a run's duration and its outcome beyond the above, and runs older than the last 20 of an
automation. Approve / Refuse answer the request the engine holds, with the same call as its own approval panel, and only exist while
that request is pending in this browser: with no page open, such a run waits (README "Automation approvals" below).

The route is bounded: a window of at most 45 days, 200 runs per automation, 1000 in all, 800 ms. A schedule too dense to list is
reported as truncated with the instant the list stops. It reads `tasks.json` and writes nothing; it has the guard of `tasks`
(same origin, signed browser session) and the Host fence of every route of the bundle. Pure logic: `automation-occurrences.mjs`
(host) and the `KB-AUTOBOARD` block of `client.js` (browser).

## The Flow of an automation, and what a node says

The Flow view of the Workflow tab is the text read as steps (numbered lines), drawn as nodes you can drag. A node shows its title on two
lines (never overflowing) and its step number; a click opens a panel beside the canvas: the type (Trigger, AI, Action, Flow), the title,
the **whole instruction** (the title is cut at 84 characters), **how it runs** (a model step is `ai.run`, an action is `tools.call`, the
same rule as the Code view), a « Guard » mark when the step starts with PREFLIGHT, Previous / Next to walk the steps, and « Edit in Text ».
Nothing in the panel is written: the text stays the source.

## Where the runs of an automation land (its workspace)

A DSH workspace is a folder the engine adopted (the page calls it a project), and a session lives in one: it is where the run's agents
work and where the files they write stay. Each automation has **one workspace choice** (the **Workspace** field of its form, where the dedicated workspace is the first option and is not listed a second time; the id is kept
as `workspaceHint` in `tasks.json`; the detail page says « Workspace: X »):

- **A workspace of the person's own**: every run lands in it.
- **No choice** (the default, and what the automation-creator skill and the templates produce): the runs land in ONE dedicated workspace,
  **« Automations »**. The host makes it on first use: it creates `<dsh home>/kybernos/automations` and asks the engine's registry to adopt it
  (`workspaceRegistry.create(path, 'Automations')` returns the workspace it already has for a folder it owns, so asking at every run is safe).
  Before this, a run with no choice landed in whichever workspace was first in the list, which was the assistant's own.
- **A workspace that was deleted** after the choice: the runs go to the dedicated one (never to a guess), and the page says so.
- **The engine cannot make a workspace** (an older registry, an unwritable folder): the first workspace of the list, as before. A run is
  never lost for this.

The rule is `automation-workspace.mjs` (pure) and `kbTaskWorkspaceId` in `index.js`; the route refuses an id that is not a plain id
(`invalid workspace`), keeps the choice when an edit does not send one, and clears it with `null` or an empty string. A copy keeps the
choice; an export does not (an id means nothing on another machine).

## Discover: templates

The **Discover** tab of the Automations page (next to **Yours**) lists ready-made starting points: thirteen templates in four families
(Social media, Prospecting, Customer service, Skills), as compact cards (icon, title, two lines, cadence, a tag and « +N », the apps involved,
« Import » on hover). A card opens the page of its template: a cover, what it does (the steps, model step or action), the questions the
chat will ask, what you will need, and the rules written into the steps. The data and the text of the chat are the pure `KB-AUTOTPL`
block of `client.js` (every text is an English / French pair; the other languages read the French as a key like the rest of the page).

- **The daily TikTok video** (`social-tiktok`) asks for no key: its pictures, videos and voices are the models of the person's Kybernos account (see
  `docs/dev/creation-models-contract.md`), chosen once with the `tiktok-studio` skill (a primary and a backup, validated by the person) and checked at
  every run. Nothing is generated before the person approves the price, and nothing is published: the video only reaches TikTok as a draft. The
  `social-daily` pack offers the account's models first in its providers question and no longer starts with pasting keys.

- **A template is a starting point, not an automation.** « Import » and « Use this template » open a NEW chat (the same call as
  « Create » and « Edit in chat ») whose draft names the `automation-creator` skill, carries the template (what starts it, the draft
  steps, the questions with their options, what to connect, the rules) and asks for a real task that stays **OFF** until everything is
  connected. Nothing is created by clicking the card. The first line of the draft is « Follow this conversation in my language: French
  (fr) »: the page's language, read at the click (so it follows a change of language in DSH), named in English with its code for the model
  (`kybernos` is the French of the page); no language, no line.
- **Nothing the engine cannot do is promised.** A cap, a hand-over or a memory check in a template is an instruction written into the
  steps, not a mechanism of the engine; the scheduler has schedules, one date and webhooks, so a template that « starts on a message »
  says a webhook calls it. No template speaks of a budget or a payment: there is no runtime for them (test-automation-templates.mjs fails
  on those words).
- **The integrations show their real logos.** The apps of a template (the round tiles of a card, the **Integrations** list of its page) use the
  logos of the connectors catalogue, the one the Connections page draws: one GET of `/kybernos/composio/catalog` (the connectors plugin's
  host route), kept for the session, each SVG filtered when it is read (a plain `<svg>`, no script, handler, foreign object or external
  link) and put on a white tile. An app the catalogue does not know (Twilio) keeps its initial in a round tile, and so does every app when
  the connectors plugin is off or the host does not answer.
- **No image file is shipped.** The repository holds no media (`garde-depot.mjs`), so the cover of a template page is drawn in code (two inks on
  paper, halftone dots, a misregistered glyph), the compact cards carry no cover at all, and the logos come from the catalogue at run time.

## Core automations: « Tidy memory & lessons »

A few automations exist by themselves: Kybernos makes them, so housekeeping happens without anyone setting it up. Today there are two:
**Kaby’s weekly review** (`core: 'kaby-review'`, every Monday at 07:30; see « Kaby’s weekly review » in `packages/kybernos-memory/README.md`), made and
kept by the same rules as the other one, and
**Tidy memory & lessons** (`core: 'memory-tidy'`, French « Ranger mémoire et leçons »). The pure part is `automation-core.mjs`;
the host applies it in `index.js`.

- **What it does.** Every day at 03:30, local time (cron `30 3 * * *` in the machine's zone, like any automation made without one), on this
  computer, it calls the `memory_tidy` host tool once (registered by `packages/kybernos-memory`) and answers in two plain lines what changed,
  or that nothing needed tidying. Its prompt forbids every other tool and any deletion by hand; when the tool is not there (the memory
  plugin off or too old), the run says so in one line. Its runs go to one chat (`sessionMode: 'home'`), not a new chat every night.
- **Approvals `auto`.** It only touches the lessons and the memory of this computer, and everything the tool changes can be undone; its
  template says so in its rules. It has no certification-gate record, like the other automations Kybernos makes (« Learn my business »).
- **Made once.** When the host starts and `tasks.json` is readable, a missing core automation is made, switched on, unless the ledger next
  to `tasks.json` (`core-automations.json`, mode 0600) says it was made before (`seededAt`) or deleted (`deletedAt`). The check and the
  write run inside a `tasks.json` mutation (same lock, same queue), and the ledger is written only once `tasks.json` holds the task: two
  starts never make two, and a crash in between makes it again rather than losing a deletion. A damaged ledger or store makes nothing.
- **The person decides.** It can be paused (kept across restarts), edited (the stored `core` stays: `kbSanitizeTaskInput` never copies a
  `core` from a body, so the page cannot set or change it) and deleted. The **Delete** action writes `deletedAt` before the task goes, and
  refuses when it cannot; a core automation removed in any other way (the `automation-creator` skill, by hand) is not made again either,
  because the ledger already says it was made. The **Discover** template `memory-tidy` (family Skills) makes it again from the page.
- **On the page.** The List shows a small **Core** tag (« Socle », the shared `kbm-tag` style) after the name, and the name in the page's
  language while it is still the stored one. Its delete confirmation adds that it will not come back by itself.
- **Tool profiles.** A restricted session keeps the tools of `NAMED_TOOLS` (`memory_tidy`, `skill_scout`) when its first human message names
  them (`tool-profiles.mjs`): a run must not lose the one tool it exists for. A session restricted at creation (a code workspace) is
  widened once for those names, before its first request. At the start of a later turn, send a standalone `Enable Browser Use`
  or `Enable Computer Use` message to expose already mounted tools in this agent's restricted profile. Use `Disable` instead
  of `Enable` to reverse it (French: `Active` / `Désactive`). This does not install plugins, change approvals, revoke tools
  in an unrestricted profile or persist the opt-in across agent recreation. Tools reports profile configuration, not session readiness.
  For Playwright, a standalone `Active Browser Use` also works while Tools is loading the driver. The request waits up to
  two minutes for the first registration in that live agent only. `Désactive Browser Use` cancels a pending request.
  Driver unload invalidates a bound request; no fallback driver is started. DSH captures schemas before `agent/pre-step`,
  so the tools appear on a model step after initialization, not in an already assembled request. Switch off the driver in
  Tools to remove agent-local tools.
  This relies on Cordis reporting the Playwright registration while the plugin is running; other drivers keep their native lifecycle.
- **Tests.** `scripts/test-core-automation.mjs` (end to end on the real host, temporary homes), `test-automation-templates.mjs` (the
  template, the name, the mark), `test-tool-profiles.mjs` (named tools). The route tests that count tasks start with a ledger that says the
  person deleted it.

## Team: automations a team shares (the « Team » segment)

A third segment, **Team**, next to **Yours** and **Discover** (the team's initial and, for an owner or admin, the count of proposals waiting). A Team keeps a private
catalogue of automations: a member proposes one of theirs, an owner or admin approves it, every member installs it as a **paused copy that belongs to them**. The
contract with the server is `docs/dev/team-automations-contract.md`; this page is its third piece. The block is `Team automations` in `client.js` (the pure rules between
`<kbta-core>` markers, then the screens, then `kybers: team automations styles`), every text a `kbta.*` key in both languages.

- **Three halves that do not import each other; the page moves the data.** The relay `/kybernos-cloud/team/automations*` (kybernos-cloud: list, `item`, `check`, `add`,
  `review`, `retire`, `delete`) gives the shared catalogue; the local routes `/kybernos/automation/team-{pack,copies,install,update}` (this plugin's host) read and write
  the person's own automations. The server never sees a local id, and a prompt never goes anywhere but to the relay (to propose) or to the host (to install).
- **The segment says why it cannot be used, in words.** The summary call is `…?view=approved&limit=1`. A page that is not JSON means kybernos-cloud is not loaded: the
  segment is not drawn. Otherwise: signed out (`non connecte`, `non_connecte`, `connected: false`), no plan (`plan_required`, `offre_requise`), a personal space (the same
  answers, told apart by `/kybernos-cloud/status`: the active space is `personal`), no team space (`aucun_espace`), a server without the routes (`not_on_this_server`),
  a session that ended (`reconnect_required`) or a dropped connection (`network`) each have a screen with one way out (open the account sheet, the page of the plans of the
  active server, Settings › Servers, Try again). A word nobody planned is a screen too, with its code. Every word of the relay or of the host has a sentence
  (`kbta.e.*`), and a refusal never leaves a sheet on « Sending… ».
- **Approved / Mine / To review** (owners and admins only), a search over the name, the description, the author and the apps. A row says When (the page's own words for a
  schedule: no zone in a Team definition, each member reads it in theirs), Needs (an app that is not connected says so), the version and the author, and one button:
  **Install**, **Update to vN** (the copy is of another version) or **Installed** (off). That is decided by `kbtaRelation` from `team-copies`, never by the server.
  An owner or admin also has **Retire** (after a confirmation: members keep their copy).
- **Propose** (the row action « Propose to team… » of Yours, the page of an automation's ⋯ menu, or the button of the tab): choose one, the host packs it (`team-pack`),
  the sheet shows what the team will see, a **short description** (pre-filled from the host's sentence, editable, 1 to 500 characters once trimmed) and what never travels,
  then a **dry run** on the server (`…/check`) says « Checked » or shows the secret by field and line (the line itself, with anything that looks like a secret hidden). The
  note is limited to 2 000 characters, never cut for the person: Send stays off and says why. Name, description and prompt go trimmed. An owner or admin **adds**: the
  sheet says it is available right away.
- **Review**: the proposal and, for an update, the approved version it replaces are downloaded (the only prompts the tab fetches); « Changes since vN » is a line diff
  plus what changed in the name, the time and the apps. Refusing needs a reason (2 000 characters at most).
- **Install**: where it runs (this computer, or the cloud computer **only** when the « Where it runs » card of the automation's Overview would allow it, `kbwBlock`, otherwise off with that reason),
  how it asks (**Ask me first** by default), and the switch « Turn it on after installing ». **The page, not the host, knows which apps are connected** (the Connectors
  state the project pages read): while an app the automation needs is missing, or cannot be told, the switch is off and the host is sent `turnOn: false`. A copy for the cloud is
  installed paused here, linked to the computer (`cloud-link`) and sent with the person's zone; if the computer refuses, the link is undone and the copy stays here.
  An every-minute rhythm (the host answers `frequent schedule`) is a question to the person; `confirmFrequent: true` goes only after their yes.
- **Update**: what changed since the version the copy was made from is computed from the mark's `base` (read from the automation list: `team-copies` does not carry it);
  an untouched copy is simply replaced; an edited one asks (**Keep my copy**, **Save mine as a separate automation, then update**, **Replace**) and **starts on the choice that
  loses nothing**. « Keep » asks the host nothing.
- **What the contract leaves open, and what the page does.** The version has no number in the contract: the page says « v4 » when the row carries `revision`, else `#` and the
  first seven characters of the hash. The relay's list is read as `automations` and an item as `automation` (or the row itself), in the server's spelling (`proposed_by_name`)
  or the relay's (`proposedName`). A member has no « Delete » on a proposal that is not waiting (the server only lets them withdraw one that is).
- **Tests.** `test-team-automations-client.mjs` (the rules, every string in both languages, the screens rendered from fixtures against a fake relay and a fake host, every
  refusal), `scripts/test-help-button-names.mjs` (the Team step of the help card); the real GUI, on a sandbox, with the relay and the host faked:
  `source scripts/sandbox/env.sh && node scripts/check-automations-team-live.mjs --shots /tmp/shots`.

## The page of one automation: Workflow and Sessions

The page has two tabs (the same segmented control as Yours / Discover), **Workflow** (the one it opens on) and **Sessions**. Its header keeps
**Run now** and the switch; Edit in chat, Schedule and Delete are in a « more » menu (`detail-more`). There is no Webhook tab and no Journal tab any more: the webhook
is a card of the workflow, and what the Journal said is under the run in Sessions.

### Workflow

The workflow is the numbered steps of the automation's text (`kbTaskSteps`); a text with no numbered step is one card, its whole instruction.
Flow (the cards), Text (the source, editable) and Code (read-only) are three quiet icons in the toolbar of the frame (the canvas, or the box that
holds the text or the code), Flow first, with the style button beside them; « Text is the source » is a note at the bottom of the frame.
The frame is as tall as its cards need (`fitHeight`), not a fixed height, and one step lighter than the page.

- **The cards.** A trigger (the schedule; the webhook too when the automation has one), the steps, and the record of the run. A card is told
  by its id (`schedule`, `hook`, `s1`…, `log`), so adding a webhook moves none of the others. A click opens the panel of the card: what it
  is, the whole instruction, how it runs, a guard mark for a check that must pass first, Previous / Next.
- **The webhook is the settings of its card.** Its panel has the address (hidden until « Reveal »; « Copy » copies the whole address), « Test »,
  « Regenerate » and « Revoke » (both ask first). An automation with no webhook offers « Create webhook » in the schedule's panel; creating
  it draws the card and opens its panel. The host routes are the same as before (`hook-generate`, `hook-revoke` of `kybers/tasks`).
- **What the runs used.** A strip above the canvas says, from the newest five runs whose journal was read, which model answered (and whether
  it was chosen or the profile's default), the teammates of the Agent Team with their models, the skills, the apps (connectors, with the
  logos of the connectors catalogue) and the tools, each with how many times it was seen. A step card carries the model, plus one skill, app or
  teammate its own text names; its panel has a **Uses** section (model, Agent Team, what the step names). Nothing is guessed: before a
  journal is read the strip says what it will show, and a step is never tied to a tool call it cannot be tied to. The host says it:
  `summarizeRun` (`automation-runs.mjs`) gives each call a `ref` (`skill` by its name, `app` by the server of an `mcp__<server>__…` tool, or
  the first word of Composio's tool slugs, `agent` for `spawn_teammate` / `team/member` events with the model of the spawn result, else
  `tool`) and a bounded `uses` for the whole turn. Host code: it needs a DSH restart (an older host gives the model alone).
- **The cards move.** Drag any card: the wires follow and stay at right angles. The arrangement is kept per automation, in this browser
  (`kybernos.flowpos2.<wf|run>.<id>`, an offset from the default place, so it survives a change of style); « Tidy up » puts the cards back.
- **Nine styles.** Kybernos (follows the app), Node-RED, Blueprint, Paper, Soft, Ledger, Atelier, Journey and Metrics, in a menu on the
  canvas. A style changes the cards, the wires (right angles, curves, dashes, dots), the arrowheads and what a card shows; it is one choice
  for the whole page (`kybernos.flowstyle`), shared by the workflow and the graph of a run. All of it is CSS and custom properties
  (`kbfc-*`): no library, no image.
- **Where the code is.** The layout, the routing of a wire, the offsets and the scale are the pure `KB-AUTOFLOW` block of `client.js`
  (`test-automation-flow.mjs`: no right-angle wire goes through a card of the default layout, for every style); `KbFlowCanvas` draws them.
  This one canvas draws every graph of the plugin: the workflow and the runs of an automation, the Flow of the Journal (a chat, or a run in Sessions) and the Workflow tab
  of an Agent Team. React Flow is gone (it could not wrap a wire around a row, and it carried its own dark-only colours).

### Sessions (executions, graph, logs, and what the Journal said)

Nothing is written, nothing is guessed from what a model said.

- A line of figures (runs, failed, median duration, slowest), then the list of executions: a dot, the date, how it ended and how many tool
  calls (the newest eight, the chosen run whatever its age, then « N more »). On the right the open run: its date and a badge (how it
  ended), then the run **read as the chat's Journal** (the same shell as the chat's Journal tab, embedded: no big title, the chat's input bar
  and scroll left alone): **Story** (the default: figures, the cost per model, the apps with their logos, the skills used and created, the
  approvals with who allowed them, the files and links delivered), **Flow**, and **Advanced**, which is this pane's own view of the run:
  a line that says who ran (the model and why), how long, how many calls and whether anything asked for an approval, then its
  **graph**, drawn on the same canvas as the workflow (a card per tool call: title, duration, what it stands for, status, and on each wire the
  size of what the step handed on; more than seven tool calls show the first six and a "+N more steps" card). A card opens an
  **inspector** at its right (this run: status, think and run time, output size; what it did; what it got and gave, one line each and « Show
  raw data » for the 420 characters; what it used), and a failed run opens on the step that failed. A run with no chat, a chat whose journal
  cannot be read, or a host where the Journal did not start shows that Advanced view directly (the Journal is read with `GET /kybernos/journal`).
- In Advanced, under the graph: what that run used (Agent Team, skills, connectors, tools; each card of the graph says what its call stands for)
  and the **approvals** that were asked (nothing when none was). Under the open run, in every view, the **Lessons** card: how many runs in a row the
  automation has had since its last failure, and, once that reaches the number chosen in Settings › Automations, a **Create skill** button
  (see « Stable automations become skills » below).
- A **run** is one session. `tasks.json` also keeps, for a failed run, a line the run wrote about itself afterwards (it has no session
  id): that line is a note on the run it follows (within 10 minutes, one note per run), not a run of its own. The tab counts runs.
- **The list** (the page that lists the automations) has a **Success** column: a percentage and the last ten runs as bars, from the history
  alone (the journals are not read for a list).

The Sessions tab only reads, but for that one button. Where the runs come from: `GET /kybernos/tasks/runs?ids=a,b` (at most 20 plain session ids) opens each session with the engine's own
`sessionPersistence` (`open(id, 'read')`) and summarises its **first turn** with `automation-runs.mjs`: the turn's clock, the engine's
`turn/end` reason (read as `session-outcome.mjs` does), the models the requests were routed to, whether a model was chosen on purpose,
each tool call with its think time, run time and output size, and the approvals asked and decided. `detail=1` (one id only) adds the
Input and Output of each step: control characters out, one line, 420 characters, long token-like strings and e-mail addresses masked.
Later turns of the chat are a person's, not the automation's: they are counted, not summarised. The route has the guard of `tasks`
(GET only, same origin, signed browser session) and the Host fence of every route of the bundle.

What it does not know it says: a run whose journal cannot be read (route absent on an older host, journal deleted) is "Not read",
never "Completed", and the list still shows its time and the status `tasks.json` recorded. The page asks with its own `fetch`, not
`host.call`: a 404 from `host.call` would switch every other route of the page off until it is reloaded. Pure logic: `automation-runs.mjs`
(host) and the `KB-AUTORUNS` block of `client.js` (browser).

## The List, readable schedules, and « Edit in chat »

- **The List** is one grid: the header and the button of each row share ONE column declaration (`.kba-rowhead`, `.kba-rowbtn`), the
  row's actions and its switch have the same fixed width in both, so a header always sits over its cells. The card lays itself out by
  its own width (a container query): five columns, three below 940 px (no origin, no session count), one block per row below 700 px
  (the header goes, the actions drop under the content below 520 px). The actions (Edit in chat, favorite, clone, export, delete) are at the right, shown on
  hover and on keyboard focus and always on a touch screen; a starred row keeps its star. The line under the name is how the
  automation runs (Ask me first / Always allow, notifications): `tasks.json` has no Agent Team field to show.
- **Schedules in words** (`kbCronHuman`, pure, tested): every N minutes / hours (only steps that divide the hour or the day: « every 5
  hours » would be 0, 5, 10, 15, 20, then 0 again), hourly, every day, weekdays, any one weekday, a day of the month 1-28. Anything a
  sentence cannot say exactly stays the cron expression (31st, a month, a list), and the tooltip of every schedule is its expression and
  its zone. A schedule in ANOTHER zone than the person's names it (`Every day, 08:00 (Kolkata)`); an interval has no wall clock and
  names none. Dates are one style, the board's own (`Yesterday · 08:00`, `Sat, Oct 17 · 10:00`, the year when it is not this year), in
  the person's zone and language; `kbFmtWhen` (dd/mm) now only serves the Cloud Computer card.
- **The Schedule form** has a time field next to the presets; a preset sets the days and keeps the time. A custom expression (every 6
  hours, a list) has no single time, so it shows no field.
- **A schedule that runs more often than every 5 minutes** needs a yes: `POST /kybernos/tasks` (create, and update when the cron
  changes) answers `{ ok: false, error: 'frequent schedule', everyMinutes: N }` unless the task says `confirmFrequent: true`; the
  `automation-creator` script refuses it unless the specification says `confirmedFrequent: true` (the agent adds it only after the
  user's yes). One minute stays possible once confirmed.
- **Edit in chat** (the row, and the page of an automation) opens a NEW chat the way « Create » does (`kbStartChatText`): a draft, never
  sent, that names the `automation-creator` skill, says this is an edit, and carries the automation as it stands (id, name, words and
  cron of its schedule, approvals, notifications, steps; never the webhook secret nor the history). The skill's script, given the `id`,
  replaces that automation in place (history and webhook kept, next run left to the scheduler); an unknown id writes nothing and creates
  nothing. The form stays the manual way, and is what opens if no chat can be started.

## Automations settings, and DSH's own « Automation tasks »

Settings › Automations has three switches and one choice, kept in `$DSH_HOME/kybernos/automation-settings.json` (rules in `automation-settings.mjs`):

- **Pause all automations**: the scheduler's tick does nothing while it is on. What came due fires once at the first tick after it is
  turned off (the scheduler's own catch-up); nothing is lost or skipped.
- **Show DSH's own « Automation tasks » list**: off by default. DSH's own scheduled-tasks entry overlaps the Automations page, so the
  menu hides it (the row is found by the React key `schedules`, the same in every language). It is a separate store: the tasks it
  lists are not the ones of this page, and they are one switch away.
- **Suggest skills from stable automations** (on by default: a suggestion is not active before the person accepts it; the key is still `autoSkill`) and **Stable after** (3, 5, 10 or 20 runs in a row without a failure, default 5; the
  history keeps the last 20 runs, so 20 is the most it can see): see the next section.

### The cap on runs started at once

The tick used to start every due task together. It now asks `automation-load.mjs` how many automation runs there is room for, and claims only
those, oldest first; the others are left untouched, still due on the next tick (late, never lost). Two facts decide:

- **The level of the machine** (`ok`, `busy`, `high`): memory still available to programs (below 20 % or 400 MB busy, 10 % or 200 MB and under high) and
  the one-minute load average per core (1.5 busy, 2.5 high). Room is the maximum at `ok` (3, or fewer on a small machine, see below), one run at `busy`, none at `high`. macOS memory is
  `kern.memorystatus_level` (what Activity Monitor calls pressure), never `os.freemem()`, which reads about 10 % on a healthy Mac; Linux is
  `MemAvailable`. A fact that cannot be read is treated as free. The thresholds are a first guess, not calibrated on a fleet.
- **The runs going**: the sessions the scheduler created, followed through the engine's `agent/status` (running or idle) and `agent/disposed`. A
  run that never started stops counting after 2 minutes and any run after 2 hours, so a lost event cannot hold a slot for ever.

A run held for more than 10 minutes starts anyway (the cap slows the automations down, it never stops them), and any failure to measure means no
limit. **Not capped, only counted:** a webhook event and "Run now" (an event cannot be queued, and a click is a person's wish). (They are still
lightened, below.)

### The strip, its detail, and the weight of a run

On the Automations page, to the right of the Yours / Discover tabs, a strip shows the machine's load: 24 ticks, the figure, the level, a curve of the
last five minutes and one line (« 2 of 3 runs going · nothing waiting · 2 sub-agent(s) »). A click opens the detail (a click outside or Escape closes it):
three cards, in the manner of a system monitor.

- **Processor** and **Memory**: a ring and a curve each; the memory card also has a segmented bar, Kybernos / other apps / free. « Kybernos » is the size
  of the DSH process itself (its resident memory), not of the tools it launched.
- **Automations**: one pip per slot (running, free, or locked at this level), who waits, the sub-agents going and allowed, the calls held back, and the
  runs going over time.
- In the **List**, the **Columns** and the **Cards**, a run that is going shows its weight under « Running »: time, a curve of its activity (its tool
  calls and its sub-agents', in fifteen-second buckets), « 1 slot » (« N slots » when the automation has several runs going), « N sub-agents » and
  « Lighter run » while the machine is busy; a run held by the cap says « Waiting for the computer » with its place in line (in Columns, only a card of
  the Upcoming column that is due). A card is the same block in both views (`kbLdBlock`), the List draws it as a cell (`kbLdStateCell`); a task the host
  did not start (before a restart) shows a plain « Running ».
- In the **Calendar**, the chip of a run going carries its weight in its tooltip and its label, with a small leaf under its sign while it works lighter;
  clicking the chip opens the detail strip, which shows the same block under the run (or under a due run the machine holds back). The month view keeps
  its dots. A due run held by the cap is not drawn on today's grid (the calendar plans runs at their next time), so the wait is shown in the other views.

**What is measured, and what is not.** DSH is one process for all its sessions, so a run's CPU or memory cannot be told from another's: the weight is what
the run holds (slots, sub-agents, time) and what it does (tool calls). The machine's own figures are measured; the host keeps a reading every ten seconds
for five minutes, which is where the curves come from, and the page reads them every ten seconds. With the reading switched off or a level forced, there is
no gauge (the figure would not be the machine's).

**With cloud computers.** The page also asks `GET /kybernos-cloud/computers` (the cloud plugin; every ten seconds, once a minute while there is nothing to show). When
the person has cloud computers, the detail gets one tab per machine (this one, then each computer, Home first) and the strip follows the one picked: a computer's
level, pressure, memory (in MB: busy under 400, red under 200 of what is available), runs going and waiting are what it said in its last beat (the reporter's
`load`, `docs/dev/computers.md`). A computer that is asleep, waking or silent has a word and no gauge. When another awake computer is busy, the strip says so
on its second line ("Home busy"). The platform keeps the last beat, not a history: the curves of a cloud computer are the readings the page has gathered since it was
opened. A cloud computer has no settings link here. With no cloud computer (or no cloud plugin, or nobody connected) nothing of this shows.

### Lighter runs: fewer sub-agents while the machine is busy

The engine caps the depth of sub-agents (`subagent.maxDepth`), not their number: the model decides how many to start. So when the level is
`busy` or `high` the plugin lightens the automation runs in two ways, both without an engine patch:

- **A line in the instructions** (`systemPrompt.context`, block `kybernos:automation-load`, called at each step): « do the work yourself, at most one
  sub-agent at a time » when busy, « do not start sub-agents » when very busy. It only reaches an automation run (the sessions the scheduler
  created, found by `header.parentSession` for their sub-agents), never a chat a person opened, and it appears at the next step of a run that
  started when the machine was free, and goes away when it calms down.
- **A refusal** (a second `tools/pre-execute` listener, after the MCP gate): a call to `subagent` or `subagent_<worker>` from an automation run is
  answered `{ kind: 'deny', reason }` beyond the limit (none when very busy, one going at a time when busy). The reason is the tool result the
  model reads (« Sub-agent not started: this computer is very busy right now. Do this work yourself in this session. »). It is not queued and not
  asked about: nobody is at the screen of an unattended run. A call let through counts as going for two minutes, or until the engine says its child
  session went idle or was disposed.

Both use the level of the last reading, refreshed by every tick (paused or not) and ignored once older than two minutes: an unknown level lightens
nothing. Not covered: the agent-team tool (a different tool), a sub-agent whose child never appears as a session (its slot frees after two minutes),
and a run's own heavy tools. The page shows « N sub-agent call(s) held back » on the Settings row.

`KYBERNOS_AUTOMATION_LOAD_FORCE=busy|high` pretends the machine is at that level (a drill, a test): the figure of the gauge is then hidden.

`GET /kybernos/automation-load` (same origin, read-only) answers the level, the reasons (`memory`, `cpu`), the runs going, the room, the maximum
and the number of due runs waiting. Settings › Automations shows it as one row, and the board says "Waiting for the computer" instead of "The
scheduler seems to be stopped" when the cap is what holds the overdue runs.

Env: `KYBERNOS_AUTOMATION_MAX_PARALLEL` (1 to 20) sets the maximum; unset, it depends on the machine's memory: one run at a time under 1.5 GB (a 1 GB cloud computer), two under 3 GB (2 GB), three above (a first guess, `SIZE_TIERS`, to be moved by a measurement on a real computer); `KYBERNOS_AUTOMATION_LOAD_GUARD=off` stops consulting the machine
(the level is always `ok`; the maximum still applies); `KYBERNOS_AUTOMATION_LOAD_FORCE=busy|high` forces a level. A container with a memory limit is not seen (the host's memory is read).

### Stable automations are suggested as skills

An automation that has run N times in a row without a failure is a procedure that works; it can be suggested as a skill to use by
hand in any chat. **A fixed rule, no model**: `automation-skills.mjs` counts the runs of `tasks.json` since the newest failure (a history
line with a session id is a run; a line with the status `error`, the history's own or the note a run writes about itself, is a failure).
The skill is the text of the automation (`skillParts`: description with a « Use when… », `whenToUse`, the steps), without the webhook, the history or
any secret. This half **writes no skill**: it hands the parts to the Skills page through the seam `kybernos-skills` publishes
(`globalThis[Symbol.for('kybernos.learned-skills')]`, read at call time; `docs/dev/learned-skills.md`), where they wait as a **suggestion**
until the person accepts (nothing is active before). Accepting writes `$DSH_HOME/skills/<name>/SKILL.md`, **never over an existing skill**, and the
file is the person's own afterwards. What was suggested is kept in `$DSH_HOME/kybernos/automation-skills.json` (`state`: `pending` or `made`), so
none is suggested twice. Without the Skills bundle there is no seam: nothing is written and the route says `the skills page is not loaded`.

- With the switch on (the default), the scheduler's tick suggests the stable ones by itself: at most every 5 minutes, at most three per pass,
  never in the way of a tick (a failure is logged and the tick goes on), and not at all while « Pause all automations » is on. A refusal
  (five suggestions already wait) writes no record, so it is tried again later.
- With it off, the Sessions tab still offers the button; it works only for a stable automation (the host checks the rule, the page sends the id and
  nothing else, never the text to be written). That click is the person's own acceptance: the skill is written at once and the card says so.
- `GET /kybernos/automation-skills?id=` (same origin) says how far an automation is and which skill was made or suggested; `POST {id}` (same
  origin and a signed session) makes it now. Host code: it needs a DSH restart.
- The menu has a **dot on the Skills row** when something waits (a suggestion, or a change Kaby made alone that nobody read) (`KbLearnedDot`, reading `window.__KB_LEARNED__` from the Skills bundle), and the
  agents step of the onboarding says in one line that Kaby learns and the person approves each skill (`ag.learn`).

`GET/POST /kybernos/automation-settings` has the guards of `tasks` (same origin, and a signed session to change). The route is host
code: it needs a DSH restart; until then the page says so and the native entry stays hidden. It takes one key at a time
(`paused`, `showNativeTasks`, `autoSkill`: booleans; `stableAfter`: one of the choices) and refuses anything else whole.

## The new-chat page

On a blank chat, a dock entry (`kybernos-newchat`, order 25) shows the **template shelf** and a one-line **Cloud Computer**,
before the team's conversation starters (`kybernos-starters`, order 30), which are not touched. The shelf shows every type in view,
in one even grid (`kbNcCols`: at most five to a row, the fewest rows, so 16 types are 4 x 4), not in chapters that wrap on their own
(16 types in four chapters: Documents, Media, Apps, Automate; `KB_NC_TEMPLATES`, `KB_NC_GROUPS`). A type whose bundle is not installed is
still shown, with a small tag: « Not enabled » (the bundle exists but this install does not load it) or « Soon » (nothing makes it yet: Audio, Game).
`kbNcChapters(boot, first, true)` returns them marked `off`; without the third argument they are left out, as before. A click on a type prefills the composer and never sends
(a starter still sends); the person's own words are kept (`kbNcFill`). The type stays lit and larger, the others go quiet, and under
them come the **examples** of that type: a picture, a name and a line each (`kbNcExamples`). A click on an example opens a dialog with
the picture and **the request** it starts from; *Use this request* fills the composer, again without sending. The Cloud Computer line
and the menu row read `GET /kybernos-cloud/kyber` (read only) and open the Kyber page; the line keeps the state dot and the actions
its state allows. The pure part is the `KB-NEWCHAT` block of `client.js`, tested by `test-newchat.mjs`; the host half is
`templates-shelf.mjs`, tested by `test-templates-shelf.mjs`.

- **Placement.** On the hero the block is drawn under the composer by CSS `order` on our own element: the dock and the composer bar are
  `display:contents` wrappers of one flex column. (`conversation.composer.dock`, "below the card", is not drawn on the hero: the engine
  renders it for the `composer` variant only.) The DOM order stays dock first, so the keyboard reaches the shelf before the editor.
  The page's scroller centres the hero; with the examples the content is taller than the window, so the scroller gets
  `justify-content: safe center` (`:has` on our own block) or its top would sit out of reach.
- **One colour.** The page uses ink, greys and ONE accent: the theme's (`--dsw-alias-brand-primary`, the token Settings > Theme drives),
  and `--dsw-radius-*` for the corners, so a theme changes the whole page. No hue table, no gradient.
- **Drawings and pictures.** Each type has a small model of its result (`KB_NC_ART`, viewBox 64 x 44): inline `rect` / `circle` / `path`
  carrying classes (`paper`, `ink`, `acc`...) that the page's CSS fills from tokens. An example's picture is NOT in git: it comes
  from the public catalogue (below), and a card whose picture is not on disk yet shows its type's drawing, so a card is never empty.
- **The catalogue.** The examples are data, not code: a public file of the Kybernos server kept on disk by the host, with a text-only
  copy shipped next to `index.js` (`templates-fallback.json`) so DSH starts and the page works offline. Contract, cache and limits:
  [docs/dev/templates-catalogue.md](../../docs/dev/templates-catalogue.md).
- **App templates.** An App example that starts from a kit (`kit`: `ecommerce`, `real-estate`, `recruitment`) is shown only when the
  Apps seam (`window.__KB_TEMPLATES__`) lists that kit; its dialog also draws the tables and their links, and *Use template* creates
  the app through the same door as the Apps page. Ideas the product does not ship a kit for are never shown.
- **It listens.** The dock entry receives the composer's draft (`p.input.draft`); `kbNcDetect` lights the type the text sounds like
  (French and English words, accents ignored, offered types only).
- **Dialog.** In the page body (a portal), a named modal: Escape and the scrim close it, Tab stays inside, the focus goes back to the card.
- **Live check.** `node scripts/check-newchat-live.mjs [--shots <dir>] [--pictures <dir>]` runs the page in a throw-away Chrome against
  the real GUI; the host routes are answered there by the real `templates-shelf.mjs` (no restart of DSH needed).
- **Not done on purpose** (no seam in the engine): an animated placeholder, or Tab-to-adopt inside the composer.

The page headline is changed in place by a sweep on DSH's own hero (`titleGroup` / `previewBadge`; the two strings are locale keys with no
slot, and `locale.register` throws on duplicates): a different line from a pool of 28 (`kbnc.hero.<n>`, FR/EN) each time a new chat
page appears, never the previous one, and the « Preview » badge says « Beta », small. The K stays inline, left of the title.

## The face of a project or a team (cards, rows, headers, Marketplace)

Every surface that shows a project or an Agent Team draws it with the same face (classes `kb8-cf-*`, pure block `KB-CARDFACE`, React pieces
`kbCfTile` / `kbCfIcon` / `kbCfFig` / `kbCfWatermark` right after it). The toolbar, the Skills cards and the small tiles inside a project's own
lists (threads, documents, creations) are not part of it.

- **Tile.** The colour a person picked is a pale ground with the glyph in that same colour: no solid block, no outline. The glyph is only
  deepened as far as 3:1 on its ground needs, once per scheme (`kbCfGlyph`; the tile carries `--kb8-pgl` and `--kb8-pgd`, the CSS picks one, so
  a theme switch never leaves a stale colour). No colour: the platform grey and a grey glyph, never black (in the light scheme the three layers of
  DSH are all white). An Agent Team with a picture keeps its picture; « in this chat » is a dot on the tile. One recipe, five sizes: 34 (list
  rows), 42 (cards), 46 (Preview dialog), 56 (page headers), 96 (avatar preview of an Agent Team). The catalogue of kybernos.app draws its text
  glyph in the same tile (`kbCfTile(colour, 'LI', 42)`). In the icon pickers the chosen icon takes the chosen colour.
- **Figures.** An icon and a number: threads and creations (Workspaces); agents, where the team runs (cloud / screen) and a dot for its state
  (Agent Teams); agents and « Installed » (Marketplace). The word shows when a figure is hovered or focused, always without a hover device, and is
  the tooltip and the accessible name. A figure that is a state (`.state`, « Installed ») keeps its word shown.
- **Cards.** The watermark (the glyph, large and very light, in a top corner) is hidden at rest and only becomes visible while the card is hovered or
  focused; it never moves. The foot holds the figures on the left and the actions on the right (they wait for a hover). A catalogue entry has no
  watermark (its glyph is a text, not an icon name).
- **Rows** (`kb8-rf`: Agent Teams, Workspaces, Marketplace templates). The card laid flat: tile 34, name, one grey line (the description, the
  mission, or the category and tags; nothing when there is nothing to say), the figures in fixed columns (the rows line up), the star / share /
  clone / export actions on hover (the star of a favourite stays shown), a chevron. Marketplace rows keep Preview and Install in a fixed column;
  under 480 px they drop to a second line.
- **Page headers.** An Agent Team page: tile 56, name, and under it its figures (agents, where it runs, category). A project page: tile 56.
- **Nothing to say, no line.** An empty description or mission is not drawn.

`node scripts/check-cardface-live.mjs` measures all of it on the real page (the plugin client swapped in a throw-away Chrome, nothing written).

## The Roles tab of an Agent Team (models, faces, members)

The tab (`TeamTabMaquette`, `.kbm-root`) is the Team members & models screen wired to the host. Two parts, top to bottom:

- **Team faces**, three lines. The title with the mode (Group + crop / Per portrait) on its right; the image model (the model field below, with « Model »
  inside it); Generate, with the estimate inside the button when the model has a price, and the number of image calls beside it. « Re-crop · free » is a link
  under the scene it acts on, and only once faces exist. The field always draws its own details card: this part has no side panel.
- **Team members**, drawn with the app's own pieces (`KbToolbar`, the card face `kb8-cf`, the row `kb8-rf`, `KbPager`, as on the Agent Teams page): search,
  cards or list (kept per team in `localStorage`, key `kbm.team.<root>.<team>`), a filter by kind of model or « Without a model », a sort (team order, name,
  model), « Add a role », and a **gear** that holds **Model management** (below). Six cards or eight rows a page. A whole card opens its role (it takes the
  full row); hovering shows the details (primary, fallback, needs, persona). A card carries no figures; only a role with no model shows « No model ».
  A role opens into four sections, each a header line with its summary: Identity, System prompt, Requirements (open by default; the Type, Tier and
  Requires icon controls are unchanged), Models (open by default). **Voice** is built but hidden (`KBM_HIDDEN_SECTIONS`): no engine speaks a role's voice yet.

**Model management** is the gear's popover: Mode (Manual / All auto / Per role) with its one-line summary, Priority (Cost / Balanced / Quality), the route
counts read from the roles' resolved models (« 10 of 11 roles on your plans »), a « How Kybernos picks a model » fold, and, when a role cannot reach its
model, an alert with **Review replacements**. A red dot on the gear says the same without opening it.

**The model field** (`KbmCombo`, one line): it shows the current model with its provider and short price; typing filters (id, provider, type,
modalities, capabilities); ↑ ↓ ⏎ pick, Esc closes, a click outside closes. The list is grouped **Your plans, Kybernos, Your own keys, Local**, in that order, and it
shows only the models that match the role's requirements (« 116 of 166 match this role »; « Show all models », and when nothing matches the
requirements or their data is not loaded yet, every model is shown and the footer says so). The details (price, modalities, capabilities,
Artificial Analysis) open in a card beside the highlighted row when the page is set to « Tooltip », or in the side panel when it is set to « Side panel ».
The fallback field starts with « No fallback », and the primary is greyed in it. Picking a model of another type through the search switches the
role's type and clears its requirements, as the old search box did. Auto modes lock both fields (« Kybernos picks »).

**Plans are read from the provider's name** (`kbmRouteKind`: `*-token-plan*`, `*-coding-plan*`, `opencode-go`, `zai-coding*` are plans; a name starting
with `kybernos` is Kybernos; `ollama-*`, `lmstudio`, `local` are local; everything else is an own key). It is a convention of this profile, not a
measurement: a plan that does not follow it lands under « Your own keys ».

**Review replacements** (a dialog) lists the roles whose model is not in the catalogue, not declared, or whose probe failed. Each gets a proposal: on the best
route that has one (plan, then Kybernos, then own key, then local), the same model if the route has it, else the best match for the role's tier and the
chosen PRIORITY. Every row can be changed (a model field) or left out. Nothing is written before « Apply »; Apply does what picking by hand does
(provider, model, no fallback) in ONE `kybers/save` for all the roles. A local role (« Add a role », kept in `localStorage`) is updated locally only.

Limits: the routing modes (All auto, Per role, PRIORITY) still only declare; the host does not route by them yet. Budget is not drawn until it exists.
The fallback field lists the role's own type only.

`node scripts/check-roles-live.mjs` checks all of it on the real page (see `docs/dev/live-testing.md`).

### A role that cannot run: the alert and the optional automatic replacement

No new probe. A role is **failed** when the role status the tab already has says so (`.probe.json`: its provider|model pair failed its check); a role with no model, or
a model the catalogue does not know, is not « failed » (it only appears in the review, as before), and a role on Automatic is never failed (it picks a working model
each run). What the tab does with it (mockup « A role fails: alert, and an optional automatic replacement », 2026-10-29):

- **One banner for the team**, above the members: « N roles cannot run », the model and route, and « Runs that need … will fail until … ». Buttons: *Review replacements*
  (the review dialog), *Replace automatically from now on* (turns the switch on), *Dismiss* (hidden until the set of failures changes; the dot on the gear and the
  « Failed » mark on the cards stay). The card of a failed role says « Failed » in red, its hover card adds *Status* (and the number of tries); the Agent Teams list card
  and row carry the same figure (a red triangle and the count).
- **The switch** « Replace failed models with equivalent ones » sits in the gear (Model management), **off by default**, a preference of the team (`localStorage`
  `kbm.team.<root>.<team>`: `autoReplace`, `replaceLog`, `replaceHold`, `replaceDismissed`, `replaceMovedAfter`). On: every failed role that may be changed
  without asking is switched at once, in one `kybers/save`, the banner turns neutral (« N roles moved to an equivalent model », *Undo*, for a day), and the gear lists
  each change (*Recent changes*, *Undo* on each). It is disabled for « All auto » (not needed) and for a team in the project folder (root `workspace`: a
  proposal, never a change by itself, because the roles file sits in the project and a silent change would show in its history).
- **Who is chosen**: `kbReplaceBest` (the `KB-REPLACE` block of `client.js`, pure, tested by `test-role-replace.mjs`). Routes in order: your plans, Kybernos, your own
  keys, local; on a route the same model when it is there, else the best ranked for the role's tier and the priority. On a priced route the replacement may cost up to a
  quarter more per million tokens (input + output) than the model it replaces; a plan model always qualifies, and an unknown price is no reason to refuse. Above the
  band it is still **proposed** (the review shows it with a note) but never applied by itself. The review dialog and the automatic change use the same function, so what
  you would have been shown is what happens.
- **When it does not act by itself** (`kbReplaceDecide`, the banner says which): a probe note that reads like a refused key (the same key would fail the same way: the key
  comes first), a team in the project folder, a replacement above the price band, nothing reachable, a role you undid for that very failure (*Undo* writes the old model and
  its old fallback back and the role is not replaced again for it), and a role already replaced by itself in the last six hours (no loop).
- **Limits of this phase**: it runs in the page, so it acts when the team's Roles tab is open, has its role statuses and the model prices (it waits for them); nothing
  changes while nobody looks. The probe is not re-run by the tab. There is no « the old model answers again » banner yet: once a role runs on its replacement, no role
  uses the old pair and the tab no longer sees its probe (*Undo* is the way back). The cause of a failure is read from the probe note's wording (a convention).

`node scripts/check-role-replace-live.mjs` plays all of it on the **sandbox** (it writes the roles file; see `docs/dev/live-testing.md`).

## Workspace instructions

An **Instructions** tab on the workspace page (Projects): a text sent with the prompt of that workspace's sessions, next to the account
instructions and the selected style. Stored privately in `~/.dsh/kybernos/workspace-instructions.json` (0600, keyed by the workspace id);
injected through `systemPrompt.context` (name `kybernos:workspace-instructions`, order 150, `interpolate: false`, a `{{` in the text is
broken so it cannot fail the prompt assembly). The session's workspace comes from DSH's own table (`~/.dsh/storages/workspace.json`,
`tables.workspaces[id] = { path, title, sessionIds }`), never from the request. The option « also write it to AGENTS.md » keeps a marked
section in `<workspace folder>/AGENTS.md` (the folder is that table's too; off or empty removes the section and nothing else). Routes:
`GET|POST /kybernos/workspace-instructions` (strict same-origin on both; the POST also needs DSH's signed session cookie, `docs/dev/route-origin-rule.md`). Limit 4,000 characters. Host code: loads at the next DSH start.
`node packages/kybernos-plugin/test-workspace-instructions.mjs`.

## Several Agent Teams in one chat

A plain chat (`cordis`, `standard`) never runs the Kyber preset, so nothing told it that more than one team can work at once. The protocol is the
`kyber-selection` skill in `<DSH home>/skills` (section 6: one Team Lead spawns every crew from one shared roster, seats are never given back, members
named `<team>-<role>`, board tasks `[<team>]`; and, from `kyber-topology`, each team keeps its own declared workflow: the Lead renders it, never invents or
reorders a stage, and only the team's own triage may shorten it, never past its gate or its test); `agent-teams-prompt.mjs` adds a short block to the system
prompt that names the teams and states both rules.
Injected through `systemPrompt.context` (name `kybernos:agent-teams`, order 140, `interpolate: false`, about 900 characters). It lists ids only (a team's
mission is the person's text and never goes in), at most 12, and says nothing with fewer than two teams (a `<DSH home>/kybers/<id>/kyber.yml` each, never
`default`) or when the skill is not installed (it would point to nothing). The folders are read at most every 5 s, so the text is the same from one step to
the next. A child session (a sub-agent, told by `header.parentSession`) does not get it. The block is code, not a file: the text is `renderTeamsBlock`, and
DSH does not keep the assembled prompt anywhere. Host code: loads at the next DSH start. `node packages/kybernos-plugin/test-agent-teams-prompt.mjs`.

## Chat header toggle

A chat's header is busy: tags (Agent Team, Teams), the call button, the **Chat tools** menu, Journal / Trajectory tabs and a
status line under the composer. The chat folds all of that away by default; unfolded is DSH's own header. Three actions go with
it: **pin / unpin**, **rename** and **Show / Hide chat tools**. On an engine with a context menu they are the first rows of the
header's « … » menu (`sessionHeader`, order 10) and the title keeps no button; without one they are three buttons right after the
title. The state is kept per browser (`localStorage`, key `kybernos.chat-tools`).

- Pin and rename make the same calls as the sidebar rows (`kbPinsToggle`, `session.rename`).
- Folding from the Journal or Trajectory tab goes back to Chat first.
- Never hidden: a call in progress (hang-up button), the question of a connected app (`connector-ask`), the plan limit warning
  (`limit-strip`) and the team-space cue (`space-cue`).
- Hidden under the composer while folded: every other chip, « files to save » included, and DSH's context ring.
- Wide screens only: on a phone the header actions are parked by `kybernos-mobile`.

### Chat tools (the « + » of the header)

The occasional actions of a chat are entries of ONE menu at the right end of the header actions (chat header variant B, mockup of 2026-10-22), not a button each:
**send to another session** (kybernos-session-msg), **copy public link**, **copy chat ID** and **full screen** (this bundle; no Fullscreen API, no entry). The call is one
split button (kybernos-call), and the « Teams » chip is drawn only while the chat has a team or a call to validate (`.kbtg-root[data-empty="1"]{display:none}`).

- **Seam:** `window.__KB_CHAT_TOOLS__ = { version: 1, add(tool) → remove, list(), subscribe(fn) }`, published by this bundle. A tool is
  `{ id, order, icon, label, hint, working, available, run({ sessionId, title }) }`; `label`, `hint`, `working` and `icon` are a value or a function (read when the menu opens);
  `icon` is a name of this bundle's icon set, a list of 24-grid path strings, or `{ viewBox, paths }`. `run` may answer `{ ok, note }` or a promise of it: the note is said in a toast
  (`working` is the toast while a promise is pending). A bundle that finds no registry draws its own button (session-msg does), so none depends on this one.
- **Phone:** the root of the menu has no `data-kb` and no `span`, so `mobile.css` parks it like the roots it replaces; each entry is also a hidden button (`.kbct-flat`) that the
  « … » sheet lists by its label, and the « + » itself carries `data-kb-sheet="skip"` (kybernos-mobile leaves it out of the sheet).
- Tests: `test-chat-tools.mjs` (the registry and the running of an entry are cut out of the bundle and played; the wiring), `kybernos-session-msg/test-client.mjs` (the entry and the fallback),
  `kybernos-call/test-client.mjs` (the split button).
- No engine patch: a `conversation.session.header.actions` slot entry plus CSS keyed on `[data-slot]` hooks.

## The feedback box

« Send feedback » in the account menu opens a small form (`KbFeedbackForm` in `client.js`): a type (bug / idea / question), a message and a
« Add technical details » toggle, **off at every opening** (versions, system, page title, language, window size; no key, no path). It reads
`/kybernos-cloud/status` at every opening and offers what the person can do:

- **Signed in:** *Send to the Kybernos team* POSTs to `/kybernos/feedback/send`. The host turns the form into the report the server's relay takes
  (`relayReportOf` in `feedback-box.mjs`: a bug is a `bug`, an idea a `feature`, a question a `feature` titled « Question: … »; the title is the first
  line, the body the whole message, secrets masked) and posts it with the device token through the same sender as the interview's tool
  (`kbFeedbackExecute`: an identical report is one report, a failed one is kept in `<DSH home>/beta-reports/` and goes out again with the next one that
  passes). The technical sheet (system, DSH and Kybernos versions) and the page facts go **only** when the toggle is on. The note says « Sent to the
  Kybernos team » only when the relay took it; every failure says that nothing was sent, why, how long the relay asks to wait, and that the text is
  kept (`kbFbSendVerdict`). The answer of the route carries no token and no path.
- **Signed out:** no Send button, and a line says that nothing can be sent from here, what the two other buttons do, and that the *Help* entry of the
  same menu opens the Kybernos help site. (There is no team address in this repository: none is shown.)
- *Save on this computer* POSTs to `/kybernos/feedback`, which appends ONE JSON line (`{v, id, at, type, message, context?}`, secrets masked by the
  beta report's masking) to `<DSH home>/kybernos/feedback.jsonl` (0600, 4 MB at most) and says « Saved on this computer. Nothing was sent. ».
  *Copy saved feedback* GETs `/kybernos/feedback/export` and copies the file to the clipboard (the newest 1 MB; a text area to copy by hand when the
  clipboard is refused), saying that nothing was sent. Neither leaves the machine.

The form keeps a link to the older interview (the seeded skill `report-feedback` (called `signaler-retour` before: the copy we seeded is retired at boot, one the person edited stays), which can reach the Kybernos team through the tool
`kybernos_report_feedback`). No screenshot: a page cannot be captured without the screen-capture permission prompt. Code: `feedback-box.mjs`
(the file, and the form-to-report mapping), the three routes in `index.js`, `test-feedback-box.mjs`, `test-feedback-form.mjs`.

## Browser Use and Computer Use: on/off without uninstalling

The two switches are cards of Kybernos Suite (`packages/kybernos-hub/client.js`, `modulesOutils`); there is no Tools page. With the Vault on, Browser Use is switched by the Vault's own route
(its Chrome is the one the assistant drives); otherwise by `tools/apply`. A missing package is fetched by the card's Install button, at the engine's version. The allowed sites are on the Browser Use sheet.
Off writes `disabled: true` on the tool's row of `profiles/<profile>/cordis.patch.yml`: the loader's own entry option, so the
entry is stopped and not started while the package, the row and its config stay (zero engine patch). DSH reloads that file by itself a few seconds after the write
(the profile's `hmr` entry watches it, measured 2026-10-06 and again on 0.2.2-alpha.2), so **no restart**. On removes the line again. The state is
read the way the loader reads it: the last entry of the file that names the row and carries `disabled` wins, whether it is the row itself or a patch entry aimed at its
id (the « light mode » block of the real profile switches the Browser Use and Computer Use drivers that way; ZCode has `disabled: true` in its own row). A family is switched at
the row that publishes tools (the driver; its registry "publishes nothing by itself" and stays), a connection at its package row, ZCode at `mcp-client-zcode`. A
`disabled: !!js …` expression, or a tool whose row is not in the file, is named and refused: the switch is greyed with the reason, nothing is written. Before each write a
dated `cordis.patch.yml.bak-outils-onoff-<tool>-<stamp>` is kept (its own name, so « Remove (restore the backup) » never restores a switch), the rewrite is atomic and keeps the file's
mode, and off-then-on gives the original file back byte for byte (`test-tools-patch.mjs`, and a sandbox round trip). The Workers page reads a switched-off connection as « not turned on » (its « Turn on » asks `tools/apply` for `enable`).
Codex, Claude Code and ZCode are managed in Settings › AI Providers and Models. The same host route serves them there: the Workers page reads `tools/state` for their switch state and their add-time backup
and calls `tools/apply` for the dry run (`install` with `dry`), *Turn on*, the switch (`disable` / `enable`) and *Remove* (`revert`). Code: `tools-patch.mjs` (pure), `test-tools-patch.mjs`, `kbToolsState` / `kbToolsApply` in `index.js`.

## The CRM store: change journal and undo

`crm-store.mjs` keeps the CRM in `<dsh home>/kybernos/crm-data.json`. Every write made through its functions (`createContact` … `updateActivity`, the routes of
`handleCrmRequest`, the Kaby tools, the asset-event sync) also appends one entry to `crm-data.journal.jsonl` beside it: one JSON line with `id`, `at`, `author`,
`op`, `kind` + `entityId`, `before` / `after` (the entity as stored, or `null`), `index` (its place in the list), `effects` (the same for what the write touched on the
side, such as the contact an activity updates) and a short English `label`. It is exposed three ways: Kaby's tools (`crm_list_changes`, `crm_undo_change`), the routes `GET /kybernos/crm/journal` and `POST /kybernos/crm/journal/:id/undo`, and the **Changes** page of the CRM app (Undo, Restore, by author).

- **Author**: `kaby`, `person`, `sync` or `unknown`, passed as `{ author }` last argument. Nothing, or anything else, is `unknown`, never `person`. The Kaby tools say `kaby`, the `/kybernos/crm/*` routes in `index.js` say `person`, a sync run says `sync`.
- **What is written**: nothing for a write that changes nothing. A sync run writes ONE summary entry (counts, and the ids it created or updated, 200 at most per list), not one per event, and is not undoable (the next run would bring the events back).
- **Cap**: the newest 1000 entries (`CRM_JOURNAL_MAX_ENTRIES`), no age limit. The append that passes the cap rewrites the file in one rename. An entry is about 1 KB, and since the store caps every text field one stays under ~60 KB even for hostile text (about 13 KB measured with 100 000-character fields), so the file is about 1 MB in practice.
- **Crash safety**: the entry is appended after the new data is staged in its temp file and before the rename that publishes it, so a failed write leaves neither, and no change ever lands without its entry. A crash between the append and the rename can leave an entry whose change never landed: undo refuses it. A torn last line is skipped by readers and fenced off by the next append; a line that is not a valid entry is skipped and counted (`skipped`).
- **Read**: `listJournal(file, { limit (≤ 200), offset, kind, entityId, author })`, newest first, with `total`, `hasMore` and, on each entry, `undoneBy` (the undo entry in force, or `null`). `entityId` also finds an entity touched as a side effect. Never throws.
- **Undo**: `undoEntry(file, entryId, { author })` puts the entity back to its `before` (removes it if the entry created it, recreates it at its old place if the entry deleted it) and is itself journaled (`op: 'undo'`, `undoOf`), so it can be undone. It refuses, and changes nothing, with `changed_since` when the entity no longer equals the entry's `after`, never a silent overwrite. Other codes: `invalid_id`, `entry_not_found`, `not_undoable` (a sync entry), `already_undone`, `corrupt_entry`. A side effect on another entity is put back only if it still equals its own `after`; the others come back in `skipped`.
- **Privacy**: the journal holds the same personal data as the data file, and the last state of a deleted contact stays in it until the entry rolls off the cap.

- **Routes** (`handleCrmRequest`, mounted in `index.js` with the same origin and sign-in rules as the other CRM writes, author `person`): `GET /kybernos/crm/journal?limit&offset&kind&entityId&author` is `listJournal`; `POST /kybernos/crm/journal/:id/undo` is `undoEntry` and answers the new data. Statuses: `404 entry_not_found`, `400 invalid_id`, `409` for `changed_since`, `already_undone`, `not_undoable`, `corrupt_entry`. The CRM app's host bridge forwards `crm:journal` and `crm:undo`.
- **Changes page** (`apps/crm/index.html`): the entries newest first, filtered by author (All, Kaby, You, Sync), each with the fields that changed (`before` → `after`) and Undo; a change that was undone is struck through with Restore (undo of the undo); undo and restore entries are not rows of their own; a refused undo says why in a toast and changes nothing. Opened outside Kybernos the page says the history lives in the workspace.
- **The CRM ships with Kybernos** (`pinned-apps.mjs` `BUILTIN_APPS`): the app is `apps/crm/index.html` in this package, served by the plugin at `GET /kybernos/apps/crm` (same-origin rule as the other CRM routes, closed policy: no script and no network when opened as a document, it only runs inside the sidebar frame, whose host bridge forwards `crm:*` to the store). It is pinned in the sidebar by default (`source: "builtin"`, `pinnedBy: "system"`), **offered once**: the store keeps the ids it has offered (`seeded`), so an app the person unpinned stays unpinned and a built-in app added by a later version is offered on its own; an unreadable store is never overwritten. To get it back: pin `/kybernos/apps/crm` again (`pin_sidebar_app` with `source: "builtin"`, or « Add app » → External URL). The person works in the app and Kaby works through the `crm_*` tools on the same data, every change journaled and undoable (Changes page). **The layout is phone first**: a dashboard of tiles (Inbox, Contacts, Companies, Customers, Activities, Changes), rows instead of tables, search behind an icon, round actions, bottom-sheet dialogs; from 860 px wide the sidebar and the dashboard's charts come back; larger text switches the tiles to two columns and wraps rows, nothing overflows. Not built yet (they need records the store does not have): tickets, catalogue, projects, approvals, agenda.
- **The lists of the CRM** (Contacts, Companies, Deals, Activities) have the design of Products and Sales (`kybernos-db/screens/smart.js`), written again in `apps/crm/index.html` because its frame cannot load those scripts. `TABLES` says, for each list, its fields, what it warns about, its sorts and its totals; the search turns a sentence into conditions in the page itself, the panel reads its criteria from the records, a pin shows one of them on top of the list, the total follows the filter, `SUMS` are the summaries a person may add. `IDEAS` are what Kaby proposes on a record and on the home page: always from its figures, and either a form already filled here or a chat with the request ready (`crm:askKaby`), which the person sends. What each person pinned, chose or kept is held by the host (`crm:prefs`, `kb-crm-lists` in the browser). Its colours are those of Products: the greys of `screens.css`, and over them the theme of Kybernos, told by the host (`look` of the `kb-theme` message, `kbPinLook`) and worked out as `screens/comment.js` does; the letters come as bytes (`crm:font`). Test: `test-crm-alm.mjs`.
- **A CRM sheet is changed where it is read** (contact, company, deal; there is no Edit button nor edit form): hovering a field shows a pencil, a click turns it into an input, leaving it, Enter or a choice in a list saves **that field alone**, Escape puts the value back. A refused save keeps what was typed. `SHEETS` says each sheet's fields, `ui.edit` which one is open. The theme's « Blocs » fields (`look.fields`) draw the name inside the box. Tests: `test-crm-directory.mjs`.
- **Kaby's tools** (all journaled as `kaby`): `crm_list_contacts`, `crm_upsert_contact`, `crm_delete_contact`, `crm_list_companies`, `crm_upsert_company`, `crm_list_activities`, `crm_add_activity`, `crm_list_changes`, `crm_undo_change`. An upsert never merges silently: it answers `created`, `matchedBy` (`id` or `email` for a contact; `id`, `domain` or `name` for a company), `merged` (a contact found by e-mail) and `changed` (the fields), and the key that matched is not an edit (the stored spelling stays). A write that changed something answers its `changeId` so that `crm_undo_change` can take it back. `createContact` / `createCompany` on a known id still overwrite the record, and say `replaced: true`. Still open: the four stages are a closed set (`CRM_STAGES`).

Test: `node --test packages/kybernos-plugin/test-crm-journal.mjs` (the store, the tools and the routes on throw-away files only).

## Files, settings, env

Under `$DSH_HOME` (else `~/.dsh`): `kybers/<id>/{kyber.yml,.kyber-ui.json,.kyber-avatars/,memory/,sessions/}`, `kybers/.active/`,
`kybers/tts/{tts.json,cache/}`, `.kyber-pins.json`, `.kyber-shares.json`, `.kyber-workspaces.json`,
`kybernos/{i18n/jobs/<lang>.{plan,state}.json (the host-side translation run: what to translate, and where it is; deleted when the language is removed),tasks.json (0600), tasks.json.lock (a directory, held while a writer changes the file: the scheduler and the automation-creator skill both take it),settings.json,onboarding.json,gateway-sync-state.json,seeded-skills.json,quality/*.jsonl,i18n/<lang>.json}`,
`skills/automation-creator/SKILL.md`,
`kybernos-widget/{configs.json,conversations/,accounts/,bridge-state.json}` (accounts hold visitor emails), `beta-reports/`,
`profiles/<profile>/cordis.patch.yml` (+ `.bak-outils-*`, by `tools/apply`; `.bak-outils-onoff-<tool>-*` for its on/off switch) and `AGENTS.md`. Reads `kybernos-cloud.json` (token, API
base) and `.credentials.yaml` (browser-session secret). The quiz and cards score registry is `kybernos/progress.json`. Env: `DSH_HOME`, `HOME`, `DSH_WEB_PORT` (3080), `DSH_PROFILE`, `DSH_VERSION`,
`KYBERNOS_CLOUD_STATE`, `AA_API_KEY`, `KB_RETRY_PLAFOND`, `KYBERNOS_AUTOMATION_MAX_PARALLEL`, `KYBERNOS_AUTOMATION_LOAD_GUARD`, `KYBERNOS_AUTOMATION_LOAD_FORCE`.

**At boot, unasked** (each step guarded, none blocks the start): registers `kybernos-standard` as a plain copy of the Standard preset
(« Standard mode (older chats) »: DSH compacts natively now, and stored sessions still carry that id, which the registry rejects when
it is missing) and puts the default of new chats back on Standard when it still pointed at it; turns on the
`subagent_claude_code` row of every preset definition (in memory); lowers any retry policy above 10 attempts (`settings.update`,
only on a violation); appends a marked "initiative" section (English, v3) to `~/.dsh/AGENTS.md` once (the French v1 and v2 it laid in earlier versions are replaced by it unless the person edited them; their text is data in `agents-proposition-legacy.json`); writes the `report-feedback`
skill into `~/.dsh/skills` if its source exists (it does not in this repo); seeds the skills it ships (`skills/<name>/SKILL.md`, today
`automation-creator`) into `<dsh home>/skills` with `seed-skills.mjs`: absent is written, the shipped text is refreshed only while the file is
still byte for byte what we wrote (sha-256 in `kybernos/seeded-skills.json`), and a skill the user wrote or edited under the same name, or
switched off with a `SKILL.md.disabled`, is never touched.

## DSH seams, network

- Client `inject`: `timer slots remote remote.pluginInventory remote.pluginManager sessions workspaces uiWorkspace`. Calls seen:
  `remote.agentTeams.view`, `remote.workspaceFiles`, `remote.pluginInventory`; none to `pluginManager`. Provides a `settingsScope`
  shim when DSH has none (so `dsh-relay` cannot block a cold load); probes `window.__DSH_BOOT__` for the Composio entry. Host:
  `fs settings agentPresets sandboxPolicy sessionController credentials llm webServer sessionProjections web agents agentTeams
  goals sessionPersistence sessionProjectionCache workspaceRegistry shell` and the global `harness`.
- Calls DSH's own `/api/*` on `127.0.0.1:$DSH_WEB_PORT` with a signed `dsh-auth-*` cookie built from the
  `client-connection/browser-session` secret (widget bridge, gateway).
- Outbound: `models.dev` (prices); `artificialanalysis.ai` (only with `AA_API_KEY`); the configured LLM providers (voice,
  starters, portraits, translation); the LiveKit server of `livekit.env`; the feedback relay (`<api>/v1/feedback`, default
  the built-in Kybernos server's address, `BUILTIN_API` in `kybernos-cloud/server-profile.mjs`); the gateway watcher (`/gateway/poll`, widget replies, remote control) **only when both `pairingToken` and `gatewayBase` are set** in `kybernos/settings.json` (no default host: that gateway belongs to the old stack);
  `edge-tts` sends text to Microsoft. In the browser `kb-places.js` uses photon.komoot.io, nominatim.openstreetmap.org, CARTO tiles
  and a jsdelivr fallback. Helpers: `tools/visages-equipe.py`.

## First-run onboarding

One conversation with Kaby (plain DOM, `KB-OB-*` blocks of `client.js`, root `.kb-ob`), opened on a fresh install and again from
« Replay » at the top of Kybernos Settings (`kybernos-sessions` fires the window event `kybernos:onboarding`). Kaby writes
plain prose, the choices sit under the question and fold into a reply the person can tap to change; what came after it is
asked again. Light or dark follows the page behind it; one accent per field (generated from the pack).

- **Opening picture:** at most 1.2 s, a tap skips it; only for a new person without a model, in a browser (never on a replay,
  never in the phone app, which has its own; nothing loops with reduced motion).
- **Sign in** (only when no model works yet): « Hi, I'm Kaby. » with Google, Apple and e-mail, all three always drawn; one the
  server does not offer (`/kybernos-cloud/sign-in-options`) says so and starts nothing. Each opens the browser pairing
  (`/kybernos-cloud/start` + `poll`), with the code to type there. « Other ways to start »: the free models (Kybernos Cloud's,
  after « I understand »), an own key (checked with `POST /kybernos-models/key/check`,
  saved by `window.__KB_MODELS__.saveKey`, the whole catalogue behind « Other providers »), a model on this computer
  (`window.__KB_LOCAL__` and the host's installer job), the account, or « Skip for now ».
- **Two questions:** the field (the ten domain packs, or the person's own words) and one goal (or their own). With their own
  words and a model that works, the host asks it for a pack, goals and a first task (`POST /kybernos/onboarding/suggest`, one
  bounded call, 8 s, every id checked: `onboarding-assist.mjs`); the field found is only **offered**. Without a model the
  packs' keywords may offer one. A model that is too slow or unreadable leaves the general kit and the person's words: no answer
  is ever made up.
- **Confidential fields** (`KB_OB_SENSITIVE`: law, health) on free models are warned right after the field, before any goal or task.
- **The welcome, the dots, the foot, « Who is it for? »** (owner, 2026-12-03): a new person without a model first meets four
  promises (does things, works while you're away, runs where you want, leaves you in charge) and « Start »; it no longer leaves by
  itself. Where the rail of steps is not drawn (under 1100 px, the phone) the header shows the steps as dots. « Skip » moved from
  the header to the foot as « Not now », beside « Back » once there is a question to go back to. The goal question starts with an
  optional « For me / For my team » (`audience`, saved with the run and told in the field's memory; a team gets one line on how
  colleagues are invited, nothing more).
- **Your tools** (owner, 2026-12-03): after the goal, a step of its own when it has something to offer. With the account's
  connected apps (`kybernos-cloud`'s `/kybernos-cloud/connections` and `…/apps`; nothing is asked when the server does not offer them),
  Gmail, Outlook, Google Calendar and Calendly, those the catalogue lists and that need no key typed here, each with « Connect »: the
  server starts it, the page it names opens in a new tab and the card asks `…/connections/item` every 5 s for 5 minutes. A plan
  without connected apps is told so, with no button. « Add its key » opens the key page for another provider; a key saved from
  here comes back to the step and never changes the default model. « Turn on notifications » asks the browser at the tap only
  (shown while its answer is still `default`). « Continue » goes on; the reply pill names what was connected. No newsletter
  opt-in: the server has no place to record it.
- **After the first answer: the skill, then the automation** (owner, 2026-12-03): the field's skills are added in silence and
  show when they serve: a line « I used the skill … » above the cards of the first-run chat, read from its `skill` tool calls
  (`kbObSkillsUsed`: three at most, failed calls left out), with « See my skills ». No automation is made at the start: the kit's
  first one is offered as the first card (« Shall I do it again on my own? », its name and schedule) and is created, turned on,
  only by « Yes, turn it on »; « No thanks » makes nothing. Then « Tell Kaby about you » and the plans, as before.
- **Kaby looks you up** (owner, 2026-12-03): with a model and a work address (the account's, or the one typed at the sign-in),
  the field question first asks `POST /kybernos/onboarding/lookup` (`onboarding-lookup.mjs`): the domain's home page read by the
  module's own bounded reader (https, one redirect inside the domain, 5 s, 400 KB; never `ctx.web.fetch`) and two searches through
  the person's search engines, then one model call whose answer is checked against the packs. The screen shows name, role,
  company and field with their sources; « Confirm » keeps it as « about you » and picks the field, « Correct it » puts it in the
  description box, « That's not me » keeps nothing. A personal mailbox (`FREE_MAIL`) is not looked up: Kaby asks instead.
- **« Write my answer »** with a model is a description of a few sentences (`about`, 600 characters): `suggest` also answers a
  one-line summary and a short field name, shown for the person to confirm (« Yes, that's it » / « Not quite »). Without a model
  it stays the few words the packs' keywords may match.
- **The first request** (owner, 2026-12-03): no kit on screen. After the goal Kaby asks « What should I do for you first? » with a
  free field and up to three ideas (`kbObTaskIdeas`: the person's own words, then the starters of their goals, then of the field's
  other goals); an idea only fills the field. **Nothing is installed before the send** (or « Continue »). At the send the field's
  skills and its agent team are added without a word (`kbObQuietTodo`: a skill through `/kybernos-skills/install` or
  `/kybernos/domain/skill`, a team through `kybers/create`); **no automation is made at the start**, Kaby offers it in the chat,
  switched off until the person says yes. What fails to install does not stop the run (it can be added from the Skills page), and
  what is already there is never installed twice. The request goes to a new chat (`window.__KB_SEND__`). Without a model the turn
  says the chat cannot answer yet and offers the sign-in, another way, or « Continue ». The kit card with its switches is now only
  the kit opened on its own (`kitOnly`, « Add to my Kybernos »).
- **Skip** (after the sign-in turn) ends the welcome and opens a new chat; nothing is installed. **The app does not change while the welcome runs:** a field's colour and shapes are applied only when it ends (Skip applies nothing), a field never renames the menu, and the person's light or dark and font stay theirs.
- **Replay** is also a row under Settings › About (« Replay welcome »), found by a search for « replay »: About is the one page every display shows.
- **After the first answer** (slot `conversation.input.dock`, `kybernos-first-answer`): « Tell Kaby about you » (all optional),
  then, with an account and outside the phone app, one card about the plans. Each is shown once (`kybernos.ob.after` in the
  page's storage, tied to that chat).
- **A new person's starting model:** one low-cost general model of what was connected (`starter: true`, honoured only while the
  first run has never been finished); nobody else's choice moves. After any connection the host makes a model of that provider
  the default only when the current one cannot answer (`POST /kybernos/model/auto`, `default-model.mjs`).
- **The profession in memory:** with a Kybernos account, one pinned `fact` memory (`/kybernos-cloud/memory/add`, its id kept as
  `memoryId` so a replay updates it).
- **The way to a model on its own** (the chat's cards, `kbObStandaloneOpen`) and **the kit on its own** (`openKit()`,
  `action: 'kit'`) use the same views, without the conversation's first run, and write no onboarding answer for the former.
- **Phone app** (`html.kb-app`): the same conversation, no opening picture, the language picked on the app's first screen
  (`window.__KB_FIRST_LANG__`), no keyboard raised by itself, and the phone's Back leaves the first step to the app
  (`.kb-ob` carries `data-kb-ob-back` once there is somewhere to step back to). **Escape** only closes what was opened or steps
  back: a first run is never abandoned by a stray key.
- **Texts:** shipped here for English (default), French, Spanish and Arabic (right to left, logical properties only), in
  `KB_OB_T`, not from the translation runtime (that one needs a model). The language menu is in the header.
- **State:** `$DSH_HOME/kybernos/onboarding.json`, rules in `onboarding-state.mjs`. The version stays at 1 on purpose: raising
  it would reopen the first run for everyone. `completedOnce` stays true after a replay (who is « new »).
- **Tests:** `scripts/test-onboarding.mjs` (core), `scripts/test-onboarding-flow.mjs` (the conversation in jsdom),
  `test-onboarding-assist.mjs`, and on a sandbox `scripts/check-onboarding-live.mjs` (`docs/dev/live-testing.md`).
- **Not done:** « a model already works » only knows the connected account and a pulled Ollama model (a key already in the
  profile is not detected); the field descriptions of skills and the goal names are in English and French only.

### « This chat can't answer yet » (`KbNeedModel`)

When the latest turn of a chat failed with `MISSING_CREDENTIAL` (the model's key is not set), a card sits right above the box
(slot `conversation.input.dock`, `order: 20`). The engine's own sentence stays in the failed turn; the card says it in a person's words
(the four shipped languages, the app's language first), and offers the shortest way out:

- **the missing key itself**: one field, labelled with the route; the reference (`*_API_KEY`) and the route are read from the
  engine's sentence (`kbObNeedModel`, tested). Saved by `window.__KB_MODELS__.saveCredential(ref, key)`; then « Put my message back
  in the box » (`kbPrefillDraft`: the person presses Enter, nothing is sent for them);
- **the ways of the first run** (a Kybernos account, a model on this computer): the first run's ways to a model on their own
  (`kbObStandaloneOpen`: no conversation, no onboarding file written). The model of that provider is then chosen for the chat itself
  (see « The model is chosen for them »), and the card says so; with an older host it says to pick the new model in the selector.

It reads the chat through `useChat((c) => c.nodes.valuesCache)` and `c.navigation.current` (shapes measured on the real GUI), and is gone as
soon as the person sends again; it comes back if that new turn fails the same way.

**Before any failure — no model at all.** The same dock holds a second, shorter card (`data-kb="no-model"`) when the engine's shared model
catalog (`ctx.get('modelDirectories').catalog.store`, the one the picker draws from) is loaded and holds no model (`kbObNoModel`): the picker
then says « No models available. » with nothing to do about it, and that sentence is the engine's, with no seam for an action. The card says what
is wrong and offers two actions: *Sign in to Kybernos* (the window event `kybernos-cloud:open`, as the Models page does) and *Add a model*
(Settings › AI Providers and Models, `kbOpenSettingsPage`). A person who is already signed in gets only *Add a model*. It shows on the new-chat page
and in a chat, never beside the key card above (that one wins when a turn failed), is dismissed for the rest of the page, and is simply absent when
an engine does not expose the catalog. The engine's red « This turn failed » row, with its raw sentence, is the engine's and stays in the
transcript: the card under it is the plain-language version.

A second card, in the same dock (`kybernos-model-down`, `data-kb="model-down"`), covers a model that could not answer *right now*: the engine's codes `SERVER` (a 502
of the Kybernos server) and `RATE_LIMIT` (a 429) print the server's raw body (`502: {"message":…}`) in the red row, which stays. The card says « The model isn't answering
right now » (or « The model is busy »), tells the person to try again or pick another model in the selector, and puts their message back in the box (never sends it).
It follows the latest turn only and can be closed. Read by `kbObModelDown`, tested in `scripts/test-onboarding.mjs` and, against the replica's failing stand-in model,
by `scripts/check-model-failures-live.mjs` (soft-takeoff W2-08).

## Tests

```bash
node scripts/test-onboarding.mjs                       # KB-OB-CORE block: texts in 4 languages, language choice, steps, theme probe, K artwork
node packages/kybernos-plugin/test-onboarding-state.mjs  # the state file: version, answers, replay, older files
node packages/kybernos-plugin/test-crm-journal.mjs        # the CRM change journal and undo: every write journaled and undone byte for byte, refusals, the cap, a torn or forged journal, a failed write
node packages/kybernos-plugin/test-team-automations-client.mjs  # 234: the Team segment of Automations: rules, both languages, the lock of every word, the four sheets, every refusal (jsdom optional: KYBERNOS_JSDOM)
source scripts/sandbox/env.sh && node scripts/check-automations-team-live.mjs   # the Team segment on the sandbox, relay and host faked (refuses :3080)
node packages/kybernos-plugin/test-feedback-box.mjs    # 38: the feedback box: the file, masking, the technical context off by default, the routes and their strict write guard, and Send to the relay (fake relay)
node packages/kybernos-plugin/test-feedback-form.mjs   # 32: what the form tells a person who sends, fails or is signed out; Save and Copy say nothing was sent
node packages/kybernos-plugin/test-referral-card.mjs   # 32: the referral card says the server's offer, or nothing about money; its page link goes through the footer's console link
node packages/kybernos-plugin/test-touch-targets.mjs   # 5: the Settings close cross (40 px) and the main buttons of a page on a phone (44 px)
node packages/kybernos-plugin/test-default-model.mjs   # which model is chosen after a connection, who is switched, who is left alone
node packages/kybernos-models/test-key-check.mjs       # the key check: where a key may go, the one-word answer, the route's guards
node packages/kybernos-modeles-locaux/test-seam.mjs    # the recommendation and the route profile the wizard shares with the panel
source scripts/sandbox/env.sh && node scripts/check-onboarding-live.mjs   # the first run on the sandbox, every path, light/dark, three widths, Arabic (refuses :3080)
node packages/kybernos-plugin/test-i18n-files.mjs      # 22: the page texts: same keys in fr.json and en.json, placeholders, every kbt key has a text, the route and the texts put in the page, the loader's order and failures, kbt's fallbacks
node packages/kybernos-plugin/test-i18n-store.mjs      # 60 checks: disk translation store and its route, temp dir
node packages/kybernos-plugin/test-i18n-translate.mjs  # 57: translate batches against a fake llm.stream, the checks, the correction hints, a stopped run ends the call
node packages/kybernos-plugin/test-i18n-quality.mjs    # 44: what a translated text must still be (variables, tags, addresses, numbers, script, length, model chatter)
node packages/kybernos-plugin/test-i18n-job.mjs        # 80: the host-side translation run: retries, breaker, pause, kill and restart, one at a time, one answer per text, stale sources, damaged files, the route
node packages/kybernos-plugin/test-i18n-packs.mjs       # 48: signed ready-made language packs: the index, a pack against it, what installing does, the route
node scripts/test-language-packs.mjs                   # 13: export → index → sign → verify → a second machine installs, end to end
node packages/kybernos-plugin/test-notify.mjs          # 19: the notification store and toast behind the footer bell
source scripts/sandbox/env.sh && node scripts/check-language-job-live.mjs   # a host-run translation that fails for want of a key: the language, the toast, the note, once (refuses :3080)
node packages/kybernos-plugin/test-lang-runtime.mjs    # 89: the <kb-lang-runtime> block with fake locale and storage
node packages/kybernos-plugin/test-kbe-dictionary.mjs   # every kbe('English') phrase has exactly one French twin in KB_FR_EN
node packages/kybernos-plugin/test-format.mjs           # amounts, token counts and numbers in the interface language; the currency once
node packages/kybernos-plugin/test-html-lang.mjs        # <html lang> stays a tag; the RTL text-block rule
node packages/kybernos-plugin/test-page-names.mjs       # one name for the models page in the wizard; the Creations quick actions
node scripts/test-pins-host.mjs                        # KB-PINS-CORE block of index.js
node scripts/test-scheduled-tasks-host.mjs             # KB-TASKS-CORE block: cron, validation, store, trigger
node packages/kybernos-plugin/test-automation-creator.mjs  # 64: the shipped skill's script, run with sh on a temp DSH_HOME (lock, stale lock, ten writers at once)
node packages/kybernos-plugin/test-automation-occurrences.mjs  # the future runs: the same instants as the scheduler's matcher, bounds, what cannot fire
node packages/kybernos-plugin/test-automation-board.mjs  # the KB-AUTOBOARD block: columns, week and month grids, what the page refuses to claim, texts in both languages
node packages/kybernos-plugin/test-automation-runs.mjs   # the run summary: clock, outcome, models, tool calls, approvals, scrubbing, the guards and bounds of tasks/runs
node packages/kybernos-plugin/test-automation-runs-client.mjs  # the KB-AUTORUNS block: history lines → runs, figures, bars, graph; the pane stays read-only
node packages/kybernos-plugin/test-automation-flow.mjs  # the KB-AUTOFLOW block: layout, wires (none through a card, 9 styles), drag offsets, scale
node packages/kybernos-plugin/test-automation-load.mjs  # the level, the room, the maximum by machine size, which due runs start, the runs going, the off switch, the wiring in index.js and client.js
node packages/kybernos-plugin/test-automation-settings.mjs  # the three switches and the choice, the guard of the route, the held tick
node packages/kybernos-plugin/test-automation-skills.mjs  # the stable-run rule, the skill parts, the route and the tick suggesting a skill by itself (real apply() on a throw-away DSH home, a stand-in for the Skills seam)
node packages/kybernos-plugin/test-learned-dot.mjs         # the dot on the Skills row of the menu
node packages/kybernos-plugin/test-automation-workspace.mjs  # where a run lands: the rule, the real host with a fake registry (chosen, none, deleted, no create), the route, the form and the detail line
node packages/kybernos-plugin/test-automation-templates.mjs  # Discover: the thirteen templates in both languages, what they never promise, the filter, the chat text
node scripts/test-core-automation.mjs  # the core automation « Tidy memory & lessons »: made once, paused/edited/deleted by the person, never made again
node packages/kybernos-plugin/test-newchat.mjs         # the shelf, the examples, the dialog, the cards, the Cloud Computer state, the hidden native entry, the starters pinned
node packages/kybernos-plugin/test-templates-shelf.mjs # the shelf's host half: validation of the catalogue, the disk copy, the picture names and limits, the load cycle (run with KYBERNOS_NO_TEMPLATES_LOAD=1)
node packages/kybernos-plugin/test-share-roles.mjs     # « Share this project »: the role selectors say Member / Administrator, the administrator role is confirmed in the dialog, the project's local Team access is left alone (the dialog rendered on a small React)
node packages/kybernos-plugin/test-hook-order.mjs      # no hook after an early return in any bundle client (a scanner), and the new-chat dock + starters rendered blank → first message → new chat on a fake React that enforces the hook order
node scripts/test-tasks-route.mjs                      # the tasks route, the tick, webhooks, and tasks/occurrences (guards, bounds, corrupt store)
node scripts/check-automations-board-live.mjs [--stub-model]  # live GUI, on a sandbox only: the four views, Run now, banner, French, 375 px; with a stub model: running, waiting, Approve / Refuse
node scripts/check-automations-discover-live.mjs [--shots <dir>]  # live GUI, on a sandbox only (restart it first: host routes): Discover with its logos and the chat it opens (language line first), Cards, the Flow panel, the Journal lessons and the skill file, the workspace of the runs (a real Run now), the settings, 390 px
node packages/kybernos-plugin/test-seed-skills.mjs     # 27: skill seeding (a user's own skill is never overwritten)
node scripts/test-shipped-skills-wiring.mjs            # the real index.js seeds under DSH_HOME, not under the other HOME
node scripts/test-automation-creator-parity.mjs        # the skill validates crons and zones exactly like the scheduler
node scripts/test-seed-skills-drift.mjs                # seed-skills.mjs here = the one of kybernos-theme
node scripts/boot-check.mjs                            # live GUI only: detects "Failed to load plugins"
```

What a user sees needs the real GUI (`docs/dev/live-testing.md`). **Untested in this repo**: run / call / insight / quality
derivation, widget bridge, gateway watcher, voice and TTS, tools catalog, preset and retry modules (`index.js` cites
`scripts/test-kybernos-host.mjs`, which does not exist).

## Known limits

- **Automation approvals.** An automation set to `ask` (the default; anything but an explicit `auto`) starts its session on the first configured
  permission preset that asks for approval (`workspace-write` in the stock table), set before the prompt is sent; if the host cannot do that
  the run is not started and the reason is on the run. `auto` leaves the profile default, so it never widens permissions. DSH itself gates only
  the sandbox: it does not ask before an MCP tool acts (measured: a Stripe write ran under `ask` with no request). So the plugin adds a
  `tools/pre-execute` listener for the sessions it started for an `ask` automation and for their sub-agents (a child session records its
  parent in `header.parentSession`); a session a person opened is never touched. The listener turns an MCP call into an approval request
  unless the call is provably a read (`kbMcpGate`, in the tested core block): the engine gives no read-only hint for MCP tools, so it works on
  names. A name with a write word (send, create, delete, update, pay, click...) is gated, one with only read words (get, list, search, find...) goes
  through, and a name it does not understand is gated. Composio is judged on the actions inside `COMPOSIO_MULTI_EXECUTE_TOOL`
  (`GMAIL_SEND_EMAIL` asks, `GMAIL_LIST_LABELS` does not); its remote bash and workbench, which run code with the connected accounts, always ask.
  The request names the action and never carries the arguments (they can hold personal data). The run then **waits** in its session until
  someone answers (the DSH sidebar shows "Waiting for approval"; Reject makes the agent see "the user rejected tool"); nothing times it out.
  Not covered: built-in tools (the sandbox owns them), and any tool whose name hides what it does.
- **Public surface.** DSH before 0.2.3 serves plugin routes before its own auth (comment in `index.js`). `widget.js`, `widget/api/config`
  (GET), `message`, `account` and `history-delete` are public with CORS `*`; with a widget enabled, visitor text becomes a
  `session/prompt` in a live DSH session (5 s bridge tick). The webhook secret travels in the query string. (The `ws-console-key` route, which handed
  `wsAdminKey` to the page for an iframe, is gone with the account frame: `docs/dev/frame-removal.md`; the field is no longer read by anything.)
- Legacy engine patches `workspace-pins` and `goal-affichage` (`scripts/patches.json`) are still applied below DSH 0.2.0-rc.2;
  on 0.2.0-rc.2 the plugin does the job (the Goal-card part was not measured live).
- Dead or stale: `shared-ui.css` (86 KB, read by nothing: `scripts/build-shared-ui.mjs`, which is meant to inline it into `SHARED_UI_CSS` in
  `client.js`, is missing; kept because dropping the design-system input is the owner's call, not provable by grep);
  `docs/handoff/*` cited in
  comments is absent. `client.js` is 2.4 MB (repo guard: no personal-path scan above 2 MB, fails at 4 MB). The scheduler runs only
  while DSH runs; catch-up after downtime is not verified.

## The model seat on the signed-out phone, and the account-menu entries (step 6 part 3, 2026-11-23)

- **Account-menu entries.** `KB_SECONDARY_ENTRIES` now knows `signup` and `plans` (the signed-out account menu's « Create an account » and « See plans » rows, by hook `menu-signup` / `menu-plans`): seventeen entries, was fifteen. A preset or a person can hide them; the sign-in row (`menu-connect`) is never hidable. A third hook on `spaces` hides the separator the teams block leaves (`menu-teams-sep`).
- **Picker line.** When the model seat's band says « sign in » (no Kybernos model in the catalogue, nobody connected) **and** the user agent is the Kybernos app's and lists `signin` in `KybernosCaps/…` (`kbSelShellSignin`, pure), the band is one line « Sign in for more models » / « Connecte-toi pour plus de modèles » with a *Sign in* button that asks the shell for `kybernos://signin` (`data-door="shell"`). Without `signin` the band is the web's own (« Kybernos Cloud models, with your membership », the button opens the Models page). Contract: docs/dev/kaby-mode-shell-contract.md §1c. Tests: `test-model-seat.mjs`, `test-menu-prefs.mjs`.
