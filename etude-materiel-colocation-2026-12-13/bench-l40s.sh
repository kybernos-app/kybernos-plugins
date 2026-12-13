#!/usr/bin/env bash
# Benchmark de densité FlashHead lite sur UNE carte L40S (Vast.ai), à lancer SUR l'instance.
#   1 flux seul, puis 2 flux simultanés sur la même carte.
# Relevés : vitesse x par flux (1.0 = temps réel live), utilisation GPU/VRAM, %CPU (encodeur x264 inclus).
# Entrées attendues : $INPUTS/miled.png et $INPUTS/fr.wav (~12 s). Sortie : lignes BENCH1 / BENCH2 en JSON.
set -uo pipefail

WORK="${WORK:-/workspace}"
MODELS="${MODELS:-$WORK/models}"
INPUTS="${INPUTS:-$WORK/inputs}"
export HF_HUB_ENABLE_HF_TRANSFER=0
mkdir -p "$WORK" "$MODELS" "$INPUTS"
cd "$WORK" || exit 1

echo "=== machine ==="
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader || true
echo "cpu: $(nproc) coeurs | $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2)"
free -g | head -2

echo "=== dépendances (première fois seulement) ==="
if [ ! -d "$WORK/.bench-deps-ok" ]; then
  apt-get update -qq && apt-get install -y -q libgl1 libglib2.0-0 ffmpeg >/dev/null 2>&1 || true
  pip install -q "numpy<2" opencv-python-headless==4.10.0.84 opencv-contrib-python==4.10.0.84 mediapipe==0.10.15 \
      "diffusers>=0.34.0" transformers==4.57.3 "tokenizers>=0.20.3" "accelerate>=1.8.1" "xfuser>=0.4.3,<0.5" \
      tqdm imageio easydict ftfy imageio-ffmpeg scikit-image loguru pyloudnorm decord librosa einops \
      "huggingface_hub[cli]" av 2>&1 | tail -2
  pip install -q "https://github.com/Dao-AILab/flash-attention/releases/download/v2.8.0.post2/flash_attn-2.8.0.post2+cu12torch2.7cxx11abiFALSE-cp311-cp311-linux_x86_64.whl" 2>&1 | tail -2 \
    || echo "[bench] flash-attn KO -> repli SDPA (vitesse sous-estimée, à signaler)"
  touch "$WORK/.bench-deps-ok"
fi

if [ ! -d "$WORK/SoulX-FlashHead" ]; then
  git clone -q --depth 1 https://github.com/Soul-AILab/SoulX-FlashHead.git || exit 1
fi
cd "$WORK/SoulX-FlashHead" || exit 1
export PYTHONPATH="$WORK/SoulX-FlashHead"

if [ ! -d "$MODELS/SoulX-FlashHead-1_3B" ]; then
  python3 - <<PY
from huggingface_hub import snapshot_download
snapshot_download("Soul-AILab/SoulX-FlashHead-1_3B", local_dir="$MODELS/SoulX-FlashHead-1_3B")
snapshot_download("facebook/wav2vec2-base-960h", local_dir="$MODELS/wav2vec2-base-960h")
print("poids téléchargés")
PY
fi

[ -f "$INPUTS/miled.png" ] && [ -f "$INPUTS/fr.wav" ] || { echo "[bench] entrées manquantes dans $INPUTS (miled.png, fr.wav)"; exit 1; }
DUR=$(python3 -c "import wave;w=wave.open('$INPUTS/fr.wav');print(round(w.getnframes()/w.getframerate(),2))")
echo "[bench] audio ${DUR}s"

# Échantillonneur GPU+CPU tant qu'un generate_video.py tourne : $1 = fichier log
sample() {
  local log="$1"
  : > "$log"
  while pgrep -f generate_video.py >/dev/null 2>&1; do
    echo "--- $(date +%T)" >> "$log"
    nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw --format=csv,noheader 2>/dev/null >> "$log"
    LC_ALL=C top -b -n 1 -o %CPU 2>/dev/null | head -12 | tail -n +7 >> "$log" || true
    sleep 2
  done
}

