# Offres H100 en Europe — relevé du 13-12-2026

Seuil d'achat retenu dans l'étude : **~16 000 € HT** (en dessous, la H100 peut battre les cartes
moyennes sur le coût par utilisateur simultané, si la densité est validée par benchmark).

⚠️ **PCIe uniquement pour nous.** Les versions **SXM** (vendant moins cher) sont des modules qui
exigent une carte-mère HGX/baseboard spéciale : inutilisables dans un serveur PCIe classique.
Les offres SXM ci-dessous sont listées pour mémoire, à écarter sauf achat d'un nœud HGX complet.

## Offres PCIe achetables (format serveur standard)

| # | Offre | Prix HT | État / garantie | Stock | Lien |
|---|---|---:|---|---|---|
| 1 | **HydraGPU — H100 80 Go PCIe reconditionnée** | **9 664 €** | Testée, garantie 12 mois | En stock, entrepôt EU, 48 h | hydragpu.com/nvidia-h100-80gb-pcie-refurbished.html |
| 2 | **GB Computers (NL) — H100 PCIe** | **9 920 €** | À confirmer (TVA/garantie) | En stock | gbcomputers.nl/products/nvidia-h100-pcie |
| 3 | **Genius HPC — H100 80 Go PCIe occasion testée** | **10 737 €** | Garantie 18 mois | Stock secondaire (used & tested) | geniushpc.com/secondary-market/nvidia-h100-80gb-pcie |
| 4 | **HydraGPU — H100 80 Go PCIe neuve (OEM)** | **14 202 €** | Garantie 12 mois annoncée (catalogue : 3 ans OEM à reconfirmer) | En stock annoncé, 48 h EU | hydragpu.com/nvidia-h100-80gb-pcie-new.html |
| 5 | **Genius HPC — H100 80 Go PCIe neuve** | dès **15 339 €** | Garantie selon canal, précisée dans l'offre | En stock (page vérifiée) | geniushpc.com/products/nvidia-h100-80gb-pcie |
| 6 | Creative Compute (UK) — H100 PCIe reconditionnée ex-datacenter | Sur devis | 12 mois + rapport de burn-in | Sur demande | creativecompute.co.uk |

## Offres SXM (à écarter sauf nœud HGX)

| Offre | Prix HT | Note |
|---|---:|---|
| Genius HPC — H100 SXM occasion testée | 10 106 € | Module seul, « no server/baseboard » — inutilisable tel quel |
| HydraGPU — H100 SXM5 reconditionnée | 11 597 € | Même réserve : baseboard HGX requis |

## Lecture économique (FlashHead lite, densité à valider par benchmark)

- À **9 664 €** (offre 1) : si la carte sert **3 flux** validés → **3 221 €/utilisateur**, mieux qu'une A40 (4 999 €).
  Si elle n'en sert que **2** → 4 832 €/utilisateur, équivalent A40. Si **1 seul** → mauvaise affaire.
- La densité réelle (2, 3 ou 4 flux) dépend du benchmark sous charge + de l'encodage x264 CPU
  (la H100 n'a pas de NVENC) — à mesurer avant tout achat en quantité.
- Rappel format : H100 PCIe = 350 W, passive, PCIe 5.0 ×16, 80 Go HBM2e à 2 To/s — compatible
  avec un serveur 4U classique, refroidissement du châssis à prévoir.

## Avant de payer

Reconfirmer prix/stock/garantie par écrit chez le vendeur (les pages fluctuent vite — ex. un
comparateur allemand affiche encore 71 400 €, prix facial sans rapport avec le marché réel reconditionné).
Facture EU avec TVA intracommunautaire, test à l'arrivée : burn-in 24 h, ECC sans erreur,
FlashHead temps réel par flux simultané.
