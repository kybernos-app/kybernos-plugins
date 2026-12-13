#!/usr/bin/env bash
# Bench LIVE sur profil "serveur classique" : RTX 4060 Ti bridee par cgroup
# (8 coeurs + RAM plafonnee). Etape A : 1 flux a 16 Go (24 Go si echec).
# Etape B : 2 flux a 32 Go. Compare a la baseline non bridee (x1,109 1 flux).
# A lancer SUR l'instance, apres copie de live_bench_worker.py et face_card.py
# dans /workspace, et des entrees dans /workspace/inputs.
set -uo pipefail
export HF_HUB_ENABLE_HF_TRANSFER=0
WORK="${WORK:-/workspace}"
MODELS="${MODELS:-$WORK/models}"
INPUTS="${INPUTS:-$WORK/inputs}"
SRC="$WORK/SoulX-FlashHead"
mkdir -p "$WORK" "$MODELS" "$INPUTS"
cd "$WORK" || exit 1
CGROOT="/sys/fs/cgroup"
NCPU_CAP="${NCPU_CAP:-8}"

echo "=== machine ==="
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader || true
echo "cpu nproc: $(nproc) | $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2)"
free -g | head -2

echo "=== dependances (premiere fois) ==="
if [ ! -d "$WORK/.live-deps-ok" ]; then
  apt-get update -qq && apt-get install -y -q libgl1 libglib2.0-0 ffmpeg >/dev/null 2>&1 || true
  pip install -q "numpy<2" opencv-python-headless==4.10.0.84 opencv-contrib-python==4.10.0.84 mediapipe==0.10.15 \
      "diffusers>=0.34.0" transformers==4.57.3 "tokenizers>=0.20.3" "accelerate>=1.8.1" "xfuser>=0.4.3,<0.5" \
      tqdm imageio easydict ftfy imageio-ffmpeg scikit-image loguru pyloudnorm decord librosa einops \
      "huggingface_hub[cli]" av fastapi 2>&1 | tail -2
  pip install -q "https://github.com/Dao-AILab/flash-attention/releases/download/v2.8.0.post2/flash_attn-2.8.0.post2+cu12torch2.7cxx11abiFALSE-cp311-cp311-linux_x86_64.whl" 2>&1 | tail -2 \
    || echo "[classique] flash-attn KO -> repli SDPA (vitesse sous-estimee, a signaler)"
  touch "$WORK/.live-deps-ok"
fi

if [ ! -d "$SRC" ]; then
  git clone -q --depth 1 https://github.com/Soul-AILab/SoulX-FlashHead.git || exit 1
fi

if [ ! -d "$MODELS/SoulX-FlashHead-1_3B" ]; then
  python3 - <<PY
from huggingface_hub import snapshot_download
snapshot_download("Soul-AILab/SoulX-FlashHead-1_3B", local_dir="$MODELS/SoulX-FlashHead-1_3B")
snapshot_download("facebook/wav2vec2-base-960h", local_dir="$MODELS/wav2vec2-base-960h")
print("poids telecharges")
PY
fi

[ -f "$WORK/live_bench_worker.py" ] && [ -f "$WORK/face_card.py" ] || { echo "[classique] worker/face_card manquants dans $WORK"; exit 1; }
[ -f "$INPUTS/miled.png" ] && [ -f "$INPUTS/fr.wav" ] || { echo "[classique] entrees manquantes dans $INPUTS"; exit 1; }

make_mdir() {
  local d="$1"
  mkdir -p "$d"
  ln -sfn "$MODELS/SoulX-FlashHead-1_3B" "$d/SoulX-FlashHead-1_3B"
  ln -sfn "$MODELS/wav2vec2-base-960h" "$d/wav2vec2-base-960h"
}

# --- bridage cgroup v2 (repli taskset si cgroup non inscriptible) ---
CAP_MODE="taskset"
setup_cap() { # $1=groupe $2=memoire_max_octets
  local g="$CGROOT/$1"
  mkdir -p "$g" 2>/dev/null || return 1
  echo "$2" > "$g/memory.max" 2>/dev/null || return 1
  echo 0 > "$g/memory.swap.max" 2>/dev/null || true
  echo "$((NCPU_CAP * 100000)) 100000" > "$g/cpu.max" 2>/dev/null || return 1
  CAP_MODE="cgroup"
}
cap_stats() { # $1=groupe $2=prefixe log
  local g="$CGROOT/$1"
  [ "$CAP_MODE" = "cgroup" ] && [ -d "$g" ] || { echo "[$2] CAP_MODE=$CAP_MODE (pas de stats cgroup)"; return; }
  echo "[$2] memory.peak=$(cat "$g/memory.peak" 2>/dev/null) memory.max=$(cat "$g/memory.max" 2>/dev/null)"
  echo "[$2] memory.events: $(tr '\n' ' ' < "$g/memory.events" 2>/dev/null)"
}
run_capped() { # $1=groupe, le reste = commande ; stdout/stderr deja rediriges
  local g="$1"; shift
  if [ "$CAP_MODE" = "cgroup" ]; then
    ( echo $$ > "$CGROOT/$g/cgroup.procs" 2>/dev/null; exec "$@" )
  else
    taskset -c "0-$((NCPU_CAP - 1))" "$@"
  fi
}

