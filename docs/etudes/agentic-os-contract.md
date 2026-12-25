# Agentic OS — universal module contract 0.1

Decision draft · 2026-12-23 · baseline `35daee32` · no activation or data migration. MUST denotes a release requirement, not a feature already available. This is a contract between modules, not a mandate to build separate services.

## 1. Compatibility and ownership

Keep the current [module validator](../../packages/kybernos-db/modules/spec.mjs), [field types](../../packages/kybernos-db/core/types.mjs), [view engine](../../packages/kybernos-db/core/view.mjs) and [installation engine](../../packages/kybernos-db/modules/engine.mjs). The host accepts a data-only manifest with `id`, `version`, `name`, `description`, `requires`, `objects`, `extends`, `views`, `profiles`. It rejects extra keys. Do not put rules, scripts or form layouts there. The engine already supports 14 field types, including single/multiple relations, and five saved views: table, cards, board, calendar, map. These are capabilities, not proof of wiring for any screen.

**Proposed addition:** one optional, independently validated Studio document beside a module. Existing modules with no document MUST continue unchanged. An older host MUST NOT activate an extension whose required enforcement capability is missing. A module that needs such enforcement cannot be distributed as a standalone legacy manifest. Upgrading a module is not reinstalling it: installation may skip an already active module.

| Contract surface | Owner and invariant |
|---|---|
| Business record | Exactly one owner per object. Identity = workspace + business base + object key + record ID. On a published base only the authoritative host writes. No implicit create or restore on read. |
| Relation | Stable target key, one/many, allowed targets, on-archive policy. Reverse links are authorized queries, never synchronized copies. Never resolve a person by display name. |
| Extension | Adds namespaced fields or options. Use an optional bridge requiring both peers for cross-module features; neither peer requires the bridge. Disabling hides extensions, preserving links. |
| Derived field | Declare lookup path, formula inputs or aggregate, result type, refresh and missing-value policy. Detect cycles before save. No access through a derived value, count, filter or export when the underlying read is forbidden. Unknown is not zero. |
| Snapshot | A named business operation freezes authorized values with source ID, version and time. A later CRM rename updates a live lookup but not a signed document. |
| Settings | Stable key, type, scope, default, constraints, who may edit and which rules consume it. Resolve before evaluating. Secrets are references only. Revalidate dependent rules on change. |
| Form and views | Ordered tabs, sections, widgets and field references are separate from physical schema. Preserve user views. Board movement requests a transition; changing a visual column cannot authorize it. |
| Command | Stable name, inputs, actor, scope, permission, expected record version, idempotency key, validation, approval policy, result and emitted events. Same operation for human, agent, import and API. |
| Dashboard | Named queries over authorized facts, explicit units and freshness. No second source of totals. |
| Intelligence | Optional agent/team or skill reference, allowed commands, readable inputs, budget, deadline, approval and fallback. Model output is a proposal, never a permission. |

## 2. First Studio document: Projects (proposed wire format)

Example deliberately references existing [Projects](../../packages/kybernos-db/modules/projects.json) keys. It does not install a second table. The first release needs a strict decoder; the sample below is not accepted by the current installer.

```json
{
  "contract": "studio/0.1",
  "module": "projects",
  "requiresManifest": "1.0.0",
  "revision": 1,
  "state": "draft",
  "settings": [{"key":"require_customer_on_close","type":"checkbox","scope":"business","default":false,"edit":"admin"}],
  "forms": [{"id":"project-main","object":"project","sections":[
    {"id":"identity","label":{"en":"Project","fr":"Projet"},"fields":["title","customer","status"]},
    {"id":"schedule","label":{"en":"Schedule","fr":"Calendrier"},"fields":["start_date","end_date"]}
  ]}],
  "views": [{"ref":"project-by-status","card":["title","customer","end_date"]}],
  "rules": [{
    "id":"projects.customer-on-close","revision":1,"object":"project",
    "event":"beforeCommit",
    "all":[{"setting":"require_customer_on_close","eq":true},{"field":"status","eq":"done"}],
    "effects":[{"action":"require","field":"customer"}]
  }]
}
```

`beforeCommit` evaluates the proposed final row on every create/update, not just status changes. When enabled, even editing a completed row without a customer requires selecting one; existing rows are not rewritten in bulk. Kaby MUST show this consequence. A transition-only request must instead compare previous and next values. The client previews required fields immediately, then clears only its own requirement when the condition stops matching. The server verifies a live, accessible customer in this base. Hiding never clears a stored value.

Document identity is `(business, module, revision)`; each rule has a stable module-qualified ID. A proposed decoder MUST reject unknown keys, types, commands, operators, duplicate IDs, unresolved field paths, invalid option keys, unsupported versions and dependencies, contradictory writes and cycles. Absent optional collections mean no additions. No implicit string/number conversion. An unavailable validation input blocks the protected command with a safe explanation, not a false result. Incompatible required features block activation, never silently degrade to client-only checks.

## 3. Rules for people, execution for machines

The single source is a typed rule, not arbitrary generated code or the assistant's prose. Visual edits and conversation produce a draft patch to the same representation. Render the summary, affected fields, audience, exceptions, failure mode and scenario expectations from that representation in the reader's language. If there is no faithful renderer or an ambiguous threshold, ask a focused question and keep the draft inactive. Explain a denial by rule ID and revision without revealing inaccessible facts.

