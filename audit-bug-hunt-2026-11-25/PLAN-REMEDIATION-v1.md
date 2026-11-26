# Plan de remédiation UX — v1
**Date :** 25 novembre 2026 · **Base :** `dev` (`e5935499`) · **Périmètre :** GUI DSH + plugins Kybernos
**But :** rendre l'app compréhensible et utilisable par un utilisateur non technique, sans casser la puissance pour l'utilisateur avancé.
**Règles du dépôt :** un correctif = un commit ; travail en worktree depuis `dev` ; gate complet avant merge ; pas de push ; ne pas toucher `economie-contexte.mjs` ni `test-economie-contexte.mjs`.

---

## 0. La cible en une phrase

> Un débutant doit pouvoir **ouvrir l'app, comprendre où il est, écrire sa demande et l'envoyer** sans se demander quel bouton choisir, ni sur petit téléphone ni en paysage.

### Budget de boutons (mesurable, teste automatiquement)

| Écran | Actions visibles au-dessus de la ligne de flottaison | Primaire |
|---|---|---|
| Accueil | 1 primaire + 2 secondaires maximum, hors navigation | Écrire / envoyer |
| Créations | 1 primaire + recherche + 1 filtre | Créer |
| Skills | 1 primaire + recherche + 1 filtre | Utiliser / installer |
| Apps (ex-Connectors) | 1 primaire + recherche + 1 onglet | Connecter |
| Réglages | 6 entrées de nav maximum, le reste dans Avancé | — |
| Tiroir mobile | 5 entrées maximum, les bonnes | — |

### Principes

1. **Une action principale par écran.** Le reste est secondaire, dans un menu `…` ou derrière `Avancé`.
2. **Un seul nom par concept.** « Apps » et « Connectors » ne peuvent pas désigner la même page.
3. **Pas de jargon avant le premier cran.** MCP, agent loop, subagent, plugin index, configuration file : derrière `Avancé`.
4. **Le compositeur ne sort jamais de l'écran**, à 320 px comme en paysage.
5. **44 px minimum** pour toute cible tactile.
6. **Chaque état vide enseigne** : une phrase, une illustration, une action.
7. **Le téléphone est la largeur de référence**, pas une exception.

---

## 1. Sprint 0 — Débloquer (P0)

### C1. Compositeur toujours visible (320×568, 390×844, 844×390 paysage)
- **Constat :** carte compositeur `458→590` pour un viewport de 568 ; bouton Envoyer `534→582` (14 px coupés) ; en paysage la carte commence à `447` pour un viewport de 390.
- **Fichiers probables :** `packages/kybernos-mobile/mobile.css` (règles de hauteur, `100dvh`, safe-area, mode paysage), `packages/kybernos-mobile/client.js` (si la feuille mobile impose une hauteur).
- **Correctif :** ancrer la zone compositeur dans le viewport visible (`100dvh`, `padding-bottom: env(safe-area-inset-bottom)`), autoriser le scroll du contenu au-dessus, réduire la hauteur des tuiles en paysage, replier la bannière « No model » en une ligne.
- **Test qui échoue avant :** nouveau `scripts/check-composer-viewport-live.mjs` — à 320×568, 390×844 et 844×390, la carte et le bouton Envoyer doivent être entièrement dans `innerHeight`, et le bouton doit être cliquable (`elementFromPoint`).
- **Critère :** les 3 largeurs passent, capture avant/après.