run_worker_capped() { # $1=label $2=log $3=models_dir $4=groupe
  TORCHINDUCTOR_FX_GRAPH_CACHE=1 TORCHINDUCTOR_AUTOGRAD_CACHE=1 \
  run_capped "$4" python3 "$WORK/live_bench_worker.py" "$1" "$3" "$SRC" "$INPUTS/miled.png" "$INPUTS/fr.wav" > "$2" 2>&1
}

sample_gpu() { # $1=log
  : > "$1"
  while pgrep -f live_bench_worker.py >/dev/null 2>&1; do
    echo "--- $(date +%T)" >> "$1"
    nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw --format=csv,noheader 2>/dev/null >> "$1"
    sleep 2
  done
}

min_x() { # $1=log -> min realtime_x du SUMMARY (0 si absent)
  python3 - "$1" <<'PY'
import json, sys
best = 0.0
for line in open(sys.argv[1], errors="ignore"):
    if line.startswith("SUMMARY "):
        best = json.loads(line[8:]).get("steady_min_realtime_x", 0)
print(best)
PY
}
GB=1073741824

# ============ Etape A : 1 flux, 8 coeurs, 16 Go (24 Go si echec) ============
echo "=== A1 : 1 flux, ${NCPU_CAP} coeurs, 16 Go ==="
make_mdir "$WORK/models-p1"
setup_cap "liveA1" $((16 * GB)) || echo "[A1] cgroup KO -> repli taskset ${NCPU_CAP} coeurs, RAM non plafonnee"
T0=$SECONDS
run_worker_capped "cap1-16G" "$WORK/cap1-16g.log" "$WORK/models-p1" "liveA1" &
PA=$!
sample_gpu "$WORK/gpu-cap1-16g.log" & PS=$!
wait "$PA"; RA=$?
sleep 2; kill "$PS" 2>/dev/null || true
cap_stats "liveA1" "A1"
echo "[A1] retour=$RA wall=$((SECONDS-T0))s min_x=$(min_x "$WORK/cap1-16g.log")"
grep SUMMARY "$WORK/cap1-16g.log" || tail -20 "$WORK/cap1-16g.log"

A_OK=0
[ "$RA" -eq 0 ] && python3 -c "import sys; sys.exit(0 if float(sys.argv[1]) >= 1.05 else 1)" "$(min_x "$WORK/cap1-16g.log")" && A_OK=1
if [ "$A_OK" -ne 1 ]; then
  echo "=== A2 : 1 flux, ${NCPU_CAP} coeurs, 24 Go (A1 insuffisant) ==="
  setup_cap "liveA2" $((24 * GB)) || echo "[A2] cgroup KO -> repli taskset"
  T0=$SECONDS
  run_worker_capped "cap1-24G" "$WORK/cap1-24g.log" "$WORK/models-p1" "liveA2" &
  PA=$!
  sample_gpu "$WORK/gpu-cap1-24g.log" & PS=$!
  wait "$PA"; RA=$?
  sleep 2; kill "$PS" 2>/dev/null || true
  cap_stats "liveA2" "A2"
  echo "[A2] retour=$RA wall=$((SECONDS-T0))s min_x=$(min_x "$WORK/cap1-24g.log")"
  grep SUMMARY "$WORK/cap1-24g.log" || tail -20 "$WORK/cap1-24g.log"
else
  echo "[A] 16 Go OK : pas de run 24 Go."
fi

# ============ Etape B : 2 flux, 8 coeurs, 32 Go (total serveur) ============
echo "=== B : 2 flux simultanes, ${NCPU_CAP} coeurs, 32 Go ==="
make_mdir "$WORK/models-p2a"
make_mdir "$WORK/models-p2b"
setup_cap "liveB" $((32 * GB)) || echo "[B] cgroup KO -> repli taskset"
T0=$SECONDS
run_worker_capped "cap2A-32G" "$WORK/cap2a-32g.log" "$WORK/models-p2a" "liveB" &
PA=$!
run_worker_capped "cap2B-32G" "$WORK/cap2b-32g.log" "$WORK/models-p2b" "liveB" &
PB=$!
sample_gpu "$WORK/gpu-cap2-32g.log" & PS=$!
wait "$PA"; RA=$?
wait "$PB"; RB=$?
sleep 2; kill "$PS" 2>/dev/null || true
cap_stats "liveB" "B"
echo "[B] retours=$RA/$RB wall=$((SECONDS-T0))s"
grep SUMMARY "$WORK/cap2a-32g.log" || tail -20 "$WORK/cap2a-32g.log"
grep SUMMARY "$WORK/cap2b-32g.log" || tail -20 "$WORK/cap2b-32g.log"
echo "[classique] termine. Logs : cap1-16g.log cap1-24g.log cap2a-32g.log cap2b-32g.log gpu-cap*.log"
