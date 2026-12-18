# kybernos-adaptive-ui (KabyCard)

Kaby answers with an interactive card in the chat when a picture beats a paragraph: charts, tables, comparisons,
kanban, map, planning, forms and questionnaires. Version 1.1.0-rc.1, card protocol 0.9, built for DSH 0.3.0-rc.1 and later (the DSH range is the repository's `dsh-compat.json`).

## Use it

1. Ask as usual: « Simule les ventes de lundi à mercredi : 120, 180 et 150 €. Montre uniquement une courbe. »
2. Ask for a change in plain words: « Passe cette courbe en barres. » The same card gets one new revision (KabyPatch), never a second card.
3. Pin a card to keep a dated local copy in « Mes widgets ».

## Where the numbers come from (1.1)

Every card, feed and table counter carries the same badge: a coloured dot, the kind of data, then how fresh it is.

| Badge | Means |
|---|---|
| Démo · données fictives (dashed dot) | invented numbers |
| Instantané · lu il y a 2 h (blue; amber « Instantané ancien » after 24 h) | a dated one-off read |
| Compteur local · lu à l’instant (green; amber when late or paused) | a table of this computer, checked on a timer |
| En direct / Actualisé (green, pulsing) · En pause / Flux arrêté (amber) · Hors ligne (red) | a public feed |
| Indiqué par l’IA · non vérifié, non daté (amber) · Fourni par toi | numbers given in the chat |

The exact date and time (Paris) is in the badge's tooltip. Logic: `src/provenance.js` (tested), look: `src/provenance.css`.

## Usage counters (opt-in)

« Mes widgets » has an « Aider à améliorer Kybernos » box, unticked by default. When ticked, this device keeps daily totals of six
events per card type (shown, revised, pinned, plain-text fallback, invalid card, error) in its local storage, for 30 days.
No value, text, source, name or identifier can get in: `check` in `src/usage.js` refuses any other key, and `src/usage.test.js`
fails if a value slips through. Unticking deletes the totals. Nothing is sent yet: the server module that receives them comes next.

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
