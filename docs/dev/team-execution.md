# Team execution boundary — candidate, not enabled

The host still runs the existing chat-led path. The candidate scheduler has no authority to open a workspace, pick an account or start a model on import. Do not start both paths for the same request. No engine patch, server deployment or new broker is required for these local contracts.

## From a team to an activation

1. The host resolves the authorized team root and exact team id, then supplies source text and a trusted YAML parser to `readTeamPlan`. Only explicit v2 plans enter that path. Never execute the cards' summary, synthesize missing stages, or silently reinterpret a legacy team. Block unsupported definitions before starting children.
2. The coordinator binds a stable run id to the authenticated tenant, workspace, user and **coordinator** machine. The Cloud billing space is distinct from a DSH workspace and its local environment. Directory equality is not membership. Put the SQLite file in a trusted, owner-only directory; its contents include worker results, not just counters. Do not log or export raw checkpoints.
3. `runTeam` checks dependencies in authored order. Its `authorize` callback receives stage, budget, role, requested route, attempt and job key. The host must enforce membership, capabilities, route allowlists, consent, deadline and quota **before** dispatch. A bounded call count is not a monetary budget. If a cost ceiling cannot be enforced, do not allow that run. No automatic provider fallback is permitted.
4. `createDshAdapter` needs a live parent and an explicitly authorized backend. The backend is not the role's model provider. Its separate preflight must validate the exact catalog entry and reasoning level against current settings. Caller delivery returns a child id and text; neither proves the billed route or token usage. A missing receipt is not a zero-cost result.
5. Validators are host-owned. A `when` verdict selects a branch; an `until` verdict decides whether to repeat. Missing evidence leaves a correlated question, not an implicit pass. A map consumes one bounded JSON list; reductions see results in input order. A skipped branch cannot silently satisfy a required check.

## Recovery and external workers

The SQLite store is a local coordinator journal, not a distributed lock. A single conditional update wins a stale version race. On restart, completed jobs are reused. A trusted reconciler must prove the former owner stopped and every unresolved job was never dispatched before taking over a running checkpoint. Timeouts, lost acknowledgements and uncertain effects are not retry permission. A blocked terminal run needs human review. Do not resume it under a new id just to bypass the block.

Future external adapters must bind the job key to the target machine and authenticated space, check idempotency before work, and return a durable receipt covering actual route, usage, final state and artifact references. Local paths are not portable artifacts. Do not forward profile credentials or grant owner-level Remote pairing to Cloud members. This contract does not implement a Cloud worker or shared storage.

## Release checks still required

- Exercise the host entry point, parent teardown, admission and model attribution through the real native service on both releases. Validate against an independent reviewer, including a rejected deliverable.
- Preserve historical team journals and show new runs without turning old records into new work. Exercise answer routing, stop, crash and restart from a chat.
- Verify local and Cloud auxiliary model policies separately: titles, reporting and translation must not silently switch provider or billing space.
- Verify both migration stores and rollback boot, Browser Use across restart, privacy, session isolation and responsive UI. Passing the local contract tests does not certify these checks.
