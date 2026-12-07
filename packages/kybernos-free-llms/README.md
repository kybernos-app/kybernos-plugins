# @local/kybernos-free-llms — « Free LLMs »

Wires **free** language models into DSH, with no account and no API key, through the
free tier of **OpenCode Zen**. Two halves:

- **host (`index.js`)** — a local gateway (`/free-llms/v1/*`) that receives an ordinary
  OpenAI request, **rewrites** it to satisfy the contract of the free tier, forwards it
  to `opencode.ai`, and returns the answer as OpenAI-compatible SSE. The `opencode-free`
  provider points at this gateway.
- **client (`client.js`)** — the « Free LLMs » panel, drawn as the « Free models » tab of Settings › AI provider and models (published on `window.__KB_FREE_LLMS__`; no Settings section of its own since 2026-12-07):
  lists the free models, wires them into DSH, and probes the health of the lock.

## Kybernos Cloud free models (2026-12-07)

The OpenCode free tier now answers OpenCode v2 only (anomalyco/opencode#59387): the gateway below gets 429/403. The owner chose the
language models Vercel AI Gateway lists at no charge instead. The server imports them at $0 (`owner-import-vercel-models.ts --free`,
through the retained credential: their providers may keep prompts), Kybernos Cloud brings them into the `kybernos` route like any
catalogue model, and the panel's first section lists the ones priced `0` in and out (`GET /kybernos-cloud/models`, `models.prices`).
« Use » (after « I understand ») asks `POST /kybernos/model/auto` with `{ provider, model, chosen: true }`: that exact model becomes the
default. The chat's no-model card offers the same, to a signed-in person whose catalogue has one. The OpenCode section stays below.

These models go through a credential that may keep prompts, which the workspace must accept (server ADR 0048). Option C (owner,
2026-12-07): the server lets the app accept a provider whose models are ALL free, with no recent sign-in. The tab and the card read
`GET /kybernos-cloud/llm/acceptances` (the server's statement and digest), show the statement, and « Use » first sends
`POST /kybernos-cloud/llm/accept { provider_id, digest }` (signed session), then switches the model.

## Why a gateway (and not just a provider)

The free tier of OpenCode is locked behind a **strict request contract**: without it, it
answers `403 FreeTierError`. Measured barrier by barrier (2026-10-12, live bisection) —
all four must hold **at the same time**:

| Barrier | Measurement |
|---|---|
| `User-Agent: opencode/<version>` (≥ 1.17) | required (426 below) |
| `x-opencode-session` = `ses_` + 12 hex + 14 base62 | the shape is validated, not the value |
| `stream: true` in the body | `stream:false` → 403 |
| non-empty `tools` array, **real names** `{bash, glob, grep, read}` | `[]` → 403, made-up names → 403, the quartet → 200 |

DSH's `openai-completions` adapter injects neither `tools` nor a per-request session —
hence the gateway, which does exactly that rewrite (`gateway-contract.mjs`) and forwards
the rest **as is**. No engine patch.

## What the bundle NEVER writes

No configuration file on the host: `cordis.patch.yml` only inserts the plugin in the
stack. The `opencode-free` route of the `llm-pi-ai` namespace is written **by the GUI**
(`remote.settings.mutate`), like the native Models page. The only trace on disk is the
activation marker `~/.dsh/kybernos/free-llms.json`.

## The two safeguards (validated design)

1. **Privacy**: Zen's terms say that prompts sent to the free models **may be retained
   for training**. Wiring is **never silent**: the person must tick « I understand… »
   before « Wire ».
2. **No single point of failure**: this is **one provider among others**. Automatic
   activation on first run (`/free-llms/auto-enable`) only fires if the person **has no
   model that already works** (no cloud, no key, no local) **and** has acknowledged
   point 1.

## Accepted fragility

OpenCode hardens this tier regularly (the switch of 17/09). The panel simulates nothing:
if the lock refuses, the probe says so in plain words and shows the code (`free_tier_locked`). A model whose
wire protocol is not served reports `model_protocol_unsupported` (e.g. `jev-1.13-free`,
`muse-spark-*` on 12/10) — that is a property of the model, not a lock that can be
crossed.

## Checks

```bash
node packages/kybernos-free-llms/test-contract.mjs    # 18 tests — contract, profile, activation
node packages/kybernos-free-llms/test-gateway.mjs     # 5 tests  — rewrite + SSE folding
node packages/kybernos-free-llms/poc/poc-pont.mjs     # live PoC: the real pi-ai wire to opencode.ai
```

The PoC (`poc/poc-pont.mjs`) is the end-to-end proof: it sends the **real**
`openai-completions` serialisation of pi-ai (the one DSH uses) to the free tier and gets
real answers. It runs on `127.0.0.1:8848`:

```bash
curl -s localhost:8848/v1/models
curl -s localhost:8848/v1/chat/completions -H 'content-type: application/json' \
  -d '{"model":"mimo-v2.6-flash-free","messages":[{"role":"user","content":"Say hello."}],"max_tokens":50}'
```

## Host routes

| Route | Role |
|---|---|
| `POST /free-llms/v1/chat/completions` | gateway → opencode.ai (rewritten + SSE) |
| `GET /free-llms/v1/models` | live free list (OpenAI `list`) |
| `GET /free-llms/status` | list + activation state (the panel) |
| `GET /free-llms/health?model=` | probes the full contract on one model |
| `POST /free-llms/enable` | wires the route (`acknowledged: true` required) |
| `POST /free-llms/disable` | removes the route (keeps the acknowledgement) |
| `POST /free-llms/auto-enable` | first run, if no custom model + acknowledgement |

`enable`, `disable` and `auto-enable` change where the person's model traffic goes, so besides the page's own Origin they need **DSH's signed session cookie** (`session-guard.mjs`, `test-write-guard.mjs`,
L3-21): 401 without it, 403 `refused_on_phone` through the phone link. The `acknowledged` flag of the body attests nothing on its own. The gateway routes above are the engine's: no Origin, no cookie, they keep the
« not from another page » rule (`test-gateway-origin.mjs`).

The activation marker (`~/.dsh/kybernos/free-llms.json`) is written atomically. If it cannot be written, `enable`, `disable` and `auto-enable`
answer `500 { ok: false, error: 'state-not-saved', routeWritten }` instead of `ok: true`: the route may be in place, but the page must not
claim the choice (and the prompt-retention acknowledgement) survives a restart.
