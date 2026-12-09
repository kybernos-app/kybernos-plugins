#!/bin/bash
# Chrome wrapper for the live battery: Chrome's own sandbox cannot start inside the DSH file sandbox (measured 2026-12-09).
set -euo pipefail
if [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]; then
  exec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-sandbox "$@"
elif command -v google-chrome >/dev/null 2>&1; then
  exec google-chrome --no-sandbox "$@"
elif command -v chromium >/dev/null 2>&1; then
  exec chromium --no-sandbox "$@"
else
  echo "chrome-nosandbox.sh: Chrome/Chromium not found" >&2
  exit 127
fi
