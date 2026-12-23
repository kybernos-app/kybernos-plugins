#!/usr/bin/env bash
# Puts DSH, the Kybernos plugins and a headless profile on a Debian/Ubuntu arm64 (glibc) userland: the Debian a phone runs under
# Termux + proot-distro, the Android Linux Terminal VM, or any aarch64 server. Run it from a checkout of this repository.
#
#   bash scripts/install-linux-arm64.sh                  everything below
#   bash scripts/install-linux-arm64.sh --no-headless    skip the `headless-kyb` profile (keep the web profile only)
#   bash scripts/install-linux-arm64.sh --with-build-tools  also install python3 make g++ (only if an npm install fails to find a prebuilt native module)
#   bash scripts/install-linux-arm64.sh --no-apt         skip step 1 (a guest with no working apt, or a machine where the packages are already there)
#   bash scripts/install-linux-arm64.sh --dsh 0.2.1-rc.2 force a DSH version (default: dsh.defaultMax if present, else dsh.max)
#
# 1. apt packages (git, ripgrep, curl ...; no compiler: the engine's native packages come prebuilt for linux-arm64), as root or through sudo;
# 2. Node 24.9 or later from nodejs.org (the floor of dsh-compat.json `dsh.node`; DSH 0.2.3-alpha.1 and later need 24.22.3 or later, or 26.13.1 or later: `dsh.node.ranges`)
#    (Debian's own nodejs is too old), checked against the published SHASUMS256.txt;
# 3. DSH and pnpm in ~/.npm-global (same flags as packages/kybernos-gate/docker/Dockerfile);
# 4. `dsh web` started once so ~/.dsh/profiles/web exists, then `./kybernos-install` grafts the bundles onto it;
# 5. a `headless-kyb` profile (dsh-base + dsh-headless + @local/kybernos + @local/kybernos-cloud): `dsh --profile headless-kyb "task"`.
#
# It refuses bionic (plain Termux) and musl (Alpine): the engine's native packages are published for glibc only. The model is not
# configured here: add a provider to ~/.dsh/profiles/headless-kyb/cordis.patch.yml, or export the key of the default provider.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
want_headless=1
want_apt=1
build_tools=""
dsh_ver=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-headless) want_headless=0 ;;
    --no-apt) want_apt=0 ;;
    --with-build-tools) build_tools="python3 make g++" ;;
    --dsh) shift; dsh_ver="${1:-}"; [ -n "$dsh_ver" ] || die "--dsh needs a version" ;;
    *) printf 'usage: %s [--no-headless] [--no-apt] [--with-build-tools] [--dsh <version>]\n' "$0" >&2; exit 2 ;;
  esac
  shift
