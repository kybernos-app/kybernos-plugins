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

A plugin adds its tile through `window.__KB_LAUNCHER__.register({ id, label: { en, fr }, art, group, order, ready, open })`. `art` is a name of `kbLauncherArt`; `ready` answers false when
the module has no data yet (the tile then says « To create »).

## One module, one page

A tile opens its module **alone**: no other module shown as a tab. The Tables plugin declares its modules in `MODULES` (`packages/kybernos-db/client.js`): Products, Properties, Issue
Tracking, Journal, each with the tables it shows. The page keeps the way to the whole app (« See the whole app ») and, when several apps hold the module, the choice of the app.
Contacts have one screen, the CRM: when the CRM is linked to an app and present in the menu, that app's Contacts tab opens the CRM (`window.__KB_OPEN__.crm`).

## Widgets

`GET /kybernos-adaptive-ui/faces` (`snapshot.mjs`) answers the kept widgets and the theme's, already drawn as HTML with their values escaped. Three sizes: 2x2, 4x2, 4x4.
The widgets of the Dashboards page are not offered here yet.

## Mock-ups

A module that is not built has an entry in `DEMOS` and a page in `launcher/demo/`. It sits on a page of its own, says « Mock-up » and that nothing is saved, and runs in a sandboxed frame
(`allow-scripts` only, no network, no storage). When the module is built, delete its entry and its page, and declare its tile.
