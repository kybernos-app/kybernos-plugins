# kybernos-adaptive-ui (KabyCard)

Kaby answers with an interactive card in the chat when a picture beats a paragraph: charts, tables, comparisons,
kanban, map, planning, forms and questionnaires. Version 1.1.0-rc.1, card protocol 0.9, built for DSH 0.3.0-rc.1 and later (the DSH range is the repository's `dsh-compat.json`).

## Use it

1. Ask as usual: « Simule les ventes de lundi à mercredi : 120, 180 et 150 €. Montre uniquement une courbe. »
2. Ask for a change in plain words: « Passe cette courbe en barres. » The same card gets one new revision (KabyPatch), never a second card.
3. Pin a card to keep a dated local copy in « Mes widgets », the same in every browser that opens this computer.

## The same widgets everywhere (1.11)

- The pins (24 at most) and the presentations kept with the thumb live on the computer, in `<DSH home>/kybernos/adaptive-ui/kept.json`. Nothing goes to a server.
- Each browser keeps its own copy, so it works alone. It tells the computer what changed and takes the rest: when the app opens, after each choice, when the window comes back to the front (`src/sync.js`, `kept.mjs`).
- A browser that had its own pins before 1.11 gives them at the first opening. The later copy of a card wins. What finds no room stays in that browser, put aside.
- The order and the width of the tiles stay with each browser. Through the phone tunnel the route is refused, as for the widgets.

## Give a widget to the team (1.11)

- « Partager », under a widget Kaby made and the person kept, shows one line of text to copy. « Ajouter un widget reçu », in « Mes widgets », takes it on another computer: the shared cloud computer, or a colleague's.
- The line holds the name of the widget and what it reads (table, field and option keys, limits), never a row (`src/carry.js`). Nothing is sent by this module.
- Where it arrives it passes every check of a new widget, over the Tables of that computer: a table, a field or an option that is not there, or that is protected, refuses it, with the names of the tables (`add` in `widgets.mjs`).
- On a shared cloud computer everyone who opens it sees the same widgets, and the same presentations.
- Dated copies hold figures: they have no « Partager ».

## Buttons and full screen (1.12)

A widget of the person whose list names its `steps` can ask for `buttons`: each row gets one, which moves it to its next step in the Tables (`/kybernos-db/write`, as the person).
The person allows them once, under the widget (`op: allow`, kept as `allowed` in `widgets.json`); a widget whose table, columns or steps change, that is removed, or that arrives
from another Kybernos asks again. The row is read again before it is written, so one that moved meanwhile is left alone, and « Annuler » puts back the last ones moved since the
card opened. A theme ships no button, and the picture on a phone's home screen has none yet.

« Plein écran », or a press on the widget, opens the mini-app (`src/full.jsx`): the same definition and the same rows, up to 500, with a search and the steps as filters.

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

## Experience data (opt-in)

One box, « Aider à améliorer Kybernos », in Settings › General, unticked by default (decided 2026-12-18, after n8n's `nod`). When ticked, this browser keeps daily
totals per card type for 30 days: shown, revised, pinned, plain-text fallback, invalid card, error, widget kept or removed, and what a thumb down was about
(presentation, figures, wrong card). `src/experience.js` adds the **recipes** of the widgets the person keeps: the kinds of the fields they read, the
comparisons and the presentation. Titles, labels, table, field and option names, numbers and rows never get in: `check` refuses every word that is not in its
fixed lists. « Voir ce qui serait partagé » shows the whole body. Unticking deletes the totals.

**Sending is written and off** (`share.mjs`, `src/share.js`; the server's half is `docs/contract/experience.md` in kybernos-server, off too). It starts when both the module's setting
`experience` is true (or `KYBERNOS_EXPERIENCE_SEND=1`) and the server's `experience_enabled` is 1, after the owner approves the published notice: the one approved on 2026-12-18 covered the
counters only. A yes given before that is asked again. Then, once a day, the finished days and the new recipes go through `kybernos.cloud`; the server adds them to everyone's totals and does
not keep who sent them.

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

## Widgets the person asks for (1.6)

« Fais-moi un widget des devis sans réponse »: Kaby calls `make_widget` with what to read (figures, one chart, one list). `widgets.mjs` checks it against how the
Tables are made (`shape()` of the `kybernos.db` seam: keys, labels and types, never a row), answers what to fix when it does not fit, and keeps the recipe in
`<DSH home>/kybernos/adaptive-ui/widgets.json`. The card reads the rows like a ready view does.

- The person presses « Garder »; until then it is a draft (the last 20 are kept for the chats that show them). 24 widgets at most. « Mes widgets » lists them, the same
  in every browser of this computer, and « Retirer » takes one off without touching the Tables.
- Three sizes, kept with the widget: small (one figure), medium (figures and chart), large (everything). They are the sizes a phone or a Mac widget will use.
- A protected, secret, link or file field cannot be shown. Dates compare with today (`older_than`, `within_last`, `within_next`, in days); a chart groups by a choice or a
  text field (the eight largest, the rest as « Autres ») and counts or adds up.
- `snapshot.mjs` calculates the kept widgets on this computer and publishes them to the other modules of the host (`Symbol.for('kybernos.widgets')`): words ready to draw,
  only what each shows at its size, with the time of the reading. The panel of the Mac menu bar (kybernos-pulse) draws them.
- On the phone (`phone.mjs`, hidden unless the module's setting `phone` is true or `KYBERNOS_WIDGETS_PHONE=1`, until the phone app that reads the code is out): « Connecter mon
  téléphone » makes a key here, seals what the widgets show with it (AES-GCM) and leaves the copy with the account's shared snapshots (the seam `kybernos.snapshots` of kybernos-cloud).
  Each widget goes with what its largest size shows: on the phone there is one « Kaby » widget, whose size and content are chosen there.
  The server never has the key: it is in the code the phone scans. Sent again when the figures change, and every hour, while Kybernos runs. Stopping takes the copy down.
- `agenda` and `steps` have a button when a `url` column is in the list: « Rejoindre » for a video call, « Ouvrir » for any other page. https only.
- From the phone link the widgets show, but keeping, removing or resizing is refused: the write guard lets no phone write.

## Apps (2.0)

« Je perds le fil de mes devis »: Kaby calls `make_app` with pages over the person's own Tables. It writes no code; `apps.mjs` checks the pages against how the Tables are made and keeps
the recipe in `<DSH home>/kybernos/adaptive-ui/apps.json`. `src/app.jsx` draws it, over the whole window.

- Four kinds of page: `home` (widgets side by side), `board` (rows by step, each with a button to the next one, and « Undo »), `gallery` (pictures and prices), `form` (a page for clients,
  who leave a request). 6 pages at most, 12 Apps at most.
- Nothing exists before « Create app », where the person unticks the pages they do not want and reads what the App reads and changes. A change Kaby proposes is tried beside the App until
  « Keep » or « Undo ». An App sends no message, takes no payment, deletes nothing.
- « Publish » (`src/publish.jsx`, `src/online.js`) says page by page who opens it. The first time, the Tables go to the person's cloud computer by the Publish of kybernos-db; then the
  recipes of the pages are put online there, and the team space serves them (`kybernos-webapp-creator/templates/tables`).
  - A `form` page: « Only me » or « Everyone » (*A page open to everybody* there). Visitors see the names, prices and pictures of the table they choose from, never a row of the one that
    receives the request.
  - The others: « Only me » or « My team » (*A page for the team* there). The people invited to the web app of these Tables open them once signed in, each with the rights of their profile.
    `src/team.jsx` draws them with the same components as here (`src/pages.jsx`); `build.mjs` writes it into the template (`lib/team-draw.mjs`, `public/team.css`).
- Removing an App, or keeping a change that drops a page, takes the pages concerned offline first.

Limits: a page for the team opens to everybody invited, not to some of them by name (their profile decides what they see in it); a page for clients speaks French or English and takes no payment.

## How it works

- Host (`index.js`): adds the KabyCard contract to the system prompt (`systemPrompt.section`). `record-host.mjs` adds two tools and one route,
  for the HubSpot record (`records.mjs`: its life; `hubspot.mjs`: its fields and calls).
- Client (`client.js`, **generated**): renders `kaby-ui` fences (`conversation.chat.markdown.fence`) and a larger view in the right sidebar.
  The model's JSON is validated (`src/contract.js`); anything invalid shows as plain text. No HTML, script or URL chosen by the model runs.
- Sources: user data, tool results, demo data, and three public feeds the person switches on themselves (Kraken EUR/USD, Frankfurter, Open-Meteo).
  Actions on local records stay drafts until a separate confirmation. One HubSpot record can be changed from its card (above).

## Stored

`<DSH home>/kybernos/adaptive-ui/widgets.json` and `apps.json` (0600): the recipes of the widgets and the Apps made for the person. No figure, no row.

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
