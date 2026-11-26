#!/usr/bin/env python3
# Generates the interactive DSH update acceptance recipe.
# No external dependency. Run: python3 generate-recette.py
import json, os, base64, io
from pathlib import Path
ROOT = Path('/Users/miled/kybernos-projects/kybernos-plugins')
OUT = ROOT / 'recette-dsh-2026-11-25'
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'captures').mkdir(exist_ok=True)

def C(id, suite, prio, title, steps, expected, shots=None, cmd=''):
    return dict(id=id, suite=suite, prio=prio, title=title, steps=steps, expected=expected, shots=shots or [], cmd=cmd)

CASES = [
# PRE
C('PRE-01','Pré-vol','P0','Le gate complet est vert',
  'Lancer `node scripts/run-all-tests.mjs` en nohup, lire le fichier de sortie, vérifier le compte final.',
  '0 rouge, 0 fichier sauté non justifié ; le nombre de verts est noté dans campagne.md.','', 'node scripts/run-all-tests.mjs'),
C('PRE-02','Pré-vol','P0','Les gardes du dépôt passent',
  'Lancer `node scripts/garde-depot.mjs`, `node scripts/test-lifecycle-engine.mjs` et `node scripts/test-paquet.mjs`.',
  'Aucune erreur ; aucun média ou chemin personnel ajouté ; le paquet et le cycle de vie sont valides.','', 'node scripts/garde-depot.mjs && node scripts/test-lifecycle-engine.mjs && node scripts/test-paquet.mjs'),
C('PRE-03','Pré-vol','P0','La compatibilité DSH est déclarée et testée',
  'Lire `dsh-compat.json`, comparer la version DSH installée à la plage déclarée, vérifier qu’aucun bump n’a été fait sans test.',
  'La version installée est dans la plage ; un bump éventuel est justifié et accompagné des tests de cycle de vie.','', ''),
C('PRE-04','Pré-vol','P0','L’état Git est sûr',
  'Lire `git status --short`, `git log -1`, la branche et le worktree. Vérifier les fichiers non commités d’autres sessions.',
  'Aucun fichier étranger modifié ; `economie-contexte.mjs` et `test-economie-contexte.mjs` intacts ; aucun push prévu.','', 'git status --short --branch && git log -1 --oneline'),
C('PRE-05','Pré-vol','P0','La sandbox est jetable et :3080 reste en lecture seule',
  'Démarrer `scripts/sandbox/start.sh`, vérifier `KB_HOST` et le port, confirmer que :3080 n’est utilisé qu’en lecture.',
  'Sandbox sur un port ≠ 3080 ; aucune écriture sur :3080 ; les captures de :3080 sont autorisées en lecture seule.','', 'source scripts/sandbox/env.sh; echo $KB_HOST'),
C('PRE-06','Pré-vol','P0','La campagne est cadrée et datée',
  'Remplir campagne.md : version DSH, commit kybernos-plugin, navigateur, OS, environnement, périmètre, ordre des suites.',
  'campagne.md contient Périmètre, Environnement, Version DSH, Commit, Règles et Critères d’arrêt.','', ''),

# BOOT
C('BOOT-01','Démarrage','P0','DSH démarre sans erreur fatale',
  'Démarrer la sandbox, lire sandbox.log, ouvrir la page, vérifier le code HTTP et le rendu.',
  'La page répond, le shell est rendu, aucune erreur fatale dans le log.','', 'bash scripts/sandbox/start.sh'),
C('BOOT-02','Démarrage','P0','Tous les bundles attendus sont montés',
  'Ouvrir Settings › Plugins, lire la liste des bundles, comparer aux bundles attendus du profil.',
  'Aucun bundle « failed to mount » ; les plugins Kybernos attendus sont présents ; la console ne montre pas d’erreur d’injection.','desktop-1400-settings-plugins',''),
C('BOOT-03','Démarrage','P1','Le premier rendu est rapide et sans écran blanc',
  'Recharger à froid, chronométrer le premier contenu utile, regarder la console et les requêtes bloquantes.',
  'Premier contenu < 3 s en local ; squelette ou état de chargement, jamais un écran blanc qui dure.','loading-state',''),
C('BOOT-04','Démarrage','P0','Les sessions, workspaces et réglages d’avant sont intacts',
  'Avant la mise à jour, noter une session, un workspace, un réglage. Après, rouvrir et comparer.',
  'Mêmes sessions, mêmes workspaces, mêmes réglages ; aucune perte silencieuse.','desktop-1400-home',''),
C('BOOT-05','Démarrage','P1','Un redémarrage ne perd rien',
  'Redémarrer DSH, recharger la page, rouvrir la session et les Réglages.',
  'La session, le workspace et les réglages sont toujours là ; aucun message d’erreur.','desktop-1400-home',''),
C('BOOT-06','Démarrage','P1','Un plugin qui échoue ne bloque pas le démarrage',
  'Dans la sandbox, désactiver puis réactiver un plugin non critique ; recharger.',
  'DSH démarre quand même ; l’erreur est lisible ; le reste de l’interface reste utilisable.','desktop-1400-settings-plugins',''),

# NAV
C('NAV-01','Navigation','P0','Le menu est complet et sans point bleu',
  'Ouvrir le menu, comparer les entrées attendues, chercher les points d’attention `.kb-ping` et le spinner d’activité.',
  'Entrées attendues présentes ; aucun point bleu ; le spinner Pinned reste visible.','desktop-1400-menu',''),
C('NAV-02','Navigation','P0','Le rail replié à 800 px est propre',
  'Réduire la fenêtre à 800 px, replier le rail, mesurer le `+`, les pastilles et le badge Code review.',
  '`+` centré, aucun texte « New », pastilles entières sans halo, badge contenu dans sa ligne.','desktop-800-rail',''),
C('NAV-03','Navigation','P0','Le tiroir mobile est court et sans doublon',
  'Ouvrir le tiroir à 390 px, lister les entrées, vérifier New chat / New Session et les doublons.',
  '5 entrées utiles maximum, aucun doublon, fermeture au clic extérieur et à Échap.','mobile-390-drawer',''),
C('NAV-04','Navigation','P0','Chaque entrée ouvre la bonne page',
  'Cliquer chaque entrée du tiroir et du menu desktop, comparer le titre de page au libellé.',
  'Le titre correspond à la route ; Apps et Connectors ne désignent pas deux choses différentes.','mobile-390-apps,desktop-1400-creations,desktop-1400-skills',''),
C('NAV-05','Navigation','P1','Le retour ne boucle pas',
  'Depuis une page ouverte par le tiroir, utiliser le retour, Échap et le geste retour.',
  'Retour à l’écran précédent, pas de boucle, brouillon conservé.','mobile-390-home',''),
C('NAV-06','Navigation','P0','Aucun bouton `where` mort',
  'Chercher les boutons `where` / « connecter un ordinateur » et vérifier qu’ils ont une destination réelle.',
  'Aucun bouton mort ; aucune promesse de routage automatique vers un autre ordinateur.','desktop-1400-chat',''),
C('NAV-07','Navigation','P1','La recherche s’ouvre, trouve et se ferme',
  'Ouvrir la recherche, taper un mot, ouvrir un résultat, fermer avec Échap.',
  'Résultats pertinents, focus stable, fermeture propre.','desktop-1400-menu',''),
C('NAV-08','Navigation','P1','Settings s’ouvre et se ferme sans déplacer le cadre',
  'Ouvrir Settings, parcourir les pages, fermer. Comparer la position du cadre et du titre.',
  'Cadre stable, pas de saut, retour à l’écran précédent.','desktop-1400-settings-general',''),
C('NAV-09','Navigation','P1','Pinned affiche le spinner et supporte le renommage',
  'Ouvrir une session en cours, vérifier le spinner, renommer une épingle, recharger.',
  'Spinner visible, renommage persistant, pas de point bleu parasite.','desktop-1400-home',''),

# COMP
C('COMP-01','Compositeur','P0','Le compositeur est visible à toutes les largeurs',
  'Ouvrir l’accueil à 1400, 390, 320 et 844×390 ; mesurer la carte du compositeur.',
  'La carte est entièrement dans le viewport visible à chaque largeur.','desktop-1400-home,mobile-390-composer,mobile-320-composer,landscape-844x390-home',''),
C('COMP-02','Compositeur','P0','Le bouton Envoyer est entièrement visible et cliquable',
  'Mesurer `getBoundingClientRect` puis `elementFromPoint` au centre du bouton Envoyer à chaque largeur.',
  'Bouton dans le viewport et non recouvert ; un clic réel atteint le bouton.','mobile-320-composer,landscape-844x390-home','node scripts/check-composer-viewport-live.mjs'),
C('COMP-03','Compositeur','P0','Le clavier virtuel ne cache pas le compositeur',
  'Simuler une réduction `visualViewport` de 220 px, ou tester sur un vrai téléphone clavier ouvert.',
  'Le compositeur et Envoyer restent visibles au-dessus du clavier ; le haut se comprime.','mobile-390-composer',''),
C('COMP-04','Compositeur','P1','Le sélecteur de modèle est lisible et sélectionne',
  'Ouvrir le sélecteur, lire le nom complet, choisir un modèle, vérifier le changement.',
  'Nom lisible, pas de troncature silencieuse, sélection persistante.','mobile-390-model-picker',''),
C('COMP-05','Compositeur','P1','Le bouton + ouvre une feuille claire',
  'Cliquer sur +, lister les groupes, vérifier le titre et les actions.',
  'Titre aligné avec le déclencheur ; Fichiers et Dossier d’abord ; Avancé replié.','mobile-390-attach-sheet',''),
C('COMP-06','Compositeur','P0','Mode et accès sont expliqués et sûrs par défaut',
  'Ouvrir la feuille +, lire Mode et Accès, vérifier le défaut et la confirmation.',
  'Aucun jargon au premier niveau ; défaut non destructif ; confirmation avant action risquée.','mobile-390-attach-sheet',''),
C('COMP-07','Compositeur','P0','Un message part et l’erreur est lisible',
  'Dans la sandbox, écrire un message et l’envoyer ; sans modèle, lire l’erreur.',
  'Le message part ou l’erreur explique quoi faire ; le brouillon n’est pas perdu.','mobile-390-chat',''),
C('COMP-08','Compositeur','P1','Le bouton Stop arrête un tour',
  'Lancer un tour long dans la sandbox, cliquer Stop, vérifier l’état.',
  'Le tour s’arrête, l’interface revient à un état utilisable, aucun message fantôme.','desktop-1400-chat',''),
C('COMP-09','Compositeur','P0','Approbations et questions restent visibles en Simple',
  'Provoquer une approbation et une question dans la sandbox, vérifier leur affichage en mode Simple.',
  'Les cartes d’approbation, `ask_user_question` et connexion restent visibles et répondables.','desktop-1400-approval',''),
C('COMP-10','Compositeur','P1','Les actions de message sont accessibles au tap',
  'Sur mobile, taper un message, ouvrir les actions, copier.',
  'Actions visibles au tap, copie fonctionnelle, pas de menu qui reste ouvert.','mobile-390-message-actions',''),
C('COMP-11','Compositeur','P1','Le brouillon survit à la navigation',
  'Écrire un texte, changer de page, revenir, recharger.',
  'Le brouillon est conservé ; aucun texte perdu silencieusement.','mobile-390-composer',''),
C('COMP-12','Compositeur','P1','La saisie ne déclenche pas le zoom iOS',
  'Mesurer la taille de police du champ de saisie à 320 et 390 px.',
  'Taille ≥ 16 px ; pas de zoom automatique au focus.','mobile-320-composer',''),

# PAGE
C('PAGE-01','Pages','P1','Creations charge, compte et filtre',
  'Ouvrir Creations, vérifier les compteurs, les filtres et la grille.',
  'Compteurs cohérents, filtres fonctionnels, pas de page vide sans explication.','desktop-1400-creations',''),
C('PAGE-02','Pages','P0','Creations ne montre pas les fichiers bruts au premier niveau',
  'Ouvrir Creations, lire les cartes visibles.',
  'Aucun `vercel.json`, `ledger.json` ou aperçu JSON technique au premier niveau.','desktop-1400-creations',''),
C('PAGE-03','Pages','P1','Skills est lisible et filtrable',
  'Ouvrir Skills, parcourir les onglets, la recherche, les filtres et le tutoriel.',
  'Tutoriel repliable, filtres derrière un bouton, cartes lisibles, pas de doublon de badge.','desktop-1400-skills',''),
C('PAGE-04','Pages','P0','Apps/Connectors est cohérent',
  'Ouvrir Apps/Connectors, vérifier le titre, les onglets, la recherche et l’état non connecté.',
  'Un seul nom, `Not signed in` avec une action claire, pas de carte orpheline.','desktop-1400-apps',''),
C('PAGE-05','Pages','P1','MCP est derrière Avancé',
  'Chercher `MCP`, `Add an MCP server` et `Load the full catalog` dans le parcours par défaut.',
  'Aucun jargon MCP au premier niveau ; accessible via Avancé.','desktop-1400-apps',''),
C('PAGE-06','Pages','P1','Automations liste, crée et journalise',
  'Ouvrir Automations, ouvrir la feuille de création, lire le journal.',
  'Liste, création et journal fonctionnent ; aucun bouton mort.','desktop-1400-automations',''),
C('PAGE-07','Pages','P1','AI Agent Teams liste et ouvre une équipe',
  'Ouvrir AI Agent Teams, ouvrir une fiche, revenir.',
  'Liste, fiche et retour fonctionnent ; rôles et modèles lisibles.','desktop-1400-teams',''),
C('PAGE-08','Pages','P2','Documents liste ou explique le vide',
  'Ouvrir Documents, vérifier l’état vide ou la liste.',
  'État vide qui enseigne, ou liste utilisable ; pas de zone morte.','desktop-1400-documents',''),
C('PAGE-09','Pages','P2','Dashboards liste ou explique le vide',
  'Ouvrir Dashboards, vérifier l’état vide ou la liste.',
  'État vide qui enseigne, ou liste utilisable ; pas de zone morte.','desktop-1400-dashboards',''),
C('PAGE-10','Pages','P1','Theme reste lisible et réversible',
  'Ouvrir Settings › Theme, parcourir les presets, l’aperçu, Reset.',
  'Aperçu lisible, pas de crayons permanents sur tactile, Reset fonctionne.','desktop-1400-settings-theme',''),
C('PAGE-11','Pages','P1','Plugins est utilisable sans jargon au premier niveau',
  'Ouvrir Settings › Plugins, parcourir les cartes et les interrupteurs.',
  'Les plugins expérimentaux et le jargon sont derrière Avancé ; les interrupteurs fonctionnent.','desktop-1400-settings-plugins',''),
C('PAGE-12','Pages','P2','Chaque page a une aide ?',
  'Ouvrir le `?` de chaque page et lire l’aide.',
  'Aide présente, en français et en anglais, sans jargon, avec une action de sortie.','desktop-1400-settings-help',''),
C('PAGE-13','Pages','P1','Toutes les pages Réglages s’ouvrent',
  'Parcourir chaque cellule du menu Réglages, mesurer le cadre et le titre.',
  'Chaque page s’ouvre ; le cadre ne saute pas ; aucun titre vide.','desktop-1400-settings-general',''),
C('PAGE-14','Pages','P1','Les états vides enseignent',
  'Ouvrir les pages sans données : Creations, Skills, Pinned, Documents.',
  'Une phrase, une illustration et une action ; distinguer vide, filtre vide et erreur.','mobile-390-empty',''),

# RESP
C('RESP-01','Responsive','P0','Aucun débordement horizontal',
  'Mesurer `document.documentElement.scrollWidth` à 320, 360, 390, 430, 768, 800, 844×390, 1024 et 1400.',
  '`scrollWidth === innerWidth` à chaque largeur.','mobile-320-home,mobile-390-home,landscape-844x390-home,desktop-1400-home',''),
C('RESP-02','Responsive','P0','Le compositeur reste visible partout',
  'Mesurer la carte du compositeur et le bouton Envoyer à chaque largeur.',
  'Les deux sont entièrement dans le viewport visible.','mobile-320-composer,mobile-390-composer,landscape-844x390-home','node scripts/check-composer-viewport-live.mjs'),
C('RESP-03','Responsive','P0','Les cibles tactiles font au moins 44 px',
  'Mesurer les boutons, liens, onglets, interrupteurs et icônes visibles à 390 px.',
  'Toute cible principale ≥ 44×44 ; les petites icônes ont une zone de clic 44 px.','mobile-390-home,mobile-390-settings',''),
C('RESP-04','Responsive','P1','Le texte reste lisible',
  'Mesurer les tailles de police du contenu et des champs à 320 et 390.',
  'Contenu ≥ 12 px, badges ≥ 11 px, champs ≥ 16 px ; respect de la taille choisie.','mobile-320-home,mobile-390-home',''),
C('RESP-05','Responsive','P0','Le paysage 844×390 est utilisable',
  'Ouvrir l’accueil et un chat en 844×390, clavier simulé.',
  'Compositeur et Envoyer accessibles, pas de contenu coupé, pas de scroll horizontal.','landscape-844x390-home,landscape-844x390-chat',''),
C('RESP-06','Responsive','P1','Le rail 768/800 est propre',
  'Ouvrir à 768 et 800 px, replier le rail, vérifier les libellés et les pastilles.',
  'Rail lisible, `+` centré, aucune pastille coupée.','desktop-800-rail,tablet-768-home',''),
C('RESP-07','Responsive','P1','Les zones sûres haut/bas sont respectées',
  'Émuler un téléphone avec encoche et barre home, vérifier le header et le compositeur.',
  'Rien sous l’encoche, rien sous la barre home ; marges de sécurité présentes.','mobile-390-home',''),
C('RESP-08','Responsive','P1','La taille de texte 125 % et 150 % tient',
  'Régler la taille de texte au maximum, refaire 320 et 390.',
  'Aucun chevauchement, aucune coupure du compositeur, aucun texte tronqué sans titre.','mobile-390-home,mobile-320-home',''),
C('RESP-09','Responsive','P0','Aucun contrôle recouvert',
  'Lancer `check-dead-clicks-live.mjs` et compter les contrôles recouverts.',
  '0 contrôle recouvert sur les pages Simple ; Connectors : 40 → 0.','mobile-390-apps','node scripts/check-dead-clicks-live.mjs'),

# I18N
C('I18N-01','Langue & thème','P1','L’anglais est complet',
  'Passer en anglais, parcourir les écrans clés, chercher du français résiduel.',
  'Aucun mot français dans l’UI anglaise ; dates, nombres et unités cohérents.','en-390-home',''),
C('I18N-02','Langue & thème','P1','Le français est complet',
  'Passer en français, parcourir les écrans clés, chercher de l’anglais résiduel.',
  'Aucun mot anglais dans l’UI française ; accents et apostrophes corrects.','fr-390-home',''),
C('I18N-03','Langue & thème','P1','Aucune chaîne en dur dans le nouveau code',
  'Chercher les textes visibles dans les fichiers modifiés ; vérifier les clés FR/EN.',
  'Chaque nouveau libellé passe par le catalogue i18n, dans les deux langues.','',''),
C('I18N-04','Langue & thème','P1','Le thème clair est lisible',
  'Passer en clair, ouvrir l’accueil, le compositeur et les Réglages.',
  'Contrastes suffisants, pas de texte blanc sur fond blanc, pas de bordure invisible.','light-1400-home,light-390-home',''),
C('I18N-05','Langue & thème','P1','Le thème sombre est lisible',
  'Passer en sombre, ouvrir les mêmes écrans.',
  'Contrastes suffisants, pas de zone noire sur noire.','desktop-1400-home,mobile-390-home',''),
C('I18N-06','Langue & thème','P2','Les contrastes clés passent',
  'Mesurer le contraste du texte principal, des boutons primaires et des badges.',
  'Texte principal ≥ 4.5:1, grand texte ≥ 3:1 ; aucun badge illisible.','desktop-1400-home',''),
C('I18N-07','Langue & thème','P1','Le clavier atteint tout et le focus est visible',
  'Faire Tab sur l’accueil, le menu, le compositeur et une boîte de dialogue.',
  'Ordre logique, focus visible, aucun piège au clavier.','desktop-1400-home',''),
C('I18N-08','Langue & thème','P1','Échap ferme ce qui est ouvert',
  'Ouvrir le menu, une feuille, un dialogue, puis Échap.',
  'Chaque couche se ferme, le focus revient au déclencheur.','mobile-390-attach-sheet',''),
C('I18N-09','Langue & thème','P1','Les boutons icône ont un nom',
  'Lister les boutons sans texte visible et vérifier `aria-label` / `title`.',
  'Chaque bouton icône a un nom lisible et une infobulle.','mobile-390-home',''),
C('I18N-10','Langue & thème','P2','L’arabe RTL ne casse pas la mise en page',
  'Passer en arabe si disponible, ouvrir l’accueil, le menu et le compositeur.',
  'Direction correcte, pas de débordement, icônes et texte cohérents.','',''),

# INT
C('INT-01','Interactions','P0','Aucun clic mort sur les pages principales',
  'Lancer `check-dead-clicks-live.mjs` sur Automations, Connectors/Apps, Skills, AI Agent Teams, Creations.',
  '0 clic mort ; chaque pression produit un changement visible ou une action explicite.','','node scripts/check-dead-clicks-live.mjs'),
C('INT-02','Interactions','P1','Aucun clic mort dans les Réglages',
  'Lancer le même test sur General, Theme, Plugins et les pages touchées.',
  '0 clic mort ; les contrôles du moteur non pressables sont listés, pas comptés comme bugs.','','node scripts/check-dead-clicks-live.mjs --settings'),
C('INT-03','Interactions','P1','Aucune route cassée',
  'Cliquer chaque entrée de menu, chaque onglet et chaque lien interne.',
  'Aucune 404/500 inattendue ; les routes absentes sont expliquées.','',''),
C('INT-04','Interactions','P1','Les dialogues s’ouvrent et se ferment',
  'Ouvrir/fermer chaque dialogue, feuille et menu ; cliquer à l’extérieur.',
  'Pas de couche coincée, pas de scroll bloqué, retour au déclencheur.','mobile-390-attach-sheet',''),
C('INT-05','Interactions','P0','Les actions destructrices demandent confirmation',
  'Tester suppression, déconnexion, désinstallation et accès étendu.',
  'Confirmation claire, action annulable, aucun effet immédiat au premier clic.','confirm-destructive',''),
C('INT-06','Interactions','P0','Aucune écriture sur l’instance réelle',
  'Vérifier que tous les tests qui écrivent tournent sur la sandbox ; :3080 en lecture seule.',
  'Aucune requête d’écriture sur :3080 ; les captures réelles sont en lecture seule.','',''),
C('INT-07','Interactions','P1','La console et le réseau sont propres',
  'Ouvrir la console et l’onglet réseau pendant le parcours.',
  'Aucune erreur inattendue ; les 4xx/5xx attendus sont expliqués ; aucun domaine inconnu.','',''),
C('INT-08','Interactions','P0','Aucun secret dans les URL, logs ou captures',
  'Chercher les tokens, cookies, clés et chemins personnels dans les preuves.',
  'Aucun secret visible ; les valeurs sensibles sont masquées.','',''),
C('INT-09','Interactions','P2','Un double clic ne double pas une écriture',
  'Double-cliquer sur un bouton qui écrit dans la sandbox.',
  'Une seule écriture ; le bouton se désactive ou l’action est idempotente.','',''),

# VIS
C('VIS-01','Vision','P1','L’accueil desktop est propre',
  'Capturer 1400×900, lire la capture avec la grille des critères.',
  'Pas de chevauchement, pas de texte coupé, hiérarchie claire, un seul chemin principal.','desktop-1400-home',''),
C('VIS-02','Vision','P1','Les pages desktop sont cohérentes',
  'Capturer Creations, Skills, Apps, Automations, AI Agent Teams.',
  'Même cadre, mêmes marges, mêmes tailles de titres, aucun orphelin.','desktop-1400-creations,desktop-1400-skills,desktop-1400-apps,desktop-1400-automations,desktop-1400-teams',''),
C('VIS-03','Vision','P0','L’accueil mobile est compréhensible',
  'Capturer 390×844, lire la capture.',
  'Le premier écran dit quoi faire ; pas de grand vide ; un seul chemin d’activation.','mobile-390-home',''),
C('VIS-04','Vision','P0','Le compositeur 320 est entier',
  'Capturer 320×568, lire la capture.',
  'Carte et bouton Envoyer entièrement visibles, rien de coupé.','mobile-320-home,mobile-320-composer',''),
C('VIS-05','Vision','P0','Le paysage est utilisable',
  'Capturer 844×390, lire la capture.',
  'Compositeur visible, pas de contenu coupé, navigation claire.','landscape-844x390-home,landscape-844x390-chat',''),
C('VIS-06','Vision','P1','Theme et Plugins ne sont pas surchargés',
  'Capturer Settings › Theme et Settings › Plugins.',
  'Pas de crayons permanents, jargon derrière Avancé, hiérarchie lisible.','desktop-1400-settings-theme,desktop-1400-settings-plugins',''),
C('VIS-07','Vision','P1','Les états vide, erreur et chargement sont propres',
  'Capturer un état vide, une erreur et un chargement.',
  'Chaque état est distinct, lisible et propose une action.','mobile-390-empty,error-state,loading-state',''),
C('VIS-08','Vision','P1','Clair et sombre sont cohérents',
  'Capturer les mêmes écrans en clair et en sombre.',
  'Même hiérarchie, contrastes corrects, aucun élément invisible.','light-1400-home,light-390-home,desktop-1400-home,mobile-390-home',''),
C('VIS-09','Vision','P2','FR et EN sont cohérents',
  'Capturer le même écran en FR et en EN.',
  'Même structure, pas de débordement dû à la longueur, pas de mélange.','fr-390-home,en-390-home',''),
C('VIS-10','Vision','P1','Aucune régression visuelle non expliquée',
  'Comparer les captures avant/après avec la référence datée.',
  'Chaque écart est expliqué ; aucun texte coupé, chevauchement ou contraste cassé.','',''),

# SAFE
C('SAFE-01','Sûreté','P0','L’instance réelle reste en lecture seule',
  'Vérifier chaque script et chaque geste : aucune écriture, aucun clic qui change un réglage sur :3080.',
  'Aucune écriture sur :3080 ; les captures réelles sont autorisées en lecture seule.','',''),
C('SAFE-02','Sûreté','P0','Aucun secret dans les preuves',
  'Inspecter les captures, journaux et rapports.',
  'Tokens, cookies, clés et chemins personnels absents ou masqués.','',''),
C('SAFE-03','Sûreté','P1','La sandbox est arrêtée et nettoyée',
  'Arrêter la sandbox, supprimer les profils temporaires, vérifier les processus.',
  'Aucun processus orphelin, aucun profil de test laissé, disque propre.','','bash scripts/sandbox/stop.sh'),
C('SAFE-04','Sûreté','P0','Aucun push, aucun merge vers origin',
  'Vérifier `git status`, `git log`, les remotes et les hooks.',
  'Aucun push ; les commits restent locaux ; le merge dans dev attend le gate.','','git status --short --branch'),
C('SAFE-05','Sûreté','P0','Les fichiers des autres sessions sont intacts',
  'Comparer `git status` avant/après ; vérifier `economie-contexte.mjs` et son test.',
  'Aucun fichier étranger modifié ; `git add` fichier par fichier.','',''),
C('SAFE-06','Sûreté','P0','Approbations et permissions sont préservées',
  'Provoquer une approbation, une question et une connexion en mode Simple.',
  'Les cartes restent visibles et répondables ; aucun contournement.','desktop-1400-approval',''),
C('SAFE-07','Sûreté','P2','Le manifest PWA répond ou l’écart est expliqué',
  'Tester `/kybernos-mobile/pwa/manifest.webmanifest` avec et sans session.',
  '200 avec session ; un 401 transitoire est expliqué, pas ignoré.','',''),
C('SAFE-08','Sûreté','P1','Les données survivent à un redémarrage',
  'Créer une donnée de test dans la sandbox, redémarrer, la retrouver.',
  'La donnée est persistée ; aucun doublon ; aucun effacement silencieux.','',''),
C('SAFE-09','Sûreté','P1','Le retour arrière est possible',
  'Vérifier la sauvegarde du profil, le commit de départ et la procédure de rollback.',
  'Un retour à l’état d’avant est documenté et testé.','',''),

# REG
C('REG-01','Boucle','P0','Chaque P0/P1 a un test qui échoue avant le correctif',
  'Pour chaque constat, écrire ou identifier le test qui échoue sur la version actuelle.',
  'Le test échoue avant, passe après ; la preuve est jointe.','',''),
C('REG-02','Boucle','P0','Le correctif touche le plus petit périmètre',
  'Relire le diff de chaque commit.',
  'Un correctif = un commit ; pas de refonte opportuniste ; fichiers liés seulement.','','git show --stat HEAD'),
C('REG-03','Boucle','P0','Le test ciblé passe après le correctif',
  'Relancer le test du constat.',
  'Vert, sans masquer l’échec initial.','',''),
C('REG-04','Boucle','P0','Les tests voisins passent',
  'Relancer les tests des composants qui partagent le correctif.',
  'Aucune régression dans le menu, le rail, le compositeur, le mode Simple.','',''),
C('REG-05','Boucle','P0','Le gate complet est vert avant merge',
  'Lancer `node scripts/run-all-tests.mjs` en nohup, lire le résultat.',
  '0 rouge ; le merge dans dev attend ce résultat.','','node scripts/run-all-tests.mjs'),
C('REG-06','Boucle','P0','Un validateur indépendant tranche',
  'Le validateur rejoue le constat et les voisins dans une sandbox fraîche.',
  'Verdict corrigé / non corrigé / régression, avec preuve.','',''),
C('REG-07','Boucle','P0','Les invariants du handoff tiennent',
  'Vérifier menu sans point bleu, rail, Simple, `where`, taille de texte, `kyby-identity`.',
  'Tous les invariants sont respectés après la boucle.','desktop-1400-menu,desktop-800-rail',''),
C('REG-08','Boucle','P1','Le rapport final est complet',
  'Remplir recette-finale.html : verdicts, constats, captures, décisions, restes.',
  'Rapport lisible, export JSON, toutes les captures listées, décisions validées.','',''),
]

