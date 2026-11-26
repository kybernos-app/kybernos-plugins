# Rapport de chasse — UX, vision, interactions, responsive
**Date :** 25 novembre 2026 · **Périmètre :** GUI DSH + plugins Kybernos, branche `dev` (`e5935499`)
**Planche de preuves :** `preuves-clefs.png`
**Méthode :** sandbox jetable `127.0.0.1:3098` (worktree `ux-dev-verify`), captures réelles, sondes `ux-bug-hunter`, walker 1400 px, test de clics morts, sondes compositeur 320/390/844×390, lecture visuelle des captures. Aucune écriture sur l'instance réelle.

---

## 1. Ce qui marche déjà (à ne pas casser)

- **0 clic mort** sur les 5 pages principales testées : Automations, Connectors, Skills, AI Agent Teams, Creations — **145 pressions réelles, 0 à corriger** (`check-dead-clicks-live.mjs`, max 80 sur Skills). Un second passage plafonné à 60 sur Skills confirme 0 clic mort.
- **0 clic mort** aussi sur les 3 pages de Réglages pressées (General, Theme, Plugins), mais la couverture y est faible : la plupart des contrôles appartiennent au moteur et sont ignorés par l'outil. Les 717 requêtes POST refusées par le harnais sont des appels d'API normaux au chargement, pas des bugs.
- **0 débordement horizontal** du document à 320, 360, 390, 430, 768, 800, 1024 et 1400 px (`scrollWidth === innerWidth` partout).
- Le tiroir mobile, le rail replié, le mode Simple, les onglets de Settings et les feuilles (Create, pièces jointes) s'ouvrent et se ferment.
- Les captures du menu mobile ne montrent **aucun point bleu d'attention** dans le menu (règle `311b76cb` respectée).
- Les cibles du compositeur sont à 48 px sur téléphone (sauf le problème de découpe ci-dessous).

## 2. Constats vérifiés

### P0 — bloquants pour un utilisateur non technique

**P0-1. Le compositeur est coupé en 320×568 et absent en paysage 844×390.**
Mesures : à 320×568, la carte du compositeur va de `top 458` à `bottom 590` pour une hauteur de viewport de 568 px ; le bouton « Send message » va de `534` à `582`, soit **14 px sous l'écran**. `window.scrollTo` ne déplace rien (`scrollY` reste 0) : le bas du bouton est définitivement inaccessible.
À 844×390 paysage, la carte du compositeur commence à `top 447`, donc **entièrement sous le viewport** ; le champ et le bouton Envoyer ne sont pas visibles sans pouvoir faire défiler.
Captures : `mobile-hunter/320x568-home.png`, `mobile-hunter/844x390-landscape-home.png`, `composer-dom.log`.

**P0-2. La navigation mobile trompe le débutant.**
Le tiroir ne montre que `New chat`, `Automations`, `Apps`, `Workspaces`, `New Session`. Cliquer sur **« Apps » ouvre la page « Connectors »** (titre réel de la page), avec `MCP servers`, `Add an MCP server`, `Load the full catalog`. Les pages `Creations`, `Skills` et `AI Agent Teams` ne sont pas dans le tiroir : il faut deviner qu'elles sont ailleurs.
Le header mobile ne montre ni marque ni titre de page : seulement le hamburger (et en paysage un chevron retour + une icône panneau, soit 3 contrôles de navigation à gauche/droite).
Captures : `mobile-hunter/390-02-drawer.png`, `mobile-hunter/390-03-apps.png`, `real-home-390.png`.

**P0-3. Le premier écran multiplie les appels à l'action de connexion.**
Sur le même écran d'accueil mobile : `Sign in to Kybernos`, `Add a model`, `Cloud Computer — Sign in to use it`, et `Sign in / Sign up` dans le tiroir. Quatre invitations à faire la même chose, sans dire laquelle est la bonne. Le titre de l'écran vide est **« A blank page »** (ou « Bring a question », « Start with a rough idea » selon le tirage), ce qui n'aide pas.
Captures : `mobile-hunter/390-01-home.png`, `real-home-390.png`, `walk-1400/shots/000-home.png`.

**P0-4. La feuille du « + » mélange quatre concepts.**
Le bouton étiqueté « Add files or run commands » ouvre une feuille titrée « New chat BETA » qui contient `Folder`, `Mode — Minimal mode`, `Access — Full access` et `Files and commands`. Un débutant ne peut pas deviner que « Minimal mode » et « Full access » sont des réglages de l'agent, ni ce que « Full access » autorise.
Capture : `flows/attach.png`.

### P1 — friction forte

**P1-0. 40 contrôles recouverts sur Connectors.**
Le test de clics réels compte **40 contrôles dont le centre est recouvert** par un autre élément (bouton flottant `Add an MCP server`, carte tutorielle ou couche du shell). Ils ne sont pas « morts » — ils sont inatteignables au toucher. C'est un bug d'interaction, pas seulement de densité.

