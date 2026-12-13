# Étude — quel matériel acheter en opportunité pour la colocation GPU Kybernos

Date : 2026-12-13 · Usage visé : visage animé FlashHead (appels vidéo), puis usages GPU génériques
Statut : étude d'anticipation — aucun achat engagé. Les seuils de prix sont des **déclencheurs à confirmer par 3 devis le jour J**.

## 1. Point de départ (code actuel)

- Modèle : SoulX-FlashHead-1.3B, lite sur L40S 48 Go, 512×512, 25 fps, encodage x264 côté CPU
  (`kybernos-livekit-spike/avatar-proto/flashhead/fh_modal.py`, `face_card.py`).
- Architecture actuelle : **1 conversation par GPU** (verrou + `target_inputs=1`), jusqu'à 5 cartes.
- Coût Modal de référence : L40S à 1,99 $/h (553 µ$/s), démarrage à froid 65–176 s, queue de 90 s facturée.
- Le code de la carte est déjà portable hors Modal : `face_card.py` + `vast/face_server.py`
  (même image Docker) → un serveur de colocation réutilise le même service.

## 2. Cartes GPU à surveiller (par ordre de préférence production)

Critères communs : NVIDIA Ampere ou plus récent (flash-attn), ≥ 24 Go VRAM, refroidissement
serveur/passif ou blower, ECC si possible, NVENC pour l'encodage (libère le CPU).

