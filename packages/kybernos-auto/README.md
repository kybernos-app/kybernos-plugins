# `@local/kybernos-auto`

Two things. **Auto Mode** (AI Routing) picks the model of each new chat; the older **delegation router** picks a model for each
delegated request by class and keeps the probes, the circuit breaker and the chat fallback.

## AI Routing: Auto Mode (mock-up models-routing v9, validated 2026-12-08)

- **Composer**: « Auto Mode » is the FIRST line of the native model menu (the one with Model and Effort), on by default. Its
  switch turns it off for this chat only; picking another model in the menu does the same. One line under it says what Kaby did
  here (the model it picked, a switch after a failure). The chip reads « Auto » until Kaby has picked.
- **Work strategy**: while this plugin is mounted, the agent's prompt can adapt to each human request, including with Auto off.
  Auto reuses the decision it already made. Where model selection needs no classification (manual, bound worker, fixed
  without automatic fallback), only an on-device decision reader or the existing rules run. No additional cloud call.
  The profile recommends relevant visible tools and coordination; it never changes the native preset, grants permissions,
  starts a Goal or dispatches work. Only confirmed choices belong in progress updates. No separate strategy history.
- **Model selection**: Auto starts on the default model and can reconsider later requests, accounting for cache and privacy.
  A manual selection wins. The routing decision is kept per chat in `kybernos/routing-decisions.json`.