**P1-1. Densité de contrôles : trop de boutons par écran.**
- Skills : **≥ 104 contrôles pressables** (80 pressés + 24 ignorés comme destructifs, et il en restait), 4 onglets, 9 filtres, 24 cartes, grille/liste, recherche, favoris, « Create a skill ».
- Creations : 35 pressions réelles ; 11 tuiles de types + 3 cartes de suggestion + 9 cartes fichiers + recherche + grille/liste + filtres + favoris + « Customize » + « Create with AI » + « Show 426 more files ».
- Connectors : 12 pressions + 40 contrôles recouverts ; 3 onglets, 3 filtres, recherche, grille/liste, `Not signed in`, `Load the full catalog`, `Add an MCP server`.
- Theme : 7 presets, 3 filtres, `Surprise me`, `Gallery`, `Import…`, 3 onglets de zones et **9 crayons d'édition** dans l'aperçu.
- Plugins : 55 cartes, 12+ interrupteurs, jargon de développeur.
Le seuil cible « pas beaucoup de boutons » n'est pas tenu.

**P1-2. Jargon dans des écrans que le débutant voit.**
`MCP servers`, `Add an MCP server`, `Load the full catalog`, `Agent loop`, `Subagent recursion depth`, `Open configuration file`, `Custom plugin indexes`, `Built-in`, `Experimental`, noms de fichiers bruts (`vercel.json`, `ledger.json`, `config.json`), aperçus de README en 8 px. Les sondes relèvent aussi 9 occurrences de jargon sur Plugins, 2 sur About, 1 sur Creations, 1 sur Skills.

**P1-3. Cibles tactiles sous 44 px.**
`Open sidebar` 28×28, `Choose workspace` 16×36, indicateur de branche 136×36, plusieurs icônes d'action 36×36, interrupteurs de Settings 20 px de haut. `maxTouchPoints` émulé à 5.

**P1-4. Stabilité visuelle et lisibilité.**
- Layout shift cumulé de **0,142** sur l'accueil (limite usuelle 0,1) : le contenu saute pendant le chargement.
- 34 textes sous 11 px sur Creations, 35 sur Skills, 18 sur Theme, 12 sur Plugins (badges, compteurs, « Built-in », « Experimental »).
- Tailles d'icônes incohérentes dans une même liste : 12 à 18 px sur Skills, 31 à 42 px sur Connectors.
- Carte orpheline sur la dernière ligne de la grille Connectors alors que la page 1/4 n'est pas la dernière (taille de page non multiple du nombre de colonnes).
- Presets de Theme sans marque/logo alors que leurs voisins en ont un.

### P2 — polish

- « A blank page » / « Bring a question » / « Start with a rough idea » : trois titres différents pour le même état vide.
- Doublons de libellés : badge de catégorie « Code review » répété sur la carte et dans le titre ; « Available » constant sur des listes ; « Not signed in » sans action claire.
- Textes tronqués sans `title` sur plusieurs descriptions de connecteurs.
- La carte tutorielle « Skills in three steps » et « Connect an app in three steps » occupe un bloc entier au-dessus du contenu à chaque visite.

## 3. Faux positifs / non reproduits (ne pas corriger à l'aveugle)

- **Manifest PWA 401** vu par la sonde réseau : non reproduit par un `fetch(..., {credentials:'include'})` qui répond **200** `application/manifest+json`. À revérifier au démarrage à froid avant d'ouvrir un ticket.
- **`/phone-model/state` 404** : route absente dans la sandbox ; à vérifier sur l'instance réelle avant conclusion.
- Les alertes `badge-constant`, `order`, `same-icon` des sondes sont en partie des faux positifs (catégories non triées, icônes colorées distinctes visuellement). Ne pas les traiter comme des bugs sans capture.
- Les échecs `check-mobile-visual` « one column — 3 » et « model name readable — 16 px » viennent de mesures naïves (`gridTemplateColumns.split(' ')`, mauvais `span`) : **pas des bugs produit**. Les vrais problèmes sont ceux mesurés ci-dessus.

## 4. Captures de référence

| Capture | Ce qu'elle prouve |
|---|---|
| `walk-1400/shots/000-home.png` | accueil desktop, 16 tuiles, double CTA de connexion |
| `walk-1400/shots/001-creations.png` | densité Creations, fichiers bruts, 432 éléments |
| `walk-1400/shots/003-skills.png` | 4 onglets + 9 filtres + 24 cartes + tutoriel |
| `walk-1400/shots/004-connectors.png` | jargon MCP, `Not signed in`, carte orpheline |
| `walk-1400/shots/006-set-theme.png` | aperçu avec 9 crayons, `Open configuration file` |
| `walk-1400/shots/015-set-plugins.png` | 55 cartes, jargon, interrupteurs |
| `mobile-hunter/390-01-home.png` | vide central, 3 CTA de connexion, « A blank page » |
| `mobile-hunter/390-02-drawer.png` | tiroir à 4 entrées seulement |
| `mobile-hunter/390-03-apps.png` | « Apps » → page Connectors/MCP |
| `mobile-hunter/320x568-home.png` | compositeur coupé |
| `mobile-hunter/844x390-landscape-home.png` | compositeur hors écran |
| `flows/attach.png` | feuille « + » qui mélange dossier/mode/accès/fichiers |

## 5. Verdict

L'application **fonctionne** (aucun clic mort, pas de débordement horizontal, navigation de base solide). Le problème n'est pas la solidité : c'est la **charge cognitive**. Un utilisateur non technique voit trop de boutons, trop de jargon, plusieurs chemins de connexion concurrents, et sur petit téléphone il perd le contrôle principal (le compositeur). La priorité est donc : **rendre l'action principale toujours visible, réduire le premier écran à un seul chemin, cacher l'avancé derrière un seul cran.**
