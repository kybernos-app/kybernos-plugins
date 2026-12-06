# Call « full agent » mode: the session contract (Kybernos app ⇄ Kybernos server)

Status: **app side built and tested against stand-ins (2026-12-06); the server route does not exist yet.** This page is what the server has to offer.

## What it is

A call can be made two ways (Settings › Calls › Options › Call mode, `use.agent` in `settings.json`):

| Mode | Setting | What happens |
|---|---|---|
| **By stages** (default) | `stages` | The chain of `kybernos-call`: LiveKit room, a worker that listens (Groq), the session's own model that answers, the app's voice engine that speaks, an optional LiveAvatar face. |
| **Full agent** | `cartesia` | ONE speech agent listens, thinks and speaks by itself, as it does on the phone line (same voice, same instructions, same tools: they live on the server, in the agent's own configuration). The page talks to it directly over a websocket. No LiveKit, no worker, no Groq key. |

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
| `call_id` | no | An id for the server's own records. |
| `voice_id` | no | The voice to speak with (sent as `config.voice_id` in the `start` event). Absent: the agent's own. |
| `introduction` | no | The first sentence, ≤ 400 characters (sent as `agent.introduction`). Absent: the agent's own. |
| `max_seconds` | no | 30–3600: the server's cap on this call. The page hangs up at the smaller of it and Settings › Calls › maximum length. |
| `expires_in` | no | 10–3600: how long the session may wait to be used. |

Any other field is dropped by the host.

### Refusals

The body of an error is `{ "error": "<snake_case code>" }`. The app words each status for the person; the code is kept for support.

| Status | Meaning | The person reads |
|---|---|---|
| 401 | not signed in / token refused | « Sign in to Kybernos to call with the full agent… » |
| 402 | the call budget of the account is used up (`call_budget_exhausted`) | « The call budget of your account is used up. » |
| 403 | the plan has no agent calls (`call_not_in_plan`) | « Your plan does not include the full agent. » |
| 404 | an older server | « This Kybernos server does not offer the full agent yet. » |
| 429 | today's cap (`call_daily_cap`, optional `retry_after` in seconds) | « Too many calls today: try again later. » |
| 503 | the speech service is not set up on the server (`not_configured`) | « The call service is not set up on the Kybernos server yet. » |
| 0 / network | the server cannot be reached | « The Kybernos server is not answering. Check your internet connection… » |

The server is where the **caps and the bill live** (budget, daily count, test cap): the app asks, the server decides before it opens a session.

## The socket (page ⇄ speech agent)

Written from the working prototype (`avatar-proto/fh.html`, 2026-12-05); the field names are the speech service's.

- Page → agent, once open: `{ "event": "start", "stream_id": "<random>", "config": { "input_format": "pcm_16000", "output_audio_delivery": "speaking_pace", "voice_id"?: "…" }, "agent": { "introduction"?: "…" } }`.
- Agent → page: `{ "event": "ack", "stream_id": "…" }` (the page then starts sending the microphone and shows the call as live; no `ack` within 12 s is a failed call), then `media_output` (`media.payload` = base64 of 16 kHz 16-bit mono little-endian PCM), `clear` (the person spoke over the agent: drop what is queued), `error` (`message`).
- Page → agent, while live: `{ "event": "media_input", "stream_id": "<the ack's, else the page's>", "media": { "payload": "<base64 PCM16 16 kHz>" } }`, about every 40 ms.
- Hang-up: the page closes the socket with code `1000` and reason `session completed`.

## What the app adds on its own side

- `GET /kybernos-call/status` also says `callMode`, `agentSignedIn`, `defaultMode`, `limits` (no secret).
- Cap: the page hangs up at the smaller of the server's `max_seconds` and Settings › Calls › « at the most » minutes.
- **A face on top** (`registerFaceStage`, below) is not built here: the page hands every chunk of the agent's voice to a registered stage, which draws its own picture.

## The face hook (for the face stage to come)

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

`test-agent.mjs` (host half), `test-client-agent.mjs` (page half), `lib-fake-agent.mjs` (a fake session server and a fake speech agent with a real websocket handshake, also used by the sandbox check), and `packages/kybernos-cloud/test-cloud-seam.mjs` (the one path the seam lets through).