SHOTS = [
 dict(id='desktop-1400-home', label='Accueil desktop', viewport='1400×900', page='Accueil', why='Hiérarchie, CTA, compositeur'),
 dict(id='desktop-1400-menu', label='Menu desktop', viewport='1400×900', page='Menu', why='Entrées, points bleus, Pinned'),
 dict(id='desktop-1400-creations', label='Creations', viewport='1400×900', page='Creations', why='Densité, fichiers bruts, filtres'),
 dict(id='desktop-1400-skills', label='Skills', viewport='1400×900', page='Skills', why='Onglets, filtres, cartes'),
 dict(id='desktop-1400-apps', label='Apps / Connectors', viewport='1400×900', page='Apps', why='Nom, MCP, état non connecté'),
 dict(id='desktop-1400-automations', label='Automations', viewport='1400×900', page='Automations', why='Liste, création, journal'),
 dict(id='desktop-1400-teams', label='AI Agent Teams', viewport='1400×900', page='AI Agent Teams', why='Liste, fiche, rôles'),
 dict(id='desktop-1400-documents', label='Documents', viewport='1400×900', page='Documents', why='Liste ou état vide'),
 dict(id='desktop-1400-dashboards', label='Dashboards', viewport='1400×900', page='Dashboards', why='Liste ou état vide'),
 dict(id='desktop-1400-chat', label='Chat', viewport='1400×900', page='Chat', why='Compositeur, Stop, where'),
 dict(id='desktop-1400-message-actions', label='Actions de message', viewport='1400×900', page='Chat', why='Copier, répondre, menu'),
 dict(id='desktop-1400-approval', label='Approbation / question', viewport='1400×900', page='Chat', why='Cartes visibles en Simple'),
 dict(id='desktop-1400-settings-general', label='Settings › General', viewport='1400×900', page='Settings', why='Cadre, titre, navigation'),
 dict(id='desktop-1400-settings-theme', label='Settings › Theme', viewport='1400×900', page='Settings', why='Presets, aperçu, crayons'),
 dict(id='desktop-1400-settings-plugins', label='Settings › Plugins', viewport='1400×900', page='Settings', why='Cartes, interrupteurs, jargon'),
 dict(id='desktop-1400-settings-help', label='Settings › Aide', viewport='1400×900', page='Settings', why='Aide ? et contenu'),
 dict(id='desktop-800-rail', label='Rail replié 800', viewport='800×900', page='Rail', why='+, pastilles, badge'),
 dict(id='tablet-768-home', label='Tablette 768', viewport='768×1024', page='Accueil', why='Rail/tablette, pas de mobile'),
 dict(id='mobile-390-home', label='Accueil mobile', viewport='390×844', page='Accueil', why='Premier écran, CTA, vide'),
 dict(id='mobile-390-drawer', label='Tiroir mobile', viewport='390×844', page='Tiroir', why='Entrées, doublons'),
 dict(id='mobile-390-apps', label='Apps mobile', viewport='390×844', page='Apps', why='Apps → Connectors, MCP'),
 dict(id='mobile-390-composer', label='Compositeur mobile', viewport='390×844', page='Chat', why='Visibilité, clavier'),
 dict(id='mobile-390-attach-sheet', label='Feuille +', viewport='390×844', page='Chat', why='Fichiers, dossier, avancé'),
 dict(id='mobile-390-create-sheet', label='Feuille Create', viewport='390×844', page='Accueil', why='16 types, scroll'),
 dict(id='mobile-390-model-picker', label='Sélecteur de modèle', viewport='390×844', page='Chat', why='Nom lisible, choix'),
 dict(id='mobile-390-chat', label='Chat mobile', viewport='390×844', page='Chat', why='Message, erreur, Stop'),
 dict(id='mobile-390-message-actions', label='Actions mobile', viewport='390×844', page='Chat', why='Actions au tap'),
 dict(id='mobile-390-settings', label='Settings mobile', viewport='390×844', page='Settings', why='Cibles, cadre'),
 dict(id='mobile-390-empty', label='État vide mobile', viewport='390×844', page='Divers', why='Vide qui enseigne'),
 dict(id='mobile-320-home', label='Accueil 320', viewport='320×568', page='Accueil', why='Petit téléphone'),
 dict(id='mobile-320-composer', label='Compositeur 320', viewport='320×568', page='Chat', why='Bouton Envoyer coupé'),
 dict(id='mobile-320-settings', label='Settings 320', viewport='320×568', page='Settings', why='Cibles, texte'),
 dict(id='landscape-844x390-home', label='Paysage accueil', viewport='844×390', page='Accueil', why='Compositeur hors écran'),
 dict(id='landscape-844x390-chat', label='Paysage chat', viewport='844×390', page='Chat', why='Compositeur, navigation'),
 dict(id='light-1400-home', label='Clair desktop', viewport='1400×900', page='Accueil', why='Contrastes'),
 dict(id='light-390-home', label='Clair mobile', viewport='390×844', page='Accueil', why='Contrastes'),
 dict(id='fr-390-home', label='Français mobile', viewport='390×844', page='Accueil', why='Longueur, i18n'),
 dict(id='en-390-home', label='Anglais mobile', viewport='390×844', page='Accueil', why='Longueur, i18n'),
 dict(id='loading-state', label='Chargement', viewport='1400×900', page='Accueil', why='Squelette, pas de saut'),
 dict(id='error-state', label='Erreur', viewport='1400×900', page='Chat', why='Erreur lisible, action'),
 dict(id='confirm-destructive', label='Confirmation destructive', viewport='1400×900', page='Settings', why='Confirmation claire'),
]

