# Handoff — UX review of the Kybernos settings, 2026-12-02/03

Read this first when you pick the work up in a new session. It says what was done, what was
dropped, what is left, and where the evidence lives. Everything below is either committed on
`dev` or on this machine at the stated path.

## Where the work is

| What | Path | State |
| --- | --- | --- |
| The journal: 17 findings with their screenshots, the method, the functional tests | `artifacts/bugs-dsh-2026-11-30/index.html` | committed (HTML only) |
| The action plan: each finding → the fix → **whether a mockup is needed** | `artifacts/bugs-dsh-2026-11-30/plan-action.html` | committed (HTML only) |
| The 21 screenshots the two pages show | `artifacts/bugs-dsh-2026-11-30/captures/*.png` | **not** in git (media, rule 4) — on disk only |
| The first report, the improvements journal | `ameliorations-plugins/`, `artifacts/refresh-probe/` | committed |

## What landed in the code

Two commits, merged into `dev`:

- `264580c7` — three labels that told the wrong story about state.
- `c8cd8aea` — the merge (`ux-coherence-lot1`, already deleted; refs archived in
  `~/kybernos-archive/kybernos-plugins-refs-2026-12-03-0143.bundle`).

| Finding | File | Change |
| --- | --- | --- |
| UX-04 | `packages/kybernos-maintenance/client.js` | the "update available" card moved from bottom-left (over the Settings column, hiding "System") to bottom-right |
| UX-01 / UX-07 | `packages/kybernos-mobile/client.js` | with `configured === false`, Remote control said "nothing can be linked" while linked phones were listed. When phones exist it now says "Linked · server paused" and keeps the list; the no-phone wording is untouched so `test-remote-ui.mjs` still pins it |
| UX-10 | `packages/kybernos-workers/client.js` | the row said "Sign in required", but `authRequired` is `!hasKey` in `quota-collectors.mjs`: a missing API key, not a session. Now "Key missing", and the limits panel falls back to the same word |

Gate: `node scripts/run-all-tests.mjs` → **739/740, 1 red**, the red being
`scripts/test-skills-ratchet.mjs` on `~/.dsh/skills` — pre-existing, documented in `dev`'s own
merge message before any of this work started. Nothing else is red.

## What was dropped instead of fixed (do not re-open)

- **DSH-05** (`GET /plugins/events → 404`): already a documented no-op in `dev`
  (`packages/kybernos-relance/client.js` header cites DSH-05). The 404 comes from the app the
  owner runs, version **0.1.2** (commit `119b4eb4`, 30/11), not from `dev`.
- **UX-14** ("the default engine is switched off"): **retracted**. The DOM says
  `aria-checked="true"` on the four engines and the default is right. The misreading came from a
  screenshot: in the dark theme an ON switch is a *light* pill with a dark knob.

That misreading happened three times in this review (the update card taken for a downgrade, a
"white on white" CSS theory, then this). The rule that came out of it: **a control's state is
read in the DOM** (`aria-checked`, `getComputedStyle`), never off an image.

## What is left

No code written yet, in order of value:

1. **Usage — the credit line** (UX-08). `credit_balance_usd` is a prepaid USD balance, not a
   rolling quota, so $0.00 next to 55 % of the 7-day window is coherent; the page just never
   says which is which. Recommendation: label it "Prepaid credit" and hide the row when it is
   zero, unless `payment_blocked`. The label is **not** in `kybernos-usage/client.js` (the value
   is, l. 441) — find whoever renders "Credit left" first.
2. **Kaby Connect — the four blocked rows** (UX-05). Proposed wording: Telegram keeps "Switch
   server" and names *who* can switch it on; WhatsApp gets no action, just the reason; WeChat and
   iMessage stay "not available, nothing to do"; "Home (cloud)" gets the same state as "This
   computer · Ready". Pure copy, no mockup.
3. **Two mockups are required** (see `plan-action.html`): UX-12 Theme inside the settings frame,
   and AME-16 Kaby MCP folded into Kaby Connect. Do not code those before the owner picks a
   variant.

## How to see it in the app the owner uses

The owner's app runs from `~/.kybernos-stable/current` (0.1.2). A merge into `dev` changes
nothing there.

- To test in the real app: `node scripts/stable.mjs promote --apply` — this ships **all of
  0.1.3** (what the "Update available" card already offers) and **restarts the app**; sessions
  wake up on their own. Only on the owner's go.
- To test these three fixes alone, without touching the app: the development install,
  `scripts/dev-instance.sh` (another port).

## The three questions still open for the owner

1. "Credit left": prepaid balance or rolling quota? (Code says prepaid; the page should say so.)
2. Worker blocked on a key: which variable does the owner expect to see named? (`authMessage`
   already carries one per worker.)
3. Kaby Connect, a blocked row: offer "sign in", "ask for activation", or nothing until the
   server offers it?
