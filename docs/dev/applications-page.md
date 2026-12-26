# The Applications page

The page behind the **Applications** row (`state.view === 'applications'`), arranged by the person like the home screen of a phone: apps where they want them, empty cells kept, several
pages, folders, a bottom bar, a background, widgets. The phone keeps a layout of its own. « Toutes » lists every app whatever the layout: removing an app from the page never removes the app.

| File (`packages/kybernos-plugin/`) | What it does |
|---|---|
| `client.js`, `KbLauncher` | gathers the apps (the core's cards, the plugins' tiles, the pinned apps, the mock-ups), opens them, draws « Toutes » |
| `launcher/home.js`, `home.css` | the page itself: drawing, dragging, keyboard, editing. Loaded on demand; when it cannot load, the page falls back to « Toutes » |
| `launcher-layout.mjs` | the pure part: 8 columns (4 on a phone) by 6 rows, place, push, folders, sizes. No I/O; tests in `test-launcher-layout.mjs` |
| `launcher-store.mjs` | the host: `GET`/`POST /kybernos/launcher`, `/kybernos/launcher/photo`, the file `<DSH home>/kybernos/launcher/layout.json`, 20 steps of undo, Kaby's tool `arrange_applications` |
| `launcher/demos.js`, `launcher/demo/` | the mock-ups of the modules that are not built |

Two windows: a save names the revision it started from; an older one is refused and the page reads again.

## An app on the page

Its id is stable: `core:<n>` (a card of `kbLauncherCards`), `tile:<id>` (a plugin's tile), `pin:<id>` (a pinned app), `demo:<id>` (a mock-up). A layout that names an app that is gone
keeps its place without drawing it; a new app takes the first free cell.

A plugin adds its tile through `window.__KB_LAUNCHER__.register({ id, label: { en, fr }, art, group, order, ready, open, plan?, install? })`. `art` is a name of `kbLauncherArt`; `ready` answers false when
the module has no data yet (the tile then says « To create »). For a shipped module the plugin can answer `'install'` instead: the tile says « Install », `plan()` gives what the install would add (the
modules it needs included, `{ ok: true, adds: [{ id, name: { en, fr } }] }`), the page asks the person to confirm, then calls `install()` and opens the module. With `over: <n>` the plugin has no tile: the card `core:<n>` opens it once `ready` answers true, and what it always opened until then (Creative Studio: the
video editor alone, then the app).

## One module, one page

A tile opens its module **alone**: no other module shown as a tab. The Tables plugin declares its modules in `MODULES` (`packages/kybernos-db/client.js`): Products (with variants), Sales (orders, promotional prices),
Inventory (stock, movements), Real estate agency (id `properties`: properties, lettings, sales), ALM (id `issues`: test runs, bugs, test cases, versions, fix campaigns), Journal, each with the tables it shows. The data stays in one base: a module only says
what is shown where. The page keeps the way to the whole app (« See the whole app ») and, when several apps hold the module, the choice of the app.
Contacts have one screen, the CRM: when the CRM is linked to an app and present in the menu, that app's Contacts tab opens the CRM (`window.__KB_OPEN__.crm`).
The CRM's menu is Dashboard, Contacts, Companies, Activities, Inbox. A contact's sheet lists what the other modules hold about it (its orders, its lettings) and opens a row there
(`window.__KB_TABLES__.openRow`). Its history (« Changes ») is a tile of its dashboard: the Journal has the changes of the contacts and activities, not the syncs nor what a CRM without a base writes.

## What every module has at the top

One header, whatever the plugin that draws it: the way home (nine dots), the title, then « Ask Kaby » and « ⋯ » at the right. Under it one bar: search, favourites, view switch,
filters and sort at the left; the page's own buttons at the right (`KbToolbar` with `page: true`; `viewSwitch` and `tools` take the saved views and the filters of a table).

The core gives the shared parts as `window.__KB_MODULE__ = { Home, Actions, kaby }`:

- `Home`: the nine dots; opens this page. A header draws it first in its title row, and draws its own arrow only when it is missing (an older core).
- `Actions({ id, title, target })`: « Ask Kaby », at the end of the header of a page that has no table. `target` is a React ref: an element, or the frame of an app; without it, the page that holds the header.
- `kaby()`: a promise of the parts of the mode (`Button`, `Side`, `Bubble`), for a module that keeps threads of its own (the tables).
  `[data-kb-uncommented]` marks what must keep working while commenting (the header, the list of remarks).

« Ask Kaby » is one button and one mode everywhere, the one of the HTML pages (kybernos-maquettes): press it (or C) and a panel opens beside the page, a sheet at the bottom under 900 px. Write there for
the whole page, or click something and write there; « Send to Kaby » is ticked, without it the words stay a note. Kaby answers in the threads of the panel. « Done », C or Escape to leave.
The box and the threads are `window.__KB_KABY_MODE__`, given by kybernos-maquettes; while that plugin is off, the words open a chat instead. A screen's threads are kept by kybernos-maquettes under
`s-<hash>` (`openScreen`), and its first comment opens a chat, where the next ones go. A table's are kept by kybernos-db, on the row itself, with Undo. In a frame we write ourselves
(`srcdoc`) `FRAME_AGENT` names the thing that was clicked; in an app on its own server only the place of the click is known.

The CRM wears the colours of the chosen theme: the page around it sends them (`tokens` of the `kb-theme` message).
A mock-up wears them too, also when they change while it is open (`kbWear`), and its own title, back arrow and « Comment » are hidden (`worn` in `launcher/demos.js`). A new mock-up lands on the page of the others.

## Widgets

`GET /kybernos-adaptive-ui/faces` (`snapshot.mjs`) answers the kept widgets and the theme's, already drawn as HTML with their values escaped. Three sizes: 2x2, 4x2, 4x4.
The widgets of the Dashboards page are not offered here yet.

## Mock-ups

A module that is not built has an entry in `DEMOS` and a page in `launcher/demo/`. It sits on a page of its own, says « Mock-up » and that nothing is saved, and runs in a sandboxed frame
(`allow-scripts` only, no network, no storage). When the module is built, delete its entry and its page, and declare its tile.
