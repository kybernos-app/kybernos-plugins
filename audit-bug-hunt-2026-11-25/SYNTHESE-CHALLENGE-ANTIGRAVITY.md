# Challenge Antigravity du plan UX — synthèse
**Date :** 25 novembre 2026 · **Objet :** revue adversariale du plan de remédiation v1
**Verdict rendu :** **NO-GO sur la v1 en l'état** — GO sur une version recalibrée en 6 lots.
**Décision :** la v2 intègre la critique ; les refontes cosmétiques sont reportées après validation sur vrai téléphone.

---

## 1. Les 5 objections retenues

1. **Trop de refontes d'écrans experts avant la validation débutant.**
   Les lots Creations/Skills/Connectors/Theme dépensaient 4 commits sur des surfaces qu'un débutant ne devrait même pas voir. Mieux : les masquer en Mode Simple, puis n'y revenir qu'après le test terrain.
2. **Fondations à l'envers.**
   Les cibles 44 px et l'i18n étaient en fin de plan. À 320 px, une cible de 44 px fait 14 % de l'écran : construire puis tout redimensionner casse les retours à la ligne et le compositeur. Le socle tactile et la police de saisie passent au lot 1 ; l'i18n est appliquée dans chaque commit.
3. **Risque de patcher le moteur DSH.**
   Les pires bugs touchent le shell (scroll interne, header, tiroir, feuille `+`). La règle du dépôt interdit les nouveaux patches moteur. Il faut d'abord une matrice « faisable par seam plugin / nécessite un correctif amont », pas des overrides CSS défensifs.
4. **Le mur du premier message est ignoré.**
   Rendre le compositeur visible ne suffit pas : que se passe-t-il quand un débutant tape son texte et clique Envoyer sans compte ni modèle ? Il faut un parcours complet ouverture → activation → saisie → envoi, avec conservation du brouillon.
5. **Les budgets de boutons sont gamifiables.**
   « 1 primaire + 2 secondaires », « 6 cartes », « 5 entrées » peuvent être respectés en cachant la complexité dans des tiroirs, ce qui augmente les taps et la charge mentale. Les compteurs restent un diagnostic, pas un test CI.

## 2. Angles morts ajoutés à la v2

- **Clavier virtuel** : `100dvh` ne suit pas le clavier iOS ; il faut `visualViewport` / `interactive-widget=resizes-content` et un shell flex qui comprime le haut.
- **Zoom iOS** : tout champ < 16 px déclenche un zoom automatique au focus.
- **Taille de texte choisie** : tester 125 % et 150 %, pas seulement la taille par défaut.
- **Taxonomie** : 9 concepts se chevauchent (`New chat`, `New Session`, `Workspace`, `Folder`, `Creations`, `Skills`, `Apps/Connectors`, `Automations`, `Plugins`). Renommer Apps/Connectors ne suffit pas.
- **Peur et réversibilité** : `Full access` et `run commands` doivent avoir un défaut sûr, une confirmation et un arrêt possible.
- **Axes de complexité multiples** : `Mode Simple` + `Minimal mode` + `Full access` + `Avancé` = personne ne sait quel interrupteur contrôle quoi.
- **Retour/navigation** : geste retour, conservation du brouillon et de la position.
- **Validation humaine** : 11 commits validés par Playwright ne remplacent pas 10 minutes avec le propriétaire sur un vrai téléphone.

## 3. Ce qui a été coupé / fusionné / reporté

**Coupé :**
- les crayons d'édition au survol sur Theme (inutilisables sur tactile) ;
- la correction cosmétique de la carte orpheline ;
- la refonte complète de la page Plugins (la masquer en Simple suffit) ;
- les quotas numériques rigides comme tests CI.

**Fusionné :**
- compositeur + cibles 44 px + police de saisie dans le lot 1 ;
- i18n dans chaque lot ;
- navigation mobile + masquage des surfaces expertes en Mode Simple dans le lot 3.

**Reporté après test terrain :**
- pagination et filtres de Creations / Skills ;
- catégories de Connectors ;
- polissage Theme / Plugins ;
- homogénéisation cosmétique des icônes et monogrammes.

## 4. Ordre révisé (6 lots)

| Lot | Objectif | Preuve d'acceptation | Risque principal |
|---|---|---|---|
| 0 | Glossaire, matrice seams, parcours, décisions propriétaire | note validée | sauter ce lot et devoir défaire la moitié |
| 1 | Compositeur visible, cibles 44, saisie 16, clavier virtuel | bouton Envoyer 100 % visible et cliquable à 320/375/390/844×390, texte 125–150 % | conteneur de scroll appartenant à DSH |
| 2 | Un seul chemin d'activation, premier message, CLS | parcours non connecté et connecté, brouillon conservé, CLS < 0,1 | bloquer l'ajout d'un modèle local |
| 3 | Header/tiroir, nom unique, Mode Simple par défaut | chaque entrée ouvre le bon titre, retour sans boucle, approbations visibles | casser les routes profondes Plugins/MCP |
| 4 | Feuille `+` : fichiers, dossier, avancé replié, défaut sûr | 0 jargon au premier niveau, arrêt fonctionnel | désynchroniser Simple global et session |
| 5 | Nettoyage des écrans Simple + validation 10 min vrai téléphone | 0 contrôle recouvert, 0 clic mort, gate vert | dériver vers une refonte cosmétique |

## 5. Métriques gardées

- Réussite et **temps jusqu'au premier message envoyé** (test réel 10 min).
- **Bouton Envoyer 100 % dans le viewport et cliquable** (`getBoundingClientRect` + `elementFromPoint`), clavier simulé, texte 100/125/150 %.
- **0 contrôle recouvert** (Connectors : 40 → 0).
- **0 clic mort** maintenu.
- **CLS < 0,1**.
- **Cibles principales ≥ 44×44**, **texte de contenu ≥ 12 px**, **champs ≥ 16 px**.
- **Invariants handoff** : 0 point bleu, rail replié, approbations/questions en Simple, `kyby-identity` identiques.

## 6. Métriques abandonnées comme gates CI

- Comptage brut de boutons / éléments DOM.
- Égalité littérale libellé du tiroir == titre de page.
- Heuristiques visuelles naïves (`one column`, carte orpheline, taille d'icône stricte).
- Vert Playwright seul comme preuve d'utilisabilité.

## 7. Verdict final

**GO sur la v2 en 6 lots.** Le plan ne cherche plus à « faire joli partout » : il sécurise d'abord le geste central (écrire et envoyer), il réduit le premier écran à un seul chemin, il cache l'avancé derrière une porte unique, puis il valide sur un vrai téléphone avant de toucher aux catalogues.
