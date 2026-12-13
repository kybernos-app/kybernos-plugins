# Kybernos — récap infrastructure et cahier des charges minimum

Date : 2026-12-13 · Décision de Miled : payer à l'usage jusqu'à ~1 000 utilisateurs, acheter
seulement les bonnes affaires qui passent, avec des caractéristiques minimum définies d'avance.

---

## 1. La trajectoire retenue

| Phase | Quand | Ce qu'on fait | Ce qu'on n'fait pas |
|---|---|---|---|
| **1 — Payer à l'usage** | maintenant → ~1 000 users | Fly.io (ordinateurs cloud, CPU), Modal (GPU à la seconde), Vast.ai (GPU réservé, moins cher) | Rien construire, rien acheter en volume |
| **2 — Mesurer** | ~1 000 users | Relever la vraie répartition CPU/GPU, la durée des appels, les pics | Acheter sur une intuition |
| **3 — Chiffrer et acheter** | après la mesure | Étude chiffrée, appels d'offres colocation, achat par nœuds | Acheter sans données |

**Exception assumée** : acheter une carte ou un serveur **si** l'offre respecte le cahier des
charges ci-dessous **et** le seuil de prix. C'est de l'achat opportuniste, pas un plan.

---

## 2. ⚠️ Ce qui peut tourner où — le point juridique décisif

C'est le point le plus important de ce document, et il contredit une idée répandue.

| Charge | Licence | Serveur en France ? |
|---|---|---|
| **Avatar FlashHead** (appels vidéo) | Apache 2.0 — vérifié dans `fh-src/LICENSE` | ✅ **Oui, libre, commercial** |
| **LLM open-weight** (Qwen, DeepSeek, Llama…) | à vérifier modèle par modèle | ✅ Oui (licences ouvertes courantes) |
| **Génération d'image** (FLUX schnell, SDXL) | Apache 2.0 / ouvert | ✅ Oui |
| **MiniMax H3 / H3-Image** | licence communautaire **exclut le self-hosted en UE, US, UK, Corée du Sud** | ❌ **Non — jamais** |

**Conséquence directe** : un serveur acheté et installé en colocation française **ne pourra jamais
faire tourner MiniMax H3**. Le H3 reste sur Vast.ai (Asie hors Corée du Sud, Moyen-Orient, Amérique
du Sud) ou sur Modal, définitivement.

Ce qu'un serveur français servirait donc : **appels vidéo avatar + LLM ouvert + génération d'image.**
C'est déjà beaucoup, mais il faut le savoir avant d'acheter.

---

## 3. Cahier des charges minimum — la carte GPU

### Non négociable, quelle que soit la charge

| Critère | Minimum | Idéal | Pourquoi |
|---|---|---|---|
| **Architecture** | **Ampere** (SM 8.0) | Ada / Hopper | Le wheel `flash-attn 2.8 cu12` exige Ampere ou mieux. Rien en dessous ne fait tourner FlashHead. |
| **VRAM** | **48 Go** | 80–96 Go | Un flux avatar ≈ 15 Go, mais il faut la place pour un LLM et une image en parallèle. |
| **ECC** | **Oui** | Oui | Service 24/7 : une erreur mémoire silencieuse corrompt un flux sans alerte. |
| **Format** | PCIe double slot, **passif** ou **blower** | idem | Un ventilateur axial ne refroidit pas en rack dense. |
| **Liaison** | **PCIe 4.0 x16 électrique** | PCIe 5.0 x16 | En x8, le chargement du modèle et les transferts sont divisés par deux. |
| **NVENC** | **Fortement recommandé** | 3 encodeurs (L40S) | Sans NVENC, l'encodage H.264 passe sur le CPU : 1 à 2 cœurs par flux. |
| **TDP** | ≤ 350 W | ≤ 300 W | 4 cartes = 1,4 kW, il faut que l'alimentation et la clim suivent. |
| **Garantie** | ≥ 12 mois (reconditionné) | ≥ 3 ans (neuf) | Une carte morte le mois 2 est une perte sèche. |

### Ce que chaque charge exige réellement

| Charge | VRAM mini | Carte qui suffit | Note |
|---|---:|---|---|
| **Avatar FlashHead, 1 flux** | 24 Go | L4, A10, A6000 | Le minimum vital. Pas de marge. |
| **Avatar, 2 flux (code modifié)** | 48 Go | A40, L40S, A6000 | 2 processus, 2 copies du modèle. |
| **LLM local 30B (FP8)** | 48 Go | A40, L40S, A6000 | Confortable. |
| **LLM local 70B (Q4)** | 48 Go juste | 80 Go | 48 Go passe mais sans marge de contexte. |
| **Génération d'image (FLUX/SDXL)** | 24 Go | L4 suffit | Usage sporadique, pas de la charge continue. |
| **MiniMax H3 vidéo** | **80–96 Go** | H100 80 Go / RTX PRO 6000 Blackwell | **Et hors UE** — donc jamais sur notre serveur. |

### La liste blanche, avec le prix maximum à payer

