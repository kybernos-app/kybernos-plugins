# Mesure Modal + architecture hybride souveraine (Q1)

Date : 2026-12-13 · Contexte : plusieurs centaines de clients sur Fly.io dès le premier trimestre,
objectif d'une offre hybride avec option souveraine.

---

## 1. La mesure Modal — le résultat avant tout

Relevé via `modal app logs` sur les deux apps (`kybernos-flashhead`, `kybernos-gpu`), historique
complet conservé : **96 lignes**.

| Événement | Nombre |
|---|---:|
| **Appels vidéo réels** (websocket `/ws`) | **0** |
| Conversations terminées (`call ended`) | **0** |
| Démarrages à froid terminés (`ready in`) | **0** |
| Requêtes `/reserve` (réserve chaude) | 32 |

**Conclusion : le service n'a jamais servi un seul appel vidéo réel.** Les 32 événements sont des
requêtes de réserve, d'une durée de 3 à 6 secondes chacune — soit environ **1,70 $ de GPU au
total**, sur toute la vie du service.

### Ce que ça implique

**Il n'existe aucune donnée d'occupation.** Pas de taux d'utilisation, pas de durée moyenne
d'appel, pas de pointe. La question « est-ce qu'on achète ? » n'a pas de réponse chiffrée
aujourd'hui — elle en aura une après les premiers vrais appels.

Toute décision d'achat GPU prise maintenant serait **un pari, pas un investissement**. Ce n'est
pas un reproche : c'est simplement que le produit n'a pas encore rencontré son usage.

**Bonne nouvelle : la réserve chaude fonctionne** et coûte une misère quand personne n'appelle.
Le mécanisme est sain, il attend des clients.

---

## 2. Le vrai sujet du Q1 : le CPU, pas le GPU

Plusieurs centaines de clients sur des ordinateurs cloud, ça n'a **rien à voir** avec le GPU.
C'est un problème de machines virtuelles — et c'est là que l'argent se joue, tout de suite.

### Ce que coûte Fly à cette échelle

| Clients | Coût Fly/mois (1x2g, Paris) |
|---:|---:|
| 100 | 1 325 € |
| 300 | **3 975 €** |
| 500 | **6 625 €** |

### Ce que coûte un serveur dédié

Un serveur 128 Go de RAM porte ~50 machines `1x2g` (2 Go chacune, avec marge).

| Clients | Serveurs | **Hetzner** (~90 €/u) | **OVH/Scaleway** (~200 €/u) |
|---:|---:|---:|---:|
| 100 | 2 | 180 € | 400 € |
| 300 | 6 | **540 €** | **1 200 €** |
| 500 | 10 | **900 €** | **2 000 €** |

### L'économie

| Clients | Fly | Hetzner | OVH (souverain) |
|---:|---:|---:|---:|
| 300 | 3 975 € | **−3 435 €/mois** | **−2 775 €/mois** |
| 500 | 6 625 € | **−5 725 €/mois** | **−4 625 €/mois** |

**Sur un trimestre à 300 clients, c'est 8 000 à 10 000 € de marge récupérée.** Sans acheter une
seule machine, sans emprunt, sans colocation.

---

## 3. Souveraineté ≠ possession du matériel

C'est le point à clarifier, parce qu'il coûte cher quand on le confond.

> **Une offre souveraine se définit par la juridiction des données et du prestataire — pas par le
> fait de posséder les serveurs.**

Un serveur loué chez **OVHcloud** (Roubaix, Gravelines) ou **Scaleway** (Paris) est :

- hébergé en France,
- exploité par une société de droit français,
- soumis au droit européen (RGPD, cloud act non applicable),
- avec des engagements de localisation contractualisables.

**C'est souverain.** Posséder le métal n'ajoute rien juridiquement — ça ajoute seulement du capex,
des ops et des pannes à gérer.

Ce que la possession apporte réellement, et qui n'est pas juridique :

