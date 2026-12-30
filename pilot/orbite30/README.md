# Kybernos Arcade V1 — local pilot

Unzip, open a terminal in this folder and run `node arcade.mjs` (Node.js 24 or 26; no npm install). Open http://127.0.0.1:4390/ in Chrome. Keep the terminal running. Stop with Ctrl+C. Opening the HTML files directly does not start the arcade.

Play as a guest or use **Compte** to sign in with your local Pico V3 demo account. For a new test account, use a fictitious email and a unique password. Each new player gets 100 simulated KyCoins once. **Marché** equips your profile avatar across the arcade. In Pico it also changes the playable character. Powers and earned game coins are specific to Pico. Arcade disables external checkout: top-ups are simulated only.

**Classements** shows the local top ten per game. Pico counts letters delivered. Phare de nuit favors fewer moves; other games favor higher scores. Different layouts and difficulties are pooled. In the four non-Pico games, use **Défier** or enter a challenge code to replay a layout. This is asynchronous play, not a network match. Scores are client-reported, not suitable for prizes.

The default database is `~/.pico-v3/demo.sqlite`, shared with Pico V3 on this machine; sign-in sessions are separate. Do not share that database or expose the server online. Set `PICO_DATA` to a separate directory for an independent demo, or `PICO_PORT` to change the local port. No player data is included in this archive.

Optional checks: `node --test test_arcade.mjs v3/*.test.mjs`. The separate browser harness requires Python Playwright and Chrome; `python3 test_arcade.py ./screens` uses disposable accounts and a temporary server.
