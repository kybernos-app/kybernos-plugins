# Phase K — Tous les plugins de Kybernos Suite (2026-12-11, DEV http://127.0.0.1:3098)

Périmètre réellement joué : **point 1 (fiche + aide + lien réglages) sur les 58 modules**, captures lues une par une ; **test propre passif** sur 3 modules (Terminal OK, Refs KO, Mermaid KO). Aucune désactivation/réactivation (points 2-3) : clôture de campagne avant leur lancement, aucune modification de profil. Points 5 (journal) et 6 (375 px) non joués.

Méthode : Settings > Système > Kybernos Suite, module cherché via « Search a module… », fiche ouverte, capture 1440x900, lecture visuelle + scan DOM (scrollHeight/clientHeight, line-clamp, ellipse) = 0 texte coupé sur les 58. Lien réglages = bouton « Open Settings » et/ou « Open → » de la fiche ; « n/a » quand le catalogue ne déclare aucun écran de réglages (`where.page=false`).

## Tableau plugin par plugin

| Cas | Plugin | Fiche | Aide tronquée ? | Lien réglages | Test propre joué ? | Statut |
| --- | --- | --- | --- | --- | --- | --- |
| K.1 | Kybernos Core | OK | non | oui | non | untestable |
| K.2 | Suite | OK | non | n/a (fiche = page) | non | untestable |
| K.3 | Plugin registry | OK | non | n/a (pas d'écran) | non | untestable |
| K.4 | Theme | OK | non | oui | non | untestable |
| K.5 | Language | OK | non | oui | non | untestable |
| K.6 | Skills | OK | non | oui | non | untestable |
| K.7 | Commands | OK | non | oui | non | untestable |
| K.8 | Messages between chats | OK | non | n/a (pas d'écran) | non | untestable |
| K.9 | Reactions | OK | non | n/a (pas d'écran) | non | untestable |
| K.10 | Sessions | OK | non | n/a (where.page=false) | non | untestable |
| K.11 | Relaunch | OK (Off) | non | n/a (pas d'écran) | non | untestable |
| K.12 | About | OK | non | oui | non | untestable |
| K.13 | Remote control | OK | non | oui | non | untestable |
| K.14 | Changes | OK | non | n/a (pas d'écran) | non | untestable |
| K.15 | Audio & Video Calls | OK | non | oui | non | untestable |
| K.16 | Usage | OK | non | oui | non | untestable |
| K.17 | Workspaces & devices | OK | non | n/a (pas d'écran) | non | untestable |
| K.18 | Phone runtime | OK (Not installed) | non | n/a (pas d'écran) | non | untestable |
| K.19 | Summary | OK | non | n/a (module off) | non | untestable |
| K.20 | Kaby | OK | non | oui | non | untestable |
| K.21 | Search everywhere | OK | non | n/a (pas d'écran) | non | untestable |
| K.22 | Widget | OK (Experimental) | non | oui | non | untestable |
| K.23 | Activity log | OK | non | oui | non | untestable |
| K.24 | Security guard | OK | non | n/a (pas d'écran) | non | untestable |
| K.25 | Vault | OK | non | oui | non | untestable |
| K.26 | AI Providers and Models | OK | non | oui | non | untestable |
| K.27 | AI Routing | OK (Experimental) | non | oui | non | untestable |
| K.28 | Free LLMs | OK | non | oui | non | untestable |
| K.29 | Ollama local models | OK | non | oui | non | untestable |
| K.30 | Small model on the phone | OK | non | n/a (pas d'écran) | non | untestable |
| K.31 | Flow | OK | non | n/a (pas d'écran) | non | untestable |
| K.32 | Atlas | OK | non | absent (Settings > Atlas annoncé, nav absente : module off) | non | untestable |
| K.33 | Dashboards | OK | non | n/a (page non-Settings) | non | untestable |
| K.34 | Kaby, yours | OK | non | absent (Settings > Kaby annoncé, aucune nav trouvée) | non | untestable |
| K.35 | Slides | OK | non | n/a (pas d'écran) | non | untestable |
| K.36 | 3D modeller | OK | non | n/a (pas d'écran) | non | untestable |
| K.37 | Motion | OK (Alpha) | non | n/a (pas d'écran) | non | untestable |
| K.38 | Mini-apps | OK | non | n/a (pas d'écran) | non | untestable |
| K.39 | Reference chips | OK | non | n/a (pas d'écran) | oui — KO | ko |
| K.40 | Media player | OK | non | n/a (pas d'écran) | non | untestable |
| K.41 | Mermaid | OK | non | n/a (pas d'écran) | oui — KO | ko |
| K.42 | Terminal | OK | non | n/a (pas d'écran) | oui — OK | ok |
| K.43 | Webapp Creator | OK (Alpha) | non | n/a (pas d'écran) | non | untestable |
| K.44 | Documents | OK | non | n/a (page sidebar) | non | untestable |
| K.45 | Mockups | OK | non | n/a (Creations) | non | untestable |
| K.46 | Office | OK | non | n/a (pas d'écran) | non | untestable |
| K.47 | Databases | OK | non | n/a (pas d'écran) | non | untestable |
| K.48 | Apps | OK | non | n/a (page Apps) | non | untestable |
| K.49 | Knowledge Base | OK (Experimental) | non | n/a (pas d'écran) | non | untestable |
| K.50 | Connectors | OK | non | oui | non | untestable |
| K.51 | Workers connectors | OK (Not installed) | non | n/a (pas d'écran) | non | untestable |
| K.52 | Workers | OK | non | oui | non | untestable |
| K.53 | Web Search | OK | non | oui | non | untestable |
| K.54 | Front desk | OK | non | n/a (page Front desk) | non | untestable |
| K.55 | Kaby MCP | OK | non | oui | non | untestable |
| K.56 | Kybernos Cloud | OK | non | oui | non | untestable |
| K.57 | Memory & Lessons | OK | non | oui | non | untestable |
| K.58 | Servers | OK | non | oui | non | untestable |

## Comptes

- **ok : 1** — K.42 Terminal (fiche + rendu terminal observé).
- **ko : 2** — K.39 Reference chips (P2), K.41 Mermaid (P2).
- **untestable : 55** — fiche jouée, test propre non joué (raison ci-dessous).
- **absent : 0** — les 58 modules sont au catalogue.

## KO et constats

1. **K.39 Reference chips — KO P2.** Session `recette-2026-12-10 (test manuel) : répo` : le lien Markdown `[Kybernos](https://kybernos.app)` reste une ancre simple, **0** pastille `.kyb-refs-chip`, **0** `.kyb-refs-cite`. Cause mesurée : le client du plugin cherche `div[class*="_markdown_"]`, alors que le DOM de DSH 0.2.3-alpha.4 porte `G5Nw3G_markdown` (sans underscore final) — le sélecteur ne matche plus. Repro : ouvrir cette session, lire la réponse ; attendu = pastille « kybernos.app » en fin de phrase + carte des sources. Preuve : `shots/K/K.39-refs-session2.png`.
2. **K.41 Mermaid — KO P2 (état d'installation à confirmer).** Deux sessions avec fence `mermaid` (graph TD A-->B ; flowchart TD A-->B-->C) restent des blocs « Code block » bruts (`pre.Cv2Uha_plain`), **0** SVG, `window.__DSH_MERMAID_ACTIVE__` indéfini. Le profil web contient `- id: dsh-mermaid / disabled: true` (bloc light-mode du 2026-10-27), donc le client n'est pas chargé, alors que la fiche de la Suite affiche « Active ». Repro : ouvrir une session avec ```mermaid ; attendu = diagramme SVG (clair/sombre). À rejouer après redémarrage avec l'entrée réellement active.
3. **Incohérence Suite/runtime (P3, non comptée en KO)** : Summary (K.19), Atlas (K.32) et Media player (K.40) sont désactivés dans le profil (`disabled: true`) mais leurs fiches affichent « Active » ; pour Atlas, le lien « Settings > Atlas » est de ce fait absent. Kaby, yours (K.34) annonce « Settings > Kaby » sans cellule de navigation correspondante.
4. Aide : **aucun texte tronqué** sur les 58 fiches (0 débordement/clamp détecté, captures lues). Les fiches riches (AI Providers, AI Routing, Memory, Databases) affichent « What it does » + étapes, complet.

## Tests propres non joués — raisons exactes

- **Téléphone uniquement** : K.18 (Not installed), K.30.
- **Module désactivé dans le profil light-mode** : K.19 (Summary), K.32 (Atlas), K.40 (Media player) ; K.11 Relance = redémarrage, hors périmètre (module Off).
- **Mutation de configuration/ données** : K.6 (installer une skill), K.7 (créer/supprimer une commande), K.17 (créer un workspace), K.25 (sceller carte/clé), K.26 (modifier une fiche modèle), K.34 (nom/voix/portrait), K.38 (installer une app native), K.44 (ajouter/déplacer un fichier), K.45 (éditer une maquette), K.46 (éditer un document), K.48 (base applicative), K.57 (mémoire : écrire/oublier), K.58 (ajouter/retirer un serveur) ; K.4 (thème) et K.5 (langue) : changement global interdit par le brief.
- **Tour de modèle / chat** : K.1 (Agent Teams/Créations/Automations), K.8 (message inter-sessions), K.9 (réaction), K.20 (Telegram/cloud), K.27 (routage), K.31 (tour coupé), K.33 (dashboard), K.35 (deck), K.36 (3D), K.37 (motion), K.43 (webapp), K.49 (knowledge + citations).
- **Externe / compte / appareil** : K.13 (QR téléphone), K.15 (appel vocal), K.22 (notifications), K.24 (actions à risque), K.28 (clés gratuites), K.29 (Ollama), K.50 (Composio/Gmail), K.52 (agents de code), K.53 (recherche web), K.54 (front desk public), K.55 (Claude Code), K.56 (code appareil).
- **Non parcouru avant clôture** : K.3 (installer/lire un plugin), K.10 (sessions/git), K.12 (page About), K.14 (puce Changes), K.16 (page Usage), K.21 (Cmd+K), K.23 (journal), K.47 (onglet Databases).
- **Non installé** : K.51 (Workers connectors).

## Limites

- Points 2-3 (désactiver/relancer/réactiver) : **non joués**, aucune désactivation lancée (consigne de clôture) ; le contrôle reste à faire sur 3 modules à faible risque.
- Point 5 (Journal d'activité) et point 6 (375 px) : non joués.
- Les liens « Open Settings » ont été vérifiés présents et cliquables dans la fiche ; la destination n'a été contrôlée que pour Kybernos Core (Outils) avant la clôture. Les captures de fiche sont dans `shots/K/K.*-fiche.png`.
