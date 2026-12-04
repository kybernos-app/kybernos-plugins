# Hands as a Linux service

`setup-linux.sh <host user>` (as root) creates the `kybernos-hands` user, installs `kybernos-hands.service` and starts it. The vault is in `/var/lib/kybernos-vault`
(mode 0700, owned by `kybernos-hands`); two sockets are in `/run/kybernos-hands/`: `owner.sock` (everything) and `agent.sock` (summaries and masking only).

## What this does not do

A socket that the user of the model's shell can open is open to that shell. This setup is a real boundary **only if the model's shell runs as a different user from the
host that holds `owner.sock`** (and that shell is not in the group `kybernos-vault-clients`). Putting the model's shell under its own user is work on the Cloud Computer image
and its sandbox, not done here. Until then, on a machine where the model's shell and the host share a user, use the stdio mode (the default): there is no socket to reach.

Not tested here: the unit was written and checked as a shell script and a unit file by reading; it has not been started under systemd.
