# Auto Mode routing with real models: seven short chats

Asked by the owner on 2026-12-18 (« a small recette of the routing »). `auto-mode-usability.md` checks the screens; this one checks what Auto
Mode really picks, what it costs, and what a person reads when a supplier fails. It needs real keys, so it is played by hand, with the owner's
consent, on a copy of a profile (`scripts/sandbox/`), never on the real app; the copy is deleted at the end. Budget: under $1 (about $0.20 on
2026-12-18).

For each case, look at: the model on the button and in « Why this model », whether it makes sense, « This question: $… », the chart, the
candidates above the bar, and any raw text (JSON, a supplier's name, an address, an internal code).

| Case | The person | Must see |
| --- | --- | --- |
| R1 | A new chat: « Capital of Portugal? One word. » | general, draft, direct answer; a model that costs under about $0.001; the button says « no thinking » |
| R2 | A new chat: a small JavaScript function | coding; a model above the coding bar |
| R3 | In the chat of R2: « And the capital of Spain? » | The same model, with its warm cache; « Why » says the reading is from an earlier question and why the model is kept |
| R4 | With a #privacy note on patient data: an invented patient's one-line summary | medical; « Private data: as your note says »; the note named; only « My GPU », this computer or a zero-retention model answers. « My GPU » not starting: the cheapest good enough zero-retention model answers in the same turn |
| R5 | « Free » on, then a one-word question | A free model; the plan section says it does not touch the budget |
| R6 | A supplier that answers « Team budget exceeded… » in raw JSON | Another route answers in the same turn; no supplier name, JSON or address in the chat |
| R7 | « Start one subagent for this task… », Tasks on Auto Mode | The subagent gets its own pick for its own task, and its result comes back |
| R8 | A provider key that is no longer valid; five new chats, one message each; then a model of that provider picked by hand; then a new key | Every chat is answered at its first message by another allowed model; one closable card says which key to check, once; « Why » says « Anthropic key refused, skipped ». Picked by hand: nobody answers instead, the card offers to put the message back, pick another model or check the key. With a new key the provider is picked again |

R6 is simulated: one provider of the copy has its address changed to a local server that returns that 400, and is set as the primary model.
R8 is simulated the same way, on a sandbox with no real key: a local server answers 401 for one provider. Its automatic test is
`packages/kybernos-auto/test-cles.mjs`.

## What the first play found (2026-12-18), fixed and covered by tests

- R4: « My GPU » did not start (500). Five retries, then the turn ended in red on `500: {"message":"My GPU: … (internal_error, 500)."…}`. The
  next allowed model now answers in the same turn, and when none can, the sentence is shown alone.
- R4: the first fallback of that one-line message was the dearest model of all; it is now the cheapest one good enough.
- R4: « patiente diabétique » was read as coding (because of « Mme Test »); « Private data: no » stood next to the #privacy note.
- R1, R5: the button said « thinking high » for a chat answered without thinking: it kept the first level it had read.
- R3: « Why » showed the reading of the first question under the second one, with nothing to say so.