run_one() { # $1=label $2=sortie $3=log — un flux
  local cache="$WORK/inductor-$1"
  mkdir -p "$cache"
  local timer=()
  [ -x /usr/bin/time ] && timer=(/usr/bin/time -v)
  TORCHINDUCTOR_CACHE_DIR="$cache" TORCHINDUCTOR_FX_GRAPH_CACHE=1 TORCHINDUCTOR_AUTOGRAD_CACHE=1 \
  "${timer[@]}" python3 generate_video.py \
    --ckpt_dir "$MODELS/SoulX-FlashHead-1_3B" \
    --wav2vec_dir "$MODELS/wav2vec2-base-960h" \
    --model_type lite \
    --cond_image "$INPUTS/miled.png" \
    --audio_path "$INPUTS/fr.wav" \
    --audio_encode_mode stream \
    --save_file "$2" > "$3" 2>&1
  return $?
}

summarize() { # $1=label $2=log $3=secondes wall
  python3 - "$1" "$2" "$3" "$DUR" <<'PY'
import json, re, sys
label, logf, wall, dur = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
log = open(logf, errors="ignore").read()
ct = [float(x) for x in re.findall(r"cost time:\s*([0-9.]+)", log)]
steady = ct[2:] or ct
speed = (dur * len(steady) / len(ct)) / sum(steady) if ct and steady else 0
cpu = re.search(r"Percent of CPU this job got:\s*([0-9]+)", log)
mem = re.search(r"Maximum resident set size \(kbytes\):\s*([0-9]+)", log)
print("BENCH_" + label + " " + json.dumps({
    "wall_s": round(wall, 1), "audio_s": dur, "nb_chunks": len(ct),
    "chunk_times_s": ct, "speed_x": round(speed, 3),
    "cpu_pct_of_one_core_or_more": cpu.group(1) if cpu else "?",
    "rss_Go": round(int(mem.group(1)) / 1e6, 2) if mem else "?",
    "erreur": ("cost time" not in log),
}))
if "cost time" not in log:
    print(log[-2500:])
PY
}

echo "=== BENCH 1 flux ==="
T0=$SECONDS
run_one un "$WORK/out-1flux.mp4" "$WORK/bench1.log" &
R1=$!
sample "$WORK/gpu-1flux.log" &
S1=$!
wait "$R1"; RC1=$?
sleep 3; kill "$S1" 2>/dev/null || true
W1=$((SECONDS - T0))
echo "[bench] code retour 1 flux=$RC1 ; GPU/CPU 1 flux :"; head -30 "$WORK/gpu-1flux.log" 2>/dev/null || true
summarize 1 "$WORK/bench1.log" "$W1"

echo "=== BENCH 2 flux simultanés (même carte) ==="
T0=$SECONDS
run_one deuxA "$WORK/out-2flux-a.mp4" "$WORK/bench2a.log" &
PA=$!
run_one deuxB "$WORK/out-2flux-b.mp4" "$WORK/bench2b.log" &
PB=$!
sample "$WORK/gpu-2flux.log" &
PS=$!
wait "$PA"; RA=$?
wait "$PB"; RB=$?
sleep 3; kill "$PS" 2>/dev/null || true
W2=$((SECONDS - T0))
echo "[bench] codes retour A=$RA B=$RB wall_total=${W2}s"
summarize 2A "$WORK/bench2a.log" "$W2"
summarize 2B "$WORK/bench2b.log" "$W2"
echo "[bench] échantillons GPU (2 flux) :"
head -40 "$WORK/gpu-2flux.log" 2>/dev/null || true
echo "[bench] terminé. Logs : $WORK/bench1.log bench2a.log bench2b.log gpu-1flux.log gpu-2flux.log"