| Moment | Client responsibility | Authoritative responsibility |
|---|---|---|
| Open / edit | Suggest, filter choices, show, hide, preview derived values. No side effects. | Authorize reads. Never deliver protected values merely hidden by CSS. |
| Before commit | Explain missing inputs or pending approval. | Re-read versions, check rights, compute, enforce invariants and approvals inside the write boundary. No remote call or model in the transaction. |
| After commit | Show the outcome and retry status. | Persist event with the write. Deliver asynchronously, deduplicate per consumer and effect, bound retries, expose failures for replay. No event on rollback. |
| Timer / webhook | Show schedule, timezone, owner and scope. | Verify the source, deduplicate and invoke the same command with scoped permissions. |

**Scripts.** Start with typed actions and pure expressions. Reserve client and server extension points for reviewed scripts, not arbitrary script text in user records. Client extensions receive a limited form model and return UI patches only. Server extensions take typed input and return proposed changes or denials; the host checks every output. Require a versioned capability declaration, isolated execution, CPU/time/memory limits, no ambient filesystem, credentials or network. No production script execution until these gates exist. Opaque scripts cannot be certified by an AI summary. Prefer reusable reviewed operations with parameterized summaries. Agents run only for explicit non-deterministic tasks; timeouts leave a visible pending or failed state, never an approval.

**Composition.** Platform restrictions and object permissions are a floor. A denial wins; requirements accumulate; an approval never overrides a denial. Conflicting writes to one output or a required field hidden from its editor block publication unless a permitted source supplies it. Bound event chains by correlation ID, visited effects and maximum depth. For each action retain rule revision, actor, decision, redacted reason, timestamp and correlation ID. Recheck permissions at execution, including retries. Disabling a rule stops future evaluations; pending effects require review, not automatic replay.

## 4. Worked example: discounts

Sales is illustrative, not a shipped quote schema. “Above 20%” means strictly greater than 2,000 basis points on the quote as a whole; 20% itself is allowed. Saving a draft remains possible. Sending requires an authorized manager's approval of the exact quote revision and rule revision when above the threshold. A Boolean supplied by a caller is not evidence. Changing the amount, recipient, discount or rule invalidates the approval. Approval does not itself send anything.

Run `node docs/etudes/agentic-os-example.mjs` for a pure, offline specification example. Its fake approval store stands in for server-verified evidence. It checks project references, renders French text and exercises boundaries, access and stale approvals; it is not a runtime, isolation proof or transport integration test.

## 5. Lifecycle and customization

1. Resolve official definition → installed bridges → business overrides → personal presentation preferences. Stable IDs, never translated labels or array positions. User preferences cannot change shared rules or permissions.
2. Kaby proposes a draft with a base revision, a before/after diff, scope, dependencies, conflicts, cost and reversibility. Simulate on invented data by default. No writes, real notifications, sends, payments or external model calls in simulation.
3. An authorized administrator approves the exact tested revision. Recheck base revision and dependencies at publish. A changed base invalidates the simulation. Activation is atomic and journaled; approve activating a rule separately from approving a business operation.
4. Upgrade by three-way comparison of old standard, new standard and local patches. Preserve local layouts and personal views; stop on incompatible same-property edits. Snapshot before migration, rehearse on a copy, apply additive operations once, verify, then switch. Keep old revision for rollback. Never erase new records to restore a layout.
5. A rollback restores configuration, not external consequences. A compensating transaction is a separate authorized operation. Never promise to unsend a message or revoke a signature by switching versions.

## 6. Adoption across the 19 mock-ups

Proposed first rendering strategy, not an inventory of released modules. Standard = generated form and views; composed = shared widgets; specialized = custom experience, same command and policy boundary.

| Strategy | Launcher IDs | First design check |
|---|---|---|
| Standard | `projects`, `requests`, `people`, `expenses`, `recruiting`, `resources` | Generate a record form and two views without bespoke JavaScript. |
| Composed | `discussions`, `appointments`, `knowledge`, `purchases`, `contracts`, `forms`, `blog` | Reuse editors, threads, schedules and line items; declare ownership. |
| Specialized | `shop`, `pos`, `website`, `chat`, `phone`, `signatures` | Keep bespoke UX; prevent direct writes that bypass commands. |

Before building each screen record: owners, borrowed links, settings, views, form layout, commands, policies, emitted/consumed events, optional intelligence, dashboard reads, failure behavior, upgrade and rollback tests. Same-name manifest detection is not evidence of live integration.

## 7. Release gates (not yet executed end to end)

| Gate | Observable pass condition |
|---|---|
| A — Projects | Existing module opens unchanged. Move customer to a new section; only layout changes. Toggle the setting and simulate missing/valid customers, reopening, imports and agent writes. Identical authorization outcome across channels. |
| B — CRM + Projects + Signatures | Rename one customer, observe live labels and unchanged signed evidence. Disable the optional bridge, reinstall in reverse order, keep IDs. Refuse archived, cross-business and revoked reads. Do not infer completion by editing a row. |
| C — Commerce | Race shop and till for one unit. Commit one sale, reject the other, replay safely, reverse once. Verify durable state after restart; the current in-memory demo does not qualify. |
| D — Upgrades | Change a vendor default and a local layout, preserve both. Provoke a real collision, refuse publication, recover prior configuration, verify unchanged records and no duplicate effect. |
| E — Extensibility | Create a small Requests module by conversation, inspect the same draft visually, add a bridge from Projects, test and disable it without writing JavaScript or modifying Projects. |

Start with A: a read-only document validator, one form renderer and one `require` action. Do not build the script runtime or roll out to all modules until the basic path is demonstrably safe.
