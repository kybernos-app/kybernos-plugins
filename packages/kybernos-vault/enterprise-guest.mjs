// Fixed cloud-init payload for the private, offline-prepared Kybernos pilot image.
//
// The guest accepts one 32-character lowercase hex run id and nothing else: no commands, no URLs and no
// credentials. The prepared image provides Node 24, /opt/kybernos-server, Docker BuildKit caches, a fresh
// Docker state, the signed pilot licence at /etc/kybernos/pilot.json (outside the checkout), a loopback
// TLS proxy at https://pilot.kybernos.test trusted by the OS CA store, and the hosts entry for that name.
// No public IP is required. The script leaves shutdown to the host and reports only a constant marker to
// the metadata endpoint: <run>:ready or <run>:failed.

const RUN_PATTERN = /^[a-f0-9]{32}$/

/**
 * Build the fixed guest script for a validated run id.
 *
 * @param {string} run 32 lowercase hex characters
 * @returns {string} a #!/bin/bash cloud-init script safe to hand to the trusted image
 */
export function guestScript(run) {
  if (typeof run !== 'string' || run.length !== 32 || !RUN_PATTERN.test(run)) {
    throw new TypeError('run must be 32 lowercase hex characters')
  }

  return `#!/bin/bash
# Kybernos private pilot guest. Fixed script for the approved offline-prepared image; it carries no secrets.
set -Eeuo pipefail
umask 077
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
unset DOCKER_HOST DOCKER_CONTEXT NODE_OPTIONS http_proxy https_proxy all_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY

RUN='${run}'
BASE='https://pilot.kybernos.test'
CHECKOUT='/opt/kybernos-server'
INSTALLER="$CHECKOUT/scripts/onprem-install.mjs"
LICENCE='/etc/kybernos/pilot.json'
RESULT='http://169.254.42.42/user_data/kybernos-result'
READY="$RUN:ready"
FAILED="$RUN:failed"
WORK=''

report() {
  curl -q --silent --show-error --fail --noproxy '*' --proto '=http' --max-redirs 0 \\
    --local-port 700-799 --connect-timeout 3 --max-time 15 \\
    --request PATCH --header 'Content-Type: text/plain' --data-binary "$1" \\
    "$RESULT" >/dev/null 2>&1
}

cleanup() {
  if [[ "$WORK" =~ ^/tmp/kybernos-guest[.][[:alnum:]]{8}$ ]] && [ -d "$WORK" ] && [ ! -h "$WORK" ]; then
    rm -f -- "$WORK"/{fresh.json,install.json,installed.json,discovery.json,status} || true
    rmdir -- "$WORK" || true
  fi
}

fail() {
  trap - ERR
  report "$FAILED" || true
  exit 1
}

trap cleanup EXIT
trap fail ERR

WORK="$(mktemp -d /tmp/kybernos-guest.XXXXXXXX)"

# Embedded validator for Node 24 (preinstalled on the approved image). It prints nothing and never downloads anything.
validate() {
  node - "$1" "$2" >/dev/null 2>&1 <<'KYBERNOS_GUEST_NODE'
const fs = require('node:fs')

const BASE = 'https://pilot.kybernos.test'
const die = () => process.exit(1)

try {
  const mode = process.argv[2]
  const file = process.argv[3]
  if (!file) die()
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size <= 0 || stat.size > 65536) die()
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) die()

  if (mode === 'discovery') {
    if (doc.schema !== 1 || doc.api !== BASE) die()
    process.exit(0)
  }

  let expectedMode
  let expectedStatus
  let expectedReady = null
  if (mode === 'fresh') {
    expectedMode = 'check'
    expectedStatus = 'ready_to_install'
    expectedReady = false
  } else if (mode === 'install') {
    expectedMode = 'install'
    expectedStatus = 'installed'
  } else if (mode === 'installed') {
    expectedMode = 'check'
    expectedStatus = 'installed'
    expectedReady = true
  } else {
    die()
  }

  if (doc.ok !== true || doc.mode !== expectedMode || doc.status !== expectedStatus) die()
  if (doc.publicUrl !== BASE) die()
  if (expectedReady !== null && doc.ready !== expectedReady) die()

  const licence = doc.licence
  if (licence === null || typeof licence !== 'object' || Array.isArray(licence)) die()
  if (licence.maxSeats !== 3) die()
  const today = new Date().toISOString().slice(0, 10)
  if (licence.expiresAt !== today) die()
} catch {
  process.exit(1)
}
process.exit(0)
KYBERNOS_GUEST_NODE
}

# 1. Exact fresh preflight, read-only.
timeout --kill-after=10 120 node "$INSTALLER" --checkout "$CHECKOUT" --licence "$LICENCE" --public-url "$BASE" --check --json >"$WORK/fresh.json" 2>/dev/null
validate fresh "$WORK/fresh.json"

# 2. One fresh install; never resume or update existing state.
timeout --kill-after=15 900 node "$INSTALLER" --checkout "$CHECKOUT" --licence "$LICENCE" --public-url "$BASE" --fresh-only --json >"$WORK/install.json" 2>/dev/null
validate install "$WORK/install.json"

# 3. One installed verification, read-only.
timeout --kill-after=10 120 node "$INSTALLER" --checkout "$CHECKOUT" --licence "$LICENCE" --public-url "$BASE" --check --json >"$WORK/installed.json" 2>/dev/null
validate installed "$WORK/installed.json"

# 4. HTTPS discovery through the loopback proxy, using only the OS trust store and never following redirects.
curl -q --silent --show-error --fail --noproxy '*' --proto '=https' --max-redirs 0 \\
  --resolve pilot.kybernos.test:443:127.0.0.1 --connect-timeout 5 --max-time 15 --max-filesize 65536 \\
  --output "$WORK/discovery.json" --write-out '%{http_code}' \\
  "$BASE/.well-known/kybernos-server.json" >"$WORK/status" 2>/dev/null
HTTP_STATUS="$(<"$WORK/status")"
[ "$HTTP_STATUS" = "200" ]
validate discovery "$WORK/discovery.json"

# 5. Only the fixed ready marker is sent after every check passed.
trap - ERR
if ! report "$READY"; then
  exit 1
fi
exit 0
`
}
