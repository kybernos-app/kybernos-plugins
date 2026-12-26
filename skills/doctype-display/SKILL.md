---
name: doctype-display
description: Build or check an offline Kybernos DocType prototype using the actual ALM list, preview, record, views and Settings theme. Use for CRM or other modules, not database changes.
---

# DocType display

1. Locate `packages/kybernos-db/screens` in the target checkout. Stop if unavailable. Identify the reference revision and separate existing schema fields from proposed ones. Use fictional rows. Never connect the prototype to user data.
2. Start from `index.html` with its exact body shell. Inline the full `screens.css` in one style tag, replacing font URLs with the corresponding bundled data URLs. Preserve notices. Inline scripts in original order as `<script data-source="app.js">` etc. Disable host calls, sync, persistence and live startup in the model/bootstrap only. Block network with CSP. Do not fork the renderer.
3. Use `model.js` → `LAY`, `tableOf`, `toRow`, `BYKEY`, `DT` and `side`. Define title, columns, quick filters, sections and links; resolve links by ID after registering all tables. Supply module metadata instead of starting the ALM-only loader. Use initial `go({dt:…,view:'list'})`, never a permanent detail panel. Keep native preview → full form, related records, history, sidebar, filters and applicable views. Add actions with native buttons and dialogs, not a second toolbar.
4. Keep `theme()` and `watchDocTheme()` from `comment.js` and inline this skill's `scripts/theme.js` once after them. Same-origin screens inherit Settings. Isolated previews ask the parent for five colors and listen for mode changes; older hosts may only send the mode. Standalone files follow the system. Never change settings or relax the sandbox.
5. From this folder, run `node scripts/check.mjs /path/to/prototype.html /path/to/kybernos-plugins` and `node --test scripts/test-check.mjs` (Node 22+). A mismatch means rebuild from source, not loosen the check. This checks source inclusion, not runtime behavior or security.
6. Open the file offline. Check zero network requests, errors and broken resources. Exercise list → preview → full record → relation, filter/reset, creation, cancel, comments and module actions. Inspect screenshots at 1360, 520 and 390 px, light and dark. In a same-origin test frame change the host background, accent and dark flag without reload and compare computed colors. Report simulated vs actual host verification separately.

## Shared displays

Keep `display.js` before `app.js`. These are presentation options, not storage types. On a trusted screen definition use `d.displays = {score: value => ({kind:'Progress', value})}`. Return null for native rendering. For titles, record decorations and composed cells call `docDisplay(kind, value, options)` directly from trusted code. Keep the visible name, native form controls, sort and filter values. Never expose a protected field, evaluate saved expressions or fetch a remote portrait.

- Avatar: name and optional `photo` (local raster data URL); Logo: name and optional `path` (32-unit SVG path). Use `record`, `compact` or `inline` for sizing. Missing art uses initials.
- Temperature: localized label and `level` (hot, warm, cold); keep the text as well as color.
- Progress: 0–100; Sparkline: 2–256 chronological numbers; Trend: current number and `previous`. Label units and period outside the graphic. Do not invent missing history. Check zero, missing, flat and declining series.

Optional measurement: only with consent append `--count-in DIR` pointing to an existing private local directory. One new file per passing check, UTC date and random suffix only; no data or network. Agree retention first. Exit 2 means counting failed; do not retry automatically. Missing coverage does not mean zero usage.
