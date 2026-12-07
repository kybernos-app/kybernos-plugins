# Free LLM providers for beta testers (checked 2026-12-07)

Each provider was read on its own pages (pricing, docs, terms) on 2026-12-07. Free tiers change every month: check again
before a public release. « BYOK » = the tester makes a free key of their own and pastes it in Settings › AI provider and
models › Free models › « Free with your own key » (`KB_FREE_KEYS` in `packages/kybernos-models/client.js`). « Shared » =
one Kybernos account serving every tester from the server.

**Shared use:** no free tier read here lets one free account serve other people. OpenCode, NVIDIA, Cohere, Google (EEA/UK/CH),
Typhoon, SEA-LION, Tavily, Brave, Firecrawl and most gateways forbid it in writing; the others cap the quota per account, so one
account would not last a day. The official free tier for testers stays Kybernos Cloud's free models (Vercel AI Gateway, server).

## In the app (BYOK presets)

| Provider | Free tier | How free models are found | Note shown to the tester |
|---|---|---|---|
| OpenRouter | ~25 free models, 50 req/day (1,000 after $10 credit) | `:free` id or zero price | free models may train on prompts |
| Groq | all models, ~30 req/min, 1,000/day | all (speech models skipped) | no training |
| Kilo Gateway | `:free` models, limits not published | `:free` id or zero price | free routes may log prompts |
| NVIDIA NIM | ~40 open models, trial credits | all | trial: testing only, not production |
| Z.ai (GLM) | GLM-4.5/4.7/4.6V Flash | id `glm-<n>-flash` | no training without consent; Zhipu is on the US Entity List |
| Requesty | $0 models, 200 req/day | zero `input_price`/`output_price` | free models may train |
| Cohere | trial key, 1,000 calls/month | all | personal testing, not commercial |
| SEA-LION | trial key, 10 req/min | all | prompts may improve the models |
| Google AI Studio | Gemini Flash and Gemma | `gemini-*flash*`, `gemma-*` | added on the owner's call (2026-12-07) with a note: the free tier is not allowed for an app used in the EU/EEA, UK or Switzerland, and unpaid prompts may be read by reviewers |

## Checked and left out

| Provider | Why |
|---|---|
| OpenCode Zen | free models answer the OpenCode tool only; key may not be shared (ToS). The old `kybernos-free-llms` gateway that imitated OpenCode's client was removed on 2026-12-07 (owner: « on garde la v2 »); OpenCode v2 stays in Workers. |
| Mistral | no free API any more (Free plan keys answer 402) |
| UnoRouter, FreeModel | sole trader / no named operator, list Claude and GPT they do not own, free = 1 req/min or trial credits |
| Cloudflare Workers AI | legit (10,000 Neurons/day) but the address needs the account ID: a later preset |
| AI Horde | prompts go to volunteers' machines, slow queue |
| Aion Labs | legit, no training, but a card must be verified |
| ModelScope | real-name verification with an Alibaba account |
| OVH AI Endpoints | keys need a payment method (clean paid EU option) |
| CLōD, Septor Labs, nabh.cloud, Inferbase, FreeInference, Moondream | legit but tiny quota, first top-up required, logs every prompt, or vision only |
| Typhoon | first-party, but trains on inputs and forbids shared use |
| Pinecone, Speechify, AMD, Keenable, HAL-X, AI SENSE, JamAI Base | not a chat LLM API |
| Agnes AI, BazaarLink, Routeway, Pollinations, xKiro, ElectronHub, Router9, BlazeAPI, Api.Airforce, DreamPrompting, Waterfall, Logfare, LLMTR, Gizmo, BlockRun, Plugsky, SimpleLLM, Free.ai, Kenari, KiosAPI, NovAI, ACLIDE | unknown or anonymous operator, resale of GPT/Claude/Gemini, pooled free tiers of others, no terms, crypto-only, or closed |

## Search tools (agent tools, BYOK only)

Tavily (1,000 credits/month, no card), Exa ($10/month credit), Firecrawl (1,000 credits/month), Linkup, Parallel (card) and
Brave (card, no storing of results) are legit and all forbid sharing a key. SerpSearch: anonymous operator, avoid.
