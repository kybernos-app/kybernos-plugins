# Call « full agent » mode: the session contract (Kybernos app ⇄ Kybernos server)

Status: **app side built and tested against stand-ins (2026-12-06); the server side is written (kybernos-server ADR 0086: `POST /v1/calls/agent-sessions`, `face-sessions`, `face-wake`, `end`) and not deployed.** This page is the contract both sides keep.

## What it is

A call can be made two ways (Settings › Audio & Video Calls › Options › Call mode, `use.agent` in `settings.json`):

| Mode | Setting | What happens |
|---|---|---|
| **By stages** (default) | `stages` | The chain of `kybernos-call`: LiveKit room, a worker that listens (Groq), the session's own model that answers, the app's voice engine that speaks, an optional LiveAvatar face. |
| **Full agent** | `cartesia` | ONE speech agent listens, thinks and speaks by itself, as it does on the phone line: the same voice and the same speech service. **Who it is on THIS call** (its instructions and its first sentence) is sent by the app in the `start` event (next sections); **its tools are not**: see « What is NOT inherited ». The page talks to it directly over a websocket. No LiveKit, no worker, no Groq key. |

Nothing changes for anyone until the person picks the full agent. The speech service's key **never reaches the app or the page**: the server holds it and hands the signed-in person a short session.

## The flow

```
page ── POST /kybernos-call/agent-session ──▶ host (kybernos-call, same origin + signed DSH session cookie)
host ── seam `kybernos.cloud` ── POST /v1/calls/agent-sessions ──▶ the active Kybernos server   (kybernos-cloud adds the account bearer)
server ── 201 { url, token, … } ──▶ host (checks every field) ──▶ page
page ── wss  url ?cartesia_version=<version>&access_token=<token> ──▶ the speech agent
```

The microphone is asked for **before** any of this (a refusal costs nothing). The page never calls the server itself.

## `POST /v1/calls/agent-sessions` (server)

Authentication: the account bearer of the signed-in person (`Authorization: Bearer <account token>`), added by `kybernos-cloud`. A team's workspace is the active one.

Request body (JSON, at most 16 KB on the call paths, 8 KB elsewhere):

