# Project V1 acceptance scenarios

Run from the plugin checkout on macOS with Node, DSH, Chrome and Python Playwright. Use invented records only. The browser checks are separate from the Node suite. Do not use the stable profile, a hosted workspace or a real customer database.

## Signed local development session

Run `python3 scripts/recette/project-dev.py`. Use `--interactive` instead for a manual walkthrough; close the tab to end the temporary session.

| ID | Action | Required result |
|---|---|---|
| P01 | Open the pilot anonymously, then with the signed local owner. Try another signed session and a foreign-origin POST. | Only the first signed pilot session can use the trial. A second session cannot read the state or projects. The foreign POST returns 403. |
| P02 | Open Projects. Change Atelier Horizon from EUR 900 to EUR 19,000, preview, confirm and reload. | The edit form reopens at 19,000. Persistence is within the disposable run, not across launches. |
| P03 | Return to Budget review. Check that observation is off, opt in, then filter, sort and finish on three simulated days. | No suggestion on days one or two. The third completed review triggers a suggestion after nine actions. |
| P04 | Preview the private shortcut. | Horizon (19,000) precedes Atlas (18,000). The healthy project (90,000) is absent. Adoption requires a separate unchecked box. |
| P05 | Accept, open, finish, withdraw and reload. | The same rows appear. One two-action review follows three three-action reviews. The session stays stopped after reload. This is not a time estimate. |

## Independent regression checks

- `python3 scripts/recette/project-review.py`: fresh unedited fixture, so Atlas precedes Horizon (900). Check cancellation, refusal, revocation and lost acknowledgement without resubmission. One shortcut and one manual review average 2.5 actions after adoption, not the 2 in P05.
- `node --test scripts/test-project-review*.mjs`: invalid consent, stale and duplicate actions, expiry, mixed currencies, unchanged shared views and negative outcomes.
- `node --test scripts/test-business-recipe.mjs skills/business-recipe/scripts/test-recipe.mjs scripts/test-stock-count.mjs`: compare Project and stock simulations with confirmed writes on temporary databases. Counting stays off by default.

For visual review add `--output <private-directory>` to the browser commands. Inspect light desktop and dark mobile for clipping and legibility. Keep screenshots outside Git. Record hosted acceptance separately: a local pass does not validate remote identity, deployment or real usage.
