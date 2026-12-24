#!/usr/bin/env bash
# The development app, beside the one you use: a second DSH home that loads the code being changed. None of your chats,
# memory, keys or account are copied into it, so what it does stays in it. It is the sandbox (scripts/sandbox/) under a
# fixed folder and port, with no auto-stop. See docs/dev/stable-and-dev.md.
#
#   scripts/dev-instance.sh start     build it if needed, then start it
#   scripts/dev-instance.sh open      open it in the browser, signed in
#   scripts/dev-instance.sh status
#   scripts/dev-instance.sh stop
#   scripts/dev-instance.sh refresh   rebuild its profile from yours (after a package was added or removed)
#
# KB_DEV_ROOT (default ~/.kybernos-dev), KB_DEV_PORT (default 3098), KB_DEV_TREE (default: the main checkout).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export KB_SANDBOX_ROOT="${KB_DEV_ROOT:-$HOME/.kybernos-dev}"
export KB_SANDBOX_PORT="${KB_DEV_PORT:-3098}"
export KB_SANDBOX_TTL=0
# The code being changed is the main checkout, whatever worktree this script is run from.
export KB_WORKTREE="${KB_DEV_TREE:-$(dirname "$(git -C "$HERE" rev-parse --path-format=absolute --git-common-dir)")}"

PIDFILE="$KB_SANDBOX_ROOT/sandbox.pid"
running() { [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }

case "${1:-}" in
  start)
    if running; then echo "already running on 127.0.0.1:$(cat "$KB_SANDBOX_ROOT/sandbox.port")"; exit 0; fi
    bash "$HERE/sandbox/setup.sh"
    bash "$HERE/sandbox/start.sh"
    ;;
  stop) bash "$HERE/sandbox/stop.sh" ;;
  refresh)
    bash "$HERE/sandbox/stop.sh"
    bash "$HERE/sandbox/setup.sh" --refresh
    bash "$HERE/sandbox/start.sh"
    ;;
  status)
    if running; then echo "running on 127.0.0.1:$(cat "$KB_SANDBOX_ROOT/sandbox.port"), code from $KB_WORKTREE"; else echo "stopped"; fi
    ;;
  open)
    running || { echo "stopped: start it first (scripts/dev-instance.sh start)" >&2; exit 1; }
    # Never send a sandbox session to the system browser or pass its token in argv.
    exec python3 -E -B "$HERE/sandbox/isolated_browser.py" "$KB_SANDBOX_ROOT"
    ;;
  *) echo "usage: scripts/dev-instance.sh start | open | status | stop | refresh" >&2; exit 64 ;;
esac
