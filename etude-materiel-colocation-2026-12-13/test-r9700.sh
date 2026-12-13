#!/usr/bin/env bash
# Test de compatibilité FlashHead sur AMD RDNA4 (R9700), à lancer SUR une instance Vast.ai
# en image ROCm/PyTorch. But : savoir en ~10 minutes si la pile tient, puis mesurer le temps réel.
#
#   bash test-r9700.sh          # niveau 1 : compatibilité (rapide)
#   bash test-r9700.sh full     # niveau 2 : poids + mesure du speed x
#
# Résultat attendu au niveau 1 : gfx1201 détecté, torch.version.hip non nul,
# et « xfuser OK » + « flash_head_model OK ».
set -uo pipefail

MODE="${1:-quick}"

echo "=== 1. GPU ==============================================="
(command -v rocminfo >/dev/null && rocminfo | grep -m1 -oE 'gfx[0-9a-z]+') || echo "rocminfo absent"
python3 - <<'PY'
try:
    import torch
    print("torch      :", torch.__version__)
    print("hip        :", torch.version.hip)
    print("cuda dispo :", torch.cuda.is_available())
    if torch.cuda.is_available():
        print("device     :", torch.cuda.get_device_name(0))
        p = torch.cuda.get_device_properties(0)
        print("vram Go    :", round(p.total_memory / 1e9, 1))
        print("arch       :", getattr(p, "gcnArchName", "?"))
except Exception as e:
    print("torch FAIL :", type(e).__name__, e)
PY

echo
echo "=== 2. dépendances (peut prendre quelques minutes) ======"
pip install -q einops "diffusers>=0.34.0" "transformers==4.57.3" \
    "accelerate>=1.8.1" loguru safetensors omegaconf numpy 2>&1 | tail -2
pip install -q "xfuser>=0.4.3,<0.5" 2>&1 | tail -2

echo
echo "=== 3. code FlashHead ==================================="
WORK="${WORK:-/workspace}"
mkdir -p "$WORK" 2>/dev/null || WORK="$HOME"
cd "$WORK" || exit 1
if [ ! -d SoulX-FlashHead ]; then
    git clone -q --depth 1 https://github.com/Soul-AILab/SoulX-FlashHead.git || {
        echo "clone impossible — dépose le dépôt à la main dans $WORK/SoulX-FlashHead"; exit 1; }
fi
cd SoulX-FlashHead || exit 1
echo "dépôt : $(pwd)"

echo
echo "=== 4. imports critiques ================================"
python3 - <<'PY'
import importlib, sys, traceback, glob
sys.path.insert(0, ".")

def probe(label, fn):
    try:
        r = fn()
        print(f"{label:34} OK   {r}")
        return True
    except Exception as e:
        print(f"{label:34} FAIL {type(e).__name__}: {str(e)[:220]}")
        return False

probe("xfuser", lambda: importlib.import_module("xfuser").__name__)
probe("xfuser.core.distributed", lambda: importlib.import_module("xfuser.core.distributed").__name__)
probe("xfuser.core.long_ctx_attention", lambda: importlib.import_module("xfuser.core.long_ctx_attention").__name__)

def model():
    import importlib.util
    hits = glob.glob("**/modules/flash_head_model.py", recursive=True)
    if not hits:
        raise FileNotFoundError("flash_head_model.py introuvable")
    spec = importlib.util.spec_from_file_location("fh_model", hits[0])
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return (f"flash3={m.FLASH_ATTN_3_AVAILABLE} flash2={m.FLASH_ATTN_2_AVAILABLE} "
            f"sage={m.SAGE_ATTN_AVAILABLE}")

probe("flash_head_model", model)

def usp():
    import importlib.util
    hits = glob.glob("**/distributed/usp_device.py", recursive=True)
    spec = importlib.util.spec_from_file_location("fh_usp", hits[0])
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    u, r = m.get_parallel_degree(1, 12)
    return f"world_size=1 -> ulysses={u} ring={r}, device={m.get_device(u, r)}"

probe("usp_device / get_device", usp)
PY

if [ "$MODE" != "full" ]; then
    echo
    echo "=== Niveau 1 terminé. Si tout est OK, relance : bash test-r9700.sh full"
    exit 0
fi

echo
echo "=== 5. poids + mesure temps réel ======================="
if [ -x ./inference_script_single_gpu_lite.sh ]; then
    echo "lancement du script amont (télécharge les poids : ~3 Go)"
    /usr/bin/time -v bash ./inference_script_single_gpu_lite.sh 2>&1 | tail -40
else
    echo "script amont absent — lancer l'inférence à la main (voir README)"
fi

echo
echo "=== 6. charge CPU de l'encodeur x264 ==================="
echo "Pendant que l'inférence tourne, exécuter dans un autre terminal :"
echo "  top -b -n 1 | head -20            # regarder le %CPU du processus python"
echo "  nproc                             # nombre de cœurs disponibles"
