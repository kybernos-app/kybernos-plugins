# Workers Metaharness — architecture and UX study

**Date:** 2026-11-25  
**Status:** pre-implementation study and interactive prototype  
**Artifacts:** `workers-metaharness.html` (self-contained), plus editable `index.html`, `styles.css`, `app.js`  
**Kybernos revision reviewed:** `112a1c39a23954326f4f3d9878ee8514e5d261f2`  
**T3 Code revision reviewed:** `4a34889e286344a519163482a8fa561123e5901f`

## 1. Executive decision

Build Workers into a **control, routing and observability plane for external coding CLIs delegated by DSH agents**. Do not silently equate a worker with the LLM that drives the primary DSH conversation.

The target has five primitives:

1. a **CLI driver** (Codex, Claude Code, Gemini, Antigravity, etc.);
2. a **worker account**, which is an isolated instance of one driver;
3. a **model policy** per account: visibility, display order and default model;
4. an **agent worker policy**, shared by Workers, Agent Teams, Kaby, presets and automations;
5. an immutable **RunBinding** for every delegation.

The chat adopts T3 Code’s useful picker grammar—provider rail, model search/list and execution traits—but exposes two explicit modes: **Chat model** and **Workers for this chat**. Selecting a worker never pretends to change the primary chat LLM.

> A future mode where the entire primary thread is hosted by an external CLI is a separate project. It needs a proven `SessionDriver` seam, native-session continuity rules and an explicit handoff UX. Current `modelDirectories` is not that seam.

## 2. Evidence and review method

- Read the local Workers, home-made connectors, model picker, tool profiles and Agent Teams code.
- Read T3 Code source and user documentation, not only screenshots or marketing material.
- Inspected the installed official DSH connectors `@deepseek-ai/dsh-subagent-{claude-code,codex,acp}` version `0.2.3-alpha.2`.
- Antigravity performed an adversarial architecture review.
- Two independent reviews covered T3 Code and the Kybernos surfaces, followed by an adversarial review of the complete artifact.
- Ran the prototype in real Chromium at desktop and mobile widths: 12 functional checks passed, no console error and no horizontal app overflow.

Facts below are separated from recommendations. Model names and account names in the prototype are deliberately fictitious.

## 3. What exists today

### 3.1 Workers is a lifecycle/settings panel, not yet a routing plane

`packages/kybernos-workers/client.js` renders one row per CLI with install, authentication, checks and one delegation policy. `workers-host.mjs` reads and writes `cordis.patch.yml`, verifies binaries/authentication and maintains last-check state in memory. There is no account registry, model preference store, agent-scope policy matrix or run snapshot.

Important current constraints:

- patch parsing is line-oriented and assumes mostly one provider/tool line per worker;
- one global operation lock can block an unrelated worker during a slow check;
- connection mounted, worker exposed and background permission are related but distinct states;
- `README.md` says model and runtime parameters are not configurable; this is now partly outdated.

### 3.2 Official connectors already accept model and environment overlays

Measured in the installed `0.2.3-alpha.2` packages:

| Connector | Relevant configuration | Meaning |
|---|---|---|
| Claude Code | `providerName`, optional `model`, `env`, `permissionMode` | Model and environment are fixed for runs from that provider instance |
| Codex | `providerName`, optional `model`, `env`, `permissionMode` | Model is sent on each ephemeral `thread/start`; auth remains native through `HOME` / `CODEX_HOME` |
| ACP | `providerName`, `command`, `args`, `env`, `permission` | No generic model key and no generic multi-account guarantee |

The home-made factory `dsh-subagent-maison/fabriquer-provider.mjs` also accepts `providerName`, `model`, `env`, `apiKey` and `baseUrl`. Its `ProviderMaison.start()` constructs CLI arguments from that configuration.

The existing install/sign-in/check lifecycle remains part of the target: package mounting, official install commands, the five diagnostics and the throw-away worktree check stay on the Workers overview and its health details. The prototype adds the account/model/policy planes; it does not remove that lifecycle.

