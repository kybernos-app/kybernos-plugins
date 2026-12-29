# UI compact strategy — Slides, Motion, Office, Documents, Dashboards

- **unit:** From repo root run `node scripts/test-ui-compact.mjs`, `node packages/kybernos-{slides,motion,dashboards}/scripts/build.mjs --check`, `node packages/kybernos-{slides,motion,office}/test-client.mjs`, `node packages/kybernos-documents/test-documents.mjs`, `node packages/kybernos-dashboards/test-client.mjs`; all exit 0.
- **e2e:** In the local dev sandbox at 1440/390/320 px, light and dark, open each tool. Check: Slides toolbar above slide with fitting brush palette; Motion full wrapped title, actions below; Office unclipped filename and `Read only`, close/edit labels visible; Documents/Dashboards h1 22px/500 desktop, 17px/500 ≤600px, 20px/16px isolation gutter; Slides/Modeleur/Motion step arrows 30px wide unclipped; AI Routing example labels fully wrapped.
- **vision:** Read screenshots across widths/themes; confirm no clipped glyph, label or arrow, no overlap, correct heading size/weight and gutter, 30px arrows, complete wrapped AI Routing examples.
- **capture:** Save screenshots outside git per tool, width and theme, showing toolbar/slide, title/actions, Office bar, headings, step arrows and AI Routing examples.
- **maquette:** Real shipped components in the dev sandbox; no static HTML copies or extra fixtures.
- **DoD:** Unit commands exit 0; manual checks hold at every width and theme; generated clients built by package `scripts/build.mjs`, never hand-edited; no `!important`, card/widget title changes, or slide drawing changes.
