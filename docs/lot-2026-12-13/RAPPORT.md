# Lot d'améliorations — 13/12/2026

Huit demandes recueillies à la suite, regroupées en six lots, avec l'emplacement
vérifié quand il l'a été, l'effort, le risque et le critère de fini.

Origine : conversation du 13/12/2026, captures fournies par le propriétaire.
Toutes les références `fichier:ligne` ci-dessous ont été lues, pas devinées.

---

## Vue d'ensemble

| Lot | Items | Nature | Effort | Risque |
| --- | --- | --- | --- | --- |
| **0 — Correctif chaud** | 7 | Bug client + serveur + trou de recette | S/M | Élevé si non traité |
| **1 — Listes et filtres** | 2, 4 | Petites retouches d'affichage | S | Faible |
| **2 — Identité visuelle** | 3 | Renommage + 3e layout | M | Moyen (voir contrainte) |
| **3 — Panneau droit** | 5 | Refonte de structure | M | Moyen |
| **4 — Espaces** | 1 | Archivage workspace + Danger zone | M | Moyen |
| **5 — Cloud GPU** | 6 | Page marketing + groupe de modèles | M | Faible (maquettes faites) |
| **6 — Outil interne** | 8 | Commentaires ancrés dans les maquettes | M | Faible |

Ordre conseillé : **0 → 1 → 5 → 3 → 4 → 2 → 6**, sauf si le lot 2 bloque une
décision produit. Le lot 6 sert les lots 2, 3, 4, 5 : à avancer si les maquettes
doivent boucler plusieurs fois.

---

## Lot 0 — Correctif chaud : « Ton offre ne comprend pas l'agent complet » (item 7)

**Symptôme.** Un abonné Solo Plus ouvre un appel avec l'agent complet et lit
« Ton offre ne comprend pas l'agent complet ». Carte « Assistant — erreur ».

**Cause, en quatre maillons mesurés**

1. `packages/kybernos-call/client.js:588` — la phrase est attachée au code
   `not-in-plan`.
2. `packages/kybernos-call/call-agent.mjs:72` — **tout HTTP 403** qui n'est pas
   `workspace_not_allowed` devient `not-in-plan`. Le code serveur réel est capturé
   dans `extra.serverCode`… puis jamais affiché.
3. `kybernos-server/src/modules/calls/service.ts:118` — le serveur n'émet ce 403
   que si `plan.features` ne contient pas `calls.agent`.
4. `kybernos-server/src/modules/billing/entitlements.ts:200` — les `features`
   viennent de la **version de plan épinglée sur l'abonnement**
   (`subscriptions.planVersionId`), pas du catalogue courant.

**Pourquoi Solo Plus est touché.** Le catalogue du jour liste bien `calls.agent`
pour `solo` (décision owner du 06/12, verrouillée par
`billing/catalogue-launch.test.ts:324`). Un abonnement créé avant cette date
pointe sur une version antérieure, qui ne la listait pas : une version publiée
n'hérite jamais des features ajoutées après elle.

**Trois corrections, pas une**

- **Client** — cesser d'aplatir les 403 : afficher le code serveur quand il est
  connu, et ne dire « ton offre » que sur `call_not_in_plan`.
- **Serveur** — décider du sort des abonnements épinglés : reprise des features
  ajoutées à une version (migration), ou publication d'une nouvelle version et
  réépinglage. C'est une **décision de facturation**, à trancher avant de coder.
- **Recette** — aucun des 729 cas de `docs/recette/cases-golden.json` ne couvre
  `call_not_in_plan`, `not-in-plan` ni la phrase. Les 123 cas « appel/voix »
  testent le média. À ajouter : un cas par code de refus de `agentRefusal()`
  (12 codes), plus un cas « Solo Plus → l'appel passe le portillon ».

**Fini quand** un compte Solo Plus épinglé ouvre un appel, et qu'un 403 d'une
autre nature affiche son vrai motif.

---

## Lot 1 — Listes et filtres

### 1a. Creations : masquer les types à zéro (item 2)

Le panneau de filtre par type affiche dix lignes à `0` pour onze documents.
Masquer un type dont le compteur est nul, sauf s'il est déjà coché (sinon on
perd le moyen de décocher), et garder « All » toujours visible.

- Emplacement : à confirmer (page Creations, filtre par type).
- Effort : S · Risque : faible.
- Fini quand : un compte sans Deck ne voit pas « Deck », et un type coché à zéro
  reste visible et décochable.

### 1b. Routage IA : une bulle par modèle (item 4)

Le nuage « Scores × prix » dessine une bulle par *offre*, donc le même modèle
apparaît plusieurs fois quand plusieurs providers le servent.

- Règle proposée : une bulle par modèle, on garde l'offre la moins chère à score
  égal, le provider retenu s'affiche au survol.
- Emplacement : à confirmer (`packages/kybernos-auto/client.js` porte les scores).
- Effort : S · Risque : faible · **à valider** : la règle de dédoublonnage.
- Fini quand : `claude-opus-5-5` n'apparaît qu'une fois, et le nom du provider
  reste lisible.

---

## Lot 2 — Identité visuelle : « Thème » → « Layout », 3 types (item 3)

Dans le menu du compte, « Thème » devient « Layout » et propose trois types :
Knowledge Work, Software Engineering, et un troisième **Assistant**.

Description proposée pour le troisième (à valider) :
> Interface épurée centrée sur la conversation : Kaby au premier plan, les outils
> masqués jusqu'au besoin.

**Contrainte à vérifier avant d'écrire une ligne.** La chaîne « Knowledge Work »
n'a été trouvée ni dans `packages/`, ni dans `sources/`, ni dans l'installation
DSH (`~/.dsh/kybernos/moteur/0.3.0-rc.1/`). Deux cas :

