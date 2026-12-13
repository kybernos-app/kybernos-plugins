# Alternative R9700 sans prépaiement de 25 € — vérifiée le 13/12/2026

Contexte : HOSTKEY exige 25,32 € de crédit (AddFunds) avant déploiement, même en
horaire 0,47 €/h. Commande annulée par Miled (facture 664632 Cancelled, 0 €).
Critère cherché : RDNA4 (R9700/RX 9070 XT) à l'heure, cash-out réel ≤ ~6 € pour
un test de ~2 h, pas d'abonnement.

## Candidats vérifiés (pages officielles, 13/12/2026)

| Loueur | Carte | Prix | Cash-out minimum | Dispo | Limites |
|---|---|---|---|---|---|
| RentGPUPower | R9700 32 Go | ~0,35 $/h (0,25 $ dernier offert le 30/11), facturé à la seconde | Exemple officiel : 5 $ de crédit = 5,78 $ payés (frais Stripe 4,99 % + 0,49 $), crédits jamais expirants | **Aucune R9700 en ligne aujourd'hui** (ni RX 9070 XT) ; hôtes pair-à-pair intermittents | Machine d'un particulier : CPU inconnu/partagé → test de compatibilité GPU OK, mesure CPU/densité invalide. Escrow, remboursement auto si arrêt |
| OctaSpace CUBE | R9700 32 Go | dès ~0,60 $/h en Europe (3 GPU dispo en EU), facturé à la minute | **5 USDC minimum** (dépôt USDC sur Base), pas d'abonnement | Disponible maintenant (192 R9700 en ligne au total, 35 % louées) | Paiement crypto = friction ; nœuds pair-à-pair (owners), CPU variable selon nœud |
| DEGIMA AI | R9700 32 Go | dès 0,40 $/h, par heure commencée | Crédit de bienvenue à l'inscription Google, sans CB ; montant non publié | Sur demande (cloud dédié Radeon, pods SSH ROCm) | **CGV §1 : réservé aux résidents US** — inéligible proprement depuis l'UE |
| Nextify | R9700 32 Go | 0,411 $/h (VM 4 vCPU/16 Go) | 5 $ de crédit après paiement de 5 $ par CB | **Out of stock** (13/12) | À re-vérifier plus tard |
| iGPU.tw | R9700 32 Go | 30 NT$/h | Prépayé, à l'heure | **Épuisé** (« 已滿 » sur la page prix) | Taïwan |

## Verdict

- **Disponible maintenant, cash-out ~5 € : OctaSpace** (dépôt 5 USDC, ~0,60 $/h en
  Europe, facturé à la minute). Le test de 2 h consommerait ~1,20 $, le reste du
  dépôt (environ 3,80 USDC) resterait en solde.
- **Le moins cher mais pas disponible : RentGPUPower** (5,78 $ pour 5 $ de crédit,
  à la seconde). Il faudrait attendre qu'un hôte R9700 se connecte — aucune date
  garantie, et machine de particulier.
- DEGIMA écarté sur les CGV (US uniquement), Nextify et iGPU.tw écartés pour
  rupture de stock au 13/12.
- HOSTKEY reste l'option dédiée la plus propre, mais au prix d'un crédit de
  25,32 € réutilisable — refusé par Miled le 13/12.

Dans tous les cas pair-à-pair (OctaSpace, RentGPUPower), le test validé sera le
**niveau 1** (`test-r9700.sh` : torch ROCm voit `gfx1201`, `xfuser` OK, repli
SDPA, puis inférence lite). La mesure CPU x264 de densité restera à refaire sur
machine dédiée — elle ne sera pas crédible sur le PC d'un hôte.

## Crédit gratuit — vérifié le 13/12/2026

- **AMD AI Developer Program → 100 $ de crédits AMD Developer Cloud (gratuits).**
  Programme gratuit sur inscription (compte AMD), demande des crédits via le
  formulaire « member perks » (choisir AMD Developer Cloud), vérification
  annoncée 2–3 jours ouvrés, crédits expirant 30 jours après activation.
  Carte disponible : **MI300X (CDNA3)**, pas la R9700 (RDNA4). Le test validera
  FlashHead sur ROCm (imports, repli SDPA, inférence lite, vitesse) mais pas le
  chemin RDNA4 `gfx1201` spécifique — déjà couvert par l'audit code (`xfuser`
  supporte explicitement RDNA4). Sources : amd.com/developer/resources/cloud-access/amd-developer-cloud.html,
  developer.amd.com/resources (FAQ programme), guide « How to Claim AMD Cloud
  Credits » (22/06/2026).
- DEGIMA : crédit de bienvenue à l'inscription Google (montant non publié),
  R9700 à 0,40 $/h — mais CGV §1 réservées aux résidents US : pas une voie propre
  depuis l'UE.
- OctaSpace : aucun crédit gratuit ; dépôt minimum 5 USDC obligatoire et
  **non remboursable** (docs.octa.space/billing).
- RentGPUPower : aucun crédit gratuit trouvé ; premier paiement dès 5 $.
- Nextify : 5 $ payés = 5 $ de crédit ; rupture de stock sur R9700.
- HOSTKEY : aucun essai gratuit trouvé. Les 5 € ajoutés par Miled sont du crédit
  de compte HOSTKEY (pas perdus au sens comptable, mais non remboursables en
  général et inutilisables tant qu'on n'y déploie rien).