| Priorité | Carte | VRAM | NVENC | Prix marché | **Acheter si ≤** |
|---|---|---|---:|---|---:|
| 🥇 1 | **A40 reconditionnée** | 48 Go | Oui | 4 999 € | **4 000 € HT** |
| 🥈 2 | **L40S neuve** | 48 Go | Oui ×3 | dès 6 767 € | **6 500 € HT** |
| 🥉 3 | **RTX A6000** | 48 Go | Oui | 4 200–5 042 € | **3 500 € HT** (occasion) |
| 4 | **A100 80 Go PCIe** | 80 Go | **Non** | 5 179 € | **5 200 € HT** |
| 5 | **H100 80 Go PCIe** | 80 Go | **Non** | 9 664 € | **16 000 € HT** (si densité ≥ 2) |
| 6 | **RTX 6000 Ada** | 48 Go | Oui | 8 532 € | **6 800 € HT** |
| 7 | **L4** | 24 Go | Oui | 3 185 € | **2 800 € HT** |

### La liste noire — refuser sans discuter

- **CMP 170HX** — carte de minage, 8 Go, NVENC désactivé, PCIe bridé.
- **A800** — A100 marché chinois, filière et garantie EU douteuses.
- **Version SXM** (H100 SXM, A100 SXM) — exige une carte-mère HGX dédiée, inutilisable en serveur PCIe.
- **RTX 4090 / GeForce** en production — licence NVIDIA restrictive en datacenter.
- **Moins de 24 Go** (T4, A4000, P4).
- **Intel Arc / AMD** — notre pile est CUDA, il faudrait tout réécrire.

---

## 3 bis. Le CPU — trois CPU différents, ne pas les confondre

### 3 bis.1 L'ordinateur cloud de l'utilisateur (Fly.io)

**Fly.io n'a pas de GPU.** L'ordinateur cloud est le *bureau* de l'utilisateur (agent, code,
fichiers, navigateur) ; le calcul GPU se fait ailleurs (Modal, Vast). Les deux ne se mélangent pas.

Ta grille actuelle, lue dans `kybernos-server/src/modules/computers/catalogue.ts` : **trois tailles
seulement**, en CPU partagé (shared), pas en CPU dédié.

| Taille | vCPU | RAM | Coût Fly/mois (Ashburn) | Coût Fly/mois (Paris) | Prix client (×4, Paris) |
|---|---:|---:|---:|---:|---:|
| `1x1g` + 2 Go disque | 1 | 1 Go | 6,99 $ | 7,89 $ | **32 $/mois** |
| `1x2g` + 10 Go disque | 1 | 2 Go | 14,19 $ | 15,90 $ | **64 $/mois** |
| `2x4g` + 25 Go disque | 2 | 4 Go | 29,14 $ | 32,57 $ | **131 $/mois** |

(Coût Fly = `2,19 $` par vCPU partagé + `6 $/Go` de RAM supplémentaire, × le facteur de région :
Ashburn 1,0 · Amsterdam 1,038 · Paris 1,135 · Francfort 1,154. Le client paie 4× le coût,
`pricing.ts:19`.)

**⚠️ Le point qui compte : « shared-cpu » est du CPU partagé et bridé.** Un `1x1g` n'est pas un
cœur dédié, c'est une fraction de cœur avec du burst. Concrètement : un agent qui installe des
paquets, compile ou lance un navigateur dessus rame. Ce n'est pas cassé, c'est juste lent.

**Minimums que je recommande, par usage :**

| Usage de l'ordinateur cloud | Taille mini | Pourquoi |
|---|---|---|
| Consultation, fichiers, notes | `1x1g` | Suffisant, c'est ce que tu offres en gratuit. |
| Agent qui code, installe, teste | **`1x2g`** | 1 Go de RAM se remplit vite avec node + python. |
| Agent + navigateur + build | **`2x4g`** | En dessous, ça swap et l'utilisateur croit que c'est cassé. |
| Serveur de développement partagé | CPU **dédié** Fly (Performance) | Le partagé ne tient pas la charge continue. |

**Plafond produit actuel** : `capsFor(paid)` limite à **4 Go de RAM et 50 Go de disque**
(`catalogue.ts:32-33`). Au-delà de ces tailles, il faudra ajouter des paliers — c'est une décision
produit, pas technique.

### 3 bis.2 Le CPU du serveur GPU — le vrai goulot caché

Celui-là, c'est lui qui décide de la taille du serveur qu'on achète.

**Le calcul, avec les vrais chiffres :** l'encodage H.264 du visage se fait en **x264 sur le CPU**
(`face_card.py:155`, `preset veryfast`, `tune zerolatency`, 512×512 à 25 fps).

