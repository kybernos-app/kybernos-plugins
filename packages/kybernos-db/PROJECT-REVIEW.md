# An optional private budget review session

`modules/project-review.mjs` is an isolated host adapter, not a route, an automatic observer, a memory reader or a shared view writer. Test it with `node --test scripts/test-project-review.mjs` from the checkout. No real account or data is needed. It supports just one hypothesis: opening a private list of at-risk projects sorted by descending budget could reduce manual steps. Neither the order nor a preference is inferred from sensitive values.

## Host boundary

Bind a fresh `projectReview({ actor, epoch, service, db, space, lookupGrant, isPublished, lookupConsent, lookupContext, now })` to one authenticated owner session. `db` is the current local business base ID, `now` an optional clock in milliseconds. Use the existing Project owner write grant and publication check. Never expose the session object or its ports to the browser. Do not initialize a session on a page load or after a refusal without a new opt-in. The host owns authentication, suppression across sessions and the consent record. Rotate the opaque epoch (8–64 ASCII letters, digits or hyphens) on every policy or context change. Call `stop()` and release the object on revocation, sign-out, expiry or loss of the host session. The adapter checks on each operation, not in the background. Reads and external grants have no shared lock.

Both extra synchronous ports receive `q = {db, space, id, epoch}`. They must answer exactly:

- `lookupConsent(q)` → `{...q, observe:true, suggest:true, measure:true}` only for explicit, current authorization covering all three purposes. No partial collection.
- `lookupContext(q)` → `{...q, purpose:'budget_review', memory:'risk_first', skill:'project_views', allowed:true}` only for a confirmed business purpose, relevant authorized memory and available view capability. These are attested codes, not a prompt, an installed skill name or a request to read personal memories. Return null on conflict or uncertainty. The test uses invented attestations. No real source is connected.

## Protocol

1. A trusted completion hook calls `record({seq,steps,kind:'risk_budget'})` once per completed equivalent review. `seq` is a strictly increasing positive integer local to this session. Count the same steps before and after, including manual fallback after adoption, not impressions, unrelated clicks or preview opens. The host must verify equivalence, completion and deduplication. Never accept arbitrary browser counters. The adapter holds daily counts in memory (2–20 steps per manual review, 100 reviews per day); it closes at the start of the 31st UTC day or on a backwards clock when next called.
2. `preview()` requires at least three distinct days. Explain `evidence` (UTC day numbers), `reason`, `hypothesis`, audience and how to stop. Use the returned ordered IDs only within this authenticated session. The Project evaluator checks the official schema, name collisions, currency and limits. It immediately cancels its own shared-save token. Only a separate private, single-use token leaves this adapter. No model or shared save is invoked.
3. `decide({token,action})`: `cancel` discards the proposal, `decline` closes the session, `accept` enables a private shortcut until `stop()` or expiry. Five minutes maximum; a new UTC day, completed review, new preview or database change invalidates acceptance. Nothing changes in the business base. No permanent view, default, setting or approval history is written. `open()` reevaluates current records, not a captured set.
4. `measure()` gives counts and average steps before and after (1–20 steps per completed review after adoption, 3000 reviews maximum). With no post-adoption evidence the effect is null. A negative saving means more steps. This descriptive difference is not causal evidence or a time estimate. Show sample sizes. `stop()` clears the aggregates and removes the shortcut, not a business record.

Before any real activation, supply and test the missing host boundaries above, explicit controls and a private decision history with a retention policy. No real monitoring, autonomous rollout, field, rule or automation changes are authorized by this example.
