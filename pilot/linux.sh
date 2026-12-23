#!/usr/bin/env bash
# Disposable shared Linux machine, two unprivileged UIDs. Remote deployment is not part of this test.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
engine=$(cd "${1:?pass unpacked runtime root}" && pwd -P)
[[ -f "$engine/node_modules/@deepseek-ai/dsh/lib/bin.js" && -f "$engine/package-lock.json" ]]
image=node:24-bookworm-slim
arch=$(docker image inspect "$image" --format '{{.Architecture}}')
case $arch in arm64) cpu=arm64;; amd64) cpu=x64;; *) exit 2;; esac
parent=$(cd "${TMPDIR:-/tmp}" && pwd -P)
run=$(mktemp -d "$parent/kb-linux.XXXXXXXX")
cleanup() {
  [[ -d "$run" && ! -L "$run" && "$(cd "$run" && pwd -P)" == "$run" && "$run" == "$parent"/kb-linux.???????? ]] || return 1
  rm -rf -- "$run"
}
trap cleanup EXIT
mkdir "$run/runtime"
if [[ $(uname) == Darwin ]]; then cp -cR "$engine/node_modules" "$run/runtime/"; else cp -R "$engine/node_modules" "$run/runtime/"; fi
# Use only the exact public native packages and digests from the installed engine's lockfile.
node --input-type=module - "$engine" "$run" "$cpu" <<'JS'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync, mkdirSync, existsSync} from 'node:fs'
const [engine, run, arch] = process.argv.slice(2)
const {packages} = JSON.parse(readFileSync(engine+'/package-lock.json','utf8'))
for(const pkg of [`node-addon-require-builtin-linux-${arch}-gnu`, `@deepseek-ai/node-addon-system-linux-${arch}`, `@koromix/koffi-linux-${arch}`]){
  const dest = run+'/runtime/node_modules/'+pkg
  if (existsSync(dest)) continue
  const {resolved,integrity} = packages['node_modules/'+pkg]
  if(!resolved.startsWith('https://registry.npmjs.org/'+pkg+'/-/')) throw Error('unexpected registry')
  const input=execFileSync('curl',['-q','-fsS','--max-time','30',resolved],{maxBuffer:32*1024*1024})
  if('sha512-'+createHash('sha512').update(input).digest('base64')!==integrity) throw Error('digest mismatch')
  mkdirSync(dest,{recursive:true})
  execFileSync('tar',['-xzf','-','--strip-components=1','-C',dest],{input})
}
JS
cp "$here/linux.mjs" "$run/runtime/probe.mjs"
chmod -R a+rX "$run/runtime"
docker run --rm --init --network none --read-only --memory=2200m --cpus=2 --pids-limit=220 \
  --cap-drop=ALL --cap-add=SETUID --cap-add=SETGID --cap-add=CHOWN --cap-add=KILL --cap-add=DAC_OVERRIDE \
  --security-opt=no-new-privileges --tmpfs /tmp:rw,exec,nosuid,nodev,size=256m,mode=1777 \
  --mount "type=bind,src=$run/runtime,dst=/runtime,readonly" "$image" timeout 80 node /runtime/probe.mjs
