# Kybernos Test Strategy Addendum — 2026-12-10

Companion to [`strategie-recette-2026-12-07.md`](./strategie-recette-2026-12-07.md). Adds the end-to-end lifecycle scenarios, quota/budget edge cases, AI Routing media-selection checks, Journal creation-model visibility, and the 2026-12-10 UI/UX & responsive matrix.

**Reference baseline:**
- `kybernos-plugins` `dev` `7aea8f4a` (sandbox `:3098`)
- `kybernos-server` `dev` `3713f8a4` (`https://kybernos-dev-server.fly.dev`)

---

## 1. Full User Lifecycle (Website → Desktop → Cloud → Team → Close → Cloud Computer Only)

1. **Discovery & download (`kybernos.app`)**: landing page, pricing (Monthly / Annual, Individual / Team), desktop installers (Mac / Win / Linux, version match between `/` and `/download`), responsive at `1440 / 1024 / 375 px`.
2. **First local boot**: open without an account, create first chat, free model, Auto mode.
3. **Sign-up & sign-in**: email + verification code / password / Google, optional referral link, link local app ↔ cloud account.
4. **Top-up Added budget (Stripe test)**: preset amounts (`15 / 50 / 100 €`) **and** custom amount (`Other`), **0% discount**, immediate balance credit, `[TEST]` receipt label.
5. **Plan upgrade (Stripe test)**: Free → Plus / Pro, immediate plan badge and quota window refresh.
6. **Team creation & invite**: create Team, send email invite **and** copy invite link.
7. **Colleague onboarding without paying**: accept invite link, create free account (no credit card), send first chat billed to team budget.
8. **Downgrade & Stripe portal cancellation (`cancel_at`)**: scheduled cancellation reflected immediately (`cancel_at_period_end` / end date), no false `renews …`.
9. **Team deletion & account closure**: delete team cleanly once cancelled, close account, verify sessions and public shares are revoked.
10. **Return as Cloud Computer only**: new account with no local desktop install, boot Cloud Computer, run chat + media creations + connected apps from the browser only.

---

## 2. Quotas, Added Budget, AI Routing Media & Journal Edge Cases

1. **Plan window at 99% (`remaining < image price`) + Added budget > 0**: `create_image` / `create_video` must succeed via Added budget (server `reservations.ts` fix, PR `#346`).
2. **Plan window at 99% (`remaining < image price`) + Added budget = 0**: `create_image` must return `402` and state nothing was charged.
3. **Manual `member` cap reached + Added budget > 0**: refusal respected by design, and the error clearly indicates a member cap rather than generic budget exhaustion.
4. **Free chat model (`$0`) + paid tool (`create_image`)** when the paid window is at 99–100%: chat continues on the free model, while `create_image` draws from Added budget if available.
5. **Displayed model price == billed price**: console Models page includes the 20% margin (PR `#346`).
6. **AI Routing top-3 choice for `create_image` and `create_video`**:
   - Requesting an image or video **without specifying a model** must NOT generate or charge anything; the tool queries `kybernos-auto` (`AI Routing`) and returns the **top 3 recommended models** with prices so the agent asks the user before running.
   - Requesting with an explicit model id generates directly.
7. **Journal (`Story`) visibility of creation models**:
   - After `create_image` or `create_video`, `Journal` must list the creation model (`flux-klein`, `video-standard`, etc.) and its USD cost in `Models usage` and session cost.
   - Story entries are ordered **newest first**.
8. **Stripe test clocks**: renewal, past-due (`payment_past_due`), trial end, and scheduled cancellation (`cancel_at`).

---

## 3. UI, UX, i18n & Responsive Matrix (`1440 / 1024 / 375 px`, Light & Dark, FR & EN)

1. **Usage ring under composer**: visible **only** when using a Kybernos model; hidden when switching to an external worker (Claude Code, Codex, etc.) or a personal API key.
2. **Usage popover & `Settings › Usage`**:
   - `See all →` navigates directly to `Settings › Usage`.
   - `Add budget` opens the top-up view (custom amount supported, 0% discount).
   - `Upgrade plan` opens plan selection.
   - Added budget row is **hidden when `0`**; Free models daily row is **hidden**; reset countdowns (`Resets in …`) are shown.
3. **Chat metrics gauge (top-right header)**: clicking opens the floating portal popover above the header (never clipped), showing real token counts and active model.
4. **Model selector**: 3 columns intact, full worker names (collapsed to icons below `620 px`), search filters both model and provider, `Default` reasoning badge, Auto `How it works` and `Settings` links (`Settings` navigates to `AI Routing`).
5. **Composio Apps**: `Discover` tab selected by default, word-boundary search ranking (e.g., `sage`), clear OAuth errors, no 3-connection limit.
6. **Navigation & pages**:
   - `+ New chat` highlighted.
   - `AI Agent Teams` defaults to Last created sort in a unified grid.
   - Pinned apps have uniform `22×22` icons, tooltips, and an unpin confirmation dialog.
   - `AI Agent Teams` and `Kaby` hidden from the right-hand Start pane.
   - `Audio & Video Calls` shows the 5-step setup guide.
   - Settings root menu places `AI Providers & Models`, `AI Routing`, `Usage`, and `Audio & Video Calls` at root (`Workers` under `Agents`, `Widget` under `System`).
7. **Full FR & EN visual audit**: no stray English strings in FR, no horizontal overflow or clipped popovers at `375 px` and `1024 px` in Light and Dark themes.

---

## 4. Non-Negotiable Execution Rules

- **Never touch production** (`kybernos-production-server`, `app.kybernos.com`).
- **Never write to `~/.dsh`, `~/.kybernos`, or `:3080`**: run write tests in an isolated sandbox (`scripts/sandbox/lane.sh <name>`) with test accounts (`@kaby.app`) only.
- **Stripe test mode only** (`cs_test_` / Test mode), **max `$5` AI spend** per campaign, **zero secrets** in logs or git.
- **Cleanup is part of the test**: delete test accounts, teams, Stripe test subscriptions/clocks, shares, empty sessions, and temporary sandboxes before closing the run.
