---
name: business-desk
description: "Reusable business operations toolkit backed by scripts/business-desk.mjs. It generates a customizable 5-table CRM schema (with audio call recordings), computes exact draft quotes in the configured currency and VAT rates, and formats structured call or meeting summaries."
whenToUse: "Use when setting up a business mini-CRM, preparing a draft quote from a tariff and line items for owner review, or formatting a structured post-call or post-meeting summary. Trade-specific skills specialize this script via its configuration and flags rather than duplicating calculation or schema logic."
---

# Business Desk

This skill is the manual for `scripts/business-desk.mjs`, a zero-dependency Node.js CLI reusable across any business or activity.

It is not in the catalogue. A skill enters it with an executable test and a use counter (`docs/dev/skills-vs-plugins.md`): the test is here and runs with the repository's tests, but nothing counts its use yet.

## Configuration

Nothing about the business is assumed. Keep its settings in one JSON file and pass it with `--config <json|file>`:

```json
{ "currency": "EUR", "decimals": 2, "vatRate": 20, "validDays": 30 }
```

| Setting | Flag | Meaning |
|---|---|---|
| `currency` | `--currency` | ISO 4217 code. Required, unless the tariff names it (they must then agree). |
| `decimals` | `--decimals` | Decimals of that currency's minor unit, 0 to 4. Required, unless the tariff names it. |
| `vatRate` | `--vat-rate` | Default tax percentage. Used when neither the line nor the tariff entry gives one; `0` for no tax. |
| `validDays` | `--valid-days` | How long a quote holds, 1 to 365 (30 when not set). |

A flag wins over the file. An unknown setting is refused.

## Commands

### 1. Generate a customizable 5-table CRM schema (`crm-schema`)

Outputs a database schema: `objects` for `clients`, `projects`, `quotes`, `calls` (with an `attachment` field for audio recordings) and `meetings`, linked by `relation` fields.

```bash
node scripts/business-desk.mjs crm-schema \
  --config business.json \
  --work-label "Projects" \
  --extra-fields '{"projects":[{"key":"site_code","type":"text","label":"Site code"}]}'
```

- `--work-label <label>`: customize the display label of the `projects` table (for example `"Chantiers"`, `"Cases"`, `"Interventions"`, or `"Dossiers"`).
- `--extra-fields <json|file>`: optional per-table fields, so trade-specific skills can add their own columns without rewriting the base schema. They are checked with the database's own rules; a relation points at one of the five tables. A money field without a currency takes the configured one.

To apply it: create an empty database, then define the objects **one at a time, in the order listed** (each relation points at an object listed before it, or at the table named by an extra field), giving each its `key`, `label`, `title` and `fields` unchanged. `schemaVersion`, `currency` and `decimals` describe the output and are not sent to the database. Read the database back and check that the five tables and their links are there.

### 2. Draft a quote (`draft-quote`)

Computes line totals, a VAT breakdown per rate and grand totals in integer minor units of the currency (the `...Cents` fields). Numbers are read as written and each line is rounded half up. A missing or blank value is never read as 0: the quote is refused. Every quote is `status: "draft"` with `requiresOwnerApproval: true` and must be reviewed by the owner before sending.

```bash
node scripts/business-desk.mjs draft-quote \
  --config business.json \
  --company '{"name":"North Advisory","identifiers":{"registration":"RCS-123456"},"legalMentions":["Valid for 30 days."]}' \
  --tariff tariff.json \
  --items items.json
```

- `--company <json|file>`: company `name` (required), optional `identifiers` map (such as registration, VAT ID, insurance policy), and customizable `legalMentions` array.
- `--tariff <json|file>`: optional price list (`{ currency, decimals?, items: [{ code, description, unit, unitPriceCents or unitPrice, vatRate? }] }`).
- `--items <json|file>`: required non-empty array of lines: a tariff `code`, or a `description` with `unitPriceCents` or `unitPrice`; optional `quantity` (1 when absent) and `vatRate`.
- Optional: `--client <name>`, `--ref <reference>`, `--issued-at <YYYY-MM-DD>`.

### 3. Format a structured call or meeting summary (`call-summary`)

Builds a summary of at most 4 lines with decisions, follow-up actions and the recording reference, for the inbox and CRM records. Line breaks and Markdown in the supplied text are neutralised.

```bash
node scripts/business-desk.mjs call-summary \
  --input '{"callerName":"Claire Martin","summaryLines":["Requested quote."],"decisions":[],"actionItems":["Send draft for owner review"],"recordingConsent":true,"recordingRef":"calls/claire.mp3"}'
```

A recording is kept only when `recordingConsent` is `true`. The script deletes nothing: without consent, a recording that exists is named in `recordingToDelete` with `recordingDeletionRequired: true`; delete it, then pass `recordingDeleted: true`.

Pass `--format markdown` to print formatted Markdown instead of JSON.

## Verification

Run the bundled executable test suite (from the repository, it also hands the schema to the database code):

```bash
node scripts/test-business-desk.mjs
```
