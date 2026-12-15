# Mémoire workspace — orchestration par sujet

Règle (défaut plugin, 15/12/2026) : un sujet = un bloc court numéroté dans la réponse ; un thread par sujet
(subagent, team, workflow) ou le thread existant ; une question d'un worker remonte au propriétaire,
sa réponse repart dans le thread avec le contexte utile.

Le détail vivant d'un chat reste dans sa Timeline (mémoire de session) ; ici, seulement le durable partagé.

| Sujet | Thread / réf | Statut | Question en attente |
| --- | --- | --- | --- |
| Prompt par défaut — orchestration + contrôle UI (V13-A2) | commit `6b2dcb59` (dev) | fait : 2 blocs (141/142), 853/853 verts | — |
| Artifacts en tête de la sidebar (V13-A1) | maquette validée le 15/12 | à câbler (dev) | — |
| Recette 14/12 — lots P1/BATCH2/BATCH3 | dev mergé, 19 fiches `awaiting-deploy` | déploiement serveur/aide/plugins à venir | — |
| Dashboard sidebar : compact + resize par widget (retour 15/12) | subagent `dashboard-sidebar-compact` | coupé par redémarrage 03:06 — inactif, worktree kybernos-plugins-sidebar-dash (2 fichiers non commités) ; config recette-bugs rev 24 | — |
| Panneau Subagents réel ≠ maquette v3 (retour 15/12) | subagent `subagents-panel-v3` | inactif — worktree+branche disparus, rien livré ; à relancer | — |
| Dashboards : tri par en-tête + resize des sections (V13-A3) | subagent `dashboard-sort-resize` | en cours | — |
| Champ « Capture » pièce jointe sur bug | — | champ texte `screenshot` existe (13 chemins) ; ajout champ `capture` refusé sur la carte | relancer l'ajout ou faire dans Tables ? |
| Sondage minute des subagents/workers (V13-A5) | subagent `subagents-poll-minute` | en cours | — |
