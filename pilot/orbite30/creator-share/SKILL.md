---
name: creator-share
description: Prepares a local share kit for a validated creation such as an Orbite 30 game result. Verifies the manifest against the actual HTML file by game ID, revision and SHA256, drafts two editable captions, and validates challenge codes against the exact format O30-1-1-A4C9D231-XXXXXXXX. Use when the person explicitly asks to prepare a challenge, caption drafts or a share check for a finished result.
---

# Creator share

Turn a validated local result into something the person can share themselves, with
plain Node.js (built-in modules only) and no network, upload, publication or
profile change. This skill prepares copy and checks identity; it never sends.

## Trigger and limits (v1)

Trigger only on an explicit request about an already validated creation (for
example a finished Orbite 30 run). Do not invent a "virality score" or engagement
prediction: give a concrete, honest reason to share — beat a score, try the same
seed, or choose a variant.

Version 1 is **local export and caption copy only**:

- no publication, no upload, no promotional link, no automatic signature or
  hashtag;
- exactly two editable caption formulations, written in the person's language
  when you relay them (the script's drafts are plain editable text);
- remix stays off by default; only an explicit author opt-in could share reusable
  parameters and resources separately — this script exports no recipe;
- the score card PNG is produced by the game itself, not by this skill.

## CLI

```sh
# 1. Verify a manifest against the actual game file (identity, SHA256, bytes, readiness, title).
node scripts/share.mjs verify --file <game.html> --manifest <manifest.json> [--json]

# 2. Validate one challenge code (optionally cross-checked with a manifest).
node scripts/share.mjs code <CODE> [--manifest <manifest.json>] [--json]

# 3. Verify the file + manifest, then print two editable local caption drafts.
node scripts/share.mjs captions --file <game.html> --manifest <manifest.json> \
  --score <N> [--challenge <CODE>] [--json]

# 4. Self-test in a temporary folder.
node scripts/share.mjs --check

# Help
node scripts/share.mjs --help
```

Exit codes: `0` success, `1` blocked/rejected, `2` usage error.

Examples:

```sh
node scripts/share.mjs verify \
  --file ./my-orbite.html --manifest ./my-orbite.manifest.json

node scripts/share.mjs code O30-1-1-A4C9D231-A1B2C3D4 --manifest ./my-orbite.manifest.json

node scripts/share.mjs captions \
  --file ./my-orbite.html --manifest ./my-orbite.manifest.json \
  --score 42 --challenge O30-1-1-A4C9D231-A1B2C3D4
```

The manifest is the one `creator-game scaffold` wrote (`kybernos.creator-manifest.v1`).
If it is missing, unreadable, malformed or refers to another byte content, stop:
no caption and no code acceptance is produced.

## Verification rules (S1–S3)

**S1 — resolve by identity, never by title alone.** The script needs all of:

- game ID `O30` (missing or different → block);
- revision `1` (missing or different → block);
- rules version `1` and rules fingerprint `A4C9D231` (missing or different → block);
- manifest `file.sha256` equal to the SHA256 of the actual file bytes, and
  `file.bytes` equal to its real size;
- manifest `offline.ready === true` and `limits.staticChannelCompatible === true`,
  with the actual file at or below 2 MiB (2,097,152 bytes);
- a present, caption-safe display title.

Two homonymous results with the same title or file name are distinguished only by
id, revision and SHA256. A renamed copy with identical bytes is accepted (a
`NAME_DIFFERS` warning is reported); any changed byte, missing field or changed
identity blocks and requires a new selection. Verification is local and read-only:
cancelling produces no send.

**S2 — local drafts, nothing sent.** Captions contain only the validated score,
the manifest's display title and, when supplied and valid, the challenge code.
They never contain local paths, private prompts, customer data, signed URLs,
links or an automatic signature. `--score` must be a non-negative integer. The
two drafts are starting points the person can edit or discard.

**S3 — challenge code format, validated as data.** A code must match exactly:

```
O30-1-1-A4C9D231-XXXXXXXX
```

- `O30` = public stable game identifier; `1` = game revision; `1` = rules
  version; `A4C9D231` = fixed rules fingerprint; `XXXXXXXX` = exactly 8 uppercase
  hexadecimal characters (seed). Canonical form: `O30-1-1-A4C9D231-A1B2C3D4`.
- Rejected with a specific reason: other game ID, other revision, other rules
  version, other fingerprint, lowercase/short/long/non-hex seed, extra or missing
  fields, surrounding or internal whitespace, empty code.
- `code` never executes the code or the seed; it only checks the text.
- `captions --challenge` includes the code only after exact validation; an invalid
  or mismatched code exits 1 and produces **no** draft. Offer a new challenge
  instead.
- With `--manifest`, the manifest's identity must itself be valid, otherwise the
  comparison is refused. The code compatibility check is not proof that a score
  is authentic.

## Usage counter

Each successful `verify`, `code` or `captions` call increments a local counter at
`${DSH_HOME:-~/.dsh}/kybernos/skill-usage/creator-share.json` (override the folder
with `KYBERNOS_SKILL_USAGE_DIR`, disable with `KYBERNOS_SKILL_USAGE=0`). It stores
only `skill`, `calls`, per-command counts `byCommand`, `firstUsedAt` and
`lastUsedAt` — never paths, titles, scores, codes, arguments or content. `--check`
uses a temporary counter. Counter failures never break a command.

## Rules

- Never claim the caption was posted, sent or saved; the person copies and posts
  it themselves.
- Never invent reach, clicks, engagement or a "viral score".
- Never add a link, QR code, tracking tag or signature automatically.
- A local score is not a public ranking. Keep private data out of every draft.