- 1 flux ≈ **0,5 à 1 cœur** de CPU moderne, selon la machine.
- 4 cartes × 2 flux = **8 flux** → **8 cœurs juste pour encoder**, avant tout le reste
  (décodage audio, wav2vec, préparation d'image, Python).
- D'où : **32 cœurs minimum** pour un nœud de 4 cartes, **64 cœurs** pour être tranquille.

**Mais voilà l'astuce qui change le budget :**

| Carte choisie | NVENC | CPU nécessaire (4 cartes × 2 flux) |
|---|---|---|
| A40, L40S, A6000, L4 | ✅ Oui | **16 cœurs suffisent** — l'encodage passe sur la carte |
| A100, H100 | ❌ Non | **32 à 64 cœurs obligatoires** — tout en x264 |

**Acheter une A100 ou une H100 coûte donc aussi un gros serveur.** Une A40 à 4 999 € avec NVENC
te laisse acheter un serveur à 16 cœurs ; une H100 à 9 664 € sans NVENC t'impose un serveur à
64 cœurs, plus cher et plus gourmand. C'est un coût caché de 3 000 à 6 000 €.

À vérifier au benchmark : mesure réelle du CPU consommé par flux (`top`, colonne `%CPU` du
processus d'encodage). Mon estimation de 0,5–1 cœur demande à être confirmée.

### 3 bis.3 L'inférence LLM sur CPU — à ne pas faire

Tu as parlé de « modèles locaux de LLM ». Sur CPU, c'est un piège :

- Un 8B en Q4 sur un serveur 32 cœurs tourne à **~5 à 10 tokens/seconde**. On lit plus vite que ça.
- Un 70B sur CPU : quelques secondes par mot. Inutilisable.

**Un LLM local a besoin d'un GPU, pas d'un CPU.** Le CPU ne sert qu'à l'orchestration et à
l'encodage vidéo. Si l'objectif est de réduire la facture LLM, la bonne réponse est un modèle
plus petit ou une API, pas du CPU.

---

## 4. Cahier des charges minimum — le serveur

Pour un nœud de 4 GPU :

| Élément | Minimum | Idéal | Pourquoi |
|---|---|---|---|
| **Châssis** | 4U, 4 slots double largeur | 4U, 8 slots | Place et flux d'air pour 4 cartes passives. |
| **PCIe** | **64 lignes PCIe 4.0** dispo pour les GPU (16 par carte) | 128 lignes | 4 × x16 = 64. En dessous, on tombe en x8. |
| **CPU** | **32 cœurs** au total | 64 cœurs | L'encodage x264 mange 1–2 cœurs par flux. C'est le vrai goulot. |
| **RAM** | **256 Go** | 512 Go | Les poids en cache disque, les processus en mémoire. |
| **Disque** | **2 To NVMe** | 4 To NVMe | Poids des modèles + cache des kernels compilés. |
| **Alimentation** | 2 × 1600 W **redondantes** | 2 × 2000 W | 4 cartes à 350 W + CPU. |
| **Réseau** | **10 GbE** | 25 GbE | Un flux appel ≈ 2,5 Mbit/s — mais les modèles se chargent. |
| **Gestion** | **IPMI / BMC** | idem | Redémarrer à distance sans être sur place. |
| **Ventilation** | Redondante, hot-swap | idem | Une panne de ventilateur ne doit pas griller 4 cartes. |

**Budget de référence** : ~26 000 € HT pour 4 × A40 reconditionnées + le serveur.
**Coût d'exploitation** : ~1 050–1 150 €/mois en colocation (place, énergie, réseau).

---

## 5. Règles d'achat opportuniste (pour ne pas se tromper)

1. **Uniquement sur la liste blanche, sous le seuil de prix.** Pas d'exception « c'est une affaire ».
2. **Rabais réel = ≥ 25 % sous la médiane de 3 devis EU** du jour. Un prix barré n'est pas un rabais.
3. **Acheter par paires homogènes minimum.** Deux cartes identiques valent mieux que deux cartes différentes.
4. **Ne pas stocker sans ligne d'hébergement identifiée.** Une carte dans un carton coûte 100 % et rapporte 0.
5. **Plafond de stock** tant qu'on est sous 1 000 users : **un seul nœud (4 cartes) maximum**.
6. **Vérifier la licence de la charge** avant d'acheter (cf. § 2 — le H3 est exclu en UE).

### Checklist à l'arrivée (obligatoire, 48 h)

- [ ] `nvidia-smi -q` : **zéro erreur ECC** non corrigée, compteurs à 0.
- [ ] Burn-in 24 h à pleine charge (`gpu-burn` ou équivalent), température stable.
- [ ] FlashHead : `speed ×` **> 1,0** mesuré, sur **chaque flux simultané** visé.
- [ ] Numéro de série cohérent avec la facture, garantie écrite.
- [ ] Facture EU avec TVA intracommunautaire (autoliquidation si intra-EU).
- [ ] Heures de fonctionnement des ventilateurs cohérentes (pas 30 000 h sur une carte « neuve »).

---

## 6. En une phrase

**On paie à l'usage jusqu'à 1 000 utilisateurs ; on achète seulement une carte 48 Go ECC Ampere+
ou mieux, PCIe x16, sous le seuil de prix, et jamais pour faire tourner MiniMax H3 en France.**
