# Seuils de rentabilité et financement

Date : 2026-12-13 · Suite de la question de Miled : « au lieu de Fly.io, on bascule vers OVH et
Hetzner ? C'est quoi le seuil de rentabilité ? L'intérêt d'acheter, c'est que c'est éligible au
financement bancaire et à l'effet de levier. »

Hypothèses : 1 $ = 0,92 € · colocation 4U / 2 kW entre 500 et 800 €/mois · prêt matériel
36 mois à 6 % · Vast L40S réservé 0,612 $/h.

---

## 1. Oui pour le CPU : Fly → OVH / Hetzner

**Ce qu'on déplace :** les ordinateurs cloud des utilisateurs (1–2 vCPU, 1–4 Go). Ce sont des VM
banales, sans GPU, sans latence critique.

**Ce qu'on garde chez Fly :** l'API et la passerelle (aujourd'hui `kybernos-dev-server.fly.dev`).
Fly excelle pour ça : anycast mondial, cold start rapide, pas de serveur à gérer. On ne remplace
pas Fly, **on lui retire la charge lourde**.

### Le seuil, et il est bas

| | Coût/machine/mois |
|---|---:|
| Fly `1x2g` (Paris) | 13,25 € |
| Serveur dédié 128 Go (~90 €/mois, ~50 machines) | **1,90 €** |

**Seuil : ~7 machines éveillées en permanence.** Un serveur dédié à 90 €/mois s'amortit face à
7 machines Fly à 13,25 €.

Autrement dit : **dès que tu as une dizaine d'utilisateurs actifs en continu, tu loues un dédié.**
Pas 1 000. Dix.

Réserve : Fly facture à la seconde et endort les machines. Si tes utilisateurs sont très
occasionnels, Fly peut rester moins cher. À vérifier sur les vrais relevés d'usage.

---

## 2. Non pour le CPU : ne pas acheter, ne pas coloquer

C'est contre-intuitif, mais le calcul est sans appel.

| Voie | €/machine/mois | Mise de fonds |
|---|---:|---:|
| Fly | 13,25 € | 0 |
| **Dédié loué (Hetzner/OVH)** | **1,90 €** | **0** |
| Colocation amortie (10 k€/36 mois + 300 €) | 4,45 € | 10 k€/serveur |

**Acheter du CPU coûte 2,3× plus cher que le louer**, parce qu'un hébergeur comme Hetzner
amortit son matériel sur des milliers de machines et l'achète en volume. Tu ne peux pas gagner
cette bataille.

**Conclusion : pour le CPU, on ne met jamais de capex.** Louer, toujours.

---

## 3. Pour le GPU : le seuil est très élevé

C'est là que le débat se joue vraiment.

### Coût d'un nœud possédé (4 cartes)

| Poste | Montant |
|---|---:|
| 4× A40 reconditionnée à 4 000 € | 16 000 € |
| Serveur 4U, 64 cœurs, 512 Go | ~10 000 € |
| **Total** | **26 000 € HT** |
| Amorti 36 mois | 722 €/mois |
| Colocation 4U / 2 kW | 500 à 800 €/mois |
| **Total mensuel** | **1 222 à 1 522 €** |
| **Par carte** | **305 à 380 €/mois** |

### Coût de la même capacité chez Vast

4 cartes L40S réservées 24/7 : 4 × 447 $ = **1 788 $/mois ≈ 1 645 €**.

### Le seuil de rentabilité, en heures

Une carte possédée coûte 305 à 380 €/mois **quoi qu'il arrive**. Une carte Vast coûte
0,56 €/heure, **uniquement quand elle tourne**.

> **Seuil : 545 à 680 heures par mois — soit 18 à 22 heures par jour.**

**Traduction : posséder une carte ne devient rentable que si elle tourne presque 24 h/24.**
En dessous, louer gagne. C'est le cas d'un service d'appels vidéo qui a des creux la nuit.

### Et la mauvaise nouvelle

Une A40 est **20 à 30 % plus lente** qu'une L40S. Donc à 355 €/mois la carte possédée contre
411 €/mois la L40S louée, **on paie moins cher pour du matériel plus lent**. L'avantage réel est
quasi nul.

Même en achetant des L40S neuves à 6 700 € : 36 800 € financés + colo = 455 €/carte/mois,
**plus cher que Vast**.

> **À ces prix, acheter du GPU n'est pas rentable.** Pas de peu : franchement.

---

## 4. L'effet de levier — tu as raison sur le principe, mais attention

C'est un vrai argument, et il est souvent décisif. Traitons-le sérieusement.

### Ce que le financement fait vraiment

Un prêt ne réduit **pas** le coût total — il l'augmente (6 % d'intérêts). Ce qu'il change, c'est
**qui paie et quand** :

