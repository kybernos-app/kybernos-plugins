# Native business module template

Use the existing `packages/kybernos-db/screens` engine. The unit of adoption is a **render path**, not a package name. A module can expose both a native path and a separate legacy application. No new script tag, host bridge or data migration is needed for a native page.

## What to change once

| Concern | Owner | Extension |
| --- | --- | --- |
| Sidebar, folding and mobile drawer | `app.js` (`drawSide`), `screens.css` | Supply `APPS[S.app].side`. Keep optional Home routing in `PARTS.homeRoute`. |
| Kaby availability and placement | `app.js` (`moduleLauncher`, `kabySideRows`) | `PARTS.chrome.kaby` below. `kaby.js` still owns window, focus, selection and drafts. |
| Heading, icon, count, breadcrumb, status, trailing controls | `app.js` (`moduleHeader`) | Pass plain text for `title`, `parentTitle` and `count`. Omit a count with `null` or an empty string; zero is meaningful. |
| View chooser, refresh, list actions | `app.js` (`listHead`) | `PARTS.tools`, `chrome.more` and `chrome.primary`. |
| Filters, chips, summaries, list totals | `smart.js`, `smart.css` | Configure smart fields, pins and `PARTS.bar`; preserve the filtering state. |
| Home, record and custom content | `homeBody`, `formBody`, `PARTS.pages` | Supply board blocks, field renderers and domain content, not a duplicate frame. |

The engine creates one `PARTS` object per screen frame. Register options in the owning module's startup or inside its active app check, before the first draw. Do not assign global options unconditionally in a script shared by multiple modules. Do not move or replace launcher DOM after rendering.

```js
// A host-backed list with a single domain action, not the database import menu.
PARTS.chrome = {
  kaby: 'host', more: false,
  primary: d => addActionFor(d.key),
  actions: kind => kind === 'home' ? editHomeButton() : '',
};
// Custom content still inherits the title and mobile navigation.
PARTS.pages.summary = () => moduleHeader({ icon: 'list', title: summaryLabel(), count: rows().length }) + summaryBody();
```

- `primary(d)` replaces the default Add/Import pair. Return `''` to hide it. Omission inherits the pair. `more: false` hides only the standard list overflow menu.
- `actions(kind)` prepends controls to `home`, `list` (including reports), `record` or `page`. A side peek renders both a list and a record. Use `menu: false` for an embedded detail without its own menu. Only trusted, local control builders may supply `actions`, `leading` or `status` markup. Escape values within those builders. Never pass row data as markup or use UI visibility as authorization.
- Default launcher: a labelled row for a database with chat, otherwise the existing compact comment control. `host` requires the host and supports a module without a database. `comments` keeps a labelled comment picker when standalone. `none` hides the launcher. Labelled rows follow visible Home, or lead when Home is absent. Chat capability is checked separately; no mode grants access or submits anything.

## Adoption and remaining work

1. Native lists, reports, Home and records inherit by default. Products, Agents, Approvals and the host-backed app kit now declare their controls. Domain pages include Team, Supply, Vault, Workspaces, Creations, Providers, Computers, Publishing and Rules. This is source coverage, not a claim that every route was opened.
2. Next, remove residual post-render action adjustments in Notes, Skills, Memory and Rights. Preserve read-only behavior, empty states and keyboard actions with individual case tests. Keep the visual page editor's own editing controls separate.
3. Then adapt the standalone CRM and the older Sales view to the same contract. Their renderers, the launcher, and Settings do not automatically inherit this JavaScript. Avoid copying CSS as a substitute for shared behavior.

## Regression checks

Run `node packages/kybernos-db/test-harmony-business.mjs` (REC-CLI-08) and `node packages/kybernos-db/test-kaby-window.mjs` (REC-CLI-10). The first exercises native builders, three adapters and negative fixtures for duplicate standard headers and launcher selectors. The second covers selection and focus. A source scan cannot detect every dynamically assembled replacement. Check the real route in the isolated sandbox, including no host, phone, dark mode and localized text, following `docs/tests/module-template-strategy.md`. A fresh grouped gate remains mandatory before integration.