DECISIONS = [
 dict(id='Q1', group='Produit', title='Un seul nom : Apps ou Connectors ?', options=[
   dict(key='A', label='Apps partout, Connecteurs dans Avancé', desc='Recommandé pour un débutant.', rec=True),
   dict(key='B', label='Connectors partout', desc='Cohérent avec le vocabulaire technique.'),
   dict(key='C', label='Garder Apps dans le menu et Connectors sur la page', desc='À éviter : deux noms pour la même chose.')]),
 dict(id='Q2', group='Produit', title='Minimal mode / Full access : même axe que Simple / Avancé ?', options=[
   dict(key='A', label='Un seul interrupteur Simple / Avancé ; Accès séparé et expliqué', desc='Recommandé.', rec=True),
   dict(key='B', label='Garder deux axes, mais les renommer', desc='Plus de travail de pédagogie.'),
   dict(key='C', label='Autre organisation', desc='À préciser.')]),
 dict(id='Q3', group='Produit', title='Quelles entrées dans le tiroir mobile ?', options=[
   dict(key='A', label='5 entrées directes : Chat, Créations, Apps, Automatisations, Espaces', desc='Recommandé.', rec=True),
   dict(key='B', label='Un hub Apps qui contient Créations, Skills et Teams', desc='Moins d’entrées, plus de taps.'),
   dict(key='C', label='6 à 7 entrées directes', desc='Tiroir plus long.')]),
 dict(id='Q4', group='Produit', title='Où mettre Plugins, MCP et Theme ?', options=[
   dict(key='A', label='Une seule porte Avancé', desc='Rien de tout ça dans le parcours Simple. Recommandé.', rec=True),
   dict(key='B', label='Les laisser dans Réglages avec un badge Avancé', desc='Visible mais signalé.'),
   dict(key='C', label='Les laisser telles quelles', desc='Statu quo.')]),
 dict(id='Q5', group='Produit', title='Quel périmètre matériel supporte-t-on ?', options=[
   dict(key='A', label='320 px, paysage et vrai téléphone', desc='Recommandé : c’est là que les bugs sont apparus.', rec=True),
   dict(key='B', label='390 px portrait seulement', desc='Plus étroit.'),
   dict(key='C', label='Desktop d’abord, mobile ensuite', desc='Reporte les bugs mobile.')]),
 dict(id='Q6', group='Produit', title='Quelle langue par défaut ?', options=[
   dict(key='A', label='Français par défaut sur ton instance, anglais disponible', desc='Recommandé.', rec=True),
   dict(key='B', label='Anglais par défaut, français disponible', desc='Statu quo actuel.'),
   dict(key='C', label='Détection automatique du navigateur', desc='Peut surprendre.')]),
 dict(id='Q7', group='Produit', title='Que se passe-t-il si j’écris sans compte ni modèle ?', options=[
   dict(key='A', label='Écrire, garder le brouillon, activer au moment d’envoyer', desc='Recommandé : on ne perd jamais le texte.', rec=True),
   dict(key='B', label='Bloquer la saisie tant qu’il n’y a pas de modèle', desc='Plus clair mais frustrant.'),
   dict(key='C', label='Envoyer quand même et afficher l’erreur après', desc='À éviter.')]),
 dict(id='D1', group='Recette', title='Quel environnement pour la recette ?', options=[
   dict(key='A', label='Sandbox uniquement pour les écritures, :3080 en lecture seule', desc='Recommandé, règle du dépôt.', rec=True),
   dict(key='B', label='Sandbox + instance réelle en lecture seule', desc='Ajoute une vérification réelle.'),
   dict(key='C', label='Sandbox + réel + Electron', desc='Plus long, à réserver aux versions majeures.')]),
 dict(id='D2', group='Recette', title='Quelles largeurs sont obligatoires ?', options=[
   dict(key='A', label='320, 390, 844×390 paysage, 1400', desc='Le socle qui a révélé les bugs. Recommandé.', rec=True),
   dict(key='B', label='Ajouter 360, 430, 768, 800, 1024', desc='Recette plus longue.'),
   dict(key='C', label='Tout, y compris 280 px', desc='Très coûteux.')]),
 dict(id='D3', group='Recette', title='Quel est le gate de sortie ?', options=[
   dict(key='A', label='P0 et P1 à zéro, P2/P3 listés', desc='Recommandé : on bloque sur l’important.', rec=True),
   dict(key='B', label='P0 à zéro seulement', desc='Plus rapide, plus risqué.'),
   dict(key='C', label='P0, P1 et P2 à zéro', desc='Très strict, plus lent.')]),
 dict(id='D4', group='Recette', title='Qui valide les corrections ?', options=[
   dict(key='A', label='Validateur IA indépendant + propriétaire sur vrai téléphone', desc='Recommandé.', rec=True),
   dict(key='B', label='Validateur IA seulement', desc='Rapide mais sans ressenti réel.'),
   dict(key='C', label='Propriétaire seulement', desc='Subjectif, sans rejeu systématique.')]),
 dict(id='D5', group='Recette', title='Quelles captures garde-t-on ?', options=[
   dict(key='A', label='Toutes les captures de la liste, à chaque campagne', desc='Recommandé pour comparer.', rec=True),
   dict(key='B', label='Seulement les P0/P1 et la validation finale', desc='Plus léger.'),
   dict(key='C', label='Seulement une planche finale', desc='Perd la trace des régressions.')]),
]

