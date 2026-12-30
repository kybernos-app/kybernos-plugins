---
name: creator-game
description: Creates or modifies a standalone browser game, starting from the Orbite 30 Canvas 2D pilot. Scaffolds a new copy from the bundled template, optionally renames its display title safely, verifies offline readiness and byte limits, and writes a SHA256 manifest for sharing. Use when the person asks to create, copy, rename, check or package a small offline browser game.
---

# Creator game

Build and verify standalone browser games with plain Node.js (built-in modules only)
and no browser, network, install or profile change. The deterministic script is the
product; this manual is its operating guide.

## Defaults and the Orbite 30 pilot

When the person asks for a game without further detail, start with the pilot and its
defaults: solo, touch and keyboard, one action, no account, 30 seconds, Canvas 2D.
A 3D world is an explicit option, never a prerequisite.

The pilot is **Orbite 30**: for 30 seconds a point orbits a core. Tap or press to
change orbit and cross light gates. Each crossing raises the score; three chained
precise crossings change speed. Gates also carry patterns, not only colours. The
same seed and the same version produce the same challenge. The player can replay
immediately or export a PNG score card carrying a challenge code. There is no
public leaderboard based on a local score.

The game is one self-contained HTML file, `templates/Orbite-30.html`, bundled next
to this skill. It already contains the Canvas rendering, controls, rules, seed,
version and PNG score card. Do not reimplement them or add remote resources.

## Authoring a different game

If the request is not a cosmetic Orbite variant, do not rename the demo and call it a new game. State the goal, the action and what ends a round. Ask only for missing constraints (at most two initial questions). Build a new standalone HTML in a fresh path with original visuals, a short tutorial, a single restart action and an accessible touch/keyboard path. Separate simulation ticks from rendering. Keep effects independent of collisions, use deterministic seeded data for challenges, and pause on focus loss. Never attach O30 codes to changed rules. This version of the share CLI only supports Orbite 30.

Run `verify` as a static preflight, not a proof of playability. Open the file offline in a browser, check errors and outbound requests, play a complete round, replay and inspect the first screen and end state at narrow and desktop sizes. If unavailable, state what remains untested. Stop after two unsuccessful local repair attempts. Do not publish or install anything.

## CLI

Run from the skill folder (or prefix with its path):

```sh
# 1. Scaffold a new game from the bundled template (refuses to overwrite).
#    Manifest defaults to <new path without .html>.manifest.json.
node scripts/game.mjs scaffold <new.html> \
  [--title "<new display title>"] \
  [--template <template.html>] \
  [--manifest <manifest.json>] [--json]

# 2. Verify any game file; with --manifest also match id, revision, title and SHA256.
node scripts/game.mjs verify <file.html> [--manifest <manifest.json>] [--json]

# 3. Self-test (temporary folder; also checks the bundled template when present).
node scripts/game.mjs --check

# Help
node scripts/game.mjs --help
```

Exit codes: `0` success, `1` verification failure, `2` usage error.

Examples:

```sh
# unchanged copy, manifest next to it
node scripts/game.mjs scaffold ./my-orbite.html
node scripts/game.mjs verify ./my-orbite.html --manifest ./my-orbite.manifest.json

# cosmetic rename only
node scripts/game.mjs scaffold ./nuit.html --title "Orbite Nuit"
node scripts/game.mjs verify ./nuit.html --manifest ./nuit.manifest.json --json
```

### What `scaffold` guarantees

- The output path must not exist (no overwrite); parent folders are created.
- Without `--title`, the template is copied byte for byte. `--template` is only for a byte-identical copy of the bundled pilot, never a different game.
- With `--title`, only the text inside the HTML `<title>` element is replaced
  when it contains the literal `Orbite 30`; scripts, styles and visible markup are
  never touched. The game reads `document.title` for its in-game name. The title is trimmed, limited to 60 characters and
  restricted to letters, digits, spaces and `' ’ - – — : ! ? , ( ) . · « » + &`;
  `&` is HTML-escaped. Unsafe or overlong titles are refused; a rename that
  replaces nothing is refused rather than silently ignored.
- **Fixed challenge identity never changes**: game ID `O30`, revision `1`, rules
  version `1`, rules fingerprint `A4C9D231`. Script contents and the identity are
  never rewritten by a rename. Treat this as a cosmetic display rename only.
- The scaffolded bytes must pass verification before anything is written.

### Verification and byte limits

`verify` checks, without any browser or network:

