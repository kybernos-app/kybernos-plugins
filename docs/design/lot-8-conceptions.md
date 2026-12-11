# Lot 8 — quatre notes de conception

Écrit le 2026-12-11. Rien n'est construit. Chaque note dit ce qui existe déjà (fichiers relus), ce que je propose, le prix, et les décisions qui sont les vôtres.
Règles respectées : facturation en dollars par budget (pas de crédits), ordinateur cloud toujours allumé et payé par le client, pas de nouvel écran quand une skill ou un plugin suffit.

---

## 1. Appel vidéo : un GPU par appel, pour tenir la charge

**Problème.** Aujourd'hui il n'y a qu'un seul GPU pour le visage. Si deux personnes appellent en même temps, la seconde reçoit « le visage est occupé ». Et le premier appel après une pause attend environ 70 secondes que la carte démarre.

**Ce qui existe déjà**
- Le visage (FlashHead lite) tourne sur Modal, une carte L40S, `max_containers 1`, arrêt après 90 s sans appel (mémoire `face-modal-deployed-2026-12-06.md`, code dans `~/kybernos-projects/kybernos-livekit-spike/avatar-proto/flashhead/fh_modal.py`).
- Côté serveur : `src/modules/calls/service.ts` refuse un 2e visage (`face_busy`) au-delà de `face_max_concurrent_sessions` = 1 ; le coût est dans `src/modules/billing/settings.ts` (visage lite 0,000553 $/s ≈ **2 $/h** prix fournisseur, visage pro ≈ 4,3 $/h, 90 s facturées après l'appel). Le jeton signé du visage : `src/modules/calls/face-service.ts`.
- Le GPU cloud (branche serveur `claude/cloud-gpu-on-vault`, dossier `~/kybernos-projects/kybernos-server-gpu-onvault/src/modules/gpu/`) : passerelle Modal (`kybernos-plugins-pro/packages/kybernos-gpu/gateway/kybernos_gateway.py`), jeton court, secondes rapportées, démarrage à froid facturé au prix coûtant (preuve live 12-11, mémoire `cloud-gpu-server-side-2026-12-11-deploy.md`).
- Anam (visage à partir d'une photo, sans notre GPU) : `packages/kybernos-call/anam-avatar.mjs` est écrit mais n'a jamais tourné avec une vraie clé ; il n'est pas proposé.

**Proposition**
- **Un GPU par appel, pas un GPU par utilisateur.** Un GPU réservé à chaque client coûterait ~2 $/h même quand il ne parle pas (≈ 1 450 $/mois s'il reste allumé). Un appel = une carte qui démarre, sert cet appel seul, puis s'éteint 90 s après.
- Côté Modal : passer `max_containers` de 1 à N (ex. 5), garder 1 appel par carte. Côté serveur : `face_max_concurrent_sessions` = N (le réglage existe déjà, plafond 50).
- **Une petite réserve chaude** pour éviter les 70 s d'attente : 1 carte allumée aux heures où les gens appellent (ex. 9 h–19 h en semaine). Hors de ces heures, démarrage à froid, avec un message « le visage arrive » et la voix qui commence tout de suite.
- **Qui paie :** l'appel du client, à la seconde, sur son budget (comme aujourd'hui). La réserve chaude est payée par Kybernos tant qu'il y a peu de clients ; plus tard, une option « visage instantané » pour les forfaits équipe.
- **Limites :** 1 appel visage à la fois par personne (déjà le cas), durée max 10 min depuis l'app (`call_max_minutes`), N appels visage en même temps pour toute la plateforme ; au-delà, l'appel se fait en voix seule avec une phrase claire.
- Ajouter une porte légère devant Modal : aujourd'hui toute requête, même avec un mauvais jeton, réveille le GPU.

**Étapes**
1. Porte légère devant le visage (vérifie le jeton avant de réveiller la carte).
2. `max_containers` N + 1 appel par carte + réglage serveur N ; test : deux appels en même temps.
3. Réserve chaude par plage horaire (réglage propriétaire), et message « le visage arrive ».
4. Repli voix seule quand tout est plein.

**Coût / effort.** ~1 jour IA (étapes 1-2), ~0,5 jour (3-4). Fonctionnement : ~2 $/h par appel visage en cours (prix fournisseur, avant la marge) ; réserve chaude 10 h × 22 jours ≈ **440 $/mois** par carte gardée chaude. Démarrages à froid des tests : quelques dollars.

**Questions ouvertes**
1. Réserve chaude : la payer nous-mêmes au début (≈ 440 $/mois), ou rien de chaud et 70 s d'attente ?
2. Combien d'appels visage en même temps au maximum pour toute la plateforme (5 ? 10 ?) ?
3. Faut-il tester Anam avec une vraie clé, comme visage sans GPU à nous ?

---

## 2. Partager skills, Agent Teams et automatisations (équipe ou Kybernos)

**Problème.** Un utilisateur veut partager ce qu'il a construit : vers son équipe (un admin valide) ou vers Kybernos (une IA l'étudie, puis ça peut aller dans le catalogue). Il faut l'inciter à partager, et tout partage doit être vérifié contre l'injection de consignes cachées.

**Ce qui existe déjà**
- **Skills d'équipe : fait.** Un membre propose, un admin approuve (`packages/kybernos-skills/team-skills.mjs`, `sources/kybernos-plugin-client/13-team-skills.js`, contrat `docs/dev/team-skills-contract.md`, serveur `src/modules/skills/`). Recherche de secrets incluse, pas de recherche d'injection.
- **Automatisations d'équipe : fait.** Même circuit (`docs/dev/team-automations-contract.md`, `packages/kybernos-plugin/automation-team.mjs`, serveur `src/modules/automations/`).
- **Agent Teams (« kybers ») : publication directe** dans le catalogue public (`src/modules/marketplace/service.ts`) : le créateur ou un admin publie, sans revue, sans prix, sans note.
- **Analyse par IA : existe mais éteinte.** `src/modules/skill-catalogue/analysis/` (juge, budget, décision) classe une skill, catégorie `prompt_injection` comprise (`analysis/schema.ts`). Mode « ombre » seulement, pour les skills publiques de GitHub ; aucun appel réel par défaut.
- Autres garde-fous : `packages/kybernos-guard/` (repère les injections dans les résultats d'outils web), `packages/kybernos-skills/learned-taint.mjs` (une skill née après une lecture web n'est pas appliquée sur la seule parole de Kaby), `scripts/vet-skills.mjs` (tri des skills proposées).
- Récompense en dollars : le parrainage paie déjà en dollars de budget (`src/modules/referral/service.ts`, `REWARD_MIN_USD`).

**Proposition**
- **Une seule porte « Partager »** sur une skill, une automatisation ou une Agent Team, avec deux choix : « Mon équipe » ou « Kybernos ». Pas de nouvel écran : un bouton dans les pages qui existent.
- **Toujours un contrôle automatique d'abord**, sur le serveur : 1) règles fixes (secrets, liens, fichiers interdits — existent) ; 2) le juge IA de `skill-catalogue/analysis`, rallumé pour ce cas, qui cherche les consignes cachées. Verdict : « propre », « douteux » (un humain doit lire, avec le passage cité) ou « refusé ».
- **Vers l'équipe :** l'admin voit le verdict avant d'approuver (circuit existant).
- **Vers Kybernos :** verdict propre → file d'attente ; vous (ou une 2e IA de qualité) décidez de l'entrée au catalogue. Les Agent Teams passent aussi par là : fin de la publication directe.
- **Inciter :** pas de crédits. Une récompense en **dollars de budget** quand un partage entre au catalogue (comme le parrainage), plus un **badge** « Créateur » et le compteur d'installations sur la fiche.

**Étapes**
1. Porte « Partager » commune + verdict affiché à l'admin (skills, automatisations).
2. Juge anti-injection côté serveur pour les partages (budget journalier, modèle fixé).
3. File « vers Kybernos » + revue ; Agent Teams passent par la même file.
4. Récompense en dollars + badge.

**Coût / effort.** ~1,5 jour IA (1-2), ~1,5 jour (3-4). Fonctionnement : ~0,01 à 0,05 $ de modèle par partage analysé ; la récompense est votre choix.

**Questions ouvertes**
1. La récompense : combien de dollars de budget par partage accepté (ex. 5 $) ? Ou badge seul ?
2. Faut-il arrêter dès maintenant la publication directe des Agent Teams au catalogue ?
3. Le choix final « entre au catalogue » : toujours vous, ou une IA seule quand le verdict est propre ?

---

## 3. Exemple d'app « API seulement », en temps réel : le tableau des commandes

**Problème.** Le CRM d'aujourd'hui se remplit à la main, par Kaby ou par un import de fichier. On veut un exemple d'app qui reçoit et envoie ses données uniquement par API, en direct, sans passer par l'IA à chaque événement.

**Ce qui existe déjà**
- Le CRM : `packages/kybernos-plugin/crm-store.mjs` et `crm-base-link.mjs` (contacts dans la base commune depuis le 12-08), page `packages/kybernos-plugin/apps/crm/index.html`.
- La base (« Tables ») : `packages/kybernos-db/` (droits par profil dans `api.mjs`, import `agent/import.mjs` + skill `data-feed`, voir `docs/dev/skill-data-feed.md`).
- Entrée par webhook : sur l'ordinateur local `/kybernos/hooks` (`packages/kybernos-plugin/index.js`), sur l'ordinateur cloud `POST /v1/hooks/{id}` (ADR serveur `docs/adr/0052-computers.md` § 14 ; code dans les branches `computers/routes-hooks.ts`, en ligne sur Fly dev, pas encore dans `dev`). Aujourd'hui un webhook **lance une automatisation**, donc un tour de modèle.
- Tables d'équipe en ligne avec une API à jeton : `packages/kybernos-webapp-creator/templates/tables/` (`/api/apps/...`).
- Temps réel : **rien** de poussé. Les tableaux de bord se rafraîchissent toutes les quelques secondes ; pas de flux (SSE) dans `kybernos-db`.

**Proposition : « Commandes en direct »**
- Une app (un modèle de Tables, pas un nouveau plugin) : table **Commandes** (n°, client, montant, articles, statut, reçue le) + une vue tableau à colonnes (Nouvelle → Préparée → Expédiée) + un compteur du jour.
- **Entrée :** la boutique (Shopify, WooCommerce, Stripe…) envoie ses commandes à l'adresse webhook de l'ordinateur cloud. Nouveau type de webhook « écrire dans une table » : le JSON est rangé dans la table par une correspondance fixe (champ → colonne), **sans modèle**, donc gratuit et instantané. Le client est relié au contact du CRM par e-mail.
- **Sortie :** quand on déplace une carte sur « Expédiée », l'app appelle l'API de la boutique (connecteur déjà branché, ou appel HTTP configuré) ; journal de chaque envoi.
- **Sécurité :** secret dans l'en-tête `x-hook-secret` (déjà la règle), plus la signature propre au vendeur (ex. Stripe) vérifiée ; même commande reçue deux fois = une seule ligne (clé n°).
- **Temps réel :** un flux SSE ajouté dans `kybernos-db` (une route de plugin, pas de patch moteur) : la page reçoit chaque nouvelle ligne en moins d'une seconde.
- Kaby reste utile à côté : « résume les commandes de la semaine », sans être dans le chemin de chaque commande.

**Étapes**
1. Webhook « écrire dans une table » (local puis cloud) avec correspondance et anti-doublon.
2. Flux temps réel dans `kybernos-db` + vue tableau.
3. Sortie vers la boutique au changement de statut.
4. Le modèle « Commandes en direct » avec une boutique de test.

**Coût / effort.** ~2,5 jours IA en tout. Fonctionnement : 0 $ de modèle par commande ; l'ordinateur cloud est déjà payé (toujours allumé).

**Questions ouvertes**
1. Quelle boutique d'abord pour l'exemple : Shopify, WooCommerce ou Stripe ?
2. L'app vit-elle sur l'ordinateur cloud seulement, ou aussi sur le Mac (webhook local) ?

---

## 4. Un agent qui m'assiste en réunion

**Problème.** Pendant une réunion, vous voulez un agent qui écoute, garde le fil, et à qui vous posez des questions (« qu'a-t-il dit sur le prix ? »), puis un compte rendu.

**Ce qui existe déjà**
- `packages/kybernos-call/` : appel vocal avec l'agent (salle LiveKit, écoute par un worker Python `agent/host_stt.py`, voix `agent/host_tts.py`), réglages par chaîne (Écouter / Penser / Parler).
- Écoute Groq Whisper à **0,04 $ l'heure d'audio** (`packages/kybernos-call/providers.mjs`) ; banc d'essai voix du 12-06 (mémoire `voice-stack-bench-2026-12-06.md`) : réponse en ~1 s.
- Un essai « rejoindre une salle » : `~/kybernos-projects/kybernos-livekit-spike/join_probe.py`.
- Décision du 11-30 : Kaby enregistre les appels et écrit les comptes rendus (annonce et durée de conservation à fixer) — mémoire `business-voice-assistant-brainstorm-2026-11-30.md`.
- **Rien** pour capter le son d'une réunion (son du Mac ou bot Meet/Zoom/Teams) : aucune trace dans le code.

**Deux façons de l'entendre**
- **A. Sur votre Mac (recommandé d'abord).** Kybernos écoute votre micro + le son de l'ordinateur (autorisation macOS « enregistrement audio »). Marche avec Meet, Zoom, Teams, au téléphone, en présentiel. Personne ne voit de bot. Le Mac doit être allumé.
- **B. Un bot qui rejoint la réunion.** Il apparaît comme un participant (« Kaby – notes »). Soit un service externe spécialisé (simple, payant à l'heure, les données passent chez lui), soit le navigateur de l'ordinateur cloud qui rejoint en invité (moins cher, fragile : Meet/Zoom changent souvent, il faut ≥ 2 Go de mémoire).

**Proposition**
- Un mode **« Réunion »** dans le panneau d'appel existant (pas de nouvel écran) : transcription en direct dans une conversation, vous tapez ou dites votre question, l'agent répond **seulement à vous** (texte, ou voix dans votre casque), jamais dans la réunion.
- À la fin : compte rendu + décisions + tâches, rangés dans Documents ; option « ajouter au CRM ».
- **Consentement :** au démarrage, une phrase à lire ou un message à coller dans le chat de la réunion (« Je prends des notes avec un assistant »). Le son n'est pas gardé par défaut, seulement le texte ; durée de conservation réglable.

**Étapes**
1. Capture du son du Mac (petit assistant macOS, comme celui du widget) → écoute Groq → transcription en direct.
2. Mode « Réunion » : questions privées à l'agent, qui lit la transcription.
3. Compte rendu automatique + rangement.
4. Plus tard, si besoin : bot qui rejoint (B).

**Coût / effort.** A : ~2 jours IA ; B : ~2 à 3 jours de plus. Fonctionnement A : ~0,04 $/h d'écoute + les questions au modèle (quelques centimes par réunion). B par service externe : un prix à l'heure à vérifier avant de choisir.

**Questions ouvertes**
1. On commence par l'écoute sur le Mac (A), le bot (B) seulement après ?
2. Garder le son de la réunion, ou seulement le texte ?
3. L'agent peut-il parler dans la réunion, ou il ne répond toujours qu'à vous ?
