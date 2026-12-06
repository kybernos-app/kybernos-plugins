# POC « Projets Kaby » : scénario de test (10 minutes)

Ce POC n'ajoute aucun écran. Il ajoute une skill, `kaby-project`, qui donne à Kaby la méthode du coordinateur. Il s'appuie sur ce que DSH sait déjà faire : arbre de tâches du Timeline, sous-agents, coéquipiers (`spawn_teammate`), `send_message`.

## Ce qui a changé dans le dépôt des plugins (non commité, non poussé)

- `packages/kybernos-plugin/skills/kaby-project/SKILL.md` : la skill.
- `packages/kybernos-plugin/index.js` : `kaby-project` est ajouté à la liste `KB_SHIPPED_SKILLS`. Au prochain démarrage, DSH installe donc la skill dans `~/.dsh/skills/`. Il ne touche jamais une copie que tu aurais modifiée.

## 1. Préparer (1 minute)

1. Dans n'importe quel chat, écris « Redémarre DSH ». Kaby utilise son outil de redémarrage, qui reprend les sessions en cours. La skill s'installe au démarrage.
2. Ouvre un **New chat** dans le workspace `kybernos-plugins`, en mode **Workspace Write**.

## 2. Le message à envoyer (copier-coller)

> Lance ça comme un projet avec la skill kaby-project.
> Dossier du projet : ~/kybernos-projects/poc-projet (crée-le).
> Objectif : une page de présentation de Kybernos Connect pour des clients non techniques (connect.html, une seule page, sans dépendance externe) et une FAQ de 8 questions (faq.md), toutes deux dans le dossier du projet.
> Source à lire, sans rien y modifier : ~/kybernos-projects/kybernos-plugins (les README de packages/kybernos-kyber, kybernos-cloud, messaging et kybernos-session-msg).
> La page et la FAQ sont écrites par deux fils différents. Pose-moi une seule vraie question si besoin.

## 3. Ce que tu dois voir (5 à 8 minutes)

| Étape | Où regarder | Attendu |
|---|---|---|
| Plan | Panneau de droite › Timeline › Task Tree | 4 à 6 tâches. Chacune dit comment elle tourne : swarm, owner, decision ou single. |
| Go unique | Le chat | Kaby résume le plan en quelques lignes et demande **un seul** go. |
| Swarm | Popover ☰ › Subagents | 3 ou 4 lecteurs en parallèle, terminés en moins de 2 minutes. |
| Fils | Popover ☰ et onglets à droite | Deux coéquipiers, `write-page` et `write-faq` par exemple, ouverts en onglets avec leur « Task message received » (le brief). |
| Tableau partagé | `poc-projet/.kaby-project/BOARD.md` | Un bloc par fil : Owns / Doing / Found / Needs. |
| Rapports | `poc-projet/.kaby-project/reports/` | Un fichier court par fil, et pas de copie des transcriptions dans le chat de Kaby. |
| Décision | Le chat | Au plus une question, avec des options et une recommandation (le ton ou le titre de la page, par exemple). |
| Relecture | Popover ☰ › Subagents | Un relecteur neuf avant que Kaby annonce la fin. |
| Fin | Le chat | Un message de clôture avec les deux fichiers, les décisions prises et le coût. Le dépôt des plugins n'est pas modifié. |

## 4. Ce que le POC ne couvre pas

Les ajouts d'interface de la maquette (point d'état, « Runs as », encart de contexte, alerte de conflit dans Reports), le budget en euros par fil et le blocage automatique des écritures hors périmètre. Dans le POC, ces règles sont des consignes données à Kaby : la skill lui fait vérifier les fichiers modifiés après chaque rapport.

## 5. Ce qu'on mesure pour décider la suite

1. Kaby a-t-il gardé un contexte léger ? Le pourcentage de contexte en bas de son chat devrait rester sous 30 %.
2. Chaque fil a-t-il bien écrit uniquement dans ses fichiers ?
3. Combien de questions t'ont été posées ? Le but : une ou zéro.
4. Le coût total, à comparer avec le même travail demandé à Kaby seul dans un chat normal.
