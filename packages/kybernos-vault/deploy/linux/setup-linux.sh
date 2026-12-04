#!/usr/bin/env bash
# Creates the `kybernos-hands` user, the group that may reach its sockets, and installs the unit. Run as root, once.
#   bash setup-linux.sh <host user> [<repo path, default /opt/kybernos>]
# `<host user>` is the user that runs the DSH: it is added to the group `kybernos-vault-clients` so it can open the sockets.
# It does NOT close the gap on its own: see README.md ("what this does not do").
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then echo "run as root" >&2; exit 2; fi
host="${1:?usage: setup-linux.sh <host user> [repo path]}"
repo="${2:-/opt/kybernos}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
getent group kybernos-vault-clients >/dev/null || groupadd --system kybernos-vault-clients
id kybernos-hands >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin kybernos-hands
usermod -aG kybernos-vault-clients "$host"
gid="$(getent group kybernos-vault-clients | cut -d: -f3)"
umask 077
printf 'KYBERNOS_HANDS_GID=%s\n' "$gid" > /etc/kybernos-hands.env
sed "s#/opt/kybernos#${repo}#g" "$here/kybernos-hands.service" > /etc/systemd/system/kybernos-hands.service
systemctl daemon-reload
systemctl enable --now kybernos-hands.service
echo "Hands is up. The key is made on the first call, in /var/lib/kybernos-vault (owned by kybernos-hands, mode 0700)."