| Carte | VRAM | Puissance | Avantages | Limites | Prix EU observé (déc. 2026) | **Seuil « rabais » à déclencher** |
|---|---:|---:|---|---|---:|---:|
| **NVIDIA L40S** | 48 Go ECC | 350 W | Référence actuelle du code, passive rack, garantie constructeur, gros NVENC | Chère | ~9 000–10 700 € ; promo vue à 7 980 € TTC (−15 %) | **≤ 6 500 € HT** (≈ 7 800 € TTC), neuf, garantie ≥ 3 ans |
| **NVIDIA RTX 6000 Ada** | 48 Go ECC | 300 W | Très performante, 1 slot, active | Chère aussi | ~8 500 € net / 9 300 € | **≤ 6 800 € HT**, neuf |
| **NVIDIA RTX A6000** | 48 Go ECC | 300 W | Ampere éprouvée, beaucoup d'offres d'occasion EU | Plus lente (~⅔ d'une L40S sur FlashHead) | ~4 200–4 600 € (occasion) | **≤ 3 500 € HT**, occasion testée ou reconditionnée garantie ≥ 12 mois |
| **RTX 4090** (blower/reconditionnée entreprise) | 24 Go | 450 W | Très rapide, souvent le meilleur €/performance brute | **GeForce : usage datacenter restreint par la licence NVIDIA** → test interne uniquement ; 24 Go seulement | ~4 168 € HT reconditionnée entreprise ; ~2 800 € occasion blower | **≤ 3 200 € HT** reconditionnée garantie, et seulement pour le nœud de test |
| **H100 PCIe** | 80 Go HBM | 350 W | Pour la qualité « pro » FlashHead | Surdimensionnée et très chère pour le lite | ~23 000–30 000 € | Uniquement à **−30 % ou plus** du prix du marché, si le « pro » est lancé |

Règle générale du rabais : **au moins 25 % sous la médiane de 3 devis du jour**, jamais sur la
base d'un seul « prix barré » marketing.

### À ne pas acheter (même en promo)

- Cartes < 24 Go (T4, A4000, anciennes GTX) : rentables seulement en démo, pas en production.
- RTX 3090/3080 d'occasion « gaming » : pas d'ECC, refroidissement ouvert-air inadapté aux racks denses, historique minage probable.
- Cartes open-air consumer montées à 4+ par châssis : flux d'air impossible, throttling thermique.
- Toute carte sans retour possible ni possibilité de test de burn-in à l'arrivée.

## 3. Serveurs à acheter (la partie « colocation »)

Le serveur doit être **rackable dès le jour 1** : un workstation de bureau ne se colocate pas.

### Phase 1 — nœud de test (2 GPU)

- Châssis 4U GPU (type Supermicro 4029/4125 ou équivalent), rails inclus
- CPU : ≥ 16 cœurs (l'encodage x264 de chaque flux consomme ~1–2 cœurs)
- RAM : 128 Go (32 Go/GPU) minimum
- Stockage : 2 × NVMe en RAID1 (OS + caches) + 1 NVMe 3,84 To (poids des modèles, caches inductor)
- Alimentation : **redondante** (2 × 1 600 W min.) — exigée par la plupart des colos
- Gestion distante : BMC/IPMI dédié (iDRAC/iLO/Supermicro) — indispensable en colocation
- Réseau : 2 × 10/25 GbE (1 données + 1 BMC séparé ou bonding)

### Phase 2 — nœud de production (4 GPU)

- Même châssis en version 4 GPU, alimentation redondante 3 kW
- CPU ≥ 32 cœurs, RAM 256 Go
- Puissance de pointe estimée : 4 × 350 W (GPU) + ~400 W (plateforme) ≈ **1,8–2,4 kW** → prévoir une ligne colo 3 kVA
- 1 nœud = 4 appels simultanés aujourd'hui (1 GPU = 1 conversation) ; à re-benchmarker pour 2 flux/carte

## 4. Règles d'achat opportuniste

1. **Déclencheur prix** : ≥ 25 % sous la médiane de 3 devis EU du jour (mêmes références, HT comparés à HT).
2. **Garantie** : neuve ≥ 3 ans constructeur, ou reconditionnée entreprise ≥ 12 mois avec retour 30 jours.
3. **Test à l'arrivée (avant paiement définitif si possible)** :
   - `nvidia-smi -q` : aucune erreur ECC, températures nominales;
   - burn-in 24 h (charge mémoire + calcul) sans throttle anormal;
   - test FlashHead : critère du code actuel, **speed x > 1,0** (le visage tient le temps réel).
4. **Quantité** : acheter par paires identiques (2 ou 4 du même modèle) — les nœuds homogènes simplifient l'exploitation.
5. **Ne pas stocker sans colocation** : une carte achetée « parce que c'est pas cher » et posée dans un placard perd sa garantie et sa valeur. Réserver la ligne colo (3 kVA) avant ou juste après l'achat.

## 5. Passage progressif proposé

1. **Aujourd'hui** : rester sur Modal, mesurer les GPU-heures réelles par usage (le seuil de rentabilité
   estimé pour la propriété est ~120–150 h/mois/GPU).
2. **Première opportunité** : 1 nœud phase 1 (2 GPU) en colocation FR/EU, service `face_card` en Docker,
   bascule via le mécanisme Vast/upstream déjà présent dans le code. Modal reste le secours.
3. **Validation** : latence (visage quasi immédiat vs 73–83 s à froid chez Modal), coût par appel, stabilité 30 jours.
4. **Montée en charge** : nœud 4 GPU, puis second site, quand l'usage soutenu dépasse le seuil ci-dessus.

## Annexe (13-12-2026) — CMP 170HX, A40, A100, A800

| Carte | Verdict pour Kybernos | Seuil opportuniste |
|---|---|---:|
| **CMP 170HX** | ❌ À éviter. Carte de minage crypto : GA100 amputé (4 480 cœurs), **8 Go seulement**, NVENC et sortie d'écran désactivés, PCIe bridé, historique minage. Le piège à rabais classique. | Aucun (labo seulement, < 300 €) |
| **NVIDIA A40** | ✅ Excellente opportunité. 48 Go ECC, Ampere, NVENC présent, rackable. Proche de l'A6000, un peu moins rapide. Ex. vu : reconditionnée 4 999 € HT (−29 %, garantie 1 an). | **≤ 4 000 € HT** (≤ 5 000 € HT acceptable si garantie entreprise 12 mois+) |
| **NVIDIA A100** (80 Go PCIe) | ⚠️ Excellente techniquement (HBM 1 935 Go/s, MIG pour partitionner), mais chère et **sans NVENC** (encodage x264 CPU). Surdimensionnée pour FlashHead lite seul ; intéressante pour les autres usages GPU (image/vidéo/LLM). Prix EU très dispersés (7 400–19 500 € HT). | **≤ 7 500 € HT** |
| **NVIDIA A800** | ⚠️ Techniquement = A100 pour notre usage mon-GPU (son NVLink bridé à 400 Go/s ne compte pas à 1 GPU/session), mais produit retiré destiné au marché chinois : filière EU et garantie douteuses, prix gris prohibitif (~18 800 € vu). | Seulement avec garantie EU et **≤ 7 000 € HT** |

## Sources prix (relevés décembre 2026, à re-vérifier au jour de l'achat)

- L40S : Geizhals DE (dès ~10 710 €), GrafikVolt (7 980 € TTC, −15 %), Infotheek NL (~9 063 € HT)
- RTX 6000 Ada : idealo.de (dès ~9 319 €), Shardware (~8 532 € net)
- RTX A6000 occasion : eBay.de (~4 645 €), kleinanzeigen.de (~4 199 €)
- RTX 4090 reconditionnée entreprise : Kentino (4 168 € HT, burn-in inclus), blower occasion eBay (~2 787 €)
- Hébergement/énergie colo FR : LeCompute, « coût serveur GPU LLM » (juillet 2026)