**Consequence:** model selection is feasible on several current adapters, but multi-account routing is not just a UI preference. Each official provider instance has fixed configuration, and naïvely creating one visible tool per account would multiply `subagent_*` tools and prompt tokens.

### 3.2.1 Preliminary capability matrix for the eight registered workers

This is a starting point for Phase 0, not a promise. “Unknown” blocks the corresponding multi-account UI until proven.

| Driver | Runtime/config fact established locally | Auth/model capability still to prove |
|---|---|---|
| Claude Code | Official subagent; optional fixed `model` and `env`; fresh query per run | `CLAUDE_CONFIG_DIR` and OS keychain isolation, discovery, reload during a run |
| Codex | Official subagent; optional fixed `model` and `env`; ephemeral thread per run; native `CODEX_HOME` | Shadow-home/account isolation, discovery, reload during a run |
| Gemini | Home-made one-shot provider; `-m`; per-run credential reference | Live discovery source and account health semantics |
| Antigravity | Official ACP provider using `agy acp`; local `agy models` check | No generic model key; ACP account isolation and model/options mapping |
| OpenCode | Home-made one-shot provider; `-m`; `opencode auth list` | Account-home isolation and model discovery |
| Qwen | Home-made one-shot provider; `-m`; per-run credential reference | Live discovery source and account health semantics |
| Hermes | Home-made one-shot provider; `-m`; optional native `:free` resolver | Account isolation; the free-model resolver must not become an implicit fallback |
| ZCode | MCP server, not a DSH subagent provider | Outside the subagent dispatcher until a separate capability contract exists |

### 3.3 Chat and workers are different runtime paths

`KbModelSeat` in `packages/kybernos-plugin/client.js` occupies `conversation.input.model` at priority `-1` and calls `modelDirectories.directoryFor(sessionId).select({provider, model, reasoningEffort})`. A worker is delegated through a subagent tool; the home-made provider sets `inheritsParentContext = false`.

Existing automation depends on the current selector contract:

- `data-kb="model-seat"`;
- `button[aria-label^="Select model"]`;
- reasoning-effort controls;
- mobile positioning and touch focus behavior.

These are compatibility constraints, not incidental markup.

### 3.4 Agent Teams declarations are not yet an enforcement matrix

Agent Team roles already carry `provider`, `model` and `tools` in `kyber.yml`, and `TeamEdit` renders roles. A worker toggle needs a shared runtime policy, not another declarative list that can diverge from actual tool exposure.

`preset-legacy.mjs` also force-enables Claude Code in every preset. An explicit user policy must take precedence over this legacy behavior.

### 3.5 Existing tool profiles and agent identity are hard constraints

`tool-profiles.mjs` already calls `tools.restrict({allow})` at `agent/created`, and its task-profile allowlists do not automatically include the global `subagent_*` tools. The implementation must compute **one composed allow set in one pass**: existing task-profile capabilities, plus explicitly enabled workers, minus revoked workers. Two independent restriction passes would either hide the workers or broaden the task profile unexpectedly. A full profile still needs the execution-time deny guard.

Phase 0 must also prove the exact identity seam for team, role, preset and automation. `session.header`, the agent execution context and `Provider.start(request)` cannot be assumed to carry those IDs. The existing automation gate already keeps a parent-session `Set` to recover its scope; team/role scope needs an equally explicit binding at session/team-run creation. Until that mapping is demonstrated, only `default` and scopes with a proven identifier may be offered as enforceable policies.

## 4. What T3 Code actually does

Verified patterns worth borrowing:

- **Provider instances:** a provider and an instance of that provider are distinct. Several Codex instances can represent several logins.
- **Model preferences:** `providerModelPreferences` stores `hiddenModels` and `modelOrder`; favorites are keyed by provider instance and model.
- **Picker anatomy:** provider/instance navigation, model search and model traits are separate. Model selection can keep the popup open while effort is adjusted.
- **Scoped defaults:** project defaults override environment defaults, with visible inheritance and reset.
- **Scoped enablement:** a disabled project provider disappears from selectors and cannot start a new turn; the current turn finishes.
- **Honest account warnings:** T3’s own `MultipleAccountsNote` says it does not recommend managing multiple Codex/Claude accounts. ACP isolation depends on the underlying CLI.

