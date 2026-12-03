# Chantier — mobile cold start

## Finding

- **Source**: owner, 2026-12-01 — "in the mobile app, the initial load takes a lot of time, it is blocking".
- **Verbatim request**: « on peut améliorer le chargement initial car ça prend beaucoup de temps. on peut le faire si le user utilise son tel comme device au lieu de compter cloud, mais on devrait optimiser le temps car c'est bloquant »
- **Surface**: `kybernos-mobile/app/App.tsx` (boot chain), `packages/kybernos-mobile/` (page served to the phone), `kybernos-mobile/app/src/*` (host, supervisor).
- **Measurement today**: none. No timing marks in the boot path, so "slow" has no number yet. This chantier's first batch exists to produce that number.

## The chain, read in the code (2026-12-01)

Five waits are **serial**, each one gating the next:

| # | Wait | Where | Blocks the first paint? |
|---|---|---|---|
| 1 | native splash held | `App.tsx:66-67` (`preventAutoHideAsync`) | yes, by design |
| 2 | stored look read (`themeRead`) | `App.tsx:144`, render returns an empty `View` until it resolves (cap 2.5 s) | **yes — nothing is drawn** |
| 3 | consent state | `App.tsx:527+` | only when consent is needed |
| 4 | engine start (`supervisor.begin()`) | effect started **after** the first render, therefore after wait 2 | yes (`state.phase !== 'ready'`) |
| 5 | account hand-over (`waitForEngineAccount` → `adopting`) | `App.tsx:425+`, `holdPhonePage` | **yes — the page is deliberately not opened** |
| 6 | the engine's web page loads, then boots itself | WebView | yes |

The two that cost the most, and that nobody needs before the first useful pixel: **wait 2** (a storage read
gating every pixel) and **wait 5** (a second network round-trip after the engine is already ready).

## Definition of done — written first

Ten cold launches on one mid-range device, instrumented, and the marks in the log:

```
launch ×10 → p50(splash → chat visible) ≤ 2.5 s   AND   p95 ≤ 4.0 s
marks: t0 · themeRead · engineReady · accountHeld · pageLoad · pageReady
```

Before this chantier, the same ten launches are recorded with the marks only (batch 1), so the "after" has
a real "before".

## Scope

- **In**: the boot chain of the phone app, its storage reads, the order of the engine start, the account
  hand-over, and the first screen shown while waiting.
- **Out**: the cloud computer's own start time (another repo, `kybernos-server`), the chat's rendering
  performance once open, and the choice of models.

## Batches

| batch | branch | files | mode |
|---|---|---|---|
| 1 | `feat/mobile-boot-marks` | `app/App.tsx`, `app/src/host/*` (marks only, no behaviour change) | measure |
| 2 | `feat/mobile-boot-local-first` | `app/App.tsx` (theme gate, engine start at module load) | implement |
| 3 | `feat/mobile-boot-no-second-wait` | `App.tsx` (`holdPhonePage` / mailbox), `payload/engine-account.mjs` | implement |

- Hot files: `app/App.tsx` — claim it (`garde.mjs --claim`) before batch 2; no two batches on it at once.

## The five moves, by expected gain

1. **Never gate the first pixel on storage.** Draw the shell with the last known look (kept in the render
   snapshot) and correct it when the stored one answers. Today a slow storage = up to 2.5 s of splash with
   an empty `View` behind it.
2. **Start the engine at module load**, next to `preventAutoHideAsync()`, not in an effect that runs after
   the theme gate: it is the longest wait, and it depends on nothing.
3. **Hand the account before the engine starts.** The mailbox already carries the server; carrying the
   account too removes wait 5 instead of racing it.
4. **Local-first route.** The route (phone as device, or cloud) is read from stored state and never probed
   at boot; the cloud becomes an upgrade that arrives after the first screen, never a gate.
5. **A skeleton, not a splash.** Between "engine starting" and "engine ready", show the chat shell with its
   skeleton rows (the app already has `skeleton-screens.md` conventions) — the person sees progress, and the
   perceived wait drops even where the real one does not.

Move 4 is the owner's own idea, generalised: **the phone is the device**; the cloud is a capability, not a
condition to start.

## Gates

- [ ] `node scripts/garde-depot.mjs`
- [ ] `node scripts/run-all-tests.mjs` → 0 red
- [ ] ten launches recorded, marks in the log, before **and** after
- [ ] the owner reads the diff before any commit

## Proof, executed

```
$ <ten launches, marks extracted>
<p50 / p95 before → after>
```

## Feedback

- `docs/handoff/chantier/mobile-cold-start/feedback.md`

## Status

`framed` · 2026-12-01