### C2. Navigation mobile : dire où l'on est et où l'on va
- **Constat :** le tiroir montre `Automations`, `Apps`, `Workspaces` ; « Apps » ouvre une page titrée « Connectors » avec du MCP ; Creations/Skills/AI Agent Teams sont absents ; le header n'affiche ni marque ni titre.
- **Décision à prendre :** voir §4 (nom et entrées).
- **Correctif recommandé :**
  - Header mobile : titre de la page + retour, marque Kybernos discrète.
  - Tiroir : 5 entrées maximum, mais les 5 utiles : `New chat`, `Creations`, `Apps`, `Automations`, `Workspaces`. `Skills` et `AI Agent Teams` dans un sous-groupe `Plus` ou dans Apps.
  - La page `Connectors` est renommée `Apps` (ou l'inverse) **partout** : menu, titre, i18n `fr.json`/`en.json`.
- **Test :** `check-menu-axis-live.mjs` ou nouveau `check-mobile-nav-live.mjs` : le libellé du tiroir == le titre de la page ouverte ; chaque entrée mène à une page dont le titre est le même mot.
- **Critère :** plus aucun couple « Apps → Connectors ».

### C3. Premier écran : un seul chemin de connexion
- **Constat :** `Sign in to Kybernos`, `Add a model`, `Cloud Computer — Sign in to use it`, `Sign in / Sign up` sur le même écran ; titre « A blank page ».
- **Correctif recommandé :**
  - Une seule carte d'accueil : « Pour commencer » avec 2 choix maximum : `Se connecter à Kybernos` (recommandé) / `Ajouter un modèle`.
  - Supprimer le CTA Cloud Computer du premier écran tant que l'utilisateur n'est pas connecté, ou le mettre dans la carte comme troisième ligne discrète.
  - Remplacer « A blank page » par un titre qui dit ce qu'on peut faire : « Que voulez-vous créer ? ».
  - Garder les 3 tuiles `Create` + `See all`, pas 16 tuiles sur le premier écran.
- **Test :** `check-action-budget-live.mjs` : au plus 1 CTA primaire et 2 secondaires au-dessus de la ligne de flottaison ; 0 occurrence de « A blank page ».
- **Critère :** capture 390 et 1400 ; un utilisateur non technique doit pouvoir répondre à « par où je commence ? » sans aide.

### C4. Feuille du « + » : séparer les concepts
- **Constat :** « Add files or run commands » ouvre `New chat BETA`, `Folder`, `Mode — Minimal mode`, `Access — Full access`, `Files and commands`.
- **Correctif recommandé :**
  - Titre : « Ajouter » (ou « Joindre »).
  - Groupe 1 : `Fichiers` (joindre un fichier, prendre une photo).
  - Groupe 2 : `Contexte` (dossier / espace de travail), avec le nom courant en sous-titre.
  - Groupe 3 : `Avancé` replié : `Mode` (avec une phrase : « Réponses simples » / « Contrôle total ») et `Accès`.
  - Expliquer `Full access` en une ligne : « L'agent peut modifier des fichiers et lancer des commandes. »
- **Test :** sonde de lisibilité : aucun terme `MCP`, `mode`, `access` dans le premier niveau ; le titre de la feuille == le libellé du bouton.
- **Critère :** capture avant/après ; 3 groupes maximum.

---

## 2. Sprint 1 — Réduire la charge (P1)

### C5. Créations : un écran de résultats, pas un tableau de bord
- 11 tuiles de types → 6 + `Voir tout`.
- 3 cartes de suggestion → 1 carte (ou derrière `Idées`).
- Fichiers bruts (`vercel.json`, `ledger.json`) → masqués par défaut ; montrer le titre lisible + type + aperçu, `…` pour les détails.
- `Customize`, filtres, favoris → derrière `Filtres` / `…`.
- `Show 426 more files` → pagination ou « Voir plus » discret.
- **Test :** budget de boutons ; 0 nom de fichier technique visible au premier niveau.

### C6. Skills : marketplace lisible
- Tutoriel « Skills in three steps » replié après la première visite (mémoriser).
- 4 onglets → 2 (`Découvrir`, `Les miennes`) ; `Team` derrière `Avancé`.
- 9 filtres → `Filtres (n)`.
- 24 cartes → 6 + `Voir plus`.
- Badge de catégorie redondant → supprimé de la carte, gardé dans les filtres.
- **Test :** ≤ 15 contrôles visibles au premier écran, ≤ 1 primaire.

### C7. Apps / Connectors : enlever le jargon du chemin principal
- `MCP servers` et `Add an MCP server` → onglet `Avancé` ou `Développeur`.
- `Load the full catalog` → `Voir plus d'apps`.
- `Not signed in` → une phrase + un bouton `Se connecter`.
- Catégories (`Code review`, `Quality`, `Data`) : les afficher comme filtres, pas comme pastilles de statut.
- Corriger la carte orpheline (taille de page multiple de 3).
- **Test :** 0 occurrence de `MCP` au premier niveau ; grille sans orpheline.

### C8. Theme et Plugins : une seule porte « Avancé »
- Theme : les 9 crayons ne s'affichent qu'au survol ou sur sélection ; `Open configuration file` → `Avancé` ; réduite la fenêtre d'aperçu.
- Plugins : page masquée par défaut pour un utilisateur non développeur ; accessible via `Réglages → Avancé`. Les interrupteurs expérimentaux restent dans `Avancé`.
- **Test :** un utilisateur non technique ne voit ni `configuration file`, ni `Agent loop`, ni `Subagent recursion depth` dans le parcours par défaut.
- **Décision :** voir §4.

---

## 3. Sprint 2 — Finitions (P1/P2)

### C9. Cibles tactiles 44 px
- `Open sidebar` 28×28 → 44×44.
- `Choose workspace` 16×36 → 44×44.
- Indicateur de branche 136×36 → 44 de haut (ou masqué sur mobile).
- Interrupteurs Settings 20 px → zone de clic 44 px via `::before` (sans changer le dessin).
- **Test :** `check-hit-targets-live.mjs` + sonde mobile.

### C10. Cohérence visuelle
- Tailles d'icônes d'une même liste : une seule valeur (16 ou 18 px).
- Badges < 11 px : remonter à 12 px minimum.
- Presets Theme sans marque : monogramme ou icône neutre.
- Layout shift 0,142 : réserver la hauteur de la bannière et des tuiles avant chargement.
- **Test :** sonde `tiny-text` à 0 sur les écrans cibles ; CLS < 0,1.

### C11. Langage
- Un seul verbe par action (`Créer`, `Ajouter`, `Connecter`, `Ouvrir`).
- Supprimer les doublons de libellés et les états constants.
- `fr.json` / `en.json` : vérifier que chaque nouveau libellé existe dans les deux langues.
- **Test :** `audit-i18n-live.mjs` + relecture visuelle.

---

## 4. Décisions à demander au propriétaire (avant de coder C2/C3/C8)

1. **Nom unique :** « Apps » ou « Connectors » ? Recommandation : `Apps` pour le grand public, `Connecteurs` dans `Avancé`.
2. **Tiroir mobile :** 5 entrées directes (`New chat`, `Créations`, `Apps`, `Automations`, `Workspaces`) ou un hub `Apps` qui contient Creations/Skills/Teams ?
3. **Mode :** « Minimal mode » et « Full access » sont-ils le même axe que « Simple / Avancé » ? Recommandation : un seul interrupteur `Simple / Avancé`, et `Accès` séparé avec une explication.
4. **Plugins / Theme :** faut-il les cacher complètement du parcours non technique, ou les laisser dans Settings avec un badge `Avancé` ?
5. **320 px et paysage :** sont-ils dans le périmètre supporté ? Recommandation : oui (iPhone SE, téléphone couché).
6. **Langue :** l'app doit-elle être en français par défaut pour ce propriétaire ? Aujourd'hui l'instance réelle est en anglais.

> Les décisions du handoff (#14 deux modèles Kaby, #36 switch automatique, #37 switcher rapide, #13 serveur, #21 live call/vocal natif) restent **hors de ce plan** : elles ne se tranchent pas dans une passe UX.

---

## 5. Ordre d'exécution et commits

| # | Commit | Contenu | Test ciblé |
|---|---|---|---|
| 1 | `fix(mobile): keep the composer inside the viewport` | C1 | nouveau `check-composer-viewport-live.mjs` |
| 2 | `feat(mobile): name the page and align the drawer` | C2 | `check-mobile-nav-live.mjs` |
| 3 | `feat(home): one way to start` | C3 | `check-action-budget-live.mjs` |
| 4 | `feat(composer): split attach, context and advanced` | C4 | sonde lisibilité |
| 5 | `feat(creations): results first` | C5 | budget + vision |
| 6 | `feat(skills): a readable marketplace` | C6 | budget + vision |
| 7 | `feat(apps): plain language, advanced MCP` | C7 | budget + jargon |
| 8 | `feat(settings): one advanced door` | C8 | jargon + vision |
| 9 | `fix(mobile): 44 px touch targets` | C9 | `check-hit-targets-live.mjs` |
| 10 | `fix(ui): icon sizes, tiny badges, layout shift` | C10 | probes |
| 11 | `chore(i18n): one verb per action` | C11 | `audit-i18n-live.mjs` |

Chaque commit : test ciblé rouge avant, vert après ; puis `node scripts/run-all-tests.mjs` en `nohup` ; merge dans `dev` seulement quand le gate est à 0 rouge.

---

## 6. Vérification finale

### Automatique
- `node scripts/run-all-tests.mjs` → 0 rouge.
- `node scripts/check-composer-viewport-live.mjs` → 3/3.
- `node scripts/check-action-budget-live.mjs` → 0 dépassement.
- `node scripts/check-dead-clicks-live.mjs` → 0 clic mort.
- `node scripts/check-hit-targets-live.mjs` → 0 cible < 44 px sur mobile.
- `node scripts/check-mobile-visual.mjs --deployed` → les vrais critères, pas les 3 faux positifs connus.

### Vision (captures à refaire)
- 320×568, 390×844, 844×390, 800×900, 1400×900.
- Accueil, tiroir, Apps, Créations, Skills, Automations, Settings › Theme, Settings › Plugins.
- Comparaison avant/après côte à côte ; validation par le propriétaire sur les écrans B.

### Sur l'instance réelle (lecture seule)
- Refaire les captures 390 et 1400 sans cliquer.
- Vérifier que le menu n'a toujours aucun point bleu.
- Vérifier le rail replié à 800 px.
- Ne pas tester Electron, natif, serveur, push : hors périmètre.

---

## 7. Risques et parades

| Risque | Parade |
|---|---|
| Casser la puissance pour l'avancé | Tout ce qui est retiré du premier niveau reste accessible en un cran (`Avancé`, `…`, `Voir tout`). |
| Régression sur le menu/rail (règles du handoff) | Tests `test-menu-axis`, `test-menu-prefs`, captures avant/après ; aucun point bleu réintroduit. |
| Toucher aux fichiers d'une autre session | `git add` fichier par fichier ; ne jamais ajouter `economie-contexte.mjs`. |
| Le gate est long | `nohup` + fichier de sortie ; tests ciblés d'abord. |
| Les sondes produisent du bruit | Chaque constat du rapport est adossé à une capture ou une mesure ; les faux positifs sont listés. |
| Le propriétaire ne veut pas d'un choix esthétique | Les décisions §4 sont demandées avant C2/C3/C8 ; les autres corrections sont des bugs mesurés. |

---

## 8. Ce que ce plan ne fait pas

- Il ne tranche pas les 5 décisions produit du handoff (#13, #14, #21, #36, #37).
- Il ne refait pas les 37 fiches de `ameliorations-app-mobile.html` : il ajoute une couche « utilisateur non technique » et « responsive ».
- Il ne pousse rien, ne merge rien, ne touche pas au serveur ni au natif.
