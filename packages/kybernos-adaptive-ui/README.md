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
fails if a value slips through. Unticking deletes the totals. Nothing is sent yet: the server module that receives them comes after
the server's module split, and only with this notice, approved by the owner on 2026-12-18, shown first:

> Si vous cochez « Aider à améliorer Kybernos », l’application envoie une fois par jour des totaux anonymes sur l’usage des cartes :
> combien sont affichées, modifiées ou épinglées, par type de carte, avec la version du plugin. Aucune valeur, aucun texte, aucun nom
> de source ou de client n’est envoyé. Ces totaux sont gardés 90 jours, puis supprimés, et effacés avec votre compte. Décocher la case
> efface aussi ce qui n’a pas encore été envoyé.

## Live feeds with a vault key (1.2)

A card can show a number read with a key of the Vault and refresh it by itself, for example a stock level or the balance of an account.
The owner says yes once, on a card that names everything (decided 2026-12-18):

1. Kaby calls `vault_feed` (kybernos-vault) with the entry, one exact GET address, where the key goes, where the number is in the answer, a rhythm
   (15 s, 30 s, 1 min or 5 min), a label and a unit. Only in the owner's own chat; never a team, Telegram, a schedule or a cloud computer.
2. The yes covers that entry, that address and that rhythm, while the card stays open, for 2 hours at most. It ends earlier on Stop,
   on « Révoquer le coffre », when the card has not been read for three rhythms (closed), or after five failures in a row.
3. The card (`feed: "vault"`, source kind `vault`) holds only the grant id. It reads `/kybernos-vault/feed` on its own host, with the
   owner's session, and gets numbers and times, never the site's answer. The request is made by Hands, and each read is in the vault's activity.

The source may also be a custom MCP connector (`mcp: {tool, arguments}`, 1.2 rc.2): one tool marked read-only by the connector, with the arguments the
owner saw. The vault checks the mark after the yes and before it gives the grant; a tool that writes, or says nothing, is refused and never called.

An ended feed says why (« 2 h écoulées », « carte fermée »…) and asks Kaby for a new yes; nothing restarts on its own.

## Change one HubSpot record (1.3)

« Montre-moi la fiche de l’opportunité Atelier Nacre » opens one deal, contact or company of the person's HubSpot in a card. They change values in the
card, see before and after, ask for the write, then approve it apart.

1. `hubspot_record` reads the record through the connector seam of kybernos-composio and returns a card, ready to copy, that holds a handle (`Record`, source kind
   `connector`), never a value. The card reads the values on `/kybernos-adaptive-ui/record`, with the owner's session.
2. The card prepares the change on the host (closed list of fields, checked values) and sends one chat message with a one-time number.
   `hubspot_apply` takes that number only: the model cannot change what is written.
3. The host reads the record again, asks the engine's own approval (record, fields, before and after), reads it once more, writes once, then reads to
   verify. A shown field that changed in between stops everything: nothing is written and the draft is kept. Putting the old values back takes the same road.

Fields: deal stage, amount, close date and owner; contact first name, last name, email, phone and job title; company name, phone and city.
Own chat only: never a sub-agent, an outside task or a schedule. Handles live in memory: a restart forgets them and the card says so.
Limits: HubSpot has no conditional write, so a change in the instant between the last read and the write is not seen. Only shown fields are compared,
not the ones HubSpot recalculates by itself. A write whose answer is lost is never sent again: the card says whether it could be verified.

## Ready views of a trade (1.5)

A theme can bring ready cards (`views/<id>.json`, point `kybernos/adaptive-ui#view`, owned by `views.mjs`). The online shop, the estate agency and the
recruitment firm bring three each. Kaby reads their names and gets the exact
block from the tool `show_business_view`; it never sees a figure. The card reads the person's Tables by itself
(`src/trade.js` counts, `src/trade-store.js` reads), again every minute while the page is visible.

- Rows that came with the theme and that nobody changed are named « Données d'exemple »; with some real rows the card says how many are examples. No table, no
  row, a removed field or a removed theme is said in words, never shown as a zero.
- Thumb up keeps the presentation on screen for the next time, a second press forgets it. Thumb down asks what is wrong: the presentation (another one is shown
  at once), the figures or the card (a fixed sentence is sent to Kaby). Without a thumb nothing is kept.
- « Mes widgets » lists the views not added yet. Nothing is added without a press.

Limits: no restaurant theme yet; the card speaks French like the rest of this module; a table over 50,000 rows is counted on its first rows, and the card says so.

## How it works

- Host (`index.js`): adds the KabyCard contract to the system prompt (`systemPrompt.section`). `record-host.mjs` adds two tools and one route,
  for the HubSpot record (`records.mjs`: its life; `hubspot.mjs`: its fields and calls).
- Client (`client.js`, **generated**): renders `kaby-ui` fences (`conversation.chat.markdown.fence`) and a larger view in the right sidebar.
  The model's JSON is validated (`src/contract.js`); anything invalid shows as plain text. No HTML, script or URL chosen by the model runs.
- Sources: user data, tool results, demo data, and three public feeds the person switches on themselves (Kraken EUR/USD, Frankfurter, Open-Meteo).
  Actions on local records stay drafts until a separate confirmation. One HubSpot record can be changed from its card (above).

## Stored

`kybernos-adaptive-ui:views:v1` (this browser): the presentation kept for a trade view, its id and one word. Never sent anywhere.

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