- non-empty valid UTF-8 with a non-empty `<title>`;
- **offline readiness**: a non-empty inline `<script>`, no external script/link/
  iframe/object/embed, no `@import` or external CSS `url()`, no network API calls
  (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`,
  `importScripts`), no absolute `http(s)/ws(s)/ftp` URL or protocol-relative URL
  outside XML namespace declarations, no meta refresh;
- **byte limits**: below **1 MiB** (1,048,576 bytes) is the pilot target (warning
  only when exceeded); above **2 MiB** (2,097,152 bytes) is a hard refusal — do not
  promise a static link, keep a local download instead. The static channel also
  accepts at most 4 MiB and 50 files per batch, recorded in the manifest.

### Manifest

`scaffold` writes a portable JSON manifest (schema `kybernos.creator-manifest.v1`,
no absolute paths):

```json
{
  "schema": "kybernos.creator-manifest.v1",
  "generator": { "skill": "creator-game", "version": "1.0.0" },
  "createdAt": "2026-12-30T04:00:00.000Z",
  "game": {
    "id": "O30", "revision": 1, "rulesVersion": 1,
    "rulesFingerprint": "A4C9D231",
    "title": "Orbite 30", "originalTitle": "Orbite 30"
  },
  "file": { "name": "my-orbite.html", "mime": "text/html", "bytes": 0, "sha256": "<64 lowercase hex>" },
  "limits": { "pilotTargetBytes": 1048576, "staticFileLimitBytes": 2097152, "staticTotalLimitBytes": 4194304, "staticFileCountLimit": 50, "pilotTargetMet": true, "staticChannelCompatible": true },
  "offline": { "ready": true, "issues": [], "warnings": [] }
}
```

`file.sha256` is the SHA256 of the exact HTML bytes written. The manifest is what
`creator-share` checks before preparing captions or accepting a challenge code.

## Building the three standalone games (`scripts/build.mjs`)

`scripts/build.mjs` assembles offline HTML games from one shared frame,
`templates/frame.html`, and three Canvas engines in `engines/`. It uses only Node
built-in modules and never launches a browser, contacts the network or commits.
The built files are self-contained and distinct from the Orbite 30 pilot (their
challenge tags differ from `O30`).

```sh
# Build all three games into a directory (created if missing; existing targets are never overwritten).
node scripts/build.mjs all <new-dir> [--seed <uint32>] [--level <1-3>]

# Build a single game (puzzle, fusion or arcade). --title is only for a single game.
node scripts/build.mjs <puzzle|fusion|arcade> <new-dir> \
  [--title "<display title>"] [--seed <uint32>] [--level <1-3>]

# Help
node scripts/build.mjs --help
```

`all` writes, in this order:

| Type | Output | Default `--title` | Play | Accent / base |
| --- | --- | --- | --- | --- |
| `puzzle` | `puzzle.html` | Phare de nuit | Tap tiles to rotate them so the lighthouse lights up | gold `#ffd166` / dark navy `#0b1730` |
| `fusion` | `fusion.html` | Jardin lunaire | Plant in an empty cell next to 3 identical blooms; they bloom in a cascade | mint `#8ff0c0` / dark green `#0b2a21` |
| `arcade` | `arcade.html` | Canyon solaire | Steer the aircraft with tap/drag or the arrow keys, avoid barriers and cross the central medallions | peach `#ffb38a` / dark plum `#24122e` |

Options and substitutions:

- `--title` (single game only; rejected with `all`) is sanitized with the same
  rule as `scaffold`: trimmed, whitespace collapsed, at most 60 characters, only
  letters, digits, spaces and `' ’ - – — : ! ? , ( ) . · « » + &`. Empty,
  overlong or unsafe titles are refused. It is HTML-escaped where the frame uses
  `%%TITLE%%` (`<title>` and `<h1>`); guide and hint stay per game.
- `--seed` is an unsigned 32-bit integer, `0..4294967295`. Without it, the seed
  is the current UTC calendar date as `YYYYMMDD` (for example `20261230`), so it
  changes daily at 00:00 UTC and every game in one `all` build shares it.
- `--level` is `1` (Découverte), `2` (Classique, the default) or `3` (Expert).
- Placeholders substituted in `templates/frame.html`: `%%TITLE%%`, `%%COLOR%%`
  (accent), `%%BASE%%` (base), `%%ENGINE%%` (the engine source verbatim) and
  `%%CONFIG%%` (JSON object `{ type, base, color, tag, seed, level, guide, hint }`).
  Unknown or missing placeholders and engines containing `</script` abort the
  build before any write.
- `config.tag` is `<TYPE>-1-<fingerprint>`: `PUZZLE`, `FUSION` or `ARCADE`, then
  `-1-`, then the first 8 uppercase hex digits of the SHA-256 of the exact engine
  source (`engines/<type>.js`). The frame displays challenge codes as
  `TAG-LEVEL-SEEDHEX`, so any engine edit changes the tag and invalidates old codes.

Examples:

```sh
node scripts/build.mjs all ./dist
node scripts/build.mjs puzzle ./dist --title "Phare d’hiver" --seed 42 --level 3
node scripts/build.mjs arcade ./dist --level 1
```

Exit codes: `0` success, `1` build failure (missing engine or template, refused
overwrite, invalid template/engine), `2` usage error (bad type, option, seed,
level or title). No overwrite: existing target files make the build fail before
anything is written; all inputs are rendered in memory first, and files written
by a failing build are removed. The success output lists each file, title,
byte size, SHA256, tag, palette, seed and level.

Self-test without a browser: build into a fresh temporary directory, then check
the generated HTML (placeholders gone, config readable in the inline script,
tags matching the engines, titles escaped).

## Usage counter

Each successful `scaffold`, `verify` or `build` call increments a local counter at
`${DSH_HOME:-~/.dsh}/kybernos/skill-usage/creator-game.json` (override the folder
with `KYBERNOS_SKILL_USAGE_DIR`, disable with `KYBERNOS_SKILL_USAGE=0`). It stores
only `skill`, `calls`, per-command counts `byCommand`, `firstUsedAt` and
`lastUsedAt` — never paths, titles, arguments, code or content. `--check` uses a
temporary counter. `build` reuses `recordUsage` exported by `scripts/game.mjs`,
which counts it under `other`. Counter failures never break a command.

## Rules

- No account, ranking, telemetry, remote asset or network call in the game.
- Media only with established rights; prefer procedural shapes. Never add a
  third-party font, sprite or sound without rights and local bundling.
- Report the measured bytes, SHA256 and limits; never claim a link or a live game
  check you did not perform.
- For sharing the finished file, use the `creator-share` skill; do not publish or
  upload anything from this skill.
