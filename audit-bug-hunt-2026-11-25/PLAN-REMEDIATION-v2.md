# Plan de remédiation UX — v2 (après challenge Antigravity)
**Date :** 25 novembre 2026 · **Base :** `dev` (`e5935499`) · **Périmètre :** GUI DSH + plugins Kybernos
**Verdict du challenge sur la v1 :** **NO-GO**. La v1 mettait les fondations (44 px, i18n) à la fin, dépensait 4 commits sur des écrans experts à masquer, proposait des crayons au survol (anti-pattern tactile) et ignorait le clavier virtuel, la frontière plugin/DSH et le parcours « premier message ».
**Cette v2 :** 6 lots, fondations d'abord, une seule traversée débutant, le reste après validation sur vrai téléphone.

---

## 0. Ce qui change par rapport à la v1

| Objection Antigravity | Décision |
|---|---|
| Les refontes Creations/Skills/Connectors/Theme sont prématurées | **Accepté.** Elles passent en lot 5, seulement après le test propriétaire, et uniquement sur les écrans encore exposés en Mode Simple. |
| 44 px et i18n arrivent trop tard | **Accepté.** Le socle tactile et la police de saisie passent dans le lot 1 ; l'i18n est appliquée dans chaque commit, pas à la fin. |
| Risque de patcher le moteur DSH au lieu des seams plugin | **Accepté.** Lot 0 : matrice « faisable par seam / nécessite un correctif amont ». Aucun override CSS défensif avant cette matrice. |
| Le plan rend le compositeur visible mais ignore le mur du premier message | **Accepté.** Lot 2 : parcours complet ouverture → activation → premier message envoyé, brouillon conservé. |
| Les budgets de boutons sont arbitraires et gamifiables | **Partiellement accepté.** Les compteurs restent un **diagnostic de revue**, pas un test CI. Les critères d'acceptation deviennent : réussite et temps jusqu'au premier message, 0 contrôle recouvert, 0 clic mort, compositeur cliquable. |
| Clavier virtuel, zoom iOS, taille de texte, retour/navigation, peur de « Full access » | **Accepté.** Ajoutés comme critères et cas limites. |
| Crayons au survol sur Theme | **Supprimé.** Sur tactile : sélection, pas survol. |
| Carte orpheline, homogénéisation cosmétique des icônes | **Reporté** en finition, pas dans les lots prioritaires. |

**Ce que je ne change pas :** les règles du handoff restent intangibles (aucun point bleu, rail replié propre, approbations/questions visibles en Simple, pas de `where` mort, taille de texte respectée, `kyby-identity` identiques, un correctif = un commit, pas de push, fichiers `economie-contexte.mjs` intouchés).

---

## 1. La cible

> Un débutant ouvre l'app, comprend où il est, écrit sa demande et l'envoie — sur un petit téléphone, en paysage, clavier ouvert, sans se demander quel bouton choisir ni ce que « Full access » veut dire.

### Non-négociables

1. **Le compositeur et le bouton Envoyer sont toujours entièrement dans le viewport visible**, clavier virtuel compris.
2. **Une seule invitation à démarrer** tant que l'utilisateur n'est pas prêt (compte ou modèle).
3. **Un seul axe de complexité** : `Simple / Avancé`. `Minimal mode` et `Full access` ne doivent pas être un deuxième axe non expliqué.
4. **Un seul nom par concept.** `Apps` et `Connectors` ne peuvent pas désigner la même page.
5. **44 px minimum** pour les cibles tactiles principales ; **16 px minimum** pour les champs de saisie (anti-zoom iOS) ; **12 px** pour le texte de contenu (11 px toléré pour un badge).
6. **Rien d'irréversible sans confirmation** : `Full access`, commandes, suppression. Le défaut est sûr et l'utilisateur peut arrêter.
7. **Chaque écran du parcours Simple est atteignable en un cran**, et le retour ne perd ni le brouillon ni la position.
8. **Le Mode Simple garde les approbations, les questions et les cartes de connexion** (règle du handoff).

---

## 2. Lot 0 — Cadrage et faisabilité (0 code, 1 note)

**Objectif :** trancher ce qui est produit et ce qui est moteur avant d'écrire une ligne.

