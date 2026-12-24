---
name: business-recipe
description: Design and rehearse a numeric change in a business module, distinguishing stored fields from totals derived from a ledger. Produce an impact preview and an acceptance plan, never a live update.
---

# Design one business decision

Use this before implementing a module or extending an existing one. The script validates a **design**, not the installed schema, permissions, or test evidence. It never grants access or applies a change. Use invented examples only.

1. Identify the decision, who can make it, a counterexample and the smallest useful screen. Find the existing object and version before adding one. List the shared entities, who owns the authoritative copy, which fields must remain private and the cost of a wrong decision. If the role, relation or source of truth is unknown, stop and ask. For nonnumeric changes do not force a numeric model.
2. From this folder, choose the closest example. Read it, replace its values with a fictitious case and pipe **one JSON object** to the script. Requires Node 22 or newer, no packages. Replay both examples and the acceptance tests with:

   ```sh
   node scripts/recipe.mjs < project.json
   node scripts/recipe.mjs < stock.json
   node --test scripts/test-recipe.mjs
   ```

   All example keys are required, no extras. Use lowercase snake case identifiers (up to 40 characters), a three-part numeric version, a list of distinct hidden fields (up to 60), and either a visible link `{ "field": "product", "target": "product" }` or `null`. Numbers are bounded by ±1 billion, at most six decimal places. Input limit: 16 KiB. `approval: true` means approval **will be required**, not that anyone has agreed.

   - `edit`: use a record revision or a broader fingerprint. Both numbers must be in range and different. Project progress 42 → 57 is **+15 percentage points**, not a task completion ratio.
   - `ledger`: require a parent link and a fingerprint that detects offsetting movements even if the record revision never changes. A count of 8 against 10 adds **one −2 movement**, never a direct edit. A matching count still records a zero movement. An unknown previous total is `null`, not zero. A negative previous total may be corrected. The new count must be in the declared nonnegative range.

3. Exit 1: fix the reported issues; never weaken rights to pass. Exit 0: show `impact` and explain the proposed tests in `checks` as **pending**, not passed. A valid design is not a migration or approval. Check every identifier, relation, bounds, profile and conflict mechanism against the real module definition before implementation. Do not copy a screen to reuse its rules.
4. Prove the tests on disposable data: install alongside another module, try allowed and forbidden roles, preview and cancel, change state on a second connection, revoke rights, expire and replay a ticket. Test a lost reply after commit: inspect history, never retry blindly. Require a transaction, one signed change, and unchanged unrelated records. Reopen, disable and re-enable; check rollback on a copy. Inspect narrow and wide layouts in both themes and supported languages. Report failures, skips, and untested paths separately. No rollout without a fresh, scoped decision.

## Optional measurement

Off by default. Only with separate permission for this purpose, add `--count-in DIR` to a real design run, not examples or tests. Use an existing dedicated private directory owned by the operator (POSIX mode 0700, trusted parent). A successful simulation appends one dot to `business-recipe-YYYY-MM-DD.count` (UTC); byte size is the daily count. No identities, field names, values, or network calls. Exit 2 means the simulation succeeded but measurement failed; do not retry automatically. Stop passing the option when consent ends. Agree retention before collecting; the script never deletes files. Review the last 30 UTC days only when coverage is known. Missing consent or failed collection is not zero use. Counts measure simulations, not adoption, people or time saved.
