# Project read boundary (opt-in host integration)

This is not a switch for sharing the local Tables server. Its existing routes are owner routes. A host must provide a **separate, isolated** registrar, with no route to the owner listener, its credentials or its other services. An object identity check rejects the same registrar but cannot prove network isolation. Do not mount this on a second wrapper around the same listener. Do not expose it to the demo iframe.

## Host contract

`apply(ctx, { projectRead: { server, db, file } })` expects the usual web server and lifecycle hooks to be present at startup. `server.register({kind, path, handler})` must return a disposal function. By default the only data route on the injected registrar is `GET /kybernos-db/projects`, without query parameters. No default registrar, database or policy is selected. This plugin does not create a listener, issue credentials, provision grants or modify an existing profile.

Set `projectRead.view` to `true` to serve the session-protected read-only page at `/projects` with `/project-view.css` and `/project-view.mjs`. The page is not embeddable. Revocation takes effect on the next fetch, not by pushing changes to an already open tab. Published mirrors may lag behind the source.

Only on a dedicated Gate pointing to this isolated listener, set `KYBERNOS_GATE_PROJECT_READ=1` to forward a signed identity for the exact data GET. The host must trust the exact Gate authority for session validation, not a wildcard, and protect the shared session secret. Keep the upstream private and separate the browser origin from owner services. Do not enable this on a general-purpose Gate.

The host must require a valid browser session and pass Gate's signed person identity. An unknown identity, a session alone or a workspace role is not a grant. The application policy is independent of Cloud membership. A Cloud removal does **not** update this policy: the administering service must explicitly revoke access. Do not use this as an active-member check for assignments.

## Application policy

`db` is the exact business database ULID. `file` is an absolute normalized path in a trusted directory outside the application home. Example with invented values:

```json
{
  "version": 1,
  "db": "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  "grants": [
    {"id":"tester-001","kind":"member","role":"reader","status":"active"}
  ]
}
```

A member role must match an existing database profile to read records. `person` with `owner` grants all supported Project fields and should not be inferred. Set `status` to `revoked` or remove the entry to deny the next request. Use atomic replacement. Limit: 64 KiB, unique IDs, literal ASCII keys and values, no extra properties. Missing, invalid or ambiguous policy denies all access. An unavailable or archived base is not initialized. A published mirror may be stale.

The file must be a regular, single-link, process-owned file with mode 0400 or 0600. The direct parent must belong to the process user or root and not be group/world writable. The administrator must protect all ancestor directories, ACLs and the process account from untrusted writers, including agents. Mode checks cannot establish that isolation. On platforms without the required Unix checks, access stays closed.

## Optional assignments on the isolated listener

Leave both `projectRead.assignment` and `projectRead.edit` unset for read-only access. No production authority is wired. The dedicated Gate flag above is required for all three data endpoints. The host must supply a nonempty `space` and four synchronous functions in `assignment`:

- `lookupGrant({db,space,id})` returns exactly `{db,space,id,kind,role,status:'active',write:true}` matching the independent read policy and the database profile.
- `listPeople({db,space,actor})` returns at most 100 unique `{id,name}` choices permitted for that actor, not a global directory.
- `lookupMember({space,id})` must prove `{space,id,status:'active'}` for each selectable person. Never default an absent status to active.
- `isPublished(db)` must return `false`. Neither mirrors nor uncertain publication states are writable.

Only authorized fields and active choices appear in the optional `assignments` response. POST JSON to `/kybernos-db/project-assignment` with `{action:'preview',field,id,person}` for `responsible` or `assignee` (`null` removes the assignment). Show the returned before/after before sending `{action:'confirm',token,confirm:true}` or `{action:'cancel',token}`. Tokens are local to the process and actor, expire after five minutes and cannot be reused after confirmation. Never log tokens or retry automatically. Reload after an uncertain result. The SQLite write lock protects record revisions, not external authorities. Generic `api.write` paths do not enforce this approval or directory policy; do not expose them on this listener.

## Optional project and task edits

`projectRead.edit` has its own `space`, `lookupGrant` and `isPublished` with the contracts above. Assignment authority never implies edit authority or vice versa. A successful GET may include `edits`, keyed by `project` and `project_task`, with separate `create` and `update` field lists. Missing or empty means unavailable. These lists are hints for forms, never proof of access.

POST JSON to `/kybernos-db/project-edit` with `{action:'preview',object,op,values}`. Include `id` only for `update`. A project takes `title`, `status`, `health`, `progress`, `budget`, `currency`, `start_date` and `end_date`. A task takes `title`, `status` and `due_date`, plus an existing `project` only at creation. Creation requires a nonblank title. Custom fields and assignments are outside this endpoint. No automatic status, currency or progress is inferred.

Optional `edit.listCustomers({db,space,actor})` must synchronously return up to 100 unique contact IDs authorized for this actor. No fallback directory. Only a project editor with read/write access to the link and read access to core contacts and their names receives `customers: [{id,name}]` and the `customer` field option. A missing or malformed directory disables this field, not other edits. Use a listed live ID or `null` to unlink. Existing unlisted links may be left untouched or cleared; they disclose no name. The preview keeps IDs in the diff and returns `customerNames: {before,after}` with null for missing names. Confirmation checks the directory again and compares visible contact revisions under the SQLite lock. The lock does not cover external authorities.

