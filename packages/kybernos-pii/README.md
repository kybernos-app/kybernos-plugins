# kybernos-pii: personal data does not leave

Off by default (Kybernos Suite › Personal data). When it is on, a call to an online model has its personal data replaced by tags before it is sent, and the
answer gets the real values back:

| You write | The model reads | You read |
| --- | --- | --- |
| Write to Élodie Marchand at elodie@example.com | Write to [PERSON_1] at [EMAIL_1] | Dear Élodie Marchand, … |

**Use it.** Switch it on in Kybernos Suite, open Settings › Personal data, click « Install » if it reads « Protection by rules only », then write as usual.

## What it covers

- Every streamed model call that leaves this computer: the chat, the subagents and teammates, the titles and summaries, and the cloud decision models of
  Auto Mode. The past messages, the results of the tools and the arguments of past tool calls are masked too.
- The answer as it streams, and the arguments of the tool calls: a file is written with the real name. The model's own thinking keeps its tags, because a
  provider signs that text and wants it back unchanged.
- A model of this computer, or « My GPU », reads the real words: nothing is masked.

## Pictures

A picture attached to a message is read on this computer as soon as it is in the composer (`ocr` of « Local models »: Vision on a Mac, 0.2 s; the first one
after a start of the Mac can take half a minute). Its words go through the same three readings, and what is private leaves under black boxes, painted in the
copy that is sent. The picture in the chat stays whole, with the same boxes drawn on it.

- Everything was read: the boxes are on the thumbnail, nothing is said. Open it to take a box off, for this chat.
- **A doubtful zone** (writing seen and not read, a line the system doubts, pen strokes on a page that asks for a signature) is covered by default, and said.
- **A page nobody can read** holds the first press of « Send ». The second one sends it as it is, and the message says « Picture sent as it is ».
- Sent before the end of the reading: the message waits for it, then leaves by itself.
- Boxes that cannot be painted: the picture does not leave. The model is told one was there.
- A model of this computer gets the picture itself.

## See what was hidden

Beside the time of a message: « 2 details hidden ». It opens « Why this model » (AI Routing) on the list: each value, its kind, and the tag the model read. The
Session panel has the same for the whole chat (« Private data: 3 hidden »), what the tools brought back included. Nothing hidden, nothing shown. The list says
what left **the first time** the message was sent, not what would be hidden now. Without AI Routing the words are there, and open nothing. On a phone the line
of a message shows at a tap, as before.

## Three readings

1. **Rules** (`rules.mjs`), always: e-mail, phone, postal address, IBAN, card, social security number, keys, a password with its value, a name behind a title.
2. **The contacts** (`known.mjs`), always: the names in the business base, else in the CRM. The whole name in any case and either order, or the first name alone
   with its capital inside a sentence. A surname alone is left to the model: too many are also a town or a trade.
3. **A small model** (`pii.detect` of « Local models »), when one is installed: the other names, and more addresses and numbers. It labels words and writes
   none, so what it finds is always a piece of the text. Without it the page says « Protection by rules only ».

The page offers **pii-redactor-small** (Horizon Labs, Apache-2.0, 0.3 GB, ONNX, no Ollama). PII-Tracer (Perplexity, MIT, 1.2 GB, through Ollama) still answers
when it is the only one installed. Both were measured on 2026-12-19 on an M4, through the whole masking (rules included, contacts not):

| | 40 sentences used for tuning | 33 new ones, 6 languages or spellings | Ordinary sentences touched | One sentence |
| --- | --- | --- | --- | --- |
| **pii-redactor-small** | names 26/26, numbers 14/14 | names 20/22, numbers 7/8 | 0/24 | about 35 ms |
| PII-Tracer | names 24/26, numbers 14/14 | names 18/22, numbers 7/8 | 2/24 | about 25 ms |
| Rules alone | names 4/26, numbers 13/14 | names 2/22, numbers 6/8 | 0/24 | under 1 ms |

pii-redactor-small takes about 1 s for 450 words and 1.5 GB of memory while it is loaded; half of it comes back after five idle minutes, the rest when the app
stops (PII-Tracer: 0.3 s, 1.7 GB, all of it back after ten minutes).

The number both missed is an IBAN with a wrong check digit. Both together find one name more and keep the wrong alarms: not worth 1.2 GB.

## What it does not do

- It misses some names (« Antoine Le Goff » cut in two, « Text Grace »). It is a net, not a proof: for a sensitive file, a local model.
- Illnesses, pay and birth dates are left: hiding them would break the answer. « Private data » (AI Routing) is what holds such a message.
- What a message left without is known only for messages sent since the app started, and only for a chat with an online model.
- In a picture: faces, logos, plates too small to read, and small writing on a photograph that is not a page. A letter read wrong can hide nothing: look at the
  boxes before sending.
- Pictures a tool brings back (a screenshot, a page read by the browser) are not covered: an agent that drives the screen needs to see it.
- A picture that comes from WhatsApp or Telegram is covered the same way, but a page nobody can read leaves at once: nobody is there to press again.
- On Windows the reader is written and has never been tried; it knows neither doubtful zones nor unreadable pages. On Linux (the cloud computer) there is none:
  a picture leaves as it is, and the message says so.
- PDFs sent as such, external coding agents (Claude Code, Codex…), voice calls.
- The system prompt, the project's instructions and the memory notes written there: rules and names already known only, no search for new names.
- A reading has 12 seconds. What is left then (a very long file) gets the rules alone, and the chat's state says `partial`.
- The tags are in memory only. After a restart they are dealt again, from the chat itself.

## How it plugs in

- `llm/stream`, no engine patch. The engine's request is frozen, so a masked call is a new call through the same event, with the real one attached
  (`ORIGINAL` in `protect.mjs`). `kybernos-auto` judges the real one; `kybernos-guard` ignores the second.
- `ollama-engine.mjs` is **the only file that knows the inside of Ollama**. Ollama's API labels nothing, so the plugin starts the `llama-server` Ollama ships,
  on the model Ollama downloaded, on 127.0.0.1. An Ollama update may move it: `node packages/kybernos-pii/test-ollama-contract.mjs` says which of the three
  assumptions broke; at run time the rules go on alone and the page says why.
- `ollama-engine.mjs`, `tracer.mjs` and `heads/` are PII-Tracer only. `heads/` is its last layer (156 KB, MIT, licence beside it): it is not in the file Ollama downloads.
- The installation goes through « Local models » (`Symbol.for('kybernos.localModels')`), on the person's click; its `capabilities` say who reads the names.
- `pictures.mjs`: the covered copy goes through the app's own attachment service, so any provider sends it like another picture. In the page, the boxes are drawn
  over the app's own thumbnail and preview (`data-composer-card`, `data-chat-flow-kind`), and a press of « Send » is stopped on its way only while a picture asks.
- `Symbol.for('kybernos.pii.mask')`: `(text) => Promise<text>`, for a plugin that sends a text by another way than a model call.

It stores nothing and logs no value. `GET /kybernos-pii/state?chat=<id>` gives counts. One route gives values, from memory, for the list above:
`GET /kybernos-pii/masked?chat=<id>&values=1`, which wants the person's signed session and shows four letters of a key or a password. The two other plugins
reach it by `window.__KB_MASKED__.read(chat, withValues)`.
