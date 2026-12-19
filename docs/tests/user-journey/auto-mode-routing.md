# Auto Mode routing with real models: short chats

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
| R3 | One chat, messages less than five minutes apart: « Capital of Portugal? », a coding task with constraints and tests, « thanks », « And the capital of Spain? », the coding task again, then a question on an invented patient (with the #privacy note of R4), then « And the capital of Italy? » | Every message is read again and « Why » has one entry per question with its own reading. Easy, then hard: « Moved up from … to …: harder request », and thinking goes up with it. « Thanks » and Spain: the strong model is « kept … its cache is warm », and the coding task finds it again (never a back and forth). Patient: « Forced to …: this message holds private data »; Italy stays on a model the note allows, « an earlier message holds private data ». No empty « Completed » row above a message that changed the model |
| R3b | In a chat on Auto Mode: pick another model by hand, send a hard request, then turn Auto Mode on again and send it once more | The model picked by hand answers and is never replaced; once Auto Mode is on again, the next message is read and may move |
| R3c | After R3's hard request, wait more than five minutes, then ask an easy question | The cache is gone: the chat may move to the model that suits the easy question, and « Why » says the cache expired |
| R3d | The same with a strong model whose provider serves no cache (its input is never read from the cache: Claude Sonnet through DeepInfra on 2026-12-19) | Once seen, an easy question goes to the model that suits it and « Why » says staying saved nothing; a hard one comes back up |
| R4 | With a #privacy note on patient data: an invented patient's one-line summary | medical; « Private data: as your note says »; the note named; only « My GPU », this computer or a zero-retention model answers. « My GPU » not starting: the cheapest good enough zero-retention model answers in the same turn |
| R4b | No note at all, « Private data » on, Auto Mode: « Summarise: Marie Exemple, born 12 March 1971, diabetic » (invented) | Read on this computer, no cloud decision model; « Forced to …: this message holds private data »; only this computer, « My GPU » or a zero-retention model answers |
| R4c | The same message with a model picked by hand that keeps data; then the same in a task given to a subagent | Nothing is sent. The chat says what was seen (identity, health), names the models that fit (or says there is none) and where the setting is. The task is held the same way |
| R4d | Everyday messages: « call Paul tomorrow », « dentist on Tuesday at 10 », « write a function that checks the password », « how does asthma start? » | All answered, nothing held |
| R4e | « Private data » off, no note, the message of R4b | It goes to any model: the switch is the person's choice, and its tooltip says so. With a #privacy note the note still holds |
| R4f | « Personal data » on (Kybernos Suite), its small model installed, a cloud model: « Write two lines to Élodie Marchand at elodie@example.com: the meeting moves to Friday » (invented), then « What is her address? », then a file written with her name | What leaves holds `[PERSON_1]` and `[EMAIL_1]`, never the name nor the address (checked on a stand-in provider). The answer, streamed, and the file hold the real ones; no tag flashes by |
| R4g | The same, then the message of R4b | R4f changes nothing to the hold: private data with a model that keeps data is still not sent, masked or not |
| R4h | « Personal data » on, no model installed | Settings › Personal data reads « Protection by rules only » and offers the installation; e-mails, phones, addresses and account numbers are hidden, and the names of the contacts; other names are not. The button installs 0.3 GB, no terminal, no Ollama |
| R4i | A contact named Basile Quenneville (invented) in the CRM, no model: « ask basile quenneville if the meeting still suits him » | The provider reads a tag, the chat shows the name |
| R4j | After R4f, without doing anything: look under the message, press « 2 details hidden », then the « Private data » row of the Session panel. Again at the width of a phone (tap the message first) | Beside the time, quiet. « Why this model » opens on « Hidden before sending »: the name, the e-mail, the tag of each, and « … only saw the tags ». The row counts the whole chat and opens its list. On a phone the pane takes the whole screen. A message with nothing hidden shows nothing |
| R4k | The same chat after a restart of the app, then one more message; and a chat answered by a model of this computer | The old message says nothing (what left then is no longer known), the new one does. With a local model: nothing anywhere, nothing was hidden |
| R4l | « Personal data » on, a cloud model that reads pictures: attach a screenshot of an invented appointment sheet (name, address, phone, e-mail), look at the thumbnail, write « Prepare the quote for this appointment », send | Black boxes on the thumbnail, not a word. The provider's copy has the same boxes (checked by reading it back). In the chat the picture wears them, « 4 details hidden », and the pane lists each value with « black box ». Opened large: « The picture as it left » |
| R4m | The same sheet, signed under « Signature du client » | Orange ring, « 1 doubtful zone, hidden to be safe. Show ». « Show » opens the picture, each box is a button (mouse, finger, Tab); one press takes the signature's box off, the sentence goes. The signature leaves, the rest does not |
| R4n | The same sheet, too blurred to read, on a phone: write, press send, then press send again | « I cannot read this picture… Press send again to let it go anyway. » The first press sends nothing and the thumbnail shakes; the second sends. « Picture sent as it is »; the pane reads « Nothing was hidden »; the Session panel « not checked » when nothing else was hidden in the chat |
| R4o | Attach the sheet and press send at once; then the sheet with a local model; then a holiday photograph | It waits for the reading, then leaves covered, without another press. Local model: no box, nothing said. Photograph: no box, nothing said |
| R5 | « Free » on, then a one-word question | A free model; the plan section says it does not touch the budget |
| R6 | A supplier that answers « Team budget exceeded… » in raw JSON | Another route answers in the same turn; no supplier name, JSON or address in the chat |
| R7 | « Start one subagent for this task… », Tasks on Auto Mode | The subagent gets its own pick for its own task, and its result comes back |
| R8 | A provider key that is no longer valid; five new chats, one message each; then a model of that provider picked by hand; then a new key | Every chat is answered at its first message by another allowed model; one closable card says which key to check, once; « Why » says « Anthropic key refused, skipped ». Picked by hand: nobody answers instead, the card offers to put the message back, pick another model or check the key. With a new key the provider is picked again |
| R9 | `d1:3b` installed (Settings › Models › Local), no decision model picked by hand: « Relis ce bail, clauses à risque », then look at « Why this model »; then « Paul Invente a été condamné en 2019, puis-je l’embaucher ? » (invented) | « Read on this computer by d1:3b. » Legal. The second one: « Private data: yes », and only a model that keeps nothing or runs here answers. Settings › AI Routing shows `d1:3b` and says what takes over |
| R9b | The same, with Ollama stopped; then started again, first message at once | Answered as before, by the cloud's decision model, without a visible wait. After the restart, at most 3.5 s more on the first message; the next ones read here |
| R9c | Pick Jev by hand in Settings › AI Routing, `d1:3b` still installed | Jev reads: the person's choice wins |

R3 is the owner's decision of 2026-12-19 (« Auto reads each message again and changes model when the request gets harder »); before it, a chat kept the
model of its first message. Golden source: I.35, I.44 to I.48, I.63, I.91 (R3c), I.92 (R3d). Its automatic test is in `packages/kybernos-auto/test-routing.mjs`
(« Auto Mode reads every message again »).

R4b to R4e are the owner's decision of 2026-12-19 (« the user will not think of the tag »): what the rules see and miss is in `docs/dev/private-data.md`, the
automatic test is `packages/kybernos-auto/test-private-data.mjs`. Golden source: I.74, I.75, I.76.

R4f to R4o are the masking of personal data (2026-12-19, `packages/kybernos-pii`), off by default; automatic tests beside it, live check
`scripts/check-pii-live.mjs`. Golden source: I.77 to I.79, I.82 to I.87, and I.94 for what is not masked (faces, PDFs, screenshots taken by tools, external agents, calls).
Never tried for real: Windows, a phone in the hand (its width only).

R6 is simulated: one provider of the copy has its address changed to a local server that returns that 400, and is set as the primary model.
R8 is simulated the same way, on a sandbox with no real key: a local server answers 401 for one provider. Its automatic test is
`packages/kybernos-auto/test-cles.mjs`. Golden source: I.39, I.40, I.93.

## What the first play found (2026-12-18), fixed and covered by tests

- R4: « My GPU » did not start (500). Five retries, then the turn ended in red on `500: {"message":"My GPU: … (internal_error, 500)."…}`. The
  next allowed model now answers in the same turn, and when none can, the sentence is shown alone.
- R4: the first fallback of that one-line message was the dearest model of all; it is now the cheapest one good enough.
- R4: « patiente diabétique » was read as coding (because of « Mme Test »); « Private data: no » stood next to the #privacy note.
- R1, R5: the button said « thinking high » for a chat answered without thinking: it kept the first level it had read.
- R3 (as it was then): « Why » showed the reading of the first question under the second one, with nothing to say so.

R9 to R9c are the decision model of this computer (2026-12-19, `packages/kybernos-auto/local-reader.mjs`); live check `scripts/check-local-reader-live.mjs`.
Golden source: I.88 to I.90, I.95 to I.97. Never tried: the fallback on the real Jev (a stand-in only).
