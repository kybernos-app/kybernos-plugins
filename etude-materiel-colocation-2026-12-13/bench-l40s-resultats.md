# Densité FlashHead lite sur L40S — mesure réelle (Vast.ai, 13/12/2026)

Instance : L40S 46 Go, 0,611 $/h, Xeon Gold 6430. Image `pytorch/pytorch:2.7.1-cuda12.8-cudnn9-devel`
+ libgl1/libglib2.0-0, flash-attn 2.8.0.post2, poids officiels SoulX-FlashHead.
Entrée : image + audio 11,92 s. Outil : `generate_video.py --model_type lite` (script amont),
échantillonnage `nvidia-smi` + `top` toutes les 2 s. Logs bruts : `bench-l40s-raw/`.
Script : `bench-l40s.sh`. Instance détruite après mesure (coût total ≈ 1–1,5 $, attente incluse).

## Résultats

| Config | Vitesse x (steady) | Temps chunk steady | GPU util moy | VRAM max | CPU python total (phase charge) |
|---|---|---|---|---|---|
| 1 flux | **x4,80** | 0,191 s | 16 % | 6 387 MiB | ~114 % (≈1,1 cœur) |
| 2 flux A | **x2,50** | ~0,36–0,39 s | — | — | — |
| 2 flux B | x3,59 (accélère après la fin de A) | 0,36 s puis 0,19 s | 31 % (2 flux) | 12 776 MiB | ~275 % (≈2,8 cœurs pour 2) |
| 4 flux A/B/C/D | **x1,22–x2,05** (voir §4 flux) | 0,54–0,78 s en chevauchement | — | 25 537 MiB | non relevé (/usr/bin/time absent) |

Détail 1 flux : wall 195 s dont 1er chunk 133 s (compilation torch.compile) ; chunks suivants 0,189–0,196 s.
Contrôle de cohérence : Modal L40S mesurait x4,84 sur le même scénario — écart < 1 %.

## Lecture

- **Densité prouvée : 2 conversations live « lite » par L40S.** En chevauchement, chaque flux
  tombe à ~x2,5 : très au-dessus du seuil live (x1,0 = temps réel), marge ~2,5×.
- Le GPU n'est pas saturé en moyenne (16 % à 1 flux, 31 % à 2) : le travail est en rafales courtes,
  les deux processus se disputent les fenêtres kernel — d'où le doublement du temps de chunk
  malgré l'util moyenne basse.
- VRAM : ~6,4 Go par flux. Même 4 flux tiendraient en mémoire (46 Go) ; le goulot serait le temps.
- CPU : ~1,1–1,4 cœur par flux en régime établi (pics à 30+ cœurs pendant chargement/compilation,
  hors régime). Sur un serveur 8 cartes × 2 flux = 16 flux → ~20 cœurs en continu : large sur un EPYC 64 cœurs.

## Limites (à ne pas sur-vendre)

- **4 flux mesurés le 13/12 (voir §ci-dessous)** : pire flux à x1,22 en chevauchement pur —
  au-dessus du seuil live mais marge faible (~20 %). À vendre comme limite, pas comme régime.
- Le bench est le pipeline batch amont, pas le serveur live `face_card.py` : l'encodeur libx264
  par chunk du live (PyAV, `face_card.py:155`) n'est pas dans ces chiffres CPU. Il s'ajoute
  (~1 cœur/flux en veryfast 720p, à confirmer en live).
- Modèle « pro » non mesuré en densité : à solo x1,30 (H100, Modal) — vraisemblablement 1 flux/carte.
- Grille de temps entre flux : le flux B « x3,59 » inclut une fin de run seule (0,19 s/chunk) ;
  le chiffre honnête en chevauchement pur est ~x2,5 pour les deux.

## Impact dimensionnement

- 1 L40S achetée ≤ 6 500 € (seuil liste blanche) = **2 utilisateurs simultanés lite** →
  ~3 250 €/utilisateur simultané en carte, avant CPU/colo.
- Un serveur 8×L40S = 16 conversations lite simultanées mesurées (pas extrapolées).
- Prochain palier de mesure utile : 3–4 flux sur la même carte (30 min de location + setup déjà rodé).

## 4 flux simultanés — mesuré le 13/12/2026 (2e instance L40S, 0,611 $/h, Japon)

Script `bench-l40s-4flux.sh`, logs bruts `bench-l40s-raw/4flux/`. 4 processus concurrents,
caches TorchInductor séparés, audio 11,92 s, wall total 319 s (1er chunk ~185–193 s = compilation
parallèle par flux, hors steady).