Livrables :
1. **Glossaire unique** : `Chat`, `Création`, `App`, `Compétence`, `Automatisation`, `Espace de travail`, `Réglages`, `Avancé`. Supprimer les doublons (`New chat` / `New Session`, `Apps` / `Connectors`, `Folder` / `Workspace`).
2. **Matrice des seams** : pour chaque correctif (compositeur, header mobile, tiroir, feuille `+`), dire s'il passe par un slot/`ctx.inject`/plugin existant ou s'il exige un correctif DSH amont. **Aucun patch moteur nouveau.**
3. **Décisions propriétaire** (voir §6) : nom unique, axe Simple/Avancé, contenu du tiroir, Plugins/MCP, langues, vrai téléphone.
4. **Parcours cible en 5 écrans** dessiné (papier ou maquette) : ouverture → activation minimale → saisie → envoi → réponse. Un seul chemin.

**Preuve d'acceptation :** note de 2 pages validée par le propriétaire + matrice seams + parcours dessiné.
**Risque :** sauter ce lot et devoir défaire la moitié des commits après la première démo.

---

## 3. Lot 1 — Socle mobile : compositeur, scroll, cibles, saisie (le plus urgent)

**Objectif :** le compositeur et le bouton Envoyer sont visibles et cliquables à 320×568, 375×667, 390×844 et 844×390 paysage, clavier virtuel ouvert, taille de texte augmentée.

**Correctifs :**
- Corriger le conteneur flex/overflow qui coupe le compositeur (ne pas se contenter de `window.scrollTo`, inerte dans le shell DSH).
- Utiliser la hauteur visible réelle : `100dvh` + `visualViewport` / `interactive-widget=resizes-content` ; `padding-bottom: env(safe-area-inset-bottom)`.
- En paysage : replier la bannière « No model » en une ligne, réduire les tuiles `Create`, garantir le compositeur.
- Cibles principales du shell mobile : `Open sidebar`, `Choose workspace`, indicateur de branche, icônes d'action → **≥ 44×44**.
- Champs de saisie → **font-size ≥ 16 px**.
- Respecter la taille de texte choisie (Compact) : tester aussi 125 % et 150 %, pas seulement la taille par défaut.

**Commits :** 2 à 3 maximum (layout, cibles, test).
**Fichiers probables :** `packages/kybernos-mobile/mobile.css`, `packages/kybernos-mobile/client.js`, éventuellement le seam du compositeur ; **pas de patch moteur**.
**Test qui échoue avant :** `scripts/check-composer-viewport-live.mjs` :
- 320×568, 375×667, 390×844, 844×390 ;
- carte compositeur et bouton Envoyer entièrement dans `innerHeight` ;
- `elementFromPoint(centre du bouton)` renvoie le bouton ou un descendant ;
- `scrollWidth === innerWidth` ;
- taille de texte 125 % et 150 % ;
- simulation `visualViewport` réduite de 220 px (clavier) : le compositeur reste visible.
**Critère manuel :** vrai téléphone, clavier ouvert, portrait et paysage ; le bouton Envoyer est atteignable du pouce.
**Risque :** le conteneur de scroll appartient au cœur DSH ; si le seam n'existe pas, le lot 0 a déjà dit quoi faire (correctif amont ou ticket, pas de CSS défensif).

---

## 4. Lot 2 — Premier écran, premier message, stabilité

**Objectif :** un seul chemin d'activation, et un premier message qui aboutit ou qui explique clairement ce qui manque.

**Correctifs :**
- Remplacer les 4 invitations (`Sign in to Kybernos`, `Add a model`, `Cloud Computer — Sign in to use it`, `Sign in / Sign up`) par **un seul bloc « Pour commencer »** avec 2 choix maximum.
- Si aucun modèle n'est prêt : soit activer d'abord, soit laisser saisir et **conserver le brouillon** en expliquant l'étape suivante. Jamais perdre le texte.
- Remplacer « A blank page » / « Bring a question » / « Start with a rough idea » par un titre unique, via clés i18n.
- Retirer `Cloud Computer` du premier écran tant que l'utilisateur n'est pas connecté (ou le mettre en ligne secondaire).
- Réserver la hauteur de la bannière et des tuiles avant chargement : **CLS < 0,1**.
- Garder 3 tuiles `Create` + `See all` sur téléphone ; les 16 types restent dans la feuille `See all`.

