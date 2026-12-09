---
name: recette-kybernos
description: Run the Kybernos customer-journey recette (acceptance test) against the DEV server kybernos-dev-server.fly.dev in a real browser, fully autonomously: test accounts on essai-…@kaby.app whose codes and mails Claude reads itself, the trial, free models, Stripe test payments, cloud computers, Connect channels, calls, every transactional e-mail, the Kaby Mail injection checks and Kaby's feedback loop. Records each case with a proof and builds one HTML report. Use when the owner asks for « la recette », a customer-journey pass, a check of the trial/payments/e-mails on dev, or before promoting server work to production. For the local DSH app after a DSH update, use dsh-update-recette instead.
---

# Kybernos recette on the dev server

**Golden source (since 2026-12-09):** the full recette is the doc https://claude.ai/artifact/6sSS8ssec6tc8Uv3ReZTtg . Its machine list is
`docs/recette/cases-golden.json` (generated from the doc by `scripts/recette/golden-cases.py` from a Markdown export kept as
`docs/recette/golden-source.md`; never edit the JSON by hand; step ids such as D.4 never change). Take the cases whose `skills` contain
`recette-kybernos`, record results under the doc's step id, and skip `runner: owner` (Miled), `prod-read` (production, read only) and `absent`
(feature not built: confirm the gap and note it). The older plan below stays the reference for tools and rules.

The plan is `docs/recette/strategie-recette-2026-12-07.md` (why, scenarios, triage, what is not tested) and its machine list
`docs/recette/cases-flydev.json` (69 cases, threads F0-F8). This skill is how a thread runs its part of it.

## Non-negotiables

1. **Dev only.** `kybernos-dev-server.fly.dev`. Production (thread F8) needs the owner's go for every write.
2. **No human in the loop for codes.** Accounts are `essai-<date>-<case>-<rand>@kaby.app`; codes and mails are read with `kaby-mailbox.mjs`.
   Never yopmail, never ask the owner for a code.
3. **Real browser, real server.** Playwright Chromium (already installed: `require('playwright')`, `chromium.launch()`), the app's built-in
   browser, or Claude in Chrome when a page refuses automation. A replica is used only when the strategy says so, and the report says it.
4. **Proof or it did not pass.** Every OK has a replayable proof (command and its output, a DOM measure, a dated screenshot, a network extract).
   « The small model saw nothing » is not an OK.
5. **Money.** Stripe in TEST mode only: check `pk_test_` on the checkout page and `cs_test_` in its URL before anything. Spending caps decided
   by the owner on 2026-12-07: 5 $ of Fly for computers, 5 $ of Telnyx for calls and texts, **no number bought** without his yes.
6. **Card numbers.** Server-side payment steps use Stripe's test API with `pm_card_*` tokens (no card typed). Typing a test card on the
   hosted Checkout page of the Fly dev server is not something Claude does (its safety rules allow test payments only on a local host);
   the paths are in the strategy § 0 D1: the owner types it, or the payment runs on a local replica wired to the Stripe TEST account.
7. **Triage.** P0 blocking and P1 visible are fixed during the recette (failing test first, one commit each, another agent validates);
   P2/P3 go to the ledger for after production. A P0/P1 caused by an unfinished feature may instead be hidden or marked Experimental, **only
   with the owner's yes** (strategy § 8).
8. **Evidence outside git**: `~/kybernos-archive/recette-2026-12/` (override with `RECETTE_EVIDENCE`). Screenshots at deviceScaleFactor 1.
   The Mac's disk is tight: no builds, one browser at a time.
9. Never push the plugins' `dev` to the public `origin`.

## Tools (`scripts/recette/`)

| Command | What |
|---|---|
| `node scripts/recette/preflight.mjs` | health, Fly release, disk ≥ 5 GB, mailbox; lists what to check by hand |
| `node scripts/recette/flydev-account.mjs signup --case A1 --lang fr` | a new test account by e-mail code; prints email, workspace, welcome credit, seconds; the token goes to a 0600 file |
| `node scripts/recette/kaby-mailbox.mjs code <addr> --since <iso>` | waits for and prints the code mailed to a test address |
| `node scripts/recette/kaby-mailbox.mjs read <addr> --limit 5` | subject, sender, language, links, text, SPF/DKIM/DMARC of each mail: judge every transactional mail with it |
| `node scripts/recette/stripe-test-pay.mjs <cs_test_…> [--card visa\|declined\|fails_later]` | pays a subscription Checkout session of the dev server in Stripe TEST mode on its own machine (no card typed); `renew <sub_…>` attempts the renewal now (past_due after `fails_later`), `recover <sub_…>` pays it with a good card. Top-ups (one payment) still need the Stripe page |
| `node scripts/recette/report.mjs record <id> ok\|ko\|na\|untestable --proof "…" [--sev P1] [--shot f.png] [--note "…"]` | one result |
| `node scripts/recette/report.mjs html` | `rapport.html` in the evidence folder, with counts and open P0/P1 |

The mailbox runs a tiny reader on the dev machine through `fly ssh console`, so the Resend key stays there. It refuses any address that is
not `<name>@kaby.app` and any app that is not the dev server. Mail sent from `@kaby.app` to `@kaby.app` is dropped by the server's loop
guard: inbound Kaby Mail cases (K4, S1-S6) need a sender outside kaby.app.

Server-side scripts worth reusing (in `kybernos-server/scripts/`): `stripe-live.ts` (Stripe TEST through the CLI), `computers-live.ts`,
`computers-versions-live.ts`, `telegram-live.ts`, `phone-loop-live.ts`, `mcp-kaby-live.ts`, `owner-setting.ts` (owner settings, with the saved
owner session). Plugin checks: `scripts/check-*-live.mjs`, `audit-i18n-live.mjs`. Stripe runbook: `kybernos-server/docs/runbooks/stripe-test-environment.md`.

## A thread's loop

1. `preflight.mjs` (stop on KO, say why).
2. Take the thread's cases from `cases-flydev.json` (`thread: "F1"` …) and the scenario table of the strategy.
3. Run each case; `report.mjs record` it at once with its proof.
4. Triage each KO (P0-P3). Fix P0/P1 on a branch (from the tip of the repository's `dev`), redeploy Fly dev from that branch, rerun the case and its
   neighbours; a different agent marks it OK.
5. Clean up what the thread made (accounts, Stripe test customers, computers, bots tagged with the campaign) and add up the real spend.
6. `report.mjs html`; tell the owner in a few lines: counts, open P0/P1, decisions that are his.

## Tests

`node scripts/test-recette-tools.mjs` (no network) holds the case list, the refusals and the report together; it runs in `run-all-tests`.
