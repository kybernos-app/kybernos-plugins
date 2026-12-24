# ERP mock-up review loop

Baseline 7d4dd9e1. Local sandbox only. No account data, external requests, production changes, persistent browser storage or automatic publication. Preserve opaque frames and comments. Cap: two fresh rounds per slice. Stop on passing acceptance checks or record a blocker. Do not duplicate ERP logic in every page.

## Slice 1 — shop / POS

First pass: trace the real checkout paths. Test one remaining unit of one shared SKU, rejected second checkout, cancellation exactly once. Allow independent frames to share only simulated availability through the current launcher session. Do not confuse a basket with a completed purchase. Keep the existing screens, no dependency. Second pass: independent review and negative tests against the first pass, then browser verification by lead. If the required cancellation is not present, define its boundary explicitly.

Round 1 (Astra + lead): the shop never deducted stock and the POS decremented only its own copy. Both now use a launcher-local ledger and one MessagePort per frame, with reversal only while the successful checkout receipt is visible. Refund requests and canceling a payment dialog are not reversals. FC-TWL-02 starts at 3. Check stale baskets and tickets, repeated void and independent launcher instances. Changes are in the working tree; no deployment.

Round 2 (independent Astra + Opus design check + lead): 5 stock tests, 15 launcher tests, 4 comment tests and trigger smoke passed. Local Chrome harness used sandboxed demoPage documents and the actual launcher onLoad handler with a React stub. At 390/480/1100 px, sell 3 towels at POS, reject a previously staged web order, retain the name and basket, void the POS receipt, retry and void the web order. Fixed the narrow quantity layout. The POS keyboard path passed; pointer-only checkout remained inconsistent in the harness. A missing reply warns and blocks revalidation; no recovery after reload. Stop at round cap. Still to verify in the integrated launcher: pointer-only checkout, remount and navigation. No real inventory is affected.

Next slices: projects / discussions / requests; appointments / people / recruiting; website / blog / forms / knowledge; chat / phone; purchases / expenses / contracts / signatures; resources. Each slice must record one primary gesture, data source, failure mode and what stays out of the default screen.
