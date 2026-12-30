# Native business module template

Use the existing `packages/kybernos-db/screens` engine. The unit of adoption is a **render path**, not a package name. A module can expose both a native path and a separate legacy application. No new script tag, host bridge or data migration is needed for a native page.

## What to change once

| Concern | Owner | Extension |
| --- | --- | --- |
| Sidebar, folding and mobile drawer | `app.js` (`drawSide`), `screens.css` | Supply `APPS[S.app].side`. Keep optional Home routing in `PARTS.homeRoute`. |
| Kaby availability and placement | `app.js` (`moduleLauncher`, `kabySideRows`) | `PARTS.chrome.kaby` below. `kaby.js` still owns window, focus, selection and drafts. |
| Heading, icon, count, breadcrumb, status, trailing controls | `app.js` (`moduleHeader`) | Pass plain text for `title`, `parentTitle` and `count`. Omit a count with `null` or an empty string; zero is meaningful. |
| View chooser, refresh, list and empty actions | `app.js` (`listHead`, `listAdd`, `empty`) | `PARTS.tools`, `chrome.titleTools`, `chrome.refresh`, `chrome.more`, `chrome.primary`, `chrome.emptyPrimary`. |
| Filters, chips, summaries, list totals | `smart.js`, `smart.css` | Configure smart fields, pins and `PARTS.bar`; preserve the filtering state. |
| Home, record and custom content | `homeBody`, `formBody`, `PARTS.pages` | Supply board blocks, field renderers and domain content, not a duplicate frame. |

The engine creates one `PARTS` object per screen frame. Register options in the owning module's startup or inside its active app check, before the first draw. Do not assign global options unconditionally in a script shared by multiple modules. Do not move or replace launcher DOM after rendering.

```js
// A host-backed list with a single domain action, not the database import menu.
PARTS.chrome = {
  kaby: 'host', more: false,
  primary: d => addActionFor(d.key),
  emptyPrimary: () => '', // No generic Add when the list is empty or filtered out.
  actions: kind => kind === 'home' ? editHomeButton() : '',
};
// Custom content still inherits the title and mobile navigation.
PARTS.pages.summary = () => moduleHeader({ icon: 'list', title: summaryLabel(), count: rows().length }) + summaryBody();
```

- `primary(d)` replaces the default Add/Import pair. `emptyPrimary(d)` independently replaces the soft Add in a blank or filtered list. Return `''` to hide the control or `undefined` to inherit that location's default. Check **both** locations for restricted views. `PARTS.empty` still supplies extra unfiltered content; clearing filters stays independent.
- Use `listAdd(label)` for one Add, `{ split: true }` as its second argument for Add plus the existing menu, or `{ empty: true }` for a soft empty-state button. Labels are plain text, escaped centrally. `refresh` and `more` accept booleans or functions of the table evaluated on each draw; only `false` hides a button. `titleTools(d)` supplies trusted list-only controls after the title count.
- `actions(kind)` prepends controls to `home`, `list` (including reports), `record` or `page`. A side peek renders both a list and a record. Use `menu: false` for an embedded detail without its own menu. Only trusted, local control builders may supply `actions`, `leading` or `status` markup. Escape values within those builders. Never pass row data as markup or use UI visibility as authorization.
- Default launcher: a labelled row for a database with chat, otherwise the existing compact comment control. `host` requires the host and supports a module without a database. `comments` keeps a labelled comment picker when standalone. `none` hides the launcher. Labelled rows follow visible Home, or lead when Home is absent. Chat capability is checked separately; no mode grants access or submits anything.

## React and native adapters

`moduleFrameHeader` and `moduleFrameSide` in the shared block of `screens/app.js` own header structure and sidebar order. The native adapter supplies escaped text and trusted controls. The React adapter supplies plain text and elements. `node scripts/client-parts.mjs build` generates the host adapter's copy in `16b-module-frame.js` before assembling the client; do not edit the generated piece. `node scripts/test-three-frame.mjs` rejects drift. A custom Home that does not use board blocks sets `PARTS.chrome.boardHome` to `false` so ending a Kaby selection does not replace the page with a board.

Use the isolated sandbox from this checkout for the three-route journey (Python with Playwright and Chrome). If Playwright lives in the user site, export `PYTHONPATH=$(python3 -m site --user-site)` before sourcing `scripts/sandbox/env.sh`. Run `python3 scripts/check-three-frame.py /tmp/frame-proof`. The browser stubs the 120 Skills rows and a separate fleet permission scenario. It does not submit a chat, start automations, or confirm a machine action.

## Adoption and remaining work

1. Native lists, reports, Home and records inherit by default. Products, Agents, Approvals and the host-backed app kit now declare their controls. Domain pages include Team, Supply, Vault, Workspaces, Creations, Providers, Computers, Publishing and Rules. This is source coverage, not a claim that every route was opened.
2. Notes, Skills, Memory and Rights declare list and empty actions before rendering. New native modules must use these slots, not query and replace toolbar buttons. Keep record editors and form restrictions separate. The host kit still places a summary shortcut beside Refresh, and Agents and Approvals still prune generic empty controls after rendering.
3. Standalone CRM (`crmChrome` in the built-in CRM document) and the older Sales view (`tableChrome` in the database client) use local adapters. Each returns `primary` and `emptyPrimary` slots: `null` means absent, otherwise `{ id, label, disabled }` with plain text and an optional icon. Never import the native runtime into the sandbox or pass markup between frames. Native callbacks still render their own strings; do not return descriptor objects from `PARTS.chrome`.
4. CRM has one top action and no duplicate empty Add. Rules clears it; a held or not-yet-loaded base disables creation, not the Changes refresh. Classic Sales keeps `renewal` separate from New: only `canRenew` decides eligibility, and only renewal reflects installation progress. Empty tables retain Ask Kaby; filtered results retain Clear. IDs stay local to their renderer and existing handlers still own effects.

## Regression checks

Run `node packages/kybernos-db/test-harmony-business.mjs` (REC-CLI-08) and `node packages/kybernos-db/test-kaby-window.mjs` (REC-CLI-10). The first exercises native builders, header and action adapters, and negative fixtures for copied headers and DOM patches. The second covers selection and focus. A source scan cannot detect every dynamically assembled replacement. Check the real route in the isolated sandbox, including no host, phone, dark mode and localized text, following `docs/tests/module-template-strategy.md` and `docs/tests/module-actions-strategy.md`. A fresh grouped gate remains mandatory before integration.
