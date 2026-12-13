# Vast.ai vs Modal vs achat — l'escalier de décision révisé

Date : 2026-12-13 · Prix relevés sur les captures Modal et Vast.ai du même jour.

## Le fait nouveau : le code sait déjà router vers Vast

`fh_modal.py:224` lit un claim signé `up` dans le token et `fh_modal.py:326-329` ouvre le
websocket directement sur la carte Vast (`open_upstream(token, q, vast)`). Le serveur de carte
existe : `flashhead/vast/face_server.py` + `vast/Dockerfile` + `bake-cache.sh`, même code
`face_card.py`, mêmes poids, mêmes kernels compilés (`/models/inductor-lite`).

**Conséquence : déplacer les cartes vers Vast est une affaire de configuration, pas de
développement.** La porte reste sur Modal (CPU pur, quelques centimes/heure), les GPU vont
chez Vast. Aucune réécriture.

## Prix relevés (13-12-2026)

### Modal (facturation à la seconde, extinction après 90 s)

| GPU | $/h |
|---|---:|
| B300 | 8.99 |
| B200 | 7.49 |
| H200 SXM | 4.99 |
| H100 SXM5 | 4.29 |
| RTX PRO 6000 | 3.39 |
| A100 80 Go | 2.69 |
| A100 40 Go | 2.19 |
| **L40S** | **1.99** |
| A10 | 0.99 |
| L4 | 0.74 |
| T4 | 0.54 |

Compléments : CPU 0.0473 $/cœur/h · RAM 0.0080 $/GiB/h · Volumes 0.09 $/GiB/mois · Egress 0.04 $/GiB.

### Vast.ai — L40S réservé (instance dédiée, facturée à l'heure d'allumage)

| Région | $/h | Durée max | Fiabilité | Écart vs Modal |
|---|---:|---|---:|---:|
| Espagne | **0.612** | 2 mois 29 j | 98.3 % | **−69 %** (×3.25) |
| Taïwan | 0.716 | 2 mois 17 j | 99.69 % | −64 % (×2.78) |
| Taïwan | 0.740 | 5 mois | 99.61 % | −63 % (×2.69) |
| Texas | 0.783 | 1 mois | 99.09 % | −61 % (×2.54) |
| Texas | 0.796 | 1 mois 1 j | 99.57 % | −60 % (×2.50) |
| Roumanie | 0.722–0.800 | — | — | ~−62 % |

### Vast.ai — L40S interruptible (préemptible)

0.362 (ES) · 0.429 (TX) · 0.443 (TW) · 0.501 (ZA · 99.70 % · 48 Go, 734 Go/s).

**Piège** : une instance interruptible peut être reprise au milieu d'un appel. Réservé aux
benchmarks et au batch, jamais au service en direct.

## Ce que ça donne en euros

Une carte dédiée 24/7 = 730 h :

| Scénario | Coût/mois |
|---|---:|
| Vast réservé Espagne 0.612, 24/7 | **447 $** |
| Vast réservé Taïwan 0.740, 24/7 | 540 $ |
| Vast réservé Espagne, allumé 12 h/j (365 h) | 223 $ |
| Vast interruptible 0.362, 24/7 | 264 $ (mais inutilisable en direct) |
| Modal L40S, équivalent 24/7 | 1 453 $ |

## Les seuils qui en découlent

Vast facture **même quand personne n'appelle** ; Modal ne facture que l'usage. Le croisement :

- **< ~110 GPU-h/mois** → rester sur **Modal**. Aucun coût de veille, rien ne bat ça.
- **~110 à 270 GPU-h/mois** → **Vast réservé, éteint la nuit** (223 $/mois). Carte chaude toute la
  journée, un seul démarrage à froid le matin.
- **> ~270 GPU-h/mois** → **Vast réservé 24/7** (447 $/mois). Toujours chaud, le moins cher à l'heure.
- **> ~600 GPU-h/mois soutenus 2 mois** → envisager l'achat (voir plus bas, ce seuil a bougé).

