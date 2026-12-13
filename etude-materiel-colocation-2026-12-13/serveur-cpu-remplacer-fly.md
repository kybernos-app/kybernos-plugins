# Remplacer Fly.io en colocation — le nœud CPU

Date : 2026-12-13 · Question de Miled : quel matériel viser pour héberger les ordinateurs cloud
Kybernos (les « cloud computers » des utilisateurs) en colocation plutôt que chez Fly.io.

---

## 1. Ce qu'on remplace exactement

Chez Fly.io, un ordinateur cloud Kybernos est une **petite VM Linux** : 1 à 2 vCPU partagés,
1 à 4 Go de RAM, 2 à 50 Go de disque. Elle fait tourner l'agent, les fichiers, le code de
l'utilisateur. **Aucun GPU.**

Donc le matériel à viser n'a **rien à voir** avec le nœud GPU : ni carte graphique, ni
alimentation de 2 kW, ni châssis 4U. C'est un serveur de virtualisation classique.

## 2. Le calcul qui décide de tout

Le prix Fly vient de `kybernos-server/src/modules/computers/pricing.ts` : **6 $ par Go de RAM et
par mois**, plus 2,19 $ par vCPU partagé, times le facteur de région (Paris 1,135).

| Taille | Coût Fly/mois (Paris) |
|---|---:|
| `1x1g` | 7,59 $ |
| `1x2g` | **14,40 $** |
| `2x4g` | 28,82 $ |

**La RAM est le poste dominant** : 4 Go coûtent 24 $/mois à eux seuls. C'est ce qui rend le
self-hosting intéressant.

### Le serveur, à l'envers

Un serveur 2U avec 512 Go de RAM et 32 cœurs EPYC :

- Achat : **~10 000 € HT** amorti sur 36 mois = 278 €/mois
- Colocation 1U/2U, ~500 W : **~300 €/mois** (place + énergie + réseau)
- **Total : ~578 €/mois**

Combien de machines dessus ? 512 Go / 2 Go = 256 en RAM, mais on garde de la marge, et le CPU
(32 cœurs × 4 de surréservation) plafonne autour de 128 vCPU. Réaliste : **120 à 150 machines
`1x2g`**.

→ **~4,45 € par machine et par mois**, contre 14,40 $ chez Fly. **Environ 3× moins cher.**

### Le seuil de bascule

578 €/mois ÷ 14,40 $/mois ≈ **40 machines** pour qu'un serveur s'amortisse.
Avec **deux** serveurs (redondance obligatoire en production) : **~80 machines**.

C'est beaucoup plus tôt que les 1 000 utilisateurs. Mais attention au § 5.

---

## 3. Le cahier des charges — serveur CPU

| Élément | Minimum | Idéal | Pourquoi |
|---|---|---|---|
| **CPU** | **32 cœurs** (AMD EPYC ou Xeon Gold) | **48–64 cœurs** | Beaucoup de petites VM : c'est le nombre de cœurs qui compte. Privilégier la fréquence (≥ 3 GHz), le travail d'agent est peu parallèle. |
| **Socket** | **1× EPYC** | 2× Xeon | Un EPYC donne 128 lignes PCIe et 12 canaux DDR5 à lui seul — moins cher qu'un bi-Xeon. |
| **RAM** | **512 Go DDR5 ECC RDIMM** | 768 Go–1 To | C'est le vrai facteur limitant : 2 Go par machine × 150. |
| **Disque système** | 2× 2 To NVMe **en miroir** | idem | Une panne de disque ne doit pas tuer 150 utilisateurs. |
| **Disque volumes** | 4× 4 To NVMe (RAID10) | 6× 8 To | Les volumes utilisateurs (2 à 50 Go chacun). |
| **Réseau** | **2× 10 GbE** | 2× 25 GbE | Redondance réseau obligatoire. |
| **Virtualisation** | KVM (Proxmox VE ou libvirt), AMD-V/SVM + IOMMU | idem | Fly fait tourner des microVMs Firecracker ; KVM est l'équivalent accessible. |
| **Gestion** | **IPMI / BMC** | idem | Redémarrer à distance. |
| **Alimentation** | 2× 800 W redondantes | 2× 1200 W | Pas de GPU : 500 W suffisent largement. |
| **Châssis** | 1U ou 2U | 2U (plus de baies) | Rien à refroidir de monstrueux. |

