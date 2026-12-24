# Spec: native e-signature (`signatures` module) with an event outbox

Status: draft for implementation. Written against `dev` at `5ec23464`.

## 1. Goal

Send a PDF (a quote, a contract) to one or more contacts, have them sign it, keep the evidence, and emit
`signature.completed` so that other modules can react. Level: **simple electronic signature** (eIDAS), the
level Odoo Sign documents for itself. No claim of advanced or qualified signature anywhere in the product.

## 2. Out of scope (do not build)

SMS codes, itsme, Aadhaar, qualified signature (QES), PAdES certificate sealing, templates reused across
documents, signing order, reminders, the Projects module, dashboards, module version upgrades.

## 3. What exists (read before writing)

All paths are under `packages/kybernos-db/`.

- `modules/spec.mjs`: a module is data only (`id, version, name, description, requires, objects, extends, views, profiles`), labels are `{en, fr}`.
- `modules/engine.mjs`: `installModule` answers `skipped` for an active module, whatever its version.
- `modules/contacts.mjs`: `contactsDoor`, the shared `contact` table (a company is `kind = company`).
- `modules/crm.json`: the closest example of a shipped module.
- `store/db.mjs`: `write` (one `BEGIN IMMEDIATE` transaction, nested writes join it) and `together`.
- `core/sign.mjs` and `test-sign.mjs` already mean **authorship of an operation**. Do not reuse the word `sign`: name everything `signatures` / `esign`.
- `routes.mjs`, `session-guard.mjs`: every data route needs the DSH signed session and a Host check.
- `share/`, `remote/`: how things leave this computer today.
- No PDF library is in the package. `vendor/NOTICES.md` shows how one is vendored (version, licence, hashes, `test-vendor.mjs`).

## 4. Design

### 4.1 Two stores, one truth

The business tables can be edited by the person, the agent and raw SQL. Evidence must not live there.

- **Evidence store** (truth): its own SQLite file beside the dbs folder, mode 0600. Only the signature service writes it.
- **Module tables** (mirror): what the person sees, links and filters. A change there never changes the evidence.

### 4.2 Module `modules/signatures.json`

Requires `core`. One table `signature_requests`:

| field | type |
|---|---|
| `title` | text |
| `signers` | relation to `contact`, many |
| `status` | choice: `draft, sent, viewed, completed, declined, cancelled` |
| `document` | attachment (original PDF) |
| `signed_document` | attachment (stamped PDF) |
| `sent_on`, `completed_on` | date |
| `request_ref` | text (id in the evidence store) |

Views: a board by `status`, a list.

### 4.3 Evidence store tables

- `requests(id, record_id, doc_sha256, status, created_at)`
- `signers(id, request_id, contact_id, name, email, token_sha256, expires_at, signed_at)`
- `fields(id, request_id, signer_id, kind: signature|date|text|name, page, x, y, w, h, value)` with positions as percentages of the page.
- `audit(seq, request_id, type, at, ip, user_agent, data_json, prev_hash, hash)`: append-only, `hash = SHA-256(prev_hash + canonical row)`.
- `events(id, type, payload_json, created_at, delivered_at, attempts, last_error)`: the outbox.

Rules:
- The token is 32 random bytes, shown once, stored only as a hash. It expires (30 days by default) and is dead after signing.
- A state change, its audit row and its event are written in **one transaction**.
- On completion: stamp the signatures on the PDF, append a certificate page (signers, times, IP, document hash, last audit hash), hash the result, and sign that hash with an Ed25519 key kept in a 0600 file. Say in the certificate that the key belongs to this installation, not to a certification authority.
- `verify(requestId)` recomputes the document hashes, the chain and the signature, and names the first thing that does not match.

### 4.4 Outbox

Events: `signature.sent`, `signature.viewed`, `signature.completed`, `signature.declined`.
A dispatcher delivers to in-process subscribers at least once, with backoff, and replays undelivered rows at start.
Subscribers are idempotent on the event id. One subscriber ships in this lot: it updates the mirror row.
The evidence store and the business base are two files, so no transaction spans them: the outbox is what keeps them in step.

### 4.5 Provider seam

`{ create(request), status(ref), cancel(ref), ingest(webhook) }`, one implementation now: `native`.
A Documenso connector comes later behind the same seam. Do not write it now.
Facts measured in a local lab, for later: `POST /api/v1/documents` needs S3 upload transport; webhooks
`DOCUMENT_SIGNED` and `DOCUMENT_COMPLETED` arrive with an `X-Documenso-Secret` header.

### 4.6 Who can do what

- Person: create, place fields, send, cancel, download, verify.
- Agent (Kaby): prepare a draft and read statuses. Sending needs the person's approval. The agent **never** opens a signing link, fills a field or signs, and never sees a token.
- Signer: reads and signs their own request with the token, nothing else.

### 4.7 Signing page

A single page: the PDF (vendored pdf.js), the fields to fill, a signature typed or drawn, an explicit consent
checkbox, Sign and Decline. English and French, readable at 390 px, light and dark.
It is the only route without the DSH session. It is therefore its own narrow surface: token-only, rate
limited, body size capped, no listing, no other data, no difference in answer between unknown and expired.

## 5. Open decision (owner): how a client reaches the page

DSH listens on `127.0.0.1`: a client outside this computer cannot open the page.

- **This lot**: local link only, clearly labelled as such. No email is sent.
- **Next lot**: host the signing page on the person's cloud computer (`remote/`, `*.kaby.app`), then email the link with a one-time code. Email verification is meaningless before this.

Do not expose a local port or a tunnel to work around it.

## 6. Delivery

Branch from the tip of `dev`, in its own worktree (`AGENTS.md`, rule 11). No engine patch. A bundle never stops DSH from starting.

1. Evidence store, hash chain, outbox, `verify`, with tests. No UI.
2. Module manifest, service, mirror subscriber, session-guarded routes.
3. Signing page and PDF stamping (vendored pdf.js and pdf-lib).
4. Screens to create and send, agent tools with approval.

Stop after lot 1 and report before going on.

## 7. Acceptance

- Create, send, open, sign: status `completed`, signed PDF produced, one `signature.completed` event delivered, mirror row updated, with no manual step on the owner's side.
- Changing one byte of the signed PDF, or one audit row, makes `verify` fail and name it.
- Killing the process between commit and delivery: the event is delivered at the next start, once in effect.
- A used, expired or unknown token gives the same refusal. A token appears in no log, journal, state or prompt.
- The agent cannot send without approval and cannot sign at all.
- `node scripts/run-all-tests.mjs` ends with 0 red; `node scripts/garde-depot.mjs` passes.
- The signing page was opened in a real browser and looked at: desktop, 390 px, dark.
