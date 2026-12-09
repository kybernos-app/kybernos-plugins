#!/usr/bin/env bash
# Disposable per-lane sandbox for live tests (Volet B.1):
#   bash scripts/sandbox/lane.sh <lane-name> create   # prints export lines for KB_SANDBOX_ROOT, HOME, DSH_HOME, KB_PORT, KB_HOST, KB_CHROME
#   bash scripts/sandbox/lane.sh <lane-name> clean <root>  # safely destroys a /tmp/kybernos-lane-* sandbox (never follows symlinks outside /tmp)
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LANE="${1:-}"
CMD="${2:-create}"

if [[ -z "$LANE" || ! "$LANE" =~ ^[a-zA-Z0-9._-]{1,40}$ ]]; then
  echo "usage: $0 <lane-name> [create|clean <root>]" >&2
  exit 2
fi

case "$CMD" in
  create)
    TMP_REAL="$(node -e 'const fs = require("node:fs"); const os = require("node:os"); console.log(fs.realpathSync(os.tmpdir()))')"
    ROOT="$(mktemp -d "${TMP_REAL}/kybernos-lane-${LANE}-XXXXXX")"
    ROOT_REAL="$(node -e 'const fs = require("node:fs"); console.log(fs.realpathSync(process.argv[1]))' "$ROOT")"
    if [[ "$ROOT_REAL" != "${TMP_REAL}/"* ]]; then
      echo "refused: sandbox root escapes tmpdir ($ROOT_REAL)" >&2
      exit 1
    fi
    mkdir -p "$ROOT_REAL/home/.dsh"
    PORT="$(node -e 'const net = require("node:net"); const s = net.createServer(); s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); })')"
    echo "export KB_SANDBOX_ROOT=\"$ROOT_REAL\""
    echo "export HOME=\"$ROOT_REAL/home\""
    echo "export DSH_HOME=\"$ROOT_REAL/home/.dsh\""
    echo "export KB_PORT=\"$PORT\""
    echo "export KB_HOST=\"127.0.0.1:$PORT\""
    echo "export KB_CHROME=\"$REPO_ROOT/scripts/sandbox/chrome-nosandbox.sh\""
    ;;
  clean)
    TARGET="${3:-}"
    if [[ -z "$TARGET" || ! -e "$TARGET" ]]; then
      echo "nothing to clean" >&2
      exit 0
    fi
    TMP_REAL="$(node -e 'const fs = require("node:fs"); const os = require("node:os"); console.log(fs.realpathSync(os.tmpdir()))')"
    TARGET_REAL="$(node -e 'const fs = require("node:fs"); console.log(fs.realpathSync(process.argv[1]))' "$TARGET")"
    if [[ "$TARGET_REAL" != "${TMP_REAL}/kybernos-lane-"* ]]; then
      echo "refused: will only delete a /tmp/kybernos-lane-* sandbox (got $TARGET_REAL)" >&2
      exit 1
    fi
    rm -rf "$TARGET_REAL"
    echo "cleaned $TARGET_REAL"
    ;;
  *)
    echo "unknown command: $CMD" >&2
    exit 2
    ;;
esac
