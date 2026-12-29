# Workspaces: scope and acceptance

Open the **Workspaces** label in the Kybernos sidebar. The chevron only collapses the list. The four destinations are Home, Workspaces, Chats and Archived. A workspace opens Overview, Chats, Context, Creations, Abilities, Environment, Access and Settings. On narrow screens the page selector replaces the record navigation.

The host bridge is `sources/kybernos-plugin-client/14k-workspace-screens.js`. The module in `packages/kybernos-db/screens/spaces.html` consumes it, not a second registry. Without the screens bundle, the earlier project pages remain available.

## What Access controls

| Resource | Authorization | Revocation |
|---|---|---|
| Automatic context | Unique session membership in a valid workspace. The owner picks all chats, selected chats, selected active teams, or none. Team mode needs at least one active team; all must be installed and selected. | Rechecked at prompt assembly. This does not erase earlier messages or a mirrored AGENTS.md. |
| Directly uploaded documents | Private by default. A verified owner may give named active team members read-only access to present and future uploads. Gate must be configured to sign rights reads. A device tunnel does not identify a viewer. | Membership must still match on each read. A missing directory denies viewers. The owner can revoke all offline. Downloaded copies cannot be recalled. |
| Document excerpts | Separate opt-in per text file; no automatic use of other files. At most five selected UTF-8 documents, with a combined excerpt budget of 6,000 UTF-16 code units. | Disable sharing or remove the local copy. The original file is untouched. |
| Cloud brief | An environment may include the permitted instructions and notes. It does not automatically include local workspace documents. | Rechecked before dispatch. Changes in workspace, environment or brief cancel the prepared operation. |

These are not operating-system file permissions, nor a per-person ACL on the DSH session list. A person with shell access to the same account is outside the document viewer boundary. Team mode is a filter over the active chat team roster; it does not authenticate a human operator or a role inside a team.

## Persistence and evidence

- Archive keeps chats and files. Before removal, the module checks automation destinations and direct uploads. Remove direct copies first or archive instead. An automation that cannot obtain its dedicated destination must not adopt the first project in the registry.
- Creations uses `deliverables/presented`, unique ownership and an exact regular file in the corresponding workspace. It does not infer a delivery from a filename mention or from directory contents. Journal bounds or an unavailable log may produce a partial result. Shared file paths with conflicting claims are omitted.
- Local token deltas require the same known owner at consecutive observations. They are **not** a billing amount. Eligible Kybernos model requests can carry a random request ID; the local association contains no prompt or credential. Its 35-day, 500-entry limit does not certify complete coverage.
- A billed plan percentage needs a complete request set, matching server receipts and the authoritative allowance for the same window and account. A personal key needs the actual provider charge and currency. Missing receipts are unavailable, never estimated from token counts or inferred from the platform's zero BYOK charge. The current client does not fetch a personal account export or show unverified amounts.

## Reproducible checks

Use a disposable development profile, not the stable app. See [live testing](live-testing.md). Never put a sign-in token in a URL or use real credentials in fixtures.

1. Start with one project containing ordinary files but no chats. Verify zero creations on the card, Overview and Creations. Archive the project, reload, restore it, then reload again.
2. Add a disposable text document in Context without a chat. Allow its excerpt, reload, disable it, download and compare bytes, then remove the copy. A second workspace must never list that upload.
3. In Access, disable automatic context, reload, and cancel a change back to all. Test selected chats and, with installed test teams, a mixed allowed/disallowed roster. No unapproved excerpt should appear.
4. With a synthetic signed Gate person and fixture directory, confirm that only a named viewer can download, not upload, delete or opt a file into context. Remove membership and retry. A stale selection must not silently overwrite a newer policy.
5. Inspect French and English in both themes, a full desktop and 390/480 px phone widths. Include the document viewer picker, read-only view, empty archive and long team lists.

```sh
node scripts/run-all-tests.mjs --only workspace --jobs 1
node packages/kybernos-db/test-spaces-screens.mjs
node packages/kybernos-plugin/test-write-guard.mjs
node packages/kybernos-cloud/test-computer-turn.mjs
node --test packages/kybernos-gate/test/core.test.mjs packages/kybernos-gate/test/server.test.mjs
```

Use the shared regression gate for a committed cross-bundle candidate. Targeted results do not replace it; report skipped checks separately.