Do not copy these assumptions:

- display order is not an execution-fallback order;
- two provider instances do not prove two isolated authenticated accounts;
- switching account/provider does not prove native thread continuity;
- T3’s primary-thread provider model cannot be pasted onto DSH’s delegation model.

## 5. Target architecture

```text
Chat model selection ───────────────► modelDirectories.select()
       │                                  primary DSH LLM
       │
       └── separate worker tab ─────► session worker override

Workers UI / Agent Teams / Kaby ───► shared Harness Store
                                          │
                                          ▼
                              AgentWorkerPolicy resolver
                                          │
                                          ▼
                              Account + model resolution
                                          │
                                          ▼
                               immutable RunBinding
                                          │
                                          ▼
                               CLI adapter / dispatcher

Every new run reads one revision. An active run never follows later edits.
```

### 5.1 Domain model

| Entity | Responsibility | Owner |
|---|---|---|
| `CliDriver` | Static adapter capabilities: auth isolation, model discovery, model flag, transport, continuation | Workers registry |
| `WorkerAccount` | Human label, driver, enabled state, credential reference or isolated profile directory | Harness store |
| `ModelPreference` | Visible models, display order, default model, discovery provenance | Per account |
| `AgentWorkerPolicy` | Whether a scope may call a worker, with optional account/model override | Shared harness policy |
| `ChatPickerPreference` | Provider order, favorites, hidden models for the primary chat picker | Host-backed UI preferences |
| `RunBinding` | Frozen run ID, session, agent scope, account, model and config revision | Runtime/journal |

### 5.2 Separate three concepts that are easy to conflate

| Setting | Purpose | Default behavior |
|---|---|---|
| `modelOrder` | Visual order in settings and picker | User-controlled, stable |
| `defaultModelId` | Model chosen when no explicit override exists | Independent of order |
| `fallbackModelIds` | Explicit emergency execution plan | Empty/disabled by default |

The prototype’s arrows change only `modelOrder`. The star changes `defaultModelId`. Fallback is an advanced routing setting.

### 5.3 Host-backed, secret-free store

Recommended location: `$DSH_HOME/kybernos-workers/harness.json`, mode `0600`, versioned and atomically replaced. Secrets stay in `ctx.credentials` or an isolated CLI profile directory, never in this file.

```json
{
  "version": 1,
  "revision": 12,
  "accounts": {
    "codex-work": {
      "driverId": "codex",
      "label": "Work",
      "enabled": true,
      "auth": { "kind": "oauth-dir", "profileKey": "codex/codex-work" },
      "defaultModelId": "gpt-5.2-codex",
      "models": [
        { "id": "gpt-5.2-codex", "visible": true, "order": 0, "source": "cli" },
        { "id": "gpt-5.1-codex-mini", "visible": true, "order": 1, "source": "cli" }
      ],
      "fallback": { "sameAccountModelIds": [], "crossAccountIds": [] }
    }
  },
  "agentPolicies": {
    "team:dev-core/role:reviewer": {
      "codex": { "enabled": true, "accountId": "codex-work", "background": true }
    }
  },
  "chatPicker": {
    "providerOrder": ["kybernos", "anthropic", "openai"],
    "favorites": ["kybernos/gpt-5.2"],
    "hiddenModels": []
  }
}
```

Writes require the current `revision`; a stale editor receives `409 revision-conflict`. Metadata writes and credential writes are separate operations.

### 5.3.1 Portable team intent versus machine-local bindings

`kyber.yml` and `harness.json` must not become competing sources of truth:

- **`kyber.yml`** carries portable intent: which worker IDs a role is designed to use. It never contains an account, credential reference, profile path or machine-specific secret.
- **`harness.json`** carries local accounts and their bindings to stable team/role IDs, plus explicitly shown local policy overrides. By default a local policy may narrow the portable intent, not silently broaden it.
- Team rename keeps the same stable ID. Import/duplicate creates a new ID and an explicit remapping step. Team deletion marks bindings orphaned for cleanup without deleting the underlying account. Missing teams never silently inherit another team's account.

### 5.4 Routing and policy resolution

1. Resolve the most specific **proven** agent scope: automation/role → team → Kaby/preset → default. If no reliable scope is present, fall back conservatively and label it; never invent a team or role ID.
2. Check the policy before execution through the existing `ctx.on("tools/pre-execute")` seam. A revoked worker is refused without spawning a process, including in an already-open session.
3. Resolve account **independently for each CLI**: allowed session override for this driver → agent override → worker default → typed `ACCOUNT_UNAVAILABLE`. Session overrides are a map keyed by `driverId`, not one global worker choice.
4. Resolve model: allowed session/agent override → account default → native CLI choice when supported.
5. Capture `{runId, sessionId, agentScope, driverId, accountId, modelId, revision}` in a `RunBinding`.
6. Start the adapter with that immutable binding and record only non-sensitive diagnostics. Immutability must cover the whole process lifetime, not just the routing decision.

Official Claude/Codex/ACP instances read fixed `model`/`env` configuration from the profile. Rewriting `cordis.patch.yml` can trigger a Cordis hot reload. Phase 0 must prove whether an active official run survives that reload. Until then, configuration changes are queued or blocked while such a run is active; a `RunBinding` object alone cannot promise that the child will finish.

No silent fallback to a disabled account, another CLI or a different tenant.

### 5.5 Fallback safety

Fallback is not a generic retry. It is allowed only before any detected side effect:

- same-account model fallback requires explicit opt-in;
- cross-account fallback requires a separate allowlist, empty by default;
- cross-CLI fallback is never implicit;
- after a write, command or worktree mutation, stop and return the original diagnostic and binding;
- classify `AUTH`, `QUOTA` and `RATE_LIMIT` without hiding the account that incurred them.

A preflight alone is insufficient if a CLI can write later. The adapter needs an observable side-effect boundary or must conservatively assume side effects are possible. On the current opaque `cli-one-shot` transport (`runOneShot`), there is no structured tool-call stream: **only a refusal known before `spawn` is retryable; after `spawn`, automatic fallback is forbidden**. An instrumented transport may use a first-side-effect event, but Git status still cannot prove the absence of network or out-of-tree effects. The run shown in the prototype is explicitly a target scenario requiring that instrumentation.

## 6. Multi-account strategy without tool explosion

### Target

Expose **one stable delegation tool per CLI**, with any number of internal account bindings. The policy/dispatcher chooses the account; the lead model should not need a different tool name for every login.

### Incremental path

| Stage | Supported behavior | Constraint made explicit |
|---|---|---|
| MVP | Multiple stored accounts; one active routing target per CLI | No simultaneous per-role account promises |
| Dispatcher phase | One plugin-owned stable worker entry point routes to account-specific adapters | Prove this seam on a sandbox before exposing role overrides |
| Unsupported drivers | Native single account only | No fake “add account” action |

The official adapters hold fixed config per provider instance. A dynamic dispatcher therefore needs a proven plugin-owned facade or another supported internal delegation seam. If none can preserve cancellation, diagnostics and permissions, keep the limitation rather than patching the engine.

## 7. Security and capability honesty

- API keys live only in `ctx.credentials`; the UI receives `{configured: boolean}`, never the value. Official subagent connectors do not currently resolve these references themselves, so no secret may be copied into their `env` patch; their native existing authentication is used until a supported interpolation/facade exists.
- OAuth profile directories live under `$DSH_HOME/kybernos-workers/profiles/`, mode `0700`, only after proving the CLI honors the isolation variable.
- A shared OS keychain/global CLI vault means `multiAccount: false` until isolation is demonstrated.
- Never put secrets in `cordis.patch.yml`, backups, `harness.json`, argv, browser state or logs.
- Resolve credential references at every run. Fix the current boot-environment precedence issue in `fabriquer-provider.mjs` / `cleDuRun`: a launch-time environment key must not permanently mask a newer credential-store value.
- Health checks spend nothing by default. Model discovery reports `live`, `cli`, `manual` or `stale`; manual models are unverified.
- Every mutation route keeps host fencing, strict same-origin and the signed DSH session guard.

