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

## Two readings

1. **Rules** (`rules.mjs`), always: e-mail, phone, postal address, IBAN, card, social security number, keys, a password with its value, a name behind a title.
2. **PII-Tracer** (`tracer.mjs`; Perplexity, MIT, 0.6 billion parameters), when Ollama has it: the names, and more addresses and numbers. It labels words and
   writes none, so what it finds is always a piece of the text. Without it the page says « Protection by rules only ».

Measured on 2026-12-19 on an M4, 24 sentences written after the settings were fixed: 15 names out of 16 hidden (2 of the 16 behind a title), every e-mail, phone,
address, IBAN and key; 1 ordinary sentence out of 10 touched (« Madame Bovary »). On the 40 sentences used for tuning: 24 names out of 26, none of the 12 ordinary ones.
About 25 ms for a sentence, 0.3 s for 450 words, 1.7 GB of memory while it runs (it stops after ten minutes without a message).

## What it does not do

- It misses some names (« Anna Smith's salary », a name with no capitals). It is a net, not a proof: for a sensitive file, a local model.
- Illnesses, pay and birth dates are left: hiding them would break the answer. « Private data » (AI Routing) is what holds such a message.
- Pictures and PDFs sent as such, external coding agents (Claude Code, Codex…), voice calls.
- The system prompt, the project's instructions and the memory notes written there: rules and names already known only, no search for new names.
- A reading has 12 seconds. What is left then (a very long file) gets the rules alone, and the chat's state says `partial`.
- The tags are in memory only. After a restart they are dealt again, from the chat itself.

## How it plugs in

- `llm/stream`, no engine patch. The engine's request is frozen, so a masked call is a new call through the same event, with the real one attached
  (`ORIGINAL` in `protect.mjs`). `kybernos-auto` judges the real one; `kybernos-guard` ignores the second.
- `ollama-engine.mjs` is **the only file that knows the inside of Ollama**. Ollama's API labels nothing, so the plugin starts the `llama-server` Ollama ships,
  on the model Ollama downloaded, on 127.0.0.1. An Ollama update may move it: `node packages/kybernos-pii/test-ollama-contract.mjs` says which of the three
  assumptions broke; at run time the rules go on alone and the page says why.
- `heads/` is the last layer of PII-Tracer (156 KB, MIT, licence beside it): it is not in the file Ollama downloads.
- The installation goes through « Ollama local models » (`Symbol.for('kybernos.localModels')`), on the person's click.
- `Symbol.for('kybernos.pii.mask')`: `(text) => Promise<text>`, for a plugin that sends a text by another way than a model call.

It stores nothing. No value is logged or answered by a route: `GET /kybernos-pii/state?chat=<id>` gives counts.
