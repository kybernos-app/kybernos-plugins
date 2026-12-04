#!/bin/sh
# Makes the build context `whatsapp-bridge` of the computer image: the server's `services/whatsapp-bridge` at the commit pinned in whatsapp-bridge.pin.json, exactly.
#
#   sh services/computer-image/fetch-whatsapp-bridge.sh <a git clone of the server repository> <an empty output folder>
#   docker buildx build ... --build-context whatsapp-bridge=<output folder> -f services/computer-image/Dockerfile .
#
# The bridge is the server repository's (private, its own licence; one of its dependencies, libsignal, is GPL-3.0): it is never copied into this repository, only into the image,
# whose Dockerfile installs its node_modules from its own lockfile (`npm ci --omit=dev --ignore-scripts`). The clone may be any one that has the commit (it is fetched from its
# origin when missing); what is taken is the commit's tree, never the clone's working files, and it is refused unless the folder's tree hash is the pinned one.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
REPO="${1:?usage: fetch-whatsapp-bridge.sh <server clone> <output folder>}"
OUT="${2:?usage: fetch-whatsapp-bridge.sh <server clone> <output folder>}"
PIN="$HERE/whatsapp-bridge.pin.json"

field() { node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const v=String(p[process.argv[2]]||"");if(!/^[A-Za-z0-9._\/-]+$/.test(v))process.exit(1);console.log(v)' "$PIN" "$1"; }
COMMIT=$(field commit)
TREE=$(field tree)
FOLDER=$(field path)

git -C "$REPO" cat-file -e "$COMMIT^{commit}" 2>/dev/null || git -C "$REPO" fetch --quiet origin "$COMMIT" || {
  echo "the pinned commit $COMMIT is not in $REPO and could not be fetched from its origin (is it pushed?)"; exit 1; }
got=$(git -C "$REPO" rev-parse "$COMMIT:$FOLDER")
if [ "$got" != "$TREE" ]; then echo "the tree of $FOLDER at $COMMIT is $got, the pin says $TREE: refused"; exit 1; fi

mkdir -p "$OUT"
if [ -n "$(ls -A "$OUT")" ]; then echo "$OUT is not empty: refused"; exit 1; fi
depth=$(printf '%s' "$FOLDER" | awk -F/ '{print NF}')
git -C "$REPO" archive "$COMMIT" "$FOLDER" | tar -x -C "$OUT" --strip-components="$depth"
test -f "$OUT/package-lock.json" && test -f "$OUT/src/main.mjs" || { echo "the archive has no package-lock.json or src/main.mjs"; exit 1; }
printf '%s\n' "$COMMIT" > "$OUT/.kybernos-pin"
echo "whatsapp bridge $COMMIT ($FOLDER, tree $TREE) in $OUT"
