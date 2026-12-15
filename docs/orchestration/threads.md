# Mémoire workspace — orchestration par sujet

Règle (défaut plugin, 15/12/2026) : un sujet = un bloc court numéroté dans la réponse ; un thread par sujet
(subagent, team, workflow) ou le thread existant ; une question d'un worker remonte au propriétaire,
sa réponse repart dans le thread avec le contexte utile.

Le détail vivant d'un chat reste dans sa Timeline (mémoire de session) ; ici, seulement le durable partagé.

## État à la clôture — 15/12/2026 11:50

| Sujet | Réf | Statut |
| --- | --- | --- |
| Prompt par défaut — orchestration + contrôle UI | V13-A2 | fait, dev `6b2dcb59`, promu stable 03:06 |
| Artifacts en tête de la sidebar | V13-A1 | maquette validée (docs/handoff/sidebar-artifacts/maquette-v1) — à câbler |
| Recette 14/12 — P1/BATCH2/BATCH3 | — | mergé dev ; 19 fiches `awaiting-deploy` ; serveur/aide/plugins à déployer |
| Dashboards : tri par en-tête + resize + sidebar compacte | V13-A3 | fait, dev `4a756539` |
| Workspace archivé + « Archive workspace and chats » | V14-B1, V13-A4 | fait, dev `a8de963e` — awaiting-deploy |
| Sondage minute des subagents/workers | V13-A5 | fait, dev `b19c9f2e` |
| Vignettes par URL du board | V13-A6 | repris par Antigravity ; WIP stoppé : worktree `kybernos-plugins-dashboard-image-url`, branche `dashboards-image-url`, commit `9b462309` |
| Champ pièce jointe « Capture » sur bug | — | champ `capture` créé (attachment) — vide, non utilisé |
| Docs de session | — | commit `6fa8a38a` (ce fichier + maquette Artifacts) |

## Reste pour la prochaine session

- Promouvoir stable sur go : dev contient (depuis la dernière promo 6b2dcb59) le tri/resize dashboard,
  l'archivage workspace, le sondage subagents.
- Retour Antigravity attendu : prompt « vignettes URL + layout + bugs VISU » (donné le 15/12 ~04:30) ;
  worktree `kybernos-plugins-recette-1512` (branche `recette/dashboard-ui-1512`) visible.
- Décisions propriétaire : GAP-WEB-16 (devises), V1-B2 (blog), V1-B4 (domaines jetables), V1-B7, V12-B3.
- Déployer : serveur (V3-B1, V3-B2, V11-B1/B2, V12-B2), aide (V1-B6, V4-B1), plugins stables.
