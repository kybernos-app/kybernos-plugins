# Recette DSH — mode d'emploi

**Fichier principal :** `recette-dsh.html` (autonome, à ouvrir dans un navigateur).
**Contenu :** 102 cas de test, 41 captures attendues, 12 décisions à cocher.
**Skill :** `.claude/skills/dsh-update-recette/SKILL.md`
**Équipe :** AI Agent Teams › `equipe-testeur-dsh`
**Modèles :** `campagne-template.md` et `constats-template.json` pour démarrer une campagne.

## Utilisation en 5 minutes

1. Ouvrir `recette-dsh.html`.
2. Remplir **Version DSH**, **Commit Kybernos**, **Date**, **Opérateur**, **Environnement**.
3. Parcourir l'onglet **Recette** : chaque cas se marque `À faire`, `OK`, `KO` ou `N/A`.
4. Pour un `KO`, choisir la gravité P0–P3 et écrire la preuve dans la note (capture, commande, mesure, écart).
5. Onglet **Captures** : déposer les fichiers dans `captures/<id>.png`, puis recharger la page. Les vignettes « Référence 25/11 » sont les preuves déjà prises.
6. Onglet **Décisions** : cocher une option par question, puis **Valider les décisions**.
7. Onglet **Rapport** : **Télécharger le JSON**, **Copier le résumé**, **Imprimer / PDF**.

Tout est conservé dans le navigateur (localStorage). Le bouton **Importer un JSON** permet de reprendre une campagne ou de la partager.

## Conventions

- Un cas = un identifiant (`PRE-01`, `COMP-02`, `RESP-03`…).
- Une capture = un fichier `captures/<id>.png`, à la largeur indiquée.
- Un constat = identifiant, cas, gravité, attendu, observé, preuve, environnement, reproduction, statut.
- Un `KO` sans preuve est invalide : le validateur le rejette.

## Test automatisé du compositeur

`node scripts/check-composer-viewport-live.mjs` mesure 1400, 1024, 390, 375, 320 et 844×390. Il échoue aujourd'hui sur 320×568 et 844×390 : c'est la régression que le Lot 1 doit corriger. Il ne clique rien qui écrive.

## Boucle test → correctif → test

1. Le **testeur** exécute la recette et remplit `constats.json`.
2. Le **correcteur** corrige P0 puis P1, un correctif = un commit, test rouge avant / vert après.
3. Le **validateur** rejoue le constat et les cas voisins dans une sandbox fraîche.
4. Le **pilote** décide : nouveau tour, arrêt (P0/P1 = 0), ou escalade.
5. Le **rapport final** reprend ce HTML rempli + le JSON exporté + les captures.

## Règles

- Sandbox jetable pour toute écriture ; `:3080` en lecture seule uniquement.
- Aucun push, aucun merge vers `origin`.
- Aucun secret dans les captures ou le rapport.
- Ne jamais toucher `economie-contexte.mjs` ni `test-economie-contexte.mjs`.
- Un correctif = un commit ; `git add` fichier par fichier.

## Régénérer la recette

Modifier `.claude/skills/dsh-update-recette/generate-recette.py`, puis :

```bash
python3 .claude/skills/dsh-update-recette/generate-recette.py
node .claude/skills/dsh-update-recette/test-recette-html.mjs
```

Le test vérifie le rendu des 102 cas, des 41 captures, des 12 décisions, la persistance et l'export.

## Décisions validées (2026-11-25)

Le propriétaire a validé les 12 décisions dans le chat : Q1 à Q5 et Q7 en A, **Q6 en B (anglais par défaut, français disponible)**, D1 à D5 en A.
Elles sont enregistrées dans `decisions-validees.json` et pré-cochées à la première ouverture de `recette-dsh.html`.
