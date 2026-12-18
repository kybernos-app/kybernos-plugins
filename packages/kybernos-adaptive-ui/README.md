# kybernos-adaptive-ui (KabyCard)

Kaby answers with an interactive card in the chat when a picture beats a paragraph: charts, tables, comparisons,
kanban, map, planning, forms and questionnaires. Version 1.0.0-rc.1, card protocol 0.9, built for DSH 0.3.0-rc.1 and later (the DSH range is the repository's `dsh-compat.json`).

## Use it

1. Ask as usual: « Simule les ventes de lundi à mercredi : 120, 180 et 150 €. Montre uniquement une courbe. »
2. Ask for a change in plain words: « Passe cette courbe en barres. » The same card gets one new revision (KabyPatch), never a second card.
3. Pin a card to keep a dated local copy in « Mes widgets ».

## How it works

- Host (`index.js`): adds the KabyCard contract to the system prompt (`systemPrompt.section`), nothing else. No route, no tool.
- Client (`client.js`, **generated**): renders `kaby-ui` fences (`conversation.chat.markdown.fence`) and a larger view in the right sidebar.
  The model's JSON is validated (`src/contract.js`); anything invalid shows as plain text. No HTML, script or URL chosen by the model runs.
- Sources: user data, tool results, demo data, and three public feeds the person switches on themselves (Kraken EUR/USD, Frankfurter, Open-Meteo).
  Actions on records stay drafts until a separate confirmation.

## Stored

Pins and layout in the browser (local copies, never shared). A taught style is a `preference` note in Kaby's memory, only on an explicit yes.

## Build and test

`client.js` is built from `src/` with esbuild: never edit it by hand.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node build.mjs            # rebuilds client.js (and sales/comparison/measured.json)
node test-adaptive-ui.mjs # every node:test suite (React suites need the npm ci above)
```

Source map: `index.js` and `routing.txt` (contract sent to the model), `src/contract.js` (validation), `src/view.jsx` (rendering),
`src/board.*`, `pins.*`, `compose.js`, `presets.js`, `habits.js` (presentation and persistence), `src/sources.js`, `totals.js`,
`record-actions.*` (data and drafts).
