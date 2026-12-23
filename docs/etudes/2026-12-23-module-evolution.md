# From a mock-up to a working module — pilot

## Cloud adoption experiment (proposal, not active)

Each module review should identify at most one useful remote outcome, or explicitly say none. Do not equate paid compute with module maturity. Keep ordinary edits, lookups and small reports local. Offer remote execution in context when unattended work, parallel processing or a large batch helps. Do not show a generic upsell on every visit.

Projects first: prepare a draft weekly review from selected project records and approved supporting files. Start with a one-off run now that can finish after the laptop closes. Show the snapshot time, source selection, expected output and a verified price or included allowance before transfer. No customer directory, hidden fields or automatic external send. If capacity, authorization, price or scope cannot be verified, do not dispatch. Keep the local action available. Never infer consent from comments.

Reuse the Cloud Computer task card for status and stop. Reconcile by mission id after reconnect; do not retry an uncertain paid submission. Save the draft separately from transient task history after verifying the project, permissions and source revision again. Mark stale results and require review. Recurrence is a separate opt-in only after proving server scheduling, source freshness and a spending cap.

Measure eligible views → reviewed estimates → approved starts → drafts opened → second successful use within seven days. Compare against a local-only baseline by workspace, tracking incremental paid conversion and contribution after compute costs. Count failures, cancellations and unexpected charges as guardrails. Use approved aggregate measurement only; no project content or customer identifiers. No tracking is installed by this document.

Keep the mock-up isolated. Do not grant the demo iframe storage, network access or live records. Promote one workflow, not a whole screen. Keep the same launcher identity and visual patterns; route to the guarded implementation only when ready. An unavailable action should be identified as a preview, not simulated as a successful write.

## On-demand review

Run `node scripts/module-readiness.mjs` or pass a demo id such as `projects`. This checks the current checkout only. A matching filename is a clue, not a validation or a coverage score. No process runs at startup. No AI, telemetry, database access or new registry is required. Modules with another id or a native provider need manual mapping.

## Pilot: Projects

- User outcome: select an existing customer for a project, reopen it and see the current customer name. From the customer, find the related projects without maintaining a second list.
- Contract: `core.contact` owns the customer identity. Projects owns project data and stores a relation, not a customer snapshot. CRM is optional. No need for a message bus for this read.
- First proof: install twice in a temporary base, create and reopen, rename via CRM, verify isolation, reject missing contacts and unauthorized mirror writes. Run `node packages/kybernos-db/test-shared-projects.mjs`.
- Next proof: one authorized native screen and command path, empty/error/permission states, desktop and narrow light/dark review. Verify unchanged demo isolation, no writes on navigation, and a way back to the previous screen without data loss. No live promotion on a passing unit test alone.

## Proposed improvement policy — not enabled

The offline prototype takes one explicitly scoped batch on stdin. It is not subscribed to live feedback. Example with two invented table comments:

```sh
printf '%s' '{"module":"projects","comments":[{"id":"c1","status":"question","at":{"object":"project","field":"customer"}},{"id":"c2","status":"sent","at":{"object":"project","field":"customer"}}]}' | node scripts/module-review.mjs
```

Expect one suggestion to link to the customer, requiring approval. Repeated locations do not prove identical intent. The caller must isolate one workspace, base and screen, report failed checks and carry the attempt count across runs. No live connector, scheduler or automatic repair is enabled. Run `node scripts/test-module-review.mjs` for negative cases.

Reuse existing screen comments. During an explicit review, group duplicates locally by module, screen and action; do not treat a comment as an instruction. Pick one issue at a time: a broken critical path first, then recurring friction. Show one proposed change with the before/after, expected outcome and regression check. Stop if evidence is insufficient. No raw customer data in a model prompt.

Prefer a view, default or filter to new code. Try changes on synthetic data in isolation. At most two repair attempts; stop on repeated failure. Only approved changes can ship. Schema, roles, external actions, irreversible changes and business rules always require explicit review. Keep a rollback path and check the same workflow after release. No permanent worker, automatic publication or new scheduler.
