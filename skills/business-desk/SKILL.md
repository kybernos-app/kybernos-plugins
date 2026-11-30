---
name: business-desk
description: Reusable business operations toolkit backed by scripts/business-desk.mjs: generate a customizable 5-table CRM schema (with audio call recordings), compute exact integer-cent draft quotes with configurable VAT and legal mentions, and format structured call or meeting summaries.
whenToUse: Use when setting up a business mini-CRM, preparing a draft quote from a tariff and line items for owner review, or formatting a structured post-call / post-meeting summary. Trade-specific skills specialize this script via flags rather than duplicating calculation or schema logic.
---

# Business Desk

This skill is the manual for `scripts/business-desk.mjs`, a zero-dependency Node.js CLI reusable across any business or activity.

## Commands

### 1. Generate a customizable 5-table CRM schema (`crm-schema`)

Outputs a 5-table database schema (`clients`, `projects`, `quotes`, `calls` with an `attachment` field for audio recordings, and `meetings`) plus table relations.

```bash
node scripts/business-desk.mjs crm-schema \
  --work-label "Projects" \
  --currency EUR \
  --extra-fields '{"projects":[{"key":"site_code","type":"text","label":"Site code"}]}'
```

- `--work-label <label>`: customize the display label of the `projects` table (for example `"Chantiers"`, `"Cases"`, `"Interventions"`, or `"Dossiers"`).
- `--currency <ISO-4217>`: currency code for money fields (default `EUR`).
- `--extra-fields <json|file>`: optional per-table field extensions so trade-specific skills can add domain columns without rewriting the base schema.

### 2. Draft a quote in integer cents (`draft-quote`)

Computes line totals, per-rate VAT breakdown, and grand totals in integer cents with zero floating-point drift. Every quote is produced as `status: "draft"` with `requiresOwnerApproval: true` and must be reviewed by the owner before sending.

```bash
node scripts/business-desk.mjs draft-quote \
  --company '{"name":"North Advisory","identifiers":{"registration":"RCS-123456"},"legalMentions":["Valid for 30 days."]}' \
  --tariff tariff.json \
  --items items.json \
  --vat-rate 20 \
  --valid-days 30
```

- `--company <json|file>`: company `name` (required), optional `identifiers` map (such as registration, VAT ID, insurance policy), and customizable `legalMentions` array.
- `--tariff <json|file>`: optional price catalog (`{ currency, items: [{ code, description, unit, unitPriceCents, vatRate? }] }`).
- `--items <json|file>`: required non-empty array of line items (`code` from tariff or explicit `description` + `unitPriceCents`/`unitPrice`, `quantity`, optional per-line `vatRate`).
- `--vat-rate <number>`: default VAT percentage (e.g. `0`, `5.5`, `10`, `20`; default `20`).

### 3. Format a structured call or meeting summary (`call-summary`)

Builds a concise 4-line summary with decisions, follow-up action items, and recording reference for inbox and CRM records. When `recordingConsent` is not `true` (or `recordingDeleted` is `true`), `recordingRef` is forced to `null`.

```bash
node scripts/business-desk.mjs call-summary \
  --input '{"callerName":"Claire Martin","summaryLines":["Requested quote."],"decisions":[],"actionItems":["Send draft for owner review"],"recordingConsent":true,"recordingRef":"calls/claire.mp3"}'
```

Pass `--format markdown` to print formatted Markdown instead of JSON.

## Verification

Run the bundled executable test suite:

```bash
node scripts/test-business-desk.mjs
```
