# Call « full agent » mode: the session contract (Kybernos app ⇄ Kybernos server)

Status: **app side built and tested against stand-ins (2026-12-06); the server side is written (kybernos-server ADR 0086: `POST /v1/calls/agent-sessions`, `face-sessions`, `face-wake`, `end`) and not deployed.** This page is the contract both sides keep.

## What it is

A call can be made two ways (Settings › Calls › Options › Call mode, `use.agent` in `settings.json`):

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

Request body (JSON, at most 8 KB):

| Field | Type | Meaning |
|---|---|---|
| `language` | `"auto"` or a language code (`fr`, `en`, `pt-BR`…) | The call language of Settings › Calls. `auto` = the server decides (the person's profile language). |
| `purpose` | `"call"` or `"test"` | `test` is the « Call me to test » button: the server may apply a shorter cap and a daily count. |
| `name` | string, optional, ≤ 60 chars | The name to answer as, when the surface has one. |

Answer `201` (or `200`), JSON:

| Field | Required | Rule the app checks |
|---|---|---|
| `url` | yes | `wss://<anything>.cartesia.ai/…` with no credentials, query or fragment (a loopback `ws://` is accepted for a stand-in or a development server). Anything else makes the session unusable (`bad-session`). |
| `token` | yes | A short-lived access token for that socket, 8–4096 characters of `A-Za-z0-9._~+/=-`. Valid for the call only. |
| `version` | no | `YYYY-MM-DD`, the protocol version the page sends as `cartesia_version` (default `2026-08-14`). |
| `call_id` | yes (a UUID) | The id of this call: the app sends it back in `POST /v1/calls/end`. Without one (an older server) the app has nothing to end. |
| `voice_id` | no | The voice to speak with (sent as `config.voice_id` in the `start` event). Absent: the agent's own. |
| `introduction` | no | The first sentence, ≤ 400 characters (sent as `agent.introduction`). Absent: the agent's own. |
| `max_seconds` | no | 30–3600: the server's cap on this call. The page hangs up at the smaller of it and Settings › Calls › maximum length. |
| `expires_in` | no | 10–3600: how long the session may wait to be used. |

Any other field is dropped by the host.

### Refusals

The body of an error is `{ "error": "<snake_case code>", "message", "request_id", "retry_after"? }`. The app words each case for the person; the code is kept for support.

| Status | Code | The person reads (English; the French is in `client.js`) |
|---|---|---|
| 401 | — | « Sign in to Kybernos to call with the full agent, or choose “By stages” in Settings › Calls. » |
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

- hang-up, an agent or socket error, a socket that never opened, a browser that cannot play audio, the cap (`max_seconds` or Settings › Calls › « at the most »);
- a new call, which first ends the one in progress;
- the page closing or reloading (`pagehide`): a `fetch` with `keepalive`, else `navigator.sendBeacon`, to the host's `/kybernos-call/agent-end`; the page does not wait for the answer; the plugin being switched off during a call does the same;
- a host that does not answer is asked once more after 1.5 s; the server treats a repeat as a success that changes nothing.

Request `{ "call_id": "<the session's UUID>" }`; the app **never** sends it without an id (an end without one closes every open session of the person). Answer `200 { "ok": true, "ended": <how many sessions> }`. Ending the agent's session also ends the face on it. Twice, or after the session expired: `200` with `ended: 0`. A call that is not the person's: `404`, which the app takes as « nothing left to end ». The host also ends, before asking for a new session, the sessions it opened and never closed (the browser died): a `409 call_in_progress` caused by one of them never reaches the person.

A browser that is killed, or a computer that loses its network, cannot tell the server: that call is billed at its longest (180 s for a test), and the server's `calls-settle` job closes it. It is the price of the app not holding the bill.

## The socket (page ⇄ speech agent)

Written from the working prototype (`avatar-proto/fh.html`, 2026-12-05); the field names are the speech service's.

- Page → agent, once open: `{ "event": "start", "stream_id": "<random>", "config": { "input_format": "pcm_16000", "output_audio_delivery": "speaking_pace", "voice_id"?: "…" }, "agent": { "introduction"?: "…", "system_prompt"?: "…" } }`. `agent.introduction` and `agent.system_prompt` are the speech service's documented **per-call overrides** ("Overrides the agent's system prompt for this call", https://docs.cartesia.ai/api-reference/agents/websocket, checked 2026-12-06): they apply to this call only and the agent's own configuration is not changed. The doc states no length limit; the app sends at most 6000 characters.
- Agent → page: `{ "event": "ack", "stream_id": "…" }` (the page then starts sending the microphone and shows the call as live; no `ack` within 12 s is a failed call), then `media_output` (`media.payload` = base64 of 16 kHz 16-bit mono little-endian PCM), `clear` (the person spoke over the agent: drop what is queued), `error` (`message`).
- Page → agent, while live: `{ "event": "media_input", "stream_id": "<the ack's, else the page's>", "media": { "payload": "<base64 PCM16 16 kHz>" } }`, about every 40 ms.
- Hang-up: the page closes the socket with code `1000` and reason `session completed`.

## Who the agent is on this call (the system prompt) and what is NOT inherited

Left alone the speech agent speaks with the prompt of the phone line it was made for (appointments). So the **host** builds, for each call, a system prompt and a first sentence (`call-persona.mjs`) and gives them to the page next to the session (`systemPrompt`, and `introduction` when the server named none). **The Kybernos server is not involved and sees none of it**: the page's request to the host names the role (`roleId`, `kyberId`) and the interface language, and the host forwards only `language`, `purpose`, `name`. A `system_prompt` in the server's answer is ignored.

| Source | Where | Used for |
|---|---|---|
| A team member | `<DSH home>/kybers/<kyberId>/kyber.yml`: the role's `prompt` (and `role` / `name`), the team's `mission` | « Your instructions », « Your team's mission » |
| Kaby (no role), or a role with no prompt | the person's custom instructions: the marked section of `<DSH home>/AGENTS.md` (Kaby › Instructions) | « The person's own instructions for every assistant » |
| Always | the name (the member's, else Kaby), the call language (Settings › Calls; `auto` = the person's own), how a spoken answer sounds (one to three short sentences, no lists, markdown or links), and what this call cannot do | the fixed part, never cut |

Rules: at most **6000 characters** (the person's text is cut at a word, with a mark: instructions 3200, mission 600, general instructions 1400; the fixed part always stays), control characters removed, **nothing that looks like a key, a token, a password or a private key** (replaced by `[hidden]`), and an id reaches a path only if it is of the plain shape (no `/`, no `..`). The first sentence is a greeting in the call's language (`auto`: the interface language) unless the server gave its own `introduction`; for a language with no greeting the agent's own stays.

The text **does leave this computer**: it goes to the speech service the person is calling, as in any full-agent call, and nowhere else.

**What is NOT inherited, said plainly** (here, in the agent's own prompt, in Settings › Calls and on the call panel):

- the Kybernos **tools, files, memory and apps** of the session: the agent cannot use them during the call; the prompt tells it to say so in one sentence and offer to do it in the chat afterwards;
- the speech agent's **own tools** (the phone line's appointments) stay attached to every call for now: a prompt cannot detach them. The prompt tells the agent not to offer them unless the role's instructions are about that. Detaching them is a change of the agent on the speech service, not of the app;
- the session's **thread**: the words of a full-agent call do not enter it.

The panel says it on every full-agent call (« voice agent: follows the role's instructions, without its tools »), and Settings › Calls › Call mode says it in full.

## What the app adds on its own side

- `GET /kybernos-call/status` also says `callMode`, `agentSignedIn`, `defaultMode`, `limits`, and for the face `faceProvider`, `faceQuality`, `faceWaitSeconds` (no secret).
- Cap: the page hangs up at the smaller of the server's `max_seconds` and Settings › Calls › « at the most » minutes.
- **A face on top**, two ways: Kybernos's own face (next section, built), or a stage another bundle registers (`registerFaceStage`, last section).

## The Kybernos face (FlashHead on a rented card)

Status: **app side built and tested against stand-ins (2026-12-06); neither the server routes nor the face service are deployed.** Nothing here was run against a real card.

It applies to a **video call in full agent mode** with the Kybernos face chosen (Settings › Calls › Providers › Face › « Kybernos face », or `open({ face: 'kybernos' })`). It never applies to the chain of stages.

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

Written from the prototype (`avatar-proto/flashhead/fh_modal.py`, `fh.html`, measured 2026-12-06). One conversation at a time per container.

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
| Not ready after `faceWaitSeconds` (Settings › Calls, 25 s by default, 5–240) | the area folds, « The face is not ready yet: the call goes on as voice only. It will show as soon as it is ready. »; a face that comes later still shows. Given up after four minutes (the socket is closed) |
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

`test-agent.mjs` (host half, with the end of a call and every refusal), `test-persona.mjs` (the prompt and first sentence: sources, cap, secrets, ids, through the host), `test-client-agent.mjs` (page half, with the end of a call at every exit), `lib-fake-agent.mjs` (a fake session server and a fake speech agent with a real websocket handshake, also used by the sandbox check), and `packages/kybernos-cloud/test-cloud-seam.mjs` (the paths the seam lets through).

The face: `test-face.mjs` (host half: addresses, quality, wake limit, refusals), `test-client-face.mjs` (page half, in a fake browser with a fake decoder and a virtual clock), `lib-fake-face.mjs` (a fake face service that speaks the protocol above over a real websocket: `ready` after a settable delay, `busy`, chunks with a JSON header, `clear`; used by the sandbox check).
