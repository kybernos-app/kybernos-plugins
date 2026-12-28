# kybernos-kyber

**Kaby**, the person's own assistant (ADR 0053 of kybernos-server): a real DSH conversation, the doors it answers from, and the computer it
works on.

- **The conversation is DSH's own.** The menu row **Kaby** opens a normal DSH chat (DSH's composer, rendering and tools), made the first
  time in a workspace of its own (`<DSH home>/kybernos/kyby`, so « New chat » never takes it back) and remembered by the host
  (`<DSH home>/kybernos-kyby.json`). Its brain is DSH's agent on this machine, with the account's memory; for that chat only the host adds
  Kaby's identity to the system prompt (`kyby-native.mjs` in kybernos-cloud). Each finished turn is also written on the person's thread on
  the server, and the last words said there (Telegram's) are told back in the prompt: one assistant, one memory, one conversation, two
  bodies (this machine here, its cloud computer on Telegram). A server with no Kaby thread is simply left alone.
- **The phone's Kaby app opens on it.** DSH has no address for a conversation (the URL stays `/`), so the phone page's second app (`/__kb/kaby/`,
  `kybernos-mobile`) is found from inside: DSH runs in a frame of that page, on its origin, and `window.parent.location.pathname` says which
  app it is in. In `/__kb/kaby/`, once DSH lists its sessions and workspaces (its own startup restoration has gone first, so this is the later
  navigation), the bundle calls the menu row's `openChat()`: the chat is made the first time, then opened. Anywhere else the bridge does nothing. It is one effect of `apply` and never throws.
  **A chat is made only on a clear answer** (2026-11-28): DSH's two lists start empty with `phase: 'pending'`, so `openChat()` waits until both have arrived (20 s at most) before it says Kaby's
  chat is missing, and a pointer that cannot be read (cut link, no route) makes nothing. In either case the opening fails and says so; the pointer is not moved. Before this, a list that arrived
  after the page (a phone's link, a few hundred chats) made a new, empty Kaby chat at each start of the app.
- **It asks before it acts.** The chat is made in DSH's own `workspace-write` mode (`/permission workspace-write`, applied once, right after it is made): DSH asks in its own approval card before a command that leaves its folder or a tool that changes something. The profile's default is full access, so without this the chat asked nothing. What the person picks later in the composer stays theirs, and a Kaby chat that already exists is not changed. Measured in a sandbox DSH: the new chat opens on « Workspace Write », the ordinary new chat on « Full access ».
- **Nothing else sits above Kaby's composer.** The new-chat cards and the templates row (Build / Create / Cloud Computer, Slides… Dashboard) are
  not drawn in that chat: the Kaby bundle tells the window (`kb-kyby-session`) the moment the chat that is Kaby's becomes known, because on a page
  load the cards are drawn before it has read the pointer.
- **No strip** (2026-11-27): nothing sits above the composer of Kaby's chat and nothing in the chat says how the doors stand. The one signal outside the Kybernos Connect page is an orange dot on its row
  in the Settings list when a linked messaging app is broken (Telegram blocked, or a linked WhatsApp whose bridge is closed). No « <computer> is not answering » line is drawn: the server only reports
  lifecycle states, so there is no reliable signal for it. **Three states of Telegram's door**, told by the host (`GET /kybernos-cloud/kyber`:
  `telegram`, `pairing`, `server`): a **bot there**; **no bot on this server** (`configured` or `enabled` false); a **server too old** for the pairing routes (`pairing: 'unsupported'`: a 404 on
  `/v1/me/telegram` or `/v1/me/kyby`, the routes of kybernos-server#230). No bot AND too old reads « no bot » (the answer that tells where to go). A host that says nothing claims nothing. A pairing
  the server answers 404 to with none of our codes is `unsupported`. The store reads the phone link again with the rest (every 30 s, after a gesture of kybernos-mobile through its
  `kybernos-mobile:changed` window event, and while a computer settles).
- **Kaby's computer** (a sub-block of the block below, `ComputerBlock`): where Kaby works, a group of radio rows. **This computer** (the machine that runs Kybernos) is the first entry:
  it needs no account and no server, so it is offered signed out and when the server cannot be read, choosing it calls nobody, and the
  choice is remembered by the browser (`kybernos-kyber.where`). Next to it, the cloud computers of the account (the chosen one is kept
  by the server through `POST /kybernos-cloud/kyby/computer` and used by Telegram too). With no choice made, the cloud computer is shown
  when one exists already, else this one. For the cloud one: its state (awake, asleep, **setting up**) and, on a plan that allows it,
  wake / sleep / open. Every person has one, made at the first request that needs one: until then it is « on request »; once made,
  « Setting up a machine dedicated to you » turns into « Asleep » by itself (the page reads again every few seconds while a computer is
  being made, woken or put to sleep). On the Free plan the server says `manual_control: false`: no wake button, the short note and an
  upgrade button (the footer's Upgrade dialog through `window.__KB_UPGRADE__`, else the plan page). The server has no way to name this
  computer yet (`PUT /v1/me/kyby/computer` takes a cloud computer's id): the local choice is Kaby's chat here, which already works on this
  machine; Telegram keeps using the cloud computer.
- **Where Kaby works, for another page** (2026-11-02): `window.__KB_KYBER__.where()` (`{ signedIn, local, computers, picked, state, paused }`, null until the account answered), `pickWhere(value)`
  (`local` or a cloud computer's id: exactly what the radio rows do) and `subscribe(fn)`. Settings › Kaby draws its own select from them, so there is one setting, not two.
- The Kaby page (right-hand panel tab and new-chat card) says what Kaby is, opens the chat, and lists where things stand (remote control, Telegram, computer), each with a link to the page that sets it up
  (`window.__KB_SETTINGS_PAGE__`, published by kybernos-plugin; without it the line stays plain text).
- **Settings › Kybernos Connect** (section id `kybernos-kyber`, `ConnectPage`): the list of the person's connections and, in a side panel, one of them (« The page » below). In the panel of an account's messaging app: its row,
  then « It does » (Kaby answers there, even with this computer off; linked apps share one conversation and one memory) and « Never » (a messaging app never controls this computer: Kaby asks for your OK
  first); then the tag « Always asks first ». **Kaby's computer** (above) is a fold under the list. The rows are: **Telegram** (its **switch** — turning it on asks for a code, never when the page opens, turning it off cancels a code in flight or, for a connected chat, asks before
  disconnecting — the **Switch server** button when the server has no bot or is too old and the registry names another server (`server.can_switch`: it sends the
  `kybernos-cloud:servers` window event the footer answers by opening Settings › Servers), and the **code panel** drawn right under the row: the code (QR, three steps,
  « Open Telegram », the time left, « Cancel », and « no camera or no app? »: the same token as a command to write to the bot by hand, `/start pair_<token>`, with a copy
  button; it never leaves DSH for the console; and « In the Telegram app on this computer », a `tg://resolve?domain=<bot>&start=pair_<token>` link that opens the desktop app without the t.me page in between), then who Telegram says it is while the person confirms there; expired, refused, « already another account's », « made by the bot »
  and « too many tries » are its own cards; and the question before disconnecting), **connected, the switch gives way to a named « Disconnect » button** (2026-12-11, golden J.14: the only switch used to cut everything), and a « Messages from Kaby on this channel » row under it says whether the door is paused: the pause of an account door is the server's (`linked.paused`), set from the chat itself with /pause and /resume (« pause »/« resume » in WhatsApp), so the row says how, with the chat a click away; the server has no route to set it from the page yet, **WhatsApp** (a *Beta* chip, the beta bridge of ADR 0053 § 13.8: one number that Kybernos owns, linked to the server by a separate service. The row is
  « Not available on this server yet » while the host's `whatsapp` object is missing or off, « not reachable » while the server has the door but no bridge is open (`available: false`),
  and otherwise has the same switch and the same panel as Telegram's, on WhatsApp's own routes: the code is the number's `wa.me` link with the pairing message already typed (QR, three
  steps — scan, send the typed message, answer **1** to Kaby's question — « Open WhatsApp », the time left, and « no camera or no app? »: the message `pair_<token>` to write by hand to the
  number); connected, the row says who and that Kaby answers within 24 hours of the person's message — WhatsApp's own rule —, and the switch asks before it disconnects. One state per door:
  `state.wa` holds WhatsApp's pairing, `state` Telegram's, and `slotOf(channel)` picks one), **WeChat** and **iMessage** (« Soon »; iMessage « Mac only »). The three later rows keep an off, greyed switch. The Kaby page's list shows the same pairing as a state (one store: a code
  started on Kybernos Connect reads « Code to scan » on the list's Telegram row).
- **Reactions and replies on the person's own bots** (`local-react.mjs`, 2026-12-07): a reaction of the owner under one of Kaby's messages (Telegram's `message_reaction`, WhatsApp's
  `reactionMessage`) reaches Kaby in the same words as a reaction in the chat (`kybernos-reactions`' `compose`, kept equal by `test-local-react.mjs`), and a reply carries the words it answers as a `> ` quote.
  Back the other way, an answer of Kaby that opens with a quote is sent as a native reply to the person's message it quotes, and a reaction Kaby makes with the `react` tool
  (announced on `globalThis[Symbol.for('kybernos.reactions')]`) is a native reaction (on Telegram, an emoji it refuses as a reaction is sent as a message). What was said is kept in
  memory only, the last 40 messages each way: after a restart, a reaction to an older message reaches Kaby without its excerpt.
- **Pausing one channel** (2026-12-11, golden J.14): each linked connection of this computer has a « Messages from Kaby on this channel » switch, apart from « Disconnect ». Off, the list entry gets `muted: true` (`connections.json`, `{ id, muted }` on the route) and the bot or number sends nothing at all (no answer, no reaction, no « typing », even for an answer already being written) and turns nothing it reads into a turn; it keeps reading, so nothing piles up, and the link, its owner and its conversation stay. `test-local.mjs`, `test-local-whatsapp.mjs` and `test-connections.mjs` hold it.
- **On this computer** (`LocalConnect`, host `local-connections.mjs`, route `/kybernos-kyber/local/connections`): the person's own Telegram bots and WhatsApp numbers, answered by this computer with
  no account and no server. Messages answered over 7 days or 4 weeks (a stacked bar chart by app, with the figures under the pointer or the keyboard focus, and who answered) are the « Activity »
  fold under the list. The counts are kept per connection in `counts.json` beside its files (28 days). Agent Team reads the list and sets who answers through `globalThis[Symbol.for('kybernos.connect')]`: `list()` gives `[{ id, kind, label, agent }]`
  (`label` is the bot's @name or the number, '' until linked), `setAgent(id, agent)` gives `{ ok, error? }`.
  **Who answers** (0.6.0, `local-agents.mjs`): the agent or team chosen for a connection really answers there. Its conversation is its own; the team's mission, roles, stages and skills are read at
  each turn from Agent Team's host seam (`globalThis[Symbol.for('kybernos.agentTeams')].resolve(id)`) and given to the chat agent as a system prompt block, on the lead's own model when it names one.
  The lead is the team's chosen coordinator (`coordinator` in `.kyber-ui.json`), else its `kind: lead`/`coordinator` role, else its only role; a multi-role team with none is led by the chat agent. The coordinator is never listed among the roles it starts, so it cannot spawn itself or route work back to itself. When the lead names a replacement model (`fallback`, as a model id on its provider or `provider/model`), the runtime tries it once per message: when the engine refuses the primary before prompting, or after a `model_*` failure leaves no answer. The limits (`agent-limits.mjs`) are checked again before that retry, the engine still decides whether the route is allowed (`team-model-routes.mjs` adds only routes a team names), and the same route as the primary is never used.
  A team that was deleted never leaves the person without an answer: Kaby answers, and the page says so.
- **Incoming email, Slack and phone routing** (`inbound.mjs`, 2026-12-28): opt-in per channel, off by default. On an agent's **Channels** page (or through the existing signed Connect route
  `POST /kybernos-kyber/local/connections` with `{ inbound: { channel: 'email' | 'phone', agent, enabled: true } }`; `{ inbound: { channel, enabled: false } }`
  turns it off; `GET` returns `inbound.channels`), the person chooses which agent handles new inbound events. The route is stored in
  `<dsh home>/kybernos/kaby-connect/inbound/routes.json` (0600, no secret) and handled ids/sessions in `state.json` (hashed ids only, no message content).
  The real ingress is the CRM's workspace asset-event sync (`kybernos-plugin/crm-store.mjs`, `mergeAssetEventsIntoCrm`): the server already receives
  workspace emails, phone calls and SMS; the sync offers each **new inbound** event through `globalThis[Symbol.for('kybernos.inbound')]` (`assign` to attribute the CRM
  activity, `notify` to run the turn). Outbound, failed, direction-less, repeated and unknown events are never routed. The chosen agent's turn goes through the same
  `runTurn` path as a local connection: its own conversation and model, identity prompt and limits, and `askFirst` before every prompt. Nothing is sent back outside;
  replies, calls and changes stay approval-gated in the conversation. A deleted agent, paused/budget-held agent or missing ask-first seam means no turn.
  Only new inbound events first filed by the CRM sync after opt-in are routed (old activities are never replayed).
  **Slack has no verified ingress on this computer yet**: enabling it is refused (`ingress_unavailable`) and no route accepts Slack events. Phone events are the server's
  call summaries/call notes and SMS **after** the call (not live call answering, which stays with the Kybernos phone line); email and phone events only arrive when the
  CRM sync runs. There is no new unauthenticated route; configuration uses Connect's signed-session + same-origin guard (`local-routes.mjs`). Covered by `test-inbound.mjs`.
- **The page** (0.6.0, 2026-12-23, `ConnectPage`): a flat list of connections (what it is, who answers, where it stands), one button « New connection », and a side panel on the right (the whole width on
  a phone) for everything else: `state.lc.panel` names it (`new`, `tg`, `wa`, `mail`, `phone`, `k-telegram`, `k-whatsapp`, `app`, `browser`, `mcp`, or a connection's id). The account's two doors are rows once
  linked, as are the phones (`phoneRow`) and Kaby MCP once an assistant called (`doorRow`). A bot added but never linked is not a row: one line above the list offers to finish or remove it, and « a bot of yours »
  takes it back; one that was linked keeps its name (`was`) and its row. Past six rows: a search, filters, and « Show n more ». The phone, browser and Kaby MCP panels are drawn by `kybernos-mobile`
  (`window.__KB_REMOTE_UI__`) and `kybernos-door`, never copied. The connect seam's `add(agent)` opens « New connection » for that agent (Agent Team's Connect page).
  `test-client.mjs` lists the hooks of the page before this one: none may disappear.

**When nothing arrives (2026-10-20, measured on the dev tier).** Two real phone rounds left the code `waiting` until it expired and no Start ever reached the server (the server logs every request, the bot's username is the one of its token, and Telegram's `getWebhookInfo` showed the right URL, no error and nothing pending: the transport was fine). On a bot the person already used, the deep link `?start=pair_…` only opens the chat; the Start (or **Restart**) button must still be pressed, and Telegram does not document what its clients do (the page cannot detect it). So: step 2 says « tap Start (or Restart if you have used this bot before) »; a code that has waited 20 s with no Start (`pairingFace(...).stuck`) shows « Nothing arrived? Telegram may only have opened the chat… tap Start (or Restart)… Otherwise send it this message » with the command `/start pair_<token>` already open under it and its copy button; and a code that runs out while the page is open and in view is **cancelled and replaced by a new one by itself, three times at most** (`PAIR_RENEWALS`, so about 20 minutes in all; each poll checks the clock, and in the instant between the expiry and the replacement the code still reads as waiting at 0:00, never « expired »). A scanned code is never replaced under the person's hand, a hidden page makes no code, the person's own press of the switch or of « New code » starts the count over, and after the third renewal the expired card with its button stays. The code's life (5 minutes) is the server's (ADR 0053 § 13.6): 10 minutes would suit a scan-then-Start on a phone better, and is the one change to ask of the server.

The bundle talks only to `kybernos-cloud`'s routes (`/kybernos-cloud/kyber`, `/telegram/pairing[...]`,
`/telegram/unlink`, `/whatsapp/pairing[...]`, `/whatsapp/unlink`, `/kyby/computer`, `/kyby/native[/set]`, `/computer/*`, `/console/link`), which add the account's token; the QR is computed there.
No engine patch. The assistant's name is one constant (`NAME`) here and the label `kbui.kyber` in kybernos-plugin.

Tests, without DSH: `node packages/kybernos-kyber/test-client.mjs` (the model, and the real views rendered with a stub React, with `fetch` and timers recorded),
`node packages/kybernos-kyber/test-host.mjs`, and the host half in
`node packages/kybernos-cloud/test-kyby.mjs` and `test-kyby-native.mjs`. In a real GUI (the sandbox instance, the account's answers
faked): `source scripts/sandbox/env.sh && node scripts/check-kyby-live.mjs [--shots <dir>]`.
Against a REAL server, with Telegram played by HTTP (nothing on this side faked; the server's Telegram is a small HTTP server of ours): start
`node scripts/telegram-live.ts --serve <file.json>` in kybernos-server, then
`source scripts/sandbox/env.sh && node scripts/check-kyby-http.mjs <file.json> [--shots <dir>]` here. The page's switch asks for the code, the script
posts the webhook updates Telegram would post, and the page follows by itself (scanned, connected, disconnected); the server is asked who is linked.