# Reference thumbnails embedded as data URIs (small JPEGs).
def data_uri(path, maxw=640, quality=72):
    try:
        from PIL import Image
        im = Image.open(path).convert('RGB')
        im.thumbnail((maxw, maxw), Image.LANCZOS)
        buf = io.BytesIO(); im.save(buf, 'JPEG', quality=quality, optimize=True)
        return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')
    except Exception as e:
        print('ref missing', path, e); return ''
REF_SOURCES = {
 'desktop-1400-home': 'audit-bug-hunt-2026-11-25/walk-1400/shots/000-home.png',
 'desktop-1400-creations': 'audit-bug-hunt-2026-11-25/walk-1400/shots/001-creations.png',
 'desktop-1400-skills': 'audit-bug-hunt-2026-11-25/walk-1400/shots/003-skills.png',
 'desktop-1400-apps': 'audit-bug-hunt-2026-11-25/walk-1400/shots/004-connectors.png',
 'desktop-1400-settings-theme': 'audit-bug-hunt-2026-11-25/walk-1400/shots/006-set-theme.png',
 'desktop-1400-settings-plugins': 'audit-bug-hunt-2026-11-25/walk-1400/shots/015-set-plugins.png',
 'mobile-390-home': 'audit-bug-hunt-2026-11-25/mobile-hunter/390-01-home.png',
 'mobile-390-drawer': 'audit-bug-hunt-2026-11-25/mobile-hunter/390-02-drawer.png',
 'mobile-390-apps': 'audit-bug-hunt-2026-11-25/mobile-hunter/390-03-apps.png',
 'mobile-320-home': 'audit-bug-hunt-2026-11-25/mobile-hunter/320x568-home.png',
 'landscape-844x390-home': 'audit-bug-hunt-2026-11-25/mobile-hunter/844x390-landscape-home.png',
}
REFS = {k: data_uri(str(ROOT / v)) for k, v in REF_SOURCES.items()}