- si l'écran est **Kybernos**, on ajoute le troisième type directement ;
- s'il est **natif DSH**, l'`AGENTS.md` du dépôt interdit tout nouveau patch
  moteur : il faut passer par un seam (`ctx.inject`, slot, `systemPrompt.context`)
  ou par un réglage, pas par une modification du moteur.

- Effort : S si Kybernos, M si seam DSH · Risque : moyen.
- Fini quand : le menu dit « Layout », le choix persiste après redémarrage, et le
  troisième mode a un effet visible et réversible.

---

## Lot 3 — Panneau droit : fusionner Équipe dans Sous-agents (item 5)

Aujourd'hui « Équipe » (blocs `recette-golden-v3` et `recette-golden-v3-exc`) et
« Sous-agents 9 » comptent les mêmes agents deux fois.

Structure proposée, validée en wireframe :

```
Sous-agents 9                                  6 en cours
▾ ● recette-golden-v3                    5/6 · muse-ember-1.1
     ✓ Cadrage…            terminé
     ◐ web2                en cours
     ▾ ● recette-golden-v3-exc        1/3
          ✓ apps           terminé
          ○ web            en attente
  ○ Vérifier lignes webgap…            3m 35s   ›
```

Trois principes : **un seul compteur**, **l'équipe est un nœud repliable** (pas
une section), **chaque agent ouvrable** au clic.

- Effort : M · Risque : moyen (structure partagée par plusieurs vues).
- Fini quand : un agent n'apparaît qu'une fois, replier l'équipe replie tout son
  sous-arbre, et les états (terminé / en cours / en attente) restent lisibles en
  thème sombre.

---

## Lot 4 — Espaces : archiver un workspace + Danger zone (item 1)

**A. Archiver un workspace.** Le menu workspace propose aujourd'hui
« Archive all sessions » et « Delete workspace », mais pas d'archivage du
workspace lui-même. Il faut : archiver, **voir les archivés**, restaurer.

- Vérifier d'abord si DSH expose déjà l'archivage de workspace (le menu est en
  partie rendu par le plugin : `Delete workspace` vit dans
  `sources/kybernos-plugin-client/14-kybernos-nav-column.js`).
- Effort : M · Risque : moyen (état persistant, migration douce).
- Fini quand : un workspace archivé disparaît de la liste par défaut, reste
  atteignable par un filtre, et se restaure sans perte.

**B. Onglet « Danger zone » dans la page projet**, avec **Archive** et **Delete**
séparés. Aujourd'hui seul « Delete workspace » existe, en bas de l'onglet
Details, sans regroupement.

- Effort : S · Risque : faible.
- Fini quand : les deux actions sont dans un même bloc visuellement distinct,
  Delete demande une confirmation nommée, Archive non.

---

## Lot 5 — Cloud GPU (item 6) — maquettes déjà livrées

**A. Réglages › Cloud GPU devient une page de présentation qui renvoie au
serveur.** La création a migré côté serveur ; la page garde un bandeau d'état
quand un GPU existe (en veille, crédits, minutes du mois), puis explique et
renvoie.

**B. Composer, sélecteur de modèle : groupe « Mes GPU privés » après « Worker »**,
avec cadenas, carte et contexte par modèle, et une invitation quand aucun GPU
n'existe.

Maquette de référence (réelle, sombre/clair, jouable) :
`mockups/gpu-prives/index.html`.
Deux contre-propositions : `mockups/cloud-gpu-marketing-opus.html`,
`mockups/cloud-gpu-marketing-antigravity.html`.

**Décisions ouvertes**
- « crédits » ou dollars : la mémoire du compte dit budget en dollars, la page
  dit crédits.
- URL du serveur (placeholder `https://kybernos.app`).
- Le groupe suit-il le plan (masqué si aucun GPU possible) ?

- Effort : M · Risque : faible (la route GPU existe déjà :
  `packages/kybernos-cloud/gpu-route.mjs`).
- Fini quand : la page ne crée plus rien localement, le lien serveur s'ouvre, et
  les modèles GPU apparaissent dans le groupe dédié du composer.

---

## Lot 6 — Maquettes : commentaires ancrés (item 8)

Chaque maquette embarque une couche de commentaires, comme Claude :

- clic sur n'importe quel élément → bulle ancrée ;
- les remarques persistent (`localStorage`) et **« Voir tous les commentaires »**
  les liste toutes ;
- chaque ligne porte un statut : `corrigé` / `à trancher` / `refusé` ;
- export `feedback.json` à côté de la maquette — **c'est ce fichier que Kaby
  relit avant chaque version**, en verbatim, et qui remonte dans le chat.

C'est la version jouable de `feedback.md` déjà exigé par la skill `maquette-dsh` :
la remarque vit dans la bulle, le refus ne se rejoue pas.

- Effort : M · Risque : faible.
- Fini quand : une remarque posée sur un bouton survit au rechargement, sort dans
  l'export, et la version suivante de la maquette la cite.

---

## Ce qui reste à trancher

1. **Lot 0** : reprise des features pour les abonnements épinglés, ou nouvelle
   version de plan + réépinglage ? Décision de facturation, pas technique.
2. **Lot 2** : le choix de layout est-il Kybernos ou natif DSH ?
3. **Lot 1b** : règle de dédoublonnage des bulles (moins cher, ou meilleur score ?).
4. **Lot 5** : « crédits » ou dollars ; URL réelle du serveur.
5. **Ordre** : le lot 0 passe-t-il devant tout le reste (recommandé) ?
