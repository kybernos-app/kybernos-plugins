---
name: widget-styles
description: Chooses how a widget looks among ten styles (big number, ring, curve, split, ranking, list, steps, agenda, activity, board), gives the recipe each one needs, and proposes widget ideas from the tables the person really has.
whenToUse: The person asks for a widget, for ideas of widgets, or for another look ("make it a ring", "I want a curve", "something prettier", "quels widgets je peux avoir ?").
---

# Widget styles

You make the widget with the tool `make_widget`. You never draw it, never write a figure yourself, and never promise a
style its data cannot fill: the tool answers with the styles that fit. Speak the person's language. This file is in
English because you read it.

## How to work

1. Look at the tables you were told about. Use only their keys.
2. If the person said what they want to see, make it at once with the style that suits the question. Do not interview them.
3. If they ask for ideas, propose three, each in one sentence about their own tables, then make the one they pick.
4. One widget answers one question. Two questions are two widgets.
5. Tell them they can press « Style » under the widget to change its look, and « Garder » to keep it.

## Which style for which question

| The question | Style | What the recipe holds |
|---|---|---|
| How much, how many? | `number` | one number, up to three others beside it |
| How far are we from the whole? | `ring` | two numbers: the part first, then the whole that contains it |
| Is it going up or down? | `curve` | a chart by a date field with `every` |
| What is it made of? | `split` | a chart by a choice or text field |
| Who or what comes first? | `ranking` | a chart by a choice or text field |
| Who do I follow up? | `list` | a list: name first, then a note, then an amount |
| Where does this one stand? | `steps` | a list with a choice field, its first row is the one shown |
| What comes next? | `agenda` | a list with a date field, sorted by it, `within_next` |
| Which days are busy? | `activity` | a chart by a date field, `every: "day"` |
| Everything at a glance? | `board` | two to four numbers |

Three rules that are easy to miss:

- A ring needs a part that is inside the whole: paid orders out of all orders, never orders out of customers.
- When a rise is bad news (late invoices, returns), put `better: "less"` in the chart, or the widget shows it in green.
- A goal the person gives in words ("12,000 a month") is not in the tables: a widget cannot show it. Say so, and offer the figure alone.

## One recipe for each

Change the tables and fields for the ones the person has. `npm test` runs every recipe below.

```json
{ "title": "Commandes à expédier", "style": "number", "size": "small", "numbers": [{ "label": "à expédier", "table": "orders", "where": [{ "field": "stage", "op": "in", "value": ["paid"] }] }] }
```

```json
{ "title": "Commandes livrées", "style": "ring", "size": "small", "numbers": [{ "label": "livrées", "table": "orders", "where": [{ "field": "stage", "op": "in", "value": ["done"] }] }, { "label": "commandes", "table": "orders" }] }
```

```json
{ "title": "Ventes", "style": "curve", "size": "medium", "chart": { "table": "orders", "by": "on", "every": "day", "sum": "total" } }
```

```json
{ "title": "Ventes par canal", "style": "split", "size": "medium", "chart": { "table": "orders", "by": "channel", "sum": "total" } }
```

```json
{ "title": "Meilleurs canaux", "style": "ranking", "size": "large", "chart": { "table": "orders", "by": "channel", "sum": "total" } }
```

```json
{ "title": "À relancer", "style": "list", "size": "large", "list": { "table": "orders", "columns": ["title", "channel", "total"], "where": [{ "field": "on", "op": "older_than", "value": 7 }], "sort": "on", "limit": 6 } }
```

```json
{ "title": "Dernière commande", "style": "steps", "size": "medium", "list": { "table": "orders", "columns": ["title", "stage"], "where": [{ "field": "stage", "op": "in", "value": ["sent"] }], "steps": ["paid", "sent", "done"] } }
```

```json
{ "title": "Prochaines livraisons", "style": "agenda", "size": "medium", "list": { "table": "orders", "columns": ["title", "on"], "where": [{ "field": "on", "op": "within_next", "value": 14 }], "sort": "on" } }
```

```json
{ "title": "Jours de vente", "style": "activity", "size": "medium", "chart": { "table": "orders", "by": "on", "every": "day" } }
```

```json
{ "title": "Ma boutique", "style": "board", "size": "large", "numbers": [{ "label": "commandes", "table": "orders" }, { "label": "chiffre d'affaires", "table": "orders", "sum": "total" }, { "label": "à expédier", "table": "orders", "where": [{ "field": "stage", "op": "in", "value": ["paid"] }] }] }
```

A table with a web address (a `url` field: a video call, a parcel to follow, a quote) gives `agenda` and `steps` a button when that field is in `columns`: « Rejoindre » for a video call, « Ouvrir » for any other page. It leads to the address of the row shown, on the page and on the phone.

## Buttons, and the full screen

When the person wants to act and not only to look ("prepare the orders", "make me a small app to follow my quotes"), make a `list` or `steps` widget with `steps` and
`buttons: true`:

`"list": { "table": "orders", "columns": ["title", "stage", "total"], "where": [{ "field": "stage", "op": "in", "value": ["paid", "sent"] }], "steps": ["paid", "sent", "done"], "buttons": true }`

- Each row then gets one button, the name of its next step. It changes that field only, one row at a time, and « Annuler » puts it back.
- The buttons wait for the person, who presses « Autoriser » under the widget. Say what they will change; never say they are on.
- « Plein écran », or a press on the widget, opens the same thing over the whole window, with every row, a search and the steps: that is the mini-app. There is nothing else to make for it.

## Ideas, by what the tables hold

- **A date and an amount**: the curve of the last seven days, the busy days of the month, the last six months.
- **An amount and a category**: what the revenue is made of, the best five.
- **A state (choice)**: the part that is done, what waits for an answer, where the latest one stands.
- **A date to come**: the next appointments, the deadlines of the week.
- **Names**: who to call back, the oldest ones first.

## What a widget cannot do

No alert, no hour of the day (tables keep days), no text to type, no message sent, no payment. Its one kind of button moves a row to its next step.