data = dict(cases=CASES, shots=SHOTS, decisions=DECISIONS)
(OUT / 'cases.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
(ROOT / '.claude/skills/dsh-update-recette/cases.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')

# Copy reference files into captures with expected names where we have them.
import shutil
for sid, src in REF_SOURCES.items():
    p = ROOT / src
    if p.exists():
        shutil.copy2(p, OUT / 'captures' / (sid + '.png'))

HTML = r'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Recette DSH — checklist d'acceptation</title>
<style>
:root{--bg:#101218;--panel:#171a22;--panel2:#1e222c;--line:#2a2f3a;--ink:#e8eaf0;--muted:#a2a8b6;--accent:#ff4d5a;--accent2:#f3a43b;--ok:#35c48a;--ko:#ff5a6a;--na:#7b8294;--radius:14px}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:var(--accent2)}button,input,select,textarea{font:inherit}
.top{position:sticky;top:0;z-index:20;background:rgba(16,18,24,.96);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);padding:14px 20px 10px}
.top h1{margin:0;font-size:22px;letter-spacing:-.02em}.top p{margin:4px 0 0;color:var(--muted);font-size:13px}
.meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.meta label{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
.meta input,.meta select{background:var(--panel2);border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:6px 8px;min-width:120px}
.progress{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:12px;color:var(--muted)}
.bar{flex:1;height:8px;background:#252a35;border-radius:99px;overflow:hidden}.bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--accent),var(--accent2));transition:width .25s}
nav.tabs{display:flex;gap:6px;flex-wrap:wrap;padding:12px 20px;border-bottom:1px solid var(--line);background:var(--bg);position:sticky;top:118px;z-index:19}
nav.tabs button{background:transparent;border:1px solid transparent;color:var(--muted);padding:8px 12px;border-radius:999px;cursor:pointer}
nav.tabs button.on{background:var(--panel2);border-color:var(--line);color:var(--ink)}
main{padding:18px 20px 80px;max-width:1200px;margin:0 auto}
.panel{display:none}.panel.on{display:block}
.filterbar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.filterbar input,.filterbar select{background:var(--panel2);border:1px solid var(--line);color:var(--ink);border-radius:9px;padding:8px 10px}
.suite{margin:22px 0 10px;display:flex;align-items:center;gap:10px}.suite h2{margin:0;font-size:18px}.suite .count{color:var(--muted);font-size:12px}
.case{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin:10px 0}
.case header{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.case h3{margin:0;font-size:15px;flex:1;min-width:220px}
.badge{font-size:11px;font-weight:700;padding:3px 7px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
.badge.p0{background:#3a1520;border-color:#7a2636;color:#ff9aa5}.badge.p1{background:#3a2a12;border-color:#7a5a26;color:#ffd08a}.badge.p2{background:#162c3a;border-color:#265a7a;color:#9ad7ff}.badge.p3{background:#222631;color:#aab}
.case .id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--accent2);font-size:12px}
.case p{margin:8px 0;color:var(--muted)}.case p b{color:var(--ink)}.case code{background:#0d0f14;border:1px solid var(--line);padding:1px 5px;border-radius:5px;color:#ffd7a3}
.status{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 6px}.status button{border:1px solid var(--line);background:var(--panel2);color:var(--muted);border-radius:999px;padding:5px 10px;cursor:pointer;font-size:12px}
.status button.on[data-s="ok"]{background:#123629;border-color:#2a7a5a;color:#8ff0c7}.status button.on[data-s="ko"]{background:#3a1520;border-color:#7a2636;color:#ffb3bb}.status button.on[data-s="na"]{background:#252a35;border-color:#4a5162;color:#c3c8d4}.status button.on[data-s="todo"]{background:#2a2412;border-color:#6a5a20;color:#ffe1a1}
.casefoot{display:grid;grid-template-columns:160px 1fr;gap:8px;align-items:start}.casefoot select,.casefoot textarea{width:100%;background:#0f1117;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:7px 8px}.casefoot textarea{min-height:44px;resize:vertical}
.shotgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.shot{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:10px;display:flex;flex-direction:column;gap:8px}
.shot .ph{aspect-ratio:16/10;background:#0b0d12;border:1px dashed var(--line);border-radius:9px;display:flex;align-items:center;justify-content:center;color:#5d6474;font-size:12px;overflow:hidden}
.shot .ph img{width:100%;height:100%;object-fit:cover;display:block}.shot h3{margin:0;font-size:14px}.shot .meta2{font-size:11px;color:var(--muted)}
.shot .status{margin:0}.shot .status button{padding:3px 7px;font-size:11px}
.decision{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin:10px 0}.decision h3{margin:0 0 8px;font-size:15px}
.opt{display:flex;gap:10px;align-items:flex-start;padding:8px;border-radius:9px;cursor:pointer}.opt:hover{background:var(--panel2)}.opt input{margin-top:3px}.opt .rec{color:var(--accent2);font-weight:700}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.actions button{background:var(--panel2);border:1px solid var(--line);color:var(--ink);border-radius:9px;padding:8px 12px;cursor:pointer}.actions button.primary{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:700}
.summary{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin:10px 0;white-space:pre-wrap;font-family:ui-monospace,monospace;font-size:12px;color:var(--muted)}
.guide h2{margin-top:22px}.guide ul{color:var(--muted)}.guide li{margin:4px 0}
table{width:100%;border-collapse:collapse;margin:10px 0;font-size:13px}th,td{border:1px solid var(--line);padding:7px 8px;text-align:left;vertical-align:top}th{background:var(--panel2);color:var(--ink)}
@media(max-width:700px){.top h1{font-size:18px}nav.tabs{top:150px;overflow:auto;flex-wrap:nowrap}.casefoot{grid-template-columns:1fr}.meta input,.meta select{min-width:100px}}
@media print{.top,nav.tabs,.actions,.filterbar{display:none!important}.panel{display:block!important}.case{break-inside:avoid;border-color:#ccc;background:#fff;color:#000}.case p,.case .id{color:#333}}
</style>
</head>
<body>
<header class="top">
  <h1>Recette DSH — checklist d'acceptation</h1>
  <p>Une mise à jour de DSH ne se valide pas à l'œil. Coche, capture, prouve, puis fais valider par un agent indépendant.</p>
  <div class="meta">
    <label>Version DSH<input id="metaVersion" placeholder="0.2.3-alpha.2"></label>
    <label>Commit Kybernos<input id="metaCommit" placeholder="e5935499"></label>
    <label>Date<input id="metaDate" type="date"></label>
    <label>Opérateur<input id="metaOperator" placeholder="nom ou agent"></label>
    <label>Environnement<select id="metaEnv"><option>Sandbox</option><option>Sandbox + :3080 lecture seule</option><option>Sandbox + réel + Electron</option></select></label>
  </div>
  <div class="progress"><span id="pText">0 / 0</span><div class="bar"><i id="pBar"></i></div><span id="pKo">0 KO</span></div>
</header>
<nav class="tabs">
  <button data-tab="recette" class="on">Recette</button>
  <button data-tab="captures">Captures</button>
  <button data-tab="decisions">Décisions</button>
  <button data-tab="rapport">Rapport</button>
  <button data-tab="guide">Mode d'emploi</button>
</nav>
<main>
  <section id="tab-recette" class="panel on">
    <div class="filterbar">
      <input id="search" placeholder="Rechercher un cas, un mot…">
      <select id="filterSuite"><option value="">Toutes les suites</option></select>
      <select id="filterStatus"><option value="">Tous les statuts</option><option value="todo">À faire</option><option value="ok">OK</option><option value="ko">KO</option><option value="na">N/A</option></select>
      <button class="primary" id="expandAll" style="border-radius:9px;padding:8px 12px;cursor:pointer">Tout déplier</button>
    </div>
    <div id="cases"></div>
  </section>
  <section id="tab-captures" class="panel">
    <p style="color:var(--muted)">Chaque capture attendue est listée. Dépose le fichier dans <code>captures/&lt;id&gt;.png</code> puis recharge la page : il s'affiche ici. Les vignettes « Référence 25/11 » sont les preuves déjà prises.</p>
    <div class="shotgrid" id="shots"></div>
  </section>
  <section id="tab-decisions" class="panel">
    <p style="color:var(--muted)">Coche une option par question. Le bouton « Valider » enregistre la date et le résumé dans le rapport JSON.</p>
    <div id="decisions"></div>
    <div class="actions"><button class="primary" id="validateDecisions">Valider les décisions</button><button id="resetDecisions">Réinitialiser</button></div>
    <div id="decisionMsg" class="summary" style="display:none"></div>
    <div id="decisionSummary" class="summary" style="display:none"></div>
  </section>
  <section id="tab-rapport" class="panel">
    <div class="actions">
      <button class="primary" id="download">Télécharger le JSON</button>
      <button id="copy">Copier le résumé</button>
      <button id="importBtn">Importer un JSON</button>
      <button id="print">Imprimer / PDF</button>
      <button id="resetAll">Tout réinitialiser</button>
      <input type="file" id="importFile" accept="application/json" style="display:none">
    </div>
    <div id="report" class="summary"></div>
    <div id="koList"></div>
  </section>
  <section id="tab-guide" class="panel guide">
    <h2>Règles non négociables</h2>
    <ul>
      <li>Sandbox jetable pour toute écriture ; <code>:3080</code> en lecture seule uniquement.</li>
      <li>Aucun push, aucun merge vers origin, aucun secret dans les captures ou le rapport.</li>
      <li>Un correctif = un commit ; <code>git add</code> fichier par fichier ; jamais <code>git add -A</code>.</li>
      <li>Chaque constat a une preuve rejouable : commande, mesure DOM, capture datée, extrait console/réseau.</li>
      <li>Le validateur est indépendant et rejoue le constat + les cas voisins.</li>
      <li>Les fichiers <code>economie-contexte.mjs</code> et <code>test-economie-contexte.mjs</code> ne sont jamais touchés.</li>
    </ul>
    <h2>Largeurs et captures</h2>
    <table><tr><th>Largeur</th><th>Usage</th><th>Capture obligatoire</th></tr>
      <tr><td>1400×900</td><td>Desktop référence</td><td>Accueil, menu, pages, chat, Settings</td></tr>
      <tr><td>1024×768</td><td>Petit desktop</td><td>Accueil, Settings</td></tr>
      <tr><td>800×900</td><td>Rail replié</td><td>Rail + page</td></tr>
      <tr><td>768×1024</td><td>Tablette</td><td>Accueil</td></tr>
      <tr><td>844×390</td><td>Paysage téléphone</td><td>Accueil, chat</td></tr>
      <tr><td>390×844</td><td>iPhone</td><td>Accueil, tiroir, Apps, compositeur, chat, Settings</td></tr>
      <tr><td>375×667</td><td>Petit iPhone</td><td>Accueil, compositeur</td></tr>
      <tr><td>320×568</td><td>Très petit</td><td>Accueil, compositeur, Settings</td></tr>
    </table>
    <h2>Commandes</h2>
    <pre class="summary">node scripts/run-all-tests.mjs
node scripts/check-all-live.mjs
node scripts/check-dead-clicks-live.mjs
node scripts/check-hit-targets-live.mjs
node scripts/check-mobile-visual.mjs --deployed
node scripts/audit-i18n-live.mjs
source scripts/sandbox/env.sh && node scripts/check-phone-width-live.mjs
node scripts/check-composer-viewport-live.mjs</pre>
    <h2>Format d'un constat</h2>
    <pre class="summary">id · cas · suite · gravité P0-P3
attendu · observé
preuve : capture / commande / DOM / réseau
environnement : version DSH, commit, navigateur, largeur, thème, langue
reproduction : 3 à 6 étapes
statut : ouvert / corrigé / validé / régression / escaladé</pre>
    <h2>Skill et équipe</h2>
    <p>Skill : <code>.claude/skills/dsh-update-recette/SKILL.md</code><br>Équipe : <code>equipe-testeur-dsh</code> (AI Agent Teams).</p>
  </section>
</main>
<script>
const CASES = __CASES__;
const SHOTS = __SHOTS__;
const DECISIONS = __DECISIONS__;
const REFS = __REFS__;
const KEY = 'dsh-update-recette-v1';
let state = load();
function load(){try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&s.cases)return s}catch(e){}return {meta:{},cases:{},shots:{},decisions:{},validatedAt:null}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}}
function cs(id){return state.cases[id]||{status:'todo',sev:'',notes:''}}
function ss(id){return state.shots[id]||{status:'todo',notes:''}}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function suiteNames(){return [...new Set(CASES.map(c=>c.suite))]}
function renderFilters(){const s=document.getElementById('filterSuite');if(s.options.length>1)return;s.innerHTML='<option value="">Toutes les suites</option>'+suiteNames().map(x=>`<option>${esc(x)}</option>`).join('')}
function renderCases(){
  renderFilters();
  const q=(document.getElementById('search').value||'').toLowerCase();
  const fs=document.getElementById('filterSuite').value;
  const fst=document.getElementById('filterStatus').value;
  const host=document.getElementById('cases');host.innerHTML='';
  for(const suite of suiteNames()){
    const list=CASES.filter(c=>c.suite===suite && (!fs||fs===suite) && (!fst||cs(c.id).status===fst) && (!q||((c.id+' '+c.title+' '+c.steps+' '+c.expected+' '+c.suite).toLowerCase().includes(q))));
    if(!list.length)continue;
    const sec=document.createElement('section');
    sec.innerHTML=`<div class="suite"><h2>${esc(suite)}</h2><span class="count">${list.length} cas</span></div>`;
    for(const c of list){
      const st=cs(c.id);
      const el=document.createElement('article');el.className='case';el.dataset.id=c.id;
      el.innerHTML=`<header><span class="id">${esc(c.id)}</span><span class="badge ${c.prio.toLowerCase()}">${esc(c.prio)}</span><h3>${esc(c.title)}</h3></header>
      <p><b>Étapes :</b> ${esc(c.steps)}</p>
      <p><b>Attendu :</b> ${esc(c.expected)}</p>
      ${c.cmd?`<p><b>Commande :</b> <code>${esc(c.cmd)}</code></p>`:''}
      <div class="status" data-id="${esc(c.id)}">
        ${['todo','ok','ko','na'].map(s=>`<button data-s="${s}" class="${st.status===s?'on':''}">${s==='todo'?'À faire':s==='ok'?'OK':s==='ko'?'KO':'N/A'}</button>`).join('')}
      </div>
      <div class="casefoot">
        <select data-sev="${esc(c.id)}"><option value="">Gravité si KO…</option>${['P0','P1','P2','P3'].map(p=>`<option ${st.sev===p?'selected':''}>${p}</option>`).join('')}</select>
        <textarea data-notes="${esc(c.id)}" placeholder="Preuve, capture, commande, écart observé…">${esc(st.notes)}</textarea>
      </div>`;
      sec.appendChild(el);
    }
    host.appendChild(sec);
  }
  if(!host.children.length)host.innerHTML='<p style="color:var(--muted)">Aucun cas ne correspond au filtre.</p>';
}
function shotFallback(img){
  const id=img.dataset.id||'';
  if(REFS[id]){img.src=REFS[id];img.dataset.fallback='ref';return}
  img.parentElement.innerHTML='<span>Capture à prendre<br>captures/'+esc(id)+'.png</span>';
}
function renderShots(){
  const host=document.getElementById('shots');host.innerHTML='';
  for(const s of SHOTS){
    const st=ss(s.id);const ref=REFS[s.id]||'';
    const el=document.createElement('article');el.className='shot';
    el.innerHTML=`<div class="ph"><img src="captures/${esc(s.id)}.png" data-id="${esc(s.id)}" alt="Capture ${esc(s.id)}" onerror="shotFallback(this)"></div>
      <h3>${esc(s.label)}</h3><div class="meta2"><b>${esc(s.viewport)}</b> · ${esc(s.page)}<br>${esc(s.why)}${ref?'<br><span style="color:var(--accent2)">Référence 25/11 disponible</span>':''}</div>
      <div class="status" data-shot="${esc(s.id)}">${['todo','ok','ko'].map(x=>`<button data-s="${x}" class="${st.status===x?'on':''}">${x==='todo'?'À faire':x==='ok'?'Prise':'KO'}</button>`).join('')}</div>
      <input data-shotnote="${esc(s.id)}" placeholder="Note / chemin" value="${esc(st.notes||'')}" style="background:#0f1117;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:6px 8px">`;
    host.appendChild(el);
  }
}
function renderDecisions(){
  const host=document.getElementById('decisions');host.innerHTML='';
  for(const g of [...new Set(DECISIONS.map(d=>d.group))]){
    const h=document.createElement('h2');h.textContent=g;h.style.marginTop='18px';host.appendChild(h);
    for(const d of DECISIONS.filter(x=>x.group===g)){
      const cur=state.decisions[d.id]||'';
      const el=document.createElement('article');el.className='decision';
      el.innerHTML=`<h3>${esc(d.title)}</h3>`+d.options.map(o=>`<label class="opt"><input type="radio" name="${esc(d.id)}" value="${esc(o.key)}" ${cur===o.key?'checked':''}><span><b>${esc(o.key)}.</b> ${esc(o.label)} ${o.rec?'<span class="rec">(recommandé)</span>':''}<br><span style="color:var(--muted);font-size:12px">${esc(o.desc)}</span></span></label>`).join('');
      host.appendChild(el);
    }
  }
  host.querySelectorAll('input[type=radio]').forEach(r=>r.addEventListener('change',()=>{state.decisions[r.name]=r.value;save();renderReport()}));
}
function renderMeta(){
  for(const k of ['Version','Commit','Date','Operator','Env']){
    const el=document.getElementById('meta'+k);if(!el)continue;
    const v=state.meta[k]||'';if(v)el.value=v;
    el.addEventListener('input',()=>{state.meta[k]=el.value;save()});
    el.addEventListener('change',()=>{state.meta[k]=el.value;save()});
  }
  if(!state.meta.Date){const d=new Date().toISOString().slice(0,10);state.meta.Date=d;document.getElementById('metaDate').value=d;save()}
}
function counts(){
  let total=CASES.length,ok=0,ko=0,na=0;
  for(const c of CASES){const s=cs(c.id).status;if(s==='ok')ok++;else if(s==='ko')ko++;else if(s==='na')na++}
  return {total,ok,ko,na,done:ok+ko+na,todo:total-ok-ko-na}
}
function renderProgress(){
  const c=counts();
  document.getElementById('pText').textContent=`${c.done} / ${c.total} · ${c.ok} OK · ${c.ko} KO · ${c.na} N/A`;
  document.getElementById('pKo').textContent=`${c.ko} KO`;
  document.getElementById('pBar').style.width=(c.total?Math.round(c.done*100/c.total):0)+'%';
}
function reportText(){
  const c=counts();
  const meta=state.meta;
  const kos=CASES.filter(x=>cs(x.id).status==='ko').map(x=>`${x.id} (${cs(x.id).sev||'?'}) ${x.title}`+(cs(x.id).notes?` — ${cs(x.id).notes}`:''));
  const dec=DECISIONS.map(d=>{const k=state.decisions[d.id];const o=d.options.find(x=>x.key===k);return o?`${d.id}: ${o.key}. ${o.label}`:`${d.id}: —`});
  return `RECETTE DSH\nVersion DSH: ${meta.Version||'—'}\nCommit: ${meta.Commit||'—'}\nDate: ${meta.Date||'—'}\nEnvironnement: ${meta.Env||'—'}\nOpérateur: ${meta.Operator||'—'}\n\nProgression: ${c.done}/${c.total} — ${c.ok} OK, ${c.ko} KO, ${c.na} N/A, ${c.todo} à faire\nGlobal: ${c.ko===0&&c.todo===0?'VERT':'À COMPLÉTER'}\n\nDécisions validées: ${state.validatedAt||'non'}\n${dec.join('\n')}\n\nKO:\n${kos.length?kos.join('\n'):'aucun'}`;
}
function renderReport(){
  document.getElementById('report').textContent=reportText();
  const kos=CASES.filter(x=>cs(x.id).status==='ko');
  document.getElementById('koList').innerHTML=kos.length?'<h2>KO à traiter</h2>'+kos.map(x=>`<div class="case"><header><span class="id">${esc(x.id)}</span><span class="badge ${x.prio.toLowerCase()}">${esc(x.prio)}</span><h3>${esc(x.title)}</h3></header><p><b>Gravité :</b> ${esc(cs(x.id).sev||'à qualifier')}</p><p><b>Note :</b> ${esc(cs(x.id).notes||'—')}</p><p><b>Attendu :</b> ${esc(x.expected)}</p></div>`).join(''):'<p style="color:var(--muted)">Aucun KO enregistré.</p>';
  renderProgress();
}
function download(){
  const payload={generatedAt:new Date().toISOString(),meta:state.meta,cases:state.cases,shots:state.shots,decisions:state.decisions,validatedAt:state.validatedAt,summary:reportText()};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='recette-dsh-'+((state.meta.Date||'')||new Date().toISOString().slice(0,10))+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function copy(){navigator.clipboard&&navigator.clipboard.writeText(reportText()).then(()=>alert('Résumé copié.'),()=>alert('Copie impossible.'))}
function validateDecisions(){
  const missing=DECISIONS.filter(d=>!state.decisions[d.id]).map(d=>d.id);
  const msg=document.getElementById('decisionMsg');msg.style.display='block';
  if(missing.length){msg.textContent='À cocher avant de valider : '+missing.join(', ');return}
  state.validatedAt=new Date().toISOString();
  save();
  msg.textContent='Décisions validées le '+state.validatedAt+'.';
  const box=document.getElementById('decisionSummary');box.style.display='block';
  box.textContent=DECISIONS.map(d=>{const o=d.options.find(x=>x.key===state.decisions[d.id]);return `${d.id} — ${o.label}`}).join('\n');
  renderReport();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('.status button');if(!b)return;
  const holder=b.parentElement;
  if(holder.dataset.id){const id=holder.dataset.id;const s=cs(id);s.status=b.dataset.s;state.cases[id]=s;save()}
  if(holder.dataset.shot){const id=holder.dataset.shot;const s=ss(id);s.status=b.dataset.s;state.shots[id]=s;save()}
  [...holder.querySelectorAll('button')].forEach(x=>x.classList.toggle('on',x===b));
  renderReport();
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.dataset.notes!==undefined){const id=t.dataset.notes;const s=cs(id);s.notes=t.value;state.cases[id]=s;save();renderReport()}
  if(t.dataset.shotnote!==undefined){const id=t.dataset.shotnote;const s=ss(id);s.notes=t.value;state.shots[id]=s;save()}
  if(t.dataset.sev!==undefined){const id=t.dataset.sev;const s=cs(id);s.sev=t.value;state.cases[id]=s;save();renderReport()}
});
document.querySelectorAll('nav.tabs button').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('nav.tabs button').forEach(x=>x.classList.toggle('on',x===b));
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('on',p.id==='tab-'+b.dataset.tab));
  if(b.dataset.tab==='rapport')renderReport();
}));
document.getElementById('search').addEventListener('input',renderCases);
document.getElementById('filterSuite').addEventListener('change',renderCases);
document.getElementById('filterStatus').addEventListener('change',renderCases);
document.getElementById('expandAll').addEventListener('click',()=>{document.querySelectorAll('#cases .case').forEach(c=>c.open=!c.open)});
document.getElementById('download').addEventListener('click',download);
document.getElementById('copy').addEventListener('click',copy);
document.getElementById('print').addEventListener('click',()=>window.print());
document.getElementById('validateDecisions').addEventListener('click',validateDecisions);
document.getElementById('resetDecisions').addEventListener('click',()=>{if(confirm('Réinitialiser les décisions ?')){state.decisions={};state.validatedAt=null;save();renderDecisions();document.getElementById('decisionSummary').style.display='none';renderReport()}});
document.getElementById('resetAll').addEventListener('click',()=>{if(confirm('Tout réinitialiser (cas, captures, décisions, métadonnées) ?')){localStorage.removeItem(KEY);state=load();renderAll();}});
document.getElementById('importBtn').addEventListener('click',()=>document.getElementById('importFile').click());
document.getElementById('importFile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const j=JSON.parse(await f.text());if(!j.cases)throw new Error('format');state={meta:j.meta||{},cases:j.cases||{},shots:j.shots||{},decisions:j.decisions||{},validatedAt:j.validatedAt||null};save();renderAll();alert('Recette importée.')}catch(err){alert('JSON invalide : '+err.message)}});
function renderAll(){renderMeta();renderCases();renderShots();renderDecisions();renderReport();}
renderAll();
</script>
</body>
</html>'''
html = (HTML.replace('__CASES__', json.dumps(CASES, ensure_ascii=False))
            .replace('__SHOTS__', json.dumps(SHOTS, ensure_ascii=False))
            .replace('__DECISIONS__', json.dumps(DECISIONS, ensure_ascii=False))
            .replace('__REFS__', json.dumps(REFS, ensure_ascii=False)))
(OUT / 'recette-dsh.html').write_text(html, encoding='utf-8')
print('wrote', OUT / 'recette-dsh.html', len(html), 'bytes', len(CASES), 'cases', len(SHOTS), 'shots', len(DECISIONS), 'decisions')