The registry should declare capabilities per driver, not infer them from the brand:

```js
{
  multiAccount: "proven" | "unsupported" | "unknown",
  authIsolation: "credential-ref" | "profile-dir" | "native-single",
  modelDiscovery: "cli" | "live" | "manual",
  modelSelection: true,
  continuation: "one-shot" | "native" | "summary-handoff"
}
```

## 8. UX surfaces in the prototype

| Surface | Prototype view | Key behavior |
|---|---|---|
| Workers overview | `Vue d’ensemble` | CLI health, account count, default model, agent count, explicit chat/worker distinction |
| Accounts and models | `Comptes & modèles` | Account rail, three-step account wizard, model visibility/order/default, routing and access tabs |
| AI Agents | `AI Agents` | Role-specific worker toggles, account/model overrides, inheritance and save state |
| Chat | `Chat & sélecteur` | T3-like three-pane picker with separate Chat and Workers modes |
| Runs | `Runs & continuité` | Immutable binding, stale-config run and side-effect-safe fallback examples |

Global prototype controls provide light/dark themes and a 390 px mobile frame. The mobile picker becomes a bottom sheet with a horizontal provider rail and compact effort row. The prototype is intentionally French-only as a design artifact; production bundles keep the repository’s English-base/i18n-dictionary contract rather than copying its string literals.

### Chat picker interaction contract

- Evolve the existing `KbModelSeat`; do not create a competing slot occupant.
- Preserve `priority: -1`, `data-kb="model-seat"`, the `Select model…` aria prefix and `directory.select()` for primary chat models.
- Rail: providers/instances; center: search by marketing name and technical ID, favorites/order/legacy; right: effort and supported traits.
- Selecting a model leaves the popup open for effort adjustment; `Cmd/Ctrl+Shift+M` and Escape work; arrows move through results.
- Do not autofocus search on coarse pointers. Use a bottom sheet on narrow screens.
- Worker mode reads/writes a map of session overrides keyed by `driverId`; choosing Claude does not erase Codex. It never calls `modelDirectories.select()` for a CLI model.
- Store preferences on the host for profile/cross-device consistency, not only browser `localStorage`.
- Render the Worker chip from the same `KbModelSeat` occupant; do not register a second component on the single `conversation.input.model` slot. Validate the wrapper against `kbSelFitLabel`, `conversation.input.right` and the mobile composer before choosing its final placement.
- Preserve the Kybernos Cloud access band (`kbSelBand`), native `kybernos://signin` path, unavailable-model health and existing cloud status semantics.
- Search spans all providers when a query is present, and selection identity is `(providerInstanceId, modelId)`, never model ID alone.
- Extend `test-model-seat.mjs` deliberately. Its current no-extra-fetch expectation must remain true on open: use shared stores/cached snapshots for preferences and worker state rather than adding hidden per-open requests.

### Agent policy interaction contract

- Connection, account enabled and agent authorization are separate states.
- Workers and Agent Teams read and write the same policy API.
- New sessions receive the updated tool list through the single composed pass with `tool-profiles.mjs`; existing sessions keep a stable prompt/tool prefix.
- A revocation also guards the next execution through `tools/pre-execute` in an open session. An active run finishes only once the adapter’s hot-reload behavior is proven; until then, edits are queued or blocked for official providers.
- The legacy force-enable of Claude Code must yield to an explicit policy.

## 9. Delivery plan

### Phase 0 — truth and safety gate