List and cards filter and sort only the loaded subset. Search includes authorized customer names. The page retains controls on return from detail, not across access loss or page exit. No budget ordering or currency conversion.

Show `before` and `after` from the server (only changed fields). Cancel or confirm on the same endpoint using the assignment message shapes. On success reload using the returned record `id` or the task's parent project. Each endpoint has a separate token store. Confirming rechecks the grant, profile, schema, target and parent revisions under the write lock. Approvals authorize a single request, not a particular title: two separately confirmed new projects may have the same title.

## Optional owner-approved views

`projectRead.views` is a separate opt-in, not inherited from `edit`. Supply the same `space`, `lookupGrant` and `isPublished` ports, excluding publication in progress. Only an active person with the owner role on both grants may use the endpoint. The host supplies `propose({text, signal})` backed by `proposeProjectView({text, signal, llm, selectModel})` with its trusted text router and bounded stream. Never bind a browser-specified model or an implicit owner. No production host is enabled by these options alone.

POST JSON to `/kybernos-db/project-views`: `{action:'preview',text}` sends the request and a fixed schema, not records, to the model. The response includes a five-minute token, normalized definition and ordered record IDs. Preview replaces the previous token. Cancel or confirm as for edits. Confirmation creates a non-favourite, shared view on this base, not a private copy. It compares the fingerprint and result again inside the outermost transaction. This cannot lock an external authority. The model cannot confirm. Do not retry an uncertain save automatically.

The Project GET exposes `viewSuggestions:true` and compatible `savedViews:[{id,name}]` only to authorized owners. `{action:'open',id}` recomputes order, filter and currency compatibility. No implicit conversion, no mixed currencies for budget comparisons, no grouping, calendar or combined health/status sort. These checks are specific to this route, not a guarantee about generic consumers of saved views.

### Managing shared views

`projectRead.views.manage: true` is a further opt-in, not implied by permission to create a suggestion. The `open` response for an eligible view then includes `management:{revision,pinned}`. Eligible views use a generated ULID, `owner:'me'` and round-trip through the supported schema without losing settings. Shipped Project view IDs and arbitrary browser definitions are not eligible. Pinning affects the shared Tables bar, not a person's project favorites. Tables normally falls back to the first pinned view or, if none, the first by creation order. Any operation that would change that fallback ID is refused. This endpoint offers no deletion or default switch.

POST `{action:'manage',id,revision,op}` to the same endpoint. `op` is `pin`, `unpin`, `rename` or `duplicate`; only the last two require and accept `name` (trimmed, 1–60 characters). No model is called. The preview includes `impact:{id,op,before,after}` with a name and pinned state on each side, the resulting view, and ordered matching project IDs. These are matches, not writes. The same cancellation and one-use confirmation contract applies. The approved change is recomputed under the outermost SQLite transaction; renaming or changing a pin preserves the ID and all other settings. A duplicate receives a new ID and is never pinned. Personal startup choices are not rewritten. Verification: `node --test scripts/test-project-{view-approval,assignment-http}.mjs` and `python3 scripts/recette/project-views.py --personal`.

## Local factual summary

On request, `core/project-summary.mjs` computes facts from the last successful read. No request, model, clock, write, private thread or history is involved. Refresh to recheck permissions. Lists and cards use the filtered rows; a saved view narrows the input to its own columns and excludes tasks. A task must belong to the displayed parent. Declared progress is independent of task completion. Project end dates never substitute for deadlines. Missing dates are counted only for explicit nulls, never omitted fields. A partial response is labeled and cannot give a list budget or earliest deadline.

Amounts require the same uppercase three-letter unit on every included row and an exact decimal representation with at most three fractional digits within the safe scaled integer range. Otherwise the summary omits the amount. This is not currency conversion, an alert or an automation. Run `node --test packages/kybernos-db/test-project-summary.mjs` and the calendar, views and discussion Chrome recipes.

## Task calendar

The calendar is a local presentation of loaded tasks of matching projects, not a saved view. It requires a received `due_date` field on at least one linked task. An explicit null means unscheduled; an omitted or invalid field does not. Project dates are never substituted. The first month is the local current month if occupied, otherwise the earliest due month, falling back to today when there are no dates. Dates stay civil across time zones. Below or at 760 CSS pixels an agenda replaces the month grid. Follow a task to its parent and return without losing the month. Refresh to recheck access; loss of the field removes the mode.

Run `python3 scripts/recette/project-calendar.py` with Playwright and installed Chrome. The optional argument is an untracked screenshot directory. Boundary dates and partial responses are browser fixtures; the reader's hidden deadline and the owner's revoked access go through Gate.

## Linked details