| Field | Type | Meaning |
|---|---|---|
| `language` | `"auto"` or a language code (`fr`, `en`, `pt-BR`…) | The call language of Settings › Audio & Video Calls. `auto` = the server decides (the person's profile language). |
| `purpose` | `"call"` or `"test"` | `test` is the « Call me to test » button: the server may apply a shorter cap and a daily count. |
| `name` | string, optional, ≤ 60 chars | The name to answer as, when the surface has one. |
| `instructions` | string, optional, ≤ 6000 chars | The system prompt of this call, built by the host (role or Kaby instructions, call rules, and the `ask_agent` paragraph when `sessionId` is set). Used when the server opens a managed-agent session (`config_overrides.instructions`). Never logged. |
| `introduction` | string, optional, ≤ 400 chars | The first sentence, in the call language. |
| `sessionId` | string, optional (`session-…`) | The DSH session of this call, which `ask_agent` will run turns in. Not forwarded to the speech service. |

Answer `201` (or `200`), JSON:

| Field | Required | Rule the app checks |
|---|---|---|
| `url` | yes | `wss://<anything>.cartesia.ai/…` with no credentials, query or fragment (a loopback `ws://` is accepted for a stand-in or a development server). Anything else makes the session unusable (`bad-session`). |
| `token` | yes | A short-lived access token for that socket, 8–4096 characters of `A-Za-z0-9._~+/=-`. Valid for the call only. |
| `version` | no | `YYYY-MM-DD`, the protocol version the page sends as `cartesia_version` (default `2026-08-14`). |
| `call_id` | yes (a UUID) | The id of this call: the app sends it back in `POST /v1/calls/end`. Without one (an older server) the app has nothing to end. |
| `voice_id` | no | The voice to speak with (sent as `config.voice_id` in the `start` event). Absent: the agent's own. |
| `introduction` | no | The first sentence, ≤ 400 characters (sent as `agent.introduction`). Absent: the agent's own. |
| `max_seconds` | no | 30–3600: the server's cap on this call. The page hangs up at the smaller of it and Settings › Audio & Video Calls › maximum length. |
| `expires_in` | no | 10–3600: how long the session may wait to be used. |

Any other field is dropped by the host.

### Refusals

The body of an error is `{ "error": "<snake_case code>", "message", "request_id", "retry_after"? }`. The app words each case for the person; the code is kept for support.

| Status | Code | The person reads (English; the French is in `client.js`) |
|---|---|---|
| 401 | — | « Sign in to Kybernos to call with the full agent, or choose “By stages” in Settings › Audio & Video Calls. » |
| 402 | `call_budget_exhausted` | « The call budget of your account is used up. » |
| 403 | `call_not_in_plan` | « Your plan does not include the full agent. » |
| 403 | `workspace_not_allowed` | « You are not in the team chosen to pay for the call. Switch team in Kybernos, then try again. » |
| 404 | (an older server) | « This Kybernos server does not offer the full agent yet. » |
| 409 | `call_in_progress` (`retry_after` seconds) | « A call is already open on your account (maybe on another device, or an earlier call that is still closing). Try again in 3 min. » — before showing it, the host ends the sessions **it** opened and never closed, and asks once more; a call of another device is never ended by it |
| 429 | `call_daily_cap` (`retry_after`) | « You have reached today’s number of calls. Try again in 5 h. » (« tomorrow » without a wait) |
| 429 | `call_throttled` | « Your plan limits calls for the moment. Try again in a moment. » (the button « Try again » is offered) |
| 503 | `not_configured` | « The call service is not set up on the Kybernos server yet. » |
| 503 | `agent_unavailable` | « The voice service is not answering right now. Nothing is billed: try again in a moment. » |
| 503 | `face_busy` | (the face only) « The face is busy: another conversation is using it. Voice only call. » |
| 0 / network | — | « The Kybernos server is not answering. Check your internet connection… » |

The face's session answers the same codes; every one of them leaves the call going as **voice only** with a sentence (`call_in_progress`: « A face is already open on your account »; `call_daily_cap`: « You have reached today’s number of faces »; `call_throttled`; `face_busy`; `workspace_not_allowed`).

The server is where the **caps and the bill live** (budget, daily count, test cap): the app asks, the server decides before it opens a session.

## `POST /v1/calls/end` (server): « this call is over »

Without it the server bills a call at its **longest** (`max_seconds`, plus the face's tail): it measures the duration itself, from the session's opening to this request, never more than `max_seconds`. So the app sends it at **every** end of a full-agent call, once per session:

- hang-up, an agent or socket error, a socket that never opened, a browser that cannot play audio, the cap (`max_seconds` or Settings › Audio & Video Calls › « at the most »);
- a new call, which first ends the one in progress;
- the page closing or reloading (`pagehide`): a `fetch` with `keepalive`, else `navigator.sendBeacon`, to the host's `/kybernos-call/agent-end`; the page does not wait for the answer; the plugin being switched off during a call does the same;
- a host that does not answer is asked once more after 1.5 s; the server treats a repeat as a success that changes nothing.

Request `{ "call_id": "<the session's UUID>" }`; the app **never** sends it without an id (an end without one closes every open session of the person). Answer `200 { "ok": true, "ended": <how many sessions> }`. Ending the agent's session also ends the face on it. Twice, or after the session expired: `200` with `ended: 0`. A call that is not the person's: `404`, which the app takes as « nothing left to end ». The host also ends, before asking for a new session, the sessions it opened and never closed (the browser died): a `409 call_in_progress` caused by one of them never reaches the person.

A browser that is killed, or a computer that loses its network, cannot tell the server: that call is billed at its longest (180 s for a test), and the server's `calls-settle` job closes it. It is the price of the app not holding the bill.

## The socket (page ⇄ speech agent)

Written from the working prototype (`kybernos-livekit-spike/avatar-proto/fh.html`, private repo, 2026-12-05); the field names are the speech service's.

- Page → agent, once open: `{ "event": "start", "stream_id": "<random>", "config": { "input_format": "pcm_16000", "output_audio_delivery": "speaking_pace", "voice_id"?: "…" }, "agent": { "introduction"?: "…", "system_prompt"?: "…" } }`. `agent.introduction` and `agent.system_prompt` are the speech service's documented **per-call overrides** ("Overrides the agent's system prompt for this call", https://docs.cartesia.ai/api-reference/agents/websocket, checked 2026-12-06): they apply to this call only and the agent's own configuration is not changed. The doc states no length limit; the app sends at most 6000 characters.
- Agent → page: `{ "event": "ack", "stream_id": "…" }` (the page then starts sending the microphone and shows the call as live; no `ack` within 12 s is a failed call), then `media_output` (`media.payload` = base64 of 16 kHz 16-bit mono little-endian PCM), `clear` (the person spoke over the agent: drop what is queued), `error` (`message`).
- Page → agent, while live: `{ "event": "media_input", "stream_id": "<the ack's, else the page's>", "media": { "payload": "<base64 PCM16 16 kHz>" } }`, about every 40 ms.
- Hang-up: the page closes the socket with code `1000` and reason `session completed`.

## Who the agent is on this call (the system prompt) and what is NOT inherited

Left alone the speech agent speaks with the prompt of the phone line it was made for (appointments). So the **host** builds, for each call, a system prompt and a first sentence (`call-persona.mjs`) and gives them to the page next to the session (`systemPrompt`, and `introduction` when the server named none). **On the stream endpoint the Kybernos server does not see the prompt**: the page's request to the host names the role (`roleId`, `kyberId`) and the interface language, and the host answers the page with the prompt to send. On the managed-agent endpoint (below, `ask_agent`) the prompt must be set server-side, so the host forwards it as `instructions` / `introduction`. A `system_prompt` in the server's answer is ignored.

| Source | Where | Used for |
|---|---|---|
| A team member | `<DSH home>/kybers/<kyberId>/kyber.yml`: the role's `prompt` (and `role` / `name`), the team's `mission` | « Your instructions », « Your team's mission » |
| Kaby (no role), or a role with no prompt | the person's custom instructions: the marked section of `<DSH home>/AGENTS.md` (Kaby › Instructions) | « The person's own instructions for every assistant » |
| Always | the name (the member's, else Kaby), the call language (Settings › Audio & Video Calls; `auto` = the person's own), how a spoken answer sounds (one to three short sentences, no lists, markdown or links), and what this call cannot do | the fixed part, never cut |

Rules: at most **6000 characters** (the person's text is cut at a word, with a mark: instructions 3200, mission 600, general instructions 1400; the fixed part always stays), control characters removed, **nothing that looks like a key, a token, a password or a private key** (replaced by `[hidden]`), and an id reaches a path only if it is of the plain shape (no `/`, no `..`). The first sentence is a greeting in the call's language (`auto`: the interface language) unless the server gave its own `introduction`; for a language with no greeting the agent's own stays.

The text **does leave this computer**: it goes to the speech service the person is calling, as in any full-agent call, and nowhere else.

**What is NOT inherited, said plainly** (here, in the agent's own prompt, in Settings › Audio & Video Calls and on the call panel):

- the Kybernos **tools, files, memory and apps** of the session: the agent cannot use them during the call; the prompt tells it to say so in one sentence and offer to do it in the chat afterwards;
- the speech agent's **own tools** (the phone line's appointments) stay attached to every call for now: a prompt cannot detach them. The prompt tells the agent not to offer them unless the role's instructions are about that. Detaching them is a change of the agent on the speech service, not of the app;
- the session's **thread**: the words of a full-agent call do not enter it.

The panel says it on every full-agent call (« voice agent: follows the role's instructions, without its tools »), and Settings › Audio & Video Calls › Call mode says it in full.

## Plan: the agent uses ITS tools and skills (a client tool, `ask_agent`)

Status: **plan written 2026-12-06 from the Cartesia docs; the app side is built (next sections), the server delta and the Cartesia agent below are for the server owner.** Nothing here was run against Cartesia.

**The idea.** The speech agent gets ONE client tool, `ask_agent(request)`. When the person asks for anything that needs a tool, a lookup, a file, a skill or an action, the agent says a short filler, calls it, Cartesia sends `client_tool_call` to the page, the page asks the host, the host runs the request as a **real turn of the call's own DSH session** (the same model, tools, skills and memory as in the chat, through the same `session/prompt` and the same speech feed the by-stages mode uses), and the page sends `client_tool_result` back: the agent speaks the answer.

**What the docs say** (https://docs.cartesia.ai/agents/client-tools, the two websocket references, read 2026-12-06):

| Question | Answer |
|---|---|
| (a) Do client tools work on `/agents/stream/{agent_id}` (the `start` event, what the app uses today)? | **No.** That endpoint has no tool event at all (client events: `start`, `media_input`, `dtmf`, `custom`; server events: `ack`, `media_output`, `clear`, `transfer_call`). Client tools exist only on **`wss://api.cartesia.ai/v1/agents/websocket/{agent_id}`** (« a Managed Agent »), where the first event is `session_create`. Phone calls do not expose client tools either. |
| What changes on that endpoint | `session_create { type, audio: { input_format: pcm_16000, output_delivery: speaking_pace }, dynamic_variables? }` replaces `start`; `session_ready` replaces `ack`; `audio_input { audio }` / `audio_output { audio }` / `audio_output_clear` replace `media_input` / `media_output` / `clear`; `client_tool_call { tool_call_id, tool_name, parameters, expects_response }` and `client_tool_result { tool_call_id, result, is_error, error_type? }` are new; `turn_*` events are optional telemetry; `error { code, message, fatal }`. Same `cartesia_version=2026-08-14` and `access_token` query. The audio is the same 16 kHz PCM16, base64. |
| **No per-call overrides from the page** | `session_create` carries audio and `dynamic_variables` only, and a browser token cannot set dynamic variables (`dynamic_variables_not_allowed`). The per-call instructions, first sentence and voice are **session overrides set by the server** when it creates the session: `POST /v1/agents/websocket/{agent_id}/sessions` with `config_overrides` (`instructions`, `initial_message`, `audio.output.voice_id`…) returns the single-use token the page connects with. So with this endpoint the call's instructions go **through the Kybernos server** (to Cartesia, as they do on the stream endpoint) instead of straight from the page. |
| (b) Which agent | A **separate Cartesia agent for the app** (the phone line's agent keeps its appointment tools and gets no tool it cannot answer): a generic prompt (overridden per call), the voice of Kybernos, **no phone tools**, and the single client tool below. |
| Result size | `client_tool_result.result` is a string of **at most 16 KiB** (the client-tools page and the reference agree: 16 KiB decoded; bigger becomes an error with `error_type: result_too_large`; `error_type` itself ≤ 256 bytes, `tool_call_id` ≤ 256 chars). The app sends at most 4000 characters (≤ 16 KB even in 4-byte characters): the agent reads the answer aloud, so shorter is better anyway. |
| (c) Long turns | The tool's `response_timeout_secs` is **1–120, default 20** (on timeout the agent hears « Tool call timed out »): the tool must set **90**. `pre_tool_speech: force` makes the agent speak before calling (the filler). `execution_mode`: `immediate` (runs inside the turn; the caller may speak over it) or `async` (runs while the turn can end): start with `immediate`, and try `async` if the agent falls silent too long. The app answers at most 80 s after the call (then an `is_error` result « took too long »), the host stops waiting at 75 s. The prompt tells the agent it can take up to a minute and to say so. A turn longer than that is the person's to follow in the chat. |

### What the server owner does (plain steps)

1. **On Cartesia** (the dashboard or the API; the key stays on the server): create a NEW agent « Kybernos in app »: the Kybernos voice, multilingual, a short generic prompt, an initial message, **no phone tools**. Create the tool with `POST /v1/agents/tools`:
   `{ "type": "client", "name": "ask_agent", "description": "Ask the person's own assistant, which has their tools, files, skills and memory, to do or look up something. Use it for anything that needs more than what you already know. Say a short sentence first, then call it. The answer can take up to a minute.", "expects_response": true, "pre_tool_speech": "force", "execution_mode": "immediate", "response_timeout_secs": 90, "parameters": { "type": "object", "properties": { "request": { "type": "string", "description": "What to do or find out, in the person's own words, complete enough to be understood alone." } }, "required": ["request"] } }`
   then attach it: `config.tools: [{ "id": "<tool id>" }]` on the new agent, and publish a version. Try a call from the dashboard's websocket test first.
2. **On the server** (a new setting, nothing else changes): `CARTESIA_APP_AGENT_ID` (the new agent's id; the same `CARTESIA_API_KEY`). Unset: nothing changes, the stream agent is used as today.
3. **`POST /v1/calls/agent-sessions`**, when `CARTESIA_APP_AGENT_ID` is set: create the session with `POST https://api.cartesia.ai/v1/agents/websocket/<CARTESIA_APP_AGENT_ID>/sessions` (headers `Cartesia-Version: 2026-08-14`, `X-API-Key`) with `config_overrides: { instructions: <request.instructions>, initial_message: <request.introduction>, audio.output.voice_id: <the voice> }`, and answer `201 { url: "wss://api.cartesia.ai/v1/agents/websocket/<id>", token: <the session token>, version, call_id, max_seconds, expires_in, tools: ["ask_agent"] }`. Without a request `instructions` the agent's own prompt is used. The `url` is how the page tells the two endpoints apart (a path starting `/v1/agents/websocket/`), `tools` says which client tools the agent has (the app only ever runs `ask_agent`). The rest (the plan, the budget, the caps, `POST /v1/calls/end`) is unchanged.
4. **The request gets two optional fields** (a server that ignores them keeps working: the app then falls back to the stream agent and its own prompt): `instructions` (string ≤ 6000 characters, built by the app: the persona, the role's instructions, what the call cannot do; control characters removed and anything that looks like a secret hidden by the app) and `introduction` (≤ 400 characters). The server must not log them (they are the person's words) and passes them to Cartesia only.

### What the app does (built)

- The host asks for the session with `instructions` and `introduction` in the body, accepts an answer whose `url` is the managed-agent endpoint, and reads `tools`.
- The page speaks the `/v1` protocol when the session is for it (`session_create`, `audio_input`, `session_ready`, `audio_output`, `audio_output_clear`, `error`), the stream protocol otherwise. The face hook, the barge-in, the cap and `POST /v1/calls/end` work the same on both.
- On `client_tool_call` for `ask_agent` (one at a time per session), the page posts `{ request }` to the host's `/kybernos-call/agent-tool`; the host sends it to the call's session as a turn, collects the assistant's text until the turn ends, and answers it (≤ 4000 characters); the page sends `client_tool_result`. Failures are results with `is_error: true` and a plain sentence (« there is no session to ask », « the assistant did not answer in time », « the assistant could not be asked »). Any other tool name is an `is_error` result. A call with no session (opened outside a chat) cannot ask: the prompt then does not mention the tool.
- The prompt says what the tool is and what a filler is when the session has `tools: ["ask_agent"]`, and keeps the « tools are not connected » sentence otherwise.

## Hands-free: long work, a spoken yes, and what is kept (2026-12-19)

- **Long work.** The host answers in slices of 25 s (`status: running | question | screen`); the agent says it is still on it and calls `ask_agent("continue")`. « stop » from the person stops the turn at once.
- **A spoken yes** (`voice-consent.mjs`, `voice-asks.mjs`). Only for a message or an appointment sent through a connected app, and only when everything it does can be read aloud. The words are those of the person's own turn (`turn_ended`, role `user`), heard after the question was asked to the end; what the agent claims they said counts for nothing. Payment, deletion, password, a command, an attachment, an application of the Mac: the buttons of the call panel, never the voice.
- **A request nobody spoke** (`own: false`): the page says when the agent calls the tool with nobody having spoken since the last answer. It runs, but does not count as the person's word, so a web page read out cannot lift the question asked after reading the web (`kybernos.voiceRequests`, read by kybernos-cloud).
- **On a cloud computer** a chat opened there directly asks nothing before using a connected app; during a call it does.
- **Call history** (`history`): `all`, `actions` or `nothing`. The last two work in a side chat removed when the call ends (`temporary.mjs`); a plugin that keeps words asks `kybernos.temporarySessions` first. This covers this computer only: the speech service keeps its own transcript until the server deletes the call there, which is not built.
- **Known limits.** In `attach` mode the engine's browser belongs to one chat at a time, so a temporary chat cannot use it while another holds it (`launch` mode gives each its own). Clicking or typing on a web page asks on the screen each time.

Played end to end on 2026-12-19 on a sandbox with the real engine and page, headless; the model, the speech service, the platform and the Mac driver were stand-ins. Not played: a real voice, a real send, a real window, a real cloud computer.

## Which agent did this call use? (and the portrait the face needs)

Two ways to tell, without reading a log.

- **The panel.** A full-agent call shows one line under the buttons (`data-kb="kybernos-call-agent-limits"`):
  « voice agent: **uses its tools (ask_agent)** » (`data-agent="app"`: the managed-agent endpoint, `ask_agent` is attached) or
  « voice agent: follows the role's instructions, **without its tools** » (`data-agent="phone"`: the phone-line agent on the stream endpoint). The line is drawn from what the server's answer really carried
  (`protocol: "v1"` and `tools` containing `ask_agent`), never from a setting.
- **The session answer.** `POST /kybernos-call/agent-session` returns `protocol: "v1"` and `tools: ["ask_agent"]` for the in-app agent, nothing of the two for the phone-line one. The `url` tells the same:
  `…/v1/agents/websocket/…` (in-app) or `…/agents/stream/…` (phone line). A call with the phone-line agent means the server answered with `CARTESIA_AGENT_ID`, not `CARTESIA_APP_AGENT_ID`
  (not set, or an older server): the page cannot choose, it follows the answer.

**The face is drawn from a picture, so a video call needs a portrait.** The surface that opens the call gives it (`portrait`: an address or a data URL): a team member's call passes the role's portrait (generated, or
**the person's own picture** uploaded on the role's Persona page, `POST /kybernos/member-avatar-save`, 3 MB at most, PNG/JPG/WebP/GIF), Kaby's call passes Kaby's own portrait. With none, the call is **voice only
and the panel says so** (« This member has no portrait yet: … add one on its Persona page », or « Kaby has no portrait yet … ») and **no face card is woken or asked for**, so nothing is billed for a face that cannot be drawn.

## While the assistant looks something up: « typing… » and a soft keyboard

From `client_tool_call` (`ask_agent`) to its `client_tool_result` the panel says **« typing… »** (`state.typing`, the mood line) and plays a **synthesized keyboard** (`typingSound` in `client.js`: short filtered
noise bursts at an uneven pace, a longer pause now and then, a deeper « space bar » once in a while, made with WebAudio, no audio file in git). The sound follows the panel's « Sounds » button (off = no keyboard, the state
still shows) and stops at the result, on an error, and when the call ends. The face does **not** look down or move its hands: FlashHead draws only from the audio it is sent (see « Idle motion of the face » below).

## Idle motion of the face (findings, nothing deployed)

- The face service computes a chunk every `slice_frames / fps` seconds **whether or not the agent speaks** (silence is a chunk of zeros through the same model), so any idle audio costs no more GPU time than silence. The page sends nothing in silence today, so the model gets zeros: a nearly still picture.
- The page decides what audio the service gets. A very quiet idle signal (peak under 300, which the service still counts as « not voiced ») sent by the page needs **no redeploy**; the face's own chunk audio comes back and is played, so the page would play zeros for unvoiced chunks. Whether it gives blinks and small movements, or mouth twitching, must be tried on a real card (one short test call).
- Hands, gaze or a « looks down » pose are not possible: the model has no control input but audio.

## What the app adds on its own side

- `GET /kybernos-call/status` also says `callMode`, `agentSignedIn`, `defaultMode`, `limits`, and for the face `faceProvider`, `faceQuality`, `faceWaitSeconds` (no secret).
- Cap: the page hangs up at the smaller of the server's `max_seconds` and Settings › Audio & Video Calls › « at the most » minutes.
- **A face on top**, two ways: Kybernos's own face (next section, built), or a stage another bundle registers (`registerFaceStage`, last section).

## The Kybernos face (FlashHead on a rented card)

Status: **app side built and tested against stand-ins (2026-12-06); neither the server routes nor the face service are deployed.** Nothing here was run against a real card.

It applies to a **video call in full agent mode** with the Kybernos face chosen (Settings › Audio & Video Calls › Providers › Face › « Kybernos face », or `open({ face: 'kybernos' })`). It never applies to the chain of stages.

### Who asks what, and when

```
click on the call button (microphone granted) ── POST /kybernos-call/face-wake ──▶ host ── seam ── POST /v1/calls/face-wake ──▶ server wakes the card (cold start: 65 to 176 s measured on the small card)
agent session granted ───────────────────────── POST /kybernos-call/face-session ─▶ host ── seam ── POST /v1/calls/face-sessions ─▶ { url, token }
page ── wss <url>?token=<token> ──▶ the face service (FlashHead on Modal): `start` with the portrait, then the agent's voice
```

- **Wake**: at the click on the call button (right after the microphone is granted, so a refused microphone wakes nothing), and by `window.__KB_CALL__.wakeFace()` for a surface that shows a face before any call (the « Face » page of the spokesperson, on opening): it does nothing unless calls are the full agent with the Kybernos face. The host sends **at most one wake a minute per quality**, whatever the page does. A failed wake is not shown (the session asks the card to come anyway).
- **Quality** comes from Settings only: `smooth` (default) = the small card (`lite`, L40S, about 3.3 ¢/min), `high` = the big card (`pro`, H100, about 7.2 ¢/min). The page cannot ask for either. A server that answers `high` to a `smooth` request is refused by the host (`bad-session`): the big card is never started on its own. A `smooth` answer to a `high` request is taken and the panel says « High quality is not available right now: Smooth face ».

### `POST /v1/calls/face-sessions` (server)

Same authentication as the agent's session (account bearer added by `kybernos-cloud`; the seam lets exactly these paths through, POST only).

Request body: `{ "quality": "smooth" | "high", "purpose": "call" | "test" }`.

Answer `201` (or `200`): `url` (required: `wss://<…>.modal.run`, `<…>.kybernos.app` or `<…>.kybernos.dev` (or a loopback `ws://` for a stand-in), no credentials, no query, no fragment; the page appends `?token=`), `token` (required, 8–4096 of `A-Za-z0-9._~+/=-`, short, valid for this call), `quality` (what the server actually serves), `max_seconds` (30–3600), `expires_in` (10–3600). Anything else is dropped. Refusals: the same table as the agent's session (401, 402, 403, 404, 429, 503); the app then **goes on as voice only** with a sentence.

### `POST /v1/calls/face-wake` (server)

Request body `{ "quality": "smooth" | "high" }`. Answer `200`, `201` or `202` (`{ "state": "starting" | "warm" }`); the answer's content is not used. The server wakes the container (a call of the service's `warm` method) and must not keep it warm: the service shuts down 90 s after the last conversation.

### The socket (page ⇄ face service)

Written from the prototype (`kybernos-livekit-spike/avatar-proto/flashhead/fh_modal.py`, private repo, `fh.html`, measured 2026-12-06). One conversation at a time per container.

- Page → face, once open: `{ "type": "start", "image": "<base64 PNG, 512 × 512>", "crop": true, "codec": "h264" | "jpeg" }`. The portrait is the one of the spokesperson's Identity (`open({ portrait })`: an address or a `data:` URL), cut to its centre square and resized to 512 × 512 **in the page**. `h264` when the browser can decode it (WebCodecs `VideoDecoder`, `avc1.42E01F`), else `jpeg`.
- Face → page: `{ "type": "ready", "model", "chunk_ms", "codec" }` when the card is up (after the cold start), or `{ "type": "busy" }` then close (another conversation is on this container), or `{ "type": "error" }`. A wrong token is refused at the upgrade.
- Page → face, binary, from `ready` on: every `media_output` chunk of the agent, 16 kHz PCM16, as it comes. `{ "type": "clear" }` when the agent sends `clear` (a barge-in).
- Face → page, binary, about every `chunk_ms`: `u32 LE` length of a JSON header, the header `{ frames, audio, sizes[], keys[], codec, ms, voiced, k }`, `audio` bytes of PCM16 16 kHz, then the pictures (H.264 packets, or JPEG files). **The voice plays from this chunk** (the service gives back what it was handed, padded with silence): the page schedules it 0.2 s ahead of the audio clock and stamps the pictures on that clock, 25 a second, so the mouth and the sound cannot drift apart. Before `ready`, and after the face is lost, the agent's voice is played directly: the call is never silent.
- A quiet chunk behind a queue of more than a second is dropped (its pictures are still decoded: H.264 pictures depend on each other). After a barge-in, voiced chunks already in flight are dropped until the agent speaks again.
- Hang-up (or any end of the call: error, cap, new call): the page closes the face socket with code `1000`, reason `call ended`. The card then goes off by itself 90 s later.

### What the person sees

| State | Panel |
|---|---|
| Face asked | the video area opens, « The face is starting… 12 s » on it and « (the voice already works) » under the header; the agent's voice is heard directly |
| Face ready | the face is drawn (512 × 512, centred); the voice now plays from the face's chunks |
| Not ready after `faceWaitSeconds` (Settings › Audio & Video Calls, 25 s by default, 5–240) | the area folds, « The face is not ready yet: the call goes on as voice only. It will show as soon as it is ready. »; a face that comes later still shows. Given up after four minutes (the socket is closed) |
| `busy` | « The face is busy: another conversation is using it. Voice only call. » |
| Refused session | one sentence per reason (budget, plan, too many, server too old, not set up, unreachable), always « voice only call » |
| No portrait / unreadable | « No portrait for this face: voice only call. » |
| Lost during the call | « The face stopped: the call goes on as voice only. » and the voice is direct again |

**Not covered here** (next steps of the plan): what the face costs and the caps (the server counts them, step 4), the test button of the spokesperson (step 5).

## The face hook (a stage another bundle registers)

```js
const withdraw = window.__KB_CALL__.registerFaceStage({
  id: 'flashhead',
  // Called when the agent has answered, on a video call. May take minutes (a cold GPU): the call is voice only until it resolves.
  start: async ({ sampleRate /* 16000 */, container, language, name }) => ({
    element,                       // optional: a node the panel puts in its picture area
    onAudio (pcm16, { at, seconds }) {},   // every chunk of the agent's voice: Int16Array, 16 kHz mono; `at` = when it plays (AudioContext time)
    onClear () {},                 // the person spoke over the agent: forget what was queued
    close () {}                    // hang-up: stop the GPU, free the picture
  })
})
```

A stage that throws, or never resolves, leaves a working voice call (« The face could not start: voice only call. »).

## Tests and stand-ins

`test-agent.mjs` (host half, with the end of a call and every refusal), `test-persona.mjs` (the prompt and first sentence: sources, cap, secrets, ids, through the host), `test-agent-tool.mjs` (the `ask_agent` turn: text, tools used, size cap, timeout, one at a time, refusals, the session the server hands out), `test-client-agent.mjs` (page half, with the end of a call at every exit), `lib-fake-agent.mjs` (a fake session server and a fake speech agent with a real websocket handshake, also used by the sandbox check), and `packages/kybernos-cloud/test-cloud-seam.mjs` (the paths the seam lets through).

The face: `test-face.mjs` (host half: addresses, quality, wake limit, refusals), `test-client-face.mjs` (page half, in a fake browser with a fake decoder and a virtual clock), `lib-fake-face.mjs` (a fake face service that speaks the protocol above over a real websocket: `ready` after a settable delay, `busy`, chunks with a JSON header, `clear`; used by the sandbox check).
