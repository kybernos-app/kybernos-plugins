# Pico V3 — local marketplace pilot

Extract the complete archive. Use Node.js 24 LTS or 26 on this computer; no npm installation. Run `node v3/server.mjs` from the directory containing Pico.html, then visit http://127.0.0.1:4387/ in Chrome. Stop with Ctrl+C. To use a different local port set PICO_PORT. Opening Pico.html directly launches the original offline guest game, not the account service.

## Try it

Play without a login or open Marché. The Pièces tab uses only earned game coins. Compte creates a local player with a nickname, test email and dedicated test password (10–128 characters). No emails are sent. Guest progress remains separate. Two browser profiles using the same server can resume completed levels by signing in or reloading. Finish a level and let the save finish before switching profiles. No mid-air resume or live multiplayer.

Each account receives 100 KyCoins once. Choose Moki for 60 and Brise for 40, then hold Jump as you descend. Mon sac lets you switch owned avatars and one active power for free. Pas de lune extends the grace period after leaving a ledge; Bulle absorbs one incident per level attempt. A full playthrough never requires buying anything. The local demo uses a confirmation dialog, never a bank card. History lists the last 50 KyCoin entries. No cash value, transfers, resale, creator uploads or payouts.

## Stripe sandbox (optional, developer setup)

The default, with both variables absent, is a local simulator. Never put keys in source, the browser, logs, the archive or chat. For an actual sandbox exercise use a private local environment with STRIPE_SECRET_KEY set to a Stripe test secret and STRIPE_WEBHOOK_SECRET set to the signing secret from the matching test-mode Stripe CLI listener. Forward only checkout.session.completed to http://127.0.0.1:4387/stripe/webhook with the CLI. Restart the server after configuring both. Live API keys and incomplete configurations disable top-ups. The test database and session cookie are separate from the simulator. No real card or funds. Use Stripe's test instruments only. A successful redirect does not credit the wallet: refresh history after signed delivery. If uncertain, inspect the test dashboard and local history before retrying. Do not expose this service publicly.

## Limits and checks

SQLite data is local to ~/.pico-v3 (override PICO_DATA), never part of the archive. Keep the directory private. Local HTTP and cookies are suitable only for this single-user, trusted loopback pilot. The server validates ownership, price and order settlement; free game achievements are client-reported, bounded and deduplicated, not cheat-proof. No external identity verification, password recovery, account deletion UI, automated refund handling or production protections for minors. Real sales require a separate security, privacy, tax, platform and payment-eligibility review, production authentication and purchase controls.

Run `node --test v3/*.test.mjs` for offline HTTP and simulated Stripe checks. Optional `python3 v3/browser.py /tmp/pico-screens` uses Playwright and installed Chrome against a temporary isolated simulator. Do not use any real credentials for testing.