Task details and the customer overview are local projections of the last successful read. They do not query Contacts or grant access to another table. Resolve a task only under its received parent, and a customer only through the supplied `{id,name}` list. Join by ID, never by display name. Projects linked to the same customer can be outside the current search or saved view, but never outside the authorized response. A partial response is not a complete customer history. As with other loaded fields, permission changes take effect on reread, not through a live subscription.

Run `python3 scripts/recette/project-calendar.py` for homonyms, hidden dates, keyboard return, pending edits and revoked access, and `python3 scripts/recette/project-views.py` for the return to a saved view. Neither script needs an external model.

## Record activity

Optional `projectRead.activity` requires `space`, `isPublished` and a synchronous `lookupGrant` returning exactly `{db,space,id,kind,role,status:'active',activity:true}` matching the independent read policy on a local database. Only enable this for stable, never reused identifiers and people allowed to see the history of currently readable records, including before a relationship changed. This is not a security audit or an atomic lock on external policy changes.

With `activity:true`, opening history sends `POST /kybernos-db/project-activity` with `{action:'read',object,id}` for a project or project_task. The service rereads the authorized projection. It returns up to 20 events in reverse journal order, with time, kind and only currently visible field keys for updates. Hidden-only updates do not count toward the limit or `more`. No identities, values or journal sequence numbers are returned. The store does not seal pending SQL entries. Test with `python3 scripts/recette/project-activity.py`.

## Private discussion

Optional `projectRead.discussion` requires `space`, `isPublished`, `lookupGrant`, `participants` and `store: projectDiscussionStore(sql)` from `modules/project-discussion.mjs`. Supply a separate private SQLite connection outside business files, mirrors and exports. The host owns access, retention, backups and closing. No notifications, model calls, tools or screen feedback are involved. Plain text is shared with the entire displayed group; it is not redacted by field permissions.

Require exact synchronous `{db,space,id,kind,role,status:'active',discussion:true,post:boolean}` matching the independent policy for each person. `participants({db,space,object,id,parent})` echoes those keys plus `epoch` (private random UUID v4) and ordered `people` (1–30 unique `{id,name}` pairs with distinct display names). Supply the same group to all members. Every member must currently see that record under the same project. Never reuse IDs. Rotate the epoch on membership, disclosure or scope changes, even when restoring the same roster. A new group has a separate thread, not access to earlier messages. Read authorization is checked on request, not pushed to open tabs. Rechecking before commit cannot lock an external directory: do not activate without a host policy for concurrent changes and a load test for the expected roster size.

`POST /kybernos-db/project-discussion` accepts `{action:'read',object,id}` or `{action:'post',object,id,audience,nonce,text}`. Use the audience returned by the read, a fresh UUID v4 per intent (reuse only for an identical retry), and trimmed plain text up to 1000 UTF-16 units. The last 30 messages are shown in insertion order. Identity comes from Gate; the audience digest is not a credential. Verify with `node --test scripts/test-project-assignment-http.mjs` and `python3 scripts/recette/project-discussion.py`.

## Personal favorites and opening view

Optional `projectRead.preferences` needs `space`, `isPublished`, `lookupGrant` and `store`. Use `projectPreferenceStore(sql)` from `modules/project-preferences.mjs` with a dedicated synchronous SQLite connection under host control. Keep the file private, outside business snapshots, published data and served directories. The host owns permissions, retention, backups and closing the connection. Do not reuse person identifiers. No store or grant is inferred. An exact synchronous grant `{db,space,id,kind,role,status:'active',preferences:true}` must match the independent read policy. This gives no right to change business data, edit shared views or invoke AI. A reader can opt into a personal preference without a business write grant.

The Project GET optionally includes `preferences:{revision,favorites,start}`. POST `/kybernos-db/project-preferences` with `{action:'favorite',id,value:boolean,revision}` or `{action:'start',value,revision}`. Start is null (standard list), `{mode:'list'|'cards'|'calendar'}` or `{view:id}` for a currently offered saved view. An explicit personal choice saves immediately; it is not an approval for any other change. A stale revision must be reloaded, not retried. Each write checks current access, then uses a single conditional SQLite statement scoped to space, base, identity kind and person. The database and external rights service do not share a transaction.

Only loaded projects can be selected. A maximum of 500 favorites is stored, including any no longer visible. Inaccessible IDs stay private and are omitted from responses; they can reappear when access returns. An unavailable start falls back to the list without rewriting the preference. Saved views still use the authorized open path. Neither the shared view star nor its definition changes. No preference tracking or automatic adoption is enabled.

When the saved choice is unavailable, the response includes `start:null, unavailableStart:true` without its identifier. The person can explicitly replace it with the list. Run `python3 scripts/recette/project-views.py --personal` to exercise this, stale tabs, reader isolation and a simulated suggestion on a disposable base.

## Verification

For UI checks run `python3 scripts/recette/project-forms.py` with Playwright and installed Chrome. Optionally pass an untracked screenshot directory.

Run `node --test scripts/test-project-{read,grants,gate,assign,assignment-http,edit}.mjs` from the repository root in Bash with modern Node. This uses real Gate on loopback, a synthetic ticket issuer, temporary homes and disposable SQLite databases. It does not validate production deployment, network isolation or browser rendering.