- **Reading** (`routing.mjs`): field (generic, finance, legal, medical, coding, writing, image, video), level (draft, normal,
  expert) and private data (ID, passport, IBAN, payslip, card or social security number, the person's private list). Private
  data is always checked on this computer first and never sent to a cloud decision model. The decision model is a Kybernos Cloud
  model suited to deciding (small, fast, at most $1 per million tokens; `decideursNuage`), a local Ollama model (`qwen3.5:2b` by
  default) or the simple rules, which are also the fallback when the model does not answer in 4 s.
- **Read on this computer** (`local-reader.mjs`, 2026-12-19): when Ollama has `d1:3b` (Liquid AI, 3.7 GB, installed from Settings › Models › Local)
  and no decision model was picked by hand, it reads each request first, private ones included, and the cloud's decision model is not called. Not there,
  late (3.5 s) or failing: what read before reads, and « Try it » says so. Private data never takes that way to the cloud. Late twice running: left alone
  for ten minutes. It can only add private data to what the plain words saw. Another decision model of Ollama works when it is picked by hand.

  Measured on 2026-12-19 on an M4 with 16 GB, invented requests in French, English, Arabic and Spanish:

  | | d1:3b | Simple rules | Jev (cloud) |
  | --- | --- | --- | --- |
  | Field, 60 requests | 54 | 45 | not replayed (needs a key) |
  | Level, after the app's own corrections | 52 | 53 | |
  | Style, after the app's own corrections | 54 | 49 | |
  | Same answer as Jev, the 10 requests whose answer was on file | field 8, style 9; level 9 of 9 | | |
  | Private texts seen, 14 new ones | 8 (9 with the rules) | 4 | not asked |
  | Wrong alarms, 30 new ordinary ones | 1 | 0 | |
  | One request, model loaded | about 0.6 s | under 1 ms | 0.3 to 0.5 s |

  It takes 4 GB of memory while loaded, for 15 minutes after the last message. Loading takes 3 s on a quiet computer and 13 to 52 s on a busy one: the
  first message after a pause is then read by the cloud's model, as before. A private text it misses
  (« 3 months of unpaid rent », a paternity test) leaves as before: it is a net, not a proof.
- **Pick**: bar = top score of the field − margin (draft 28, normal 12, expert 3; the Cheaper↔Better slider moves it by 4 per
  step); the cheapest model above the bar wins; fallbacks are the others above the bar cheapest first, then the best below; then
  Kaby asks. Private data: local or ZDR providers only (ZDR is the person's declaration, `routingZdr`), a local one first when it
  is good enough. Free first and Local only modes. A pinned model wins its field/level cell (`routingPins`).
- **The switch** (`chat.mjs`): DSH 0.2.3-alpha.4 fixes a step's model before `agent/request`, so `agent/pre-step` selects the
  pick with `agent.model.select()`, sends the person's messages again for the next turn (a new id, quietly) and ends this step
  with no model call. A picture or video request keeps the chat model: Kaby's creation tools make it.
- **Failure**: `agent/request-error`, once the engine's retries gave up on a model failure, notes the breaker and selects the next
  healthy model of the chain for the next attempt; the composer line says so.
- **Scores** (`scores.mjs`, from `kybernos-models`' snapshot): Artificial Analysis per-field evaluations (legal: harvey-lab-aa;
  medical: healthbench; finance: analyst agent, τ³ banking; coding: terminal-bench, SciCode, LiveCodeBench…) and BenchLM
  categories, normalised to 0-100; a field with no evaluation is estimated from the general score and marked « estimated ».
  Pictures: AA's text-to-image arena (Elo). Videos have no readable public arena: their score is derived from their price and
  marked estimated. Prices: Kybernos Cloud's own, blended (3 input + 1 output) / 4; else AA's price, marked « ~ ». The snapshot
  is refreshed every day by itself (`kbScoresSchedule`, `KB_SCORES_AUTO=0` turns it off) and by « Refresh now ».
- **Settings › AI Routing** (order 14): Auto Mode, decision model, « Kaby leans to », Mode, the rules (Cache first with one muted
  cache line, Private data, Ask before a paid image or video), « Try it » (read only on the button, Enter or an example: the
  reading with clickable labels, the score × price map, the ranking, the pick with the worker that would run a long coding task
  on the person's plan, the numbered fallbacks) and the scores' source line. The delegations' settings below are folded under
  « Advanced settings ».
- **Routes**: `GET /kybernos-auto/routing`, `POST /kybernos-auto/routing/settings`, `POST /kybernos-auto/routing/try`,
  `GET /kybernos-auto/routing/session?sessionId=`. Tests: `test-routing.mjs`.
- **Not done yet**: « Ask before a paid image or video » is stored, not enforced by this plugin; a private request with no
  local or ZDR model keeps the chat's model (the page says Kaby asks: that question is not wired in the chat yet).

## Delegation router

Its settings (folded under « Advanced settings » of the AI Routing page): the models it may use (every connected model by
default, the free ones, or a list the person types) and a router that picks one of them for each
delegated request by class (`chat`, `code`, `vision`, `media`, `design`, `agent-task`). The router is **resilient**: it probes
the candidates before it answers, keeps a circuit breaker per model, and hands back an ordered fallback chain (see
`docs/dev/auto-resilience.md`). The fold holds the routing switch of delegated tasks, the models it may use, the chat fallback,
the classifier model and the local health table (latency, errors, cache hit, "warm cache" badge; eight rows, the rest one click
away), each model saying WHY it is skipped; "Check now" probes the first 20 models of the list for real.

## Chat fallback (main-session failover, opt-in)

Auto protects delegations; this protects the person's own chat. With `autoFailover` on (the "Chat fallback" switch under
« Advanced settings », off by default), a chat whose model cannot answer moves to the next healthy whitelist model from the
next attempt. No engine patch: it uses `agent/request-error` and `agent.model.select()` (`failover.mjs`). DSH 0.2.3-alpha.4
fixes a step's model before `agent/request`, so the failed step itself is no longer re-served on another model; a chat Auto
Mode routed is left to its own chain.

- **When**: a failure retrying cannot fix (`AUTH`, `UNKNOWN_MODEL`, `INVALID_MODEL`, `NO_ADAPTER`) moves on at once. A
  transient one (`RATE_LIMIT`, `QUOTA`, `OVERLOADED`, `SERVER`, `TIMEOUT`, `TRANSPORT`, `NETWORK`) first goes through the
  engine's own retries and moves on only when those gave up. A cancelled turn, a context-window or invalid-request
  failure, and anything else are never failed over.
- **Which model**: the chosen model stays the primary; then the whitelist in its order, minus the models whose breaker
  is open. The breaker is the SAME as the delegations' (`auto-health.json`): a refused key opens it for 10 minutes, a
  model that could not serve just now for 1, 2, 4, 8 then 10 minutes, then one trial decides. A model that failed is
  not selected again until an answer comes, so the chain is finite, and the primary is selected back at the first answer
  after its pause ends.
- **Scope**: every agent of this DSH, delegations' children included. The fallback is always a model of YOUR whitelist,
  and the switch is the opt-in.
- **Seen**: the page shows the last move ("Last fallback: a → b (CODE)"), the health table shows why a model is
  skipped, and the log has one line per move.

## Host routes

JSON; the exact-origin guard answers `403` (an absent `Origin` passes). `POST` routes answer `405` otherwise. `/session`, `/settings` and `/probe` also need DSH's signed session cookie (`session-guard.mjs`, `test-write-guard.mjs`: a 401 without it). `/router` and `/report` do not: `cli/auto-router.mjs`, which the agent runs, sends no Origin and has no browser session.

| Route | Purpose |
| --- | --- |
| `GET /kybernos-auto/models` | the configured models, read-only: `{ok, models:[{cle, route, id, connecte, locale}]}` (feeds the picker of « My list ») |
| `GET /kybernos-auto/state?sessionId=` | `{global, whitelist, scope, explicite, sondeMax, classifier, sessionOn, sante[], total, disponibles, chaud, failover:{enabled,last}, sondeEnCours, plafond, ttlSondeS, checkedAt, intervalS}`; each `sante` entry: `{modele, etat (jamais\|ok\|degrade\|down), disjoncteur (closed\|open\|half-open), jusqua, cause, consecutive, calls, errors, erreurPct, lastLatencyMs, cacheHitPct, lastError, sonde}` |
| `POST /kybernos-auto/session` | `{sessionId, on}`: `false` turns Auto Mode off for one chat, `null` gives it back its default (on); `true` is the older per-session switch of the delegation router |
| `POST /kybernos-auto/settings` | any of `autoWhitelist` (unique `provider/model` strings, 64 max; when the host can read the profile each must be a configured model, otherwise only the form is judged; a refusal answers `400` with a `code` — `liste-forme`, `liste-inconnu`, `liste-type` (not an array of strings), `liste` (over 64 or a duplicate) — and the entries at fault in `cles`), `autoScope` (`all`, `free` or `custom`), `autoRouting` (boolean), `autoFailover` (boolean), `autoClassifier` (a string, 200 characters at most). Every refusal of the route carries a `code` and an English `erreur`, and the page words the code in the person's language: `scope`, `routage`, `failover`, `classifieur`, `settings-illisible` and `ecriture` (`500`) join the `liste*` codes |
| `POST /kybernos-auto/report` | `{modele, latenceMs?, erreur?, code?, message?, inputTokens?, cacheReadTokens?}` outcome of one delegation; an error keeps its reason and feeds the breaker |
| `POST /kybernos-auto/router` | `{demande, sessionId?, exclure?[], sonde?}` returns `{actif, classe, via, modele, verifie, candidats[], chaine[], ecartes[], sondes, sonde, delai, plafond, raison}` |
| `POST /kybernos-auto/probe` | `{models?[]}` probes the whitelist (or the whitelist models named; any other is ignored) for real, ignoring the verdict cache; a run that ended under 5 s ago is not repeated; 503 when the llm service is absent |

## Files, settings, environment

All under `$DSH_HOME/kybernos/` (default `~/.dsh/kybernos/`):

- `settings.json`: keys `autoRouting`, `autoFailover`, `autoScope`, `autoWhitelist`, `autoClassifier`; AI Routing's
  `routingAuto`, `routingDecider` (`cloud`, `local`, `rules`), `routingDeciderModel`, `routingLocalModel`, `routingBias` (-2..2),
  `routingMode` (`best`, `free`, `local`), `routingPrivate`, `routingAskPaidMedia`, `routingZdr`, `routingPrivateList`,
  `routingPins`. `routing-decisions.json` (the decision per chat, 300 kept), `routing-cache.json` (input and cache-read tokens per
  day, 35 days). `autoScope` absent means « all
  models », unless a list was typed before scopes existed (then it stays « my list »); `whitelist` in `/state` is always the list Auto
  really uses, `explicite` the typed one, kept when the person goes back to « all models ». The file is shared (the core reads
  `pairingToken`, `gatewayBase`, `wsAdminKey`; `kybernos-sessions` writes its own keys): a save here merges into what is on
  disk, writes atomically, keeps the file's permissions, and refuses to overwrite a file that is unreadable or not a JSON
  object (a copy of a corrupt one is kept as `settings.json.corrupt-<time>`, and the route answers 500 with the reason).
- `auto-sessions.json`: `{"<sessionId>": true}`. `auto-health.json`: per model `calls`, `errors`, `probes`,
  `lastLatencyMs`, `cacheInput`, `cacheRead`, and the breaker: `consecutive`, `openUntil`, `openReason`, `lastError`,
  `recent` (the last five errors), `lastOkAt`, `lastProbe`, `updatedAt`. A file written before the breaker existed reads as
  "all closed".
- Env: `DSH_HOME`, `AUTO_ROUTER_OLLAMA` (default `http://127.0.0.1:11434`), `KB_RETRY_PLAFOND` (the chain cap, default 10, the
  same variable the plugin's retry cap uses), `KB_AUTO_DELAI` (probe timeout per model, default 8000 ms).
- Browser: reads `localStorage['dsh.sessions.current']` (session id) and `window.__KB_LANG_RESOLVE__` (from
  `@local/kybernos`; French when absent or not `en`). Writes no browser storage.

## DSH seams and network

- Host: `webServer` (`ctx.get`, else `ctx.inject(['webServer'])`), plus the `llm` service read **at call time** through a getter
  (DSH may publish it after this plugin; with it absent nothing is probed and the answer says so), and the `settings` and
  `credentials` services, read at call time and cached 15 s, to know the configured models (`modeles.mjs`; only the existence of a
  key is asked, never its value; with no service the « all » and « free » lists are empty, never made up). No `remote.*`.
- Client: `inject: ['slots']`, slot `settings.section`. The composer part has no seam: it finds the model menu
  (`[role="menu"]` containing the text "Effort") and the model chip (a button whose text contains "Default") in
  the DOM, polling every 300 ms. `package.json` declares `@deepseek-ai/dsh-client-ui-conversation`.
- Network: the router calls Ollama (`/api/generate`, 20 s timeout) only when the rules do not match and a
  classifier is set; it sends the first 400 characters of the request. Probes go through DSH's `llm` service: one real call
  with one output token (`ping`) per candidate that has no verdict younger than a minute.

## Routing, as coded

Rules first (media, vision, design, code; mostly French wording), then the classifier, else `chat`. Candidates are whitelist
entries whose id matches a per-class pattern (for example `wan|image|video|tts` for media), else any non-media text model, in
whitelist order. Then, in `resilience.mjs`:

1. **Triage**: models whose breaker is open (or that the caller names in `exclure`) are skipped, each with its reason; at most
   10 are kept (the retry cap).
2. **Probe first**: candidates are probed three at a time, in order, until one answers; a healthy verdict is trusted for 60 s, a
   failed one for 10 s; after 12 s the rest is handed over unprobed (`verifie: false`).
3. **The chain**: the models that answered come first (`verifie: true`), the unprobed ones follow. `modele` is the head,
   `candidats` the whole ordered list; none left means `modele: null` (keep the session model).
4. **The breaker** (per model, fed by probes and by `/report`): a failure retrying cannot fix (`AUTH`, `UNKNOWN_MODEL`,
   `INVALID_REQUEST`, `PI_AI_ERROR`, `CONTEXT_WINDOW_EXCEEDED`) opens it for 10 minutes at once; a silent or flaky one after
   three in a row, for 1 minute doubling up to 10; a rate limit for 1 minute; a model that refused to be a language model for an
   hour; a transport failure does not count against the model. After the pause it is half-open: the next probe decides
   (success closes it, failure reopens it for longer). "Check now" ignores the cache, so a fixed key comes back at once.

The agent's command is `cli/auto-router.mjs` (a thin client of `/router` and `/report`; install it as
`~/.dsh/tools/auto-router.mjs`). `AGENTS.md` tells the agent to call it before a delegation.

## Tests

```bash
node test-host.mjs       # 33 checks: routes on a fake webServer, temp home, no network
node test-resilience.mjs # 70 checks: breaker, triage, probe-first, router, routes with a fake llm; the probe copy matches sessions'
node test-cli.mjs        # 10 checks: cli/auto-router.mjs against the real host module over HTTP
node test-client.mjs     # 13 checks: static greps on client.js (data-kb hooks, tokens, menu wiring); it is not executed
node test-refus.mjs      # 36 checks: every refusal of /settings carries a code, and the page words each one in French and English
```

`npm test` runs them. The "classifier offline" case does not exercise the Ollama failure: the classifier was cleared earlier in
the same test. `sonde.mjs` holds a verbatim copy of the Study-model health probe (`kybernos-sessions/brain-health.mjs`);
`test-resilience.mjs` fails if the two differ.

## Known limits

- The composer row depends on the native menu's text and structure, and two intervals (300 ms DOM poll,
  5 s state fetch) are never cleared.
- `auto-sessions.json` is only pruned when a session is switched off.
- Nothing in DSH calls `/router` by itself: the agent calls it (through the CLI) because `AGENTS.md` says so, and the delegation
  is made by the caller with the `{provider, model}` override. A delegation that fails is only learned from if the caller
  reports it (`--report`); the probe covers the rest.
- A probe is a real call. A route that answers through a CLI or a subscription (`claude-code`) is probed like any other; what
  that costs there has not been measured.
- The classes and their id patterns are rules read on the model id (no metadata per model), as before.
