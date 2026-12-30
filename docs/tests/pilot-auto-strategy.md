# Automation module

e2e: `source scripts/sandbox/env.sh && python3 scripts/check-three-frame.py /tmp/frame-proof`. Navigate the real tasks entry to the list and back, never start or modify an automation. Preserve standalone fallback and team/ownership navigation.

vision: Check desktop and phone, light and dark, drawer and focus; no duplicated heading, actions, horizontal module tabs or clipped controls.

capture: The e2e command stores local before/after evidence and shared header propagation for the three routes outside git.

maquette: Dec 28 Automations interactive review. Use the same sidebar ordering and heading structure as native screens, keep Rules and Calendar reachable and preserve existing actions, filters, human approvals and help. Dashboard prioritizes pending work and results.

unit: `node scripts/test-three-frame.mjs && node scripts/test-client-parts.mjs`. Run the automation module tests; keep the standalone branch intact.

DoD: Old horizontal module navigation fails, shared sidebar with a working Kaby entry and a reversible shared header change pass; all existing sections remain reachable.

Prerequisite: `bash scripts/sandbox/start.sh`; reference `artifacts/revue-opus-28/Automations.html` in primary checkout. E2E exit 1 when `[data-kb=module-side]` missing; exit 0 requires one `header h1`, no horizontal `[data-kb=automations-module][role=tablist]`, Home followed by the named `.kb-ask` button in the side, clickable without sending. Use the same icon-order reversal as pilot-native, and test the original tabs only in standalone mode.
