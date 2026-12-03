# Maquette — barre d'état du composer (v1)

Demande (1er décembre 2026) : *« Mettre les widgets en bas du composer, dans la nouvelle section après
Environment — voir le système Claude Code. Il faut faire une maquette. »*

Ouvrir **`index.html`** (double-clic, aucun serveur, aucune ressource réseau).

## Ce que la page montre

- **La barre d'état est dans le cadre du composer**, sous la zone de saisie, séparée par un filet : six métriques
  sur une ligne — débit (87 tok/s), cache (96 %), fichiers en attente (8, en ambre), mémoire (30 · 0),
  coût (0,04 $), anneau de contexte (10 %).
- **Une nouvelle section `Composer` dans le panneau de droite, juste après `Environment`** : six interrupteurs.
  Les éteindre retire réellement le widget de la barre — c'est le geste à juger.
- **Le clic sur « 8 fichiers à enregistrer »** ouvre la liste des fichiers, avec « Tout enregistrer » qui remet
  le compteur à zéro (et éteint le point ambre).
- **L'anneau de contexte** met la section `Context` en évidence, pour montrer le lien entre la barre et le panneau.
- **Thème clair et thème sombre**, tous deux pilotés par les mêmes jetons.

## Source de vérité

- **Les captures fournies par l'utilisateur** (trois captures de Claude Code, 1er décembre 2026) : la barre de
  métriques, le panneau `Context` (73 %, 291,7K/400K, barre empilée), le panneau `Environment`. Les valeurs
  affichées sont les leurs, reprises telles quelles (87 tok/s, 96 %, 8 fichiers, 30 · 0, 0,04 $, 10 %,
  220,9K/25,7K/16,4K/…).
- **Les jetons du moteur installé** : `@deepseek-ai/dsh-client-ui-theme/src/styles/design-platform.css`
  (135 alias `--dsw-alias-*`, palette `--dsw-static-*`, thème sombre sur `body[data-ds-dark-theme]`).
  Les valeurs de repli sont posées dans le bloc de jetons en tête du fichier, pour que la page s'ouvre partout.

## Limites, dites plutôt que cachées

- **Le kit maquette n'est pas installé sur cette machine** (`scripts/maquette-new.mjs`, `scripts/check-maquette.mjs`,
  `maquette-lib.mjs` absents) : pas de contrat exécutable, pas de planche automatique. La vérification a été faite
  au rendu réel — Chrome headless, trois largeurs, deux thèmes, captures ouvertes et lues une par une.
- **Les contrôles ne sont pas empruntés au produit faute d'extraction possible** (`@deepseek-ai/dsh-client-ui-primitives`
  n'est pas requêtable) : boutons, puces et interrupteurs sont redessinés **avec les vrais jetons**, pas avec les
  classes `kbm-*`. C'est un écart de fidélité assumé, à corriger dès que le kit est remis en place.
- **Pas de capture à moins de 485 px** : Chrome headless de cette machine clampe la fenêtre à 485 px de large
  (mesuré : `documentElement.clientWidth = 485` pour `--window-size=430`). Le palier étroit a donc été vérifié
  à 485 px, où rien ne déborde (`scrollWidth = clientWidth = 485`) — et la règle `@media (max-width:560px)` couvre
  le reste du spectre.

## Ce qui a été regardé

Trois rendus, ouverts avec `read_image` et corrigés dans l'ordre où les défauts se voyaient :

1. **1280×860, clair** — la barre d'état tombait **sous le pli** (à 862 px), un vide de 250 px occupait le fil,
   et la section `Composer` était coupée en bas du panneau. Corrigé : densité du panneau resserrée (−55 px),
   explication ramenée de 5 à 3 lignes, fil de conversation rempli par un vrai tour (message, ligne d'outil).
2. **1280×860, sombre** — panneaux et composer réellement sombres (les alias sont posés sur `body`, là où DSH
   les déclare) ; le libellé du bouton de thème se cale désormais sur l'état réel au chargement.
3. **485×1150, clair** — barre sur deux lignes, panneau empilé sous le chat, aucun débordement.

**Non regardé** : un vrai 390 px (impossible avec ce Chrome), et l'état vide (aucun fichier en attente) —
la barre n'est dessinée qu'avec des chiffres réels de la capture.
