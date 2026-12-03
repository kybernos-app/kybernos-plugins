# Chantier — <slug>

> Template. Copy to `docs/handoff/chantier/<slug>/chantier.md` and fill it in BEFORE the first line of code.
> A chantier with no executable definition of done does not enter the loop.

## Finding

- **Source**: `artifacts/bugs-<date>/index.html` → `<ID>` (DSH-xx / AME-xx / DEM-xx)
- **Verbatim request**: "…" (the owner's sentence, never reworded, with its date)
- **Surface**: package or file (`packages/…`, `scripts/…`)
- **Measurement**: what proves the defect exists today (command, file:line, capture)

## Definition of done — written first

**The command or the gesture that proves it is finished.** One line, executable, with the expected output.

```
<command>            # expected: <exact output>
```

or, when "done" is not a command:

> gesture: … → the interface must answer: …

## Scope

- **In**: one to three sentences.
- **Out, and why**: what this chantier does not touch (an improvement with no out-of-scope always spills).

## Batches

| batch | branch | files | mode |
|---|---|---|---|
| 1 | `feat/<slug>-1` | | |

- Hot files to claim before writing: `<path>` (`garde.mjs --claim`).
- No two batches share a hot file.

## Gates

- [ ] `node scripts/garde-depot.mjs`
- [ ] `node scripts/test-lifecycle-engine.mjs`
- [ ] `node scripts/run-all-tests.mjs` → **0 red**
- [ ] captures opened one by one (`read_image`), light **and** dark theme
- [ ] diff read by the owner — **explicit go before commit**

## Proof, executed

Fill in after, never before. Paste the output, not a summary.

```
$ <command>
<real output>
```

## Feedback

- The chantier's `feedback.md`: every line from the owner, verbatim, with its outcome (`fixed` / `to decide` / `refused`).
- If it is a bug: one line added to `docs/handoff/lifecycle/recette-intake.md`.

## Status

`framed` · `running` · `proven` · `delivered` · `refused` — with the date of the last change.
