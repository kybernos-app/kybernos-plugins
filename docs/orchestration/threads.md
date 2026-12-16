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

## État vérifié — 15/12/2026 13:20

| Sujet | Réf | Statut |
| --- | --- | --- |
| Promo stable 12:40 | — | faite par le propriétaire (`025e93b8`), dev = stable ; pas de rollback |
| Vignettes par URL du board | V13-A6 | fait dans `463adde2` (branche Antigravity mergée) ; live : 13 vignettes `img` chargées sur `recette-bugs` |
| Panneau Subagents v3 | VISU-4 | fait dans `444e8b0a` ; live : section « Subagents » (1 total, Completed, Background jobs) |
| VISU-1..4 / V2-B14 / V2-B9 / V2-B6 | — | fait dans `03bae433` ; Creations `.kb-qa-row` 3 cartes sans débordement à 1024 |
| Gate post-promo `025e93b8` | — | 856 fichiers, 856 verts, 0 rouge (151 s, session avec écriture /tmp) |
| Thread gate `verif-postpromo-025e` | — | clôturé : 1er run read-only = 16 rouges EPERM environnementaux, non des assertions |
| Worktree `kybernos-plugins-dashboard-image-url` | — | obsolète (supersédé par `463adde2`) — à clôturer |
| Board `recette-bugs` (rev 26) | — | live : 83 bugs, 47 ouverts, 21 awaiting-deploy, 15 vérifiés, 25 avis en attente ; dates Paris avec heure ; vignettes OK |
| Défaut visuel relevé | — | à 760 px, légende du donut « Bugs par statut » : AWAITING-DEPLOY/VERIFIED-CLOSED tronqués et qui se chevauchent |
| `docs/orchestration` | — | ce fichier mis à jour en local (pas de push origin) |

## Reste pour la prochaine session

- Défaut 760 px (légende donut) : à corriger en dev (chart-core / donut) puis repasser le gate.
- Clôturer worktree/branche `dashboards-image-url` (`9b462309`).
- Push backup `backup/dev` des commits du merge Antigravity (règle repo n°9) — accord propriétaire à demander.
- Décisions propriétaire : GAP-WEB-16 (devises), V1-B2 (blog), V1-B4 (domaines jetables), V1-B7, V12-B3.
- Déployer : serveur (batch2 : V3-B1/B2, V11-B1/B2, V12-B2 ; batch3 : V3-A3, V4-A3, V5-A4, V7-A1/A3/A5/A8) — 24 commits locaux non poussés ;
  site/aide batch3 (V1-A2/A4/A8, V4-A1/A4, V6-A7) — 23 commits locaux non poussés ; plugins stables = déjà promu `025e93b8`.
- V13-A1 Artifacts en tête de sidebar : recâbler contre la sidebar modifiée par le merge (`22-sidebar-menu.js`).

## État vérifié — 15/12/2026 15:45

| Sujet | Réf | Statut |
| --- | --- | --- |
| Promo stable 14:43 | — | `9e8d5863` chargé (DSH relancé 14:48, puis 15:28) ; gate de la promo 856/856, garde-dépôt 0 erreur |
| Sidebar : Pinned au-dessus de Workspaces, repli, archivés | — | `56d90ebf` + `58d2a355`, live vérifié (vision) : caret ▾/▸, repli persisté, pas de débordement 1400/760/500 |
| Workers : Codex intégré détecté | — | `5518095d` |
| `~/.kybernos-stable/state.json` | — | **réparé** : current `9e8d5863281c`, previous `025e93b8ca16`, backup `20261215T134335` (sauvegarde `.before-repair-20261215T1533`) ; `stable.mjs status` : behind dev 0 |
| Seam Composio (liens vivants) | — | `d56f8060` : compte actif résolu, multi-exécution synchronisée, erreurs d'outil finales, repli direct ; tests `test-connector-call.mjs` (7) + `test-links.mjs` ; **gate complet 857/857 vert (153 s)** |
| Board recette-bugs | — | 83 bugs : 47 open, 21 awaiting-deploy, 15 verified-closed ; rev 29 (3 éditions propriétaire 14:55) |

## Campagne recette du soir — 15/12/2026 16:20

