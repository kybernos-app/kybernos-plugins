# `@local/kybernos-call` (`packages/kybernos-call`)

Talk to your assistant, or to a member of your team, out loud, from any chat session. A LiveKit room carries the voice, a
listening worker (Python) started by the host hears you, and what it hears becomes a **real turn of the session**: the
session's own model, tools and permissions answer, and that answer is what the call speaks.

It was split out of the core bundle (`@local/kybernos`) on 2026-10-08; the core keeps only the two buttons of a member card, which
reach this bundle through one seam.

## Where to find it

- **The call button in the chat header** of every session (next to the app's own controls; when the chat header is folded, open « Show chat tools » first): ONE button, a phone with a small arrow. The click is the voice call; the arrow opens a menu: voice call, video call (off, with « key missing » and the reason, while no face provider is set), call settings. The call belongs to the session, not to a team. On a phone the arrow is parked and the « … » sheet lists the video and settings buttons (hidden on a wide screen, `.kbcl-flat`).
  During a call the button becomes a red "Hang up". The video call stays off, with the reason, until a LiveAvatar key is set.
  It calls the session's assistant, with the language, mode and face of the agent it is for (Kaby's own, from Kaby's sheet), else the app's.
- **Call / Video on a team member's card** (the crew view of `@local/kybernos`): that member, with its own voice. These two buttons
  call `window.__KB_CALL__.open({ sessionId, kyberId, roleId, name, mode, voice })`; without this bundle the seam does not exist and
  the buttons are hidden.
- **Each agent's own pages** (Settings › Audio & Video Calls used to hold these for everyone): its **Voice** page has the call language, the call mode and
  « Call me to test »; its **Face** page has the face provider, the Kybernos face quality, « Use for … » and « Test a video call ». The cards are
  built by the core `@local/kybernos` client and shared as `window.__KB_AGENT_CALLS__` (`Voice`, `Face`, `kabyVoice`, `test`): they are on the
  spokesperson's sheet, on a team role's « Calls and face » section and on Kaby's sheet (Kaby's own old cards stay as the fall-back when this
  bundle is absent). Each saves only that agent's values; a field the agent leaves out follows the app (below).
- **Settings › Audio & Video Calls**, in three tabs and a "?" that explains each (setups since 2026-12-06, `call-setups.mjs`):
  - **Setups**: laid out like Settings › Kybernos Connect: three tiles (setups, the default one, linked agents), the list (search, filters
    All / Kybernos / Web / Phone / To set up; « Managed by Kybernos » first, then « Your setups ») and the selected setup's page. A setup is a
    whole call chain with a name: Listen, Think, Speak, Face (optional) and a Line of one or more transports. Its page shows the **channels**
    it can serve (call in the app, website, widget, phone, WhatsApp, Telegram), worked out by the host from its blocks, each with its
    reason and, when a transport is missing, an « Add … » fix; the **chain**, each block opening the **block picker** (the model picker of
    Models: a list grouped by Kybernos / your keys / your Models / this computer / free, and on the right the block's own keys, model and
    test); its **voice** on the Speak engine (the fallback when an agent has none of its own); the **agents** linked to it; « Use as
    default », « Duplicate », « Delete ». The two **Kybernos setups** (Kybernos Voice, Kybernos Video: the Kybernos agent on the web and on
    the person's Kybernos number) are locked: « Duplicate to customise ». They show a price only when the catalogue gives one (none yet:
    the server's billing of these minutes is a separate piece of work).
  - **Health**: one button, **Check everything**: the microphone, the listening key, a sentence through the voice engine, the face
    account, the LiveKit line and the call engine, each with a sentence that says what to do. A missing call engine can be **installed in
    one click**. It checks the default setup.
  - **Options**: what holds for every setup: small sounds, when a call hangs up by itself, the wait for the Kybernos face, the audio
    models found in Models (« Check these models ») and the cloned voices (ElevenLabs: key, model, the upload switch, the clones).
- **One place to set things up: Settings › Audio & Video Calls.** There is no pop-up wizard. When a call cannot start for want of a key or a setting,
  the panel says so and has an "Open Settings › Audio & Video Calls" button; the arrow beside the phone at the top right of a chat (« Call settings… ») goes to
  the same page, on its Setups tab. The face is optional: without one a video call is a voice call, and the « Call in the app » channel
  says so.

## Two ways to call: by stages, or with a full agent

Per agent: its Voice page › **Call mode** (the app default is the full agent since 2026-12-06). **By stages** (everything above) is the chain: LiveKit, a listening worker, the session's own model, the app's voice engine, an optional LiveAvatar face. **Full agent** is the other way (its prompt for each call is built here from the role's or Kaby's instructions and sent in the `start` event; the Kybernos tools and the speech agent's own appointment tool are **not** handled, see the contract): ONE speech agent (Cartesia) listens, thinks and speaks by itself, like on the phone line. The page talks to it directly over a websocket (`client.js`: microphone as 16 kHz PCM through an AudioWorklet, the agent's voice played as it arrives, a barge-in clears the queue). It needs no LiveKit, no worker and no Groq key, and no key at all: the host asks the **Kybernos server** for a short session `{ url, token }` through the `kybernos.cloud` seam (`call-agent.mjs`; `POST /v1/calls/agent-sessions`), so the person must be signed in, and the speech service's key never reaches the app or the page. The contract, the refusals and the socket are in [`docs/dev/call-agent-contract.md`](../../docs/dev/call-agent-contract.md). The server route does not exist yet (the app side is tested against stand-ins), so the mode only works once a server offers it; until then picking it says « This Kybernos server does not offer the full agent yet ».

A **face** for that mode, built 2026-12-06 (against stand-ins: no real card has run it): **Kybernos face** (Settings › Audio & Video Calls › Providers › Face). On a video call, the page opens a websocket to Kybernos's own face service (FlashHead on a rented card; its address and a short token come from the Kybernos server through the same seam: `face-session`), sends it the portrait (`open({ portrait })`, the spokesperson's Identity, resized to 512 × 512 in the page) and the agent's voice, and plays what comes back (voice and pictures together, so the lips and the sound stay aligned). The card takes minutes to start cold, so it is woken at the click on the call button (`face-wake`; `window.__KB_CALL__.wakeFace()` for a page that shows a face before any call); the call begins as voice only (« The face is starting… »), the face joins when it is ready, and after the wait of Settings (25 s by default) or if it is busy, refused or lost the call goes on as voice only with a sentence. Quality: **Smooth** (default, the small card) or **High quality** (the big card, only when Settings says so). The contract, the socket and the states are in [`docs/dev/call-agent-contract.md`](../../docs/dev/call-agent-contract.md); the server routes do not exist yet. Another bundle can still register its own face with `window.__KB_CALL__.registerFaceStage({ id, start })`: it is started on a video call when the Kybernos face is not the chosen one.