- Publish the actual capability matrix for all eight drivers.
- Prove account isolation with two non-production identities per supported auth strategy; mark everything else unsupported.
- Fix credential precedence and the contradictory restart copy.
- Extend patch read/write tests to cover `model` and `env` on official connectors; replace global blocking with scoped operations.
- Remove or gate the legacy Claude force-enable when an explicit policy exists.
- Prove team/role/preset/automation identity in the real agent/session request context; expose only proven scopes.
- Implement the worker policy in the same single restriction pass as `tool-profiles.mjs` and pin current worker visibility by task profile.
- Measure whether Claude/Codex/ACP runs survive `cordis.patch.yml` hot reload; queue or block edits until proven.

**Exit:** no unsupported UI promises, no secret leakage, official config contracts pinned by tests.

### Phase 1 — useful MVP

- Add the versioned harness store and guarded routes.
- Add model discovery/manual entries, visibility, display order and default model for supported drivers.
- Support several stored accounts, starting with home-made credential-reference drivers (Gemini/Qwen); keep one active routing target per CLI until the dispatcher is proven. Official Claude/Codex/ACP instances keep their existing native authentication in this phase; no API key is copied into their patch.
- Treat official provider hot-reload as unsafe for an active run until measured otherwise: queue/block profile rewrites while one is active.
- Add default/Kaby/team worker policies with execution guards.
- Deliver the T3-like primary chat picker inside `KbModelSeat`, with host-backed favorites/order.

**Exit:** users can configure accounts and models, order their picker and govern workers without tool-name proliferation.

### Phase 2 — dispatcher and role-level multi-account routing

- Prove one stable worker entry point with multiple account adapters, including cancellation and diagnostics.
- Add role/automation account overrides and per-session worker overrides.
- Add `RunBinding` journal, active-run revision badges and optimistic conflict handling.

**Exit:** two roles can use two isolated accounts of one CLI without seeing account-specific tool names.

### Phase 3 — safe fallback and continuity

- Add opt-in same-account fallback only where the transport proves a pre-side-effect failure. On opaque one-shot CLIs, restrict eligibility to failures known before `spawn`; there is no automatic retry after `spawn`.
- Add explicit cross-account allowlists if a real need is measured.
- Label continuation `native`, `summary-handoff` or `one-shot`; never infer it from a visible chat history.

### Separate later track — whole-thread external harness

Only if the product requires a T3-style external CLI to own the primary thread: specify and prove a `SessionDriver` seam, thread migration, queued messages, approvals, native resume and cloud-computer placement. This must not be smuggled into the model-picker redesign.

## 10. Test matrix

| Layer | Required coverage |
|---|---|
| Host unit | Store migration, revision conflicts, scoped resolution, model order/default, missing accounts, stale catalogs |
| Adapter | `model`/`env` argv or SDK mapping, per-run credential resolution, cancellation, no secret in argv/logs, official hot-reload with an active run |
| Policy | Most-specific proven scope, single-pass composition with task profiles, legacy Claude interaction, revocation, background permission, unchanged tool prefix |
| Routing | Account unavailable, manual model, cross-account refusal, frozen binding after config edit |
| Fallback | Pre-write opt-in, post-write refusal, no cross-tenant retry |
| HTTP | Host fence, same-origin, signed session and JSON on every new mutation |
| Chat unit | Favorites/order/filter, pure helpers, `directory.select` payload, unchanged aria/data hooks |
| Real GUI | Account wizard, keyboard reorder, role toggles, picker both modes, light/dark, 390/556/720/1440 px |
| Regression | `test-host.mjs`, `test-client.mjs`, connector tests, `test-model-seat.mjs`, `test-tool-profiles.mjs`, Workers live GUI |

Before any merge, the repository gate remains `node scripts/run-all-tests.mjs` with zero red files; before push, run the repository guard and lifecycle/package tests.

## 11. Prototype verification

The prototype was opened directly in Chromium through Playwright. Automated checks covered:

1. five Workers overview rows;
2. Codex account model list;
3. model reorder;
4. unverified manual model addition;
5. complete three-step account creation;
6. Agent Team policy toggle and save;
7. three picker panes;
8. model-name search;
9. effort update in the composer trigger;
10. worker picker instances;
11. post-side-effect fallback scenario;
12. 390 px mobile frame, no horizontal overflow and clean console.

