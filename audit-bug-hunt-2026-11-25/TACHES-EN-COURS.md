# Tâches en cours — reprise du 2026-11-25

Base : branche `fix-dsh-mobile-p0`, commit `6b844c22` (worktree `.agents/worktrees/fix-dsh-mobile-p0`).
Décisions validées : Q1–Q5, Q7 en A ; **Q6 = B (anglais par défaut)** ; D1–D5 en A (`recette-dsh-2026-11-25/decisions-validees.json`).

## Goal
Fermer les bugs P0/P1 de l'audit mobile/UX sur une branche propre, un correctif = un commit, sans push,
puis rejouer la recette (`recette-dsh-2026-11-25/recette-dsh.html`) pour vérifier qu'aucun cas ne régresse.

## Fait
- [x] T0 — Compositeur visible à 320×568 et en paysage (24/24 au contrôle live) — `f657b3a9`
- [x] T1 — Un seul nom : Apps partout, Connecteurs seulement dans Avancé (Q1) — `fbee5d80`
- [x] T2 — Une seule cible de menu sur téléphone + actions principales à 44 px — `6b844c22`
- [x] T3 — Vérifier « 40 contrôles recouverts » sur Apps : **non reproduit** (0 à 1400, 1 fantôme à 390, réglé par T2)

## En cours / à faire
- [x] T4 — Accueil : la carte « no model » attend qu'on écrive (Q7) — `f22b4846` (27 contrôles / 3 CTA → 24 / 1)
- [x] T5 — Feuille « + » : deux sections nommées, tag BETA retiré — `d6fe11b5`
- [x] T6 — Paysage 844×390 : cibles 44 px (sous-agent `landscape-44b`, mesuré et commité) — `d6121743`
- [x] T7 — Les réglages techniques de Réglages › Plugins derrière une ligne « Avancé » — `af733b7c` (118 contrôles replié / 151 ouvert)
- [ ] T8 — Rejouer la recette complète et remplir `campagne-template.md`.

## Règles pour toute personne ou agent qui reprend
1. Un correctif = un commit, message conventionnel, **aucun push**.
2. Ne pas toucher `packages/kybernos-plugin/economie-contexte.mjs` ni son test (autre session).
3. Sandbox jetable uniquement pour les écritures ; `:3080` en lecture seule.
4. Un worktree par tâche (`git worktree add .agents/worktrees/<nom> -b <branche> 6b844c22`).
5. Preuve mesurée avant/après dans le message de commit ; gate `node scripts/run-all-tests.mjs`.

## Délégation (2026-11-25)
- `landscape-44` (subagent) : **bloqué** — le dépôt est en lecture seule pour les subagents (`refs/heads/fix-landscape-44.lock` refusé). Aucun fichier modifié. T6 repris directement.
- `jargon-audit` (subagent Claude Code) : **échec** — permission refusée par le mode « acceptEdits » (aucune approbation humaine possible), code 1. Aucun fichier écrit.
- **Conclusion** : dans cette session, les sous-agents ne peuvent ni écrire dans le dépôt, ni obtenir d'approbation. La délégation est donc inopérante ici ; les tâches T5–T7 sont reprises directement dans le worktree `fix-dsh-mobile-p0`.

## Mesures T4 (accueil 390x844, téléphone)
- 27 contrôles visibles sur le premier écran.
- 3 appels à la connexion concurrents : « Sign in to Kybernos » (y=343), « Add a model » (y=343), « Cloud Computer — Sign in to use it » (y=601).
- La ligne « No model to answer with yet » répète la même information que les deux boutons.

## État au dernier point
- Commits de la branche : `f657b3a9` (compositeur), `fbee5d80` (Apps), `6b844c22` (cibles 44 px), `f22b4846` (accueil), `d6fe11b5` (feuille +).
- Gate à chaque fois : 702/703 verts, le rouge restant est l'artefact de `HOME` du sandbox.
- T6 (paysage) relancé en sous-agent `landscape-44b` (antigravity) ; si le dépôt lui est encore en lecture seule, il le dit en une ligne et je le reprends.
## Reste
- [~] T8 — Campagne rejouée sur la branche : voir `recette-dsh-2026-11-25/campagne-2026-11-25.md`.
  Gate 702/703 ; batterie live `composer,connectors,mobile,menu` : 6 pass, 2 inconclusive, 5 fail — dont 2 qui
  repassent seuls (instables) et 1 sans rapport (galerie de thèmes). Reste à rejouer sur une sandbox avec compte
  et modèle, et les 102 cas manuels sur un vrai téléphone.
