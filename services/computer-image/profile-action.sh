#!/bin/sh
# What the platform asks of the profile when it moves a computer onto another version (kybernos-server ADR 0052 § 31), run by the entrypoint as root (the volume's top folder is
# root's after every mount) BEFORE the profile is seeded and before anything of the agent runs: cp -a, mv and rm -rf follow no link, a link where a profile or the marker should be
# stops it, and what it makes is handed to `node`. The platform sets KYBERNOS_PROFILE_ACTION=<nonce>:<action> with the move; the machine keeps that environment, so an action is done ONCE
# per nonce (the last one done is written on the volume) and every later boot does nothing.
#   backup   the profile is copied aside ($DSH_HOME.prev), before the new version's DSH touches it: « go back » finds it there. Skipped, and said, when the volume lacks the room.
#   restore  the profile and the copy aside swap places: going back brings the profile of before the update, and the one it leaves can be gone back to in its turn.
#   reset    the profile is moved aside ($DSH_HOME.before-repair, the one before replaced) and the seed step makes a fresh one. Nothing is deleted but an older such copy.
# The workspace ($KYBERNOS_WORKSPACE) is never touched. Anything unexpected leaves the profile as it is: a computer that starts on its old profile beats one that does not start.
set -u

ASK="${KYBERNOS_PROFILE_ACTION:-}"
[ -n "$ASK" ] || exit 0
DATA="${KYBERNOS_DATA:-/data}"
HOME_DIR="${DSH_HOME:-$DATA/dsh}"
MARK="$DATA/.profile-action"
say() { echo "profile-action: $*" >&2; }

case "$ASK" in
  [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]:backup|\
  [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]:restore|\
  [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]:reset) ;;
  *) say "ignored: not an action this script knows"; exit 0 ;;
esac
# A link where the marker or a profile should be is the agent's doing: nothing is followed.
for p in "$MARK" "$HOME_DIR" "$HOME_DIR.prev" "$HOME_DIR.before-repair"; do
  if [ -L "$p" ]; then say "ignored: $p is a link"; exit 0; fi
done
if [ -f "$MARK" ] && [ "$(cat "$MARK")" = "$ASK" ]; then exit 0; fi

done_() { printf '%s' "$ASK" > "$MARK.tmp" && mv -f "$MARK.tmp" "$MARK"; }
action="${ASK#*:}"
case "$action" in
  backup)
    if [ ! -d "$HOME_DIR" ]; then done_; exit 0; fi
    need=$(du -sk "$HOME_DIR" | awk '{print $1}')
    room=$(df -Pk "$DATA" | awk 'NR==2 {print $4}')
    # Twice what it holds: the copy, and room left for the computer to work.
    if [ -n "$need" ] && [ -n "$room" ] && [ $((need * 2)) -gt "$room" ]; then say "backup skipped: not enough room on the volume"; done_; exit 0; fi
    rm -rf "$HOME_DIR.prev.tmp"
    cp -a "$HOME_DIR" "$HOME_DIR.prev.tmp" || { rm -rf "$HOME_DIR.prev.tmp"; say "backup failed"; exit 0; }
    rm -rf "$HOME_DIR.prev"
    mv "$HOME_DIR.prev.tmp" "$HOME_DIR.prev"
    ;;
  restore)
    if [ ! -d "$HOME_DIR.prev" ]; then say "restore: no copy aside, the profile is kept"; done_; exit 0; fi
    rm -rf "$HOME_DIR.swap"
    if [ -d "$HOME_DIR" ]; then mv "$HOME_DIR" "$HOME_DIR.swap"; fi
    mv "$HOME_DIR.prev" "$HOME_DIR"
    if [ -d "$HOME_DIR.swap" ]; then mv "$HOME_DIR.swap" "$HOME_DIR.prev"; fi
    ;;
  reset)
    if [ -d "$HOME_DIR" ]; then
      rm -rf "$HOME_DIR.before-repair"
      mv "$HOME_DIR" "$HOME_DIR.before-repair"
    fi
    mkdir -p "$HOME_DIR"
    if [ "$(id -u)" = 0 ]; then chown -h node:node "$HOME_DIR"; fi
    ;;
esac
done_
say "$action done"
exit 0
