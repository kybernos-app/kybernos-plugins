# kybernos-db

The engine for user- and agent-defined databases: objects (Tasks, Orders, Contacts…), typed fields, relations and views. It replaced the three fixed
engines (Contacts, Catalog, Pipeline), which no longer exist; "task management" is one more object, not a plugin. A sector template ships its trade as a ready database
(« Templates », below).

This folder holds **`core/`, the rules (no disk, no network, no clock), `store/`, the SQLite file with its journal, its saved views and its
attachments, `agent/` with `index.js`, the DSH bundle that gives the agents sixteen tools, a block of their system prompt and the `db-builder` skill, the
page: `api.mjs` + `routes.mjs` (the host's door for it) and `client.js` (the « Apps » page), with the relations between tables and the files of a row shown on it, and the
templates (`template.mjs`, `instantiate.mjs`), and `remote/`, what moves an app between a computer and a team space and keeps it there (« Moving an app » and « Publish », below).**

```bash
node packages/kybernos-db/test-agent.mjs && node packages/kybernos-db/test-sign.mjs && node packages/kybernos-db/test-history.mjs && node packages/kybernos-db/test-products.mjs && node packages/kybernos-db/test-live.mjs && node packages/kybernos-db/test-host.mjs && node packages/kybernos-db/test-routes.mjs && node packages/kybernos-db/test-client.mjs && node packages/kybernos-db/test-remote.mjs && node packages/kybernos-db/test-publish.mjs
```

The agent tests were checked by 35 mutations (a secret field shown, a mask that leaks, a protected value that can be searched, a lowering allowed, a view that
loses its owner, an approval that is never registered, a database left open when the bundle goes…): every one makes a check fail.

## The page

The Apps row of the menu (row `tables`, `client.js`). The page opens on a **gallery**: one card per app (its tables with their row counts, a monogram on a hue only that app has);
the ⋯ of a card opens it, asks Kaby about it or puts it away. An app opens on **one tab per table**, with **Relations** after them when it has more than one (the map of the links, and the same as a list).
For the table on screen, a bar with its **views** (table, board, cards, calendar, map) and the menus **Fields** (which to show), **Filter** (a tree of conditions, « and » / « or », groups),
**Sort** (up to three) and **Modify view**. **Nothing is edited by hand in Kybernos**: a row opens in a read-only drawer, and every change of data is Kaby's (**Ask Kaby** opens a new chat that already knows
the app, the table, the view or the row). What the page does save is how a table is *shown* (450 ms after the last change, to `POST /kybernos-db/view`); a table always keeps at least one view.
A secret field is never in the page text.

**Archive and delete.** The ⋯ of an app (or of a table, under the app's menu) archives: it leaves the apps and Kaby stops seeing it, nothing is deleted, and it can be restored. Only an
archived app or table can be deleted for good, from the « Archived » fold: the dialog says what disappears (tables, rows, links, files, views and, for a table, which links to other tables are cut,
from `GET /kybernos-db/impact`) and waits for the exact name to be typed. `POST /kybernos-db/app { db, object?, op: archive | restore | delete, confirm? }` is the door; an app that is
published refuses both (`published`).

**Templates.** When the core publishes `window.__KB_TEMPLATES__` (`list()`, `add(id, { sample, kit })`) the new-app screen offers the trade templates; without it that section is not drawn.

- **Cards with a cover, board totals.** A cards view with `cover: true` puts the first picture of a row (the first attachment field that holds an image) on top of its card, a gallery
  of properties or products; without it the picture is the card's small avatar, and a row with none keeps its initial. Each column of a board adds up the first money field that is shown and
  not protected (a column of unpriced rows says nothing). The person does not toggle the cover yet: a template or Kaby (`view_save`, `cover`) sets it.
- **Map.** A map view (`kind: 'map'`, `lat`, `lng`: two number fields, latitude and longitude in degrees) puts each row on a real map: MapLibre GL, vendored under `vendor/` and served
  at `/kybernos-db/vendor/maplibre-gl.js|css` (loaded only when a Map view opens), OpenFreeMap tiles restyled to the page's colours (`plugin.json` declares `net:tiles.openfreemap.org`; tiles are
  fetched without credentials or referrer). A pin is the price (the first money field) or the title; pins close together fold into a count by zoom; a pin opens its row in the drawer and the open row's pin
  lights up. When the library or the tiles cannot load, the view falls back to a drawn schematic map with the same pins. A row without a valid latitude and longitude is left off the map and counted
  in the caption. `view_save` takes `kind: 'map'` with `lat` and `lng` (guessed from the field names when left out).
