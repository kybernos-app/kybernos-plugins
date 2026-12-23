# Shared business modules — handoff v0.1

Proposal against dev 5ec23464. For the mockup author and the store integrator. Not a migration or permission to write live data.

## Start here, before the next screen

Keep the current screens. Replace their private arrays with one injected data adapter and the same synthetic business fixture. Pass IDs between screens, never names, email addresses or copies of a customer. A mock may simulate a signature status; it must never produce evidence or send anything. Do not mix demo and real data.

For each new screen return a mapping: screen → module ID → tables owned → relations borrowed → commands → events observed → dashboard queries. Mark unknown keys as proposals. Confirm naming against the current catalog before implementation; do not overwrite work in another branch.

## One business base, explicit owners

- Use the existing business base resolved by `ensureBusiness` at explicit setup. Reads must not create it. Scope every reference to workspace + business db + object + record ID. On a published base the hosted copy owns writes, never its local mirror.
- `core` owns `contact` and `note`. A person and a company are both contacts (`kind=person|company`); `contact.company` points at the company. CRM extends the same row with `crm_stage`. Do not require the CRM app just to choose contacts. `contactsDoor` currently requires CRM, so use an authorized core lookup or add a core-only read port. Products come from `products`, not `core`.
- Proposed `projects` requires `core`, owns `project` with `title`, `customer` (relation to contact, person or company), `status` and optional dates. Use the existing project key instead if already defined. Do not confuse business projects with chat workspaces.
- Proposed `signatures` requires `core`, owns the `signature_requests` read model with `signers` (many contacts, people), title, status, dates and request reference. The evidence service owns immutable document versions, signer snapshots and proof. A change to a contact never rewrites an earlier signature. Editing a table row is not a signing command.
- Optional bridge `project-signatures` requires both modules. It adds `signature_requests.project` via `extends`, a relation to `project`. No hard dependency between the two base modules. Install in either order; when one is off hide the bridge and retain links. Backlinks are queries, not arrays of IDs maintained on both sides.
- Dashboards read authorized rows, not their own totals. Ship presets separately via `kybernos/dashboards#preset`. Use the module manifest keys accepted by `modules/spec.mjs`, bilingual labels and `validateModule`. Do not add event handlers or executable code to JSON. An active module currently skips reinstallation; plan additive migrations with snapshot, dry run, conflict refusal and idempotent retry before modifying an installed schema.

## Mapping the suite-os lab (candidate, confirm with its author)

The product launch demo currently moves four drafts in memory. Treat the launch as one project J. CRM owns the audience definition (references or an authorized filter), KPM owns tasks linked to J, Studio owns a creative brief and scenes linked to J, Growth Marketing owns a campaign draft linked to J and approved asset references. Each module edits its own draft only. References to another module's resources belong in optional bridges. Persist selected options as stable semantic keys, not array positions or launcher tile numbers. Keep the 64-character title and 600-character note limits in the demo adapter. Activation is workspace configuration, not a document state. Only explicitly shared notes visible to the reader enter the handoff; do not copy private CRM fields into a campaign. Navigate to the next active incomplete draft without publishing, emailing or starting an automation. Reopen after restart: the same title, notes and choices must survive. Changing a project title updates all four headers without overwriting drafts. Removing Studio must not prevent CRM and KPM from opening.

## First shared fixture and acceptance path

Seed once in an isolated test base. Aliases below stand for generated record IDs; all names are fictional.

| Alias | Object | Values / relations |
|---|---|---|
| C | contact | Atelier Horizon, company |
| P | contact | Camille Test, person, company → C |
| J | project | Website redesign, customer → C |
| S | signature_requests | Quote A, signers → [P], project → J, sent |

1. Open C from CRM; follow its project J, then request S and signer P. The same IDs must appear in all screens. Rename C once: J and the CRM show the new name after refresh, including a second tab. No duplicate contact. A snapshot of the signed quote remains unchanged.
2. Show one pending request on the dashboard. A signer completing their part does not complete a multi-signer request. Only authoritative `signature.completed` makes S completed. J now shows the signed quote, P shows it in related documents, and the dashboard reads zero pending and one completed. No automatic CRM stage, project status, invoice, email or payment change.
3. Repeat with duplicate delivery, restart after commit, missing module, revoked access, archived contact and a second business with identical labels. No duplicate effect, data leak or silent reassignment. Show unavailable separately from zero. Decline and cancellation never count as completed.

## Integration boundary

Mock adapter: `list(object, query)`, `get(object, id)`, `links(object, id)`, `command(name, input, expectedRevision)`, `subscribe(scope, invalidate)`. These are proposed interface names, not shipped HTTP endpoints. Bind the adapter to one business at construction. Use a single shared store for the demo, not one fixture copy per screen. For separate tabs, invalidate and reread the same source. No unrestricted SQL, tokens, private URLs or personal data in notifications. Production reads and commands go through guarded services, with permissions rechecked on every call, stale writes refused and normal human approvals preserved.

For UI invalidation evaluate `integration/events-r28` (prototype d4c972e7). Its post-commit `tables.row.changed` notice is best effort, not a durable business event. Reread on reconnect. Do not import the whole branch. For business effects use a durable event in the same transaction as the authoritative state, not a browser callback. The Signature lot 1 outbox lives in the evidence SQLite file, not the business DB. Project into the business DB using a unique receipt `(source, eventId, consumer)` in the same transaction as the mirror update. Acknowledge only after commit; reject cross-business mappings, retry temporary failures, never regress a completed state on stale delivery. Fan-out requires per-consumer receipts or one durable router; a global delivered flag alone is insufficient. No cross-file atomicity claim.

## Delivery sequence

A. Agree the mapping with the mockup author. B. Run the fixture path with a shared adapter. C. Validate manifests on a disposable base and connect real guarded reads. D. Wire the evidence projection and test restart and access boundaries. E. Only after review, migrate real data with preview, explicit approval, backup and rollback. No merge or deployment implied.
