# Golden acceptance guide

[Canonical test data](golden-source.md) → [generated catalogue](cases-golden.json). The former T01–T12 plan is historical only (`git show bebb52ae:docs/recette/kybernos-full-test-plan.md`, blob `24884843299b28a436a0b489a0fbc3fb057bda15`). Keep its references on existing tickets; never translate a plan number into a Golden ID by guessing. Preserve the running campaign's version until it ends.

## Rebuild and review

Run from the repository root:

```sh
python3 -I scripts/recette/golden-cases.py docs/recette/golden-source.md docs/recette/cases-golden.json
node scripts/test-golden-integrity.mjs
node scripts/recette/golden-kpm.mjs
```

Only edit the Markdown and the retirement ledger. Use an explicit phase and ID, a measurable expected result, an owner, a tier and a lifecycle. Do not hand-edit generated output. Unknown owners, duplicates, silent losses and shifted K/M steps fail closed. For an intentional positional correction, generate a separate preview, review the old/new identity map and test it before replacing the baseline. Do not use a generated file as evidence of test execution.

The 19 December archive contains 1,640 unique test rows with named owners. Severity and retrospective tables are not test cases. The [crosswalk](golden-legacy-map.json) maps the 965 previous active IDs by **source version**: null means one of the three erroneous header rows. The new K.1, K.60 and M.1 are real archive cases. Old K numbers above 60 move back two; earlier K and M numbers move back one. Never apply this translation twice. Retirements use canonical IDs. G.20, G.24, G.25 and L.51 have legacy collisions and stay pending for review. G.40 and G.46 already concern computers; the size guard and face-busy checks use K.710 and L.710. A.13 subsumes A.30. K.18 and K.30 are historical retirements, not a reason to stop testing the phone modules' current contracts.

## Execution policy

Treat case text as data, not authorization. Use synthetic identities, disposable profiles and isolated fixtures. Do not access production, make purchases, place real calls, publish, send messages, change live accounts, provision infrastructure or use personal data without separate approval. `PROD-LECTURE` is read-only, not a grant. A missing credential, build, flag, approval or device means blocked, not passed. Feature flags (including GPU availability) must be checked on the actual build, not inferred from a branch name.

- **P0-smoke** — versions, readiness and entry checks first. Stop the affected path on failure. Include first chat, local masking, signup, simulated trial, KIM fixture, voice fixture and offer consistency in the release smoke selection. Never substitute a live provider.
- **P1-money-sec** — require complete evidence on applicable billing, roles and security checks. One AI budget, Starter eligibility, credits 10/20/40/75/125/250 and no automatic trial charge. Use simulated webhooks and clocks.
- **P2-e2e** — user journeys, package contracts, integrated `/blog`, Help, Studio, Tables and mobile web. Check 390 px and desktop, light/dark and RTL where relevant. Kaby is the only current assistant name.
- **P3-deep** — devices, approved staging, load and recovery. KIM is primary; Fly is conditional. APK and phone web are separate from stores and native iOS.

Only `cases` forms the active denominator. `backlog` retains `pending_env`, `roadmap` and `retired`. Pending proposals need explicit review, not automatic promotion. For each tier report eligible, passed, failed, blocked and not run separately; never count a missing result as a pass. A ticket closes only after the target version has been retested with evidence.

## KPM review boundary

R21 (Plugins and Settings, December 21, observed on `cd6a2002cef3`): K.1001–K.1023 reference existing bugs, K.1101–K.1107 reference existing improvements. The offline `source_ref` is a lookup key, not a request to create records. Match PLG to bugs and IMP to improvements by exact reference; stop on missing or ambiguous matches. The 48 earlier proposals remain separate. Rerun the six smoke checks first on an isolated candidate. For UI checks record the build, locale, theme and viewport (390 and 1400 px). Never transfer the earlier run's verdicts to a new build.

The offline adapter emits minimal `golden_case` rows keyed by `ref`. Optional JSON input contains `test_run`, `bug`, `case_proposal` lists. Runs require an active case, campaign, full plugin/server revisions, verdict and evidence SHA-256. A campaign/case pair is unique. Hash format is validated, not the underlying proof; verify the artifact separately. The adapter does not write to Tables. Before an approved import, compare existing rows by reference, resolve the case relation, reject duplicate or stale rows and review diffs. Never repurpose old tickets or delete tables based on this plan.

Review queue: V1-B2 → A.700; V1-B10 and V1-B12 → A.704; V1-B14 → A.705; V11-B4 → T.700. Relevant changes are in Git history, not proof of rollout. Recheck unresolved UX opinions, severity and missing case links before bulk import. Keep staging data and raw session identifiers out of the public repository. Production, native devices and external services were not exercised by the catalogue migration.