The microphone is now asked for **first**, in both ways, before a room, a worker or a session is asked for: a blocked, missing or busy one is a sentence in the panel (« The microphone is blocked. Allow it in the browser… ») with « Try again ». A LiveKit line that does not answer is « The LiveKit line is not answering… », not « HTTP 0 ».

## The audio models you already have

The Models page lists models. The core (`@local/kybernos`) reads that list and sorts the audio ones by what their names say (`audio-models.mjs`:
`listen`, `speak`, `realtime`), whichever provider they come from, and then finds **how each one is asked** (`audio-probe.mjs`): a gateway TTS
that wants the text as an *assistant* message, a gateway ASR that wants the audio alone, OpenAI's own `/audio/speech` and `/audio/transcriptions`,
DashScope's realtime socket (it answers `session.created`). It sends a few words, or a speaking model's sentence to a listening one, with the key the
app already holds for that provider; the key never leaves the process. What it found is remembered (`models-audio.mjs`) and looked for again
once if it stops working.

- **Speak**: the core has a `models` voice engine, so a speaking model is a voice like any other (the member card, Listen in Settings, and a call).
  A model that needs a reference voice or a description (`voiceclone`, `voicedesign`) is listed but not used yet.
- **Listen**: the provider **A model from your Models** (the worker's `HostSTT` sends each sentence to the host, which asks the model), or **App
  dictation** (the model the app's microphone button already uses).
- **Realtime** models are detected and their connection checked ("Check these models" on the Options tab); using one as the whole call is not built.
- Measured on the user's own plans (2026-10-08): a Xiaomi MiMo TTS and ASR work end to end, but a gateway TTS takes 4 to 8 s per sentence and the
  ASR mishears French (the app's own dictation did better), so for live calls Edge, Piper or Groq are faster; Qwen's TTS has no HTTP way found
  (it probably speaks over the realtime socket), and its ASR is the app's dictation.

## First call

1. Click the phone in the chat header (open « Show chat tools » first if the header is folded; the arrow beside it is for the video call and the call settings). On a machine with nothing set up the panel says so and opens Settings › Audio & Video Calls: the Overview lists what is missing, each with a "Set up" button.
   By hand, every key is in Settings › AI Providers and Models › **Your keys** (since 2026-12-07; this bundle draws that tab through
   `window.__KB_CALL_KEYS__`): the LiveKit address, key and secret (a free LiveKit Cloud project is enough), the Groq key (listening), the
   ElevenLabs and LiveAvatar keys. Each has a **Test** button. A block of a setup only says whether its key is there, with « Add it in Your keys › ». Keys are written to `kybernos/livekit.env` (private file) and are
   never shown again.
2. The worker's Python environment, once: Settings › Audio & Video Calls › Health › **Install in one click** (it runs `uv venv` and `uv pip install -r
   agent/requirements.txt` for you, under `$DSH_HOME/kybernos/appel-venv`; with no `uv` it uses a Python 3.10+, and with neither it says what to
   install). The host starts the worker itself at the first call.
3. Click Call. Allow the microphone. Speak. With several microphones (a laptop and a headset) the panel lets you switch to the right one during the call. If the worker could not start, the panel says why (for instance a missing worker environment) instead of staying silent.

When the host half does not answer, the panel tells the two cases apart. A refused connection (DSH restarting), a 500, a page that is
not JSON or `ok:false` say "Cannot reach the call service — try again" with a **Try again** button that re-runs the same call; only a
404 (the routes are not mounted: DSH was not restarted after an update) says "Calls are not loaded yet: restart DSH once". The
panel of a call that never started closes with "Close", not "Hang up". Settings › Audio & Video Calls saves say the same instead of "refused".

A face (a `video` call) needs the LiveAvatar provider chosen, with its key and avatar id (Providers › Face); without them, or with "No face", the call stays voice only. A member's own voice
needs nothing: it is the one chosen on its card. A voice made from a recording needs an ElevenLabs key and the switch on its provider page.

## How a call works

1. `POST /kybernos-call/token` returns a LiveKit room-join token (an HS256 JWT forged with `node:crypto`), starts the worker if it is not
   running, waits for it to register, and wakes it on the new room by explicit dispatch (`agent_name = kybernos-appel`).
   The worker takes the job whatever the machine's load (`load_fnc` returns 0, two warm processes): LiveKit's production default stops
   offering jobs above 70 % CPU, which on a busy laptop meant a call that never connected (measured 2026-10-08).
   **Who the call is with travels with the room**: the dispatch metadata carries `{ sessionId, kyberId, roleId, name, mode, language,
   voice, brain, limits }`, each field checked by the host (`callMetadata`). The worker serves many rooms, so none of it lives in its
   environment. What a surface does not say (mode, language, the assistant's voice) is filled from the settings.
2. The browser loads the LiveKit SDK (`/kybernos-call/vendor/livekit-client.js`, 2.22.3, Apache-2.0, at the first call only), joins the
   room, publishes the microphone and attaches the tracks it receives. The panel says "waiting for the assistant…" until the worker is in the room; if nobody has come after 15 s it says so and
   points to `kybernos/logs/appel-agent.log` (a worker that never got the job is otherwise silent).
3. The worker (`agent/agent.py`) reads the metadata (`agent/call_meta.py`), listens (Groq Whisper, in the call's language, or detecting
   it when it is `auto`), shows a face only on a `video` call, and POSTs every sentence it heard to `/kybernos-call/utterance`, which sends
   it to THAT call's session (`session/prompt`). If a turn of the session is already running, the words go in as `steer` (they correct
   it); otherwise they queue.
4. **One brain.** With a session behind the call (`brain: session`) the worker's small model does NOT answer (`StopResponse`). The host
   listens to the engine's `session/event` stream (`speech-feed.mjs`) and keeps, for the call's room, what the session's assistant writes;
   the worker long-polls `GET /kybernos-call/speech` and speaks it. Only the LEAD is spoken (`speakable()`): the first paragraph of each message
   (a lead-in ending with a colon takes its list), without code, tables, links, markup, emoji or arrows, cut at a sentence end under 450
   characters; the rest stays in the thread. While a call is live the host adds a short brief to that session's system prompt
   (`call-brief.mjs`, a `systemPrompt.context` chunk that is empty outside a call): answer in one to three spoken sentences, no menu of
   options, agent teams or skills, no closing question, detail after a blank line. Measured on the first call: the answer was "Paris" and a
   voice then read the menu the assistant adds under every answer. If the session is still working after 10 s the voice says one short
   "one moment" in the call's language (it was 3.5 s and came at every turn). Without a session, or on an engine with no event stream,
   the small model answers, so a call is never silent.
   **What the panel shows and plays once connected.** A status line with a dot (amber while connecting, then green "listening", blue
   "thinking" while the session works on what was said, green with a ring while the assistant speaks), a bar that follows your microphone
   (the first thing to look at when nothing answers), and four bars that move with the assistant. Three soft tones, made in the page (no
   audio file): two rising notes when the assistant joins, one blip when the session starts working on what you said, two falling notes at
   hang-up (and a low one on an error). The "Sounds" button turns them off; the choice is kept per browser (`localStorage`). The "thinking"
   state comes from the worker: it sets the participant attribute `kb.working` while the session works (`_working_flag` in `agent.py`).
   **The size of the video window.** A voice call is a 340 px card. A video call opens 560 px wide with a 16:9 picture; a grip at its top
   left corner drags it wider or narrower (the right edge stays put; the arrow keys do the same, Shift for bigger steps), and a button
   next to "Hang up" fills the whole window (Esc brings it back). The width is remembered per browser (`localStorage`), within 300 px and
   the width of the window.
5. **The app's voice.** The worker speaks through the app's own voice engine (`POST /kybernos/tts/speak` of `@local/kybernos`: the one
   behind the member card's Preview, with its engines, a voice per language, a fallback chain and a cache), with the voice picked on the
   member's card and the language of the reply (`agent/call_voice.py`, `agent/host_tts.py`). The member's voice is kept while it speaks
   the language of the reply (or is multilingual, like Edge's `…MultilingualNeural`); in another language the engine picks a voice of that
   language on the same engine. With the call on `auto` a reply is spoken in the language it is written in (`agent/lang_guess.py`: the writing system, then the most common words
   of fr, en, es, de, it, pt, nl, tr; no dependency); one too short to tell takes the language of the last reply, then of what the user said. The speech-to-text's own
   language field came back empty on the first real call, so it is only a fallback. A voice made for another language (an English voice picked in Settings, a
   French reply) is replaced by one of the reply's language: measured, the English voice made Whisper hear "Ui, je ti entesteen, we can now have fun"; the
   replacement made it hear the sentence exactly. Emoji and arrows are not read. macOS `say` stays behind.
6. **A recording as a voice.** If the member's voice is a recording, the host (never the page) reads the recording the app kept, sends it
   once to ElevenLabs (`/v1/voices/add`) and remembers the voice id; the worker then speaks with it (`eleven_multilingual_v2`: any
   language), the app's engine behind it. This happens only if the switch in Essentials is on AND an ElevenLabs key is set: the
   recording leaves the machine, and the settings say so. Without them the member keeps the default voice and the panel says why.
   Deleting the clone (Service tab) removes it at the provider; the original recording stays here.
7. A call hangs up by itself after the silence or the maximum length of Settings › Audio & Video Calls (the worker deletes the room).

## Routes (all under `/kybernos-call/`)

| Route | Method | Notes |
|---|---|---|
| `status` | GET | what is true of the chain (secrets set or not, face provider); never a secret |
| `token` | POST | same origin **and the signed session cookie** (it wakes the worker and spends LiveKit; L3-03); `{ sessionId, kyberId, roleId, name, mode?, language?, voice? }` |
| `agent` | POST | same origin **and the signed session cookie** (it starts and stops a process); `{ action: 'start' \| 'stop' \| 'status' }` |
| `agent-session` | POST | same origin **and the signed session cookie** (it is what a full-agent call costs); `{ language?, name?, purpose? }` → `{ ok, url, token, version, voiceId?, introduction?, maxSeconds?, … }` or `{ ok: false, code, error }`; 401 when signed out of Kybernos, 503 for any other refusal |
| `agent-end` | POST | same origin **and the signed session cookie**; `{ callId }` (a UUID: the `call_id` of the session) → `{ ok, ended }` or `{ ok: false, code, error }` (400 for an id that is not one, 401 signed out, 503 otherwise). The page sends it at **every** end of a full-agent call (hang-up, error, the cap, a new call, the page closing: a `keepalive` request, else a beacon), once per session; the server then stops the bill of the session and of the face on it at the duration it measured, and bills the longest if it is never told. A session this host opened and never closed is also ended before the next one is asked for |
| `agent-tool` | POST | same origin **and the signed session cookie** (it runs a turn of the call's own session); `{ sessionId, request, callId? }` (request ≤ 2000 chars, body ≤ 16 KB) → `{ ok, text, tools, partial? }` (≤ 4000 chars) or `{ ok: false, code, error }` (400 `bad-request`, 502 otherwise). The page forwards the speech agent's `client_tool_call` of `ask_agent` here (`call-tool.mjs`); one at a time per session |
| `face-session` | POST | same origin **and the signed session cookie** (a card that runs is billed); `{ purpose? }` → `{ ok, url, token, quality, model, maxSeconds?, … }` or `{ ok: false, code, error }` (401 signed out, 503 otherwise); the quality is the settings', never the request's |
| `face-wake` | POST | same origin **and the signed session cookie**; wakes the face's card, at most once a minute per quality |
| `utterance` | POST | same origin **and either the worker's one-run secret or the signed session cookie** (the host runs a real turn with the machine's own cookie, so the caller must prove who it is: L3-03); `{ sessionId, text, mode: 'queue' \| 'steer' }` |
| `speech` | GET | same origin **and either the worker's one-run secret or the signed session cookie** (it is the session's own text); `?room=&after=&wait=` a long poll; `known: false` once the room is released |
| `settings` | GET, POST | GET: the settings, which secrets are set, the clones, the five slots, the provider catalogue with each provider's state and settings, every setup with its way of calling, channels and estimate, and what each known agent really uses (`effective`). POST (same origin **and the signed session cookie**): `{ patch }`, all or nothing |
| `keys` | POST | same origin **and the signed session cookie** (an Origin alone is forgeable: L1-01); `{ patch: { NAME: value } }` (`''` removes); all or nothing; the answer never repeats a value |
| `test` | POST | same origin **and the signed session cookie**; `{ service: 'livekit' \| 'groq' \| 'elevenlabs' \| 'liveavatar' }`: one read-only call, on this click only |
| `clone` | POST | same origin **and the signed session cookie**; `{ rootId, voiceId, name }` creates, `{ action: 'delete', voiceId }` deletes |
| `avatars` | POST | same origin **and the signed session cookie** (it asks the face provider); the faces it offers (names and ids; the account's own first) |
| `health` | POST | same origin **and the signed session cookie** (it makes the voice speak and probes the listening model with the owner's keys, through core routes that want the session: the page's own cookie is handed on, or, for a page opened under another name such as `localhost`, a two-minute one the host signs for `127.0.0.1`, since DSH judges a cookie against the name it is called by); checks every slot and answers `{ checks: [{ id, status, code, detail?, ms }] }`; the voice is asked through this DSH's own engine, at the socket's address |
| `engine` | POST | same origin **and the signed session cookie** (it installs software); `{ action: 'status' \| 'install' }`: the one-click install of the call engine, read back from its own log |
| `vendor/livekit-client.js` | GET, HEAD | the SDK, served as is |

DSH before 0.2.3 serves plugin routes before its own sign-in, and an Origin header is something any local program can send, so no route of this bundle rests
on it alone. A request must come from the page's own origin (checked against the socket's real port, never the `Host` header) **and** carry proof
of who it is: DSH's signed session cookie (a page), or, on `utterance` and `speech` only, the **worker's one-run secret** (the worker is a
program and has no cookie). Anything else is refused: a forged Origin alone, a wrong or old secret, a secret relayed by the phone tunnel.

**The worker's secret** (`worker-token.mjs`). The host makes 32 random bytes each time it starts a worker, puts them in the worker's
environment (`KYBER_CALL_TOKEN`) and keeps only a SHA-256 digest in memory: it is never logged, never written to a file, never in an answer.
The worker sends it in the `x-kybernos-call-token` header (`host_headers` in `agent/call_meta.py`) on `utterance`, `speech` and on the core's
four voice routes (`/kybernos/voice/transcribe`, `/models/audio/listen`, `/models/audio/probe`, `/tts/speak`); the host compares digests in
constant time. The secret lives as long as that worker run: it is dropped when the worker is stopped, exits, is replaced, or when the plugin
stops. A worker that outlived a DSH restart holds a secret nobody knows any more, so the first call after the restart ends it and starts a
new one (a hand-started worker has no secret and is refused). The core reaches the check through a process-global slot
(`Symbol.for('kybernos.callWorkerToken')`, a function that answers whether a request is the worker; the same way as `kybernos.trustedAuthority`):
with this bundle absent the slot is empty and those core routes accept the signed cookie only.

## What each agent sets (the `agents` map)

`settings.json` has `agents: { <agentId>: { setup, language, callMode, face, faceQuality } }`. `setup` (an id of `setups` or of a Kybernos setup) links the agent to a setup, whose blocks are laid over the app's values first; the default setup (`defaultSetup`) is laid over them for every other agent. The id is `kaby`, `spokesperson`, or `role:<team>:<role>`
(`[A-Za-z0-9:_./-]`, 128 characters at most, 64 agents at most). Every field is optional and falls back to the app's own value when left out:
`language` → the app's `language`; `callMode` (`stages` or `cartesia`) → `use.agent` (default `cartesia`, the full agent); `face` (a face
provider that is available) → `use.face` (default `kybernos`); `faceQuality` (`smooth` or `high`) → the quality of the Kybernos face provider.
A patch is merged one agent at a time: a field set to `null` goes back to the app's value, an agent set to `null` is forgotten. The old
`face` of a role in `kyber.yml` is no longer read. The page asks `GET /kybernos-call/status?agent=<id>` and sends the `agent` with a call; the
host reads that agent's values itself (`call-host.mjs` `settingsFor`), so a page never chooses a mode, a face or a quality by itself.
The providers, the keys, the health, the limits and the price stay for the whole app.

## What it stores, and where (all under `$DSH_HOME`, else `~/.dsh`)

- `kybernos/livekit.env` (chmod 600): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `GROQ_API_KEY`, `LIVEAVATAR_API_KEY`,
  `LIVEAVATAR_AVATAR_ID`, `LIVEAVATAR_SANDBOX`, `ELEVENLABS_API_KEY`. Any other line (the worker's `KYBER_*` options, comments) is left
  untouched when the page changes a key.
- `kybernos/kybernos-call/settings.json` and `clones.json` (chmod 600): the settings (which provider fills a slot, each provider's own settings, the voice, the language, the limits); the clones (a recording id → a provider voice id; no key).
- `kybernos/kybernos-call/usage.json` (chmod 600): how many calls were started each day (local date) and with which setup, counts only, 30 days kept; the strip under the title of Settings › Audio & Video Calls draws it.
- `kybernos/logs/engine-install.log` and `.json`: the call engine's install, and how it is going.
- `kybernos/logs/appel-agent.log` and `appel-agent.json`: the worker's log and its per-call marks.
- `kybernos/appel-venv/`: the worker's Python environment.

The `appel` names are kept on purpose: a machine that already has a working worker keeps working. It also reads
`$DSH_HOME/.credentials.yaml` (the `client-connection/browser-session` secret) to sign a local `dsh-auth-*` cookie and call
`session/prompt` on `127.0.0.1:$DSH_WEB_PORT`; the same technique as `scripts/dsh-relance.mjs`.

`KYBER_TTS` in `livekit.env`: unset, `say` (the old default) or `app` use the app's voice engine; `groq` forces Groq's voice (English and
Arabic only); `legacy` forces the old local `say` voice only. A hand-started worker (no dispatch metadata) still reads `KYBER_SESSION_ID`,
`KYBER_ID`, `KYBER_VISAGE`, `KYBER_LANGUAGE`, `KYBER_INSTRUCTIONS` from its environment.

## Outbound

In the full-agent mode: the Kybernos server (one `POST /v1/calls/agent-sessions` per call and one `POST /v1/calls/end` when it is over, through `kybernos-cloud`) and, from the page, the speech agent's own socket (`wss://*.cartesia.ai`); nothing else, and no LiveKit. In the by-stages mode: LiveKit (the room URL), and from the worker: Groq (listening, and the small model when there is no session), LiveAvatar (the face),
ElevenLabs (only for a cloned voice). From the host: ElevenLabs (only to clone or delete a voice, and only if the user allowed it), and
Groq / ElevenLabs / LiveKit when the user clicks a Test button. The voice itself goes through the app's own engine on this machine
(`127.0.0.1`), which sends the text to Microsoft only if the engine chosen is Edge. Nothing at all happens until a call starts or a
button is clicked.

## Meeting assistant (`meeting.mjs`, `meeting-bot.mjs`, `meeting-helper/`)

The chat's « More actions » menu has « Meeting assistant… ». It listens to a meeting, writes it down, answers the owner's questions
privately (never in the meeting) and, at the end, files a summary in Documents › Meetings (`<date> <time> <title>.md`: summary,
decisions, tasks, open questions, then the transcript). Only text is kept: each audio piece is deleted once transcribed.

Two ways to listen, same transcript and summary:

- **On this Mac.** `meeting-helper/` is a small Swift app (« Kybernos Listen », macOS 14.4+) built on first use into
  `$DSH_HOME/kybernos/listen-app` and started with `open -n -g` so macOS asks for the microphone and system-audio permissions in its
  own name. It records the microphone and the computer's sound (a Core Audio process tap), cuts pieces at pauses (6–25 s, 16 kHz mono
  WAV) and talks to the host through files only: `chunks/`, `status.json`, a `stop` file, and an `alive` file it checks (it stops by
  itself when the host is gone for 30 s).
- **A bot joins the meeting.** `meeting-bot.mjs` opens the link (Meet, Teams, Zoom web) in a headless Chrome under the name
  « Kaby – notes », asks to be admitted, records the other participants' WebRTC tracks inside the page and writes the same files. Its
  Chrome is always started with `--mute-audio`: nothing plays out loud. Someone in the meeting must admit it.

Listening is Groq `whisper-large-v3-turbo` with the owner's `GROQ_API_KEY` (about $0.04 an hour). The questions and the summary are quiet
turns of the chat's own session (`call-tool.mjs` with `quiet: true`); while a meeting runs, the session's system prompt carries the
transcript's tail (`kybernos:meeting`). Route: `POST /kybernos-call/meeting` (same origin **and** the signed session cookie),
`{ action: 'start' | 'stop' | 'ask' | 'dismiss' | 'privacy' | 'status', … }`. Files: `$DSH_HOME/kybernos/meetings/<id>/`.

Proved live on the development install (2026-12-12, `scripts/live-meeting-check.mjs`): the Mac path with system sound, a private
question, the filed summary; the bot against a stand-in WebRTC page. Not proved: the microphone permission prompt, a real Meet, Teams
or Zoom meeting, a run on the cloud computer.

### From the chat (agent tool `meeting_assistant`)

Kaby also takes it from a plain message. « Kaby, join the 3 pm meeting and tell me if Delta comes up: meet.google.com/… » sends the bot
(`join`); « listen to what plays on my Mac » shows a consent card above the message box (`listen_here`): the applications that run
(Zoom, a browser, a player…) or the whole computer, then « Allow » or « No ». After a yes the listener taps that application's sound only
(`--app <bundle id>`), draws a red frame around its window and a bar at the top of the screen with a Stop button (`--frame`); Stop ends
the meeting like « End ». The meeting then shows above that chat's message box (`conversation.input.dock`): the bot's steps, the last
lines heard, « End ». Words to watch for (`watch_for`) and the end (where the summary is filed) come into the chat as visible
« [Meeting] … » messages that Kaby answers; questions are asked in the chat itself, the transcript being in its instructions.
`scripts/live-meeting-chat-check.mjs` plays it with real messages on the development install (the bot's Chrome is muted; the card is
answered « No », so nothing is listened to on the Mac).

## Known limits

- **Run once with real speech, not replayed since.** A first real call (2026-10-08: speech-to-text, a model's answer, the voice) found and
  fixed two defects: the voice did not follow the language of the words, and a busy machine made the worker refuse the call. Not proved:
  a video call with a LiveAvatar face, a real ElevenLabs clone, Windows and Linux, and a replay on DSH 0.2.1-rc.2 (`dsh-compat.json`: the
  calls were not replayed there). The rest is covered by tests and by checks on a real DSH (a sandbox): the routes, the settings page, the
  header buttons, the member cards, the voice engine and the session events.
- ElevenLabs cloning is written from the provider's published API (create `POST /v1/voices/add`, speak `POST /v1/text-to-speech/{id}`,
  delete `DELETE /v1/voices/{id}`) and tested against fake servers only. The Test button checks the key; the first real clone is the
  proof. It needs a plan that allows instant voice cloning.
- A reply is spoken sentence by sentence, each one rendered whole by the engine before it plays: the first words wait for the first
  sentence (about a second with a local engine, more with Edge or ElevenLabs).
- Which languages can be spoken depends on the engines the app has: `say` has voices for many languages on a Mac, Piper only the models
  you installed, Edge a great many (online). A language with no voice falls back to the engine's first voice.
- What you say while the session is working is steered into the running turn. How the engine handles `steer` on a turn that has just
  ended was not measured; the worst case is that those words are queued.
- The face is LiveAvatar only (a catalogue avatar). Using a member's portrait, or the MuseTalk worker on Modal, is not built.
- **Anam (a face from a photo) is written and mocked, not offered.** `anam-avatar.mjs` (create and delete a photo avatar) follows Anam's public
  documentation and `agent/call_face.py` follows `livekit-plugins-anam` 1.8.3; both are tested against stand-ins only, because no Anam key exists.
  Settings does not list it (2026-12-06: a provider that is only planned is not listed), and the host never starts it, whatever a call asks. Still unverified: the real API's answers (the avatar id,
  the errors, the hard delete), the real plugin joining a room, and whether Anam accepts the photos allowed here. To offer it: do those three with
  a real key, then list `anam` in `providers.mjs` (`chain: 'stages'`) with its fields (`ANAM_API_KEY`, `ANAM_AVATAR_ID`, also in `KEY_SPECS`), and a
  `face` check in `call-health.mjs`.
- **An agent's photo face can be made and deleted at Anam (2026-12-07), not used by a call.** On an agent's Face page (kybernos-plugin draws
  `window.__KB_CALL_PHOTO_FACE__`), the person ticks a consent box, then « Create the face » sends the portrait once through
  `POST /kybernos-call/photo-face` (`createPhotoAvatar`); « Delete this face » deletes it at Anam for good (`deletePhotoAvatar`, hard). The
  Anam key lives with the call keys (`ANAM_API_KEY` in `KEY_SPECS`) and shows in Settings › AI Providers and Models › Your keys only
  (`KEY_SERVICES` of `providers.mjs`, not a call block); without it the panel says where to add it and sends nothing. Only the face's id is
  kept (`kybernos/kybernos-call/faces.json`, 0600). Tested with a fake Anam only (`test-photo-face`, `test-client-photo-face`): a real
  creation at Anam has never run.
- A call may ask for its own face (`avatarProvider`, `avatarId`, `budgetLow` on `mint`): `none` or a low budget means voice only; an id or a
  provider that cannot be used also leaves a voice call.
- macOS first (`say`, `pgrep`, `kill`). The engines other than `say` need their Python module (`piper`, `edge_tts`, `supertonic`); the core runs each with
  the first Python that can import it (`packages/kybernos-plugin/tts-python.mjs`: the PATH's `python3`, then `/usr/bin/python3` and the Homebrew ones). Before
  that, DSH started with Homebrew's `python3` reported Piper as ready and then failed, and Edge and Supertonic as absent although they were installed.
- Voice quality is the engine's: `say` is robotic (flat intonation); Piper (local, ~1 s a sentence), Supertonic (local) and Edge (online, the text goes to
  Microsoft) are neural. Settings › Audio & Video Calls › Voice marks the online engines and has a Listen button to compare them.

## Tests

`node packages/kybernos-call/test-*.mjs`: `test-host` (the token, the dispatch, the settings a call uses), `test-store` (settings, secrets,
clones on disk), `test-admin` (the settings page's host side, the clone provider, against fake servers), `test-agents` (what one agent sets: the store, the status, the face quality, the speech agent's language), `test-routes`, `test-speech-feed`,
`test_call_stt.py` (listening through the host), `test-providers` (the catalogue, what the settings keep of it, LiveAvatar, the health check), `test-setups` (setups: the model, the channels worked out from the blocks, the store and the migration of the settings from before, the Calls page and its block picker), `test-engine` (the one-click install, with a fake shell),
`test-agent-tool` (the `ask_agent` client tool: a request run as a turn of the call's session, the answer, caps, timeouts), `test-persona` (who the full agent is on a call: its system prompt and first sentence from the role's or Kaby's instructions, capped, nothing secret), `test-agent` (the full-agent session asked of a fake Kybernos server through a stand-in of the cloud seam, and a real websocket to a fake agent), `test-client-agent` (the page's full-agent call, the microphone refusals, the face hook), `test-client` (the panel and its indicators and sounds, the header buttons, the way to Settings › Audio & Video Calls, the clone flow, in a fake browser), `test-call-brief`, `test-dsh-home`, `test-agent-process` (a real child
process, Unix only), `test-anam-avatar` (the Anam adapter against a fake API, and which face a call may get), `test-agent-meta` (the worker's Python
tests through `python3`: `call_meta`, `call_voice`, `call_stt`, `call_face`, and the LiveKit-facing worker whose tests
are skipped without the worker's venv; run `<venv>/bin/python agent/test_call_agent.py` to run them). None needs DSH, a browser or the
network. In `@local/kybernos`, `test-call-seam.mjs` checks the member card's side.

On a real DSH (a sandbox: `scripts/sandbox/setup.sh` then `start.sh`, then `source scripts/sandbox/env.sh`):
`scripts/check-call-live.mjs` (the panel), `check-call-ui-live.mjs` (the header buttons, where they sit, and Settings › Audio & Video Calls), `check-call-team-live.mjs`
(a team's member cards), `check-call-brain-live.mjs` (the session's events reach the call), `check-call-voice-live.mjs` (the worker asks the
app's real voice engine), `check-call-engine-live.mjs` (the one-click install, for real: start the sandbox with `UV_CACHE_DIR` and `UV_PYTHON_INSTALL_DIR` pointing at the real ones to keep it to seconds). A real call needs a microphone: run it on the sandbox, never on your own GUI while it holds a conversation.
