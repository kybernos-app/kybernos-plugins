# Cartes GPU à cibler — liste d'achat opportuniste pour la colocation

Date : 2026-12-13 · Objectif : servir plusieurs utilisateurs vidéo simultanés (cible 10),
avec des cartes toujours chaudes (aucune attente de démarrage), en achetant dès que la facture
Modal devient conséquente et soutenue (seuil ≈ 1 200 $/mois sur 2 mois, voir l'étude).

## Le type de carte à cibler

**Carte professionnelle/datacenter NVIDIA, 48 Go de VRAM ECC ou plus, format serveur PCIe,
avec encodeur vidéo matériel (NVENC) de préférence.**

Pourquoi ces critères, pour vos appels vidéo FlashHead (512×512, 25 fps, encodage H.264) :

- **48 Go** : de la place pour le modèle, ses caches, et un jour 2 flux par carte si le benchmark le valide.
- **ECC** : erreurs mémoire corrigées — indispensable en service qui tourne 24/7.
- **NVENC** : l'encodage vidéo se fait sur la carte, pas sur le CPU. C'est ce qui permet de servir
  plusieurs flux par nœud sans saturer les cœurs CPU.
- **Format serveur passif/blower** : refroidissement compatible avec un rack dense en colocation.
- **Ampere, Ada ou Hopper** : compatibles avec flash-attention (votre stack PyTorch actuel).

## La liste, par ordre de priorité

| Priorité | Type de carte | VRAM | NVENC | Prix EU relevé (13-12-2026) | **Acheter si ≤** | Rôle |
|---|---|---|---|---:|---:|---|
| 🥇 1 | **NVIDIA A40** (reconditionnée entreprise) | 48 Go ECC | Oui | 4 999 € HT (−29 %, garantie 1 an, 40 en stock) | **4 000 € HT** | **La cible n°1 en opportunité** : le moins cher par utilisateur simultané, déjà en promotion. |
| 🥇 2 | **NVIDIA L40S** (neuve) | 48 Go ECC | Oui (×3) | dès 6 767 € HT | **6 500 € HT** | La référence production : la plus rapide, 3 encodeurs, passive rack. Cible des neufs. |
| 🥉 3 | **NVIDIA RTX A6000** | 48 Go ECC | Oui | 4 200–5 042 € HT | **3 500 € HT** (occasion) | La valeur sûre, très disponible en occasion EU. |
| 4 | **NVIDIA A100 80 Go PCIe** (occasion testée) | 80 Go HBM2e | **Non** | 5 179 € HT (garantie 18 mois vu) | **5 200 € HT** | Polyvalente (tous vos usages GPU, MIG pour partitionner) — mais encodage x264 sur CPU, donc gros CPU requis par nœud. |
| 5 | **NVIDIA RTX 6000 Ada** | 48 Go ECC | Oui | 8 532 € HT | **6 800 € HT** | Premium : uniquement si gros rabais, sinon les L40S font mieux pour moins cher. |
| 6 | **NVIDIA L4** | 24 Go | Oui | 3 185 € HT (333 en stock) | **2 800 € HT** | Carte chaude d'appoint à très bas coût (72 W) — **seulement si le benchmark FlashHead tient le temps réel dessus**. |

## À ne pas cibler

- **CMP 170HX** : carte de minage, 8 Go, NVENC désactivé, PCIe bridé. Le piège à rabais.
- **A800** : A100 pour le marché chinois, produit retiré, filière/garantie EU douteuses.
- **RTX 4090 / cartes GeForce** en production : licence NVIDIA restrictive en datacenter — test interne uniquement.
- **Moins de 24 Go** (T4, A4000…) : trop juste pour durer.
- **H100** : surdimensionnée pour FlashHead lite à 1 flux/carte ; devient intéressante sous
  ~16 000 € HT **si** un benchmark valide plusieurs flux par carte (voir `offres-h100-eu.md`,
  offres PCIe dès 9 664 € HT relevées le 13-12-2026).
- **Intel Arc Pro B60 / B65 / B70 (ASRock Creator)** : **non, pas en l'état** — et la raison
  n'est pas « ce n'est pas CUDA ». C'est `xfuser`, le seul import dur de FlashHead : il connaît
  CUDA, ROCm, MUSA, MPS et NPU Ascend, **mais pas XPU**. Sur Intel, `import xfuser` lève
  `NotImplementedError`, et le module d'attention de FlashHead ne se charge pas. Corriger demande
  de patcher `xfuser/envs.py` et les appels `torch.cuda.*` — 1 à 2 jours, contre **zéro** pour
  l'AMD R9700 (support RDNA4 explicite). Voir le détail ci-dessous.
- **GPU modifiés à mémoire doublée** (ex. « RTX 4080 32 Go », « RTX 2080 Ti 22 Go ») : ce ne sont
  pas des produits NVIDIA. Ce sont des cartes de récupération chinoise dont les puces mémoire ont
  été remplacées ou ajoutées (Guru3D, 12-08-2026). Pas de garantie constructeur, BIOS bricolé,
  pas d'ECC, refroidissement axial inadapté au rack, connecteur 12VHPWR. **Techniquement capable,
  professionnellement non** — carte de labo uniquement.

## Cas à part : AMD Radeon AI PRO R9700 32 Go (2 400 €) — VÉRIFIÉ LE 13-12-2026

**Verdict : très probablement compatible. Seul obstacle restant : l'absence d'ECC.**

J'ai audité le code et lancé deux sondes réelles sur Modal. Ce qui bloquait en théorie ne bloque pas :

| Obstacle supposé | Réalité mesurée |
|---|---|
| `flash-attn` obligatoire | **Optionnel.** `flash_head_model.py:29-62` a 5 chemins : flash3 → flash2 → sage → SDPA natif. Sans flash-attn, repli sur `F.scaled_dot_product_attention`, qui tourne sur ROCm. |
| `xformers` incompatible | **Jamais importé.** Aucun `import xformers` dans le code — il est installé dans l'image mais inutilisé. |
| `xfuser` CUDA uniquement | **Supporte RDNA4 explicitement.** `xfuser/envs.py` teste `gfx1200`/`gfx1201` (le R9700 est gfx1201) et active AITER dessus. |
| NCCL requis | **Jamais touché à world_size=1.** `get_parallel_degree(1, n)` → (1,1), donc `dist.init_process_group("nccl")` est sauté. Mesuré : `get_device()` rend `cuda` sans erreur. |
| `fp8_gemm` CUDA | **Désactivé par défaut**, derrière `FLASHHEAD_LOSSY_ACCEL`. |

Preuve matérielle : l'import de `xfuser` sur un conteneur sans GPU échoue avec
`No Accelerators(AMD/NV/MTT GPU, AMD MI instinct accelerators) available` — **le message
lui-même atteste que le support AMD est compilé dans la bibliothèque.**

Ce qui reste :

- **Pas d'ECC.** Le seul vrai obstacle pour du 24/7 en production.
- **Performances non mesurées** sans flash-attn (SDPA est plus lent ; AITER sur RDNA4 pourrait compenser).
- 32 Go au lieu de 48, et ~95 TFLOPS FP16 contre ~150 pour l'A40.

**Recommandation : pilote, pas déploiement.** Une carte achetée chez un revendeur avec retour sous
14 jours (LDLC, Materiel.net) : on teste FlashHead dessus, on garde si ça tient le temps réel, on
renvoie sinon. Coût réel du test : les frais de retour.

⚠️ Rappel : **le code encode aujourd'hui en `libx264` sur le CPU**, pas en NVENC. Aucune carte
n'apporte donc d'encodage matériel tant que le code n'est pas modifié.

## Intel Arc Pro B60 / B65 / B70 (ASRock Creator) — analyse du 13-12-2026

| | B60 24 Go | B65 32 Go | **B70 32 Go** |
|---|---|---|---|
| Xe-cores | 20 | 20 (2560 cœurs) | **32 (4096 cœurs)** |
| Bande passante | 456 Go/s | **608 Go/s** | **608 Go/s** |
| TOPS INT8 | 197 | ~197–230 | **367** |
| PCIe | 5.0 **×8** | 5.0 ×16 | 5.0 ×16 |
| TDP | 200 W | ~250 W | ~250–300 W |

Sources : [Intel B-Series](https://www.intel.com/content/www/us/en/products/details/discrete-gpus/arc/workstations/b-series.html) ·
[fiche B65](https://videocardz.net/asrock-arc-pro-b65-32gb-creator)

### Ce qui passe

| Élément | État |
|---|---|
| `flash-attn` | ✅ Optionnel — repli SDPA, supporté en XPU depuis PyTorch 2.5 |
| `xformers` | ✅ Jamais importé |
| `fp8_gemm` | ✅ Désactivé par défaut |
| Poids, VAE, wav2vec | ✅ PyTorch XPU standard |

### Ce qui bloque

| Élément | État |
|---|---|
| **`xfuser`** | ❌ **Aucune branche XPU.** `envs.py` ne teste que `_is_cuda`, `_is_hip`, `_is_musa`, `_is_mps`, `_is_npu`. `import xfuser` lève `NotImplementedError` sur Intel. |
| `torch.cuda.synchronize()` (`face_card.py:104`) | ❌ À remplacer par `torch.xpu.synchronize()` |
| `import torch.cuda.amp` (`flash_head_model.py:8`) | ⚠️ Importable mais inopérant — passer à `torch.amp.autocast("xpu")` |
| `triton` (`wan/modules/conv_fp16.py`) | ⚠️ Nécessite le fork Intel `intel-xpu-backend-for-triton` |

### Verdict

**Non pour l'instant.** Le portage est faisable — 1 à 2 jours — mais il n'a **aucun avantage
sur l'AMD R9700**, qui coûte le même ordre de prix, offre le même 32 Go, et dont la pile est
déjà reconnue par `xfuser` sans une ligne de code à écrire.

**Si l'Intel devient très bon marché**, la B70 (367 TOPS, 608 Go/s, ×16) est la seule des trois
qui mérite un test — pas la B60 (×8, 24 Go, 197 TOPS).