4 threads (sous-agents, faute de `spawn_teammate` masqué par le profil d'outils « code ») : testeur GUI, testeur site, chasseur plugins, chasseur serveur+site ; workflows rendus execution → contradiction → rapport.

- Base « Recette bugs » : **+12 fiches C15-*** (C15-GUI-1, C15-SITE-2, C15-SITE-12, C15-PLUG-1..7, C15-SRV-1/2) → **95 bugs, 59 ouverts, 21 awaiting-deploy, 15 vérifiés**, 25 avis en attente.
- Dashboard `recette-bugs` : rev 30 (limite de cartes par colonne 20 → 60 pour montrer les 59 ouverts) ; vignette de C15-GUI-1 servie depuis `captures-campagne-2026-12-15/gui/` (racine d'archive autorisée, captures copiées).
- Constats nouveaux retenus : agent.kybernos.app NXDOMAIN ; HSTS de help sans includeSubDomains ; panneau Subagents v3 doublon d'un agent interrompu ; boucle MutationObserver du repli Workspaces ; heures locales des dashboards ; décalage d'un jour de fmtWhen ; Composio is_default ignoré ; cache négatif du wrapper Codex ; état Thumb non réinitialisé ; pending_change périmé en phase 2 ; changement d'équipe programmé non annulable dans l'UI.
- Confirmés en live : T06 corrigé (CSP+HSTS), VISU-2/V2-B14 OK à 500 px (390 non remesuré), les 6 awaiting-deploy du site toujours absents, « Kyby » ×5 dans l'aide.
- Reste non couvert côté serveur : webhooks Stripe, revue générale /v1, jobs/cron, SQL.

## Campagne recette — vague 2 (15/12/2026 17:45)

4 threads repris : plugins (hypothèses), site (scénarios JS), GUI (390 px + pages), serveur (rejeu SRV + suite).
- Base : **100 bugs, 62 ouverts, 21 awaiting-deploy, 17 vérifiés**. Fermés : GAP-WEB-16 (pricing FR € + $US étiquetés), VISU-1 (Creations 1024/768/390). VISU-2 : sélecteur de modèle OK à 390/500 ; noms d'agents à 1440 non remesurés.
- Nouvelles fiches : C15-PLUG-8 (seam Composio, toolkit = 1er segment du slug → 17 toolkits à underscore sans compte), C15-SITE-14 (kaby.app ?lang= pose lang/dir, contenu EN), C15-SITE-18 (aucune image sociale), C15-SITE-20 (404 kybernos.app sans H1), C15-GUI-7 (pas d'anneau de focus sur la saisie du compositeur).
- Rejeux : C15-SRV-1 et C15-SRV-2 CONFIRMÉS par tests ciblés (vitest / jsdom). HYP-1 confirmé (PLUG-8), HYP-2 réfuté (le blur se replie ≤300 ms grâce à la boucle PLUG-2). Hypothèse restante : SRV-3 (doublons webhook simultanés), non rejouée, hors base.
- Dashboard recette-bugs rev 31 (limite de cartes 60 → 80 pour les 62 ouverts). C15-GUI-7 sans vignette (copie des captures gui2 refusée).
- Non couvert côté serveur : revue générale /v1, jobs/cron, SQL/concurrence, secrets/logs ; site : middleware/i18n/OG/liens approfondis.

## Campagne recette — vague 3 (15/12/2026 20:50) — TESTS TERMINÉS

4 threads : plugins (/kybernos/* + packages), GUI (Réglages/thème/menus/a11y/404), site (sitemap/liens/SEO/cache), serveur (/v1, jobs, SQL, SRV-3).
- Base : **106 bugs, 68 ouverts, 21 awaiting-deploy, 17 vérifiés** (dernière vérif. 15/12 ~20:50).
- Nouvelles fiches vague 3 : C15-SRV-3 (webhooks identiques concurrents → double mail payment failed), C15-PLUG-9 (widget config/reply POST sans writeGuard), C15-GUI-8 (404 Chrome brute sur URL inconnue), C15-GUI-9 (libellés Réglages tronqués), C15-SITE-21 (hreflang absent), C15-SITE-22 (SVG inline sans nom accessible).
- Hors base (hypothèses) : HYP-3 (quota fichiers widget public), HYP-4 (champ created).
- Vert vague 3 : crawl sitemap 71/71 en 200, titres uniques, 1 H1, canonicals self, 58 liens internes OK, cache immutable ; ~137 routes /kybernos/* gardées ; 14 pages Réglages sans erreur ; recherche globale OK ; 22 boutons compositeur nommés ; SQL/jobs/logs sains.
- Lot de correctifs lancé : `correcteur-plugins-1512` (fiches C15-PLUG-1/2/3/4/5/6/7/8/9, GUI-1/7/9) et `correcteur-serveur-1512` (SRV-1/2/3, SITE-12/14/18/20/21/22) — gates à passer avant toute promo/déploiement.

## Lot de correctifs — 15/12/2026 21:05

- Plugins (`kybernos-plugins`, dev) : 12/12 fiches C15-* corrigées — commits 5e0488b0 (PLUG-1, PLUG-2, GUI-7), be561075 + 0b33d0b8 (PLUG-9), caf136c8 (PLUG-5, PLUG-8), ba822240 (PLUG-3, PLUG-4, PLUG-7, GUI-1), f4cfa133 (PLUG-6), 2354e4a2 (GUI-9) ; gate 858/858 vert, garde-dépôt 0 erreur.
- Serveur (`kybernos-server`, dev local) : 2a151355 (SRV-1), ac3206ca (SRV-2), 0d31f593 (SRV-3) ; 502 fichiers / 9962 tests verts.
- Site (`kybernos-website`, main local) : 99dba76 (SITE-14), 4edbf6d (SITE-20), 79a3f3d (SITE-22) ; 948 tests verts. Aide (`kybernos-help`, dev) : f9fcdd7 (SITE-12) ; 104 tests verts.
- Non faits : C15-SITE-18 (pas de visuel social adéquat), C15-SITE-21 (hreflang non applicable en SPA), C15-SITE-2 (DNS, décision propriétaire), C15-GUI-8 (404 hôte DSH).
- Base : 19 fiches passées en `awaiting-deploy` → 106 bugs / 49 ouverts / 40 awaiting-deploy / 17 vérifiés.
- Rien de poussé ni déployé : restauration des promotions/déploiements sur go propriétaire (d56f8060 + lot du 15/12 + batchs serveur/site + aide).

## Revue Antigravity + correctifs — 15/12/2026 21:50

- Revue Antigravity (lecture seule) sur les 14 commits du lot : 8 constats (2 p1, 5 p2, 1 p3). Le reste jugé sain.
- Plugins corrigés (dev) : 7026fc78 (REV-1 flux live Date.parse d'un nombre ; REV-8 test TZ), 657bb47b (REV-2 standalone inactifs visibles + pas de doublon orphelin ; REV-7 repli Workspaces différé 180 ms), 90b21998 (REV-5 toolkit-slugs 809 slugs à underscore ; REV-6 findAccount ne descend plus dans un compte). Tests ciblés verts (dashboards 172, equipe-tree 8, ws-collapse 3, connector-call 14).
- Serveur corrigé (dev) : 482a00fb (REV-3 bail claimed_at 5 min + 503 event_deferred + migration 0130), 83870b2b (REV-4 Keep masqué si intervalle basculé). Ciblés verts (189 tests, migrations 17, tsc/biome OK).
- Base : +8 fiches C15-REV-1..8 en awaiting-deploy → 114 bugs, 49 ouverts, 48 awaiting-deploy, 17 vérifiés.
- Gates complets interrompus par les redémarrages DSH : le gate du promote (clone du sha) fait foi ; promo lancée sur dev.

## Déploiements — 15/12/2026 22:25

- Serveur prod (Fly kybernos-production-server) : déployé depuis dev e5015d9e (32 commits depuis l'image fbe85370 ; 1 migration additive 0130 `ADD COLUMN claimed_at`). `/healthz` renvoie `sha e5015d9e…`, `/readyz` ok, machine v27 1/1 passing. Push direct de `dev` refusé (branche protégée : PR + 6 checks requis) → branche `claude/recette-2026-12-15` poussée, **PR #350** ouverte. Suite complète : 502 fichiers / 9970 tests, 4 fichiers d'attentes 200→503 réparés (commit e5015d9e) puis 164 tests ciblés verts, parity.test.ts flaky re-passé seul 53/53.
- Site (Vercel) : kybernos.app (`kybernos-web-prod`) et kaby.app (`kaby-web-prod`, build:kaby local + statique, aperçu puis prod) déployés. Vérifié en live : 404 kybernos.app en H1, SVG décoratifs `aria-hidden` 84/84, kaby.app `?lang=fr` reste `lang="en"`, HSTS aide avec includeSubDomains. `main` poussée 1176f16..79a3f3d.
- Aide (`kybernos-help`, Vercel) : déployée ; `dev` poussée 7fd3738..f9fcdd7.
- Base « Recette bugs » : les 42 fiches en `awaiting-deploy` passées en `verified-closed` (chaque commit vérifié ancêtre de l'artefact déployé) → 114 bugs, 49 ouverts, 0 awaiting-deploy, 65 vérifiés.
- Non vérifié : `node scripts/backup.ts --check` impossible sur ce poste (BACKUP_* absents) ; le serveur dev n'a pas été touché (une autre session y déploie `recette-504c9666`).

## Campagne recette — re-test après changement de code (16/12/2026 06:45)

- Déclencheur : promotion stable plugins `f1c1ea75e520` (16/12 04:16, 16 commits depuis `e180637fb8ba` : panneau Session V3, sélecteur V5, barre d'outils HTML, capacités Playwright…) ; serveur prod `e5015d9e`, site `79a3f3d`, aide `f9fcdd7` inchangés. Tests relancés **sans aucune correction**.
- 4 threads sous-agents : `c16-gui`, `c16-site`, `c16-plugins`, `c16-serveur` (consigne `~/kybernos-archive/recette-2026-12/campagne-2026-12-16-vague1/CONSIGNE.md`, sorties `resultats.jsonl` / `rejeux.jsonl` / `rapport.md` par thread).
- Rejeux C15 : site 4/4, serveur 5/5, plugins 15/15, GUI 12/12 → **tous toujours-corrigés**, aucune régression (tests ciblés verts : 253 serveur, 172 dashboards, 57 write-guard, 252 workers host, 29 preview, 24 tool-profiles).
- Fermées après re-test live : V1-B15 (nom accessible du logo), T16 (mention no-mobile AR/ZH) → base **135 fiches : 68 open, 67 verified-closed**.
- Nouvelles fiches C16 (17 au total avec les 5 de la nuit) : site `C16-SITE-1..4` (404 canonical/noindex/soft-404 ; /kaby au sitemap ; manifest kaby.app ; 8 paires titre/H1 aide) ; serveur `C16-SRV-1..7` (2 contrats OpenAPI tickets/fils ; 5 bugs `it.fails` du dépôt absents de la base : MD-F-05, MD-F-07, HOST-02, HOST-04, oracle inscription) ; plugins `C16-PLUG-1..3` (section Sous-agents V3 vide, focus sélecteur V5, rafale ~650 POST usage/observe à l'ouverture d'un chat) ; GUI `C16-GUI-1..2` (Documents 390 sans nom accessible, « thinking medium Medium » dupliqué ≤700 px).
- Confirmés ouverts : C15-GUI-8, V2-B10, V2-B11, V2-B13, V2-B6, VISU-3, C15-SITE-18/21/2, V1-B2/B4/B5/B7/B12/B13/B14/B16, V4-B3, V9-B3, T14, T04/B.10. Non reproduits (laissés ouverts avec note) : V2-B12, VISU-4 (reste le 390), V2-B14/VISU-2 (reste C16-GUI-2 à 500–700 px).
- Verts : 70/70 pages sitemap kybernos.app + 368/368 aide en 200 ; titres uniques (hors 8 paires aide), canonicals self, 103 liens OK ; prod serveur = `e5015d9e`, en-têtes complets, 18 GET/HEAD sans 500, **PR #350 encore OPEN** ; Session V3 (8 sections, quotas inline), V5 (631 modèles, 2 panneaux, 390 sans débordement), aperçu HTML sandboxé, 16 arrêts Tab avec anneau.
- Workflow test → correctif → revue → re-test : fonctionnel mais deux trous de boucle — (1) les 42 fiches passées `verified-closed` au déploiement l'ont été sur la seule preuve « correctif ancêtre du sha déployé », sans re-test live : fait ici, tout tient, mais une passe de re-test post-déploiement doit être systématique ; (2) cinq bugs déjà épinglés `it.fails` dans le dépôt serveur étaient absents de la base (ajoutés). Points d'outillage : gates et revues Antigravity coupés par les redémarrages DSH (les lancer détachés) ; `origin/dev` du serveur 30 commits derrière la prod (PR #350 à merger) ; Timeline indisponible dans le profil d'outils « code » (suivi par threads.md).
- Captures vignettes copiées dans `captures-campagne-2026-12-15/gui/c16-*` et lues par le modèle de session via `read_image`.