- **Kaby changes a view.** The page asks `/kybernos-db/state` every 3 s (not while the tab is hidden); a view whose stamp (`rev`, `by`) moved by the agent while the person
  has no edit waiting is announced with a toast and an Undo, which puts the view back as it was (the host then records the person's hand).
- **« Modify view » and « Ask Kaby… »** hand a sentence to the chat through `window.__KB_ASK__` (the core's `kbStartChatText`: the draft is written, the person sends it);
  without the seam the sentence is offered to copy. Kaby's tool for it is `view_save`: a view is what you see, never the data or the structure.
- **The host's door.** `GET state` (each db also says the template it came from, `template`, so that a shipped dashboard can name its data by that id), `GET records`, `POST write` (create, update, delete, restore) and `POST view` (save, remove), all behind DSH's signed session cookie
  and the host fence (`session-guard.mjs`, a copy of the shared shape), a 64 KB body cap, and the core served at `/kybernos-db/core/<file>.mjs` so the page applies
  the very rules the host does (the shared vector cases keep the two in step).
- **Links between tables (lot 5).** A link field points at rows of another table, one or many. In the read-only drawer its rows are chips (each opens its row, **Back** returns to where the
  click was); a chip in a table or a board card opens the row too. The links are kept on one side only: the other table shows them under **Linked from**, computed by the host
  (`GET /kybernos-db/links?db=&object=&id=`), under the name the link was given (`inverse`, e.g. an order's Customer field seen from the customer as « Purchases ») or else the name of the
  table it comes from. A write refuses a link to a row that does not exist or is deleted (`link`); a row deleted afterwards leaves a dashed « Removed link » chip, and restoring it makes the link
  live again. The **Relations** tab of an app draws the map of the links (a box per table, a line per link; a box opens its table) and lists them.
- **Files (lot 6).** A field of files holds `[{ name, size, type, hash }]`; the bytes are kept next to the db (`dbs/<id>/blobs/<sha256>`), once per content. In the read-only drawer each file
  is a picture (an image) or an icon, a link that opens it (a picture in a new tab, anything else as a download under its own name) and its size. In the table the cell shows a thumbnail per image
  and a chip per other file (three at most, then a count). The page no longer adds or takes files off: Kaby does. A file over the cap (25 MB, or the field's `maxBytes`) is refused by the host
  (`POST /kybernos-db/upload?db=&object=&field=&name=&type=` takes the raw bytes as `application/octet-stream`, 413 over the cap by the announced length and by the bytes actually
  streamed). `GET /kybernos-db/file?db=&object=&id=&field=&hash=` serves a file **only to the row that holds it in that
  field** (a hash alone opens nothing), behind the same session and fence, through `serve-user-file.mjs` (DL-04: a person's file is never shown as a document in DSH's origin): its
  type comes from its first bytes, never from what the upload said, a PNG, JPEG, GIF or WebP is shown in place and everything else (a PDF, an SVG, a page) is a download, always with `nosniff`
  and a closed content-security-policy (`scripts/test-serve-user-file.mjs` keeps the copy identical to the other bundles').
  **Garbage collection:** the first time a db is opened in a process, a file that no row holds (deleted rows count as holding) and that is older than 7 days (`GC_GRACE_MS`) is
  deleted; storing the same bytes again renews the file's age, so a file uploaded before its row is written, or taken off with an Undo pending, is never caught. For the agent a
  protected field of files is protected like any other: its value is masked, its names are not searchable, a write to it asks the person; a secret one is not even a key.
- **The toolbar.** The page's controls ride in the product's toolbar as its `trailing` slot (the toolbar's own `views` prop already means the view modes of the old pages);
  without a toolbar handed over, the same controls sit in a bar of their own.

**Publish.** When the host offers a hosting (below), an app's header and the ⋯ of its card get **Publish…**: a card says what goes (tables, rows, files, size), lists the `personal` fields that travel, refuses an app with a
`sensitive` or `secret` field by naming them, and asks **where it runs**: the person picks one of their own cloud computers (name, region, running or sleeping, « always on » only when the hosting says so), and a small
**Get another cloud computer** button opens their Kybernos server to order one (an `https` address the hosting gave; no address, no button). With no computer the card shows only that button. Publish never creates a computer.
A published app shows a pill with the computer it lives on, a note under its tabs (that computer, how fresh the copy kept here is, and why the structure is locked), **Open web app** (a new tab, signed in by a one-time link
the host makes) and **Unpublish…**; if its computer was deleted the pill and the note say so and the only way out is to keep the local copy; Archive is shown locked with the reason. While an app is published the filters, sorts and field choices of a view still work **for the visit only**: they are never saved, because the saved views are the web app's. With no hosting the page shows none of this.

Tests: `test-routes.mjs` (every route behind the session), `test-client.mjs` (the pure parts, the registration, each piece rendered to a plain tree) and, against the
sandbox, `source scripts/sandbox/env.sh && scripts/sandbox/start.sh && node scripts/check-apps-live.mjs [--shots <dir>]` (the real page over two real dbs: the gallery, an app and its
tabs, Relations, the archive / restore / delete round trip read back from the host, a narrow width, the console) and `scripts/check-db-templates-live.mjs` (the three template dbs opened
from their cards). `scripts/lib-tables-seed.mjs` builds the dbs they open (Home and Shop).

## Templates

A trade's template (the themes under `packages/kybernos-plugin/themes`) can ship a ready database, so a person starts with a shop, an agency desk or a recruitment board
instead of an empty page. The bundle owns the point `kybernos/db#template` (`template.mjs`): `db/<id>.json` holds the objects, fields, links and saved views with every label
as an `{ en, fr }` pair; `demo/db-sample.json` holds the sample rows, which link to one another by `ref` and name their pictures (`{ "photo": "<theme folder>/<name>" }`, a file of
the theme's `demo/photos`). The point is inert data: the rows live apart, so an agent that reads a contribution never reads a person.

`instantiate.mjs` makes the database through the same store calls the tools use: the structure first, then the views, then the rows (a link to a row not made yet is set once both
exist), then the pictures as blobs. The person's language picks the labels, and the database keeps plain strings from then on. Everything is checked before the first write; a
failure half way removes the half-made database. `<DSH home>/kybernos/kybernos-db/templates.json` remembers which database each template made, so installing twice changes nothing.

The core reaches it through the seam `globalThis[Symbol.for('kybernos.db')]` (`{ version: 1, install({ template, sample, lang, photo }) }`), published while the bundle is on; the
Themes route calls it from its `seed` action. Tests: `test-template.mjs`, `test-instantiate.mjs`, and the seam in `test-host.mjs`.

## Modules: one business base (`modules/`, since 2026-12-07)

The trades no longer make one app each. There is one business base, « Mon entreprise » (« My business »), made of modules, the way an ERP is: the core (contacts and
notes, `modules/core.json`) and one module per trade (shop, real estate…) or per need Kaby writes. A module is data only, never code: `{ id, version, name, requires, objects,
extends, views, profiles }`, checked by `modules/spec.mjs` (closed list of field types, limits, a module Kaby writes names its tables after its id). The engine
(`modules/engine.mjs`) installs it through the store calls the tools use, after a copy of the base (`<root>/versions/<db>/`, the last five kept); turning it off archives its
tables (nothing is deleted, on again brings them back); taking it back also removes its views. Fields a module added to the contacts stay, empty: the structure only grows.
The registry of the modules is the meta key `modules` of the base (`db.modules()`); `business.json` names the base.

- One contact list (2026-12-08): the seam also carries `contacts` (`modules/contacts.mjs`), a door onto the base's Contacts only. The CRM (kybernos-plugin,
  `crm-base-link.mjs`) installs the `crm` module through it (`modules/crm.json`: stage, deal value, role, agent… on the contacts; a company is a contact whose kind is
  company), moves its contacts and companies in once (companies by name, people by e-mail, base values kept, a copy of its file beside it), then reads them from the base
  and writes what changed there. Its activities followed on 2026-12-22 (`contacts.activities`, module `modules/crm-activities.json`), moved once the same way; until each one
  reads back the same, the CRM keeps reading its file. The CRM app shows each table with the base's saved views and saves their fields, filter and sort.
- The Themes seam installs a template as a module of the base (`modules/host.mjs`), with the same answer as before, and `templates.json` points every template at the base.
- At start, the apps an older version made from a template are moved in once (`migrateTemplateApps`): the structure becomes a module, the rows are copied (contacts with the
  same e-mail merged, links and files kept), the old app is archived, not deleted. `options.migrate: false` turns it off.
- Kaby: `module_list`, `module_draft` (checked and tried in a throw-away copy, nothing written), `module_apply`, `module_turn`, `module_rollback` (`agent/module-tools.mjs`);
  the last three ask the person on a card.
- The page: a Modules tab on the base; `POST /kybernos-db/module { db, id, op: on|off|rollback }`, owner only. The dashboards find a trade's db through `templates`.
  On the Applications page a shipped module the base does not have yet says « Install »: `POST /kybernos-db/module { id, op: plan }` lists what adding it would add
  (`{ ok, adds: [{ id, name: { en, fr } }] }`, nothing written), the page confirms, then `{ op: add, id, lang }` puts it in and opens it.

Tests: `test-modules.mjs`.

### Sample data (`modules/sample-data.mjs`, `modules/samples/`, `screens/samples.js`, since 2026-12-27)

One button fills an app with made-up rows, the same one takes them out: `POST /kybernos-db/module { db, id, op: sample | unsample }`, owner only, after a copy of the base, all or nothing.

- A sample row is known by its maker in the journal (`sample:<module>`), never by its content, so a real row that looks alike is safe. The shared customers, products and staff have makers of
  their own (`sample:kit-<kit>`) and leave with the last app that uses them.
- Taking them out erases the rows and their history (`db.eraseSamples`, which refuses any other row). A sample a real row points at is kept and named; the deals of the CRM count as real rows.
- Rules, reminders and publishing skip sample rows. Books, Banking and the like refuse samples once a real invoice or payment exists. The till gets products and stock but no ticket, since a
  ticket can never be erased.
- The button stands in the sidebar while the app is empty or holds samples, otherwise only in the menus. The CRM page has its own (`apps/crm/index.html`, bridge action `db:samples`).
- A new module: add its rows to `modules/samples/`, in English and French. Tests: `test-sample-data.mjs`.

## ALM: tests, bugs and versions (`modules/alm*`, since 2026-12-25)

`alm.json` holds the versions, milestones, scenarios, test cases, plans, runs, results and bugs of a project; `alm-fixes.json` adds the fix campaigns, their worktrees and the deliveries
(a project whose code is connected; an outside app is tested without it). `module_turn` adds them by name. A run copies the cases of its plans and takes over what is already known for the
same version and platform; work is reserved before it starts; the status of a bug follows its campaign and its results (`modules/alm.mjs`, the agent's `alm_*` tools).
Every create or update of a bug also checks its linked scenario: through `bug.cases` and each case's `scenario`, if no live scenario is found, `modules/alm-rules.mjs` creates one from the bug,
reuses a linked case without a scenario or creates a reproduction test case and links it in `bug.cases`, in the same transaction. An inactive ALM module never touches a user table named `bug`.
`tools/kpm-to-alm.mjs` brings an older test base in: it only reads it, and a second pass adds what is new. Tests: `test-alm.mjs`.

### Its screens (`screens/`, `screen-layouts.mjs`, since 2026-12-26)

The ALM tile opens screens of its own, in a frame of the page (`GET /kybernos-db/screens/`, same guards as the data, closed CSP): a menu, a home page, and for each table a list with its key figures,
a report, a dashboard, a board, and the record beside the list. One engine draws every table from `/state` and `/records`; `LAY` in `model.js` only says how each table is arranged, and a field it
does not name goes in « More ». The tables stay reachable in Apps, and an ALM published on the web keeps them.

- **Writes**: the screens change rows in memory, `sync()` sends what differs to `POST /write`. An undo only puts back what that one action changed. The journal is read every 5 s for what others wrote.
- **Shared**: the columns are those of the table's first view; blocks, quick filters, grouping, views and menu are in `layouts.json` (`GET /layouts`, `POST /layout`). Kaby changes them with
  `app_screen_layout`, and « Undo » on a comment takes that back too. **Kept in the browser**: pins, named views, folds.
- **Worked out, never written**: the share played and the failures of a run, the last verdict of a case, the cases of a scenario, the open bugs of a version.
- The code is in English; `T('…')` finds the French in `texts.js` (`test-alm-screens.mjs` fails on a word without one).

### Another app on the same screens

`screens/?app=<id>` draws any app declared in `SCREEN_APPS` (`model.js`): its name, icon, tables, menu and home blocks; `LAY` arranges its tables. The tile is an entry of `MODULES` in `client.js`
(`screens`, `whole`, `adds`), the module is a JSON file named in `OFFERED` (`modules/shipped.mjs`), a script of its own goes in `index.html` and in `SCREEN_FILES`. Such a script hooks in through `PARTS`:
`list[table]` draws the list itself, `top[table]` a block above the fields of a record, `field['table.field']` one field, `after` runs once the page is drawn,
`below[table]` draws a block under the first section of a record. `only` in `SCREEN_APPS` keeps some rows of a table (`{ activity: ['type', ['call', …]] }`), and a
`LAY` entry named `<app>:<table>` arranges a shared table for that app alone (`plain`: a list without grouping or other views; `noband`: no summary ring). The home of an app is kept under `home:<app>`.

### Products, Sales and Real estate (since 2026-12-26)

Every app has the same bar, Access, Activity and Memory included: `smart.js` draws the list (a search that turns a sentence into conditions in the page itself, criteria read from the records, a pin beside
each one that keeps it on top, a total that follows the filter, a calendar) and `smart.css` its look, so a change there is a change everywhere. `dash.js` adds the small summaries Kaby proposes above a list
and `ideas.js` what Kaby proposes on a record, except in an app with `band: 1` (ALM, Knowledge, Creative Studio), which keeps its ring of statuses. What each table adds is in `SMART[table]` (`commerce.js`,
`estate.js`, `work.js`), what a home page adds in `PANELS`, drawn by blocks of type `panel`. Pins, total and summary are kept in the browser of each person.

**One theme.** The colours and the corners come from Settings > Theme, the text size from Settings > General: `watchDocTheme` (`comment.js`) reads them behind the frame and sets the palette, `--rk` (corners) and `--tk` (text), 1 at
the usual setting. A page calls it, never `theme()` alone. A size in a style sheet here is `calc(13px*var(--tk))`, a corner of 5 px or more `calc(8px*var(--rk))`.

- **Ideas are requests, not results.** A price for a target margin and a reorder are worked out in the page and applied by a click. The others (market price, photos, variants, video, messages) open the text
  Kaby will receive, which can be changed, and send it as a comment on the record (`screen-comments.mjs`): Kaby answers there. What waits for an approval is read from and answered to the « To approve » thread.
- **Orders** (`modules/sales.json`, `modules/orders.mjs`): lines in `order_line`, the total worked out from them, the stock taken when the order is shipped and given back when it is not. Older orders without
  lines keep the total that was typed.
- **Real estate** (`modules/properties.json`): the map is MapLibre, served from here, with the ground of OpenFreeMap. It is the only outside address of the screens, allowed on this page alone (`MAP_CSP`,
  `routes.mjs`); it receives the area looked at, never a record. Without a network the properties stand on a plain ground.
- `PARTS.hold[table]` is asked before records change (button, status, board, several at once, save): an order that would leave without enough stock asks first.
- `PARTS.moved` names the tables to read again when another one changes: a movement changes the stock of a product without a line about the product in the Journal.

Tests: `test-commerce-screens.mjs`, `test-orders.mjs`.

## Knowledge: articles (`modules/knowledge.json`, `screens/knowledge.js`, since 2026-12-26)

One table, `knowledge_article`: title, topic, status (draft, in review, published), who it is for (the team, or customers), and the text in Markdown, read as a page or written. The Markdown is escaped
first: an article cannot bring HTML or a script. Kaby finds the published ones with `knowledge_search` (`kybernos-knowledge/articles.mjs`), within the rights of the agent who asks; what is for the team is
never returned to the front desk. Tests: `test-rights.mjs`, `test-client.mjs`.

## HelpDesk: tickets and interactions (`modules/helpdesk.json`, `screens/helpdesk.js`, since 2026-12-26)

A call, an e-mail and a chat are one record, an interaction: a row of the CRM's `activity`, told apart by `type`. The module adds the option `chat` and three fields (`transcript`, `outcome`, `ticket`) to that
table, and one table of its own, `support_ticket`. Nothing in `crm-activities` changes: installing the module is the upgrade, after the usual copy of the base. The CRM only writes the fields it maps, so an
edit or a sync there never erases these; a row deleted here and sent again by the CRM is restored with them (`activities.revive`).

- `transcript` is a JSON list: `{ t, who: customer | kaby | person, text }` or `{ t, action }`, `t` in seconds. It is personal: hidden from members until granted. Without it, the plain
  `Caller:` / `Assistant:` text of today's calls is shown, with no times.
- The lists (`screens/helpdesk-smart.js`) are on the engine of Products and Sales: they read a sentence, the tickets by status, a header above the chat of a ticket, the home page. `seg` keeps the
  channel one click away. A ticket waits since the first message after our last one, or since it was opened; nobody waits once we wrote last, nor while it waits for the customer. Late is 24 hours (`LATE_H`).
  The first answer is only measured on e-mails and chats: a figure that cannot be measured says so.
- What Kaby proposes on a ticket is written in the composer of that ticket's own chat (`window.__KB_DRAFT__(session, text)`, core), after what was being typed, and never sent. Without it (an older core), the
  request opens beside the record, as in the other apps.
- The player only loads `/kybernos/crm/recording/<id>`; an `https` address is a link, anything else is refused. No recording is said in words.
- A ticket with no number gets the next one (`createRow`); deleted ones count, so a number is never used twice.
- A ticket opens on its chat: one real DSH session per ticket (`modules/ticket-chat.mjs`), kept in the field `chat_session`. It is made the first time a person opens the chat, never by a list, and reopened
  afterwards; deleted or archived, the page says so and offers a new one. The core draws it (`chat.Chat` given to the business pages, the native conversation and its Journal) over the room the page reserves:
  the page posts `kbScreenChat` to its parent, and nothing of the chat is written again here. It is put away while a menu or a dialog is open.
- Nothing runs until the person sends a message or presses « Ask Kaby to handle it ». Each turn, the system prompt carries the ticket, its customer and the last twelve exchanges, framed as data written by
  strangers; transcripts, addresses and phone numbers are left out, and read with `records_get` when the person agrees. The session's title is `Ticket #N`, with no customer name.
- `POST /kybernos-db/ticket-chat` `{ db, id, op: open | new | ask }` asks for the right to change the ticket, and the page write refuses `chat_session`. This guards the ticket's own door only: DSH's list of chats
  is the same for everybody on one DSH.
- A base with an older version gets the fields that came since at the first opening, or with the rules (`modules/module-upgrade.mjs`, after a copy of the base).
- The module sends nothing, calls nobody and refunds nothing. Real calls do not carry a timed transcript yet. Tests: `test-helpdesk.mjs`, `test-ticket-chat.mjs`.

## People and Appointments (`modules/people.json`, `modules/appointments*`, `modules/hours.mjs`, `screens/planning.js`, since 2026-12-26)
People holds the employees (`staff`) and their `time_off`, and stands alone. Appointments needs it, and adds the `service` offered and the `appointment` booked. The customer is a `contact` of the core.

**The working week** is one text on the employee, a line per day: `mon 09:00-12:00, 14:00-18:00`. A day that is not there is a day off. `hours.mjs` also reads what people write (« lundi 9h à 12h ») and keeps one form. A time off is `asked`, `ok` or `no`; only an accepted one takes the time, for the whole day, the morning or the afternoon (they meet at 13:00).

**Who is free is said by the host**, never by a page. `modules/appointments.mjs` wraps the gestures of `orders.mjs` (`createRow`, `changeRow`, `updateRow`, `removeRow`, `restoreRow`): the API, the tools, what waits for an approval and the comments all go through it. The refusals are `taken`, `time_off`, `hours`, `time`, `dates`, `no_staff`, and for Kaby alone `closed` and `not_theirs`: a person may book outside the hours, Kaby may not. A cancelled or missed appointment gives its time back. An appointment takes from its service the length and the price that are not said.
`freeSlots` lists the free times: `GET /slots?db=&service=&staff=&from=&days=` for the pages, the tool `appointment_slots` for Kaby. Somebody whose rights hide a table gets the free times of what they may read.

**The screens.** « Planning » is a view (`MORE_VIEWS`), next to List and Calendar, on the employees, the appointments and the time off: a day, a week or a month, one line per employee. A bar is dragged to another time or another employee, and comes back when the host refuses. Answering a time off lists the appointments it touches, with who can stand in; the messages to the customers go to Kaby's window as a draft (`kaby()`), nothing is sent.
**Not here yet**: an outside calendar (Google, Outlook), a payment when booking (`pay` on the service and `payment` on the appointment only say it), a place shared by several customers.

## Projects, Time, Time off and Payroll (`modules/{project-work,time,leave,payroll}.json`, `modules/team-rows.mjs`, `screens/{projects,hours,leave,payroll}.js`, since 2026-12-26)
Four modules, each usable alone: only Payroll reads the others, and it works without them. Projects builds on the `project` and `project_task` tables that were there; the other three on the employees of People.

**One place says what may be written.** `modules/team-rows.mjs` wraps the gestures of `appointments.mjs`, so the API, the tools, the approvals and the comments all go through it. Hours: 24 a day at most, none on a day off, none changed once approved. Time off: the days are counted by the host (`core/workdays.mjs`: from the first day missed to the return, closed days left out), and an accepted one writes its line in the balance; taken back, the line is given back. A balance is never typed: it is the sum of its lines. A closed month of payroll does not change; opened again, it is a new version.
**What only a person does** (`person_only` for an agent): finish a task that was given to Kaby, approve hours, answer a time off, correct a balance, approve a month.
**The gestures that write many rows** are in `modules/team-acts.mjs`, behind `POST /kybernos-db/team` and the tool `team_do`: `pay_gather`, `pay_file`, `leave_earn`, `closed_year`.

**Payroll works out no wage.** It gathers approved overtime (above the week of the employee, a week belonging to the month it ends in), accepted time off, bonuses and expenses, lists what the payroll software would refuse, and writes a CSV file. The slip, the contributions and the net stay with the payroll office.
**The screens** add pages to a module (`SCREEN_APPS.<id>.pages`, drawn by `PARTS.pages`): the week, the balances, the month. The tasks have a schedule view, where a bar is dragged to other days. A task is given to Kaby in the one conversation there is (`kaby()`), and comes back as « review ».
**Rules**: subjects `project`, `project_task`, `time_entry`, `pay_item`, and `time_off` with one more measure, how many people are already away.
**Not here yet**: the hours of an agent, the leave of a collective agreement (the count and the days a month are settings of the employee), a direct sending to payroll software. Tests: `test-team.mjs`, `test-work-rules.mjs`.

## Contracts, Recruiting, Fleet, Resources, Events, Courses, Discussions and Calls (`modules/{office,meet}-rows.mjs`, `modules/team-acts.mjs`, since 2026-12-26)
Eight modules, each usable alone but Discussions, which builds on projects. Their tables are `modules/<id>.json`, their screens `screens/<id>.js` (`talks.js` for the last two).

**The rules are in the host.** `office-rows.mjs` and `meet-rows.mjs` say what a row may become, `team-acts.mjs` holds the gestures that touch several rows (`POST /kybernos-db/team`): a ticket let in once, a quiz marked, an application erased, a resource booked without two bookings at once. An agent changes no contract in force, chooses or refuses no applicant, passes no course and sets no call with somebody by itself.

**Contracts and the e-signature.** `contract-door.mjs` makes the document and the request; the person signs in the e-signature's own screen, opened over the frame (`kbScreenSign`). The link works on this computer and no e-mail leaves.

**Events** publish like the other tables of `web/`. A ticket is a random code drawn as a QR code (`screens/qr.js`): no name in it. The camera needs a browser with `BarcodeDetector`; the code can always be typed.

**Channels and calls have the chat of Kybernos** (`record-chat.mjs`, `POST /kybernos-db/record-chat`): one session per record, its id on the record, the record told to the agent as data. When Kaby answers in a channel is an instruction given to the agent, not a filter. A call is opened by the page around the screens (`kbScreenCall`, `kybernos-call`): it joins the person and Kaby; in a meeting held elsewhere Kaby only listens.

Not here: a room a guest can enter by a link, a number dialled, a payment online, the devices themselves, the recording of a call. The journal keeps the old values of an application that was erased.

## Website, Forms, Blog, Shop, and what an app publishes (`modules/{website,forms,blog,shop}.json`, `web/`, `screens/publish.*`, since 2026-12-26)
Three modules that stand alone: `site_page` (real HTML, CSS and JavaScript), `form` with its `form_question` and the `form_answer` received, `blog_post` (Markdown). With `service` and `staff` they are the tables of `WEB` (`web/site.mjs`): the fields a visitor may see, the ones a person may hide, the address. A field that is not in that list, or that is protected, never leaves.

**What visitors see is a copy.** `web/register.mjs` keeps in `site.json` the name and the colour of the site, the copy of each published record and what waits for its hour. A record changed afterwards is « changed »: its copy stays until somebody publishes again. The status of the record says what is wanted and the register follows it, whoever wrote it, so rights, approvals and business rules apply as to any other write. An article set to « Scheduled » waits for its hour, or for its date at 8:00 when no hour was given; `tick()` runs every thirty seconds.

**Two places.** « On this computer » is a trial: the pages are drawn by `GET /site-view` for whoever is signed in. « On the Internet, with Kaby » writes the files into the folder where the chats of the apps work (`op: 'export'`) and opens Kaby with the request; the tool `site_publish` of kybernos-cloud then asks for the approval. That host serves files only: the booking page and the forms need a computer that answers, so they are left out and the window says it. Nothing is sent by this package.

**A page is not trusted.** It is served with a `sandbox` policy, without an origin: no cookie, no request, forms that go nowhere. Its two scripts (`web/bridge.mjs`) speak to the frame around it: `VISIT` sends a link, a form or a booking, which `POST /site-visit` checks again (the questions of the published copy, a time that is still free); `EDIT` says which part was clicked and what was written on it. The previews of the lists run no script at all.

**A page is made of its HTML and of blocks** filled when it is drawn: `<kybernos-menu>`, `<kybernos-pied>`, `<kybernos-bloc type="rendez-vous|equipe|boutique|blog|formulaire">`. A block whose module has nothing published is empty for visitors.
**The shop copies no table.** `shop.json` needs Products and Sales, and adds the box « Sold online » on a product (`online`), the ways to receive an order (`shop_delivery`) and the one a customer chose (`orders.delivery`). A product is in the shop when it is active and the box is on; the whole shop is published in one go. `web/shop.mjs` works the cart out on the host: the page only sends which product, which variant and how many. The price is the one of the published copy, or of the promotion that runs that day; what is left is the stock less what the orders not sent yet hold, read at that moment. An order is written like any other, with its lines and its customer, at the step « New »: nothing is paid online. A page without origin keeps nothing, so the frame around it holds the cart while the visit is open. In the files for the Internet the shop is a window: one page of products and prices, without a cart.

**Not here yet**: receiving answers, bookings and orders from the Internet, payment online, pages with an account, a domain of one's own, one's own Cloudflare or Vercel. Test: `test-site.mjs`.

## Purchases, Inventory, Manufacturing, Quality, Maintenance and the till (`modules/{supply,inventory,purchases,manufacturing,quality,maintenance,pos}.json`, `core/{supply,schedule,till}.mjs`, `pay/`, since 2026-12-26)

Six modules, each usable alone. `supply.json` is what they share (locations, lots, what the lines of a movement say) and has no tile of its own.

**The stock is the sum of the movements**, by location and by lot (`core/supply.mjs`). Nobody types a quantity: it is counted or adjusted, with a reason. A lot that is blocked, on hold, out of date or still drying is neither sold nor used; the one that expires first leaves first.

**A state that moves goods is changed by its gesture only** (`modules/supply-acts.mjs`, `POST /kybernos-db/supply { db, op, … }`): send and receive an order, declare what was made, record a check, sell, close the day. A gesture is one transaction, and answers a code when it refuses; the screens say it in words (`REFUSALS` in `screens/supply.js`). Kaby has the same gestures (`agent/supply-tools.mjs`), under the same rights, approvals and business rules.

**The schedule is worked out, not stored** (`core/schedule.mjs`): one step at a time on each machine, within its hours, after its components are there and around breakdowns. Moving a step only fixes the earliest time it may start.

**A bill of materials in three dimensions** (`screens/view3d.js`): each component shows its own GLB file (`3D File` of a product), or a simple shape while it has none. STEP is not read.

**A paid ticket never changes.** It is refunded by another one. Each ticket carries a mark made from its content and from the mark before it: `GET /kybernos-db/till` reads them all again, and gives the archive with `archive=1`. The closes of a month and of a year are the sums of the closed days. This is not the certificate that the French law asks of the publisher of a till: until Kybernos gives it, no real sale.

**Cards** (`pay/cards.mjs`, `GET /kybernos-db/cards`, `POST /kybernos-db/card`): one connection to Stripe and one list of readers for the whole company, in `cards.json` (mode 0600) beside the bases. The reader is driven by the server of Stripe, so no page holds a library or sees a card. A payment is written down before it is sent, and one whose answer was lost is looked at before anything is tried again. The till, and later an invoice, name the payment (`payments[].card`): the host checks that it went through, for this very amount, and uses it once. Only a test key is accepted (`live: false`).

**Not here yet**: the invoice of a supplier (it belongs to invoicing), a phone that takes the card itself (it needs the mobile app and the authorization of Apple), a receipt printer other than the one of the computer. Tests: `test-supply.mjs`, `test-cards.mjs` (against `lib-stripe-test.mjs`, a Stripe in memory).

## Creative Studio (`modules/creative*`, `screens/creative*`, since 2026-12-26)

`creative.json` holds the creations of a project (video, image, audio, post) with their eight statuses, the assets the project shares between them, the exports and the campaigns. It extends the shared
`project`, and links a product only where the base has products. `installCreative` puts it in the business base. Test: `test-creative.mjs`.

- **Screens**: the shared engine, with `?app=creative`. `creative.js` adds what is its own through `PARTS`, `MORE_VIEWS` (the gallery), `EDITORS` (one per kind of creation),
  `BLOCK_BODY` and `KEEP`; its menu and home are in `SCREEN_APPS`; the shared files know nothing of it. `LAY.hide` keeps a field out of the record, `LAY.mute` out of the audit trail.
- **An editor is one block of the ordinary page of its record.** The page around it is drawn again without touching it, so a film goes on playing. What was done goes to `last_edit`, which the audit trail shows.
- **Video** (`creative-video.js`): the editor of `kybernos-studio` itself, through `window.__KB_STUDIO__` of the app around. Studio keeps the edit; `creation.studio_project` names it. An asset is copied into
  that edit the first time it is used, and both sides name a media by what it holds (SHA-256). A file over 25 MB stays in Studio (`studio_media`). The edits made in Studio before are offered on the gallery:
  « Bring in » writes a project, its assets and a creation, and changes nothing in Studio.
- **Picture** (`creative-image.js`) and **sound** (`creative-sound.js`): the settings are kept in `creation.edit`, the files of the assets are never changed. Exports: PNG (JPEG over 25 MB) and WAV 48 kHz.

## Products and their stock (`modules/products*`, `modules/stock.mjs`, since 2026-12-22)

The `products` module: `product`, `product_variant`, `stock_move`, `product_promo`, `product_combo` (`modules/products.json`). **The stock is the sum of its movements**: it is stored nowhere, so nothing can
disagree with it. Two rules of the store carry this, and any table may use them:

- a field with `total: { of, field, by }` is worked out when a record is read (`store/totals.mjs`): the sum of `field` over the live rows of `of` whose link `by` points at the record. No
  door can type it (`computed`). No row means no total (null: never counted), not zero. The stock of a product adds up its variants', which add up their movements;
- an object with `log: true` is only added to: a line is never changed, deleted nor undone (`log`), and it must say what it counts for. A mistake is put right by another line.

A field may also name a `unique` group: two live records cannot hold one text in it, whatever the case (references across products and variants, barcodes).

- **Two gestures** (`countStock`, `adjustStock`): « there are 12 » keeps the difference, « 2 broken » needs its reason. Page: `GET /kybernos-db/products` (variants, price of the day, margin,
  state: `none`, `out`, `low`, `ok`) and `POST /kybernos-db/stock { op: count|adjust, product | variant, quantity, reason }`; a member needs the right to add a movement. Agent: `stock_count`,
  `stock_adjust`. A stock in a new row, or in an imported file, becomes a movement (`createRow`, `updateRow`).
- **A product always has a variant**, made with it (« Standard »). A blank price, VAT, cost, reference or reorder level is the product's: one variant is edited as if there were none.
  A price is what the customer pays, VAT included; the margin takes both off.
- A product an agent creates is a draft.
- **Three types** (`product_type`, since 2026-12-23): goods (also when blank), a service, a combo. Only goods have a stock: a gesture on another type is refused (`no_stock_type`), and `GET /products`
  answers `stock: null`, `state: 'free'`. A type changed by mistake loses nothing, the movements stay. A combo is sold at its own price and made of choices: the `product_combo` rows of one combo
  that share a title (« Drink ») are what the customer picks from, each with its quantity and its extra price. It is `out` when every product of one choice is. No combo inside a combo.
  A base with version 1.0.0 of the module gets both at start (`growProducts`), all or nothing, with a copy kept.
- **Products already there** (`upgradeProducts`, at start and after the shop theme): the whole change is rehearsed on a throw-away copy, a copy to go back to is kept, then it is done in one
  transaction, kept only if every product shows the quantity it had. The status « Out of stock » goes back to « Live »: the stock says it now. The numbers typed before stay in the file.

Not here yet: a published app counts nothing from its web copy; a version of Kybernos older than this one shows the numbers typed before the move; the shop's own `reorder` views compare the
whole product with its level, `GET /products` looks at each variant. Sales channels, reserved and expected quantities, and supplier prices come with the shop and the purchases.

Tests: `test-products.mjs`.

On the Applications page these tables are three modules (`MODULES`, `client.js`): Products (products and variants), Sales (orders of the shop theme, promotional prices) and Inventory (the goods by
their stock, and the movements). In a module shown alone a row is added, changed (`AddForm` with `rec`) and deleted by hand. `window.__KB_TABLES__.openRow({ db, object, id })` opens a row in the module of its
table: the CRM uses it for what is linked to a contact.

The **Products screen** (`client.js`, `ProductsScreen` and `ProductCard`) replaces the plain table of `product` once the module is on; « Full table » brings the plain one back. Cards or list, two groups of filters and more in the
standard bar, what runs low said on top. In a product: count, adjust (a reason is asked), price and status, and one history that holds its price changes and its stock movements (`journal` with `linked`). The last movement of a
variant is taken back by an opposite movement. Prices are brought to the cents of their currency when the module goes in: the shop theme had them in whole euros, which rounded 19.90 to 20.

## Invoicing, Expenses, Bank, VAT and accountant (`modules/{finance,invoicing,expenses,bank,books}.json`, `modules/finance*.mjs`, `core/{money,books,statement,document}.mjs`, `connect/`, `screens/money*`, since 2026-12-26)

- Four apps, each usable alone, over one base module without a tile (`finance`: the company, the VAT rates, the payments and what each of them pays). Customers and suppliers are the contacts.
- **One sum, two readers.** `core/money.mjs` and `core/books.mjs` say what an invoice is worth, what is left on it, what a transaction pays and what a month owes. The page shows what they say, the host writes what they
  say. Totals, states and numbers are refused to an ordinary write (`GUARDED`): a gesture gives them (`modules/finance-acts.mjs`, `POST /supply`), all of its rows or none.
- **A validated invoice never changes.** It takes its number then, keeps what it said of both companies (`frozen`), and is corrected by a credit note. A closed month refuses every write dated in it.
- **Matching is a view** of the transactions (`match`), not a page. It is worked out; Kaby is only asked for what nothing explains. Statements: CSV, OFX, CAMT.053, QIF (`core/statement.mjs`); the same line never comes in twice.
- **A document fills the form in** (`agent/documents.mjs`): the words of the PDF, or of the picture when a reader is on, are read by the model of the person, or by rules without one. What somebody typed is never replaced, a
  doubt is shown, and it always waits for a person. `document_add` is the same reader from a chat. The agent cannot approve an expense nor an invoice to pay.
- **The accountant** gets the entries as a FEC file or a CSV. It is a proposal: there is no full accounting here, and the VAT is an estimate.
- **Billit and Stripe** (`connect/`, `POST /kybernos-db/services`, an administrator's route). Keys in `services.json` (0600), never in an answer. Filing an invoice, declaring a payment and making a link happen on a click of a
  person; no tool of the agent does it. Every ten minutes, in live mode only, the answers are read again: `network`, card payments noted once by their reference, invoices of suppliers in « to check ». In test mode nothing is
  written on an invoice. A cut call is asked again without doing it twice (idempotency keys, then a look at what is there).
- Not here: a connection to a bank, a transfer, the declaration of sales to private persons and abroad (e-reporting), credit notes received through the platform, an invoice in another currency paid by card in that currency, more than
  one company in an app. `connect/` was only tried against pretend services (`test-services.mjs`), never with a real account.

**One Stripe account for the company.** The account connected in Point of Sale (`pay/cards.mjs`) also serves the payment links, unless a key was given in Invoicing. An invoice can be paid on a reader: the page asks `POST /kybernos-db/card`, then `pay` with `card`, and the host checks with `ports.cards.paid` that this amount went through, once. What a test account says is never noted on an invoice.

## What an agent may not do alone (`held.mjs`, since 2026-12-22)

In the products, four simple rules: a price lowered by 20% or more (a promotion or a variant's price counts), a stock moved by 10 units or more, a product put on sale, a product taken off sale or
deleted. An agent's change that meets one writes nothing: it waits in the « To approve » thread (`kybernos-cloud/approvals-thread.mjs`), three days at most, one request per call. Small changes of
one day add up. Approved, it is made with the agent's signature and the person's beside it (`approval`, `approver`), if the row still says what the person was shown; several rows are made
together or not at all. The person sets the rules on that page; no tool reaches them. Without a thread (the Kybernos account's bundle is off), such a change is refused, with what to tell the person.
A person at the page, a feed and a shop's orders are not held. Not covered: an app published on the web.

## Business rules (`core/business-rules.mjs`, `modules/rule*`, `screens/rules.js`, since 2026-12-26)

A person writes a rule as a sentence on the « Rules » page of an app (Products, CRM, HelpDesk, Sales, Real estate, ALM, Knowledge, Creative Studio): the person's current model reads it once (`core/rule-model.mjs`, `agent/ask-once.mjs`: only the sentence and the names of the fields and choices are sent, no record), the answer is checked line by line, and a small grammar (French and English) reads it instead when no model gives an answer that holds. No model takes part once the rule is on. The page shows what was understood and which records it concerns today, then the person switches it on. A word it did not read is said, and the rule stays a draft.

- Four effects. `block`: the write is refused, whoever makes it (person, agent, import), inside the write itself (`store/db.mjs`, and `commitCrm` for deals). `ask`: an agent's write waits in « To approve » (`held.mjs`). `act`: after the write, once per record, a call, a message or a task is prepared; nothing leaves Kybernos by itself, and a synchronisation or a call that changes more than 50 records (a file imported) sets off no action. `guide`: words agents read in their context; nothing enforces them.
- A rule plays when a change MAKES its conditions true, never on what was already there. `> 2000` is strict.
- Changing a rule that is on keeps the old version working until « Activate the change ».
- The four settings of « To approve » (price, stock, put on sale, taken off) are now the four starting rules of Products (`FOUR`, `modules/rules.mjs`). They are read from the old settings once.
- Only an administrator writes rules. An agent can only leave a draft (`rule_draft`).
- `ask` does not exist for deals: no agent changes a deal today.

**Sales, Real estate, ALM, Knowledge, Creative Studio** (`core/rule-subjects.mjs`, `test-work-rules.mjs`). One subject for each table: orders, properties, sales, lettings, bugs, test results, articles, creations, assets. They start with no rule at all, only three sentences to try. What is late, the age of an open bug, an article nobody changed and the days left on a mandate are looked at once an hour; such a condition cannot block or ask. A sentence about a gesture the app does not know (deleting a bug) stays a draft and says which word was not read.

For another table of an app: its entry in `core/rule-subjects.mjs`, its choice in the two `subject` fields of `modules/rules.json`, its app in `APP_SUBJECTS` and `RULED`, `rules: ['<table>']` in `SCREEN_APPS` (`screens/model.js`), three examples in `REX` (`screens/rules.js`). For a subject that needs more than its own row: its subject in `SUBJECTS` and `APP_SUBJECTS` (`core/business-rules.mjs`), its flat rows in `viewsOf` and `SUBJECT_TABLES` (`modules/rule-check.mjs`), `rules: ['<its object>']` in `SCREEN_APPS` (`screens/model.js`), three examples in `REX` (`screens/rules.js`). Checks: `test-business-rules.mjs`.

**HelpDesk** (subject `support_ticket`, `test-helpdesk-rules.mjs`). A rule looks at the ticket and at the exchanges linked to it. Version 1.2.0 of the module adds the five fields it needs (`answer`, `answer_source`, `refund`, `angry`, `security`); a base with an older one gets them, after a copy, when Kybernos starts or when the module is turned on. The starting rules (`HELPDESK_START`, `modules/rules.mjs`) are put once each, and never again once a person changed, paused or removed one:

| Rule | State | What holds |
|---|---|---|
| A refund asks for approval | on, `ask` | Kaby's write of an amount in `refund` waits. Kybernos pays nothing: a refund made in another tool is not seen here |
| No answer without a source | on, `block`, agents | An answer written by Kaby in `answer` needs `answer_source`. That a source is given is checked, not that it is right; an answer written elsewhere is not seen |
| Security report, angry customer | on, `act` | Once the box is ticked, by a person or by Kaby, the ticket goes to a person (`acting`, kind `person`) with a line « To do », once per ticket. Nothing here judges a tone |
| Identity on the phone | on, `guide` | Read by the agents of this Kybernos in their chats, never enforced; the voice of a call (`kybernos-call`) does not read it yet |
| Follow up, call back | drafts | Do nothing until a person switches them on; then a task or a call is planned in the CRM |

The whole refund counts each time it goes up, so one cut in small steps is still seen.

## Who may do what (`core/roles.mjs`, `access/`, since 2026-12-26)

Roles, role profiles and who holds them, for people and for AI agents. **Off until the owner turns them on**: without `<dsh home>/kybernos/kybernos-db/rights.json` everything works as before. The routes
are `GET /kybernos-db/rights` and `POST /kybernos-db/rights-save { policy, revision }`.

**The screens**: Applications › Access (`screens/rights.html`, `rights.js`, on the engine of the ALM's screens): Members, Role Profiles, Roles (the matrix) and To Approve, which shows and answers the
one approvals thread. The members are those of the workspace, read only (`GET /kybernos-cloud/members`); « Invite » opens the members page of the site and sends nothing. The workspace's owner and admins are
administrators until a profile is given to them. Everybody listed is written in the policy, without a profile too: an agent is limited by the people it knows of.

- **A role** gives, table by table, `see`, `create`, `edit`, `delete` and `approve` a word: `no`, `own` (their own records), `ask` (with an approval), `mix` (freely on their own, with an approval on the
  others) or `yes`. **A profile** is a set of roles. **A person** has several profiles, and the widest right wins. `administrator` is built in and cannot be changed; the owner of this Kybernos always is one.
- **Own** is: made by them, made for them by an agent (`sign.person`), or a person field that names them.
- **An agent** has its profile, under the rights of the person it works for, and never approves. The engine does not say who typed in a chat: as soon as the policy lists somebody who is not an
  administrator, an agent has only what everybody listed has, and builds nothing (tables, modules, links, signatures).
- **One place enforces it**: `access/guard.mjs`, the app's handle as somebody sees it. The page's door, the tools, the stock and the test runs are given that handle. A store call that nobody thought about
  is not on it (a test compares the two lists). What runs as nobody (a feed, a timer, a signer) is the host's own work.
- **An approval**: the whole gesture waits in « To approve » (`held.mjs`, rule `rights`) and only somebody with `approve` in every table it writes in sees it and answers. A gesture that writes in several
  tables outside the products (`alm_*`) is refused instead.
- **A damaged file** closes everything to everybody but the owner. No tool writes that file, and a call of an agent that names it or its route is refused (`kybernos-cloud/approval-guard.mjs`).

- **The other bundles** come through the seam (`globalThis[Symbol.for('kybernos.db')]`): `shape` and `read` give what the one who asks may see (`rights.as(req, fn)`), and nothing to a call that names nobody
  once somebody here is limited. The widgets follow. The CRM has no rights of its own: with the rights on it is an administrator's, and its tools are refused as soon as somebody is limited. Its door
  (`contacts`) and `install` are not limited themselves: a new caller asks `rights` first.
- **Behind the gate** (a shared cloud computer) a read is anonymous unless `KYBERNOS_GATE_RIGHTS_READ=1` (`kybernos-gate/core/config.mjs`): without it nobody there is an administrator on the Access page, so
  nobody can turn the rights on, and rights that are on show no app.

**These rights are about the apps, not a wall between people who share one Kybernos.** Whoever opens it has its terminal and its files, and so do its agents: the databases are files there. For data
somebody must not reach, each person needs a Kybernos of their own. Not covered either: the database viewer (it opens files), somebody who can open this Kybernos and is not listed but talks to an agent,
and the web app of a published app, which has its own profiles (`core/profiles.mjs`).

## The activity log (`screens/activity.js`, `access/log.mjs`, since 2026-12-26)

One list, on the Access page and behind the Activity Log tile, of what people and agents did. Nothing is copied into it: it reads the journal of each app (`GET /journal`), the approvals that were answered,
the calls to models, connections and web searches of `kybernos-log` (grouped by chat, day and thing), and the changes of the rights. A change of a row can be undone there, by the same rule as in its app.

- `rights-log.jsonl` holds the changes of the rights: who, when, and each grant before and after. `GET /rights-log` is an administrator's. If a line cannot be written the save still holds and answers `unlogged: true`.
- Somebody limited sees the records of the apps they may see, and neither the changes of the rights nor the approvals of others. The routes of `kybernos-log` follow no rights yet.
- Signing in is not recorded here: the account keeps it.

## Memory (`screens/memory.html`, `memory.js`, since 2026-12-26)

Applications › Memory: one table of what Kaby remembers, on the engine of the ALM's screens. It is in no app and nothing is copied: the page reads and writes through the routes of the places that keep the rows.

| Rows | Kept by | For whom | What can be done |
| --- | --- | --- | --- |
| Memories of the account | `kybernos-cloud`, `/memory/*` | the person | add, edit, pin, keep for some days, delete with Undo (30 days) |
| Lessons of the agent teams | `kybernos-memory`, `/lessons/*` | the person | add, edit, delete with Undo (30 days) |
| Lessons of the workspace | `kybernos-cloud`, `/team/lessons/*` | the team | propose; an owner or an administrator approves, refuses, retires, deletes |

- Personal by default. « Propose to the team » copies one text to the workspace, after a dialog that shows it, and an administrator answers.
- The personal rows are shown to the owner of this Kybernos only (`me.owner` of `GET /rights`); somebody else sees the lessons of the team, read only. This is the page's own rule: the routes of
  `kybernos-cloud` and `kybernos-memory` follow no rights yet, so it does not protect the memories of a Kybernos that several people open.
- A place that does not answer says so in a banner, and the others are still shown. The switches of the memory stay in Settings › Memory & Lessons.

## Skills (`screens/skills.html`, `skills.js`, `skills-kaby.js`, `skills.css`, since 2026-12-26)

Applications › Skills: the skills of Kaby on the engine of the ALM's screens. A skill stays a `SKILL.md` file on this computer, the only source of its text: no app holds these rows, and Kaby reads the files whether this page
exists or not. The Skills page of `kybernos-skills` still works, on the same files.

| Table | Read from | What can be done |
| --- | --- | --- |
| Skills | `kybernos-skills`, `/app/list`, `/app/skill` | write, edit (a version at each save), go back to a version, on or off, feature, share, duplicate, delete |
| Catalogue | `/picks`, `/index`, `/search`, `/scout`; `kybernos-cloud`, `/team/skills` and `/skill-catalogue` | read the text and the checks, install, update. Each shelf fails on its own |
| To approve | the suggestions of `/learned` and the installs and changes an agent asked for | accept, edit, refuse |
| Log | `/learned/journal`, with whether its chain holds | read |
| Settings | `/learned/settings`, `/index-source`, `/covers` | one record; only what changed is sent, to the route that keeps it |

- **A table of one record.** `LAY.<table>.single: true` (`app.js`, `oneOf`): the table opens its only record on the whole page, without a list, a crumb, a status, comments or a trail. Any app can declare one.
- **With Kaby** (`skills-kaby.js`): writing, changing and importing a skill go through the window of Kaby (below), with a sentence to complete. Kaby works there with `skill_find`, `skill_install`, `skill_propose` and
  `skill_change` (`kybernos-skills`). What it prepares waits in « To approve », the page says so above the chat, and nothing is written before the person's yes. A change shows its difference, and no longer applies once the skill changed.
- **Rules.** `rules: ['skill']`: « prevent », on an install (its source, its checks, its installs, whether it runs commands). The host asks them again when it installs, whoever asked. See `test-skill-rules.mjs`.
- The activity log reads the journal of the skills too, for an administrator.

## Notes (`modules/notes.json`, `screens/notes.html`, `notes*.js`, `notes.css`, since 2026-12-26)

Applications › Notes: pages of text linked to the records of the other modules, a graph of these links, and whiteboards. An offered module of the business base, off until somebody turns it on.

- **One table of notes.** The module extends the `note` of the core (`kind`, `book`, `scope`, `day`, `tags`, `text`, `about`, `cover`, `files`) instead of adding a second one, and adds `note_board`. `contact` follows the first
  contact in `about`, so that a record of the CRM still finds its notes.
- **Links live in the text.** `text` is Markdown: `[[contact/ID]]`, `[[note/ID]]`, `![[photo:HASH]]`, `{{orders:CONTACT}}`, `{{board:ID}}`. `about` holds one `table/ID` per line. `items` of a board is JSON (`items`, `edges`). There is
  no table of links: the page works them out (`LINKS()` in `notes.js`), with the relations the other tables already have. An empty line between two paragraphs is not kept once a note is edited here.
- **Kept for oneself.** A new note or board has `scope: me`. `KEPT_ROWS` (`access/guard.mjs`): while it does, nobody else of the team sees the record, by the page, the agents' tools, the journal, the records it is about, its files or its
  comments, whatever their profile says. This needs the rights to be on, and the owner and the administrators of the Kybernos still see everything. An older note, without a scope, is a note of the team.
- **Saving.** A text goes to the host 0.7 s after the last key. While somebody types, an answer of the host or a change made elsewhere does not redraw the page; when Kaby changed the open note, the new text comes in and the caret stays in its block. A reading never takes away what is typed
  and not written yet (`PARTS.unsaved`), and without an answer of the host the page says « Not saved yet » and sends again every 3 s (`PARTS.unsent`).
- **Files of the page.** `notes.js` (list, page, links, home, import and export), `notes-editor.js` (one block a line), `notes-graph.js` (200 dots at most, the most linked first), `notes-board.js`, `notes-scene.js` (3D and playback from a card, 15 steps at most).
- « Publish to Knowledge » makes a draft article from the text; nothing is published by itself. No rule can be put on notes yet, and Kaby does not organise them from this page yet.

## Comments on the screens (`screen-comments.mjs`, since 2026-12-22)

« Ask Kaby » in the header of an app: write for the whole screen, or click a row, a cell or a column and say what to change; it goes to Kaby in a chat and her answer comes back in the panel
(the panel and the box are those of every module, `docs/dev/applications-page.md`).

- **A comment is on ids, not on a place.** `{ object, record?, field? }`; the page writes the same three on what it draws (`data-mark="object/record/field"`), so the pin follows its row under a
  sort, a filter or another view. A comment whose row is not on screen opens it. A new screen only has to spread `mark(object, record, field)` on what it draws.
- **One chat per app**: the one chosen, else the last chat whose agent changed this app, else a new one. The message holds titles and ids, never a value; a protected title is left out.
- **Kaby answers with `app_comment_reply`** (`applied`, `question`, `declined`); only the chat the comment was sent to may.
- **Undo is the host's, not her word.** Comments sent together are one pass: what the agents of that chat wrote from the moment the message reached its turn to the last answer (`sign.chat`), plus
  what waited in « To approve » and was approved since. Rows, new rows, views and column names go back; a stock gets an opposite movement; what somebody changed since is kept and named.
- Routes: `GET /kybernos-db/comments?db=`, `POST /kybernos-db/comment { db, op: add|edit|send|reply|resolve|reopen|delete|undo }`. Kept in `<dsh home>/kybernos/kybernos-db/comments.json`.
- Not covered: an app published on the web; new tables and columns stay (they are named); the map's pins cannot be commented; something else the person asks in that chat before the last answer is part of the pass.

## The window of Kaby (`screens/kaby.js`, since 2026-12-26)

One window over every app of `screens/`, floating, kept on the right, or from the bottom of a phone. Every request to Kaby goes through it. An app writes no panel of its own: it calls `kaby()`.

| Call | What the person sees |
|---|---|
| `kaby()` | the chat of the app |
| `kaby({ text, skill })` | the words in the message box, after `/skill`, not sent |
| `kaby({ at, label, text, skill })` | the words above the chat, with « Note without sending » and « Ask Kaby » |
| `kaby({ at, label, text, skill, send: true })` | sent at once: only when the person has just read these words |

- `at` is `{ object, record?, field? }` (ids of the database), `{ screen: 'words' }` or `{ file: 'words' }` for what is on no record. What is sent with an `at` is a comment: it is listed, answered with `app_comment_reply`, and taken back as a whole.
- `kaby()` answers `false` where there is no chat (an older core, a page opened alone, a published app). Then the caller keeps its own way: `if (!kaby({ … })) …`.
- `side` names a line of help above the chat (`SIDES`): the way to do the same thing without a conversation.
- **The chat is DSH's.** The page draws no message. It keeps a room (`#kwc`) and says where it is with `{ kbScreenChat: { session, view, show, x, y, w, h }, room: 'kaby' }`; `ScreenFrame` (`client.js`) draws `chat.Chat` there. The room of a ticket is the other one, without `room`: both can be on screen, and the window is then kept on the right. The chat hides under a menu, a dialog or the Comments tab, and keeps what is being typed.
- **One session per app**, `POST /comment { op: 'open', app, name }`: made at the first opening, kept in `comments.json` (`apps`), started in `kybernos-db/apps` and not in a checkout, made again when it was archived or deleted. Opening it runs no model. The session alone is told which app it is about (`appText`). `modules/kept-chat.mjs` is shared with the chat of a ticket.
- An app needs `<script src="kaby.js"></script>` just before `comment.js`, and `chat=1` in its address, which `screensUrl` adds.
- « Import » opens it with the skill `app-import`; « Add a rule » with a sentence to complete (Kaby answers with `rule_draft`, a draft the person switches on); an idea on a record with the words ready to read.
- **An app without a database** (`ALONE` in `screen-comments.mjs`, `KALONE` in `kaby.js`: Skills) has the chat and no comments. « Pick a part of the screen » then puts the part and the words in the message box.

## Live orders (`live/`, since 2026-12-12)

An app another piece of software fills **by API, by the second, with no model in the way** (lot 8, design 3). « New app » › « Live orders » installs the `live-orders` module
(`modules/live-orders.json`: tables Orders and Calls to the shop) into the business base and makes one **feed**: a public address and a secret.

- **In.** `POST /kybernos-db/feed?id=fd_…` is public by design (the shop calls it from another machine, `auth: 'anonymous'`). Its fence is the feed's secret in `x-hook-secret`, or the
  shop's own signature over the raw body with the key the person pasted (Shopify `x-shopify-hmac-sha256`, WooCommerce `x-wc-webhook-signature`, Stripe `stripe-signature` within five
  minutes). Order of the checks: feed 404, size 413 (256 KB), sender 401, paused 409, rate 429 (600 a minute), then JSON 400 and shape 422. `live/core.mjs` turns each shop's body into
  values (no mapping to configure); one row per order number (the same order again updates it; a status the shop says nothing about is left as the person set it); the customer is the
  base's contact with that e-mail, made when there is none. Every write is journalled as `feed:<id>`.
- **Out.** Once a second, the journal of the orders table is read after the last step seen: an order that becomes « shipped » by anyone but the feed (the person, Kaby, a member) calls
  the shop once, `POST` to the address the person gave (https, or http to this computer), signed `x-kybernos-signature: sha256=<hmac of the body with the feed's secret>`, with an optional
  bearer token; three tries; each call is a row of « Calls to the shop » (Delivered, Failed with the status, or Not set up).
- **Real time.** `GET /kybernos-db/stream?db=` (signed-in, Server-Sent Events) sends `change` when the db's fingerprint moves (checked every 250 ms, whoever wrote, another process
  included). The page opens it for the app on screen and reads again; the 3 s poll stays as the net. A new order shows in about 0.1 s on the sandbox.
- **The page.** A strip over the orders (live or paused, today's count and total, the last order), « Feed settings » (the address to copy, the shop's steps, its key, the call back
  address and token, a test order through the very public path, the last events), and **moving an order by hand**: on a live table only, a board card can be dragged to another
  status column, and the drawer has the same as buttons (the keyboard's way). This is the one hand edit of the Apps page, decided with design 3.
- **Kept where.** `<DSH home>/kybernos/kybernos-db/live-feeds.json` (0600). The secret, the shop's key and the token are in no answer but `GET /kybernos-db/live-secret` (signed-in, the secret alone).

Not yet: a feed into a **published** app (refused with 409: the hosted copy is the truth), the cloud computer's own public address for it (the route works on any DSH; reaching it from
the internet is the server's routing), a shop-specific call back (Shopify fulfilment, WooCommerce status: today one signed generic POST), a currency per order (the module's money field is EUR).

Tests: `test-live.mjs` (the shapes, the signatures, the feed over a real base, the call back, the routes over a real HTTP server, the stream under a second) and, on a sandbox,
`node scripts/check-live-orders-live.mjs [--shots <dir>]` (the person, a real test shop with Shopify signatures, and Kaby's write path, in the real GUI).

## A whole list of a connected app (`import_source`)

`import_source` reads every page of a read action through the connector seam and writes a prepared file in `<DSH home>/kybernos/imports/` (mode 0600), the one `records_import` loads.
The rows never pass through the conversation: the answer holds counts, column titles and a fingerprint. It writes nothing in a table and nothing in the app.
Only the actions listed in `SOURCES` (`agent/import-source.mjs`) may run, with the arguments listed there, and only for an administrator.
It fails closed: a page in error, a cursor that loops, a record seen twice, a total that does not match or a full last page without a total leaves no file.

The id of a linked record is loaded as text. `import_links_plan` (`agent/import-links.mjs`) then compares those ids with the ones the other table holds, and answers the certain links as `updates` for `records_update`.
It writes nothing itself; a missing, shared or conflicting id is counted and left out. Test of the whole path: `test-import-links.mjs`.

## Live links (`live/links*.mjs`, since 2026-12-12)

The generic way to keep a table in step with **another app**: Shopify, WooCommerce, HubSpot, an ERP, a CRM, anything a connector reaches. The person never types a webhook,
a key or a path: « Connect live to another app… » (the table's menu) or « Connect another app » (New app) opens a chat with Kaby and the `live-link` skill
(`skills/live-link/SKILL.md`, seeded into the DSH home). Kaby finds the connector's tools, reads a sample, designs or picks the table, then:

- `live_link_test` reads once through the link and writes nothing (the first rows as the table would get them);
- `live_link_save` saves it, after the person approves a card that says what is read, how often and what is sent back;
- `live_link_list`, `live_link_remove`.

A link (`<DSH home>/kybernos/kybernos-db/live-links.json`, mode 0600, no secret in it) is `{ app, read: { tool, args, list }, key: { from, to }, map, defaults, every, back }`.
The host runs it with **no model**: every `every` seconds (30 to 86 400, 60 by default) it calls `read.tool` through the connector seam, writes the new rows (with `defaults`)
and only the changed values of the known ones (matched by `key`), as `link:<id>`. A rule of `back` calls a tool of the other app when a person or Kaby sets a choice field
to an option here (`{{field}}` in its args is the record's value); the link's own writes never call back. A failing read waits twice as long each time (an hour at most) and
says why on the table's strip (« Connected to … », last read, Read now, Pause, Change with Kaby).

The connector is the Composio bundle's seam `globalThis[Symbol.for('kybernos.connectorCall')]` = `(toolSlug, args) => { ok, data, error }`: one tool through the Composio
MCP's `COMPOSIO_MULTI_EXECUTE_TOOL`, the key resolved at each call and never handed out. Without it the link waits and says so.
Tests: `test-links.mjs` (the link rules, the reads, the call back, the back-off, Kaby's tools and card, the seam's answer read right).

Not yet: a real store or CRM behind it (the seam is proven with a stubbed MCP answer); an app's own push (a Composio trigger) for instant rows; API connectors from an
OpenAPI spec as the connector (Composio only today).

## E-signature (`esign/`, since 2026-12-23)

A **simple** electronic signature (eIDAS), made on this computer; the design is `docs/etudes/2026-12-23-signatures-spec.md`. The evidence store (`store.mjs`, its own SQLite file, 0600) is the truth;
the `signature_requests` table is its mirror, kept in step by an outbox, and holds a copy of the original and, at the end, the signed copy (read like any file of a row, behind the signed session).

- **The owner's screen** (`page/owner.mjs`, read by the Apps page when that table is opened; « New app » › « E-signatures » turns the module on): add a PDF, say who signs (a contact, or a name), put
  the places on the pages, read the summary, approve. The approval carries the digest of what was shown; a draft that moved since is refused. The links come back once, one per signer, and never stand
  in the page as text; a lost one is replaced by a new one, which kills it. Nothing is e-mailed.
- **Kaby** has two tools (`agent/esign-tools.mjs`): `signature_draft` (a PDF of the chat's folder, the signers, places if it knows them) and `signature_status`. No tool sends, renews, opens a link or
  signs, and what they answer holds no link, no e-mail, no value. The first draft asks before the module goes into the base.
- **Each signer's copy.** Signing gives a second key (`#c=…`), good for one thing: the sealed copy, once everybody has signed and for thirty days. The token that signed stays spent.

- **The signing page** (`page/`, routes in `sign-routes.mjs`) is the only part with no DSH session. The link is **local**: loopback peer, loopback Host, this page's own Origin; a trusted public
  name, a proxy and the phone link are refused. The token stands after the `#` of the link, so no request line carries it; the page takes it out of the address bar, keeps it in memory and sends it in a
  header. Unknown, expired and used tokens get one answer. Limits a minute and an address: 120 calls, 20 refused tokens, 10 signatures; 128 KB a body.
- **Signing.** Consent and a signature (typed, or drawn as points, never a picture) are required, and so is every field. The date is the host's, in UTC. The host re-checks the evidence, stamps the PDF
  (`pdf.mjs`), adds a certificate in English and French with the exact record attached (`certificate.json`), seals it with this installation's key, and the mirror row gets the signed copy in the same
  write as its status. A signer with no box in the document has their ink on the certificate.
- **Limits.** The built-in PDF fonts write Latin letters: any other typed value is refused before signing (a drawing always works), and the certificate prints « ? » for a letter it lacks. A PDF that needs a password
  is refused at creation, and so is one that already carries a digital signature or a time stamp: pdf-lib writes the whole file again, which would always break it. A signed copy over 25 MB stays in the evidence store and is not attached to the row.

Tests: `test-esign.mjs`, `test-signatures.mjs`, `test-signing.mjs`, `test-esign-owner.mjs`. To look at it on invented data, each on its own server and throw-away folder:
`node scripts/preview-signing-page.mjs` (the signer) and `KB_REACT=<folder> node scripts/preview-signatures-owner.mjs` (the owner). `scripts/check-signing-page.mjs` and
`scripts/check-signatures-owner.mjs` click and measure the same previews in a headless Chrome.

## Putting away and deleting

A table, or a whole database (an « app »), is **archived** before it can go: `db.archiveObject(key, by)` / `db.restoreObject(key, by)` and `db.archive(by)` / `db.unarchive()`. An archived
table keeps its records and its history, leaves `db.objects()` (`{ all: true }` lists it with `archived: { by, at }`) and takes no write until it is restored (code `archived`); an archived
database does the same for every table, is flagged in `registry.list()` and `db.info()`, and is no target for a call that names none. Deleting for good is a second step and only works on what is
archived: `db.deleteObject(key, by)` drops the table, its records and history, its views and the files only it held, and **cuts the link fields that pointed at it** from the other tables (their
column, their place in the views, their values in the journal; an update that only touched such a link leaves the history, and `rev` and the stamps follow), so `verify()` stays true.
`registry.remove(id)` removes an archived database's folder, attachments included; `service.remove(id)` also closes it and asks the host's `ports.published(id)` whether the app is still published.

Rights: `can()` has `schema.archive` (Kaby asks the person, with a card) and `schema.delete` (the person's alone, Kaby is refused). The agent has `db_archive` and `db_restore` (restore is free); it has
no tool to delete for good, by design.

## Profiles and the door

An app can carry **profiles**, the rules a team member works under once it is shared (`core/profiles.mjs`, kept in the app's own catalogue by `db.setProfiles(list, by)` / `db.profiles()`, so the page, the agent and the hosted app read the same data;
a template ships them as `profiles` in `db/<id>.json`). A profile is `{ id, label, grants }` and a grant is `{ object, do, fields? }`: additive and **default-deny**, a table only where it has a grant, `do` a list of `read`, `create`, `update`
(**`delete` is not a verb**: a member never deletes, restores or changes the structure, whatever a profile says), `fields` mapping a field to `hidden`, `read` or `write`. A `normal` field follows the grant, a `personal` one is hidden until
named, a `sensitive` or `secret` one is always hidden. The owner is built in (`owner` is a reserved id). The e-commerce template ships **Team member**: reads and edits orders, notes and contacts (email read-only, nothing deleted), reads
products and edits their stock.

`can(actor, action, resource)` answers for a member too (`{ kind: 'member', role, profile }`, `resource.object`, `resource.field`); `api.as(actor)` is the door that asks it **on every call**: the owner gets the door the page uses, a member
gets lists without the tables they have no grant for and without any hidden field, writes refused field by field (`forbidden`, with the reason) and journalled as `member:<id>`, no view, no archive, no delete; anything else gets a door that refuses
everything. The profile is read from the app by the member's role, never from the request. `test-door.mjs` is the rights matrix over a real db built from the e-commerce template; `vectors/rights.json` holds the shared cases for any other implementation.

## Who made a change (`core/sign.mjs`, since 2026-12-22)

`by` in the journal says which door a write came through (`person`, `agent`, `member:<id>`, `feed:<id>`) and its meaning has not moved. Beside it, `journal()` gives a `sign`: the agent (`{ id, name }`), the
person who acted or the agent works for, where it came from (`page`, `chat`, `automation`, `assistant`), the reason, the call it was part of (`batch`), the agent's session, the chat at the top and the automation.

- **An agent does not choose its name.** `agent/signer.mjs` reads it from the engine's session: `main` for the chat's own agent, and for a sub-agent the name its lead gave it. `reason` is the one thing an
  agent says itself (an optional parameter of `records_create`, `_update`, `_import`, `_delete` and `_restore`): a claim, to be shown as such.
- **The person at the page** is the account of this computer on its own address (loopback). On a cloud computer Kybernos Gate says who it is, signed (`page-person.mjs`); when nobody says, the person is left out.
- **Kept apart**, in the table `op_signs`, made by the first signed write and in the same transaction as the change. The format of the file stays 1: an older Kybernos opens it and leaves the table alone.
- **It travels with the file**, like the journal: an app that is moved or published takes the names and reasons already recorded with it.
- **Not signed yet:** changes of structure, modules, feeds and links, raw SQL (its `by` is `sql`), and the rows of a published app, whose writes happen on the hosted side.
- **Not a wall against an agent that has a shell:** it can write in the file itself. The signature says who used the tools and the page.

## The Journal (`history.mjs`, since 2026-12-22)

A tab of every app, and « History » in a row's drawer: who did what, for whom, from where, why, each value before and after. `GET /kybernos-db/journal` answers it newest first
(`{ db, object?, record?, linked?, who?, days?, q?, batch?, before?, limit? }`; `linked` tells the history of a row with that of the rows that point at it); the filters run on the host, so they cover the whole journal and not the page on screen. More than three changes of one call are three lines and a count.

- **Undo is one more change** (`POST /kybernos-db/undo { db, id }`), signed by who asked, with `undoes`. It goes through the ordinary write of that person's door, so it needs the same rights. It is refused
  (`changed`) when a field it would put back has moved since, or when anything came after a row was added, deleted or restored.
- **A member** gets the tables their profile reads and the fields it sees; a change made only of hidden fields is not listed.
- **A secret** is never sent, old values included. **After 12 months** a line keeps who, when and what: its values are no longer sent and it cannot be undone. They are still in the file, because
  `verify()` replays them: erasing them needs a new starting point for the journal, and is not built yet.
- A **published** app shows the journal of its mirror, without Undo.

## Moving an app (`remote/`)

The hosted team space (`packages/kybernos-webapp-creator/templates/tables`) and the computer that owns an app speak through three small modules that do not depend on either side. They are vendored into the hosted app with the door (`scripts/build-tables-app.mjs` lists them), and the DSH side reads the same files.

- **`remote/token.mjs`** (pure, `node:crypto` only): signed, expiring tokens (`signToken`, `verifyToken`: the kind is inside the MAC, the signature is checked in constant time before the claims are read) and the **owner's API token**, `mintOwnerApiToken` / `verifyOwnerApiToken`: kind `owner-api`, signed with the space's boot key, issue time inside, five minutes at most (the verifier checks the lifetime the token claims, so a token minted for an hour is refused). `bearerOf(header)` reads an `Authorization` header. The team space used to carry its own copy; there is one now.
- **`remote/bundle.mjs`** (pure: Buffers in and out): one binary container for a whole app. `encodeBundle({ db: { id, name, fingerprint, bytes }, blobs: [{ hash, bytes }] })` and `decodeBundle(bytes, { maxBytes })`, `checkManifest(manifest)` for the same rules on a manifest that arrives alone. Layout: the magic `KBAPPBND`, the format (1), the manifest's length, the manifest (JSON: `format`, `db: { id, name, size, sha256 }`, `fingerprint`, `blobs: [{ hash, size }]` in ascending order of hash), the SQLite file, then each attachment. The reader trusts nothing: every key of the manifest, the sizes against the bytes actually there (short and long are both refused), the SQLite header, every hash recomputed and compared, a cap on the whole (256 MiB unless the caller says otherwise); a name or a path never comes from the input (an attachment is named by the SHA-256 of what it holds, a db by its ULID). Answers are `{ ok: true, … }` or `{ ok: false, code, message }`.
- **`remote/snapshot.mjs`** (disk, `node:sqlite`): `snapshotDb({ db, tmpDir })` takes a consistent copy of a **live** db with SQLite itself (`db.backup(file)` is `VACUUM INTO`: it reads through the WAL while writers carry on, and never copies a file that is being written) and, in the same synchronous stretch, the fingerprint and the list of attachments the rows hold, so they describe one moment; `manifestOf` and `bundleOf` make the manifest and the whole bundle of it. `stageBundle({ decoded, tmpRoot })` lays a decoded bundle out as `<tmpRoot>/in-xxxx/<db id>/{db.sqlite, blobs/}` and proves it (SQLite's quick check, it opens as a Kybernos db no newer than this one, and its id, name and fingerprint are the manifest's); the caller moves the folder into place with one `rename`.

Two small additions to the store serve it: `db.backup(dest)` and `db.referenced()` (the hashes of every file a record still holds, deleted records included). `test-remote.mjs` covers the three modules, with hostile bundles (truncated, an oversize header, a duplicated or unordered blob, a hash that does not match, trailing bytes, a db that is not the one the manifest names).

## Publish (`remote/`, DSH side)

Publish puts an app into a **team space**, one small web app per cloud computer of the person that holds any number of published apps. From then on the hosted copy is the truth and the folder on the computer is a read-only **mirror** of it.
The decisions are in `docs/etudes/2026-10-31-share-as-app-cadrage.md`; what the space's host has to provide is `docs/dev/apps-hosting-port.md`.

- **`remote/hosting.mjs`: the port.** The plugin never talks to a billing system or a cloud: it asks an object the host process hands over (`apply(ctx, { remote: { hosting } })`) whether Publish `available()`, `describe()`s it
  (`name`, and `orderUrl`, the `https` address that orders another computer, never built or changed here), lists the person's `hosts()` (id, name, state, region, `alwaysOn`, `shared`; read when the dialog opens, never on a state read; none is a
  valid answer) and asks `ensureSpace({ host })` for the space on the one they chose (`{ id, url, bootKey }`). **The default is "not available"**: a product with no hosting shows no Publish button. `alwaysOn` is the only source of the
  words « always on », and only when it is `true`. `envHosting(env)` is a development adapter (`KYBERNOS_DB_SPACE_URL`, `KYBERNOS_DB_SPACE_KEY`, optionally `KYBERNOS_DB_ORDER_URL`, read once at start, never from a request) that lists
  that one space as the one computer; it is how the checks run.
- **`remote/cloud-hosting.mjs`: the real hosting.** A DSH signed in to a Kybernos account lists the person's cloud computers of the active workspace and publishes onto the chosen one through the cloud bundle's seam
  (the account token never reaches this bundle; manifest permission `account`). `available()` is « yes » only once the server answered the list, so a server that does not host web apps (or a member who may
  not publish) shows no button. Details, codes and the one known limit (one workspace at a time) are in `docs/dev/apps-hosting-port.md`.
- **`remote/registry.mjs`**: `<DSH home>/kybernos/kybernos-db/published.json` (mode 0600, written whole or not at all) holds each space (its id, origin, boot key and the id of its computer) and the apps published into it (with the computer's id and the last name and region seen for it), and the computer the last Publish used (only the default choice of the next dialog). The boot key is in no state, log, error or prompt.
- **`remote/space.mjs`**: the owner's client of a space (bundle, fingerprint, snapshot, blobs, write, upload, release, the one-time link), authenticated with a five-minute owner token minted per request from the boot key.
  Every call answers `{ ok, … }` or `{ ok: false, code, message }` and never throws; a response body is never repeated in an error.
- **`remote/mirror.mjs`**: pulls manifest → database → only the missing files, recomputes every hash and size, stages the result and swaps it in atomically; a failed pull never damages the mirror.
- **`remote/publisher.mjs`**: the one place that makes an app published. `check` (the card's facts and the computers), `publish` (onto a computer read in `hosts()` just before, else `unknown-host`; atomic: nothing is registered before the hosted copy's fingerprint matches the one sent, a failure after the upload releases it, an
  upload that cannot be released is remembered and taken out first next time), `unpublish` (pulls the hosted copy one last time, checks it is what this computer holds, releases it, deregisters; if the space cannot be reached it says so
  and offers *keep my local copy and forget the hosted one*, behind the app's typed name), `openWeb` (the ten-minute one-time link, a secret that is never kept), `refresh` and the poll (30 s, unref'd, one in flight per app, backoff up to 5 min;
  the state says `lastSync` and `syncError`), and the writes. One publish or unpublish per app at a time. An app is `hostGone` only when it could not be reached **and** a `hosts()` that succeeded no longer lists its computer
  (asked at most once a minute; a failed `hosts()` proves nothing). Moving an app is Unpublish, then Publish.
- **`remote/facade.mjs`**: what `service.resolve` hands out for a published app. Reads and `list` come from the mirror; every write, view, profile, archive, delete or structure change is refused with code `published` and a plain
  "unpublish first" message (the agent's approval gate does not even ask). A row write (create, update, delete, restore, upload) goes to the web app as the owner and is awaited, and the mirror is refreshed before the answer returns.
  `api.mjs` stays synchronous; `routes.mjs` forwards `write` and `upload` for a published app and mounts five more routes only when a publisher exists: `GET publish-check`, `POST publish`, `POST unpublish`, `POST open-web`, `POST refresh`.
  `GET state` gains `hosting` (`{ available, name }`) and, per app, `published: { slug, url, since, lastSync, syncError, host: { id, name, region } | null, hostGone } | null`.

Tests: `test-publish.mjs` (the publisher, the mirror, the facade and the routes against an in-memory space, `lib-space-test.mjs`, with failures made on purpose) and `scripts/check-publish.mjs` (the same against the real hosted app
built from `templates/tables`, booted on a free port: publish, member writes, files, the poll, a killed and restarted server, a simulated restart of DSH, Unpublish and the forget path, and a scan of everything it printed for the key).

## What is not here yet

Removing a single field or renaming an object or a field, and changing a field's type (only adding is possible), creating a row from a link picker, a preview bigger than a thumbnail, dropping a folder, sync with the server beyond what Publish does (an app is written in one place at a time), row rules
(a member sees every row of a table they may read), and a way to edit profiles from the page or from Kaby (a template ships them today). For Publish: a real `hosting` that lists the person's cloud computers and starts the app on the chosen one
(until one exists nothing in the product offers Publish), moving an app from one computer to another in one step (today: Unpublish, then Publish), a way to freeze writes on the space between Unpublish's last check and its release, the journal saying `agent` for an agent's hosted writes (it says `person`), and the real
domain for the `net:` permission (a placeholder is declared). The store does not call `can()`: the door that calls the store does.
