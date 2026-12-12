---
name: live-link
description: Keep one of the person's tables in step with another app in real time (Shopify orders, WooCommerce, HubSpot deals, Pipedrive, an ERP or a CRM reached through a connector), and send a change back to that app when a status moves here — set up once in the chat, then run by this computer with no model.
whenToUse: The person wants a table fed live from another app or kept in sync with it ("connect my Shopify orders", "bring my HubSpot deals in real time", "sync my ERP's invoices", "when I mark it shipped, tell the shop"), or clicked « Brancher en temps réel » on a table. Not for a one-off import of a file (data-feed skill), not for a weekly export (an Automation).
---

# Live link

Speak the person's language in the chat; this page is in English because you read it.
The person never types a webhook address, a key or a field path. They name the app and say yes on two cards: the connection (the connector's own) and the link (`live_link_save`).
You do the rest: find the tools, read a sample, design the table, map the fields, test, save.

## 1. Which app, which rows

Ask in one short question if the person did not say it: which app, and what (orders, deals, contacts, invoices…).
If the chat was opened from a table, that table is the target; say so.

## 2. The connection

The other app is reached through the connectors (Composio). Find its tools with the connector's tool search, for the rows you need ("list orders", "list deals").
If the app is not connected, start the connection with the connector's connection tool and give the person the link it answers: signing in is the whole permission, ask nothing else.
An app with no connector, but with an API and a key: say it plainly and stop (the person adds it in Settings › Connectors as an API connector first).

## 3. Look at a real answer

Run the listing tool once yourself with a small limit (5 rows, newest first). From its answer note:
- the path of the list in the tool's `data` (for example `orders`, `data.items`, `results`); empty when `data` is the list;
- the path of each row's id (`id`, `order_number`…): it becomes the key;
- the paths of the values the person needs (`total_price`, `email`, `customer.first_name`, `line_items`).
Never show the person raw JSON. Say in one line what you found ("5 commandes, avec le numéro, le client, le montant et les articles").

## 4. The table

`db_list` first. A table that fits is used as it is (the « Commandes en direct » app for shop orders: `live_orders`, its `status` field is New / Prepared / Shipped).
Otherwise design one with the `db-builder` skill. It needs:
- a text field that keeps the other app's id (the key), named like `source_id`;
- the fields the person asked for; personal data (names, e-mails, phones) gets protection `personal`;
- a choice field for the status when the person wants to move rows here and tell the other app; give the link `defaults` such as `{ "status": "new" }` so a new row lands in the first column.

## 5. Test, then save

1. `live_link_test` with `db`, `object`, `app`, `label` (what the person reads: « Shopify · commandes »), `read` `{ tool, args, list }`, `key` `{ from, to }`, `map` `{ field: path }`. It reads once and writes nothing: check `count`, `noKey` (rows without an id: wrong `key.from`) and `preview`. Fix the paths until the preview is right.
2. Calls back, only if the person wants the other app told: one rule per status, `{ field, to, tool, args }`. Find the tool the same way (for Shopify, the one that creates a fulfillment); in `args`, `"{{source_id}}"` is the record's value of that field. Say in one line what will be sent and when.
3. `live_link_save` with the same arguments (`every`: 60 seconds unless the person wants it faster, 30 at least). The person approves a card.
4. Tell the person in two lines: the table now follows the app every minute, the strip on the table shows the last read, and what is sent back.

## 6. Afterwards

`live_link_list` shows every link, its last read and its last error. A link that fails waits longer each time and says why on the table's strip.
To change one: `live_link_save` with its `id`. To stop one: `live_link_remove` (the rows stay) or the pause on the strip.
Never write the person's rows through the chat to "sync" them: the link does it.
