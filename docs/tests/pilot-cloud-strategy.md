# Cloud dashboard

e2e: `source scripts/sandbox/env.sh && python3 scripts/check-three-frame.py /tmp/frame-proof` in the isolated worktree. Navigate Home, Computers, local performance and back. Never provision, run a job or change settings.

vision: Check desktop and phone in both themes, keyboard focus, disconnected and populated states, titles, summary, running work and latest results.

capture: Use the e2e command before and after. Inspect the Cloud home, list and detail images outside git.

maquette: Dec 28 Cloud & Computers interactive review. Decisions first, useful suggestions, live indicators, ongoing work and outcomes, no fake totals. Keep GPU and permissions. Replace default machine detail with an explicit selection. Use shared header and declarative slots, not post-render button surgery.

unit: `node scripts/test-three-frame.mjs`; run related computer tests, checking pagination, no permissions escalation, and empty/unavailable states.

DoD: The check must reject the old opt-out and local performance on Home, then pass with access to local performance from Computers and no regression of guarded actions.

Prerequisite: `bash scripts/sandbox/start.sh`; reference `artifacts/revue-opus-28/Cloud-Computers.html` in primary checkout. Signed out: e2e exit 1 for `.cc-grid` on Home or absent `#side [data-a=kabyopen]` after Home. Exit 0 requires no such grid on Home, then `[data-a="nav:computers"]` and `[data-a="ccSelect:"]` reveal local detail and Home returns to the dashboard. With a sandbox fleet fixture, no creation controls unless canCreate is true and no policy button unless canManagePolicy is true.