| | Achat comptant | Crédit-bail 36 mois à 6 % |
|---|---:|---:|
| Sortie immédiate | 26 000 € | **0 €** |
| Charge mensuelle | 0 € (mais 26 k€ immobilisés) | **791 €** |
| Colo | 700 € | 700 € |
| **Total/mois** | 700 € + capital bloqué | **1 491 €** |

**L'intérêt réel du levier n'est pas de gagner de l'argent : c'est de ne pas immobiliser de
trésorerie.** C'est précieux pour une startup — 26 000 € de cash, c'est plusieurs mois de
runway.

### La condition pour que le levier soit gagnant

> Le levier ne vaut que si **l'actif rapporte plus que le coût du capital**.

- **CPU** : l'actif rapporte 1,90 €/machine en location contre 4,45 €/mois en propriété.
  → **Le levier amplifierait une mauvaise décision.** Emprunter pour perdre de l'argent.
- **GPU** : à 24/7, la propriété est à peine moins chère que la location.
  → **Le levier rend le cash-flow neutre**, mais ne crée pas de valeur.

### Les autres avantages réels du matériel acheté

Ceux-là sont légitimes et ne se chiffrent pas dans un tableau :

1. **Garantie de capacité.** Vast peut augmenter ses prix ou ne plus avoir d'hôte disponible.
   Ta carte, elle, est là.
2. **Souveraineté.** Les données ne quittent pas ton infrastructure. Argument commercial fort
   en Europe.
3. **Actif au bilan.** Du matériel finance du matériel ; une facture Vast ne finance rien.
   C'est exactement ton point, et il est juste.
4. **Indépendance fournisseur.** Une panne Vast ne devient pas ta panne.

### Les risques du levier, qu'il faut nommer

- **Charge fixe contre revenu variable.** 791 €/mois d'échéance tombent même sans client. C'est
  le risque numéro un d'une jeune structure.
- **Dépréciation plus rapide que le prêt.** Une GPU vit 3 à 4 ans ; un prêt sur 5 ans te fait
  payer une carte obsolète. Ne jamais financer du GPU au-delà de 36 mois.
- **La banque prête à une société, pas à un projet.** Il faut des comptes, un historique, ou une
  garantie personnelle. Le crédit-bail est souvent la seule porte ouverte au début.
- **Valeur de revente faible.** Une A40 reconditionnée achetée 4 000 € en vaudra 1 500 € dans
  3 ans. La banque le sait et réduit son financement.

---

## 5. La règle qui sort de tout ça

> **Louer le CPU. Louer le GPU en pointe. Acheter seulement la charge de base permanente, et
> seulement sous les seuils de prix — jamais pour économiser, mais pour la garantie de capacité
> et la souveraineté.**

Concrètement, le bon usage du levier :

- **Ne jamais emprunter pour du CPU** (le locatif gagne).
- **Emprunter pour les 1 à 2 cartes toujours chaudes** si et seulement si elles tournent plus de
  18 h/jour — ce qui est précisément l'objectif « une carte toujours chaude ».
- **Louer tout le reste** : les pics d'appels, le batch MiniMax H3, les rendus ponctuels.

C'est un modèle hybride classique : **base possédée, pointe louée.**

## 6. Les chiffres à surveiller pour décider

| Indicateur | Seuil | Où le lire |
|---|---|---|
| Machines éveillées en continu | **> 10** | Relevés Fly |
| Heures d'appel vidéo par jour | **> 18 h/carte** | Logs Modal/Vast |
| Taux d'occupation des cartes | **> 75 %** | Idem |
| Facture GPU mensuelle | **> 1 200 $ sur 2 mois** | Facture Modal |

Tant qu'aucun de ces seuils n'est franchi, **on loue et on encaisse la marge.**