Chiffres de croisement : 447 $ / 1.99 $/h = **224 h** · 223 $ / 1.99 = **112 h**.

## Correction importante sur l'achat de matériel

L'ancien seuil « 600 GPU-h/mois → acheter un nœud de 4 GPU » était calculé contre Modal à 1.99 $/h.
Contre Vast à 0.612 $/h, l'arbitrage change du tout au tout :

- Nœud 4 GPU possédé : ~1 100 €/mois tout compris (amortissement 36 mois + colo + énergie)
  = **~0.375 €/carte-heure** (2 920 carte-heures/mois).
- Vast réservé : 0.612 $ ≈ **0.56 €/carte-heure**.
- Économie de l'achat : 2 920 × (0.56 − 0.375) ≈ **540 €/mois**.
- Mise de fonds : ~26 000 € HT → **retour sur investissement ≈ 48 mois (4 ans)**.

**Conclusion : à ces prix Vast, acheter n'est plus justifié par le seul coût.** Il faut soit
3 ans et plus de charge continue garantie, soit une raison non-financière : souveraineté des
données, latence maîtrisée, indépendance d'un fournisseur, ou hausse des prix Vast.

C'est une bonne nouvelle : **on peut servir 10 utilisateurs simultanés sans acheter une seule carte.**

## 10 utilisateurs simultanés, les trois voies

Hypothèse sûre : 1 carte = 1 user (code actuel). Avec densité 2 validée, diviser par deux.

| Voie | 10 cartes 24/7 | 10 cartes 12 h/j | 5 cartes 12 h/j (densité 2) |
|---|---:|---:|---:|
| Modal, pay-per-use | 19.90 $/h d'appel groupé | idem | 9.95 $/h |
| Vast réservé 0.612 | 4 468 $/mois | 2 234 $/mois | **1 117 $/mois** |
| Achat 3 nœuds (~65 k€ HT) | ~3 300 €/mois sur 36 mois | idem | idem |

À 10 simultanés pendant les heures ouvrées seulement, **Vast 5 cartes ≈ le coût d'un parc acheté,
sans les 65 k€ de mise de fonds et sans la colocation à trouver.**

## Les réserves à dire honnêtement

1. **Fiabilité 98.3 à 99.7 %** = 0.3 à 1.7 % d'indisponibilité. Un hôte peut mourir en plein appel.
   Parade : garder Modal en secours (le routage `up` le permet déjà), et ne réserver que des hôtes
   ≥ 99.5 % pour la production. L'Espagne à 0.612 $ est le moins cher **et** le moins fiable.
2. **Prix verrouillé seulement 1 à 5 mois.** Au-delà, renégociation. Ne pas bâtir un plan à 3 ans dessus.
3. **VRAM annoncée 45 Go** sur certains hôtes (pas 48) — suffisant pour nous, à noter.
4. **Bande passante en sus** (« plus bandwidth ») — négligeable à 2.5 Mbit/s par flux.
5. **Pas de facturation à la seconde** : c'est précisément le compromis (on paie la veille).

## Impact sur la facturation Kybernos

`kybernos-server/src/modules/billing/settings.ts:230-239` :

- `face_lite_cost_micro_usd_per_second: 553` (= 1.99 $/h, prix Modal).
- Sur Vast à 0.612 $/h, le coût réel tombe à **170 µ$/s**.
- Deux choix : baisser le prix utilisateur (argument commercial) ou garder 553 et améliorer la marge.
  À trancher, mais **le chiffre actuel deviendrait faux** si on bascule sans le toucher.
- `face_tail_seconds: 90` n'a plus de sens sur Vast (pas d'extinction à payer) — à neutraliser.

## Ce qu'il faut faire maintenant

Le benchmark de densité que j'ai proposé coûtait 1.99 $/h sur Modal ; il coûte **0.612 $/h sur Vast**,
sur une image déjà construite. C'est la même mesure, trois fois moins cher, et ça teste la cible
réelle en même temps.
