# Campagne de recette DSH

**Date :** AAAA-MM-JJ
**Version DSH :** 
**Commit Kybernos :** 
**Branche / worktree :** 
**Navigateur :** 
**OS :** 
**Environnement :** sandbox jetable sur le port ____ ; `:3080` en lecture seule
**Opérateur :** 

## Périmètre

<Surface touchée par la mise à jour, plugins concernés, cas de la recette à exécuter en priorité.>

## Règles

- Sandbox pour toute écriture ; `:3080` en lecture seule uniquement.
- Aucun push, aucun merge vers `origin`.
- Un correctif = un commit ; `git add` fichier par fichier.
- Ne jamais toucher `economie-contexte.mjs` ni `test-economie-contexte.mjs`.
- Aucun secret dans les captures ou le rapport.

## Ordre des suites

PRE → BOOT → NAV → COMP → PAGE → RESP → I18N → INT → VIS → SAFE → REG

## Critères d'arrêt

- Tous les P0 et P1 corrigés et validés par le validateur indépendant.
- Aucune régression sur les cas voisins.
- Gate complet à 0 rouge.
- Ou 3 tours atteints, avec la liste des restes et leur cause probable.

## Journal

| Tour | Date | Constats ouverts | Corrigés | Validés | Restes | Décision |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