| Bénéfice | Réel ? |
|---|---|
| Juridiction française | ❌ Déjà acquise en louant à OVH/Scaleway |
| Indépendance fournisseur | ✅ Oui, mais marginal face à un gros hébergeur |
| Garantie de capacité | ✅ Oui, si l'hébergeur est en tension |
| Actif au bilan / financement | ✅ Oui, mais seulement si l'actif est rentable |
| Coût plus bas | ❌ **Non — c'est l'inverse pour le CPU** |

**Conclusion : l'offre souveraine se construit avec OVH ou Scaleway, pas avec une armoire en
colocation.** La colocation ne redevient pertinente que pour le GPU, et seulement sous condition
d'occupation (voir § 4).

---

## 4. Le GPU souverain : la seule brique où la colo se discute

C'est le seul endroit où « posséder » a un sens — parce qu'aucun hébergeur ne loue du GPU souverain
bon marché.

Mais la condition reste la même, et elle n'est pas remplie aujourd'hui :

> **Une carte possédée ne bat la location qu'au-delà de 18 à 22 heures d'utilisation par jour.**

Avec **zéro appel réel** mesuré, on est à 0 heure. Le seuil est donc à des années-lumière.

**Le plan correct pour le GPU souverain :**

1. **Maintenant** : Modal / Vast pour les pics. Coût réel mesuré : ~1,70 $ au total.
2. **Premiers clients vidéo** : mesurer les heures d'appel réelles, semaine par semaine.
3. **Si et seulement si** une carte dépasse 18 h/jour de façon stable : acheter **une** carte
   (financée), la mettre en colo française, garder la location pour les pics.

C'est le modèle « base possédée, pointe louée » — mais la base est aujourd'hui vide.

---

## 5. L'architecture hybride à trois étages

| Étage | Rôle | Où | Pourquoi |
|---|---|---|---|
| **1. Bord / API** | Routage, auth, latence | **Fly.io** (garder) | Anycast mondial, cold start rapide, zéro ops. C'est son métier. |
| **2. Ordinateurs cloud** | Les VM des utilisateurs | **OVH / Scaleway (souverain)** ou **Hetzner (standard)** | 3 à 7× moins cher que Fly, sans capex. |
| **3. GPU** | Avatar vidéo, LLM, images | **Modal / Vast** (loué) → **colo** (seulement si 18 h/j) | Aucune donnée d'usage aujourd'hui. |

### Deux gammes commerciales

| Offre | Socle | Argument | Prix possible |
|---|---|---|---|
| **Standard** | Hetzner (Allemagne, UE) | Le moins cher | Référence |
| **Souverain** | OVHcloud / Scaleway (France) | « Données en France, droit français » | **+20 à 30 %** |

Le surcoût réel du souverain est de **~800 €/mois à 300 clients** (1 200 € contre 540 €). C'est
largement absorbable dans un prix premium — et c'est un vrai argument de vente en Europe.

**⚠️ Attention : la charge GPU ne peut pas être souveraine en France pour MiniMax H3** (licence
interdisant le self-hosted en UE). H3 reste hors UE, quoi qu'on fasse. À dire clairement dans
l'offre, sous peine de promesse impossible.

---

## 6. Ce qu'il faut faire, dans l'ordre

1. **Ce trimestre** — migrer les ordinateurs cloud vers OVH/Scaleway (souverain) et/ou Hetzner
   (standard). Économie immédiate de 2 800 à 5 700 €/mois à 300–500 clients.
2. **Garder Fly** pour l'API et le routage. Ne pas tout déménager.
3. **Ne rien acheter.** Ni CPU, ni GPU. Aucune donnée ne le justifie.
4. **Instrumenter les appels vidéo** dès les premiers clients : durée, heure, concurrence.
   C'est cette donnée qui déclenchera — ou non — l'achat GPU dans 2 à 3 trimestres.

## 7. En une phrase

**Le Q1 se gagne sur le CPU (migration Fly → OVH/Hetzner, plusieurs milliers d'euros par mois),
pas sur le GPU — et le souverain s'obtient en louant français, pas en achetant des serveurs.**
