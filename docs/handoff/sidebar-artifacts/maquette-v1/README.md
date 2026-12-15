# Artifacts dans la sidebar — maquette rapide v1

**Niveau** : simple (une scène, un geste : replier/sélectionner).
**Source** : capture de l'écran réel fournie par Miled (panneau Start de la sidebar droite + liste Artifacts, 4 items réels) — titres, types, auteurs et âges repris tels quels.

## Ce que propose la maquette
- Une section **Artifacts** en tête du panneau Start de la sidebar droite, avant « New terminal ».
- Les **4 derniers artifacts** : vignette, titre (2 lignes max), méta « type · auteur », âge à droite.
- Un compteur (4), un chevron pour replier, et **« View all artifacts → »** vers la page Artifacts.
- Le clic sur une ligne ne fait que **sélectionner** : la sidebar ne prévisualise pas, elle renvoie vers l'artifact.

## Fichiers
- `index.html` — la page autonome (ouvre-la en double-clic).
- `dsh.css` — jetons DSH réels + primitives `kbm-*`, copié d'une maquette du dépôt (aucun réseau).
- `shot-dark.png` — capture sombre de la scène.

## Ce qui est volontairement hors champ
- L'ouverture réelle de l'artifact (viewport, éditeur) — non traitée ici.
- Le tri/filtre, la recherche, le chargement, l'état vide.
- L'emplacement définitif dans le code (plugin à câbler).

## À trancher
1. **Placement** : en tête du panneau Start (choix de Miled, 15/12) — acté.
2. **Portée** : les 4 derniers seulement + « View all » (proposé) — ou toute la liste défilante ?
3. **Comportement au clic** : sélection (proposé) — ou ouverture directe de l'artifact ?