**Budget** : ~10 000 € HT par serveur · ~300 €/mois de colocation.
**Puissance** : ~400–600 W par serveur, contre 2 kW pour un nœud GPU.

## 4. Combien de serveurs selon la charge

| Utilisateurs actifs | Serveurs nécessaires | Investissement | Coût/mois |
|---|---:|---:|---:|
| 50 | 1 | 10 k€ | 578 € |
| 150 | 1 + 1 secours | 20 k€ | 1 156 € |
| 500 | 4 + 1 secours | 50 k€ | 2 890 € |
| 1 000 | 8 + 1 secours | 90 k€ | 5 200 € |

À 1 000 utilisateurs, Fly coûterait **14 400 $/mois** (172 800 $/an) en matériel brut.
Le self-hosted revient à ~5 200 €/mois. **Retour sur investissement : ~7 mois.**

C'est un arbitrage **beaucoup plus favorable que celui du GPU** (48 mois). Pourquoi ? Parce que
Fly facture la RAM 6 $/Go/mois, un prix de plateforme, alors que la RAM est devenue une
marchandise bon marché.

## 5. Les trois réserves à ne pas oublier

1. **La redondance n'est pas optionnelle.** Un serveur qui tombe = 150 utilisateurs sans bureau.
   Deux serveurs minimum dès qu'il y a des clients payants, avec réplication des volumes.
2. **Tu deviens l'exploitant.** Fly fournit l'anycast mondial, l'anti-DDoS, les sauvegardes, la
   surveillance, et quelqu'un d'astreinte. En colo, c'est toi — ou un prestataire à payer.
3. **Une seule région.** Fly a 18 régions ; ta colocation en a une. Un utilisateur à Singapour
   aura de la latence. À 1 000 utilisateurs majoritairement européens, c'est acceptable.

## 6. L'alternative à examiner avant d'acheter : le bare metal loué

Pour du CPU pur, **la colocation n'est pas forcément la bonne réponse**. Les hébergeurs allemands
(Hetzner, OVH, Contabo) louent du serveur dédié avec 128 Go de DDR5 et NVMe pour de l'ordre de
**70 à 120 €/mois** — sans investissement, sans colocation à négocier, sans matériel à surveiller.

Un tel serveur porte 40 à 60 machines `1x2g`, soit **2 à 3 € par machine** — comparable, voire
meilleur, que la colocation amortie, et **avec zéro capex**.

Le calcul à faire au moment venu :

| Voie | Coût/machine/mois | Mise de fonds | Effort |
|---|---:|---:|---|
| Fly.io | 14,40 $ | 0 | Nul |
| Bare metal loué | ~2–3 € | 0 | Faible |
| Colocation amortie | ~4,45 € | 10 k€/serveur | Élevé (ops) |

**Conclusion honnête : pour le CPU, la colocation ne devient intéressante qu'à partir d'une
dizaine de serveurs.** Avant cela, louer du dédié bat la colocation sur tous les tableaux. C'est
l'inverse du GPU, où la colocation est la seule voie.

---

## 7. En une phrase

**Pour remplacer Fly : un 2U mono-EPYC 32–64 cœurs, 512 Go de DDR5 ECC, NVMe en miroir, double
10 GbE, KVM/Proxmox — ~10 000 € HT — mais avant d'acheter, comparer avec un serveur dédié loué à
~100 €/mois, qui gagne presque toujours tant qu'on a moins de 10 machines.**
