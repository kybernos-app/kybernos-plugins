# Seuil de rentabilité de l'achat — le calcul complet, financement inclus

Date : 2026-12-13 · Demande de Miled : l'achat est finançable par crédit bancaire, parfois à taux
zéro. Calculer le seuil de rentabilité réel.

---

## 1. La formule, une fois pour toutes

Le financement ne change pas le coût total quand le taux est nul — il change **la charge
mensuelle**. Le seuil se calcule donc en heures d'utilisation par mois :

> **Seuil (heures/mois) = (mensualité du prêt + quote-part de colocation) ÷ prix de location horaire**
>
> **Seuil (jours) = seuil en heures ÷ 30,4**

Et la règle de décision :

- **Utilisation réelle > seuil** → acheter
- **Utilisation réelle < seuil** → louer

Tout le reste (souveraineté, garantie de capacité, actif au bilan) s'ajoute **par-dessus** ce
calcul, ce sont des bonus, pas des substituts.

---

## 2. Le prix de location auquel se comparer — et c'est là que tout se joue

Il y a **trois** références de location, et elles donnent trois seuils très différents.

| Référence | Prix | Souverain ? | Source |
|---|---:|---|---|
| **Vast.ai** L40S réservé | 0,61 $/h ≈ **0,56 €/h** | ❌ Non | Relevé du 13-12-2026 |
| **OVHcloud** L40S, à l'heure | 1,80 $/h ≈ **1,66 €/h** | ✅ **France (Gravelines)** | [gpu.fly/ovhcloud](https://gpu.fly/provider/ovhcloud/) |
| **OVHcloud** L40S, engagement mensuel | ≈ moitié de l'horaire ≈ **0,83 €/h** | ✅ France | Idem (« monthly rate, about half the hourly one ») |
| **Scaleway** L40S | dès **1,47 €/h** | ✅ France (Paris) | [scaleway.com/pricing/gpu](https://www.scaleway.com/en/pricing/gpu/) |

**C'est le cœur du sujet :** Vast est 3× moins cher qu'OVH, mais **Vast n'est pas souverain**.
Comparer un serveur acheté à Vast n'a aucun sens si l'objectif est une offre souveraine.

> **Pour une offre souveraine, la référence de location est OVH ou Scaleway — pas Vast.**
> Et à ce prix-là, l'achat devient très vite rentable.

---

## 3. Le coût d'un nœud possédé, avec financement

Nœud de 4 cartes : **4 × A40 à 4 000 € + serveur 10 000 € = 26 000 € HT**.
Colocation 4U / 2 kW : **700 €/mois** (fourchette 500–800 selon le site).

### Charge mensuelle selon le financement

| Durée | Taux | Mensualité | + colo | **Total/mois** | **Par carte** |
|---|---:|---:|---:|---:|---:|
| 24 mois | 0 % | 1 083 € | 700 € | 1 783 € | **446 €** |
| **36 mois** | **0 %** | **722 €** | 700 € | **1 422 €** | **356 €** |
| 48 mois | 0 % | 542 € | 700 € | 1 242 € | 311 € |
| 60 mois | 0 % | 433 € | 700 € | 1 133 € | 283 € |
| 36 mois | 3 % | 758 € | 700 € | 1 458 € | 365 € |
| 36 mois | 6 % | 791 € | 700 € | 1 491 € | 373 € |

**À taux zéro, la mensualité est exactement le capital divisé par la durée.** Le coût total reste
26 000 € : le crédit ne coûte rien, il étale seulement.

### Coût par carte-heure selon l'utilisation (36 mois, 0 %, 356 €/mois)

| Utilisation | Heures/mois | Coût réel |
|---|---:|---:|
| 24 h/24 | 730 | **0,49 €/h** |
| 16 h/jour | 486 | 0,73 €/h |
| 10 h/jour | 304 | **1,17 €/h** |
| 6 h/jour | 182 | 1,95 €/h |

---

## 4. Les seuils — le tableau que tu demandais

**Heures d'utilisation par mois (et par jour) à partir desquelles l'achat bat la location.**

| Référence de location | Prix | Seuil 24 mois | **Seuil 36 mois** | Seuil 60 mois |
|---|---:|---:|---:|---:|
| **OVHcloud, engagement mensuel** | 0,83 €/h | *toujours* | ***toujours*** | *toujours* |
| **OVHcloud, à l'heure** | 1,66 €/h | 269 h (8,8 j) | **215 h (7,1 j)** | 171 h (5,6 j) |
| **Scaleway, à l'heure** | 1,47 €/h | 303 h (10,0 j) | 242 h (8,0 j) | 193 h (6,3 j) |
| **Vast.ai, réservé** | 0,56 €/h | 797 h (26 j) | **636 h (21 j)** | 506 h (17 j) |

### Lecture directe

> **Face à OVH en engagement mensuel : l'achat gagne toujours.** 356 €/mois la carte possédée
> contre ~604 €/mois la carte louée. Aucune condition d'utilisation.
>
> **Face à OVH à l'heure : l'achat gagne dès 7 heures par jour.** C'est le seuil à retenir pour
> une offre souveraine — il est très atteignable.
>
> **Face à Vast : l'achat ne gagne qu'au-delà de 21 heures par jour.** Autrement dit, quasiment
> jamais — et Vast n'est pas souverain de toute façon.

**Conclusion : le seuil dépend entièrement de la gamme que tu vends.**

- Offre **standard** (non souveraine) → **louer** (Vast). Acheter n'a pas de sens.
- Offre **souveraine** → **acheter**. Le seuil de 7 h/jour est largement franchi par un service
  d'appels vidéo en journée.

Et ce raisonnement est **exactement l'inverse** de ce que je disais avant — parce que je comparais
au prix Vast. Avec la bonne référence (OVH souverain), ton intuition sur le financement était
juste.

---

## 5. Le cas du CPU — le calcul, avec 0 %

Serveur 512 Go / 32 cœurs : **10 000 €**, colocation 2U ~300 €/mois, **200 machines `1x2g`**.

| Financement | Mensualité | + colo | Par machine |
|---|---:|---:|---:|
| 36 mois, 0 % | 278 € | 300 € | **2,89 €** |
| 60 mois, 0 % | 167 € | 300 € | **2,34 €** |

### Comparaison

| Voie | €/machine/mois | Souverain ? |
|---|---:|---|
| **Serveur possédé** (0 %, 60 mois) | **2,34 €** | ✅ (colo France) |
| OVHcloud dédié 128 Go (~150–200 €/50 machines) | 3,0–4,0 € | ✅ |
| Hetzner dédié (~90 €/50 machines) | 1,80 € | ❌ (Allemagne) |
| Fly.io `1x2g` | 13,25 € | ❌ |

**Face à OVH dédié : le serveur possédé gagne** (2,34 € contre 3–4 €).
**Face à Hetzner : la location gagne** — mais Hetzner n'est pas souverain au sens strict.

> **Seuil CPU : ~50 machines par serveur possédé**, soit **50 clients actifs et éveillés en
> permanence**. En dessous, un dédié loué suffit.

---

## 6. Ce que le taux zéro change vraiment — et ce qu'il ne change pas

### Ce qu'il change

- **La trésorerie.** 26 000 € restent dans la caisse. Sur une jeune structure, c'est plusieurs
  mois de runway. C'est le vrai bénéfice, et il est considérable.
- **Le seuil de rentabilité.** À 6 %, la mensualité passe de 722 à 791 € (+10 %) : le seuil monte
  d'environ 10 %. Le taux zéro abaisse donc le seuil de 10 %, pas de 50 %.
- **La comparabilité.** Sans intérêts, posséder ne coûte que l'amortissement + la colo. Le
  raisonnement reste propre.

### Ce qu'il ne change pas

- **Le coût total.** À 0 %, tu paies 26 000 € ; à 6 %, 28 476 €. Le crédit ne rend pas le matériel
  moins cher, il rend la sortie de trésorerie supportable.
- **La dépréciation.** Une GPU vit 3–4 ans. **Ne jamais financer du GPU au-delà de 36 mois** :
  tu paierais une carte obsolète. C'est la limite dure, quel que soit le taux.
- **Le risque d'exploitation.** L'échéance tombe même sans client. À 0 % elle est plus faible,
  mais elle tombe.

### La règle

> **Durée du prêt ≤ durée de vie de l'actif.** 36 mois maximum pour une GPU, 60 mois pour un
> serveur CPU. Jamais l'inverse, même à taux zéro.

---

## 7. La réponse en trois lignes

1. **Offre souveraine, GPU** → **acheter**, dès **7 h/jour** d'appel (seuil OVH horaire), ou
   immédiatement face à un engagement mensuel OVH. Financement 36 mois, taux zéro.
2. **Offre souveraine, CPU** → **acheter** dès **~50 machines par serveur** (2,34 €/machine).
   Financement 60 mois.
3. **Offre standard** → **louer** (Vast pour le GPU, Hetzner pour le CPU). Acheter n'y gagne jamais.

**Le seuil dépend de la gamme vendue, pas du matériel.** C'est la conclusion qui compte.
