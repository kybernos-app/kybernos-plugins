# Liste des GPU achetables maintenant (marché EU) — simultanéité + carte toujours chaude

Date : 2026-12-13 · Objectif : servir **plusieurs utilisateurs en même temps** sur matériel acheté
en colocation, avec **au moins une carte toujours active** (modèle déjà chargé) pour supprimer
l'attente de démarrage à froid (~73–176 s chez Modal).

## Le principe qui change tout en colocation

Chez Modal, une carte éteinte coûte 70 s à rallumer. Sur **votre** serveur, chaque carte garde
son processus FlashHead chargé en mémoire, en idle : le premier utilisateur obtient son visage
en quelques secondes, et les suivants aussi — tant qu'il reste une carte libre.
**En conception sûre aujourd'hui : 1 GPU = 1 utilisateur simultané** (le code actuel verrouille
1 conversation par processus). Donc : **N utilisateurs simultanés = N cartes**, toutes chaudes.

> Densité possible à valider par benchmark (ne pas promettre avant mesure) : 2 processus par
> carte 48–80 Go (la VRAM suffit largement pour un modèle 1,3B ; le facteur limitant sera le
> calcul et l'encodage x264 CPU), ou partition MIG sur A100. Critère de validation inchangé :
> speed × > 1,0 **par flux** sur le test `fh_modal.py`.

## GPU disponibles à l'achat en EU (relevés du 13-12-2026)

Prix HT (hors TVA) sauf mention contraire. Stock et prix bougent vite : reconfirmer avant tout achat.

| # | Carte | État / vendeur EU | Prix HT | Stock vu | € / utilisateur simultané* | Commentaire |
|---|---|---|---:|---|---:|---|
| 1 | **NVIDIA A40 48 Go** | Reconditionnée, 2nd-source.de | **4 999 €** | 40 en stock, 48 h, garantie 1 an | 4 999 € | **Meilleur rapport prix/densité du moment.** 48 Go ECC, NVENC, rackable. |
| 2 | **NVIDIA A100 80 Go PCIe** | Occasion testée, Genius HPC | **5 179 €** | Garantie 18 mois | 5 179 € | Le plus polyvalent (autres usages GPU + MIG). ⚠️ Pas de NVENC : encodage x264 CPU, prévoir un gros CPU. Autre offre : 7 479 € reconditionnée, garantie 12 mois, HydraGPU. |
| 3 | **NVIDIA RTX A6000 48 Go** | Neuve, grafikkarten.com | **5 042 €** | 7 en stock | 5 042 € | La valeur sûre neuve, refroidissement actif 1 emplacement. |
| 4 | **NVIDIA L40S 48 Go** | Neuve, Genius HPC (dès) | **6 767 €** | Sur stock vendeur | 6 767 € | La plus rapide du lot, NVENC ×3, passive serveur. Autre offre en stock immédiat : 9 800 € (miatlantic.eu). |
| 5 | **NVIDIA L4 24 Go** | Neuve, Lambda-Tek | **3 185 €** | 333 en stock | 3 185 € | La moins chère et 72 W seulement — **mais vitesse FlashHead à prouver** : benchmark obligatoire avant de compter dessus en production. |
| 6 | **PNY RTX 6000 Ada 48 Go** | Neuve, Shardware.eu | **8 532 €** | 3 en stock | 8 532 € | Excellente mais trop chère face aux L40S/A6000 actuelles. |
| 7 | Serveur 4× RTX 4090 (clé en main) | Occasion, eBay.de (vendeur DE) | **18 600 € le serveur complet** | 1 vu | ~4 650 € | Test interne uniquement (licence GeForce en datacenter), refroidissement à vérifier. |

\* En conception sûre 1 utilisateur par carte. Si le benchmark valide 2 flux/carte, diviser par 2.

## Kits à acheter selon le besoin simultané

### Kit test — 2 utilisateurs simultanés, toujours chauds
- 1 serveur rackable 4U (CPU ≥ 16 cœurs, 128 Go RAM, montages 2× NVMe RAID1 + 1 NVMe modèles, double alimentation, BMC)
- **2 × A40 reconditionnées = 9 998 € HT** (ou 2 × L4 = 6 370 € HT si le benchmark L4 passe)
- Colocation : ligne ~1,5–2 kVA

### Kit production — 4 utilisateurs simultanés
Option A (cartes) : 4 × A40 = **19 996 € HT** ou 4 × A100 occasion = **20 716 € HT**, dans le même serveur 4U (alimentation 3 kW, ligne colo 3 kVA).
Option B (clé en main EU) : nœud **2U 4× L40S** chez Coregon (en stock, expédié d'EU, 2 kW, 230 V standard) — prix sur devis sous 24 h. C'est l'option la plus rapide à déployer, aucun assemblage.

### Kit échelle — 10 utilisateurs simultanés
3 nœuds de 4 cartes (12 places, 2 de réserve chaude), ou 2 nœuds + densification validée par benchmark.

## Règles avant de payer

1. Reconfirmer prix + stock le jour J (les pages ci-dessous sont datées du 13-12-2026).
2. À l'arrivée : burn-in 24 h, zéro erreur ECC (`nvidia-smi -q`), test FlashHead speed × > 1,0 **par flux simultané**.
3. En colocation : processus laissés chargés en permanence sur chaque carte — c'est ça, votre « carte toujours active ». Le coût idle d'une carte pro au repos est faible devant les 440 $/mois d'une réserve chaude chez Modal.
4. Garder Modal en secours pendant la phase test : le code peut déjà router vers une carte externe (même mécanisme que Vast).

## Règle de déclenchement — quand quitter Modal pour l'achat colo

Décision indépendante du code : on mesure la **dépense GPU Modal totale** (tous usages confondus,
convertie en heures de L40S équivalent à 1,99 $/h), en moyenne glissante sur 30 jours.

- **< ~500 $/mois** : rester sur Modal. La location à l'usage gagne toujours à faible volume.
- **~500–1 200 $/mois** : zone de préparation — benchmarker la densité par carte, demander les devis,
  et saisir une opportunité d'achat exceptionnelle (≥ 30 % sous le marché) si elle se présente.
- **≥ ~1 200 $/mois soutenus 2 mois consécutifs** (≈ 600 GPU-h/mois) : acheter le **nœud 1**
  (4 GPU). Justification : un nœud de 4 cartes (~26 000 € HT amorti sur 36 mois + colocation/énergie
  ≈ 1 050–1 150 €/mois) devient moins cher que les mêmes heures chez Modal dès ~600 GPU-h/mois.
- **≥ ~3 000 $/mois soutenus** (≈ 1 500 GPU-h/mois) : passer à la flotte 10 utilisateurs
  (3 nœuds, 10–12 cartes, toutes chaudes en permanence).

Règle mnémotechnique : **chaque tranche durable de ~1 200 $/mois chez Modal ≈ un nœud de 4 GPU acheté.**
Un pic d'un mois (campagne, tests) ne déclenche rien : il faut deux mois consécutifs au-dessus du seuil.

## Sources (relevés le 13-12-2026)

- A40 reconditionnée 4 999 € HT, 40 en stock, −29 % : 2nd-source.de
- A100 80 Go occasion 5 179 € HT, garantie 18 mois : Genius HPC (secondary market) ; reconditionnée 7 479 € HT, 12 mois : HydraGPU
- A6000 neuve 5 042 € HT, 7 en stock : grafikkarten.com ; L40S neuve dès 6 767 € HT : Genius HPC ; L40S en stock 9 800 € HT : miatlantic.eu
- L4 3 185 € HT, 333 en stock : Lambda-Tek.eu ; RTX 6000 Ada 8 532 € net, 3 en stock : Shardware.eu
- Nœud 2U 4× L40S, en stock, expédié EU, devis sous 24 h : Coregon (coregon.io)
- Serveur 4× RTX 4090 occasion 18 600 € : eBay.de