done
say() { printf '\n== %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(uname -m)" = "aarch64" ] || die "this script is for aarch64 (arm64); this machine is $(uname -m)"
if ! (ldd --version 2>&1 || true) | grep -qi 'glibc\|gnu libc'; then
  die "no glibc here (Termux without proot, or Alpine). In Termux: pkg install proot-distro && proot-distro install debian && proot-distro login debian, then run this again."
fi
[ -f "$here/kybernos-install" ] || die "run it from a checkout of the plugins repository (kybernos-install not found in $here)"

# The default is dsh.defaultMax when present, else dsh.max. An explicit --dsh target is validated
# against the same policy before apt/Node/npm run: exact version, inside [min, max], and above
# defaultMax only when it is listed in dsh.testees (exact experimental qualification).
compat="$here/dsh-compat.json"
[ -f "$compat" ] || die "dsh-compat.json not found in $here"
read_policy_field() {
  sed -n 's/.*"'"$1"'"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$compat" | head -n 1
}
compat_min="$(read_policy_field min)"
compat_default="$(read_policy_field defaultMax)"
if [ -z "$compat_default" ] && grep -q '"defaultMax"[[:space:]]*:' "$compat"; then
  die 'invalid defaultMax; refusing to fall back to the opt-in maximum'
fi
compat_max="$(read_policy_field max)"
compat_testees="$(sed -n '/"testees"[[:space:]]*:[[:space:]]*\[/,/\]/p' "$compat")"
version_re='^[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc)\.[0-9]+)?$'
# Same ordering as scripts/lifecycle-engine.mjs comparerVersions for the accepted version forms.
version_gt() {
  local av="$1" bv="$2" acore="${1%%-*}" bcore="${2%%-*}" apre="" bpre=""
  case "$av" in *-*) apre="${av#*-}" ;; esac
  case "$bv" in *-*) bpre="${bv#*-}" ;; esac
  local -a an bn ax bx
  IFS='.' read -r -a an <<< "$acore"
  IFS='.' read -r -a bn <<< "$bcore"
  local n=${#an[@]} i x y sa sb
  [ "${#bn[@]}" -gt "$n" ] && n=${#bn[@]}
  for ((i=0; i<n; i++)); do
    x=$((10#${an[i]:-0})); y=$((10#${bn[i]:-0}))
    if ((x > y)); then return 0; fi
    if ((x < y)); then return 1; fi
  done
  [ "$apre" = "$bpre" ] && return 1
  [ -z "$apre" ] && return 0
  [ -z "$bpre" ] && return 1
  IFS='.' read -r -a ax <<< "$apre"
  IFS='.' read -r -a bx <<< "$bpre"
  n=${#ax[@]}; [ "${#bx[@]}" -gt "$n" ] && n=${#bx[@]}
  for ((i=0; i<n; i++)); do
    sa="${ax[i]:-}"; sb="${bx[i]:-}"
    [ -z "$sa" ] && return 1
    [ -z "$sb" ] && return 0
    if [[ "$sa" =~ ^[0-9]+$ && "$sb" =~ ^[0-9]+$ ]]; then
      x=$((10#$sa)); y=$((10#$sb))
      if ((x > y)); then return 0; fi
      if ((x < y)); then return 1; fi
    else
      if [[ "$sa" =~ ^[0-9]+$ && ! "$sb" =~ ^[0-9]+$ ]]; then return 1; fi
      if [[ ! "$sa" =~ ^[0-9]+$ && "$sb" =~ ^[0-9]+$ ]]; then return 0; fi
      if [[ "$sa" > "$sb" ]]; then return 0; fi
      if [[ "$sa" < "$sb" ]]; then return 1; fi
    fi
  done
  return 1
}
in_testees() { printf '%s\n' "$compat_testees" | grep -Fq "\"$1\""; }
validate_target() {
  local t="$1"
  [[ "$t" =~ $version_re ]] || die "invalid DSH version '$t' (expected exact x.y.z or x.y.z-(alpha|beta|rc).N)"
  [ -n "$compat_min" ] && [ -n "$compat_max" ] || die "dsh-compat.json lacks dsh.min/dsh.max; refusing to install"
  [[ "$compat_min" =~ $version_re ]] || die "invalid dsh.min in dsh-compat.json: $compat_min"
  [[ "$compat_max" =~ $version_re ]] || die "invalid dsh.max in dsh-compat.json: $compat_max"
  if version_gt "$compat_min" "$t"; then die "DSH $t is below dsh.min $compat_min"; fi
  if version_gt "$t" "$compat_max"; then die "DSH $t is above dsh.max $compat_max"; fi
  if [ -n "$compat_default" ]; then
    [[ "$compat_default" =~ $version_re ]] || die "invalid dsh.defaultMax in dsh-compat.json: $compat_default"
    if version_gt "$compat_min" "$compat_default" || version_gt "$compat_default" "$compat_max"; then
      die "invalid compatibility defaultMax ceiling in dsh-compat.json"
    fi
    if version_gt "$t" "$compat_default" && ! in_testees "$t"; then
      die "DSH $t is above dsh.defaultMax $compat_default and is not in dsh.testees; refusing an unqualified version"
    fi
  fi
}
if [ -n "$dsh_ver" ]; then
  validate_target "$dsh_ver"
else
  dsh_ver="${compat_default:-$compat_max}"
  [ -n "$dsh_ver" ] || die "cannot read the DSH version from dsh-compat.json; pass --dsh <version>"
  validate_target "$dsh_ver"
fi

say "1/5 apt packages"
sudo=""
[ "$(id -u)" = "0" ] || { command -v sudo >/dev/null 2>&1 && sudo="sudo"; }
if [ "$want_apt" = "0" ]; then
  printf '%s\n' '--no-apt: skipped. Needed: curl git ripgrep (check with `command -v`).'
elif [ "$(id -u)" = "0" ] || [ -n "$sudo" ]; then
  $sudo apt-get update -qq
  $sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates curl git ripgrep procps tar gzip $build_tools
else
  printf 'not root and no sudo: apt is skipped. Needed: curl git ripgrep (check with `command -v`).\n'
fi

say "2/5 Node"
# From DSH 0.2.3-alpha.1 the engine needs ^24.22.3 || >=26.13.1 (`dsh.node.ranges` in dsh-compat.json), not a floor; before, 24.9 or later.
# Compared on the numbers before any `-alpha`/`-rc`, which is enough: no 0.2.3 prerelease is older than alpha.1.
need_range=0
[ "$(printf '%s\n%s\n' 0.2.3 "$(printf '%s' "$dsh_ver" | sed 's/[-+].*//')" | sort -V | head -n 1)" = "0.2.3" ] && need_range=1
node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a,b,c]=process.versions.node.split(".").map(Number);const ge=(x,y,z)=>a>x||(a===x&&(b>y||(b===y&&c>=z)));process.exit((process.argv[1]==="1"?(a===24&&ge(24,22,3))||ge(26,13,1):a>24||(a===24&&b>=9))?0:1)' "$need_range"; }
if node_ok; then
  if [ "$need_range" = "1" ]; then printf 'Node %s already fits DSH %s (24.22.3 or later, or 26.13.1 or later)\n' "$(node --version)" "$dsh_ver"; else printf 'Node %s already fits (24.9 or later)\n' "$(node --version)"; fi
else
  base="https://nodejs.org/dist/latest-v24.x"
  sums="$(curl -fsSL "$base/SHASUMS256.txt")"
  tarball="$(printf '%s\n' "$sums" | awk '{print $2}' | grep -E '^node-v24\.[0-9]+\.[0-9]+-linux-arm64\.tar\.gz$' | head -1)"
  [ -n "$tarball" ] || die "no linux-arm64 tarball found in $base/SHASUMS256.txt"
  tmp="$(mktemp -d)"
  curl -fsSL "$base/$tarball" -o "$tmp/$tarball"
  expected="$(printf '%s\n' "$sums" | awk -v f="$tarball" '$2==f{print $1}')"
  actual="$(sha256sum "$tmp/$tarball" | awk '{print $1}')"
  [ "$expected" = "$actual" ] || die "checksum mismatch for $tarball (expected $expected, got $actual)"
  node_home="$HOME/.local/node"
  [ "$(id -u)" = "0" ] && node_home="/usr/local/lib/nodejs"
  mkdir -p "$node_home" && tar -xzf "$tmp/$tarball" -C "$node_home" --strip-components=1
  rm -rf "$tmp"
  export PATH="$node_home/bin:$PATH"
  printf 'Node %s in %s (add it to your PATH: export PATH="%s/bin:$PATH")\n' "$(node --version)" "$node_home" "$node_home"
  if [ "$need_range" = "1" ]; then
    node_ok || die "Node $(node --version) does not fit DSH $dsh_ver (it needs 24.22.3 or later, or 26.13.1 or later); install a newer Node, or pass --dsh 0.2.2-rc.5"
  else
    node_ok || die "Node $(node --version) is older than 24.9"
  fi
fi

say "3/5 DSH $dsh_ver and pnpm"
export NPM_CONFIG_PREFIX="$HOME/.npm-global"
export PATH="$NPM_CONFIG_PREFIX/bin:$PATH"
npm install -g "@deepseek-ai/dsh@${dsh_ver}" \
  --allow-scripts=@deepseek-ai/dsh-subprocess-local,koffi,node-pty,@google/genai,protobufjs --no-audit --no-fund
npm install -g pnpm --no-audit --no-fund
dsh --version
printf 'Add to your shell profile: export PATH="%s/bin:$PATH"\n' "$NPM_CONFIG_PREFIX"

say "4/5 web profile and Kybernos bundles"
if [ ! -d "$HOME/.dsh/profiles/web" ]; then
  log="$(mktemp)"
  dsh web --no-open --port 0 >"$log" 2>&1 &
  pid=$!
  for _ in $(seq 1 90); do grep -q '^dsh web: http' "$log" && break; kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true
  [ -d "$HOME/.dsh/profiles/web" ] || { tail -n 20 "$log" >&2; die "dsh web did not create ~/.dsh/profiles/web"; }
  rm -f "$log"
fi
"$here/kybernos-install"

if [ "$want_headless" = "1" ]; then
  say "5/5 headless-kyb profile"
  [ -d "$HOME/.dsh/profiles/headless" ] || dsh headless --help >/dev/null 2>&1 || true
  [ -d "$HOME/.dsh/profiles/headless" ] || die "dsh did not create ~/.dsh/profiles/headless"
  dest="$HOME/.dsh/profiles/headless-kyb"
  rm -rf "$dest" && cp -a "$HOME/.dsh/profiles/headless" "$dest"
  KB_PKG="$dest/package.json" node -e '
    const fs = require("fs"), p = process.env.KB_PKG, d = JSON.parse(fs.readFileSync(p, "utf8"))
    d.name = "dsh-profile-headless-kyb"
    d.dsh.profile.bundles.push("@local/kybernos", "@local/kybernos-cloud")
    fs.writeFileSync(p, JSON.stringify(d, null, 2) + "\n")'
  mkdir -p "$dest/node_modules/@local"
  ln -sfn "$here/packages/kybernos-plugin" "$dest/node_modules/@local/kybernos"
  ln -sfn "$here/packages/kybernos-cloud" "$dest/node_modules/@local/kybernos-cloud"
  dsh --profile headless-kyb --dump-config >/dev/null
  printf 'headless-kyb composes. Run: dsh --profile headless-kyb "your task"\n'
fi

printf '\nDone. Web: dsh web --no-open --port 3080 (prints the address with its token; keep it on 127.0.0.1).\n'
