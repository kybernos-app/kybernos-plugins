---
name: brick-model
description: Builds a brick model (toy bricks, isometric) as one standalone page that lays the bricks one by one and can be turned, replayed and slowed down - either one of nine ready-made models (castle, chalet, lighthouse, rocket, robot, clock square, mosaic, camper van, hummingbird) or a model the agent draws itself, batch by batch, with simple shapes. Reads the model back (bricks, batches, size) so it can be described and continued.
whenToUse: The person asks for a brick model, a model in toy bricks, a brick-by-brick animation, or « Bricks » by name. Not for a real 3D object with dimensions (use model-3d), not for a flat picture or a video.
---

# Brick model

Speak the person's language in the chat. Everything below is in English because you read it.
One command does the work; it prints one JSON object, and exits 1 with `{ "ok": false, "error": … }` when something is wrong.

```bash
KIT="${DSH_HOME:-$HOME/.dsh}/skills/brick-model"      # this folder
node "$KIT/scripts/bricks.mjs" doctor                  # checks the engine, lists the ready-made models and the ops
```

The work goes in the person's project, in `bricks/<slug>/` (a short lowercase name). The result is `bricks/<slug>/bricks.html`: one file, no network, opens in any browser and shows in Creations. `bricks/<slug>/spec.json` keeps what built it.

## 1. Write the spec

A JSON file (put it in the same folder, e.g. `bricks/<slug>/request.json`):

```json
{ "titre": "Harbor at dusk", "ops": [ … ], "duree_ms": 12000, "lang": "fr" }
```

- `ops` is YOUR drawing, laid in the order of the array; each op is a batch. It wins over `prompt`.
- `prompt` alone only picks the nearest of the nine ready-made models. It never draws what it says: when the request is not one of the nine, draw it with `ops`.
- `duree_ms`: how long the laying lasts (1 500 to 120 000, default 12 000). `lang`: `fr` or `en` for the page's buttons.

The ops (units: one stud across, `z` and `h` in plates; a brick is 3 plates high):

| Op | Fields | Lays |
|---|---|---|
| `rect` (`wall`, `bloc`) | `x, y, z, w, d, h, color, group` | a block filled with bricks |
| `plate` (`dalle`) | `x, y, z, w, d, h=1, color` | a flat plate (a ground, a floor) |
| `disc` (`cylindre`) | `cx, cy, r, z, h, color` | a round block |
| `ring` (`anneau`) | `cx, cy, r, t, z, h, color` | a round wall `t` studs thick |
| `cone` | `cx, cy, z, r, niveaux, color` | a stepped cone (a roof, a tree top) |
| `pyramid` (`pyramide`) | `x, y, z, w, d, niveaux, color` | a stepped pyramid |
| `tree` (`arbre`) | `x, y, z, h` | a small tree |
| `brick` (`brique`, `point`) | `x, y, z, w, d, h, color` | one brick |
| `archetype` | `cle` | one of the nine ready-made models, as a batch |

`color` is a hex colour (`#C4291C`); `group` names the batch (it is what the reading lists). Build from the ground up: a plate at `z: 0`, then what stands on it at `z: 1` (a plate is 1 high) or `z: 3` (on a brick).

## 2. Build it

```bash
node "$KIT/scripts/bricks.mjs" build --spec bricks/<slug>/request.json --out bricks/<slug>
```

To continue the same model (add a tree, a second tower), write only the new ops and run `add` instead of `build`: they are laid after the others. `add` needs ops.

## 3. Read it back, then answer

The JSON says what was built: `titre`, `source` (`ops` or `archetype` and its `cle`), `briques`, `lots`, `groupes`, `taille` and `alertes`. Read `alertes` before you answer:

- a ready-made model was picked from a prompt: name it (« Harbor Lighthouse »), and offer to draw the request itself with ops;
- an op was unknown, or the ops laid no brick: fix the spec and build again;
- `node "$KIT/scripts/bricks.mjs" info bricks/<slug>` reads an existing model back without writing anything.

Then give the person the page (`bricks/<slug>/bricks.html`), say in one line what it shows and how many bricks, and stop. Never say a model looks like something you did not build.
