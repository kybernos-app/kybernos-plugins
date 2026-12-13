#!/usr/bin/env bash
# Bench LIVE (face_card.py reel : inference lite + encodeur libx264 par chunk)
# sur RTX 4060 Ti 16 Go. Phase 1 : 1 flux. Phase 2 : 2 flux simultanes (2 process).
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
    || echo "[live] flash-attn KO -> repli SDPA (vitesse sous-estimee, a signaler)"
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

[ -f "$WORK/live_bench_worker.py" ] && [ -f "$WORK/face_card.py" ] || { echo "[live] worker/face_card manquants dans $WORK"; exit 1; }
[ -f "$INPUTS/miled.png" ] && [ -f "$INPUTS/fr.wav" ] || { echo "[live] entrees manquantes dans $INPUTS"; exit 1; }

# dirs modeles par process (symlinks poids + inductor separe par process)
make_mdir() {
  local d="$1"
  mkdir -p "$d"
  ln -sfn "$MODELS/SoulX-FlashHead-1_3B" "$d/SoulX-FlashHead-1_3B"
  ln -sfn "$MODELS/wav2vec2-base-960h" "$d/wav2vec2-base-960h"
}

run_worker() { # $1=label $2=log $3=models_dir
  TORCHINDUCTOR_FX_GRAPH_CACHE=1 TORCHINDUCTOR_AUTOGRAD_CACHE=1 \
  python3 "$WORK/live_bench_worker.py" "$1" "$3" "$SRC" "$INPUTS/miled.png" "$INPUTS/fr.wav" > "$2" 2>&1
}

sample_gpu() { # $1=log : echantillonne tant qu'un worker tourne
  : > "$1"
  while pgrep -f live_bench_worker.py >/dev/null 2>&1; do
    echo "--- $(date +%T)" >> "$1"
    nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw --format=csv,noheader 2>/dev/null >> "$1"
    sleep 2
  done
}

echo "=== LIVE phase 1 : 1 flux ==="
make_mdir "$WORK/models-p1"
T0=$SECONDS
run_worker "live1" "$WORK/live1.log" "$WORK/models-p1" &
P1=$!
sample_gpu "$WORK/gpu-live1.log" &
PS=$!
wait "$P1"; R1=$?
sleep 2; kill "$PS" 2>/dev/null || true
echo "[live] phase1 retour=$R1 wall=$((SECONDS-T0))s"
grep SUMMARY "$WORK/live1.log" || tail -20 "$WORK/live1.log"

echo "=== LIVE phase 2 : 2 flux simultanes ==="
make_mdir "$WORK/models-p2a"
make_mdir "$WORK/models-p2b"
T0=$SECONDS
run_worker "live2A" "$WORK/live2a.log" "$WORK/models-p2a" &
PA=$!
run_worker "live2B" "$WORK/live2b.log" "$WORK/models-p2b" &
PB=$!
sample_gpu "$WORK/gpu-live2.log" &
PS=$!
wait "$PA"; RA=$?
wait "$PB"; RB=$?
sleep 2; kill "$PS" 2>/dev/null || true
echo "[live] phase2 retours=$RA/$RB wall=$((SECONDS-T0))s"
grep SUMMARY "$WORK/live2a.log" || tail -20 "$WORK/live2a.log"
grep SUMMARY "$WORK/live2b.log" || tail -20 "$WORK/live2b.log"
echo "[live] termine. Logs : live1.log live2a.log live2b.log gpu-live1.log gpu-live2.log"