**Test :** parcours non connecté et connecté, 390 et 320 : une seule activation visible, brouillon conservé après changement d'écran, `CLS < 0,1`, aucun texte de contenu < 12 px.
**Risque :** bloquer l'ajout d'un modèle local ou casser le flux existant de l'utilisateur qui a déjà un modèle.

---

## 5. Lot 3 — Navigation mobile et Mode Simple par défaut

**Objectif :** l'utilisateur sait toujours où il est, et les surfaces expertes ne polluent pas le parcours débutant.

**Correctifs :**
- Header mobile : titre de page + retour cohérent ; marque discrète. Pas de triple contrôle hamburger/chevron/panneau.
- Tiroir : supprimer le doublon `New chat` / `New Session` ; 5 entrées utiles maximum ; table de correspondance **sémantique route ↔ libellé ↔ titre** (pas d'égalité littérale fragile avec les traductions).
- `Apps` / `Connectors` : un seul mot partout (menu, titre, i18n).
- Mode Simple par défaut : `Plugins`, `MCP servers`, `Open configuration file`, `Agent loop`, `Subagent recursion depth` hors de la vue débutant ; **une porte `Avancé` unique** les rend accessibles.
- Préserver impérativement : approbations, `ask_user_question`, cartes de connexion, bouton `where` réel.

**Test :** ouverture de chaque entrée du tiroir : titre exact dans la langue active ; retour sans boucle ; brouillon conservé ; 0 point bleu ; approbations/questions toujours visibles en Simple ; porte Avancé fonctionnelle.
**Risque :** casser des tests ou des liens profonds vers Plugins/MCP ; laisser des routes sans issue. Garder une route `Avancé` explicite.

---

## 6. Lot 4 — Feuille `+` lisible et sûre

**Objectif :** le bouton `+` ne mélange plus quatre concepts et ne fait plus peur.

**Correctifs :**
- Titre de la feuille = libellé du déclencheur (`Ajouter` / `Joindre`), pas « New chat BETA ».
- Niveau 1 : `Fichiers` (joindre, photo) et `Dossier` (espace de travail courant en sous-titre).
- Niveau 2, replié : `Avancé` → `Mode` (avec une phrase : « Réponses simples » / « Contrôle total ») et `Accès`.
- `Full access` : phrase explicite + **défaut sûr** + confirmation avant une action qui modifie des fichiers ou lance des commandes.
- Une action pour arrêter l'agent en cours.

**Test :** ouverture, sélection fichier/dossier, envoi ; aucun jargon non expliqué au premier niveau ; le défaut est vérifié non destructif ; l'arrêt fonctionne.
**Risque :** désynchroniser le Mode Simple global et les réglages par session ; casser les approbations obligatoires.

---

## 7. Lot 5 — Nettoyage des écrans exposés + validation terrain

**Objectif :** uniquement les écrans encore visibles en Mode Simple ; pas de refonte cosmétique des catalogues.

**Correctifs :**
- Connectors/Apps : les **40 contrôles recouverts** → 0 (cause d'abord : overflow ou z-index du shell).
- Skills : tutoriel repliable après la première visite ; badges redondants supprimés ; textes < 12 px corrigés.
- Créations : masquer les noms de fichiers bruts et les aperçus JSON au premier niveau ; `Show 426 more files` → `Voir plus` discret.
- Cibles principales < 44 px restantes ; icônes d'une même liste à une seule taille.
- Carte orpheline et monogrammes : seulement si le temps le permet, en fin de lot.

**Test :** 0 contrôle recouvert sur Connectors ; 0 clic mort ; aucun texte de contenu < 12 px sur les écrans Simple ; `node scripts/run-all-tests.mjs` 0 rouge.
**Validation terrain :** **session de 10 minutes avec le propriétaire sur un vrai téléphone**, portrait + paysage, clavier ouvert, avec une tâche réelle (« crée-moi un document », « connecte Gmail »). C'est le critère qui décide de la suite.
**Risque :** dériver vers une refonte des catalogues ; découvrir que les recouvrements viennent du moteur DSH.

---

## 8. Métriques d'acceptation

### À garder
- **Réussite et temps jusqu'au premier message envoyé**, mesurés lors du test de 10 min sur vrai téléphone.
- **Bouton Envoyer 100 % dans le viewport et cliquable** (`getBoundingClientRect` + `elementFromPoint`) à 320×568, 375×667, 390×844, 844×390, clavier simulé, taille de texte 100/125/150 %.
- **0 contrôle recouvert** sur les écrans Simple (Connectors : 40 → 0).
- **0 clic mort** maintenu (145 pressions de référence).
- **CLS < 0,1** sur l'accueil.
- **Cibles principales ≥ 44×44**, **texte de contenu ≥ 12 px**, **champs ≥ 16 px**.
- **Zéro fuite i18n** : aucune chaîne en dur hors catalogue.
- **Invariants handoff** : 0 point bleu, rail replié propre, approbations/questions en Simple, `kyby-identity` identiques.

### À ne pas utiliser comme test CI (faux indicateurs)
- Le comptage brut de boutons/éléments DOM : il pousse à cacher la complexité au lieu de la supprimer. Il reste un **diagnostic de revue**, pas un gate.
- L'égalité littérale `libellé du tiroir == titre de page` : fragile avec les traductions et les titres courts. Remplacer par une table de correspondance par route.
- Les heuristiques visuelles naïves (`one column`, carte orpheline, taille d'icône stricte) : déjà génératrices de faux positifs.
- Le vert Playwright seul : aveugle au clavier virtuel, au zoom iOS et à la compréhension réelle.

---

## 9. Décisions à demander au propriétaire (Lot 0)

1. **Nom unique :** `Apps` ou `Connectors` ? Recommandation : `Apps` pour le débutant, `Connecteurs` dans `Avancé`.
2. **Axe de complexité :** `Minimal mode` et `Full access` sont-ils le même axe que `Simple / Avancé` ? Recommandation : un seul interrupteur `Simple / Avancé`, et `Accès` séparé avec explication et confirmation.
3. **Tiroir mobile :** 5 entrées directes (`Chat`, `Créations`, `Apps`, `Automatisations`, `Espaces`) ou hub `Apps` ? Recommandation : entrées directes, car « Apps » est déjà ambigu.
4. **Surfaces expertes :** `Plugins`, `MCP`, `Theme` masqués en Simple avec une porte `Avancé`, ou laissés dans Réglages avec un badge `Avancé` ? Recommandation : porte unique `Avancé`.
5. **Périmètre matériel :** 320 px, paysage et vrai téléphone sont-ils supportés ? Recommandation : oui, ce sont les cas qui ont révélé les bugs.
6. **Langue :** l'interface doit-elle être en français par défaut ? Aujourd'hui l'instance réelle est en anglais.

> Les décisions du handoff (#13 serveur, #14 deux modèles Kaby, #21 live call/vocal natif, #36 switch automatique, #37 switcher rapide) restent **hors de ce plan**.

---

## 10. Ordre, commits, gate

| Lot | Commits max | Contenu | Test ciblé |
|---|---|---|---|
| 0 | 0 | glossaire, matrice seams, parcours, décisions | note validée |
| 1 | 3 | compositeur/scroll, cibles 44, saisie 16 | `check-composer-viewport-live.mjs` |
| 2 | 2 | premier écran, premier message, CLS | parcours non connecté/connecté |
| 3 | 2 | header/tiroir, nom unique, Simple par défaut | navigation sémantique + invariants |
| 4 | 2 | feuille +, défaut sûr, arrêt | test interactif |
| 5 | 3 | contrôles recouverts, textes, bruit des catalogues | gate complet + test réel 10 min |

Chaque commit : test ciblé rouge avant, vert après ; puis `node scripts/run-all-tests.mjs` en `nohup` ; merge dans `dev` seulement à 0 rouge. Pas de push.

---

## 11. Ce qui est explicitement reporté

- Refonte de la pagination et des filtres de Creations et Skills.
- Réorganisation fine des catégories de Connectors.
- Refonte visuelle de Theme et Plugins.
- Homogénéisation cosmétique des icônes et des monogrammes.
- Carte orpheline de la grille Connectors.
- Tout ce qui touche au serveur, au natif, à Electron, au live call/vocal.

**Raison :** ce ne sont pas les obstacles du débutant ; ils seront traités après la validation terrain, et seulement s'ils gênent encore.
