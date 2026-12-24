# Local record rules: developer contract

No rules are installed by default. This is a local store capability, not a public route, an editor, or an agent permission. No arbitrary code, network action, background job or automatic field mutation is supported.

## Evaluate a candidate

`core/rules.mjs` exports `evaluateRules({object,rules,event,before,after,readable})`. Use the catalogue object, typed values and `null` for the previous row on load or creation. At most 32 declarations per object. A declaration has exactly these properties:

```json
{"id":"example","object":"project","event":"change","when":{"field":"progress","op":"eq","value":0},"action":"hint","message":"Example only"}
```

`eq` accepts canonical, nonempty numbers, text, choices, checkboxes and dates. `lt` and `gt` require numbers. `changed` takes no value and requires change or update. Only normal, noncomputed scalar fields are eligible. No implicit units or budget thresholds. An invalid declaration rejects the whole list.

| Event | Action | Semantics |
|---|---|---|
| `load`, `change` | `hint` | Pass readable keys. Change requires an actual change to the tested field. Render plain text only. |
| `beforeCreate`, `beforeUpdate` | `block` | Evaluate the resulting row, including untouched fields. An unrelated update may therefore be refused. No retroactive writes. |
| `afterCreate`, `afterUpdate` | `audit` | Record a match in the same transaction. The committed log is the only effect. No external callbacks. |

Do not send all declarations to the browser. The host must first filter client events and field permissions; `readable` is defense in depth, not authorization. Never expose the server's predicate, message or audit to an ordinary writer. A generic refusal can still convey that a policy matched; review any field hidden by a profile before deployment.

## Approve a replacement

`modules/rule-admin.mjs` exports `ruleAdmin({db,authorize,now})` for a trusted local host. The synchronous `authorize({db,actor})` must return strictly `true` for the authenticated owner of this local, unpublished base, excluding publication in progress. Never take the actor or authority from a form. No such production authority is connected here.

1. `preview({actor,object,rules,samples})` replaces the complete list for the object key. Supply up to 32 hypothetical `{event,before,after}` samples covering every proposed event. Results describe those samples only, not the number of matching stored rows. Show `previous`, `next` and `results`; explicitly flag blocking and publication consequences. A new preview supersedes the actor's old one.
2. `cancel({actor,token})` forgets the proposal. `confirm({actor,token,confirm:true})` consumes it, rechecking authority, five-minute lifetime and database fingerprint under the write lock. No retry. An empty list disables all rules on that table. `db.replaceRules` is a private-host primitive, not an endpoint.
3. Catalogue versions retain previous configurations. Activation creates the audit table on demand and refuses direct SQL writes on governed tables while enabled. Disabling restores ordinary SQL access but **does not erase history or re-enable hosting**. A local file administrator or an older engine is not constrained by this application policy. Do not mix engine versions or publish these bases.
4. `db.ruleAudit()` is for trusted local inspection outside writes. Entries carry operation ID, catalogue version, rule ID and journal sequence only. Duplicate operations do not fire twice. A rollback removes the record, journal and audit together. Delete and restore are not create or update events.

## Project and import adapters

Project sends only client hints on official fields the actor may read and edit, with minimal field types and option keys. The isolated page loads four fixed pure modules, never a catalogue or a server rule. Change hints compare against the original draft; opening hints disappear when they no longer match. Both edits and assignments check the completed row before issuing a token and bind it to the catalogue version. Configuration rejects a blocking predicate hidden from a profile with the corresponding write right, in either configuration order. Confirmation cannot join another transaction.

The import tool checks the planned rows before writing, including repeated updates of a key. A blocked plan stops even with `skipRefused`; removing a row could change the meaning of later ones. This is not a transaction over the entire import: concurrent changes and other failures during execution can still cause partial writes. The store checks each actual write.

Run `node --test packages/kybernos-db/test-{record-rules,rule-admin,import,publish,routes}.mjs scripts/test-project-assignment-http.mjs` in Bash and `python3 scripts/recette/project-forms.py` with Playwright and Chrome. Only disposable data is used. Administrator UI and production authorization still require separate acceptance.
