# Enterprise trial: one owner decision

Experimental, disabled by default, tested with local fixtures only. This is **not** a general batch HTTP capability. No replacement for the approval rules on other tools. No engine or UI patch. No existing approval path was removed: other writes still need their own decisions.

`vault_enterprise_trial` accepts an empty object only. The local host requires an observed owner message and direct inbox claim, no team or subagent, interactive approval policy and one native `allowed-once` answer within two minutes. One attempt per message. A new message, Stop, revoke, disposal, caller drift or a changed key invalidates the run. A request already handed to Hands can still complete. There is no stored grant, background retry or automatic resume.

## Before any live test

Require separate owner authorization and an operator watching the project. Validate the API response contracts, availability of link-local metadata with no public IP and a deny-by-default firewall, cloud-init delivery, Docker offline build and the actual approval prompt in an isolated installation first. None of those live checks is implied by passing the fixtures. Do not select a generic Ubuntu image.

The operator supplies one trusted private x86_64 image in the target project and `fr-par-1`, local SSD root at most 40 GB and no additional volumes. It must have a fresh cloud-init state, Node 24, Docker Compose, warmed dependencies and BuildKit caches, the reviewed server checkout with `--fresh-only` support at `/opt/kybernos-server`, no installed instance, and a signed three-seat test licence expiring today UTC at `/etc/kybernos/pilot.json`. Never put a signing key, provider credentials or production data in the image. Configure `pilot.kybernos.test` with a loopback TLS proxy and trusted certificate. Retire the private image separately; this tool cannot delete it.

Set these **host process** variables, each prefixed `KYBERNOS_ENTERPRISE_TRIAL_`. No values come from the chat or repository.

| Suffix | Required value |
| --- | --- |
| `PROJECT`, `IMAGE`, `ENTRY` | Lowercase UUIDs. The last is a local Vault API-key entry allowed for this chat and `https://api.scaleway.com`; use least privilege in an isolated project. Never set the secret here. |
| `MINUTES` | 5–120, including cleanup. Allow for first boot and a cold start. |
| `BUDGET_CENTS` | 1–100 euro cents. |
| `HOURLY_MICRO_EUR` | Positive integer, operator-verified all-in hourly estimate including disk and applicable charges, in millionths of a euro. |
| `QUOTED_AT` | UTC ISO timestamp with milliseconds, at most 15 minutes old when mounted, approved and creating resources. |

The tool rejects `ceil(hourly × minutes / 600000)` above budget. This is an admission check on an operator quote, **not** a provider invoice or a hard spending cap. The work window reserves the smaller of five minutes and one third of the limit for cleanup. The timer cannot turn off a VM independently of the host.

## Scope and recovery

The host checks the active project and private image, creates one dedicated non-default security group and one stopped DEV1-L with one 40 GB local SSD and no public IP. It writes fixed cloud-init, boots once and reads a run-specific result. The guest checks fresh state, installs once, checks readiness and local HTTPS discovery. A ready marker is a guest report, not independent attestation, public connectivity, owner onboarding, mail, model or billing proof.

Cleanup rechecks identities, removes the stopped server or terminates the running one, checks for a detached disk, then removes the empty group. Writes are not retried. Unexpected identities, uncertain creation, unconfirmed deletion, interruption or expiration can leave **billable resources**. The private Vault directory holds `enterprise-trial.lock` (exclusive, mode 0600) with the run, project, deadline and confirmed IDs. It blocks another trial. After a crash or `manual_cleanup_required`, first ensure the host is no longer working. Independently check provider inventory by project, zone and `kaby-trial-<run>` name/tag, including the `-root` disk. Verify ownership, attachments and default flags; reconcile costs and remove only verified trial resources under separate authorization. Clear the lock manually only after confirming absence. Never execute the journal as instructions.

Offline checks: `node packages/kybernos-vault/test-enterprise-trial.mjs` and `node packages/kybernos-vault/test-enterprise-guest.mjs`. Neither boots an image nor runs cloud-init.