An additional responsive pass covered all five mobile views, light/dark themes, the keyboard shortcut, Escape and a real 390 px viewport. A final adversarial regression added 18 targeted checks for native-single drivers, the Gemini credential-reference flow, persistent and resettable role bindings, provider-qualified selection, cross-provider search, two simultaneous per-CLI overrides, run filtering and mobile reorder controls. Two closing checks also verify that global Worker search filters by account and labels every result with CLI + account + model.

No commands, authentication, provider calls or paid model calls were made. Screenshots used for visual review are temporary and are not part of the repository artifact.

## 12. Adversarial findings and answers

| Challenge | Design response |
|---|---|
| Worker model could be mistaken for the primary chat model | Separate picker modes and separate composer chips; preserve `modelDirectories` only for chat |
| One provider/tool per account explodes prompt tokens | One stable worker entry point is the target; MVP explicitly limits simultaneous routing |
| OAuth accounts may share a global token store | Capability-gated account creation and proof of isolation |
| Retry can duplicate repository mutations or cross tenant boundaries | No post-side-effect fallback and no implicit cross-account/CLI fallback |
| Editing config can mutate a live run | Immutable `RunBinding`; current run finishes, later runs use the new revision |
| Mid-session tool changes damage cache | Tool-list updates for new sessions plus execution guard for open sessions |
| A second picker could break Auto/Sessions/mobile | Evolve the existing seat and preserve all selectors and selection contracts |
| T3 multi-account UX looks simpler than the underlying auth reality | Copy the visual grammar, keep T3’s own warning and DSH capability honesty |

## 13. Decisions recommended to the maintainer

1. **Metaharness scope:** approve the delegation control-plane definition first; keep whole-thread external execution as a separate track.
2. **Routing:** require a one-tool-per-CLI dispatcher before advertising simultaneous per-role account overrides.
3. **Persistence:** use a host-backed, versioned store for worker and picker preferences; keep secrets out of it.
4. **Fallback:** ship disabled by default, with no automatic cross-account or post-side-effect retry.
5. **MVP accounts:** start with credential-reference and proven profile-directory isolation; mark other CLIs native-single.

## 14. Sources

### Local code

- `packages/kybernos-workers/{README.md,client.js,index.js,workers-host.mjs}`
- `packages/dsh-subagent-maison/{fabriquer-provider.mjs,noyau.mjs}`
- `packages/kybernos-plugin/client.js`: `TeamEdit`, `KbModelSeat`, `.kbmsl*`
- `packages/kybernos-plugin/{tool-profiles.mjs,preset-legacy.mjs}`
- Installed official connector configuration and README files, version `0.2.3-alpha.2`

### T3 Code

- Repository: https://github.com/pingdotgg/t3code
- Provider instances and authentication: https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md
- Codex multi-account behavior and limitations: https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-codex.md#use-multiple-accounts
- ACP models/options and authentication limits: https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-acp.md
- Project overrides and enablement: https://github.com/pingdotgg/t3code/blob/main/docs/user/project-settings.md
- Picker: https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/chat/ProviderModelPicker.tsx
- Picker content: https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/chat/ModelPickerContent.tsx
- Model preferences editor: https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/settings/ProviderModelsSection.tsx
- Account warning: https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/settings/MultipleAccountsNote.tsx
- Model ordering: https://github.com/pingdotgg/t3code/blob/main/apps/web/src/modelOrdering.ts
- Settings contract: https://github.com/pingdotgg/t3code/blob/main/packages/contracts/src/settings.ts

## 15. Prototype controls

Open `workers-metaharness.html` in a browser. Use the top navigation to switch surfaces, **Mobile** for the 390 px frame, **Thème** for light/dark and **Décisions** for the design principles. In Chat, `Cmd/Ctrl+Shift+M` opens the picker and Escape closes it. All data is local to the page; **Réinitialiser** restores the original scenario.