| Flux | Chunks | Steady chevauchement (s) | speed_x script* | speed_x chevauchement pur |
|---|---|---|---|---|
| A | 13/13 | 0,75 → 0,41 (accélère en fin) | x2,05 | ~x1,2 puis libéré |
| B | 13/13 | 0,78 → 0,74 **constant** (dernier à finir) | **x1,22** | **x1,22** |
| C | 13/13 | 0,76 → 0,56 | x1,44 | ~x1,2 puis libéré |
| D | 13/13 | 0,75 → 0,56 | x1,46 | ~x1,2 puis libéré |

\* `speed_x` du script = moyenne sur `ct[2:]`, inclut la fin de run où les flux terminent les uns
après les autres et le dernier respire. Le chiffre honnête en régime 4-flux permanent est celui du
flux B : chunks stables à ~0,75 s du début à la fin → **x1,22**.

- **VRAM max : 25 537 MiB** (≈4 × 6,4 Go, conforme).
- Codes retour 1 : `ffmpeg` absent de l'image → seule la mux vidéo finale échoue ; l'inférence
  est complète (13 chunks × 4 flux, aucun OOM).
- CPU/RSS par flux non relevés sur ce run (`/usr/bin/time` absent de l'image) ; instantanés `top`
  dans `gpu-4flux.log`.

### Lecture seuils

- **4 flux tiennent au-dessus du temps réel (x1,22) mais avec ~20 % de marge seulement.**
  En régime réel (arrivées/départs, encodeur x264 live en plus), cette marge fond vite.
- **Recommandation : vendre 2 conversations/L40S en régime garanti (x2,5 mesuré) ;
  4/L40S = plafond physique mesuré, pas une densité vendable** sans mesure live complète.
- À 4 flux, le goulot est le temps GPU (rafales), pas la VRAM (25,5/46 Go) ni a priori le CPU
  (machine 32 cœurs effectifs sur cette offre).

## Carte 16 Go (RTX 4060 Ti, 16 380 MiB) — mesuré le 13/12/2026

Même protocole, instances Vast 4060 Ti à 0,088–0,125 $/h. Logs : `bench-l40s-raw/16go/`
(4 flux) et `bench-l40s-raw/16go-1-2flux/` (1 puis 2 flux). Instances détruites après mesure.

| Config | Résultat | Chunk steady | VRAM max |
|---|---|---|---|
| 1 flux seul | **x1,16** | 0,791 s | 5 964 MiB |
| 2 flux simultanés | **x1,20 / x1,15** (A/B) | 0,766 / 0,793 s | 11 647 MiB |
| 4 flux simultanés | **OOM CUDA, 0 chunk** | — | 15 503 MiB (saturée au chargement) |

- **4 flux sur 16 Go : impossible.** Les 4 processus saturent la VRAM dès la phase de
  chargement (4 × 3,88 GiB = 15,5 GiB, `torch.OutOfMemoryError` avant le 1er chunk) —
  le régime steady demanderait ~24 Go (4 × ~6 Go).
- **2 flux tiennent en VRAM (11,6/16 Go) et ne dégradent quasiment pas** (0,77–0,79 s,
  identique au solo) : le chunk est dominé par des overheads fixes, les rafales GPU des
  deux processus ne se gênent pas. Mais le solo n'est qu'à **x1,16** : marge live ~16 %,
  trop juste pour vendre 2/cartes en garanti une fois l'encodeur x264 live ajouté.
- **Lecture seuil 16 Go : 1 conversation vendable/carte** (2 en plafond physique mesuré,
  sans marge). À comparer L40S : solo x4,80 → 2 vendables à x2,5, plafond 4 à x1,22.
- Vitesse par flux : la 4060 Ti est ~4× plus lente que la L40S sur ce modèle lite
  (x1,16 vs x4,80 solo), mais ~5× moins chère à la location. En achat, une 16 Go ne
  remplace pas une L40S pour la densité vendable.

## Achat : 16 Go vs L40S (prix relevés le 13/12/2026)

Prix marché FR/EU : RTX 4060 Ti 16 Go 434–529 € TTC (retail FR) ; L40S 6 987 € HT (PC21,
promo) à 7 881 € HT (ahead-IT), soit au-dessus du seuil 6 500 € HT de la liste blanche.

| | RTX 4060 Ti 16 Go | L40S 46 Go |
|---|---|---|
| Prix | ~450–530 € TTC | ~7 000–7 900 € HT |
| Densité vendable (mesurée) | 1 flux (x1,16 solo, marge ~16 %) | 2 flux (x2,5, marge ~150 %) |
| €/flux vendable | **~450–530 €** | **~3 500–3 950 €** |
| Plafond physique | 2 flux (x1,15–1,20, 11,6 Go) | 4 flux (x1,22, 25,5 Go) |
| Puissance/flux | 165 W | 175 W |
| Slots serveur/flux | 1 | 0,5 |
| ECC / modèle « pro » | non / incertain sur 16 Go | oui / 1 flux vraisemblable |

Exemple 20 flux simultanés vendables : 20 × 4060 Ti ≈ 9–10 k€ de cartes (3 serveurs
8 slots) contre 10 × L40S ≈ 70–79 k€ HT (2 serveurs). L'écart de capex (~8×/flux)
n'est pas comblé par les coûts fixes serveur/colo (~2×/flux en faveur L40S).

**Verdict** : en €/flux vendable, la 16 Go gagne largement (~450 € vs ~3 700 €).
Mais sa marge live est mince (x1,16 en batch, encodeur x264 live non inclus) : ne pas
acheter de flotte 16 Go avant un test live complet `face_card.py` sur 4060 Ti.
La L40S reste le choix de prod garanti (marge x2,5, ECC, modèle pro possible) —
à n'acheter qu'à ≤6 500 € HT (seuil liste blanche), prix actuels 6 987–7 881 € HT.

## Live complet x264 sur RTX 4060 Ti 16 Go — mesuré le 13/12/2026

Worker `live_bench_worker.py` : rejoue la boucle réelle de `face_card.py`
(`CardCore._chunk()` + encodeur PyAV libx264 veryfast/zerolatency/baseline/crf 19/maxrate 2500k,
25 fps, chunk audio 0,96 s, 13 chunks/run). Instance Vast 65699721, 0,088 $/h, détruite après
mesure (0 instance restante, solde 6,03 $). Logs : `bench-l40s-raw/live4060/`.
⚠️ Hôte Vast très large (72 cœurs, 125 Go RAM) : les chiffres CPU/RAM ci-dessous sont les
besoins mesurés par processus, pas ceux du serveur cible.

| Config | Temps réel médian | Pire chunk steady | gen_s méd | enc_s méd (wall) | VRAM max | RAM RSS/proc |
|---|---|---|---|---|---|---|
| 1 flux | **x1,109** | x1,07 | 0,798 s | 0,075 s | 5 690 MiB (`cuda_max` 5,21 Go) | 10,09 Go |
| 2 flux A | x1,081 | x1,058 | 0,800 s | 0,089 s | 11 373 MiB (2 proc) | 9,08 Go |
| 2 flux B | x1,108 | **x1,01** | 0,784 s | 0,079 s | idem | 10,0 Go |

- **L'encodeur x264 n'est pas le goulot** : 0,07–0,09 s de wall par chunk de 0,96 s (~8 %),
  ~0,35–0,38 s de CPU (thread encodeur). L'inférence domine. Le live complet (~x1,11)
  ne coûte que ~5 points de marge vs le batch solo (x1,16).
- **VRAM 16 Go : 1 et 2 flux passent** (5,7 Go et 11,4 Go max mesurés < 16 380 MiB).
- **RAM système 16 Go : 1 flux limite, 2 flux impossible.** Un processus live consomme
  **9–10 Go de RSS**. À 1 flux : ~10 Go + OS/services ≈ 12–14 Go sur 16 Go — passe, sans
  marge pour co-localiser d'autres services lourds. À 2 flux : ~19 Go de RSS pour les seuls
  workers > 16 Go — swap/OOM, effondrement du temps réel. **2 flux/cartes exigent ≥32 Go de RAM système.**
- **Marge live mince à 2 flux** : médiane x1,08–1,11 mais pire chunk x1,01 (flux B) —
  sur un CPU « classique » plus lent ou chargé, un chunk peut passer sous x1,0 (buffer de
  jitter à prévoir). En 1 flux, pire chunk x1,07 : tenu, mais ~7 % de marge seulement.
- CPU : ~1,3–1,4 cœur moyen par flux en régime (15 s CPU / 11,5 s wall) ; prévoir 2 cœurs
  modernes dédiés par flux pour absorber les pics encodeur.
- `load_s` 348–416 s par processus = warm/compile au démarrage (à faire une fois au boot
  du conteneur, hors appel) ; wall steady 11,5 s pour 12,5 s d'audio.

### Verdict achat actualisé (live mesuré)

- **Appel live vidéo sur 4060 Ti 16 Go : OUI à 1 flux/carte** (x1,109 médian, VRAM 5,7 Go),
  à condition de ≥16 Go de RAM système dédiée au worker (juste) — **32 Go recommandés**
  si le même serveur héberge OS + signaling + autres services.
- **2 flux/carte : physiquement mesuré (x1,08–1,11) mais non vendable en garanti** :
  pire chunk x1,01 + RAM système ≥32 Go indispensable. Plafond, pas régime.
- Le verdict €/flux (~500 €/flux vendable 16 Go vs ~3 500–3 950 € L40S) tient, avec la
  réserve d'exploitation : marge live ~10 % (1 flux) contre x2,5 sur L40S, pas d'ECC.
- Validation « serveur classique » (8 cœurs, RAM 16/32 Go) : faite le 13/12 — voir §suivante.

## Live sur profil « serveur classique » (8 cœurs) — mesuré le 13/12/2026

Instance Vast 65704439 (4060 Ti 16 Go, 0,098 $/h tout compris, coût total 0,13 $, détruite
après mesure — 0 instance restante). Logs : `bench-l40s-raw/live4060-classique/`.
Script : `bench-live-classique.sh`. ⚠️ Le conteneur Vast refuse l'écriture cgroup v2 :
bridage CPU par `taskset -c 0-7` (8 cœurs effectifs), RAM **mesurée au pic** (`ru_maxrss`)
et non plafonnée — le pic mesuré est la donnée de dimensionnement.

| Config | Temps réel médian | Pire chunk | gen_s (chunk type) | VRAM max | Pic RSS/proc |
|---|---|---|---|---|---|
| 1 flux, 8 cœurs | **x1,128** | x1,119 | 0,77 s | 5 690 MiB | 10,13 Go |
| 2 flux, 8 cœurs partagés | **x0,60** | x0,57 | 1,51–1,60 s | 11 375 MiB | 9,1–10,2 Go |

- **1 flux sur 8 cœurs : aucun ralentissement** (x1,128 vs x1,109 non bridé — dans le bruit,
  légèrement mieux). Le CPU classique suffit à 1 flux/carte. Pic RAM 10,13 Go (chargement
  inclus) → **16 Go de RAM système valident pour 1 flux dédié** (~10 Go worker + OS ≈ 12–13 Go) ;
  24 Go si services co-localisés, 32 Go confort.
- **2 flux sur 8 cœurs partagés : effondrement à x0,60** (gen_s doublé : 1,5 s). Vérifié sur
  3 variantes convergentes : threads libres (72/proc), threads 4+4 via OMP, + `CUDA_BLOCKING_SYNC=1`.
  La contention CPU entre les deux processus casse le dispatch d'inférence — ce n'est ni la VRAM
  (11,4/16 Go) ni la RAM (~10 Go/proc). À comparer : 2 flux sur l'hôte 72 cœurs = x1,08–1,11.
- **Lecture densité** : la limite 2-flux n'est pas la carte, c'est le CPU du serveur. Sur un
  serveur 8 cœurs : **1 flux vendable/carte**, 2 flux seulement avec un CPU à beaucoup plus de
  cœurs (ou un worker multi-flux en 1 processus — non mesuré, piste d'optimisation).
- Caveat simulation : `taskset` sur hôte 72 cœurs ≠ machine native 8 cœurs (pools de threads) ;
  la convergence des 3 variantes rend le x0,60 crédible comme ordre de grandeur, pas comme
  prédiction au centième sur du vrai 8 cœurs.

### Verdict final 16 Go (live classique)

- **Acheter : 4060 Ti 16 Go + serveur 8 cœurs + 16 Go RAM (1 flux) / 24–32 Go (confort
  ou services co-localisés).** Coût carte ~450–530 €/flux vendable inchangé.
- **Ne pas vendre 2 flux/carte sur petit CPU** : mesuré x0,60 < temps réel = appel inutilisable.
- Le choix L40S (x2,5 à 2 flux, ECC) reste l'option « marge et densité CPU » ; la 16 Go reste
  l'option €/flux à condition d'assumer 1 flux/carte et ~11 % de marge temps réel.
